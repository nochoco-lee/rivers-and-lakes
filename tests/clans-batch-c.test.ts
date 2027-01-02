// tests/clans-batch-c.test.ts — 로드맵 21절 Batch C: 식객 장원 6곳 · 흑점 2곳 (2027-01-02)
// 템플릿 선배치 · 점진 업그레이드 원칙(이어서):
//   · worldmap/geography 에 소규모 야외 거점 8곳(이가장·만금장·청풍장·백화장·철산장·유림장·십리파 흑점·청야 흑점) 추가 (43 → 51)
//   · 식객 장원 6곳은 neutral / kind "village", 흑점 2곳은 sapa / kind "sapa" — 기존 LocationKind enum 그대로(맵 라벨·필터·범례 변경 0)
//   · 관도는 기존 80노선을 그대로 두고 16노선을 더해 96노선 — 신규 8거점 모두 양방향 2개, 새 강 건넘 0(직선 20·추가 15 유지)
//   · 33문파·무공 133종·레이아웃 29거점·프로필 29파일 그대로 (식객 장원/흑점은 문파가 아니다 — docs/clans-batch-c.md)
//   · 식객 숙식·일당·장원 의뢰·대리 비무(짝: 이가장↔만금장, 청풍장↔백화장, 철산장↔유림장)와 흑점 야간 이벤트는 후속 런타임 PR 명세
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import {
  GEOGRAPHY, hubGeo, hubWorldPos, nearestRiver, hubArrivalRadius, lonLatFromWorld,
} from "../src/core/geography.ts";
import { WORLD_LOCATIONS, WORLD_ROUTES, findRoute } from "../src/core/worldmap.ts";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const gameData = await import("../src/game/data.js") as any;
const wildTerrain = await import("../src/game/wild-terrain.js") as any;
const imperialRoad = await import("../src/game/imperial-road.js") as any;
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (rel: string) => JSON.parse(
  readFileSync(new URL(rel, import.meta.url), "utf8"));
const worldmap = read("../data/worldmap.json");
const geography = read("../data/geography.json");
const sectsData = read("../data/sects.json");
const artsData = read("../data/martial-arts.json");
const layoutsData = read("../data/hub-layouts.json");

const MANORS = [
  { id: "lee_manor", name: "이가장", lon: 113.95, lat: 34.2, mapX: 64, mapY: 47, rival: "mangeum_manor", rivalName: "만금장" },
  { id: "mangeum_manor", name: "만금장", lon: 119.9, lat: 31.1, mapX: 70, mapY: 55, rival: "lee_manor", rivalName: "이가장" },
  { id: "cheongpung_manor", name: "청풍장", lon: 108.3, lat: 34.0, mapX: 57, mapY: 49, rival: "baekhwa_manor", rivalName: "백화장" },
  { id: "baekhwa_manor", name: "백화장", lon: 119.3, lat: 30.1, mapX: 69, mapY: 57, rival: "cheongpung_manor", rivalName: "청풍장" },
  { id: "cheolsan_manor", name: "철산장", lon: 117.6, lat: 36.15, mapX: 67, mapY: 43, rival: "yurim_manor", rivalName: "유림장" },
  { id: "yurim_manor", name: "유림장", lon: 105.3, lat: 30.1, mapX: 54, mapY: 56, rival: "cheolsan_manor", rivalName: "철산장" },
];
const HEUKJEOM = [
  { id: "heukjeom_west", name: "십리파 흑점", lon: 96.5, lat: 38.5, mapX: 34, mapY: 40 },
  { id: "heukjeom_south", name: "청야 흑점", lon: 104.2, lat: 26.8, mapX: 52, mapY: 62 },
];
const BATCH_C = [...MANORS, ...HEUKJEOM];
const NEW_IDS = BATCH_C.map((b) => b.id);
const MANOR_IDS = MANORS.map((b) => b.id);
const HEUKJEOM_IDS = HEUKJEOM.map((b) => b.id);
// Batch C 신규 16노선(거점마다 양방향 2개) — 기존 80노선 뒤에 덧붙인다
const NEW_ROUTES: Array<[string, string, number]> = [
  ["lee_manor", "luoyang", 12], ["lee_manor", "kaifeng", 6],
  ["mangeum_manor", "suzhou", 12], ["mangeum_manor", "hangzhou", 12],
  ["cheongpung_manor", "xian", 12], ["cheongpung_manor", "huashan", 18],
  ["baekhwa_manor", "hangzhou", 12], ["baekhwa_manor", "nanjing", 24],
  ["cheolsan_manor", "huangbo", 12], ["cheolsan_manor", "taishan", 12],
  ["yurim_manor", "chengdu", 18], ["yurim_manor", "chongqing", 18],
  ["heukjeom_west", "kunlun", 60], ["heukjeom_west", "yan", 72],
  ["heukjeom_south", "chongqing", 36], ["heukjeom_south", "mandok", 36],
];

