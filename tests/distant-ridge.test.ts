import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DISTANT_RIDGE_RINGS, DISTANT_RIDGE_SEGS, DISTANT_RIDGE_SINK, distantRidgePlan,
} from "../src/game/distant-ridge-plan.js";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js");
const data = await import("../src/game/data.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const CHUNK = 36, CHUNK_RADIUS = 2;
const planAt = (px: number, pz: number) => {
  const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
  const chunkRect = {
    minX: (pcx - CHUNK_RADIUS) * CHUNK, maxX: (pcx + CHUNK_RADIUS + 1) * CHUNK,
    minZ: (pcz - CHUNK_RADIUS) * CHUNK, maxZ: (pcz + CHUNK_RADIUS + 1) * CHUNK,
  };
  return { plan: distantRidgePlan(px, pz, chunkRect, terrain.wildTerrainHeight), chunkRect };
};

test("원거리 링: 원형 링은 청크 범위 밖 160m부터, 앞치마는 경계 위에만", () => {
  assert.ok(DISTANT_RIDGE_RINGS[0] >= 160, `첫 링 ${DISTANT_RIDGE_RINGS[0]}m`);
  // 청크 집합 최대 대각 거리(플레이어가 청크 모서리일 때)보다 멀어야 한다
  const maxChunkDiag = Math.hypot((CHUNK_RADIUS + 1) * CHUNK, (CHUNK_RADIUS + 1) * CHUNK);
  assert.ok(DISTANT_RIDGE_RINGS[0] > maxChunkDiag,
    `첫 링 ${DISTANT_RIDGE_RINGS[0]} > 청크 대각 ${maxChunkDiag.toFixed(1)}`);
  const hub = data.hubWorldPos("kunlun");
  // 플레이어가 청크 모서리/중앙 어디에 있어도 앞치마 정점은 경계 위/밖이다
  for (const [px, pz] of [[hub.x, hub.z], [hub.x + 17.9, hub.z + 17.9], [hub.x - 17.9, hub.z + 3]]) {
    const { plan, chunkRect } = planAt(px, pz);
    for (const v of plan.vertices) {
      const inside = v.x > chunkRect.minX + 1e-6 && v.x < chunkRect.maxX - 1e-6 &&
        v.z > chunkRect.minZ + 1e-6 && v.z < chunkRect.maxZ - 1e-6;
      assert.equal(inside, false, `정점이 청크 안쪽 ${v.x},${v.z} ring=${v.ring}`);
      if (v.ring >= 0)
        assert.ok(Math.hypot(v.x - px, v.z - pz) >= 160 - 1e-6, "원형 링 160m 이상");
    }
    assert.equal(plan.vertices.length, (DISTANT_RIDGE_RINGS.length + 1) * DISTANT_RIDGE_SEGS);
    assert.equal(plan.indices.length, DISTANT_RIDGE_RINGS.length * DISTANT_RIDGE_SEGS * 6);
  }
});

test("원거리 링: 높이는 실제 지형보다 높지 않다 (산악 거점 전수 표본)", () => {
  for (const id of ["kunlun", "shaolin", "emei", "diancang", "huashan", "wudang", "hangzhou"]) {
    const hub = data.hubWorldPos(id);
    const { plan } = planAt(hub.x + 230, hub.z); // 거점 경계 밖 야외 지점
    for (const v of plan.vertices) {
      const actual = terrain.wildTerrainHeight(v.x, v.z);
      assert.ok(v.y <= actual + 1e-9,
        `${id} 링 정점이 실제 지형 위로 뜸: ${v.y.toFixed(2)} > ${actual.toFixed(2)}`);
      assert.ok(Math.abs(v.y - (actual - DISTANT_RIDGE_SINK)) < 1e-9,
        `${id} 링 높이는 실제 지형 -${DISTANT_RIDGE_SINK}m`);
    }
  }
});

test("원거리 링: 법선을 계산하고 원본 높이를 쓰지 않는다", () => {
  const src = readFileSync(new URL("../src/game/wilderness.js", import.meta.url), "utf8");
  const ridge = src.slice(src.indexOf("function updateDistantRidge"),
    src.indexOf("export function updateWildChunks"));
  assert.match(ridge, /geo\.computeVertexNormals\(\)/);
  assert.match(ridge, /distantRidgePlan\(w\.worldX, w\.worldZ, chunkRect, wildTerrainHeight\)/);
  assert.doesNotMatch(src, /terrainBaseHeight/); // 시각 전용 지형에 원본 높이 금지
});
