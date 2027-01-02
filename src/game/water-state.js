// water-state.js — 물속 상태 판정 한곳 (순수 함수, 노드 테스트 검증)
// 2026-12-31 사용자 설계: 지금은 수영(하반신 잠김) + 자리표시 애니메이션.
// 나중에 경공 수준에 따라 체력이 빠지거나 괜찮아지고, 경공이 높으면 물 위를 걷는다.
// 그 규칙은 이 판정 결과(mode)에 붙이면 된다 — 호출부는 mode만 본다.
//
// mode:
//   dry   물 밖
//   wade  얕은 물(연못·물가) — 발이 바닥에 닿고 느려진다
//   swim  깊은 물(운하·강·호수) — 수면에서 SWIM_SUBMERGE 만큼 가라앉아 허리 아래가 잠긴다
//   walk  답수무흔/경공 대시 — 수면을 밟는다 (기존 규칙 유지)
export const SWIM_SUBMERGE = 0.85;   // 수영 시 발이 수면 아래로 잠기는 깊이 (허리 아래 잠김)
export const SWIM_MIN_DEPTH = 0.6;   // 이보다 깊으면 수영, 얕으면 걷기(첨벙)
export const WATER_SPEED_FACTOR = 0.45; // 물속 이동 감속 (기존 wading 0.45 유지)
// 발밑 지지면(마루·기단·부두) 윗면이 수면보다 이만큼(이상) 높으면 물이 아니라 그 위에 서 있다.
// 열린 전각 마루(수면 +0.18m)가 운하 물구역 안에 들어가도 수영으로 가라앉지 않는다 (2027-01-02).
export const WATER_DRY_FLOOR_MARGIN = 0.05;

/**
 * zone: waterAt() 결과 {surfaceY, depth?} 또는 null. depth는 물 구역 등록 시 선언한 수심.
 * opts: { groundY, waterWalk, dashing, mounted, aboard, downed }
 * 반환: { mode, surfaceY, depth, feetY(목표 발 높이, dry면 null), speedFactor }
 */
export function waterStateAt(zone, opts = {}) {
  if (!zone) return { mode: "dry", surfaceY: null, depth: 0, feetY: null, speedFactor: 1 };
  const surfaceY = zone.surfaceY ?? 0.05;
  const groundY = opts.groundY ?? 0;
  // 다리 상판·부두처럼 수면보다 확실히 위에 서 있으면 물속이 아니다.
  if ((opts.feetY ?? surfaceY) > surfaceY + 0.3)
    return { mode: "dry", surfaceY, depth: 0, feetY: null, speedFactor: 1 };
  // 발밑 지지면이 수면보다 높으면(전각 마루·기단 등) 그 위를 걷는 것이지 물에 잠긴 것이 아니다.
  if (opts.groundY != null && opts.groundY > surfaceY + WATER_DRY_FLOOR_MARGIN)
    return { mode: "dry", surfaceY, depth: 0, feetY: null, speedFactor: 1 };
  const depth = zone.depth ?? Math.max(0, surfaceY - groundY);
  if (opts.waterWalk || opts.dashing)
    return { mode: "walk", surfaceY, depth, feetY: surfaceY, speedFactor: 1 };
  if (opts.mounted || opts.aboard || opts.downed)
    return { mode: "wade", surfaceY, depth, feetY: groundY, speedFactor: WATER_SPEED_FACTOR };
  if (depth >= SWIM_MIN_DEPTH)
    return { mode: "swim", surfaceY, depth, feetY: surfaceY - SWIM_SUBMERGE,
      speedFactor: WATER_SPEED_FACTOR };
  return { mode: "wade", surfaceY, depth, feetY: groundY, speedFactor: WATER_SPEED_FACTOR };
}
