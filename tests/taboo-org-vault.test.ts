// 금기 정화·정파 토벌대·사파 조직 금고 검증.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  purificationQuote, sanitizePurification, emptyTabooPursuit,
  sanitizeTabooPursuit, tabooPursuitScore, tabooPursuitTier,
  scheduleTabooPursuit, tabooPursuitWarning, tabooPursuitDue,
  pursuitProfile, pursuitDecision, atonementQuote,
  pursuitResolutionEffect,
} from "../src/core/taboo-aftermath.ts";
import {
  ORG_VAULTS, orgVaultByHub, orgVaultByNpc, emptyOrgVault,
  sanitizeOrgVaults, orgAccess, recordOrgGold, recordOrgStock,
  settleOrgVault, orgWithdrawQuote, orgTheftQuote, orgStockCount,
  claimOrgRewardDebt, orgQuestHubId, refundOrgQuestReward,
  reserveOrgQuestReward, settleOrgQuestReward,
} from "../src/core/org-vault.ts";
import {
  NPC_LEVY_PERIOD_MIN, levyByHub, npcLevyDecision, npcLevyScenePlan,
} from "../src/core/levy.ts";
import { validateNpcMenus, menuAllowed } from "../src/core/npc-menus.ts";
import { validateGameSave, repairGameSave } from "../src/core/save.ts";

const read = (name: string) => JSON.parse(readFileSync(
  new URL(`../data/${name}`, import.meta.url), "utf8"));

test("정화: 약방은 독공, 무림맹은 마공에 강하고 목격 바닥이 남는다", () => {
  const poison = [{ artId: "p", kind: "poison" as const, trace: 80,
    seen: 3, severity: 3, seenAgeDays: 0 }];
  const demon = [{ artId: "d", kind: "demon" as const, trace: 80,
    seen: 3, severity: 3, seenAgeDays: 0 }];
  const ctx = { faction: "nangin", credit: 20, standing: 15, gameMin: 10000 };
  const pharmPoison = purificationQuote(poison, "pharmacist", ctx);
  const allyPoison = purificationQuote(poison, "ally_master", ctx);
  assert.equal(pharmPoison.ok, true);
  assert.ok(pharmPoison.maxAfter < allyPoison.maxAfter, "해독은 약방이 강하다");
  const pharmDemon = purificationQuote(demon, "pharmacist", ctx);
  const allyDemon = purificationQuote(demon, "ally_master", ctx);
  assert.ok(allyDemon.maxAfter < pharmDemon.maxAfter, "세수는 무림맹이 강하다");
  assert.ok(pharmDemon.cost > allyDemon.cost, "약방 마공 정화는 비싸다");
  assert.equal(pharmPoison.totalSeen, 3, "정화해도 목격 횟수는 남는다");
  // 목격이 오래되면 바닥이 식어 더 씻을 수 있다.
  const old = purificationQuote([{ ...poison[0], trace: 12, seenAgeDays: 70 }],
    "pharmacist", ctx);
  assert.equal(old.maxAfter, 0);
  const recent = purificationQuote([{ ...poison[0], trace: 12 }],
    "pharmacist", ctx);
  assert.ok(recent.maxAfter > 0, "최근 목격 흔적은 한 번에 다 지워지지 않는다");
});

test("정화: 쿨다운·마교·토벌 소집 중 거부와 세이브 정리", () => {
  const entries = [{ artId: "d", kind: "demon" as const, trace: 60,
    seen: 2, severity: 3 }];
  const ctx = { faction: "nangin", credit: 20, standing: 15, gameMin: 10000 };
  assert.equal(purificationQuote(entries, "pharmacist",
    { ...ctx, cooldownUntilGameMin: 12000 }).ok, false);
  assert.equal(purificationQuote(entries, "ally_master",
    { ...ctx, faction: "magyo" }).ok, false);
  assert.equal(purificationQuote(entries, "ally_master",
    { ...ctx, pursuitTier: 1 }).ok, false);
  assert.equal(purificationQuote(entries, "pharmacist",
    { ...ctx, hubFaction: "magyo" }).ok, false, "교내 약방은 마공 흔적을 안 지운다");
  assert.deepEqual(sanitizePurification({ count: "x", cooldownUntilGameMin: -5 }),
    { lastAtGameMin: null, cooldownUntilGameMin: 0, count: 0 });
});

