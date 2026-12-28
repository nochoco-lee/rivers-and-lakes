// physics.js — 충돌체/플랫폼/지면 판정
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js?v=202612282215";

// ---------- 충돌/지면 ----------
// colliders: 벽 등 XZ AABB (top 아래에 있을 때만 막음)
// platforms: 올라설 수 있는 윗면 (지붕/담장/탁자)
export const colliders = [], platforms = [], ramps = []; // ramps: 산길/비탈 경사로
export const roughZones = []; // 길 밖 바위·수풀 구역 (이동 느려짐)
export const waterZones = []; // 물 구역 (경공 대시 중 수면 달리기)
// 경사 규칙 (코어 terrain.ts 미러, 2026-12-27 산 지형 개선)
export const PATH_MAX_GRADE = 0.38, MAX_WALK_GRADE = 0.7, CLIFF_MIN_GRADE = 1.4;
export const ROUGH_SPEED_FACTOR = 0.45, SLIDE_SPEED = 4.2;
export function clearTerrain() {
  colliders.length = 0; platforms.length = 0; ramps.length = 0;
  roughZones.length = 0; waterZones.length = 0;
}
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
export function addCollider(x, z, w, d, top, opts = {}) { colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top, water: !!opts.water }); }
export function addPlatform(x, z, w, d, top, opts = {}) { platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top, roofRect: opts.roofRect || null }); }
// 회전 플랫폼 (다리 상판처럼 길 방향으로 놓인 판). heading은 yaw(atan2(dx,dz)).
// AABB 필드는 공간 인덱스용 경계 상자이고, 실제 포함 판정은 로컬 좌표로 한다.
export function addRotatedPlatform(cx, cz, halfW, halfL, heading, top) {
  const r = Math.hypot(halfW, halfL);
  platforms.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, top,
    rot: { cx, cz, halfW, halfL, sin: Math.sin(heading), cos: Math.cos(heading) } });
}
export function platformContains(p, x, z) {
  if (!p.rot) return x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ;
  const dx = x - p.rot.cx, dz = z - p.rot.cz;
  const side = dx * p.rot.cos - dz * p.rot.sin;
  const fwd = dx * p.rot.sin + dz * p.rot.cos;
  return Math.abs(side) <= p.rot.halfW && Math.abs(fwd) <= p.rot.halfL;
}
// kind: "path"(산길) | "rough"(거친 비탈) | "slope"(완충 비탈) | "bridge" 등.
// 거친 비탈은 오를 수 있어도 바위·수풀로 느리고, 산길은 완만하고 빠르다.
export function addRamp(minX, maxX, minZ, maxZ, axis, h0, h1, kind = "path") {
  ramps.push({ minX, maxX, minZ, maxZ, axis, h0, h1, kind });
}
export function addRoughZone(minX, maxX, minZ, maxZ) {
  roughZones.push({ minX, maxX, minZ, maxZ });
}
export function addWaterZone(minX, maxX, minZ, maxZ, surfaceY = 0.05) {
  waterZones.push({ minX, maxX, minZ, maxZ, surfaceY });
}
// 회전 물 구역 (강 구간처럼 비스듬한 수면). heading은 강 하류 방향 yaw.
export function addRotatedWaterZone(cx, cz, halfW, halfL, heading, surfaceY = 0.05) {
  const r = Math.hypot(halfW, halfL);
  waterZones.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, surfaceY,
    rot: { cx, cz, halfW, halfL, sin: Math.sin(heading), cos: Math.cos(heading) } });
}
export function waterAt(x, z) {
  for (const w of waterZones) {
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
    if (w.rot) {
      const dx = x - w.rot.cx, dz = z - w.rot.cz;
      const side = dx * w.rot.cos - dz * w.rot.sin;
      const fwd = dx * w.rot.sin + dz * w.rot.cos;
      if (Math.abs(side) > w.rot.halfW || Math.abs(fwd) > w.rot.halfL) continue;
    }
    return w;
  }
  return null;
}
export function rampHeightAt(r, x, z) {
  const t = r.axis === "z" ? (z - r.minZ) / Math.max(0.001, r.maxZ - r.minZ)
                           : (x - r.minX) / Math.max(0.001, r.maxX - r.minX);
  return r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t));
}
export function rampGradient(r) { // 높이 기울기 벡터 (높아지는 방향, 크기=grade)
  if (r.axis === "z") return { gx: 0, gz: (r.h1 - r.h0) / Math.max(0.001, r.maxZ - r.minZ) };
  return { gx: (r.h1 - r.h0) / Math.max(0.001, r.maxX - r.minX), gz: 0 };
}
export function groundHeight(x, z, feetY) {
  let g = 0;
  for (const p of nearPlatforms(x, z)) {
    if (!platformContains(p, x, z) || p.top > feetY + 0.55) continue;
    // 열린 건물 지붕 플랫폼은 실내(벽 윗면보다 아래)에서 천장으로 밟히면 안 된다.
    // 실내 도약/대시도약 정점이 지붕 가장자리 높이에 닿아 천장 위에 서는 버그 방지.
    const rr = p.roofRect;
    if (rr && feetY < rr.wallTopY && x > rr.minX && x < rr.maxX && z > rr.minZ && z < rr.maxZ) continue;
    g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const h = rampHeightAt(r, x, z);
    if (h <= feetY + 0.55) g = Math.max(g, h);
  }
  return g;
}
// 지형 표면 높이: 지붕 같은 좁은 플랫폼은 제외하고 테라스·비탈·산길만 본다.
// 경사 판정(오를 수 있는가)은 이 표면 기준으로 한다.
export function surfaceHeightAt(x, z) {
  let g = 0;
  for (const p of nearPlatforms(x, z)) {
    if (!platformContains(p, x, z)) continue;
    const area = p.rot ? p.rot.halfW * p.rot.halfL * 4
      : (p.maxX - p.minX) * (p.maxZ - p.minZ);
    // 테라스처럼 측면 충돌체 윗면과 같은 플랫폼은 지형이다 (지붕은 아니다).
    const solid = nearColliders(x, z).some((c) => Math.abs(c.top - p.top) < 0.01 &&
      x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ);
    // 마루·문턱 같은 낮은 단차(<=0.35)는 걸어 오르는 발판이라 경사 판정에서 뺀다.
    // 넣으면 한 틱 이동으로 0.24m를 오르는 셈이 돼 급경사로 막힌다.
    if ((p.top > 0.35 && p.top <= 1.2) || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    g = Math.max(g, rampHeightAt(r, x, z));
  }
  return g;
}
// 현재 지점 지형: 높이·경사도·기울기·노면 종류. 산길이 거친 비탈과 겹치면 산길 우선.
export function terrainAt(x, z, feetY = 99) {
  let best = null;
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const h = rampHeightAt(r, x, z);
    if (h > feetY + 0.55) continue;
    const { gx, gz } = rampGradient(r);
    const cand = { height: h, grade: Math.hypot(gx, gz), gx, gz,
      kind: r.kind || "path", rough: r.kind === "rough" };
    if (!best || cand.height > best.height + 0.02 ||
        (Math.abs(cand.height - best.height) <= 0.02 && best.rough && !cand.rough))
      best = cand;
  }
  const platH = groundHeight(x, z, feetY);
  if (!best || platH > best.height + 0.02)
    best = { height: platH, grade: 0, gx: 0, gz: 0, kind: "flat", rough: false };
  if (!best.rough && best.kind !== "path")
    for (const rz of roughZones)
      if (x >= rz.minX && x <= rz.maxX && z >= rz.minZ && z <= rz.maxZ) {
        best.rough = true; if (best.kind === "flat") best.kind = "rough";
        break;
      }
  return best;
}
export function slopeSpeedFactor(uphillGrade, rough = false) { // 코어 terrain.ts 미러
  let f = 1;
  if (uphillGrade > 0) f = 1 / (1 + uphillGrade * 1.35);
  else if (uphillGrade < -0.08) f = Math.min(1.18, 1 - uphillGrade * 0.35);
  if (rough) f *= ROUGH_SPEED_FACTOR;
  return f;
}
// 이동 조정: 급경사(grade>0.70) 오르막 성분을 제거해 등고선으로 미끄러뜨린다.
// 경공 대시/공중(lightness)이면 급경사도 오른다. 절벽(표면 높이 급점프)도 같은 규칙.
export function adjustMoveForSlope(pos, dx, dz, lightness = false) {
  const len = Math.hypot(dx, dz);
  if (lightness || len <= 1e-9) return { dx, dz, blocked: false, grade: 0 };
  const cur = surfaceHeightAt(pos.x, pos.z);
  const dest = surfaceHeightAt(pos.x + dx, pos.z + dz);
  const grade = (dest - cur) / len; // 이동 방향 오르막 경사도
  if (grade <= MAX_WALK_GRADE) return { dx, dz, blocked: false, grade };
  // 기울기 방향: 지형 기울기가 있으면 그쪽, 없으면(절벽) 이동 방향 자체가 오르막
  const t = terrainAt(pos.x, pos.z, pos.y);
  let ux, uz;
  if (t.grade > 0.05) { ux = t.gx / t.grade; uz = t.gz / t.grade; }
  else { ux = dx / len; uz = dz / len; }
  const uphill = dx * ux + dz * uz;
  if (uphill <= 0) return { dx, dz, blocked: false, grade };
  return { dx: dx - uphill * ux, dz: dz - uphill * uz, blocked: true, grade };
}
// 급비탈 미끄러짐 속도 (서 있을 수 없는 경사). 경공 대시 중에는 호출하지 않는다.
export function slideVelocityAt(x, z, feetY) {
  const t = terrainAt(x, z, feetY);
  if (t.grade <= MAX_WALK_GRADE || t.grade > CLIFF_MIN_GRADE)
    return { vx: 0, vz: 0, grade: t.grade };
  const speed = SLIDE_SPEED * Math.min(1.8, (t.grade - MAX_WALK_GRADE) / 0.35 + 0.55);
  return { vx: -t.gx / t.grade * speed, vz: -t.gz / t.grade * speed, grade: t.grade };
}
// 낙하 판정 (코어 fallOutcome 미러): 비탈 착지는 미끄러지며 충격 경감.
export function fallOutcome(drop, landingGrade) {
  const slid = landingGrade > 0.25 && landingGrade <= CLIFF_MIN_GRADE; // 산길 경사(0.33)도 포함
  const effectiveDrop = slid ? drop * 0.35 : drop;
  if (effectiveDrop >= 11) return { damage: 0, downed: true, slid, effectiveDrop };
  if (effectiveDrop > 5)
    return { damage: Math.round((effectiveDrop - 5) * 10), downed: false, slid, effectiveDrop };
  return { damage: 0, downed: false, slid, effectiveDrop };
}
/** 경사로 슬래브 아래(속이 찬 비탈 속)에 있는가. */
export function isUnderRamp(x, z, feetY) {
  return ramps.some((r) => x >= r.minX && x <= r.maxX &&
    z >= r.minZ && z <= r.maxZ && rampHeightAt(r, x, z) > feetY + 0.55);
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
    // 머리 위 플랫폼(지붕·테라스 아래·건물 안)이 있으면 제외
    if (nearPlatforms(cx, cz).some((p) => platformContains(p, cx, cz) &&
        p.top > y + 0.55)) return null;
    if (waterAt(cx, cz)) return null;
    if (nearColliders(cx, cz).some((c) =>
        cx > c.minX - 0.75 && cx < c.maxX + 0.75 &&
        cz > c.minZ - 0.75 && cz < c.maxZ + 0.75 && c.top > y + 0.55))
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
  // 경사로 아래는 속이 찬 비탈이다. 옆으로 파고들면 가장 가까운 면으로 밀어낸다
  // (낮은 발끝에서는 높이가 낮아 자연스럽게 올라타는 동선이 유지된다).
  for (const r of ramps) {
    if (pos.x < r.minX - radius || pos.x > r.maxX + radius ||
        pos.z < r.minZ - radius || pos.z > r.maxZ + radius) continue;
    if (rampHeightAt(r, pos.x, pos.z) <= feetY + 0.55) continue;
    const exits = [
      [pos.x - (r.minX - radius), () => { pos.x = r.minX - radius; }],
      [(r.maxX + radius) - pos.x, () => { pos.x = r.maxX + radius; }],
      [pos.z - (r.minZ - radius), () => { pos.z = r.minZ - radius; }],
      [(r.maxZ + radius) - pos.z, () => { pos.z = r.maxZ + radius; }],
    ].sort((a, b) => a[0] - b[0]);
    // 얕게 파고든 경우만 되민다. 깊이 들어간 상태(급비탈 미끄러짐·낙하)를
    // 반대편 면으로 순간이동시키면 안 된다.
    if (exits[0][0] <= 1.0) exits[0][1]();
  }
  // 겹친 충돌체 사이에서 한쪽으로 밀려 다른 쪽에 박히는 끼임을 줄이려 2회 반복
  for (let pass = 0; pass < 2; pass++)
  for (const c of nearColliders(pos.x, pos.z)) {
    if (opts.skipWater && c.water) continue; // 경공 대시 물 위 달리기
    if (feetY >= c.top - 0.12) continue; // 위에 올라선 상태면 통과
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
    if (!platformContains(p, x, z)) continue;
    const area = p.rot ? p.rot.halfW * p.rot.halfL * 4
      : (p.maxX - p.minX) * (p.maxZ - p.minZ);
    const solid = nearColliders(x, z).some((c) => Math.abs(c.top - p.top) < 0.01 &&
      x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ);
    if (p.top <= 1.2 || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    g = Math.max(g, rampHeightAt(r, x, z));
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
