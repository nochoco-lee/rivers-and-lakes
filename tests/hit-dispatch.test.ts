// tests/hit-dispatch.test.ts — 다단타격 런타임 디스패처 단위 테스트
//
//  · computeHitDamages: dmgRatio 분할 + 마지막 타격이 반올림 오차 흡수(합 == totalDmg)
//  · normalizeClipTiming: 실제 anims_palm.gltf extras.clipDefs(palm_strike 5연타) 메타 정규화
//  · createHitDispatcher: 시점 발동·dodgeCancel/superArmor/cancelAfter·timeScale 곱셈 동기화·dt 스파이크
//  · actions.js / main.js 런타임 정적 계약(단일 applyStrikeHit, 곱셈 timeScale, tryDash 캔슬,
//    hurtPlayer superArmor, stepHitDispatch 호출, trainTechnique 1회 가드)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import { computeHitDamages, normalizeClipTiming, createHitDispatcher } from "../src/game/hit-dispatch.js";

const readText = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const readJson = (rel: string) => JSON.parse(readText(rel));

const palmGltf = readJson("../assets/models/anims_palm.gltf");
const sharedGltf = readJson("../assets/models/shared_anims.gltf");
const palmMeta = palmGltf.extras.clipDefs.palm_strike;
const PALM_T = [0.3, 0.72, 1.15, 1.58, 2.02];
const PALM_RATIO = [0.15, 0.15, 0.15, 0.15, 0.4];

/** 고정 소량 dt 로 timeScale 만큼 진행시키며 실제 발동 시각(realSec)·누적 피해를 기록한다 */
function runUntil(d, durationSec, dt = 1 / 2400, onHit?: (hit: any, ctx: any) => void) {
  const fired: Array<{ t: number; real: number; dmg: number; ratio: number; index: number }> = [];
  const onHitHandler = (hit: any, ctx: any) => {
    fired.push({ t: hit.t, real: ctx.elapsed / ctx.timeScale, dmg: hit.dmg, ratio: hit.ratio, index: ctx.index });
    if (onHit) onHit(hit, ctx);
  };
  const seq = d.start({ ...d._spec, onHit: onHitHandler });
  const timeScale = seq ? seq.timeScale : (d._spec.timeScale || 1);
  const steps = Math.ceil(durationSec / dt);
  let acc = 0;
  for (let i = 0; i < steps; i++) {
    d.step(dt);
    acc += dt;
    void acc;
  }
  void timeScale;
  return fired;
}

// ============================================================
// 1) computeHitDamages — 반올림 오차는 마지막 타격이 흡수해 합 == totalDmg
// ============================================================
test("computeHitDamages: totalDmg 100·101·77·13·1 모두 합이 정확히 totalDmg (마지막 타격이 오차 흡수)", () => {
  const expected: Record<number, number[]> = {
    100: [15, 15, 15, 15, 40],
    101: [15, 15, 15, 15, 41],
    77: [12, 12, 12, 12, 29],
    13: [2, 2, 2, 2, 5],
    1: [0, 0, 0, 0, 1],
  };
  for (const total of [100, 101, 77, 13, 1]) {
    const dmg = computeHitDamages(total, palmMeta.hits);
    assert.deepEqual(dmg, expected[total], `totalDmg ${total}`);
    assert.equal(dmg.reduce((a: number, b: number) => a + b, 0), total, `합 == ${total}`);
  }
  // 0 피해·비정수 피해도 합이 정확하고 음수 피해가 없다
  assert.deepEqual(computeHitDamages(0, palmMeta.hits), [0, 0, 0, 0, 0]);
  for (const total of [3, 7, 11, 19, 25, 37, 61, 89, 123, 999]) {
    const dmg = computeHitDamages(total, palmMeta.hits);
    assert.equal(dmg.reduce((a: number, b: number) => a + b, 0), total, `total ${total} 합`);
    assert.ok(dmg.every((v: number) => Number.isInteger(v) && v >= 0), `total ${total} 비음수 정수`);
  }
  // 잘못된 입력은 명시적으로 거부
  assert.throws(() => computeHitDamages(-1, palmMeta.hits));
  assert.throws(() => computeHitDamages(10, []));
});

