// 수영 중 배·물 구조물 관통 회귀 테스트 (2027-01-02 사용자 제보)
// "수영할때 배를 뚫고가네" — 운하 배 소품에 충돌체가 아예 없던 것이 원인.
// 같은 종류(폴백 운하 배·부두 배·교각·부두/잔교 상판·기둥·정박 객선·수적 배)도 함께 막는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  resolveCollidersSweptFrom, resolveRotatedBoxCollider,
} from "../src/game/collision-core.js";

const RADIUS = 0.42;
const SWIM_FEET_Y = 0.06 - 0.85; // 수면 0.06, 하반신 잠김

function swimInto(colliders: any[], start: any, dirX: number, dirZ: number, ticks = 240) {
  const pos = { ...start };
  let penetrated = false;
  for (let i = 0; i < ticks; i++) {
    const fromX = pos.x, fromZ = pos.z;
    pos.x += dirX * 0.08;
    pos.z += dirZ * 0.08;
    // sim.js와 같은 조건: 물속에서는 water 충돌체만 건너뛴다.
    resolveCollidersSweptFrom(colliders, [], pos, RADIUS, SWIM_FEET_Y, fromX, fromZ,
      { skipWater: true });
    // 면을 따라 미끄러져 모서리를 돌아가는 것은 정상이다. 고체 안으로
    // 중심이 들어간 적이 있는지가 관통 판정이다.
    for (const c of colliders) {
      if (c.circle) {
        if (Math.hypot(pos.x - c.cx, pos.z - c.cz) < c.r) penetrated = true;
      } else if (pos.x > c.minX && pos.x < c.maxX && pos.z > c.minZ && pos.z < c.maxZ) {
        penetrated = true;
      }
    }
  }
  return { ...pos, penetrated };
}

test("운하 배 선체: 수영으로 뚫고 지나가지 못한다", () => {
  // hub-layout.js boat 소품과 같은 치수(1.76×5.9, top 0.85, step)
  const boat = [{ minX: -0.88, maxX: 0.88, minZ: -2.95, maxZ: 2.95, top: 0.85, step: true }];
  const fromSide = swimInto(boat, { x: -4, z: 0 }, 1, 0);
  assert.equal(fromSide.penetrated, false, "옆면을 뚫지 않는다");
  const fromBow = swimInto(boat, { x: 0, z: 6 }, 0, -1);
  assert.equal(fromBow.penetrated, false, "뱃머리를 뚫지 않는다");
});

test("부두 상판: 수영으로는 막히고 경사로 높이에서는 걸어 오를 수 있다", () => {
  // wilderness.js 나루터 부두 조각과 같은 규칙(top 0.73, step)
  const dock = [{ minX: -1.7, maxX: 1.7, minZ: -1.5, maxZ: 1.5, top: 0.73, step: true }];
  const swim = swimInto(dock, { x: -4, z: 0 }, 1, 0);
  assert.equal(swim.penetrated, false, "상판 측면을 뚫지 않는다");
  // 경사로를 올라 발이 상판 0.42m 안에 들면 step 규칙으로 통과한다.
  const pos = { x: -1.9, z: 0 };
  resolveCollidersSweptFrom(dock, [], pos, RADIUS, 0.4, -2.0, 0, { skipWater: true });
  assert.equal(pos.x, -1.9, "경사로 동선은 막지 않는다");
});

test("교각·부두 기둥: 수영으로 뚫지 못한다", () => {
  const pier = [{ minX: -1.8, maxX: 1.8, minZ: -0.55, maxZ: 0.55, top: 3.0 }];
  const hitPier = swimInto(pier, { x: 0, z: -4 }, 0, 1);
  assert.equal(hitPier.penetrated, false, "교각을 뚫지 않는다");
  const pillar = [{ circle: true, cx: 0, cz: 0, r: 0.16, minX: -0.16, maxX: 0.16,
    minZ: -0.16, maxZ: 0.16, top: 0.95 }];
  const hitPillar = swimInto(pillar, { x: -3, z: 0 }, 1, 0);
assert.equal(hitPillar.penetrated, false, "기둥을 뚫지 않는다");
});

test("회전 선체(정박 객선·수적 배): 수영으로 막히고 갑판 높이에서는 통과한다", () => {
  const hull = { cx: 0, cz: 0, halfW: 4.65, halfL: 16.5, heading: 0.7, top: 1.53, bottom: 0.03 };
  const sin = Math.sin(hull.heading), cos = Math.cos(hull.heading);
  // 선체 옆면 바깥(side -8)에서 중심을 향해 헤엄친다.
  const pos = { x: -8 * cos, z: 8 * sin };
  for (let i = 0; i < 240; i++) {
    pos.x += cos * 0.08;
    pos.z -= sin * 0.08;
    resolveRotatedBoxCollider(pos, RADIUS, SWIM_FEET_Y, hull);
  }
  const side = pos.x * cos - pos.z * sin;
  const fwd = pos.x * sin + pos.z * cos;
  assert.ok(Math.abs(side) >= hull.halfW || Math.abs(fwd) >= hull.halfL,
    `선체 안에 있지 않다 (side=${side.toFixed(2)}, fwd=${fwd.toFixed(2)})`);
  // 갑판 위(발이 top 이상)에서는 막지 않는다.
  const onDeck = { x: 0, z: 0 };
  assert.equal(resolveRotatedBoxCollider(onDeck, RADIUS, hull.top, hull), false);
  assert.deepEqual(onDeck, { x: 0, z: 0 });
});

test("물 구조물 빌더가 전부 충돌체를 등록한다", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const layout = read("../src/game/hub-layout.js");
  assert.match(layout, /rotatedColliderDims\(1\.76, 5\.9/, "운하 배 소품 선체 충돌체");
  assert.match(layout, /addCollider\(el\.x, bz, cw \+ 1\.2, 3\.0, 0\.77, \{ step: true \}\)/,
    "운하 다리 상판 측면 충돌체");
  const templates = read("../src/game/hub-templates.js");
  assert.match(templates, /addCollider\(21, 8, 3\.2, 1\.4, 0\.7, \{ step: true \}\)/,
    "폴백 운하 배 선체 충돌체");
  assert.match(templates, /addCollider\(x, z, boatCw, boatCd, 0\.95, \{ step: true \}\)/,
    "부두 배 선체 충돌체");
  assert.match(templates, /addCollider\(6, 0, 18, 4\.5, 0\.53, \{ step: true \}\)/,
    "수로채 부두 상판 충돌체");
  const wild = read("../src/game/wilderness.js");
  assert.match(wild, /addCollider\(px, pz, 3\.6 \* pc \+ 1\.1 \* ps/, "야외 다리 교각 충돌체");
  assert.match(wild, /addCircleCollider\(pil\.x - originX, pil\.z - originZ, 0\.16, top\)/,
    "나루터 부두 기둥 충돌체");
  const fishing = read("../src/game/fishing.js");
  assert.match(fishing, /addCircleCollider\(sx, z \+ sz \* \(hw - 0\.22\), 0\.13, 0\.55\)/,
    "낚시 잔교 물속 기둥 충돌체");
  const river = read("../src/game/river.js");
  assert.match(river, /export function resolveBoatHullCollisions\(\)/, "동적 선체 충돌 함수");
  assert.match(river, /v\.state === "anchored"/, "객선은 정박 중에만 막아 승선 동선 유지");
  const sim = read("../src/game/sim.js");
  assert.match(sim, /resolveBoatHullCollisions\(\);/, "sim이 매 틱 선체 충돌을 푼다");
});
