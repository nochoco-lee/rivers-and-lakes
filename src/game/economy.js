// economy.js — 인벤토리 + 상점 매매 (docs/economy.md)
// 규칙(가격·거래·사용 효과)은 코어 src/core/economy.ts 미러다. 아이템
// 정의는 data/items.json (fetch 실패 시 data.js 내장 복사본).
// 상점 NPC 매칭은 직업(job, 없으면 이름 추정)+이름 키워드로 한다:
// 약방 주인→약방, 전당포 주인→전당포, 행상인→잡화점 등. 기존 시설
// 서비스(치료/벼리기/식사)는 actions.js에 그대로 있고, 여기는 물건 거래다.
import { WORLD_LOCATIONS, hubLayoutOf, itemDefById, itemDefs, sectDefs } from "./data.js?v=202612280828";
import { S } from "./state.js?v=202612280828";
import { inAlley, inferNpcJob } from "./rules.js?v=202612280828";
import { toast } from "./ui.js?v=202612280828";
import { playSfx } from "./audio.js?v=202612280828";
import { canTradeAt, npcScheduleInfo, shopHoursLabel, shopOpenAt } from "./schedule.js?v=202612280828";
import { frontPriceFactor, frontSellFactor, frontline } from "./frontline.js?v=202612280828";
import { fenceTradeQuote, recordFenceTrade } from "./org-vault.js?v=202612280828";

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
  return "general";
}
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
  return Math.max(1, Math.round(item.price * factor));
}
export function sellPrice(item, ctx) {
  const ratio = ctx.shop === "pawn" ? 0.6
    : ctx.shop === "blackmarket" ? 0.55
    : item.shops[0] === ctx.shop ? 0.5
    : ctx.shop === "general" ? 0.45 : 0.4;
  const front = ctx.shop === "blackmarket" ? (ctx.frontSellFactor ?? 1) : 1;
  return Math.max(1, Math.floor(item.price * ratio * front));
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
  return { shop, discount, hubKind: S.wilderness ? "village" : (loc ? loc.kind : "village"),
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
/** 상점에서 구매해 S에 반영. 메뉴는 actions.js가 만든다. */
export function buyFromShop(npc, itemId) {
  const ctx = shopContextForNpc(npc), item = itemDefById(itemId), p = S.player;
  if (!ctx || !item) return false;
  if (!ctx.open) {
    toast(`${npc.name}: “지금은 문을 닫았소. 영업은 ${ctx.hoursLabel}이오.”`, 3200);
    return false;
  }
  const res = buyItem(S.inventory || {}, p.gold, item, ctx);
  if (res.ok) {
    const fence = fenceTradeQuote(npc, item, res.price, "buy");
    if (!fence.ok) { toast(`${npc.name}: “${fence.reason}.”`, 4200); return false; }
  }
  if (!res.ok) {
    toast(`${npc.name}: “${res.reason === "금화가 부족하다"
      ? `${item.name}은 ${res.price}냥이오. 돈이 모자라 보이오` : res.reason}.”`, 3200);
    return false;
  }
  S.inventory = res.inventory; p.gold = res.gold;
  recordFenceTrade(npc, item, res.price, "buy"); // 장물전당포면 조직 장부에 남는다
  playSfx("coin");
  toast(`${item.icon} ${item.name}을(를) ${res.price}냥에 샀다 (소지 ${itemCount(S.inventory, item.id)}개, 금화 ${p.gold}냥)`, 3000);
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
  if (res.ok) {
    const fence = fenceTradeQuote(npc, item, res.price, "sell");
    if (!fence.ok) { toast(`${npc.name}: “${fence.reason}.”`, 4600); return false; }
  }
  if (!res.ok) {
    toast(`${npc.name}: “${item.name}은(는) ${res.reason}.”`, 3000);
    return false;
  }
  S.inventory = res.inventory; p.gold = res.gold;
  recordFenceTrade(npc, item, res.price, "sell"); // 장물은 조직 재고·금고로 들어간다
  playSfx("coin");
  toast(`${item.icon} ${item.name}을(를) ${res.price}냥에 팔았다 (금화 ${p.gold}냥)`, 3000);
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
