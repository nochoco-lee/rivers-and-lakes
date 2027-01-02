// sects.js — 문파 입문·공헌·승급 + 시작 선택 세분화
// 규칙(입문 자격·공헌·지위·이탈 대가)은 코어 src/core/sects.ts 미러다.
// 문파/출신 정의는 data/sects.json (fetch 실패 시 data.js 내장 복사본).
// 낭인은 문파 본거지의 접선 창구 NPC에게 입문하고, 문파 의뢰로 공헌을
// 쌓아 지위가 오르며, 지위 따라 대표 무공 전수·시설 할인·NPC 대우가
// 갈린다. 이탈/파문은 원한을 남기고 낭인으로 돌아간다.
import { originDefById, originDefs, sectDefById, sectDefs } from "./data.js";
import { S } from "./state.js";
import { clampStanding, inferNpcJob } from "./rules.js";
import { toast } from "./ui.js";
import { STARTING_INVENTORY } from "./economy.js";
import { playSfx } from "./audio.js";
import { frontline } from "./frontline.js";

// ---------- 코어 미러 (src/core/sects.ts와 같은 규칙) ----------
export const emptyDiscipline = () => ({
  stage: 0, sectId: null, warnedAtGameMin: null, deadlineGameMin: null,
  lastPressure: 0, atonements: 0, lastAtonementGameMin: null,
});
export const emptyAffiliation = () => ({
  originId: null, sectId: null, contribution: 0, joinedAtGameMin: null,
  former: [], discipline: emptyDiscipline(),
});
export const disciplineOf = (state) =>
  state.discipline && typeof state.discipline === "object"
    ? { ...emptyDiscipline(), ...state.discipline } : emptyDiscipline();
export const RANKS = [
  { rank: 0, minContribution: 0 },
  { rank: 1, minContribution: 30 },
  { rank: 2, minContribution: 90 },
  { rank: 3, minContribution: 200 },
];
export const RANK_NAMES = {
  jeongpa: ["외문제자", "정식제자", "핵심제자", "장로후보"],
  sapa: ["졸개", "정예", "간부", "부두목"],
  magyo: ["교도", "정예교도", "호법후보", "장로후보"],
  blood: ["혈도", "혈수", "혈사", "혈호법"],
};
export function rankForContribution(contribution) {
  let rank = 0;
  for (const r of RANKS) if (contribution >= r.minContribution) rank = r.rank;
  return rank;
}
export const rankName = (faction, contribution) =>
  RANK_NAMES[faction][rankForContribution(contribution)];
/** 개방 소속 지위 0~3 (정보망 혜택 판정). 개방 소속이 아니면 -1. */
export function gaebangRank(aff) {
  return aff.sectId === "gaebang"
    ? rankForContribution(aff.contribution) : -1;
}
export function contributionToNextRank(contribution) {
  const rank = rankForContribution(contribution);
  return rank >= RANKS.length - 1
    ? null : RANKS[rank + 1].minContribution - contribution;
}
export function sectPerks(rank) {
  const r = Math.min(3, Math.max(0, rank));
  return {
    teachDiscount: [0, 0.25, 0.5, 0.75][r],
    shopDiscount: [0, 0.1, 0.2, 0.3][r],
    freeTreatment: rank >= 2,
    freeMeal: rank >= 1,
    canLearnRepresentative: rank >= 1,
  };
}
export const sectById = (sects, id) => sects.find((s) => s.id === id) || null;
export const originById = (origins, id) => origins.find((o) => o.id === id) || null;
export const originsForFaction = (origins, faction) =>
  origins.filter((o) => o.faction === faction && !o.legacy);
export const sectHubIds = (sect) =>
  [sect.homeHubId, ...(sect.branchHubIds || [])]; // 본거지+분타 (코어 미러)
