// tests/clans-batch-e.test.ts — 로드맵 27절 Batch E: 삼파전 혈교(血敎) 총단 1곳 · 문파 1 · 무공 3 · 비급 3 (2027-01-02)
// 템플릿 선배치 · 점진 업그레이드 원칙(이어서):
//   · worldmap/geography 에 혈교 총단(blood_cult, 서역 혈해·곤륜산맥 서쪽 사막 가장자리 82.0,36.2) 추가 (53 → 54)
//   · 신규 4번째 진영 faction "blood" — kind "sect" · template "magyo_fortress"(기존 어두운 요새 템플릿 폴백, 새 텍스처 0)
//   · 관도 100 → 102노선: blood_cult↔magyo_outpost(48h)·blood_cult↔border_market(60h) — 새 강 건넘 0, 물·호수 표본 0
//   · sects.json 에 혈교 1문파 추가(35 → 36, origins 24 불변) · 무공 3종(혈교 흡혈장·혈제신법·혈해광폭공) 추가(139 → 142) · 비급 3종 items 추가(308 → 311)
//   · 기존 41클립·17패밀리만 재사용(새 클립 0·dedicated 없음) · 지정 스승은 blood_cult_npc1~3(교주·대호법·수제자)
//   · 삼파전 적대: 정파↔마교↔혈교 상호 적대 + 사파↔혈교 적대 (faction-relations.ts · 코어/게임 미러 · hostility/sect-access/martial 반영)
//   · 혈교 입문·전용 레이아웃·프로필·VFX·혈제 사건은 후속 업그레이드 (docs/clans-batch-e.md)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { validateSectsData, isSectContact, joinEligibility, emptyAffiliation } from "../src/core/sects.ts";
import { validateMartialArts, opposingFactions } from "../src/core/martial.ts";
import { validateHubLayouts } from "../src/core/hub-layout.ts";
import { baseAlertStage, isBloodEnemy, encounterReaction } from "../src/core/hostility.ts";
import { isHostileFaction, isTenseFaction, factionRelation } from "../src/core/faction-relations.ts";
import { sectRelation } from "../src/core/sect-access.ts";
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
const readText = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const worldmap = read("../data/worldmap.json");
const geography = read("../data/geography.json");
const sectsData = read("../data/sects.json");
const artsData = read("../data/martial-arts.json");
const itemsData = read("../data/items.json");
const layoutsData = read("../data/hub-layouts.json");

const BATCH_E = [
  { id: "blood_cult", name: "혈교 총단", lon: 82.0, lat: 36.2, mapX: 30, mapY: 41, region: "서역 혈해" },
];
const NEW_IDS = BATCH_E.map((b) => b.id);
// Batch E 신규 2노선(혈교 총단 양방향 2개) — 기존 100노선 뒤에 덧붙인다
const NEW_ROUTES: Array<[string, string, number]> = [
  ["blood_cult", "magyo_outpost", 48],
  ["blood_cult", "border_market", 60],
];

