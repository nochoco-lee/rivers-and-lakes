// 전 29거점 돌길(road) 발 접지 회귀 테스트 (2026-12-30 사용자 지시)
// "소림사 파일럿 너무 깔끔해! 같은 방식으로 소림사 평지 길 37개 포함 전 29개 거점
//  돌길 높이도 싹 맞춰서 발 접지 고쳐 줘!"
//
// 소림사 대웅보전 앞 파일럿(e83bd3d: 테라스 길 y 5.44→5.30 = 지면 5.38 - 0.08)을
// 전 거점에 같은 규칙으로 적용했다. 돌길 돌판은 충돌체가 없어 발끝은 충돌 지면
// (평지 0, 테라스는 받침 h + 윗판 0.14)에 선다. 렌더러(hub-layout.js)는 길 돌판·돌 띠를
// 데이터의 road.y 가 아니라 실제 지면(road-grounding.js)에서 -0.08 로 앉힌다.
//
// 규칙 (src/game/road-grounding.js 와 같은 식):
//   · 지면 = 길 중심이 드는 테라스의 윗면(h + 0.14) 중 가장 높은 것, 없으면 평지 0.
//     경사로는 넣지 않는다(곤륜 R7 처럼 길이 경사로 아래를 지나가는 곳이 있다).
//   · 돌판 윗면 = (지면 - 0.08) + 0.10 + layer * 0.018 = 지면 + 0.020 + layer * 0.018.
//     → layer 0 +2.0cm, layer 1 +3.8cm, layer 2 +5.6cm. [0.010, 0.065] 안이어야 한다.
//   · 소림사 테라스 길 22개는 파일럿 값 그대로: 윗면 5.400(층0)/5.418(층1), 5.38 대비 +2.0/+3.8cm.
//   · 평평한 연무장(arena, stage 없음) 바닥 돌판도 같은 지면 기준 +0.062 (겹친 길 최상층 +0.056 위).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ROAD_LAYER_LIFT, ROAD_GROUND_SINK, ROAD_TOP_ABOVE_BASE, TERRACE_TOP_LIFT,
  ROAD_CURB_CENTER_ABOVE_BASE, ARENA_FLOOR_TOP_ABOVE_GROUND, ARENA_FLOOR_THICKNESS,
  roadSurfaceLayers, terraceTopAt, roadGroundHeight, roadBaseY, roadVisualTop, roadTopOffset,
  arenaFloorCenterY, arenaRingY,
} from "../src/game/road-grounding.js";

const rawJson = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const data = JSON.parse(rawJson);
const layouts: any[] = data.layouts;

const MIN_OFFSET = 0.010;  // 지면과 z-fighting 나지 않는 최소 높이 (m)
const MAX_OFFSET = 0.065;  // 발끝이 파묻히지 않는 최대 높이 (m)
const TOP_TOL = 0.35;      // 데이터 road.y ↔ 테라스 윗면 허용 차 (no-floating-surfaces.test.ts 와 같음)
const EPS = 1e-6;

function roadsOf(layout: any) {
  const roads = layout.roads || [];
  const layers = roadSurfaceLayers(roads);
  return roads.map((road: any, i: number) => {
    const ground = roadGroundHeight(layout, road);
    const base = roadBaseY(layout, road);
    const top = roadVisualTop(layout, road, layers[i]);
    const offset = roadTopOffset(layout, road, layers[i]);
    return { road, layer: layers[i], ground, base, top, offset, index: i };
  });
}
const round4 = (v: number) => Math.round(v * 1e4) / 1e4;
// 길 중심이 드는 테라스(들)의 윗면 — 테스트가 독립적으로 계산한 지면.
function independentGround(layout: any, road: any) {
  let g = 0;
  for (const el of layout.elements || []) {
    if (el.kind !== "terrace") continue;
    const w = el.w ?? 34, d = el.d ?? 6;
    if (Math.abs(road.x - el.x) <= w / 2 + EPS && Math.abs(road.z - el.z) <= d / 2 + EPS)
      g = Math.max(g, (el.h ?? 3) + 0.14);
  }
  return g;
}

