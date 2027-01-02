// tests/guando-clear-water.test.ts — 관도가 건물·물에 막히지 않는지 전수 검사
// (2027-01-01 사용자 보고: "관도가 건물에 막혀있는경우가 있어 건물은 관도를
//  막지 않게하고, 또 관도가 물에 막혀있고 그 옆에 다리가 있는 경우가 있던데
//  관도가 다리랑 이어져야지 물에 막히면 이상할것같아")
//
// 전 거점(29곳)·전 관도 구간(52노선)을 표본 검사한다:
//  ① 길가 객잔·폐사찰 발자국이 관도 가장자리를 침범하지 않는다(길옆으로
//     밀어 앉히거나 세우지 않는다).
//  ② 거점 경계 바로 밖(40m 이내) 관도를 거점 건물이 막지 않는다.
//  ③ 거점 도착 영역(경계+12m) 밖 관도는 물(강·호수)에 닿지 않거나,
//     닿는 구간은 다리 상판이 덮는다 — 관도가 물에서 끊기지 않는다.
//  ④ 모든 다리(기존 20 + 추가 3)는 관도 중심선 위에 정확히 놓이고
//     상판 기울기·경사로가 걷기 가능한 범위다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const data = await import("../src/game/data.js") as any;
const ir = await import("../src/game/imperial-road.js") as any;
const terrain = await import("../src/game/wild-terrain.js") as any;
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("길가 건물: 전 노선 근처 객잔·폐사찰 발자국이 관도를 침범하지 않는다", () => {
  // 노선 중심선에서 72m 이내 청크를 모두 모아 부지를 검사한다.
  const chunkSet = new Set<string>();
  for (const g of ir.imperialRoadGeometries()) {
    for (let i = 0; i < g.points.length; i += 4) {
      const p = g.points[i];
      const cx = Math.floor(p.x / 36), cz = Math.floor(p.z / 36);
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++) chunkSet.add(`${cx + dx},${cz + dz}`);
    }
  }
  let sites = 0;
  const hits: string[] = [];
  for (const key of chunkSet) {
    const [cx, cz] = key.split(",").map(Number);
    const s = terrain.siteAtWorldChunk(cx, cz);
    if (!s) continue;
    sites++;
    const road = ir.nearestImperialRoad(s.x, s.z, 80);
    if (!road) continue;
    // 발자국 사각형에서 중심선 표본까지의 최소 거리
    const g = ir.imperialRoadGeometry(road.from, road.to);
    const sArc = ir.imperialRoadArcLength(g, road.t);
    let best = Infinity, halfW = 0;
    for (let ds = -40; ds <= 40; ds += 4) {
      const p = ir.imperialRoadPointAt(g,
        ir.imperialRoadTAtArc(g, Math.max(0, Math.min(g.totalArc, sArc + ds))));
      const d = Math.hypot(
        Math.max(s.x - s.hw - p.x, 0, p.x - (s.x + s.hw)),
        Math.max(s.z - s.hd - p.z, 0, p.z - (s.z + s.hd)));
      if (d < best) { best = d; halfW = p.halfWidth; }
    }
    if (best < halfW + 0.5)
      hits.push(`${s.kind}@${Math.round(s.x)},${Math.round(s.z)} ${road.routeKey} ` +
        `발자국-중심선 ${best.toFixed(2)}m < 반폭 ${halfW.toFixed(2)}m`);
  }
  assert.ok(sites > 500, `검사한 길가 부지 ${sites}곳`);
  assert.deepEqual(hits, [], `관도를 막는 길가 건물 ${hits.length}곳`);
  // 배선: 부지 결정이 관도 여유를 강제한다
  const src = read("../src/game/wild-terrain.js");
  assert.match(src, /SITE_ROAD_CLEARANCE = 2\.5/);
  assert.match(src, /nearestImperialRoad\(wx, wz, 40\)/);
});

