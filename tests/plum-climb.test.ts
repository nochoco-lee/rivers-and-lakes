// 소림 매화장(梅花樁) 24기둥 하늘 나선 경공 등반 코스 회귀 테스트 — 2026-12-30 Stage 3 (순수 물리 · 잠금 0%)
// Stage 1(8기둥 범인 코스) → Stage 2(24기둥 하늘 나선 34m, 경지 잠금) → Stage 3(잠금 없이 높이·거리만으로 오르는 ~61.6m).
//
// 검증 범위:
//  1) 순수 물리: 경지 잠금(M.platformLockTier · physics.groundHeight skip · climbPoleLocked 착지 거부)이 0.
//     24개 기둥 전부가 진짜 발판이고, physics.groundHeight(collision-core.groundHeightFrom)가 24개 모두를 그대로 돌려준다.
//     9~24번 하늘 발판은 sky 플래그로 스폰·회복 높이에서만 빠진다(잠금이 아니라 위치 때문).
//  2) 기하: 1~8번은 Stage 1 그대로(0.50→4.45m). 9~24번 문턱 Δh(3.25→10.25m)·문턱 중심 거리(3.04→7.45m)가
//     쌍 k=1..8 마다 **엄격히 증가**한다 — 예전 8→9(+4.50) ↔ 10→11(+2.50) 같은 역행 절벽이 없다.
//  3) 도약 곡선(realm.js lightnessJumpProfile): 범인(0..12)은 배율 1.000 고정, 대경지 문턱마다 매끄럽게 상승,
//     현경 완숙은 2.55(정점 16.30m). 8개 문턱 전부에서 'k-1 최대 일반 도약 실패 / k 초입 일반 도약 성공'.
//  4) 대시 도약 상한: 낮은 경지의 대시 도약은 자기 쌍 끝에서 한 쌍 앞(문턱 k)까지는 짜릿하게 손이 닿지만,
//     두 쌍 앞(문턱 k+1)은 한 번의 도약으로 건너뛸 수 없다 — 8개 쌍 전부 실제 물리 시뮬레이션으로 검증.
//  5) 배치: 1~8 지면 나무 기둥 그대로 0겹침 · 하늘 기둥 16개는 지면 충돌체 없이 포장 안 · 24번 정상 61.58m.
//  6) 상태 기계: 자유 등반 시작 · 순차/건너뛰기 · 8번 범인 승종(범인=완주 / 입문 이상=런 계속) · 24번 천상 승종 완주 ·
//     잠금 없이 착지 그대로 기록 · 바닥 낙하 리셋(체력 피해 없음) · 코스 이탈 취소 · 비차단 안내 문구.
//  7) 완주 기록 규칙(기존 그대로) · 소림 ONLY 옵트인 · 배선 계약(물리·sim·pilot·kits) · 보호 파일 로직 무변경.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as PlumModule from "../src/game/plum-climb.js";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom,
  adjustMoveForSlopeWith, resolveCollidersSweptFrom, spawnSurfaceHeightFrom,
} from "../src/game/collision-core.js";
import { courtyardSpec, courtyardCollision, PLUM_POLES, PLUM_POLE_R } from "../src/game/courtyard-kits-spec.js";
import {
  PLUM_JUMP, PLUM_CLIMB_POLES, PLUM_CLIMB_POLE_R, PLUM_CLIMB_BELL_DECK_R, PLUM_CLIMB_SUMMIT_R,
  PLUM_CLIMB_SUMMIT_INDEX, PLUM_CLIMB_TIER_BELL_INDEX, PLUM_CLIMB_BEOMIN_COUNT, PLUM_CLIMB_SKY_START_INDEX,
  PLUM_CLIMB_HEIGHT, PLUM_CLIMB_BELL, PLUM_CLIMB_SKY_BELL, PLUM_CLIMB_SAFE_RADIUS, PLUM_CLIMB_FINISH_MARKER,
  isPlumClimbHub, climbCourseWorld, jumpProfile, airTimeToHeight, jumpReach, climbReachReport,
  climbNextHint, climbShortfallMessage,
  idleClimbState, startClimbRun, climbTargetIndex, climbPoleVisualState, stepClimbRun,
} from "../src/game/plum-climb.js";
import { MAJOR_REALMS, lightnessJumpProfile, scoreAtRank, realmFromScore } from "../src/game/realm.js";
import {
  PLUM_RUN_CAP, PLUM_RUN_COST, PLUM_RUN_XP,
  emptyCourtyardState, plumClimbFinishPlan, recordPlumClimbFinish, recordPlumRun,
  plumRunBest, plumSkyBest, plumRunPlan, sanitizeCourtyardState,
} from "../src/game/courtyard-rules.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const courtyardsOf = (id: string) => layoutOf(id).elements.filter((e: any) => e.kind === "courtyard");
const plumElOf = (id: string) => courtyardsOf(id).find((e: any) => e.kit === "plum_archery");
const specOf = (id: string) => courtyardSpec(plumElOf(id));
const shaolinSpec = specOf("shaolin");

const overlap = (a: any, b: any) =>
  Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 0.001 &&
  Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2) > 0.001;

const entryScore = (majorIdx: number) => scoreAtRank(majorIdx * 4 + 1);
const entryProfile = (majorIdx: number) => lightnessJumpProfile(entryScore(majorIdx));
/** 대경지 majorIdx 의 '최대'(그 대경지 마지막 소경지 끝) 프로필. */
const peakProfile = (majorIdx: number) => {
  const nextEntry = majorIdx >= 8 ? 100 : entryScore(majorIdx + 1);
  return lightnessJumpProfile(Math.max(0, nextEntry - 0.01));
};

/** 8개 문턱(쌍 k=1..8): prev = 쌍 k-1 의 두 번째 기둥(인덱스 2k+5), gate = 쌍 k 의 첫 기둥(2k+6). */
const gateIndices = (k: number) => ({ prev: 2 * k + 5, gate: 2 * k + 6 });
const gateDh = (k: number) => { const { prev, gate } = gateIndices(k); return PLUM_CLIMB_POLES[gate].h - PLUM_CLIMB_POLES[prev].h; };
const gateDist = (k: number) => {
  const { prev, gate } = gateIndices(k);
  const a = PLUM_CLIMB_POLES[prev], b = PLUM_CLIMB_POLES[gate];
  return Math.hypot(b.lx - a.lx, b.lz - a.lz);
};

// ── 0. 순수 물리: 잠금 장치 0% ────────────────────────────────────────
test("순수 물리: 경지 잠금 장치가 0% — M.platformLockTier·minMajor·climbPoleLocked 가 없다", () => {
  assert.equal("climbPoleLocked" in PlumModule, false, "climbPoleLocked 제거됨");
  assert.equal("climbNextLockHint" in PlumModule, false, "climbNextLockHint 제거됨");
  assert.equal("climbLockedMessage" in PlumModule, false, "climbLockedMessage 제거됨");
  for (const p of PLUM_CLIMB_POLES) {
    assert.equal("minMajor" in p, false, `기둥 ${p.lx},${p.lz} 에 minMajor 없음`);
  }
  const rules = readFileSync(new URL("../src/game/rules.js", import.meta.url), "utf8");
  const state = readFileSync(new URL("../src/game/state.js", import.meta.url), "utf8");
  const phys = readFileSync(new URL("../src/game/physics.js", import.meta.url), "utf8");
  const core = readFileSync(new URL("../src/game/collision-core.js", import.meta.url), "utf8");
  const plum = readFileSync(new URL("../src/game/plum-climb.js", import.meta.url), "utf8");
  for (const [name, src] of [["rules.js", rules], ["state.js", state], ["physics.js", phys], ["collision-core.js", core], ["plum-climb.js", plum]] as const) {
    assert.ok(!/platformLockTier/.test(src.replace(/\/\/.*$/gm, "")), `${name} 실행 코드에 platformLockTier 없음`);
    assert.ok(!/minMajor/.test(src.replace(/\/\/.*$/gm, "")), `${name} 실행 코드에 minMajor 없음`);
  }
  assert.ok(!/climbPoleLocked/.test(plum.replace(/\/\/.*$/gm, "")), "plum-climb.js 실행 코드에 climbPoleLocked 없음");
  // groundHeightFrom 은 잠금 술어(6번째 인자 skip) 자체가 없다
  assert.equal(groundHeightFrom.length, 5, "groundHeightFrom(platforms, ramps, x, z, feetY) — skip 인자 없음");
  assert.match(phys, /export function groundHeight\(x, z, feetY\)/);
  assert.match(core, /if \(p\.sky\) continue; \/\/ 하늘에 떠 있는 매화장 하늘 기둥 발판은 지면/);
});

