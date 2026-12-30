// 소림 매화장(梅花樁) 실제 경공 등반 코스 회귀 테스트 — 2026-12-30
// 사용자 요청: "소림사 매화장 기둥을 실제로 점점 높아지는 경공 등반 코스로 바꾸고,
// 진짜 발판 착지·낙하·실시간 타이머·꼭대기 깃발 터치 파일럿을 만들어 줘!"
//
// 검증 범위:
//  1) 실제 도약 물리(rules.js·collision-core.js와 같은 수치)로 모든 연속 기둥이
//     · STEP_UP(0.42m)보다 엄격히 높아 걸어서는 못 올라가고
//     · 한 번의 일반 도약(vy 9.5·중력 18·공중 이동 5.5)으로 여유 있게 닿는다
//  2) 소림 매화장 마당 안에 8개 기둥이 겹침 없이 들어가고, 궁도 소품·표석·석등·NPC와 부딪히지 않는다
//  3) 실제 충돌 판정(courtyardCollision + collision-core)으로 8기둥 연속 도약 착지 시뮬레이션
//  4) 상태 기계: 1번 기둥 착지 자유 등반 시작 · 순차/건너뛰기 착지 · 뒤로 가기 무벌점 ·
//     바닥 낙하 초기화(체력 피해 없음) · 정상 승종 터치 완주 · 재도전 · 코스 이탈 취소
//  5) 완주 기록: 실제 잰 시간(ms)을 그대로 저장(가짜 PLUM_RUN_TIME 해시 금지) ·
//     하루 4회 통찰 보상 상한 뒤에도 최고 기록 갱신은 계속 · NaN/음수 안전
//  6) 소림 ONLY 옵트인 — 다른 9거점 매화장은 기존 낮은 발판 그대로
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom,
  adjustMoveForSlopeWith, resolveCollidersSweptFrom,
} from "../src/game/collision-core.js";
import { courtyardSpec, courtyardCollision, PLUM_POLES, PLUM_POLE_R } from "../src/game/courtyard-kits-spec.js";
import {
  PLUM_JUMP, PLUM_CLIMB_POLES, PLUM_CLIMB_POLE_R, PLUM_CLIMB_SUMMIT_R, PLUM_CLIMB_SUMMIT_INDEX,
  PLUM_CLIMB_BELL, PLUM_CLIMB_SAFE_RADIUS, PLUM_CLIMB_FINISH_MARKER,
  isPlumClimbHub, climbCourseWorld, jumpProfile, airTimeToHeight, jumpReach, climbReachReport,
  idleClimbState, startClimbRun, climbTargetIndex, climbPoleVisualState, stepClimbRun,
} from "../src/game/plum-climb.js";
import {
  PLUM_RUN_CAP, PLUM_RUN_COST, PLUM_RUN_TIME, PLUM_RUN_XP,
  emptyCourtyardState, plumClimbFinishPlan, recordPlumClimbFinish, recordPlumRun,
  plumRunBest, plumRunPlan, plumRunOutcome, sanitizeCourtyardState,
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

// ── 1. 물리 수치·도약 사거리 ─────────────────────────────────────────
test("매화장 등반 물리: 실제 게임 수치(중력 18·도약 9.5·이동 5.5·STEP_UP 0.42)와 일치하고 연속 기둥이 모두 한 번의 도약으로 닿는다", () => {
  // rules.js / collision-core.js 실제 수치와 동기 (소스 계약)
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

  const prof = jumpProfile();
  assert.ok(Math.abs(prof.apex - 9.5 * 9.5 / (2 * 18)) < 1e-9, `도약 최고 높이 ${prof.apex}`);
  assert.ok(prof.apex > 2.5 && prof.apex < 2.52, "도약 최고 높이 ≈ 2.507m");
  assert.ok(airTimeToHeight(prof.apex + 0.01) === null, "최고 높이 위로는 못 간다");

  // 8개 기둥 + 지면→1번 기둥 전부
  assert.equal(PLUM_CLIMB_POLES.length, 8, "기둥 8개");
  assert.equal(PLUM_CLIMB_SUMMIT_INDEX, 7, "정상 = 8번째(인덱스 7)");
  assert.equal(PLUM_CLIMB_POLES[7].r, PLUM_CLIMB_SUMMIT_R, "정상 발판 반경 0.95m");
  assert.ok(PLUM_CLIMB_POLES.slice(0, 7).every((p) => p.r === PLUM_CLIMB_POLE_R), "일반 발판 반경 0.7m");

  const report = climbReachReport();
  assert.equal(report.length, 8, "지면→1번 + 7개 연속 구간");
  for (const r of report) {
    const label = `${r.from + 1}→${r.to + 1} (dh ${r.dh.toFixed(2)}m, 거리 ${r.centerDist.toFixed(2)}m)`;
    assert.ok(r.dh > STEP_UP, `${label}: 높이 차가 STEP_UP(${STEP_UP})보다 커야 걸어서는 못 올라간다`);
    assert.ok(r.dh < prof.apex - 1.0, `${label}: 도약 최고 높이보다 1m 이상 낮아야 여유가 있다`);
    assert.ok(r.needsJump, `${label}: 반드시 도약 필요`);
    assert.ok(r.ok, `${label}: 한 번의 도약으로 닿는다`);
    assert.ok(r.margin >= 1.5, `${label}: 수평 사거리 여유 ${r.margin.toFixed(2)}m ≥ 1.5m (모바일 여유)`);
    assert.ok(r.edgeGap >= 0.35, `${label}: 발판 가장자리 간격 ${r.edgeGap.toFixed(2)}m ≥ 0.35m`);
  }
  // 8번(정상)이 가장 높고 단차는 0.50~0.60m 범위
  for (let i = 1; i < PLUM_CLIMB_POLES.length; i++) {
    const dh = PLUM_CLIMB_POLES[i].h - PLUM_CLIMB_POLES[i - 1].h;
    assert.ok(dh >= 0.50 - 1e-9 && dh <= 0.60 + 1e-9, `${i}→${i + 1} 단차 ${dh.toFixed(2)}m (0.50~0.60)`);
  }
  assert.equal(PLUM_CLIMB_POLES[7].h, 4.45, "정상 높이 4.45m");
  // 경공 도약(11.5)도 굳이 필요 없다 — 일반 도약으로 충분한 코스
  const easy = jumpReach(0.6, 2.0, { vy: PLUM_JUMP.dashLeapVel });
  assert.ok(easy.margin > report[3].margin, "경공 도약은 더 여유롭다");
});

// ── 2. 배치: 소림 마당 안·0겹침·NPC 여유 ─────────────────────────────
test("소림 매화장 등반 코스 배치: 8개 기둥이 마당 안에 들어가고 다른 소품·석등·표석·궁도 시설과 0겹침, NPC 여유 ≥0.85+배회", () => {
  const s = shaolinSpec;
  assert.equal(s.climb, true, "소림 매화장 등반 코스 옵트인");
  assert.equal(s.plumPoles.length, 8);
  const cx = s.cx, cz = s.cz;
  // 마당(16×14) 안: |lx|+r ≤ 8, |lz|+r ≤ 7
  for (const p of s.plumPoles) {
    const lx = p.x - cx, lz = p.z - cz;
    assert.ok(Math.abs(lx) + p.r <= s.hw + 1e-9, `기둥 ${p.index + 1} x가 마당 밖 (${lx.toFixed(2)}+${p.r})`);
    assert.ok(Math.abs(lz) + p.r <= s.hd + 1e-9, `기둥 ${p.index + 1} z가 마당 밖 (${lz.toFixed(2)}+${p.r})`);
    assert.ok(Math.abs(lx) + p.r <= s.chw && Math.abs(lz) + p.r <= s.chd, "포장 안");
  }
  const poles = s.colliders.filter((c: any) => c.kind === "plum_pole");
  assert.equal(poles.length, 8);
  // 기둥끼리 0겹침
  for (let i = 0; i < poles.length; i++) for (let j = i + 1; j < poles.length; j++)
    assert.ok(!overlap(poles[i], poles[j]), `기둥 ${i + 1}×${j + 1} 겹침`);
  // 다른 모든 충돌체와 0겹침 + 여유 (작은 틈이라도 떨어져야 한다)
  for (const p of poles) for (const c of s.colliders) {
    if (c === p || c.kind === "plum_pole") continue;
    assert.ok(!overlap(p, c), `기둥 ${p.index + 1}가 ${c.kind}와 겹침`);
    const dx = Math.max(c.x - c.w / 2 - (p.x + p.w / 2), 0, p.x - p.w / 2 - (c.x + c.w / 2));
    const dz = Math.max(c.z - c.d / 2 - (p.z + p.d / 2), 0, p.z - p.d / 2 - (c.z + c.d / 2));
    assert.ok(Math.hypot(dx, dz) >= 0.10, `기둥 ${p.index + 1}가 ${c.kind}에 너무 붙음 (${Math.hypot(dx, dz).toFixed(2)}m)`);
  }
  // 궁도 시설은 그대로 (동쪽)
  assert.equal(s.colliders.filter((c: any) => c.kind === "target").length, 3, "과녁 3기");
  assert.equal(s.colliders.filter((c: any) => c.kind === "backstop").length, 1);
  assert.equal(s.colliders.filter((c: any) => c.kind === "shoot_rail").length, 1);
  assert.equal(s.colliders.filter((c: any) => c.kind === "quiver").length, 1);
  assert.equal(s.colliders.filter((c: any) => c.kind === "bow_table").length, 1);
  // 시발·도착 표석 2기 + 표지 + 석등 4 + 기원 깃발 2
  assert.equal(s.colliders.filter((c: any) => c.kind === "plum_marker").length, 2, "시발·도착 표석");
  assert.equal(s.colliders.filter((c: any) => c.kind === "sign").length, 1);
  assert.equal(s.colliders.filter((c: any) => c.kind === "lantern").length, 4);
  assert.equal(s.colliders.filter((c: any) => c.kind === "banner_pole").length, 2);
  // 도착 표석은 정상 기둥 바로 남쪽(축하 안내), 시발 표석은 기존 자리
  const fm = s.colliders.filter((c: any) => c.kind === "plum_marker").find((c: any) => c.which === "finish");
  assert.ok(Math.abs((fm.x - cx) - PLUM_CLIMB_FINISH_MARKER.lx) < 1e-9 && Math.abs((fm.z - cz) - PLUM_CLIMB_FINISH_MARKER.lz) < 1e-9);
  // 상호작용 지점 2곳 그대로
  assert.deepEqual(s.stations.map((t: any) => t.kind).sort(), ["archery_line", "plum_start"]);

  // 정상 승종: 발판 안(밟고 설 수 있음) + 발판 위에서 수평 반경 안에 들어온다
  const bell = s.summitBell;
  const summit = s.plumPoles[7];
  assert.ok(Math.abs(bell.x - summit.x) <= summit.r && Math.abs(bell.z - summit.z) <= summit.r,
    "승종 바로 아래를 발판으로 밟고 설 수 있다");
  assert.ok(Math.hypot(bell.x - summit.x, bell.z - summit.z) <= bell.hitRadius + 0.1,
    "정상 중앙에서 한 걸음이면 승종 반경 안");
  assert.equal(bell.hitRadius, PLUM_CLIMB_BELL.hitRadius);
  assert.equal(bell.deckY, summit.h, "승종 판정 높이 = 정상 발판 윗면");
  assert.ok(bell.y > summit.h + 0.8 && bell.y < summit.h + 1.8, "승종은 발판 위 적당히 매달려 있다");
  assert.ok(!s.colliders.some((c: any) => c.kind === "summit_bell"), "승종은 충돌체가 아니다 — 착지를 막지 않는다");

  // NPC 여유: 마당 안 모든 생활 NPC(사범 등)가 어떤 부품에서도 0.85+배회반경 이상
  const ownNpcs = layoutOf("shaolin").npcs.filter((n: any) => n.courtyardRole);
  assert.ok(ownNpcs.length >= 3);
  for (const n of ownNpcs) {
    for (const c of s.colliders) {
      const dx = Math.max(c.x - c.w / 2 - n.x, 0, n.x - (c.x + c.w / 2));
      const dz = Math.max(c.z - c.d / 2 - n.z, 0, n.z - (c.z + c.d / 2));
      const d = Math.hypot(dx, dz);
      assert.ok(d >= 0.85, `${n.id}가 ${c.kind}와 ${d.toFixed(2)}m (≥0.85)`);
      assert.ok(d - (n.wanderRadius || 0) >= 0.84, `${n.id} 여유 ${(d - (n.wanderRadius || 0)).toFixed(2)} (≥0.84)`);
    }
  }
  // 낙하 안전 반경: 마당 8기둥의 모든 발판 모서리가 안에 든다
  for (const p of s.plumPoles) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      assert.ok(Math.hypot(p.x + sx * p.r - cx, p.z + sz * p.r - cz) <= PLUM_CLIMB_SAFE_RADIUS, "안전 반경");
  }
});

