// magyo.js — 마교 콘텐츠: 서열전 + 하극상 + 교내 의뢰 + 파벌 정치 + 교주전
// 규칙(사다리·도전 자격·결과·의뢰·세이브 정리)은 코어 src/core/magyo.ts 미러다.
// 설계: docs/magyo.md. 본산 연무장에서 바로 위 서열에게 공식 도전해 서열을
// 맞바꾸고, 꺾인 상대의 원한이 하극상 도전으로 돌아오며, 교내 의뢰가
// 도전 사이 공헌을 쌓는 일상이다. 도전자는 유틸리티 AI(behavior.js)가
// 성격·원한·전력으로 정한다 — 하드코딩 분기가 아니다.
import { S, effMaxHp } from "./state.js";
import { clampStanding } from "./rules.js";
import { toast } from "./ui.js";
import { makeNpc } from "./characters.js";
import { uniqueNpcProfile, attachUniqueNpcProfile } from "./npc-profiles.js";
import { assignSchedules } from "./schedule.js";
import { decideForNpc } from "./behavior.js";
import { addLedger } from "./systems.js";
import { affiliation, gainContribution, rankName } from "./sects.js";
import { grantItem, itemDefById } from "./economy.js";
import { playSfx } from "./audio.js";
import { setArmed } from "./armed.js";
import { frontRankDelta, shiftFrontline } from "./frontline.js";
import { atLocalHeight, isNearLocalGround } from "./height-rules.js";
import { subjectJosa } from "./josa.js";

// ---------- 코어 미러 (src/core/magyo.ts와 같은 규칙) ----------
export const MAGYO_HUB_ID = "magyo_hq";
export const MAGYO_SUPERVISOR_ID = "magyo_hq_npc2";
export const MAGYO_ARENA = { x: 0, z: -54.88, y: 12.61, radius: 19.6 }; // 2.8배 확대
export const MAGYO_START_RANK = 24;
export const MAGYO_CHALLENGE_COOLDOWN_MIN = 12 * 60;
export const MAGYO_INCOMING_INTERVAL_MIN = 2 * 1440;
export const MAGYO_PENDING_EXPIRE_MIN = 1440;

export const MAGYO_LADDER = [
  { npcId: "magyo_hq_npc3", name: "교도", title: "하위 교도", rank: 20,
    maxHp: 75, dmg: 5, speed: 4.2, color: 0x4a3a4a,
    line: "중원 놈들은 우리를 마두라 부르지. 서열전? 덤벼 봐라.",
    spot: [-16.8, 21, 4.33] },
  { npcId: "magyo_rank_bloodhand", name: "혈수객", title: "정예 후보", rank: 17,
    maxHp: 95, dmg: 6, speed: 4.4, color: 0x6a2a3a,
    line: "내 자리가 탐나면 피로 값을 치러라.",
    spot: [16.8, 21, 4.33] },
  { npcId: "magyo_rank_ironpalm", name: "철사장", title: "정예교도", rank: 14,
    maxHp: 115, dmg: 7, speed: 4.5, color: 0x3a3a4a,
    line: "장법 한 번에 뼈가 울릴 것이다. 각오했나?",
    spot: [-16.8, -18.2, 8.47] },
  { npcId: "magyo_rank_yinpung", name: "음풍당주", title: "당주", rank: 11,
    maxHp: 140, dmg: 8, speed: 4.6, color: 0x2a3a4a,
    line: "바람 소리가 들리면 이미 늦은 것이다.",
    spot: [16.8, -18.2, 8.47] },
  { npcId: "magyo_rank_bloodhall", name: "혈마당주", title: "당주", rank: 8,
    maxHp: 170, dmg: 9, speed: 4.7, color: 0x7a1f2a,
    line: "혈마공의 맛을 보여 주마. 살아서 내려가면 인정하지.",
    spot: [-43.4, -54.88, 12.61] },
  { npcId: "magyo_rank_leftenvoy", name: "좌사자", title: "호법급", rank: 5,
    maxHp: 205, dmg: 11, speed: 4.8, color: 0x4a2a5a,
    line: "교주님의 그림자 아래, 내 서열은 함부로 노리는 게 아니다.",
    spot: [43.4, -54.88, 12.61] },
  { npcId: "magyo_rank_rightguardian", name: "우호법", title: "호법", rank: 3,
    maxHp: 240, dmg: 12, speed: 4.9, color: 0x5a1f3a,
    line: "호법의 자리는 빼앗는 자의 것이다. 그럴 만한 그릇인가?",
    spot: [-19.04, -54.88, 12.61] },
  { npcId: "magyo_hq_npc1", name: "마교 호법", title: "좌호법", rank: 2,
    maxHp: 280, dmg: 13, speed: 5.0, color: 0x2a222c,
    line: "교에 들어온 이상, 서열로 말하라. 나를 꺾으면 교주 다음이다.",
    spot: [-11.2, -54.88, 12.61] },
];
export const magyoRungById = (npcId) =>
  MAGYO_LADDER.find((r) => r.npcId === npcId) || null;
export const magyoRungIndex = (npcId) =>
  MAGYO_LADDER.findIndex((r) => r.npcId === npcId);
export function magyoRankTitle(rank) {
  if (rank <= 1) return "천마교주";
  if (rank <= 2) return "좌호법급";
  if (rank <= 5) return "호법급";
  if (rank <= 11) return "당주급";
  if (rank <= 17) return "정예교도급";
  return "하위 교도";
}
export function magyoSupplyDiscount(rank) {
  if (rank <= 5) return 1;
  if (rank <= 11) return 0.5;
  if (rank <= 17) return 0.25;
  return 0;
}


// 파벌 정치: 혈마당·사자당·호법당 지지도 (코어 미러)
export const MAGYO_FACTION_START_SUPPORT = 20;
export const MAGYO_FACTION_PERK_SUPPORT = 40;
export const MAGYO_FACTION_LEADER_SUPPORT = 55;
export const MAGYO_FACTION_LEADER_COUNT = 2;
export const MAGYO_PLEDGE_COST = 60;
export const MAGYO_PLEDGE_GAIN = 7;
export const MAGYO_FACTIONS = [
  { id: "blood", name: "혈마당", building: "혈마당",
    memberNpcIds: ["magyo_rank_bloodhall", "magyo_rank_bloodhand"],
    discipleNpcId: "magyo_hq_blood_disciple", errandKind: "gate_guard",
    desc: "무력과 접경 전선을 중히 여기는 당. 산문 경계와 서열전 승리에 반응한다.",
    perk: "지지 40+: 교내 배급 식사·치료 회복 +20" },
  { id: "envoy", name: "사자당", building: "사자당",
    memberNpcIds: ["magyo_rank_leftenvoy", "magyo_rank_yinpung"],
    discipleNpcId: "magyo_hq_envoy_disciple", errandKind: "message",
    desc: "전언·첩보·교섭을 맡는 당. 교내 전언과 후원금에 반응한다.",
    perk: "지지 40+: 교내 의뢰 보고 금화 +15냥 (전언망 후원)" },
  { id: "guardian", name: "호법당", building: "호법당",
    memberNpcIds: ["magyo_hq_npc1", "magyo_rank_rightguardian"],
    discipleNpcId: "magyo_hq_guardian_disciple", errandKind: "patrol",
    desc: "교율과 본산 수호를 맡는 당. 본산 순찰과 질서 있는 승부에 반응한다.",
    perk: "지지 40+: 하극상 도전장 응답 기한 +1일" },
];
export const magyoFactionById = (id) =>
  MAGYO_FACTIONS.find((f) => f.id === id) || null;
export function magyoFactionOfNpc(npcId) {
  return MAGYO_FACTIONS.find((f) =>
    f.memberNpcIds.includes(npcId) || f.discipleNpcId === npcId) || null;
}
export const magyoErrandFaction = (kind) =>
  MAGYO_FACTIONS.find((f) => f.errandKind === kind);

// 교주 (서열 1위 자리, 코어 미러)
export const MAGYO_LEADER_ID = "magyo_leader";
export const MAGYO_LEADER = {
  npcId: MAGYO_LEADER_ID,
  name: uniqueNpcProfile(MAGYO_LEADER_ID).name,
  formerName: `전 교주 ${uniqueNpcProfile(MAGYO_LEADER_ID).name}`,
  title: uniqueNpcProfile(MAGYO_LEADER_ID).title, rank: 1,
  maxHp: 340, dmg: 15, speed: 5.1, color: 0x1a1420,
  line: "서열 2위까지 올랐다면 알 것이다. 이 자리는 빼앗는 자의 것이다. 단, 교가 너를 따를 때만.",
  formerLine: "자리를 빼앗겼을 뿐, 교는 아직 나를 기억한다. 방심하면 되찾겠다.",
  spot: [0, -112, 12.61], // 천마전 앞 (2.8배 확대)
};
export const MAGYO_LEADER_REQUIRED_RANK = 2;
export const MAGYO_LEADER_REQUIRED_CONTRIBUTION = 120;
export const MAGYO_LEADER_COOLDOWN_MIN = 3 * 1440;

