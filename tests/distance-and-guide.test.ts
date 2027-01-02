// 무협 거리 단위(리·시진·반나절·며칠 길·보·장·척) + 야외 인근 거점 안내 기본 꺼짐 검증
// 2026-12-31 사용자 지시(#4620·#4925): "미터로 표시하지 말고, 무협세계관에 맞는 단위와
// 실제 중국 거리 기반으로 대답... 600m 이러면 세계관이 너무 작아보여."
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GEOGRAPHY } from "../src/core/geography.ts";
import * as Core from "../src/core/distance.ts";
import * as Game from "../src/game/distance.js";
import {
  DISPLAY_SETTINGS_REV, defaultDisplaySettings, sanitizeDisplaySettings,
  nearbyHubGuideVisible,
} from "../src/core/display.ts";
import * as GameDisplay from "../src/game/display.js";
import { answerDirections } from "../src/core/directions.ts";
import {
  buildInfoLines, emptyInfoSnapshot, infoAccess,
} from "../src/core/info-network.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const hub = (id: string) => GEOGRAPHY.hubs.find((h) => h.id === id)!;

test("지리 데이터: 54거점 전부 유효한 실제 위경도를 가진다", () => {
  // 2027-01-02 Batch A 7세력 추가 (29 → 36) · Batch B 7세력 추가 (36 → 43) · Batch C 8거점 추가 (43 → 51) · Batch D 2거점 추가 (51 → 53) · Batch E 1거점 추가 (53 → 54)
  assert.equal(GEOGRAPHY.hubs.length, 54);
  for (const h of GEOGRAPHY.hubs) {
    assert.ok(Number.isFinite(h.lon) && h.lon > 70 && h.lon < 135, `${h.id} lon=${h.lon}`);
    assert.ok(Number.isFinite(h.lat) && h.lat > 15 && h.lat < 55, `${h.id} lat=${h.lat}`);
    assert.equal(Core.haversineKm(h, h), 0, `${h.id} 자기 자신과의 거리 0`);
  }
});

test("실제 중국 거리(하버사인): 다섯 쌍이 상식 범위의 km·리(里)로 나온다", () => {
  const samples: [string, string, number, number][] = [
    // [from, to, 최소 km, 최대 km]
    ["shaolin", "luoyang", 50, 90],      // 숭산 소림사 ↔ 낙양
    ["luoyang", "kaifeng", 150, 200],    // 낙양 ↔ 개봉
    ["hangzhou", "suzhou", 90, 150],     // 항주 ↔ 소주
    ["chengdu", "chongqing", 230, 300],  // 성도 ↔ 중경
    ["xian", "luoyang", 280, 360],       // 서안 ↔ 낙양
  ];
  for (const [a, b, lo, hi] of samples) {
    const km = Core.haversineKm(hub(a), hub(b));
    assert.ok(Number.isFinite(km) && km >= lo && km <= hi, `${a}↔${b} ${km.toFixed(1)}km ∈ ${lo}..${hi}`);
    assert.ok(Math.abs(Core.haversineKm(hub(b), hub(a)) - km) < 1e-9, "대칭");
    const li = Core.kmToLi(km);
    assert.ok(Math.abs(li - km * 2) < 1e-9, "1리 = 0.5km");
    const text = Core.formatLi(km);
    assert.match(text, /^약 [\d,]+리$/, `${a}↔${b} → ${text}`);
    assert.ok(!/m\b|km|미터/.test(text), `미터 단위 미노출: ${text}`);
  }
  // 대표값 못박기 (geography.json 좌표 그대로 — 소수점 반올림은 10리 단위)
  assert.equal(Core.formatLi(Core.haversineKm(hub("luoyang"), hub("kaifeng"))), "약 340리");
  assert.equal(Core.formatLi(Core.haversineKm(hub("shaolin"), hub("luoyang"))), "약 150리");
  assert.equal(Core.formatLi(Core.haversineKm(hub("hangzhou"), hub("suzhou"))), "약 240리");
  assert.equal(Core.formatLi(Core.haversineKm(hub("chengdu"), hub("chongqing"))), "약 540리");
  assert.equal(Core.formatLi(Core.haversineKm(hub("xian"), hub("luoyang"))), "약 650리");
});

