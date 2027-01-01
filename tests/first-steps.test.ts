// 첫걸음 안내 (2027-01-02 자율 개선): 의뢰를 한 번도 받아 본 적 없는
// 플레이어에게만 지금 거점의 가장 가까운 의뢰인을 안내하고, 수락·주이야기
// 진행 뒤에는 사라진다. 방위는 북=-z, 동=+x (길 묻기와 같은 부호).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  firstStepLine, pickFirstStepOffer, shouldShowFirstSteps,
} from "../src/core/first-steps.ts";
import { bearingName } from "../src/core/directions.ts";
// @ts-ignore 게임 미러 (순수 JS)
import {
  firstStepBearingName, firstStepLine as gameLine,
  pickFirstStepOffer as gamePick, shouldShowFirstSteps as gameShow,
} from "../src/game/first-steps.js";

const fresh = { wilderness: false, acceptedQuestCount: 0,
  legacyQuestActive: false, storyStage: 0 };

test("첫걸음: 새 강호에서만 보이고 수락·이야기·야외에서는 사라진다", () => {
  assert.equal(shouldShowFirstSteps(fresh), true);
  assert.equal(shouldShowFirstSteps({ ...fresh, acceptedQuestCount: 1 }), false);
  assert.equal(shouldShowFirstSteps({ ...fresh, legacyQuestActive: true }), false);
  assert.equal(shouldShowFirstSteps({ ...fresh, storyStage: 1 }), false);
  assert.equal(shouldShowFirstSteps({ ...fresh, wilderness: true }), false);
  assert.equal(gameShow(fresh), true);
});

test("첫걸음: 거점 내 의뢰 우선, 그다음 가까운 의뢰인, 같으면 보수 큰 순", () => {
  const offers = [
    { id: "far-hub", title: "먼 거점 일", giver: "a", giverName: "갑",
      scope: "hub", rewardGold: 50, giverX: 90, giverZ: 0 },
    { id: "near-field", title: "가까운 야외 일", giver: "b", giverName: "을",
      scope: "field", rewardGold: 99, giverX: 5, giverZ: 0 },
    { id: "near-hub", title: "가까운 거점 일", giver: "c", giverName: "병",
      scope: "hub", rewardGold: 10, giverX: 0, giverZ: -20 },
    { id: "no-pos", title: "위치 모름", giver: "d", giverName: "정",
      scope: "hub", rewardGold: 999, giverX: null, giverZ: null },
  ];
  assert.equal(pickFirstStepOffer(offers, 0, 0)?.id, "near-hub");
  assert.equal(gamePick(offers, 0, 0)?.id, "near-hub");
  assert.equal(pickFirstStepOffer([], 0, 0), null);
});

test("첫걸음 문구: 인물·방위·거리·행동이 한 줄에 있고 8방위 부호가 맞다", () => {
  // 북=-z: 의뢰인이 북쪽 20m
  const north = { id: "n", title: "약초 캐기", giver: "c", giverName: "병",
    scope: "hub", rewardGold: 12, giverX: 0, giverZ: -20 };
  assert.match(firstStepLine(north, 0, 0), /북쪽 20m 병에게 말을 걸어 「약초 캐기」 의뢰를 받아 보라 · 보수 12냥/);
  assert.equal(gameLine(north, 0, 0), firstStepLine(north, 0, 0));
  const dirs: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1],
    [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  for (const [dx, dz] of dirs)
    assert.equal(firstStepBearingName(dx, dz), bearingName(dx, dz));
  // 바로 곁이면 방위 대신 곁이라고 말한다
  assert.match(firstStepLine({ ...north, giverZ: -3 }, 0, 0), /바로 곁 병/);
  // 의뢰가 없으면 사람에게 묻는 법을 안내한다
  assert.match(firstStepLine(null, 0, 0), /상호작용\(E\)으로 길·소문을 물어보라/);
});

test("첫걸음 배선: HUD 트래커 첫 줄, 의뢰 목록은 거점·시점 캐시", () => {
  const ui = readFileSync(new URL("../src/game/ui.js", import.meta.url), "utf8");
  assert.match(ui, /firstStepHudLine\(\), storyHudLine\(\)/);
  assert.match(ui, /questPeriodOf\(S\.gameMin\)/);
  assert.match(ui, /acceptedQuestCount: Object\.keys\(S\.cityQuests/);
});
