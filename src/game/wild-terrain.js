import { GEOGRAPHY, WORLD_ROUTES, bridgePoints, distToSeg, hubLayoutOf, hubWorldPos, lonLatFromWorld, nearestRange, portWorldPos, riverAtWorld, riverSegments, terrainAt, terrainAtWorld, worldFromLonLat } from "./data.js";
import { imperialRoadTerrainSegments } from "./imperial-road.js";

export const WILD_LAKE_WATER_Y = 0.08;
const LAKE_CELL = 300;
const CHUNK = 36;
const GEO_STEP = 60, GEO_SMOOTH_R = 1;
const ELEV_SCALE = 1 / 40;
const HILL_FLOOR = 0.6;
const ROAD_FLAT = 4.6, ROAD_BLEND = 28;
const RIVER_FLAT = 6, RIVER_BLEND = 28;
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
  return best ? { elev: corridorBaseHeight(wx, wz) - 0.5, dist: bd,
    widthMeters: best.widthMeters, riverId: best.riverId } : null;
}

const _siteCache = new Map(), _siteCells = new Map();
function siteForChunk(cx, cz) {
  const key = cx + "," + cz;
  if (_siteCache.has(key)) return _siteCache.get(key);
  const roll = hashAt(cx, cz, 99)();
  if (roll >= 0.06) { _siteCache.set(key, null); return null; }
  const centerX = cx * CHUNK + CHUNK / 2, centerZ = cz * CHUNK + CHUNK / 2;
  const wx = centerX - 10, wz = centerZ;
  // 거점 건물 영역(레이아웃 bounds + 평탄 패드 여유) 안에는 길가 건물을 두지 않는다.
  // 예전 반경 40m 검사는 큰 거점(공동 ±252m·개봉 ±308m)의 경계 모서리까지 못 막아,
  // 부지 패드가 거점 평탄면을 덮어 거점 기준고도를 흔들었다 (wild-terrain.test 거점 경계).
  const nearHub = GEOGRAPHY.hubs.some((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    const layout = hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds, m = 18;
      return wx > w.x + b.minX - m && wx < w.x + b.maxX + m &&
        wz > w.z + b.minZ - m && wz < w.z + b.maxZ + m;
    }
    return Math.hypot(w.x - centerX, w.z - centerZ) < 40;
  });
  const terrain = terrainAtWorld(centerX, centerZ).terrain;
  let kind = nearHub || terrain === "desert" || terrain === "snow" ? null
    : roll < 0.03 ? "inn" : "shrine";
  if (kind && riverAtWorld(wx, wz).nearBank) kind = null;
  const size = kind === "inn" ? { w: 11, d: 8 } : kind === "shrine" ? { w: 8.5, d: 6 } : null;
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
  let roadW = 0, riverW = 0;
  if (list) for (const feat of list) {
    if (feat.type === 0) {
      const b = feat.b;
      const d = Math.hypot(Math.max(b.minX - wx, 0, wx - b.maxX),
        Math.max(b.minZ - wz, 0, wz - b.maxZ));
      const w = d <= HUB_FLAT ? 1 : d < HUB_FLAT + b.span
        ? 1 - smooth((d - HUB_FLAT) / b.span) : 0;
      if (w > hubW) { hubW = w; hubBase = b.base; }
    } else {
      const s = feat.s;
      const isRiver = feat.type === 2;
      const d = distToSeg(wx, wz, s.ax, s.az, s.bx, s.bz) -
        (isRiver ? s.widthMeters / 2 : 0);
      const flat = isRiver ? RIVER_FLAT : ROAD_FLAT;
      const target = corr - (isRiver ? 0.35 : 0);
      const span = blendFor(target - base, isRiver ? RIVER_BLEND : ROAD_BLEND);
      const w = d <= flat ? 1 : d < flat + span ? 1 - smooth((d - flat) / span) : 0;
      if (isRiver) riverW = Math.max(riverW, w);
      else roadW = Math.max(roadW, w);
    }
  }
  add(riverW, corr - 0.35, 2);
  add(roadW, corr, 4);
  if (weightOnly) return clamp01(Math.max(hubW, rawSum));
  const outside = wsum === 0 ? base
    : base + clamp01(rawSum) * (tsum / wsum - base);
  let h = hubBase * hubW + outside * (1 - hubW);
  if (includeSites) {
    const site = siteInfluence(wx, wz, base);
    if (site) {
      // 객잔·폐사찰 평탄 패드(발자국+1.5m 는 가중치 1)는 허브·관도·강 블렌드보다 우선한다.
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
      if (!blocked) for (const bp of bridgePoints())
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