// ============================================================
// 2) palm_strike 5타 시점·순서·비율 (실제 anims_palm.gltf extras.clipDefs)
// ============================================================
test("palm_strike 5연타: 시점 0.30/0.72/1.15/1.58/2.02s · 비율 15/15/15/15/40 · 순서·개수·피해 합 정확", () => {
  assert.equal(palmMeta.role, "family");
  assert.equal(palmMeta.duration, 2.4);
  const timing = normalizeClipTiming(palmMeta);
  assert.ok(timing, "정규화 결과");
  assert.deepEqual(timing.hits.map((h: any) => h.t), PALM_T);
  assert.deepEqual(timing.hits.map((h: any) => h.dmgRatio), PALM_RATIO);
  assert.equal(timing.cancelAfter, 2.05);
  assert.equal(timing.dodgeCancel, true);
  assert.equal(timing.superArmor, true);

  const d = createHitDispatcher();
  d._spec = { artId: "jianghu_xingyi_fist", clip: "palm_strike", timeScale: 1, hits: timing.hits,
    duration: 2.4, cancelAfter: timing.cancelAfter, dodgeCancel: timing.dodgeCancel,
    superArmor: timing.superArmor, totalDmg: 100, payload: { totalDmg: 100 } };
  const fired = runUntil(d, 2.6);
  assert.equal(fired.length, 5, "5타 모두 발동");
  assert.deepEqual(fired.map((f) => f.index), [0, 1, 2, 3, 4], "순서 0→4");
  assert.deepEqual(fired.map((f) => f.t), PALM_T);
  assert.deepEqual(fired.map((f) => f.ratio), PALM_RATIO);
  assert.deepEqual(fired.map((f) => f.dmg), [15, 15, 15, 15, 40]);
  assert.equal(fired.reduce((s, f) => s + f.dmg, 0), 100, "합계 == 총피해");
  for (const f of fired) assert.ok(Math.abs(f.real - f.t) < 0.01, `발동 실시각 ${f.real} ≈ ${f.t}`);
  assert.equal(d.active, null, "duration 경과 후 종료");
});

// ============================================================
// 3) dodgeCancel: true — 3타 후 캔슬하면 4·5타 미발동(피해 0)
// ============================================================
test("dodgeCancel: true — 3타(1.15s) 후 경공 캔슬 시 4·5타 미발동, 남은 피해 0", () => {
  const timing = normalizeClipTiming(palmMeta);
  assert.equal(timing.dodgeCancel, true);
  const d = createHitDispatcher();
  const hits: number[] = [];
  d.start({ ...timing, clip: "palm_strike", timeScale: 1, totalDmg: 100, duration: 2.4,
    onHit: (h: any) => hits.push(h.dmg) });
  d.step(1.15);
  assert.equal(hits.length, 3, "3타까지 발동");
  assert.equal(d.canDodgeCancel(), true);
  const cancelled = d.cancel({ reason: "dodge" });
  assert.equal(cancelled, true, "dodge 캔슬 허용");
  assert.equal(d.active, null, "시퀀스 즉시 제거");
  d.step(5);
  assert.equal(hits.length, 3, "4·5타 미발동");
  assert.equal(hits.reduce((a: number, b: number) => a + b, 0), 45, "1~3타 피해 45만 적용");
  assert.equal(d.cancel({ reason: "dodge" }), false, "이미 없으면 false");
});

