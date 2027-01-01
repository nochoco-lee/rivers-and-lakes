// 맹수 물가 추격 회귀 테스트 (2027-01-01 사용자 설계)
// "맹수들이 공격할때 물로 도망치면 물가에서 가만히 서있다가 내가 근처에가서
//  공격할수있는데, 내가 물에 들어가도 물 안에 조금은 따라 들어갔다가 다시
//  물밖으로나가서 기다리고, 내가 뭍 근처로 가면 다시 따라 들어오고"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SPECIES, speciesById, animalWadeProfile, estimateWaterDepth, canWadeTo,
  wadeSpeedFactor, wadeLimitShoreDist, shouldReenterWater, planAnimalWaterMove,
} from "../src/core/wildlife.ts";

const read = (p: string) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const wolf = speciesById("wolf")!;
const bear = speciesById("bear")!;
const WOLF_ATTACK = 1.7 + wolf.size * 0.5;

test("물가 추격: 맹수 종별 진입 거리·수심·속도가 다르고 도망 짐승은 안 들어간다", () => {
  const predators = SPECIES.filter((s) => s.behavior !== "flee");
  assert.deepEqual(predators.map((s) => s.id).sort(),
    ["bear", "boar", "jackal", "snow_bear", "tiger", "wolf"]);
  for (const s of predators) {
    const p = animalWadeProfile(s);
    assert.ok(p.reach >= 2.5 && p.depth >= 0.7, `${s.name} 물가 진입 수치`);
    assert.ok(p.speed > 0.4 && p.speed < 0.75, `${s.name} 물속 감속`);
  }
  // 곰·백곰·호랑이는 늑대·승냥이보다 깊이 들어간다
  assert.ok(animalWadeProfile(bear).reach > animalWadeProfile(wolf).reach);
  assert.ok(animalWadeProfile(speciesById("tiger")).depth >
    animalWadeProfile(speciesById("jackal")).depth);
  for (const s of SPECIES.filter((x) => x.behavior === "flee"))
    assert.equal(animalWadeProfile(s).reach, 0, `${s.name}은 추격 진입 없음`);
});

test("물가 추격: 추정 수심은 물가에서 멀수록 깊어지고 선언 수심을 넘지 않는다", () => {
  // 강: 지형 깊이 0.55m·선언 수심 1.4m로 일정해도 물가 구간이 생긴다
  const river = (shoreDist: number) => estimateWaterDepth(
    { declaredDepth: 1.4, terrainDepth: 0.55, shoreDist });
  assert.ok(Math.abs(river(0) - 0.55) < 1e-9);
  assert.ok(river(1) > river(0) && river(3) > river(1), "멀수록 깊어진다");
  assert.equal(river(20), 1.4, "선언 수심 상한");
  // 호수 물가: 지형이 얕으면 추정 수심도 얕다
  assert.ok(estimateWaterDepth({ declaredDepth: 1.0, terrainDepth: 0.1, shoreDist: 1 }) < 0.3);
  assert.ok(canWadeTo(wolf, 1.5, river(1.5)), "늑대는 얕은 물가까지 들어간다");
  assert.ok(!canWadeTo(wolf, 4, river(4)), "늑대는 깊은 곳까지 못 간다");
  assert.ok(canWadeTo(bear, 3.5, river(3.5)), "곰은 더 깊이 들어간다");
  assert.ok(Math.abs(wadeLimitShoreDist(wolf, 0.55) - 1.875) < 1e-9);
  assert.ok(wadeLimitShoreDist(bear, 0.55) > wadeLimitShoreDist(wolf, 0.55) + 2);
});

test("물가 추격: 물속에서는 느려지고 깊을수록 더 느려진다", () => {
  assert.ok(wadeSpeedFactor(wolf, 0.2) > wadeSpeedFactor(wolf, 0.85));
  assert.ok(wadeSpeedFactor(wolf, 0.85) < 0.45, "한계 수심에서는 절반 이하");
  assert.ok(wadeSpeedFactor(bear, 0.8) > wadeSpeedFactor(speciesById("boar"), 0.8),
    "곰이 멧돼지보다 물에서 빠르다");
});

