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
// ---------- 봉우리 충돌체 분할 (2026-12-31 사용자 피드백) ----------
// 예전에는 발자국 전체를 덮는 원 하나(반경 1.55×size)가 충돌체라, 모델에서 수 미터
// 떨어진 빈 비탈에서도 막히고 봉우리 사이 틈을 통과할 수 없었다. 곤륜 주변은 거점 밖
// 300m 띠의 약 52%가 이 원에 덮였다. 이제 본봉·곁봉 각각의 실제 위치에 작은 원을
// 붙이고, 낮고 완만한 산록(skirt)은 충돌에서 뺀다. 산록은 걸어 오를 수 있는 비탈로
// 취급한다 (지면 높이에는 산 메시가 반영되지 않으므로 발이 산록에 살짝 잠기는 것은
// 보이지 않는 벽보다 낫다는 판단).
export const PEAK_COLLIDER_FACTOR = 1.02; // 본봉/곁봉 충돌 반경 / 그 봉우리 size
export const PEAK_GIANT_MIN = 17;         // 이 크기 이상이면 거봉
function peakRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
// landforms.js mountainPeak() 의 곁봉 배치와 같은 RNG 순서로 본봉·곁봉 위치를 재현한다.
// seed 는 mountainPeak 에 넘기는 값과 같아야 한다 (야외: x*31+z*17).
// 반환: [{kind:"main"|"ridge", dx, dz, r, top}] — dx/dz 는 봉우리 중심 기준 오프셋,
// r 은 충돌 반경, top 은 baseY 기준 충돌체 꼭대기 높이.
export function mountainPeakParts(size, { seed = 0, ridges = 2, height = 1.9 } = {}) {
  const parts = [{
    kind: "main", dx: 0, dz: 0,
    r: size * PEAK_COLLIDER_FACTOR,
    top: size * (height - 0.14),
  }];
  const rnd = peakRng(Math.floor(seed * 1009 + 17));
  for (let i = 0; i < ridges; i++) {
    const a = (i / Math.max(1, ridges)) * Math.PI * 2 + rnd() * 1.8 + 0.6;
    const dist = size * (0.42 + rnd() * 0.22);
    const sub = size * (0.42 + rnd() * 0.2);
    const hMul = height * (0.68 + rnd() * 0.14);
    rnd(); // 곁봉 회전 (mount 인자) — RNG 순서 유지
    parts.push({
      kind: "ridge",
      dx: Math.cos(a) * dist, dz: Math.sin(a) * dist,
      r: sub * PEAK_COLLIDER_FACTOR,
      top: -size * 0.14 + sub * hMul,
    });
  }
  return parts;
}
// 분할 충돌체가 중심에서 닿는 최대 거리 (배치 간격·완충 계산용).
export function peakPartsExtent(parts) {
  return Math.max(...parts.map((p) => Math.hypot(p.dx, p.dz) + p.r));
}
// 분할 충돌체 합집합 면적 근사 (격자 샘플). 옛 단일 원과의 비교·테스트용.
export function peakPartsArea(parts, step = 0.25) {
  const ext = peakPartsExtent(parts);
  let n = 0;
  for (let x = -ext; x <= ext; x += step)
    for (let z = -ext; z <= ext; z += step)
      if (parts.some((p) => Math.hypot(x - p.dx, z - p.dz) <= p.r)) n++;
  return n * step * step;
}
// 분할 충돌체 어느 원도 길 중심선 통행로(반폭+여유)를 침범하지 않는가.
export function peakPartsClearOfRoutes(x, z, parts, segments,
  halfWidth = WILD_ROAD_HALF, margin = PEAK_ROAD_MARGIN) {
  return parts.every((p) => peakClearOfRoutes(x + p.dx, z + p.dz, p.r, segments, halfWidth, margin));
}
// 산 크기 분포: 대부분은 작은 봉우리, 일부는 2배급, 드물게 3~4배급 거봉.
// roll = 구간 선택, sizeRoll = 구간 안 크기. 둘 다 [0,1).
export function peakSizeForRolls(roll, sizeRoll) {
  if (roll < 0.62) return 3.2 + sizeRoll * 4.3;   // 3.2~7.5m 작은 봉우리 (62%)
  if (roll < 0.86) return 7.5 + sizeRoll * 4.5;   // 7.5~12m (24%)
  if (roll < 0.96) return 12 + sizeRoll * 5;      // 12~17m 큰 산 (10%)
  return PEAK_GIANT_MIN + sizeRoll * 7;           // 17~24m 거봉 (4%)
}
// 큰 산일수록 높이 비율을 키워 멀리서도 실루엣이 솟게 한다 (기본 1.9 → 거봉 2.45).
export function peakHeightForSize(size) {
  const t = Math.max(0, Math.min(1, (size - 8) / 16));
  return 1.9 + t * 0.55;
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
// hub-layout 'peak'용 분할 충돌체: 본봉·곁봉 원을 각각 건물·길·담장을 침범하지 않게
// 줄인다. seed 는 mountainPeak 에 넘기는 값(el.x*31+el.z*17)과 같아야 한다.
// 반환: [{dx, dz, r, top}] (중심 기준 오프셋, 반경 0.5m 이하 원은 제외).
export function hubPeakColliderParts(peakEl, elements = [], roads = [], extraRects = []) {
  const size = peakEl.scale || 8;
  const seed = peakEl.x * 31 + peakEl.z * 17;
  const rects = [];
  for (const e of elements) {
    if (e === peakEl || !PEAK_OBSTACLE_KINDS.has(e.kind)) continue;
    rects.push(elementObstacleRect(e));
  }
  for (const rd of roads) rects.push(rectOf(rd, rd.w ?? 10, rd.d ?? 10));
  for (const rr of extraRects) rects.push(rr);
  const out = [];
  for (const p of mountainPeakParts(size, { seed, ridges: 2 })) {
    const cx = peakEl.x + p.dx, cz = peakEl.z + p.dz;
    let gap = Infinity;
    for (const rr of rects) gap = Math.min(gap, rectGap(cx, cz, rr));
    const r = Math.min(p.r, Math.max(0, gap - 0.5));
    if (r > 0.5) out.push({ dx: p.dx, dz: p.dz, r, top: p.top });
  }
  return out;
}