// ── 3. 실제 충돌 판정으로 8기둥 연속 도약 ───────────────────────────
function leapTo(col: any, from: any, target: any, maxTicks = 240) {
  const { platforms, colliders, ramps } = col;
  const pos = { x: from.x, y: from.y, z: from.z, vy: PLUM_JUMP.leapVel };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  const DT = 1 / 30, SPEED = PLUM_JUMP.moveSpeed, GRAVITY = PLUM_JUMP.gravity;
  for (let t = 0; t < maxTicks; t++) {
    const dx = target.x - pos.x, dz = target.z - pos.z, dist = Math.hypot(dx, dz);
    const sp = dist > 0.02 ? Math.min(SPEED * DT, dist) : 0;
    const mx = dist > 0.02 ? dx / dist * sp : 0, mz = dist > 0.02 ? dz / dist * sp : 0;
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, mx, mz, pos.vy > 0);
    const fx = pos.x, fz = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, PLUM_JUMP.playerRadius, pos.y, fx, fz);
    const prevY = pos.y;
    pos.vy -= GRAVITY * DT; pos.y += pos.vy * DT;
    const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
    if (pos.vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2)
      return { landed: true, x: pos.x, y: g2, z: pos.z, ticks: t };
    if (pos.y < 0) return { landed: false, x: pos.x, y: 0, z: pos.z, ticks: t };
  }
  return { landed: false, x: pos.x, y: pos.y, z: pos.z, ticks: maxTicks };
}

