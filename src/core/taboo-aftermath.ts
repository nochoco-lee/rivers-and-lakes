// 금기 무공 후속 대가: 몸 흔적 정화와 정파 토벌대 추격.
// 설계: docs/taboo-aftermath.md. 목격 자체의 대가는 martial.ts가 만들고,
// 여기서는 그 뒤에 세계가 어떻게 반응하는지만 순수 규칙으로 정한다.
// 핵심 원칙: 정화는 몸 흔적만 씻는다. 목격 횟수·소문·은원·정파 원한은
// 자동으로 사라지지 않으며, 속죄를 거쳐야 토벌 압력이 낮아진다.
import { decideBehavior, personalityFor } from "./behavior.ts";
import type { TabooKind } from "./martial.ts";

export const GAME_MIN_PER_DAY = 1440;

// ---------- 몸 흔적 정화 ----------
export type PurificationProvider = "pharmacist" | "ally_master";
export interface TabooTraceEntry {
  artId: string;
  kind: TabooKind;
  trace: number;
  seen: number;
  severity: number;
  seenAgeDays?: number; // 마지막 목격 뒤 지난 날수 (바닥값이 천천히 식는다)
}
export interface PurificationState {
  lastAtGameMin: number | null;
  cooldownUntilGameMin: number;
  count: number;
}
export const emptyPurification = (): PurificationState => ({
  lastAtGameMin: null, cooldownUntilGameMin: 0, count: 0,
});
export const PURIFICATION_COOLDOWN_MIN = 3 * GAME_MIN_PER_DAY;

export interface PurificationQuote {
  ok: boolean;
  reason: string;
  provider: PurificationProvider;
  label: string;
  cost: number;
  timeMin: number;
  maxTrace: number;
  maxAfter: number;
  totalSeen: number;
  reductions: Record<string, number>;
}
const PURIFY_BASE: Record<PurificationProvider, Record<TabooKind, number>> = {
  // 약방은 해독·혈기 조율이 강하고 마공 흔적은 약하게만 누른다.
  pharmacist: { poison: 28, blood: 24, demon: 9 },
  // 무림맹 창구의 세수·운기 지도는 마공에 강하고 독기는 약방보다 약하다.
  ally_master: { demon: 30, blood: 24, poison: 15 },
};
function traceFloor(entry: TabooTraceEntry): number {
  if (!entry.seen) return 0;
  const remembered = Math.min(20, 4 + entry.seen * 2);
  const faded = Math.floor(Math.max(0, entry.seenAgeDays || 0) / 7) * 2;
  return Math.max(0, remembered - faded);
}
export function purificationQuote(
  entries: TabooTraceEntry[],
  provider: PurificationProvider,
  ctx: {
    faction: string; hubFaction?: string; credit: number; standing: number;
    gameMin: number; cooldownUntilGameMin?: number; pursuitTier?: number;
  },
): PurificationQuote {
  const active = entries.filter((e) => e.trace > 0);
  const maxTrace = active.reduce((m, e) => Math.max(m, e.trace), 0);
  const totalSeen = active.reduce((s, e) => s + Math.max(0, e.seen || 0), 0);
  const label = provider === "pharmacist" ? "해독탕·정화약" : "세수경·바른 운기 지도";
  const base: PurificationQuote = {
    ok: false, reason: "", provider, label, cost: 0,
    timeMin: provider === "pharmacist" ? 360 : 720,
    maxTrace, maxAfter: maxTrace, totalSeen, reductions: {},
  };
  if (maxTrace < 5) return { ...base, reason: "씻어낼 만큼 선명한 금기 흔적이 없다" };
  if ((ctx.cooldownUntilGameMin || 0) > ctx.gameMin) {
    const days = Math.ceil(((ctx.cooldownUntilGameMin || 0) - ctx.gameMin) /
      GAME_MIN_PER_DAY);
    return { ...base, reason: `몸이 아직 약기운과 운기를 받아들이지 못한다 (${days}일 뒤 가능)` };
  }
  if (provider === "ally_master" && ctx.faction === "magyo")
    return { ...base, reason: "무림맹 창구는 마교인의 세수를 받아주지 않는다. 먼저 속죄하거나 약방의 해독을 찾자" };
  if (provider === "ally_master" && (ctx.pursuitTier || 0) > 0)
    return { ...base, reason: "정파 토벌대가 이미 소집됐다. 흔적을 씻기 전에 속죄로 소집을 풀어야 한다" };
  if (provider === "pharmacist" && ctx.hubFaction === "magyo" &&
      active.every((e) => e.kind === "demon"))
    return { ...base, reason: "교내 약방은 마공 흔적을 지우는 일을 맡지 않는다" };

  const depthFactor = maxTrace >= 75 ? 0.8 : maxTrace >= 50 ? 0.9 : 1;
  const reductions: Record<string, number> = {};
  let maxAfter = 0;
  for (const e of active) {
    const wanted = PURIFY_BASE[provider][e.kind] * depthFactor;
    const after = Math.max(traceFloor(e), e.trace - wanted);
    reductions[e.artId] = Math.round((e.trace - after) * 10) / 10;
    maxAfter = Math.max(maxAfter, after);
  }
  const sumTrace = active.reduce((s, e) => s + e.trace, 0);
  const maxSeverity = active.reduce((m, e) => Math.max(m, e.severity || 0), 0);
  const dominant = [...active].sort((a, b) => b.trace - a.trace)[0];
  let cost = 30 + maxTrace * 0.9 + sumTrace * 0.25 + totalSeen * 6 +
    maxSeverity * 8;
  if (provider === "pharmacist" && dominant.kind === "demon") cost *= 1.5;
  if (provider === "ally_master" && dominant.kind === "poison") cost *= 1.25;
  if (provider === "pharmacist" && ctx.faction === "magyo") cost *= 1.35;
  if (provider === "pharmacist" && ctx.faction === "sapa" && ctx.credit >= 50)
    cost *= 0.85;
  if (provider === "ally_master" && ctx.standing >= 45) cost *= 0.85;
  cost = Math.max(20, Math.ceil(cost / 5) * 5);
  return { ...base, ok: true, cost, maxAfter: Math.round(maxAfter * 10) / 10,
    reductions };
}
export function sanitizePurification(raw: unknown): PurificationState {
  const out = emptyPurification();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
  out.lastAtGameMin = num(r.lastAtGameMin);
  out.cooldownUntilGameMin = Math.max(0, num(r.cooldownUntilGameMin) || 0);
  out.count = Math.max(0, Math.floor(num(r.count) || 0));
  return out;
}

