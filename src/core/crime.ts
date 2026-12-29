// crime.ts — 범죄 동사 확장 + 현상금 (순수 로직, docs/crime-and-bounty.md)
// 설계: docs/spec-review.md 우선순위 8번. 범죄는 공격/살인만이 아니다.
// 소매치기·상점 절도·협박/강탈·기물파손·무단침입이 각자 목격/흔적/조사/
// 평판/현상금으로 이어지고, 악명이 쌓이면 현상금이 게시돼 추격자가 예고
// 소문과 함께 찾아온다. 관졸 즉시 출동은 여전히 없다 — 관아는 느리고,
// 현상금은 소문이 닿은 뒤에야 붙는다 (docs/systems-reputation.md 원칙).
import type { CrimeType, Faction } from "./types.ts";
import { decideBehavior, personalityFor } from "./behavior.ts";
import type { Personality } from "./behavior.ts";
import { GAME_MIN_PER_DAY } from "./time.ts";

export const CRIME_TYPES: CrimeType[] = [
  "TABLE_BROKEN", "VANDALISM", "PICKPOCKET", "THEFT", "SHOPLIFTING",
  "TRESPASS", "EXTORTION", "ASSAULT", "KILLING",
];

export interface CrimeDef {
  name: string;
  heat: number;          // 관아·무림맹 주목도 증가
  standingLoss: number;  // 목격 시 평판 하락 (진영 보정 전)
  honorLoss: number;     // 목격자 호감도 하락
  severity: number;      // 0~1. 개입자 유틸리티 AI의 범죄 심각도
  investigationDays: [number, number];
  evidenceBaseDays: number;
  identifyBase: number;  // 조사 지목 기본 확률
  grudge: number;        // 피해자 은원 원한
  bountyPoints: number;  // 현상금 가산 (냥). 목격/지목됐을 때만 붙는다
  creditLoss: number;    // 목격 시 신용 하락 (진영 보정 전)
  debt: number;          // 배상 빚 (객잔 주인 등에게 지는 빚)
  theftFamily: boolean;  // 절도 계열 (사파 신용 타격이 크다)
}

export const CRIME_DEFS: Record<CrimeType, CrimeDef> = {
  TABLE_BROKEN: { name: "객잔 난동", heat: 8, standingLoss: 6, honorLoss: 2,
    severity: 0.25, investigationDays: [3, 4], evidenceBaseDays: 3,
    identifyBase: 0.25, grudge: 10, bountyPoints: 10, creditLoss: 1,
    debt: 20, theftFamily: false },
  VANDALISM: { name: "기물파손", heat: 10, standingLoss: 7, honorLoss: 4,
    severity: 0.3, investigationDays: [3, 5], evidenceBaseDays: 4,
    identifyBase: 0.35, grudge: 10, bountyPoints: 15, creditLoss: 1,
    debt: 25, theftFamily: false },
  PICKPOCKET: { name: "소매치기", heat: 12, standingLoss: 8, honorLoss: 4,
    severity: 0.3, investigationDays: [3, 6], evidenceBaseDays: 4,
    identifyBase: 0.38, grudge: 12, bountyPoints: 18, creditLoss: 2,
    debt: 0, theftFamily: true },
  THEFT: { name: "절도", heat: 15, standingLoss: 12, honorLoss: 5,
    severity: 0.4, investigationDays: [4, 7], evidenceBaseDays: 5,
    identifyBase: 0.4, grudge: 10, bountyPoints: 28, creditLoss: 1,
    debt: 50, theftFamily: true },
  SHOPLIFTING: { name: "상점 절도", heat: 16, standingLoss: 10, honorLoss: 5,
    severity: 0.35, investigationDays: [4, 7], evidenceBaseDays: 5,
    identifyBase: 0.42, grudge: 15, bountyPoints: 24, creditLoss: 2,
    debt: 0, theftFamily: true },
  TRESPASS: { name: "무단침입", heat: 14, standingLoss: 8, honorLoss: 5,
    severity: 0.35, investigationDays: [3, 6], evidenceBaseDays: 4,
    identifyBase: 0.45, grudge: 12, bountyPoints: 20, creditLoss: 1,
    debt: 0, theftFamily: false },
  EXTORTION: { name: "협박·강탈", heat: 28, standingLoss: 16, honorLoss: 10,
    severity: 0.6, investigationDays: [5, 9], evidenceBaseDays: 7,
    identifyBase: 0.6, grudge: 30, bountyPoints: 45, creditLoss: 3,
    debt: 0, theftFamily: false },
  ASSAULT: { name: "폭행", heat: 30, standingLoss: 20, honorLoss: 10,
    severity: 0.6, investigationDays: [6, 10], evidenceBaseDays: 7,
    identifyBase: 0.55, grudge: 25, bountyPoints: 55, creditLoss: 1,
    debt: 0, theftFamily: false },
  KILLING: { name: "살인", heat: 80, standingLoss: 45, honorLoss: 30,
    severity: 1, investigationDays: [10, 14], evidenceBaseDays: 10,
    identifyBase: 0.75, grudge: 60, bountyPoints: 160, creditLoss: 1,
    debt: 0, theftFamily: false },
};