test("worldmap: 54거점 = 기존 53 + Batch E 혈교 총단 1거점 · faction blood / kind sect / magyo_fortress 템플릿 · 좌표·지도 좌표 유효", () => {
  assert.equal(worldmap.locations.length, 54, "전 54거점");
  const locs = worldmap.locations;
  // 기존 53거점(29 + Batch A 7 + Batch B 7 + Batch C 8 + Batch D 2) 순서 보존, 혈교 총단은 맨 끝
  assert.deepEqual(locs.slice(0, 53).map((l: any) => l.id), WORLD_LOCATIONS.slice(0, 53).map((l: any) => l.id));
  assert.equal(locs[52].id, "putuo", "Batch D 끝 거점 유지");
  assert.deepEqual(locs.slice(53).map((l: any) => l.id), NEW_IDS, "Batch E 1거점 순서");
  for (const b of BATCH_E) {
    const loc = locs.find((l: any) => l.id === b.id);
    assert.ok(loc, `${b.id} 거점 존재`);
    assert.equal(loc.name, b.name, `${b.id} 이름`);
    assert.equal(loc.faction, "blood", `${b.id} 신규 4번째 진영 blood`);
    assert.equal(loc.kind, "sect", `${b.id} kind sect(기존 enum)`);
    assert.equal(loc.template, "magyo_fortress", `${b.id} 기존 어두운 요새 템플릿 선배치`);
    assert.equal(loc.region, b.region, `${b.id} 지역`);
    assert.ok(loc.desc && loc.desc.length >= 20, `${b.id} 설명`);
    assert.equal(loc.mapX, b.mapX, `${b.id} mapX`);
    assert.equal(loc.mapY, b.mapY, `${b.id} mapY`);
    assert.ok(Number.isInteger(loc.mapX) && loc.mapX >= 0 && loc.mapX <= 100, `${b.id} mapX 범위`);
    assert.ok(Number.isInteger(loc.mapY) && loc.mapY >= 0 && loc.mapY <= 100, `${b.id} mapY 범위`);
    assert.ok(loc.travelPoint && Number.isFinite(loc.travelPoint.x) && Number.isFinite(loc.travelPoint.z),
      `${b.id} travelPoint`);
    // 템플릿(mountain_sect 빌더 기반 magyo_fortress) 경계(±29m) 안에 도착 지점이 들어와야 한다
    assert.ok(Math.abs(loc.travelPoint.x) <= 27 && Math.abs(loc.travelPoint.z) <= 27,
      `${b.id} travelPoint 가 템플릿 경계 안`);
    assert.equal(loc.npcs.length, 3, `${b.id} 인물 3명(템플릿 거점 스폰 자리 3곳)`);
  }
  // 지도 좌표(mapX,mapY)는 54거점 모두 서로 겹치지 않는다
  const keys = locs.map((l: any) => `${l.mapX},${l.mapY}`);
  assert.equal(new Set(keys).size, 54, "mapX,mapY 54개 모두 다름");
  // 거점 이름·설명 — 혈교 설명 키워드(삼파전 공적)
  const blood = locs.find((l: any) => l.id === "blood_cult");
  for (const kw of ["혈해", "혈교의 총단", "피의 제사", "흡혈", "광기", "정파·사파·마교", "공적"])
    assert.ok(blood.desc.includes(kw), `혈교 총단 설명 '${kw}'`);
  // kind 는 기존 enum(LocationKind) 밖으로 나가지 않는다 — faction 만 신규 "blood"
  for (const l of locs.slice(0, 53))
    assert.ok(["village", "sect", "magyo", "sapa", "city", "seoe", "border"].includes(l.kind), `${l.id} kind 기존 enum`);
});

test("Batch E 인물: 혈교 교주·대호법·수제자 3명 · 이름 전역 고유성 · 무공 축이 대사에 드러난다", () => {
  const layoutData = read("../data/hub-layouts.json");
  const existingNames = new Set<string>();
  for (const l of worldmap.locations)
    if (!NEW_IDS.includes(l.id)) for (const n of l.npcs) existingNames.add(n.name);
  for (const l of layoutData.layouts) for (const n of l.npcs) existingNames.add(n.name);
  const profileDir = new URL("../data/npc-profiles", import.meta.url);
  for (const f of readdirSync(profileDir).filter((x) => x.endsWith(".json")))
    for (const p of read(`../data/npc-profiles/${f}`).profiles) existingNames.add(p.name);

  const loc = worldmap.locations.find((l: any) => l.id === "blood_cult");
  assert.ok(loc.npcs[0].name.includes("교주"), "혈교 수장 = 교주");
  assert.ok(loc.npcs[1].name.includes("대호법"), "혈교 2인자 = 대호법");
  assert.ok(loc.npcs[2].name.includes("수제자"), "혈교 3인 = 수제자");
  const newNames: string[] = [];
  for (const n of loc.npcs) {
    assert.ok(n.name && n.line && n.role, `${n.name} NPC 필드`);
    assert.equal(n.role, "martial", `${n.name} 무인 역할`);
    assert.ok(n.line.length >= 20, `${n.name} 대사`);
    assert.equal(existingNames.has(n.name), false, `${n.name}: 기존 이름과 충돌`);
    newNames.push(n.name);
  }
  assert.equal(new Set(newNames).size, 3, "신규 이름 3개 서로 다름");
  // 개인 이름(성명 부분)도 기존 월드맵·레이아웃·프로필 인물과 겹치지 않는다
  for (const p of ["위천혈", "강혈수", "백혈아"]) {
    for (const n of existingNames)
      assert.equal(n.includes(p), false, `${p}: 기존 이름 ${n} 과 겹침`);
  }
  // 대사에 문파의 무공 축과 삼파전 적대가 드러난다
  const all = [loc.desc, ...loc.npcs.map((n: any) => n.line)].join(" ");
  for (const kw of ["혈교 흡혈장", "혈제신법", "혈해광폭공", "혈해"])
    assert.ok(all.includes(kw), `혈교 키워드 '${kw}'`);
  assert.ok(loc.npcs[0].line.includes("정파") && loc.npcs[0].line.includes("마교") && loc.npcs[0].line.includes("사파"),
    "교주 대사가 정파·마교·사파를 모두 제물로 삼는다");
});

