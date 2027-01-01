// tests/road-rumors.test.ts — 길가 객잔 길묻기 + 실제 상태 기반 길 소문
// 2027-01-01 사용자 지시: 거점 외 객잔에서 가까운 순 거점 방향·거리,
// 순찰·도적·수배범·기연 소문이 실제 스폰 데이터에 근거할 것.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import {
  bearingName8, buildRoadRumors, hubDirectionText, isMagyoPatrolRoute,
  nearestHubDirections, patrolRouteCandidates, pickRoadRumor,
  rumorAgePhrase,
} from "../src/game/road-rumors.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

const HUBS = [
  { id: "east", name: "동쪽 거점", worldX: 300, worldZ: 0 },
  { id: "north", name: "북쪽 거점", worldX: 0, worldZ: -500 },
  { id: "near", name: "가까운 거점", worldX: 60, worldZ: 80 },
  { id: "far", name: "먼 거점", worldX: -900, worldZ: 900 },
  { id: "south", name: "남쪽 거점", worldX: 0, worldZ: 700 },
  { id: "west", name: "서쪽 거점", worldX: -400, worldZ: 0 },
];

test("길묻기: 가까운 순 정렬과 8방위 방향이 정확하다", () => {
  const dirs = nearestHubDirections({ x: 0, z: 0 }, HUBS, 5);
  assert.deepEqual(dirs.map((d: any) => d.id),
    ["near", "east", "west", "north", "south"]);
  assert.equal(dirs[1].bearing, "동쪽");
  assert.equal(dirs[3].bearing, "북쪽");
  assert.equal(dirs[4].bearing, "남쪽");
  assert.equal(bearingName8(100, -100), "북동쪽");
  assert.equal(bearingName8(-100, 100), "남서쪽");
  for (let i = 1; i < dirs.length; i++)
    assert.ok(dirs[i].distMeters >= dirs[i - 1].distMeters);
});

test("길묻기 문구: 주인 5곳·점소이 4곳+여정·길손 3곳, 방향·거리 포함", () => {
  const dirs = nearestHubDirections({ x: 0, z: 0 }, HUBS, 5);
  const fmt = (m: number) => `약 ${Math.round(m / 5)}리`;
  const owner = hubDirectionText(dirs, { style: "owner", formatDist: fmt,
    roadNote: "다만 근처 길목에 녹림이 있다는 소문이 있으니 조심하시오." });
  assert.match(owner, /가까운 거점/);
  assert.match(owner, /동쪽 거점은 동쪽으로 약 60리/);
  assert.match(owner, /녹림/);
  assert.equal((owner.match(/거점/g) || []).length >= 5, true);
  const waiter = hubDirectionText(dirs, { style: "waiter", formatDist: fmt,
    travelPhrase: () => "반나절 길" });
  assert.match(waiter, /반나절 길/);
  assert.ok(!waiter.includes("남쪽 거점"), "점소이는 4곳까지");
  const guest = hubDirectionText(dirs, { style: "guest", formatDist: fmt });
  assert.match(guest, /지나온 길/);
  assert.ok(!guest.includes("북쪽 거점"), "길손은 3곳까지");
});

const baseCtx = (over: any = {}) => ({
  now: 10000, from: { x: 0, z: 0 },
  player: { faction: "nangin", standing: 0, sectId: null },
  events: [], wanted: [],
  formatDist: (m: number) => `약 ${Math.round(m / 5)}리`,
  ...over,
});
const patrolEv = (over: any = {}) => ({
  kind: "patrol", worldX: 200, worldZ: -200, createdGameMin: 9900,
  state: "traveling", resolved: false, sectName: "소림사",
  faction: "jeongpa", patrolLabel: "소림 무승들", destName: "낙양",
  originName: "숭산 소림사", memberCount: 3, ...over,
});

test("소문: 순찰 소문은 실제 사건 위치·방향에서 나오고 처지 맥락이 붙는다", () => {
  const rumor = pickRoadRumor(baseCtx({ events: [patrolEv()] }));
  assert.equal(rumor.kind, "patrol");
  assert.match(rumor.text, /소림 무승들/);
  assert.match(rumor.text, /북동쪽/);
  assert.match(rumor.text, /낙양 쪽/);
  // 마두 플레이어에게는 피해야 할 정보로 읽힌다
  const madu = pickRoadRumor(baseCtx({
    player: { faction: "magyo", standing: -60, sectId: "magyo" },
    events: [patrolEv()],
  }));
  assert.match(madu.text, /피하거나 각오/);
  assert.ok(madu.priority > rumor.priority, "적대 순찰이 우선순위가 높다");
  // 정파 플레이어에게는 안심 정보
  const jeongpa = pickRoadRumor(baseCtx({
    player: { faction: "jeongpa", standing: 40, sectId: "wudang" },
    events: [patrolEv()],
  }));
  assert.match(jeongpa.text, /든든하겠소/);
});

