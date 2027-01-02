// josa.js — 한국어 조사 자동 선택 (받침 유무) — 토스트·안내 문구용 순수 헬퍼 (THREE·DOM 비의존, 노드 테스트 대상)
//  · 받침 있음: 이 / 을 / 은 / 과 / 으로   · 받침 없음: 가 / 를 / 는 / 와 / 로
//  · 한글 음절로 끝나지 않으면(숫자·영문·빈 문자열 등) 받침 없는 쪽을 기본값으로 고른다.
//  예) 늑대+가, 곰+이, 승냥이+가, 멧돼지+가, 호랑이+가, 백곰+이 / 늑대+를, 곰+을, 호랑이+를
// (PR #105에서 들어온 원본 — 아래에 로드맵 17절 대사 치환용 조사 보정 헬퍼를 덧붙였다.)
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

// ---------- 로드맵 17절: {target}·{art}·{zone} 치환 뒤 고정 조사 보정 ----------
// data/world-reactions.json 템플릿은 "{target}가"·"{art}를"·"{zone}이"·"{trait}라"처럼
// 조사를 박아 두었다. 이름의 실제 받침에 맞춰 "강해가 / 안흥헌이 / 백호라 / 철랑이"로 고친다.

/** "이/가" 같은 쌍 표기에서 받침에 맞는 조사를 고른다. */
export function josa(word, pair) {
  const parts = String(pair ?? "").split("/");
  if (parts.length !== 2) return parts[0] || "";
  const withB = parts[0].trim();
  const withoutB = parts[1].trim();
  if (pair === "으로/로") return directionJosa(word);
  if (withB === "이") return subjectJosa(word);
  if (withB === "을") return objectJosa(word);
  if (withB === "은") return topicJosa(word);
  if (withB === "과") return comitativeJosa(word);
  return hasBatchim(word) === true ? withB : withoutB;
}

/** 단어 + 알맞은 조사. 예: withJosa("나한권", "이/가") → "나한권이" */
export function withJosa(word, pair) {
  return `${word}${josa(word, pair)}`;
}

// [템플릿에 박힌 꼬리, 받침 있을 때, 받침 없을 때, 뒤가 문장부호·공백·끝일 때만?]
const PARTICLE_TAILS = [
  ["이라는", "이라는", "라는", false],
  ["이라니", "이라니", "라니", false],
  ["이라던데요", "이라던데요", "라던데요", false],
  ["이라던데", "이라던데", "라던데", false],
  ["이라네요", "이라네요", "라네요", false],
  ["이라던", "이라던", "라던", false],
  ["이라", "이라", "라", false],
  ["라니", "이라니", "라니", false],
  ["라는", "이라는", "라는", false],
  ["라던데요", "이라던데요", "라던데요", false],
  ["라던데", "이라던데", "라던데", false],
  ["라네요", "이라네요", "라네요", false],
  ["랍니다", "이랍니다", "랍니다", false],
  ["라", "이라", "라", false],
  ["였을지도", "이었을지도", "였을지도", false],
  ["였답니다", "이었답니다", "였답니다", false],
  ["였고", "이었고", "였고", false],
  ["였", "이었", "였", false],
  ["으로", "으로", "로", false],
  ["로", "으로", "로", false],
  ["이요", "이요", "요", false],
  ["요", "이요", "요", true],
  ["이", "이", "가", false],
  ["가", "이", "가", false],
  ["을", "을", "를", false],
  ["를", "을", "를", false],
  ["은", "은", "는", false],
  ["는", "은", "는", false],
  ["과", "과", "와", false],
  ["와", "과", "와", false],
];
// 긴 꼬리부터 먼저 본다 (이라는 → 이라 → 이, 랍니다 → 라).
const SORTED_PARTICLE_TAILS = [...PARTICLE_TAILS].sort((a, b) => b[0].length - a[0].length);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 텍스트 안에서 `word` 바로 뒤에 붙은 조사를 받침에 맞게 고친다.
 * 예: polishAfterWord("나한권가 틀림없소", "나한권") → "나한권이 틀림없소"
 *     polishAfterWord("백호이라는 자", "백호") → "백호라는 자"
 */
export function polishAfterWord(text, word) {
  const src = String(text ?? "");
  const w = String(word ?? "");
  if (!src || !w) return src;
  const batchim = hasBatchim(w) === true;
  let out = src;
  for (const [tail, withB, withoutB, needsBoundary] of SORTED_PARTICLE_TAILS) {
    // "요"는 문장 끝에서만 조사로 본다 (다른 낱말 안의 "요"를 건드리지 않게)
    const boundary = needsBoundary ? "(?=[\\s!?.,…'\"”’\\])]|$)" : "";
    const re = new RegExp(`${escapeRe(w)}${escapeRe(tail)}${boundary}`, "g");
    out = out.replace(re, () => `${w}${batchim ? withB : withoutB}`);
  }
  return out;
}

/** 여러 치환 단어에 대해 한 번에 조사를 다듬는다. */
export function polishAfterWords(text, words = []) {
  let out = String(text ?? "");
  // 긴 단어부터 처리해 짧은 단어가 긴 단어 안을 건드리지 않게 한다
  for (const w of [...new Set(words.filter(Boolean))].sort((a, b) => b.length - a.length))
    out = polishAfterWord(out, w);
  return out;
}