test("토벌대: 한 번 목격은 소집 없음, 반복 목격은 예고 뒤 도래", () => {
  const once = { jeongpaGrudge: 18, totalSeen: 1, maxTrace: 30,
    heat: 15, standing: 0 };
  assert.equal(tabooPursuitTier(tabooPursuitScore(once)), 0);
  const twice = { jeongpaGrudge: 45, totalSeen: 2, maxTrace: 45,
    heat: 30, standing: 0 };
  const tier = tabooPursuitTier(tabooPursuitScore(twice));
  assert.ok(tier >= 2, `반복 목격 단계 ${tier}`);
  const state = emptyTabooPursuit();
  const scheduled = scheduleTabooPursuit(state, tier, 10000);
  assert.equal(scheduled.scheduled, true);
  assert.ok((scheduled.dueGameMin || 0) > 10000 + 1440, "즉시 출동이 아니다");
  assert.equal(tabooPursuitWarning(state, tier, 10000), false);
  assert.equal(tabooPursuitWarning(state, tier,
    (state.dueGameMin || 0) - 700), true, "도래 전 예고 소문");
  assert.equal(tabooPursuitDue(state, tier, state.dueGameMin || 0), true);
  // 압력이 사라지면 소집이 풀린다.
  assert.equal(scheduleTabooPursuit(state, 0, 20000).scheduled, false);
  assert.equal(state.dueGameMin, null);
  assert.deepEqual(sanitizeTabooPursuit({ dueGameMin: "x", count: -2 }).count, 0);
});

test("토벌대: 단계별 전력, 뇌물 없는 판단, 속죄와 격퇴 대가", () => {
  assert.equal(pursuitProfile(1).count, 2);
  assert.equal(pursuitProfile(3).count, 4);
  assert.ok(pursuitProfile(3).hp > pursuitProfile(1).hp);
  const decision = pursuitDecision({ seedKey: "pursuit-test", tier: 2,
    selfPower: 40, playerPower: 18, standing: -10, credit: 0, maxTrace: 70 });
  assert.ok(["attack", "demand_atonement"].includes(decision.action));
  const ctx = { jeongpaGrudge: 60, totalSeen: 3, maxTrace: 60, heat: 40,
    standing: 0, faction: "nangin", gameMin: 30000 };
  const quote = atonementQuote(ctx);
  assert.equal(quote.ok, true);
  assert.ok(quote.cost > 100 && quote.grudgeReduction > 30);
  assert.equal(atonementQuote({ ...ctx, lastAtonedAtGameMin: 29000 }).ok, false,
    "속죄 쿨다운");
  assert.ok(pursuitResolutionEffect("repelled", 2).grudgeDelta > 0,
    "격퇴하면 원한이 더 쌓인다");
  assert.ok(pursuitResolutionEffect("surrendered", 2).grudgeDelta < 0);
});

test("조직 금고: 소속·신용·지위로 열람과 출금이 갈린다", () => {
  const def = orgVaultByHub("nokrim")!;
  const member = orgAccess(def, { sectId: "nokrim", faction: "sapa",
    credit: 40, contribution: 100 });
  assert.equal(member.relation, "member");
  assert.equal(member.canViewLedger, true);
  assert.equal(member.withdrawLimit, 180);
  assert.equal(member.itemLimit, 2);
  const trusted = orgAccess(def, { sectId: "heukdo", faction: "sapa",
    credit: 60, contribution: 0 });
  assert.equal(trusted.canViewLedger, true);
  assert.equal(trusted.canDeposit, true);
  assert.equal(trusted.canWithdrawGold, false, "신용 높은 외인도 출금은 불가");
  const guest = orgAccess(def, { sectId: null, faction: "nangin", credit: 25 });
  assert.equal(guest.canViewSummary, true);
  assert.equal(guest.canViewLedger, false);
  assert.equal(orgAccess(def, { sectId: null, faction: "jeongpa",
    credit: 0 }).canViewSummary, false);
});

