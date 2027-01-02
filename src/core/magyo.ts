// 마교 콘텐츠: 서열전 + 하극상 + 교내 의뢰 + 파벌 정치 + 교주전 (순수 로직)
// 설계: docs/magyo.md, docs/faction-balance.md(억울함→원한→하극상 루프),
// docs/spec-review.md 우선순위 14번. 게임 미러: src/game/magyo.js
// (하네스 패리티 검사).
//
// 핵심 루프: 본산 연무장에서 바로 위 서열에게 공식 도전해 이기면 서열을
// 맞바꾸고 공헌·금화·악명을 얻지만, 꺾인 상대의 원한이 은원 장부에 남아
// 하극상 도전으로 돌아온다. 방어는 거부/기한 초과 시 서열을 내주는 대가가
// 있고, 교내 의뢰(순찰·전언·산문 경계)는 도전 사이 공헌을 쌓는 일상이다.
// 서열은 공헌 지위(sects.ts rank)와 별개 축이다: 지위는 쌓아 오르고,
// 서열은 빼앗아 오른다.

import { uniqueNpcProfile } from "./unique-npc-profiles.ts";
export const MAGYO_HUB_ID = "magyo_hq";
export const MAGYO_SUPERVISOR_ID = "magyo_hq_npc2"; // 서열전 감독 (기존 NPC)
export const MAGYO_ARENA = { x: 0, z: -54.88, y: 12.61, radius: 19.6 }; // 연무장 링 (2.8배 확대)
export const MAGYO_START_RANK = 24; // 신입 교도 서열 (숫자가 작을수록 높다)
export const MAGYO_CHALLENGE_COOLDOWN_MIN = 12 * 60; // 같은 상대 재도전 간격
export const MAGYO_INCOMING_INTERVAL_MIN = 2 * 1440; // 하극상 도전 주기
export const MAGYO_PENDING_EXPIRE_MIN = 1440; // 도전장 응답 기한 (본산 체류 중)

export interface MagyoRung {
  npcId: string;
  name: string;
  title: string; // 서열 칭호
  rank: number; // 초기 서열
  maxHp: number;
  dmg: number;
  speed: number;
  color: number;
  line: string;
  spot: [number, number, number]; // 본산 배치 [x, z, y] — 높은 서열일수록 높은 테라스
}

