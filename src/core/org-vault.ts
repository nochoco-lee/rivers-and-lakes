// 사파 조직 장물 장부·금고 (녹림·흑도·수로채).
// 설계: docs/org-vault.md. 징수금과 장물 처분이 조직 자금으로 쌓이고,
// 소속·신용·지위에 따라 열람·입금·출금이 갈린다. 금고 털기는 핵심
// 구역에 실제로 들어가 금고를 여는 행동으로만 발생한다.
export const GAME_MIN_PER_DAY = 1440;

export interface OrgVaultDef {
  hubId: string; sectId: string; orgName: string;
  fenceNpcId: string; keeperNpcIds: string[]; collectorNpcId: string;
  vaultSigns: string[]; warehouseSigns: string[];
  initialGold: number; dailyIncome: number; dailyUpkeep: number;
  initialStock: Record<string, number>;
}
export const ORG_VAULTS: OrgVaultDef[] = [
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
export const orgVaultByHub = (hubId: string) =>
  ORG_VAULTS.find((d) => d.hubId === hubId) || null;
export const orgVaultByNpc = (npcId: string | undefined) =>
  ORG_VAULTS.find((d) => d.fenceNpcId === npcId ||
    d.keeperNpcIds.includes(npcId || "")) || null;
export const isOrgFence = (npcId: string | undefined) =>
  ORG_VAULTS.some((d) => d.fenceNpcId === npcId);
export const isOrgKeeper = (npcId: string | undefined) =>
  ORG_VAULTS.some((d) => d.keeperNpcIds.includes(npcId || ""));

export type OrgLedgerKind =
  | "levy" | "fence_sell" | "fence_buy" | "deposit" | "withdraw"
  | "stock_in" | "stock_out" | "settlement" | "theft"
  | "quest_reserve" | "quest_refund" | "quest_reward";
export interface OrgLedgerEntry {
  gameMin: number; kind: OrgLedgerKind; gold: number; // 금고 증감
  itemId?: string; count?: number; label: string; balance: number;
}
/** 장물 출처. 재고 총량(stock)과 lot 합계는 항상 같아야 한다. */
export type OrgStockSource =
  | "initial" | "player_sell" | "player_deposit" | "quest_refund" | "unknown";
export interface OrgStockLot {
  seq: number; itemId: string; count: number;
  source: OrgStockSource;
  /** 입고일 (게임 일차). 초기·미상 재고는 음수/과거 일차로 식은 상태다. */
  acquiredDay: number;
  /** 입고 시점의 뜨거움 0~3. 시간이 지나면 식는다 (orgLotRisk). */
  heat: number;
}
export const ORG_STOCK_SOURCE_LABEL: Record<OrgStockSource, string> = {
  initial: "조직 비축", player_sell: "플레이어 매각",
  player_deposit: "플레이어 입고", quest_refund: "의뢰 예약 반환",
  unknown: "출처 미상",
};
export interface OrgVaultRecord {
  gold: number;
  stock: Record<string, number>;
  stockLots: OrgStockLot[];
  nextLotSeq: number;
  ledger: OrgLedgerEntry[];
  lastSettledDay: number;
  withdrawDay: number;
  withdrawnGold: number;
  withdrawnItems: number;
  lastTheftDay: number;
  lastDepositDay: number;
  totalLevy: number;
  totalFence: number;
  totalTheft: number;
  /** 조직 의뢰 보상 중 아직 못 치른 빚 (플레이어가 창구에서 청구한다). */
  rewardDebt: number;
  totalQuestReward: number;
  npcLevyCount: number;
  lastNpcLevyPeriod: number;
}
export type OrgVaultState = Record<string, OrgVaultRecord>;
export function emptyOrgVault(def: OrgVaultDef, gameMin = 0): OrgVaultRecord {
  const day = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const stockLots = Object.entries(def.initialStock).map(([itemId, count], i) => ({
    seq: i + 1, itemId, count, source: "initial" as OrgStockSource,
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
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export function sanitizeOrgVaults(
  raw: unknown, validItemIds?: Iterable<string>, gameMin = 0,
): OrgVaultState {
  const out: OrgVaultState = {};
  if (!isObj(raw)) return out;
  const valid = validItemIds ? new Set(validItemIds) : null;
  const num = (v: unknown, d = 0) =>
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
              "quest_refund", "unknown"].includes(lot.source as string)
              ? lot.source : "unknown") as OrgStockSource,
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
            .includes(e.kind as string) ? e.kind : "settlement") as OrgLedgerKind,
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

export interface OrgAccessContext {
  sectId?: string | null; faction: string; credit: number;
  contribution?: number; sectGrudge?: number;
}
export interface OrgAccess {
  relation: "member" | "trusted" | "guest" | "outsider";
  canViewSummary: boolean; canViewLedger: boolean;
  canDeposit: boolean; canWithdrawGold: boolean; canWithdrawItem: boolean;
  withdrawLimit: number; itemLimit: number; reason: string;
}
export function orgAccess(def: OrgVaultDef, ctx: OrgAccessContext): OrgAccess {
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

function pushLedger(rec: OrgVaultRecord, entry: Omit<OrgLedgerEntry, "balance">) {
  rec.ledger.push({ ...entry, balance: rec.gold });
  if (rec.ledger.length > 40) rec.ledger.splice(0, rec.ledger.length - 40);
}
// ---------- 장물 출처 lot ----------
export const orgDayOf = (gameMin: number) =>
  Math.floor(Math.max(0, gameMin) / GAME_MIN_PER_DAY);
/** lot의 현재 위험도. 뜨거움은 3일마다 1씩 식고, 21일 넘게 묵으면 낡은 재고다. */
export function orgLotRisk(lot: OrgStockLot, gameMin: number) {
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
const LOT_TRIM_ORDER: Record<OrgStockSource, number> = {
  unknown: 0, initial: 1, quest_refund: 2, player_deposit: 3, player_sell: 4,
};
/**
 * 재고 총량과 lot 합계의 정합성을 복구한다. lot가 모자라면 출처 미상으로
 * 채우고(구세이브), 넘치면 미상·비축부터 오래된 순으로 덜어 낸다.
 * 외부에서 stock만 직접 고친 기록도 다음 연산 전에 여기서 맞춰진다.
 */
export function ensureOrgStockLots(rec: OrgVaultRecord, gameMin = 0): OrgVaultRecord {
  if (!Array.isArray(rec.stockLots)) rec.stockLots = [];
  rec.stockLots = rec.stockLots.filter((lot) =>
    lot && typeof lot.itemId === "string" && lot.count > 0);
  let maxSeq = 0;
  for (const lot of rec.stockLots) maxSeq = Math.max(maxSeq, lot.seq || 0);
  rec.nextLotSeq = Math.max(rec.nextLotSeq || 1, maxSeq + 1);
  const seenSeq = new Set<number>();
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
export interface OrgStockInOpts {
  source?: OrgStockSource; heat?: number; acquiredDay?: number;
  lots?: OrgStockLot[];
}
/** 재고와 lot를 함께 늘린다 (장부 기록은 호출 쪽 몫). */
export function addOrgStockLots(
  rec: OrgVaultRecord, itemId: string, count: number,
  gameMin: number, opts: OrgStockInOpts = {},
): OrgStockLot[] {
  ensureOrgStockLots(rec, gameMin);
  const added: OrgStockLot[] = [];
  const push = (rawN: number, source: OrgStockSource, acquiredDay: number, heat: number) => {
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
  rec: OrgVaultRecord, itemId: string, count: number, gameMin: number,
): OrgStockLot[] {
  ensureOrgStockLots(rec, gameMin);
  const sorted = rec.stockLots.filter((l) => l.itemId === itemId)
    .sort((a, b) =>
      orgLotRisk(b, gameMin).effectiveHeat - orgLotRisk(a, gameMin).effectiveHeat ||
      a.acquiredDay - b.acquiredDay || a.seq - b.seq);
  const out: OrgStockLot[] = [];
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
  rec: OrgVaultRecord, itemId: string, count: number, gameMin: number,
): OrgStockLot[] | null {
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
export function orgProvenanceSummary(rec: OrgVaultRecord, gameMin: number) {
  ensureOrgStockLots(rec, gameMin);
  const bySource: Record<OrgStockSource, number> = {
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
export type OrgStrengthTier = "destitute" | "ordinary" | "sound" | "mighty";
export interface OrgStrength {
  tier: OrgStrengthTier; label: string; score: number;
  assets: number; stockValue: number; debt: number;
  /** 표행·행상 징수 대치에서 조직 쪽 전력으로 쓴다. */
  guardPower: number;
  /** 금고 경계망 반경(m). 이 안에 조직원이 있으면 도난이 발각될 수 있다. */
  guardRadius: number;
  levyFactor: number; negotiationFlex: number;
  refusalGrudge: number; refusalCreditLoss: number;
  theftRate: number; theftCap: number;
  theftGrudge: number; theftCreditLoss: number; hostileSec: number;
  /** 플레이어가 장물을 팔 때 조직이 쳐 주는 값 배율. */
  fenceSellFactor: number;
  /** 정산 뒷거래 처분율. */
  settlementRate: number;
  incomeFactor: number; upkeepFactor: number;
}
const ORG_STRENGTH_TERMS: Record<OrgStrengthTier, Omit<OrgStrength,
  "tier" | "label" | "score" | "assets" | "stockValue" | "debt">> = {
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
export const ORG_STRENGTH_LABEL: Record<OrgStrengthTier, string> = {
  destitute: "궁핍", ordinary: "보통", sound: "건실", mighty: "강성",
};
/**
 * 조직 전력은 금고 잔액 + 장물 재고 가치의 절반 - 의뢰 보상 빚으로 정한다.
 * 최근 금고 도난은 경계가 흔들린 것으로 쳐 점수를 깎는다. 결정적 계산이라
 * 같은 장부에서는 언제 불러도 같은 단계가 나온다.
 */
export function orgStrength(
  def: OrgVaultDef | null, rec: OrgVaultRecord,
  itemPrices?: Record<string, number>, gameMin?: number,
): OrgStrength {
  ensureOrgStockLots(rec, gameMin || 0);
  const stockValue = Object.entries(rec.stock).reduce((sum, [id, n]) =>
    sum + (itemPrices?.[id] || 25) * n, 0);
  const debt = Math.max(0, rec.rewardDebt || 0);
  const assets = rec.gold + stockValue * 0.5 - debt * 1.5;
  let score = assets;
  if (gameMin !== undefined && rec.lastTheftDay >= 0 &&
      orgDayOf(gameMin) - rec.lastTheftDay <= 3) score -= 40;
  const tier: OrgStrengthTier = score < 200 ? "destitute"
    : score < 480 ? "ordinary" : score < 820 ? "sound" : "mighty";
  void def;
  return { tier, label: ORG_STRENGTH_LABEL[tier],
    score: Math.round(score), assets: Math.round(assets),
    stockValue, debt, ...ORG_STRENGTH_TERMS[tier] };
}
/** 징수 견적에 조직 전력을 반영한다 (면제·패 보유는 그대로). */
export function applyOrgStrengthLevyQuote<T extends {
  exempt: boolean; passActive: boolean; gold: number; reason: string;
}>(quote: T, strength: OrgStrength): T {
  if (quote.exempt || quote.passActive || quote.gold <= 0 ||
      quote.reason === "흥정으로 정한 값이다") return quote;
  return { ...quote,
    gold: Math.max(5, Math.round(quote.gold * strength.levyFactor)),
    reason: quote.reason ||
      `조직 전력 ${strength.label} — 징수 값이 그만큼 ${strength.levyFactor >= 1 ? "세다" : "무르다"}` };
}
/** 흥정 결과에 조직 전력을 반영한다. 궁핍한 조직은 신용이 낮아도 깎아 준다. */
export function applyOrgStrengthNegotiation(
  deal: { ok: boolean; gold: number; reason: string },
  baseQuoteGold: number, adjustedQuoteGold: number, strength: OrgStrength,
): { ok: boolean; gold: number; reason: string } {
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
  cost: { sectGrudge: number; creditLoss: number; repeated: boolean },
  strength: OrgStrength,
) {
  if (cost.repeated) return cost;
  return { sectGrudge: strength.refusalGrudge,
    creditLoss: strength.refusalCreditLoss, repeated: false };
}
/**
 * 장물전당포 실거래가. 플레이어 매각은 조직 전력(값 쳐 주는 여력)이,
 * 플레이어 구매는 꺼내 갈 lot의 뜨거움·묵음이 값을 정한다.
 */
export function orgFencePrice(input: {
  side: "sell" | "buy"; price: number; strength: OrgStrength;
  lot?: OrgStockLot | null; gameMin: number;
}): { price: number; delta: number; heatGain: number; note: string } {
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
  rec: OrgVaultRecord, kind: OrgLedgerKind, gold: number,
  gameMin: number, label: string, itemId?: string, count?: number,
): number {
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
  rec: OrgVaultRecord, itemId: string, delta: number,
  gameMin: number, label: string, opts: OrgStockInOpts = {},
): boolean {
  ensureOrgStockLots(rec, gameMin);
  if (delta > 0) addOrgStockLots(rec, itemId, delta, gameMin, opts);
  else if (!takeOrgStockLots(rec, itemId, -delta, gameMin)) return false;
  pushLedger(rec, { gameMin, kind: delta > 0 ? "stock_in" : "stock_out",
    gold: 0, itemId, count: Math.abs(delta), label });
  return true;
}
const hashText = (s: string) => {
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
  def: OrgVaultDef, rec: OrgVaultRecord, gameMin: number,
  itemPrices: Record<string, number>,
): { days: number; goldDelta: number; soldItems: number;
  hotSold: number; staleSold: number } {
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
  rec: OrgVaultRecord, access: OrgAccess, gameMin: number,
): { goldLeft: number; itemsLeft: number } {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const usedGold = rec.withdrawDay === today ? rec.withdrawnGold : 0;
  const usedItems = rec.withdrawDay === today ? rec.withdrawnItems : 0;
  return {
    goldLeft: Math.max(0, Math.min(rec.gold, access.withdrawLimit - usedGold)),
    itemsLeft: Math.max(0, access.itemLimit - usedItems),
  };
}
export function orgTheftQuote(
  rec: OrgVaultRecord, gameMin: number,
  def?: OrgVaultDef | null, itemPrices?: Record<string, number>,
): { ok: boolean; gold: number; reason: string; strength: OrgStrength } {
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

export interface OrgQuestLike {
  originHubId?: string; source?: string; giver?: string; giverRole?: string;
  orgHubId?: string | null;
}
/**
 * 조직 의뢰 판정. 조직 거점에서 사파/뒷골목 경로로 받거나, 장물전당포·
 * 창고지기·징수꾼 같은 조직 창구가 직접 낸 의뢰만 조직 금고가 보상한다.
 * 같은 거점의 객잔·상인 개인 의뢰까지 조직 돈으로 치르지는 않는다.
 */
export function orgQuestHubId(def: OrgQuestLike): string | null {
  if (def.orgHubId && orgVaultByHub(def.orgHubId)) return def.orgHubId;
  const org = def.originHubId ? orgVaultByHub(def.originHubId) : null;
  if (!org) return null;
  if (def.source === "sapa" || def.source === "alley") return org.hubId;
  if (def.giver === org.fenceNpcId || def.giver === org.collectorNpcId ||
      org.keeperNpcIds.includes(def.giver || "")) return org.hubId;
  return null;
}
export interface OrgRewardItem {
  item: string; count: number;
  /** 예약으로 떼어 둔 원래 lot. 반환 시 출처·뜨거움이 그대로 돌아간다. */
  lots?: OrgStockLot[];
}
export interface OrgRewardReserve {
  reservedGold: number; shortfallGold: number;
  reservedItems: OrgRewardItem[]; missingItems: OrgRewardItem[];
}
/**
 * 의뢰 수락 시 보상 예약. 금고 잔액과 장물 재고에서 먼저 떼어 두어
 * 다른 지출·도난으로 약속이 사라지지 않게 한다. 모자란 몫은 완료 때
 * 금고에서 다시 치르거나 조직 빚으로 남는다.
 */
export function reserveOrgQuestReward(
  rec: OrgVaultRecord,
  input: { gold: number; items?: OrgRewardItem[]; gameMin: number; title: string },
): OrgRewardReserve {
  const due = Math.max(0, Math.floor(input.gold || 0));
  const reservedGold = Math.min(rec.gold, due);
  if (reservedGold > 0)
    recordOrgGold(rec, "quest_reserve", -reservedGold, input.gameMin,
      `의뢰 보상 예약: ${input.title}`);
  const reservedItems: OrgRewardItem[] = [], missingItems: OrgRewardItem[] = [];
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
  rec: OrgVaultRecord,
  input: { reservedGold?: number; reservedItems?: OrgRewardItem[];
    gameMin: number; title: string },
): number {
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
export interface OrgRewardSettlement {
  paidGold: number; debtGold: number; refundedGold: number;
  grantedItems: OrgRewardItem[]; itemDebtGold: number;
}
/**
 * 의뢰 완료 정산. 예약분은 이미 금고에서 빠졌으므로 그대로 지급하고,
 * 부족분은 현재 잔액에서 치른다. 그래도 모자라면 조직 빚으로 장부에
 * 남는다. 예약 못 한 아이템은 재고가 생겼으면 재고에서 주고, 없으면
 * 기준가만큼 빚으로 바꾼다.
 */
export function settleOrgQuestReward(
  rec: OrgVaultRecord,
  input: { dueGold: number; reservedGold?: number;
    missingItems?: OrgRewardItem[]; itemPrices?: Record<string, number>;
    gameMin: number; title: string },
): OrgRewardSettlement {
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
  const grantedItems: OrgRewardItem[] = [];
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
  rec: OrgVaultRecord, gameMin: number,
): { paidGold: number; remainingDebt: number } {
  const paidGold = Math.min(rec.gold, Math.max(0, rec.rewardDebt));
  if (paidGold > 0) {
    recordOrgGold(rec, "quest_reward", -paidGold, gameMin,
      "의뢰 보상 빚 상환");
    rec.rewardDebt -= paidGold;
    rec.totalQuestReward += paidGold;
  }
  return { paidGold, remainingDebt: rec.rewardDebt };
}

export const orgStockCount = (rec: OrgVaultRecord) =>
  Object.values(rec.stock).reduce((s, n) => s + n, 0);
