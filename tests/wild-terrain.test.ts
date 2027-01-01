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
  let n = 0, sum = 0, max = -Infinity, min = Infinity, gsum = 0, gmax = 0;
  for (let dx = -half; dx <= half; dx += step)
    for (let dz = -half; dz <= half; dz += step) {
      const s = terrain.wildTerrainSample(c.x + dx, c.z + dz);
      n++; sum += s.height; max = Math.max(max, s.height); min = Math.min(min, s.height);
      gsum += s.grade; gmax = Math.max(gmax, s.grade);
    }
  return { meanH: sum / n, maxH: max, minH: min, meanG: gsum / n, maxG: gmax };
};
const transect = (hubId: string, dx: number, dz: number, meters = 200, step = 2) => {
  const hub = data.hubWorldPos(hubId), b = data.hubLayoutOf(hubId)!.bounds;
  const tx = dx > 0 ? b.maxX / dx : dx < 0 ? b.minX / dx : Infinity;
  const tz = dz > 0 ? b.maxZ / dz : dz < 0 ? b.minZ / dz : Infinity;
  const dist = Math.min(tx, tz);
  const sx = hub.x + dx * dist, sz = hub.z + dz * dist;
  let prev = terrain.wildTerrainHeight(sx, sz);
  let min = prev, max = prev, maxStep = 0, maxGrade = 0, sumSlope = 0, count = 0;
  for (let s = step; s <= meters; s += step) {
    const h = terrain.wildTerrainHeight(sx + dx * s, sz + dz * s);
    const g = terrain.wildTerrainSample(sx + dx * s, sz + dz * s).grade;
    min = Math.min(min, h); max = Math.max(max, h);
    maxStep = Math.max(maxStep, Math.abs(h - prev));
    maxGrade = Math.max(maxGrade, g);
    sumSlope += Math.abs(h - prev) / step; count++;
    prev = h;
  }
  return { range: max - min, maxStep, maxGrade, avgSlope: sumSlope / count, base: terrain.hubBaseElevation(hubId) };
};

test("야외 지형: 완전 결정적이며 Math.random 을 쓰지 않는다", () => {
  const src = readFileSync(new URL("../src/game/wild-terrain.js", import.meta.url), "utf8");
  assert.equal(/\bMath\.random\b/.test(src), false, "Math.random 금지");
  for (let i = 0; i < 100; i++) {
    const x = (i * 7919) % 52000 - 30000, z = (i * 104729) % 32000 - 19000;
    assert.ok(Object.is(terrain.wildTerrainHeight(x, z), terrain.wildTerrainHeight(x, z)), `높이 비트 동일 ${x},${z}`);
    assert.deepEqual(terrain.wildTerrainSample(x, z), terrain.wildTerrainSample(x, z), `샘플 동일 ${x},${z}`);
  }
});

test("야외 지형: 실지리 수직 축척(1/40)에 따른 지역별 고도 대비", () => {
  const kunlun = areaStats(92.0, 36.5), tianshan = areaStats(86, 43);
  const huashan = areaStats(110.08, 34.48), wudang = areaStats(111.0, 32.4);
  const plain = areaStats(116.5, 36.5), water = areaStats(118.6, 31.0);
  const desert = areaStats(84, 39), snow = areaStats(118, 47);
  assert.ok(kunlun.maxH >= 60 && kunlun.maxH <= 140, `곤륜 최대 ${kunlun.maxH.toFixed(1)}m`);
  assert.ok(tianshan.maxH >= 50, `천산 최대 ${tianshan.maxH.toFixed(1)}m`);
  assert.ok(huashan.maxH >= 30 && huashan.maxH <= 75, `화산 최대 ${huashan.maxH.toFixed(1)}m`);
  assert.ok(wudang.maxH >= 25, `무당 최대 ${wudang.maxH.toFixed(1)}m`);
  assert.ok(plain.maxH <= 10 && plain.meanH < huashan.meanH,
    `평원 ${plain.meanH.toFixed(1)} < 화산 ${huashan.meanH.toFixed(1)}`);
  assert.ok(water.maxH <= 4, `수향 최대 ${water.maxH.toFixed(1)}m`);
  assert.ok(desert.meanH >= 1.5, `사막 ${desert.meanH.toFixed(1)}m`);
  assert.ok(snow.meanH >= 1.5, `설원 ${snow.meanH.toFixed(1)}m`);
  assert.ok(huashan.meanH > plain.meanH + 2, "산지 평균이 평원보다 뚜렷하게 높다");
  for (const [id, lo, hi] of [
    ["kunlun", 60, 140], ["huashan", 30, 75], ["shaolin", 10, 50],
    ["hangzhou", 0.5, 4], ["kaifeng", 0.5, 5], ["chengdu", 0.5, 7],
  ] as const) {
    const base = terrain.hubBaseElevation(id);
    assert.ok(base >= lo && base <= hi, `${id} 거점 기준고도 ${base.toFixed(1)}m`);
  }
});

