// physics.js — 충돌체/플랫폼/지면 판정 (브라우저 런타임 배열 + 공간 인덱스)
// index.html에서 분리 (2026-12-27 구조화). 순수 수식은 collision-core.js 에 있고
// (노드 테스트 tests/navigation-clearance.test.ts 가 직접 검증), 여기서는 배열·공간
// 인덱스를 붙여 내보낸다. 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js";
import { wildTerrainSample } from "./wild-terrain.js";
import {
  STEP_UP, STEP_TOLERANCE, GROUND_STEP_MAX,
  PATH_MAX_GRADE, MAX_WALK_GRADE, CLIFF_MIN_GRADE, ROUGH_SPEED_FACTOR, SLIDE_SPEED,
  platformContains as corePlatformContains, colliderContains, rampContains as coreRampContains,
  rampHeightAt as coreRampHeightAt, rampGradient as coreRampGradient,
  waterAtFrom, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom,
  slopeSpeedFactor, adjustMoveForSlopeWith, slideVelocityAtWith, fallOutcome,
  isUnderRamp as coreIsUnderRamp, spawnSurfaceHeightFrom,
  resolveCollidersFrom, replaceWorldFromChunks,
} from "./collision-core.js";

export { STEP_UP, STEP_TOLERANCE, GROUND_STEP_MAX, PATH_MAX_GRADE, MAX_WALK_GRADE, CLIFF_MIN_GRADE,
  ROUGH_SPEED_FACTOR, SLIDE_SPEED, slopeSpeedFactor, fallOutcome };

// ---------- 충돌/지면 ----------
// colliders: 벽 등 XZ AABB (top 아래에 있을 때만 막음) 또는 원형(봉우리 산자락)
// platforms: 올라설 수 있는 윗면 (지붕/담장/탁자/마루)
export const colliders = [], platforms = [], ramps = []; // ramps: 산길/비탈 경사로
export const roughZones = []; // 길 밖 바위·수풀 구역 (이동 느려짐)
export const waterZones = []; // 물 구역 (경공 대시 중 수면 달리기)

