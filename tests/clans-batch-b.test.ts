// tests/clans-batch-b.test.ts — 로드맵 21절 Batch B: 칠대·팔대세가 · 오악검파 7거점 (2027-01-02)
// 템플릿 선배치 · 점진 업그레이드 원칙(이어서):
//   · worldmap/geography 에 신규 독립 거점 7곳(산동악가·진주언가·서문세가·태산파·형산파·항산파·숭산검파)을 추가 (36 → 43)
//   · 관도는 기존 66노선을 그대로 두고 14노선을 더해 80노선 — 신규 7거점 모두 양방향 2개, 새 강 건넘 0
//   · sects.json 에 정파 7문파 추가(26 → 33), 기존 origins 24종 무변경
//   · 무공 21종(7세력 × 입문·중급·상승) — 기존 41클립·17패밀리만 재사용, 새 클립 0·dedicated 없음
//   · 숭산검파는 하남 숭산 남록(중악)으로, 기존 숭산 소림사와 위경도·mapX,mapY를 충분히 분리
//   · 전용 레이아웃·NPC 프로필·성씨/인구 전면 재설계는 Batch C 이후 일괄 (docs/clans-batch-b.md)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSectsData, isSectContact } from "../src/core/sects.ts";
import { validateMartialArts } from "../src/core/martial.ts";
import { validateHubLayouts } from "../src/core/hub-layout.ts";
import { ANIM_PACK_FILES } from "../src/game/martial-anim.js";
import {
  GEOGRAPHY, hubGeo, hubWorldPos, nearestRiver, hubArrivalRadius,
} from "../src/core/geography.ts";
import { WORLD_LOCATIONS, WORLD_ROUTES, findRoute } from "../src/core/worldmap.ts";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const gameData = await import("../src/game/data.js") as any;
const wildTerrain = await import("../src/game/wild-terrain.js") as any;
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

// id / 성씨 / 진영 / 대표 한자 별호 — 기존 36거점과 겹치지 않는 새 독립 거점
const BATCH_B: Array<{ id: string; name: string; surname?: string; faction: string; seed: string; rankTitle: string }> = [
  { id: "yue", name: "산동악가", surname: "악", faction: "jeongpa", seed: "악", rankTitle: "가주" },
  { id: "yan", name: "진주언가", surname: "언", faction: "jeongpa", seed: "언", rankTitle: "가주" },
  { id: "ximen", name: "서문세가", surname: "서문", faction: "jeongpa", seed: "서문", rankTitle: "가주" },
  { id: "taishan", name: "태산파", faction: "jeongpa", seed: "태산", rankTitle: "장문인" },
  { id: "hengshan_s", name: "형산파", faction: "jeongpa", seed: "형산", rankTitle: "장문인" },
  { id: "hengshan_n", name: "항산파", faction: "jeongpa", seed: "항산", rankTitle: "장문인" },
  { id: "songshan_sword", name: "숭산검파", faction: "jeongpa", seed: "숭산검", rankTitle: "장문인" },
];
const NEW_IDS = BATCH_B.map((b) => b.id);
const OLD_IDS_A = ["inn_village", "shaolin", "wudang", "huashan", "emei", "kunlun",
  "kongtong", "qingcheng", "diancang", "gaebang", "magyo_hq", "magyo_outpost",
  "border_market", "nokrim", "heukdo", "surochae", "hangzhou", "xian", "luoyang",
  "kaifeng", "chengdu", "suzhou", "nanman", "bukhae", "yangzhou", "nanjing",
  "wuhan", "chongqing", "jinan"];
const BATCH_A_IDS = ["namgung", "peng", "zhuge", "murong", "huangbo", "mandok", "sima"];
// Batch B 신규 14노선(양방향 2개씩) — 기존 66노선 뒤에 덧붙인다
const NEW_ROUTES: Array<[string, string, number]> = [
  ["yue", "jinan", 12], ["yue", "huangbo", 24],
  ["taishan", "jinan", 12], ["taishan", "yue", 12],
  ["ximen", "xian", 24], ["ximen", "luoyang", 24],
  ["songshan_sword", "shaolin", 12], ["songshan_sword", "luoyang", 18],
  ["hengshan_s", "wuhan", 24], ["hengshan_s", "chongqing", 60],
  ["hengshan_n", "nokrim", 24], ["hengshan_n", "peng", 36],
  ["yan", "kunlun", 96], ["yan", "border_market", 120],
];