test("물가 추격: 재진입은 히스테리시스가 있어 경계에서 반복하지 않는다", () => {
  const reenter = (over: any) => shouldReenterWater(wolf, {
    playerInWater: true, playerShoreDist: 6, playerTerrainDepth: 0.55,
    dist: 6, attackRange: WOLF_ATTACK, ...over });
  assert.equal(reenter({}), false, "깊은 물에서는 물가에서 기다린다");
  assert.equal(reenter({ playerShoreDist: 3.4, dist: 3.4 }), true,
    "뭍 근처로 오면 다시 들어간다");
  assert.equal(reenter({ playerShoreDist: 0.3, dist: 6 }), false,
    "반대편 뭍에 붙어 있어도 실제 거리가 멀면 안 들어간다");
  assert.equal(reenter({ playerInWater: false, playerShoreDist: 0, dist: 6 }), false,
    "반대편 뭍으로 나와도 곧장 다시 들어가지 않는다");
  assert.equal(reenter({ playerInWater: false, playerShoreDist: 0, dist: 3 }), true,
    "가까운 뭍으로 나오면 추격 재개");
});

test("물가 추격: 상태 전이 (진입·한계에서 덤비기·후퇴·대기·재진입·빠져나오기)", () => {
  const plan = (over: any) => planAnimalWaterMove({
    behavior: "pack", mode: "chase", shoreWait: false, animalInWater: false,
    candidateInWater: true, candidateAllowed: true, playerInWater: true,
    reenter: false, dist: 5, attackRange: WOLF_ATTACK, ...over });
  assert.deepEqual(plan({}), { action: "wade", shoreWait: false }, "얕은 물로 따라 들어간다");
  assert.deepEqual(plan({ candidateAllowed: false, animalInWater: true }),
    { action: "retreat", shoreWait: true }, "깊으면 물 밖으로 물러난다");
  assert.deepEqual(plan({ candidateAllowed: false, animalInWater: true, dist: 2 }),
    { action: "hold", shoreWait: false }, "공격 거리 안이면 한계에서 덤빈다");
  assert.deepEqual(plan({ shoreWait: true, animalInWater: true, candidateAllowed: false }),
    { action: "retreat", shoreWait: true }, "대기 래치 중에는 계속 빠져나간다");
  assert.deepEqual(plan({ shoreWait: true, candidateAllowed: false }),
    { action: "wait", shoreWait: true }, "뭍에서는 물가에서 기다린다");
  assert.deepEqual(plan({ shoreWait: true, reenter: true }),
    { action: "wade", shoreWait: false }, "뭍 근처로 오면 다시 들어간다");
  // 추격 포기·귀환·사망 흩어짐: 추격이 아니면 물속에서 빠져나오기만 한다
  assert.deepEqual(plan({ mode: "flee", animalInWater: true }),
    { action: "exit", shoreWait: false });
  assert.deepEqual(plan({ mode: "wander", animalInWater: true, shoreWait: true }),
    { action: "exit", shoreWait: false });
  assert.deepEqual(plan({ behavior: "flee", mode: "flee", animalInWater: false }),
    { action: "land", shoreWait: false });
});

// 1차원 물가 시뮬레이션: x<0 뭍, x>=0 물(물가 거리=x, 강 지형 깊이 0.55m).
// 게임 레이어와 같은 판정(후보 허용·후퇴·대기 래치·재진입)으로 늑대를 굴린다.
function simulateWolf(playerX: () => number, seconds: number, startX = -2) {
  const dt = 1 / 30;
  let x = startX, shoreWait = false, entries = 0, wasInWater = false;
  let maxX = x, minDist = Infinity;
  const depthAt = (v: number) => estimateWaterDepth(
    { declaredDepth: 1.4, terrainDepth: 0.55, shoreDist: Math.max(0, v) });
  for (let t = 0; t < seconds; t += dt) {
    const px = playerX();
    const dist = Math.abs(px - x);
    minDist = Math.min(minDist, dist);
    const inWater = x >= 0;
    if (inWater && !wasInWater) entries++;
    wasInWater = inWater;
    maxX = Math.max(maxX, x);
    const dir = Math.sign(px - x) || 1;
    const speed = wolf.speed * (inWater
      ? Math.max(0.38, wadeSpeedFactor(wolf, depthAt(x))) : 1);
    const cand = x + dir * speed * dt;
    const candAllowed = cand < 0 || canWadeTo(wolf, cand, depthAt(cand)) ||
      (inWater && cand < x);
    const reenter = shouldReenterWater(wolf, {
      playerInWater: px >= 0, playerShoreDist: Math.max(0, px),
      playerTerrainDepth: 0.55, dist, attackRange: WOLF_ATTACK,
    }) || (px < 0 && cand < 0);
    const plan = planAnimalWaterMove({
      behavior: wolf.behavior, mode: "chase", shoreWait,
      animalInWater: inWater, candidateInWater: cand >= 0,
      candidateAllowed: candAllowed, playerInWater: px >= 0, reenter,
      dist, attackRange: WOLF_ATTACK,
    });
    shoreWait = plan.shoreWait;
    if (plan.action === "chase" || plan.action === "wade") x = cand;
    else if (plan.action === "retreat")
      x -= Math.max(0.38, wadeSpeedFactor(wolf, depthAt(x))) * wolf.speed * dt;
    // wait·hold: 물가에서 플레이어를 마주 보고 선다 (1차원이라 서성임 없음)
  }
  return { x, maxX, entries, minDist, shoreWait };
}

