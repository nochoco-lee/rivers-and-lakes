// 세력 적대 관계(삼파전) — 정파·사파·마교·혈교의 관계 매트릭스.
// 설계: docs/clans-batch-e.md · docs/sect-hostility.md.
// 2027-01-02 로드맵 27절 Batch E(혈교): 정파·마교·혈교는 서로 원수지간이고,
// 사파도 혈교와는 원수다(사용자 확정: "마교 혈교 정파는 모두 서로 다 적인거고",
// "사파도 혈교와 적대"). 정파↔사파·마교↔사파는 기존 규칙 그대로 '긴장'
// (막고 경계할 뿐 발견 즉시 공격하지는 않는다).
// 게임 미러: src/game/hostility.js · src/game/sect-access.js (같은 쌍 목록).

/** 원수 쌍 — 발견 즉시 적대(경고 없음, 위장하면 경계까지만). 대칭. */
export const HOSTILE_FACTION_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["jeongpa", "magyo"],
  ["jeongpa", "blood"],
  ["magyo", "blood"],
  ["sapa", "blood"],
];

/** 긴장 쌍 — 막고 경계하되 즉시 적대는 아니다 (기존 규칙 유지). 대칭. */
export const TENSE_FACTION_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["jeongpa", "sapa"],
  ["magyo", "sapa"],
];

const pairIn = (pairs: ReadonlyArray<readonly [string, string]>,
    a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a !== b &&
  pairs.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

/** 두 진영이 서로 원수(발견 즉시 적대)인가 — 정↔마·정↔혈·마↔혈·사↔혈. */
export function isHostileFaction(a: string | null | undefined,
    b: string | null | undefined): boolean {
  return pairIn(HOSTILE_FACTION_PAIRS, a, b);
}

/** 두 진영이 긴장 관계인가 — 정↔사·마↔사 (기존 규칙). */
export function isTenseFaction(a: string | null | undefined,
    b: string | null | undefined): boolean {
  return pairIn(TENSE_FACTION_PAIRS, a, b);
}

export type FactionRelation = "same" | "hostile" | "tense" | "neutral";
/** 두 진영의 관계 이름. */
export function factionRelation(a: string | null | undefined,
    b: string | null | undefined): FactionRelation {
  if (a && b && a === b) return "same";
  if (isHostileFaction(a, b)) return "hostile";
  if (isTenseFaction(a, b)) return "tense";
  return "neutral";
}
