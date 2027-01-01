// imperial-road.js — 야외 관도(官道) 곡선 중심선 · 품질(포장도) · 길가 등롱 순수 모델
// THREE·DOM 없음 → node 테스트에서 직접 검증한다.
//
// 설계 (2026-01-01 사용자 지시):
//  - 거점 사이 관도는 직선이 아니라 결정적 저주파 곡선으로 휘어 돌아간다.
//    (같은 노선이면 어느 방향에서 보든 같은 곡선 — from|to 를 정렬한 정규 키)
//  - 거점 경계(bounds) 안에서는 옆 오프셋이 정확히 0 → 문/성문과 어긋나지 않는다.
//    다리(bridgePoints)·강 건넘 지점 근처에서도 0으로 수렴 → 다리 상판과 이어진다.
//  - 거점 변두리(경계에서 120m 이내)는 넓고 잘 닦인 관도(폭 ~7.4m, quality 1),
//    중간(120~450m)은 점점 좁아지고 흙길로 변하며, 깊은 야생(450m 밖)은
//    희미한 오솔길(폭 ~3.7m, quality 0)로 자연에 거의 묻힌다.
//  - 길 위(포장도 품질 > 0.3)를 걸으면 완만한 발걸음 보너스(+10% 이내).
//    길 밖 야생을 가로지르는 지름길은 그대로 빠르지만, 관도 옆 수풀에서
//    산적이 튀어나올 수 있다(매복 지점은 중심선에서 옆으로 12~22m).
import { WORLD_ROUTES, bridgePoints, hubLayoutOf, hubWorldPos, GEOGRAPHY } from "./data.js";