test("geography: Batch E 혈교 총단이 실제 위경도·마른 지면(중심·도착)·곤륜산맥 지형을 갖고, 간격 유지", () => {
  assert.equal(GEOGRAPHY.hubs.length, 54, "코어 지리 54거점");
  assert.deepEqual(geography, JSON.parse(JSON.stringify(GEOGRAPHY)), "geography.json ↔ 코어 동기화");
  for (const b of BATCH_E) {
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
  const bc = hubGeo("blood_cult")!;
  // 서역 — 천마신교 본산(84.0)·혈운관(87.2)·곤륜(92.0)보다 서쪽, 황하(경도 96~) 서쪽이라 강 건넘 0
  assert.ok(bc.lon < hubGeo("magyo_hq")!.lon, "혈교 총단은 천마신교보다 서쪽");
  assert.ok(bc.lon < 96, "황하 서쪽(서역 사막·곤륜산맥 자락)");
  const t = terrainAt(bc.lon, bc.lat);
  assert.equal(t.terrain, "mountain", "혈교 총단 지형 = 산지(곤륜산맥 자락)");
  assert.equal(t.regionName, "곤륜산맥", "혈교 총단 권역 = 곤륜산맥");
  // data.js 내장 지리 동기화
  const gd = gameData.GEOGRAPHY.hubs.find((h: any) => h.id === "blood_cult");
  assert.ok(gd && gd.lat === 36.2, "data.js 내장 지리 혈교 총단");
  // 중심 간격 640m 이상 · 도착 반경 간격 150m 이상 (기존 규칙 그대로)
  let minCenter = Infinity, minGap = Infinity, nearest = "";
  for (let i = 0; i < geography.hubs.length; i++)
    for (let j = i + 1; j < geography.hubs.length; j++) {
      const a = geography.hubs[i], b = geography.hubs[j];
      const pa = hubWorldPos(a.id)!, pb = hubWorldPos(b.id)!;
      const d = Math.hypot(pa.x - pb.x, pa.z - pb.z);
      if (d < minCenter) { minCenter = d; nearest = `${a.id}-${b.id}`; }
      minGap = Math.min(minGap, d - hubArrivalRadius(a.id) - hubArrivalRadius(b.id));
    }
  assert.ok(minCenter > 640, `가장 가까운 거점 중심 거리 ${Math.round(minCenter)}m (${nearest})`);
  assert.ok(minGap > 150, `도착 반경 최소 간격 ${Math.round(minGap)}m`);
  // 혈교 총단에서 가장 가까운 거점은 천마신교 본산 — 서역 삼파전 구도
  const pw = hubWorldPos("blood_cult")!;
  let nearId = "", nearD = Infinity;
  for (const h of geography.hubs) {
    if (h.id === "blood_cult") continue;
    const q = hubWorldPos(h.id)!;
    const d = Math.hypot(pw.x - q.x, pw.z - q.z);
    if (d < nearD) { nearD = d; nearId = h.id; }
  }
  assert.equal(nearId, "magyo_hq", "혈교 총단 최근접 거점 = 천마신교 본산");
});

test("관도: 100 → 102노선 · 혈교 총단 양방향 2개 · 기존 100노선 불변 · 새 강 건넘 0 · 물·호수 표본 0 · 곡선 한계 안", () => {
  assert.equal(WORLD_ROUTES.length, worldmap.routes.length, "data/worldmap.json ↔ 코어 노선");
  assert.deepEqual(worldmap.routes, WORLD_ROUTES, "노선 동일");
  assert.equal(worldmap.routes.length, 102, "기존 100 + Batch E 2 = 102노선");
  assert.equal(WORLD_LOCATIONS.length, 54, "코어 54거점");
  const ids = new Set(worldmap.locations.map((l: any) => l.id));
  for (const r of worldmap.routes) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `노선 끝 ${r.from}-${r.to}`);
    assert.ok(r.from !== r.to && r.hours > 0, `노선 ${r.from}-${r.to} 시간`);
  }
  assert.equal(new Set(worldmap.routes.map((r: any) => [r.from, r.to].sort().join("|"))).size, 102,
    "노선 102쌍 모두 다름");
  // 기존 100노선은 그대로, 100..101이 정확히 Batch E 2노선
  const tail = worldmap.routes.slice(100).map((r: any) => [r.from, r.to, r.hours]);
  assert.deepEqual(tail, NEW_ROUTES, "기존 100노선 뒤에 Batch E 2노선만 추가");
  const key = (r: any) => [r.from, r.to].sort().join("|");
  const oldKeys = new Set(worldmap.routes.slice(0, 100).map(key));
  for (const [a, b] of [["magyo_hq", "magyo_outpost"], ["magyo_outpost", "border_market"],
    ["border_market", "kunlun"], ["hainan", "nanman"], ["putuo", "hangzhou"]])
    assert.ok(oldKeys.has(key({ from: a, to: b })), `기존 노선 ${a}-${b} 유지`);
  const deg = worldmap.routes.filter((r: any) => r.from === "blood_cult" || r.to === "blood_cult").length;
  assert.equal(deg, 2, `blood_cult 관도 연결 ${deg}개 (양방향 2개)`);
  // 마교(혈운관) 쪽과 정파·사파가 오가는 접경 시장(황사진) 쪽 양 갈래 — 삼파전 접근로
  assert.ok(worldmap.routes.some((r: any) => key(r) === "blood_cult|magyo_outpost"), "혈운관 전선 노선");
  assert.ok(worldmap.routes.some((r: any) => key(r) === "blood_cult|border_market"), "황사진 접경 시장 노선");
  // 객잔 마을에서 54거점 전부 도달 · 혈교 총단 경로는 서역 관문(곤륜·황사진)을 지난다
  for (const loc of WORLD_LOCATIONS) {
    const route = findRoute("inn_village", loc.id);
    assert.ok(route, `도달 불가 ${loc.id}`);
    assert.equal(route!.path[route!.path.length - 1], loc.id);
  }
  const toBlood = findRoute("inn_village", "blood_cult")!;
  assert.equal(toBlood.path[toBlood.path.length - 1], "blood_cult");
  assert.ok(toBlood.path.includes("border_market") || toBlood.path.includes("kunlun"), "서역 관문 경유");
  // 새 강 건넘 0 — 직선 관도 다리(20곳)와 추가 다리(15곳) 수가 그대로다
  assert.equal(gameData.bridgePoints().length, 20, "직선 관도 강 건넘 다리 20곳 유지");
  assert.equal(wildTerrain.extraBridgePoints().length, 15, "굽은 관도 추가 다리 15곳 유지");
  // 신규 2노선의 굽은 관도 중심선 표본에 물(강·호수)에 닿는 지점이 0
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
  assert.equal(checked, 2, "신규 노선 2개 곡선 검사");
  assert.ok(sampled > 500, `신규 노선 물가 표본 ${sampled}`);
});