test("worldmap: 53거점 = 기존 43 + Batch C 8 + Batch D 2거점 · kind는 기존 enum(village/sapa) · 템플릿·좌표 유효", () => {
  assert.equal(worldmap.locations.length, 54, "전 54거점");
  const locs = worldmap.locations;
  // 기존 43거점(29 + Batch A 7 + Batch B 7) 순서 보존, Batch C 8거점은 그 뒤, Batch D 2거점은 맨 끝
  assert.deepEqual(locs.slice(43, 51).map((l: any) => l.id), NEW_IDS, "Batch C 8거점 순서");
  assert.equal(locs[42].id, "songshan_sword", "Batch B 끝 거점 유지");
  for (const b of BATCH_C) {
    const loc = locs.find((l: any) => l.id === b.id);
    assert.ok(loc, `${b.id} 거점 존재`);
    assert.equal(loc.name, b.name, `${b.id} 이름`);
    const isManor = MANOR_IDS.includes(b.id);
    assert.equal(loc.faction, isManor ? "neutral" : "sapa", `${b.id} 진영`);
    // 기존 LocationKind enum("village" | "sect" | "magyo" | "sapa" | "city" | "seoe" | "border") 밖으로 나가지 않는다
    assert.equal(loc.kind, isManor ? "village" : "sapa", `${b.id} kind 기존 enum`);
    assert.equal(loc.template, "mountain_sect", `${b.id} 템플릿 선배치`);
    assert.ok(loc.region && loc.desc && loc.desc.length >= 10, `${b.id} 지역·설명`);
    assert.equal(loc.mapX, b.mapX, `${b.id} mapX`);
    assert.equal(loc.mapY, b.mapY, `${b.id} mapY`);
    assert.ok(Number.isInteger(loc.mapX) && loc.mapX >= 0 && loc.mapX <= 100, `${b.id} mapX 범위`);
    assert.ok(Number.isInteger(loc.mapY) && loc.mapY >= 0 && loc.mapY <= 100, `${b.id} mapY 범위`);
    assert.ok(loc.travelPoint && Number.isFinite(loc.travelPoint.x) && Number.isFinite(loc.travelPoint.z),
      `${b.id} travelPoint`);
    // 템플릿(mountain_sect) 경계(±29m) 안에 도착 지점이 들어와야 한다
    assert.ok(Math.abs(loc.travelPoint.x) <= 27 && Math.abs(loc.travelPoint.z) <= 27,
      `${b.id} travelPoint 가 템플릿 경계 안`);
    assert.equal(loc.npcs.length, 3, `${b.id} 인물 3명(템플릿 거점 스폰 자리 3곳)`);
  }
  // 지도 좌표(mapX,mapY)는 53거점 모두 서로 겹치지 않는다
  const keys = locs.map((l: any) => `${l.mapX},${l.mapY}`);
  assert.equal(new Set(keys).size, 54, "mapX,mapY 54개 모두 다름");
  // 기존 43거점의 kind도 그대로 (enum 확장 없음)
  for (const l of locs.slice(0, 43))
    assert.ok(["village", "sect", "magyo", "sapa", "city", "seoe", "border"].includes(l.kind), `${l.id} kind`);
});

