// 사파 거점 징수 (녹림 통행료·흑도 자릿세·수로채 강세)
// 설계: docs/levy.md. 길 위 녹림·강 위 수적의 즉석 요구와 달리,
// 거점 관문의 징수꾼은 정해진 값을 받고 하루짜리 통행 패(외곽 출입
// 허락)를 내준다. 소속원은 면제, 같은 사파라도 신용이 서야 깎아 주고,
// 정파는 더 비싸다. 흥정은 신용·평판으로 갈리고, 거부하면 원한이 남는다.
// 게임 미러: src/game/levy.js (하네스 패리티 검사).

export type LevyKind = "toll" | "rent" | "river_tax";
export interface LevyDef {
  hubId: string; sectId: string; kind: LevyKind;
  name: string; collectorNpcId: string; collectorName: string;
  baseGold: number; passLabel: string;
}
export const LEVIES: LevyDef[] = [
  { hubId: "nokrim", sectId: "nokrim", kind: "toll", name: "통행료",
    collectorNpcId: "nokrim_toll", collectorName: "통행료 징수꾼",
    baseGold: 18, passLabel: "산길 통행 패" },
  { hubId: "heukdo", sectId: "heukdo", kind: "rent", name: "자릿세",
    collectorNpcId: "heukdo_toll", collectorName: "자릿세 징수꾼",
    baseGold: 15, passLabel: "골목 자릿세 패" },
  { hubId: "surochae", sectId: "surochae", kind: "river_tax", name: "강세",
    collectorNpcId: "surochae_toll", collectorName: "강세 징수꾼",
    baseGold: 20, passLabel: "강세 통행 패" },
];
export const levyByHub = (hubId: string) =>
  LEVIES.find((l) => l.hubId === hubId) || null;
export const levyByCollector = (npcId: string | undefined) =>
  LEVIES.find((l) => l.collectorNpcId === npcId) || null;

/** 징수 기록. hubId별로 하루 패·흥정·거부를 기억한다 (세이브 포함). */
export interface LevyRecord {
  paidUntilGameMin: number;   // 통행 패 만료 (게임 분)
  lastPaidDay: number;        // 마지막 납부 날짜 (신용 +1 하루 1회)
  quoteGold: number;          // 흥정으로 확정된 값 (0이면 없음)
  quoteUntilGameMin: number;
  refusedAtGameMin: number;   // 마지막 거부 시각 (연속 거부 가중 방지)
}
export type LevyState = Record<string, LevyRecord>;
export const emptyLevyRecord = (): LevyRecord => ({
  paidUntilGameMin: 0, lastPaidDay: -1, quoteGold: 0,
  quoteUntilGameMin: 0, refusedAtGameMin: -99999,
});
export const LEVY_PASS_MIN = 1440; // 하루

export interface LevyContext {
  faction: string; sectId?: string | null;
  credit: number; standing: number; gold: number;
  sectGrudge: number; gameMin: number;
  record?: LevyRecord | null;
}
export interface LevyQuote {
  exempt: boolean; reason: string;
  gold: number;          // 지금 내야 할 값 (면제·패 보유면 0)
  passActive: boolean;
  canNegotiate: boolean;
}
/**
 * 징수 값 산정. 짐이 많을수록(소지금이 많을수록) 조금 더 걷되 상한이 있고,
 * 신용이 서면 깎아 준다. 정파는 사파 땅에서 더 비싸고 마교는 중간이다.
 */
