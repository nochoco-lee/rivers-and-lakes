// npc-life.test.ts — 수배범 재배치·생애 1회 드랍/평판·목격 반응 (2026-12-31 피드백)
// 규칙 원본은 src/game/npc-life.js 순수 함수. 데이터 파일과 내장 풀 일치를 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WANTED_NAME_POOL_EMBEDDED, WANTED_REPLACEMENT_MAX_GAME_MIN,
  WANTED_REPLACEMENT_MIN_GAME_MIN, claimDownReward, claimLootDrop,
  emptyNpcLife, generateWantedName, recordNpcDeath, retireWanted,
  sanitizeNpcLife, wantedIdentityForSlot, wantedNamePoolSize,
  witnessReactionFor,
} from "../src/game/npc-life.js";

const poolFile = JSON.parse(readFileSync(
  new URL("../data/wanted-names.json", import.meta.url), "utf8"));

test("이름 풀: 데이터 파일과 내장 폴백이 같고 조합이 수천 가지다", () => {
  assert.deepEqual(poolFile.surnames, WANTED_NAME_POOL_EMBEDDED.surnames);
  assert.deepEqual(poolFile.givenNames, WANTED_NAME_POOL_EMBEDDED.givenNames);
  assert.deepEqual(poolFile.epithets, WANTED_NAME_POOL_EMBEDDED.epithets);
  assert.ok(wantedNamePoolSize() > 10000);
});

test("이름 풀: 최근 쓴 이름은 반복하지 않는다", () => {
  const first = generateWantedName("seed", []);
  const second = generateWantedName("seed", [first.name, first.display]);
  assert.notEqual(second.name, first.name);
});

test("수배범: 거점마다 서로 다른 이름으로 시작한다", () => {
  const state = emptyNpcLife();
  const names = ["hz_thief", "ly_thief", "kf_thief", "xa_thief",
    "sz_thief", "cd_thief"].map((id) =>
    wantedIdentityForSlot(state, id, 0)?.display);
  assert.equal(new Set(names).size, 6);
});

test("수배범: 죽으면 같은 캐릭터가 돌아오지 않고 다른 거점에 새 이름이 예약된다", () => {
  const state = emptyNpcLife();
  const before = wantedIdentityForSlot(state, "hz_thief", 1000);
  const result = retireWanted(state, "hz_thief", 1000);
  assert.ok(result);
  assert.equal(result.from.hubId, "hangzhou");
  assert.notEqual(result.target.hubId, "hangzhou");
  assert.notEqual(result.pending.identity.display, before.display);
  assert.ok(result.pending.dueGameMin >=
    1000 + WANTED_REPLACEMENT_MIN_GAME_MIN);
  assert.ok(result.pending.dueGameMin <=
    1000 + WANTED_REPLACEMENT_MAX_GAME_MIN);
  assert.equal(wantedIdentityForSlot(state, "hz_thief", 1000), null);
  const targetBefore = wantedIdentityForSlot(state, result.target.slotId, 1000);
  assert.notEqual(targetBefore.display, result.pending.identity.display);
  const targetAfter = wantedIdentityForSlot(
    state, result.target.slotId, result.pending.dueGameMin);
  assert.equal(targetAfter.display, result.pending.identity.display);
  assert.ok(targetAfter.generation > 0);
  assert.equal(wantedIdentityForSlot(
    state, "hz_thief", result.pending.dueGameMin), null);
});

test("수배범: 이미 은퇴한 슬롯은 중복 예약되지 않는다", () => {
  const state = emptyNpcLife();
  wantedIdentityForSlot(state, "hz_thief", 0);
  assert.ok(retireWanted(state, "hz_thief", 0));
  assert.equal(retireWanted(state, "hz_thief", 0), null);
  assert.equal(state.wanted.pending.length, 1);
});

test("수배범: 진행 중 퀘스트 목표 슬롯은 교체 대상에서 보호된다", () => {
  const state = emptyNpcLife();
  wantedIdentityForSlot(state, "hz_thief", 0);
  const result = retireWanted(state, "hz_thief", 0, {
    protectedSlotIds: ["ly_thief", "kf_thief", "xa_thief", "sz_thief"],
  });
  assert.equal(result.target.slotId, "cd_thief");
});

test("드랍: 일반 NPC는 두 번째 죽음부터 전리품이 나오지 않는다", () => {
  const state = emptyNpcLife();
  const npc = { id: "merchant", job: "merchant" };
  assert.equal(claimLootDrop(state, npc, 100), true);
  assert.equal(claimLootDrop(state, npc, 200), false);
  assert.equal(claimLootDrop(state, npc, 100000), false);
});

