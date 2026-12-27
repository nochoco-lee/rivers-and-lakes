// 경제: 인벤토리 + 상점 매매 최소 루프 (docs/economy.md)
// 아이템 정의는 data/items.json, 여기서는 검증·가격·거래·사용 효과의
// 순수 규칙만 둔다. 게임 미러: src/game/economy.js (하네스 패리티 검사).
// 설계 원칙: 판매가는 어느 상점에서든 매입가보다 낮다 (차익 거래 없음).
// 지역(거점 종류)·상점 종류에 따라 매입가가 달라져, 어디서 사느냐가
// 비용을 바꾼다. 전문 상점(shops[0])이 가장 싸다.

export type ItemCategory = "food" | "medicine" | "weapon" | "misc" | "manual";
export type ShopKind = "general" | "pharmacy" | "smithy" | "inn" |
  "pawn" | "cloth" | "book" | "blackmarket";

export interface ItemEffect {
  hp?: number;            // 체력 회복
  energy?: number;        // 경공 에너지 회복
  satietyMin?: number;    // 포만감 지속 (게임 분)
  drunkMin?: number;      // 취기 지속 (게임 분)
  clearInjury?: boolean;  // 내상 해소
  clearDrunk?: boolean;   // 취기 해소
  weaponBuffMin?: number; // 공격력 +10 지속 (게임 분, 대장간 벼리기와 같은 버프)
  throwDamage?: number;   // 암기: 앞쪽 상대에게 피해 (대상 선정은 게임 레이어)
  smoke?: boolean;        // 연막: 주변 적대자 추격 끊기 (적용은 게임 레이어)
  manual?: string;        // 비급: 읽으면 이 무공을 익힌다 (martial.ts, 적용은 게임 레이어)
}
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  category: ItemCategory;
  price: number;        // 기준가 (냥)
  desc: string;
  shops: ShopKind[];    // 파는 상점 종류. [0]이 전문 상점
  effect?: ItemEffect;  // 없으면 소모품이 아닌 잡화/귀중품
}
export type Inventory = Record<string, number>;

export const ITEM_CATEGORIES: ItemCategory[] = ["food", "medicine", "weapon", "misc", "manual"];
export const SHOP_KINDS: ShopKind[] = ["general", "pharmacy", "smithy", "inn",
  "pawn", "cloth", "book", "blackmarket"];
export const SHOP_NAME: Record<ShopKind, string> = {
  general: "잡화점", pharmacy: "약방", smithy: "대장간", inn: "객잔",
  pawn: "전당포", cloth: "포목점", book: "서점", blackmarket: "암시장",
};
/** 새 게임 시작 소지품 (길 떠나는 사람의 기본 채비). */
export const STARTING_INVENTORY: Inventory = { dried_ration: 2, wound_powder: 1 };

/** data/items.json 검증. */
export function validateItems(data: unknown): string[] {
  const errors: string[] = [];
  const d = data as { schemaVersion?: number; items?: ItemDef[] };
  if (!d || d.schemaVersion !== 1) errors.push("items schemaVersion이 1이 아니다");
  if (!Array.isArray(d?.items)) return [...errors, "items가 배열이 아니다"];
  if (d.items.length < 8) errors.push(`아이템이 ${d.items.length}종뿐이다 (최소 8종)`);
  const seen = new Set<string>();
  const cats = new Set<string>();
  for (const it of d.items) {
    const at = `item[${it?.id ?? "?"}]`;
    if (!it.id || !it.name || !it.desc) { errors.push(`${at}: id/name/desc 누락`); continue; }
    if (seen.has(it.id)) errors.push(`${at}: id 중복`);
    seen.add(it.id);
    if (!ITEM_CATEGORIES.includes(it.category)) errors.push(`${at}: 모르는 category "${it.category}"`);
    else cats.add(it.category);
    if (!(it.price > 0) || !Number.isInteger(it.price)) errors.push(`${at}: price 이상 ${it.price}`);
    if (!Array.isArray(it.shops) || !it.shops.length) errors.push(`${at}: shops 없음`);
    else for (const s of it.shops)
      if (!SHOP_KINDS.includes(s)) errors.push(`${at}: 모르는 상점 종류 "${s}"`);
    if (it.effect !== undefined && (typeof it.effect !== "object" || it.effect === null ||
        !Object.keys(it.effect).length))
      errors.push(`${at}: effect가 비어 있다`);
  }
  for (const c of ITEM_CATEGORIES)
    if (!cats.has(c)) errors.push(`category "${c}" 아이템이 없다`);
  return errors;
}

