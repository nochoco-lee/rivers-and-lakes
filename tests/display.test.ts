// 표시 설정 검증: 인근 거점 안내 온오프 (docs/directions.md).
// 기본 켜짐, 명시적으로 끈 경우만 꺼지고, 세이브 검증·복구는
// 소리 설정(audio)과 같은 방식으로 display를 다룬다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultDisplaySettings, sanitizeDisplaySettings, nearbyHubGuideVisible,
} from "../src/core/display.ts";
import {
  validateGameSave, repairGameSave, SAVE_SCHEMA_VERSION,
} from "../src/core/save.ts";

test("표시 설정: 기본 켜짐, false만 끄고 깨진 값은 켜짐으로 정리", () => {
  assert.deepEqual(defaultDisplaySettings(), { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings(undefined), { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings(null), { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings("꺼짐"), { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings({}), { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: "no" }),
    { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: true }),
    { nearbyHubGuide: true });
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: false }),
    { nearbyHubGuide: false });
});

test("인근 거점 안내: 야외 + 켜짐일 때만 보인다", () => {
  assert.equal(nearbyHubGuideVisible(true, { nearbyHubGuide: true }), true);
  assert.equal(nearbyHubGuideVisible(true, { nearbyHubGuide: false }), false);
  assert.equal(nearbyHubGuideVisible(true, undefined), true); // 구버전 세이브
  assert.equal(nearbyHubGuideVisible(false, { nearbyHubGuide: true }), false);
  assert.equal(nearbyHubGuideVisible(false, { nearbyHubGuide: false }), false);
});

test("세이브: display 검증·복구 (구버전 통과, 깨진 값은 버리고 복구)", () => {
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 2000, faction: "nangin",
    locationId: "hangzhou", gameMin: 2000, timeScale: 6, debt: 20,
    player: { pos: { x: 1, y: 0, z: 2 }, yaw: 0, hp: 80, maxHp: 100, energy: 90,
      gold: 123, standing: 42, credit: 33, heat: 0, disguised: false,
      accusationCount: 1, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: true, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: ["hangzhou"], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true, "구버전 세이브(display 없음) 통과");
  assert.equal(validateGameSave(
    { ...good, display: { nearbyHubGuide: false } }).ok, true);
  assert.equal(validateGameSave(
    { ...good, display: { nearbyHubGuide: "no" } }).ok, false);
  assert.equal(validateGameSave({ ...good, display: 3 }).ok, false);
  const repaired = repairGameSave({ ...good, display: { nearbyHubGuide: "no" } });
  assert.ok(repaired && validateGameSave(repaired.data).ok,
    "깨진 display만 버리고 복구");
  assert.equal((repaired!.data as { display?: unknown }).display, undefined);
});