// ---------- 정파 토벌대 ----------
export interface TabooPursuitState {
  dueGameMin: number | null;
  warned: boolean;
  count: number;          // 실제로 찾아온 횟수
  peakTier: number;
  lastWitnessAtGameMin: number | null;
  lastResolvedAtGameMin: number | null;
  cooldownUntilGameMin: number;
  lastAtonedAtGameMin: number | null;
  repelledCount: number;
  escapedCount: number;
  surrenderedCount: number;
}
export const emptyTabooPursuit = (): TabooPursuitState => ({
  dueGameMin: null, warned: false, count: 0, peakTier: 0,
  lastWitnessAtGameMin: null, lastResolvedAtGameMin: null,
  cooldownUntilGameMin: 0, lastAtonedAtGameMin: null,
  repelledCount: 0, escapedCount: 0, surrenderedCount: 0,
});
export function sanitizeTabooPursuit(raw: unknown): TabooPursuitState {
  const out = emptyTabooPursuit();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
  out.dueGameMin = num(r.dueGameMin);
  out.warned = r.warned === true && out.dueGameMin !== null;
  out.count = Math.max(0, Math.floor(num(r.count) || 0));
  out.peakTier = Math.min(3, Math.max(0, Math.floor(num(r.peakTier) || 0)));
  out.lastWitnessAtGameMin = num(r.lastWitnessAtGameMin);
  out.lastResolvedAtGameMin = num(r.lastResolvedAtGameMin);
  out.cooldownUntilGameMin = Math.max(0, num(r.cooldownUntilGameMin) || 0);
  out.lastAtonedAtGameMin = num(r.lastAtonedAtGameMin);
  out.repelledCount = Math.max(0, Math.floor(num(r.repelledCount) || 0));
  out.escapedCount = Math.max(0, Math.floor(num(r.escapedCount) || 0));
  out.surrenderedCount = Math.max(0, Math.floor(num(r.surrenderedCount) || 0));
  return out;
}

