// first-person.test.ts — 1인칭 시점 순수 로직과 배선 검증
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FP_EYE_HEIGHT, FP_HIDDEN_HUD_IDS, FP_KEPT_IDS, FP_PITCH_MAX, FP_PITCH_MIN,
  clampFirstPersonPitch, computeFirstPersonCamera, shouldExitFirstPerson,
} from "../src/game/first-person-core.js";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

test("눈높이 카메라: 눈은 플레이어 위치, 전방은 -(sin,cos)", () => {
  const c = computeFirstPersonCamera({ x: 10, y: 24.25 - FP_EYE_HEIGHT, z: -20, yaw: 0, pitch: 0 });
  assert.ok(near(c.camX, 10) && near(c.camZ, -20));
  assert.ok(near(c.camY, 24.25)); // 황학루 5층 발코니 눈높이 월드 y
  assert.ok(near(c.forwardX, 0) && near(c.forwardZ, -1));
  assert.ok(c.lookZ < c.camZ && near(c.lookY, c.camY)); // 수평 시선
  // yaw=π/2: 3인칭 카메라는 +x쪽에 서므로 전방은 -x(서쪽, 황학루 조망 방향)
  const w = computeFirstPersonCamera({ x: 167.2, y: 22.63, z: -156.8, yaw: Math.PI / 2, pitch: 0 });
  assert.ok(near(w.forwardX, -1) && near(w.forwardZ, 0));
  assert.ok(w.lookX < w.camX);
});

test("시선 앙각은 -camPitch: 위로 끌면(pitch 음수) 올려다본다", () => {
  const up = computeFirstPersonCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: -0.5 });
  assert.ok(up.gaze > 0 && up.lookY > up.camY);
  const down = computeFirstPersonCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0.5 });
  assert.ok(down.gaze < 0 && down.lookY < down.camY);
  assert.equal(clampFirstPersonPitch(9), FP_PITCH_MAX);
  assert.equal(clampFirstPersonPitch(-9), FP_PITCH_MIN);
  assert.equal(clampFirstPersonPitch(NaN), 0);
});

test("승마 시 눈높이 가산", () => {
  const foot = computeFirstPersonCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  const horse = computeFirstPersonCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, mounted: true });
  assert.ok(near(horse.camY - foot.camY, 0.7));
});

test("자동 복귀 판정: 피격·쓰러짐·메뉴·지도", () => {
  assert.equal(shouldExitFirstPerson({}), false);
  assert.equal(shouldExitFirstPerson({ hurtT: 0.3 }), true);
  assert.equal(shouldExitFirstPerson({ downed: true }), true);
  assert.equal(shouldExitFirstPerson({ menuOpen: true }), true);
  assert.equal(shouldExitFirstPerson({ mapOpen: true }), true);
  assert.equal(shouldExitFirstPerson(null), false);
});

test("HUD 숨김 목록이 index.html CSS와 일치하고 조이스틱·전환 버튼은 남는다", () => {
  const html = read("index.html");
  for (const id of FP_HIDDEN_HUD_IDS)
    assert.ok(html.includes(`body.first-person #${id}`), `#${id} 숨김 CSS 없음`);
  assert.match(html, /body\.first-person \.tbtn \{ display:none !important; \}/);
  assert.match(html, /body\.first-person #joyBase \{ opacity:\.45; \}/);
  for (const id of FP_KEPT_IDS) {
    assert.ok(html.includes(`id="${id}"`), `#${id} 요소 없음`);
    assert.ok(!html.includes(`body.first-person #${id},`) &&
      !new RegExp(`body\\.first-person #${id} \\{ display:none`).test(html),
      `#${id}가 숨겨짐`);
  }
});

test("배선: main 카메라 분기·모델 숨김·occluder 생략, input 드래그 클램프", () => {
  const main = read("src/game/main.js");
  assert.match(main, /computeFirstPersonCamera/);
  assert.match(main, /playerMesh\.group\.visible = !firstPerson/);
  assert.match(main, /updateFirstPersonAutoExit\(\)/);
  // occluder 갱신은 3인칭 분기 안에만 있다. 1인칭 분기는 복원만 불러
  // 3인칭에서 걸린 건물 반투명이 1인칭까지 남지 않게 한다.
  const fpBranch = main.slice(main.indexOf("if (firstPerson)"), main.indexOf("} else {", main.indexOf("if (firstPerson)")));
  assert.ok(!fpBranch.includes("updateOccluders"));
  assert.ok(fpBranch.includes("restoreOccluders()"), "1인칭에서 반투명 복원 호출 없음");
  const hubChunk = read("src/game/hub-chunk.js");
  const restore = hubChunk.slice(hubChunk.indexOf("export function restoreOccluders"),
    hubChunk.indexOf("export function collectOccluders"));
  assert.match(restore, /hiddenOccluders\.clear\(\)/);
  assert.match(restore, /buildingSigns.*group\.visible = true/s,
    "복원 시 실내 진입으로 숨긴 간판도 되돌려야 한다");
  const input = read("src/game/input.js");
  assert.match(input, /clampFirstPersonPitch/);
  assert.match(input, /first-person/);
  const fp = read("src/game/first-person.js");
  assert.match(fp, /KeyV/);
  assert.match(fp, /btnView/);
});
