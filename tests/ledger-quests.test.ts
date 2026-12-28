// 은원 연쇄 의뢰 (docs/quests.md 수주 경로 3, autonomous-improvement C6).
// 장부에서 의뢰가 발생하고, 완료/포기/열기가 장부를 실제로 갱신하는지 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld } from "../src/core/state.ts";
import { addLedger } from "../src/core/systems.ts";
import {
  advanceQuest, applyQuestAbandon, applyQuestOpen, applyQuestReward,
  generateLedgerQuestOffers, ledgerQuestActiveKey, ledgerQuestTemplateId,
  newQuestProgress, questCooldownKey, validateQuestDefs,
  type LedgerQuestContext, type QuestDef,
} from "../src/core/quests.ts";

const NPCS = [
  { id: "merchant_01", name: "상인", zoneKind: "market" },
  { id: "waiter_01", name: "점소이", zoneKind: "inn" },
  { id: "innkeeper_01", name: "객잔 주인", zoneKind: "inn" },
];

function ctxOf(s: ReturnType<typeof createWorld>,
  over: Partial<LedgerQuestContext> = {}): LedgerQuestContext {
  return {
    seed: 20261227, gameMin: s.gameMinutes, playerId: s.player.id,
    hubId: "inn_village", hubName: "객잔 마을", npcs: NPCS,
    ledger: s.ledger, cooldownUntil: {}, activeLedgerKeys: [], ...over,
  };
}
function complete(s: ReturnType<typeof createWorld>, def: QuestDef) {
  const prog = newQuestProgress(def, s.gameMinutes);
  for (const st of def.stages)
    assert.ok(advanceQuest(def, prog, { type: st.type, target: st.target }),
      `단계 진행 실패: ${st.text}`);
  assert.equal(prog.state, "done");
  const gold = applyQuestReward(s, def, prog);
  return { prog, gold };
}

test("은원 의뢰: 내가 진 은혜는 상대의 부탁으로 뜨고 완료하면 정산된다", () => {
  const s = createWorld();
  addLedger(s, s.player.id, "merchant_01", "gratitude", 15, "외상을 져줌");
  const offers = generateLedgerQuestOffers(ctxOf(s));
  assert.equal(offers.length, 1);
  const def = offers[0];
  assert.equal(def.ledger?.kind, "gratitude_call");
  assert.equal(def.giver, "merchant_01");
  assert.equal(def.source, "ledger");
  assert.deepEqual(validateQuestDefs([def], NPCS.map((n) => n.id)), []);
  const credit0 = s.player.reputation.credit;
  const { gold } = complete(s, def);
  assert.equal(gold, 0); // 보상은 돈이 아니라 은혜 정산+신용/평판
  assert.ok(s.player.reputation.credit > credit0);
  const entry = s.ledger[0];
  assert.equal(entry.settled, true);
  assert.equal(entry.amount, 0);
  // 정산된 장부로는 다시 제안되지 않는다 (반복 파밍 불가)
  assert.equal(generateLedgerQuestOffers(ctxOf(s)).length, 0);
});

test("은원 의뢰: 상대가 진 은혜는 보은 사례로 뜨고 부분 정산은 연쇄로 남는다", () => {
  const s = createWorld();
  addLedger(s, "waiter_01", s.player.id, "gratitude", 30, "도적에게서 구해줌");
  const def = generateLedgerQuestOffers(ctxOf(s))[0];
  assert.equal(def.ledger?.kind, "gratitude_repay");
  assert.equal(def.ledger?.settleAmount, 20); // 1회 상한
  const { gold } = complete(s, def);
  assert.ok(gold > 0);
  assert.equal(s.player.inventory.wound_powder, 2); // 돈만이 아닌 아이템 보상
  const entry = s.ledger[0];
  assert.equal(entry.amount, 10);
  assert.equal(entry.settled, false);
  // 남은 은혜는 쿨다운 뒤 다시 이어지되, 쿨다운 중에는 뜨지 않는다
  const key = questCooldownKey(ledgerQuestTemplateId("gratitude_repay", "waiter_01"),
    "inn_village");
  assert.equal(generateLedgerQuestOffers(ctxOf(s, {
    cooldownUntil: { [key]: s.gameMinutes + 4 * 1440 } })).length, 0);
  const again = generateLedgerQuestOffers(ctxOf(s));
  assert.equal(again.length, 1);
  assert.notEqual(again[0].id, def.id); // 양이 줄면 새 인스턴스
});

test("은원 의뢰: 원한은 도전장과 화해 두 갈래로 뜨고 화해가 더 크게 푼다", () => {
  const s = createWorld();
  addLedger(s, "innkeeper_01", s.player.id, "grudge", 30, "객잔 기물을 부숨");
  const entry = s.ledger[0];
  assert.ok(entry.revengeDueGameMin !== null); // 복수 예정이 잡힌 상태
  const offers = generateLedgerQuestOffers(ctxOf(s));
  assert.deepEqual(offers.map((o) => o.ledger?.kind).sort(),
    ["grudge_duel", "grudge_reconcile"]);
  const reconcile = offers.find((o) => o.ledger?.kind === "grudge_reconcile")!;
  assert.equal(reconcile.ledger?.settleAmount, 25);
  complete(s, reconcile);
  assert.equal(entry.amount, 5);
  assert.equal(entry.revengeDueGameMin, null); // 임계 아래로 내려가 복수가 거둬진다
  // 남은 원한 5는 의뢰 임계 미만이라 다시 뜨지 않는다
  assert.equal(generateLedgerQuestOffers(ctxOf(s)).length, 0);
});

