import type { WorldState, CrimeType, Reputation, Trace, LedgerEntry, InvestigationStage, Quest, QuestKind, NpcState } from "./types.ts";
import { daysToGameMinutes, hoursToGameMinutes, GAME_MIN_PER_DAY } from "./time.ts";
import { nextRandom } from "./state.ts";
import { CRIME_DEFS, addCrimeToBounty, bountyTier, crimeCreditLoss,
  crimeStandingLoss } from "./crime.ts";
import { WORLD_LOCATIONS } from "./worldmap.ts";
import { recoveryConsequence } from "./down-recovery.ts";

// --- 주목도 (구 수배, Phase 1.5 재해석) ---
// 관졸 즉시 출동은 폐기. heat는 관아·무림맹이 사건을 얼마나 주목하는가의 내부 수치이며,
// 임계값을 넘어도 즉시 출동하지 않는다 (지연·예고 후 반응은 Phase 2).
const HEAT_THRESHOLDS = [10, 40, 100];
// 범죄 수치의 단일 출처는 core/crime.ts CRIME_DEFS다. 아래 표는 기존
// 이름으로 내보내는 파생 표다 (게임 rules.js 미러와 대조한다).
const derive = <K extends keyof typeof CRIME_DEFS.TABLE_BROKEN>(key: K) =>
  Object.fromEntries(Object.entries(CRIME_DEFS).map(([c, d]) => [c, d[key]])) as
    Record<CrimeType, typeof CRIME_DEFS.TABLE_BROKEN[K]>;
export const CRIME_HEAT: Record<CrimeType, number> = derive("heat");
const CRIME_HONOR_LOSS: Record<CrimeType, number> = derive("honorLoss");
/** 목격/지목 시 단일 평판 축 하락폭 (Phase 2, 진영 보정 전 기준값). */
export const CRIME_STANDING_LOSS: Record<CrimeType, number> = derive("standingLoss");
export const CRIME_SEVERITY: Record<CrimeType, number> = derive("severity");
export const clampStanding = (v: number) => Math.max(-100, Math.min(100, v));

export function wantedLevelForHeat(heat: number): number {
  let level = 0;
  for (const t of HEAT_THRESHOLDS) if (heat >= t) level++;
  return level;
}

const WITNESS_RANGE = 12;        // m
const DISGUISE_RANGE_FACTOR = 0.4; // 위장 시 인식 거리 축소

/**
 * 범죄 발생 (Phase 2): 목격자가 있으면 즉시 평판 반영, 없어도 흔적은 남는다.
 * "목격 없음 = 무효"가 아니라 "아직 모름" — 조사 후 지목될 수 있다.
 * martial=true면 무공 흔적이 선명해(clarity 상승) 지목 확률이 오른다.
 * 반환: 목격자 id 목록.
 */
