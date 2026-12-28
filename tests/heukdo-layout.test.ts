// 흑도 뒷골목 레이아웃 검증 (트랙 A 사파 거점 전환).
// 홍등 골목(공개) → 뒷골목 어귀(공개·허락 창구) → 조직 마당
// (허락/신용 손님) → 안쪽 골목(소속원만). 생성기는 tools/gen-heukdo.mjs,
// 설계 기록은 docs/heukdo-layout.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateHubLayouts, hubLayoutById, isOpenBuilding, zoneAt }
  from "../src/core/hub-layout.ts";
import { hubArrivalRadius, hubWorldPos } from "../src/core/geography.ts";
import { zoneKindAccessTier, sectAccessDecision, permitDecision }
  from "../src/core/sect-access.ts";
import { SAPA_MASTER_TEACHERS } from "../src/core/martial.ts";

const read = (f: string) => JSON.parse(readFileSync(
  new URL(`../data/${f}`, import.meta.url), "utf8"));

test("흑도 뒷골목 레이아웃: 규모·기존 좌표 보존·도착 반경 무겹침", () => {
  const data = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  const sects = read("sects.json");
  assert.deepEqual(validateHubLayouts(data,
    worldmap.locations.map((l: { id: string }) => l.id)), []);
  assert.ok(data.layouts.length >= 21, "레이아웃 거점 21곳 이상");
  const hub = hubLayoutById(data, "heukdo")!;
  assert.ok(hub, "흑도 뒷골목 레이아웃이 있어야 한다");
  assert.deepEqual(hub.bounds, { minX: -156.8, maxX: 156.8, minZ: -184.8, maxZ: 184.8 });
  // 역참은 홍등 골목으로 옮기고 월드맵과 동기화, 시작 자리는 새 스케일 2.8배 좌표로 유지
  assert.deepEqual(hub.travelPoint, { x: 0, z: 173.6 });
  const loc = worldmap.locations.find((l: any) => l.id === "heukdo");
  assert.deepEqual(loc.travelPoint, hub.travelPoint, "월드맵 역참 동기화");
  assert.deepEqual(loc.startSpawn, { x: -50.4, z: 0 }, "사파 시작 자리 유지");
  assert.deepEqual(hub.spawnPoints?.start, { x: -50.4, z: 0 },
    "legacy 출신 시작 자리 유지");
  const origin = sects.origins.find((o: any) => o.id === "origin_heukdo");
  assert.deepEqual(origin.spawn, [-50.4, 0], "출신 데이터 시작 자리와 일치");
  // 마삼도 자리도 조직 마당(허락 손님) 안에 그대로 있다
  const master = SAPA_MASTER_TEACHERS.find((m) => m.hubId === "heukdo")!;
  assert.deepEqual(master.spot, [-44.8, 0], "마삼도 자리 유지");
  assert.equal(zoneKindAccessTier(zoneAt(hub, master.spot[0],
    master.spot[1])?.kind), "guest", "마삼도는 조직 마당");
  // 도착 반경: 313.6x369.6m 확대 거점이라 212, 이웃 어느 거점과도 겹치지 않는다
  // (가장 가까운 개봉 858m > 개봉 330 + 흑도 212, 간격 316m)
  assert.equal(hubArrivalRadius("heukdo"), 212);
  const a = hubWorldPos("heukdo")!;
  for (const other of worldmap.locations) {
    if (other.id === "heukdo") continue;
    const b = hubWorldPos(other.id)!;
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >
      hubArrivalRadius("heukdo") + hubArrivalRadius(other.id),
      `흑도-${other.id} 도착 반경 무겹침`);
  }
});

