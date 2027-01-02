import { GEOGRAPHY, WORLD_ROUTES, bridgePoints, distToSeg, hubLayoutOf, hubWorldPos, lonLatFromWorld, nearestRange, portWorldPos, riverAtWorld, riverSegments, terrainAt, terrainAtWorld, worldFromLonLat } from "./data.js";
import { hubEdgeDistanceAt, imperialRoadArcLength, imperialRoadGeometries, imperialRoadGeometry, imperialRoadPointAt, imperialRoadPosition, imperialRoadTAtArc, imperialRoadTerrainSegments, nearestImperialRoad } from "./imperial-road.js";
import { bridgeOnBoatRoute } from "./river-routes.js";

export const WILD_LAKE_WATER_Y = 0.08;
const LAKE_CELL = 300;
const CHUNK = 36;
const GEO_STEP = 60, GEO_SMOOTH_R = 1;
const ELEV_SCALE = 1 / 40;
const HILL_FLOOR = 0.6;
const ROAD_FLAT = 4.6, ROAD_BLEND = 28;
const RIVER_FLAT = 6, RIVER_BLEND = 28;
// 하천 단면: 수면(riverElevationAt = corridor - 0.5) 아래로 바닥을 파 내려야 물이 지형에
// 덮이지 않는다 (예전엔 둑 목표가 corridor - 0.35 라 지형이 수면보다 0.15m 위였다).
// 물가(수폭 경계)에서는 corridor - 1.05(수면 아래 0.55m)이고, RIVER_BANK 폭으로 둑(corridor)
// 까지 올라온다.
const RIVER_BED = 1.05, RIVER_BANK = 5;
// 거점 평탄 패드가 제 하천 둑보다 이만큼 높으면(아미 71.1m vs 장강 48m, 낙양 20m vs 황하 12.6m)
// 패드 안이라도 하천이 제 수면 높이를 지킨다 — 패드를 하천 둑과 비슷한 높이(0.5m 차)인
// 거점은 기존처럼 패드가 평평하게 유지된다.
const HUB_RIVER_CUT = 5, HUB_RIVER_SPAN = 90;
const HUB_FLAT = 4, HUB_BLEND = 28;
const SITE_FLAT = 1.5, SITE_BLEND = 26;
const MAX_BLEND = 900, PASS_GRADE = 0.10;
const LAKE_SHORE = 2.6;
const BIOMES = ["plain", "water", "mountain", "desert", "snow", "jungle"];

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (t) => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const blendFor = (diff, base) => Math.min(MAX_BLEND, Math.max(base, Math.abs(diff) / PASS_GRADE));