export function commitCrime(
  state: WorldState, crime: CrimeType,
  opts: { martial?: boolean; victimId?: string } = {},
): string[] {
  const p = state.player;
  // 악당(도적·산적·먼저 공격한 자) 대상 폭행은 토벌/정당방위라 범죄가 아니다.
  // 낭인이 도적을 제압했는데 악명이 오르는 부당함을 막는다 (2026-12-26 피드백).
  if ((crime === "ASSAULT" || crime === "KILLING" || crime === "THEFT") &&
      opts.victimId) {
    const victim = state.npcs.find((n) => n.id === opts.victimId);
    if (victim && isVillainNpc(victim)) return [];
  }
  const seq = state.nextEventSeq++;
  const eventId = `evt_${crime.toLowerCase()}_${String(seq).padStart(3, "0")}`;
  // 흔적은 항상 남는다. 조사 결론은 게임 시간 3일~2주(사건 규모별),
  // 흔적 소멸은 물증 며칠 / 정황·무공 흔적 1~2주 (docs/game-time.md, 프로토타입 동일).
  const clarity = opts.martial ? 0.8 : crime === "KILLING" ? 0.6 : 0.35;
  const trace: Trace = {
    id: `trace_${String(seq).padStart(3, "0")}`,
    crime,
    position: { ...p.position },
    createdTick: state.tick,
    createdGameMin: state.gameMinutes,
    resolveGameMin: state.gameMinutes + daysToGameMinutes(investigationDays(crime, nextRandom(state))),
    expiresGameMin: state.gameMinutes + daysToGameMinutes(evidenceDays(crime, clarity)),
    clarity,
    disguised: p.wanted.disguised,
    resolved: false,
    identified: false,
  };
  state.traces.push(trace);
  if (opts.victimId) {
    addLedger(state, opts.victimId, p.id, "grudge",
      CRIME_DEFS[crime].grudge, CRIME_NAME_KO[crime]);
  }
  const range = WITNESS_RANGE * (p.wanted.disguised ? DISGUISE_RANGE_FACTOR : 1);
  const witnesses = state.npcs.filter((npc) => {
    if (npc.dead || npc.downed) return false;
    const dx = npc.position.x - p.position.x;
    const dz = npc.position.z - p.position.z;
    return Math.hypot(dx, dz) <= range;
  });
  if (witnesses.length === 0) return [];
  trace.resolved = true; // 이미 목격됐으므로 조사 대상 아님
  trace.identified = true;
  for (const npc of witnesses) {
    npc.memories.push({ eventId, type: crime, witnessedAtTick: state.tick, spreadTo: [] });
    npc.disposition = Math.max(-100, npc.disposition - CRIME_HONOR_LOSS[crime]);
  }
  p.wanted.heat += CRIME_HEAT[crime];
  p.wanted.level = wantedLevelForHeat(p.wanted.heat);
  p.wanted.seenTicksAgo = 0;
  // 진영별 대가: 정파는 규율로 평판이 더 깎이고, 사파는 신용이, 마교는 덜 깎인다
  p.reputation.standing = clampStanding(
    p.reputation.standing - crimeStandingLoss(crime, p.faction));
  p.reputation.credit = Math.max(0, p.reputation.credit - crimeCreditLoss(crime, p.faction));
  // 목격된 범죄는 현상금 장부에 쌓인다. 문턱을 넘으면 게시되고 추격자가 온다.
  // 마교 본산 안 범죄는 무시된다 (강자지존, 게시문이 붙지 않는다).
  const hubFaction = state.inWilderness ? null
    : WORLD_LOCATIONS.find((l) => l.id === state.currentLocationId)?.faction;
  addCrimeToBounty(state.bounty, crime,
    { faction: p.faction, hubFaction, gameMin: state.gameMinutes });
  return witnesses.map((n) => n.id);
}

export const CRIME_NAME_KO: Record<CrimeType, string> = derive("name");

/** 조사 기간(게임 일수): 사건 규모별 3일~2주. rand는 0~1 결정적 난수. */
export const INVESTIGATION_DAYS: Record<CrimeType, [number, number]> =
  derive("investigationDays");
export function investigationDays(crime: CrimeType, rand: number): number {
  const [lo, hi] = INVESTIGATION_DAYS[crime];
  return lo + rand * (hi - lo);
}
/** 흔적 수명(게임 일수): 물증은 며칠, 무공 흔적이 선명할수록 정황이 오래(1~2주) 남는다. */
const EVIDENCE_BASE_DAYS: Record<CrimeType, number> = derive("evidenceBaseDays");
export function evidenceDays(crime: CrimeType, clarity: number): number {
  return EVIDENCE_BASE_DAYS[crime] + clarity * 4;
}
/** 조사 진행 단계: 수소문 중 → 용의자 좁혀짐 → 결론. 점소이 정보 거래에서 확인. */
export function investigationStage(state: WorldState, trace: Trace): InvestigationStage {
  if (trace.resolved || state.gameMinutes >= trace.resolveGameMin) return "결론";
  const total = trace.resolveGameMin - trace.createdGameMin;
  const elapsed = state.gameMinutes - trace.createdGameMin;
  return total > 0 && elapsed / total >= 0.4 ? "용의자 좁혀짐" : "수소문 중";
}

