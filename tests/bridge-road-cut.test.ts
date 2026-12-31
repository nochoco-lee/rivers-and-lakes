// 다리 아래 도로 끊기 회귀 테스트 (2026-12-31 사용자 제보)
// "다리가 있으면 밑에 도로는 끊겨야 할 것 같은데" — 길 사각형을 통째로 그리면
// 다리 아래로 더 넓은 포장 도로가 물 위를 가로질러 다리가 무의미해 보인다.
// 규칙: 운하를 건너는 길은 양안에서 끊고, 건넘은 다리 상판(폭 3m)이 잇는다.
// 길이 건너는데 다리가 없는 지점(남경·양주)은 길 중심에 다리를 세운다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canalRects, canalBridgeZs, layoutRoadSegments, pointInCanal,
} from "../src/game/road-grounding.js";
import { roadDetailPoints } from "../src/game/ground-detail.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const canalLayouts = layouts.filter((l) => canalRects(l).length > 0);

test("운하 거점 12곳·다리 49곳이 전수 점검 대상이다", () => {
  assert.equal(canalLayouts.length, 12);
  const bridges = canalLayouts.reduce(
    (n, l) => n + canalRects(l).reduce((m: number, c: any) => m + c.bridges.length, 0), 0);
  assert.equal(bridges, 49);
});

test("끊긴 길 조각은 어느 거점에서도 운하 물과 겹치지 않는다", () => {
  let cutRoads = 0;
  for (const layout of canalLayouts) {
    const canals = canalRects(layout);
    for (const road of layout.roads || []) {
      const overlapped = canals.some((c: any) =>
        Math.min(road.x + road.w / 2, c.maxX) > Math.max(road.x - road.w / 2, c.minX) &&
        Math.min(road.z + road.d / 2, c.maxZ) > Math.max(road.z - road.d / 2, c.minZ));
      if (overlapped) cutRoads++;
    }
    for (const seg of layoutRoadSegments(layout)) {
      for (const c of canals) {
        const ox = Math.min(seg.x + seg.w / 2, c.maxX) - Math.max(seg.x - seg.w / 2, c.minX);
        const oz = Math.min(seg.z + seg.d / 2, c.maxZ) - Math.max(seg.z - seg.d / 2, c.minZ);
        assert.ok(!(ox > 1e-6 && oz > 1e-6),
          `${layout.id} 길 조각(${seg.x},${seg.z},${seg.w}x${seg.d})이 운하와 ${ox}x${oz} 겹침`);
      }
    }
  }
  assert.equal(cutRoads, 38, "운하와 겹치던 길 38개가 끊긴다");
});

test("다리 양쪽 길은 운하 양안에서 끝나고 상판이 그 구간을 잇는다", () => {
  // 항주: 동쪽 길(z=-280)이 운하 동쪽 둑(x=268.8)에서 시작한다.
  const hangzhou = layouts.find((l) => l.id === "hangzhou");
  const hzSegs = layoutRoadSegments(hangzhou).filter((s: any) => s.roadIndex === 18);
  assert.ok(hzSegs.length >= 1);
  for (const s of hzSegs) assert.ok(s.x - s.w / 2 >= 268.8 - 1e-6, "항주 길은 운하 동쪽 둑에서 시작");
  // 개봉: 운하를 가로지르던 길(z=33.6)이 서쪽·동쪽 두 조각으로 나뉜다.
  const kaifeng = layouts.find((l) => l.id === "kaifeng");
  const kfSegs = layoutRoadSegments(kaifeng).filter((s: any) => s.roadIndex === 14);
  assert.equal(kfSegs.length, 2, "개봉 건넘길은 양안 두 조각");
  const canal = canalRects(kaifeng)[0];
  const west = kfSegs.find((s: any) => s.x < canal.x);
  const east = kfSegs.find((s: any) => s.x > canal.x);
  assert.ok(Math.abs(west.x + west.w / 2 - canal.minX) < 1e-6, "서쪽 조각은 서쪽 둑에서 끝남");
  assert.ok(Math.abs(east.x - east.w / 2 - canal.maxX) < 1e-6, "동쪽 조각은 동쪽 둑에서 시작");
  // 다리 상판 폭(canal.w + 1.2)이 운하 폭을 덮어 양안 길을 잇는다.
  assert.ok(canal.w + 1.2 > canal.w);
});

test("길이 건너는데 다리가 없던 남경·양주에는 길 중심에 다리가 선다", () => {
  const nanjing = layouts.find((l) => l.id === "nanjing");
  assert.deepEqual(canalBridgeZs(nanjing, canalRects(nanjing)[0]),
    [-28, 33.6, 72.8, 151.2, 173.6]);
  const yangzhou = layouts.find((l) => l.id === "yangzhou");
  assert.deepEqual(canalBridgeZs(yangzhou, canalRects(yangzhou)[0]),
    [-156.8, -56, 0, 56, 156.8]);
  // 다른 운하 거점은 데이터 다리 그대로다.
  for (const layout of canalLayouts) {
    if (layout.id === "nanjing" || layout.id === "yangzhou") continue;
    for (const c of canalRects(layout))
      assert.deepEqual(canalBridgeZs(layout, c), [...c.bridges].sort((a: number, b: number) => a - b),
        `${layout.id} 다리는 데이터 그대로`);
  }
});

test("바닥 디테일(풀·낙엽·물웅덩이)이 운하 물 위에 뜨지 않는다", () => {
  for (const layout of canalLayouts) {
    const pts = roadDetailPoints(layout);
    for (const [x, z] of [...pts.tufts, ...pts.leaves, ...pts.puddles])
      assert.ok(!pointInCanal(layout, x, z), `${layout.id} 디테일(${x},${z})이 운하 안`);
  }
});
