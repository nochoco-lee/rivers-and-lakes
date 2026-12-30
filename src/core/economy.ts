// 경제: 인벤토리 + 상점 매매 최소 루프 (docs/economy.md)
// 아이템 정의는 data/items.json, 여기서는 검증·가격·거래·사용 효과의
// 순수 규칙만 둔다. 게임 미러: src/game/economy.js (하네스 패리티 검사).
// 설계 원칙: 판매가는 어느 상점에서든 매입가보다 낮다 (차익 거래 없음).
// 지역(거점 종류)·상점 종류에 따라 매입가가 달라져, 어디서 사느냐가
// 비용을 바꾼다. 전문 상점(shops[0])이 가장 싸다.
// 2026-12-28: 상점별 재고/품절·날짜 시세·흥정을 더했다. 시세는
// 거점·분류·날짜 해시로 결정적으로 정해져 같은 날 같은 거점은 같은
// 값이고, 흥정 결과도 상점·날짜·시도 횟수 해시라 세이브를 되돌려
// 다시 굴릴 수 없다. 시세·흥정만으로는 무역 차익이 생기지 않게
// 변동 폭을 묶었다 (판매가 쪽은 절반만 반영, 같은 상점에서는
// 판매가 ≤ 매입가-1로 한 번 더 막는다).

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
  /** 원래 직함(인물 레이어 적용 뒤에도 상점 종류 판정 호환). */
  roleTitle?: string | null; title?: string | null;
}
/** 이 NPC가 상점 주인인가. 아니면 null. job은 추론된 직업까지 넣어 준다. */
export function shopKindForNpc(npc: ShopNpcInfo): ShopKind | null {
  const name = `${npc.name || ""} ${npc.roleTitle || npc.title || ""}`;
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
  if (/서점|서원|학당|사숙/.test(name)) return "book";
  if (/포목|비단/.test(name)) return "cloth";
  if (/약방|약재/.test(name)) return "pharmacy";
  if (/대장간/.test(name)) return "smithy";
  return "general"; // 잡화상·상회·행상인·점심포·미곡상 등
}

// ---------- 가격 ----------
export interface PriceContext {
  shop: ShopKind;
  hubKind?: string; // village/city/sect/sapa/magyo/seoe
  hubId?: string; // 시세 결정용 거점 id (없으면 시세 변동 없음)
  day?: number; // 게임 날짜 (floor(gameMin/1440), 없으면 시세 변동 없음)
  haggle?: number; // 흥정 결과: +0.05/+0.10 할인, -0.05 값 오름 (그 상점·그날만)
  discount?: number; // 문파 지위 할인 (본거지 상점, sects.ts sectPerks)
  frontFactor?: number; // 접경 전선 물가 계수 (frontline.ts, 접경 거점만)
  frontSellFactor?: number; // 접경 보급 차단 시 암시장 매입가 계수
}

