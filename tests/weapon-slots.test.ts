// tests/weapon-slots.test.ts — 주무기 2슬롯(허리·등) + 자동 발도·납도 전환 계획·큐 (src/game/weapon-slots.js)
//
//  · planWeaponTransition 전 케이스(맨손 즉시 / 자동 납도 / 미장착 차단 / 장착 즉시 / 발도 / 검→봉·검→도 스왑)
//  · stepTransitionQueue: swapAt 정확히 1회 발동 · 1.75배속 실시간 환산 · done 1회 · cancel 시 남은 스텝 0
//  · 실제 assets/models/anims_transition.gltf extras.clipDefs 와 메타 일치·전수 매핑 검증
//  · 게임 런타임 배선(actions.js·main.js·hero-player.js·state.js·save.js·armed.js) 정적 계약
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import {
  TRANSITION_TIME_SCALE, DEFAULT_WEAPON_SLOTS, WEAPON_KINDS, TRANSITION_CLIP_META,
  slotForWeapon, transitionClipFor, slotAcceptsWeapon, sanitizeWeaponSlots,
  withWeaponEquipped, withWeaponUnequipped, sanitizeActiveWeapon,
  requiredWeaponForArt, normalizeRequiredWeapon, planWeaponTransition, weaponSlotBlockedMessage,
  createTransitionQueue, startTransitionQueue, stepTransitionQueue, cancelTransitionQueue,
  getTransitionQueue, transitionQueueActive,
} from "../src/game/weapon-slots.js";

const readText = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const readJson = (rel: string) => JSON.parse(readText(rel));

const transitionGltf = readJson("../assets/models/anims_transition.gltf");
const realMeta = (clip: string) => transitionGltf.extras.clipDefs[clip];
const artsData = readJson("../data/martial-arts.json");

/** dt 고정 스텝으로 큐를 끝까지 돌리며 이벤트에 실시간(초)·클립 누적 시간을 기록한다 */
function runQueue(queue: any, steps: any[], { dt = 1 / 2400, payload = null, maxSec = 3 } = {}) {
  const log: any[] = [];
  let real = 0, clip = 0;
  const handle = queue.start({
    steps,
    payload,
    onSwap: (swap: any, ev: any) => log.push({ type: "cb-swap", swap, stepIndex: ev.stepIndex, real, clip }),
    onDone: (p: any) => log.push({ type: "cb-done", payload: p, real, clip }),
  });
  let done = false;
  const swapEvents: any[] = [], enters: any[] = [], doneEvents: any[] = [];
  while (queue.active && real < maxSec) {
    const before = queue.current;
    const events = queue.step(dt);
    real += dt;
    if (before) clip += dt * before.timeScale;
    for (const ev of events) {
      if (ev.swap) swapEvents.push({ ...ev, real, clip });
      if (ev.enter) enters.push({ ...ev, real, clip });
      if (ev.done) { doneEvents.push({ ...ev, real, clip }); done = true; }
    }
  }
  return { handle, log, swapEvents, enters, doneEvents, done, real, clip };
}

// ============================================================
// 1) 슬롯 매핑·상수·정리 헬퍼
// ============================================================
test("weapon-slots: 기본 슬롯 {hip:'sword', back:null} · 슬롯 매핑(sword/dao→hip, staff→back) · TRANSITION_TIME_SCALE 1.75", () => {
  assert.deepEqual({ ...DEFAULT_WEAPON_SLOTS }, { hip: "sword", back: null });
  assert.equal(TRANSITION_TIME_SCALE, 1.75);
  assert.deepEqual([...WEAPON_KINDS], ["sword", "dao", "staff"]);
  assert.equal(slotForWeapon("sword"), "hip");
  assert.equal(slotForWeapon("dao"), "hip");
  assert.equal(slotForWeapon("staff"), "back");
  for (const none of [null, undefined, "", "unarmed", "torch"]) assert.equal(slotForWeapon(none), null);
  assert.equal(slotAcceptsWeapon("hip", "sword"), true);
  assert.equal(slotAcceptsWeapon("hip", "dao"), true);
  assert.equal(slotAcceptsWeapon("hip", "staff"), false);
  assert.equal(slotAcceptsWeapon("back", "staff"), true);
  assert.equal(slotAcceptsWeapon("back", "sword"), false);
  assert.equal(slotAcceptsWeapon("head", "sword"), false);
  // 0.26s→~0.15s, 0.28s→~0.16s 환산
  assert.ok(Math.abs(0.26 / TRANSITION_TIME_SCALE - 0.148571) < 1e-5);
  assert.ok(Math.abs(0.28 / TRANSITION_TIME_SCALE - 0.16) < 1e-5);
});

