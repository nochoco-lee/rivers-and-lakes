// 2027-01-02 PR #101 후속 발견 버그 3종 회귀 테스트 (전 29거점 전수 기준)
//  1) 대로 2층 주루(two-story) 상층 콜라이더 bottom 누락 → 1층 실내 전체 막힘 (8도시)
//  2) 실내 가구·소품 충돌체 관통 NPC — 낮은 단상(대청 0.22·제단 0.34)은 걷는 step 발판으로,
//     나머지 가구·소품은 스폰 시 같은 층 빈 자리로 비킨다 (clearNpcSpawnSpot)
//  3) 운하 물구역과 겹친 열린 전각 실내(성도 6·개봉 3·제남 1)에서 플레이어가 수영으로 가라앉음
//     — 물구역에서 전각 발자국을 도려내고(carveWaterZonesByRects), 수면보다 높은 지지면은 dry 로 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  avenueBuildingPlan, avenueBuildingPart, TWO_STORY_UPPER_LIFT, TWO_STORY_UPPER_H, TWO_STORY_ROOF_TOP,
} from "../src/game/luoyang-buildings.js";
import { avenueThemeFor, LUOYANG_THEME, CITY_AVENUE_ALL_HUBS } from "../src/game/city-themes.js";
import { carveWaterZonesByRects, resolveCollidersFrom } from "../src/game/collision-core.js";
import { waterStateAt, WATER_DRY_FLOOR_MARGIN } from "../src/game/water-state.js";
import { NPC_SPOT_CLEARANCE, NPC_SPOT_SEARCH_MAX } from "../src/game/npc-grounding-rules.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const data = JSON.parse(read("../data/hub-layouts.json"));
const layouts: any[] = data.layouts;
const byId = (id: string) => layouts.find((l) => l.id === id);
const themeOf = (id: string) => (id === "luoyang" ? LUOYANG_THEME : avenueThemeFor(id));
const round2 = (v: number) => Math.round(v * 100) / 100;

// ── 버그 1: two-story 상층 콜라이더에 bottom ──────────────────────────────
test("버그1: 8개 대로도시 모든 two-story 상층 콜라이더에 bottom(옥상 위 시작 높이)이 있어 1층 실내가 열린다", () => {
  let totalTwoStory = 0;
  for (const id of CITY_AVENUE_ALL_HUBS) {
    const L = byId(id), th = themeOf(id);
    assert.ok(L && th, `${id} 레이아웃·테마`);
    const bp = avenueBuildingPlan(L, th);
    const part = avenueBuildingPart(bp, th);
    const twoStory = bp.buildings.filter((b: any) => b.variant === "two-story");
    totalTwoStory += twoStory.length;
    const boxes = part.colliders.filter((c: any) => c.type === "box");
    assert.equal(boxes.length, twoStory.length, `${id}: two-story 건물 수만큼 상층 콜라이더`);
    for (const b of twoStory) {
      const cy = Math.sin(b.rot);
      const zc = -b.d * 0.03;
      const cx = b.x + zc * cy, cz = b.z + zc * Math.cos(b.rot);
      const c: any = boxes.find((x: any) => Math.abs(x.x - cx) < 0.02 && Math.abs(x.z - cz) < 0.02);
      assert.ok(c, `${id} ${b.sign || b.key}: two-story 상층 콜라이더 존재`);
      const bottom = round2(b.baseY + b.h + TWO_STORY_UPPER_LIFT);
      const top = round2(b.baseY + b.h + TWO_STORY_UPPER_LIFT + TWO_STORY_UPPER_H + TWO_STORY_ROOF_TOP);
      assert.equal(c.bottom, bottom, `${id} ${b.sign || b.key}: bottom = 옥상 위 y0`);
      assert.equal(c.top, top, `${id} ${b.sign || b.key}: top 불변`);
      // 1층 실내(마루 baseY+0.24)에서 머리 위로 bottom 까지 2.5m 이상 여유 — 1층 통행을 막지 않는다
      assert.ok(c.bottom - (b.baseY + 0.24) >= 2.5, `${id} ${b.sign || b.key}: 1층 머리 여유 ${(c.bottom - b.baseY).toFixed(2)}m`);
    }
    // bottom 이 없는 상층 박스(옛 막힘 원인)가 남아 있지 않다
    assert.equal(boxes.filter((c: any) => c.bottom == null).length, 0, `${id}: bottom 없는 상층 박스 0`);
  }
  assert.ok(totalTwoStory >= 100, `8도시 two-story 건물 ${totalTwoStory}채`);
  // 런타임 배선: luoyang-pilot collidersOf 가 bottom 을 addCollider 로 넘긴다
  const pilot = read("../src/game/luoyang-pilot.js");
  assert.match(pilot, /addCollider\(c\.x, c\.z, c\.w, c\.d, c\.top, c\.bottom != null \? \{ bottom: c\.bottom \} : \{\}\)/);
  // runtime collider(bottom) 판정: 1층 발끝에서는 통과, 옥상 높이에서는 막힘
  const cols: any[] = [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 7.75, bottom: 4.35 }];
  const low = { x: 0, z: 0 }, roof = { x: 0, z: 0 };
  resolveCollidersFrom(cols, [], low, 0.42, 0.24);
  assert.deepEqual(low, { x: 0, z: 0 }, "1층(발끝 0.24)에서 상층 콜라이더가 막지 않는다");
  resolveCollidersFrom(cols, [], roof, 0.42, 4.35);
  assert.notDeepEqual(roof, { x: 0, z: 0 }, "옥상 높이(발끝 4.35)에서는 상층 몸체가 막는다 (2층 발코니 밖으로 못 나감)");
});