export function levyQuote(def: LevyDef, ctx: LevyContext): LevyQuote {
  const rec = ctx.record || emptyLevyRecord();
  const passActive = rec.paidUntilGameMin > ctx.gameMin;
  if (ctx.sectId === def.sectId)
    return { exempt: true, reason: "소속원은 징수 면제다", gold: 0,
      passActive, canNegotiate: false };
  if (passActive)
    return { exempt: false, reason: "이미 통행 패가 살아 있다", gold: 0,
      passActive, canNegotiate: false };
  if (ctx.faction === "sapa" && ctx.credit >= 50)
    return { exempt: true, reason: "신용이 선 사파는 징수 면제다", gold: 0,
      passActive, canNegotiate: false };
  if (rec.quoteGold > 0 && rec.quoteUntilGameMin > ctx.gameMin)
    return { exempt: false, reason: "흥정으로 정한 값이다",
      gold: rec.quoteGold, passActive, canNegotiate: false };
  let gold = def.baseGold;
  gold += Math.min(12, Math.floor(Math.max(0, ctx.gold) / 100) * 2);
  if (ctx.faction === "jeongpa") gold = Math.round(gold * 1.4);
  else if (ctx.faction === "magyo") gold = Math.round(gold * 1.15);
  else if (ctx.faction === "sapa") gold = Math.round(gold * 0.75);
  if (ctx.credit >= 35) gold = Math.round(gold * 0.8);
  else if (ctx.credit < 10) gold = Math.round(gold * 1.2);
  if (ctx.sectGrudge >= 10) gold = Math.round(gold * 1.25);
  return { exempt: false, reason: "", gold: Math.max(5, gold),
    passActive, canNegotiate: true };
}
/** 흥정 판정: 신용·평판이 높고 원한이 없으면 깎아 준다. */
export function levyNegotiation(def: LevyDef, ctx: LevyContext):
    { ok: boolean; gold: number; reason: string } {
  const q = levyQuote(def, ctx);
  if (q.exempt || q.passActive || !q.canNegotiate)
    return { ok: false, gold: q.gold, reason: q.reason || "흥정할 값이 없다" };
  const score = ctx.credit + Math.max(0, ctx.standing) / 2 - ctx.sectGrudge;
  if (score >= 35)
    return { ok: true, gold: Math.max(5, Math.round(q.gold * 0.7)),
      reason: "신용을 보고 깎아 주겠소" };
  if (score >= 20)
    return { ok: true, gold: Math.max(5, Math.round(q.gold * 0.85)),
      reason: "조금은 깎아 주겠소" };
  return { ok: false, gold: q.gold,
    reason: "신용이 서지 않은 자와는 흥정하지 않소" };
}
/** 거부 대가: 하루에 한 번만 원한·신용이 깎인다 (연속 클릭 가중 방지). */
export function levyRefusal(ctx: LevyContext):
    { sectGrudge: number; creditLoss: number; repeated: boolean } {
  const rec = ctx.record || emptyLevyRecord();
  const repeated = ctx.gameMin - rec.refusedAtGameMin < LEVY_PASS_MIN;
  return repeated
    ? { sectGrudge: 0, creditLoss: 0, repeated: true }
    : { sectGrudge: 2, creditLoss: 1, repeated: false };
}
/** 세이브에서 읽은 징수 기록 정리. 모르는 거점·깨진 값은 버린다. */
export function sanitizeLevies(raw: unknown): LevyState {
  const out: LevyState = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const def of LEVIES) {
    const v = (raw as Record<string, unknown>)[def.hubId];
    if (typeof v !== "object" || v === null) continue;
    const r = v as Partial<LevyRecord>;
    const num = (x: unknown, d: number) =>
      typeof x === "number" && Number.isFinite(x) ? x : d;
    out[def.hubId] = {
      paidUntilGameMin: Math.max(0, num(r.paidUntilGameMin, 0)),
      lastPaidDay: Math.floor(num(r.lastPaidDay, -1)),
      quoteGold: Math.max(0, Math.floor(num(r.quoteGold, 0))),
      quoteUntilGameMin: Math.max(0, num(r.quoteUntilGameMin, 0)),
      refusedAtGameMin: num(r.refusedAtGameMin, -99999),
    };
  }
  return out;
}

