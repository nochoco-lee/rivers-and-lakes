// wall-clearance.js — NPC 벽 여유 계산 (순수 함수, THREE·S 없음 → 노드 테스트에서 직접 검증)
// 2026-12-29 사용자 지시 [#732] "이렇게 벽 뚫고나오는경우가있다 이런일 더 없는지 확인하고 재발방지해줘"
//
// 열린 건물(S.openBuildings: {x,z,w,d,rotationY,baseY})의 벽 두께는 WALL_T(0.35m, openBuilding),
// 문은 로컬 +z 면 중앙(폭 doorW = w>=9 ? 2.2 : 1.8). 닫힌 건물(S.closedHalls: {minX..maxZ})은
// 통짜 충돌체 AABB다.
//
// 규칙 (tools/fix-npc-wall-clearance.py · tests/npc-wall-clearance.test.ts 와 같은 값):
//   - 실내 NPC 스폰·배치는 벽 안쪽 면에서 INNER_SPAWN(1.25m) 이상 안쪽
//   - 실내 배회 반경은 (벽 여유 - wanderRadius) >= INNER_KEEP(1.0m)
//   - 야외 NPC·route waypoint 는 건물 외벽에서 OUTER_MARGIN(1.0m) 이상
//   - NPC 충돌 반경은 NPC_WALL_RADIUS(0.68m) — 치맛자락(0.6m)·검·갓이 벽면을 넘지 않는다.
//     문 구멍(S.doorZones) 안에서는 NPC_DOOR_RADIUS(0.42m)로 좁혀 문틈에 끼지 않게 드나든다.

export const WALL_T = 0.35;
export const INNER_SPAWN = 1.25;
export const INNER_KEEP = 1.0;
export const INNER_MARGIN = 1.0; // 런타임 배치·배회 클램프: 벽 안쪽 면에서 최소 여유
export const OUTER_MARGIN = 1.0; // 야외 배치: 건물 외벽에서 최소 여유
export const NPC_WALL_RADIUS = 0.68; // NPC 몸(치맛자락 0.6m)·검·갓이 벽면을 넘지 않는 반경
export const NPC_DOOR_RADIUS = 0.42; // 문틈 통과 반경
export const FLOOR_TOL = 2.5; // 같은 층 판정 (테라스 단 높이 차 5~6m)

