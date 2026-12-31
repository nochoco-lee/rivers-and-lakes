// 다리 턱·물 진입·수영 자리표시 회귀 테스트 (2026-12-31 사용자 제보)
// "계단 올라가고 실제 건너는 다리는 턱이있는지 걸러서 못올라가 점프를 해야해"
// "물에 들어갈때도 걸렸는지 점프를 해야하더라" + 하반신 잠김·swim 클립 연결.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  replaceWorldFromChunks,
} from "../src/game/collision-core.js";
import { waterStateAt, SWIM_SUBMERGE, WATER_SPEED_FACTOR } from "../src/game/water-state.js";

const DT = 1 / 30;

function walk(world: any, start: any, dirX: number, dirZ: number, speed: number, ticks: number) {
  const { platforms, colliders, ramps } = world;
  const surf = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terr = (x: number, z: number, y: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, y);
  const pos = { ...start };
  let blocked = 0, maxY = pos.y;
  for (let i = 0; i < ticks; i++) {
    const adj = adjustMoveForSlopeWith(surf, terr, pos, dirX * speed * DT, dirZ * speed * DT, false);
    if (adj.blocked) blocked++;
    pos.x += adj.dx; pos.z += adj.dz;
    pos.y = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y + 0.55);
    maxY = Math.max(maxY, pos.y);
  }
  return { pos, blocked, maxY };
}

// hub-layout.js canal 다리와 같은 수치: 상판 top 0.77, 양끝 경사로 0→0.77 (1.6m)
function canalBridgeWorld() {
  const cw = 10;
  const platforms = [{ minX: -(cw / 2 + 0.6), maxX: cw / 2 + 0.6, minZ: -1.5, maxZ: 1.5, top: 0.77 }];
  const ramps = [-1, 1].map((sx) => {
    const inner = sx * (cw / 2 + 0.6), outer = sx * (cw / 2 + 2.2);
    return { minX: Math.min(inner, outer), maxX: Math.max(inner, outer), minZ: -1.5, maxZ: 1.5,
      axis: "x", h0: sx < 0 ? 0 : 0.77, h1: sx < 0 ? 0.77 : 0, kind: "path" };
  });
  const colliders = [-1, 1].map((sz) => ({ minX: -(cw / 2 + 0.6), maxX: cw / 2 + 0.6,
    minZ: sz * 1.4 - 0.09, maxZ: sz * 1.4 + 0.09, top: 1.3 }));
  return { platforms, colliders, ramps };
}

test("운하 다리: 느린 이동·NPC 속도에서도 양방향 점프 없이 건넌다", () => {
  for (const speed of [0.8, 1.5, 5.5]) {
    const east = walk(canalBridgeWorld(), { x: -9, y: 0, z: 0 }, 1, 0, speed, 30 * 30);
    assert.equal(east.blocked, 0, `동행 ${speed}m/s 막힘 없음`);
    assert.ok(east.pos.x > 8, `동행 ${speed}m/s 건넘 (x=${east.pos.x.toFixed(2)})`);
    assert.ok(Math.abs(east.maxY - 0.77) < 1e-6, "상판 높이까지 오른다");
    const west = walk(canalBridgeWorld(), { x: 9, y: 0, z: 0 }, -1, 0, speed, 30 * 30);
    assert.equal(west.blocked, 0, `서행 ${speed}m/s 막힘 없음`);
    assert.ok(west.pos.x < -8, `서행 ${speed}m/s 건넘 (x=${west.pos.x.toFixed(2)})`);
  }
});

test("야외 다리: 회전 상판 양끝 경사로로 양방향 점프 없이 건넌다", () => {
  const heading = 0.6, sin = Math.sin(heading), cos = Math.cos(heading);
  const len = 30;
  const platforms = [{ minX: -20, maxX: 20, minZ: -20, maxZ: 20, top: 0.9,
    rot: { cx: 0, cz: 0, halfW: 2.3, halfL: len / 2, sin, cos } }];
  const ramps = [-1, 1].map((end) => {
    const cx = sin * end * (len / 2 + 1.2), cz = cos * end * (len / 2 + 1.2);
    const r = Math.hypot(2.3, 1.2);
    return { minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r,
      h0: end > 0 ? 0.9 : 0, h1: end > 0 ? 0 : 0.9, kind: "path",
      rot: { cx, cz, halfW: 2.3, halfL: 1.2, sin, cos } };
  });
  const world = { platforms, colliders: [], ramps };
  for (const dir of [1, -1]) {
    const start = { x: -sin * dir * 20, y: 0, z: -cos * dir * 20 };
    const res = walk(world, start, sin * dir, cos * dir, 1.2, 30 * 45);
    assert.equal(res.blocked, 0, `방향 ${dir} 막힘 없음`);
    assert.ok(Math.abs(res.maxY - 0.9) < 1e-6, "상판 높이까지 오른다");
    const along = res.pos.x * sin * dir + res.pos.z * cos * dir;
    assert.ok(along > 19, `방향 ${dir} 건넘 (along=${along.toFixed(2)})`);
  }
});