test("전 쌍(43×43) 거리: 0/NaN/Infinity가 없고 0 이상 유한하다", () => {
  for (const a of GEOGRAPHY.hubs) for (const b of GEOGRAPHY.hubs) {
    const km = Core.haversineKm(a, b);
    assert.ok(Number.isFinite(km) && km >= 0, `${a.id}↔${b.id} ${km}`);
    if (a.id !== b.id) assert.ok(km > 0, `${a.id}↔${b.id} > 0`);
    const li = Core.kmToLi(km);
    assert.ok(Number.isFinite(li) && li >= 0);
    const t = Core.distanceSpeech(km);
    assert.ok(!/NaN|Infinity|undefined/.test(t), `문구 이상: ${t}`);
  }
});

test("리(里) 반올림 경계: 10리 미만 1리, 100리 미만 5리, 그 위 10리", () => {
  assert.equal(Core.roundLi(0), 0);
  assert.equal(Core.roundLi(-3), 0);
  assert.equal(Core.roundLi(NaN), 0);
  assert.equal(Core.roundLi(Infinity), 0);
  assert.equal(Core.roundLi(0.4), 1);
  assert.equal(Core.roundLi(4.4), 4);
  assert.equal(Core.roundLi(9.6), 10);
  assert.equal(Core.roundLi(12), 10);
  assert.equal(Core.roundLi(13), 15);
  assert.equal(Core.roundLi(97), 95);
  assert.equal(Core.roundLi(105), 110);
  assert.equal(Core.formatLi(0), "바로 앞");
  assert.equal(Core.formatLi(0.6), "약 1리");
  assert.equal(Core.formatLi(50), "약 100리");
  assert.equal(Core.formatLi(500), "약 1,000리");
  assert.equal(Core.formatLi(NaN), "바로 앞");
  assert.equal(Core.formatLi(Infinity), "바로 앞");
});

test("여정 시간: 시진·반나절·며칠 길 (도보/말)", () => {
  const w = (li: number) => Core.travelTimePhrase(li, "walk");
  assert.equal(w(0), "바로 앞");
  assert.equal(w(5), "반 시진");
  assert.equal(w(10), "한 시진");
  assert.equal(w(20), "두 시진");
  assert.equal(w(40), "반나절");
  assert.equal(w(70), "하루 길");
  assert.equal(w(71), "이틀 길");
  assert.equal(w(140), "이틀 길");
  assert.equal(w(141), "사흘 길");
  assert.equal(w(350), "닷새 길");
  assert.equal(w(700), "열흘 길");
  assert.equal(w(701), "열흘 남짓");
  assert.equal(w(1000), "보름 길");
  assert.equal(w(1500), "약 20일 길");
  const h = (li: number) => Core.travelTimePhrase(li, "horse");
  assert.equal(h(11), "반 시진");
  assert.equal(h(22), "한 시진");
  assert.equal(h(44), "두 시진");
  assert.equal(h(88), "반나절");
  assert.equal(h(150), "하루 길");
  assert.equal(h(300), "이틀 길");
  assert.equal(h(301), "사흘 길");
  assert.equal(Core.distanceSpeech(85), "약 170리 (걸어서 사흘 길, 말로 이틀 길)");
  // 게임 시간 → 시진/날 표현
  assert.equal(Core.gameHoursText(1), "반 시진");
  assert.equal(Core.gameHoursText(2), "한 시진");
  assert.equal(Core.gameHoursText(4), "두 시진");
  assert.equal(Core.gameHoursText(6), "반나절");
  assert.equal(Core.gameHoursText(12), "하루 길");
  assert.equal(Core.gameHoursText(24), "이틀 길");
});

