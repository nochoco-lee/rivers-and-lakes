// actual-training-actions.test.ts — 훈련 완료는 실제 행동으로만 (2027-01-02 무한 매화장 보고)
// 메뉴 선택만으로 완주·사격·숙련이 생기던 가짜 완료를 전수 제거한 회귀 테스트.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { idleClimbState, startClimbRun, stepClimbRun } from "../src/game/plum-climb.js";
import {
  archeryAimOffset, archeryArrowRing, archeryRoundOutcome, emptyCourtyardState,
} from "../src/game/courtyard-rules.js";

const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const poles = Array.from({ length: 8 }, (_, i) => ({ x: i * 2, z: 0, h: 1, r: 0.6 }));
const frame = (run: any, poleIndex: number | null, dtMs = 100) => stepClimbRun(run, {
  dtMs, grounded: poleIndex !== null, inZone: true, poles,
  x: poleIndex === null ? -2 : poles[poleIndex].x,
  y: poleIndex === null ? 2 : poles[poleIndex].h,
  z: 0, bell: null, tierBell: null, sequential: true,
});

test("일반 매화장: 시작만으로 완주하지 않고, 마지막 기둥으로 건너뛰어도 완주하지 않는다", () => {
  let run: any = startClimbRun(idleClimbState());
  assert.equal(run.active, true);
  assert.equal(run.reached, -1);
  let r: any = frame(run, 7, 5000);
  assert.equal(r.events[0]?.type, "skipped");
  assert.equal(r.run.reached, -1, "건너뛴 착지는 진행으로 치지 않는다");
  assert.equal(r.run.active, true);
  run = r.run;
  r = frame(run, 1);
  assert.equal(r.events[0]?.type, "skipped", "1번을 밟기 전 2번도 건너뛰기");
  assert.equal(r.run.reached, -1);
});

test("일반 매화장: 1번부터 8번까지 차례로 밟아야 실제 시간으로 완주한다", () => {
  let run: any = startClimbRun(idleClimbState());
  let finished: any = null;
  for (let i = 0; i < poles.length; i++) {
    const r: any = frame(run, i, 250);
    run = r.run;
    finished = r.events.find((e: any) => e.type === "finished") || finished;
    if (i < poles.length - 1) assert.equal(run.active, true, `${i + 1}번에서는 아직 진행 중`);
  }
  assert.ok(finished, "마지막 기둥에서 완주 이벤트");
  assert.equal(finished.ms, 2000, "실제로 밟으며 흐른 시간만 잰다");
  assert.equal(run.active, false);
});

test("매화장 10개 거점 전부 실제 코스 등록: 소림 24기둥, 나머지 8기둥 sequential", () => {
  const kits = src("courtyard-kits.js");
  assert.match(kits, /M\.plumClimbCourse = \{/);
  assert.match(kits, /sequential: true/);
  assert.match(kits, /M\.archeryRange = \{/);
  const pilot = src("courtyard-pilot.js");
  assert.match(pilot, /export function doPlumRun\(st\) \{[\s\S]{0,160}return startPlumClimbAtStation\(\);/);
  assert.ok(!/plumRunOutcome|PLUM_RUN_TIME/.test(pilot + src("courtyard-rules.js")), "해시 완주 시간 없음");
});

test("궁도: 화살 3대를 실제로 쏜 링만 집계하고, 방향·타이밍이 결과를 바꾼다", () => {
  assert.equal(archeryArrowRing({ aimOffset: 0, angleErrorDeg: 0 }), 10);
  assert.equal(archeryArrowRing({ aimOffset: 0, angleErrorDeg: 90 }), 0);
  assert.ok(archeryArrowRing({ aimOffset: 1, angleErrorDeg: 0 }) < 7, "조준이 끝까지 흔들리면 빗나간다");
  assert.notEqual(archeryAimOffset(0, 0), archeryAimOffset(0.7, 0), "발사 타이밍마다 조준 위치가 다르다");
  const out = archeryRoundOutcome(emptyCourtyardState(), "wuhan", 1000, [10, 2, 0]);
  assert.deepEqual(out.arrows, [10, 2, 0]);
  assert.equal(out.hits, 1);
  assert.equal(out.gold, 5);
  const pilot = src("courtyard-pilot.js");
  assert.match(pilot, /export function startArcheryRound\(\)/);
  assert.match(pilot, /export function shootArcheryArrow\(\)/);
  assert.match(pilot, /st\.kind === "archery_line" && S\.archeryGame\?\.active/);
  assert.ok(!/archeryShotOutcome|doArcheryShot/.test(pilot + src("courtyard-rules.js")), "해시 사격 없음");
  assert.match(src("sim.js"), /updateArcheryGame\(dt\)/);
});

test("목인항: 메뉴는 수련 시작만 하고, 실제 타격 6번을 세어 완료한다", () => {
  const arena = src("arena-pilot.js");
  assert.match(arena, /DUMMY_TRAINING_HITS = 6/);
  assert.match(arena, /S\.dummyTraining = \{ active: true/);
  assert.match(arena, /export function updateDummyTraining\(dt\)/);
  assert.match(arena, /if \(game\.hits >= game\.needed\) finishDummyTraining\(game\)/);
  assert.ok(!/목인을 직접 한 대 쳐 본다|strikeDummyNear/.test(arena), "메뉴가 대신 쳐 주지 않는다");
  const mastery = src("mastery-runtime.js");
  assert.match(mastery, /game\.hits = Math\.min\(game\.needed, game\.hits \+ 1\)/);
  assert.match(src("sim.js"), /updateDummyTraining\(dt\)/);
  assert.match(src("hub-layout.js"), /M\.dummies[^\n]*\.push/, "전 거점 목인이 실제 타격 대상");
  assert.match(src("arena-kit.js"), /M\.dummies[^\n]*\.push/, "연무대 목인도 실제 타격 대상");
});

test("문파·자기 문파 연무장: 메뉴는 시작만 하고 실제 공격 6타 뒤에만 숙련이 오른다", () => {
  const actions = src("actions.js");
  assert.match(actions, /연무장 실제 수련 시작 \(공격 6타/);
  assert.match(actions, /actionTraining\.hits = Math\.min\(actionTraining\.needed, actionTraining\.hits \+ 1\)/);
  assert.match(actions, /onComplete: \(\) => \{\s*martialState\(\)\.teacherCd\[key\]/);
  const playerSect = src("player-sect.js");
  assert.match(playerSect, /연무장 실제 수련 시작 \(공격 6타/);
  assert.match(playerSect, /onComplete: \(\) => \{[\s\S]{0,240}markFacilityUsed/);
});
