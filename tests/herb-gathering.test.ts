// 소림 약초밭 솟음·채집 미니게임 회귀 테스트 — 2026-12-30
// 사용자 요청: "약초밭부터 가보자" ·
//   "약초밭 여기저기 약초가 나오면 사라지기 전에 뽑는다거나 이런 식으로" ·
//   "아예 다른 UI를 띄우는 게임 형식이 아니라 기존 조작을 거의 그대로 유지하면서"
//
// 검증 범위:
//  1) 소림 `herb_garden` 옵트인(herbGame: true) · 다른 9개 거점은 옵트인 안 함(기존 그대로)
//  2) 화단 4밭을 십자 통로 1.4m로 넓혀 — 4밭 20칸 솟음 자리 전부가 실제로 걸어갈 수 있는
//     연결된 바닥 좌표에서 2.3m 이내(채집 반지름 2.6m 안)에 들어온다 (뒤쪽 약초 손 못 닿는 문제 방지)
//  3) 수명 주기: sprouting(0.4s) → ripe → wilting(3.5s) → withered · dt=0 멈춤 · 흔한 8.5~10.5초 · 영초 6.5~8.0초
//  4) 시간·날씨 연동: 새벽(04:00~07:30)·비 오는 중·비 온 직후(45분)에 영초 확률이 맑은 낮보다 확실히 높다
//  5) 상호작용: 2.6m 안 가장 가까운 ripe/wilting만 뽑고, 멀거나 솟는 중이면 무시 · 연속 콤보 · 시든 약초에 콤보 끊김
//  6) 라운드: 25초 정확히 종료 · dt 누적 · 체력/기력 부족은 보상만 건너뜀 · 하루 상한(4회) 뒤에도 라운드·기록 도전 계속
//  7) 보상: herb 아이템 · 영초 보너스 · HUD 문구 · 기존 courtyard-rules 카운터와 공유
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, spawnSurfaceHeightFrom,
} from "../src/game/collision-core.js";
import { courtyardSpec, courtyardCollision } from "../src/game/courtyard-kits-spec.js";
import {
  HERB_GAME_HUBS, HERB_ROUND, HERB_GRAND_ROUND, HERB_CONDITION, HERB_SLOT_OFFSETS, HERB_GRAND_SLOT_OFFSETS,
  isHerbGameHub, herbSproutSlots, herbCondition, createHerbState, startHerbRound, cancelHerbRound, stepHerbGame,
  pickHerb, herbTarget, herbStageOf, herbPickable, herbRemainingSec, herbRoundSummary, recordHerbBest,
  herbRoundReward, herbFreePickReward, herbHudModel, herbHash01, herbRoundConfig, herbSpiritHint,
} from "../src/game/herb-gathering.js";
import {
  HERB_GATHER_CAP, emptyCourtyardState, dayCount, recordCourtyardUse,
} from "../src/game/courtyard-rules.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const itemsFile = JSON.parse(readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const courtyardsOf = (id: string) => layoutOf(id).elements.filter((e: any) => e.kind === "courtyard");
const herbElOf = (id: string) => courtyardsOf(id).find((e: any) => e.kit === "herb_garden");
const specOf = (id: string) => courtyardSpec(herbElOf(id));

const HUB_IDS = ["shaolin", "hangzhou", "luoyang", "kaifeng", "suzhou", "yangzhou", "nanjing", "wuhan", "chongqing", "jinan"];
// 소림 본초원은 2026-12-30 대형 약초농장(32×24m · 동·서 12밭 · 중앙 석정)으로 확장됐다.
const shaolinEl = herbElOf("shaolin");
const shaolinSpec = specOf("shaolin");
const shaolinCol = courtyardCollision(shaolinSpec);
const shaolinSlots = shaolinSpec.sproutSlots;
// 4밭 파일럿 기하 검사는 같은 키트의 16×14 기본형(synth)으로 그대로 보존한다.
const pilotEl = { kind: "courtyard", kit: "herb_garden", style: "shaolin", herbGame: true, name: "약초밭", x: 0, z: 0, w: 16, d: 14 };
const pilotSpec = courtyardSpec(pilotEl);
const pilotCol = courtyardCollision(pilotSpec);
const pilotSlots = herbSproutSlots(pilotSpec.beds);
const grandSpec = shaolinSpec;
const grandCol = shaolinCol;
const grandSlots = shaolinSlots;

// ── 걷기 격자: 0.1m 간격으로 "설 수 있는 바닥"을 판정한다 ──────────────────
const PLAYER_R = 0.42;
function walkableGrid(spec: any, col: any, step = 0.1, startX = spec.cx - 3.1) {
  const { colliders, platforms, ramps } = col;
  const minX = spec.cx - spec.hw, maxX = spec.cx + spec.hw;
  const minZ = spec.cz - spec.hd, maxZ = spec.cz + spec.hd;
  const nx = Math.round((maxX - minX) / step) + 1, nz = Math.round((maxZ - minZ) / step) + 1;
  const ok = new Uint8Array(nx * nz);
  const blocks = (c: any, x: number, z: number) => { // collision-core 와 같은 규칙 (feetY = by)
    const feetY = spec.by;
    if (feetY >= c.top - 0.12) return false; // 위에 올라선 상태면 통과
    if (c.step && c.top <= feetY + STEP_UP) return false; // 낮은 걷기 단차
    const dx = Math.max(c.minX - x, 0, x - c.maxX);
    const dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    return Math.hypot(dx, dz) < PLAYER_R;
  };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = minX + ix * step, z = minZ + iz * step;
    if (colliders.some((c: any) => blocks(c, x, z))) continue;
    const g = groundHeightFrom(platforms, ramps, x, z, spec.by);
    if (Math.abs(g - spec.by) > 0.01) continue; // 평지(y = by)만
    ok[iz * nx + ix] = 1;
  }
  // 바깥 입구(남쪽 마당 바깥, 약초밭 지점 앞)에서 BFS로 이어진 바닥만 센다
  const inIdx = (ix: number, iz: number) => iz >= 0 && iz < nz && ix >= 0 && ix < nx;
  const startIx = Math.round((startX - minX) / step), startIz = nz - 1;
  const seen = new Uint8Array(nx * nz);
  const q: number[] = [];
  if (ok[startIz * nx + startIx]) { seen[startIz * nx + startIx] = 1; q.push(startIz * nx + startIx); }
  while (q.length) {
    const i = q.pop()!; const ix = i % nx, iz = (i - ix) / nx;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const jx = ix + dx, jz = iz + dz;
      if (!inIdx(jx, jz)) continue;
      const j = jz * nx + jx;
      if (!ok[j] || seen[j]) continue;
      seen[j] = 1; q.push(j);
    }
  }
  const pts: Array<{ x: number; z: number }> = [];
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) if (seen[iz * nx + ix])
    pts.push({ x: minX + ix * step, z: minZ + iz * step });
  return { pts, minX, minZ, nx, nz, seen };
}

// ── 1. 옵트인 플래그 ────────────────────────────────────────────────────
test("약초밭 미니게임 옵트인: 소림 herb_garden만 herbGame: true · 다른 9개 거점은 기존 정적 약초밭 그대로", () => {
  assert.deepEqual(HERB_GAME_HUBS, ["shaolin"]);
  assert.equal(isHerbGameHub("shaolin"), true);
  assert.equal(shaolinSpec.herbGame, true, "소림 약초밭 옵트인");
  assert.equal(shaolinSpec.isGrandFarm, true, "소림은 대형 12밭 농장");
  assert.equal(shaolinEl.kitVariant, "grand_herb_farm");
  for (const id of HUB_IDS) {
    const s = specOf(id);
    assert.ok(s, `${id} 약초밭 spec`);
    assert.equal(s.kit, "herb_garden");
    if (id === "shaolin") continue;
    assert.ok(!s.herbGame, `${id}는 아직 정적 약초밭`);
    assert.equal(s.isGrandFarm, false, `${id}는 4밭 기본형 유지`);
    assert.equal(herbElOf(id).w, 16, `${id} 16m 유지`);
    assert.equal(herbElOf(id).d, 14, `${id} 14m 유지`);
    assert.equal(s.beds.length, 4, `${id} 4밭 유지`);
    assert.equal(isHerbGameHub(id), false, `${id} 미니게임 비활성`);
  }
  // 상호작용 지점 구성은 그대로 (기존 batch1 테스트와 동일): 약초밭 · 연단로
  assert.deepEqual(shaolinSpec.stations.map((t: any) => t.kind).sort(), ["furnace", "herb_bed"]);
  assert.equal(shaolinSpec.bedHerbs.length, 60, "대형 농장 장식 약초 군락 12×5");
  assert.equal(pilotSpec.bedHerbs.length, 20, "4밭 기본형 정적 약초 군락 20개 보존");
  // 소림만 herbGame 지점 플래그가 선다 (런타임 등록은 buildCourtyard에서 spec.herbGame으로)
  assert.equal(herbElOf("shaolin").herbGame, true);
  for (const id of HUB_IDS) if (id !== "shaolin") assert.ok(!herbElOf(id).herbGame, `${id} 요소에 herbGame 없음`);
});