// ── 버그 2: 단상 걷기 발판 · 스폰 충돌체 회피 ─────────────────────────────
test("버그2: 대청·제단 낮은 단상은 step 발판 + step 충돌체로 등록한다 (걸어 올라서고 NPC 가 그 위에 선다)", () => {
  const interiors = read("../src/game/hub-interiors.js");
  const tmpl = read("../src/game/hub-templates.js");
  // 허용 범위 안의 낮은 단상 두 곳(대청 0.22 · 제단 0.34)이 dais 헬퍼를 쓴다
  assert.match(interiors, /const dais = \(lx, lz, lw, ld, lh, color\) => \{\n\s+box\(lw, lh, ld, color, lx, CY \+ lh \/ 2, lz\);\n\s+colLocal\(lx, lz, lw, ld, CY \+ lh, \{ step: true \}\);\n\s+if \(platLocal\) platLocal\(lx, lz, lw, ld, CY \+ lh\);\n\s+\};/);
  assert.match(interiors, /dais\(0, daisZ, altarW \+ 1\.2, 2\.1, 0\.34, STONE\);/);
  assert.match(interiors, /dais\(0, -d \/ 2 \+ 1\.7, deskW \+ 0\.9, 1\.7, 0\.22, STONE\);/);
  // 단상 높이는 STEP_UP(0.42) 이하 → 걸어 올라선다 (플레이어·NPC 공통)
  assert.ok(0.22 <= 0.42 && 0.34 <= 0.42, "단상 높이 ≤ 걷기 단차");
  // hub-templates openBuilding 이 platLocal(step 플랫폼)을 buildInterior 로 넘긴다
  assert.match(tmpl, /const colLocal = \(lx, lz, lw, ld, top, opts\) => \{/);
  assert.match(tmpl, /const platLocal = \(lx, lz, lw, ld, top\) => \{/);
  assert.match(tmpl, /addPlatform\(wx, wz, swap \? ld : lw, swap \? lw : ld, baseY \+ top, \{ step: true \}\);/);
  assert.match(tmpl, /buildInterior\(\{ w, d, h: hWall, facility, signText, WOODC, DARK, accent, colLocal, platLocal, open: true \}\);/);
});

test("버그2: 스폰이 가구·소품 충돌체 속이면 같은 층·같은 건물 안 빈 자리로 비킨다 (makeNpc·placeNpcAtSchedule)", () => {
  const chars = read("../src/game/characters.js");
  const sched = read("../src/game/schedule.js");
  const ng = read("../src/game/npc-grounding.js");
  assert.match(chars, /const clear = clearNpcSpawnSpot\(x, z, y, \{ openBuildings: S\.openBuildings \|\| \[\], salt: id \}\);/);
  assert.match(sched, /const clear = clearNpcSpawnSpot\(npc\.pos\.x, npc\.pos\.z, npc\.pos\.y, \{ openBuildings: S\.openBuildings \|\| \[\], salt: `\$\{npc\.id\}\|place` \}\);/);
  assert.match(ng, /export function clearNpcSpawnSpot\(x, z, y, opts = \{\}\) \{/);
  assert.match(ng, /if \(!npcSpotBlockedMargin\(x, z, y, 0\)\) return null;/);
  assert.match(ng, /if \(openBuildingIndexAt\(openBuildings, nx, nz\) !== region\) continue;/);
  assert.match(ng, /if \(Math\.abs\(sup - y\) > NPC_SUPPORT_SNAP_MAX\) continue;/);
  assert.match(ng, /if \(npcInWater\(nx, nz, sup\)\) continue;/);
  assert.match(ng, /return find\(NPC_SPOT_CLEARANCE\) \|\| find\(NPC_SPOT_CLEARANCE \* 0\) \|\| null;/);
  assert.ok(NPC_SPOT_CLEARANCE > 0 && NPC_SPOT_CLEARANCE <= 0.3, "몸 반경 여유");
  assert.ok(NPC_SPOT_SEARCH_MAX >= 3.0, "성문 누각(4.48m) 밖까지 탐색");
  // 원거리 추상 통근도 매번 충돌을 풀어 가구·소품·성문 누각 속을 지나가지 않는다
  const sim = read("../src/game/sim.js");
  assert.ok(sim.includes("resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), n.pos.y);"));
  assert.ok(!sim.includes("if (distP <= 105) resolveColliders(n.pos,"), "먼 NPC 충돌 해소 생략 제거");
});

// ── 버그 3: 운하 ∩ 열린 전각 ─────────────────────────────────────────────
const canalRectsOf = (L: any) => (L.elements || []).filter((e: any) => e.kind === "canal").map((e: any) => ({
  minX: e.x - (e.w || 7) / 2, maxX: e.x + (e.w || 7) / 2,
  minZ: e.z - (e.d || 60) / 2, maxZ: e.z + (e.d || 60) / 2,
}));
const openHallRectsOf = (L: any) => (L.elements || []).filter((e: any) => e.kind === "hall" && e.sign && e.open !== false).map((e: any) => {
  const rot = e.rotationY || 0, swap = Math.abs(Math.round(Math.sin(rot))) === 1;
  const w = e.w || 8, d = e.d || 6;
  return { sign: e.sign, minX: e.x - (swap ? d : w) / 2, maxX: e.x + (swap ? d : w) / 2,
    minZ: e.z - (swap ? w : d) / 2, maxZ: e.z + (swap ? w : d) / 2 };
});
const overlapArea = (a: any, b: any) => Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)) *
  Math.max(0, Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ));

