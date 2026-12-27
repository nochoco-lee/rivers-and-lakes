// display.js — 표시 설정 보관 (인근 거점 안내 온오프)
// 규칙(기본값·정리·표시 판정)은 코어 src/core/display.ts 미러다.
// 소리 설정(audio.js)과 같은 방식: 상태는 여기 모듈이 들고, 세이브
// (save.js)가 audio와 나란히 display로 저장·복원한다. 토글 UI는
// ☰ 상세 패널 버튼(ui.js), 실제 마커 표시는 ui.js updateCompass가 맡는다.

// ---------- 코어 미러 (src/core/display.ts와 같은 규칙) ----------
export const defaultDisplaySettings = () => ({ nearbyHubGuide: true });
export function sanitizeDisplaySettings(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultDisplaySettings();
  // 명시적으로 끈 경우(false)만 끈다. 그 외(없음·깨진 값)는 켜짐 유지.
  return { nearbyHubGuide: raw.nearbyHubGuide !== false };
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
  settings = sanitizeDisplaySettings({ ...settings, nearbyHubGuide: on === true });
  return settings.nearbyHubGuide;
}
export const toggleNearbyHubGuide = () =>
  setNearbyHubGuide(!settings.nearbyHubGuide);