// ============================================================
// 4) dodgeCancel: false — 일반 dodge 캔슬 거부, force(downed)는 즉시 취소
// ============================================================
test("dodgeCancel: false — dodge 캔슬 거부(false, 유지) · force: true 즉시 취소 / 기본값 true", () => {
  const off = normalizeClipTiming({ ...palmMeta, dodgeCancel: false });
  assert.equal(off.dodgeCancel, false);
  const def = normalizeClipTiming({ hits: palmMeta.hits });
  assert.equal(def.dodgeCancel, true, "dodgeCancel 기본값 true");
  assert.equal(def.superArmor, false, "superArmor 기본값 false");
  assert.equal(def.cancelAfter, null, "cancelAfter 없으면 null");

  const d = createHitDispatcher();
  const hits: number[] = [];
  d.start({ ...off, timeScale: 1, totalDmg: 100, duration: 2.4, onHit: (h: any) => hits.push(h.dmg) });
  d.step(1.15);
  assert.equal(hits.length, 3);
  assert.equal(d.canDodgeCancel(), false);
  assert.equal(d.cancel({ reason: "dodge" }), false, "일반 dodge 캔슬 거부");
  assert.notEqual(d.active, null, "시퀀스 유지");
  d.step(0.45); // 1.60s
  assert.equal(hits.length, 4, "거부 후 4타 정상 발동");
  assert.equal(d.cancel({ reason: "dodge", force: true }), true, "force 캔슬은 즉시 취소");
  assert.equal(d.active, null);
  d.step(5);
  assert.equal(hits.length, 4, "취소 뒤 5타 미발동");

  // 재시작 후 downed(force) 즉시 취소·남은 타격 0
  const d2 = createHitDispatcher();
  let n = 0;
  d2.start({ ...off, timeScale: 1, totalDmg: 100, duration: 2.4, onHit: () => { n++; } });
  d2.step(0.3);
  assert.equal(n, 1);
  assert.equal(d2.cancel({ reason: "downed", force: true }), true);
  d2.step(5);
  assert.equal(n, 1, "force 취소 후 추가 타격 0");
});

// ============================================================
// 5) superArmor true/false 구분 및 hasSuperArmor()
// ============================================================
test("superArmor: palm_strike true → 활성 중 hasSuperArmor() true, 종료/취소 후 false · false 메타는 false", () => {
  const on = normalizeClipTiming(palmMeta);
  assert.equal(on.superArmor, true);
  const d = createHitDispatcher();
  d.start({ ...on, timeScale: 1, totalDmg: 100, duration: 2.4 });
  assert.equal(d.hasSuperArmor(), true);
  d.step(1.0);
  assert.equal(d.hasSuperArmor(), true, "시퀀스 지속 중");
  assert.equal(d.cancel({ reason: "hit" }), true);
  assert.equal(d.hasSuperArmor(), false, "취소 후");

  d.start({ ...on, timeScale: 1, totalDmg: 100, duration: 2.4 });
  d.step(2.5);
  assert.equal(d.active, null);
  assert.equal(d.hasSuperArmor(), false, "종료 후");

  const off = normalizeClipTiming({ ...palmMeta, superArmor: false });
  d.start({ ...off, timeScale: 1, totalDmg: 100, duration: 2.4 });
  assert.equal(d.hasSuperArmor(), false, "superArmor:false");
  assert.equal(createHitDispatcher().hasSuperArmor(), false, "비활성 false");
});

// ============================================================
// 6) timeScale 곱셈 동기화: 1.025 * 1.2 = 1.23 → 모든 hit 실시각 = t / 1.23
// ============================================================
test("timeScale 1.025 × 1.2 = 1.23: 모든 hit 발동 실시각이 t / 1.23 으로 정확히 단축", () => {
  const attack = 1.025, clipTs = 1.2;
  const timeScale = attack * clipTs;
  assert.ok(Math.abs(timeScale - 1.23) < 1e-12, `곱 ${timeScale}`);
  const timing = normalizeClipTiming(palmMeta);
  const d = createHitDispatcher();
  const fired: Array<{ t: number; real: number; elapsed: number }> = [];
  d.start({ ...timing, timeScale, totalDmg: 100, duration: 2.4,
    onHit: (h: any, ctx: any) => fired.push({ t: h.t, real: ctx.elapsed / timeScale, elapsed: ctx.elapsed }) });
  // 각 hit 직전 정확히 0.001s 전까지는 아직 미발동, 경계를 넘겨야 발동
  let prevElapsed = 0;
  for (const t of PALM_T) {
    const before = (t - 0.002) / timeScale;
    d.step(before - prevElapsed / timeScale);
    prevElapsed = before * timeScale;
    const countBefore = fired.length;
    assert.equal(fired.length, PALM_T.indexOf(t), `t=${t} 직전 미발동`);
    d.step(0.004 / timeScale);
    prevElapsed = (t + 0.002);
    assert.equal(fired.length, countBefore + 1, `t=${t} 경계 발동`);
  }
  assert.equal(fired.length, 5);
  for (const f of fired) {
    assert.ok(Math.abs(f.t - PALM_T[fired.indexOf(f)]) < 1e-12);
    assert.ok(Math.abs(f.real - f.t / timeScale) < 0.003, `실시각 ${f.real} ≈ ${f.t / timeScale}`);
    assert.ok(f.real < f.t, "1.23배 빨라짐");
  }
  assert.ok(Math.abs(fired[4].real - 2.02 / 1.23) < 0.003, "피니시 2.02/1.23 ≈ 1.642s");
});