test("worldmap: 53거점 = 기존 36 + Batch B 7 + Batch C 8 + Batch D 2거점 · 필드·템플릿·좌표 유효 · 숭산검파는 소림사와 분리", () => {
  // 2027-01-02 Batch C(식객 장원 6곳·흑점 2곳)가 뒤에 8곳을 더해 43 → 51
  // 2027-01-02 Batch D(해남파·보타문)가 뒤에 2곳을 더해 51 → 53 · Batch E(혈교 총단)가 53 → 54
  assert.equal(worldmap.locations.length, 54, "전 54거점");
  const locs = worldmap.locations;
  assert.deepEqual(locs.slice(0, 29).map((l: any) => l.id), OLD_IDS_A, "기존 29거점 순서 보존");
  assert.deepEqual(locs.slice(29, 36).map((l: any) => l.id), BATCH_A_IDS, "Batch A 7거점 순서 보존");
  for (const b of BATCH_B) {
    const loc = locs.find((l: any) => l.id === b.id);
    assert.ok(loc, `${b.id} 거점 존재`);
    assert.equal(loc.name, b.name, `${b.id} 이름`);
    assert.equal(loc.faction, b.faction, `${b.id} 진영`);
    assert.equal(loc.kind, "sect", `${b.id} kind`);
    assert.equal(loc.template, "mountain_sect", `${b.id} 템플릿 선배치`);
    assert.ok(loc.region && loc.desc, `${b.id} 지역·설명`);
    assert.ok(Number.isInteger(loc.mapX) && loc.mapX >= 0 && loc.mapX <= 100, `${b.id} mapX`);
    assert.ok(Number.isInteger(loc.mapY) && loc.mapY >= 0 && loc.mapY <= 100, `${b.id} mapY`);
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
  // 숭산검파(중악)는 기존 숭산 소림사와 위경도·mapX,mapY 모두 명확히 분리된다
  const shaolin = locs.find((l: any) => l.id === "shaolin");
  const songshan = locs.find((l: any) => l.id === "songshan_sword");
  assert.equal(shaolin.mapX, songshan.mapX, "숭산 두 산문은 같은 경도선(숭산)에 선다");
  assert.ok(songshan.mapY - shaolin.mapY >= 3, `숭산검파 mapY 분리 ${songshan.mapY} vs 소림사 ${shaolin.mapY}`);
  const gs = hubGeo("shaolin")!, gq = hubGeo("songshan_sword")!;
  const dShaolin = Math.hypot((gs.lon - gq.lon) * 1008, (gs.lat - gq.lat) * 1008);
  assert.ok(dShaolin > 640, `숭산검파↔소림사 중심 거리 ${Math.round(dShaolin)}m > 640m`);
  // 거점 이름·설명 길이
  for (const l of locs) assert.ok(l.name.length >= 2 && l.desc.length >= 10, l.id);
});

test("Batch B 인물: 성씨(악·언·서문)가 세가 이름에 들어가고, 가주/장문인·장로·수제자 직함을 갖춘다", () => {
  for (const b of BATCH_B) {
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    for (const n of loc.npcs) {
      assert.ok(n.name && n.line && n.role, `${b.id} NPC 필드`);
      if (b.surname) assert.ok(n.name.includes(b.surname), `${b.id} ${n.name}: ${b.surname} 성씨`);
      assert.equal(n.role, "martial", `${b.id} ${n.name} 정파 무인 역할`);
      assert.ok(n.line.length >= 8, `${b.id} ${n.name} 대사`);
    }
    // 가주/장문인 · 장로 · 수제자 직함이 순서대로 있다
    assert.ok(loc.npcs[0].name.includes(b.rankTitle), `${b.id} ${b.rankTitle} 수장`);
    assert.ok(loc.npcs[1].name.includes("장로"), `${b.id} 장로`);
    assert.ok(loc.npcs[2].name.includes("수제자"), `${b.id} 수제자`);
    // 서로 다른 인물 3명
    assert.equal(new Set(loc.npcs.map((n: any) => n.name)).size, 3, `${b.id} NPC 이름 3개 서로 다름`);
  }
});

test("geography: Batch B 7거점이 실제 위경도·마른 지면을 갖고, 다른 거점과 간격을 지킨다", () => {
  // Batch C 8거점 추가로 43 → 51 · Batch D 2거점 추가로 51 → 53 · Batch E 1거점 추가로 53 → 54
  assert.equal(GEOGRAPHY.hubs.length, 54, "코어 지리 54거점");
  assert.deepEqual(geography, JSON.parse(JSON.stringify(GEOGRAPHY)), "geography.json ↔ 코어 동기화");
  for (const b of BATCH_B) {
    const h = geography.hubs.find((x: any) => x.id === b.id);
    assert.ok(h, `${b.id} 지리 좌표`);
    assert.ok(Number.isFinite(h.lon) && h.lon > 70 && h.lon < 135, `${b.id} lon`);
    assert.ok(Number.isFinite(h.lat) && h.lat > 15 && h.lat < 55, `${b.id} lat`);
    assert.ok(hubGeo(b.id), `${b.id} 코어 허브`);
    assert.ok(hubWorldPos(b.id), `${b.id} 월드 좌표`);
    // 도착 지점이 강·호수 위가 아니다 (마른 지면, 강둑 여유 30m 이상)
    const r = nearestRiver(h.lon, h.lat);
    assert.equal(r.inWater, false, `${b.id} 강 위에 있지 않다`);
    assert.ok(r.distMeters > r.river.widthMeters / 2 + 30, `${b.id} 강둑에서 여유`);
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

test("관도: 66 → 80 → 96 → 100노선 · 신규 7거점 모두 양방향 2개 · 기존 66노선 불변 · 새 강 건넘 0", () => {
  assert.equal(WORLD_ROUTES.length, worldmap.routes.length, "data/worldmap.json ↔ 코어 노선");
  assert.deepEqual(worldmap.routes, WORLD_ROUTES, "노선 동일");
  // 2027-01-02 Batch C가 뒤에 16노선(8거점 × 2)을 더해 80 → 96, Batch D가 4노선(2거점 × 2)을 더해 96 → 100, Batch E가 2노선을 더해 100 → 102
  assert.equal(worldmap.routes.length, 102, "기존 66 + Batch B 14 + Batch C 16 + Batch D 4 + Batch E 2 = 102노선");
  assert.equal(WORLD_LOCATIONS.length, 54, "코어 54거점");
  const ids = new Set(worldmap.locations.map((l: any) => l.id));
  for (const r of worldmap.routes) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `노선 끝 ${r.from}-${r.to}`);
    assert.ok(r.from !== r.to && r.hours > 0, `노선 ${r.from}-${r.to} 시간`);
  }
  // 노선 쌍 중복 없음
  assert.equal(new Set(worldmap.routes.map((r: any) => [r.from, r.to].sort().join("|"))).size, 102,
    "노선 102쌍 모두 다름");
  // Batch B 노선 14개는 정확히 NEW_ROUTES 그대로 (그 뒤 80..95는 Batch C 16노선, 96..99는 Batch D 4노선)
  const tail = worldmap.routes.slice(66, 80).map((r: any) => [r.from, r.to, r.hours]);
  assert.deepEqual(tail, NEW_ROUTES, "기존 66노선 뒤에 Batch B 14노선, 그 뒤 Batch C 16·Batch D 4노선");
  // 기존 66노선 표본 그대로 남아 있다
  const key = (r: any) => [r.from, r.to].sort().join("|");
  const keys = new Set(worldmap.routes.slice(0, 66).map(key));
  for (const [a, b] of [["inn_village", "luoyang"], ["wuhan", "nanjing"], ["jinan", "kaifeng"],
    ["diancang", "nanman"], ["magyo_hq", "magyo_outpost"], ["namgung", "luoyang"], ["sima", "kaifeng"]])
    assert.ok(keys.has(key({ from: a, to: b })), `기존 노선 ${a}-${b} 유지`);
  for (const id of NEW_IDS) {
    const deg = worldmap.routes.filter((r: any) => r.from === id || r.to === id).length;
    assert.ok(deg >= 2, `${id} 관도 연결 ${deg}개 (양방향 2개 이상)`);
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
  // 레이아웃은 아직 29거점(템플릿 선배치) — Batch B 7거점은 레이아웃 없이 템플릿 폴백으로 서야 한다
  assert.equal(layoutsData.layouts.length, 29, "레이아웃 29거점 유지 (성씨/인구 재설계 전)");
  assert.deepEqual(validateHubLayouts(layoutsData, worldmap.locations.map((l: any) => l.id)), []);
  for (const id of NEW_IDS)
    assert.equal(layoutsData.layouts.some((l: any) => l.id === id), false, `${id} 전용 레이아웃 없음`);
});

test("sects: 정파 7문파 추가(26 → 33) · 기존 origins 24종 호환 유지 · 접선 창구가 월드맵 인물과 맞는다", () => {
  const hubs = worldmap.locations.map((l: any) => l.id);
  const artIds = artsData.arts.map((a: any) => a.id);
  const itemIds = itemsData.items.map((i: any) => i.id);
  assert.deepEqual(validateSectsData(sectsData, { hubIds: hubs, artIds, itemIds }), []);
  assert.equal(sectsData.sects.length, 36, "기존 19 + Batch A 7 + Batch B 7 + Batch D 2 + Batch E 1 = 36문파");
  assert.equal(sectsData.origins.length, 24, "출신 24종 그대로 (출신 스타트는 후속 절)");
  for (const b of BATCH_B) {
    const sect = sectsData.sects.find((s: any) => s.id === b.id);
    assert.ok(sect, `${b.id} 문파`);
    assert.equal(sect.faction, b.faction, `${b.id} 진영`);
    assert.equal(sect.homeHubId, b.id, `${b.id} 본거지`);
    assert.ok(sect.desc && sect.desc.length >= 15, `${b.id} 설명`);
    assert.ok(Array.isArray(sect.contactNameIncludes) && sect.contactNameIncludes.length === 3,
      `${b.id} 접선 창구 조건 3`);
    // 월드맵 NPC 3명 전부가 접선 창구(수장·장로·수제자)
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    const contacts = loc.npcs.filter((n: any) => isSectContact(sect,
      { name: n.name, roleTitle: n.name, role: n.role }));
    assert.equal(contacts.length, 3, `${b.id} 접선 ${contacts.length}명`);
  }
  // 오악검파: 기존 화산파 + 신규 태산·형산·항산·숭산검파 = 5곳이 모두 정파 문파로 본거지를 갖는다
  const huashan = sectsData.sects.find((s: any) => s.id === "huashan");
  assert.equal(huashan.faction, "jeongpa");
  for (const id of ["taishan", "hengshan_s", "hengshan_n", "songshan_sword"]) {
    const s = sectsData.sects.find((x: any) => x.id === id);
    assert.equal(s.faction, "jeongpa", `${id} 정파`);
    assert.equal(s.homeHubId, id, `${id} 오악검파 본거지`);
  }
});

test("무공: 7세력 × 입문·중급·상승 3단계 21종(112 → 133) · 대표 무공은 중급 · 기존 클립 패밀리 100% 재사용", () => {
  const sectIds = sectsData.sects.map((s: any) => s.id);
  assert.deepEqual(validateMartialArts(artsData, { sectIds }), []);
  assert.equal(artsData.arts.length, 142, "기존 112 + Batch B 21 + Batch D 6 + Batch E 3 = 142종");
  const validPacks = new Set([...Object.keys(ANIM_PACK_FILES), "core"]);
  const items = new Map(itemsData.items.map((i: any) => [i.id, i]));
  const existingFamilies = new Set(["sword_quick", "sword_heavy", "sword_spin", "dao_cleave",
    "palm_twin", "palm_strike", "palm_claw", "kick_snap", "fist_horse_twin", "lightness_float",
    "lightness_dash", "qigong_channel", "demon_burst", "hidden_fan", "hidden_throw",
    "staff_sweep", "staff_thrust"]);
  for (const b of BATCH_B) {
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
    assert.equal(mine.every((a: any) => a.faction === b.faction && a.origin === "sect"),
      true, `${b.id} 진영·출처`);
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
    }
  }
  // 산동악가는 악가창법 계열 — 창(staff_*) 클립만 재사용한다
  const yue = artsData.arts.filter((a: any) => a.sect === "yue");
  for (const a of yue) {
    assert.equal(a.kind, "staff", `${a.id} 창법 kind`);
    assert.equal(a.anim.pack, "anims_staff", `${a.id} anims_staff 팩`);
    assert.ok(["staff_sweep", "staff_thrust"].includes(a.anim.family), `${a.id} staff_* 패밀리`);
    assert.equal(a.anim.weapon, "staff", `${a.id} staff 무기`);
  }
  // 전체 무공도 기존 17패밀리 밖으로 나가지 않는다
  for (const a of artsData.arts)
    assert.ok(existingFamilies.has(a.anim.family), `${a.id} family ${a.anim.family} 재사용`);
});
