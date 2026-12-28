// org-vault.js — 사파 조직 장물 장부·금고 (코어 org-vault.ts 미러 + 런타임)
// 설계 docs/org-vault.md. 징수금·장물 처분이 조직 자금으로 쌓이고,
// 소속·신용·지위로 열람·입금·출금이 갈린다.
import { S, checkTitleChange } from "./state.js?v=202612281038";
import { toast } from "./ui.js?v=202612281038";
import { itemDefById, itemDefs } from "./data.js?v=202612281038";
import { affiliation } from "./sects.js?v=202612281038";
import { commitCrime } from "./systems.js?v=202612281038";
import { playSfx } from "./audio.js?v=202612281038";

// ---------- 코어 미러 규칙 ----------
export const GAME_MIN_PER_DAY = 1440;
export const ORG_VAULTS = [
  { hubId: "nokrim", sectId: "nokrim", orgName: "녹림 산채",
    fenceNpcId: "nokrim_fence",
    keeperNpcIds: ["nokrim_warehouse", "nokrim_steward"],
    collectorNpcId: "nokrim_toll",
    vaultSigns: ["은전 창고"], warehouseSigns: ["장물 창고"],
    initialGold: 420, dailyIncome: 46, dailyUpkeep: 30,
    initialStock: { silk_bolt: 2, animal_hide: 4, wine_bottle: 3, rope: 2 } },
  { hubId: "heukdo", sectId: "heukdo", orgName: "흑도 조직",
    fenceNpcId: "heukdo_fence",
    keeperNpcIds: ["heukdo_steward", "heukdo_npc3"],
    collectorNpcId: "heukdo_toll",
    vaultSigns: ["조직 금고"], warehouseSigns: ["암시장"],
    initialGold: 560, dailyIncome: 58, dailyUpkeep: 38,
    initialStock: { jade_token: 1, silk_bolt: 2, smoke_bomb: 3, wine_bottle: 4 } },
  { hubId: "surochae", sectId: "surochae", orgName: "수로채",
    fenceNpcId: "surochae_fence",
    keeperNpcIds: ["surochae_warehouse", "surochae_steward"],
    collectorNpcId: "surochae_toll",
    vaultSigns: ["은전 창고"], warehouseSigns: ["장물 창고"],
    initialGold: 480, dailyIncome: 52, dailyUpkeep: 34,
    initialStock: { silk_bolt: 3, animal_hide: 3, throwing_knife: 4, rope: 3 } },
];
export const orgVaultByHub = (hubId) =>
  ORG_VAULTS.find((d) => d.hubId === hubId) || null;
export const orgVaultByNpc = (npcId) =>
  ORG_VAULTS.find((d) => d.fenceNpcId === npcId ||
    d.keeperNpcIds.includes(npcId || "")) || null;
export const isOrgFence = (npcId) =>
  ORG_VAULTS.some((d) => d.fenceNpcId === npcId);
export const isOrgKeeper = (npcId) =>
  ORG_VAULTS.some((d) => d.keeperNpcIds.includes(npcId || ""));
