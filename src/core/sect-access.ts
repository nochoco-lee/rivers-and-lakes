// 문파 거점 출입 허락 규칙 (엔진 독립 코어, docs/sect-hub-access.md).
// 사용자 지시 (2026-12-27): "다른 문파 내부에는 같은 정파라도 허락 없이는
// 못 들어가고, 같은 정파끼리는 입구에서 허락은 해주는 게 맞다."
//
// 거점 내부 등급은 레이아웃 구역 종류(zone kind)로 정한다:
// - sect_village / sect_path: 산 아래 마을과 산길. 누구나 오간다 (공개).
// - sect_outer: 산문 안 외곽·객전·연무장. 소속 문파원은 자유, 그 외는
//   산문지기에게 방문 목적을 밝히고 허락(시간 제한)을 받아야 들어간다.
// - sect_core: 본전·장서각·제자 숙소 등 핵심 구역. 소속 문파원만 들어간다.
//   허락받은 손님도 핵심 구역은 제한된다 (전수는 객전·연무장에서 받는다).
// 원수 진영(정↔마)은 기존 적대 규칙(hostility.ts)이 우선한다: 허락 대상이
// 아니며, 위장 중일 때만 낭인으로 오인받아 허락받을 수 있다. 위장이 풀리면
// 허락은 무효가 되고 발견 즉시 적대다.

import type { Faction } from "./types.ts";
import type { HubFaction } from "./hostility.ts";
import { isBloodEnemy } from "./hostility.ts";

export type SectAccessTier = "public" | "guest" | "core";

/** 레이아웃 구역 종류 → 출입 등급. 문파 구역이 아니면 공개로 본다. */
export function zoneKindAccessTier(kind: string | null | undefined): SectAccessTier {
  if (kind === "sect_core") return "core";
  if (kind === "sect_outer") return "guest";
  return "public"; // sect_village, sect_path, 그 외 전부
}

export type VisitPurpose = "quest" | "teaching" | "sightseeing" | "join";

export const VISIT_PURPOSES: Record<VisitPurpose, { label: string; durationMin: number }> = {
  quest: { label: "의뢰·용무", durationMin: 1440 },      // 하루
  teaching: { label: "무공 전수 청하기", durationMin: 720 }, // 반나절
  sightseeing: { label: "구경·참배", durationMin: 360 },    // 6시간
  join: { label: "입문 문의", durationMin: 720 },
};

export interface SectVisitPermit {
  hubId: string;
  purpose: VisitPurpose;
  grantedAtGameMin: number;
  expiresAtGameMin: number;
}

export function makePermit(hubId: string, purpose: VisitPurpose,
  gameMin: number): SectVisitPermit {
  return { hubId, purpose, grantedAtGameMin: gameMin,
    expiresAtGameMin: gameMin + VISIT_PURPOSES[purpose].durationMin };
}

export function permitActive(permit: SectVisitPermit | null | undefined,
  hubId: string, gameMin: number): boolean {
  return !!permit && permit.hubId === hubId && gameMin < permit.expiresAtGameMin;
}

/** 세이브에서 읽은 허락 기록 정리. 깨진 항목·모르는 거점은 걸러 낸다. */
export function sanitizeSectVisits(raw: unknown,
  validHubIds?: string[]): Record<string, SectVisitPermit> {
  const out: Record<string, SectVisitPermit> = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validHubIds ? new Set(validHubIds) : null;
  for (const [hubId, v] of Object.entries(raw as Record<string, unknown>)) {
    if (valid && !valid.has(hubId)) continue;
    if (typeof v !== "object" || v === null) continue;
    const p = v as Partial<SectVisitPermit>;
    if (!p.purpose || !(p.purpose in VISIT_PURPOSES)) continue;
    if (!Number.isFinite(p.grantedAtGameMin) || !Number.isFinite(p.expiresAtGameMin))
      continue;
    if ((p.expiresAtGameMin as number) <= (p.grantedAtGameMin as number)) continue;
    out[hubId] = { hubId, purpose: p.purpose,
      grantedAtGameMin: p.grantedAtGameMin as number,
      expiresAtGameMin: p.expiresAtGameMin as number };
  }
  return out;
}

export type SectRelation =
  | "member"        // 소속 문파원
  | "same_faction"  // 같은 진영 다른 문파 (정파끼리 등)
  | "outsider"      // 낭인·긴장 진영 등 그 외
  | "blood_enemy";  // 정↔마 원수

export interface SectAccessInput {
  playerFaction: Faction;
  hubFaction: HubFaction;
  /** 이 거점 문파의 소속원인가 (진영이 같아도 다른 문파면 false) */
  isMember: boolean;
  tier: SectAccessTier;
  /** 유효한 방문 허락을 받았는가 */
  hasPermit: boolean;
  disguised: boolean;
  /** 이 거점 세력과 쌓인 원한 */
  sectGrudge: number;
}

