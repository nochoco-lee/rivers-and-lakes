// magyo.js — 마교 콘텐츠: 서열전 + 하극상 + 교내 의뢰
// 규칙(사다리·도전 자격·결과·의뢰·세이브 정리)은 코어 src/core/magyo.ts 미러다.
// 설계: docs/magyo.md. 본산 연무장에서 바로 위 서열에게 공식 도전해 서열을
// 맞바꾸고, 꺾인 상대의 원한이 하극상 도전으로 돌아오며, 교내 의뢰가
// 도전 사이 공헌을 쌓는 일상이다. 도전자는 유틸리티 AI(behavior.js)가
// 성격·원한·전력으로 정한다 — 하드코딩 분기가 아니다.
import { S, effMaxHp } from "./state.js?v=202612272133";
import { clampStanding } from "./rules.js?v=202612272133";
import { toast } from "./ui.js?v=202612272133";
import { makeNpc } from "./characters.js?v=202612272133";
import { assignSchedules } from "./schedule.js?v=202612272133";
import { decideForNpc } from "./behavior.js?v=202612272133";
import { addLedger } from "./systems.js?v=202612272133";
import { affiliation, gainContribution, rankName } from "./sects.js?v=202612272133";
import { grantItem, itemDefById } from "./economy.js?v=202612272133";
import { playSfx } from "./audio.js?v=202612272133";
import { setArmed } from "./armed.js?v=202612272133";
import { frontRankDelta, shiftFrontline } from "./frontline.js?v=202612272133";

// ---------- 코어 미러 (src/core/magyo.ts와 같은 규칙) ----------
export const MAGYO_HUB_ID = "magyo_hq";
export const MAGYO_SUPERVISOR_ID = "magyo_hq_npc2";
export const MAGYO_ARENA = { x: 0, z: -19.6, y: 9.14, radius: 7 };
export const MAGYO_START_RANK = 24;
export const MAGYO_CHALLENGE_COOLDOWN_MIN = 12 * 60;
export const MAGYO_INCOMING_INTERVAL_MIN = 2 * 1440;
export const MAGYO_PENDING_EXPIRE_MIN = 1440;

export const MAGYO_LADDER = [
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
export const magyoRungById = (npcId) =>
  MAGYO_LADDER.find((r) => r.npcId === npcId) || null;
export const magyoRungIndex = (npcId) =>
  MAGYO_LADDER.findIndex((r) => r.npcId === npcId);
export function magyoRankTitle(rank) {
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

export const MAGYO_ERRANDS = {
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
});
export const magyoOpponentRank = (state, npcId) =>
  state.opponentRanks[npcId] ?? magyoRungById(npcId)?.rank ?? MAGYO_START_RANK;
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
  const next = {
    ...state,
    opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: kind === "defense" ? null : state.pendingChallenge,
    wins: state.wins + (won ? 1 : 0),
    losses: state.losses + (won ? 0 : 1),
  };
  const base = { state: next, kind, won, rankBefore: state.playerRank,
    rankAfter: state.playerRank, contribution: 0, gold: 0,
    standing: 0, credit: 0, grudge: 0, itemId: null };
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
  return { ...state, opponentRanks: { ...state.opponentRanks },
    cooldownUntil: { ...state.cooldownUntil },
    pendingChallenge: { npcId, issuedAtGameMin: gameMin,
      expiresAtGameMin: gameMin + MAGYO_PENDING_EXPIRE_MIN },
    nextIncomingAt: null };
}
export function forfeitMagyoChallenge(state, gameMin) {
  const pending = state.pendingChallenge;
  if (!pending) return null;
  const idx = Math.max(0, magyoRungIndex(pending.npcId));
  const oppRank = magyoOpponentRank(state, pending.npcId);
  const next = {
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
  const pc = raw.pendingChallenge;
  if (pc && typeof pc === "object" && typeof pc.npcId === "string" &&
      magyoRungById(pc.npcId) &&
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
        rung.color, rung.line, "martial", rung.spot[2]);
    }
    npc.name = rung.name;
    npc.line = rung.line;
    npc.job = "martial";
    npc.faction = "magyo";
    npc.magyoRung = true;
    npc.maxHp = rung.maxHp;
    npc.hp = rung.maxHp; // 본산에서는 상처를 추스르고 서열전에 선다
    npc.dmg = rung.dmg;
    npc.combatSpeed = rung.speed;
    npc.dead = false; npc.downed = false; npc.active = true;
    npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
    npc.home.set(rung.spot[0], rung.spot[2], rung.spot[1]);
    npc.pos.set(rung.spot[0], rung.spot[2], rung.spot[1]);
    npc.mesh.group.visible = true;
    npc.mesh.group.rotation.z = 0;
    npc.mesh.group.position.copy(npc.pos);
    placed.push(npc);
  }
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

