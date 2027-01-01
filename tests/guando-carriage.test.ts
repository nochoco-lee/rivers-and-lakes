// tests/guando-carriage.test.ts — 관도 마차 (2027-01-01 사용자 지시)
// 거점↔거점 주기 운행, 길막힘 경고→공격, 중간 탑승 요금·예외, 상한·주기.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import * as game from "../src/game/guando-carriage.js";
import * as core from "../src/core/guando-carriage.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const roadEvents = read("../src/game/road-events.js");

test("코어·게임 미러 상수가 같다", () => {
  for (const k of [
    "GUANDO_CARRIAGE_MAX", "GUANDO_CARRIAGE_SPAWN_INTERVAL_GAME_MIN",
    "GUANDO_CARRIAGE_SPEED", "BLOCK_CORRIDOR_HALF_WIDTH",
    "BLOCK_DETECT_AHEAD", "BLOCK_STOP_AHEAD", "BLOCK_WARN2_AFTER_SEC",
    "BLOCK_ATTACK_AFTER_SEC", "BLOCK_DEESCALATE_DIST",
  ] as const) assert.equal((game as any)[k], (core as any)[k], k);
  assert.ok(core.GUANDO_CARRIAGE_MAX <= 3, "성능 상한");
  assert.ok(core.BLOCK_ATTACK_AFTER_SEC > core.BLOCK_WARN2_AFTER_SEC,
    "경고 두 번 뒤 공격");
});

test("길막힘 판정: 앞 회랑만 막은 것이고 옆·뒤는 아니다", () => {
  // heading 0 = +z 방향 진행. 마차 원점 기준.
  const at = (playerX: number, playerZ: number) =>
    core.carriageBlockGeometry({
      carriageX: 0, carriageZ: 0, heading: 0, playerX, playerZ });
  assert.equal(at(0, 10).blocking, true, "정면 10m");
  assert.equal(at(2, 6).blocking, true, "회랑 안쪽");
  assert.equal(at(4, 10).blocking, false, "길옆으로 비켜 있음");
  assert.equal(at(0, -8).blocking, false, "마차 뒤");
  assert.equal(at(0, 30).blocking, false, "아직 멀다");
  assert.equal(at(0, 10).ahead, 10);
  // 반대 방향 마차(heading π)는 -z 쪽이 앞이다
  const rev = core.carriageBlockGeometry({
    carriageX: 0, carriageZ: 0, heading: Math.PI, playerX: 0, playerZ: -9 });
  assert.equal(rev.blocking, true);
  assert.ok(rev.ahead > 8.9 && rev.ahead < 9.1);
});

test("경고 단계: 1차→2차→공격, 비키면 풀리고 걷는 중엔 안 오른다", () => {
  const step = (prev: any, over: any = {}) => core.nextBlockState(prev, {
    blocking: true, standing: true, dtSec: 1,
    distToPlayer: 7, playerDowned: false, ...over });
  let s = { stage: 0 as const, blockedSec: 0 };
  let r = step(s); s = r.state as any;
  assert.equal(r.action, "warn1");
  for (let i = 0; i < 3; i++) { r = step(s); s = r.state as any; }
  assert.equal(s.stage, 1, "4초까지는 1차 경고");
  r = step(s); s = r.state as any;
  assert.equal(r.action, "warn2", "5초에 2차 경고");
  for (let i = 0; i < 5; i++) { r = step(s); s = r.state as any; }
  assert.equal(s.stage, 2, "10초까지는 공격 안 함");
  r = step(s); s = r.state as any;
  assert.equal(r.action, "attack", "11초에 공격");
  assert.equal(s.stage, 3);
  // 공격 단계: 회랑만 벗어나서는 안 풀리고, 멀리 물러나면 풀린다
  r = step(s, { blocking: false, distToPlayer: 12 });
  assert.equal(r.action, "hold");
  r = step(s, { blocking: false, distToPlayer: 40 });
  assert.equal(r.action, "resume");
  assert.equal(r.state.stage, 0);
  // 쓰러지면 풀린다 (시체를 치지 않는다)
  r = step(s, { playerDowned: true });
  assert.equal(r.action, "resume");
  // 경고 단계에서 비키면 즉시 풀린다
  r = step({ stage: 2, blockedSec: 8 }, { blocking: false });
  assert.equal(r.action, "resume");
  // 길 위를 걸어 이동 중이면 타이머가 오르지 않는다
  r = step({ stage: 1, blockedSec: 4 },
    { standing: false, dtSec: 30 });
  assert.equal(r.action, "none");
  assert.equal(r.state.blockedSec, 4);
});