export function buildingLocal(b, x, z) {
  const rot = b.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const dx = x - b.x, dz = z - b.z;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c, c, s };
}
export function buildingWorld(b, lx, lz) {
  const rot = b.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
}
/** (x,z)가 열린 건물 발자국 안이면 그 건물, 아니면 null */
export function openBuildingAt(openBuildings, x, z, y = 0) {
  for (const b of openBuildings || []) {
    if (Math.abs((b.baseY || 0) - y) > FLOOR_TOL) continue;
    const { lx, lz } = buildingLocal(b, x, z);
    if (Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2) return b;
  }
  return null;
}
/** 열린 건물 안 점의 벽 안쪽 면 여유 (모서리 최소, m) */
export function innerClearance(b, x, z) {
  const { lx, lz } = buildingLocal(b, x, z);
  return Math.min(b.w / 2 - WALL_T - Math.abs(lx), b.d / 2 - WALL_T - Math.abs(lz));
}
/** 열린 건물 안의 점을 벽 안쪽 여유 margin 상자로 클램프 (대상 건물 안이어야 한다) */
export function clampToBuildingInterior(b, x, z, margin = INNER_MARGIN) {
  const { lx, lz } = buildingLocal(b, x, z);
  const hx = Math.max(0, b.w / 2 - WALL_T - margin), hz = Math.max(0, b.d / 2 - WALL_T - margin);
  const nx = Math.max(-hx, Math.min(hx, lx)), nz = Math.max(-hz, Math.min(hz, lz));
  if (nx === lx && nz === lz) return { x, z, clamped: false };
  const w = buildingWorld(b, nx, nz);
  return { x: w.x, z: w.z, clamped: true };
}
/** 열린 건물 발자국 안이면 벽 안쪽 여유 상자로 클램프, 밖이면 null */
export function clampInsideBuilding(openBuildings, x, z, y = 0, margin = INNER_MARGIN) {
  const b = openBuildingAt(openBuildings, x, z, y);
  if (!b) return null;
  const p = clampToBuildingInterior(b, x, z, margin);
  return { x: p.x, z: p.z, building: b, clamped: p.clamped };
}
/** (x,z)에서 가장 가까운 건물 발자국까지의 부호 있는 거리 (안이면 음수: 벽까지 깊이) */
export function buildingClearance(openBuildings, closedHalls, x, z, y = 0) {
  let best = Infinity;
  for (const b of openBuildings || []) {
    if (Math.abs((b.baseY || 0) - y) > FLOOR_TOL) continue;
    const { lx, lz } = buildingLocal(b, x, z);
    const ex = Math.max(Math.abs(lx) - b.w / 2, 0), ez = Math.max(Math.abs(lz) - b.d / 2, 0);
    if (ex === 0 && ez === 0) return -Math.min(b.w / 2 - Math.abs(lx), b.d / 2 - Math.abs(lz));
    best = Math.min(best, Math.hypot(ex, ez));
  }
  for (const c of closedHalls || []) {
    const dx = Math.max(c.minX - x, 0, x - c.maxX), dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    if (dx === 0 && dz === 0) return -Math.min(x - c.minX, c.maxX - x, z - c.minZ, c.maxZ - z);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}
/**
 * 런타임 배치(일과 앵커·schedule 배치)용 안전 좌표:
 *  - 열린 건물 안이면 벽 안쪽 INNER_MARGIN 상자로 클램프 (실내 자리 유지)
 *  - 밖이면 건물 외벽 OUTER_MARGIN 이상 + 닫힌 건물 밖이 되도록 가까운 링 탐색 (결정적)
 */
export function safeNpcSpot(openBuildings, closedHalls, x, z, y = 0, opts = {}) {
  const marginIn = opts.innerMargin ?? INNER_MARGIN;
  const marginOut = opts.outerMargin ?? OUTER_MARGIN;
  const b = openBuildingAt(openBuildings, x, z, y);
  if (b) {
    const p = clampToBuildingInterior(b, x, z, marginIn);
    return { x: p.x, z: p.z, indoor: true };
  }
  if (buildingClearance(openBuildings, closedHalls, x, z, y) >= marginOut) return { x, z, indoor: false };
  for (let r = 0.25; r <= 16; r += 0.25) {
    const n = r < 6 ? 12 : 20;
    const phase = (r * 1.7) % (Math.PI * 2);
    for (let i = 0; i < n; i++) {
      const a = phase + i * Math.PI * 2 / n;
      const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      if (openBuildingAt(openBuildings, cx, cz, y)) continue;
      if (buildingClearance(openBuildings, closedHalls, cx, cz, y) >= marginOut)
        return { x: cx, z: cz, indoor: false };
    }
  }
  return { x, z, indoor: false }; // 못 찾으면 원래 자리
}
/** NPC 몸 충돌 반경: 문틈 띠(S.doorZones) 안에서는 좁게, 그 밖에는 벽 여유 0.68m */
export function npcCollideRadius(doorZones, x, z) {
  for (const d of doorZones || []) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return NPC_DOOR_RADIUS;
  }
  return NPC_WALL_RADIUS;
}
/** 열린 건물 문 구멍의 월드 AABB (openBuilding 로컬 +z 문과 같은 식) */
export function doorZoneOf(b) {
  const rot = b.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const doorW = b.w >= 9 ? 2.2 : 1.8;
  const hw = doorW / 2, z0 = b.d / 2 - WALL_T - 0.12, z1 = b.d / 2 + 0.22;
  const xs = [], zs = [];
  for (const lx of [-hw, hw]) for (const lz of [z0, z1]) {
    xs.push(b.x + lx * c + lz * s);
    zs.push(b.z - lx * s + lz * c);
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}
