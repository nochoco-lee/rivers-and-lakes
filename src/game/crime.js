// crime.js — 범죄 동사 확장 + 현상금 (코어 src/core/crime.ts 미러 + 런타임)
// 설계 docs/crime-and-bounty.md. 소매치기·상점 절도·협박/강탈·기물파손·
// 무단침입이 목격/흔적/조사/평판과 연동되고, 악명이 쌓이면 현상금이
// 게시돼 추격자가 예고 소문과 함께 찾아온다. 관아/개방에서 현상금을
// 확인하고 변제하거나 자수할 수 있다.
import { M, S, checkTitleChange, effMaxHp } from "./state.js?v=202612271649";
import { GAME_MIN_PER_DAY, clampStanding, clockOf, isVillain } from "./rules.js?v=202612271649";
import { toast } from "./ui.js?v=202612271649";
import { commitCrime } from "./systems.js?v=202612271649";
import { applyNpcDecision, currentPlayerPower, decideBehavior, decideForNpc, ensurePersonality, npcPower, personalityFor } from "./behavior.js?v=202612271649";
import { grantItem, itemDefs, shopContextForNpc, shopStock } from "./economy.js?v=202612271649";
import { makeNpc } from "./characters.js?v=202612271649";
import { groundHeight } from "./physics.js?v=202612271649";
import { advanceGameTime, locationById } from "./map.js?v=202612271649";
import { currentSectAccess } from "./sect-access.js?v=202612271649";
import { insideRoadsideInn } from "./roadside-inn.js?v=202612271649";
import { playSfx } from "./audio.js?v=202612271649";

// ---------- 코어 미러 규칙 (src/core/crime.ts와 같은 수치·판정) ----------
export const CRIME_TYPES = [
  "TABLE_BROKEN", "VANDALISM", "PICKPOCKET", "THEFT", "SHOPLIFTING",
  "TRESPASS", "EXTORTION", "ASSAULT", "KILLING",
];
export const CRIME_DEFS = {
 "TABLE_BROKEN": {
  "name": "객잔 난동",
  "heat": 8,
  "standingLoss": 6,
  "honorLoss": 2,
  "severity": 0.25,
  "investigationDays": [
   3,
   4
  ],
  "evidenceBaseDays": 3,
  "identifyBase": 0.25,
  "grudge": 10,
  "bountyPoints": 10,
  "creditLoss": 1,
  "debt": 20,
  "theftFamily": false
 },
 "VANDALISM": {
  "name": "기물파손",
  "heat": 10,
  "standingLoss": 7,
  "honorLoss": 4,
  "severity": 0.3,
  "investigationDays": [
   3,
   5
  ],
  "evidenceBaseDays": 4,
  "identifyBase": 0.35,
  "grudge": 10,
  "bountyPoints": 15,
  "creditLoss": 1,
  "debt": 25,
  "theftFamily": false
 },
 "PICKPOCKET": {
  "name": "소매치기",
  "heat": 12,
  "standingLoss": 8,
  "honorLoss": 4,
  "severity": 0.3,
  "investigationDays": [
   3,
   6
  ],
  "evidenceBaseDays": 4,
  "identifyBase": 0.38,
  "grudge": 12,
  "bountyPoints": 18,
  "creditLoss": 2,
  "debt": 0,
  "theftFamily": true
 },
 "THEFT": {
  "name": "절도",
  "heat": 15,
  "standingLoss": 12,
  "honorLoss": 5,
  "severity": 0.4,
  "investigationDays": [
   4,
   7
  ],
  "evidenceBaseDays": 5,
  "identifyBase": 0.4,
  "grudge": 10,
  "bountyPoints": 28,
  "creditLoss": 1,
  "debt": 50,
  "theftFamily": true
 },
 "SHOPLIFTING": {
  "name": "상점 절도",
  "heat": 16,
  "standingLoss": 10,
  "honorLoss": 5,
  "severity": 0.35,
  "investigationDays": [
   4,
   7
  ],
  "evidenceBaseDays": 5,
  "identifyBase": 0.42,
  "grudge": 15,
  "bountyPoints": 24,
  "creditLoss": 2,
  "debt": 0,
  "theftFamily": true
 },
 "TRESPASS": {
  "name": "무단침입",
  "heat": 14,
  "standingLoss": 8,
  "honorLoss": 5,
  "severity": 0.35,
  "investigationDays": [
   3,
   6
  ],
  "evidenceBaseDays": 4,
  "identifyBase": 0.45,
  "grudge": 12,
  "bountyPoints": 20,
  "creditLoss": 1,
  "debt": 0,
  "theftFamily": false
 },
 "EXTORTION": {
  "name": "협박·강탈",
  "heat": 28,
  "standingLoss": 16,
  "honorLoss": 10,
  "severity": 0.6,
  "investigationDays": [
   5,
   9
  ],
  "evidenceBaseDays": 7,
  "identifyBase": 0.6,
  "grudge": 30,
  "bountyPoints": 45,
  "creditLoss": 3,
  "debt": 0,
  "theftFamily": false
 },
 "ASSAULT": {
  "name": "폭행",
  "heat": 30,
  "standingLoss": 20,
  "honorLoss": 10,
  "severity": 0.6,
  "investigationDays": [
   6,
   10
  ],
  "evidenceBaseDays": 7,
  "identifyBase": 0.55,
  "grudge": 25,
  "bountyPoints": 55,
  "creditLoss": 1,
  "debt": 0,
  "theftFamily": false
 },
 "KILLING": {
  "name": "살인",
  "heat": 80,
  "standingLoss": 45,
  "honorLoss": 30,
  "severity": 1,
  "investigationDays": [
   10,
   14
  ],
  "evidenceBaseDays": 10,
  "identifyBase": 0.75,
  "grudge": 60,
  "bountyPoints": 160,
  "creditLoss": 1,
  "debt": 0,
  "theftFamily": false
 }
};
export const crimeDef = (crime) => CRIME_DEFS[crime] ?? CRIME_DEFS.THEFT;