function hashAt(cx, cz, salt) {
  let s = (cx * 374761393 + cz * 668265263 + salt * 2246822519) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const _geoRaw = new Map(), _geoSmooth = new Map();
const GAUSS = [1, 2, 1];
const geoKey = (gx, gz) => gx * 100000 + gz;
function rawGeoNode(gx, gz) {
  const key = geoKey(gx, gz);
  let node = _geoRaw.get(key);
  if (node) return node;
  const { lon, lat } = lonLatFromWorld(gx * GEO_STEP, gz * GEO_STEP);
  const info = terrainAt(lon, lat);
  const range = nearestRange(lon, lat);
  const ridge = Math.min(1, range.height * Math.exp(-(range.distDeg * range.distDeg) / 0.12) / 4200);
  const weights = [0, 0, 0, 0, 0, 0];
  weights[BIOMES.indexOf(info.terrain)] = 1;
  node = { elev: info.elevation, ridge, weights };
  _geoRaw.set(key, node);
  return node;
}
function smoothGeoNode(gx, gz) {
  const key = geoKey(gx, gz);
  let node = _geoSmooth.get(key);
  if (node) return node;
  let wsum = 0, elev = 0, ridge = 0;
  const weights = [0, 0, 0, 0, 0, 0];
  for (let dx = -GEO_SMOOTH_R; dx <= GEO_SMOOTH_R; dx++)
    for (let dz = -GEO_SMOOTH_R; dz <= GEO_SMOOTH_R; dz++) {
      const w = GAUSS[dx + GEO_SMOOTH_R] * GAUSS[dz + GEO_SMOOTH_R];
      const raw = rawGeoNode(gx + dx, gz + dz);
      wsum += w; elev += raw.elev * w; ridge += raw.ridge * w;
      for (let i = 0; i < BIOMES.length; i++) weights[i] += raw.weights[i] * w;
    }
  node = { elev: elev / wsum, ridge: ridge / wsum,
    weights: weights.map((v) => v / wsum) };
  _geoSmooth.set(key, node);
  return node;
}
const _corrSmooth = new Map();
const CORR_R = 4, CORR_GAUSS = [1, 8, 28, 56, 70, 56, 28, 8, 1];
function smoothCorrNode(gx, gz) {
  const key = geoKey(gx, gz);
  let node = _corrSmooth.get(key);
  if (node) return node;
  let wsum = 0, elev = 0;
  for (let dx = -CORR_R; dx <= CORR_R; dx++)
    for (let dz = -CORR_R; dz <= CORR_R; dz++) {
      const w = CORR_GAUSS[dx + CORR_R] * CORR_GAUSS[dz + CORR_R];
      wsum += w; elev += rawGeoNode(gx + dx, gz + dz).elev * w;
    }
  node = elev / wsum;
  _corrSmooth.set(key, node);
  return node;
}
export function corridorBaseHeight(wx, wz) {
  const gx = Math.floor(wx / GEO_STEP), gz = Math.floor(wz / GEO_STEP);
  const ux = smooth(wx / GEO_STEP - gx), uz = smooth(wz / GEO_STEP - gz);
  const a = smoothCorrNode(gx, gz), b = smoothCorrNode(gx + 1, gz);
  const c = smoothCorrNode(gx, gz + 1), d = smoothCorrNode(gx + 1, gz + 1);
  const lerp = (p, q, t) => p + (q - p) * t;
  return Math.max(HILL_FLOOR, lerp(lerp(a, b, ux), lerp(c, d, ux), uz) * ELEV_SCALE - 0.2);
}

function geoFields(wx, wz) {
  const gx = Math.floor(wx / GEO_STEP), gz = Math.floor(wz / GEO_STEP);
  const ux = smooth(wx / GEO_STEP - gx), uz = smooth(wz / GEO_STEP - gz);
  const a = smoothGeoNode(gx, gz), b = smoothGeoNode(gx + 1, gz);
  const c = smoothGeoNode(gx, gz + 1), d = smoothGeoNode(gx + 1, gz + 1);
  const lerp = (p, q, t) => p + (q - p) * t;
  const weights = BIOMES.map((_, i) =>
    lerp(lerp(a.weights[i], b.weights[i], ux), lerp(c.weights[i], d.weights[i], ux), uz));
  return { elev: lerp(lerp(a.elev, b.elev, ux), lerp(c.elev, d.elev, ux), uz),
    ridge: lerp(lerp(a.ridge, b.ridge, ux), lerp(c.ridge, d.ridge, ux), uz), weights };
}
function biomeMicro(wx, wz, weights, ridge) {
  const w = (i, v) => weights[i] * v;
  const dc = Math.cos(0.62), ds = Math.sin(0.62);
  const along = wx * dc + wz * ds, across = -wx * ds + wz * dc;
  const mScale = 0.55 + 0.65 * ridge;
  return w(0, 0.95 * Math.sin(wx * 0.024 + wz * 0.017 + 0.7) +
            0.45 * Math.sin(wx * -0.031 + wz * 0.058 + 2.1)) +
    w(1, 0.28 * Math.sin(wx * 0.021 + wz * 0.015 + 1.4) +
            0.12 * Math.sin(wx * -0.018 + wz * 0.037 + 0.5)) +
    w(2, mScale * (2.6 * Math.sin(wx * 0.031 + wz * 0.018 + 0.6) +
            1.4 * Math.sin(wx * -0.026 + wz * 0.052 + 1.9) +
            0.6 * Math.sin(wx * 0.078 + wz * 0.041 + 3.2))) +
    w(3, 1.4 * Math.sin(along * 0.075 + 0.4) +
            0.6 * Math.sin(across * 0.028 + 2.5)) +
    w(4, 1.5 * Math.sin(wx * 0.022 + wz * 0.014 + 1.1) +
            0.7 * Math.sin(wx * -0.016 + wz * 0.038 + 0.3)) +
    w(5, 1.2 * Math.sin(wx * 0.045 + wz * 0.024 + 2.7) +
            0.6 * Math.sin(wx * -0.031 + wz * 0.066 + 0.8));
}
export function terrainBaseHeight(wx, wz) {
  const f = geoFields(wx, wz);
  return Math.max(HILL_FLOOR, f.elev * ELEV_SCALE + biomeMicro(wx, wz, f.weights, f.ridge));
}

const _hubBase = new Map();
export function hubBaseElevation(hubId) {
  let base = _hubBase.get(hubId);
  if (base !== undefined) return base;
  const w = hubWorldPos(hubId);
  base = w ? corridorBaseHeight(w.x, w.z) : HILL_FLOOR;
  _hubBase.set(hubId, base);
  return base;
}

let _hubMasks = null;
function hubMasks() {
  if (_hubMasks) return _hubMasks;
  _hubMasks = GEOGRAPHY.hubs.map((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    const b = hubLayoutOf(h.id)?.bounds;
    const minX = w.x + (b ? b.minX : -40), maxX = w.x + (b ? b.maxX : 40);
    const minZ = w.z + (b ? b.minZ : -40), maxZ = w.z + (b ? b.maxZ : 40);
    const base = hubBaseElevation(h.id);
    let edge = 0;
    for (let a = 0; a < 8; a++) {
      const ang = a * Math.PI / 4;
      const dist = 300;
      edge = Math.max(edge, Math.abs(base - corridorBaseHeight(
        w.x + Math.cos(ang) * dist, w.z + Math.sin(ang) * dist)));
    }
    return { id: h.id, base, span: blendFor(edge, HUB_BLEND),
      minX, maxX, minZ, maxZ };
  });
  return _hubMasks;
}

let _routeSegs = null;
function routeSegs() {
  if (_routeSegs) return _routeSegs;
  // 관도 평탄화 회랑을 imperial-road.js 의 굽은 중심선(48m 조각)에 맞춘다.
  // 예전 직선 노선 기준으로 깎으면 곡선 도로가 비탈 옆에 뜨거나 기울었다.
  _routeSegs = imperialRoadTerrainSegments(96).map((s) => {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
    return { ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, len, routeKey: s.routeKey,
      ha: hubBaseElevation(s.from), hb: hubBaseElevation(s.to),
      minX: Math.min(s.ax, s.bx), maxX: Math.max(s.ax, s.bx),
      minZ: Math.min(s.az, s.bz), maxZ: Math.max(s.az, s.bz) };
  });
  return _routeSegs;
}
export function roadElevationAt(wx, wz) {
  let best = null, bd = Infinity;
  for (const s of routeSegs()) {
    const t = clamp01(((wx - s.ax) * (s.bx - s.ax) + (wz - s.az) * (s.bz - s.az)) / (s.len * s.len));
    const d = Math.hypot(wx - (s.ax + (s.bx - s.ax) * t), wz - (s.az + (s.bz - s.az) * t));
    if (d < bd) { bd = d; best = s; }
  }
  return best ? { elev: corridorBaseHeight(wx, wz), dist: bd } : null;
}

let _riverElev = null;
function riverElevations() {
  if (_riverElev) return _riverElev;
  _riverElev = new Map();
  for (const r of GEOGRAPHY.rivers) {
    const pts = r.points.map(([lon, lat]) => worldFromLonLat(lon, lat));
    const list = pts.map((p) => corridorBaseHeight(p.x, p.z) - 0.5);
    _riverElev.set(r.id, list);
  }
  return _riverElev;
}
let _riverSegs = null;
function riverBoxes() {
  if (_riverSegs) return _riverSegs;
  const heights = riverElevations();
  const passElev = (px, pz, fallback) => {
    const r = roadElevationAt(px, pz);
    return r && r.dist < 80 ? r.elev - 0.35 : fallback;
  };
  _riverSegs = riverSegments().map((s, i) => {
    const list = heights.get(s.riverId);
    const e0 = passElev(s.ax, s.az, list[Math.min(i, list.length - 1)] ?? corridorBaseHeight(s.ax, s.az));
    const e1 = passElev(s.bx, s.bz, list[Math.min(i + 1, list.length - 1)] ?? e0);
    return { ...s, e0, e1, minX: Math.min(s.ax, s.bx), maxX: Math.max(s.ax, s.bx),
      minZ: Math.min(s.az, s.bz), maxZ: Math.max(s.az, s.bz) };
  });
  return _riverSegs;
}
export function riverElevationAt(wx, wz) {
  let best = null, bd = Infinity, bt = 0;
  for (const s of riverBoxes()) {
    const t = clamp01(((wx - s.ax) * (s.bx - s.ax) + (wz - s.az) * (s.bz - s.az)) / (s.length * s.length));
    const d = Math.hypot(wx - (s.ax + (s.bx - s.ax) * t), wz - (s.az + (s.bz - s.az) * t));
    if (d < bd) { bd = d; best = s; bt = t; }
  }
  if (!best) return null;
  // 수면 높이는 가장 가까운 하천 중심선 지점의 회랑 고도로 정한다.
  // 예전에는 조회 지점 자체의 corridorBaseHeight 를 썼는데, 그 값은 하천 폭 방향으로도
  // 기울어 있어(아미산 장강 64m 폭에서 좌우 10m 차) 수면 리본이 비스듬히 기울고 다리·부두 높이가
  // 하천 안에서 달라졌다. 중심선에 투영하면 수면은 폭 방향으로 수평이고 하류를 따라 내려간다.
  const cx = best.ax + (best.bx - best.ax) * bt, cz = best.az + (best.bz - best.az) * bt;
  return { elev: corridorBaseHeight(cx, cz) - 0.5, dist: bd,
    widthMeters: best.widthMeters, riverId: best.riverId };
}

const _siteCache = new Map(), _siteCells = new Map(), _bridgePadCache = { pads: null };

// ---------- 야외 다리 계획 (곡선 관도 추종 + 형하 아치) ----------
// 2027-01-01 잔여 5종 수정:
//  · 비스듬한 교차 4곳(5°~11.6°)은 강과 거의 나란한 직선 상판이 물속에서 끝나 경사로가 물에 잠겼다.
//    이제 상판은 실제 관도 곡선을 따라가며 물(가장자리 포함)이 끝나는 양안 둑까지 이어진다.
//  · 배 선실(+3.39m)이 낮은 상판(+0.9m) 아래를 지날 때 겹쳤다. 항로 위 다리는 중앙에
//    수면 +4.0m(하면 3.65m) 아치를 올려 형하 공간을 확보한다. 양끝 경사로는 둑에 닿고 ≤20°.
export const BRIDGE_DECK_WIDTH = 4.6, BRIDGE_DECK_THICK = 0.35;
export const BRIDGE_BASE_CLEARANCE = 0.9; // 상판 윗면 = 수면 + 0.9m (기본)
export const BRIDGE_BOAT_CLEARANCE = 4.0; // 항로 아치 정점 상판 윗면 = 수면 + 4.0m
export const BRIDGE_BOAT_CLEARANCE_UNDERSIDE = BRIDGE_BOAT_CLEARANCE - BRIDGE_DECK_THICK; // 3.65m
export const BOAT_CABIN_TOP_ABOVE_WATER = 3.39; // river.js 선실 지붕(deckY 1.25 + 2.08 + 선체 0.06)
const BRIDGE_WET_HW = 2.6, BRIDGE_DECK_MARGIN = 14, BRIDGE_SAMPLE_M = 2.0;
const BRIDGE_ARCH_PLATEAU = 4.0;

const _bridgeCoreCache = new Map();
function bridgeWetAt(p) {
  const hw = BRIDGE_WET_HW;
  const px = p.tz, pz = -p.tx;
  for (const off of [-hw, 0, hw]) {
    const wx = p.x + px * off, wz = p.z + pz * off;
    if (riverAtWorld(wx, wz).inWater) return true;
  }
  return false;
}
/** 관도 곡선 호길이 s(m) 위치의 점. s 가 노선 양끝을 넘으면 양끝 접선 방향으로 직선 연장한다
 *  (거점 한복판에서 시작하는 노선이 강 위일 때 상판·경사로가 마른 땅까지 이어지게). */
function bridgePosAtS(g, s) {
  const total = g.totalArc;
  if (s >= 0 && s <= total) {
    return imperialRoadPointAt(g, imperialRoadTAtArc(g, s));
  }
  const edge = imperialRoadPointAt(g, s < 0 ? 0 : 1);
  const extra = s < 0 ? s : s - total;
  return { ...edge, x: edge.x + edge.tx * extra, z: edge.z + edge.tz * extra };
}
/** 다리의 순수 기하(관도 곡선 추종 구간·표본·아치 높이). 지형(wildTerrainHeight)은 부르지 않는다. */
function bridgeCore(bp) {
  const key = bp.x.toFixed(2) + "," + bp.z.toFixed(2);
  if (_bridgeCoreCache.has(key)) return _bridgeCoreCache.get(key);
  const g = imperialRoadGeometry(bp.fromHubId, bp.toHubId);
  if (!g || !g.totalArc) { _bridgeCoreCache.set(key, null); return null; }
  const tB = clamp01(((bp.x - g.ax) * g.ux + (bp.z - g.az) * g.uz) / g.len);
  const sB = imperialRoadArcLength(g, tB);
  const wetAtS = (s) => bridgeWetAt(bridgePosAtS(g, s));
  // bp 에 가장 가까운 물 구간을 1m 표본으로 찾는다. 성문 접근으로 관도
  // 곡선이 바뀌면 다리 지점 투영이 물 구간 중심에서 벗어날 수 있고,
  // 둑을 따라 달리다 다시 물에 닿는 구간(8m 이하 마른 틈)도 한 상판으로 잇는다.
  const wetRuns = [];
  let run = null;
  for (let s = sB - 800; s <= sB + 800; s += 1) {
    if (wetAtS(s)) { if (!run) run = { s0: s, s1: s }; run.s1 = s; }
    else if (run) { wetRuns.push(run); run = null; }
  }
  if (run) wetRuns.push(run);
  let sNegWet = sB, sPosWet = sB;
  if (wetRuns.length) {
    let idx = 0, best = Infinity;
    wetRuns.forEach((r, i) => {
      const d = sB < r.s0 ? r.s0 - sB : sB > r.s1 ? sB - r.s1 : 0;
      if (d < best) { best = d; idx = i; }
    });
    let lo = idx, hi = idx;
    while (lo > 0 && wetRuns[lo].s0 - wetRuns[lo - 1].s1 <= 8) lo--;
    while (hi < wetRuns.length - 1 && wetRuns[hi + 1].s0 - wetRuns[hi].s1 <= 8) hi++;
    sNegWet = wetRuns[lo].s0; sPosWet = wetRuns[hi].s1;
  }
  const s0 = sNegWet - BRIDGE_DECK_MARGIN, s1 = sPosWet + BRIDGE_DECK_MARGIN;
  const span = s1 - s0;
  const n = Math.max(4, Math.ceil(span / BRIDGE_SAMPLE_M));
  const wB = (riverElevationAt(bp.x, bp.z) || {}).elev ?? 0;
  const rise = Math.max(0, wB + BRIDGE_BOAT_CLEARANCE + 0.08 - (wB + BRIDGE_BASE_CLEARANCE));
  const sMid = (sNegWet + sPosWet) / 2;
  const endNeg = Math.max(1e-3, sMid - s0), endPos = Math.max(1e-3, s1 - sMid);
  const plateau = BRIDGE_ARCH_PLATEAU;
  const profileAt = (s) => {
    const dS = s - sMid, ad = Math.abs(dS);
    if (ad <= plateau) return 1;
    const endDist = dS < 0 ? endNeg : endPos;
    if (endDist <= plateau + 1e-3) return 0;
    const u = Math.min(1, (ad - plateau) / (endDist - plateau));
    return 0.5 + 0.5 * Math.cos(Math.PI * u);
  };
  const samples = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + span * i / n;
    const p = bridgePosAtS(g, s);
    const w = (riverElevationAt(p.x, p.z) || {}).elev ?? wB;
    const base = w + BRIDGE_BASE_CLEARANCE;
    const prof = profileAt(s);
    samples.push({ s, t: p.t, x: p.x, z: p.z, tx: p.tx, tz: p.tz,
      heading: Math.atan2(p.tx, p.tz), w, base, profile: prof, top: base + rise * prof,
      quality: p.quality, halfWidth: p.halfWidth });
  }
  // 실제 건넘 중심은 물 구간 중심이다(성문 접근으로 곡선이 바뀌면 직선
  // 노선 교차점 투영 sB 와 멀어질 수 있다).
  const core = { bp, g, tB, s0, s1, sB: sMid, span, rise, wB, endNeg, endPos, samples,
    navigable: bridgeOnBoatRoute(bp) };
  _bridgeCoreCache.set(key, core);
  return core;
}