export const MAGYO_ERRANDS = {
  patrol: { title: "본산 순찰", contribution: 12, gold: 25,
    desc: "산문→중간 테라스→연무장을 돌며 본산 경계를 확인하고 보고하라." },
  message: { title: "교내 전언", contribution: 12, gold: 25,
    desc: "감독의 전언을 교도 셋에게 전하고 보고하라. 서열이 낮아도 말은 정확히." },
  gate_guard: { title: "산문 경계", contribution: 14, gold: 30,
    desc: "산문 앞에 서서 한동안 경계를 서라. 접경에서 정파 놈이 얼씬거린다." },
};
export const MAGYO_PATROL_POINTS = [
  { id: "gate", name: "산문", x: 0, z: 52.64, y: 0 },
  { id: "mid", name: "중간 테라스", x: 0, z: -18.2, y: 8.47 },
  { id: "arena", name: "연무장", x: MAGYO_ARENA.x, z: MAGYO_ARENA.z, y: MAGYO_ARENA.y },
];
export const MAGYO_GATE_POINT = { x: 0, z: 52.64, y: 0, radius: 16.8 };
export const MAGYO_GUARD_SECONDS = 15;
export function magyoErrandOffer(day) {
  const kinds = ["patrol", "message", "gate_guard"];
  return kinds[((day % 3) + 3) % 3];
}
export function magyoMessageTargets(day) {
  const ids = MAGYO_LADDER.map((r) => r.npcId);
  const start = ((day * 3) % ids.length + ids.length) % ids.length;
  return [0, 1, 2].map((i) => ids[(start + i) % ids.length]);
}
export function startMagyoErrand(kind, day) {
  return {
    kind, day,
    targets: kind === "patrol" ? MAGYO_PATROL_POINTS.map((p) => p.id)
      : kind === "message" ? magyoMessageTargets(day) : [],
    done: [], guardSec: 0, ready: false,
  };
}
export function magyoErrandStep(errand, targetId) {
  if (errand.ready || !errand.targets.includes(targetId) ||
      errand.done.includes(targetId))
    return { errand, advanced: false };
  const done = [...errand.done, targetId];
  return {
    errand: { ...errand, done, ready: done.length >= errand.targets.length },
    advanced: true,
  };
}
export function magyoErrandGuardTick(errand, dtSec, atGate) {
  if (errand.kind !== "gate_guard" || errand.ready || !atGate || dtSec <= 0)
    return { errand, advanced: false };
  const guardSec = Math.min(MAGYO_GUARD_SECONDS, errand.guardSec + dtSec);
  return {
    errand: { ...errand, guardSec, ready: guardSec >= MAGYO_GUARD_SECONDS },
    advanced: guardSec >= MAGYO_GUARD_SECONDS,
  };
}

export const emptyMagyoState = () => ({
  playerRank: MAGYO_START_RANK,
  opponentRanks: Object.fromEntries(MAGYO_LADDER.map((r) => [r.npcId, r.rank])),
  wins: 0, losses: 0, cooldownUntil: {},
  pendingChallenge: null, nextIncomingAt: null,
  errand: null, errandDoneDay: -1,
  factionSupport: { blood: MAGYO_FACTION_START_SUPPORT,
    envoy: MAGYO_FACTION_START_SUPPORT, guardian: MAGYO_FACTION_START_SUPPORT },
  factionPledgeDay: { blood: -1, envoy: -1, guardian: -1 },
  isLeader: false, leaderCooldownUntil: 0, leaderAttempts: 0,
});
export const magyoOpponentRank = (state, npcId) =>
  state.opponentRanks[npcId] ?? magyoRungById(npcId)?.rank ?? MAGYO_START_RANK;
export const magyoLeaderRank = (state) => state.isLeader ? 2 : 1;
const clampSupport = (v) => Math.max(0, Math.min(100, Math.round(v)));
export function cloneMagyoState(state) {
  return { ...state,
    opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: state.pendingChallenge ? { ...state.pendingChallenge } : null,
    errand: state.errand ? { ...state.errand,
      targets: [...state.errand.targets], done: [...state.errand.done] } : null,
    factionSupport: { ...state.factionSupport },
    factionPledgeDay: { ...state.factionPledgeDay } };
}
export const magyoFactionSupport = (state, id) =>
  clampSupport(state.factionSupport?.[id] ?? MAGYO_FACTION_START_SUPPORT);
export const magyoSupportingFactions = (state,
    threshold = MAGYO_FACTION_LEADER_SUPPORT) =>
  MAGYO_FACTIONS.filter((f) => magyoFactionSupport(state, f.id) >= threshold);
export function applyMagyoFactionDelta(state, delta) {
  const next = cloneMagyoState(state);
  for (const f of MAGYO_FACTIONS)
    if (delta[f.id]) next.factionSupport[f.id] =
      clampSupport(magyoFactionSupport(state, f.id) + delta[f.id]);
  return next;
}
const supportDiff = (before, after) => Object.fromEntries(MAGYO_FACTIONS.map(
  (f) => [f.id, magyoFactionSupport(after, f.id) -
    magyoFactionSupport(before, f.id)]));
export function magyoFactionPerks(state) {
  const has = (id) => magyoFactionSupport(state, id) >= MAGYO_FACTION_PERK_SUPPORT;
  return {
    supplyHealBonus: (has("blood") ? 20 : 0) + (state.isLeader ? 20 : 0),
    errandGoldBonus: (has("envoy") ? 15 : 0) + (state.isLeader ? 20 : 0),
    challengeGraceMin: has("guardian") ? 1440 : 0,
  };
}
export function magyoErrandSupportDelta(kind, completed) {
  const main = magyoErrandFaction(kind).id;
  return Object.fromEntries(MAGYO_FACTIONS.map((f) => [f.id,
    completed ? (f.id === main ? 8 : 2) : (f.id === main ? -6 : -1)]));
}
export const applyMagyoErrandSupport = (state, kind, completed) =>
  applyMagyoFactionDelta(state, magyoErrandSupportDelta(kind, completed));