test("소림 매화장 실제 도약 시뮬레이션: 시발점 지면에서 8기둥을 차례로 밟아 정상 4.45m에 내려앉는다", () => {
  const s = shaolinSpec;
  const col = courtyardCollision(s);
  // 시발점(-5.8, 4.7) 지면에서 1번 기둥으로 — 걸어서는 올라가지 못한다
  let cur = { x: s.cx - 5.8, y: 0, z: s.cz + 4.7 };
  const first = s.plumPoles[0];
  for (let i = 0; i < s.plumPoles.length; i++) {
    const p = s.plumPoles[i];
    const r = leapTo(col, cur, p);
    assert.ok(r.landed, `${i + 1}번 기둥(${p.h.toFixed(2)}m)에 내려앉음`);
    assert.ok(Math.abs(r.y - p.h) < 0.02, `${i + 1}번 높이 ${r.y.toFixed(2)} ≈ ${p.h.toFixed(2)}`);
    assert.ok(Math.hypot(r.x - p.x, r.z - p.z) < 0.2, `${i + 1}번 발판 위에 섬`);
    cur = { x: r.x, y: r.y, z: r.z };
  }
  assert.ok(Math.abs(cur.y - 4.45) < 0.02, "정상 발판 4.45m");
  // 정상 중앙은 승종 반경 밖이지만, 발판 동쪽 림(승종 바로 아래)으로 반걸음이면 반경 안
  const dBell = Math.hypot(cur.x - s.summitBell.x, cur.z - s.summitBell.z);
  assert.ok(dBell > s.summitBell.hitRadius && dBell < s.summitBell.hitRadius + 0.15, `정상 중앙↔승종 ${dBell.toFixed(2)}m — 한 걸음이면 터치`);
  const stepX = cur.x + Math.sign(s.summitBell.x - cur.x) * 0.3;
  assert.ok(Math.hypot(stepX - s.summitBell.x, cur.z - s.summitBell.z) <= s.summitBell.hitRadius, "한 걸음으로 승종 반경 안");
  assert.ok(Math.abs(stepX - cur.x) <= s.plumPoles[7].r, "그 자리도 정상 발판 안");
  assert.ok(first.h === 0.50);
});