test("weapon-slots: transitionClipFor — draw/stow × sword·dao → *_hip, staff → *_back, 그 외 null", () => {
  assert.equal(transitionClipFor("draw", "sword"), "draw_hip");
  assert.equal(transitionClipFor("draw", "dao"), "draw_hip");
  assert.equal(transitionClipFor("stow", "sword"), "stow_hip");
  assert.equal(transitionClipFor("stow", "dao"), "stow_hip");
  assert.equal(transitionClipFor("draw", "staff"), "draw_back");
  assert.equal(transitionClipFor("stow", "staff"), "stow_back");
  assert.equal(transitionClipFor("swap", "sword"), null);
  assert.equal(transitionClipFor("draw", null), null);
  assert.equal(transitionClipFor("draw", "unarmed"), null);
  assert.equal(transitionClipFor(null, "sword"), null);
});

test("weapon-slots: sanitize·equip/unequip 헬퍼 — 불변·슬롯 불일치 값 무효화·구버전 기본값", () => {
  assert.deepEqual(sanitizeWeaponSlots(undefined), { hip: "sword", back: null });
  assert.deepEqual(sanitizeWeaponSlots(null), { hip: "sword", back: null });
  assert.deepEqual(sanitizeWeaponSlots({ hip: "staff", back: "sword" }), { hip: null, back: null }, "허리에 봉·등에 검은 무효");
  assert.deepEqual(sanitizeWeaponSlots({ hip: "dao", back: "staff" }), { hip: "dao", back: "staff" });
  assert.deepEqual(sanitizeWeaponSlots({ hip: "sword" }), { hip: "sword", back: null });
  assert.deepEqual(sanitizeWeaponSlots({ back: "staff" }), { hip: "sword", back: "staff" }, "hip 빠지면 기본 검");

  const base = { hip: "sword", back: null };
  const withStaff = withWeaponEquipped(base, "staff");
  assert.deepEqual(withStaff, { hip: "sword", back: "staff" });
  assert.deepEqual(base, { hip: "sword", back: null }, "원본 슬롯 불변");
  const withDao = withWeaponEquipped(withStaff, "dao");
  assert.deepEqual(withDao, { hip: "dao", back: "staff" }, "같은 허리 슬롯은 교체, 등 봉은 유지");
  assert.deepEqual(withWeaponEquipped(base, "unarmed"), { hip: "sword", back: null }, "무기 아닌 값 무시");
  assert.deepEqual(withWeaponUnequipped(withDao, "dao"), { hip: null, back: "staff" });
  assert.deepEqual(withWeaponUnequipped(withDao, "sword"), { hip: "dao", back: "staff" }, "다른 슬롯 값은 그대로");

  assert.equal(sanitizeActiveWeapon(undefined, undefined), "sword", "구버전 세이브 기본 무기");
  assert.equal(sanitizeActiveWeapon("staff", { hip: "sword", back: "staff" }), "staff");
  assert.equal(sanitizeActiveWeapon("staff", { hip: "sword", back: null }), "sword", "미장착 무기는 무시");
  assert.equal(sanitizeActiveWeapon("dao", { hip: "dao", back: "staff" }), "dao");
  assert.equal(sanitizeActiveWeapon("torch", { hip: null, back: "staff" }), "staff");
});

// ============================================================
// 2) 초식 요구 무기 — data/martial-arts.json 133종 전수
// ============================================================
test("requiredWeaponForArt: 142종 전수 — anim.weapon sword/dao/staff 그대로, 없으면 unarmed (형의권·기마쌍권·kick_snap = unarmed)", () => {
  // 2027-01-02 Batch A 7세력 무공 21종 추가 (91 → 112) · Batch B 7세력 21종 추가 (112 → 133) · Batch D 2세력 6종 추가 (133 → 139) · Batch E 혈교 3종 추가 (139 → 142)
  assert.equal(artsData.arts.length, 142);
  let weaponArts = 0, unarmedArts = 0;
  for (const art of artsData.arts) {
    const req = requiredWeaponForArt(art);
    const declared = art.anim?.weapon;
    if (declared === "sword" || declared === "dao" || declared === "staff") {
      assert.equal(req, declared, `${art.id}: anim.weapon 그대로`);
      weaponArts++;
    } else {
      assert.equal(req, "unarmed", `${art.id}: weapon 없음 → unarmed`);
      unarmedArts++;
    }
  }
  assert.ok(weaponArts > 20 && unarmedArts > 20, `무기 ${weaponArts} · 맨손 ${unarmedArts}`);
  const byId = (id: string) => artsData.arts.find((a: any) => a.id === id);
  assert.equal(requiredWeaponForArt(byId("jianghu_wave_blade")), "dao", "dao_cleave(파도도법) = dao");
  assert.equal(requiredWeaponForArt(byId("samjae_sword")), "sword", "sword_* = sword");
  assert.equal(requiredWeaponForArt(byId("gaebang_bamboo_staff")), "staff", "staff_sweep = staff");
  assert.equal(requiredWeaponForArt(byId("jianghu_xingyi_fist")), "unarmed", "형의권 palm_strike = unarmed");
  assert.equal(requiredWeaponForArt(byId("basic_fist")), "unarmed", "basic_fist fist_horse_twin = unarmed");
  assert.equal(requiredWeaponForArt(byId("jianghu_shadow_kick")), "unarmed", "kick_snap = unarmed");
  assert.equal(requiredWeaponForArt(byId("sapa_poison_palm")), "unarmed", "hidden_fan = unarmed");
  assert.equal(requiredWeaponForArt(null), "unarmed");
  assert.equal(requiredWeaponForArt({}), "unarmed");
  assert.equal(requiredWeaponForArt({ anim: { weapon: "spear" } }), "unarmed", "미지 무기는 unarmed");
  assert.equal(normalizeRequiredWeapon(null), "unarmed");
  assert.equal(normalizeRequiredWeapon("unarmed"), "unarmed");
  assert.equal(normalizeRequiredWeapon("dao"), "dao");
});