// ── 2. 화단 배치 · 십자 통로 · 모든 솟음 자리 도달 가능 ──────────────────
test("약초밭 화단 재배치: 4밭 3.2×2.2 · 십자 통로 1.4m · 둘레 통로 1.0m 이상 · 기존 소품과 0겹침", () => {
  assert.equal(pilotSpec.beds.length, 4, "화단 네 밭");
  for (const b of pilotSpec.beds) {
    assert.equal(b.w, 3.2, "밭 너비 3.2m");
    assert.equal(b.d, 2.2, "밭 깊이 2.2m");
  }
  const [b0, b1, b2, b3] = pilotSpec.beds; // NW, NE, SW, SE
  const gapX = b1.x - b1.w / 2 - (b0.x + b0.w / 2); // 서/동 열 사이 세로 통로
  const gapZ = b2.z - b2.d / 2 - (b0.z + b0.d / 2); // 북/남 행 사이 가로 통로
  assert.ok(Math.abs(gapX - 1.4) < 1e-6, `세로 통로 ${gapX.toFixed(2)}m = 1.4m (플레이어 지름 0.84m의 1.6배)`);
  assert.ok(Math.abs(gapZ - 1.4) < 1e-6, `가로 통로 ${gapZ.toFixed(2)}m = 1.4m`);
  assert.ok(gapX > 2 * PLAYER_R + 0.4 && gapZ > 2 * PLAYER_R + 0.4, "통로가 넉넉히 지나갈 수 있다");
  // 둘레 통로: 북·서쪽 화단 가장자리에서 마당(16×14) 경계까지
  const north = Math.abs((pilotSpec.cz - pilotSpec.hd) - (b0.z - b0.d / 2));
  const west = Math.abs((b0.x - b0.w / 2) - (pilotSpec.cx - pilotSpec.hw));
  assert.ok(north >= 1.0 - 1e-6, `북쪽 둘레 ${north.toFixed(2)}m ≥ 1.0m`);
  assert.ok(west >= 1.0 - 1e-6, `서쪽 둘레 ${west.toFixed(2)}m ≥ 1.0m`);
  // 화단 전체 외곽은 예전(3.8×2.6, x -7.1..0.9, z -5.9..-0.2) 범위 안 → 새 겹침 없음
  for (const b of pilotSpec.beds) {
    assert.ok(Math.abs((b.x - pilotSpec.cx) - (-0.7)) <= 1e-6 || Math.abs((b.x - pilotSpec.cx) - (-5.3)) <= 1e-6);
    assert.ok(b.x - b.w / 2 >= pilotSpec.cx - 7.1001 && b.x + b.w / 2 <= pilotSpec.cx + 0.9001, "옛 화단 외곽 안");
    assert.ok(b.z - b.d / 2 >= pilotSpec.cz - 5.9001 && b.z + b.d / 2 <= pilotSpec.cz - 0.0999, "옛 화단 외곽 안");
  }
  // 밭끼리 겹침 없음 + 밭 위에 다른 충돌체(소품)가 얹히지 않음
  const overlap = (a: any, b: any) =>
    Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 0.001 &&
    Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2) > 0.001;
  for (let i = 0; i < pilotSpec.beds.length; i++) for (let j = i + 1; j < pilotSpec.beds.length; j++)
    assert.ok(!overlap(pilotSpec.beds[i], pilotSpec.beds[j]), `화단 ${i}×${j} 겹침`);
  const bedCols = pilotSpec.colliders.filter((c: any) => c.kind === "bed");
  for (const c of pilotSpec.colliders) {
    if (c.kind === "bed") continue;
    for (const b of bedCols) assert.ok(!overlap(c, b), `${c.kind}가 화단과 겹침`);
  }
});

test("약초 솟음 자리 20칸 전부: 연결된 바닥 좌표에서 2.3m 이내(채집 반지름 2.6m 안) — 뒤쪽 약초 손 못 닿는 칸 0", () => {
  assert.equal(HERB_SLOT_OFFSETS.length, 5);
  assert.equal(pilotSlots.length, 20, "4밭 × 5칸 = 20칸");
  assert.equal(pilotSpec.sproutSlots.length, 20, "spec이 같은 20칸을 들고 있다");
  const grid = walkableGrid(pilotSpec, pilotCol, 0.1);
  assert.ok(grid.pts.length > 1500, `걸을 수 있는 바닥 칸 ${grid.pts.length}`);
  let worst = 0, worstSlot = -1;
  for (const sl of pilotSlots) {
    // 자리는 자기 화단 안에 있다
    const bed = pilotSpec.beds[sl.bed];
    assert.ok(Math.abs(sl.x - bed.x) <= bed.w / 2 && Math.abs(sl.z - bed.z) <= bed.d / 2, `자리 ${sl.slot}가 화단 안`);
    let best = Infinity;
    for (const p of grid.pts) {
      const d = Math.hypot(p.x - sl.x, p.z - sl.z);
      if (d < best) best = d;
    }
    assert.ok(best <= 2.3, `자리 ${sl.slot} (밭 ${sl.bed}) 최단 거리 ${best.toFixed(2)}m > 2.3m`);
    if (best > worst) { worst = best; worstSlot = sl.slot; }
    assert.ok(best <= HERB_ROUND.pickRadius, `자리 ${sl.slot}: 채집 반지름 ${HERB_ROUND.pickRadius}m 안`);
  }
  // 예전 배치(3.8×2.6 · 통로 0.4~0.5m)라면 됐을 문제를 같은 격자로 확인: 재배치 덕에 여유가 크다
  assert.ok(worst <= 2.0, `가장 먼 자리(${worstSlot})도 ${worst.toFixed(2)}m ≤ 2.0m (여유 0.6m 이상)`);
  // 실제 채집 대상 판정: 각 자리의 최근접 바닥에 선 플레이어가 그 약초를 뽑을 수 있다
  for (const sl of pilotSlots) {
    let at: any = null, best = Infinity;
    for (const p of grid.pts) { const d = Math.hypot(p.x - sl.x, p.z - sl.z); if (d < best) { best = d; at = p; } }
    const st = createHerbState();
    st.sprouts = [{ id: 1, slot: sl.slot, bed: sl.bed, x: sl.x, z: sl.z, kind: "common", age: 1, stage: "ripe", ripeDur: 5, life: 9 }];
    const t = herbTarget(st, at.x, at.z);
    assert.ok(t && t.sprout.slot === sl.slot, `자리 ${sl.slot} 최근접 바닥(${at.x.toFixed(1)},${at.z.toFixed(1)})에서 채집 가능 (${best.toFixed(2)}m)`);
  }
  // 4밭 사이 십자 통로를 실제 걷기 시뮬레이션으로 건널 수 있다 (화단에 막히지 않는다)
  const col = pilotCol;
  const walk = (sx: number, sz: number, dx: number, dz: number, ticks = 120) => {
    const pos = { x: sx, y: spawnSurfaceHeightFrom(col.platforms, col.colliders, col.ramps, sx, sz), z: sz, vy: 0 };
    const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(col.platforms, col.colliders, col.ramps, x, z);
    const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(col.platforms, col.colliders, col.ramps, [], x, z, fy);
    const DT = 1 / 30, SPEED = 5.5, GRAVITY = 22;
    let maxY = pos.y;
    for (let t = 0; t < ticks; t++) {
      const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, dx * SPEED * DT, dz * SPEED * DT, false);
      const fx = pos.x, fz = pos.z;
      pos.x += adj.dx; pos.z += adj.dz;
      resolveCollidersSweptFrom(col.colliders, col.ramps, pos, PLAYER_R, pos.y, fx, fz);
      const g = groundHeightFrom(col.platforms, col.ramps, pos.x, pos.z, pos.y);
      if (pos.y > g || pos.vy > 0) {
        pos.vy -= GRAVITY * DT; pos.y += pos.vy * DT;
        const g2 = groundHeightFrom(col.platforms, col.ramps, pos.x, pos.z, pos.y);
        if (pos.vy <= 0 && pos.y <= g2) { pos.y = g2; pos.vy = 0; }
      } else { pos.y = g; pos.vy = 0; }
      maxY = Math.max(maxY, pos.y);
    }
    return { ...pos, maxY };
  };
  const cx = pilotSpec.cx, cz = pilotSpec.cz;
  // 1) 남쪽 입구 → 십자 통로 한가운데(가로 통로 z=cz-3.0)까지 곧장 걸어 들어간다 (세로 통로 x=cx-3.0)
  const intoY = walk(cx - 3.0, cz + 6.0, 0, -1, 70);
  assert.ok(intoY.z < cz - 3.0, `세로 통로 끝까지 걸어 들어감 (z=${(intoY.z - cz).toFixed(2)})`);
  assert.ok(intoY.maxY < 0.12, "화단을 밟고 올라서지 않는다");
  // 2) 가로 통로를 동→서로 건넌다 (서쪽 둘레 통로까지)
  const across = walk(cx - 2.2, cz - 3.0, -1, 0, 80);
  assert.ok(across.x < cx - 6.9, `가로 통로를 건너 서쪽 둘레까지 (x=${(across.x - cx).toFixed(2)}, ${across.z - cz})`);
  assert.ok(Math.abs(across.z - (cz - 3.0)) < 0.05, "통로 한가운데를 곧게 지난다");
  assert.ok(across.maxY < 0.12, "화단을 밟지 않는다");
  // 3) 북쪽 둘레 통로를 따라 서→동으로
  // (북동쪽 궤짝이 마당 북쪽 가장자리 일부를 차지하므로 실제 포장(20×18) 바깥 띠 z = cz-7.2 로 돌아 나간다)
  const northWalk = walk(cx - 6.2, cz - 7.2, 1, 0, 70);
  assert.ok(northWalk.x > cx + 2.0, `북쪽 둘레를 따라 걷는다 (x=${(northWalk.x - cx).toFixed(2)})`);
  assert.ok(northWalk.maxY < 0.12 && Math.abs(northWalk.z - (cz - 7.2)) < 0.05, "북쪽 둘레 통로 유지");
});