test("sects: 혈교 1문파 추가(35 → 36) · faction blood · 기존 origins 24종 호환 유지 · 접선 창구 3명이 월드맵 인물과 맞는다", () => {
  const hubs = worldmap.locations.map((l: any) => l.id);
  const artIds = artsData.arts.map((a: any) => a.id);
  const itemIds = itemsData.items.map((i: any) => i.id);
  assert.deepEqual(validateSectsData(sectsData, { hubIds: hubs, artIds, itemIds }), []);
  assert.equal(sectsData.sects.length, 36, "기존 35 + Batch E 1(혈교) = 36문파");
  assert.equal(sectsData.origins.length, 24, "출신 24종 그대로 (출신 스타트는 후속 절)");
  const sect = sectsData.sects.find((s: any) => s.id === "blood_cult");
  assert.ok(sect, "blood_cult 문파");
  assert.equal(sect.name, "혈교", "문파 이름");
  assert.equal(sect.faction, "blood", "문파 진영 = blood");
  assert.equal(sect.homeHubId, "blood_cult", "본거지");
  assert.equal(sect.desc, "피의 제사와 흡혈로 광기를 숭배하는 극단 사교. 정파·사파·마교 모두가 공적으로 삼는 피의 집단이다.", "설명(사용자 명세)");
  assert.ok(Array.isArray(sect.contactNameIncludes) && sect.contactNameIncludes.length === 3,
    "접선 창구 조건 3");
  const loc = worldmap.locations.find((l: any) => l.id === "blood_cult");
  const contacts = loc.npcs.filter((n: any) => isSectContact(sect,
    { name: n.name, roleTitle: n.name, role: n.role }));
  assert.equal(contacts.length, 3, "접선 3명 전원(교주·대호법·수제자)");
  assert.equal(contacts.map((n: any) => n.name).join(" "), loc.npcs.map((n: any) => n.name).join(" "),
    "월드맵 인물 순서와 일치(교주·대호법·수제자)");
  // 대표 무공이 중급(혈제신법)
  const rep = artsData.arts.find((a: any) => a.id === sect.representativeArtId);
  assert.ok(rep && rep.sect === "blood_cult" && rep.sectStage === "mid", "대표 무공 = 중급(혈제신법)");
  // 혈교는 삼파전의 공적 — 플레이어 입문은 어떤 진영(낭인 포함)도 거부된다(세이브 진영 확장 전까지 후속 절)
  for (const f of ["jeongpa", "sapa", "magyo", "nangin"]) {
    const e = joinEligibility(emptyAffiliation(), sect, { faction: f as any, standing: 0, credit: 20, sectGrudge: 0 });
    assert.equal(e.ok, false, `${f} 혈교 입문 거부`);
    assert.ok(e.reason.includes("혈교"), `${f} 거부 사유에 혈교 명시`);
  }
  // 기존 진영 입문 규칙은 그대로 (정파 낭인 입문 가능 · 정파↔마교 거부)
  const shaolin = sectsData.sects.find((s: any) => s.id === "shaolin");
  const magyo = sectsData.sects.find((s: any) => s.id === "magyo");
  assert.equal(joinEligibility(emptyAffiliation(), shaolin, { faction: "nangin", standing: 20, credit: 20, sectGrudge: 0 }).ok, true);
  assert.equal(joinEligibility(emptyAffiliation(), magyo, { faction: "jeongpa", standing: 20, credit: 20, sectGrudge: 0 }).ok, false);
});

