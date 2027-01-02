// tests/clans-batch-d.test.ts — 로드맵 21절 Batch D: 외해 섬 거점 해남파 · 보타문 2곳 (2027-01-02)
// 템플릿 선배치 · 점진 업그레이드 원칙(이어서):
//   · worldmap/geography 에 외해 섬 거점 2곳(해남파=남해 해남도, 보타문=항주 동쪽 보타산) 추가 (51 → 53)
//   · 두 곳 다 정파 문파(jeongpa / kind "sect" / template "mountain_sect") — 전용 레이아웃·프로필 없이 템플릿 폴백
//   · 관도는 기존 96노선을 그대로 두고 4노선을 더해 100노선 — 신규 2거점 모두 양방향 2개, 새 강 건넘 0(직선 20·추가 15 유지)
//   · sects.json 에 정파 2문파 추가(33 → 35) · 무공 6종(2세력 × 입문·중급·상승) 추가(133 → 139) · 비급 6종 items 추가
//   · 기존 41클립·17패밀리만 재사용(새 클립 0·dedicated 없음) · 지정 스승은 템플릿 NPC id·이름과 정확히 맞음
//   · 외해 섬 지형·배 항해 뱃길·전용 사찰/검파 외관·수월/해풍 VFX 는 후속 업그레이드 (docs/clans-batch-d.md)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { validateSectsData, isSectContact } from "../src/core/sects.ts";
import { validateMartialArts } from "../src/core/martial.ts";
import { validateHubLayouts } from "../src/core/hub-layout.ts";
import { ANIM_PACK_FILES } from "../src/game/martial-anim.js";
import {
  GEOGRAPHY, hubGeo, hubWorldPos, nearestRiver, hubArrivalRadius, lonLatFromWorld, terrainAt,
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
const itemsData = read("../data/items.json");
const layoutsData = read("../data/hub-layouts.json");

const BATCH_D = [
  { id: "hainan", name: "해남파", lon: 110.5, lat: 19.2, mapX: 60, mapY: 80, region: "남해 해남도" },
  { id: "putuo", name: "보타문", lon: 121.95, lat: 30.0, mapX: 75, mapY: 57, region: "남해 보타산" },
];
const NEW_IDS = BATCH_D.map((b) => b.id);
// Batch D 신규 4노선(거점마다 양방향 2개) — 기존 96노선 뒤에 덧붙인다
const NEW_ROUTES: Array<[string, string, number]> = [
  ["hainan", "nanman", 96], ["hainan", "hangzhou", 120],
  ["putuo", "hangzhou", 24], ["putuo", "murong", 12],
];

test("worldmap: 53거점 = 기존 51 + Batch D 2거점 · 정파 sect/mountain_sect 템플릿 · 좌표·지도 좌표 유효", () => {
  // 2027-01-02 Batch E(혈교 총단)가 뒤에 1곳을 더해 53 → 54
  assert.equal(worldmap.locations.length, 54, "전 54거점");
  const locs = worldmap.locations;
  // 기존 51거점(29 + Batch A 7 + Batch B 7 + Batch C 8) 순서 보존, Batch D 2거점은 51·52번, 맨 끝 53번은 Batch E 혈교 총단
  assert.deepEqual(locs.slice(0, 51).map((l: any) => l.id), WORLD_LOCATIONS.slice(0, 51).map((l: any) => l.id));
  assert.equal(locs[50].id, "heukjeom_south", "Batch C 끝 거점 유지");
  assert.deepEqual(locs.slice(51, 53).map((l: any) => l.id), NEW_IDS, "Batch D 2거점 순서");
  for (const b of BATCH_D) {
    const loc = locs.find((l: any) => l.id === b.id);
    assert.ok(loc, `${b.id} 거점 존재`);
    assert.equal(loc.name, b.name, `${b.id} 이름`);
    assert.equal(loc.faction, "jeongpa", `${b.id} 정파 진영`);
    assert.equal(loc.kind, "sect", `${b.id} kind sect`);
    assert.equal(loc.template, "mountain_sect", `${b.id} 템플릿 선배치`);
    assert.equal(loc.region, b.region, `${b.id} 지역`);
    assert.ok(loc.desc && loc.desc.length >= 20, `${b.id} 설명`);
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
  // 지도 좌표(mapX,mapY)는 54거점 모두 서로 겹치지 않는다
  const keys = locs.map((l: any) => `${l.mapX},${l.mapY}`);
  assert.equal(new Set(keys).size, 54, "mapX,mapY 54개 모두 다름");
  // 거점 이름·설명 — 문파 설명 키워드
  const hainan = locs.find((l: any) => l.id === "hainan");
  const putuo = locs.find((l: any) => l.id === "putuo");
  for (const kw of ["해남도", "정파 검파", "파도", "해풍", "남해의 관문"])
    assert.ok(hainan.desc.includes(kw), `해남파 설명 '${kw}'`);
  for (const kw of ["보타산", "항주", "불가", "수월", "자비", "치유", "음공"])
    assert.ok(putuo.desc.includes(kw), `보타문 설명 '${kw}'`);
});

test("Batch D 인물: 해남파 장문인·장로·수제자 / 보타문 방장 스님·장로·수제자 · 이름 전역 고유성", () => {
  const layoutData = read("../data/hub-layouts.json");
  const existingNames = new Set<string>();
  for (const l of worldmap.locations)
    if (!NEW_IDS.includes(l.id)) for (const n of l.npcs) existingNames.add(n.name);
  for (const l of layoutData.layouts) for (const n of l.npcs) existingNames.add(n.name);
  const profileDir = new URL("../data/npc-profiles", import.meta.url);
  for (const f of readdirSync(profileDir).filter((x) => x.endsWith(".json")))
    for (const p of read(`../data/npc-profiles/${f}`).profiles) existingNames.add(p.name);

  const hainan = worldmap.locations.find((l: any) => l.id === "hainan");
  assert.ok(hainan.npcs[0].name.includes("장문인"), "해남파 수장 = 장문인");
  assert.ok(hainan.npcs[1].name.includes("장로"), "해남파 장로");
  assert.ok(hainan.npcs[2].name.includes("수제자"), "해남파 수제자");
  const putuo = worldmap.locations.find((l: any) => l.id === "putuo");
  assert.ok(/방장 스님|주지/.test(putuo.npcs[0].name), "보타문 수장 = 방장 스님");
  assert.ok(putuo.npcs[1].name.includes("장로"), "보타문 장로");
  assert.ok(putuo.npcs[2].name.includes("수제자"), "보타문 수제자");

  const newNames: string[] = [];
  for (const b of BATCH_D) {
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    assert.equal(new Set(loc.npcs.map((n: any) => n.name)).size, 3, `${b.id} NPC 이름 3개 서로 다름`);
    for (const n of loc.npcs) {
      assert.ok(n.name && n.line && n.role, `${b.id} NPC 필드`);
      assert.equal(n.role, "martial", `${b.id} ${n.name} 정파 무인 역할`);
      assert.ok(n.line.length >= 20, `${b.id} ${n.name} 대사`);
      assert.equal(existingNames.has(n.name), false, `${b.id} ${n.name}: 기존 이름과 충돌`);
      newNames.push(n.name);
    }
  }
  // 신규 6명 이름이 서로도 겹치지 않고, 개인 이름(성명 부분)도 기존 인물과 겹치지 않는다
  assert.equal(new Set(newNames).size, 6, "Batch D 신규 이름 6개 전역 고유");
  const personal = ["해청랑", "해운수", "윤파영", "혜월", "각안", "묘음"];
  for (const p of personal) {
    for (const n of existingNames)
      assert.equal(n.includes(p), false, `${p}: 기존 이름 ${n} 과 겹침`);
  }
  // 대사에 문파의 무공 축이 드러난다
  const hAll = [hainan.desc, ...hainan.npcs.map((n: any) => n.line)].join(" ");
  for (const kw of ["파도검", "해풍보", "창해비취검", "남해의 관문"])
    assert.ok(hAll.includes(kw), `해남파 키워드 '${kw}'`);
  const pAll = [putuo.desc, ...putuo.npcs.map((n: any) => n.line)].join(" ");
  for (const kw of ["연화장", "수월심법", "관음자비장", "상처를 다스"])
    assert.ok(pAll.includes(kw), `보타문 키워드 '${kw}'`);
});

test("geography: Batch D 2거점이 실제 위경도·마른 지면(중심·도착)을 갖고, 해남도가 최남·보타문이 최동 · 간격 유지", () => {
  assert.equal(GEOGRAPHY.hubs.length, 54, "코어 지리 54거점");
  assert.deepEqual(geography, JSON.parse(JSON.stringify(GEOGRAPHY)), "geography.json ↔ 코어 동기화");
  for (const b of BATCH_D) {
    const h = geography.hubs.find((x: any) => x.id === b.id);
    assert.ok(h, `${b.id} 지리 좌표`);
    assert.equal(h.name, b.name, `${b.id} 지리 이름`);
    assert.equal(h.lon, b.lon, `${b.id} lon`);
    assert.equal(h.lat, b.lat, `${b.id} lat`);
    assert.ok(hubGeo(b.id), `${b.id} 코어 허브`);
    assert.ok(hubWorldPos(b.id), `${b.id} 월드 좌표`);
    // 중심·도착 지점(travelPoint 0,25) 모두 강 위가 아니다 (마른 지면, 강둑 여유 30m 이상)
    const r = nearestRiver(h.lon, h.lat);
    assert.equal(r.inWater, false, `${b.id} 중심이 강 위에 있지 않다`);
    assert.ok(r.distMeters > r.river.widthMeters / 2 + 30, `${b.id} 중심 강둑 여유 ${Math.round(r.distMeters)}m`);
    const p = hubWorldPos(b.id)!;
    const ll = lonLatFromWorld(p.x + 0, p.z + 25);
    const r2 = nearestRiver(ll.lon, ll.lat);
    assert.equal(r2.inWater, false, `${b.id} 도착 지점이 강 위에 있지 않다`);
    assert.ok(r2.distMeters > r2.river.widthMeters / 2 + 30, `${b.id} 도착 강둑 여유 ${Math.round(r2.distMeters)}m`);
  }
  // 해남파(해남도)가 최남(가장 낮은 위도), 보타문이 최동(가장 높은 경도) — 하늘·바다 끝 거점
  const hainan = hubGeo("hainan")!, putuo = hubGeo("putuo")!;
  assert.ok(GEOGRAPHY.hubs.every((h) => h.lat >= hainan.lat), "해남파가 가장 남쪽");
  assert.ok(GEOGRAPHY.hubs.every((h) => h.lon <= putuo.lon), "보타문이 가장 동쪽");
  assert.ok(putuo.lon > hubGeo("hangzhou")!.lon, "보타문은 항주보다 동쪽(바다)");
  // 지형: 해남파 = 산지(mountain) · 보타문 = 강남 수향(water)
  assert.equal(terrainAt(hainan.lon, hainan.lat).terrain, "mountain", "해남파 지형 = 산지");
  assert.equal(terrainAt(putuo.lon, putuo.lat).terrain, "water", "보타문 지형 = 강남 수향");
  assert.equal(terrainAt(putuo.lon, putuo.lat).regionName, "강남 수향", "보타문 권역명");
  assert.equal(geography.hubs.length, 54);
  const gd = gameData.GEOGRAPHY.hubs.find((h: any) => h.id === "hainan");
  assert.ok(gd && gd.lat === 19.2, "data.js 내장 지리 해남파");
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

test("관도: 96 → 100노선 · 신규 2거점 모두 양방향 2개 · 기존 96노선 불변 · 새 강 건넘 0 · 물·호수 표본 0 · 곡선 한계 안", () => {
  assert.equal(WORLD_ROUTES.length, worldmap.routes.length, "data/worldmap.json ↔ 코어 노선");
  assert.deepEqual(worldmap.routes, WORLD_ROUTES, "노선 동일");
  // 2027-01-02 Batch E(혈교 총단)가 2노선을 더해 100 → 102
  assert.equal(worldmap.routes.length, 102, "기존 96 + Batch D 4 + Batch E 2 = 102노선");
  assert.equal(WORLD_LOCATIONS.length, 54, "코어 54거점");
  const ids = new Set(worldmap.locations.map((l: any) => l.id));
  for (const r of worldmap.routes) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `노선 끝 ${r.from}-${r.to}`);
    assert.ok(r.from !== r.to && r.hours > 0, `노선 ${r.from}-${r.to} 시간`);
  }
  assert.equal(new Set(worldmap.routes.map((r: any) => [r.from, r.to].sort().join("|"))).size, 102,
    "노선 102쌍 모두 다름");
  // 기존 96노선은 그대로, 96..99가 정확히 Batch D 4노선 (그 뒤 100..101은 Batch E 혈교 총단 2노선)
  const tail = worldmap.routes.slice(96, 100).map((r: any) => [r.from, r.to, r.hours]);
  assert.deepEqual(tail, NEW_ROUTES, "기존 96노선 뒤에 Batch D 4노선만 추가");
  const key = (r: any) => [r.from, r.to].sort().join("|");
  const oldKeys = new Set(worldmap.routes.slice(0, 96).map(key));
  for (const [a, b] of [["inn_village", "luoyang"], ["hangzhou", "suzhou"], ["wuhan", "nanjing"],
    ["diancang", "nanman"], ["mandok", "nanman"], ["murong", "hangzhou"], ["heukjeom_south", "mandok"]])
    assert.ok(oldKeys.has(key({ from: a, to: b })), `기존 노선 ${a}-${b} 유지`);
  for (const id of NEW_IDS) {
    const deg = worldmap.routes.filter((r: any) => r.from === id || r.to === id).length;
    assert.equal(deg, 2, `${id} 관도 연결 ${deg}개 (양방향 2개)`);
  }
  // 항주·남만·모용세가와의 노선·도달
  assert.ok(oldKeys.has("hainan|nanman") || worldmap.routes.slice(96).some((r: any) => key(r) === "hainan|nanman"));
  assert.equal(findRoute("inn_village", "hainan")!.path[findRoute("inn_village", "hainan")!.path.length - 1], "hainan");
  assert.equal(findRoute("inn_village", "putuo")!.path[findRoute("inn_village", "putuo")!.path.length - 1], "putuo");
  assert.deepEqual(findRoute("hainan", "putuo")!.path, ["hainan", "hangzhou", "putuo"], "해남파→항주→보타문");
  for (const loc of WORLD_LOCATIONS) {
    const route = findRoute("inn_village", loc.id);
    assert.ok(route, `도달 불가 ${loc.id}`);
    assert.equal(route!.path[route!.path.length - 1], loc.id);
  }
  // 새 강 건넘 0 — 직선 관도 다리(20곳)와 추가 다리(15곳) 수가 그대로다
  assert.equal(gameData.bridgePoints().length, 20, "직선 관도 강 건넘 다리 20곳 유지");
  assert.equal(wildTerrain.extraBridgePoints().length, 15, "굽은 관도 추가 다리 15곳 유지");
  // 신규 4노선의 굽은 관도 중심선 표본에 물(강·호수)에 닿는 지점이 0
  const newSet = new Set(NEW_IDS);
  const newKeys = new Set(NEW_ROUTES.map(([a, b]) => [a, b].sort().join("|")));
  let sampled = 0, checked = 0;
  for (const g of imperialRoad.imperialRoadGeometries()) {
    if (!newSet.has(g.from) && !newSet.has(g.to)) continue;
    assert.ok(newKeys.has(g.key), `${g.key} 신규 노선`);
    checked++;
    for (let s = 0; s <= g.totalArc; s += 4) {
      const p = imperialRoad.imperialRoadPointAt(g, imperialRoad.imperialRoadTAtArc(g, s));
      if (imperialRoad.hubEdgeDistanceAt(p.x, p.z) <= 12) continue;
      const r = gameData.riverAtWorld(p.x, p.z);
      const lake = wildTerrain.lakeAtWorld(p.x, p.z);
      const wet = r.distMeters <= r.widthMeters / 2 + (p.halfWidth || 3.7) || (lake && lake.inside);
      assert.equal(!!wet, false, `${g.key} 물에 닿음 @${Math.round(p.x)},${Math.round(p.z)} ${r.riverId}`);
      sampled++;
    }
    let maxTotal = 0;
    for (let i = 0; i <= 200; i++)
      maxTotal = Math.max(maxTotal, Math.abs(imperialRoad.imperialRoadOffset(g, i / 200)));
    const gateBound = (g.gateEnds?.from || g.gateEnds?.to || g.detours?.length)
      ? 360 : 45.5 + imperialRoad.ROAD_WATER_AVOID_MAX;
    assert.ok(maxTotal <= gateBound,
      `${g.key} 물 회피·성문 접근 포함 한계 ${maxTotal.toFixed(1)}m <= ${gateBound}`);
  }
  assert.equal(checked, 4, "신규 노선 4개 곡선 검사");
  assert.ok(sampled > 500, `신규 노선 물가 표본 ${sampled}`);
  // 항주로 들어가는 두 노선은 성벽이 아니라 성문(항주 동문)으로 진입한다
  for (const pair of [["hainan", "hangzhou"], ["hangzhou", "putuo"]]) {
    const g = imperialRoad.imperialRoadGeometry(pair[0], pair[1]);
    const end = g.gateEnds?.from || g.gateEnds?.to || null;
    assert.ok(end, `${g.key} 성문 접근 구간`);
    assert.match(end.gateSign, /^항주 [동서남북]문$/);
  }
});

test("sects: 정파 2문파 추가(33 → 35) · 기존 origins 24종 호환 유지 · 접선 창구 3명이 월드맵 인물과 맞는다", () => {
  const hubs = worldmap.locations.map((l: any) => l.id);
  const artIds = artsData.arts.map((a: any) => a.id);
  const itemIds = itemsData.items.map((i: any) => i.id);
  assert.deepEqual(validateSectsData(sectsData, { hubIds: hubs, artIds, itemIds }), []);
  assert.equal(sectsData.sects.length, 36, "기존 33 + Batch D 2(해남파·보타문) + Batch E 1(혈교) = 36문파");
  assert.equal(sectsData.origins.length, 24, "출신 24종 그대로 (출신 스타트는 후속 절)");
  for (const b of BATCH_D) {
    const sect = sectsData.sects.find((s: any) => s.id === b.id);
    assert.ok(sect, `${b.id} 문파`);
    assert.equal(sect.name, b.name, `${b.id} 문파 이름`);
    assert.equal(sect.faction, "jeongpa", `${b.id} 정파`);
    assert.equal(sect.homeHubId, b.id, `${b.id} 본거지`);
    assert.ok(sect.desc && sect.desc.length >= 20, `${b.id} 설명`);
    assert.ok(Array.isArray(sect.contactNameIncludes) && sect.contactNameIncludes.length === 3,
      `${b.id} 접선 창구 조건 3`);
    if (b.id === "putuo") assert.ok(sect.contactNameIncludes.some((k: string) => /방장|주지/.test(k)),
      "보타문 접선 조건에 방장/주지");
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    const contacts = loc.npcs.filter((n: any) => isSectContact(sect,
      { name: n.name, roleTitle: n.name, role: n.role }));
    assert.equal(contacts.length, 3, `${b.id} 접선 3명 전원`);
    // 대표 무공이 중급(해남=해풍보 · 보타=수월심법)
    const rep = artsData.arts.find((a: any) => a.id === sect.representativeArtId);
    assert.ok(rep && rep.sect === b.id && rep.sectStage === "mid", `${b.id} 대표 무공 = 중급`);
  }
  // 해남파는 정파 검파, 보타문은 정파 불가 — 소림·아미와 다른 축
  const hainanSect = sectsData.sects.find((s: any) => s.id === "hainan");
  assert.ok(hainanSect.desc.includes("검파") && hainanSect.desc.includes("해남도"));
  const putuoSect = sectsData.sects.find((s: any) => s.id === "putuo");
  assert.ok(putuoSect.desc.includes("불가") && putuoSect.desc.includes("보타산"));
});

test("무공: 2세력 × 입문·중급·상승 3단계 6종(133 → 139) · 기존 41클립 패밀리 100% 재사용 · 비급 6종 · 지정 스승", () => {
  const sectIds = sectsData.sects.map((s: any) => s.id);
  assert.deepEqual(validateMartialArts(artsData, { sectIds }), []);
  assert.equal(artsData.arts.length, 142, "기존 133 + Batch D 6 + Batch E 3 = 142종");
  const validPacks = new Set([...Object.keys(ANIM_PACK_FILES), "core"]);
  const items = new Map(itemsData.items.map((i: any) => [i.id, i]));
  const existingFamilies = new Set(["sword_quick", "sword_heavy", "sword_spin", "dao_cleave",
    "palm_twin", "palm_strike", "palm_claw", "kick_snap", "fist_horse_twin", "lightness_float",
    "lightness_dash", "qigong_channel", "demon_burst", "hidden_fan", "hidden_throw",
    "staff_sweep", "staff_thrust"]);
  for (const b of BATCH_D) {
    const sect = sectsData.sects.find((s: any) => s.id === b.id);
    const mine = artsData.arts.filter((a: any) => a.sect === b.id);
    assert.equal(mine.length, 3, `${b.id} 무공 3종`);
    for (const stage of ["intro", "mid", "advanced"])
      assert.ok(mine.some((a: any) => a.sectStage === stage), `${b.id} ${stage}`);
    const intro = mine.find((a: any) => a.sectStage === "intro");
    const mid = mine.find((a: any) => a.sectStage === "mid");
    const adv = mine.find((a: any) => a.sectStage === "advanced");
    assert.equal(mid.prereq, intro.id, `${b.id} 중급 선행 입문`);
    assert.equal(adv.prereq, mid.id, `${b.id} 상승 선행 중급`);
    assert.equal(sect.representativeArtId, mid.id, `${b.id} 대표 무공 = 중급`);
    assert.equal(mine.every((a: any) => a.faction === "jeongpa" && a.origin === "sect" && a.tier === "sect"),
      true, `${b.id} 진영·출처·tier`);
    // 정파 문파: 공헌 문턱 0/30/90 · 사파 신용 문턱 없음
    assert.equal(intro.requiredContribution, 0, `${b.id} 입문 공헌 0`);
    assert.equal(mid.requiredContribution, 30, `${b.id} 중급 공헌 30`);
    assert.equal(adv.requiredContribution, 90, `${b.id} 상승 공헌 90`);
    assert.equal(mine.every((a: any) => a.requiredCredit === undefined), true, `${b.id} 사파 신용 없음`);
    // 애니메이션: 기존 41클립·17패밀리만 — 새 클립 0 · dedicated 없음
    for (const a of mine) {
      assert.ok(validPacks.has(a.anim.pack), `${a.id} pack ${a.anim.pack}`);
      assert.ok(existingFamilies.has(a.anim.family), `${a.id} family ${a.anim.family} 재사용`);
      assert.ok(a.anim.timeScale > 0, `${a.id} timeScale`);
      assert.ok(!("dedicated" in a.anim), `${a.id} dedicated 없음(전용 절기 아님)`);
      // 비급 아이템 연결 — 비급은 서점에 팔지 않는다
      const manual = items.get(a.manualItem);
      assert.ok(manual, `${a.id} 비급`);
      assert.equal(manual.category, "manual");
      assert.equal(manual.effect.manual, a.id);
      assert.ok(manual.shops.length > 0 && !manual.shops.includes("book"), `${a.id} 비급 판매처`);
      assert.equal(manual.name, `${a.name} 비급`, `${a.id} 비급 이름`);
    }
    // 지정 스승: 템플릿 거점 NPC id(`${hub}_npc${i+1}`) 와 이름이 정확히 맞는다 — 입문 npc3 · 중급 npc2 · 상승 npc1
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    const expectedNpc = { intro: "3", mid: "2", advanced: "1" } as Record<string, string>;
    for (const a of mine) {
      const v = /^(.+)_npc([1-3])$/.exec(a.teacherNpcId);
      assert.ok(v && v[1] === b.id, `${a.id} 스승 id ${a.teacherNpcId}`);
      assert.equal(v![2], expectedNpc[a.sectStage], `${a.id} 스승 자리`);
      assert.equal(loc.npcs[Number(v![2]) - 1].name, a.teacherName, `${a.id} 스승 이름`);
      assert.ok(a.teacherPlace, `${a.id} 스승 장소`);
      assert.equal(a.specialTeacher, false, `${a.id} 지정 스승`);
    }
  }
  // 해남파 = 파도검(sword_quick) → 해풍보(lightness_float) → 창해비취검(sword_spin)
  const byId = (id: string) => artsData.arts.find((a: any) => a.id === id);
  assert.deepEqual([byId("hainan_wave_sword").kind, byId("hainan_wave_sword").anim.family,
    byId("hainan_wave_sword").anim.weapon], ["sword", "sword_quick", "sword"]);
  assert.deepEqual([byId("hainan_seawind_step").kind, byId("hainan_seawind_step").anim.pack,
    byId("hainan_seawind_step").anim.family], ["lightness", "anims_lightness", "lightness_float"]);
  assert.deepEqual([byId("hainan_jade_sea_sword").kind, byId("hainan_jade_sea_sword").anim.family,
    byId("hainan_jade_sea_sword").anim.weapon], ["sword", "sword_spin", "sword"]);
  // 보타문 = 연화장(palm_strike) → 수월심법(qigong_channel · energyRegen) → 관음자비장(palm_twin)
  assert.deepEqual([byId("putuo_lotus_palm").kind, byId("putuo_lotus_palm").anim.family],
    ["palm", "palm_strike"]);
  assert.deepEqual([byId("putuo_moon_qigong").kind, byId("putuo_moon_qigong").anim.pack,
    byId("putuo_moon_qigong").anim.family], ["qigong", "anims_qigong", "qigong_channel"]);
  assert.ok(byId("putuo_moon_qigong").bonusPerStage.energyRegen >= 1.0, "수월심법 energyRegen 보너스");
  assert.deepEqual([byId("putuo_guanyin_wave").kind, byId("putuo_guanyin_wave").anim.family],
    ["palm", "palm_twin"]);
  // 전체 무공도 기존 17패밀리 밖으로 나가지 않는다 (폴백 0)
  for (const a of artsData.arts)
    assert.ok(existingFamilies.has(a.anim.family), `${a.id} family ${a.anim.family} 재사용`);
  assert.equal(artsData.arts.filter((a: any) => a.anim.family === "palm_strike").length, 10,
    "palm_strike 참조 9 → 10 (보타 연화장)");
});

test("동기화·문서: data.js 내장이 JSON과 같고 레이아웃 29·프로필 29 유지 · docs/clans-batch-d.md 업그레이드 로드맵", () => {
  assert.deepEqual(gameData.WORLD_LOCATIONS, worldmap.locations, "data.js WORLD_LOCATIONS ↔ worldmap.json");
  assert.deepEqual(gameData.WORLD_ROUTES, worldmap.routes, "data.js WORLD_ROUTES ↔ worldmap.json");
  assert.deepEqual(gameData.GEOGRAPHY, geography, "data.js GEOGRAPHY ↔ geography.json");
  assert.deepEqual(WORLD_LOCATIONS, worldmap.locations, "코어 WORLD_LOCATIONS ↔ worldmap.json");
  // 레이아웃·프로필은 늘리지 않았다 (템플릿 선배치)
  assert.equal(layoutsData.layouts.length, 29, "레이아웃 29거점 유지");
  assert.deepEqual(validateHubLayouts(layoutsData, worldmap.locations.map((l: any) => l.id)), []);
  const profileFiles = readdirSync(new URL("../data/npc-profiles", import.meta.url)).filter((f) => f.endsWith(".json"));
  assert.equal(profileFiles.length, 29, "NPC 프로필 29파일 유지");
  for (const id of NEW_IDS) {
    assert.equal(layoutsData.layouts.some((l: any) => l.id === id), false, `${id} 전용 레이아웃 없음`);
    assert.equal(profileFiles.includes(`${id}.json`), false, `${id} 프로필 없음(템플릿 선배치)`);
  }
  // 문서: 2거점 id·이름·노선·문파 무공·후속 업그레이드(외해 섬 지형·뱃길·외관·VFX) 명세
  assert.ok(existsSync(new URL("../docs/clans-batch-d.md", import.meta.url)), "docs/clans-batch-d.md 존재");
  const doc = readFileSync(new URL("../docs/clans-batch-d.md", import.meta.url), "utf8");
  for (const b of BATCH_D) {
    assert.ok(doc.includes(b.id), `문서 ${b.id}`);
    assert.ok(doc.includes(b.name), `문서 ${b.name}`);
  }
  for (const kw of ["해남도", "보타산", "53거점", "35문파", "139", "100노선", "수월", "해풍",
    "외해 섬 지형", "뱃길", "VFX", "후속"])
    assert.ok(doc.includes(kw), `문서 키워드 ${kw}`);
  for (const art of ["해남 파도검", "해남 해풍보", "해남 창해비취검", "보타 연화장", "보타 수월심법", "보타 관음자비장"])
    assert.ok(doc.includes(art), `문서 무공 ${art}`);
});
