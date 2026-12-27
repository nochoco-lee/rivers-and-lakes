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
