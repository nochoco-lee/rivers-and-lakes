// 소림 매화장(梅花樁) 24기둥 하늘 나선 경공 등반 코스 회귀 테스트 — 2026-12-30 Stage 2
// Stage 1(8기둥 범인 코스) → Stage 2(24기둥 하늘 나선: 범인 1~8 → 현경 23~24, 34.00m) + 실제 경공 도약 물리 연결.
//
// 검증 범위:
//  1) 실제 도약 물리(rules.js·collision-core.js와 같은 수치) + realm.js lightnessJumpProfile:
//     · 범인(0..12) 배율 정확히 1.000 — 1~8번 기둥은 Stage 1 그대로 한 번의 도약으로 닿는다
//     · 8→9번 문턱(Δh 4.50m)은 범인이 일반 도약으로도, 경공 대시 도약으로도 물리적으로 닿지 못한다
//     · 각 대경지 k(입문..현경) 초입이면 그 쌍의 문턱 기둥(9,11,…,23번)에 여유 있게 내려앉는다
//     · 경지가 모자란 플레이어에게는 쌍 k 의 하늘 기둥이 '경지 잠금'(minMajor)으로 막힌다
//  2) 배치: 1~8번은 지면 나무 기둥(충돌체 그대로 · 0겹침 · NPC 여유), 9~24번은 지면 충돌체 없는 구름 발판
//     (마당 바닥·궁도 사대·선정당 길을 막지 않는다). 24번 정상은 34.00m·반경 1.30m.
//  3) 실제 충돌 판정(courtyardCollision + collision-core)으로 24기둥 연속 도약 시뮬레이션 (경지 잠금 skip 포함)
//  4) 상태 기계: 자유 등반 시작 · 순차/건너뛰기 · 8번 범인 승종(범인=완주 / 입문 이상=런 계속) · 24번 천상 승종 완주 ·
//     잠긴 기둥 착지 거부 · 바닥 낙하 리셋(체력 피해 없음) · 코스 이탈 취소
//  5) 완주 기록: 실제 잰 ms 그대로 — 범인 기록(best)과 천상 기록(skyBest)이 따로 쌓인다 · 하루 4회 상한 공유
//  6) 소림 ONLY 옵트인 — 다른 9거점 매화장은 기존 낮은 발판 그대로 · 배선 계약(물리·sim·pilot·kits)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom,
  adjustMoveForSlopeWith, resolveCollidersSweptFrom,
} from "../src/game/collision-core.js";
import { courtyardSpec, courtyardCollision, PLUM_POLES, PLUM_POLE_R } from "../src/game/courtyard-kits-spec.js";
import {
  PLUM_JUMP, PLUM_CLIMB_POLES, PLUM_CLIMB_POLE_R, PLUM_CLIMB_BELL_DECK_R, PLUM_CLIMB_SUMMIT_R,
  PLUM_CLIMB_SUMMIT_INDEX, PLUM_CLIMB_TIER_BELL_INDEX, PLUM_CLIMB_BEOMIN_COUNT, PLUM_CLIMB_SKY_START_INDEX,
  PLUM_CLIMB_HEIGHT, PLUM_CLIMB_BELL, PLUM_CLIMB_SKY_BELL, PLUM_CLIMB_SAFE_RADIUS, PLUM_CLIMB_FINISH_MARKER,
  isPlumClimbHub, climbCourseWorld, jumpProfile, airTimeToHeight, jumpReach, climbReachReport,
  climbPoleLocked, climbNextLockHint, climbLockedMessage,
  idleClimbState, startClimbRun, climbTargetIndex, climbPoleVisualState, stepClimbRun,
} from "../src/game/plum-climb.js";
import { MAJOR_REALMS, lightnessJumpProfile, scoreAtRank, realmFromScore } from "../src/game/realm.js";
import {
  PLUM_RUN_CAP, PLUM_RUN_COST, PLUM_RUN_XP,
  emptyCourtyardState, plumClimbFinishPlan, recordPlumClimbFinish, recordPlumRun,
  plumRunBest, plumSkyBest, plumRunPlan, plumRunOutcome, sanitizeCourtyardState,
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

// ── 1. 기둥 표·도약 물리·경지 문턱 ─────────────────────────────────
test("매화장 24기둥 표: 1~8 범인(나무·Stage 1 그대로) + 9~24 하늘 기둥(8대 경지 × 2, Stage 1 colorTier 색) · 정상 34.00m", () => {
  const rulesSrc = readFileSync(new URL("../src/game/rules.js", import.meta.url), "utf8");
  assert.match(rulesSrc, /export const MOVE_SPEED = 5\.5/);
  assert.match(rulesSrc, /\bLEAP_VEL = 9\.5\b/);
  assert.match(rulesSrc, /\bGRAVITY = 18\b/);
  assert.equal(PLUM_JUMP.stepUp, STEP_UP, "STEP_UP 미러");
  assert.equal(STEP_UP, 0.42);
  assert.equal(PLUM_JUMP.gravity, 18);
  assert.equal(PLUM_JUMP.leapVel, 9.5);
  assert.equal(PLUM_JUMP.moveSpeed, 5.5);
  assert.equal(PLUM_JUMP.playerRadius, 0.42);

  assert.equal(PLUM_CLIMB_POLES.length, 24, "기둥 24개");
  assert.equal(PLUM_CLIMB_BEOMIN_COUNT, 8);
  assert.equal(PLUM_CLIMB_SKY_START_INDEX, 8);
  assert.equal(PLUM_CLIMB_TIER_BELL_INDEX, 7, "1차 범인 승종 = 8번 기둥");
  assert.equal(PLUM_CLIMB_SUMMIT_INDEX, 23, "2차 천상 현경 승종 = 24번 기둥");
  assert.equal(PLUM_CLIMB_HEIGHT, 34.0, "천상 정상 34.00m");
  assert.ok(PLUM_CLIMB_HEIGHT >= 30, "정상 ≥ 30m");

  // 1~8: Stage 1 그대로 (0.50 → 4.45m)
  const oldHeights = [0.50, 1.00, 1.55, 2.15, 2.75, 3.35, 3.90, 4.45];
  assert.deepEqual(PLUM_CLIMB_POLES.slice(0, 8).map((p) => p.h), oldHeights, "범인 1~8 높이 그대로");
  assert.deepEqual(PLUM_CLIMB_POLES.slice(0, 8).map((p) => [p.lx, p.lz]), [
    [-4.65, 3.55], [-6.38, 1.99], [-6.66, -0.27], [-5.41, -2.13],
    [-3.28, -2.70], [-1.35, -1.75], [-0.53, 0.19], [-1.17, 2.16],
  ], "범인 1~8 좌표 그대로");
  assert.ok(PLUM_CLIMB_POLES.slice(0, 7).every((p) => p.r === PLUM_CLIMB_POLE_R && p.tier === 0 && p.minMajor === 0 && !p.sky));
  assert.equal(PLUM_CLIMB_POLES[7].r, PLUM_CLIMB_BELL_DECK_R, "8번 승종 발판 반경 0.95m");
  assert.equal(PLUM_CLIMB_POLES[7].tierBell, true, "8번이 1차 승종 발판");
  assert.equal(PLUM_CLIMB_POLES[7].summit, false, "8번은 더 이상 꼭대기가 아니다");
  assert.ok(PLUM_CLIMB_POLES.slice(0, 8).every((p) => !p.sky), "1~8은 지면 나무 기둥");

  // 9~24: 쌍 k(1..8) = 대경지 k, 정확히 Stage 1 colorTier hex·색 이름
  for (let k = 1; k <= 8; k++) {
    const a = PLUM_CLIMB_POLES[6 + 2 * k], b = PLUM_CLIMB_POLES[7 + 2 * k];
    for (const p of [a, b]) {
      assert.equal(p.tier, k, `${k}쌍 tier`);
      assert.equal(p.minMajor, k, `${k}쌍 경지 잠금 = ${k}`);
      assert.equal(p.sky, true);
      assert.equal(p.hex, MAJOR_REALMS[k].hex, `${k}쌍 hex = realm.js colorTier ${k}`);
      assert.equal(p.colorName, MAJOR_REALMS[k].colorName);
      assert.equal(p.majorName, MAJOR_REALMS[k].name);
    }
    assert.equal(a.gate, true, `${k}쌍 첫 기둥이 문턱`);
    assert.ok(b.h > a.h + 0.55 - 1e-9, `${k}쌍 안쪽 단차는 걸어 오를 수 없다 (>0.55m)`);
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

test("경공 도약 곡선(Stage 2 보정): 범인 0..12 는 1.000 고정 · 대경지 문턱마다 도약력이 뚜렷이 오른다", () => {
  for (let s = 0; s <= 12; s += 0.5) {
    const j = lightnessJumpProfile(s);
    assert.equal(j.jumpVelScale, 1, `score ${s} 도약 배율 1.0`);
    assert.equal(j.moveSpeedScale, 1, `score ${s} 이동 배율 1.0`);
    assert.equal(j.maxReachableHeight, 2.5069);
  }
  // 대경지 문턱(초입)마다 그 전 대경지 끝보다 확실히 높다 — 입문 문턱이 앞 문턱 대비 가장 큰 폭(4.50m 기둥 문턱)
  const entries = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => m === 0 ? lightnessJumpProfile(0) : entryProfile(m));
  for (let m = 1; m <= 8; m++) {
    assert.ok(entries[m].jumpVelScale > entries[m - 1].jumpVelScale, `문턱 ${m} 배율 상승`);
    assert.ok(entries[m].maxReachableHeight > entries[m - 1].maxReachableHeight + 0.1, `문턱 ${m} 정점 ${entries[m].maxReachableHeight}`);
  }
  assert.ok(Math.abs(entries[1].maxReachableHeight - 4.5351) < 0.01, "입문 초입 정점 4.54m");
  assert.equal(lightnessJumpProfile(100).jumpVelScale, 2.55, "현경 완숙 2.55 그대로");
  assert.equal(lightnessJumpProfile(100).moveSpeedScale, 1.75);
  assert.ok(lightnessJumpProfile(100).maxReachableHeight > 16);
});

// ── 2. 이중 관문(문턱) 물리 — 범인은 9번에 닿지 못한다 ──────────────
test("문턱 8→9: 범인(최대 14.99)은 일반 도약도 대시 도약도 물리적으로 닿지 못하고, 입문 초입은 여유 있게 닿는다", () => {
  const p8 = PLUM_CLIMB_POLES[7], p9 = PLUM_CLIMB_POLES[8];
  const dh = p9.h - p8.h;
  const dist = Math.hypot(p9.lx - p8.lx, p9.lz - p8.lz);
  assert.ok(Math.abs(dh - 4.50) < 1e-9, `문턱 Δh ${dh} = 4.50m`);
  assert.ok(Math.abs(dist - 3.07) < 0.02, `문턱 거리 ${dist.toFixed(2)}m`);

  const tol = 0.55; // 착지 판정이 받아 주는 발끝 여유(GROUND_STEP_MAX)
  const peakBeomin = peakProfile(0) || lightnessJumpProfile(14.99);
  // 범인 최대: 일반 도약 정점 + 여유 < 4.50, 대시 도약 정점 + 여유 < 4.50
  assert.ok(lightnessJumpProfile(14.99).jumpVelScale < 1.02, "범인 끝 배율 < 1.02");
  assert.ok(lightnessJumpProfile(14.99).maxReachableHeight + tol < dh - 0.1,
    `범인 일반 도약 ${lightnessJumpProfile(14.99).maxReachableHeight}+${tol} < ${dh}`);
  assert.ok(lightnessJumpProfile(14.99).dashLeapHeight + tol < dh - 0.05,
    `범인 대시 도약 ${lightnessJumpProfile(14.99).dashLeapHeight}+${tol} < ${dh}`);
  // 입문 초입: 정점이 4.50m 를 넘고 수평 사거리도 3.07m 를 크게 넘는다
  const imm = entryProfile(1);
  assert.ok(imm.maxReachableHeight > dh + 0.02, `입문 초입 정점 ${imm.maxReachableHeight} > ${dh}`);
  const r = jumpReach(dh, dist, { vy: imm.leapVel, speed: imm.moveSpeed });
  assert.ok(r.ok && r.margin > 1.2, `입문 초입 수평 여유 ${r.margin.toFixed(2)}m`);
  assert.ok(!climbPoleLocked(p9, 0) === false, "9번 기둥은 범인에게 잠겨 있다");
  assert.equal(climbPoleLocked(p9, 0), true);
  assert.equal(climbPoleLocked(p9, 1), false);
});

test("8개 문턱(8→9, 10→11, …, 22→23): 각 대경지 k 초입이 그 쌍에 여유 있게 닿고, k-1 이하는 경지 잠금에 막힌다", () => {
  for (let k = 1; k <= 8; k++) {
    const gateIdx = 6 + 2 * k, prevIdx = gateIdx - 1;
    const from = PLUM_CLIMB_POLES[prevIdx], gate = PLUM_CLIMB_POLES[gateIdx];
    const dh = gate.h - from.h;
    const dist = Math.hypot(gate.lx - from.lx, gate.lz - from.lz);
    const prof = entryProfile(k);
    assert.ok(prof.realm.majorIndex === k, `entryProfile(${k}) = ${prof.realm.title}`);
    assert.ok(prof.maxReachableHeight + 0.55 > dh + 0.1, `k=${k} 정점 ${prof.maxReachableHeight} + 여유 > Δh ${dh.toFixed(2)}`);
    const r = jumpReach(dh, dist, { vy: prof.leapVel, speed: prof.moveSpeed });
    assert.ok(r.ok && r.margin >= 1.5, `k=${k} ${prevIdx + 1}→${gateIdx + 1}: Δh ${dh.toFixed(2)} 거리 ${dist.toFixed(2)} 여유 ${r.margin.toFixed(2)}m ≥ 1.5m`);
    // k-1 이하에게는 쌍 k 의 두 기둥 모두 잠긴다
    for (const off of [0, 1]) {
      const pole = PLUM_CLIMB_POLES[gateIdx + off];
      assert.equal(climbPoleLocked(pole, k - 1), true, `쌍 ${k} 기둥 ${gateIdx + off + 1} 잠금 (경지 ${k - 1} 불가)`);
      assert.equal(climbPoleLocked(pole, k), false, `경지 ${k} 는 열린다`);
    }
    assert.equal(climbPoleLocked(PLUM_CLIMB_POLES[prevIdx], k - 1), false, `쌍 ${k - 1} 기둥은 경지 ${k - 1} 에게 열려 있다`);
    const hint = climbNextLockHint(k - 1, PLUM_CLIMB_POLES, prevIdx);
    assert.equal(hint, `${MAJOR_REALMS[k].colorName}(${MAJOR_REALMS[k].name}) 기둥`, `HUD 안내 ${hint}`);
    const msg = climbLockedMessage(k - 1, PLUM_CLIMB_POLES, prevIdx);
    assert.ok(msg.includes(`경공 ${MAJOR_REALMS[k].name} 경지가 필요합니다`) && msg.includes(`현재 ${MAJOR_REALMS[k - 1].name}`), msg);
  }
});

// ── 3. 배치: 소림 마당·0겹침·NPC 여유·하늘 기둥은 지면을 막지 않는다 ──
test("소림 매화장 배치: 지면 기둥 8개는 그대로 0겹침 · 하늘 기둥 16개는 지면 충돌체 없이 마당 위에 · 24번 정상 34m", () => {
  const s = shaolinSpec;
  assert.equal(s.climb, true, "소림 매화장 등반 코스 옵트인");
  assert.equal(s.plumPoles.length, 24);
  const cx = s.cx, cz = s.cz;
  const groundPoles = s.colliders.filter((c: any) => c.kind === "plum_pole");
  assert.equal(groundPoles.length, 8, "지면 나무 기둥 충돌체는 1~8번 8개 그대로");
  const skyPlatforms = s.polePlatforms.filter((p: any) => p.kind === "sky_pole");
  assert.equal(skyPlatforms.length, 16, "하늘 기둥 발판 16개");
  assert.equal(s.polePlatforms.length, 24);
  assert.ok(skyPlatforms.every((p: any) => (p.minMajor || 0) >= 1), "하늘 발판은 모두 경지 잠금(minMajor ≥ 1)");
  // 1~8 차지 영역: 마당(16×14) 안 (Stage 1 그대로)
  for (const p of s.plumPoles.slice(0, 8)) {
    const lx = p.x - cx, lz = p.z - cz;
    assert.ok(Math.abs(lx) + p.r <= s.hw + 1e-9, `기둥 ${p.index + 1} x가 마당 밖`);
    assert.ok(Math.abs(lz) + p.r <= s.hd + 1e-9, `기둥 ${p.index + 1} z가 마당 밖`);
  }
  // 하늘 기둥: 포장(chw/chd) 안, 서로 겹침 없음, 이웃 간격 2.6~3.6m 로 일정한 나선
  for (const p of s.plumPoles.slice(8)) {
    const lx = p.x - cx, lz = p.z - cz;
    assert.ok(Math.abs(lx) + p.r <= s.chw, `하늘 기둥 ${p.index + 1} 포장 밖 x`);
    assert.ok(Math.abs(lz) + p.r <= s.chd, `하늘 기둥 ${p.index + 1} 포장 밖 z`);
    assert.ok(Math.abs(lx) >= 0 && Math.abs(lz) <= 6.2, "반지름 6m 안");
  }
  for (let i = 8; i < 24; i++) {
    const a = s.plumPoles[i], b = s.plumPoles[(i - 1)];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(d >= 2.7 && d <= 3.4, `하늘 기둥 ${i + 1} 거리 ${d.toFixed(2)}m (2.7~3.4)`);
    for (let j = i + 1; j < 24; j++) {
      const c = s.plumPoles[j];
      const d2 = Math.hypot(a.x - c.x, a.z - c.z);
      // 같은 높이권(±3m)에 있는 기둥끼리는 서로 떨어져 있어야 한다 (다른 층의 투영 겹침은 3D 로는 떨어져 있다)
      if (Math.abs(a.h - c.h) < 3.0) assert.ok(d2 > a.r + c.r + 0.5, `하늘 기둥 ${i + 1}×${j + 1} 같은 높이권 겹침 없음`);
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
  assert.ok(Math.abs(sb.deckY - 34.0) < 1e-9, "천상 승종 발판 34.00m");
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

// ── 4. 실제 충돌 판정으로 24기둥 도약 시뮬레이션 ───────────────────
function leapTo(col: any, from: { x: number; y: number; z: number }, target: { x: number; z: number; h: number; r: number },
  opts: { vy: number; speed: number; tier: number; maxTicks?: number } = { vy: PLUM_JUMP.leapVel, speed: PLUM_JUMP.moveSpeed, tier: 0 }) {
  const { platforms, colliders, ramps } = col;
  const pos = { x: from.x, y: from.y, z: from.z, vy: opts.vy };
  const skip = (pl: any) => (pl.minMajor || 0) > opts.tier;
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  const DT = 1 / 30, SPEED = opts.speed, GRAVITY = PLUM_JUMP.gravity;
  let apex = pos.y;
  for (let t = 0; t < (opts.maxTicks ?? 480); t++) {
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
    const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY, skip);
    if (pos.vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2) {
      const onTarget = Math.abs(g2 - target.h) < 0.02 &&
        Math.abs(pos.x - target.x) <= target.r + 0.05 && Math.abs(pos.z - target.z) <= target.r + 0.05;
      return { landed: true, onTarget, x: pos.x, y: g2, z: pos.z, apex, ticks: t };
    }
    if (pos.y <= 0.001) return { landed: false, onTarget: false, x: pos.x, y: 0, z: pos.z, apex, ticks: t };
  }
  return { landed: false, onTarget: false, x: pos.x, y: pos.y, z: pos.z, apex, ticks: opts.maxTicks ?? 480 };
}

test("실제 도약 시뮬레이션: 범인(배율 1.000)은 시발점→1~8번(4.45m)을 밟고, 8→9번은 일반·대시 도약 모두 실패한다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  const beomin = lightnessJumpProfile(0);
  assert.equal(beomin.jumpVelScale, 1);
  let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
  for (let i = 0; i < 8; i++) {
    const p = s.plumPoles[i];
    const r = leapTo(col, cur, p, { vy: beomin.leapVel, speed: beomin.moveSpeed, tier: 0 });
    assert.ok(r.onTarget, `${i + 1}번 기둥(${p.h.toFixed(2)}m)에 내려앉음`);
    cur = { x: p.x, y: p.h, z: p.z };
  }
  assert.ok(Math.abs(cur.y - 4.45) < 1e-9, "8번 발판 4.45m");
  // 범인 최대(14.99)로도 8→9 실패 — 일반 도약·대시 도약 둘 다
  for (const score of [0, 12, 14.99]) {
    const prof = lightnessJumpProfile(score);
    const normal = leapTo(col, cur, s.plumPoles[8], { vy: prof.leapVel, speed: prof.moveSpeed, tier: 0 });
    assert.equal(normal.onTarget, false, `범인 ${score}: 8→9 일반 도약 실패`);
    assert.ok(normal.apex - cur.y < 4.50, `범인 ${score} 일반 도약 상승 ${(normal.apex - cur.y).toFixed(2)}m < 4.50m`);
    const dash = leapTo(col, cur, s.plumPoles[8], { vy: prof.dashLeapVel, speed: prof.moveSpeed, tier: 0 });
    assert.equal(dash.onTarget, false, `범인 ${score}: 8→9 대시 도약도 실패`);
    assert.ok(dash.apex - cur.y < 4.50, `범인 ${score} 대시 도약 상승 ${(dash.apex - cur.y).toFixed(2)}m < 4.50m`);
  }
  // 입문 초입(15)은 8→9 성공 (일반 도약)
  const imm = entryProfile(1);
  const ok = leapTo(col, cur, s.plumPoles[8], { vy: imm.leapVel, speed: imm.moveSpeed, tier: 1 });
  assert.equal(ok.onTarget, true, "입문 초입 8→9 성공");
});

test("실제 도약 시뮬레이션: 대경지 k 초입은 지면→1번부터 자기 쌍(8+2k번)까지 오르고, 다음 쌍은 경지 잠금으로 막힌다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  for (let k = 1; k <= 8; k++) {
    const prof = entryProfile(k);
    let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
    const targetEnd = 8 + 2 * k; // 1-based: 10,12,…,24
    for (let i = 0; i < targetEnd; i++) {
      const p = s.plumPoles[i];
      const r = leapTo(col, cur, p, { vy: prof.leapVel, speed: prof.moveSpeed, tier: k });
      assert.ok(r.onTarget, `경지 ${k}(${prof.realm.title}) ${i + 1}번 기둥(${p.h.toFixed(2)}m) 도약 성공`);
      cur = { x: p.x, y: p.h, z: p.z };
    }
    assert.ok(Math.abs(cur.y - s.plumPoles[targetEnd - 1].h) < 1e-9);
    if (k < 8) {
      // 다음 쌍 문턱 기둥은 잠겨 있다: 같은 도약(일반·대시) 모두 그 위에 내려앉지 못한다
      const nextGate = s.plumPoles[targetEnd];
      const n = leapTo(col, cur, nextGate, { vy: prof.leapVel, speed: prof.moveSpeed, tier: k });
      const d = leapTo(col, cur, nextGate, { vy: prof.dashLeapVel, speed: prof.moveSpeed, tier: k });
      assert.equal(n.onTarget, false, `경지 ${k} → ${targetEnd + 1}번 문턱 실패 (일반)`);
      assert.equal(d.onTarget, false, `경지 ${k} → ${targetEnd + 1}번 문턱 실패 (대시)`);
      // 잠금을 무시하면(같은 도약력으로) 물리적으로는 닿을 수 있는 높이 — 막아 주는 것은 경지의 기운(잠금)이다
      assert.ok(prof.maxReachableHeight + 0.55 > nextGate.h - cur.y + 0.1, `경지 ${k} 도약력은 ${targetEnd + 1}번 높이까지 물리적 사거리 안(잠금으로 차단)`);
    }
  }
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
  assert.equal(r.run.reached, 2, "건너뛰기 허용");
});

test("등반 상태 기계: 범인은 8번 기둥 동종 터치 = 완주(tier 0) · 9번 잠긴 기둥은 착지 거부 · 바닥 낙하 리셋(체력 피해 없음)", () => {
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

  // 범인(tier 0)이 9번(입문) 기둥 위에 서려 해도 착지가 거부된다 (물리: 잠금 skip, 기계: 이중 방어)
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), frameOn(8, { tier: 0 }));
  assert.equal(r.run.reached, -1, "잠긴 9번 기둥은 범인에게 착지 불가");
  // 입문(tier 1)이면 9번 착지 → reached 8
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), frameOn(8, { tier: 1 }));
  assert.equal(r.run.reached, 8, "입문은 9번 착지");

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
  assert.equal(climbNextLockHint(0, PLUM_CLIMB_POLES, 7), "쪽빛(입문) 기둥");
  assert.equal(climbNextLockHint(1, PLUM_CLIMB_POLES, 9), "비취(삼류) 기둥");
  assert.equal(climbNextLockHint(8, PLUM_CLIMB_POLES, 7), "", "현경은 잠금 없음");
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
  // 다른 거점(항주)의 기존 해시 완주 기록 규칙은 그대로 남아 있다
  const hzOut = plumRunOutcome(emptyCourtyardState(), "hangzhou", day);
  assert.ok(hzOut.ms >= 11_800 && hzOut.ms <= 20_400);
  const hzRec = recordPlumRun(emptyCourtyardState(), "hangzhou", day, hzOut);
  assert.equal(hzRec.plum.hangzhou.best, hzOut.ms);
  assert.equal(plumRunPlan(hzRec, "hangzhou", day, 100).ok, true);
});