test("거점 건물: 경계 바로 밖 관도를 거점 건물이 막지 않는다 (전 거점)", () => {
  const solid = new Set(["hall", "inn_building", "den_building", "stall", "wall", "fence", "peak"]);
  const rectDist = (e: any, px: number, pz: number) => {
    const rot = e.rotationY || 0, c = Math.cos(-rot), s = Math.sin(-rot);
    const dx = px - e.x, dz = pz - e.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    return Math.hypot(
      Math.max(Math.abs(lx) - (e.w || 4) / 2, 0),
      Math.max(Math.abs(lz) - (e.d || 4) / 2, 0));
  };
  const hits: string[] = [];
  let checkedHubs = 0;
  for (const h of data.GEOGRAPHY.hubs) {
    const layout = data.hubLayoutOf(h.id);
    if (!layout) continue;
    checkedHubs++;
    const hw = data.hubWorldPos(h.id);
    for (const g of ir.imperialRoadGeometries()) {
      const pts: any[] = [];
      for (const p of g.points) {
        const lx = p.x - hw.x, lz = p.z - hw.z;
        const edge = Math.hypot(
          Math.max(layout.bounds.minX - lx, 0, lx - layout.bounds.maxX),
          Math.max(layout.bounds.minZ - lz, 0, lz - layout.bounds.maxZ));
        if (edge > 0 && edge < 40) pts.push({ lx, lz, p });
      }
      if (!pts.length) continue;
      for (const e of layout.elements || []) {
        if (!solid.has(e.kind)) continue;
        let best = Infinity, bp: any = null;
        for (const q of pts) {
          const d = rectDist(e, q.lx, q.lz);
          if (d < best) { best = d; bp = q; }
        }
        if (best < bp.p.halfWidth)
          hits.push(`${h.id} ${g.key} ${e.kind}${e.sign ? `(${e.sign})` : ""} ${best.toFixed(2)}m`);
      }
    }
  }
  // Batch A 템플릿 선배치 7거점은 data/hub-layouts.json 레이아웃이 아직 없다(건물 데이터 없음) — 레이아웃 보유 거점 전수
  const layoutHubs = data.GEOGRAPHY.hubs.filter((h: any) => data.hubLayoutOf(h.id)).length;
  assert.equal(checkedHubs, layoutHubs, "레이아웃 보유 전 거점 검사");
  assert.deepEqual(hits, [], `경계 밖 관도를 막는 거점 건물 ${hits.length}곳`);
});

test("물·다리: 도착 영역 밖 관도는 물에 끊기지 않는다 (전 노선)", () => {
  const decksByRoute = new Map<string, [number, number][]>();
  for (const bp of terrain.allBridgePoints()) {
    const plan = terrain.bridgePlan(bp);
    assert.ok(plan, `${bp.fromHubId}|${bp.toHubId} 다리 계획`);
    if (!decksByRoute.has(plan.routeKey)) decksByRoute.set(plan.routeKey, []);
    decksByRoute.get(plan.routeKey)!.push([plan.s0, plan.s1]);
  }
  let wetPoints = 0;
  const uncovered: string[] = [];
  for (const g of ir.imperialRoadGeometries()) {
    for (const p of g.points) {
      // 거점 도착 영역(경계+12m) 안은 거점 씬이 담당한다.
      if (ir.hubEdgeDistanceAt(p.x, p.z) <= 12) continue;
      const r = data.riverAtWorld(p.x, p.z);
      const lake = terrain.lakeAtWorld(p.x, p.z);
      const wet = r.distMeters <= r.widthMeters / 2 + p.halfWidth ||
        (lake && lake.inside);
      if (!wet) continue;
      wetPoints++;
      const decks = decksByRoute.get(g.key) || [];
      if (!decks.some(([a, b]) => p.arcLen >= a - 4 && p.arcLen <= b + 4))
        uncovered.push(`${g.key} s=${Math.round(p.arcLen)} ` +
          `@${Math.round(p.x)},${Math.round(p.z)} ${r.riverId}`);
    }
  }
  assert.ok(wetPoints > 100, `다리가 덮는 물가 표본 ${wetPoints}개 (검사 비어 있지 않다)`);
  assert.deepEqual(uncovered, [], `다리 없이 물에 끊긴 관도 표본 ${uncovered.length}개`);
});

