// 상점 재고/품절·시세 변동·흥정 (docs/economy.md)
// 재고는 사면 줄고 품절이면 못 사며 날이 지나면 보충돼야 하고, 시세는
// 같은 날 같은 거점에서 결정적이어야 하며, 흥정은 하루 2회·쿨다운으로
// 무한 반복이 막히고 실패에 대가가 있어야 한다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SHOP_KINDS, addStock, attemptHaggle, baseStock, buyPrice, ensureShop,
  haggleChance, marketFactor, marketLabel, sanitizeShopState, sellPrice,
  shopKey, stockCount, takeStock,
} from "../src/core/economy.ts";
import { validateGameSave, repairGameSave, SAVE_SCHEMA_VERSION }
  from "../src/core/save.ts";

const items = JSON.parse(readFileSync(
  new URL("../data/items.json", import.meta.url), "utf8")).items;
const byId = (id: string) => items.find((it: { id: string }) => it.id === id);
const KEY = shopKey("hangzhou", "pharmacy", "hz_pharmacist");

test("재고: 사면 줄고 품절이면 못 사고, 날이 지나면 보충된다", () => {
  const powder = byId("wound_powder");
  const base = baseStock(powder, "pharmacy", KEY);
  assert.ok(base >= 5, `전문 상점 금창약 기준 재고 ${base}`);
  let { state, record } = ensureShop({}, KEY, "pharmacy", items, 0);
  assert.equal(stockCount(record, KEY, "pharmacy", powder), base);
  for (let i = 0; i < base; i++) {
    const taken = takeStock(state, KEY, "pharmacy", items, powder, 0);
    assert.equal(taken.ok, true);
    assert.equal(taken.count, base - i - 1, "구매마다 재고 감소");
    state = taken.state;
  }
  const soldOut = takeStock(state, KEY, "pharmacy", items, powder, 0);
  assert.equal(soldOut.ok, false, "품절이면 못 산다");
  assert.equal(soldOut.count, 0);
  // 다음 날 절반쯤 보충, 며칠 지나면 기준까지 찬다
  const nextDay = ensureShop(state, KEY, "pharmacy", items, 1);
  assert.equal(stockCount(nextDay.record, KEY, "pharmacy", powder),
    Math.ceil(base / 2), "하루 보충량");
  const later = ensureShop(nextDay.state, KEY, "pharmacy", items, 5);
  assert.equal(stockCount(later.record, KEY, "pharmacy", powder), base);
  assert.deepEqual(later.record.stock, {}, "기준과 같아지면 희소 기록이 비워진다");
  // 팔면 진열 재고로 돌아오되 기준+5를 넘지 않는다
  let st = later.state;
  for (let i = 0; i < 10; i++)
    st = addStock(st, KEY, "pharmacy", items, powder, 5).state;
  const rec = ensureShop(st, KEY, "pharmacy", items, 5).record;
  assert.equal(stockCount(rec, KEY, "pharmacy", powder), base + 5);
  // 넘친 재고는 날이 지나며 다른 손님에게 팔려 기준 쪽으로 준다
  const decayed = ensureShop(st, KEY, "pharmacy", items, 8).record;
  assert.equal(stockCount(decayed, KEY, "pharmacy", powder), base + 2);
  // 비급은 한 권뿐이고, 전당포 재고는 적다
  const manual = items.find((it: { category: string }) => it.category === "manual");
  assert.equal(baseStock(manual, manual.shops[0], KEY), 1);
  assert.ok(baseStock(byId("silk_bolt"), "pawn", KEY) <= 3);
  // 같은 상점 키면 언제 계산해도 같은 기준 재고
  assert.equal(baseStock(powder, "pharmacy", KEY), base);
});