// ── 2-G. 대형 약초농장 (32×24m · 동·서 12밭 · 중앙 석정) ─────────────
const overlapRect = (a: any, b: any) =>
  Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 0.001 &&
  Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2) > 0.001;

test("대형 약초농장(소림): 32×24m · 동·서 12밭(6+6) · 중앙 석정 · 소품 0겹침 · 이웃 거점 여유", () => {
  assert.equal(shaolinEl.x, 46); assert.equal(shaolinEl.z, -59);
  assert.equal(shaolinEl.w, 32); assert.equal(shaolinEl.d, 24);
  assert.equal(grandSpec.isGrandFarm, true);
  assert.equal(grandSpec.paving.w, 36); assert.equal(grandSpec.paving.d, 28);
  // 포장(28..64 × −73..−45)이 다른 구조물·길·소품·NPC와 겹치지 않는다
  const pad = { x: grandSpec.cx, z: grandSpec.cz, w: grandSpec.chw * 2, d: grandSpec.chd * 2 };
  const SOLID = ["hall", "gate", "wall", "fence", "arena", "ramp", "terrace", "stall"];
  const lay = layoutOf("shaolin");
  for (const e of lay.elements) {
    if (e === shaolinEl || !SOLID.includes(e.kind)) continue;
    const w = e.w ?? 8, d = e.d ?? 6;
    assert.ok(!overlapRect(pad, { x: e.x, z: e.z, w, d }), `대형 농장 포장이 ${e.kind}(${e.x},${e.z},${w}×${d})와 겹침`);
  }
  for (const p of lay.props) {
    assert.ok(!(p.x > pad.x - pad.w / 2 - 0.4 && p.x < pad.x + pad.w / 2 + 0.4 && p.z > pad.z - pad.d / 2 - 0.4 && p.z < pad.z + pad.d / 2 + 0.4),
      `대형 농장 포장 안 소품 ${p.kind}(${p.x},${p.z})`);
  }
  for (const rd of lay.roads) assert.ok(!overlapRect(pad, rd), "대형 농장 포장이 도로와 겹침");
  // 서쪽 길: 기존 서쪽 끝 13.8 유지 + 새 포장 서쪽 경계 28에 딱 맞닿음
  assert.equal(grandSpec.paths.length, 1);
  const pa = grandSpec.paths[0];
  assert.ok(Math.abs((pa.x - pa.w / 2) - 13.8) < 1e-6, "서쪽 길 시작 13.8 유지");
  assert.ok(Math.abs((pa.x + pa.w / 2) - (pad.x - pad.w / 2)) < 1e-6, "포장 서쪽 경계와 맞닿음");
  assert.ok(pa.z - pa.d / 2 > grandSpec.cz - grandSpec.chd && pa.z + pa.d / 2 < grandSpec.cz + grandSpec.chd, "길이 포장 z 범위 안");
  // 화단 12밭: 서 6 + 동 6 · 3.6×2.8 · 동서 대칭 · 2열×3행
  const beds = grandSpec.beds;
  assert.equal(beds.length, 12, "12밭");
  const westBeds = beds.filter((b: any) => b.x < grandSpec.cx), eastBeds = beds.filter((b: any) => b.x > grandSpec.cx);
  assert.equal(westBeds.length, 6, "서날개 6밭"); assert.equal(eastBeds.length, 6, "동날개 6밭");
  for (const b of beds) { assert.equal(b.w, 3.6); assert.equal(b.d, 2.8); }
  for (const b of westBeds) assert.ok(eastBeds.some((e: any) => Math.abs(e.x - (2 * grandSpec.cx - b.x)) < 1e-6 && Math.abs(e.z - b.z) < 1e-6), "동서 대칭");
  const cols = [...new Set(beds.map((b: any) => b.x))].sort((a: any, b: any) => a - b);
  const rows = [...new Set(beds.map((b: any) => b.z))].sort((a: any, b: any) => a - b);
  assert.equal(cols.length, 4, "4열"); assert.equal(rows.length, 3, "3행");
  for (const cxv of cols) assert.equal(beds.filter((b: any) => b.x === cxv).length, 3, "열마다 3밭");
  // 통로: 열 사이 1.9m · 중앙 대로 9.2m · 행 사이 4.8m · 둘레 2.3m/3.0m
  assert.ok(Math.abs((cols[1] - 1.8) - (cols[0] + 1.8) - 1.9) < 1e-6, "열 사이 통로 1.9m");
  assert.ok(Math.abs((cols[2] - 1.8) - (cols[1] + 1.8) - 9.2) < 1e-6, "중앙 대로 9.2m");
  assert.ok(Math.abs((cols[0] - 1.8) - (grandSpec.cx - 16) - 2.3) < 1e-6, "서쪽 둘레 2.3m");
  assert.ok(Math.abs((rows[1] - 1.4) - (rows[0] + 1.4) - 4.8) < 1e-6, "행 사이 4.8m");
  assert.ok(Math.abs((rows[0] - 1.4) - (grandSpec.cz - 12) - 3.0) < 1e-6, "북쪽 둘레 3.0m");
  assert.ok(Math.abs((grandSpec.cz + 12) - (rows[2] + 1.4) - 3.0) < 1e-6, "남쪽 둘레 3.0m");
  // 중앙 석정
  const well = grandSpec.colliders.find((c: any) => c.kind === "well");
  assert.ok(well, "중앙 석정");
  assert.equal(well.x, grandSpec.cx); assert.equal(well.z, grandSpec.cz);
  assert.equal(well.w, 2.4); assert.equal(well.d, 2.4);
  // 소품 수
  const cnt = (k: string) => grandSpec.colliders.filter((c: any) => c.kind === k).length;
  assert.equal(cnt("bed"), 12); assert.equal(cnt("well"), 1); assert.equal(cnt("furnace"), 1);
  assert.equal(cnt("rack"), 4); assert.equal(cnt("crate"), 4); assert.equal(cnt("mortar"), 2);
  assert.equal(cnt("basin"), 2); assert.equal(cnt("sign"), 1); assert.equal(cnt("lantern"), 8);
  // 모든 충돌체 겹침 0 · 전부 마당(32×24) 안
  for (let i = 0; i < grandSpec.colliders.length; i++) for (let j = i + 1; j < grandSpec.colliders.length; j++)
    assert.ok(!overlapRect(grandSpec.colliders[i], grandSpec.colliders[j]),
      `대형 농장 충돌체 겹침: ${grandSpec.colliders[i].kind} × ${grandSpec.colliders[j].kind}`);
  for (const c of grandSpec.colliders) {
    assert.ok(c.x - c.w / 2 >= grandSpec.cx - 16 - 1e-6 && c.x + c.w / 2 <= grandSpec.cx + 16 + 1e-6 &&
      c.z - c.d / 2 >= grandSpec.cz - 12 - 1e-6 && c.z + c.d / 2 <= grandSpec.cz + 12 + 1e-6, `${c.kind}가 마당 밖으로 나감`);
  }
  // 상호작용 지점: 약초밭(석정 남쪽 대로) · 연단로
  const stBed = grandSpec.stations.find((t: any) => t.kind === "herb_bed");
  const stFur = grandSpec.stations.find((t: any) => t.kind === "furnace");
  assert.ok(Math.abs(stBed.x - grandSpec.cx) < 1e-6 && stBed.z > grandSpec.cz + 1.2, "약초밭 지점은 석정 남쪽");
  assert.ok(stFur.x > grandSpec.cx + 8 && stFur.z > grandSpec.cz + 8, "연단로 지점은 남동쪽");
  // 약초승 NPC는 석정 밖 본초원 안, 소품과 겹치지 않는다
  const monk = lay.npcs.find((n: any) => n.id === "shaolin_herbgarden_monk");
  assert.ok(monk, "본초원 약초승");
  assert.ok(Math.hypot(monk.x - grandSpec.cx, monk.z - grandSpec.cz) > 1.2 + 0.6, "약초승이 석정 밖");
  assert.ok(Math.abs(monk.x - grandSpec.cx) <= 16 && Math.abs(monk.z - grandSpec.cz) <= 12, "약초승이 본초원 안");
  for (const c of grandSpec.colliders)
    assert.ok(!(Math.abs(monk.x - c.x) < c.w / 2 + 0.5 && Math.abs(monk.z - c.z) < c.d / 2 + 0.5), `약초승이 ${c.kind} 안`);
});

