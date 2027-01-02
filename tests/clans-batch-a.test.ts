// tests/clans-batch-a.test.ts — 로드맵 21절 Batch A: 5대세가 · 사파 본진 7거점 (2027-01-02)
// 템플릿 선배치 · 점진 업그레이드 원칙:
//   · worldmap/geography 에 신규 독립 거점 7곳(남궁·팽·제갈·모용·황보·만독·사마)을 추가 (29 → 36)
//   · 관도는 기존 노선과 양방향으로 자연스럽게 잇고, 새 강 건넘(다리 증가) 없이 배치
//   · sects.json 에 7세력(정파 5 · 사파 2) 추가, 기존 origins 호환 유지
//   · 무공 21종(세력마다 입문·중급·상승 3단계) — 기존 anim.family 클립만 재사용, 새 클립 0
//   · 전용 레이아웃·NPC 프로필·성씨/인구 전면 재설계는 Batch B·C 이후 일괄 (docs/clans-batch-a.md)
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

const read = (rel: string) => JSON.parse(
  readFileSync(new URL(rel, import.meta.url), "utf8"));
const worldmap = read("../data/worldmap.json");
const geography = read("../data/geography.json");
const sectsData = read("../data/sects.json");
const artsData = read("../data/martial-arts.json");
const itemsData = read("../data/items.json");
const layoutsData = read("../data/hub-layouts.json");

// id / 성씨 / 진영 / 대표 한자 별호 — 기존 29거점과 겹치지 않는 새 독립 거점
const BATCH_A: Array<{ id: string; name: string; surname?: string; faction: string; seed: string }> = [
  { id: "namgung", name: "남궁세가", surname: "남궁", faction: "jeongpa", seed: "남궁" },
  { id: "peng", name: "하북팽가", surname: "팽", faction: "jeongpa", seed: "팽" },
  { id: "zhuge", name: "제갈세가", surname: "제갈", faction: "jeongpa", seed: "제갈" },
  { id: "murong", name: "모용세가 연자오", surname: "모용", faction: "jeongpa", seed: "모용" },
  { id: "huangbo", name: "황보세가", surname: "황보", faction: "jeongpa", seed: "황보" },
  { id: "mandok", name: "만독문", faction: "sapa", seed: "만독" },
  { id: "sima", name: "사마세가", surname: "사마", faction: "sapa", seed: "사마" },
];
const NEW_IDS = BATCH_A.map((b) => b.id);
const OLD_IDS = ["inn_village", "shaolin", "wudang", "huashan", "emei", "kunlun",
  "kongtong", "qingcheng", "diancang", "gaebang", "magyo_hq", "magyo_outpost",
  "border_market", "nokrim", "heukdo", "surochae", "hangzhou", "xian", "luoyang",
  "kaifeng", "chengdu", "suzhou", "nanman", "bukhae", "yangzhou", "nanjing",
  "wuhan", "chongqing", "jinan"];