export const crimeDef = (crime: CrimeType): CrimeDef =>
  CRIME_DEFS[crime] ?? CRIME_DEFS.THEFT;

/**
 * 진영별 범죄 대가 차이.
 * - 정파: 규율의 대가로 평판 하락이 크고, 사문이 먼저 처벌하려 해 현상금도
 *   빨리 붙는다. 대신 소명 보호는 기존 조사 규칙이 준다.
 * - 사파: 평판은 덜 깎이지만 신용이 자산이라 절도·강탈이 들키면 신용이
 *   크게 깎인다. 현상금은 뒷거래로 조금 눌린다.
 * - 마교: 악명이 곧 위세라 평판 하락이 작다. 대신 관아·정파가 더 세게
 *   현상금을 건다 (본산 안 범죄는 아래 hubFaction 규칙으로 무시된다).
 * - 낭인: 기준값.
 */
export interface FactionCrimeModifier {
  standingMult: number;
  creditLossBonus: number; // theftFamily/EXTORTION일 때 추가 신용 하락
  bountyMult: number;
}
export function factionCrimeModifier(faction: Faction): FactionCrimeModifier {
  switch (faction) {
    case "jeongpa": return { standingMult: 1.25, creditLossBonus: 0, bountyMult: 1.2 };
    case "sapa": return { standingMult: 0.8, creditLossBonus: 3, bountyMult: 0.9 };
    case "magyo": return { standingMult: 0.6, creditLossBonus: 0, bountyMult: 1.1 };
    default: return { standingMult: 1, creditLossBonus: 0, bountyMult: 1 };
  }
}
/** 목격 시 실제 평판 하락 (진영 보정 적용). */
export function crimeStandingLoss(crime: CrimeType, faction: Faction): number {
  return Math.round(crimeDef(crime).standingLoss *
    factionCrimeModifier(faction).standingMult);
}
/** 목격 시 실제 신용 하락 (진영 보정 적용). */
export function crimeCreditLoss(crime: CrimeType, faction: Faction): number {
  const def = crimeDef(crime);
  const bonus = (def.theftFamily || crime === "EXTORTION")
    ? factionCrimeModifier(faction).creditLossBonus : 0;
  return def.creditLoss + bonus;
}

// ---------- 현상금 상태 ----------

/**
 * 현상금 장부. amount가 곧 게시된 현상금(냥)이고, 문턱을 넘기 전에는
 * "소문이 쌓이는 중"이라 게시되지 않는다. 세이브에 그대로 들어간다.
 */
export interface BountyState {
  amount: number;
  crimes: Partial<Record<CrimeType, number>>; // 범죄별 누적 횟수 (게시문 재료)
  postedAtGameMin: number | null;   // 처음 게시된 게임 분
  lastCrimeAtGameMin: number | null;
  hunterDueGameMin: number | null;  // 추격자 도래 예정
  hunterWarned: boolean;            // 예고 소문이 퍼졌는가
  hunterCount: number;              // 지금까지 찾아온 추격자 수
  surrenderedCount: number;
  paidTotal: number;                // 변제로 낸 총액
}

