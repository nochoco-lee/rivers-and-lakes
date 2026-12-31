// 실연(實演) 회귀 테스트 — 2026-12-30
//  A) 목각인형 스프링 물리: 하수 < 숙련 < 고수 (최대 기울기·지속 시간·파편/링/소리 등급)
//     · 감쇠 진동이 0으로 돌아온다 · 쳐는 방향으로 기운다
//     · NPC 능력치(프로필)와 플레이어 실제 무공 상태가 등급으로 깔끔하게 대응
//  B) 매화장 경공 실연: 사범의 8기둥 포물선 등반(높이 4.45m 정상)·승종 1회·바닥 복귀
//     · 플레이어 등반 중에는 바닥에서 기다린다 · 수련승 3번 기둥 미끄러짐과 대사
//     · 플레이어의 등반 타이머/PB 상태(S.plumClimb)를 건드리지 않는다
//  C) 소림 매화장 이름표 손질: 정상 기둥·플레이어 이름표와 겹치지 않게 올라갔다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DUMMY_TIERS, DUMMY_TIER_THRESHOLDS, dummyTierForPower, dummyHitBurst, createDummyState,
  strikeDummy, stepDummySpring, dummySettleSeconds, npcStrikePower, playerStrikePower,
  PLUM_DEMO_TIMING, PLUM_DEMO_SKY_TOP_INDEX, NOVICE_SLIP_LINE, createPlumDemoState, stepPlumDemo, plumDemoStart,
  debugPlacePlumMaster, stageOfXp,
} from "../src/game/mastery-demo.js";
import { climbCourseWorld, PLUM_CLIMB_POLES, PLUM_CLIMB_SUMMIT_INDEX } from "../src/game/plum-climb.js";
import { PLUM_START, courtyardSpec } from "../src/game/courtyard-kits-spec.js";
import { idleClimbState, startClimbRun, stepClimbRun } from "../src/game/plum-climb.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const profiles = JSON.parse(read("../data/npc-profiles/shaolin.json")).profiles as any[];
const profById = new Map(profiles.map((p) => [p.id, p]));

// ── A. 목각인형 스프링 물리 ─────────────────────────────────────────
function measureStrike(power: number, dirX = 1, dirZ = 0) {
  let { state, burst } = strikeDummy(createDummyState(), power, { dirX, dirZ });
  let t = 0, peak = 0, settle: number | null = null, restRun = 0;
  const dt = 1 / 60;
  let axAtPeak = 0, azAtPeak = 0;
  while (t < 20) {
    const r = stepDummySpring(state, dt);
    state = r.state; t += dt;
    if (r.deg > peak) { peak = r.deg; axAtPeak = state.ax; azAtPeak = state.az; }
    if (r.deg < 0.25) restRun += dt; else restRun = 0;
    if (restRun >= 0.3 && t > 0.5) { settle = t; break; }
  }
  return { burst, peak, settle: settle ?? Infinity, state, axAtPeak, azAtPeak };
}

test("목인 등급 경계: <30 하수 · 30~64 숙련 · >=65 고수", () => {
  assert.equal(DUMMY_TIER_THRESHOLDS.noviceBelow, 30);
  assert.equal(DUMMY_TIER_THRESHOLDS.adeptBelow, 65);
  assert.equal(dummyTierForPower(0).key, "novice");
  assert.equal(dummyTierForPower(29.9).key, "novice");
  assert.equal(dummyTierForPower(30).key, "adept");
  assert.equal(dummyTierForPower(64.9).key, "adept");
  assert.equal(dummyTierForPower(65).key, "master");
  assert.equal(dummyTierForPower(100).key, "master");
  assert.equal(dummyTierForPower(NaN).key, "novice", "NaN 안전");
  assert.ok(DUMMY_TIERS.novice.maxTiltDeg >= 3 && DUMMY_TIERS.novice.maxTiltDeg <= 5);
  assert.ok(DUMMY_TIERS.adept.maxTiltDeg >= 12 && DUMMY_TIERS.adept.maxTiltDeg <= 18);
  assert.ok(DUMMY_TIERS.master.maxTiltDeg >= 28 && DUMMY_TIERS.master.maxTiltDeg <= 38);
  assert.equal(DUMMY_TIERS.novice.ring, false);
  assert.equal(DUMMY_TIERS.adept.ring, true);
  assert.equal(DUMMY_TIERS.master.ring, true);
  assert.ok(DUMMY_TIERS.master.chipCount >= 8 && DUMMY_TIERS.master.chipCount > DUMMY_TIERS.adept.chipCount);
  assert.equal(DUMMY_TIERS.novice.chipCount, 0);
  assert.equal(DUMMY_TIERS.novice.sound, "툭");
  assert.equal(DUMMY_TIERS.adept.sound, "탁!");
  assert.equal(DUMMY_TIERS.master.sound, "콰앙!");
});

