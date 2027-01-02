// wilderness.js — 야외 청크 스트리밍·서라운드·거점 프리뷰·방향 이동
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { clampStanding } from "./rules.js";
import { GAME_MIN_PER_METER, GEOGRAPHY, hubGeo, hubLayoutOf, portWorldPos, riverAtWorld, riverSegments, hubWorldPos, nearestHubs, terrainAtWorld, worldFromLonLat } from "./data.js";
import { deriveOriginArmed, hubArrivalDecision } from "./hub-arrival.js";
import { HUB_PREVIEW_DROP_DIST, HUB_PREVIEW_LOAD_DIST, hubPreviewGroundOpacity, hubPreviewOpacity, hubPreviewPlan, hubPreviewRectDist } from "./hub-preview-plan.js";
import { Part } from "./geom.js";
import { GAME_KM_PER_METER, formatLi, kmToLi, travelTimePhrase, worldHubKm } from "./distance.js";
import { M, S, checkTitleChange } from "./state.js";
import { addGroundPatch, box, cyl, glowMat, label, mat, partToGeometry, registerLantern, scene, skyUniforms, tuftGeometry, tuftMaterial } from "./scene.js";
import { waterMat, scaleWaterUV, WATER_TILE_METERS, foamMat } from "./water.js";
import { mountainPeak } from "./landforms.js";
import { mountainPeakFootprint, peakClearOfRoutes, mountainPeakParts, peakPartsExtent, peakSizeForRolls, peakHeightForSize } from "./landform-shape.js";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js";
import { addCircleWaterZone, addCollider, addCircleCollider, addRotatedPlatform, addRotatedRamp, addRotatedWaterZone, colliders, platforms, ramps, waterZones, clearTerrain, replaceTerrainFromChunks } from "./physics.js";
import { BRIDGE_DECK_THICK, BRIDGE_DECK_WIDTH, allBridgePoints, bridgePlan, hubBaseElevation, hubPadYieldsRiver, hubPreviewSkirtDepth, lakeAtWorld, lakesInRect, portPlan, riverElevationAt, siteAtWorldChunk, wildTerrainHeight, wildTerrainSample } from "./wild-terrain.js";
import { distantRidgePlan } from "./distant-ridge-plan.js";
import { surroundChunkSkipped, surroundRadius } from "./surround-lod.js";
import { WOOD, bamboo, makeNpc, shrub, tree } from "./characters.js";
import { building, lanternAt, pineAt, rockAt } from "./hub-templates.js";
import { collectOccluders, disposeChunk, loadLocation, saveChunkState, spawnBrother } from "./hub-chunk.js";
import { advanceGameTime, locationById, rollTravelEvent } from "./map.js";
import { toast, updateHud } from "./ui.js";
import { addLedger } from "./systems.js";
import { showMenu } from "./actions.js";
import { spawnLootDrops } from "./loot.js";
import { spawnQuestEntities } from "./quests.js";
import { detachAllRoadEventMeshes, maybeSpawnRoadEvent } from "./road-events.js";
import { applyNpcDecision, decideForNpc, revengeDueDecision } from "./behavior.js";
import { ROADSIDE_COTTAGE_SIZE, ROADSIDE_INN_SIZE, ROADSIDE_SHRINE_SIZE, clearRoadsideInns, registerRoadsideInn, unregisterRoadsideInnChunk, updateRoadsideInns } from "./roadside-inn.js";
import { RENTED_HORSE_SPEED, currentMountSpeed, horseTravelMinPerMeter, ownedHorse } from "./horse.js";
import { clearAnimals } from "./wildlife.js";
import { clearStaticContactShadows } from "./contact-shadow.js";
import { clearBuildingAO } from "./building-ao.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { preloadNpcProfiles } from "./npc-profiles.js";
import { hubEdgeDistanceAt, imperialRoadGeometries, imperialRoadRunsForChunk, imperialRoadTerrainSegments, nearestImperialRoad, roadsideInnBeaconPlan } from "./imperial-road.js";

