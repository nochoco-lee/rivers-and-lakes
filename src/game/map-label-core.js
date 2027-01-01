// map-label-core.js — 강호지도 거점 라벨 배치 후보 (순수 함수, 테스트 가능)
//
// 라벨 겹침 회피가 라벨을 노드에서 멀리 떼어 놓으면, 라벨이 다른 거점
// 자리처럼 읽혀 방향을 오해한다 (2027-01-02 남경 라벨이 주인공 기준
// 서남쪽처럼 보인 사례). 그래서 후보는 라벨 상자 가장자리가 노드 중심에서
// MAP_LABEL_MAX_EDGE_DIST px 안에 있는 자리만 허용한다. 가까운 자리가
// 없으면 호출 쪽이 라벨을 숨긴다(줌인하면 다시 보인다).

// 라벨 CSS: .mapLabel { left:50%; top:31px } → 라벨 중심은 노드 중심에서
// 세로로 23px 아래가 기본 자리다. 오프셋 [ox, oy]는 그 기본 자리에서의 이동.
export const MAP_LABEL_TOP = 23;
export const MAP_LABEL_HEIGHT = 24;
export const MAP_LABEL_MAX_EDGE_DIST = 28;

/** 오프셋 자리의 라벨 상자 가장자리와 노드 중심 사이의 거리(px). */
export function mapLabelEdgeDistance([ox, oy], labelWidth) {
  const half = labelWidth / 2;
  const cy = MAP_LABEL_TOP + oy;
  const dx = Math.max(0, Math.abs(ox) - half);
  const dy = Math.max(0, Math.abs(cy) - MAP_LABEL_HEIGHT / 2);
  return Math.hypot(dx, dy);
}

/**
 * 라벨 후보 오프셋 목록. 아래 → 위 → 좌우 → 대각선 순으로 가까운 자리를
 * 먼저 시도하고, 허용 거리를 넘는 자리는 처음부터 후보에 넣지 않는다.
 */
export function mapLabelCandidateOffsets(labelWidth) {
  const half = labelWidth / 2;
  const sideX = half + 14, sideX2 = half + 22;
  const all = [[0, 0], [0, -42], [sideX, -8], [-sideX, -8],
    [sideX, -36], [-sideX, -36], [sideX, 10], [-sideX, 10],
    [sideX2, -24], [-sideX2, -24], [sideX2, 12], [-sideX2, 12],
    [0, -66], [sideX2, -52], [-sideX2, -52]];
  return all.filter((o) => mapLabelEdgeDistance(o, labelWidth) <= MAP_LABEL_MAX_EDGE_DIST);
}

/** 노드 중심에서 이 거리(px) 안의 탭은 그 노드를 누른 것으로 본다. */
export const MAP_NODE_TOUCH_RADIUS = 40;

/**
 * 탭 지점에서 선택할 노드. 터치 영역(반경 40px)이 겹치면 중심이 가장
 * 가까운 노드를 고르고, 라벨 상자 안을 눌러도 그 노드 후보가 된다.
 * nodes: [{ id, px, py, labelBox?: {x1,y1,x2,y2} }]
 */
export function mapNearestNodeHit(nodes, x, y) {
  let best = null;
  for (const n of nodes) {
    const dist = Math.hypot(x - n.px, y - n.py);
    const inLabel = n.labelBox &&
      x >= n.labelBox.x1 - 6 && x <= n.labelBox.x2 + 6 &&
      y >= n.labelBox.y1 - 6 && y <= n.labelBox.y2 + 6;
    if (dist > MAP_NODE_TOUCH_RADIUS && !inLabel) continue;
    if (!best || dist < best.dist) best = { id: n.id, dist };
  }
  return best;
}
