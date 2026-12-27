import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAGYO_FACTIONS, MAGYO_LADDER, MAGYO_LEADER, MAGYO_LEADER_COOLDOWN_MIN,
  MAGYO_LEADER_ID, MAGYO_PLEDGE_COST, applyMagyoErrandSupport,
  emptyMagyoState, forfeitMagyoChallenge, issueMagyoChallenge,
  magyoErrandFaction, magyoFactionOfNpc, magyoFactionPerks,
  magyoFactionSupport, magyoIncomingCandidate, magyoLeaderEligibility,
  magyoLeaderRank, magyoRankTitle, magyoSupportingFactions,
  pledgeMagyoFaction, resolveMagyoDuel, resolveMagyoLeaderDuel,
  sanitizeMagyoState,
} from "../src/core/magyo.ts";
import type { MagyoState } from "../src/core/magyo.ts";

const ctx = { isMember: true, atHub: true, gameMin: 10000, duelActive: false,
  playerHp: 200, contribution: 200 };

/** 사다리를 전부 꺾어 서열 2위까지 오른 상태. */
function climbToRank2(): MagyoState {
  let st = emptyMagyoState();
  for (const rung of MAGYO_LADDER)
    st = resolveMagyoDuel(st, rung.npcId, true, "challenge", 600).state;
  return st;
}
/** 교주전 자격을 갖춘 상태 (서열 2위 + 파벌 2곳 지지 55+). */
function leaderReady(): MagyoState {
  const st = climbToRank2();
  st.factionSupport = { blood: 60, envoy: 58, guardian: 30 };
  return st;
}

test("파벌 정의: 혈마당·사자당·호법당이 건물·서열 인물·교도와 연결된다", () => {
  assert.deepEqual(MAGYO_FACTIONS.map((f) => f.name),
    ["혈마당", "사자당", "호법당"]);
  for (const f of MAGYO_FACTIONS) {
    assert.equal(f.building, f.name, "본산 건물과 같은 이름");
    assert.ok(f.memberNpcIds.length >= 2, `${f.name} 소속 서열 인물`);
    for (const id of f.memberNpcIds)
      assert.ok(MAGYO_LADDER.some((r) => r.npcId === id), `${id} 사다리 인물`);
    assert.equal(magyoFactionOfNpc(f.discipleNpcId)?.id, f.id, "당 교도 연결");
    assert.equal(magyoErrandFaction(f.errandKind).id, f.id, "의뢰-파벌 연결");
  }
  assert.equal(magyoFactionOfNpc("magyo_rank_bloodhall")?.id, "blood");
  assert.equal(magyoFactionOfNpc("magyo_rank_leftenvoy")?.id, "envoy");
  assert.equal(magyoFactionOfNpc("magyo_hq_npc1")?.id, "guardian");
  assert.equal(magyoFactionOfNpc("magyo_hq_npc3"), null, "하위 교도는 무소속");
  const st = emptyMagyoState();
  for (const f of MAGYO_FACTIONS)
    assert.equal(magyoFactionSupport(st, f.id), 20, "초기 지지도");
});

