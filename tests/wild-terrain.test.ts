import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const geoPoint = (lon: number, lat: number) => data.worldFromLonLat(lon, lat);
const areaStats = (lon: number, lat: number, half = 260, step = 40) => {
  const c = geoPoint(lon, lat);
  let n = 0, sum = 0, max = -Infinity, gsum = 0, gmax = 0;
  for (let dx = -half; dx <= half; dx += step)
    for (let dz = -half; dz <= half; dz += step) {
      const s = terrain.wildTerrainSample(c.x + dx, c.z + dz);
      n++; sum += s.height; max = Math.max(max, s.height);
      gsum += s.grade; gmax = Math.max(gmax, s.grade);
    }
  return { meanH: sum / n, maxH: max, meanG: gsum / n, maxG: gmax };
};

test("야외 지형: 완전 결정적이며 Math.random 을 쓰지 않는다", () => {
  const src = readFileSync(new URL("../src/game/wild-terrain.js", import.meta.url), "utf8");
  assert.equal(/\bMath\.random\b/.test(src), false, "Math.random 금지");
  for (let i = 0; i < 120; i++) {
    const x = (i * 7919) % 52000 - 30000, z = (i * 104729) % 32000 - 19000;
    const h = terrain.wildTerrainHeight(x, z);
    assert.ok(Object.is(h, terrain.wildTerrainHeight(x, z)), `높이 비트 동일 ${x},${z}`);
    const a = terrain.wildTerrainSample(x, z), b = terrain.wildTerrainSample(x, z);
    assert.deepEqual(a, b, `샘플 동일 ${x},${z}`);
  }
});

test("야외 지형: 실지리 고도·바이오메 대비(산맥 > 평원 > 수향)", () => {
  const mountain = [
    areaStats(110.08, 34.48), areaStats(92.0, 36.5), areaStats(107.0, 33.7),
  ];
  const plain = [
    areaStats(108.6, 34.5), areaStats(116.0, 36.0), areaStats(105.5, 30.3),
  ];
  const water = areaStats(118.6, 31.0);
  const avg = (arr: ReturnType<typeof areaStats>[], k: "meanH" | "maxH") =>
    arr.reduce((s, a) => s + a[k], 0) / arr.length;
  const mMean = avg(mountain, "meanH"), pMean = avg(plain, "meanH");
  const mMax = Math.max(...mountain.map((a) => a.maxH));
  const pMax = Math.max(...plain.map((a) => a.maxH));
  assert.ok(mMean > pMean + 0.8, `산맥 평균 ${mMean.toFixed(2)} > 평원 ${pMean.toFixed(2)}`);
  assert.ok(mMax > pMax + 2, `산맥 최대 ${mMax.toFixed(2)} > 평원 ${pMax.toFixed(2)}`);
  assert.ok(pMax > water.maxH + 0.3, `평원 최대 ${pMax.toFixed(2)} > 수향 ${water.maxH.toFixed(2)}`);
  assert.ok(mMax >= 6 && mMax <= 14, `산맥 최대 높이 ${mMax.toFixed(2)}`);
  assert.ok(water.maxH <= 1.6 && water.meanH <= 1.0, `수향 완만성 ${water.maxH.toFixed(2)}`);
  const desert = areaStats(84, 39), snow = areaStats(118, 47), jungle = areaStats(100.5, 22.7);
  assert.ok(desert.meanH >= 1.2 && desert.meanH <= 6, `사막 모래언덕 ${desert.meanH.toFixed(2)}`);
  assert.ok(snow.meanH >= 1.2 && snow.meanH <= 7, `설원 빙판·눈더미 ${snow.meanH.toFixed(2)}`);
  assert.ok(jungle.meanH >= 1.0 && jungle.meanH <= 5, `밀림 혹·움푹 ${jungle.meanH.toFixed(2)}`);
  for (const a of [...mountain, ...plain, water, desert, snow, jungle])
    assert.ok(a.maxG < 0.7, `기울기 ${a.maxG}`);
});

test("야외 지형: 전 세계 경계 연속성·보행성(급벽 없음)·NaN 없음", () => {
  let maxGrade = 0;
  let count = 0;
  for (let x = -30000; x <= 18000; x += 720)
    for (let z = -19000; z <= 13000; z += 720) {
      const s = terrain.wildTerrainSample(x, z);
      assert.ok(Number.isFinite(s.height) && Number.isFinite(s.grade) &&
        Number.isFinite(s.gx) && Number.isFinite(s.gz), `NaN/Inf ${x},${z}`);
      maxGrade = Math.max(maxGrade, s.grade);
      count++;
    }
  assert.ok(count > 2500, `샘플 수 ${count}`);
  assert.ok(maxGrade < 0.7, `보행성 상한 초과 maxGrade=${maxGrade.toFixed(3)}`);
  const plainEdge = geoPoint(110.5, 34.4), mountainEdge = geoPoint(106.5, 33.7);
  for (const [a, b] of [[plainEdge, mountainEdge], [geoPoint(116.5, 33.4), geoPoint(117.5, 32.8)]]) {
    let prev = terrain.wildTerrainHeight(a.x, a.z);
    const segLen = Math.hypot(b.x - a.x, b.z - a.z) / 100;
    for (let i = 1; i <= 100; i++) {
      const x = a.x + (b.x - a.x) * i / 100, z = a.z + (b.z - a.z) * i / 100;
      const h = terrain.wildTerrainHeight(x, z);
      assert.ok(Math.abs(h - prev) / segLen < 0.7,
        `바이오메 경계 급경사 ${(Math.abs(h - prev) / segLen).toFixed(3)}`);
      prev = h;
    }
  }
});