export function pledgeMagyoFaction(state, factionId, day, gold) {
  const faction = magyoFactionById(factionId);
  if (!faction) return { ok: false, reason: "그런 파벌은 없다", state, cost: 0 };
  if (state.factionPledgeDay[factionId] >= day)
    return { ok: false, state, cost: 0,
      reason: `${faction.name}: “오늘 후원은 이미 받았다. 내일 다시 보자.”` };
  if (magyoFactionSupport(state, factionId) >= 100)
    return { ok: false, state, cost: 0,
      reason: `${faction.name}의 지지는 이미 가득하다` };
  if (gold < MAGYO_PLEDGE_COST)
    return { ok: false, state, cost: 0,
      reason: `후원금 ${MAGYO_PLEDGE_COST}냥이 필요하다 (소지금 ${gold}냥)` };
  const delta = Object.fromEntries(MAGYO_FACTIONS.map((f) =>
    [f.id, f.id === factionId ? MAGYO_PLEDGE_GAIN : -2]));
  const next = applyMagyoFactionDelta(state, delta);
  next.factionPledgeDay[factionId] = day;
  return { ok: true, reason: "", state: next, cost: MAGYO_PLEDGE_COST };
}
export function magyoDuelSupportDelta(npcId, won, kind) {
  const faction = magyoFactionOfNpc(npcId);
  const all = (main, other) => Object.fromEntries(
    MAGYO_FACTIONS.map((f) => [f.id,
      !faction ? main : f.id === faction.id ? main : other]));
  if (won && kind === "challenge") return faction ? all(12, -2) : all(2, 2);
  if (won) return faction ? all(6, 0) : all(1, 1);
  if (kind === "defense") return faction ? all(-6, -2) : all(-2, -2);
  return faction ? all(-4, 0) : all(-1, -1);
}
export function magyoNextOpponent(state) {
  let best = null;
  for (const rung of MAGYO_LADDER) {
    const rank = magyoOpponentRank(state, rung.npcId);
    if (rank < state.playerRank &&
        (!best || rank > magyoOpponentRank(state, best.npcId)))
      best = rung;
  }
  return best;
}
export function magyoIncomingCandidate(state, grudges = {}) {
  if (state.isLeader) return null;
  const below = MAGYO_LADDER.filter(
    (r) => magyoOpponentRank(state, r.npcId) > state.playerRank);
  if (!below.length) return null;
  return below.sort((a, b) =>
    ((grudges[b.npcId] || 0) - (grudges[a.npcId] || 0)) ||
    (magyoOpponentRank(state, a.npcId) - magyoOpponentRank(state, b.npcId)))[0];
}
export function magyoChallengeEligibility(state, npcId, ctx) {
  const rung = magyoRungById(npcId);
  if (!rung) return { ok: false, reason: "서열전 상대가 아니다" };
  if (!ctx.isMember)
    return { ok: false, reason: "서열전은 천마신교 교도만 치를 수 있다. 먼저 입문하라" };
  if (!ctx.atHub) return { ok: false, reason: "서열전은 본산 연무장에서만 치른다" };
  if (ctx.duelActive) return { ok: false, reason: "이미 대결 중이다" };
  if (ctx.playerHp <= 10)
    return { ok: false, reason: "몸을 추스르고 오라. 죽은 교도는 서열이 없다" };
  const rank = magyoOpponentRank(state, npcId);
  if (rank >= state.playerRank)
    return { ok: false, reason: `이미 그보다 위 서열이다 (내 서열 ${state.playerRank}위)` };
  const next = magyoNextOpponent(state);
  if (!next || next.npcId !== npcId)
    return { ok: false,
      reason: `감독: “순서를 지켜라. 먼저 서열 ${next ? magyoOpponentRank(state, next.npcId) : "-"}위 ${next?.name ?? ""}부터 꺾어라.”` };
  const until = state.cooldownUntil[npcId] || 0;
  if (ctx.gameMin < until)
    return { ok: false,
      reason: `감독: “패자는 ${Math.ceil((until - ctx.gameMin) / 60)}시간 뒤에나 다시 도전할 수 있다.”` };
  return { ok: true, reason: "" };
}
export function resolveMagyoDuel(state, npcId, won, kind, gameMin) {
  const idx = Math.max(0, magyoRungIndex(npcId));
  const oppRank = magyoOpponentRank(state, npcId);
  const next = cloneMagyoState(state);
  next.pendingChallenge = kind === "defense" ? null : state.pendingChallenge;
  next.wins = state.wins + (won ? 1 : 0);
  next.losses = state.losses + (won ? 0 : 1);
  const supportDelta = magyoDuelSupportDelta(npcId, won, kind);
  for (const f of MAGYO_FACTIONS)
    next.factionSupport[f.id] = clampSupport(
      magyoFactionSupport(state, f.id) + supportDelta[f.id]);
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null,
    supportDelta: supportDiff(state, next) };
  if (won && kind === "challenge") {
    next.playerRank = oppRank;
    next.opponentRanks[npcId] = state.playerRank;
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    return { ...base, rankAfter: oppRank,
      contribution: 12 + idx * 4, gold: 20 + idx * 15,
      standing: idx >= 3 ? -3 : -1, credit: 2,
      grudge: 10 + idx * 2,
      itemId: oppRank <= 5 ? "spirit_herb" : oppRank <= 11 ? "wound_powder" : null };
  }
  if (won && kind === "defense") {
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    return { ...base, contribution: 8 + idx * 2, gold: 15 + idx * 8,
      standing: -1, credit: 2, grudge: 6 + idx };
  }
  if (!won && kind === "defense") {
    next.playerRank = oppRank;
    next.opponentRanks[npcId] = state.playerRank;
    next.cooldownUntil[npcId] = gameMin + MAGYO_CHALLENGE_COOLDOWN_MIN;
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    return { ...base, rankAfter: oppRank, contribution: -8,
      gold: -(10 + idx * 5), standing: 2, credit: -2, grudge: 14 + idx * 2 };
  }
  next.cooldownUntil[npcId] = gameMin + MAGYO_CHALLENGE_COOLDOWN_MIN;
  return { ...base, contribution: -5, gold: -(8 + idx * 4),
    standing: 1, credit: -1, grudge: 12 + idx * 2 };
}
export function issueMagyoChallenge(state, npcId, gameMin) {
  const next = cloneMagyoState(state);
  next.pendingChallenge = { npcId, issuedAtGameMin: gameMin,
    expiresAtGameMin: gameMin + MAGYO_PENDING_EXPIRE_MIN +
      magyoFactionPerks(state).challengeGraceMin };
  next.nextIncomingAt = null;
  return next;
}
export function forfeitMagyoChallenge(state, gameMin) {
  const pending = state.pendingChallenge;
  if (!pending) return null;
  if (pending.npcId === MAGYO_LEADER_ID) {
    if (!state.isLeader) return null;
    const next = cloneMagyoState(state);
    next.pendingChallenge = null;
    next.isLeader = false;
    next.playerRank = MAGYO_LEADER_REQUIRED_RANK;
    next.losses = state.losses + 1;
    next.leaderCooldownUntil = gameMin + MAGYO_LEADER_COOLDOWN_MIN;
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    for (const f of MAGYO_FACTIONS)
      next.factionSupport[f.id] = clampSupport(
        magyoFactionSupport(state, f.id) - 10);
    return { state: next, kind: "defense", won: false,
      rankBefore: 1, rankAfter: MAGYO_LEADER_REQUIRED_RANK,
      contribution: -30, gold: 0, standing: 5, credit: -8,
      grudge: 16, itemId: null, supportDelta: supportDiff(state, next) };
  }
  const idx = Math.max(0, magyoRungIndex(pending.npcId));
  const oppRank = magyoOpponentRank(state, pending.npcId);
  const next = cloneMagyoState(state);
  next.cooldownUntil[pending.npcId] = gameMin + MAGYO_CHALLENGE_COOLDOWN_MIN;
  next.pendingChallenge = null;
  next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
  next.losses = state.losses + 1;
  next.playerRank = oppRank;
  next.opponentRanks[pending.npcId] = state.playerRank;
  const faction = magyoFactionOfNpc(pending.npcId);
  for (const f of MAGYO_FACTIONS)
    next.factionSupport[f.id] = clampSupport(magyoFactionSupport(state, f.id) +
      (faction && f.id === faction.id ? -6 : -2));
  return { state: next, kind: "defense", won: false,
    rankBefore: state.playerRank, rankAfter: oppRank,
    contribution: -10, gold: 0, standing: 2, credit: -3,
    grudge: 8 + idx, itemId: null, supportDelta: supportDiff(state, next) };
}
export function magyoLeaderEligibility(state, ctx) {
  const missing = [];
  if (state.isLeader) missing.push("이미 천마교주다. 전 교주의 복위 도전에 대비하라");
  if (!ctx.isMember) missing.push("천마신교 소속이 아니다. 먼저 입문하라");
  if (!ctx.atHub) missing.push("교주전은 본산 연무장에서만 치른다");
  if (ctx.duelActive) missing.push("이미 대결 중이다");
  if (ctx.playerHp <= 10) missing.push("몸을 추스르고 오라 (체력 10 이하)");
  if (!state.isLeader && state.playerRank > MAGYO_LEADER_REQUIRED_RANK)
    missing.push(`서열 ${MAGYO_LEADER_REQUIRED_RANK}위(좌호법급)까지 올라야 한다 ` +
      `(현재 ${state.playerRank}위)`);
  if (ctx.contribution < MAGYO_LEADER_REQUIRED_CONTRIBUTION)
    missing.push(`공헌 ${MAGYO_LEADER_REQUIRED_CONTRIBUTION} 이상이 필요하다 ` +
      `(현재 ${Math.floor(ctx.contribution)})`);
  const supporting = magyoSupportingFactions(state);
  if (supporting.length < MAGYO_FACTION_LEADER_COUNT) {
    const detail = MAGYO_FACTIONS.map((f) =>
      `${f.name} ${magyoFactionSupport(state, f.id)}`).join(" · ");
    missing.push(`파벌 ${MAGYO_FACTION_LEADER_COUNT}곳 이상의 지지 ` +
      `${MAGYO_FACTION_LEADER_SUPPORT} 이상이 필요하다 ` +
      `(현재 ${supporting.length}곳 — ${detail})`);
  }
  if (state.pendingChallenge)
    missing.push("걸려 있는 하극상 도전장을 먼저 해결하라");
  if (ctx.gameMin < state.leaderCooldownUntil)
    missing.push(`교주전 재도전은 ` +
      `${Math.ceil((state.leaderCooldownUntil - ctx.gameMin) / 1440)}일 뒤에나 가능하다`);
  return { ok: missing.length === 0, missing };
}
export function resolveMagyoLeaderDuel(state, won, kind, gameMin) {
  const next = cloneMagyoState(state);
  next.pendingChallenge = kind === "defense" ? null : state.pendingChallenge;
  next.wins = state.wins + (won ? 1 : 0);
  next.losses = state.losses + (won ? 0 : 1);
  if (kind === "challenge") next.leaderAttempts = state.leaderAttempts + 1;
  const setSupport = (fn) => {
    for (const f of MAGYO_FACTIONS)
      next.factionSupport[f.id] = clampSupport(
        magyoFactionSupport(state, f.id) + fn(f));
  };
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null,
    supportDelta: supportDiff(state, next) };
  const finish = (patch) =>
    ({ ...base, ...patch, supportDelta: supportDiff(state, next) });
  if (won && kind === "challenge") {
    next.isLeader = true;
    next.playerRank = 1;
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    setSupport((f) => magyoFactionSupport(state, f.id) >=
      MAGYO_FACTION_LEADER_SUPPORT ? 10 : -15);
    return finish({ rankAfter: 1, contribution: 60, gold: 300,
      standing: -10, credit: 10, grudge: 30, itemId: "spirit_herb" });
  }
  if (won && kind === "defense") {
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    setSupport((f) => magyoFactionSupport(state, f.id) >=
      MAGYO_FACTION_LEADER_SUPPORT ? 5 : -5);
    return finish({ rankAfter: 1, contribution: 20, gold: 80,
      standing: -2, credit: 3, grudge: 18 });
  }
  if (!won && kind === "defense") {
    next.isLeader = false;
    next.playerRank = MAGYO_LEADER_REQUIRED_RANK;
    next.leaderCooldownUntil = gameMin + MAGYO_LEADER_COOLDOWN_MIN;
    next.nextIncomingAt = gameMin + MAGYO_INCOMING_INTERVAL_MIN;
    setSupport(() => -8);
    return finish({ rankAfter: MAGYO_LEADER_REQUIRED_RANK,
      contribution: -30, gold: -100, standing: 5, credit: -5, grudge: 24 });
  }
  next.leaderCooldownUntil = gameMin + MAGYO_LEADER_COOLDOWN_MIN;
  setSupport(() => -5);
  return finish({ contribution: -20, gold: -100, standing: 3, credit: -5,
    grudge: 20 });
}
export function sanitizeMagyoState(raw) {
  const out = emptyMagyoState();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  const rank = num(raw.playerRank);
  if (rank !== null) out.playerRank = Math.max(1, Math.min(99, Math.floor(rank)));
  if (typeof raw.opponentRanks === "object" && raw.opponentRanks !== null)
    for (const rung of MAGYO_LADDER) {
      const v = num(raw.opponentRanks[rung.npcId]);
      if (v !== null)
        out.opponentRanks[rung.npcId] = Math.max(1, Math.min(99, Math.floor(v)));
    }
  out.wins = Math.max(0, Math.floor(num(raw.wins) ?? 0));
  out.losses = Math.max(0, Math.floor(num(raw.losses) ?? 0));
  if (typeof raw.cooldownUntil === "object" && raw.cooldownUntil !== null)
    for (const rung of MAGYO_LADDER) {
      const v = num(raw.cooldownUntil[rung.npcId]);
      if (v !== null) out.cooldownUntil[rung.npcId] = v;
    }
  if (typeof raw.factionSupport === "object" && raw.factionSupport !== null)
    for (const f of MAGYO_FACTIONS) {
      const v = num(raw.factionSupport[f.id]);
      if (v !== null) out.factionSupport[f.id] = clampSupport(v);
    }
  if (typeof raw.factionPledgeDay === "object" && raw.factionPledgeDay !== null)
    for (const f of MAGYO_FACTIONS) {
      const v = num(raw.factionPledgeDay[f.id]);
      if (v !== null) out.factionPledgeDay[f.id] = Math.floor(v);
    }
  out.isLeader = raw.isLeader === true;
  out.leaderCooldownUntil = Math.max(0, num(raw.leaderCooldownUntil) ?? 0);
  out.leaderAttempts = Math.max(0, Math.floor(num(raw.leaderAttempts) ?? 0));
  if (out.playerRank <= 1) { out.playerRank = 1; out.isLeader = true; }
  if (out.isLeader) out.playerRank = 1;
  const pc = raw.pendingChallenge;
  if (pc && typeof pc === "object" && typeof pc.npcId === "string" &&
      (out.isLeader ? pc.npcId === MAGYO_LEADER_ID : !!magyoRungById(pc.npcId)) &&
      num(pc.issuedAtGameMin) !== null && num(pc.expiresAtGameMin) !== null)
    out.pendingChallenge = { npcId: pc.npcId,
      issuedAtGameMin: num(pc.issuedAtGameMin),
      expiresAtGameMin: num(pc.expiresAtGameMin) };
  out.nextIncomingAt = num(raw.nextIncomingAt);
  const er = raw.errand;
  if (er && typeof er === "object" &&
      ["patrol", "message", "gate_guard"].includes(er.kind) &&
      num(er.day) !== null) {
    const fresh = startMagyoErrand(er.kind, Math.floor(num(er.day)));
    const done = Array.isArray(er.done)
      ? er.done.filter((d) => typeof d === "string" && fresh.targets.includes(d))
      : [];
    out.errand = { ...fresh, done: [...new Set(done)],
      guardSec: Math.max(0, Math.min(MAGYO_GUARD_SECONDS, num(er.guardSec) ?? 0)),
      ready: er.ready === true ||
        (fresh.targets.length > 0 && done.length >= fresh.targets.length) };
    if (er.kind === "gate_guard" && out.errand.guardSec >= MAGYO_GUARD_SECONDS)
      out.errand.ready = true;
  }
  out.errandDoneDay = Math.floor(num(raw.errandDoneDay) ?? -1);
  return out;
}