test("파벌 지지도 경로: 교내 의뢰·서열전·후원으로 움직이고 대가가 있다", () => {
  const st = emptyMagyoState();
  // 교내 의뢰: 순찰=호법당, 전언=사자당, 산문 경계=혈마당이 크게 오른다
  const patrol = applyMagyoErrandSupport(st, "patrol", true);
  assert.equal(patrol.factionSupport.guardian, 28);
  assert.equal(patrol.factionSupport.blood, 22);
  const message = applyMagyoErrandSupport(st, "message", true);
  assert.equal(message.factionSupport.envoy, 28);
  const gate = applyMagyoErrandSupport(st, "gate_guard", true);
  assert.equal(gate.factionSupport.blood, 28);
  // 포기하면 그 당의 신뢰를 잃는다
  const abandoned = applyMagyoErrandSupport(st, "patrol", false);
  assert.equal(abandoned.factionSupport.guardian, 14);
  assert.equal(st.factionSupport.guardian, 20, "원본 불변");
  // 서열전: 소속 파벌 강자를 꺾으면 그 당이 인정하고 다른 당은 경계한다
  const win = resolveMagyoDuel(
    { ...emptyMagyoState(), playerRank: 11 }, "magyo_rank_bloodhall",
    true, "challenge", 600);
  assert.equal(win.supportDelta.blood, 12);
  assert.equal(win.supportDelta.envoy, -2);
  assert.equal(win.state.factionSupport.blood, 32);
  const lose = resolveMagyoDuel(
    { ...emptyMagyoState(), playerRank: 11 }, "magyo_rank_bloodhall",
    false, "challenge", 600);
  assert.equal(lose.supportDelta.blood, -4, "패배는 위신 하락");
  // 사다리를 다 오르면 세 파벌 모두 혜택 구간(40)에 닿는다
  const top = climbToRank2();
  assert.equal(top.playerRank, 2);
  for (const f of MAGYO_FACTIONS)
    assert.ok(magyoFactionSupport(top, f.id) >= 40,
      `${f.name} ${magyoFactionSupport(top, f.id)}`);
  // 후원: 금화를 내고 한 파벌을 올리면 다른 파벌이 식고, 하루 1회 제한
  const pledge = pledgeMagyoFaction(st, "blood", 5, 100);
  assert.equal(pledge.ok, true);
  assert.equal(pledge.cost, MAGYO_PLEDGE_COST);
  assert.equal(pledge.state.factionSupport.blood, 27);
  assert.equal(pledge.state.factionSupport.envoy, 18);
  assert.equal(pledgeMagyoFaction(pledge.state, "blood", 5, 100).ok, false,
    "같은 날 같은 파벌 재후원 불가");
  assert.equal(pledgeMagyoFaction(pledge.state, "envoy", 5, 100).ok, true,
    "다른 파벌은 같은 날 가능");
  assert.equal(pledgeMagyoFaction(st, "blood", 5, 10).ok, false, "금화 부족");
  assert.match(pledgeMagyoFaction(st, "blood", 5, 10).reason, /후원금/);
});

test("파벌 혜택: 지지 40 이상이면 배급·의뢰 보상·도전장 기한이 실제로 달라진다", () => {
  const st = emptyMagyoState();
  assert.deepEqual(magyoFactionPerks(st),
    { supplyHealBonus: 0, errandGoldBonus: 0, challengeGraceMin: 0 });
  st.factionSupport = { blood: 40, envoy: 55, guardian: 41 };
  const perks = magyoFactionPerks(st);
  assert.equal(perks.supplyHealBonus, 20, "혈마당: 배급 회복 보너스");
  assert.equal(perks.errandGoldBonus, 15, "사자당: 의뢰 금화 보너스");
  assert.equal(perks.challengeGraceMin, 1440, "호법당: 도전장 기한 +1일");
  // 호법당 혜택은 도전장 발급에 실제로 반영된다
  const issued = issueMagyoChallenge(
    { ...st, playerRank: 17 }, "magyo_rank_bloodhand", 1000);
  assert.equal(issued.pendingChallenge?.expiresAtGameMin, 1000 + 2880);
  const noGrace = issueMagyoChallenge(
    { ...emptyMagyoState(), playerRank: 17 }, "magyo_rank_bloodhand", 1000);
  assert.equal(noGrace.pendingChallenge?.expiresAtGameMin, 1000 + 1440);
  // 교주 등극 보너스가 얹힌다
  const leader = { ...st, isLeader: true, playerRank: 1 };
  assert.equal(magyoFactionPerks(leader).supplyHealBonus, 40);
  assert.equal(magyoFactionPerks(leader).errandGoldBonus, 35);
});