export const isSectHub = (sect, hubId) => sectHubIds(sect).includes(hubId);
export const sectAtHub = (sects, hubId, preferredSectId) => {
  if (preferredSectId) {
    const mine = sects.find((s) => s.id === preferredSectId &&
      isSectHub(s, hubId));
    if (mine) return mine;
  }
  return sects.find((s) => isSectHub(s, hubId)) || null;
};
export function isSectContact(sect, npc) {
  if (npc.id && (sect.contactIds || []).includes(npc.id)) return true;
  if (npc.job && (sect.contactJobs || []).includes(npc.job)) return true;
  const nameText = `${npc.name || ""} ${npc.roleTitle || npc.title || ""}`.trim();
  if (nameText && (sect.contactNameIncludes || [])
      .some((w) => nameText.includes(w))) return true;
  if (npc.role && (sect.contactRoles || []).includes(npc.role)) return true;
  return false;
}
export function joinEligibility(state, sect, ctx) {
  if (state.sectId === sect.id) return { ok: false, reason: "이미 이 문파의 일원이다" };
  if (state.sectId) return { ok: false, reason: "이미 다른 문파에 속해 있다. 먼저 그곳을 떠나야 한다" };
  if (state.former.some((f) => f.sectId === sect.id && f.reason === "expel"))
    return { ok: false, reason: "파문당한 문파는 다시 받아주지 않는다" };
  if (ctx.sectGrudge >= 25)
    return { ok: false, reason: "이 문파와 원한이 깊어 문을 열어주지 않는다" };
  const blood = (ctx.faction === "jeongpa" && sect.faction === "magyo") ||
    (ctx.faction === "magyo" && sect.faction === "jeongpa");
  if (blood) return { ok: false, reason: "원수 진영의 문파는 입문을 받지 않는다" };
  // 혈교는 삼파전의 공적 — 아무 진영도 받지 않고, 혈제 의식 통과자만 받는다(후속 절).
  if (sect.faction === "blood")
    return { ok: false, reason: "혈교는 외부인을 받지 않는다 — 혈제 의식을 통과한 자만이 혈도가 된다 (혈교 입문은 후속)" };
  if (sect.faction === "jeongpa") {
    if (ctx.faction === "sapa" && ctx.standing < 20)
      return { ok: false, reason: "사파 출신은 평판 +20 이상이어야 정파가 받아준다 (개과천선 증명)" };
    if (ctx.standing < -10)
      return { ok: false, reason: "평판이 너무 나빠 정파 문파가 받아주지 않는다 (평판 -10 이상 필요)" };
  }
  if (sect.faction === "sapa" && ctx.credit < 10)
    return { ok: false, reason: "신용이 너무 낮아 사파 조직이 받아주지 않는다 (신용 10 이상 필요)" };
  if (sect.faction === "magyo" && ctx.faction === "nangin" && ctx.standing > 10)
    return { ok: false, reason: "협객의 이름이 높은 자는 마교가 경계한다 (평판 +10 이하 필요)" };
  return { ok: true, reason: "" };
}
export function joinSect(state, sect, gameMin) {
  return {
    state: { ...state, sectId: sect.id, contribution: 0,
      joinedAtGameMin: gameMin, former: [...state.former],
      discipline: emptyDiscipline() },
    faction: sect.faction,
  };
}
export function contributionForQuest(quest, sect) {
  if (!sect) return 0;
  const sectSources = ["sect", "magyo", "sapa", "ally"];
  if (!quest.source || !sectSources.includes(quest.source)) return 0;
  const base = quest.scope === "long" ? 30 : quest.scope === "field" ? 20 : 12;
  if (quest.originHubId && isSectHub(sect, quest.originHubId)) return base; // 분타 전액
  const sourceFaction = quest.source === "sect" || quest.source === "ally"
    ? "jeongpa" : quest.source;
  return sourceFaction === sect.faction ? Math.floor(base / 2) : 0;
}
export function gainContribution(state, amount) {
  const before = rankForContribution(state.contribution);
  if (!state.sectId || amount <= 0)
    return { state, gained: 0, rankUp: false, rank: before };
  const next = { ...state, contribution: state.contribution + amount,
    former: [...state.former], discipline: disciplineOf(state) };
  const rank = rankForContribution(next.contribution);
  return { state: next, gained: amount, rankUp: rank > before, rank };
}
export function leaveSect(state, sect, opts) {
  const rank = rankForContribution(state.contribution);
  const expelled = !!opts.expelled;
  return {
    state: { ...state, sectId: null, contribution: 0, joinedAtGameMin: null,
      discipline: { ...emptyDiscipline(),
        atonements: disciplineOf(state).atonements },
      former: [...state.former,
        { sectId: sect.id, reason: expelled ? "expel" : "leave",
          gameMin: opts.gameMin }] },
    faction: "nangin",
    grudgeGain: expelled ? 40 + rank * 15 : 15 + rank * 10,
    standingLoss: sect.faction === "jeongpa" ? (expelled ? 15 : 5) : 0,
    creditLoss: sect.faction === "sapa" ? (expelled ? 15 : 5) : 0,
  };
}
// 규율 위반 압력·경고·강제 파문 (코어 미러): 압력 35+ 경고,
// 55+ 최후통첩(3일 유예), 기한 뒤에도 55+면 강제 파문.
export const DISCIPLINE_WARN_PRESSURE = 35;
export const DISCIPLINE_FINAL_PRESSURE = 55;
export const DISCIPLINE_GRACE_MIN = 3 * 1440;
export const ATONEMENT_COOLDOWN_MIN = 1440;
const round1 = (v) => Math.round(v * 10) / 10;
export function disciplinePressure(state, sect, ctx) {
  if (!sect || state.sectId !== sect.id)
    return { pressure: 0, reasons: [], exempt: true,
      exemptReason: "소속 문파가 없다" };
  if (ctx.hasPlayerSect)
    return { pressure: 0, reasons: [], exempt: true,
      exemptReason: "자기 문파 문주라 남의 규율이 닿지 않는다" };
  if (sect.faction === "magyo" && ctx.isMagyoLeader)
    return { pressure: 0, reasons: [], exempt: true,
      exemptReason: "천마교주를 파문할 윗사람이 없다" };
  const reasons = [];
  const add = (id, label, points) => {
    if (Math.abs(points) >= 0.5)
      reasons.push({ id, label, points: round1(points) });
  };
  const grudge = Math.max(0, ctx.sectGrudge || 0);
  const factionGrudge = Math.max(0, ctx.factionGrudge || 0);
  const trace = Math.max(0, Math.min(100, ctx.tabooTrace || 0));
  if (sect.faction === "jeongpa") {
    add("standing", "평판이 바닥이라 문파 명성이 더럽혀진다",
      Math.min(45, Math.max(0, -10 - ctx.standing) * 0.9));
    add("sectGrudge", "본문과 쌓인 원한", Math.min(35, grudge * 0.7));
    add("factionGrudge", "정파 전체에 퍼진 원한",
      Math.min(15, factionGrudge * 0.3));
    add("tabooTrace", "몸에 남은 금기 흔적",
      trace >= 25 ? Math.min(30, (trace - 15) * 0.5) : 0);
    add("tabooSeen", "금기 사용 목격 소문",
      Math.min(10, Math.max(0, ctx.tabooSeen || 0) * 2));
    add("heat", "관아 주목도가 높아 문파까지 시선이 닿는다",
      Math.min(10, Math.max(0, ctx.heat || 0) * 0.1));
  } else if (sect.faction === "sapa") {
    add("credit", "신용이 무너져 조직 거래가 막힌다",
      Math.min(36, Math.max(0, 30 - ctx.credit) * 1.2));
    add("sectGrudge", "조직과 쌓인 원한", Math.min(35, grudge * 0.7));
    add("factionGrudge", "사파 전체에 퍼진 원한",
      Math.min(15, factionGrudge * 0.3));
    add("standing", "협객 이름이 높아 조직을 배신할까 의심받는다",
      Math.min(10, Math.max(0, ctx.standing - 45) * 0.2));
    add("tabooTrace", "금기 흔적이 조직까지 화를 부른다",
      trace >= 50 ? Math.min(10, (trace - 40) * 0.25) : 0);
  } else {
    add("standing", "협객 이름이 높아 교를 배신할까 의심받는다",
      Math.min(45, Math.max(0, ctx.standing - 10) * 0.9));
    add("sectGrudge", "교단과 쌓인 원한", Math.min(35, grudge * 0.7));
    add("factionGrudge", "마교 전체에 퍼진 원한",
      Math.min(15, factionGrudge * 0.3));
    add("credit", "중원 신용이 높아 내통을 의심받는다",
      Math.min(10, Math.max(0, ctx.credit - 50) * 0.2));
    const rank = ctx.magyoRank ?? null;
    if (rank !== null)
      add("magyoRank", "서열이 높아 쉽게 건드리지 못한다",
        rank <= 5 ? -20 : rank <= 11 ? -10 : rank <= 17 ? -4 : 0);
  }
  add("contribution", "쌓은 공헌이 감싸준다",
    -Math.min(15, Math.max(0, state.contribution) * 0.075));
  reasons.sort((a, b) => b.points - a.points);
  const pressure = Math.max(0,
    round1(reasons.reduce((s, r) => s + r.points, 0)));
  return { pressure, reasons, exempt: false, exemptReason: "" };
}
export function evaluateDiscipline(state, sect, ctx, gameMin) {
  const prev = disciplineOf(state);
  const { pressure, reasons, exempt } = disciplinePressure(state, sect, ctx);
  const base = { ...prev, lastPressure: pressure };
  const finish = (discipline, event) => ({
    state: { ...state, former: [...state.former], discipline },
    pressure, reasons, event, exempt,
  });
  if (exempt || !sect) {
    const cleared = prev.stage > 0;
    return finish({ ...emptyDiscipline(), atonements: prev.atonements,
      lastPressure: 0 }, cleared ? "cleared" : "none");
  }
  const stage = prev.sectId === sect.id ? prev.stage : 0;
  if (pressure < DISCIPLINE_WARN_PRESSURE) {
    return finish({ ...emptyDiscipline(), atonements: prev.atonements,
      lastAtonementGameMin: prev.lastAtonementGameMin,
      lastPressure: pressure }, stage > 0 ? "cleared" : "none");
  }
  if (pressure < DISCIPLINE_FINAL_PRESSURE) {
    if (stage === 2)
      return finish({ ...base, stage: 1, sectId: sect.id,
        deadlineGameMin: null }, "reprieved");
    if (stage === 1)
      return finish({ ...base, stage: 1, sectId: sect.id }, "none");
    return finish({ ...base, stage: 1, sectId: sect.id,
      warnedAtGameMin: gameMin, deadlineGameMin: null }, "warned");
  }
  if (stage < 2)
    return finish({ ...base, stage: 2, sectId: sect.id,
      warnedAtGameMin: stage === 1 ? prev.warnedAtGameMin : gameMin,
      deadlineGameMin: gameMin + DISCIPLINE_GRACE_MIN }, "final");
  if (prev.deadlineGameMin !== null && gameMin >= prev.deadlineGameMin)
    return finish({ ...base, stage: 2, sectId: sect.id }, "expelled");
  return finish({ ...base, stage: 2, sectId: sect.id }, "none");
}
export function atonementQuote(state, sect, ctx, gameMin) {
  const { pressure, exempt, exemptReason } =
    disciplinePressure(state, sect, ctx);
  const label = !sect ? "속죄"
    : sect.faction === "jeongpa" ? "속죄금을 바치고 계율을 받는다"
    : sect.faction === "sapa" ? "조직에 상납하고 신용을 회복한다"
    : "교단에 헌금하고 충성을 맹세한다";
  const base = { ok: false, reason: "", label,
    goldCost: Math.ceil((30 + pressure) / 5) * 5,
    standingDelta: 0, creditDelta: 0, sectGrudgeDelta: -15, pressure };
  if (!sect || exempt)
    return { ...base, reason: exemptReason || "소속이 없다" };
  const disc = disciplineOf(state);
  if (disc.stage === 0 || disc.sectId !== sect.id)
    return { ...base, reason: "지금은 속죄할 경고가 걸려 있지 않다" };
  if (disc.lastAtonementGameMin !== null &&
      gameMin - disc.lastAtonementGameMin < ATONEMENT_COOLDOWN_MIN)
    return { ...base, reason: "속죄는 하루에 한 번만 받아준다" };
  if (sect.faction === "jeongpa") base.standingDelta = 4;
  else if (sect.faction === "sapa") base.creditDelta = 6;
  else base.standingDelta = -6;
  return { ...base, ok: true };
}
export function applyAtonement(state, sect, ctx, gameMin) {
  const quote = atonementQuote(state, sect, ctx, gameMin);
  if (!quote.ok || !sect)
    return { state, quote, event: "none",
      pressureBefore: quote.pressure, pressureAfter: quote.pressure };
  const disc = disciplineOf(state);
  const next = { ...state, former: [...state.former],
    discipline: { ...disc, atonements: disc.atonements + 1,
      lastAtonementGameMin: gameMin } };
  const adjusted = { ...ctx,
    standing: Math.max(-100, Math.min(100,
      ctx.standing + quote.standingDelta)),
    credit: Math.max(0, Math.min(100, ctx.credit + quote.creditDelta)),
    sectGrudge: Math.max(0, ctx.sectGrudge + quote.sectGrudgeDelta) };
  const evaluated = evaluateDiscipline(next, sect, adjusted, gameMin);
  return { state: evaluated.state, quote,
    event: evaluated.event === "expelled" ? "final" : evaluated.event,
    pressureBefore: quote.pressure, pressureAfter: evaluated.pressure };
}
export function sanitizeAffiliation(raw, opts = {}) {
  const out = emptyAffiliation();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const sects = opts.sectIds ? new Set(opts.sectIds) : null;
  const origins = opts.originIds ? new Set(opts.originIds) : null;
  if (typeof raw.originId === "string" && (!origins || origins.has(raw.originId)))
    out.originId = raw.originId;
  if (typeof raw.sectId === "string" && (!sects || sects.has(raw.sectId)))
    out.sectId = raw.sectId;
  if (typeof raw.contribution === "number" && Number.isFinite(raw.contribution))
    out.contribution = Math.max(0, raw.contribution);
  if (!out.sectId) out.contribution = 0;
  if (typeof raw.joinedAtGameMin === "number" && Number.isFinite(raw.joinedAtGameMin))
    out.joinedAtGameMin = raw.joinedAtGameMin;
  if (Array.isArray(raw.former)) {
    for (const f of raw.former) {
      if (!f || typeof f.sectId !== "string") continue;
      if (sects && !sects.has(f.sectId)) continue;
      out.former.push({
        sectId: f.sectId,
        reason: f.reason === "expel" ? "expel" : "leave",
        gameMin: typeof f.gameMin === "number" && Number.isFinite(f.gameMin)
          ? f.gameMin : 0,
      });
    }
  }
  const d = raw.discipline;
  if (d && typeof d === "object" && !Array.isArray(d) && out.sectId &&
      d.sectId === out.sectId) {
    const num = (v) =>
      typeof v === "number" && Number.isFinite(v) ? v : null;
    const stage = num(d.stage);
    out.discipline = {
      stage: stage === 2 ? 2 : stage === 1 ? 1 : 0,
      sectId: out.sectId,
      warnedAtGameMin: num(d.warnedAtGameMin),
      deadlineGameMin: stage === 2 ? num(d.deadlineGameMin) : null,
      lastPressure: Math.max(0, Math.min(200, num(d.lastPressure) || 0)),
      atonements: Math.max(0, Math.floor(num(d.atonements) || 0)),
      lastAtonementGameMin: num(d.lastAtonementGameMin),
    };
    if (out.discipline.stage === 0) out.discipline.sectId = null;
  }
  return out;
}