test("물가 추격 시뮬레이션: 조금 따라 들어갔다가 나가서 기다리고, 뭍 근처면 다시 들어온다", () => {
  // 플레이어가 깊은 물(물가에서 6m)에 머문다: 늑대는 얕은 곳까지 들어갔다가
  // 물 밖으로 나가 기다리며, 들어갔다 나왔다를 반복하지 않는다.
  const deep = simulateWolf(() => 6, 12);
  assert.ok(deep.maxX > 1.4 && deep.maxX < 2.1,
    `얕은 물까지만 들어간다 (최대 ${deep.maxX.toFixed(2)}m)`);
  assert.ok(deep.x < 0, `물 밖으로 나가 기다린다 (x=${deep.x.toFixed(2)})`);
  assert.equal(deep.entries, 1, "진입은 한 번뿐, 진동 없음");
  assert.equal(deep.shoreWait, true);
  assert.ok(deep.minDist > WOLF_ATTACK, "깊은 물에서는 닿지 못한다");

  // 플레이어가 뭍 근처(물가에서 2.5m)로 오면 다시 들어와 물어뜯을 거리까지 닿는다.
  let px = 6;
  const near = simulateWolf(() => px, 12);
  px = 2.5;
  const resumed = simulateWolf(() => px, 6, near.x);
  assert.ok(resumed.minDist <= WOLF_ATTACK,
    `다시 들어와 공격 거리에 닿는다 (최소 ${resumed.minDist.toFixed(2)}m)`);
  assert.ok(resumed.maxX > 0.8, "물속으로 다시 들어갔다");

  // 처음부터 뭍 근처 물에 있으면 곧장 들어와 공격한다 (일방 공격 방지).
  const shallow = simulateWolf(() => 1.2, 6);
  assert.ok(shallow.minDist <= WOLF_ATTACK && shallow.maxX > 0.5);
});

test("물가 추격: 게임 미러 배선 (물 정보·대기 래치 해제·옛 물가 정지 제거)", () => {
  const gw = read("src/game/wildlife.js");
  for (const name of ["animalWadeProfile", "estimateWaterDepth", "canWadeTo",
      "wadeSpeedFactor", "wadeLimitShoreDist", "shouldReenterWater",
      "planAnimalWaterMove", "waterInfoAt", "shoreWait"])
    assert.ok(gw.includes(name), `game/wildlife.js 미러: ${name}`);
  assert.ok(!gw.includes("if (!waterAt(nx, nz))"),
    "물가에서 무조건 멈추던 옛 이동 차단이 없다");
  assert.match(gw, /a\.shoreWait = false;\n    a\.disperseT/,
    "쓰러짐 흩어짐에서 대기 래치가 풀린다");
  assert.match(gw, /b\.shoreWait = false/, "맞으면 대기 래치가 풀려 다시 덤빈다");
  for (const s of predatorsOf(read("src/core/wildlife.ts")))
    assert.ok(gw.includes(s), `종별 물가 수치 미러: ${s}`);
  function predatorsOf(src: string) {
    return [...src.matchAll(/wadeReach: [\d.]+, wadeDepth: [\d.]+, wadeSpeed: [\d.]+/g)]
      .map((m) => m[0]);
  }
});
