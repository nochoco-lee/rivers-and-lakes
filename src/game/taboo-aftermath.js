// taboo-aftermath.js — 금기 흔적 정화·정파 토벌대 (코어 taboo-aftermath.ts 미러)
// 설계 docs/taboo-aftermath.md. 정화는 몸 흔적만 씻고 목격·소문·원한은
// 남긴다. 토벌대는 목격 소문이 굳은 뒤 예고와 지연을 거쳐 찾아오며,
// 현상금 사냥꾼과 달리 뇌물로 물러나지 않는다.
import { S, checkTitleChange, effMaxHp } from "./state.js?v=202612311300";
import { toast } from "./ui.js?v=202612311300";
import { WORLD_LOCATIONS, martialArtDefs, sectDefs } from "./data.js?v=202612311300";
import { clampStanding, zoneAtPos } from "./rules.js?v=202612311300";
import { advanceGameTime, locationById } from "./map.js?v=202612311300";
import { makeNpc, playerMesh } from "./characters.js?v=202612311300";
import { groundHeight } from "./physics.js?v=202612311300";
import { currentPlayerPower, decideBehavior, npcPower, personalityFor } from "./behavior.js?v=202612311300";
import { playSfx } from "./audio.js?v=202612311300";
import { RECOVER_GRACE_SEC, recoverGraceActive } from "./down-recovery.js?v=202612311300";

