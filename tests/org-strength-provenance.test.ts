// 사파 조직 전력 단계 + 장물 출처 lot 검증.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORG_VAULTS, orgVaultByHub, emptyOrgVault, sanitizeOrgVaults,
  orgStrength, applyOrgStrengthLevyQuote, applyOrgStrengthNegotiation,
  applyOrgStrengthRefusal, orgFencePrice, orgTheftQuote,
  recordOrgStock, recordOrgGold, settleOrgVault,
  peekOrgStockLots, orgLotRisk, orgProvenanceSummary, orgStockCount,
  ensureOrgStockLots, reserveOrgQuestReward, refundOrgQuestReward,
  settleOrgQuestReward,
} from "../src/core/org-vault.ts";

const PRICES = { silk_bolt: 60, animal_hide: 22, wine_bottle: 12,
  rope: 10, jade_token: 80, smoke_bomb: 28, throwing_knife: 18 };
const lotSum = (rec: any, itemId?: string) => rec.stockLots
  .filter((l: any) => !itemId || l.itemId === itemId)
  .reduce((s: number, l: any) => s + l.count, 0);
const assertConsistent = (rec: any) => {
  assert.equal(lotSum(rec), orgStockCount(rec), "lot 합계 = 재고 총량");
  for (const [id, n] of Object.entries(rec.stock))
    assert.equal(lotSum(rec, id), n, `${id} lot 합계 = 재고`);
};

test("전력: 개시 장부는 건실, 금고·재고·빚이 단계를 결정한다", () => {
  for (const def of ORG_VAULTS) {
    const rec = emptyOrgVault(def, 0);
    assert.equal(orgStrength(def, rec, PRICES, 0).tier, "sound", def.hubId);
    assertConsistent(rec);
  }
  const def = orgVaultByHub("nokrim")!;
  const poor = emptyOrgVault(def, 0);
  poor.gold = 10; poor.stock = {}; poor.stockLots = [];
  assert.equal(orgStrength(def, poor, PRICES, 0).tier, "destitute");
  const rich = emptyOrgVault(def, 0);
  rich.gold = 900;
  const mighty = orgStrength(def, rich, PRICES, 0);
  assert.equal(mighty.tier, "mighty");
  assert.ok(mighty.guardPower > orgStrength(def, poor, PRICES, 0).guardPower);
  assert.ok(mighty.guardRadius > orgStrength(def, poor, PRICES, 0).guardRadius);
  // 의뢰 보상 빚은 전력을 깎는다.
  const indebted = emptyOrgVault(def, 0);
  indebted.rewardDebt = 300;
  assert.ok(orgStrength(def, indebted, PRICES, 0).score <
    orgStrength(def, emptyOrgVault(def, 0), PRICES, 0).score - 400);
  // 최근 금고 도난도 경계 점수를 깎는다.
  const robbed = emptyOrgVault(def, 0);
  robbed.lastTheftDay = 0;
  assert.equal(orgStrength(def, robbed, PRICES, 1440).score,
    orgStrength(def, emptyOrgVault(def, 0), PRICES, 1440).score - 40);
});