// ── 7. 소림 ONLY 옵트인 · 배선 계약 ───────────────────────────────
test("소림 ONLY 옵트인: 매화장이 있는 10개 거점 중 소림만 24기둥 나선이고 나머지는 기존 낮은 발판 그대로", () => {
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
      assert.equal(s.plumPoles[23].h, 34.0);
    } else {
      assert.notEqual(el.climb, true, `${lay.id}는 climb 옵트인 없음`);
      assert.equal(s.climb, false, `${lay.id} 기존 매화장 유지`);
      assert.equal(s.summitBell, null);
      assert.deepEqual(s.plumPoles.map((p: any) => p.h), PLUM_POLES.map((p) => p.h), `${lay.id} 기존 높이`);
      assert.equal(s.plumPoles[0].r, PLUM_POLE_R, "기존 반경 0.6m");
      assert.equal(s.polePlatforms.length, 8);
      assert.ok(s.polePlatforms.every((p: any) => !(p.minMajor > 0)), "다른 거점에는 경지 잠금 없음");
    }
  }

  // 배선 계약: 소림 메뉴는 가짜 완주를 쓰지 않고 실제 등반으로 연결된다
  const pilot = readFileSync(new URL("../src/game/courtyard-pilot.js", import.meta.url), "utf8");
  assert.match(pilot, /if \(isPlumClimbHub\(hubId\)\) return startPlumClimbAtStation\(\)/);
  assert.match(pilot, /export function updatePlumClimb\(dt\)/);
  assert.match(pilot, /export function updatePlumClimbHud\(/);
  assert.match(pilot, /plumClimbLandingSafe/);
  assert.match(pilot, /currentLightnessProfile\(\)\.majorIndex/);
  assert.match(pilot, /climbLockedMessage/);
  assert.match(pilot, /tierChimeT/);
  // 실제 도약·이동 물리 배선 (rules.js currentLightnessProfile → actions.tryLeap · sim.moveSpeed)
  const rules = readFileSync(new URL("../src/game/rules.js", import.meta.url), "utf8");
  assert.match(rules, /export function currentLightnessProfile\(\)/);
  assert.match(rules, /lightnessJumpProfile\(axes\.lightness\)/);
  assert.match(rules, /M\.platformLockTier = profile\.majorIndex/);
  const actions = readFileSync(new URL("../src/game/actions.js", import.meta.url), "utf8");
  assert.match(actions, /currentLightnessProfile\(\)\.jumpVelScale/);
  assert.match(actions, /p\.vy = \(p\.dashT > 0 \? DASH_LEAP_VEL : LEAP_VEL\) \* jumpScale/);
  const sim = readFileSync(new URL("../src/game/sim.js", import.meta.url), "utf8");
  assert.match(sim, /const lightnessProfile = currentLightnessProfile\(\)/);
  assert.match(sim, /MOVE_SPEED \* moveSpeedScale/);
  assert.match(sim, /updatePlumClimb\(dt\)/);
  assert.match(sim, /plumClimbLandingSafe\(p\.pos\.x, p\.pos\.z\)/);
  const phys = readFileSync(new URL("../src/game/physics.js", import.meta.url), "utf8");
  assert.match(phys, /\(p\.minMajor \|\| 0\) > tier/);
  assert.match(phys, /minMajor: opts\.minMajor \|\| 0/);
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