test("조직 금고: 징수·장물·정산이 잔액과 장부에 쌓인다", () => {
  const def = orgVaultByHub("heukdo")!;
  const rec = emptyOrgVault(def, 0);
  const before = rec.gold;
  recordOrgGold(rec, "levy", 15, 100, "자릿세 징수");
  assert.equal(rec.gold, before + 15);
  assert.equal(rec.totalLevy, 15);
  recordOrgStock(rec, "jade_token", 1, 110, "장물 입고: 옥패");
  assert.equal(rec.stock.jade_token, 2);
  recordOrgGold(rec, "fence_sell", -48, 110, "장물 매입: 옥패", "jade_token", 1);
  assert.equal(rec.gold, before - 33);
  const settled = settleOrgVault(def, rec, 3 * 1440,
    { jade_token: 80, silk_bolt: 60, smoke_bomb: 28, wine_bottle: 12 });
  assert.equal(settled.days, 3);
  assert.ok(rec.ledger.some((e) => e.kind === "settlement" && /3일 정산/.test(e.label)));
  assert.ok(orgStockCount(rec) >= 0);
  const access = orgAccess(def, { sectId: "heukdo", faction: "sapa",
    credit: 40, contribution: 30 });
  assert.equal(orgWithdrawQuote(rec, access, 3 * 1440).goldLeft, 80);
  assert.equal(orgTheftQuote(rec, 3 * 1440).ok, true);
  rec.lastTheftDay = 3;
  assert.equal(orgTheftQuote(rec, 3 * 1440).ok, false, "금고 털기 하루 1회");
  const clean = sanitizeOrgVaults({
    heukdo: { gold: "x", stock: { jade_token: 2, unknown: 9 },
      ledger: [{ kind: "bogus", label: 3 }] },
    nowhere: { gold: 999 },
  }, ["jade_token"], 0);
  assert.deepEqual(Object.keys(clean), ["heukdo"]);
  assert.equal(clean.heukdo.stock.jade_token, 2);
  assert.equal(clean.heukdo.stock.unknown, undefined);
});

test("메뉴 게이트와 세이브: 지정 창구만, 구버전·깨진 값 복구", () => {
  const menus = read("npc-menus.json");
  assert.deepEqual(validateNpcMenus(menus), []);
  assert.equal(menuAllowed("taboo_purify", { job: "pharmacist" }, menus.gates), true);
  assert.equal(menuAllowed("taboo_purify", { job: "smith" }, menus.gates), false);
  assert.equal(menuAllowed("taboo_atonement", { job: "ally_master" }, menus.gates), true);
  assert.equal(menuAllowed("org_vault", { id: "nokrim_warehouse" }, menus.gates), true);
  assert.equal(menuAllowed("org_vault", { id: "nokrim_guard1" }, menus.gates), false);
  assert.equal(orgVaultByNpc("surochae_fence")?.hubId, "surochae");
  assert.equal(ORG_VAULTS.length, 3);

  const save: any = {
    schemaVersion: 1, savedAtGameMin: 540, faction: "nangin",
    locationId: "inn_village", gameMin: 540, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0,
      satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null, roadEvents: [],
    roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(save).ok, true, "구버전 세이브 호환");
  const broken = { ...save, orgVaults: { nokrim: { gold: "x" } },
    tabooPursuit: { dueGameMin: "soon" } };
  assert.equal(validateGameSave(broken).ok, false);
  const repaired = repairGameSave(broken);
  assert.ok(repaired);
  assert.equal(validateGameSave(repaired!.data).ok, true);
});