// 추가 다리 (2027-01-01 사용자 보고: 관도가 물에 막히면 다리와 이어져야 한다).
// bridgePoints()(직선 노선이 강 중심선을 건너는 지점 20곳)만으로는 굽은
// 관도가 둑으로 피하지 못하고 실제로 건너는 구간(곤륜-서안 황하, 무당-무한
// 한수 2곳)이 남는다. 물 회피를 적용한 실제 중심선을 전 노선 표본 검사해,
// 거점에서 멀리 떨어진 채 물에 닿는 구간마다 다리를 하나씩 더 놓는다.
// 성문 대로가 운하·강을 건너는 거점 진입부 구간도 다리를 놓는다
// (2027-01-02 성문 접근: 대로 정렬을 유지하므로 물 회피로 피하지 않는다).
let _extraBridgePoints = null;
export function extraBridgePoints() {
  if (_extraBridgePoints) return _extraBridgePoints;
  // 기존 다리 상판 실제 구간(bridgeCore 실측)으로 덮인 건넘은 제외한다.
  const decksByRoute = new Map();
  for (const bp of bridgePoints()) {
    const core = bridgeCore(bp);
    if (!core) continue;
    if (!decksByRoute.has(core.g.key)) decksByRoute.set(core.g.key, []);
    decksByRoute.get(core.g.key).push([core.s0, core.s1]);
  }
  const out = [];
  for (const g of imperialRoadGeometries()) {
    let run = null;
    const runs = [];
    for (let s = 0; s <= g.totalArc; s += 4) {
      const p = imperialRoadPointAt(g, imperialRoadTAtArc(g, s));
      const r = riverAtWorld(p.x, p.z);
      const wet = r.distMeters <= r.widthMeters / 2 + (p.halfWidth || BRIDGE_DECK_WIDTH / 2) &&
        hubEdgeDistanceAt(p.x, p.z) > 2;
      if (wet) {
        if (!run) run = { s0: s, s1: s, maxEdge: 0 };
        run.s1 = s;
        run.maxEdge = Math.max(run.maxEdge, hubEdgeDistanceAt(p.x, p.z));
      }
      else if (run) { runs.push(run); run = null; }
    }
    if (run) runs.push(run);
    for (const r of runs) {
      if (r.s1 - r.s0 < 4) continue;
      if (r.maxEdge <= 12) continue; // 거점 도착 영역 안은 거점 씬 다리가 담당
      const mid = (r.s0 + r.s1) / 2;
      if ((decksByRoute.get(g.key) || []).some(([a, b]) => r.s0 >= a && r.s1 <= b)) continue;
      const p = imperialRoadPointAt(g, imperialRoadTAtArc(g, mid));
      if (out.some((o) => o.fromHubId === g.from && o.toHubId === g.to &&
        Math.hypot(o.x - p.x, o.z - p.z) < 40)) continue;
      const river = riverAtWorld(p.x, p.z);
      out.push({ x: p.x, z: p.z, riverId: river.riverId, riverName: river.riverName,
        widthMeters: river.widthMeters, roadHeadingX: p.tx, roadHeadingZ: p.tz,
        fromHubId: g.from, toHubId: g.to, extra: true });
    }
  }
  _extraBridgePoints = out;
  return out;
}
/** 기존 다리 20곳 + 실제 관도 건넘 구간에 놓는 추가 다리 전부. */
export function allBridgePoints() {
  return [...bridgePoints(), ...extraBridgePoints()];
}

