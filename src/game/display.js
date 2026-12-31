// display.js — 표시 설정 보관 (인근 거점 안내 온오프)
// 규칙(기본값·정리·표시 판정)은 코어 src/core/display.ts 미러다.
// 소리 설정(audio.js)과 같은 방식: 상태는 여기 모듈이 들고, 세이브
// (save.js)가 audio와 나란히 display로 저장·복원한다. 토글 UI는
// ☰ 상세 패널 버튼(ui.js), 실제 마커 표시는 ui.js updateCompass가 맡는다.
// 2026-12-31 사용자 지시(#4925): 거점 밖 자동 인근 거점 안내는 기본 꺼짐.

// ---------- 코어 미러 (src/core/display.ts와 같은 규칙) ----------
export const DISPLAY_SETTINGS_REV = 2;
export const defaultDisplaySettings = () => ({ nearbyHubGuide: false, rev: DISPLAY_SETTINGS_REV });
export function sanitizeDisplaySettings(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultDisplaySettings();
  // 개정 2 이전 세이브의 true는 예전 기본값이 자동 저장된 것 → 새 기본값(꺼짐)으로 이행.
  // 개정 2 세이브에서 사용자가 직접 고른 값만 따른다(true만 켜짐).
  if (raw.rev !== DISPLAY_SETTINGS_REV) return defaultDisplaySettings();
  return { nearbyHubGuide: raw.nearbyHubGuide === true, rev: DISPLAY_SETTINGS_REV };
}
export function nearbyHubGuideVisible(inWilderness, settings) {
  return inWilderness && sanitizeDisplaySettings(settings).nearbyHubGuide;
}

// ---------- 현재 설정 상태 ----------
let settings = defaultDisplaySettings();
export const getDisplaySettings = () => ({ ...settings });
export function setDisplaySettings(raw) {
  settings = sanitizeDisplaySettings(raw);
  return getDisplaySettings();
}
/** 인근 거점 안내 켜기/끄기. 바꾼 뒤의 켜짐 여부를 돌려준다. */
export function setNearbyHubGuide(on) {
  settings = { nearbyHubGuide: on === true, rev: DISPLAY_SETTINGS_REV };
  return settings.nearbyHubGuide;
}
export const toggleNearbyHubGuide = () =>
  setNearbyHubGuide(!settings.nearbyHubGuide);