/** 지목 확률 (Phase 2): 범죄 중대성 + 무공 흔적 선명도. 정파는 결정적 증거(clarity>=0.85) 없으면 대폭 감소. */
const IDENTIFY_BASE: Record<CrimeType, number> = derive("identifyBase");
export function identifyProbability(state: WorldState, trace: Trace): number {
  let prob = IDENTIFY_BASE[trace.crime] + Math.max(0, trace.clarity - 0.35) * 0.5;
  if (trace.disguised) prob *= 0.5;
  if (state.player.faction === "jeongpa") {
    prob *= trace.clarity >= 0.85 ? 0.8 : 0.25; // 사문·무림맹의 방패
  }
  return Math.min(0.95, Math.max(0.02, prob));
}

/**
 * 조사 진행: 결론 틱이 지난 흔적을 판정한다. 지목되면 평판 하락 + 소문 + 소명 기회.
 * 반환: 이번에 지목된 흔적 목록.
 */
export function investigateTraces(state: WorldState): Trace[] {
  const identified: Trace[] = [];
  for (const trace of state.traces) {
    if (trace.resolved) continue;
    if (state.gameMinutes > trace.expiresGameMin && state.gameMinutes < trace.resolveGameMin) {
      trace.resolved = true; continue; // 흔적이 먼저 사라졌다 — 완전범죄
    }
    if (state.gameMinutes < trace.resolveGameMin) continue;
    trace.resolved = true;
    if (nextRandom(state) < identifyProbability(state, trace)) {
      trace.identified = true;
      const loss = Math.round(crimeStandingLoss(trace.crime, state.player.faction) * 0.8);
      state.player.reputation.standing = clampStanding(state.player.reputation.standing - loss);
      state.player.accusationCount++;
      state.accusation = { crime: trace.crime, standingLoss: loss, tick: state.tick };
      // 지목된 순간에야 현상금도 붙는다 (아무도 몰랐던 범죄의 대가)
      addCrimeToBounty(state.bounty, trace.crime,
        { faction: state.player.faction, gameMin: state.gameMinutes });
      // 소문 발생: 개방 거지·객잔 주인이 먼저 안다
      const eventId = `evt_identified_${trace.id}`;
      for (const npc of state.npcs) {
        if ((npc.id.startsWith("beggar") || npc.id.startsWith("innkeeper")) && !npc.dead) {
          if (!npc.memories.some((m) => m.eventId === eventId))
            npc.memories.push({ eventId, type: trace.crime, witnessedAtTick: state.tick, spreadTo: [] });
        }
      }
      identified.push(trace);
    }
  }
  state.traces = state.traces.filter((t) => !t.resolved || state.gameMinutes <= t.expiresGameMin);
  return identified;
}

/** 소명 회복량: 첫 지목은 대부분 회복, 반복 지목일수록 줄어든다. */
export function vindicationRecovery(accusationCount: number, standingLoss: number): number {
  const rate = Math.max(0.2, 0.8 - 0.2 * Math.max(0, accusationCount - 1));
  return Math.round(standingLoss * rate);
}
export function vindicate(state: WorldState): number {
  if (!state.accusation) return 0;
  const rec = vindicationRecovery(state.player.accusationCount, state.accusation.standingLoss);
  state.player.reputation.standing = clampStanding(state.player.reputation.standing + rec);
  state.accusation = null;
  return rec;
}

