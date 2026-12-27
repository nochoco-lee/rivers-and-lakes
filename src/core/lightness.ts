// 경공 재설계 (2026-12-27 사용자 피드백).
// "지금 경공은 점프에 가까운데, 경공은 빠르게 대시하는 게 더 적절하다."
//
// - 경공 = 전방으로 미끄러지듯 빠르게 대시/질주한다 (점프가 아니다).
// - 도약은 별도 동작이다. 경공 대시 중 도약하면 더 높이·멀리 뛴다.
// - 급경사는 경공 대시로 오르고, 벽은 대시 중 벽차기로 오르며,
//   물 위는 대시 속도를 유지하는 동안 수면을 밟고 달린다.
// 렌더링 라이브러리 import 금지. 게임 rules.js/actions.js/sim.js가 미러링한다.

export const DASH_SPEED = 16;        // 대시 속도 m/s (도보 5.5, 말 14.3보다 빠른 순간 질주)
export const DASH_DURATION = 0.45;   // 대시 지속 초 (약 7.2m)
export const DASH_COST = 18;         // 경공 에너지 소모
export const DASH_COOLDOWN = 0.25;   // 연속 대시 간격 초
export const LEAP_VEL = 9.5;         // 일반 도약 수직 속도 (정점 약 2.5m)
export const DASH_LEAP_VEL = 11.5;   // 대시 중 도약 (정점 약 3.7m: 지붕 오르기)
export const WALL_KICK_VEL = 10;     // 벽차기 수직 속도
export const WALL_KICK_COST = 8;     // 벽차기 에너지 소모
export const WATER_RUN_MIN_SPEED = 9; // 이 속도 이상 대시 중이면 수면을 밟는다

export interface DashState {
  dashT: number;      // 남은 대시 시간 초
  dashDirX: number;   // 대시 방향 (정규화)
  dashDirZ: number;
  dashCooldownT: number;
}
export const newDashState = (): DashState =>
  ({ dashT: 0, dashDirX: 0, dashDirZ: 1, dashCooldownT: 0 });

/** 대시 시작 가능 판정. 에너지·쿨다운·행동불능·탑승을 본다. */
export function canDash(energy: number, dash: DashState, downed = false, mounted = false): boolean {
  return !downed && !mounted && dash.dashT <= 0 && dash.dashCooldownT <= 0 && energy >= DASH_COST;
}
/** 대시 시작: 방향을 고정하고 에너지를 소모한다. 성공하면 true. */
export function startDash(
  dash: DashState, energy: number, dirX: number, dirZ: number,
  downed = false, mounted = false,
): { ok: boolean; energy: number } {
  if (!canDash(energy, dash, downed, mounted)) return { ok: false, energy };
  const len = Math.hypot(dirX, dirZ) || 1;
  dash.dashT = DASH_DURATION;
  dash.dashDirX = dirX / len;
  dash.dashDirZ = dirZ / len;
  dash.dashCooldownT = DASH_DURATION + DASH_COOLDOWN;
  return { ok: true, energy: energy - DASH_COST };
}
/** 도약 수직 속도: 대시 중이면 더 높다. */
export function leapVelocity(dashing: boolean): number {
  return dashing ? DASH_LEAP_VEL : LEAP_VEL;
}
/** 물 위 달리기: 대시 속도를 유지하는 동안만 수면을 밟는다. */
export function canRunOnWater(dashing: boolean, speed: number): boolean {
  return dashing && speed >= WATER_RUN_MIN_SPEED;
}