test("버그3: 운하 물구역에 걸친 열린 전각은 전 29거점에서 성도 6·개봉 3·제남 1 총 10채다", () => {
  const found: Record<string, number> = {};
  for (const L of layouts) {
    const canals = canalRectsOf(L);
    if (!canals.length) continue;
    for (const b of openHallRectsOf(L))
      for (const c of canals) if (overlapArea(b, c) > 0.01) { found[L.id] = (found[L.id] || 0) + 1; break; }
  }
  assert.deepEqual(found, { chengdu: 6, kaifeng: 3, jinan: 1 });
});

test("버그3: 물구역에서 열린 전각 발자국을 도려내면 전 29거점 남은 겹침이 0이다", () => {
  for (const L of layouts) {
    const canals = canalRectsOf(L);
    if (!canals.length) continue;
    const zones = carveWaterZonesByRects(canals.map((c: any) => ({ ...c, surfaceY: 0.06, depth: 1.4 })), openHallRectsOf(L));
    for (const b of openHallRectsOf(L)) for (const z of zones)
      assert.ok(overlapArea(b, z) <= 1e-6, `${L.id} ${b.sign}: 물구역이 전각 안에 남음`);
    // 도려내도 물 면적은 보존된다 (전 29거점)
    const area = (rs: any[]) => rs.reduce((a, r) => a + (r.maxX - r.minX) * (r.maxZ - r.minZ), 0);
    assert.ok(Math.abs(area(zones) + openHallRectsOf(L).reduce((a: number, b: any) => a + canals.reduce((aa: number, c: any) => aa + overlapArea(b, c), 0), 0) - area(canals)) < 1e-3,
      `${L.id}: 도려낸 물 면적 보존`);
  }
  // 런타임 배선: hub-layout 이 열린 전각 발자국으로 물구역을 도려낸다
  const hub = read("../src/game/hub-layout.js");
  assert.match(hub, /const carved = carveWaterZonesByRects\(waterZones,\s*S\.openBuildings\.map\(\(b\) => \(\{ minX: b\.minX, maxX: b\.maxX, minZ: b\.minZ, maxZ: b\.maxZ \}\)\)\);/);
  assert.match(hub, /waterZones\.length = 0; waterZones\.push\(\.\.\.carved\);/);
});

