// economy.js — 인벤토리 + 상점 매매 (docs/economy.md)
// 규칙(가격·거래·사용 효과)은 코어 src/core/economy.ts 미러다. 아이템
// 정의는 data/items.json (fetch 실패 시 data.js 내장 복사본).
// 상점 NPC 매칭은 직업(job, 없으면 이름 추정)+이름 키워드로 한다:
// 약방 주인→약방, 전당포 주인→전당포, 행상인→잡화점 등. 기존 시설
// 서비스(치료/벼리기/식사)는 actions.js에 그대로 있고, 여기는 물건 거래다.
import { WORLD_LOCATIONS, hubLayoutOf, itemDefById, itemDefs, sectDefs } from "./data.js";
import { S } from "./state.js";
import { inAlley, inferNpcJob } from "./rules.js";
import { toast } from "./ui.js";
import { playSfx } from "./audio.js";
import { canTradeAt, npcScheduleInfo, shopHoursLabel, shopOpenAt } from "./schedule.js";
import { frontPriceFactor, frontSellFactor, frontline } from "./frontline.js";
import { fenceTradeQuote, recordFenceTrade } from "./org-vault.js";
import { effMaxHpFor } from "./vitality-rules.js";

export const ITEM_CATEGORIES = ["food", "medicine", "weapon", "misc", "manual"];
export const SHOP_KINDS = ["general", "pharmacy", "smithy", "inn",
  "pawn", "cloth", "book", "blackmarket"];
export const SHOP_NAME = {
  general: "잡화점", pharmacy: "약방", smithy: "대장간", inn: "객잔",
  pawn: "전당포", cloth: "포목점", book: "서점", blackmarket: "암시장",
};
export const STARTING_INVENTORY = { dried_ration: 2, wound_powder: 1 };