test("무공: 혈교 3종(입문·중급·상승, 139 → 142) · 기존 41클립 패밀리 100% 재사용 · 비급 3종(308 → 311) · 지정 스승", () => {
  const sectIds = sectsData.sects.map((s: any) => s.id);
  assert.deepEqual(validateMartialArts(artsData, { sectIds }), []);
  assert.equal(artsData.arts.length, 142, "기존 139 + Batch E 3 = 142종");
  assert.equal(itemsData.items.length, 311, "기존 308 + 혈교 비급 3 = 311종");
  const validPacks = new Set([...Object.keys(ANIM_PACK_FILES), "core"]);
  const items = new Map(itemsData.items.map((i: any) => [i.id, i]));
  const existingFamilies = new Set(["sword_quick", "sword_heavy", "sword_spin", "dao_cleave",
    "palm_twin", "palm_strike", "palm_claw", "kick_snap", "fist_horse_twin", "lightness_float",
    "lightness_dash", "qigong_channel", "demon_burst", "hidden_fan", "hidden_throw",
    "staff_sweep", "staff_thrust"]);
  const mine = artsData.arts.filter((a: any) => a.sect === "blood_cult");
  assert.equal(mine.length, 3, "혈교 무공 3종");
  for (const stage of ["intro", "mid", "advanced"])
    assert.ok(mine.some((a: any) => a.sectStage === stage), `혈교 ${stage}`);
  const intro = mine.find((a: any) => a.sectStage === "intro");
  const mid = mine.find((a: any) => a.sectStage === "mid");
  const adv = mine.find((a: any) => a.sectStage === "advanced");
  assert.equal(mid.prereq, intro.id, "중급 선행 입문");
  assert.equal(adv.prereq, mid.id, "상승 선행 중급");
  const sect = sectsData.sects.find((s: any) => s.id === "blood_cult");
  assert.equal(sect.representativeArtId, mid.id, "대표 무공 = 중급");
  assert.equal(mine.every((a: any) => a.faction === "blood" && a.origin === "sect" && a.tier === "sect"),
    true, "혈교 진영·출처·tier");
  // 공헌 문턱 0/30/90 · 지위 0/1/2 · 사파 신용 없음 (정파·마교처럼 공헌으로 연다)
  assert.deepEqual(mine.map((a: any) => a.requiredContribution), [0, 30, 90], "공헌 문턱 0/30/90");
  assert.deepEqual(mine.map((a: any) => a.requiredRank), [0, 1, 2], "지위 0/1/2");
  assert.equal(mine.every((a: any) => a.requiredCredit === undefined), true, "사파 신용 문턱 없음");
  // 애니메이션: 기존 41클립·17패밀리만 — 새 클립 0 · dedicated 없음 · 폴백 0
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
    // 단위어 없는 깔끔한 이름(사용자 명세 3종 그대로)
    assert.ok(["혈교 흡혈장", "혈제신법", "혈해광폭공"].includes(a.name), `${a.id} 이름 ${a.name}`);
  }
  // 지정 스승: 템플릿 거점 NPC id(`${hub}_npc${i+1}`) 와 이름이 정확히 맞는다 — 입문 npc3 · 중급 npc2 · 상승 npc1
  const loc = worldmap.locations.find((l: any) => l.id === "blood_cult");
  const expectedNpc = { intro: "3", mid: "2", advanced: "1" } as Record<string, string>;
  for (const a of mine) {
    const v = /^(.+)_npc([1-3])$/.exec(a.teacherNpcId);
    assert.ok(v && v[1] === "blood_cult", `${a.id} 스승 id ${a.teacherNpcId}`);
    assert.equal(v![2], expectedNpc[a.sectStage], `${a.id} 스승 자리`);
    assert.equal(loc.npcs[Number(v![2]) - 1].name, a.teacherName, `${a.id} 스승 이름`);
    assert.ok(a.teacherPlace, `${a.id} 스승 장소`);
    assert.equal(a.specialTeacher, false, `${a.id} 지정 스승`);
  }
  // 혈교 흡혈장(palm_claw) → 혈제신법(lightness_dash) → 혈해광폭공(demon_burst)
  const byId = (id: string) => artsData.arts.find((a: any) => a.id === id);
  assert.equal(byId("blood_siphon_palm").name, "혈교 흡혈장");
  assert.deepEqual([byId("blood_siphon_palm").kind, byId("blood_siphon_palm").sectStage,
    byId("blood_siphon_palm").anim.pack, byId("blood_siphon_palm").anim.family],
    ["palm", "intro", "anims_palm", "palm_claw"]);
  assert.equal(byId("blood_sacrifice_step").name, "혈제신법");
  assert.deepEqual([byId("blood_sacrifice_step").kind, byId("blood_sacrifice_step").sectStage,
    byId("blood_sacrifice_step").anim.pack, byId("blood_sacrifice_step").anim.family],
    ["lightness", "mid", "anims_lightness", "lightness_dash"]);
  assert.equal(byId("blood_sea_frenzy").name, "혈해광폭공");
  assert.deepEqual([byId("blood_sea_frenzy").kind, byId("blood_sea_frenzy").sectStage,
    byId("blood_sea_frenzy").anim.pack, byId("blood_sea_frenzy").anim.family],
    ["demon", "advanced", "anims_qigong", "demon_burst"]);
  // 전체 무공도 기존 17패밀리 밖으로 나가지 않는다 (폴백 0)
  for (const a of artsData.arts)
    assert.ok(existingFamilies.has(a.anim.family), `${a.id} family ${a.anim.family} 재사용`);
  // 혈교 전용 절기(새 클립·새 팩) 없음 — 41클립 그대로
  assert.equal(new Set(artsData.arts.map((a: any) => a.anim.family)).size, 17, "패밀리 17종 그대로");
  // 2027-01-02 AI Studio P2 전용 6종 클립 도착으로 dedicated: true 9종 → 15종 (혈교 3종은 dedicated 없음 그대로)
  assert.equal(artsData.arts.filter((a: any) => a.anim.dedicated).length, 15, "전용 절기 15종(기존 9 + AI Studio P2 6)");
});

