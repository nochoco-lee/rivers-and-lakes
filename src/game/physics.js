// physics.js — 충돌체/플랫폼/지면 판정
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js?v=202612270153";

// ---------- 충돌/지면 ----------
// colliders: 벽 등 XZ AABB (top 아래에 있을 때만 막음)
// platforms: 올라설 수 있는 윗면 (지붕/담장/탁자)
export const colliders = [], platforms = [], ramps = []; // ramps: 산길 경사로
// 공간 인덱스 (2026-12-27 항주 10배 확장): 충돌체 수천 개를 매번 전수 검사하면
// 큰 도시에서 틱이 무거워진다. 16m 격자에 등록해 근처 것만 검사한다.
// 배열이 교체/추가되면 길이·첫 원소 변화로 감지해 다시 만든다.
const CELL = 16;
function makeIndex(arr) {
  const map = new Map();
  for (const c of arr) {
    const x0 = Math.floor(c.minX / CELL), x1 = Math.floor(c.maxX / CELL);
    const z0 = Math.floor(c.minZ / CELL), z1 = Math.floor(c.maxZ / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const key = cx + "," + cz;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(c);
    }
  }
  return map;
}
let colIndex = null, colIndexLen = -1, colIndexFirst = null;
let colNearCache = new Map(); // 셀 -> 3x3 합본 (충돌체가 정적이라 캐시 가능)
let platIndex = null, platIndexLen = -1, platIndexFirst = null;
function nearColliders(x, z) {
  if (colliders.length < 240) return colliders; // 작은 거점은 전수 검사가 싸다
  if (!colIndex || colIndexLen !== colliders.length || colIndexFirst !== colliders[0]) {
    colIndex = makeIndex(colliders);
    colIndexLen = colliders.length; colIndexFirst = colliders[0];
    colNearCache = new Map();
  }
  // 셀 경계 너머 충돌체도 반경 안에 닿을 수 있어 3x3 셀을 합친다 (중복 제거, 캐시)
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const key = cx + "," + cz;
  let out = colNearCache.get(key);
  if (!out) {
    const set = new Set();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      for (const c of colIndex.get((cx + dx) + "," + (cz + dz)) || []) set.add(c);
    out = [...set];
    colNearCache.set(key, out);
  }
  return out;
}
function nearPlatforms(x, z) {
  if (platforms.length < 240) return platforms;
  if (!platIndex || platIndexLen !== platforms.length || platIndexFirst !== platforms[0]) {
    platIndex = makeIndex(platforms);
    platIndexLen = platforms.length; platIndexFirst = platforms[0];
  }
  return platIndex.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)) || [];
}
export function addCollider(x, z, w, d, top) { colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top }); }
export function addPlatform(x, z, w, d, top) { platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top }); }
export function addRamp(minX, maxX, minZ, maxZ, axis, h0, h1) {
  ramps.push({ minX, maxX, minZ, maxZ, axis, h0, h1 });
}
export function groundHeight(x, z, feetY) {
  let g = 0;
  for (const p of nearPlatforms(x, z))
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && p.top <= feetY + 0.55)
      g = Math.max(g, p.top);
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const t = r.axis === "z" ? (z - r.minZ) / (r.maxZ - r.minZ)
                             : (x - r.minX) / (r.maxX - r.minX);
    const h = r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t));
    if (h <= feetY + 0.55) g = Math.max(g, h);
  }
  return g;
}
export function resolveColliders(pos, radius, feetY) {
  // 겹친 충돌체 사이에서 한쪽으로 밀려 다른 쪽에 박히는 끼임을 줄이려 2회 반복
  for (let pass = 0; pass < 2; pass++)
  for (const c of nearColliders(pos.x, pos.z)) {
    if (feetY >= c.top - 0.3) continue; // 위에 올라선 상태면 통과
    const nx = Math.max(c.minX, Math.min(pos.x, c.maxX));
    const nz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius;
        // 면 정중앙으로 부딪히면 접선 성분이 없어 영원히 막힌다 → 가까운 모서리 쪽으로 미끄러뜨림
        if (Math.abs(dx) > Math.abs(dz)) pos.z += Math.sign(pos.z - (c.minZ + c.maxZ) / 2 || 1) * 0.03;
        else if (Math.abs(dz) > Math.abs(dx)) pos.x += Math.sign(pos.x - (c.minX + c.maxX) / 2 || 1) * 0.03;
      }
      else { // 중심이 박스 안: 가장 가까운 면으로 밀어냄
        const l = pos.x - c.minX, r = c.maxX - pos.x, b = pos.z - c.minZ, f = c.maxZ - pos.z;
        const m = Math.min(l, r, b, f);
        if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
        else if (m === b) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
      }
    }
  }
}

// 스폰/회복용 지면 높이: 지붕·성벽 윗면 같은 좁은 플랫폼은 지면으로 치지 않는다.
// 테라스·산채처럼 넓은 플랫폼(area>=300)과 경사로, 낮은 발판만 지면이다.
export function spawnSurfaceHeight(x, z) {
  let g = 0;
  for (const p of nearPlatforms(x, z)) {
    if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
    const area = (p.maxX - p.minX) * (p.maxZ - p.minZ);
    if (p.top <= 1.2 || area >= 300) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const t = r.axis === "z" ? (z - r.minZ) / (r.maxZ - r.minZ)
                             : (x - r.minX) / (r.maxX - r.minX);
    g = Math.max(g, r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t)));
  }
  return g;
}
// (x,z) 근처에서 건물 충돌체 안이 아닌 안전한 지면 지점을 찾는다.
// 도착 스폰이 건물 안/지붕 위/땅속이 되지 않게 하고, 회복 위치도 여기를 쓴다.
export function safeSpawnNear(x, z) {
  const b = S.bounds;
  const clampB = (v, lo, hi) => Math.max(lo + 0.6, Math.min(hi - 0.6, v));
  for (const r of [0, 1.6, 3.2, 4.8, 6.4, 8.5]) {
    const angles = r === 0 ? [0] : [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * Math.PI / 4);
    for (const a of angles) {
      const cx = clampB(x + Math.cos(a) * r, b.minX, b.maxX);
      const cz = clampB(z + Math.sin(a) * r, b.minZ, b.maxZ);
      const y = spawnSurfaceHeight(cx, cz);
      const blocked = nearColliders(cx, cz).some((c) =>
        cx > c.minX - 0.45 && cx < c.maxX + 0.45 &&
        cz > c.minZ - 0.45 && cz < c.maxZ + 0.45 && c.top > y + 0.55);
      if (!blocked) return { x: cx, y, z: cz };
    }
  }
  const fx = clampB(x, b.minX, b.maxX), fz = clampB(z, b.minZ, b.maxZ);
  return { x: fx, y: spawnSurfaceHeight(fx, fz), z: fz };
}

