// 산 지형 경사 규칙 (2026-12-27 사용자 피드백).
// "계단 외에는 떨어져 죽는 것도 이상하고, 길 외에는 울퉁불퉁해서 가기 어렵게.
//  비탈길 만들 수 있지? 어느 이상 각도는 못 가게 하면 될 것 같은데."
//
// 경사도(grade) = 높이차 / 수평거리 = tan(각도).
// - 산길(path): grade ≤ 0.38 (약 21°) 완만하게 걸어 오르내린다.
// - 거친 비탈(rough): grade ≤ 0.70 (약 35°) 오를 수는 있지만 바위·수풀로 느리다.
// - 급비탈(slide): grade > 0.70 서 있지 못하고 아래로 미끄러진다. 경공으로만 오른다.
// - 절벽(cliff): grade > 1.40 (약 54°) 사실상 수직. 떨어지면 큰 피해.
// 렌더링 라이브러리 import 금지 (docs/conventions.md). 게임 physics.js가 미러링한다.

export const PATH_MAX_GRADE = 0.38;   // 산길 설계 상한 (21°)
export const MAX_WALK_GRADE = 0.7;    // 걸어 오를 수 있는 상한 (35°)
export const CLIFF_MIN_GRADE = 1.4;   // 절벽으로 치는 하한 (54°)
export const ROUGH_SPEED_FACTOR = 0.45; // 길 밖 바위·수풀 이동 배율
export const SLIDE_SPEED = 4.2;       // 급비탈 미끄러짐 속도 (m/s, 경사 비례 가산)

export type SlopeClass = "flat" | "path" | "rough" | "slide" | "cliff";

export function gradeOf(rise: number, run: number): number {
  if (run <= 1e-6) return rise > 0 ? Infinity : 0;
  return Math.abs(rise) / run;
}
export function gradeAngleDeg(grade: number): number {
  return Math.atan(grade) * 180 / Math.PI;
}
export function classifyGrade(grade: number): SlopeClass {
  if (grade <= 0.08) return "flat";
  if (grade <= PATH_MAX_GRADE) return "path";
  if (grade <= MAX_WALK_GRADE) return "rough";
  if (grade <= CLIFF_MIN_GRADE) return "slide";
  return "cliff";
}
/** 걸어서 오를 수 있는 경사인가. 경공(공중 이동)이면 급비탈·절벽도 넘을 수 있다. */
export function canClimbGrade(grade: number, lightness = false): boolean {
  return lightness || grade <= MAX_WALK_GRADE;
}
/** 서 있으면 미끄러지는 경사인가. */
export function isSlideGrade(grade: number): boolean {
  return grade > MAX_WALK_GRADE && grade <= CLIFF_MIN_GRADE;
}
/**
 * 경사·노면이 이동 속도에 주는 배율.
 * uphillGrade: 이동 방향 성분의 경사도 (오르막 양수, 내리막 음수).
 * 오르막은 느려지고, 완만한 내리막은 조금 빨라지며, 거친 노면은 크게 느려진다.
 */
export function slopeSpeedFactor(uphillGrade: number, rough = false): number {
  let f = 1;
  if (uphillGrade > 0) f = 1 / (1 + uphillGrade * 1.35);
  else if (uphillGrade < -0.08) f = Math.min(1.18, 1 - uphillGrade * 0.35);
  if (rough) f *= ROUGH_SPEED_FACTOR;
  return f;
}
/**
 * 이동 벡터에서 급경사 오르막 성분을 제거한다 (등고선 방향 미끄러짐).
 * gradient: 지면 높이 기울기 벡터 (높아지는 방향, 크기가 grade).
 * 경공 중이면 그대로 통과한다.
 */
export function adjustMoveForSlope(
  dx: number, dz: number, gradX: number, gradZ: number, lightness = false,
): { dx: number; dz: number; blocked: boolean } {
  const grade = Math.hypot(gradX, gradZ);
  const len = Math.hypot(dx, dz);
  if (lightness || len <= 1e-9 || grade <= MAX_WALK_GRADE)
    return { dx, dz, blocked: false };
  // 이동 방향의 오르막 성분만 제거하고 등고선 방향은 남긴다.
  const ux = gradX / grade, uz = gradZ / grade; // 오르막 단위벡터
  const uphill = dx * ux + dz * uz;
  if (uphill <= 0) return { dx, dz, blocked: false }; // 내리막/등고선은 허용
  return { dx: dx - uphill * ux, dz: dz - uphill * uz, blocked: true };
}
/** 급비탈에서 미끄러지는 속도 벡터 (내리막 방향). 서 있을 수 있는 경사면 0. */
export function slideVelocity(gradX: number, gradZ: number): { vx: number; vz: number } {
  const grade = Math.hypot(gradX, gradZ);
  if (!isSlideGrade(grade)) return { vx: 0, vz: 0 };
  const speed = SLIDE_SPEED * Math.min(1.8, (grade - MAX_WALK_GRADE) / 0.35 + 0.55);
  return { vx: -gradX / grade * speed, vz: -gradZ / grade * speed };
}
/**
 * 낙하 피해 판정. 비탈에 착지하면 미끄러지며 충격이 줄어든다.
 * - 평지/산길 착지: 기존 규칙 (5m 초과부터 (drop-5)*10, 11m 이상 행동불능)
 * - 비탈(slide/rough 경사) 착지: 유효 낙하 높이 35%로 경감, 행동불능 문턱도 그 기준
 * - 절벽 아래 평지 착지: 경감 없음 (절벽은 명확히 위험하다)
 */
export function fallOutcome(
  drop: number, landingGrade: number,
): { damage: number; downed: boolean; slid: boolean; effectiveDrop: number } {
  const slid = landingGrade > 0.25 && landingGrade <= CLIFF_MIN_GRADE; // 산길 경사(0.33)도 포함
  const effectiveDrop = slid ? drop * 0.35 : drop;
  if (effectiveDrop >= 11) return { damage: 0, downed: true, slid, effectiveDrop };
  if (effectiveDrop > 5)
    return { damage: Math.round((effectiveDrop - 5) * 10), downed: false, slid, effectiveDrop };
  return { damage: 0, downed: false, slid, effectiveDrop };
}