/** 은원 장부 기록. 같은 상대·같은 종류는 합산한다. */
export function addLedger(
  state: WorldState, subjectId: string, targetId: string,
  kind: LedgerEntry["kind"], amount: number, reason: string,
): LedgerEntry {
  const existing = state.ledger.find(
    (e) => e.subjectId === subjectId && e.targetId === targetId && e.kind === kind && !e.settled);
  if (existing) {
    existing.amount += amount; existing.reason = reason;
    scheduleRevenge(state, existing);
    return existing;
  }
  const entry: LedgerEntry = {
    id: `ledger_${String(state.nextEventSeq++).padStart(3, "0")}`,
    subjectId, targetId, kind, amount, reason,
    createdTick: state.tick, createdGameMin: state.gameMinutes, settled: false,
    revengeDueGameMin: null, revengeWarned: false,
  };
  state.ledger.push(entry);
  scheduleRevenge(state, entry);
  return entry;
}
/** 복수 도래 예정: 원한 임계(25) 도달 시 게임 시간 며칠 뒤로 잡힌다. 예고 소문은 하루 전. */
export const REVENGE_DELAY_DAYS: [number, number] = [2, 5];
export const REVENGE_WARN_DAYS = 1;
function scheduleRevenge(state: WorldState, entry: LedgerEntry): void {
  if (entry.kind !== "grudge" || entry.settled || entry.revengeDueGameMin !== null) return;
  if (entry.amount < REVENGE_THRESHOLD) return;
  const [lo, hi] = REVENGE_DELAY_DAYS;
  entry.revengeDueGameMin = state.gameMinutes + daysToGameMinutes(lo + nextRandom(state) * (hi - lo));
}
/** 예고 소문 대상: 도래 하루 안에 들어왔고 아직 알리지 않은 복수. 호출 시 알림 처리. */
export function revengeWarnings(state: WorldState): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  for (const e of state.ledger) {
    if (e.kind !== "grudge" || e.settled || e.revengeDueGameMin === null || e.revengeWarned) continue;
    if (state.gameMinutes >= e.revengeDueGameMin - daysToGameMinutes(REVENGE_WARN_DAYS)) {
      e.revengeWarned = true;
      out.push(e);
    }
  }
  return out;
}
/** 도래한 복수: 예정 게임 분이 지난 원한. */
export function dueRevenges(state: WorldState): LedgerEntry[] {
  return state.ledger.filter((e) =>
    e.kind === "grudge" && !e.settled && e.revengeDueGameMin !== null &&
    state.gameMinutes >= e.revengeDueGameMin);
}
/** 복수 트리거: 원한 25 이상이면 연줄이 복수하러 올 수 있다. */
export const REVENGE_THRESHOLD = 25;
export function pendingRevenges(state: WorldState): LedgerEntry[] {
  return state.ledger.filter((e) => e.kind === "grudge" && !e.settled && e.amount >= REVENGE_THRESHOLD);
}

/** 비무 결과: 죽음 없이 평판만 변동. */
export function resolveDuel(state: WorldState, won: boolean, opponentId: string): void {
  const rep = state.player.reputation;
  rep.standing = clampStanding(rep.standing + (won ? 8 : -4));
  if (won) addLedger(state, opponentId, state.player.id, "grudge", 5, "비무 패배의 굴욕");
  else addLedger(state, state.player.id, opponentId, "grudge", 5, "비무 패배의 굴욕");
}

/** 플레이어 행동불능 → 기어 일어나기. 부활 아님: 내상·금화 손실·평판 하락. */
export function downPlayer(state: WorldState, cause = "combat"): void {
  state.player.hp = 0;
  state.player.downed = true;
  state.player.downCause = recoveryConsequence(cause).cause;
}
export function recoverPlayer(state: WorldState): { goldLost: number } {
  const p = state.player;
  const goldLost = Math.floor(p.gold * 0.3);
  p.gold -= goldLost;
  p.hp = 35;
  p.downed = false;
  p.internalInjuryTicks = 30 * 30; // 내상 30초
  const consequence = recoveryConsequence(p.downCause ?? undefined);
  p.reputation.standing = clampStanding(p.reputation.standing + consequence.standingDelta);
  p.downCause = null;
  return { goldLost };
}

/** NPC 타격: HP 0이면 행동불능 (죽지 않음). */
export function damageNpc(state: WorldState, npcId: string, amount: number): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc || npc.dead || npc.downed) return false;
  npc.hp = Math.max(0, npc.hp - amount);
  if (npc.hp <= 0) npc.downed = true;
  return npc.downed;
}
/**
 * 악당 판정: 도적·산적(role=bandit), 복수자(role=revenge), 먼저 공격한 자(aggressor),
 * 주이야기 살수(job=story_foe — 설연화 등을 노리고 먼저 덤비는 적).
 * 이들을 전투 중 행동불능으로 만들거나 토벌하는 것은 악행이 아니라 평판 상승/무변화다.
 * 일반 백성·무고한 무림인은 해당 없음 — 기존 최대 대가 유지.
 */