// ---------- 인벤토리 기본 연산 (불변: 새 객체 반환) ----------
export const itemCount = (inv: Inventory, id: string) => inv[id] || 0;
export function addItem(inv: Inventory, id: string, count = 1): Inventory {
  if (count <= 0) return { ...inv };
  return { ...inv, [id]: (inv[id] || 0) + count };
}
export function removeItem(inv: Inventory, id: string, count = 1): Inventory | null {
  if ((inv[id] || 0) < count) return null;
  const next = { ...inv };
  next[id] -= count;
  if (next[id] <= 0) delete next[id];
  return next;
}
/** 세이브/외부 입력 정리: 모르는 아이템·이상한 개수는 버린다 (구버전 호환). */
export function sanitizeInventory(raw: unknown, validIds?: Iterable<string>): Inventory {
  const out: Inventory = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
  for (const [id, n] of Object.entries(raw as Record<string, unknown>)) {
    if (valid && !valid.has(id)) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) continue;
    const count = Math.floor(n);
    if (count > 0) out[id] = count;
  }
  return out;
}

// ---------- 상점 매칭 (NPC 직업·이름 → 상점 종류) ----------
export interface ShopNpcInfo {
  id?: string; name?: string; job?: string | null; role?: string;
  zoneKind?: string | null; // alley면 정보상도 암시장 취급
}
/** 이 NPC가 상점 주인인가. 아니면 null. job은 추론된 직업까지 넣어 준다. */
export function shopKindForNpc(npc: ShopNpcInfo): ShopKind | null {
  const name = npc.name || "";
  if (npc.job === "wanted" || /빚쟁이|창고지기|마방/.test(name)) return null;
  switch (npc.job) {
    case "pharmacist": return "pharmacy";
    case "smith": return "smithy";
    case "innkeeper": case "waiter": case "restaurant_host": case "tea_host":
      return "inn";
    case "informant":
      return npc.zoneKind === "alley" ? "blackmarket" : null;
    case "merchant": break;
    default: return null;
  }
  if (/암시장/.test(name)) return "blackmarket";
  if (/전당포/.test(name)) return "pawn";
  if (/서점|서원|서당/.test(name)) return "book";
  if (/포목|비단/.test(name)) return "cloth";
  if (/약방|약재/.test(name)) return "pharmacy";
  if (/대장간/.test(name)) return "smithy";
  return "general"; // 잡화상·상회·행상인·떡집·미곡상 등
}

// ---------- 가격 ----------
export interface PriceContext {
  shop: ShopKind;
  hubKind?: string; // village/city/sect/sapa/magyo/seoe
  discount?: number; // 문파 지위 할인 (본거지 상점, sects.ts sectPerks)
  frontFactor?: number; // 접경 전선 물가 계수 (frontline.ts, 접경 거점만)
  frontSellFactor?: number; // 접경 보급 차단 시 암시장 매입가 계수
}
// 본거지(sect/sapa/magyo)는 지위 할인(최대 30%)과 겹쳐 사문 지원이 되도록
// 도시보다 비싸지 않게 둔다 (2026-12-27 진영 밸런스 검증: 기존 1.15/1.2/1.25는
// rank 0~1에서 본거지 상점이 손해라 지원과 반대 방향이었다).
const HUB_PRICE_FACTOR: Record<string, number> = {
  village: 1.0, city: 1.1, sect: 1.05, sapa: 1.1, magyo: 1.15, seoe: 1.3,
  border: 1.18, // 접경 보급은 비싸다 (분타 지위 할인이 일부 상쇄)
};
/** 매입가: 기준가 × 상점 계수 × 지역 계수. 전문 상점이 가장 싸고 암시장이 비싸다. */
export function buyPrice(item: ItemDef, ctx: PriceContext): number {
  let factor = HUB_PRICE_FACTOR[ctx.hubKind || ""] ?? 1.0;
  if (ctx.shop === "blackmarket") factor *= 1.25;
  else if (ctx.shop === "pawn") factor *= 0.95; // 중고라 싸게 판다
  else if (item.shops[0] === ctx.shop) factor *= 0.9; // 전문 상점
  factor *= 1 - Math.min(0.3, Math.max(0, ctx.discount || 0));
  factor *= ctx.frontFactor ?? 1; // 접경 전선 물가 (긴장·보급·장악 진영)
  return Math.max(1, Math.round(item.price * factor));
}
/** 판매가: 기준가 비율. 전당포가 가장 후하고, 어디서든 매입가보다 낮다. */
export function sellPrice(item: ItemDef, ctx: PriceContext): number {
  const ratio = ctx.shop === "pawn" ? 0.6
    : ctx.shop === "blackmarket" ? 0.55
    : item.shops[0] === ctx.shop ? 0.5
    : ctx.shop === "general" ? 0.45 : 0.4;
  // 보급이 끊긴 접경 암시장은 물건을 비싸게 사 준다 (밀수 이득, frontline.ts).
  // 그래도 같은 거점 매입가보다는 낮게 유지된다 (접경 물가 1.18배 기준).
  const front = ctx.shop === "blackmarket" ? (ctx.frontSellFactor ?? 1) : 1;
  return Math.max(1, Math.floor(item.price * ratio * front));
}
/** 이 상점이 이 아이템을 사 주는가. 전당포·잡화점·암시장은 뭐든 산다. */
export function shopBuys(item: ItemDef, shop: ShopKind): boolean {
  return shop === "pawn" || shop === "general" || shop === "blackmarket" ||
    item.shops.includes(shop);
}
/** 상점 진열 목록. */
export const shopStock = (items: ItemDef[], shop: ShopKind) =>
  items.filter((it) => it.shops.includes(shop));

