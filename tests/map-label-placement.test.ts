// 강호지도 라벨 배치·노드 탭 회귀 (2027-01-02)
// 라벨이 노드에서 멀리 떨어져 다른 거점처럼 읽히던 문제와,
// 노드 클릭이 지도 드래그 캡처에 가로채여 잘 안 눌리던 문제 방지.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAP_LABEL_MAX_EDGE_DIST, MAP_NODE_TOUCH_RADIUS,
  mapLabelCandidateOffsets, mapLabelEdgeDistance, mapNearestNodeHit,
} from "../src/game/map-label-core.js";

const worldmap = JSON.parse(
  readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));

test("지도 라벨: 전 거점 후보가 노드 허용 거리 안에 있다", () => {
  assert.ok(worldmap.locations.length >= 29);
  for (const loc of worldmap.locations) {
    const lw = loc.name.length * 14 + 18; // map.js 라벨 폭 추정과 동일
    const offsets = mapLabelCandidateOffsets(lw);
    assert.ok(offsets.length >= 8, `${loc.name} 후보 ${offsets.length}개`);
    assert.deepEqual(offsets[0], [0, 0], `${loc.name} 기본 자리는 노드 아래`);
    for (const o of offsets)
      assert.ok(mapLabelEdgeDistance(o, lw) <= MAP_LABEL_MAX_EDGE_DIST,
        `${loc.name} 오프셋 ${o} 가장자리 거리 ${mapLabelEdgeDistance(o, lw)}`);
  }
});

test("지도 탭: 터치 영역이 겹치면 가장 가까운 노드를 고른다", () => {
  const nodes = [
    { id: "nanjing", px: 100, py: 100, labelBox: { x1: 78, y1: 112, x2: 122, y2: 136 } },
    { id: "yangzhou", px: 130, py: 92, labelBox: null },
  ];
  // 두 노드 터치 반경이 겹치는 지점: 남경 중심에 더 가까우면 남경
  assert.equal(mapNearestNodeHit(nodes, 108, 100)?.id, "nanjing");
  assert.equal(mapNearestNodeHit(nodes, 124, 94)?.id, "yangzhou");
  // 라벨을 눌러도 그 노드 선택
  assert.equal(mapNearestNodeHit(nodes, 100, 130)?.id, "nanjing");
  // 먼 곳은 선택 없음
  assert.equal(mapNearestNodeHit(nodes, 100 + MAP_NODE_TOUCH_RADIUS + 30, 220), null);
});

test("지도 UI: 노드 터치 44px·라벨 클릭 가능·탭 판정 배선", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const mapjs = readFileSync(new URL("../src/game/map.js", import.meta.url), "utf8");
  const mainjs = readFileSync(new URL("../src/game/main.js", import.meta.url), "utf8");
  assert.match(html, /\.mapNode \{[^}]*width:44px; height:44px/);
  assert.doesNotMatch(html, /\.mapLabel \{[^}]*pointer-events:none/);
  assert.match(mapjs, /mapLabelCandidateOffsets\(lw\)/);
  assert.match(mapjs, /export function selectMapNodeAt/);
  assert.match(mainjs, /selectMapNodeAt\(e\.clientX - r\.left/);
});