test("교주전 자격: 서열 2위·공헌·파벌 과반 지지가 모두 필요하고 부족분이 보인다", () => {
  const fresh = magyoLeaderEligibility(emptyMagyoState(), ctx);
  assert.equal(fresh.ok, false);
  assert.ok(fresh.missing.some((m) => m.includes("서열 2위")), "서열 부족 표시");
  assert.ok(fresh.missing.some((m) => m.includes("파벌")), "파벌 부족 표시");
  // 서열 2위까지 올라도 파벌 지지가 모자라면 막힌다
  const top = climbToRank2();
  const noSupport = magyoLeaderEligibility(top, ctx);
  assert.equal(noSupport.ok, false);
  assert.equal(noSupport.missing.length, 1, "파벌만 부족");
  assert.match(noSupport.missing[0], /혈마당 40/);
  // 파벌 2곳 55+면 자격 충족, 1곳만이면 부족
  assert.equal(magyoLeaderEligibility(leaderReady(), ctx).ok, true);
  const oneFaction = climbToRank2();
  oneFaction.factionSupport = { blood: 90, envoy: 54, guardian: 54 };
  assert.equal(magyoLeaderEligibility(oneFaction, ctx).ok, false);
  assert.equal(magyoSupportingFactions(oneFaction).length, 1);
  // 공헌·소속·장소·체력·도전장·쿨다운도 각각 막고 이유를 준다
  const ready = leaderReady();
  assert.match(magyoLeaderEligibility(ready,
    { ...ctx, contribution: 50 }).missing.join(), /공헌 120/);
  assert.equal(magyoLeaderEligibility(ready,
    { ...ctx, isMember: false }).ok, false);
  assert.equal(magyoLeaderEligibility(ready,
    { ...ctx, atHub: false }).ok, false);
  assert.equal(magyoLeaderEligibility(ready,
    { ...ctx, playerHp: 5 }).ok, false);
  const pending = issueMagyoChallenge(ready, "magyo_rank_rightguardian", 9000);
  assert.match(magyoLeaderEligibility(pending, ctx).missing.join(), /도전장/);
  const cooled = { ...ready, leaderCooldownUntil: ctx.gameMin + 1440 };
  assert.match(magyoLeaderEligibility(cooled, ctx).missing.join(), /재도전/);
  assert.equal(MAGYO_LEADER.maxHp > MAGYO_LADDER.at(-1)!.maxHp, true,
    "교주는 좌호법보다 강하다");
});

test("교주전 승리: 등극·보상·반대 파벌 반발·전 교주 원한과 복위 예약", () => {
  const ready = leaderReady();
  const win = resolveMagyoLeaderDuel(ready, true, "challenge", 10000);
  assert.equal(win.rankBefore, 2);
  assert.equal(win.rankAfter, 1);
  assert.equal(win.state.isLeader, true);
  assert.equal(win.state.playerRank, 1);
  assert.equal(magyoRankTitle(1), "천마교주");
  assert.equal(magyoLeaderRank(win.state), 2, "전 교주는 2위");
  assert.ok(win.contribution > 0 && win.gold > 0 && win.grudge > 0);
  assert.equal(win.itemId, "spirit_herb");
  assert.equal(win.supportDelta.blood, 10, "지지 파벌은 굳어진다");
  assert.equal(win.supportDelta.guardian, -15, "반대 파벌은 반발한다");
  assert.equal(win.state.nextIncomingAt, 10000 + 2 * 1440, "복위 도전 예약");
  assert.equal(win.state.leaderAttempts, 1);
  assert.equal(ready.isLeader, false, "원본 불변");
  // 등극 뒤에는 사다리 하극상 후보가 없고, 다시 도전할 수도 없다
  assert.equal(magyoIncomingCandidate(win.state, {}), null);
  assert.equal(magyoLeaderEligibility(win.state, ctx).ok, false);
});

test("교주전 패배: 서열 유지·상실·전 파벌 위신 하락·3일 쿨다운", () => {
  const ready = leaderReady();
  const lose = resolveMagyoLeaderDuel(ready, false, "challenge", 10000);
  assert.equal(lose.rankAfter, 2);
  assert.equal(lose.state.isLeader, false);
  assert.ok(lose.contribution < 0 && lose.gold < 0 && lose.grudge > 0);
  assert.equal(lose.supportDelta.blood, -5);
  assert.equal(lose.state.leaderCooldownUntil,
    10000 + MAGYO_LEADER_COOLDOWN_MIN);
  assert.equal(magyoLeaderEligibility(lose.state,
    { ...ctx, gameMin: 10000 + 1440 }).ok, false, "쿨다운 중 재도전 불가");
  // 패배로 사자당 지지(58→53)가 기준 아래로 떨어져, 쿨다운이 끝나도
  // 지지를 다시 쌓아야 재도전할 수 있다
  const afterCooldown = magyoLeaderEligibility(lose.state,
    { ...ctx, gameMin: 10000 + MAGYO_LEADER_COOLDOWN_MIN });
  assert.equal(afterCooldown.ok, false);
  assert.match(afterCooldown.missing.join(), /파벌/);
  const rebuilt = applyMagyoErrandSupport(lose.state, "message", true);
  assert.equal(magyoLeaderEligibility(rebuilt,
    { ...ctx, gameMin: 10000 + MAGYO_LEADER_COOLDOWN_MIN }).ok, true,
    "전언 의뢰로 사자당 지지를 되살리면 재도전 가능");
});