/** 서열 사다리 8인. 기존 본산 NPC(호법·교도)를 포함하고 나머지를 새로 세운다. */
export const MAGYO_LADDER: MagyoRung[] = [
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
export const magyoRungById = (npcId: string) =>
  MAGYO_LADDER.find((r) => r.npcId === npcId) || null;
/** 사다리 단계(0=최하위). 보상 규모 산정용. */
export const magyoRungIndex = (npcId: string) =>
  MAGYO_LADDER.findIndex((r) => r.npcId === npcId);

/** 서열 숫자 → 칭호. */
export function magyoRankTitle(rank: number): string {
  if (rank <= 1) return "천마교주";
  if (rank <= 2) return "좌호법급";
  if (rank <= 5) return "호법급";
  if (rank <= 11) return "당주급";
  if (rank <= 17) return "정예교도급";
  return "하위 교도";
}
/** 서열에 따른 본산 배급(식사·치료) 할인율. 강자는 교가 먹여 살린다. */
export function magyoSupplyDiscount(rank: number): number {
  if (rank <= 5) return 1;
  if (rank <= 11) return 0.5;
  if (rank <= 17) return 0.25;
  return 0;
}


// ---------- 파벌 정치 ----------
// 본산 핵심 구역의 세 당(혈마당·사자당·호법당)이 교내 정치의 축이다.
// 서열은 개인의 강함이지만, 교주 자리는 강함만으로 앉을 수 없다 —
// 파벌 과반의 지지가 있어야 도전이 공식으로 인정된다. 지지도는
// 교내 의뢰·서열전·후원(선택)으로 움직이고, 한쪽을 올리면 다른 쪽이
// 식는 경우가 있어 전부 다 잡기는 어렵다.
export type MagyoFactionId = "blood" | "envoy" | "guardian";
export interface MagyoFaction {
  id: MagyoFactionId;
  name: string; // 당 이름 (본산 건물과 같다)
  building: string;
  memberNpcIds: string[]; // 서열 사다리 소속 인물
  discipleNpcId: string; // 본산 레이아웃의 당 교도 NPC
  errandKind: MagyoErrandKind; // 이 파벌이 중히 여기는 교내 의뢰
  desc: string;
  perk: string; // 지지 40 이상 혜택 설명
}
export const MAGYO_FACTION_START_SUPPORT = 20;
export const MAGYO_FACTION_PERK_SUPPORT = 40; // 혜택이 열리는 지지
export const MAGYO_FACTION_LEADER_SUPPORT = 55; // 교주전 지지로 세는 지지
export const MAGYO_FACTION_LEADER_COUNT = 2; // 필요한 지지 파벌 수 (과반)
export const MAGYO_PLEDGE_COST = 60; // 파벌 후원금 (냥, 파벌당 하루 1회)
export const MAGYO_PLEDGE_GAIN = 7;
export const MAGYO_FACTIONS: MagyoFaction[] = [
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
export const magyoFactionById = (id: string) =>
  MAGYO_FACTIONS.find((f) => f.id === id) || null;
/** NPC가 속한 파벌 (사다리 인물·당 교도). 무소속이면 null. */
export function magyoFactionOfNpc(npcId: string): MagyoFaction | null {
  return MAGYO_FACTIONS.find((f) =>
    f.memberNpcIds.includes(npcId) || f.discipleNpcId === npcId) || null;
}
export const magyoErrandFaction = (kind: MagyoErrandKind): MagyoFaction =>
  MAGYO_FACTIONS.find((f) => f.errandKind === kind)!;

// ---------- 교주 ----------
// 교주는 서열 사다리 밖 1위 자리다. 서열 2위(좌호법급)만, 파벌 과반의
// 지지를 등에 업고, 공헌 지위가 선 자만 공식 교주전에 설 수 있다.
// 등극 뒤에는 전 교주(2위)만 복위 도전을 낼 수 있다 — 교주전은
// 아래 서열이 함부로 거는 하극상이 아니라는 교율이다.
export const MAGYO_LEADER_ID = "magyo_leader";
export const MAGYO_LEADER = {
  npcId: MAGYO_LEADER_ID,
  name: uniqueNpcProfile(MAGYO_LEADER_ID)!.name,
  formerName: `전 교주 ${uniqueNpcProfile(MAGYO_LEADER_ID)!.name}`,
  title: uniqueNpcProfile(MAGYO_LEADER_ID)!.title, rank: 1,
  maxHp: 340, dmg: 15, speed: 5.1, color: 0x1a1420,
  line: "서열 2위까지 올랐다면 알 것이다. 이 자리는 빼앗는 자의 것이다. 단, 교가 너를 따를 때만.",
  formerLine: "자리를 빼앗겼을 뿐, 교는 아직 나를 기억한다. 방심하면 되찾겠다.",
  spot: [0, -112, 12.61] as [number, number, number], // 천마전 앞 (2.8배 확대)
};
export const MAGYO_LEADER_REQUIRED_RANK = 2;
export const MAGYO_LEADER_REQUIRED_CONTRIBUTION = 120;
export const MAGYO_LEADER_COOLDOWN_MIN = 3 * 1440; // 패배·폐위 뒤 재도전 간격

// ---------- 교내 의뢰 ----------
export type MagyoErrandKind = "patrol" | "message" | "gate_guard";
export interface MagyoErrand {
  kind: MagyoErrandKind;
  day: number; // 수주한 게임 일차 (하루 1건)
  targets: string[]; // patrol: 지점 id / message: NPC id / gate_guard: []
  done: string[]; // 완료한 지점·전언 대상
  guardSec: number; // 산문 경계 누적 초
  ready: boolean; // 보고 가능
}
export const MAGYO_ERRANDS: Record<MagyoErrandKind, {
  title: string; desc: string; contribution: number; gold: number;
}> = {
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

/** 그날의 교내 의뢰 (날짜로 결정적 순환 — 매일 같은 의뢰가 반복되지 않는다). */
export function magyoErrandOffer(day: number): MagyoErrandKind {
  const kinds: MagyoErrandKind[] = ["patrol", "message", "gate_guard"];
  return kinds[((day % 3) + 3) % 3];
}
/** 전언 대상 3인 (날짜로 결정적 선택, 사다리 하위부터 순환). */
export function magyoMessageTargets(day: number): string[] {
  const ids = MAGYO_LADDER.map((r) => r.npcId);
  const start = ((day * 3) % ids.length + ids.length) % ids.length;
  return [0, 1, 2].map((i) => ids[(start + i) % ids.length]);
}
export function startMagyoErrand(kind: MagyoErrandKind, day: number): MagyoErrand {
  return {
    kind, day,
    targets: kind === "patrol" ? MAGYO_PATROL_POINTS.map((p) => p.id)
      : kind === "message" ? magyoMessageTargets(day) : [],
    done: [], guardSec: 0, ready: false,
  };
}
/** 순찰 지점/전언 대상 하나 완료. 전부 끝나면 ready(보고 가능). */
export function magyoErrandStep(errand: MagyoErrand, targetId: string):
    { errand: MagyoErrand; advanced: boolean } {
  if (errand.ready || !errand.targets.includes(targetId) ||
      errand.done.includes(targetId))
    return { errand, advanced: false };
  const done = [...errand.done, targetId];
  return {
    errand: { ...errand, done, ready: done.length >= errand.targets.length },
    advanced: true,
  };
}
/** 산문 경계 누적. 자리에 있을 때만 시간이 쌓인다. */
export function magyoErrandGuardTick(errand: MagyoErrand, dtSec: number,
    atGate: boolean): { errand: MagyoErrand; advanced: boolean } {
  if (errand.kind !== "gate_guard" || errand.ready || !atGate || dtSec <= 0)
    return { errand, advanced: false };
  const guardSec = Math.min(MAGYO_GUARD_SECONDS, errand.guardSec + dtSec);
  return {
    errand: { ...errand, guardSec, ready: guardSec >= MAGYO_GUARD_SECONDS },
    advanced: guardSec >= MAGYO_GUARD_SECONDS,
  };
}

// ---------- 상태 ----------
export interface MagyoPendingChallenge {
  npcId: string;
  issuedAtGameMin: number;
  expiresAtGameMin: number;
}
export interface MagyoState {
  playerRank: number;
  opponentRanks: Record<string, number>; // npcId -> 현재 서열 (맞바꿈 반영)
  wins: number;
  losses: number;
  cooldownUntil: Record<string, number>; // npcId -> 재도전 가능 gameMin
  pendingChallenge: MagyoPendingChallenge | null; // 하극상 도전장
  nextIncomingAt: number | null; // 다음 하극상 도전 판정 gameMin
  errand: MagyoErrand | null;
  errandDoneDay: number; // 마지막으로 의뢰를 마친(또는 포기한) 일차
  factionSupport: Record<MagyoFactionId, number>; // 파벌별 지지도 0~100
  factionPledgeDay: Record<MagyoFactionId, number>; // 파벌별 마지막 후원 일차
  isLeader: boolean; // 천마교주 등극 여부 (서열 1위)
  leaderCooldownUntil: number; // 교주전 재도전 가능 gameMin
  leaderAttempts: number; // 교주전 도전 횟수 (방어전 제외)
}
export const emptyMagyoState = (): MagyoState => ({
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
export const magyoOpponentRank = (state: MagyoState, npcId: string) =>
  state.opponentRanks[npcId] ?? magyoRungById(npcId)?.rank ?? MAGYO_START_RANK;
/** 교주 자리 보유자의 서열 (내가 교주면 전 교주가 2위). */
export const magyoLeaderRank = (state: MagyoState) => state.isLeader ? 2 : 1;

const clampSupport = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
/** 상태 깊은 복사 (중첩 기록까지 — 원본 불변 보장). */
export function cloneMagyoState(state: MagyoState): MagyoState {
  return { ...state,
    opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: state.pendingChallenge ? { ...state.pendingChallenge } : null,
    errand: state.errand ? { ...state.errand,
      targets: [...state.errand.targets], done: [...state.errand.done] } : null,
    factionSupport: { ...state.factionSupport },
    factionPledgeDay: { ...state.factionPledgeDay } };
}
export const magyoFactionSupport = (state: MagyoState, id: MagyoFactionId) =>
  clampSupport(state.factionSupport?.[id] ?? MAGYO_FACTION_START_SUPPORT);
/** 지지도가 기준 이상인 파벌 목록. */
export const magyoSupportingFactions = (state: MagyoState,
    threshold = MAGYO_FACTION_LEADER_SUPPORT) =>
  MAGYO_FACTIONS.filter((f) => magyoFactionSupport(state, f.id) >= threshold);
/** 파벌 지지 변동 적용 (불변, 0~100 클램프). */
export function applyMagyoFactionDelta(state: MagyoState,
    delta: Partial<Record<MagyoFactionId, number>>): MagyoState {
  const next = cloneMagyoState(state);
  for (const f of MAGYO_FACTIONS)
    if (delta[f.id]) next.factionSupport[f.id] =
      clampSupport(magyoFactionSupport(state, f.id) + delta[f.id]!);
  return next;
}
const supportDiff = (before: MagyoState, after: MagyoState):
    Record<MagyoFactionId, number> => Object.fromEntries(MAGYO_FACTIONS.map(
  (f) => [f.id, magyoFactionSupport(after, f.id) -
    magyoFactionSupport(before, f.id)])) as Record<MagyoFactionId, number>;

export interface MagyoFactionPerks {
  supplyHealBonus: number; // 혈마당 지지 (+교주 등극)
  errandGoldBonus: number; // 사자당 지지 (+교주 등극)
  challengeGraceMin: number; // 호법당 지지: 도전장 기한 연장
}
/** 파벌 지지 혜택 (교주전 자격과 별개의 실제 효과). */
export function magyoFactionPerks(state: MagyoState): MagyoFactionPerks {
  const has = (id: MagyoFactionId) =>
    magyoFactionSupport(state, id) >= MAGYO_FACTION_PERK_SUPPORT;
  return {
    supplyHealBonus: (has("blood") ? 20 : 0) + (state.isLeader ? 20 : 0),
    errandGoldBonus: (has("envoy") ? 15 : 0) + (state.isLeader ? 20 : 0),
    challengeGraceMin: has("guardian") ? 1440 : 0,
  };
}
/**
 * 교내 의뢰가 파벌 지지도에 주는 변동. 의뢰 종류마다 중히 여기는 당이
 * 다르고(순찰=호법당, 전언=사자당, 산문 경계=혈마당), 완료하면 그 당이
 * 크게, 나머지 당이 조금 오른다. 포기하면 그 당의 신뢰를 잃는다.
 */
export function magyoErrandSupportDelta(kind: MagyoErrandKind, completed: boolean):
    Record<MagyoFactionId, number> {
  const main = magyoErrandFaction(kind).id;
  return Object.fromEntries(MAGYO_FACTIONS.map((f) => [f.id,
    completed ? (f.id === main ? 8 : 2) : (f.id === main ? -6 : -1)])) as
    Record<MagyoFactionId, number>;
}
export const applyMagyoErrandSupport = (state: MagyoState,
    kind: MagyoErrandKind, completed: boolean) =>
  applyMagyoFactionDelta(state, magyoErrandSupportDelta(kind, completed));
/**
 * 파벌 후원 (선택 경로): 금화를 내고 한 파벌의 지지를 사면 다른 파벌은
 * 식는다. 파벌당 하루 1회 — 돈만으로 하루에 교를 사지는 못한다.
 */
export function pledgeMagyoFaction(state: MagyoState, factionId: MagyoFactionId,
    day: number, gold: number): { ok: boolean; reason: string;
    state: MagyoState; cost: number } {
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
    [f.id, f.id === factionId ? MAGYO_PLEDGE_GAIN : -2])) as
    Record<MagyoFactionId, number>;
  const next = applyMagyoFactionDelta(state, delta);
  next.factionPledgeDay[factionId] = day;
  return { ok: true, reason: "", state: next, cost: MAGYO_PLEDGE_COST };
}
/**
 * 서열전이 파벌 지지도에 주는 변동. 소속 파벌의 강자를 꺾으면 그 당이
 * 강자를 인정하고(+12) 다른 당은 경계한다(-2). 무소속 상대를 꺾으면
 * 교 전체가 조금 인정한다. 패배·방어 실패는 위신을 깎는다.
 */
export function magyoDuelSupportDelta(npcId: string, won: boolean,
    kind: "challenge" | "defense"): Record<MagyoFactionId, number> {
  const faction = magyoFactionOfNpc(npcId);
  const all = (main: number, other: number) => Object.fromEntries(
    MAGYO_FACTIONS.map((f) => [f.id,
      !faction ? main : f.id === faction.id ? main : other])) as
    Record<MagyoFactionId, number>;
  if (won && kind === "challenge") return faction ? all(12, -2) : all(2, 2);
  if (won) return faction ? all(6, 0) : all(1, 1);
  if (kind === "defense") return faction ? all(-6, -2) : all(-2, -2);
  return faction ? all(-4, 0) : all(-1, -1);
}

/** 바로 위 서열 상대 (공식 도전 대상). 최고 서열이면 null. */
export function magyoNextOpponent(state: MagyoState): MagyoRung | null {
  let best: MagyoRung | null = null;
  for (const rung of MAGYO_LADDER) {
    const rank = magyoOpponentRank(state, rung.npcId);
    if (rank < state.playerRank &&
        (!best || rank > magyoOpponentRank(state, best.npcId)))
      best = rung;
  }
  return best;
}
/** 하극상 후보: 내 아래 서열 중 가장 가까운 자 (원한이 깊으면 그쪽 우선). */
export function magyoIncomingCandidate(state: MagyoState,
    grudges: Record<string, number> = {}): MagyoRung | null {
  if (state.isLeader) return null; // 교주에게는 전 교주만 복위 도전을 낸다
  const below = MAGYO_LADDER.filter(
    (r) => magyoOpponentRank(state, r.npcId) > state.playerRank);
  if (!below.length) return null;
  return below.sort((a, b) =>
    ((grudges[b.npcId] || 0) - (grudges[a.npcId] || 0)) ||
    (magyoOpponentRank(state, a.npcId) - magyoOpponentRank(state, b.npcId)))[0];
}

export interface MagyoChallengeContext {
  isMember: boolean; // 천마신교 소속인가
  atHub: boolean; // 본산에 있는가
  gameMin: number;
  duelActive: boolean;
  playerHp: number;
}
/** 공식 서열전 도전 자격. 바로 위 서열만 도전할 수 있다 (사다리 규칙). */
export function magyoChallengeEligibility(state: MagyoState, npcId: string,
    ctx: MagyoChallengeContext): { ok: boolean; reason: string } {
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

export interface MagyoDuelResult {
  state: MagyoState;
  kind: "challenge" | "defense";
  won: boolean;
  rankBefore: number;
  rankAfter: number;
  contribution: number; // +획득 / -상실 (게임 쪽에서 공헌에 반영, 0 아래로는 안 깎임)
  gold: number; // +획득 / -상실 상한 (실제 상실은 소지금으로 제한)
  standing: number; // 평판 변동 (악명)
  credit: number;
  grudge: number; // 진 쪽이 이긴 쪽에게 품는 원한 (은원 장부)
  itemId: string | null; // 이정표 보상 아이템
  supportDelta: Record<MagyoFactionId, number>; // 파벌 지지도 변동 (실제 적용분)
}
/**
 * 서열전 결과 적용 (불변).
 * - 도전 승리: 서열 맞바꿈 + 공헌/금화/악명, 꺾인 상대의 원한이 남는다.
 * - 도전 패배: 서열 유지, 공헌·금화를 빼앗기고 재도전 쿨다운, 내 원한이 남는다.
 * - 방어 승리: 서열 유지 + 작은 보상. 방어 패배: 서열 맞바꿈(강등).
 */
export function resolveMagyoDuel(state: MagyoState, npcId: string,
    won: boolean, kind: "challenge" | "defense", gameMin: number): MagyoDuelResult {
  const idx = Math.max(0, magyoRungIndex(npcId));
  const oppRank = magyoOpponentRank(state, npcId);
  const next = cloneMagyoState(state);
  next.pendingChallenge = kind === "defense" ? null : state.pendingChallenge;
  next.wins = state.wins + (won ? 1 : 0);
  next.losses = state.losses + (won ? 0 : 1);
  // 서열전 결과는 파벌 정치로 번진다 (소속 당의 인정/위신 하락)
  const supportDelta = magyoDuelSupportDelta(npcId, won, kind);
  for (const f of MAGYO_FACTIONS)
    next.factionSupport[f.id] = clampSupport(
      magyoFactionSupport(state, f.id) + supportDelta[f.id]);
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null as string | null,
    supportDelta: supportDiff(state, next) };
  if (won && kind === "challenge") {
    next.playerRank = oppRank;
    next.opponentRanks[npcId] = state.playerRank;
    // 자리를 빼앗긴 자는 언젠가 되찾으러 온다 (하극상 예약)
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
  // 도전 패배
  next.cooldownUntil[npcId] = gameMin + MAGYO_CHALLENGE_COOLDOWN_MIN;
  return { ...base, contribution: -5, gold: -(8 + idx * 4),
    standing: 1, credit: -1, grudge: 12 + idx * 2 };
}

/** 하극상 도전장 발급. */
export function issueMagyoChallenge(state: MagyoState, npcId: string,
    gameMin: number): MagyoState {
  const next = cloneMagyoState(state);
  next.pendingChallenge = { npcId, issuedAtGameMin: gameMin,
    // 호법당 지지가 높으면 교율이 응답 기한을 하루 더 준다
    expiresAtGameMin: gameMin + MAGYO_PENDING_EXPIRE_MIN +
      magyoFactionPerks(state).challengeGraceMin };
  next.nextIncomingAt = null;
  return next;
}
/**
 * 도전 거부/기한 초과: 싸우지 않고 서열을 내준다 (약육강식의 대가).
 * 공헌도 깎이고, 도전자는 원한을 품은 채 자리를 차지한다.
 */
export function forfeitMagyoChallenge(state: MagyoState, gameMin: number):
    MagyoDuelResult | null {
  const pending = state.pendingChallenge;
  if (!pending) return null;
  if (pending.npcId === MAGYO_LEADER_ID) {
    // 전 교주의 복위 도전을 피하면 교주 자리를 내준다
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

// ---------- 교주전 ----------
export interface MagyoLeaderContext extends MagyoChallengeContext {
  contribution: number; // 천마신교 공헌
}
/**
 * 교주전 자격. 부족한 조건을 전부 목록으로 돌려준다 — 감독/교주 메뉴가
 * 그대로 읽어 줘서 플레이어가 무엇을 채워야 하는지 알 수 있다.
 */
export function magyoLeaderEligibility(state: MagyoState,
    ctx: MagyoLeaderContext): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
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
/**
 * 교주전 결과 적용 (불변). 공식 대결이라 범죄/적대 파이프라인을 타지
 * 않는다 (게임 쪽 S.duel 서열전 면제 재사용).
 * - 도전 승리: 서열 1위 등극 + 큰 보상. 지지 파벌은 더 굳어지고
 *   반대 파벌은 반발한다. 전 교주의 원한과 복위 도전이 예약된다.
 * - 도전 패배: 서열 유지, 공헌·금화 상실, 전 파벌 위신 하락, 3일 쿨다운.
 * - 방어(복위 도전) 승리: 자리 유지. 패배: 서열 2위로 폐위 + 쿨다운.
 */
export function resolveMagyoLeaderDuel(state: MagyoState, won: boolean,
    kind: "challenge" | "defense", gameMin: number): MagyoDuelResult {
  const next = cloneMagyoState(state);
  next.pendingChallenge = kind === "defense" ? null : state.pendingChallenge;
  next.wins = state.wins + (won ? 1 : 0);
  next.losses = state.losses + (won ? 0 : 1);
  if (kind === "challenge") next.leaderAttempts = state.leaderAttempts + 1;
  const setSupport = (fn: (f: MagyoFaction) => number) => {
    for (const f of MAGYO_FACTIONS)
      next.factionSupport[f.id] = clampSupport(
        magyoFactionSupport(state, f.id) + fn(f));
  };
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null as string | null,
    supportDelta: supportDiff(state, next) };
  const finish = (patch: Partial<MagyoDuelResult>): MagyoDuelResult =>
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
  // 도전 패배
  next.leaderCooldownUntil = gameMin + MAGYO_LEADER_COOLDOWN_MIN;
  setSupport(() => -5);
  return finish({ contribution: -20, gold: -100, standing: 3, credit: -5,
    grudge: 20 });
}

// ---------- 세이브 정리 ----------
/** 세이브/외부 입력 정리: 모르는 상대·깨진 값은 기본값으로 (구버전 호환). */
export function sanitizeMagyoState(raw: unknown): MagyoState {
  const out = emptyMagyoState();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const rank = num(r.playerRank);
  if (rank !== null) out.playerRank = Math.max(1, Math.min(99, Math.floor(rank)));
  if (typeof r.opponentRanks === "object" && r.opponentRanks !== null)
    for (const rung of MAGYO_LADDER) {
      const v = num((r.opponentRanks as Record<string, unknown>)[rung.npcId]);
      if (v !== null)
        out.opponentRanks[rung.npcId] = Math.max(1, Math.min(99, Math.floor(v)));
    }
  out.wins = Math.max(0, Math.floor(num(r.wins) ?? 0));
  out.losses = Math.max(0, Math.floor(num(r.losses) ?? 0));
  if (typeof r.cooldownUntil === "object" && r.cooldownUntil !== null)
    for (const rung of MAGYO_LADDER) {
      const v = num((r.cooldownUntil as Record<string, unknown>)[rung.npcId]);
      if (v !== null) out.cooldownUntil[rung.npcId] = v;
    }
  // 파벌 정치·교주 (구버전 세이브에는 없음 — 기본 지지도에서 시작)
  if (typeof r.factionSupport === "object" && r.factionSupport !== null)
    for (const f of MAGYO_FACTIONS) {
      const v = num((r.factionSupport as Record<string, unknown>)[f.id]);
      if (v !== null) out.factionSupport[f.id] = clampSupport(v);
    }
  if (typeof r.factionPledgeDay === "object" && r.factionPledgeDay !== null)
    for (const f of MAGYO_FACTIONS) {
      const v = num((r.factionPledgeDay as Record<string, unknown>)[f.id]);
      if (v !== null) out.factionPledgeDay[f.id] = Math.floor(v);
    }
  out.isLeader = r.isLeader === true;
  out.leaderCooldownUntil = Math.max(0, num(r.leaderCooldownUntil) ?? 0);
  out.leaderAttempts = Math.max(0, Math.floor(num(r.leaderAttempts) ?? 0));
  // 서열 1위인데 등극 기록이 없으면 등극으로 복원하고, 등극했으면 1위로 맞춘다
  if (out.playerRank <= 1) { out.playerRank = 1; out.isLeader = true; }
  if (out.isLeader) out.playerRank = 1;
  const pc = r.pendingChallenge as Record<string, unknown> | null;
  if (pc && typeof pc === "object" && typeof pc.npcId === "string" &&
      // 교주에게는 전 교주(복위 도전)만, 그 외에는 사다리 상대만 도전장을 낸다
      (out.isLeader ? pc.npcId === MAGYO_LEADER_ID : !!magyoRungById(pc.npcId)) &&
      num(pc.issuedAtGameMin) !== null && num(pc.expiresAtGameMin) !== null)
    out.pendingChallenge = { npcId: pc.npcId,
      issuedAtGameMin: num(pc.issuedAtGameMin)!,
      expiresAtGameMin: num(pc.expiresAtGameMin)! };
  out.nextIncomingAt = num(r.nextIncomingAt);
  const er = r.errand as Record<string, unknown> | null;
  if (er && typeof er === "object" &&
      (er.kind === "patrol" || er.kind === "message" || er.kind === "gate_guard") &&
      num(er.day) !== null) {
    const kind = er.kind as MagyoErrandKind;
    const fresh = startMagyoErrand(kind, Math.floor(num(er.day)!));
    const done = Array.isArray(er.done)
      ? er.done.filter((d): d is string =>
          typeof d === "string" && fresh.targets.includes(d)) : [];
    out.errand = { ...fresh, done: [...new Set(done)],
      guardSec: Math.max(0, Math.min(MAGYO_GUARD_SECONDS, num(er.guardSec) ?? 0)),
      ready: er.ready === true ||
        (fresh.targets.length > 0 && done.length >= fresh.targets.length) };
    if (kind === "gate_guard" && out.errand.guardSec >= MAGYO_GUARD_SECONDS)
      out.errand.ready = true;
  }
  out.errandDoneDay = Math.floor(num(r.errandDoneDay) ?? -1);
  return out;
}