// ---------- 표행·행상 NPC 징수 장면 ----------
// 플레이어만 징수당하면 사파 거점의 질서가 숫자로만 보인다. 낮 시간대마다
// 표행/행상 무리가 관문에 들어와 징수꾼과 실제로 흥정하고, 결과는 조직
// 금고·장부에 남는다. 장면 자체(스폰·이동)는 게임 레이어가 맡고, 여기서는
// 언제 어떤 무리가 와서 얼마를 내는지만 결정적으로 판정한다.
export const NPC_LEVY_PERIOD_MIN = 180; // 3게임시간마다 한 번 굴린다
export type NpcLevyVisitorKind = "caravan" | "merchant";
export interface NpcLevyVisitor {
  kind: NpcLevyVisitorKind;
  label: string;
  cargoGold: number;    // 짐 규모(냥 환산)
  escortPower: number;  // 표사 전력. 행상은 낮다
  credit: number;
  faction: "jeongpa" | "sapa" | "neutral";
}
export interface NpcLevyPlan {
  period: number;
  visitor: NpcLevyVisitor;
}
const levyHash = (text: string) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const levyRand = (key: string) => {
  let seed = levyHash(key) || 1;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/**
 * 이번 구간에 징수 장면이 있는가. 낮(7~19시)에만, 구간마다 결정적으로
 * 굴려 같은 세이브·같은 시각에는 같은 무리가 온다. seed는 퀘스트 시드 재사용.
 */
export function npcLevyScenePlan(
  def: LevyDef, gameMin: number, seed = 0,
): NpcLevyPlan | null {
  const hour = Math.floor((Math.max(0, gameMin) % 1440) / 60);
  if (hour < 7 || hour >= 19) return null;
  const period = Math.floor(Math.max(0, gameMin) / NPC_LEVY_PERIOD_MIN);
  const rng = levyRand(`${seed}|npc-levy|${def.hubId}|${period}`);
  if (rng() >= 0.68) return null;
  const caravan = rng() < 0.55;
  const factionRoll = rng();
  const visitor: NpcLevyVisitor = caravan
    ? { kind: "caravan", label: "표행",
        cargoGold: 260 + Math.floor(rng() * 420),
        escortPower: 34 + Math.floor(rng() * 42),
        credit: 15 + Math.floor(rng() * 55),
        faction: factionRoll < 0.45 ? "jeongpa" : factionRoll < 0.65 ? "sapa" : "neutral" }
    : { kind: "merchant", label: "행상",
        cargoGold: 90 + Math.floor(rng() * 220),
        escortPower: 6 + Math.floor(rng() * 16),
        credit: 10 + Math.floor(rng() * 60),
        faction: factionRoll < 0.25 ? "jeongpa" : factionRoll < 0.55 ? "sapa" : "neutral" };
  return { period, visitor };
}
export type NpcLevyOutcome =
  | "exempt" | "paid" | "negotiated" | "standoff_paid" | "refused_left";
export interface NpcLevyDecision {
  outcome: NpcLevyOutcome;
  quoteGold: number;
  paidGold: number;
  reason: string;
}
/**
 * 징수 판정. 짐이 클수록, 정파 표행일수록 비싸고 신용이 서면 깎인다.
 * 표사 전력이 조직 관문 전력보다 훨씬 세면 거부하고 돌아서며, 비슷하면
 * 대치 끝에 조금 깎아 낸다. 행상은 대개 낸다.
 */
export function npcLevyDecision(
  def: LevyDef, visitor: NpcLevyVisitor,
  opts: { orgPower?: number; seedKey?: string } = {},
): NpcLevyDecision {
  if (visitor.faction === "sapa" && visitor.credit >= 50)
    return { outcome: "exempt", quoteGold: 0, paidGold: 0,
      reason: "신용이 선 사파 상단이라 징수 면제다" };
  let quote = def.baseGold * (visitor.kind === "caravan" ? 2.4 : 1.15) +
    Math.min(34, visitor.cargoGold * 0.045);
  if (visitor.faction === "jeongpa") quote *= 1.25;
  else if (visitor.faction === "sapa") quote *= 0.68;
  if (visitor.credit >= 35) quote *= 0.82;
  else if (visitor.credit < 10) quote *= 1.15;
  const quoteGold = Math.max(8, Math.round(quote));
  const orgPower = Math.max(10, opts.orgPower || 46);
  const ratio = visitor.escortPower / orgPower;
  const roll = levyRand(opts.seedKey || `${def.hubId}|${visitor.kind}|${visitor.cargoGold}`)();
  if (ratio >= 1.35 && quoteGold >= 42 && roll < 0.72)
    return { outcome: "refused_left", quoteGold, paidGold: 0,
      reason: "표사들이 길을 막고 서서 값을 거부하고 돌아선다" };
  if (ratio >= 0.92 && quoteGold >= 36) {
    const paidGold = Math.max(8, Math.round(quoteGold * (visitor.credit >= 30 ? 0.72 : 0.85)));
    return { outcome: visitor.credit >= 30 ? "negotiated" : "standoff_paid",
      quoteGold, paidGold,
      reason: visitor.credit >= 30
        ? "신용과 표사 위세를 보고 값을 깎아 준다"
        : "한참 대치한 끝에 조금 깎아 내고 지나간다" };
  }
  if (visitor.credit >= 38 && quoteGold >= 28)
    return { outcome: "negotiated", quoteGold,
      paidGold: Math.max(8, Math.round(quoteGold * 0.78)),
      reason: "단골 신용을 보고 값을 깎아 준다" };
  return { outcome: "paid", quoteGold, paidGold: quoteGold,
    reason: "정해진 값을 내고 패를 받는다" };
}