// ---------- 게임 상태 연동 ----------
export const magyoState = () => (S.magyo ||= emptyMagyoState());
export const isMagyoMember = () => affiliation().sectId === "magyo";
export const atMagyoHub = () => !S.wilderness && S.locationId === MAGYO_HUB_ID;
export const magyoNpc = (npcId) => S.npcs.find((n) => n.id === npcId) || null;
const gameDay = () => Math.floor(S.gameMin / 1440);

/**
 * 본산 로드 시 서열 사다리 NPC를 세운다 (hub-chunk loadLocation에서 호출).
 * 기존 NPC(호법·감독·교도)는 서열 자리로 옮기고, 새 상대는 테라스별로
 * 배치한다 — 높은 서열일수록 높은 곳에 산다. 죽은 자리의 칭호는 후임이
 * 이어받아 사다리가 끊기지 않는다 (서열은 사람이 아니라 자리다).
 */
export function spawnMagyoNpcs() {
  if (!atMagyoHub()) return [];
  const placed = [];
  for (const rung of MAGYO_LADDER) {
    let npc = magyoNpc(rung.npcId);
    if (!npc) {
      npc = makeNpc(rung.npcId, rung.name, rung.spot[0], rung.spot[1],
        rung.color, rung.line, "martial", (S.hubBaseY || 0) + rung.spot[2]); // spot y는 로컬 높이
    }
    npc.name = rung.name;
    npc.line = rung.line;
    npc.job = "martial";
    npc.faction = "magyo";
    npc.magyoRung = true;
    npc.magyoRank = rung.rank;
    npc.magyoFaction = magyoFactionOfNpc(rung.npcId)?.id || null;
    npc.maxHp = rung.maxHp;
    npc.hp = rung.maxHp; // 본산에서는 상처를 추스르고 서열전에 선다
    npc.dmg = rung.dmg;
    npc.combatSpeed = rung.speed;
    npc.dead = false; npc.downed = false; npc.active = true;
    npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
    npc.home.set(rung.spot[0], (S.hubBaseY || 0) + rung.spot[2], rung.spot[1]);
    npc.pos.set(rung.spot[0], (S.hubBaseY || 0) + rung.spot[2], rung.spot[1]);
    npc.mesh.group.visible = true;
    npc.mesh.group.rotation.z = 0;
    npc.mesh.group.position.copy(npc.pos);
    placed.push(npc);
  }
  // 교주 자리 보유자: 천마전 앞에 선다. 내가 등극하면 전 교주가 된다.
  const st = magyoState();
  let leader = magyoNpc(MAGYO_LEADER_ID);
  if (!leader)
    leader = makeNpc(MAGYO_LEADER_ID, MAGYO_LEADER.name, MAGYO_LEADER.spot[0],
      MAGYO_LEADER.spot[1], MAGYO_LEADER.color, MAGYO_LEADER.line, "martial",
      (S.hubBaseY || 0) + MAGYO_LEADER.spot[2]);
  attachUniqueNpcProfile(leader);
  leader.name = st.isLeader ? MAGYO_LEADER.formerName : MAGYO_LEADER.name;
  leader.line = st.isLeader ? MAGYO_LEADER.formerLine : MAGYO_LEADER.line;
  leader.job = "martial";
  leader.faction = "magyo";
  leader.magyoLeader = true;
  leader.magyoRank = MAGYO_LEADER.rank;
  leader.maxHp = MAGYO_LEADER.maxHp;
  leader.hp = MAGYO_LEADER.maxHp;
  leader.dmg = MAGYO_LEADER.dmg;
  leader.combatSpeed = MAGYO_LEADER.speed;
  leader.dead = false; leader.downed = false; leader.active = true;
  leader.hostileT = 0; leader.fleeT = 0; leader.surrendered = false;
  leader.home.set(MAGYO_LEADER.spot[0], (S.hubBaseY || 0) + MAGYO_LEADER.spot[2], MAGYO_LEADER.spot[1]);
  leader.pos.set(MAGYO_LEADER.spot[0], (S.hubBaseY || 0) + MAGYO_LEADER.spot[2], MAGYO_LEADER.spot[1]);
  leader.mesh.group.visible = true;
  leader.mesh.group.rotation.z = 0;
  leader.mesh.group.position.copy(leader.pos);
  placed.push(leader);
  // 파벌 교도 태그 + 천마전 집사 대사 (교주가 모습을 드러낸 뒤로는 바뀐다)
  for (const f of MAGYO_FACTIONS) {
    const disciple = magyoNpc(f.discipleNpcId);
    if (disciple) { disciple.magyoFaction = f.id; disciple.faction = "magyo"; }
  }
  const steward = magyoNpc("magyo_hq_steward");
  if (steward)
    steward.line = st.isLeader
      ? "교주님, 천마전의 큰일은 교주님 뜻대로 논하겠습니다."
      : "천마전에서는 교의 큰일을 논하오. 교주님은 천마전 앞에 계시오.";
  const supervisor = magyoNpc(MAGYO_SUPERVISOR_ID);
  if (supervisor) {
    supervisor.job = "martial";
    supervisor.faction = "magyo";
    supervisor.dead = false; supervisor.downed = false; supervisor.active = true;
    supervisor.hp = supervisor.maxHp;
    supervisor.mesh.group.visible = true;
    supervisor.mesh.group.rotation.z = 0;
    placed.push(supervisor);
  }
  assignSchedules(placed, null); // 테라스 위라 자리를 지키는 일과
  return placed;
}

const leaderCtx = () => ({
  isMember: isMagyoMember(), atHub: atMagyoHub(), gameMin: S.gameMin,
  duelActive: !!S.duel, playerHp: S.player.hp,
  contribution: affiliation().contribution,
});
const factionSummary = (st) => MAGYO_FACTIONS.map((f) =>
  `${f.name} ${magyoFactionSupport(st, f.id)}` +
  `${magyoFactionSupport(st, f.id) >= MAGYO_FACTION_LEADER_SUPPORT ? "(지지)" : ""}`)
  .join(" · ");