test("순수 물리: physics.groundHeight(collision-core)가 24개 기둥 전부를 그대로 인정한다 — 경지와 무관하게 진짜 발판", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  const { platforms, colliders, ramps } = col;
  assert.equal(s.plumPoles.length, 24);
  for (const p of s.plumPoles) {
    assert.equal("minMajor" in p, false, "기둥 객체에 잠금 필드 없음");
    // 발끝이 윗면 0.55m 아래(착지 허용 한계)일 때 그 기둥 윗면이 지면으로 잡힌다 — 잠금 skip 없음
    const g = groundHeightFrom(platforms, ramps, p.x, p.z, p.h - 0.55 + 1e-6);
    assert.ok(Math.abs(g - p.h) < 1e-6, `${s.plumPoles.indexOf(p) + 1}번 기둥 ${p.h.toFixed(2)}m 가 지면으로 잡힘 (got ${g.toFixed(2)})`);
    // 그보다 1cm 더 아래면 아직 닿지 않는다 (높이 차가 실제로 존재)
    const low = groundHeightFrom(platforms, ramps, p.x, p.z, p.h - 0.56 - 1e-6);
    assert.ok(low < p.h - 1e-6, `${s.plumPoles.indexOf(p) + 1}번 기둥: 0.55m 밖에서는 아직 닿지 않는다`);
  }
  // 하늘 기둥은 sky 플래그로 스폰·회복 높이에서만 제외된다(지면 0). 잠금과는 무관하다.
  for (const p of s.plumPoles.slice(8)) {
    assert.equal(p.sky, true);
    const spawn = spawnSurfaceHeightFrom(platforms, colliders, ramps, p.x, p.z);
    // 바로 아래에 지면 기둥이 있을 수 있으니, 하늘 발판 윗면(7.7~61.58m)이 스폰 높이로 잡히지 않는지만 본다
    assert.ok(spawn < 2.0, `하늘 기둥 ${p.h}m 는 스폰 지면 높이가 아니다 (got ${spawn})`);
  }
  // 지상 1~8 기둥은 그대로 지면 충돌체(걸어서 못 올라감)
  assert.equal(s.colliders.filter((c: any) => c.kind === "plum_pole").length, 8);
  assert.equal(s.colliders.filter((c: any) => c.sky).length, 0);
});

// ── 1. 기둥 표·높이/거리 단조 증가 ──────────────────────────────────
test("매화장 24기둥 표: 1~8 범인은 그대로 + 9~24 하늘 기둥 16개(8대 경지 × 2) · 정상 61.58m (54~62m)", () => {
  const rulesSrc = readFileSync(new URL("../src/game/rules.js", import.meta.url), "utf8");
  assert.match(rulesSrc, /export const MOVE_SPEED = 5\.5/);
  assert.match(rulesSrc, /\bLEAP_VEL = 9\.5\b/);
  assert.match(rulesSrc, /\bGRAVITY = 18\b/);
  assert.equal(PLUM_JUMP.stepUp, STEP_UP, "STEP_UP 미러");
  assert.equal(STEP_UP, 0.42);
  assert.equal(PLUM_JUMP.gravity, 18);
  assert.equal(PLUM_JUMP.leapVel, 9.5);
  assert.equal(PLUM_JUMP.dashLeapVel, 11.5);
  assert.equal(PLUM_JUMP.moveSpeed, 5.5);
  assert.equal(PLUM_JUMP.playerRadius, 0.42);

  assert.equal(PLUM_CLIMB_POLES.length, 24, "기둥 24개");
  assert.equal(PLUM_CLIMB_BEOMIN_COUNT, 8);
  assert.equal(PLUM_CLIMB_SKY_START_INDEX, 8);
  assert.equal(PLUM_CLIMB_TIER_BELL_INDEX, 7, "1차 범인 승종 = 8번 기둥");
  assert.equal(PLUM_CLIMB_SUMMIT_INDEX, 23, "2차 천상 현경 승종 = 24번 기둥");
  assert.equal(PLUM_CLIMB_HEIGHT, 61.58, "천상 정상 61.58m");
  assert.ok(PLUM_CLIMB_HEIGHT >= 54 && PLUM_CLIMB_HEIGHT <= 62, `정상 ${PLUM_CLIMB_HEIGHT}m ∈ 54..62m`);

  // 1~8: Stage 1 그대로 (0.50 → 4.45m)
  const oldHeights = [0.50, 1.00, 1.55, 2.15, 2.75, 3.35, 3.90, 4.45];
  assert.deepEqual(PLUM_CLIMB_POLES.slice(0, 8).map((p) => p.h), oldHeights, "범인 1~8 높이 그대로");
  assert.deepEqual(PLUM_CLIMB_POLES.slice(0, 8).map((p) => [p.lx, p.lz]), [
    [-4.65, 3.55], [-6.38, 1.99], [-6.66, -0.27], [-5.41, -2.13],
    [-3.28, -2.70], [-1.35, -1.75], [-0.53, 0.19], [-1.17, 2.16],
  ], "범인 1~8 좌표 그대로");
  assert.ok(PLUM_CLIMB_POLES.slice(0, 7).every((p) => p.r === PLUM_CLIMB_POLE_R && p.tier === 0 && !p.sky));
  assert.equal(PLUM_CLIMB_POLES[7].r, PLUM_CLIMB_BELL_DECK_R, "8번 승종 발판 반경 0.95m");
  assert.equal(PLUM_CLIMB_POLES[7].tierBell, true, "8번이 1차 승종 발판");
  assert.equal(PLUM_CLIMB_POLES[7].summit, false, "8번은 더 이상 꼭대기가 아니다");
  assert.ok(PLUM_CLIMB_POLES.slice(0, 8).every((p) => !p.sky), "1~8은 지면 나무 기둥");

  // 9~24: 쌍 k(1..8) = 대경지 k, 정확히 Stage 1 colorTier hex·색 이름
  for (let k = 1; k <= 8; k++) {
    const a = PLUM_CLIMB_POLES[6 + 2 * k], b = PLUM_CLIMB_POLES[7 + 2 * k];
    for (const p of [a, b]) {
      assert.equal(p.tier, k, `${k}쌍 tier`);
      assert.equal(p.sky, true);
      assert.equal(p.hex, MAJOR_REALMS[k].hex, `${k}쌍 hex = realm.js colorTier ${k}`);
      assert.equal(p.colorName, MAJOR_REALMS[k].colorName);
      assert.equal(p.majorName, MAJOR_REALMS[k].name);
    }
    assert.equal(a.gate, true, `${k}쌍 첫 기둥이 문턱`);
    assert.ok(b.h > a.h + 0.55 - 1e-9, `${k}쌍 안쪽 단차는 걸어 오를 수 없다 (>0.55m)`);
    assert.ok(a.h > PLUM_CLIMB_POLES[6 + 2 * k - 1].h + 0.55 - 1e-9, `${k} 문턱 단차 > 0.55m`);
  }
  assert.equal(PLUM_CLIMB_POLES[23].r, PLUM_CLIMB_SUMMIT_R, "천상 정상 반경 1.30m");
  assert.equal(PLUM_CLIMB_POLES[23].summit, true);
  assert.equal(PLUM_CLIMB_POLES[23].hex, MAJOR_REALMS[8].hex, "현경 성광 hex");

  // 연속 단차: 모두 STEP_UP 초과 (걸어서는 못 오른다), 하늘 쌍 안쪽은 GROUND_STEP_MAX(0.55) 초과
  for (let i = 1; i < PLUM_CLIMB_POLES.length; i++) {
    const dh = PLUM_CLIMB_POLES[i].h - PLUM_CLIMB_POLES[i - 1].h;
    assert.ok(dh > STEP_UP, `${i}→${i + 1} 단차 ${dh.toFixed(2)}m > STEP_UP`);
    if (i >= 8) assert.ok(dh > 0.55, `${i}→${i + 1} 하늘 기둥 단차 ${dh.toFixed(2)}m > 0.55m (걸어서는 못 오른다)`);
  }
  for (let i = 1; i < 8; i++) {
    const dh = PLUM_CLIMB_POLES[i].h - PLUM_CLIMB_POLES[i - 1].h;
    assert.ok(dh >= 0.50 - 1e-9 && dh <= 0.60 + 1e-9, `범인 ${i}→${i + 1} 단차 ${dh.toFixed(2)}m (0.50~0.60)`);
  }

  const prof = jumpProfile();
  assert.ok(Math.abs(prof.apex - 9.5 * 9.5 / (2 * 18)) < 1e-9, `도약 최고 높이 ${prof.apex}`);
  assert.ok(airTimeToHeight(prof.apex + 0.01) === null, "최고 높이 위로는 못 간다");
});