// 다리 양안 진입 평탄화: 상판 끝 + 경사로 + 도로 접합부를 둑 높이(수면 + 0.5m)로 깎는다.
// 관도 곡선을 따라 양끝에만 깐다(물 위 구간은 하천 단면이 이긴다). 데이터는
// bridgeCore 와 riverElevationAt 만으로 결정된다 — wildTerrainHeight 를 부르면 순환이 된다.
function bridgePads() {
  if (_bridgePadCache.pads) return _bridgePadCache.pads;
  const pads = [];
  const addPad = (core, sA, sB2) => {
    const g = core.g;
    const lo = Math.min(sA, sB2), hi = Math.max(sA, sB2);
    const cnt = Math.max(1, Math.ceil((hi - lo) / 4));
    const pts = [];
    for (let i = 0; i <= cnt; i++) {
      const s = lo + (hi - lo) * i / cnt;
      const p = bridgePosAtS(g, s);
      const w = (riverElevationAt(p.x, p.z) || {}).elev ?? core.wB;
      pts.push({ x: p.x, z: p.z, y: w + 0.5 });
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const q of pts) {
      if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
      if (q.z < minZ) minZ = q.z; if (q.z > maxZ) maxZ = q.z;
    }
    pads.push({ halfW: 3.4, pts, minX, maxX, minZ, maxZ });
  };
  for (const bp of allBridgePoints()) {
    const core = bridgeCore(bp);
    if (!core) continue;
    addPad(core, core.s0 - 18, core.s0 + 12);
    addPad(core, core.s1 - 12, core.s1 + 18);
  }
  _bridgePadCache.pads = pads;
  return pads;
}
function bridgePadInfluence(wx, wz) {
  let best = null;
  for (const p of bridgePads()) {
    if (wx < p.minX - 80 || wx > p.maxX + 80 || wz < p.minZ - 80 || wz > p.maxZ + 80) continue;
    let bd = Infinity, by = 0;
    for (let i = 0; i < p.pts.length - 1; i++) {
      const a = p.pts[i], b = p.pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp01(((wx - a.x) * dx + (wz - a.z) * dz) / l2);
      const d = Math.hypot(wx - (a.x + dx * t), wz - (a.z + dz * t));
      if (d < bd) { bd = d; by = a.y + (b.y - a.y) * t; }
    }
    const d = Math.max(0, bd - p.halfW);
    if (!best || d < best.d) best = { d, y: by };
  }
  return best;
}

// 길가 건물 발자국과 관도 가장자리 사이 최소 여유(m).
export const SITE_ROAD_CLEARANCE = 2.5;
function siteForChunk(cx, cz) {
  const key = cx + "," + cz;
  if (_siteCache.has(key)) return _siteCache.get(key);
  const roll = hashAt(cx, cz, 99)();
  if (roll >= 0.06) { _siteCache.set(key, null); return null; }
  const centerX = cx * CHUNK + CHUNK / 2, centerZ = cz * CHUNK + CHUNK / 2;
  let wx = centerX - 10, wz = centerZ;
  // 거점 건물 영역(레이아웃 bounds + 평탄 패드 여유) 안에는 길가 건물을 두지 않는다.
  // 예전 반경 40m 검사는 큰 거점(공동 ±252m·개봉 ±308m)의 경계 모서리까지 못 막아,
  // 부지 패드가 거점 평탄면을 덮어 거점 기준고도를 흔들었다 (wild-terrain.test 거점 경계).
  const nearHubAt = (x, z) => GEOGRAPHY.hubs.some((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    const layout = hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds, m = 18;
      return x > w.x + b.minX - m && x < w.x + b.maxX + m &&
        z > w.z + b.minZ - m && z < w.z + b.maxZ + m;
    }
    return Math.hypot(w.x - x, w.z - z) < 40;
  });
  const terrain = terrainAtWorld(centerX, centerZ).terrain;
  // 로드맵 22절(2027-01-02): 민가 최다(3.8%) > 객잔 중간(1.7%) > 폐사찰 희귀(0.5%), 합 6.0%.
  // src/core/roadside-inn.ts roadsideSiteKind·ROADSIDE_SITE_CUTS 미러.
  let kind = nearHubAt(wx, wz) || terrain === "desert" || terrain === "snow" ? null
    : roll < 0.038 ? "cottage" : roll < 0.055 ? "inn" : "shrine";
  if (kind && riverAtWorld(wx, wz).nearBank) kind = null;
  // 치수는 코어 ROADSIDE_COTTAGE_SIZE(8.4x6.2)·ROADSIDE_INN_SIZE(11x8)·ROADSIDE_SHRINE_SIZE(8.5x6) 미러.
  const size = kind === "inn" ? { w: 11, d: 8 } : kind === "shrine" ? { w: 8.5, d: 6 }
    : kind === "cottage" ? { w: 8.4, d: 6.2 } : null;
  // 건물이 관도를 막지 않게 한다 (2027-01-01 사용자 보고). 발자국이 관도
  // 가장자리+여유 안에 들면 길옆으로 밀어 앉히고, 밀 자리가 없으면 세우지
  // 않는다. 객잔은 길가에 붙어 앉는 편이 오히려 찾기 쉽다.
  if (kind) {
    const hw = size.w / 2, hd = size.d / 2;
    let shifted = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const road = nearestImperialRoad(wx, wz, 40);
      if (!road) break;
      const px = road.tz, pz = -road.tx;
      const proj = hw * Math.abs(px) + hd * Math.abs(pz);
      const need = road.halfWidth + proj + SITE_ROAD_CLEARANCE;
      if (road.distance >= need) break;
      const move = need - road.distance + 0.5;
      shifted += move;
      if (shifted > 40) { kind = null; break; }
      const side = road.lateral !== 0 ? Math.sign(road.lateral)
        : (riverAtWorld(wx + px * move, wz + pz * move).distMeters >=
           riverAtWorld(wx - px * move, wz - pz * move).distMeters ? 1 : -1);
      wx += px * side * move;
      wz += pz * side * move;
      if (attempt === 2) {
        const road2 = nearestImperialRoad(wx, wz, 40);
        if (road2) {
          const proj2 = hw * Math.abs(road2.tz) + hd * Math.abs(road2.tx);
          if (road2.distance < road2.halfWidth + proj2 + SITE_ROAD_CLEARANCE) kind = null;
        }
      }
    }
    if (kind && (nearHubAt(wx, wz) || riverAtWorld(wx, wz).nearBank)) kind = null;
  }
  const localBase = corridorBaseHeight(wx, wz);
  let tilt = 0;
  for (let a = 0; a < 8; a++) {
    const ang = a * Math.PI / 4;
    tilt = Math.max(tilt, Math.abs(corridorBaseHeight(wx + Math.cos(ang) * 30,
      wz + Math.sin(ang) * 30) - localBase));
  }
  // 패드 높이는 사이트를 뺀 실제 지형 높이(허브·관도·강 블렌드 포함)다. corridorBaseHeight 를
  // 그대로 쓰면 허브 블렌드가 닿는 산자락에서 실제 지형과 수십 m 어긋나 건물이 묻히거나 뜬다
  // (2027-01-01: 청성·성도 사이 산자락 객잔이 base 72m·실지형 35m).
  const padBase = kind && tilt < 0.8
    ? flattenFeatures(wx, wz, terrainBaseHeight(wx, wz), false, false) : 0;
  const site = kind && tilt < 0.8
    ? { kind, x: wx, z: wz, hw: size.w / 2, hd: size.d / 2, base: padBase } : null;
  _siteCache.set(key, site);
  return site;
}