function factionText() {
  const st = magyoState();
  const lines = MAGYO_FACTIONS.map((f) =>
    `${f.name} 지지 ${magyoFactionSupport(st, f.id)} — ${f.desc} ${f.perk}.`);
  const elig = magyoLeaderEligibility(st, leaderCtx());
  return `서열전 감독: “교는 세 당이 움직인다. ${lines.join(" ")} ` +
    `교주전은 서열 ${MAGYO_LEADER_REQUIRED_RANK}위·공헌 ` +
    `${MAGYO_LEADER_REQUIRED_CONTRIBUTION}·파벌 ${MAGYO_FACTION_LEADER_COUNT}곳 ` +
    `지지 ${MAGYO_FACTION_LEADER_SUPPORT} 이상이 필요하다. ` +
    (elig.ok ? "지금은 자격이 갖춰졌다. 교주에게 도전할 수 있다."
      : `지금 부족한 것: ${elig.missing.join(" / ")}`) + "”";
}
const supportDeltaText = (delta) => {
  if (!delta) return "";
  const parts = MAGYO_FACTIONS.filter((f) => delta[f.id])
    .map((f) => `${f.name} ${delta[f.id] > 0 ? "+" : ""}${delta[f.id]}`);
  return parts.length ? `파벌 ${parts.join("·")}` : "";
};

/** 상세 패널 한 줄: 서열·전적·다음 상대/도전장/의뢰. 소속이 아니면 "". */
export function magyoLine() {
  if (!isMagyoMember()) return "";
  const st = magyoState();
  const parts = [`서열 ${st.playerRank}위 (${magyoRankTitle(st.playerRank)})`,
    `${st.wins}승 ${st.losses}패`];
  if (st.pendingChallenge) {
    const challengerName = st.pendingChallenge.npcId === MAGYO_LEADER_ID
      ? MAGYO_LEADER.formerName
      : magyoRungById(st.pendingChallenge.npcId)?.name ?? "";
    parts.push(st.isLeader
      ? `⚔ 전 교주의 복위 도전장 (감독에게 응답)`
      : `⚔ 하극상 도전장: ${challengerName} (감독에게 응답)`);
  } else if (st.isLeader) {
    parts.push("천마교주 — 전 교주의 복위 도전을 경계하라");
  } else {
    const next = magyoNextOpponent(st);
    if (next) parts.push(`다음 상대 ${magyoOpponentRank(st, next.npcId)}위 ${next.name}`);
    else {
      const elig = magyoLeaderEligibility(st, leaderCtx());
      parts.push(elig.ok ? "교주전 자격 충족 (감독/교주에게 도전)"
        : `교주전 자격 부족 ${elig.missing.length}개 (감독에게 문의)`);
    }
  }
  parts.push("파벌 " + MAGYO_FACTIONS.map((f) =>
    `${f.name} ${magyoFactionSupport(st, f.id)}`).join("·"));
  if (st.errand) {
    const def = MAGYO_ERRANDS[st.errand.kind];
    parts.push(st.errand.ready
      ? `교내 의뢰 ${def.title}: 감독에게 보고`
      : `교내 의뢰 ${def.title} 진행 중`);
  }
  return parts.join(" · ");
}

function applyContribution(amount) {
  if (!amount) return "";
  if (amount < 0) {
    const aff = affiliation();
    const lost = Math.min(aff.contribution, -amount);
    aff.contribution -= lost;
    return lost ? `공헌 -${lost}` : "";
  }
  const res = gainContribution(affiliation(), amount);
  S.affiliation = res.state;
  if (res.rankUp) {
    playSfx("rankUp");
    toast(`🏯 천마신교 지위가 ${rankName("magyo", res.state.contribution)}` +
      `(으)로 올랐다! (공헌 ${Math.floor(res.state.contribution)})`, 5200);
  }
  return `공헌 +${amount}`;
}

/** 서열전 결과의 실제 반영 (금화·공헌·평판·원한·아이템·대사). */
function applyDuelResult(res, npc, reason) {
  const p = S.player;
  S.magyo = res.state;
  const parts = [];
  const contribText = applyContribution(res.contribution);
  if (contribText) parts.push(contribText);
  if (res.gold > 0) { p.gold += res.gold; parts.push(`금화 +${res.gold}냥`); }
  else if (res.gold < 0) {
    const lost = Math.min(p.gold, -res.gold);
    p.gold -= lost;
    if (lost) parts.push(`금화 -${lost}냥 빼앗김`);
  }
  if (res.standing) {
    p.standing = clampStanding(p.standing + res.standing);
    parts.push(`평판 ${res.standing > 0 ? "+" : ""}${res.standing}`);
  }
  if (res.credit) {
    p.credit = Math.max(0, Math.min(100, p.credit + res.credit));
    parts.push(`신용 ${res.credit > 0 ? "+" : ""}${res.credit}`);
  }
  if (res.itemId && grantItem(res.itemId, 1)) {
    const def = itemDefById(res.itemId);
    if (def) parts.push(`${def.icon} ${def.name}`);
  }
  const supportText = supportDeltaText(res.supportDelta);
  if (supportText) parts.push(supportText);
  if (npc) {
    npc.hp = npc.maxHp;
    npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
    const rung = magyoRungById(npc.id);
    const spot = rung ? rung.spot
      : npc.id === MAGYO_LEADER_ID ? MAGYO_LEADER.spot : null;
    if (spot) { // 대결 뒤에는 자기 자리(테라스/천마전 앞)로 돌아간다
      npc.pos.set(spot[0], (S.hubBaseY || 0) + spot[2], spot[1]); // spot y는 로컬 높이
      npc.mesh.group.position.copy(npc.pos);
      npc.path = null; npc.target = null;
    }
    if (npc.id === MAGYO_LEADER_ID) { // 등극/폐위에 따라 칭호가 바뀐다
      npc.name = res.state.isLeader ? MAGYO_LEADER.formerName : MAGYO_LEADER.name;
      npc.line = res.state.isLeader ? MAGYO_LEADER.formerLine : MAGYO_LEADER.line;
      const steward = magyoNpc("magyo_hq_steward");
      if (steward) steward.line = res.state.isLeader
        ? "교주님, 천마전의 큰일은 교주님 뜻대로 논하겠습니다."
        : "천마전에서는 교의 큰일을 논하오. 교주님은 천마전 앞에 계시오.";
    }
    npc.disposition = Math.max(-100, Math.min(100,
      npc.disposition + (res.won ? -15 : 5)));
    npc.memories.push(`evt_magyo_rank_${++S.eventSeq}`);
    // 원한: 진 쪽이 이긴 쪽을 잊지 않는다 (하극상/재도전의 동력)
    const leaderDuel = npc.id === MAGYO_LEADER_ID;
    if (res.won)
      addLedger(npc.id, "player", "grudge", res.grudge,
        leaderDuel && res.kind === "challenge" ? "교주 자리를 빼앗긴 굴욕"
          : leaderDuel ? "복위에 실패한 굴욕"
          : res.kind === "defense" ? "하극상에 실패한 굴욕" : "서열을 빼앗긴 굴욕");
    else
      addLedger("player", npc.id, "grudge", res.grudge,
        leaderDuel && res.kind === "defense" ? "교주 자리에서 쫓겨난 굴욕"
          : leaderDuel ? "교주전에서 진 굴욕"
          : reason === "forfeit" ? "도전을 피한 수치" : "서열전에서 진 굴욕");
  }
  // 서열 변동은 접경 전선 사기로 이어진다 (frontline.js)
  shiftFrontline(frontRankDelta(res.rankBefore, res.rankAfter), 0,
    res.rankAfter < res.rankBefore ? "교내 강자가 올라 접경 사기가 올랐다."
      : "교내 서열이 흔들려 접경이 술렁인다.");
  const rankText = res.rankAfter !== res.rankBefore
    ? `서열 ${res.rankBefore}위 → ${res.rankAfter}위 (${magyoRankTitle(res.rankAfter)})`
    : `서열 ${res.rankAfter}위 유지`;
  playSfx(res.won ? "questComplete" : "hurt");
  const leaderDuel = npc?.id === MAGYO_LEADER_ID;
  const head = leaderDuel && res.won && res.kind === "challenge"
    ? `👑 교주전 승리! 천마교주에 등극했다. 전 교주: “교가 너를 따르는 한, 자리는 네 것이다.” 반대 파벌이 술렁인다`
    : leaderDuel && !res.won && res.kind === "challenge"
      ? reason === "ringout"
        ? `⚔ 연무장 밖으로 밀려났다! 교주전 패배… 교주: “아직 교를 이끌 그릇이 아니다.”`
        : `⚔ 교주전 패배… 교주: “강함도, 교의 마음도 아직 부족하다.”`
      : leaderDuel && res.won
        ? `👑 복위 도전을 꺾었다! 전 교주: “아직은… 네 시대다.”`
        : leaderDuel && reason === "forfeit"
          ? `⚔ 복위 도전을 피했다. 전 교주가 다시 교주 자리에 앉는다`
          : leaderDuel
            ? `⚔ 교주 자리에서 쫓겨났다… 전 교주가 복위한다`
    : reason === "forfeit"
    ? `⚔ 하극상 도전을 피했다. ${npc?.name ?? ""}${subjectJosa(npc?.name ?? "")} 자리를 차지한다`
    : reason === "ringout"
      ? `⚔ 연무장 밖으로 밀려났다! 서열전 패배`
      : reason === "concede"
        ? `⚔ ${npc?.name ?? ""}${subjectJosa(npc?.name ?? "")} 검을 거둔다. “졌다… 서열은 네 것이다.”`
        : res.won
          ? `⚔ 서열전 승리! ${npc?.name ?? ""}: “강한 자가 오른다… 인정하지.”`
          : `⚔ 서열전 패배… ${npc?.name ?? ""}: “아직 내 아래다.”`;
  toast(`${head} ${rankText}${parts.length ? ` · ${parts.join(" · ")}` : ""}`,
    leaderDuel ? 7600 : 5600);
  return res;
}