test("Batch C 인물: 장원 3명(장주·집사/무사두목·식객/문지기)과 흑점 3명(주인·점소이·정체불명의 손님) · 대사에 식객/흑점 키워드", () => {
  for (const b of MANORS) {
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    assert.equal(new Set(loc.npcs.map((n: any) => n.name)).size, 3, `${b.id} NPC 이름 3개 서로 다름`);
    for (const n of loc.npcs) {
      assert.ok(n.name && n.line && n.role, `${b.id} NPC 필드`);
      assert.ok(["martial", "commoner"].includes(n.role), `${b.id} ${n.name} 중립 인물 역할 ${n.role}`);
      assert.ok(n.line.length >= 8, `${b.id} ${n.name} 대사`);
    }
    assert.ok(loc.npcs[0].name.includes("장주"), `${b.id} npc1 장주`);
    const text2 = loc.npcs[1].name;
    assert.ok(/집사|무사두목|원예사/.test(text2), `${b.id} npc2 집사/무사두목/원예사 (${text2})`);
    const text3 = loc.npcs[2].name;
    assert.ok(/식객|문지기/.test(text3), `${b.id} npc3 식객/문지기 (${text3})`);
    // 설명·대사 전체에 식객 숙식·일당·장원 의뢰·대리 비무가 드러난다
    const all = [loc.desc, ...loc.npcs.map((n: any) => n.line), ...loc.npcs.map((n: any) => n.name)].join(" ");
    for (const kw of ["식객", "숙식", "일당", "의뢰", "대리 비무"])
      assert.ok(all.includes(kw), `${b.id} 식객 키워드 '${kw}'`);
    // 라이벌 장원 이름도 대사·설명에 등장한다 (이가장↔만금장, 청풍장↔백화장, 철산장↔유림장)
    assert.ok(all.includes(b.rivalName), `${b.id} 라이벌 ${b.rivalName} 언급`);
  }
  for (const b of HEUKJEOM) {
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    assert.equal(new Set(loc.npcs.map((n: any) => n.name)).size, 3, `${b.id} NPC 이름 3개 서로 다름`);
    for (const n of loc.npcs) {
      assert.ok(n.name && n.line && n.role, `${b.id} NPC 필드`);
      assert.equal(n.role, "sapa", `${b.id} ${n.name} 사파 역할`);
      assert.ok(n.line.length >= 8, `${b.id} ${n.name} 대사`);
    }
    assert.ok(loc.npcs[0].name.includes("주인"), `${b.id} npc1 주막 주인`);
    assert.ok(loc.npcs[1].name.includes("점소이"), `${b.id} npc2 점소이`);
    assert.ok(loc.npcs[2].name.includes("정체불명의 손님"), `${b.id} npc3 정체불명의 손님`);
    const all = [loc.desc, ...loc.npcs.map((n: any) => n.line)].join(" ");
    assert.ok(all.includes("밤"), `${b.id} 밤 키워드`);
    assert.ok(all.includes("접선"), `${b.id} 접선 키워드`);
    assert.ok(loc.desc.includes("장물"), `${b.id} 장물 설명`);
    assert.ok(loc.desc.includes("낮") && loc.desc.includes("밤"), `${b.id} 낮/밤 이중 분위기`);
  }
  // 십리파 흑점은 몽한약, 청야 흑점은 살수까지 — 두 흑점의 차별화
  const west = worldmap.locations.find((l: any) => l.id === "heukjeom_west");
  const south = worldmap.locations.find((l: any) => l.id === "heukjeom_south");
  assert.ok(west.desc.includes("몽한약"), "십리파 흑점 몽한약");
  assert.ok(south.desc.includes("살수"), "청야 흑점 살수");
});