// ---------- 거래 (순수: 결과 객체 반환, 실패 시 상태 불변) ----------
export interface TradeResult {
  ok: boolean; reason?: string; price: number;
  inventory: Inventory; gold: number;
}
export function buyItem(inv: Inventory, gold: number, item: ItemDef,
    ctx: PriceContext): TradeResult {
  const price = buyPrice(item, ctx);
  if (!item.shops.includes(ctx.shop))
    return { ok: false, reason: "이 상점에서는 팔지 않는다", price, inventory: inv, gold };
  if (gold < price)
    return { ok: false, reason: "금화가 부족하다", price, inventory: inv, gold };
  return { ok: true, price, inventory: addItem(inv, item.id), gold: gold - price };
}
export function sellItem(inv: Inventory, gold: number, item: ItemDef,
    ctx: PriceContext): TradeResult {
  const price = sellPrice(item, ctx);
  if (!shopBuys(item, ctx.shop))
    return { ok: false, reason: "이 상점에서는 사지 않는다", price, inventory: inv, gold };
  const next = removeItem(inv, item.id);
  if (!next)
    return { ok: false, reason: "소지품에 없다", price, inventory: inv, gold };
  return { ok: true, price, inventory: next, gold: gold + price };
}

// ---------- 소모품 사용 효과 ----------
export interface PlayerVitals {
  hp: number; maxHp: number; energy: number; injuryT: number;
  maxEnergy?: number; // 경공 에너지 상한 (무공 성장으로 오른다, 기본 100)
  satietyUntil: number; drunkUntil: number; weaponBuffUntil: number;
  gameMin: number;
}
export interface UseResult {
  /** 실제로 이득이 있는가. 없으면 게임 레이어가 소모하지 않는다. */
  beneficial: boolean;
  vitals: PlayerVitals;
  parts: string[]; // 토스트용 효과 요약
}
/** 음식·약·숫돌 효과 적용 (암기·연막은 대상이 필요해 게임 레이어가 처리). */
export function applyItemEffect(item: ItemDef, v: PlayerVitals): UseResult {
  const e = item.effect || {};
  const next = { ...v };
  const parts: string[] = [];
  // 포만감이 붙으면 최대 체력이 +20이라 회복 상한도 그만큼 오른다
  const satietyUntil = e.satietyMin
    ? Math.max(v.satietyUntil, v.gameMin + e.satietyMin) : v.satietyUntil;
  const effMax = v.maxHp + (v.gameMin < satietyUntil ? 20 : 0);
  if (e.hp) {
    const healed = Math.min(effMax, v.hp + e.hp) - v.hp;
    if (healed > 0) { next.hp = v.hp + healed; parts.push(`체력 +${Math.round(healed)}`); }
  }
  if (e.energy) {
    const gained = Math.min(v.maxEnergy ?? 100, v.energy + e.energy) - v.energy;
    if (gained > 0) { next.energy = v.energy + gained; parts.push(`경공 에너지 +${Math.round(gained)}`); }
  }
  if (e.satietyMin && satietyUntil > v.satietyUntil) {
    next.satietyUntil = satietyUntil;
    parts.push(`포만감 ${Math.round(e.satietyMin / 60)}시간`);
  }
  if (e.drunkMin && v.gameMin + e.drunkMin > v.drunkUntil) {
    next.drunkUntil = v.gameMin + e.drunkMin;
    parts.push(`취기 ${Math.round(e.drunkMin / 60)}시간`);
  }
  if (e.clearInjury && v.injuryT > 0) { next.injuryT = 0; parts.push("내상 해소"); }
  if (e.clearDrunk && v.gameMin < v.drunkUntil) {
    next.drunkUntil = v.gameMin; parts.push("취기 해소");
  }
  if (e.weaponBuffMin && v.gameMin + e.weaponBuffMin > v.weaponBuffUntil) {
    next.weaponBuffUntil = v.gameMin + e.weaponBuffMin;
    parts.push(`공격력 +10 (${Math.round(e.weaponBuffMin / 60)}시간)`);
  }
  return { beneficial: parts.length > 0, vitals: next, parts };
}
