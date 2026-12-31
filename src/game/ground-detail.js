// ground-detail.js — 바닥 디테일 산포 지점 계산 (순수 함수 · THREE 없음 → 노드 테스트 가능)
// hub-layout.js 의 scatterGroundDetail 이 이 목록을 받아 InstancedMesh로 그린다.
//   · tufts   : 길 가장자리 풀 포기 [x, z, y]
//   · leaves  : 길 위 낙엽 [x, z, y]
//   · puddles : 길 위 물웅덩이 [x, z, y]
// 2026-12-29 [#836]: 고가 도로(y>0.1)의 가장자리 풀 포기는 길 높이 그대로 놓이므로,
// 길이 테라스 밖으로 삐져나오면 절벽 허공에 뜬다. 고가 길의 풀은 그 높이를 받쳐 주는
// 테라스(윗면 h+0.14) 위에 드는 것만 남긴다. 낙엽·물웅덩이는 길 위에만 놓으므로 그대로 둔다.
// 2026-12-30: 돌길이 실제 충돌 지면(평지 0, 테라스 윗면)에 -0.08 로 앉으면서,
// 돌려주는 y 도 road.y 가 아니라 길이 딛고 선 지면 높이(roadGroundHeight)다.
// hub-layout scatterGroundDetail 이 여기에 풀 +0.02 / 낙엽 +0.09 / 물웅덩이 +0.08 을 더해 놓는다.
import { pointInCanal, roadGroundHeight } from "./road-grounding.js";
const TERRACE_TOP_TOL = 0.35;

export function elevatedCloseTuft(tuft, terraces) {
  const [x, z, y] = tuft;
  if ((y || 0) <= 0.1) return true; // 평지 길의 풀은 지면(0) 위에 서므로 그대로 둔다
  return terraces.some((t) => Math.abs((t.h || 0) + 0.14 - y) <= TERRACE_TOP_TOL &&
    Math.abs(x - t.x) <= (t.w || 0) / 2 && Math.abs(z - t.z) <= (t.d || 0) / 2);
}

export function roadDetailPoints(layout) {
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const tufts = [], leaves = [], puddles = [];
  for (const road of layout.roads || []) {
    const gy = roadGroundHeight(layout, road); // 길이 딛고 선 지면 높이
    const alongX = road.w >= road.d;
    const len = alongX ? road.w : road.d, wid = alongX ? road.d : road.w;
    const n = Math.min(90, Math.floor(len / 2.2));
    for (let i = 0; i < n; i++) {
      const t = (rnd() - 0.5) * len, side = rnd() < 0.5 ? -1 : 1;
      const edge = side * (wid / 2 + 0.25 + rnd() * 0.9);
      tufts.push(alongX ? [road.x + t, road.z + edge, gy]
        : [road.x + edge, road.z + t, gy]);
      if (rnd() < 0.55) { // 길 위 낙엽
        const lt = (rnd() - 0.5) * len, lo = (rnd() - 0.5) * wid * 0.85;
        leaves.push(alongX ? [road.x + lt, road.z + lo, gy]
          : [road.x + lo, road.z + lt, gy]);
      }
      if (rnd() < 0.05) { // 물웅덩이 (드물게)
        const pt = (rnd() - 0.5) * len, po = (rnd() - 0.5) * wid * 0.6;
        puddles.push(alongX ? [road.x + pt, road.z + po, gy]
          : [road.x + po, road.z + pt, gy]);
      }
    }
  }
  // 교차로에서는 다른 길 위로 올라온 포기를 걷어낸다
  const onRoad = ([x, z]) => (layout.roads || []).some((r) =>
    Math.abs(x - r.x) < r.w / 2 + 0.1 && Math.abs(z - r.z) < r.d / 2 + 0.1);
  const terraces = (layout.elements || []).filter((e) => e.kind === "terrace");
  // 운하 구간은 길이 끊긴 자리다 — 풀·낙엽·물웅덩이가 물 위에 뜨면 안 된다.
  const notInCanal = ([x, z]) => !pointInCanal(layout, x, z);
  const verge = tufts.filter((p) => !onRoad(p) && elevatedCloseTuft(p, terraces) && notInCanal(p));
  return { tufts: verge, leaves: leaves.filter(notInCanal), puddles: puddles.filter(notInCanal) };
}