// ---------- 코어 미러 규칙 ----------
export const GAME_MIN_PER_DAY = 1440;
export const emptyPurification = () => ({
  lastAtGameMin: null, cooldownUntilGameMin: 0, count: 0,
});
export const PURIFICATION_COOLDOWN_MIN = 3 * GAME_MIN_PER_DAY;
const PURIFY_BASE = {
  pharmacist: { poison: 28, blood: 24, demon: 9 },
  ally_master: { demon: 30, blood: 24, poison: 15 },
};
function traceFloor(entry) {
  if (!entry.seen) return 0;
  const remembered = Math.min(20, 4 + entry.seen * 2);
  const faded = Math.floor(Math.max(0, entry.seenAgeDays || 0) / 7) * 2;
  return Math.max(0, remembered - faded);
}
export function purificationQuote(entries, provider, ctx) {
  const active = entries.filter((e) => e.trace > 0);
  const maxTrace = active.reduce((m, e) => Math.max(m, e.trace), 0);
  const totalSeen = active.reduce((s, e) => s + Math.max(0, e.seen || 0), 0);
  const label = provider === "pharmacist" ? "해독탕·정화약" : "세수경·바른 운기 지도";
  const base = { ok: false, reason: "", provider, label, cost: 0,
    timeMin: provider === "pharmacist" ? 360 : 720,
    maxTrace, maxAfter: maxTrace, totalSeen, reductions: {} };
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
  const reductions = {};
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
export function sanitizePurification(raw) {
  const out = emptyPurification();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  out.lastAtGameMin = num(raw.lastAtGameMin);
  out.cooldownUntilGameMin = Math.max(0, num(raw.cooldownUntilGameMin) || 0);
  out.count = Math.max(0, Math.floor(num(raw.count) || 0));
  return out;
}
export const emptyTabooPursuit = () => ({
  dueGameMin: null, warned: false, count: 0, peakTier: 0,
  lastWitnessAtGameMin: null, lastResolvedAtGameMin: null,
  cooldownUntilGameMin: 0, lastAtonedAtGameMin: null,
  repelledCount: 0, escapedCount: 0, surrenderedCount: 0,
});
export function sanitizeTabooPursuit(raw) {
  const out = emptyTabooPursuit();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  out.dueGameMin = num(raw.dueGameMin);
  out.warned = raw.warned === true && out.dueGameMin !== null;
  out.count = Math.max(0, Math.floor(num(raw.count) || 0));
  out.peakTier = Math.min(3, Math.max(0, Math.floor(num(raw.peakTier) || 0)));
  out.lastWitnessAtGameMin = num(raw.lastWitnessAtGameMin);
  out.lastResolvedAtGameMin = num(raw.lastResolvedAtGameMin);
  out.cooldownUntilGameMin = Math.max(0, num(raw.cooldownUntilGameMin) || 0);
  out.lastAtonedAtGameMin = num(raw.lastAtonedAtGameMin);
  out.repelledCount = Math.max(0, Math.floor(num(raw.repelledCount) || 0));
  out.escapedCount = Math.max(0, Math.floor(num(raw.escapedCount) || 0));
  out.surrenderedCount = Math.max(0, Math.floor(num(raw.surrenderedCount) || 0));
  return out;
}
export function tabooPursuitScore(ctx) {
  if (ctx.totalSeen <= 0) return 0;
  if (ctx.totalSeen === 1 && ctx.maxTrace < 50 && ctx.jeongpaGrudge < 35)
    return Math.min(44, ctx.jeongpaGrudge * 0.5 + ctx.maxTrace * 0.3);
  const score = ctx.jeongpaGrudge * 0.7 + ctx.totalSeen * 14 +
    ctx.maxTrace * 0.45 + Math.max(0, ctx.heat) * 0.25 -
    Math.max(0, ctx.standing) * 0.15;
  return Math.round(score * 10) / 10;
}
export const tabooPursuitTier = (score) =>
  score >= 110 ? 3 : score >= 75 ? 2 : score >= 45 ? 1 : 0;
export const pursuitDelayDays = (tier) => tier >= 3 ? 1.5 : tier === 2 ? 2 : 3;
export const pursuitWarnDays = (tier) => tier >= 3 ? 0.5 : 1;
export function scheduleTabooPursuit(state, tier, gameMin) {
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
  const pulled = Math.max(gameMin + GAME_MIN_PER_DAY / 2,
    Math.min(state.dueGameMin, due));
  const changed = pulled !== state.dueGameMin;
  state.dueGameMin = pulled;
  return { scheduled: true, changed, tier, dueGameMin: pulled };
}
export function tabooPursuitWarning(state, tier, gameMin) {
  if (state.dueGameMin === null || state.warned || tier <= 0) return false;
  if (gameMin < state.dueGameMin - pursuitWarnDays(tier) * GAME_MIN_PER_DAY)
    return false;
  state.warned = true;
  return true;
}
export const tabooPursuitDue = (state, tier, gameMin) =>
  state.dueGameMin !== null && tier > 0 && gameMin >= state.dueGameMin;
export function pursuitProfile(tier) {
  if (tier >= 3) return { count: 4, hp: 180, dmg: 11, speed: 5.1,
    title: "정파 토벌대장", memberTitle: "정파 토벌대원" };
  if (tier === 2) return { count: 3, hp: 150, dmg: 9, speed: 4.9,
    title: "정파 토벌대 선봉", memberTitle: "정파 토벌대원" };
  return { count: 2, hp: 125, dmg: 7, speed: 4.7,
    title: "정파 토벌대 선봉", memberTitle: "정파 토벌대원" };
}
export function pursuitDecision(opts) {
  const personality = personalityFor(opts.seedKey, "hero", {}, "jeongpa");
  const decision = decideBehavior({
    context: "encounter", selfPower: opts.selfPower,
    threatPower: opts.playerPower, distance: 16,
    duty: 0.72 + opts.tier * 0.08,
    crimeSeverity: Math.min(1, 0.45 + opts.tier * 0.15 + opts.maxTrace / 250),
    grudge: 25 + opts.tier * 15,
    playerStanding: opts.standing, playerCredit: opts.credit,
    negotiationValue: 0, escapeChance: 0.65, witnessed: true,
  }, personality);
  if (["attack", "call_help"].includes(decision.action))
    return { action: "attack" };
  if (["flee", "ignore", "prepare_revenge"].includes(decision.action) &&
      opts.tier < 3 && opts.playerPower > opts.selfPower * 1.45)
    return { action: "withdraw" };
  return { action: "demand_atonement" };
}
export function atonementQuote(ctx) {
  const score = tabooPursuitScore(ctx);
  const tier = tabooPursuitTier(score);
  const base = { ok: false, reason: "", cost: 0, timeMin: 720,
    grudgeReduction: 0, heatReduction: 0, standingDelta: 0, traceReduction: 0 };
  if (tier <= 0 && ctx.jeongpaGrudge < 20)
    return { ...base, reason: "토벌 소집이 걸릴 만큼 정파 원한이 쌓이지 않았다" };
  if (ctx.lastAtonedAtGameMin != null &&
      ctx.gameMin - ctx.lastAtonedAtGameMin < 7 * GAME_MIN_PER_DAY)
    return { ...base, reason: "속죄 맹세의 먹물이 마르기도 전에 또 찾아왔다. 일주일은 지나야 한다" };
  let cost = 60 + score * 1.2 + ctx.totalSeen * 15;
  if (ctx.faction === "magyo") cost *= 1.4;
  return { ok: true, reason: "", cost: Math.ceil(cost / 5) * 5,
    timeMin: ctx.faction === "magyo" ? 1440 : 720,
    grudgeReduction: Math.ceil(ctx.jeongpaGrudge * 0.45) + 10,
    heatReduction: 25,
    standingDelta: ctx.faction === "magyo" ? -2 : ctx.faction === "sapa" ? 0 : 4,
    traceReduction: 6 };
}
export function pursuitResolutionEffect(kind, tier) {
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

// ---------- 게임 상태 연동 ----------
export const purificationState = () =>
  (S.tabooPurification ||= emptyPurification());
export const pursuitState = () => (S.tabooPursuit ||= emptyTabooPursuit());
const traceStage = (trace) => trace >= 75 ? "골수" : trace >= 50 ? "깊음" :
  trace >= 25 ? "선명" : trace > 0 ? "옅음" : "없음";
export function tabooTraceEntries() {
  const learned = S.martial?.learned || {};
  return martialArtDefs().filter((art) => art.taboo && learned[art.id])
    .map((art) => {
      const e = learned[art.id];
      return { artId: art.id, kind: art.taboo, trace: e.tabooTrace || 0,
        seen: e.tabooSeen || 0,
        severity: art.sectStage === "advanced" || art.origin === "fortune" ? 3 :
          art.sectStage === "intro" ? 1 : 2,
        seenAgeDays: e.tabooSeenAt === undefined ? 999 :
          Math.max(0, (S.gameMin - e.tabooSeenAt) / GAME_MIN_PER_DAY) };
    }).filter((e) => e.trace > 0 || e.seen > 0);
}
export function pursuitContext() {
  const entries = tabooTraceEntries();
  return {
    jeongpaGrudge: S.factionGrudges.jeongpa || 0,
    totalSeen: entries.reduce((s, e) => s + e.seen, 0),
    maxTrace: entries.reduce((m, e) => Math.max(m, e.trace), 0),
    heat: S.player.heat || 0, standing: S.player.standing || 0,
  };
}
export const currentPursuitTier = () =>
  tabooPursuitTier(tabooPursuitScore(pursuitContext()));
function refreshPursuitSchedule(announce = false) {
  const state = pursuitState(), tier = currentPursuitTier();
  const beforeDue = state.dueGameMin;
  const result = scheduleTabooPursuit(state, tier, S.gameMin);
  if (announce && result.scheduled && beforeDue === null)
    toast(`🗞 소문이 굳었다. 정파 토벌대가 소집됐다는 말이 돈다 ` +
      `(약 ${pursuitDelayDays(tier)}일 뒤 닿을 것이다. 속죄하거나 흔적을 씻어 압력을 낮출 수 있다)`, 6200);
  else if (announce && !result.scheduled && beforeDue !== null && tier <= 0)
    toast("🕊 토벌 압력이 가라앉아 정파 토벌대 소집이 풀렸다. 목격 소문과 원한은 여전히 남는다", 5200);
  return result;
}
/** 금기 목격 직후 martial.js가 호출한다. */
export function noteTabooWitness() {
  pursuitState().lastWitnessAtGameMin = S.gameMin;
  return refreshPursuitSchedule(true);
}
function providerQuote(npc) {
  const provider = npc.job === "pharmacist" ? "pharmacist" :
    npc.job === "ally_master" ? "ally_master" : null;
  if (!provider) return null;
  const loc = S.wilderness ? null : locationById(S.locationId);
  return purificationQuote(tabooTraceEntries(), provider, {
    faction: S.faction, hubFaction: loc?.faction,
    credit: S.player.credit || 0, standing: S.player.standing || 0,
    gameMin: S.gameMin,
    cooldownUntilGameMin: purificationState().cooldownUntilGameMin,
    pursuitTier: currentPursuitTier(),
  });
}
function performPurification(npc) {
  const quote = providerQuote(npc), p = S.player;
  if (!quote) return false;
  if (!quote.ok) { toast(`${npc.name}: “${quote.reason}.”`, 4600); return false; }
  if (p.gold < quote.cost) {
    toast(`${npc.name}: “${quote.label}에는 ${quote.cost}냥이 드오.” (금화 부족)`, 4200);
    return false;
  }
  p.gold -= quote.cost;
  playSfx("coin");
  advanceGameTime(quote.timeMin);
  const learned = S.martial?.learned || {};
  for (const [artId, reduction] of Object.entries(quote.reductions)) {
    const e = learned[artId];
    if (e) e.tabooTrace = Math.max(0, (e.tabooTrace || 0) - reduction);
  }
  const state = purificationState();
  state.lastAtGameMin = S.gameMin;
  state.cooldownUntilGameMin = S.gameMin + PURIFICATION_COOLDOWN_MIN;
  state.count++;
  p.hp = Math.min(effMaxHp(), p.hp + 35);
  p.energy = Math.min(p.maxEnergy || 100, p.energy + 30);
  p.injuryT = 0; p.meditating = false;
  refreshPursuitSchedule(true);
  toast(`🌿 ${quote.label}을 마쳤다. 몸 흔적 ${traceStage(quote.maxTrace)} → ` +
    `${traceStage(quote.maxAfter)} (${Math.round(quote.timeMin / 60)}시간). ` +
    `목격 ${quote.totalSeen}회의 소문과 정파 원한은 그대로 남는다`, 6200);
  return true;
}
/** 약방·무림맹 창구 정화 메뉴. 흔적이 없으면 메뉴 자체가 없다. */
export function tabooPurificationMenuOptions(npc) {
  if (!npc || S.wilderness) return [];
  const quote = providerQuote(npc);
  if (!quote || quote.maxTrace < 5) return [];
  return [{ label: quote.ok
      ? `🌿 금기 흔적 정화 — ${quote.label} (${quote.cost}냥·${Math.round(quote.timeMin / 60)}시간, 흔적 ${traceStage(quote.maxTrace)}→${traceStage(quote.maxAfter)})`
      : `🌿 금기 흔적 정화 — 지금은 불가`,
    fn: () => performPurification(npc) }];
}
function currentAtonementQuote() {
  return atonementQuote({ ...pursuitContext(), faction: S.faction,
    gameMin: S.gameMin,
    lastAtonedAtGameMin: pursuitState().lastAtonedAtGameMin });
}
function applyAtonement(quote) {
  const p = S.player;
  S.factionGrudges.jeongpa = Math.max(0,
    (S.factionGrudges.jeongpa || 0) - quote.grudgeReduction);
  p.heat = Math.max(0, (p.heat || 0) - quote.heatReduction);
  p.standing = clampStanding(p.standing + quote.standingDelta);
  for (const e of Object.values(S.martial?.learned || {}))
    if (e.tabooTrace > 0)
      e.tabooTrace = Math.max(0, e.tabooTrace - quote.traceReduction);
  const state = pursuitState();
  state.lastAtonedAtGameMin = S.gameMin;
  state.cooldownUntilGameMin = Math.max(state.cooldownUntilGameMin,
    S.gameMin + 7 * GAME_MIN_PER_DAY);
  state.dueGameMin = null; state.warned = false;
}
function performAtonement(npc) {
  const quote = currentAtonementQuote(), p = S.player;
  if (!quote.ok) { toast(`${npc.name}: “${quote.reason}.”`, 4600); return false; }
  if (p.gold < quote.cost) {
    toast(`${npc.name}: “속죄금과 피해 보상 ${quote.cost}냥이 있어야 소집을 풀 수 있소.” (금화 부족)`, 4600);
    return false;
  }
  p.gold -= quote.cost;
  playSfx("coin");
  advanceGameTime(quote.timeMin);
  applyAtonement(quote);
  resolveActivePursuit("surrendered", false);
  toast(`🕊 속죄 맹세를 하고 ${quote.cost}냥을 보상했다. 정파 원한 -${quote.grudgeReduction}` +
    ` · 주목도 -${quote.heatReduction}. 목격 기록은 지워지지 않지만 토벌 소집은 풀렸다`, 6200);
  checkTitleChange();
  return true;
}
export function tabooAtonementMenuOptions(npc) {
  if (!npc || S.wilderness ||
      !["ally_master", "officer", "patrol"].includes(npc.job)) return [];
  const ctx = pursuitContext(), tier = currentPursuitTier();
  if (!ctx.totalSeen && ctx.jeongpaGrudge < 20) return [];
  const state = pursuitState();
  const dueText = state.dueGameMin !== null
    ? `약 ${Math.max(0, (state.dueGameMin - S.gameMin) / GAME_MIN_PER_DAY).toFixed(1)}일 뒤 도래`
    : tier > 0 ? "소집 준비 중" : "소집 없음";
  const quote = currentAtonementQuote();
  return [
    { label: `⚖ 정파 토벌 압력 확인 (목격 ${ctx.totalSeen}회·원한 ${Math.round(ctx.jeongpaGrudge)}·${dueText})`,
      fn: () => toast(`${npc.name}: “금기 무공 목격 ${ctx.totalSeen}회, 몸 흔적 ${traceStage(ctx.maxTrace)}, ` +
        `정파 원한 ${Math.round(ctx.jeongpaGrudge)}. ${tier > 0
          ? `토벌대 ${tier}단계가 ${dueText}요. 뇌물로는 물러나지 않소.`
          : "아직 토벌대가 소집될 만큼 소문이 굳지 않았소."}”`, 6200) },
    { label: quote.ok
        ? `🕊 금기 사용 속죄하기 (${quote.cost}냥·${Math.round(quote.timeMin / 60)}시간, 원한 -${quote.grudgeReduction})`
        : "🕊 금기 사용 속죄하기 — 지금은 불가",
      fn: () => performAtonement(npc) },
  ];
}
function resolveActivePursuit(kind, applyEffect = true) {
  const active = S.npcs.filter((n) => n.isTabooPursuit && n.active && !n.dead);
  if (!active.length) return false;
  const tier = Math.max(1, ...active.map((n) => n.pursuitTier || 1));
  for (const n of active) {
    n.pursuitResolved = true; n.hostileT = 0; n.fleeT = Math.max(n.fleeT || 0, 8);
  }
  if (applyEffect) applyResolution(kind, tier);
  return true;
}
function applyResolution(kind, tier) {
  const effect = pursuitResolutionEffect(kind, tier), p = S.player;
  const state = pursuitState();
  S.factionGrudges.jeongpa = Math.max(0,
    (S.factionGrudges.jeongpa || 0) + effect.grudgeDelta);
  p.heat = Math.max(0, (p.heat || 0) + effect.heatDelta);
  p.standing = clampStanding(p.standing + effect.standingDelta);
  state.dueGameMin = null; state.warned = false;
  state.lastResolvedAtGameMin = S.gameMin;
  state.cooldownUntilGameMin = Math.max(state.cooldownUntilGameMin,
    S.gameMin + effect.cooldownDays * GAME_MIN_PER_DAY);
  if (kind === "repelled") state.repelledCount++;
  if (kind === "escaped") state.escapedCount++;
  if (kind === "surrendered") state.surrenderedCount++;
  checkTitleChange();
  return effect;
}
function surrenderToPursuit(npc) {
  const quote = currentAtonementQuote(), p = S.player;
  const tier = npc.pursuitTier || currentPursuitTier() || 1;
  const cost = quote.ok ? quote.cost : 40 * tier;
  if (p.gold < cost) {
    toast(`${npc.name}: “보상금 ${cost}냥도 없이 속죄를 말하지 마라!”`, 4200);
    npc.hostileT = Math.max(npc.hostileT || 0, 20);
    return false;
  }
  p.gold -= cost;
  advanceGameTime(quote.ok ? quote.timeMin : 720);
  if (quote.ok) applyAtonement(quote);
  resolveActivePursuit("surrendered", !quote.ok);
  if (quote.ok) pursuitState().surrenderedCount++;
  toast(`🕊 토벌대 앞에서 금기 사용을 인정하고 ${cost}냥을 보상했다. ` +
    "토벌대는 물러났지만 목격 소문은 남는다", 5600);
  return true;
}
export function tabooPursuitMenuOptions(npc) {
  if (!npc?.isTabooPursuit || npc.pursuitResolved) return [];
  const quote = currentAtonementQuote();
  const cost = quote.ok ? quote.cost : 40 * (npc.pursuitTier || 1);
  return [
    { label: `🕊 속죄하고 보상한다 (${cost}냥, 토벌대 물러남)`,
      fn: () => surrenderToPursuit(npc) },
    { label: "💰 뇌물을 건네 물러나게 한다",
      fn: () => {
        npc.hostileT = Math.max(npc.hostileT || 0, 24);
        toast(`${npc.name}: “정파 토벌대는 돈으로 물러나지 않는다!”`, 4200);
      } },
  ];
}
export function spawnTabooPursuit() {
  const tier = currentPursuitTier();
  if (!tier) return [];
  const profile = pursuitProfile(tier), p = S.player, state = pursuitState();
  state.count++; state.dueGameMin = null; state.warned = false;
  const spawned = [];
  for (let i = 0; i < profile.count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const x = p.pos.x + Math.cos(ang) * 17 + i * 2.5;
    const z = p.pos.z + Math.sin(ang) * 17;
    const y = S.wilderness ? 0 : groundHeight(x, z, 99);
    const npc = makeNpc(`taboo_pursuit_${state.count}_${i}`,
      i === 0 ? profile.title : profile.memberTitle, x, z, 0x31556e,
      "금기 무공을 쓴 자, 정파의 이름으로 묻겠다.", "martial",
      y > 20 ? p.pos.y : y);
    npc.job = "orthodox_pursuit";
    npc.isTabooPursuit = true;
    npc.pursuitTier = tier;
    npc.pursuitResolved = false;
    npc.maxHp = profile.hp - (i ? 15 : 0); npc.hp = npc.maxHp;
    npc.dmg = profile.dmg; npc.combatSpeed = profile.speed;
    npc.personality = personalityFor(npc.id, "hero", {}, "jeongpa");
    spawned.push(npc);
  }
  const lead = spawned[0], ctx = pursuitContext();
  const { action } = pursuitDecision({
    seedKey: lead.id, tier,
    selfPower: spawned.reduce((s, n) => s + npcPower(n), 0),
    playerPower: currentPlayerPower(), standing: p.standing,
    credit: p.credit, maxTrace: ctx.maxTrace,
  });
  if (action === "attack") {
    for (const n of spawned) { n.hostileT = 30; n.pursuitMode = "attack"; }
    toast(`⚔ 정파 토벌대 ${profile.count}명이 나타났다! “금기 무공 목격 ${ctx.totalSeen}회, 순순히 속죄하라!”`, 5600);
  } else if (action === "withdraw") {
    for (const n of spawned) {
      n.pursuitResolved = true; n.fleeT = 8; n.pursuitMode = "withdraw";
    }
    applyResolution("withdrawn", tier);
    toast("👁 정파 토벌대가 전력을 가늠하고 물러났다… 더 강한 소집을 준비할 것이다", 5200);
  } else {
    for (const n of spawned) n.pursuitMode = "demand";
    toast(`⚖ 정파 토벌대 ${profile.count}명이 길을 막았다. “속죄하고 보상하면 오늘은 물러나겠다. 뇌물은 통하지 않는다.” (상호작용)`, 6200);
  }
  return spawned;
}
function insideInn() {
  const p = S.player;
  if (S.wilderness)
    return (S.roadsideSites || []).some((site) =>
      Math.hypot(site.x - p.pos.x, site.z - p.pos.z) < 14);
  return (S.openBuildings || []).some((b) =>
    ["inn", "gisaeng", "restaurant"].includes(b.facility) &&
    p.pos.x > b.minX && p.pos.x < b.maxX &&
    p.pos.z > b.minZ && p.pos.z < b.maxZ &&
    p.pos.y < (b.baseY || 0) + 2.6);
}
function ownSectCore() {
  if (S.wilderness) return false;
  const zone = zoneAtPos(S.player.pos.x, S.player.pos.z);
  if (zone?.kind !== "sect_core") return false;
  const sectId = S.affiliation?.sectId;
  return sectDefs().some((s) => s.id === sectId && s.homeHubId === S.locationId);
}
let aftermathTimer = 0, delayToastedAt = -Infinity;
export function updateTabooAftermath(dt) {
  if (!S.started) return;
  aftermathTimer += dt;
  if (aftermathTimer < 0.5) return;
  aftermathTimer = 0;
  const state = pursuitState(), p = S.player;
  const tier = currentPursuitTier();
  const active = S.npcs.filter((n) => n.isTabooPursuit && n.active && !n.dead);
  const unresolved = active.filter((n) => !n.pursuitResolved && !n.downed);
  for (const n of active)
    if (n.pursuitResolved && n.pos.distanceTo(p.pos) > 48) {
      n.active = false; n.mesh.group.visible = false;
    }
  if (active.length && !unresolved.length &&
      active.some((n) => n.downed || n.dead) &&
      !active.some((n) => n.pursuitResolved)) {
    const effect = applyResolution("repelled",
      Math.max(1, ...active.map((n) => n.pursuitTier || 1)));
    for (const n of active) n.pursuitResolved = true;
    toast(`⚔ 정파 토벌대를 격퇴했다. 하지만 정파 원한 +${effect.grudgeDelta}, ` +
      "더 강한 소집이 준비될 것이다", 5600);
    return;
  }
  if (unresolved.length) {
    if (p.downed && unresolved.some((n) => n.pos.distanceTo(p.pos) < 24)) {
      const cost = Math.min(p.gold, 50 * (unresolved[0].pursuitTier || 1));
      p.gold -= cost;
      advanceGameTime(720);
      p.hp = 35; p.downed = false; p.downT = 0; p.injuryT = 30;
      p.recoverGraceT = RECOVER_GRACE_SEC; p.downRelocate = false;
      playerMesh.group.rotation.z = 0;
      resolveActivePursuit("surrendered", true);
      toast(`⛓ 정파 토벌대에 붙잡혔다. 보상금 ${cost}냥과 반나절의 문초 끝에 풀려났다`, 5600);
      return;
    }
    if (unresolved.every((n) => n.pos.distanceTo(p.pos) > 62)) {
      applyResolution("escaped", unresolved[0].pursuitTier || 1);
      for (const n of unresolved) {
        n.pursuitResolved = true; n.hostileT = 0; n.fleeT = 8;
      }
      toast("🏃 정파 토벌대를 따돌렸다. 소집은 잠시 늦춰지지만 원한은 남는다", 5000);
      return;
    }
    if (recoverGraceActive(p)) return; // 유예 중 토벌대가 다시 붙지 않는다
    for (const n of unresolved) {
      if (n.pursuitMode === "attack")
        n.hostileT = Math.max(n.hostileT || 0, 12);
      else if (n.pursuitMode === "demand" && n.pos.distanceTo(p.pos) > 38) {
        n.pursuitMode = "attack"; n.hostileT = 24;
        toast("⚔ 정파 토벌대: “도망치는가! 잡아라!”", 4200);
      }
    }
    return;
  }
  // 구버전 세이브·거점 이동으로 토벌대가 사라져도 압력이 남아 있으면 다시 소집한다.
  if (tier > 0 && state.dueGameMin === null &&
      S.gameMin >= state.cooldownUntilGameMin)
    refreshPursuitSchedule(false);
  if (tabooPursuitWarning(state, tier, S.gameMin))
    toast(`🗞 소문: 정파 토벌대가 ${tier >= 3 ? "반나절 안에" : "내일쯤"} ` +
      "닿는다고 한다… (무림맹·관아에서 속죄 가능, 약방 정화로 압력 완화 가능)", 6200);
  if (!tabooPursuitDue(state, tier, S.gameMin) || recoverGraceActive(p)) return;
  const delay = (minutes, message) => {
    state.dueGameMin = S.gameMin + minutes;
    if (S.gameMin - delayToastedAt > GAME_MIN_PER_DAY) {
      delayToastedAt = S.gameMin;
      toast(message, 5200);
    }
  };
  if (S.locationId === "magyo_hq" && !S.wilderness) {
    delay(GAME_MIN_PER_DAY,
      "👁 정파 토벌대가 마교 본산 안으로는 들어오지 못하고 밖에서 기다린다…");
    return;
  }
  if (ownSectCore()) {
    delay(720, "👁 정파 토벌대가 사문 핵심 구역 앞에서는 명분을 기다리며 물러서 있다…");
    return;
  }
  if (insideInn()) {
    delay(120, "🏮 정파 토벌대가 객잔 안에서는 난동을 피하고 밖에서 기다린다…");
    return;
  }
  spawnTabooPursuit();
}
export const tabooPursuitInfo = () => ({
  ...pursuitContext(), tier: currentPursuitTier(),
  score: tabooPursuitScore(pursuitContext()), state: pursuitState(),
});
