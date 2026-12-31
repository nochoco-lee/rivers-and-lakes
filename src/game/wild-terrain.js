import { GEOGRAPHY, WORLD_ROUTES, bridgePoints, distToSeg, hubLayoutOf, hubWorldPos, lonLatFromWorld, nearestRange, portWorldPos, riverAtWorld, riverSegments, terrainAt, terrainAtWorld, worldFromLonLat } from "./data.js";

export const WILD_LAKE_WATER_Y = 0.08;
const LAKE_CELL = 300;
const CHUNK = 36;
const GEO_STEP = 60, GEO_SMOOTH_R = 1, GEO_MAX = 11.5, HILL_FLOOR = 0.45;
const ROAD_FLAT = 4.6, ROAD_BLEND = 46;
const RIVER_FLAT = 6, RIVER_BLEND = 46;
const HUB_FLAT = 4, HUB_BLEND = 46;
const SITE_FLAT = 1.5, SITE_BLEND = 42;
const LAKE_SHORE = 3.4;
const BIOMES = ["plain", "water", "mountain", "desert", "snow", "jungle"];

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (t) => { const u = clamp01(t); return u * u * (3 - 2 * u); };

function hashAt(cx, cz, salt) {
  let s = (cx * 374761393 + cz * 668265263 + salt * 2246822519) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

let _hubMasks = null;
function hubMasks() {
  if (_hubMasks) return _hubMasks;
  _hubMasks = GEOGRAPHY.hubs.map((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    const b = hubLayoutOf(h.id)?.bounds;
    if (b) return { minX: w.x + b.minX, maxX: w.x + b.maxX, minZ: w.z + b.minZ, maxZ: w.z + b.maxZ };
    return { minX: w.x - 40, maxX: w.x + 40, minZ: w.z - 40, maxZ: w.z + 40 };
  });
  return _hubMasks;
}

let _routeSegs = null;
function routeSegs() {
  if (_routeSegs) return _routeSegs;
  _routeSegs = [];
  for (const rt of WORLD_ROUTES) {
    const a = hubWorldPos(rt.from), b = hubWorldPos(rt.to);
    if (a && b) _routeSegs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z,
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
      minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) });
  }
  return _routeSegs;
}

let _riverSegs = null;
function riverBoxes() {
  if (_riverSegs) return _riverSegs;
  _riverSegs = riverSegments().map((s) => ({
    ...s, minX: Math.min(s.ax, s.bx), maxX: Math.max(s.ax, s.bx),
    minZ: Math.min(s.az, s.bz), maxZ: Math.max(s.az, s.bz),
  }));
  return _riverSegs;
}