// ---------- 방향 이동·야외 청크 스트리밍 (2026-12-26 개편) ----------
// 지도에서 고르는 게 아니라 플레이어가 그 방향으로 걸어/달려 이동한다.
// 거점 경계를 나가면 축약 월드 좌표 위 야외 구간으로 전환되고, 지형은 실제
// 지리 골격(geography)으로 판정해 청크 단위로 절차 생성·언로드한다.
// 역참에서 말을 빌리면 빠르고, 그냥 가면 도보/경공 속도다.
export const TERRAIN_PALETTE = {
  plain:    { ground: 0x7fae56, road: 0xcbb98a, leaf: 0x4e8a44, fog: null },
  mountain: { ground: 0x6f9a52, road: 0xb8a888, leaf: 0x2e6a44, fog: null },
  water:    { ground: 0x86a85e, road: 0xcbb98a, leaf: 0x4e9a5e, fog: null },
  jungle:   { ground: 0x3e6a3a, road: 0x8a7a5a, leaf: 0x2e7a3e, fog: 0x4a7a4a },
  snow:     { ground: 0xe8f0f4, road: 0xd4e4ee, leaf: 0xdce8e4, fog: 0xcfe0ec },
  desert:   { ground: 0xd8bc82, road: 0xe4d0a0, leaf: 0x8a9a5a, fog: 0xe0d0a8 },
};
export const TERRAIN_NAME = { plain: "평야", mountain: "산길", water: "수향", jungle: "밀림", snow: "설원", desert: "사막" };
export const CHUNK = 36, CHUNK_RADIUS = 2; // 36m 타일, 플레이어 주변 5x5만 렌더링
export let wildChunks = new Map(); // "cx,cz" -> {group, colliders:[...]}
export let hubPreviews = new Map(); // 거점 id -> {group} 야외에서 미리 보이는 거점 실루엣
// 야외 관도(월드 길) 중심선 구간 — 산봉우리 충돌체가 길·다리를 막지 않는지 검사용 (지연 계산)
let _wildRoadSegs = null;
function wildRoadSegs() {
  if (_wildRoadSegs) return _wildRoadSegs;
  // 산봉우리·소품이 굽은 관도 중심선을 막지 않도록 곡선 조각(24m)을 쓴다.
  _wildRoadSegs = imperialRoadTerrainSegments(24).map((s) =>
    ({ ax: s.ax, az: s.az, bx: s.bx, bz: s.bz }));
  return _wildRoadSegs;
}
export function hashRand(cx, cz, salt) { // 결정적 절차 생성 (같은 청크는 같은 풍경)
  let seed = (cx * 374761393 + cz * 668265263 + salt * 2246822519) >>> 0;
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
// ---------- 굽은 관도 리본 (imperial-road.js) ----------
const WILD_ROAD_LIFT = 0.075;
function roadPatchRoll(x, z) { // 4m 격자 결정적 난수 (깊은 야생의 드문 흙 끊김·색 얼룩)
  let s = (Math.floor(x / 4) * 374761393 + Math.floor(z / 4) * 668265263) >>> 0;
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
}
// 도로 표면 색·폭의 결정적이고 매끄러운 난수 (4m 격자 bilinear) — 예전 4m 격자 계단식
// 난수는 1m 표본 행마다 색이 툭툭 바뀌어 가로 줄무늬를 만들었다.
function roadSmoothRoll(x, z) {
  const gx = x / 4, gz = z / 4;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const h = (a, b) => {
    let s = (a * 374761393 + b * 668265263 + 7 * 2246822519) >>> 0;
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return ab + (cd - ab) * uz;
}
// 노선마다 상판 높이를 0.018m 씩 다르게 둔다. 같은 거점에서 갈라지는 두 관도
// (예: inn_village→luoyang / inn_village→kaifeng)는 수백 m 를 거의 겹쳐 달려,
// 같은 지형 함수를 서로 다른 삼각분할로 근사한 두 상판이 0.5cm 차이로 엇갈리며
// 가로 줄무늬(z-fighting ridges)를 만들었다. 겹치는 노선끼리 다른 높이를 주면
// 위쪽 상판 하나만 보여 이음매가 사라진다. 겹침 그래프를 4색 이하로 칠한다.
let _routeLifts = null;
function routeLiftMap() {
  if (_routeLifts) return _routeLifts;
  const geoms = imperialRoadGeometries();
  const CELL = 24, grid = new Map();
  const key = (cx, cz) => cx + "," + cz;
  geoms.forEach((g, gi) => {
    for (const p of g.points) {
      // 거점 경계 안(중심 15m 이내)은 모든 노선이 한 점에서 만나므로 충돌로 치지 않는다 —
      // 거점 씬/서라운드가 덮는 곳이고, 야외에서 실제로 겹쳐 달리는 구간만 높이를 가른다.
      if (hubEdgeDistanceAt(p.x, p.z) < 15) continue;
      const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
      let arr = grid.get(k); if (!arr) grid.set(k, arr = []);
      arr.push({ gi, x: p.x, z: p.z });
    }
  });
  const adj = geoms.map(() => new Set());
  for (const [k, arr] of grid) {
    const [cx, cz] = k.split(",").map(Number);
    const near = [...arr];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const o = grid.get(key(cx + dx, cz + dz));
      if (o) near.push(...o);
    }
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const A = near[i], B = near[j];
      if (A.gi === B.gi) continue;
      if (Math.hypot(A.x - B.x, A.z - B.z) < 6) { adj[A.gi].add(B.gi); adj[B.gi].add(A.gi); }
    }
  }
  const order = geoms.map((_, i) => i).sort((a, b) => adj[b].size - adj[a].size);
  const color = new Array(geoms.length).fill(-1);
  for (const i of order) {
    const used = new Set([...adj[i]].map((j) => color[j]));
    let c = 0; while (used.has(c)) c++;
    color[i] = c;
  }
  _routeLifts = new Map(geoms.map((g, i) => [g.key, WILD_ROAD_LIFT + color[i] * 0.018]));
  return _routeLifts;
}
// 다리 상판·난간 메시(청크에 걸친 구간만) — 관도 곡선을 따라가는 돌 상판 + 양옆 난간.
// 한 청크에 한 메시(드로우콜 1)로 합친다. 정점 색은 명암(윗면 1.0·옆면 0.82·아래 0.55).
function bridgeDeckMeshForChunk(P, originX, originZ, gy, chunkRect) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const HW = BRIDGE_DECK_WIDTH / 2, TH = BRIDGE_DECK_THICK, TILE = 2.8;
  const addQuad = (pts, color, uv4, hint) => {
    let p = pts, u = uv4;
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
      p = [p[0], p[3], p[2], p[1]]; u = [u[0], u[3], u[2], u[1]];
      nx = -nx; ny = -ny; nz = -nz;
    }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const base = pos.length / 3;
    for (let k = 0; k < 4; k++) {
      pos.push(p[k][0], p[k][1], p[k][2]);
      nor.push(nx, ny, nz);
      col.push(color[0], color[1], color[2]);
      uv.push(u[k][0], u[k][1]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const S = P.samples;
  const C_TOP = [1, 1, 1], C_SIDE = [0.82, 0.82, 0.82], C_BOT = [0.55, 0.55, 0.55];
  const C_RAIL = [0.86, 0.86, 0.86], C_RAIL_TOP = [0.96, 0.96, 0.96];
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (mx < chunkRect.minX || mx > chunkRect.maxX || mz < chunkRect.minZ || mz > chunkRect.maxZ) continue;
    const dx = b.x - a.x, dz = b.z - a.z, chord = Math.hypot(dx, dz) || 1;
    const tx = dx / chord, tz = dz / chord;
    const rx = tz, rz = -tx; // 진행 방향 오른쪽
    const ax = a.x - originX, az = a.z - originZ, bx = b.x - originX, bz = b.z - originZ;
    const ta = gy + a.top, tb = gy + b.top;
    const la = [ax - rx * HW, ta, az - rz * HW], ra = [ax + rx * HW, ta, az + rz * HW];
    const lb = [bx - rx * HW, tb, bz - rz * HW], rb = [bx + rx * HW, tb, bz + rz * HW];
    const v0 = a.s / TILE, v1 = b.s / TILE, wU = (HW * 2) / TILE;
    addQuad([la, ra, rb, lb], C_TOP,
      [[0, v0], [wU, v0], [wU, v1], [0, v1]], [0, 1, 0]);
    const lab = [la[0], ta - TH, la[2]], rab = [ra[0], ta - TH, ra[2]];
    const lbb = [lb[0], tb - TH, lb[2]], rbb = [rb[0], tb - TH, rb[2]];
    addQuad([lab, rab, rbb, lbb], C_BOT,
      [[0, v0], [wU, v0], [wU, v1], [0, v1]], [0, -1, 0]);
    const hU = TH / TILE;
    addQuad([la, lb, lbb, lab], C_SIDE,
      [[v0, 0], [v1, 0], [v1, hU], [v0, hU]], [-rx, 0, -rz]);
    addQuad([ra, rb, rbb, rab], C_SIDE,
      [[v0, 0], [v1, 0], [v1, hU], [v0, hU]], [rx, 0, rz]);
    // 난간 두 줄 (폭 0.22 · 높이 0.55)
    for (const side of [-1, 1]) {
      const off = side * (HW - 0.16), rhw = 0.11, rh = 0.55;
      const cx = rx * off, cz = rz * off;
      const nla = [ax + cx - rx * rhw, ta, az + cz - rz * rhw];
      const nra = [ax + cx + rx * rhw, ta, az + cz + rz * rhw];
      const nlb = [bx + cx - rx * rhw, tb, bz + cz - rz * rhw];
      const nrb = [bx + cx + rx * rhw, tb, bz + cz + rz * rhw];
      const tla = [nla[0], ta + rh, nla[2]], tra = [nra[0], ta + rh, nra[2]];
      const tlb = [nlb[0], tb + rh, nlb[2]], trb = [nrb[0], tb + rh, nrb[2]];
      addQuad([nla, nlb, tlb, tla], C_RAIL,
        [[v0, 0], [v1, 0], [v1, rh / TILE], [v0, rh / TILE]], [-rx, 0, -rz]);
      addQuad([nra, nrb, trb, tra], C_RAIL,
        [[v0, 0], [v1, 0], [v1, rh / TILE], [v0, rh / TILE]], [rx, 0, rz]);
      addQuad([tla, tra, trb, tlb], C_RAIL_TOP,
        [[0.3, v0], [0.38, v0], [0.38, v1], [0.3, v1]], [0, 1, 0]);
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, texturedMat("stone", 0xb8a888, 1, 1, true));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.bridgeDeck = true;
  tagOccluderMesh(mesh, "never");
  return mesh;
}
/** 청크 하나의 굽은 관도 메시(1 draw call): 품질따라 폭·색이 변하고 물 위에서는 끊긴다. */
function buildWildRoadMesh(cx, cz, originX, originZ, gy, pal, group) {
  const runs = imperialRoadRunsForChunk(cx, cz, CHUNK);
  if (!runs.length) return null;
  const positions = [], colors = [], uvs = [], normals = [], indices = [];
  // 흙·자갈 텍스처(회색 명암 맵)에 베어컬러를 곱해 과장되지 않는 자연스러운 흙길·돌길로 만든다.
  const cRoad = new THREE.Color(pal.road).multiplyScalar(0.50);
  const cDirt = new THREE.Color(0x6a563a);
  const cGround = new THREE.Color(pal.ground);
  const tone = new THREE.Color(), center = new THREE.Color(), edge = new THREE.Color();
  const tile = TEXTURE_TILE_METERS.dirt || 4;
  const lifts = routeLiftMap();
  // 1m 표본마다 중심·양 가장자리의 물을 검사 — 강·호수 위로 관도판이 지나지 않는다.
  const wetAt = (s) => {
    const hw = s.halfWidth, px = s.tz, pz = -s.tx;
    for (const off of [-hw, 0, hw]) {
      const wx = s.x + px * off, wz = s.z + pz * off;
      if (riverAtWorld(wx, wz).inWater) return true;
      const lake = lakeAtWorld(wx, wz);
      if (lake && lake.inside) return true;
    }
    return false;
  };
  const FR = [-1, -0.66, 0.66, 1];
  const addRun = (pts, routeKey) => {
    const base = positions.length / 3;
    const lift = lifts.get(routeKey) ?? WILD_ROAD_LIFT;
    const rows = [];
    for (const s of pts) {
      const q = s.quality;
      // 깊은 야생일수록 색이 들쭉날쭉(흙·풀 섞임)하고 폭 가장자리가 불규칙하다.
      const mottle = (roadSmoothRoll(s.x + 11, s.z - 7) - 0.5) * (q > 0.6 ? 0.04 : 0.09);
      tone.copy(cRoad).lerp(cDirt, (1 - q) * 0.9);
      // 중심은 흙빛을 유지한다. 지면 초록을 절반 섞으면 연두 띠로 읽힌다
      // (2027-01-02 무한 북동쪽 관도 보고). 풀 섞임은 가장자리에서만 강하게.
      center.copy(tone).lerp(cGround, (1 - q) * 0.22 + mottle);
      edge.copy(tone).lerp(cGround, 0.30 + (1 - q) * 0.54 + mottle);
      const hw = s.halfWidth *
        (q < 0.3 ? 1 + (roadSmoothRoll(s.x + 3, s.z + 5) - 0.5) * 0.24 : 1 - (1 - q) * 0.08);
      const px = s.tz, pz = -s.tx;
      const row = [];
      for (const frac of FR) {
        const wx = s.x + px * hw * frac, wz = s.z + pz * hw * frac;
        const y = wildTerrainHeight(wx, wz) + lift;
        positions.push(wx - originX, y, wz - originZ);
        const col = (frac === -1 || frac === 1) ? edge : center;
        colors.push(col.r, col.g, col.b);
        // 월드 누적 호길이(arcLen) 기반 UV: 청크 경계·노선이 달라도 바퀴 자국이 길을 따라
        // 끊기지 않고 이어진다. u 는 길 폭 전체(가장자리 0..1)라 자국이 차로 두 줄로 놓인다.
        uvs.push((frac + 1) * 0.5, s.arcLen / tile);
        row.push({ x: wx, y, z: wz });
      }
      rows.push({ row, cx: s.x, cy: (row[1].y + row[2].y) / 2, cz: s.z });
    }
    const nRows = rows.length;
    for (let i = 0; i < nRows; i++) {
      let nx, ny, nz;
      if (i === 0 || i === nRows - 1) {
        // 청크 양끝 노멀은 지형 기울기에서 직접 구한다 — 이웃 청크 경계와 정확히 같은 법선.
        const sample = wildTerrainSample(rows[i].cx, rows[i].cz);
        const inv = 1 / Math.hypot(sample.gx, sample.gz, 1);
        nx = -sample.gx * inv; ny = inv; nz = -sample.gz * inv;
      } else {
        const prev = rows[i - 1], next = rows[i + 1];
        const ax = next.cx - prev.cx, ay = next.cy - prev.cy, az = next.cz - prev.cz;
        const L = rows[i].row[0], R = rows[i].row[3];
        const bx = R.x - L.x, by = R.y - L.y, bz = R.z - L.z;
        let cx_ = ay * bz - az * by, cy_ = az * bx - ax * bz, cz_ = ax * by - ay * bx;
        if (cy_ < 0) { cx_ = -cx_; cy_ = -cy_; cz_ = -cz_; }
        const inv = 1 / (Math.hypot(cx_, cy_, cz_) || 1);
        nx = cx_ * inv; ny = cy_ * inv; nz = cz_ * inv;
      }
      for (let k = 0; k < 4; k++) normals.push(nx, ny, nz);
    }
    for (let i = 0; i < nRows - 1; i++) {
      const a = base + i * 4, b = base + (i + 1) * 4;
      for (let c = 0; c < 3; c++) {
        const iL = a + c, iR = a + c + 1, iLn = b + c, iRn = b + c + 1;
        // 위를 향하는 면(노멀 +Y) — 감김 순서를 뒤집으면 FrontSide 컬링으로 길이 보이지 않는다
        indices.push(iL, iLn, iR, iLn, iRn, iR);
      }
    }
  };
  for (const run of runs) {
    let cur = [];
    const flush = () => { if (cur.length >= 3) addRun(cur, run.routeKey); cur = []; };
    for (const s of run.points) {
      if (wetAt(s)) flush();
      else cur.push(s);
    }
    flush();
  }
  if (!positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  // 청크 안 모든 노선 조각을 한 메시로 합쳐 draw call 1개. flatShading 대신 매끈한 노멀
  // (경계는 지형 기울기 법선) — 1m 마디마다 면이 꺾여 보이던 가로 줄무늬를 없앤다.
  const mesh = new THREE.Mesh(geo, texturedMat("dirt", 0xffffff, 1, 1, true, false));
  mesh.position.set(0, gy, 0);
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.wildRoad = true;
  tagOccluderMesh(mesh, "never");
  group.add(mesh);
  return mesh;
}
export function buildWildChunk(cx, cz, ctx = null) {
  // ctx: 거점 외곽 서라운드용 {worldX0, worldZ0, parent, visualOnly, groundY}.
  // 없으면 야외 스트리밍 청크. 같은 월드 청크 좌표+결정적 해시라
  // 거점 안에서 보던 외곽 풍경과 경계를 나간 뒤 야외 풍경이 같은 자리에서 이어진다.
  const originX = ctx ? ctx.worldX0 : S.wilderness.worldX0;
  const originZ = ctx ? ctx.worldZ0 : S.wilderness.worldZ0;
  const gy = ctx && ctx.groundY ? ctx.groundY : 0; // 서라운드는 거점 지면 아래 살짝 깔아 z-파이팅 방지
  const centerWorldX = cx * CHUNK + CHUNK / 2, centerWorldZ = cz * CHUNK + CHUNK / 2;
  const info = terrainAtWorld(centerWorldX, centerWorldZ);
  const pal = TERRAIN_PALETTE[info.terrain];
  const group = new THREE.Group();
  group.userData.occluderBoundary = true; // 청크 전체가 한 번에 반투명해지지 않게
  (ctx && ctx.parent ? ctx.parent : M.chunkGroup).add(group);
  const savedChunk = M.chunkGroup; M.chunkGroup = group; // box/cyl/tree 등이 이 청크에 붙게
  const collBefore = colliders.length;
  const platBefore = platforms.length;
  const rampBefore = ramps.length;
  // 로컬 좌표: 월드 좌표에서 원점(worldX0/worldZ0)을 뺀 값. 플레이어 로컬 pos와 일치.
  const lx = centerWorldX - originX, lz = centerWorldZ - originZ;
  const groundAt = (x, z) => gy + wildTerrainHeight(x + originX, z + originZ);
  const onLake = (x, z, margin = 0) => {
    const lake = lakeAtWorld(x + originX, z + originZ);
    return !!lake && lake.dist < lake.influence + margin;
  };
  const inLakeWater = (x, z) => {
    const lake = lakeAtWorld(x + originX, z + originZ);
    return !!lake && lake.dist <= lake.r;
  };
  const groundGeo = new THREE.PlaneGeometry(CHUNK + 0.4, CHUNK + 0.4, 12, 12);
  const gpos = groundGeo.attributes.position, gnor = groundGeo.attributes.normal;
  for (let i = 0; i < gpos.count; i++) {
    const vx = gpos.getX(i), vz = lz - gpos.getY(i);
    const sample = wildTerrainSample(lx + vx + originX, vz + originZ);
    gpos.setZ(i, sample.height);
    const inv = 1 / Math.hypot(sample.gx, sample.gz, 1);
    gnor.setXYZ(i, -sample.gx * inv, sample.gz * inv, inv);
  }
  gpos.needsUpdate = true; gnor.needsUpdate = true;
  addGroundPatch(groundGeo, cx * 31 + cz * 17, 0.2);
  const g = new THREE.Mesh(groundGeo,
    texturedMat("ground", pal.ground, (CHUNK + 0.4) / 4.5, (CHUNK + 0.4) / 4.5, true));
  tagOccluderMesh(g, "never");
  g.rotation.x = -Math.PI / 2; g.position.set(lx, gy, lz); g.receiveShadow = true;
  g.userData.groundPlane = true; g.userData.wildGround = true; group.add(g);
  const rand = hashRand(cx, cz, 7);
  // 거점 프리뷰가 서는 자리(반경 40m)에는 소품을 심지 않는다 (건물 안에 나무/바위가 박히지 않게)
  const nearHub = GEOGRAPHY.hubs.some((h) => {
    const hw = worldFromLonLat(h.lon, h.lat);
    return Math.hypot(hw.x - centerWorldX, hw.z - centerWorldZ) < 40;
  });
  // 거점 레이아웃 bounds(객잔 마을 ±72.8m 등) 안에는 서라운드 야외 청크의
  // 소품(나무·바위·등롱)을 심지 않는다. 예전엔 중심 34m 반경만 비워 두어
  // 객잔 마을 남쪽(출발 지점·제목 화면 카메라 앞)에 큰 나무가 박혀 화면을
  // 가렸다 (2026-12-29 실제 브라우저 제목 화면에서 발견).
  const insideHubArea = (x, z) => GEOGRAPHY.hubs.some((h) => {
    const hw = worldFromLonLat(h.lon, h.lat);
    const wx = x + originX, wz = z + originZ;
    const layout = hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds;
      return wx > hw.x + b.minX - 2 && wx < hw.x + b.maxX + 2 &&
        wz > hw.z + b.minZ - 2 && wz < hw.z + b.maxZ + 2;
    }
    return Math.hypot(hw.x - wx, hw.z - wz) < 34;
  });
  // 봉우리 중심이 모든 거점 bounds 에서 clearance 이상 떨어져 있는가.
  // 거점 경계 바로 밖에 봉우리가 서면 출구 방향이 막히므로 완충을 둔다.
  const peakClearOfHubs = (wx, wz, clearance) => GEOGRAPHY.hubs.every((h) => {
    const hw = worldFromLonLat(h.lon, h.lat);
    const layout = hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds;
      const dx = Math.max(hw.x + b.minX - wx, 0, wx - (hw.x + b.maxX));
      const dz = Math.max(hw.z + b.minZ - wz, 0, wz - (hw.z + b.maxZ));
      return Math.hypot(dx, dz) > clearance;
    }
    return Math.hypot(hw.x - wx, hw.z - wz) > 34 + clearance;
  });
  // 길: 굽은 관도 리본 (imperial-road.js). 거점 근처는 넓고 또렷한 관도, 멀수록
  // 좁고 흐려지는 흙길. 강·호수 위는 1m 표본으로 끊고 다리 상판이 대신 잇는다.
  buildWildRoadMesh(cx, cz, originX, originZ, gy, pal, group);
  // 강 확장 (spec-review 18번): 강마다 폭이 있는 수로로 그린다. 예전 9m 장식
  // 물줄기를 폭(장강 64m·황하 56m·운하 28m) 있는 리본으로 교체하고, 둑 띠와
  // 물 판정(회전 물 구역: 얕은 물가 걷기 느려짐·경공 수면 달리기)을 함께 등록한다.
  // 거점 영역 안에서는 거점 씬/프리뷰의 물(운하·부두)이 담당하므로 그리지 않되,
  // 배에 탄 동안은 항로 전체에 강이 이어져야 하므로 거점 영역에서도 그린다.
  const chunkRect = { minX: cx * CHUNK, maxX: cx * CHUNK + CHUNK,
    minZ: cz * CHUNK, maxZ: cz * CHUNK + CHUNK };
  const waterBefore = waterZones.length;
  const inHubArea = (wx, wz) => GEOGRAPHY.hubs.some((h) => {
    const hw = worldFromLonLat(h.lon, h.lat);
    const layout = hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds;
      return wx > hw.x + b.minX - 4 && wx < hw.x + b.maxX + 4 &&
        wz > hw.z + b.minZ - 4 && wz < hw.z + b.maxZ + 4;
    }
    return Math.hypot(hw.x - wx, hw.z - wz) < 40;
  });
  const aboard = !!S.boatVoyage && S.boatVoyage.state !== "anchored";
  // 거점 평탄면이 하천보다 훨씬 높아 하천이 패드를 뚫고 지나가는 곳(아미산·낙양)은
  // 거점 청크에서도 하천·다리·나루터를 그린다 — 안 그러면 물길이 마른 골짜기로 남는다.
  const skipRiverHere = !aboard && inHubArea(centerWorldX, centerWorldZ) &&
    !hubPadYieldsRiver(centerWorldX, centerWorldZ);
  const clipPoly = (poly, rect) => { // Sutherland–Hodgman: 리본을 청크 경계로 자른다
    let out = poly;
    const edges = [
      [(p) => p.x >= rect.minX, (a, b) => { const t = (rect.minX - a.x) / (b.x - a.x || 1e-9); return { x: rect.minX, z: a.z + (b.z - a.z) * t }; }],
      [(p) => p.x <= rect.maxX, (a, b) => { const t = (rect.maxX - a.x) / (b.x - a.x || 1e-9); return { x: rect.maxX, z: a.z + (b.z - a.z) * t }; }],
      [(p) => p.z >= rect.minZ, (a, b) => { const t = (rect.minZ - a.z) / (b.z - a.z || 1e-9); return { x: a.x + (b.x - a.x) * t, z: rect.minZ }; }],
      [(p) => p.z <= rect.maxZ, (a, b) => { const t = (rect.maxZ - a.z) / (b.z - a.z || 1e-9); return { x: a.x + (b.x - a.x) * t, z: rect.maxZ }; }],
    ];
    for (const [inside, cross] of edges) {
      const input = out; out = [];
      for (let i = 0; i < input.length; i++) {
        const cur = input[i], prv = input[(i + input.length - 1) % input.length];
        if (inside(cur)) { if (!inside(prv)) out.push(cross(prv, cur)); out.push(cur); }
        else if (inside(prv)) out.push(cross(prv, cur));
      }
      if (!out.length) break;
    }
    return out;
  };
  for (const lake of lakesInRect(chunkRect.minX, chunkRect.maxX, chunkRect.minZ, chunkRect.maxZ)) {
    const waterR = lake.r * 0.985;
    const raw = [];
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      raw.push({ x: lake.x + Math.cos(a) * waterR, z: lake.z + Math.sin(a) * waterR });
    }
    const poly = clipPoly(raw, chunkRect);
    if (poly.length < 3) continue;
    const pos = [], uv = [], idx = [];
    for (const p of poly) {
      pos.push(p.x - originX, gy + lake.waterY, p.z - originZ);
      uv.push((p.x - originX) / WATER_TILE_METERS, (p.z - originZ) / WATER_TILE_METERS);
    }
    for (let i = 1; i < poly.length - 1; i++) idx.push(0, i, i + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, waterMat(0x3e6a8a));
    mesh.receiveShadow = true;
    tagOccluderMesh(mesh, "never");
    mesh.userData.lake = lake.id;
    group.add(mesh);
    if (!(ctx && ctx.visualOnly))
      addCircleWaterZone(lake.x - originX, lake.z - originZ, waterR, gy + lake.waterY, { depth: lake.depth });
  }
  const ribbonMesh = (seg, width, y, color, isWater) => {
    const px = seg.headingZ, pz = -seg.headingX, hw = width / 2;
    const quad = [
      { x: seg.ax + px * hw, z: seg.az + pz * hw },
      { x: seg.bx + px * hw, z: seg.bz + pz * hw },
      { x: seg.bx - px * hw, z: seg.bz - pz * hw },
      { x: seg.ax - px * hw, z: seg.az - pz * hw },
    ];
    const poly = clipPoly(quad, chunkRect);
    if (poly.length < 3) return false;
    const pos = [], uv = [];
    for (const p of poly) {
      const surface = riverElevationAt(p.x, p.z);
      pos.push(p.x - originX, gy + (surface ? surface.elev : 0) + y, p.z - originZ);
      // 강 방향(along/across) 기준 UV: 노멀맵 흐름이 하류를 따라간다
      const dx = p.x - seg.ax, dz = p.z - seg.az;
      const along = dx * seg.headingX + dz * seg.headingZ;
      const across = dx * seg.headingZ - dz * seg.headingX;
      uv.push(across / WATER_TILE_METERS, along / WATER_TILE_METERS);
    }
    const idx = [];
    for (let i = 1; i < poly.length - 1; i++) idx.push(0, i, i + 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const material = isWater ? waterMat(color) : mat(color);
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    tagOccluderMesh(mesh, "never");
    mesh.userData.riverRibbon = seg.riverId;
    group.add(mesh);
    return true;
  };
  // 강물 양쪽 가장자리 거품 띠. 한 세그먼트당 양안을 한 메시로 합친다.
  const foamRibbon = (seg, width, y) => {
    const px = seg.headingZ, pz = -seg.headingX, hw = width / 2;
    const fw = Math.min(1.4, Math.max(0.35, width * 0.11));
    const inner = Math.max(0, hw - fw), outer = hw;
    const pos = [], uv = [], idx = [];
    for (const side of [-1, 1]) {
      const quad = [
        { x: seg.ax + px * inner * side, z: seg.az + pz * inner * side },
        { x: seg.bx + px * inner * side, z: seg.bz + pz * inner * side },
        { x: seg.bx + px * outer * side, z: seg.bz + pz * outer * side },
        { x: seg.ax + px * outer * side, z: seg.az + pz * outer * side },
      ];
      const poly = clipPoly(quad, chunkRect);
      if (poly.length < 3) continue;
      const base = pos.length / 3;
      for (const p of poly) {
        const surface = riverElevationAt(p.x, p.z);
        pos.push(p.x - originX, gy + (surface ? surface.elev : 0) + y, p.z - originZ);
        const dx = p.x - seg.ax, dz = p.z - seg.az;
        const along = dx * seg.headingX + dz * seg.headingZ;
        const across = dx * px + dz * pz;
        uv.push((across * side - inner) / Math.max(0.001, fw), along / WATER_TILE_METERS);
      }
      for (let i = 1; i < poly.length - 1; i++) idx.push(base, base + i, base + i + 1);
    }
    if (pos.length < 9) return false;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, foamMat());
    mesh.userData.riverFoam = seg.riverId;
    tagOccluderMesh(mesh, "never");
    mesh.renderOrder = 1;
    group.add(mesh);
    return true;
  };
  if (!skipRiverHere) {
    for (const seg of riverSegments()) {
      // 청크와 닿을 수 없는 구간은 건너뛴다 (확장 경계 상자 검사)
      const hw = seg.widthMeters / 2 + 8;
      if (Math.max(seg.ax, seg.bx) + hw < chunkRect.minX ||
          Math.min(seg.ax, seg.bx) - hw > chunkRect.maxX ||
          Math.max(seg.az, seg.bz) + hw < chunkRect.minZ ||
          Math.min(seg.az, seg.bz) - hw > chunkRect.maxZ) continue;
      const waterColor = seg.riverId === "huanghe" ? 0x8a7a4a
        : seg.riverId === "canal" || seg.riverId === "grand_canal" ? 0x4a7a9a : 0x3e6a8a;
      ribbonMesh(seg, seg.widthMeters + 7, 0.03, 0xc2b088, false); // 둑 모래 띠
      if (!ribbonMesh(seg, seg.widthMeters, 0.055, waterColor, true)) continue;
      foamRibbon(seg, seg.widthMeters, 0.075);
      if (ctx && ctx.visualOnly) continue; // 서라운드는 시각 전용
      // 물 판정: 중심선을 청크 확장 영역으로 잘라 회전 물 구역으로 등록.
      // 로컬 좌표계(플레이어 pos와 동일)로 변환한다.
      const ex = seg.widthMeters / 2 + 2;
      const rect = { minX: chunkRect.minX - ex, maxX: chunkRect.maxX + ex,
        minZ: chunkRect.minZ - ex, maxZ: chunkRect.maxZ + ex };
      let t0 = 0, t1 = 1;
      const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
      for (const [p, q] of [[-dx, seg.ax - rect.minX], [dx, rect.maxX - seg.ax],
                            [-dz, seg.az - rect.minZ], [dz, rect.maxZ - seg.az]]) {
        if (Math.abs(p) < 1e-9) { if (q < 0) { t0 = 1; t1 = 0; } continue; }
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      }
      if (t1 > t0) {
        const mx = seg.ax + dx * (t0 + t1) / 2 - originX;
        const mz = seg.az + dz * (t0 + t1) / 2 - originZ;
        const surf = riverElevationAt(mx + originX, mz + originZ);
        addRotatedWaterZone(mx, mz, seg.widthMeters / 2,
          seg.length * (t1 - t0) / 2 + 1,
          Math.atan2(seg.headingX, seg.headingZ), gy + (surf ? surf.elev : 0) + 0.06, { depth: 1.4 });      }
    }
    // 다리: 관도 곡선을 따라 물 밖 양안까지 뻗는 아치 상판 + 난간·경사로·교각.
    // 2027-01-01: 상판·경사로·교각 높이는 실제 수면(riverElevationAt)과 양안 지형(bridgePlan).
    // 상판은 청크마다 제 구간만 그리고 물리도 그 구간만 등록한다 — 300m 넘는 긴 다리도
    // 플레이어가 걸어가는 동안 발밑에서 사라지지 않는다.
    for (const bp of allBridgePoints()) {
      const P = bridgePlan(bp);
      if (!P) continue;
      if (P.maxX < chunkRect.minX - 1 || P.minX > chunkRect.maxX + 1 ||
          P.maxZ < chunkRect.minZ - 1 || P.minZ > chunkRect.maxZ + 1) continue;
      const deckMesh = bridgeDeckMeshForChunk(P, originX, originZ, gy, chunkRect);
      if (deckMesh) group.add(deckMesh);
      // 상판 물리(걷기) — 이 청크에 중점이 있는 2~4m 구간마다 회전 경사로.
      const S = P.samples;
      for (let i = 0; i < S.length - 1; i++) {
        const a = S[i], b = S[i + 1];
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        if (mx < chunkRect.minX || mx > chunkRect.maxX || mz < chunkRect.minZ || mz > chunkRect.maxZ) continue;
        if (ctx && ctx.visualOnly) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        addRotatedRamp(mx - originX, mz - originZ, BRIDGE_DECK_WIDTH / 2, Math.hypot(dx, dz) / 2,
          Math.atan2(dx, dz), gy + a.top, gy + b.top, "path");
      }
      // 난간 충돌체 — 4m 마다 양옆.
      if (!(ctx && ctx.visualOnly)) for (let i = 0; i < S.length; i += 2) {
        const sm = S[i];
        if (sm.x < chunkRect.minX - 1 || sm.x > chunkRect.maxX + 1 ||
            sm.z < chunkRect.minZ - 1 || sm.z > chunkRect.maxZ + 1) continue;
        const px = sm.tz, pz = -sm.tx;
        for (const side of [-1, 1]) {
          const ox = side * (BRIDGE_DECK_WIDTH / 2 - 0.15);
          addCollider(sm.x + px * ox - originX, sm.z + pz * ox - originZ,
            0.55, 0.55, gy + sm.top + 0.6);
        }
      }
      // 양끝 경사로: 상판 끝 → 실제 지면. 바닥이 물이 아닌 둑(패드) 위에 선다.
      for (const r of P.ramps) {
        if (r.cx < chunkRect.minX || r.cx > chunkRect.maxX ||
            r.cz < chunkRect.minZ || r.cz > chunkRect.maxZ) continue;
        const ex = r.cx - originX, ez = r.cz - originZ;
        const groundY = gy + r.groundY, deckEnd = gy + r.deckY;
        const slope = Math.atan2(deckEnd - groundY, r.L);
        const midR = (deckEnd + groundY) / 2;
        const rampMesh = box(BRIDGE_DECK_WIDTH, 0.25, r.L + 0.2, 0xcbb98a, ex, midR - 0.125 * Math.cos(slope), ez, group, "stone");
        tagOccluderMesh(rampMesh, "never");
        rampMesh.rotation.set(slope, r.heading, 0, "YXZ");
        if (!(ctx && ctx.visualOnly))
          addRotatedRamp(ex, ez, BRIDGE_DECK_WIDTH / 2, r.L / 2, r.heading, deckEnd, groundY, "path");
      }
      // 교각: 물가 안쪽 양쪽 하나씩, 상판 아래에서 하상·물속까지 닿는다.
      for (const pr of P.piers) {
        if (pr.px < chunkRect.minX || pr.px > chunkRect.maxX ||
            pr.pz < chunkRect.minZ || pr.pz > chunkRect.maxZ) continue;
        const px = pr.px - originX, pz = pr.pz - originZ;
        const foot = gy + pr.foot, top = gy + pr.top;
        const ph = Math.max(0.5, top - foot);
        const pier = box(3.6, ph, 1.1, 0x8a7a66, px, foot + ph / 2, pz, group, "stone");
        tagOccluderMesh(pier, "never");
        pier.rotation.y = pr.heading;
        if (!(ctx && ctx.visualOnly)) {
          const pc = Math.abs(Math.cos(pr.heading)), ps = Math.abs(Math.sin(pr.heading));
          addCollider(px, pz, 3.6 * pc + 1.1 * ps, 3.6 * ps + 1.1 * pc, top);
        }
      }
      if (bp.x >= chunkRect.minX && bp.x <= chunkRect.maxX &&
          bp.z >= chunkRect.minZ && bp.z <= chunkRect.maxZ) {
        const lb = label(`${bp.riverName} 다리`, "#ffe9b8");
        lb.position.set(bp.x - originX, gy + P.bpCenter.top + 2.5, bp.z - originZ);
        lb.scale.set(3.2, 0.8, 1);
        tagOccluder(lb, "never"); group.add(lb);
      }
    }
    // 나루터 부두: 배편을 타는 자리. 거점 영역 안 나루터는 거점 씬이 담당한다.
    for (const port of GEOGRAPHY.ports) {
      const pw = portWorldPos(port);
      if (pw.x < chunkRect.minX || pw.x > chunkRect.maxX ||
          pw.z < chunkRect.minZ || pw.z > chunkRect.maxZ) continue;
      if (!aboard && inHubArea(pw.x, pw.z)) continue;
      const P = portPlan(port); // 기준 높이 = 실제 수면(riverElevationAt). 예전엔 gy=0 고정이었다.
      const px = P.x - originX, pz = P.z - originZ;
      const heading = P.heading, sinH = P.sinH, cosH = P.cosH;
      const baseY = gy + P.baseY, dockTop = gy + P.dockTop;
      const pier = box(3.4, 0.35, 15, 0x9a7a52, px, baseY + 0.55, pz, group, "wood");
      tagOccluderMesh(pier, "never");
      pier.rotation.y = heading; pier.userData.portDock = port.id;
      if (!(ctx && ctx.visualOnly)) {
        addRotatedPlatform(px, pz, 1.7, 7.5, heading, dockTop);
        // 부두 상판 측면도 고체다. step이라 양끝 경사로로 걸어 오르는 동선은
        // 막지 않지만, 수영 중 상판을 뚫고 지나가지는 못한다.
        const dc = Math.abs(Math.cos(heading)), ds = Math.abs(Math.sin(heading));
        // 긴 상판을 한 AABB로 막으면 대각 방향에서 모서리에 보이지 않는 벽이
        // 생기므로 길이 방향 3m 조각으로 나눠 실제 상판에 가깝게 막는다.
        for (let off = -6; off <= 6; off += 3)
          addCollider(px + sinH * off, pz + cosH * off,
            3.4 * dc + 3 * ds, 3.4 * ds + 3 * dc, dockTop, { step: true });
      }
      // 부두 양끝 경사로 — 상판 0.73m 턱 없이 걸어 오르내린다. 바닥이 수면보다 낮으면 수면 위까지만.
      for (const r of P.ramps) {
        const ex = r.cx - originX, ez = r.cz - originZ;
        const groundY = gy + r.groundY;
        const slope = Math.atan2(dockTop - groundY, 2.0);
        const midY = (dockTop + groundY) / 2;
        const rampMesh = box(3.4, 0.22, 2.2, 0xb08a5e, ex, midY - 0.11 * Math.cos(slope), ez, group, "wood");
        tagOccluderMesh(rampMesh, "never");
        rampMesh.rotation.set(r.end * slope, heading, 0, "YXZ");
        if (!(ctx && ctx.visualOnly))
          addRotatedRamp(ex, ez, 1.7, 1.0, heading,
            r.end > 0 ? dockTop : groundY, r.end > 0 ? groundY : dockTop, "path");
      }
      // 기둥: 부두 상판 위 0.22m(난간 기둥)부터 하상·지면까지 닿게 길이를 늘린다.
      for (const pil of P.pillars) {
        const bottom = gy + pil.bottom, top = gy + pil.top;
        const ph = Math.max(0.8, top - bottom);
        tagOccluderMesh(cyl(0.14, 0.16, ph, 0x6a4f30, pil.x - originX, bottom + ph / 2,
          pil.z - originZ, group, 7, "wood"), "never");
        if (!(ctx && ctx.visualOnly))
          addCircleCollider(pil.x - originX, pil.z - originZ, 0.16, top);
      }
      const lb = label(port.name, "#ffe9b8");
      lb.position.set(px, baseY + 3.6, pz); lb.scale.set(3.6, 0.9, 1);
      tagOccluder(lb, "never"); group.add(lb);
      // 등롱은 부두 상판 위(안쪽 가장자리)에 세운다 — 예전엔 gy+0.7 로 물속/허공에 떴다.
      lanternAt(P.lantern.x - originX, P.lantern.z - originZ, gy + P.lantern.y);
    }
  }
  // 길가 객잔/폐사찰 자리 결정 — wild-terrain.js 의 siteForChunk 와 같은 판정을 쓴다.
  // 기울기 < 0.8 로 평탄 패드(SITE_FLAT)가 실제로 깔린 자리(siteAtWorldChunk)에만 센다.
  // 예전에는 roadsideSiteKind 를 따로 불러 급경사 자리에도 건물이 묻혔고,
  // 건물 높이도 gy(야외 0m)로 세워 지형(2~15m) 아래로 반쯤 파묻혔다 (2027-01-01 제보).
  // 풀 포기 산포보다 먼저 정해 건물 발자국 안에는 풀을 심지 않는다 (마루 뚫고 나오는 풀 0).
  const chunkSite = siteAtWorldChunk(cx, cz);
  let siteKind = chunkSite ? chunkSite.kind : null;
  const siteX = chunkSite ? chunkSite.x - originX : lx - 10;
  const siteZ = chunkSite ? chunkSite.z - originZ : lz;
  if (siteKind && (riverAtWorld(siteX + originX, siteZ + originZ).inWater ||
      riverAtWorld(siteX + originX, siteZ + originZ).nearBank))
    siteKind = null; // 객잔/폐사찰이 강물·물가에 서지 않게
  const siteSize = siteKind === "inn" ? ROADSIDE_INN_SIZE
    : siteKind === "shrine" ? ROADSIDE_SHRINE_SIZE : ROADSIDE_COTTAGE_SIZE;
  // 민가는 낮은 울타리·마당 소품이 건물 밖 2.6m 까지 깔린다 — 그 안에는 나무·바위·관목을 심지 않는다.
  const siteYardPad = siteKind === "cottage" ? 2.6 : 1.2;
  // 건물·등롱·상주 NPC 의 기준 높이: 패드 지면(서라운드는 gy 포함 groundAt).
  const siteGround = siteKind ? groundAt(siteX, siteZ) : 0;
  // 객잔 4방향 등롱 자리: 소품(나무·바위)이 등롱을 가리거나 등롱이 나무에 박히지 않게 비워 둔다.
  const beaconPlan = siteKind === "inn" ? roadsideInnBeaconPlan(siteX, siteZ) : [];
  // 풀 포기·꽃 산포 (인스턴싱, 청크당 드로우콜 1개)
  if (info.terrain !== "desert" && info.terrain !== "snow") {
    const tuftCount = 110;
    const inst = new THREE.InstancedMesh(
      tuftGeometry(), tuftMaterial(pal.leaf), tuftCount);
    const dummy = new THREE.Object3D();
    const trand = hashRand(cx, cz, 21);
    for (let i = 0; i < tuftCount; i++) {
      const tx = lx + (trand() - 0.5) * (CHUNK - 2);
      const tz = lz + (trand() - 0.5) * (CHUNK - 2);
      dummy.position.set(tx, groundAt(tx, tz) + 0.02, tz);
      dummy.rotation.set(0, trand() * 6.28, 0);
      const inRiver = riverAtWorld(tx + originX, tz + originZ).inWater;
      const wet = inRiver || inLakeWater(tx, tz);
      const inSite = siteKind && Math.abs(tx - siteX) < siteSize.w / 2 + 0.35 &&
        Math.abs(tz - siteZ) < siteSize.d / 2 + 0.35;
      const sc = wet || inSite ? 0 : 0.8 + trand() * 1.1;
      dummy.scale.set(sc, sc * (0.8 + trand() * 0.8), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    tagOccluderMesh(inst, "never");
    group.add(inst);
  }
  // 지형 타입별 풍경 소품 (결정적: 플레이어 위치에 따라 달라지지 않아 서라운드↔야외 연속)
  const propChildStart = group.children.length; // 소품 티어 LOD용 (surround-lod.js)
  const props = nearHub ? 0 : info.terrain === "desert" ? 4 : 9;
  const placedPeaks = []; // 이 청크에 세운 봉우리 {x,z,extent,size} (최소 간격·개수 제한)
  for (let i = 0; i < props; i++) {
    const x = lx + (rand() - 0.5) * (CHUNK - 4), z = lz + (rand() - 0.5) * (CHUNK - 4), r = rand();
    if (insideHubArea(x, z)) continue; // 거점 씬 건물과 겹치는 자리에는 심지 않는다
    if (riverAtWorld(x + originX, z + originZ).inWater) continue; // 강물 위 소품 금지
    if (onLake(x, z)) continue;
    if (siteKind && Math.abs(x - siteX) < siteSize.w / 2 + siteYardPad &&
        Math.abs(z - siteZ) < siteSize.d / 2 + siteYardPad) continue; // 건물·민가 마당 안에는 심지 않는다
    // 굽은 관도 위·길 가장자리에는 나무·바위가 길 한가운데 자라지 않게 비운다
    const propRoad = nearestImperialRoad(x + originX, z + originZ, 14);
    if (propRoad && propRoad.distance < propRoad.halfWidth + 2.2) continue;
    if (beaconPlan.length && beaconPlan.some((b) => Math.hypot(x - b.x, z - b.z) < 2.6)) continue; // 등롱 자리
    const y0 = groundAt(x, z);
    if (info.terrain === "mountain" && r < 0.24) {
      // 크기 분포: 작은 봉우리 위주에 큰 산·거봉이 드물게 섞인다 (landform-shape).
      const s2 = peakSizeForRolls(rand(), rand());
      const height = peakHeightForSize(s2);
      const seed = x * 31 + z * 17;
      // 충돌체는 본봉·곁봉 각각의 작은 원으로 나눈다. 발자국 전체를 덮는 원 하나는
      // 빈 비탈에서도 막히는 보이지 않는 벽이 됐다 (2026-12-31 곤륜·화산 피드백).
      // 산록은 충돌에서 빼 걸어 오를 수 있는 비탈로 취급한다.
      const parts = mountainPeakParts(s2, { seed, ridges: 2, height });
      const extent = peakPartsExtent(parts);
      const footprint = mountainPeakFootprint(s2, { ridges: 2, skirt: true });
      const wxP = x + originX, wzP = z + originZ;
      // 배치 규칙: 청크당 최대 2개(거봉·큰 산은 단독), 봉우리끼리 최소 간격,
      // 관도 중심선과 거점 경계에서 완충 거리 확보.
      let blocked = placedPeaks.length >= 2 ||
        (s2 >= 12 && placedPeaks.length > 0) ||
        placedPeaks.some((p) => p.size >= 12) ||
        placedPeaks.some((p) =>
          Math.hypot(x - p.x, z - p.z) < (extent + p.extent) * 0.62 + 2);
      const segs = wildRoadSegs();
      if (!blocked && segs.length &&
          !peakClearOfRoutes(wxP, wzP, footprint * 0.88, segs)) blocked = true;
      if (!blocked && !peakClearOfHubs(wxP, wzP, extent + 14)) blocked = true;
      if (!blocked) {
        group.add(mountainPeak({
          x, z, baseY: y0, size: s2, color: 0x84848e, snow: true,
          seed, ridges: 2, height, skirtColor: 0x6f9a52,
        }));
        for (const p of parts)
          addCircleCollider(x + p.dx, z + p.dz, p.r, y0 + p.top);
        placedPeaks.push({ x, z, extent, size: s2 });
      }
    } else if (info.terrain === "snow" && r < 0.55) pineAt(x, z, y0, true);
    else if (info.terrain === "jungle" && r < 0.8) tree(x, z, y0, pal.leaf);
    else if (info.terrain === "desert" && r < 0.5) rockAt(x, z, y0, 0.8 + rand(), 0xc8a878, 0xa89a6a);
    else if (info.terrain === "water" && r < 0.3) bamboo(x, z, y0);
    else if (r < 0.5) tree(x, z, y0, pal.leaf);
    else if (r < 0.68) pineAt(x, z, y0, info.terrain === "snow");
    else if (r < 0.85) rockAt(x, z, y0, 0.8 + rand() * 0.9,
      info.terrain === "snow" ? 0xaab8bc : 0x8a8a90,
      info.terrain === "snow" ? 0xe8f0f2 : 0x5a8a4a);
    else if (r < 0.94) rockAt(x, z, y0, 1.2 + rand() * 0.7,
      info.terrain === "snow" ? 0xaab8bc : 0x8a8a90,
      info.terrain === "snow" ? 0xe8f0f2 : 0x5a8a4a);
    else tree(x, z, y0, pal.leaf);
    // 야생에 홀로 서는 등롱은 두지 않는다 (2027-01-01 사용자 지시) — 등롱은 객잔·부두 같은 사람 사는 곳에만.
  }
  const shrubCount = nearHub ? 0
    : info.terrain === "desert" ? 2 : info.terrain === "snow" ? 3 : 5;
  const srand = hashRand(cx, cz, 37);
  for (let i = 0; i < shrubCount; i++) {
    const x = lx + (srand() - 0.5) * (CHUNK - 4), z = lz + (srand() - 0.5) * (CHUNK - 4);
    if (insideHubArea(x, z)) continue;
    if (riverAtWorld(x + originX, z + originZ).inWater) continue;
    if (onLake(x, z)) continue;
    if (siteKind && Math.abs(x - siteX) < siteSize.w / 2 + siteYardPad &&
        Math.abs(z - siteZ) < siteSize.d / 2 + siteYardPad) continue;
    const shrubRoad = nearestImperialRoad(x + originX, z + originZ, 10);
    if (shrubRoad && shrubRoad.distance < shrubRoad.halfWidth + 0.4) continue;
    if (beaconPlan.length && beaconPlan.some((b) => Math.hypot(x - b.x, z - b.z) < 1.6)) continue;
    const leaf = info.terrain === "desert" ? 0x8a8a5a
      : info.terrain === "snow" ? 0x94a6a4 : pal.leaf;
    shrub(x, z, groundAt(x, z), leaf);
  }
  // 소품(나무·소나무·대나무·바위·봉우리·관목) 그룹 표시 — 서라운드에서는
  // 먼 청크 소품만 숨기는 거리 티어를 탄다. 야외 청크에서는 쓰지 않는다.
  const propGroups = group.children.slice(propChildStart);
  for (const o of propGroups) o.userData.wildProp = true;
  // 길가 객잔/폐사찰 (탐색 포인트, 드물게). 객잔은 주인·점소이가 상주하는
  // 정보·의뢰 거점이다 (roadside-inn.js). 서라운드(visualOnly)에서는 건물만
  // 미리 보이고 부지 등록은 야외 청크에서만 한다.
  if (siteKind === "inn") {
    // 길가 객잔은 문 앞 등롱·실내 불빛이 켜진 따뜻한 곳 (기본 lamps=true)
    building(siteX, siteZ, ROADSIDE_INN_SIZE.w, ROADSIDE_INN_SIZE.d,
      ROADSIDE_INN_SIZE.h, siteGround, 0xe8dcc0, 0x4a4a55, "길가 객잔", { ao: false });
    // 4방향 inner(13m)·outer(26m) 등롱 8개 — 안개 속에서도 outer→inner→객잔 유도선
    // (2027-01-01 사용자 규칙: 등롱 하나를 발견하면 다음 등롱을 따라 객잔을 찾는다).
    // 평탄 패드가 보장된 부지(siteForChunk)에만 서므로 모든 객잔에 8개 등롱을 지면에 세운다.
    for (const b of roadsideInnBeaconPlan(siteX, siteZ)) {
      const baseAngle = Math.atan2(b.z - siteZ, b.x - siteX);
      const tries = [[0, 0], [0.35, 0], [-0.35, 0], [0.7, 0], [-0.7, 0],
        [0, 1.6], [0, -1.6], [0.5, 1.4], [-0.5, 1.4]];
      for (const [da, dr] of tries) {
        const ang = baseAngle + da, rad = b.radius + dr;
        const bx = siteX + Math.cos(ang) * rad, bz = siteZ + Math.sin(ang) * rad;
        if (insideHubArea(bx, bz)) continue; // 거점 건물 안에는 세우지 않는다
        const bwx = bx + originX, bwz = bz + originZ;
        if (riverAtWorld(bwx, bwz).inWater) continue;
        const lake = lakeAtWorld(bwx, bwz);
        if (lake && (lake.inside || lake.dist < lake.influence)) continue;
        const road = nearestImperialRoad(bwx, bwz, 12);
        if (road && road.distance < road.halfWidth + 0.9) continue; // 길 한가운데 말고 길옆에
        lanternAt(bx, bz, groundAt(bx, bz));
        break;
      }
    }
    if (!ctx) registerRoadsideInn(cx, cz, siteX, siteZ,
      siteX + originX, siteZ + originZ, siteGround, "inn");
  } else if (siteKind === "shrine") {
    // 폐사찰은 버려진 곳 — 문 앞 등롱·실내 불빛을 끄고 어둡게 (2027-01-01 사용자 지시)
    building(siteX, siteZ, ROADSIDE_SHRINE_SIZE.w, ROADSIDE_SHRINE_SIZE.d,
      ROADSIDE_SHRINE_SIZE.h, siteGround, 0xd8c8b0, 0x7a4a3a, "폐사찰", { ao: false, lamps: false });
    // 폐사찰도 부지로 등록한다 — 맹수는 폐사찰 외곽에선 계속 쫓고 지붕 아래(실내)에만
    // 추격을 포기한다 (roadmap 22절). 날씨 피난도 실내에서만.
    if (!ctx) registerRoadsideInn(cx, cz, siteX, siteZ,
      siteX + originX, siteZ + originZ, siteGround, "shrine");
  } else if (siteKind === "cottage") {
    // 시골 민가(로드맵 22절): 소박한 초가/기와 민가 — 기존 절차 텍스처·메시만 재사용(새 텍스처 0장).
    // 문가 따뜻한 등불 1개(singleDoorLamp), 낮은 울타리·마당 소품·굴뚝 연기는 buildCottageYard.
    const thatch = ((cx * 31 + cz * 17) & 3) !== 0; // 3/4은 초가, 1/4은 옛 기와
    const wallC = thatch ? 0xdccdaa : 0xd8cfc0, roofC = thatch ? 0xa8904e : 0x676a73;
    building(siteX, siteZ, ROADSIDE_COTTAGE_SIZE.w, ROADSIDE_COTTAGE_SIZE.d,
      ROADSIDE_COTTAGE_SIZE.h, siteGround, wallC, roofC, "민가", { ao: false, singleDoorLamp: true });
    buildCottageYard(siteX, siteZ, siteGround, ROADSIDE_COTTAGE_SIZE.w, ROADSIDE_COTTAGE_SIZE.d,
      cx * 131 + cz * 17);
    if (!ctx) registerRoadsideInn(cx, cz, siteX, siteZ,
      siteX + originX, siteZ + originZ, siteGround, "cottage");
  }
  const myColliders = colliders.splice(collBefore); // 청크 언로드 시 함께 제거
  const myPlatforms = platforms.splice(platBefore);
  const myRamps = ramps.splice(rampBefore);
  const myWaterZones = waterZones.splice(waterBefore);
  M.chunkGroup = savedChunk;
  // 서라운드(visualOnly)는 충돌을 등록하지 않는다. 경계를 나가면 야외 청크가
  // 같은 자리에서 충돌 포함해 다시 구성된다.
  return { group, propGroups, colliders: ctx && ctx.visualOnly ? [] : myColliders,
    platforms: ctx && ctx.visualOnly ? [] : myPlatforms,
    ramps: ctx && ctx.visualOnly ? [] : myRamps,
    waterZones: ctx && ctx.visualOnly ? [] : myWaterZones, terrain: info.terrain };
}

// ---------- 시골 민가 마당 (로드맵 22절, 2027-01-02) ----------
// 낮은 나무 울타리(앞문은 트여 있음) + 마당 소품(장독·나무 더미·벤치) +
// 굴뚝과 고정 연기. 새 텍스처 0장 — 기본 재질(glowMat·mat)만 쓴다.
// 문가 등불 1개는 openBuilding 의 singleDoorLamp 가 맡는다 (객잔 8등롱과 구분).
export function buildCottageYard(siteX, siteZ, baseY, w, d, seed = 0) {
  const g = new THREE.Group();
  g.position.set(siteX, baseY, siteZ);
  g.userData.cottageYard = true;
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const WOODC = 0x6a4a2c, WOODD = 0x4f3620;
  const hw = w / 2 + 2.2, hd = d / 2 + 2.3; // 마당 반폭·반깊이 (관도 여유 2.5m 안)
  const gate = 1.65; // 앞(+z) 출입구 반폭
  // 낮은 울타리: 기둥 + 가로대 2줄. 앞쪽은 gate 만큼 빈 출입구.
  const fence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 1.35));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      cyl(0.075, 0.1, 0.92, WOODD, x0 + (x1 - x0) * t, 0.46, z0 + (z1 - z0) * t, M.chunkGroup, 7);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ang = Math.atan2(x1 - x0, z1 - z0);
    for (const y of [0.36, 0.72]) {
      const rail = box(0.07, 0.09, len, WOODC, cx, y, cz);
      rail.rotation.y = ang;
    }
    // 낮은 담이라 뛰어넘을 수 있지만 걸어서는 지나가지 못한다
    const horiz = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    addCollider(siteX + cx, siteZ + cz, horiz ? len : 0.22, horiz ? 0.22 : len, baseY + 0.86);
  };
  fence(-hw, -hd, hw, -hd);        // 뒤
  fence(-hw, -hd, -hw, hd);        // 왼쪽
  fence(hw, -hd, hw, hd);          // 오른쪽
  fence(-hw, hd, -gate, hd);       // 앞 왼쪽
  fence(gate, hd, hw, hd);         // 앞 오른쪽
  // 장독대: 앞 왼편에 옹기 세 개
  for (const [jx, jz, jr, jh] of [[-3.5, 3.4, 0.3, 0.58], [-2.85, 3.8, 0.24, 0.46], [-4.05, 2.75, 0.26, 0.5]]) {
    cyl(jr * 0.72, jr, jh, 0x5a4636, jx, jh / 2, jz, M.chunkGroup, 10);
    cyl(jr * 0.9, jr * 0.9, 0.08, 0x3f3128, jx, jh + 0.02, jz, M.chunkGroup, 10);
    addCircleCollider(siteX + jx, siteZ + jz, jr, baseY + jh);
  }
  // 나무 더미: 앞 오른편에 참나무 단목을 쌓아 둔다
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    const lx = 3.0 + i * 0.26 + row * 0.13, ly = 0.12 + row * 0.22;
    const log = cyl(0.1, 0.1, 1.25, row % 2 ? 0x74522f : 0x66472a, lx, ly, 3.35, M.chunkGroup, 7);
    log.rotation.x = Math.PI / 2;
  }
  addCollider(siteX + 3.35, siteZ + 3.35, 1.15, 1.4, baseY + 0.72);
  // 벤치(앉는 자리는 아니고 마당 평상): 앞 왼편 벽 곁
  box(1.5, 0.1, 0.44, WOODC, -3.2, 0.46, -0.6);
  for (const ox of [-0.6, 0.6]) box(0.12, 0.44, 0.38, WOODD, -3.2 + ox, 0.22, -0.6);
  addCollider(siteX - 3.2, siteZ - 0.6, 1.5, 0.44, baseY + 0.52);
  // 굴뚝 + 고정 연기(반투명 구체 4개 — 파티클 비용 0, 새 텍스처 0)
  const chx = w / 2 - 1.35, chz = -d / 2 + 1.5;
  box(0.55, 1.35, 0.55, 0x8a8175, chx, 3.75, chz);
  box(0.7, 0.14, 0.7, 0x5f5a52, chx, 4.46, chz);
  const smokeMat = (o) => new THREE.MeshBasicMaterial({ color: 0xecebe6, transparent: true,
    opacity: o, depthWrite: false });
  for (const [i, [sx, sy, sz, r, o]] of [[0, 0.32, 0.05, 0.2, 0.34], [0.22, 0.72, 0.02, 0.27, 0.24],
      [0.52, 1.16, 0.08, 0.34, 0.15], [0.92, 1.62, 0.12, 0.42, 0.09]].entries()) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), smokeMat(o));
    puff.position.set(chx + sx, 4.55 + sy, chz + sz);
    puff.scale.y = 1.15; puff.userData.keepWithAsset = true;
    tagOccluderMesh(puff, "never");
    g.add(puff);
  }
  tagOccluder(g, "never"); // 마당 소품·울타리는 카메라 반투명 대상이 아니다
  M.chunkGroup = saved;
  return g;
}