// ---------- 게임 상태 연동 ----------
export const affiliation = () => {
  const aff = (S.affiliation ||= emptyAffiliation());
  if (!aff.discipline || typeof aff.discipline !== "object")
    aff.discipline = emptyDiscipline(); // 구 세이브·리터럴 보정
  return aff;
};
export const currentSect = () => sectDefById(affiliation().sectId);
export const currentOrigin = () => originDefById(affiliation().originId);
export const currentRank = () => rankForContribution(affiliation().contribution);
export const sectHere = () => {
  if (S.wilderness) return null;
  // 혈운관 분타가 정파에 함락되면 분타 혜택·접선이 끊긴다 (frontline.js)
  if (S.locationId === "magyo_outpost" &&
      frontline().control.magyo_outpost !== "magyo") return null;
  return sectAtHub(sectDefs(), S.locationId, affiliation().sectId);
};
export const isMemberHere = () => {
  const sect = sectHere();
  return !!sect && affiliation().sectId === sect.id;
};
/** 현재 거점을 본거지/분타로 삼는 모든 문파 (겹치는 거점: 성도 당가+독왕 문하 등). */
export function sectsHere() {
  if (S.wilderness) return [];
  if (S.locationId === "magyo_outpost" &&
      frontline().control.magyo_outpost !== "magyo") return [];
  return sectDefs().filter((s) => isSectHub(s, S.locationId));
}
/** 접선 판정에 넘기는 NPC 정보 (id·역할·직함까지). */
export function sectContactInfo(npc) {
  return { id: npc.id, role: npc.role,
    job: npc.job || inferNpcJob(npc.name, npc.role), name: npc.name,
    roleTitle: npc.roleTitle || null, title: npc.title || null };
}
/** NPC가 현재 거점 문파의 접선 창구인가 (입문·이탈 메뉴 표시).
 *  한 거점에 문파가 겹치면 이 NPC가 창구인 문파를 고르고, 내 소속을 우선한다. */
