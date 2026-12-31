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

// 운하(canal) 사각형 목록. 다리는 운하 요소의 bridges z 위치에 놓이고,
// 물 충돌도 다리 구간(±1.5m)만 비어 있다(hub-layout.js canal 케이스).
export function canalRects(layout) {
  return (layout?.elements || [])
    .filter((el) => el.kind === "canal")
    .map((el) => {
      const w = el.w || 7, d = el.d || 60;
      return { x: el.x, z: el.z, w, d,
        minX: el.x - w / 2, maxX: el.x + w / 2,
        minZ: el.z - d / 2, maxZ: el.z + d / 2,
        bridges: el.bridges && el.bridges.length ? [...el.bridges] : [el.z - 2] };
    });
}
export function pointInCanal(layout, x, z, margin = 0) {
  return canalRects(layout).some((c) =>
    x > c.minX + margin && x < c.maxX - margin &&
    z > c.minZ + margin && z < c.maxZ - margin);
}
// 축 정렬 사각형에서 다른 사각형을 빼고 남은 조각들(최대 4개).
// 서·동 조각은 원래 높이를 유지하고, 남·북 조각은 겹친 x 구간만 차지한다.
function subtractRect(rect, cut) {
  const minX = rect.x - rect.w / 2, maxX = rect.x + rect.w / 2;
  const minZ = rect.z - rect.d / 2, maxZ = rect.z + rect.d / 2;
  const ix0 = Math.max(minX, cut.minX), ix1 = Math.min(maxX, cut.maxX);
  const iz0 = Math.max(minZ, cut.minZ), iz1 = Math.min(maxZ, cut.maxZ);
  if (ix1 <= ix0 || iz1 <= iz0) return [rect];
  const out = [];
  const piece = (x0, x1, z0, z1) => {
    if (x1 - x0 > 1e-6 && z1 - z0 > 1e-6)
      out.push({ ...rect, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
  };
  piece(minX, ix0, minZ, maxZ);       // 서쪽
  piece(ix1, maxX, minZ, maxZ);       // 동쪽
  piece(ix0, ix1, minZ, iz0);         // 겹친 x 구간의 남쪽
  piece(ix0, ix1, iz1, maxZ);         // 겹친 x 구간의 북쪽
  return out;
}
// 길 하나를 운하 구간에서 끊은 조각들. 2026-12-31 사용자 제보:
// "다리가 있으면 밑에 도로는 끊겨야 할 것 같은데" — 길 사각형을 통째로
// 그리면 다리 아래로 더 넓은 포장 도로가 물 위를 가로질러 다리가 무의미해 보인다.
// 운하를 건너는 길은 양안에서 끝나고, 건넘은 다리 상판(폭 3m)이 잇는다.
// 회전된 길은 현재 데이터에 없어 그대로 둔다(사각형 차감이 성립하지 않음).
export function roadSegmentsCutAtCanals(layout, road) {
  if (road.rotationY) return [road];
  let segments = [road];
  for (const canal of canalRects(layout))
    segments = segments.flatMap((seg) => subtractRect(seg, canal));
  return segments;
}
// 운하 다리 z 목록: 데이터 bridges + 길이 운하를 건너는데 다리가 없는 지점.
// 남경(길 2개가 다리 없이 운하를 가로지름)·양주(양안 길이 마주 보는데 다리 없음)처럼
// 길이 끊긴 자리에 다리가 없으면 물 충돌에 막혀 건널 수 없는 길이 된다.
// 그런 지점에는 길 중심에 다리를 세워 양안 길을 잇는다.
export function canalBridgeZs(layout, canal) {
  const zs = [...canal.bridges];
  const nearBridge = (z) => zs.some((bz) => Math.abs(bz - z) <= 4.5);
  const roads = (layout?.roads || []).filter((r) => !r.rotationY &&
    r.z + r.d / 2 > canal.minZ && r.z - r.d / 2 < canal.maxZ);
  for (const r of roads) {
    const minX = r.x - r.w / 2, maxX = r.x + r.w / 2;
    if (minX < canal.minX && maxX > canal.maxX && !nearBridge(r.z)) zs.push(r.z);
  }
  for (const west of roads) {
    if (!(west.x - west.w / 2 < canal.minX && west.x + west.w / 2 >= canal.minX)) continue;
    const east = roads.find((r) => Math.abs(r.z - west.z) <= 1 &&
      r.x - r.w / 2 <= canal.maxX && r.x + r.w / 2 > canal.maxX);
    if (east && !nearBridge(west.z)) zs.push((west.z + east.z) / 2);
  }
  return zs.sort((a, b) => a - b);
}
// 레이아웃 전체 길 조각(원본 길 인덱스 포함). 렌더러·바닥 디테일·NPC 앵커가
// 같은 조각을 써야 물 위에 길·소품·앵커가 남지 않는다.
export function layoutRoadSegments(layout) {
  const out = [];
  (layout?.roads || []).forEach((road, roadIndex) => {
    for (const seg of roadSegmentsCutAtCanals(layout, road))
      out.push({ ...seg, roadIndex, sourceRoad: road });
  });
  return out;
}