// ── 4. 상태 기계 ────────────────────────────────────────────────────
const course = climbCourseWorld({ cx: 134, cz: -23, by: 0 });
const W = course.poles;
const bellW = course.bell;
const frameOn = (i: number, extra: any = {}) => ({
  dtMs: 0, grounded: true, downed: false, inZone: true, onFloor: false,
  x: W[i].x, y: W[i].h, z: W[i].z, poles: W, bell: bellW, ...extra,
});
const floorFrame = (extra: any = {}) => ({
  dtMs: 0, grounded: true, downed: false, inZone: true, onFloor: true,
  x: 134, y: 0, z: -23, poles: W, bell: bellW, ...extra,
});
const airFrame = (x: number, y: number, z: number, extra: any = {}) => ({
  dtMs: 0, grounded: false, downed: false, inZone: true, onFloor: false,
  x, y, z, poles: W, bell: bellW, ...extra,
});

test("등반 상태 기계: 1번 기둥 착지로 자유 등반 시작 · 타이머 누적 · 순차/건너뛰기 착지 · 뒤로 가기 무벌점", () => {
  // 비활성 상태에서 공중이거나 다른 기둥에 내려앉으면 시작하지 않는다
  let r = stepClimbRun(idleClimbState(), frameOn(1));
  assert.equal(r.run.active, false, "2번 기둥 착지만으로는 시작 안 함");
  assert.equal(r.events.length, 0);

  // 1번 기둥 착지 → 자유 등반 시작, 타이머 0
  r = stepClimbRun(idleClimbState(), frameOn(0));
  assert.equal(r.run.active, true, "1번 기둥 착지 = 자유 등반 시작");
  assert.equal(r.run.via, "free");
  assert.equal(r.run.reached, 0);
  assert.equal(r.run.elapsedMs, 0);
  assert.deepEqual(r.events.map((e: any) => e.type), ["started", "landed", "progress"]);

  // 같은 자리에서 0.5초 → 타이머 누적
  let st = r.run;
  r = stepClimbRun(st, frameOn(0, { dtMs: 500 }));
  assert.equal(r.run.elapsedMs, 500);
  assert.equal(r.run.reached, 0);

  // 2번 기둥(1.00m) 착지 → 진행
  st = r.run;
  r = stepClimbRun(st, frameOn(1, { dtMs: 300 }));
  assert.equal(r.run.elapsedMs, 800);
  assert.equal(r.run.current, 1);
  assert.equal(r.run.reached, 1);
  assert.ok(r.events.some((e: any) => e.type === "progress" && e.index === 1));

  // 공중에 떠 있는 동안에는 착지 판정 없음 · 타이머는 계속 흐른다
  st = r.run;
  r = stepClimbRun(st, airFrame(W[1].x + 0.5, W[1].h + 1.0, W[1].z - 0.5, { dtMs: 200 }));
  assert.equal(r.run.elapsedMs, 1000);
  assert.equal(r.run.current, -1);
  assert.equal(r.run.reached, 1, "공중에서도 최고 기록 유지");

  // 1번 기둥으로 뒤로 내려가도 벌점·초기화 없음
  st = r.run;
  r = stepClimbRun(st, frameOn(0, { dtMs: 100 }));
  assert.equal(r.run.active, true);
  assert.equal(r.run.reached, 1, "뒤로 가도 reached 유지");
  assert.equal(r.run.current, 0);
  assert.equal(r.run.elapsedMs, 1100, "타이머 계속");
  assert.ok(!r.events.some((e: any) => e.type === "fell"));

  // 실력껏 건너뛰기: 1번에서 3번(인덱스 2)으로 바로 내려앉기 → reached 2
  st = r.run;
  r = stepClimbRun(st, frameOn(2, { dtMs: 50 }));
  assert.equal(r.run.reached, 2, "건너뛰기 허용");
  assert.ok(r.events.some((e: any) => e.type === "progress" && e.index === 2));
});