const FLAT_CELL = 128;
function sitesInCell(ix, iz) {
  const key = geoKey(ix, iz);
  let list = _siteCells.get(key);
  if (list) return list;
  list = [];
  const x0 = Math.floor((ix * FLAT_CELL) / CHUNK) - 1, x1 = Math.floor(((ix + 1) * FLAT_CELL) / CHUNK);
  const z0 = Math.floor((iz * FLAT_CELL) / CHUNK) - 1, z1 = Math.floor(((iz + 1) * FLAT_CELL) / CHUNK);
  for (let cx = x0; cx <= x1; cx++)
    for (let cz = z0; cz <= z1; cz++) {
      const s = siteForChunk(cx, cz);
      if (s) list.push(s);
    }
  _siteCells.set(key, list);
  return list;
}
function siteInfluence(wx, wz, base) {
  const ix = Math.floor(wx / FLAT_CELL), iz = Math.floor(wz / FLAT_CELL);
  let wmax = 0, wsum = 0, tsum = 0;
  const seen = new Set(); // 이웃 셀 목록은 같은 사이트를 여러 번 담는다 — 한 번만 센다
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      for (const s of sitesInCell(ix + dx, iz + dz)) {
        if (seen.has(s)) continue;
        seen.add(s);
        const d = Math.hypot(Math.max(s.x - s.hw - wx, 0, wx - (s.x + s.hw)),
          Math.max(s.z - s.hd - wz, 0, wz - (s.z + s.hd)));
        const span = 8;
        const w = d <= SITE_FLAT ? 1 : d < SITE_FLAT + span
          ? 1 - smooth((d - SITE_FLAT) / span) : 0;
        if (w > 0) { wsum += w; tsum += w * s.base; if (w > wmax) wmax = w; }
      }
  return wsum > 0 ? { w: wmax, target: tsum / wsum } : null;
}

let _flatIndex = null;
function flatIndex() {
  if (_flatIndex) return _flatIndex;
  const idx = new Map();
  const add = (f) => {
    const x0 = Math.floor(f.minX / FLAT_CELL), x1 = Math.floor(f.maxX / FLAT_CELL);
    const z0 = Math.floor(f.minZ / FLAT_CELL), z1 = Math.floor(f.maxZ / FLAT_CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = x + "," + z;
      let arr = idx.get(key);
      if (!arr) idx.set(key, arr = []);
      arr.push(f);
    }
  };
  for (const b of hubMasks()) add({ type: 0, minX: b.minX - b.span - HUB_FLAT,
    maxX: b.maxX + b.span + HUB_FLAT, minZ: b.minZ - b.span - HUB_FLAT,
    maxZ: b.maxZ + b.span + HUB_FLAT, b });
  const addSeg = (type, s, pad) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const len = Math.hypot(dx, dz) || 1;
    const n = Math.max(1, Math.ceil(len / 96));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const ax = s.ax + dx * t0, az = s.az + dz * t0;
      const bx = s.ax + dx * t1, bz = s.az + dz * t1;
      add({ type, minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad,
        minZ: Math.min(az, bz) - pad, maxZ: Math.max(az, bz) + pad,
        s: { ax, az, bx, bz, t0, t1, widthMeters: s.widthMeters,
          ha: s.ha, hb: s.hb, e0: s.e0, e1: s.e1 } });
    }
  };
  for (const s of routeSegs()) addSeg(1, s, ROAD_FLAT + 220);
  for (const s of riverBoxes()) addSeg(2, s, s.widthMeters / 2 + RIVER_FLAT + 220);
  _flatIndex = idx;
  return idx;
}