// ============================================================
// 3) planWeaponTransition — 전 케이스
// ============================================================
test("planWeaponTransition: requiredWeapon null/'unarmed' — 맨손이면 즉시 steps [] / 검·도를 들었으면 자동 납도 1스텝", () => {
  for (const req of [null, undefined, "", "unarmed"]) {
    const bare = planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: "sword", drawn: false, requiredWeapon: req });
    assert.equal(bare.allowed, true);
    assert.deepEqual(bare.steps, [], "맨손 → 전환 없음");
  }
  const swordDrawn = planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: "sword", drawn: true, requiredWeapon: "unarmed" });
  assert.equal(swordDrawn.allowed, true);
  assert.deepEqual(swordDrawn.steps, [{ kind: "stow", clip: "stow_hip", weapon: "sword", slot: "hip" }]);
  const daoDrawn = planWeaponTransition({ slots: { hip: "dao", back: null }, currentWeapon: "dao", drawn: true, requiredWeapon: null });
  assert.deepEqual(daoDrawn.steps, [{ kind: "stow", clip: "stow_hip", weapon: "dao", slot: "hip" }], "도도 허리형 납도");
  const staffDrawn = planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "staff", drawn: true, requiredWeapon: "unarmed" });
  assert.deepEqual(staffDrawn.steps, [{ kind: "stow", clip: "stow_back", weapon: "staff", slot: "back" }], "봉은 등형 납도");
  // drawn 이지만 들고 있는 무기가 없으면 납도할 것도 없다
  const drawnNoWeapon = planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: null, drawn: true, requiredWeapon: "unarmed" });
  assert.deepEqual(drawnNoWeapon.steps, []);
});

test("planWeaponTransition: 슬롯에 미장착 무기를 요구하면 allowed:false(not_equipped) — 가방 속 무기 소환 금지, 내공·쿨다운 전 차단", () => {
  const cases = [
    [{ hip: null, back: null }, "sword", "hip"],
    [{ hip: null, back: null }, "dao", "hip"],
    [{ hip: null, back: null }, "staff", "back"],
    [{ hip: "dao", back: null }, "sword", "hip"],
    [{ hip: "sword", back: null }, "dao", "hip"],
    [{ hip: "sword", back: null }, "staff", "back"],
    [{ hip: "dao", back: "staff" }, "sword", "hip"],
  ];
  for (const [slots, req, slot] of cases) {
    const plan = planWeaponTransition({ slots, currentWeapon: null, drawn: false, requiredWeapon: req });
    assert.equal(plan.allowed, false, `${JSON.stringify(slots)} → ${req}`);
    assert.equal(plan.reason, "not_equipped");
    assert.equal(plan.missingWeapon, req);
    assert.equal(plan.slot, slot);
    assert.deepEqual(plan.steps, [], "차단 시 전환 스텝 없음");
  }
  // 슬롯이 다르면(허리에 검, 등에 봉) 각자 제 무기만 허용
  assert.equal(planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "sword", drawn: true, requiredWeapon: "sword" }).allowed, true);
  assert.equal(planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "sword", drawn: true, requiredWeapon: "staff" }).allowed, true);
});

test("planWeaponTransition: 장착 검을 이미 들고 있으면 steps [] (0ms 즉시 발동)", () => {
  const p1 = planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: "sword", drawn: true, requiredWeapon: "sword" });
  assert.deepEqual(p1, { allowed: true, steps: [], requiredWeapon: "sword" });
  const p2 = planWeaponTransition({ slots: { hip: "dao", back: null }, currentWeapon: "dao", drawn: true, requiredWeapon: "dao" });
  assert.deepEqual(p2, { allowed: true, steps: [], requiredWeapon: "dao" });
  const p3 = planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "staff", drawn: true, requiredWeapon: "staff" });
  assert.deepEqual(p3, { allowed: true, steps: [], requiredWeapon: "staff" });
});

