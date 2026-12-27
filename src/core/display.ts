// display.ts — 표시 설정 (순수 로직)
// 설계: docs/directions.md "인근 거점 안내 토글".
// 소리 설정(core/audio.ts)과 같은 방식: 기본값·정리 규칙만 코어가 갖고,
// 실제 상태 보관·DOM 표시는 게임 레이어(src/game/display.js, ui.js)가 맡는다.
// 세이브에는 audio와 나란히 display로 들어간다 (구버전 세이브에는 없음).

export interface DisplaySettings {
  /** 거점 밖(야외)에서 인근 거점 방향·거리 안내를 보여줄지. 기본 켜짐. */
  nearbyHubGuide: boolean;
}
export const defaultDisplaySettings = (): DisplaySettings =>
  ({ nearbyHubGuide: true });

/** 세이브에서 읽은 설정을 안전하게 정리한다. 구버전(없음)·깨진 값은 기본값(켜짐). */
export function sanitizeDisplaySettings(raw: unknown): DisplaySettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultDisplaySettings();
  const r = raw as { nearbyHubGuide?: unknown };
  // 명시적으로 끈 경우(false)만 끈다. 그 외(없음·깨진 값)는 켜짐 유지.
  return { nearbyHubGuide: r.nearbyHubGuide !== false };
}

/**
 * 인근 거점 방향·거리 안내를 지금 보여줄지.
 * 거점 밖(야외)에서만, 그리고 설정이 켜져 있을 때만 보인다.
 * 나침반 방위 눈금·현재 방위·지역명은 이 설정과 무관하게 항상 보인다.
 */
export function nearbyHubGuideVisible(
  inWilderness: boolean, settings?: unknown,
): boolean {
  return inWilderness && sanitizeDisplaySettings(settings).nearbyHubGuide;
}