export interface PursuitContext {
  jeongpaGrudge: number;
  totalSeen: number;
  maxTrace: number;
  heat: number;
  standing: number;
}
/**
 * 토벌 압력. 원한만으로는 움직이지 않는다: 금기 사용이 실제로 목격돼
 * 소문이 굳어야 한다. 한 번의 목격은 대개 눈총과 원한으로 끝나고,
 * 반복 목격·깊은 흔적·높은 주목도가 겹치면 토벌대가 소집된다.
 */
export function tabooPursuitScore(ctx: PursuitContext): number {
  if (ctx.totalSeen <= 0) return 0;
  if (ctx.totalSeen === 1 && ctx.maxTrace < 50 && ctx.jeongpaGrudge < 35)
    return Math.min(44, ctx.jeongpaGrudge * 0.5 + ctx.maxTrace * 0.3);
  const score = ctx.jeongpaGrudge * 0.7 + ctx.totalSeen * 14 +
    ctx.maxTrace * 0.45 + Math.max(0, ctx.heat) * 0.25 -
    Math.max(0, ctx.standing) * 0.15;
  return Math.round(score * 10) / 10;
}
export function tabooPursuitTier(score: number): number {
  return score >= 110 ? 3 : score >= 75 ? 2 : score >= 45 ? 1 : 0;
}
export const pursuitDelayDays = (tier: number) =>
  tier >= 3 ? 1.5 : tier === 2 ? 2 : 3;
export const pursuitWarnDays = (tier: number) => tier >= 3 ? 0.5 : 1;

/** 목격/정화/속죄 뒤 소집 일정을 다시 잡는다. 즉시 출동은 없다. */
export function scheduleTabooPursuit(
  state: TabooPursuitState, tier: number, gameMin: number,
): { scheduled: boolean; changed: boolean; tier: number; dueGameMin: number | null } {
  if (tier <= 0) {
    const changed = state.dueGameMin !== null;
    state.dueGameMin = null; state.warned = false;
    return { scheduled: false, changed, tier, dueGameMin: null };
  }
  state.peakTier = Math.max(state.peakTier, tier);
  if (gameMin < state.cooldownUntilGameMin)
    return { scheduled: false, changed: false, tier, dueGameMin: state.dueGameMin };
  const due = gameMin + pursuitDelayDays(tier) * GAME_MIN_PER_DAY;
  if (state.dueGameMin === null) {
    state.dueGameMin = due; state.warned = false;
    return { scheduled: true, changed: true, tier, dueGameMin: due };
  }
  // 단계가 오르면 일정을 앞당기되, 최소 반나절의 예고는 남긴다.
  const pulled = Math.max(gameMin + GAME_MIN_PER_DAY / 2,
    Math.min(state.dueGameMin, due));
  const changed = pulled !== state.dueGameMin;
  state.dueGameMin = pulled;
  return { scheduled: true, changed, tier, dueGameMin: pulled };
}
export function tabooPursuitWarning(
  state: TabooPursuitState, tier: number, gameMin: number,
): boolean {
  if (state.dueGameMin === null || state.warned || tier <= 0) return false;
  if (gameMin < state.dueGameMin - pursuitWarnDays(tier) * GAME_MIN_PER_DAY)
    return false;
  state.warned = true;
  return true;
}
export const tabooPursuitDue = (
  state: TabooPursuitState, tier: number, gameMin: number,
) => state.dueGameMin !== null && tier > 0 && gameMin >= state.dueGameMin;

export function pursuitProfile(tier: number) {
  if (tier >= 3) return { count: 4, hp: 180, dmg: 11, speed: 5.1,
    title: "정파 토벌대장", memberTitle: "정파 토벌대원" };
  if (tier === 2) return { count: 3, hp: 150, dmg: 9, speed: 4.9,
    title: "정파 토벌대 선봉", memberTitle: "정파 토벌대원" };
  return { count: 2, hp: 125, dmg: 7, speed: 4.7,
    title: "정파 토벌대 선봉", memberTitle: "정파 토벌대원" };
}
/**
 * 토벌대장의 판단. 현상금 사냥꾼과 달리 돈으로 물러나지 않는다.
 * 압도적으로 강하면 속죄를 요구하거나 물러나 더 강한 소집을 준비한다.
 */
