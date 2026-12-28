// 문파 입문·공헌·승급 + 시작 선택 세분화 (순수 로직)
// 설계: docs/sects-and-affiliation.md, docs/faction-balance.md,
// docs/spec-review.md 우선순위 5번(문파 입문·공헌·승급)·13번(시작 선택 세분화).
// 문파/출신 정의는 data/sects.json, 여기서는 검증·입문 자격·공헌·지위·
// 이탈 대가의 규칙만 둔다. 게임 미러: src/game/sects.js (하네스 패리티 검사).
//
// 원칙 (faction-balance): 제약은 금지령이 아니라 대가와 해금이다.
// 입문은 낭인(과 진영 전환 희망자)에게 열려 있고, 지위는 공헌으로 오르며,
// 이탈/파문은 원한이라는 대가를 남긴다. 창설은 다음 단계로 분리한다.

export type PlayerFaction = "jeongpa" | "sapa" | "magyo" | "nangin";
export type SectFaction = "jeongpa" | "sapa" | "magyo";

export interface SectDef {
  id: string;
  name: string;
  faction: SectFaction;
  homeHubId: string; // 본거지 거점 id (data/geography.json hubs)
  branchHubIds?: string[]; // 분타 거점 (천마신교 혈운관 접경 전초 등)
  desc: string;
  representativeArtId: string | null; // 문파 대표 무공 (martial-arts.json)
  contactRoles: string[]; // 입문/공헌을 받는 NPC role
  contactJobs?: string[]; // 추가로 허용하는 NPC job (당가 약방 등)
  contactNameIncludes?: string[]; // 이름에 이 말이 들어가면 접선 창구
}

export interface OriginDef {
  id: string;
  faction: PlayerFaction;
  name: string;
  sectId: string | null; // 초기 소속 문파 (낭인은 null)
  hubId: string; // 시작 거점
  standing: number;
  credit: number;
  gold: number;
  startArts: string[]; // 시작 무공 (기본 무학 1종 등)
  startItems: Record<string, number>; // 기본 채비에 더해지는 소지품
  pros: string; // 장점 한 줄 (시작 화면 표시)
  cons: string; // 단점 한 줄
  intro: string; // 시작 토스트
  spawn?: [number, number]; // 거점 안 시작 좌표 [x, z] (없으면 travelPoint)
  legacy?: boolean; // 구 출신: 시작 화면에서 숨기되 기존 세이브 기록은 유지
}

export interface FormerSect {
  sectId: string;
  reason: "leave" | "expel";
  gameMin: number;
}

/** 소속 상태. 출신(originId)은 평생 기록으로 남고, 현재 소속(sectId)은 바뀐다. */
export interface AffiliationState {
  originId: string | null;
  sectId: string | null;
  contribution: number; // 현재 문파 공헌도 (이탈 시 초기화)
  joinedAtGameMin: number | null;
  former: FormerSect[]; // 떠난/파문된 문파 기록 (재입문 판정)
}
export const emptyAffiliation = (): AffiliationState => ({
  originId: null, sectId: null, contribution: 0, joinedAtGameMin: null, former: [],
});

// ---------- 지위 (공헌도 구간) ----------
export interface RankDef { rank: number; minContribution: number }
export const RANKS: RankDef[] = [
  { rank: 0, minContribution: 0 },   // 외문제자/졸개/교도
  { rank: 1, minContribution: 30 },  // 정식제자 — 대표 무공 전수 해금
  { rank: 2, minContribution: 90 },  // 핵심제자 — 시설 무료/할인 확대
  { rank: 3, minContribution: 200 }, // 장로후보/간부/호법 후보
];
export const RANK_NAMES: Record<SectFaction, string[]> = {
  jeongpa: ["외문제자", "정식제자", "핵심제자", "장로후보"],
  sapa: ["졸개", "정예", "간부", "부두목"],
  magyo: ["교도", "정예교도", "호법후보", "장로후보"],
};
/** 공헌도 → 지위 단계 0~3. */
export function rankForContribution(contribution: number): number {
  let rank = 0;
  for (const r of RANKS) if (contribution >= r.minContribution) rank = r.rank;
  return rank;
}
export const rankName = (faction: SectFaction, contribution: number) =>
  RANK_NAMES[faction][rankForContribution(contribution)];
