// time-scale.js — 배속 값 파싱·시간 전진 방어 (순수 헬퍼, 노드 테스트 대상)
// 2027-01-02 사용자 보고: 위치 표시를 켜면 화면이 까매지고 평판이 NaN.
// 원인: 위치 표시·저장 등 표시 설정 버튼이 배속 버튼과 같은 .speedBtn 클래스를
// 써서, data-scale 없는 버튼 클릭이 S.timeScale = Number(undefined) = NaN 으로
// 만들었다. gameMin이 NaN이 되면 밤으로 그려지고(검은 화면), 포만 비교가
// 거짓이 돼 최대 체력이 120→100으로 보이고, 평판 감쇠가 NaN이 됐다.
// 규칙: 배속은 유한한 양수만 받는다. 그 외 입력은 현재 값을 유지한다.
export const DEFAULT_TIME_SCALE = 6;
export function parseTimeScale(raw, fallback = DEFAULT_TIME_SCALE) {
  const v = Number(raw);
  if (Number.isFinite(v) && v > 0) return v;
  const f = Number(fallback);
  return Number.isFinite(f) && f > 0 ? f : DEFAULT_TIME_SCALE;
}
/** 시간 전진량 방어: 유한하지 않으면 0 (NaN이 gameMin·평판을 오염시키지 않게). */
export function safeElapsedGameMin(dt, timeScale) {
  const v = dt * parseTimeScale(timeScale) / 60;
  return Number.isFinite(v) ? v : 0;
}
export function safeAdvanceAmount(gameMin) {
  return Number.isFinite(gameMin) ? gameMin : 0;
}
