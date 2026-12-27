// 격자 기반 A* 길찾기 (2026-12-27 사용자 제안).
// "지도를 0=다닐 수 있는 공간, 1=벽 격자로 만들면 A*로 벽을 돌아 쫓아올 수 있지 않겠나"
// 충돌체(AABB)·플랫폼·경사로에서 내비게이션 격자를 만들고, 추격 NPC가 경로를 따라간다.
// 확장: 점프/경공으로 뛰어넘을 수 있는 낮은 장애물은 jump 웨이포인트로,
// 테라스 높이 차이는 오를 수 있는 높이(maxStepUp) 안에서만, 낙하는 maxDrop 안에서만.
// 렌더링 라이브러리 import 금지 (docs/conventions.md). 프로토타입 index.html이 미러링한다.

export interface NavCollider { minX: number; maxX: number; minZ: number; maxZ: number; top: number }
export interface NavPlatform { minX: number; maxX: number; minZ: number; maxZ: number; top: number }
export interface NavRamp {
  minX: number; maxX: number; minZ: number; maxZ: number;
  axis: "x" | "z"; h0: number; h1: number;
  kind?: string; // "path"(산길) | "rough"(거친 비탈) | "slope"(완충 비탈)
}
export interface NavBounds { minX: number; maxX: number; minZ: number; maxZ: number }

export interface NavGrid {
  cellSize: number;
  originX: number; // 격자 (0,0) 셀 중심의 월드 좌표
  originZ: number;
  width: number;   // 셀 개수 (x)
  height: number;  // 셀 개수 (z)
  blocked: Uint8Array;  // 1 = 벽 (통과 불가)
  jumpable: Uint8Array; // 1 = 낮은 장애물 (점프/경공으로 뛰어넘기 가능, 추가 비용)
  groundY: Float32Array; // 셀 지면 높이 (플랫폼/경사로 반영)
  rough?: Uint8Array;    // 1 = 길 밖 거친 노면 (바위·수풀, 비용 큼)
  path?: Uint8Array;     // 1 = 산길 (비용 작음)
}

export interface PathWaypoint { x: number; z: number; y: number; jump: boolean }

export interface NavOptions {
  cellSize?: number;
  agentRadius?: number;  // 충돌체를 이만큼 부풀려 격자화 (몸 반경)
  jumpHeight?: number;   // 이 높이 이하 장애물은 뛰어넘을 수 있다 (기본 1.3m: 담장 1.1m)
  stepHeight?: number;   // 이 높이 이하 장애물은 그냥 올라선다 (기본 0.55m)
}

export interface PathOptions {
  allowJump?: boolean;   // jumpable 셀 통과 허용 (기본 true)
  maxStepUp?: number;    // 한 셀 이동에서 오를 수 있는 높이 차 (기본 0.65m: 계단/경사로)
  maxDrop?: number;      // 한 셀 이동에서 떨어져도 되는 높이 차 (기본 5m: 절벽 자살 방지)
  jumpCost?: number;     // jumpable 셀 진입 추가 비용 (기본 2.5)
}

export const NAV_CELL_SIZE = 1;       // 1m 격자 (거점 60m → 60x60)
export const NAV_AGENT_RADIUS = 0.42; // 플레이어/NPC 충돌 반경과 동일
export const NAV_JUMP_HEIGHT = 1.3;   // 담장(1.1m)은 경공으로, 성벽(4.5m)은 불가
export const NAV_STEP_HEIGHT = 0.55;  // groundHeight의 발판 허용치와 동일
export const NAV_MAX_STEP_UP = 0.7;  // 1m 셀 기준 경사도 0.70 (35°) = 걸어 오를 수 있는 상한 (terrain.ts)
export const NAV_MAX_DROP = 5;
export const NAV_MAX_DROP_GRADE = 0.9; // 내리막도 급하면(절벽) 내려가지 않는다