// ---------- 거점 외곽 서라운드 (2026-12-27 피드백) ----------
// "거점 안에서 외곽쪽으로 갈때도 외곽이 없다가 갑자기 나타나"
// 거점 씬 안에 있을 때도 경계 밖 야외 지형·소품을 일정 거리까지 렌더링해,
// 외곽으로 걸어 나갈 때 풍경이 이어지게 한다. 야외→거점 프리뷰의 반대 방향.
// 같은 월드 청크 좌표·결정적 해시로 만들어 경계 전환 시 같은 풍경이 이어진다.
export let surroundGroup = null;
export let surroundChunks = new Map(); // "cx,cz" -> chunk (시각 전용, 충돌 없음)
export let surroundInfo = null; // {hubId, chunks, previews} 검증/디버그용
export const SURROUND_CHUNK_RADIUS = 3; // 기본 36m 타일 7x7 (거점 중심 ±~126m)
let surroundJobToken = 0; // 분할 생성 취소용 (거점 전환 시 옛 작업 폐기)
export function disposeSurroundings() {
  surroundJobToken++;
  if (surroundGroup) disposeChunk(surroundGroup);
  surroundGroup = null;
  surroundChunks = new Map();
  surroundInfo = null;
}
export function buildHubSurroundings(loc, opts = {}) {
  disposeSurroundings();
  const hub = hubWorldPos(loc.id);
  if (!hub) return;
  const token = surroundJobToken;
  surroundGroup = new THREE.Group();
  surroundGroup.userData.hubSurroundings = loc.id;
  scene.add(surroundGroup);
  const pcx = Math.floor(hub.x / CHUNK), pcz = Math.floor(hub.z / CHUNK);
  const ctx = { worldX0: hub.x, worldZ0: hub.z, parent: surroundGroup,
    visualOnly: true, groundY: -0.06 };
  // 큰 거점(항주 bounds 반경 140m)은 서라운드도 그만큼 넓혀야 외곽 풍경이 이어진다.
  // 대신 거점 bounds 안쪽 청크는 도시 지면이 덮으므로 만들지 않는다 (링만 렌더링).
  const layout = hubLayoutOf(loc.id);
  const b = layout && layout.bounds;
  const radius = Math.max(SURROUND_CHUNK_RADIUS, surroundRadius(b));
  // 도착 프레임 멈춤 방지: 청크·이웃 프리뷰 생성을 작업 목록으로 만들어
  // defer면 프레임당 시간 예산 안에서 나눠 실행한다. 가까운 청크부터 만든다.
  const tasks = [];
  for (let dx = -radius; dx <= radius; dx++)
    for (let dz = -radius; dz <= radius; dz++) {
      const cx = pcx + dx, cz = pcz + dz;
      const lx = cx * CHUNK + CHUNK / 2 - hub.x, lz = cz * CHUNK + CHUNK / 2 - hub.z;
      if (b && surroundChunkSkipped(b, lx, lz)) continue;
      tasks.push({ dist: Math.hypot(lx, lz), run: () => {
        const chunk = buildWildChunk(cx, cz, ctx);
        surroundChunks.set(cx + "," + cz, chunk);
        // 분할 생성 중 먼 청크가 한 프레임 번쩍이지 않게 LOD 거리 밖은 숨겨 시작
        const p = S.player && S.player.pos;
        if (p && Math.hypot(lx - p.x, lz - p.z) > 249) chunk.group.visible = false;
        S.lodGroups.push({ group: chunk.group, props: chunk.propGroups || [],
          propsVisible: true, x: lx, z: lz, labels: [] });
      } });
    }
  // 가까운 이웃 거점은 프리뷰 실루엣으로 미리 보인다 (예: 낙양에서 개방 분타).
  // 병합 메시라 싸므로 거리 LOD(249m에서 숨김)에 등록하지 않는다 — 예전에는
  // LOD에 등록돼 이웃 실루엣이 항상 숨겨져 있었다.
  let previews = 0;
  for (const h of GEOGRAPHY.hubs) {
    if (h.id === loc.id) continue;
    const hw = worldFromLonLat(h.lon, h.lat);
    const rectDist = hubPreviewRectDist(hubBoundsOf(h.id), hub.x - hw.x, hub.z - hw.z);
    if (rectDist > HUB_PREVIEW_LOAD_DIST) continue;
    const other = locationById(h.id);
    if (!other) continue;
    previews++;
    tasks.push({ dist: rectDist, run: () => {
      const group = buildHubPreview(other);
      group.position.set(hw.x - hub.x, hubBaseElevation(other.id), hw.z - hub.z);
      surroundGroup.add(group);
      setHubPreviewFade(group, rectDist);
    } });
  }
  tasks.sort((a, c) => a.dist - c.dist);
  surroundInfo = { hubId: loc.id, chunks: 0, previews, pending: tasks.length };
  const finish = () => {
    if (token !== surroundJobToken) return;
    surroundInfo = { hubId: loc.id, chunks: surroundChunks.size, previews, pending: 0 };
  };
  if (!opts.defer || typeof requestAnimationFrame !== "function") {
    for (const t of tasks) t.run();
    finish();
    return;
  }
  let i = 0;
  const step = () => {
    if (token !== surroundJobToken || !surroundGroup) return; // 거점 전환됨
    const t0 = performance.now();
    while (i < tasks.length && performance.now() - t0 < 8) tasks[i++].run();
    if (surroundInfo) {
      surroundInfo.chunks = surroundChunks.size;
      surroundInfo.pending = tasks.length - i;
    }
    if (i < tasks.length) requestAnimationFrame(step);
    else finish();
  };
  requestAnimationFrame(step);
}
let distantRidge = null, distantAt = null;
function updateDistantRidge(w, originX, originZ, pcx, pcz) {
  // 앞치마가 청크 경계에 붙어 있어 청크 집합이 바뀔 때마다 다시 만든다.
  // 정점 896개뿐이라 청크 빌드 비용에 비하면 무시할 수준이다.
  const key = pcx + "," + pcz;
  if (distantAt === key && distantRidge) return;
  distantAt = key;
  if (distantRidge) {
    distantRidge.geometry.dispose();
    M.chunkGroup.remove(distantRidge);
  }
  const chunkRect = {
    minX: (pcx - CHUNK_RADIUS) * CHUNK, maxX: (pcx + CHUNK_RADIUS + 1) * CHUNK,
    minZ: (pcz - CHUNK_RADIUS) * CHUNK, maxZ: (pcz + CHUNK_RADIUS + 1) * CHUNK,
  };
  // 높이는 평탄화 포함 실제 지형 기준이다. 원본 높이로 그리면 곤륜처럼
  // 평탄화 차이가 큰 곳에서 실제 지형 위에 떠 검은 판처럼 보인다.
  const plan = distantRidgePlan(w.worldX, w.worldZ, chunkRect, wildTerrainHeight);
  const pos = [], col = [];
  const c = new THREE.Color();
  for (const v of plan.vertices) {
    const info = terrainAtWorld(v.x, v.z);
    c.setHex(TERRAIN_PALETTE[info.terrain].ground);
    pos.push(v.x - originX, v.y, v.z - originZ);
    col.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(plan.indices);
  geo.computeVertexNormals(); // 법선이 없으면 태양광을 못 받아 검게 보인다
  const mesh = new THREE.Mesh(geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }));
  mesh.userData.distantRidge = true;
  mesh.receiveShadow = false; mesh.castShadow = false;
  M.chunkGroup.add(mesh);
  distantRidge = mesh;
}