// ============================================================
// 7) dt 큰 스파이크 — 순서 보장 발동(건너뛰기 0)
// ============================================================
test("dt 큰 스파이크: step(5) 한 번에도 5타가 순서대로 빠짐없이 발동", () => {
  const timing = normalizeClipTiming(palmMeta);
  const d = createHitDispatcher();
  const order: number[] = [];
  const dmg: number[] = [];
  d.start({ ...timing, timeScale: 1, totalDmg: 100, duration: 2.4,
    onHit: (h: any, ctx: any) => { order.push(ctx.index); dmg.push(h.dmg); } });
  const fired = d.step(5);
  assert.equal(fired, 5, "한 번의 step 에서 5타 모두 발동");
  assert.deepEqual(order, [0, 1, 2, 3, 4], "건너뛰기 0 · 순서 보장");
  assert.deepEqual(dmg, [15, 15, 15, 15, 40]);
  assert.equal(d.active, null, "duration 경과로 종료");
  // duration 이 없으면 마지막 hit 발동 직후 종료
  const d2 = createHitDispatcher();
  let n = 0;
  d2.start({ hits: timing.hits, timeScale: 1, totalDmg: 100, onHit: () => { n++; } });
  d2.step(2.03);
  assert.equal(n, 5);
  assert.equal(d2.active, null, "duration 없으면 마지막 hit 직후 종료");
  // dt <= 0 은 진행하지 않는다
  const d3 = createHitDispatcher();
  d3.start({ ...timing, timeScale: 1, totalDmg: 100, duration: 2.4 });
  d3.step(0.5);
  const e = d3.active.elapsed;
  d3.step(0); d3.step(-2); d3.step(NaN);
  assert.equal(d3.active.elapsed, e, "dt<=0 무진행");
});

// ============================================================
// 8) 메타 없는 클립(idle·swim·bow 등) → normalizeClipTiming null → 기존 즉시 1방 폴백
//    · fist_horse_twin 은 공용 라이브러리(clipDefs 배열)에서 2연타 메타를 얻었다 → 정규화 2타
// ============================================================
test("메타 없는 공용 클립(idle·walk·bow·test_raise_arms·swim): normalizeClipTiming null (즉시 1방 폴백 조건)", () => {
  const defs = sharedGltf.extras.clipDefs;
  const byName = (n: string) => (Array.isArray(defs) ? defs.find((d: any) => d.name === n) : defs?.[n]);
  for (const name of ["idle", "walk", "bow", "test_raise_arms", "swim"]) {
    const meta = byName(name);
    assert.ok(meta, `${name} clipDef 존재`);
    assert.equal(meta.hits, undefined, `${name} 에는 hits 없음`);
    assert.equal(normalizeClipTiming(meta), null, `${name} → 즉시 1방 폴백`);
  }
  assert.equal(normalizeClipTiming(sharedGltf.extras), null, "hits 없는 팩 메타");
  assert.equal(normalizeClipTiming({ hits: [] }), null, "빈 hits");
  assert.equal(normalizeClipTiming(null), null);
  assert.equal(normalizeClipTiming(undefined), null);
  assert.equal(normalizeClipTiming({ hits: [{ t: -1, dmgRatio: 0.5 }] }), null, "음수 t 거부");
  assert.equal(normalizeClipTiming({ hits: [{ t: 0.2, dmgRatio: 0 }] }), null, "dmgRatio 0 거부");
  assert.equal(normalizeClipTiming({ hits: [{ t: "0.2", dmgRatio: 0.5 }] }), null, "문자열 t 거부");
  assert.equal(normalizeClipTiming({ hits: [{ t: 0.2, dmgRatio: -0.1 }] }), null, "음수 비율 거부");
});