/** 개방 소속 지위 0~3 (정보망 혜택 판정). 개방 소속이 아니면 -1. */
export function gaebangRank(
  aff: { sectId: string | null; contribution: number },
): number {
  return aff.sectId === "gaebang"
    ? rankForContribution(aff.contribution) : -1;
}
/** 다음 지위까지 남은 공헌도. 최고 지위면 null. */
export function contributionToNextRank(contribution: number): number | null {
  const rank = rankForContribution(contribution);
  return rank >= RANKS.length - 1
    ? null : RANKS[rank + 1].minContribution - contribution;
}

/**
 * 지위 혜택. 전수 할인·시설 이용·대우가 지위 따라 갈린다.
 * - teachDiscount: 본문 스승 전수비 할인율 (대표 무공은 rank 1부터)
 * - shopDiscount: 본거지 상점 매입가 할인율
 * - freeTreatment: 본거지 치료 무료 (rank 2+)
 * - freeMeal: 본거지 식사 무료 (rank 1+, 사문 밥)
 */
export interface SectPerks {
  teachDiscount: number;
  shopDiscount: number;
  freeTreatment: boolean;
  freeMeal: boolean;
  canLearnRepresentative: boolean;
}
export function sectPerks(rank: number): SectPerks {
  return {
    teachDiscount: [0, 0.25, 0.5, 0.75][Math.min(3, Math.max(0, rank))],
    shopDiscount: [0, 0.1, 0.2, 0.3][Math.min(3, Math.max(0, rank))],
    freeTreatment: rank >= 2,
    freeMeal: rank >= 1,
    canLearnRepresentative: rank >= 1,
  };
}