export interface SectAccessDecision {
  allowed: boolean;
  relation: SectRelation;
  /** none=그대로, ask_gate=산문지기 허락 필요, member_only=소속원 전용, leave=나가야 함 */
  requiredAction: "none" | "ask_gate" | "member_only" | "leave";
  reason: string;
}

export function sectRelation(input: SectAccessInput): SectRelation {
  if (input.isMember) return "member";
  if (isBloodEnemy(input.playerFaction, input.hubFaction) && !input.disguised)
    return "blood_enemy";
  if (input.playerFaction !== "nangin" && input.playerFaction === input.hubFaction)
    return "same_faction";
  return "outsider";
}

/** 지금 이 등급 구역에 있어도 되는가. */
export function sectAccessDecision(input: SectAccessInput): SectAccessDecision {
  const relation = sectRelation(input);
  if (input.tier === "public")
    return { allowed: true, relation, requiredAction: "none",
      reason: "산 아래 마을과 산길은 누구나 오간다" };
  if (relation === "member")
    return { allowed: true, relation, requiredAction: "none",
      reason: "소속 문파원은 자유롭게 출입한다" };
  if (relation === "blood_enemy")
    return { allowed: false, relation, requiredAction: "leave",
      reason: "원수 진영은 허락 대상이 아니다 (발견 즉시 적대)" };
  if (input.sectGrudge >= 25)
    return { allowed: false, relation, requiredAction: "leave",
      reason: "이 문파와 원한이 쌓여 출입이 막혔다" };
  if (input.tier === "core")
    return { allowed: false, relation, requiredAction: "member_only",
      reason: "핵심 구역(본전·장서각·숙소)은 소속 문파원만 들어간다" };
  // 외곽·객전: 허락이 있으면 손님, 없으면 산문에서 허락을 받아야 한다.
  if (input.hasPermit)
    return { allowed: true, relation, requiredAction: "none",
      reason: "산문지기의 허락을 받은 손님이다 (객전·연무장까지)" };
  return { allowed: false, relation, requiredAction: "ask_gate",
    reason: relation === "same_faction"
      ? "같은 진영이라도 산문에서 허락을 받아야 들어간다"
      : "산문지기에게 용무를 밝히고 허락을 받아야 들어간다" };
}

export interface PermitInput extends Omit<SectAccessInput, "tier" | "hasPermit"> {
  purpose: VisitPurpose;
  standing: number;
  credit: number;
  /** 이 거점에서 범죄가 목격·지목돼 알려진 자인가 */
  knownCriminal: boolean;
  /** 같은 진영 다른 문파와 쌓인 원한 (소문) */
  alliedGrudge: number;
}

export interface PermitDecision {
  granted: boolean;
  reason: string;
  durationMin: number;
}

/**
 * 산문지기가 방문 허락을 내주는가.
 * 같은 진영끼리는 원칙적으로 허락한다 (원한·알려진 범죄가 없을 때).
 * 낭인도 평판이 바닥이 아니면 허락한다. 긴장 진영(정파 문파의 사파 등)은
 * 신용이 통행증이다. 전수 목적 허락이 대표 무공 습득 자격을 주지는 않는다 —
 * 문파 무공은 소속·지위 전수 규칙(sects/martial)이 따로 정한다.
 */
export function permitDecision(input: PermitInput): PermitDecision {
  const durationMin = VISIT_PURPOSES[input.purpose].durationMin;
  const deny = (reason: string): PermitDecision => ({ granted: false, reason, durationMin });
  const grant = (reason: string): PermitDecision => ({ granted: true, reason, durationMin });
  const relation = sectRelation({ ...input, tier: "guest", hasPermit: false });
  if (relation === "member") return grant("소속 문파원은 허락이 필요 없다");
  if (relation === "blood_enemy")
    return deny("원수 진영의 자는 산문을 넘을 수 없다");
  if (input.sectGrudge >= 25)
    return deny("본문과 원한이 쌓인 자는 들일 수 없다");
  if (input.alliedGrudge >= 60)
    return deny("같은 진영 문파를 건드렸다는 소문이 돌아 들일 수 없다");
  if (input.knownCriminal && input.standing <= -35)
    return deny("행적이 알려진 자라 산문을 열 수 없다");
  if (relation === "same_faction")
    return grant("같은 진영의 손님이다. 객전과 연무장까지 드시오");
  // 낭인·긴장 진영
  const tense = input.playerFaction !== "nangin" &&
    input.playerFaction !== input.hubFaction;
  if (tense) {
    // 정파 문파의 사파, 사파 본거지의 정파, 마교 본산의 사파 등:
    // 신용이 높으면 거래·용무 손님으로 들이고, 아니면 막는다.
    if (input.credit >= 35 && input.standing > -35)
      return grant("신용을 보고 들이겠소. 객전 밖으로는 나가지 마시오");
    return deny("진영이 다른 자는 신용이 서지 않으면 들일 수 없소");
  }
  if (input.standing <= -55) return deny("악명이 자자해 산문을 열 수 없소");
  if (input.purpose === "teaching" && input.standing < 0)
    return deny("전수를 청하려면 먼저 이름값을 하시오 (평판 부족)");
  return grant("용무를 확인했소. 객전과 연무장까지 드시오");
}