test("높이 단차(Δh)와 수평 거리(gap)가 8개 문턱에서 모두 엄격히 증가한다 — 8→9 절벽 역행 없음", () => {
  const dh = [], dist = [], withinDh = [], withinDist = [];
  const expectedDh = [3.25, 4.15, 4.80, 5.65, 6.65, 7.75, 8.95, 10.25];
  for (let k = 1; k <= 8; k++) {
    const g = gateDh(k), d = gateDist(k);
    assert.ok(Math.abs(g - expectedDh[k - 1]) < 1e-9, `문턱 ${k} Δh ${g.toFixed(2)} = ${expectedDh[k - 1]}`);
    dh.push(g); dist.push(d);
    const { gate } = gateIndices(k);
    withinDh.push(PLUM_CLIMB_POLES[gate + 1].h - PLUM_CLIMB_POLES[gate].h);
    const a = PLUM_CLIMB_POLES[gate], b = PLUM_CLIMB_POLES[gate + 1];
    withinDist.push(Math.hypot(b.lx - a.lx, b.lz - a.lz));
  }
  for (let k = 1; k < 8; k++) {
    assert.ok(dh[k] > dh[k - 1] + 0.2, `문턱 Δh ${k}→${k + 1}: ${dh[k - 1].toFixed(2)} → ${dh[k].toFixed(2)} (엄격 증가)`);
    assert.ok(dist[k] > dist[k - 1] + 0.2, `문턱 거리 ${k}→${k + 1}: ${dist[k - 1].toFixed(2)} → ${dist[k].toFixed(2)} (엄격 증가)`);
    assert.ok(withinDh[k] > withinDh[k - 1] - 1e-9, `쌍 안쪽 Δh 도 증가: ${withinDh[k - 1].toFixed(2)} → ${withinDh[k].toFixed(2)}`);
    assert.ok(withinDist[k] > withinDist[k - 1], `쌍 안쪽 거리도 증가: ${withinDist[k - 1].toFixed(2)} → ${withinDist[k].toFixed(2)}`);
  }
  // 예전 Stage 2 의 '8→9(+4.50) ↔ 10→11(+2.50)' 역행 절벽이 사라졌다: 모든 문턱이 이전 문턱보다 크다
  assert.ok(dh[1] > dh[0] && dh[2] > dh[1] && dh[7] > dh[0] + 5, "단조 증가 나선");
  assert.ok(dist[0] >= 2.9 && dist[0] <= 3.2, `첫 문턱 거리 ~3.0m (${dist[0].toFixed(2)})`);
  assert.ok(dist[7] >= 7.2 && dist[7] <= 7.7, `마지막 문턱 거리 ~7.4m (${dist[7].toFixed(2)})`);
});

test("경공 도약 곡선(Stage 3): 범인 0..12 는 1.000 고정 · 문턱마다 매끄럽게 오르고 현경 완숙은 2.55 그대로", () => {
  for (let s = 0; s <= 12; s += 0.5) {
    const j = lightnessJumpProfile(s);
    assert.equal(j.jumpVelScale, 1, `score ${s} 도약 배율 1.0`);
    assert.equal(j.moveSpeedScale, 1, `score ${s} 이동 배율 1.0`);
    assert.equal(j.maxReachableHeight, 2.5069);
  }
  const entries = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => m === 0 ? lightnessJumpProfile(0) : entryProfile(m));
  for (let m = 1; m <= 8; m++) {
    assert.ok(entries[m].jumpVelScale > entries[m - 1].jumpVelScale, `문턱 ${m} 배율 상승`);
    assert.ok(entries[m].moveSpeedScale > entries[m - 1].moveSpeedScale, `문턱 ${m} 이동 배율 상승`);
    assert.ok(entries[m].maxReachableHeight > entries[m - 1].maxReachableHeight + 0.05, `문턱 ${m} 정점 ${entries[m].maxReachableHeight}`);
  }
  // 각 대경지 안에서도: 그 대경지 최대(peak)보다 다음 대경지 초입(entry)이 확실히 높다 (문턱 상승분)
  for (let m = 1; m <= 8; m++) {
    const pk = peakProfile(m - 1);
    assert.ok(entries[m].jumpVelScale > pk.jumpVelScale + 0.02, `${m - 1} 완숙(${pk.jumpVelScale}) < ${m} 초입(${entries[m].jumpVelScale})`);
  }
  // 현경 구간의 위엄: 8 초입 2.044 → 완숙 2.55 (정점 16.30m)
  assert.equal(entries[8].jumpVelScale, 2.044, "현경 초입 배율 2.044");
  assert.equal(lightnessJumpProfile(100).jumpVelScale, 2.55, "현경 완숙 2.55 그대로");
  assert.equal(lightnessJumpProfile(100).moveSpeedScale, 1.75);
  assert.ok(lightnessJumpProfile(100).maxReachableHeight > 16);
  assert.equal(lightnessJumpProfile(100).realm.title, "현경 완숙");
  // 전 구간(점수 12.5..100) 엄격 단조 — 0.5점 간격으로도 배율·정점이 계속 오른다
  let prevS = lightnessJumpProfile(12).jumpVelScale, prevH = lightnessJumpProfile(12).maxReachableHeight;
  for (let s = 12.5; s <= 100; s += 0.5) {
    const j = lightnessJumpProfile(s);
    assert.ok(j.jumpVelScale > prevS, `점수 ${s} 배율 단조 (${prevS} → ${j.jumpVelScale})`);
    assert.ok(j.maxReachableHeight > prevH, `점수 ${s} 정점 단조`);
    prevS = j.jumpVelScale; prevH = j.maxReachableHeight;
  }
});

// ── 2. 8개 문턱 — 일반 도약: k-1 최대 실패 / k 초입 성공 ────────────────
test("8개 문턱(8→9 … 22→23): 일반 도약 정점·수평 사거리가 k-1 최대와 k 초입 사이에 정확히 놓인다", () => {
  for (let k = 1; k <= 8; k++) {
    const { prev, gate } = gateIndices(k);
    const from = PLUM_CLIMB_POLES[prev], to = PLUM_CLIMB_POLES[gate];
    const dh = gateDh(k), dist = gateDist(k);
    // k-1 최대(그 대경지 완숙) 일반 도약 정점 + 착지 여유 0.55m 로도 Δh 에 닿지 않는다
    const pk = peakProfile(k - 1);
    // 연속 공식 정점은 실제 틱(1/30초 오일러)보다 ~0.16~0.19m 높게 잡으므로, 실제 틱 정점을 직접 적분해 대조한다
    const eulerApex = (vy: number) => {
      const dt = PLUM_JUMP.tickDt, g = PLUM_JUMP.gravity;
      let y = 0, v = vy, best = 0;
      for (let i = 0; i < 600; i++) { v -= g * dt; y += v * dt; if (y > best) best = y; if (v <= 0 && y < 0) break; }
      return best;
    };
    const lowApex = eulerApex(pk.leapVel);
    const hiApex = eulerApex(entryProfile(k).leapVel);
    assert.ok(lowApex + 0.55 < dh - 0.05, `k=${k}: ${k - 1} 완숙 정점 ${lowApex.toFixed(2)} + 0.55 < Δh ${dh.toFixed(2)} (여유 ${(dh - lowApex - 0.55).toFixed(2)}m)`);
    assert.ok(hiApex + 0.55 > dh + 0.15, `k=${k}: ${k} 초입 정점 ${hiApex.toFixed(2)} + 0.55 > Δh ${dh.toFixed(2)} (여유 ${(hiApex + 0.55 - dh).toFixed(2)}m)`);
    // k 초입 일반 도약 수평 사거리도 거리를 여유 있게 넘는다
    const ep = entryProfile(k);
    const r = jumpReach(dh, dist, { vy: ep.leapVel, speed: ep.moveSpeed });
    assert.ok(r.ok && r.margin >= 0.6, `k=${k} ${prev + 1}→${gate + 1}: Δh ${dh.toFixed(2)} 거리 ${dist.toFixed(2)} 수평 여유 ${r.margin.toFixed(2)}m ≥ 0.6m`);
    // (연속 공식 jumpReach 는 오일러 틱보다 정점을 ~0.17m 높게 잡으므로, 실패 판정은 위 실제 틱 정점과
    //  아래 실제 물리 시뮬레이션(test '실제 물리 시뮬레이션: 8개 문턱…')이 기준이다.)
    assert.ok(from.h < to.h, "높이 증가");
  }
});

test("HUD·안내 문구: 다음 대경지 기둥 힌트와 순수 물리 단거리 안내 — 잠금이 아니다", () => {
  assert.equal(climbNextHint(0, PLUM_CLIMB_POLES, 7), "쪽빛(입문) 기둥", "8번 밟은 범인 → 다음 쪽빛(입문) 기둥");
  assert.equal(climbNextHint(1, PLUM_CLIMB_POLES, 9), "비취(삼류) 기둥", "10번 밟은 입문 → 다음 비취(삼류) 기둥");
  assert.equal(climbNextHint(8, PLUM_CLIMB_POLES, 7), "", "현경은 더 높은 대경지가 없다");
  assert.equal(climbNextHint(1, PLUM_CLIMB_POLES, 8), "", "같은 대경지 안(9→10)에서는 힌트 없음");
  const msg0 = climbShortfallMessage(PLUM_CLIMB_POLES[8], 0);
  assert.ok(msg0.includes("아직 거리가 닿지 않는다") && msg0.includes("다음은 쪽빛(입문) 기둥"), msg0);
  const msg1 = climbShortfallMessage(PLUM_CLIMB_POLES[14], 2);
  assert.ok(msg1.includes("아직 거리가 닿지 않는다") && msg1.includes("홍옥(일류) 기둥"), msg1);
  const msgSame = climbShortfallMessage(PLUM_CLIMB_POLES[9], 1);
  assert.ok(msgSame.includes("쪽빛(입문) 기둥") && !msgSame.includes("다음은"), "같은 대경지 안 안내는 '다음은' 없이");
});