test("돌길 접지 상수: 지면 -0.08 → 돌판 윗면 +0.020/+0.038/+0.056 (파일럿과 같은 식)", () => {
  assert.equal(ROAD_LAYER_LIFT, 0.018);
  assert.equal(ROAD_GROUND_SINK, 0.08);
  assert.equal(ROAD_TOP_ABOVE_BASE, 0.10);
  assert.equal(TERRACE_TOP_LIFT, 0.14);
  // 돌 띠 중심 = roadY + 0.08 + lift(0.03 + layer*0.018) → 지면 + 0.03 + layer*0.018;
  // 윗면 = 지면 + 0.08 (돌판 layer0 +0.02 보다 6cm 위 경계석), 밑면 = 지면 - 0.02 (지면에 2cm 박힘)
  const CURB_LIFT = 0.03;
  assert.equal(round4(ROAD_CURB_CENTER_ABOVE_BASE - ROAD_GROUND_SINK + CURB_LIFT - 0.05), -0.02);
  assert.equal(round4(ROAD_CURB_CENTER_ABOVE_BASE - ROAD_GROUND_SINK + CURB_LIFT + 0.05), 0.08);
  assert.equal(round4(ROAD_TOP_ABOVE_BASE - ROAD_GROUND_SINK), 0.02);
  assert.equal(round4(ROAD_TOP_ABOVE_BASE - ROAD_GROUND_SINK + ROAD_LAYER_LIFT), 0.038);
  assert.equal(round4(ROAD_TOP_ABOVE_BASE - ROAD_GROUND_SINK + 2 * ROAD_LAYER_LIFT), 0.056);
});

test("전 29개 거점 모든 돌길(405개): 돌판 윗면이 충돌 지면 +0.020~+0.056m 안이다", () => {
  assert.equal(layouts.length, 29, "거점 29곳");
  let total = 0;
  const bad: string[] = [];
  const byLayer: Record<number, number> = {};
  const hubsWithRoads = new Set<string>();
  for (const layout of layouts) {
    const rows = roadsOf(layout);
    if (!rows.length) continue;
    hubsWithRoads.add(layout.id);
    for (const r of rows) {
      total++;
      byLayer[r.layer] = (byLayer[r.layer] || 0) + 1;
      const wantGround = independentGround(layout, r.road);
      const wantOffset = round4(0.020 + r.layer * ROAD_LAYER_LIFT);
      if (Math.abs(r.ground - wantGround) > EPS)
        bad.push(`${layout.id} road[${r.index}] 지면 ${r.ground} ≠ 독립 계산 ${wantGround}`);
      if (Math.abs(r.offset - wantOffset) > EPS)
        bad.push(`${layout.id} road[${r.index}] 오프셋 ${r.offset} ≠ ${wantOffset}`);
      if (r.offset < MIN_OFFSET - EPS || r.offset > MAX_OFFSET + EPS)
        bad.push(`${layout.id} road[${r.index}] 오프셋 ${r.offset.toFixed(4)} 범위 밖 [${MIN_OFFSET}, ${MAX_OFFSET}]`);
      if (Math.abs(r.base - (wantGround - ROAD_GROUND_SINK)) > EPS)
        bad.push(`${layout.id} road[${r.index}] base ${r.base} ≠ 지면-0.08 ${wantGround - ROAD_GROUND_SINK}`);
      // 길 중심이 테라스 위면 데이터 road.y 도 테라스 윗면 근처여야 한다(부유 바닥 테스트와 같은 전제)
      const y = r.road.y ?? 0;
      if (wantGround > 0.1) {
        if (y <= 0.1) bad.push(`${layout.id} road[${r.index}] 테라스 위인데 road.y=${y}`);
        if (Math.abs(y - wantGround) > TOP_TOL + EPS)
          bad.push(`${layout.id} road[${r.index}] road.y=${y} ↔ 테라스 윗면 ${wantGround} 차 > ${TOP_TOL}`);
      } else if (y > 0.1) {
        bad.push(`${layout.id} road[${r.index}] 평지인데 road.y=${y}`);
      }
    }
  }
  assert.equal(total, 405, "돌길 405개 (29곳 전수)");
  assert.ok(hubsWithRoads.size >= 29, `길이 있는 거점 ${hubsWithRoads.size}`);
  assert.ok((byLayer[0] || 0) > 100 && (byLayer[1] || 0) > 50 && (byLayer[2] || 0) > 0,
    `층 분포 ${JSON.stringify(byLayer)}`);
  assert.deepEqual(bad, [], `돌길 접지 위반 ${bad.length}건`);
});

test("특수 길 예외 없음: groundY 로 지면을 덮어쓴 길 0개 (다리·고가 길 없음)", () => {
  const special: string[] = [];
  for (const layout of layouts)
    for (const r of layout.roads || [])
      if (r.groundY !== undefined) special.push(`${layout.id} (${r.x},${r.z}) groundY=${r.groundY}`);
  assert.deepEqual(special, [], `특수 지면 지정 길 ${special.length}건 — 생기면 테스트에 근거를 적어라`);
});