test("planWeaponTransition: 맨손(drawn=false) → 장착 검/도/봉 발도 draw_hip·draw_back", () => {
  assert.deepEqual(
    planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: "sword", drawn: false, requiredWeapon: "sword" }).steps,
    [{ kind: "draw", clip: "draw_hip", weapon: "sword", slot: "hip" }]);
  assert.deepEqual(
    planWeaponTransition({ slots: { hip: "dao", back: null }, currentWeapon: "dao", drawn: false, requiredWeapon: "dao" }).steps,
    [{ kind: "draw", clip: "draw_hip", weapon: "dao", slot: "hip" }]);
  assert.deepEqual(
    planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "sword", drawn: false, requiredWeapon: "staff" }).steps,
    [{ kind: "draw", clip: "draw_back", weapon: "staff", slot: "back" }]);
});

test("planWeaponTransition: 다른 무기를 들었으면 stow → draw 2스텝 (검→봉, 봉→검, 검→도, 도→검)", () => {
  const s1 = planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "sword", drawn: true, requiredWeapon: "staff" });
  assert.deepEqual(s1.steps, [
    { kind: "stow", clip: "stow_hip", weapon: "sword", slot: "hip" },
    { kind: "draw", clip: "draw_back", weapon: "staff", slot: "back" },
  ]);
  const s2 = planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "staff", drawn: true, requiredWeapon: "sword" });
  assert.deepEqual(s2.steps, [
    { kind: "stow", clip: "stow_back", weapon: "staff", slot: "back" },
    { kind: "draw", clip: "draw_hip", weapon: "sword", slot: "hip" },
  ]);
  const s3 = planWeaponTransition({ slots: { hip: "dao", back: "staff" }, currentWeapon: "sword", drawn: true, requiredWeapon: "dao" });
  assert.deepEqual(s3.steps, [
    { kind: "stow", clip: "stow_hip", weapon: "sword", slot: "hip" },
    { kind: "draw", clip: "draw_hip", weapon: "dao", slot: "hip" },
  ]);
  const s4 = planWeaponTransition({ slots: { hip: "sword", back: null }, currentWeapon: "dao", drawn: true, requiredWeapon: "sword" });
  assert.deepEqual(s4.steps, [
    { kind: "stow", clip: "stow_hip", weapon: "dao", slot: "hip" },
    { kind: "draw", clip: "draw_hip", weapon: "sword", slot: "hip" },
  ]);
});

test("planWeaponTransition 전수 불변식: 모든 슬롯×무기×drawn 조합에서 allowed면 스텝 clip 유효, not_equipped면 스텝 0", () => {
  const slotCombos = [
    { hip: null, back: null }, { hip: "sword", back: null }, { hip: "dao", back: null },
    { hip: null, back: "staff" }, { hip: "sword", back: "staff" }, { hip: "dao", back: "staff" },
  ];
  const reqs = ["unarmed", "sword", "dao", "staff"];
  const currs = [null, "sword", "dao", "staff"];
  for (const slots of slotCombos) for (const drawn of [false, true]) for (const requiredWeapon of reqs) for (const currentWeapon of currs) {
    const plan = planWeaponTransition({ slots, currentWeapon, drawn, requiredWeapon });
    if (!plan.allowed) {
      assert.equal(plan.reason, "not_equipped");
      assert.equal(plan.steps.length, 0);
      assert.notEqual(requiredWeapon, "unarmed", "맨손 초식은 절대 차단하지 않는다");
      assert.notEqual(slots[slotForWeapon(requiredWeapon)], requiredWeapon, "정말 미장착일 때만 차단");
      continue;
    }
    for (const s of plan.steps) {
      assert.ok(s.kind === "draw" || s.kind === "stow");
      assert.ok(WEAPON_KINDS.includes(s.weapon));
      assert.equal(s.clip, transitionClipFor(s.kind, s.weapon));
      assert.equal(s.slot, slotForWeapon(s.weapon));
      assert.ok(TRANSITION_CLIP_META[s.clip], `메타 없는 클립 ${s.clip}`);
    }
    if (requiredWeapon !== "unarmed") {
      assert.equal(slots[slotForWeapon(requiredWeapon)], requiredWeapon, "무기 초식이 허용되면 반드시 슬롯에 장착");
      if (plan.steps.length) assert.equal(plan.steps[plan.steps.length - 1].kind, "draw");
      if (drawn && currentWeapon === requiredWeapon) assert.equal(plan.steps.length, 0, "이미 들고 있는 무기는 0스텝");
    }
  }
});