// ── 3. 배치: 소림 마당·0겹침·NPC 여유·하늘 기둥은 지면을 막지 않는다 ──
test("소림 매화장 배치: 지면 기둥 8개 그대로 · 하늘 기둥 16개는 지면 충돌체 없이 포장 안 · 24번 정상 61.58m", () => {
  const s = shaolinSpec;
  assert.equal(s.climb, true, "소림 매화장 등반 코스 옵트인");
  assert.equal(s.plumPoles.length, 24);
  const cx = s.cx, cz = s.cz;
  const groundPoles = s.colliders.filter((c: any) => c.kind === "plum_pole");
  assert.equal(groundPoles.length, 8, "지면 나무 기둥 충돌체는 1~8번 8개 그대로");
  const skyPlatforms = s.polePlatforms.filter((p: any) => p.kind === "sky_pole");
  assert.equal(skyPlatforms.length, 16, "하늘 기둥 발판 16개");
  assert.equal(s.polePlatforms.length, 24);
  assert.ok(skyPlatforms.every((p: any) => p.sky === true), "하늘 발판은 sky 플래그");
  assert.ok(s.polePlatforms.every((p: any) => !("minMajor" in p)), "어떤 발판에도 경지 잠금(minMajor) 없음");
  // 1~8 차지 영역: 마당(16×14) 안 (Stage 1 그대로)
  for (const p of s.plumPoles.slice(0, 8)) {
    const lx = p.x - cx, lz = p.z - cz;
    assert.ok(Math.abs(lx) + p.r <= s.hw + 1e-9, `기둥 ${p.index + 1} x가 마당 밖`);
    assert.ok(Math.abs(lz) + p.r <= s.hd + 1e-9, `기둥 ${p.index + 1} z가 마당 밖`);
  }
  // 하늘 기둥: 포장(chw/chd) 안, 서로 겹침 없음, 이웃 간격이 3.0→7.8m 로 매끄럽게 퍼지는 나선
  for (const p of s.plumPoles.slice(8)) {
    const lx = p.x - cx, lz = p.z - cz;
    assert.ok(Math.abs(lx) + p.r <= s.chw - 0.2, `하늘 기둥 ${p.index + 1} 포장 밖 x (${(Math.abs(lx) + p.r).toFixed(2)} > ${s.chw})`);
    assert.ok(Math.abs(lz) + p.r <= s.chd - 0.2, `하늘 기둥 ${p.index + 1} 포장 밖 z (${(Math.abs(lz) + p.r).toFixed(2)} > ${s.chd})`);
    assert.ok(Math.hypot(lx, lz) <= 8.4, `하늘 기둥 ${p.index + 1} 반지름 ${Math.hypot(lx, lz).toFixed(2)}m ≤ 8.4m`);
    assert.ok(p.h - s.by >= 7.7 - 1e-9, `하늘 기둥 ${p.index + 1} 높이 ${(p.h - s.by).toFixed(2)}m ≥ 7.7m`);
  }
  for (let i = 9; i < 24; i++) {
    const a = s.plumPoles[i], b = s.plumPoles[i - 1];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(d >= 2.85 && d <= 7.9, `하늘 기둥 ${i + 1} 이웃 거리 ${d.toFixed(2)}m (2.85~7.9)`);
    for (let j = i + 1; j < 24; j++) {
      const c = s.plumPoles[j];
      const d2 = Math.hypot(a.x - c.x, a.z - c.z);
      if (Math.abs(a.h - c.h) < 3.0) assert.ok(d2 > a.r + c.r + 0.5, `하늘 기둥 ${i + 1}×${j + 1} 같은 높이권 겹침 없음 (${d2.toFixed(2)}m)`);
      assert.ok(d2 > 1.5, `하늘 기둥 ${i + 1}×${j + 1} 수평 이격 ${d2.toFixed(2)}m`);
    }
  }
  // 하늘 기둥은 지면 충돌체가 없다 → 마당 바닥·궁도 사대·표석·석등과 겹칠 일 자체가 없다
  assert.equal(s.colliders.filter((c: any) => c.sky).length, 0);
  // 지면 기둥끼리·다른 소품과 0겹침 (Stage 1 계약 그대로)
  for (let i = 0; i < groundPoles.length; i++) for (let j = i + 1; j < groundPoles.length; j++)
    assert.ok(!overlap(groundPoles[i], groundPoles[j]), `기둥 ${i + 1}×${j + 1} 겹침`);
  for (const p of groundPoles) for (const c of s.colliders) {
    if (c === p || c.kind === "plum_pole") continue;
    assert.ok(!overlap(p, c), `기둥 ${p.index + 1}가 ${c.kind}와 겹침`);
    const dx = Math.max(c.x - c.w / 2 - (p.x + p.w / 2), 0, p.x - p.w / 2 - (c.x + c.w / 2));
    const dz = Math.max(c.z - c.d / 2 - (p.z + p.d / 2), 0, p.z - p.d / 2 - (c.z + c.d / 2));
    assert.ok(Math.hypot(dx, dz) >= 0.10, `기둥 ${p.index + 1}가 ${c.kind}에 너무 붙음`);
  }
  // 궁도 시설·표석·석등·깃발 그대로
  assert.equal(s.colliders.filter((c: any) => c.kind === "target").length, 3);
  assert.equal(s.colliders.filter((c: any) => c.kind === "backstop").length, 1);
  assert.equal(s.colliders.filter((c: any) => c.kind === "plum_marker").length, 2);
  assert.equal(s.colliders.filter((c: any) => c.kind === "banner_pole").length, 2);
  assert.equal(s.colliders.filter((c: any) => c.kind === "lantern").length, 4);
  assert.deepEqual(s.stations.map((t: any) => t.kind).sort(), ["archery_line", "plum_start"]);

  // 두 승종: 8번(범인) · 24번(천상 현경) — 발판 안, 충돌체 아님, 정상 중앙은 승종 반경 밖
  const tb = s.tierBell, sb = s.summitBell;
  const deck8 = s.plumPoles[7], top = s.plumPoles[23];
  assert.ok(Math.abs(tb.x - deck8.x) <= deck8.r && Math.abs(tb.z - deck8.z) <= deck8.r, "범인 승종 아래 발판");
  assert.equal(tb.hitRadius, PLUM_CLIMB_BELL.hitRadius);
  assert.equal(tb.deckY, deck8.h, "범인 승종 판정 높이 = 8번 발판");
  assert.ok(Math.abs(sb.x - top.x) <= top.r && Math.abs(sb.z - top.z) <= top.r, "천상 승종 아래 발판");
  assert.equal(sb.hitRadius, PLUM_CLIMB_SKY_BELL.hitRadius);
  assert.equal(sb.deckY, top.h, "천상 승종 판정 높이 = 24번 발판");
  assert.ok(Math.abs(sb.deckY - 61.58) < 1e-9, "천상 승종 발판 61.58m");
  assert.ok(Math.hypot(tb.x - deck8.x, tb.z - deck8.z) > tb.hitRadius, "8번 중앙은 아직 범인 승종 반경 밖");
  assert.ok(Math.hypot(sb.x - top.x, sb.z - top.z) > sb.hitRadius, "24번 중앙은 아직 천상 승종 반경 밖");
  assert.ok(!s.colliders.some((c: any) => c.kind === "summit_bell"), "승종은 충돌체가 아니다");

  // NPC 여유: 지면 부품(충돌체) 기준 — 하늘 발판은 지면에 없으므로 장애물이 아니다
  const ownNpcs = layoutOf("shaolin").npcs.filter((n: any) => n.courtyardRole);
  assert.ok(ownNpcs.length >= 3);
  for (const n of ownNpcs) for (const c of s.colliders) {
    const dx = Math.max(c.x - c.w / 2 - n.x, 0, n.x - (c.x + c.w / 2));
    const dz = Math.max(c.z - c.d / 2 - n.z, 0, n.z - (c.z + c.d / 2));
    const d = Math.hypot(dx, dz);
    assert.ok(d >= 0.85, `${n.id}가 ${c.kind}와 ${d.toFixed(2)}m (≥0.85)`);
  }
  // 낙하 안전 반경: 모든 24기둥 발판 모서리가 안에 든다
  for (const p of s.plumPoles) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      assert.ok(Math.hypot(p.x + sx * p.r - cx, p.z + sz * p.r - cz) <= PLUM_CLIMB_SAFE_RADIUS, `기둥 ${p.index + 1} 안전 반경`);
  }
  // 도착 표석은 8번 기둥 바로 남쪽
  const fm = s.colliders.filter((c: any) => c.kind === "plum_marker").find((c: any) => c.which === "finish");
  assert.ok(Math.abs((fm.x - cx) - PLUM_CLIMB_FINISH_MARKER.lx) < 1e-9 && Math.abs((fm.z - cz) - PLUM_CLIMB_FINISH_MARKER.lz) < 1e-9);
  // 이름표는 나선·승종과 겹치지 않게 궁도 남동쪽으로
  assert.ok(Math.hypot(s.label.x - top.x, s.label.z - top.z) >= 2.8);
  assert.ok(s.label.y >= s.by + 6.1);
});

