import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOWN_RELOCATE_COUNT, DOWN_WINDOW_GAME_MIN, RECOVER_GRACE_SEC,
  chooseSafeHub, disperseHostiles, emptyDownRecovery, hubSafetyRank,
  pruneDowns, recordDown, recoverGraceActive, recoveryConsequence, sanitizeDownRecovery,
} from "../src/game/down-recovery.js";
import {
  DOWN_RELOCATE_COUNT as CORE_COUNT,
  DOWN_WINDOW_GAME_MIN as CORE_WINDOW,
  RECOVER_GRACE_SEC as CORE_GRACE,
  chooseSafeHub as coreChooseSafeHub,
  recordDown as coreRecordDown,
  recoveryConsequence as coreRecoveryConsequence,
} from "../src/core/down-recovery.ts";
import { repairGameSave, validateGameSave } from "../src/core/save.ts";

test("쓰러짐: 적대 NPC 전원의 표적이 풀리고 흩어진다", () => {
  const npcs = [
    { id: "wolf_pack_bandit", active: true, hostileT: 30, fleeT: 0, pos: { x: 2, z: 0 } },
    { id: "sect_disciple", active: true, hostileT: 20, fleeT: 0, pos: { x: -5, z: 3 } },
    { id: "far_hunter", active: true, hostileT: 12, fleeT: 0, pos: { x: 90, z: 0 } },
    { id: "surrendered", active: true, hostileT: 10, surrendered: true, pos: { x: 1, z: 0 } },
    { id: "downed_foe", active: true, hostileT: 10, downed: true, pos: { x: 1, z: 0 } },
    { id: "bystander", active: true, hostileT: 0, fleeT: 0, pos: { x: 3, z: 0 } },
  ];
  const dispersed = disperseHostiles(npcs, { x: 0, z: 0 });
  assert.equal(dispersed, 3);
  assert.equal(npcs[0].hostileT, 0);
  assert.ok(npcs[0].fleeT > 0, "가까운 적대는 물러난다");
  assert.equal(npcs[1].hostileT, 0);
  assert.ok(npcs[1].fleeT > 0);
  assert.equal(npcs[2].hostileT, 0, "먼 적대도 표적은 풀린다");
  assert.equal(npcs[2].fleeT, 0, "먼 개체는 굳이 도망치지 않는다");
  assert.equal(npcs[3].hostileT, 10, "항복한 자는 건드리지 않는다");
  assert.equal(npcs[5].fleeT, 0, "구경꾼은 흩어지지 않는다");
});

test("쓰러짐: 공식 대결 상대는 흩어짐 대상에서 제외된다", () => {
  const opponent = { active: true, hostileT: 30, fleeT: 0, pos: { x: 1, z: 0 } };
  const other = { active: true, hostileT: 30, fleeT: 0, pos: { x: 2, z: 0 } };
  const dispersed = disperseHostiles([opponent, other], { x: 0, z: 0 },
    { duelOpponent: opponent });
  assert.equal(dispersed, 1);
  assert.equal(opponent.hostileT, 30);
  assert.equal(other.hostileT, 0);
});

test("회복 유예: 쓰러짐·유예 중에는 적대가 붙지 않고, 선공하면 끝난다", () => {
  assert.equal(recoverGraceActive({ downed: true, recoverGraceT: 0 }), true);
  assert.equal(recoverGraceActive({ downed: false, recoverGraceT: RECOVER_GRACE_SEC }), true);
  // 먼저 공격하면 actions/wildlife가 recoverGraceT를 0으로 만든다
  const p = { downed: false, recoverGraceT: RECOVER_GRACE_SEC };
  p.recoverGraceT = 0;
  assert.equal(recoverGraceActive(p), false, "재도발 뒤에는 정상 재적대 가능");
  assert.equal(recoverGraceActive(null), false);
  assert.equal(RECOVER_GRACE_SEC, CORE_GRACE, "코어 미러 수치 일치");
});

test("반복 쓰러짐: 창 안에서 3번째면 안전 이동, 오래된 기록은 만료", () => {
  let rec = recordDown(emptyDownRecovery(), 1000);
  assert.equal(rec.count, 1);
  assert.equal(rec.relocate, false);
  rec = recordDown(rec.state, 1005);
  assert.equal(rec.count, 2);
  assert.equal(rec.relocate, false);
  rec = recordDown(rec.state, 1012);
  assert.equal(rec.count, DOWN_RELOCATE_COUNT);
  assert.equal(rec.relocate, true, "짧은 시간에 3번째 쓰러짐은 옮겨져 일어난다");

  // 창을 벗어난 기록은 세지 않는다
  const stale = recordDown({ downs: [1000, 1005] }, 1000 + DOWN_WINDOW_GAME_MIN + 1);
  assert.equal(stale.count, 2, "가장 오래된 기록은 만료되고 새 기록만 남는다");
  assert.equal(stale.relocate, false);
  assert.deepEqual(pruneDowns([100, "x", NaN, 99999], 120), [100],
    "깨진 값·미래 시각은 버린다");
  assert.equal(DOWN_WINDOW_GAME_MIN, CORE_WINDOW);
  assert.equal(DOWN_RELOCATE_COUNT, CORE_COUNT);
  assert.equal(coreRecordDown({ downs: [0, 1] }, 2).relocate, true);
});

