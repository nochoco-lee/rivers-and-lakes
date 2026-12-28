// 수로채 나루터 레이아웃 검증 (사파 거점 전환).
// 나루 마을(공개) → 수채 관문(공개·허락 창구) → 수채 마당
// (허락/신용 손님) → 안채(소속원만). 생성기는 tools/gen-surochae.mjs,
// 설계 기록은 docs/surochae-layout.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateHubLayouts, hubLayoutById, isOpenBuilding, zoneAt }
  from "../src/core/hub-layout.ts";
import { hubArrivalRadius, hubWorldPos } from "../src/core/geography.ts";
import { zoneKindAccessTier, sectAccessDecision, permitDecision }
  from "../src/core/sect-access.ts";
import { portAtHub, riverRoutesFrom } from "../src/core/river.ts";

const read = (f: string) => JSON.parse(readFileSync(
  new URL(`../data/${f}`, import.meta.url), "utf8"));

test("수로채 나루터 레이아웃: 규모·기존 좌표 보존·도착 반경 무겹침", () => {
  const data = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  const sects = read("sects.json");
  assert.deepEqual(validateHubLayouts(data,
    worldmap.locations.map((l: { id: string }) => l.id)), []);
  const hub = hubLayoutById(data, "surochae")!;
  assert.ok(hub, "수로채 나루터 레이아웃이 있어야 한다");
  assert.deepEqual(hub.bounds, { minX: -156.8, maxX: 156.8, minZ: -184.8, maxZ: 184.8 });
  // 역참은 나루 마을로 옮기고 월드맵과 동기화, 출신 시작 자리는 새 스케일 2.8배 좌표로 유지
  assert.deepEqual(hub.travelPoint, { x: -22.4, z: 173.6 });
  const loc = worldmap.locations.find((l: any) => l.id === "surochae");
  assert.deepEqual(loc.travelPoint, hub.travelPoint, "월드맵 역참 동기화");
  assert.deepEqual(hub.spawnPoints?.start, { x: -22.4, z: 0 },
    "legacy 출신 시작 자리 유지");
  const origin = sects.origins.find((o: any) => o.id === "origin_surochae");
  assert.deepEqual(origin.spawn, [-22.4, 0], "출신 데이터 시작 자리와 일치");
  // 도착 반경: 313.6x369.6m 확대 거점이라 212, 이웃 어느 거점과도 겹치지 않는다
  assert.equal(hubArrivalRadius("surochae"), 212);
  const a = hubWorldPos("surochae")!;
  for (const other of worldmap.locations) {
    if (other.id === "surochae") continue;
    const b = hubWorldPos(other.id)!;
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >
      hubArrivalRadius("surochae") + hubArrivalRadius(other.id),
      `수로채-${other.id} 도착 반경 무겹침`);
  }
});

test("수로채 나루터 레이아웃: 건물 겹침 0·강·NPC·시설 구성", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "surochae")!;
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
  // 강(x>=89.6) 위에는 건물·NPC가 없다. 부두 다리 3곳이 강으로 뻗는다
  for (const h of halls)
    assert.ok(h.x + h.w! / 2 <= 89.61, `강 위 건물 ${h.sign || "?"}`);
  for (const n of hub.npcs) assert.ok(n.x <= 89.6, `${n.id}가 강 위`);
  const canal = hub.elements.find((e) => e.kind === "canal") as any;
  assert.ok(canal && canal.x - canal.w / 2 === 89.6, "동쪽 강");
  assert.deepEqual(canal.bridges, [148.4, 0, -123.2], "마을·마당·안채 부두");
  assert.ok((hub.props || []).filter((p) => p.kind === "boat").length >= 3,
    "부두 배");
  // 간판·구역 이름에 등급 이름표 금지 (목책·망루·간판으로 읽힌다)
  for (const h of halls)
    assert.ok(!/구역|사파|정파/.test(h.sign || ""), `간판 ${h.sign}`);
  for (const z of hub.zones || [])
    assert.ok(!/구역/.test(z.name), `구역 이름 ${z.name}`);
  assert.ok(hub.npcs.length >= 40, `NPC ${hub.npcs.length}명`);
  assert.ok(hub.npcs.filter((n) => n.job === "guard").length >= 3,
    "관문지기·내문지기");
  assert.ok(hub.elements.some((e) => e.kind === "fence"), "목책");
  assert.ok(hub.elements.filter((e) => e.kind === "gate").length >= 2,
    "관문·내문");
  assert.ok((hub.props || []).some((p) => p.kind === "banner"), "수로채 깃발");
  assert.ok((hub.props || []).some((p) => p.kind === "bamboo"), "대나무");
  // 핵심 시설이 구역 등급 안에 있다
  const tierOfSign = (sign: string) => {
    const h = halls.find((e) => e.sign === sign)!;
    assert.ok(h, `간판 ${sign}`);
    return zoneKindAccessTier(zoneAt(hub, h.x, h.z)?.kind);
  };
  assert.equal(tierOfSign("나루객잔"), "public");
  assert.equal(tierOfSign("나루역참"), "public");
  assert.equal(tierOfSign("장물전당포"), "guest", "장물 처분은 마당");
  assert.equal(tierOfSign("수채 대장간"), "guest");
  assert.equal(tierOfSign("손님막사"), "guest");
  assert.equal(tierOfSign("두목 막사"), "core");
  assert.equal(tierOfSign("장물 창고"), "core", "장물 창고는 안채");
  // 장물 처분 NPC는 전당포 상점 판정(job merchant + 이름)이 붙는다
  const fence = hub.npcs.find((n) => n.id === "surochae_fence")!;
  assert.equal(fence.job, "merchant");
  assert.ok(fence.name.includes("전당포"), fence.name);
  // 닫힌 건물 안에 NPC가 없다
  for (const n of hub.npcs) for (const h of halls) {
    if (h.sign) continue;
    assert.ok(Math.abs(n.x - h.x) >= h.w! / 2 ||
      Math.abs(n.z - h.z) >= h.d! / 2, `${n.id}가 닫힌 건물 안`);
  }
});