// ── 4. 실제 충돌 판정으로 24기둥 도약 시뮬레이션 (순수 물리 · skip 없음) ──
function leapTo(col: any, from: { x: number; y: number; z: number }, target: { x: number; z: number; h: number; r: number },
  opts: { vy: number; speed: number; maxTicks?: number }) {
  const { platforms, colliders, ramps } = col;
  const pos = { x: from.x, y: from.y, z: from.z, vy: opts.vy };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  const DT = 1 / 30, SPEED = opts.speed, GRAVITY = PLUM_JUMP.gravity;
  let apex = pos.y;
  for (let t = 0; t < (opts.maxTicks ?? 1200); t++) {
    const dx = target.x - pos.x, dz = target.z - pos.z, dist = Math.hypot(dx, dz);
    const sp = dist > 0.02 ? Math.min(SPEED * DT, dist) : 0;
    const mx = dist > 0.02 ? dx / dist * sp : 0, mz = dist > 0.02 ? dz / dist * sp : 0;
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, mx, mz, pos.vy > 0);
    const fx = pos.x, fz = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, PLUM_JUMP.playerRadius, pos.y, fx, fz);
    const prevY = pos.y;
    pos.vy -= GRAVITY * DT; pos.y += pos.vy * DT;
    apex = Math.max(apex, pos.y);
    const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY); // 잠금 skip 없음 — 있는 그대로의 물리
    if (pos.vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2) {
      const onTarget = Math.abs(g2 - target.h) < 0.02 &&
        Math.abs(pos.x - target.x) <= target.r + 0.05 && Math.abs(pos.z - target.z) <= target.r + 0.05;
      return { landed: true, onTarget, x: pos.x, y: g2, z: pos.z, apex, ticks: t };
    }
    if (pos.y <= 0.001) return { landed: false, onTarget: false, x: pos.x, y: 0, z: pos.z, apex, ticks: t };
  }
  return { landed: false, onTarget: false, x: pos.x, y: pos.y, z: pos.z, apex, ticks: opts.maxTicks ?? 1200 };
}

test("실제 물리 시뮬레이션: 8개 문턱 전부에서 k-1 완숙 일반 도약 실패 / k 초입 일반 도약 성공", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  for (let k = 1; k <= 8; k++) {
    const { prev, gate } = gateIndices(k);
    const from = s.plumPoles[prev], to = s.plumPoles[gate];
    const dh = to.h - from.h;
    const start = { x: from.x, y: from.h, z: from.z };
    // k-1 완숙(최대) 일반 도약: 어디에도 내려앉지 못한다 (그대로 떨어짐)
    const pk = peakProfile(k - 1);
    const low = leapTo(col, start, to, { vy: pk.leapVel, speed: pk.moveSpeed });
    assert.equal(low.onTarget, false, `문턱 ${k}: ${k - 1} 완숙 일반 도약은 ${gate + 1}번에 닿지 못한다`);
    const failMargin = dh - ((low.apex - from.h) + 0.55);
    assert.ok(failMargin >= 0.08, `문턱 ${k} 실패 여유 ${failMargin.toFixed(2)}m ≥ 0.08m (Δh ${dh.toFixed(2)} > 정점 ${(low.apex - from.h).toFixed(2)} + 0.55)`);
    // k 초입 일반 도약: 그대로 내려앉는다
    const ep = entryProfile(k);
    const hi = leapTo(col, start, to, { vy: ep.leapVel, speed: ep.moveSpeed });
    assert.equal(hi.onTarget, true, `문턱 ${k}: ${k} 초입(${ep.realm.title}) 일반 도약은 ${gate + 1}번에 내려앉는다`);
    const passMargin = ((hi.apex - from.h) + 0.55) - dh;
    assert.ok(passMargin >= 0.15, `문턱 ${k} 통과 여유 ${passMargin.toFixed(2)}m ≥ 0.15m`);
  }
});

test("실제 물리 시뮬레이션: 범인은 1~8번을 밟고 8→9 일반 도약 실패 · 대시 도약으로는 한 계단 앞(9번)까지 짜릿하게 닿는다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  const beomin = lightnessJumpProfile(0);
  assert.equal(beomin.jumpVelScale, 1);
  let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
  for (let i = 0; i < 8; i++) {
    const p = s.plumPoles[i];
    const r = leapTo(col, cur, p, { vy: beomin.leapVel, speed: beomin.moveSpeed });
    assert.ok(r.onTarget, `${i + 1}번 기둥(${p.h.toFixed(2)}m)에 내려앉음`);
    cur = { x: p.x, y: p.h, z: p.z };
  }
  assert.ok(Math.abs(cur.y - 4.45) < 1e-9, "8번 발판 4.45m");
  // 범인 최대(14.99) 일반 도약으로도 8→9 실패 — 높이가 모자라서 그대로 떨어진다 (발판을 뚫지 않는다)
  for (const score of [0, 12, 14.99]) {
    const prof = lightnessJumpProfile(score);
    const normal = leapTo(col, cur, s.plumPoles[8], { vy: prof.leapVel, speed: prof.moveSpeed });
    assert.equal(normal.onTarget, false, `범인 ${score}: 8→9 일반 도약 실패`);
    assert.ok(normal.apex - cur.y + 0.55 < 3.25 - 0.05, `범인 ${score} 일반 도약 상승 ${(normal.apex - cur.y).toFixed(2)}+0.55 < 3.25m`);
  }
  // 대시 도약(11.5m/s)은 한 계단 앞(9번)까지는 짜릿하게 손이 닿는다 — 잠금이 아니라 순수 물리
  const dash = leapTo(col, cur, s.plumPoles[8], { vy: beomin.dashLeapVel, speed: beomin.moveSpeed });
  assert.equal(dash.onTarget, true, "범인 대시 도약 8→9: 한 계단 앞은 짜릿하게 닿는다");
  // 그러나 9번에 선 범인(대시로 올라간 상태)은 10번을 밟고 나서 11번(두 계단 앞)을 대시로도 못 건넌다
  const dz = lightnessJumpProfile(14.99);
  const p10 = s.plumPoles[9], p11 = s.plumPoles[10];
  const chainDash = leapTo(col, { x: p10.x, y: p10.h, z: p10.z }, p11, { vy: dz.dashLeapVel, speed: dz.moveSpeed });
  assert.equal(chainDash.onTarget, false, "범인 최대 대시 도약으로도 10→11(두 번째 문턱)은 못 건넌다");
  // 입문 초입(15)은 8→9 성공 (일반 도약)
  const imm = entryProfile(1);
  const ok = leapTo(col, cur, s.plumPoles[8], { vy: imm.leapVel, speed: imm.moveSpeed });
  assert.equal(ok.onTarget, true, "입문 초입 8→9 성공");
});

test("실제 물리 시뮬레이션: 대경지 k 초입은 지면→1번부터 자기 쌍 끝까지 오르고, 다음 문턱은 일반 도약으로 막힌다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  for (let k = 1; k <= 8; k++) {
    const prof = entryProfile(k);
    let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
    const targetEnd = 8 + 2 * k; // 1-based: 10,12,…,24
    for (let i = 0; i < targetEnd; i++) {
      const p = s.plumPoles[i];
      const r = leapTo(col, cur, p, { vy: prof.leapVel, speed: prof.moveSpeed });
      assert.ok(r.onTarget, `경지 ${k}(${prof.realm.title}) ${i + 1}번 기둥(${p.h.toFixed(2)}m) 도약 성공`);
      cur = { x: p.x, y: p.h, z: p.z };
    }
    assert.ok(Math.abs(cur.y - s.plumPoles[targetEnd - 1].h) < 1e-9);
    if (k < 8) {
      const nextGate = s.plumPoles[targetEnd];
      const n = leapTo(col, cur, nextGate, { vy: prof.leapVel, speed: prof.moveSpeed });
      assert.equal(n.onTarget, false, `경지 ${k} → ${targetEnd + 1}번 문턱 일반 도약 실패 (높이 모자람)`);
    }
  }
});