test("목인 스프링: 세 등급 최대 기울기가 목표 범위 안이고 엄격히 커진다 (하수 < 숙련 < 고수)", () => {
  const n = measureStrike(15), a = measureStrike(45), m = measureStrike(90);
  assert.equal(n.burst.tier, "novice"); assert.equal(a.burst.tier, "adept"); assert.equal(m.burst.tier, "master");
  // 목표 최대 각도와 실제 적분 최대가 거의 일치 (±0.3°)
  for (const r of [n, a, m]) {
    assert.ok(Math.abs(r.peak - r.burst.maxTiltDeg) < 0.3, `peak ${r.peak.toFixed(2)} ≈ ${r.burst.maxTiltDeg}`);
  }
  assert.ok(n.peak >= 3 && n.peak <= 5, `하수 ${n.peak.toFixed(2)}°`);
  assert.ok(a.peak >= 12 && a.peak <= 18, `숙련 ${a.peak.toFixed(2)}°`);
  assert.ok(m.peak >= 28 && m.peak <= 38, `고수 ${m.peak.toFixed(2)}°`);
  assert.ok(n.peak < a.peak && a.peak < m.peak, "기울기 엄격 순서");
  assert.ok(n.peak * 3 < m.peak, "고수는 하수의 3배 이상");
});

test("목인 스프링: 지속 시간도 엄격히 커지고(하수 < 숙련 < 고수), 감쇠해 정확히 0으로 돌아온다", () => {
  const n = measureStrike(15), a = measureStrike(45), m = measureStrike(90);
  assert.ok(n.settle < a.settle && a.settle < m.settle,
    `잦아드는 시간 ${n.settle.toFixed(2)} < ${a.settle.toFixed(2)} < ${m.settle.toFixed(2)}`);
  assert.ok(m.settle > 3.5 && m.settle < 8, `고수 여운 ${m.settle.toFixed(2)}s`);
  // 충분히 오래 두면 0으로 돌아온다
  let { state } = strikeDummy(createDummyState(), 95, { dirX: 0.6, dirZ: 0.8 });
  for (let i = 0; i < 60 * 15; i++) state = stepDummySpring(state, 1 / 60).state;
  const deg = Math.hypot(state.ax, state.az) * 180 / Math.PI;
  assert.ok(deg < 0.05, `15초 뒤 기울기 ${deg.toFixed(4)}°`);
  assert.ok(Math.hypot(state.vx, state.vz) < 0.02, "속도 0");
});