export function isVillainNpc(
  npc: Pick<NpcState, "role" | "aggressor" | "job">,
): boolean {
  return npc.role === "bandit" || npc.role === "revenge" ||
    npc.aggressor === true || npc.job === "story_foe";
}
export const VILLAIN_DOWN_STANDING_BONUS = 4;   // 악당 제압(행동불능) 시 평판 상승
export const VILLAIN_EXECUTE_STANDING_LOSS = 3; // 악당 확인 사살은 대폭 완화 (-5 이하)

/**
 * NPC 공격 판정: 악당이면 범죄 없이 제압 시 평판 상승, 아니면 폭행 범죄로 기록.
 * 반환: 행동불능이 됐는가.
 */
export function attackNpc(state: WorldState, npcId: string, amount: number): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc || npc.dead || npc.downed) return false;
  const downed = damageNpc(state, npcId, amount);
  if (isVillainNpc(npc)) {
    if (downed) {
      state.player.reputation.standing =
        clampStanding(state.player.reputation.standing + VILLAIN_DOWN_STANDING_BONUS);
    }
  } else {
    commitCrime(state, "ASSAULT", { martial: true, victimId: npcId });
  }
  return downed;
}

/**
 * 확인 사살: 행동불능 상대만 가능, 영구 사망.
 * 무고한 상대는 최대 악명 대가 + 은원 + 결정적 흔적.
 * 악당(도적·복수자·먼저 공격한 자)은 대폭 완화: 평판 소폭 하락, 은원 원한은 유지.
 */
export function executeNpc(state: WorldState, npcId: string): boolean {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc || npc.dead || !npc.downed) return false;
  npc.dead = true;
  npc.downed = false;
  const p = state.player;
  if (isVillainNpc(npc)) {
    p.reputation.standing = clampStanding(p.reputation.standing - VILLAIN_EXECUTE_STANDING_LOSS);
    p.wanted.heat += 5;
    p.wanted.level = wantedLevelForHeat(p.wanted.heat);
    addLedger(state, npcId, p.id, "grudge", 30, "토벌 중 살해"); // 연줄의 원한은 남는다
    return true;
  }
  p.reputation.standing = clampStanding(p.reputation.standing - CRIME_STANDING_LOSS.KILLING);
  p.reputation.credit = Math.max(0, p.reputation.credit - 5);
  p.wanted.heat += CRIME_HEAT.KILLING;
  p.wanted.level = wantedLevelForHeat(p.wanted.heat);
  addLedger(state, npcId, p.id, "grudge", 60, "살해");
  addCrimeToBounty(state.bounty, "KILLING",
    { faction: p.faction, gameMin: state.gameMinutes });
  // 무공 흔적이 결정적으로 선명한 흔적도 남는다
  const seq = state.nextEventSeq++;
  state.traces.push({
    id: `trace_${String(seq).padStart(3, "0")}`, crime: "KILLING",
    position: { ...npc.position }, createdTick: state.tick,
    createdGameMin: state.gameMinutes,
    resolveGameMin: state.gameMinutes + daysToGameMinutes(investigationDays("KILLING", nextRandom(state))),
    expiresGameMin: state.gameMinutes + daysToGameMinutes(evidenceDays("KILLING", 0.95)),
    clarity: 0.95, disguised: p.wanted.disguised, resolved: false, identified: false,
  });
  return true;
}

/** 객잔 정보 거래: 점소이에게 돈 내고 정보 구매. 반환: 정보 종류 또는 null(금화 부족). */
export const INFO_COST = 10;
export function buyInfo(state: WorldState): string | null {
  const p = state.player;
  if (p.gold < INFO_COST) return null;
  p.gold -= INFO_COST;
  const pending = state.traces.filter((t) => !t.resolved);
  if (state.accusation) return "accusation";
  if (bountyTier(state.bounty.amount) > 0) return "bounty";
  if (pending.length) {
    // 가장 진행된 조사의 단계를 알려준다 (수소문 중 → 용의자 좁혀짐)
    const stage = pending.some((t) => investigationStage(state, t) === "용의자 좁혀짐")
      ? "investigation_narrowing" : "investigation_rumor";
    return stage;
  }
  if (pendingRevenges(state).length) return "revenge";
  if (state.npcs.some((n) => n.memories.length)) return "rumor";
  return "hero";
}