test("worldmap: 53거점 = 기존 29 + Batch A 7 + Batch B 7 + Batch C 8 + Batch D 2거점 · 필드·템플릿·좌표 유효", () => {
  // 2027-01-02 Batch B(칠대·팔대세가·오악검파 7거점)가 뒤에 7곳을 더해 36 → 43
  // 2027-01-02 Batch C(식객 장원 6곳·흑점 2곳)가 뒤에 8곳을 더해 43 → 51
  // 2027-01-02 Batch D(외해 섬 거점 해남파·보타문 2곳)가 뒤에 2곳을 더해 51 → 53
  // 2027-01-02 Batch E(혈교 총단)가 뒤에 1곳을 더해 53 → 54
  assert.equal(worldmap.locations.length, 54, "전 54거점");
  const locs = worldmap.locations;
  assert.deepEqual(locs.slice(0, 29).map((l: any) => l.id), OLD_IDS, "기존 29거점 순서 보존");
  for (const b of BATCH_A) {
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
  // 거점 이름·설명에 금지어 없음(wuxia-terms 별도 검사) — 이름은 7거점 모두 비어 있지 않다
  for (const l of locs) assert.ok(l.name.length >= 2 && l.desc.length >= 10, l.id);
});

test("Batch A 인물: 성씨·문파 실명 + 대사 — 세가 6곳은 성씨가 이름에 들어간다", () => {
  for (const b of BATCH_A) {
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    for (const n of loc.npcs) {
      assert.ok(n.name && n.line && n.role, `${b.id} NPC 필드`);
      if (b.surname) assert.ok(n.name.includes(b.surname), `${b.id} ${n.name}: ${b.surname} 성씨`);
      if (b.faction === "sapa") assert.equal(n.role, "sapa", `${b.id} ${n.name} 사파 역할`);
      else assert.equal(n.role, "martial", `${b.id} ${n.name} 무인 역할`);
      assert.ok(n.line.length >= 8, `${b.id} ${n.name} 대사`);
    }
    // 가주/문주 · 장로 · 수제자/접선책 직함이 모두 있다
    const names = loc.npcs.map((n: any) => n.name).join(" ");
    assert.ok(/가주|문주/.test(names), `${b.id} 수장`);
    assert.ok(/장로/.test(names), `${b.id} 장로`);
    assert.ok(/수제자|접선책/.test(names), `${b.id} 후계·창구`);
  }
});

test("geography: 7거점이 실제 위경도를 갖고, 물 위에 앉지 않으며, 다른 거점과 간격을 지킨다", () => {
  // Batch B 7거점 추가로 36 → 43 · Batch C 8거점 추가로 43 → 51 · Batch D 2거점 추가로 51 → 53 · Batch E 1거점 추가로 53 → 54
  assert.equal(GEOGRAPHY.hubs.length, 54, "코어 지리 54거점");
  assert.deepEqual(geography, JSON.parse(JSON.stringify(GEOGRAPHY)), "geography.json ↔ 코어 동기화");
  for (const b of BATCH_A) {
    const h = geography.hubs.find((x: any) => x.id === b.id);
    assert.ok(h, `${b.id} 지리 좌표`);
    assert.ok(Number.isFinite(h.lon) && h.lon > 70 && h.lon < 135, `${b.id} lon`);
    assert.ok(Number.isFinite(h.lat) && h.lat > 15 && h.lat < 55, `${b.id} lat`);
    assert.ok(hubGeo(b.id), `${b.id} 코어 허브`);
    assert.ok(hubWorldPos(b.id), `${b.id} 월드 좌표`);
    // 도착 지점이 강·호수 위가 아니다 (마른 지면)
    const r = nearestRiver(h.lon, h.lat);
    assert.equal(r.inWater, false, `${b.id} 강 위에 있지 않다`);
    assert.ok(r.distMeters > r.river.widthMeters / 2 + 30, `${b.id} 강둑에서 여유`);
  }
  // 중심 간격 640m 이상 · 도착 반경 간격 150m 이상 (기존 29거점 규칙 그대로)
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

test("관도: 신규 7거점 모두 양방향 2개 이상 노선 · 전 거점 도달 가능 · 기존 노선 불변", () => {
  assert.equal(WORLD_ROUTES.length, worldmap.routes.length, "data/worldmap.json ↔ 코어 노선");
  assert.deepEqual(worldmap.routes, WORLD_ROUTES, "노선 동일");
  assert.ok(worldmap.routes.length > 52, "기존 52노선 + Batch A 연결 노선");
  const ids = new Set(worldmap.locations.map((l: any) => l.id));
  for (const r of worldmap.routes) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `노선 끝 ${r.from}-${r.to}`);
    assert.ok(r.from !== r.to && r.hours > 0, `노선 ${r.from}-${r.to} 시간`);
  }
  for (const id of NEW_IDS) {
    const deg = worldmap.routes.filter((r: any) => r.from === id || r.to === id).length;
    assert.ok(deg >= 2, `${id} 관도 연결 ${deg}개 (양방향 2개 이상)`);
  }
  // 기존 52노선은 그대로 남아 있다
  const key = (r: any) => [r.from, r.to].sort().join("|");
  const keys = new Set(worldmap.routes.map(key));
  for (const [a, b] of [["inn_village", "luoyang"], ["wuhan", "nanjing"],
    ["jinan", "kaifeng"], ["diancang", "nanman"], ["magyo_hq", "magyo_outpost"]])
    assert.ok(keys.has(key({ from: a, to: b })), `기존 노선 ${a}-${b} 유지`);
  // 객잔 마을에서 36거점 모두 도달
  for (const loc of WORLD_LOCATIONS) {
    const route = findRoute("inn_village", loc.id);
    assert.ok(route, `도달 불가 ${loc.id}`);
    assert.equal(route!.path[route!.path.length - 1], loc.id);
  }
  // 레이아웃은 아직 29거점(템플릿 선배치) — 신규 7거점은 레이아웃 없이 템플릿 폴백으로 서야 한다
  assert.equal(layoutsData.layouts.length, 29, "레이아웃 29거점 유지 (성씨/인구 재설계 전)");
  assert.deepEqual(validateHubLayouts(layoutsData, worldmap.locations.map((l: any) => l.id)), []);
  for (const id of NEW_IDS)
    assert.equal(layoutsData.layouts.some((l: any) => l.id === id), false, `${id} 전용 레이아웃 없음`);
});

test("sects: 7세력 추가(정파 5·사파 2) · 기존 origins 24종 호환 유지 · 접선 창구가 월드맵 인물과 맞는다", () => {
  const hubs = worldmap.locations.map((l: any) => l.id);
  const artIds = artsData.arts.map((a: any) => a.id);
  const itemIds = itemsData.items.map((i: any) => i.id);
  assert.deepEqual(validateSectsData(sectsData, { hubIds: hubs, artIds, itemIds }), []);
  // 기존 19 + Batch A 7 + Batch B 7 + Batch D 2 + Batch E 1 = 36
  assert.equal(sectsData.sects.length, 36, "기존 19문파 + Batch A 7 + Batch B 7 + Batch D 2(해남·보타) + Batch E 1(혈교) = 36");
  assert.equal(sectsData.origins.length, 24, "출신 24종 그대로 (출신 스타트는 후속 절)");
  for (const b of BATCH_A) {
    const sect = sectsData.sects.find((s: any) => s.id === b.id);
    assert.ok(sect, `${b.id} 문파`);
    assert.equal(sect.faction, b.faction, `${b.id} 진영`);
    assert.equal(sect.homeHubId, b.id, `${b.id} 본거지`);
    assert.ok(sect.desc && sect.desc.length >= 15, `${b.id} 설명`);
    assert.ok(Array.isArray(sect.contactNameIncludes) && sect.contactNameIncludes.length >= 1,
      `${b.id} 접선 창구 조건`);
    // 월드맵 NPC 중 접선 창구가 1~3명
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    const contacts = loc.npcs.filter((n: any) => isSectContact(sect,
      { name: n.name, roleTitle: n.name, role: n.role }));
    assert.ok(contacts.length >= 1 && contacts.length <= 3, `${b.id} 접선 ${contacts.length}명`);
  }
});

test("무공: 7세력 × 입문·중급·상승 3단계 21종 · 대표 무공은 중급 · 기존 클립 패밀리 100% 재사용", () => {
  const sectIds = sectsData.sects.map((s: any) => s.id);
  assert.deepEqual(validateMartialArts(artsData, { sectIds }), []);
  // 기존 91 + Batch A 21 + Batch B 21 + Batch D 6 + Batch E 3 = 142
  assert.equal(artsData.arts.length, 142, "기존 91 + Batch A 21 + Batch B 21 + Batch D 6 + Batch E 3 = 142종");
  const validPacks = new Set([...Object.keys(ANIM_PACK_FILES), "core"]);
  const items = new Map(itemsData.items.map((i: any) => [i.id, i]));
  for (const b of BATCH_A) {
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
    // 애니메이션: 기존 팩·패밀리만 — 폴백(클립 미존재) 없이 family 가 실제 클립명
    for (const a of mine) {
      assert.ok(validPacks.has(a.anim.pack), `${a.id} pack ${a.anim.pack}`);
      assert.ok(a.anim.family && a.anim.family !== "fist_horse_twin" || a.anim.pack === "core",
        `${a.id} fist_horse_twin 은 core 팩만`);
      assert.ok(a.anim.timeScale > 0, `${a.id} timeScale`);
      // 비급 아이템 연결
      const manual = items.get(a.manualItem);
      assert.ok(manual, `${a.id} 비급`);
      assert.equal(manual.category, "manual");
      assert.equal(manual.effect.manual, a.id);
      assert.ok(manual.shops.length > 0 && !manual.shops.includes("book"), `${a.id} 비급 판매처`);
    }
    // 지정 스승: 템플릿 거점 NPC id(`${hub}_npc${i+1}`) 와 이름이 정확히 맞는다
    const loc = worldmap.locations.find((l: any) => l.id === b.id);
    for (const a of mine) {
      const v = /^(.+)_npc([1-3])$/.exec(a.teacherNpcId);
      assert.ok(v && v[1] === b.id, `${a.id} 스승 id ${a.teacherNpcId}`);
      assert.equal(loc.npcs[Number(v![2]) - 1].name, a.teacherName, `${a.id} 스승 이름`);
      assert.ok(a.teacherPlace, `${a.id} 스승 장소`);
    }
  }
  // 새 클립 없음 — 무공 anim.family 는 기존 41클립이 쓰던 패밀리 집합 안에만 있다
  const existingFamilies = new Set(["sword_quick", "sword_heavy", "sword_spin", "dao_cleave",
    "palm_twin", "palm_strike", "palm_claw", "kick_snap", "fist_horse_twin", "lightness_float",
    "lightness_dash", "qigong_channel", "demon_burst", "hidden_fan", "hidden_throw",
    "staff_sweep", "staff_thrust"]);
  for (const a of artsData.arts)
    assert.ok(existingFamilies.has(a.anim.family), `${a.id} family ${a.anim.family} 재사용`);
});