export function emptyOrgVault(def, gameMin = 0) {
  return {
    gold: def.initialGold, stock: { ...def.initialStock },
    ledger: [{ gameMin, kind: "settlement", gold: def.initialGold,
      label: "장부 개시 잔액", balance: def.initialGold }],
    lastSettledDay: Math.floor(gameMin / GAME_MIN_PER_DAY),
    withdrawDay: -1, withdrawnGold: 0, withdrawnItems: 0,
    lastTheftDay: -1, lastDepositDay: -1,
    totalLevy: 0, totalFence: 0, totalTheft: 0,
    rewardDebt: 0, totalQuestReward: 0, npcLevyCount: 0,
    lastNpcLevyPeriod: -1,
  };
}
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
export function sanitizeOrgVaults(raw, validItemIds, gameMin = 0) {
  const out = {};
  if (!isObj(raw)) return out;
  const valid = validItemIds ? new Set(validItemIds) : null;
  const num = (v, d = 0) => typeof v === "number" && Number.isFinite(v) ? v : d;
  for (const def of ORG_VAULTS) {
    const v = raw[def.hubId];
    if (!isObj(v)) continue;
    const rec = emptyOrgVault(def, gameMin);
    rec.gold = Math.max(0, Math.floor(num(v.gold, def.initialGold)));
    rec.stock = {};
    if (isObj(v.stock)) for (const [id, n] of Object.entries(v.stock)) {
      if (valid && !valid.has(id)) continue;
      const count = Math.floor(num(n));
      if (count > 0) rec.stock[id] = Math.min(999, count);
    }
    rec.ledger = Array.isArray(v.ledger)
      ? v.ledger.filter(isObj).slice(-40).map((e) => ({
          gameMin: Math.max(0, num(e.gameMin)),
          kind: (["levy", "fence_sell", "fence_buy", "deposit", "withdraw",
            "stock_in", "stock_out", "settlement", "theft",
            "quest_reserve", "quest_refund", "quest_reward"]
            .includes(e.kind) ? e.kind : "settlement"),
          gold: Math.floor(num(e.gold)),
          ...(typeof e.itemId === "string" && (!valid || valid.has(e.itemId))
            ? { itemId: e.itemId } : {}),
          ...(num(e.count) > 0 ? { count: Math.floor(num(e.count)) } : {}),
          label: typeof e.label === "string" ? e.label.slice(0, 80) : "장부 기록",
          balance: Math.max(0, Math.floor(num(e.balance, rec.gold))),
        }))
      : rec.ledger;
    rec.lastSettledDay = Math.floor(num(v.lastSettledDay, rec.lastSettledDay));
    rec.withdrawDay = Math.floor(num(v.withdrawDay, -1));
    rec.withdrawnGold = Math.max(0, Math.floor(num(v.withdrawnGold)));
    rec.withdrawnItems = Math.max(0, Math.floor(num(v.withdrawnItems)));
    rec.lastTheftDay = Math.floor(num(v.lastTheftDay, -1));
    rec.lastDepositDay = Math.floor(num(v.lastDepositDay, -1));
    rec.totalLevy = Math.max(0, Math.floor(num(v.totalLevy)));
    rec.totalFence = Math.max(0, Math.floor(num(v.totalFence)));
    rec.totalTheft = Math.max(0, Math.floor(num(v.totalTheft)));
    rec.rewardDebt = Math.max(0, Math.floor(num(v.rewardDebt)));
    rec.totalQuestReward = Math.max(0, Math.floor(num(v.totalQuestReward)));
    rec.npcLevyCount = Math.max(0, Math.floor(num(v.npcLevyCount)));
    rec.lastNpcLevyPeriod = Math.floor(num(v.lastNpcLevyPeriod, -1));
    out[def.hubId] = rec;
  }
  return out;
}
export function orgAccess(def, ctx) {
  const member = ctx.sectId === def.sectId;
  const trusted = !member && ctx.faction === "sapa" && ctx.credit >= 50 &&
    (ctx.sectGrudge || 0) < 10;
  const guest = !member && !trusted && ctx.credit >= 20 &&
    (ctx.sectGrudge || 0) < 10;
  const contribution = Math.max(0, ctx.contribution || 0);
  const rank = contribution >= 200 ? 3 : contribution >= 90 ? 2 :
    contribution >= 30 ? 1 : 0;
  const withdrawLimit = member ? [30, 80, 180, 400][rank] : 0;
  const itemLimit = member ? [0, 1, 2, 4][rank] : 0;
  return {
    relation: member ? "member" : trusted ? "trusted" : guest ? "guest" : "outsider",
    canViewSummary: member || trusted || guest,
    canViewLedger: member || trusted,
    canDeposit: member || trusted,
    canWithdrawGold: member,
    canWithdrawItem: member && itemLimit > 0,
    withdrawLimit, itemLimit,
    reason: member ? "소속원은 장부와 금고를 다룰 수 있다"
      : trusted ? "신용이 선 사파는 장부 열람과 입금까지만 된다. 출금은 조직원 몫이다"
      : guest ? "손님은 장물전당포에서 요약만 들을 수 있다"
      : "신용이 서지 않은 외인에게 장부를 보이지 않는다",
  };
}
function pushLedger(rec, entry) {
  rec.ledger.push({ ...entry, balance: rec.gold });
  if (rec.ledger.length > 40) rec.ledger.splice(0, rec.ledger.length - 40);
}
export function recordOrgGold(rec, kind, gold, gameMin, label, itemId, count) {
  const applied = gold < 0 ? -Math.min(rec.gold, -gold) : Math.floor(gold);
  rec.gold = Math.max(0, rec.gold + applied);
  if (kind === "levy") rec.totalLevy += Math.max(0, applied);
  if (kind === "fence_sell" || kind === "fence_buy")
    rec.totalFence += Math.abs(applied);
  if (kind === "theft") rec.totalTheft += Math.abs(applied);
  pushLedger(rec, { gameMin, kind, gold: applied, label,
    ...(itemId ? { itemId } : {}), ...(count ? { count } : {}) });
  return applied;
}
export function recordOrgStock(rec, itemId, delta, gameMin, label) {
  const next = (rec.stock[itemId] || 0) + delta;
  if (next < 0) return false;
  if (next === 0) delete rec.stock[itemId];
  else rec.stock[itemId] = Math.min(999, next);
  pushLedger(rec, { gameMin, kind: delta > 0 ? "stock_in" : "stock_out",
    gold: 0, itemId, count: Math.abs(delta), label });
  return true;
}
const hashText = (s) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function settleOrgVault(def, rec, gameMin, itemPrices) {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const days = Math.min(14, Math.max(0, today - rec.lastSettledDay));
  if (!days) return { days: 0, goldDelta: 0, soldItems: 0 };
  let goldDelta = 0, soldItems = 0;
  for (let i = 1; i <= days; i++) {
    const day = rec.lastSettledDay + i;
    const jitter = hashText(`${def.hubId}|${day}`) % 17 - 8;
    let delta = def.dailyIncome + jitter - def.dailyUpkeep;
    const stockIds = Object.keys(rec.stock).filter((id) => rec.stock[id] > 0)
      .sort();
    const sellCount = Math.min(stockIds.length,
      1 + (hashText(`${def.hubId}|sell|${day}`) % 2));
    for (let s = 0; s < sellCount; s++) {
      const id = stockIds[(hashText(`${def.hubId}|${day}|${s}`)) % stockIds.length];
      if (!id || !(rec.stock[id] > 0)) continue;
      rec.stock[id]--;
      if (rec.stock[id] <= 0) delete rec.stock[id];
      delta += Math.max(1, Math.floor((itemPrices[id] || 10) * 0.7));
      soldItems++;
    }
    const applied = delta < 0 ? -Math.min(rec.gold, -delta) : delta;
    rec.gold += applied;
    goldDelta += applied;
  }
  rec.lastSettledDay = today;
  pushLedger(rec, { gameMin, kind: "settlement", gold: goldDelta,
    label: `${days}일 정산 (징수·장사 수입-유지비${soldItems ? `·장물 ${soldItems}점 처분` : ""})` });
  return { days, goldDelta, soldItems };
}
export function orgWithdrawQuote(rec, access, gameMin) {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const usedGold = rec.withdrawDay === today ? rec.withdrawnGold : 0;
  const usedItems = rec.withdrawDay === today ? rec.withdrawnItems : 0;
  return {
    goldLeft: Math.max(0, Math.min(rec.gold, access.withdrawLimit - usedGold)),
    itemsLeft: Math.max(0, access.itemLimit - usedItems),
  };
}
export function orgTheftQuote(rec, gameMin) {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  if (rec.lastTheftDay === today)
    return { ok: false, gold: 0, reason: "금고 자물쇠가 새것으로 바뀌어 있다. 오늘은 더 열 수 없다" };
  if (rec.gold < 20)
    return { ok: false, gold: 0, reason: "금고가 거의 비어 있다" };
  return { ok: true, gold: Math.min(160, Math.max(20, Math.floor(rec.gold * 0.25))),
    reason: "" };
}