// ---------- 코어 미러 (src/core/economy.ts와 같은 규칙) ----------
export const itemCount = (inv, id) => inv[id] || 0;
export function addItem(inv, id, count = 1) {
  if (count <= 0) return { ...inv };
  return { ...inv, [id]: (inv[id] || 0) + count };
}
export function removeItem(inv, id, count = 1) {
  if ((inv[id] || 0) < count) return null;
  const next = { ...inv };
  next[id] -= count;
  if (next[id] <= 0) delete next[id];
  return next;
}
export function sanitizeInventory(raw, validIds) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
  for (const [id, n] of Object.entries(raw)) {
    if (valid && !valid.has(id)) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) continue;
    const count = Math.floor(n);
    if (count > 0) out[id] = count;
  }
  return out;
}
export function shopKindForNpc(npc) {
  // 직함(roleTitle)까지 함께 본다 — 소림 인물 레이어가 name 을 실명으로 바꿔도
  // 천축서점(book)·가사포목(cloth) 같은 상점 종류가 그대로 잡힌다.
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
  return "general";
}
/** 문자열 → 0..1 결정적 해시 (FNV-1a). 시세·재고·흥정 공용. */
export function economyHash01(text) {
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
const MARKET_BIAS = {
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
export function marketFactor(item, ctx) {
  if (!ctx.hubId || ctx.day === undefined || !Number.isFinite(ctx.day)) return 1;
  const day = Math.max(0, Math.floor(ctx.day));
  const bias = MARKET_BIAS[ctx.hubKind || ""]?.[item.category] ?? 0;
  const wave = (Math.floor(economyHash01(`${ctx.hubId}|${item.category}|${day}`) * 7) - 3) * 0.03;
  return Math.round(Math.min(1.12, Math.max(0.88, 1 + bias + wave)) * 1000) / 1000;
}
/** 시세를 쉬운 말로: "시세 오름 +8%" / "시세 내림 -7%" / "시세 보통". */
export function marketLabel(item, ctx) {
  const pct = Math.round((marketFactor(item, ctx) - 1) * 100);
  if (pct >= 5) return `시세 오름 +${pct}%`;
  if (pct <= -5) return `시세 내림 ${pct}%`;
  return "시세 보통";
}
const clampHaggle = (v) =>
  Math.min(0.1, Math.max(-0.05, Number.isFinite(v) ? v : 0));
// 본거지 배율은 코어 economy.ts 미러 (2026-12-27 진영 밸런스: 사문 지원 방향)
const HUB_PRICE_FACTOR = {
  village: 1.0, city: 1.1, sect: 1.05, sapa: 1.1, magyo: 1.15, seoe: 1.3,
  border: 1.18, // 접경 보급은 비싸다 (분타 지위 할인이 일부 상쇄)
};
export function buyPrice(item, ctx) {
  let factor = HUB_PRICE_FACTOR[ctx.hubKind || ""] ?? 1.0;
  if (ctx.shop === "blackmarket") factor *= 1.25;
  else if (ctx.shop === "pawn") factor *= 0.95;
  else if (item.shops[0] === ctx.shop) factor *= 0.9;
  factor *= 1 - Math.min(0.3, Math.max(0, ctx.discount || 0)); // 문파 지위 할인
  factor *= ctx.frontFactor ?? 1; // 접경 전선 물가 (frontline.js)
  factor *= marketFactor(item, ctx); // 오늘 시세 (거점·분류·날짜)
  factor *= 1 - clampHaggle(ctx.haggle); // 흥정 할인/실패 시 값 오름
  return Math.max(1, Math.round(item.price * factor));
}
export function sellPrice(item, ctx) {
  const ratio = ctx.shop === "pawn" ? 0.6
    : ctx.shop === "blackmarket" ? 0.55
    : item.shops[0] === ctx.shop ? 0.5
    : ctx.shop === "general" ? 0.45 : 0.4;
  const front = ctx.shop === "blackmarket" ? (ctx.frontSellFactor ?? 1) : 1;
  // 시세·흥정은 판매가에 절반만 반영한다 (차익 방지, 코어 미러)
  const market = 1 + (marketFactor(item, ctx) - 1) / 2;
  const haggle = 1 + clampHaggle(ctx.haggle) / 2;
  const price = Math.max(1, Math.floor(item.price * ratio * front * market * haggle));
  // 상인은 자기 진열값보다 비싸게 사지 않는다 (판매가<매입가 최종 보장)
  return Math.max(1, Math.min(price, buyPrice(item, ctx) - 1));
}
export function shopBuys(item, shop) {
  return shop === "pawn" || shop === "general" || shop === "blackmarket" ||
    item.shops.includes(shop);
}
export const shopStock = (items, shop) =>
  items.filter((it) => it.shops.includes(shop));
export function buyItem(inv, gold, item, ctx) {
  const price = buyPrice(item, ctx);
  if (!item.shops.includes(ctx.shop))
    return { ok: false, reason: "이 상점에서는 팔지 않는다", price, inventory: inv, gold };
  if (gold < price)
    return { ok: false, reason: "금화가 부족하다", price, inventory: inv, gold };
  return { ok: true, price, inventory: addItem(inv, item.id), gold: gold - price };
}
export function sellItem(inv, gold, item, ctx) {
  const price = sellPrice(item, ctx);
  if (!shopBuys(item, ctx.shop))
    return { ok: false, reason: "이 상점에서는 사지 않는다", price, inventory: inv, gold };
  const next = removeItem(inv, item.id);
  if (!next)
    return { ok: false, reason: "소지품에 없다", price, inventory: inv, gold };
  return { ok: true, price, inventory: next, gold: gold + price };
}
export function applyItemEffect(item, v) {
  const e = item.effect || {};
  const next = { ...v };
  const parts = [];
  const satietyUntil = e.satietyMin
    ? Math.max(v.satietyUntil, v.gameMin + e.satietyMin) : v.satietyUntil;
  // 로드맵 24절: 피로 상한까지 반영한 유효 최대 체력 (v.fatigue 없으면 기존과 동일) — 음식·금창약이 상한을 넘기지 않는다
  const effMax = effMaxHpFor({ maxHp: v.maxHp, satiated: v.gameMin < satietyUntil, fatigue: v.fatigue });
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

// ---------- 상점 재고·흥정 상태 (세이브 포함, 구세이브는 빈 상태) ----------
// 상점 기록: stock은 기준 재고와 다른 품목만 적는 희소 기록(품절 0 포함),
// haggle은 그날의 흥정 결과(+0.05/+0.10 할인, -0.05 값 오름). 코어 미러.
export const emptyShopRecord = (day = 0) => ({
  day, stock: {}, haggleDay: day, haggle: 0, haggleAttempts: 0,
  haggleCooldownUntil: 0,
});
/** 상점 키: 거점+상점 종류+주인. 같은 주인이라도 거점이 다르면 다른 가게다. */
export const shopKey = (hubId, shop, npcId) =>
  `${hubId}:${shop}:${npcId}`;

/** 이 상점의 기준 재고. 비싼 물건·비급일수록 적고, 전문 상점은 넉넉하다. */
export function baseStock(item, shop, key) {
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
export function ensureShop(state, key, shop, items, day) {
  const today = Math.max(0, Math.floor(day));
  const prev = state[key];
  const record = prev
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
export const stockCount = (record, key, shop, item) =>
  record.stock[item.id] ?? baseStock(item, shop, key);
/** 재고 1개 차감 (구매 성공 시). 품절이면 ok=false이고 상태 불변. */
export function takeStock(state, key, shop, items, item, day) {
  const ensured = ensureShop(state, key, shop, items, day);
  const count = stockCount(ensured.record, key, shop, item);
  if (count <= 0) return { state: ensured.state, ok: false, count: 0 };
  const record = { ...ensured.record,
    stock: { ...ensured.record.stock, [item.id]: count - 1 } };
  return { state: { ...ensured.state, [key]: record }, ok: true, count: count - 1 };
}
/** 재고 1개 추가 (판매 성공 시, 진열 품목만·기준+5 상한). */
export function addStock(state, key, shop, items, item, day) {
  const ensured = ensureShop(state, key, shop, items, day);
  const count = stockCount(ensured.record, key, shop, item);
  if (!item.shops.includes(shop)) return { state: ensured.state, count };
  const next = Math.min(baseStock(item, shop, key) + 5, count + 1);
  const record = { ...ensured.record,
    stock: { ...ensured.record.stock, [item.id]: next } };
  return { state: { ...ensured.state, [key]: record }, count: next };
}

const HAGGLE_BASE = {
  inn: 0.55, general: 0.5, cloth: 0.5, book: 0.45,
  pharmacy: 0.4, smithy: 0.4, pawn: 0.35, blackmarket: 0.3,
};
/** 흥정 성공 확률: 신용·평판·상인 호감도가 높을수록, 거듭할수록 낮아진다. */
export function haggleChance(shop, ctx, attempts) {
  const chance = HAGGLE_BASE[shop]
    + Math.min(100, Math.max(0, ctx.credit)) / 100 * 0.25
    + Math.min(100, Math.max(-50, ctx.standing)) / 100 * 0.15
    + (((ctx.disposition ?? 20) - 20) / 100) * 0.2
    - attempts * 0.15;
  return Math.round(Math.min(0.85, Math.max(0.1, chance)) * 1000) / 1000;
}
/**
 * 흥정 1회. 결과는 상점·날짜·시도 횟수 해시로 결정적이라 세이브를
 * 되돌려 다시 굴릴 수 없다. 성공하면 그날 값이 5%씩(최대 10%) 깎이고
 * 팔 때도 조금 후해진다. 실패하면 값이 5% 오르는 쪽으로 기울고
 * 신용 -1, 상인 호감도 -3, 3시간 쿨다운이 붙는다. 하루 2회까지만
 * 시도할 수 있어 무한 반복으로 값을 깎을 수 없다.
 */
export function attemptHaggle(state, key, shop, items, ctx) {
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
  const next = { ...record, haggle, haggleAttempts: attempts,
    haggleCooldownUntil: cooldownUntil };
  return { state: { ...ensured.state, [key]: next }, canAttempt: true, success,
    haggle, attempts, cooldownUntil, chance,
    creditDelta: success ? 0 : -1, dispositionDelta: success ? 2 : -3,
    reason: success ? "흥정이 통했다" : "흥정이 어긋났다" };
}
/** 세이브/외부 입력 정리: 깨진 기록·모르는 아이템은 버린다 (구버전 호환). */
export function sanitizeShopState(raw, validIds) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
  const num = (v, fallback) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      continue;
    const r = value;
    const stock = {};
    if (typeof r.stock === "object" && r.stock !== null && !Array.isArray(r.stock))
      for (const [id, n] of Object.entries(r.stock)) {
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

// ---------- 게임 상태 연동 ----------
/** NPC가 상점 주인이면 가격 컨텍스트, 아니면 null. */
export function shopContextForNpc(n) {
  if (!n) return null;
  const layout = S.wilderness ? null : hubLayoutOf(S.locationId);
  const zone = layout && n.zone
    ? (layout.zones || []).find((z) => z.id === n.zone) : null;
  const zoneKind = zone ? zone.kind
    : (!S.wilderness && inAlley(n.pos.x, n.pos.z) ? "alley" : null);
  const shop = shopKindForNpc({
    id: n.id, name: n.name, job: n.job || inferNpcJob(n.name, n.role),
    role: n.role, zoneKind,
  });
  if (!shop) return null;
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  // 영업 시간 + 주인 근무 시간이 맞아야 거래할 수 있다 (schedule.js)
  const open = canTradeAt(npcScheduleInfo(n), shop, S.gameMin);
  // 문파 본거지 상점은 지위 따라 할인 (sects.js sectPerks.shopDiscount 미러 수치)
  const aff = S.affiliation;
  const branchLost = S.locationId === "magyo_outpost" &&
    frontline().control.magyo_outpost !== "magyo"; // 분타 함락 시 할인 중단
  const homeSect = !S.wilderness && aff && aff.sectId && !branchLost
    ? sectDefs().find((x) => x.id === aff.sectId && (x.homeHubId === S.locationId || (x.branchHubIds || []).includes(S.locationId))) : null;
  const rank = !homeSect ? 0
    : aff.contribution >= 200 ? 3 : aff.contribution >= 90 ? 2
    : aff.contribution >= 30 ? 1 : 0;
  const discount = [0, 0.1, 0.2, 0.3][rank];
  // 재고·시세·흥정: 상점 기록을 오늘 날짜로 맞춰 보충·흥정 초기화를
  // 반영한다 (S.shops, 세이브 포함). 야외 행상인은 출발 거점 시세를 따른다.
  const hubId = S.wilderness ? (S.wilderness.originId || "wild") : S.locationId;
  const day = Math.floor(S.gameMin / 1440);
  const key = shopKey(hubId, shop, n.id || n.name || "merchant");
  const ensured = ensureShop(S.shops || {}, key, shop, itemDefs(), day);
  S.shops = ensured.state;
  return { shop, discount, hubId, day, shopKey: key,
    haggle: ensured.record.haggle,
    haggleAttempts: ensured.record.haggleAttempts,
    haggleCooldownUntil: ensured.record.haggleCooldownUntil,
    record: ensured.record,
    hubKind: S.wilderness ? "village" : (loc ? loc.kind : "village"),
    // 접경 전선 물가: 긴장·보급 차단이면 비싸고 장악 진영 일원은 싸다
    frontFactor: S.wilderness ? 1
      : frontPriceFactor(frontline(), S.locationId, S.faction),
    frontSellFactor: S.wilderness ? 1
      : frontSellFactor(frontline(), S.locationId),
    open, hoursLabel: shopHoursLabel(shop),
    shopOpen: shopOpenAt(shop, S.gameMin) };
}
/** 소지 목록 (정의가 있는 것만, 분류 순). */
export function inventoryEntries() {
  const order = { food: 0, medicine: 1, manual: 2, weapon: 3, misc: 4 };
  return Object.entries(S.inventory || {})
    .map(([id, count]) => ({ def: itemDefById(id), count }))
    .filter((e) => e.def && e.count > 0)
    .sort((a, b) => order[a.def.category] - order[b.def.category] ||
      a.def.name.localeCompare(b.def.name));
}
export function grantItem(id, count = 1) {
  if (!itemDefById(id) || count <= 0) return false;
  S.inventory = addItem(S.inventory || {}, id, count);
  return true;
}
export function resetInventory() {
  S.inventory = { ...STARTING_INVENTORY };
}
/** 상점 재고·흥정 기록 초기화 (새 게임·하네스 격리용). */
export function resetShops() {
  S.shops = {};
}
/** 이 상점의 품목 재고 (메뉴 표시용, 오늘 보충 반영). */
export function stockForNpc(npc, itemId) {
  const ctx = shopContextForNpc(npc), item = itemDefById(itemId);
  if (!ctx || !item) return 0;
  return stockCount(ctx.record, ctx.shopKey, ctx.shop, item);
}
/**
 * 상인과 흥정한다. 성공하면 오늘 이 상점 값이 깎이고, 실패하면 값이
 * 오르는 쪽으로 기울며 신용 -1·호감도 -3·쿨다운이 붙는다 (하루 2회).
 */
export function haggleWithShop(npc) {
  const ctx = shopContextForNpc(npc), p = S.player;
  if (!ctx) return null;
  if (!ctx.open) {
    toast(`${npc.name}: “지금은 문을 닫았소. 영업은 ${ctx.hoursLabel}이오.”`, 3200);
    return null;
  }
  const res = attemptHaggle(S.shops || {}, ctx.shopKey, ctx.shop, itemDefs(), {
    day: ctx.day, gameMin: S.gameMin, credit: p.credit, standing: p.standing,
    disposition: npc.disposition ?? 20,
  });
  S.shops = res.state;
  if (!res.canAttempt) {
    toast(res.attempts >= 2
      ? `${npc.name}: “오늘 흥정은 여기까지요. 내일 다시 오시오.”`
      : `${npc.name}: “값 얘기는 한참 뒤에 다시 합시다.”`, 3400);
    return res;
  }
  p.credit = Math.min(100, Math.max(0, p.credit + res.creditDelta));
  npc.disposition = Math.min(100, Math.max(-100,
    (npc.disposition ?? 20) + res.dispositionDelta));
  if (res.success)
    toast(res.haggle > 0
      ? `${npc.name}: “좋소, 오늘은 ${Math.round(res.haggle * 100)}% 깎아 드리리다. 팔 때도 조금 후하게 쳐 드리죠.”`
      : `${npc.name}: “알겠소, 오른 값은 거두리다. 원래 값으로 합시다.”`, 4200);
  else
    toast(res.haggle < 0
      ? `${npc.name}: “흥정은 그만. 오히려 값을 ${Math.round(-res.haggle * 100)}% 올려 받겠소.” (신용 -1)`
      : `${npc.name}: “깎아 준 값은 없던 일로 합시다.” (신용 -1)`, 4200);
  playSfx("coin");
  return res;
}
/** 상점에서 구매해 S에 반영. 메뉴는 actions.js가 만든다. */
export function buyFromShop(npc, itemId) {
  const ctx = shopContextForNpc(npc), item = itemDefById(itemId), p = S.player;
  if (!ctx || !item) return false;
  if (!ctx.open) {
    toast(`${npc.name}: “지금은 문을 닫았소. 영업은 ${ctx.hoursLabel}이오.”`, 3200);
    return false;
  }
  if (item.shops.includes(ctx.shop) &&
      stockCount(ctx.record, ctx.shopKey, ctx.shop, item) <= 0) {
    toast(`${npc.name}: “${item.name}은(는) 다 팔렸소. 내일 다시 오면 들여놓겠소.”`, 3400);
    return false; // 품절: 재고는 날이 지나면 보충된다
  }
  const res = buyItem(S.inventory || {}, p.gold, item, ctx);
  let fence = null;
  if (res.ok) {
    fence = fenceTradeQuote(npc, item, res.price, "buy");
    if (!fence.ok) { toast(`${npc.name}: “${fence.reason}.”`, 4200); return false; }
  }
  if (!res.ok) {
    toast(`${npc.name}: “${res.reason === "금화가 부족하다"
      ? `${item.name}은 ${res.price}냥이오. 돈이 모자라 보이오` : res.reason}.”`, 3200);
    return false;
  }
  // 뜨겁거나 묵은 조직 장물은 실거래가가 깎이고, 들고 다니면 열기가 오른다.
  const paidPrice = fence?.def ? fence.price : res.price;
  S.inventory = res.inventory; p.gold = res.gold + (res.price - paidPrice);
  if (fence?.heatGain) p.heat = (p.heat || 0) + fence.heatGain;
  const taken = takeStock(S.shops || {}, ctx.shopKey, ctx.shop,
    itemDefs(), item, ctx.day);
  S.shops = taken.state; // 진열 재고 1개 감소
  recordFenceTrade(npc, item, paidPrice, "buy"); // 장물전당포면 조직 장부에 남는다
  playSfx("coin");
  toast(`${item.icon} ${item.name}을(를) ${paidPrice}냥에 샀다 (소지 ${itemCount(S.inventory, item.id)}개, 남은 재고 ${taken.count}개, 금화 ${p.gold}냥)` +
    (fence?.note ? ` · ${fence.note}${fence.heatGain ? ` (열기 +${fence.heatGain})` : ""}` : ""), 3600);
  return true;
}
/** 상점에 판매해 S에 반영. */
export function sellToShop(npc, itemId) {
  const ctx = shopContextForNpc(npc), item = itemDefById(itemId), p = S.player;
  if (!ctx || !item) return false;
  if (!ctx.open) {
    toast(`${npc.name}: “지금은 문을 닫았소. 영업은 ${ctx.hoursLabel}이오.”`, 3200);
    return false;
  }
  const res = sellItem(S.inventory || {}, p.gold, item, ctx);
  let fence = null;
  if (res.ok) {
    fence = fenceTradeQuote(npc, item, res.price, "sell");
    if (!fence.ok) { toast(`${npc.name}: “${fence.reason}.”`, 4600); return false; }
  }
  if (!res.ok) {
    toast(`${npc.name}: “${item.name}은(는) ${res.reason}.”`, 3000);
    return false;
  }
  // 조직 전력이 값을 정한다: 궁핍하면 후려치고 강성하면 후하게 친다.
  const paidPrice = fence?.def ? fence.price : res.price;
  S.inventory = res.inventory; p.gold = res.gold + (paidPrice - res.price);
  // 진열 품목이면 가게 재고로 들어가 다시 살 수 있다 (기준+5 상한)
  S.shops = addStock(S.shops || {}, ctx.shopKey, ctx.shop,
    itemDefs(), item, ctx.day).state;
  recordFenceTrade(npc, item, paidPrice, "sell"); // 장물은 출처 lot와 함께 조직 재고로
  playSfx("coin");
  toast(`${item.icon} ${item.name}을(를) ${paidPrice}냥에 팔았다 (금화 ${p.gold}냥)` +
    (fence?.note ? ` · ${fence.note}` : ""), 3400);
  return true;
}
/**
 * 소모품 사용 (음식·약·숫돌·연막). 암기(throwDamage)는 대상 판정이
 * 필요해 actions.js useInventoryItem이 처리한다.
 * 이득이 없으면 소모하지 않는다 (체력 만땅에 금창약 낭비 방지).
 */
export function useConsumable(itemId) {
  const item = itemDefById(itemId), p = S.player;
  if (!item || !item.effect || item.effect.throwDamage || item.effect.manual)
    return false; // 비급은 martial.js learnFromManual이 처리한다
  if (p.downed) { toast("행동불능 상태에서는 쓸 수 없다"); return false; }
  if (!itemCount(S.inventory || {}, itemId)) {
    toast(`${item.name}이(가) 소지품에 없다`); return false;
  }
  if (item.effect.smoke) {
    const pursuers = S.npcs.filter((n) => n.active && !n.dead && !n.downed &&
      (n.hostileT || 0) > 0 && n.pos.distanceTo(p.pos) < 18);
    if (!pursuers.length) {
      toast("💨 쫓아오는 자가 없다. 연막탄은 아껴 두자", 2600);
      return false;
    }
    S.inventory = removeItem(S.inventory, itemId);
    for (const n of pursuers) {
      n.hostileT = 0; n.provokedByPlayer = false;
      n.fleeT = Math.max(n.fleeT || 0, 2.5); // 연기 속에서 방향을 잃는다
    }
    toast(`💨 연막탄을 터뜨렸다! ${pursuers.length}명이 시야를 잃고 헤맨다`, 3400);
    return true;
  }
  const res = applyItemEffect(item, {
    hp: p.hp, maxHp: p.maxHp, energy: p.energy, maxEnergy: p.maxEnergy || 100,
    fatigue: p.fatigue || 0,
    injuryT: p.injuryT,
    satietyUntil: p.satietyUntil, drunkUntil: p.drunkUntil,
    weaponBuffUntil: p.weaponBuffUntil || 0, gameMin: S.gameMin,
  });
  if (!res.beneficial) {
    toast(`${item.icon} 지금은 ${item.name}을(를) 써도 이득이 없다`, 2600);
    return false;
  }
  S.inventory = removeItem(S.inventory, itemId);
  p.hp = res.vitals.hp; p.energy = res.vitals.energy;
  p.injuryT = res.vitals.injuryT;
  p.satietyUntil = res.vitals.satietyUntil;
  p.drunkUntil = res.vitals.drunkUntil;
  p.weaponBuffUntil = res.vitals.weaponBuffUntil;
  p.meditating = false;
  toast(`${item.icon} ${item.name} 사용: ${res.parts.join(" · ")}`, 3200);
  return true;
}
export { itemDefs, itemDefById };