test("추가 다리: 둑으로 피하지 못하는 건넘·성문 대로 건넘 구간에 다리가 이어진다", () => {
  const extra = terrain.extraBridgePoints();
  assert.equal(extra.length, 15, `추가 다리 ${extra.length}곳`);
  const keys = extra.map((bp: any) =>
    `${[bp.fromHubId, bp.toHubId].sort().join("|")}:${bp.riverId}`).sort();
  assert.deepEqual(keys, [
    "chengdu|emei:minjiang",
    "chengdu|qingcheng:minjiang", "hangzhou|kaifeng:grand_canal",
    "hangzhou|suzhou:canal", "hangzhou|suzhou:canal",
    "heukdo|kaifeng:grand_canal", "kaifeng|yangzhou:grand_canal",
    "kongtong|xian:wei", "kunlun|xian:huanghe", "kunlun|xian:wei",
    "nanjing|suzhou:canal", "surochae|wuhan:janggang",
    "wudang|wuhan:hanshu",
    "wudang|wuhan:hanshu", "wudang|wuhan:hanshu",
  ]);  assert.equal(terrain.allBridgePoints().length, data.bridgePoints().length + 15);
  for (const bp of terrain.allBridgePoints()) {
    const g = ir.imperialRoadGeometry(bp.fromHubId, bp.toHubId);
    const t = Math.max(0, Math.min(1,
      ((bp.x - g.ax) * g.ux + (bp.z - g.az) * g.uz) / g.len));
    const plan = terrain.bridgePlan(bp);
    const centerSm = plan.sampleAtArc(plan.sB);
    let nearest = Infinity;
    for (let i = 0; i + 1 < g.points.length; i++) {
      const a = g.points[i], b = g.points[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
      const u = Math.max(0, Math.min(1,
        ((centerSm.x - a.x) * dx + (centerSm.z - a.z) * dz) / l2));
      nearest = Math.min(nearest,
        Math.hypot(centerSm.x - (a.x + dx * u), centerSm.z - (a.z + dz * u)));
    }
    assert.ok(nearest < 12,
      `${g.key} ${bp.riverId} 다리 상판 중심이 관도 중심선 위에 있다 (${nearest.toFixed(1)}m)`);
    assert.ok(plan.maxDeckSlope <= 0.35,
      `${g.key} ${bp.riverId} 상판 기울기 ${(plan.maxDeckSlope * 180 / Math.PI).toFixed(1)}°`);
    for (const ramp of plan.ramps)
      assert.ok(!data.riverAtWorld(ramp.groundX, ramp.groundZ).inWater,
        `${g.key} ${bp.riverId} 경사로가 마른 둑에 닿는다`);
  }
  // 배선: 야외 렌더·물리와 배 돛 내리기가 추가 다리까지 본다
  assert.match(read("../src/game/wilderness.js"), /for \(const bp of allBridgePoints\(\)\)/);
  assert.match(read("../src/game/river.js"), /for \(const bp of allBridgePoints\(\)\)/);
});

test("물 회피: 강 따라 달리던 노선이 둑으로 비켜 가고 다리·거점 중심에서는 0이다", () => {
  for (const [a, b] of [["wudang", "wuhan"], ["surochae", "wuhan"],
    ["kunlun", "xian"], ["hangzhou", "kaifeng"], ["heukdo", "kaifeng"]] as const) {
    const g = ir.imperialRoadGeometry(a, b);
    let maxAvoid = 0;
    for (let i = 0; i <= 200; i++)
      maxAvoid = Math.max(maxAvoid, Math.abs(ir.imperialRoadWaterAvoidOffset(g, i / 200)));
    assert.ok(maxAvoid > 9, `${g.key} 물 회피 ${maxAvoid.toFixed(1)}m`);
    assert.ok(Math.abs(ir.imperialRoadOffset(g, 0)) < 1e-9, `${g.key} 시작 중심 0`);
    assert.ok(Math.abs(ir.imperialRoadOffset(g, 1)) < 1e-9, `${g.key} 끝 중심 0`);
    for (const bridge of g.bridges)
      assert.ok(Math.abs(ir.imperialRoadOffset(g, bridge.t)) < 1e-9,
        `${g.key} 다리에서 회피 0 — 상판과 한 줄`);
  }
});
