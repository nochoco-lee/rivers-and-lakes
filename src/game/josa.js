// josa.js — 한국어 조사 자동 선택 (받침 유무) — 토스트·안내 문구용 순수 헬퍼 (THREE·DOM 비의존, 노드 테스트 대상)
//  · 받침 있음: 이 / 을 / 은 / 과 / 으로   · 받침 없음: 가 / 를 / 는 / 와 / 로
//  · 한글 음절로 끝나지 않으면(숫자·영문·빈 문자열 등) 받침 없는 쪽을 기본값으로 고른다.
//  예) 늑대+가, 곰+이, 승냥이+가, 멧돼지+가, 호랑이+가, 백곰+이 / 늑대+를, 곰+을, 호랑이+를
const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
const JONGSEONG_COUNT = 28;
const RIEUL = 8; // 종성 'ㄹ' 인덱스 — '으로' 대신 '로'를 쓴다 ("서울로")

/** 마지막 글자에 받침이 있는가. 한글 음절로 끝나지 않으면 null(판정 불가). */
export function hasBatchim(word) {
  const s = String(word ?? "").trim();
  if (!s) return null;
  const c = s.charCodeAt(s.length - 1);
  if (c < HANGUL_FIRST || c > HANGUL_LAST) return null;
  return (c - HANGUL_FIRST) % JONGSEONG_COUNT !== 0;
}
/** 주격 조사: 받침 있으면 "이", 없으면 "가". (늑대가 · 곰이 · 승냥이가) */
export const subjectJosa = (word) => (hasBatchim(word) === true ? "이" : "가");
/** 목적격 조사: 받침 있으면 "을", 없으면 "를". (늑대를 · 곰을 · 호랑이를) */
export const objectJosa = (word) => (hasBatchim(word) === true ? "을" : "를");
/** 주제 조사: 받침 있으면 "은", 없으면 "는". */
export const topicJosa = (word) => (hasBatchim(word) === true ? "은" : "는");
/** 공동 조사: 받침 있으면 "과", 없으면 "와". */
export const comitativeJosa = (word) => (hasBatchim(word) === true ? "과" : "와");
/** 방향 조사: 받침 있고 'ㄹ' 받침이 아니면 "으로", 그 밖에는 "로". (서울로 · 집으로) */
export function directionJosa(word) {
  const s = String(word ?? "").trim();
  const batchim = hasBatchim(word) === true;
  const rieul = batchim && (s.charCodeAt(s.length - 1) - HANGUL_FIRST) % JONGSEONG_COUNT === RIEUL;
  return batchim && !rieul ? "으로" : "로";
}