test("목인 스프링: 쳐는 방향으로 기울고, 여러 번 맞으면 더 세게 휘몰아친다", () => {
  // +x 방향 타격 → +x 쪽 기울기 (ax > 0, az == 0)
  const x = measureStrike(70, 1, 0);
  assert.ok(x.axAtPeak > 0.4 && Math.abs(x.azAtPeak) < 1e-6, "x축 기울기");
  const z = measureStrike(70, 0, 1);
  assert.ok(z.azAtPeak > 0.4 && Math.abs(z.axAtPeak) < 1e-6, "z축 기울기");
  const diag = measureStrike(70, 3, 4);
  assert.ok(Math.abs(diag.axAtPeak) > 0.1 && Math.abs(diag.azAtPeak) > 0.1, "대각선");
  // 같은 타격을 한 번 더 얹으면 최대 각도가 커진다
  const one = strikeDummy(createDummyState(), 45, { dirX: 1, dirZ: 0 }).state;
  let st = one, peak1 = 0;
  for (let i = 0; i < 120; i++) { const r = stepDummySpring(st, 1 / 120); st = r.state; peak1 = Math.max(peak1, r.deg); }
  const two = strikeDummy(createDummyState(), 45, { dirX: 1, dirZ: 0 }).state;
  let peak2 = 0;
  for (let i = 0; i < 30; i++) { const r = stepDummySpring(two, 1 / 120); peak2 = Math.max(peak2, r.deg); }
  const both = strikeDummy(two, 45, { dirX: 1, dirZ: 0 }).state;
  let peakBoth = 0;
  for (let i = 0; i < 240; i++) { const r = stepDummySpring(both, 1 / 120); peakBoth = Math.max(peakBoth, r.deg); }
  assert.ok(peakBoth > peak2, "연속 타격 누적");
  // 원본 상태 불변 (순수)
  const base = createDummyState();
  const res = strikeDummy(base, 90, { dirX: 1, dirZ: 0 });
  assert.equal(base.vx, 0, "원본 불변");
  assert.ok(res.state.vx > 0);
});

test("목인 실연: NPC 프로필 능력치·플레이어 실제 무공 상태가 등급으로 깔끔하게 대응한다", () => {
  // 소림 프로필 — 방장·장로·연무장 사범은 고수, 소림 무승(각명)·행자승은 하수
  assert.ok(npcStrikePower(profById.get("shaolin_abbot").stats) >= 90);
  assert.equal(dummyTierForPower(npcStrikePower(profById.get("shaolin_abbot").stats)).key, "master");
  assert.equal(dummyTierForPower(npcStrikePower(profById.get("shaolin_elder").stats)).key, "master");
  assert.equal(dummyTierForPower(npcStrikePower(profById.get("shaolin_npc1").stats)).key, "master",
    "연무장 사형 법오(78/74) = 고수 실연");
  assert.equal(dummyTierForPower(npcStrikePower(profById.get("shaolin_disciple2").stats)).key, "novice",
    "소림 무승 각명(28/22) = 하수 실연");
  assert.equal(dummyTierForPower(npcStrikePower(profById.get("shaolin_waiter").stats)).key, "novice");
  assert.ok(npcStrikePower(profById.get("shaolin_plum_master").stats) > npcStrikePower(profById.get("shaolin_plum_disciple").stats));

  // 플레이어: 새 캐릭터(익힌 무공 1개 입문·xp 0)는 하수
  assert.equal(stageOfXp(0), 1);
  const fresh = playerStrikePower({ learned: { basic: { xp: 0 } }, active: ["basic"], attackBonus: 0 });
  assert.ok(fresh < 30, `새 플레이어 ${fresh} < 30`);
  assert.equal(dummyTierForPower(fresh).key, "novice");
  // 무공 없음 → 더 낮은 하수
  assert.equal(dummyTierForPower(playerStrikePower({ learned: {}, active: [] })).key, "novice");
  // 성장: 입문 → 대성 → 극의 단계마다 세기가 오르고 숙련도에 단조 증가
  const p1 = playerStrikePower({ learned: { a: { xp: 0 } }, active: ["a"] });
  const p2 = playerStrikePower({ learned: { a: { xp: 50 } }, active: ["a"] });
  const p3 = playerStrikePower({ learned: { a: { xp: 150 } }, active: ["a"] });
  const p4 = playerStrikePower({ learned: { a: { xp: 350 } }, active: ["a"] });
  assert.ok(p1 < p2 && p2 < p3 && p3 < p4, `단조 증가 ${p1}<${p2}<${p3}<${p4}`);
  assert.equal(dummyTierForPower(p3).key, "adept", "대성 = 숙련");
  assert.equal(dummyTierForPower(p4).key, "master", "극의 = 고수");
  assert.ok(p4 >= 65);
  // 두 무공 운용 + 공격 보너스 → 최상위
  const strong = playerStrikePower({ learned: { a: { xp: 350 }, b: { xp: 350 } }, active: ["a", "b"], attackBonus: 10 });
  assert.equal(strong, 100, "상한 100");
  // 같은 상태로 다시 계산해도 동일 (결정적)
  assert.equal(playerStrikePower({ learned: { a: { xp: 150 } }, active: ["a"] }), p3);
  // 무공은 배웠지만 운용 슬롯에 없으면 active 기준으로 계산 (운용 중 무공만 실전에 쓰인다)
  const idleArt = playerStrikePower({ learned: { a: { xp: 350 }, b: { xp: 0 } }, active: ["b"] });
  assert.ok(idleArt < 30, `운용 중인 무공(입문) 기준 ${idleArt}`);
});