test("세이브: 쓰러짐 기록 sanitize와 구버전 호환", () => {
  assert.deepEqual(sanitizeDownRecovery(undefined, 1000), { downs: [] });
  assert.deepEqual(sanitizeDownRecovery(null, 1000), { downs: [] });
  assert.deepEqual(sanitizeDownRecovery({ downs: "깨짐" }, 1000), { downs: [] });
  assert.deepEqual(
    sanitizeDownRecovery({ downs: [990, 995, 100, -5, "x"] }, 1000),
    { downs: [990, 995] }, "오래된 기록·깨진 값은 만료/제거");

  const base = {
    schemaVersion: 1, faction: "nangin", locationId: "inn_village",
    savedAtGameMin: 1000, gameMin: 1000, timeScale: 6, debt: 0,
    questSeed: 1, roadEventSeq: 0, eventSeq: 0,
    player: {
      pos: { x: 0, y: 0, z: 0 }, yaw: 0, hp: 50, maxHp: 100, energy: 50,
      gold: 0, standing: 0, credit: 0, heat: 0, accusationCount: 0,
      injuryT: 0, satietyUntil: 0, drunkUntil: 0, disguised: false,
    },
    wilderness: null, horse: { rented: false, mounted: false },
    ledger: [], traces: [], visited: [], roadEvents: [],
    quests: {}, cityQuests: {}, questCooldowns: {}, npcPersist: {},
    sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(base).ok, true, "구버전 세이브(기록 없음) 통과");
  assert.equal(
    validateGameSave({ ...base, downRecovery: { downs: [990, 995] } }).ok, true);
  assert.equal(
    validateGameSave({ ...base, downRecovery: { downs: ["x"] } }).ok, false);
  const repaired = repairGameSave({ ...base, downRecovery: { downs: ["x"] } });
  assert.ok(repaired, "깨진 기록은 버리고 세이브는 살린다");
  assert.equal(repaired.data.downRecovery, undefined);
});

test("안전 거점: 떨어진 중립 도시를 고르고 원수 본거지·현재 거점은 피한다", () => {
  const candidates = [
    { id: "nokrim", name: "녹림 산채", faction: "sapa", kind: "sapa", dist: 40 },
    { id: "shaolin", name: "숭산 소림사", faction: "jeongpa", kind: "sect", dist: 90 },
    { id: "luoyang", name: "낙양", faction: "neutral", kind: "city", dist: 260 },
    { id: "kaifeng", name: "개봉", faction: "neutral", kind: "city", dist: 420 },
    { id: "inn_village", name: "객잔 마을", faction: "neutral", kind: "village", dist: 180 },
  ];
  const safe = chooseSafeHub(candidates, { playerFaction: "nangin" });
  assert.equal(safe.id, "inn_village", "최소 거리 이상 떨어진 가장 가까운 중립 거점");
  assert.ok(safe.dist >= 120);

  const awayFromCurrent = chooseSafeHub(candidates,
    { playerFaction: "nangin", currentHubId: "inn_village" });
  assert.equal(awayFromCurrent.id, "luoyang", "지금 거점에서는 일어나지 않는다");

  // 마교인은 중원 도시가 아니라 본산·접경이 안전하다
  const magyoSafe = chooseSafeHub([
    { id: "xian", name: "서안", faction: "neutral", kind: "city", dist: 200 },
    { id: "border_market", name: "황사진 접경 시장", faction: "neutral", kind: "border", dist: 300 },
    { id: "magyo_outpost", name: "혈운관 접경 전초", faction: "magyo", kind: "border", dist: 380 },
  ], { playerFaction: "magyo" });
  assert.equal(magyoSafe.id, "magyo_outpost");
  assert.equal(hubSafetyRank(candidates[2], "magyo"), 9, "중원 도시는 마교인에게 위험");
  assert.equal(coreChooseSafeHub(candidates, { playerFaction: "nangin" }).id,
    "inn_village", "코어 미러 판정 일치");

  // 가까운 안전 거점밖에 없으면 거리 조건을 풀어서라도 옮긴다
  const onlyNear = chooseSafeHub([
    { id: "inn_village", name: "객잔 마을", faction: "neutral", kind: "village", dist: 30 },
  ], { playerFaction: "nangin" });
  assert.equal(onlyNear.id, "inn_village");
  assert.equal(chooseSafeHub([], { playerFaction: "nangin" }), null);
});


test("쓰러짐 원인: 전투 패배만 패배 소문 평판 -5, 추락 등 비전투는 평판 변화 없음", () => {
  assert.deepEqual(recoveryConsequence("combat"),
    { cause: "combat", standingDelta: -5, label: "패배 소문으로 평판 -5" });
  for (const cause of ["fall", "drown", "poison", "other", undefined, "unknown"]) {
    const out = recoveryConsequence(cause);
    assert.equal(out.standingDelta, 0, `${cause} 평판 변화 없음`);
    assert.ok(!out.label.includes("패배"), `${cause} 패배 문구 없음`);
    assert.ok(!out.label.includes("평판"), `${cause} 평판 문구 없음`);
  }
  assert.equal(recoveryConsequence("fall").label, "추락으로 입은 중상");
  assert.deepEqual(coreRecoveryConsequence("fall"), recoveryConsequence("fall"),
    "코어 미러 판정 일치");
  assert.deepEqual(coreRecoveryConsequence("combat"), recoveryConsequence("combat"));
});