test("대시 도약 상한: 낮은 경지 k-1 은 자기 쌍 끝에서 한 쌍 앞(문턱 k)까지는 닿아도 두 쌍 앞(문턱 k+1)은 한 번의 도약으로 못 건넌다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  for (let k = 1; k <= 8; k++) {
    const { prev, gate } = gateIndices(k);
    const from = s.plumPoles[prev], to = s.plumPoles[gate];
    const pk = peakProfile(k - 1);
    const start = { x: from.x, y: from.h, z: from.z };
    // (a) 한 계단 앞(문턱 k): 대시 도약으로 짜릿하게 닿는다 (최대 경지 k-1 기준)
    const one = leapTo(col, start, to, { vy: pk.dashLeapVel, speed: pk.moveSpeed });
    assert.equal(one.onTarget, true, `k=${k}: ${k - 1} 최대 대시 도약은 한 쌍 앞 ${gate + 1}번(문턱)까지 닿는다 (짜릿한 한 계단)`);
    // (b) 두 계단 앞(문턱 k+1): 자기 쌍 끝에서 바로 건너뛰기 불가 (한 번의 대시 도약 상한)
    if (k <= 7) {
      const far = gateIndices(k + 1).gate; // 2k+8
      const tgt = s.plumPoles[far];
      const skip = leapTo(col, start, tgt, { vy: pk.dashLeapVel, speed: pk.moveSpeed });
      assert.equal(skip.onTarget, false, `k=${k}: ${k - 1} 최대 대시 도약으로 문턱 ${k + 1}(${far + 1}번)을 건너뛸 수 없다`);
      const dhSkip = tgt.h - from.h;
      assert.ok(skip.apex - from.h + 0.55 < dhSkip - 0.3,
        `k=${k}: 두 쌍 앞 Δh ${dhSkip.toFixed(2)}m > 대시 정점 ${(skip.apex - from.h).toFixed(2)}+0.55 (여유 ${(dhSkip - (skip.apex - from.h) - 0.55).toFixed(2)}m)`);
    }
  }
});

test("현경 완숙(2.55)은 실제 물리로 1번→24번(61.58m)을 끊김 없이 오르고, 청운(경공 86·초절정 중기)은 20번 월광 기둥까지 닿는다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  const top = lightnessJumpProfile(100);
  assert.equal(top.jumpVelScale, 2.55);
  let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
  for (let i = 0; i < 24; i++) {
    const p = s.plumPoles[i];
    const r = leapTo(col, cur, p, { vy: top.leapVel, speed: top.moveSpeed });
    assert.ok(r.onTarget, `현경 완숙 ${i + 1}번 기둥(${p.h.toFixed(2)}m) 도약 성공`);
    cur = { x: p.x, y: p.h, z: p.z };
  }
  assert.ok(Math.abs(cur.y - 61.58) < 1e-9, "정상 61.58m");
  // 청운(경공 86 = 초절정 중기): 초절정 쌍(19·20번 월광)까지는 실제로 오르고, 화경 문턱(21번)은 높이 모자람
  const chungun = lightnessJumpProfile(86);
  assert.equal(chungun.realm.title, "초절정 중기");
  assert.equal(chungun.realm.majorIndex, 6);
  let c2 = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
  for (let i = 0; i < 20; i++) {
    const p = s.plumPoles[i];
    const r = leapTo(col, c2, p, { vy: chungun.leapVel, speed: chungun.moveSpeed });
    assert.ok(r.onTarget, `청운 ${i + 1}번 기둥(${p.h.toFixed(2)}m) 도약 성공`);
    c2 = { x: p.x, y: p.h, z: p.z };
  }
  const hwagyeongGate = s.plumPoles[20];
  const fail = leapTo(col, c2, hwagyeongGate, { vy: chungun.leapVel, speed: chungun.moveSpeed });
  assert.equal(fail.onTarget, false, "청운 일반 도약으로 화경 문턱(21번)은 닿지 않는다 — 자기 대경지 쌍이 실제 상한");
  // 넘치는 이동력으로 20번 위에 그대로 설 수 있는지도 확인 (좌표·발판)
  assert.ok(Math.abs(c2.y - s.plumPoles[19].h) < 1e-9);
});

// ── 5. 상태 기계 ────────────────────────────────────────────────────
const course = climbCourseWorld({ cx: 134, cz: -23, by: 0 });
const W = course.poles;
const bellW = course.bell;
const tierBellW = course.tierBell;
const frameOn = (i: number, extra: any = {}) => ({
  dtMs: 0, grounded: true, downed: false, inZone: true, onFloor: false, tier: 0,
  x: W[i].x, y: W[i].h, z: W[i].z, poles: W, bell: bellW, tierBell: tierBellW, ...extra,
});
const floorFrame = (extra: any = {}) => ({
  dtMs: 0, grounded: true, downed: false, inZone: true, onFloor: true, tier: 0,
  x: 134, y: 0, z: -23, poles: W, bell: bellW, tierBell: tierBellW, ...extra,
});
const airFrame = (x: number, y: number, z: number, extra: any = {}) => ({
  dtMs: 0, grounded: false, downed: false, inZone: true, onFloor: false, tier: 0,
  x, y, z, poles: W, bell: bellW, tierBell: tierBellW, ...extra,
});

test("등반 상태 기계: 1번 기둥 착지로 자유 등반 시작 · 타이머 누적 · 순차/건너뛰기 · 뒤로 가기 무벌점", () => {
  let r = stepClimbRun(idleClimbState(), frameOn(1));
  assert.equal(r.run.active, false, "2번 기둥 착지만으로는 시작 안 함");
  r = stepClimbRun(idleClimbState(), frameOn(0));
  assert.equal(r.run.active, true, "1번 기둥 착지 = 자유 등반 시작");
  assert.equal(r.run.via, "free");
  assert.equal(r.run.reached, 0);
  assert.equal(r.run.elapsedMs, 0);
  assert.equal(r.run.tierBellRung, false);
  assert.deepEqual(r.events.map((e: any) => e.type), ["started", "landed", "progress"]);

  let st = r.run;
  r = stepClimbRun(st, frameOn(0, { dtMs: 500 }));
  assert.equal(r.run.elapsedMs, 500);
  st = r.run;
  r = stepClimbRun(st, frameOn(1, { dtMs: 300 }));
  assert.equal(r.run.elapsedMs, 800);
  assert.equal(r.run.reached, 1);
  st = r.run;
  r = stepClimbRun(st, airFrame(W[1].x + 0.5, W[1].h + 1.0, W[1].z - 0.5, { dtMs: 200 }));
  assert.equal(r.run.elapsedMs, 1000);
  assert.equal(r.run.reached, 1, "공중에서도 최고 기록 유지");
  st = r.run;
  r = stepClimbRun(st, frameOn(0, { dtMs: 100 }));
  assert.equal(r.run.reached, 1, "뒤로 가도 reached 유지");
  assert.equal(r.run.elapsedMs, 1100);
  st = r.run;
  r = stepClimbRun(st, frameOn(2, { dtMs: 50 }));
  assert.equal(r.run.reached, 2, "건너뛰기 허용 — 물리적으로 닿았다면 그게 실력");
});

test("등반 상태 기계: 범인은 8번 동종 터치 = 완주(tier 0) · 잠금 없이 9번 착지도 그대로 기록 · 바닥 낙하 리셋(체력 피해 없음)", () => {
  let st = startClimbRun(idleClimbState(), "station");
  for (let i = 0; i <= 6; i++) st = stepClimbRun(st, frameOn(i, { dtMs: 100 })).run;
  assert.equal(st.reached, 6);
  // 7번 → 8번(승종 발판) 중앙 착지: 범인 승종 반경 밖이라 아직 완주 아님
  let r = stepClimbRun(st, frameOn(7, { dtMs: 100 }));
  st = r.run;
  assert.equal(st.active, true);
  assert.equal(st.reached, 7);
  assert.ok(Math.hypot(W[7].x - tierBellW.x, W[7].z - tierBellW.z) > tierBellW.hitRadius, "8번 중앙은 동종 반경 밖");
  // 동종 쪽으로 한 걸음 → 범인(tier 0)은 완주: finished tier 0
  const touchTier = { dtMs: 250, x: tierBellW.x - 0.15, y: W[7].h, z: tierBellW.z };
  r = stepClimbRun(st, frameOn(7, touchTier));
  const fin = r.events.find((e: any) => e.type === "finished");
  assert.ok(fin, "동종 터치 = 범인 완주");
  assert.equal(fin.tier, 0);
  assert.equal(fin.index, 7);
  assert.equal(r.run.active, false, "완주 후 런 종료");
  assert.equal(fin.ms, 700 + 100 + 250);

  // 잠금 없음: 범인(tier 0)이 9번 기둥 위에 서면 그대로 착지로 기록된다 (물리적으로 대시 도약으로 닿을 수 있다)
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), frameOn(8, { tier: 0 }));
  assert.equal(r.run.reached, 8, "잠금 없음 — 9번 기둥 착지가 그대로 기록");
  // 현경(tier 8)도 같은 9번 착지 → reached 8
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), frameOn(8, { tier: 8 }));
  assert.equal(r.run.reached, 8, "경지와 무관하게 같은 착지 판정");

  // 바닥 낙하 → 즉시 초기화 (fell, 체력 피해 없음)
  st = stepClimbRun(startClimbRun(idleClimbState(), "station"), frameOn(0, { dtMs: 400 })).run;
  st = stepClimbRun(st, frameOn(1, { dtMs: 100 })).run;
  r = stepClimbRun(st, floorFrame({ dtMs: 33 }));
  assert.equal(r.run.active, false);
  assert.deepEqual(r.events.map((e: any) => e.type), ["fell"]);
  assert.equal(r.events[0].reached, 1);
  assert.equal("hp" in r.run, false, "체력 피해 없음");
  // 낙하 뒤 1번 기둥에 다시 내려앉으면 새 도전
  r = stepClimbRun(r.run, frameOn(0));
  assert.equal(r.run.active, true);
  assert.equal(r.run.elapsedMs, 0);
  // 코스 이탈·쓰러짐 취소
  r = stepClimbRun(r.run, floorFrame({ inZone: false }));
  assert.deepEqual(r.events.map((e: any) => e.type), ["cancelled"]);
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), floorFrame({ downed: true }));
  assert.deepEqual(r.events.map((e: any) => e.type), ["cancelled"]);
  assert.equal(course.safeRadius, PLUM_CLIMB_SAFE_RADIUS);
});