test("전력: 징수 값·흥정·거부 대가가 단계대로 갈린다", () => {
  const def = orgVaultByHub("heukdo")!;
  const mk = (gold: number) => {
    const rec = emptyOrgVault(def, 0);
    rec.gold = gold; rec.stock = {}; rec.stockLots = [];
    return orgStrength(def, rec, PRICES, 0);
  };
  const poor = mk(10), ordinary = mk(300), mighty = mk(1200);
  const quote = { exempt: false, passActive: false, gold: 20, reason: "",
    canNegotiate: true };
  assert.ok(applyOrgStrengthLevyQuote(quote, poor).gold < 20, "궁핍하면 징수가 무르다");
  assert.equal(applyOrgStrengthLevyQuote(quote, ordinary).gold, 20);
  assert.ok(applyOrgStrengthLevyQuote(quote, mighty).gold > 20, "강성하면 징수가 세다");
  // 흥정으로 정한 값에는 배율을 다시 붙이지 않는다.
  const fixed = { ...quote, gold: 14, reason: "흥정으로 정한 값이다" };
  assert.equal(applyOrgStrengthLevyQuote(fixed, mighty).gold, 14);
  // 면제·패 보유는 전력과 무관하다.
  assert.equal(applyOrgStrengthLevyQuote(
    { ...quote, exempt: true, gold: 0 }, mighty).gold, 0);
  const deal = { ok: true, gold: 14, reason: "깎아 주겠소" };
  const poorDeal = applyOrgStrengthNegotiation(deal, 20, 16, poor);
  const mightyDeal = applyOrgStrengthNegotiation(deal, 20, 26, mighty);
  assert.ok(poorDeal.gold / 16 < mightyDeal.gold / 26,
    "궁핍한 조직이 더 크게 깎아 준다");
  // 신용이 낮아 흥정이 막혀도 궁핍한 조직은 깎아 받는다.
  const refusedDeal = { ok: false, gold: 20, reason: "흥정하지 않소" };
  assert.equal(applyOrgStrengthNegotiation(refusedDeal, 20, 16, poor).ok, true);
  assert.equal(applyOrgStrengthNegotiation(refusedDeal, 20, 26, mighty).ok, false);
  const cost = { sectGrudge: 2, creditLoss: 1, repeated: false };
  assert.deepEqual(applyOrgStrengthRefusal(cost, poor),
    { sectGrudge: 1, creditLoss: 0, repeated: false });
  assert.deepEqual(applyOrgStrengthRefusal(cost, mighty),
    { sectGrudge: 6, creditLoss: 3, repeated: false });
  assert.deepEqual(applyOrgStrengthRefusal(
    { sectGrudge: 0, creditLoss: 0, repeated: true }, mighty),
    { sectGrudge: 0, creditLoss: 0, repeated: true });
});

test("전력: 금고 도난 몫·경계가 단계대로 갈린다", () => {
  const def = orgVaultByHub("surochae")!;
  const mk = (gold: number, stockValue = 0) => {
    const rec = emptyOrgVault(def, 0);
    rec.gold = gold;
    rec.stock = stockValue ? { jade_token: stockValue } : {};
    rec.stockLots = [];
    ensureOrgStockLots(rec, 0);
    return rec;
  };
  const poorQuote = orgTheftQuote(mk(400), 0, def, PRICES);
  const mightyQuote = orgTheftQuote(mk(400, 20), 0, def, PRICES);
  assert.equal(poorQuote.strength.tier, "ordinary");
  assert.equal(mightyQuote.strength.tier, "mighty");
  assert.ok(mightyQuote.gold < poorQuote.gold, "강성한 조직은 한 번에 덜 털린다");
  assert.ok(mightyQuote.strength.guardRadius > poorQuote.strength.guardRadius);
  assert.ok(mightyQuote.strength.theftGrudge > poorQuote.strength.theftGrudge);
});

test("출처: 초기·매각·입고 lot가 쌓이고 뜨거움이 식는다", () => {
  const def = orgVaultByHub("nokrim")!;
  const rec = emptyOrgVault(def, 0);
  assert.equal(orgProvenanceSummary(rec, 0).bySource.initial,
    orgStockCount(rec));
  recordOrgStock(rec, "jade_token", 1, 0, "장물 매입: 옥패",
    { source: "player_sell", heat: 3 });
  recordOrgStock(rec, "silk_bolt", 1, 0, "장물 입고: 비단",
    { source: "player_deposit", heat: 2 });
  assertConsistent(rec);
  const prov = orgProvenanceSummary(rec, 0);
  assert.equal(prov.bySource.player_sell, 1);
  assert.equal(prov.bySource.player_deposit, 1);
  assert.equal(prov.hot, 2, "갓 들어온 장물은 뜨겁다");
  // 9일 지나면 뜨거움 3도 식어 뜨겁지 않다.
  assert.equal(orgProvenanceSummary(rec, 9 * 1440).hot, 0);
  const lot = peekOrgStockLots(rec, "jade_token", 1, 0)[0];
  assert.equal(orgLotRisk(lot, 0).effectiveHeat, 3);
  assert.equal(orgLotRisk(lot, 3 * 1440).effectiveHeat, 2);
  // 오래 묵으면 낡은 재고로 표시된다.
  assert.ok(orgProvenanceSummary(rec, 30 * 1440).stale >= 1);
});