test("삼파전 적대: 정파·마교·혈교 상호 적대 + 사파↔혈교 적대 · 정↔사 기존 규칙 유지 · 런타임 판정·미러", () => {
  // 순수 헬퍼 — 원수 쌍 대칭
  for (const [a, b] of [["jeongpa", "magyo"], ["jeongpa", "blood"], ["magyo", "blood"], ["sapa", "blood"]]) {
    assert.equal(isHostileFaction(a, b), true, `${a}↔${b} 적대`);
    assert.equal(isHostileFaction(b, a), true, `${b}↔${a} 적대(대칭)`);
    assert.equal(factionRelation(a, b), "hostile", `${a}↔${b} relation hostile`);
  }
  // 같은 진영·중립·세외·낭인은 적대가 아니다
  for (const f of ["jeongpa", "sapa", "magyo", "blood"])
    assert.equal(isHostileFaction(f, f), false, `${f} 같은 진영`);
  for (const f of ["neutral", "seoe", "nangin"])
    for (const g of ["jeongpa", "sapa", "magyo", "blood", "neutral", "nangin"])
      assert.equal(isHostileFaction(f, g), false, `${f}-${g} 적대 아님`);
  // 기존 규칙 유지: 정파↔사파·마교↔사파는 '긴장'(막고 경계)이지 즉시 적대가 아니다
  for (const [a, b] of [["jeongpa", "sapa"], ["magyo", "sapa"]]) {
    assert.equal(isHostileFaction(a, b), false, `${a}↔${b} 즉시 적대 아님(기존 규칙)`);
    assert.equal(isTenseFaction(a, b), true, `${a}↔${b} 긴장`);
    assert.equal(factionRelation(a, b), "tense", `${a}↔${b} relation tense`);
  }
  // hostility 코어: 혈교 총단(sect)에 정파·마교·사파는 발견 즉시 적대(3), 위장하면 경계(1)
  const alertBase = { hubFaction: "blood", hubKind: "sect", standing: 0, credit: 20,
    disguised: false, sectGrudge: 0, alliedGrudge: 0, knownCriminal: false };
  for (const pf of ["jeongpa", "sapa", "magyo"] as const) {
    assert.equal(baseAlertStage({ ...alertBase, playerFaction: pf }), 3, `${pf} 혈교 총단 적대(3)`);
    assert.equal(baseAlertStage({ ...alertBase, playerFaction: pf, disguised: true }), 1, `${pf} 위장 시 경계(1)`);
    assert.equal(isBloodEnemy(pf, "blood"), true, `isBloodEnemy(${pf}, blood)`);
    assert.equal(encounterReaction({ playerFaction: pf, npcFaction: "blood", context: "home",
      disguised: false, standing: 0 }), "attack", `${pf} 혈교 교도 조우 = attack`);
    assert.equal(encounterReaction({ playerFaction: pf, npcFaction: "blood", context: "home",
      disguised: true, standing: 0 }), "watch", `${pf} 위장 조우 = watch`);
  }
  // 낭인은 혈교의 원수가 아니다 — 경계(1), 악명 높으면 경고(2)
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin" }), 1, "낭인 혈교 총단 경계(1)");
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", standing: -60 }), 2, "낭인 악명 -60 경고(2)");
  assert.equal(isBloodEnemy("nangin", "blood"), false, "낭인은 혈교 원수 아님");
  // 기존 정↔마 원수 규칙 유지
  assert.equal(isBloodEnemy("magyo", "jeongpa") && isBloodEnemy("jeongpa", "magyo"), true, "정↔마 원수 유지");
  assert.equal(isBloodEnemy("sapa", "jeongpa") || isBloodEnemy("magyo", "sapa"), false, "기존 사파 관계 유지");
  // 혈교 본거지 적대 소문·원한은 진영 원한이 아니라 문파 원한으로만 쌓인다(회귀 확인용 기본값)
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa", sectGrudge: 30 }), 2, "원한 30 경고");
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa", sectGrudge: 60 }), 3, "원한 60 적대");
  // sect-access 관계 판정: 혈교 문파(hubFaction blood)에 정파·마교·사파는 blood_enemy
  const relBase = { isMember: false, hubFaction: "blood", tier: "outer", hasPermit: false, sectGrudge: 0 } as any;
  for (const pf of ["jeongpa", "sapa", "magyo"]) {
    assert.equal(sectRelation({ ...relBase, playerFaction: pf, disguised: false }),
      "blood_enemy", `${pf} → blood sectRelation`);
    assert.equal(sectRelation({ ...relBase, playerFaction: pf, disguised: true }),
      "outsider", `${pf} 위장 → outsider`);
  }
  // 전수 거부(opposingFactions) — 혈교 무공은 정파·마교·사파가 스승에게 정당하게 배울 수 없다
  for (const pf of ["jeongpa", "sapa", "magyo"])
    assert.equal(opposingFactions(pf, "blood"), true, `${pf}↔blood 전수 거부`);
  assert.equal(opposingFactions("jeongpa", "magyo"), true, "정↔마 전수 거부 유지");
  assert.equal(opposingFactions("jeongpa", "sapa"), false, "정↔사 기존 규칙 유지");
  // 게임 미러(src/game/hostility.js·sect-access.js·martial.js)도 같은 원수 쌍을 갖는다(정적 패리티)
  const gHost = readText("../src/game/hostility.js");
  const gAccess = readText("../src/game/sect-access.js");
  const gMartial = readText("../src/game/martial.js");
  for (const src of [gHost, gAccess]) {
    assert.ok(src.includes('pf === "sapa" && hf === "blood"') && src.includes('pf === "blood" && hf === "sapa"'),
      "게임 미러에 사파↔혈교 원수 쌍");
    assert.ok(src.includes('pf === "jeongpa" && hf === "blood"') && src.includes('pf === "magyo" && hf === "blood"'),
      "게임 미러에 정파·마교↔혈교 원수 쌍");
  }
  assert.ok(gHost.includes('hf === "blood"') && gHost.includes("혈교의 제단이다"), "게임 hostility 혈교 분기·대사");
  assert.ok(gMartial.includes('a === "sapa" && b === "blood"'), "게임 martial opposingFactions 혈교");
  // 게임 behavior.js 혈교 진영 성향·진영 판정 포함
  const gBehavior = readText("../src/game/behavior.js");
  assert.ok(gBehavior.includes("blood: { bravery") && gBehavior.includes('["jeongpa", "sapa", "magyo", "blood"]'),
    "게임 behavior 혈교 진영 성향·NPC 진영 판정");
});