/** 셀 중심 월드 좌표. */
export function navCellCenter(grid: NavGrid, cx: number, cz: number): { x: number; z: number } {
  return { x: grid.originX + cx * grid.cellSize, z: grid.originZ + cz * grid.cellSize };
}
/** 월드 좌표 → 셀 인덱스 (격자 밖이면 클램프). */
export function navCellOf(grid: NavGrid, x: number, z: number): { cx: number; cz: number } {
  const cx = Math.round((x - grid.originX) / grid.cellSize);
  const cz = Math.round((z - grid.originZ) / grid.cellSize);
  return {
    cx: Math.max(0, Math.min(grid.width - 1, cx)),
    cz: Math.max(0, Math.min(grid.height - 1, cz)),
  };
}

function groundYAt(platforms: NavPlatform[], ramps: NavRamp[], colliders: NavCollider[],
    x: number, z: number): number {
  let g = 0;
  for (const p of platforms) {
    if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
    // 지붕 윗면 같은 플랫폼은 지면으로 치지 않는다 (NPC가 지붕으로 길 찾지 않게).
    // 단, 탁자·담장처럼 낮은 발판, 넓은 테라스, 그리고 같은 높이의 측면 충돌체가
    // 있는 솔리드 구조물(테라스·성벽)은 지면이다.
    const area = (p.maxX - p.minX) * (p.maxZ - p.minZ);
    const solid = colliders.some((c) => Math.abs(c.top - p.top) < 0.01 &&
      x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ);
    if (p.top <= 1.2 || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const t = r.axis === "z" ? (z - r.minZ) / (r.maxZ - r.minZ)
                             : (x - r.minX) / (r.maxX - r.minX);
    g = Math.max(g, r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t)));
  }
  return g;
}

/**
 * 충돌체·플랫폼·경사로에서 내비게이션 격자를 만든다.
 * 셀 판정: 셀 중심이 (몸 반경만큼 부풀린) 충돌체 안에 있고,
 * 충돌체 윗면이 지면+stepHeight보다 높으면 막힌 셀.
 * 윗면이 지면+jumpHeight 이하면 jumpable(뛰어넘기 가능)로 표시한다.
 * 테라스 측면 충돌체(top=테라스 높이)는 테라스 위 셀에서는 지면과 같아 통과 가능하고,
 * 아래쪽 셀에서는 벽이 된다 — 높이 차 규칙(maxStepUp)이 절벽 등반을 막는다.
 */
export function buildNavGrid(
  colliders: NavCollider[], platforms: NavPlatform[], ramps: NavRamp[],
  bounds: NavBounds, opts: NavOptions = {},
): NavGrid {
  const cellSize = opts.cellSize ?? NAV_CELL_SIZE;
  const radius = opts.agentRadius ?? NAV_AGENT_RADIUS;
  const jumpHeight = opts.jumpHeight ?? NAV_JUMP_HEIGHT;
  const stepHeight = opts.stepHeight ?? NAV_STEP_HEIGHT;
  const width = Math.max(1, Math.floor((bounds.maxX - bounds.minX) / cellSize) + 1);
  const height = Math.max(1, Math.floor((bounds.maxZ - bounds.minZ) / cellSize) + 1);
  const grid: NavGrid = {
    cellSize,
    originX: bounds.minX, originZ: bounds.minZ,
    width, height,
    blocked: new Uint8Array(width * height),
    jumpable: new Uint8Array(width * height),
    groundY: new Float32Array(width * height),
    rough: new Uint8Array(width * height),
    path: new Uint8Array(width * height),
  };
  for (let cz = 0; cz < height; cz++) {
    for (let cx = 0; cx < width; cx++) {
      const { x, z } = navCellCenter(grid, cx, cz);
      const idx = cz * width + cx;
      const gy = groundYAt(platforms, ramps, colliders, x, z);
      grid.groundY[idx] = gy;
      for (const r of ramps) {
        if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
        if (r.kind === "rough") grid.rough![idx] = 1;
        if ((r.kind ?? "path") === "path") { grid.path![idx] = 1; grid.rough![idx] = 0; }
      }
      let blocked = false, jumpable = false;
      for (const c of colliders) {
        if (x < c.minX - radius || x > c.maxX + radius ||
            z < c.minZ - radius || z > c.maxZ + radius) continue;
        const rise = c.top - gy;
        if (rise <= stepHeight) continue;          // 올라설 수 있는 발판
        if (rise <= jumpHeight) { jumpable = true; continue; }
        blocked = true; break;                      // 벽
      }
      grid.blocked[idx] = blocked ? 1 : 0;
      grid.jumpable[idx] = !blocked && jumpable ? 1 : 0;
    }
  }
  return grid;
}