export function sectContactHere(npc) {
  if (!npc) return null;
  const info = sectContactInfo(npc);
  const hits = sectsHere().filter((s) => isSectContact(s, info));
  const mine = affiliation().sectId;
  return hits.find((s) => s.id === mine) || hits[0] || null;
}
/** 현재 거점이 내 문파 본거지일 때의 혜택 (아니면 null). */
export function perksHere() {
  return isMemberHere() ? sectPerks(currentRank()) : null;
}
/** 소속 한 줄 (HUD 상세 패널·호칭 표시용). */
export function affiliationLine() {
  const aff = affiliation(), sect = currentSect(), origin = currentOrigin();
  const parts = [];
  if (origin) parts.push(`출신 ${origin.name}`);
  if (sect) {
    const next = contributionToNextRank(aff.contribution);
    parts.push(`${sect.name} ${rankName(sect.faction, aff.contribution)}` +
      ` (공헌 ${Math.floor(aff.contribution)}${next === null ? " · 최고 지위" : ` · 다음 지위까지 ${next}`})`);
    const disc = disciplineOf(aff);
    if (disc.stage === 2 && disc.sectId === sect.id)
      parts.push(`⚠ 파문 심사 중 (압력 ${Math.round(disc.lastPressure)})`);
    else if (disc.stage === 1 && disc.sectId === sect.id)
      parts.push(`⚠ ${disciplineName(sect)} (압력 ${Math.round(disc.lastPressure)})`);
  } else if (S.playerSect) {
    const ps = S.playerSect;
    parts.push(`${ps.name} 문주 (제자 ${ps.disciples.length} · 자금 ${Math.floor(ps.treasury)}냥 · 문파 평판 ${Math.round(ps.reputation)})`);
  } else parts.push("무소속 낭인");
  return parts.join(" · ");
}