test("geography: Batch C 8거점이 실제 위경도·마른 지면(중심·도착)을 갖고, 다른 거점과 간격을 지킨다", () => {
  assert.equal(GEOGRAPHY.hubs.length, 54, "코어 지리 54거점");
  assert.deepEqual(geography, JSON.parse(JSON.stringify(GEOGRAPHY)), "geography.json ↔ 코어 동기화");
  for (const b of BATCH_C) {
    const h = geography.hubs.find((x: any) => x.id === b.id);
    assert.ok(h, `${b.id} 지리 좌표`);
    assert.equal(h.lon, b.lon, `${b.id} lon`);
    assert.equal(h.lat, b.lat, `${b.id} lat`);
    assert.ok(Number.isFinite(h.lon) && h.lon > 70 && h.lon < 135, `${b.id} lon 범위`);
    assert.ok(Number.isFinite(h.lat) && h.lat > 15 && h.lat < 55, `${b.id} lat 범위`);
    assert.ok(hubGeo(b.id), `${b.id} 코어 허브`);
    assert.ok(hubWorldPos(b.id), `${b.id} 월드 좌표`);
    // 중심·도착 지점(travelPoint 0,25) 모두 강 위가 아니다 (마른 지면, 강둑 여유 30m 이상)
    const r = nearestRiver(h.lon, h.lat);
    assert.equal(r.inWater, false, `${b.id} 중심이 강 위에 있지 않다`);
    assert.ok(r.distMeters > r.river.widthMeters / 2 + 30, `${b.id} 중심 강둑 여유`);
    const p = hubWorldPos(b.id)!;
    const ll = lonLatFromWorld(p.x + 0, p.z + 25);
    const r2 = nearestRiver(ll.lon, ll.lat);
    assert.equal(r2.inWater, false, `${b.id} 도착 지점이 강 위에 있지 않다`);
    assert.ok(r2.distMeters > r2.river.widthMeters / 2 + 30, `${b.id} 도착 강둑 여유`);
  }
  // 중심 간격 640m 이상 · 도착 반경 간격 150m 이상 (기존 규칙 그대로)
  let minCenter = Infinity, minGap = Infinity;
  for (let i = 0; i < geography.hubs.length; i++)
    for (let j = i + 1; j < geography.hubs.length; j++) {
      const a = geography.hubs[i], b = geography.hubs[j];
      const pa = hubWorldPos(a.id)!, pb = hubWorldPos(b.id)!;
      const d = Math.hypot(pa.x - pb.x, pa.z - pb.z);
      minCenter = Math.min(minCenter, d);
      minGap = Math.min(minGap, d - hubArrivalRadius(a.id) - hubArrivalRadius(b.id));
    }
  assert.ok(minCenter > 640, `가장 가까운 거점 중심 거리 ${Math.round(minCenter)}m`);
  assert.ok(minGap > 150, `도착 반경 최소 간격 ${Math.round(minGap)}m`);
});