function flattenFeatures(wx, wz, base, weightOnly = false, includeSites = true) {
  const corr = corridorBaseHeight(wx, wz);
  const list = flatIndex().get(Math.floor(wx / FLAT_CELL) + "," + Math.floor(wz / FLAT_CELL));
  let wsum = 0, tsum = 0, rawSum = 0;
  const add = (w, target, priority) => {
    if (w > 0) {
      const pw = w * priority;
      wsum += pw; tsum += pw * target; rawSum += w;
    }
  };
  let hubW = 0, hubBase = 0;
  let roadW = 0, riverW = 0, riverTarget = 0, riverBank = corr, riverD = Infinity;
  if (list) for (const feat of list) {
    if (feat.type === 0) {
      const b = feat.b;
      const d = Math.hypot(Math.max(b.minX - wx, 0, wx - b.maxX),
        Math.max(b.minZ - wz, 0, wz - b.maxZ));
      const w = d <= HUB_FLAT ? 1 : d < HUB_FLAT + b.span
        ? 1 - smooth((d - HUB_FLAT) / b.span) : 0;
      if (w > hubW) { hubW = w; hubBase = b.base; }
    } else if (feat.type === 2) {
      // 하천 단면: 물 밑(수폭 안쪽)은 수면 아래로 파고, 물가에서 둑(수면 + 0.5m)까지 RIVER_BANK 로
      // 올라온다. 수면·둑 높이는 중심선에 투영한 회랑 고도를 쓴다(riverElevationAt 과 같은 기준).
      const s = feat.s;
      const d = distToSeg(wx, wz, s.ax, s.az, s.bx, s.bz) - s.widthMeters / 2;
      if (d >= riverD) continue;
      const tProj = clamp01(((wx - s.ax) * (s.bx - s.ax) + (wz - s.az) * (s.bz - s.az)) /
        ((s.bx - s.ax) ** 2 + (s.bz - s.az) ** 2 || 1e-9));
      const bank = corridorBaseHeight(s.ax + (s.bx - s.ax) * tProj, s.az + (s.bz - s.az) * tProj);
      const bed = bank - RIVER_BED;
      riverD = d; riverW = 1; riverBank = bank;
      riverTarget = d <= 0 ? bed
        : d < RIVER_BANK ? bed + (bank - bed) * smooth(d / RIVER_BANK) : bank;
    } else {
      const s = feat.s;
      const d = distToSeg(wx, wz, s.ax, s.az, s.bx, s.bz);
      const span = blendFor(corr - base, ROAD_BLEND);
      const w = d <= ROAD_FLAT ? 1 : d < ROAD_FLAT + span ? 1 - smooth((d - ROAD_FLAT) / span) : 0;
      if (w > roadW) roadW = w;
    }
  }
  add(roadW, corr, 4);
  if (weightOnly) return clamp01(Math.max(hubW, rawSum + (riverD < Infinity ? 1 : 0)));
  const outside = wsum === 0 ? base
    : base + clamp01(rawSum) * (tsum / wsum - base);
  let h = hubBase * hubW + outside * (1 - hubW);
  // 거점 평탄 패드가 하천 둑보다 훨씬 높은 곳(아미산 71m vs 장강 48m·낙양 20m vs 황하 12m)만
  // 하천이 패드 안에서도 제 수면 높이를 지킨다. 그 밖의 거점은 패드 안이 평평하게 유지된다.
  const prot = riverD < Infinity && hubBase - riverBank <= HUB_RIVER_CUT;
  const protF = !prot ? 0 : hubW >= 1 ? 1
    : hubBase - riverBank < -HUB_RIVER_CUT ? hubW : clamp01((hubW - 0.99) / 0.01);
  if (includeSites) {
    // 다리 진입 평탄화(다리 전체+양안 진입부를 둑 높이로). 하천이 패드를 뚫지 않는 거점
    // 패드 안에서는 덮지 않는다 — 거점 안 다리는 거점이 평평하다.
    const bpad = bridgePadInfluence(wx, wz);
    if (bpad && protF < 1) {
      const span = Math.max(8, Math.abs(bpad.y - h) / 0.25);
      const w = bpad.d <= 0 ? 1 : bpad.d < span ? 1 - smooth(bpad.d / span) : 0;
      if (w > 0) h = h * (1 - w) + bpad.y * w;
    }
  }
  // 하천 단면: 채널(RIVER_BANK 안쪽)은 하천 높이로, 바깥은 주변 지형(h)으로 완만하게 섞는다
  // (스커트가 깊은 거점 주변에서도 절벽이 생기지 않는다).
  if (riverD < Infinity) {
    let span = blendFor(riverBank - h, RIVER_BLEND);
    if (hubW > 0) span = span * (1 - hubW) + Math.min(span, HUB_RIVER_SPAN) * hubW;
    let w = riverD <= RIVER_BANK ? 1
      : riverD < RIVER_BANK + span ? 1 - smooth((riverD - RIVER_BANK) / span) : 0;
    w *= 1 - protF;
    if (w > 0) h = h * (1 - w) + riverTarget * w;
  }
  if (includeSites) {
    const site = siteInfluence(wx, wz, base);
    if (site) {
      // 객잔·폐사찰 평탄 패드(발자국+1.5m 는 가중치 1)는 허브·관도·하천 블렌드보다 우선한다.
      // 예전에는 허브 블렌드가 마지막에 덮어써 산자락 부지가 기울고 건물이 묻혔다.
      const w = clamp01(site.w);
      h = h * (1 - w) + site.target * w;
    }
  }
  return h;
}
function flattenedHeight(wx, wz, base) { return flattenFeatures(wx, wz, base); }

const _lakeCache = new Map();
function lakeInCell(ix, iz) {
  const key = ix + "," + iz;
  if (_lakeCache.has(key)) return _lakeCache.get(key);
  let lake = null;
  const rnd = hashAt(ix, iz, 211);
  if (rnd() < 0.5) {
    const r = 12 + rnd() * 12;
    const depth = 0.55 + rnd() * 0.65;
    const x = (ix + 0.5) * LAKE_CELL + (rnd() - 0.5) * 170;
    const z = (iz + 0.5) * LAKE_CELL + (rnd() - 0.5) * 170;
    const terrain = terrainAtWorld(x, z).terrain;
    const skip = (terrain === "desert" && rnd() < 0.7) || (terrain === "snow" && rnd() < 0.5);
    if (!skip) {
      let blocked = false;
      const influence = r * LAKE_SHORE;
      for (const b of hubMasks()) {
        const d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX),
          Math.max(b.minZ - z, 0, z - b.maxZ));
        if (d < influence + 22) { blocked = true; break; }
      }
      if (!blocked) for (const s of routeSegs())
        if (distToSeg(x, z, s.ax, s.az, s.bx, s.bz) < influence + 18) { blocked = true; break; }
      if (!blocked) for (const s of riverSegments())
        if (distToSeg(x, z, s.ax, s.az, s.bx, s.bz) - s.widthMeters / 2 < influence + 16) {
          blocked = true; break;
        }
      if (!blocked) for (const p of GEOGRAPHY.ports) {
        const pw = portWorldPos(p);
        if (Math.hypot(pw.x - x, pw.z - z) < influence + 20) { blocked = true; break; }
      }
      if (!blocked) for (const bp of allBridgePoints())
        if (Math.hypot(bp.x - x, bp.z - z) < influence + 20) { blocked = true; break; }
      if (!blocked) {
        const reach = influence + 20;
        const x0 = Math.floor((x - reach) / CHUNK), x1 = Math.floor((x + reach) / CHUNK);
        const z0 = Math.floor((z - reach) / CHUNK), z1 = Math.floor((z + reach) / CHUNK);
        for (let cx = x0; cx <= x1 && !blocked; cx++)
          for (let cz = z0; cz <= z1 && !blocked; cz++) {
            const s = siteForChunk(cx, cz);
            if (s && Math.abs(s.x - x) < s.hw + influence + 14 &&
                Math.abs(s.z - z) < s.hd + influence + 14) blocked = true;
          }
      }
      const lakeBase = corridorBaseHeight(x, z);
      const shore = r * LAKE_SHORE;
      let minBank = lakeBase;
      for (let a = 0; a < 8 && !blocked; a++) {
        const ang = a / 8 * Math.PI * 2;
        for (const rr of [0, r, shore]) {
          const px = x + Math.cos(ang) * rr, pz = z + Math.sin(ang) * rr;
          if (flattenFeatures(px, pz, terrainBaseHeight(px, pz), true) > 0.01) {
            blocked = true; break;
          }
          minBank = Math.min(minBank, corridorBaseHeight(px, pz));
        }
      }
      if (!blocked)
        lake = { id: `${ix},${iz}`, x, z, r, depth,
          waterY: minBank - 0.1 };
    }
  }
  _lakeCache.set(key, lake);
  return lake;
}

const _lakeNear = new Map();
function lakesForCell(ix, iz) {
  const key = geoKey(ix, iz);
  let list = _lakeNear.get(key);
  if (list) return list;
  list = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const lake = lakeInCell(ix + dx, iz + dz);
      if (lake) list.push(lake);
    }
  _lakeNear.set(key, list);
  return list;
}
function lakeInPointCell(wx, wz) {
  const list = lakesForCell(Math.floor(wx / LAKE_CELL), Math.floor(wz / LAKE_CELL));
  let best = null, bestDist = Infinity;
  for (const lake of list) {
    const d = Math.hypot(wx - lake.x, wz - lake.z);
    if (d < bestDist) { bestDist = d; best = lake; }
  }
  return best ? { ...best, dist: bestDist, inside: bestDist <= best.r,
    influence: best.r * LAKE_SHORE } : null;
}

