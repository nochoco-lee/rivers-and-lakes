// 북해빙궁 레이아웃 검증 (트랙 A 마지막 템플릿 거점 전환).
// 설원 장터(공개) → 빙문 길목(공개·허락 창구) → 빙궁 마당
// (허락 손님) → 빙궁 안쪽(소속원만, 소속 문파가 없어 금역).
// 생성기는 tools/gen-bukhae.mjs, 설계 기록은 docs/bukhae-layout.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateHubLayouts, hubLayoutById, isOpenBuilding, zoneAt }
  from "../src/core/hub-layout.ts";
import { hubArrivalRadius, hubWorldPos } from "../src/core/geography.ts";
import { zoneKindAccessTier, sectAccessDecision, permitDecision }
  from "../src/core/sect-access.ts";

const read = (f: string) => JSON.parse(readFileSync(
  new URL(`../data/${f}`, import.meta.url), "utf8"));

test("북해빙궁 레이아웃: 규모·역참 동기화·도착 반경 무겹침", () => {
  const data = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  assert.deepEqual(validateHubLayouts(data,
    worldmap.locations.map((l: { id: string }) => l.id)), []);
  assert.ok(data.layouts.length >= 24, "레이아웃 거점 24곳 이상 (전 거점)");
  const hub = hubLayoutById(data, "bukhae")!;
  assert.ok(hub, "북해빙궁 레이아웃이 있어야 한다");
  assert.deepEqual(hub.bounds, { minX: -156.8, maxX: 156.8, minZ: -184.8, maxZ: 184.8 });
  // 역참은 설원 장터로 옮기고 월드맵과 동기화 (2.8배 확대)
  assert.deepEqual(hub.travelPoint, { x: 0, z: 173.6 });
  const loc = worldmap.locations.find((l: any) => l.id === "bukhae");
  assert.deepEqual(loc.travelPoint, hub.travelPoint, "월드맵 역참 동기화");
  assert.deepEqual(hub.spawnPoints?.start, { x: 0, z: 173.6 });
  // 도착 반경: 남만과 같은 313.6x369.6m라 212, 이웃과 무겹침
  assert.equal(hubArrivalRadius("bukhae"), 212);
  const a = hubWorldPos("bukhae")!;
  for (const other of worldmap.locations) {
    if (other.id === "bukhae") continue;
    const b = hubWorldPos(other.id)!;
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >
      hubArrivalRadius("bukhae") + hubArrivalRadius(other.id),
      `북해빙궁-${other.id} 도착 반경 무겹침`);
  }
});