test("근거리·높이: 보(1.5m)·장(3.3m)·척(0.33m)", () => {
  assert.equal(Core.shortDistanceText(0.2), "1척");
  assert.equal(Core.shortDistanceText(0.9), "3척");
  assert.equal(Core.shortDistanceText(1.5), "1보");
  assert.equal(Core.shortDistanceText(42), "28보");
  assert.equal(Core.shortDistanceText(44.9), "30보");
  assert.equal(Core.shortDistanceText(45), "14장");
  assert.equal(Core.shortDistanceText(100), "30장");
  assert.equal(Core.heightText(0.5), "2척");
  assert.equal(Core.heightText(2.51), "8척");
  assert.equal(Core.heightText(4.45), "1.3장");
  assert.equal(Core.heightText(61.58), "19장");
  assert.equal(Core.elevationText(1500), "약 455장");
  assert.equal(Core.elevationText(0), "평지");
  assert.equal(Core.rideDistanceText(0), "0리");
  assert.equal(Core.rideDistanceText(1000), "약 202리");
  assert.equal(Core.speedRatioText(14.3), "도보의 2.6배");
  assert.equal(Core.formatGameMeters(1000), "약 200리");
  assert.equal(Core.worldHubKm(0, 0, hub("luoyang"), GEOGRAPHY),
    Core.haversineKm(GEOGRAPHY.origin, hub("luoyang")), "월드→위경도 투영");
});

test("코어 src/core/distance.ts ↔ 브라우저 미러 src/game/distance.js 완전 일치", () => {
  const grid = [NaN, Infinity, -Infinity, -5, 0, 0.01, 0.33, 0.5, 1.5, 3.3, 5, 10, 42, 44.9, 45,
    70, 100, 140, 150, 300, 700, 1000, 12345.6];
  for (const x of grid) {
    for (const k of ["roundLi", "formatLi", "formatLiFromLi", "shortDistanceText", "heightText",
      "elevationText", "formatGameMeters", "rideDistanceText", "speedRatioText", "gameHoursText"] as const) {
      assert.deepEqual((Game as any)[k](x), (Core as any)[k](x), `${k}(${x})`);
    }
    for (const mode of ["walk", "horse"] as const) {
      assert.equal(Game.travelTimePhrase(x, mode), Core.travelTimePhrase(x, mode),
        `travelTimePhrase(${x},${mode})`);
    }
    assert.equal(Game.distanceSpeech(x), Core.distanceSpeech(x), `distanceSpeech(${x})`);
  }
  for (let i = 0; i < GEOGRAPHY.hubs.length; i++) {
    for (let j = 0; j < GEOGRAPHY.hubs.length; j += 4) {
      const a = GEOGRAPHY.hubs[i], b = GEOGRAPHY.hubs[j];
      assert.equal(Game.haversineKm(a, b), Core.haversineKm(a, b), `${a.id}↔${b.id}`);
    }
  }
  // 미러는 의존성 없는 순수 모듈
  assert.ok(!/^\s*import\s/m.test(read("../src/game/distance.js")), "distance.js 순수 모듈");
});