test("진짜 절벽(3m 테라스)은 여전히 걸어 오를 수 없다", () => {
  const platforms = [{ minX: 0, maxX: 20, minZ: -10, maxZ: 10, top: 3 }];
  const colliders = [{ minX: 0, maxX: 20, minZ: -10, maxZ: 10, top: 3 }];
  const res = walk({ platforms, colliders, ramps: [] }, { x: -2, y: 0, z: 0 }, 1, 0, 1.2, 90);
  assert.ok(res.pos.x < 0, `절벽 앞에서 멈춘다 (x=${res.pos.x.toFixed(2)})`);
});

test("물 상태 판정: 깊은 물은 하반신 잠김 수영, 얕은 물은 첨벙, 상판 위는 건조", () => {
  const canal = { surfaceY: 0.06, depth: 1.4 };
  const swim = waterStateAt(canal, { feetY: 0, groundY: 0 });
  assert.equal(swim.mode, "swim");
  assert.ok(Math.abs(swim.feetY - (0.06 - SWIM_SUBMERGE)) < 1e-9, "발이 수면 0.85m 아래");
  assert.equal(swim.speedFactor, WATER_SPEED_FACTOR);
  assert.equal(waterStateAt(canal, { feetY: 0.77, groundY: 0.77 }).mode, "dry", "다리 상판 위");
  assert.equal(waterStateAt(canal, { feetY: 0.06, waterWalk: true }).mode, "walk", "답수무흔");
  assert.equal(waterStateAt({ surfaceY: 0.16, depth: 0.16 }, { feetY: 0 }).mode, "wade", "연못은 얕다");
  assert.equal(waterStateAt(null, {}).mode, "dry");
});

test("물 진입·탈출: 점프 없이 걸어 들어가 가라앉고, 기슭으로 걸어 나온다", () => {
  // sim.js 수영 높이 완화(3m/s)를 재현: 운하(x 0..10, 수면 0.06, 수심 1.4)
  const zone = { surfaceY: 0.06, depth: 1.4 };
  const pos = { x: -2, y: 0 };
  let swimExit = false;
  for (let i = 0; i < 30 * 8; i++) {
    pos.x += 5.5 * WATER_SPEED_FACTOR * DT;
    const ws = waterStateAt(pos.x >= 0 && pos.x <= 10 ? zone : null, { feetY: pos.y, groundY: 0 });
    if (ws.mode === "swim") swimExit = true;
    if (ws.mode === "swim") pos.y += Math.max(-3 * DT, Math.min(3 * DT, ws.feetY - pos.y));
    else if (swimExit && pos.y < 0) { pos.y = Math.min(0, pos.y + 3 * DT); if (pos.y >= 0) swimExit = false; }
    if (pos.x > 5 && pos.x < 6) assert.ok(pos.y < -0.7, `물속 하반신 잠김 (y=${pos.y.toFixed(2)})`);
  }
  assert.ok(pos.x > 12, `건너편 기슭까지 (x=${pos.x.toFixed(2)})`);
  assert.ok(Math.abs(pos.y) < 1e-6, "기슭에서 다시 선다");
});

test("swim 클립이 공용 클립 라이브러리에 루프로 들어 있다", () => {
  const gltf = JSON.parse(readFileSync(new URL("../assets/models/shared_anims.gltf", import.meta.url), "utf8"));
  const names = gltf.animations.map((a: any) => a.name);
  assert.ok(names.includes("swim"), `클립 목록 ${names.join(",")}`);
  const meta = gltf.extras?.clipDefs?.find((c: any) => c.name === "swim");
  assert.ok(meta && meta.loop === true, "swim 루프 메타");
});

test("청크 교체 시 경사로도 함께 교체된다 (야외 다리 경사로 잔류 금지)", () => {
  const colliders: any[] = [], platforms: any[] = [], waterZones: any[] = [], ramps: any[] = [];
  const A = { colliders: [], platforms: [], waterZones: [], ramps: [{ minX: 0, maxX: 1, minZ: 0, maxZ: 1, axis: "x", h0: 0, h1: 1 }] };
  replaceWorldFromChunks(colliders, platforms, waterZones, ramps, [A]);
  assert.equal(ramps.length, 1);
  replaceWorldFromChunks(colliders, platforms, waterZones, ramps, []);
  assert.equal(ramps.length, 0);
});