test("소림사 회귀: 테라스 길 22개는 5.400/5.418m 그대로 (이중 하강 없음), 평지 길 37개도 접지", () => {
  const shaolin = layouts.find((l: any) => l.id === "shaolin");
  assert.ok(shaolin, "소림사 레이아웃");
  const rows = roadsOf(shaolin);
  const onTerrace = rows.filter((r: any) => r.ground > 0.1);
  const flat = rows.filter((r: any) => r.ground <= 0.1);
  assert.equal(onTerrace.length, 22, "소림사 테라스 길 22개");
  assert.equal(flat.length, 37, "소림사 평지 길 37개");
  assert.equal(rows.length, 59, "소림사 길 59개");
  // 테라스 윗면 5.38 (h 5.24 + 0.14)
  const terr = shaolin.elements.find((e: any) => e.kind === "terrace");
  assert.equal(round4(terr.h + TERRACE_TOP_LIFT), 5.38);
  const tops = onTerrace.map((r: any) => round4(r.top)).sort((a: number, b: number) => a - b);
  const layers = new Set(onTerrace.map((r: any) => r.layer));
  assert.deepEqual([...layers].sort(), [0, 1], "테라스 길 층 0·1 (11개씩)");
  assert.equal(tops.filter((t: number) => t === 5.40).length, 11, "층0 윗면 5.400m 11개");
  assert.equal(tops.filter((t: number) => t === 5.418).length, 11, "층1 윗면 5.418m 11개");
  for (const r of onTerrace) {
    assert.equal(r.road.y, 5.3, `테라스 길 데이터 y 5.3 유지 (${r.road.x},${r.road.z})`);
    assert.ok(r.offset >= 0.0195 && r.offset <= 0.0385, `테라스 길 오프셋 ${r.offset}`);
    assert.ok(r.top > 5.38 && r.top <= 5.42, `테라스 윗면과 간격 ${r.top}`);
  }
  // 평지 길: y=0 이하 지면 위 +2.0~3.8cm (10cm 파묻힘 해소)
  for (const r of flat) {
    assert.equal(r.ground, 0);
    assert.ok(r.layer <= 1, `소림사 평지 길 층 ${r.layer}`);
    assert.ok(r.offset >= 0.0195 && r.offset <= 0.0385, `평지 길 오프셋 ${r.offset}`);
    assert.ok(r.top > 0.01 && r.top <= 0.04, `평지 길 윗면 ${r.top}`);
  }
});

test("고가 테라스 거점: 화산·무당·아미·곤륜·공동·점창·마교 본산 등 테라스 길이 각 테라스 윗면에 앉는다", () => {
  const sects = ["huashan", "wudang", "emei", "kunlun", "kongtong", "qingcheng", "diancang", "magyo_hq", "wuhan", "chongqing"];
  let checked = 0, elevated = 0;
  const bad: string[] = [];
  for (const id of sects) {
    const layout = layouts.find((l: any) => l.id === id);
    assert.ok(layout, `${id} 레이아웃`);
    for (const r of roadsOf(layout)) {
      checked++;
      const g = r.ground;
      if (g <= 0.1) continue; // 평지 길은 위 시험에서 검사
      elevated++;
      const y = r.road.y ?? 0;
      if (y <= 0.1) bad.push(`${id} (${r.road.x},${r.road.z}) 테라스 길인데 y=${y}`);
      // 지면(테라스 윗면) - 0.08 + 0.10 + layer*0.018
      if (round4(r.top - g) !== round4(0.020 + r.layer * ROAD_LAYER_LIFT))
        bad.push(`${id} (${r.road.x},${r.road.z}) top-ground=${(r.top - g).toFixed(4)}`);
      if (r.top - g > MAX_OFFSET + EPS || r.top - g < MIN_OFFSET - EPS)
        bad.push(`${id} (${r.road.x},${r.road.z}) 간격 ${(r.top - g).toFixed(4)}`);
    }
  }
  assert.ok(checked >= 146, `테라스 거점 길 ${checked}개`);
  assert.equal(elevated, 75, `테라스 위 길 ${elevated}개 (화산19·무당19·아미5·곤륜6·공동12·점창11·마교3)`);
  assert.deepEqual(bad, [], `테라스 길 접지 위반 ${bad.length}건`);
});