// 공간 인덱스 (2026-12-27 항주 10배 확장): 충돌체 수천 개를 매번 전수 검사하면
// 큰 도시에서 틱이 무거워진다. 16m 격자에 등록해 근처 것만 검사한다.
// 지형 배열이 바뀌면 terrainRevision 이 올라가 인덱스·근처 캐시를 통째로 버린다
// (청크 교체처럼 길이·첫 원소가 같아 보여도 절대 낡은 캐시를 쓰지 않는다).
const CELL = 16;
let terrainRevision = 0;
const bumpTerrain = () => { terrainRevision++; };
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
let colIndex = null, colIndexRev = -1;
let colNearCache = new Map(); // 셀 -> 3x3 합본 (충돌체가 정적이라 캐시 가능)
let platIndex = null, platIndexRev = -1;
export function invalidateTerrainIndex() { colIndex = null; colIndexRev = -1; colNearCache = new Map(); platIndex = null; platIndexRev = -1; }
function nearColliders(x, z) {
  if (colliders.length < 240) return colliders; // 작은 거점은 전수 검사가 싸다
  if (!colIndex || colIndexRev !== terrainRevision) {
    colIndex = makeIndex(colliders); colIndexRev = terrainRevision; colNearCache = new Map();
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
  if (!platIndex || platIndexRev !== terrainRevision) {
    platIndex = makeIndex(platforms); platIndexRev = terrainRevision;
  }
  return platIndex.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL)) || [];
}
export function clearTerrain() {
  colliders.length = 0; platforms.length = 0; ramps.length = 0;
  roughZones.length = 0; waterZones.length = 0;
  bumpTerrain(); invalidateTerrainIndex();
}
export function addCollider(x, z, w, d, top, opts = {}) {
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top,
    bottom: opts.bottom ?? null,
    water: !!opts.water, step: !!opts.step && !opts.water });
  bumpTerrain();
}
// 원형 충돌체 (산봉우리 산자락). AABB 경계는 공간 인덱스용.
export function addCircleCollider(x, z, r, top, opts = {}) {
  colliders.push({ circle: true, cx: x, cz: z, r, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r,
    top, water: !!opts.water, step: !!opts.step && !opts.water });
  bumpTerrain();
}
export function addPlatform(x, z, w, d, top, opts = {}) {
  platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top,
    roofRect: opts.roofRect || null, step: !!opts.step,
    sky: !!opts.sky, tier: opts.tier || 0, kind: opts.kind || null });
  bumpTerrain();
}
// 회전 플랫폼 (다리 상판처럼 길 방향으로 놓인 판). heading은 yaw(atan2(dx,dz)).
// AABB 필드는 공간 인덱스용 경계 상자이고, 실제 포함 판정은 로컬 좌표로 한다.
export function addRotatedPlatform(cx, cz, halfW, halfL, heading, top, opts = {}) {
  const r = Math.hypot(halfW, halfL);
  platforms.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, top,
    ...(opts.bridge ? { bridge: true } : {}),
    rot: { cx, cz, halfW, halfL, sin: Math.sin(heading), cos: Math.cos(heading) } });
  bumpTerrain();
}
export function platformContains(p, x, z) { return corePlatformContains(p, x, z); }
// kind: "path"(산길) | "rough"(거친 비탈) | "slope"(완충 비탈) | "bridge" 등.
// 거친 비탈은 오를 수 있어도 바위·수풀로 느리고, 산길은 완만하고 빠르다.
// opts.step: 마루·문턱으로 이어지는 낮은 걷기 경사로(문 앞 2단 등). 지면 높이(groundHeight)와
// 발끝 승강에는 쓰이고 경사 판정(surfaceHeightAt)·지형(terrainAt)에서는 제외한다.
export function addRamp(minX, maxX, minZ, maxZ, axis, h0, h1, kind = "path", opts = {}) {
  ramps.push({ minX, maxX, minZ, maxZ, axis, h0, h1, kind, step: !!opts.step });
  bumpTerrain();
}
// 회전 경사로 (야외 다리·부두 끝): heading 방향으로 h0(fwd -halfL 끝) → h1(fwd +halfL 끝).
export function addRotatedRamp(cx, cz, halfW, halfL, heading, h0, h1, kind = "path") {
  const r = Math.hypot(halfW, halfL);
  ramps.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, h0, h1, kind, step: false,
    rot: { cx, cz, halfW, halfL, sin: Math.sin(heading), cos: Math.cos(heading) } });
  bumpTerrain();
}
export function addRoughZone(minX, maxX, minZ, maxZ) {
  roughZones.push({ minX, maxX, minZ, maxZ });
  bumpTerrain();
}
// opts.depth: 선언 수심(m). 운하·강·호수처럼 헤엄치는 물은 0.6 이상으로 선언한다
// (지면이 수면 바로 아래여도 하반신이 잠기는 수영이 된다 — water-state.js).
export function addWaterZone(minX, maxX, minZ, maxZ, surfaceY = 0.05, opts = {}) {
  waterZones.push({ minX, maxX, minZ, maxZ, surfaceY, depth: opts.depth });
  bumpTerrain();
}
// 회전 물 구역 (강 구간처럼 비스듬한 수면). heading은 강 하류 방향 yaw.
export function addRotatedWaterZone(cx, cz, halfW, halfL, heading, surfaceY = 0.05, opts = {}) {
  const r = Math.hypot(halfW, halfL);
  waterZones.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, surfaceY, depth: opts.depth,
    rot: { cx, cz, halfW, halfL, sin: Math.sin(heading), cos: Math.cos(heading) } });
  bumpTerrain();
}
export function addCircleWaterZone(cx, cz, r, surfaceY = 0.05, opts = {}) {
  waterZones.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, surfaceY, depth: opts.depth,
    circle: { cx, cz, r } });
  bumpTerrain();
}
export function shiftElevation(dy) {
  if (!dy) return;
  for (const c of colliders) { c.top += dy; if (c.bottom != null) c.bottom += dy; }
  for (const p of platforms) {
    p.top += dy;
    if (p.roofRect) p.roofRect.wallTopY += dy;
  }
  for (const r of ramps) { r.h0 += dy; r.h1 += dy; }
  for (const w of waterZones) w.surfaceY += dy;
  bumpTerrain(); invalidateTerrainIndex();
}
function wildBaseAt(x, z) {
  const w = S.wilderness;
  if (!w || !Number.isFinite(w.worldX0) || !Number.isFinite(w.worldZ0))
    return { height: S.hubBaseY || 0, gx: 0, gz: 0, grade: 0 };
  return wildTerrainSample(x + w.worldX0, z + w.worldZ0);
}
export function waterAt(x, z) { return waterAtFrom(waterZones, x, z); }
export function rampContains(r, x, z) { return coreRampContains(r, x, z); }
export function rampHeightAt(r, x, z) { return coreRampHeightAt(r, x, z); }
export function rampGradient(r) { return coreRampGradient(r); }
export function groundHeight(x, z, feetY) {
  // 순수 물리: 경지 잠금으로 발판을 건너뛰는 일이 없다 — 24개 하늘 기둥 전부가 진짜 지면/발판이다.
  const base = wildBaseAt(x, z);
  return groundHeightFrom(nearPlatforms(x, z), ramps, x, z, feetY, base ? base.height : 0);
}
// 지형 표면 높이: 지붕 같은 좁은 플랫폼은 제외하고 테라스·비탈·산길만 본다.
// 경사 판정(오를 수 있는가)은 이 표면 기준으로 한다.
export function surfaceHeightAt(x, z) {
  const base = wildBaseAt(x, z);
  return surfaceHeightAtFrom(nearPlatforms(x, z), nearColliders(x, z), ramps, x, z, base ? base.height : 0);
}
// 현재 지점 지형: 높이·경사도·기울기·노면 종류. 산길이 거친 비탈과 겹치면 산길 우선.
export function terrainAt(x, z, feetY = 99) {
  const base = wildBaseAt(x, z);
  return terrainAtFrom(nearPlatforms(x, z), nearColliders(x, z), ramps, roughZones, x, z, feetY, base);
}
// 이동 조정: 급경사(grade>0.70) 오르막 성분을 제거해 등고선으로 미끄러뜨린다.
// 경공 대시/공중(lightness)이면 급경사도 오른다. 절벽(표면 높이 급점프)도 같은 규칙.
export function adjustMoveForSlope(pos, dx, dz, lightness = false) {
  return adjustMoveForSlopeWith(surfaceHeightAt, terrainAt, pos, dx, dz, lightness);
}
// 급비탈 미끄러짐 속도 (서 있을 수 없는 경사). 경공 대시 중에는 호출하지 않는다.
export function slideVelocityAt(x, z, feetY) {
  return slideVelocityAtWith(terrainAt, x, z, feetY);
}
/** 경사로 슬래브 아래(속이 찬 비탈 속)에 있는가. */
export function isUnderRamp(x, z, feetY) { return coreIsUnderRamp(ramps, x, z, feetY); }
// 충돌체가 점 (x,z)에서 margin 안에 드는가 (원형은 중심 거리로).
function colliderWithin(c, x, z, m) {
  if (c.circle) return Math.hypot(x - c.cx, z - c.cz) <= c.r + m;
  return x > c.minX - m && x < c.maxX + m && z > c.minZ - m && z < c.maxZ + m;
}
/**
 * 접근 가능한 평지 지점 탐색 (퀘스트 수집물·적 스폰용).
 * 건물 안/지붕 아래, 경사로 위·아래, 물, 절벽 가장자리를 피하고
 * 앵커에서 가까운 평지를 돌려준다. 못 찾으면 null.
 * opts: { avoidRects: [{minX,maxX,minZ,maxZ}], avoidPoints: [{x,z}], minSep }
 */
