// org-vault.js — 사파 조직 장물 장부·금고 (코어 org-vault.ts 미러 + 런타임)
// 설계 docs/org-vault.md. 징수금·장물 처분이 조직 자금으로 쌓이고,
// 소속·신용·지위로 열람·입금·출금이 갈린다.
import { S, checkTitleChange } from "./state.js?v=202612311740";
import { toast } from "./ui.js?v=202612311740";
import { itemDefById, itemDefs } from "./data.js?v=202612311740";
import { affiliation } from "./sects.js?v=202612311740";
import { commitCrime } from "./systems.js?v=202612311740";
import { playSfx } from "./audio.js?v=202612311740";
import { shortDistanceText } from "./distance.js?v=202612311740";

// ---------- 코어 미러 규칙 (src/core/org-vault.ts와 동일 규칙) ----------
// 사파 조직 장물 장부·금고 (녹림·흑도·수로채).
// 설계: docs/org-vault.md. 징수금과 장물 처분이 조직 자금으로 쌓이고,
// 소속·신용·지위에 따라 열람·입금·출금이 갈린다. 금고 털기는 핵심
// 구역에 실제로 들어가 금고를 여는 행동으로만 발생한다.
export const GAME_MIN_PER_DAY = 1440;

export const ORG_VAULTS                = [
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
export const orgVaultByHub = (hubId        ) =>
  ORG_VAULTS.find((d) => d.hubId === hubId) || null;
export const orgVaultByNpc = (npcId                    ) =>
  ORG_VAULTS.find((d) => d.fenceNpcId === npcId ||
    d.keeperNpcIds.includes(npcId || "")) || null;
export const isOrgFence = (npcId                    ) =>
  ORG_VAULTS.some((d) => d.fenceNpcId === npcId);
export const isOrgKeeper = (npcId                    ) =>
  ORG_VAULTS.some((d) => d.keeperNpcIds.includes(npcId || ""));

/** 장물 출처. 재고 총량(stock)과 lot 합계는 항상 같아야 한다. */

export const ORG_STOCK_SOURCE_LABEL                                 = {
  initial: "조직 비축", player_sell: "플레이어 매각",
  player_deposit: "플레이어 입고", quest_refund: "의뢰 예약 반환",
  unknown: "출처 미상",
};

export function emptyOrgVault(def             , gameMin = 0)                 {
  const day = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const stockLots = Object.entries(def.initialStock).map(([itemId, count], i) => ({
    seq: i + 1, itemId, count, source: "initial"                  ,
    // 개시 비축은 이미 며칠 묵어 식은 장물이다.
    acquiredDay: day - 7 - (i % 5), heat: 1,
  }));
  return {
    gold: def.initialGold, stock: { ...def.initialStock },
    stockLots, nextLotSeq: stockLots.length + 1,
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
const isObj = (v         )                               =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export function sanitizeOrgVaults(
  raw         , validItemIds                   , gameMin = 0,
)                {
  const out                = {};
  if (!isObj(raw)) return out;
  const valid = validItemIds ? new Set(validItemIds) : null;
  const num = (v         , d = 0) =>
    typeof v === "number" && Number.isFinite(v) ? v : d;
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
    // 장물 출처 lot. 구세이브에는 없으므로 재고 전량을 출처 미상으로 복구한다.
    rec.stockLots = Array.isArray(v.stockLots)
      ? v.stockLots.filter(isObj).slice(0, 200).flatMap((lot) => {
          const itemId = typeof lot.itemId === "string" ? lot.itemId : "";
          const count = Math.floor(num(lot.count));
          if (!itemId || count <= 0 || (valid && !valid.has(itemId))) return [];
          return [{
            seq: Math.max(1, Math.floor(num(lot.seq, 1))),
            itemId, count: Math.min(999, count),
            source: (["initial", "player_sell", "player_deposit",
              "quest_refund", "unknown"].includes(lot.source          )
              ? lot.source : "unknown")                  ,
            acquiredDay: Math.max(-3650, Math.min(36500,
              Math.floor(num(lot.acquiredDay, -14)))),
            heat: Math.max(0, Math.min(3, Math.floor(num(lot.heat, 1)))),
          }];
        })
      : [];
    rec.nextLotSeq = Math.max(1, Math.floor(num(v.nextLotSeq, 1)));
    ensureOrgStockLots(rec, gameMin);
    rec.ledger = Array.isArray(v.ledger)
      ? v.ledger.filter(isObj).slice(-40).map((e) => ({
          gameMin: Math.max(0, num(e.gameMin)),
          kind: (["levy", "fence_sell", "fence_buy", "deposit", "withdraw",
            "stock_in", "stock_out", "settlement", "theft",
            "quest_reserve", "quest_refund", "quest_reward"]
            .includes(e.kind          ) ? e.kind : "settlement")                 ,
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

export function orgAccess(def             , ctx                  )            {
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

function pushLedger(rec                , entry                                 ) {
  rec.ledger.push({ ...entry, balance: rec.gold });
  if (rec.ledger.length > 40) rec.ledger.splice(0, rec.ledger.length - 40);
}
// ---------- 장물 출처 lot ----------
export const orgDayOf = (gameMin        ) =>
  Math.floor(Math.max(0, gameMin) / GAME_MIN_PER_DAY);
/** lot의 현재 위험도. 뜨거움은 3일마다 1씩 식고, 21일 넘게 묵으면 낡은 재고다. */
export function orgLotRisk(lot             , gameMin        ) {
  const ageDays = Math.max(0, orgDayOf(gameMin) - lot.acquiredDay);
  const effectiveHeat = Math.max(0, lot.heat - Math.floor(ageDays / 3));
  const hot = effectiveHeat >= 2;
  const stale = ageDays >= 21 && effectiveHeat === 0;
  return { ageDays, effectiveHeat, hot, stale,
    // 뜨겁거나 묵은 장물은 뒷거래 값이 깎인다.
    priceFactor: effectiveHeat >= 3 ? 0.65 : effectiveHeat === 2 ? 0.8
      : effectiveHeat === 1 ? 0.95 : stale ? 0.8 : 1,
    heatGain: effectiveHeat >= 2 ? effectiveHeat * 2 : stale ? 1 : 0 };
}
const LOT_TRIM_ORDER                                 = {
  unknown: 0, initial: 1, quest_refund: 2, player_deposit: 3, player_sell: 4,
};
/**
 * 재고 총량과 lot 합계의 정합성을 복구한다. lot가 모자라면 출처 미상으로
 * 채우고(구세이브), 넘치면 미상·비축부터 오래된 순으로 덜어 낸다.
 * 외부에서 stock만 직접 고친 기록도 다음 연산 전에 여기서 맞춰진다.
 */
export function ensureOrgStockLots(rec                , gameMin = 0)                 {
  if (!Array.isArray(rec.stockLots)) rec.stockLots = [];
  rec.stockLots = rec.stockLots.filter((lot) =>
    lot && typeof lot.itemId === "string" && lot.count > 0);
  let maxSeq = 0;
  for (const lot of rec.stockLots) maxSeq = Math.max(maxSeq, lot.seq || 0);
  rec.nextLotSeq = Math.max(rec.nextLotSeq || 1, maxSeq + 1);
  const seenSeq = new Set        ();
  for (const lot of rec.stockLots) {
    if (!lot.seq || seenSeq.has(lot.seq)) lot.seq = rec.nextLotSeq++;
    seenSeq.add(lot.seq);
    if (!["initial", "player_sell", "player_deposit", "quest_refund",
      "unknown"].includes(lot.source)) lot.source = "unknown";
    lot.acquiredDay = Number.isFinite(lot.acquiredDay)
      ? Math.floor(lot.acquiredDay) : -14;
    lot.heat = Math.max(0, Math.min(3, Math.floor(lot.heat || 0)));
    lot.count = Math.floor(lot.count);
  }
  rec.stockLots = rec.stockLots.filter((lot) => lot.count > 0);
  const itemIds = new Set([...Object.keys(rec.stock),
    ...rec.stockLots.map((lot) => lot.itemId)]);
  for (const itemId of itemIds) {
    const want = Math.max(0, Math.floor(rec.stock[itemId] || 0));
    let have = rec.stockLots.filter((l) => l.itemId === itemId)
      .reduce((s, l) => s + l.count, 0);
    if (have < want) {
      rec.stockLots.push({ seq: rec.nextLotSeq++, itemId,
        count: want - have, source: "unknown",
        acquiredDay: orgDayOf(gameMin) - 14, heat: 1 });
      have = want;
    } else if (have > want) {
      let excess = have - want;
      const trim = rec.stockLots.filter((l) => l.itemId === itemId)
        .sort((a, b) => LOT_TRIM_ORDER[a.source] - LOT_TRIM_ORDER[b.source] ||
          a.acquiredDay - b.acquiredDay || a.seq - b.seq);
      for (const lot of trim) {
        if (!excess) break;
        const cut = Math.min(lot.count, excess);
        lot.count -= cut; excess -= cut;
      }
      rec.stockLots = rec.stockLots.filter((l) => l.count > 0);
    }
  }
  return rec;
}

/** 재고와 lot를 함께 늘린다 (장부 기록은 호출 쪽 몫). */
export function addOrgStockLots(
  rec                , itemId        , count        ,
  gameMin        , opts                 = {},
)                {
  ensureOrgStockLots(rec, gameMin);
  const added                = [];
  const push = (rawN        , source                , acquiredDay        , heat        ) => {
    const n = Math.min(Math.floor(rawN) || 0,
      Math.max(0, 999 - (rec.stock[itemId] || 0)));
    if (n <= 0) return;
    if (!["initial", "player_sell", "player_deposit", "quest_refund",
      "unknown"].includes(source)) source = "unknown";
    acquiredDay = Number.isFinite(acquiredDay)
      ? Math.floor(acquiredDay) : orgDayOf(gameMin);
    heat = Math.max(0, Math.min(3, Math.floor(heat || 0)));
    const same = rec.stockLots.find((l) => l.itemId === itemId &&
      l.source === source && l.acquiredDay === acquiredDay && l.heat === heat);
    if (same) same.count += n;
    else rec.stockLots.push({ seq: rec.nextLotSeq++, itemId, count: n,
      source, acquiredDay, heat });
    rec.stock[itemId] = Math.min(999, (rec.stock[itemId] || 0) + n);
    added.push({ seq: same?.seq || rec.nextLotSeq - 1, itemId, count: n,
      source, acquiredDay, heat });
  };
  if (opts.lots?.length) {
    let left = count;
    for (const lot of opts.lots) {
      const n = Math.min(left, Math.max(0, Math.floor(lot.count)));
      push(n, lot.source, lot.acquiredDay, lot.heat);
      left -= n;
      if (!left) break;
    }
    if (left > 0) push(left, opts.source || "quest_refund",
      opts.acquiredDay ?? orgDayOf(gameMin), opts.heat ?? 1);
  } else {
    push(count, opts.source || "unknown",
      opts.acquiredDay ?? orgDayOf(gameMin), opts.heat ?? 1);
  }
  return added;
}
/** 출고될 lot 미리보기: 뜨거운 것부터, 같으면 오래된 것부터 내보낸다. */
export function peekOrgStockLots(
  rec                , itemId        , count        , gameMin        ,
)                {
  ensureOrgStockLots(rec, gameMin);
  const sorted = rec.stockLots.filter((l) => l.itemId === itemId)
    .sort((a, b) =>
      orgLotRisk(b, gameMin).effectiveHeat - orgLotRisk(a, gameMin).effectiveHeat ||
      a.acquiredDay - b.acquiredDay || a.seq - b.seq);
  const out                = [];
  let left = count;
  for (const lot of sorted) {
    if (!left) break;
    const n = Math.min(left, lot.count);
    out.push({ ...lot, count: n });
    left -= n;
  }
  return out;
}
/** 재고와 lot를 함께 줄이고, 빠져나간 lot를 돌려준다. 모자라면 null. */
export function takeOrgStockLots(
  rec                , itemId        , count        , gameMin        ,
)                       {
  ensureOrgStockLots(rec, gameMin);
  if ((rec.stock[itemId] || 0) < count) return null;
  const taken = peekOrgStockLots(rec, itemId, count, gameMin);
  for (const part of taken) {
    const lot = rec.stockLots.find((l) => l.seq === part.seq &&
      l.itemId === itemId);
    if (lot) lot.count -= part.count;
  }
  rec.stockLots = rec.stockLots.filter((l) => l.count > 0);
  const next = (rec.stock[itemId] || 0) - count;
  if (next <= 0) delete rec.stock[itemId];
  else rec.stock[itemId] = next;
  return taken;
}
export function orgProvenanceSummary(rec                , gameMin        ) {
  ensureOrgStockLots(rec, gameMin);
  const bySource                                 = {
    initial: 0, player_sell: 0, player_deposit: 0, quest_refund: 0, unknown: 0 };
  let total = 0, hot = 0, stale = 0, oldestAgeDays = 0;
  for (const lot of rec.stockLots) {
    const risk = orgLotRisk(lot, gameMin);
    bySource[lot.source] += lot.count;
    total += lot.count;
    if (risk.hot) hot += lot.count;
    if (risk.stale) stale += lot.count;
    oldestAgeDays = Math.max(oldestAgeDays, risk.ageDays);
  }
  return { total, hot, stale, bySource, oldestAgeDays };
}

// ---------- 조직 전력 단계 ----------

const ORG_STRENGTH_TERMS
                                                                  = {
  destitute: { guardPower: 30, guardRadius: 8, levyFactor: 0.8,
    negotiationFlex: 1.25, refusalGrudge: 1, refusalCreditLoss: 0,
    theftRate: 0.35, theftCap: 200, theftGrudge: 10, theftCreditLoss: 4,
    hostileSec: 8, fenceSellFactor: 0.85, settlementRate: 0.55,
    incomeFactor: 0.8, upkeepFactor: 0.8 },
  ordinary: { guardPower: 44, guardRadius: 12, levyFactor: 1,
    negotiationFlex: 1, refusalGrudge: 2, refusalCreditLoss: 1,
    theftRate: 0.25, theftCap: 160, theftGrudge: 18, theftCreditLoss: 8,
    hostileSec: 16, fenceSellFactor: 1, settlementRate: 0.65,
    incomeFactor: 1, upkeepFactor: 1 },
  sound: { guardPower: 58, guardRadius: 18, levyFactor: 1.15,
    negotiationFlex: 0.75, refusalGrudge: 4, refusalCreditLoss: 2,
    theftRate: 0.2, theftCap: 120, theftGrudge: 26, theftCreditLoss: 10,
    hostileSec: 24, fenceSellFactor: 1.05, settlementRate: 0.75,
    incomeFactor: 1.15, upkeepFactor: 1.2 },
  mighty: { guardPower: 74, guardRadius: 26, levyFactor: 1.3,
    negotiationFlex: 0.5, refusalGrudge: 6, refusalCreditLoss: 3,
    theftRate: 0.15, theftCap: 80, theftGrudge: 36, theftCreditLoss: 14,
    hostileSec: 32, fenceSellFactor: 1.12, settlementRate: 0.85,
    incomeFactor: 1.3, upkeepFactor: 1.45 },
};
export const ORG_STRENGTH_LABEL                                  = {
  destitute: "궁핍", ordinary: "보통", sound: "건실", mighty: "강성",
};
/**
 * 조직 전력은 금고 잔액 + 장물 재고 가치의 절반 - 의뢰 보상 빚으로 정한다.
 * 최근 금고 도난은 경계가 흔들린 것으로 쳐 점수를 깎는다. 결정적 계산이라
 * 같은 장부에서는 언제 불러도 같은 단계가 나온다.
 */
export function orgStrength(
  def                    , rec                ,
  itemPrices                         , gameMin         ,
)              {
  ensureOrgStockLots(rec, gameMin || 0);
  const stockValue = Object.entries(rec.stock).reduce((sum, [id, n]) =>
    sum + (itemPrices?.[id] || 25) * n, 0);
  const debt = Math.max(0, rec.rewardDebt || 0);
  const assets = rec.gold + stockValue * 0.5 - debt * 1.5;
  let score = assets;
  if (gameMin !== undefined && rec.lastTheftDay >= 0 &&
      orgDayOf(gameMin) - rec.lastTheftDay <= 3) score -= 40;
  const tier                  = score < 200 ? "destitute"
    : score < 480 ? "ordinary" : score < 820 ? "sound" : "mighty";
  void def;
  return { tier, label: ORG_STRENGTH_LABEL[tier],
    score: Math.round(score), assets: Math.round(assets),
    stockValue, debt, ...ORG_STRENGTH_TERMS[tier] };
}
/** 징수 견적에 조직 전력을 반영한다 (면제·패 보유는 그대로). */
export function applyOrgStrengthLevyQuote

  (quote   , strength             )    {
  if (quote.exempt || quote.passActive || quote.gold <= 0 ||
      quote.reason === "흥정으로 정한 값이다") return quote;
  return { ...quote,
    gold: Math.max(5, Math.round(quote.gold * strength.levyFactor)),
    reason: quote.reason ||
      `조직 전력 ${strength.label} — 징수 값이 그만큼 ${strength.levyFactor >= 1 ? "세다" : "무르다"}` };
}
/** 흥정 결과에 조직 전력을 반영한다. 궁핍한 조직은 신용이 낮아도 깎아 준다. */
export function applyOrgStrengthNegotiation(
  deal                                               ,
  baseQuoteGold        , adjustedQuoteGold        , strength             ,
)                                                {
  if (!deal.ok) {
    if (strength.tier === "destitute" && adjustedQuoteGold > 5)
      return { ok: true, gold: Math.max(5, Math.round(adjustedQuoteGold * 0.88)),
        reason: "금고가 궁해 값이라도 깎아 받겠소" };
    return { ...deal, gold: adjustedQuoteGold };
  }
  const discount = baseQuoteGold > 0
    ? Math.max(0, 1 - deal.gold / baseQuoteGold) : 0;
  const flexed = Math.min(0.45, discount * strength.negotiationFlex);
  const gold = Math.max(5, Math.min(adjustedQuoteGold - 1,
    Math.round(adjustedQuoteGold * (1 - flexed))));
  return { ok: true, gold,
    reason: strength.tier === "mighty" || strength.tier === "sound"
      ? `${deal.reason}. 다만 조직이 건실해 더는 못 깎소` : deal.reason };
}
/** 징수 거부 대가에 조직 전력을 반영한다 (반복 거부는 기존대로 무대가). */
export function applyOrgStrengthRefusal(
  cost                                                               ,
  strength             ,
) {
  if (cost.repeated) return cost;
  return { sectGrudge: strength.refusalGrudge,
    creditLoss: strength.refusalCreditLoss, repeated: false };
}
/**
 * 장물전당포 실거래가. 플레이어 매각은 조직 전력(값 쳐 주는 여력)이,
 * 플레이어 구매는 꺼내 갈 lot의 뜨거움·묵음이 값을 정한다.
 */
export function orgFencePrice(input

 )                                                                   {
  if (input.side === "sell") {
    const price = Math.max(1, Math.floor(input.price *
      input.strength.fenceSellFactor));
    return { price, delta: price - input.price, heatGain: 0,
      note: input.strength.tier === "destitute"
        ? "금고가 궁해 값을 후려친다"
        : input.strength.tier === "mighty" ? "조직이 강성해 값을 후하게 친다" : "" };
  }
  if (!input.lot) return { price: input.price, delta: 0, heatGain: 0, note: "" };
  const risk = orgLotRisk(input.lot, input.gameMin);
  const factor = risk.effectiveHeat >= 3 ? 0.8
    : risk.effectiveHeat === 2 ? 0.88 : risk.stale ? 0.85 : 1;
  const price = Math.max(1, Math.round(input.price * factor));
  return { price, delta: price - input.price, heatGain: risk.heatGain,
    note: risk.hot
      ? `${ORG_STOCK_SOURCE_LABEL[input.lot.source]} 출신 뜨거운 장물이라 싸게 넘긴다. 들고 다니면 눈에 띈다`
      : risk.stale ? "오래 묵은 재고라 싸게 넘긴다" : "" };
}

export function recordOrgGold(
  rec                , kind               , gold        ,
  gameMin        , label        , itemId         , count         ,
)         {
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
export function recordOrgStock(
  rec                , itemId        , delta        ,
  gameMin        , label        , opts                 = {},
)          {
  ensureOrgStockLots(rec, gameMin);
  if (delta > 0) addOrgStockLots(rec, itemId, delta, gameMin, opts);
  else if (!takeOrgStockLots(rec, itemId, -delta, gameMin)) return false;
  pushLedger(rec, { gameMin, kind: delta > 0 ? "stock_in" : "stock_out",
    gold: 0, itemId, count: Math.abs(delta), label });
  return true;
}
const hashText = (s        ) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
/**
 * 일일 정산(지연 적용): 징수·장사 수입에서 조직 유지비를 빼고,
 * 장물 재고 일부가 뒷거래로 팔려 금고로 들어온다. 오래 비웠어도
 * 최대 14일만 정산해 금고가 무한히 불어나지 않는다.
 */
export function settleOrgVault(
  def             , rec                , gameMin        ,
  itemPrices                        ,
)
                                       {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const days = Math.min(14, Math.max(0, today - rec.lastSettledDay));
  if (!days) return { days: 0, goldDelta: 0, soldItems: 0, hotSold: 0, staleSold: 0 };
  ensureOrgStockLots(rec, gameMin);
  let goldDelta = 0, soldItems = 0, hotSold = 0, staleSold = 0;
  for (let i = 1; i <= days; i++) {
    const day = rec.lastSettledDay + i;
    const dayMin = day * GAME_MIN_PER_DAY;
    const strength = orgStrength(def, rec, itemPrices, dayMin);
    const jitter = hashText(`${def.hubId}|${day}`) % 17 - 8;
    let delta = Math.round(def.dailyIncome * strength.incomeFactor) + jitter -
      Math.round(def.dailyUpkeep * strength.upkeepFactor);
    // 재고 1~2점이 뒷거래로 팔린다. 궁핍하면 한 점 더 급히 처분하고,
    // 처분가는 조직 전력과 lot의 뜨거움·묵음이 정한다.
    const stockIds = Object.keys(rec.stock).filter((id) => rec.stock[id] > 0)
      .sort();
    const sellCount = Math.min(stockIds.length,
      1 + (hashText(`${def.hubId}|sell|${day}`) % 2) +
      (strength.tier === "destitute" ? 1 : 0));
    for (let s = 0; s < sellCount; s++) {
      const id = stockIds[(hashText(`${def.hubId}|${day}|${s}`)) % stockIds.length];
      if (!id || !(rec.stock[id] > 0)) continue;
      const taken = takeOrgStockLots(rec, id, 1, dayMin);
      if (!taken?.length) continue;
      const risk = orgLotRisk(taken[0], dayMin);
      if (risk.hot) hotSold++;
      if (risk.stale) staleSold++;
      delta += Math.max(1, Math.floor((itemPrices[id] || 10) *
        strength.settlementRate * risk.priceFactor));
      soldItems++;
    }
    const applied = delta < 0 ? -Math.min(rec.gold, -delta) : delta;
    rec.gold += applied;
    goldDelta += applied;
  }
  rec.lastSettledDay = today;
  pushLedger(rec, { gameMin, kind: "settlement", gold: goldDelta,
    label: `${days}일 정산 (징수·장사 수입-유지비${soldItems ? `·장물 ${soldItems}점 처분` : ""}${hotSold ? `·뜨거운 장물 ${hotSold}점 헐값` : ""})` });
  return { days, goldDelta, soldItems, hotSold, staleSold };
}
export function orgWithdrawQuote(
  rec                , access           , gameMin        ,
)                                          {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const usedGold = rec.withdrawDay === today ? rec.withdrawnGold : 0;
  const usedItems = rec.withdrawDay === today ? rec.withdrawnItems : 0;
  return {
    goldLeft: Math.max(0, Math.min(rec.gold, access.withdrawLimit - usedGold)),
    itemsLeft: Math.max(0, access.itemLimit - usedItems),
  };
}
export function orgTheftQuote(
  rec                , gameMin        ,
  def                     , itemPrices                         ,
)                                                                       {
  const strength = orgStrength(def || null, rec, itemPrices, gameMin);
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  if (rec.lastTheftDay === today)
    return { ok: false, gold: 0, strength,
      reason: "금고 자물쇠가 새것으로 바뀌어 있다. 오늘은 더 열 수 없다" };
  if (rec.gold < 20)
    return { ok: false, gold: 0, strength, reason: "금고가 거의 비어 있다" };
  // 건실·강성한 조직은 경계가 촘촘해 한 번에 챙길 몫이 줄고,
  // 궁핍한 조직은 경계가 헐해 더 많이 털린다.
  return { ok: true, strength,
    gold: Math.min(strength.theftCap,
      Math.max(20, Math.floor(rec.gold * strength.theftRate))),
    reason: "" };
}

/**
 * 조직 의뢰 판정. 조직 거점에서 사파/뒷골목 경로로 받거나, 장물전당포·
 * 창고지기·징수꾼 같은 조직 창구가 직접 낸 의뢰만 조직 금고가 보상한다.
 * 같은 거점의 객잔·상인 개인 의뢰까지 조직 돈으로 치르지는 않는다.
 */
export function orgQuestHubId(def              )                {
  if (def.orgHubId && orgVaultByHub(def.orgHubId)) return def.orgHubId;
  const org = def.originHubId ? orgVaultByHub(def.originHubId) : null;
  if (!org) return null;
  if (def.source === "sapa" || def.source === "alley") return org.hubId;
  if (def.giver === org.fenceNpcId || def.giver === org.collectorNpcId ||
      org.keeperNpcIds.includes(def.giver || "")) return org.hubId;
  return null;
}

/**
 * 의뢰 수락 시 보상 예약. 금고 잔액과 장물 재고에서 먼저 떼어 두어
 * 다른 지출·도난으로 약속이 사라지지 않게 한다. 모자란 몫은 완료 때
 * 금고에서 다시 치르거나 조직 빚으로 남는다.
 */
export function reserveOrgQuestReward(
  rec                ,
  input                                                                           ,
)                   {
  const due = Math.max(0, Math.floor(input.gold || 0));
  const reservedGold = Math.min(rec.gold, due);
  if (reservedGold > 0)
    recordOrgGold(rec, "quest_reserve", -reservedGold, input.gameMin,
      `의뢰 보상 예약: ${input.title}`);
  const reservedItems                  = [], missingItems                  = [];
  for (const reward of input.items || []) {
    const count = Math.max(0, Math.floor(reward.count || 0));
    if (!count) continue;
    const take = Math.min(rec.stock[reward.item] || 0, count);
    if (take > 0) {
      const lots = peekOrgStockLots(rec, reward.item, take, input.gameMin);
      recordOrgStock(rec, reward.item, -take, input.gameMin,
        `의뢰 보상 예약: ${input.title}`);
      reservedItems.push({ item: reward.item, count: take, lots });
    }
    if (take < count) missingItems.push({ item: reward.item, count: count - take });
  }
  return { reservedGold, shortfallGold: due - reservedGold,
    reservedItems, missingItems };
}
/** 의뢰 포기·취소 시 예약한 금화와 장물을 금고로 되돌린다. */
export function refundOrgQuestReward(
  rec                ,
  input
                                    ,
)         {
  const gold = Math.max(0, Math.floor(input.reservedGold || 0));
  if (gold > 0)
    recordOrgGold(rec, "quest_refund", gold, input.gameMin,
      `의뢰 보상 예약 반환: ${input.title}`);
  for (const reward of input.reservedItems || [])
    if (reward.count > 0)
      // 원래 lot가 남아 있으면 출처·입고일·뜨거움을 그대로 되돌리고,
      // 구세이브처럼 lot가 없으면 의뢰 예약 반환 출처로 기록한다.
      recordOrgStock(rec, reward.item, reward.count, input.gameMin,
        `의뢰 보상 예약 반환: ${input.title}`,
        reward.lots?.length ? { lots: reward.lots }
          : { source: "quest_refund", heat: 1 });
  return gold;
}

/**
 * 의뢰 완료 정산. 예약분은 이미 금고에서 빠졌으므로 그대로 지급하고,
 * 부족분은 현재 잔액에서 치른다. 그래도 모자라면 조직 빚으로 장부에
 * 남는다. 예약 못 한 아이템은 재고가 생겼으면 재고에서 주고, 없으면
 * 기준가만큼 빚으로 바꾼다.
 */
export function settleOrgQuestReward(
  rec                ,
  input

                                    ,
)                      {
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
  const grantedItems                  = [];
  let itemDebtGold = 0;
  for (const reward of input.missingItems || []) {
    const count = Math.max(0, Math.floor(reward.count || 0));
    if (!count) continue;
    const take = Math.min(rec.stock[reward.item] || 0, count);
    if (take > 0) {
      const lots = peekOrgStockLots(rec, reward.item, take, input.gameMin);
      recordOrgStock(rec, reward.item, -take, input.gameMin,
        `의뢰 보상 지급: ${input.title}`);
      grantedItems.push({ item: reward.item, count: take, lots });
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
/** 창구에서 조직 의뢰 보상 빚을 청구한다. 잔액만큼만 받고 나머지는 남는다. */
export function claimOrgRewardDebt(
  rec                , gameMin        ,
)                                              {
  const paidGold = Math.min(rec.gold, Math.max(0, rec.rewardDebt));
  if (paidGold > 0) {
    recordOrgGold(rec, "quest_reward", -paidGold, gameMin,
      "의뢰 보상 빚 상환");
    rec.rewardDebt -= paidGold;
    rec.totalQuestReward += paidGold;
  }
  return { paidGold, remainingDebt: rec.rewardDebt };
}

export const orgStockCount = (rec                ) =>
  Object.values(rec.stock).reduce((s, n) => s + n, 0);

// ---------- 게임 상태 연동 ----------
export const orgVaultsState = () => (S.orgVaults ||= {});
const itemPrices = () => Object.fromEntries(
  itemDefs().map((item) => [item.id, item.price]));
export function orgRecord(def) {
  const state = orgVaultsState();
  const rec = state[def.hubId] ||= emptyOrgVault(def, S.gameMin);
  ensureOrgStockLots(rec, S.gameMin);
  settleOrgVault(def, rec, S.gameMin, itemPrices());
  return rec;
}
/** 현재 장부 기준 조직 전력 (징수·경계·전당포 값이 이걸 따른다). */
export function orgStrengthHere(def) {
  return orgStrength(def, orgRecord(def), itemPrices(), S.gameMin);
}
export function orgStrengthForHub(hubId) {
  const def = orgVaultByHub(hubId);
  return def ? orgStrengthHere(def) : null;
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
/**
 * 장물전당포 거래 전 확인. 조직 돈이 없으면 비싼 장물을 못 사고,
 * 실거래가는 조직 전력(매각)과 lot의 뜨거움·묵음(구매)이 정한다.
 */
export function fenceTradeQuote(npc, item, price, side) {
  const def = orgVaultByNpc(npc?.id);
  if (!def || !isOrgFence(npc.id))
    return { ok: true, def: null, rec: null, price, delta: 0, heatGain: 0, note: "" };
  const rec = orgRecord(def);
  const strength = orgStrength(def, rec, itemPrices(), S.gameMin);
  const lot = side === "buy"
    ? peekOrgStockLots(rec, item.id, 1, S.gameMin)[0] || null : null;
  const priced = orgFencePrice({ side, price, strength, lot, gameMin: S.gameMin });
  if (side === "sell" && rec.gold < priced.price)
    return { ok: false, def, rec, strength, lot, ...priced,
      reason: `${def.orgName} 금고가 비어 ${item.name} 값 ${priced.price}냥을 치를 수 없소 (잔액 ${rec.gold}냥). 내일 정산 뒤 오시오` };
  return { ok: true, def, rec, strength, lot, ...priced };
}
export function recordFenceTrade(npc, item, price, side) {
  const def = orgVaultByNpc(npc?.id);
  if (!def || !isOrgFence(npc.id)) return false;
  const rec = orgRecord(def);
  const lot = side === "buy"
    ? peekOrgStockLots(rec, item.id, 1, S.gameMin)[0] || null : null;
  // economy.js가 실거래가(fenceTradeQuote.price)로 정산하므로 여기 price도 그 값이다.
  // 여기서 값을 다시 계산하면 배율이 두 번 붙으므로 장부 기록만 한다.
  if (side === "sell") {
    const heat = item.price >= 50 ? 3 : item.price >= 20 ? 2 : 1;
    addOrgStockLots(rec, item.id, 1, S.gameMin,
      { source: "player_sell", heat });
    recordOrgGold(rec, "fence_sell", -price, S.gameMin,
      `장물 매입: ${item.name} (플레이어 매각·뜨거움 ${heat})`, item.id, 1);
  } else {
    if (rec.stock[item.id] > 0) takeOrgStockLots(rec, item.id, 1, S.gameMin);
    recordOrgGold(rec, "fence_buy", price, S.gameMin,
      `장물 판매: ${item.name}${lot
        ? ` (${ORG_STOCK_SOURCE_LABEL[lot.source]} 출신)` : ""}`,
      item.id, 1);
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
  const strength = orgStrength(def, rec, itemPrices(), S.gameMin);
  const prov = orgProvenanceSummary(rec, S.gameMin);
  const sources = Object.entries(prov.bySource).filter(([, n]) => n > 0)
    .map(([source, n]) => `${ORG_STOCK_SOURCE_LABEL[source]} ${n}`).join("·");
  const head = `📒 ${def.orgName} 장부 — 조직 전력 ${strength.label}` +
    ` (자산 ${strength.assets}냥·경계 ${shortDistanceText(strength.guardRadius)})` +
    ` · 금고 ${rec.gold}냥 · 장물 ${orgStockCount(rec)}점` +
    ` (${stockText(rec)}) · 출처 ${sources || "없음"}` +
    `${prov.hot ? ` · 뜨거운 장물 ${prov.hot}점` : ""}` +
    `${prov.stale ? ` · 묵은 재고 ${prov.stale}점` : ""}` +
    ` · 누적 징수 ${rec.totalLevy}냥 · 장물 거래 ${rec.totalFence}냥` +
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
  recordOrgStock(rec, itemId, 1, S.gameMin, `장물 입고: ${item.name}`,
    { source: "player_deposit",
      heat: item.price >= 50 ? 2 : item.price >= 20 ? 1 : 0 });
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
  const lot = peekOrgStockLots(rec, itemId, 1, S.gameMin)[0] || null;
  const risk = lot ? orgLotRisk(lot, S.gameMin) : null;
  recordOrgStock(rec, itemId, -1, S.gameMin, `장물 출고: ${item.name}`);
  S.inventory ||= {};
  S.inventory[itemId] = (S.inventory[itemId] || 0) + 1;
  if (risk?.heatGain) S.player.heat = (S.player.heat || 0) + risk.heatGain;
  toast(`📦 ${def.orgName} 창고에서 ${item.name}을(를) 꺼냈다 (오늘 ${quote.itemsLeft - 1}점 남음)` +
    (risk?.hot
      ? ` · ${ORG_STOCK_SOURCE_LABEL[lot.source]} 출신 뜨거운 장물이라 눈에 띈다 (열기 +${risk.heatGain})`
      : risk?.stale ? " · 오래 묵은 재고다" : ""), 4800);
  return true;
}
function stealVault(def, buildingSign) {
  const rec = orgRecord(def);
  const quote = orgTheftQuote(rec, S.gameMin, def, itemPrices());
  const p = S.player, strength = quote.strength;
  if (!quote.ok) { toast(`${buildingSign}: ${quote.reason}`, 4200); return false; }
  rec.lastTheftDay = Math.floor(S.gameMin / GAME_MIN_PER_DAY);
  const applied = recordOrgGold(rec, "theft", -quote.gold, S.gameMin,
    "금고 도난 (범인 미상)");
  const stolen = Math.abs(applied);
  p.gold += stolen;
  let itemText = "", lotHeatGain = 0;
  const stock = Object.entries(rec.stock)
    .map(([id, count]) => ({ def: itemDefById(id), count }))
    .filter((e) => e.def && e.count > 0)
    .sort((a, b) => b.def.price - a.def.price);
  if (stock.length && stolen < 80) {
    const item = stock[0].def;
    const lot = peekOrgStockLots(rec, item.id, 1, S.gameMin)[0] || null;
    takeOrgStockLots(rec, item.id, 1, S.gameMin);
    S.inventory ||= {};
    S.inventory[item.id] = (S.inventory[item.id] || 0) + 1;
    itemText = ` · ${item.name} 1점`;
    if (lot) {
      const risk = orgLotRisk(lot, S.gameMin);
      lotHeatGain = risk.heatGain;
      if (risk.hot) itemText += ` (${ORG_STOCK_SOURCE_LABEL[lot.source]} 출신 뜨거운 장물)`;
    }
  }
  if (lotHeatGain) p.heat = (p.heat || 0) + lotHeatGain;
  const victim = S.npcs.find((n) => n.active && !n.dead && !n.downed &&
    (def.keeperNpcIds.includes(n.id) || n.job === "guard"));
  const witnessed = commitCrime("THEFT", victim ? { victim } : {});
  // 건실·강성한 조직은 경계망이 넓어, 일반 목격 범위 밖 조직원에게도
  // 걸릴 수 있다. 궁핍한 조직은 그만큼 경계가 헐하다.
  const guardCaught = !witnessed && S.npcs.some((n) =>
    n.active && !n.dead && !n.downed &&
    (def.keeperNpcIds.includes(n.id) || n.job === "guard" || n.role === "sapa") &&
    n.pos.distanceTo(p.pos) < strength.guardRadius);
  if (witnessed || guardCaught) {
    S.sectGrudges[def.hubId] =
      (S.sectGrudges[def.hubId] || 0) + strength.theftGrudge;
    S.factionGrudges.sapa = (S.factionGrudges.sapa || 0) +
      Math.round(strength.theftGrudge / 2);
    p.credit = Math.max(0, (p.credit || 0) - strength.theftCreditLoss);
    for (const n of S.npcs)
      if (n.active && !n.dead && !n.downed && n.role === "sapa" &&
          n.pos.distanceTo(p.pos) < Math.max(30, strength.guardRadius + 8))
        n.hostileT = Math.max(n.hostileT || 0, strength.hostileSec);
    toast(`💰 ${def.orgName} 금고에서 ${stolen}냥${itemText}을 챙겼지만 ` +
      `${guardCaught ? `${strength.label}한 조직의 경계망에 걸렸다` : "발각됐다"}! ` +
      `조직 원한 +${strength.theftGrudge} · 신용 -${strength.theftCreditLoss}`, 5800);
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
  const strength = orgStrength(def, rec, itemPrices(), S.gameMin);
  opts.push({ label: access.canViewLedger
      ? `📒 장물 장부 열람 (전력 ${strength.label}·금고 ${rec.gold}냥·장물 ${orgStockCount(rec)}점)`
      : access.canViewSummary
        ? `📒 장물 장부 요약 듣기 (전력 ${strength.label}·금고 ${rec.gold}냥·장물 ${orgStockCount(rec)}점)`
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
    const quote = orgTheftQuote(rec, S.gameMin, def, itemPrices());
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
  if (!def) return null;
  const rec = orgRecord(def);
  return { def, rec, access: accessHere(def),
    strength: orgStrength(def, rec, itemPrices(), S.gameMin),
    provenance: orgProvenanceSummary(rec, S.gameMin) };
};