test("야외 지형: 거점은 자기 기준고도로 평탄, 관도·강·나루터·다리·객잔은 지형을 따른다", () => {
  for (const hub of data.GEOGRAPHY.hubs) {
    const w = data.hubWorldPos(hub.id), base = terrain.hubBaseElevation(hub.id);
    assert.ok(Math.abs(terrain.wildTerrainHeight(w.x, w.z) - base) < 1e-3, `거점 ${hub.id}`);
    const b = data.hubLayoutOf(hub.id)?.bounds;
    if (b) {
      // 거점 평탄면보다 하천 둑이 5m 이상 낮은 곳(아미산 71m vs 장강 48m)은 하천이 패드를 뚫고
      // 제 수면 높이를 지킨다(2027-01-01 다리·나루터 높이 수정). 경계 모서리가 실제로 그 하천
      // 물길 위라면(아미산) 모서리도 하천이 이긴다. 그 밖의 거점은 경계까지 평탄면 그대로다.
      const cx = w.x + b.maxX, cz = w.z + b.maxZ;
      const cw = terrain.riverElevationAt(cx, cz);
      const riverOverPad = !!cw && base - (cw.elev + 0.5) > 5 && cw.dist <= cw.widthMeters / 2 + 40;
      const corner = terrain.wildTerrainHeight(cx, cz);
      if (riverOverPad)
        assert.ok(corner < base - 1, `${hub.id} 경계 모서리 하천이 패드를 뚫음 ${corner.toFixed(1)} < ${base.toFixed(1)}`);
      else assert.ok(Math.abs(corner - base) < 1e-3, `거점 경계 ${hub.id}`);
    }
    const edge = terrain.corridorBaseHeight(w.x + (b ? b.maxX + 60 : 60), w.z);
    assert.ok(Math.abs(edge - base) < 35, `${hub.id} 주변 지형과 기준고도 차이 ${Math.abs(edge - base).toFixed(1)}m`);
  }
  for (const route of data.WORLD_ROUTES) {
    const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const h = terrain.wildTerrainHeight(mx, mz);
    assert.ok(Number.isFinite(h), `관도 ${route.from}-${route.to}`);
    const nearHub = data.GEOGRAPHY.hubs.some((hub) => {
      const w = data.hubWorldPos(hub.id);
      return Math.hypot(w.x - mx, w.z - mz) < 850;
    });
    if (!nearHub)
      assert.ok(Math.abs(h - terrain.corridorBaseHeight(mx, mz)) < 4,
        `관도 ${route.from}-${route.to} 지형 추종`);
  }
  for (const seg of data.riverSegments()) {
    const mx = (seg.ax + seg.bx) / 2, mz = (seg.az + seg.bz) / 2;
    const nearHub = data.GEOGRAPHY.hubs.some((hub) => {
      const w = data.hubWorldPos(hub.id);
      return Math.hypot(w.x - mx, w.z - mz) < 850;
    });
    if (!nearHub)
      assert.ok(Math.abs(terrain.wildTerrainHeight(mx, mz) - (terrain.corridorBaseHeight(mx, mz) - 0.35)) < 2.5,
        `강 ${seg.riverId}`);
  }
  for (const p of data.GEOGRAPHY.ports) {
    const w = data.portWorldPos(p);
    assert.ok(Number.isFinite(terrain.wildTerrainHeight(w.x, w.z)), `나루터 ${p.id}`);
  }
  for (const bp of data.bridgePoints())
    assert.ok(Number.isFinite(terrain.wildTerrainHeight(bp.x, bp.z)), "다리");
  let sites = 0;
  const c = data.hubWorldPos("inn_village");
  for (let dx = -720; dx <= 720; dx += 36)
    for (let dz = -720; dz <= 720; dz += 36) {
      const site = terrain.siteAtWorldChunk(Math.floor((c.x + dx) / 36), Math.floor((c.z + dz) / 36));
      if (!site) continue;
      sites++;
      assert.ok(Math.abs(terrain.wildTerrainHeight(site.x, site.z) - site.base) < 3.5,
        `객잔/사찰 ${site.kind} (거점·관도 인접 시 그 기준고도 우선)`);
    }
  assert.ok(sites > 0, "객잔/사찰 표본 존재");
});