test("등반 상태 기계: 바닥 낙하 리셋(체력 피해·쓰러짐 없음) · 지점 시작 · 코스 이탈/쓰러짐 취소", () => {
  // 지점 상호작용 시작: reached -1, 바닥에 서 있어도 리셋되지 않고 타이머만 흐른다
  let st = startClimbRun(idleClimbState(), "station");
  assert.equal(st.active, true); assert.equal(st.reached, -1); assert.equal(st.via, "station");
  let r = stepClimbRun(st, floorFrame({ dtMs: 400 }));
  assert.equal(r.run.active, true, "아직 1번 기둥 전이라 바닥 낙하 아님");
  assert.equal(r.run.elapsedMs, 400);
  assert.ok(!r.events.some((e: any) => e.type === "fell"));
  // 1번 기둥 착지 → 진행 (타이머는 지점 시작부터 이어짐)
  st = r.run;
  r = stepClimbRun(st, frameOn(0, { dtMs: 100 }));
  assert.equal(r.run.reached, 0);
  assert.equal(r.run.elapsedMs, 500, "지점 시작 타이머 이어짐");

  // 2번 기둥까지 오른 뒤 바닥에 떨어지면 즉시 초기화 + fell 이벤트 (체력 개념 없음)
  st = r.run;
  r = stepClimbRun(st, frameOn(1, { dtMs: 100 }));
  st = r.run;
  assert.equal(st.reached, 1);
  r = stepClimbRun(st, floorFrame({ dtMs: 33 }));
  assert.equal(r.run.active, false, "바닥 낙하 → 런 초기화");
  assert.equal(r.run.reached, -1);
  assert.equal(r.run.elapsedMs, 0);
  assert.deepEqual(r.events.map((e: any) => e.type), ["fell"]);
  assert.equal(r.events[0].reached, 1);
  assert.equal("hp" in r.run, false, "체력 피해 없음 (HP 필드 자체가 없다)");

  // 낙하 뒤 1번 기둥에 다시 내려앉으면 즉시 새 도전 시작 (무료 재도전)
  r = stepClimbRun(r.run, frameOn(0));
  assert.equal(r.run.active, true);
  assert.equal(r.run.via, "free");
  assert.equal(r.run.elapsedMs, 0);

  // 코스 밖으로 이탈하면 조용히 취소
  r = stepClimbRun(r.run, floorFrame({ inZone: false }));
  assert.equal(r.run.active, false);
  assert.deepEqual(r.events.map((e: any) => e.type), ["cancelled"]);

  // 쓰러지면 취소
  r = stepClimbRun(startClimbRun(idleClimbState(), "station"), floorFrame({ downed: true }));
  assert.equal(r.run.active, false);
  assert.deepEqual(r.events.map((e: any) => e.type), ["cancelled"]);

  // 지면 낙하 안전 경계: 마당 밖 먼 곳의 바닥은 코스 낙하가 아니다 (inZone 은 호출자 판정)
  assert.equal(course.safeRadius, PLUM_CLIMB_SAFE_RADIUS);
});