test("시세: 같은 날 같은 거점은 같은 값, 지역·날짜로 갈리고 범위가 묶인다", () => {
  const powder = byId("wound_powder");
  const ctx = { shop: "pharmacy" as const, hubKind: "city",
    hubId: "hangzhou", day: 3 };
  assert.equal(marketFactor(powder, ctx), marketFactor(powder, { ...ctx }),
    "결정적 계산");
  assert.equal(marketFactor(powder, { shop: "pharmacy" }), 1,
    "거점·날짜가 없으면 시세 변동 없음 (구 호출 호환)");
  const factors = new Set<number>();
  for (let day = 0; day < 14; day++)
    for (const hubId of ["hangzhou", "inn_village", "huashan", "nokrim"])
      factors.add(marketFactor(powder, { ...ctx, hubId, day }));
  assert.ok(factors.size >= 4, `시세 종류 ${factors.size}가지`);
  for (const f of factors) assert.ok(f >= 0.88 && f <= 1.12, `범위 ${f}`);
  // 지역 수요: 마을 식량은 도시보다 싸게, 세외 약은 도시보다 비싸게 기운다
  const ration = byId("dried_ration");
  const avg = (item: never, hubKind: string) => {
    let sum = 0;
    for (let day = 0; day < 30; day++)
      sum += marketFactor(item, { shop: "general", hubKind, hubId: "h", day });
    return sum / 30;
  };
  assert.ok(avg(ration, "village") < avg(ration, "city"), "마을 식량 시세 낮음");
  assert.ok(avg(powder, "seoe") > avg(powder, "city"), "세외 약 시세 높음");
  // 쉬운 말 라벨
  const labels = new Set<string>();
  for (let day = 0; day < 30; day++)
    labels.add(marketLabel(powder, { ...ctx, day }));
  assert.ok([...labels].some((l) => l.startsWith("시세 오름 +")), [...labels].join());
  assert.ok([...labels].some((l) => l.startsWith("시세 내림 -")), [...labels].join());
  // 시세가 오르면 매입가·판매가가 함께 오르되 판매가는 절반만 반영된다
  const cheapDay = [...Array(30).keys()].sort((a, b) =>
    marketFactor(powder, { ...ctx, day: a }) -
    marketFactor(powder, { ...ctx, day: b }))[0];
  const dearDay = [...Array(30).keys()].sort((a, b) =>
    marketFactor(powder, { ...ctx, day: b }) -
    marketFactor(powder, { ...ctx, day: a }))[0];
  assert.ok(buyPrice(powder, { ...ctx, day: dearDay }) >
    buyPrice(powder, { ...ctx, day: cheapDay }), "시세 오르면 비싸게 산다");
  assert.ok(sellPrice(powder, { shop: "pawn", hubKind: "city",
    hubId: "hangzhou", day: dearDay }) >=
    sellPrice(powder, { shop: "pawn", hubKind: "city",
      hubId: "hangzhou", day: cheapDay }), "시세 오른 날 팔면 덜 손해");
});

test("가격 원칙: 시세·흥정 극단에서도 판매가<매입가, 무역 차익 없음", () => {
  for (const item of items) {
    let minBuy = Infinity, maxSell = 0;
    for (const shop of SHOP_KINDS)
      for (const hubKind of ["village", "city", "sect", "sapa", "magyo",
          "seoe", "border"])
        for (const haggle of [-0.05, 0, 0.05, 0.1])
          for (let day = 0; day < 7; day++) {
            const c = { shop, hubKind, hubId: `hub_${hubKind}`, day, haggle };
            assert.ok(sellPrice(item, c) < buyPrice(item, c),
              `${item.id}@${shop}/${hubKind} haggle=${haggle} day=${day}`);
            // 문파 지위 할인·접경 계수를 뺀 시세·흥정만으로는
            // 가장 싸게 사도 가장 후하게 파는 값보다 비싸다 (차익 없음)
            minBuy = Math.min(minBuy, buyPrice(item, c));
            maxSell = Math.max(maxSell, sellPrice(item, c));
            // 지위 할인·접경까지 겹쳐도 같은 상점에서는 원칙이 지켜진다
            const extreme = { ...c, discount: 0.3, frontFactor: 0.8,
              frontSellFactor: 1.25 };
            assert.ok(sellPrice(item, extreme) < buyPrice(item, extreme),
              `극단 ${item.id}@${shop}/${hubKind}`);
          }
    assert.ok(maxSell < minBuy,
      `${item.id} 차익 가능: 최대 판매가 ${maxSell} >= 최소 매입가 ${minBuy}`);
  }
});