test("북해빙궁 레이아웃: 건물 겹침 0·NPC·시설 구성", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "bukhae")!;
  const halls = hub.elements.filter((e) => e.kind === "hall");
  assert.ok(halls.length >= 30, `건물 ${halls.length}채`);
  assert.ok(halls.filter((e) => isOpenBuilding(e)).length >= 20,
    "이름 붙은 열린 건물");
  for (let i = 0; i < halls.length; i++)
    for (let j = i + 1; j < halls.length; j++) {
      const a = halls[i], b = halls[j];
      assert.ok(Math.abs(a.x - b.x) >= (a.w! + b.w!) / 2 - 0.1 ||
        Math.abs(a.z - b.z) >= (a.d! + b.d!) / 2 - 0.1,
        `건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
    }
  // 간판·구역 이름에 등급 이름표 금지 (얼음벽·등롱·간판으로 읽힌다)
  for (const h of halls)
    assert.ok(!/구역|세외|정파|사파/.test(h.sign || ""), `간판 ${h.sign}`);
  for (const z of hub.zones || [])
    assert.ok(!/구역/.test(z.name), `구역 이름 ${z.name}`);
  assert.ok(hub.npcs.length >= 40, `NPC ${hub.npcs.length}명`);
  assert.ok(hub.npcs.filter((n) => n.job === "guard").length >= 3,
    "문지기·내문지기");
  assert.ok(hub.elements.some((e) => e.kind === "fence"), "얼음벽");
  assert.ok(hub.elements.filter((e) => e.kind === "gate").length >= 2,
    "빙문·내문");
  assert.ok((hub.props || []).some((p) => p.kind === "pine" && p.snow), "눈 소나무");
  assert.ok((hub.props || []).some((p) => p.kind === "banner"), "빙궁 깃발");
  assert.ok((hub.props || []).some((p) => p.kind === "lantern" &&
    p.color === 0x6ab8e8), "청등");
  // 핵심 시설이 구역 등급 안에 있다
  const tierOfSign = (sign: string) => {
    const h = halls.find((e) => e.sign === sign)!;
    assert.ok(h, `간판 ${sign}`);
    return zoneKindAccessTier(zoneAt(hub, h.x, h.z)?.kind);
  };
  assert.equal(tierOfSign("설원객잔"), "public");
  assert.equal(tierOfSign("빙설약방"), "public");
  assert.equal(tierOfSign("북해역참"), "public");
  assert.equal(tierOfSign("한빙약방"), "guest", "한빙약방은 빙궁 마당");
  assert.equal(tierOfSign("손님 빙옥"), "guest");
  assert.equal(tierOfSign("빙궁 대전"), "core");
  assert.equal(tierOfSign("빙공 비급각"), "core", "비급각은 빙궁 안쪽");
  // 기존 템플릿 NPC 3명이 이름 그대로, 닿을 수 있는 구역에 있다
  const tierOfNpc = (name: string) => {
    const n = hub.npcs.find((m) => m.name === name)!;
    assert.ok(n, `기존 NPC ${name}`);
    return zoneKindAccessTier(zoneAt(hub, n.x, n.z)?.kind);
  };
  assert.equal(tierOfNpc("설원 사냥꾼"), "public");
  assert.equal(tierOfNpc("빙궁 문지기"), "public");
  assert.ok(hub.npcs.some((n) => n.name === "빙궁 제자" &&
    zoneKindAccessTier(zoneAt(hub, n.x, n.z)?.kind) === "guest"),
    "빙궁 제자는 마당 연무장");
  // 닫힌 건물 안에 NPC가 없다
  for (const n of hub.npcs) for (const h of halls) {
    if (h.sign) continue;
    assert.ok(Math.abs(n.x - h.x) >= h.w! / 2 ||
      Math.abs(n.z - h.z) >= h.d! / 2, `${n.id}가 닫힌 건물 안`);
  }
});

test("북해빙궁 출입: 공개 장터·길목 허락·신용 분기·빙궁 안쪽 금역", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "bukhae")!;
  const tierAt = (x: number, z: number) =>
    zoneKindAccessTier(zoneAt(hub, x, z)?.kind);
  assert.equal(tierAt(0, 148.4), "public", "설원 장터 공개");
  assert.equal(tierAt(0, 72.8), "public", "빙문 길목 공개 (허락 창구)");
  assert.equal(tierAt(0, 50.4), "public", "길목 문턱은 공개 쪽");
  assert.equal(tierAt(0, 0), "guest", "빙궁 마당은 허락 손님까지");
  assert.equal(tierAt(0, -95.2), "core", "빙궁 안쪽은 소속원만");

  const base = { hubFaction: "seoe" as const, isMember: false,
    hasPermit: false, disguised: false, sectGrudge: 0 };
  // 낭인: 마당은 길목 허락 필요, 허락받으면 손님. 빙궁 안쪽은 금역
  assert.equal(sectAccessDecision({ ...base,
    playerFaction: "nangin", tier: "guest" }).requiredAction, "ask_gate");
  assert.equal(sectAccessDecision({ ...base, playerFaction: "nangin",
    tier: "guest", hasPermit: true }).allowed, true);
  assert.equal(sectAccessDecision({ ...base, playerFaction: "nangin",
    tier: "core", hasPermit: true }).allowed, false,
    "허락받은 손님도 빙궁 안쪽은 제한");

  const permitBase = { ...base, purpose: "quest" as const, standing: 15,
    credit: 20, knownCriminal: false, alliedGrudge: 0 };
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "nangin" }).granted, true);
  // 진영 소속자는 신용이 통행증: 35 미만 거부, 이상 손님 (세외 경계)
  for (const faction of ["jeongpa", "sapa", "magyo"] as const) {
    assert.equal(permitDecision({ ...permitBase,
      playerFaction: faction, credit: 20 }).granted, false,
      `${faction} 신용 부족은 길목에서 막힌다`);
    assert.equal(permitDecision({ ...permitBase,
      playerFaction: faction, credit: 35 }).granted, true,
      `${faction}도 신용이 서면 손님으로 들인다`);
  }
});