test("weaponSlotBlockedMessage: 예시 문구 그대로 — 검/도는 허리, 봉은 등 슬롯 안내", () => {
  const sword = weaponSlotBlockedMessage({ missingWeapon: "sword", slot: "hip" });
  assert.equal(sword, "🗡️ 허리 슬롯에 검(劍)이 장착돼 있지 않습니다 — 먼저 장착하세요");
  const dao = weaponSlotBlockedMessage({ missingWeapon: "dao", slot: "hip" });
  assert.match(dao, /허리 슬롯에 도\(刀\)가 장착돼 있지 않습니다/);
  const staff = weaponSlotBlockedMessage({ missingWeapon: "staff", slot: "back" });
  assert.match(staff, /등 슬롯에 봉\(棒\)이 장착돼 있지 않습니다 — 먼저 장착하세요/);
});

// ============================================================
// 4) 전환 큐 — swapAt 정확히 1회 · 1.75배속 · done 1회 · cancel
// ============================================================
test("TRANSITION_CLIP_META = anims_transition.gltf extras.clipDefs 실제 값(duration·swapAt·slot)과 완전 일치", () => {
  for (const clip of ["draw_hip", "stow_hip", "draw_back", "stow_back"]) {
    const real = realMeta(clip);
    assert.ok(real, `${clip} 메타 실재`);
    assert.equal(TRANSITION_CLIP_META[clip].duration, real.duration, `${clip}.duration`);
    assert.equal(TRANSITION_CLIP_META[clip].swapAt, real.swapAt, `${clip}.swapAt`);
    assert.equal(TRANSITION_CLIP_META[clip].slot, real.slot, `${clip}.slot`);
  }
  assert.deepEqual(Object.keys(TRANSITION_CLIP_META).sort(), transitionGltf.animations.map((a: any) => a.name).sort(), "클립 4종과 1:1");
});

test("queue: draw_hip — swap 이벤트 swapAt(0.12/1.75=0.0686s)에서 정확히 1회, done은 0.26/1.75≈0.1486s에 1회", () => {
  const q = createTransitionQueue();
  const payload = { plan: { artId: "samjae_sword" } };
  const r = runQueue(q, [{ kind: "draw", clip: "draw_hip", weapon: "sword" }], { payload });
  assert.equal(r.done, true);
  assert.equal(r.swapEvents.length, 1, "swap 정확히 1회");
  assert.equal(r.doneEvents.length, 1, "done 정확히 1회");
  const expSwap = 0.12 / TRANSITION_TIME_SCALE, expDone = 0.26 / TRANSITION_TIME_SCALE;
  assert.ok(Math.abs(r.swapEvents[0].real - expSwap) <= 1 / 2400 + 1e-9, `swap 실시간 ${r.swapEvents[0].real} ≈ ${expSwap}`);
  assert.ok(Math.abs(r.swapEvents[0].clip - 0.12) <= 1.75 / 2400 + 1e-9, `swap 클립시각 ${r.swapEvents[0].clip}`);
  assert.ok(Math.abs(r.doneEvents[0].real - expDone) <= 1 / 2400 + 1e-9, `done 실시간 ${r.doneEvents[0].real} ≈ ${expDone}`);
  assert.equal(r.doneEvents[0].payload, payload, "done payload 보존");
  assert.equal(r.log.filter((e) => e.type === "cb-swap").length, 1, "onSwap 콜백 1회");
  assert.equal(r.log.filter((e) => e.type === "cb-done").length, 1, "onDone 콜백 1회");
  assert.equal(q.active, false);
  assert.equal(q.remainingSteps, 0);
  // 1.75배속이므로 1배속(0.26s)보다 정확히 1.75배 빠르다
  assert.ok(Math.abs(r.doneEvents[0].real * TRANSITION_TIME_SCALE - 0.26) <= 1e-3);
});

