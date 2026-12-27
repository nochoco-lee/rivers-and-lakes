// levy.js — 사파 거점 징수 (코어 levy.ts 미러 + 게임 연동)
// 녹림 통행료·흑도 자릿세·수로채 강세. 징수꾼에게 값을 내면 하루짜리
// 통행 패와 함께 외곽 출입 허락(sectVisits)이 열린다. 설계 docs/levy.md.
import { S } from "./state.js?v=202612280828";
import { toast } from "./ui.js?v=202612280828";
import { affiliation } from "./sects.js?v=202612280828";
import { makePermit } from "./sect-access.js?v=202612280828";
import { recordLevyIncome } from "./org-vault.js?v=202612280828";

// ---------- 코어 미러 규칙 ----------
export const LEVIES = [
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
export const levyByHub = (hubId) => LEVIES.find((l) => l.hubId === hubId) || null;
export const levyByCollector = (npcId) =>
  LEVIES.find((l) => l.collectorNpcId === npcId) || null;
export const emptyLevyRecord = () => ({
  paidUntilGameMin: 0, lastPaidDay: -1, quoteGold: 0,
  quoteUntilGameMin: 0, refusedAtGameMin: -99999,
});
export const LEVY_PASS_MIN = 1440;
export function levyQuote(def, ctx) {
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
export function levyNegotiation(def, ctx) {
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
export function levyRefusal(ctx) {
  const rec = ctx.record || emptyLevyRecord();
  const repeated = ctx.gameMin - rec.refusedAtGameMin < LEVY_PASS_MIN;
  return repeated
    ? { sectGrudge: 0, creditLoss: 0, repeated: true }
    : { sectGrudge: 2, creditLoss: 1, repeated: false };
}
export function sanitizeLevies(raw) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const def of LEVIES) {
    const v = raw[def.hubId];
    if (typeof v !== "object" || v === null) continue;
    const num = (x, d) =>
      typeof x === "number" && Number.isFinite(x) ? x : d;
    out[def.hubId] = {
      paidUntilGameMin: Math.max(0, num(v.paidUntilGameMin, 0)),
      lastPaidDay: Math.floor(num(v.lastPaidDay, -1)),
      quoteGold: Math.max(0, Math.floor(num(v.quoteGold, 0))),
      quoteUntilGameMin: Math.max(0, num(v.quoteUntilGameMin, 0)),
      refusedAtGameMin: num(v.refusedAtGameMin, -99999),
    };
  }
  return out;
}

// ---------- 게임 상태 연동 ----------
export const levies = () => (S.levies ||= {});
export const levyRecord = (hubId) =>
  (levies()[hubId] ||= emptyLevyRecord());
function levyContext(def) {
  const p = S.player;
  return { faction: S.faction, sectId: affiliation().sectId,
    credit: p.credit || 0, standing: p.standing || 0, gold: p.gold || 0,
    sectGrudge: S.sectGrudges[def.hubId] || 0, gameMin: S.gameMin,
    record: levyRecord(def.hubId) };
}
/** 징수꾼 상호작용 메뉴 (actions.js가 붙인다). 징수꾼 본인에게만. */
export function levyMenuOptions(npc) {
  const def = levyByCollector(npc?.id);
  if (!def || S.locationId !== def.hubId || S.wilderness) return [];
  const p = S.player, rec = levyRecord(def.hubId);
  const q = levyQuote(def, levyContext(def));
  if (q.exempt || q.passActive) {
    const leftH = q.passActive
      ? Math.max(1, Math.round((rec.paidUntilGameMin - S.gameMin) / 60)) : 0;
    return [{ label: `🧾 ${def.name} 확인 (${q.exempt ? "면제" : `${def.passLabel} ${leftH}시간 남음`})`,
      fn: () => toast(`${npc.name}: “${q.reason}. 마당까지는 드시오. ` +
        `안쪽 핵심 구역은 소속원만 들어가오.”`, 4600) }];
  }
  const opts = [{ label: `🧾 ${def.name} ${q.gold}냥을 내고 ${def.passLabel}를 받는다 (하루)`,
    fn: () => {
      const now = levyQuote(def, levyContext(def));
      if (now.exempt || now.passActive) {
        toast(`${npc.name}: “${now.reason}.”`, 3600); return;
      }
      if (p.gold < now.gold) {
        toast(`${npc.name}: “${def.name} ${now.gold}냥이 없으면 패는 없소.” (금화 부족)`, 3800);
        return;
      }
      p.gold -= now.gold;
      recordLevyIncome(def.hubId, now.gold, `${def.name} 징수`); // 조직 금고로 쌓인다
      rec.paidUntilGameMin = S.gameMin + LEVY_PASS_MIN;
      rec.quoteGold = 0; rec.quoteUntilGameMin = 0;
      // 패는 외곽 출입 허락과 같은 효력이다. 더 긴 기존 허락은 줄이지 않는다.
      S.sectVisits = S.sectVisits || {};
      const old = S.sectVisits[def.hubId];
      if (!old || old.expiresAtGameMin < rec.paidUntilGameMin)
        S.sectVisits[def.hubId] = makePermit(def.hubId, "quest", S.gameMin);
      const day = Math.floor(S.gameMin / LEVY_PASS_MIN);
      const creditGain = rec.lastPaidDay === day ? 0 : 1;
      rec.lastPaidDay = day;
      if (creditGain) p.credit = Math.min(100, (p.credit || 0) + 1);
      toast(`🧾 ${def.name} ${now.gold}냥을 냈다. ${def.passLabel}를 받았다 ` +
        `(하루 · 마당까지 출입${creditGain ? " · 신용 +1" : ""})`, 5000);
    } }];
  if (q.canNegotiate)
    opts.push({ label: `🧾 ${def.name} 흥정하기 (신용·평판으로 깎기)`,
      fn: () => {
        const deal = levyNegotiation(def, levyContext(def));
        if (!deal.ok) {
          toast(`${npc.name}: “${deal.reason}. ${deal.gold}냥은 내시오.”`, 4200);
          return;
        }
        rec.quoteGold = deal.gold;
        rec.quoteUntilGameMin = S.gameMin + LEVY_PASS_MIN;
        toast(`${npc.name}: “${deal.reason}. ${deal.gold}냥에 패를 내주겠소.”`, 4600);
      } });
  opts.push({ label: `🧾 ${def.name} 내기를 거부한다`,
    fn: () => {
      const cost = levyRefusal(levyContext(def));
      rec.refusedAtGameMin = S.gameMin;
      if (!cost.repeated) {
        S.sectGrudges[def.hubId] =
          (S.sectGrudges[def.hubId] || 0) + cost.sectGrudge;
        p.credit = Math.max(0, (p.credit || 0) - cost.creditLoss);
      }
      toast(`${npc.name}: “패 없이 마당에 들 생각은 마시오.”` +
        (cost.repeated ? "" : " (원한 +2 · 신용 -1)"), 4400);
    } });
  return opts;
}