test("야외 지형: 전 지역 연속성·보행 가능 경사·NaN 없음", () => {
  let maxG = 0, count = 0;
  for (let x = -30000; x <= 18000; x += 720)
    for (let z = -19000; z <= 13000; z += 720) {
      const s = terrain.wildTerrainSample(x, z);
      assert.ok(Number.isFinite(s.height) && Number.isFinite(s.grade), `NaN/Inf ${x},${z}`);
      maxG = Math.max(maxG, s.grade); count++;
    }
  assert.ok(count > 2500, `샘플 수 ${count}`);
  let maxRoad = 0;
  for (const route of data.WORLD_ROUTES) {
    const a = data.hubWorldPos(route.from), b = data.hubWorldPos(route.to);
    if (!a || !b) continue;
    for (let i = 1; i <= 50; i++) {
      const x = a.x + (b.x - a.x) * i / 50, z = a.z + (b.z - a.z) * i / 50;
      maxRoad = Math.max(maxRoad, terrain.wildTerrainSample(x, z).grade);
    }
  }
  assert.ok(maxRoad < 0.7, `관도 최대 경사 ${maxRoad.toFixed(3)} < 0.7 (미끄러짐 없음)`);
  const plainEdge = geoPoint(110.5, 34.4), mountainEdge = geoPoint(106.5, 33.7);
  let prev = terrain.wildTerrainHeight(plainEdge.x, plainEdge.z);
  const stepLen = Math.hypot(mountainEdge.x - plainEdge.x, mountainEdge.z - plainEdge.z) / 100;
  for (let i = 1; i <= 100; i++) {
    const h = terrain.wildTerrainHeight(plainEdge.x + (mountainEdge.x - plainEdge.x) * i / 100,
      plainEdge.z + (mountainEdge.z - plainEdge.z) * i / 100);
    assert.ok(Math.abs(h - prev) / stepLen < 0.7, `바이오메 경계 급경사 ${(Math.abs(h - prev) / stepLen).toFixed(3)}`);
    prev = h;
  }
  assert.ok(maxG < 3.5, `전 지형 급벽 제한 ${maxG.toFixed(2)}`);
});