test("교주 방어전: 전 교주 복위 도전의 승패·거부 대가", () => {
  const crowned = resolveMagyoLeaderDuel(leaderReady(), true, "challenge",
    10000).state;
  const issued = issueMagyoChallenge(crowned, MAGYO_LEADER_ID, 13000);
  assert.equal(issued.pendingChallenge?.npcId, MAGYO_LEADER_ID);
  // 방어 승리: 자리 유지 + 보상, 다음 복위 도전 예약
  const defWin = resolveMagyoLeaderDuel(issued, true, "defense", 13500);
  assert.equal(defWin.rankAfter, 1);
  assert.equal(defWin.state.isLeader, true);
  assert.equal(defWin.state.pendingChallenge, null);
  assert.ok(defWin.contribution > 0 && defWin.grudge > 0);
  // 방어 패배: 서열 2위로 폐위 + 쿨다운 + 전 파벌 하락
  const defLose = resolveMagyoLeaderDuel(issued, false, "defense", 13500);
  assert.equal(defLose.rankAfter, 2);
  assert.equal(defLose.state.isLeader, false);
  assert.equal(magyoLeaderRank(defLose.state), 1, "전 교주 복위");
  assert.equal(defLose.supportDelta.envoy, -8);
  assert.equal(defLose.state.leaderCooldownUntil,
    13500 + MAGYO_LEADER_COOLDOWN_MIN);
  // 거부/기한 초과: 싸우지 않고 자리를 내준다
  const forfeit = forfeitMagyoChallenge(issued, 13500)!;
  assert.equal(forfeit.rankAfter, 2);
  assert.equal(forfeit.state.isLeader, false);
  assert.equal(forfeit.supportDelta.blood, -10);
  assert.ok(forfeit.contribution < 0 && forfeit.credit < 0);
});

test("세이브 호환: 구버전은 기본 지지도, 깨진 값 정리, 등극 상태 복원", () => {
  // 파벌/교주 필드가 없는 구버전 세이브
  const old = sanitizeMagyoState({ playerRank: 11, wins: 3,
    opponentRanks: { magyo_hq_npc3: 24 } });
  assert.equal(old.playerRank, 11);
  assert.deepEqual(old.factionSupport, { blood: 20, envoy: 20, guardian: 20 });
  assert.equal(old.isLeader, false);
  assert.deepEqual(sanitizeMagyoState(undefined), emptyMagyoState());
  // 깨진 지지도/후원 기록은 클램프·기본값으로
  const dirty = sanitizeMagyoState({ playerRank: 2,
    factionSupport: { blood: 250, envoy: -5, guardian: "많음", unknown: 99 },
    factionPledgeDay: { blood: 3.7 }, isLeader: "yes",
    leaderCooldownUntil: -100, leaderAttempts: 2.9 });
  assert.deepEqual(dirty.factionSupport, { blood: 100, envoy: 0, guardian: 20 });
  assert.equal(dirty.factionPledgeDay.blood, 3);
  assert.equal(dirty.isLeader, false);
  assert.equal(dirty.leaderCooldownUntil, 0);
  assert.equal(dirty.leaderAttempts, 2);
  // 등극 상태 왕복
  const crowned = resolveMagyoLeaderDuel(leaderReady(), true, "challenge",
    10000).state;
  const restored = sanitizeMagyoState(JSON.parse(JSON.stringify(crowned)));
  assert.equal(restored.isLeader, true);
  assert.equal(restored.playerRank, 1);
  assert.deepEqual(restored.factionSupport, crowned.factionSupport);
  // 서열 1위인데 등극 기록이 없으면 등극으로 복원, 복위 도전장도 유지
  const issued = issueMagyoChallenge(crowned, MAGYO_LEADER_ID, 13000);
  const restoredPending = sanitizeMagyoState(
    JSON.parse(JSON.stringify(issued)));
  assert.equal(restoredPending.pendingChallenge?.npcId, MAGYO_LEADER_ID);
  assert.equal(sanitizeMagyoState({ playerRank: 1 }).isLeader, true);
  // 교주가 아닌데 걸린 복위 도전장, 교주에게 걸린 사다리 도전장은 버린다
  assert.equal(sanitizeMagyoState({ playerRank: 2, pendingChallenge:
    { npcId: MAGYO_LEADER_ID, issuedAtGameMin: 0, expiresAtGameMin: 1 } })
    .pendingChallenge, null);
  assert.equal(sanitizeMagyoState({ playerRank: 1, isLeader: true,
    pendingChallenge: { npcId: "magyo_hq_npc1", issuedAtGameMin: 0,
      expiresAtGameMin: 1 } }).pendingChallenge, null);
});