export const ROAD_W_NONE = 3.7;   // 깊은 야생의 희미한 흙길 (m, 전체 폭)
export const ROAD_W_MID = 5.55;   // 중간 구간 (m) — quality 0.5
export const ROAD_W_FULL = 7.4;   // 거점 근처 넓은 관도 (m)
export const ROAD_TAPER_HUB = 150;    // 거점 경계 밖에서 곡선이 최대로 휘기까지 (m)
export const ROAD_TAPER_BRIDGE = 130; // 다리에서 곡선이 0으로 수렴하는 거리 (m)
export const ROAD_QUALITY_FULL_DIST = 120; // 거점 경계에서 이 거리까지는 quality 1
export const ROAD_QUALITY_FADE_DIST = 450; // 이 거리 밖은 quality 0 (희미한 오솔길)
export const ROAD_SPEED_BONUS_THRESHOLD = 0.3;
export const ROAD_SPEED_BONUS_MAX = 0.10;
export const ROAD_AMBUSH_LATERAL_MIN = 12;
export const ROAD_AMBUSH_LATERAL_MAX = 22;
export const ROAD_AMBUSH_HUB_CLEARANCE = 90; // 거점 안전 구역 밖(경계에서 90m 밖)
export const ROAD_AMBUSH_INN_CLEARANCE = 70; // 길가 객잔 안전 구역 밖
export const ROAD_AMBUSH_COOLDOWN_GAME_MIN = 540; // 게임 시간 9시간 쿨다운
export const ROAD_BEACON_INNER_RADIUS = 13;
export const ROAD_BEACON_OUTER_RADIUS = 26;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v) => { const u = clamp01(v); return u * u * (3 - 2 * u); };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function hash01(h, k) {
  let x = (h + Math.imul(k, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 두 거점 id 의 방향 무관 정규 노선 키 (from|to 정렬). */
export function canonicalRouteKey(from, to) {
  return from <= to ? `${from}|${to}` : `${to}|${from}`;
}

// ---------- 거점 경계(bounds)와 변두리 거리 ----------
let _hubRects = null;
function hubRects() {
  if (_hubRects) return _hubRects;
  _hubRects = GEOGRAPHY.hubs.map((h) => {
    const w = hubWorldPos(h.id);
    const b = hubLayoutOf(h.id)?.bounds;
    const minX = w.x + (b ? b.minX : -40), maxX = w.x + (b ? b.maxX : 40);
    const minZ = w.z + (b ? b.minZ : -40), maxZ = w.z + (b ? b.maxZ : 40);
    return { id: h.id, x: w.x, z: w.z, minX, maxX, minZ, maxZ };
  });
  return _hubRects;
}

/** 점에서 가장 가까운 거점 경계(bounds) 사각형까지의 거리 (안이면 0). */
export function hubEdgeDistanceAt(x, z) {
  let best = Infinity;
  for (const r of hubRects()) {
    const dx = Math.max(r.minX - x, 0, x - r.maxX);
    const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
  }
  return best;
}

/** 거점 경계 변두리 거리(m) → 관도 품질 0..1 (가까우면 1, 깊은 야생 0). */
export function roadQualityFromEdge(edgeDist) {
  if (edgeDist <= ROAD_QUALITY_FULL_DIST) return 1;
  if (edgeDist >= ROAD_QUALITY_FADE_DIST) return 0;
  return 1 - smooth01((edgeDist - ROAD_QUALITY_FULL_DIST) /
    (ROAD_QUALITY_FADE_DIST - ROAD_QUALITY_FULL_DIST));
}

/** quality → 관도 전체 폭(m). near 7.4 / mid 5.55 / far 3.7. */
export function roadWidthForQuality(q) {
  const u = clamp01(q);
  return ROAD_W_NONE + (ROAD_W_FULL - ROAD_W_NONE) * u;
}
export function roadHalfWidthForQuality(q) { return roadWidthForQuality(q) / 2; }

/** 거점 경계에서 도는 점의 관도 품질. */
export function roadQualityAt(x, z) { return roadQualityFromEdge(hubEdgeDistanceAt(x, z)); }

// ---------- 노선 곡선 기하 ----------
function rayExitDistance(r, x, z, ux, uz) {
  const tx = ux > 1e-9 ? (r.maxX - x) / ux : ux < -1e-9 ? (r.minX - x) / ux : Infinity;
  const tz = uz > 1e-9 ? (r.maxZ - z) / uz : uz < -1e-9 ? (r.minZ - z) / uz : Infinity;
  return Math.max(0, Math.min(tx, tz));
}

function buildRouteGeom(fromId, toId) {
  const from = fromId <= toId ? fromId : toId;
  const to = fromId <= toId ? toId : fromId;
  const key = `${from}|${to}`;
  const a = hubWorldPos(from), b = hubWorldPos(to);
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  // 진행 방향 왼쪽 법선(수직). canonical 방향이 고정이라 반대 방향 노선도 같은 곡선을 쓴다.
  const nx = -uz, nz = ux;
  const ra = hubRects().find((r) => r.id === from);
  const rb = hubRects().find((r) => r.id === to);
  const dEdgeA = ra ? rayExitDistance(ra, a.x, a.z, ux, uz) : 40;
  const dEdgeB = rb ? rayExitDistance(rb, b.x, b.z, -ux, -uz) : 40;
  const seed = hashString(key);
  const ph1 = hash01(seed, 1) * Math.PI * 2;
  const ph2 = hash01(seed, 2) * Math.PI * 2;
  const free = len - dEdgeA - dEdgeB - 2 * ROAD_TAPER_HUB;
  const amplitude = free <= 0 ? 0 : Math.min(45, free * 0.32, len * 0.035);
  // 이 노선 위에 놓인 다리 지점(직선 교차점)의 t — 곡선이 다리에서 정확히 0으로 수렴한다.
  const bridges = [];
  for (const bp of bridgePoints()) {
    if (canonicalRouteKey(bp.fromHubId, bp.toHubId) !== key) continue;
    const t = clamp01(((bp.x - a.x) * ux + (bp.z - a.z) * uz) / len);
    bridges.push({ t, x: bp.x, z: bp.z });
  }
  const g = {
    key, from, to, ax: a.x, az: a.z, bx: b.x, bz: b.z,
    len, ux, uz, nx, nz, dEdgeA, dEdgeB, amplitude, ph1, ph2, bridges,
    points: null,
  };
  g.points = buildPolyline(g, Math.max(8, Math.ceil(len / 8)));
  // 월드 누적 호길이(arcLen): 청크 경계·노선 접합에서도 이어지는 도로 UV 와
  // 다리 구간 실측에 쓴다. (t 는 곡선 옆 오프셋 때문에 실제 거리와 조금 다르다)
  let arc = 0;
  g.points.forEach((p, i) => {
    if (i) arc += Math.hypot(p.x - g.points[i - 1].x, p.z - g.points[i - 1].z);
    p.arcLen = arc;
  });
  g.totalArc = arc;
  g.arcT = g.points.map((p) => p.t);
  g.arcS = g.points.map((p) => p.arcLen);
  return g;
}

/** 노선 g 의 t 위치에서의 누적 호길이(m). 청크·노선이 달라도 같은 월드 기준이다. */
export function imperialRoadArcLength(g, t) {
  const u = clamp01(t);
  const T = g.arcT, L = g.arcS;
  if (!T || !T.length) return u * g.len;
  if (u <= T[0]) return L[0];
  if (u >= T[T.length - 1]) return L[L.length - 1];
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= u) lo = mid; else hi = mid; }
  const f = (u - T[lo]) / Math.max(1e-9, T[hi] - T[lo]);
  return L[lo] + (L[hi] - L[lo]) * f;
}

/** 누적 호길이 s(m)에 해당하는 t (0..1). 노선 길이 밖은 양끝으로 클램프한다. */
export function imperialRoadTAtArc(g, s) {
  const T = g.arcT, L = g.arcS;
  if (!T || !T.length) return clamp01(s / Math.max(1e-9, g.len));
  if (s <= L[0]) return T[0];
  if (s >= L[L.length - 1]) return T[T.length - 1];
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid] <= s) lo = mid; else hi = mid; }
  const f = (s - L[lo]) / Math.max(1e-9, L[hi] - L[lo]);
  return T[lo] + (T[hi] - T[lo]) * f;
}

