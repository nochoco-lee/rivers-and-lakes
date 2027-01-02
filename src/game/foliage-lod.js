// 3단계 나무 LOD 순수 규칙 (에셋 로더·테스트 공용)
export const NEAR_DISTANCE = 12, NEAR_HYSTERESIS = 2, FAR_DISTANCE = 30;
export const assetBaseId = (assetId) => assetId.replace(/_(near|far)$/, "");
/** tier 0=근거리 Hero, 1=중거리, 2=원거리. 임계값 ±히스테리시스 구간에서는 현재 tier 유지 */
export function foliageTierAt(distance, thresholds = [NEAR_DISTANCE, FAR_DISTANCE],
  hysteresis = NEAR_HYSTERESIS, tier = 0) {
  if (tier === 0) {
    if (distance > thresholds[1] + hysteresis) tier = 2;
    else if (distance > thresholds[0] + hysteresis) tier = 1;
  } else if (tier === 1) {
    if (distance < thresholds[0] - hysteresis) tier = 0;
    else if (distance > thresholds[1] + hysteresis) tier = 2;
  } else {
    if (distance < thresholds[0] - hysteresis) tier = 0;
    else if (distance < thresholds[1] - hysteresis) tier = 1;
  }
  return tier;
}
