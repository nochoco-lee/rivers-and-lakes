// 개방 정보망 혜택 (docs/info-network.md)
// 소속/지위·신용 차등, 실제 상태 파생 정확성, 쿨다운/비용, 구세이브/왕복.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bountyBackdealFeeRate, buildInfoLines, duePhrase, emptyInfoNetwork,
  emptyInfoSnapshot, infoAccess, infoCooldownLeftMin, infoProviderKind,
  recordInfoHeard, sanitizeInfoNetwork,
} from "../src/core/info-network.ts";
import { directionCost } from "../src/core/directions.ts";
import { gaebangRank } from "../src/core/sects.ts";
import { validateNpcMenus, menuAllowed } from "../src/core/npc-menus.ts";
import { validateGameSave, repairGameSave } from "../src/core/save.ts";

const outsider = { sectId: null, contribution: 0, credit: 20 };
const member = (contribution: number) =>
  ({ sectId: "gaebang", contribution, credit: 18 });

test("접근 차등: 개방 지위가 오를수록 싸고 멀리·일찍·자주 안다", () => {
  const outBeggar = infoAccess(outsider, "gaebang");
  const outInfo = infoAccess(outsider, "informant");
  assert.equal(outInfo.price, 10, "비소속 정보상은 기존 정보 거래 정가");
  assert.equal(outBeggar.price, 12);
  const ranks = [10, 30, 90, 200].map((c) => infoAccess(member(c), "gaebang"));
  assert.deepEqual(ranks.map((a) => a.gaebangRank), [0, 1, 2, 3]);
  assert.deepEqual(ranks.map((a) => a.price), [4, 2, 0, 0],
    "외문 4냥→정식 2냥→핵심 이상 무료");
  for (let i = 1; i < ranks.length; i++) {
    assert.ok(ranks[i].reachMeters > ranks[i - 1].reachMeters, "도달 거리 증가");
    assert.ok(ranks[i].earlyNewsMin > ranks[i - 1].earlyNewsMin, "조기 열람 증가");
    assert.ok(ranks[i].cooldownMin < ranks[i - 1].cooldownMin, "쿨다운 감소");
    assert.ok(ranks[i].maxLines >= ranks[i - 1].maxLines, "줄 수 증가");
  }
  assert.ok(ranks[0].reachMeters > outBeggar.reachMeters,
    "외문제자부터 외인보다 멀리 안다");
  // 하오문 정보상은 남의 망이라 개방 제자 우대가 작고 도달이 묶인다
  const memberInfo = infoAccess(member(200), "informant");
  assert.equal(memberInfo.price, 5);
  assert.equal(memberInfo.reachMeters, 2500);
  assert.equal(memberInfo.earlyNewsMin, 0);
  // 신용 단골/저신용 차등
  const trusted = infoAccess({ ...outsider, credit: 40 }, "informant");
  assert.equal(trusted.price, 8);
  assert.ok(trusted.reachMeters > outInfo.reachMeters);
  const low = infoAccess({ ...outsider, credit: 3 }, "informant");
  assert.equal(low.price, 14, "저신용 선불 웃돈");
  assert.equal(low.maxLines, 1);
  // 파문자는 개방 거지가 거부하지만 정보상 경로는 남는다
  const expelled = { ...outsider, expelledFromGaebang: true };
  assert.equal(infoAccess(expelled, "gaebang").refusedByGaebang, true);
  assert.equal(infoAccess(expelled, "informant").refusedByGaebang, false);
});

test("제공자 판정과 길값·뒷거래 수수료 우대", () => {
  assert.equal(infoProviderKind({ role: "beggar", job: "informant" }), "gaebang",
    "개방 정보 교환지기는 개방 쪽");
  assert.equal(infoProviderKind({ role: "sapa", job: "informant" }), "informant");
  assert.equal(infoProviderKind({ role: "commoner", job: "waiter" }), null,
    "점소이는 기존 정보 거래 경로");
  const beggar = { id: "b", name: "개방 거지", job: "beggar", role: "beggar", x: 0, z: 0 };
  assert.equal(directionCost(beggar, -1), 2);
  assert.equal(directionCost(beggar, 0), 1);
  assert.equal(directionCost(beggar, 1), 0, "정식제자부터 길값 무료");
  assert.equal(directionCost({ ...beggar, job: "informant", role: "sapa" }, 3), 3,
    "하오문 정보상은 개방 제자라도 길값 정가");
  assert.equal(bountyBackdealFeeRate(-1), 0.1);
  assert.equal(bountyBackdealFeeRate(0), 0.05);
  assert.equal(bountyBackdealFeeRate(1), 0);
  assert.equal(gaebangRank({ sectId: "gaebang", contribution: 90 }), 2);
  assert.equal(gaebangRank({ sectId: "huashan", contribution: 90 }), -1);
});