/**
 * 소문 전파 한 단계 (Phase 1.5): 기억을 가진 NPC가 가까이 있는 NPC에게 전한다.
 * - 일반 전파 거리 3.5m, 개방 정보원(beggar)이 끼면 9m까지 + 확률 보정.
 *   개방은 소문망의 실체다 (docs/organizations.md).
 * 반환: 새로 알게 된 (NPC,사건) 쌍 수.
 */
export const RUMOR_RANGE = 4.9; // 거점 1.4배 확대 비례
export const RUMOR_RANGE_BEGGAR = 12.6;
export function spreadRumor(state: WorldState, chance = 0.5): number {
  let spread = 0;
  for (const from of state.npcs) {
    for (const mem of from.memories) {
      for (const to of state.npcs) {
        if (to.id === from.id) continue;
        if (to.memories.some((m) => m.eventId === mem.eventId)) continue;
        const beggarInvolved = from.id.startsWith("beggar") || to.id.startsWith("beggar");
        const range = beggarInvolved ? RUMOR_RANGE_BEGGAR : RUMOR_RANGE;
        const dist = Math.hypot(to.position.x - from.position.x, to.position.z - from.position.z);
        if (dist > range) continue;
        const p = beggarInvolved ? Math.min(1, chance * 2) : chance;
        if (nextRandom(state) < p) {
          to.memories.push({ ...mem, spreadTo: [] });
          mem.spreadTo.push(to.id);
          to.disposition = Math.max(-100, to.disposition - 3);
          spread++;
        }
      }
    }
  }
  return spread;
}

/** 호칭 (Phase 2): 단일 평판 축 구간. */
export function titleForReputation(rep: Reputation): string {
  const v = rep.standing;
  if (v <= -60) return "대마두";
  if (v <= -35) return "마두";
  if (v <= -15) return "악한";
  if (v >= 90) return "명숙";
  if (v >= 65) return "대협";
  if (v >= 45) return "협객";
  if (v >= 25) return "소협";
  return "무명소졸";
}

/** 배상: 금화를 내고 평판·신용 일부 회복, 객잔 주인에게 은혜 기록. 반환: 성공 여부. */
export function compensate(state: WorldState, gold: number): boolean {
  const p = state.player;
  if (gold <= 0) return false;
  p.reputation.standing = clampStanding(p.reputation.standing + 8);
  p.reputation.credit = Math.min(100, p.reputation.credit + 2);
  addLedger(state, "innkeeper_01", p.id, "gratitude", 10, "배상받음");
  p.wanted.heat = Math.max(0, p.wanted.heat - 10);
  p.wanted.level = wantedLevelForHeat(p.wanted.heat);
  return true;
}

/** 정파 개입/방관: 개입하면 평판 상승 + 행상인 은혜, 정파 방관하면 하락. */
export function resolveIntervention(state: WorldState, intervened: boolean): void {
  const rep = state.player.reputation;
  if (intervened) {
    rep.standing = clampStanding(rep.standing + 15);
    addLedger(state, "merchant_01", state.player.id, "gratitude", 30, "도적에게서 구해줌");
  } else if (state.player.faction === "jeongpa") {
    rep.standing = clampStanding(rep.standing - 10);
  }
}

/** 관아 주목도는 게임 시간으로 식는다 (하루에 20씩). 악명 소문은 훨씬 느리게 옅어진다. */
export const HEAT_DECAY_PER_DAY = 20;
export function decayWanted(state: WorldState, elapsedGameMin: number): void {
  const w = state.player.wanted;
  w.seenTicksAgo++;
  if (w.heat > 0 && elapsedGameMin > 0) {
    w.heat = Math.max(0, w.heat - HEAT_DECAY_PER_DAY * (elapsedGameMin / GAME_MIN_PER_DAY));
    w.level = wantedLevelForHeat(w.heat);
  }
}