let _routeGeoms = null, _routeGeomMap = null;
/** 모든 WORLD_ROUTES 의 곡선 기하 (캐시). */
export function imperialRoadGeometries() {
  if (_routeGeoms) return _routeGeoms;
  _routeGeoms = [];
  _routeGeomMap = new Map();
  for (const r of WORLD_ROUTES) {
    const key = canonicalRouteKey(r.from, r.to);
    if (_routeGeomMap.has(key)) continue;
    const g = buildRouteGeom(r.from, r.to);
    _routeGeoms.push(g);
    _routeGeomMap.set(key, g);
  }
  return _routeGeoms;
}
export function imperialRoadGeometry(from, to) {
  imperialRoadGeometries();
  return _routeGeomMap.get(canonicalRouteKey(from, to)) || null;
}

/** t(0=A → 1=B) 에서 중심선의 옆 오프셋(m). 거점 경계·다리 근처에서 정확히 0. */
export function imperialRoadOffset(g, t) {
  if (!g.amplitude) return 0;
  const distA = t * g.len, distB = (1 - t) * g.len;
  const env = smooth01((distA - g.dEdgeA) / ROAD_TAPER_HUB) *
    smooth01((distB - g.dEdgeB) / ROAD_TAPER_HUB);
  if (env <= 0) return 0;
  const shape = 0.68 * Math.sin(2 * Math.PI * t + g.ph1) +
    0.32 * Math.sin(4 * Math.PI * t + g.ph2);
  let bridgeWin = 1;
  for (const b of g.bridges) {
    const w = smooth01(Math.abs(t - b.t) * g.len / ROAD_TAPER_BRIDGE);
    if (w < bridgeWin) bridgeWin = w;
  }
  return g.amplitude * env * shape * bridgeWin;
}

/** t 위치의 곡선 중심선 좌표만 (접선 미분 없이 빠르게). 다리 구간 실측용. */
export function imperialRoadPosition(g, t) {
  const u = clamp01(t);
  const off = imperialRoadOffset(g, u);
  return { t: u, x: g.ax + g.ux * g.len * u + g.nx * off,
    z: g.az + g.uz * g.len * u + g.nz * off, offset: off };
}
/** t 위치의 곡선 중심선 좌표·접선·품질·폭. */
export function imperialRoadPointAt(g, t) {
  const u = clamp01(t);
  const pos = imperialRoadPosition(g, u);
  const off = pos.offset, x = pos.x, z = pos.z;
  // 접선 = 직선 진행 + 옆 오프셋 미분 (수치 미분, 곡률이 완만해 1m 이하 오차)
  const eps = 0.0006;
  const t0 = Math.max(0, u - eps), t1 = Math.min(1, u + eps);
  const dOff = (imperialRoadOffset(g, t1) - imperialRoadOffset(g, t0)) / Math.max(1e-6, t1 - t0);
  let tx = g.ux * g.len + g.nx * dOff, tz = g.uz * g.len + g.nz * dOff;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  const quality = roadQualityAt(x, z);
  const halfWidth = roadHalfWidthForQuality(quality);
  return { routeKey: g.key, from: g.from, to: g.to, t: u, x, z, tx, tz,
    offset: off, quality, halfWidth, arcLen: imperialRoadArcLength(g, u) };
}