test("출처: 출고는 뜨거운 lot부터, 정합성이 유지된다", () => {
  const def = orgVaultByHub("heukdo")!;
  const rec = emptyOrgVault(def, 0);
  recordOrgStock(rec, "silk_bolt", 1, 5 * 1440, "장물 매입",
    { source: "player_sell", heat: 3 });
  const peeked = peekOrgStockLots(rec, "silk_bolt", 1, 5 * 1440);
  assert.equal(peeked[0].source, "player_sell", "뜨거운 lot가 먼저 나간다");
  recordOrgStock(rec, "silk_bolt", -1, 5 * 1440, "장물 출고");
  assertConsistent(rec);
  assert.equal(orgProvenanceSummary(rec, 5 * 1440).bySource.player_sell, 0);
  assert.equal(recordOrgStock(rec, "silk_bolt", -99, 0, "없는 출고"), false);
  assertConsistent(rec);
});

test("출처: 의뢰 예약·반환은 원래 lot를, 지급은 lot를 함께 넘긴다", () => {
  const def = orgVaultByHub("nokrim")!;
  const rec = emptyOrgVault(def, 0);
  recordOrgStock(rec, "jade_token", 1, 0, "장물 매입",
    { source: "player_sell", heat: 3 });
  const reserved = reserveOrgQuestReward(rec, { gold: 0,
    items: [{ item: "jade_token", count: 1 }], gameMin: 0, title: "옥패 회수" });
  assert.equal(reserved.reservedItems[0].lots?.[0].source, "player_sell");
  assertConsistent(rec);
  refundOrgQuestReward(rec, { reservedGold: 0,
    reservedItems: reserved.reservedItems, gameMin: 1440, title: "옥패 회수" });
  assertConsistent(rec);
  const back = peekOrgStockLots(rec, "jade_token", 1, 1440)[0];
  assert.equal(back.source, "player_sell", "반환돼도 출처가 남는다");
  assert.equal(back.acquiredDay, 0, "입고일도 그대로다");
  // lot 없는 구세이브 예약 반환은 의뢰 예약 반환 출처로 기록된다.
  refundOrgQuestReward(rec, { reservedGold: 0,
    reservedItems: [{ item: "rope", count: 1 }], gameMin: 1440, title: "옛 의뢰" });
  assert.equal(orgProvenanceSummary(rec, 1440).bySource.quest_refund, 1);
  assertConsistent(rec);
  // 부족분 지급도 빠져나간 lot를 알려 준다.
  const settled = settleOrgQuestReward(rec, { dueGold: 0, reservedGold: 0,
    missingItems: [{ item: "jade_token", count: 1 }],
    itemPrices: PRICES, gameMin: 1440, title: "옥패 회수" });
  assert.equal(settled.grantedItems[0].lots?.[0].source, "player_sell");
  assertConsistent(rec);
});