test("fist_horse_twin 2연타: 실제 키프레임 정점 0.80s·1.55s · 비율 0.35/0.65(합 1.00) · cancelAfter 1.85s", () => {
  const defs = sharedGltf.extras.clipDefs;
  const twin = Array.isArray(defs) ? defs.find((d: any) => d.name === "fist_horse_twin") : defs?.fist_horse_twin;
  assert.ok(twin, "fist_horse_twin clipDef 존재");
  assert.equal(twin.role, "family");
  assert.equal(twin.weapon, "unarmed");
  assert.equal(twin.duration, 2.2);
  assert.equal(twin.loop, false);
  assert.equal(twin.dodgeCancel, true);
  assert.equal(twin.superArmor, true);
  assert.equal(twin.cancelAfter, 1.85);
  assert.equal(twin.hits.length, 2, "2연타");
  const timing = normalizeClipTiming(twin);
  assert.ok(timing, "2연타 메타 정규화");
  assert.deepEqual(timing.hits.map((h: any) => h.t), [0.80, 1.55]);
  assert.deepEqual(timing.hits.map((h: any) => h.dmgRatio), [0.35, 0.65]);
  assert.equal(timing.hits.reduce((s: number, h: any) => s + h.dmgRatio, 0), 1, "sum(dmgRatio) === 1.00");
  assert.equal(timing.hits[0].sfx, "hit");
  assert.equal(timing.hits[1].sfx, "heavy");
  assert.equal(timing.cancelAfter, 1.85);
  assert.equal(timing.dodgeCancel, true);
  assert.equal(timing.superArmor, true);
  // 2연타 디스패터로 100 피해 → 0.80s 에 35, 1.55s 에 65 가 발동하고 1.85s 부터 행동 캔슬 가능
  const d = createHitDispatcher();
  d.start({ ...timing, clip: "fist_horse_twin", timeScale: 1, totalDmg: 100, duration: twin.duration });
  assert.equal(d.hasSuperArmor(), true);
  assert.equal(d.canDodgeCancel(), true);
  d.step(0.79);
  assert.equal(d.active.nextIdx, 0, "0.79s 아직 미발동");
  d.step(0.02); // 0.81s ≥ 0.80
  assert.equal(d.active.nextIdx, 1, "0.80s 1타 발동");
  assert.equal(d.active.hits[0].dmg, 35);
  d.step(0.71); // 1.52s
  assert.equal(d.active.nextIdx, 1, "1.55s 2타 전");
  d.step(0.04); // 1.56s ≥ 1.55
  assert.equal(d.active.nextIdx, 2, "1.55s 2타 발동");
  assert.equal(d.active.hits[1].dmg, 65);
  assert.equal(d.canActionCancel(), false, "1.56s 잔심 중에는 행동 캔슬 불가");
  d.step(0.27); // 1.83s
  assert.equal(d.canActionCancel(), false, "1.83s < 1.85");
  d.step(0.03); // 1.86s ≥ 1.85
  assert.equal(d.canActionCancel(), true, "1.85s cancelAfter 도달 → 행동 캔슬 가능");
  assert.notEqual(d.active, null, "2.2s 클립은 아직 진행 중");
  // 런타임 폴백 규약: 팩 미로드 폴백(fist_horse_twin)은 여전히 즉시 1방이다
  const acts = readText("../src/game/actions.js");
  assert.match(acts, /const clip = resolved\.source === "fallback" \? null : getClip\(resolved\.clip\);/, "폴백은 clip=null → timing null 유지(즉시 1방)");
});

// ============================================================
// 9) canActionCancel(): cancelAfter 2.05 전/후 false → true
// ============================================================
test("canActionCancel: cancelAfter 2.05 전 false → 경과 후 true (그리고 null 이면 즉시 true)", () => {
  const timing = normalizeClipTiming(palmMeta);
  const d = createHitDispatcher();
  d.start({ ...timing, clip: "palm_strike", timeScale: 1, totalDmg: 100, duration: 2.4 });
  assert.equal(d.canActionCancel(), false, "시작 0s");
  d.step(1.0);
  assert.equal(d.canActionCancel(), false);
  d.step(1.04); // 2.04s
  assert.equal(d.canActionCancel(), false, "2.04 < 2.05");
  assert.notEqual(d.active, null, "아직 시퀀스 활성");
  d.step(0.02); // 2.06s
  assert.equal(d.canActionCancel(), true, "2.06 ≥ 2.05");
  assert.notEqual(d.active, null, "duration 2.4 전까지 활성");
  d.step(0.4); // 2.46s
  assert.equal(d.active, null);
  assert.equal(d.canActionCancel(), false, "비활성 false");

  const noCancel = normalizeClipTiming({ hits: palmMeta.hits });
  d.start({ ...noCancel, timeScale: 1, totalDmg: 100 });
  assert.equal(d.canActionCancel(), true, "cancelAfter null → 즉시 행동 가능");
});

