import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, serialize, deserialize } from "../src/core/state.ts";
import { step, FIXED_DT } from "../src/core/loop.ts";
import { commitCrime, spreadRumor, wantedLevelForHeat, titleForReputation, compensate, resolveIntervention, identifyProbability, investigateTraces, investigationStage, investigationDays, evidenceDays, vindicate, vindicationRecovery, addLedger, pendingRevenges, revengeWarnings, dueRevenges, driftStanding, resolveDuel, downPlayer, recoverPlayer, damageNpc, executeNpc, attackNpc, isVillainNpc, buyInfo, INFO_COST, setMeditation, damagePlayer, buyMeal, isSatiated, isDrunk, effectiveMaxHp, MEAL_COST, acceptQuest, completeQuest, abandonQuest, openParcel, activeQuest, checkQuestCompletion } from "../src/core/systems.ts";
import { clockOf, formatClock, gameMinutesForRealSeconds, GAME_MIN_PER_DAY, TIME_SCALE_DEFAULT } from "../src/core/time.ts";
import { FACTION_START } from "../src/core/state.ts";
import { BEHAVIOR_RULES, decideBehavior, decideGroupBehavior, personalityFor, playerPowerOf, powerOf, validateBehaviorRules } from "../src/core/behavior.ts";
import type { Personality } from "../src/core/behavior.ts";
import { validateGameSave, repairGameSave, saveSummary, parseSaveFile, saveFileName, SAVE_SCHEMA_VERSION } from "../src/core/save.ts";
import { ambientMixFor, canStartAudio, dayFactor, dominantLayer, effectiveMasterGain, footstepIntervalSec, sanitizeAudioSettings, sfxSpec, AUDIO_LAYERS, MASTER_VOLUME_CAP, MAX_AUDIO_VOICES } from "../src/core/audio.ts";
import { WEATHER_KINDS, advanceWeather, initialWeather, rollWeather, sanitizeWeather, seasonOf, shelterActivity, weatherEffects, weatherLine, weatherRegionKey, weatherRng, weatherWeights } from "../src/core/weather.ts";
import { MAGYO_LADDER, emptyMagyoState, forfeitMagyoChallenge, issueMagyoChallenge, magyoChallengeEligibility, magyoErrandGuardTick, magyoErrandOffer, magyoErrandStep, magyoIncomingCandidate, magyoNextOpponent, magyoRankTitle, magyoSupplyDiscount, resolveMagyoDuel, sanitizeMagyoState, startMagyoErrand } from "../src/core/magyo.ts";

test("이동: MOVE 커맨드가 고정 틱만큼 위치를 옮긴다", () => {
  const s = createWorld();
  for (let i = 0; i < 30; i++) step(s, [{ type: "MOVE", dirX: 1, dirZ: 0 }]);
  assert.ok(Math.abs(s.player.position.x - 5.5) < 1e-9, `x=${s.player.position.x}`); // 도보 5.5m/s
  assert.equal(s.tick, 30);
});

test("경공: 점프가 아니라 전방 대시다 (에너지 소모, 도약은 별도)", () => {
  const s = createWorld();
  const x0 = s.player.position.x, y0 = s.player.position.y;
  step(s, [{ type: "DASH_LIGHTNESS", dirX: 1, dirZ: 0 }]);
  assert.ok(s.player.position.x > x0 + 0.4, `대시로 전진 x=${s.player.position.x}`);
  assert.equal(s.player.position.y, y0, "대시는 뜨지 않는다");
  assert.ok(s.player.lightnessEnergy < 100, "에너지 소모");
  for (let i = 0; i < 20; i++) step(s, []); // 대시 종료+쿨다운 경과
  assert.ok(s.player.position.x > x0 + 6, `대시 거리 약 7m x=${s.player.position.x}`);
  // 에너지 부족이면 대시 불가
  s.player.lightnessEnergy = 10; s.player.dashCooldownT = 0;
  const x1 = s.player.position.x;
  step(s, [{ type: "DASH_LIGHTNESS", dirX: 1, dirZ: 0 }]);
  assert.equal(s.player.position.x, x1, "에너지 부족 시 대시 없음");
  // 도약은 별도 동작이고 에너지 없이도 뛴다
  step(s, [{ type: "JUMP" }]);
  assert.ok(s.player.position.y > y0, "도약으로 뜬다");
});

test("체력: DAMAGE로 감소하고 0 아래로 내려가지 않는다", () => {
  const s = createWorld();
  step(s, [{ type: "DAMAGE", amount: 30 }]);
  assert.equal(s.player.hp, 70);
  step(s, [{ type: "DAMAGE", amount: 999 }]);
  assert.equal(s.player.hp, 0);
});

test("목격된 범죄: NPC 기억 + 수배/평판 반영", () => {
  const s = createWorld(); // 객잔 주인 (3,-2) 목격 범위 안
  const witnesses = commitCrime(s, "THEFT");
  assert.ok(witnesses.includes("innkeeper_01"));
  const inn = s.npcs.find((n) => n.id === "innkeeper_01")!;
  assert.equal(inn.memories.length, 1);
  assert.equal(inn.memories[0].type, "THEFT");
  assert.ok(s.player.wanted.heat > 0);
  assert.ok(s.player.reputation.standing < 30);
});

test("아무도 못 본 범죄: 즉시 평판은 그대로지만 흔적은 남는다 (Phase 2)", () => {
  const s = createWorld();
  s.player.position = { x: 500, y: 0, z: 500 };
  const before = s.player.reputation.standing;
  const witnesses = commitCrime(s, "KILLING");
  assert.equal(witnesses.length, 0);
  assert.equal(s.player.wanted.heat, 0);
  assert.equal(s.player.reputation.standing, before); // 아직 모른다
  assert.equal(s.traces.length, 1); // 흔적은 남았다
  assert.equal(s.traces[0].resolved, false);
});

test("위장: 인식 거리가 줄어 목격자가 감소한다", () => {
  const s = createWorld();
  s.player.position = { x: 10, y: 0, z: -2 }; // 주인까지 7m: 평소 목격, 위장 시(4.8m) 비목격
  assert.ok(commitCrime(s, "TABLE_BROKEN").includes("innkeeper_01"));
  const s2 = createWorld();
  s2.player.position = { x: 10, y: 0, z: -2 };
  s2.player.wanted.disguised = true;
  assert.equal(commitCrime(s2, "TABLE_BROKEN").length, 0);
});

test("수배 단계: heat 임계값으로 1~3단계 산출", () => {
  assert.equal(wantedLevelForHeat(0), 0);
  assert.equal(wantedLevelForHeat(10), 1);
  assert.equal(wantedLevelForHeat(40), 2);
  assert.equal(wantedLevelForHeat(100), 3);
});

test("주목도 해제: 게임 시간이 지나면 heat가 식어 단계가 내려간다", () => {
  const s = createWorld();
  commitCrime(s, "ASSAULT"); // heat 30 → 1단계
  assert.equal(s.player.wanted.level, 1);
  step(s, [{ type: "SET_TIME_SCALE", scale: 600 }]); // 검증용 배속
  for (let i = 0; i < 30 * 240; i++) step(s, []); // 실제 4분 = 게임 약 40시간
  assert.equal(s.player.wanted.heat, 0);
  assert.equal(s.player.wanted.level, 0);
});

test("소문 전파: 가까이 있는 NPC에게 퍼진다", () => {
  const s = createWorld();
  for (const n of s.npcs.slice(1)) n.position = { x: 30, y: 0, z: 30 };
  commitCrime(s, "THEFT"); // 목격자: 객잔 주인만
  // 이후 목격자 근처로 모인다 (일반 전파 거리 3.5m)
  s.npcs.forEach((n, i) => { if (i > 0) n.position = { x: 3 + i * 0.5, y: 0, z: -2 }; });
  let total = 0;
  for (let i = 0; i < 20 && total === 0; i++) total += spreadRumor(s, 1);
  assert.ok(total > 0);
  assert.ok(s.npcs.every((n) => n.memories.length > 0));
});

test("세이브/로드: JSON 왕복이 상태를 보존한다", () => {
  const s = createWorld("sapa");
  step(s, [{ type: "MOVE", dirX: 0, dirZ: -1 }]);
  commitCrime(s, "TABLE_BROKEN");
  const restored = deserialize(serialize(s));
  assert.deepEqual(restored, s);
});

test("세이브/로드: 모르는 schemaVersion은 실패한다", () => {
  assert.throws(() => deserialize(JSON.stringify({ schemaVersion: 99 })), /schemaVersion/);
});

test("결정성: 같은 입력이면 같은 결과", () => {
  const run = () => {
    const s = createWorld();
    commitCrime(s, "THEFT");
    for (let i = 0; i < 100; i++) { step(s, [{ type: "MOVE", dirX: 1, dirZ: 1 }]); spreadRumor(s); }
    return serialize(s);
  };
  assert.equal(run(), run());
});

test("호칭: 단일 평판 축 구간 (Phase 2)", () => {
  const t = (standing: number) => titleForReputation({ standing, credit: 0 });
  assert.equal(t(30), "소협");
  assert.equal(t(50), "협객");
  assert.equal(t(70), "대협");
  assert.equal(t(95), "명숙");
  assert.equal(t(15), "무명소졸");
  assert.equal(t(-14), "무명소졸");
  assert.equal(t(-20), "악한");
  assert.equal(t(-40), "마두");
  assert.equal(t(-70), "대마두");
});

test("소속 초기 평판: 진영마다 다르게 시작한다", () => {
  assert.equal(createWorld("jeongpa").player.reputation.standing, FACTION_START.jeongpa.standing);
  assert.ok(createWorld("sapa").player.reputation.credit > createWorld("jeongpa").player.reputation.credit);
  assert.equal(titleForReputation(createWorld("magyo").player.reputation), "악한");
  assert.equal(titleForReputation(createWorld("nangin").player.reputation), "무명소졸");
});

test("소문 전파: 멀면 안 퍼지고, 개방 거지를 거치면 멀리 퍼진다", () => {
  const s = createWorld();
  s.npcs[2].position = { x: -20, y: 0, z: 20 }; // 거지는 현장에서 멀리 (목격 범위 밖)
  s.npcs[3].position = { x: 30, y: 0, z: 30 };
  s.npcs[4].position = { x: -30, y: 0, z: 30 };
  commitCrime(s, "THEFT"); // 목격자: 객잔 주인 (3,-2)만
  assert.equal(spreadRumor(s, 1), 0);
  s.npcs[2].position = { x: -4, y: 0, z: 2 }; // 거지가 8.1m 안으로 접근
  assert.ok(spreadRumor(s, 1) > 0);
  assert.ok(s.npcs[2].memories.length > 0);
});

test("배상: 평판·신용 회복 + 객잔 주인 은혜 기록", () => {
  const s = createWorld();
  commitCrime(s, "ASSAULT");
  const before = { ...s.player.reputation };
  assert.equal(compensate(s, 20), true);
  assert.ok(s.player.reputation.standing > before.standing);
  assert.ok(s.player.reputation.credit > before.credit);
  assert.ok(s.ledger.some((e) => e.kind === "gratitude" && e.subjectId === "innkeeper_01"));
  assert.equal(compensate(s, 0), false);
});

test("정파 개입/방관: 개입하면 평판 상승+행상인 은혜, 방관하면 하락 (타 진영 무벌)", () => {
  const s = createWorld("jeongpa");
  resolveIntervention(s, true);
  assert.equal(s.player.reputation.standing, 45);
  assert.ok(s.ledger.some((e) => e.kind === "gratitude" && e.subjectId === "merchant_01"));
  resolveIntervention(s, false);
  assert.equal(s.player.reputation.standing, 35);
  const s2 = createWorld("sapa");
  const h = s2.player.reputation.standing;
  resolveIntervention(s2, false);
  assert.equal(s2.player.reputation.standing, h);
});

test("조사: 목격 없는 악행도 시간이 지나 지목될 수 있고, 소명으로 일부 회복", () => {
  // 지목 확률이 높은 조건(마교, 무공 흔적)으로 여러 시드 중 지목 사례 확인
  let identified = null;
  for (let seed = 1; seed < 60 && !identified; seed++) {
    const s = createWorld("magyo", seed);
    s.player.position = { x: 500, y: 0, z: 500 };
    commitCrime(s, "ASSAULT", { martial: true });
    s.gameMinutes = s.traces[0].resolveGameMin;
    const before = s.player.reputation.standing;
    const got = investigateTraces(s);
    if (got.length) identified = { s, before };
  }
  assert.ok(identified, "지목 사례가 있어야 한다");
  const { s, before } = identified!;
  assert.ok(s.player.reputation.standing < before);
  assert.ok(s.accusation);
  assert.equal(s.player.accusationCount, 1);
  const rec = vindicate(s);
  assert.ok(rec > 0);
  assert.equal(s.accusation, null);
});

test("지목 확률: 정파 보호, 무공 흔적, 위장 보정", () => {
  const mk = (faction: "jeongpa" | "sapa", martial: boolean, disguised = false) => {
    const s = createWorld(faction);
    s.player.position = { x: 500, y: 0, z: 500 };
    s.player.wanted.disguised = disguised;
    commitCrime(s, "THEFT", { martial });
    return identifyProbability(s, s.traces[0]);
  };
  assert.ok(mk("jeongpa", false) < mk("sapa", false) / 2, "정파는 결정적 증거 없으면 대폭 감소");
  assert.ok(mk("sapa", true) > mk("sapa", false), "무공 흔적이 선명하면 지목 확률 상승");
  assert.ok(mk("sapa", false, true) < mk("sapa", false), "위장하면 지목 확률 감소");
});

test("소명 회복량: 반복 지목일수록 줄어든다", () => {
  assert.ok(vindicationRecovery(1, 20) > vindicationRecovery(2, 20));
  assert.ok(vindicationRecovery(2, 20) > vindicationRecovery(5, 20));
  assert.ok(vindicationRecovery(10, 20) >= 4); // 최소 20%
});

test("은원 장부: 원한 합산과 복수 트리거", () => {
  const s = createWorld();
  addLedger(s, "innkeeper_01", s.player.id, "grudge", 10, "폭행");
  addLedger(s, "innkeeper_01", s.player.id, "grudge", 20, "또 폭행");
  assert.equal(s.ledger.length, 1);
  assert.equal(s.ledger[0].amount, 30);
  assert.equal(pendingRevenges(s).length, 1);
});

test("비무: 죽음 없이 평판만 변동", () => {
  const s = createWorld("nangin");
  resolveDuel(s, true, "guard_01");
  assert.equal(s.player.reputation.standing, 23);
  resolveDuel(s, false, "guard_01");
  assert.equal(s.player.reputation.standing, 19);
  assert.equal(s.player.hp, 100);
});

test("행동불능: 플레이어는 부활이 아니라 내상·손실·평판 하락으로 일어난다", () => {
  const s = createWorld();
  step(s, [{ type: "DAMAGE", amount: 999 }]);
  assert.equal(s.player.downed, true);
  const x = s.player.position.x;
  step(s, [{ type: "MOVE", dirX: 1, dirZ: 0 }]);
  assert.equal(s.player.position.x, x); // 행동불능 중 이동 불가
  const goldBefore = s.player.gold, standingBefore = s.player.reputation.standing;
  const { goldLost } = recoverPlayer(s);
  assert.ok(goldLost > 0 && s.player.gold < goldBefore);
  assert.equal(s.player.hp, 35);
  assert.ok(s.player.internalInjuryTicks > 0);
  assert.ok(s.player.reputation.standing < standingBefore);
});

test("NPC 행동불능과 확인 사살: 사살은 영구 사망 + 최대 대가 + 은원", () => {
  const s = createWorld("nangin");
  assert.equal(executeNpc(s, "innkeeper_01"), false); // 멀쩡한 상대는 사살 불가
  assert.equal(damageNpc(s, "innkeeper_01", 999), true);
  const npc = s.npcs.find((n) => n.id === "innkeeper_01")!;
  assert.equal(npc.downed, true);
  assert.equal(npc.dead, false); // 아직 죽지 않았다
  const before = s.player.reputation.standing;
  assert.equal(executeNpc(s, "innkeeper_01"), true);
  assert.equal(npc.dead, true);
  assert.ok(s.player.reputation.standing <= before - 45);
  assert.ok(s.ledger.some((e) => e.kind === "grudge" && e.amount >= 60));
  assert.equal(pendingRevenges(s).length, 1);
});

test("객잔 정보 거래: 돈 내고 조사/소문 정보를 산다", () => {
  const s = createWorld();
  s.player.position = { x: 500, y: 0, z: 500 };
  commitCrime(s, "THEFT"); // 조사 중인 흔적
  const goldBefore = s.player.gold;
  assert.equal(buyInfo(s), "investigation_rumor"); // 초기 단계: 수소문 중
  s.gameMinutes = s.traces[0].createdGameMin +
    (s.traces[0].resolveGameMin - s.traces[0].createdGameMin) * 0.6;
  s.player.gold += INFO_COST;
  assert.equal(buyInfo(s), "investigation_narrowing"); // 용의자 좁혀짐
  assert.equal(s.player.gold, goldBefore - INFO_COST);
  s.player.gold = 0;
  assert.equal(buyInfo(s), null);
});

// ---------- Phase 2 후반: 게임 시간·운기조식·식사·의뢰 ----------

test("게임 시간: 기본 6배속이면 하루가 실제 4시간이다", () => {
  assert.equal(TIME_SCALE_DEFAULT, 6);
  // 실제 1분 = 게임 6분, 실제 4시간 = 게임 하루
  assert.equal(gameMinutesForRealSeconds(60, 6), 6);
  assert.equal(gameMinutesForRealSeconds(4 * 3600, 6), GAME_MIN_PER_DAY);
  assert.equal(gameMinutesForRealSeconds(60, 1), 1);
  assert.equal(gameMinutesForRealSeconds(60, 600), 600);
  const s = createWorld();
  assert.equal(s.timeScale, 6);
  assert.equal(formatClock(s.gameMinutes), "1일차 09:00 아침");
  for (let i = 0; i < 30 * 60; i++) step(s, []); // 실제 60초
  assert.ok(Math.abs(s.gameMinutes - (9 * 60 + 6)) < 1e-6, `gameMinutes=${s.gameMinutes}`);
  const night = clockOf(23 * 60);
  assert.equal(night.phase, "밤");
  assert.equal(night.isNight, true);
  assert.equal(clockOf(GAME_MIN_PER_DAY + 12 * 60).day, 2);
});

test("배속 설정: SET_TIME_SCALE로 게임 시간 진행 속도가 바뀐다", () => {
  const s = createWorld();
  step(s, [{ type: "SET_TIME_SCALE", scale: 600 }]);
  const before = s.gameMinutes;
  for (let i = 0; i < 30; i++) step(s, []); // 실제 1초
  assert.ok(Math.abs(s.gameMinutes - before - 10) < 1e-6); // 게임 10분
});

test("조사 타이머: 게임 시간 3일~2주, 흔적은 물증 며칠/정황 1~2주", () => {
  for (const crime of ["TABLE_BROKEN", "THEFT", "ASSAULT", "KILLING"] as const) {
    assert.ok(investigationDays(crime, 0) >= 3);
    assert.ok(investigationDays(crime, 1) <= 14);
  }
  assert.ok(evidenceDays("TABLE_BROKEN", 0.35) < 7);   // 물증: 며칠
  assert.ok(evidenceDays("KILLING", 0.95) >= 7);       // 무공 흔적: 1~2주
  assert.ok(evidenceDays("KILLING", 0.95) <= 14);
  const s = createWorld("magyo", 7);
  s.player.position = { x: 500, y: 0, z: 500 };
  commitCrime(s, "KILLING", { martial: true });
  const tr = s.traces[0];
  const resolveDays = (tr.resolveGameMin - tr.createdGameMin) / GAME_MIN_PER_DAY;
  assert.ok(resolveDays >= 10 && resolveDays <= 14, `resolveDays=${resolveDays}`);
  // 결론 전에는 판정되지 않는다
  assert.equal(investigationStage(s, tr), "수소문 중");
  s.gameMinutes = tr.createdGameMin + (tr.resolveGameMin - tr.createdGameMin) * 0.5;
  assert.equal(investigationStage(s, tr), "용의자 좁혀짐");
  assert.equal(investigateTraces(s).length, 0);
  assert.equal(tr.resolved, false);
});

test("복수 도래: 게임 시간 며칠 뒤, 하루 전 예고 소문", () => {
  const s = createWorld();
  addLedger(s, "innkeeper_01", s.player.id, "grudge", 30, "폭행");
  const e = s.ledger[0];
  assert.ok(e.revengeDueGameMin !== null);
  const delayDays = (e.revengeDueGameMin! - s.gameMinutes) / GAME_MIN_PER_DAY;
  assert.ok(delayDays >= 2 && delayDays <= 5, `delayDays=${delayDays}`);
  assert.equal(revengeWarnings(s).length, 0); // 아직 예고 아님
  assert.equal(dueRevenges(s).length, 0);
  s.gameMinutes = e.revengeDueGameMin! - GAME_MIN_PER_DAY; // 하루 전
  assert.equal(revengeWarnings(s).length, 1);
  assert.equal(revengeWarnings(s).length, 0); // 한 번만
  s.gameMinutes = e.revengeDueGameMin!;
  assert.equal(dueRevenges(s).length, 1);
});

test("평판 자연 변화: 악명은 주 단위로 옅어지고 명성도 잊힌다", () => {
  const s = createWorld("magyo"); // standing -20
  driftStanding(s, GAME_MIN_PER_DAY * 7); // 1주
  assert.equal(s.player.reputation.standing, -17); // 주당 +3
  s.player.wanted.disguised = true;
  driftStanding(s, GAME_MIN_PER_DAY * 7);
  assert.equal(s.player.reputation.standing, -11); // 위장 시 2배
  const s2 = createWorld("jeongpa"); // standing 30
  driftStanding(s2, GAME_MIN_PER_DAY * 7 * 4); // 4주
  assert.equal(s2.player.reputation.standing, 26); // 주당 -1
});

test("운기조식: 체력은 아주 빠르게, 내공은 더디게 회복된다", () => {
  const s = createWorld();
  s.player.hp = 20; s.player.qi = 20; s.player.lightnessEnergy = 20;
  assert.equal(setMeditation(s, true), true);
  for (let i = 0; i < 30 * 5; i++) step(s, []); // 실제 5초
  assert.ok(s.player.hp >= 35 && s.player.hp <= 40, `hp=${s.player.hp}`); // +3.5/초, 가득 ~30초
  assert.ok(s.player.qi <= 40, `qi=${s.player.qi}`);        // +3/초, 더딤
  assert.ok(s.player.lightnessEnergy <= 50);                 // +5/초
  // 움직이면 운기 중단
  step(s, [{ type: "MOVE", dirX: 1, dirZ: 0 }]);
  assert.equal(s.player.meditating, false);
});

test("운기 중 피격: 무방비라 내상 + 운기 중단 + 피해 증폭", () => {
  const s = createWorld();
  setMeditation(s, true);
  const dmg = damagePlayer(s, 20);
  assert.equal(dmg, 30); // 1.5배
  assert.equal(s.player.hp, 70);
  assert.equal(s.player.meditating, false);
  assert.ok(s.player.internalInjuryTicks > 0);
});

test("식사/술: 포만감 버프와 취기 디버프 (게임 시간 지속)", () => {
  const s = createWorld();
  s.player.hp = 50;
  const goldBefore = s.player.gold;
  assert.equal(buyMeal(s, "meal"), true);
  assert.equal(s.player.gold, goldBefore - MEAL_COST);
  assert.equal(s.player.hp, 90);
  assert.equal(isSatiated(s), true);
  assert.equal(effectiveMaxHp(s), 120);
  s.gameMinutes += 7 * 60; // 7시간 뒤 포만감 종료
  assert.equal(isSatiated(s), false);
  assert.equal(effectiveMaxHp(s), 100);
  const qiBefore = s.player.qi;
  assert.equal(buyMeal(s, "wine"), true);
  assert.ok(s.player.qi > qiBefore);
  assert.equal(isDrunk(s), true);
  s.player.gold = 0;
  assert.equal(buyMeal(s, "meal"), false); // 금화 부족
});

test("객잔 의뢰: 도적 토벌 수주→완료 보상+은혜, 중복 수주 불가", () => {
  const s = createWorld();
  const quest = acceptQuest(s, "bandit_hunt");
  assert.ok(quest);
  assert.equal(acceptQuest(s, "bandit_hunt"), null);
  const goldBefore = s.player.gold, standingBefore = s.player.reputation.standing;
  damageNpc(s, "bandit_01", 999); // 도적 행동불능
  assert.deepEqual(checkQuestCompletion(s), ["bandit_hunt"]);
  assert.equal(activeQuest(s, "bandit_hunt"), undefined);
  assert.equal(s.player.gold, goldBefore + 40);
  assert.ok(s.player.reputation.standing > standingBefore);
  assert.ok(s.ledger.some((e) => e.kind === "gratitude" && e.subjectId === "waiter_01"));
});

test("배달 의뢰: 전달 보상+신용, 보따리 열면 신용 하락+보상 감소, 포기 시 신용 하락", () => {
  const s = createWorld();
  acceptQuest(s, "delivery");
  const creditBefore = s.player.reputation.credit, goldBefore = s.player.gold;
  assert.equal(openParcel(s), true);
  assert.equal(s.player.gold, goldBefore + 30); // 내용물
  assert.ok(s.player.reputation.credit < creditBefore);
  assert.equal(openParcel(s), false); // 두 번은 불가
  const reward = completeQuest(s, "delivery");
  assert.equal(reward, 10); // 열린 보따리는 보상 감소
  // 포기
  acceptQuest(s, "delivery");
  const credit2 = s.player.reputation.credit;
  assert.equal(abandonQuest(s, "delivery"), true);
  assert.ok(s.player.reputation.credit < credit2);
  assert.equal(abandonQuest(s, "delivery"), false);
  // 온전한 전달
  const s2 = createWorld();
  acceptQuest(s2, "delivery");
  const credit3 = s2.player.reputation.credit;
  assert.equal(completeQuest(s2, "delivery"), 40);
  assert.ok(s2.player.reputation.credit > credit3);
});

// ---------- Phase 3 1차: 월드맵·거점·빠른 이동 ----------
import { WORLD_LOCATIONS, WORLD_ROUTES, FACTION_START_LOCATION, locationById,
  findRoute, travelEventChance, rollTravelEvent, beginTravel, advanceTravel, travelRoadLength, travelTerrain } from "../src/core/worldmap.ts";

test("월드맵 데이터: data/worldmap.json과 코어 상수가 일치하고 구파일방·마교·사파·도시·세외를 포함한다", () => {
  const data = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  assert.equal(data.schemaVersion, 1);
  assert.deepEqual(data.locations.map((l: { id: string }) => l.id),
    WORLD_LOCATIONS.map((l) => l.id));
  assert.deepEqual(data.routes, WORLD_ROUTES);
  const ids = new Set(WORLD_LOCATIONS.map((l) => l.id));
  for (const id of ["inn_village", "shaolin", "wudang", "huashan", "emei", "kunlun",
    "kongtong", "qingcheng", "diancang", "gaebang", "magyo_hq", "nokrim", "heukdo",
    "surochae", "hangzhou", "xian", "luoyang", "kaifeng", "chengdu", "suzhou",
    "nanman", "bukhae"]) assert.ok(ids.has(id), `거점 누락: ${id}`);
  for (const loc of WORLD_LOCATIONS) {
    assert.ok(loc.npcs.length >= 2, `${loc.id} NPC 부족`);
    assert.ok(loc.mapX >= 0 && loc.mapX <= 100 && loc.mapY >= 0 && loc.mapY <= 100);
  }
  for (const r of WORLD_ROUTES) {
    assert.ok(ids.has(r.from) && ids.has(r.to), `길 연결 오류: ${r.from}-${r.to}`);
    assert.ok(r.hours > 0);
  }
});

test("월드맵 도달 가능성: 객잔 마을에서 모든 거점에 길이 닿는다", () => {
  for (const loc of WORLD_LOCATIONS) {
    const route = findRoute("inn_village", loc.id);
    assert.ok(route, `도달 불가: ${loc.id}`);
    assert.equal(route!.path[0], "inn_village");
    assert.equal(route!.path[route!.path.length - 1], loc.id);
  }
  assert.equal(findRoute("hangzhou", "xian")!.hours > 24, true); // 항주-서안은 며칠 거리
  assert.equal(findRoute("inn_village", "inn_village")!.hours, 0);
  assert.equal(findRoute("inn_village", "없는곳"), null);
});

test("소속별 시작 거점: 정파 화산, 사파 흑도, 마교 본산, 낭인 항주", () => {
  assert.equal(createWorld("jeongpa").currentLocationId, "huashan");
  assert.equal(createWorld("sapa").currentLocationId, "heukdo");
  assert.equal(createWorld("magyo").currentLocationId, "magyo_hq");
  assert.equal(createWorld("nangin").currentLocationId, "hangzhou");
  assert.equal(FACTION_START_LOCATION.jeongpa, "huashan");
  assert.ok(locationById("huashan")!.startSpawn); // 화산 정상에서 시작해 산을 내려온다
});

test("직접 이동 여정: 축약 길 구간을 실제로 이동, 게임 시간은 진행률 비례 소모", () => {
  const s = createWorld("nangin"); s.currentLocationId = "inn_village"; // 객잔 마을→낙양 2시간 구간 검증
  const before = s.gameMinutes;
  const j = beginTravel(s, "luoyang", 0.99); // 사건 없음
  assert.ok(j);
  assert.equal(j!.totalHours, 2);
  assert.equal(j!.event, null);
  assert.ok(j!.roadLength >= 260 && j!.roadLength <= 960);
  assert.equal(s.currentLocationId, "inn_village"); // 아직 도착 전
  // 절반 진행: 게임 시간도 절반만 소모
  let r = advanceTravel(s, 0.5);
  assert.equal(r.arrived, false);
  assert.equal(s.gameMinutes, before + 60);
  // 되돌아가도 게임 시간 환불 없음
  advanceTravel(s, 0.2);
  assert.equal(s.gameMinutes, before + 60);
  // 도착
  r = advanceTravel(s, 1);
  assert.equal(r.arrived, true);
  assert.equal(s.currentLocationId, "luoyang");
  assert.equal(s.gameMinutes, before + 2 * 60);
  assert.ok(s.visitedLocationIds.includes("luoyang"));
  assert.equal(s.travel, null);
  assert.equal(beginTravel(s, "luoyang", 0.5), null); // 같은 거점 이동 불가
  // 길 길이/지형: 멀수록 길지만 상한이 있고, 목적지 성격으로 지형이 정해진다
  assert.ok(travelRoadLength(120) > travelRoadLength(2));
  assert.ok(travelRoadLength(1000) <= 960);
  assert.equal(travelTerrain("inn_village", "huashan"), "mountain");
  assert.equal(travelTerrain("kaifeng", "hangzhou"), "water");
  assert.equal(travelTerrain("diancang", "nanman"), "jungle");
  assert.equal(travelTerrain("kaifeng", "bukhae"), "snow");
  assert.equal(travelTerrain("inn_village", "luoyang"), "plain");
  // 사건 판정: 길수록 확률 높고 결정적, 사건 지점에서 한 번만 발생
  assert.ok(travelEventChance(72) > travelEventChance(2));
  assert.equal(rollTravelEvent(0.99, 2), null);
  assert.equal(rollTravelEvent(0.01, 72), "ambush");
  const s3 = createWorld("nangin");
  const j3 = beginTravel(s3, "kaifeng", 0.01);
  assert.ok(j3 && j3.event);
  const ev = advanceTravel(s3, j3!.eventAtProgress!);
  assert.equal(ev.event, j3!.event);
  assert.equal(advanceTravel(s3, 0.9).event, null); // 중복 발생 없음
  // TRAVEL 커맨드 경유: 여정 시작만 하고 즉시 도착하지 않는다
  const s2 = createWorld("nangin");
  step(s2, [{ type: "TRAVEL", toLocationId: "kaifeng" }]);
  assert.ok(s2.travel);
  assert.equal(s2.travel!.toLocationId, "kaifeng");
  assert.equal(s2.currentLocationId, "hangzhou"); // 낭인 시작 거점, 아직 도착 전
});

test("악당 토벌: 도적 제압은 평판 상승, 확인 사살도 대폭 완화 (낭인 포함)", () => {
  const s = createWorld("nangin");
  const bandit = s.npcs.find((n) => n.id === "bandit_01")!;
  assert.equal(isVillainNpc(bandit), true);
  assert.equal(isVillainNpc(s.npcs.find((n) => n.id === "innkeeper_01")!), false);
  const before = s.player.reputation.standing;
  // 도적을 때려 행동불능으로: 폭행 범죄 기록 없이 평판 상승
  assert.equal(attackNpc(s, "bandit_01", 999), true);
  assert.equal(bandit.downed, true);
  assert.ok(s.player.reputation.standing > before);
  assert.equal(s.traces.length, 0); // 조사 흔적 없음
  assert.equal(s.ledger.filter((e) => e.kind === "grudge").length, 0);
  // 악당 확인 사살: 평판 소폭 하락만, 은원 원한은 유지
  const mid = s.player.reputation.standing;
  assert.equal(executeNpc(s, "bandit_01"), true);
  assert.equal(bandit.dead, true);
  assert.ok(mid - s.player.reputation.standing <= 5);
  assert.ok(s.ledger.some((e) => e.kind === "grudge" && e.amount >= 25));
  assert.equal(s.traces.length, 0);
  // 먼저 공격한 자(aggressor)도 악당 판정
  const sapa = s.npcs.find((n) => n.id === "sapa_01")!;
  assert.equal(isVillainNpc(sapa), false);
  sapa.aggressor = true;
  assert.equal(isVillainNpc(sapa), true);
  const before2 = s.player.reputation.standing;
  assert.equal(attackNpc(s, "sapa_01", 999), true);
  assert.ok(s.player.reputation.standing > before2);
  // 무고한 NPC 공격은 여전히 폭행 범죄
  const s2 = createWorld("nangin");
  s2.player.position = { x: 3, y: 0, z: -2 }; // 객잔 주인 옆 (목격 범위)
  const b2 = s2.player.reputation.standing;
  attackNpc(s2, "innkeeper_01", 10);
  assert.ok(s2.player.reputation.standing < b2);
});

import { GEOGRAPHY, terrainAt, elevationAt, worldFromLonLat, lonLatFromWorld,
  hubGeo, hubWorldPos, nearestHubs, rentHorse, returnHorse, setMounted, moveSpeed,
  travelGameMinutes, exitToWilderness, advanceWilderness, HORSE_RENT_COST,
  HORSE_SPEED, WALK_SPEED, mapLabelVisible, mapLabelMaxTier,
  compassRelativeAngle, compassBarRatio, edgeMarkerRatio, COMPASS_TICKS,
  COMPASS_HALF_FOV, compassHeading, compassPointName,
  HUB_PREVIEW_RADIUS, hubPreviewVisible, compassHubMarkersVisible,
  hubArrivalRadius, hubPreviewRadius, hubPreviewDropRadius } from "../src/core/geography.ts";

test("지리 데이터: data/geography.json과 코어 상수가 일치하고 실제 위경도를 담는다", () => {
  const data = JSON.parse(readFileSync(new URL("../data/geography.json", import.meta.url), "utf8"));
  assert.equal(data.schemaVersion, 1);
  assert.deepEqual(data, JSON.parse(JSON.stringify(GEOGRAPHY)));
  // 2026-12-29 양주·남경·무한·중경·제남 5곳 추가 → 29.
  // 2027-01-02 로드맵 21절 Batch A: 5대세가·사파 본진 7거점(남궁·팽·제갈·모용·황보·만독·사마) 추가 → 36.
  // 2027-01-02 로드맵 21절 Batch B: 칠대·팔대세가·오악검파 7거점(악·언·서문·태산·형산·항산·숭산검) 추가 → 43.
  // 2027-01-02 로드맵 21절 Batch C: 식객 장원 6곳(이가·만금·청풍·백화·철산·유림)·흑점 2곳(십리파·청야) 추가 → 51.
  // 2027-01-02 로드맵 21절 Batch D: 외해 섬 거점 해남파(해남도)·보타문(보타산) 추가 → 53.
  // 2027-01-02 로드맵 21절 Batch E: 혈교 총단(서역 혈해·곤륜산맥 서쪽 사막 가장자리) 추가 → 54.
  assert.equal(GEOGRAPHY.hubs.length, 54);
  // 실제 지리: 항주는 서안보다 동쪽·남쪽, 북해빙궁은 가장 북쪽, 해남도 해남파가 가장 남쪽
  assert.ok(hubGeo("hangzhou")!.lon > hubGeo("xian")!.lon);
  assert.ok(hubGeo("hangzhou")!.lat < hubGeo("xian")!.lat);
  assert.ok(GEOGRAPHY.hubs.every((h) => h.lat <= hubGeo("bukhae")!.lat));
  assert.ok(GEOGRAPHY.hubs.every((h) => h.lat >= hubGeo("hainan")!.lat));
  assert.ok(GEOGRAPHY.mountainRanges.length >= 8 && GEOGRAPHY.rivers.length >= 5);
  // 월드 좌표 변환 왕복
  const w = worldFromLonLat(120.15, 30.27);
  const back = lonLatFromWorld(w.x, w.z);
  assert.ok(Math.abs(back.lon - 120.15) < 1e-9 && Math.abs(back.lat - 30.27) < 1e-9);
});

test("거점 간격: 도시가 커져도 거점 경계·도착 반경이 겹치지 않는다", () => {
  // 2026-12-27 사용자 피드백: 스케일 90m/도에서는 항주-소주 중심 100m에
  // 도시 폭 280m라 경계가 겹쳤다. 360m/도 + 위성 거점 좌표 조정 후에는
  // 모든 쌍의 중심 거리와 도착 반경 간격이 확보돼야 한다.
  assert.equal(GEOGRAPHY.worldScaleMetersPerDegree, 1008);
  let minCenter = Infinity, minArrivalGap = Infinity;
  for (let i = 0; i < GEOGRAPHY.hubs.length; i++)
    for (let j = i + 1; j < GEOGRAPHY.hubs.length; j++) {
      const a = GEOGRAPHY.hubs[i], b = GEOGRAPHY.hubs[j];
      const pa = hubWorldPos(a.id)!, pb = hubWorldPos(b.id)!;
      const d = Math.hypot(pa.x - pb.x, pa.z - pb.z);
      minCenter = Math.min(minCenter, d);
      minArrivalGap = Math.min(minArrivalGap,
        d - hubArrivalRadius(a.id) - hubArrivalRadius(b.id));
    }
  assert.ok(minCenter > 640, `가장 가까운 거점 중심 거리 ${Math.round(minCenter)}m`);
  assert.ok(minArrivalGap > 150, `도착 반경 최소 간격 ${Math.round(minArrivalGap)}m`);
  // 항주-소주: 중심 1,100m급, 도착 반경 사이에도 실제 여정이 있다
  const hz = hubWorldPos("hangzhou")!, sz = hubWorldPos("suzhou")!;
  assert.ok(Math.hypot(hz.x - sz.x, hz.z - sz.z) > 1064);
  // 구 세이브 월드 좌표 환산: worldScale 없으면 90으로 보고 1008/90배
  const old = JSON.parse(serialize(createWorld("nangin")));
  old.worldPosition = { x: 100, z: -50 };
  delete old.worldScale;
  const migrated = deserialize(JSON.stringify(old));
  assert.deepEqual(migrated.worldPosition, { x: 1120, z: -560 });
  assert.equal(migrated.worldScale, 1008);
  // 거점 2.8배 확대: hubScale 없는 구 세이브의 로컬 좌표도 환산된다
  const oldHub = JSON.parse(serialize(createWorld("nangin")));
  oldHub.player.position = { x: 10, y: 0, z: -5 };
  delete oldHub.hubScale;
  const migratedHub = deserialize(JSON.stringify(oldHub));
  assert.deepEqual(migratedHub.player.position, { x: 28, y: 0, z: -14 });
  assert.equal(migratedHub.hubScale, 2.8);
});

test("지형 판정: 실제 지리와 맞게 수향/평원/산길/밀림/설원/사막이 갈린다", () => {
  assert.equal(terrainAt(120.15, 30.27).terrain, "water");   // 항주 강남 수향
  assert.equal(terrainAt(120.58, 31.3).terrain, "water");    // 소주 운하
  assert.equal(terrainAt(108.94, 34.34).terrain, "plain");   // 서안 관중평원
  assert.equal(terrainAt(114.3, 34.8).terrain, "plain");     // 개봉 화북평원
  assert.equal(terrainAt(104.07, 30.67).terrain, "plain");   // 성도 사천분지
  assert.equal(terrainAt(110.08, 34.48).terrain, "mountain");// 화산 진령 산길
  assert.equal(terrainAt(113.03, 34.51).terrain, "mountain");// 숭산 소림
  assert.equal(terrainAt(113.5, 37.5).terrain, "mountain");  // 태행산 녹림
  assert.equal(terrainAt(101.0, 22.5).terrain, "jungle");    // 남만 밀림
  assert.equal(terrainAt(120.0, 47.0).terrain, "snow");      // 북해빙궁 설원
  assert.equal(terrainAt(84.0, 40.5).terrain, "desert");     // 타림 사막
  // 항주→서안 직선 경로: 수향에서 평야를 거쳐 관중으로 풍경이 바뀐다
  const kinds = new Set<string>();
  for (let i = 0; i <= 20; i++) {
    const lon = 120.15 + (108.94 - 120.15) * i / 20;
    const lat = 30.27 + (34.34 - 30.27) * i / 20;
    kinds.add(terrainAt(lon, lat).terrain);
  }
  assert.ok(kinds.has("water") && kinds.has("plain"), `경로 지형: ${[...kinds]}`);
  // 고도: 산맥이 평야보다 높다
  assert.ok(elevationAt(110.08, 34.48) > elevationAt(114.3, 34.8));
  assert.ok(elevationAt(92, 36.5) > 2000); // 곤륜 설산
});

test("방향 이동: 거점을 걸어 나가 야외로, 그 방향으로 가면 다른 거점에 닿는다", () => {
  const s = createWorld("nangin"); s.currentLocationId = "inn_village"; // 객잔 마을에서 경계 이탈 검증
  assert.equal(s.inWilderness, false);
  // 동쪽으로 걸어 나간다
  assert.equal(exitToWilderness(s, 1, 0), true);
  assert.equal(s.inWilderness, true);
  // 막 나왔을 때는 출발 거점에 즉시 재입장하지 않는다
  assert.equal(advanceWilderness(s, 5, 0), null);
  assert.equal(s.inWilderness, true);
  // 낙양 방향(동북쪽)으로 계속 이동하면 낙양에 도착한다
  const target = worldFromLonLat(hubGeo("luoyang")!.lon, hubGeo("luoyang")!.lat);
  let arrived: string | null = null;
  for (let i = 0; i < 200 && !arrived; i++) {
    const dx = target.x - s.worldPosition.x, dz = target.z - s.worldPosition.z;
    const len = Math.hypot(dx, dz) || 1;
    arrived = advanceWilderness(s, dx / len * 5, dz / len * 5);
  }
  assert.equal(arrived, "luoyang");
  assert.equal(s.currentLocationId, "luoyang");
  assert.equal(s.inWilderness, false);
  assert.ok(s.visitedLocationIds.includes("luoyang"));
  // 가까운 거점 안내: 낙양에서는 낙양이 가장 가깝다
  const near = nearestHubs(s.worldPosition.x, s.worldPosition.z, 3);
  assert.equal(near[0].id, "luoyang");
  assert.ok(near[0].dist <= near[1].dist);
});

test("말 대여: 역참에서 빌리면 빠르고, 내리고 반납할 수 있다. 게임 시간은 거리·속도 연동", () => {
  const s = createWorld("nangin");
  assert.equal(moveSpeed(false, false), WALK_SPEED);
  assert.ok(moveSpeed(true, false) > WALK_SPEED * 2);
  assert.equal(setMounted(s, true), false); // 빌린 말 없으면 못 탄다
  const gold = s.player.gold;
  step(s, [{ type: "RENT_HORSE" }]);
  assert.equal(s.player.horseRented, true);
  assert.equal(s.player.mounted, true);
  assert.equal(s.player.gold, gold - HORSE_RENT_COST);
  // 기마 이동 속도가 도보보다 빠르다
  const x0 = s.player.position.x;
  for (let i = 0; i < 30; i++) step(s, [{ type: "MOVE", dirX: 1, dirZ: 0 }]);
  assert.ok(Math.abs(s.player.position.x - x0 - HORSE_SPEED) < 1e-6);
  // 내리기/다시 타기/반납
  step(s, [{ type: "SET_MOUNTED", mounted: false }]);
  assert.equal(s.player.mounted, false);
  assert.equal(setMounted(s, true), true);
  returnHorse(s);
  assert.equal(s.player.horseRented, false);
  assert.equal(s.player.mounted, false);
  // 돈 없으면 대여 실패
  s.player.gold = 0;
  assert.equal(rentHorse(s), false);
  // 게임 시간: 같은 거리라도 기마가 도보보다 적게 흐른다
  assert.ok(travelGameMinutes(500, true) < travelGameMinutes(500, false));
  // 항주→서안 실제 거리(스케일 1008m/도) 도보는 약 7일, 기마 약 3일
  const hz = hubWorldPos("hangzhou")!, xa = hubWorldPos("xian")!;
  const hzXa = Math.hypot(hz.x - xa.x, hz.z - xa.z);
  assert.ok(travelGameMinutes(hzXa, false) > 5 * 1440);
  assert.ok(travelGameMinutes(hzXa, true) < 4 * 1440);
});

test("지도 라벨 단계: 멀리서는 주요 거점만, 확대하면 전부 보인다", () => {
  assert.equal(mapLabelMaxTier(1), 0);
  assert.equal(mapLabelVisible("city", 1), true);
  assert.equal(mapLabelVisible("sect", 1), false);
  assert.equal(mapLabelVisible("sapa", 1), false);
  assert.equal(mapLabelVisible("sect", 1.8), true);
  assert.equal(mapLabelVisible("sapa", 1.8), false);
  assert.equal(mapLabelVisible("sapa", 3), true);
  // 현재 위치·선택 거점은 줌과 무관하게 표시
  assert.equal(mapLabelVisible("sapa", 1, true), true);
  assert.equal(mapLabelVisible("sapa", 1, false, true), true);
});

test("나침반 방향: 전방 거점은 위, 오른쪽 거점은 오른쪽으로 표시된다", () => {
  // camYaw=0: 카메라가 남쪽에서 북쪽(-z)을 본다. 북쪽 거점 bearing=π
  assert.ok(Math.abs(compassRelativeAngle(Math.PI, 0)) < 1e-9);
  // 동쪽 거점 bearing=π/2 → 오른쪽(+)
  assert.ok(Math.abs(compassRelativeAngle(Math.PI / 2, 0) - Math.PI / 2) < 1e-9);
  // 남쪽 거점 bearing=0 → 뒤쪽(π)
  assert.ok(Math.abs(Math.abs(compassRelativeAngle(0, 0)) - Math.PI) < 1e-9);
  // 나침반 바: 전방은 중앙, 시야 밖은 null
  assert.equal(compassBarRatio(0), 0);
  assert.equal(compassBarRatio(Math.PI), null);
  assert.ok(compassBarRatio(Math.PI / 6) > 0);
  // 동서남북은 알아야 한다: 어느 방향을 봐도 8방위 눈금 4개 이상,
  // 4방위 2개 이상이 바 안에 보인다. 정북이면 북·동·서가 함께 보인다.
  for (let deg = 0; deg < 360; deg += 5) {
    const heading = deg * Math.PI / 180;
    const visible = COMPASS_TICKS.filter((tk) =>
      compassBarRatio(Math.atan2(Math.sin(tk.angle - heading),
        Math.cos(tk.angle - heading))) !== null);
    assert.ok(visible.length >= 4, `${deg}° 눈금 ${visible.length}개`);
    assert.ok(visible.filter((tk) => tk.cardinal).length >= 2, `${deg}° 4방위`);
  }
  const northFacing = COMPASS_TICKS.filter((tk) =>
    compassBarRatio(tk.angle) !== null).map((tk) => tk.label);
  for (const label of ["북", "동", "서"]) assert.ok(northFacing.includes(label));
  assert.ok(COMPASS_HALF_FOV > Math.PI / 2, "동·서가 바 안에 들어오는 반시야각");
  // 카메라 방향 → 방위 이름/각도 (camYaw=0 북, -π/2 동, π 남, π/2 서)
  assert.equal(compassPointName(compassHeading(0)), "북");
  assert.equal(compassPointName(compassHeading(-Math.PI / 2)), "동");
  assert.equal(compassPointName(compassHeading(Math.PI)), "남");
  assert.equal(compassPointName(compassHeading(Math.PI / 2)), "서");
  assert.equal(compassPointName(compassHeading(-Math.PI / 4)), "북동");
  assert.ok(Math.abs(compassHeading(-Math.PI / 2) - Math.PI / 2) < 1e-9);
  // 가장자리 지시자: 전방=위, 오른쪽=오른쪽, 뒤=아래
  assert.deepEqual(edgeMarkerRatio(0), { x: 0, y: -1 });
  const r = edgeMarkerRatio(Math.PI / 2);
  assert.ok(Math.abs(r.x - 1) < 1e-9 && Math.abs(r.y) < 1e-9);
  const b = edgeMarkerRatio(Math.PI);
  assert.ok(Math.abs(b.y - 1) < 1e-9);
  // 가까운 거점 5곳 거리 오름차순 (야외 나침반 표시용)
  const near = nearestHubs(0, 0, 5);
  assert.equal(near.length, 5);
  for (let i = 1; i < near.length; i++) assert.ok(near[i].dist >= near[i - 1].dist);
});

test("거점 프리뷰·나침반 표시 규칙: 프리뷰는 일정 거리부터, 가까운 거점은 야외에서만", () => {
  assert.equal(hubPreviewVisible(hubPreviewRadius("kunlun"), "kunlun"), true);
  assert.equal(hubPreviewVisible(hubPreviewRadius("kunlun") + 1, "kunlun"), false);
  assert.equal(hubPreviewVisible(30), true); // 도착 반경에서는 이미 보여야 한다
  // 큰 거점(항주 392m 반경)은 외곽에서 도착 전환, 프리뷰도 그만큼 일찍
  assert.equal(hubArrivalRadius("hangzhou"), 414);
  assert.equal(hubArrivalRadius("inn_village"), 84);
  assert.ok(hubPreviewRadius("hangzhou") >= hubArrivalRadius("hangzhou") + 200);
  assert.ok(hubPreviewRadius("inn_village") > 700); // 경계 대각 반경+620m
  assert.ok(hubPreviewDropRadius("hangzhou") > hubPreviewRadius("hangzhou"));
  assert.equal(hubPreviewVisible(600, "hangzhou"), true);
  assert.equal(hubPreviewVisible(600, "inn_village"), true); // 경계까지 620m부터 실루엣
  assert.equal(compassHubMarkersVisible(true), true);  // 야외: 표시
  assert.equal(compassHubMarkersVisible(false), false); // 거점 안: 숨김 (출구 안내만)
});

test("방향 이동 연속성: 경계를 나간 위치 그대로 야외에 서고, 되돌아가면 재입장한다", () => {
  const s = createWorld("nangin"); s.currentLocationId = "inn_village"; // 객잔 마을에서 경계 이탈 검증
  const hub = worldFromLonLat(hubGeo("inn_village")!.lon, hubGeo("inn_village")!.lat);
  // 남쪽 경계(z=72.8, 2.8배 확대 후 inn_village bounds)에서 나간다: 월드 좌표 = 거점 중심 + 로컬 오프셋
  assert.equal(exitToWilderness(s, 0, 1, { x: 0, z: 72.8 }), true);
  assert.ok(Math.abs(s.worldPosition.x - hub.x) < 1e-9);
  assert.ok(Math.abs(s.worldPosition.z - (hub.z + 72.8)) < 1e-9);
  // 막 나왔을 때는 반경 안이어도 즉시 재입장하지 않는다
  assert.equal(advanceWilderness(s, 0, 5), null);
  assert.equal(s.inWilderness, true);
  // 남쪽으로 충분히 멀어지면 도착하지 않는다
  assert.equal(advanceWilderness(s, 0, 30), null);
  assert.equal(s.inWilderness, true);
  // 되돌아가 거점 반경에 닿으면 출발 거점으로 재입장한다
  let arrived: string | null = null;
  for (let i = 0; i < 20 && !arrived; i++) arrived = advanceWilderness(s, 0, -5);
  assert.equal(arrived, "inn_village");
  assert.equal(s.inWilderness, false);
});

import { buildNavGrid, findPath, lineClear, navGridFromStrings, NAV_JUMP_HEIGHT } from "../src/core/pathfinding.ts";
import { validateHubLayouts, hubLayoutById } from "../src/core/hub-layout.ts";

test("A* 길찾기: 벽을 돌아서 추격한다 (사용자 예시 격자)", () => {
  // 0=이동 가능, 1=벽. 적 (행0,열0) → 플레이어 (행2,열0): 가운데 벽 행을 돌아가야 한다
  const grid = navGridFromStrings([
    "00000",
    "11101",
    "00000",
  ]);
  const path = findPath(grid, { x: 0, z: 0 }, { x: 0, z: 2 });
  assert.ok(path, "경로가 있어야 한다");
  assert.ok(path!.length >= 2, "직선이 아니라 돌아가는 경로");
  const last = path![path!.length - 1];
  assert.equal(last.x, 0); assert.equal(last.z, 2);
  // 경로가 벽 셀(1행 x=0..2,4)을 지나지 않는다
  for (const wp of path!) assert.ok(!(wp.z === 1 && wp.x !== 3), `벽 통과: ${wp.x},${wp.z}`);
  // 틈(x=3)을 지난다
  assert.ok(path!.some((wp) => wp.x === 3), "벽의 틈을 통과해야 한다");
});

test("A* 길찾기: 완전히 막히면 null, 목표가 벽 안이면 근처까지", () => {
  const grid = navGridFromStrings([
    "000",
    "111",
    "000",
  ]);
  assert.equal(findPath(grid, { x: 0, z: 0 }, { x: 0, z: 2 }), null);
  // 목표 셀이 벽이면 가장 가까운 빈 셀까지는 간다 (벽 뒤 플레이어 추격)
  const path = findPath(grid, { x: 0, z: 0 }, { x: 1, z: 1 });
  assert.ok(path && path.length >= 1);
});

test("A* 길찾기: 낮은 담장은 뛰어넘고, 높은 성벽은 돌아간다", () => {
  // 담장 1.1m (jumpable) vs 성벽 4.5m (blocked)
  const fence = [{ minX: -0.2, maxX: 0.2, minZ: -5, maxZ: 5, top: 1.1 }];
  const gridF = buildNavGrid(fence, [], [], { minX: -5, maxX: 5, minZ: -7, maxZ: 7 });
  const pathF = findPath(gridF, { x: -3, z: 0 }, { x: 3, z: 0 });
  assert.ok(pathF, "담장은 넘어갈 수 있어야 한다");
  assert.ok(pathF!.some((wp) => wp.jump), "jump 웨이포인트가 있어야 한다");
  assert.ok(1.1 <= NAV_JUMP_HEIGHT);
  // 점프 금지면 담장도 돌아가거나(끝이 열려 있음) 막힌다 — 여기선 끝으로 돌아간다
  const pathNoJump = findPath(gridF, { x: -3, z: 0 }, { x: 3, z: 0 }, { allowJump: false });
  assert.ok(pathNoJump && !pathNoJump.some((wp) => wp.jump));

  const wall = [{ minX: -0.6, maxX: 0.6, minZ: -5, maxZ: 3, top: 4.5 }];
  const gridW = buildNavGrid(wall, [], [], { minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
  const pathW = findPath(gridW, { x: -3, z: 0 }, { x: 3, z: 0 });
  assert.ok(pathW, "성벽은 끝으로 돌아갈 수 있어야 한다");
  assert.ok(pathW!.some((wp) => wp.z > 3), "성벽 끝(z>3)을 돌아야 한다");
  assert.ok(!pathW!.some((wp) => wp.jump), "성벽은 뛰어넘지 않는다");
});

test("A* 길찾기: 테라스 절벽은 오르지 못하고 경사로로 올라간다", () => {
  // 테라스(높이 3, z<0) + 경사로(x 2..4, z 0..5, 3→0)
  const platforms = [{ minX: -10, maxX: 10, minZ: -10, maxZ: 0, top: 3.14 }];
  const colliders = [{ minX: -10, maxX: 10, minZ: -10, maxZ: 0, top: 3.14 }]; // 절벽 측면
  const ramps = [{ minX: 2, maxX: 4, minZ: 0, maxZ: 5, axis: "z" as const, h0: 3.14, h1: 0 }];
  const grid = buildNavGrid(colliders, platforms, ramps, { minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  const path = findPath(grid, { x: -5, z: 6 }, { x: -5, z: -5 });
  assert.ok(path, "경사로를 통해 테라스에 오를 수 있어야 한다");
  // 경사로 구간(x 2..4)을 지난다
  assert.ok(path!.some((wp) => wp.x >= 1 && wp.x <= 5 && wp.z >= 0 && wp.z <= 5),
    `경사로 통과 필요: ${JSON.stringify(path)}`);
  // 높이 차가 한 번에 크게 뛰지 않는다 (절벽 등반 없음)
  let prevY = 0;
  for (const wp of path!) { assert.ok(wp.y - prevY <= 3.2); prevY = wp.y; }
});

test("A* 길찾기: 직선 가시성(lineClear) 판정", () => {
  const wall = [{ minX: -0.2, maxX: 0.2, minZ: -5, maxZ: 5, top: 3.2 }];
  assert.equal(lineClear(wall, -3, 0, 3, 0, 0), false); // 벽이 가로막음
  assert.equal(lineClear(wall, -3, 0, -1, 0, 0), true); // 벽 앞까지는 직행
  assert.equal(lineClear(wall, -3, 0, 3, 0, 3.6), true); // 지붕 위에서는 통과
});

test("거점 레이아웃 데이터: hub-layouts.json 검증과 3곳 데이터화", async () => {
  const { readFileSync } = await import("node:fs");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  const knownIds = worldmap.locations.map((l: { id: string }) => l.id);
  assert.deepEqual(validateHubLayouts(data, knownIds), []);
  for (const id of ["inn_village", "huashan", "hangzhou"]) {
    const layout = hubLayoutById(data, id);
    assert.ok(layout, `${id} 레이아웃이 있어야 한다`);
    assert.ok(layout!.elements.length >= 8, `${id} 건물/요소 배치`);
    assert.ok(layout!.npcs.length >= 3, `${id} NPC 배치`);
    assert.ok(layout!.travelPoint, `${id} 역참 위치`);
    assert.ok(layout!.bounds.minX < layout!.bounds.maxX);
  }
  // 객잔 마을: 순찰 경로와 특수 NPC(협객/도적/복수자)가 데이터에 있다
  const inn = hubLayoutById(data, "inn_village")!;
  assert.ok(inn.patrolWaypoints && inn.patrolWaypoints.length >= 4);
  assert.ok(inn.npcs.some((n) => n.role === "hero"));
  assert.ok(inn.npcs.some((n) => n.role === "bandit"));
  assert.ok(inn.elements.some((e) => e.kind === "inn_building"));
  assert.ok(inn.elements.some((e) => e.kind === "table"));
  // 화산파: 마을·외곽·핵심 3단 테라스 + 산길/거친 비탈 (2026-12-29 문파 재설계)
  const hua = hubLayoutById(data, "huashan")!;
  assert.equal(hua.elements.filter((e) => e.kind === "terrace").length, 3);
  const ramps = hua.elements.filter((e) => e.kind === "ramp");
  assert.ok(ramps.filter((e) => e.surface === "path").length >= 3, "산길 3단");
  assert.ok(ramps.filter((e) => e.surface === "rough").length >= 3, "거친 비탈 3단");
  assert.ok(ramps.every((e) => e.surface === "path" || e.surface === "rough"),
    "비탈은 산길과 거친 비탈 두 종류");
  for (const r of ramps.filter((e) => e.surface === "path"))
    assert.ok(Math.abs(r.h1! - r.h0!) / (r.d ?? 9) <= 0.38, "산길은 완만하다");
  // 깨진 데이터는 명시적으로 실패한다
  const broken = JSON.parse(JSON.stringify(data));
  broken.layouts[0].elements.push({ kind: "castle", x: 0, z: 0 });
  assert.ok(validateHubLayouts(broken, knownIds).length > 0);
});

test("도시 레퍼런스: 항주 규모·구역·열린 건물·NPC·퀘스트", async () => {
  const { readFileSync } = await import("node:fs");
  const { isOpenBuilding, zoneAt, zoneRule } = await import("../src/core/hub-layout.ts");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const hz = hubLayoutById(data, "hangzhou")!;
  // 대도시 규모: 784x770m (2.8배 확대, 기존 88x84m의 면적 10배 이상), 구역 7
  const area = (hz.bounds.maxX - hz.bounds.minX) * (hz.bounds.maxZ - hz.bounds.minZ);
  assert.ok(area >= 10 * 88 * 84, `면적 ${area} (기존의 ${(area / (88 * 84)).toFixed(1)}배)`);
  assert.ok((hz.zones || []).length >= 7, "구역 구성");
  const zoneKinds = new Set((hz.zones || []).map((z) => z.kind));
  for (const k of ["orthodox", "alley", "border", "canal", "residential", "gate"])
    assert.ok(zoneKinds.has(k), `구역 성격 ${k}`);
  const halls = hz.elements.filter((e) => e.kind === "hall");
  const open = halls.filter((e) => isOpenBuilding(e));
  const closed = halls.filter((e) => !isOpenBuilding(e));
  assert.ok(halls.length >= 160, `건물 ${halls.length}채`);
  assert.ok(open.length >= 75, `이름 붙은 열린 건물 ${open.length}채`);
  assert.ok(closed.length >= 60, `이름 없는 닫힌 건물 ${closed.length}채`);
  assert.ok(open.every((e) => e.sign && e.facility), "열린 건물은 간판+facility");
  assert.ok(closed.every((e) => !e.sign), "닫힌 건물은 이름 없음");
  // 필수 시설이 다 있다
  const facilities = new Set(open.map((e) => e.facility));
  for (const f of ["inn", "restaurant", "bureau", "office", "pharmacy", "smithy",
    "gisaeng", "gambling", "blackmarket", "station", "warehouse", "tea"])
    assert.ok(facilities.has(f), `시설 ${f}`);
  // 많은 사람: 역할·동선·실내 NPC
  assert.ok(hz.npcs.length >= 110, `NPC ${hz.npcs.length}명`);
  assert.ok(hz.npcs.filter((n) => n.route && n.route.length >= 2).length >= 14, "일과 동선 NPC");
  assert.ok(hz.npcs.filter((n) => (n.wanderRadius ?? 2) <= 1.8).length >= 40, "실내 NPC");
  const jobs = new Set(hz.npcs.map((n) => n.job));
  for (const j of ["innkeeper", "waiter", "officer", "patrol", "escort", "pharmacist",
    "smith", "boatman", "beggar", "gisaeng", "gambling_host", "informant"])
    assert.ok(jobs.has(j), `역할 ${j}`);
  // 퀘스트는 레이아웃이 아니라 data/quests.json 풀에 있다
  assert.equal(hz.quests, undefined);
  // 구역 직접 표기 없음: HUD 장소명만, 경계 문에는 간판이 없다 (분위기로 읽힌다)
  for (const z of hz.zones)
    assert.ok(!/정파구역|사파구역|접경구역|주거구역/.test(z.name), `구역명 ${z.name}`);
  const boundaryGates = hz.elements.filter((e) => e.kind === "gate" &&
    (e.z === -162.4 || e.x === -173.6));
  assert.ok(boundaryGates.length >= 8);
  assert.ok(boundaryGates.every((e) => !e.sign), "경계 문 간판 없음");
  // 분위기 단서: 북쪽 경계 옅은 등 / 서쪽 경계 붉은 등
  assert.ok(hz.props.some((pr) => pr.kind === "lantern" && pr.color === 0xdfe8f0 && pr.z < -162.4));
  assert.ok(hz.props.some((pr) => pr.kind === "lantern" && pr.color === 0xd94f3d && pr.x < -173.6));
  // 구역 판정: 정파/사파/접경/운하/주거/성문
  assert.equal(zoneAt(hz, 0, -268.8)?.kind, "orthodox");
  assert.equal(zoneAt(hz, -271.6, 50.4)?.kind, "alley");
  assert.equal(zoneAt(hz, 0, 50.4)?.kind, "border");
  assert.equal(zoneAt(hz, 257.6, 50.4)?.kind, "canal");
  assert.equal(zoneAt(hz, 0, 252)?.kind, "residential");
  assert.equal(zoneAt(hz, 0, 330.4)?.kind, "gate");
  // 구역 규칙: 정파 개입 확실·주목도 큼, 사파 약함, 접경 소문 빠름
  assert.equal(zoneRule("orthodox").heroInterventionChance, 1);
  assert.ok(zoneRule("alley").heroInterventionChance < zoneRule("border").heroInterventionChance);
  assert.ok(zoneRule("orthodox").heatMultiplier > zoneRule("alley").heatMultiplier);
  assert.ok(zoneRule("border").rumorSpread > zoneRule("orthodox").rumorSpread);
});

test("서안 확장: 레이아웃 도시 규모·구역·서역상단 회관·도착 반경", async () => {
  const { readFileSync } = await import("node:fs");
  const { isOpenBuilding, zoneAt } = await import("../src/core/hub-layout.ts");
  const { hubArrivalRadius, hubPreviewRadius } = await import("../src/core/geography.ts");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  assert.deepEqual(validateHubLayouts(data, worldmap.locations.map((l: { id: string }) => l.id)), []);
  const xa = hubLayoutById(data, "xian")!;
  assert.ok(xa, "서안 레이아웃이 있어야 한다 (템플릿 폴백 아님)");
  assert.equal(xa.bounds.maxX - xa.bounds.minX, 616);
  assert.equal(xa.bounds.maxZ - xa.bounds.minZ, 588);
  assert.equal((xa.zones || []).length, 6);
  const kinds = new Set((xa.zones || []).map((z) => z.kind));
  for (const k of ["orthodox", "alley", "border", "market", "residential", "gate"])
    assert.ok(kinds.has(k), `구역 성격 ${k}`);
  // 구역 직접 표기 없음: HUD는 장소명만 (관아 거리/서시 뒷골목/주작대로 시전/동시 거리)
  for (const z of xa.zones)
    assert.ok(!/정파구역|사파구역|접경구역|주거구역/.test(z.name), `구역명 ${z.name}`);
  const boundaryGates = xa.elements.filter((e) => e.kind === "gate" &&
    (e.z === -134.4 || e.x === -156.8 || e.x === 156.8));
  assert.ok(boundaryGates.length >= 12, `경계 문 ${boundaryGates.length}곳`);
  assert.ok(boundaryGates.every((e) => !e.sign), "경계 문 간판 없음 (등롱·깃발 분위기로 읽힌다)");
  assert.ok(xa.props.some((pr) => pr.kind === "lantern" && pr.color === 0xdfe8f0 && pr.z < -134.4),
    "관아 거리 쪽 옅은 등");
  assert.ok(xa.props.some((pr) => pr.kind === "lantern" && pr.color === 0xd94f3d && pr.x < -156.8),
    "서시 뒷골목 쪽 붉은 등");
  // 구역 판정: 관아/서시/시전/동시/남쪽 골목/남문
  assert.equal(zoneAt(xa, 0, -240.8)?.kind, "orthodox");
  assert.equal(zoneAt(xa, -246.4, -5.6)?.kind, "alley");
  assert.equal(zoneAt(xa, 0, 33.6)?.kind, "border");
  assert.equal(zoneAt(xa, 218.4, 33.6)?.kind, "market");
  assert.equal(zoneAt(xa, 145.6, 229.6)?.kind, "residential");
  assert.equal(zoneAt(xa, 0, 280)?.kind, "gate");
  // 건물: 이름 붙은 열린 문 / 이름 없는 닫힌 문, 겹침 0
  const halls = xa.elements.filter((e) => e.kind === "hall");
  const open = halls.filter((e) => isOpenBuilding(e));
  const closed = halls.filter((e) => !isOpenBuilding(e));
  assert.ok(halls.length >= 90, `건물 ${halls.length}채`);
  assert.ok(open.length >= 50, `이름 붙은 열린 건물 ${open.length}채`);
  assert.ok(closed.length >= 40, `이름 없는 닫힌 건물 ${closed.length}채`);
  assert.ok(open.every((e) => e.sign && e.facility), "열린 건물은 간판+facility");
  assert.ok(closed.every((e) => !e.sign), "닫힌 건물은 이름 없음");
  const aabb = (e: any) => {
    const swap = e.rotationY && Math.abs(Math.sin(e.rotationY)) > 0.5;
    return { hw: (swap ? e.d : e.w) / 2, hd: (swap ? e.w : e.d) / 2 };
  };
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j], A = aabb(a), B = aabb(b);
    assert.ok(!(Math.abs(a.x - b.x) < A.hw + B.hw - 0.2 &&
      Math.abs(a.z - b.z) < A.hd + B.hd - 0.2),
      `건물 겹침: ${a.sign || "무명"}(${a.x},${a.z}) vs ${b.sign || "무명"}(${b.x},${b.z})`);
  }
  // 필수 시설 + 서안 고유 시설(서역상단 회관·낙타 마방)
  const facilities = new Set(open.map((e) => e.facility));
  for (const f of ["inn", "restaurant", "bureau", "office", "pharmacy", "smithy",
    "gisaeng", "gambling", "blackmarket", "station", "tea", "caravan"])
    assert.ok(facilities.has(f), `시설 ${f}`);
  const caravan = open.find((e) => e.facility === "caravan")!;
  assert.equal(caravan.sign, "서역상단 회관");
  assert.equal(caravan.zone, "alley");
  assert.ok(open.some((e) => e.sign === "낙타 마방" && e.facility === "station"));
  // 사람: 실내 주인·동선·구역별 구성, 회관 상주(상단주=표국 의뢰, 통역=정보전)
  assert.ok(xa.npcs.length >= 95, `NPC ${xa.npcs.length}명`);
  assert.ok(xa.npcs.filter((n) => n.route && n.route.length >= 2).length >= 14, "일과 동선 NPC");
  assert.ok(xa.npcs.filter((n) => (n.wanderRadius ?? 2) <= 1.8).length >= 40, "실내 NPC");
  const jobs = new Set(xa.npcs.map((n) => n.job));
  for (const j of ["innkeeper", "waiter", "officer", "patrol", "escort", "pharmacist",
    "smith", "beggar", "gisaeng", "gambling_host", "informant", "bureau_chief",
    "station_keeper", "ally_master", "wanted"])
    assert.ok(jobs.has(j), `역할 ${j}`);
  const chief = xa.npcs.find((n) => n.id === "xa_caravan_chief")!;
  const interpreter = xa.npcs.find((n) => n.id === "xa_interpreter")!;
  assert.equal(chief.job, "bureau_chief");
  assert.equal(interpreter.job, "informant");
  assert.ok(Math.abs(chief.x - caravan.x) < caravan.w! / 2 + 1 &&
    Math.abs(chief.z - caravan.z) < caravan.d! / 2 + 2, "상단주는 회관 안에 상주");
  // 도착/프리뷰/경계 정합: 성벽 밖에서 전환, 역참은 남문 밖, 출구 4방향
  assert.equal(hubArrivalRadius("xian"), 330);
  assert.ok(hubPreviewRadius("xian") > hubArrivalRadius("xian") + 80);
  assert.deepEqual(xa.travelPoint, { x: 0, z: 280 });
  assert.equal((xa.exits || []).length, 4);
  assert.equal(xa.quests, undefined); // 의뢰는 data/quests.json 풀에서 생성
});

test("소주 확장: 수향 레이아웃 도시 규모·운하 다리·비단 시설·도착 반경", async () => {
  const { readFileSync } = await import("node:fs");
  const { isOpenBuilding, zoneAt } = await import("../src/core/hub-layout.ts");
  const { hubArrivalRadius, hubPreviewRadius } = await import("../src/core/geography.ts");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  assert.deepEqual(validateHubLayouts(data, worldmap.locations.map((l: { id: string }) => l.id)), []);
  const sz = hubLayoutById(data, "suzhou")!;
  assert.ok(sz, "소주 레이아웃이 있어야 한다 (템플릿 폴백 아님)");
  assert.equal(sz.bounds.maxX - sz.bounds.minX, 616);
  assert.equal(sz.bounds.maxZ - sz.bounds.minZ, 588);
  assert.equal((sz.zones || []).length, 7);
  const kinds = new Set((sz.zones || []).map((z) => z.kind));
  for (const k of ["orthodox", "alley", "border", "canal", "residential", "gate"])
    assert.ok(kinds.has(k), `구역 성격 ${k}`);
  // 구역 직접 표기 없음: HUD는 장소명만 (부학 거리/산당가 뒷골목/관전가 시전/정원 거리)
  for (const z of sz.zones)
    assert.ok(!/정파구역|사파구역|접경구역|주거구역/.test(z.name), `구역명 ${z.name}`);
  const boundaryGates = sz.elements.filter((e) => e.kind === "gate" &&
    (e.z === -134.4 || e.x === -156.8));
  assert.ok(boundaryGates.length >= 8, `경계 문 ${boundaryGates.length}곳`);
  assert.ok(boundaryGates.every((e) => !e.sign), "경계 문 간판 없음 (등롱·깃발·운하로 읽힌다)");
  assert.ok(sz.props.some((pr) => pr.kind === "lantern" && pr.color === 0xdfe8f0 && pr.z < -134.4),
    "부학 거리 쪽 옅은 등");
  assert.ok(sz.props.some((pr) => pr.kind === "lantern" && pr.color === 0xd94f3d && pr.x < -156.8),
    "산당가 뒷골목 쪽 붉은 등");
  // 구역 판정: 부학/뒷골목/시전/운하/정원/남문
  assert.equal(zoneAt(sz, 0, -240.8)?.kind, "orthodox");
  assert.equal(zoneAt(sz, -246.4, -5.6)?.kind, "alley");
  assert.equal(zoneAt(sz, 0, 33.6)?.kind, "border");
  assert.equal(zoneAt(sz, 182, 33.6)?.kind, "canal");
  assert.equal(zoneAt(sz, 246.4, -5.6)?.name, "정원 거리");
  assert.equal(zoneAt(sz, 0, 280)?.kind, "gate");
  // 운하·다리·배: 동서 대로마다 다리 6곳, 건물은 물 안에 없다
  const canal = sz.elements.find((e) => e.kind === "canal") as any;
  assert.ok(canal && canal.x === 182 && canal.bridges.length === 6, "운하와 다리 6곳");
  assert.ok(sz.props.filter((pr) => pr.kind === "boat").length >= 3, "운하 배");
  const halls = sz.elements.filter((e) => e.kind === "hall");
  const open = halls.filter((e) => isOpenBuilding(e));
  const closed = halls.filter((e) => !isOpenBuilding(e));
  // 운하·물가 산책로 자리만큼 건물은 서안(103채)보다 적다
  assert.ok(halls.length >= 85, `건물 ${halls.length}채`);
  assert.ok(open.length >= 45, `이름 붙은 열린 건물 ${open.length}채`);
  assert.ok(closed.length >= 38, `이름 없는 닫힌 건물 ${closed.length}채`);
  assert.ok(open.every((e) => e.sign && e.facility), "열린 건물은 간판+facility");
  assert.ok(closed.every((e) => !e.sign), "닫힌 건물은 이름 없음");
  const aabb = (e: any) => {
    const swap = e.rotationY && Math.abs(Math.sin(e.rotationY)) > 0.5;
    return { hw: (swap ? e.d : e.w) / 2, hd: (swap ? e.w : e.d) / 2 };
  };
  for (const hld of halls) {
    const { hw } = aabb(hld);
    assert.ok(hld.x + hw <= canal.x - canal.w / 2 + 0.01 ||
      hld.x - hw >= canal.x + canal.w / 2 - 0.01,
      `건물 ${hld.sign || "무명"}(${hld.x},${hld.z})이 운하 물에 걸쳤다`);
  }
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j], A = aabb(a), B = aabb(b);
    assert.ok(!(Math.abs(a.x - b.x) < A.hw + B.hw - 0.2 &&
      Math.abs(a.z - b.z) < A.hd + B.hd - 0.2),
      `건물 겹침: ${a.sign || "무명"}(${a.x},${a.z}) vs ${b.sign || "무명"}(${b.x},${b.z})`);
  }
  // 필수 시설 + 소주 고유 시설(강남직조국·비단상·다루·정원)
  const facilities = new Set(open.map((e) => e.facility));
  for (const f of ["inn", "restaurant", "bureau", "office", "pharmacy", "smithy",
    "gisaeng", "gambling", "blackmarket", "station", "tea", "silk", "warehouse"])
    assert.ok(facilities.has(f), `시설 ${f}`);
  const silkWorks = open.find((e) => e.sign === "강남직조국")!;
  assert.equal(silkWorks.facility, "silk");
  assert.ok(open.filter((e) => e.facility === "silk").length >= 3, "비단 시설 3곳 이상");
  assert.ok(open.filter((e) => e.facility === "tea").length >= 2, "다루 2곳 이상");
  for (const sign of ["졸정원", "창랑정", "사자림", "한산사"])
    assert.ok(open.some((e) => e.sign === sign), `랜드마크 ${sign}`);
  // 사람: 실내 주인·동선·뱃사공, 직조국 상주(행수·장인=상인 의뢰 경로)
  assert.ok(sz.npcs.length >= 100, `NPC ${sz.npcs.length}명`);
  assert.ok(sz.npcs.filter((n) => n.route && n.route.length >= 2).length >= 15, "일과 동선 NPC");
  assert.ok(sz.npcs.filter((n) => (n.wanderRadius ?? 2) <= 1.8).length >= 40, "실내 NPC");
  const jobs = new Set(sz.npcs.map((n) => n.job));
  for (const j of ["innkeeper", "waiter", "officer", "patrol", "escort", "pharmacist",
    "smith", "boatman", "beggar", "gisaeng", "gambling_host", "informant",
    "bureau_chief", "station_keeper", "ally_master", "wanted", "tea_host"])
    assert.ok(jobs.has(j), `역할 ${j}`);
  const chief = sz.npcs.find((n) => n.id === "sz_silk_chief")!;
  const artisan = sz.npcs.find((n) => n.id === "sz_silk_artisan")!;
  assert.equal(chief.job, "merchant");
  assert.equal(artisan.job, "merchant");
  assert.ok(Math.abs(chief.x - silkWorks.x) < silkWorks.w! / 2 + 2 &&
    Math.abs(chief.z - silkWorks.z) < silkWorks.d! / 2 + 2, "직조국 행수는 건물 안에 상주");
  // 동선 지점은 운하 물 안이 아니다 (다리 위만 허용)
  for (const n of sz.npcs) for (const [rx, rz] of n.route || [])
    assert.ok(Math.abs(rx - canal.x) >= canal.w / 2 ||
      canal.bridges.some((bz: number) => Math.abs(rz - bz) < 1.5),
      `${n.id} 동선(${rx},${rz})이 운하 물 안`);
  // 도착/프리뷰/경계 정합
  assert.equal(hubArrivalRadius("suzhou"), 330);
  assert.ok(hubPreviewRadius("suzhou") > hubArrivalRadius("suzhou") + 80);
  assert.deepEqual(sz.travelPoint, { x: 0, z: 280 });
  assert.equal((sz.exits || []).length, 4);
  assert.equal(sz.quests, undefined); // 의뢰는 data/quests.json 풀에서 생성
});

test("성도 확장: 촉 레이아웃 도시 규모·당가 약방 접선·도착 반경", async () => {
  const { readFileSync } = await import("node:fs");
  const { isOpenBuilding, zoneAt } = await import("../src/core/hub-layout.ts");
  const { hubArrivalRadius, hubPreviewRadius } = await import("../src/core/geography.ts");
  const { isSectContact } = await import("../src/core/sects.ts");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  assert.deepEqual(validateHubLayouts(data, worldmap.locations.map((l: { id: string }) => l.id)), []);
  const cd = hubLayoutById(data, "chengdu")!;
  assert.ok(cd, "성도 레이아웃이 있어야 한다 (템플릿 폴백 아님)");
  assert.equal(cd.bounds.maxX - cd.bounds.minX, 616);
  assert.equal(cd.bounds.maxZ - cd.bounds.minZ, 588);
  assert.equal((cd.zones || []).length, 6);
  const kinds = new Set((cd.zones || []).map((z) => z.kind));
  for (const k of ["orthodox", "alley", "border", "market", "residential", "gate"])
    assert.ok(kinds.has(k), `구역 성격 ${k}`);
  // 구역 직접 표기 없음: HUD는 장소명만 (무후사 거리/초당 뒷골목/춘희 시전/금강 거리)
  for (const z of cd.zones)
    assert.ok(!/정파구역|사파구역|접경구역|주거구역/.test(z.name), `구역명 ${z.name}`);
  const boundaryGates = cd.elements.filter((e) => e.kind === "gate" &&
    (e.z === -134.4 || e.x === -156.8 || e.x === 156.8));
  assert.ok(boundaryGates.length >= 12, `경계 문 ${boundaryGates.length}곳`);
  assert.ok(boundaryGates.every((e) => !e.sign), "경계 문 간판 없음 (등롱·깃발 분위기로 읽힌다)");
  assert.ok(cd.props.some((pr) => pr.kind === "lantern" && pr.color === 0xdfe8f0 && pr.z < -134.4),
    "무후사 거리 쪽 옅은 등");
  assert.ok(cd.props.some((pr) => pr.kind === "lantern" && pr.color === 0xd94f3d && pr.x < -156.8),
    "초당 뒷골목 쪽 붉은 등");
  assert.ok(cd.props.some((pr) => pr.kind === "lantern" && pr.color === 0x7ab5a8 && pr.x > 156.8),
    "금강 거리 쪽 청록 등");
  assert.ok(cd.props.filter((pr) => pr.kind === "bamboo").length >= 5, "대나무 숲 소품");
  // 구역 판정: 무후사/뒷골목/시전/금강/남쪽 골목/남문
  assert.equal(zoneAt(cd, 0, -240.8)?.kind, "orthodox");
  assert.equal(zoneAt(cd, -246.4, 72.8)?.kind, "alley");
  assert.equal(zoneAt(cd, 42, -5.6)?.kind, "border");
  assert.equal(zoneAt(cd, 218.4, 33.6)?.kind, "market");
  assert.equal(zoneAt(cd, 145.6, 229.6)?.kind, "residential");
  assert.equal(zoneAt(cd, 0, 280)?.kind, "gate");
  // 건물: 이름 붙은 열린 문 / 이름 없는 닫힌 문, 겹침 0
  const halls = cd.elements.filter((e) => e.kind === "hall");
  const open = halls.filter((e) => isOpenBuilding(e));
  const closed = halls.filter((e) => !isOpenBuilding(e));
  assert.ok(halls.length >= 90, `건물 ${halls.length}채`);
  assert.ok(open.length >= 50, `이름 붙은 열린 건물 ${open.length}채`);
  assert.ok(closed.length >= 30, `이름 없는 닫힌 건물 ${closed.length}채`);
  assert.ok(open.every((e) => e.sign && e.facility), "열린 건물은 간판+facility");
  assert.ok(closed.every((e) => !e.sign), "닫힌 건물은 이름 없음");
  const aabb = (e: any) => {
    const swap = e.rotationY && Math.abs(Math.sin(e.rotationY)) > 0.5;
    return { hw: (swap ? e.d : e.w) / 2, hd: (swap ? e.w : e.d) / 2 };
  };
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j], A = aabb(a), B = aabb(b);
    assert.ok(!(Math.abs(a.x - b.x) < A.hw + B.hw - 0.2 &&
      Math.abs(a.z - b.z) < A.hd + B.hd - 0.2),
      `건물 겹침: ${a.sign || "무명"}(${a.x},${a.z}) vs ${b.sign || "무명"}(${b.x},${b.z})`);
  }
  // 필수 시설 + 성도 고유 시설(당가 약방·암기방·촉금/자수·다루)
  const facilities = new Set(open.map((e) => e.facility));
  for (const f of ["inn", "restaurant", "bureau", "office", "pharmacy", "smithy",
    "gisaeng", "gambling", "blackmarket", "station", "tea", "silk", "cloth", "warehouse"])
    assert.ok(facilities.has(f), `시설 ${f}`);
  const danggaShop = open.find((e) => e.sign === "당가 약방")!;
  assert.equal(danggaShop.facility, "pharmacy");
  assert.equal(danggaShop.zone, "border");
  const hiddenShop = open.find((e) => e.sign === "암기방")!;
  assert.equal(hiddenShop.facility, "blackmarket");
  assert.equal(hiddenShop.zone, "alley");
  assert.ok(open.filter((e) => e.facility === "silk").length >= 2, "촉금 시설 2곳 이상");
  assert.ok(open.filter((e) => e.facility === "tea").length >= 3, "다루 3곳 이상");
  assert.ok(open.filter((e) => e.facility === "cloth").length >= 2, "포목·자수 시설 2곳 이상");
  for (const sign of ["무후사", "두보초당", "자수방", "몽정다루"])
    assert.ok(open.some((e) => e.sign === sign), `랜드마크 ${sign}`);
  // 사람: 실내 주인·동선·뱃사공, 당가 약방 상주(약재상=치료/접선, 접선책=정보)
  assert.ok(cd.npcs.length >= 100, `NPC ${cd.npcs.length}명`);
  assert.ok(cd.npcs.filter((n) => n.route && n.route.length >= 2).length >= 15, "일과 동선 NPC");
  assert.ok(cd.npcs.filter((n) => (n.wanderRadius ?? 2) <= 1.8).length >= 45, "실내 NPC");
  const jobs = new Set(cd.npcs.map((n) => n.job));
  for (const j of ["innkeeper", "waiter", "officer", "patrol", "escort", "pharmacist",
    "smith", "boatman", "beggar", "gisaeng", "gambling_host", "informant",
    "bureau_chief", "station_keeper", "ally_master", "wanted", "tea_host"])
    assert.ok(jobs.has(j), `역할 ${j}`);
  const pharmacist = cd.npcs.find((n) => n.id === "cd_dangga_pharmacist")!;
  const contact = cd.npcs.find((n) => n.id === "cd_dangga_contact")!;
  assert.equal(pharmacist.name, "당가 약재상");
  assert.equal(pharmacist.job, "pharmacist");
  assert.equal(contact.role, "martial");
  assert.equal(contact.job, "informant");
  for (const n of [pharmacist, contact])
    assert.ok(Math.abs(n.x - danggaShop.x) < danggaShop.w! / 2 + 2 &&
      Math.abs(n.z - danggaShop.z) < danggaShop.d! / 2 + 2, `${n.name}은 당가 약방 안에 상주`);
  // 기존 당가 설정과 연결: 접선 판정 + 출신 시작 위치가 약방 문 앞
  const sects = JSON.parse(readFileSync(new URL("../data/sects.json", import.meta.url), "utf8"));
  const dangga = sects.sects.find((s: { id: string }) => s.id === "dangga");
  assert.equal(dangga.homeHubId, "chengdu");
  assert.ok(isSectContact(dangga, pharmacist), "당가 약재상은 접선 창구");
  assert.ok(isSectContact(dangga, contact), "당가 접선책은 접선 창구");
  const origin = sects.origins.find((o: { id: string }) => o.id === "origin_dangga");
  assert.deepEqual(origin.spawn, [22.4, -5.6]);
  assert.ok(Math.hypot(origin.spawn[0] - danggaShop.x, origin.spawn[1] - danggaShop.z) < 33.6,
    "당가 출신 시작은 약방 앞");
  for (const hld of halls) {
    const { hw, hd } = aabb(hld);
    assert.ok(!(Math.abs(origin.spawn[0] - hld.x) < hw &&
      Math.abs(origin.spawn[1] - hld.z) < hd), "시작 위치가 건물 안이면 안 된다");
  }
  // 도착/프리뷰/경계 정합
  assert.equal(hubArrivalRadius("chengdu"), 330);
  assert.ok(hubPreviewRadius("chengdu") > hubArrivalRadius("chengdu") + 80);
  assert.deepEqual(cd.travelPoint, { x: 0, z: 280 });
  assert.equal((cd.exits || []).length, 4);
  assert.equal(cd.quests, undefined); // 의뢰는 data/quests.json 풀에서 생성
});

test("데이터 의뢰: 단계 진행·보상·열기·포기 (코어 quests.ts)", async () => {
  const { advanceQuest, applyQuestReward, applyQuestAbandon, applyQuestOpen,
    newQuestProgress, validateQuestDefs } = await import("../src/core/quests.ts");
  const def = {
    id: "t_delivery", title: "시험 배달", source: "bureau", giver: "chief",
    desc: "전달하라",
    stages: [
      { type: "collect" as const, target: "herb", count: 2, text: "약초 2개" },
      { type: "talk" as const, target: "chief", text: "보고하라" },
    ],
    reward: { gold: 50, standing: 5, credit: 3, gratitude: 10 },
    openable: { gold: 30, creditLoss: 8, rewardGold: 10 },
  };
  assert.deepEqual(validateQuestDefs([def], ["chief"]), []);
  assert.ok(validateQuestDefs([{ ...def, giver: "ghost" }], ["chief"]).length > 0);
  const s = createWorld();
  const gold0 = s.player.gold, standing0 = s.player.reputation.standing;
  const prog = newQuestProgress(def, 0);
  assert.equal(advanceQuest(def, prog, { type: "talk", target: "chief" }), null); // 순서 강제
  assert.equal(advanceQuest(def, prog, { type: "collect", target: "herb" }), "advanced");
  assert.equal(prog.stage, 0); // 수집 중에는 단계 유지
  assert.equal(advanceQuest(def, prog, { type: "collect", target: "herb" }), "advanced");
  assert.equal(prog.stage, 1);
  assert.equal(advanceQuest(def, prog, { type: "talk", target: "chief" }), "completed");
  assert.equal(applyQuestReward(s, def, prog), 50);
  assert.equal(s.player.gold, gold0 + 50);
  assert.equal(s.player.reputation.standing, standing0 + 5);
  assert.ok(s.ledger.some((e) => e.subjectId === "chief" && e.kind === "gratitude"));
  // 열기: 내용물 획득·신용 하락·완료 보상 감소
  const prog2 = newQuestProgress(def, 0);
  const credit0 = s.player.reputation.credit;
  assert.ok(applyQuestOpen(s, def, prog2));
  assert.equal(s.player.gold, gold0 + 50 + 30);
  assert.equal(s.player.reputation.credit, credit0 - 8);
  prog2.state = "done";
  assert.equal(applyQuestReward(s, def, prog2), 10);
  // 포기: 신용 하락 + 원한
  const prog3 = newQuestProgress(def, 0);
  applyQuestAbandon(s, def, prog3);
  assert.equal(prog3.state, "abandoned");
  assert.ok(s.ledger.some((e) => e.subjectId === "chief" && e.kind === "grudge"));
});

test("열린 건물 규칙: 이름 있으면 열리고, open 명시가 우선한다", async () => {
  const { isOpenBuilding } = await import("../src/core/hub-layout.ts");
  assert.equal(isOpenBuilding({ kind: "hall", x: 0, z: 0, sign: "객잔" }), true);
  assert.equal(isOpenBuilding({ kind: "hall", x: 0, z: 0 }), false);
  assert.equal(isOpenBuilding({ kind: "hall", x: 0, z: 0, sign: "수상가옥", open: false }), false);
  assert.equal(isOpenBuilding({ kind: "wall", x: 0, z: 0, sign: "성벽" }), false);
});

test("퀘스트 풀: 파일 분리·30종 이상·시점별 가용성·쿨다운·야외/장거리", async () => {
  const { readFileSync } = await import("node:fs");
  const { generateQuestOffers, validateQuestTemplates, questCooldownKey,
    QUEST_REFRESH_GAME_MIN } = await import("../src/core/quests.ts");
  const { hubWorldPos } = await import("../src/core/geography.ts");
  const pool = JSON.parse(readFileSync(new URL("../data/quests.json", import.meta.url), "utf8"));
  const layouts = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
  assert.deepEqual(validateQuestTemplates(pool), []);
  assert.ok(pool.templates.length >= 30, `템플릿 ${pool.templates.length}종`);
  const byScope = (sc: string) => pool.templates.filter((t: any) => t.scope === sc).length;
  assert.ok(byScope("hub") >= 12 && byScope("field") >= 8 && byScope("long") >= 5,
    `hub=${byScope("hub")} field=${byScope("field")} long=${byScope("long")}`);
  // 장거리는 레어: 확률이 낮고 쿨다운이 길다
  for (const t of pool.templates.filter((t: any) => t.scope === "long"))
    assert.ok(t.chance <= 0.15 && t.cooldownDays >= 7, `${t.id} 레어 조건`);

  const inferJob = (name: string, role: string) =>
    /점소이/.test(name) ? "waiter" : /객잔 주인/.test(name) ? "innkeeper" :
    /표사/.test(name) ? "escort" : /관졸|포쾌|병사/.test(name) ? "officer" :
    /거지|정보원/.test(name) ? "beggar" : /약/.test(name) ? "pharmacist" :
    /뱃사공/.test(name) ? "boatman" : /짐꾼/.test(name) ? "porter" :
    /상인|주인/.test(name) ? "merchant" : role === "martial" ? "martial" :
    role === "sapa" ? "sapa" : role === "beggar" ? "beggar" : "resident";
  const hubInfo = (loc: any) => {
    const layout = layouts.layouts.find((l: any) => l.id === loc.id);
    const w = hubWorldPos(loc.id) || { x: 0, z: 0 };
    const npcs = layout
      ? layout.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
          id: n.id, name: n.name, job: n.job || inferJob(n.name, n.role),
          role: n.role, zoneKind: n.zone || null }))
      : loc.npcs.map((n: any, i: number) => ({
          id: `${loc.id}_npc${i + 1}`, name: n.name,
          job: inferJob(n.name, n.role), role: n.role, zoneKind: null }));
    return { id: loc.id, name: loc.name, kind: loc.kind, template: loc.template,
      faction: loc.faction, worldX: w.x, worldZ: w.z, npcs };
  };
  const locations = worldmap.locations.map(hubInfo);
  const ctxAt = (hubId: string, gameMin: number, extra: any = {}) => ({
    seed: 20261227, gameMin, faction: "nangin", standing: 15, credit: 40,
    hub: locations.find((l: any) => l.id === hubId), locations,
    cooldownUntil: {}, activeTemplateIds: [], ...extra,
  });
  const offersAt = (hubId: string, period: number, extra: any = {}) =>
    generateQuestOffers(pool.templates,
      ctxAt(hubId, period * QUEST_REFRESH_GAME_MIN + 540, extra));

  // 결정적: 같은 시점은 같은 목록, 구간이 바뀌면 달라진다. 전부 항상 가능하지 않다.
  const a = offersAt("hangzhou", 3), b = offersAt("hangzhou", 3);
  assert.deepEqual(a.map((q) => q.id), b.map((q) => q.id));
  assert.ok(a.length >= 1 && a.length <= 12, `항주 가용 ${a.length}건`);
  assert.ok(a.length < pool.templates.length);
  const sets = new Set<string>();
  for (let period = 0; period < 24; period++)
    sets.add(offersAt("hangzhou", period).map((q) => q.templateId).sort().join(","));
  assert.ok(sets.size >= 8, `시점별 목록 변화 ${sets.size}종`);
  // 의뢰인당 최대 2건
  const perGiver = new Map<string, number>();
  for (const q of a) perGiver.set(q.giver, (perGiver.get(q.giver) || 0) + 1);
  assert.ok([...perGiver.values()].every((n) => n <= 2));

  // 조건: 낭인은 마교 전용 의뢰를 받지 못하고, 쿨다운 중 템플릿은 안 나온다
  for (let period = 0; period < 24; period++)
    assert.ok(!offersAt("hangzhou", period).some((q) => q.templateId === "magyo_rank"));
  const first = a[0];
  const cooled = offersAt("hangzhou", 3, {
    cooldownUntil: { [questCooldownKey(first.templateId!, "hangzhou")]: 10 ** 9 } });
  assert.ok(!cooled.some((q) => q.templateId === first.templateId));

  // 야외/장거리 인스턴스: 월드 지점·목적지가 구체화되고, 변형이 생긴다
  const seen: any[] = [];
  for (let period = 0; period < 240; period++) seen.push(...offersAt("hangzhou", period));
  const field = seen.find((q) => q.scope === "field");
  assert.ok(field, "야외 퀘스트 등장");
  assert.ok(field.stages.some((s: any) => s.worldX !== undefined), "야외 지점 좌표");
  const long = seen.find((q) => q.scope === "long");
  assert.ok(long, "장거리 퀘스트 등장 (레어하지만 나온다)");
  assert.ok(long.destHubId && long.destHubId !== "hangzhou");
  assert.ok(long.stages.some((s: any) => s.type === "talk" && s.hubId === long.destHubId));
  const hubCount = seen.filter((q) => q.scope === "hub").length;
  const longCount = seen.filter((q) => q.scope === "long").length;
  assert.ok(longCount < hubCount, `장거리 ${longCount} < 거점 내 ${hubCount}`);
  const variants = new Set(seen.filter((q) => q.templateId === "pharmacy_herb")
    .map((q) => `${q.reward.gold}/${q.stages[0].count}/${q.title}`));
  assert.ok(variants.size >= 2, `반복 변형 ${variants.size}종`);

  // 다른 거점에서도 풀 기반 퀘스트가 나온다 (도시·문파·사파)
  for (const hubId of ["luoyang", "huashan", "heukdo", "inn_village"]) {
    let total = 0;
    for (let period = 0; period < 24; period++) total += offersAt(hubId, period).length;
    assert.ok(total > 0, `${hubId} 가용 퀘스트 ${total}건`);
  }
  // 마교 소속은 본산에서 마교 의뢰를 받는다
  let magyoTotal = 0;
  for (let period = 0; period < 24; period++)
    magyoTotal += generateQuestOffers(pool.templates, ctxAt("magyo_hq",
      period * QUEST_REFRESH_GAME_MIN + 540, { faction: "magyo", standing: -20 }))
      .filter((q) => q.templateId === "magyo_rank" || q.templateId === "field_magyo_hunt").length;
  assert.ok(magyoTotal > 0, "마교 전용 의뢰 등장");
});

import { answerDirections, bearingName, directionKnowledge, sortAskablePlaces } from "../src/core/directions.ts";

test("길 묻기: 방위는 실제 좌표 기준 (북=-z, 동=+x)", () => {
  assert.equal(bearingName(0, -10), "북쪽");
  assert.equal(bearingName(10, 0), "동쪽");
  assert.equal(bearingName(0, 10), "남쪽");
  assert.equal(bearingName(-10, -10), "북서쪽");
});

test("길 묻기: NPC마다 다른 답변 방식 (정보상 정확·점소이 랜드마크·사파 분위기·여행객 모름)", () => {
  const place = { id: "p1", name: "점심포", x: 42, z: 34, facility: "shop",
    zoneName: "시전 거리", zoneKind: "border" };
  const landmarks = [{ id: "p2", name: "어항", x: 42, z: 2 }];
  const from = { x: 0, z: 34 };
  const informant = answerDirections(
    { id: "inf1", name: "하오문 정보원", job: "informant", role: "commoner", x: 0, z: 34 },
    place, from, landmarks);
  assert.equal(informant.style, "precise");
  assert.ok(informant.text.includes("동쪽") && informant.text.includes("28보"),
    "42m → 1보≈1.5m 환산 28보 (무협 보 단위)");
  assert.ok(informant.cost > 0 && informant.hint);
  const waiter = answerDirections(
    { id: "w1", name: "점소이", job: "waiter", role: "commoner", zoneKind: "border", x: 0, z: 34 },
    place, from, landmarks);
  assert.equal(waiter.style, "landmark");
  assert.ok(waiter.text.includes("어항"));
  assert.equal(waiter.cost, 0);
  const sapaPlace = { id: "p3", name: "흑호도박장", x: -97, z: 34, facility: "gambling",
    zoneName: "홍등가", zoneKind: "alley" };
  const sapa = answerDirections(
    { id: "s1", name: "사파 왈패", job: "sapa", role: "sapa", zoneKind: "alley", x: -80, z: 34 },
    sapaPlace, { x: -80, z: 34 }, []);
  assert.equal(sapa.style, "atmosphere");
  assert.ok(sapa.text.includes("붉은 등롱"));
  const traveler = answerDirections(
    { id: "t1", name: "여행객", job: "traveler", role: "commoner", x: 0, z: 120 },
    { id: "p4", name: "항주 관아", x: 0, z: -112, zoneKind: "orthodox" },
    { x: 0, z: 120 }, []);
  assert.equal(traveler.style, "unknown");
  assert.equal(traveler.knows, false);
  assert.equal(traveler.hint, false);
});

test("길 묻기: 지식 수준은 구역·거리·직업으로 갈리고 결정적이다", () => {
  const place = { id: "p1", name: "점심포", x: 42, z: 34, zoneKind: "border" };
  const local = { id: "r1", name: "주민", job: "resident", role: "commoner",
    zoneKind: "border", x: 40, z: 30 };
  const far = { id: "r2", name: "주민", job: "resident", role: "commoner",
    zoneKind: "alley", x: -120, z: 100 };
  assert.ok(directionKnowledge(local, place) > directionKnowledge(far, place));
  assert.equal(directionKnowledge(local, place), directionKnowledge(local, place));
});

test("길 묻기: 장소 목록은 주요 시설 먼저, 같은 이름은 하나만", () => {
  const places = [
    { id: "a", name: "점심포", x: 5, z: 0, facility: "shop" },
    { id: "b", name: "역참·길목", x: 100, z: 0, facility: "station" },
    { id: "c", name: "점심포", x: 50, z: 0, facility: "shop" },
    { id: "d", name: "서호객잔", x: 30, z: 0, facility: "inn" },
  ];
  const sorted = sortAskablePlaces(places, { x: 0, z: 0 });
  assert.deepEqual(sorted.map((p) => p.name), ["역참·길목", "서호객잔", "점심포"]);
});

import { baseAlertStage, warningEscalation, witnessedCrimeReaction, decaySectGrudge, isBloodEnemy, encounterReaction } from "../src/core/hostility.ts";

const alertBase = { standing: 15, credit: 20, disguised: false,
  sectGrudge: 0, alliedGrudge: 0, knownCriminal: false };

test("문파 적대: 정·마는 원수 — 발견 즉시 적대, 경고 없음. 위장하면 경계까지만", () => {
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo",
    hubFaction: "jeongpa", hubKind: "sect", standing: -20 }), 3);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa",
    hubFaction: "magyo", hubKind: "magyo", standing: 30 }), 3);
  // 위장 중이면 경계(1)까지만, 그 아래로는 안 내려간다
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo", disguised: true,
    hubFaction: "jeongpa", hubKind: "sect", standing: -20 }), 1);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa", disguised: true,
    hubFaction: "magyo", hubKind: "magyo", standing: 30 }), 1);
  assert.ok(isBloodEnemy("magyo", "jeongpa") && isBloodEnemy("jeongpa", "magyo"));
  assert.ok(!isBloodEnemy("sapa", "jeongpa") && !isBloodEnemy("magyo", "sapa"));
});

test("문파 적대: 도시 마교인은 순찰 공격 대상, 일반인은 도망. 사파는 막기만", () => {
  // 도시에서 위장 안 한 마교인: 적대(순찰·협객 공격)
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo",
    hubFaction: "neutral", hubKind: "city", standing: -20 }), 3);
  // 위장하면 지나갈 수 있다 (악명만으로 판정)
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo", disguised: true,
    hubFaction: "neutral", hubKind: "city", standing: -20 }), 0);
  // 사파 본거지는 기존대로 신용·경계로 막기만 한다 (즉시 공격 아님)
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa", credit: 5,
    hubFaction: "sapa", hubKind: "sapa", standing: 30 }), 1);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo", credit: 5,
    hubFaction: "sapa", hubKind: "sapa", standing: -20 }), 1);
  // 마주침 반응: 원수는 어디서든 공격, 위장하면 경계, 도시 일반인은 도망
  assert.equal(encounterReaction({ playerFaction: "magyo", npcFaction: "jeongpa",
    context: "border", disguised: false, standing: -20 }), "attack");
  assert.equal(encounterReaction({ playerFaction: "jeongpa", npcFaction: "magyo",
    context: "wilderness", disguised: false, standing: 30 }), "attack");
  assert.equal(encounterReaction({ playerFaction: "magyo", npcFaction: "jeongpa",
    context: "city", disguised: true, standing: -20 }), "watch");
  assert.equal(encounterReaction({ playerFaction: "magyo", npcFaction: "neutral",
    context: "city", disguised: false, standing: -20 }), "flee");
  assert.equal(encounterReaction({ playerFaction: "sapa", npcFaction: "jeongpa",
    context: "border", disguised: false, standing: 0 }), "none");
});

test("문파 적대: 자기 문파는 환영, 사파 본거지는 신용으로, 도시는 악명만", () => {
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "jeongpa",
    hubFaction: "jeongpa", hubKind: "sect", standing: 30 }), 0);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "magyo",
    hubFaction: "magyo", hubKind: "magyo", standing: -20 }), 0);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", credit: 40,
    hubFaction: "sapa", hubKind: "sapa" }), 0);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", credit: 5,
    hubFaction: "sapa", hubKind: "sapa" }), 1);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "sapa",
    hubFaction: "neutral", hubKind: "city", standing: -20 }), 0);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin",
    hubFaction: "neutral", hubKind: "city", standing: -90 }), 2);
});

test("문파 적대: 원한이 쌓이면 보자마자 경고/적대, 소문은 같은 진영에 퍼진다", () => {
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", sectGrudge: 80,
    hubFaction: "jeongpa", hubKind: "sect" }), 3);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", sectGrudge: 30,
    hubFaction: "jeongpa", hubKind: "sect" }), 2);
  assert.equal(baseAlertStage({ ...alertBase, playerFaction: "nangin", alliedGrudge: 35,
    hubFaction: "jeongpa", hubKind: "sect" }), 1);
  assert.ok(decaySectGrudge(80, 1440 * 10) < 80);
  assert.equal(decaySectGrudge(3, 1440 * 10), 0);
});

test("문파 적대: 경고 무시하면 적대, 출구로 물러나면 경계로 가라앉는다", () => {
  assert.equal(warningEscalation({ secondsSinceWarn: 3, movedDeeperMeters: 0, nearExit: false }), 2);
  assert.equal(warningEscalation({ secondsSinceWarn: 3, movedDeeperMeters: 8, nearExit: false }), 3);
  assert.equal(warningEscalation({ secondsSinceWarn: 13, movedDeeperMeters: 0, nearExit: false }), 3);
  assert.equal(warningEscalation({ secondsSinceWarn: 13, movedDeeperMeters: 8, nearExit: true }), 1);
});

test("문파 적대: 본거지 목격 살인은 전체 적대+장로, 폭행은 제자 전체 적대", () => {
  const kill = witnessedCrimeReaction("KILLING", "sect", true);
  assert.equal(kill.stage, 3); assert.equal(kill.elderAppears, true);
  assert.ok(kill.sectGrudgeGain >= 60 && kill.alliedGrudgeGain > 0);
  const assault = witnessedCrimeReaction("ASSAULT", "sect", true);
  assert.equal(assault.stage, 3); assert.equal(assault.elderAppears, false);
  const cityKill = witnessedCrimeReaction("KILLING", "city", false);
  assert.ok(cityKill.stage < 3 && !cityKill.elderAppears);
});

import { classifyGrade, canClimbGrade, isSlideGrade, slopeSpeedFactor,
  adjustMoveForSlope, slideVelocity, fallOutcome, MAX_WALK_GRADE, PATH_MAX_GRADE }
  from "../src/core/terrain.ts";
import { canDash, startDash, newDashState, leapVelocity, canRunOnWater,
  DASH_SPEED, LEAP_VEL, DASH_LEAP_VEL } from "../src/core/lightness.ts";

test("산 지형 경사: 산길/거친 비탈/급비탈/절벽 분류와 오르기 판정", () => {
  assert.equal(classifyGrade(0.33), "path");   // 새 산길 3m/9m
  assert.equal(classifyGrade(PATH_MAX_GRADE), "path");
  assert.equal(classifyGrade(0.6), "rough");   // 길 밖 비탈
  assert.equal(classifyGrade(1.0), "slide");   // 급비탈
  assert.equal(classifyGrade(2.0), "cliff");
  assert.ok(canClimbGrade(MAX_WALK_GRADE));
  assert.ok(!canClimbGrade(1.0), "급경사는 걸어 못 오른다");
  assert.ok(canClimbGrade(1.0, true), "경공 대시로는 오른다");
  assert.ok(isSlideGrade(1.0) && !isSlideGrade(0.5));
  // 거친 노면·오르막은 느리고, 산길 평지는 그대로
  assert.ok(slopeSpeedFactor(0.33, true) < slopeSpeedFactor(0.33, false));
  assert.ok(slopeSpeedFactor(0.33, false) < 1);
  assert.equal(slopeSpeedFactor(0, false), 1);
});

test("산 지형 경사: 급경사 오르막은 등고선으로 미끄러지고 경공은 통과", () => {
  // 기울기 (0,-1): 북쪽(-z)으로 갈수록 높아지는 급비탈
  const blocked = adjustMoveForSlope(0, -1, 0, -1);
  assert.ok(blocked.blocked && Math.abs(blocked.dz) < 1e-9, "오르막 성분 제거");
  const contour = adjustMoveForSlope(1, 0, 0, -1);
  assert.ok(!contour.blocked && contour.dx === 1, "등고선 이동은 허용");
  const dash = adjustMoveForSlope(0, -1, 0, -1, true);
  assert.ok(!dash.blocked && dash.dz === -1, "경공 대시는 급경사도 오른다");
  const sv = slideVelocity(0, -1);
  assert.ok(sv.vz > 0, "급비탈에서는 아래(+z)로 미끄러진다");
  assert.equal(slideVelocity(0, -0.33).vz, 0, "산길에서는 미끄러지지 않는다");
});

test("낙하: 비탈 착지는 미끄러지며 경감, 절벽 아래 평지는 큰 피해", () => {
  assert.equal(fallOutcome(3, 0).damage, 0);
  assert.ok(fallOutcome(12, 0).downed, "평지 12m 낙하 행동불능");
  const slope = fallOutcome(12, 0.8);
  assert.ok(slope.slid && !slope.downed && slope.damage === 0, "비탈 착지 경감");
  assert.ok(fallOutcome(9, 0).damage > 0);
});

test("경공 대시 규칙: 쿨다운·에너지·도약·물 위 달리기", () => {
  const dash = newDashState();
  assert.ok(canDash(100, dash));
  const r = startDash(dash, 100, 3, 4);
  assert.ok(r.ok && r.energy < 100);
  assert.ok(Math.abs(Math.hypot(dash.dashDirX, dash.dashDirZ) - 1) < 1e-9, "방향 정규화");
  assert.ok(!canDash(100, dash), "대시 중/쿨다운 중 재대시 불가");
  assert.ok(DASH_SPEED > 14.3, "말보다 빠른 순간 질주");
  assert.ok(leapVelocity(true) === DASH_LEAP_VEL && DASH_LEAP_VEL > LEAP_VEL,
    "대시 중 도약이 더 높다");
  assert.ok(canRunOnWater(true, DASH_SPEED));
  assert.ok(!canRunOnWater(false, DASH_SPEED), "대시 없이 물 위를 달릴 수 없다");
});

test("A* 길찾기: 급경사는 오르지 못하고 산길로, 거친 비탈은 피한다", () => {
  // 북쪽 테라스(h6) + 급비탈(x<0, 6m/5m=1.2) + 산길(x 2..6, 3m/9m) + 거친 비탈
  const platforms = [{ minX: -10, maxX: 10, minZ: -10, maxZ: -5, top: 6.14 }];
  const colliders = [{ minX: -10, maxX: 10, minZ: -10, maxZ: -5, top: 6.14 }];
  const ramps = [
    { minX: -10, maxX: 0, minZ: -5, maxZ: 0, axis: "z" as const, h0: 6.14, h1: 0, kind: "rough" },
    { minX: 2, maxX: 6, minZ: -5, maxZ: 4, axis: "z" as const, h0: 6.14, h1: 3.14, kind: "path" },
    { minX: 2, maxX: 6, minZ: 4, maxZ: 13, axis: "z" as const, h0: 3.14, h1: 0, kind: "path" },
  ];
  const grid = buildNavGrid(colliders, platforms, ramps, { minX: -10, maxX: 10, minZ: -10, maxZ: 14 });
  const path = findPath(grid, { x: -5, z: 8 }, { x: -5, z: -8 });
  assert.ok(path, "산길로 테라스에 오를 수 있어야 한다");
  assert.ok(path!.some((wp) => wp.x >= 2 && wp.x <= 6), `산길 통과: ${JSON.stringify(path)}`);
});

import { rollRoadEventKind, rollFortuneKind, roadEventWeights, fortuneShare,
  createRoadEvent, advanceRoadEvent, engageBanditAmbush, beginBanditFlight,
  resolveRoadEvent, isRoadEventDone, memberWorldPosition,
  ROAD_EVENT_KINDS } from "../src/core/road-events.ts";
import type { TravelTerrain } from "../src/core/types.ts";

// 결정적 난수 (mulberry32) — 가중치 표본 테스트용
function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("야외 이벤트: 표행은 시야 밖에서도 같은 속도로 목적지까지 진행해 도착한다", () => {
  const mk = () => createRoadEvent("caravan", {
    id: "cv1", worldX: 0, worldZ: 0, createdGameMin: 540,
    originHubId: "origin_hub", destHubId: "dest_hub", destX: 320, destZ: 0,
  });
  const seen = mk(), unseen = mk();
  assert.equal(seen.state, "traveling");
  assert.ok(seen.members.some((m) => m.role === "escort_leader"));
  assert.ok(seen.members.some((m) => m.role === "cart"));
  // 시야 안(플레이어 근접)과 시야 밖(null) 모두 같은 속도로 전진한다
  for (let i = 0; i < 10; i++) {
    advanceRoadEvent(seen, 5, { x: seen.worldX, z: seen.worldZ });
    advanceRoadEvent(unseen, 5, null);
  }
  assert.equal(unseen.worldX, seen.worldX);
  assert.ok(Math.abs(unseen.worldX - 3.2 * 50) < 1e-9, `50초 진행 x=${unseen.worldX}`);
  assert.equal(unseen.state, "traveling");
  // 시야 밖에서 큰 dt로 따라잡아도 목적지를 overshoot하지 않고 도착한다
  const r = advanceRoadEvent(unseen, 10000, null);
  assert.ok(r.arrived && r.done);
  assert.equal(unseen.state, "arrived");
  assert.equal(unseen.worldX, 320);
  assert.equal(unseen.worldZ, 0);
  assert.ok(isRoadEventDone(unseen));
  // 도착 후에는 더 움직이지 않는다
  assert.equal(advanceRoadEvent(unseen, 60, null).movedMeters, 0);
  assert.equal(unseen.worldX, 320);
  // 행상인도 같은 규칙으로 이동·도착한다
  const merchant = createRoadEvent("merchant", {
    worldX: 0, worldZ: 0, createdGameMin: 0, destHubId: "dest_hub", destX: 0, destZ: -200,
  });
  advanceRoadEvent(merchant, 25, null);
  assert.ok(Math.abs(merchant.worldZ - -100) < 1e-9, `행상인 z=${merchant.worldZ}`);
  assert.ok(advanceRoadEvent(merchant, 25, null).arrived);
});

test("야외 이벤트: 녹림은 통행료 요구 → 거부/전투 → 산채로 도망, 쫓아가면 산채가 드러난다", () => {
  const bandits = createRoadEvent("bandit_ambush", {
    id: "bd1", worldX: 0, worldZ: 0, createdGameMin: 540, terrain: "mountain",
    hideoutX: 180, hideoutZ: 0,
  });
  assert.equal(bandits.state, "demanding_toll");
  assert.ok(bandits.tollGold > 0);
  assert.ok(bandits.members.some((m) => m.role === "bandit_leader"));
  // 통행료 요구 중에는 제자리에서 버틴다
  assert.equal(advanceRoadEvent(bandits, 30, { x: 5, z: 0 }).movedMeters, 0);
  assert.equal(bandits.worldX, 0);
  // 거부 → 전투 → 밀려서 도망
  assert.ok(engageBanditAmbush(bandits));
  assert.equal(bandits.state, "fighting");
  assert.ok(beginBanditFlight(bandits));
  assert.equal(bandits.state, "fleeing");
  // 도망 중에는 산채 쪽으로 실제로 이동한다 (플레이어가 뒤에서 쫓는 중)
  const r1 = advanceRoadEvent(bandits, 10, { x: 0, z: 0 });
  assert.ok(Math.abs(r1.movedMeters - 60) < 1e-9, `도망 거리 ${r1.movedMeters}`);
  assert.equal(bandits.worldX, 60);
  assert.ok(!bandits.revealed, "아직 산채 도달 전이라 드러나지 않는다");
  // 쫓아온 플레이어가 근처에 있는 채로 산채에 닿으면 그 자리에서 드러난다
  const r2 = advanceRoadEvent(bandits, 20, { x: 150, z: 0 }, { gameMin: 600 });
  assert.ok(r2.reachedHideout && r2.revealedNow);
  assert.equal(bandits.state, "at_hideout");
  assert.equal(bandits.worldX, 180);
  assert.ok(bandits.revealed);
  assert.equal(bandits.revealedGameMin, 600);
  // 드러난 산채는 만료 시각이 지나도 사라지지 않는다
  const r3 = advanceRoadEvent(bandits, 0, null, { gameMin: bandits.expiresGameMin + 99999 });
  assert.ok(!r3.expired && bandits.state === "at_hideout");

  // 따돌려진 경우: 시야 밖에서 산채에 닿아도 드러나지 않다가, 나중에 근접하면 드러난다
  const lost = createRoadEvent("bandit_ambush", {
    worldX: 0, worldZ: 0, createdGameMin: 0, hideoutX: 0, hideoutZ: -180,
  });
  assert.ok(beginBanditFlight(lost)); // demanding_toll에서 바로 도망도 가능
  const rl = advanceRoadEvent(lost, 100, null);
  assert.ok(rl.reachedHideout && !rl.revealedNow && !lost.revealed);
  assert.equal(lost.state, "at_hideout");
  const rf = advanceRoadEvent(lost, 0, { x: 10, z: -170 });
  assert.ok(rf.revealedNow && lost.revealed, "산채 근처에 가면 드러난다");

  // 산채 좌표를 안 주면 습격 지점에서 140~260m 떨어진 곳에 확정된다
  const auto = createRoadEvent("bandit_ambush", {
    worldX: 100, worldZ: 100, createdGameMin: 0, rand: seededRand(7),
  });
  const hd = Math.hypot(auto.hideoutX! - 100, auto.hideoutZ! - 100);
  assert.ok(hd >= 140 && hd <= 260, `산채 거리 ${hd}`);
  // 통행료를 내면 해결되고 더 이상 전진하지 않는다
  assert.ok(resolveRoadEvent(auto, "paid_toll"));
  assert.ok(auto.resolved && auto.outcome === "paid_toll" && isRoadEventDone(auto));
  assert.equal(advanceRoadEvent(auto, 60, null).movedMeters, 0);
});

test("야외 이벤트: 기연은 어느 지형에서도 레어하고, 산길에선 녹림이 는다", () => {
  const terrains: TravelTerrain[] = ["plain", "mountain", "water", "jungle", "snow", "desert"];
  for (const t of terrains) {
    const w = roadEventWeights(t);
    assert.ok(fortuneShare(t) < 0.05, `${t} 기연 비율 ${fortuneShare(t)}`);
    assert.ok(ROAD_EVENT_KINDS.every((k) => k === "fortune" || w[k] > w.fortune),
      `${t}에서 기연이 가장 드물어야 한다`);
  }
  assert.ok(roadEventWeights("mountain").bandit_ambush >
    roadEventWeights("plain").bandit_ambush, "산길 녹림 가중치");
  assert.ok(roadEventWeights("mountain").fortune >
    roadEventWeights("plain").fortune, "산길 기연(동굴) 가중치");
  // 구간 경계: rand 0은 표행, 1에 가까우면 기연
  assert.equal(rollRoadEventKind(() => 0, "plain"), "caravan");
  assert.equal(rollRoadEventKind(() => 0.9999, "mountain"), "fortune");
  // 표본: 기연은 나오긴 하되 5% 미만, 표행이 훨씬 흔하다
  const rand = seededRand(42);
  const counts: Record<string, number> = {};
  for (let i = 0; i < 20000; i++) {
    const k = rollRoadEventKind(rand, "plain");
    counts[k] = (counts[k] ?? 0) + 1;
  }
  assert.ok(counts.fortune > 0 && counts.fortune < 1000, `기연 표본 ${counts.fortune}`);
  assert.ok(counts.caravan > counts.fortune * 5, "표행이 기연보다 훨씬 흔하다");
  assert.ok(ROAD_EVENT_KINDS.every((k) => counts[k] > 0), "모든 종류가 나온다");
  // 기연 세부 종류: 동굴 비급 > 고수 조우 > 영약 순으로 흔하다
  assert.equal(rollFortuneKind(() => 0), "cave_manual");
  assert.equal(rollFortuneKind(() => 0.6), "master");
  assert.equal(rollFortuneKind(() => 0.95), "elixir");
  const fortune = createRoadEvent("fortune", {
    worldX: 50, worldZ: -50, createdGameMin: 0, terrain: "mountain", rand: () => 0,
  });
  assert.equal(fortune.fortuneKind, "cave_manual");
  assert.equal(fortune.state, "waiting");
  // 가까이 가면 기연 장소가 드러난다
  assert.ok(!advanceRoadEvent(fortune, 0, { x: 500, z: 500 }).revealedNow);
  assert.ok(advanceRoadEvent(fortune, 0, { x: 60, z: -50 }).revealedNow);
  assert.ok(fortune.revealed);
});

test("야외 이벤트: 정지 사건은 시야 밖에서만 만료되고, 시야 안에서는 지속한다", () => {
  const injured = createRoadEvent("injured", {
    worldX: 10, worldZ: 10, createdGameMin: 0,
  });
  assert.equal(injured.state, "waiting");
  assert.equal(injured.speed, 0);
  // 만료 시각이 지나도 플레이어가 보고 있으면 사라지지 않는다
  const seen = advanceRoadEvent(injured, 10, { x: 15, z: 10 },
    { gameMin: injured.expiresGameMin + 1 });
  assert.ok(!seen.expired && injured.state === "waiting");
  // 시야 밖(추상 진행)이면 만료된다
  const gone = advanceRoadEvent(injured, 10, null,
    { gameMin: injured.expiresGameMin + 1 });
  assert.ok(gone.expired && gone.done && injured.state === "expired");
  // 이동 중 표행은 만료 시각을 넘겨 전진시켜도 증발하지 않고 도착한다
  const caravan = createRoadEvent("caravan", {
    worldX: 0, worldZ: 0, createdGameMin: 0, destX: 100, destZ: 0,
  });
  const r = advanceRoadEvent(caravan, 1000, null,
    { gameMin: caravan.expiresGameMin + 99999 });
  assert.ok(r.arrived && !r.expired && caravan.state === "arrived");
});

test("야외 이벤트: 상태는 JSON 왕복으로 그대로 복원된다 (직렬화 가능)", () => {
  const events = [
    createRoadEvent("caravan", {
      id: "s1", worldX: 12.5, worldZ: -40, createdGameMin: 540, terrain: "water",
      originHubId: "origin_hub", destHubId: "dest_hub", destX: 400, destZ: -300,
    }),
    createRoadEvent("bandit_ambush", {
      id: "s2", worldX: 0, worldZ: 0, createdGameMin: 540, terrain: "mountain",
      rand: seededRand(3),
    }),
    createRoadEvent("merchant", {
      id: "s3", worldX: 0, worldZ: 0, createdGameMin: 540, destX: -100, destZ: 100,
    }),
    createRoadEvent("injured", { id: "s4", worldX: 5, worldZ: 5, createdGameMin: 540 }),
    createRoadEvent("fortune", {
      id: "s5", worldX: 5, worldZ: 5, createdGameMin: 540, fortuneKind: "elixir",
    }),
  ];
  // 전진·전이시켜 다양한 상태로 만든 뒤에도 왕복이 깨지지 않는다
  advanceRoadEvent(events[0], 30, null);
  beginBanditFlight(events[1]);
  advanceRoadEvent(events[1], 100, { x: events[1].hideoutX!, z: events[1].hideoutZ! },
    { gameMin: 700 });
  resolveRoadEvent(events[3], "helped");
  for (const ev of events) {
    const restored = JSON.parse(JSON.stringify(ev));
    assert.deepEqual(restored, ev, `${ev.kind} JSON 왕복`);
  }
  // 구성원 월드 좌표: 진행 방향(동쪽 +x) 기준 전방/측면 오프셋이 회전한다
  const caravan = events[0];
  caravan.headingX = 1; caravan.headingZ = 0;
  const leader = caravan.members.find((m) => m.role === "escort_leader")!;
  const pos = memberWorldPosition(caravan, leader);
  assert.ok(Math.abs(pos.x - (caravan.worldX + 4.5)) < 1e-9);
  assert.ok(Math.abs(pos.z - caravan.worldZ) < 1e-9);
});

// ---------- NPC 행동 구조 (behavior.ts) ----------
const PLAYER_POWER = playerPowerOf({ maxHp: 100, hp: 100, attackDamage: 30 });
const pers = (over: Partial<Personality>): Personality => ({
  bravery: 0.5, timidity: 0.5, loyalty: 0.5, greed: 0.5,
  honor: 0.5, vengefulness: 0.5, caution: 0.5, ...over,
});

test("행동: 전력 열세+겁 많음→도망, 의리·협기 높음→끝까지 싸움/도움 요청", () => {
  const situation = {
    context: "combat" as const, selfPower: 4, threatPower: PLAYER_POWER,
    hpRatio: 0.25, allyDownCount: 2, allyTotalCount: 3, escapeChance: 0.9, distance: 2,
  };
  const timid = decideBehavior(situation,
    pers({ bravery: 0.1, timidity: 0.95, loyalty: 0.1, honor: 0.1 }));
  assert.equal(timid.action, "flee", JSON.stringify(timid.scores.slice(0, 3)));
  const loyal = decideBehavior(
    { ...situation, duty: 0.8, homeGround: true },
    pers({ bravery: 0.9, timidity: 0.1, loyalty: 0.95, honor: 0.9, vengefulness: 0.6 }));
  assert.ok(["attack", "call_help"].includes(loyal.action),
    `의리 높은 NPC는 도망가지 않는다: ${loyal.action}`);
  // 도망칠 곳이 없으면 겁 많은 NPC는 항복한다
  const cornered = decideBehavior(
    { ...situation, hpRatio: 0.15, escapeChance: 0.05, playerStanding: 60 },
    pers({ bravery: 0.1, timidity: 0.95, loyalty: 0.1, honor: 0.1, caution: 0.8 }));
  assert.equal(cornered.action, "surrender", JSON.stringify(cornered.scores.slice(0, 3)));
});

test("행동: 탐욕→협상, 제안 없으면 요구. 협상 재료 없으면 협상 후보 자체가 없다", () => {
  const greedy = pers({ greed: 0.95, honor: 0.1, bravery: 0.4 });
  const offered = decideBehavior({
    context: "toll_demand", selfPower: 18, threatPower: PLAYER_POWER,
    negotiationValue: 0.9, playerCredit: 80, distance: 5,
  }, greedy);
  assert.equal(offered.action, "negotiate");
  const noOffer = decideBehavior({
    context: "toll_demand", selfPower: 27, threatPower: PLAYER_POWER,
    negotiationValue: 0.1, playerCredit: 10, distance: 5,
  }, greedy);
  assert.equal(noOffer.action, "demand");
  const noMaterial = decideBehavior({
    context: "combat", selfPower: 18, threatPower: PLAYER_POWER, distance: 3,
  }, greedy);
  assert.ok(!noMaterial.scores.some((s) => s.action === "negotiate"),
    "협상 재료가 없으면 게이트에서 탈락");
});

test("행동: 녹림 무리는 한 명 쓰러졌다고 무조건 도망가지 않는다 (상대 전력으로 갈린다)", () => {
  const bandits = [0, 1, 2].map((i) => ({
    personality: personalityFor(`road_1_${i}`, "bandit"),
    power: powerOf({ maxHp: 60, damage: 6, martial: true }),
  }));
  const full = decideGroupBehavior(bandits, {
    context: "combat", threatPower: PLAYER_POWER, escapeChance: 0.95, distance: 3,
  });
  assert.equal(full.action, "attack", "3명이면 맞선다");
  const oneDown = bandits.map((m, i) => i === 0 ? { ...m, down: true } : m);
  const fleeing = decideGroupBehavior(oneDown, {
    context: "combat", threatPower: PLAYER_POWER, escapeChance: 0.95, distance: 3,
  });
  assert.equal(fleeing.action, "flee", "강한 상대에게 한 명 쓰러지면 산채로 도망");
  const weakPlayer = playerPowerOf({ maxHp: 100, hp: 25, attackDamage: 15 });
  const staying = decideGroupBehavior(oneDown, {
    context: "combat", threatPower: weakPlayer, escapeChance: 0.95, distance: 3,
  });
  assert.equal(staying.action, "attack", "상대가 약하면 한 명 쓰러져도 계속 싸운다");
});

test("행동: 순찰은 경미한 범죄에 경고, 살인에는 공격. 원수는 즉시 공격, 위장하면 경고/감시", () => {
  const patrol = personalityFor("patrol1", "patrol");
  const base = {
    context: "witnessed_crime" as const, selfPower: 10, allyPower: 10, allyCount: 1,
    threatPower: PLAYER_POWER, duty: 0.9, homeGround: true, witnessed: true, distance: 8,
  };
  assert.equal(decideBehavior({ ...base, crimeSeverity: 0.2 }, patrol).action, "warn");
  assert.equal(decideBehavior({ ...base, crimeSeverity: 1 }, patrol).action, "attack");
  const disciple = personalityFor("d1", "martial");
  const intrusion = {
    context: "intrusion" as const, selfPower: 10, allyPower: 30, allyCount: 3,
    threatPower: PLAYER_POWER, homeGround: true, duty: 0.8, distance: 10,
  };
  assert.equal(decideBehavior({ ...intrusion, bloodEnemy: true }, disciple).action, "attack");
  // 위장 중이면 정체를 모르므로 bloodEnemy를 인식에 넣지 않는다 → 경고/감시
  assert.ok(["warn", "watch"].includes(
    decideBehavior({ ...intrusion, disguised: true }, disciple).action));
});

test("행동: 평민은 맞으면 도망, 무림인·표사는 반격. 마두를 본 평민은 피한다", () => {
  const attacked = (role: string, noncombatant = false) => decideBehavior({
    context: "attacked", selfPower: powerOf({ maxHp: 60, damage: 6, martial: !noncombatant }),
    threatPower: PLAYER_POWER, hpRatio: 0.62, distance: 2,
    noncombatant, escapeChance: 0.7,
  }, personalityFor("npc1", role)).action;
  assert.equal(attacked("commoner", true), "flee");
  assert.equal(attacked("martial"), "attack");
  assert.equal(attacked("escort"), "attack");
  const feared = decideBehavior({
    context: "encounter", selfPower: 4, threatPower: PLAYER_POWER,
    noncombatant: true, playerStanding: -70, distance: 6, escapeChance: 0.8,
  }, personalityFor("c1", "commoner"));
  assert.equal(feared.action, "flee");
});

test("행동: 성격은 결정적이고 역할 원형에 개인차가 있다. 관성은 행동 뒤집힘을 막는다", () => {
  const a = personalityFor("npc_42", "bandit");
  const b = personalityFor("npc_42", "bandit");
  assert.deepEqual(a, b);
  const c = personalityFor("npc_43", "bandit");
  assert.notDeepEqual(a, c);
  for (const v of Object.values(a)) assert.ok(v >= 0 && v <= 1);
  // 같은 상황이라도 현재 행동에 관성 보너스가 붙는다
  const situation = {
    context: "combat" as const, selfPower: 12, threatPower: PLAYER_POWER,
    hpRatio: 0.6, escapeChance: 0.8, distance: 3,
  };
  const plain = decideBehavior(situation, pers({}));
  const sticky = decideBehavior(situation, pers({}),
    { currentAction: plain.scores[1].action, inertia: 5 });
  assert.equal(sticky.action, plain.scores[1].action);
});

test("행동: 규칙 표 검증과 확장 (새 행동은 규칙 한 줄로 추가된다)", () => {
  assert.deepEqual(validateBehaviorRules(), []);
  assert.ok(validateBehaviorRules([
    { action: "attack", contexts: "*", base: 0, weights: { nope: 1 } as never },
  ]).length > 0, "모르는 특징 참조를 잡는다");
  // 확장 예: 은혜가 크면 돕는 행동을 규칙으로 추가
  const extended = [...BEHAVIOR_RULES, {
    action: "ignore" as const, contexts: ["encounter" as const], base: -5,
  }];
  assert.ok(validateBehaviorRules(extended).some((e) => e.includes("중복")),
    "중복 행동 규칙을 잡는다");
  const custom = decideBehavior({
    context: "encounter", selfPower: 8, threatPower: PLAYER_POWER, distance: 5,
  }, pers({}), {
    rules: [{ action: "watch", contexts: "*", base: 10 }],
  });
  assert.equal(custom.action, "watch", "호출자가 규칙 표를 바꿔 끼울 수 있다");
  // 결정에는 이유가 붙는다 (디버그/대사용)
  const d = decideBehavior({
    context: "combat", selfPower: 4, threatPower: PLAYER_POWER, hpRatio: 0.3,
    escapeChance: 0.9, distance: 2,
  }, pers({ timidity: 0.9, bravery: 0.1 }));
  assert.ok(d.scores[0].reasons.length > 0);
});


test("세이브: 검증이 정상 세이브를 통과시키고 깨진 세이브를 거부한다", () => {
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
  assert.deepEqual(validateGameSave(good), { ok: true, errors: [] });
  assert.deepEqual(saveSummary(good as never),
    { faction: "nangin", day: 2, locationId: "hangzhou" });
  // 모르는 버전/소속/좌표 깨짐은 명시적으로 거부 (조용히 시작하지 않는다)
  assert.equal(validateGameSave({ ...good, schemaVersion: 99 }).ok, false);
  assert.equal(validateGameSave({ ...good, faction: "unknown" }).ok, false);
  assert.equal(validateGameSave({ ...good,
    player: { ...good.player, pos: { x: Number.NaN, y: 0, z: 0 } } }).ok, false);
  assert.equal(validateGameSave(null).ok, false);
  assert.equal(validateGameSave({ ...good, ledger: {} }).ok, false);
  // 야외 세이브도 좌표가 숫자면 통과
  assert.equal(validateGameSave({ ...good, wilderness: {
    originId: "hangzhou", worldX: 10, worldZ: 20, worldX0: 0, worldZ0: 0,
    travelMeters: 100, eventAtMeters: 300 } }).ok, true);
});

test("세이브 파일: 내보내기/가져오기 왕복과 파일명", () => {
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
  const text = JSON.stringify(good, null, 2);
  const parsed = parseSaveFile(text);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data, good);
  assert.equal(parseSaveFile("not json").ok, false);
  assert.equal(parseSaveFile(JSON.stringify({ schemaVersion: 99 })).ok, false);
  assert.equal(saveFileName(good as never, new Date(2026, 11, 27, 13, 21)),
    "ganghohaeng-낭인-2일차-20261227-1321.json");
});

test("세이브 복구: 깨진 필드만 고쳐 살리고 미래 버전은 거부한다", () => {
  const broken = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: null, faction: "???",
    locationId: null, gameMin: 2000, timeScale: 6, debt: 0,
    player: { pos: { x: null, y: 0, z: 2 }, yaw: 0, hp: "많음", maxHp: 100,
      energy: 90, gold: null, standing: 42, credit: 33, heat: 0,
      disguised: "아니오", armed: "예", accusationCount: 0, injuryT: 0,
      satietyUntil: 0, drunkUntil: 0 },
    wilderness: { worldX: "x" }, horse: null,
    ledger: {}, traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: ["hangzhou"], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {},
    factionGrudges: {}, inventory: { wine_bottle: -1 },
    affiliation: { originId: 42, sectId: null, contribution: -5, former: "x" },
    weather: { kind: 7 }, playerSect: { name: 3, faction: "중립", residence: null },
  };
  assert.equal(validateGameSave(broken).ok, false);
  const repaired = repairGameSave(broken);
  assert.ok(repaired && repaired.repairs.length >= 8);
  assert.equal(validateGameSave(repaired.data).ok, true);
  assert.equal(repaired.data.gameMin, 2000, "멀쩡한 필드는 유지");
  assert.equal(repaired.data.player.standing, 42);
  assert.equal(repaired.data.wilderness, null, "깨진 야외 좌표는 거점으로");
  // 가져오기 파일도 복구해 받는다
  assert.equal(parseSaveFile(JSON.stringify(broken)).ok, true);
  // 미래 버전·객체 아님은 복구 불가
  assert.equal(repairGameSave({ schemaVersion: 99 }), null);
  assert.equal(repairGameSave(null), null);
  assert.equal(repairGameSave("x"), null);
});

test("경제: 아이템 데이터 검증과 분류·상점 취급 (data/items.json)", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateItems, shopStock, SHOP_KINDS } = await import("../src/core/economy.ts");
  const data = JSON.parse(readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));
  assert.deepEqual(validateItems(data), []);
  assert.ok(data.items.length >= 8, `아이템 ${data.items.length}종`);
  for (const cat of ["food", "medicine", "weapon", "misc"])
    assert.ok(data.items.some((it: { category: string }) => it.category === cat), cat);
  // 약방/잡화점/대장간/객잔/전당포/암시장 모두 진열이 있다
  for (const shop of SHOP_KINDS)
    assert.ok(shopStock(data.items, shop).length > 0, `${shop} 진열 없음`);
  // 깨진 데이터는 거부
  assert.ok(validateItems({ schemaVersion: 2, items: [] }).length > 0);
  assert.ok(validateItems({ schemaVersion: 1, items: data.items.slice(0, 3) }).length > 0);
});

test("경제: 상점 NPC 매칭과 지역·상점별 가격, 판매가 < 매입가", async () => {
  const { readFileSync } = await import("node:fs");
  const { shopKindForNpc, buyPrice, sellPrice, SHOP_KINDS } =
    await import("../src/core/economy.ts");
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  assert.equal(shopKindForNpc({ job: "pharmacist", name: "인화약방 주인" }), "pharmacy");
  assert.equal(shopKindForNpc({ job: "smith", name: "대장장이" }), "smithy");
  assert.equal(shopKindForNpc({ job: "merchant", name: "청운잡화상 주인" }), "general");
  assert.equal(shopKindForNpc({ job: "merchant", name: "행상인" }), "general");
  assert.equal(shopKindForNpc({ job: "merchant", name: "풍월전당포 주인" }), "pawn");
  assert.equal(shopKindForNpc({ job: "merchant", name: "암시장 상인" }), "blackmarket");
  assert.equal(shopKindForNpc({ job: "innkeeper", name: "서호객잔 주인" }), "inn");
  assert.equal(shopKindForNpc({ job: "informant", name: "정보상", zoneKind: "alley" }), "blackmarket");
  assert.equal(shopKindForNpc({ job: "informant", name: "정보상" }), null);
  assert.equal(shopKindForNpc({ job: "merchant", name: "빚쟁이 상인" }), null);
  assert.equal(shopKindForNpc({ job: "resident", name: "주민" }), null);
  const powder = items.find((it: { id: string }) => it.id === "wound_powder");
  // 전문 상점(약방)이 잡화점보다 싸고, 도시가 마을보다 비싸다
  assert.ok(buyPrice(powder, { shop: "pharmacy", hubKind: "city" }) <
    buyPrice(powder, { shop: "general", hubKind: "city" }));
  assert.ok(buyPrice(powder, { shop: "pharmacy", hubKind: "village" }) <
    buyPrice(powder, { shop: "pharmacy", hubKind: "city" }));
  assert.ok(buyPrice(powder, { shop: "pharmacy", hubKind: "seoe" }) >
    buyPrice(powder, { shop: "pharmacy", hubKind: "city" }));
  // 어느 아이템·상점·지역에서도 판매가 < 매입가 (차익 거래 불가)
  for (const item of items)
    for (const shop of SHOP_KINDS)
      for (const hubKind of ["village", "city", "sect", "sapa", "magyo", "seoe"])
        assert.ok(sellPrice(item, { shop, hubKind }) < buyPrice(item, { shop, hubKind }),
          `${item.id}@${shop}/${hubKind}`);
  // 전당포가 가장 후하게 사 준다
  const jade = items.find((it: { id: string }) => it.id === "jade_token");
  assert.ok(sellPrice(jade, { shop: "pawn" }) > sellPrice(jade, { shop: "general" }));
});

test("경제: 구매·판매 거래와 실패 시 상태 불변", async () => {
  const { readFileSync } = await import("node:fs");
  const { buyItem, sellItem, itemCount } = await import("../src/core/economy.ts");
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  const powder = items.find((it: { id: string }) => it.id === "wound_powder");
  const ctx = { shop: "pharmacy" as const, hubKind: "city" };
  const bought = buyItem({}, 100, powder, ctx);
  assert.equal(bought.ok, true);
  assert.equal(itemCount(bought.inventory, "wound_powder"), 1);
  assert.equal(bought.gold, 100 - bought.price);
  const sold = sellItem(bought.inventory, bought.gold, powder, ctx);
  assert.equal(sold.ok, true);
  assert.equal(itemCount(sold.inventory, "wound_powder"), 0);
  assert.ok(sold.gold < 100, "사고팔면 손해다 (판매가<매입가)");
  // 금화 부족/없는 물건/안 파는 상점은 실패하고 상태가 그대로다
  const poor = buyItem({}, 1, powder, ctx);
  assert.equal(poor.ok, false); assert.equal(poor.gold, 1);
  assert.deepEqual(poor.inventory, {});
  assert.equal(sellItem({}, 50, powder, ctx).ok, false);
  assert.equal(buyItem({}, 999, powder, { shop: "book", hubKind: "city" }).ok, false);
  // 약방은 서책을 사지 않고, 전당포는 뭐든 산다
  const book = items.find((it: { id: string }) => it.id === "book");
  assert.equal(sellItem({ book: 1 }, 0, book, ctx).ok, false);
  assert.equal(sellItem({ book: 1 }, 0, book, { shop: "pawn", hubKind: "city" }).ok, true);
});

test("경제: 소모품 효과가 체력·에너지·버프와 연결되고 낭비를 막는다", async () => {
  const { readFileSync } = await import("node:fs");
  const { applyItemEffect } = await import("../src/core/economy.ts");
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  const byId = (id: string) => items.find((it: { id: string }) => it.id === id);
  const base = { hp: 40, maxHp: 100, energy: 20, injuryT: 15,
    satietyUntil: 0, drunkUntil: 0, weaponBuffUntil: 0, gameMin: 1000 };
  const healed = applyItemEffect(byId("wound_powder"), base);
  assert.equal(healed.beneficial, true);
  assert.equal(healed.vitals.hp, 90);
  assert.equal(healed.vitals.injuryT, 0);
  const fed = applyItemEffect(byId("jerky"), { ...base, hp: 110 });
  assert.equal(fed.vitals.satietyUntil, 1000 + 360);
  assert.equal(fed.vitals.hp, 120); // 포만감 최대 체력 +20까지 회복
  const qi = applyItemEffect(byId("qi_pill"), base);
  assert.equal(qi.vitals.energy, 90);
  const stone = applyItemEffect(byId("whetstone"), base);
  assert.equal(stone.vitals.weaponBuffUntil, 1000 + 360);
  // 체력 만땅+내상 없음이면 금창약은 이득이 없다 (게임이 소모하지 않는다)
  const waste = applyItemEffect(byId("wound_powder"),
    { ...base, hp: 100, injuryT: 0 });
  assert.equal(waste.beneficial, false);
});

test("경제: 인벤토리 세이브 호환 (구버전 없음=빈 소지품, 모르는 아이템 제거)", async () => {
  const { sanitizeInventory, STARTING_INVENTORY } = await import("../src/core/economy.ts");
  assert.deepEqual(sanitizeInventory(undefined), {});
  assert.deepEqual(sanitizeInventory(null), {});
  assert.deepEqual(sanitizeInventory({ wound_powder: 2, ghost_item: 5, rope: -1, book: 1.9 },
    ["wound_powder", "rope", "book"]), { wound_powder: 2, book: 1 });
  // 세이브 검증: 인벤토리 없어도 통과(구버전), 있으면 모양 검증
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 1, faction: "nangin",
    locationId: "hangzhou", gameMin: 1, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100, energy: 100,
      gold: 30, standing: 15, credit: 20, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true);
  assert.equal(validateGameSave({ ...good, inventory: { wound_powder: 2 } }).ok, true);
  assert.equal(validateGameSave({ ...good, inventory: { wound_powder: -1 } }).ok, false);
  assert.equal(validateGameSave({ ...good, inventory: [] }).ok, false);
  // 코어 월드 시작 소지품과 구 세이브 역직렬화
  assert.deepEqual(createWorld().player.inventory, STARTING_INVENTORY);
  const old = JSON.parse(serialize(createWorld()));
  delete old.player.inventory;
  assert.deepEqual(deserialize(JSON.stringify(old)).player.inventory, {});
});

test("경제: 의뢰 보상에 아이템이 섞인다 (템플릿 rewardItems)", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateQuestTemplates, instantiateQuest, applyQuestReward } =
    await import("../src/core/quests.ts");
  const pool = JSON.parse(readFileSync(
    new URL("../data/quests.json", import.meta.url), "utf8"));
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  assert.deepEqual(validateQuestTemplates(pool), []);
  const itemIds = new Set(items.map((it: { id: string }) => it.id));
  const withItems = pool.templates.filter(
    (t: { reward: { rewardItems?: unknown[] } }) => t.reward.rewardItems?.length);
  assert.ok(withItems.length >= 8, `아이템 보상 템플릿 ${withItems.length}종`);
  for (const t of withItems)
    for (const ri of t.reward.rewardItems)
      assert.ok(itemIds.has(ri.item), `${t.id} 보상 아이템 ${ri.item} 없음`);
  // 인스턴스 생성: 시점 구간을 돌리면 아이템 보상이 실제로 붙는 경우가 있다
  const t = pool.templates.find((x: { id: string }) => x.id === "pharmacy_herb");
  const ctx = {
    seed: 20261227, gameMin: 540, faction: "nangin", standing: 15, credit: 20,
    hub: { id: "hangzhou", name: "항주", kind: "city", template: "city",
      faction: "neutral", worldX: 0, worldZ: 0,
      npcs: [{ id: "hz_pharmacist", name: "인화약방 주인", job: "pharmacist", role: "commoner" }] },
    locations: [], cooldownUntil: {}, activeTemplateIds: [],
  };
  let seen = 0;
  for (let period = 0; period < 40; period++) {
    const def = instantiateQuest(t, ctx as never, ctx.hub.npcs[0] as never, period);
    if (def.reward.items?.length) {
      seen++;
      assert.equal(def.reward.items[0].item, "wound_powder");
    }
  }
  assert.ok(seen > 0 && seen < 40, `아이템 보상 등장 ${seen}/40 구간 (확률)`);
  // 보상 적용이 인벤토리에 들어간다
  const s = createWorld();
  const before = s.player.inventory.wound_powder || 0;
  applyQuestReward(s, {
    id: "q", title: "t", source: "pharmacy", giver: "hz_pharmacist", desc: "d",
    stages: [], reward: { gold: 10, items: [{ item: "wound_powder", count: 2 }] },
  }, { questId: "q", state: "done", stage: 0, count: 0, opened: false, acceptedGameMin: 0 });
  assert.equal(s.player.inventory.wound_powder, before + 2);
});

test("무공: 데이터 검증과 비급 아이템 연결 (data/martial-arts.json)", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateMartialArts } = await import("../src/core/martial.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8"));
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  assert.deepEqual(validateMartialArts(data), []);
  assert.ok(data.arts.length >= 3, `무공 ${data.arts.length}종`);
  for (const kind of ["sword", "palm", "lightness"])
    assert.ok(data.arts.some((a: { kind: string }) => a.kind === kind), kind);
  // 비급 아이템이 실재하고 서로를 가리키며, 상점에서 살 수 있다
  for (const art of data.arts) {
    const manual = items.find((it: { id: string }) => it.id === art.manualItem);
    assert.ok(manual, `${art.id} 비급 ${art.manualItem} 없음`);
    assert.equal(manual.category, "manual");
    assert.equal(manual.effect.manual, art.id);
    assert.ok(manual.shops.length > 0, `${art.id} 비급 판매처 없음`);
  }
  assert.ok(validateMartialArts({ schemaVersion: 2, arts: [] }).length > 0);
  assert.ok(validateMartialArts({ schemaVersion: 1, arts: data.arts.slice(0, 2) }).length > 0);
  // 의뢰 보상에도 비급이 섞인다
  const pool = JSON.parse(readFileSync(
    new URL("../data/quests.json", import.meta.url), "utf8"));
  const manualRewards = pool.templates.flatMap(
    (t: { reward: { rewardItems?: { item: string }[] } }) =>
      (t.reward.rewardItems || []).map((ri) => ri.item))
    .filter((id: string) => id.startsWith("manual_"));
  assert.ok(manualRewards.length >= 2, `비급 의뢰 보상 ${manualRewards.length}건`);
});

test("무공: 경지 단계와 영구 보너스, 습득·경지 상승·상한", async () => {
  const { readFileSync } = await import("node:fs");
  const { stageOf, stageName, xpToNextStage, martialBonuses, gainMartialXp,
    emptyMartial, MAX_XP } = await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  assert.equal(stageOf(0), 1); assert.equal(stageName(0), "입문");
  assert.equal(stageOf(49), 1); assert.equal(stageOf(50), 2);
  assert.equal(stageName(150), "대성"); assert.equal(stageName(350), "극의");
  assert.equal(xpToNextStage(0), 50); assert.equal(xpToNextStage(350), null);
  // 습득 즉시 입문 보너스가 영구 수치로 붙고, 처음 배운 무공이 수련 대상이 된다
  let st = emptyMartial();
  const learn = gainMartialXp(st, "cheongpung_sword", 0, "manual");
  assert.equal(learn.learnedNew, true);
  assert.equal(learn.state.focus, "cheongpung_sword");
  st = learn.state;
  assert.equal(martialBonuses(st.learned, arts).attack, 5);
  // 숙련이 쌓이면 경지가 오르고 보너스가 단계만큼 커진다
  const up = gainMartialXp(st, "cheongpung_sword", 50, "combat");
  assert.equal(up.stageUp, true); assert.equal(up.stage, 2);
  st = up.state;
  assert.equal(martialBonuses(st.learned, arts).attack, 10);
  // 경공·내공은 에너지 상한/회복/최대 체력을 올린다
  st = gainMartialXp(st, "biyeon_lightness", 150, "dash").state;
  st = gainMartialXp(st, "jaha_qigong", 0, "teacher").state;
  const b = martialBonuses(st.learned, arts);
  assert.equal(b.maxEnergy, 45); // 대성(3단계) × 15
  assert.ok(b.energyRegen > 2);
  assert.equal(b.maxHp, 10);
  // 극의를 넘지 않는다
  const maxed = gainMartialXp(st, "cheongpung_sword", 9999, "combat");
  assert.equal(maxed.state.learned.cheongpung_sword.xp, MAX_XP);
  assert.equal(maxed.stage, 4);
});

test("무공: 진영별 수련 배율·주화입마·수련 방식", async () => {
  const { readFileSync } = await import("node:fs");
  const { trainingMultiplier, deviationRisk, trainsByMethod } =
    await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
  const sword = byId("cheongpung_sword"), palm = byId("nakyeong_palm");
  const light = byId("biyeon_lightness"), qi = byId("jaha_qigong");
  const blood = byId("hyeolma_art");
  // 정파는 운기 안정, 사파는 실전, 마교는 전반적으로 빠르다
  assert.ok(trainingMultiplier("jeongpa", sword, "meditation") >
    trainingMultiplier("sapa", sword, "meditation"));
  assert.ok(trainingMultiplier("sapa", palm, "combat") >
    trainingMultiplier("jeongpa", palm, "combat"));
  assert.ok(trainingMultiplier("magyo", blood, "combat") >
    trainingMultiplier("nangin", blood, "combat"));
  // 내공심법은 운기에서 더 잘 오른다
  assert.ok(trainingMultiplier("nangin", qi, "meditation") >
    trainingMultiplier("nangin", sword, "meditation"));
  // 주화입마: 마공은 위험, 일반 무공은 정파/사파/낭인에게 안전, 비급 읽기는 안전
  assert.ok(deviationRisk("magyo", blood, "combat") > 0);
  assert.ok(deviationRisk("jeongpa", blood, "combat") >
    deviationRisk("magyo", blood, "combat"));
  assert.equal(deviationRisk("jeongpa", sword, "meditation"), 0);
  assert.equal(deviationRisk("sapa", palm, "combat"), 0);
  assert.equal(deviationRisk("jeongpa", blood, "manual"), 0);
  // 수련 방식: 실전은 검법/장법/마공, 경공 대시는 경공만
  assert.equal(trainsByMethod(sword, "combat"), true);
  assert.equal(trainsByMethod(light, "combat"), false);
  assert.equal(trainsByMethod(light, "dash"), true);
  assert.equal(trainsByMethod(qi, "dash"), false);
});

test("무공: 스승 매칭과 전수 비용 (원수 진영 거부)", async () => {
  const { readFileSync } = await import("node:fs");
  const { teacherArtsForNpc, teachCost } = await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  const ids = (list: { id: string }[]) => list.map((a) => a.id);
  // 무림맹 지부장/무관 교관: 정파 무공 + 경공
  const ally = ids(teacherArtsForNpc(
    { job: "ally_master", role: "martial" }, arts, { hubKind: "city" }));
  assert.ok(ally.includes("cheongpung_sword") && ally.includes("jaha_qigong"));
  assert.ok(!ally.includes("hyeolma_art"));
  // 표국주: 검법·경공만
  const chief = ids(teacherArtsForNpc(
    { job: "bureau_chief", role: "martial" }, arts, { hubKind: "city" }));
  assert.ok(chief.includes("cheongpung_sword") && !chief.includes("jaha_qigong"));
  // 문파 본거지 무인 / 마교 본산 무인 / 사파 본거지 (교관급 직함만)
  assert.ok(ids(teacherArtsForNpc({ role: "martial", name: "연무당 사범" }, arts,
    { hubKind: "sect", hubFaction: "jeongpa" })).includes("jaha_qigong"));
  assert.deepEqual(teacherArtsForNpc({ role: "martial", name: "소림 무승" }, arts,
    { hubKind: "sect", hubFaction: "jeongpa" }), [], "평범한 문파원은 스승이 아니다");
  // 마교 문파 무공은 지정 스승만 (혈마공=혈마당주, 감독·일반 교도는 불가)
  assert.ok(ids(teacherArtsForNpc(
    { id: "magyo_rank_bloodhall", name: "혈마당주", role: "martial" }, arts,
    { hubKind: "magyo", hubFaction: "magyo" })).includes("hyeolma_art"));
  assert.ok(!ids(teacherArtsForNpc({ id: "magyo_hq_npc2", role: "martial" }, arts,
    { hubKind: "magyo", hubFaction: "magyo" })).includes("hyeolma_art"));
  assert.ok(ids(teacherArtsForNpc({ role: "sapa", name: "사파 두목" }, arts,
    { hubKind: "sapa", hubFaction: "sapa" })).includes("nakyeong_palm"));
  // 도시 사파 고수, 일반 주민은 스승이 아니다
  assert.ok(ids(teacherArtsForNpc({ job: "sapa", role: "sapa", name: "사파 고수" }, arts,
    { hubKind: "city" })).includes("gwiyeong_step"));
  assert.deepEqual(teacherArtsForNpc({ job: "sapa", role: "sapa", name: "사파 왈패" }, arts,
    { hubKind: "city" }), [], "평범한 사파 왈패는 스승이 아니다");
  assert.deepEqual(teacherArtsForNpc({ job: "resident", role: "commoner" }, arts,
    { hubKind: "city" }), []);
  // 비용: 같은 진영이 싸고, 원수 진영(정파↔마교)은 거부, 지도는 경지 비례
  const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
  assert.ok(teachCost(byId("cheongpung_sword"), "jeongpa", false)! <
    teachCost(byId("cheongpung_sword"), "sapa", false)!);
  assert.equal(teachCost(byId("hyeolma_art"), "jeongpa", false), null);
  assert.equal(teachCost(byId("cheongpung_sword"), "magyo", false), null);
  assert.ok(teachCost(byId("hyeolma_art"), "magyo", false)! > 0);
  assert.ok(teachCost(byId("cheongpung_sword"), "jeongpa", true, 3)! >
    teachCost(byId("cheongpung_sword"), "jeongpa", true, 1)!);
});

test("무공: 세이브 호환 (구버전 없음=빈 상태, 모르는 무공 제거)", async () => {
  const { sanitizeMartial, emptyMartial } = await import("../src/core/martial.ts");
  assert.deepEqual(sanitizeMartial(undefined), emptyMartial());
  const cleaned = sanitizeMartial({
    learned: { cheongpung_sword: { xp: 9999, source: "manual" },
      ghost_art: { xp: 10 }, biyeon_lightness: { xp: -5 } },
    focus: "ghost_art", teacherCd: { hz_ally_master: 2000, bad: "x" },
  }, ["cheongpung_sword", "biyeon_lightness"]);
  assert.equal(cleaned.learned.cheongpung_sword.xp, 350); // 극의 상한으로 자름
  assert.equal(cleaned.learned.ghost_art, undefined);
  assert.equal(cleaned.learned.biyeon_lightness.xp, 0);
  assert.equal(cleaned.focus, "cheongpung_sword"); // 모르는 focus는 첫 무공으로
  assert.deepEqual(cleaned.teacherCd, { hz_ally_master: 2000 });
  // 세이브 검증: martial 없어도 통과(구버전), 있으면 모양 검증
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 1, faction: "nangin",
    locationId: "hangzhou", gameMin: 1, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100, energy: 100,
      gold: 30, standing: 15, credit: 20, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true);
  assert.equal(validateGameSave({ ...good, martial: {
    learned: { cheongpung_sword: { xp: 60 } }, focus: "cheongpung_sword" } }).ok, true);
  assert.equal(validateGameSave({ ...good, martial: {
    learned: { cheongpung_sword: { xp: -1 } } } }).ok, false);
  assert.equal(validateGameSave({ ...good, martial: [] }).ok, false);
  assert.equal(validateGameSave({ ...good,
    player: { ...good.player, weaponBuffUntil: 5000 } }).ok, true);
  // 코어 월드 시작 상태와 구 세이브 역직렬화
  assert.deepEqual(createWorld().player.martial, emptyMartial());
  const old = JSON.parse(serialize(createWorld()));
  delete old.player.martial;
  assert.deepEqual(deserialize(JSON.stringify(old)).player.martial, emptyMartial());
});

test("무공: 기본 무학·문파 대표 무공과 밸런스 트레이드오프", async () => {
  const { readFileSync } = await import("node:fs");
  const { teacherArtsForNpc, teachCost, combatSpeedFactor, dashCostFactor,
    emptyMartial, gainMartialXp } = await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
  // 기본 무학 3종은 누구나, 문파 대표 무공 4종은 거점이 지정돼 있다
  const basic = arts.filter((a: { tier: string }) => a.tier === "basic");
  assert.ok(basic.length >= 3 && basic.every(
    (a: { faction: string }) => a.faction === "neutral"));
  for (const sect of ["huashan", "shaolin", "wudang", "gaebang"])
    assert.ok(arts.some((a: { tier: string; sect?: string }) =>
      a.tier === "sect" && a.sect === sect), `${sect} 대표 무공`);
  // 밸런스: 강한 무공일수록 습득이 어렵거나 위험하고, 기본 무학은 약하고 쉽다
  for (const art of arts) {
    assert.ok(art.balance.speed >= 0.8 && art.balance.speed <= 1.25, art.id);
    assert.ok(art.balance.learnDifficulty >= 1 && art.balance.learnDifficulty <= 5);
    if ((art.bonusPerStage.attack || 0) >= 6)
      assert.ok(art.balance.learnDifficulty >= 4 || art.faction === "magyo",
        `${art.id} 고위력인데 습득이 쉽다`);
    if (art.tier === "basic") {
      assert.equal(art.balance.learnDifficulty, 1, art.id);
      assert.ok((art.bonusPerStage.attack || 0) <= 3, art.id);
    }
    if (art.tier === "sect") {
      // 단계가 높을수록 습득이 어렵다 (입문 2~3, 중급 4~5, 상승 5)
      const minDiff = { intro: 2, mid: 4, advanced: 5 }[art.sectStage as string];
      assert.ok(art.balance.learnDifficulty >= (minDiff as number), art.id);
    }
  }
  // 위력/속도 트레이드오프: 매화검법은 빠르고, 나한권은 느린 대신 체력이 붙는다
  assert.ok(byId("huashan_plum_sword").balance.speed >
    byId("shaolin_arhat_fist").balance.speed);
  assert.ok(byId("shaolin_arhat_fist").bonusPerStage.maxHp >
    (byId("huashan_plum_sword").bonusPerStage.maxHp || 0));
  // 전수 제한: 매화검법은 화산 본거지에서만, 무림맹 지부장은 못 가르친다.
  // 기본 무학은 어느 스승에게나 배울 수 있다.
  // 지정 스승(24번): 매화검법은 수제자만, 다른 문파원은 못 가르친다
  const huashan = teacherArtsForNpc({ id: "huashan_chief_disciple", role: "martial" }, arts,
    { hubId: "huashan", sectId: "huashan", hubKind: "sect", hubFaction: "jeongpa" })
    .map((a: { id: string }) => a.id);
  assert.ok(huashan.includes("huashan_plum_sword"));
  const otherDisciple = teacherArtsForNpc({ id: "huashan_disciple2", role: "martial" }, arts,
    { hubId: "huashan", sectId: "huashan", hubKind: "sect", hubFaction: "jeongpa" })
    .map((a: { id: string }) => a.id);
  assert.ok(!otherDisciple.some((id: string) => id.startsWith("huashan_")),
    "지정 스승 아닌 문파원은 문파 무공 전수 불가");
  // 특수 무공: 소림 상승은 장로가 아닌 장서각지기가 전수한다
  const librarian = teacherArtsForNpc({ id: "shaolin_librarian", role: "commoner" }, arts,
    { hubId: "shaolin", sectId: "shaolin", hubKind: "sect", hubFaction: "jeongpa" })
    .map((a: { id: string }) => a.id);
  assert.ok(librarian.includes("shaolin_vajra_palm"), "장서각지기 특수 전수");
  const shaolinElder = teacherArtsForNpc({ id: "shaolin_elder", role: "martial" }, arts,
    { hubId: "shaolin", sectId: "shaolin", hubKind: "sect", hubFaction: "jeongpa" })
    .map((a: { id: string }) => a.id);
  assert.ok(!shaolinElder.includes("shaolin_vajra_palm"), "특수 무공은 장로도 못 가르침");
  // 정파 자기 문파 전수·지도는 공헌만으로, 돈은 0 (24번)
  assert.equal(teachCost(byId("huashan_plum_sword"), "jeongpa", false, 1,
    { ownSect: true }), 0);
  assert.equal(teachCost(byId("huashan_plum_sword"), "jeongpa", true, 2,
    { ownSect: true }), 0, "지도도 무료");
  assert.ok(teachCost(byId("huashan_plum_sword"), "jeongpa", false)! > 0,
    "남의 문파는 여전히 전수비");
  assert.ok(huashan.includes("samjae_sword"));
  const ally = teacherArtsForNpc({ job: "ally_master", role: "martial" }, arts,
    { hubId: "hangzhou", hubKind: "city" }).map((a: { id: string }) => a.id);
  assert.ok(!ally.includes("huashan_plum_sword") && ally.includes("samjae_sword"));
  const sapaTeacher = teacherArtsForNpc({ job: "sapa", role: "sapa", name: "사파 고수" }, arts,
    { hubId: "hangzhou", hubKind: "city" }).map((a: { id: string }) => a.id);
  assert.ok(sapaTeacher.includes("basic_fist"), "사파 스승도 기본 무학 전수");
  // 습득 난이도가 전수비에 반영된다
  assert.ok(teachCost(byId("huashan_plum_sword"), "jeongpa", false)! >
    teachCost(byId("samjae_sword"), "jeongpa", false)!);
  // 속도/에너지 배율은 경지에 비례해 반영된다
  let st = emptyMartial();
  assert.equal(combatSpeedFactor(st.learned, arts), 1);
  assert.equal(dashCostFactor(st.learned, arts), 1);
  st = gainMartialXp(st, "huashan_plum_sword", 350, "teacher").state;
  st = gainMartialXp(st, "biyeon_lightness", 350, "manual").state;
  assert.equal(combatSpeedFactor(st.learned, arts), 1.15); // 극의 매화검법
  assert.equal(dashCostFactor(st.learned, arts), 0.85); // 극의 비연경공
});

test("무공 확장: 문파 15곳 3단계 체계·강호/기연·방향 분포", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateMartialArts, DIRECTION_NAMES } =
    await import("../src/core/martial.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8"));
  const sects = JSON.parse(readFileSync(
    new URL("../data/sects.json", import.meta.url), "utf8"));
  const arts = data.arts;
  assert.deepEqual(validateMartialArts(data,
    { sectIds: sects.sects.map((x: { id: string }) => x.id) }), []);
  assert.ok(arts.length >= 70, `무공 ${arts.length}종`);
  // 구파일방 8곳+개방+당가 포함 전 문파가 입문/중급/상승 최소 3종
  for (const sect of sects.sects) {
    const mine = arts.filter((a: { sect?: string }) => a.sect === sect.id);
    assert.ok(mine.length >= 3, `${sect.id} 무공 ${mine.length}종`);
    for (const stage of ["intro", "mid", "advanced"])
      assert.ok(mine.some((a: { sectStage?: string }) => a.sectStage === stage),
        `${sect.id} ${stage}`);
    // 대표 무공은 중급 단계다 (정식제자 해금 유지)
    const rep = arts.find((a: { id: string }) => a.id === sect.representativeArtId);
    assert.equal(rep.sectStage, "mid", `${sect.id} 대표 무공 단계`);
    assert.equal(rep.sect, sect.id);
  }
  // 문파 외 무공: 강호 무학·비급 다수 + 기연 + 사파/마교 비문파 무공
  const jianghu = arts.filter((a: { origin: string }) => a.origin === "jianghu");
  const fortune = arts.filter((a: { origin: string }) => a.origin === "fortune");
  assert.ok(jianghu.length >= 20, `강호 무공 ${jianghu.length}종`);
  assert.ok(fortune.length >= 4, `기연 무공 ${fortune.length}종`);
  assert.ok(arts.some((a: { faction: string; origin: string }) =>
    a.faction === "sapa" && a.origin !== "sect"), "사파 강호 무공");
  assert.ok(arts.some((a: { faction: string; origin: string }) =>
    a.faction === "magyo" && a.origin !== "sect"), "마교 강호/기연 무공");
  // 방향성 분포: 다섯 방향 모두 일정 수 이상
  for (const dir of Object.keys(DIRECTION_NAMES)) {
    const n = arts.filter((a: { direction: string }) => a.direction === dir).length;
    assert.ok(n >= 5, `방향 ${dir} ${n}종`);
  }
  // 출신 시작 무공은 자기 문파 입문 무공이다
  for (const origin of sects.origins) {
    if (!origin.sectId || origin.legacy) continue; // 구 출신은 기록 유지용
    const start = arts.find((a: { id: string }) => a.id === origin.startArts[0]);
    assert.equal(start.sect, origin.sectId, `${origin.id} 시작 무공 소속`);
    assert.equal(start.sectStage, "intro", `${origin.id} 시작 무공 단계`);
  }
  // 문파 비급은 서점에 없고 전당포·암시장에서만 돈다 (훔친 비급 경로)
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  for (const art of arts.filter((a: { origin: string }) => a.origin === "sect")) {
    const manual = items.find((it: { id: string }) => it.id === art.manualItem);
    assert.ok(!manual.shops.includes("book"), `${art.id} 비급이 서점에 있다`);
  }
});

test("무공 자격: 소속·지위·하위 단계·전수 허락·훔쳐 배우기·발각 대가", async () => {
  const { readFileSync } = await import("node:fs");
  const { learnEligibility, permissionEligibility, exposureConsequence,
    gainMartialXp, emptyMartial, sanitizeMartial } =
    await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
  const plum = byId("huashan_plum_sword"); // 화산 중급
  const bloom = byId("huashan_plum_bloom"); // 화산 상승
  // 무당파가 화산검법을 스승에게 배우려 하면 거부, 비급이면 훔쳐 배움
  assert.equal(learnEligibility(plum, { sectId: "wudang", rank: 3,
    learned: { huashan_wildgoose_sword: { xp: 0 } }, via: "teacher" }).ok, false);
  const stolen = learnEligibility(plum, { sectId: "wudang", rank: 3,
    learned: {}, via: "manual" });
  assert.equal(stolen.ok, true); assert.equal(stolen.stolen, true);
  // 화산 소속이어도 지위·하위 단계가 모자라면 전수 거부, 비급은 규율 위반
  assert.equal(learnEligibility(plum, { sectId: "huashan", rank: 0,
    learned: { huashan_wildgoose_sword: { xp: 0 } }, via: "teacher" }).ok, false);
  assert.equal(learnEligibility(plum, { sectId: "huashan", rank: 1,
    learned: {}, via: "teacher" }).ok, false); // 하위 단계 없음
  // 공헌 문턱 (24번): 지위가 돼도 공헌이 모자라면 전수 거부+이유
  const lowContrib = learnEligibility(plum, { sectId: "huashan", rank: 1,
    contribution: 10, learned: { huashan_wildgoose_sword: { xp: 0 } },
    via: "teacher" });
  assert.equal(lowContrib.ok, false);
  assert.ok(lowContrib.reason.includes("공헌"));
  assert.equal(learnEligibility(plum, { sectId: "huashan", rank: 1,
    contribution: 30, learned: { huashan_wildgoose_sword: { xp: 0 } },
    via: "teacher" }).ok, true);
  assert.equal(learnEligibility(bloom, { sectId: "huashan", rank: 2,
    contribution: 90, learned: { huashan_plum_sword: { xp: 0 } },
    via: "teacher" }).ok, true);
  // 강호 무공은 누구나 정당하게
  assert.equal(learnEligibility(byId("jianghu_tiger_sword"),
    { sectId: "wudang", rank: 0, learned: {}, via: "manual" }).stolen, false);
  // 전수 허락: 입문만, 평판 문턱, 원수 진영·원한 거부
  const intro = byId("huashan_wildgoose_sword");
  assert.equal(permissionEligibility(intro, { playerFaction: "nangin",
    standing: 60, sectGrudge: 0, sectId: null }).ok, true);
  assert.equal(permissionEligibility(intro, { playerFaction: "nangin",
    standing: 10, sectGrudge: 0, sectId: null }).ok, false);
  assert.equal(permissionEligibility(plum, { playerFaction: "jeongpa",
    standing: 90, sectGrudge: 0, sectId: null }).ok, false); // 중급은 허락 불가
  assert.equal(permissionEligibility(intro, { playerFaction: "magyo",
    standing: 60, sectGrudge: 0, sectId: "magyo" }).ok, false);
  // 허락받은 무공은 정당하게 배운다
  const permitted = learnEligibility(intro, { sectId: null, rank: 0,
    learned: {}, permissions: [intro.id], via: "teacher" });
  assert.equal(permitted.ok, true); assert.equal(permitted.permission, true);
  assert.equal(permitted.stolen, false);
  // 발각 대가: 단계 비례, 타 문파 소속이면 파문+추격, 낭인은 추격만
  const consMember = exposureConsequence(plum, { playerSectId: "wudang" });
  assert.equal(consMember.expel, true); assert.equal(consMember.pursuit, true);
  assert.ok(consMember.sectGrudge >= 25, "추격 구간 원한");
  assert.ok(consMember.standingLoss > 0);
  const consNangin = exposureConsequence(intro, { playerSectId: null });
  assert.equal(consNangin.expel, false);
  assert.ok(exposureConsequence(bloom, { playerSectId: null }).sectGrudge >
    consNangin.sectGrudge, "상승 무공 대가가 더 크다");
  assert.equal(exposureConsequence(bloom,
    { playerSectId: "huashan" }).expel, true); // 자기 문파 상승 몰래 익힘도 파문
  // 훔쳐 배운 기록은 숙련 상승·세이브 왕복에도 남는다
  let st = gainMartialXp(emptyMartial(), plum.id, 0, "manual",
    { stolen: true }).state;
  st = gainMartialXp(st, plum.id, 100, "combat").state;
  assert.equal(st.learned[plum.id].stolen, true);
  const cleaned = sanitizeMartial(JSON.parse(JSON.stringify(
    { ...st, permissions: [intro.id, "ghost"] })), arts.map((a: { id: string }) => a.id));
  assert.equal(cleaned.learned[plum.id].stolen, true);
  assert.deepEqual(cleaned.permissions, [intro.id]);
  // 구버전 세이브(permissions 없음) 호환
  assert.deepEqual(sanitizeMartial({ learned: {}, focus: null }).permissions, []);
});

test("사파·마교 지정 스승: 신용·대가·원한 / 서열·공헌 게이트", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateMartialArts, teacherArtsForNpc, teachCost, learnEligibility,
    permissionEligibility, SAPA_MASTER_TEACHERS } =
    await import("../src/core/martial.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8"));
  const arts = data.arts;
  const byId = (id: string) => arts.find((a: { id: string }) => a.id === id);
  const ids = (list: { id: string }[]) => list.map((a) => a.id);
  // 전 진영 문파 무공에 지정 스승이 있고, 진영별 게이트 수치가 갖춰졌다
  assert.deepEqual(validateMartialArts(data), []);
  const sectArts = arts.filter((a: { tier: string }) => a.tier === "sect");
  assert.ok(sectArts.every((a: { teacherNpcId?: string }) => a.teacherNpcId),
    "문파 무공 전부 지정 스승");
  for (const a of sectArts.filter((x: { faction: string }) => x.faction === "sapa")) {
    assert.equal(typeof a.requiredCredit, "number", a.id);
    assert.equal(a.requiredContribution, undefined, `${a.id} 사파는 공헌 문턱 없음`);
  }
  for (const a of sectArts.filter((x: { faction: string }) => x.faction === "magyo")) {
    assert.equal(typeof a.requiredMagyoRank, "number", a.id);
    assert.equal(typeof a.requiredContribution, "number", a.id);
  }
  // 검증이 게이트 누락을 잡는다
  const broken = JSON.parse(JSON.stringify(data));
  delete broken.arts.find((a: { id: string }) => a.id === "poison_master_king").requiredCredit;
  delete broken.arts.find((a: { id: string }) => a.id === "cheonma_qigong").teacherNpcId;
  assert.ok(validateMartialArts(broken).length >= 2, "게이트 누락 검출");
  // 고수 문하 스승 본인 표: 문하 4곳+무명객, 무공 데이터의 지정 스승과 일치
  assert.equal(SAPA_MASTER_TEACHERS.length, 5);
  for (const master of SAPA_MASTER_TEACHERS) {
    const mine = sectArts.filter((a: { sect?: string }) => a.sect === master.sectId);
    assert.equal(mine.length, 3, master.sectId);
    assert.ok(mine.every((a: { teacherNpcId?: string; teacherName?: string }) =>
      a.teacherNpcId === master.npcId && a.teacherName === master.name),
      `${master.sectId} 전 단계 스승 본인 전수`);
  }
  // 지정 스승만 전수: 구양독은 독왕 문하 3종, 성도 무림맹 지부장은 불가
  const guyangdok = ids(teacherArtsForNpc(
    { id: "poison_master_npc", name: "독왕 구양독", job: "sapa", role: "sapa" }, arts,
    { hubId: "chengdu", sectId: "poison_master", sectFaction: "sapa",
      hubKind: "city", isSectContact: true }));
  assert.ok(guyangdok.includes("sapa_poison_palm") &&
    guyangdok.includes("poison_master_king"), "구양독 전수 목록");
  const ally = ids(teacherArtsForNpc(
    { id: "cd_ally_master", job: "ally_master", role: "martial" }, arts,
    { hubId: "chengdu", sectId: "poison_master", sectFaction: "sapa", hubKind: "city" }));
  assert.ok(!ally.includes("sapa_poison_palm"), "남의 문파 무공은 지부장도 못 가르침");
  // 겹치는 거점: 흑도 조직이 sectHere여도 마삼도 본인 전수 목록은 유지된다
  const masamdo = ids(teacherArtsForNpc(
    { id: "black_master_npc", name: "흑도 거두 마삼도", job: "sapa", role: "sapa" }, arts,
    { hubId: "heukdo", sectId: "heukdo", sectFaction: "sapa", hubKind: "sapa",
      isSectContact: true }));
  assert.ok(masamdo.includes("black_master_night"), "마삼도 상승 전수");
  assert.ok(!masamdo.includes("heukdo_blood_palm"), "조직 상승은 암시장 상인 몫");
  // 조직 단계 스승: 채주만 상승, 졸개는 입문만
  const chief = ids(teacherArtsForNpc({ id: "nokrim_npc1", role: "sapa" }, arts,
    { hubId: "nokrim", sectId: "nokrim", sectFaction: "sapa", hubKind: "sapa",
      isSectContact: true }));
  assert.ok(chief.includes("nokrim_mountain_blade") && !chief.includes("nokrim_blade"));
  // 사파 자격: 신용·스승 원한은 스승 거래 게이트, 비급은 훔쳐 배우기가 아니다
  const king = byId("poison_master_king");
  const poisonCtx = { sectId: "poison_master", rank: 2,
    learned: { poison_master_bone: { xp: 0 } }, via: "teacher" as const };
  assert.equal(learnEligibility(king, { ...poisonCtx, credit: 39 }).ok, false);
  assert.ok(learnEligibility(king, { ...poisonCtx, credit: 39 })
    .reason.includes("신용"));
  assert.equal(learnEligibility(king, { ...poisonCtx, credit: 40 }).ok, true);
  assert.equal(learnEligibility(king,
    { ...poisonCtx, credit: 80, teacherGrudge: 10 }).ok, false, "스승 원한 거부");
  const manual = learnEligibility(king,
    { ...poisonCtx, credit: 0, teacherGrudge: 99, via: "manual" as const });
  assert.equal(manual.ok, true); assert.equal(manual.stolen, false,
    "소속원의 비급 습득은 신용과 무관하게 정당");
  // 사파 대가: 자기 문하라도 돈이 들고, 신용이 높으면 깎인다. 상승은 물건 대가
  assert.ok(teachCost(king, "sapa", false, 1, { ownSect: true, credit: 40 })! > 0);
  assert.ok(teachCost(king, "sapa", false, 1, { ownSect: true, credit: 60 })! <
    teachCost(king, "sapa", false, 1, { ownSect: true, credit: 40 })!);
  assert.equal(king.teachItemId, "spirit_herb");
  // 마교 자격: 공헌+서열 둘 다, 서열 없이 비급으로 익히면 교율 위반(훔쳐 배움)
  const cheonma = byId("cheonma_qigong");
  const magyoCtx = { sectId: "magyo", rank: 2, contribution: 90,
    learned: { hyeolma_art: { xp: 0 } }, via: "teacher" as const };
  assert.equal(learnEligibility(cheonma, { ...magyoCtx, magyoRank: 24 }).ok, false);
  assert.ok(learnEligibility(cheonma, { ...magyoCtx, magyoRank: 24 })
    .reason.includes("서열"));
  assert.equal(learnEligibility(cheonma, { ...magyoCtx, magyoRank: 11 }).ok, true);
  assert.equal(learnEligibility(cheonma,
    { ...magyoCtx, contribution: 50, magyoRank: 5 }).ok, false, "공헌도 필요");
  const magyoManual = learnEligibility(cheonma,
    { ...magyoCtx, magyoRank: 24, via: "manual" as const });
  assert.equal(magyoManual.stolen, true, "서열 없이 익힌 천마신공은 발각 대가 대상");
  // 마교 자기 교 전수는 돈이 아니라 서열·공헌으로 연다
  assert.equal(teachCost(cheonma, "magyo", false, 1, { ownSect: true }), 0);
  assert.ok(teachCost(cheonma, "sapa", false)! > 0, "남의 진영은 전수비");
  // 전수 허락 잣대: 사파는 신용, 마교는 낮은 평판
  const poisonIntro = byId("sapa_poison_palm");
  assert.equal(permissionEligibility(poisonIntro, { playerFaction: "nangin",
    standing: 90, credit: 20, sectGrudge: 0, sectId: null }).ok, false,
    "사파 허락은 평판이 아니라 신용");
  assert.equal(permissionEligibility(poisonIntro, { playerFaction: "nangin",
    standing: 0, credit: 35, sectGrudge: 0, sectId: null }).ok, true);
  const magyoIntro = byId("magyo_blood_step");
  assert.equal(permissionEligibility(magyoIntro, { playerFaction: "nangin",
    standing: 60, sectGrudge: 0, sectId: null }).ok, false, "협객에게는 마공 허락 불가");
  assert.equal(permissionEligibility(magyoIntro, { playerFaction: "nangin",
    standing: 0, sectGrudge: 0, sectId: null }).ok, true);
});

test("무공 방향성: 대인/광역/방어/독암기 상성 판정", async () => {
  const { readFileSync } = await import("node:fs");
  const { directionFactors } = await import("../src/core/martial.ts");
  const arts = JSON.parse(readFileSync(
    new URL("../data/martial-arts.json", import.meta.url), "utf8")).arts;
  const none = directionFactors({}, arts, 1);
  assert.deepEqual(none, { damageFactor: 1, splashFactor: 0,
    defenseFactor: 1, hiddenFactor: 1 });
  // 대인 극의: 1명 상대 피해 증가, 무리전에서는 보너스 없음
  const duel = { huashan_plum_sword: { xp: 350 } };
  assert.ok(directionFactors(duel, arts, 1).damageFactor > 1.1);
  assert.equal(directionFactors(duel, arts, 3).damageFactor, 1);
  // 광역 극의: 무리전 피해+스플래시, 1명 상대는 보너스 없음
  const area = { huashan_plum_bloom: { xp: 350 } };
  assert.ok(directionFactors(area, arts, 3).damageFactor > 1);
  assert.ok(directionFactors(area, arts, 3).splashFactor > 0.4);
  assert.equal(directionFactors(area, arts, 1).damageFactor, 1);
  // 방어·독암기
  assert.ok(directionFactors({ shaolin_arhat_fist: { xp: 350 } },
    arts, 1).defenseFactor < 0.9);
  assert.ok(directionFactors({ dangga_rain: { xp: 350 } },
    arts, 1).hiddenFactor > 1.15);
});

test("일과: 직업별 시간대 활동이 갈린다 (상인 귀가·홍등가 밤·순찰 밤에도)", async () => {
  const { scheduleAt, scheduleProfileFor, validateSchedules, scheduleLine } =
    await import("../src/core/schedule.ts");
  assert.deepEqual(validateSchedules(), []);
  const at = (job: string, hour: number, role = "commoner") =>
    scheduleAt({ job, role }, hour * 60)!;
  // 상인: 낮 가게 → 황혼 저녁 → 밤 귀가. 아침에는 다시 가게
  assert.equal(at("merchant", 10).activity, "work");
  assert.equal(at("merchant", 18).activity, "work");
  assert.equal(at("merchant", 20).activity, "leisure");
  assert.equal(at("merchant", 22).activity, "home");
  assert.equal(at("merchant", 8).activity, "work");
  // 관아: 서리는 황혼 퇴근, 관졸 두목은 초저녁 순찰 뒤 귀가, 순찰은 밤에도
  assert.equal(at("clerk", 10).activity, "work");
  assert.equal(at("clerk", 20).activity, "home");
  assert.equal(at("officer", 20, "martial").activity, "patrol");
  assert.equal(at("officer", 23, "martial").activity, "home");
  assert.equal(at("patrol", 2, "martial").activity, "patrol");
  assert.equal(at("patrol", 14, "martial").activity, "patrol");
  // 홍등가: 기녀·정보상은 낮에 쉬고 밤에 일한다. 사파는 황혼부터 홍등가
  assert.equal(at("gisaeng", 12).activity, "home");
  assert.equal(at("gisaeng", 22).activity, "work");
  assert.equal(at("informant", 10, "sapa").activity, "home");
  assert.equal(at("informant", 22, "sapa").activity, "work");
  assert.equal(at("sapa", 14, "sapa").activity, "work");
  assert.equal(at("sapa", 20, "sapa").activity, "nightlife");
  // 객잔 점소이는 밤늦게(23시)까지, 그 뒤 쉰다
  assert.equal(at("waiter", 22).activity, "work");
  assert.equal(at("waiter", 23).activity, "rest");
  assert.equal(at("innkeeper", 22).onDuty, true);
  // 주민은 낮에 시전, 밤에 집. 여행객은 저녁 객잔 거리, 밤 휴식
  assert.equal(at("resident", 10).activity, "leisure");
  assert.equal(at("resident", 22).activity, "home");
  assert.equal(at("traveler", 18).activity, "leisure");
  assert.equal(at("traveler", 23).activity, "rest");
  // 시간대 구간은 clockOf와 통일 (아침/낮/황혼/밤)
  assert.equal(at("merchant", 8).phase, "아침");
  assert.equal(at("merchant", 13).phase, "낮");
  assert.equal(at("merchant", 18).phase, "황혼");
  assert.equal(at("merchant", 22).phase, "밤");
  assert.equal(at("merchant", 6).phase, "새벽");
  // 이벤트 전용 역할은 일과 없음, 대사도 근무 중에는 기존 대사(null)
  assert.equal(scheduleProfileFor({ role: "bandit" }), null);
  assert.equal(scheduleLine({ job: "merchant", role: "commoner" }, 10 * 60), null);
  assert.match(scheduleLine({ job: "merchant", role: "commoner" }, 22 * 60)!, /닫았/);
  assert.match(scheduleLine({ job: "gisaeng", role: "commoner" }, 12 * 60)!, /홍등가/);
});

test("일과: 상점 영업 시간과 주인 근무가 맞아야 거래한다", async () => {
  const { shopOpenAt, canTradeAt, shopHoursLabel } =
    await import("../src/core/schedule.ts");
  assert.equal(shopOpenAt("general", 10 * 60), true);
  assert.equal(shopOpenAt("general", 22 * 60), false);
  assert.equal(shopOpenAt("smithy", 17 * 60), true);
  assert.equal(shopOpenAt("smithy", 18 * 60), false);
  assert.equal(shopOpenAt("inn", 22 * 60), true); // 객잔은 밤늦게까지
  assert.equal(shopOpenAt("inn", 23 * 60), false);
  assert.equal(shopOpenAt("blackmarket", 22 * 60), true); // 암시장은 밤
  assert.equal(shopOpenAt("blackmarket", 10 * 60), false);
  assert.equal(shopOpenAt("blackmarket", 1 * 60), true); // 자정 넘김
  assert.equal(shopHoursLabel("blackmarket"), "17시~2시");
  const merchant = { job: "merchant", role: "commoner" };
  assert.equal(canTradeAt(merchant, "general", 10 * 60), true);
  assert.equal(canTradeAt(merchant, "general", 22 * 60), false);
  // 주루 주인은 객잔 영업 시간 안에서도 자기 근무(10~22시)에만 판다
  const host = { job: "restaurant_host", role: "commoner" };
  assert.equal(canTradeAt(host, "inn", 9 * 60), false);
  assert.equal(canTradeAt(host, "inn", 12 * 60), true);
  assert.equal(canTradeAt(host, "inn", 22 * 60), false);
  const informant = { job: "informant", role: "sapa", zoneKind: "alley" };
  assert.equal(canTradeAt(informant, "blackmarket", 22 * 60), true);
  assert.equal(canTradeAt(informant, "blackmarket", 10 * 60), false);
});

test("일과: 의뢰 가용성이 의뢰인 일과와 맞물린다", async () => {
  const { questGiverAvailable } = await import("../src/core/schedule.ts");
  const { generateQuestOffers } = await import("../src/core/quests.ts");
  const { readFileSync } = await import("node:fs");
  assert.equal(questGiverAvailable({ job: "merchant", role: "commoner" }, 10 * 60), true);
  assert.equal(questGiverAvailable({ job: "merchant", role: "commoner" }, 22 * 60), false);
  assert.equal(questGiverAvailable({ job: "informant", role: "sapa" }, 10 * 60), false);
  assert.equal(questGiverAvailable({ job: "informant", role: "sapa" }, 22 * 60), true);
  assert.equal(questGiverAvailable({ job: "patrol", role: "martial" }, 2 * 60), true);
  // 실제 풀 생성: 밤 의뢰의 의뢰인은 전부 활동 중이고 상인·서리·약방은 없다
  const pool = JSON.parse(readFileSync(new URL("../data/quests.json", import.meta.url), "utf8"));
  const layouts = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const hz = layouts.layouts.find((l: any) => l.id === "hangzhou");
  const zoneKind: Record<string, string> = {};
  for (const z of hz.zones) zoneKind[z.id] = z.kind;
  const npcs = hz.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
    id: n.id, name: n.name, job: n.job || "resident", role: n.role,
    zoneKind: zoneKind[n.zone] || null,
  }));
  const hub = { id: "hangzhou", name: "항주", kind: "city", template: "city",
    faction: "neutral", worldX: 0, worldZ: 0, npcs };
  const jobOf = new Map(npcs.map((n: any) => [n.id, n.job]));
  for (const hour of [10, 18, 22, 2]) {
    for (let period = 0; period < 12; period++) {
      const gameMin = period * 1440 + hour * 60;
      const offers = generateQuestOffers(pool.templates, {
        seed: 20261227, gameMin, faction: "nangin", standing: 15, credit: 40,
        hub, locations: [hub], cooldownUntil: {}, activeTemplateIds: [],
      });
      for (const q of offers) {
        const giver = npcs.find((n: any) => n.id === q.giver)!;
        assert.ok(questGiverAvailable(giver, gameMin),
          `${hour}시 의뢰 ${q.templateId} 의뢰인 ${q.giver}(${jobOf.get(q.giver)})가 쉬는 중`);
        if (hour === 22 || hour === 2)
          assert.ok(!["merchant", "clerk", "pharmacist", "smith"].includes(jobOf.get(q.giver)!),
            `밤 의뢰 의뢰인이 ${jobOf.get(q.giver)}`);
      }
    }
  }
});

test("행동: 진영 성향 — 정파는 뭉치고 사파는 흩어지고 마교는 강자지존", () => {
  // 성격 분포: 같은 무인 원형이라도 진영이 의리·겁 평균을 가른다.
  // 개인차 지터(±0.18)는 남아 사파에도 독한 녀석이 섞인다.
  const mean = (faction: "jeongpa" | "sapa" | "magyo", trait: keyof Personality) => {
    let sum = 0;
    for (let i = 0; i < 200; i++)
      sum += personalityFor(`n${i}`, "martial", {}, faction)[trait];
    return sum / 200;
  };
  assert.ok(mean("jeongpa", "loyalty") > mean("magyo", "loyalty"));
  assert.ok(mean("magyo", "loyalty") > mean("sapa", "loyalty"));
  assert.ok(mean("sapa", "timidity") > mean("jeongpa", "timidity"));
  const sapaLoyalties = Array.from({ length: 200 },
    (_, i) => personalityFor(`n${i}`, "martial", {}, "sapa").loyalty);
  assert.ok(Math.max(...sapaLoyalties) > 0.65, "사파에도 의리 있는 독한 녀석이 있다");

  // 같은 열세(동료 절반 쓰러짐)에서 정파는 공격 유지, 사파는 도망
  const losing = {
    context: "combat" as const, selfPower: 8, allyPower: 8, allyCount: 2,
    allyDownCount: 2, allyTotalCount: 4, threatPower: 30,
    hpRatio: 0.7, duty: 0.5, escapeChance: 0.8, distance: 3,
  };
  const jeongpa = decideBehavior({ ...losing, faction: "jeongpa" },
    personalityFor("npc1", "martial", {}, "jeongpa"));
  const sapa = decideBehavior({ ...losing, faction: "sapa" },
    personalityFor("npc1", "martial", {}, "sapa"));
  assert.equal(jeongpa.action, "attack", "정파는 질 것 같아도 뭉쳐 싸운다");
  assert.equal(sapa.action, "flee", "사파는 몇 명 당하면 흩어진다");

  // 마교 강자지존: 강하면 끝까지, 약하면 도망/항복 쪽으로 뒤집힌다
  const magyoPersonality = personalityFor("npc1", "martial", {}, "magyo");
  const strong = decideBehavior({
    context: "combat", selfPower: 30, threatPower: 10, hpRatio: 0.9,
    escapeChance: 0.8, distance: 3, faction: "magyo",
  }, magyoPersonality);
  const weak = decideBehavior({
    context: "combat", selfPower: 6, threatPower: 30, hpRatio: 0.6,
    escapeChance: 0.8, distance: 3, faction: "magyo",
    allyDownCount: 1, allyTotalCount: 3, allyCount: 2,
  }, magyoPersonality);
  assert.equal(strong.action, "attack", "강한 마교인은 끝까지");
  assert.ok(["flee", "surrender"].includes(weak.action),
    `약한 마교인은 도망/항복 (실제 ${weak.action})`);

  // 무리 결정도 진영을 받는다 (녹림=사파, 표사=정파)
  const members = (faction: "jeongpa" | "sapa") => Array.from({ length: 4 },
    (_, i) => ({
      personality: personalityFor(`g${i}`, "martial", {}, faction),
      power: 8, down: i >= 2, faction,
    }));
  const groupPerception = {
    context: "combat" as const, threatPower: 30, escapeChance: 0.8,
    distance: 3, duty: 0.5,
  };
  assert.equal(decideGroupBehavior(members("jeongpa"), groupPerception).action,
    "attack");
  assert.equal(decideGroupBehavior(members("sapa"), groupPerception).action,
    "flee");
});

test("문파·출신: 데이터 검증과 시작 선택 세분화 (data/sects.json)", async () => {
  const { readFileSync } = await import("node:fs");
  const { validateSectsData, originsForFaction, sectAtHub, isSectContact } =
    await import("../src/core/sects.ts");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const data = read("sects.json");
  const hubs = read("geography.json").hubs.map((h: { id: string }) => h.id);
  const arts = read("martial-arts.json").arts;
  const items = read("items.json").items;
  assert.deepEqual(validateSectsData(data, {
    hubIds: hubs, artIds: arts.map((a: { id: string }) => a.id),
    itemIds: items.map((i: { id: string }) => i.id),
  }), []);
  // 정파는 구파일방 9 + 사천당가, 사파는 고수 4인의 제자(조직 졸개 아님),
  // 마교는 본산+접경 전초 2종, 낭인은 도시 지점 선택
  const jeongpa = originsForFaction(data.origins, "jeongpa");
  assert.equal(jeongpa.length, 10, "구파일방 9 + 당가");
  assert.ok(jeongpa.some((o: { sectId: string }) => o.sectId === "dangga"));
  assert.deepEqual(originsForFaction(data.origins, "sapa")
    .map((o: { sectId: string }) => o.sectId).sort(),
    ["black_master", "dart_master", "poison_master", "river_master"],
    "사파 시작은 고수 제자 4종");
  // 구 조직 출신은 legacy로 숨기되 데이터에 남아 기존 세이브가 유지된다
  for (const id of ["origin_nokrim", "origin_heukdo", "origin_surochae",
      "origin_sapa_master"]) {
    const legacy = data.origins.find((o: { id: string }) => o.id === id);
    assert.ok(legacy && legacy.legacy, `${id} legacy 유지`);
  }
  // 조직(녹림/흑도/수로채)은 가입 가능한 세력으로 남는다
  for (const id of ["nokrim", "heukdo", "surochae"])
    assert.ok(data.sects.some((x: { id: string }) => x.id === id),
      `${id} 조직 유지`);
  assert.equal(originsForFaction(data.origins, "magyo").length, 2);
  assert.ok(originsForFaction(data.origins, "nangin").length >= 3);
  // 모든 출신에 장단점이 있고, 소속 출신은 본거지에서 시작한다
  for (const o of data.origins) {
    assert.ok(o.pros && o.cons, `${o.id} 장단점`);
    if (o.sectId) assert.equal(
      sectAtHub(data.sects, o.hubId, o.sectId)?.id, o.sectId,
      `${o.id} 본거지에서 시작 (겹치는 거점은 내 소속 우선)`);
  }
  // 당가 접선 창구는 성도 약방, 당가 무공은 독/암기 방향(hidden)
  const dangga = data.sects.find((s: { id: string }) => s.id === "dangga");
  assert.equal(isSectContact(dangga,
    { role: "commoner", job: "pharmacist", name: "당가 약재상" }), true);
  assert.equal(isSectContact(dangga,
    { role: "commoner", job: "pharmacist", name: "백초당 주인" }), false,
    "다른 약방 주인은 당가 접선 창구가 아니다");
  assert.equal(isSectContact(dangga,
    { role: "commoner", job: "merchant", name: "성도 상인" }), false);
  const dangArt = arts.find((a: { id: string }) => a.id === "dangga_hidden_art");
  assert.ok(dangArt && dangArt.kind === "hidden" && dangArt.sect === "dangga");
  assert.ok(validateSectsData({ schemaVersion: 2, sects: [], origins: [] }).length > 0);
});

test("문파: 입문 자격 — 낭인 기본, 진영 전환 문턱, 원수·원한·파문 거부", async () => {
  const { readFileSync } = await import("node:fs");
  const { joinEligibility, joinSect, emptyAffiliation } =
    await import("../src/core/sects.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/sects.json", import.meta.url), "utf8"));
  const sect = (id: string) => data.sects.find((s: { id: string }) => s.id === id);
  const ctx = { faction: "nangin" as const, standing: 15, credit: 20, sectGrudge: 0 };
  // 낭인은 정파·사파 입문 가능, 마교는 협객 이름이 낮아야 받아준다
  for (const id of ["huashan", "nokrim"])
    assert.equal(joinEligibility(emptyAffiliation(), sect(id), ctx).ok, true, id);
  assert.equal(joinEligibility(emptyAffiliation(), sect("magyo"), ctx).ok, false);
  assert.equal(joinEligibility(emptyAffiliation(), sect("magyo"),
    { ...ctx, standing: 0 }).ok, true);
  const joined = joinSect(emptyAffiliation(), sect("huashan"), 1000);
  assert.equal(joined.faction, "jeongpa");
  assert.equal(joined.state.sectId, "huashan");
  // 이미 소속이면 다른 문파 입문 불가
  assert.equal(joinEligibility(joined.state, sect("shaolin"),
    { ...ctx, faction: "jeongpa" }).ok, false);
  // 정↔마 원수 거부, 사파→정파는 평판 문턱, 원한 깊으면 거부
  assert.equal(joinEligibility(emptyAffiliation(), sect("magyo"),
    { ...ctx, faction: "jeongpa" }).ok, false);
  assert.equal(joinEligibility(emptyAffiliation(), sect("huashan"),
    { ...ctx, faction: "sapa", standing: 5 }).ok, false);
  assert.equal(joinEligibility(emptyAffiliation(), sect("huashan"),
    { ...ctx, faction: "sapa", standing: 25 }).ok, true);
  assert.equal(joinEligibility(emptyAffiliation(), sect("huashan"),
    { ...ctx, sectGrudge: 40 }).ok, false);
  assert.equal(joinEligibility(emptyAffiliation(), sect("huashan"),
    { ...ctx, standing: -30 }).ok, false);
  // 파문당한 문파 재입문 거부
  const expelled = { ...emptyAffiliation(),
    former: [{ sectId: "huashan", reason: "expel" as const, gameMin: 0 }] };
  assert.equal(joinEligibility(expelled, sect("huashan"), ctx).ok, false);
});

test("문파: 공헌·승급·지위 혜택과 의뢰 공헌 환산", async () => {
  const { readFileSync } = await import("node:fs");
  const { rankForContribution, rankName, contributionToNextRank, sectPerks,
    contributionForQuest, gainContribution, emptyAffiliation } =
    await import("../src/core/sects.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/sects.json", import.meta.url), "utf8"));
  const huashan = data.sects.find((s: { id: string }) => s.id === "huashan");
  assert.equal(rankForContribution(0), 0);
  assert.equal(rankName("jeongpa", 0), "외문제자");
  assert.equal(rankName("jeongpa", 30), "정식제자");
  assert.equal(rankName("sapa", 90), "간부");
  assert.equal(rankName("magyo", 200), "장로후보");
  assert.equal(contributionToNextRank(10), 20);
  assert.equal(contributionToNextRank(500), null);
  // 지위 혜택: 대표 무공 해금·전수 할인·시설 무료가 단계로 열린다
  assert.equal(sectPerks(0).canLearnRepresentative, false);
  assert.equal(sectPerks(1).canLearnRepresentative, true);
  assert.ok(sectPerks(3).teachDiscount > sectPerks(1).teachDiscount);
  assert.equal(sectPerks(1).freeMeal, true);
  assert.equal(sectPerks(2).freeTreatment, true);
  // 의뢰 공헌: 본거지 문파 의뢰가 본류, 타지 같은 진영은 절반, 무관하면 0
  assert.equal(contributionForQuest(
    { source: "sect", scope: "hub", originHubId: "huashan" }, huashan), 12);
  assert.equal(contributionForQuest(
    { source: "sect", scope: "long", originHubId: "shaolin" }, huashan), 15);
  assert.equal(contributionForQuest(
    { source: "inn", scope: "hub", originHubId: "huashan" }, huashan), 0);
  assert.equal(contributionForQuest(
    { source: "sect", scope: "hub", originHubId: "huashan" }, null), 0);
  // 공헌 가산과 승급 판정 (소속 없으면 무효)
  let st = { ...emptyAffiliation(), sectId: "huashan", contribution: 10 };
  const up = gainContribution(st, 25);
  assert.equal(up.rankUp, true);
  assert.equal(up.rank, 1);
  st = up.state;
  assert.equal(gainContribution(emptyAffiliation(), 50).gained, 0);
});

test("문파: 이탈·파문 대가와 세이브 호환", async () => {
  const { readFileSync } = await import("node:fs");
  const { leaveSect, sanitizeAffiliation, emptyAffiliation } =
    await import("../src/core/sects.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/sects.json", import.meta.url), "utf8"));
  const sect = (id: string) => data.sects.find((s: { id: string }) => s.id === id);
  const member = { originId: "origin_huashan", sectId: "huashan",
    contribution: 100, joinedAtGameMin: 0, former: [] };
  const leave = leaveSect(member, sect("huashan"), { gameMin: 5000 });
  assert.equal(leave.faction, "nangin");
  assert.equal(leave.state.sectId, null);
  assert.equal(leave.state.contribution, 0);
  assert.equal(leave.state.originId, "origin_huashan", "출신 기록은 남는다");
  assert.ok(leave.grudgeGain > 15, "지위 높을수록 이탈 원한이 크다");
  assert.ok(leave.standingLoss > 0, "정파 이탈은 평판 대가");
  const expel = leaveSect(member, sect("huashan"),
    { expelled: true, gameMin: 5000 });
  assert.ok(expel.grudgeGain > leave.grudgeGain, "파문이 이탈보다 무겁다");
  const sapaLeave = leaveSect({ ...member, sectId: "nokrim" }, sect("nokrim"),
    { gameMin: 1 });
  assert.ok(sapaLeave.creditLoss > 0, "사파 이탈은 신용 대가");
  // 세이브 정리: 구버전 없음=무소속, 모르는 문파·출신 제거
  assert.deepEqual(sanitizeAffiliation(undefined), emptyAffiliation());
  const cleaned = sanitizeAffiliation({
    originId: "ghost", sectId: "huashan", contribution: 45,
    former: [{ sectId: "nokrim", reason: "expel", gameMin: 10 },
      { sectId: "ghost", reason: "leave", gameMin: 1 }],
  }, { sectIds: data.sects.map((s: { id: string }) => s.id),
    originIds: data.origins.map((o: { id: string }) => o.id) });
  assert.equal(cleaned.originId, null);
  assert.equal(cleaned.sectId, "huashan");
  assert.equal(cleaned.contribution, 45);
  assert.equal(cleaned.former.length, 1);
  // 코어 월드·세이브 검증 호환
  assert.deepEqual(createWorld().player.affiliation, emptyAffiliation());
  const old = JSON.parse(serialize(createWorld()));
  delete old.player.affiliation;
  assert.deepEqual(deserialize(JSON.stringify(old)).player.affiliation,
    emptyAffiliation());
});

test("길가 객잔: 청크 추첨·이름·자리와 건물 규모 배율 계획", async () => {
  const { roadsideSiteKind, roadsideInnId, roadsideInnNames, ROADSIDE_INN_SIZE,
    ROADSIDE_INN_SPOTS, BUILDING_SCALE_PLAN, scaledBuildingSize } =
    await import("../src/core/roadside-inn.ts");
  // 확률 구간: 민가 3.8% > 객잔 1.7% > 폐사찰 0.5% (합 6.0%), 거점 근처·사막·설원은 없음
  assert.equal(roadsideSiteKind(0.01, "plain", false), "cottage");
  assert.equal(roadsideSiteKind(0.045, "mountain", false), "inn");
  assert.equal(roadsideSiteKind(0.057, "mountain", false), "shrine");
  assert.equal(roadsideSiteKind(0.5, "plain", false), null);
  assert.equal(roadsideSiteKind(0.01, "plain", true), null);
  assert.equal(roadsideSiteKind(0.01, "desert", false), null);
  assert.equal(roadsideSiteKind(0.01, "snow", false), null);
  // 같은 청크는 같은 객잔·같은 주인 (결정적)
  const id = roadsideInnId(12, -7);
  assert.deepEqual(roadsideInnNames(id), roadsideInnNames(id));
  assert.ok(roadsideInnNames(id).inn.endsWith("객잔"));
  // 본관은 탁자 3개·침상이 들어가는 크기이고 자리는 실내 안에 있다
  assert.ok(ROADSIDE_INN_SIZE.w >= 11 && ROADSIDE_INN_SIZE.d >= 8);
  for (const spot of [ROADSIDE_INN_SPOTS.owner, ROADSIDE_INN_SPOTS.waiter,
      ROADSIDE_INN_SPOTS.bedside, ROADSIDE_INN_SPOTS.meditation,
      ...ROADSIDE_INN_SPOTS.seats]) {
    assert.ok(Math.abs(spot.x) < ROADSIDE_INN_SIZE.w / 2, `자리 x ${spot.x}`);
    assert.ok(Math.abs(spot.z) < ROADSIDE_INN_SIZE.d / 2, `자리 z ${spot.z}`);
  }
  // 배율 계획: 길가·템플릿은 적용, 레이아웃 도시는 재생성 뒤로 미룸
  const plan = Object.fromEntries(BUILDING_SCALE_PLAN.map((e) => [e.kind, e]));
  assert.equal(plan.roadside_inn.applied, true);
  assert.equal(plan.template_named.scale, 1.25);
  assert.equal(plan.city_named.applied, false);
  assert.deepEqual(scaledBuildingSize(8, 6, 1.25), { w: 10, d: 7.5 });
  assert.deepEqual(scaledBuildingSize(7, 5, plan.roadside_inn.scale),
    { w: 11, d: 7.9 });
});

test("길가 객잔: 숙박·운기 방 시간과 습격 없는 밤 (복수 연기)", async () => {
  const { lodgingPlan, meditationRoomPlan, deferredRevengeDue,
    ROADSIDE_INN_PRICES } = await import("../src/core/roadside-inn.ts");
  // 저녁 20시 숙박 → 다음 날 아침 7시 기상 (11시간)
  const night = lodgingPlan(20 * 60);
  assert.equal(night.ok, true);
  assert.equal(night.wakeGameMin, 1440 + 7 * 60);
  assert.equal(night.durationMin, 11 * 60);
  // 새벽 2시 숙박 → 그날 아침 7시 기상
  assert.equal(lodgingPlan(1440 + 2 * 60).wakeGameMin, 1440 + 7 * 60);
  // 낮에는 숙박 접수 없음 (운기 방 안내)
  assert.equal(lodgingPlan(10 * 60).ok, false);
  // 운기 방은 시간대 무관 2시간
  assert.equal(meditationRoomPlan(10 * 60).durationMin, 120);
  // 복수 도래가 휴식 구간에 걸리면 기상 후 2시간으로 미룬다
  assert.equal(deferredRevengeDue(1440 + 3 * 60, 1440 + 7 * 60),
    1440 + 9 * 60);
  assert.equal(deferredRevengeDue(1440 + 12 * 60, 1440 + 7 * 60), null);
  assert.equal(deferredRevengeDue(null, 1000), null);
  assert.ok(ROADSIDE_INN_PRICES.lodging > ROADSIDE_INN_PRICES.meal);
});

test("길가 객잔: 간단 의뢰·정보 우선순위·세이브 호환", async () => {
  const { roadsideErrandKind, ROADSIDE_ERRANDS, roadsideInfoKind,
    sanitizeRoadsideInns, sanitizeRoadsideErrand } =
    await import("../src/core/roadside-inn.ts");
  // 근처 녹림이 있으면 그 의뢰가 우선, 없으면 객잔+날짜 결정적
  assert.equal(roadsideErrandKind("roadside_inn_1_2", 3, true), "bandit_watch");
  assert.equal(roadsideErrandKind("roadside_inn_1_2", 3, false),
    roadsideErrandKind("roadside_inn_1_2", 3, false));
  assert.ok(ROADSIDE_ERRANDS.parcel.rewardGold > 0);
  // 정보 우선순위: 닥친 일부터
  const base = { accused: false, tracePending: false, revengeComing: false,
    banditsNear: false, caravanNear: false, rumorSpread: false };
  assert.equal(roadsideInfoKind({ ...base, accused: true, banditsNear: true }),
    "accusation");
  assert.equal(roadsideInfoKind({ ...base, banditsNear: true }), "bandits");
  assert.equal(roadsideInfoKind(base), "roads");
  // 세이브 정리: 구버전 없음=빈 상태, 깨진 기록 제거
  assert.deepEqual(sanitizeRoadsideInns(undefined), {});
  assert.deepEqual(sanitizeRoadsideInns({
    roadside_inn_1_2: { rumorDay: 3, errandDoneDay: 2 },
    ghost: { rumorDay: 1 }, roadside_inn_9_9: "깨짐",
  }), { roadside_inn_1_2: { rumorDay: 3, errandDoneDay: 2 } });
  assert.equal(sanitizeRoadsideErrand(undefined), null);
  assert.equal(sanitizeRoadsideErrand({ siteId: "x", kind: "parcel" }), null);
  assert.equal(sanitizeRoadsideErrand({
    siteId: "roadside_inn_1_2", kind: "parcel", day: 2,
    targetHubId: "luoyang", targetName: "낙양",
  })?.targetHubId, "luoyang");
  // 코어 세이브 검증: 구버전(객잔 필드 없음) 통과, 깨진 모양 거부
  const good = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 2000, faction: "nangin",
    locationId: "hangzhou", gameMin: 2000, timeScale: 6, debt: 0,
    player: { pos: { x: 1, y: 0, z: 2 }, yaw: 0, hp: 80, maxHp: 100, energy: 90,
      gold: 123, standing: 42, credit: 33, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: [], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true, "구버전 세이브 통과");
  assert.equal(validateGameSave({ ...good,
    roadsideInns: { roadside_inn_1_2: { rumorDay: 1, errandDoneDay: 0 } },
    roadsideErrand: { siteId: "roadside_inn_1_2", kind: "parcel" } }).ok, true);
  assert.equal(validateGameSave({ ...good, roadsideInns: [] }).ok, false);
  assert.equal(validateGameSave({ ...good, roadsideErrand: "깨짐" }).ok, false);
});

test("소리: 환경음 믹스가 장소·시간대로 갈린다 (시장 낮/홍등가 밤/객잔/야외)", () => {
  const marketDay = ambientMixFor({ locationKind: "city", zoneKind: "border", hour: 10, npcNear: 18 });
  const marketNight = ambientMixFor({ locationKind: "city", zoneKind: "border", hour: 23, npcNear: 18 });
  assert.ok(marketDay.market > 0.6, `낮 시장 ${marketDay.market}`);
  assert.ok(marketNight.market < marketDay.market * 0.3, "밤 시장은 조용하다");
  assert.equal(dominantLayer(marketDay), "market");
  const redNight = ambientMixFor({ locationKind: "city", zoneKind: "alley", hour: 22, npcNear: 14 });
  const redDay = ambientMixFor({ locationKind: "city", zoneKind: "alley", hour: 10, npcNear: 14 });
  assert.ok(redNight.nightlife > 0.5 && redNight.nightlife > redDay.nightlife * 2,
    `홍등가 밤 ${redNight.nightlife} vs 낮 ${redDay.nightlife}`);
  const inn = ambientMixFor({ locationKind: "city", facility: "inn", hour: 19, npcNear: 8 });
  assert.ok(inn.inn > 0.7 && inn.wind < 0.05 && inn.market === 0, "객잔 실내는 객잔 소리가 주인공");
  const roadside = ambientMixFor({ wilderness: true, insideRoadsideInn: true, hour: 20 });
  assert.ok(roadside.inn > 0.5, "길가 객잔도 객잔 분위기");
  const wildDawn = ambientMixFor({ wilderness: true, terrain: "plain", hour: 6.2 });
  const wildNight = ambientMixFor({ wilderness: true, terrain: "plain", hour: 23 });
  assert.ok(wildDawn.birds > wildNight.birds && wildNight.crickets > 0.5,
    "새벽은 새, 밤은 풀벌레");
  const mountain = ambientMixFor({ wilderness: true, terrain: "mountain", hour: 12, elevation: 20 });
  const canal = ambientMixFor({ locationKind: "city", zoneKind: "canal", hour: 12, nearWater: true });
  assert.ok(mountain.wind > 0.65, `산 바람 ${mountain.wind}`);
  assert.ok(canal.water > 0.6, `운하 물소리 ${canal.water}`);
  const sect = ambientMixFor({ locationKind: "sect", hour: 7 });
  assert.ok(sect.wind > marketDay.wind && sect.birds > marketDay.birds, "문파는 바람·새소리");
  for (const mix of [marketDay, redNight, inn, wildNight])
    for (const layer of AUDIO_LAYERS)
      assert.ok(mix[layer] >= 0 && mix[layer] <= 1, `${layer} 게인 범위`);
  assert.ok(dayFactor(12) === 1 && dayFactor(0) === 0 && dayFactor(18.5) < 0.6);
});

test("소리: 음소거·볼륨 상한·자동재생 정책과 세이브 호환", () => {
  assert.deepEqual(sanitizeAudioSettings(undefined), { muted: false, volume: 0.8 });
  assert.deepEqual(sanitizeAudioSettings({ muted: true, volume: 5 }), { muted: true, volume: 1 });
  assert.deepEqual(sanitizeAudioSettings({ muted: "yes", volume: "loud" }),
    { muted: false, volume: 0.8 });
  assert.equal(effectiveMasterGain({ muted: true, volume: 1 }), 0);
  assert.ok(effectiveMasterGain({ muted: false, volume: 1 }) <= MASTER_VOLUME_CAP);
  assert.equal(canStartAudio(false, true), false, "첫 입력 전에는 시작하지 않는다");
  assert.equal(canStartAudio(true, false), false);
  assert.equal(canStartAudio(true, true), true);
  // 세이브: audio 없음(구버전) 통과, 있으면 모양 검증
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100, energy: 100,
      gold: 30, standing: 15, credit: 20, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전 세이브(audio 없음) 통과");
  assert.equal(validateGameSave({ ...base, audio: { muted: true, volume: 0.4 } }).ok, true);
  assert.equal(validateGameSave({ ...base, audio: { muted: "yes" } }).ok, false);
  assert.equal(validateGameSave({ ...base, audio: 3 }).ok, false);
});

test("소리: 효과음 스펙 상한과 발걸음 간격", () => {
  for (const name of ["hit", "dash", "questComplete", "sectBell", "innDoor"]) {
    const spec = sfxSpec(name)!;
    assert.ok(spec.gain > 0 && spec.gain <= 1 && spec.cooldownMs > 0, name);
  }
  assert.equal(sfxSpec("없는소리"), null);
  assert.ok(MAX_AUDIO_VOICES <= 32, "보이스 상한으로 성능·클리핑 방지");
  assert.equal(footstepIntervalSec(0), Infinity, "멈추면 발걸음 없음");
  assert.ok(footstepIntervalSec(5.5) < footstepIntervalSec(2), "빠르면 잦다");
  assert.ok(footstepIntervalSec(14, true) >= 0.16, "기마도 하한 유지");
});

import { zoneKindAccessTier, sectAccessDecision, permitDecision, makePermit,
  permitActive, sanitizeSectVisits, intrusionStage, VISIT_PURPOSES, sectLifeAccess }
  from "../src/core/sect-access.ts";

test("문파 출입: 마을 공개, 외곽은 허락, 핵심은 소속원만", () => {
  assert.equal(zoneKindAccessTier("sect_village"), "public");
  assert.equal(zoneKindAccessTier("sect_path"), "public");
  assert.equal(zoneKindAccessTier("sect_outer"), "guest");
  assert.equal(zoneKindAccessTier("sect_core"), "core");
  const base = { hubFaction: "jeongpa" as const, disguised: false, sectGrudge: 0 };
  // 소속 문파원은 핵심까지 자유 출입
  assert.equal(sectAccessDecision({ ...base, playerFaction: "jeongpa",
    isMember: true, tier: "core", hasPermit: false }).allowed, true);
  // 같은 정파 다른 문파: 허락 없이는 외곽도 못 들어가고, 허락받아도 핵심은 제한
  const allyNoPermit = sectAccessDecision({ ...base, playerFaction: "jeongpa",
    isMember: false, tier: "guest", hasPermit: false });
  assert.equal(allyNoPermit.allowed, false);
  assert.equal(allyNoPermit.requiredAction, "ask_gate");
  assert.equal(allyNoPermit.relation, "same_faction");
  assert.equal(sectAccessDecision({ ...base, playerFaction: "jeongpa",
    isMember: false, tier: "guest", hasPermit: true }).allowed, true);
  const allyCore = sectAccessDecision({ ...base, playerFaction: "jeongpa",
    isMember: false, tier: "core", hasPermit: true });
  assert.equal(allyCore.allowed, false);
  assert.equal(allyCore.requiredAction, "member_only");
  // 낭인도 허락받으면 외곽까지, 마을은 누구나
  assert.equal(sectAccessDecision({ ...base, playerFaction: "nangin",
    isMember: false, tier: "public", hasPermit: false }).allowed, true);
  assert.equal(sectAccessDecision({ ...base, playerFaction: "nangin",
    isMember: false, tier: "guest", hasPermit: true }).allowed, true);
  // 원수 진영(마교인)은 허락이 있어도 무효, 위장 중이면 낭인 취급
  assert.equal(sectAccessDecision({ ...base, playerFaction: "magyo",
    isMember: false, tier: "guest", hasPermit: true }).allowed, false);
  assert.equal(sectAccessDecision({ ...base, playerFaction: "magyo",
    isMember: false, tier: "guest", hasPermit: true, disguised: true }).allowed, true);
  // 원한이 쌓이면 허락이 있어도 막힌다
  assert.equal(sectAccessDecision({ ...base, playerFaction: "jeongpa",
    isMember: false, tier: "guest", hasPermit: true, sectGrudge: 30 }).allowed, false);
});

test("문파 생활 분기: 소속원은 일상 전부, 손님은 객전 범위, 외인은 막힘+이유", () => {
  const member = sectLifeAccess({ relation: "member", tier: "core", hasPermit: false });
  assert.equal(member.tone, "member");
  assert.ok(Object.values(member.actions).every(Boolean), "소속원 일상 액션 전부 열림");
  assert.ok(Object.values(member.reasons).every((r) => r === ""));
  const allyGuest = sectLifeAccess({ relation: "same_faction", tier: "guest",
    hasPermit: true, purpose: "teaching" });
  assert.equal(allyGuest.tone, "same_faction_guest");
  assert.equal(allyGuest.actions.teaching, true);
  assert.equal(allyGuest.actions.duel, true);
  assert.equal(allyGuest.actions.sectMeal, true);
  assert.equal(allyGuest.actions.sectLodging, false, "손님 숙소 불가");
  assert.equal(allyGuest.actions.library, false, "손님 장서각 불가");
  assert.equal(allyGuest.actions.arenaTraining, false, "연무장 수련은 소속원 일상");
  assert.ok(allyGuest.reasons.library.includes("본문 제자만"));
  assert.equal(allyGuest.actions.sectQuest, false, "전수 허락으로 의뢰 용무 불가");
  assert.ok(allyGuest.reasons.sectQuest.includes("용무"));
  const outsider = sectLifeAccess({ relation: "outsider", tier: "guest", hasPermit: false });
  assert.ok(Object.values(outsider.actions).every((v) => !v));
  assert.ok(outsider.reasons.teaching.includes("산문지기"));
  const blood = sectLifeAccess({ relation: "blood_enemy", tier: "guest", hasPermit: true });
  assert.ok(Object.values(blood.actions).every((v) => !v), "원수는 허락이 있어도 전부 막힘");
  assert.ok(blood.greeting.includes("원수"));
});

test("문파 출입 허락: 같은 정파는 허락, 긴장 진영은 신용, 원수는 거부", () => {
  const base = { hubFaction: "jeongpa" as const, isMember: false, disguised: false,
    sectGrudge: 0, standing: 15, credit: 20, knownCriminal: false, alliedGrudge: 0 };
  for (const purpose of ["quest", "teaching", "sightseeing", "join"] as const) {
    const d = permitDecision({ ...base, playerFaction: "jeongpa", purpose });
    assert.equal(d.granted, true, `같은 정파 ${purpose} 허락`);
    assert.equal(d.durationMin, VISIT_PURPOSES[purpose].durationMin);
  }
  assert.equal(permitDecision({ ...base, playerFaction: "nangin",
    purpose: "quest" }).granted, true, "낭인 의뢰 허락");
  assert.equal(permitDecision({ ...base, playerFaction: "nangin", standing: -60,
    purpose: "quest" }).granted, false, "악명 낭인 거부");
  assert.equal(permitDecision({ ...base, playerFaction: "nangin", standing: -5,
    purpose: "teaching" }).granted, false, "전수 청하기는 평판 필요");
  // 사파가 정파 문파에: 신용 35+면 손님, 낮으면 거부
  assert.equal(permitDecision({ ...base, playerFaction: "sapa", credit: 40,
    purpose: "quest" }).granted, true);
  assert.equal(permitDecision({ ...base, playerFaction: "sapa", credit: 10,
    purpose: "quest" }).granted, false);
  // 마교인은 거부, 원한·소문·알려진 범죄도 거부
  assert.equal(permitDecision({ ...base, playerFaction: "magyo",
    purpose: "quest" }).granted, false);
  assert.equal(permitDecision({ ...base, playerFaction: "jeongpa", sectGrudge: 30,
    purpose: "quest" }).granted, false);
  assert.equal(permitDecision({ ...base, playerFaction: "jeongpa", alliedGrudge: 70,
    purpose: "quest" }).granted, false);
  assert.equal(permitDecision({ ...base, playerFaction: "jeongpa",
    knownCriminal: true, standing: -40, purpose: "quest" }).granted, false);
  // 허락 시간 제한과 세이브 정리
  const permit = makePermit("huashan", "sightseeing", 1000);
  assert.equal(permitActive(permit, "huashan", 1000 + 359), true);
  assert.equal(permitActive(permit, "huashan", 1000 + 360), false, "6시간 후 만료");
  assert.equal(permitActive(permit, "wudang", 1000), false, "다른 문파 허락 아님");
  const cleaned = sanitizeSectVisits({ huashan: permit, wudang: { purpose: "x" },
    nowhere: permit, emei: "깨짐" }, ["huashan", "wudang", "emei"]);
  assert.deepEqual(Object.keys(cleaned), ["huashan"]);
  assert.deepEqual(sanitizeSectVisits(undefined), {});
  // 무단 진입 격상: 외곽 12초, 핵심 6초 유예 후 적대
  assert.equal(intrusionStage({ tier: "guest", allowed: false, secondsInside: 3 }), 2);
  assert.equal(intrusionStage({ tier: "guest", allowed: false, secondsInside: 12 }), 3);
  assert.equal(intrusionStage({ tier: "core", allowed: false, secondsInside: 6 }), 3);
  assert.equal(intrusionStage({ tier: "core", allowed: true, secondsInside: 99 }), 0);
});

test("문파 거점 확장: 8개 산악 문파 마을+산문+외곽+핵심 구성", async () => {
  const { readFileSync } = await import("node:fs");
  const { isOpenBuilding, zoneAt } = await import("../src/core/hub-layout.ts");
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const sectIds = ["shaolin", "wudang", "huashan", "emei", "kunlun",
    "kongtong", "qingcheng", "diancang"];
  for (const id of sectIds) {
    const layout = hubLayoutById(data, id)!;
    assert.ok(layout, `${id} 레이아웃`);
    const w = layout.bounds.maxX - layout.bounds.minX;
    const d = layout.bounds.maxZ - layout.bounds.minZ;
    assert.ok(w >= 300 && d >= 300, `${id} 규모 ${w}x${d} (기존 58x58의 ${(w * d / (58 * 58)).toFixed(1)}배)`);
    assert.equal(hubArrivalRadius(id), 246, `${id} 도착 반경`);
    const kinds = new Set((layout.zones || []).map((z) => z.kind));
    for (const k of ["sect_village", "sect_path", "sect_outer", "sect_core"])
      assert.ok(kinds.has(k), `${id} 구역 ${k}`);
    // 구역 판정: 2026-12-29 문파 재설계로 동선·배치가 문파마다 달라,
    // 각 구역 중심점이 그 구역으로 판정되는지로 확인한다.
    for (const kind of ["sect_village", "sect_path", "sect_outer", "sect_core"]) {
      const z = layout.zones.find((zn: any) => zn.kind === kind)!;
      assert.ok(z.maxX > z.minX && z.maxZ > z.minZ, `${id} ${kind} 영역`);
      assert.equal(zoneAt(layout, (z.minX + z.maxX) / 2, (z.minZ + z.maxZ) / 2)?.kind,
        kind, `${id} ${kind} 중심 판정`);
    }
    const halls = layout.elements.filter((e) => e.kind === "hall");
    assert.ok(halls.length >= 18, `${id} 건물 ${halls.length}채`);
    assert.ok(halls.filter((e) => isOpenBuilding(e)).length >= 15, `${id} 열린 건물`);
    assert.ok(layout.npcs.length >= 25, `${id} NPC ${layout.npcs.length}명`);
    assert.ok(layout.npcs.filter((n) => n.job === "guard").length >= 1,
      `${id} 산문지기`);
    // 초보 성장 구성: 마을 객잔·약방·상점 + 외곽 반당·약방 + 연무장
    const jobs = new Set(layout.npcs.map((n) => n.job));
    for (const job of ["innkeeper", "waiter", "pharmacist", "smith", "merchant",
      "resident", "martial", "guard", "station_keeper"])
      assert.ok(jobs.has(job), `${id} 직업 ${job}`);
    assert.ok(layout.elements.some((e) => e.kind === "arena"), `${id} 연무장`);
    assert.ok(layout.elements.some((e) => e.kind === "gate"), `${id} 산문`);
    // 마을 NPC가 실제로 마을 구역에, 핵심 NPC가 핵심 구역에 있다
    assert.ok(layout.npcs.some((n) => n.zone === "village" && n.job === "innkeeper"));
    assert.ok(layout.npcs.some((n) => n.zone === "core" && n.role === "martial"));
  }
});

test("세이브: 산문 출입 허락 포함·구버전 호환", () => {
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "huashan", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 66 }, yaw: 0, hp: 100, maxHp: 100, energy: 100,
      gold: 30, standing: 15, credit: 20, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(sectVisits 없음) 통과");
  assert.equal(validateGameSave({ ...base, sectVisits: {
    huashan: makePermit("huashan", "quest", 600) } }).ok, true);
  assert.equal(validateGameSave({ ...base, sectVisits: {
    huashan: { purpose: 3, grantedAtGameMin: "x" } } }).ok, false);
  assert.equal(validateGameSave({ ...base, sectVisits: [] }).ok, false);
});

test("날씨: 지역·계절 기후가 가중치를 가른다 (강남 비/남만 폭우/북해 눈/서역 황사)", () => {
  const spring = 540; // 1일차 봄 아침
  const gangnam = weatherWeights({ terrain: "water", lat: 30.3, hour: 10 }, spring);
  const plain = weatherWeights({ terrain: "plain", lat: 34.7, hour: 10 }, spring);
  assert.ok(gangnam.rain > plain.rain && gangnam.fog > plain.fog, "강남 수향은 비·안개가 잦다");
  const jungle = weatherWeights({ terrain: "jungle", lat: 22.5, hour: 15 }, spring);
  assert.ok(jungle.rain > gangnam.rain && jungle.storm > gangnam.storm, "남만 밀림은 폭우");
  assert.equal(jungle.snow, 0, "남쪽 밀림에는 눈이 오지 않는다");
  const bukhae = weatherWeights({ terrain: "snow", lat: 47, hour: 10 }, spring);
  assert.ok(bukhae.snow > bukhae.clear, "북해 설원은 눈이 지배적");
  const desert = weatherWeights({ terrain: "desert", lat: 38.5, hour: 10 }, spring);
  assert.ok(desert.dust > desert.rain * 5 && desert.clear > desert.dust, "서역은 맑음+황사");
  // 계절: 여름 폭우 > 겨울 폭우, 겨울 북쪽 눈 > 봄 눈
  const summer = 90 * 1440 + 15 * 60, winter = 270 * 1440 + 600;
  assert.ok(weatherWeights({ terrain: "plain", lat: 34, hour: 15 }, summer).storm >
    weatherWeights({ terrain: "plain", lat: 34, hour: 15 }, winter).storm, "여름 소나기·폭우");
  assert.ok(weatherWeights({ terrain: "plain", lat: 40, hour: 10 }, winter).snow >
    weatherWeights({ terrain: "plain", lat: 40, hour: 10 }, spring).snow, "겨울 북쪽 눈");
  assert.equal(weatherWeights({ terrain: "plain", lat: 30, hour: 10 }, summer).snow <
    weatherWeights({ terrain: "plain", lat: 30, hour: 10 }, winter).snow, true);
  // 새벽 안개·산 위 안개
  assert.ok(weatherWeights({ terrain: "mountain", lat: 34, hour: 6, elevation: 12 }, spring).fog >
    weatherWeights({ terrain: "plain", lat: 34, hour: 12 }, spring).fog, "새벽 산 안개");
  assert.equal(seasonOf(0).name, "봄");
  assert.equal(seasonOf(90 * 1440).name, "여름");
  assert.equal(seasonOf(270 * 1440).name, "겨울");
  assert.equal(seasonOf(360 * 1440).name, "봄", "360일 주기");
});

test("날씨: 전이는 결정적이고 만료·기후 구역 변경에서 다시 굴린다", () => {
  const input = { terrain: "water", lat: 30.3, hour: 10 };
  const first = initialWeather(input, 540, 42);
  assert.ok(first.kind === "clear" || first.kind === "cloudy", "첫날 아침은 맑음/흐림");
  assert.deepEqual(initialWeather(input, 540, 42), first, "같은 시드 같은 하늘");
  // 만료 전에는 그대로, 만료되면 새 구간이 잡힌다
  const before = advanceWeather(first, input, first.untilGameMin - 1);
  assert.equal(before.changed, false);
  assert.equal(before.state, first);
  const after = advanceWeather(first, input, first.untilGameMin + 1);
  assert.ok(after.state.untilGameMin > first.untilGameMin, "새 날씨 구간");
  assert.equal(after.state.seed, first.seed + 1);
  assert.deepEqual(advanceWeather(first, input, first.untilGameMin + 1), after,
    "전이도 결정적 (세이브/로드 재현)");
  // 기후 구역을 넘으면 맞지 않는 날씨(밀림의 눈)는 반드시 바뀐다
  const snowy = { kind: "snow" as const, intensity: 0.8, sinceGameMin: 540,
    untilGameMin: 540 + 600, seed: 7, regionKey: weatherRegionKey({ terrain: "snow", lat: 47 }) };
  const moved = advanceWeather(snowy, { terrain: "jungle", lat: 22.5, hour: 10 }, 600);
  assert.notEqual(moved.state.kind, "snow", "밀림에서는 눈이 그친다");
  assert.equal(moved.state.regionKey, weatherRegionKey({ terrain: "jungle", lat: 22.5 }));
  // 굴림 분포: 강남에서는 비 계열이 평원보다 자주 나온다 (시드 고정 표본)
  const count = (inp: object) => {
    let wet = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const r = rollWeather("cloudy", inp, 540, weatherRng(seed * 7919));
      if (r.kind === "rain" || r.kind === "storm") wet++;
      assert.ok(WEATHER_KINDS.includes(r.kind));
      assert.ok(r.intensity >= 0.3 && r.intensity <= 1 && r.durationMin >= 60);
    }
    return wet;
  };
  assert.ok(count({ terrain: "water", lat: 30.3, hour: 10 }) >
    count({ terrain: "desert", lat: 38.5, hour: 10 }) + 40, "지역별 강수 빈도 차이");
});

test("날씨: 영향이 시야·이동·소문·NPC 동선 네 축에 닿는다", () => {
  const clear = weatherEffects("clear", 0.5);
  const rain = weatherEffects("rain", 0.9);
  const storm = weatherEffects("storm", 1);
  const fog = weatherEffects("fog", 0.9);
  const snow = weatherEffects("snow", 0.9);
  assert.ok(fog.visibility < storm.visibility && storm.visibility < rain.visibility &&
    rain.visibility < clear.visibility, "시야: 안개<폭우<비<맑음");
  assert.ok(fog.fogDensityFactor > rain.fogDensityFactor, "안개 밀도");
  assert.ok(snow.moveFactor < rain.moveFactor && rain.moveFactor < 1, "이동: 눈길이 가장 느리다");
  assert.ok(storm.dashFactor > storm.moveFactor, "경공은 덜 받는다");
  assert.ok(storm.rumorRangeFactor < rain.rumorRangeFactor &&
    storm.rumorProbFactor < clear.rumorProbFactor, "소문 전파 감쇠");
  assert.ok(fog.witnessFactor < rain.witnessFactor, "목격 범위 감쇠");
  assert.ok(rain.lanternFactor > 1.2 && storm.sunFactor < 0.45, "등롱 상향·태양 감쇠");
  assert.equal(rain.precip, "rain"); assert.equal(snow.precip, "snow");
  assert.equal(clear.precip, "none");
  // NPC 동선: 궂은 날 여가/밤나들이는 집으로, 밤 직업은 그대로
  assert.equal(shelterActivity("leisure", "resident", rain), "home");
  assert.equal(shelterActivity("nightlife", "resident_night", storm), "home");
  assert.equal(shelterActivity("nightlife", "sapa", storm), "nightlife");
  assert.equal(shelterActivity("work", "merchant", storm), "work");
  assert.equal(shelterActivity("leisure", "resident", clear), "leisure");
  assert.equal(weatherEffects("rain", 0.3).shelter, false, "약한 비는 동선을 안 바꾼다");
});

test("날씨: 소리 연동(빗소리·지붕·천둥)과 세이브 호환", () => {
  const dry = ambientMixFor({ locationKind: "city", zoneKind: "border", hour: 10, npcNear: 18 });
  const wet = ambientMixFor({ locationKind: "city", zoneKind: "border", hour: 10, npcNear: 18,
    weatherKind: "rain", weatherIntensity: 0.9 });
  assert.equal(dry.rain, 0);
  assert.ok(wet.rain > 0.7 && wet.market < dry.market && wet.birds < dry.birds,
    "비 오면 빗소리 주인공, 시장·새소리 감쇠");
  const innRain = ambientMixFor({ locationKind: "city", facility: "inn", hour: 21,
    weatherKind: "storm", weatherIntensity: 1 });
  const innDry = ambientMixFor({ locationKind: "city", facility: "inn", hour: 21 });
  assert.ok(innRain.rain > 0.3 && innRain.rain < wet.rain, "실내는 지붕 빗소리");
  assert.ok(innRain.inn >= innDry.inn, "비를 피해 객잔이 붐빈다");
  assert.ok(sfxSpec("thunder") && sfxSpec("thunder")!.durationSec > 1.5, "천둥 스펙");
  // 세이브: weather 없음(구버전) 통과, 있으면 모양 검증, 깨진 값은 sanitize에서 탈락
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100, energy: 100,
      gold: 30, standing: 15, credit: 20, heat: 0, disguised: false,
      accusationCount: 0, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  const w = initialWeather({ terrain: "water", lat: 30.3 }, 600, 5);
  assert.equal(validateGameSave(base).ok, true, "구버전(weather 없음) 통과");
  assert.equal(validateGameSave({ ...base, weather: w }).ok, true);
  assert.equal(validateGameSave({ ...base, weather: { kind: 3 } }).ok, false);
  assert.deepEqual(sanitizeWeather(w), w);
  assert.equal(sanitizeWeather({ ...w, kind: "hail" }), null, "모르는 날씨는 탈락");
  assert.equal(sanitizeWeather(null), null);
  assert.ok(weatherLine(w, 600).includes("봄"), "HUD 날씨+계절");
});


test("마교 서열전: 사다리 8인·바로 위 서열만 도전·자격 판정", () => {
  assert.equal(MAGYO_LADDER.length, 8);
  const ranks = MAGYO_LADDER.map((r) => r.rank);
  assert.deepEqual(ranks, [20, 17, 14, 11, 8, 5, 3, 2], "서열 사다리");
  // 강한 상대일수록 체력·피해가 크다 (성장 체감)
  for (let i = 1; i < MAGYO_LADDER.length; i++) {
    assert.ok(MAGYO_LADDER[i].maxHp > MAGYO_LADDER[i - 1].maxHp);
    assert.ok(MAGYO_LADDER[i].dmg >= MAGYO_LADDER[i - 1].dmg);
  }
  const st = emptyMagyoState();
  assert.equal(st.playerRank, 24, "신입 서열");
  assert.equal(magyoNextOpponent(st)?.npcId, "magyo_hq_npc3", "첫 상대는 교도");
  const ctx = { isMember: true, atHub: true, gameMin: 600, duelActive: false, playerHp: 100 };
  assert.equal(magyoChallengeEligibility(st, "magyo_hq_npc3", ctx).ok, true);
  // 순서 건너뛰기·비소속·본산 밖·체력 부족은 막힌다
  assert.equal(magyoChallengeEligibility(st, "magyo_hq_npc1", ctx).ok, false);
  assert.match(magyoChallengeEligibility(st, "magyo_hq_npc1", ctx).reason, /순서를 지켜라/);
  assert.equal(magyoChallengeEligibility(st, "magyo_hq_npc3",
    { ...ctx, isMember: false }).ok, false);
  assert.equal(magyoChallengeEligibility(st, "magyo_hq_npc3",
    { ...ctx, atHub: false }).ok, false);
  assert.equal(magyoChallengeEligibility(st, "magyo_hq_npc3",
    { ...ctx, playerHp: 5 }).ok, false);
  assert.equal(magyoRankTitle(2), "좌호법급");
  assert.equal(magyoSupplyDiscount(24), 0);
  assert.equal(magyoSupplyDiscount(11), 0.5);
  assert.equal(magyoSupplyDiscount(5), 1, "호법급은 배급 무료");
});

test("마교 서열전: 승리하면 자리 맞바꿈+보상+원한, 패배하면 빼앗기고 쿨다운", () => {
  const st = emptyMagyoState();
  const win = resolveMagyoDuel(st, "magyo_hq_npc3", true, "challenge", 600);
  assert.equal(win.rankBefore, 24);
  assert.equal(win.rankAfter, 20, "교도 서열을 빼앗는다");
  assert.equal(win.state.opponentRanks["magyo_hq_npc3"], 24, "상대는 내 자리로");
  assert.ok(win.contribution > 0 && win.gold > 0 && win.grudge > 0,
    "공헌·금화·상대 원한");
  assert.ok(win.standing < 0, "마교 서열 상승은 악명으로 남는다");
  assert.equal(win.state.nextIncomingAt, 600 + 2 * 1440, "하극상 예약");
  assert.equal(magyoNextOpponent(win.state)?.rank, 17, "다음 상대는 혈수객");
  // 원본 상태는 불변
  assert.equal(st.playerRank, 24);
  // 패배: 서열 유지, 공헌·금화 상실, 재도전 쿨다운 12시간
  const lose = resolveMagyoDuel(st, "magyo_hq_npc3", false, "challenge", 600);
  assert.equal(lose.rankAfter, 24);
  assert.ok(lose.contribution < 0 && lose.gold < 0 && lose.grudge > 0);
  const ctx = { isMember: true, atHub: true, duelActive: false, playerHp: 100 };
  assert.equal(magyoChallengeEligibility(lose.state, "magyo_hq_npc3",
    { ...ctx, gameMin: 600 + 60 }).ok, false, "쿨다운 중 재도전 불가");
  assert.equal(magyoChallengeEligibility(lose.state, "magyo_hq_npc3",
    { ...ctx, gameMin: 600 + 12 * 60 }).ok, true, "12시간 뒤 재도전 가능");
  // 사다리 끝까지 오르면 교주 다음 서열, 이정표 아이템 보상
  let cur = st;
  for (const rung of MAGYO_LADDER)
    cur = resolveMagyoDuel(cur, rung.npcId, true, "challenge", 600).state;
  assert.equal(cur.playerRank, 2);
  assert.equal(magyoNextOpponent(cur), null, "더 오를 서열이 없다");
  const top = resolveMagyoDuel(
    { ...st, playerRank: 3 }, "magyo_hq_npc1", true, "challenge", 600);
  assert.equal(top.itemId, "spirit_herb", "호법급 이정표 보상");
});

test("마교 하극상: 원한 깊은 후보 우선, 방어 승패·거부 대가", () => {
  let st = resolveMagyoDuel(emptyMagyoState(), "magyo_hq_npc3", true,
    "challenge", 600).state; // 서열 20위, 교도는 24위로 밀려남
  st = resolveMagyoDuel(st, "magyo_rank_bloodhand", true, "challenge", 700).state;
  assert.equal(st.playerRank, 17);
  // 원한이 깊은 교도(24위)가 가까운 혈수객(20위)보다 먼저 노린다
  const cand = magyoIncomingCandidate(st, { magyo_hq_npc3: 30 });
  assert.equal(cand?.npcId, "magyo_hq_npc3", "원한 우선 하극상 후보");
  assert.equal(magyoIncomingCandidate(st, {})?.npcId, "magyo_rank_bloodhand",
    "원한이 없으면 가장 가까운 아래 서열");
  // 방어 승리: 서열 유지 + 보상
  const issued = issueMagyoChallenge(st, "magyo_rank_bloodhand", 800);
  assert.equal(issued.pendingChallenge?.expiresAtGameMin, 800 + 1440);
  const defWin = resolveMagyoDuel(issued, "magyo_rank_bloodhand", true,
    "defense", 900);
  assert.equal(defWin.rankAfter, 17);
  assert.equal(defWin.state.pendingChallenge, null);
  assert.ok(defWin.contribution > 0);
  // 방어 패배: 서열 맞바꿈 강등 + 재도전 쿨다운 (하극상 되갚기 루프)
  const defLose = resolveMagyoDuel(issued, "magyo_rank_bloodhand", false,
    "defense", 900);
  assert.equal(defLose.rankAfter, 20, "자리를 빼앗긴다");
  assert.equal(defLose.state.opponentRanks["magyo_rank_bloodhand"], 17);
  assert.equal(magyoNextOpponent(defLose.state)?.npcId, "magyo_rank_bloodhand",
    "빼앗긴 상대가 바로 위 서열 — 되갚을 수 있다");
  // 거부/기한 초과: 싸우지 않고 서열을 내준다
  const forfeit = forfeitMagyoChallenge(issued, 900)!;
  assert.equal(forfeit.rankAfter, 20);
  assert.ok(forfeit.contribution < 0 && forfeit.credit < 0);
  assert.equal(forfeitMagyoChallenge(st, 900), null, "도전장 없으면 무효");
});

test("마교 교내 의뢰: 날짜 순환·순찰/전언/경계 진행·세이브 호환", () => {
  assert.notEqual(magyoErrandOffer(0), magyoErrandOffer(1), "매일 다른 의뢰");
  assert.equal(magyoErrandOffer(3), magyoErrandOffer(0), "3일 순환");
  // 순찰: 지점 3곳을 모두 돌아야 보고 가능
  let patrol = startMagyoErrand("patrol", 0);
  assert.equal(patrol.targets.length, 3);
  patrol = magyoErrandStep(patrol, "gate").errand;
  assert.equal(patrol.ready, false);
  patrol = magyoErrandStep(patrol, "gate").errand; // 중복은 진행 없음
  assert.equal(patrol.done.length, 1);
  patrol = magyoErrandStep(patrol, "mid").errand;
  patrol = magyoErrandStep(patrol, "arena").errand;
  assert.equal(patrol.ready, true);
  // 전언: 대상 3인 결정적 선택
  const msg = startMagyoErrand("message", 1);
  assert.equal(msg.targets.length, 3);
  assert.deepEqual(startMagyoErrand("message", 1).targets, msg.targets);
  assert.equal(magyoErrandStep(msg, "magyo_hq_npc2").advanced,
    msg.targets.includes("magyo_hq_npc2"), "대상 아닌 NPC는 진행 없음");
  // 산문 경계: 자리에 있을 때만 쌓인다
  let guard = startMagyoErrand("gate_guard", 2);
  guard = magyoErrandGuardTick(guard, 10, false).errand;
  assert.equal(guard.guardSec, 0, "자리를 비우면 안 쌓인다");
  guard = magyoErrandGuardTick(guard, 10, true).errand;
  assert.equal(guard.ready, false);
  guard = magyoErrandGuardTick(guard, 10, true).errand;
  assert.equal(guard.ready, true);
  // 세이브 정리: 구버전/깨진 값은 기본값, 모르는 상대는 탈락
  assert.deepEqual(sanitizeMagyoState(undefined), emptyMagyoState());
  assert.deepEqual(sanitizeMagyoState("깨짐"), emptyMagyoState());
  const dirty = sanitizeMagyoState({ playerRank: 11,
    opponentRanks: { magyo_hq_npc3: 24, unknown_npc: 1 },
    pendingChallenge: { npcId: "unknown_npc", issuedAtGameMin: 0, expiresAtGameMin: 1 },
    errand: { kind: "patrol", day: 0, done: ["gate", "nowhere"], ready: false } });
  assert.equal(dirty.playerRank, 11);
  assert.equal(dirty.opponentRanks["magyo_hq_npc3"], 24);
  assert.equal(dirty.pendingChallenge, null, "모르는 도전자는 탈락");
  assert.deepEqual(dirty.errand?.done, ["gate"]);
  // 세이브 검증: magyo 없음(구버전) 통과, 있으면 모양 검증
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "magyo",
    locationId: "magyo_hq", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 9.14, z: -19.6 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: -20, credit: 0, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(magyo 없음) 통과");
  assert.equal(validateGameSave({ ...base, magyo: emptyMagyoState() }).ok, true);
  assert.equal(validateGameSave({ ...base, magyo: { playerRank: "x" } }).ok, false);
  assert.equal(validateGameSave({ ...base, magyo: [] }).ok, false);
});

// ---------- 범죄 동사 확장 + 현상금 (spec-review 8번) ----------
import { CRIME_DEFS, CRIME_TYPES, addCrimeToBounty, applyBountySettle,
  bountyHunterDue, bountyHunterWarning, bountyPosterLine, bountySettleQuote,
  bountyTier, crimeCreditLoss, crimeStandingLoss, decayBounty, emptyBounty,
  extortionDecision, extortionDemand, hunterDecision, hunterProfile,
  pickpocketChance, pickpocketLoot, rescheduleHunter, sanitizeBounty,
  shopliftChance } from "../src/core/crime.ts";

test("범죄 정의: 9종 전부 목격/흔적/조사/현상금 수치가 있다", () => {
  assert.equal(CRIME_TYPES.length, 9);
  for (const crime of CRIME_TYPES) {
    const def = CRIME_DEFS[crime];
    assert.ok(def.name && def.heat > 0 && def.standingLoss > 0, crime);
    assert.ok(def.severity > 0 && def.severity <= 1, crime);
    assert.ok(investigationDays(crime, 0) >= 3, crime);
    assert.ok(investigationDays(crime, 1) <= 14, crime);
    assert.ok(def.bountyPoints > 0, crime);
  }
  // 심각도 순서: 살인 > 협박/폭행 > 절도 계열 > 난동
  assert.ok(CRIME_DEFS.KILLING.severity > CRIME_DEFS.EXTORTION.severity);
  assert.ok(CRIME_DEFS.EXTORTION.severity > CRIME_DEFS.PICKPOCKET.severity);
  assert.ok(CRIME_DEFS.KILLING.bountyPoints > CRIME_DEFS.ASSAULT.bountyPoints);
});

test("범죄 진영 차이: 정파 평판 가중, 사파 신용, 마교 완화", () => {
  assert.ok(crimeStandingLoss("THEFT", "jeongpa") >
    crimeStandingLoss("THEFT", "nangin"));
  assert.ok(crimeStandingLoss("THEFT", "magyo") <
    crimeStandingLoss("THEFT", "nangin"));
  assert.ok(crimeCreditLoss("PICKPOCKET", "sapa") >
    crimeCreditLoss("PICKPOCKET", "nangin"), "사파는 절도가 들키면 신용 타격");
  assert.equal(crimeCreditLoss("ASSAULT", "sapa"),
    crimeCreditLoss("ASSAULT", "nangin"), "폭행은 신용 추가 타격 없음");
  // 실제 커밋에도 반영된다: 같은 절도, 정파가 더 깎인다
  const losses = (["jeongpa", "magyo"] as const).map((faction) => {
    const s = createWorld(faction);
    const before = s.player.reputation.standing;
    commitCrime(s, "THEFT");
    return before - s.player.reputation.standing;
  });
  assert.ok(losses[0] > losses[1]);
});

test("현상금: 목격 범죄가 쌓이면 게시되고, 무목격은 지목 전까지 안 붙는다", () => {
  const s = createWorld("nangin");
  commitCrime(s, "THEFT"); // 목격 (객잔 주인)
  assert.ok(s.bounty.amount > 0);
  assert.equal(bountyTier(s.bounty.amount), 0, "아직 게시 문턱 아래");
  commitCrime(s, "EXTORTION", { victimId: "merchant_01" });
  assert.ok(bountyTier(s.bounty.amount) >= 1, "누적되면 게시된다");
  assert.ok(s.bounty.postedAtGameMin !== null);
  assert.ok(s.bounty.hunterDueGameMin !== null, "추격자 일정이 잡힌다");
  assert.match(bountyPosterLine(s.bounty), /현상수배|수배/);
  // 아무도 못 본 범죄는 현상금이 안 붙는다
  const s2 = createWorld("nangin");
  s2.player.position = { x: 500, y: 0, z: 500 };
  commitCrime(s2, "KILLING");
  assert.equal(s2.bounty.amount, 0);
  // 마교 본산 안 범죄는 무시된다
  const b = emptyBounty();
  const ignored = addCrimeToBounty(b, "KILLING",
    { faction: "magyo", hubFaction: "magyo", gameMin: 0 });
  assert.equal(ignored.ignored, true);
  assert.equal(b.amount, 0);
});

test("현상금: 추격자 예고→도래, 식음, 재일정", () => {
  const b = emptyBounty();
  addCrimeToBounty(b, "KILLING", { faction: "nangin", gameMin: 0 });
  assert.equal(bountyTier(b.amount), 2, "살인 한 건이면 2단계 현상수배");
  assert.ok(b.hunterDueGameMin !== null);
  assert.equal(bountyHunterWarning(b, 0), false, "아직 예고 아님");
  assert.equal(bountyHunterDue(b, 0), false);
  const due = b.hunterDueGameMin!;
  assert.equal(bountyHunterWarning(b, due - 24 * 60), true, "하루 전 예고");
  assert.equal(bountyHunterWarning(b, due), false, "예고는 한 번만");
  assert.equal(bountyHunterDue(b, due), true);
  // 최근 범죄 하루 안에는 식지 않고, 그 뒤로는 천천히 식는다
  decayBounty(b, GAME_MIN_PER_DAY, { gameMin: 60 });
  assert.equal(b.amount, 160);
  decayBounty(b, GAME_MIN_PER_DAY * 10,
    { gameMin: GAME_MIN_PER_DAY * 2, disguised: true });
  assert.ok(b.amount < 160, "위장 은둔하면 빨리 식는다");
  // 문턱 아래로 식으면 게시가 내려간다
  const b2 = emptyBounty();
  addCrimeToBounty(b2, "ASSAULT", { faction: "nangin", gameMin: 0 });
  assert.equal(bountyTier(b2.amount), 1);
  decayBounty(b2, GAME_MIN_PER_DAY * 30, { gameMin: GAME_MIN_PER_DAY * 2 });
  assert.equal(bountyTier(b2.amount), 0);
  assert.equal(b2.hunterDueGameMin, null);
  // 물러난 뒤 재일정
  const b3 = emptyBounty();
  addCrimeToBounty(b3, "KILLING", { faction: "nangin", gameMin: 0 });
  rescheduleHunter(b3, 1000);
  assert.ok(b3.hunterDueGameMin! > 1000);
  assert.equal(hunterProfile(3).count, 2);
  assert.ok(hunterProfile(3).hp > hunterProfile(1).hp);
});

test("현상금 변제/자수: 전액·일부·진영별 대가", () => {
  const mk = () => {
    const b = emptyBounty();
    addCrimeToBounty(b, "KILLING", { faction: "nangin", gameMin: 0 });
    return b; // 160냥
  };
  const pay = bountySettleQuote(mk(), 500, "pay", "nangin");
  assert.equal(pay.cleared, true);
  assert.equal(pay.cost, 160);
  const partial = bountySettleQuote(mk(), 60, "pay", "nangin");
  assert.equal(partial.cleared, false);
  assert.equal(partial.remaining, 100);
  assert.equal(bountySettleQuote(mk(), 0, "pay", "nangin").ok, false);
  assert.equal(bountySettleQuote(emptyBounty(), 500, "pay", "nangin").ok, false);
  // 자수: 벌금 60% + 투옥 시간, 정파는 속죄·사파는 신용 하락·마교는 경멸
  const sur = bountySettleQuote(mk(), 500, "surrender", "jeongpa");
  assert.equal(sur.cost, 96);
  assert.ok(sur.timeSkipMin > 0);
  assert.ok(sur.standingDelta > 0);
  assert.ok(bountySettleQuote(mk(), 500, "surrender", "sapa").creditDelta < 0);
  assert.ok(bountySettleQuote(mk(), 500, "surrender", "magyo").standingDelta < 0);
  assert.ok(bountySettleQuote(mk(), 500, "pay", "sapa").creditDelta > 0,
    "사파는 돈으로 무마하면 신용을 지킨다");
  const b = mk();
  applyBountySettle(b, bountySettleQuote(b, 500, "pay", "nangin"), "pay");
  assert.equal(b.amount, 0);
  assert.deepEqual(b.crimes, {});
  assert.equal(b.paidTotal, 160);
});

test("범죄 시도 판정: 소매치기/상점 절도 확률과 전리품", () => {
  const cautious = personalityFor("x", "merchant");
  const careless = { ...cautious, caution: 0.05, bravery: 0.05 };
  assert.ok(pickpocketChance({ victim: careless }) >
    pickpocketChance({ victim: cautious }), "신중한 피해자는 어렵다");
  assert.ok(pickpocketChance({ victim: cautious, disguised: true, night: true }) >
    pickpocketChance({ victim: cautious }), "위장+밤이면 쉽다");
  assert.ok(pickpocketChance({ victim: cautious, victimAlert: true }) <
    pickpocketChance({ victim: cautious }), "경계 중인 상대는 어렵다");
  assert.ok(pickpocketChance({ victim: cautious, playerStanding: -90 }) <
    pickpocketChance({ victim: cautious }), "마두는 얼굴이 알려졌다");
  assert.ok(pickpocketLoot("merchant", 0.5) > pickpocketLoot("beggar", 0.5));
  assert.ok(shopliftChance({ ownerPresent: false }) >
    shopliftChance({ ownerPresent: true, ownerDistance: 2 }),
    "주인이 가까우면 어렵다");
  assert.ok(shopliftChance({ ownerPresent: true, ownerDistance: 10 }) >
    shopliftChance({ ownerPresent: true, ownerDistance: 2 }));
});

test("협박 반응: 겁 많은 상인은 굴복하고, 강한 무림인은 굴복하지 않는다", () => {
  const timidMerchant = { ...personalityFor("m", "merchant"),
    bravery: 0.05, timidity: 0.95, greed: 0.9, honor: 0.05, caution: 0.8 };
  const weak = extortionDecision({
    victim: timidMerchant, victimPower: 4, playerPower: 22,
    playerStanding: -40, playerCredit: 10,
    demand: extortionDemand("merchant"), victimGold: 90, witnessed: true,
  });
  assert.equal(weak.action, "negotiate");
  assert.ok(weak.pays > 0 && weak.pays <= extortionDemand("merchant"));
  const braveMartial = { ...personalityFor("w", "martial"),
    bravery: 0.95, timidity: 0.05, honor: 0.95, greed: 0.05 };
  const strong = extortionDecision({
    victim: braveMartial, victimPower: 26, playerPower: 10,
    playerStanding: 10, playerCredit: 10,
    demand: 18, victimGold: 35, witnessed: true, homeGround: true,
  });
  assert.notEqual(strong.action, "negotiate");
  assert.equal(strong.pays, 0);
});

test("추격자 판단: 탐욕으로 덤비고, 압도적으로 강하면 뇌물/물러남", () => {
  const base = { seedKey: "hunter_1", tier: 2, amount: 180,
    playerStanding: -50, playerCredit: 10, playerGold: 200 };
  const bold = hunterDecision({ ...base, selfPower: 20, playerPower: 12 });
  assert.ok(["attack", "call_help", "demand"].includes(bold.action),
    `유리하면 덤빈다: ${bold.action}`);
  assert.equal(bold.bribe, 54);
  const weak = hunterDecision({ ...base, selfPower: 6, playerPower: 40 });
  assert.ok(!["attack", "call_help"].includes(weak.action),
    `압도당하면 덤비지 않는다: ${weak.action}`);
});

test("현상금 세이브: 왕복·구버전 호환·깨진 값 정리", () => {
  const s = createWorld("nangin");
  commitCrime(s, "EXTORTION", { victimId: "merchant_01" });
  commitCrime(s, "ASSAULT", { victimId: "merchant_01" });
  assert.ok(bountyTier(s.bounty.amount) >= 1);
  const restored = deserialize(serialize(s));
  assert.deepEqual(restored.bounty, s.bounty);
  // 구버전 코어 세이브(bounty 없음)
  const raw = JSON.parse(serialize(s));
  delete raw.bounty;
  assert.deepEqual(deserialize(JSON.stringify(raw)).bounty, emptyBounty());
  assert.deepEqual(sanitizeBounty(undefined), emptyBounty());
  assert.deepEqual(sanitizeBounty("깨짐"), emptyBounty());
  const dirty = sanitizeBounty({ amount: 180,
    crimes: { THEFT: 2, NOPE: 9 }, hunterDueGameMin: "x" });
  assert.equal(dirty.amount, 180);
  assert.deepEqual(dirty.crimes, { THEFT: 2 });
  assert.equal(dirty.hunterDueGameMin, null);
  // 게임 세이브 검증: bounty 없음(구버전) 통과, 깨진 모양 거부
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(bounty 없음) 통과");
  const b = emptyBounty();
  addCrimeToBounty(b, "KILLING", { faction: "nangin", gameMin: 0 });
  assert.equal(validateGameSave({ ...base, bounty: b }).ok, true);
  assert.equal(validateGameSave({ ...base, bounty: { amount: "x" } }).ok, false);
  assert.equal(validateGameSave({ ...base, bounty: [] }).ok, false);
});

// ---------- 강 확장·배 운항·수적 (spec-review 18번) ----------
import { nearestRiver } from "../src/core/geography.ts";
import { BOAT_DECK, advanceVoyage, boatFare, boatGameMinutes, boatSpeed,
  bridgePoints, clampToDeck, createVoyage, decidePirateAction, deckToWorld,
  onDeck, pirateEncounterChance, pirateHideoutPoint, portAtHub, portById,
  riverAtWorld, riverRoute, riverRoutesFrom, sanitizeVoyage,
  voyageRemainingMeters, worldToDeck } from "../src/core/river.ts";
import { readFileSync } from "node:fs";

test("강 확장: 주요 강 폭·항행·위험도와 나루터 데이터 (JSON=코어)", () => {
  const json = JSON.parse(readFileSync(new URL("../data/geography.json", import.meta.url), "utf8"));
  assert.deepEqual(json.rivers, GEOGRAPHY.rivers);
  assert.deepEqual(json.ports, GEOGRAPHY.ports);
  const byId = Object.fromEntries(GEOGRAPHY.rivers.map((r) => [r.id, r]));
  assert.ok(byId.janggang.widthMeters >= 60, "장강은 큰 배가 다닐 만큼 넓다");
  assert.ok(byId.huanghe.widthMeters >= 50);
  assert.ok(byId.minjiang && byId.grand_canal, "민강·대운하 신설");
  for (const r of GEOGRAPHY.rivers) {
    assert.ok(r.widthMeters >= 26 && r.navigable, `${r.name} 항행 가능 폭`);
    assert.ok(r.danger >= 0 && r.danger <= 1);
  }
  // 2026-12-28: 양주·남경·무한·중경 4개 도시가 늘며 나루터도 9→13곳으로 늘었다.
  assert.equal(GEOGRAPHY.ports.length, 13);
  for (const p of GEOGRAPHY.ports) {
    assert.ok(byId[p.riverId], `${p.name} 강 연결`);
    assert.equal(portAtHub(p.hubId)?.id, p.id);
  }
});

test("강 지형 판정: 폭 안은 물, 둑 너머는 아니고 강 이름이 나온다", () => {
  const suro = worldFromLonLat(116.0, 30.5); // 수로채 = 장강 위
  const at = riverAtWorld(suro.x, suro.z);
  assert.equal(at.riverId, "janggang");
  assert.ok(at.inWater && at.nearBank);
  const far = riverAtWorld(suro.x, suro.z - 300);
  assert.ok(!far.inWater, "강에서 멀면 물이 아니다");
  assert.equal(terrainAt(116.0, 30.5).terrain, "water");
  assert.equal(terrainAt(116.0, 30.5).riverName, "장강");
  assert.equal(terrainAt(120.15, 30.27).terrain, "water", "항주 운하");
  assert.equal(nearestRiver(108.94, 34.34).river.id, "wei", "서안은 위수");
});

test("다리: 길이 강을 건너는 지점에 강폭만큼의 다리가 선다", async () => {
  const { WORLD_ROUTES } = await import("../src/core/worldmap.ts");
  const { hubWorldPos } = await import("../src/core/geography.ts");
  const bridges = bridgePoints(WORLD_ROUTES, hubWorldPos);
  assert.ok(bridges.length >= 4, `다리 ${bridges.length}곳`);
  for (const b of bridges) {
    assert.ok(b.widthMeters >= 26);
    const at = riverAtWorld(b.x, b.z);
    assert.ok(at.inWater, `${b.riverName} 다리는 강 위에 있다`);
  }
  assert.ok(bridges.some((b) => b.riverId === "janggang"));
});

test("수로 그래프: 모든 나루터 쌍이 배로 이어진다", () => {
  for (const from of GEOGRAPHY.ports) {
    const routes = riverRoutesFrom(from.id);
    assert.equal(routes.length, GEOGRAPHY.ports.length - 1, `${from.name} 출발 항로`);
    for (const r of routes) {
      assert.ok(r.distanceMeters > 0 && r.waypoints.length >= 2);
      assert.ok(r.downstreamRatio >= 0 && r.downstreamRatio <= 1);
      // 항로 웨이포인트는 강 위/둑 근처를 지난다 (합류 지점 제외 여유)
      const mid = r.waypoints[Math.floor(r.waypoints.length / 2)];
      assert.ok(riverAtWorld(mid.x, mid.z).nearBank, `${from.id}→${r.toPortId} 중간점 물가`);
    }
  }
  const hzSz = riverRoute("hangzhou", "suzhou")!;
  const szHz = riverRoute("suzhou", "hangzhou")!;
  assert.ok(hzSz.downstreamRatio < szHz.downstreamRatio, "항주→소주는 상류, 반대는 하류");
  assert.ok(boatSpeed(szHz) > boatSpeed(hzSz), "하류가 빠르다");
  assert.ok(boatGameMinutes(hzSz) > boatGameMinutes(szHz), "상류는 게임 시간도 오래 걸린다");
});

test("운임: 거리 비례, 수로채 식구 반값, 신용 할인, 최소 운임", () => {
  const short = riverRoute("hangzhou", "suzhou")!;
  const long = riverRoute("xian", "chengdu")!;
  assert.ok(boatFare(long) > boatFare(short));
  assert.ok(boatFare(short, { surochaeMember: true }) <= boatFare(short) / 2 + 1);
  assert.ok(boatFare(long, { credit: 60 }) < boatFare(long));
  assert.ok(boatFare(short) >= 5);
});

test("항해 전진: 웨이포인트를 따라 도착하고 overshoot하지 않는다", () => {
  const route = riverRoute("hangzhou", "suzhou")!;
  const v = createVoyage(route, boatFare(route), 0);
  let guard = 0, gameMin = 0;
  while (v.state === "sailing" && guard++ < 10000) {
    const adv = advanceVoyage(v, 0.5);
    gameMin += adv.gameMinutes;
    assert.ok(v.traveledMeters <= route.distanceMeters + 1e-6);
  }
  assert.equal(v.state, "arrived");
  assert.ok(Math.abs(v.traveledMeters - route.distanceMeters) < 0.01);
  assert.equal(voyageRemainingMeters(v), 0);
  assert.ok(gameMin > 0, "항해 중 게임 시간이 흐른다");
  const dest = portById("suzhou")!;
  const dw = worldFromLonLat(dest.lon, dest.lat);
  assert.ok(Math.hypot(v.worldX - dw.x, v.worldZ - dw.z) < 1, "소주 나루터 도착");
});

test("갑판: 변환 왕복과 난간 클램프", () => {
  const route = riverRoute("suzhou", "hangzhou")!;
  const v = createVoyage(route, 10, 0);
  const w = deckToWorld(v, 1.5, 4);
  const d = worldToDeck(v, w.x, w.z);
  assert.ok(Math.abs(d.side - 1.5) < 1e-9 && Math.abs(d.forward - 4) < 1e-9);
  assert.ok(onDeck(v, w.x, w.z));
  const c = clampToDeck(99, -99);
  assert.ok(c.side <= BOAT_DECK.width / 2 && c.forward >= -BOAT_DECK.length / 2);
  // 객선은 사람 키에 비해 작아 보이지 않게 큰 배다 (2026-12-28 확대)
  assert.ok(BOAT_DECK.length >= 24 && BOAT_DECK.width >= 8,
    `갑판 ${BOAT_DECK.length}×${BOAT_DECK.width}m`);
  // 격퇴 뒤 선택 메뉴 없이 저장된 항해는 재개 선택이 복원된다
  const halted = sanitizeVoyage({ ...v, state: "halted", pendingChoice: null,
    pirate: { state: "resolved", tollGold: 25, hideoutX: 0, hideoutZ: 0,
      members: [{ hp: 0, maxHp: 80, down: true, chief: true }] } });
  assert.equal(halted?.pendingChoice, "chase_hideout");
});

const pirateBase = {
  piratePower: 20, targetPower: 15, greed: 0.7, bravery: 0.5,
  timidity: 0.4, caution: 0.4, cargoValue: 0.6, playerStanding: 15,
  playerCredit: 20, surochaeMember: false, sapaFaction: false,
  night: false, escapeChance: 0.9, membersDownRatio: 0, hpRatio: 1,
};
test("수적 유틸리티 AI: 우세+탐욕은 통행료, 열세+악명은 도망, 식구는 무시", () => {
  assert.equal(decidePirateAction(pirateBase).action, "demand_toll");
  assert.equal(decidePirateAction({ ...pirateBase,
    piratePower: 6, targetPower: 30, playerStanding: -80, timidity: 0.8 }).action, "flee");
  assert.equal(decidePirateAction({ ...pirateBase,
    surochaeMember: true }).action, "ignore");
  assert.equal(decidePirateAction({ ...pirateBase,
    piratePower: 40, targetPower: 8, bravery: 0.95, greed: 0.2,
    caution: 0.05, night: true }).action, "attack");
  // 전투에서 밀리면(쓰러진 비율·체력) 도망/항복 쪽으로 기운다
  const losing = decidePirateAction({ ...pirateBase,
    membersDownRatio: 0.67, hpRatio: 0.3 });
  assert.ok(["flee", "ignore"].includes(losing.action), `밀리면 ${losing.action}`);
  assert.ok(decidePirateAction(pirateBase).tollGold > 0);
});

test("수적 조우 확률: 수로채 식구 0, 밤·위험한 강에서 증가, 신용으로 감소", () => {
  assert.equal(pirateEncounterChance({ riverDanger: 0.55, night: true,
    surochaeMember: true }), 0);
  const day = pirateEncounterChance({ riverDanger: 0.55, night: false });
  const night = pirateEncounterChance({ riverDanger: 0.55, night: true });
  const calm = pirateEncounterChance({ riverDanger: 0.2, night: false });
  assert.ok(night > day && day > calm);
  assert.ok(pirateEncounterChance({ riverDanger: 0.55, night: false, credit: 60 }) < day);
  const hideout = pirateHideoutPoint(0, 0, () => 0.5);
  assert.ok(Number.isFinite(hideout.x) && Number.isFinite(hideout.z));
});

test("항해 세이브: 왕복·구버전 호환·깨진 값 정리", () => {
  const route = riverRoute("kaifeng", "surochae")!;
  const v = createVoyage(route, boatFare(route), 600);
  advanceVoyage(v, 3);
  const restored = sanitizeVoyage(JSON.parse(JSON.stringify(v)));
  assert.ok(restored);
  assert.equal(restored!.toPortId, "surochae");
  assert.ok(Math.abs(restored!.worldX - v.worldX) < 1e-9);
  assert.equal(sanitizeVoyage(undefined), null, "구버전(없음)은 항해 없음");
  assert.equal(sanitizeVoyage("깨짐"), null);
  assert.equal(sanitizeVoyage({ ...v, toPortId: "없는나루" }), null);
  assert.equal(sanitizeVoyage({ ...v, state: "arrived" }), null);
  const halted = sanitizeVoyage({ ...v, state: "halted", pirate: null });
  assert.equal(halted!.state, "sailing", "수적 없는 halted는 항해로 복구");
  // 게임 세이브 검증: boatVoyage 없음(구버전) 통과, 깨진 모양 거부
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(boatVoyage 없음) 통과");
  assert.equal(validateGameSave({ ...base, boatVoyage: v }).ok, true);
  assert.equal(validateGameSave({ ...base, boatVoyage: { worldX: "x" } }).ok, false);
  assert.equal(validateGameSave({ ...base, riverHideouts: [] }).ok, false);
});

import { HORSE_BREEDS, buyHorse, canCallHorse, collectRecoveredHorse,
  createOwnedHorse, feedHorse, horseLevel, horseMaxStamina, horsePresent,
  horseRansom, horseSellPrice, horseSpeed, horseStatusLine,
  horseStockForHubKind, horseTheftChancePerHour, horseTravelMinPerMeter,
  injureHorse, recordRiding, recoverHorse, renameHorse, restHorse,
  retrieveHorse, rollHorseTheft, sanitizeOwnedHorse, searchHorse, sellHorse,
  setHorseMode, stableHorse, treatHorse } from "../src/core/horse.ts";

test("말 소유: 품종별 가격·속도·지구력, 이름 붙이기, 되팔기와 대여 구분", () => {
  // 품종: 비쌀수록 빠르고 지구력이 크다. 대완마는 큰 도시·세외에서만
  const sorted = [...HORSE_BREEDS].sort((a, b) => a.price - b.price);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i].speed > sorted[i - 1].speed);
    assert.ok(sorted[i].stamina > sorted[i - 1].stamina);
  }
  assert.equal(horseStockForHubKind("city").length, 3);
  assert.equal(horseStockForHubKind("village").length, 2);
  assert.ok(!horseStockForHubKind("sect").some((b) => b.id === "dayuan"));
  // 구매: 돈 부족/이미 소유 실패, 대여 중이면 대여 말은 돌아간다
  const s = createWorld("nangin");
  s.player.gold = 100;
  step(s, [{ type: "BUY_HORSE", breedId: "native", name: "흑풍" }]);
  assert.equal(s.player.ownedHorse, null, "돈 부족이면 못 산다");
  s.player.gold = 500;
  s.player.horseRented = true;
  step(s, [{ type: "BUY_HORSE", breedId: "zhongyuan", name: "흑풍" }]);
  assert.equal(s.player.ownedHorse?.name, "흑풍");
  assert.equal(s.player.horseRented, false, "대여 말은 역참으로");
  assert.equal(s.player.mounted, true, "사자마자 타고 출발");
  assert.equal(s.player.gold, 500 - 340);
  assert.equal(buyHorse(s.player, "native", "백설", 0).ok, false,
    "한 마리만 소유 (먼저 팔아야 한다)");
  // 이름 바꾸기: 공백 정리·길이 제한, 빈 이름 거부
  assert.equal(renameHorse(s.player.ownedHorse!, "  질풍  "), true);
  assert.equal(s.player.ownedHorse!.name, "질풍");
  assert.equal(renameHorse(s.player.ownedHorse!, "   "), false);
  // 소유 말이 곁에 있으면 대여 대신 내 말을 타고, 반납해도 소유 말은 남는다
  s.player.mounted = false;
  assert.equal(rentHorse(s), true);
  assert.equal(s.player.horseRented, false, "대여료 없이 내 말 탑승");
  returnHorse(s);
  assert.ok(s.player.ownedHorse, "소유 말은 반납 대상이 아니다");
  // 되팔기: 산 값보다 싸고, 숙련이 오르면 값이 오른다
  const price0 = horseSellPrice(s.player.ownedHorse!);
  assert.ok(price0 < 340 && price0 > 100);
  recordRiding(s.player.ownedHorse!, 6000);
  assert.ok(horseSellPrice(s.player.ownedHorse!) > price0);
  const gold0 = s.player.gold;
  step(s, [{ type: "SELL_HORSE" }]);
  assert.equal(s.player.ownedHorse, null);
  assert.ok(s.player.gold > gold0);
  assert.equal(setMounted(s, true), false, "말이 없으면 못 탄다");
});

test("말 육성: 탄 거리로 숙련·속도 상승, 지구력 소모와 여물·휴식·치료", () => {
  const h = createOwnedHorse("native", "묵린", 0)!;
  const speed0 = horseSpeed(h);
  assert.ok(speed0 < 14.3, "토종말은 대여 말보다 조금 느리다");
  // 5km 기승: 숙련 단계 상승 + 속도/최대 지구력 상승, 지구력은 소모된다
  const ev = recordRiding(h, 5000);
  assert.equal(ev.leveledUp, true);
  assert.ok(horseLevel(h) >= 2);
  assert.ok(horseMaxStamina(h) > 70);
  h.stamina = horseMaxStamina(h);
  assert.ok(horseSpeed(h) > speed0, "숙련이 오르면 빨라진다");
  // 지구력 탈진: 지치면 느려지되 도보보다는 빠르다
  h.stamina = 0;
  assert.ok(horseSpeed(h) > 5.5 && horseSpeed(h) < speed0);
  const ev2 = recordRiding(createOwnedHorse("dayuan", "천리", 0)!, 99999);
  assert.equal(ev2.exhausted, true);
  // 여물: 지구력 회복 + 숙련 소량
  const xp0 = h.xp;
  feedHorse(h, 1000);
  assert.ok(h.stamina > 0 && h.xp > xp0);
  // 휴식: 마구간 > 기다리기 > 따라오기, 타고 있으면 회복 없음
  const rest = (mode: "follow" | "wait" | "stabled", mounted = false) => {
    const x = createOwnedHorse("zhongyuan", "청풍", 0)!;
    x.stamina = 0; setHorseMode(x, mode,
      mode === "wait" ? { scope: "hangzhou", x: 0, z: 0 } : null,
      mode === "stabled" ? "hangzhou" : null);
    restHorse(x, 120, 0, mounted);
    return x.stamina;
  };
  assert.ok(rest("stabled") > rest("wait"));
  assert.ok(rest("wait") > rest("follow"));
  assert.equal(rest("stabled", true), 0, "타고 있으면 안 쉰다");
  // 다침/치료: 컨디션이 떨어지면 느려지고, 치료로 회복
  const wallet = { gold: 100, ownedHorse: h, horseRented: false, mounted: false };
  h.stamina = horseMaxStamina(h);
  const healthySpeed = horseSpeed(h);
  injureHorse(h);
  assert.ok(h.condition < 100 && horseSpeed(h) < healthySpeed);
  assert.equal(treatHorse(wallet).ok, true);
  assert.equal(h.condition, 100);
  assert.equal(treatHorse(wallet).ok, false, "건강하면 치료 불필요");
  // 여정 시간: 빠른 말일수록 같은 거리를 적은 게임 시간에 간다
  assert.ok(horseTravelMinPerMeter(16) < horseTravelMinPerMeter(14.3));
  assert.equal(horseTravelMinPerMeter(14.3), 1, "대여 말 속도는 GAME_MIN_PER_METER.horse");
  assert.ok(horseStatusLine(h).includes("묵린"));
  assert.equal(horseStatusLine(null), "소유 말 없음");
});

test("말 운용·도난: 따라오기/기다리기/마구간/탁송, 도둑과 수소문 회수, 세이브", () => {
  const wallet = { gold: 500, ownedHorse: createOwnedHorse("zhongyuan", "운룡", 0),
    horseRented: false, mounted: false };
  const h = wallet.ownedHorse!;
  // 기다리기: 같은 범위에서만 부를 수 있다
  setHorseMode(h, "wait", { scope: "hangzhou", x: 10, z: 10 });
  assert.equal(canCallHorse(h, "hangzhou"), true);
  assert.equal(canCallHorse(h, "suzhou"), false);
  assert.equal(horsePresent(h), true);
  // 마구간 맡기기/찾기, 다른 거점이면 탁송비
  setHorseMode(h, "follow");
  assert.equal(stableHorse(wallet, "hangzhou").ok, true);
  assert.equal(horsePresent(h), false);
  const gold0 = wallet.gold;
  assert.equal(retrieveHorse(wallet, "hangzhou").ok, true);
  assert.equal(wallet.gold, gold0, "같은 거점 찾기는 무료");
  stableHorse(wallet, "hangzhou");
  const moved = retrieveHorse(wallet, "suzhou");
  assert.equal(moved.ok, true);
  assert.equal(moved.transported, true);
  assert.ok(wallet.gold < gold0 - 5, "탁송비를 냈다");
  // 도난: 위험한 곳에 기다리게 두고 멀리 떨어졌을 때만 굴린다
  setHorseMode(h, "wait", { scope: "hangzhou", x: -90, z: 18 });
  assert.equal(horseTheftChancePerHour(h, false, 100), 0, "안전한 곳은 안 훔친다");
  assert.equal(horseTheftChancePerHour(h, true, 10), 0, "가까이 있으면 안 훔친다");
  assert.ok(horseTheftChancePerHour(h, true, 100) > 0);
  assert.equal(rollHorseTheft(h, 0.999, true, 100, 60, 1000, "hangzhou"), false);
  assert.equal(rollHorseTheft(h, 0, true, 100, 60, 1000, "hangzhou"), true);
  assert.ok(h.lost && h.lost.kind === "stolen");
  assert.equal(sellHorse(wallet).ok, false, "도난 중에는 못 판다");
  // 회수: 수소문 전에는 못 찾고, 평판 압박은 협객급부터, 몸값은 즉시
  assert.equal(recoverHorse(wallet, "ransom",
    { standing: 0, credit: 0, gameMin: 1000, hubId: "hangzhou" }).ok, false);
  assert.equal(searchHorse(wallet).ok, true);
  assert.equal(recoverHorse(wallet, "pressure",
    { standing: 10, credit: 10, gameMin: 1000, hubId: "hangzhou" }).ok, false,
    "이름값이 모자라면 압박이 안 통한다");
  assert.equal(recoverHorse(wallet, "pressure",
    { standing: 50, credit: 10, gameMin: 1000, hubId: "hangzhou" }).ok, true);
  assert.equal(collectRecoveredHorse(h, 1000 + 100, "hangzhou"), false,
    "하루가 지나야 돌아온다");
  assert.equal(collectRecoveredHorse(h, 1000 + 1440, "hangzhou"), true);
  assert.equal(h.lost, null);
  assert.equal(h.mode, "stabled", "돌아온 말은 마구간에 있다");
  // 몸값 경로
  setHorseMode(h, "wait", { scope: "hangzhou", x: -90, z: 18 });
  rollHorseTheft(h, 0, true, 100, 60, 3000, "hangzhou");
  searchHorse(wallet);
  const ransom = horseRansom(h);
  const gold1 = wallet.gold;
  assert.equal(recoverHorse(wallet, "ransom",
    { standing: 0, credit: 0, gameMin: 3000, hubId: "suzhou" }).ok, true);
  assert.equal(wallet.gold, gold1 - ransom);
  assert.equal(h.stabledAt, "suzhou");
  // 세이브: 왕복·구버전(소유 말 없음) 호환·깨진 값 정리
  const restored = sanitizeOwnedHorse(JSON.parse(JSON.stringify(h)));
  assert.equal(restored?.name, "운룡");
  assert.equal(sanitizeOwnedHorse(undefined), null, "구버전은 소유 말 없음");
  assert.equal(sanitizeOwnedHorse({ breedId: "없는품종" }), null);
  assert.equal(sanitizeOwnedHorse({ breedId: "native", stamina: 9999,
    condition: -5, mode: "stabled" })?.mode, "follow",
    "맡긴 거점 없는 stabled는 따라오기로 복구");
  const s = createWorld("nangin");
  s.player.ownedHorse = h;
  const round = deserialize(serialize(s));
  assert.equal(round.player.ownedHorse?.name, "운룡");
  const old = JSON.parse(serialize(createWorld("nangin")));
  delete old.player.ownedHorse;
  assert.equal(deserialize(JSON.stringify(old)).player.ownedHorse, null);
  // 게임 세이브 검증: horse.owned 없음(구버전) 통과, 깨진 모양 거부
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(horse.owned 없음) 통과");
  assert.equal(validateGameSave({ ...base,
    horse: { rented: false, mounted: false, owned: h } }).ok, true);
  assert.equal(validateGameSave({ ...base,
    horse: { rented: false, mounted: false, owned: { breedId: 3 } } }).ok, false);
});

import { STORY_BRANCHES, STORY_CHARACTERS, STORY_STAGES, acceptAct1,
  act2ConditionMet, chooseBranch, completeRecoveryFight, emptyStoryState,
  guInfoChoice, meetJeok, recoveryPlan, relationLabel, resolveAct1,
  sanitizeStoryState, storyCharsAtHub, storyEpilogueLine,
  storyObjectiveHubId } from "../src/core/story.ts";
import type { StoryBranch, StoryState } from "../src/core/story.ts";

const storyCtx = (over: Record<string, unknown> = {}) => ({
  faction: "nangin", sectFaction: null, gold: 200, standing: 15,
  credit: 20, gameMin: 600, ...over,
});
function storyToChoice(guChoice: "pay" | "promise" | "credit" | "threaten" = "pay",
    ctx = storyCtx()): StoryState {
  let s = acceptAct1(emptyStoryState(), true).state;
  s = guInfoChoice(s, guChoice, ctx).state;
  s = meetJeok(s).state;
  return s;
}
function storyToDispose(branch: StoryBranch, ctx = storyCtx(),
    guChoice: "pay" | "promise" | "credit" | "threaten" = "pay"): StoryState {
  let s = chooseBranch(storyToChoice(guChoice, ctx), branch, ctx).state;
  s = completeRecoveryFight(s).state;
  return s;
}

test("주이야기 1막: 인물 3명·단계 목적지·거점별 등장 인물", () => {
  assert.equal(STORY_CHARACTERS.length, 3);
  assert.deepEqual(STORY_CHARACTERS.map((c) => c.faction),
    ["jeongpa", "sapa", "magyo"], "정·사·마 인물 아크");
  assert.equal(new Set(STORY_CHARACTERS.map((c) => c.npcId)).size, 3);
  for (const c of STORY_CHARACTERS) assert.ok(c.arc.length > 20, `${c.name} 사연`);
  const s0 = emptyStoryState();
  assert.equal(storyObjectiveHubId(s0), "inn_village");
  assert.deepEqual(storyCharsAtHub(s0, "inn_village").map((c) => c.id), ["seol"]);
  assert.deepEqual(storyCharsAtHub(s0, "hangzhou"), []);
  const s1 = acceptAct1(s0, true).state;
  assert.equal(s1.stage, 1);
  assert.equal(storyObjectiveHubId(s1), "luoyang");
  assert.deepEqual(storyCharsAtHub(s1, "luoyang").map((c) => c.id), ["gu"]);
  const s3 = storyToChoice();
  assert.equal(s3.stage, 3);
  assert.deepEqual(storyCharsAtHub(s3, "kaifeng").map((c) => c.id),
    ["seol", "gu", "jeok"], "선택 단계에 세 사람 집결");
  // 거절해도 다시 받을 수 있고 관계만 한 번 깎인다
  const refused = acceptAct1(s0, false);
  assert.equal(refused.state.stage, 0);
  assert.equal(refused.state.relations.seol, -2);
  assert.equal(acceptAct1(refused.state, false).state.relations.seol, -2,
    "반복 거절로 관계가 계속 깎이지 않는다");
  assert.equal(acceptAct1(refused.state, true).state.stage, 1);
  assert.equal(STORY_STAGES.length, 7);
});

test("주이야기 1막: 구무진 정보 해법마다 관계·신용·빚이 갈린다", () => {
  const s1 = acceptAct1(emptyStoryState(), true).state;
  const pay = guInfoChoice(s1, "pay", storyCtx({ gold: 100 }));
  assert.equal(pay.gold, -30); assert.equal(pay.credit, 2);
  assert.equal(pay.state.relations.gu, 12);
  assert.equal(pay.state.flags.guDebt, undefined);
  assert.equal(guInfoChoice(s1, "pay", storyCtx({ gold: 10 })).ok, false,
    "금화 부족이면 정보 거래 불가");
  const promise = guInfoChoice(s1, "promise", storyCtx({ gold: 0 }));
  assert.equal(promise.state.flags.guDebt, true);
  assert.equal(promise.state.relations.gu, 4);
  assert.equal(guInfoChoice(s1, "credit", storyCtx({ credit: 20 })).ok, false,
    "신용 부족이면 외상 불가");
  const credit = guInfoChoice(s1, "credit", storyCtx({ credit: 40 }));
  assert.equal(credit.state.flags.guDebt, true);
  assert.equal(credit.state.relations.gu, 8);
  const threaten = guInfoChoice(s1, "threaten", storyCtx());
  assert.equal(threaten.state.relations.gu, -15);
  assert.equal(threaten.credit, -6); assert.equal(threaten.standing, -3);
  assert.equal(threaten.ledger[0].kind, "grudge");
  // 단계가 아니면 거래 불가
  assert.equal(guInfoChoice(emptyStoryState(), "pay", storyCtx()).ok, false);
});

test("주이야기 1막: 진영 선택 분기 — 같은 편/원수 편/낭인/홀로", () => {
  const s3 = storyToChoice();
  // 정파 소속이 정파식: 관계 가산 + 공헌
  const match = chooseBranch(s3, "orthodox",
    storyCtx({ faction: "jeongpa", sectFaction: "jeongpa" }));
  assert.equal(match.state.branch, "orthodox");
  assert.equal(match.state.stage, 4);
  assert.equal(match.contribution, 15);
  assert.ok(match.state.relations.seol >= 25, `설연화 관계 ${match.state.relations.seol}`);
  assert.ok(match.state.relations.jeok < 0, "적소천 관계 하락");
  // 정파가 마교 편: 평판 대가 + 내 진영 원한 + 적소천 은혜 장부
  const hostile = chooseBranch(s3, "magyo",
    storyCtx({ faction: "jeongpa", sectFaction: "jeongpa" }));
  assert.equal(hostile.standing, -8);
  assert.equal(hostile.factionGrudges.jeongpa, 15);
  assert.equal(hostile.ledger[0].kind, "gratitude");
  // 마교가 정파 편: 신용 대가
  const hostile2 = chooseBranch(s3, "orthodox", storyCtx({ faction: "magyo" }));
  assert.equal(hostile2.credit, -6);
  assert.equal(hostile2.factionGrudges.magyo, 15);
  // 낭인은 대가 없이 고르고 신용이 오른다
  const nangin = chooseBranch(s3, "sapa", storyCtx({ faction: "nangin" }));
  assert.equal(nangin.credit, 2); assert.equal(nangin.standing, 0);
  assert.deepEqual(nangin.factionGrudges, {});
  // 홀로: 살수가 가장 많고 신용 보상
  const alone = chooseBranch(s3, "independent", storyCtx());
  assert.equal(alone.credit, 3);
  assert.equal(STORY_BRANCHES.independent.foeCount, 3);
  assert.ok(STORY_BRANCHES.magyo.foeCount < STORY_BRANCHES.orthodox.foeCount,
    "마교식 기습은 살수가 적다");
  assert.equal(relationLabel(35), "신뢰");
  assert.equal(relationLabel(-35), "원수");
});

test("주이야기 1막: 회수 해법과 처분에 따라 결말·다음 막 조건이 갈린다", () => {
  // 사파 뒷거래: 전투 없이 회수, 다른 해법은 매수 불가
  const sapa4 = chooseBranch(storyToChoice(), "sapa", storyCtx()).state;
  const buyout = recoveryPlan(sapa4, "buyout", storyCtx({ gold: 100 }));
  assert.equal(buyout.state.stage, 5); assert.equal(buyout.gold, -80);
  assert.equal(recoveryPlan(sapa4, "buyout", storyCtx({ gold: 10 })).ok, false);
  const ortho4 = chooseBranch(storyToChoice(), "orthodox", storyCtx()).state;
  assert.equal(recoveryPlan(ortho4, "buyout", storyCtx()).ok, false);
  // 정파식 약속 이행: 평판·관계·은원·2막 조건(평판 20)
  const ortho = resolveAct1(storyToDispose("orthodox"), "honor",
    storyCtx({ faction: "jeongpa", sectFaction: "jeongpa" }));
  assert.equal(ortho.state.stage, 6);
  assert.equal(ortho.standing, 12); assert.equal(ortho.contribution, 20);
  assert.ok(ortho.state.relations.seol >= 30);
  assert.ok(ortho.ledger.some((e) => e.kind === "gratitude" &&
    e.subject === "story_seol_yeonhwa"));
  assert.equal(ortho.state.act2Unlock?.route, "맹주령 공개");
  assert.equal(act2ConditionMet(ortho.state.act2Unlock,
    { standing: 19, credit: 100 }), false);
  assert.equal(act2ConditionMet(ortho.state.act2Unlock,
    { standing: 20, credit: 0 }), true);
  // 마교식: 평판 하락·정파 원한·2막 조건(악명)
  const magyo = resolveAct1(storyToDispose("magyo"), "honor",
    storyCtx({ faction: "magyo", sectFaction: "magyo" }));
  assert.equal(magyo.standing, -12);
  assert.equal(magyo.factionGrudges.jeongpa, 20);
  assert.equal(magyo.state.act2Unlock?.requires.maxStanding, -10);
  // 사파식: 금화·신용, 설연화 원한
  const sapa = resolveAct1(storyToDispose("sapa"), "honor", storyCtx());
  assert.equal(sapa.gold, 120); assert.equal(sapa.credit, 10);
  assert.ok(sapa.state.relations.gu >= 30);
  assert.ok(sapa.state.relations.seol < 0);
  // 배신: 어느 해법이든 금화 대신 신용·관계·원한, 2막은 추적
  const betray = resolveAct1(storyToDispose("orthodox"), "betray", storyCtx());
  assert.equal(betray.gold, 150); assert.equal(betray.credit, -15);
  assert.ok(betray.state.relations.seol <= -10);
  assert.ok(betray.ledger.some((e) => e.kind === "grudge" && e.amount >= 25));
  assert.equal(betray.state.act2Unlock?.route, "추적받는 자");
  assert.equal(betray.state.act2Unlock?.antagonistId, "seol");
  // 구무진 빚 정산: 약속 해법이면 1막 끝에 갚거나 신용이 깎인다
  const debtPaid = resolveAct1(
    storyToDispose("independent", storyCtx(), "promise"), "honor",
    storyCtx({ gold: 100 }));
  assert.equal(debtPaid.gold, 40 - 40, "보상 40 - 빚 40");
  const debtUnpaid = resolveAct1(
    storyToDispose("independent", storyCtx(), "promise"), "honor",
    storyCtx({ gold: 10 }));
  assert.ok(debtUnpaid.credit < 8, "빚 미납 신용 하락");
  assert.ok(storyEpilogueLine(ortho.state, "seol")?.includes("설연화"));
  assert.ok(storyEpilogueLine(betray.state, "seol")?.includes("패를 챙겨"));
});

test("주이야기 1막 세이브: 왕복·구버전 호환·깨진 값 정리", () => {
  const done = resolveAct1(storyToDispose("sapa"), "honor", storyCtx()).state;
  const round = sanitizeStoryState(JSON.parse(JSON.stringify(done)));
  assert.equal(round.stage, 6);
  assert.equal(round.branch, "sapa");
  assert.equal(round.disposition, "honor");
  assert.equal(round.relations.gu, done.relations.gu);
  assert.equal(round.act2Unlock?.route, "암시장 장부",
    "다음 막 조건은 결과에서 재계산");
  assert.equal(sanitizeStoryState(undefined).stage, 0, "구버전은 새 1막");
  assert.equal(sanitizeStoryState(null).stage, 0);
  assert.equal(sanitizeStoryState({ stage: 99 }).stage, 0, "범위 밖 단계는 초기화");
  assert.equal(sanitizeStoryState({ stage: 4 }).stage, 3,
    "분기 없이 회수 단계면 선택 단계로 복구");
  assert.equal(sanitizeStoryState({ stage: 6, branch: "sapa" }).stage, 5,
    "처분 없는 완료는 처분 단계로 복구");
  assert.equal(sanitizeStoryState({ stage: 2, relations: { seol: 999 } })
    .relations.seol, 100, "관계 클램프");
  // 게임 세이브 검증: story 없음(구버전) 통과, 깨진 모양 거부
  const base = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 600, faction: "nangin",
    locationId: "hangzhou", gameMin: 600, timeScale: 6, debt: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null, quests: {},
    cityQuests: {}, questCooldowns: {}, questSeed: 1, visited: [], npcPersist: {},
    innPersist: null, roadEvents: [], roadEventSeq: 0, eventSeq: 0,
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전(story 없음) 통과");
  assert.equal(validateGameSave({ ...base, story: done }).ok, true);
  assert.equal(validateGameSave({ ...base, story: { stage: "셋" } }).ok, false);
  assert.equal(validateGameSave({ ...base, story: 42 }).ok, false);
});

// ---------- 전리품 드롭/줍기 (2026-12-27 피드백 전환) ----------
import { lootDropFor, lootPickupCrime, sanitizeLootDrops } from "../src/core/crime.ts";

test("전리품: 악당·상인은 두둑하고 거지는 거의 없으며 아이템 확률이 갈린다", () => {
  const villain = lootDropFor({ role: "sapa", villain: true }, 0.5, 0.1);
  assert.ok(villain.gold >= 15, `악당 금화 ${villain.gold}`);
  assert.ok(villain.itemId, "악당은 실전 물건을 떨어뜨린다");
  const merchant = lootDropFor({ job: "merchant" }, 0.5, 0.1);
  assert.ok(merchant.gold > villain.gold, "상인 지갑이 더 두둑하다");
  assert.ok(["silk_bolt", "jade_token", "book", "wound_powder"]
    .includes(merchant.itemId!), "상인은 값나가는 물건");
  const beggar = lootDropFor({ job: "beggar" }, 0.5, 0.99);
  assert.ok(beggar.gold <= 2 && !beggar.itemId, "거지는 거의 없다");
  const master = lootDropFor({ role: "martial", maxHp: 200 }, 0.5, 0.99);
  const novice = lootDropFor({ role: "martial", maxHp: 60 }, 0.5, 0.99);
  assert.ok(master.gold > novice.gold, "고수급은 지갑도 두둑하다");
  assert.equal(lootDropFor({ role: "commoner" }, 0.5, 0.99).itemId, null,
    "확률 밖이면 아이템 없음");
});

test("전리품 줍기: 악당 전리품은 정당, 무고한 사람의 물건은 절도", () => {
  assert.equal(lootPickupCrime(true), null);
  assert.equal(lootPickupCrime(false), "THEFT");
  const drops = sanitizeLootDrops([
    { id: "a", hubId: "hangzhou", x: 1, z: 2, gold: 20, itemId: "jerky",
      sourceName: "왈패", villain: true, expiresGameMin: 5000 },
    { id: "b", hubId: "hangzhou", gold: 5, expiresGameMin: 100 }, // 만료
    { id: "c", gold: "많이", expiresGameMin: 5000 }, // 깨짐
    "쓰레기",
  ], 1000);
  assert.equal(drops.length, 1);
  assert.equal(drops[0].gold, 20);
  assert.deepEqual(sanitizeLootDrops(undefined, 0), [], "구버전은 빈 목록");
});

// ---------- 무장/비무장·구역별 단속 (2026-12-27 지시) ----------
import { armedAllowance, armedWarnStep, emptyArmedWarn, guardDensity,
  isGuardNpc } from "../src/core/armed.ts";

test("무장 허용: 야외·사파 영역·사파 거점은 자유, 정파 구역은 단속", () => {
  const base = { armed: true, inHub: true, hubFaction: "neutral",
    zoneKind: "orthodox", standing: 15 };
  assert.equal(armedAllowance({ ...base, armed: false }).level, "free");
  assert.equal(armedAllowance({ ...base, inHub: false }).level, "free",
    "야외 무장은 자연스럽다");
  assert.equal(armedAllowance({ ...base, zoneKind: "alley" }).level, "free",
    "사파 영역은 단속 없음");
  assert.equal(armedAllowance({ ...base, hubFaction: "sapa" }).level,
    "tolerated", "사파 거점은 약하게");
  assert.equal(armedAllowance({ ...base, hubFaction: "magyo" }).level,
    "tolerated");
  const orthodox = armedAllowance(base);
  assert.equal(orthodox.level, "warn");
  assert.ok(orthodox.graceSec < armedAllowance(
    { ...base, zoneKind: "border" }).graceSec, "정파 구역 유예가 가장 짧다");
});

test("무장 허용: 본거지 소속·지위·평판이 허용 범위를 넓힌다", () => {
  const base = { armed: true, inHub: true, hubFaction: "jeongpa",
    zoneKind: "orthodox", standing: 15 };
  assert.equal(armedAllowance({ ...base, isSectHomeMember: true,
    sectRank: 1 }).level, "free", "본거지 소속원은 허용");
  assert.equal(armedAllowance({ ...base, isSectHomeMember: true,
    sectRank: 0 }).level, "tolerated", "외문제자는 봐준다");
  assert.equal(armedAllowance({ ...base, standing: 50 }).level, "tolerated",
    "협객 명성은 눈감아 준다");
  const villain = armedAllowance({ ...base, standing: -40 });
  assert.equal(villain.level, "strict");
  assert.ok(villain.graceSec < armedAllowance(base).graceSec,
    "마두는 유예가 짧다");
  assert.ok(armedAllowance({ ...base, sectRank: 3 }).graceSec >
    armedAllowance(base).graceSec, "문파 지위가 있으면 예우");
});

test("무장 단속: 경고→유예→공격, 해제하면 풀리고 치안 담당 없으면 경고도 없다", () => {
  const ctx = { armed: true, inHub: true, hubFaction: "neutral",
    zoneKind: "orthodox", standing: 15 };
  const st = emptyArmedWarn();
  assert.equal(armedWarnStep(st, ctx, false, 1), null, "보는 이 없으면 경고 없음");
  assert.equal(armedWarnStep(st, ctx, true, 0.1), "warn");
  assert.equal(armedWarnStep(st, ctx, true, 3), null, "유예 중");
  assert.equal(armedWarnStep(st, ctx, true, 4), "hostile", "유예 초과 시 공격");
  assert.equal(armedWarnStep(st, { ...ctx, armed: false }, true, 0.1),
    "cleared", "무장 해제하면 풀린다");
  assert.equal(st.hostile, false);
  // 사파 영역에서는 경고 자체가 없다
  const st2 = emptyArmedWarn();
  assert.equal(armedWarnStep(st2, { ...ctx, zoneKind: "alley" }, true, 10),
    null);
});

test("치안 담당 밀도: 사파 영역 0, 정파 구역 최고 (구역 성격 차등)", () => {
  assert.equal(guardDensity("alley"), 0);
  assert.ok(guardDensity("orthodox") > guardDensity("market"));
  assert.ok(guardDensity("market") > guardDensity("alley"));
  assert.ok(guardDensity("orthodox", "sapa") < guardDensity("orthodox"));
  assert.equal(isGuardNpc({ job: "patrol" }, false), true);
  assert.equal(isGuardNpc({ role: "hero" }, false), true);
  assert.equal(isGuardNpc({ role: "martial" }, false), false,
    "일반 무인은 치안 담당이 아니다");
  assert.equal(isGuardNpc({ role: "martial" }, true), true,
    "본거지 무인은 치안 담당");
  assert.equal(isGuardNpc({ role: "sapa", job: "merchant" }, false), false);
});

// ---------- 공식 대결 면제 (2026-12-27 서열전 적대 버그) ----------
import { isSanctionedDuelHit } from "../src/core/hostility.ts";

test("공식 대결: 상대 타격만 면제, 구경꾼·대결 없음은 범죄 경로 유지", () => {
  assert.equal(isSanctionedDuelHit("magyo_rank_bloodhand",
    "magyo_rank_bloodhand"), true, "서열전 상대 타격은 범죄 아님");
  assert.equal(isSanctionedDuelHit("magyo_rank_bloodhand", "magyo_hq_npc2"),
    false, "구경꾼 타격은 면제 아님");
  assert.equal(isSanctionedDuelHit(null, "magyo_hq_npc2"), false);
  assert.equal(isSanctionedDuelHit(undefined, undefined), false);
});

// ---------- 주이야기 2막 / 동승·NPC 사건 (2026-12-27 자율 개선) ----------
import { STORY_ACT2_ROUTES, act2ClueChoice, act2ConfrontationPlan,
  completeAct2Fight, resolveAct2, startAct2, storyAct2RouteDef,
  storyAct2RouteId, storyObjectiveText } from "../src/core/story.ts";
import { applyTrendDelta, createWorldNews, decayFactionTrends,
  emptyFactionTrends, factionTrendLine, newsArrivalGameMin, resolveNpcClash,
  rideFare, rideGameMinutes, sanitizeFactionTrends,
  sanitizeWorldNews } from "../src/core/road-events.ts";

function act1Done(branch: StoryBranch, disposition: "honor" | "betray") {
  let s = storyToChoice("pay");
  s = chooseBranch(s, branch, storyCtx()).state;
  s = completeRecoveryFight(s).state;
  return resolveAct1(s, disposition, storyCtx()).state;
}

test("주이야기 2막: 다섯 갈래 조건·시작·단서·대결·결단", () => {
  const cases = [
    ["orthodox", "honor", "orthodox", { standing: 25 }],
    ["sapa", "honor", "sapa", { credit: 40 }],
    ["magyo", "honor", "magyo", { standing: -15 }],
    ["independent", "honor", "independent", { credit: 35 }],
    ["orthodox", "betray", "pursuit", { credit: 25 }],
  ] as const;
  for (const [branch, disposition, routeId, ctxOver] of cases) {
    const done = act1Done(branch, disposition);
    assert.equal(storyAct2RouteId(done), routeId, `${branch}/${disposition}`);
    const def = storyAct2RouteDef(done)!;
    assert.equal(def.id, routeId);
    assert.equal(STORY_ACT2_ROUTES[routeId].title, def.title);
    // 조건 미달이면 시작 불가
    const locked = startAct2(done, storyCtx({ standing: 0, credit: 0 }));
    assert.equal(locked.state.act2Stage, 0, `${routeId} 조건 잠금`);
    let s = startAct2(done, storyCtx(ctxOver)).state;
    assert.equal(s.act, 2); assert.equal(s.act2Stage, 1);
    assert.equal(storyObjectiveHubId(s), def.clueHubId);
    assert.ok(storyObjectiveText(s).length > 10, "2막 목표 문구");
    const clue = act2ClueChoice(s, "ask",
      storyCtx({ ...ctxOver, gold: 200 }));
    s = clue.state;
    assert.equal(s.act2Stage, 2, `${routeId} 단서 후 대결`);
    assert.equal(storyObjectiveHubId(s), "kaifeng");
    assert.deepEqual(storyCharsAtHub(s, "kaifeng").map((c) => c.id).sort(),
      ["gu", "jeok", "seol"], "대결 단계 세 사람 집결");
    if (def.buyoutGold) {
      const bought = act2ConfrontationPlan(s, "buyout",
        storyCtx({ gold: 500 }));
      assert.equal(bought.state.act2Stage, 3, `${routeId} 돈으로 무마`);
      assert.equal(bought.gold, -def.buyoutGold);
    }
    s = completeAct2Fight(s).state;
    assert.equal(s.act2Stage, 3);
    const truth = resolveAct2(s, "truth", storyCtx(ctxOver));
    assert.equal(truth.state.act2Stage, 4);
    assert.equal(truth.state.act2Choice, "truth");
    assert.match(truth.state.act3Condition!, /평판 절댓값 40/);
    const mercy = resolveAct2(s, "mercy", storyCtx(ctxOver));
    assert.equal(mercy.state.act2Choice, "mercy");
    assert.match(mercy.state.act3Condition!, /신용 50/);
    assert.match(storyEpilogueLine(truth.state, def.startCharId)!, /2막/);
    // 세이브 정리: 완료 상태 유지, 깨진 완료는 결단 단계로 복구
    const restored = sanitizeStoryState(JSON.parse(JSON.stringify(truth.state)));
    assert.equal(restored.act2Stage, 4);
    assert.equal(restored.act2Choice, "truth");
    const broken = sanitizeStoryState({ ...truth.state, act2Choice: null });
    assert.equal(broken.act2Stage, 3, "선택 없는 완료는 복구");
  }
  // 추적 갈래: 배신한 상대가 시작 인물
  const betrayedGu = act1Done("sapa", "betray");
  assert.equal(storyAct2RouteDef(betrayedGu)!.startCharId, "gu");
  assert.equal(storyAct2RouteDef(betrayedGu)!.clueCharId, "seol");
});


import { STORY_ACT3_CHOICES, act3ConditionMet, act3FoeCount,
  act3MediationOpen, act3RepLine, act3Support, chooseAct3,
  act3ConfrontationPlan, completeAct3Fight, hearAct3Rep, resolveAct3,
  startAct3, storyAct3AnchorCharId } from "../src/core/story.ts";

function act2Done(branch: StoryBranch, disposition: "honor" | "betray",
    choice: "truth" | "mercy") {
  let s = act1Done(branch, disposition);
  const over = branch === "magyo" && disposition === "honor"
    ? { standing: -20, credit: 60 } : { standing: 45, credit: 60 };
  s = startAct2(s, storyCtx(over)).state;
  s = act2ClueChoice(s, "ask", storyCtx({ ...over, gold: 300 })).state;
  s = completeAct2Fight(s).state;
  return resolveAct2(s, choice, storyCtx(over)).state;
}

test("주이야기 3막 「강호의 판」: 조건·대표 청취·해법·대결·결말", () => {
  const truth = act2Done("orthodox", "honor", "truth");
  // 진실 결단: 평판 절댓값 40 미만이면 잠금, 음수 악명도 열린다
  assert.equal(act3ConditionMet(truth, { standing: 39, credit: 99 }), false);
  assert.equal(act3ConditionMet(truth, { standing: -40, credit: 0 }), true);
  assert.equal(startAct3(truth, storyCtx({ standing: 10 })).ok, false);
  const mercy = act2Done("sapa", "honor", "mercy");
  assert.equal(act3ConditionMet(mercy, { standing: 99, credit: 49 }), false);
  assert.equal(act3ConditionMet(mercy, { standing: 0, credit: 50 }), true);
  assert.equal(storyObjectiveHubId(truth), "inn_village", "소집자 홈 거점");
  let s = startAct3(truth, storyCtx({ standing: 45 })).state;
  assert.equal(s.act, 3); assert.equal(s.act3Stage, 1);
  assert.equal(storyObjectiveHubId(s), "kaifeng");
  assert.deepEqual(storyCharsAtHub(s, "kaifeng").map((c) => c.id),
    ["seol", "gu", "jeok"], "세 대표 개봉 집결");
  assert.match(act3RepLine(s, "seol"), /의리/, "1막 동행 반영");
  s = hearAct3Rep(s, "seol").state;
  assert.equal(s.act3Stage, 1);
  assert.match(storyObjectiveText(s), /구무진·적소천/, "남은 대표 표시");
  s = hearAct3Rep(hearAct3Rep(s, "gu").state, "jeok").state;
  assert.equal(s.act3Stage, 2, "세 대표 청취 후 해법 선택");
  // 지지: 동행했던 설연화(정파)가 가장 높다
  assert.ok(act3Support(s, "jeongpa") > act3Support(s, "magyo"));
  // 다섯 해법 × 두 결말 전부 완주 가능하고 결말 이름이 갈린다
  const endings = new Set<string>();
  for (const choice of Object.keys(STORY_ACT3_CHOICES) as
      (keyof typeof STORY_ACT3_CHOICES)[]) {
    const picked = chooseAct3(s, choice, storyCtx({ credit: 60 }));
    assert.equal(picked.ok, true, `${choice} 선택`);
    assert.equal(picked.state.act3Stage, 3);
    assert.ok(act3FoeCount(picked.state) >= 2);
    if (STORY_ACT3_CHOICES[choice].buyoutGold) {
      const bought = act3ConfrontationPlan(picked.state, "buyout",
        storyCtx({ gold: 500 }));
      assert.equal(bought.state.act3Stage, 4, `${choice} 무마`);
      assert.equal(bought.gold, -STORY_ACT3_CHOICES[choice].buyoutGold);
    }
    const fought = completeAct3Fight(picked.state).state;
    assert.equal(fought.act3Stage, 4);
    for (const final of ["share", "claim"] as const) {
      const end = resolveAct3(fought, final,
        storyCtx({ sectFaction: "jeongpa" }));
      assert.equal(end.state.act3Stage, 5);
      assert.ok(end.state.act3Ending);
      endings.add(end.state.act3Ending!);
      assert.match(end.detail, /청운패.*2막/, "이력 회고");
      assert.match(storyEpilogueLine(end.state, "seol")!, /강호의 판/);
      const restored = sanitizeStoryState(
        JSON.parse(JSON.stringify(end.state)));
      assert.equal(restored.act3Stage, 5, "3막 세이브 복원");
      assert.equal(restored.act3Ending, end.state.act3Ending);
      assert.equal(restored.act, 3);
    }
  }
  assert.equal(endings.size, 10, "해법 5 × 결말 2 = 10종");
  // 문파 소속 공헌: 정파 문파 + 정파 해법, 중재는 절반
  const jeongpaPick = chooseAct3(s, "jeongpa", storyCtx()).state;
  assert.equal(resolveAct3(completeAct3Fight(jeongpaPick).state, "share",
    storyCtx({ sectFaction: "jeongpa" })).contribution, 30);
  const medPick = chooseAct3(s, "mediation", storyCtx({ credit: 60 })).state;
  assert.equal(resolveAct3(completeAct3Fight(medPick).state, "share",
    storyCtx({ sectFaction: "jeongpa" })).contribution, 15);
  // 원수 진영 편들기 대가: 정파 플레이어가 마교 편
  const hostile = chooseAct3(s, "magyo",
    storyCtx({ faction: "jeongpa", sectFaction: "jeongpa" }));
  assert.ok(hostile.standing < 0 && hostile.factionGrudges.jeongpa > 0);
  // 중재 잠금: 신용 낮고 관계 합도 낮으면 불가
  const cold = { ...s, relations: { seol: -50, gu: -50, jeok: -50 } };
  assert.equal(act3MediationOpen(cold, { credit: 10 }), false);
  assert.equal(chooseAct3(cold, "mediation",
    storyCtx({ credit: 10 })).ok, false);
  // 배신 이력: 사죄(진실) 뒤에는 지지 회복, 대가(온정)면 더 낮다
  const betrayTruth = act2Done("sapa", "betray", "truth");
  const betrayMercy = act2Done("sapa", "betray", "mercy");
  assert.ok(act3Support(betrayTruth, "sapa") >
    act3Support(betrayMercy, "sapa"), "배신·결단 반영");
  assert.match(act3RepLine(betrayMercy, "gu"), /대가로 끝낸/);
  assert.equal(storyAct3AnchorCharId(
    { ...s, act3Choice: "magyo" }), "jeok");
  // 구버전/깨진 세이브: 3막 필드 없으면 0, 결단 없는 완료는 복구
  const old = sanitizeStoryState(JSON.parse(JSON.stringify(truth)));
  assert.equal(old.act3Stage, 0); assert.equal(old.act3Choice, null);
  const doneState = resolveAct3(
    completeAct3Fight(chooseAct3(s, "independent", storyCtx()).state).state,
    "claim", storyCtx()).state;
  const broken = sanitizeStoryState({ ...doneState, act3Final: null });
  assert.equal(broken.act3Stage, 4, "결단 없는 완료는 결단 단계로");
  const noChoice = sanitizeStoryState({ ...doneState, act3Choice: null });
  assert.equal(noChoice.act3Stage, 2, "해법 없는 대결 이후는 선택 단계로");
  const premature = sanitizeStoryState(
    { ...truth, act2Stage: 3, act3Stage: 3, act3Choice: "sapa" });
  assert.equal(premature.act3Stage, 0, "2막 미완료면 3막 없음");
});

test("표행 동승·역참 마차 운임과 NPC끼리 사건·소식·동향", () => {
  assert.equal(rideFare("caravan", 800, { escorting: true }), 0, "호위 무료");
  assert.ok(rideFare("carriage", 800) > rideFare("caravan", 800));
  assert.ok(rideFare("carriage", 800, { jeongpaTrend: 80 }) <
    rideFare("carriage", 800), "정파 동향 할인");
  assert.ok(rideGameMinutes("carriage", 800) <
    rideGameMinutes("caravan", 800), "마차가 빠르다");

  const repels = resolveNpcClash({ escortPower: 220, banditPower: 80,
    rand: () => 0.2 });
  assert.equal(repels.outcome, "caravan_repels");
  assert.ok(repels.banditDown >= 1 && repels.trendDelta.jeongpa > 0);
  const looted = resolveNpcClash({ escortPower: 50, banditPower: 160,
    rand: () => 0.9 });
  assert.equal(looted.outcome, "bandits_loot");
  assert.ok(looted.lootGold > 0 && looted.trendDelta.sapa > 0);
  const standoff = resolveNpcClash({ escortPower: 100, banditPower: 105,
    rand: () => 0.55 });
  assert.equal(standoff.outcome, "standoff");
  // 플레이어 도움이 결과를 뒤집는다
  const helped = resolveNpcClash({ escortPower: 60, banditPower: 120,
    playerHelpPower: 140, rand: () => 0.2 });
  assert.equal(helped.outcome, "caravan_repels");

  // 소식은 거리만큼 늦게, 큰 사건일수록 빨리 닿는다
  assert.ok(newsArrivalGameMin(0, 1400, 3) < newsArrivalGameMin(0, 1400, 1));
  const news = createWorldNews("n1", "표행이 털렸다", 100, 700, "hangzhou", 3);
  assert.ok(news.arriveGameMin > 100);
  assert.equal(sanitizeWorldNews([news, { bad: 1 },
    { ...news, id: "old", arriveGameMin: -99999 }], 100).length, 1,
    "깨진·오래된 소식 제거");

  let trends = applyTrendDelta(emptyFactionTrends(), repels.trendDelta);
  assert.ok(trends.jeongpa > 0 && trends.sapa < 0);
  trends = decayFactionTrends(trends, 10);
  assert.ok(Math.abs(trends.jeongpa) < 4, "동향은 식는다");
  assert.deepEqual(sanitizeFactionTrends({ jeongpa: 999, sapa: "x" }),
    { jeongpa: 100, sapa: 0, magyo: 0 });
  assert.match(factionTrendLine(trends), /세력 동향/);
});

test("문파 창설: 이름·진영 문턱·거처 비용·기존 소속 정합", async () => {
  const ps = await import("../src/core/player-sect.ts");
  const base = { hasSect: false, hasPlayerSect: false, gold: 1000,
    standing: 20, credit: 30, name: "청운문", existingNames: ["화산파"],
    faction: "jeongpa" as const, residenceKind: "buy" as const };
  assert.equal(ps.foundingEligibility(base).ok, true);
  assert.equal(ps.foundingEligibility(base).cost, 350, "개파식 50 + 매입 300");
  assert.equal(ps.foundingCost("rent"), 110);
  assert.equal(ps.foundingCost("wild"), 80);
  assert.equal(ps.foundingEligibility({ ...base, hasSect: true }).ok, false,
    "소속이 있으면 창설 불가 (먼저 이탈)");
  assert.equal(ps.foundingEligibility({ ...base, hasPlayerSect: true }).ok, false);
  assert.equal(ps.foundingEligibility({ ...base, name: "화산파" }).ok, false, "기존 문파명 중복");
  assert.equal(ps.foundingEligibility({ ...base, name: "문" }).ok, false, "이름 너무 짧음");
  assert.equal(ps.foundingEligibility({ ...base, gold: 100 }).ok, false, "금화 부족");
  assert.equal(ps.foundingEligibility({ ...base, standing: -20 }).ok, false,
    "정파는 평판 문턱");
  assert.equal(ps.foundingEligibility({ ...base, faction: "sapa", credit: 5 }).ok,
    false, "사파는 신용 문턱");
  assert.equal(ps.foundingEligibility({ ...base, faction: "magyo", standing: 30 }).ok,
    false, "마교 산하는 협객 이름 경계");
  assert.equal(ps.foundingEligibility({ ...base, faction: "neutral",
    standing: -90, credit: 0 }).ok, true, "중립은 문턱 없음");
  assert.equal(ps.playerFactionFor("neutral"), "nangin");
  assert.equal(ps.playerFactionFor("sapa"), "sapa");
  const s = ps.createPlayerSect({ name: "청운문", faction: "jeongpa",
    residence: { kind: "buy", hubId: "hangzhou", buildingSign: "민가",
      facility: "house", x: 1, z: 2, worldX: null, worldZ: null },
    gameMin: 600, standing: 20, credit: 30 });
  assert.equal(s.facilities.kitchen, 1);
  assert.equal(s.facilities.training, 1);
  assert.equal(ps.discipleCap(s), 12);
  assert.equal(ps.dailyUpkeep(s), 8, "매입 6 + 시설 2단계");
});

test("문파 유지비: 제자 수입·연체·제자 이탈·임대 퇴거", async () => {
  const ps = await import("../src/core/player-sect.ts");
  const mk = (kind: "buy" | "rent" | "wild") => ps.createPlayerSect({
    name: "청운문", faction: "sapa",
    residence: { kind, hubId: "hangzhou", buildingSign: "민가",
      facility: "house", x: 0, z: 0, worldX: 10, worldZ: 20 },
    gameMin: 0, standing: 0, credit: 50 });
  // 자금이 있으면 수입이 들어오고 제자가 큰다
  let s = mk("rent");
  s.treasury = 200;
  s = ps.recruitDisciple(s, { id: "n1", name: "주민 갑", role: "commoner", job: "resident" },
    { hubId: "hangzhou", gameMin: 0, loyalty: 60, skill: 50 });
  assert.ok(ps.dailyIncome(s) > 0, "사파 제자 수입");
  const settled = ps.settleUpkeep(s, 1440 * 3 + 100);
  assert.equal(settled.days, 3);
  assert.equal(settled.shortfallDays, 0);
  assert.equal(settled.state.disciples[0].skill, 53, "제자 실력 성장");
  assert.equal(settled.state.lastUpkeepGameMin, 1440 * 3, "하루 미만은 다음 정산으로");
  assert.equal(ps.settleUpkeep(settled.state, 1440 * 3 + 100).days, 0, "같은 날 재정산 없음");
  // 자금이 없으면 연체·평판 하락·충성 하락 끝에 제자가 떠난다
  let broke = mk("buy");
  broke = ps.recruitDisciple(broke, { id: "n2", name: "주민 을", role: "commoner", job: "resident" },
    { hubId: "hangzhou", gameMin: 0, loyalty: 20, skill: 20 });
  const starved = ps.settleUpkeep(broke, 1440 * 3);
  assert.equal(starved.shortfallDays, 3);
  assert.deepEqual(starved.leftDisciples, ["주민 을"]);
  assert.equal(starved.state.disciples.length, 0);
  assert.ok(starved.state.reputation < broke.reputation, "연체 평판 하락");
  // 임대 연체 3일이면 쫓겨나 야외 거처가 된다
  const evicted = ps.settleUpkeep(mk("rent"), 1440 * 3);
  assert.equal(evicted.evicted, true);
  assert.equal(evicted.state.residence.kind, "wild");
  assert.equal(evicted.state.residence.buildingSign, null);
  assert.equal(evicted.state.arrears, 0);
});

test("문파 제자·보관함·시설·의뢰 공헌·세이브 정리", async () => {
  const ps = await import("../src/core/player-sect.ts");
  let s = ps.createPlayerSect({ name: "백호파", faction: "neutral",
    residence: { kind: "wild", hubId: "inn_village", buildingSign: null,
      facility: null, x: 0, z: 0, worldX: 100, worldZ: 200 },
    gameMin: 0, standing: 10, credit: 20 });
  const npc = { id: "res1", name: "객잔 마을 주민", role: "commoner",
    job: "resident", disposition: 60 };
  const elig = ps.recruitEligibility(s, npc, { standing: 10, credit: 20 });
  assert.equal(elig.ok, true);
  assert.ok(elig.loyalty >= 30 && elig.signingCost > 0);
  assert.equal(ps.recruitEligibility(s,
    { id: "inn", name: "객잔 주인", role: "commoner", job: "innkeeper" },
    { standing: 10, credit: 20 }).ok, false, "생업 있는 자는 모집 불가");
  s = ps.recruitDisciple(s, npc, { hubId: "inn_village", gameMin: 0,
    loyalty: elig.loyalty, skill: elig.skill });
  assert.equal(ps.recruitEligibility(s, npc, { standing: 10, credit: 20 }).ok,
    false, "이미 제자");
  // 보관함 정원
  const dep = ps.storageTransfer(s, "dried_ration", 5, "deposit");
  assert.equal(dep.ok, true);
  assert.equal(ps.storageTransfer(dep.state, "dried_ration", 99, "deposit").ok,
    false, "보관함 정원 초과");
  const wd = ps.storageTransfer(dep.state, "dried_ration", 5, "withdraw");
  assert.equal(wd.ok, true);
  assert.equal(ps.storageUsed(wd.state), 0);
  // 시설: 야외는 모닥불 식사+연무 가능, 약방은 확장해야
  assert.equal(ps.facilityBenefit(s, "meal", 0).available, true);
  assert.equal(ps.facilityBenefit(s, "treatment", 0).available, false);
  assert.equal(ps.facilityBenefit(s, "training", 0).available, true);
  const used = ps.markFacilityUsed(s, "meal", 0);
  assert.equal(ps.facilityBenefit(used, "meal", 60).available, false, "하루 1회");
  assert.equal(ps.facilityBenefit(used, "meal", 1440).available, true, "다음 날 다시");
  s.treasury = 500;
  const up = ps.facilityUpgrade(s, "clinic");
  assert.equal(up.ok, true);
  assert.equal(up.state.facilities.clinic, 1);
  assert.equal(ps.facilityUpgrade(up.state, "clinic").ok, false,
    "야외 거처는 시설 최대 1단계");
  // 의뢰 공헌: 본거지 의뢰가 더 크다
  const home = ps.playerSectQuestGain(s,
    { scope: "field", originHubId: "inn_village", rewardStanding: 10 });
  const away = ps.playerSectQuestGain(s,
    { scope: "field", originHubId: "hangzhou", rewardStanding: 10 });
  assert.ok(home.contribution > away.contribution);
  assert.ok(home.reputation > away.reputation);
  // 세이브 정리: 왕복 유지, 깨진 값은 null/걸러냄
  const restored = ps.sanitizePlayerSect(JSON.parse(JSON.stringify(s)),
    { hubIds: ["inn_village"], itemIds: ["dried_ration"] });
  assert.equal(restored?.name, "백호파");
  assert.equal(restored?.disciples.length, 1);
  assert.equal(ps.sanitizePlayerSect(null), null);
  assert.equal(ps.sanitizePlayerSect({ name: "x", faction: "neutral",
    residence: { kind: "wild" } }), null, "깨진 이름 거부");
  const ghost = ps.sanitizePlayerSect({ ...s,
    storage: { ghost_item: 3, dried_ration: 2 },
    disciples: [...s.disciples, s.disciples[0]] },
    { hubIds: ["inn_village"], itemIds: ["dried_ration"] });
  assert.deepEqual(ghost?.storage, { dried_ration: 2 }, "모르는 아이템 제거");
  assert.equal(ghost?.disciples.length, 1, "중복 제자 제거");
  assert.ok(ps.dissolveRefund(s) >= 500, "해산 시 자금 회수");
});

test("마교 접경 거점: 혈운관 전초·황사진 시장 — 길·진영 반응·분타·의뢰", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const worldmap = read("worldmap.json");
  const layouts = read("hub-layouts.json");
  const sectsData = read("sects.json");
  const pool = read("quests.json");
  const { hubWorldPos, hubArrivalRadius, mapLabelTier } =
    await import("../src/core/geography.ts");
  const { baseAlertStage, witnessedCrimeReaction, encounterReaction, isBorderHub } =
    await import("../src/core/hostility.ts");
  const { sectAtHub, isSectHub, contributionForQuest, originsForFaction } =
    await import("../src/core/sects.ts");
  const { generateQuestOffers, QUEST_REFRESH_GAME_MIN } =
    await import("../src/core/quests.ts");
  const { buyPrice, sellPrice } = await import("../src/core/economy.ts");
  const { teacherArtsForNpc } = await import("../src/core/martial.ts");
  const { horseStockForHubKind } = await import("../src/core/horse.ts");

  // 거점·길: 본산→혈운관→황사진→곤륜으로 이어지고 전 거점 도달 가능
  const loc = (id: string) => worldmap.locations.find((l: any) => l.id === id);
  assert.equal(loc("magyo_outpost").kind, "border");
  assert.equal(loc("magyo_outpost").faction, "magyo");
  assert.equal(loc("border_market").kind, "border");
  assert.equal(loc("border_market").faction, "neutral");
  const route = (a: string, b: string) => worldmap.routes.some((r: any) =>
    (r.from === a && r.to === b) || (r.from === b && r.to === a));
  assert.ok(route("magyo_hq", "magyo_outpost") && route("magyo_outpost", "border_market") &&
    route("border_market", "kunlun"), "접경 경유 길");
  assert.ok(!route("kunlun", "magyo_hq") && !route("kongtong", "magyo_hq"),
    "본산 직행 길은 없다 (접경을 거쳐야 한다)");
  const adj = new Map<string, string[]>();
  for (const r of worldmap.routes) {
    adj.set(r.from, [...(adj.get(r.from) || []), r.to]);
    adj.set(r.to, [...(adj.get(r.to) || []), r.from]);
  }
  const seen = new Set(["hangzhou"]), queue = ["hangzhou"];
  while (queue.length) for (const n of adj.get(queue.pop()!) || [])
    if (!seen.has(n)) { seen.add(n); queue.push(n); }
  assert.equal(seen.size, worldmap.locations.length, "전 거점 도달 가능");
  // 구간 거리: 각 구간이 실제 여정이되 본산→곤륜 직행보다 짧게 끊긴다
  const dist = (a: string, b: string) => {
    const pa = hubWorldPos(a)!, pb = hubWorldPos(b)!;
    return Math.hypot(pa.x - pb.x, pa.z - pb.z);
  };
  for (const [a, b] of [["magyo_hq", "magyo_outpost"],
      ["magyo_outpost", "border_market"], ["border_market", "kunlun"]] as const) {
    assert.ok(dist(a, b) > 1680 && dist(a, b) < 3920, `${a}→${b} ${Math.round(dist(a, b))}m`);
    assert.ok(dist(a, b) - hubArrivalRadius(a) - hubArrivalRadius(b) > 1120,
      `${a}→${b} 도착 반경 간격`);
  }
  assert.equal(hubArrivalRadius("magyo_outpost"), 174);
  assert.equal(mapLabelTier("border"), 0, "접경 라벨은 먼 줌에서도 표시");

  // 레이아웃: 두 거점 모두 구역·NPC·상점이 갖춰진 실제 거점이다
  for (const id of ["magyo_outpost", "border_market"]) {
    const layout = layouts.layouts.find((l: any) => l.id === id);
    assert.ok(layout, `${id} 레이아웃`);
    assert.ok(layout.npcs.length >= 20, `${id} NPC ${layout.npcs.length}명`);
    assert.ok(layout.zones.length >= 4, `${id} 구역 ${layout.zones.length}개`);
    assert.ok(layout.elements.some((e: any) => /객잔/.test(e.sign || "")), `${id} 객잔`);
    assert.ok(layout.elements.some((e: any) => /암시장/.test(e.sign || "")), `${id} 암시장`);
    assert.ok(layout.elements.some((e: any) => /역참/.test(e.sign || "")), `${id} 역참`);
  }
  const outpostNpcs = layouts.layouts.find((l: any) => l.id === "magyo_outpost").npcs;
  assert.ok(outpostNpcs.some((n: any) => /혈운관 대장/.test(n.name)), "분타 대장");
  assert.ok(outpostNpcs.some((n: any) => /정보상/.test(n.name)), "접경 정보상");
  const marketNpcs = layouts.layouts.find((l: any) => l.id === "border_market").npcs;
  assert.ok(marketNpcs.some((n: any) => /곤륜 순찰/.test(n.name)), "곤륜 순찰");
  assert.ok(marketNpcs.some((n: any) => /서역 상회 행수/.test(n.name)), "마교 연락책");

  // 진영 반응 행렬: 본거지 즉시 적대와 도시 사냥 사이의 완충 지대
  const base = { standing: 15, credit: 40, disguised: false,
    sectGrudge: 0, alliedGrudge: 0, knownCriminal: false };
  const stage = (pf: string, hubId: string, extra: any = {}) => baseAlertStage({
    ...base, playerFaction: pf as any, hubFaction: loc(hubId).faction,
    hubKind: loc(hubId).kind, ...extra });
  assert.equal(stage("magyo", "magyo_outpost", { standing: -20 }), 0, "교도는 분타 평온");
  assert.equal(stage("magyo", "border_market", { standing: -20 }), 1, "마교인은 시장 경계 감시");
  assert.equal(stage("magyo", "border_market", { standing: -20, disguised: true }), 0, "위장하면 통과");
  assert.equal(stage("magyo", "border_market", { standing: -70 }), 2, "악명 높으면 경고");
  assert.equal(stage("jeongpa", "magyo_outpost", { standing: 30 }), 2, "정파인은 전초 경고부터");
  assert.equal(stage("jeongpa", "magyo_outpost", { standing: 30, disguised: true }), 1, "위장 정파인 경계");
  assert.equal(stage("jeongpa", "border_market", { standing: 30 }), 0, "정파인은 시장 평온");
  assert.equal(stage("sapa", "magyo_outpost"), 0, "신용 있는 사파는 전초 거래 가능");
  assert.equal(stage("sapa", "border_market"), 0, "사파는 시장 거래 가능");
  assert.equal(stage("sapa", "magyo_outpost", { credit: 5 }), 1, "신용 낮은 사파 경계");
  assert.equal(stage("nangin", "magyo_outpost"), 0, "낭인 손님 허용");
  assert.ok(isBorderHub("border") && !isBorderHub("city"));
  // 목격 살인은 접경에서도 본거지급 반응, 시장 일반인은 도망치지 않는다
  assert.equal(witnessedCrimeReaction("KILLING", "border", true).stage, 3);
  assert.equal(witnessedCrimeReaction("KILLING", "border", true).elderAppears, true);
  assert.equal(encounterReaction({ playerFaction: "magyo", npcFaction: "neutral",
    context: "border", disguised: false, standing: -20 }), "none");

  // 분타: 혈운관은 천마신교 분타, 황사진은 아니다
  const magyo = sectsData.sects.find((x: any) => x.id === "magyo");
  assert.ok(isSectHub(magyo, "magyo_hq") && isSectHub(magyo, "magyo_outpost"));
  assert.ok(!isSectHub(magyo, "border_market"));
  assert.equal(sectAtHub(sectsData.sects, "magyo_outpost")?.id, "magyo");
  assert.equal(sectAtHub(sectsData.sects, "border_market"), null);
  assert.equal(contributionForQuest(
    { source: "magyo", scope: "hub", originHubId: "magyo_outpost" }, magyo), 12,
    "분타 의뢰 공헌 전액");
  assert.equal(contributionForQuest(
    { source: "magyo", scope: "hub", originHubId: "border_market" }, magyo), 6,
    "시장 마교 의뢰는 절반");
  const borderOrigin = originsForFaction(sectsData.origins, "magyo")
    .find((o: any) => o.id === "origin_magyo_border");
  assert.ok(borderOrigin && borderOrigin.hubId === "magyo_outpost", "접경 교도 출신");

  // 접경 의뢰 2종이 실제로 생성된다 (의뢰인·대상 NPC 실재)
  // ※ 접경 보급 확인(border_caravan)은 2027-01-02 빈 talk_target 정리로 풀에서 삭제됐다.
  const hubInfo = (l: any) => {
    const layout = layouts.layouts.find((x: any) => x.id === l.id);
    const w = hubWorldPos(l.id) || { x: 0, z: 0 };
    return { id: l.id, name: l.name, kind: l.kind, template: l.template,
      faction: l.faction, worldX: w.x, worldZ: w.z,
      npcs: layout ? layout.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
        id: n.id, name: n.name, job: n.job || "resident", role: n.role,
        zoneKind: n.zone || null }))
        : l.npcs.map((n: any, i: number) => ({ id: `${l.id}_npc${i + 1}`,
            name: n.name, job: "resident", role: n.role, zoneKind: null })) };
  };
  const locations = worldmap.locations.map(hubInfo);
  const offersOver = (hubId: string, extra: any) => {
    const out: any[] = [];
    for (let period = 0; period < 60; period++)
      out.push(...generateQuestOffers(pool.templates, {
        seed: 20261227, gameMin: period * QUEST_REFRESH_GAME_MIN + 540,
        faction: "nangin", standing: 15, credit: 40,
        hub: locations.find((l: any) => l.id === hubId), locations,
        cooldownUntil: {}, activeTemplateIds: [], ...extra }));
    return out;
  };
  const magyoOffers = [...offersOver("magyo_outpost", { faction: "magyo", standing: -15 }),
    ...offersOver("border_market", { faction: "magyo", standing: -15 })];
  assert.ok(magyoOffers.some((q) => q.templateId === "border_magyo_order"),
    "마교 접경 전언 의뢰 등장");
  const jeongpaOffers = offersOver("border_market", { faction: "jeongpa", standing: 30 });
  assert.ok(jeongpaOffers.some((q) => q.templateId === "border_jeongpa_patrol"),
    "정파 시장 동향 의뢰 등장");
  assert.ok(!jeongpaOffers.some((q) => q.templateId === "border_magyo_order"),
    "정파인은 마교 전언을 받지 못한다");
  const borderOffers = [...offersOver("magyo_outpost", {}), ...offersOver("border_market", {})];
  assert.ok(!borderOffers.some((q) => q.templateId === "border_caravan"),
    "삭제된 접경 보급(border_caravan) 의뢰는 등장하지 않는다");
  assert.ok(borderOffers.every((q) => q.originHubId === "magyo_outpost" ||
    q.originHubId === "border_market"));

  // 가격·스승·말: 접경 보급은 비싸고, 연락책은 마교 공통 무공까지, 역참에 대완마
  const item = { id: "x", name: "x", price: 100, shops: ["general"] } as any;
  assert.ok(buyPrice(item, { shop: "general", hubKind: "border" }) >
    buyPrice(item, { shop: "general", hubKind: "city" }), "접경 물가");
  assert.ok(sellPrice(item, { shop: "general", hubKind: "border" }) <
    buyPrice(item, { shop: "general", hubKind: "border" }), "판매가<매입가");
  const arts = read("martial-arts.json").arts;
  // 접경 전수: 분타 대장(교관급)이 마교 공통 무공을 가르친다. 문파 대표 무공은 본거지·분타 접선만.
  const liaison = teacherArtsForNpc(
    { name: "혈운관 대장", job: "chief", role: "martial" }, arts,
    { hubId: "magyo_outpost", hubKind: "border", hubFaction: "magyo" });
  assert.ok(liaison.some((a: any) => a.faction === "magyo" && a.tier === "common"),
    "분타 대장 마교 공통 무공 전수");
  assert.ok(!liaison.some((a: any) => a.tier === "sect"), "대표 무공은 본거지·분타 접선만");
  // 평범한 순찰 제자·상회 행수는 스승이 아니다 (2026-12-30 메뉴 게이트 개편)
  const patrol = teacherArtsForNpc(
    { name: "곤륜 순찰 제자", job: "patrol", role: "martial" }, arts,
    { hubId: "border_market", hubKind: "border", hubFaction: "neutral",
      npcFaction: "jeongpa" });
  assert.deepEqual(patrol, [], "순찰 제자는 스승이 아니다");
  const merchant = teacherArtsForNpc(
    { name: "서역 상회 행수", job: "merchant", role: "martial" }, arts,
    { hubId: "border_market", hubKind: "border", hubFaction: "neutral",
      npcFaction: "magyo" });
  assert.deepEqual(merchant, [], "상회 행수는 스승이 아니다");
  assert.ok(horseStockForHubKind("border").some((b) => b.id === "dayuan"),
    "접경 역참 대완마 재고");
});

test("접경 전선: 세력도·함락/탈환·보급·물가·순찰·의뢰 영향", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const F = await import("../src/core/frontline.ts");
  const { baseAlertStage } = await import("../src/core/hostility.ts");
  const { buyPrice, sellPrice } = await import("../src/core/economy.ts");
  const { generateQuestOffers, validateQuestTemplates, QUEST_REFRESH_GAME_MIN } =
    await import("../src/core/quests.ts");
  const { hubWorldPos } = await import("../src/core/geography.ts");
  const { validateGameSave, repairGameSave } = await import("../src/core/save.ts");
  const { createWorld, serialize, deserialize } = await import("../src/core/state.ts");

  // 기본 전선: 혈운관 마교 분타, 황사진 중립, 마교 약간 우세
  const start = F.emptyFrontline(540);
  assert.equal(start.control.magyo_outpost, "magyo");
  assert.equal(start.control.border_market, "neutral");
  assert.equal(F.frontPhase(start.balance), "contested");
  assert.equal(F.effectiveHubFaction("border_market", "neutral", start), "neutral");
  assert.equal(F.effectiveHubFaction("hangzhou", "neutral", start), "neutral");

  // 예고 소문 → 황사진 함락 → 히스테리시스 탈환(중립 복귀)
  let r = F.applyFrontDelta(start, 65, 0, 1000); // -10 -> 55
  assert.equal(r.state.balance, 55);
  assert.ok(r.events.some((e: any) => e.kind === "warning"), "함락 예고 소문");
  assert.equal(r.state.control.border_market, "neutral", "예고 단계에선 아직 중립");
  r = F.applyFrontDelta(r.state, 15, 0, 2000); // 70
  assert.equal(r.state.control.border_market, "jeongpa", "황사진 정파 함락");
  assert.ok(r.events.some((e: any) => e.kind === "capture" && e.severity === 3));
  r = F.applyFrontDelta(r.state, -20, 0, 3000); // 50: 히스테리시스 유지
  assert.equal(r.state.control.border_market, "jeongpa", "경계에서 매일 뒤집히지 않는다");
  r = F.applyFrontDelta(r.state, -20, 0, 4000); // 30
  assert.equal(r.state.control.border_market, "neutral", "수비대 철수 → 중립 장터");
  assert.ok(r.events.some((e: any) => e.kind === "release"));

  // 마교 쪽 함락 + 혈운관 함락/탈환
  r = F.applyFrontDelta(start, -60, 0, 1000); // -70
  assert.equal(r.state.control.border_market, "magyo", "황사진 마교 장악");
  r = F.applyFrontDelta(start, 100, 0, 1000); // 90
  assert.equal(r.state.control.magyo_outpost, "jeongpa", "혈운관 함락");
  assert.equal(r.state.control.border_market, "jeongpa");
  r = F.applyFrontDelta(r.state, -40, 0, 2000); // 50
  assert.equal(r.state.control.magyo_outpost, "magyo", "혈운관 탈환");
  assert.equal(r.state.control.border_market, "jeongpa",
    "시장은 히스테리시스로 아직 정파 장악 (35 아래에서 중립)");

  // 장악 진영 경계: 정파 장악 거점에서 마교인은 경고부터, 정파는 평온
  const base = { standing: 15, credit: 40, disguised: false,
    sectGrudge: 0, alliedGrudge: 0, knownCriminal: false };
  const stage = (pf: string, hf: string, extra: any = {}) => baseAlertStage({
    ...base, playerFaction: pf as any, hubFaction: hf as any,
    hubKind: "border", ...extra });
  assert.equal(stage("magyo", "jeongpa", { standing: -20 }), 2);
  assert.equal(stage("magyo", "jeongpa", { standing: -20, disguised: true }), 1);
  assert.equal(stage("jeongpa", "jeongpa", { standing: 30 }), 0);
  assert.equal(stage("sapa", "jeongpa"), 0, "신용 있는 사파는 양쪽 거래");
  // 중립 시장도 전선이 기울면 감시 방향이 기운다
  assert.equal(stage("magyo", "neutral", { standing: -20, frontBalance: -50 }), 0,
    "마교 우세면 시장 감시가 느슨하다");
  assert.equal(stage("magyo", "neutral", { standing: -20, frontBalance: 50 }), 2,
    "정파 우세면 마교인 경고");
  assert.equal(stage("magyo", "neutral",
    { standing: -20, disguised: true, frontBalance: 50 }), 1, "위장해도 경계");
  assert.equal(stage("jeongpa", "neutral", { standing: 30, frontBalance: -50 }), 1,
    "마교 우세면 정파가 감시받는다");
  assert.equal(stage("magyo", "neutral", { standing: -20 }), 1, "기본값은 기존 규칙");

  // 일일 진행: 결정적 rng로 사건이 나고, 극단은 회귀로 식는다
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648; };
  let front = { ...start, balance: 90, supply: 20,
    control: { magyo_outpost: "jeongpa" as const, border_market: "jeongpa" as const } };
  const adv = F.advanceFrontline(front, 540 + 30 * 1440, rng);
  assert.ok(Math.abs(adv.state.balance) < 90, `극단 회귀 ${adv.state.balance}`);
  assert.ok(adv.state.log.length > 0, "전선 사건 기록");
  assert.equal(adv.state.lastTickGameMin, 540 + 30 * 1440);
  const noAdv = F.advanceFrontline(start, 540 + 600, rng);
  assert.equal(noAdv.events.length, 0, "하루 안이면 진행 없음");

  // 플레이어 행동 영향: 의뢰·서열·전투
  assert.equal(F.frontQuestDelta("front_jeongpa_defense", "jeongpa")!.delta, 10);
  assert.equal(F.frontQuestDelta("front_magyo_raid", "magyo")!.delta, -10);
  assert.equal(F.frontQuestDelta("front_smuggle", "sapa")!.supplyDelta, 6);
  assert.equal(F.frontQuestDelta("front_broker", "nangin")!.delta, 0);
  assert.equal(F.frontQuestDelta("office_bounty", "nangin"), null);
  assert.equal(F.frontRankDelta(20, 17), -3, "서열 상승은 마교 우세");
  assert.equal(F.frontRankDelta(17, 20), 2);
  assert.equal(F.frontVictimFaction({ name: "전초 순찰 교도", role: "martial",
    job: "patrol" }, "magyo_outpost"), "magyo");
  assert.equal(F.frontVictimFaction({ name: "곤륜 순찰 제자", role: "martial",
    job: "patrol" }, "border_market"), "jeongpa");
  assert.equal(F.frontVictimFaction({ name: "객잔 주인", role: "commoner" },
    "border_market"), null);
  assert.equal(F.frontCombatDelta("magyo", true), 6);
  assert.equal(F.frontCombatDelta("jeongpa", false), -3);
  assert.ok(F.frontQuestGoldFactor(100) > F.frontQuestGoldFactor(0),
    "긴장할수록 접경 의뢰 위험 수당");

  // 물가: 보급 차단·긴장은 비싸고, 장악 진영 일원은 싸고, 사파는 덜 비싸다
  const tense = { ...start, balance: -70, supply: 20,
    control: { magyo_outpost: "magyo" as const, border_market: "magyo" as const } };
  const item = { id: "x", name: "x", price: 100, shops: ["general"] } as any;
  const priceFor = (pf: string, f: any) => buyPrice(item,
    { shop: "general", hubKind: "border",
      frontFactor: F.frontPriceFactor(f, "border_market", pf) });
  assert.ok(priceFor("jeongpa", tense) > priceFor("jeongpa", start), "긴장·보급 차단 물가");
  assert.ok(priceFor("magyo", tense) < priceFor("jeongpa", tense), "장악 진영 일원 할인");
  assert.ok(priceFor("sapa", tense) < priceFor("jeongpa", tense), "사파 양쪽 거래");
  assert.equal(F.frontPriceFactor(tense, "hangzhou", "jeongpa"), 1, "접경 밖 무영향");
  const sell = sellPrice(item, { shop: "blackmarket", hubKind: "border",
    frontSellFactor: F.frontSellFactor(tense, "border_market") });
  assert.ok(sell > sellPrice(item, { shop: "blackmarket", hubKind: "border" }),
    "보급 차단 시 암시장 매입가 상승");
  assert.ok(sell < buyPrice(item, { shop: "blackmarket", hubKind: "border",
    frontFactor: F.frontPriceFactor(tense, "border_market", "sapa") }),
    "그래도 매입가보다 낮다 (차익 없음)");

  // 순찰 구성: 장악·긴장에 따라 달라진다
  assert.deepEqual(F.frontPatrolPlan(start, "border_market").map((p: any) => p.faction),
    ["jeongpa", "magyo"], "중립 시장은 양쪽 감시");
  assert.equal(F.frontPatrolPlan(tense, "border_market")[0].count, 4, "긴장 시 수비 증원");
  assert.deepEqual(F.frontPatrolPlan(start, "hangzhou"), []);

  // 전선 의뢰 4종: 조건(전선/보급/진영)으로 실제로 생성된다
  const pool = read("quests.json");
  // 2027-01-02 빈 talk_target 115종 + 밋밋한 대화 5종 + collect_hub 창고·잡일 10종 삭제: 260 → 130종
  assert.equal(pool.templates.length, 130);
  assert.deepEqual(validateQuestTemplates(pool), []);
  const worldmap = read("worldmap.json");
  const layouts = read("hub-layouts.json");
  const hubInfo = (l: any, faction?: string) => {
    const layout = layouts.layouts.find((x: any) => x.id === l.id);
    const w = hubWorldPos(l.id) || { x: 0, z: 0 };
    return { id: l.id, name: l.name, kind: l.kind, template: l.template,
      faction: faction ?? l.faction, worldX: w.x, worldZ: w.z,
      npcs: layout ? layout.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
        id: n.id, name: n.name, job: n.job || "resident", role: n.role,
        zoneKind: n.zone || null }))
        : (l.npcs || []).map((n: any, i: number) => ({ id: `${l.id}_npc${i + 1}`,
            name: n.name, job: "resident", role: n.role, zoneKind: null })) };
  };
  const offersOver = (hubId: string, extra: any) => {
    const loc = worldmap.locations.find((l: any) => l.id === hubId);
    const locations = worldmap.locations.map((l: any) =>
      hubInfo(l, l.id === hubId ? extra.hubFaction : undefined));
    const out: any[] = [];
    for (let period = 0; period < 80; period++)
      out.push(...generateQuestOffers(pool.templates, {
        seed: 20261227, gameMin: period * QUEST_REFRESH_GAME_MIN + 540,
        faction: "nangin", standing: 15, credit: 40,
        hub: locations.find((l: any) => l.id === hubId), locations,
        cooldownUntil: {}, activeTemplateIds: [], ...extra.ctx }));
    return out;
  };
  const defense = offersOver("border_market",
    { ctx: { faction: "jeongpa", standing: 30, frontBalance: -30, frontSupply: 40 } });
  assert.ok(defense.some((q) => q.templateId === "front_jeongpa_defense"),
    "정파 방어 의뢰 등장");
  const defenseCalm = offersOver("border_market",
    { ctx: { faction: "jeongpa", standing: 30, frontBalance: 60, frontSupply: 40 } });
  assert.ok(!defenseCalm.some((q) => q.templateId === "front_jeongpa_defense"),
    "정파 압도면 방어 의뢰 없음");
  const raid = offersOver("magyo_outpost",
    { ctx: { faction: "magyo", standing: -15, frontBalance: 30, frontSupply: 40 } });
  assert.ok(raid.some((q) => q.templateId === "front_magyo_raid"), "마교 습격 의뢰 등장");
  const smuggle = offersOver("border_market",
    { ctx: { faction: "sapa", credit: 40, frontBalance: -30, frontSupply: 30 } });
  assert.ok(smuggle.some((q) => q.templateId === "front_smuggle"), "사파 밀수 의뢰 등장");
  assert.ok(smuggle.some((q) => q.templateId === "front_broker"), "양쪽 거래 중개 등장");
  const smuggleFull = offersOver("border_market",
    { ctx: { faction: "sapa", credit: 40, frontBalance: -30, frontSupply: 95 } });
  assert.ok(!smuggleFull.some((q) => q.templateId === "front_smuggle"),
    "보급 풍족이면 밀수 의뢰 없음");

  // 세이브: 포함·구버전 호환·깨진 값 정리/복구
  const world = createWorld("nangin");
  world.frontline = { ...start, balance: -70,
    control: { magyo_outpost: "magyo", border_market: "magyo" } };
  const restored = deserialize(serialize(world));
  assert.equal(restored.frontline!.balance, -70);
  assert.equal(restored.frontline!.control.border_market, "magyo");
  const old = JSON.parse(serialize(createWorld("nangin")));
  delete old.frontline;
  assert.equal(deserialize(JSON.stringify(old)).frontline!.balance, -10,
    "구 세이브는 기본 전선");
  assert.equal(F.sanitizeFrontline({ balance: "x", control: { border_market: "??" } })
    .control.border_market, "neutral");
  assert.equal(F.sanitizeFrontline(null).supply, 50);
  const saveData: any = { schemaVersion: 1, faction: "nangin",
    locationId: "border_market", savedAtGameMin: 0, gameMin: 540, timeScale: 6,
    debt: 0, questSeed: 1, roadEventSeq: 0, eventSeq: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, visited: [],
    npcPersist: {}, innPersist: null, roadEvents: [], sectGrudges: {},
    factionGrudges: {}, frontline: { balance: "깨짐" } };
  assert.equal(validateGameSave(saveData).ok, false, "깨진 전선은 검증에서 잡힌다");
  const repaired = repairGameSave(saveData);
  assert.ok(repaired && validateGameSave(repaired.data).ok, "깨진 전선만 버리고 복구");
  assert.ok(F.frontIsNoteworthy(tense) && !F.frontIsNoteworthy(start));
  assert.ok(F.frontStatusLine(tense).includes("황사진은 마교 장악"));
});

import { meditationDecision, sanitizeInnRoom, innRoomActive }
  from "../src/core/meditation.ts";

test("운기조식 장소 제한: 방·숙소·사부 거주 공간에서만", () => {
  assert.equal(meditationDecision({}).allowed, false);
  assert.ok(meditationDecision({}).guidance.includes("객잔 방"));
  assert.ok(meditationDecision({}).guidance.includes("식사나 약"));
  for (const [places, place] of [
    [{ innRoom: true }, "객잔 방"],
    [{ sectDormitory: true }, "문파 숙소"],
    [{ masterResidence: true }, "사부 거주 공간"],
    [{ magyoDormitory: true }, "교내 숙소"],
    [{ playerSectResidence: true }, "자기 문파 거처"],
  ] as const) {
    const d = meditationDecision(places);
    assert.equal(d.allowed, true);
    assert.equal(d.place, place);
  }
  const room = sanitizeInnRoom({ hubId: "hangzhou", untilGameMin: 1000 });
  assert.ok(room && innRoomActive(room, "hangzhou", 999));
  assert.ok(room && !innRoomActive(room, "hangzhou", 1000), "만료");
  assert.ok(room && !innRoomActive(room, "suzhou", 500), "다른 객잔 방 아님");
  assert.equal(sanitizeInnRoom({ hubId: 3 }), null);
  assert.equal(sanitizeInnRoom(undefined), null);
});

test("야외 산짐승: 지형별 종·위험도·무리·행동·전리품·세이브", async () => {
  const W = await import("../src/core/wildlife.ts");
  const { readFileSync } = await import("node:fs");
  // 종 구성: 모든 지형에 도망 짐승과 맹수가 있고, 전리품 아이템이 실재한다
  const items = JSON.parse(readFileSync(
    new URL("../data/items.json", import.meta.url), "utf8")).items;
  const itemIds = new Set(items.map((i: any) => i.id));
  for (const id of W.HUNTING_ITEM_IDS)
    assert.ok(itemIds.has(id), `전리품 아이템 ${id} 정의 존재`);
  for (const terrain of ["plain", "mountain", "water", "jungle", "snow",
      "desert"] as const) {
    const here = W.SPECIES.filter((s) => s.terrains[terrain]);
    assert.ok(here.some((s) => s.behavior === "flee"), `${terrain} 사냥감`);
    assert.ok(here.some((s) => s.behavior !== "flee"), `${terrain} 맹수`);
  }
  assert.equal(W.speciesById("wolf")!.behavior, "pack");
  assert.equal(W.speciesById("bear")!.behavior, "counter");
  assert.equal(W.speciesById("없는짐승"), null);

  // 위험도: 거점 코앞은 눌리고, 멀고 험할수록 오른다
  assert.equal(W.dangerTier("jungle", 100), 0, "거점 코앞 밀림도 안전");
  assert.equal(W.dangerTier("plain", 200), 0);
  assert.equal(W.dangerTier("mountain", 250), 1);
  assert.equal(W.dangerTier("jungle", 500), 3, "먼 밀림은 맹수의 땅");
  assert.equal(W.dangerTier("snow", 900), 3);
  assert.ok(W.dangerTier("desert", 900) > W.dangerTier("desert", 250));
  assert.ok(W.wildlifeTarget(3) > W.wildlifeTarget(0));

  // 스폰 계획: 결정적 난수에서 재현되고, 위험하면 맹수 비중·무리·수치가 오른다
  const rngSeq = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648;
  };
  const predatorShare = (tier: number) => {
    const rand = rngSeq(42); let pred = 0, packSum = 0, n = 400;
    for (let i = 0; i < n; i++) {
      const plan = W.planSpawn("mountain", tier, rand)!;
      const def = W.speciesById(plan.speciesId)!;
      if (def.behavior !== "flee") pred++;
      packSum += plan.count;
      assert.equal(plan.hp, Math.round(def.hp * W.dangerHpFactor(tier)));
      assert.equal(plan.dmg, Math.round(def.dmg * W.dangerDmgFactor(tier)));
    }
    return { share: pred / n, avgCount: packSum / n };
  };
  const safe = predatorShare(0), danger = predatorShare(3);
  assert.ok(danger.share > safe.share + 0.25,
    `맹수 비중 ${safe.share.toFixed(2)} -> ${danger.share.toFixed(2)}`);
  assert.ok(danger.avgCount > safe.avgCount, "위험하면 무리가 크다");
  for (const terrain of ["plain", "water", "jungle", "snow", "desert"] as const)
    assert.ok(W.planSpawn(terrain, 2, rngSeq(7)), `${terrain} 스폰 계획`);

  // 행동: 도망/반격/무리 규칙
  const sense = (over: any) => ({
    behavior: "flee", speciesId: "deer", hpFrac: 1, dist: 30,
    detect: 15, aggro: 0, provoked: false, packAlive: 1, ...over });
  assert.equal(W.animalDecision(sense({})), "wander");
  assert.equal(W.animalDecision(sense({ dist: 10 })), "flee", "사슴은 알아채면 도망");
  assert.equal(W.animalDecision(sense({ provoked: true })), "flee");
  assert.equal(W.animalDecision(sense({
    behavior: "counter", speciesId: "bear", aggro: 13, dist: 20 })), "wander");
  assert.equal(W.animalDecision(sense({
    behavior: "counter", speciesId: "bear", aggro: 13, dist: 10 })), "chase",
    "곰은 가까이 오면 덤빈다");
  assert.equal(W.animalDecision(sense({
    behavior: "counter", speciesId: "bear", aggro: 13, dist: 5,
    hpFrac: 0.1 })), "chase", "곰은 빈사여도 끝까지");
  assert.equal(W.animalDecision(sense({
    behavior: "counter", speciesId: "boar", aggro: 7, dist: 5,
    hpFrac: 0.1, provoked: true })), "flee", "멧돼지는 빈사면 달아난다");
  assert.equal(W.animalDecision(sense({
    behavior: "pack", speciesId: "wolf", dist: 12, packAlive: 4 })), "chase",
    "늑대 무리는 덤빈다");
  assert.equal(W.animalDecision(sense({
    behavior: "pack", speciesId: "wolf", dist: 12, packAlive: 1 })), "flee",
    "혼자 남은 늑대는 달아난다");
  assert.equal(W.animalDecision(sense({
    behavior: "pack", speciesId: "wolf", dist: 3, packAlive: 4,
    hpFrac: 0.2, provoked: true })), "flee", "빈사 늑대는 무리에서도 이탈");

  // 전리품: 고기는 항상, 가죽·특수는 확률. 생고기는 식사 효과와 연결
  assert.deepEqual(W.animalLoot("rabbit", [0, 0.9, 0.9]),
    [{ itemId: "raw_meat", count: 1 }]);
  const deerLoot = W.animalLoot("deer", [0.99, 0, 0]);
  assert.ok(deerLoot.some((e) => e.itemId === "raw_meat" && e.count === 3));
  assert.ok(deerLoot.some((e) => e.itemId === "animal_hide"));
  assert.ok(deerLoot.some((e) => e.itemId === "deer_antler"));
  assert.ok(W.animalLoot("bear", [0, 0, 0])
    .some((e) => e.itemId === "bear_pelt"), "곰 가죽");
  assert.ok(W.animalLoot("tiger", [0, 0, 0])
    .some((e) => e.itemId === "tiger_pelt"), "호랑이 가죽");
  assert.deepEqual(W.animalLoot("없는짐승", [0, 0, 0]), []);
  const meat = items.find((i: any) => i.id === "raw_meat");
  assert.ok(meat.effect.hp > 0 && meat.effect.satietyMin > 0, "생고기 식사 효과");

  // 전리품 경제: 어느 상점에서도 판매가 < 매입가 (차익 없음)
  const E = await import("../src/core/economy.ts");
  for (const id of W.HUNTING_ITEM_IDS) {
    const item = items.find((i: any) => i.id === id);
    for (const shop of E.SHOP_KINDS)
      if (E.shopBuys(item, shop))
        assert.ok(E.sellPrice(item, { shop }) <
          E.buyPrice(item, { shop, hubKind: "village" }),
          `${id} ${shop} 차익 없음`);
  }

  // 사냥 기록 정리·고갈·세이브 왕복·구버전 호환·깨진 값 복구
  const h = W.sanitizeHunting({
    kills: { wolf: 3, 없는짐승: 9, deer: -1 }, harvested: 5,
    depleted: { "1,2": 5000, "3,4": 100, "깨짐": 5000 } }, 1000);
  assert.deepEqual(h.kills, { wolf: 3 });
  assert.equal(h.harvested, 5);
  assert.deepEqual(h.depleted, { "1,2": 5000 }, "만료·깨진 고갈 셀 제거");
  assert.ok(W.isDepleted(h, 80, 160, 1000));
  assert.ok(!W.isDepleted(h, 800, 160, 1000));
  assert.deepEqual(W.sanitizeHunting(null, 0), W.emptyHunting());
  const world = createWorld("nangin");
  world.hunting = h;
  assert.deepEqual(deserialize(serialize(world)).hunting, h);
  const old = JSON.parse(serialize(createWorld("nangin")));
  delete old.hunting;
  assert.deepEqual(deserialize(JSON.stringify(old)).hunting, W.emptyHunting(),
    "구 세이브는 빈 사냥 기록");
  const saveData: any = { schemaVersion: 1, faction: "nangin",
    locationId: "inn_village", savedAtGameMin: 0, gameMin: 540, timeScale: 6,
    debt: 0, questSeed: 1, roadEventSeq: 0, eventSeq: 0,
    player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 100, maxHp: 100,
      energy: 100, gold: 30, standing: 15, credit: 20, heat: 0,
      disguised: false, accusationCount: 0, injuryT: 0, satietyUntil: 0,
      drunkUntil: 0 },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, visited: [],
    npcPersist: {}, innPersist: null, roadEvents: [], sectGrudges: {},
    factionGrudges: {}, hunting: { kills: "깨짐" } };
  assert.equal(validateGameSave(saveData).ok, false, "깨진 사냥 기록은 검증에서 잡힌다");
  const repaired = repairGameSave(saveData);
  assert.ok(repaired && validateGameSave(repaired.data).ok, "깨진 사냥 기록만 버리고 복구");
});

test("주이야기 1막 개봉 집결: 적소천은 흑련기루 앞, 목표 문구에 랜드마크", async () => {
  const ST = await import("../src/core/story.ts");
  const jeok = ST.storyCharById("jeok")!;
  // 개봉 흑련기루는 레이아웃 (123.2,-42). 적소천과 집결 지점은 그 앞 거리다.
  assert.ok(Math.hypot(jeok.spot[0] - 123.2, jeok.spot[1] + 42) < 21,
    `적소천 자리 ${jeok.spot}`);
  for (const [id, spot] of Object.entries(ST.STORY_KAIFENG_SPOTS))
    assert.ok(Math.hypot(spot[0] - 123.2, spot[1] + 42) < 28,
      `집결 자리 ${id} ${spot}`);
  assert.match(ST.STORY_STAGES[2].objective, /흑련기루/);
});

test("NPC 메뉴 게이트: 마차는 역참만, 직업별 메뉴가 세계관에 맞는다", async () => {
  const { readFileSync } = await import("node:fs");
  const M = await import("../src/core/npc-menus.ts");
  const data = JSON.parse(readFileSync(
    new URL("../data/npc-menus.json", import.meta.url), "utf8"));
  assert.deepEqual(M.validateNpcMenus(data), [], "npc-menus.json 검증");
  const gates = data.gates;
  const allowed = (id: string, npc: object) => M.menuAllowed(id, npc, gates);
  const ally = { id: "ally1", name: "무림맹 제자", job: "martial", role: "martial" };
  assert.equal(allowed("station_carriage", ally), false,
    "무림맹 제자에게 마차 메뉴 없음");
  assert.equal(allowed("station_horse", ally), false);
  assert.equal(allowed("station_carriage",
    { name: "역참지기", job: "station_keeper", role: "commoner" }), true);
  assert.equal(allowed("station_carriage",
    { name: "낙타 마방 주인", job: "merchant", role: "commoner" }), true,
    "마방 주인도 마차 창구");
  assert.equal(allowed("treat",
    { name: "약방 주인", job: "pharmacist", role: "commoner" }), true);
  assert.equal(allowed("treat", ally), false);
  assert.equal(allowed("meal",
    { name: "기녀", job: "gisaeng", role: "commoner" }), true);
  assert.equal(allowed("inn_room",
    { name: "기녀", job: "gisaeng", role: "commoner" }), false,
    "기루에서는 객실을 빌리지 않는다");
  assert.equal(allowed("duel", ally), true);
  assert.equal(allowed("duel",
    { name: "주민", job: "resident", role: "commoner" }), false);
  assert.equal(allowed("sect_founding",
    { name: "정보상", job: "informant", role: "sapa" }), false,
    "개파 신고는 정보상에게 하지 않는다");
  assert.equal(allowed("sect_founding",
    { name: "관아 서리", job: "clerk", role: "commoner" }), true);
  assert.equal(allowed("없는메뉴", ally), false);
  // 대사·이름 전수 감사 (27번): 데이터 이름/대사에 현대어가 없어야 한다
  const banned = ["연락처", "호텔", "카페", "레벨", "퀘스트", "아이템",
    "스킬", "포인트", "미션", "전화", "버스", "택시", "아파트", "회사",
    "학교", "병원", "경찰", "은행", "여관", "담당", "주문하시겠습니까"];
  for (const f of ["hub-layouts", "worldmap", "sects", "quests", "items",
                   "martial-arts", "npc-menus"]) {
    const raw = JSON.parse(readFileSync(
      new URL(`../data/${f}.json`, import.meta.url), "utf8"));
    const walk = (x: unknown, key = ""): void => {
      if (Array.isArray(x)) return x.forEach((v) => walk(v, key));
      if (x && typeof x === "object")
        return Object.entries(x).forEach(([k, v]) => walk(v, k));
      if (typeof x === "string" && key !== "note")
        for (const w of banned)
          assert.ok(!x.includes(w), `${f}.json 현대어 "${w}": ${x.slice(0, 40)}`);
    };
    walk(raw);
  }
});

test("마교 본산 레이아웃: 흑석촌·천마로·교내 마당·천마전 일대와 서열 정합", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const data = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  const { validateHubLayouts, hubLayoutById, isOpenBuilding, zoneAt } =
    await import("../src/core/hub-layout.ts");
  const { MAGYO_ARENA, MAGYO_LADDER, MAGYO_SUPERVISOR_ID, MAGYO_PATROL_POINTS,
    MAGYO_GATE_POINT } = await import("../src/core/magyo.ts");
  const { hubArrivalRadius, hubPreviewRadius } =
    await import("../src/core/geography.ts");
  const { zoneKindAccessTier, sectAccessDecision, permitDecision } =
    await import("../src/core/sect-access.ts");

  assert.deepEqual(validateHubLayouts(data,
    worldmap.locations.map((l: { id: string }) => l.id)), []);
  assert.equal(data.layouts.length, 29, "레이아웃 거점 29곳 (템플릿 폴백 0곳: 전 거점 레이아웃)");
  const hq = hubLayoutById(data, "magyo_hq")!;
  assert.ok(hq, "마교 본산 레이아웃이 있어야 한다");
  assert.deepEqual(hq.bounds, { minX: -179.2, maxX: 179.2, minZ: -229.6, maxZ: 235.2 });
  assert.deepEqual(hq.travelPoint, { x: 0, z: 224 });
  assert.deepEqual(hq.spawnPoints?.start, { x: 0, z: -53.2 });
  const loc = worldmap.locations.find((l: any) => l.id === "magyo_hq");
  assert.deepEqual(loc.travelPoint, hq.travelPoint, "월드맵 역참과 레이아웃 동기화");
  assert.equal(hubArrivalRadius("magyo_hq"), 246);
  assert.ok(hubPreviewRadius("magyo_hq") >= 512, "프리뷰는 도착 전에 보인다");

  // 구역 4등급: 마을·산길 공개, 마당 손님, 정상 소속원만
  const kinds = new Set((hq.zones || []).map((z) => z.kind));
  for (const k of ["sect_village", "sect_path", "sect_outer", "sect_core"])
    assert.ok(kinds.has(k), `구역 등급 ${k}`);
  const tierAt = (x: number, z: number) =>
    zoneKindAccessTier(zoneAt(hq, x, z)?.kind);
  assert.equal(tierAt(0, 187.6), "public", "흑석촌 공개");
  assert.equal(tierAt(0, 64.4), "public", "산문 앞 공개 (허락 창구)");
  assert.equal(tierAt(0, MAGYO_GATE_POINT.z), "public", "산문 경계 지점 공개");
  assert.equal(tierAt(28, -37.8), "public", "내문 산길 공개");
  assert.equal(tierAt(-112, 33.6), "guest", "객전은 허락받은 손님까지");
  assert.equal(tierAt(-16.8, 21), "guest", "하위 서열 테라스는 손님 구역");
  assert.equal(tierAt(MAGYO_ARENA.x, MAGYO_ARENA.z), "core", "연무장은 소속원만");
  assert.equal(tierAt(0, -140), "core", "천마전은 소속원만");
  assert.ok(hq.npcs.filter((n) => n.job === "guard").length >= 3, "산문·내문지기");

  // 건물 규모·겹침·간판 규칙
  const halls = hq.elements.filter((e) => e.kind === "hall");
  const open = halls.filter((e) => isOpenBuilding(e));
  const closed = halls.filter((e) => !isOpenBuilding(e));
  assert.ok(halls.length >= 36, `건물 ${halls.length}채`);
  assert.ok(open.length >= 24, `이름 붙은 열린 건물 ${open.length}채`);
  assert.ok(open.every((e) => e.sign && e.facility), "열린 건물은 간판+facility");
  assert.ok(closed.every((e) => !e.sign), "닫힌 건물은 이름 없음");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs((a.baseY || 0) - (b.baseY || 0)) > 0.5) continue;
    assert.ok(Math.abs(a.x - b.x) >= (a.w! + b.w!) / 2 - 0.1 ||
      Math.abs(a.z - b.z) >= (a.d! + b.d!) / 2 - 0.1,
      `건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  const facilities = new Set(open.map((e) => e.facility));
  for (const f of ["inn", "restaurant", "pharmacy", "smithy", "book", "cloth",
    "shop", "warehouse", "station", "house", "office"])
    assert.ok(facilities.has(f), `시설 ${f}`);
  for (const sign of ["흑석객잔", "객전", "교도 반당", "교도 숙소", "천마전",
    "호법당", "천마장서각", "혈마당", "교율당"])
    assert.ok(open.some((e) => e.sign === sign), `간판 ${sign}`);

  // NPC 밀도와 생활·의뢰 직업 구성 (초보가 본산 안에서 성장 가능)
  assert.ok(hq.npcs.length >= 50, `NPC ${hq.npcs.length}명`);
  const jobs = new Set(hq.npcs.map((n) => n.job));
  for (const j of ["innkeeper", "waiter", "pharmacist", "smith", "merchant",
    "restaurant_host", "station_keeper", "informant", "resident", "porter",
    "guard", "patrol", "martial", "clerk"])
    assert.ok(jobs.has(j), `직업 ${j}`);
  assert.ok(hq.npcs.some((n) => /지객/.test(n.name)), "지객(숙소·수련 창구)");
  assert.ok(hq.npcs.some((n) => /반당지기/.test(n.name)), "반당지기(식사·숙소)");
  assert.ok(hq.npcs.some((n) => /장서각/.test(n.name)), "장서각지기(열람)");

  // 서열 사다리·감독·연무장·순찰 지점이 코어 상수와 정확히 일치 (세이브 호환)
  for (const rung of MAGYO_LADDER) {
    const n = hq.npcs.find((m) => m.id === rung.npcId);
    assert.ok(n, `사다리 NPC ${rung.npcId} 레이아웃 상주`);
    assert.deepEqual([n!.x, n!.z, n!.y], rung.spot, `${rung.name} 자리`);
    assert.equal(n!.name, rung.name);
  }
  const supervisor = hq.npcs.find((n) => n.id === MAGYO_SUPERVISOR_ID);
  assert.ok(supervisor, "감독이 레이아웃에 상주한다 (없으면 사라진다)");
  assert.deepEqual([supervisor!.x, supervisor!.z, supervisor!.y], [14, -57.4, 12.61]);
  assert.equal(supervisor!.zone, "core");
  const arena = hq.elements.find((e) => e.kind === "arena" && e.ring);
  assert.ok(arena && arena.x === MAGYO_ARENA.x && arena.z === MAGYO_ARENA.z &&
    arena.baseY === MAGYO_ARENA.y, "서열전 연무장 좌표 일치");
  for (const p of MAGYO_PATROL_POINTS)
    assert.ok(p.x >= hq.bounds.minX && p.x <= hq.bounds.maxX &&
      p.z >= hq.bounds.minZ && p.z <= hq.bounds.maxZ, `순찰 지점 ${p.id} bounds 안`);
  // 지정 스승 배치: 혈영보(교도)는 손님 구역, 혈마공·천마신공은 핵심 구역
  const zoneOf = (id: string) => hq.npcs.find((n) => n.id === id)?.zone;
  assert.equal(zoneOf("magyo_hq_npc3"), "outer");
  assert.equal(zoneOf("magyo_rank_bloodhall"), "core");
  assert.equal(zoneOf("magyo_hq_npc1"), "core");

  // 산문 허락: 신용 있는 사파·낭인은 손님, 정파는 거부, 핵심은 소속원만
  const permitBase = { hubFaction: "magyo" as const, isMember: false,
    disguised: false, sectGrudge: 0, standing: 0, credit: 40,
    knownCriminal: false, alliedGrudge: 0, purpose: "quest" as const };
  assert.equal(permitDecision({ ...permitBase, playerFaction: "sapa" }).granted,
    true, "신용 있는 사파 손님 허락");
  assert.equal(permitDecision({ ...permitBase, playerFaction: "sapa", credit: 10 })
    .granted, false, "신용 낮은 사파 거부");
  assert.equal(permitDecision({ ...permitBase, playerFaction: "nangin" }).granted,
    true, "낭인 손님 허락");
  assert.equal(permitDecision({ ...permitBase, playerFaction: "jeongpa",
    standing: 30 }).granted, false, "정파는 원수라 허락 대상이 아니다");
  const accessBase = { hubFaction: "magyo" as const, disguised: false, sectGrudge: 0 };
  assert.equal(sectAccessDecision({ ...accessBase, playerFaction: "sapa",
    isMember: false, tier: "guest", hasPermit: true }).allowed, true);
  assert.equal(sectAccessDecision({ ...accessBase, playerFaction: "sapa",
    isMember: false, tier: "core", hasPermit: true }).allowed, false,
    "손님도 정상 테라스는 제한");
  assert.equal(sectAccessDecision({ ...accessBase, playerFaction: "magyo",
    isMember: true, tier: "core", hasPermit: false }).allowed, true,
    "소속 교도는 핵심까지 자유");
});

test("개방 분타 레이아웃: 낙양 길목·분타 마당·사당 안쪽과 지정 스승 정합", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const data = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  const arts = read("martial-arts.json").arts;
  const { validateHubLayouts, hubLayoutById, isOpenBuilding, zoneAt } =
    await import("../src/core/hub-layout.ts");
  const { hubArrivalRadius, hubWorldPos } =
    await import("../src/core/geography.ts");
  const { zoneKindAccessTier, sectAccessDecision } =
    await import("../src/core/sect-access.ts");

  assert.deepEqual(validateHubLayouts(data,
    worldmap.locations.map((l: { id: string }) => l.id)), []);
  const hub = hubLayoutById(data, "gaebang")!;
  assert.ok(hub, "개방 분타 레이아웃이 있어야 한다");
  assert.deepEqual(hub.bounds, { minX: -156.8, maxX: 156.8, minZ: -184.8, maxZ: 184.8 });
  assert.deepEqual(hub.travelPoint, { x: 0, z: 173.6 });
  assert.deepEqual(hub.spawnPoints?.start, { x: 0, z: -11.2 },
    "개방 출신 시작 자리(마당) 유지");
  const loc = worldmap.locations.find((l: any) => l.id === "gaebang");
  assert.deepEqual(loc.travelPoint, hub.travelPoint, "월드맵 역참 동기화");
  assert.equal(hubArrivalRadius("gaebang"), 212);
  // 낙양(330)과 도착 반경이 겹치지 않는다 (중심 거리 803m)
  const a = hubWorldPos("gaebang")!, b = hubWorldPos("luoyang")!;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >
    hubArrivalRadius("gaebang") + hubArrivalRadius("luoyang"),
    "개방-낙양 도착 반경 무겹침");
  const tierAt = (x: number, z: number) =>
    zoneKindAccessTier(zoneAt(hub, x, z)?.kind);
  assert.equal(tierAt(0, 148.4), "public", "낙양 길목 공개");
  assert.equal(tierAt(0, 72.8), "public", "분타 앞길 공개 (허락 창구)");
  assert.equal(tierAt(0, -11.2), "guest", "분타 마당은 허락받은 손님까지");
  assert.equal(tierAt(0, -95.2), "core", "사당 안쪽은 소속원만");
  assert.ok(hub.npcs.filter((n) => n.job === "guard").length >= 3, "문지기");
  const halls = hub.elements.filter((e) => e.kind === "hall");
  assert.ok(halls.length >= 30 && halls.filter((e) => isOpenBuilding(e)).length >= 20,
    `건물 ${halls.length}채`);
  for (const sign of ["길목객잔", "객전", "제자 반당", "정보 교환소",
                      "분타 사당", "정보각", "장서각"])
    assert.ok(halls.some((e) => e.sign === sign), `간판 ${sign}`);
  // 지정 스승 3인이 무공 데이터와 id·이름·구역 등급이 맞는다
  for (const art of arts.filter((x: any) => x.sectId === "gaebang")) {
    const t = hub.npcs.find((n) => n.id === art.teacherNpcId);
    assert.ok(t && t.name === art.teacherName,
      `${art.name} 지정 스승 ${art.teacherName} 스폰`);
  }
  const guest = sectAccessDecision({ playerFaction: "nangin",
    hubFaction: "jeongpa", isMember: false, tier: "guest",
    hasPermit: false, disguised: false, sectGrudge: 0 });
  assert.equal(guest.requiredAction, "ask_gate", "외인은 문지기 허락 필요");
  const member = sectAccessDecision({ playerFaction: "jeongpa",
    hubFaction: "jeongpa", isMember: true, tier: "core",
    hasPermit: false, disguised: false, sectGrudge: 0 });
  assert.equal(member.allowed, true, "소속원은 사당 안쪽 자유");
});

test("주이야기 목표 문구: 모든 단계가 장소+인물+행동을 명시한다", () => {
  const texts: string[] = [];
  for (let stage = 0; stage <= 5; stage++) {
    const s = emptyStoryState();
    s.stage = stage;
    if (stage >= 4) s.branch = "sapa";
    texts.push(storyObjectiveText(s));
  }
  // 2막 전 단계 + 3막 전 단계 (정파식 약속 이행 경로)
  const done = act1Done("orthodox", "honor");
  for (let act2Stage = 0; act2Stage <= 3; act2Stage++)
    texts.push(storyObjectiveText({ ...done, act2Stage }));
  for (let act3Stage = 0; act3Stage <= 4; act3Stage++)
    texts.push(storyObjectiveText({ ...done, act2Stage: 4, act3Stage,
      act3Choice: act3Stage >= 3 ? "jeongpa" : null }));
  for (const t of texts) {
    assert.match(t, /말을 걸어/, `행동 명시: ${t}`);
    assert.match(t, /객잔 마을|낙양|개봉/, `장소 명시: ${t}`);
    assert.match(t, /설연화|구무진|적소천|대표/, `인물 명시: ${t}`);
  }
  assert.match(texts[3], /설연화·구무진·적소천 중 한 명/);
  assert.match(texts[3], /정파식\/사파식\/마교식\/홀로/);
});

test("거점 내 의뢰 확충·건물 확대: 초반 거점 안에서 콘텐츠가 이어진다 (2026-12-28)", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => JSON.parse(readFileSync(
    new URL(`../data/${f}`, import.meta.url), "utf8"));
  const pool = read("quests.json");
  const layouts = read("hub-layouts.json");
  const worldmap = read("worldmap.json");
  const { generateQuestOffers, validateQuestTemplates, questOfferCap,
    questHubQuota, QUEST_REFRESH_GAME_MIN } = await import("../src/core/quests.ts");
  const { hubWorldPos, HUB_SCALE } = await import("../src/core/geography.ts");

  // 풀 규모: 거점 내 의뢰가 대부분이고, 거점 내 템플릿은 거점 밖 단계가 없다
  assert.deepEqual(validateQuestTemplates(pool), []);
  const hubTemplates = pool.templates.filter((t: any) => t.scope === "hub");
  assert.ok(pool.templates.length >= 80, `템플릿 ${pool.templates.length}종`);
  assert.ok(hubTemplates.length >= 60, `거점 내 ${hubTemplates.length}종`);
  for (const t of hubTemplates)
    for (const st of t.stages)
      assert.ok(!st.kind.endsWith("_field") && st.kind !== "deliver_dest",
        `${t.id} 거점 밖 단계 ${st.kind}`);
  // 심부름·수집·대화·비무·배달 성격이 골고루 있다
  const kinds = new Set(hubTemplates.flatMap((t: any) => t.stages.map((s: any) => s.kind)));
  for (const k of ["talk_target", "collect_hub", "defeat_spawn_hub"])
    assert.ok(kinds.has(k), `단계 ${k}`);

  const inferJob = (name: string, role: string) =>
    /점소이/.test(name) ? "waiter" : /객잔 주인/.test(name) ? "innkeeper" :
    /거지/.test(name) ? "beggar" : /상인/.test(name) ? "merchant" :
    role === "hero" ? "patrol" : role === "bandit" ? "bandit" :
    role === "sapa" ? "sapa" : role === "martial" ? "martial" : "resident";
  const hubInfo = (loc: any) => {
    const layout = layouts.layouts.find((l: any) => l.id === loc.id);
    const w = hubWorldPos(loc.id) || { x: 0, z: 0 };
    const zoneKind: Record<string, string> = {};
    for (const z of layout?.zones || []) zoneKind[z.id] = z.kind;
    return { id: loc.id, name: loc.name, kind: loc.kind, template: loc.template,
      faction: loc.faction, worldX: w.x, worldZ: w.z,
      npcs: layout ? layout.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
        id: n.id, name: n.name, job: n.job || inferJob(n.name, n.role),
        role: n.role, zoneKind: zoneKind[n.zone] || n.zone || null }))
        : loc.npcs.map((n: any, i: number) => ({ id: `${loc.id}_npc${i + 1}`,
            name: n.name, job: inferJob(n.name, n.role), role: n.role, zoneKind: null })) };
  };
  const locations = worldmap.locations.map(hubInfo);
  const offersOver = (hubId: string, periods: number, extra: any = {}) => {
    const out: any[] = [];
    for (let period = 0; period < periods; period++)
      out.push(...generateQuestOffers(pool.templates, {
        seed: 20261228, gameMin: period * QUEST_REFRESH_GAME_MIN + 540,
        faction: "nangin", standing: 15, credit: 40,
        hub: locations.find((l: any) => l.id === hubId), locations,
        cooldownUntil: {}, activeTemplateIds: [], ...extra }));
    return out;
  };
  // 시작 거점(객잔 마을)에서도 거점 내 의뢰만으로 여러 건이 돈다
  const inn = offersOver("inn_village", 40);
  const innHub = inn.filter((q) => q.scope === "hub");
  assert.ok(innHub.length >= 80, `객잔 마을 거점 내 의뢰 ${innHub.length}건/40구간`);
  assert.ok(new Set(innHub.map((q) => q.templateId)).size >= 10,
    `객잔 마을 의뢰 종류 ${new Set(innHub.map((q) => q.templateId)).size}종`);
  assert.ok(!innHub.some((q) => q.giver === "bandit"), "도적은 의뢰인이 아니다");
  // 도시·문파·사파·접경에서도 거점 내 의뢰가 과반이다 (상한·쿼터)
  for (const [hubId, extra] of [["hangzhou", {}], ["huashan", { faction: "jeongpa", standing: 30 }],
      ["heukdo", { faction: "sapa" }], ["border_market", {}]] as const) {
    const offers = offersOver(hubId, 40, extra);
    const hubCount = offers.filter((q) => q.scope === "hub").length;
    assert.ok(offers.length > 0, `${hubId} 의뢰 있음`);
    assert.ok(hubCount / offers.length >= 0.6,
      `${hubId} 거점 내 비율 ${hubCount}/${offers.length}`);
  }
  assert.equal(questOfferCap("city"), 12);
  assert.equal(questOfferCap("border"), 9);
  assert.equal(questOfferCap("village"), 7);
  assert.ok(questHubQuota("city") >= 8);

  // 건물·거점 확대: 레이아웃 hubScale과 대표 건물 footprint
  assert.equal(HUB_SCALE, 2.8);
  assert.equal(layouts.hubScale, 2.8);
  const innLayout = layouts.layouts.find((l: any) => l.id === "inn_village");
  const innBuilding = innLayout.elements.find((e: any) => e.kind === "inn_building");
  assert.ok(innBuilding.w >= 19 && innBuilding.d >= 13,
    `객잔 ${innBuilding.w}x${innBuilding.d}m (실내 활동 공간)`);
  const halls = layouts.layouts.flatMap((l: any) =>
    l.elements.filter((e: any) => e.kind === "hall" && e.sign));
  const avgW = halls.reduce((a: number, e: any) => a + e.w, 0) / halls.length;
  assert.ok(avgW >= 12, `이름 붙은 건물 평균 폭 ${avgW.toFixed(1)}m`);
});
