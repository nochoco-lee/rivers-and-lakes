// npc-grounding.js — NPC 발 접지 런타임 (스폰 지지면 스냅 · 물속 스폰 구제 · 배회 목표 검증)
//
// 2027-01-02 전 29거점 NPC 접지 전수조사 수정. 규칙 상수·순수 판정은 npc-grounding-rules.js.
//  · snapNpcSpawnY: 데이터 y(테라스 h·전각 baseY)가 실제 지지면(실내 마루 baseY+0.24,
//    테라스 윗면 h+0.14)과 어긋나면 그 윗면에 발을 맞춘다 — 파묻힘(-0.24m)·공중부양(+0.07m) 수정.
//  · dryNpcSpawnSpot: 물 구역 안에서 발이 수면에 잠긴 스폰(운하 위 좌표)을 가까운 마른 지면으로 옮긴다.
//  · wanderSpotOk / pickNpcWanderSpot: 배회 목표가 물·절벽 단차·충돌체 속이면 다시 뽑는다.
// 이동 중 물 진입 차단은 pathfinding.moveNpcToward 가 npcInWater 로 막는다.
import { colliders, groundHeight, spawnSurfaceHeight, waterAt } from "./physics.js";
import { BODY_HEIGHT, STEP_TOLERANCE, STEP_UP, colliderContains } from "./collision-core.js";
import {
  NPC_SUPPORT_SNAP_MAX, NPC_WANDER_STEP_MAX, NPC_WATER_DRY_MARGIN,
  npcFeetInWater, npcSnapYSample, npcWanderCandidateOk,
} from "./npc-grounding-rules.js";

export { NPC_SUPPORT_SNAP_MAX, NPC_WANDER_STEP_MAX, NPC_WATER_DRY_MARGIN };

/** (x,z)에서 발끝 feetY 근처일 때 실제로 밟게 되는 지지면 높이 (지면·플랫폼·경사로 윗면). */
export function npcSupportHeight(x, z, feetY) {
  return groundHeight(x, z, feetY + 0.55);
}

/** 발끝이 물에 잠겼는가 (물 구역 안이고 발이 수면·수면 바로 아래). */
export function npcInWater(x, z, feetY) {
  return npcFeetInWater(waterAt(x, z), feetY);
}

/** 발끝이 가구·벽·단단한 충돌체 속에 들어갔는가 (resolveColliders 와 같은 판정). */
export function npcSpotBlocked(x, z, feetY) {
  for (const c of colliders) {
    if (c.water) continue;
    if (!colliderContains(c, x, z)) continue;
    if (feetY >= c.top - STEP_TOLERANCE) continue;
    if (c.bottom != null && feetY + BODY_HEIGHT <= c.bottom) continue;
    if (c.step && c.top <= feetY + STEP_UP) continue;
    return true;
  }
  return false;
}

/**
 * 스폰 y 보정: y=0 은 지면 뜻이므로 스폰 표면(지붕 제외), 그 밖의 데이터 y 는
 * 실제 지지면이 SNAP_MAX 안에 있으면 그 윗면에 맞춘다 (실내 마루 0.24m 파묻힘 등).
 */
export function snapNpcSpawnY(x, z, y) {
  if (y === 0) return spawnSurfaceHeight(x, z);
  return npcSnapYSample(groundHeight(x, z, y + 0.55), y);
}

/** 물속에 발이 잠긴 스폰을 가까운 마른 지지면으로 옮긴다. 문제가 없으면 null. */
export function dryNpcSpawnSpot(x, z, y) {
  if (!npcInWater(x, z, y)) return null;
  for (let r = 1; r <= 22; r += 1) {
    const n = r <= 6 ? 12 : 24;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r * 0.37;
      const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
      const sup = groundHeight(nx, nz, y + 0.55);
      if (Math.abs(sup - y) > NPC_SUPPORT_SNAP_MAX) continue;
      if (npcInWater(nx, nz, sup)) continue;
      if (npcSpotBlocked(nx, nz, sup)) continue;
      return { x: nx, y: sup, z: nz };
    }
  }
  return null;
}

/** 배회 목표 후보가 설 수 있는 자리인가: 단차 0.6m 이내 · 물 아님 · 충돌체 속 아님. */
export function npcWanderSpotOk(x, z, feetY) {
  const sup = groundHeight(x, z, feetY + 0.55);
  const ok = npcWanderCandidateOk({
    support: sup, feetY, waterZone: waterAt(x, z), blocked: npcSpotBlocked(x, z, feetY),
  });
  return ok ? sup : null;
}

/** 배회 목표 뽑기: sim.js 의 사각형(±wr, ±0.75wr) 안에서 설 수 있는 곳만 고른다. */
export function pickNpcWanderSpot(center, wr, feetY, rnd = Math.random, tries = 8) {
  for (let k = 0; k < tries; k++) {
    const x = center.x + (rnd() - 0.5) * 2 * wr;
    const z = center.z + (rnd() - 0.5) * 1.5 * wr;
    if (npcWanderSpotOk(x, z, feetY) == null) continue;
    return { x, z };
  }
  return null;
}