export function emptyBounty(): BountyState {
  return { amount: 0, crimes: {}, postedAtGameMin: null,
    lastCrimeAtGameMin: null, hunterDueGameMin: null, hunterWarned: false,
    hunterCount: 0, surrenderedCount: 0, paidTotal: 0 };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const numOr = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const numOrNull = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** 구버전/깨진 세이브 정리. 모르는 범죄 종류는 걸러 낸다. */
export function sanitizeBounty(raw: unknown): BountyState {
  const out = emptyBounty();
  if (!isObj(raw)) return out;
  out.amount = Math.max(0, Math.round(numOr(raw.amount, 0)));
  if (isObj(raw.crimes))
    for (const crime of CRIME_TYPES) {
      const n = raw.crimes[crime];
      if (typeof n === "number" && Number.isFinite(n) && n > 0)
        out.crimes[crime] = Math.floor(n);
    }
  out.postedAtGameMin = numOrNull(raw.postedAtGameMin);
  out.lastCrimeAtGameMin = numOrNull(raw.lastCrimeAtGameMin);
  out.hunterDueGameMin = numOrNull(raw.hunterDueGameMin);
  out.hunterWarned = raw.hunterWarned === true;
  out.hunterCount = Math.max(0, Math.floor(numOr(raw.hunterCount, 0)));
  out.surrenderedCount = Math.max(0, Math.floor(numOr(raw.surrenderedCount, 0)));
  out.paidTotal = Math.max(0, Math.round(numOr(raw.paidTotal, 0)));
  if (out.amount < BOUNTY_POST_THRESHOLD) {
    out.postedAtGameMin = null;
    out.hunterDueGameMin = null;
    out.hunterWarned = false;
  }
  return out;
}

/** 게시 문턱: 이 아래는 소문만 쌓이고 현상금 게시문은 붙지 않는다. */
export const BOUNTY_POST_THRESHOLD = 50;
/** 단계 경계: 1단계 50~119, 2단계 120~249, 3단계 250+. */
export const BOUNTY_TIER_BOUNDS = [50, 120, 250] as const;
export function bountyTier(amount: number): number {
  let tier = 0;
  for (const bound of BOUNTY_TIER_BOUNDS) if (amount >= bound) tier++;
  return tier;
}
export const BOUNTY_TIER_NAME = ["없음", "수배", "현상수배", "대마두 수배"] as const;

/** 추격자 도래까지 걸리는 게임 일수 (단계가 높을수록 빠르다). */
export function hunterDelayDays(tier: number): number {
  return tier >= 3 ? 0.75 : tier === 2 ? 1.5 : 2.5;
}
/** 예고 소문은 도래 하루 전 (3단계는 반나절 전 — 그만큼 급하다). */
export function hunterWarnDays(tier: number): number {
  return tier >= 3 ? 0.5 : 1;
}

export interface BountyAddResult {
  added: number;
  amount: number;
  tier: number;
  justPosted: boolean;  // 이번에 처음 게시됐는가
  tierUp: boolean;      // 단계가 올랐는가
  ignored: boolean;     // 마교 본산 등에서 무시됐는가
}

/**
 * 범죄를 현상금 장부에 더한다. 목격/지목된 범죄만 호출한다 —
 * 아무도 모르는 범죄는 조사 지목 시점에야 붙는다 (증거 시스템과 연동).
 * hubFaction이 magyo면 본산 안 범죄는 현상금으로 이어지지 않는다
 * (마교는 강자지존, 관아 게시문이 본산에 붙을 리 없다).
 */
export function addCrimeToBounty(
  bounty: BountyState, crime: CrimeType,
  opts: { faction: Faction; hubFaction?: string | null; gameMin: number },
): BountyAddResult {
  const tierBefore = bountyTier(bounty.amount);
  if (opts.hubFaction === "magyo")
    return { added: 0, amount: bounty.amount, tier: tierBefore,
      justPosted: false, tierUp: false, ignored: true };
  const added = Math.round(crimeDef(crime).bountyPoints *
    factionCrimeModifier(opts.faction).bountyMult);
  bounty.amount += added;
  bounty.crimes[crime] = (bounty.crimes[crime] ?? 0) + 1;
  bounty.lastCrimeAtGameMin = opts.gameMin;
  const tier = bountyTier(bounty.amount);
  const justPosted = tierBefore === 0 && tier > 0;
  if (justPosted) bounty.postedAtGameMin = opts.gameMin;
  // 게시됐는데 추격자 일정이 없으면 잡는다. 단계가 오르면 일정을 앞당긴다.
  if (tier > 0) {
    const due = opts.gameMin + hunterDelayDays(tier) * GAME_MIN_PER_DAY;
    if (bounty.hunterDueGameMin === null || tier > tierBefore)
      bounty.hunterDueGameMin = Math.min(bounty.hunterDueGameMin ?? due, due);
  }
  return { added, amount: bounty.amount, tier, justPosted,
    tierUp: tier > tierBefore && !justPosted, ignored: false };
}

/**
 * 현상금은 게임 시간으로 천천히 식는다 (하루 4냥, 위장/은둔 시 2배).
 * 문턱 아래로 내려가면 게시가 내려가고 추격자 일정도 사라진다.
 * 단, 최근 범죄(하루 안)가 있으면 식지 않는다 — 소문이 뜨거운 동안은 유지.
 */
export const BOUNTY_DECAY_PER_DAY = 4;
export function decayBounty(
  bounty: BountyState, elapsedGameMin: number,
  opts: { gameMin: number; disguised?: boolean },
): void {
  if (bounty.amount <= 0 || elapsedGameMin <= 0) return;
  if (bounty.lastCrimeAtGameMin !== null &&
      opts.gameMin - bounty.lastCrimeAtGameMin < GAME_MIN_PER_DAY) return;
  const rate = BOUNTY_DECAY_PER_DAY * (opts.disguised ? 2 : 1);
  bounty.amount = Math.max(0,
    bounty.amount - rate * (elapsedGameMin / GAME_MIN_PER_DAY));
  if (bounty.amount < BOUNTY_POST_THRESHOLD) {
    bounty.postedAtGameMin = null;
    bounty.hunterDueGameMin = null;
    bounty.hunterWarned = false;
  }
}

/** 예고 소문을 낼 때가 됐는가. 호출하면 알림 처리까지 한다. */
export function bountyHunterWarning(
  bounty: BountyState, gameMin: number,
): boolean {
  if (bounty.hunterDueGameMin === null || bounty.hunterWarned) return false;
  const tier = bountyTier(bounty.amount);
  if (tier === 0) return false;
  if (gameMin < bounty.hunterDueGameMin -
      hunterWarnDays(tier) * GAME_MIN_PER_DAY) return false;
  bounty.hunterWarned = true;
  return true;
}
export function bountyHunterDue(bounty: BountyState, gameMin: number): boolean {
  return bounty.hunterDueGameMin !== null &&
    bountyTier(bounty.amount) > 0 && gameMin >= bounty.hunterDueGameMin;
}
/** 추격자가 물러난 뒤 다음 일정. 현상금이 남아 있으면 또 온다. */
export function rescheduleHunter(bounty: BountyState, gameMin: number): void {
  const tier = bountyTier(bounty.amount);
  bounty.hunterWarned = false;
  bounty.hunterDueGameMin = tier > 0
    ? gameMin + hunterDelayDays(tier) * GAME_MIN_PER_DAY : null;
}

/** 단계별 추격자 전력. 현상금이 클수록 더 강한 자가, 여럿이 온다. */
export interface HunterProfile {
  count: number; hp: number; dmg: number; speed: number; title: string;
}
export function hunterProfile(tier: number): HunterProfile {
  if (tier >= 3) return { count: 2, hp: 170, dmg: 10, speed: 5.0, title: "현상금 사냥꾼" };
  if (tier === 2) return { count: 1, hp: 140, dmg: 8, speed: 4.8, title: "현상금 사냥꾼" };
  return { count: 1, hp: 110, dmg: 7, speed: 4.6, title: "현상금 사냥꾼" };
}

/**
 * 추격자가 플레이어를 보고 내리는 판단 (유틸리티 AI).
 * 탐욕이 커서 현상금이 클수록 덤비고, 상대가 압도적으로 강하면
 * 뇌물을 요구하거나(협상) 물러나 다음을 기약한다(복수 준비/감시).
 */
export function hunterDecision(opts: {
  seedKey: string;
  tier: number;
  amount: number;
  selfPower: number;
  playerPower: number;
  playerStanding: number;
  playerCredit: number;
  playerGold: number;
  disguised?: boolean;
}): { action: string; bribe: number } {
  const personality = personalityFor(opts.seedKey, "bounty_hunter", {},
    "neutral");
  const decision = decideBehavior({
    context: "encounter",
    selfPower: opts.selfPower,
    threatPower: opts.playerPower,
    distance: 14,
    duty: 0.35 + opts.tier * 0.15,
    crimeSeverity: Math.min(1, opts.amount / 300),
    grudge: Math.min(60, opts.amount / 4),
    playerStanding: opts.playerStanding,
    playerCredit: opts.playerCredit,
    // 뇌물 재료: 플레이어 금화가 현상금에 비해 얼마나 매력적인가
    negotiationValue: Math.min(1, opts.playerGold / Math.max(1, opts.amount)),
    escapeChance: 0.75,
    disguised: opts.disguised,
    witnessed: false,
  }, personality);
  // 뇌물 요구액: 현상금의 30% (최소 15냥)
  return { action: decision.action,
    bribe: Math.max(15, Math.round(opts.amount * 0.3)) };
}

// ---------- 변제 / 자수 ----------

export type BountySettleMode = "pay" | "surrender";
export interface BountySettleResult {
  ok: boolean;
  reason: string;
  cost: number;          // 실제로 내는 금화
  cleared: boolean;      // 현상금이 완전히 사라졌는가
  remaining: number;     // 남은 현상금
  standingDelta: number;
  creditDelta: number;
  timeSkipMin: number;   // 자수 시 투옥/노역으로 흘러가는 게임 분
}

/**
 * 현상금 변제/자수. 순수 계산만 하고 금화·평판 적용은 호출자가 한다
 * (적용까지 하려면 settleBountyInPlace를 쓴다).
 * - 변제(pay): 게시액 전부를 내면 사라진다. 모자라면 가진 만큼 내고
 *   그만큼 줄어든다. 사파는 돈으로 무마하는 게 신용을 지킨다.
 * - 자수(surrender): 벌금은 게시액의 60%지만 투옥/노역 시간(단계×6시간)이
 *   흘러가고, 정파는 속죄로 평판이 조금 오르며 사파는 겁쟁이 취급으로
 *   신용이 깎이고 마교는 경멸을 산다(평판 하락).
 */
export function bountySettleQuote(
  bounty: BountyState, gold: number, mode: BountySettleMode, faction: Faction,
): BountySettleResult {
  const tier = bountyTier(bounty.amount);
  if (tier === 0)
    return { ok: false, reason: "게시된 현상금이 없다", cost: 0,
      cleared: false, remaining: bounty.amount, standingDelta: 0,
      creditDelta: 0, timeSkipMin: 0 };
  if (mode === "pay") {
    const cost = Math.min(Math.max(0, gold), bounty.amount);
    if (cost <= 0)
      return { ok: false, reason: "낼 금화가 없다", cost: 0, cleared: false,
        remaining: bounty.amount, standingDelta: 0, creditDelta: 0,
        timeSkipMin: 0 };
    const cleared = cost >= bounty.amount;
    return { ok: true, reason: cleared ? "전액 변제" : "일부 변제",
      cost, cleared, remaining: bounty.amount - cost,
      standingDelta: cleared ? 4 : 0,
      creditDelta: cleared && faction === "sapa" ? 4 : 0,
      timeSkipMin: 0 };
  }
  const fine = Math.round(bounty.amount * 0.6);
  const cost = Math.min(Math.max(0, gold), fine);
  const standingDelta = faction === "jeongpa" ? 6
    : faction === "magyo" ? -6 : 2;
  const creditDelta = faction === "sapa" ? -8 : 0;
  return { ok: true, reason: "자수", cost, cleared: true, remaining: 0,
    standingDelta, creditDelta, timeSkipMin: tier * 6 * 60 };
}

/** 변제/자수를 장부에 적용한다. 금화·평판·시간 적용은 호출자 몫. */
export function applyBountySettle(
  bounty: BountyState, result: BountySettleResult, mode: BountySettleMode,
): void {
  if (!result.ok) return;
  bounty.paidTotal += result.cost;
  if (mode === "surrender") bounty.surrenderedCount++;
  bounty.amount = result.remaining;
  if (bounty.amount < BOUNTY_POST_THRESHOLD) {
    bounty.postedAtGameMin = null;
    bounty.hunterDueGameMin = null;
    bounty.hunterWarned = false;
  }
  if (result.cleared) bounty.crimes = {};
}

/** 게시문 한 줄: "현상수배 180냥 (절도 2 · 폭행 1)" 재료. */
export function bountyPosterLine(bounty: BountyState): string {
  const tier = bountyTier(bounty.amount);
  if (tier === 0) return bounty.amount > 0
    ? `아직 게시문은 없지만 소문이 쌓이고 있다 (${Math.round(bounty.amount)}냥어치)`
    : "게시된 현상금이 없다";
  const parts = CRIME_TYPES
    .filter((c) => (bounty.crimes[c] ?? 0) > 0)
    .map((c) => `${CRIME_DEFS[c].name} ${bounty.crimes[c]}`);
  return `${BOUNTY_TIER_NAME[tier]} ${Math.round(bounty.amount)}냥` +
    (parts.length ? ` (${parts.join(" · ")})` : "");
}

// ---------- 범죄 시도 판정 (소매치기/상점 절도/협박) ----------

const clamp01 = (v: number) =>
  Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * 소매치기 성공 확률. 피해자 신중함·겁(주변을 살피는 정도), 위장, 밤,
 * 악명이 높을수록(얼굴이 알려짐) 어려워진다.
 */
export function pickpocketChance(opts: {
  victim: Personality;
  disguised?: boolean;
  night?: boolean;
  playerStanding?: number;
  victimAlert?: boolean; // 순찰·문지기 등 경계 중인 상대
}): number {
  let p = 0.62;
  p -= opts.victim.caution * 0.3;
  p -= opts.victim.bravery * 0.08;
  if (opts.disguised) p += 0.14;
  if (opts.night) p += 0.1;
  if (opts.victimAlert) p -= 0.25;
  p -= clamp01(-(opts.playerStanding ?? 0) / 100) * 0.15; // 마두는 얼굴이 알려졌다
  return Math.min(0.92, Math.max(0.08, p));
}
/** 소매치기 전리품: 직업별 지갑 사정. rand 0~1. */
export function pickpocketLoot(job: string | null | undefined, rand: number): number {
  const base = job === "merchant" || job === "innkeeper" ? 26
    : job === "officer" || job === "patrol" ? 14
    : job === "beggar" ? 2
    : job === "porter" || job === "resident" ? 8 : 12;
  return Math.max(0, Math.round(base * (0.5 + clamp01(rand))));
}

/**
 * 상점 물건 훔치기 성공 확률. 주인이 근무 중이고 가까울수록, 낮일수록
 * 어렵고 위장·밤·주인 부재면 쉽다.
 */
export function shopliftChance(opts: {
  ownerPresent: boolean;
  ownerDistance?: number;
  owner?: Personality;
  disguised?: boolean;
  night?: boolean;
}): number {
  let p = 0.78;
  if (opts.ownerPresent) {
    const dist = opts.ownerDistance ?? 3;
    p -= dist < 3 ? 0.42 : dist < 6 ? 0.3 : 0.16;
    p -= (opts.owner?.caution ?? 0.5) * 0.18;
  }
  if (opts.disguised) p += 0.1;
  if (opts.night) p += 0.08;
  return Math.min(0.94, Math.max(0.06, p));
}

/**
 * 협박·강탈에 대한 피해자 반응 (유틸리티 AI).
 * 겁 많은 상인은 돈을 내놓고(negotiate), 용맹한 무림인은 반격하거나
 * 물러서서 원한을 품으며, 평민은 도망쳐 소문을 낸다.
 * 반환 action: negotiate=굴복 지불 / flee / attack / warn·watch·ignore=거부.
 */
export function extortionDecision(opts: {
  victim: Personality;
  victimPower: number;
  playerPower: number;
  playerStanding: number;
  playerCredit: number;
  demand: number;      // 요구액 (협상 재료 가치 계산용)
  victimGold: number;  // 피해자가 낼 수 있는 돈 추정
  witnessed?: boolean;
  homeGround?: boolean;
}): { action: string; pays: number } {
  const decision = decideBehavior({
    context: "encounter",
    selfPower: opts.victimPower,
    threatPower: opts.playerPower,
    distance: 1.5,
    crimeSeverity: CRIME_DEFS.EXTORTION.severity,
    playerStanding: opts.playerStanding,
    playerCredit: opts.playerCredit,
    // 요구액이 지갑에 비해 작을수록 "주고 끝내자"가 매력적이다
    negotiationValue: clamp01(1 - opts.demand / Math.max(1, opts.victimGold * 2)),
    escapeChance: 0.25, // 코앞에서 협박당하는 중이라 도망칠 틈이 적다
    witnessed: opts.witnessed,
    homeGround: opts.homeGround,
  }, opts.victim);
  const pays = decision.action === "negotiate"
    ? Math.min(opts.demand, opts.victimGold) : 0;
  return { action: decision.action, pays };
}
/** 협박 요구액: 피해자 지갑 추정의 절반쯤. */
export function extortionDemand(job: string | null | undefined): number {
  return job === "merchant" || job === "innkeeper" ? 40
    : job === "officer" || job === "patrol" ? 20
    : job === "beggar" ? 3 : 18;
}
export function victimWallet(job: string | null | undefined): number {
  return job === "merchant" || job === "innkeeper" ? 90
    : job === "officer" || job === "patrol" ? 45
    : job === "beggar" ? 5 : 35;
}

// ---------- 전리품 드롭 (2026-12-27 피드백: 훔치기 메뉴 → 쓰러지면 드롭) ----------
// 소매치기/진열품 훔치기 메뉴 동사는 제거하고, NPC가 쓰러지면 재화·물건이
// 바닥에 떨어져 상호작용으로 줍는 방식으로 전환했다. 악당 전리품은 토벌
// 보상으로 정당하고, 무고한 사람의 물건을 주우면 절도(THEFT)로 기록된다.

export interface LootDropRoll {
  gold: number;
  itemId: string | null;
}

const LOOT_ITEMS_VILLAIN = ["wound_powder", "throwing_knife", "smoke_bomb",
  "jerky", "whetstone"];
const LOOT_ITEMS_COMMON = ["dried_ration", "jerky", "wine_bottle", "rope",
  "writing_kit"];
const LOOT_ITEMS_MERCHANT = ["silk_bolt", "jade_token", "book", "wound_powder"];

/**
 * 쓰러진 NPC가 떨어뜨리는 전리품. rand 2개(금화·아이템)로 결정적 판정.
 * 악당/무인은 금화가 많고 실전 물건, 상인은 값나가는 물건, 거지는 거의 없다.
 */
export function lootDropFor(npc: {
  role?: string | null; job?: string | null; villain?: boolean;
  maxHp?: number;
}, randGold: number, randItem: number): LootDropRoll {
  const job = npc.job ?? null;
  let base = npc.villain ? 22
    : job === "merchant" || job === "innkeeper" ? 30
    : npc.role === "martial" || npc.role === "hero" ? 16
    : job === "officer" || job === "patrol" ? 14
    : job === "beggar" || npc.role === "beggar" ? 1
    : job === "porter" || job === "resident" ? 6 : 10;
  if ((npc.maxHp ?? 0) >= 150) base = Math.round(base * 1.8); // 고수급은 지갑도 두둑하다
  const gold = Math.max(0, Math.round(base * (0.6 + clamp01(randGold) * 0.9)));
  const pool = npc.villain ? LOOT_ITEMS_VILLAIN
    : job === "merchant" || job === "innkeeper" ? LOOT_ITEMS_MERCHANT
    : LOOT_ITEMS_COMMON;
  const itemChance = npc.villain ? 0.45
    : job === "merchant" || job === "innkeeper" ? 0.35 : 0.18;
  const itemId = randItem < itemChance
    ? pool[Math.min(pool.length - 1,
        Math.floor((randItem / itemChance) * pool.length))]
    : null;
  return { gold, itemId };
}

/** 전리품 줍기가 범죄가 되는가: 악당 전리품은 정당, 그 외는 절도. */
export function lootPickupCrime(villain: boolean): "THEFT" | null {
  return villain ? null : "THEFT";
}

/**
 * 드롭 출처가 악당인가. villain 플래그가 정본이지만, 구 세이브 드롭처럼
 * 플래그가 빠진 경우에도 주이야기 살수(job=story_foe)·이름이 살수/도적인
 * 출처는 토벌 전리품으로 본다 — 줍는 순간 절도로 뒤집히면 안 된다.
 */
export function isVillainLootSource(drop: {
  villain?: boolean; sourceName?: string | null; sourceJob?: string | null;
}): boolean {
  return drop.villain === true || drop.sourceJob === "story_foe" ||
    /살수|도적|산적|수적|현상수배범/.test(drop.sourceName ?? "");
}

export interface LootDropState {
  id: string;
  hubId: string | null; // null이면 야외 (worldX/worldZ 사용)
  x: number; z: number; y: number; // 거점 로컬 좌표
  worldX: number; worldZ: number; // 야외 월드 좌표
  gold: number;
  itemId: string | null;
  sourceName: string;
  sourceJob?: string | null;
  villain: boolean;
  expiresGameMin: number;
}
export const LOOT_DROP_TTL_MIN = 2 * 1440; // 이틀 지나면 누가 주워 간다
export const LOOT_DROP_CAP = 40;

/** 세이브 정리: 깨진 드롭·만료 드롭을 걸러 낸다 (구버전은 빈 목록). */
export function sanitizeLootDrops(raw: unknown, gameMin: number): LootDropState[] {
  if (!Array.isArray(raw)) return [];
  const out: LootDropState[] = [];
  for (const d of raw) {
    if (!d || typeof d !== "object") continue;
    const r = d as Record<string, unknown>;
    const num = (k: string) =>
      typeof r[k] === "number" && Number.isFinite(r[k]) ? r[k] as number : null;
    const gold = num("gold"), expires = num("expiresGameMin");
    if (gold === null || gold < 0 || expires === null || expires <= gameMin)
      continue;
    out.push({
      id: typeof r.id === "string" ? r.id : `loot_${out.length}`,
      hubId: typeof r.hubId === "string" ? r.hubId : null,
      x: num("x") ?? 0, z: num("z") ?? 0, y: num("y") ?? 0,
      worldX: num("worldX") ?? 0, worldZ: num("worldZ") ?? 0,
      gold: Math.round(gold),
      itemId: typeof r.itemId === "string" ? r.itemId : null,
      sourceName: typeof r.sourceName === "string" ? r.sourceName : "누군가",
      sourceJob: typeof r.sourceJob === "string" ? r.sourceJob : null,
      villain: isVillainLootSource({
        villain: r.villain === true,
        sourceName: typeof r.sourceName === "string" ? r.sourceName : null,
        sourceJob: typeof r.sourceJob === "string" ? r.sourceJob : null,
      }),
      expiresGameMin: expires,
    });
    if (out.length >= LOOT_DROP_CAP) break;
  }
  return out;
}