function buildPolyline(g, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const off = imperialRoadOffset(g, t);
    const x = g.ax + g.ux * g.len * t + g.nx * off;
    const z = g.az + g.uz * g.len * t + g.nz * off;
    const quality = roadQualityAt(x, z);
    pts.push({ x, z, t, quality, halfWidth: roadHalfWidthForQuality(quality) });
  }
  return pts;
}

/**
 * 지형 평탄화·산 클리어런스용 곡선 구간 목록 (maxLen 이하 길이의 직선 조각).
 * 반환: [{ax,az,bx,bz,t0,t1,routeKey,from,to}] — WORLD_ROUTES 순서와 같다.
 */
const _terrainSegCache = new Map();
export function imperialRoadTerrainSegments(maxLen = 48) {
  const key = String(maxLen);
  if (_terrainSegCache.has(key)) return _terrainSegCache.get(key);
  const out = [];
  for (const g of imperialRoadGeometries()) {
    const n = Math.max(2, Math.ceil(g.len / Math.max(8, maxLen)));
    let prev = imperialRoadPointAt(g, 0);
    for (let i = 1; i <= n; i++) {
      const t1 = i / n;
      const p = imperialRoadPointAt(g, t1);
      out.push({ ax: prev.x, az: prev.z, bx: p.x, bz: p.z, t0: prev.t, t1: p.t,
        routeKey: g.key, from: g.from, to: g.to });
      prev = p;
    }
  }
  _terrainSegCache.set(key, out);
  return out;
}

// ---------- 청크별 1m 표본 (굽은 관도 리본 메시용) ----------
const CHUNK_CAND_CELL = 36;
let _chunkCandidates = null;
function chunkCandidates() {
  if (_chunkCandidates) return _chunkCandidates;
  _chunkCandidates = new Map();
  for (const g of imperialRoadGeometries()) {
    for (const p of g.points) {
      const cx0 = Math.floor((p.x - 12) / CHUNK_CAND_CELL);
      const cx1 = Math.floor((p.x + 12) / CHUNK_CAND_CELL);
      const cz0 = Math.floor((p.z - 12) / CHUNK_CAND_CELL);
      const cz1 = Math.floor((p.z + 12) / CHUNK_CAND_CELL);
      for (let cx = cx0; cx <= cx1; cx++)
        for (let cz = cz0; cz <= cz1; cz++) {
          const k = cx + "," + cz;
          let set = _chunkCandidates.get(k);
          if (!set) _chunkCandidates.set(k, set = new Set());
          set.add(g);
        }
    }
  }
  return _chunkCandidates;
}

const _chunkRuns = new Map();
/**
 * 야외 청크(cx,cz) 안에 들어오는 관도 중심선의 1m 간격 표본 구간들.
 * 청크 경계에서 세그먼트 중점이 어느 청크에 속하느냐로 나누므로 이웃 청크와
 * 끝점을 공유해 이음매가 없다. 물 절단(강·호수)은 wilderness.js 가 표본마다 판정한다.
 * 반환: [{ routeKey, points:[{x,z,t,tx,tz,quality,halfWidth}] }]
 */