test("감속: 앞 간격이 좁을수록 느려지고 최소 간격에서 선다", () => {
  assert.equal(core.blockedCarriageSpeed(7, 30), 7);
  assert.equal(core.blockedCarriageSpeed(7, core.BLOCK_STOP_AHEAD), 0);
  assert.equal(core.blockedCarriageSpeed(7, 3), 0, "플레이어를 치지 않는다");
  const mid = core.blockedCarriageSpeed(7, 10);
  assert.ok(mid > 0 && mid < 7, `중간 감속 ${mid}`);
});

test("스폰 상한·주기: 최대 3대, 줄면 간격을 두고 다시 채운다", () => {
  assert.equal(core.guandoSpawnAllowed(
    { activeGuando: 3, lastSpawnGameMin: null, nowGameMin: 0 }), false);
  assert.equal(core.guandoSpawnAllowed(
    { activeGuando: 0, lastSpawnGameMin: null, nowGameMin: 0 }), true);
  assert.equal(core.guandoSpawnAllowed(
    { activeGuando: 2, lastSpawnGameMin: 1000, nowGameMin: 1100 }), false,
    "주기 전에는 안 채운다");
  assert.equal(core.guandoSpawnAllowed(
    { activeGuando: 2, lastSpawnGameMin: 1000,
      nowGameMin: 1000 + core.GUANDO_CARRIAGE_SPAWN_INTERVAL_GAME_MIN }), true);
});

test("중간 탑승 요금: 남은 거리 비례, 중간에서 타면 싸다", () => {
  const far = core.guandoFare(1200);
  const near = core.guandoFare(300);
  assert.ok(far > near, `${far} > ${near}`);
  assert.ok(core.guandoFare(0) >= 5, "기본료 하한");
  assert.ok(core.guandoFare(1200, { jeongpaTrend: 80 }) < far, "동향 할인");
  assert.ok(core.guandoFare(1200, { credit: 100 }) < far, "신용 할인");
  // 게임 미러와 같은 값
  assert.equal(game.guandoFare(777, { credit: 60 }),
    core.guandoFare(777, { credit: 60 }));
});

test("탑승 예외: 돈 부족·전투 중·적대·마부 쓰러짐은 거부한다", () => {
  const base = { gold: 100, fare: 30, inCombat: false,
    alreadyRiding: false, carriageHostile: false,
    driverDown: false, occupied: false };
  assert.equal(core.boardingCheck(base).ok, true);
  assert.equal(core.boardingCheck({ ...base, gold: 10 }).reason,
    "insufficient_gold");
  assert.equal(core.boardingCheck({ ...base, inCombat: true }).reason,
    "in_combat");
  assert.equal(core.boardingCheck({ ...base, carriageHostile: true }).reason,
    "carriage_hostile");
  assert.equal(core.boardingCheck({ ...base, driverDown: true }).reason,
    "driver_down");
  assert.equal(core.boardingCheck({ ...base, alreadyRiding: true }).reason,
    "already_riding");
  assert.equal(core.boardingCheck({ ...base, occupied: true }).reason,
    "occupied");
});

test("게임 연동: 곡선 관도 운행·경고 공격·중간 탑승이 배선돼 있다", () => {
  // 주기 유지 + 업데이트 루프 호출
  assert.match(roadEvents, /export function ensureAmbientGuandoCarriages/);
  assert.match(roadEvents, /ensureAmbientGuandoCarriages\(\);/);
  assert.match(roadEvents, /guandoSpawnAllowed/);
  // 굽은 관도 곡선을 호길이로 따라간다 (직선 지름길 아님)
  assert.match(roadEvents, /imperialRoadGeometry\(ev\.originHubId, ev\.destHubId\)/);
  assert.match(roadEvents, /imperialRoadTAtArc/);
  assert.match(roadEvents, /ev\.routeArc \+= ev\.routeDir \* speed \* dt/);
  // 도착하면 반대 방향으로 돌아간다 (일회성 역참 마차와 다름)
  assert.match(roadEvents, /ev\.routeDir = -ev\.routeDir/);
  // 길막힘 경고 2단계 뒤 마부·호위 적대 전환
  assert.match(roadEvents, /비켜 주시오/);
  assert.match(roadEvents, /검으로 치우겠소/);
  assert.match(roadEvents, /action === "attack"[\s\S]{0,200}hostileT = 30/);
  // 중간 탑승: 남은 호길이 요금 + 예외 판정 + 목적지는 다음 거점
  assert.match(roadEvents, /guandoFare\(remainingDist\(\)/);
  assert.match(roadEvents, /boardingCheck\(\{/);
  assert.match(roadEvents, /관도 마차에 탄다/);
  // 내리면 마차는 계속 가고(사라지지 않음), 만료로도 안 사라진다
  assert.match(roadEvents, /ev\.kind === "carriage" && ev\.guando/);
  assert.match(roadEvents, /ev\.kind !== "caravan" && !ev\.guando/);
  // 배경 교통은 길 위 사건 상한과 따로 센다
  assert.match(roadEvents, /!e\.resolved && !e\.ambient/);
});