/**
 * 무단 진입(허락 없이 외곽/핵심 구역에 있음)의 경계 격상.
 * 경고 후 유예 시간 안에 허용 구역으로 물러나지 않으면 적대(3)로 오른다.
 * 핵심 구역 침입은 유예가 짧다. 물러나면 경계(1)로 가라앉는다.
 */
export const INTRUSION_GRACE_SEC = { guest: 12, core: 6 } as const;
export function intrusionStage(opts: {
  tier: SectAccessTier;
  allowed: boolean;
  secondsInside: number;
}): 0 | 1 | 2 | 3 {
  if (opts.allowed || opts.tier === "public") return 0;
  const grace = opts.tier === "core" ? INTRUSION_GRACE_SEC.core
    : INTRUSION_GRACE_SEC.guest;
  return opts.secondsInside >= grace ? 3 : 2;
}
// ---------- 문파원/외인 생활 액션 분기 (우선순위 23번) ----------
export type SectLifeAction =
  | "arenaTraining" | "sectMeal" | "sectLodging" | "library"
  | "sectQuest" | "duel" | "teaching";
export interface SectLifeAccess {
  relation: SectRelation;
  tone: "member" | "same_faction_guest" | "guest" | "outsider" | "blood_enemy";
  actions: Record<SectLifeAction, boolean>;
  /** 막힌 액션의 이유 (대사로 드러낸다). 열린 액션은 빈 문자열. */
  reasons: Record<SectLifeAction, string>;
  greeting: string;
}
/**
 * 문파 거점 안에서 소속이 생활 액션을 어떻게 가르는가.
 * 소속원은 사문 일상(연무장 수련·사문 식사·숙소·장서각·문파 의뢰·대련·전수)이
 * 전부 열리고, 허락받은 외인은 객전·연무장 범위(대련·전수 청하기·의뢰 용무·
 * 객전 식사)만 열린다. 숙소와 장서각은 허락이 있어도 소속원 전용이다.
 * 허락 없는 외인은 산 아래 마을 시설만 쓰고, 원수 진영은 전부 막힌다.
 */
export function sectLifeAccess(input: {
  relation: SectRelation; tier: SectAccessTier; hasPermit: boolean;
  purpose?: VisitPurpose | null;
}): SectLifeAccess {
  const { relation, tier, hasPermit, purpose } = input;
  const member = relation === "member";
  const guest = !member && relation !== "blood_enemy" && hasPermit;
  const purposeOk = (list: VisitPurpose[]) =>
    member || (guest && (!purpose || list.includes(purpose)));
  const actions: Record<SectLifeAction, boolean> = {
    arenaTraining: member,
    sectMeal: member || guest,
    sectLodging: member,
    library: member,
    sectQuest: member || purposeOk(["quest", "join"]),
    duel: member || guest,
    teaching: member || purposeOk(["teaching", "join"]),
  };
  const noPermit = "산문 허락 없이는 사문 안쪽 일을 청할 수 없다. 산문지기에게 용무를 밝히시오";
  const memberOnly = "숙소와 장서각은 본문 제자만 드나든다. 손님은 객전과 연무장까지요";
  const blood = "원수 진영의 자와는 말도 섞지 않는다";
  const purposeReason = "허락받은 용무가 아니다. 산문지기에게 목적을 다시 밝히시오";
  const reasonFor = (a: SectLifeAction): string => {
    if (actions[a]) return "";
    if (relation === "blood_enemy") return blood;
    if (a === "sectLodging" || a === "library" || a === "arenaTraining")
      return guest ? memberOnly : noPermit;
    if (guest) return purposeReason;
    return tier === "public"
      ? "그 일은 산문 안에서만 한다. 먼저 산문지기에게 허락을 받으시오"
      : noPermit;
  };
  const reasons = Object.fromEntries(
    (Object.keys(actions) as SectLifeAction[]).map((a) => [a, reasonFor(a)]),
  ) as Record<SectLifeAction, string>;
  const tone = member ? "member"
    : relation === "blood_enemy" ? "blood_enemy"
    : guest && relation === "same_faction" ? "same_faction_guest"
    : guest ? "guest" : "outsider";
  const greeting = member
    ? "사문으로 돌아오셨소. 연무장과 숙소, 장서각은 언제든 쓰시오"
    : relation === "blood_enemy" ? blood
    : guest && relation === "same_faction"
      ? "같은 진영의 손님이시군요. 객전과 연무장까지 드시오. 숙소와 장서각은 본문 제자만 드나듭니다"
    : guest ? "허락받은 손님이시군요. 객전 밖으로는 나가지 마시오"
    : "외인이 산문 안쪽 일을 청하려면 먼저 산문지기에게 허락을 받으시오";
  return { relation, tone, actions, reasons, greeting };
}