/** 문자열 격자에서 NavGrid 생성 (테스트/설계 검증용). '#'=벽, 'j'=뛰어넘기, '.'=빈 공간. */
export function navGridFromStrings(rows: string[], cellSize = 1): NavGrid {
  const height = rows.length, width = Math.max(...rows.map((r) => r.length));
  const grid: NavGrid = {
    cellSize, originX: 0, originZ: 0, width, height,
    blocked: new Uint8Array(width * height),
    jumpable: new Uint8Array(width * height),
    groundY: new Float32Array(width * height),
    rough: new Uint8Array(width * height),
    path: new Uint8Array(width * height),
  };
  rows.forEach((row, cz) => {
    [...row].forEach((ch, cx) => {
      const idx = cz * width + cx;
      if (ch === "#" || ch === "1") grid.blocked[idx] = 1;
      else if (ch === "j") grid.jumpable[idx] = 1;
    });
  });
  return grid;
}

const DIRS: [number, number, number][] = [ // dx, dz, 비용 배수 (8방향)
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

/**
 * A* 길찾기. 시작/목표는 월드 좌표. 경로가 없으면 null.
 * 반환 웨이포인트는 셀 중심들을 직선 구간으로 단순화한 것(끝점은 목표 좌표).
 * jump=true 웨이포인트는 그 지점에서 점프/경공으로 뛰어넘어야 한다.
 * 시작 셀이 막혀 있으면(벽에 끼인 경우) 가장 가까운 빈 셀에서 시작한다.
 * 목표 셀이 막혀 있으면 목표에 가장 가까운 도달 가능 셀까지 간다(벽 뒤 플레이어 추격).
 */
export function findPath(
  grid: NavGrid, start: { x: number; z: number }, goal: { x: number; z: number },
  opts: PathOptions = {},
): PathWaypoint[] | null {
  const allowJump = opts.allowJump ?? true;
  const maxStepUp = opts.maxStepUp ?? NAV_MAX_STEP_UP;
  const maxDrop = opts.maxDrop ?? NAV_MAX_DROP;
  const jumpCost = opts.jumpCost ?? 2.5;
  const { width, height } = grid;
  const passable = (cx: number, cz: number) => {
    if (cx < 0 || cz < 0 || cx >= width || cz >= height) return false;
    const idx = cz * width + cx;
    if (grid.blocked[idx]) return false;
    if (grid.jumpable[idx] && !allowJump) return false;
    return true;
  };
  const nearestPassable = (cx: number, cz: number) => {
    if (passable(cx, cz)) return { cx, cz };
    for (let r = 1; r <= Math.max(width, height); r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (passable(cx + dx, cz + dz)) return { cx: cx + dx, cz: cz + dz };
        }
    return null;
  };
  const s0 = navCellOf(grid, start.x, start.z);
  const g0 = navCellOf(grid, goal.x, goal.z);
  const s = nearestPassable(s0.cx, s0.cz);
  const g = nearestPassable(g0.cx, g0.cz);
  if (!s || !g) return null;
  const startIdx = s.cz * width + s.cx, goalIdx = g.cz * width + g.cx;
  if (startIdx === goalIdx)
    return [{ x: goal.x, z: goal.z, y: grid.groundY[goalIdx], jump: false }];

  const size = width * height;
  const gScore = new Float64Array(size).fill(Infinity);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  // 이진 힙 (fScore 기준)
  const heapIdx: number[] = [], heapF: number[] = [];
  const heapPush = (idx: number, f: number) => {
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
  const heapPop = (): number => {
    const top = heapIdx[0];
    const lastIdx = heapIdx.pop()!, lastF = heapF.pop()!;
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
  const heuristic = (cx: number, cz: number) => {
    const dx = Math.abs(cx - g.cx), dz = Math.abs(cz - g.cz);
    return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * grid.cellSize;
  };
  gScore[startIdx] = 0;
  heapPush(startIdx, heuristic(s.cx, s.cz));
  let found = false;
  while (heapIdx.length) {
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goalIdx) { found = true; break; }
    const cx = cur % width, cz = Math.floor(cur / width);
    const curY = grid.groundY[cur];
    for (const [dx, dz, mult] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (!passable(nx, nz)) continue;
      // 대각선 이동 시 모서리 끼임 방지: 양옆 직교 셀 중 하나라도 막히면 금지
      if (dx !== 0 && dz !== 0 && (!passable(cx + dx, cz) || !passable(cx, cz + dz))) continue;
      const nIdx = nz * width + nx;
      if (closed[nIdx]) continue;
      const dy = grid.groundY[nIdx] - curY;
      const run = mult * grid.cellSize;
      // 경사 판정: 급경사(35° 초과)는 오르지 못하고, 절벽 내리막도 내려가지 않는다.
      if (dy / run > maxStepUp || dy < -maxDrop || -dy / run > NAV_MAX_DROP_GRADE) continue;
      let cost = run;
      if (grid.jumpable[nIdx]) cost += jumpCost;
      if (dy > 0.05) cost += dy * 0.6; // 오르막은 조금 비싸다 (경사로 선호)
      if (grid.rough?.[nIdx]) cost += 2.2; // 길 밖 바위·수풀은 피한다 (산길 선호)
      if (grid.path?.[nIdx]) cost *= 0.82;
      const tentative = gScore[cur] + cost;
      if (tentative < gScore[nIdx]) {
        gScore[nIdx] = tentative;
        cameFrom[nIdx] = cur;
        heapPush(nIdx, tentative + heuristic(nx, nz));
      }
    }
  }
  if (!found) return null;
  // 경로 복원 (셀 단위)
  const cells: number[] = [];
  for (let cur = goalIdx; cur !== -1; cur = cameFrom[cur]) cells.push(cur);
  cells.reverse();
  // 직선 구간 단순화: 방향이 바뀌는 셀과 jump 셀만 웨이포인트로 남긴다
  const waypoints: PathWaypoint[] = [];
  for (let i = 1; i < cells.length; i++) {
    const idx = cells[i], prev = cells[i - 1];
    const cx = idx % width, cz = Math.floor(idx / width);
    const px = prev % width, pz = Math.floor(prev / width);
    const isLast = i === cells.length - 1;
    const jump = !!grid.jumpable[idx];
    let dirChanged = isLast;
    if (!isLast) {
      const next = cells[i + 1];
      const ndx = (next % width) - cx, ndz = Math.floor(next / width) - cz;
      dirChanged = ndx !== cx - px || ndz !== cz - pz;
    }
    if (dirChanged || jump || grid.jumpable[prev]) {
      const c = navCellCenter(grid, cx, cz);
      waypoints.push({ x: c.x, z: c.z, y: grid.groundY[idx], jump });
    }
  }
  if (!waypoints.length)
    waypoints.push({ x: goal.x, z: goal.z, y: grid.groundY[goalIdx], jump: false });
  else if (g.cx === g0.cx && g.cz === g0.cz) {
    // 목표 셀이 원래 목표면 마지막 웨이포인트를 정확한 목표 좌표로
    const last = waypoints[waypoints.length - 1];
    last.x = goal.x; last.z = goal.z;
  }
  return waypoints;
}

/** 직선 구간이 벽에 막히지 않았는지 (샘플링). 막히지 않았으면 A* 없이 직행. */
export function lineClear(
  colliders: NavCollider[], x0: number, z0: number, x1: number, z1: number,
  feetY: number, radius = NAV_AGENT_RADIUS,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(dist / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    for (const c of colliders) {
      if (feetY >= c.top - NAV_STEP_HEIGHT) continue; // 올라선 높이보다 낮으면 통과
      if (x > c.minX - radius && x < c.maxX + radius &&
          z > c.minZ - radius && z < c.maxZ + radius) return false;
    }
  }
  return true;
}
