import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ANIM_CAMERA_MAX_DIST,
  ANIM_CAMERA_MIN_DIST,
  clampAnimCameraDistance,
  createOrbitPointerTracker,
  defaultAnimCameraDistance,
} from "../src/game/anim-camera-controls.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("anim-test 기본 거리는 세로 모바일에서 동작 전체가 보이게 멀어진다", () => {
  const portrait = defaultAnimCameraDistance(390 / 844);
  const landscape = defaultAnimCameraDistance(844 / 390);
  assert.ok(portrait > 6.5, `세로 기본 거리 ${portrait}`);
  assert.ok(portrait > landscape, "세로 화면이 가로 화면보다 멀어야 한다");
  assert.ok(landscape > 5, `가로 기본 거리 ${landscape}`);
  assert.equal(clampAnimCameraDistance(0), ANIM_CAMERA_MIN_DIST);
  assert.equal(clampAnimCameraDistance(99), ANIM_CAMERA_MAX_DIST);
});

test("anim-test 한 손가락 drag는 회전하고 두 손가락 pinch는 거리를 조절한다", () => {
  const rotations: Array<[number, number]> = [];
  const zooms: number[] = [];
  const tracker = createOrbitPointerTracker({
    onRotate: (dx: number, dy: number) => rotations.push([dx, dy]),
    onZoom: (scale: number) => zooms.push(scale),
  });

  tracker.pointerDown(1, 100, 100);
  tracker.pointerMove(1, 130, 112);
  assert.deepEqual(rotations, [[30, 12]]);

  tracker.pointerDown(2, 230, 112);
  tracker.pointerMove(2, 330, 112); // 손가락 간격 100 -> 200, 카메라 거리 절반
  assert.equal(zooms.length, 1);
  assert.ok(Math.abs(zooms[0] - 0.5) < 1e-9);

  tracker.pointerMove(2, 280, 112); // 간격 200 -> 150, 카메라 거리 4/3배
  assert.ok(Math.abs(zooms[1] - 200 / 150) < 1e-9);

  // 한 손가락을 떼도 남은 손가락의 현재 위치가 기준이 되어 회전이 튀지 않는다.
  tracker.pointerUp(2);
  tracker.pointerMove(1, 140, 120);
  assert.deepEqual(rotations.at(-1), [10, 8]);

  tracker.pointerUp(1);
  assert.equal(tracker.activeCount(), 0);
  assert.equal(tracker.pointerMove(1, 200, 200), false);
});

test("anim-test 모바일 터치와 거리 슬라이더가 배선돼 있다", () => {
  const html = read("../anim-test.html");
  const js = read("../src/game/anim-test.js");

  assert.match(html, /canvas\s*\{[^}]*touch-action:\s*none;/s);
  assert.match(html, /id="camDistSlider"[^>]*type="range"[^>]*min="2\.2"[^>]*max="10"/);
  assert.match(html, /id="camDistVal"/);
  assert.match(html, /핀치\/휠 줌/);

  assert.match(js, /renderer\.domElement\.style\.touchAction = "none"/);
  assert.match(js, /setPointerCapture\(e\.pointerId\)/);
  assert.match(js, /createOrbitPointerTracker/);
  assert.match(js, /"pointercancel"/);
  assert.match(js, /camDistSlider\?\.addEventListener\("input"/);
  assert.match(js, /defaultAnimCameraDistance\(initW \/ initH\)/);
  assert.doesNotMatch(js, /dist:\s*3\.9/);
});