export function imperialRoadRunsForChunk(cx, cz, chunk = CHUNK_CAND_CELL) {
  const key = cx + "," + cz + "," + chunk;
  const cached = _chunkRuns.get(key);
  if (cached) return cached;
  if (_chunkRuns.size > 500) _chunkRuns.clear();
  const minX = cx * chunk, maxX = minX + chunk;
  const minZ = cz * chunk, maxZ = minZ + chunk;
  const pad = 12;
  const insidePad = (p) => p.x >= minX - pad && p.x <= maxX + pad &&
    p.z >= minZ - pad && p.z <= maxZ + pad;
  const runs = [];
  const cand = chunkCandidates().get(cx + "," + cz);
  if (cand) for (const g of cand) {
    const pts = g.points;
    let i = 0;
    while (i < pts.length) {
      if (!insidePad(pts[i])) { i++; continue; }
      let j = i;
      while (j + 1 < pts.length && insidePad(pts[j + 1])) j++;
      const tStart = pts[Math.max(0, i - 1)].t;
      const tEnd = pts[Math.min(pts.length - 1, j + 1)].t;
      const n = Math.max(1, Math.ceil((tEnd - tStart) * g.len)); // 1m 간격
      let cur = [], prev = null;
      for (let k = 0; k <= n; k++) {
        const t = clamp01(tStart + (tEnd - tStart) * k / n);
        const p = imperialRoadPointAt(g, t);
        if (prev) {
          const mx = (prev.x + p.x) / 2, mz = (prev.z + p.z) / 2;
          if (mx >= minX && mx < maxX && mz >= minZ && mz < maxZ) {
            if (!cur.length) cur.push(prev);
            cur.push(p);
          } else if (cur.length) {
            runs.push({ routeKey: g.key, points: cur }); cur = [];
          }
        }
        prev = p;
      }
      if (cur.length) runs.push({ routeKey: g.key, points: cur });
      i = j + 1;
    }
  }
  _chunkRuns.set(key, runs);
  return runs;
}

// ---------- 가장 가까운 관도 찾기 (공간 격자) ----------
const GRID_CELL = 64;
let _roadGrid = null;
function roadGrid() {
  if (_roadGrid) return _roadGrid;
  const grid = new Map();
  const geoms = imperialRoadGeometries();
  for (const g of geoms) {
    const pts = g.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const seg = { g, p0, p1 };
      const x0 = Math.floor((Math.min(p0.x, p1.x) - 1) / GRID_CELL);
      const x1 = Math.floor((Math.max(p0.x, p1.x) + 1) / GRID_CELL);
      const z0 = Math.floor((Math.min(p0.z, p1.z) - 1) / GRID_CELL);
      const z1 = Math.floor((Math.max(p0.z, p1.z) + 1) / GRID_CELL);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const k = cx + "," + cz;
          let arr = grid.get(k);
          if (!arr) grid.set(k, arr = []);
          arr.push(seg);
        }
    }
  }
  _roadGrid = grid;
  return grid;
}

/**
 * 점 (x,z) 에서 가장 가까운 관도 중심선까지의 정보.
 * maxDist(m) 까지만 찾는다. 없으면 null.
 * 반환: { routeKey, from, to, t, centerX, centerZ, tx, tz, distance, lateral, side,
 *          quality, halfWidth, width }
 */
export function nearestImperialRoad(x, z, maxDist = 32) {
  const grid = roadGrid();
  const r = Math.max(1, Math.ceil(maxDist / GRID_CELL));
  const cx = Math.floor(x / GRID_CELL), cz = Math.floor(z / GRID_CELL);
  let best = null, bestD = Infinity;
  const seen = new Set();
  for (let dx = -r; dx <= r; dx++)
    for (let dz = -r; dz <= r; dz++) {
      const arr = grid.get((cx + dx) + "," + (cz + dz));
      if (!arr) continue;
      for (const seg of arr) {
        if (seen.has(seg)) continue;
        seen.add(seg);
        const { p0, p1 } = seg;
        const sx = p1.x - p0.x, sz = p1.z - p0.z;
        const l2 = sx * sx + sz * sz || 1e-9;
        const u = clamp01(((x - p0.x) * sx + (z - p0.z) * sz) / l2);
        const qx = p0.x + sx * u, qz = p0.z + sz * u;
        const d = Math.hypot(x - qx, z - qz);
        if (d < bestD) {
          bestD = d;
          best = { seg, u, qx, qz };
        }
      }
    }
  if (!best || bestD > maxDist) return null;
  const { seg, u, qx, qz } = best;
  const { p0, p1, g } = seg;
  const sx = p1.x - p0.x, sz = p1.z - p0.z;
  const sl = Math.hypot(sx, sz) || 1;
  const tx = sx / sl, tz = sz / sl;
  const px = tz, pz = -tx; // 진행 방향 오른쪽 법선
  const lateral = (x - qx) * px + (z - qz) * pz;
  const quality = p0.quality + (p1.quality - p0.quality) * u;
  const halfWidth = p0.halfWidth + (p1.halfWidth - p0.halfWidth) * u;
  const t = p0.t + (p1.t - p0.t) * u;
  return {
    routeKey: g.key, from: g.from, to: g.to, t,
    centerX: qx, centerZ: qz, tx, tz,
    distance: bestD, lateral, side: lateral >= 0 ? 1 : -1,
    quality, halfWidth, width: halfWidth * 2,
  };
}