// ---------- 데이터 검증 ----------
export function validateSectsData(data: unknown, opts: {
  hubIds?: Iterable<string>; artIds?: Iterable<string>; itemIds?: Iterable<string>;
} = {}): string[] {
  const errors: string[] = [];
  const d = data as { schemaVersion?: number; sects?: SectDef[]; origins?: OriginDef[] };
  if (!d || d.schemaVersion !== 1) errors.push("sects schemaVersion이 1이 아니다");
  if (!Array.isArray(d?.sects) || !Array.isArray(d?.origins))
    return [...errors, "sects/origins가 배열이 아니다"];
  const hubs = opts.hubIds ? new Set(opts.hubIds) : null;
  const arts = opts.artIds ? new Set(opts.artIds) : null;
  const items = opts.itemIds ? new Set(opts.itemIds) : null;
  const sectIds = new Set<string>();
  for (const s of d.sects) {
    const at = `sect[${s?.id ?? "?"}]`;
    if (!s.id || !s.name || !s.desc || !s.homeHubId) {
      errors.push(`${at}: id/name/desc/homeHubId 누락`); continue;
    }
    if (sectIds.has(s.id)) errors.push(`${at}: id 중복`);
    sectIds.add(s.id);
    if (!["jeongpa", "sapa", "magyo"].includes(s.faction))
      errors.push(`${at}: 모르는 faction "${s.faction}"`);
    if (hubs && !hubs.has(s.homeHubId))
      errors.push(`${at}: 모르는 본거지 "${s.homeHubId}"`);
    if (hubs) for (const b of s.branchHubIds || [])
      if (!hubs.has(b)) errors.push(`${at}: 모르는 분타 "${b}"`);
    if (!Array.isArray(s.contactRoles) || !s.contactRoles.length)
      errors.push(`${at}: contactRoles가 비어 있다 (입문 창구 없음)`);
    if (s.representativeArtId && arts && !arts.has(s.representativeArtId))
      errors.push(`${at}: 대표 무공 "${s.representativeArtId}"가 무공 데이터에 없다`);
  }
  const originIds = new Set<string>();
  const factionsCovered = new Set<string>();
  for (const o of d.origins) {
    const at = `origin[${o?.id ?? "?"}]`;
    if (!o.id || !o.name || !o.hubId || !o.pros || !o.cons || !o.intro) {
      errors.push(`${at}: id/name/hubId/pros/cons/intro 누락 (장단점 표시 필수)`);
      continue;
    }
    if (originIds.has(o.id)) errors.push(`${at}: id 중복`);
    originIds.add(o.id);
    factionsCovered.add(o.faction);
    if (!["jeongpa", "sapa", "magyo", "nangin"].includes(o.faction))
      errors.push(`${at}: 모르는 faction "${o.faction}"`);
    if (hubs && !hubs.has(o.hubId)) errors.push(`${at}: 모르는 시작 거점 "${o.hubId}"`);
    if (o.sectId !== null && !sectIds.has(o.sectId))
      errors.push(`${at}: 모르는 소속 문파 "${o.sectId}"`);
    if (o.faction === "nangin" && o.sectId !== null)
      errors.push(`${at}: 낭인 출신은 소속 문파가 없어야 한다`);
    if (o.faction !== "nangin" && o.sectId === null)
      errors.push(`${at}: 진영 출신은 소속 문파가 있어야 한다`);
    const sect = d.sects.find((s) => s.id === o.sectId);
    if (sect && sect.faction !== o.faction)
      errors.push(`${at}: 출신 진영(${o.faction})과 문파 진영(${sect.faction})이 다르다`);
    if (sect && !isSectHub(sect, o.hubId))
      errors.push(`${at}: 출신 시작 거점은 문파 본거지/분타여야 한다`);
    for (const k of ["standing", "credit", "gold"] as const)
      if (typeof o[k] !== "number" || !Number.isFinite(o[k]))
        errors.push(`${at}: ${k}가 숫자가 아니다`);
    if (arts) for (const a of o.startArts || [])
      if (!arts.has(a)) errors.push(`${at}: 시작 무공 "${a}"가 무공 데이터에 없다`);
    if (items) for (const i of Object.keys(o.startItems || {}))
      if (!items.has(i)) errors.push(`${at}: 시작 소지품 "${i}"가 아이템 데이터에 없다`);
  }
  for (const f of ["jeongpa", "sapa", "magyo", "nangin"])
    if (!factionsCovered.has(f)) errors.push(`${f} 출신 선택지가 없다`);
  return errors;
}

export const sectById = (sects: SectDef[], id: string | null) =>
  sects.find((s) => s.id === id) || null;
export const originById = (origins: OriginDef[], id: string | null) =>
  origins.find((o) => o.id === id) || null;
export const originsForFaction = (origins: OriginDef[], faction: PlayerFaction) =>
  origins.filter((o) => o.faction === faction && !o.legacy);
/** 문파의 본거지+분타 거점 목록. 분타에서도 사문 혜택·공헌이 통한다. */
export function sectHubIds(sect: SectDef): string[] {
  return [sect.homeHubId, ...(sect.branchHubIds || [])];
}
export function isSectHub(sect: SectDef, hubId: string): boolean {
  return sectHubIds(sect).includes(hubId);
}
/**
 * 이 거점을 본거지/분타로 삼는 문파 (없으면 null).
 * 스승 문하처럼 한 거점에 조직과 문하가 겹치면 내 소속을 우선한다.
 */
export const sectAtHub = (sects: SectDef[], hubId: string,
  preferredSectId?: string | null) => {
  if (preferredSectId) {
    const mine = sects.find((s) => s.id === preferredSectId &&
      isSectHub(s, hubId));
    if (mine) return mine;
  }
  return sects.find((s) => isSectHub(s, hubId)) || null;
};
/** 이 NPC가 문파 접선 창구인가 (입문·이탈·공헌 안내). */
export function isSectContact(sect: SectDef,
    npc: { role?: string; job?: string | null; name?: string }): boolean {
  if (npc.role && sect.contactRoles.includes(npc.role)) return true;
  if (npc.job && (sect.contactJobs || []).includes(npc.job)) return true;
  if (npc.name && (sect.contactNameIncludes || [])
      .some((w) => npc.name!.includes(w))) return true;
  return false;
}