/** 문자열 → 0..1 결정적 해시 (FNV-1a). 시세·재고·흥정 공용. */
export function economyHash01(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // 마무리 섞기: 마지막 글자(날짜·시도 횟수)만 달라도 값이 확 갈리게 한다
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

// 지역 수요: 거점 종류마다 분류별 기본 시세 편차. 마을은 식량이 싸고
// 약·비급이 비싸며, 도시는 잡화·비급이 싸고 식량이 비싸다. 세외·접경은
// 보급이 어려워 전반적으로 비싸다 (기존 거점 물가 계수 위에 얹는 미세 조정).
const MARKET_BIAS: Record<string, Partial<Record<ItemCategory, number>>> = {
  village: { food: -0.04, medicine: 0.03, weapon: 0.02, misc: 0, manual: 0.05 },
  city: { food: 0.03, medicine: -0.02, weapon: -0.02, misc: -0.04, manual: -0.03 },
  sect: { food: 0.02, medicine: -0.03, weapon: -0.02, misc: 0.02, manual: -0.04 },
  sapa: { food: 0.02, medicine: 0.02, weapon: 0.04, misc: 0.03, manual: 0.03 },
  magyo: { food: 0.04, medicine: 0.05, weapon: 0.03, misc: 0.03, manual: 0.02 },
  seoe: { food: 0.05, medicine: 0.06, weapon: 0.05, misc: 0.02, manual: 0.04 },
  border: { food: 0.06, medicine: 0.06, weapon: 0.05, misc: 0.03, manual: 0.03 },
};
/**
 * 오늘 이 거점의 분류 시세 계수 (0.88~1.12). 지역 수요 + 날짜 파동
 * (-9%~+9%, 3% 단위). hubId/day가 없으면 1 (구 호출 호환).
 * 같은 날·같은 거점·같은 분류는 언제 계산해도 같은 값이다.
 */
export function marketFactor(item: ItemDef, ctx: PriceContext): number {
  if (!ctx.hubId || ctx.day === undefined || !Number.isFinite(ctx.day)) return 1;
  const day = Math.max(0, Math.floor(ctx.day));
  const bias = MARKET_BIAS[ctx.hubKind || ""]?.[item.category] ?? 0;
  const wave = (Math.floor(economyHash01(`${ctx.hubId}|${item.category}|${day}`) * 7) - 3) * 0.03;
  return Math.round(Math.min(1.12, Math.max(0.88, 1 + bias + wave)) * 1000) / 1000;
}
/** 시세를 쉬운 말로: "시세 오름 +8%" / "시세 내림 -7%" / "시세 보통". */
export function marketLabel(item: ItemDef, ctx: PriceContext): string {
  const pct = Math.round((marketFactor(item, ctx) - 1) * 100);
  if (pct >= 5) return `시세 오름 +${pct}%`;
  if (pct <= -5) return `시세 내림 ${pct}%`;
  return "시세 보통";
}
const clampHaggle = (v?: number) =>
  Math.min(0.1, Math.max(-0.05, Number.isFinite(v) ? (v as number) : 0));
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
  factor *= marketFactor(item, ctx); // 오늘 시세 (거점·분류·날짜)
  factor *= 1 - clampHaggle(ctx.haggle); // 흥정 할인/실패 시 값 오름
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
  // 시세·흥정은 판매가에 절반만 반영한다: 시세 오른 날 팔면 조금 더
  // 받지만, 싸게 사서 비싸게 파는 차익은 생기지 않는다.
  const market = 1 + (marketFactor(item, ctx) - 1) / 2;
  const haggle = 1 + clampHaggle(ctx.haggle) / 2;
  const price = Math.max(1, Math.floor(item.price * ratio * front * market * haggle));
  // 상인은 자기 진열값보다 비싸게 사지 않는다 (판매가<매입가 최종 보장).
  return Math.max(1, Math.min(price, buyPrice(item, ctx) - 1));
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

// ---------- 상점 재고·흥정 상태 (세이브 포함, 구세이브는 빈 상태) ----------
/**
 * 상점 하나의 기록. stock은 기준 재고와 다른 품목만 적는 희소 기록이라
 * (품절 0 포함) 세이브가 작고, 기준 재고는 상점 키 해시로 파생된다.
 * haggle은 그날의 흥정 결과(+0.05/+0.10 할인, -0.05 값 오름)다.
 */
export interface ShopRecord {
  day: number; // 마지막으로 보충을 계산한 날짜
  stock: Record<string, number>;
  haggleDay: number;
  haggle: number;
  haggleAttempts: number; // 오늘 흥정 시도 횟수 (하루 2회 상한)
  haggleCooldownUntil: number; // 다음 흥정 가능 gameMin
}
export type ShopState = Record<string, ShopRecord>;
export const emptyShopRecord = (day = 0): ShopRecord => ({
  day, stock: {}, haggleDay: day, haggle: 0, haggleAttempts: 0,
  haggleCooldownUntil: 0,
});
/** 상점 키: 거점+상점 종류+주인. 같은 주인이라도 거점이 다르면 다른 가게다. */
export const shopKey = (hubId: string, shop: ShopKind, npcId: string) =>
  `${hubId}:${shop}:${npcId}`;

/** 이 상점의 기준 재고. 비싼 물건·비급일수록 적고, 전문 상점은 넉넉하다. */
export function baseStock(item: ItemDef, shop: ShopKind, key: string): number {
  if (item.category === "manual") return 1; // 비급은 한 권뿐이다
  let n = item.price >= 80 ? 2 : item.price >= 40 ? 3 : item.price >= 20 ? 5 : 8;
  if (item.shops[0] === shop) n += 2; // 전문 상점
  if (shop === "blackmarket") n -= 1; // 암시장은 물건이 귀하다
  n += Math.floor(economyHash01(`${key}|stock|${item.id}`) * 3) - 1; // 가게마다 ±1
  if (shop === "pawn") n = Math.min(n, 3); // 전당포는 중고 한두 점
  return Math.max(1, n);
}
/**
 * 상점 기록을 오늘 날짜로 맞춘다 (불변: 새 상태 반환).
 * 날이 지나면 모자란 재고는 하루에 기준의 절반씩 보충되고, 플레이어가
 * 팔아 넘친 재고는 하루 1개씩 다른 손님에게 팔려 기준 쪽으로 준다.
 * 흥정 결과·시도 횟수는 날짜가 바뀌면 초기화된다.
 */
export function ensureShop(state: ShopState, key: string, shop: ShopKind,
    items: ItemDef[], day: number): { state: ShopState; record: ShopRecord } {
  const today = Math.max(0, Math.floor(day));
  const prev = state[key];
  const record: ShopRecord = prev
    ? { ...prev, stock: { ...prev.stock } } : emptyShopRecord(today);
  if (record.day < today) {
    const days = today - record.day;
    const byId = new Map(items.map((it) => [it.id, it]));
    for (const [id, count] of Object.entries(record.stock)) {
      const item = byId.get(id);
      if (!item || !item.shops.includes(shop)) { delete record.stock[id]; continue; }
      const base = baseStock(item, shop, key);
      const next = count < base
        ? Math.min(base, count + Math.ceil(base / 2) * days)
        : Math.max(base, count - days);
      if (next === base) delete record.stock[id]; // 기준과 같으면 기록 생략
      else record.stock[id] = next;
    }
    record.day = today;
  }
  if (record.haggleDay < today) {
    record.haggleDay = today;
    record.haggle = 0;
    record.haggleAttempts = 0;
    record.haggleCooldownUntil = 0;
  }
  return { state: { ...state, [key]: record }, record };
}
/** 지금 진열 재고 (ensureShop을 거친 기록 기준). */
export const stockCount = (record: ShopRecord, key: string,
    shop: ShopKind, item: ItemDef) =>
  record.stock[item.id] ?? baseStock(item, shop, key);
/** 재고 1개 차감 (구매 성공 시). 품절이면 ok=false이고 상태 불변. */
export function takeStock(state: ShopState, key: string, shop: ShopKind,
    items: ItemDef[], item: ItemDef, day: number):
    { state: ShopState; ok: boolean; count: number } {
  const ensured = ensureShop(state, key, shop, items, day);
  const count = stockCount(ensured.record, key, shop, item);
  if (count <= 0) return { state: ensured.state, ok: false, count: 0 };
  const record = { ...ensured.record,
    stock: { ...ensured.record.stock, [item.id]: count - 1 } };
  return { state: { ...ensured.state, [key]: record }, ok: true, count: count - 1 };
}
/** 재고 1개 추가 (판매 성공 시, 진열 품목만·기준+5 상한). */
export function addStock(state: ShopState, key: string, shop: ShopKind,
    items: ItemDef[], item: ItemDef, day: number):
    { state: ShopState; count: number } {
  const ensured = ensureShop(state, key, shop, items, day);
  const count = stockCount(ensured.record, key, shop, item);
  if (!item.shops.includes(shop)) return { state: ensured.state, count };
  const next = Math.min(baseStock(item, shop, key) + 5, count + 1);
  const record = { ...ensured.record,
    stock: { ...ensured.record.stock, [item.id]: next } };
  return { state: { ...ensured.state, [key]: record }, count: next };
}

export interface HaggleContext {
  day: number; gameMin: number;
  credit: number; // 신용 0~100
  standing: number; // 평판
  disposition?: number; // 상인 호감도 (기본 20)
}
const HAGGLE_BASE: Record<ShopKind, number> = {
  inn: 0.55, general: 0.5, cloth: 0.5, book: 0.45,
  pharmacy: 0.4, smithy: 0.4, pawn: 0.35, blackmarket: 0.3,
};
/** 흥정 성공 확률: 신용·평판·상인 호감도가 높을수록, 거듭할수록 낮아진다. */
export function haggleChance(shop: ShopKind, ctx: HaggleContext,
    attempts: number): number {
  const chance = HAGGLE_BASE[shop]
    + Math.min(100, Math.max(0, ctx.credit)) / 100 * 0.25
    + Math.min(100, Math.max(-50, ctx.standing)) / 100 * 0.15
    + (((ctx.disposition ?? 20) - 20) / 100) * 0.2
    - attempts * 0.15;
  return Math.round(Math.min(0.85, Math.max(0.1, chance)) * 1000) / 1000;
}
export interface HaggleResult {
  state: ShopState;
  canAttempt: boolean; // 쿨다운·하루 상한에 걸리면 false (상태는 보충만 반영)
  success: boolean;
  haggle: number; // 시도 후 그날 흥정 값
  attempts: number;
  cooldownUntil: number;
  creditDelta: number; // 실패 시 -1
  dispositionDelta: number; // 성공 +2, 실패 -3 (상인 호감도)
  chance: number;
  reason: string;
}
/**
 * 흥정 1회. 결과는 상점·날짜·시도 횟수 해시로 결정적이라 세이브를
 * 되돌려 다시 굴릴 수 없다. 성공하면 그날 값이 5%씩(최대 10%) 깎이고
 * 팔 때도 조금 후해진다. 실패하면 값이 5% 오르는 쪽으로 기울고
 * 신용 -1, 상인 호감도 -3, 3시간 쿨다운이 붙는다. 하루 2회까지만
 * 시도할 수 있어 무한 반복으로 값을 깎을 수 없다.
 */
export function attemptHaggle(state: ShopState, key: string, shop: ShopKind,
    items: ItemDef[], ctx: HaggleContext): HaggleResult {
  const ensured = ensureShop(state, key, shop, items, ctx.day);
  const record = ensured.record;
  const chance = haggleChance(shop, ctx, record.haggleAttempts);
  const base = { state: ensured.state, haggle: record.haggle,
    attempts: record.haggleAttempts, cooldownUntil: record.haggleCooldownUntil,
    creditDelta: 0, dispositionDelta: 0, chance };
  if (record.haggleAttempts >= 2)
    return { ...base, canAttempt: false, success: false,
      reason: "오늘은 더 흥정할 수 없다" };
  if (ctx.gameMin < record.haggleCooldownUntil)
    return { ...base, canAttempt: false, success: false,
      reason: "상인이 한참 뒤에 다시 오라고 한다" };
  const roll = economyHash01(`${key}|haggle|${record.haggleDay}|${record.haggleAttempts}`);
  const success = roll < chance;
  const attempts = record.haggleAttempts + 1;
  const haggle = success
    ? (record.haggle < 0 ? 0 : Math.min(0.1, record.haggle + 0.05))
    : Math.max(-0.05, record.haggle - 0.05);
  const cooldownUntil = attempts >= 2
    ? (record.haggleDay + 1) * 1440 // 오늘 흥정은 끝, 내일 다시
    : ctx.gameMin + (success ? 60 : 180);
  const next: ShopRecord = { ...record, haggle, haggleAttempts: attempts,
    haggleCooldownUntil: cooldownUntil };
  return { state: { ...ensured.state, [key]: next }, canAttempt: true, success,
    haggle, attempts, cooldownUntil, chance,
    creditDelta: success ? 0 : -1, dispositionDelta: success ? 2 : -3,
    reason: success ? "흥정이 통했다" : "흥정이 어긋났다" };
}
/** 세이브/외부 입력 정리: 깨진 기록·모르는 아이템은 버린다 (구버전 호환). */
export function sanitizeShopState(raw: unknown,
    validIds?: Iterable<string>): ShopState {
  const out: ShopState = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
  const num = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      continue;
    const r = value as Record<string, unknown>;
    const stock: Record<string, number> = {};
    if (typeof r.stock === "object" && r.stock !== null && !Array.isArray(r.stock))
      for (const [id, n] of Object.entries(r.stock as Record<string, unknown>)) {
        if (valid && !valid.has(id)) continue;
        if (typeof n !== "number" || !Number.isFinite(n)) continue;
        stock[id] = Math.min(99, Math.max(0, Math.floor(n))); // 0=품절도 보존
      }
    out[key] = {
      day: Math.max(0, Math.floor(num(r.day, 0))),
      stock,
      haggleDay: Math.max(0, Math.floor(num(r.haggleDay, 0))),
      haggle: Math.round(clampHaggle(num(r.haggle, 0)) * 100) / 100,
      haggleAttempts: Math.min(2, Math.max(0, Math.floor(num(r.haggleAttempts, 0)))),
      haggleCooldownUntil: Math.max(0, num(r.haggleCooldownUntil, 0)),
    };
  }
  return out;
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