const _siteCache = new Map(), _siteCells = new Map();
function siteForChunk(cx, cz) {
  const key = cx + "," + cz;
  if (_siteCache.has(key)) return _siteCache.get(key);
  const roll = hashAt(cx, cz, 99)();
  if (roll >= 0.06) {
    _siteCache.set(key, null);
    return null;
  }
  const centerX = cx * CHUNK + CHUNK / 2, centerZ = cz * CHUNK + CHUNK / 2;
  const nearHub = GEOGRAPHY.hubs.some((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    return Math.hypot(w.x - centerX, w.z - centerZ) < 40;
  });
  const terrain = terrainAtWorld(centerX, centerZ).terrain;
  let kind = nearHub || terrain === "desert" || terrain === "snow" ? null
    : roll < 0.03 ? "inn" : "shrine";
  const wx = centerX - 10, wz = centerZ;
  if (kind && riverAtWorld(wx, wz).nearBank) kind = null;
  const size = kind === "inn" ? { w: 11, d: 8 } : kind === "shrine" ? { w: 8.5, d: 6 } : null;
  const site = kind ? { kind, x: wx, z: wz, hw: size.w / 2, hd: size.d / 2 } : null;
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
function sitePadFactor(wx, wz) {
  const ix = Math.floor(wx / FLAT_CELL), iz = Math.floor(wz / FLAT_CELL);
  let factor = 1;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      for (const s of sitesInCell(ix + dx, iz + dz)) {
        const ddx = Math.max(s.x - s.hw - wx, 0, wx - (s.x + s.hw));
        const ddz = Math.max(s.z - s.hd - wz, 0, wz - (s.z + s.hd));
        const d = Math.hypot(ddx, ddz);
        if (d <= SITE_FLAT) return 0;
        if (d < SITE_FLAT + SITE_BLEND)
          factor = Math.min(factor, smooth((d - SITE_FLAT) / SITE_BLEND));
      }
  return factor;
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
  const hubPad = HUB_FLAT + HUB_BLEND;
  for (const b of hubMasks()) add({ type: 0, minX: b.minX - hubPad, maxX: b.maxX + hubPad,
    minZ: b.minZ - hubPad, maxZ: b.maxZ + hubPad, b });
  const addSeg = (type, s, pad) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const len = Math.hypot(dx, dz) || 1;
    const n = Math.max(1, Math.ceil(len / 96));
    for (let i = 0; i < n; i++) {
      const ax = s.ax + dx * i / n, az = s.az + dz * i / n;
      const bx = s.ax + dx * (i + 1) / n, bz = s.az + dz * (i + 1) / n;
      add({ type, minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad,
        minZ: Math.min(az, bz) - pad, maxZ: Math.max(az, bz) + pad,
        s: { ax, az, bx, bz, widthMeters: s.widthMeters } });
    }
  };
  const roadPad = ROAD_FLAT + ROAD_BLEND;
  for (const s of routeSegs()) addSeg(1, s, roadPad);
  for (const s of riverBoxes()) addSeg(2, s, s.widthMeters / 2 + RIVER_FLAT + RIVER_BLEND);
  _flatIndex = idx;
  return idx;
}