export function updateWildChunks() { // 플레이어 주변 청크만 로드, 먼 청크는 언로드 (스트리밍)
  const w = S.wilderness;
  if (!w) return;
  const pcx = Math.floor(w.worldX / CHUNK), pcz = Math.floor(w.worldZ / CHUNK);
  if (w.chunkCx === pcx && w.chunkCz === pcz && wildChunks.size) return; // 같은 청크 집합이면 유지
  w.chunkCx = pcx; w.chunkCz = pcz;
  const wanted = new Set();
  for (let dx = -CHUNK_RADIUS; dx <= CHUNK_RADIUS; dx++)
    for (let dz = -CHUNK_RADIUS; dz <= CHUNK_RADIUS; dz++) {
      const cx = pcx + dx, cz = pcz + dz, key = cx + "," + cz;
      wanted.add(key);
      if (!wildChunks.has(key)) wildChunks.set(key, buildWildChunk(cx, cz));
    }
  for (const [key, ch] of [...wildChunks]) {
    if (wanted.has(key)) continue;
    disposeChunk(ch.group);
    wildChunks.delete(key);
    const [ccx, ccz] = key.split(",").map(Number);
    unregisterRoadsideInnChunk(ccx, ccz); // 객잔 부지·상주 NPC도 시야 밖에서 정리
  }
  updateRoadsideInns(); // 가까워진 객잔에 주인·점소이를 세운다
  // 충돌/플랫폼은 살아 있는 청크 것만 (교체 시 공간 인덱스·근처 캐시도 버린다)
  replaceTerrainFromChunks(wildChunks.values());
  updateDistantRidge(w, w.worldX0, w.worldZ0, pcx, pcz);
  collectOccluders();
}

