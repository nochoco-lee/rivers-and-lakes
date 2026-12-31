// toast-log.js — 최근 소문·알림 로그 순수 헬퍼 (2026-12-31)
//
// 토스트로 잠깐 스쳐 지나가 버린 길 소문·사건·월척 소식을 ☰ 드로어의
// "최근 소문·알림" 섹션에서 다시 읽을 수 있게 최근 25건을 링버퍼로 기억한다.
// 직전 토스트와 같은 문구가 연속으로 오면 한 건으로 합치고(×N), 다른 문구가 끼면
// 새 항목으로 남긴다. DOM·THREE 비의존이라 노드 단위 테스트로 검증한다.
export const TOAST_LOG_LIMIT = 25;

/** 빈 링버퍼 상태를 만든다. limit 보다 오래된 항목은 밀려난다. */
export function createToastLog(limit = TOAST_LOG_LIMIT) {
  const n = Math.max(1, Math.floor(Number(limit) || TOAST_LOG_LIMIT));
  return { limit: n, entries: [] };
}

/** 게임 시각(분) → "N일차 HH:MM" (rules.js clockOf 와 같은 하루 1440분 계산). */
export function toastClockLabel(gameMin) {
  const total = Math.max(0, Math.floor(Number(gameMin) || 0));
  const day = Math.floor(total / 1440) + 1;
  const inDay = total % 1440;
  const hh = String(Math.floor(inDay / 60)).padStart(2, "0");
  const mm = String(inDay % 60).padStart(2, "0");
  return `${day}일차 ${hh}:${mm}`;
}

/**
 * 토스트 문구를 로그에 넣는다.
 * - 빈 문구는 무시한다.
 * - 직전 항목과 같은 문구면 합치고 count 를 올린다(최신 시각으로 갱신).
 * - 다르면 새 항목을 넣고 limit 를 넘는 가장 오래된 항목을 버린다.
 * @returns 추가/병합된 항목 (빈 문구면 null)
 */
export function pushToastLog(log, text, time = "") {
  const msg = String(text ?? "").trim();
  if (!msg) return null;
  const entries = log.entries;
  const last = entries[entries.length - 1];
  if (last && last.text === msg) {
    last.count = (last.count || 1) + 1;
    if (time) last.time = String(time);
    return last;
  }
  const entry = { text: msg, time: String(time || ""), count: 1 };
  entries.push(entry);
  while (entries.length > log.limit) entries.shift();
  return entry;
}

/** 최신 항목이 위로 오도록 뒤집은 복사본. */
export function toastLogNewestFirst(log) {
  return (log.entries || []).slice().reverse();
}

/** 표시용 요약: 서로 다른 문구 수(shown)와 실제로 뜬 토스트 수(total). */
export function toastLogSummary(log) {
  const entries = log.entries || [];
  const total = entries.reduce((n, e) => n + (e.count || 1), 0);
  return { shown: entries.length, total };
}

/**
 * 토스트가 실제로 잘렸는지(2줄 클램프 상자 #toastText 기준) 판정.
 * 내용 높이(scrollHeight)가 보이는 높이(clientHeight)보다 2px 넘게 크면 잘린 것.
 */
export function isToastTruncated(textEl, slack = 2) {
  if (!textEl) return false;
  return textEl.scrollHeight > textEl.clientHeight + slack;
}