/**
 * 평판 자연 변화 (게임 시간 기준, 주 단위): 악명은 서서히 옅어지고(위장/은둔 시 2배),
 * 명성도 잊힌다. 0을 향해 천천히 수렴한다.
 */
export const STANDING_DRIFT_PER_WEEK = { infamy: 3, fame: 1 };
export function driftStanding(state: WorldState, elapsedGameMin: number): void {
  if (elapsedGameMin <= 0) return;
  const p = state.player;
  const weeks = elapsedGameMin / (GAME_MIN_PER_DAY * 7);
  const v = p.reputation.standing;
  if (v < 0) {
    const rate = STANDING_DRIFT_PER_WEEK.infamy * (p.wanted.disguised ? 2 : 1);
    p.reputation.standing = Math.min(0, v + rate * weeks);
  } else if (v > 0) {
    p.reputation.standing = Math.max(0, v - STANDING_DRIFT_PER_WEEK.fame * weeks);
  }
}

// --- 운기조식 휴식 (docs/game-time.md) ---
// 수면/시간 점프 없이 실시간 회복. 체력은 아주 빠르게, 내공(경공 에너지)은 더디게.
// 운기 중에는 무방비 — 피격 시 내상 + 운기 중단.
export const MEDITATION_HP_PER_SEC = 3.5;    // 체력: 가득 차는 데 ~30초
export const MEDITATION_QI_PER_SEC = 3;      // 내공: 더디게
export const LIGHTNESS_REGEN_PER_SEC = 5;    // 경공 에너지 기본 회복 (내공 계열이라 더딤)
export function setMeditation(state: WorldState, active: boolean): boolean {
  const p = state.player;
  if (active && p.downed) return false;
  p.meditating = active;
  return true;
}
/** 운기 중 피격: 피해 증폭 + 내상 + 운기 중단. 반환: 실제 피해량. */
export function damagePlayer(state: WorldState, amount: number): number {
  const p = state.player;
  let dmg = amount;
  if (p.meditating) {
    dmg = Math.round(amount * 1.5);
    p.meditating = false;
    p.internalInjuryTicks = Math.max(p.internalInjuryTicks, 30 * 20); // 내상 20초
  }
  p.hp = Math.max(0, p.hp - dmg);
  if (p.hp <= 0 && !p.downed) downPlayer(state);
  return dmg;
}

// --- 식사/술 (객잔의 의미, docs/wuxia-features.md) ---
export const MEAL_COST = 15;
export const WINE_COST = 12;
export const SATIETY_HOURS = 6;   // 포만감 버프 지속 (게임 시간)
export const SATIETY_MAX_HP_BONUS = 20;
export const SATIETY_HP_REGEN_PER_SEC = 0.8;
export const DRUNK_HOURS = 3;     // 취기 디버프 지속 (게임 시간)
export function isSatiated(state: WorldState): boolean {
  return state.gameMinutes < state.player.satietyUntilGameMin;
}
export function isDrunk(state: WorldState): boolean {
  return state.gameMinutes < state.player.drunkUntilGameMin;
}
export function effectiveMaxHp(state: WorldState): number {
  return state.player.maxHp + (isSatiated(state) ? SATIETY_MAX_HP_BONUS : 0);
}
/** 객잔 식사/술 구매. 식사: 체력 회복+포만감. 술: 내공 보너스+취기. 반환: 성공 여부. */
export function buyMeal(state: WorldState, kind: "meal" | "wine"): boolean {
  const p = state.player;
  const cost = kind === "meal" ? MEAL_COST : WINE_COST;
  if (p.gold < cost || p.downed) return false;
  p.gold -= cost;
  p.meditating = false;
  if (kind === "meal") {
    p.satietyUntilGameMin = state.gameMinutes + hoursToGameMinutes(SATIETY_HOURS);
    p.hp = Math.min(effectiveMaxHp(state), p.hp + 40);
  } else {
    p.drunkUntilGameMin = state.gameMinutes + hoursToGameMinutes(DRUNK_HOURS);
    p.qi = Math.min(100, p.qi + 30);
    p.lightnessEnergy = Math.min(100, p.lightnessEnergy + 30);
    p.hp = Math.min(effectiveMaxHp(state), p.hp + 15);
  }
  return true;
}