test("등반 상태 기계: 입문 이상이 8번 동종을 스치면 tierBell 이벤트(런 계속) · 24번 천상 성광 종 터치 = 완주(tier 8)", () => {
  // 입문(tier 1)이 8번 동종 터치 → tierBell 이벤트, 런 계속 (완주 아님)
  let st = startClimbRun(idleClimbState(), "station");
  for (let i = 0; i <= 7; i++) st = stepClimbRun(st, frameOn(i, { dtMs: 50, tier: 1 })).run;
  const touchTier = { x: tierBellW.x - 0.15, y: W[7].h, z: tierBellW.z };
  let r = stepClimbRun(st, frameOn(7, { dtMs: 0, tier: 1, ...touchTier }));
  assert.ok(r.events.some((e: any) => e.type === "tierBell" && e.index === 7), "범인 승종 스침");
  assert.ok(!r.events.some((e: any) => e.type === "finished"), "입문 이상은 완주로 끝나지 않는다");
  assert.equal(r.run.active, true);
  assert.equal(r.run.tierBellRung, true);
  // 같은 자리에 머물러도 중복 tierBell 없음
  r = stepClimbRun(r.run, frameOn(7, { dtMs: 50, tier: 1, ...touchTier }));
  assert.ok(!r.events.some((e: any) => e.type === "tierBell"), "중복 동종 없음");

  // 현경(tier 8) 완주: 1번→24번 → 24번 중앙 착지(summit) → 성광 종 터치 = finished tier 8
  st = startClimbRun(idleClimbState(), "station");
  for (let i = 0; i < 24; i++) {
    const res = stepClimbRun(st, frameOn(i, { dtMs: i === 0 ? 100 : 40, tier: 8 }));
    st = res.run;
    if (i === 23) {
      assert.ok(res.events.some((e: any) => e.type === "summit" && e.index === 23), "천상 발판 summit 이벤트");
      assert.ok(!res.events.some((e: any) => e.type === "finished"), "중앙은 아직 완주 전");
    }
  }
  assert.equal(st.reached, 23);
  assert.ok(Math.hypot(W[23].x - bellW.x, W[23].z - bellW.z) > bellW.hitRadius, "24번 중앙은 성광 종 반경 밖");
  const touchSummit = { dtMs: 250, tier: 8, x: bellW.x - 0.2, y: W[23].h, z: bellW.z };
  r = stepClimbRun(st, frameOn(23, touchSummit));
  const fin = r.events.find((e: any) => e.type === "finished");
  assert.ok(fin, "성광 종 터치 = 천상 완주");
  assert.equal(fin.tier, 8);
  assert.equal(fin.index, 23);
  assert.equal(r.run.active, false);
  assert.ok(fin.ms > 100 + 23 * 40, "실제 누적 타이머 ms");
  // 코스 안 바닥 낙하 안전 검증용: 빈 frame 은 조용히 무시
  assert.deepEqual(stepClimbRun(st, { dtMs: 10, poles: [] }).events, []);
});

test("등반 시각 표식: 24기둥 중 다음 목표 기둥(금빛)과 밟은 기둥(옥빛) 상태가 진행에 따라 바뀐다", () => {
  assert.equal(climbTargetIndex(idleClimbState()), 0);
  assert.equal(climbPoleVisualState(idleClimbState(), 0), "next");
  assert.equal(climbPoleVisualState(idleClimbState(), 12), "idle");
  const st = { active: true, elapsedMs: 0, current: 3, reached: 3, via: "free", tierBellRung: false };
  assert.equal(climbTargetIndex(st), 4);
  assert.equal(climbPoleVisualState(st, 3), "done");
  assert.equal(climbPoleVisualState(st, 4), "next");
  const top = { active: true, elapsedMs: 0, current: 23, reached: 23, via: "free", tierBellRung: true };
  assert.equal(climbTargetIndex(top), 23, "정상에 있으면 목표는 정상(성광 종) 그대로");
  assert.equal(climbPoleVisualState(top, 23), "next");
  assert.equal(climbPoleVisualState(top, 22), "done");
  // HUD 다음 문턱 안내: 범인이 8번을 밟으면 "쪽빛(입문) 기둥"·"범인 완주!" 안내가 나온다
  assert.equal(climbNextHint(0, PLUM_CLIMB_POLES, 7), "쪽빛(입문) 기둥");
  assert.equal(climbNextHint(1, PLUM_CLIMB_POLES, 9), "비취(삼류) 기둥");
  assert.equal(climbNextHint(8, PLUM_CLIMB_POLES, 7), "", "현경은 더 높은 문턱 없음");
});