export function lakeAtWorld(wx, wz) { return lakeInPointCell(wx, wz); }
export function lakeWaterAtWorld(wx, wz) {
  const lake = lakeAtWorld(wx, wz);
  return lake && lake.inside ? lake.waterY : null;
}
export function lakesInRect(minX, maxX, minZ, maxZ) {
  const out = [];
  const ix0 = Math.floor(minX / LAKE_CELL) - 1, ix1 = Math.floor(maxX / LAKE_CELL) + 1;
  const iz0 = Math.floor(minZ / LAKE_CELL) - 1, iz1 = Math.floor(maxZ / LAKE_CELL) + 1;
  for (let ix = ix0; ix <= ix1; ix++)
    for (let iz = iz0; iz <= iz1; iz++) {
      const lake = lakeInCell(ix, iz);
      if (!lake) continue;
      const d = Math.hypot(Math.max(minX - lake.x, 0, lake.x - maxX),
        Math.max(minZ - lake.z, 0, lake.z - maxZ));
      if (d <= lake.r * LAKE_SHORE) out.push(lake);
    }
  return out;
}

export function wildTerrainHeight(wx, wz) {
  const base = terrainBaseHeight(wx, wz);
  let h = flattenedHeight(wx, wz, base);
  const lake = lakeInPointCell(wx, wz);
  if (lake) {
    const d = Math.hypot(wx - lake.x, wz - lake.z);
    const shore = lake.r * LAKE_SHORE;
    if (d < shore) {
      if (d <= lake.r) {
        const t = d / lake.r;
        h = lake.waterY - lake.depth * Math.pow(Math.max(0, 1 - t * t), 1.15);
      } else {
        const t = smooth((d - lake.r) / (shore - lake.r));
        const bank = Math.max(h, lake.waterY + 0.12);
        h = lake.waterY * (1 - t) + bank * t;
      }
    }
  }
  return h;
}

export function wildTerrainSample(wx, wz) {
  const height = wildTerrainHeight(wx, wz);
  const e = 1.2;
  const gx = (wildTerrainHeight(wx + e, wz) - wildTerrainHeight(wx - e, wz)) / (2 * e);
  const gz = (wildTerrainHeight(wx, wz + e) - wildTerrainHeight(wx, wz - e)) / (2 * e);
  return { height, gx, gz, grade: Math.hypot(gx, gz) };
}

export function siteAtWorldChunk(cx, cz) { return siteForChunk(cx, cz); }

/** 이 지점이 하천 둑보다 5m 이상 높은 거점 평탄 패드 안인가 — 하천이 패드를 뚫고 지나간다
 *  (아미산 71m vs 장강 48m·낙양 20m vs 황하 12m). wilderness.js 는 이런 청크에서도
 *  하천·다리·나루터를 그려야 물길이 끊기지 않는다. */
export function hubPadYieldsRiver(wx, wz) {
  const list = flatIndex().get(Math.floor(wx / FLAT_CELL) + "," + Math.floor(wz / FLAT_CELL));
  if (!list) return false;
  let hubW = 0, hubBase = 0;
  for (const feat of list) {
    if (feat.type !== 0) continue;
    const b = feat.b;
    const d = Math.hypot(Math.max(b.minX - wx, 0, wx - b.maxX), Math.max(b.minZ - wz, 0, wz - b.maxZ));
    const w = d <= HUB_FLAT ? 1 : d < HUB_FLAT + b.span ? 1 - smooth((d - HUB_FLAT) / b.span) : 0;
    if (w > hubW) { hubW = w; hubBase = b.base; }
  }
  if (hubW < 1) return false; // 패드 밖(블렌드 스커트)은 원래 하천을 그린다
  const surf = riverElevationAt(wx, wz);
  return !!surf && hubBase - (surf.elev + 0.5) > HUB_RIVER_CUT;
}
/** 거점 평탄 패드가 제 하천에 뚫리는 거점(아미산·낙양)인가 — 이 거점은 야외 미리보기 실루엣
 *  (평평한 원반·건물)이 파인 하천 골짜기 위에 떠 보이므로 미리보기를 세우지 않는다. */
export function hubPadCarved(hubId) {
  const port = GEOGRAPHY.ports.find((p) => p.hubId === hubId);
  if (!port) return false;
  const pw = portWorldPos(port);
  return hubPadYieldsRiver(pw.x, pw.z);
}

const _previewFloatCache = new Map();
/** 야외 거점 미리보기(평평한 원반·건물 실루엣)가 지형 위에 떠 보이게 되는 거점인가.
 *  미리보기 원반은 hubBase 높이의 평면인데, 그 안에 하천이 패드를 뚫고 지나가거나(아미산·낙양)
 *  지형이 2.5m 넘게 낮아지는 곳(화산 자락·곤륜)이 있으면 원반 가장자리가 허공에 뜬다.
 *  이런 거점은 미리보기를 세우지 않는다(거점에 닿으면 거점 씬이 정상 로드된다). */
export function hubPreviewWouldFloat(hubId) {
  if (_previewFloatCache.has(hubId)) return _previewFloatCache.get(hubId);
  let res = false;
  const layout = hubLayoutOf(hubId); const b = layout && layout.bounds;
  if (b) {
    if (hubPadCarved(hubId)) res = true;
    else {
      const hw = hubWorldPos(hubId), base = hubBaseElevation(hubId);
      const rad = Math.max(Math.abs(b.minX), b.maxX, Math.abs(b.minZ), b.maxZ) + 6;
      let minT = Infinity;
      for (let r = 24; r <= rad && minT > base - 2.5; r += 24)
        for (let a = 0; a < 12; a++) {
          const x = hw.x + Math.cos(a * Math.PI / 6) * r, z = hw.z + Math.sin(a * Math.PI / 6) * r;
          const t = wildTerrainHeight(x, z);
          if (t < minT) minT = t;
        }
      res = base - minT > 2.5;
    }
  }
  _previewFloatCache.set(hubId, res);
  return res;
}

const _previewSkirtCache = new Map();
/** 떠 보이는 거점 실루엣의 벽 연장 깊이(m). 지면 원반 없이 건물 벽을
 *  이만큼 아래로 늘려 가장 낮은 지형에도 닿게 한다 (실루엣 생략 금지 —
 *  진입 전에 건물이 안 보이다 도착 순간 나타나는 팝인의 원인이었다).
 *  떠 보이지 않는 거점은 0 (기존 원반 실루엣). */
export function hubPreviewSkirtDepth(hubId) {
  if (_previewSkirtCache.has(hubId)) return _previewSkirtCache.get(hubId);
  let depth = 0;
  if (hubPreviewWouldFloat(hubId)) {
    const layout = hubLayoutOf(hubId), b = layout && layout.bounds;
    const hw = hubWorldPos(hubId), base = hubBaseElevation(hubId);
    let minT = base;
    if (b && hw) {
      for (let x = b.minX - 12; x <= b.maxX + 12; x += 8)
        for (let z = b.minZ - 12; z <= b.maxZ + 12; z += 8)
          minT = Math.min(minT, wildTerrainHeight(hw.x + x, hw.z + z));
    }
    depth = Math.min(48, Math.max(6, base - minT + 2));
  }
  _previewSkirtCache.set(hubId, depth);
  return depth;
}