test("은원 의뢰: 도전장 승리도 원한을 정산한다", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "grudge", 12, "거래를 망침");
  const duel = generateLedgerQuestOffers(ctxOf(s))
    .find((o) => o.ledger?.kind === "grudge_duel")!;
  const standing0 = s.player.reputation.standing;
  complete(s, duel);
  assert.equal(s.ledger[0].settled, true);
  assert.ok(s.player.reputation.standing > standing0);
});

test("은원 의뢰: 배상 보따리를 열면 정산되지 않고 원한이 깊어진다", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "grudge", 20, "물건을 훔침");
  const def = generateLedgerQuestOffers(ctxOf(s))
    .find((o) => o.ledger?.kind === "grudge_reconcile")!;
  const prog = newQuestProgress(def, s.gameMinutes);
  assert.equal(applyQuestOpen(s, def, prog), true);
  for (const st of def.stages) advanceQuest(def, prog, { type: st.type, target: st.target });
  assert.equal(applyQuestReward(s, def, prog), 0);
  assert.equal(s.ledger[0].settled, false);
  assert.equal(s.ledger[0].amount, 30); // 정산 없이 원한 +10
});

test("은원 의뢰: 포기 대가가 장부에 남는다 (부탁 저버림/보은 거절)", () => {
  const s = createWorld();
  addLedger(s, s.player.id, "merchant_01", "gratitude", 15, "외상을 져줌");
  const call = generateLedgerQuestOffers(ctxOf(s))[0];
  applyQuestAbandon(s, call, newQuestProgress(call, s.gameMinutes));
  const grat = s.ledger.find((e) => e.kind === "gratitude")!;
  assert.equal(grat.amount, 15); // 은혜는 그대로 남는다
  assert.equal(grat.settled, false);
  const grudge = s.ledger.find((e) => e.kind === "grudge")!;
  assert.equal(grudge.amount, 5); // 저버린 대가로 원한이 얹힌다

  const s2 = createWorld();
  addLedger(s2, "waiter_01", s2.player.id, "gratitude", 15, "구해줌");
  const repay = generateLedgerQuestOffers(ctxOf(s2))[0];
  applyQuestAbandon(s2, repay, newQuestProgress(repay, s2.gameMinutes));
  assert.equal(s2.ledger.length, 1); // 보은 거절은 원한을 만들지 않는다
  assert.equal(s2.ledger[0].amount, 10); // 은혜만 조금 가벼워진다 (파밍 방지)
});

test("은원 의뢰: 거점에 없거나 죽음/행동불능/주이야기 인물은 제안하지 않는다", () => {
  const s = createWorld();
  addLedger(s, "ghost_01", s.player.id, "grudge", 30, "없는 상대");
  addLedger(s, "story_gu_mujin", s.player.id, "grudge", 30, "주이야기 원한");
  addLedger(s, "merchant_01", s.player.id, "grudge", 30, "죽은 상대");
  addLedger(s, "waiter_01", s.player.id, "gratitude", 30, "행동불능 상대");
  const npcs = [
    { id: "story_gu_mujin", name: "구무진" },
    { id: "merchant_01", name: "상인", dead: true },
    { id: "waiter_01", name: "점소이", downed: true },
  ];
  assert.equal(generateLedgerQuestOffers(ctxOf(s, { npcs })).length, 0);
  // 살아서 거점에 있으면 뜬다
  const alive = generateLedgerQuestOffers(ctxOf(s, {
    npcs: [{ id: "merchant_01", name: "상인" }] }));
  assert.equal(alive.length, 2);
});

test("은원 의뢰: 작은 장부·내가 품은 원한·진행 중 형제 갈래는 뜨지 않는다", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "grudge", 5, "비무 패배의 굴욕");
  addLedger(s, s.player.id, "waiter_01", "grudge", 30, "내가 품은 원한");
  assert.equal(generateLedgerQuestOffers(ctxOf(s)).length, 0);

  addLedger(s, "innkeeper_01", s.player.id, "grudge", 20, "원한");
  const active = generateLedgerQuestOffers(ctxOf(s, {
    activeLedgerKeys: [ledgerQuestActiveKey("innkeeper_01", "grudge")] }));
  assert.equal(active.length, 0); // 도전장 진행 중이면 화해도 함께 막힌다
});

test("은원 의뢰: 원한이 있으면 은혜 의뢰보다 먼저 풀어야 한다", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "gratitude", 15, "구해줌");
  addLedger(s, "merchant_01", s.player.id, "grudge", 15, "속임");
  const offers = generateLedgerQuestOffers(ctxOf(s));
  assert.deepEqual(offers.map((o) => o.ledger?.entryKind), ["grudge", "grudge"]);
});

test("은원 의뢰: 정산 후 새로 생긴 장부는 같은 양이어도 새 id를 받는다", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "gratitude", 15, "구해줌");
  const first = generateLedgerQuestOffers(ctxOf(s))[0];
  complete(s, first);
  addLedger(s, "merchant_01", s.player.id, "gratitude", 15, "또 구해줌");
  const second = generateLedgerQuestOffers(ctxOf(s))[0];
  assert.ok(second);
  assert.notEqual(second.id, first.id);
});

test("은원 의뢰: 정의 스냅샷 JSON 왕복 후에도 정산이 동작한다 (세이브 호환)", () => {
  const s = createWorld();
  addLedger(s, "merchant_01", s.player.id, "grudge", 20, "원한");
  const def = JSON.parse(JSON.stringify(
    generateLedgerQuestOffers(ctxOf(s))
      .find((o) => o.ledger?.kind === "grudge_reconcile"))) as QuestDef;
  complete(s, def);
  assert.equal(s.ledger[0].settled, true);
});