function flatFactor(wx, wz) {
  let f = 1;
  const list = flatIndex().get(Math.floor(wx / FLAT_CELL) + "," + Math.floor(wz / FLAT_CELL));
  if (list) for (const feat of list) {
    if (feat.type === 0) {
      const b = feat.b;
      const dx = Math.max(b.minX - wx, 0, wx - b.maxX);
      const dz = Math.max(b.minZ - wz, 0, wz - b.maxZ);
      const d = Math.hypot(dx, dz);
      if (d <= HUB_FLAT) return 0;
      if (d < HUB_FLAT + HUB_BLEND) f = Math.min(f, smooth((d - HUB_FLAT) / HUB_BLEND));
    } else if (feat.type === 1) {
      const s = feat.s;
      const d = distToSeg(wx, wz, s.ax, s.az, s.bx, s.bz);
      if (d <= ROAD_FLAT) return 0;
      if (d < ROAD_FLAT + ROAD_BLEND) f = Math.min(f, smooth((d - ROAD_FLAT) / ROAD_BLEND));
    } else {
      const s = feat.s;
      const d = distToSeg(wx, wz, s.ax, s.az, s.bx, s.bz) - s.widthMeters / 2;
      if (d <= RIVER_FLAT) return 0;
      if (d < RIVER_FLAT + RIVER_BLEND) f = Math.min(f, smooth((d - RIVER_FLAT) / RIVER_BLEND));
    }
  }
  f *= sitePadFactor(wx, wz);
  return f;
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
  const elev = info.elevation;
  const kind = info.terrain;
  const range = nearestRange(lon, lat);
  const ridge = Math.min(1, range.height * Math.exp(-(range.distDeg * range.distDeg) / 0.12) / 4200);
  const weights = [0, 0, 0, 0, 0, 0];
  weights[BIOMES.indexOf(kind)] = 1;
  node = { elev, ridge, weights };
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
function geoFields(wx, wz) {
  const gx = Math.floor(wx / GEO_STEP), gz = Math.floor(wz / GEO_STEP);
  const ux = smooth(wx / GEO_STEP - gx), uz = smooth(wz / GEO_STEP - gz);
  const a = smoothGeoNode(gx, gz), b = smoothGeoNode(gx + 1, gz);
  const c = smoothGeoNode(gx, gz + 1), d = smoothGeoNode(gx + 1, gz + 1);
  const lerp = (p, q, t) => p + (q - p) * t;
  const weights = BIOMES.map((_, i) =>
    lerp(lerp(a.weights[i], b.weights[i], ux), lerp(c.weights[i], d.weights[i], ux), uz));
  const elev = lerp(lerp(a.elev, b.elev, ux), lerp(c.elev, d.elev, ux), uz);
  const ridge = lerp(lerp(a.ridge, b.ridge, ux), lerp(c.ridge, d.ridge, ux), uz);
  return { elev, ridge, weights };
}
function macroHeight(elev) {
  return Math.min(9.5, 0.0022 * elev + Math.log1p(elev / 140));
}
function biomeMicro(wx, wz, weights, ridge) {
  const w = (i, v) => weights[i] * v;
  const duneAng = 0.62, dc = Math.cos(duneAng), ds = Math.sin(duneAng);
  const mScale = 0.7 + 0.55 * ridge;
  return w(0, 0.42 * Math.sin(wx * 0.039 + wz * 0.028 + 0.7) +
            0.22 * Math.sin(wx * -0.031 + wz * 0.058 + 2.1)) +
    w(1, 0.12 * Math.sin(wx * 0.032 + wz * 0.021 + 1.4)) +
    w(2, mScale * (1.05 * Math.sin(wx * 0.084 + wz * 0.032 + 0.6) +
            0.5 * Math.sin(wx * -0.045 + wz * 0.095 + 1.9))) +
    w(3, 1.15 * Math.sin((wx * dc + wz * ds) * 0.121 + 0.4) +
            0.35 * Math.sin((wx * -ds + wz * dc) * 0.06 + 2.5)) +
    w(4, 1.15 * Math.sin(wx * 0.063 + wz * 0.039 + 1.1) +
            0.45 * Math.sin(wx * -0.048 + wz * 0.092 + 0.3)) +
    w(5, 0.9 * Math.sin(wx * 0.092 + wz * 0.047 + 2.7) +
            0.4 * Math.sin(wx * -0.066 + wz * 0.118 + 0.8));
}
function rolling(wx, wz) {
  const f = geoFields(wx, wz);
  return HILL_FLOOR + clamp01((macroHeight(f.elev) + biomeMicro(wx, wz, f.weights, f.ridge)) / GEO_MAX) * (GEO_MAX - HILL_FLOOR);
}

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
        const dx = Math.max(b.minX - x, 0, x - b.maxX);
        const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
        if (Math.hypot(dx, dz) < influence + 22) { blocked = true; break; }
      }
      if (!blocked) for (const s of routeSegs()) {
        if (distToSeg(x, z, s.ax, s.az, s.bx, s.bz) < influence + 18) { blocked = true; break; }
      }
      if (!blocked) for (const s of riverSegments()) {
        if (distToSeg(x, z, s.ax, s.az, s.bx, s.bz) - s.widthMeters / 2 < influence + 16) {
          blocked = true; break;
        }
      }
      if (!blocked) for (const p of GEOGRAPHY.ports) {
        const pw = portWorldPos(p);
        if (Math.hypot(pw.x - x, pw.z - z) < influence + 20) { blocked = true; break; }
      }
      if (!blocked) for (const bp of bridgePoints()) {
        if (Math.hypot(bp.x - x, bp.z - z) < influence + 20) { blocked = true; break; }
      }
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
      if (!blocked) lake = { id: `${ix},${iz}`, x, z, r, depth, waterY: WILD_LAKE_WATER_Y };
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

export function lakeAtWorld(wx, wz) {
  return lakeInPointCell(wx, wz);
}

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
      const dx = Math.max(minX - lake.x, 0, lake.x - maxX);
      const dz = Math.max(minZ - lake.z, 0, lake.z - maxZ);
      if (Math.hypot(dx, dz) <= lake.r * LAKE_SHORE) out.push(lake);
    }
  return out;
}

export function wildTerrainHeight(wx, wz) {
  let h = rolling(wx, wz) * flatFactor(wx, wz);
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
        h = lake.waterY * (1 - t) + h * t;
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

export function siteAtWorldChunk(cx, cz) {
  return siteForChunk(cx, cz);
}