export function orgQuestHubId(def) {
  if (def?.orgHubId && orgVaultByHub(def.orgHubId)) return def.orgHubId;
  const org = def?.originHubId ? orgVaultByHub(def.originHubId) : null;
  if (!org) return null;
  if (def.source === "sapa" || def.source === "alley") return org.hubId;
  if (def.giver === org.fenceNpcId || def.giver === org.collectorNpcId ||
      org.keeperNpcIds.includes(def.giver || "")) return org.hubId;
  return null;
}
export function reserveOrgQuestReward(rec, input) {
  const due = Math.max(0, Math.floor(input.gold || 0));
  const reservedGold = Math.min(rec.gold, due);
  if (reservedGold > 0)
    recordOrgGold(rec, "quest_reserve", -reservedGold, input.gameMin,
      `의뢰 보상 예약: ${input.title}`);
  const reservedItems = [], missingItems = [];
  for (const reward of input.items || []) {
    const count = Math.max(0, Math.floor(reward.count || 0));
    if (!count) continue;
    const take = Math.min(rec.stock[reward.item] || 0, count);
    if (take > 0) {
      recordOrgStock(rec, reward.item, -take, input.gameMin,
        `의뢰 보상 예약: ${input.title}`);
      reservedItems.push({ item: reward.item, count: take });
    }
    if (take < count) missingItems.push({ item: reward.item, count: count - take });
  }
  return { reservedGold, shortfallGold: due - reservedGold,
    reservedItems, missingItems };
}
export function refundOrgQuestReward(rec, input) {
  const gold = Math.max(0, Math.floor(input.reservedGold || 0));
  if (gold > 0)
    recordOrgGold(rec, "quest_refund", gold, input.gameMin,
      `의뢰 보상 예약 반환: ${input.title}`);
  for (const reward of input.reservedItems || [])
    if (reward.count > 0)
      recordOrgStock(rec, reward.item, reward.count, input.gameMin,
        `의뢰 보상 예약 반환: ${input.title}`);
  return gold;
}
export function settleOrgQuestReward(rec, input) {
  const due = Math.max(0, Math.floor(input.dueGold || 0));
  const reserved = Math.max(0, Math.floor(input.reservedGold || 0));
  const refundedGold = Math.max(0, reserved - due);
  if (refundedGold > 0)
    recordOrgGold(rec, "quest_refund", refundedGold, input.gameMin,
      `의뢰 보상 예약 초과분 반환: ${input.title}`);
  const fromReserve = Math.min(reserved, due);
  const extraDue = due - fromReserve;
  const extraPaid = Math.min(rec.gold, extraDue);
  if (extraPaid > 0)
    recordOrgGold(rec, "quest_reward", -extraPaid, input.gameMin,
      `의뢰 보상 지급: ${input.title}`);
  const grantedItems = [];
  let itemDebtGold = 0;
  for (const reward of input.missingItems || []) {
    const count = Math.max(0, Math.floor(reward.count || 0));
    if (!count) continue;
    const take = Math.min(rec.stock[reward.item] || 0, count);
    if (take > 0) {
      recordOrgStock(rec, reward.item, -take, input.gameMin,
        `의뢰 보상 지급: ${input.title}`);
      grantedItems.push({ item: reward.item, count: take });
    }
    if (take < count)
      itemDebtGold += Math.max(1, Math.floor(input.itemPrices?.[reward.item] || 10)) *
        (count - take);
  }
  const debtGold = extraDue - extraPaid + itemDebtGold;
  if (debtGold > 0) {
    rec.rewardDebt += debtGold;
    pushLedger(rec, { gameMin: input.gameMin, kind: "quest_reward", gold: 0,
      label: `의뢰 보상 미지급 빚: ${input.title} ${debtGold}냥` });
  }
  const paidGold = fromReserve + extraPaid;
  rec.totalQuestReward += paidGold;
  return { paidGold, debtGold, refundedGold, grantedItems, itemDebtGold };
}
export function claimOrgRewardDebt(rec, gameMin) {
  const paidGold = Math.min(rec.gold, Math.max(0, rec.rewardDebt));
  if (paidGold > 0) {
    recordOrgGold(rec, "quest_reward", -paidGold, gameMin,
      "의뢰 보상 빚 상환");
    rec.rewardDebt -= paidGold;
    rec.totalQuestReward += paidGold;
  }
  return { paidGold, remainingDebt: rec.rewardDebt };
}