test("야외 지형: 호수는 결정적이고 지역 수면 아래 분지이며 길·거점을 침범하지 않는다", () => {
  const lakes = terrain.lakesInRect(-1500, 1500, -1100, 1100);
  assert.ok(lakes.length > 0, "호수 존재");
  for (const lake of lakes.slice(0, 30)) {
    assert.ok(lake.waterY > terrain.WILD_LAKE_WATER_Y);
    const centerH = terrain.wildTerrainHeight(lake.x, lake.z);
    assert.ok(centerH < lake.waterY - lake.depth * 0.9, `분지 ${lake.id}`);
    const edgeH = terrain.wildTerrainHeight(lake.x + lake.r, lake.z);
    assert.ok(Math.abs(edgeH - lake.waterY) < 0.05, `수면 경계 ${lake.id} ${edgeH}`);
    assert.equal(terrain.lakeWaterAtWorld(lake.x, lake.z), lake.waterY);
    assert.equal(terrain.lakeWaterAtWorld(lake.x + lake.r * 1.2, lake.z), null);
    const bankH = terrain.wildTerrainHeight(lake.x + lake.r * 2.0, lake.z);
    assert.ok(bankH > lake.waterY + 0.02, `호수 둑이 수면보다 높음 ${lake.id}`);
  }
});

test("야외 지형: 거점 출구 200m 트랜색트(곤륜·화산·소림·항주·진령 도로)", () => {
  const kunlun = transect("kunlun", 0, 1, 200);
  const huashan = transect("huashan", 0, -1, 200);
  const shaolin = transect("shaolin", 0, 1, 200);
  const hangzhou = transect("hangzhou", 1, 0, 200);
  assert.ok(kunlun.base >= 60 && huashan.base >= 30 && shaolin.base >= 10 && hangzhou.base <= 4,
    `거점 기준고도 곤륜 ${kunlun.base.toFixed(1)} 화산 ${huashan.base.toFixed(1)} 소림 ${shaolin.base.toFixed(1)} 항주 ${hangzhou.base.toFixed(1)}`);
  assert.ok(kunlun.range >= 12 && kunlun.maxGrade < 0.7, `곤륜 출구 변화 ${kunlun.range.toFixed(1)}m 경사 ${kunlun.maxGrade.toFixed(2)}`);
  assert.ok(huashan.range >= 10 && huashan.maxGrade < 0.7, `화산 출구 변화 ${huashan.range.toFixed(1)}m 경사 ${huashan.maxGrade.toFixed(2)}`);
  assert.ok(shaolin.range >= 8 && shaolin.maxGrade < 0.7, `소림 출구 변화 ${shaolin.range.toFixed(1)}m 경사 ${shaolin.maxGrade.toFixed(2)}`);
  assert.ok(hangzhou.range >= 0.5 && hangzhou.maxGrade < 0.3, `항주 출구 변화 ${hangzhou.range.toFixed(2)}m`);
  for (const [name, r] of [["kunlun", kunlun], ["huashan", huashan], ["shaolin", shaolin], ["hangzhou", hangzhou]] as const)
    assert.ok(r.maxStep < 1.5, `${name} 경계 급단차 ${r.maxStep.toFixed(2)}m`);
  const xian = data.hubWorldPos("xian"), huashanW = data.hubWorldPos("huashan");
  const qStep = Math.hypot(huashanW.x - xian.x, huashanW.z - xian.z) / 100;
  let prev = terrain.wildTerrainHeight(xian.x, xian.z), maxRoadGrade = 0;
  for (let i = 1; i <= 100; i++) {
    const h = terrain.wildTerrainHeight(xian.x + (huashanW.x - xian.x) * i / 100,
      xian.z + (huashanW.z - xian.z) * i / 100);
    maxRoadGrade = Math.max(maxRoadGrade, Math.abs(h - prev) / qStep);
    prev = h;
  }
  assert.ok(maxRoadGrade < 0.35, `진령 도로 최대 경사 ${maxRoadGrade.toFixed(3)}`);
});

test("야외 지형: 대량 샘플 성능이 예산 안에 있다", () => {
  const pts = Array.from({ length: 20000 }, (_, i) =>
    [((i * 7919) % 3000) - 1500, ((i * 104729) % 2200) - 1100]);
  for (const [x, z] of pts.slice(0, 2000)) terrain.wildTerrainHeight(x, z);
  const t0 = performance.now();
  for (const [x, z] of pts) terrain.wildTerrainHeight(x, z);
  const ms = performance.now() - t0;
  assert.ok(ms < 4000, `20k 높이 샘플 ${ms.toFixed(0)}ms`);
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