// ── 6. 완주 기록 규칙 (실제 시간 · 범인/천상 기록 분리 · 보상 상한) ────
test("매화장 완주 기록: 실제 잰 ms 그대로 범인(best)·천상(skyBest) 기록이 따로 쌓이고 하루 4회 보상 상한은 공유", () => {
  const day = 3 * 1440 + 600;
  let st: any = emptyCourtyardState();
  const fast = plumClimbFinishPlan(st, "shaolin", day, 100, 9876);
  assert.equal(fast.ms, 9876);
  assert.equal(fast.newBest, true);
  assert.equal(fast.sky, false);
  assert.equal(fast.reward, true);
  assert.equal(fast.xp, PLUM_RUN_XP.full);
  st = recordPlumClimbFinish(st, "shaolin", day, fast);
  assert.equal(st.plum.shaolin.best, 9876);
  assert.equal(plumRunBest(st, "shaolin"), 9876);
  assert.equal(plumSkyBest(st, "shaolin"), 0, "천상 기록은 아직 없다");
  assert.equal(st.plum.shaolin.count, 1);

  // 천상(24기둥) 완주: skyBest 에 따로 기록, best(범인) 는 그대로
  const sky1 = plumClimbFinishPlan(st, "shaolin", day, 100, 61234, { tier: 8 });
  assert.equal(sky1.sky, true);
  assert.equal(sky1.newBest, true);
  assert.equal(sky1.best, 61234);
  assert.equal(sky1.reward, true, "같은 날 2회차 · 보상");
  assert.equal(sky1.xp, PLUM_RUN_XP.full);
  st = recordPlumClimbFinish(st, "shaolin", day, sky1);
  assert.equal(plumSkyBest(st, "shaolin"), 61234);
  assert.equal(plumRunBest(st, "shaolin"), 9876, "범인 기록은 그대로");
  assert.equal(st.plum.shaolin.count, 2, "보상 횟수 공유");

  const sky2 = plumClimbFinishPlan(st, "shaolin", day, 100, 55000, { tier: 8 });
  assert.equal(sky2.newBest, true, "천상 최고 경신");
  assert.equal(sky2.xp, PLUM_RUN_XP.late, "3회차 +2");
  st = recordPlumClimbFinish(st, "shaolin", day, sky2);
  assert.equal(plumSkyBest(st, "shaolin"), 55000);
  assert.equal(st.plum.shaolin.count, 3);

  const fourth = plumClimbFinishPlan(st, "shaolin", day, 100, 9100, { tier: 0 });
  assert.equal(fourth.reward, true);
  assert.equal(fourth.newBest, true, "범인 최고 경신");
  st = recordPlumClimbFinish(st, "shaolin", day, fourth);
  assert.equal(st.plum.shaolin.count, PLUM_RUN_CAP);
  assert.equal(st.plum.shaolin.best, 9100);

  // 상한 뒤: 보상 없음, 기록만
  const fifth = plumClimbFinishPlan(st, "shaolin", day, 100, 60000, { tier: 8 });
  assert.equal(fifth.reward, false);
  assert.equal(fifth.reason, "daily_cap");
  assert.equal(fifth.xp, 0);
  assert.equal(fifth.cost, null);
  assert.equal(fifth.newBest, false, "천상 최고 55.0s 보다 느리다");
  assert.equal(fifth.best, 55000);
  const sixth = plumClimbFinishPlan(st, "shaolin", day, 100, 54000, { tier: 8 });
  assert.equal(sixth.reward, false);
  assert.equal(sixth.newBest, true, "상한 뒤에도 최고 기록 경신은 계속");
  st = recordPlumClimbFinish(st, "shaolin", day, sixth);
  assert.equal(st.plum.shaolin.count, PLUM_RUN_CAP, "횟수는 상한 유지");
  assert.equal(plumSkyBest(st, "shaolin"), 54000);
  // 내공 부족: 보상 없이 기록만
  const tired = plumClimbFinishPlan(st, "shaolin", day + 1440, 9, 58000, { tier: 8 });
  assert.equal(tired.reward, false);
  assert.equal(tired.reason, "energy");
  assert.equal(tired.newBest, false);
  const tiredBest = plumClimbFinishPlan(st, "shaolin", day + 1440, 9, 50000, { tier: 8 });
  assert.equal(tiredBest.reward, false);
  assert.equal(tiredBest.newBest, true);
  const beforeCount = st.plum.shaolin.count;
  st = recordPlumClimbFinish(st, "shaolin", day + 1440, tiredBest);
  assert.equal(plumSkyBest(st, "shaolin"), 50000, "내공 부족해도 기록은 저장");
  assert.equal(st.plum.shaolin.count, 0, "보상 없는 완주는 횟수를 늘리지 않는다 (새 날 횟수 0)");
  assert.ok(beforeCount === 4);

  // 원본 불변 · NaN/음수 안전 · 정리(sanitize) 후에도 그대로
  const before = JSON.stringify(st);
  recordPlumClimbFinish(st, "shaolin", day, { reward: false, ms: 4000, tier: 0 });
  assert.equal(JSON.stringify(st), before, "기록 함수는 원본을 바꾸지 않는다");
  assert.deepEqual(sanitizeCourtyardState(st), st, "정리 후에도 그대로 (skyBest 보존)");
  for (const weird of [NaN, -5, 0, "x", null, undefined]) {
    const p = plumClimbFinishPlan(emptyCourtyardState(), "shaolin", day, 100, weird as any, { tier: 8 });
    assert.ok(Number.isFinite(p.ms) && p.ms >= 1);
    const rec = recordPlumClimbFinish(emptyCourtyardState(), "shaolin", day, p);
    assert.ok(Number.isFinite(rec.plum.shaolin.skyBest) && rec.plum.shaolin.skyBest >= 1);
    assert.deepEqual(sanitizeCourtyardState(rec), rec);
  }
  // 다른 거점도 실제 잰 시간만 기록한다 (메뉴 해시 완주 없음)
  const hzOut = plumClimbFinishPlan(emptyCourtyardState(), "hangzhou", day, 100, 6543);
  assert.equal(hzOut.ms, 6543);
  const hzRec = recordPlumRun(emptyCourtyardState(), "hangzhou", day, hzOut);
  assert.equal(hzRec.plum.hangzhou.best, 6543);
  assert.equal(plumRunPlan(hzRec, "hangzhou", day, 100).ok, true);
});

// ── 7. 소림 ONLY 옵트인 · 배선 계약 ───────────────────────────────
test("매화장 10개 거점 전부 실제 코스: 소림만 24기둥 나선, 나머지는 낮은 8기둥을 차례로 밟는다", () => {
  const hubsWithPlum = data.layouts.filter((l: any) => l.elements.some((e: any) => e.kind === "courtyard" && e.kit === "plum_archery"));
  assert.equal(hubsWithPlum.length, 10, "매화장 10개 거점");
  assert.deepEqual(hubsWithPlum.map((l: any) => l.id).filter(isPlumClimbHub), ["shaolin"], "등반 코스는 소림만");
  for (const lay of hubsWithPlum) {
    const el = lay.elements.find((e: any) => e.kind === "courtyard" && e.kit === "plum_archery");
    const s = courtyardSpec(el);
    if (lay.id === "shaolin") {
      assert.equal(el.climb, true);
      assert.equal(s.climb, true);
      assert.equal(s.plumPoles.length, 24);
      assert.equal(s.plumPoles[7].h, 4.45);
      assert.equal(s.plumPoles[23].h, 61.58);
    } else {
      assert.notEqual(el.climb, true, `${lay.id}는 climb 옵트인 없음`);
      assert.equal(s.climb, false, `${lay.id} 기존 매화장 유지`);
      assert.equal(s.summitBell, null);
      assert.deepEqual(s.plumPoles.map((p: any) => p.h), PLUM_POLES.map((p) => p.h), `${lay.id} 기존 높이`);
      assert.equal(s.plumPoles[0].r, PLUM_POLE_R, "기존 반경 0.6m");
      assert.equal(s.polePlatforms.length, 8);
      assert.ok(s.polePlatforms.every((p: any) => !p.sky && !("minMajor" in p)), "다른 거점에는 하늘 기둥·잠금 없음");
    }
  }

  // 배선 계약: 전 거점 메뉴는 시작만 하고 실제 기둥 밟기로 완주한다
  const pilot = readFileSync(new URL("../src/game/courtyard-pilot.js", import.meta.url), "utf8");
  assert.match(pilot, /export function doPlumRun\(st\) \{[\s\S]{0,160}return startPlumClimbAtStation\(\);/);
  assert.ok(!/plumRunOutcome|archeryShotOutcome|doArcheryShot/.test(pilot), "가짜 완주·사격 함수 없음");
  assert.match(pilot, /sequential: !!course\.sequential/);
  assert.match(pilot, /export function updatePlumClimb\(dt\)/);
  assert.match(pilot, /export function updatePlumClimbHud\(/);
  assert.match(pilot, /plumClimbLandingSafe/);
  assert.match(pilot, /currentLightnessProfile\(\)\.majorIndex/);
  assert.match(pilot, /climbShortfallMessage/);
  assert.match(pilot, /climbNextHint/);
  assert.match(pilot, /p\.airPeakY/);
  assert.match(pilot, /tierChimeT/);
  // 실제 도약·이동 물리 배선 (rules.js currentLightnessProfile → actions.tryLeap · sim.moveSpeed)
  const rules = readFileSync(new URL("../src/game/rules.js", import.meta.url), "utf8");
  assert.match(rules, /export function currentLightnessProfile\(\)/);
  assert.match(rules, /lightnessJumpProfile\(axes\.lightness\)/);
  assert.ok(!/platformLockTier/.test(rules), "rules.js 에서 platformLockTier 제거");
  const actions = readFileSync(new URL("../src/game/actions.js", import.meta.url), "utf8");
  assert.match(actions, /currentLightnessProfile\(\)\.jumpVelScale/);
  assert.match(actions, /p\.vy = \(p\.dashT > 0 \? DASH_LEAP_VEL : LEAP_VEL\) \* jumpScale/);
  const sim = readFileSync(new URL("../src/game/sim.js", import.meta.url), "utf8");
  assert.match(sim, /const lightnessProfile = currentLightnessProfile\(\)/);
  assert.match(sim, /MOVE_SPEED \* moveSpeedScale/);
  assert.match(sim, /updatePlumClimb\(dt\)/);
  assert.match(sim, /plumClimbLandingSafe\(p\.pos\.x, p\.pos\.z\)/);
  const phys = readFileSync(new URL("../src/game/physics.js", import.meta.url), "utf8");
  assert.ok(!/platformLockTier/.test(phys) && !/minMajor/.test(phys), "physics.js 에서 잠금 skip 제거");
  assert.match(phys, /sky: !!opts\.sky/);
  assert.match(phys, /export function groundHeight\(x, z, feetY\)/);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["climbPill", "climbPillText", "climbPillBest", "climbCancelBtn"]) {
    assert.ok(html.includes(`id="${id}"`), `HUD 필 요소 #${id}`);
  }
  assert.match(html, /body\.climb-active #compass \{ display:none; \}/);
  assert.match(pilot, /classList\.toggle\("climb-active", on\)/);
  const kits = readFileSync(new URL("../src/game/courtyard-kits.js", import.meta.url), "utf8");
  assert.match(kits, /export function updatePlumClimbVisuals/);
  assert.match(kits, /tierChimeT/);
  assert.match(kits, /cloudRing/);
  // 보호 파일은 로직 무변경 (문자열 ?v= 캐시 버스터만 바뀔 수 있음) — 존재 확인만
  for (const f of ["characters.js", "hero-player.js", "rig.js"]) {
    assert.ok(readFileSync(new URL(`../src/game/${f}`, import.meta.url), "utf8").length > 100);
  }
});
