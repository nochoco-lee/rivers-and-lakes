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
export interface OrgVaultRecord {
  gold: number;
  stock: Record<string, number>;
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
  gameMin: number, label: string,
): boolean {
  const next = (rec.stock[itemId] || 0) + delta;
  if (next < 0) return false;
  if (next === 0) delete rec.stock[itemId];
  else rec.stock[itemId] = Math.min(999, next);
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
): { days: number; goldDelta: number; soldItems: number } {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  const days = Math.min(14, Math.max(0, today - rec.lastSettledDay));
  if (!days) return { days: 0, goldDelta: 0, soldItems: 0 };
  let goldDelta = 0, soldItems = 0;
  for (let i = 1; i <= days; i++) {
    const day = rec.lastSettledDay + i;
    const jitter = hashText(`${def.hubId}|${day}`) % 17 - 8;
    let delta = def.dailyIncome + jitter - def.dailyUpkeep;
    // 재고 1~2점이 장물전당포를 거쳐 팔린다 (기준가의 70%).
    const stockIds = Object.keys(rec.stock).filter((id) => rec.stock[id] > 0)
      .sort();
    const sellCount = Math.min(stockIds.length, 1 + (hashText(`${def.hubId}|sell|${day}`) % 2));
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
export function orgTheftQuote(rec: OrgVaultRecord, gameMin: number): {
  ok: boolean; gold: number; reason: string;
} {
  const today = Math.floor(gameMin / GAME_MIN_PER_DAY);
  if (rec.lastTheftDay === today)
    return { ok: false, gold: 0, reason: "금고 자물쇠가 새것으로 바뀌어 있다. 오늘은 더 열 수 없다" };
  if (rec.gold < 20)
    return { ok: false, gold: 0, reason: "금고가 거의 비어 있다" };
  return { ok: true, gold: Math.min(160, Math.max(20, Math.floor(rec.gold * 0.25))),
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
export interface OrgRewardItem { item: string; count: number }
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
      recordOrgStock(rec, reward.item, -take, input.gameMin,
        `의뢰 보상 예약: ${input.title}`);
      reservedItems.push({ item: reward.item, count: take });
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
      recordOrgStock(rec, reward.item, reward.count, input.gameMin,
        `의뢰 보상 예약 반환: ${input.title}`);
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