// ---------- 거점 프리뷰 (먼 거리부터 실루엣 렌더링) ----------
// 2027-01-01 팝인 완화: 경계 사각형까지 620m부터 옅게 드러나 380m에서
// 완전히 보인다. 건물·지붕·성벽·나무는 병합 메시 1개(+물 1개, 등롱 점 1개)로
// 만들어 드로우콜 예산을 지키고, 그룹 y는 거점 기준고도에 맞춰 실제 거점
// 씬과 같은 높이에 앉힌다. 이름표는 넣지 않는다 — 밤에는 등롱 빛이 단서다.
function previewMeshFromPlan(plan) {
  const g = new THREE.Group();
  const part = new Part();
  for (const b of plan.boxes)
    part.box(b.w, b.h, b.d, b.color, b.x, b.y, b.z, [b.rotX || 0, b.rotY || 0, 0]);
  for (const c of plan.cones)
    part.cyl(c.rTop, c.rBottom, c.h, c.color, c.x, c.y, c.z, c.seg || 7);
  const solidMat = new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, opacity: 1 });
  const solid = new THREE.Mesh(partToGeometry(part), solidMat);
  solid.castShadow = false; solid.receiveShadow = false;
  solid.renderOrder = 1; // 수묵 원경 링(renderOrder -8)보다 뒤에 그려 실루엣이 묻히지 않게
  g.add(solid);
  const mats = [solidMat];
  let groundMat = null;
  if (plan.ground) {
    // 지면 격자: 정점 높이는 실제 지형(기준고도 대비)에 맞추되 기준고도
    // 위로는 올리지 않고, 하천 바닥·물가 셀은 비워 물이 드러나게 한다.
    // 가까이에서는 setHubPreviewFade가 지면만 지워 실제 지형 청크를 보인다.
    const gr = plan.ground, pos = [], col = [], idx = [];
    const c = new THREE.Color(gr.color);
    for (let j = 0; j <= gr.rows; j++)
      for (let i = 0; i <= gr.cols; i++) {
        const x = gr.minX + (gr.maxX - gr.minX) * i / gr.cols;
        const z = gr.minZ + (gr.maxZ - gr.minZ) * j / gr.rows;
        const rel = gr.heights[j * (gr.cols + 1) + i];
        pos.push(x, Math.min(-0.02, rel - 0.03), z);
        col.push(c.r, c.g, c.b);
      }
    for (let j = 0; j < gr.rows; j++)
      for (let i = 0; i < gr.cols; i++) {
        if (gr.omit[j * gr.cols + i]) continue;
        const a = j * (gr.cols + 1) + i, b2 = a + 1, d = a + gr.cols + 1, e = d + 1;
        idx.push(a, d, b2, b2, d, e);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    groundMat = new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, opacity: 1, side: THREE.DoubleSide });
    const ground = new THREE.Mesh(geo, groundMat);
    ground.castShadow = false; ground.receiveShadow = false;
    ground.renderOrder = 1;
    g.add(ground);
  }
  if (plan.waters.length) {
    const wp = new Part();
    for (const b of plan.waters)
      wp.box(b.w, b.h, b.d, b.color, b.x, b.y, b.z, [b.rotX || 0, b.rotY || 0, 0]);
    const waterMat2 = new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, opacity: 0.8 });
    const water = new THREE.Mesh(partToGeometry(wp), waterMat2);
    water.castShadow = false; water.receiveShadow = false; water.renderOrder = 1;
    g.add(water);
    mats.push(waterMat2);
  }
  let lanternMat = null;
  if (plan.lanterns.length) {
    const pos = new Float32Array(plan.lanterns.length * 3);
    const col = new Float32Array(plan.lanterns.length * 3);
    const c = new THREE.Color();
    plan.lanterns.forEach((l, i) => {
      pos.set([l.x, l.y, l.z], i * 3);
      c.setHex(l.color ?? 0xffa050);
      col.set([c.r, c.g, c.b], i * 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    lanternMat = new THREE.PointsMaterial({
      size: 3.4, sizeAttenuation: true, vertexColors: true, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const points = new THREE.Points(geo, lanternMat);
    points.frustumCulled = false; points.renderOrder = 3;
    g.add(points);
  }
  g.userData.previewMats = mats;
  g.userData.previewGroundMat = groundMat;
  g.userData.previewLanternMat = lanternMat;
  g.userData.previewTriangles = plan.triangles;
  return g;
}
/** 거리 페이드 + 밤 등롱 세기를 프리뷰 그룹에 반영한다. */
export function setHubPreviewFade(group, rectDist) {
  const aboard = !!S.boatVoyage && S.boatVoyage.state !== "anchored";
  const fade = hubPreviewOpacity(rectDist, aboard);
  for (const m of group.userData.previewMats || []) m.opacity = fade;
  // 지면 격자만 가까이에서 먼저 지운다 — 단색 판이 실제 지형·물을 덮지 않게.
  const gm = group.userData.previewGroundMat;
  if (gm) gm.opacity = hubPreviewGroundOpacity(rectDist, aboard);
  const lm = group.userData.previewLanternMat;
  if (lm) lm.opacity = fade * Math.min(1, skyUniforms.night.value) * 0.95;
  group.visible = fade > 0.01;
  return fade;
}
export function buildHubPreview(loc) {
  const layout = hubLayoutOf(loc.id);
  let plan;
  if (layout) {
    const hw = hubWorldPos(loc.id), base = hubBaseElevation(loc.id);
    plan = hubPreviewPlan(layout, {
      skirtDepth: hubPreviewSkirtDepth(loc.id),
      // 지면 격자 정점을 실제 지형에 맞춘다 — 하천 바닥 셀은 비워져
      // 지면판이 수면 위로 뻗지 않는다.
      groundSampleAt: hw
        ? (x, z) => wildTerrainHeight(hw.x + x, hw.z + z) - base
        : undefined,
    });
  } else {
    // 레이아웃이 없는 거점 폴백: 경계 크기 미상이라 작은 마을 실루엣만 세운다.
    const boxes = [];
    const lanterns = [];
    for (const [x, z, w, d, h] of [[0, -14, 16, 11, 5], [-20, 4, 9, 7, 4], [20, 6, 10, 8, 4.4],
        [-12, 18, 8, 6, 3.6], [14, -24, 9, 7, 4]]) {
      boxes.push({ w, h, d, color: 0xe8dcc0, x, y: h / 2, z, rotX: 0, rotY: 0 });
      boxes.push({ w: w + 0.8, h: 0.18, d: d / 2 + 0.7, color: 0x4a4a55,
        x, y: h + 0.42, z: z - d / 4, rotX: 0.42, rotY: 0 });
      boxes.push({ w: w + 0.8, h: 0.18, d: d / 2 + 0.7, color: 0x4a4a55,
        x, y: h + 0.42, z: z + d / 4, rotX: -0.42, rotY: 0 });
      lanterns.push({ x, y: 2.8, z: z + d / 2 + 1, color: 0xffa050 });
    }
    const ground = { minX: -48, maxX: 48, minZ: -48, maxZ: 48, cols: 8, rows: 8,
      color: 0x7fae56, heights: new Array(81).fill(0), omit: new Array(64).fill(false) };
    plan = { boxes, cones: [], waters: [], lanterns, ground,
      triangles: boxes.length * 12 + 128 };
  }
  const g = previewMeshFromPlan(plan);
  g.userData.hubPreview = loc.id;
  return g;
}
const _hubBoundsCache = new Map();
export function hubBoundsOf(id) {
  if (!_hubBoundsCache.has(id)) {
    const layout = hubLayoutOf(id);
    _hubBoundsCache.set(id, layout ? layout.bounds
      : { minX: -48, maxX: 48, minZ: -48, maxZ: 48 });
  }
  return _hubBoundsCache.get(id);
}
export function updateHubPreviews() { // 경계까지 620m부터 실루엣을 세우고, 700m 넘게 멀어지면 치운다
  const w = S.wilderness;
  if (!w) return;
  // 배 항해 중에도 실루엣을 세운다 (무한·수로채 같은 강 거점은 배로
  // 접근하는데, 예전에는 실루엣을 통째로 지워 도착 순간에야 건물이
  // 나타났다). 경계 안쪽에서는 hubPreviewOpacity가 옅게 지워 배가
  // 건물 덩어리를 뚫고 지나가지 않는다.
  for (const h of GEOGRAPHY.hubs) {
    const hw = worldFromLonLat(h.lon, h.lat);
    const dx = w.worldX - hw.x, dz = w.worldZ - hw.z;
    const bounds = hubBoundsOf(h.id);
    const rectDist = hubPreviewRectDist(bounds, dx, dz);
    // 거점 프로필 JSON 선로딩(정파 7개 거점): 실루엣보다 먼 1100m 부터 미리 받아 둔다.
    const dist = Math.hypot(dx, dz);
    if (dist <= 1100) preloadNpcProfiles(h.id);
    const has = hubPreviews.has(h.id);
    if (rectDist <= HUB_PREVIEW_LOAD_DIST && !has) {
      // 떠 보이는 거점도 생략하지 않는다: 원반 없이 벽을 연장한 실루엣을 세운다
      const loc = locationById(h.id);
      if (!loc) continue;
      const group = buildHubPreview(loc);
      // 야외 로컬 좌표 = 월드 좌표 - 원점(worldX0/worldZ0). 플레이어 로컬 pos와 같은 좌표계라
      // 거점 씬의 건물 배치(중심 0,0)와 그대로 이어지고, y는 기준고도에 앉힌다.
      group.position.set(hw.x - w.worldX0, hubBaseElevation(h.id), hw.z - w.worldZ0);
      M.chunkGroup.add(group);
      hubPreviews.set(h.id, { group });
      setHubPreviewFade(group, rectDist);
    } else if (rectDist > HUB_PREVIEW_DROP_DIST && has) {
      disposeChunk(hubPreviews.get(h.id).group);
      hubPreviews.delete(h.id);
    } else if (has) {
      setHubPreviewFade(hubPreviews.get(h.id).group, rectDist);
    }
  }
}
export function setWildernessFog(terrain) { // 프리뷰(190m)가 안개 속에서 드러나게 멀리까지 보이게
  scene.fog.near = terrain === "jungle" ? 45 : 90;
  scene.fog.far = terrain === "jungle" ? 520 : 1400;
}
export function enterWilderness(dirX, dirZ) { // 거점 경계를 걸어 나감 (코어 exitToWilderness 미러)
  S.menuOpen = false;
  const overlay = document.getElementById("menuOverlay");
  if (overlay) overlay.style.display = "none";
  const originId = S.locationId, hub = hubWorldPos(originId);
  if (!hub) return;
  const p = S.player;
  // 위치 연속 전환: 플레이어 로컬 pos를 그대로 두고 야외 원점을 거점 중심으로 잡는다.
  // 출발 거점 프리뷰가 방금 있던 자리(로컬 0,0)에 그대로 서서, 씬이 갑자기 바뀌지 않는다.
  const worldX = hub.x + p.pos.x, worldZ = hub.z + p.pos.z;
  if (M.chunkGroup) { saveChunkState(); disposeChunk(M.chunkGroup); }
  disposeSurroundings(); // 야외 청크가 같은 월드 좌표·해시로 같은 풍경을 이어받는다
  clearTerrain();
  S.npcs = []; S.tables = []; S.chest = null; M.innRoof = []; M.denRoof = []; clearRoadsideInns();
  clearAnimals(); // 짐승 개체는 씬과 함께 치우고 야외에서 새로 돌아다닌다
  clearStaticContactShadows();
  clearBuildingAO();
  S.duel = null; wildChunks = new Map(); hubPreviews = new Map();
  distantRidge = null; distantAt = null;
  M.chunkGroup = new THREE.Group(); scene.add(M.chunkGroup);
  S.wilderness = { originId, worldX, worldZ, worldX0: hub.x, worldZ0: hub.z,
    travelMeters: 0, eventAtMeters: 560 + Math.random() * 420, eventWaiting: false,
    // 출발 거점 재도착 판정은 재무장 구간(도착 영역+28m)을 벗어난 뒤에야 켜진다.
    originArmed: false };
  p.pos.y = wildTerrainHeight(worldX, worldZ);
  p.vy = 0; p.airPeakY = null; p.meditating = false;
  S.bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 }; // 야외는 경계 없음
  M.compassLastAt = -1e9;
  updateWildChunks();
  updateHubPreviews();
  setWildernessFog(terrainAtWorld(worldX, worldZ).terrain);
  const info = terrainAtWorld(worldX, worldZ);
  const near = nearestHubs(worldX, worldZ, 2).filter((h) => h.id !== originId)[0];
  const ng = near ? hubGeo(near.id) : null;
  const nearKm = near ? (ng ? worldHubKm(worldX, worldZ, ng, GEOGRAPHY) : near.dist * GAME_KM_PER_METER) : 0;
  const nearLi = kmToLi(nearKm);
  toast(`🧭 ${locationById(originId).name}을(를) 나섰다. ${info.regionName} ${TERRAIN_NAME[info.terrain]} 길이 이어진다. ` +
    (near ? `가까운 거점: ${near.name} ${formatLi(nearKm)} (걸어서 ${travelTimePhrase(nearLi)}, 말로 ${travelTimePhrase(nearLi, "horse")}). ` : "") +
    `그 방향으로 걸어가면 닿는다. (지도 M·나침반 참고)`, 5200);
  if (S.revenge && S.revenge.state === "fighting") spawnBrother();
  S.collectibles = []; // 거점 수집물은 청크와 함께 사라진다
  spawnQuestEntities(true); // 야외 퀘스트 대상(도적·수집물·조사 지점) 배치
  spawnLootDrops(); // 야외 전리품 복원 (loot.js)
  updateHud();
}
export function restoreWilderness(saved) { // 세이브 이어하기: 야외 한복판에서 그대로 재개
  if (!saved) return false;
  S.menuOpen = false;
  const overlay = document.getElementById("menuOverlay");
  if (overlay) overlay.style.display = "none";
  const p = S.player;
  if (M.chunkGroup) disposeChunk(M.chunkGroup);
  disposeSurroundings();
  clearTerrain();
  S.npcs = []; S.tables = []; S.chest = null; M.innRoof = []; M.denRoof = []; clearRoadsideInns();
  clearAnimals();
  clearStaticContactShadows();
  clearBuildingAO();
  S.duel = null; wildChunks = new Map(); hubPreviews = new Map();
  distantRidge = null; distantAt = null;
  M.chunkGroup = new THREE.Group(); scene.add(M.chunkGroup);
  const originId = saved.originId ?? S.locationId;
  const originHub = originId ? hubWorldPos(originId) : null;
  S.wilderness = { originId,
    worldX: saved.worldX, worldZ: saved.worldZ,
    worldX0: saved.worldX0, worldZ0: saved.worldZ0,
    travelMeters: saved.travelMeters || 0,
    eventAtMeters: saved.eventAtMeters || 300, eventWaiting: false,
    // 재무장 상태는 저장하지 않고 위치로 복원한다: 재무장 구간 밖이면 켜짐,
    // 안이면 꺼짐 (도착 영역 안에서 재개해도 즉시 재입장하지 않는다).
    originArmed: originHub
      ? deriveOriginArmed(hubBoundsOf(originId),
          saved.worldX - originHub.x, saved.worldZ - originHub.z)
      : true };
  p.vy = 0; p.meditating = false;
  S.bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };
  M.compassLastAt = -1e9;
  updateWildChunks();
  updateHubPreviews();
  setWildernessFog(terrainAtWorld(saved.worldX, saved.worldZ).terrain);
  if (S.revenge && S.revenge.state === "fighting") spawnBrother();
  S.collectibles = [];
  spawnQuestEntities(true);
  spawnLootDrops(); // 야외 전리품 복원 (loot.js)
  updateHud();
  return true;
}
export function arriveWilderness(id) { // 거점에 닿음 → 거점 씬 로드 (접근 위치·방향 그대로 이어진다)
  detachAllRoadEventMeshes(); // 표행 등은 상태만 남아 추상으로 계속 간다
  clearAnimals(); // 짐승은 거점 안에 들어오지 않는다
  const w = S.wilderness, hub = hubWorldPos(id);
  const approachOffset = w && hub ? { x: w.worldX - hub.x, z: w.worldZ - hub.z } : null;
  S.wilderness = null;
  wildChunks = new Map();
  const loc = locationById(id);
  loadLocation(id, "travel", approachOffset);
  const ownHorse = ownedHorse();
  toast(`🏮 ${loc.name}에 도착했다. ${loc.desc} ` +
    `(${ownHorse && !ownHorse.lost ? `내 말 ${ownHorse.name}과(와) 함께 왔다` : "역참에서 말 대여/구매"}, 지도 M)`, 4600);
  if (S.revenge && S.revenge.state === "coming" && S.gameMin >= S.revenge.dueGameMin) {
    const decision = revengeDueDecision();
    if (decision.action === "prepare_revenge" && (S.revenge.prepared || 0) < 2) {
      S.revenge.prepared = (S.revenge.prepared || 0) + 1;
      S.revenge.dueGameMin = S.gameMin + 2 * 1440;
      S.revenge.warnGameMin = S.revenge.dueGameMin - 1440;
      S.revenge.warned = false;
      toast("🗞 소문: 복수자가 칼을 갈며 동료를 모으고 있다고 한다…", 4200);
    } else {
      S.revenge.state = "fighting";
      spawnBrother();
      if (S.revenge.prepared && M.brother) {
        M.brother.maxHp += S.revenge.prepared * 30;
        M.brother.hp = M.brother.maxHp;
        M.brother.dmg = 7 + S.revenge.prepared * 2;
      }
      toast("⚔ 복수자가 찾아왔다! “내 형제의 원한을 갚겠다!”", 4000);
    }
  }
}
/**
 * 반복 쓰러짐 뒤 안전 거점 역참에서 일어나기 (down-recovery.js).
 * 야외든 거점이든 현재 씬을 정리하고 해당 거점을 역참 위치로 로드한다.
 * 복수자가 싸우는 중이었으면 여기서 다시 세우지 않는다 (흩어진 뒤다).
 */
export function relocateToSafeHub(id) {
  detachAllRoadEventMeshes(); // 표행 등은 상태만 남아 추상으로 계속 간다
  clearAnimals();
  S.wilderness = null;
  wildChunks = new Map();
  hubPreviews = new Map();
  return loadLocation(id, "travel");
}
export function updateWilderness(dx, dz) { // 매 틱 이동 반영: 월드 좌표·게임 시간·사건·도착 (코어 advanceWilderness 미러)
  const w = S.wilderness;
  if (!w || w.eventWaiting) return;
  if (S.boatVoyage && S.boatVoyage.state !== "anchored") { // 항해 중 월드 좌표·도착은 river.js가 담당한다 (갑판 이동으로 거점에 도착하지 않게)
    updateWildChunks();
    return;
  }
  w.worldX += dx; w.worldZ += dz;
  const dist = Math.hypot(dx, dz);
  w.travelMeters += dist;
  if (dist > 0) advanceGameTime(dist * (S.horse.mounted
    ? horseTravelMinPerMeter(currentMountSpeed() ?? RENTED_HORSE_SPEED)
    : GAME_MIN_PER_METER.walk)); // 빠른 소유 말일수록 여정 게임 시간이 준다 (horse.js)
  updateWildChunks();
  updateHubPreviews(); // 경계까지 620m부터 거점 실루엣이 옅게 드러난다
  const info = terrainAtWorld(w.worldX, w.worldZ);
  S.fogTint = TERRAIN_PALETTE[info.terrain].fog;
  setWildernessFog(info.terrain);
  // 길 위 사건: 일정 거리마다 표행·녹림·기연이 실제로 길 위에 나타난다.
  // 메뉴로 끝나지 않고 NPC가 이동·행동하며, 시야를 벗어나도 추상으로 계속 간다.
  if (w.travelMeters >= w.eventAtMeters) {
    w.eventAtMeters = w.travelMeters + 910 + Math.random() * 770; // 세계 스케일(504m/도)에 맞춘 사건 간격
    maybeSpawnRoadEvent();
  }
  // 도착 판정: 경계 사각형+12m 도착 영역, 출발 거점은 재무장 구간을
  // 벗어난 뒤에야 재도착 판정이 켜진다 (hub-arrival.js, 코어 미러).
  const hubs = GEOGRAPHY.hubs.map((h) => {
    const hw = worldFromLonLat(h.lon, h.lat);
    return { id: h.id, bounds: hubBoundsOf(h.id),
      dx: w.worldX - hw.x, dz: w.worldZ - hw.z };
  });
  const decision = hubArrivalDecision(hubs, w.originId, w.originArmed);
  w.originArmed = decision.originArmed;
  if (decision.arriveId) arriveWilderness(decision.arriveId);
}

// (구) 메뉴 선택형 길 위 사건 — road-events.js의 지속 사건으로 대체됨. 호환용으로만 남긴다.
export function showTravelEvent(kind) {
  const p = S.player;
  const resume = (msg) => {
    if (msg) toast(msg, 3800);
    if (S.wilderness) S.wilderness.eventWaiting = false;
    checkTitleChange();
  };
  const spawnBandits = (n) => { // 길 위에서 바로 전투 (도착지까지 따라붙지 않는다)
    for (let i = 0; i < n; i++) {
      const amb = makeNpc(`travel_bandit_${i}`, "길목 산적",
        p.pos.x + (i - 0.5) * 3, p.pos.z - 7 - i * 2,
        0x3a3a3a, "통행료를 내놔!", "bandit", 0);
      amb.maxHp = 55; amb.hp = 55; amb.aggressor = true;
      const decision = decideForNpc(amb, "combat", { escapeChance: 0.9, distance: 8 });
      applyNpcDecision(amb, decision, { hostileSeconds: 30, fleeSeconds: 8 });
    }
    collectOccluders();
  };
  if (kind === "ambush") {
    showMenu("⚔ 길목 매복! 산적들이 말을 노리고 덤벼든다.", [
      { label: "말에서 내려 맞서 싸운다", fn: () => {
          p.standing = clampStanding(p.standing + 3);
          spawnBandits(2);
          resume("표행을 지켜내며 길을 뚫기로 했다. 평판 +3. 산적이 덤벼든다!"); } },
      { label: "통행료 20냥을 낸다", fn: () => {
          if (p.gold >= 20) { p.gold -= 20; resume("통행료를 내고 무사히 지나갔다. 금화 -20냥"); }
          else { p.hp = Math.max(1, p.hp - 8); resume("돈이 없어 두들겨 맞고 겨우 빠져나왔다. 체력 -8"); } } },
      { label: "말을 돌려 달아난다 (반나절 지연)", fn: () => {
          p.hp = Math.max(1, p.hp - 10); advanceGameTime(12 * 60);
          p.pos.z += 30; if (S.wilderness) S.wilderness.worldZ += 30;
          resume("겨우 따돌렸지만 다치고 길이 늦어졌다. 체력 -10, 반나절 지연"); } },
    ], { label: "✕ 취소하고 달아난다", fn: () => {
          p.hp = Math.max(1, p.hp - 10); advanceGameTime(12 * 60);
          p.pos.z += 30; if (S.wilderness) S.wilderness.worldZ += 30;
          resume("겨우 따돌렸지만 다치고 길이 늦어졌다. 체력 -10, 반나절 지연"); } });
  } else if (kind === "toll") {
    showMenu("녹림 산적들이 길목을 막고 통행료를 요구한다.", [
      { label: "통행료 15냥을 낸다", fn: () => {
          if (p.gold >= 15) { p.gold -= 15; resume("녹림의 법대로 통행료를 냈다. 금화 -15냥"); }
          else { advanceGameTime(8 * 60); resume("돈이 없어 한참 실랑이 끝에 풀려났다. 8시간 지연"); } } },
      { label: "거부하고 싸운다", fn: () => {
          spawnBandits(2);
          resume("녹림의 법을 거부했다. 산적이 덤벼든다!"); } },
      { label: "우회한다 (8시간 지연)", fn: () => {
          advanceGameTime(8 * 60); p.pos.x += 8;
          if (S.wilderness) S.wilderness.worldX += 8;
          resume("산길을 돌아갔다. 8시간 지연"); } },
    ], { label: "✕ 취소하고 우회한다", fn: () => {
          advanceGameTime(8 * 60); p.pos.x += 8;
          if (S.wilderness) S.wilderness.worldX += 8;
          resume("산길을 돌아갔다. 8시간 지연"); } });
  } else { // injured
    const hurt = makeNpc("travel_injured", "부상당한 행인", p.pos.x + 2, p.pos.z - 5,
      0x9a7a4a, "도와주시오…", "commoner", 0);
    hurt.mesh.group.rotation.z = Math.PI / 2; hurt.mesh.group.position.y = hurt.pos.y + 0.3;
    collectOccluders();
    showMenu("길가에 부상당한 행인이 쓰러져 있다. 도와달라고 손을 뻗는다.", [
      { label: "치료해 주고 객잔까지 데려다준다 (6시간 지연)", fn: () => {
          p.standing = clampStanding(p.standing + 5);
          addLedger("traveler", "player", "gratitude", 15, "길에서 구해줌");
          advanceGameTime(6 * 60);
          hurt.mesh.group.rotation.z = 0; hurt.mesh.group.position.y = hurt.pos.y;
          resume("행인을 구했다. 평판 +5, 은혜가 기록됐다. 6시간 지연"); } },
      { label: "지나친다", fn: () => {
          if (S.faction === "jeongpa") {
            p.standing = clampStanding(p.standing - 5);
            resume("…행인을 뒤로하고 지나쳤다. 정파의 이름이 부끄럽다. 평판 -5");
          } else resume("강호의 길은 원래 험하다. 그대로 지나쳤다."); } },
    ], { label: "✕ 취소하고 지나친다", fn: () => {
          if (S.faction === "jeongpa") {
            p.standing = clampStanding(p.standing - 5);
            resume("…행인을 뒤로하고 지나쳤다. 정파의 이름이 부끄럽다. 평판 -5");
          } else resume("강호의 길은 원래 험하다. 그대로 지나쳤다."); } });
  }
}