export function accessibleFlatSpotNear(x, z, opts = {}) {
  const b = S.bounds || { minX: -90, maxX: 90, minZ: -90, maxZ: 90 };
  const avoidRects = opts.avoidRects || [];
  const avoidPoints = opts.avoidPoints || [];
  const minSep = opts.minSep ?? 2.4;
  const valid = (cx, cz) => {
    if (cx < b.minX + 1 || cx > b.maxX - 1 ||
        cz < b.minZ + 1 || cz > b.maxZ - 1) return null;
    if (avoidPoints.some((p) => Math.hypot(p.x - cx, p.z - cz) < minSep))
      return null;
    if (avoidRects.some((r) => cx > r.minX - 0.5 && cx < r.maxX + 0.5 &&
        cz > r.minZ - 0.5 && cz < r.maxZ + 0.5)) return null;
    // 경사로 위도 아래도 아닌 평지여야 한다
    if (ramps.some((r) => cx >= r.minX - 0.4 && cx <= r.maxX + 0.4 &&
        cz >= r.minZ - 0.4 && cz <= r.maxZ + 0.4)) return null;
    const y = spawnSurfaceHeight(cx, cz);
    // 머리 위 플랫폼(지붕·테라스 아래·건물 안)이 있으면 제외 — 단, 하늘에 떠 있는 매화장 하늘 기둥 발판은 제외하지 않는다
    if (nearPlatforms(cx, cz).some((p) => !p.sky && platformContains(p, cx, cz) &&
        p.top > y + 0.55)) return null;
    if (waterAt(cx, cz)) return null;
    if (nearColliders(cx, cz).some((c) => colliderWithin(c, cx, cz, 0.75) && c.top > y + 0.55))
      return null;
    // 사방 1.1m가 비슷한 높이면 걸어 닿을 수 있는 평지다 (절벽·탁자 위 제외)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const nx = cx + Math.cos(a) * 1.1, nz = cz + Math.sin(a) * 1.1;
      if (Math.abs(surfaceHeightAt(nx, nz) - y) > 0.4) return null;
      if (isUnderRamp(nx, nz, y)) return null;
    }
    return { x: cx, y, z: cz };
  };
  for (const r of [0, 1.5, 3, 4.5, 6, 8, 10, 13, 16, 20, 25, 30, 36, 44, 54, 66]) {
    const angles = r === 0 ? [0]
      : Array.from({ length: 16 }, (_, i) => i * Math.PI / 8 + r * 0.37);
    for (const a of angles) {
      const hit = valid(x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (hit) return hit;
    }
  }
  // 앵커 주변에서 못 찾으면 거점 전체를 격자로 훑어 가장 가까운 평지를 쓴다
  const grid = [];
  for (let gx = b.minX + 2; gx <= b.maxX - 2; gx += 2)
    for (let gz = b.minZ + 2; gz <= b.maxZ - 2; gz += 2)
      grid.push([Math.hypot(gx - x, gz - z), gx, gz]);
  grid.sort((p, q) => p[0] - q[0]);
  for (const [, gx, gz] of grid) {
    const hit = valid(gx, gz);
    if (hit) return hit;
  }
  return null;
}
export function resolveColliders(pos, radius, feetY, opts = {}) {
  resolveCollidersFrom(nearColliders(pos.x, pos.z), ramps, pos, radius, feetY, opts);
}
// 스폰/회복용 지면 높이: 지붕·성벽 윗면 같은 좁은 플랫폼은 지면으로 치지 않는다.
// 테라스·산채처럼 넓은 플랫폼(area>=300)과 경사로, 낮은 발판만 지면이다.
export function spawnSurfaceHeight(x, z) {
  const base = wildBaseAt(x, z);
  return spawnSurfaceHeightFrom(nearPlatforms(x, z), nearColliders(x, z), ramps, x, z, base ? base.height : 0);
}
// (x,z) 근처에서 건물 충돌체 안이 아닌 안전한 지면 지점을 찾는다.
// 도착 스폰이 건물 안/지붕 위/땅속이 되지 않게 하고, 회복 위치도 여기를 쓴다.
export function safeSpawnNear(x, z) {
  const b = S.bounds;
  const clampB = (v, lo, hi) => Math.max(lo + 0.6, Math.min(hi - 0.6, v));
  const free = (cx, cz) => {
    const y = spawnSurfaceHeight(cx, cz);
    const blocked = nearColliders(cx, cz).some((c) =>
      colliderWithin(c, cx, cz, 0.45) && c.top > y + 0.55 &&
      !(c.bottom != null && y + 1.8 <= c.bottom));
    return blocked ? null : { x: cx, y, z: cz };
  };
  // 도착 지점이 큰 건물과 겹치면 반경 8.5m로는 빠져나가지 못해 건물 안에서
  // 시작했다. 탐색 반경을 넓히고 각도도 촘촘히 본다.
  for (const r of [0, 1.6, 3.2, 4.8, 6.4, 8.5, 12, 16, 22, 30, 42, 60]) {
    const n = r <= 8.5 ? 8 : 16;
    const angles = r === 0 ? [0]
      : Array.from({ length: n }, (_, i) => i * Math.PI * 2 / n + r * 0.31);
    for (const a of angles) {
      const hit = free(clampB(x + Math.cos(a) * r, b.minX, b.maxX),
        clampB(z + Math.sin(a) * r, b.minZ, b.maxZ));
      if (hit) return hit;
    }
  }
  // 그래도 못 찾으면 거점 전체 격자를 가까운 순으로 훑는다. 막힌 원래 자리를
  // 그대로 반환해 건물 안에서 시작하는 일은 없게 한다.
  const grid = [];
  for (let gx = b.minX + 1.5; gx <= b.maxX - 1.5; gx += 3)
    for (let gz = b.minZ + 1.5; gz <= b.maxZ - 1.5; gz += 3)
      grid.push([Math.hypot(gx - x, gz - z), gx, gz]);
  grid.sort((p, q) => p[0] - q[0]);
  for (const [, gx, gz] of grid) {
    const hit = free(gx, gz);
    if (hit) return hit;
  }
  const fx = clampB(x, b.minX, b.maxX), fz = clampB(z, b.minZ, b.maxZ);
  return { x: fx, y: spawnSurfaceHeight(fx, fz), z: fz };
}
// 빠른 이동(경공 대시 16m/s·기마 16m/s)은 한 틱에 0.53m를 움직여 두께 0.35m
// 벽을 건너뛰어 반대쪽으로 밀려나는 관통이 생긴다. 이동 구간을 잘게 나눠
// 각 지점에서 충돌을 풀어 벽을 뚫지 못하게 한다.
export function resolveCollidersSwept(pos, radius, feetY, fromX, fromZ, opts = {}) {
  const dx = pos.x - fromX, dz = pos.z - fromZ;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.16));
  if (steps === 1) { resolveColliders(pos, radius, feetY, opts); return; }
  pos.x = fromX; pos.z = fromZ;
  for (let i = 0; i < steps; i++) {
    pos.x += dx / steps; pos.z += dz / steps;
    resolveColliders(pos, radius, feetY, opts);
  }
}
// 야외 청크 스트리밍: 활성 청크의 충돌/플랫폼/물 구역만 배열에 다시 채우고 인덱스를 버린다.
export function replaceTerrainFromChunks(chunks) {
  replaceWorldFromChunks(colliders, platforms, waterZones, ramps, chunks);
  colIndex = null; colIndexRev = -1; colNearCache = new Map(); platIndex = null; platIndexRev = -1;
  bumpTerrain();
}