/** 상세 패널 한 줄: 서열·전적·다음 상대/도전장/의뢰. 소속이 아니면 "". */
export function magyoLine() {
  if (!isMagyoMember()) return "";
  const st = magyoState();
  const parts = [`서열 ${st.playerRank}위 (${magyoRankTitle(st.playerRank)})`,
    `${st.wins}승 ${st.losses}패`];
  if (st.pendingChallenge) {
    const rung = magyoRungById(st.pendingChallenge.npcId);
    parts.push(`⚔ 하극상 도전장: ${rung?.name ?? ""} (감독에게 응답)`);
  } else {
    const next = magyoNextOpponent(st);
    parts.push(next
      ? `다음 상대 ${magyoOpponentRank(st, next.npcId)}위 ${next.name}`
      : "교주 다음 서열");
  }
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
  if (npc) {
    npc.hp = npc.maxHp;
    npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
    const rung = magyoRungById(npc.id);
    if (rung) { // 대결 뒤에는 자기 서열 자리(테라스)로 돌아간다
      npc.pos.set(rung.spot[0], rung.spot[2], rung.spot[1]);
      npc.mesh.group.position.copy(npc.pos);
      npc.path = null; npc.target = null;
    }
    npc.disposition = Math.max(-100, Math.min(100,
      npc.disposition + (res.won ? -15 : 5)));
    npc.memories.push(`evt_magyo_rank_${++S.eventSeq}`);
    // 원한: 진 쪽이 이긴 쪽을 잊지 않는다 (하극상/재도전의 동력)
    if (res.won)
      addLedger(npc.id, "player", "grudge", res.grudge,
        res.kind === "defense" ? "하극상에 실패한 굴욕" : "서열을 빼앗긴 굴욕");
    else
      addLedger("player", npc.id, "grudge", res.grudge,
        reason === "forfeit" ? "도전을 피한 수치" : "서열전에서 진 굴욕");
  }
  // 서열 변동은 접경 전선 사기로 이어진다 (frontline.js)
  shiftFrontline(frontRankDelta(res.rankBefore, res.rankAfter), 0,
    res.rankAfter < res.rankBefore ? "교내 강자가 올라 접경 사기가 올랐다."
      : "교내 서열이 흔들려 접경이 술렁인다.");
  const rankText = res.rankAfter !== res.rankBefore
    ? `서열 ${res.rankBefore}위 → ${res.rankAfter}위 (${magyoRankTitle(res.rankAfter)})`
    : `서열 ${res.rankAfter}위 유지`;
  playSfx(res.won ? "questComplete" : "hurt");
  const head = reason === "forfeit"
    ? `⚔ 하극상 도전을 피했다. ${npc?.name ?? ""}이(가) 자리를 차지한다`
    : reason === "ringout"
      ? `⚔ 연무장 밖으로 밀려났다! 서열전 패배`
      : reason === "concede"
        ? `⚔ ${npc?.name ?? ""}이(가) 검을 거둔다. “졌다… 서열은 네 것이다.”`
        : res.won
          ? `⚔ 서열전 승리! ${npc?.name ?? ""}: “강한 자가 오른다… 인정하지.”`
          : `⚔ 서열전 패배… ${npc?.name ?? ""}: “아직 내 아래다.”`;
  toast(`${head} ${rankText}${parts.length ? ` · ${parts.join(" · ")}` : ""}`, 5600);
  return res;
}