test("평지 대도시(항주·낙양·개봉·소주·성도·무한·중경·제남 등): 지면 0 기준 윗면 +0.020~+0.056m", () => {
  const cities = layouts.filter((l: any) => (l.roads || []).length > 0 && !(l.elements || []).some((e: any) => e.kind === "terrace"));
  assert.ok(cities.length >= 12, `테라스 없는 평지 거점 ${cities.length}`);
  let n = 0;
  for (const layout of cities) {
    for (const r of roadsOf(layout)) {
      n++;
      assert.equal(r.ground, 0, `${layout.id} (${r.road.x},${r.road.z}) 지면 0`);
      assert.equal(round4(r.offset), round4(0.020 + r.layer * ROAD_LAYER_LIFT), `${layout.id} 오프셋`);
      assert.ok(r.top > 0.01 && r.top <= 0.0565, `${layout.id} 윗면 ${r.top}`);
    }
  }
  assert.ok(n >= 200, `평지 길 ${n}개`);
});

test("평평한 연무장 바닥: 지면 +0.062 (겹친 길 최상층 +0.056 위, 발끝 +0.065 이하)", () => {
  assert.ok(ARENA_FLOOR_TOP_ABOVE_GROUND > 0.056, "겹친 길 최상층 +0.056 보다 위");
  assert.ok(ARENA_FLOOR_TOP_ABOVE_GROUND <= MAX_OFFSET, "발 파묻힘 한도 이하");
  let n = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    for (const el of layout.elements || []) {
      if (el.kind !== "arena" || el.stage) continue; // stage 있는 비무대는 arena-kit 이 따로 만든다
      n++;
      const g = terraceTopAt(layout, el.x, el.z);
      const top = arenaFloorCenterY(layout, el) + ARENA_FLOOR_THICKNESS / 2;
      const bot = arenaFloorCenterY(layout, el) - ARENA_FLOOR_THICKNESS / 2;
      if (Math.abs(top - (g + ARENA_FLOOR_TOP_ABOVE_GROUND)) > EPS) bad.push(`${layout.id} arena top ${top}`);
      if (top - g <= 0.056 + EPS) bad.push(`${layout.id} arena 최상층 위가 아님 ${(top - g).toFixed(4)}`);
      if (top - g > MAX_OFFSET + EPS) bad.push(`${layout.id} arena 오프셋 ${(top - g).toFixed(4)}`);
      if (bot >= g + 0.02) bad.push(`${layout.id} arena 밑면이 지면·길 위에 뜸 (${(bot - g).toFixed(4)})`);
      if (arenaRingY(layout, el) - top < 0.01) bad.push(`${layout.id} arena ring 이 바닥에 너무 가깝다`);
    }
  }
  assert.ok(n >= 20, `평평한 연무장 ${n}개`);
  assert.deepEqual(bad, [], `연무장 바닥 접지 위반 ${bad.length}건`);
});

test("렌더러 배선: hub-layout 이 데이터 road.y 대신 roadBaseY·arenaFloorCenterY 를 쓰고, 풀·미리보기도 지면 기준", () => {
  const hubLayout = readFileSync(new URL("../src/game/hub-layout.js", import.meta.url), "utf8");
  const groundDetail = readFileSync(new URL("../src/game/ground-detail.js", import.meta.url), "utf8");
  const wilderness = readFileSync(new URL("../src/game/hub-preview-plan.js", import.meta.url), "utf8");
  assert.match(hubLayout, /roadBaseY\(layout, road\.sourceRoad \|\| road\)/, "길 돌판 베이스 = roadBaseY");
  assert.match(hubLayout, /baseY \+ 0\.035 \+ lift/, "돌판 중심 = baseY + 0.035 + lift");
  assert.match(hubLayout, /baseY \+ ROAD_CURB_CENTER_ABOVE_BASE \+ lift/, "돌 띠 = baseY + 0.08 + lift");
  assert.doesNotMatch(hubLayout, /\(road\.y \?\? 0\) \+ 0\.035/, "데이터 road.y 로 돌판을 세우면 안 된다");
  assert.doesNotMatch(hubLayout, /\(road\.y \?\? 0\) \+ 0\.08 \+ lift/, "데이터 road.y 로 돌 띠를 세우면 안 된다");
  assert.match(hubLayout, /arenaFloorCenterY\(layout, el\)/, "연무장 바닥 = arenaFloorCenterY");
  assert.match(hubLayout, /arenaRingY\(layout, el\)/, "연무장 ring = arenaRingY");
  assert.match(groundDetail, /roadGroundHeight\(layout, road\)/, "바닥 디테일 y = 지면");
  assert.doesNotMatch(groundDetail, /road\.y \|\| 0/, "바닥 디테일이 데이터 road.y 를 쓰면 안 된다");
  assert.match(wilderness, /terraceTopAt\(layout, road\.x, road\.z\)/, "거점 미리보기 길도 지면 기준");
});