test("야외 인근 거점 안내 기본값 OFF — 코어·게임 미러·구 세이브 이행", () => {
  assert.equal(DISPLAY_SETTINGS_REV, 2);
  assert.deepEqual(defaultDisplaySettings(), { nearbyHubGuide: false, rev: 2 });
  assert.deepEqual(GameDisplay.defaultDisplaySettings(), { nearbyHubGuide: false, rev: 2 });
  assert.equal(GameDisplay.nearbyHubGuideVisible(true, GameDisplay.getDisplaySettings()), false,
    "새 설정 기본값으로는 야외에서 자동 안내 없음");
  // 사용자가 직접 켜면 유지(세이브 rev 2), 끄면 다시 꺼짐
  assert.equal(GameDisplay.setNearbyHubGuide(true), true);
  assert.equal(GameDisplay.nearbyHubGuideVisible(true, GameDisplay.getDisplaySettings()), true);
  assert.deepEqual(GameDisplay.getDisplaySettings(), { nearbyHubGuide: true, rev: 2 });
  assert.equal(GameDisplay.setNearbyHubGuide(false), false);
  assert.equal(GameDisplay.nearbyHubGuideVisible(true, GameDisplay.getDisplaySettings()), false);
  // 구 세이브(true 자동 저장)는 꺼짐으로 이행, 개정 2의 명시 true만 켜짐
  assert.equal(nearbyHubGuideVisible(true, { nearbyHubGuide: true }), false);
  assert.equal(nearbyHubGuideVisible(true, { nearbyHubGuide: true, rev: 2 }), true);
  assert.equal(sanitizeDisplaySettings({ nearbyHubGuide: true }).nearbyHubGuide, false);
  // 설정 토글 버튼은 수동 편의 옵션으로 남아 있고 기본 표시가 "꺼짐"
  const html = read("../index.html");
  assert.match(html, /id="btnHubGuide" aria-pressed="false"[^>]*>🧭 인근 거점 안내 꺼짐</);
  const ui = read("../src/game/ui.js");
  assert.ok(ui.includes("nearbyHubGuideVisible(!!S.wilderness, getDisplaySettings())"),
    "야외 자동 배지는 설정을 따른다");
  assert.ok(ui.includes("toggleQuestPanel") || html.includes("compassQuestDot"),
    "퀘스트 목표 점·추적기는 그대로 남는다");
});

test("플레이어 문구 스모크: 길 묻기·정보망·주요 UI 모듈에 m/km/미터가 새지 않는다", () => {
  // 1) 길 묻기 답변 (거점 안 — 보/장)
  const place = { id: "p1", name: "점심포", x: 42, z: 34, facility: "shop",
    zoneName: "시전 거리", zoneKind: "border" };
  const ans = answerDirections(
    { id: "inf1", name: "하오문 정보원", job: "informant", role: "commoner", x: 0, z: 34 },
    place, { x: 0, z: 34 }, []);
  assert.ok(ans.text.includes("28보"), ans.text);
  assert.ok(!/\d+\s*(m|km)\b|미터/.test(ans.text), ans.text);
  const far = answerDirections(
    { id: "inf2", name: "하오문 정보원", job: "informant", role: "commoner", x: 0, z: 0 },
    { id: "p2", name: "성문", x: 120, z: 0 }, { x: 0, z: 0 }, []);
  assert.ok(far.text.includes("장"), far.text);
  assert.ok(!/\d+\s*(m|km)\b|미터/.test(far.text), far.text);

  // 2) 개방 정보망 문구 (월드 m → 실제 거리 리)
  const snap = emptyInfoSnapshot(0);
  snap.questLeads = [{ title: "표행 호위", giverName: "표국주", hubName: "개봉",
    distMeters: 800, rewardGold: 70 }];
  snap.roadEvents = [{ kind: "caravan", state: "traveling", originName: "개봉",
    destName: "항주", distMeters: 500, bearingName: "동쪽", tollGold: 0,
    revealed: false, hideoutDistMeters: null, hideoutBearingName: null }];
  const access = infoAccess({ sectId: "gaebang", contribution: 200, credit: 18 }, "gaebang");
  const lines = [...buildInfoLines("work", snap, access).lines,
    ...buildInfoLines("roads", snap, access).lines].join("\n");
  assert.ok(lines.includes("리"), lines);
  assert.ok(!/\d+\s*(m|km)\b|미터/.test(lines), lines);

  // 3) 플레이어가 읽는 게임 모듈의 템플릿 문자열에 m/km/m/s가 남지 않았다 (주석 제외)
  const modules = ["ui", "map", "actions", "roadside-inn", "road-events", "info-network",
    "horse", "wilderness", "river", "sim", "org-vault", "courtyard-pilot", "directions"];
  const bad = /\$\{[^{}]*\}(m|km)(?![a-zA-Z])|m\/s|미터/;
  for (const m of modules) {
    const code = read(`../src/game/${m}.js`).split("\n")
      .filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
    assert.ok(!bad.test(code), `${m}.js 에 미터 단위 문구가 남아 있다`);
  }
});
