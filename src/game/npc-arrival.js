// npc-arrival.js — NPC 도착 영역·접근 감속 (순수 함수, 노드 테스트 가능)
// 목표를 점이 아니라 영역으로 본다. 원거리 NPC는 틱을 몰아서 움직여
// 한 번에 0.78m까지 이동하는데 도착 반경이 그보다 작으면 목표를 지나쳐
// 앞뒤로 되돌아오는 진동이 생긴다. 반경을 한 틱 이동량에 맞춰 키우고,
// 걸음 길이를 남은 거리로 잘라 지나치지 않게 한다.
export const NPC_ARRIVE_RADIUS = 0.6;
export const NPC_COMBAT_ARRIVE_RADIUS = 0.35;
export const NPC_SLOW_RADIUS = 2.2;
export const NPC_MIN_APPROACH_FACTOR = 0.3;
const finiteOr0 = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** 도착으로 볼 영역 반경. 한 틱 이동량의 3/4보다 작아지지 않는다. */
export function npcArrivalRadius(speed, dt, opts = {}) {
  if (typeof opts.radius === "number" && opts.radius > 0) return opts.radius;
  const base = opts.combat ? NPC_COMBAT_ARRIVE_RADIUS : NPC_ARRIVE_RADIUS;
  const tickStep = Math.max(0, finiteOr0(speed)) * Math.max(0, finiteOr0(dt));
  return Math.max(base, tickStep * 0.75);
}

export function npcArrived(dist, speed, dt, opts = {}) {
  return finiteOr0(dist) <= npcArrivalRadius(speed, dt, opts);
}

/**
 * 목표 근처 감속 배율. 전투 이동은 반응성을 위해 감속하지 않는다.
 * 도착 영역 경계에서 최소 배율, 감속 반경 밖에서 1.
 */
export function npcApproachFactor(dist, speed, dt, opts = {}) {
  if (opts.combat) return 1;
  const radius = npcArrivalRadius(speed, dt, opts);
  const slow = Math.max(NPC_SLOW_RADIUS, radius * 3);
  const d = finiteOr0(dist);
  if (d >= slow) return 1;
  const k = Math.max(0, Math.min(1, (d - radius) / Math.max(0.01, slow - radius)));
  return NPC_MIN_APPROACH_FACTOR + (1 - NPC_MIN_APPROACH_FACTOR) * k;
}

/** 이번 틱 걸음 길이. 남은 거리를 넘지 않아 목표를 지나치지 않는다. */
export function npcStepLength(remaining, speed, dt, opts = {}) {
  const remain = Math.max(0, finiteOr0(remaining));
  const factor = opts.factor ?? npcApproachFactor(remain, speed, dt, opts);
  const step = Math.max(0, finiteOr0(speed)) * Math.max(0, finiteOr0(dt)) * factor;
  return Math.min(remain, step);
}

/**
 * 막힘 누적 판정. 의도한 걸음 대비 실제 이동이 1/4 미만이면 막힌 것으로
 * 시간을 쌓고, 제대로 움직이면 빠르게 푼다. 반환값이 임계(0.5초)를 넘으면
 * 호출 쪽이 재탐색하거나 가까운 목표를 포기한다.
 */
export function npcStuckSeconds(prev, moved, expected, dt) {
  const t = Math.max(0, finiteOr0(prev));
  const step = Math.max(0, finiteOr0(dt));
  if (expected > 0.02 && moved < expected * 0.25) return t + step;
  return Math.max(0, t - step * 2);
}
export const NPC_STUCK_LIMIT_SEC = 0.5;
export const NPC_BLOCKED_TARGET_GIVE_UP_M = 1.8;