// ── B. 매화장 경공 실연 ─────────────────────────────────────────────
const course = climbCourseWorld({ cx: 134, cz: -23, by: 0 });

function runPlumDemo(opts: { playerClimbing?: boolean | (() => boolean); seconds?: number; dt?: number } = {}) {
  let st = createPlumDemoState(course);
  const events: any[] = [];
  const dt = opts.dt ?? 1 / 30;
  const total = opts.seconds ?? 40;
  const steps = Math.round(total / dt);
  let maxMasterY = 0, maxSummitY = 0, bellEvents = 0;
  for (let i = 0; i < steps; i++) {
    const pc = typeof opts.playerClimbing === "function" ? opts.playerClimbing()
      : !!opts.playerClimbing;
    const r = stepPlumDemo(st, dt, { course, playerClimbing: pc });
    st = r.state;
    for (const ev of r.events) {
      events.push(ev);
      if (ev.actor === "master" && ev.type === "bell") bellEvents++;
    }
    maxMasterY = Math.max(maxMasterY, st.master.pos.y);
    if (st.master.phase === "summit") maxSummitY = Math.max(maxSummitY, st.master.pos.y);
  }
  return { st, events, maxMasterY, maxSummitY, bellEvents };
}

test("매화장 실연: 사범이 시발점→1번→…→8번(범인 승종 4.45m)까지 착지하고, 다음 바퀴엔 하늘 나선 20번 월광 기둥(40.73m)까지 오른다", () => {
  const start = plumDemoStart(course);
  assert.ok(Math.abs(start.x - (134 + PLUM_START.lx)) < 1e-9 && Math.abs(start.z - (-23 + PLUM_START.lz)) < 1e-9,
    "시발점 = courtyard-kits-spec.PLUM_START");
  const r = runPlumDemo({ seconds: 12.2 });
  const lands = r.events.filter((e) => e.actor === "master" && e.type === "landed").map((e) => e.pole);
  // 첫 한 바퀴: 0..7 순서로 모두 밟는다
  assert.deepEqual(lands.slice(0, 8), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(r.events.some((e) => e.actor === "master" && e.type === "summit" && e.pole === 7), "8번 범인 승종 발판");
  assert.equal(r.bellEvents, 1, "한 바퀴에 범인 승종 1회");
  assert.ok(Math.abs(r.maxSummitY - 4.45) < 1e-6, `8번 높이 4.45m (실제 ${r.maxSummitY})`);
  assert.equal(PLUM_CLIMB_POLES[7].h, 4.45, "8번 범인 승종 기둥 4.45m");
  const summitH = PLUM_CLIMB_POLES[PLUM_CLIMB_SUMMIT_INDEX].h;
  assert.ok(summitH >= 54 && summitH <= 62, `24번 천상 현경 승종 ${summitH}m (54~62m 순수 물리 나선)`);
  assert.ok(Math.abs(summitH - 61.58) < 1e-9, "24번 현경 승종 61.58m");
  // 포물선: 도약 구간에서 직선 보간 높이보다 항상 위 (꼭대기 arc 0.85m)
  let st = createPlumDemoState(course);
  let maxArcBoost = 0, sawHop = false;
  for (let i = 0; i < 30 * 12; i++) {
    const prev = st.master;
    const res = stepPlumDemo(st, 1 / 60, { course, playerClimbing: false });
    st = res.state;
    const m = st.master;
    if (m.phase === "hop" && m.hop >= 1 && prev.phase === "hop") {
      const u = Math.min(1, m.t / PLUM_DEMO_TIMING.hopTime);
      const lin = m.from.y + (m.to.y - m.from.y) * u;
      maxArcBoost = Math.max(maxArcBoost, m.pos.y - lin);
      sawHop = true;
    }
  }
  assert.ok(sawHop, "기둥 사이 도약 구간 있음");
  assert.ok(maxArcBoost > 0.7, `포물선 최고 보정 ${maxArcBoost.toFixed(2)}m ≈ 0.85m`);
  // 반복: 46초에 범인 승종 2번 + 하늘 나선 정거장 1번
  const multi = runPlumDemo({ seconds: 46 });
  assert.ok(multi.bellEvents >= 2, `반복 범인 승종 ${multi.bellEvents}회`);
  assert.ok(multi.events.some((e) => e.actor === "master" && e.type === "perch" && e.pole === PLUM_DEMO_SKY_TOP_INDEX), "하늘 나선 20번 기둥 perch");
  const skyTopH = PLUM_CLIMB_POLES[PLUM_DEMO_SKY_TOP_INDEX].h; // 초절정 2 · 월광 기둥 40.73m
  assert.ok(multi.maxMasterY >= skyTopH - 1e-6, `청운이 하늘 기둥 ${skyTopH}m 위까지 오른다 (${multi.maxMasterY.toFixed(2)}m)`);
  assert.ok(multi.events.filter((e) => e.actor === "master" && e.type === "bell").every((e) => e.pole === 7), "승종은 8번 범인 승종뿐 (천상 승종은 주인공 몫)");
  // 복귀 후 시발점 바닥에 다시 서 있다
  const final = runPlumDemo({ seconds: 16 }).st.master;
  assert.ok(final.phase === "wait" || final.phase === "hop", "한 바퀴 뒤 다시 대기/재시작");
  // 16초 시점은 이미 복귀했거나 새 바퀴 — phase wait 이면 바닥 높이
  if (final.phase === "wait") assert.ok(Math.abs(final.pos.y) < 1e-9, "바닥 복귀");
});

test("매화장 실연: 플레이어가 등반 중이면 사범은 바닥에서 기다린다 (등반 런·기록 불변)", () => {
  const start = plumDemoStart(course);
  // 30초 내내 playerClimbing=true → 사범·수련승 모두 시발점에서 떠나지 않는다
  const r = runPlumDemo({ seconds: 30, playerClimbing: true });
  assert.equal(r.events.filter((e) => e.actor === "master" && e.type === "hopStart").length, 0);
  assert.equal(r.events.filter((e) => e.actor === "novice" && e.type === "hopStart").length, 0);
  assert.ok(Math.abs(r.st.master.pos.x - start.x) < 1e-9 && Math.abs(r.st.master.pos.y) < 1e-9);
  assert.equal(r.st.master.phase, "wait");
  assert.equal(r.maxMasterY, 0, "한 번도 공중으로 뜨지 않는다");
  // 플레이어 등반이 끝나면 이어서 오른다
  let st = createPlumDemoState(course);
  for (let i = 0; i < 30 * 10; i++) st = stepPlumDemo(st, 1 / 30, { course, playerClimbing: true }).state;
  let started = false;
  for (let i = 0; i < 30 * 8; i++) {
    const res = stepPlumDemo(st, 1 / 30, { course, playerClimbing: false });
    st = res.state;
    if (res.events.some((e) => e.actor === "master" && e.type === "hopStart")) started = true;
  }
  assert.ok(started, "등반 종료 뒤 사범이 다시 오른다");
  // 플레이어 등반 런은 실연과 무관하게 그대로다 (순수 상태 기계 교차 검증)
  const playerRun = startClimbRun(idleClimbState(), "station");
  const frame = { dtMs: 100, grounded: false, downed: false, x: 0, y: 0, z: 0, onFloor: true, inZone: true,
    poles: course.poles, bell: course.bell };
  const before = JSON.stringify(playerRun);
  const res = stepClimbRun(playerRun, frame);
  runPlumDemo({ seconds: 5 });
  assert.equal(JSON.stringify(playerRun), before, "실연이 플레이어 런 객체를 바꾸지 않는다");
  assert.ok(res.run.active && res.run.elapsedMs === 100, "플레이어 타이머는 자기 틱만큼만 흐른다");
  // 런타임 소스: S.plumClimb 에 쓰는 코드가 없다 (플레이어 타이머/PB 침범 금지)
  const rtSrc = read("../src/game/mastery-runtime.js");
  assert.ok(!/S\.plumClimb\s*=/.test(rtSrc), "런타임이 S.plumClimb 을 덮어쓰지 않는다");
  assert.ok(/S\.plumClimb\s*&&\s*S\.plumClimb\.active/.test(rtSrc), "등반 중 판정은 읽기만 한다");
});

test("매화장 실연: 오르던 사범도 플레이어가 등반을 시작하면 바닥으로 내려와 기다린다", () => {
  // 8초 진행: 사범이 기둥을 오르는 중
  let st = createPlumDemoState(course);
  for (let i = 0; i < 30 * 8; i++) st = stepPlumDemo(st, 1 / 30, { course, playerClimbing: false }).state;
  assert.ok(st.master.phase === "hop" || st.master.phase === "summit", `오르는 중 phase=${st.master.phase}`);
  // 플레이어 등반 시작 → yield 후 바닥 대기
  let sawYield = false;
  for (let i = 0; i < 30 * 4; i++) {
    const res = stepPlumDemo(st, 1 / 30, { course, playerClimbing: true });
    st = res.state;
    if (res.events.some((e) => e.actor === "master" && e.type === "yield")) sawYield = true;
  }
  assert.ok(sawYield, "yield 이벤트");
  assert.equal(st.master.phase, "wait");
  assert.ok(Math.abs(st.master.pos.y) < 1e-9 && Math.abs(st.master.pos.x - plumDemoStart(course).x) < 1e-9);
  // 플레이어 등반이 끝나면 다시 오른다
  let started = false;
  for (let i = 0; i < 30 * 12; i++) {
    const res = stepPlumDemo(st, 1 / 30, { course, playerClimbing: false });
    st = res.state;
    if (res.events.some((e) => e.actor === "master" && e.type === "hopStart")) started = true;
  }
  assert.ok(started);
});

test("매화장 실연: 수련승은 1·2번 기둥을 밟고 3번 기둥에서 미끄러져 바닥으로 떨어진다", () => {
  const r = runPlumDemo({ seconds: 20 });
  const lands = r.events.filter((e) => e.actor === "novice" && e.type === "landed").map((e) => e.pole);
  assert.ok(lands.includes(0) && lands.includes(1), "1·2번 기둥 착지");
  assert.ok(!lands.includes(2), "3번 기둥은 밟지 못한다");
  const slip = r.events.find((e) => e.actor === "novice" && e.type === "slip");
  assert.ok(slip, "미끄러짐 이벤트");
  assert.ok(slip.y > course.poles[1].h && slip.y < course.poles[2].h + 1, "2번과 3번 기둥 사이 높이에서 미끄러진다");
  const slipLand = r.events.find((e) => e.actor === "novice" && e.type === "slipLanded");
  assert.ok(slipLand, "바닥 착지");
  assert.ok(Math.abs(slipLand.y - course.baseY) < 1e-9, "바닥 높이로 떨어진다");
  assert.equal(slipLand.line, NOVICE_SLIP_LINE);
  assert.equal(NOVICE_SLIP_LINE, "앗, 3번 기둥이 아직 높군!");
  // 회복 뒤 다시 시발점으로 돌아와 반복한다
  const later = runPlumDemo({ seconds: 30 });
  const slipCount = later.events.filter((e) => e.actor === "novice" && e.type === "slipLanded").length;
  assert.ok(slipCount >= 2, `미끄러짐 반복 ${slipCount}회`);
});

test("매화장 실연: ?test=1 훅(debugPlacePlumMaster)이 정상 기둥 위 승종 자세를 만든다", () => {
  const st = debugPlacePlumMaster(course, 7);
  assert.equal(st.master.phase, "summit");
  assert.ok(Math.abs(st.master.pos.y - 4.45) < 1e-9);
  assert.ok(Math.abs(st.master.pos.x - course.poles[7].x) < 1e-9 && Math.abs(st.master.pos.z - course.poles[7].z) < 1e-9);
  assert.equal(st.master.bellRung, true, "승종은 이미 울린 상태로 고정");
  // 정상이 아니면 그 기둥 위에서 다시 도약을 이어 간다
  const mid = debugPlacePlumMaster(course, 4);
  assert.ok(Math.abs(mid.master.pos.y - course.poles[4].h) < 1e-9);
  // 훅 뒤 한 틱: 정상 자세가 유지된다
  const r = stepPlumDemo(st, 1 / 30, { course, playerClimbing: false });
  assert.ok(Math.abs(r.state.master.pos.y - 4.45) < 1e-9);
  assert.equal(r.events.filter((e) => e.actor === "master" && e.type === "bell").length, 0, "중복 승종 없음");
});

// ── C. 소림 매화장 이름표 손질 ─────────────────────────────────────
test("소림 매화장 이름표: 정상 기둥(4.45m)·승종과 겹치지 않게 올라가고 궁도 쪽으로 비켰다", () => {
  const layouts = JSON.parse(read("../data/hub-layouts.json"));
  const shaolin = layouts.layouts.find((l: any) => l.id === "shaolin");
  const el = shaolin.elements.find((e: any) => e.kind === "courtyard" && e.kit === "plum_archery");
  const spec = courtyardSpec(el);
  assert.ok(spec.climb, "소림 매화장은 실제 등반 코스");
  const oldY = spec.by + 4.6;
  assert.ok(spec.label.y >= oldY + 1.5, `이름표 높이 ${spec.label.y} ≥ ${oldY + 1.5}`);
  const summit = course.poles[PLUM_CLIMB_SUMMIT_INDEX];
  const dSummit = Math.hypot(spec.label.x - summit.x, spec.label.z - summit.z);
  assert.ok(dSummit >= 2.8, `정상 기둥과 수평 거리 ${dSummit.toFixed(2)}m ≥ 2.8m`);
  // 61.58m 나선이 넓어져도 이름표는 24개 기둥 어느 것과도 수평으로 겹치지 않는다
  for (const p of course.poles) {
    const d = Math.hypot(spec.label.x - p.x, spec.label.z - p.z);
    assert.ok(d >= 2.2, `이름표와 ${p.index + 1}번 기둥 수평 거리 ${d.toFixed(2)}m ≥ 2.2m`);
  }
  // 이름표는 여전히 궁도 쪽(+x·+z) 입구 위로 비켜 있다
  assert.ok(spec.label.x > spec.cx && spec.label.z > spec.cz, "이름표는 궁도 남동쪽");
  // 다른 거점 매화장(비-climb) 이름표는 그대로 (범위 밖 수정 금지)
  const jinanEl = layouts.layouts.find((l: any) => l.id === "jinan")
    .elements.find((e: any) => e.kind === "courtyard" && e.kit === "plum_archery");
  const js = courtyardSpec(jinanEl);
  assert.ok(Math.abs(js.label.y - (js.by + 4.6)) < 1e-9 && Math.abs(js.label.z - (js.cz + 1.0)) < 1e-9,
    "다른 거점 매화장 이름표는 그대로");
});
