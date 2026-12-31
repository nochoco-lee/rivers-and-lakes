// 표시 설정 검증: 인근 거점 안내 온오프 (docs/directions.md).
// 2026-12-31 사용자 지시(#4925): 거점 밖 자동 인근 거점 안내는 기본 꺼짐.
// 개정 2(rev) 세이브에서 사용자가 직접 켠 값만 유지하고, 개정 2 이전 세이브의
// true(예전 기본값이 자동 저장된 것)는 새 기본값(꺼짐)으로 이행한다.
// 세이브 검증·복구는 소리 설정(audio)과 같은 방식으로 display를 다룬다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DISPLAY_SETTINGS_REV, defaultDisplaySettings, sanitizeDisplaySettings,
  nearbyHubGuideVisible,
} from "../src/core/display.ts";
import {
  validateGameSave, repairGameSave, SAVE_SCHEMA_VERSION,
} from "../src/core/save.ts";

const OFF = { nearbyHubGuide: false, rev: DISPLAY_SETTINGS_REV };
const ON = { nearbyHubGuide: true, rev: DISPLAY_SETTINGS_REV };

test("표시 설정: 기본 꺼짐, 개정 2에서 사용자가 직접 켠 true만 켜짐", () => {
  assert.equal(DISPLAY_SETTINGS_REV, 2);
  assert.deepEqual(defaultDisplaySettings(), OFF);
  assert.deepEqual(sanitizeDisplaySettings(undefined), OFF);
  assert.deepEqual(sanitizeDisplaySettings(null), OFF);
  assert.deepEqual(sanitizeDisplaySettings("꺼짐"), OFF);
  assert.deepEqual(sanitizeDisplaySettings({}), OFF);
  // 구 세이브(개정 없음): 예전 기본값 true가 자동 저장돼 있었어도 새 기본값으로 이행
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: true }), OFF);
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: false }), OFF);
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: true, rev: 1 }), OFF);
  // 개정 2: 사용자가 직접 고른 값
  assert.deepEqual(sanitizeDisplaySettings(ON), ON);
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: false, rev: 2 }), OFF);
  assert.deepEqual(sanitizeDisplaySettings({ nearbyHubGuide: "no", rev: 2 }), OFF);
});

test("인근 거점 안내: 야외 + 사용자가 켰을 때만 보인다 (기본 꺼짐)", () => {
  assert.equal(nearbyHubGuideVisible(true, ON), true);
  assert.equal(nearbyHubGuideVisible(true, OFF), false);
  assert.equal(nearbyHubGuideVisible(true, undefined), false); // 새 기본값(꺼짐)
  assert.equal(nearbyHubGuideVisible(true, { nearbyHubGuide: true }), false); // 구 세이브 true → 꺼짐
  assert.equal(nearbyHubGuideVisible(false, ON), false);
  assert.equal(nearbyHubGuideVisible(false, OFF), false);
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
  assert.equal(validateGameSave({ ...good, display: OFF }).ok, true);
  assert.equal(validateGameSave({ ...good, display: ON }).ok, true);
  assert.equal(validateGameSave(
    { ...good, display: { nearbyHubGuide: "no", rev: 2 } }).ok, false);
  assert.equal(validateGameSave(
    { ...good, display: { nearbyHubGuide: false, rev: "2" } }).ok, false);
  assert.equal(validateGameSave({ ...good, display: 3 }).ok, false);
  const repaired = repairGameSave(
    { ...good, display: { nearbyHubGuide: "no", rev: 2 } });
  assert.ok(repaired && validateGameSave(repaired.data).ok,
    "깨진 display만 버리고 복구");
  assert.equal((repaired!.data as { display?: unknown }).display, undefined);
});