test("등반 상태 기계: 정상 승종 터치 완주(타이머 정지·실제 ms) · 정상 중앙은 아직 완주 아님 · 재도전 가능", () => {
  let st = startClimbRun(idleClimbState(), "station");
  // 1..7번 기둥 차례로
  st = stepClimbRun(st, frameOn(0, { dtMs: 100 })).run;
  for (let i = 1; i <= 6; i++) {
    const r = stepClimbRun(st, frameOn(i, { dtMs: 100 }));
    st = r.run;
    assert.equal(st.reached, i);
  }
  assert.equal(st.reached, 6);
  // 7번 → 정상(8번) 중앙에 착지: summit 이벤트. 승종까지 0.86m > hitRadius 0.80 → 아직 완주 아님
  let r = stepClimbRun(st, frameOn(7, { dtMs: 100 }));
  st = r.run;
  assert.equal(st.active, true, "정상 중앙 착지는 아직 완주 전");
  assert.equal(st.reached, 7);
  assert.ok(r.events.some((e: any) => e.type === "summit"));
  assert.ok(!r.events.some((e: any) => e.type === "finished"));
  assert.ok(Math.hypot(W[7].x - bellW.x, W[7].z - bellW.z) > bellW.hitRadius, "정상 중앙은 승종 반경 밖");

  // 승종 쪽으로 한 걸음 (발판 안 · 반경 0.80 안) → 완주: 타이머 값 그대로 ms, 런 종료
  const touch = { dtMs: 250, x: bellW.x - 0.15, y: W[7].h, z: bellW.z };
  r = stepClimbRun(st, frameOn(7, touch));
  const fin = r.events.find((e: any) => e.type === "finished");
  assert.ok(fin, "승종 터치 = 완주");
  assert.equal(r.run.active, false, "완주 후 런 종료 (HUD 숨김)");
  assert.equal(fin.ms, Math.round(st.elapsedMs + 250), "실제 누적 타이머 ms 그대로");
  assert.ok(fin.ms < PLUM_RUN_TIME.minMs, "가짜 해시(11.8~20.4초)가 아니라 실제 짧은 기록도 그대로");
  // 완주 뒤에는 같은 자리에 서 있어도 다시 완주/시작되지 않는다
  r = stepClimbRun(r.run, frameOn(7, touch));
  assert.equal(r.events.length, 0);
  assert.equal(r.run.active, false);

  // 재도전: 다시 1번 기둥에 내려앉으면 새 런 (타이머 0부터)
  r = stepClimbRun(r.run, frameOn(0));
  assert.equal(r.run.active, true);
  assert.equal(r.run.elapsedMs, 0);

  // 최고 기록 추격: 완주를 반복할 수 있다 (상태 기계에 상한 없음)
  let st2 = startClimbRun(idleClimbState(), "station");
  for (let rep = 0; rep < 6; rep++) {
    st2 = stepClimbRun(st2, frameOn(0, { dtMs: 50 })).run;
    for (let i = 1; i < 8; i++) st2 = stepClimbRun(st2, frameOn(i, { dtMs: 50 })).run;
    const out = stepClimbRun(st2, frameOn(7, { dtMs: 50, x: bellW.x, z: bellW.z }));
    assert.ok(out.events.some((e: any) => e.type === "finished"), `재도전 ${rep + 1}회 완주`);
    st2 = out.run;
  }
});

test("등반 시각 표식: 다음 목표 기둥(금빛)과 밟은 기둥(옥빛) 상태가 진행에 따라 바뀐다", () => {
  assert.equal(climbTargetIndex(idleClimbState()), 0, "쉬는 중엔 1번 기둥이 목표");
  assert.equal(climbPoleVisualState(idleClimbState(), 0), "next");
  assert.equal(climbPoleVisualState(idleClimbState(), 3), "idle");
  const st = { active: true, elapsedMs: 0, current: 3, reached: 3, via: "free" };
  assert.equal(climbTargetIndex(st), 4);
  assert.equal(climbPoleVisualState(st, 0), "done");
  assert.equal(climbPoleVisualState(st, 3), "done");
  assert.equal(climbPoleVisualState(st, 4), "next");
  assert.equal(climbPoleVisualState(st, 5), "idle");
  const top = { active: true, elapsedMs: 0, current: 7, reached: 7, via: "free" };
  assert.equal(climbTargetIndex(top), 7, "정상에 있으면 목표는 정상(승종) 그대로");
  assert.equal(climbPoleVisualState(top, 6), "done");
  assert.equal(climbPoleVisualState(top, 7), "next");
});

