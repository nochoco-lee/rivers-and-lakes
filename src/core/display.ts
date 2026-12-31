// display.ts — 표시 설정 (순수 로직)
// 설계: docs/directions.md "인근 거점 안내 토글".
// 소리 설정(core/audio.ts)과 같은 방식: 기본값·정리 규칙만 코어가 갖고,
// 실제 상태 보관·DOM 표시는 게임 레이어(src/game/display.js, ui.js)가 맡는다.
// 세이브에는 audio와 나란히 display로 들어간다 (구버전 세이브에는 없음).
// 2026-12-31 사용자 지시(#4925): 거점 밖 자동 인근 거점 안내는 기본 꺼짐.
// 사람(객잔 주인·행인)에게 물어가며 가는 몰입감을 살리기 위해서다.

export interface DisplaySettings {
  /** 거점 밖(야외)에서 인근 거점 방향·거리 안내를 보여줄지. 기본 꺼짐. */
  nearbyHubGuide: boolean;
  /** 설정 개정 번호. 2 = 새 기본값(꺼짐) 이후 사용자가 직접 켜고 끈 값. */
  rev: number;
}

export const DISPLAY_SETTINGS_REV = 2;

export const defaultDisplaySettings = (): DisplaySettings =>
  ({ nearbyHubGuide: false, rev: DISPLAY_SETTINGS_REV });

/**
 * 세이브에서 읽은 설정을 안전하게 정리한다.
 * 개정 2 이전 세이브의 `nearbyHubGuide: true`는 예전 기본값이 자동 저장된 것이라
 * 사용자가 직접 켠 것으로 보지 않고 새 기본값(꺼짐)으로 이행한다.
 * 개정 2 세이브는 사용자가 직접 고른 값(true만 켜짐)을 그대로 따른다.
 */
export function sanitizeDisplaySettings(raw: unknown): DisplaySettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultDisplaySettings();
  const r = raw as { nearbyHubGuide?: unknown; rev?: unknown };
  if (r.rev !== DISPLAY_SETTINGS_REV) return defaultDisplaySettings();
  return { nearbyHubGuide: r.nearbyHubGuide === true, rev: DISPLAY_SETTINGS_REV };
}

/**
 * 인근 거점 방향·거리 안내를 지금 보여줄지.
 * 거점 밖(야외)에서만, 그리고 설정을 직접 켰을 때만 보인다(기본 꺼짐).
 * 나침반 방위 눈금·현재 방위·지역명·퀘스트 목표 점은 이 설정과 무관하게 항상 보인다.
 */
export function nearbyHubGuideVisible(
  inWilderness: boolean, settings?: unknown,
): boolean {
  return inWilderness && sanitizeDisplaySettings(settings).nearbyHubGuide;
}