test("흥정: 성공하면 깎이고 실패하면 대가, 쿨다운·하루 2회 상한", () => {
  // 확률은 신용·평판·호감도가 높을수록 오르고 거듭할수록 내린다
  const base = { day: 0, gameMin: 600, credit: 20, standing: 15, disposition: 20 };
  assert.ok(haggleChance("general", { ...base, credit: 100 }, 0) >
    haggleChance("general", { ...base, credit: 0 }, 0));
  assert.ok(haggleChance("general", { ...base, standing: 100 }, 0) >
    haggleChance("general", { ...base, standing: -50 }, 0));
  assert.ok(haggleChance("general", { ...base, disposition: 100 }, 0) >
    haggleChance("general", { ...base, disposition: -100 }, 0));
  assert.ok(haggleChance("general", base, 1) < haggleChance("general", base, 0));
  assert.ok(haggleChance("inn", base, 0) > haggleChance("blackmarket", base, 0),
    "암시장은 흥정이 어렵다");
  // 성공 사례를 날짜 스캔으로 찾는다 (결정적 해시라 항상 같은 결과)
  const key = shopKey("inn_village", "inn", "innkeeper");
  let successDay = -1;
  for (let day = 0; day < 60 && successDay < 0; day++) {
    const r = attemptHaggle({}, key, "inn", items,
      { day, gameMin: day * 1440 + 600, credit: 100, standing: 100,
        disposition: 100 });
    if (r.success) successDay = day;
  }
  assert.ok(successDay >= 0, "신용·평판이 높으면 흥정이 통하는 날이 있다");
  const win = attemptHaggle({}, key, "inn", items,
    { day: successDay, gameMin: successDay * 1440 + 600, credit: 100,
      standing: 100, disposition: 100 });
  assert.equal(win.canAttempt, true);
  assert.equal(win.haggle, 0.05, "성공하면 5% 할인");
  assert.equal(win.creditDelta, 0);
  assert.ok(win.dispositionDelta > 0);
  // 같은 상태·같은 조건이면 다시 계산해도 같은 결과 (세이브 되돌리기 불가)
  const again = attemptHaggle({}, key, "inn", items,
    { day: successDay, gameMin: successDay * 1440 + 600, credit: 100,
      standing: 100, disposition: 100 });
  assert.deepEqual(again, win);
  // 쿨다운 중에는 다시 시도할 수 없다
  const cooled = attemptHaggle(win.state, key, "inn", items,
    { day: successDay, gameMin: successDay * 1440 + 601, credit: 100,
      standing: 100, disposition: 100 });
  assert.equal(cooled.canAttempt, false);
  assert.equal(cooled.attempts, 1, "쿨다운 시도는 횟수를 먹지 않는다");
  // 할인된 값으로 실제로 싸게 산다
  const ration = byId("dried_ration");
  const priceCtx = { shop: "inn" as const, hubKind: "village",
    hubId: "inn_village", day: successDay };
  assert.ok(buyPrice(ration, { ...priceCtx, haggle: win.haggle }) <=
    buyPrice(ration, priceCtx));
  const herb = byId("spirit_herb");
  assert.ok(buyPrice(herb, { shop: "pharmacy", hubKind: "city",
      hubId: "hangzhou", day: successDay, haggle: 0.1 }) <
    buyPrice(herb, { shop: "pharmacy", hubKind: "city",
      hubId: "hangzhou", day: successDay }), "10% 할인은 비싼 물건에서 체감된다");
  // 실패 사례: 값이 오르고 신용·호감도가 깎인다
  const darkKey = shopKey("heukdo", "blackmarket", "fence");
  let failDay = -1;
  for (let day = 0; day < 60 && failDay < 0; day++) {
    const r = attemptHaggle({}, darkKey, "blackmarket", items,
      { day, gameMin: day * 1440 + 600, credit: 0, standing: -50,
        disposition: -100 });
    if (!r.success) failDay = day;
  }
  assert.ok(failDay >= 0);
  const lose = attemptHaggle({}, darkKey, "blackmarket", items,
    { day: failDay, gameMin: failDay * 1440 + 600, credit: 0,
      standing: -50, disposition: -100 });
  assert.equal(lose.haggle, -0.05, "실패하면 값이 5% 오르는 쪽으로 기운다");
  assert.equal(lose.creditDelta, -1);
  assert.ok(lose.dispositionDelta < 0);
  assert.equal(lose.cooldownUntil, failDay * 1440 + 600 + 180, "실패 쿨다운 3시간");
  // 하루 2회까지만: 두 번째 시도 뒤에는 그날 더 못 하고, 다음 날 초기화
  const second = attemptHaggle(lose.state, darkKey, "blackmarket", items,
    { day: failDay, gameMin: failDay * 1440 + 900, credit: 0,
      standing: -50, disposition: -100 });
  assert.equal(second.canAttempt, true);
  assert.equal(second.attempts, 2);
  const third = attemptHaggle(second.state, darkKey, "blackmarket", items,
    { day: failDay, gameMin: failDay * 1440 + 1400, credit: 100,
      standing: 100, disposition: 100 });
  assert.equal(third.canAttempt, false, "하루 2회 상한 (무한 반복 불가)");
  const tomorrow = attemptHaggle(second.state, darkKey, "blackmarket", items,
    { day: failDay + 1, gameMin: (failDay + 1) * 1440 + 600, credit: 50,
      standing: 15, disposition: 20 });
  assert.equal(tomorrow.canAttempt, true, "다음 날 다시 흥정 가능");
  assert.equal(tomorrow.attempts, 1);
  assert.ok(tomorrow.haggle >= -0.05 && tomorrow.haggle <= 0.05,
    "어제의 오른 값/할인은 다음 날로 넘어가지 않는다");
});