// ── 5. 완주 기록 규칙 (실제 시간 · 보상 상한 · 재도전) ─────────────────
test("매화장 등반 완주 기록: 실제 잰 ms 그대로 최고 기록(가짜 PLUM_RUN_TIME 금지) · 하루 4회 보상 상한 뒤에도 기록 갱신", () => {
  const day = 3 * 1440 + 600;
  let st: any = emptyCourtyardState();

  // 가짜 해시 범위 밖의 실제 기록도 그대로 저장된다
  const fast = plumClimbFinishPlan(st, "shaolin", day, 100, 9876);
  assert.equal(fast.ms, 9876, "11.8초 미만 실제 기록 그대로");
  assert.equal(fast.newBest, true); assert.equal(fast.best, 9876);
  assert.equal(fast.reward, true, "오늘 첫 완주 · 내공 충분 → 보상");
  assert.deepEqual(fast.cost, PLUM_RUN_COST);
  assert.equal(fast.xp, PLUM_RUN_XP.full, "첫 2회 통찰 +4");
  st = recordPlumClimbFinish(st, "shaolin", day, fast);
  assert.equal(st.plum.shaolin.best, 9876);
  assert.equal(st.plum.shaolin.count, 1);

  const slow = plumClimbFinishPlan(st, "shaolin", day, 100, 23456);
  assert.equal(slow.ms, 23456, "20.4초 초과 실제 기록 그대로");
  assert.equal(slow.newBest, false);
  assert.equal(slow.best, 9876, "최고 기록은 더 빠른 쪽");
  assert.equal(slow.xp, PLUM_RUN_XP.full, "2회차까지 +4");
  st = recordPlumClimbFinish(st, "shaolin", day, slow);
  assert.equal(st.plum.shaolin.count, 2);
  assert.equal(st.plum.shaolin.best, 9876);

  // 3회차: +2
  const third = plumClimbFinishPlan(st, "shaolin", day, 100, 8765);
  assert.equal(third.xp, PLUM_RUN_XP.late, "3회차 +2");
  assert.equal(third.newBest, true);
  st = recordPlumClimbFinish(st, "shaolin", day, third);
  assert.equal(st.plum.shaolin.best, 8765);
  assert.equal(st.plum.shaolin.count, 3);

  // 4회차: 마지막 보상
  const fourth = plumClimbFinishPlan(st, "shaolin", day, 100, 9000);
  assert.equal(fourth.reward, true); assert.equal(fourth.xp, PLUM_RUN_XP.late);
  st = recordPlumClimbFinish(st, "shaolin", day, fourth);
  assert.equal(st.plum.shaolin.count, PLUM_RUN_CAP);

  // 상한 뒤에도 등반·기록 경신은 계속 — 보상만 없다
  const fifth = plumClimbFinishPlan(st, "shaolin", day, 100, 6123);
  assert.equal(fifth.reward, false, "하루 4회 상한 뒤에는 통찰 보상 없음");
  assert.equal(fifth.reason, "daily_cap");
  assert.equal(fifth.xp, 0); assert.equal(fifth.cost, null);
  assert.equal(fifth.ms, 6123, "실제 기록은 그대로 측정");
  assert.equal(fifth.newBest, true, "상한 뒤에도 최고 기록 경신 가능");
  assert.equal(fifth.best, 6123);
  st = recordPlumClimbFinish(st, "shaolin", day, fifth);
  assert.equal(st.plum.shaolin.best, 6123, "상한 뒤에도 최고 기록 저장");
  assert.equal(st.plum.shaolin.count, PLUM_RUN_CAP, "횟수는 상한에서 더 늘지 않는다");
  // 다음 날: 다시 보상 가능 + 최고 기록 유지
  const nextDay = day + 1440;
  const morning = plumClimbFinishPlan(st, "shaolin", nextDay, 100, 7500);
  assert.equal(morning.reward, true, "다음 날 다시 보상");
  assert.equal(morning.newBest, false);
  assert.equal(morning.best, 6123, "최고 기록 유지");
  st = recordPlumClimbFinish(st, "shaolin", nextDay, morning);
  assert.equal(st.plum.shaolin.count, 1, "새 날 1회차");
  assert.equal(st.plum.shaolin.best, 6123);

  // 내공 부족: 보상 없이 기록만
  const tired = plumClimbFinishPlan(st, "shaolin", nextDay, 9, 5000);
  assert.equal(tired.reward, false);
  assert.equal(tired.reason, "energy");
  assert.equal(tired.xp, 0);
  assert.equal(tired.newBest, true);
  const beforeCount = st.plum.shaolin.count;
  st = recordPlumClimbFinish(st, "shaolin", nextDay, tired);
  assert.equal(st.plum.shaolin.best, 5000, "내공 부족해도 기록은 저장");
  assert.equal(st.plum.shaolin.count, beforeCount, "보상 없는 완주는 횟수를 늘리지 않는다");

  // 원본 불변 · NaN/음수 안전
  const before = JSON.stringify(st);
  recordPlumClimbFinish(st, "shaolin", nextDay, { reward: false, ms: 4000 });
  assert.equal(JSON.stringify(st), before, "기록 함수는 원본을 바꾸지 않는다");
  for (const weird of [NaN, -5, 0, "x", null, undefined]) {
    const p = plumClimbFinishPlan(emptyCourtyardState(), "shaolin", day, 100, weird as any);
    assert.ok(Number.isFinite(p.ms) && p.ms >= 1, `이상한 ms ${String(weird)} → ${p.ms}`);
    assert.ok(Number.isFinite(p.best) && p.best >= 1);
    const rec = recordPlumClimbFinish(emptyCourtyardState(), "shaolin", day, p);
    assert.ok(Number.isFinite(rec.plum.shaolin.best) && rec.plum.shaolin.best >= 1);
    assert.deepEqual(sanitizeCourtyardState(rec), rec, "정리 후에도 그대로");
  }
  // 다른 거점(항주)의 기존 해시 완주 기록 규칙은 그대로 남아 있다
  const hzOut = plumRunOutcome(emptyCourtyardState(), "hangzhou", day);
  assert.ok(hzOut.ms >= PLUM_RUN_TIME.minMs && hzOut.ms <= PLUM_RUN_TIME.minMs + PLUM_RUN_TIME.spanMs);
  const hzRec = recordPlumRun(emptyCourtyardState(), "hangzhou", day, hzOut);
  assert.equal(hzRec.plum.hangzhou.best, hzOut.ms);
  assert.equal(plumRunPlan(hzRec, "hangzhou", day, 100).ok, true);
  assert.equal(plumRunBest(hzRec, "hangzhou"), hzOut.ms);
});