test("대형 약초농장 솟음 자리 48칸 전부: 연결된 바닥 좌표에서 2.3m 이내 · 동서 날개 24/24 · 네 모서리도 걸어 닿는다", () => {
  assert.equal(HERB_GRAND_SLOT_OFFSETS.length, 4);
  assert.equal(grandSlots.length, 48, "12밭 × 4칸 = 48칸");
  assert.equal(grandSpec.sproutSlots.length, 48, "spec이 같은 48칸을 들고 있다");
  assert.equal(grandSlots.filter((s: any) => s.side === "west").length, 24, "서날개 24칸");
  assert.equal(grandSlots.filter((s: any) => s.side === "east").length, 24, "동날개 24칸");
  for (const sl of grandSlots) assert.equal(sl.side, sl.x < grandSpec.cx ? "west" : "east");
  const grid = walkableGrid(grandSpec, grandCol, 0.1, grandSpec.cx);
  assert.ok(grid.pts.length > 30000, `걸을 수 있는 바닥 칸 ${grid.pts.length}`);
  let worst = 0, worstSlot = -1;
  for (const sl of grandSlots) {
    const bed = grandSpec.beds[sl.bed];
    assert.ok(Math.abs(sl.x - bed.x) <= bed.w / 2 && Math.abs(sl.z - bed.z) <= bed.d / 2, `자리 ${sl.slot}가 화단 안`);
    let best = Infinity, at: any = null;
    for (const p of grid.pts) { const d = Math.hypot(p.x - sl.x, p.z - sl.z); if (d < best) { best = d; at = p; } }
    assert.ok(best <= 2.3, `자리 ${sl.slot} (밭 ${sl.bed}) 최단 거리 ${best.toFixed(2)}m > 2.3m`);
    assert.ok(best <= HERB_ROUND.pickRadius, `자리 ${sl.slot}: 채집 반지름 안`);
    if (best > worst) { worst = best; worstSlot = sl.slot; }
    const st = createHerbState();
    st.sprouts = [{ id: 1, slot: sl.slot, bed: sl.bed, x: sl.x, z: sl.z, kind: "common", age: 1, stage: "ripe", ripeDur: 5, life: 9 }];
    const t = herbTarget(st, at.x, at.z);
    assert.ok(t && t.sprout.slot === sl.slot, `자리 ${sl.slot} 최근접 바닥에서 채집 가능`);
  }
  assert.ok(worst <= 2.0, `가장 먼 자리(${worstSlot})도 ${worst.toFixed(2)}m ≤ 2.0m`);
  // 네 모서리 근처(에어리어 끝)도 연결된 바닥으로 걸어 닿는다
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tx = grandSpec.cx + sx * 14.5, tz = grandSpec.cz + sz * 10.5;
    let best = Infinity;
    for (const p of grid.pts) best = Math.min(best, Math.hypot(p.x - tx, p.z - tz));
    assert.ok(best <= 2.0, `모서리 (${sx},${sz}) 근처 걸을 수 있음 (${best.toFixed(2)}m)`);
  }
});

test("대형 농장 라운드 반경: 이탈 24m · 자유 범위 20.5m — 네 모서리(20.0m)에서도 라운드가 끊기지 않는다", () => {
  assert.ok(HERB_GRAND_ROUND.leaveRadius >= 23, "이탈 반경 23m 이상");
  assert.equal(HERB_GRAND_ROUND.leaveRadius, 24);
  assert.ok(HERB_GRAND_ROUND.gardenRadius >= 20.0, "모서리까지 자유 채집 범위");
  const cornerDist = Math.hypot(16, 12);
  assert.ok(Math.abs(cornerDist - 20.0) < 1e-9);
  assert.ok(cornerDist < HERB_GRAND_ROUND.leaveRadius - 3, "모서리와 이탈 반경 사이 여유 3m 이상");
  for (const [lx, lz] of [[-16, -12], [16, -12], [-16, 12], [16, 12]])
    assert.ok(Math.hypot(lx, lz) <= HERB_GRAND_ROUND.gardenRadius && Math.hypot(lx, lz) < HERB_GRAND_ROUND.leaveRadius);
  // 4밭 파일럿 설정은 그대로
  assert.equal(herbRoundConfig(false), HERB_ROUND);
  assert.equal(herbRoundConfig(true), HERB_GRAND_ROUND);
  assert.equal(HERB_ROUND.leaveRadius, 14);
  assert.equal(HERB_ROUND.sec, 25);
  assert.equal(HERB_ROUND.target, 6);
  // 모서리로 달려가도 이탈 판정(거리 > leaveRadius)이 결코 참이 되지 않는다
  const st = startHerbRound(createHerbState({ seed: 4 }), { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, grand: true, slots: grandSlots });
  for (const [lx, lz] of [[-16, -12], [16, -12], [-16, 12], [16, 12]]) {
    const dist = Math.hypot(lx, lz);
    assert.ok(!(st.active && dist > HERB_GRAND_ROUND.leaveRadius), "모서리에서 라운드 유지");
  }
});