// ---------- 입문 자격 ----------
export interface JoinContext {
  faction: PlayerFaction;
  standing: number;
  credit: number;
  sectGrudge: number; // 이 문파와의 원한 (sectGrudges[homeHubId])
}
/**
 * 입문 자격 판정. 낭인이 기본 경로이고, 진영 전환(사파↔정파)도
 * 평판·신용 문턱을 넘으면 열린다. 정↔마는 원수라 입문이 막힌다
 * (전향은 파문·추격 서사가 필요한 다음 단계).
 */
export function joinEligibility(state: AffiliationState, sect: SectDef,
    ctx: JoinContext): { ok: boolean; reason: string } {
  if (state.sectId === sect.id) return { ok: false, reason: "이미 이 문파의 일원이다" };
  if (state.sectId) return { ok: false, reason: "이미 다른 문파에 속해 있다. 먼저 그곳을 떠나야 한다" };
  if (state.former.some((f) => f.sectId === sect.id && f.reason === "expel"))
    return { ok: false, reason: "파문당한 문파는 다시 받아주지 않는다" };
  if (ctx.sectGrudge >= 25)
    return { ok: false, reason: "이 문파와 원한이 깊어 문을 열어주지 않는다" };
  const blood = (ctx.faction === "jeongpa" && sect.faction === "magyo") ||
    (ctx.faction === "magyo" && sect.faction === "jeongpa");
  if (blood) return { ok: false, reason: "원수 진영의 문파는 입문을 받지 않는다" };
  if (sect.faction === "jeongpa") {
    if (ctx.faction === "sapa" && ctx.standing < 20)
      return { ok: false, reason: "사파 출신은 평판 +20 이상이어야 정파가 받아준다 (개과천선 증명)" };
    if (ctx.standing < -10)
      return { ok: false, reason: "평판이 너무 나빠 정파 문파가 받아주지 않는다 (평판 -10 이상 필요)" };
  }
  if (sect.faction === "sapa" && ctx.credit < 10)
    return { ok: false, reason: "신용이 너무 낮아 사파 조직이 받아주지 않는다 (신용 10 이상 필요)" };
  if (sect.faction === "magyo" && ctx.faction === "nangin" && ctx.standing > 10)
    return { ok: false, reason: "협객의 이름이 높은 자는 마교가 경계한다 (평판 +10 이하 필요)" };
  return { ok: true, reason: "" };
}

/** 입문 적용 (불변). 진영은 문파 진영으로 바뀐다. */
export function joinSect(state: AffiliationState, sect: SectDef, gameMin: number):
    { state: AffiliationState; faction: SectFaction } {
  return {
    state: { ...state, sectId: sect.id, contribution: 0,
      joinedAtGameMin: gameMin, former: [...state.former] },
    faction: sect.faction,
  };
}

// ---------- 공헌 ----------
/**
 * 의뢰 완료가 문파 공헌으로 이어지는가, 얼마인가.
 * 본거지에서 받은 문파성 의뢰(source sect/magyo/sapa/ally)가 본류이고,
 * 다른 곳에서 한 같은 진영 의뢰는 절반만 인정한다.
 */
export function contributionForQuest(
    quest: { source?: string; scope?: string; originHubId?: string },
    sect: SectDef | null): number {
  if (!sect) return 0;
  const sectSources = ["sect", "magyo", "sapa", "ally"];
  if (!quest.source || !sectSources.includes(quest.source)) return 0;
  const base = quest.scope === "long" ? 30 : quest.scope === "field" ? 20 : 12;
  if (quest.originHubId && isSectHub(sect, quest.originHubId)) return base; // 본거지·분타 전액
  // 본거지 밖: 문파 전서·맹 의뢰처럼 진영이 맞는 일만 절반 인정
  const sourceFaction = quest.source === "sect" || quest.source === "ally"
    ? "jeongpa" : quest.source;
  return sourceFaction === sect.faction ? Math.floor(base / 2) : 0;
}