test("조직 의뢰 보상: 예약·부족 빚·포기 반환이 금고와 맞는다", () => {
  const def = orgVaultByHub("nokrim")!;
  const rec = emptyOrgVault(def, 0);
  rec.gold = 30; rec.stock = { stolen_jade: 1 };
  const quest = { originHubId: "nokrim", source: "sapa", giver: "nokrim_toll" };
  assert.equal(orgQuestHubId(quest), "nokrim");
  assert.equal(orgQuestHubId({ originHubId: "nokrim", source: "inn",
    giver: "nokrim_inn" }), null);
  const reserved = reserveOrgQuestReward(rec, { gold: 50,
    items: [{ item: "stolen_jade", count: 2 }], gameMin: 10, title: "통행료 수금" });
  assert.equal(reserved.reservedGold, 30);
  assert.equal(reserved.shortfallGold, 20);
  assert.equal(rec.gold, 0);
  assert.equal(rec.stock.stolen_jade, undefined);
  recordOrgGold(rec, "levy", 12, 20, "통행료");
  const settled = settleOrgQuestReward(rec, { dueGold: 50,
    reservedGold: reserved.reservedGold, missingItems: reserved.missingItems,
    itemPrices: { stolen_jade: 25 }, gameMin: 30, title: "통행료 수금" });
  assert.equal(settled.paidGold, 42);
  assert.equal(settled.debtGold, 33); // 금화 부족 8 + 장물 1개 값 25
  assert.equal(rec.rewardDebt, 33);
  recordOrgGold(rec, "settlement", 40, 40, "일일 정산");
  const claim = claimOrgRewardDebt(rec, 50);
  assert.deepEqual(claim, { paidGold: 33, remainingDebt: 0 });
  assert.equal(rec.totalQuestReward, 75);

  const rec2 = emptyOrgVault(def, 0); rec2.gold = 80;
  const r2 = reserveOrgQuestReward(rec2, { gold: 45, items: [],
    gameMin: 0, title: "장부 회수" });
  assert.equal(rec2.gold, 35);
  refundOrgQuestReward(rec2, { reservedGold: r2.reservedGold,
    reservedItems: r2.reservedItems, gameMin: 5, title: "장부 회수" });
  assert.equal(rec2.gold, 80);
  assert.ok(rec2.ledger.some((e) => e.kind === "quest_refund"));
});

test("표행·행상 징수: 낮 구간 계획과 전력·신용별 판정", () => {
  const def = levyByHub("nokrim")!;
  assert.equal(npcLevyScenePlan(def, 2 * 60, 7), null); // 새벽에는 안 온다
  let plan = null, planMin = 0;
  for (let gameMin = 8 * 60; gameMin < 8 * 60 + NPC_LEVY_PERIOD_MIN * 40; gameMin += 30) {
    plan = npcLevyScenePlan(def, gameMin, 7);
    if (plan) { planMin = gameMin; break; }
  }
  assert.ok(plan);
  assert.deepEqual(npcLevyScenePlan(def, planMin, 7), plan);
  const weak = npcLevyDecision(def, { kind: "merchant", label: "행상",
    cargoGold: 150, escortPower: 8, credit: 20, faction: "neutral" });
  assert.equal(weak.outcome, "paid");
  assert.ok(weak.paidGold >= 8);
  const exempt = npcLevyDecision(def, { kind: "caravan", label: "표행",
    cargoGold: 500, escortPower: 50, credit: 60, faction: "sapa" });
  assert.deepEqual([exempt.outcome, exempt.paidGold], ["exempt", 0]);
  const strong = npcLevyDecision(def, { kind: "caravan", label: "표행",
    cargoGold: 650, escortPower: 90, credit: 10, faction: "jeongpa" },
    { orgPower: 44, seedKey: "strong" });
  assert.ok(["refused_left", "standoff_paid", "negotiated"].includes(strong.outcome));
});