/**
 * 출신 적용 (새 게임): 진영·평판·신용·금화·소지품·시작 무공·소속을 정한다.
 * 씬 로드와 무공 수치 반영(refreshMartialStats)은 호출자(main)가 한다.
 * 반환: 출신 정의 또는 null.
 */
export function applyOrigin(originId) {
  const origin = originDefById(originId);
  if (!origin) return null;
  const p = S.player;
  S.faction = origin.faction;
  p.standing = origin.standing;
  p.credit = origin.credit;
  p.gold = origin.gold;
  p.hp = 100; p.energy = 100; p.heat = 0; p.disguised = false;
  p.injuryT = 0; p.satietyUntil = 0; p.drunkUntil = 0; p.weaponBuffUntil = 0;
  S.debt = 0;
  S.inventory = { ...STARTING_INVENTORY };
  S.shops = {}; // 새 게임: 상점 재고·흥정 기록 초기화 (economy.js)
  for (const [id, n] of Object.entries(origin.startItems || {}))
    S.inventory[id] = (S.inventory[id] || 0) + n;
  const learned = {};
  for (const artId of origin.startArts || [])
    learned[artId] = { xp: 0, source: "origin" };
  S.martial = { learned, active: (origin.startArts || []).slice(0, 3), focus: (origin.startArts || [])[0] || null, teacherCd: {}, permissions: [], libraryCd: {} };
  S.playerSect = null; // 새 게임: 자기 문파 없음 (player-sect.js)
  S.affiliation = {
    originId: origin.id,
    sectId: origin.sectId,
    contribution: origin.sectId ? 10 : 0, // 출신 제자는 외문에서 조금 앞선 출발
    joinedAtGameMin: origin.sectId ? S.gameMin : null,
    former: [], discipline: emptyDiscipline(),
  };
  return origin;
}

