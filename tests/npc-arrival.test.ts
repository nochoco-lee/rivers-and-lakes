import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  npcArrivalRadius, npcArrived, npcApproachFactor, npcStepLength,
  npcStuckSeconds, NPC_STUCK_LIMIT_SEC,
} from "../src/game/npc-arrival.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

// 순수 도착 규칙으로 1차원 접근을 흉내 낸다. 방향 반전 횟수를 센다.
function simulateApproach(start: number, speed: number, dt: number, opts = {}) {
  let x = start, flips = 0, prevDir = 0, ticks = 0;
  while (!npcArrived(Math.abs(x), speed, dt, opts) && ticks < 10000) {
    const dir = Math.sign(-x) || 1;
    if (prevDir && dir !== prevDir) flips++;
    prevDir = dir;
    x += dir * npcStepLength(Math.abs(x), speed, dt, opts);
    ticks++;
  }
  return { x, flips, ticks };
}

test("도착 반경은 한 틱 이동량보다 작아지지 않는다 (원거리 몰아 움직이기)", () => {
  // 110m 밖 NPC: dt 1/30 × 18틱 = 0.6초, 속도 1.3 → 한 번에 0.78m
  assert.ok(npcArrivalRadius(1.3, 0.6) >= 0.585);
  assert.equal(npcArrivalRadius(1.0, 1 / 30), 0.6);
  assert.equal(npcArrivalRadius(4.4, 1 / 30, { combat: true }), 0.35);
});

test("목표 근처에서 방향 반전 없이 도착 영역에 들어와 멈춘다", () => {
  for (const [start, speed, dt] of [
    [5, 1.3, 0.6], [3.1, 1.2, 0.2], [0.9, 1.0, 1 / 30], [8, 1.15, 0.6],
  ] as const) {
    const r = simulateApproach(start, speed, dt);
    assert.equal(r.flips, 0, `start=${start} flips=${r.flips}`);
    assert.ok(Math.abs(r.x) <= npcArrivalRadius(speed, dt));
  }
});

test("걸음 길이는 남은 거리를 넘지 않는다", () => {
  assert.equal(npcStepLength(0.1, 5, 1), 0.1);
  assert.ok(npcStepLength(10, 1.3, 0.6) <= 0.78);
});

test("비전투 이동은 목표 근처에서 감속하고 전투 이동은 감속하지 않는다", () => {
  assert.equal(npcApproachFactor(10, 1.2, 1 / 30), 1);
  assert.ok(npcApproachFactor(0.7, 1.2, 1 / 30) < 0.5);
  assert.equal(npcApproachFactor(0.7, 4.4, 1 / 30, { combat: true }), 1);
});

test("전투 추격은 공격 사거리(1.6m)까지 감속 없이 닿는다", () => {
  const r = simulateApproach(20, 4.4, 1 / 30, { combat: true });
  assert.equal(r.flips, 0);
  assert.ok(Math.abs(r.x) <= 0.35);
  // 사거리 진입까지 걸린 틱이 감속 없는 직선 이동과 같다
  let x = 20, ticks = 0;
  while (x > 1.6) { x -= npcStepLength(x, 4.4, 1 / 30, { combat: true }); ticks++; }
  assert.equal(ticks, Math.ceil((20 - 1.6) / (4.4 / 30)));
});

test("막힘 누적: 못 움직이면 쌓이고 움직이면 풀린다", () => {
  let t = 0;
  for (let i = 0; i < 20; i++) t = npcStuckSeconds(t, 0, 0.04, 1 / 30);
  assert.ok(t >= NPC_STUCK_LIMIT_SEC);
  for (let i = 0; i < 20; i++) t = npcStuckSeconds(t, 0.04, 0.04, 1 / 30);
  assert.ok(t < NPC_STUCK_LIMIT_SEC);
});

test("런타임 배선: 도착 영역·감속·막힘 포기가 moveNpcToward에 연결돼 있다", () => {
  const path = read("../src/game/pathfinding.js");
  assert.ok(path.includes("npcArrivalRadius(speed, dt, opts)"));
  assert.ok(path.includes("npcStepLength(len, spd, dt"));
  assert.ok(path.includes("_blockedTarget"));
  assert.ok(path.includes("_forcePathT"));
  const sim = read("../src/game/sim.js");
  assert.ok(sim.includes("remain <= 0.65) n.target = null"));
  assert.ok(sim.includes("{ combat: true }"));
});