export function factionCrimeModifier(faction) {
  switch (faction) {
    case "jeongpa": return { standingMult: 1.25, creditLossBonus: 0, bountyMult: 1.2 };
    case "sapa": return { standingMult: 0.8, creditLossBonus: 3, bountyMult: 0.9 };
    case "magyo": return { standingMult: 0.6, creditLossBonus: 0, bountyMult: 1.1 };
    default: return { standingMult: 1, creditLossBonus: 0, bountyMult: 1 };
  }
}
export function crimeStandingLoss(crime, faction) {
  return Math.round(crimeDef(crime).standingLoss *
    factionCrimeModifier(faction).standingMult);
}
export function crimeCreditLoss(crime, faction) {
  const def = crimeDef(crime);
  const bonus = (def.theftFamily || crime === "EXTORTION")
    ? factionCrimeModifier(faction).creditLossBonus : 0;
  return def.creditLoss + bonus;
}

export function emptyBounty() {
  return { amount: 0, crimes: {}, postedAtGameMin: null,
    lastCrimeAtGameMin: null, hunterDueGameMin: null, hunterWarned: false,
    hunterCount: 0, surrenderedCount: 0, paidTotal: 0 };
}
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const numOr = (v, fallback) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const numOrNull = (v) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
export function sanitizeBounty(raw) {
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
export const BOUNTY_POST_THRESHOLD = 50;
export const BOUNTY_TIER_BOUNDS = [50, 120, 250];
export function bountyTier(amount) {
  let tier = 0;
  for (const bound of BOUNTY_TIER_BOUNDS) if (amount >= bound) tier++;
  return tier;
}
export const BOUNTY_TIER_NAME = ["없음", "수배", "현상수배", "대마두 수배"];
export function hunterDelayDays(tier) {
  return tier >= 3 ? 0.75 : tier === 2 ? 1.5 : 2.5;
}
export function hunterWarnDays(tier) {
  return tier >= 3 ? 0.5 : 1;
}
export function addCrimeToBounty(bounty, crime, opts) {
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
  if (tier > 0) {
    const due = opts.gameMin + hunterDelayDays(tier) * GAME_MIN_PER_DAY;
    if (bounty.hunterDueGameMin === null || tier > tierBefore)
      bounty.hunterDueGameMin = Math.min(bounty.hunterDueGameMin ?? due, due);
  }
  return { added, amount: bounty.amount, tier, justPosted,
    tierUp: tier > tierBefore && !justPosted, ignored: false };
}
export const BOUNTY_DECAY_PER_DAY = 4;
export function decayBounty(bounty, elapsedGameMin, opts) {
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
export function bountyHunterWarning(bounty, gameMin) {
  if (bounty.hunterDueGameMin === null || bounty.hunterWarned) return false;
  const tier = bountyTier(bounty.amount);
  if (tier === 0) return false;
  if (gameMin < bounty.hunterDueGameMin -
      hunterWarnDays(tier) * GAME_MIN_PER_DAY) return false;
  bounty.hunterWarned = true;
  return true;
}
export function bountyHunterDue(bounty, gameMin) {
  return bounty.hunterDueGameMin !== null &&
    bountyTier(bounty.amount) > 0 && gameMin >= bounty.hunterDueGameMin;
}
export function rescheduleHunter(bounty, gameMin) {
  const tier = bountyTier(bounty.amount);
  bounty.hunterWarned = false;
  bounty.hunterDueGameMin = tier > 0
    ? gameMin + hunterDelayDays(tier) * GAME_MIN_PER_DAY : null;
}
export function hunterProfile(tier) {
  if (tier >= 3) return { count: 2, hp: 170, dmg: 10, speed: 5.0, title: "현상금 사냥꾼" };
  if (tier === 2) return { count: 1, hp: 140, dmg: 8, speed: 4.8, title: "현상금 사냥꾼" };
  return { count: 1, hp: 110, dmg: 7, speed: 4.6, title: "현상금 사냥꾼" };
}
export function hunterDecision(opts) {
  const personality = personalityFor(opts.seedKey, "bounty_hunter", {}, "neutral");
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
    negotiationValue: Math.min(1, opts.playerGold / Math.max(1, opts.amount)),
    escapeChance: 0.75,
    disguised: opts.disguised,
    witnessed: false,
  }, personality);
  return { action: decision.action,
    bribe: Math.max(15, Math.round(opts.amount * 0.3)) };
}
export function bountySettleQuote(bounty, gold, mode, faction) {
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
export function applyBountySettle(bounty, result, mode) {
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
export function bountyPosterLine(bounty) {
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
const clamp01 = (v) =>
  Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
export function pickpocketChance(opts) {
  let p = 0.62;
  p -= opts.victim.caution * 0.3;
  p -= opts.victim.bravery * 0.08;
  if (opts.disguised) p += 0.14;
  if (opts.night) p += 0.1;
  if (opts.victimAlert) p -= 0.25;
  p -= clamp01(-(opts.playerStanding ?? 0) / 100) * 0.15;
  return Math.min(0.92, Math.max(0.08, p));
}
export function pickpocketLoot(job, rand) {
  const base = job === "merchant" || job === "innkeeper" ? 26
    : job === "officer" || job === "patrol" ? 14
    : job === "beggar" ? 2
    : job === "porter" || job === "resident" ? 8 : 12;
  return Math.max(0, Math.round(base * (0.5 + clamp01(rand))));
}
export function shopliftChance(opts) {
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
export function extortionDecision(opts) {
  const decision = decideBehavior({
    context: "encounter",
    selfPower: opts.victimPower,
    threatPower: opts.playerPower,
    distance: 1.5,
    crimeSeverity: CRIME_DEFS.EXTORTION.severity,
    playerStanding: opts.playerStanding,
    playerCredit: opts.playerCredit,
    negotiationValue: clamp01(1 - opts.demand / Math.max(1, opts.victimGold * 2)),
    escapeChance: 0.25, // 코앞에서 협박당하는 중이라 도망칠 틈이 적다
    witnessed: opts.witnessed,
    homeGround: opts.homeGround,
  }, opts.victim);
  const pays = decision.action === "negotiate"
    ? Math.min(opts.demand, opts.victimGold) : 0;
  return { action: decision.action, pays };
}
export function extortionDemand(job) {
  return job === "merchant" || job === "innkeeper" ? 40
    : job === "officer" || job === "patrol" ? 20
    : job === "beggar" ? 3 : 18;
}
export function victimWallet(job) {
  return job === "merchant" || job === "innkeeper" ? 90
    : job === "officer" || job === "patrol" ? 45
    : job === "beggar" ? 5 : 35;
}

// ---------- 런타임 (게임 상태 연동) ----------
/** 현상금 장부 접근. 구버전 세이브/새 게임이면 빈 장부로 시작한다. */
export function bountyState() {
  if (!S.bounty || typeof S.bounty !== "object") S.bounty = emptyBounty();
  return S.bounty;
}
export function resetBounty() { S.bounty = emptyBounty(); return S.bounty; }
const isNight = () => {
  const h = clockOf(S.gameMin).hour;
  return h >= 22 || h < 5;
};
function announceBounty(result) {
  if (result.ignored) return;
  const b = bountyState();
  if (result.justPosted)
    toast(`📜 관아·무림맹에 현상금 게시문이 붙었다! ${bountyPosterLine(b)}. ` +
      `추격자가 예고 소문과 함께 찾아올 것이다 (관아·개방에서 확인/변제/자수)`, 5200);
  else if (result.tierUp)
    toast(`📜 현상금이 올랐다! ${bountyPosterLine(b)}`, 4600);
}
/** 목격된 범죄를 현상금에 반영 (systems.commitCrime에서 호출). */
export function recordWitnessedCrime(crime) {
  const loc = S.wilderness ? null : locationById(S.locationId);
  const result = addCrimeToBounty(bountyState(), crime, {
    faction: S.faction, hubFaction: loc ? loc.faction : null,
    gameMin: S.gameMin,
  });
  announceBounty(result);
  return result;
}
/** 조사 지목된 범죄를 현상금에 반영 (systems.updateTraces에서 호출). */
export function recordIdentifiedCrime(crime) {
  const result = addCrimeToBounty(bountyState(), crime, {
    faction: S.faction, gameMin: S.gameMin,
  });
  announceBounty(result);
  return result;
}

// ---------- 범죄 동사 실행 ----------
const crimeCooldowns = new Map(); // "verb:npcId" -> 다시 가능한 gameMin (런타임)
const onCooldown = (key) => {
  const until = crimeCooldowns.get(key) || 0;
  // 세이브 로드 등으로 게임 시간이 되감기면 쿨다운은 만료로 본다
  return S.gameMin < until && until - S.gameMin <= GAME_MIN_PER_DAY;
};
const setCooldown = (key, min = GAME_MIN_PER_DAY) =>
  crimeCooldowns.set(key, S.gameMin + min);

function victimReaction(n, crime) {
  // 들킨 피해자의 반응도 성격·전력으로 갈린다 (도망/반격/경고/도움 요청)
  const decision = decideForNpc(n, "witnessed_crime", {
    crimeSeverity: CRIME_DEFS[crime].severity, witnessed: true,
    homeGround: false, escapeChance: 0.7,
  });
  applyNpcDecision(n, decision, { hostileSeconds: 10, fleeSeconds: 5 });
  if (decision.action === "call_help") {
    let joined = 0;
    for (const a of S.npcs)
      if (a !== n && a.active && !a.dead && !a.downed &&
          (a.role === "martial" || a.role === "sapa" || a.role === "hero" ||
           a.job === "patrol" || a.job === "officer") &&
          a.pos.distanceTo(n.pos) < 28) { a.hostileT = Math.max(a.hostileT || 0, 10); joined++; }
    if (joined) toast(`${n.name}: “도둑이야! 잡아라!” ${joined}명이 달려온다!`, 3600);
  }
  return decision;
}

/** 소매치기: 성공하면 지갑을 털고, 들키면 피해자가 반응한다. 어느 쪽이든 흔적은 남는다. */
export function attemptPickpocket(n) {
  const p = S.player;
  const key = `pickpocket:${n.id}`;
  if (onCooldown(key)) { toast(`${n.name}의 지갑은 오늘은 더 털 수 없다 (눈치챈 듯하다)`); return false; }
  setCooldown(key);
  const chance = pickpocketChance({
    victim: ensurePersonality(n), disguised: p.disguised, night: isNight(),
    playerStanding: p.standing,
    victimAlert: ["patrol", "officer", "guard"].includes(n.job) || n.role === "hero",
  });
  const success = Math.random() < chance;
  if (success) {
    const loot = pickpocketLoot(n.job, Math.random());
    p.gold += loot;
    playSfx("coin");
    const witnessed = commitCrime("PICKPOCKET", { victim: n });
    toast(witnessed
      ? `🖐 ${n.name}의 지갑에서 ${loot}냥을 챙겼지만, 본 사람이 있다!`
      : `🖐 ${n.name}의 지갑에서 ${loot}냥을 슬쩍했다. 아무도 못 봤다… 흔적은 남았다`, 3800);
  } else {
    n.memories.push(`evt_pickpocket_${++S.eventSeq}`);
    n.disposition = Math.max(-100, n.disposition - 15);
    commitCrime("PICKPOCKET", { victim: n });
    toast(`🖐 ${n.name}이(가) 손목을 붙잡았다! “소매치기다!”`, 3800);
    victimReaction(n, "PICKPOCKET");
  }
  return success;
}

/** 상점 물건 훔치기: 진열품을 하나 집는다. 주인 근무·거리·밤이 성공률을 가른다. */
export function attemptShoplift(n) {
  const p = S.player;
  const ctx = shopContextForNpc(n);
  if (!ctx) { toast(`${n.name}에게는 훔칠 진열품이 없다`); return false; }
  const key = `shoplift:${n.id}`;
  if (onCooldown(key)) { toast("이 가게는 오늘은 경계가 삼엄하다"); return false; }
  const stock = shopStock(itemDefs(), ctx.shop)
    .filter((it) => !it.effect?.manual || Math.random() < 0.3);
  if (!stock.length) { toast("훔칠 만한 물건이 없다"); return false; }
  setCooldown(key);
  const item = stock[Math.floor(Math.random() * stock.length)];
  const chance = shopliftChance({
    ownerPresent: true, ownerDistance: n.pos.distanceTo(p.pos),
    owner: ensurePersonality(n), disguised: p.disguised, night: isNight(),
  });
  const success = Math.random() < chance;
  if (success) {
    grantItem(item.id, 1);
    const witnessed = commitCrime("SHOPLIFTING", { victim: n });
    toast(witnessed
      ? `${item.icon} ${item.name}을(를) 품에 넣었지만, 본 사람이 있다!`
      : `${item.icon} ${item.name}을(를) 슬쩍 품에 넣었다. 아무도 못 봤다… 흔적은 남았다`, 3800);
  } else {
    n.memories.push(`evt_shoplift_${++S.eventSeq}`);
    n.disposition = Math.max(-100, n.disposition - 15);
    commitCrime("SHOPLIFTING", { victim: n });
    toast(`${n.name}: “이 도둑놈이! 내 ${item.name}을(를) 훔치려 해?”`, 3800);
    victimReaction(n, "SHOPLIFTING");
  }
  return success;
}

/** 협박·강탈: 피해자가 성격·전력으로 굴복/도망/반격/거부를 정한다. */
export function attemptExtortion(n) {
  const p = S.player;
  const key = `extortion:${n.id}`;
  if (onCooldown(key)) { toast(`${n.name}은(는) 오늘은 더 협박이 통하지 않는다`); return false; }
  setCooldown(key);
  const demand = extortionDemand(n.job);
  const { action, pays } = extortionDecision({
    victim: ensurePersonality(n), victimPower: npcPower(n),
    playerPower: currentPlayerPower(),
    playerStanding: p.standing, playerCredit: p.credit,
    demand, victimGold: victimWallet(n.job),
    witnessed: S.npcs.some((w) => w !== n && w.active && !w.dead &&
      w.pos.distanceTo(p.pos) <= 12),
  });
  commitCrime("EXTORTION", { victim: n });
  if (action === "negotiate" && pays > 0) {
    p.gold += pays;
    playSfx("coin");
    toast(`💰 ${n.name}: “여, 여기 있소… 제발 살려주시오.” ${pays}냥을 빼앗았다`, 4000);
  } else if (action === "attack" || action === "call_help") {
    n.hostileT = Math.max(n.hostileT || 0, 12);
    toast(`⚔ ${n.name}: “강도 놈이 감히!” 검을 뽑는다`, 3800);
    if (action === "call_help") victimReaction(n, "EXTORTION");
  } else if (action === "flee" || action === "prepare_revenge") {
    n.fleeT = Math.max(n.fleeT || 0, 5);
    toast(`${n.name}이(가) 비명을 지르며 달아난다! 소문이 퍼질 것이다`, 3800);
  } else {
    n.disposition = Math.max(-100, n.disposition - 12);
    toast(`${n.name}: “협박이 통할 것 같소? 물러나시오!” 거부당했다`, 3800);
  }
  return action === "negotiate";
}

/** 기물파손: 공격이 닿는 이름 붙은 건물의 간판·문짝을 부순다 (actions.tryAttack). */
export function tryVandalizeBuilding(fx, fz, inArc) {
  const p = S.player;
  if (S.wilderness) return false;
  for (const b of S.openBuildings || []) {
    if (p.pos.y > (b.baseY || 0) + 2.6) continue;
    // 건물 경계까지의 거리 (안에 있으면 0)
    const dx = Math.max(b.minX - p.pos.x, 0, p.pos.x - b.maxX);
    const dz = Math.max(b.minZ - p.pos.z, 0, p.pos.z - b.maxZ);
    if (Math.hypot(dx, dz) > 1.6) continue;
    if (!inArc(b.x, b.z, Math.max(b.w, b.d))) continue;
    const key = `vandal:${S.locationId}:${b.sign}`;
    if (onCooldown(key)) {
      toast(`${b.sign}의 간판은 이미 부서져 있다`);
      return true;
    }
    setCooldown(key);
    playSfx("tableBreak");
    commitCrime("VANDALISM");
    toast(`💥 ${b.sign}의 간판과 문짝을 부쉈다!`, 3400);
    return true;
  }
  return false;
}

// ---------- 현상금 확인 / 변제 / 자수 ----------
const isBountyDesk = (n) =>
  ["officer", "patrol", "ally_master"].includes(n.job);
const isBeggarInfo = (n) =>
  n.role === "beggar" || ["beggar", "informant"].includes(n.job);

export function bountyInfoText(n) {
  const b = bountyState();
  const tier = bountyTier(b.amount);
  const who = isBeggarInfo(n) ? "개방 정보원" : n.name;
  if (tier === 0)
    return b.amount > 0
      ? `${who}: “게시문은 아직 없소. 다만 소문이 ${Math.round(b.amount)}냥어치 쌓였으니 조심하시오.”`
      : `${who}: “그대 이름으로 붙은 게시문은 없소.”`;
  const days = b.hunterDueGameMin !== null
    ? Math.max(0, (b.hunterDueGameMin - S.gameMin) / GAME_MIN_PER_DAY) : null;
  return `${who}: “${bountyPosterLine(b)}이오.` +
    (days !== null
      ? ` 추격자가 ${days < 1 ? "하루도 안 돼" : `약 ${days.toFixed(1)}일 뒤`} 닿는다는 소문이오.”`
      : "”");
}

/** 변제/자수 실행. viaBeggar면 개방 뒷거래 수수료 10%가 붙고 자수는 안 된다. */
export function settleBounty(mode, viaBeggar = false) {
  const p = S.player, b = bountyState();
  if (viaBeggar && mode === "surrender") {
    toast("개방 정보원: “자수는 관아로 가시오. 우리는 게시문만 내려주오.”");
    return false;
  }
  const quote = bountySettleQuote(b, p.gold, mode, S.faction);
  if (!quote.ok) { toast(quote.reason); return false; }
  let cost = quote.cost;
  if (viaBeggar) {
    cost = Math.ceil(quote.cost * 1.1);
    if (p.gold < cost) {
      toast(`개방 정보원: “수수료까지 ${cost}냥이오. 모자라면 게시문은 그대로요.”`);
      return false;
    }
  }
  p.gold -= cost;
  applyBountySettle(b, quote, mode);
  p.standing = clampStanding(p.standing + quote.standingDelta);
  p.credit = Math.max(0, Math.min(100, p.credit + quote.creditDelta));
  p.heat = Math.max(0, p.heat - 30);
  playSfx("coin");
  if (mode === "surrender") {
    const hours = Math.round(quote.timeSkipMin / 60);
    advanceGameTime(quote.timeSkipMin);
    p.hp = Math.min(effMaxHp(), p.hp + 20);
    toast(`⛓ 자수했다. 벌금 ${cost}냥, ${hours}시간 투옥·노역 끝에 풀려났다. ` +
      `현상금은 사라졌다${quote.standingDelta ? ` (평판 ${quote.standingDelta > 0 ? "+" : ""}${quote.standingDelta})` : ""}` +
      `${quote.creditDelta ? ` (신용 ${quote.creditDelta})` : ""}`, 5200);
  } else {
    toast(quote.cleared
      ? `📜 ${cost}냥을 변제해 현상금 게시문이 내려갔다${viaBeggar ? " (개방 뒷거래)" : ""}. 평판 +${quote.standingDelta}`
      : `📜 ${cost}냥을 변제했다. 남은 현상금 ${Math.round(b.amount)}냥`, 4600);
  }
  checkTitleChange();
  return true;
}

/** NPC 메뉴에 붙는 범죄/현상금 선택지 (actions.tryInteract에서 합친다). */
export function crimeMenuOptions(n) {
  const opts = [];
  const b = bountyState();
  const tier = bountyTier(b.amount);
  if (n.isBountyHunter && !n.hunterResolved) {
    const bribe = Math.max(15, Math.round(b.amount * 0.3));
    opts.push({ label: `💰 뇌물 ${bribe}냥으로 돌려보내기 (현상금은 남는다)`,
      fn: () => bribeHunter(n, bribe) });
    return opts;
  }
  if (isBountyDesk(n) || isBeggarInfo(n)) {
    opts.push({ label: tier > 0
        ? `📜 내 현상금 확인 (${bountyPosterLine(b)})`
        : "📜 내 현상금 게시문 확인",
      fn: () => toast(bountyInfoText(n), 5200) });
    if (tier > 0) {
      const payQuote = bountySettleQuote(b, S.player.gold, "pay", S.faction);
      if (isBeggarInfo(n)) {
        const feeCost = Math.ceil(b.amount * 1.1);
        opts.push({ label: `💰 개방 뒷거래로 게시문 내리기 (${feeCost}냥, 수수료 포함)`,
          fn: () => settleBounty("pay", true) });
      } else {
        opts.push({ label: payQuote.cleared
            ? `💰 현상금 변제하기 (${Math.round(b.amount)}냥 전액)`
            : `💰 현상금 일부 변제하기 (가진 ${S.player.gold}냥 전부)`,
          fn: () => settleBounty("pay") });
        const surQuote = bountySettleQuote(b, S.player.gold, "surrender", S.faction);
        opts.push({ label: `⛓ 자수하기 (벌금 ${surQuote.cost}냥 + 투옥 ${Math.round(surQuote.timeSkipMin / 60)}시간)`,
          fn: () => settleBounty("surrender") });
      }
    }
  }
  const canCrime = !n.roadEventId && !isVillain(n) && !n.isElder &&
    !(S.duel && S.duel.opponent === n) && n.role !== "hero";
  if (canCrime) {
    if (!onCooldown(`pickpocket:${n.id}`))
      opts.push({ label: "🖐 소매치기 시도", fn: () => attemptPickpocket(n) });
    if (shopContextForNpc(n) && !onCooldown(`shoplift:${n.id}`))
      opts.push({ label: "🖐 진열품 훔치기", fn: () => attemptShoplift(n) });
    if (!onCooldown(`extortion:${n.id}`))
      opts.push({ label: `💰 협박해 ${extortionDemand(n.job)}냥 뜯어내기`,
        fn: () => attemptExtortion(n) });
  }
  return opts;
}

// ---------- 추격자 ----------
function bribeHunter(n, bribe) {
  const p = S.player;
  if (p.gold < bribe) {
    toast(`${n.name}: “${bribe}냥도 없으면서 흥정이라니. 목으로 갚아라!”`);
    n.hostileT = Math.max(n.hostileT || 0, 20);
    return false;
  }
  p.gold -= bribe;
  p.credit = Math.max(0, p.credit - 2);
  n.hunterResolved = true;
  n.hostileT = 0; n.fleeT = 8;
  rescheduleHunter(bountyState(), S.gameMin);
  toast(`💰 ${n.name}: “흥, 이번만 눈감아 주지. 게시문은 그대로니 또 올 거다.” ${bribe}냥을 주고 돌려보냈다`, 4600);
  return true;
}

export function spawnBountyHunters() {
  const b = bountyState(), p = S.player;
  const tier = bountyTier(b.amount);
  if (tier === 0) return [];
  const profile = hunterProfile(tier);
  b.hunterCount++;
  const spawned = [];
  for (let i = 0; i < profile.count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const x = p.pos.x + Math.cos(ang) * 16 + i * 3;
    const z = p.pos.z + Math.sin(ang) * 16;
    const y = S.wilderness ? 0 : groundHeight(x, z, 99);
    const hunter = makeNpc(`bounty_hunter_${b.hunterCount}_${i}`,
      profile.title, x, z, 0x3a3a44,
      "현상금이 걸린 놈이 여기 있군.", "martial",
      y > 20 ? p.pos.y : y);
    hunter.job = "bounty_hunter";
    hunter.isBountyHunter = true;
    hunter.maxHp = profile.hp; hunter.hp = profile.hp;
    hunter.dmg = profile.dmg; hunter.combatSpeed = profile.speed;
    hunter.personality = personalityFor(hunter.id, "bounty_hunter");
    spawned.push(hunter);
  }
  const lead = spawned[0];
  const { action, bribe } = hunterDecision({
    seedKey: lead.id, tier, amount: b.amount,
    selfPower: spawned.reduce((s, h) => s + npcPower(h), 0),
    playerPower: currentPlayerPower(),
    playerStanding: p.standing, playerCredit: p.credit,
    playerGold: p.gold, disguised: p.disguised,
  });
  if (action === "attack" || action === "call_help" || action === "demand") {
    for (const h of spawned) h.hostileT = 30;
    toast(`⚔ ${profile.title}이(가) 나타났다! “${Math.round(b.amount)}냥짜리 목이다. 순순히 묶여라!”`, 4600);
  } else if (action === "negotiate") {
    toast(`💰 ${profile.title}: “목값이 ${Math.round(b.amount)}냥이라지. ${bribe}냥이면 오늘은 못 본 척하겠소.” (상호작용: 뇌물)`, 5200);
  } else {
    // 상대가 너무 강하다: 물러나 다음을 기약한다 (일정 앞당겨 재도래)
    for (const h of spawned) { h.hunterResolved = true; h.fleeT = 8; }
    b.hunterWarned = false;
    b.hunterDueGameMin = S.gameMin + hunterDelayDays(tier) * GAME_MIN_PER_DAY / 2;
    toast(`👁 ${profile.title}이(가) 멀리서 지켜보다 물러났다… 더 강한 자를 데려올 것이다`, 4600);
  }
  return spawned;
}

// ---------- 무단침입 감지 ----------
let trespassInsideKey = null;
let lastTrespassAt = -Infinity;
function checkTrespass() {
  const p = S.player;
  if (S.wilderness || p.downed) { trespassInsideKey = null; return; }
  let key = null, label = null;
  const loc = locationById(S.locationId);
  const access = loc ? currentSectAccess(loc) : null;
  if (access && access.violation) {
    key = `sect:${S.locationId}`;
    label = access.tier === "core" ? "핵심 구역" : "허락 없는 구역";
  } else if (isNight()) {
    // 밤에 닫힌 상점·민가에 들어가는 것도 무단침입이다 (객잔·기루 등 밤 영업 제외)
    const b = (S.openBuildings || []).find((bb) =>
      p.pos.x > bb.minX && p.pos.x < bb.maxX &&
      p.pos.z > bb.minZ && p.pos.z < bb.maxZ && p.pos.y < (bb.baseY || 0) + 2.6 &&
      ["shop", "pharmacy", "smithy", "book", "cloth", "silk", "pawn",
       "house", "warehouse", "office", "bureau"].includes(bb.facility));
    if (b) { key = `night:${S.locationId}:${b.sign}`; label = `밤의 ${b.sign}`; }
  }
  if (!key) { trespassInsideKey = null; return; }
  if (trespassInsideKey === key) return; // 이미 기록한 진입
  trespassInsideKey = key;
  if (S.gameMin >= lastTrespassAt && S.gameMin - lastTrespassAt < 720) return; // 반나절 쿨다운
  lastTrespassAt = S.gameMin;
  const guard = S.npcs.find((n) => n.active && !n.dead && !n.downed &&
    (n.job === "guard" || n.job === "patrol" || n.job === "officer"));
  const witnessed = commitCrime("TRESPASS", guard ? { victim: guard } : {});
  toast(witnessed
    ? `🚪 ${label} 무단침입이 발각됐다!`
    : `🚪 ${label}에 몰래 들어왔다. 아무도 못 봤다… 흔적은 남았다`, 3800);
}

// ---------- 매 틱 갱신 (sim.js) ----------
let crimeTimer = 0, crimeElapsedMin = 0, innDelayToasted = false;
export function updateCrime(dt) {
  if (!S.started) return;
  crimeTimer += dt;
  crimeElapsedMin += dt * S.timeScale / 60;
  if (crimeTimer < 0.5) return;
  const elapsed = crimeElapsedMin;
  crimeTimer = 0; crimeElapsedMin = 0;
  const b = bountyState(), p = S.player;
  decayBounty(b, elapsed, { gameMin: S.gameMin, disguised: p.disguised });
  checkTrespass();
  if (bountyHunterWarning(b, S.gameMin))
    toast(`🗞 소문: 현상금 ${Math.round(b.amount)}냥을 노리는 사냥꾼이 ` +
      `${bountyTier(b.amount) >= 3 ? "반나절 안에" : "내일쯤"} 닿는다고 한다… ` +
      `(관아·개방에서 변제/자수 가능)`, 5200);
  // 추격자가 쓰러졌거나 사라졌으면 다음 일정을 잡는다
  const hunters = S.npcs.filter((n) => n.isBountyHunter && n.active && !n.dead);
  const activeHunters = hunters.filter((n) => !n.hunterResolved && !n.downed);
  if (!activeHunters.length &&
      bountyTier(b.amount) > 0 && b.hunterDueGameMin === null)
    rescheduleHunter(b, S.gameMin);
  for (const h of hunters)
    if (h.hunterResolved && h.pos.distanceTo(p.pos) > 45) {
      h.active = false; h.mesh.group.visible = false;
    }
  if (!bountyHunterDue(b, S.gameMin) || p.downed) return;
  if (activeHunters.length) { // 이미 와 있으면 일정만 미룬다
    b.hunterDueGameMin = S.gameMin + 120;
    return;
  }
  if (insideRoadsideInn()) {
    // 객잔 안에서는 습격이 없다 (복수자와 같은 규칙)
    b.hunterDueGameMin = S.gameMin + 120;
    if (!innDelayToasted) {
      innDelayToasted = true;
      toast("🏮 현상금 사냥꾼이 객잔 안으로는 들어오지 못하고 밖에서 기다린다…", 4200);
    }
    return;
  }
  innDelayToasted = false;
  b.hunterDueGameMin = null;
  b.hunterWarned = false;
  spawnBountyHunters();
}
