// 배속 NaN 오염 회귀 (2027-01-02 위치 표시 검은 화면):
// .speedBtn 공용 스킨을 쓰는 위치 표시·저장 버튼 클릭이 timeScale을
// NaN으로 만들어 gameMin·평판이 오염되고 화면이 밤처럼 까매졌다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseTimeScale, safeElapsedGameMin, safeAdvanceAmount,
} from "../src/game/time-scale.js";

test("배속 파싱: data-scale 없는 버튼 값은 현재 배속을 유지한다", () => {
  assert.equal(parseTimeScale(undefined, 6), 6);
  assert.equal(parseTimeScale(null, 60), 60);
  assert.equal(parseTimeScale("", 6), 6);
  assert.equal(parseTimeScale("abc", 6), 6);
  assert.equal(parseTimeScale("0", 6), 6);
  assert.equal(parseTimeScale("-3", 6), 6);
  assert.equal(parseTimeScale("1", 6), 1);
  assert.equal(parseTimeScale("600", 6), 600);
  assert.equal(parseTimeScale(undefined, NaN), 6);
});

test("시간 전진 방어: NaN 배속·전진량이 gameMin을 오염시키지 않는다", () => {
  assert.ok(Number.isFinite(safeElapsedGameMin(1 / 60, NaN)));
  assert.equal(safeElapsedGameMin(60, 6), 6);
  assert.equal(safeAdvanceAmount(NaN), 0);
  assert.equal(safeAdvanceAmount(Infinity), 0);
  assert.equal(safeAdvanceAmount(720), 720);
});

test("배선: 배속 핸들러는 data-scale 있는 버튼에만 붙는다", () => {
  const input = readFileSync(new URL("../src/game/input.js", import.meta.url), "utf8");
  assert.match(input, /querySelectorAll\("\.speedBtn\[data-scale\]"\)/);
  assert.doesNotMatch(input, /querySelectorAll\("\.speedBtn"\)/);
  // index.html에서 data-scale 없는 .speedBtn(위치 표시·저장 등)이 실제로 존재함을 고정
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const buttons = [...html.matchAll(/<button class="speedBtn[^"]*"([^>]*)>/g)];
  assert.ok(buttons.some((m) => !m[1].includes("data-scale")),
    "data-scale 없는 speedBtn이 있어야 이 회귀가 의미 있다");
  assert.ok(buttons.some((m) => m[1].includes('data-scale="6"')));
});