test("관도: 80 → 96 → 100노선 · 신규 8거점 모두 양방향 2개 · 기존 80노선 불변 · 새 강 건넘 0", () => {
  assert.equal(WORLD_ROUTES.length, worldmap.routes.length, "data/worldmap.json ↔ 코어 노선");
  assert.deepEqual(worldmap.routes, WORLD_ROUTES, "노선 동일");
  // 2027-01-02 Batch D(해남파·보타문)가 뒤에 4노선을 더해 96 → 100 · Batch E(혈교 총단)가 2노선을 더해 100 → 102
  assert.equal(worldmap.routes.length, 102, "기존 80 + Batch C 16 + Batch D 4 + Batch E 2 = 102노선");
  assert.equal(WORLD_LOCATIONS.length, 54, "코어 54거점");
  const ids = new Set(worldmap.locations.map((l: any) => l.id));
  for (const r of worldmap.routes) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `노선 끝 ${r.from}-${r.to}`);
    assert.ok(r.from !== r.to && r.hours > 0, `노선 ${r.from}-${r.to} 시간`);
  }
  assert.equal(new Set(worldmap.routes.map((r: any) => [r.from, r.to].sort().join("|"))).size, 102,
    "노선 102쌍 모두 다름");
  // 기존 80노선(29거점 52 + Batch A 14 + Batch B 14)은 그대로, 80..95가 정확히 Batch C 16노선(그 뒤 96..99는 Batch D 4노선)
  const tail = worldmap.routes.slice(80, 96).map((r: any) => [r.from, r.to, r.hours]);
  assert.deepEqual(tail, NEW_ROUTES, "기존 80노선 뒤에 Batch C 16노선만 추가");
  const key = (r: any) => [r.from, r.to].sort().join("|");
  const oldKeys = new Set(worldmap.routes.slice(0, 80).map(key));
  for (const [a, b] of [["inn_village", "luoyang"], ["wuhan", "nanjing"], ["jinan", "kaifeng"],
    ["diancang", "nanman"], ["magyo_hq", "magyo_outpost"], ["namgung", "luoyang"], ["sima", "kaifeng"],
    ["yue", "jinan"], ["taishan", "yue"], ["yan", "kunlun"]])
    assert.ok(oldKeys.has(key({ from: a, to: b })), `기존 노선 ${a}-${b} 유지`);
  for (const id of NEW_IDS) {
    const deg = worldmap.routes.filter((r: any) => r.from === id || r.to === id).length;
    assert.equal(deg, 2, `${id} 관도 연결 ${deg}개 (양방향 2개)`);
  }
  // 객잔 마을에서 53거점 모두 도달
  for (const loc of WORLD_LOCATIONS) {
    const route = findRoute("inn_village", loc.id);
    assert.ok(route, `도달 불가 ${loc.id}`);
    assert.equal(route!.path[route!.path.length - 1], loc.id);
  }
  // 새 강 건넘 0 — 직선 관도 다리(20곳)와 추가 다리(15곳) 수가 그대로다
  assert.equal(gameData.bridgePoints().length, 20, "직선 관도 강 건넘 다리 20곳 유지");
  assert.equal(wildTerrain.extraBridgePoints().length, 15, "굽은 관도 추가 다리 15곳 유지");
  // 신규 16노선의 굽은 관도 중심선 표본에 물(강·호수)에 닿는 지점이 0
  const newSet = new Set(NEW_IDS);
  const newKeys = new Set(NEW_ROUTES.map(([a, b]) => [a, b].sort().join("|")));
  let sampled = 0;
  for (const g of imperialRoad.imperialRoadGeometries()) {
    if (!newSet.has(g.from) && !newSet.has(g.to)) continue;
    assert.ok(newKeys.has(g.key), `${g.key} 신규 노선`);
    for (let s = 0; s <= g.totalArc; s += 4) {
      const p = imperialRoad.imperialRoadPointAt(g, imperialRoad.imperialRoadTAtArc(g, s));
      if (imperialRoad.hubEdgeDistanceAt(p.x, p.z) <= 12) continue;
      const r = gameData.riverAtWorld(p.x, p.z);
      const lake = wildTerrain.lakeAtWorld(p.x, p.z);
      const wet = r.distMeters <= r.widthMeters / 2 + (p.halfWidth || 3.7) || (lake && lake.inside);
      assert.equal(!!wet, false, `${g.key} 물에 닿음 @${Math.round(p.x)},${Math.round(p.z)} ${r.riverId}`);
      sampled++;
    }
  }
  assert.ok(sampled > 500, `신규 노선 물가 표본 ${sampled}`);
});