test("출처·전력: 전당포 실거래가와 정산 처분가가 갈린다", () => {
  const def = orgVaultByHub("heukdo")!;
  const mkStrength = (gold: number) => {
    const rec = emptyOrgVault(def, 0);
    rec.gold = gold; rec.stock = {}; rec.stockLots = [];
    return orgStrength(def, rec, PRICES, 0);
  };
  const poor = mkStrength(10), mighty = mkStrength(1200);
  assert.ok(orgFencePrice({ side: "sell", price: 100, strength: poor,
    gameMin: 0 }).price < 100, "궁핍한 조직은 매각가를 후려친다");
  assert.ok(orgFencePrice({ side: "sell", price: 100, strength: mighty,
    gameMin: 0 }).price > 100, "강성한 조직은 후하게 친다");
  const hotLot = { seq: 1, itemId: "jade_token", count: 1,
    source: "player_sell" as const, acquiredDay: 0, heat: 3 };
  const hotBuy = orgFencePrice({ side: "buy", price: 100,
    strength: mighty, lot: hotLot, gameMin: 0 });
  assert.equal(hotBuy.price, 80, "뜨거운 장물은 싸게 넘긴다");
  assert.ok(hotBuy.heatGain > 0, "들고 다니면 열기가 오른다");
  const cooledBuy = orgFencePrice({ side: "buy", price: 100,
    strength: mighty, lot: hotLot, gameMin: 12 * 1440 });
  assert.equal(cooledBuy.price, 100, "식으면 제값이다");
  const staleBuy = orgFencePrice({ side: "buy", price: 100,
    strength: mighty, lot: { ...hotLot, heat: 0, acquiredDay: -30 },
    gameMin: 0 });
  assert.equal(staleBuy.price, 85, "묵은 재고는 싸게 넘긴다");

  // 정산: 뜨거운 장물은 헐값에 처분되고 lot가 함께 빠진다.
  const rec = emptyOrgVault(def, 0);
  rec.stock = { jade_token: 1 }; rec.stockLots = [];
  recordOrgStock(rec, "jade_token", 0, 0, "noop"); // 정합성 복구 경로
  rec.stockLots = [{ seq: 1, itemId: "jade_token", count: 1,
    source: "player_sell", acquiredDay: 0, heat: 3 }];
  rec.nextLotSeq = 2;
  const goldBefore = rec.gold;
  const settled = settleOrgVault(def, rec, 1440, PRICES);
  assert.equal(settled.soldItems, 1);
  assert.equal(settled.hotSold, 1);
  assertConsistent(rec);
  assert.equal(orgStockCount(rec), 0);
  assert.ok(rec.gold > goldBefore, "처분금이 금고로 들어간다");
});

test("세이브: 구버전은 출처 미상 복구, 깨진 lot는 정리·정합", () => {
  const old = sanitizeOrgVaults({
    nokrim: { gold: 100, stock: { silk_bolt: 3, rope: 2 }, ledger: [] },
  }, Object.keys(PRICES), 10 * 1440);
  assertConsistent(old.nokrim);
  assert.equal(orgProvenanceSummary(old.nokrim, 10 * 1440)
    .bySource.unknown, 5, "구세이브 재고는 출처 미상");
  const broken = sanitizeOrgVaults({
    heukdo: { gold: 100, stock: { jade_token: 2 },
      stockLots: [
        { seq: 1, itemId: "jade_token", count: 5, source: "bogus",
          acquiredDay: "x", heat: 99 },
        { seq: 2, itemId: "unknown_item", count: 3, source: "initial" },
        "junk", null,
      ],
      nextLotSeq: "x", ledger: [] },
  }, Object.keys(PRICES), 0);
  assertConsistent(broken.heukdo);
  assert.equal(broken.heukdo.stockLots.length, 1, "넘치는 lot는 덜어 낸다");
  assert.equal(broken.heukdo.stockLots[0].source, "unknown");
  assert.equal(broken.heukdo.stockLots[0].heat, 3, "뜨거움 상한");
  assert.ok(broken.heukdo.nextLotSeq > 1);
  // lot가 모자란 세이브는 미상으로 채운다.
  const short = sanitizeOrgVaults({
    surochae: { gold: 50, stock: { rope: 4 },
      stockLots: [{ seq: 7, itemId: "rope", count: 1,
        source: "player_sell", acquiredDay: 0, heat: 2 }], ledger: [] },
  }, Object.keys(PRICES), 0);
  assertConsistent(short.surochae);
  const prov = orgProvenanceSummary(short.surochae, 0);
  assert.equal(prov.bySource.player_sell, 1);
  assert.equal(prov.bySource.unknown, 3);
  // 징수금이 쌓이면 전력이 실제로 오른다.
  const def = orgVaultByHub("nokrim")!;
  const rec = emptyOrgVault(def, 0);
  rec.gold = 100; rec.stock = {}; rec.stockLots = [];
  assert.equal(orgStrength(def, rec, PRICES, 0).tier, "destitute");
  recordOrgGold(rec, "levy", 500, 0, "통행료 징수");
  assert.equal(orgStrength(def, rec, PRICES, 0).tier, "sound");
});