/** 입문 실행 (메뉴에서 호출). 성공하면 true. */
export function joinSectHere(npc) {
  const sect = sectContactHere(npc) || sectHere();
  if (!sect) return false;
  if (S.playerSect) { // 자기 문파 문주는 남의 문파에 입문할 수 없다 (해산 먼저)
    toast(`${npc ? npc.name : sect.name}: “${S.playerSect.name} 문주께서 어찌 남의 문하에 드시오. 문파를 해산하고 오시오.”`, 4600);
    return false;
  }
  const p = S.player;
  const elig = joinEligibility(affiliation(), sect, {
    faction: S.faction, standing: p.standing, credit: p.credit,
    sectGrudge: S.sectGrudges[sect.homeHubId] || 0,
  });
  if (!elig.ok) {
    toast(`${npc ? npc.name : sect.name}: “${elig.reason}.”`, 4200);
    return false;
  }
  const res = joinSect(affiliation(), sect, S.gameMin);
  S.affiliation = res.state;
  S.faction = res.faction;
  playSfx("sectBell");
  toast(`🏯 ${sect.name}에 입문했다. 지위는 ${rankName(sect.faction, 0)}. ` +
    `문파 의뢰로 공헌을 쌓으면 지위가 오른다`, 5200);
  return true;
}

/** 이탈/파문 실행: 원한·평판/신용 대가를 치르고 낭인이 된다. */
export function leaveCurrentSect(expelled = false, note = "") {
  const sect = currentSect();
  if (!sect) return false;
  const p = S.player;
  const res = leaveSect(affiliation(), sect, { expelled, gameMin: S.gameMin });
  S.affiliation = res.state;
  S.faction = res.faction;
  S.sectGrudges[sect.homeHubId] =
    (S.sectGrudges[sect.homeHubId] || 0) + res.grudgeGain;
  if (res.standingLoss) p.standing = clampStanding(p.standing - res.standingLoss);
  if (res.creditLoss) p.credit = Math.max(0, p.credit - res.creditLoss);
  toast(expelled
    ? `🏯 ${sect.name}에서 파문당했다.${note} 문파의 원한이 남았다 (원한 +${res.grudgeGain})`
    : `🏯 ${sect.name}에서 떠났다. 이제 낭인이다. 문파의 원한이 남았다 (원한 +${res.grudgeGain})`,
    6200);
  return true;
}

// ---------- 규율 경고 연동 (악행 누적 강제 파문) ----------
export function disciplineName(sect) {
  return sect.faction === "jeongpa" ? "계율 경고"
    : sect.faction === "sapa" ? "조직 경고" : "교율 경고";
}
function disciplineRemedy(sect) {
  return sect.faction === "jeongpa"
    ? "평판을 회복하고 금기 흔적을 정화하며 문파 의뢰로 공헌을 쌓거나, 접선 창구에서 속죄하시오"
    : sect.faction === "sapa"
    ? "신용을 회복하고 조직 의뢰로 공헌을 쌓거나, 접선 창구에 상납해 속죄하시오"
    : "협객 이름을 버리고 교내 의뢰로 공헌을 쌓거나, 접선 창구에 헌금해 속죄하시오";
}
/** 현재 게임 상태에서 규율 압력 입력값을 모은다. */
export function disciplineContext(sect) {
  const p = S.player;
  let tabooTrace = 0, tabooSeen = 0;
  for (const entry of Object.values(S.martial?.learned || {})) {
    tabooTrace = Math.max(tabooTrace, entry?.tabooTrace || 0);
    tabooSeen += entry?.tabooSeen || 0;
  }
  return {
    standing: p.standing, credit: p.credit,
    sectGrudge: S.sectGrudges[sect.homeHubId] || 0,
    factionGrudge: (S.factionGrudges || {})[sect.faction] || 0,
    tabooTrace, tabooSeen, heat: p.heat || 0,
    magyoRank: S.magyo?.playerRank ?? null,
    isMagyoLeader: !!S.magyo?.isLeader,
    hasPlayerSect: !!S.playerSect,
  };
}
const topReasons = (reasons) => reasons.filter((r) => r.points > 0)
  .slice(0, 2).map((r) => r.label).join(" · ");
