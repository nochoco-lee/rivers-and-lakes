// tests/walk-gait.test.ts — 속도 적응 보행 보정 (src/game/walk-gait.js)
// 뒤에서 보면 움찔하게 보이던 걷기: 보폭·주기 불일치와 뒤 실루엣 요소 부족을 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import { walkGaitForSpeed, applyWalkGait, CLIP_STEP_LENGTH } from "../src/game/walk-gait.js";

test("walkGaitForSpeed: 주기×보폭이 이동 속도와 맞는다", () => {
  for (const speed of [1.35, 2.5, 4, 5.5]) {
    const { rate, strideScale } = walkGaitForSpeed(speed);
    const matched = rate * 2 * CLIP_STEP_LENGTH * strideScale;
    assert.ok(Math.abs(matched - speed) < 0.01, `${speed}m/s: matched=${matched}`);
  }
  // 주인공 기본 속도 5.5m/s: 예전처럼 재생만 2.4배로 돌리지 않고 보폭을 키운다
  const hero = walkGaitForSpeed(5.5);
  assert.ok(hero.strideScale > 1.8, `strideScale=${hero.strideScale}`);
  assert.ok(hero.rate < 2.0, `rate=${hero.rate}`);
  // 느린 보행은 클립 원본에 가깝게
  const slow = walkGaitForSpeed(1.35);
  assert.ok(Math.abs(slow.strideScale - 1) < 0.1);
});

function fakeBones() {
  const bone = () => ({ rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } });
  return Object.fromEntries(
    ["Hips", "Spine2", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg",
     "LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase", "LeftArm", "RightArm"]
      .map((n) => [n, bone()]),
  );
}

test("applyWalkGait: 빠른 보행에서 보폭·골반 좌우 이동·팔 외전이 커진다", () => {
  const { strideScale } = walkGaitForSpeed(5.5);
  const at0 = fakeBones(); applyWalkGait(at0, 0, strideScale);      // 왼발 접지
  assert.ok(at0.LeftUpLeg.rotation.x < -0.4, "왼허벅지 앞 스윙 증폭");
  assert.ok(at0.RightUpLeg.rotation.x > 0.4, "오른허벅지 뒤 스윙 증폭");
  assert.ok(at0.LeftArm.rotation.z > 0.05, "뒤로 간 왼팔 외전 (뒤 실루엣)");
  assert.ok(at0.Hips.position.y < -0.1, "접지 구간 골반 낮춤 (발 띄움 방지)");

  const at25 = fakeBones(); applyWalkGait(at25, 0.25, strideScale); // 왼발 지지 중간
  assert.ok(at25.Hips.position.x > 0.008, "골반이 지지 발 쪽으로 이동 (보정분)");
  assert.ok(at25.Hips.position.x < 0.012, "보정만으로 과하게 움직이지 않음");
  const at75 = fakeBones(); applyWalkGait(at75, 0.75, strideScale); // 오른발 지지 중간
  assert.ok(at75.Hips.position.x < -0.008, "골반이 반대쪽으로 이동 (보정분)");
  // 느린 보행은 골반 좌우 보정을 얹지 않는다 (클립 원본 유지)
  const slow = fakeBones(); applyWalkGait(slow, 0.25, walkGaitForSpeed(1.35).strideScale);
  assert.equal(slow.Hips.position.x, 0, "느린 보행 골반 보정 없음");
});

test("공용 walk 클립: 골반 좌우 이동이 읽히되 뒤뚱거리지 않는 크기다", () => {
  const src = readFileSync(new URL("../tools/models/animations.mjs", import.meta.url), "utf8");
  const m = src.match(/const x = ([\d.]+) \* Math\.sin\(t \* TAU\)/);
  assert.ok(m, "walkHipsAt 좌우 이동 상수");
  const clip = parseFloat(m[1]);
  assert.ok(clip >= 0.01 && clip <= 0.015, `clip hips sway=${clip}m`);
  // 주인공 속도에서 클립+보정 합계가 ±2~2.5cm 안팎
  const bones = fakeBones();
  applyWalkGait(bones, 0.25, walkGaitForSpeed(5.5).strideScale);
  const total = clip + bones.Hips.position.x;
  assert.ok(total >= 0.02 && total <= 0.025, `total hips sway=${total}m`);
});

test("주인공·NPC 가 같은 보행 보정을 쓴다", () => {
  for (const f of ["hero-player.js", "npc-v2.js"]) {
    const src = readFileSync(new URL(`../src/game/${f}`, import.meta.url), "utf8");
    assert.match(src, /walkGaitForSpeed/, f);
    assert.match(src, /applyWalkGait/, f);
  }
});