/** 공식 서열전 시작: 감독 주관으로 연무장에 마주 선다. */
export function startRankDuel(npc, kind = "challenge") {
  const st = magyoState(), p = S.player;
  if (!npc || S.duel) { toast("이미 대결 중이다"); return false; }
  if (kind === "leader_challenge") {
    if (npc.id !== MAGYO_LEADER_ID) return false;
    const elig = magyoLeaderEligibility(st, leaderCtx());
    if (!elig.ok) {
      toast(`서열전 감독: “교주전 자격이 부족하다 — ${elig.missing.join(" / ")}”`, 7000);
      return false;
    }
  } else if (kind === "leader_defense") {
    if (!st.isLeader || st.pendingChallenge?.npcId !== MAGYO_LEADER_ID) {
      toast("걸려 있는 복위 도전장이 없다", 3600);
      return false;
    }
  } else if (kind === "challenge") {
    const elig = magyoChallengeEligibility(st, npc.id, {
      isMember: isMagyoMember(), atHub: atMagyoHub(),
      gameMin: S.gameMin, duelActive: !!S.duel, playerHp: p.hp,
    });
    if (!elig.ok) { toast(elig.reason, 4600); return false; }
  } else if (!st.pendingChallenge || st.pendingChallenge.npcId !== npc.id) {
    toast("걸려 있는 하극상 도전장이 없다", 3600);
    return false;
  }
  p.meditating = false;
  p.pos.set(MAGYO_ARENA.x - 1.8, (S.hubBaseY || 0) + MAGYO_ARENA.y, MAGYO_ARENA.z); // ARENA.y는 로컬 높이
  p.yaw = Math.PI / 2; p.vy = 0;
  npc.pos.set(MAGYO_ARENA.x + 1.8, (S.hubBaseY || 0) + MAGYO_ARENA.y, MAGYO_ARENA.z);
  npc.hp = npc.maxHp;
  npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
  npc.mesh.group.position.copy(npc.pos);
  npc.mesh.group.rotation.z = 0;
  setArmed(true, true); // 서열전 진입은 곧 무장이다
  S.duel = { opponent: npc, kind: "magyo_rank", rankKind: kind, npcId: npc.id };
  const oppRank = npc.id === MAGYO_LEADER_ID
    ? magyoLeaderRank(st) : magyoOpponentRank(st, npc.id);
  toast(kind === "leader_challenge"
    ? `👑 교주전! 서열 ${st.playerRank}위에서 천마교주에게 도전한다. 파벌 과반이 지켜본다. 이기면 등극, 지면 위신과 지지를 잃는다. 연무장 밖으로 나가면 패배다`
    : kind === "leader_defense"
      ? `👑 복위 도전 방어전! 전 교주가 교주 자리를 되찾으려 한다. 연무장 밖으로 나가면 패배다`
    : kind === "defense"
    ? `⚔ 하극상 방어전! 서열 ${oppRank}위 ${npc.name}${subjectJosa(npc.name)} 내 서열 ${st.playerRank}위를 노린다. 연무장 밖으로 나가면 패배다`
    : `⚔ 서열전! 서열 ${st.playerRank}위 → ${oppRank}위 ${npc.name}에게 도전한다. 이기면 자리를 맞바꾼다. 연무장 밖으로 나가면 패배다`,
    5200);
  return true;
}

/** actions.endDuel에서 호출: 서열전이면 여기서 결과를 닫는다. */
export function resolveRankDuel(won, reason = "ko") {
  const duel = S.duel;
  if (!duel || duel.kind !== "magyo_rank") return false;
  const npc = duel.opponent;
  S.duel = null;
  const res = duel.rankKind === "leader_challenge" ||
      duel.rankKind === "leader_defense"
    ? resolveMagyoLeaderDuel(magyoState(), won,
        duel.rankKind === "leader_defense" ? "defense" : "challenge", S.gameMin)
    : resolveMagyoDuel(magyoState(), duel.npcId, won, duel.rankKind, S.gameMin);
  applyDuelResult(res, npc, reason);
  return true;
}

/** 파벌 후원 실행 (감독/파벌 인물 메뉴). 금화를 내고 지지를 산다. */
export function pledgeMagyoFactionRuntime(factionId) {
  const st = magyoState();
  if (!isMagyoMember() || !atMagyoHub()) return false;
  const res = pledgeMagyoFaction(st, factionId, gameDay(), S.player.gold);
  if (!res.ok) { toast(res.reason, 4600); return false; }
  S.player.gold -= res.cost;
  S.magyo = res.state;
  playSfx("coin");
  const faction = magyoFactionById(factionId);
  toast(`🏯 ${faction.name}에 ${res.cost}냥을 후원했다. ` +
    `${factionSummary(res.state)} (다른 파벌은 조금 식었다)`, 5200);
  return true;
}

/** 하극상 도전 거부 (감독/도전자 메뉴). 서열을 내주는 대가. */
export function refuseRankChallenge() {
  const st = magyoState();
  if (!st.pendingChallenge) return false;
  const npc = magyoNpc(st.pendingChallenge.npcId);
  const res = forfeitMagyoChallenge(st, S.gameMin);
  if (!res) return false;
  applyDuelResult(res, npc, "forfeit");
  return true;
}

// ---------- 교내 의뢰 실행 ----------
export function acceptMagyoErrand() {
  const st = magyoState();
  if (!isMagyoMember() || !atMagyoHub()) return false;
  if (st.errand) { toast("이미 진행 중인 교내 의뢰가 있다", 3400); return false; }
  const day = gameDay();
  if (st.errandDoneDay >= day) {
    toast("서열전 감독: “오늘 교내 의뢰는 끝났다. 내일 다시 오라.”", 4000);
    return false;
  }
  const kind = magyoErrandOffer(day);
  st.errand = startMagyoErrand(kind, day);
  const def = MAGYO_ERRANDS[kind];
  const detail = kind === "message"
    ? ` 전언 대상: ${st.errand.targets.map((id) => magyoRungById(id)?.name).join(", ")}.`
    : kind === "patrol" ? " 산문→중간 테라스→연무장 순으로 돌라."
    : " 산문 앞(역참 표지 근처)에 서서 경계를 서라.";
  toast(`📜 교내 의뢰 수주: ${def.title} — ${def.desc}${detail} ` +
    `(보상 공헌 +${def.contribution}·${def.gold}냥 · ${magyoErrandFaction(kind).name} 지지 상승)`, 5600);
  return true;
}
export function reportMagyoErrand() {
  const st = magyoState();
  if (!st.errand) return false;
  if (!st.errand.ready) {
    toast("서열전 감독: “아직 끝나지 않았다. 마저 하고 오라.”", 3800);
    return false;
  }
  const def = MAGYO_ERRANDS[st.errand.kind];
  const kind = st.errand.kind;
  const bonus = magyoFactionPerks(st).errandGoldBonus;
  const before = cloneMagyoState(st);
  S.magyo = applyMagyoErrandSupport(st, kind, true);
  S.magyo.errand = null;
  S.magyo.errandDoneDay = gameDay();
  S.player.gold += def.gold + bonus;
  const contribText = applyContribution(def.contribution);
  playSfx("questComplete");
  toast(`📜 교내 의뢰 완료: ${def.title} (금화 +${def.gold + bonus}냥` +
    `${bonus ? `, 파벌/교주 보너스 +${bonus}` : ""} · ${contribText} · ` +
    `${supportDeltaText(supportDiff(before, S.magyo))})`, 5200);
  return true;
}
export function abandonMagyoErrand() {
  const st = magyoState();
  if (!st.errand) return false;
  const def = MAGYO_ERRANDS[st.errand.kind];
  const before = cloneMagyoState(st);
  S.magyo = applyMagyoErrandSupport(st, st.errand.kind, false);
  S.magyo.errand = null;
  S.magyo.errandDoneDay = gameDay(); // 포기하면 오늘 의뢰는 다시 못 받는다
  const contribText = applyContribution(-5);
  toast(`📜 교내 의뢰 포기: ${def.title}. 감독이 혀를 찬다` +
    `${contribText ? ` (${contribText}` : " ("} · ` +
    `${supportDeltaText(supportDiff(before, S.magyo))})`, 4400);
  return true;
}
function errandTalkStep(npc) {
  const st = magyoState();
  if (!st.errand || st.errand.kind !== "message") return false;
  const { errand, advanced } = magyoErrandStep(st.errand, npc.id);
  if (!advanced) return false;
  st.errand = errand;
  toast(errand.ready
    ? `📜 전언을 모두 전했다. 서열전 감독에게 보고하라`
    : `📜 ${npc.name}에게 전언을 전했다 (${errand.done.length}/${errand.targets.length})`,
    4200);
  return true;
}

/** 본산 배급: 서열이 높을수록 교가 먹여 살린다 (식사/치료). */
export function magyoSupply(kind) {
  const p = S.player, st = magyoState();
  const base = kind === "meal" ? 15 : 20;
  const cost = Math.round(base * (1 - magyoSupplyDiscount(st.playerRank)));
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return false; }
  p.gold -= cost;
  if (cost > 0) playSfx("coin");
  const healBonus = magyoFactionPerks(st).supplyHealBonus;
  if (kind === "meal") {
    p.satietyUntil = S.gameMin + 6 * 60;
    p.hp = Math.min(effMaxHp(), p.hp + 40 + healBonus);
    toast(`🍚 교내 배급 식사${cost ? ` (${cost}냥)` : " (서열 혜택 무료)"}. ` +
      `체력 +${40 + healBonus}${healBonus ? " (혈마당/교주 보너스 포함)" : ""}, 포만감 6시간`, 3800);
  } else {
    p.hp = Math.min(effMaxHp(), p.hp + 60 + healBonus);
    p.injuryT = 0;
    toast(`🌿 교내 치료${cost ? ` (${cost}냥)` : " (서열 혜택 무료)"}. ` +
      `체력 +${60 + healBonus}${healBonus ? " (혈마당/교주 보너스 포함)" : ""}, 내상 해소`, 3800);
  }
  return true;
}