test("위험 소식은 실제 장부 상태에서만 파생된다", () => {
  const snap = emptyInfoSnapshot(10000);
  snap.bounty = { amount: 180, tier: 2, posterLine: "현상수배 180냥 (절도 2)",
    hunterDueGameMin: 10000 + 1440 };
  snap.revenge = { dueGameMin: 10000 + 3 * 1440, warned: false };
  snap.tabooPursuit = { dueGameMin: 10000 + 720, peakTier: 2 };
  snap.traces = [{ crimeName: "절도", stage: "용의자 좁혀짐", daysLeft: 2.2 }];
  snap.grudges = [{ name: "행상인", amount: 30, reason: "보따리를 열었다" },
    { name: "주민", amount: 5, reason: "사소한 다툼" }];
  snap.sectGrudges = [{ hubName: "화산 화산파", amount: 40 }];
  const access = infoAccess(member(200), "gaebang");
  const { lines } = buildInfoLines("danger", snap, access);
  const text = lines.join("\n");
  assert.ok(text.includes("정파 토벌대") && text.includes("반나절 안에"), text);
  assert.ok(text.includes("현상수배 180냥") && text.includes("내일쯤"), text);
  assert.ok(text.includes("복수자") && text.includes("약 3일 뒤"), text);
  assert.ok(text.includes("절도 사건") && text.includes("약 3일"), text);
  assert.ok(text.includes("행상인") && text.includes("보따리를 열었다"), text);
  assert.ok(!text.includes("주민"), "얕은 원한(10 미만)은 소식으로 안 판다");
  assert.ok(lines.length <= access.maxLines);
  // 아무 일도 없으면 없다고 말한다 (지어내지 않음)
  const calm = buildInfoLines("danger", emptyInfoSnapshot(0),
    infoAccess(outsider, "informant")).lines;
  assert.equal(calm.length, 1);
  assert.ok(calm[0].includes("뒤를 쫓는 소식은 없다"));
  assert.equal(duePhrase(0, -10), "오늘 안에");
  assert.equal(duePhrase(0, 5 * 1440), "약 5일 뒤");
});

test("먼 소식: 개방 제자는 객잔에 닿기 전 소식을 미리 안다", () => {
  const snap = emptyInfoSnapshot(10000);
  snap.worldNews = [
    { id: "n1", text: "녹림이 표행을 털었다", severity: 2,
      createdGameMin: 9000, arriveGameMin: 11000, hubName: "태행산", read: false },
    { id: "n2", text: "이미 읽은 소식", severity: 3,
      createdGameMin: 8000, arriveGameMin: 8500, hubName: null, read: true },
    { id: "n3", text: "항주에 비단이 풀렸다", severity: 1,
      createdGameMin: 9500, arriveGameMin: 9900, hubName: "항주", read: false },
  ];
  snap.front = { statusLine: "접경 전선은 마교가 우세하다.",
    noteworthy: true, log: [{ gameMin: 9900, text: "보급 행렬이 습격당했다." }] };
  const out = buildInfoLines("world", snap, infoAccess(outsider, "informant"));
  assert.ok(!out.lines.some((l) => l.includes("녹림이 표행")),
    "외인은 아직 안 닿은 소식을 모른다");
  assert.ok(out.lines.some((l) => l.includes("항주")), "닿은 소식은 안다");
  assert.deepEqual(out.newsIds, ["n3"], "들은 소식만 읽음 처리 대상");
  const mem = buildInfoLines("world", snap, infoAccess(member(30), "gaebang"));
  assert.ok(mem.lines.some((l) => l.includes("녹림이 표행") &&
    l.includes("아직 객잔에는 안 퍼진")), "정식제자는 하루 일찍 안다");
  assert.ok(mem.lines.some((l) => l.includes("접경 전선은 마교가 우세")));
  assert.ok(mem.newsIds.includes("n1") && !mem.newsIds.includes("n2"));
});

test("일거리·길 소식은 도달 거리로 갈리고 장소·인물·행동이 보인다", () => {
  const snap = emptyInfoSnapshot(0);
  snap.activeQuests = [{ title: "약초 채집", stageText: "객잔 마을 뒤 산에서 약초 3포기를 캐라" }];
  snap.questLeads = [
    { title: "표행 호위", giverName: "표국주", hubName: "개봉",
      distMeters: 800, rewardGold: 70 },
    { title: "접경 순찰", giverName: "곤륜 순찰 제자", hubName: "황사진 접경 시장",
      distMeters: 6000, rewardGold: 120 },
  ];
  snap.roadEvents = [
    { kind: "caravan", state: "traveling", originName: "개봉",
      destName: "항주", distMeters: 500, bearingName: "동쪽",
      tollGold: 0, revealed: false, hideoutDistMeters: null,
      hideoutBearingName: null },
    { kind: "bandit_ambush", state: "demanding_toll", originName: null,
      destName: null, distMeters: 3000, bearingName: "북쪽",
      tollGold: 25, revealed: false, hideoutDistMeters: 3200,
      hideoutBearingName: "북동쪽" },
    { kind: "fortune", state: "waiting", originName: null, destName: null,
      distMeters: 400, bearingName: "서쪽", tollGold: 0, revealed: false,
      hideoutDistMeters: null, hideoutBearingName: null },
  ];
  const outWork = buildInfoLines("work", snap,
    infoAccess(outsider, "informant")).lines.join("\n");
  assert.ok(outWork.includes("개봉") && outWork.includes("표국주"), outWork);
  assert.ok(!outWork.includes("황사진"), "외인 도달 거리 밖 의뢰는 모른다");
  const memWork = buildInfoLines("work", snap,
    infoAccess(member(90), "gaebang")).lines.join("\n");
  assert.ok(memWork.includes("황사진 접경 시장") &&
    memWork.includes("곤륜 순찰 제자") && memWork.includes("120냥"), memWork);
  const outRoads = buildInfoLines("roads", snap,
    infoAccess(outsider, "gaebang")).lines.join("\n");
  assert.ok(outRoads.includes("표행") && outRoads.includes("항주"), outRoads);
  assert.ok(!outRoads.includes("통행료"), "먼 녹림 길목은 외인이 모른다");
  assert.ok(!outRoads.includes("기연"), "기연 소문은 핵심제자부터");
  const memRoads = buildInfoLines("roads", snap,
    infoAccess(member(90), "gaebang")).lines.join("\n");
  assert.ok(memRoads.includes("통행료 25냥"), memRoads);
  assert.ok(memRoads.includes("기연"), memRoads);
});