test("야외 지형: 거점·관도·강·나루터·다리·객잔/사찰 부지는 완전 평지", () => {
  for (const hub of data.GEOGRAPHY.hubs) {
    const w = data.hubWorldPos(hub.id);
    assert.ok(Math.abs(terrain.wildTerrainHeight(w.x, w.z)) < 1e-6, `거점 ${hub.id}`);
    const b = data.hubLayoutOf(hub.id)?.bounds;
    if (b) assert.ok(Math.abs(terrain.wildTerrainHeight(w.x + b.maxX, w.z + b.maxZ)) < 1e-6,
      `거점 경계 ${hub.id}`);
  }
  for (const route of data.WORLD_ROUTES) {
    const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
    if (!a || !b) continue;
    for (const t of [0.25, 0.5, 0.75])
      assert.ok(Math.abs(terrain.wildTerrainHeight(a.x + (b.x - a.x) * t,
        a.z + (b.z - a.z) * t)) < 1e-6, `관도 ${route.from}-${route.to}`);
  }
  for (const seg of data.riverSegments()) {
    assert.ok(Math.abs(terrain.wildTerrainHeight((seg.ax + seg.bx) / 2,
      (seg.az + seg.bz) / 2)) < 1e-6, `강 ${seg.riverId}`);
  }
  for (const p of data.GEOGRAPHY.ports) {
    const w = data.portWorldPos(p);
    assert.ok(Math.abs(terrain.wildTerrainHeight(w.x, w.z)) < 1e-6, `나루터 ${p.id}`);
  }
  for (const bp of data.bridgePoints())
    assert.ok(Math.abs(terrain.wildTerrainHeight(bp.x, bp.z)) < 1e-6, "다리");
  let sites = 0;
  const c = data.hubWorldPos("inn_village");
  for (let dx = -720; dx <= 720; dx += 36)
    for (let dz = -720; dz <= 720; dz += 36) {
      const site = terrain.siteAtWorldChunk(Math.floor((c.x + dx) / 36), Math.floor((c.z + dz) / 36));
      if (!site) continue;
      sites++;
      assert.ok(Math.abs(terrain.wildTerrainHeight(site.x, site.z)) < 1e-6, `객잔/사찰 ${site.kind}`);
    }
  assert.ok(sites > 0, "객잔/사찰 표본 존재");
});

test("야외 지형: 호수는 결정적이고 물가보다 낮은 분지이며 길·거점을 침범하지 않는다", () => {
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
    const bankH = terrain.wildTerrainHeight(lake.x + lake.r * 1.35, lake.z);
    assert.ok(bankH > lake.waterY + 0.01, `호수 둑이 수면보다 높음 ${lake.id} ${bankH}`);
    for (let a = 0; a < 12; a++) {
      const ang = a / 12 * Math.PI * 2;
      for (const rr of [1.35, 2.0, 2.6, 3.2]) {
        const s = terrain.wildTerrainSample(lake.x + Math.cos(ang) * lake.r * rr,
          lake.z + Math.sin(ang) * lake.r * rr);
        assert.ok(s.grade < 0.7, `호수 둑 경사 ${lake.id} ${s.grade}`);
      }
    }
    for (const route of data.WORLD_ROUTES) {
      const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
      if (!a || !b) continue;
      assert.ok(data.distToSeg(lake.x, lake.z, a.x, a.z, b.x, b.z) > lake.r,
        `호수-관도 ${lake.id} ${route.from}-${route.to}`);
    }
    for (const seg of data.riverSegments())
      assert.ok(data.distToSeg(lake.x, lake.z, seg.ax, seg.az, seg.bx, seg.bz) >
        seg.widthMeters / 2 + lake.r, `호수-강 ${lake.id} ${seg.riverId}`);
  }
});

test("야외 지형: 소림 남문 출구 100m 안에 분명한 평원 언덕이 나타난다", () => {
  const hub = data.hubWorldPos("shaolin"), b = data.hubLayoutOf("shaolin").bounds;
  const startZ = hub.z + b.maxZ + 4;
  assert.equal(terrain.wildTerrainHeight(hub.x, hub.z + b.maxZ), 0, "거점 경계 평지");
  let min = Infinity, max = -Infinity, sumSlope = 0, count = 0, first1 = null;
  let prev = terrain.wildTerrainHeight(hub.x, startZ);
  for (let dz = 2; dz <= 100; dz += 2) {
    const z = startZ + dz, h = terrain.wildTerrainHeight(hub.x, z);
    const s = terrain.wildTerrainSample(hub.x, z);
    min = Math.min(min, h); max = Math.max(max, h);
    sumSlope += Math.abs(h - prev) / 2; count++;
    assert.ok(s.grade < 0.7, `소림 출구 경사 ${dz}m grade=${s.grade}`);
    if (first1 === null && h >= 1) first1 = dz;
    prev = h;
  }
  assert.ok(first1 !== null && first1 <= 60, `출구에서 1m 언덕까지 거리=${first1}m`);
  assert.ok(max - min >= 1.5, `100m 높이 변화=${(max - min).toFixed(2)}m`);
  assert.ok(sumSlope / count >= 0.025, `100m 평균 경사=${(sumSlope / count).toFixed(3)}`);
});

test("야외 지형: 대량 샘플 성능이 예산 안에 있다", () => {
  const pts = Array.from({ length: 20000 }, (_, i) =>
    [((i * 7919) % 3000) - 1500, ((i * 104729) % 2200) - 1100]);
  for (const [x, z] of pts.slice(0, 2000)) terrain.wildTerrainHeight(x, z);
  const t0 = performance.now();
  for (const [x, z] of pts) terrain.wildTerrainHeight(x, z);
  const ms = performance.now() - t0;
  assert.ok(ms < 3000, `20k 높이 샘플 ${ms.toFixed(0)}ms`);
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