function ladderText() {
  const st = magyoState();
  const rows = MAGYO_LADDER
    .map((r) => ({ name: r.name, rank: magyoOpponentRank(st, r.npcId) }))
    .sort((a, b) => a.rank - b.rank)
    .map((r) => `${r.rank}위 ${r.name}`).join(" · ");
  const elig = magyoLeaderEligibility(st, leaderCtx());
  return `서열전 감독: “내 서열은 ${st.playerRank}위(${magyoRankTitle(st.playerRank)}), ` +
    `${st.wins}승 ${st.losses}패. 사다리는 이렇다 — 1위 ${st.isLeader ? "나(천마교주)" : MAGYO_LEADER.name} · ${rows}. ` +
    `바로 위 서열에게만 도전할 수 있고, 이기면 자리를 맞바꾼다. ` +
    `꺾인 자는 원한을 품고 하극상으로 돌아오니 방심 마라. ` +
    `파벌 지지는 ${factionSummary(st)}. ` +
    (st.isLeader ? "교주 자리는 전 교주의 복위 도전으로만 흔들린다."
      : elig.ok ? "교주전 자격이 갖춰졌다. 천마전 앞 교주에게 도전하라."
      : `교주전까지 부족한 것: ${elig.missing.join(" / ")}`) + "”";
}

const pledgeOption = (st, faction) => ({
  label: st.factionPledgeDay[faction.id] >= gameDay()
    ? `🏯 ${faction.name} 후원 (오늘 완료 · 지지 ${magyoFactionSupport(st, faction.id)})`
    : `🏯 ${faction.name}에 후원한다 (${MAGYO_PLEDGE_COST}냥 · 지지 ` +
      `${magyoFactionSupport(st, faction.id)}→+${MAGYO_PLEDGE_GAIN}, 다른 파벌 -2)`,
  fn: () => pledgeMagyoFactionRuntime(faction.id),
});
const factionStatusOption = (st) => ({
  label: `🏯 파벌 정치 현황 (${factionSummary(st)})`,
  fn: () => toast(factionText(), 9000),
});

/** 마교 메뉴 옵션 (actions.js가 상호작용 메뉴에 붙인다). */
export function magyoMenuOptions(npc, showMenu) {
  if (!atMagyoHub() || !npc) return [];
  const st = magyoState(), opts = [];
  const rung = magyoRungById(npc.id);
  if (npc.id === MAGYO_SUPERVISOR_ID) {
    opts.push({ label: `⚔ 서열 현황 (내 서열 ${st.playerRank}위 · ${st.wins}승 ${st.losses}패)`,
      fn: () => toast(ladderText(), 8000) });
    opts.push(factionStatusOption(st));
    if (isMagyoMember()) {
      if (st.pendingChallenge) {
        const leaderChallenge = st.pendingChallenge.npcId === MAGYO_LEADER_ID;
        const challenger = magyoRungById(st.pendingChallenge.npcId);
        opts.push({
          label: leaderChallenge
            ? "👑 전 교주의 복위 도전에 응한다 (교주 자리를 건다)"
            : `⚔ 하극상 도전에 응한다 (${challenger?.name ?? ""} · 서열 ${magyoOpponentRank(st, st.pendingChallenge.npcId)}위)`,
          fn: () => {
            const target = magyoNpc(st.pendingChallenge.npcId);
            if (target) startRankDuel(target,
              leaderChallenge ? "leader_defense" : "defense");
          } });
        opts.push({ label: leaderChallenge
            ? "👑 복위 도전을 피한다 (교주 자리를 내준다)"
            : "⚔ 하극상 도전을 피한다 (서열을 내준다)",
          fn: () => showMenu(leaderChallenge
              ? "도전을 피하면 싸우지 않고 교주 자리를 전 교주에게 내준다. 정말 피하겠는가?"
              : "도전을 피하면 싸우지 않고 서열을 내준다. 정말 피하겠는가?",
            [{ label: "피한다 (서열 강등)", fn: () => refuseRankChallenge() }]) });
      } else if (!st.isLeader) {
        const elig = magyoLeaderEligibility(st, leaderCtx());
        opts.push({
          label: elig.ok
            ? "👑 교주전에 도전한다 (자격 충족 · 천마전 앞 교주)"
            : `👑 교주전 자격 문의 (부족 ${elig.missing.length}개)`,
          fn: () => {
            const leader = magyoNpc(MAGYO_LEADER_ID);
            if (leader) startRankDuel(leader, "leader_challenge");
            else toast(factionText(), 9000);
          } });
      }
      for (const faction of MAGYO_FACTIONS) opts.push(pledgeOption(st, faction));
      if (st.errand?.ready)
        opts.push({ label: `📜 교내 의뢰 보고: ${MAGYO_ERRANDS[st.errand.kind].title}`,
          fn: () => reportMagyoErrand() });
      else if (st.errand)
        opts.push({ label: `📜 교내 의뢰 포기: ${MAGYO_ERRANDS[st.errand.kind].title} (공헌 -5)`,
          fn: () => abandonMagyoErrand() });
      else if (st.errandDoneDay < gameDay()) {
        const kind = magyoErrandOffer(gameDay());
        opts.push({ label: `📜 교내 의뢰 받기: ${MAGYO_ERRANDS[kind].title} (공헌 +${MAGYO_ERRANDS[kind].contribution})`,
          fn: () => acceptMagyoErrand() });
      }
      const discount = magyoSupplyDiscount(st.playerRank);
      const mealCost = Math.round(15 * (1 - discount));
      const treatCost = Math.round(20 * (1 - discount));
      opts.push({ label: `🍚 교내 배급 식사 (${mealCost ? `${mealCost}냥` : "무료"} · 체력+40)`,
        fn: () => magyoSupply("meal") });
      opts.push({ label: `🌿 교내 치료 (${treatCost ? `${treatCost}냥` : "무료"} · 체력+60·내상 해소)`,
        fn: () => magyoSupply("treatment") });
    }
    return opts;
  }
  if (npc.id === MAGYO_LEADER_ID) {
    if (isMagyoMember() && st.isLeader &&
        st.pendingChallenge?.npcId === MAGYO_LEADER_ID) {
      opts.push({ label: "👑 복위 도전에 응한다 (교주 자리를 건다)",
        fn: () => startRankDuel(npc, "leader_defense") });
      opts.push({ label: "👑 도전을 피한다 (교주 자리를 내준다)",
        fn: () => showMenu("도전을 피하면 싸우지 않고 교주 자리를 전 교주에게 내준다. 정말 피하겠는가?",
          [{ label: "피한다 (폐위)", fn: () => refuseRankChallenge() }]) });
    } else if (isMagyoMember() && !st.isLeader) {
      const elig = magyoLeaderEligibility(st, leaderCtx());
      opts.push({
        label: elig.ok
          ? "👑 교주전 도전: 천마교주 (이기면 등극)"
          : `👑 교주전 자격 문의 (부족 ${elig.missing.length}개 · ${factionSummary(st)})`,
        fn: () => startRankDuel(npc, "leader_challenge") });
    } else {
      opts.push({ label: st.isLeader ? "👑 전 교주" : "👑 천마교주",
        fn: () => toast(`${npc.name}: “${npc.line}”`, 5200) });
    }
    opts.push(factionStatusOption(st));
    return opts;
  }
  const npcFaction = magyoFactionOfNpc(npc.id);
  if (!rung) {
    if (npcFaction && isMagyoMember()) {
      opts.push({ label: `🏯 ${npcFaction.name} 지지 ${magyoFactionSupport(st, npcFaction.id)} — ${npcFaction.perk}`,
        fn: () => toast(`${npc.name}: “${npcFaction.desc} ` +
          `지금 ${npcFaction.name}의 지지는 ${magyoFactionSupport(st, npcFaction.id)}이다. ` +
          `${MAGYO_FACTION_LEADER_SUPPORT}를 넘기면 교주전에서 우리 당이 선다.”`, 6400) });
      opts.push(pledgeOption(st, npcFaction));
    }
    return opts;
  }
  const oppRank = magyoOpponentRank(st, npc.id);
  if (st.errand?.kind === "message" && st.errand.targets.includes(npc.id) &&
      !st.errand.done.includes(npc.id))
    opts.push({ label: "📜 감독의 전언을 전한다", fn: () => errandTalkStep(npc) });
  if (isMagyoMember() && st.pendingChallenge?.npcId === npc.id) {
    opts.push({ label: `⚔ 하극상 도전에 응한다 (내 서열 ${st.playerRank}위를 건다)`,
      fn: () => startRankDuel(npc, "defense") });
    opts.push({ label: "⚔ 도전을 피한다 (서열을 내준다)",
      fn: () => showMenu("도전을 피하면 싸우지 않고 서열을 내준다. 정말 피하겠는가?",
        [{ label: "피한다 (서열 강등)", fn: () => refuseRankChallenge() }]) });
  } else if (oppRank < st.playerRank) {
    const elig = magyoChallengeEligibility(st, npc.id, {
      isMember: isMagyoMember(), atHub: true,
      gameMin: S.gameMin, duelActive: !!S.duel, playerHp: S.player.hp,
    });
    opts.push({
      label: elig.ok
        ? `⚔ 서열전 도전: 서열 ${oppRank}위 ${rung.title} ${npc.name} (이기면 자리 맞바꿈)`
        : `⚔ 서열전 문의 (서열 ${oppRank}위 ${npc.name})`,
      fn: () => startRankDuel(npc, "challenge"),
    });
  } else {
    opts.push({ label: `⚔ 서열 ${oppRank}위 ${npc.name} (내 아래 서열)`,
      fn: () => toast(`${npc.name}: “${rung.line}” (내 서열 ${st.playerRank}위가 위다. ` +
        `하극상 도전장이 오면 감독에게서 응답할 수 있다)`, 5200) });
  }
  if (npcFaction && isMagyoMember()) opts.push(pledgeOption(st, npcFaction));
  return opts;
}