test("queue: stow_hip → draw_back 2스텝 — 순서·swap 2회(각 1회)·enter 1회·총 0.54/1.75=0.3086s", () => {
  const q = createTransitionQueue();
  const plan = planWeaponTransition({ slots: { hip: "sword", back: "staff" }, currentWeapon: "sword", drawn: true, requiredWeapon: "staff" });
  const r = runQueue(q, plan.steps, { payload: { artId: "gaebang_bamboo_staff" } });
  assert.equal(r.done, true);
  assert.deepEqual(r.swapEvents.map((e) => [e.swap.kind, e.swap.weapon, e.swap.clip]), [
    ["stow", "sword", "stow_hip"], ["draw", "staff", "draw_back"],
  ]);
  assert.equal(r.swapEvents.length, 2);
  assert.equal(r.enters.length, 1, "두 번째 스텝 enter 1회");
  assert.equal(r.enters[0].enter.index, 1);
  assert.equal(r.enters[0].enter.clip, "draw_back");
  assert.equal(r.doneEvents.length, 1);
  const expSwap0 = 0.14 / TRANSITION_TIME_SCALE;
  const expEnter1 = 0.26 / TRANSITION_TIME_SCALE;
  const expSwap1 = (0.26 + 0.13) / TRANSITION_TIME_SCALE;
  const expDone = (0.26 + 0.28) / TRANSITION_TIME_SCALE;
  const dt = 1 / 2400 + 1e-9;
  assert.ok(Math.abs(r.swapEvents[0].real - expSwap0) <= dt, `스왑0 ${r.swapEvents[0].real} ≈ ${expSwap0}`);
  assert.ok(Math.abs(r.enters[0].real - expEnter1) <= dt, `스텝1 시작 ${r.enters[0].real} ≈ ${expEnter1}`);
  assert.ok(Math.abs(r.swapEvents[1].real - expSwap1) <= dt, `스왑1 ${r.swapEvents[1].real} ≈ ${expSwap1}`);
  assert.ok(Math.abs(r.doneEvents[0].real - expDone) <= dt, `완료 ${r.doneEvents[0].real} ≈ ${expDone}`);
  assert.ok(Math.abs(r.doneEvents[0].real - 0.308571) < 0.001, "0.3086s");
  assert.equal(r.log.filter((e) => e.type === "cb-done").length, 1);
  assert.equal(r.log.filter((e) => e.type === "cb-swap").length, 2);
});

test("queue: 큰 dt 점프(1.0s) — swap·done 모두 중복 없이 정확히 1회씩 발동", () => {
  const q = createTransitionQueue();
  q.start({ steps: [{ kind: "stow", clip: "stow_back", weapon: "staff" }], payload: { id: 7 } });
  const ev1 = q.step(1.0);
  const swaps = ev1.filter((e: any) => e.swap), dones = ev1.filter((e: any) => e.done);
  assert.equal(swaps.length, 1);
  assert.equal(dones.length, 1);
  assert.deepEqual(dones[0].payload, { id: 7 });
  assert.equal(q.active, false);
  assert.deepEqual(q.step(0.5), [], "완료 후 추가 step은 빈 이벤트");
});

test("queue: 2스텝을 한 번의 큰 dt로 건너도 swap·enter·swap·done 순서가 보존된다", () => {
  const q = createTransitionQueue();
  q.start({ steps: [
    { kind: "stow", clip: "stow_hip", weapon: "sword" },
    { kind: "draw", clip: "draw_back", weapon: "staff" },
  ] });
  const ev = q.step(1.0);
  const seq = ev.map((e: any) => e.swap ? `swap:${e.swap.kind}:${e.swap.weapon}` : e.enter ? `enter:${e.enter.clip}` : e.done ? "done" : "?");
  assert.deepEqual(seq, ["swap:stow:sword", "enter:draw_back", "swap:draw:staff", "done"]);
  assert.equal(q.active, false);
});

test("queue: cancelTransitionQueue — 남은 스텝 0 · done 미발동 · 이후 step 무이벤트 · 재취소 false", () => {
  const q = createTransitionQueue();
  let doneCalls = 0;
  q.start({
    steps: [
      { kind: "stow", clip: "stow_hip", weapon: "sword" },
      { kind: "draw", clip: "draw_back", weapon: "staff" },
    ],
    payload: { x: 1 },
    onDone: () => { doneCalls++; },
  });
  q.step(0.05); // 첫 스텝 스왑 전
  assert.equal(q.active, true);
  assert.equal(q.remainingSteps, 2);
  assert.equal(q.cancel(), true);
  assert.equal(q.active, false);
  assert.equal(q.remainingSteps, 0, "취소 후 남은 스텝 0");
  assert.equal(q.current, null);
  assert.deepEqual(q.step(1.0), [], "취소 후 step 무이벤트");
  assert.equal(doneCalls, 0, "취소 시 done 미발동");
  assert.equal(q.cancel(), false, "이미 취소된 큐 재취소 false");
  assert.equal(q.step(0.1).length, 0);
});

test("queue: 빈 steps는 done 콜백만 1회·비활성, 새 start는 이전 큐를 대체하고 이전 done은 발동하지 않는다", () => {
  const q = createTransitionQueue();
  let emptyDone = 0;
  const handle = q.start({ steps: [], payload: { empty: true }, onDone: () => { emptyDone++; } });
  assert.equal(handle, null);
  assert.equal(emptyDone, 1);
  assert.equal(q.active, false);

  let oldDone = 0, newDone = 0;
  q.start({ steps: [{ kind: "draw", clip: "draw_hip", weapon: "sword" }], onDone: () => { oldDone++; } });
  q.start({ steps: [{ kind: "draw", clip: "draw_back", weapon: "staff" }], payload: { id: "new" }, onDone: () => { newDone++; } });
  assert.equal(q.current.clip, "draw_back");
  assert.equal(q.remainingSteps, 1);
  q.step(1.0);
  assert.equal(oldDone, 0, "대체된 이전 큐는 완료되지 않는다");
  assert.equal(newDone, 1);
});

