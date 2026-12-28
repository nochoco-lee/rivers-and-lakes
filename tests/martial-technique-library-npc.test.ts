// 초식 / 장서각·비급각 절도 / NPC 무공 성장 (docs/martial-growth.md)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LIBRARY_STEAL_COOLDOWN_MIN, advanceNpcMartialXp, chooseTechnique,
  classifyLibrarySign, emptyMartial, gainMartialXp, gainNpcMartialXp,
  initialNpcMartialXp, libraryAccess, libraryArts, libraryCooldownKey,
  npcMartialEffects, npcMartialProfile, sanitizeMartial, sanitizeNpcMartial,
  sectForLibraryHub, techniquePlanForArt,
} from "../src/core/martial.ts";
import { SAVE_SCHEMA_VERSION, repairGameSave, validateGameSave }
  from "../src/core/save.ts";

const arts = JSON.parse(readFileSync(
  new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
const DUEL = "cheongpung_sword", AREA = "jianghu_bagua_palm",
  LIGHT = "biyeon_lightness", DEF = "jaha_qigong", HID = "jianghu_meteor_dart";

function stateWith(entries: [string, number][], focus: string | null = null) {
  let st = emptyMartial();
  for (const [id, xp] of entries) st = gainMartialXp(st, id, xp, "manual").state;
  st.focus = focus;
  return st;
}

test("초식 선택: 수련 지정 우선, 비무장에서는 방어·경공으로 대체", () => {
  const st = stateWith([[DUEL, 350], [DEF, 0], [LIGHT, 0]], DUEL);
  assert.equal(chooseTechnique(st, arts, { armed: true })?.artId, DUEL,
    "무장 중에는 수련 지정 대인 무공");
  const unarmed = chooseTechnique(st, arts, { armed: false });
  assert.ok(unarmed && [DEF, LIGHT].includes(unarmed.artId),
    "비무장에서는 무기 초식을 고르지 않는다");
  assert.equal(unarmed?.requiresArmed, false);

  const focusDefense = stateWith([[DUEL, 350], [DEF, 0]], DEF);
  assert.equal(chooseTechnique(focusDefense, arts, { armed: true })?.artId,
    DEF, "약해도 수련 지정 무공이 운용 중이면 우선");

  const onlyDuel = stateWith([[DUEL, 0]], DUEL);
  const blocked = chooseTechnique(onlyDuel, arts, { armed: false });
  assert.equal(blocked?.artId, DUEL, "대체 무공이 없으면 무장 필요 안내용 계획 반환");
  assert.equal(blocked?.requiresArmed, true);
  assert.equal(chooseTechnique(emptyMartial(), arts, { armed: true }), null);
});

test("초식 수치: 방향별 역할과 경지·문파 단계 보정, 비용·쿨다운 상한", () => {
  const duel = techniquePlanForArt(byId(DUEL), { xp: 0 });
  assert.equal(duel.cost, 24);
  assert.equal(duel.cooldownSec, 7);
  assert.ok(duel.damageFactor > 1.7 && duel.splashFactor === 0);

  const area = techniquePlanForArt(byId(AREA), { xp: 350 });
  assert.ok(area.splashFactor > 0.65 && area.splashFactor <= 0.85);
  assert.ok(area.arcDot < duel.arcDot, "광역은 대인보다 넓게 판정");

  const hidden = techniquePlanForArt(byId(HID), { xp: 350 });
  assert.ok(hidden.range > 9 && hidden.poisonDps > 0 && hidden.poisonSec > 3);

  const defense = techniquePlanForArt(byId(DEF), { xp: 350 });
  assert.equal(defense.damageFactor, 0);
  assert.ok(defense.guardSec > 3 && defense.guardFactor < 0.5);
  assert.equal(defense.requiresArmed, false);

  const light = techniquePlanForArt(byId(LIGHT), { xp: 350 });
  assert.ok(light.dashSec > 0.42 && light.dashSpeedFactor > 1.35);
  assert.equal(light.requiresArmed, false);

  const advanced = techniquePlanForArt(byId("huashan_plum_bloom"), { xp: 350 });
  assert.ok(advanced.cost <= 45, "내공 비용 상한");
  assert.ok(advanced.cooldownSec >= 4, "쿨다운 하한");
  assert.equal(advanced.trainXp, 4);
});

test("장서각 분류: 정보각 제외, 장서/비급 단계와 허브 문파 매핑", () => {
  assert.equal(classifyLibrarySign("정보각"), null);
  assert.equal(classifyLibrarySign("장서각"), "archive");
  assert.equal(classifyLibrarySign("천마장서각"), "archive");
  assert.equal(classifyLibrarySign("장경각"), "archive");
  assert.equal(classifyLibrarySign("빙공 비급각"), "vault");
  assert.equal(classifyLibrarySign("비급 막사"), "vault");
  assert.equal(classifyLibrarySign("마공각 서점"), "vault");
  assert.equal(classifyLibrarySign("고독방"), "vault");
  assert.equal(classifyLibrarySign("객잔"), null);

  assert.equal(sectForLibraryHub("huashan", arts), "huashan");
  assert.equal(sectForLibraryHub("magyo_hq", arts), "magyo");
  assert.equal(sectForLibraryHub("magyo_outpost", arts), "magyo");
  assert.equal(sectForLibraryHub("nanman", arts), "nanman");
  assert.equal(sectForLibraryHub("bukhae", arts), "bukhae");
  assert.equal(sectForLibraryHub("hangzhou", arts), null);

  assert.deepEqual(
    libraryArts(arts, "huashan", "archive").map((a) => a.sectStage),
    ["intro", "mid"]);
  assert.deepEqual(
    libraryArts(arts, "huashan", "vault").map((a) => a.sectStage),
    ["mid", "advanced"]);
  assert.equal(LIBRARY_STEAL_COOLDOWN_MIN, 7 * 1440);
  assert.equal(libraryCooldownKey("huashan", "비급각"), "huashan:비급각");
});

test("장서각 접근: 정식 자격은 스승 전수, 자격 부족·외인은 절도, 하위 단계 차단", () => {
  const intro = byId("huashan_wildgoose_sword");
  const mid = byId("huashan_plum_sword");
  const learnedIntro = { [intro.id]: { xp: 10 } };

  assert.equal(libraryAccess(intro, {
    sectId: "huashan", rank: 0, contribution: 0, learned: {}, permissions: [],
  }).mode, "formal", "자격 있는 소속원은 장서각에서 공짜로 배우지 않는다");
  assert.equal(libraryAccess(intro, {
    sectId: null, rank: 0, contribution: 0, learned: {}, permissions: [],
  }).mode, "steal", "외인은 비급을 훔쳐야 한다");
  assert.equal(libraryAccess(intro, {
    sectId: null, learned: {}, permissions: [intro.id],
  }).mode, "formal", "전수 허락을 받았으면 지정 스승에게 배워야 한다");

  assert.equal(libraryAccess(mid, {
    sectId: "huashan", rank: 2, contribution: 999, learned: {}, permissions: [],
  }).mode, "blocked", "하위 단계가 없으면 비급을 이해할 수 없다");
  assert.equal(libraryAccess(mid, {
    sectId: "huashan", rank: 0, contribution: 0,
    learned: learnedIntro, permissions: [],
  }).mode, "steal", "소속원이라도 지위·공헌이 부족하면 절도 경로");
  assert.equal(libraryAccess(mid, {
    sectId: "huashan", rank: 1, contribution: 30,
    learned: learnedIntro, permissions: [],
  }).mode, "formal");

  const copy = libraryAccess(mid, {
    sectId: "huashan", rank: 2, contribution: 999,
    learned: { ...learnedIntro, [mid.id]: { xp: 20 } }, permissions: [],
  });
  assert.deepEqual([copy.mode, copy.copy], ["steal", true],
    "이미 익힌 무공은 숙련용 사본을 훔칠 수 있다");
});

test("NPC 무공 성장: 등급·결정적 시작값·상한·일반 주민 제한", () => {
  const master = npcMartialProfile({
    id: "elder1", name: "화산 장로", role: "martial", job: "martial",
  });
  const martial = npcMartialProfile({
    id: "disciple1", name: "화산 제자", role: "martial", job: "martial",
  });
  const common = npcMartialProfile({
    id: "shop1", name: "약재상", role: "commoner", job: "merchant",
  });
  assert.equal(master.tier, "master");
  assert.equal(martial.tier, "martial");
  assert.equal(common.tier, "common");
  assert.ok(master.startXp >= 180 && master.capXp === 350);
  assert.ok(martial.startXp >= 20 && martial.capXp === 260);
  assert.ok(common.startXp <= 35 && common.capXp === 80);
  assert.deepEqual(npcMartialProfile({
    id: "disciple1", name: "화산 제자", role: "martial", job: "martial",
  }), martial, "같은 NPC는 같은 시작 숙련도");

  const magyoHigh = npcMartialProfile({
    id: "magyo_rank_bloodhall", name: "혈마당주", role: "martial",
    job: "martial", magyoRung: 8,
  });
  assert.equal(magyoHigh.tier, "master", "마교 서열 8위 이내는 고수급");

  const later = initialNpcMartialXp(martial, 540 + 30 * 1440);
  assert.ok(later > martial.startXp && later <= martial.capXp,
    "처음 만나도 지난 시간만큼 자라 있다");
  assert.equal(advanceNpcMartialXp(common, 79, 540, 540 + 3650 * 1440), 80,
    "일반 주민은 낮은 상한에서 멈춘다");
  assert.equal(advanceNpcMartialXp(martial, 100, 2000, 1000), 100,
    "시간이 거꾸로 가면 줄지 않는다");

  const grown = gainNpcMartialXp(martial,
    { xp: 259.9, lastGameMin: 540, hpBonus: 0, baseMaxHp: 55 }, 10, 540);
  assert.equal(grown.xp, 260, "전투 성장도 상한을 넘지 않는다");
});

test("NPC 성장 효과와 깨진 저장값 정리", () => {
  const master = npcMartialProfile({
    id: "elder2", name: "소림 장로", role: "martial", job: "martial",
  });
  const common = npcMartialProfile({
    id: "resident1", name: "주민", role: "commoner", job: "resident",
  });
  const masterFx = npcMartialEffects(master, 350);
  assert.ok(masterFx.hpBonus > 30);
  assert.ok(masterFx.damageBonus > 4 && masterFx.damageBonus <= 5);
  assert.ok(masterFx.speedFactor > 1.1);
  assert.ok(masterFx.attackCooldownFactor >= 0.72);
  assert.match(masterFx.label || "", /극의/);
  assert.equal(npcMartialEffects(common, 80).label, null,
    "일반 주민 경지는 드러내지 않는다");

  assert.equal(sanitizeNpcMartial(null, master), null);
  assert.equal(sanitizeNpcMartial({ xp: "많음" }, master), null);
  assert.deepEqual(sanitizeNpcMartial({
    xp: 9999, lastGameMin: -5, hpBonus: 999, baseMaxHp: 9999,
  }, master, 1234), {
    xp: 350, lastGameMin: 0, hpBonus: 80, baseMaxHp: 500,
  });
});

test("세이브: libraryCd와 NPC 성장 기록 검증·복구, 구세이브 호환", () => {
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 540,
    faction: "nangin", locationId: "huashan", gameMin: 540, timeScale: 6,
    debt: 0,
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
  assert.equal(validateGameSave(good).ok, true, "구세이브 통과");

  const withNew = {
    ...good,
    martial: { learned: {}, active: [], focus: null,
      libraryCd: { "huashan:비급각": 10620 } },
    npcPersist: { disciple1: { hp: 70, martial: {
      xp: 120, lastGameMin: 540, hpBonus: 12, baseMaxHp: 60 } } },
  };
  assert.equal(validateGameSave(withNew).ok, true);

  const broken = {
    ...good,
    martial: { learned: {}, active: [], focus: null,
      libraryCd: { "huashan:비급각": -1, "huashan:장서각": 9000 } },
    npcPersist: {
      disciple1: { hp: 70, martial: { xp: "깨짐" } },
      disciple2: { hp: 60, martial: { xp: 50, hpBonus: -3 } },
    },
  };
  assert.equal(validateGameSave(broken).ok, false);
  const repaired = repairGameSave(broken);
  assert.ok(repaired);
  assert.deepEqual(repaired.data.martial.libraryCd,
    { "huashan:장서각": 9000 });
  assert.equal(repaired.data.npcPersist.disciple1.martial, undefined);
  assert.deepEqual(repaired.data.npcPersist.disciple2.martial, { xp: 50 });
  assert.equal(validateGameSave(repaired.data).ok, true);

  const oldMartial = sanitizeMartial({
    learned: { [DUEL]: { xp: 10 } }, active: [DUEL], focus: DUEL,
  }, arts);
  assert.deepEqual(oldMartial.libraryCd, {}, "libraryCd 없는 구세이브는 빈 기록");
  const cleaned = sanitizeMartial({
    learned: { [DUEL]: { xp: 10 } }, active: [DUEL], focus: DUEL,
    libraryCd: { good: 100, bad: -1, worse: "x" },
  }, arts);
  assert.deepEqual(cleaned.libraryCd, { good: 100 });
});