/** 하극상 도전 판정: 후보가 성격·원한·전력으로 도전 여부를 정한다. */
function maybeIssueIncomingChallenge() {
  const st = magyoState();
  if (st.pendingChallenge || S.duel) return;
  if (st.nextIncomingAt === null || S.gameMin < st.nextIncomingAt) return;
  const grudges = {};
  for (const e of S.ledger)
    if (e.kind === "grudge" && e.target === "player" && !e.settled)
      grudges[e.subject] = (grudges[e.subject] || 0) + e.amount;
  if (st.isLeader) {
    // 교주에게는 전 교주(서열 2위)만 복위 도전을 낼 수 있다 (교율).
    // 파벌 지지가 약할수록 전 교주가 움직일 명분이 선다.
    const leader = magyoNpc(MAGYO_LEADER_ID);
    if (!leader || leader.dead || leader.downed) {
      st.nextIncomingAt = S.gameMin + 12 * 60;
      return;
    }
    const weakSupport = magyoSupportingFactions(st).length <
      MAGYO_FACTION_LEADER_COUNT;
    const decision = decideForNpc(leader, "encounter", {
      allyPower: 0, allyCount: 0, allyDownCount: 0, allyTotalCount: 0,
      homeGround: true, duty: weakSupport ? 0.7 : 0.3,
      crimeSeverity: weakSupport ? 0.6 : 0.3, witnessed: true,
      negotiationValue: Math.min(1, S.player.gold / 80),
    });
    if (["attack", "warn", "prepare_revenge"].includes(decision.action)) {
      S.magyo = issueMagyoChallenge(st, MAGYO_LEADER_ID, S.gameMin);
      playSfx("sectBell");
      toast(`👑 복위 도전장! 전 교주가 교주 자리를 되찾으려 한다. ` +
        `감독이나 전 교주에게 응답하라 ` +
        `(${magyoFactionPerks(st).challengeGraceMin ? "이틀" : "하루"} 안에 ` +
        `응하지 않으면 자리를 내준다)`, 6800);
    } else {
      st.nextIncomingAt = S.gameMin + 12 * 60;
    }
    return;
  }
  // 원한 깊은 후보부터, 최대 3명까지 유틸리티 AI로 판단한다.
  const candidates = MAGYO_LADDER
    .filter((r) => magyoOpponentRank(st, r.npcId) > st.playerRank)
    .sort((a, b) => ((grudges[b.npcId] || 0) - (grudges[a.npcId] || 0)) ||
      (magyoOpponentRank(st, a.npcId) - magyoOpponentRank(st, b.npcId)))
    .slice(0, 3);
  for (const rung of candidates) {
    const npc = magyoNpc(rung.npcId);
    if (!npc || npc.dead || npc.downed) continue;
    const decision = decideForNpc(npc, "encounter", {
      allyPower: 0, allyCount: 0, allyDownCount: 0, allyTotalCount: 0,
      homeGround: true, duty: 0.3, crimeSeverity: 0.3, witnessed: true,
      negotiationValue: Math.min(1, S.player.gold / 80),
    });
    if (["attack", "warn", "prepare_revenge"].includes(decision.action)) {
      S.magyo = issueMagyoChallenge(st, rung.npcId, S.gameMin);
      playSfx("sectBell");
      toast(`⚔ 하극상 도전장! 서열 ${magyoOpponentRank(st, rung.npcId)}위 ${rung.name}${subjectJosa(rung.name)} ` +
        `내 서열 ${st.playerRank}위를 노린다. 감독이나 도전자에게 응답하라 ` +
        `(${magyoFactionPerks(st).challengeGraceMin ? "이틀" : "하루"} 안에 ` +
        `응하지 않으면 서열을 내준다)`, 6400);
      return;
    }
  }
  // 아무도 덤비지 않았다 — 성격상 물러선 것이다. 반나절 뒤 다시 본다.
  st.nextIncomingAt = S.gameMin + 12 * 60;
}

/** 매 틱 마교 루프 (sim.js에서 호출): 의뢰 진행·링아웃·항복·도전장. */
export function updateMagyo(dt) {
  if (!atMagyoHub() || !isMagyoMember()) return;
  const st = magyoState(), p = S.player;
  // 서열전 링아웃: 연무장을 벗어나면 패배 선언
  if (S.duel?.kind === "magyo_rank") {
    const dx = p.pos.x - MAGYO_ARENA.x, dz = p.pos.z - MAGYO_ARENA.z;
    if (Math.hypot(dx, dz) > MAGYO_ARENA.radius ||
        p.pos.y < (S.hubBaseY || 0) + MAGYO_ARENA.y - 2) { // ARENA.y는 로컬 높이
      p.hp = Math.max(1, p.hp);
      resolveRankDuel(false, "ringout");
      return;
    }
    // 상대 항복 판단: 크게 밀리면 성격·전력에 따라 검을 거둔다 (강자지존)
    const npc = S.duel.opponent;
    if (npc && S.tick % 45 === 0 && npc.hp / npc.maxHp <= 0.3) {
      const decision = decideForNpc(npc, "combat", {
        allyPower: 0, allyCount: 0, allyDownCount: 0, allyTotalCount: 0,
        homeGround: true, crimeSeverity: 0.4, witnessed: true,
        escapeChance: 0.2,
        negotiationValue: Math.min(1, p.gold / 80),
      });
      if (["surrender", "flee", "negotiate"].includes(decision.action)) {
        resolveRankDuel(true, "concede");
        return;
      }
    }
  }
  // 교내 의뢰 진행
  if (st.errand && !st.errand.ready) {
    if (st.errand.kind === "patrol") {
      for (const point of MAGYO_PATROL_POINTS) {
        if (st.errand.done.includes(point.id)) continue;
        if (Math.hypot(p.pos.x - point.x, p.pos.z - point.z) < 4 &&
            atLocalHeight(p.pos.y, S.hubBaseY, point.y, 3)) {
          const { errand, advanced } = magyoErrandStep(st.errand, point.id);
          if (advanced) {
            st.errand = errand;
            toast(errand.ready
              ? "📜 순찰을 마쳤다. 서열전 감독에게 보고하라"
              : `📜 순찰: ${point.name} 확인 (${errand.done.length}/${errand.targets.length})`,
              4000);
          }
          break;
        }
      }
    } else if (st.errand.kind === "gate_guard") {
      const atGate = Math.hypot(p.pos.x - MAGYO_GATE_POINT.x,
        p.pos.z - MAGYO_GATE_POINT.z) < MAGYO_GATE_POINT.radius &&
          isNearLocalGround(p.pos.y, S.hubBaseY, 2.5);
      const before = st.errand.guardSec;
      const { errand } = magyoErrandGuardTick(st.errand, dt, atGate);
      st.errand = errand;
      if (errand.ready)
        toast("📜 산문 경계를 마쳤다. 서열전 감독에게 보고하라", 4200);
      else if (atGate && Math.floor(before) !== Math.floor(errand.guardSec) &&
          Math.floor(errand.guardSec) % 5 === 0 && errand.guardSec > 0)
        toast(`📜 산문 경계 중… (${Math.floor(errand.guardSec)}/${MAGYO_GUARD_SECONDS}초)`, 1600);
    }
  }
  // 도전장 기한 초과 (본산에 있는 동안만 시계가 간다)
  if (st.pendingChallenge && S.gameMin >= st.pendingChallenge.expiresAtGameMin) {
    const npc = magyoNpc(st.pendingChallenge.npcId);
    const res = forfeitMagyoChallenge(st, S.gameMin);
    if (res) applyDuelResult(res, npc, "forfeit");
    return;
  }
  maybeIssueIncomingChallenge();
}
