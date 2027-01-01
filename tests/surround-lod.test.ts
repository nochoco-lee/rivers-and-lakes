import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SURROUND_CHUNK, SURROUND_PROP_HIDE_DIST, SURROUND_PROP_SHOW_DIST,
  surroundChunkSkipped, surroundPropsVisible, surroundRadius,
} from "../src/game/surround-lod.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const layouts = JSON.parse(read("../data/hub-layouts.json")).layouts;
const geography = JSON.parse(read("../data/geography.json"));
const boundsOf = (id: string) => layouts.find((l: any) => l.id === id).bounds;
const hubWorld = (id: string) => {
  const h = geography.hubs.find((x: any) => x.id === id);
  const scale = geography.worldScaleMetersPerDegree;
  return { x: (h.lon - geography.origin.lon) * scale,
    z: -(h.lat - geography.origin.lat) * scale };
};
// buildHubSurroundings와 같은 선택 규칙으로 서라운드 청크 중심(거점 로컬)을 센다.
function surroundCenters(id: string) {
  const hub = hubWorld(id), b = boundsOf(id), r = surroundRadius(b);
  const pcx = Math.floor(hub.x / SURROUND_CHUNK), pcz = Math.floor(hub.z / SURROUND_CHUNK);
  const out: { x: number; z: number }[] = [];
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const lx = (pcx + dx) * SURROUND_CHUNK + SURROUND_CHUNK / 2 - hub.x;
    const lz = (pcz + dz) * SURROUND_CHUNK + SURROUND_CHUNK / 2 - hub.z;
    if (surroundChunkSkipped(b, lx, lz)) continue;
    out.push({ x: lx, z: lz });
  }
  return out;
}

test("서라운드 소품 티어: 168m 밖 숨김, 152m 안 표시, 히스테리시스", () => {
  assert.equal(surroundPropsVisible(100, true), true);
  assert.equal(surroundPropsVisible(SURROUND_PROP_HIDE_DIST, true), true);
  assert.equal(surroundPropsVisible(SURROUND_PROP_HIDE_DIST + 1, true), false);
  assert.equal(surroundPropsVisible(160, false), false); // 히스테리시스 구간 유지
  assert.equal(surroundPropsVisible(SURROUND_PROP_SHOW_DIST - 1, false), true);
  // 경계에 서면 링 전체(경계+약 76m)가 표시 거리 안에 들어온다
  assert.ok(SURROUND_PROP_HIDE_DIST > 76 + SURROUND_CHUNK);
});

test("전 거점 서라운드 링: 큰 거점일수록 청크가 많고 소품 티어가 필요하다", () => {
  for (const l of layouts) {
    const centers = surroundCenters(l.id);
    assert.ok(centers.length >= 100, `${l.id} 서라운드 청크 ${centers.length}`);
  }
  // 무한 실측 기준값 (2027-01-01 황학루 입구 피드백 진단)
  assert.equal(surroundCenters("wuhan").length, 304);
  assert.equal(surroundRadius(boundsOf("wuhan")), 11);
});

test("황학루 입구 방향별 추정: 밖 방향 소품 콜이 티어로 크게 준다", () => {
  // 입구 로컬 (167.2,-156.8). 청크당 소품 9+관목 5, 그루당 2메시,
  // 지면+풀 인스턴싱 2콜로 추정한다. bounds 안쪽 비율만큼 소품이 빠진다.
  const b = boundsOf("wuhan"), px = 167.2, pz = -156.8;
  const estimate = (dirX: number, dirZ: number, propCap: number) => {
    let calls = 0;
    for (const c of surroundCenters("wuhan")) {
      const vx = c.x - px, vz = c.z - pz, d = Math.hypot(vx, vz);
      if (d > 249) continue; // 기존 LOD 가시 반경
      const cos = (vx * dirX + vz * dirZ) / Math.max(d, 1);
      const ang = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI
        - Math.atan2(25.5, Math.max(d, 1)) * 180 / Math.PI;
      if (ang >= 35) continue; // 시야각 밖은 프러스텀 컬링
      calls += 2; // 지면 + 풀 인스턴싱
      if (d > propCap) continue;
      let outside = 0;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const sx = c.x - 15 + i * 6, sz = c.z - 15 + j * 6;
        if (!(sx > b.minX - 2 && sx < b.maxX + 2 && sz > b.minZ - 2 && sz < b.maxZ + 2))
          outside++;
      }
      calls += 2 * (9 + 5) * (outside / 36);
    }
    return calls;
  };
  const outwardBefore = estimate(1, 0, Infinity); // 동쪽 벽 너머
  const inwardBefore = estimate(-1, 0, Infinity); // 서쪽 건물 쪽
  const outwardAfter = estimate(1, 0, SURROUND_PROP_HIDE_DIST);
  assert.ok(outwardBefore > 500, `밖 방향 기존 추정 ${Math.round(outwardBefore)}콜`);
  assert.ok(inwardBefore < 80, `건물 쪽 기존 추정 ${Math.round(inwardBefore)}콜`);
  assert.ok(outwardAfter < outwardBefore * 0.25,
    `티어 적용 후 ${Math.round(outwardAfter)}콜 (기존 ${Math.round(outwardBefore)})`);
});

test("배선: wilderness가 소품을 표시하고 hub-chunk LOD가 티어를 적용한다", () => {
  const wild = read("../src/game/wilderness.js");
  assert.match(wild, /from "\.\/surround-lod\.js"/);
  assert.match(wild, /o\.userData\.wildProp = true/);
  assert.match(wild, /props: chunk\.propGroups/);
  const hub = read("../src/game/hub-chunk.js");
  assert.match(hub, /surroundPropsVisible\(d, e\.propsVisible/);
  assert.match(hub, /for \(const o of e\.props\) o\.visible = show/);
});
