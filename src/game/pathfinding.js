// pathfinding.js — 격자 A* 길찾기
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js";
import { adjustMoveForSlope, colliders, groundHeight, platforms, ramps, rampContains, rampHeightAt, resolveColliders, slopeSpeedFactor, terrainAt, waterAt, waterZones } from "./physics.js";
import { npcCollideRadius } from "./wall-clearance.js";
import { npcArrivalRadius, npcApproachFactor, npcStepLength,
  npcStuckSeconds, NPC_STUCK_LIMIT_SEC, NPC_BLOCKED_TARGET_GIVE_UP_M }
  from "./npc-arrival.js";
import { isLowPlatformTop } from "./height-rules.js";
import { npcInWater } from "./npc-grounding.js";

// ---------- 시뮬레이션 스텝 (고정 틱) ----------

// ---------- 격자 A* 길찾기 (코어 pathfinding.ts 미러, 2026-12-27) ----------
// 벽을 직선으로만 쫓아와 걸리던 추격 NPC가, 충돌체 격자(0=이동 가능, 1=벽)에서
// A* 경로를 찾아 벽을 돌아온다. 낮은 담장(1.1m)은 jump 웨이포인트로 뛰어넘고,
// 테라스 절벽은 오르지 못하며 경사로로 올라간다.
export const NAV_CELL_SIZE = 1, NAV_AGENT_RADIUS = 0.42;
export const NAV_JUMP_HEIGHT = 1.3, NAV_STEP_HEIGHT = 0.55;
export const NAV_MAX_STEP_UP = 0.7, NAV_MAX_DROP = 5, NAV_MAX_DROP_GRADE = 0.9;
export let navGrid = null, navBuiltTick = -1e9, navSceneKey = "";
// 플랫폼·충돌체를 뺀 순수 지면 기준고도 (거점 기준고도 또는 야외 지형 높이).
// feetY를 아주 낮게 주면 어떤 발판도 받아 주지 않아 기준고도만 남는다.
export function navBaseYAt(x, z) {
  return groundHeight(x, z, -1e9);
}
export function navGroundYAt(x, z) {
  const base = navBaseYAt(x, z);
  let g = base;
  for (const p of platforms) {
    if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
    const area = (p.maxX - p.minX) * (p.maxZ - p.minZ);
    const solid = colliders.some((c) => Math.abs(c.top - p.top) < 0.01 &&
      x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ);
    if (isLowPlatformTop(p.top, base) || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (!rampContains(r, x, z)) continue;
    g = Math.max(g, rampHeightAt(r, x, z));
  }
  return g;
}
export function buildNavGrid() {
  const b = S.wilderness
    ? { minX: S.player.pos.x - 45, maxX: S.player.pos.x + 45,
        minZ: S.player.pos.z - 45, maxZ: S.player.pos.z + 45 }
    : { minX: S.bounds.minX - 2, maxX: S.bounds.maxX + 2,
        minZ: S.bounds.minZ - 2, maxZ: S.bounds.maxZ + 2 };
  const width = Math.max(1, Math.floor((b.maxX - b.minX) / NAV_CELL_SIZE) + 1);
  const height = Math.max(1, Math.floor((b.maxZ - b.minZ) / NAV_CELL_SIZE) + 1);
  const grid = { cellSize: NAV_CELL_SIZE, originX: b.minX, originZ: b.minZ, width, height,
    blocked: new Uint8Array(width * height), jumpable: new Uint8Array(width * height),
    groundY: new Float32Array(width * height),
    rough: new Uint8Array(width * height), path: new Uint8Array(width * height) };
  // 셀 지면 높이는 0이 아니라 기준고도에서 시작한다. 0으로 두면 고지대 거점·산악
  // 야외에서 모든 충돌체가 절벽 높이로 계산돼 길이 전부 막힌 것으로 보인다.
  for (let cz = 0; cz < height; cz++) for (let cx = 0; cx < width; cx++)
    grid.groundY[cz * width + cx] = navBaseYAt(
      grid.originX + cx * NAV_CELL_SIZE, grid.originZ + cz * NAV_CELL_SIZE);
  // 큰 거점(88x84m, 충돌체 수백 개)에서도 빠르게: 셀×충돌체 전수 비교 대신
  // 플랫폼/경사로/충돌체가 덮는 셀 범위만 칠한다.
  const cellRange = (minX, maxX, minZ, maxZ) => ({
    x0: Math.max(0, Math.ceil((minX - grid.originX) / NAV_CELL_SIZE)),
    x1: Math.min(width - 1, Math.floor((maxX - grid.originX) / NAV_CELL_SIZE)),
    z0: Math.max(0, Math.ceil((minZ - grid.originZ) / NAV_CELL_SIZE)),
    z1: Math.min(height - 1, Math.floor((maxZ - grid.originZ) / NAV_CELL_SIZE)),
  });
  for (const p of platforms) {
    const area = (p.maxX - p.minX) * (p.maxZ - p.minZ);
    const pBase = navBaseYAt((p.minX + p.maxX) / 2, (p.minZ + p.maxZ) / 2);
    if (!(isLowPlatformTop(p.top, pBase) || area >= 300)) continue; // 지붕 윗면은 길로 치지 않는다
    const r = cellRange(p.minX, p.maxX, p.minZ, p.maxZ);
    for (let cz = r.z0; cz <= r.z1; cz++) for (let cx = r.x0; cx <= r.x1; cx++) {
      const idx = cz * width + cx;
      if (p.top > grid.groundY[idx]) grid.groundY[idx] = p.top;
    }
  }
  for (const ramp of ramps) {
    const r = cellRange(ramp.minX, ramp.maxX, ramp.minZ, ramp.maxZ);
    for (let cz = r.z0; cz <= r.z1; cz++) for (let cx = r.x0; cx <= r.x1; cx++) {
      const x = grid.originX + cx * NAV_CELL_SIZE, z = grid.originZ + cz * NAV_CELL_SIZE;
      if (!rampContains(ramp, x, z)) continue;
      const h = rampHeightAt(ramp, x, z);
      const idx = cz * width + cx;
      if (h > grid.groundY[idx]) grid.groundY[idx] = h;
      if (ramp.kind === "rough") grid.rough[idx] = 1;
      if ((ramp.kind ?? "path") === "path") { grid.path[idx] = 1; grid.rough[idx] = 0; }
    }
  }
  for (const c of colliders) {
    const r = cellRange(c.minX - NAV_AGENT_RADIUS, c.maxX + NAV_AGENT_RADIUS,
      c.minZ - NAV_AGENT_RADIUS, c.maxZ + NAV_AGENT_RADIUS);
    for (let cz = r.z0; cz <= r.z1; cz++) for (let cx = r.x0; cx <= r.x1; cx++) {
      const idx = cz * width + cx;
      if (c.bottom != null && grid.groundY[idx] + 1.8 <= c.bottom) continue; // 위층 난간·벽은 아래 동선을 막지 않는다
      const rise = c.top - grid.groundY[idx];
      if (rise <= NAV_STEP_HEIGHT) continue;
      if (rise <= NAV_JUMP_HEIGHT) { if (!grid.blocked[idx]) grid.jumpable[idx] = 1; }
      else { grid.blocked[idx] = 1; grid.jumpable[idx] = 0; }
    }
  }
  // 물 구간은 NPC가 헤엄치지 않으므로 막는다. 다리 상판 위 셀(지면이 수면보다
  // 확실히 높음)은 통과한다. 운하 물 충돌체를 걷어낸 뒤에도 NPC는 다리로 돌아간다.
  for (const w of waterZones) {
    if ((w.depth ?? 0) < 0.6) continue; // 얕은 연못은 기존 충돌체가 막는다
    const r = cellRange(w.minX, w.maxX, w.minZ, w.maxZ);
    for (let cz = r.z0; cz <= r.z1; cz++) for (let cx = r.x0; cx <= r.x1; cx++) {
      const x = grid.originX + cx * NAV_CELL_SIZE, z = grid.originZ + cz * NAV_CELL_SIZE;
      if (!waterAt(x, z)) continue;
      const idx = cz * width + cx;
      if (grid.groundY[idx] < (w.surfaceY ?? 0.05) + 0.3) {
        grid.blocked[idx] = 1; grid.jumpable[idx] = 0;
      }
    }
  }
  return grid;
}
let navColliderCount = -1, navPlatformCount = -1, navCenterX = 0, navCenterZ = 0;
export function getNavGrid() {
  const key = S.wilderness ? "wild" : S.locationId;
  // 거점 안 충돌체는 정적이다. 매 15틱 재구축하면 큰 도시에서 프레임이 죽으므로,
  // 거점이 바뀌거나 충돌체 수가 변할 때만 다시 만든다. 야외는 중심이 멀어지면 재생성.
  const movedFar = S.wilderness &&
    Math.hypot(S.player.pos.x - navCenterX, S.player.pos.z - navCenterZ) > 18;
  if (!navGrid || navSceneKey !== key || movedFar ||
      colliders.length !== navColliderCount || platforms.length !== navPlatformCount) {
    navGrid = buildNavGrid();
    navBuiltTick = S.tick;
    navSceneKey = key;
    navColliderCount = colliders.length;
    navPlatformCount = platforms.length;
    navCenterX = S.player.pos.x; navCenterZ = S.player.pos.z;
  }
  return navGrid;
}
export function navLineClear(x0, z0, x1, z1, feetY) {
  // 큰 거점에서는 셀×충돌체 전수 검사가 틱을 잡아먹는다. 캐시된 내비 격자의
  // blocked 셀을 0.5m 간격으로 샘플링한다 (충돌체 반경 확장 포함).
  if (feetY - navGroundYAt(x0, z0) >= 2.2) return true; // 지붕 위에서는 벽에 막히지 않는다
  const dist = Math.hypot(x1 - x0, z1 - z0);
  if (dist > 42) return false; // 긴 직선은 샘플링하지 않고 A* 경로를 쓰게 한다
  const grid = getNavGrid();
  const steps = Math.max(1, Math.ceil(dist / 0.5));
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const cx = Math.round((x - grid.originX) / grid.cellSize);
    const cz = Math.round((z - grid.originZ) / grid.cellSize);
    if (cx < 0 || cz < 0 || cx >= grid.width || cz >= grid.height) continue;
    const idx = cz * grid.width + cx;
    if (grid.blocked[idx] || grid.jumpable[idx]) return false;
  }
  // 급경사·절벽을 가로지르는 직선은 A*로 산길을 찾게 한다.
  const gy0 = navGroundYAt(x0, z0), gy1 = navGroundYAt(x1, z1);
  if (dist > 0.5 && ((gy1 - gy0) / dist > NAV_MAX_STEP_UP ||
      (gy0 - gy1) / dist > NAV_MAX_DROP_GRADE)) return false;
  return true;
}
export function findPathAStar(grid, start, goal) {
  const { width, height } = grid;
  const passable = (cx, cz) => cx >= 0 && cz >= 0 && cx < width && cz < height &&
    !grid.blocked[cz * width + cx];
  const cellOf = (x, z) => ({
    cx: Math.max(0, Math.min(width - 1, Math.round((x - grid.originX) / grid.cellSize))),
    cz: Math.max(0, Math.min(height - 1, Math.round((z - grid.originZ) / grid.cellSize))),
  });
  const nearestPassable = (cx, cz) => {
    if (passable(cx, cz)) return { cx, cz };
    for (let r = 1; r <= Math.max(width, height); r++)
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (passable(cx + dx, cz + dz)) return { cx: cx + dx, cz: cz + dz };
      }
    return null;
  };
  const s0 = cellOf(start.x, start.z), g0 = cellOf(goal.x, goal.z);
  const s = nearestPassable(s0.cx, s0.cz), g = nearestPassable(g0.cx, g0.cz);
  if (!s || !g) return null;
  const startIdx = s.cz * width + s.cx, goalIdx = g.cz * width + g.cx;
  if (startIdx === goalIdx)
    return [{ x: goal.x, z: goal.z, y: grid.groundY[goalIdx], jump: false }];
  const size = width * height;
  // 큰 도시 격자(79k 셀) 버퍼를 탐색마다 새로 잡으면 GC가 틱을 잡아먹는다. 재사용한다.
  if (!findPathAStar.buf || findPathAStar.buf.size < size)
    findPathAStar.buf = { size, gScore: new Float64Array(size),
      cameFrom: new Int32Array(size), closed: new Uint8Array(size) };
  const { gScore, cameFrom, closed } = findPathAStar.buf;
  gScore.fill(Infinity, 0, size); cameFrom.fill(-1, 0, size); closed.fill(0, 0, size);
  const heapIdx = [], heapF = [];
  const heapPush = (idx, f) => {
    heapIdx.push(idx); heapF.push(f);
    let i = heapIdx.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapF[parent] <= heapF[i]) break;
      [heapIdx[parent], heapIdx[i]] = [heapIdx[i], heapIdx[parent]];
      [heapF[parent], heapF[i]] = [heapF[i], heapF[parent]];
      i = parent;
    }
  };
  const heapPop = () => {
    const top = heapIdx[0];
    const lastIdx = heapIdx.pop(), lastF = heapF.pop();
    if (heapIdx.length) {
      heapIdx[0] = lastIdx; heapF[0] = lastF;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let smallest = i;
        if (l < heapIdx.length && heapF[l] < heapF[smallest]) smallest = l;
        if (r < heapIdx.length && heapF[r] < heapF[smallest]) smallest = r;
        if (smallest === i) break;
        [heapIdx[smallest], heapIdx[i]] = [heapIdx[i], heapIdx[smallest]];
        [heapF[smallest], heapF[i]] = [heapF[i], heapF[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  const heuristic = (cx, cz) => {
    const dx = Math.abs(cx - g.cx), dz = Math.abs(cz - g.cz);
    return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * grid.cellSize;
  };
  const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],
    [1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
  gScore[startIdx] = 0;
  heapPush(startIdx, heuristic(s.cx, s.cz));
  let found = false, expansions = 0;
  while (heapIdx.length) {
    if (++expansions > 24000) return null; // 비정상 탐색 상한 (직선 이동으로 폴백)
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goalIdx) { found = true; break; }
    const cx = cur % width, cz = Math.floor(cur / width);
    const curY = grid.groundY[cur];
    for (const [dx, dz, mult] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (!passable(nx, nz)) continue;
      if (dx !== 0 && dz !== 0 && (!passable(cx + dx, cz) || !passable(cx, cz + dz))) continue;
      const nIdx = nz * width + nx;
      if (closed[nIdx]) continue;
      const dy = grid.groundY[nIdx] - curY;
      const run = mult * grid.cellSize;
      if (dy / run > NAV_MAX_STEP_UP || dy < -NAV_MAX_DROP ||
          -dy / run > NAV_MAX_DROP_GRADE) continue; // 급경사·절벽 금지
      let cost = run;
      if (grid.jumpable[nIdx]) cost += 2.5;
      if (dy > 0.05) cost += dy * 0.6;
      if (grid.rough[nIdx]) cost += 2.2; // 길 밖은 피하고 산길로
      if (grid.path[nIdx]) cost *= 0.82;
      const tentative = gScore[cur] + cost;
      if (tentative < gScore[nIdx]) {
        gScore[nIdx] = tentative;
        cameFrom[nIdx] = cur;
        heapPush(nIdx, tentative + heuristic(nx, nz));
      }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let cur = goalIdx; cur !== -1; cur = cameFrom[cur]) cells.push(cur);
  cells.reverse();
  const waypoints = [];
  for (let i = 1; i < cells.length; i++) {
    const idx = cells[i], prev = cells[i - 1];
    const cx = idx % width, cz = Math.floor(idx / width);
    const px = prev % width, pz = Math.floor(prev / width);
    const isLast = i === cells.length - 1;
    const jump = !!grid.jumpable[idx];
    let dirChanged = isLast;
    if (!isLast) {
      const next = cells[i + 1];
      dirChanged = (next % width) - cx !== cx - px ||
        Math.floor(next / width) - cz !== cz - pz;
    }
    if (dirChanged || jump || grid.jumpable[prev])
      waypoints.push({ x: grid.originX + cx * grid.cellSize,
        z: grid.originZ + cz * grid.cellSize, y: grid.groundY[idx], jump });
  }
  if (!waypoints.length)
    waypoints.push({ x: goal.x, z: goal.z, y: grid.groundY[goalIdx], jump: false });
  else if (g.cx === g0.cx && g.cz === g0.cz) {
    const last = waypoints[waypoints.length - 1];
    last.x = goal.x; last.z = goal.z;
  }
  return waypoints;
}
// NPC를 목표 지점까지 이동: 직선이 뚫렸으면 직행, 막혔으면 A* 경로를 따라간다.
// jump 웨이포인트에서는 경공으로 뛰어넘는 연출(jumpT)을 한다.
export function moveNpcToward(n, tx, tz, speed, dt, opts = {}) {
  const dx = tx - n.pos.x, dz = tz - n.pos.z;
  const dist = Math.hypot(dx, dz);
  const prevX = n.pos.x, prevZ = n.pos.z; // 물 진입 차단용 직전 자리 (거점 NPC 접지 전수조사)
  if (n.jumpT > 0) n.jumpT = Math.max(0, n.jumpT - dt);
  // 도착은 점이 아니라 영역으로 본다. 반경은 한 틱 이동량에 맞춰 커져
  // 원거리 몰아 움직이기(한 번에 최대 0.78m)에서도 지나쳐 되돌아오지 않는다.
  const arriveRadius = npcArrivalRadius(speed, dt, opts);
  if (dist <= arriveRadius) { n.path = null; n._stuckT = 0; return dist; }
  // 닿을 수 없는 가까운 목표(충돌체 안 배회 지점 등)는 한동안 포기해
  // 벽에 붙어 앞뒤로 비비는 진동을 막는다. 전투 이동은 포기하지 않는다.
  if (!opts.combat && n._blockedTarget && S.tick < n._blockedTarget.untilTick &&
      Math.hypot(tx - n._blockedTarget.x, tz - n._blockedTarget.z) < 0.5 &&
      dist < NPC_BLOCKED_TARGET_GIVE_UP_M) return dist;
  let mx = dx, mz = dz, onFinalLeg = true;
  // 플레이어에게서 먼 NPC(보이지도 않음)는 A* 없이 직선으로만 움직인다.
  // 벽에 걸려도 가까워지면 A*가 다시 풀어 준다. 추격/비무 중이면 제외.
  const farFromPlayer = Math.hypot(n.pos.x - S.player.pos.x, n.pos.z - S.player.pos.z) >
      (opts.abstractBeyond ?? 60) &&
    !(n.hostileT > 0) && !(S.duel && S.duel.npc === n);
  if (farFromPlayer) {
    n.path = null;
  } else if ((n._forcePathT || 0) > 0 ||
      !navLineClear(n.pos.x, n.pos.z, tx, tz, n.pos.y)) {
    if ((n._forcePathT || 0) > 0) n._forcePathT = Math.max(0, n._forcePathT - dt);
    const targetMoved = !n.path || Math.hypot(tx - n.pathTx, tz - n.pathTz) > 2.5;
    n.repathT = (n.repathT || 0) - dt;
    if (targetMoved || n.repathT <= 0) {
      n.path = findPathAStar(getNavGrid(), n.pos, { x: tx, z: tz });
      n.pathI = 0; n.pathTx = tx; n.pathTz = tz; n.repathT = dist > 30 ? 2.5 : 1.2;
    }
    if (n.path && n.path.length) {
      while (n.pathI < n.path.length - 1 &&
             Math.hypot(n.path[n.pathI].x - n.pos.x, n.path[n.pathI].z - n.pos.z) < 0.55)
        n.pathI++;
      const wp = n.path[Math.min(n.pathI, n.path.length - 1)];
      onFinalLeg = n.pathI >= n.path.length - 1;
      mx = wp.x - n.pos.x; mz = wp.z - n.pos.z;
      if (wp.jump && Math.hypot(mx, mz) < 1.4 && !(n.jumpT > 0)) n.jumpT = 0.45;
    }
  } else {
    n.path = null;
  }
  const len = Math.hypot(mx, mz);
  if (len > 0.05) {
    // NPC도 경사·거친 노면 영향을 받는다 (급경사는 오르지 못하고 산길로 돌아간다).
    const t = terrainAt(n.pos.x, n.pos.z, n.pos.y);
    const uphill = (t.gx * mx + t.gz * mz) / len;
    const spd = speed * slopeSpeedFactor(uphill, t.rough);
    // 마지막 구간에서는 목표 근처에서 감속하고, 걸음은 남은 거리로 잘라
    // 웨이포인트·목표를 지나쳐 방향이 뒤집히지 않게 한다.
    const factor = onFinalLeg ? npcApproachFactor(dist, spd, dt, opts) : 1;
    const stepLen = npcStepLength(len, spd, dt, { ...opts, factor });
    const beforeX = n.pos.x, beforeZ = n.pos.z;
    const adj = adjustMoveForSlope(n.pos, mx / len * stepLen, mz / len * stepLen,
      n.jumpT > 0);
    n.pos.x += adj.dx; n.pos.z += adj.dz;
    // NPC 벽 여유 반경 0.68m (문틈에서는 0.42m) — 치맛자락·검·갓이 벽면을 넘지 않는다
    resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), n.pos.y + (n.jumpT > 0 ? 1.2 : 0));
    const moved = Math.hypot(n.pos.x - beforeX, n.pos.z - beforeZ);
    // 실제로 움직였을 때만 몸을 돌린다. 벽에 막혀 제자리인 틱에 방향만
    // 뒤집히면 앞뒤로 움찔하는 것처럼 보인다.
    if (moved > 0.01) n.mesh.group.rotation.y = Math.atan2(mx, mz);
    // 막힘 감지: 의도한 걸음만큼 못 움직이면 재탐색하고, 가까운 목표는
    // 한동안 포기한다 (충돌체 안 배회 지점 등 닿을 수 없는 점).
    n._stuckT = npcStuckSeconds(n._stuckT || 0, moved, stepLen, dt);
    if (n._stuckT >= NPC_STUCK_LIMIT_SEC) {
      n._stuckT = 0;
      n.path = null; n.repathT = 0;
      if (!opts.combat && dist < NPC_BLOCKED_TARGET_GIVE_UP_M)
        n._blockedTarget = { x: tx, z: tz, untilTick: S.tick + 150 }; // 5초
      else n._forcePathT = 2; // 직선이 뚫렸다고 봐도 A*로 돌아가 본다
    }
  }
  const gy = groundHeight(n.pos.x, n.pos.z, n.pos.y + 0.55);
  // NPC는 헤엄치지 않는다: 옮긴 자리에서 발이 물에 잠기면(운하·강·연못) 직전 자리로 되돌리고
  // 이 목표는 한동안 포기한다. 기존에는 A* 반경 밖(먼 NPC)·직선 이동에서 운하를 그대로
  // 걸어 건넜다 (2027-01-02 전 29거점 NPC 접지 전수조사).
  if (!(n.jumpT > 0) && npcInWater(n.pos.x, n.pos.z, gy)) {
    n.pos.x = prevX; n.pos.z = prevZ; n.pos.y = groundHeight(prevX, prevZ, n.pos.y + 0.55);
    n.path = null;
    if (!opts.combat) n._blockedTarget = { x: tx, z: tz, untilTick: S.tick + 150 }; // 5초
    return dist;
  }
  const jumpOffset = n.jumpT > 0 ? Math.sin((0.45 - n.jumpT) / 0.45 * Math.PI) * 1.25 : 0;
  n.pos.y = gy + jumpOffset;
  return dist;
}