test("흑도 뒷골목 레이아웃: 건물 겹침 0·NPC·시설 구성", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "heukdo")!;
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
  // 간판·구역 이름에 등급 이름표 금지 (담장·홍등·간판으로 읽힌다)
  for (const h of halls)
    assert.ok(!/구역|사파|정파/.test(h.sign || ""), `간판 ${h.sign}`);
  for (const z of hub.zones || [])
    assert.ok(!/구역/.test(z.name), `구역 이름 ${z.name}`);
  assert.ok(hub.npcs.length >= 40, `NPC ${hub.npcs.length}명`);
  assert.ok(hub.npcs.filter((n) => n.job === "guard").length >= 3,
    "골목지기·내문지기");
  assert.ok(hub.elements.some((e) => e.kind === "fence"), "담장");
  assert.ok(hub.elements.filter((e) => e.kind === "gate").length >= 2,
    "어귀 문·내문");
  assert.ok((hub.props || []).some((p) => p.kind === "banner"), "검은 깃발");
  assert.ok((hub.props || []).some((p) => p.kind === "lantern" &&
    p.color === 0xd94f3d), "홍등");
  // 핵심 시설이 구역 등급 안에 있다
  const tierOfSign = (sign: string) => {
    const h = halls.find((e) => e.sign === sign)!;
    assert.ok(h, `간판 ${sign}`);
    return zoneKindAccessTier(zoneAt(hub, h.x, h.z)?.kind);
  };
  assert.equal(tierOfSign("홍등객잔"), "public");
  assert.equal(tierOfSign("홍련기루"), "public");
  assert.equal(tierOfSign("뒷골목역참"), "public");
  assert.equal(tierOfSign("도박장"), "guest", "도박장은 조직 마당");
  assert.equal(tierOfSign("장물전당포"), "guest", "장물 처분은 마당");
  assert.equal(tierOfSign("손님사랑"), "guest");
  assert.equal(tierOfSign("흑도 본당"), "core");
  assert.equal(tierOfSign("암시장"), "core", "암시장은 안쪽 골목");
  // 장물 처분 NPC는 전당포 상점 판정(job merchant + 이름)이 붙는다
  const fence = hub.npcs.find((n) => n.id === "heukdo_fence")!;
  assert.equal(fence.job, "merchant");
  assert.ok(fence.name.includes("전당포"), fence.name);
  // 닫힌 건물 안에 NPC·기존 자리가 없다
  for (const n of hub.npcs) for (const h of halls) {
    if (h.sign) continue;
    assert.ok(Math.abs(n.x - h.x) >= h.w! / 2 ||
      Math.abs(n.z - h.z) >= h.d! / 2, `${n.id}가 닫힌 건물 안`);
  }
});

test("흑도 뒷골목 출입: 공개 골목·어귀 허락·신용 분기·안쪽 소속원만", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "heukdo")!;
  const tierAt = (x: number, z: number) =>
    zoneKindAccessTier(zoneAt(hub, x, z)?.kind);
  assert.equal(tierAt(0, 148.4), "public", "홍등 골목 공개");
  assert.equal(tierAt(0, 72.8), "public", "뒷골목 어귀 공개 (허락 창구)");
  assert.equal(tierAt(0, 50.4), "public", "어귀 문턱은 공개 쪽");
  assert.equal(tierAt(-50.4, 0), "guest", "조직 마당(시작 자리)은 허락 손님까지");
  assert.equal(tierAt(0, -95.2), "core", "안쪽 골목은 소속원만");

  const base = { hubFaction: "sapa" as const, isMember: false,
    hasPermit: false, disguised: false, sectGrudge: 0 };
  // 같은 사파 다른 조직: 마당은 어귀 허락 필요, 허락받으면 손님
  const sameFaction = sectAccessDecision({ ...base,
    playerFaction: "sapa", tier: "guest" });
  assert.equal(sameFaction.requiredAction, "ask_gate");
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    tier: "guest", hasPermit: true }).allowed, true);
  // 허락받은 손님도 안쪽은 제한, 소속 왈패는 자유
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    tier: "core", hasPermit: true }).allowed, false);
  assert.equal(sectAccessDecision({ ...base, playerFaction: "sapa",
    isMember: true, tier: "core" }).allowed, true);

  const permitBase = { ...base, purpose: "quest" as const, standing: 15,
    credit: 20, knownCriminal: false, alliedGrudge: 0 };
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "sapa" }).granted, true);
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "nangin" }).granted, true);
  // 긴장 진영(정파·마교)은 신용이 통행증: 35 미만 거부, 이상 손님
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "jeongpa", credit: 20 }).granted, false,
    "정파 신용 부족은 어귀에서 막힌다");
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "jeongpa", credit: 35 }).granted, true,
    "정파도 신용이 서면 손님으로 들인다");
  assert.equal(permitDecision({ ...permitBase,
    playerFaction: "magyo", credit: 5 }).granted, false);
});

test("흑도 지정 스승: 무공 데이터와 id·이름·구역 등급 정합", () => {
  const hub = hubLayoutById(read("hub-layouts.json"), "heukdo")!;
  const arts = read("martial-arts.json").arts
    .filter((a: any) => a.sect === "heukdo");
  assert.equal(arts.length, 3, "흑도 무공 3종");
  const tierOf = (n: { x: number; z: number }) =>
    zoneKindAccessTier(zoneAt(hub, n.x, n.z)?.kind);
  for (const art of arts) {
    const t = hub.npcs.find((n) => n.id === art.teacherNpcId)!;
    assert.ok(t && t.name === art.teacherName,
      `${art.name} 지정 스승 ${art.teacherName} 스폰`);
    assert.equal(t.role, "sapa", `${art.teacherName} 사파 역할`);
  }
  // 입문·중급 스승은 마당(허락 손님), 상승 암시장 상인은 안쪽(소속원만)
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "heukdo_npc1")!), "guest");
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "heukdo_npc2")!), "guest");
  assert.equal(tierOf(hub.npcs.find((n) => n.id === "heukdo_npc3")!), "core");
});