let lastDisciplineCheckMin = -Infinity;
/**
 * 규율 주기 점검 (sim 스텝에서 updateSectDiscipline으로 호출).
 * 게임 시간 1시간 간격으로만 실제 계산한다. 경고/최후통첩/해제를
 * 알리고, 유예 기한 뒤에도 압력이 임계 이상이면 강제 파문한다
 * (leaveSect expelled 대가·재입문 거부·낭인 전환이 그대로 적용).
 * opts.allowExpel=false면 파문 선고만 미룬다 (접선 창구 마지막 기회).
 * 반환: 이벤트 문자열.
 */
export function checkSectDiscipline(opts = {}) {
  const sect = currentSect();
  if (!sect) return "none"; // 낭인·자기 문파 문주는 규율 대상이 아니다
  if (!opts.force && S.gameMin - lastDisciplineCheckMin < 60) return "none";
  lastDisciplineCheckMin = S.gameMin;
  const res = evaluateDiscipline(affiliation(), sect,
    disciplineContext(sect), S.gameMin);
  S.affiliation = res.state;
  const name = disciplineName(sect);
  if (res.event === "warned") {
    playSfx("sectBell");
    toast(`⚠ ${sect.name} ${name}: ${topReasons(res.reasons)} ` +
      `(압력 ${Math.round(res.pressure)}). ${disciplineRemedy(sect)}.`, 6400);
  } else if (res.event === "final") {
    playSfx("sectBell");
    toast(`⚠ ${sect.name} 최후통첩: ${topReasons(res.reasons)} ` +
      `(압력 ${Math.round(res.pressure)}). 3일 안에 만회하지 못하면 파문한다. ` +
      `${disciplineRemedy(sect)}.`, 7000);
  } else if (res.event === "reprieved") {
    toast(`🏯 ${sect.name} 파문 심사가 한 단계 물러났다 ` +
      `(압력 ${Math.round(res.pressure)}). 아직 ${name} 중이다.`, 5600);
  } else if (res.event === "cleared") {
    toast(`🏯 ${sect.name} ${name}가 풀렸다. 다시 사문의 일원으로 대우받는다.`,
      5200);
  } else if (res.event === "expelled") {
    if (opts.allowExpel === false) return "final";
    playSfx("sectBell");
    leaveCurrentSect(true,
      ` ${name}를 만회하지 못해 강제 파문이다 (${topReasons(res.reasons)}).`);
  }
  return res.event;
}
/** sim 스텝용 진입점 (다른 updateX와 같은 자리에서 호출). */
export function updateSectDiscipline() {
  if (S.started) checkSectDiscipline();
}
/** 접선 창구 속죄 실행. 성공하면 true. */
export function atoneSectHere(npc) {
  const sect = currentSect();
  if (!sect || sectContactHere(npc)?.id !== sect.id) return false;
  const p = S.player, ctx = disciplineContext(sect);
  const res = applyAtonement(affiliation(), sect, ctx, S.gameMin);
  const q = res.quote;
  if (!q.ok) {
    toast(`${npc.name}: “${q.reason}.”`, 4600);
    return false;
  }
  if (p.gold < q.goldCost) {
    toast(`${npc.name}: “속죄에는 ${q.goldCost}냥이 필요하다. 가진 돈이 모자란다.”`,
      4600);
    return false;
  }
  p.gold -= q.goldCost;
  if (q.standingDelta)
    p.standing = clampStanding(p.standing + q.standingDelta);
  if (q.creditDelta)
    p.credit = Math.max(0, Math.min(100, p.credit + q.creditDelta));
  S.sectGrudges[sect.homeHubId] = Math.max(0,
    (S.sectGrudges[sect.homeHubId] || 0) + q.sectGrudgeDelta);
  S.affiliation = res.state;
  const stage = disciplineOf(res.state).stage;
  toast(`🕊 ${sect.name}에 속죄했다 (${q.goldCost}냥). 규율 압력 ` +
    `${Math.round(res.pressureBefore)} → ${Math.round(res.pressureAfter)}` +
    `${stage === 0 ? ". 경고가 풀렸다" :
      stage === 1 ? ". 아직 경고 중이다" : ". 아직 파문 심사 중이다"}.`,
    6000);
  return true;
}