export interface ContributionResult {
  state: AffiliationState;
  gained: number;
  rankUp: boolean;
  rank: number;
}
/** 공헌도 가산 (불변). 소속이 없으면 아무 일도 없다. */
export function gainContribution(state: AffiliationState, amount: number):
    ContributionResult {
  const before = rankForContribution(state.contribution);
  if (!state.sectId || amount <= 0)
    return { state, gained: 0, rankUp: false, rank: before };
  const next = { ...state, contribution: state.contribution + amount,
    former: [...state.former] };
  const rank = rankForContribution(next.contribution);
  return { state: next, gained: amount, rankUp: rank > before, rank };
}

// ---------- 이탈/파문 ----------
export interface LeaveResult {
  state: AffiliationState;
  faction: PlayerFaction; // 이탈 후 진영 (낭인)
  grudgeGain: number;     // 문파 원한 증가 (sectGrudges[homeHubId]에 더한다)
  standingLoss: number;   // 평판 하락
  creditLoss: number;     // 신용 하락
}
/**
 * 이탈(자발) / 파문(강제)의 대가. 지위가 높을수록 배신의 무게가 크다.
 * 출신 문파를 떠나도 출신 기록(originId)은 남는다.
 */
export function leaveSect(state: AffiliationState, sect: SectDef,
    opts: { expelled?: boolean; gameMin: number }): LeaveResult {
  const rank = rankForContribution(state.contribution);
  const expelled = !!opts.expelled;
  return {
    state: { ...state, sectId: null, contribution: 0, joinedAtGameMin: null,
      former: [...state.former,
        { sectId: sect.id, reason: expelled ? "expel" : "leave",
          gameMin: opts.gameMin }] },
    faction: "nangin",
    grudgeGain: expelled ? 40 + rank * 15 : 15 + rank * 10,
    standingLoss: sect.faction === "jeongpa" ? (expelled ? 15 : 5) : 0,
    creditLoss: sect.faction === "sapa" ? (expelled ? 15 : 5) : 0,
  };
}

// ---------- 세이브 정리 ----------
/** 세이브/외부 입력 정리: 모르는 문파·출신은 버린다 (구버전 호환). */
export function sanitizeAffiliation(raw: unknown, opts: {
  sectIds?: Iterable<string>; originIds?: Iterable<string>;
} = {}): AffiliationState {
  const out = emptyAffiliation();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const sects = opts.sectIds ? new Set(opts.sectIds) : null;
  const origins = opts.originIds ? new Set(opts.originIds) : null;
  const r = raw as Record<string, unknown>;
  if (typeof r.originId === "string" && (!origins || origins.has(r.originId)))
    out.originId = r.originId;
  if (typeof r.sectId === "string" && (!sects || sects.has(r.sectId)))
    out.sectId = r.sectId;
  if (typeof r.contribution === "number" && Number.isFinite(r.contribution))
    out.contribution = Math.max(0, r.contribution);
  if (!out.sectId) out.contribution = 0;
  if (typeof r.joinedAtGameMin === "number" && Number.isFinite(r.joinedAtGameMin))
    out.joinedAtGameMin = r.joinedAtGameMin;
  if (Array.isArray(r.former)) {
    for (const f of r.former as Record<string, unknown>[]) {
      if (!f || typeof f.sectId !== "string") continue;
      if (sects && !sects.has(f.sectId)) continue;
      out.former.push({
        sectId: f.sectId,
        reason: f.reason === "expel" ? "expel" : "leave",
        gameMin: typeof f.gameMin === "number" && Number.isFinite(f.gameMin)
          ? f.gameMin : 0,
      });
    }
  }
  return out;
}