test("동기화·문서: data.js 내장이 JSON과 같고 레이아웃 29·프로필 29 유지 · docs/clans-batch-e.md · ?v= 하드코딩 0", () => {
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
  // data.js 내장 사본: 아이템 311 · 무공 142 · 문파 36 (tools/embed-* 동기화)
  assert.equal(gameData.ITEMS_EMBEDDED.items.length, 311, "ITEMS_EMBEDDED 311");
  assert.equal(gameData.MARTIAL_EMBEDDED.arts.length, 142, "MARTIAL_EMBEDDED 142");
  assert.equal(gameData.SECTS_EMBEDDED.sects.length, 36, "SECTS_EMBEDDED 36");
  assert.ok(gameData.ITEMS_EMBEDDED.items.some((i: any) => i.id === "manual_blood_siphon_palm"), "혈교 비급 내장");
  assert.ok(gameData.MARTIAL_EMBEDDED.arts.some((a: any) => a.id === "blood_sea_frenzy"), "혈교 무공 내장");
  // 문서: docs/clans-batch-e.md — 4대 축·차별화·후속 로드맵
  assert.ok(existsSync(new URL("../docs/clans-batch-e.md", import.meta.url)), "docs/clans-batch-e.md 존재");
  const doc = readText("../docs/clans-batch-e.md");
  for (const kw of ["blood_cult", "혈교 총단", "54거점", "102노선", "36문파", "142", "311",
    "삼파전", "사파", "혈해", "magyo", "차별화", "후속", "혈제", "토벌전", "VFX"]) {
    assert.ok(doc.includes(kw), `문서 키워드 ${kw}`);
  }
  for (const art of ["혈교 흡혈장", "혈제신법", "혈해광폭공"])
    assert.ok(doc.includes(art), `문서 무공 ${art}`);
  // ?v= 하드코딩 0 (배포 시 자동 주입)
  for (const rel of ["../src/game/data.js", "../src/game/map.js", "../src/game/hostility.js", "../index.html"]) {
    const txt = readText(rel);
    assert.equal(/\?v=\d/.test(txt), false, `${rel} ?v= 하드코딩 0`);
  }
});
