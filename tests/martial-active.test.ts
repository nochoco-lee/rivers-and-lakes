// 무공 동시 운용 최대 3개 + 빌드 교체 (docs/martial-growth.md)
// 슬롯 밖 무공은 보너스·방향 상성·속도·경공 소모가 모두 꺼져야 하고,
// 구세이브(active 없음)는 강한 무공 3개가 자동 선택돼 로드돼야 한다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_ACTIVE_ARTS, DIRECTION_EFFECT_TEXT, MARTIAL_DIRECTIONS,
  emptyMartial, gainMartialXp, toggleActiveArt, replaceActiveArt,
  setActiveArts, isActiveArt, martialBonuses, combatSpeedFactor,
  dashCostFactor, directionFactors, sanitizeMartial, autoActiveArts,
} from "../src/core/martial.ts";
import { validateGameSave, repairGameSave, SAVE_SCHEMA_VERSION }
  from "../src/core/save.ts";

const arts = JSON.parse(readFileSync(
  new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
// 방향이 서로 다른 다섯 무공: 대인/광역/경공/방어/독암기
const DUEL = "cheongpung_sword", AREA = "jianghu_bagua_palm",
  LIGHT = "biyeon_lightness", DEF = "jaha_qigong", HID = "jianghu_meteor_dart";

test("운용 슬롯: 처음 3개는 바로 운용, 4번째부터는 슬롯 밖", () => {
  assert.equal(MAX_ACTIVE_ARTS, 3);
  let st = emptyMartial();
  for (const id of [DUEL, AREA, LIGHT]) {
    const res = gainMartialXp(st, id, 350, "manual");
    assert.equal(res.activated, true, `${id} 빈 슬롯에 바로 운용`);
    assert.equal(res.activeFull, false);
    st = res.state;
  }
  assert.deepEqual(st.active, [DUEL, AREA, LIGHT]);
  const fourth = gainMartialXp(st, DEF, 350, "manual");
  assert.equal(fourth.learnedNew, true);
  assert.equal(fourth.activated, false);
  assert.equal(fourth.activeFull, true, "가득 차면 효과 없이 배워만 둔다");
  st = fourth.state;
  assert.deepEqual(st.active, [DUEL, AREA, LIGHT], "기존 선택 유지");
  // 숙련이 올라도 슬롯 선택은 바뀌지 않는다
  st = gainMartialXp(st, DEF, 10, "meditation").state;
  assert.deepEqual(st.active, [DUEL, AREA, LIGHT]);
});

test("운용 슬롯: 상한·교체·빼기·미습득 거부", () => {
  let st = emptyMartial();
  for (const id of [DUEL, AREA, LIGHT, DEF])
    st = gainMartialXp(st, id, 0, "manual").state;
  const full = toggleActiveArt(st, DEF);
  assert.equal(full.ok, false);
  assert.equal(full.needsReplace, true, "UI가 바꿀 무공을 고르게 한다");
  assert.deepEqual(full.state.active, [DUEL, AREA, LIGHT]);
  const swapped = replaceActiveArt(st, AREA, DEF);
  assert.equal(swapped.ok, true);
  assert.deepEqual(swapped.state.active, [DUEL, DEF, LIGHT], "자리 순서 유지");
  assert.equal(isActiveArt(swapped.state, DEF), true);
  assert.equal(isActiveArt(swapped.state, AREA), false);
  // 빼면 빈 슬롯이 생기고, 다시 켤 수 있다. 전부 빼는 것도 허용(숨기기).
  let cur = toggleActiveArt(swapped.state, DUEL).state;
  assert.deepEqual(cur.active, [DEF, LIGHT]);
  cur = toggleActiveArt(cur, AREA).state;
  assert.deepEqual(cur.active, [DEF, LIGHT, AREA]);
  cur = setActiveArts(cur, []);
  assert.deepEqual(cur.active, []);
  // 미습득·상한 초과·중복은 걸러진다
  assert.equal(toggleActiveArt(cur, HID).ok, false);
  assert.equal(replaceActiveArt(cur, DUEL, DEF).ok, false);
  assert.deepEqual(
    setActiveArts(st, [DUEL, DUEL, "ghost", AREA, LIGHT, DEF]).active,
    [DUEL, AREA, LIGHT]);
});

test("슬롯 밖 무공은 효과 off, 교체하면 on (보너스·방향·속도·경공)", () => {
  let st = emptyMartial();
  for (const id of [DUEL, LIGHT, DEF, AREA, HID])
    st = gainMartialXp(st, id, 350, "manual").state;
  assert.deepEqual(st.active, [DUEL, LIGHT, DEF]);
  const b = martialBonuses(st.learned, arts, st.active);
  assert.equal(b.attack, byId(DUEL).bonusPerStage.attack * 4,
    "광역·독암기 공격력은 슬롯 밖이라 안 붙는다");
  assert.equal(b.maxHp, byId(DEF).bonusPerStage.maxHp * 4);
  assert.equal(b.maxEnergy, byId(LIGHT).bonusPerStage.maxEnergy * 4);
  // 방향 상성: 대인 운용 중이라 1명 강함, 광역은 꺼져 무리전 보너스·스플래시 없음
  assert.ok(directionFactors(st.learned, arts, 1, st.active).damageFactor > 1);
  const crowd = directionFactors(st.learned, arts, 3, st.active);
  assert.equal(crowd.damageFactor, 1);
  assert.equal(crowd.splashFactor, 0);
  assert.ok(directionFactors(st.learned, arts, 1, st.active).defenseFactor < 1);
  assert.equal(directionFactors(st.learned, arts, 1, st.active).hiddenFactor, 1,
    "독·암기 슬롯 밖이면 암기 보너스 없음");
  assert.ok(combatSpeedFactor(st.learned, arts, st.active) > 1);
  assert.ok(dashCostFactor(st.learned, arts, st.active) < 1);
  // 광역으로 교체하면 무리전이 켜지고 대인이 꺼진다 (빌드 선택)
  st = replaceActiveArt(st, DUEL, AREA).state;
  assert.equal(directionFactors(st.learned, arts, 1, st.active).damageFactor, 1);
  const crowd2 = directionFactors(st.learned, arts, 3, st.active);
  assert.ok(crowd2.damageFactor > 1 && crowd2.splashFactor > 0);
  // 전부 빼면 무공 효과는 0이지만 기본 동작 수치(속도 1·소모 1)는 그대로다
  const none = setActiveArts(st, []);
  assert.deepEqual(martialBonuses(none.learned, arts, none.active),
    { attack: 0, maxEnergy: 0, energyRegen: 0, maxHp: 0 });
  assert.equal(combatSpeedFactor(none.learned, arts, none.active), 1);
  assert.equal(dashCostFactor(none.learned, arts, none.active), 1);
  assert.deepEqual(directionFactors(none.learned, arts, 3, none.active),
    { damageFactor: 1, splashFactor: 0, defenseFactor: 1, hiddenFactor: 1 });
  // active를 안 주면 구버전 호환으로 전체 합산 (게임 경로는 항상 active를 준다)
  assert.ok(martialBonuses(st.learned, arts).attack > b.attack);
});

test("구세이브 마이그레이션: 강한 3개 자동 선택, 새 선택은 왕복 유지", () => {
  const old = {
    learned: {
      basic_fist: { xp: 0 }, [DUEL]: { xp: 350 }, [LIGHT]: { xp: 350 },
      [DEF]: { xp: 350 }, [AREA]: { xp: 0 },
    },
    focus: "basic_fist", teacherCd: {}, permissions: [],
    // active 없음 = 운용 제한 전 구세이브
  };
  const migrated = sanitizeMartial(old, arts);
  assert.equal(migrated.active.length, 3);
  assert.ok(!migrated.active.includes("basic_fist"),
    "약한 입문 무공은 자동 선택에서 빠진다");
  assert.ok(!migrated.active.includes(AREA));
  assert.deepEqual(new Set(migrated.active), new Set([DUEL, LIGHT, DEF]));
  assert.deepEqual(autoActiveArts(migrated.learned, arts, migrated.focus),
    migrated.active, "결정적 자동 선택");
  // 플레이어가 고른 선택(전부 빼기 포함)은 다시 채우지 않는다
  const chosen = sanitizeMartial(
    { ...old, active: [AREA, "basic_fist"] }, arts);
  assert.deepEqual(chosen.active, [AREA, "basic_fist"]);
  assert.deepEqual(sanitizeMartial({ ...old, active: [] }, arts).active, []);
  // 깨진 active: 중복·모르는 id·미습득·상한 초과 정리
  assert.deepEqual(sanitizeMartial(
    { ...old, active: [DUEL, DUEL, "ghost", HID, LIGHT, DEF] }, arts).active,
    [DUEL, LIGHT, DEF]);
  assert.deepEqual(sanitizeMartial(
    { ...old, active: "cheongpung_sword" }, arts).active, migrated.active,
    "배열이 아니면 구세이브로 보고 자동 선택");
  // 세이브 왕복: JSON을 거쳐도 선택 그대로
  const round = sanitizeMartial(
    JSON.parse(JSON.stringify(chosen)), arts);
  assert.deepEqual(round.active, chosen.active);
  assert.deepEqual(round.learned, chosen.learned);
});

test("세이브 검증·복구: active 모양과 상한", () => {
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 1, faction: "nangin",
    locationId: "hangzhou", gameMin: 1, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  const martial = { learned: { [DUEL]: { xp: 10 } }, active: [DUEL],
    focus: DUEL };
  assert.equal(validateGameSave({ ...good, martial }).ok, true);
  assert.equal(validateGameSave({ ...good,
    martial: { ...martial, active: [DUEL, AREA, LIGHT, DEF] } }).ok, false,
    "4개 운용은 거부");
  assert.equal(validateGameSave({ ...good,
    martial: { ...martial, active: [123] } }).ok, false);
  const repaired = repairGameSave({ ...good,
    martial: { ...martial, active: [DUEL, AREA, LIGHT, DEF] } });
  assert.ok(repaired);
  assert.deepEqual(repaired.data.martial.active, [DUEL, AREA, LIGHT]);
  assert.ok(repaired.repairs.includes("martial.active"));
});

test("방향 안내 문구: 다섯 방향 모두 쉬운 말로 있다", () => {
  for (const dir of MARTIAL_DIRECTIONS)
    assert.ok(DIRECTION_EFFECT_TEXT[dir].length >= 8, dir);
  for (const id of [DUEL, AREA, LIGHT, DEF, HID])
    assert.ok(byId(id), id);
  assert.equal(byId(DUEL).direction, "duel");
  assert.equal(byId(AREA).direction, "area");
  assert.equal(byId(LIGHT).direction, "lightness");
  assert.equal(byId(DEF).direction, "defense");
  assert.equal(byId(HID).direction, "hidden");
});