test("queue: timeScale 1.75 환산 — dt=0.08s면 클립시각 0.14s(0.08×1.75) → stow_hip swapAt 0.14 정확히 도달", () => {
  const q = createTransitionQueue();
  q.start({ steps: [{ kind: "stow", clip: "stow_hip", weapon: "sword" }] });
  const before = q.step(0.079); // 0.079×1.75 = 0.13825s < 0.14s
  assert.equal(before.filter((e: any) => e.swap).length, 0, "스왑 전");
  const cur = q.step(0.001); // 총 0.08s × 1.75 = 0.14s 도달
  assert.equal(cur.filter((e: any) => e.swap).length, 1, "0.14s 정점에서 스왑 1회");
  const info = q.current;
  assert.equal(info.swapped, true);
  assert.equal(info.timeScale, 1.75);
  assert.ok(Math.abs(info.elapsed - 0.14) < 1e-9, `elapsed=${info.elapsed}`);
});

test("십시오 단계 queue: startTransitionQueue / stepTransitionQueue / cancelTransitionQueue 공용 큐", () => {
  assert.equal(transitionQueueActive(), false);
  startTransitionQueue({ steps: [{ kind: "draw", clip: "draw_back", weapon: "staff" }], payload: { who: "staff" } });
  assert.equal(transitionQueueActive(), true);
  assert.equal(getTransitionQueue().remainingSteps, 1);
  let swaps = 0, dones = 0;
  for (let i = 0; i < 400 && transitionQueueActive(); i++) {
    const ev = stepTransitionQueue(1 / 2400);
    swaps += ev.filter((e: any) => e.swap).length;
    dones += ev.filter((e: any) => e.done).length;
  }
  assert.equal(swaps, 1);
  assert.equal(dones, 1);
  assert.equal(transitionQueueActive(), false);
  startTransitionQueue({ steps: [{ kind: "draw", clip: "draw_hip", weapon: "sword" }] });
  assert.equal(cancelTransitionQueue(), true);
  assert.equal(transitionQueueActive(), false);
  assert.equal(getTransitionQueue().remainingSteps, 0);
  assert.deepEqual(stepTransitionQueue(1), []);
});

