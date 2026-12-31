import { test } from "node:test";
import assert from "node:assert/strict";
import {
  groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, spawnSurfaceHeightFrom, waterAtFrom,
} from "../src/game/collision-core.js";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js");
const data = await import("../src/game/data.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

test("야외 지형: 거점·관도·강은 평평하고 그 밖은 완만한 언덕이다", () => {
  for (const hub of data.GEOGRAPHY.hubs) {
    const w = data.hubWorldPos(hub.id);
    assert.ok(Math.abs(terrain.wildTerrainHeight(w.x, w.z)) < 1e-9, `거점 ${hub.id}`);
  }
  for (const route of data.WORLD_ROUTES) {
    const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    assert.ok(Math.abs(terrain.wildTerrainHeight(mx, mz)) < 1e-6,
      `관도 ${route.from}-${route.to}`);
  }
  for (const seg of data.riverSegments()) {
    const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
    assert.ok(Math.abs(terrain.wildTerrainHeight(mx, mz)) < 1e-6,
      `강 ${seg.riverId}`);
  }
  let min = Infinity, max = -Infinity;
  for (let x = -1600; x <= 1600; x += 37) for (let z = -1100; z <= 1100; z += 41) {
    const h = terrain.wildTerrainHeight(x, z);
    assert.ok(Number.isFinite(h));
    min = Math.min(min, h); max = Math.max(max, h);
  }
  assert.ok(max > 0.35, `언덕 높이 max=${max}`);
  assert.ok(min > -1.4, `언덕 높이 min=${min}`);
  assert.equal(terrain.wildTerrainHeight(123.4, -567.8), terrain.wildTerrainHeight(123.4, -567.8));
});

test("야외 지형: 호수는 결정적이고 물가보다 낮은 분지며 길·거점을 침범하지 않는다", () => {
  const lakes = terrain.lakesInRect(-1500, 1500, -1100, 1100);
  assert.ok(lakes.length > 0, "호수 존재");
  for (const lake of lakes.slice(0, 40)) {
    assert.equal(lake.waterY, terrain.WILD_LAKE_WATER_Y);
    const centerH = terrain.wildTerrainHeight(lake.x, lake.z);
    assert.ok(centerH < lake.waterY - lake.depth * 0.95, `분지 ${lake.id}`);
    const edgeH = terrain.wildTerrainHeight(lake.x + lake.r, lake.z);
    assert.ok(Math.abs(edgeH - lake.waterY) < 0.03, `수면 경계 ${lake.id} ${edgeH}`);
    assert.equal(terrain.lakeWaterAtWorld(lake.x, lake.z), lake.waterY);
    assert.equal(terrain.lakeWaterAtWorld(lake.x + lake.r * 1.2, lake.z), null);
    for (const route of data.WORLD_ROUTES) {
      const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
      if (!a || !b) continue;
      assert.ok(data.distToSeg(lake.x, lake.z, a.x, a.z, b.x, b.z) > lake.r,
        `호수-관도 ${lake.id} ${route.from}-${route.to}`);
    }
    for (const seg of data.riverSegments()) {
      assert.ok(data.distToSeg(lake.x, lake.z, seg.ax, seg.az, seg.bx, seg.bz) >
        seg.widthMeters / 2 + lake.r, `호수-강 ${lake.id} ${seg.riverId}`);
    }
  }
});

test("야외 지형: 기울기 샘플이 높이 변화와 일치한다", () => {
  let found = null;
  for (let x = -1400; x < 1400 && !found; x += 53)
    for (let z = -900; z < 900; z += 59) {
      const s = terrain.wildTerrainSample(x, z);
      if (s.height > 0.35 && s.grade > 0.002) { found = s; break; }
    }
  assert.ok(found, "기울기 있는 지점");
  assert.ok(Number.isFinite(found.gx) && Number.isFinite(found.gz));
  const lake = terrain.lakesInRect(-1500, 1500, -1100, 1100)[0];
  const atEdge = terrain.wildTerrainSample(lake.x + lake.r, lake.z);
  assert.ok(atEdge.grade > 0, "호수 물가 경사");
});

test("충돌 코어: 선택적 지형 기준 높이와 원형 물 구역", () => {
  const base = terrain.wildTerrainSample(0, 0);
  const height = 0.6;
  const info = { height, gx: 0.12, gz: -0.05, grade: Math.hypot(0.12, 0.05) };
  assert.equal(groundHeightFrom([], [], 0, 0, 99), 0);
  assert.equal(groundHeightFrom([], [], 0, 0, 99, height), height);
  assert.equal(groundHeightFrom([], [], 0, 0, 99, -0.4), -0.4);
  assert.equal(surfaceHeightAtFrom([], [], [], 0, 0), 0);
  assert.equal(surfaceHeightAtFrom([], [], [], 0, 0, -0.4), -0.4);
  assert.equal(spawnSurfaceHeightFrom([], [], [], 0, 0), 0);
  assert.equal(spawnSurfaceHeightFrom([], [], [], 0, 0, -0.4), -0.4);
  const t = terrainAtFrom([], [], [], [], 0, 0, 99, info);
  assert.equal(t.height, height);
  assert.equal(t.gx, 0.12);
  assert.equal(t.gz, -0.05);
  assert.equal(t.kind, "slope");
  assert.equal(terrainAtFrom([], [], [], [], 0, 0, 99, height).height, height);
  const zone = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, surfaceY: 0.08,
    circle: { cx: 0, cz: 0, r: 5 } };
  assert.equal(waterAtFrom([zone], 3, 3), zone);
  assert.equal(waterAtFrom([zone], 5.1, 0), null);
  assert.ok(Number.isFinite(base.height));
});