// --- 객잔 의뢰 (docs/quests.md) ---
export const QUEST_REWARD: Record<QuestKind, number> = { bandit_hunt: 40, delivery: 40 };
export const QUEST_ABANDON_CREDIT_LOSS = 5;
export const PARCEL_OPEN_CREDIT_LOSS = 8;
export const PARCEL_OPEN_GOLD = 30;
const QUEST_GIVER: Record<QuestKind, string> = { bandit_hunt: "waiter_01", delivery: "merchant_01" };
export function activeQuest(state: WorldState, kind: QuestKind): Quest | undefined {
  return state.quests.find((q) => q.kind === kind && q.state === "active");
}
/** 의뢰 수주. 같은 종류 진행 중이면 실패. */
export function acceptQuest(state: WorldState, kind: QuestKind): Quest | null {
  if (activeQuest(state, kind)) return null;
  const quest: Quest = {
    id: `quest_${String(state.nextEventSeq++).padStart(3, "0")}`,
    kind, giverId: QUEST_GIVER[kind], state: "active",
    acceptedGameMin: state.gameMinutes, opened: false,
  };
  state.quests.push(quest);
  return quest;
}
/** 의뢰 완료: 보상 + 은혜 기록. 배달 보따리를 열었으면 보상 감소. 반환: 보상 금화(실패 시 -1). */
export function completeQuest(state: WorldState, kind: QuestKind): number {
  const quest = activeQuest(state, kind);
  if (!quest) return -1;
  quest.state = "done";
  const p = state.player;
  let reward = QUEST_REWARD[kind];
  if (kind === "bandit_hunt") {
    p.reputation.standing = clampStanding(p.reputation.standing + 8);
    addLedger(state, quest.giverId, p.id, "gratitude", 15, "도적 토벌 의뢰 해결");
  } else {
    if (quest.opened) {
      reward = 10;
      addLedger(state, "sapa_01", p.id, "grudge", 10, "보따리가 열려 있었다");
    } else {
      p.reputation.credit = Math.min(100, p.reputation.credit + 5);
      addLedger(state, "sapa_01", p.id, "gratitude", 10, "물건을 무사히 전달받음");
    }
  }
  p.gold += reward;
  return reward;
}
/** 의뢰 포기/실패: 신용 하락 + 의뢰인 원한 소량. */
export function abandonQuest(state: WorldState, kind: QuestKind): boolean {
  const quest = activeQuest(state, kind);
  if (!quest) return false;
  quest.state = "abandoned";
  const p = state.player;
  p.reputation.credit = Math.max(0, p.reputation.credit - QUEST_ABANDON_CREDIT_LOSS);
  addLedger(state, quest.giverId, p.id, "grudge", 5, "의뢰를 저버림");
  return true;
}
/** 배달 보따리 열기: 내용물 획득, 신용 하락. 전달은 가능하나 보상이 준다. */
export function openParcel(state: WorldState): boolean {
  const quest = activeQuest(state, "delivery");
  if (!quest || quest.opened) return false;
  quest.opened = true;
  const p = state.player;
  p.gold += PARCEL_OPEN_GOLD;
  p.reputation.credit = Math.max(0, p.reputation.credit - PARCEL_OPEN_CREDIT_LOSS);
  return true;
}
/** 도적 토벌 완료 판정: 의뢰 진행 중 도적이 행동불능/사망이면 완료 처리. */
export function checkQuestCompletion(state: WorldState): QuestKind[] {
  const done: QuestKind[] = [];
  const bandit = state.npcs.find((n) => n.id === "bandit_01");
  if (activeQuest(state, "bandit_hunt") && bandit && (bandit.downed || bandit.dead)) {
    if (completeQuest(state, "bandit_hunt") >= 0) done.push("bandit_hunt");
  }
  return done;
}