test("동기화·문서: data.js 내장 월드맵·지리가 JSON과 같고, 문파 35·무공 139·레이아웃 29·프로필 29 유지 · docs/clans-batch-c.md", () => {
  assert.deepEqual(gameData.WORLD_LOCATIONS, worldmap.locations, "data.js WORLD_LOCATIONS ↔ worldmap.json");
  assert.deepEqual(gameData.WORLD_ROUTES, worldmap.routes, "data.js WORLD_ROUTES ↔ worldmap.json");
  assert.deepEqual(gameData.GEOGRAPHY, geography, "data.js GEOGRAPHY ↔ geography.json");
  assert.deepEqual(WORLD_LOCATIONS, worldmap.locations, "코어 WORLD_LOCATIONS ↔ worldmap.json");
  // Batch C는 문파·무공·레이아웃·프로필을 늘리지 않았다 (문파 35·무공 139는 Batch D 해남파·보타문 2문파·6무공)
  // Batch E 혈교 1문파·3무공까지 포함해 문파 36·무공 142
  assert.equal(sectsData.sects.length, 36, "문파 36 (Batch C는 문파 없음 · Batch D 2 · Batch E 1문파 추가)");
  assert.equal(artsData.arts.length, 142, "무공 142종 (Batch D 6 · Batch E 3무공 추가)");
  assert.equal(layoutsData.layouts.length, 29, "레이아웃 29거점 유지 (템플릿 선배치)");
  for (const id of NEW_IDS) {
    assert.equal(layoutsData.layouts.some((l: any) => l.id === id), false, `${id} 전용 레이아웃 없음`);
    assert.equal(sectsData.sects.some((s: any) => s.id === id), false, `${id} 문파 아님`);
  }
  const profileFiles = readdirSync(new URL("../data/npc-profiles", import.meta.url)).filter((f) => f.endsWith(".json"));
  assert.equal(profileFiles.length, 29, "NPC 프로필 29파일 유지");
  for (const id of NEW_IDS)
    assert.equal(profileFiles.includes(`${id}.json`), false, `${id} 프로필 없음(템플릿 선배치)`);

  // 문서: 8거점 id·라이벌 짝·식객/흑점 명세가 실제 데이터와 함께 있다
  assert.ok(existsSync(new URL("../docs/clans-batch-c.md", import.meta.url)), "docs/clans-batch-c.md 존재");
  const doc = readFileSync(new URL("../docs/clans-batch-c.md", import.meta.url), "utf8");
  for (const b of BATCH_C) {
    assert.ok(doc.includes(b.id), `문서 ${b.id}`);
    assert.ok(doc.includes(b.name), `문서 ${b.name}`);
  }
  for (const [a, b] of [["이가장", "만금장"], ["청풍장", "백화장"], ["철산장", "유림장"]]) {
    assert.ok(doc.includes(a) && doc.includes(b), `문서 라이벌 짝 ${a}·${b}`);
  }
  for (const kw of ["식객", "무료 숙식", "일당", "대리 비무", "몽한약", "접선", "후속"])
    assert.ok(doc.includes(kw), `문서 키워드 ${kw}`);
  assert.ok(doc.includes("51거점") && doc.includes("96노선"), "문서 개수 51거점·96노선");});

test("관도 곡선: 신규 16노선이 물 회피·성문 접근 포함 곡선 한계 안에 든다", () => {
  const newSet = new Set(NEW_IDS);
  let checked = 0;
  for (const g of imperialRoad.imperialRoadGeometries()) {
    if (!newSet.has(g.from) && !newSet.has(g.to)) continue;
    let maxTotal = 0;
    for (let i = 0; i <= 200; i++)
      maxTotal = Math.max(maxTotal, Math.abs(imperialRoad.imperialRoadOffset(g, i / 200)));
    const gateBound = (g.gateEnds?.from || g.gateEnds?.to || g.detours?.length)
      ? 360 : 45.5 + imperialRoad.ROAD_WATER_AVOID_MAX;
    assert.ok(maxTotal <= gateBound,
      `${g.key} 물 회피·성문 접근 포함 한계 ${maxTotal.toFixed(1)}m <= ${gateBound}`);
    checked++;
  }
  assert.equal(checked, 16, "신규 노선 16개 곡선 검사");
});