// ============================================================
// 보너스: normalizeClipTiming 비파괴·정렬 · start 교체 · 0.72s 류 honda
// ============================================================
test("normalizeClipTiming: 오름차순 복사본 반환(원본 불변) · start 는 기존 시퀀스를 교체한다", () => {
  const shuffled = { ...palmMeta, hits: [...palmMeta.hits].reverse() };
  const before = JSON.stringify(shuffled);
  const t = normalizeClipTiming(shuffled);
  assert.deepEqual(t.hits.map((h: any) => h.t), PALM_T, "오름차순 정렬");
  assert.equal(JSON.stringify(shuffled), before, "입력 원본 불변");
  assert.notEqual(t.hits, shuffled.hits);
  assert.notEqual(t.hits[0], shuffled.hits[shuffled.hits.length - 1], "원소도 복사");

  const d = createHitDispatcher();
  let a = 0, b = 0;
  d.start({ ...t, timeScale: 1, totalDmg: 100, onHit: () => { a++; } });
  d.start({ ...t, timeScale: 1, totalDmg: 100, onHit: () => { b++; } });
  assert.equal(d.active.nextIdx, 0, "새 시퀀스로 교체");
  d.step(0.3);
  assert.equal(a, 0, "교체된 이전 시퀀스는 발동 0");
  assert.equal(b, 1, "새 시퀀스만 발동");
  // 총피해 미지정 시 hit.dmg 그대로 사용
  const d2 = createHitDispatcher();
  const got: number[] = [];
  d2.start({ hits: [{ t: 0.1, dmgRatio: 1, dmg: 7 }], timeScale: 1, onHit: (h: any) => got.push(h.dmg) });
  d2.step(0.2);
  assert.deepEqual(got, [7]);
});