// ---------- 길 위 발걸음 보너스 ----------
/** 관도 품질(0..1) → 도보 속도 배율. quality > 0.3 일 때만 +0~10%, 길 밖은 1.0. */
export function roadSpeedFactor(quality) {
  if (typeof quality !== "number" || !(quality > ROAD_SPEED_BONUS_THRESHOLD)) return 1;
  const k = clamp01((quality - ROAD_SPEED_BONUS_THRESHOLD) / (1 - ROAD_SPEED_BONUS_THRESHOLD));
  return 1 + ROAD_SPEED_BONUS_MAX * k;
}
export function isOnImperialRoad(road, extra = 0.35) {
  return !!road && road.distance <= road.halfWidth + extra;
}

// ---------- 수풀 산적 매복 ----------
/** 0..1 난수 → 관도 옆 매복 거리 12~22m. */
export function ambushLateralFromRoll(roll) {
  return ROAD_AMBUSH_LATERAL_MIN +
    clamp01(Number.isFinite(roll) ? roll : 0.5) * (ROAD_AMBUSH_LATERAL_MAX - ROAD_AMBUSH_LATERAL_MIN);
}
/** 관도 중심선에서 옆(side=±1)으로 lateral 만큼 떨어진 수풀 매복 지점. */
export function roadsideAmbushPoint(road, side = 1, lateral = 15) {
  const lat = clamp(lateral, ROAD_AMBUSH_LATERAL_MIN, ROAD_AMBUSH_LATERAL_MAX);
  const s = side < 0 ? -1 : 1;
  const px = road.tz, pz = -road.tx; // 진행 방향 오른쪽 법선
  return { x: road.centerX + px * s * lat, z: road.centerZ + pz * s * lat,
    lateral: lat, side: s };
}
/** 쿨다운(게임 분)이 지났는가. */
export function ambushReady(lastGameMin, nowGameMin,
  cooldown = ROAD_AMBUSH_COOLDOWN_GAME_MIN) {
  if (lastGameMin === null || lastGameMin === undefined || !Number.isFinite(lastGameMin)) return true;
  return nowGameMin - lastGameMin >= cooldown;
}
/**
 * 수풀 매복이 허용되는지 순수 판정.
 * state: { hubEdgeDist, innDist, recoverGrace, activeCount, maxActive, onRoad,
 *          lastGameMin, nowGameMin, blocked }
 */
export function bushAmbushAllowed(state) {
  if (state.blocked) return false;
  if (state.recoverGrace) return false;
  if (!state.onRoad) return false;
  if (!(state.hubEdgeDist >= ROAD_AMBUSH_HUB_CLEARANCE)) return false;
  if (!(state.innDist >= ROAD_AMBUSH_INN_CLEARANCE)) return false;
  if (!(state.activeCount < state.maxActive)) return false;
  return ambushReady(state.lastGameMin, state.nowGameMin);
}

// ---------- 길가 객잔 4방향 8등롱 유도선 ----------
/**
 * 객잔 중심(siteX, siteZ) 둘레 4방향(±X, ±Z) inner(13m)·outer(26m) 8개 등롱 자리.
 * 반환: [{ x, z, ring: "inner"|"outer", dir: "+X"|"-X"|"+Z"|"-Z", radius }]
 * 순서: inner 4개 → outer 4개. outer 에서 inner 로 13m, inner 에서 객잔 벽까지 7.5~9m.
 */
export function roadsideInnBeaconPlan(siteX, siteZ) {
  const dirs = [
    { dir: "+X", dx: 1, dz: 0 }, { dir: "-X", dx: -1, dz: 0 },
    { dir: "+Z", dx: 0, dz: 1 }, { dir: "-Z", dx: 0, dz: -1 },
  ];
  const out = [];
  for (const ring of ["inner", "outer"]) {
    const radius = ring === "inner" ? ROAD_BEACON_INNER_RADIUS : ROAD_BEACON_OUTER_RADIUS;
    for (const d of dirs)
      out.push({ x: siteX + d.dx * radius, z: siteZ + d.dz * radius,
        ring, dir: d.dir, radius });
  }
  return out;
}