test("수로채 나루터 출입: 공개 마을·관문 허락·신용 분기·안채 소속원만", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "surochae")!;
  const tierAt = (x: number, z: number) =>
    zoneKindAccessTier(zoneAt(hub, x, z)?.kind);
  assert.equal(tierAt(-22.4, 148.4), "public", "나루 마을 공개");
  assert.equal(tierAt(-22.4, 72.8), "public", "수채 관문 공개 (허락 창구)");
  assert.equal(tierAt(-22.4, 50.4), "public", "관문 문턱은 공개 쪽");
  assert.equal(tierAt(-22.4, 0), "guest", "수채 마당(시작 자리)은 허락 손님까지");
  assert.equal(tierAt(-22.4, -95.2), "core", "안채는 소속원만");

  const base = { hubFaction: "sapa" as const, isMember: false,
    hasPermit: false, disguised: false, sectGrudge: 0 };
  // 같은 사파 다른 조직: 마당은 관문 허락 필요, 허락받으면 손님
  const sameFaction = sectAccessDecision({ ...base,
    playerFaction: "sapa", tier: "guest" });
  assert.equal(sameFaction.requiredAction, "ask_gate");
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    tier: "guest", hasPermit: true }).allowed, true);
  // 허락받은 손님도 안채는 제한, 소속 졸개는 자유
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    tier: "core", hasPermit: true }).allowed, false);
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    isMember: true, tier: "core" }).allowed, true);

  const permitBase = { ...base, purpose: "quest" as const, standing: 15,
    credit: 20, knownCriminal: false, alliedGrudge: 0 };
  // 같은 사파는 원칙적으로 허락, 낭인도 평판이 바닥이 아니면 허락
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "sapa" }).granted, true);
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "nangin" }).granted, true);
  // 긴장 진영(정파·마교)은 신용이 통행증: 35 미만 거부, 이상 손님
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "jeongpa", credit: 20 }).granted, false,
    "정파 신용 부족은 관문에서 막힌다");
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "jeongpa", credit: 35 }).granted, true,
    "정파도 신용이 서면 손님으로 들인다");
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "magyo", credit: 5 }).granted, false);
});

test("수로채 지정 스승·배편: 무공 데이터 정합과 공개 부두", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "surochae")!;
  const arts = read("martial-arts.json").arts
    .filter((a: any) => a.sect === "surochae" || a.sect === "river_master");
  assert.equal(arts.length, 6, "수로채 무공 6종 (강표 낭도법·조수장·번강룡 포함)");
  const tierOf = (n: { x: number; z: number }) =>
    zoneKindAccessTier(zoneAt(hub, n.x, n.z)?.kind);
  for (const art of arts) {
    const t = hub.npcs.find((n) => n.id === art.teacherNpcId)!;
    assert.ok(t && t.name === art.teacherName,
      `${art.name} 지정 스승 ${art.teacherName} 스폰`);
    assert.equal(t.role, "sapa", `${art.teacherName} 사파 역할`);
  }
  // 입문·중급 스승은 마당(허락 손님), 상승 두목은 안채(소속원만)
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "surochae_npc3")!), "guest");
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "river_master_npc")!), "guest");
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "surochae_npc2")!), "guest");
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "surochae_npc1")!), "core");
  // 배편: 공개 마을 부두 뱃사공이 있어 허락 없이 승선할 수 있고,
  // 수로채 항구는 기존 강 항로 그래프에 그대로 연결돼 있다
  const ferry = hub.npcs.find((n) => n.id === "surochae_ferryman")!;
  assert.equal(ferry.job, "boatman");
  assert.equal(tierOf(ferry), "public", "공개 부두 뱃사공");
  assert.equal(hub.npcs.find((n) => n.id === "surochae_npc2")!.job, "boatman",
    "뱃사공 스승도 배편 메뉴");
  const port = portAtHub("surochae")!;
  assert.ok(port, "수로채 항구");
  assert.ok(riverRoutesFrom(port.id).length >= 5, "배편 목적지 연결 유지");
  // 역참지기(말·마차)도 공개 마을에 있다
  const station = hub.npcs.find((n) => n.job === "station_keeper")!;
  assert.equal(tierOf(station), "public", "역참지기 공개 구역");
});