/**
 * 의뢰 완료 공헌 적용 (quests.js applyReward에서 호출).
 * 반환: 토스트에 붙일 문구 또는 "".
 */
export function contributionForCompletedQuest(def) {
  const sect = currentSect();
  const amount = contributionForQuest(
    { source: def.source, scope: def.scope, originHubId: def.originHubId }, sect);
  if (!amount) return "";
  const res = gainContribution(affiliation(), amount);
  S.affiliation = res.state;
  checkSectDiscipline({ force: true }); // 공헌 만회로 경고가 풀릴 수 있다
  if (res.rankUp && affiliation().sectId === sect.id) {
    playSfx("rankUp");
    toast(`🏯 ${sect.name} 지위가 ${rankName(sect.faction, res.state.contribution)}` +
      `(으)로 올랐다! (공헌 ${Math.floor(res.state.contribution)})`, 5200);
  }
  return ` · ${sect.name} 공헌 +${amount}`;
}

/**
 * 문파 메뉴 옵션 (actions.js가 상호작용 메뉴에 붙인다).
 * showMenu는 이탈 확인 서브메뉴용 콜백.
 */
export function sectMenuOptions(npc, showMenu) {
  const sect = sectContactHere(npc);
  if (!sect) return [];
  // 접선 창구에서는 최신 압력으로 경고를 갱신하되, 파문 선고만은
  // 미뤄 속죄할 마지막 기회를 준다 (다음 주기 점검이 선고한다).
  if (affiliation().sectId === sect.id)
    checkSectDiscipline({ force: true, allowExpel: false });
  const aff = affiliation(), p = S.player, opts = [];
  if (aff.sectId === sect.id) {
    const disc = disciplineOf(aff);
    if (disc.stage > 0 && disc.sectId === sect.id) {
      const ctx = disciplineContext(sect);
      const { pressure, reasons } = disciplinePressure(aff, sect, ctx);
      const daysLeft = disc.deadlineGameMin !== null
        ? Math.max(0, Math.ceil((disc.deadlineGameMin - S.gameMin) / 1440))
        : null;
      opts.push({
        label: disc.stage === 2
          ? `⚠ 파문 심사 중 — ${daysLeft}일 안에 만회하지 못하면 파문 (압력 ${Math.round(pressure)})`
          : `⚠ ${disciplineName(sect)} 확인 (압력 ${Math.round(pressure)})`,
        fn: () => toast(`${npc.name}: “${topReasons(reasons)}. ` +
          `${disciplineRemedy(sect)}.”`, 6400),
      });
      const quote = atonementQuote(aff, sect, ctx, S.gameMin);
      opts.push({
        label: quote.ok ? `🕊 ${quote.label} (${quote.goldCost}냥)`
          : "🕊 속죄 문의",
        fn: () => atoneSectHere(npc),
      });
    }
    const next = contributionToNextRank(aff.contribution);
    const perks = sectPerks(currentRank());
    opts.push({
      label: `🏯 ${sect.name} ${rankName(sect.faction, aff.contribution)} ` +
        `(공헌 ${Math.floor(aff.contribution)}${next === null ? " · 최고 지위" : ` · 다음 지위까지 ${next}`})`,
      fn: () => toast(`${npc.name}: “${rankName(sect.faction, aff.contribution)}` +
        `${currentRank() >= 1 ? "님" : ""}, 문파 의뢰를 맡아 공헌을 쌓으시오. ` +
        `전수 할인 ${Math.round(perks.teachDiscount * 100)}%` +
        `${perks.freeMeal ? " · 사문 식사 무료" : ""}` +
        `${perks.freeTreatment ? " · 치료 무료" : ""}.”`, 5200),
    });
    opts.push({
      label: `🏯 ${sect.name} 떠나기 (이탈 — 원한이 남는다)`,
      fn: () => showMenu(
        `${sect.name}에서 떠나면 낭인이 되고 문파 원한이 남는다. 정말 떠나겠는가?`,
        [{ label: "떠난다", fn: () => leaveCurrentSect(false) }]),
    });
  } else if (!aff.sectId) {
    const elig = joinEligibility(aff, sect, {
      faction: S.faction, standing: p.standing, credit: p.credit,
      sectGrudge: S.sectGrudges[sect.homeHubId] || 0,
    });
    opts.push({
      label: elig.ok
        ? `🏯 ${sect.name}에 입문한다 (${rankName(sect.faction, 0)}부터)`
        : `🏯 ${sect.name} 입문 문의`,
      fn: () => joinSectHere(npc),
    });
  }
  return opts;
}
export { sectDefs, originDefs, sectDefById, originDefById };