export function pursuitDecision(opts: {
  seedKey: string; tier: number; selfPower: number; playerPower: number;
  standing: number; credit: number; maxTrace: number;
}): { action: "attack" | "demand_atonement" | "withdraw" } {
  const personality = personalityFor(opts.seedKey, "hero", {}, "jeongpa");
  const decision = decideBehavior({
    context: "encounter",
    selfPower: opts.selfPower,
    threatPower: opts.playerPower,
    distance: 16,
    duty: 0.72 + opts.tier * 0.08,
    crimeSeverity: Math.min(1, 0.45 + opts.tier * 0.15 + opts.maxTrace / 250),
    grudge: 25 + opts.tier * 15,
    playerStanding: opts.standing,
    playerCredit: opts.credit,
    negotiationValue: 0, // 뇌물은 통하지 않는다
    escapeChance: 0.65,
    witnessed: true,
  }, personality);
  if (["attack", "call_help"].includes(decision.action))
    return { action: "attack" };
  if (["flee", "ignore", "prepare_revenge"].includes(decision.action) &&
      opts.tier < 3 && opts.playerPower > opts.selfPower * 1.45)
    return { action: "withdraw" };
  return { action: "demand_atonement" };
}

export interface AtonementQuote {
  ok: boolean; reason: string; cost: number; timeMin: number;
  grudgeReduction: number; heatReduction: number; standingDelta: number;
  traceReduction: number;
}
export function atonementQuote(ctx: PursuitContext & {
  faction: string; gameMin: number; lastAtonedAtGameMin?: number | null;
}): AtonementQuote {
  const score = tabooPursuitScore(ctx);
  const tier = tabooPursuitTier(score);
  const base: AtonementQuote = { ok: false, reason: "", cost: 0, timeMin: 720,
    grudgeReduction: 0, heatReduction: 0, standingDelta: 0, traceReduction: 0 };
  if (tier <= 0 && ctx.jeongpaGrudge < 20)
    return { ...base, reason: "토벌 소집이 걸릴 만큼 정파 원한이 쌓이지 않았다" };
  if (ctx.lastAtonedAtGameMin != null &&
      ctx.gameMin - ctx.lastAtonedAtGameMin < 7 * GAME_MIN_PER_DAY)
    return { ...base, reason: "속죄 맹세의 먹물이 마르기도 전에 또 찾아왔다. 일주일은 지나야 한다" };
  let cost = 60 + score * 1.2 + ctx.totalSeen * 15;
  if (ctx.faction === "magyo") cost *= 1.4;
  return {
    ok: true, reason: "",
    cost: Math.ceil(cost / 5) * 5,
    timeMin: ctx.faction === "magyo" ? 1440 : 720,
    grudgeReduction: Math.ceil(ctx.jeongpaGrudge * 0.45) + 10,
    heatReduction: 25,
    standingDelta: ctx.faction === "magyo" ? -2 : ctx.faction === "sapa" ? 0 : 4,
    traceReduction: 6,
  };
}
export type PursuitResolution = "repelled" | "escaped" | "surrendered" | "withdrawn";
export function pursuitResolutionEffect(kind: PursuitResolution, tier: number) {
  switch (kind) {
    case "repelled": return { grudgeDelta: 12 * tier, heatDelta: 10,
      standingDelta: -3 * tier, cooldownDays: 5 };
    case "escaped": return { grudgeDelta: 5, heatDelta: 5,
      standingDelta: -1, cooldownDays: 2 };
    case "surrendered": return { grudgeDelta: -Math.ceil(18 + tier * 8),
      heatDelta: -25, standingDelta: 2, cooldownDays: 7 };
    case "withdrawn": return { grudgeDelta: 4, heatDelta: 3,
      standingDelta: 0, cooldownDays: 2 };
  }
}