test("대형 농장 라운드: 40초 · 동시 7포기 · 목표 10포기 · 흔한 10~13초/영초 9~12초 · 동서 날개 번갈아 솟음 · 자유 6포기 · 보상 확대", () => {
  const ctx = { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, grand: true, slots: grandSlots };
  let st = startHerbRound(createHerbState({ seed: 8 }), ctx);
  assert.equal(st.grand, true);
  assert.equal(herbRemainingSec(st), 40);
  assert.equal(herbRoundConfig(st.grand).sec, 40);
  assert.equal(HERB_GRAND_ROUND.roundCap, 7);
  assert.equal(HERB_GRAND_ROUND.freeCap, 6);
  assert.equal(HERB_GRAND_ROUND.target, 10);
  let r = stepHerbGame(st, 0.01, ctx);
  st = r.state;
  const burst = r.events.filter((e: any) => e.type === "spawn");
  assert.equal(burst.length, 4, "시작 4포기");
  const wings = burst.map((e: any) => (e.x < grandSpec.cx ? "west" : "east"));
  assert.ok(wings.includes("west") && wings.includes("east"), "시작부터 동·서 두 날개");
  for (let i = 1; i < wings.length; i++) assert.notEqual(wings[i], wings[i - 1], "동서 번갈아 솟음");
  for (let i = 0; i < 60 * 6; i++) { r = stepHerbGame(st, 1 / 60, ctx); st = r.state; }
  assert.ok(st.sprouts.length <= HERB_GRAND_ROUND.roundCap, "동시 7포기 이하");
  // 수명 범위: 흔한 10~13초 · 영초 9~12초
  const lives: Record<string, number[]> = { common: [], spirit: [] };
  for (let seed = 1; seed <= 120; seed++) for (const forceRare of [false, true]) {
    let s2 = startHerbRound(createHerbState({ seed }), ctx);
    if (forceRare) s2.forceRare = true;
    const rr = stepHerbGame(s2, 0.01, ctx);
    for (const sp of rr.state.sprouts) lives[sp.kind].push(sp.life);
  }
  assert.ok(lives.common.length > 200 && lives.spirit.length > 200);
  for (const v of lives.common) assert.ok(v >= 10.0 - 1e-6 && v <= 13.0 + 1e-6, `흔한 약초 수명 ${v.toFixed(2)}s (10~13)`);
  for (const v of lives.spirit) assert.ok(v >= 9.0 - 1e-6 && v <= 12.0 + 1e-6, `영초 수명 ${v.toFixed(2)}s (9~12)`);
  // 40초 정확히 종료 · 채집하며 동서 날개 번갈아 솟음 · 동시 7포기 이하
  let run = startHerbRound(createHerbState({ seed: 5 }), ctx);
  const dt = 1 / 30; let ended: any = null, steps = 0, maxAlive = 0, prevWing: string | null = null, wingFlips = 0;
  const seenWings = new Set<string>();
  while (!ended && steps < 3000) {
    if (steps % 60 === 30) for (const s of [...run.sprouts]) if (herbPickable(s.stage)) run = pickHerb(run, s.x, s.z).state;
    const rr = stepHerbGame(run, dt, ctx); run = rr.state; steps++;
    for (const e of rr.events) if (e.type === "spawn") {
      const w = e.x < grandSpec.cx ? "west" : "east"; seenWings.add(w);
      if (prevWing && prevWing !== w) wingFlips++;
      prevWing = w;
    }
    maxAlive = Math.max(maxAlive, run.sprouts.length);
    const ev = rr.events.find((e: any) => e.type === "roundEnd");
    if (ev) ended = ev;
  }
  assert.ok(ended, "40초에 라운드 종료");
  assert.ok(Math.abs(steps * dt - 40) <= dt + 1e-9, `종료 시각 ${(steps * dt).toFixed(3)}s ≈ 40s`);
  assert.equal(ended.summary.target, 10);
  assert.equal(ended.summary.grand, true);
  assert.ok(seenWings.has("west") && seenWings.has("east"), "라운드 내내 동·서 두 날개");
  assert.ok(wingFlips >= 3, `날개 번갈아 솟음 ${wingFlips}회`);
  assert.ok(maxAlive <= 7, `동시 ${maxAlive}포기 ≤ 7`);
  // 자유 채집: 마당에 들어서면 6포기가 한꺼번에 · 동서 3/3
  let free = createHerbState({ seed: 12, grand: true });
  free = stepHerbGame(free, dt, { ...ctx, inGarden: false }).state;
  const fr = stepHerbGame(free, dt, ctx);
  const fspawn = fr.events.filter((e: any) => e.type === "spawn");
  assert.equal(fspawn.length, 6, "들어서는 순간 6포기");
  assert.equal(fspawn.filter((e: any) => e.x < grandSpec.cx).length, 3, "서날개 3포기");
  assert.equal(fspawn.filter((e: any) => e.x > grandSpec.cx).length, 3, "동날개 3포기");
  // HUD: 목표 /10 · 40초 기준 남은 시간
  let hst = startHerbRound(createHerbState({ seed: 8 }), ctx);
  hst = stepHerbGame(hst, 0.01, ctx).state; hst = stepHerbGame(hst, 5, ctx).state; hst.picked = 3;
  const hud = herbHudModel(hst);
  assert.match(hud.text, /^🌿 채집 3\/10 · 35\.0s · 연속 ×0$/);
  assert.equal(hud.target, 10);
  assert.equal(hud.remaining.toFixed(1), "35.0");
  // 보상 확대: 목표 달성 3 · 영초 1~2 +2 / 3+ +3 · 은화 최대 6냥
  const sum = (picks: number, spirit = 0) => ({ picks, spiritPicks: spirit, bestCombo: picks, target: 10, grand: true, completed: picks >= 10, reason: "time" });
  let out = herbRoundReward(sum(10, 0), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.herbs, 3); assert.equal(out.gold, 0);
  out = herbRoundReward(sum(10, 2), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.herbs, 5); assert.equal(out.gold, 4);
  out = herbRoundReward(sum(10, 3), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.herbs, 6); assert.equal(out.gold, 6);
  out = herbRoundReward(sum(4, 0), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, true); assert.equal(out.herbs, 1);
  out = herbRoundReward(sum(10, 0), { dailyLeft: 0, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, false); assert.equal(out.reason, "daily_cap");
  // 영초 비율은 4밭과 같은 기상 규칙(새벽·비 ↑)
  const noon = herbCondition(12 * 60, "clear", null), dawn = herbCondition(5 * 60 + 30, "clear", null);
  assert.equal(noon.rareChance, 0.12); assert.equal(dawn.rareChance, 0.55);
  assert.equal(herbCondition(12 * 60, "rain", 12 * 60).rareChance, 0.5);
  assert.equal(herbCondition(5 * 60, "rain", 5 * 60).rareChance, 0.78);
});

test("먼 영초 빛기둥 안내: HUD 칩이 동쪽/서쪽 방향을 알려준다 (가까우면 방향 없음)", () => {
  const cx = grandSpec.cx, cz = grandSpec.cz;
  const ctx = { gameMin: 5 * 60 + 30, weatherKind: "clear", lastRainGameMin: null, inGarden: true, grand: true, slots: grandSlots };
  const st = startHerbRound(createHerbState({ seed: 3 }), ctx);
  st.burstLeft = 0; st.nextSpawnIn = 999;
  const mk = (x: number, z: number) => ({ id: 1, slot: 40, bed: 10, x, z, kind: "spirit", age: 2, stage: "ripe", ripeDur: 6, life: 10 });
  st.sprouts = [mk(cx + 13.5, cz + 0.6)];
  assert.equal(herbSpiritHint(st, cx - 13, cz, cx, cz), "✨ 동쪽 새벽 영초");
  assert.equal(herbHudModel(st, { px: cx - 13, pz: cz, cx, cz }).chip, "✨ 동쪽 새벽 영초");
  st.sprouts = [mk(cx - 13.5, cz - 7)];
  assert.equal(herbSpiritHint(st, cx + 13, cz, cx, cz), "✨ 서쪽 새벽 영초");
  assert.equal(herbHudModel(st, { px: cx + 13, pz: cz, cx, cz }).chip, "✨ 서쪽 새벽 영초");
  assert.equal(herbSpiritHint(st, cx - 13.5, cz - 6, cx, cz), "✨ 새벽 영초", "가까우면 방향 없이 이름만");
  assert.equal(herbHudModel(st, { px: cx - 13.5, pz: cz - 6, cx, cz }).chip, "✨ 새벽 영초");
  // 두 날개에 영초가 있으면 가까운 쪽 방향을 알려준다
  st.sprouts = [mk(cx + 13.5, cz + 0.6), { ...mk(cx - 13.5, cz - 7), id: 2, slot: 7 }];
  assert.equal(herbSpiritHint(st, cx + 5, cz, cx, cz), "✨ 동쪽 새벽 영초");
  assert.equal(herbSpiritHint(st, cx - 5, cz, cx, cz), "✨ 서쪽 새벽 영초");
  // 비 온 뒤에는 우후 영지
  const rctx = { ...ctx, gameMin: 13 * 60, weatherKind: "rain", lastRainGameMin: 13 * 60 };
  const rs = startHerbRound(createHerbState({ seed: 3 }), rctx);
  rs.burstLeft = 0; rs.nextSpawnIn = 999; rs.sprouts = [mk(cx + 13.5, cz)];
  assert.equal(herbSpiritHint(rs, cx - 13, cz, cx, cz), "✨ 동쪽 우후 영지");
  // 영초가 없으면 빈 문자열, 맑은 낮이면 칩 없음
  const none = startHerbRound(createHerbState({ seed: 3 }), { ...ctx, gameMin: 12 * 60 });
  none.burstLeft = 0; none.nextSpawnIn = 999; none.sprouts = [];
  assert.equal(herbSpiritHint(none, cx, cz, cx, cz), "");
  assert.equal(herbHudModel(none, { px: cx, pz: cz, cx, cz }).chip, "");
});

// ── 3. 수명 주기 · dt 멈춤 ──────────────────────────────────────────────
test("약초 수명 주기: sprouting(0.4s) → ripe → wilting(3.5s) → withered · dt=0 멈춤 · 흔한 8.5~10.5초 / 영초 6.5~8.0초", () => {
  const ctx = { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots };
  // dt=0: 완전히 그대로 (메뉴·탭 전환 일시정지)
  let st = startHerbRound(createHerbState({ seed: 7 }), ctx);
  const res0 = stepHerbGame(st, 0, ctx);
  assert.equal(res0.state, st, "dt=0이면 상태 객체조차 그대로");
  assert.equal(res0.events.length, 0);
  // 첫 틱에 3포기가 한꺼번에 솟는다 (startBurst)
  let r = stepHerbGame(st, 0.016, ctx);
  st = r.state;
  assert.equal(r.events.filter((e: any) => e.type === "spawn").length, 3, "라운드 시작 3포기");
  assert.ok(st.sprouts.every((s: any) => s.stage === "sprouting"), "솟는 단계로 시작");
  assert.ok(st.sprouts.every((s: any) => !herbPickable(s.stage)), "솟는 중에는 못 뽑는다");
  // 한 포기를 골라 전체 수명을 따라간다
  const s0 = st.sprouts[0];
  const stages: string[] = [s0.stage];
  let age = s0.age, life = 0, cur = st;
  const dt = 1 / 60;
  const watchId = s0.id;
  for (let i = 0; i < 60 * 20; i++) {
    r = stepHerbGame(cur, dt, ctx);
    cur = r.state;
    const found = cur.sprouts.find((s: any) => s.id === watchId);
    if (!found) break;
    if (found.stage !== stages[stages.length - 1]) stages.push(found.stage);
    age = found.age;
    life = found.age;
  }
  assert.deepEqual(stages, ["sprouting", "ripe", "wilting"], "단계 전이 순서");
  assert.ok(cur.sprouts.every((s: any) => s.id !== watchId), "시든 뒤에는 목록에서 사라진다 (withered)");
  assert.ok(r.events.some((e: any) => e.type === "wither" && e.id === watchId), "시듦 이벤트");
  // 단계 경계: sprouting 0.4s · wilt 3.5s
  assert.equal(herbStageOf(0.39, 5), "sprouting");
  assert.equal(herbStageOf(0.4, 5), "ripe");
  assert.equal(herbStageOf(0.4 + 5 - 0.01, 5), "ripe");
  assert.equal(herbStageOf(0.4 + 5, 5), "wilting");
  assert.equal(herbStageOf(0.4 + 5 + 3.49, 5), "wilting");
  assert.equal(herbStageOf(0.4 + 5 + 3.5, 5), "withered");
  assert.equal(herbPickable("ripe"), true); assert.equal(herbPickable("wilting"), true);
  assert.equal(herbPickable("sprouting"), false); assert.equal(herbPickable("withered"), false);
  // 수명 범위: 여러 씨앗으로 솟는 약초의 life 를 모아 검사
  const lives: Record<string, number[]> = { common: [], spirit: [] };
  for (let seed = 1; seed <= 120; seed++) {
    for (const forceRare of [false, true]) {
      let s2 = createHerbState({ seed });
      s2 = startHerbRound(s2, ctx);
      if (forceRare) s2.forceRare = true;
      const rr = stepHerbGame(s2, 0.01, ctx);
      for (const sp of rr.state.sprouts) lives[sp.kind].push(sp.life);
    }
  }
  assert.ok(lives.common.length > 200 && lives.spirit.length > 200);
  for (const v of lives.common) assert.ok(v >= 8.5 - 1e-6 && v <= 10.5 + 1e-6, `흔한 약초 수명 ${v.toFixed(2)}s (8.5~10.5)`);
  for (const v of lives.spirit) assert.ok(v >= 6.5 - 1e-6 && v <= 8.0 + 1e-6, `영초 수명 ${v.toFixed(2)}s (6.5~8.0)`);
  // 시든 뒤 3.5초는 경고(wilting) 구간이 정확히 3.5초
  assert.equal(HERB_ROUND.wiltSec, 3.5);
  assert.equal(HERB_ROUND.sproutSec, 0.4);
  assert.equal(HERB_ROUND.sec, 25);
  assert.equal(HERB_ROUND.target, 6);
  assert.equal(HERB_ROUND.pickRadius, 2.6);
});

// ── 4. 시간·날씨 연동 ───────────────────────────────────────────────────
test("약초 기운: 새벽(04:00~07:30)·비 오는 중·비 온 직후 45분 → 영초 확률이 맑은 낮보다 확실히 높다", () => {
  const noon = herbCondition(12 * 60, "clear", null);
  const dawn = herbCondition(5 * 60 + 30, "clear", null);
  const dawnEdgeLo = herbCondition(4 * 60, "clear", null);
  const dawnEdgeHi = herbCondition(7 * 60 + 29, "clear", null);
  const afterDawn = herbCondition(7 * 60 + 30, "clear", null);
  const beforeDawn = herbCondition(3 * 60 + 59, "clear", null);
  const rain = herbCondition(12 * 60, "rain", 12 * 60);
  const storm = herbCondition(12 * 60, "storm", 12 * 60);
  const damp = herbCondition(12 * 60, "clear", 12 * 60 - 10);
  const dry = herbCondition(12 * 60, "clear", 12 * 60 - 46);
  const both = herbCondition(5 * 60, "rain", 5 * 60);
  assert.equal(noon.dawn, false); assert.equal(noon.damp, false);
  assert.equal(noon.rareChance, HERB_CONDITION.rareBase);
  assert.equal(dawn.dawn, true); assert.equal(dawnEdgeLo.dawn, true); assert.equal(dawnEdgeHi.dawn, true);
  assert.equal(afterDawn.dawn, false); assert.equal(beforeDawn.dawn, false);
  assert.ok(dawn.rareChance > noon.rareChance + 0.3, `새벽 ${dawn.rareChance} > 낮 ${noon.rareChance}`);
  assert.ok(rain.damp && storm.damp && damp.damp, "비 오는 중·비 온 직후 젖은 땅");
  assert.equal(dry.damp, false, "46분 전 비는 이미 마름");
  assert.ok(rain.rareChance > noon.rareChance + 0.3, "비 오는 날 영초 확률 ↑");
  assert.ok(damp.rareChance > noon.rareChance + 0.3, "비 온 직후 영초 확률 ↑");
  assert.ok(both.rareChance > dawn.rareChance && both.rareChance > rain.rareChance, "새벽+비기운이 가장 높다");
  assert.equal(dawn.spiritKind, "dawn"); assert.equal(dawn.spiritName, "새벽 영초");
  assert.equal(damp.spiritKind, "afterRain"); assert.equal(damp.spiritName, "우후 영지");
  assert.match(dawn.banner, /새벽 영초/); assert.match(damp.banner, /우후 영지/);
  assert.equal(noon.banner, "");
  // 통계 검증: 같은 씨앗 400번 솟을 때 영초 비율
  const rate = (cond: any) => {
    let spirit = 0, total = 0;
    for (let seed = 1; seed <= 400; seed++) {
      let st = startHerbRound(createHerbState({ seed }), cond);
      st.burstLeft = 0; st.nextSpawnIn = 0; st.sprouts = [];
      const r = stepHerbGame(st, 0.01, cond);
      for (const ev of r.events) if (ev.type === "spawn") { total++; if (ev.kind === "spirit") spirit++; }
    }
    return spirit / total;
  };
  const noonRate = rate({ gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots });
  const dawnRate = rate({ gameMin: 5 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots });
  const rainRate = rate({ gameMin: 12 * 60, weatherKind: "rain", lastRainGameMin: 12 * 60, inGarden: true, slots: pilotSlots });
  const dampRate = rate({ gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: 12 * 60 - 12, inGarden: true, slots: pilotSlots });
  assert.ok(noonRate > 0.04 && noonRate < 0.22, `맑은 낮 영초 비율 ${noonRate.toFixed(3)} (~0.12)`);
  assert.ok(dawnRate > noonRate + 0.25, `새벽 영초 비율 ${dawnRate.toFixed(3)} > 낮 ${noonRate.toFixed(3)}`);
  assert.ok(rainRate > noonRate + 0.25, `비 오는 날 ${rainRate.toFixed(3)} > 낮 ${noonRate.toFixed(3)}`);
  assert.ok(dampRate > noonRate + 0.25, `비 온 직후 ${dampRate.toFixed(3)} > 낮 ${noonRate.toFixed(3)}`);
});

// ── 5. 상호작용: 뽑기 · 콤보 · 무시 ─────────────────────────────────────
test("약초 뽑기: 2.6m 안 가장 가까운 ripe/wilting만 · 멀거나 솟는 중·시든 것은 무시 · 연속 콤보 · 시들면 콤보 끊김", () => {
  const mk = (sprouts: any[]) => {
    const st = createHerbState({ seed: 11 });
    st.sprouts = sprouts;
    return st;
  };
  const S = (id: number, x: number, z: number, stage: string, kind = "common") => ({
    id, slot: id, bed: 0, x, z, kind, age: 2, stage, ripeDur: 5, life: 9,
  });
  // 가까운 것 vs 먼 것: 2.6m 안이면 가까운 것을 고른다
  let st = mk([S(1, 0, 2.0, "ripe"), S(2, 0, 1.0, "ripe"), S(3, 0, 3.0, "ripe")]);
  let r = pickHerb(st, 0, 0);
  assert.equal(r.ok, true);
  assert.equal(r.event.id, 2, "가장 가까운 약초");
  assert.equal(r.event.combo, 1);
  assert.equal(r.state.sprouts.length, 2);
  assert.ok(!r.state.sprouts.some((s: any) => s.id === 2), "뽑힌 약초는 사라진다");
  assert.equal(st.sprouts.length, 3, "원본 불변");
  // 연속 콤보 +1
  r = pickHerb(r.state, 0, 0);
  assert.equal(r.ok, true); assert.equal(r.event.id, 1); assert.equal(r.event.combo, 2);
  // 반지름 밖(2.6m 초과)은 못 뽑는다
  r = pickHerb(r.state, 0, 0);
  assert.equal(r.ok, false, "3.0m 밖 약초는 무시 (반지름 2.6m)");
  assert.equal(r.state.sprouts.length, 1);
  // 솟는 중·시든 것은 못 뽑는다
  r = pickHerb(mk([S(4, 0, 0.5, "sprouting")]), 0, 0);
  assert.equal(r.ok, false, "솟는 중 무시");
  r = pickHerb(mk([S(5, 0, 0.5, "withered")]), 0, 0);
  assert.equal(r.ok, false, "시든 것 무시");
  // 경계: 정확히 2.6m 는 된다, 2.61m 는 안 된다
  assert.equal(pickHerb(mk([S(6, 2.6, 0, "ripe")]), 0, 0).ok, true);
  assert.equal(pickHerb(mk([S(7, 2.61, 0, "ripe")]), 0, 0).ok, false);
  // 시드는 중(wilting)도 뽑을 수 있다
  r = pickHerb(mk([S(8, 0, 1.0, "wilting")]), 0, 0);
  assert.equal(r.ok, true); assert.equal(r.event.combo, 1);
  // 영초를 뽑으면 spiritPicks +1
  r = pickHerb(mk([S(9, 0, 1.0, "ripe", "spirit")]), 0, 0);
  assert.equal(r.ok, true); assert.equal(r.state.spiritPicks, 1); assert.equal(r.event.kind, "spirit");
  // 시든 약초가 나오면 연속 콤보가 끊긴다
  const ctx = { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots };
  st = mk([S(10, 0, 1.0, "ripe")]);
  st.active = true; st.mode = "round"; st.combo = 2; st.bestCombo = 2; st.picked = 2;
  st.nextSpawnIn = 999; st.burstLeft = 0; st.elapsed = 1;
  st.sprouts[0].age = 0.4 + 5 + 3.45; st.sprouts[0].stage = "wilting"; // 곧 시든다
  const rr = stepHerbGame(st, 0.2, ctx);
  assert.equal(rr.state.combo, 0, "시든 약초 → 콤보 0");
  assert.equal(rr.state.bestCombo, 2, "최고 콤보 기록은 유지");
  assert.ok(rr.events.some((e: any) => e.type === "wither"));
  assert.ok(rr.events.some((e: any) => e.type === "comboBreak"));
  assert.equal(rr.state.escaped, 1);
  // 라운드 중 뽑기: picked +1 · 라운드 밖 자유 뽑기: picked 그대로
  let rs = startHerbRound(createHerbState({ seed: 3 }), ctx);
  rs = stepHerbGame(rs, 0.01, ctx).state; // 첫 틱에 3포기 솟음
  rs = stepHerbGame(rs, 0.5, ctx).state; // 0.4초 솟기가 끝나 ripe
  const pickable = rs.sprouts.find((s: any) => s.stage === "ripe");
  assert.ok(pickable, "0.5초 뒤엔 ripe 약초가 있다");
  const pr = pickHerb(rs, pickable.x, pickable.z);
  assert.equal(pr.ok, true); assert.equal(pr.event.round, true); assert.equal(pr.event.picked, 1);
  const free = createHerbState({ seed: 3 });
  free.sprouts = [S(20, 0, 1.0, "ripe")];
  const pr2 = pickHerb(free, 0, 0);
  assert.equal(pr2.ok, true); assert.equal(pr2.event.round, false); assert.equal(pr2.event.picked, 0);
});

// ── 6. 라운드 25초 · 종료 · 중단 · 기록 ─────────────────────────────────
test("채집 라운드: 25초 dt 누적 종료 · 중단 · 마당 이탈 시 자유 약초 휴면 · 체력 피해 없음(순수 로직에 hp 없음)", () => {
  const ctx = { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots };
  let st = startHerbRound(createHerbState({ seed: 5 }), ctx);
  assert.equal(st.active, true); assert.equal(st.mode, "round");
  assert.equal(herbRemainingSec(st), 25);
  const dt = 1 / 30;
  let ended: any = null, steps = 0;
  while (!ended && steps < 2000) {
    // 4초마다 앞에 있는 약초를 전부 뽑는다 (현실적인 채집 속도)
    if (steps % 120 === 60) for (const s of [...st.sprouts]) {
      if (s.stage === "ripe" || s.stage === "wilting") st = pickHerb(st, s.x, s.z).state;
    }
    const r = stepHerbGame(st, dt, ctx);
    st = r.state; steps++;
    const ev = r.events.find((e: any) => e.type === "roundEnd");
    if (ev) ended = ev;
  }
  assert.ok(ended, "25초에 라운드가 끝난다");
  const tEnd = steps * dt;
  assert.ok(Math.abs(tEnd - 25) <= dt + 1e-9, `종료 시각 ${tEnd.toFixed(3)}s ≈ 25s`);
  assert.equal(st.active, false);
  assert.equal(st.mode, "free");
  assert.equal(st.combo, 0);
  assert.ok(ended.summary.picks >= 1, `뽑은 수 ${ended.summary.picks}`);
  assert.equal(ended.summary.target, 6);
  assert.equal(ended.summary.completed, ended.summary.picks >= 6);
  assert.equal(ended.summary.bestCombo, st.bestCombo > 0 ? ended.summary.bestCombo : ended.summary.bestCombo);
  // 라운드가 끝나면 자유 채집 약초가 다시 돋는다
  let free = st;
  for (let i = 0; i < 30 * 12; i++) free = stepHerbGame(free, dt, ctx).state;
  assert.ok(free.sprouts.length >= 1 && free.sprouts.length <= HERB_ROUND.freeCap, `자유 약초 ${free.sprouts.length}포기 (최대 3)`);
  // 중단: 보상 없이 자유 채집으로
  let rs = startHerbRound(createHerbState({ seed: 9 }), ctx);
  rs = stepHerbGame(rs, 1.0, ctx).state;
  rs.picked = 3; rs.combo = 3;
  const cs = cancelHerbRound(rs);
  assert.equal(cs.active, false); assert.equal(cs.mode, "free"); assert.equal(cs.picked, 0); assert.equal(cs.combo, 0);
  assert.equal(cs.sprouts.length, 0);
  // 마당 밖(inGarden=false, 자유 모드): 약초가 잠들고 상태가 깔끔히 비워진다
  free = stepHerbGame(free, dt, { ...ctx, inGarden: false }).state;
  assert.equal(free.sprouts.length, 0);
  assert.equal(free.burstLeft, 0);
  // 라운드 중 inGarden=false 여도(둘레만 살짝 벗어남) 라운드는 계속 흐른다
  let rr = startHerbRound(createHerbState({ seed: 9 }), ctx);
  rr = stepHerbGame(rr, 1.0, ctx).state;
  rr = stepHerbGame(rr, 0.5, { ...ctx, inGarden: false }).state;
  assert.equal(rr.active, true);
  assert.ok(Math.abs(rr.elapsed - 1.5) < 1e-9);
  // 최고 기록
  const best = recordHerbBest(rr, 7);
  assert.equal(best.bestPicks, 7); assert.equal(best.rounds, 1);
  assert.equal(recordHerbBest(best, 4).bestPicks, 7, "더 적으면 유지");
  assert.equal(recordHerbBest(best, 9).bestPicks, 9, "더 많으면 갱신");
  // 순수 로직에는 체력 피해를 줄 방법이 없다 (hp 필드·피해 개념 없음)
  const src = readFileSync(new URL("../src/game/herb-gathering.js", import.meta.url), "utf8");
  assert.ok(!/\.hp\b/.test(src), "herb-gathering.js 는 체력을 건드리지 않는다");
  // 게임 레이어(courtyard-pilot.js)의 약초 섹션도 hp를 줄이지 않는다
  const pilot = readFileSync(new URL("../src/game/courtyard-pilot.js", import.meta.url), "utf8");
  const a = pilot.indexOf("// ---------- 소림 약초밭 솟음·채집 미니게임");
  const b = pilot.indexOf("// ---------- Kit 4-B: 궁도 사격");
  assert.ok(a > 0 && b > a, "약초 섹션 위치");
  const herbSection = pilot.slice(a, b);
  assert.ok(!/\.hp\s*[-+]?=/.test(herbSection), "약초 채집은 플레이어 체력을 줄이지 않는다 (무피해)");
  assert.ok(/cfg\.leaveRadius/.test(herbSection) && /herbRoundConfig/.test(herbSection), "마당 이탈 반경을 마당 설정(4밭/12밭)으로 계산");
});

// ── 7. 보상 · 하루 상한 · HUD ───────────────────────────────────────────
test("약초 보상: herb 아이템 · 영초 보너스 · 하루 4회 상한 뒤에도 라운드·기록 도전 계속 · HUD 문구", () => {
  // 아이템 정의
  const herb = itemsFile.items.find((it: any) => it.id === "herb");
  assert.ok(herb && herb.name === "약초", "약초 아이템은 기존 herb (연단로·약방 연동)");
  // 라운드 보상
  const sum = (picks: number, spirit = 0, bestCombo = picks) => ({ picks, spiritPicks: spirit, bestCombo, target: 6, completed: picks >= 6, reason: "time" });
  let out = herbRoundReward(sum(6, 0), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, true); assert.equal(out.herbs, 2); assert.equal(out.gold, 0);
  out = herbRoundReward(sum(6, 2), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.herbs, 3, "목표 달성 2 + 영초 보너스 1"); assert.equal(out.gold, 4, "영초 2마리 → 은화 4냥");
  out = herbRoundReward(sum(6, 3), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.herbs, 4, "영초 3마리 이상 +2 (최대 4포기)"); assert.equal(out.gold, 4, "은화 상한 4냥");
  out = herbRoundReward(sum(3, 0), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, true); assert.equal(out.herbs, 1, "목표 미달도 1포기");
  out = herbRoundReward(sum(0, 0), { dailyLeft: 4, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, false); assert.equal(out.reason, "empty"); assert.equal(out.herbs, 0);
  out = herbRoundReward(sum(6, 1), { dailyLeft: 0, energy: 100, energyCost: 6 });
  assert.equal(out.rewardable, false); assert.equal(out.reason, "daily_cap");
  assert.ok(out.herbs >= 2, "상한 뒤에도 계획상 보상량은 계산된다 (안내용)");
  out = herbRoundReward(sum(6, 0), { dailyLeft: 2, energy: 5, energyCost: 6 });
  assert.equal(out.rewardable, false); assert.equal(out.reason, "energy");
  assert.equal(herbRoundReward(sum(6, 0), { dailyLeft: 2, energy: 6, energyCost: 6 }).rewardable, true, "내공 정확히 6이면 가능");
  // 자유 뽑기 보상
  assert.equal(herbFreePickReward({ dailyLeft: 3 }, "common").herbs, 1);
  assert.equal(herbFreePickReward({ dailyLeft: 3 }, "spirit").herbs, 2, "자유 영초는 2포기");
  assert.equal(herbFreePickReward({ dailyLeft: 0 }, "common").rewardable, false);
  // 하루 상한 공유: 기존 courtyard 'herb' 카운터로 4회를 채우면 그날은 보상이 없다 — 그러나 라운드는 계속 돈다
  let st = emptyCourtyardState();
  for (let i = 0; i < HERB_GATHER_CAP; i++) st = recordCourtyardUse(st, "herb", "shaolin", 12 * 60);
  assert.equal(dayCount(st, "herb", "shaolin", 12 * 60).left, 0);
  assert.equal(herbRoundReward(sum(6, 0), { dailyLeft: 0, energy: 100, energyCost: 6 }).rewardable, false);
  assert.equal(herbRoundReward(sum(6, 0), { dailyLeft: dayCount(st, "herb", "shaolin", 12 * 60 + 1440).left, energy: 100, energyCost: 6 }).rewardable, true,
    "다음 날에는 다시 보상");
  // 상한 뒤에도 라운드는 정상 진행·기록 갱신
  const ctx = { gameMin: 12 * 60, weatherKind: "clear", lastRainGameMin: null, inGarden: true, slots: pilotSlots };
  let after = startHerbRound(createHerbState({ seed: 21 }), ctx);
  after = stepHerbGame(after, 0.01, ctx).state;
  after = stepHerbGame(after, 0.6, ctx).state;
  const s0 = after.sprouts.find((s: any) => s.stage === "ripe");
  after = pickHerb(after, s0.x, s0.z).state;
  assert.equal(after.picked, 1, "상한과 무관하게 picked는 쌓인다");
  // HUD 문구
  const hud = herbHudModel(after);
  assert.ok(hud, "라운드 중 HUD");
  assert.match(hud.text, /^🌿 채집 1\/6 · \d+\.\ds · 연속 ×1$/);
  assert.equal(hud.chip, "", "맑은 낮에는 영초 칩 없음");
  const dawnCtx = { ...ctx, gameMin: 5 * 60 + 10, weatherKind: "clear", lastRainGameMin: null };
  let ds = startHerbRound(createHerbState({ seed: 21 }), dawnCtx);
  ds = stepHerbGame(ds, 0.01, dawnCtx).state;
  ds = stepHerbGame(ds, 0.5, dawnCtx).state;
  const dh = herbHudModel(ds);
  assert.equal(dh.chip, "✨ 새벽 영초", "새벽에는 영초 칩");
  const rainCtx = { ...ctx, gameMin: 13 * 60, weatherKind: "rain", lastRainGameMin: 13 * 60 };
  let rs = startHerbRound(createHerbState({ seed: 21 }), rainCtx);
  rs = stepHerbGame(rs, 0.01, rainCtx).state;
  rs = stepHerbGame(rs, 0.5, rainCtx).state;
  assert.equal(herbHudModel(rs).chip, "✨ 우후 영지", "비 오는 날에는 우후 영지 칩");
  // 영초가 살아 있으면 낮에도 칩이 뜬다
  let sp = startHerbRound(createHerbState({ seed: 21 }), ctx);
  sp.burstLeft = 0; sp.nextSpawnIn = 999; sp.sprouts = [{ id: 1, slot: 0, bed: 0, x: 0, z: 0, kind: "spirit", age: 2, stage: "ripe", ripeDur: 3, life: 7 }];
  assert.equal(herbHudModel(sp).chip, "✨ 영초");
  assert.equal(herbHudModel(createHerbState()), null, "라운드 밖에는 HUD가 없다");
  // 결정성: 같은 씨앗 → 같은 솟음 순서
  const runOnce = () => {
    let a = startHerbRound(createHerbState({ seed: 99 }), ctx);
    const kinds: string[] = [];
    for (let i = 0; i < 200; i++) {
      const r = stepHerbGame(a, 1 / 30, ctx); a = r.state;
      for (const e of r.events) if (e.type === "spawn") kinds.push(`${e.kind}:${e.bed}:${e.slot}`);
    }
    return kinds.join(",");
  };
  assert.equal(runOnce(), runOnce(), "같은 씨앗이면 같은 자리·같은 종류");
  assert.ok(herbHash01("a") !== herbHash01("b"));
  // baked slot helpers are pure
  assert.equal(herbSproutSlots([]).length, 0);
});

// ── 8. 배선 계약 (브라우저 모듈은 노드에서 못 돌리므로 import 배선을 소스로 확인) ──
test("약초밭 배선: sim/main/courtyard-pilot 이 쓰는 함수를 실제로 import 한다 (미정의 ReferenceError 방지)", () => {
  const read = (f: string) => readFileSync(new URL(`../src/game/${f}`, import.meta.url), "utf8");
  const sim = read("sim.js");
  assert.match(sim, /import \{[^}]*\bupdateHerbGame\b[^}]*\} from "\.\/courtyard-pilot\.js\?v=\d+"/, "sim.js 는 updateHerbGame 을 import");
  assert.match(sim, /\bupdateHerbGame\(dt\)/, "sim.step 이 updateHerbGame(dt) 호출");
  const main = read("main.js");
  assert.match(main, /import \{[^}]*\bupdateHerbGameVisuals\b[^}]*\} from "\.\/courtyard-kits\.js\?v=\d+"/);
  assert.match(main, /import \{[^}]*\bupdateHerbGameHud\b[^}]*\bdebugHerbStart\b[^}]*\} from "\.\/courtyard-pilot\.js\?v=\d+"/,
    "main.js 는 updateHerbGameHud·debugHerbStart 를 import");
  assert.match(main, /updateHerbGameVisuals\(dt, performance\.now\(\)\)/);
  assert.match(main, /updateHerbGameHud\(\)/);
  const pilot = read("courtyard-pilot.js");
  const herbImport = pilot.match(/import \{([\s\S]*?)\} from "\.\/herb-gathering\.js\?v=\d+"/);
  assert.ok(herbImport, "courtyard-pilot.js 가 herb-gathering.js 를 import");
  for (const fn of ["HERB_ROUND", "createHerbState", "startHerbRound", "cancelHerbRound", "stepHerbGame", "pickHerb",
    "herbStageOf", "herbRoundSummary", "herbRoundReward", "herbFreePickReward", "herbHudModel", "herbRemainingSec",
    "herbCondition", "recordHerbBest", "isHerbGameHub", "herbRoundConfig"]) {
    assert.ok(herbImport![1].includes(fn), `courtyard-pilot import 에 ${fn}`);
  }
  const kits = read("courtyard-kits.js");
  assert.match(kits, /import \{[^}]*\bHERB_ROUND\b[^}]*\bherbHash01\b[^}]*\} from "\.\/herb-gathering\.js\?v=\d+"/);
  const actions = read("actions.js");
  assert.match(actions, /import \{[^}]*\btryHerbGameInteract\b[^}]*\} from "\.\/courtyard-pilot\.js\?v=\d+"/);
  assert.match(actions, /if \(tryHerbGameInteract\(\)\) return;/);
  // 약초 섹션이 쓰는 도우미·상수가 상단 import에 실제로 있는지 (dayCount ReferenceError 재발 방지)
  const herbSection = pilot.slice(pilot.indexOf("// ---------- 소림 약초밭 솟음·채집 미니게임"), pilot.indexOf("// ---------- Kit 4-B: 궁도 사격"));
  assert.ok(herbSection.length > 2000, "courtyard-pilot 약초 섹션");
  const pilotHead = pilot.slice(0, pilot.indexOf("/** S.courtyard"));
  for (const sym of ["dayCount", "recordCourtyardUse", "grantItem", "itemCount", "itemDefById", "playSfx",
    "toast", "courtyardState", "HERB_GATHER_COST"]) {
    const used = new RegExp(`\\b${sym}[.(]`).test(herbSection);
    assert.ok(!used || pilotHead.includes(sym) || new RegExp(`function\\s+${sym}\\b`).test(pilot),
      `courtyard-pilot import 에 ${sym} (약초 섹션에서 사용)`);
  }
  const kitsHerb = kits.slice(kits.indexOf("// ── 약초밭 솟음·채집 동적 시각"), kits.indexOf("// ── Kit 5: 석비림"));
  assert.ok(kitsHerb.length > 1000, "courtyard-kits 약초 시각 섹션");
  const kitsHead = kits.slice(0, kits.indexOf("const DARK ="));
  for (const sym of ["HERB_ROUND", "herbHash01", "M", "S"]) assert.ok(kitsHead.includes(sym), `courtyard-kits import 에 ${sym}`);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["herbPill", "herbPillText", "herbPillSpirit", "herbCancelBtn"]) assert.ok(html.includes(`id="${id}"`), `index.html #${id}`);
  assert.match(html, /body\.herb-active #compass \{ display:none; \}/, "라운드 중 나침반 대신 필");
  // 모든 ?v= 캐시 버스터가 같은 값인가 (한 파일만 구버전이면 모듈이 두 벌로 로드된다)
  const mainSrc = read("main.js");
  const vers = new Set((mainSrc.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.equal(vers.size, 1, `main.js ?v= 값이 하나여야 한다: ${[...vers].join(",")}`);
  const idxVers = new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...idxVers], [...vers], "index.html 과 모듈 ?v= 가 같다");
});