test("소문: 도적·수배범·기연은 실제 데이터가 있을 때만, 없으면 지어내지 않는다", () => {
  assert.equal(pickRoadRumor(baseCtx()), null, "근거 없으면 소문 없음");
  const bandits = pickRoadRumor(baseCtx({ events: [{
    kind: "bandits", worldX: -150, worldZ: 0, createdGameMin: 9950,
    state: "demand", resolved: false, memberCount: 6,
  }] }));
  assert.equal(bandits.kind, "bandits");
  assert.match(bandits.text, /서쪽/);
  assert.match(bandits.text, /무리가 제법 크다/);
  const wanted = pickRoadRumor(baseCtx({ wanted: [{
    name: "현상수배범 흑삼", hubName: "항주", worldX: 0, worldZ: 400,
  }] }));
  assert.equal(wanted.kind, "wanted");
  assert.match(wanted.text, /흑삼/);
  assert.match(wanted.text, /항주 쪽/);
  assert.match(wanted.text, /남쪽/);
  const fortune = pickRoadRumor(baseCtx({ events: [{
    kind: "fortune_herb", worldX: 100, worldZ: 100, createdGameMin: 9900,
    state: "waiting", resolved: false,
  }] }));
  assert.equal(fortune.kind, "fortune");
  assert.match(fortune.text, /영약초/);
});

test("소문 신선도: 오래된 이동 세력 소식은 만료되고 나이가 표시된다", () => {
  assert.equal(rumorAgePhrase(60), "방금 전쯤");
  assert.equal(rumorAgePhrase(1000), "오늘");
  assert.equal(rumorAgePhrase(2000), "어제");
  assert.equal(rumorAgePhrase(4000), "며칠 전");
  const stale = pickRoadRumor(baseCtx({
    events: [patrolEv({ createdGameMin: 10000 - 4 * 1440 })],
  }));
  assert.equal(stale, null, "3일 넘은 순찰 소식은 버린다");
  const aging = pickRoadRumor(baseCtx({
    events: [patrolEv({ createdGameMin: 10000 - 2 * 1440 - 100 })],
  }));
  assert.match(aging.text, /며칠 전/);
  assert.match(aging.text, /자리를 옮겼을지도/);
  // 범위 밖 사건은 소문에 오르지 않는다
  assert.equal(pickRoadRumor(baseCtx({
    events: [patrolEv({ worldX: 5000, worldZ: 0 })],
  })), null);
});

test("소문 우선순위: 토벌 소집 같은 내게 닥친 일이 순찰 소문보다 앞선다", () => {
  const rumors = buildRoadRumors(baseCtx({
    events: [patrolEv()], pursuitDueGameMin: 11000,
  }));
  assert.equal(rumors[0].kind, "pursuit");
  assert.equal(rumors[1].kind, "patrol");
});

test("마교 순찰 노선은 접경 밖으로 나가지 않는다", () => {
  assert.equal(isMagyoPatrolRoute("magyo_hq", "magyo_outpost"), true);
  assert.equal(isMagyoPatrolRoute("magyo_outpost", "border_market"), true);
  assert.equal(isMagyoPatrolRoute("border_market", "kunlun"), false);
  assert.equal(isMagyoPatrolRoute("magyo_hq", "xian"), false);
  const sects = [
    { id: "magyo", name: "천마신교", faction: "magyo", homeHubId: "magyo_hq" },
    { id: "shaolin", name: "소림사", faction: "jeongpa", homeHubId: "shaolin" },
  ];
  const routes = [
    { from: "magyo_hq", to: "magyo_outpost" },
    { from: "magyo_outpost", to: "border_market" },
    { from: "border_market", to: "kunlun" },
    { from: "shaolin", to: "luoyang" },
    { from: "inn_village", to: "shaolin" },
  ];
  const cands = patrolRouteCandidates(sects, routes);
  const magyo = cands.filter((c: any) => c.sect.id === "magyo");
  assert.deepEqual(magyo.map((c: any) => c.toHubId),
    ["magyo_outpost"], "본산 출발 접경 노선만");
  assert.ok(cands.every((c: any) =>
    c.sect.faction !== "magyo" || isMagyoPatrolRoute(c.fromHubId, c.toHubId)));
  const shaolin = cands.filter((c: any) => c.sect.id === "shaolin");
  assert.deepEqual(shaolin.map((c: any) => c.toHubId).sort(),
    ["inn_village", "luoyang"]);
});

test("배선: 객잔 메뉴 길묻기·순찰 스폰·소문 근거 수집이 연결돼 있다", () => {
  const inn = read("../src/game/roadside-inn.js");
  assert.match(inn, /가까운 거점 길 묻기/);
  assert.match(inn, /askRoadsideDirections\(site, npc\.roadsideRole\)/);
  assert.match(inn, /askRoadsideDirections\(site, "guest"\)/);
  assert.match(inn, /buildRoadRumors\(roadRumorContext\(site\)\)/);
  assert.match(inn, /n\.job !== "wanted"/, "수배범은 실제 배치 데이터에서");
  const road = read("../src/game/road-events.js");
  assert.match(road, /ensureAmbientPatrols\(\)/);
  assert.match(road, /patrolRouteCandidates\(sects, WORLD_ROUTES\)/);
  assert.match(road, /kind === "patrol"/);
});
