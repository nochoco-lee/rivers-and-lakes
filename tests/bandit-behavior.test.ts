// tests/bandit-behavior.test.ts — 녹림 산적 행동 (2027-01-01 사용자 피드백)
// 요구 중 피격 시 전원 적대, 성향·전력 차 기반 도주, 등장 수 랜덤,
// 산채 근처 접근 시 전원 출동+증원 상한/쿨다운.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BANDIT_MAX_MEMBERS, HIDEOUT_ALERT_RADIUS,
  banditCountFromRoll, banditFleeDecision, banditTemperament,
  hideoutAlertDecision,
} from "../src/game/bandit-behavior.js";

const roadEvents = readFileSync(
  new URL("../src/game/road-events.js", import.meta.url), "utf8");
const actions = readFileSync(
  new URL("../src/game/actions.js", import.meta.url), "utf8");

test("등장 산적 수는 2~6명 랜덤이고 3~4명이 가장 흔하다", () => {
  assert.equal(banditCountFromRoll(0), 2);
  assert.equal(banditCountFromRoll(0.3), 3);
  assert.equal(banditCountFromRoll(0.6), 4);
  assert.equal(banditCountFromRoll(0.85), 5);
  assert.equal(banditCountFromRoll(0.99), 6);
  const counts = new Map();
  for (let i = 0; i < 1000; i++) {
    const c = banditCountFromRoll(i / 1000);
    assert.ok(c >= 2 && c <= 6);
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  assert.ok(counts.get(3) + counts.get(4) > counts.get(2) + counts.get(6));
});

test("성향은 우두머리 성격에서 갈리고 독할수록 도주 문턱이 높다", () => {
  const timid = banditTemperament({ bravery: 0.1, timidity: 0.9, loyalty: 0.1, vengefulness: 0.1 });
  const ordinary = banditTemperament({ bravery: 0.45, timidity: 0.55, loyalty: 0.35, vengefulness: 0.55 });
  const bold = banditTemperament({ bravery: 0.9, timidity: 0.1, loyalty: 0.8, vengefulness: 0.9 });
  assert.equal(timid.id, "timid");
  assert.equal(ordinary.id, "ordinary");
  assert.equal(bold.id, "bold");
  assert.ok(timid.fleeRatio < ordinary.fleeRatio);
  assert.ok(ordinary.fleeRatio < bold.fleeRatio);
});

test("한 명 쓰러져도 전력이 비슷하면 도망가지 않는다", () => {
  // 산적 3명 중 1명 쓰러짐, 남은 전력 20 vs 플레이어 16 (보통 플레이어)
  const d = banditFleeDecision({
    groupPower: 20, threatPower: 16, alive: 2, total: 3,
    temperament: banditTemperament({}),
  });
  assert.equal(d.flee, false);
});

test("공격력이 압도적이면 성향 따라 도망간다", () => {
  const base = { groupPower: 20, alive: 2, total: 3 };
  const timid = banditTemperament({ bravery: 0.1, timidity: 0.9, loyalty: 0.1, vengefulness: 0.1 });
  const bold = banditTemperament({ bravery: 0.9, timidity: 0.1, loyalty: 0.8, vengefulness: 0.9 });
  // 전력비 1.5: 겁 많은 무리는 도망, 독한 무리는 버틴다
  assert.equal(banditFleeDecision({ ...base, threatPower: 30, temperament: timid }).flee, true);
  assert.equal(banditFleeDecision({ ...base, threatPower: 30, temperament: bold }).flee, false);
  // 전력비 2.5: 독한 무리도 도망간다
  assert.equal(banditFleeDecision({ ...base, threatPower: 50, temperament: bold }).flee, true);
});

test("절반 이상 쓰러지고 열세면 문턱이 낮아지고, 산채 안방에서는 높아진다", () => {
  const ordinary = banditTemperament({});
  const half = banditFleeDecision({
    groupPower: 20, threatPower: 26, alive: 2, total: 5, temperament: ordinary,
  });
  assert.equal(half.flee, true);
  const home = banditFleeDecision({
    groupPower: 20, threatPower: 34, alive: 3, total: 4,
    temperament: ordinary, homeGround: true,
  });
  assert.equal(home.flee, false, "산채 안방에서는 같은 전력 차에도 버틴다");
});

test("한 방 충격은 겁 많은·보통 무리만 흩뜨린다", () => {
  const base = { groupPower: 20, threatPower: 22, alive: 3, total: 3, shock: 0.95 };
  assert.equal(banditFleeDecision({ ...base, temperament: banditTemperament({}) }).flee, true);
  const bold = banditTemperament({ bravery: 0.9, timidity: 0.1, loyalty: 0.8, vengefulness: 0.9 });
  assert.equal(banditFleeDecision({ ...base, temperament: bold }).flee, false);
});

test("산채 근처 접근 시 전원 출동, 증원은 상한·쿨다운 안에서만", () => {
  const near = hideoutAlertDecision({
    distance: HIDEOUT_ALERT_RADIUS - 5, alive: 4, total: 6, gameMin: 1000,
  });
  assert.equal(near.alert, true);
  assert.equal(near.reinforcements, 2);
  // 이미 경계 중이면 다시 출동하지 않는다
  assert.equal(hideoutAlertDecision({
    distance: 10, alive: 4, total: 6, alerted: true, gameMin: 1000,
  }).alert, false);
  // 멀면 출동하지 않는다
  assert.equal(hideoutAlertDecision({
    distance: HIDEOUT_ALERT_RADIUS + 30, alive: 4, total: 6, gameMin: 1000,
  }).alert, false);
  // 상한에 닿으면 증원 없음
  assert.equal(hideoutAlertDecision({
    distance: 10, alive: 6, total: BANDIT_MAX_MEMBERS, gameMin: 1000,
  }).reinforcements, 0);
  // 쿨다운 중이면 출동은 하되 증원은 없다
  const cooling = hideoutAlertDecision({
    distance: 10, alive: 4, total: 6, gameMin: 1000, reinforceReadyAt: 1200,
  });
  assert.equal(cooling.alert, true);
  assert.equal(cooling.reinforcements, 0);
});

test("배선: 요구 중 피격은 무리 전체를 즉시 적대로 만든다", () => {
  assert.match(roadEvents, /export function onRoadBanditStruck/);
  assert.match(actions, /onRoadBanditStruck\(n, dmg\)/);
  // 도주 결정은 성향·전력 판정을 거친다
  assert.match(roadEvents, /banditFleeDecision\(/);
  // 산채 경계 출동이 advanceEvent에 연결돼 있다
  assert.match(roadEvents, /hideoutAlertDecision\(/);
  // 등장 수 랜덤이 membersFor에 연결돼 있다
  assert.match(roadEvents, /banditCountFromRoll\(/);
});
