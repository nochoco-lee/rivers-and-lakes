import { GEOGRAPHY, WORLD_ROUTES, bridgePoints, distToSeg, hubLayoutOf, hubWorldPos, portWorldPos, riverAtWorld, riverSegments, terrainAtWorld, worldFromLonLat } from "./data.js?v=202612311700";

export const WILD_LAKE_WATER_Y = 0.08;
const LAKE_CELL = 300;
const CHUNK = 36;
const HILL_AMP = 4.0, HILL_FLOOR = 0.55;
const ROAD_FLAT = 4.6, ROAD_BLEND = 25;
const RIVER_FLAT = 6, RIVER_BLEND = 27;
const HUB_FLAT = 4, HUB_BLEND = 30;
const SITE_FLAT = 1.5, SITE_BLEND = 24;
const LAKE_SHORE = 2.6;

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

const _siteCache = new Map();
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

function sitePadFactor(wx, wz) {
  const reach = 21;
  const x0 = Math.floor((wx - reach) / CHUNK), x1 = Math.floor((wx + reach) / CHUNK);
  const z0 = Math.floor((wz - reach) / CHUNK), z1 = Math.floor((wz + reach) / CHUNK);
  let factor = 1;
  for (let cx = x0; cx <= x1; cx++)
    for (let cz = z0; cz <= z1; cz++) {
      const key = cx + "," + cz;
      let s = _siteCache.get(key);
      if (s === undefined) s = siteForChunk(cx, cz);
      if (!s) continue;
      const dx = Math.max(s.x - s.hw - wx, 0, wx - (s.x + s.hw));
      const dz = Math.max(s.z - s.hd - wz, 0, wz - (s.z + s.hd));
      const d = Math.hypot(dx, dz);
      if (d <= SITE_FLAT) return 0;
      if (d < SITE_FLAT + SITE_BLEND)
        factor = Math.min(factor, smooth((d - SITE_FLAT) / SITE_BLEND));
    }
  return factor;
}

const FLAT_CELL = 128;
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

function rolling(wx, wz) {
  const n = 0.55
    + 0.26 * Math.sin(wx * 0.062 + wz * 0.038 + 0.7)
    + 0.16 * Math.sin(wx * -0.048 + wz * 0.088 + 2.1)
    + 0.10 * Math.sin((wx + wz) * 0.115 + 4.3)
    + 0.06 * Math.sin((wx - wz) * 0.165 + 1.2);
  return HILL_FLOOR + HILL_AMP * Math.max(0, n);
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
            if (s && Math.abs(s.x - x) < s.hw + r + 14 &&
                Math.abs(s.z - z) < s.hd + r + 14) blocked = true;
          }
      }
      if (!blocked) lake = { id: `${ix},${iz}`, x, z, r, depth, waterY: WILD_LAKE_WATER_Y };
    }
  }
  _lakeCache.set(key, lake);
  return lake;
}

function lakeInPointCell(wx, wz) {
  return lakeInCell(Math.floor(wx / LAKE_CELL), Math.floor(wz / LAKE_CELL));
}

export function lakeAtWorld(wx, wz) {
  const lake = lakeInPointCell(wx, wz);
  if (!lake) return null;
  const dist = Math.hypot(wx - lake.x, wz - lake.z);
  return { ...lake, dist, inside: dist <= lake.r, influence: lake.r * LAKE_SHORE };
}

export function lakeWaterAtWorld(wx, wz) {
  const lake = lakeAtWorld(wx, wz);
  return lake && lake.inside ? lake.waterY : null;
}

export function lakesInRect(minX, maxX, minZ, maxZ) {
  const out = [];
  const ix0 = Math.floor(minX / LAKE_CELL), ix1 = Math.floor(maxX / LAKE_CELL);
  const iz0 = Math.floor(minZ / LAKE_CELL), iz1 = Math.floor(maxZ / LAKE_CELL);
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