test("평판: 토벌 보상은 같은 캐릭터에게 한 번만 지급된다", () => {
  const state = emptyNpcLife();
  const npc = { id: "bandit_a", role: "bandit" };
  assert.equal(claimDownReward(state, npc, 100), true);
  assert.equal(claimDownReward(state, npc, 200), false);
});

test("새 세대 수배범은 새 캐릭터라 한 번씩 다시 받을 수 있다", () => {
  const state = emptyNpcLife();
  const gen0 = { id: "hz_thief", job: "wanted", wantedGeneration: 0 };
  const gen1 = { id: "hz_thief", job: "wanted", wantedGeneration: 1 };
  assert.equal(claimLootDrop(state, gen0, 0), true);
  assert.equal(claimLootDrop(state, gen0, 10), false);
  assert.equal(claimLootDrop(state, gen1, 20), true);
  assert.equal(claimDownReward(state, gen0, 0), true);
  assert.equal(claimDownReward(state, gen1, 20), true);
});

test("사망 기록이 쌓이고 저장 정리 후에도 유지된다", () => {
  const state = emptyNpcLife();
  const npc = { id: "resident_a", job: "resident" };
  claimLootDrop(state, npc, 100);
  assert.equal(recordNpcDeath(state, npc, 100), 1);
  assert.equal(recordNpcDeath(state, npc, 200), 2);
  const restored = sanitizeNpcLife(JSON.parse(JSON.stringify(state)));
  assert.equal(claimLootDrop(restored, npc, 300), false);
  assert.equal(restored.records["npc:resident_a"].deaths, 2);
});

test("옛 저장과 깨진 값은 빈 기록으로 정리된다", () => {
  assert.deepEqual(sanitizeNpcLife(undefined), emptyNpcLife());
  assert.deepEqual(sanitizeNpcLife({ records: "깨짐", wanted: 3 }),
    emptyNpcLife());
  const partial = sanitizeNpcLife({
    records: { "npc:a": { lootDropped: true, deaths: "x" }, bad: 1 },
  });
  assert.equal(partial.records["npc:a"].lootDropped, true);
  assert.equal(partial.records["npc:a"].deaths, 0);
  assert.equal(partial.records.bad, undefined);
});

const braveAlly = {
  role: "martial", job: "disciple", faction: "jeongpa", ally: true,
  power: 14,
  personality: { bravery: 0.9, timidity: 0.1, loyalty: 0.95, honor: 0.8,
    vengefulness: 0.7, caution: 0.3, greed: 0.2 },
};
const timidMerchant = {
  role: "commoner", job: "merchant", faction: "neutral", ally: false,
  power: 4,
  personality: { bravery: 0.1, timidity: 0.95, loyalty: 0.3, honor: 0.3,
    vengefulness: 0.1, caution: 0.8, greed: 0.7 },
};

test("목격자: 의리 있는 동료는 가해자에게 덤빈다", () => {
  assert.equal(witnessReactionFor(braveAlly,
    { legitimate: false, killerPower: 12 }).action, "attack");
});

test("목격자: 겁 많은 상인은 도망가거나 도움을 부른다", () => {
  assert.ok(["flee", "call_help"].includes(witnessReactionFor(timidMerchant,
    { legitimate: false, killerPower: 14 }).action));
});

test("목격자: 정당 토벌을 본 정파 비동료는 주인공에게 덤비지 않는다", () => {
  const orthodox = { ...braveAlly, ally: false };
  assert.notEqual(witnessReactionFor(orthodox,
    { legitimate: true, victimVillain: true, killerPower: 14 }).action,
  "attack");
});

test("목격자: 수배범 동료는 정당 토벌이어도 복수하려 덤빈다", () => {
  const sapaAlly = { ...braveAlly, faction: "sapa", role: "sapa" };
  assert.equal(witnessReactionFor(sapaAlly,
    { legitimate: true, victimVillain: true, killerPower: 10 }).action,
  "attack");
});

test("목격자: 공식 대결 패배는 반응이 없다", () => {
  assert.equal(witnessReactionFor(braveAlly,
    { officialDuel: true, legitimate: false }).action, "ignore");
});

test("목격자: 수세인 사파 비동료는 흩어진다", () => {
  const sapa = {
    role: "sapa", job: "thug", faction: "sapa", ally: false, power: 5,
    personality: { bravery: 0.25, timidity: 0.8, loyalty: 0.2, honor: 0.1,
      vengefulness: 0.3, caution: 0.6, greed: 0.8 },
  };
  assert.ok(["flee", "watch", "call_help"].includes(
    witnessReactionFor(sapa, { legitimate: false, killerPower: 30 }).action));
});