/** 공식 서열전 시작: 감독 주관으로 연무장에 마주 선다. */
export function startRankDuel(npc, kind = "challenge") {
  const st = magyoState(), p = S.player;
  if (!npc || S.duel) { toast("이미 대결 중이다"); return false; }
  if (kind === "challenge") {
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
  p.pos.set(MAGYO_ARENA.x - 1.8, MAGYO_ARENA.y, MAGYO_ARENA.z);
  p.yaw = Math.PI / 2; p.vy = 0;
  npc.pos.set(MAGYO_ARENA.x + 1.8, MAGYO_ARENA.y, MAGYO_ARENA.z);
  npc.hp = npc.maxHp;
  npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
  npc.mesh.group.position.copy(npc.pos);
  npc.mesh.group.rotation.z = 0;
  setArmed(true, true); // 서열전 진입은 곧 무장이다
  S.duel = { opponent: npc, kind: "magyo_rank", rankKind: kind, npcId: npc.id };
  const oppRank = magyoOpponentRank(st, npc.id);
  toast(kind === "defense"
    ? `⚔ 하극상 방어전! 서열 ${oppRank}위 ${npc.name}이(가) 내 서열 ${st.playerRank}위를 노린다. 연무장 밖으로 나가면 패배다`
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
  const res = resolveMagyoDuel(magyoState(), duel.npcId, won,
    duel.rankKind, S.gameMin);
  applyDuelResult(res, npc, reason);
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
  toast(`📜 교내 의뢰 수주: ${def.title} — ${def.desc}${detail} (보상 공헌 +${def.contribution}·${def.gold}냥)`, 5600);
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
  st.errand = null;
  st.errandDoneDay = gameDay();
  S.player.gold += def.gold;
  const contribText = applyContribution(def.contribution);
  playSfx("questComplete");
  toast(`📜 교내 의뢰 완료: ${def.title} (금화 +${def.gold}냥 · ${contribText})`, 4600);
  return true;
}
export function abandonMagyoErrand() {
  const st = magyoState();
  if (!st.errand) return false;
  const def = MAGYO_ERRANDS[st.errand.kind];
  st.errand = null;
  st.errandDoneDay = gameDay(); // 포기하면 오늘 의뢰는 다시 못 받는다
  const contribText = applyContribution(-5);
  toast(`📜 교내 의뢰 포기: ${def.title}. 감독이 혀를 찬다${contribText ? ` (${contribText})` : ""}`, 4400);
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
  if (kind === "meal") {
    p.satietyUntil = S.gameMin + 6 * 60;
    p.hp = Math.min(effMaxHp(), p.hp + 40);
    toast(`🍚 교내 배급 식사${cost ? ` (${cost}냥)` : " (서열 혜택 무료)"}. 체력 +40, 포만감 6시간`, 3800);
  } else {
    p.hp = Math.min(effMaxHp(), p.hp + 60);
    p.injuryT = 0;
    toast(`🌿 교내 치료${cost ? ` (${cost}냥)` : " (서열 혜택 무료)"}. 체력 +60, 내상 해소`, 3800);
  }
  return true;
}

function ladderText() {
  const st = magyoState();
  const rows = MAGYO_LADDER
    .map((r) => ({ name: r.name, rank: magyoOpponentRank(st, r.npcId) }))
    .sort((a, b) => a.rank - b.rank)
    .map((r) => `${r.rank}위 ${r.name}`).join(" · ");
  return `서열전 감독: “내 서열은 ${st.playerRank}위(${magyoRankTitle(st.playerRank)}), ` +
    `${st.wins}승 ${st.losses}패. 사다리는 이렇다 — ${rows}. ` +
    `바로 위 서열에게만 도전할 수 있고, 이기면 자리를 맞바꾼다. ` +
    `꺾인 자는 원한을 품고 하극상으로 돌아오니 방심 마라.”`;
}

/** 마교 메뉴 옵션 (actions.js가 상호작용 메뉴에 붙인다). */
export function magyoMenuOptions(npc, showMenu) {
  if (!atMagyoHub() || !npc) return [];
  const st = magyoState(), opts = [];
  const rung = magyoRungById(npc.id);
  if (npc.id === MAGYO_SUPERVISOR_ID) {
    opts.push({ label: `⚔ 서열 현황 (내 서열 ${st.playerRank}위 · ${st.wins}승 ${st.losses}패)`,
      fn: () => toast(ladderText(), 7000) });
    if (isMagyoMember()) {
      if (st.pendingChallenge) {
        const challenger = magyoRungById(st.pendingChallenge.npcId);
        opts.push({
          label: `⚔ 하극상 도전에 응한다 (${challenger?.name ?? ""} · 서열 ${magyoOpponentRank(st, st.pendingChallenge.npcId)}위)`,
          fn: () => {
            const target = magyoNpc(st.pendingChallenge.npcId);
            if (target) startRankDuel(target, "defense");
          } });
        opts.push({ label: "⚔ 하극상 도전을 피한다 (서열을 내준다)",
          fn: () => showMenu("도전을 피하면 싸우지 않고 서열을 내준다. 정말 피하겠는가?",
            [{ label: "피한다 (서열 강등)", fn: () => refuseRankChallenge() }]) });
      }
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
  if (!rung) return opts;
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
      toast(`⚔ 하극상 도전장! 서열 ${magyoOpponentRank(st, rung.npcId)}위 ${rung.name}이(가) ` +
        `내 서열 ${st.playerRank}위를 노린다. 감독이나 도전자에게 응답하라 ` +
        `(하루 안에 응하지 않으면 서열을 내준다)`, 6400);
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
    if (Math.hypot(dx, dz) > MAGYO_ARENA.radius || p.pos.y < MAGYO_ARENA.y - 2) {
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
            Math.abs(p.pos.y - point.y) < 3) {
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
        p.pos.z - MAGYO_GATE_POINT.z) < MAGYO_GATE_POINT.radius && p.pos.y < 2.5;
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