test("상점 상태 세이브: 구세이브 기본값, 왕복, 깨진 기록 정리·복구", () => {
  // sanitize: 품절 0은 보존, 모르는 아이템·깨진 값은 버리고 범위 clamp
  const cleaned = sanitizeShopState({
    [KEY]: { day: 2, stock: { wound_powder: 0, ghost_item: 3, rope: -1 },
      haggleDay: 2, haggle: 0.5, haggleAttempts: 9, haggleCooldownUntil: 4000 },
    broken: "x",
  }, items.map((it: { id: string }) => it.id));
  assert.deepEqual(cleaned[KEY].stock, { wound_powder: 0, rope: 0 });
  assert.equal(cleaned[KEY].haggle, 0.1);
  assert.equal(cleaned[KEY].haggleAttempts, 2);
  assert.equal(cleaned.broken, undefined);
  assert.deepEqual(sanitizeShopState(undefined), {}, "구세이브는 빈 기록");
  assert.deepEqual(sanitizeShopState(null), {});
  // 왕복: 직렬화했다가 정리해도 같은 기록
  const { state } = ensureShop({}, KEY, "pharmacy", items, 1);
  const taken = takeStock(state, KEY, "pharmacy", items, byId("qi_pill"), 1);
  const roundTrip = sanitizeShopState(
    JSON.parse(JSON.stringify(taken.state)), items.map((it: { id: string }) => it.id));
  assert.deepEqual(roundTrip, taken.state);
  // 세이브 검증: shops 없어도 통과(구버전), 있으면 모양 검증, 깨지면 복구
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 1, faction: "nangin",
    locationId: "hangzhou", gameMin: 1, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {},
    factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true, "구세이브(shops 없음) 통과");
  assert.equal(validateGameSave({ ...good, shops: taken.state }).ok, true);
  assert.equal(validateGameSave({ ...good, shops: [] }).ok, false);
  assert.equal(validateGameSave({ ...good,
    shops: { [KEY]: { stock: { wound_powder: -1 } } } }).ok, false);
  const repaired = repairGameSave({ ...good, shops: { [KEY]: "깨짐" } });
  assert.ok(repaired, "깨진 상점 기록만 버리고 세이브를 살린다");
  assert.equal(repaired.data.shops, undefined);
  assert.equal(validateGameSave(repaired.data).ok, true);
});