// ---------- 야외 다리·나루터 계획 (wilderness.js 렌더·물리와 테스트가 같은 수식을 쓴다) ----------
// 2027-01-01: 예전엔 wilderness.js 가 상판·부두를 절대 gy=0 에 세워 상승 하천(장강 47m·위수 44m·아메 52.6m)에서 70m 아래 묻혔다. 이어서 상판이 관도 곡선을 따라 물 밖 양안까지 뻗고,
// 중앙에는 배가 지날 수 있는 아치를 올린다. 모든 좌표는 월드 좌표다.
const _bridgePlanCache = new Map();
/** 다리 하나의 계획: 곡선 상판 표본(top=상판 윗면) · 양끝 경사로 · 물가 교각. */
export function bridgePlan(bp) {
  const key = bp.x.toFixed(2) + "," + bp.z.toFixed(2);
  if (_bridgePlanCache.has(key)) return _bridgePlanCache.get(key);
  const core = bridgeCore(bp);
  if (!core) return null;
  const samples = core.samples;
  const sampleAtArc = (s) => {
    const arr = samples;
    if (s <= arr[0].s) return { ...arr[0] };
    const last = arr[arr.length - 1];
    if (s >= last.s) return { ...last };
    let lo = 0, hi = arr.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m].s <= s) lo = m; else hi = m; }
    const a = arr[lo], b = arr[hi], f = (s - a.s) / Math.max(1e-9, b.s - a.s);
    let tx = a.tx + (b.tx - a.tx) * f, tz = a.tz + (b.tz - a.tz) * f;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    return { s, x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx, tz,
      top: a.top + (b.top - a.top) * f, w: a.w + (b.w - a.w) * f, base: a.base + (b.base - a.base) * f };
  };
  // 양끝 경사로: 상판 끝 → 실제 지면(둑 평탄 패드 높이). 높이 차가 크면 길이를 2.4~9m 로 늘린다.
  const ramps = [];
  for (const endIdx of [0, 1]) {
    const pe = endIdx === 0 ? samples[0] : samples[samples.length - 1];
    const dirSign = endIdx === 0 ? -1 : 1;
    const outX = pe.tx * dirSign, outZ = pe.tz * dirSign;
    const headingOut = Math.atan2(outX, outZ);
    const deckY = pe.top;
    let L = 9, gY = 0;
    for (let cand = 2.4; cand <= 9.001; cand += 0.2) {
      gY = wildTerrainHeight(pe.x + outX * cand, pe.z + outZ * cand);
      if (Math.abs(deckY - gY) / cand <= 0.3) { L = cand; break; }
    }
    const gx = pe.x + outX * L, gz = pe.z + outZ * L;
    gY = wildTerrainHeight(gx, gz);
    ramps.push({ end: dirSign, x: pe.x, z: pe.z, heading: headingOut, outX, outZ, L,
      groundY: gY, deckY, slope: Math.atan2(deckY - gY, L),
      cx: (pe.x + gx) / 2, cz: (pe.z + gz) / 2, groundX: gx, groundZ: gz });
  }
  // 교각은 양쪽 물가 안쪽에 하나씩 — 강 중심선에서 가장 먼(폭/2 - 1.8m) 표본, 항로(중심선) 밖.
  const width = bp.widthMeters;
  const pickPier = (side) => {
    let best = null;
    for (const smp of samples) {
      const dS = smp.s - core.sB;
      if (side < 0 ? dS >= 0 : dS <= 0) continue;
      const r = riverAtWorld(smp.x, smp.z);
      if (r.riverId !== bp.riverId) continue;
      if (r.distMeters > width / 2 - 1.8 || r.distMeters < 5.5) continue;
      if (!best || r.distMeters > best.perp) best = { smp, perp: r.distMeters, dS };
    }
    if (!best) {
      const target = core.sB + side * Math.min(core.span * 0.25, 18);
      let bs = samples[0], bd = Infinity;
      for (const smp of samples) { const dd = Math.abs(smp.s - target); if (dd < bd) { bd = dd; bs = smp; } }
      const r = riverAtWorld(bs.x, bs.z);
      best = { smp: bs, perp: r.distMeters, dS: bs.s - core.sB };
    }
    return best;
  };
  const piers = [-1, 1].map((side) => {
    const b = pickPier(side);
    const smp = b.smp;
    const wAt = (riverElevationAt(smp.x, smp.z) || {}).elev ?? smp.w;
    return { d: b.dS, px: smp.x, pz: smp.z, heading: smp.heading, perp: b.perp,
      foot: Math.min(wildTerrainHeight(smp.x, smp.z), wAt) - 0.4, top: smp.top - 0.1,
      deckY: smp.top, waterY: wAt };
  });
  // 최대 상판 기울기(걷기 경사) — 아치 하강 + 수면 경사 합.
  let maxDeckSlope = 0;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const grad = Math.abs(b.top - a.top) / Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z));
    maxDeckSlope = Math.max(maxDeckSlope, Math.atan(grad));
  }
  const atB = sampleAtArc(core.sB);
  const waterMax = Math.max(...samples.map((q) => q.w));
  const bpCenter = { x: bp.x, z: bp.z, top: atB.top, w: atB.w };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const grow = (x, z) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; };
  for (const q of samples) grow(q.x, q.z);
  for (const r of ramps) { grow(r.x, r.z); grow(r.groundX, r.groundZ); }
  for (const q of piers) grow(q.px, q.pz);
  const plan = { bp, core, g: core.g, routeKey: core.g.key,
    minX, maxX, minZ, maxZ,
    samples, sampleAtArc, span: core.span, len: core.span,
    s0: core.s0, s1: core.s1, sB: core.sB,
    heading: Math.atan2(bp.roadHeadingX, bp.roadHeadingZ),
    sinH: bp.roadHeadingX, cosH: bp.roadHeadingZ,
    navigable: core.navigable, rise: core.rise,
    deckNeg: samples[0].top, deckPos: samples[samples.length - 1].top,
    deckCenter: atB.top, bpCenter, waterMax, wB: core.wB,
    clearanceTop: atB.top - atB.w,
    clearanceUnder: atB.top - BRIDGE_DECK_THICK - atB.w,
    cabinTop: BOAT_CABIN_TOP_ABOVE_WATER,
    deckUnderBoatMargin: atB.top - BRIDGE_DECK_THICK - atB.w - BOAT_CABIN_TOP_ABOVE_WATER,
    maxDeckSlope, ramps, piers };
  _bridgePlanCache.set(key, plan);
  return plan;
}

/** 나루터 부두 하나의 치수: 기준 높이 = 실제 수면, 상판 = 수면 + 0.73m. 월드 좌표. */
export function portPlan(port) {
  const pw = portWorldPos(port);
  const at = riverAtWorld(pw.x, pw.z);
  const heading = Math.atan2(at.headingX, at.headingZ);
  const sinH = Math.sin(heading), cosH = Math.cos(heading);
  const surf = riverElevationAt(pw.x, pw.z);
  const baseY = surf ? surf.elev : 0;
  const dockTop = baseY + 0.73;
  const ramps = [];
  for (const end of [-1, 1]) {
    const cx = pw.x + sinH * end * 8.5, cz = pw.z + cosH * end * 8.5;
    const raw = wildTerrainHeight(cx + sinH * end, cz + cosH * end);
    const groundY = Math.max(raw, baseY + 0.03); // 바닥이 수면보다 낮으면 수면 위까지만
    ramps.push({ end, cx, cz, groundY, slope: Math.atan2(dockTop - groundY, 2.0) });
  }
  const pillars = [[-1.4, -6], [1.4, -6], [-1.4, 6], [1.4, 6]].map(([sx, sz]) => {
    const x = pw.x + sx * cosH + sz * sinH, z = pw.z - sx * sinH + sz * cosH;
    // 부두 상판 위 0.22m(난간 기둥)부터 하상·지면까지 닿게 길이를 늘린다.
    return { x, z, bottom: Math.min(wildTerrainHeight(x, z), baseY + 0.55) - 0.25, top: baseY + 0.95 };
  });
  // 등롱은 부두 상판 위(안쪽 가장자리)에 세운다.
  const lantern = { x: pw.x + cosH * 1.45 + sinH * 5.5, z: pw.z - sinH * 1.45 + cosH * 5.5, y: dockTop };
  return { port, x: pw.x, z: pw.z, heading, sinH, cosH, baseY, dockTop, ramps, pillars, lantern };
}