// ── 6. 소림 ONLY 옵트인 — 다른 거점·소스 계약 ─────────────────────────
test("소림 ONLY 옵트인: 매화장이 있는 10개 거점 중 소림만 등반 코스이고 나머지는 기존 낮은 발판 그대로", () => {
  const hubsWithPlum = data.layouts.filter((l: any) => l.elements.some((e: any) => e.kind === "courtyard" && e.kit === "plum_archery"));
  assert.equal(hubsWithPlum.length, 10, "매화장 10개 거점");
  assert.deepEqual(hubsWithPlum.map((l: any) => l.id).filter(isPlumClimbHub), ["shaolin"], "등반 코스는 소림만");
  for (const lay of hubsWithPlum) {
    const el = lay.elements.find((e: any) => e.kind === "courtyard" && e.kit === "plum_archery");
    const s = courtyardSpec(el);
    if (lay.id === "shaolin") {
      assert.equal(el.climb, true);
      assert.equal(s.climb, true);
      assert.equal(s.plumPoles[7].h, 4.45);
    } else {
      assert.notEqual(el.climb, true, `${lay.id}는 climb 옵트인 없음`);
      assert.equal(s.climb, false, `${lay.id} 기존 매화장 유지`);
      assert.equal(s.summitBell, null);
      assert.deepEqual(s.plumPoles.map((p: any) => p.h), PLUM_POLES.map((p) => p.h), `${lay.id} 기존 높이`);
      assert.equal(s.plumPoles[0].r, PLUM_POLE_R, "기존 반경 0.6m");
    }
  }

  // 소스 계약: 소림 메뉴는 가짜 완주(doPlumRun→plumRunOutcome)를 쓰지 않고 실제 등반으로 연결된다
  const pilot = readFileSync(new URL("../src/game/courtyard-pilot.js", import.meta.url), "utf8");
  assert.match(pilot, /if \(isPlumClimbHub\(hubId\)\) return startPlumClimbAtStation\(\)/, "doPlumRun: 소림은 실제 등반으로 우회");
  assert.match(pilot, /export function updatePlumClimb\(dt\)/, "sim 틱 등반 진행");
  assert.match(pilot, /export function updatePlumClimbHud\(/, "HUD 필 갱신");
  assert.match(pilot, /plumClimbLandingSafe/, "낙하 피해 면제 판정");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["climbPill", "climbPillText", "climbPillBest", "climbCancelBtn"]) {
    assert.ok(html.includes(`id="${id}"`), `HUD 필 요소 #${id}`);
  }
  assert.match(html, /body\.climb-active #compass \{ display:none; \}/, "등반 중에는 나침반을 숨겨 HUD 필이 가리지 않는다");
  assert.match(pilot, /classList\.toggle\("climb-active", on\)/, "등반 활성 시 body.climb-active");
  assert.match(pilot, /pill\.style\.display = "flex"/, "HUD 필은 display:flex 로 보여준다 (기본 none)");
  const kits = readFileSync(new URL("../src/game/courtyard-kits.js", import.meta.url), "utf8");
  assert.match(kits, /export function updatePlumClimbVisuals/, "3D 진행 하이라이트 갱신");
  assert.match(kits, /chimeT/, "완주 금빛 충격 링");
  const sim = readFileSync(new URL("../src/game/sim.js", import.meta.url), "utf8");
  assert.match(sim, /updatePlumClimb\(dt\)/, "sim.step에서 등반 갱신 호출");
  assert.match(sim, /plumClimbLandingSafe\(p\.pos\.x, p\.pos\.z\)/, "코스 안 낙하 피해 면제");
  // 보호 파일은 로직 무변경 (문자열 ?v= 캐시 버스터만 바뀔 수 있음) — 존재 확인만
  for (const f of ["characters.js", "hero-player.js", "rig.js"]) {
    assert.ok(readFileSync(new URL(`../src/game/${f}`, import.meta.url), "utf8").length > 100);
  }
});
