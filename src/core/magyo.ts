// 마교 콘텐츠: 서열전 + 하극상 + 교내 의뢰 (순수 로직)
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

export const MAGYO_HUB_ID = "magyo_hq";
export const MAGYO_SUPERVISOR_ID = "magyo_hq_npc2"; // 서열전 감독 (기존 NPC)
export const MAGYO_ARENA = { x: 0, z: -19.6, y: 9.14, radius: 7 }; // 연무장 링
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
    spot: [-6, 7.5, 3.14] },
  { npcId: "magyo_rank_bloodhand", name: "혈수객", title: "정예 후보", rank: 17,
    maxHp: 95, dmg: 6, speed: 4.4, color: 0x6a2a3a,
    line: "내 자리가 탐나면 피로 값을 치러라.",
    spot: [6, 7.5, 3.14] },
  { npcId: "magyo_rank_ironpalm", name: "철사장", title: "정예교도", rank: 14,
    maxHp: 115, dmg: 7, speed: 4.5, color: 0x3a3a4a,
    line: "장법 한 번에 뼈가 울릴 것이다. 각오했나?",
    spot: [-6, -6.5, 6.14] },
  { npcId: "magyo_rank_yinpung", name: "음풍당주", title: "당주", rank: 11,
    maxHp: 140, dmg: 8, speed: 4.6, color: 0x2a3a4a,
    line: "바람 소리가 들리면 이미 늦은 것이다.",
    spot: [6, -6.5, 6.14] },
  { npcId: "magyo_rank_bloodhall", name: "혈마당주", title: "당주", rank: 8,
    maxHp: 170, dmg: 9, speed: 4.7, color: 0x7a1f2a,
    line: "혈마공의 맛을 보여 주마. 살아서 내려가면 인정하지.",
    spot: [-15.5, -19.6, 9.14] },
  { npcId: "magyo_rank_leftenvoy", name: "좌사자", title: "호법급", rank: 5,
    maxHp: 205, dmg: 11, speed: 4.8, color: 0x4a2a5a,
    line: "교주님의 그림자 아래, 내 서열은 함부로 노리는 게 아니다.",
    spot: [15.5, -19.6, 9.14] },
  { npcId: "magyo_rank_rightguardian", name: "우호법", title: "호법", rank: 3,
    maxHp: 240, dmg: 12, speed: 4.9, color: 0x5a1f3a,
    line: "호법의 자리는 빼앗는 자의 것이다. 그럴 만한 그릇인가?",
    spot: [-6.8, -19.6, 9.14] },
  { npcId: "magyo_hq_npc1", name: "마교 호법", title: "좌호법", rank: 2,
    maxHp: 280, dmg: 13, speed: 5.0, color: 0x2a222c,
    line: "교에 들어온 이상, 서열로 말하라. 나를 꺾으면 교주 다음이다.",
    spot: [-4, -19.6, 9.14] },
];
export const magyoRungById = (npcId: string) =>
  MAGYO_LADDER.find((r) => r.npcId === npcId) || null;
/** 사다리 단계(0=최하위). 보상 규모 산정용. */
export const magyoRungIndex = (npcId: string) =>
  MAGYO_LADDER.findIndex((r) => r.npcId === npcId);

/** 서열 숫자 → 칭호. */
export function magyoRankTitle(rank: number): string {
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
  { id: "gate", name: "산문", x: 0, z: 18.8, y: 0 },
  { id: "mid", name: "중간 테라스", x: 0, z: -6.5, y: 6.14 },
  { id: "arena", name: "연무장", x: MAGYO_ARENA.x, z: MAGYO_ARENA.z, y: MAGYO_ARENA.y },
];
export const MAGYO_GATE_POINT = { x: 0, z: 18.8, y: 0, radius: 6 };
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
}
export const emptyMagyoState = (): MagyoState => ({
  playerRank: MAGYO_START_RANK,
  opponentRanks: Object.fromEntries(MAGYO_LADDER.map((r) => [r.npcId, r.rank])),
  wins: 0, losses: 0, cooldownUntil: {},
  pendingChallenge: null, nextIncomingAt: null,
  errand: null, errandDoneDay: -1,
});
export const magyoOpponentRank = (state: MagyoState, npcId: string) =>
  state.opponentRanks[npcId] ?? magyoRungById(npcId)?.rank ?? MAGYO_START_RANK;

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
  const next: MagyoState = {
    ...state,
    opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: kind === "defense" ? null : state.pendingChallenge,
    wins: state.wins + (won ? 1 : 0),
    losses: state.losses + (won ? 0 : 1),
  };
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null as string | null };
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
  return { ...state, opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: { npcId, issuedAtGameMin: gameMin,
      expiresAtGameMin: gameMin + MAGYO_PENDING_EXPIRE_MIN },
    nextIncomingAt: null };
}
/**
 * 도전 거부/기한 초과: 싸우지 않고 서열을 내준다 (약육강식의 대가).
 * 공헌도 깎이고, 도전자는 원한을 품은 채 자리를 차지한다.
 */
export function forfeitMagyoChallenge(state: MagyoState, gameMin: number):
    MagyoDuelResult | null {
  const pending = state.pendingChallenge;
  if (!pending) return null;
  const idx = Math.max(0, magyoRungIndex(pending.npcId));
  const oppRank = magyoOpponentRank(state, pending.npcId);
  const next: MagyoState = {
    ...state, opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil,
      [pending.npcId]: gameMin + MAGYO_CHALLENGE_COOLDOWN_MIN },
    pendingChallenge: null,
    nextIncomingAt: gameMin + MAGYO_INCOMING_INTERVAL_MIN,
    losses: state.losses + 1,
    playerRank: oppRank,
  };
  next.opponentRanks[pending.npcId] = state.playerRank;
  return { state: next, kind: "defense", won: false,
    rankBefore: state.playerRank, rankAfter: oppRank,
    contribution: -10, gold: 0, standing: 2, credit: -3,
    grudge: 8 + idx, itemId: null };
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
  const pc = r.pendingChallenge as Record<string, unknown> | null;
  if (pc && typeof pc === "object" && typeof pc.npcId === "string" &&
      magyoRungById(pc.npcId) &&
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