// ============================================================
// 5) 게임 런타임 배선 정적 계약
// ============================================================
test("actions.js 배선: planWeaponTransition·차단 토스트·1.75배속·ensureTransitionPack·swapAt 스왑·완료 시 실행·tryDash 캔슬", () => {
  const acts = readText("../src/game/actions.js");
  assert.match(acts, /import \{[^}]*createTransitionQueue[^}]*planWeaponTransition[^}]*requiredWeaponForArt[^}]*weaponSlotBlockedMessage[^}]*\} from "\.\/weapon-slots\.js"/);
  assert.match(acts, /const weaponTransitionQueue = createTransitionQueue\(\{/);
  assert.match(acts, /metaForClip: \(clipName\) => \{[\s\S]{0,220}swapAt: u\.swapAt/);
  assert.match(acts, /export function applyWeaponSwap\(swap\)/);
  assert.match(acts, /setArmed\(false, true\);\s*\n\s*p\.weaponDrawn = false;/);
  assert.match(acts, /setArmed\(true, true\);\s*\n\s*p\.weaponDrawn = true;/);
  assert.match(acts, /timeScale: TRANSITION_TIME_SCALE, clampWhenFinished: true, interruptible: false/);
  assert.match(acts, /ensureTransitionPack\(\); \/\/ 첫 호출이면 팩을 백그라운드로 받아 둔다/);
  assert.match(acts, /if \(!transition\.allowed\) \{[\s\S]{0,220}weaponSlotBlockedMessage\(transition\)[\s\S]{0,220}return false;/);
  assert.match(acts, /if \(transition\.steps\.length === 0\) return executeTechnique\(plan, dirX, dirZ\);/);
  assert.match(acts, /if \(!beginWeaponTransition\(transition\.steps, \{ plan, dirX, dirZ \}\)\) \{[\s\S]{0,260}applyWeaponSwap\(step\)[\s\S]{0,160}executeTechnique\(plan, dirX, dirZ, \{ autoSwapped: true \}\);/);
  assert.match(acts, /if \(ev\.enter\) playTransitionStep\(ev\.enter\);[\s\S]{0,160}applyWeaponSwap\(ev\.swap\);[\s\S]{0,120}runPendingTechnique\(\);/);
  assert.match(acts, /export function stepWeaponTransition\(dt\)/);
  assert.match(acts, /export function cancelWeaponTransition\(\)/);
  // tryDash 가 진행 중 전환을 즉시 캔슬하고 idle 복귀 (cancelActionClip)
  assert.match(acts, /export function tryDash[\s\S]{0,1900}cancelWeaponTransition\(\); \/\/ 진행 중인 무기 전환/);
  assert.match(acts, /export function cancelWeaponTransition\(\) \{[\s\S]{0,260}playerMesh\?\.playerHero\?\.cancelActionClip\?\.\(\)/);
  // 전환 중에는 내공·쿨다운을 먼저 쓰지 않는다 — executeTechnique 안에서만 1회 소모
  assert.match(acts, /function executeTechnique\(plan, dirX = 0, dirZ = 0, opts = \{\}\)/);
  assert.match(acts, /const hit = tryAttack\(\{ technique: plan, allowUnarmedTechnique: !!opts\.autoSwapped \}\);/);
  // 기존 평타 무장 게이트는 보존
  assert.match(acts, /if \(!isArmed\(\) && \(!technique \|\| technique\.requiresWeapon\)\) \{/);
  // ?v= 하드코딩 0건 (weapon-slots.js 포함 신규/수정 파일)
  for (const f of ["../src/game/weapon-slots.js", "../src/game/actions.js", "../src/game/hero-player.js", "../src/game/main.js", "../src/game/state.js", "../src/game/armed.js", "../src/game/save.js", "../src/game/martial-anim.js"]) {
    assert.ok(!readText(f).includes("?v="), `${f} 에 ?v= 하드코딩 금지`);
  }
});

test("main.js·hero-player.js·state.js·armed.js·save.js 배선: stepWeaponTransition 매 프레임 · 2슬롯 표시 · 기본값 · 세이브 하위 호환", () => {
  const main = readText("../src/game/main.js");
  assert.match(main, /import \{[^}]*stepWeaponTransition[^}]*\} from "\.\/actions\.js"/);
  assert.match(main, /stepHitDispatch\(dt\);\n\s*\/\/ 주무기 2슬롯 자동 발도·납도 전환: 매 프레임 경과·swapAt 스왑·완료 시 초식 실행 \(weapon-slots\.js\)\n\s*stepWeaponTransition\(dt\);/);
  assert.match(main, /weapon: p\.weapon, weaponSlots: S\.weaponSlots/);
  assert.match(main, /ensureTransitionPack\(\); \/\/ 발도\/납도 전환 클립 팩/);
  assert.match(main, /window\.__testWeaponState = \(\) => \(\{/);

  const hp = readText("../src/game/hero-player.js");
  assert.match(hp, /const setWeaponDrawn = \(on\) => setDrawn\(on\);/);
  assert.match(hp, /const setLoadout = \(list\) => \{/);
  assert.match(hp, /if \(o\.weaponSlots\) setLoadout\(\[o\.weaponSlots\.hip, o\.weaponSlots\.back\]\);/);
  assert.match(hp, /setWeapon, setDrawn, setWeaponDrawn, setLoadout/);
  // 비활성 슬롯 무기도 제 슬롯에 수납 표시 (검 든 채 등에 봉 / 봉 든 채 허리에 검)
  assert.match(hp, /for \(const w of equipped\) \{[\s\S]{0,220}o\.sheathed\.visible = !o\.back;[\s\S]{0,120}o\.stowed\.visible = true;/);
  // 기존 단일 무기 규칙 100% 보존
  assert.match(hp, /current\.hand\.visible = drawn;/);
  assert.match(hp, /current\.sheathed\.visible = !drawn && !current\.back;/);
  assert.match(hp, /person\.sword = current && drawn \? current\.hand : null;/);
  assert.match(hp, /weaponInHand: \(\) => !!\(drawn && current\)/);

  const state = readText("../src/game/state.js");
  assert.match(state, /weaponSlots: \{ \.\.\.DEFAULT_WEAPON_SLOTS \}/);
  assert.match(state, /weapon: "sword", weaponDrawn: false/);
  assert.match(state, /export function equipWeaponSlot\(weapon\)/);
  assert.match(state, /export function unequipWeaponSlot\(weapon\)/);
  assert.match(state, /export function setWeaponSlots\(slots\)/);

  const armed = readText("../src/game/armed.js");
  assert.match(armed, /S\.player\.weaponDrawn = S\.player\.armed;/);

  const save = readText("../src/game/save.js");
  assert.match(save, /weaponSlots: \{ \.\.\.\(S\.weaponSlots \|\| \{ hip: "sword", back: null \}\) \}/);
  assert.match(save, /S\.weaponSlots = sanitizeWeaponSlots\(data\.weaponSlots\);/);
  assert.match(save, /p\.weapon = sanitizeActiveWeapon\(data\.player\.weapon, S\.weaponSlots\);/);
  assert.match(save, /p\.weaponDrawn = p\.armed;/);

  const ma = readText("../src/game/martial-anim.js");
  assert.match(ma, /export function ensureTransitionPack\(\)/);
  assert.match(ma, /loadClipPack\("anims_transition"\)/);
});