// ============================================================
// 10) actions.js / main.js 정적 계약
// ============================================================
test("actions.js 정적 계약: 단일 applyStrikeHit · computeTechniqueTimeScale 곱셈 · tryDash 캔슬 · hurtPlayer superArmor · stepHitDispatch", () => {
  const acts = readText("../src/game/actions.js");
  const main = readText("../src/game/main.js");

  // 단일 타격 헬퍼: 정의 1개, 즉시 1방과 다단타격 onHit 두 경로가 모두 applyStrikeHit 를 쓴다
  const defs = acts.match(/function applyStrikeHit\s*\(/g) || [];
  assert.equal(defs.length, 1, "applyStrikeHit 정의는 정확히 1개");
  const calls = acts.match(/applyStrikeHit\(/g) || [];
  assert.ok(calls.length >= 3, `applyStrikeHit 정의+호출 ${calls.length}회 (즉시 1방 + 다단타격 onHit)`);
  assert.match(acts, /function applyStrikeHit\(\{[\s\S]{0,1400}recoverGraceT = 0/);
  assert.match(acts, /function applyStrikeHit\(\{[\s\S]{0,9000}commitCrime\("ASSAULT"/, "즉시 1방과 다단타격이 같은 범죄 규칙 공유");
  assert.match(acts, /function applyStrikeHit\(\{[\s\S]{0,9000}decideForNpc\(n,/, "항복·협상 반응 공유");
  assert.match(acts, /training|trainTechnique\(technique\)/, "수련 경로");

  // computeTechniqueTimeScale: attackSpeedFactor 와 r.timeScale 을 곱셈으로 합친다
  assert.match(acts, /export function computeTechniqueTimeScale\(p, r\)\s*\{[\s\S]{0,420}return attack \* clip;/);
  assert.match(acts, /timeScale: computeTechniqueTimeScale\(S\.player, resolved\)/);
  assert.match(acts, /hero\.playClip\(r\.clip, \{[\s\S]{0,180}timeScale: anim\.timeScale,/);
  assert.match(acts, /startHitSequence\(\{[\s\S]{0,220}timeScale: anim\.timeScale,/);
  assert.equal(/p\.attackSpeedFactor \|\| r\.timeScale \|\| 1/.test(acts), false, "기존 OR 폴백 제거");

  // tryDash: canDodgeCancel → cancel({ reason: "dodge" })
  assert.match(acts, /export function tryDash[\s\S]{0,1800}hitDispatcher\.canDodgeCancel\(\)/);
  assert.match(acts, /hitDispatcher\.cancel\(\{ reason: "dodge" \}\)/);
  assert.match(acts, /if \(!activeSeq \|\| cancelSeqForDodge\) playerMesh\?\.playerHero\?\.cancelActionClip\?\.\(\);/);

  // hurtPlayer: superArmor → hurtT 건너뜀, downed force 취소
  assert.match(acts, /export function hurtPlayer[\s\S]{0,1600}const superArmor = hitDispatcher\.hasSuperArmor\(\);/);
  assert.match(acts, /if \(!superArmor\) p\.hurtT = 0\.3;/);
  assert.match(acts, /p\.hp -= dmg;\s*\n\s*if \(!superArmor\) p\.hurtT = 0\.3;/);
  assert.match(acts, /hitDispatcher\.cancel\(\{ reason: "downed", force: true \}\)/);
  assert.match(acts, /playSfx\("hurt", Math\.min\(1\.2, 0\.5 \+ dmg \/ 20\)\);/, "superArmor 여도 피격음은 유지");

  // stepHitDispatch: 메뉴·정지 시 무진행, downed 시 취소, main.js 매 프레임 호출
  assert.match(acts, /export function stepHitDispatch\(dt\)/);
  assert.match(acts, /return hitDispatcher\.step\(dt\);/);
  assert.match(main, /import \{[^}]*stepHitDispatch[^}]*\} from "\.\/actions\.js"/);
  assert.match(main, /stepHitDispatch\(dt\);/, "main.js 프레임 루프 연동");
  assert.match(main, /getActiveHitSequence\(\)/);
  assert.match(acts, /export function getActiveHitSequence\(\)/);

  // tryTechnique: trainTechnique 1회 가드(trained) · 첫 시전 폴백은 즉시 1방 유지(중간 클립 교체 제거)
  assert.match(acts, /if \(res\.struck && !pl\.trained\) \{ pl\.trained = true; trainTechnique\(technique\); \}/);
  assert.match(acts, /trained: false, crimeCommitted: false/);
  assert.equal(/hero\.actionClip !== FALLBACK_ART_CLIP/.test(acts), false, "44ms 뒤 모션만 다연타로 바꾸던 불일치 제거");
  assert.equal(/FALLBACK_ART_CLIP/.test(acts), false, "폴백 클립 중간 교체 없음");
  assert.match(acts, /ensureArtPack\(anim\.art\)\.catch\(\(\) => \{\}\);/, "첫 시전은 백그라운드 로드만");
  assert.match(acts, /if \(technique && anim\?\.timing && targetsInArc\.length > 0\) \{/, "메타 있을 때만 시퀀스 스케줄");
  assert.match(acts, /normalizeClipTiming\(clip\.userData\)/);
  assert.match(acts, /function startHitSequence\(\{/, "startHitSequence 존재");
  // hit 별 push 분산(technique.push * ratio)
  assert.match(acts, /const push = technique \? \(technique\.push \|\| 0\) \* ratio : 0\.7;/);
  // hit 별 sfx: 기존 사운드 키에 없으면 "hit" 폴백
  assert.match(acts, /function pickHitSfx\(name\) \{\s*\n\s*return typeof name === "string" && HIT_SFX_KEYS\.has\(name\) \? name : "hit";/);
  // poison Math.max 유지
  assert.match(acts, /n\.poisonDps = Math\.max\(n\.poisonDps \|\| 0, technique\.poisonDps\);/);
  // 정적 메타·클립 접근은 rig getClip
  assert.match(acts, /import \{ getClip \} from "\.\/rig\.js";/);
});
