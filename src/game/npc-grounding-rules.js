// npc-grounding-rules.js — NPC 발 접지 규칙의 순수 상수·판정 (THREE·S·DOM 없음 → 노드 테스트)
//
// 2027-01-02 전 29거점 1,946명 NPC 접지 전수조사(항주 고직달 제보 계기)에서 나온
// 규칙을 한곳에 모은다. 런타임 배선은 npc-grounding.js 가 맡는다.
//
//  · 데이터 y(테라스 h·전각 baseY)는 시각 메시 기준이라 실제로 밟는 지지면
//    (테라스 윗면 h+0.14, 열린 전각 실내 마루 baseY+0.24)과 0.05~0.24m 어긋난다.
//    → 스폰에서 지지면과 SNAP_MAX 안이면 지지면 윗면에 발을 맞춘다.
//  · NPC는 헤엄치지 않는다 → 물 구역 안에서 발이 수면에 잠기면 물속으로 본다.
//    스폰이 물속이면 가까운 마른 지지면으로 옮기고, 배회 목표·이동은 물과
//    STEP_MAX 넘는 단차를 밟지 않는다.

/** 스폰 스냅: 데이터 y 와 실제 지지면의 허용 차이 (m). 전수조사 최대 오차는 0.24m. */
export const NPC_SUPPORT_SNAP_MAX = 0.6;
/** 배회 목표로 허용하는 최대 단차 (m). 절벽·테라스 가장자리로 걸어가지 않는다. */
export const NPC_WANDER_STEP_MAX = 0.6;
/** 발끝이 수면보다 이만큼(이상) 아래면 물속으로 본다 (m). */
export const NPC_WATER_DRY_MARGIN = 0.02;
/** 스폰이 가구·소품 충돌체 안이면 이만큼(몸 반경 여유) 밖으로 비킨 자리를 먼저 찾는다 (m). */
export const NPC_SPOT_CLEARANCE = 0.2;
/** 충돌체 밖 빈 자리를 찾는 최대 반경 (m). */
export const NPC_SPOT_SEARCH_MAX = 4.0;

/** 물 구역 안에서 발이 수면에 잠겼는가. zone 은 waterAt(x,z) 결과 또는 null. */
export function npcFeetInWater(zone, feetY, margin = NPC_WATER_DRY_MARGIN) {
  if (!zone) return false;
  return feetY <= (zone.surfaceY ?? 0.05) + margin;
}

/** 지지면 높이(support)를 데이터 y 에 맞출지: SNAP_MAX 안의 어긋남이면 지지면을 쓴다. */
export function npcSnapYSample(support, y, maxDiff = NPC_SUPPORT_SNAP_MAX) {
  return Math.abs(support - y) <= maxDiff ? support : y;
}

/**
 * 배회 목표 후보 합격 판정: 단차(STEP_MAX 이내) · 물 아님 · 막힌 충돌체 아님.
 * blocked 는 호출부가 판정한 "발끝이 단단한 충돌체 속" 여부(불리언).
 */
export function npcWanderCandidateOk({ support, feetY, waterZone, blocked },
  { maxStep = NPC_WANDER_STEP_MAX, margin = NPC_WATER_DRY_MARGIN } = {}) {
  if (!Number.isFinite(support)) return false;
  if (Math.abs(support - feetY) > maxStep) return false;
  if (npcFeetInWater(waterZone, support, margin)) return false;
  if (blocked) return false;
  return true;
}