test("버그3: carveWaterZonesByRects — 가운데 절단·가장자리 절단·무겹침·회전/원형 물 불변", () => {
  const base = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, surfaceY: 5.24, depth: 1.4 };
  // 전각이 물 한가운데를 가로지르면 좌우 + 위/아래 최대 4조각
  const mid = carveWaterZonesByRects([base], [{ minX: -2, maxX: 2, minZ: -8, maxZ: 8 }]);
  assert.equal(mid.length, 4);
  for (const z of mid) assert.equal(overlapArea(z, { minX: -2, maxX: 2, minZ: -8, maxZ: 8 }), 0);
  // 물 왼쪽 가장자리에 걸치면 오른쪽 조각 + 위/아래(겹침 x 범위) 3조각
  const edge = carveWaterZonesByRects([base], [{ minX: -12, maxX: -5, minZ: -2, maxZ: 2 }]);
  assert.equal(edge.length, 3);
  assert.ok(edge.every((z: any) => overlapArea(z, { minX: -12, maxX: -5, minZ: -2, maxZ: 2 }) === 0));
  // 겹침 없으면 원본 그대로(값 동일)
  assert.deepEqual(carveWaterZonesByRects([base], [{ minX: 20, maxX: 30, minZ: 20, maxZ: 30 }]), [base]);
  // 회전·원형 물구역은 건드리지 않는다
  const rot = { ...base, rot: { cx: 0, cz: 0, halfW: 5, halfL: 5, sin: 0, cos: 1 } };
  const circ = { ...base, circle: { cx: 0, cz: 0, r: 5 } };
  assert.deepEqual(carveWaterZonesByRects([rot, circ], [{ minX: -2, maxX: 2, minZ: -2, maxZ: 2 }]), [rot, circ]);
});

test("버그3: 수면보다 높은 지지면(마루·기단) 위는 dry — 수면 아래·공중·깊은 물은 기존 규칙 유지", () => {
  const zone = { surfaceY: 5.24, depth: 1.4 };
  // 전각 마루(수면 +0.18) 위: groundY 가 수면보다 높으면 dry
  const floor = waterStateAt(zone, { feetY: 5.42, groundY: 5.42 });
  assert.equal(floor.mode, "dry");
  assert.equal(floor.feetY, null);
  assert.ok(0.18 > WATER_DRY_FLOOR_MARGIN);
  // 운하 바닥(groundY 5.18 < 수면): 수영 그대로 (가라앉음 0.85m)
  const deep = waterStateAt(zone, { feetY: 5.24, groundY: 5.18 });
  assert.equal(deep.mode, "swim");
  assert.ok(Math.abs(deep.feetY - (5.24 - 0.85)) < 1e-9);
  // 지지면이 수면과 같거나 5cm 안이면 여전히 물
  assert.equal(waterStateAt(zone, { feetY: 5.24, groundY: 5.28 }).mode, "swim");
  // groundY 미전달 호출(기존 계약)은 예전과 같다
  assert.equal(waterStateAt(zone, { feetY: 5.24 }).mode, "swim");
  // 다리 상판·부두처럼 수면보다 0.3m 넘게 높은 발끝은 groundY 없이도 dry (기존 규칙)
  assert.equal(waterStateAt(zone, { feetY: 5.6 }).mode, "dry");
  // sim 이 두 곳(도약 충전 판정·이동 감속)에도 지지면을 넘긴다
  const sim = read("../src/game/sim.js");
  assert.ok(sim.includes("const swimmingNow = waterStateAt(chargeWater, { feetY: p.pos.y,\n    groundY: groundHeight(p.pos.x, p.pos.z, p.pos.y) }).mode === \"swim\";"));
  assert.ok(sim.includes("groundY: groundHeight(p.pos.x, p.pos.z, p.pos.y), waterWalk: onWaterWalk }).speedFactor;"));
});

test("버그3: 걷기 단차 경사로(문 앞 계단·문턱)는 수영 중에도 밀어내지 않는다 (운하 위 전각 문으로 들어가기)", () => {
  // step 경사로: 수영 발끝(수면 아래)보다 높아도 막지 않는다
  const stepRamp: any[] = [{ minX: -2, maxX: 2, minZ: -4, maxZ: -2, axis: "z", h0: 5.33, h1: 5.41, kind: "path", step: true }];
  const swimmer = { x: 0, z: -4.3 };
  resolveCollidersFrom([], stepRamp, swimmer, 0.42, 4.38);
  assert.equal(swimmer.z, -4.3, "step 경사로는 수영 중 문턱으로 들어가는 길을 막지 않는다");
  // step 이 아닌 비탈·다리 경사로는 기존처럼 밀어낸다
  const solidRamp: any[] = [{ ...stepRamp[0], step: false }];
  const blocked = { x: 0, z: -4.1 };
  resolveCollidersFrom([], solidRamp, blocked, 0.42, 4.38);
  assert.ok(blocked.z <= -4 - 0.42 + 1e-6 || blocked.z >= -2 + 0.42 - 1e-6 || blocked.x <= -2 - 0.42 + 1e-6 || blocked.x >= 2 + 0.42 - 1e-6,
    "일반 경사로는 수영 중 속이 찬 비탈로 밀어낸다");
  const core = read("../src/game/collision-core.js");
  assert.ok(core.includes("if (r.step) continue; // 걷기 단차 경사로(문 앞 계단·문턱)"));
});
