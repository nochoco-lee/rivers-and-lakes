// road-grounding.js — 거점 돌길(road)을 실제 충돌 지면에 앉히는 순수 계산 (THREE·DOM 없음 → 노드 테스트 가능)
// 2026-12-30: 소림사 대웅보전 앞 파일럿(e83bd3d)에서 검증한 "road.y = 지면 - 0.08" 규칙을
// 전 29개 거점에 적용한다. 돌길 돌판은 충돌체가 없어서 발끝은 충돌 지면(평지 0, 테라스는
// 받침 h + 윗판 0.14)에 선다. 돌판 윗면이 그 지면보다 2.0~5.6cm 만 위여야 발이 파묻히지 않는다.
//
//   돌판 : box(w, 0.07, d, y = roadY + 0.035 + lift), lift = 0.03 + layer * ROAD_LAYER_LIFT
//          → 윗면 = roadY + 0.10 + layer * ROAD_LAYER_LIFT
//   돌 띠: box(..., 0.10, ..., y = roadY + 0.08 + lift)
//          → roadY = 지면 - 0.08 이면 중심 = 지면 + 0.03 + layer*0.018,
//            윗면 = 지면 + 0.08 + layer*0.018, 밑면 = 지면 - 0.02 + layer*0.018 (지면에 2cm 박혀 뜨지 않음)
//   roadY = 지면 - ROAD_GROUND_SINK(0.08) 이면 layer 0 윗면 = 지면 + 0.020, layer 2 = 지면 + 0.056.
//
// 지면은 길 중심이 드는 테라스의 윗면 중 가장 높은 것, 없으면 평지 0 이다.
// 경사로(ramp)는 지면 계산에 넣지 않는다 — 곤륜 R7처럼 길이 경사로 '아래'를 지나가는 곳에서
// 길이 경사로 높이로 솟아 허공에 뜨기 때문. 지하/고가 같은 특수 길은 road.groundY 로 명시한다.
export const ROAD_LAYER_LIFT = 0.018;
export const ROAD_GROUND_SINK = 0.08;
export const ROAD_TOP_ABOVE_BASE = 0.10;   // roadY 기준 layer 0 돌판 윗면
export const ROAD_CURB_CENTER_ABOVE_BASE = 0.08; // roadY 기준 layer 0 돌 띠 중심 (두께 0.1)
export const TERRACE_TOP_LIFT = 0.14;      // 테라스 받침 h + 윗판 → 충돌·시각 윗면
// 연무장(비무대 아닌 평평한 arena) 바닥 돌판: 두께 0.1, 윗면을 지면 + 0.062 로 앉힌다.
// 겹친 길 최상층(+0.056)보다 0.6cm 위라 z-fighting 없고, 발 파묻힘은 6.2cm 로 줄어든다.
export const ARENA_FLOOR_TOP_ABOVE_GROUND = 0.062;
export const ARENA_FLOOR_THICKNESS = 0.1;

// 겹치는 길끼리 윗면이 같은 높이면 교차로에서 텍스처가 번갈아 이기며
// 깜빡인다(z-fighting). 겹침 그래프를 색칠해 길마다 층을 주고, 층마다
// 1.8cm씩 띄워 윗면을 분리한다 (현재 데이터 최대 3층).
export function roadSurfaceLayers(roads = []) {
  const layers = [];
  roads.forEach((road, i) => {
    const used = new Set();
    for (let j = 0; j < i; j++) {
      const other = roads[j];
      const overlap = Math.abs(road.x - other.x) < (road.w + other.w) / 2 &&
        Math.abs(road.z - other.z) < (road.d + other.d) / 2 &&
        Math.abs((road.y ?? 0) - (other.y ?? 0)) < 0.05;
      if (overlap) used.add(layers[j]);
    }
    let layer = 0;
    while (used.has(layer)) layer++;
    layers.push(layer);
  });
  return layers;
}
// (x, z) 를 덮는 테라스의 윗면(충돌·시각 동일) 중 가장 높은 것. 없으면 평지 0.
export function terraceTopAt(layout, x, z) {
  let g = 0;
  for (const el of layout?.elements || []) {
    if (el.kind !== "terrace") continue;
    const w = el.w ?? 34, d = el.d ?? 6;
    if (Math.abs(x - el.x) <= w / 2 + 1e-6 && Math.abs(z - el.z) <= d / 2 + 1e-6)
      g = Math.max(g, (el.h ?? 3) + TERRACE_TOP_LIFT);
  }
  return g;
}
// 길이 딛고 서는 충돌 지면 높이. 특수 길은 road.groundY 로 직접 지정한다.
export function roadGroundHeight(layout, road) {
  if (typeof road.groundY === "number" && Number.isFinite(road.groundY)) return road.groundY;
  return terraceTopAt(layout, road.x, road.z);
}
// 렌더러가 돌판·돌 띠·바닥 디테일에 쓰는 roadY (= 지면 - 0.08).
export function roadBaseY(layout, road) {
  return roadGroundHeight(layout, road) - ROAD_GROUND_SINK;
}
// 길의 실제 돌판 윗면 높이 (m).
export function roadVisualTop(layout, road, layer) {
  return roadBaseY(layout, road) + ROAD_TOP_ABOVE_BASE + layer * ROAD_LAYER_LIFT;
}
// 길 돌판 윗면이 발끝(지면)보다 얼마나 높은가 (m). 목표 0.020~0.056.
export function roadTopOffset(layout, road, layer) {
  return roadVisualTop(layout, road, layer) - roadGroundHeight(layout, road);
}
// 평평한 연무장 바닥 돌판 중심 y (두께 0.1 → 윗면 = 지면 + 0.062).
export function arenaFloorCenterY(layout, el) {
  return terraceTopAt(layout, el.x, el.z) + ARENA_FLOOR_TOP_ABOVE_GROUND - ARENA_FLOOR_THICKNESS / 2;
}
// 연무장 바닥 위 붉은 원 표시(ring) y — 바닥 윗면보다 1.8cm 위.
export function arenaRingY(layout, el) {
  return terraceTopAt(layout, el.x, el.z) + ARENA_FLOOR_TOP_ABOVE_GROUND + 0.018;
}