export const orgStockCount = (rec) =>
  Object.values(rec.stock).reduce((s, n) => s + n, 0);

// ---------- 게임 상태 연동 ----------
export const orgVaultsState = () => (S.orgVaults ||= {});
const itemPrices = () => Object.fromEntries(
  itemDefs().map((item) => [item.id, item.price]));
export function orgRecord(def) {
  const state = orgVaultsState();
  const rec = state[def.hubId] ||= emptyOrgVault(def, S.gameMin);
  settleOrgVault(def, rec, S.gameMin, itemPrices());
  return rec;
}
function accessHere(def) {
  const aff = affiliation();
  return orgAccess(def, {
    sectId: aff.sectId, faction: S.faction, credit: S.player.credit || 0,
    contribution: aff.contribution || 0,
    sectGrudge: S.sectGrudges[def.hubId] || 0,
  });
}
export function recordLevyIncome(hubId, gold, label) {
  const def = orgVaultByHub(hubId);
  if (!def || gold <= 0) return 0;
  return recordOrgGold(orgRecord(def), "levy", gold, S.gameMin, label);
}

/** 표행·행상 NPC가 낸 징수금도 같은 금고·장부로 들어간다. */
export function recordNpcLevyIncome(hubId, gold, label, period = null) {
  const def = orgVaultByHub(hubId);
  if (!def) return 0;
  const rec = orgRecord(def);
  if (period !== null) rec.lastNpcLevyPeriod = period;
  if (gold <= 0) return 0;
  rec.npcLevyCount++;
  return recordOrgGold(rec, "levy", gold, S.gameMin, label);
}
export const orgNpcLevyPeriodSeen = (hubId, period) => {
  const def = orgVaultByHub(hubId);
  return !!def && orgRecord(def).lastNpcLevyPeriod >= period;
};
export function markOrgNpcLevyPeriod(hubId, period) {
  const def = orgVaultByHub(hubId);
  if (def) orgRecord(def).lastNpcLevyPeriod = Math.max(
    orgRecord(def).lastNpcLevyPeriod, period);
}
/** 조직 의뢰 수락 시 보상 예약 (quests.js). 조직 의뢰가 아니면 null. */
export function reserveOrgQuestRewardFor(def) {
  const hubId = orgQuestHubId(def);
  if (!hubId) return null;
  const org = orgVaultByHub(hubId), rec = orgRecord(org);
  const result = reserveOrgQuestReward(rec, {
    gold: def.reward?.gold || 0, items: def.reward?.items || [],
    gameMin: S.gameMin, title: def.title });
  return { def: org, rec, ...result };
}
export function refundOrgQuestRewardFor(def, prog) {
  const hubId = orgQuestHubId(def);
  if (!hubId || !prog) return null;
  const org = orgVaultByHub(hubId), rec = orgRecord(org);
  const refunded = refundOrgQuestReward(rec, {
    reservedGold: prog.orgReservedGold || 0,
    reservedItems: prog.orgReservedItems || [],
    gameMin: S.gameMin, title: def.title });
  prog.orgReservedGold = 0; prog.orgReservedItems = [];
  return { def: org, rec, refunded };
}
export function settleOrgQuestRewardFor(def, prog, dueGold) {
  const hubId = orgQuestHubId(def);
  if (!hubId) return null;
  const org = orgVaultByHub(hubId), rec = orgRecord(org);
  const result = settleOrgQuestReward(rec, {
    dueGold, reservedGold: prog?.orgReservedGold || 0,
    missingItems: prog?.orgMissingItems || [], itemPrices: itemPrices(),
    gameMin: S.gameMin, title: def.title });
  if (prog) {
    prog.orgReservedGold = 0; prog.orgReservedItems = []; prog.orgMissingItems = [];
  }
  return { def: org, rec, ...result };
}
/** 장물전당포 거래 전 금고 잔액 확인. 조직 돈이 없으면 비싼 장물을 못 산다. */
export function fenceTradeQuote(npc, item, price, side) {
  const def = orgVaultByNpc(npc?.id);
  if (!def || !isOrgFence(npc.id)) return { ok: true, def: null, rec: null };
  const rec = orgRecord(def);
  if (side === "sell" && rec.gold < price)
    return { ok: false, def, rec,
      reason: `${def.orgName} 금고가 비어 ${item.name} 값 ${price}냥을 치를 수 없소 (잔액 ${rec.gold}냥). 내일 정산 뒤 오시오` };
  return { ok: true, def, rec };
}
export function recordFenceTrade(npc, item, price, side) {
  const quote = fenceTradeQuote(npc, item, price, side);
  if (!quote.def || !quote.ok) return false;
  const { def, rec } = quote;
  if (side === "sell") {
    rec.stock[item.id] = Math.min(999, (rec.stock[item.id] || 0) + 1);
    recordOrgGold(rec, "fence_sell", -price, S.gameMin,
      `장물 매입: ${item.name}`, item.id, 1);
  } else {
    if (rec.stock[item.id] > 0) {
      rec.stock[item.id]--;
      if (!rec.stock[item.id]) delete rec.stock[item.id];
    }
    recordOrgGold(rec, "fence_buy", price, S.gameMin,
      `장물 판매: ${item.name}`, item.id, 1);
  }
  return true;
}
function stockText(rec) {
  const entries = Object.entries(rec.stock)
    .map(([id, count]) => ({ def: itemDefById(id), count }))
    .filter((e) => e.def && e.count > 0)
    .sort((a, b) => b.def.price - a.def.price);
  return entries.length
    ? entries.slice(0, 6).map((e) => `${e.def.name} ${e.count}`).join("·")
    : "재고 없음";
}
function ledgerText(def, rec, full) {
  const head = `📒 ${def.orgName} 장부 — 금고 ${rec.gold}냥 · 장물 ${orgStockCount(rec)}점` +
    ` (${stockText(rec)}) · 누적 징수 ${rec.totalLevy}냥 · 장물 거래 ${rec.totalFence}냥` +
    ` · 의뢰 보상 ${rec.totalQuestReward}냥${rec.rewardDebt ? ` · 미지급 빚 ${rec.rewardDebt}냥` : ""}`;
  if (!full) return head;
  const recent = [...rec.ledger].slice(-5).reverse().map((e) =>
    `${e.label} ${e.gold > 0 ? "+" : ""}${e.gold}냥 (잔액 ${e.balance})`);
  return `${head}\n최근 기록: ${recent.join(" / ") || "없음"}`;
}
function rewardDeposit(def, value) {
  const access = accessHere(def), p = S.player;
  const today = Math.floor(S.gameMin / GAME_MIN_PER_DAY), rec = orgRecord(def);
  let text = "";
  if (access.relation === "member") {
    const gain = Math.max(1, Math.floor(value / 25));
    affiliation().contribution += gain;
    text += ` · 공헌 +${gain}`;
  }
  if (rec.lastDepositDay !== today) {
    rec.lastDepositDay = today;
    p.credit = Math.min(100, (p.credit || 0) + 1);
    text += " · 신용 +1";
  }
  return text;
}
function depositGold(def, amount) {
  const access = accessHere(def), p = S.player, rec = orgRecord(def);
  if (!access.canDeposit) { toast(access.reason, 4200); return false; }
  if (p.gold < amount) { toast(`금화가 부족하다 (${amount}냥 필요)`); return false; }
  p.gold -= amount;
  recordOrgGold(rec, "deposit", amount, S.gameMin, "조직 금고 입금");
  playSfx("coin");
  toast(`🏦 ${def.orgName} 금고에 ${amount}냥을 넣었다 (잔액 ${rec.gold}냥${rewardDeposit(def, amount)})`, 4600);
  return true;
}
function withdrawGold(def, amount) {
  const access = accessHere(def), rec = orgRecord(def);
  const quote = orgWithdrawQuote(rec, access, S.gameMin);
  if (!access.canWithdrawGold) { toast(access.reason, 4200); return false; }
  if (amount > quote.goldLeft) {
    toast(`오늘 출금 한도는 ${quote.goldLeft}냥까지다 (지위·잔액 기준)`, 4200);
    return false;
  }
  const today = Math.floor(S.gameMin / GAME_MIN_PER_DAY);
  if (rec.withdrawDay !== today) {
    rec.withdrawDay = today; rec.withdrawnGold = 0; rec.withdrawnItems = 0;
  }
  rec.withdrawnGold += amount;
  recordOrgGold(rec, "withdraw", -amount, S.gameMin, "조직 금고 출금");
  S.player.gold += amount;
  playSfx("coin");
  toast(`🏦 ${def.orgName} 금고에서 ${amount}냥을 꺼냈다 (잔액 ${rec.gold}냥 · 오늘 한도 ${quote.goldLeft - amount}냥 남음)`, 4600);
  return true;
}
function depositItem(def, itemId) {
  const access = accessHere(def), item = itemDefById(itemId), rec = orgRecord(def);
  if (!access.canDeposit || !item) { toast(access.reason, 4200); return false; }
  if (!(S.inventory?.[itemId] > 0)) { toast(`${item.name}이(가) 소지품에 없다`); return false; }
  S.inventory[itemId]--;
  if (!S.inventory[itemId]) delete S.inventory[itemId];
  recordOrgStock(rec, itemId, 1, S.gameMin, `장물 입고: ${item.name}`);
  toast(`📦 ${item.name}을(를) ${def.orgName} 장물 창고에 넣었다${rewardDeposit(def, item.price)}`, 4400);
  return true;
}
function withdrawItem(def, itemId) {
  const access = accessHere(def), item = itemDefById(itemId), rec = orgRecord(def);
  const quote = orgWithdrawQuote(rec, access, S.gameMin);
  if (!access.canWithdrawItem) {
    toast(access.relation === "member"
      ? "장물 출고는 지위가 올라야 한다 (공헌 30부터 하루 1점)"
      : access.reason, 4400);
    return false;
  }
  if (quote.itemsLeft <= 0) { toast("오늘 장물 출고 한도를 다 썼다", 4000); return false; }
  if (!(rec.stock[itemId] > 0) || !item) { toast("창고에 그 물건이 없다"); return false; }
  const today = Math.floor(S.gameMin / GAME_MIN_PER_DAY);
  if (rec.withdrawDay !== today) {
    rec.withdrawDay = today; rec.withdrawnGold = 0; rec.withdrawnItems = 0;
  }
  rec.withdrawnItems++;
  recordOrgStock(rec, itemId, -1, S.gameMin, `장물 출고: ${item.name}`);
  S.inventory ||= {};
  S.inventory[itemId] = (S.inventory[itemId] || 0) + 1;
  toast(`📦 ${def.orgName} 창고에서 ${item.name}을(를) 꺼냈다 (오늘 ${quote.itemsLeft - 1}점 남음)`, 4400);
  return true;
}
function stealVault(def, buildingSign) {
  const rec = orgRecord(def), quote = orgTheftQuote(rec, S.gameMin), p = S.player;
  if (!quote.ok) { toast(`${buildingSign}: ${quote.reason}`, 4200); return false; }
  rec.lastTheftDay = Math.floor(S.gameMin / GAME_MIN_PER_DAY);
  const applied = recordOrgGold(rec, "theft", -quote.gold, S.gameMin,
    "금고 도난 (범인 미상)");
  const stolen = Math.abs(applied);
  p.gold += stolen;
  let itemText = "";
  const stock = Object.entries(rec.stock)
    .map(([id, count]) => ({ def: itemDefById(id), count }))
    .filter((e) => e.def && e.count > 0)
    .sort((a, b) => b.def.price - a.def.price);
  if (stock.length && stolen < 80) {
    const item = stock[0].def;
    rec.stock[item.id]--;
    if (!rec.stock[item.id]) delete rec.stock[item.id];
    S.inventory ||= {};
    S.inventory[item.id] = (S.inventory[item.id] || 0) + 1;
    itemText = ` · ${item.name} 1점`;
  }
  const victim = S.npcs.find((n) => n.active && !n.dead && !n.downed &&
    (def.keeperNpcIds.includes(n.id) || n.job === "guard"));
  const witnessed = commitCrime("THEFT", victim ? { victim } : {});
  if (witnessed) {
    S.sectGrudges[def.hubId] = (S.sectGrudges[def.hubId] || 0) + 18;
    S.factionGrudges.sapa = (S.factionGrudges.sapa || 0) + 8;
    p.credit = Math.max(0, (p.credit || 0) - 8);
    for (const n of S.npcs)
      if (n.active && !n.dead && !n.downed && n.role === "sapa" &&
          n.pos.distanceTo(p.pos) < 30)
        n.hostileT = Math.max(n.hostileT || 0, 16);
    toast(`💰 ${def.orgName} 금고에서 ${stolen}냥${itemText}을 챙겼지만 발각됐다! 조직 원한 +18 · 신용 -8`, 5600);
  } else {
    toast(`💰 ${def.orgName} 금고에서 ${stolen}냥${itemText}을 챙겼다. 장부에는 도난만 남고, 흔적이 조사를 부를 것이다`, 5600);
  }
  checkTitleChange();
  return true;
}
function orgMenuOptions(def, source, showMenu) {
  const rec = orgRecord(def), access = accessHere(def), p = S.player;
  const opts = [];
  const atFence = source?.id === def.fenceNpcId;
  opts.push({ label: access.canViewLedger
      ? `📒 장물 장부 열람 (금고 ${rec.gold}냥·장물 ${orgStockCount(rec)}점)`
      : access.canViewSummary
        ? `📒 장물 장부 요약 듣기 (금고 ${rec.gold}냥·장물 ${orgStockCount(rec)}점)`
        : "📒 장물 장부 열람 — 신용 부족",
    fn: () => toast(access.canViewSummary
      ? ledgerText(def, rec, access.canViewLedger)
      : `${source?.name || def.orgName}: “${access.reason}.”`, 7200) });
  if (rec.rewardDebt > 0)
    opts.push({ label: `📜 의뢰 보상 빚 ${rec.rewardDebt}냥 청구 (금고 ${rec.gold}냥)`,
      fn: () => {
        const claim = claimOrgRewardDebt(rec, S.gameMin);
        if (!claim.paidGold) {
          toast(`${def.orgName} 금고가 비어 의뢰 보상 빚 ${rec.rewardDebt}냥을 아직 못 치른다. 징수·정산 뒤 다시 오시오`, 5200);
          return;
        }
        S.player.gold += claim.paidGold;
        playSfx("coin");
        toast(`📜 ${def.orgName}에서 의뢰 보상 빚 ${claim.paidGold}냥을 받았다` +
          (claim.remainingDebt ? ` (남은 빚 ${claim.remainingDebt}냥)` : " (빚 청산)"), 5200);
      } });
  if (access.canDeposit) {
    for (const amount of [20, 50, 100].filter((n) => p.gold >= n))
      opts.push({ label: `🏦 조직 금고에 ${amount}냥 입금`,
        fn: () => depositGold(def, amount) });
    opts.push({ label: "📦 소지품을 장물 창고에 입고",
      fn: () => {
        const items = Object.entries(S.inventory || {})
          .map(([id, count]) => ({ def: itemDefById(id), count }))
          .filter((e) => e.def && e.count > 0)
          .sort((a, b) => b.def.price - a.def.price).slice(0, 24);
        showMenu(`${def.orgName} 장물 창고 — 무엇을 넣겠소?`,
          items.length ? items.map((e) => ({
            label: `📦 ${e.def.icon} ${e.def.name} 1점 입고 (소지 ${e.count})`,
            fn: () => depositItem(def, e.def.id),
          })) : [{ label: "넣을 소지품이 없다", fn: () => {} }]);
      } });
  }
  if (!atFence && access.canWithdrawGold) {
    const quote = orgWithdrawQuote(rec, access, S.gameMin);
    for (const amount of [...new Set([20, 50, 100, quote.goldLeft])]
        .filter((n) => n > 0 && n <= quote.goldLeft))
      opts.push({ label: `🏦 조직 금고에서 ${amount}냥 출금 (오늘 한도 ${quote.goldLeft}냥)`,
        fn: () => withdrawGold(def, amount) });
    if (access.canWithdrawItem)
      opts.push({ label: `📦 장물 창고에서 출고 (오늘 ${quote.itemsLeft}점 가능)`,
        fn: () => {
          const items = Object.entries(rec.stock)
            .map(([id, count]) => ({ def: itemDefById(id), count }))
            .filter((e) => e.def && e.count > 0)
            .sort((a, b) => b.def.price - a.def.price).slice(0, 24);
          showMenu(`${def.orgName} 장물 창고 — 무엇을 꺼내겠소?`,
            items.length ? items.map((e) => ({
              label: `📦 ${e.def.icon} ${e.def.name} 1점 출고 (재고 ${e.count})`,
              fn: () => withdrawItem(def, e.def.id),
            })) : [{ label: "창고가 비어 있다", fn: () => {} }]);
        } });
  } else if (atFence && access.relation === "member") {
    opts.push({ label: "🏦 금고 출금은 창고지기·금고에서",
      fn: () => toast(`${source.name}: “출금은 안쪽 창고지기나 금고에서 하시오. 여기는 장물 처분 창구요.”`, 4600) });
  }
  if (source?.buildingSign && access.relation !== "member") {
    const quote = orgTheftQuote(rec, S.gameMin);
    opts.push({ label: quote.ok
        ? `🔓 ${source.buildingSign} 금고를 열어 은전을 챙긴다`
        : `🔓 ${source.buildingSign} 금고 — 지금은 열 수 없다`,
      fn: () => stealVault(def, source.buildingSign) });
  }
  return opts;
}
/** 장물전당포 주인·창고지기·본당 서기·암시장 상인 메뉴. */
export function orgVaultMenuOptions(npc, showMenu) {
  if (!npc || S.wilderness || S.locationId !== orgVaultByNpc(npc.id)?.hubId)
    return [];
  const def = orgVaultByNpc(npc.id);
  return def ? orgMenuOptions(def, npc, showMenu) : [];
}
/** 핵심 구역 금고·장물 창고 건물 자체 상호작용. */
export function tryOrgVaultInteract(showMenu) {
  if (S.wilderness) return false;
  const def = orgVaultByHub(S.locationId);
  if (!def) return false;
  const p = S.player, signs = [...def.vaultSigns, ...def.warehouseSigns];
  const building = (S.openBuildings || [])
    .filter((b) => signs.includes(b.sign) &&
      p.pos.x > b.minX - 2.4 && p.pos.x < b.maxX + 2.4 &&
      p.pos.z > b.minZ - 2.4 && p.pos.z < b.maxZ + 2.4 &&
      p.pos.y < (b.baseY || 0) + 2.8)
    .sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) -
      Math.hypot(b.x - p.pos.x, b.z - p.pos.z))[0];
  if (!building) return false;
  const access = accessHere(def), rec = orgRecord(def);
  showMenu(`${building.sign} — ${def.orgName} 금고 ${rec.gold}냥 · 장물 ${orgStockCount(rec)}점 (${access.reason})`,
    orgMenuOptions(def, { buildingSign: building.sign }, showMenu));
  return true;
}
export const orgVaultInfo = (hubId) => {
  const def = orgVaultByHub(hubId);
  return def ? { def, rec: orgRecord(def), access: accessHere(def) } : null;
};