test("쿨다운: 주제 기준이라 거지를 바꿔도 반복 청취가 막힌다", () => {
  const access = infoAccess(outsider, "gaebang");
  let state = emptyInfoNetwork();
  assert.equal(infoCooldownLeftMin(state, "world", 1000, access), 0);
  state = recordInfoHeard(state, "world", 1000);
  assert.equal(state.heardCount, 1);
  assert.equal(infoCooldownLeftMin(state, "world", 1000, access), 720);
  assert.equal(infoCooldownLeftMin(state, "danger", 1000, access), 0,
    "다른 주제는 따로 들을 수 있다");
  assert.equal(infoCooldownLeftMin(state, "world", 1720, access), 0);
  const memberAccess = infoAccess(member(200), "gaebang");
  assert.ok(infoCooldownLeftMin(state, "world", 1000, memberAccess) <
    infoCooldownLeftMin(state, "world", 1000, access),
    "지위가 높으면 같은 기록으로도 쿨다운이 짧다");
});

test("세이브: 구버전 호환·왕복·깨진 값 복구", () => {
  assert.deepEqual(sanitizeInfoNetwork(undefined), emptyInfoNetwork());
  assert.deepEqual(sanitizeInfoNetwork({ lastByTopic: { world: 500, bogus: 1,
    danger: -3 }, heardCount: 2.7 }),
    { lastByTopic: { world: 500 }, heardCount: 2 });
  const good = {
    schemaVersion: 1, savedAtGameMin: 2000, faction: "jeongpa",
    locationId: "gaebang", gameMin: 2000, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 26, credit: 18, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: ["gaebang"], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {},
    factionGrudges: {},
  };
  // 구버전(infoNetwork 없음) 통과, 새 상태 왕복 보존
  assert.equal(validateGameSave(good).ok, true, "구버전 세이브 호환");
  const withInfo = { ...good,
    infoNetwork: { lastByTopic: { world: 1500, danger: 1900 }, heardCount: 3 } };
  assert.equal(validateGameSave(withInfo).ok, true);
  assert.deepEqual(sanitizeInfoNetwork(
    JSON.parse(JSON.stringify(withInfo.infoNetwork))), withInfo.infoNetwork,
    "세이브 왕복");
  // 깨진 쿨다운은 검증 거부 + 복구 시 그 필드만 버린다
  const broken = { ...good,
    infoNetwork: { lastByTopic: { world: "어제" }, heardCount: -1 } };
  assert.equal(validateGameSave(broken).ok, false);
  const repaired = repairGameSave(broken);
  assert.ok(repaired && validateGameSave(repaired.data).ok);
  assert.equal((repaired.data as { infoNetwork?: unknown }).infoNetwork,
    undefined);
});

test("메뉴 게이트: 거지·정보상에게만 개방 정보망이 붙는다", () => {
  const data = JSON.parse(readFileSync(
    new URL("../data/npc-menus.json", import.meta.url), "utf8"));
  assert.deepEqual(validateNpcMenus(data), []);
  const gates = data.gates;
  assert.equal(menuAllowed("gaebang_info",
    { name: "개방 거지", job: "beggar", role: "beggar" }, gates), true);
  assert.equal(menuAllowed("gaebang_info",
    { name: "하오문 정보상", job: "informant", role: "sapa" }, gates), true);
  assert.equal(menuAllowed("gaebang_info",
    { name: "무림맹 제자", job: "martial", role: "martial" }, gates), false);
  assert.equal(menuAllowed("gaebang_info",
    { name: "주민", job: "resident", role: "commoner" }, gates), false);
  assert.equal(menuAllowed("info_trade",
    { name: "점소이", job: "waiter", role: "commoner" }, gates), true);
  assert.equal(menuAllowed("info_trade",
    { name: "정보상", job: "informant", role: "sapa" }, gates), false,
    "정보상은 개방 정보망 메뉴로 일원화");
});
