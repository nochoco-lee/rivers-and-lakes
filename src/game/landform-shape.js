// landform-shape.js — 산봉우리(landforms.js mountainPeak)의 순수 발자국 계산
// 2026-12-29 [#867] "거점외 지역에서 산을 막 뚫고 지나가는게 있고" 수정:
//   · mountainPeak 지오메트리(정규화 밑면 반지름 1)의 실제 최대 반지름을 변형(6종)·곁봉·산록까지
//     계산해 충돌체(원형) 반경이 눈에 보이는 산자락을 확실히 덮게 한다.
//   · 야외 산 배치가 관도(월드 길) 중심선·다리 통행로를 막지 않도록 거리 검사를 제공한다.
//   · hub-layout 의 'peak' 는 건물·길·담장을 침범하지 않는 선에서 반경을 줄인다.
// THREE·S·DOM 없음 → 노드 테스트에서 직접 검증.
export const PEAK_VARIANTS = 6;
export const PEAK_SEGMENTS = 9;
export const PEAK_RINGS = 5;
export const PEAK_PROFILE_R = [1, 0.8, 0.57, 0.35, 0.17];
export const PEAK_PROFILE_Y = [0, 0.18, 0.4, 0.64, 0.85];
export const PEAK_RIDGE_DIST = 0.64;   // 곁봉 중심 거리 / size (최대)
export const PEAK_RIDGE_SIZE = 0.62;   // 곁봉 크기 / size (최대)
export const PEAK_SKIRT_SCALE = 1.22;  // 산록(skirt) 가로 배율
export const WILD_ROAD_HALF = 2.75;    // 야외 관도 반폭 (wilderness.js box 5.5m)
export const PEAK_ROAD_MARGIN = 0.5;   // 길 가장자리 여유 (m)

// landforms.js buildVariant(index) 와 같은 RNG 순서로 첫 링(밑면) 최대 반지름을 계산한다.
export function peakVariantBaseRadius(index) {
  const rnd = (() => {
    let s = (1709 + index * 7919) >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  })();
  const ridge = Array.from({ length: PEAK_SEGMENTS }, () => 0.8 + rnd() * 0.42);
  for (let i = 0; i < PEAK_RINGS; i++) rnd(); // twist
  let maxR = 0;
  for (let j = 0; j < PEAK_SEGMENTS; j++) {
    const rr = PEAK_PROFILE_R[0] * ridge[j] * (0.93 + rnd() * 0.14);
    maxR = Math.max(maxR, rr);
  }
  return maxR;
}
let _baseMax = 0;
export function peakBaseRadiusMax() {
  if (_baseMax) return _baseMax;
  for (let i = 0; i < PEAK_VARIANTS; i++) _baseMax = Math.max(_baseMax, peakVariantBaseRadius(i));
  return _baseMax;
}
// mountainPeak(size, ridges, skirt) 이 실제로 그리는 최대 밑면 반지름 (m).
// 본봉(밑면 변형 최대) + 곁봉(중심 거리 + 곁봉 밑면) + 산록까지의 상한.
export function mountainPeakFootprint(size, { ridges = 2, skirt = false } = {}) {
  const base = peakBaseRadiusMax();
  let r = size * base;
  if (ridges > 0) r = Math.max(r, size * PEAK_RIDGE_DIST + size * PEAK_RIDGE_SIZE * base);
  if (skirt) r = Math.max(r, size * PEAK_SKIRT_SCALE * base);
  return r;
}
export function distPointSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// 반경 r 의 산 충돌체가 길 중심선(반폭 halfWidth + margin)을 침범하지 않는가.
export function peakClearOfRoutes(x, z, r, segments, halfWidth = WILD_ROAD_HALF, margin = PEAK_ROAD_MARGIN) {
  for (const s of segments) {
    if (distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < r + halfWidth + margin) return false;
  }
  return true;
}
// 축 정렬(90도 단위 회전) 직사각형: el {x,z,w,d,rotationY} → [minX,maxX,minZ,maxZ]
export function rectOf(el, w, d) {
  const rot = el.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  let ww = w ?? el.w ?? 8, dd = d ?? el.d ?? 8;
  if (Math.abs(s) === 1) { const t = ww; ww = dd; dd = t; }
  return [el.x - ww / 2, el.x + ww / 2, el.z - dd / 2, el.z + dd / 2];
}
export function rectGap(px, pz, r) {
  const dx = Math.max(r[0] - px, 0, px - r[1]);
  const dz = Math.max(r[2] - pz, 0, pz - r[3]);
  return Math.hypot(dx, dz);
}
// 산 충돌체 반경을 줄이게 하는 장애물: 건물·담장·문·노점·탁자·상자·운하·연무장·길.
// (테라스·경사로는 산이 실제로 그 위를 덮으며 서는 지형 완충면이라 막지 않는다.)
const PEAK_OBSTACLE_KINDS = new Set(["hall", "inn_building", "den_building", "wall", "fence",
  "gate", "stall", "table", "chest", "canal", "arena"]);
export function elementObstacleRect(el) {
  const k = el.kind;
  if (k === "table") return [el.x - 0.75, el.x + 0.75, el.z - 0.5, el.z + 0.5];
  if (k === "chest") return [el.x - 0.55, el.x + 0.55, el.z - 0.375, el.z + 0.375];
  if (k === "gate") {
    const rot = el.rotationY || 0;
    return Math.abs(Math.round(Math.sin(rot))) === 1
      ? [el.x - 0.8, el.x + 0.8, el.z - 4.2, el.z + 4.2]
      : [el.x - 4.2, el.x + 4.2, el.z - 0.8, el.z + 0.8];
  }
  if (k === "hall" || k === "inn_building" || k === "den_building")
    return rectOf(el, el.w ?? 8, el.d ?? 6);
  return rectOf(el);
}
// hub-layout 'peak'용 반경: 실제 발자국을 덮되 건물·길·담장을 침범하지 않게 줄인다.
// extraRects: 호출자가 추가로 피해야 할 직사각형 [minX,maxX,minZ,maxZ] (예: 템플릿 테라스).
export function hubPeakColliderRadius(peakEl, elements = [], roads = [], extraRects = []) {
  const size = peakEl.scale || 8;
  let r = mountainPeakFootprint(size, { ridges: 2, skirt: !!peakEl.skirtColor });
  let gap = Infinity;
  for (const e of elements) {
    if (e === peakEl || !PEAK_OBSTACLE_KINDS.has(e.kind)) continue;
    gap = Math.min(gap, rectGap(peakEl.x, peakEl.z, elementObstacleRect(e)));
  }
  for (const rd of roads) {
    const rr = rectOf(rd, rd.w ?? 10, rd.d ?? 10);
    gap = Math.min(gap, rectGap(peakEl.x, peakEl.z, rr));
  }
  for (const rr of extraRects) gap = Math.min(gap, rectGap(peakEl.x, peakEl.z, rr));
  if (gap < r + 0.5) r = Math.max(0, gap - 0.5);
  return r;
}
