// martial.js — 무공 성장 최소 루프 (docs/martial-growth.md)
// 규칙(경지·수련 배율·스승 매칭·비용)은 코어 src/core/martial.ts 미러다.
// 무공 정의는 data/martial-arts.json (fetch 실패 시 data.js 내장 복사본).
// 습득 3갈래: 비급 아이템 사용 / 스승 NPC 전수 / 기연(동굴 비급·은거 고수).
// 수련 3갈래: 운기조식(지정 무공) / 실전 적중(검법·장법·마공) / 경공 대시(경공).
// 영구 수치는 S.player.maxHp/maxEnergy/energyRegenBonus에 반영해 둔다
// (기본값 100/100/0 + 무공 보너스). 임시 버프(검 벼리기·숫돌 +10)는
// 그 위에 겹치는 별도 축으로 남는다.
import { WORLD_LOCATIONS, itemDefById, martialArtById, martialArtDefs, sectDefById } from "./data.js";
import { S, checkTitleChange, effMaxHp } from "./state.js";
import { qiMaxFromRegen } from "./vitality-rules.js";
import { clampStanding, inferNpcJob } from "./rules.js";
import { toast } from "./ui.js";
import { grantItem, itemCount, removeItem } from "./economy.js";
import { npcFaction } from "./behavior.js";
import { affiliation, currentRank, isSectContact, leaveCurrentSect, sectContactInfo, sectHere, sectPerks, sectsHere } from "./sects.js";
import { makeNpc } from "./characters.js";
import { uniqueDisplayName, attachUniqueNpcProfile } from "./npc-profiles.js";
import { addLedger, commitCrime } from "./systems.js";
import { safeSpawnNear } from "./physics.js";
import { noteTabooWitness } from "./taboo-aftermath.js";

// ---------- 코어 미러 (src/core/martial.ts와 같은 규칙) ----------
export const STAGE_NAMES = ["입문", "소성", "대성", "극의"];
export const STAGE_XP = [0, 50, 150, 350];
export const MAX_XP = STAGE_XP[STAGE_XP.length - 1];
export const TEACHER_XP = 30;
export const TEACHER_COOLDOWN_MIN = 1440;
export const MANUAL_XP = 40;
export const FORTUNE_XP = 60;
export const emptyMartial = () =>
  ({ learned: {}, active: [], focus: null, teacherCd: {}, permissions: [],
    libraryCd: {} });
export const MAX_ACTIVE_ARTS = 3; // 동시 운용 상한 (코어 미러)
export const DIRECTION_NAMES = {
  duel: "대인", area: "광역", lightness: "경공", defense: "방어·내공", hidden: "독·암기",
};
export const DIRECTION_EFFECT_TEXT = {
  duel: "한 명과 싸울 때 강하다",
  area: "여럿과 싸울 때 강하고 주변 적도 함께 맞는다",
  lightness: "경공 대시에 드는 기운이 줄어든다",
  defense: "덜 다치고 내공이 빨리 찬다",
  hidden: "던지는 암기가 강해진다",
};
export const SECT_STAGE_NAMES = { intro: "입문", mid: "중급", advanced: "상승" };
export const TABOO_KINDS = ["demon", "poison", "blood"];
export const TABOO_NAMES = { demon: "마공", poison: "독공", blood: "혈공" };
export function stageOf(xp) {
  let stage = 1;
  for (let i = 0; i < STAGE_XP.length; i++) if (xp >= STAGE_XP[i]) stage = i + 1;
  return stage;
}
export const stageName = (xp) => STAGE_NAMES[stageOf(xp) - 1];
export function xpToNextStage(xp) {
  const stage = stageOf(xp);
  return stage >= STAGE_XP.length ? null : STAGE_XP[stage] - xp;
}
// ---------- 운용 슬롯 최대 3개 (코어 미러) ----------
// 슬롯 밖 무공은 보너스·방향 상성·속도·경공 소모·실전 수련·발각이 모두 없다.
// 기본 공격·대시·도약은 무공과 무관하게 그대로 된다 (필수 이동 유지).
export function normalizeActive(learned, active) {
  if (active === undefined || active === null) return undefined;
  const out = [];
  for (const id of active)
    if (typeof id === "string" && learned?.[id] && !out.includes(id) &&
        out.length < MAX_ACTIVE_ARTS) out.push(id);
  return out;
}
export function activeLearned(learned, active) {
  const slots = normalizeActive(learned, active);
  if (!slots) return learned || {};
  const out = {};
  for (const id of slots) out[id] = learned[id];
  return out;
}
export const isActiveArt = (state, artId) =>
  (normalizeActive(state.learned, state.active) || []).includes(artId);
export function artPowerScore(art, entry) {
  if (!entry) return -1;
  const stage = stageOf(entry.xp || 0);
  const b = art?.bonusPerStage || {};
  const bonus = (b.attack || 0) * 3 + (b.maxHp || 0) + (b.maxEnergy || 0) * 0.8 +
    (b.energyRegen || 0) * 12;
  const speed = Math.max(0, ((art?.balance?.speed ?? 1) - 1)) * 20;
  const light = Math.max(0, (1 - (art?.balance?.energyCost ?? 1))) * 20;
  return stage * 100 + Math.min(99, (entry.xp || 0) / 4) + bonus * stage +
    speed + light + (art?.balance?.learnDifficulty || 0);
}
export function autoActiveArts(learned, arts, focus) {
  const byId = new Map((arts || []).map((a) => [a.id, a]));
  const score = (id) => artPowerScore(byId.get(id), learned[id]) +
    (id === focus ? 25 : 0);
  const ranked = Object.keys(learned || {}).sort((x, y) =>
    score(y) - score(x) || x.localeCompare(y));
  const out = [];
  for (const id of ranked)
    if (!out.includes(id) && out.length < MAX_ACTIVE_ARTS) out.push(id);
  return out;
}
const withActive = (state, active) => ({
  learned: state.learned, active, focus: state.focus,
  teacherCd: { ...state.teacherCd }, permissions: [...(state.permissions || [])],
  libraryCd: { ...(state.libraryCd || {}) },
});
export function toggleActiveArt(state, artId) {
  const active = normalizeActive(state.learned, state.active) || [];
  if (!state.learned[artId])
    return { state: withActive(state, active), ok: false,
      reason: "아직 배우지 않은 무공이다", needsReplace: false };
  if (active.includes(artId))
    return { state: withActive(state, active.filter((id) => id !== artId)),
      ok: true, reason: "", needsReplace: false };
  if (active.length >= MAX_ACTIVE_ARTS)
    return { state: withActive(state, active), ok: false,
      reason: `운용 슬롯 ${MAX_ACTIVE_ARTS}개가 가득 찼다. 바꿀 무공을 고르자`,
      needsReplace: true };
  return { state: withActive(state, [...active, artId]), ok: true,
    reason: "", needsReplace: false };
}
export function replaceActiveArt(state, outId, inId) {
  const active = normalizeActive(state.learned, state.active) || [];
  if (!state.learned[inId] || !active.includes(outId))
    return { state: withActive(state, active), ok: false,
      reason: "바꿀 수 없는 무공이다", needsReplace: false };
  if (active.includes(inId))
    return { state: withActive(state, active), ok: true, reason: "",
      needsReplace: false };
  return { state: withActive(state,
      active.map((id) => id === outId ? inId : id)),
    ok: true, reason: "", needsReplace: false };
}
export function setActiveArts(state, ids) {
  return withActive(state, normalizeActive(state.learned, ids) || []);
}
export function martialBonuses(learned, arts, active) {
  const on = activeLearned(learned, active);
  const out = { attack: 0, maxEnergy: 0, energyRegen: 0, maxHp: 0 };
  for (const art of arts) {
    const entry = on[art.id];
    if (!entry) continue;
    const stage = stageOf(entry.xp || 0);
    for (const k of Object.keys(out)) out[k] += (art.bonusPerStage[k] || 0) * stage;
  }
  out.energyRegen = Math.round(out.energyRegen * 100) / 100;
  return out;
}
export function combatSpeedFactor(learned, arts, active) {
  const on = activeLearned(learned, active);
  let best = 1;
  for (const art of arts) {
    const entry = on[art.id];
    if (!entry || !trainsByMethod(art, "combat")) continue;
    const f = 1 + ((art.balance?.speed ?? 1) - 1) * stageOf(entry.xp || 0) / 4;
    if (f > best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
export function dashCostFactor(learned, arts, active) {
  const on = activeLearned(learned, active);
  let best = 1;
  for (const art of arts) {
    const entry = on[art.id];
    if (!entry || art.kind !== "lightness") continue;
    const f = 1 - (1 - (art.balance?.energyCost ?? 1)) * stageOf(entry.xp || 0) / 4;
    if (f < best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
export function directionFactors(learned, arts, targetCount = 1, active) {
  const on = activeLearned(learned, active);
  const bestStage = {};
  for (const art of arts) {
    const entry = on[art.id];
    if (!entry || !art.direction) continue;
    const stage = stageOf(entry.xp || 0);
    if (stage > (bestStage[art.direction] || 0)) bestStage[art.direction] = stage;
  }
  const duel = bestStage.duel || 0, area = bestStage.area || 0;
  const defense = bestStage.defense || 0, hidden = bestStage.hidden || 0;
  return {
    damageFactor: Math.round((1 +
      (targetCount <= 1 ? duel * 0.04 : area * 0.03)) * 1000) / 1000,
    splashFactor: area ? 0.3 + area * 0.05 : 0,
    defenseFactor: Math.round(Math.max(0.85, 1 - defense * 0.03) * 1000) / 1000,
    hiddenFactor: Math.round((1 + hidden * 0.05) * 1000) / 1000,
  };
}
// 초식 (코어 미러): 운용 무공 중 수련 지정 우선, 비무장에서는 방어·경공 대체.
const TECHNIQUE_BASE = {
  duel: { cost: 24, cooldownSec: 7, range: 3.4, arcDot: 0.15,
    damageFactor: 1.75, splashFactor: 0, knockback: 1.2 },
  area: { cost: 30, cooldownSec: 9, range: 3.1, arcDot: -0.15,
    damageFactor: 1.25, splashFactor: 0.65, knockback: 0.9 },
  hidden: { cost: 26, cooldownSec: 8, range: 9, arcDot: 0.72,
    damageFactor: 1.15, splashFactor: 0, knockback: 0.3 },
  defense: { cost: 20, cooldownSec: 8, range: 2.8, arcDot: -0.4,
    damageFactor: 0, splashFactor: 0, knockback: 1.6 },
  lightness: { cost: 18, cooldownSec: 6, range: 0, arcDot: 1,
    damageFactor: 0, splashFactor: 0, knockback: 0 },
};
const round3 = (v) => Math.round(v * 1000) / 1000;
export function techniquePlanForArt(art, entry) {
  const stage = stageOf(entry.xp || 0);
  const sectStage = art.sectStage === "advanced" ? 2
    : art.sectStage === "mid" ? 1 : 0;
  const base = TECHNIQUE_BASE[art.direction];
  const up = stage - 1;
  return {
    artId: art.id, direction: art.direction, stage,
    cost: Math.min(45, base.cost + up * 3 + sectStage * 2),
    cooldownSec: Math.max(4, base.cooldownSec - up * 0.5),
    range: round3(base.range + (art.direction === "hidden"
      ? up * 0.5 : up * 0.15)),
    arcDot: base.arcDot,
    damageFactor: base.damageFactor
      ? round3(base.damageFactor + up * 0.12 + sectStage * 0.05) : 0,
    splashFactor: base.splashFactor
      ? round3(Math.min(0.85, base.splashFactor + up * 0.05)) : 0,
    knockback: round3(base.knockback + up * 0.15),
    poisonDps: art.direction === "hidden" ? round3(0.8 + stage * 0.35) : 0,
    poisonSec: art.direction === "hidden" ? 3 + stage : 0,
    guardSec: art.direction === "defense" ? round3(3 + stage * 0.5) : 0,
    guardFactor: art.direction === "defense"
      ? round3(Math.max(0.25, 0.5 - stage * 0.05)) : 1,
    dashSec: art.direction === "lightness" ? round3(0.42 + stage * 0.04) : 0,
    dashSpeedFactor: art.direction === "lightness"
      ? round3(1.35 + stage * 0.06) : 1,
    requiresArmed: art.direction === "duel" || art.direction === "area" ||
      art.direction === "hidden",
    trainXp: 4,
  };
}
export function chooseTechnique(state, arts, opts = {}) {
  const byId = new Map(arts.map((a) => [a.id, a]));
  const active = normalizeActive(state.learned, state.active) || [];
  const plans = active.map((id) => {
    const art = byId.get(id), entry = state.learned[id];
    return art && entry ? techniquePlanForArt(art, entry) : null;
  }).filter(Boolean);
  if (!plans.length) return null;
  const usable = plans.filter((p) => !p.requiresArmed || opts.armed);
  const pool = usable.length ? usable : plans;
  const focusPlan = pool.find((p) => p.artId === state.focus);
  if (focusPlan) return focusPlan;
  return [...pool].sort((a, b) =>
    artPowerScore(byId.get(b.artId), state.learned[b.artId]) -
    artPowerScore(byId.get(a.artId), state.learned[a.artId]) ||
    a.artId.localeCompare(b.artId))[0];
}
// 장서각·비급각 침입 절도 (코어 미러)
export function classifyLibrarySign(sign) {
  const s = sign || "";
  if (/정보각/.test(s)) return null;
  if (/비급각|비급방|비급 막사|마공각|고독방|주술방/.test(s)) return "vault";
  if (/장서각|장경각/.test(s)) return "archive";
  return null;
}
export function sectForLibraryHub(hubId, arts) {
  if (hubId === "magyo_hq" || hubId === "magyo_outpost") return "magyo";
  if (hubId === "nanman" || hubId === "bukhae") return hubId;
  return arts.some((a) => a.tier === "sect" && a.sect === hubId) ? hubId : null;
}
const SECT_STAGE_RANK = { intro: 0, mid: 1, advanced: 2 };
export function libraryArts(arts, sectId, kind) {
  const stages = kind === "archive" ? ["intro", "mid"] : ["mid", "advanced"];
  return arts
    .filter((a) => a.tier === "sect" && a.sect === sectId &&
      !!a.sectStage && stages.includes(a.sectStage))
    .sort((a, b) => SECT_STAGE_RANK[a.sectStage] -
      SECT_STAGE_RANK[b.sectStage] || a.name.localeCompare(b.name));
}
export function libraryAccess(art, ctx) {
  if (ctx.learned?.[art.id])
    return { mode: "steal", copy: true,
      reason: "이미 익힌 무공의 사본이라 숙련에 쓸 수 있다" };
  if (art.prereq && !ctx.learned?.[art.prereq])
    return { mode: "blocked", copy: false,
      reason: "하위 단계 무공을 먼저 익혀야 이 비급을 이해할 수 있다" };
  const elig = learnEligibility(art, { ...ctx, via: "manual" });
  if (!elig.stolen)
    return { mode: "formal", copy: false,
      reason: elig.permission
        ? "전수 허락을 받았으니 지정 스승에게 정식으로 배워야 한다"
        : "정식 자격이 있어 지정 스승에게 전수받아야 한다" };
  return { mode: "steal", copy: false, reason: elig.reason };
}
export const LIBRARY_STEAL_COOLDOWN_MIN = 7 * 1440;
export const libraryCooldownKey = (hubId, sign) => `${hubId}:${sign}`;
// NPC 무공 성장 (코어 미러)
const npcHash = (str) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function npcMartialProfile(input) {
  const text = `${input.name || ""} ${input.job || ""} ${input.role || ""} ` +
    `${input.faction || ""}`;
  const master = !!input.isElder || input.role === "hero" ||
    (typeof input.magyoRung === "number" && input.magyoRung <= 8) ||
    /장로|문주|교주|호법|맹주|채주|두목|거두|독왕|스승|고수|협객|지부장|당주|좌호법|우호법|대장|ally_master/.test(text);
  const martial = master ||
    ["martial", "sapa", "bandit", "hero", "revenge", "beggar"]
      .includes(input.role || "") ||
    /무인|제자|순찰|관졸|표사|표국|도적|왈패|살수|수적|호위|문지기|경비|병사|교도|졸개|정예|간부|거지|patrol|officer|guard|escort|story/.test(text);
  const tier = master ? "master" : martial ? "martial" : "common";
  const h = npcHash(`${input.id || ""}|${input.name || ""}|${tier}`);
  if (tier === "master")
    return { tier, startXp: 180 + (h % 141), capXp: 350, dailyRate: 1.2 };
  if (tier === "martial")
    return { tier, startXp: 20 + (h % 121), capXp: 260, dailyRate: 2 };
  return { tier, startXp: h % 36, capXp: 80, dailyRate: 0.35 };
}
export function advanceNpcMartialXp(profile, xp, fromGameMin, toGameMin) {
  const cur = Math.min(profile.capXp, Math.max(0, xp || 0));
  if (!(toGameMin > fromGameMin) || cur >= profile.capXp) return cur;
  const days = (toGameMin - fromGameMin) / 1440;
  const slow = Math.max(0.18, 1 - (cur / profile.capXp) * 0.72);
  return round3(Math.min(profile.capXp,
    cur + profile.dailyRate * days * slow));
}
export function initialNpcMartialXp(profile, gameMin) {
  return advanceNpcMartialXp(profile, profile.startXp, 540, gameMin);
}
export function npcMartialEffects(profile, xp) {
  const stage = stageOf(xp || 0);
  const tierBonus = profile.tier === "master" ? 12
    : profile.tier === "martial" ? 4 : 0;
  return {
    stage,
    hpBonus: (stage - 1) * 8 + tierBonus + Math.floor((xp || 0) / 100) * 2,
    damageBonus: round3(Math.min(5, (stage - 1) * 1.2 +
      (profile.tier === "master" ? 1.2 : profile.tier === "martial" ? 0.4 : 0) +
      (xp || 0) / 250)),
    speedFactor: round3(1 + (stage - 1) * 0.035 +
      (profile.tier === "master" ? 0.03 : 0)),
    attackCooldownFactor: round3(Math.max(0.72,
      1 - (stage - 1) * 0.06 - (profile.tier === "master" ? 0.03 : 0))),
    label: profile.tier === "common" ? null : `${stageName(xp || 0)} 경지`,
  };
}
export function gainNpcMartialXp(profile, state, amount, gameMin) {
  const advanced = advanceNpcMartialXp(profile, state.xp,
    state.lastGameMin, gameMin);
  return { ...state,
    xp: round3(Math.min(profile.capXp, Math.max(0, advanced + amount))),
    lastGameMin: Math.max(state.lastGameMin, gameMin) };
}
export function sanitizeNpcMartial(raw, profile, gameMin = 540) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return null;
  if (typeof raw.xp !== "number" || !Number.isFinite(raw.xp)) return null;
  const num = (v, fallback, lo, hi) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.min(hi, Math.max(lo, v)) : fallback;
  return {
    xp: round3(Math.min(profile.capXp, Math.max(0, raw.xp))),
    lastGameMin: num(raw.lastGameMin, gameMin, 0, Number.MAX_SAFE_INTEGER),
    hpBonus: Math.round(num(raw.hpBonus, 0, 0, 80)),
    baseMaxHp: Math.round(num(raw.baseMaxHp, 0, 0, 500)),
  };
}
export function bonusText(b, stage = 1) {
  const parts = [];
  if (b.attack) parts.push(`공격력 +${b.attack * stage}`);
  if (b.maxHp) parts.push(`최대 체력 +${b.maxHp * stage}`);
  if (b.maxEnergy) parts.push(`경공 기력 +${b.maxEnergy * stage}`);
  // 로드맵 24절: energyRegen 보너스는 내공(qi) 회복·상한으로 꿴다 (런타임 계산)
  if (b.energyRegen) parts.push(`내공 회복 +${(b.energyRegen * stage).toFixed(1)}/초 · 내공 상한 +${Math.round(b.energyRegen * stage * 5)}`);
  return parts.join(" · ");
}
export function gainMartialXp(state, artId, amount, source, opts = {}) {
  const prev = state.learned[artId];
  const prevXp = prev?.xp || 0;
  const nextXp = Math.min(MAX_XP, Math.max(0, prevXp + amount));
  const learnedNext = { ...state.learned,
      [artId]: { xp: nextXp, source: prev?.source || source,
        ...(prev?.stolen || opts.stolen ? { stolen: true } : {}),
        ...(prev?.permission || opts.permission ? { permission: true } : {}),
        ...(prev?.exposed ? { exposed: true } : {}),
        ...(prev?.tabooTrace ? { tabooTrace: prev.tabooTrace } : {}),
        ...(prev?.tabooKind ? { tabooKind: prev.tabooKind } : {}),
        ...(prev?.tabooSeen ? { tabooSeen: prev.tabooSeen } : {}),
        ...(prev?.tabooSeenAt !== undefined
          ? { tabooSeenAt: prev.tabooSeenAt } : {}) } };
  // 운용 슬롯 유지 + 새 무공은 빈 슬롯에만 바로 운용 (코어 미러)
  const active = normalizeActive(learnedNext, state.active) ??
    Object.keys(state.learned).slice(0, MAX_ACTIVE_ARTS);
  const activated = !prev && active.length < MAX_ACTIVE_ARTS;
  if (activated) active.push(artId);
  const next = {
    learned: learnedNext, active,
    focus: state.focus || artId,
    teacherCd: { ...state.teacherCd },
    permissions: [...(state.permissions || [])],
    libraryCd: { ...(state.libraryCd || {}) },
  };
  return {
    state: next,
    learnedNew: !prev,
    stageUp: !!prev && stageOf(nextXp) > stageOf(prevXp),
    stage: stageOf(nextXp),
    gained: nextXp - prevXp,
    activated,
    activeFull: !prev && !activated,
  };
}
export function trainsByMethod(art, method) {
  switch (method) {
    case "combat": return art.kind === "sword" || art.kind === "palm" ||
      art.kind === "staff" || art.kind === "demon" || art.kind === "hidden";
    case "dash": return art.kind === "lightness";
    default: return true;
  }
}
export function trainingMultiplier(playerFaction, art, method) {
  let mult = 1;
  if (playerFaction === "jeongpa")
    mult = method === "meditation" ? 1.3 : method === "combat" ? 0.9 : 1;
  else if (playerFaction === "sapa")
    mult = method === "combat" ? 1.5 : method === "dash" ? 1.2 :
      method === "meditation" ? 0.9 : 1;
  else if (playerFaction === "magyo")
    mult = method === "manual" || method === "teacher" ? 1.2 : 1.4;
  if (method === "meditation" && art.kind === "qigong") mult *= 1.5;
  return mult;
}
export function tabooSeverity(art) {
  if (!art.taboo) return 0;
  if (art.sectStage === "advanced" || art.origin === "fortune") return 3;
  if (art.sectStage === "intro") return 1;
  return 2;
}
export function tabooTraceGain(art, method, learnedNew = false) {
  const sev = tabooSeverity(art);
  if (!sev) return 0;
  if (learnedNew) return sev * 2;
  if (method === "combat") return sev * 0.6;
  if (method === "dash" || method === "meditation" || method === "teacher")
    return sev * 0.3;
  return 0;
}
export function tabooTraceStage(trace) {
  if (!(trace > 0)) return "없음";
  if (trace < 25) return "옅음";
  if (trace < 50) return "선명";
  if (trace < 75) return "깊음";
  return "골수";
}
export function tabooWitnessRange(trace) {
  return trace >= 75 ? 30 : trace >= 50 ? 26 : trace >= 25 ? 22 : 20;
}
export function deviationRisk(playerFaction, art, method, trace = 0) {
  if (method === "manual" || method === "fortune") return 0;
  let risk = 0;
  if (art.faction === "magyo") risk = playerFaction === "magyo" ? 0.015 : 0.05;
  else if (playerFaction === "magyo") risk = 0.008;
  const sev = tabooSeverity(art);
  if (sev && art.faction !== "magyo")
    risk += (art.taboo === "blood" ? 0.006 : 0.004) * sev;
  if (sev) risk += Math.min(100, Math.max(0, trace)) / 100 * 0.02;
  return Math.round(risk * 10000) / 10000;
}
// 원수 진영(정↔마·정↔혈·마↔혈·사↔혈) — faction-relations.ts 미러.
export const opposingFactions = (a, b) =>
  (a === "jeongpa" && b === "magyo") || (a === "magyo" && b === "jeongpa") ||
  (a === "jeongpa" && b === "blood") || (a === "blood" && b === "jeongpa") ||
  (a === "magyo" && b === "blood") || (a === "blood" && b === "magyo") ||
  (a === "sapa" && b === "blood") || (a === "blood" && b === "sapa");
/** 문파 무공의 지정 스승인가 (24번+사파·마교 확장, 코어 미러). */
export function isDesignatedTeacher(npc, art) {
  if (!art.teacherNpcId) return true;
  return !!npc.id && npc.id === art.teacherNpcId;
}
/** 사범·장로·문주·두목 같은 교관급 직함인가 (코어 미러). */
export function isMartialInstructor(npc) {
  const text = `${npc?.roleTitle || npc?.title || ""} ${npc?.name || ""}`;
  return /사범|교관|강사|장문인|문주|방주|방장 스님|장로|좌주|법사|당주|채주|두목|거두|혈운관 대장|마교 호법|수제자|연무장 사형|고수/.test(text);
}
// 사파 고수 문하 스승 본인 (코어 SAPA_MASTER_TEACHERS 미러).
// 문하는 스승 한 사람이 전 단계를 전수하므로 거점 로드 시 세운다.
const SAPA_MASTER_TEACHER_DEFS = [
  { npcId: "poison_master_npc", hubId: "chengdu",
    sectId: "poison_master", spot: [-235.2, 140], color: 0x3a4a2a,
    line: "독은 약과 종이 한 장 차이다. 제자라면 값을 치르고 배워라." },
  { npcId: "dart_master_npc", hubId: "suzhou",
    sectId: "dart_master", spot: [-235.2, 61.6], color: 0x2a3a4a,
    line: "잎사귀처럼 가볍게, 비수처럼 정확하게. 신용 없는 자는 안 가르친다." },
  { npcId: "black_master_npc", hubId: "heukdo",
    sectId: "black_master", spot: [-44.8, 0], color: 0x4a2a3a,
    line: "내 제자는 조직원이 아니다. 내 이름값은 신용으로 치러라." },
  { npcId: "river_master_npc", hubId: "surochae",
    sectId: "river_master", spot: [30.8, -2.8], color: 0x2a4a5a,
    line: "강 위에서는 내 이름이 통행증이다. 물길 읽는 법부터 배워라." },
  { npcId: "sapa_master_npc", hubId: "inn_village",
    sectId: "sapa_master", spot: [39.2, 32.2], color: 0x3a3a3a,
    line: "이름은 없다. 가르침은 있으나, 공짜는 아니다." },
];
export const SAPA_MASTER_TEACHERS = SAPA_MASTER_TEACHER_DEFS.map((d) => ({
  ...d, name: uniqueDisplayName(d.npcId),
}));
export function teacherArtsForNpc(npc, arts, ctx = {}) {
  const job = npc.job || "";
  const basic = arts.filter((a) => a.tier === "basic");
  const common = (f) => arts.filter((a) => a.faction === f && a.tier === "common");
  const neutralCommon = common("neutral");
  const dedup = (list) => [...new Map(list.map((a) => [a.id, a])).values()];
  // 은거 고수는 강호·기연 무공만 전수한다 (남의 문파 절기 제외, 코어 미러)
  if (job === "master") return arts.filter((a) => a.tier !== "sect");
  const designated = arts.filter((a) => a.teacherNpcId && npc.id === a.teacherNpcId);
  // 세외 객원 스승(남만 고독 술사·북해 지객 제자 등)은 자기 세력 무공과
  // 기초 무학만 전수한다. 정파 공통 무공이 섞이면 세계관이 어긋난다.
  if (designated.some((a) => a.guestTeachable))
    return dedup([...basic, ...designated]);
  // 겹치는 거점(흑도 조직/마삼도 문하)에서는 sectHere가 다른 문파여도
  // 지정 스승 본인의 전수 목록이 사라지면 안 된다.
  if (designated.length && npc.role !== "martial" &&
      (!ctx.isSectContact || !designated.some((a) => a.sect === ctx.sectId)))
    return dedup([...basic, ...designated]);
  // 문파 대표 무공은 그 문파 본거지의 접선 창구만 전수한다 (코어 미러)
  if ((ctx.hubId || ctx.sectId) && (npc.role === "martial" || ctx.isSectContact)) {
    const sectArts = arts.filter((a) => a.tier === "sect" &&
      (a.sect === ctx.sectId || a.sect === ctx.hubId) &&
      isDesignatedTeacher(npc, a));
    if (sectArts.length) return dedup([...basic,
      ...common(ctx.sectFaction || "jeongpa"), ...neutralCommon, ...sectArts]);
  }
  if (job === "ally_master")
    return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  if (job === "bureau_chief" || job === "escort")
    return dedup([...basic, ...arts.filter((a) => a.tier !== "sect" &&
      (a.kind === "sword" || a.kind === "lightness"))]);
  // 진영 공통 무공 전수는 교관급(사범·장로·문주·두목…)만 받는다 (코어 미러)
  const instructor = isMartialInstructor(npc);
  if (ctx.hubKind === "sect" && npc.role === "martial" && instructor)
    return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  if (ctx.hubKind === "magyo" && npc.role === "martial" && instructor)
    // 마교 문파 무공도 지정 스승만 전수한다 (코어 미러)
    return dedup([...basic, ...common("magyo"), ...common("sapa"),
      ...arts.filter((a) => a.tier === "sect" && a.sect === "magyo" &&
        isDesignatedTeacher(npc, a))]);
  if (ctx.hubKind === "border" && npc.role === "martial" && instructor) {
    // 접경 거점: 분타 교도·시장 연락책은 마교 공통 무공까지, 곤륜 순찰은
    // 정파 공통 무공까지 전수한다. 문파 대표 무공은 본거지·분타 접선만.
    const f = ctx.npcFaction || ctx.hubFaction;
    if (f === "magyo")
      return dedup([...basic, ...common("magyo"), ...common("sapa"), ...neutralCommon]);
    if (f === "jeongpa")
      return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  }
  if (ctx.hubKind === "sapa" && (npc.role === "sapa" || npc.role === "martial") && instructor)
    return dedup([...basic, ...common("sapa"), ...neutralCommon]);
  if ((job === "sapa" || job === "gambling_host" || job === "informant") &&
      npc.role === "sapa" && instructor)
    return dedup([...basic, ...common("sapa"), ...neutralCommon]);
  if (npc.role === "hero")
    return dedup([...basic, ...arts.filter((a) => a.tier !== "sect" &&
      (a.kind === "sword" || a.kind === "lightness"))]);
  return [];
}
export function teachCost(art, playerFaction, alreadyLearned, stage = 1, opts = {}) {
  if (opposingFactions(playerFaction, art.faction)) return null;
  // 정파·마교·혈교 자기 문파는 공헌(마교는 서열까지), 사파는 대가+신용 할인 (코어 미러)
  if (opts.ownSect && art.tier === "sect" &&
      (art.faction === "jeongpa" || art.faction === "magyo" || art.faction === "blood")) return 0;
  const difficulty = art.balance?.learnDifficulty ?? 3;
  const creditDiscount = art.faction === "sapa" || art.guestTeachable
    ? ((opts.credit || 0) >= 50 ? 0.3 : (opts.credit || 0) >= 35 ? 0.15 : 0) : 0;
  const discount = Math.min(0.9, Math.max(0, (opts.discount || 0) + creditDiscount));
  if (alreadyLearned) return Math.round(25 * stage * (1 - discount));
  const base = art.faction === playerFaction ? 60
    : art.faction === "neutral" || playerFaction === "nangin" ? 80 : 120;
  return Math.round(base * (0.5 + difficulty * 0.25) * (1 - discount));
}
export const TEACHER_GRUDGE_REFUSE = 10;
export function learnEligibility(art, ctx) {
  const no = { ok: true, stolen: false, permission: false, reason: "" };
  if (art.tier !== "sect" || !art.sect) return no;
  const prereqOk0 = !art.prereq || !!ctx.learned?.[art.prereq];
  if ((ctx.permissions || []).includes(art.id) && prereqOk0)
    return { ...no, permission: true };
  const isMember = ctx.sectId === art.sect;
  const rankOk = (ctx.rank || 0) >= (art.requiredRank || 0);
  const contributionOk = (art.faction !== "jeongpa" && art.faction !== "magyo" && art.faction !== "blood") ||
    typeof art.requiredContribution !== "number" ||
    (ctx.contribution || 0) >= art.requiredContribution;
  // 마교 서열 게이트, 사파 신용·원한은 스승 거래 게이트만 (코어 미러)
  const magyoRankOk = art.faction !== "magyo" ||
    typeof art.requiredMagyoRank !== "number" ||
    (ctx.magyoRank ?? 99) <= art.requiredMagyoRank;
  const creditOk = (art.faction !== "sapa" && !art.guestTeachable) || ctx.via !== "teacher" ||
    typeof art.requiredCredit !== "number" ||
    (ctx.credit || 0) >= art.requiredCredit;
  const grudgeOk = (art.faction !== "sapa" && !art.guestTeachable) || ctx.via !== "teacher" ||
    (ctx.teacherGrudge || 0) < TEACHER_GRUDGE_REFUSE;
  const prereqOk = !art.prereq || !!ctx.learned?.[art.prereq];
  if (isMember && rankOk && contributionOk && magyoRankOk && creditOk &&
      grudgeOk && prereqOk) return no;
  const stageName = art.sectStage ? SECT_STAGE_NAMES[art.sectStage] : "";
  const owner = sectDefById(art.sect)?.name || art.sectName || art.sect;
  const reason = !isMember
    ? `${art.name}은(는) ${owner}의 ${stageName} 무공이라 소속·전수 허락 없이는 정당하게 배울 수 없다`
    : !prereqOk
      ? `하위 단계 무공을 먼저 익혀야 한다`
      : !contributionOk
        ? `공헌이 부족하다 (${art.name} 전수는 공헌 ${art.requiredContribution} 이상, 현재 ${ctx.contribution || 0})`
      : !magyoRankOk
        ? `서열이 부족하다 (${art.name} 전수는 서열 ${art.requiredMagyoRank}위 이상, 현재 ${ctx.magyoRank ?? "-"}위 — 서열전에서 빼앗아 오르라)`
      : !creditOk
        ? `신용이 부족하다 (${art.name} 전수는 신용 ${art.requiredCredit} 이상, 현재 ${ctx.credit || 0} — 거래와 의뢰로 신용을 쌓으라)`
      : !grudgeOk
        ? `스승과의 원한이 풀리지 않았다 (원한 ${ctx.teacherGrudge} — 은원을 풀기 전에는 가르쳐 주지 않는다)`
      : `지위가 부족하다 (${stageName} 무공은 지위 ${art.requiredRank} 이상)`;
  if (ctx.via === "teacher" || ctx.via === "origin")
    return { ok: false, stolen: false, permission: false, reason };
  return { ok: true, stolen: true, permission: false, reason };
}
export const PERMISSION_STANDING = 50;
export const PERMISSION_CREDIT = 35;
export const PERMISSION_COST = 100;
export function permissionCost(art) {
  return art.guestTeachable
    ? PERMISSION_COST * (art.sectStage === "advanced" ? 3
      : art.sectStage === "mid" ? 2 : 1)
    : PERMISSION_COST;
}
export function permissionEligibility(art, ctx) {
  if (art.tier !== "sect" || (!art.guestTeachable && art.sectStage !== "intro"))
    return { ok: false, reason: "전수 허락은 문파 입문 무공에만 열린다" };
  if (art.guestTeachable) {
    if ((ctx.permissions || []).includes(art.id))
      return { ok: false, reason: "이미 전수 허락을 받았다" };
    if (ctx.sectGrudge >= 25)
      return { ok: false, reason: "이 세력과 원한이 깊어 허락하지 않는다" };
    if (art.prereq && !ctx.learned?.[art.prereq])
      return { ok: false, reason: "하위 단계 무공을 먼저 익혀야 한다" };
    if ((ctx.credit || 0) < (art.requiredCredit || PERMISSION_CREDIT))
      return { ok: false,
        reason: `신용 ${art.requiredCredit || PERMISSION_CREDIT} 이상이어야 객원 전수를 허락한다 (현재 ${ctx.credit || 0})` };
    if (ctx.standing <= -35)
      return { ok: false, reason: "악명이 자자해 객원으로 들일 수 없다" };
    return { ok: true, reason: "" };
  }
  if (ctx.sectId === art.sect)
    return { ok: false, reason: "이미 이 문파의 일원이다" };
  if ((ctx.permissions || []).includes(art.id))
    return { ok: false, reason: "이미 전수 허락을 받았다" };
  if (opposingFactions(ctx.playerFaction, art.faction))
    return { ok: false, reason: "원수 진영에게는 허락하지 않는다" };
  if (ctx.playerFaction !== "nangin" && ctx.playerFaction !== art.faction)
    return { ok: false, reason: "다른 진영 소속에게는 허락하지 않는다" };
  if (ctx.sectGrudge >= 25)
    return { ok: false, reason: "이 문파와 원한이 깊어 허락하지 않는다" };
  // 허락 잣대: 정파 평판, 사파 신용, 마교는 낮은 평판 (코어 미러)
  if (art.faction === "sapa" && (ctx.credit || 0) < PERMISSION_CREDIT)
    return { ok: false,
      reason: `신용 ${PERMISSION_CREDIT} 이상이어야 전수 허락을 청할 수 있다 (현재 ${ctx.credit || 0})` };
  if (art.faction === "magyo" && ctx.standing > 10)
    return { ok: false,
      reason: "협객의 이름이 높은 자에게는 마공 전수를 허락하지 않는다 (평판 +10 이하 필요)" };
  if (art.faction === "blood" && ctx.standing > -10)
    return { ok: false,
      reason: "혈교는 악명 높은 자만 받는다 — 평판 +10 이하여야 전수 허락을 청할 수 있다" };
  if (art.faction === "jeongpa" && ctx.standing < PERMISSION_STANDING)
    return { ok: false,
      reason: `평판 +${PERMISSION_STANDING} 이상이어야 전수 허락을 청할 수 있다` };
  return { ok: true, reason: "" };
}
export function exposureConsequence(art, ctx) {
  const stage = art.sectStage || "intro";
  const base = stage === "advanced" ? { grudge: 55, standing: 15 }
    : stage === "mid" ? { grudge: 35, standing: 10 }
    : { grudge: 20, standing: 5 };
  const ownSect = !!ctx.playerSectId && ctx.playerSectId === art.sect;
  const otherSect = !!ctx.playerSectId && ctx.playerSectId !== art.sect;
  const sev = tabooSeverity(art);
  const sectGrudge = (ownSect ? Math.floor(base.grudge / 2) : base.grudge) +
    sev * 10;
  return {
    sectGrudge,
    factionGrudge: ownSect ? sev * 3
      : Math.floor(base.grudge / 3) + sev * 3,
    standingLoss: Math.max(art.faction === "jeongpa" ? base.standing : 0,
      sev * 5),
    creditLoss: art.faction === "sapa" || art.guestTeachable ? base.standing : 0,
    expel: otherSect || (ownSect && stage === "advanced"),
    pursuit: !ownSect && sectGrudge >= 25,
    heat: Math.floor(base.grudge / 4) + sev * 5,
    ledgerGrudge: Math.floor(base.grudge / 3) + sev * 5,
    rumor: true,
    traceGain: sev * 4,
  };
}
export const TABOO_WITNESS_COOLDOWN_MIN = 1440;
export function tabooWitnessConsequence(art, ctx) {
  const none = { standingLoss: 0, creditLoss: 0, jeongpaGrudge: 0, heat: 0,
    ledgerGrudge: 0, rumor: false, traceGain: 0, exempt: true };
  const sev = tabooSeverity(art);
  if (!sev) return none;
  const atHome = !!art.sect && ctx.hubSectId === art.sect &&
    ctx.playerSectId === art.sect;
  const demonAtHome = art.taboo === "demon" &&
    ctx.playerFaction === "magyo" && ctx.hubFaction === "magyo";
  if (atHome || demonAtHome) return none;
  const seen = Math.min(4, Math.max(0, ctx.seenCount || 0));
  const mult = 1 + seen * 0.5;
  const sapaAlley = ctx.hubFaction === "sapa" && art.taboo !== "demon";
  const standingBase = sapaAlley ? sev : sev * (art.taboo === "poison" ? 3 : 4);
  return {
    standingLoss: Math.round(standingBase * mult),
    creditLoss: sapaAlley ? 0 : sev,
    jeongpaGrudge: Math.round(sev * (art.taboo === "demon" ? 6 : 4) * mult),
    heat: Math.round(sev * 5 * mult),
    ledgerGrudge: Math.round(sev * 5 * mult),
    rumor: true,
    traceGain: sev * 3,
    exempt: false,
  };
}

export function sanitizeMartial(raw, validIds) {
  const out = emptyMartial();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const defs = validIds ? [...validIds].filter(
    (v) => typeof v === "object" && v !== null) : [];
  const valid = validIds ? new Set([...validIds].map(
    (v) => typeof v === "string" ? v : v.id)) : null;
  if (typeof raw.learned === "object" && raw.learned !== null &&
      !Array.isArray(raw.learned)) {
    for (const [id, entry] of Object.entries(raw.learned)) {
      if (valid && !valid.has(id)) continue;
      if (typeof entry !== "object" || entry === null) continue;
      if (typeof entry.xp !== "number" || !Number.isFinite(entry.xp)) continue;
      const clean = {
        xp: Math.min(MAX_XP, Math.max(0, entry.xp)),
        source: typeof entry.source === "string" ? entry.source : undefined,
      };
      if (entry.stolen === true) clean.stolen = true;
      if (entry.permission === true) clean.permission = true;
      if (entry.exposed === true) clean.exposed = true;
      if (typeof entry.tabooTrace === "number" &&
          Number.isFinite(entry.tabooTrace) && entry.tabooTrace > 0)
        clean.tabooTrace = Math.min(100, entry.tabooTrace);
      if (typeof entry.tabooKind === "string" &&
          TABOO_KINDS.includes(entry.tabooKind))
        clean.tabooKind = entry.tabooKind;
      if (typeof entry.tabooSeen === "number" &&
          Number.isFinite(entry.tabooSeen) && entry.tabooSeen > 0)
        clean.tabooSeen = Math.floor(entry.tabooSeen);
      if (typeof entry.tabooSeenAt === "number" &&
          Number.isFinite(entry.tabooSeenAt) && entry.tabooSeenAt >= 0)
        clean.tabooSeenAt = entry.tabooSeenAt;
      out.learned[id] = clean;
    }
  }
  if (typeof raw.focus === "string" && out.learned[raw.focus]) out.focus = raw.focus;
  else out.focus = Object.keys(out.learned)[0] || null;
  if (typeof raw.teacherCd === "object" && raw.teacherCd !== null &&
      !Array.isArray(raw.teacherCd)) {
    for (const [id, until] of Object.entries(raw.teacherCd))
      if (typeof until === "number" && Number.isFinite(until))
        out.teacherCd[id] = until;
  }
  if (typeof raw.libraryCd === "object" && raw.libraryCd !== null &&
      !Array.isArray(raw.libraryCd)) {
    for (const [key, until] of Object.entries(raw.libraryCd))
      if (key && typeof until === "number" && Number.isFinite(until) &&
          until >= 0)
        out.libraryCd[key] = until;
  }
  if (Array.isArray(raw.permissions))
    out.permissions = [...new Set(raw.permissions.filter(
      (id) => typeof id === "string" && (!valid || valid.has(id))))];
  // 운용 슬롯: 새 세이브는 선택 유지, 구세이브는 강한 무공 3개 자동 선택
  out.active = Array.isArray(raw.active)
    ? (normalizeActive(out.learned,
        raw.active.filter((id) => typeof id === "string")) || [])
    : autoActiveArts(out.learned, defs.length ? defs : undefined, out.focus);
  return out;
}

// ---------- 게임 상태 연동 ----------
export const martialState = () => {
  const st = (S.martial ||= emptyMartial());
  st.libraryCd ||= {};
  return st;
};
export const learnedEntry = (artId) => martialState().learned[artId] || null;
export const currentBonuses = () => {
  const st = martialState();
  return martialBonuses(st.learned, martialArtDefs(), st.active || []);
};
export const activeArtIds = () =>
  normalizeActive(martialState().learned, martialState().active || []) || [];
export const attackBonus = () => currentBonuses().attack;
export const maxEnergyOf = () => S.player.maxEnergy || 100;

/** 무공 보너스를 플레이어 수치에 반영한다 (습득·경지 상승·로드·새 게임 시). */
export function refreshMartialStats() {
  const p = S.player, b = currentBonuses();
  p.maxHp = 100 + b.maxHp;
  p.attackBonus = b.attack; // behavior.js 전력 판정이 순환 import 없이 읽는다
  const st = martialState(), active = st.active || [];
  p.attackSpeedFactor = combatSpeedFactor(st.learned, martialArtDefs(), active);
  p.dashCostFactor = dashCostFactor(st.learned, martialArtDefs(), active);
  const dir = directionFactors(st.learned, martialArtDefs(), 1, active);
  p.defenseFactor = dir.defenseFactor; // 방어 방향: 받는 피해 감소
  p.hiddenFactor = dir.hiddenFactor;   // 독·암기 방향: 투척 피해 증가
  p.maxEnergy = 100 + b.maxEnergy;
  p.energyRegenBonus = b.energyRegen;
  p.energy = Math.min(p.maxEnergy, p.energy);
  // 로드맵 24절: 내공(qi) 상한·회복은 내공 계열 무공(energyRegen) 성장과 연동 — 런타임 계산(무공 데이터 스키마 불변)
  p.maxQi = qiMaxFromRegen(b.energyRegen);
  p.qiRegenBonus = b.energyRegen;
  p.qi = Math.min(p.maxQi, p.qi ?? p.maxQi);
  p.hp = Math.min(effMaxHp(), p.hp);
  return b;
}
export function resetMartial() {
  S.martial = emptyMartial();
  S.player.weaponBuffUntil = 0;
  refreshMartialStats();
}
export function setFocus(artId) {
  if (!learnedEntry(artId)) return false;
  martialState().focus = artId;
  const art = martialArtById(artId);
  toast(`${art.icon} 운기조식 수련 무공을 ${art.name}(으)로 정했다`, 2600);
  return true;
}

/**
 * 상세 패널 빌드 교체: 운용 켜기/끄기. 가득 차면 needsReplace를 돌려주고
 * UI가 바꿀 무공을 고르게 한다. 수치가 바로 다시 반영된다.
 */
export function toggleActive(artId) {
  const res = toggleActiveArt(martialState(), artId);
  S.martial = res.state;
  if (res.ok) {
    refreshMartialStats();
    const art = martialArtById(artId);
    toast(isActiveArt(S.martial, artId)
      ? `${art.icon} ${art.name} 운용 시작 (${activeArtIds().length}/${MAX_ACTIVE_ARTS}) — ${DIRECTION_EFFECT_TEXT[art.direction]}`
      : `${art.icon} ${art.name} 운용을 뺐다. 지금은 효과가 나지 않는다`, 3000);
  }
  return res;
}
export function replaceActive(outId, inId) {
  const res = replaceActiveArt(martialState(), outId, inId);
  S.martial = res.state;
  if (res.ok) {
    refreshMartialStats();
    const out = martialArtById(outId), inn = martialArtById(inId);
    toast(`${inn.icon} ${inn.name} 운용 시작, ${out.name}은(는) 뺐다 — ${DIRECTION_EFFECT_TEXT[inn.direction]}`, 3400);
  }
  return res;
}

/**
 * 숙련도 적용 + 알림. 주화입마 판정은 호출자가 method와 함께 넘긴다.
 * 반환: gainMartialXp 결과 또는 null (이미 극의라 더 오르지 않음).
 */
export function applyMartialGain(artId, baseAmount, method, source, opts = {}) {
  const art = martialArtById(artId);
  if (!art) return null;
  const prev = learnedEntry(artId);
  if (prev && prev.xp >= MAX_XP) return null;
  let amount = baseAmount * trainingMultiplier(S.faction, art, method);
  // 주화입마: 무리한 수련의 대가. 숙련은 절반만 오르고 내상을 입는다.
  // 금기 흔적이 깊을수록 확률과 내상이 함께 커진다 (몸이 기억한다).
  const traceBefore = prev?.tabooTrace || 0;
  const risk = deviationRisk(S.faction, art, method, traceBefore);
  let deviated = false;
  if (risk > 0 && Math.random() < risk) {
    deviated = true;
    amount *= 0.5;
    const p = S.player;
    p.hp = Math.max(1, p.hp - 15 - Math.floor(traceBefore / 25) * 5);
    p.injuryT = Math.max(p.injuryT, 25 + Math.min(50, traceBefore / 2));
    p.meditating = false;
  }
  const res = gainMartialXp(martialState(), artId, amount, source, opts);
  S.martial = res.state;
  // 금기 무공은 익히고 쓸수록 몸에 흔적이 남는다 (세이브·목격 인식·대사 연동)
  const entry = learnedEntry(artId);
  if (entry && art.taboo) {
    entry.tabooKind = art.taboo;
    entry.tabooTrace = Math.min(100, (entry.tabooTrace || 0) +
      tabooTraceGain(art, method, res.learnedNew) + (deviated ? 10 : 0));
  }
  refreshMartialStats();
  if (deviated)
    toast(`🩸 주화입마! 기혈이 뒤틀렸다. 내상과 함께 ${art.name} 숙련은 절반만 올랐다` +
      `${art.taboo ? ` · 몸 흔적 ${tabooTraceStage(entry?.tabooTrace || 0)}` : ""}`, 4200);
  if (res.learnedNew) {
    toast(res.activated
      ? `${art.icon} ${art.name}을(를) 익히고 바로 운용한다 (${activeArtIds().length}/${MAX_ACTIVE_ARTS}) — ${bonusText(art.bonusPerStage, 1)}`
      : `${art.icon} ${art.name}을(를) 익혔다! 운용 슬롯 ${MAX_ACTIVE_ARTS}개가 가득 차 아직 효과는 없다. ☰ 무공에서 바꿔 운용하자`, 5200);
    if (opts.stolen)
      toast(`⚠ ${art.name}은(는) 훔쳐 배운 무공이다. 주인 문파 사람 앞에서 쓰면 발각되어 원한·추격·파문이 따른다`, 5600);
    if (art.taboo)
      toast(`☠ ${art.name}은(는) 금기 ${TABOO_NAMES[art.taboo]}이다. 쓸수록 몸에 흔적이 남고, 무인 목격자 앞에서는 평판·원한·소문이 따른다`, 5600);
  }
  else if (res.stageUp)
    toast(`${art.icon} ${art.name} 경지가 ${STAGE_NAMES[res.stage - 1]}(으)로 올랐다! ${bonusText(art.bonusPerStage, res.stage)}${isActiveArt(S.martial, artId) ? " (운용 중)" : " (슬롯 밖이라 지금은 효과 없음)"}`, 4600);
  return res;
}

/** 실전 적중/경공 대시 수련: 운용 중인 무공만 숙련이 오른다 (슬롯 밖은 운기로). */
export function trainByAction(method) {
  const base = method === "combat" ? 3 : method === "dash" ? 2 : 0;
  if (!base || S.player.downed) return;
  for (const art of martialArtDefs()) {
    if (!isActiveArt(martialState(), art.id) ||
        !trainsByMethod(art, method)) continue;
    applyMartialGain(art.id, base, method, method);
  }
  checkStolenExposure();
  checkTabooExposure(method);
}
/** 지금 쓸 초식 계획 (운용 무공·무장 상태 반영). */
export function currentTechniquePlan(armed) {
  const plan = chooseTechnique(martialState(), martialArtDefs(),
    { armed: !!armed });
  if (!plan) return null;
  const art = martialArtById(plan.artId);
  return {
    ...plan,
    artName: art?.name || plan.artId,
    cooldown: plan.cooldownSec,
    push: plan.knockback,
    poisonDuration: plan.poisonSec,
    guardDuration: plan.guardSec,
    dashDuration: plan.dashSec,
    requiresWeapon: plan.requiresArmed,
  };
}
/** 초식 사용 수련 + 훔친 무공·금기 발각 검사 (방어·경공 초식 포함). */
export function trainTechnique(plan) {
  if (!plan || S.player.downed) return null;
  const res = applyMartialGain(plan.artId, plan.trainXp, "combat", "technique");
  checkStolenExposure(plan.artId);
  checkTabooExposure("combat", plan.artId);
  return res;
}
/**
 * 훔쳐 배운 문파 무공 사용 발각: 주인 문파 본거지나 내 문파 본거지에서
 * 무인 목격자(20m 안) 앞에서 쓰면 드러난다. 대가는 코어
 * exposureConsequence 규칙 — 주인 문파 원한(추격 구간), 평판/신용,
 * 다른 문파 소속이면 파문. 한 번 발각되면 같은 무공으로 다시 치르지 않는다.
 */
export function checkStolenExposure(onlyArtId = null) {
  const st = martialState(), here = sectHere(), p = S.player;
  if (!here || S.wilderness) return false;
  const witnesses = (S.npcs || []).filter((n) => n.active && !n.dead && !n.downed &&
    ["martial", "hero", "sapa"].includes(n.role) &&
    n.pos.distanceTo(p.pos) < 20);
  if (!witnesses.length) return false;
  for (const art of martialArtDefs()) {
    if (onlyArtId && art.id !== onlyArtId) continue;
    const entry = st.learned[art.id];
    // 슬롯 밖 무공은 쓰지 않은 것으로 본다 — 운용해야 발각된다
    if (!entry?.stolen || entry.exposed || art.tier !== "sect" ||
        !isActiveArt(st, art.id)) continue;
    const ownSectId = affiliation().sectId;
    if (here.id !== art.sect && here.id !== ownSectId) continue;
    entry.exposed = true;
    const owner = sectDefById(art.sect);
    const cons = exposureConsequence(art, { playerSectId: ownSectId });
    if (owner) S.sectGrudges[owner.homeHubId] =
      (S.sectGrudges[owner.homeHubId] || 0) + cons.sectGrudge;
    if (cons.factionGrudge && art.faction !== "neutral")
      S.factionGrudges[art.faction] =
        (S.factionGrudges[art.faction] || 0) + cons.factionGrudge;
    if (cons.standingLoss) p.standing = clampStanding(p.standing - cons.standingLoss);
    if (cons.creditLoss) p.credit = Math.max(0, p.credit - cons.creditLoss);
    // 세계가 기억한다: 목격자 소문 기억 + 은원 장부 + 관아 주목도
    p.heat = (p.heat || 0) + cons.heat;
    const eventId = `evt_taboo_${++S.eventSeq}`;
    for (const n of witnesses) {
      if (!n.memories.includes(eventId)) n.memories.push(eventId);
      n.disposition = Math.max(-100, (n.disposition ?? 20) - 10);
    }
    addLedger(witnesses[0].id, "player", "grudge", cons.ledgerGrudge,
      `훔쳐 배운 ${art.name} 발각`);
    if (art.taboo) {
      entry.tabooKind = art.taboo;
      entry.tabooTrace = Math.min(100, (entry.tabooTrace || 0) + cons.traceGain);
      entry.tabooSeen = (entry.tabooSeen || 0) + 1;
      entry.tabooSeenAt = S.gameMin;
      noteTabooWitness(); // 반복 목격이면 정파 토벌대 소집으로 이어진다
    }
    toast(`⚠ 훔쳐 배운 ${art.name}이(가) 발각됐다! ${owner ? owner.name : art.sect} 원한 +${cons.sectGrudge}` +
      `${cons.pursuit ? " — 주인 문파의 추격·적대가 시작된다" : ""}` +
      `${cons.standingLoss ? ` · 평판 -${cons.standingLoss}` : ""}` +
      `${cons.creditLoss ? ` · 신용 -${cons.creditLoss}` : ""}` +
      ` · 소문이 퍼지기 시작한다`, 6200);
    if (cons.expel) leaveCurrentSect(true); // 파문 (소속 문파 원한 추가)
    return true;
  }
  return false;
}
/**
 * 금기 무공 목격: 정당하게 배웠어도 무인·협객·관졸 목격자 앞에서 쓰면
 * 평판·정파 원한·주목도·은원·소문이 남는다 (코어 tabooWitnessConsequence).
 * 자기 본거지 안(교내 마공·당가 독공)은 정당해 대가가 없고, 같은 무공
 * 목격 대가는 하루 쿨다운이 있다 (흔적은 쿨다운과 무관하게 쌓인다).
 * 흔적이 선명할수록 인식 범위가 넓어진다.
 */
export function checkTabooExposure(method = "combat", onlyArtId = null) {
  const st = martialState(), p = S.player;
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  const here = S.wilderness ? null : sectHere();
  for (const art of martialArtDefs()) {
    if (onlyArtId && art.id !== onlyArtId) continue;
    const entry = st.learned[art.id];
    if (!entry || !art.taboo) continue;
    if (onlyArtId) {
      if (!isActiveArt(st, art.id)) continue;
    } else if (method === "combat" || method === "dash") {
      if (!isActiveArt(st, art.id) || !trainsByMethod(art, method)) continue;
    } else if (method === "meditation" && st.focus !== art.id) continue;
    if (entry.tabooSeenAt !== undefined &&
        S.gameMin - entry.tabooSeenAt < TABOO_WITNESS_COOLDOWN_MIN) continue;
    const range = tabooWitnessRange(entry.tabooTrace || 0) *
      (p.disguised ? 0.6 : 1);
    const witnesses = (S.npcs || []).filter((n) => n.active && !n.dead &&
      !n.downed && (["martial", "hero"].includes(n.role) ||
        ["patrol", "officer", "ally_master"].includes(n.job)) &&
      n.pos.distanceTo(p.pos) < range);
    if (!witnesses.length) continue;
    const cons = tabooWitnessConsequence(art, {
      playerFaction: S.faction, playerSectId: affiliation().sectId,
      hubFaction: S.wilderness ? "neutral" : loc?.faction,
      hubSectId: here?.id || null, seenCount: entry.tabooSeen || 0,
    });
    if (cons.exempt) continue;
    entry.tabooKind = art.taboo;
    entry.tabooSeen = (entry.tabooSeen || 0) + 1;
    entry.tabooSeenAt = S.gameMin;
    entry.tabooTrace = Math.min(100, (entry.tabooTrace || 0) + cons.traceGain);
    if (cons.standingLoss) p.standing = clampStanding(p.standing - cons.standingLoss);
    if (cons.creditLoss) p.credit = Math.max(0, p.credit - cons.creditLoss);
    S.factionGrudges.jeongpa = (S.factionGrudges.jeongpa || 0) + cons.jeongpaGrudge;
    p.heat = (p.heat || 0) + cons.heat;
    const eventId = `evt_taboo_${++S.eventSeq}`;
    for (const n of witnesses) {
      if (!n.memories.includes(eventId)) n.memories.push(eventId);
      n.disposition = Math.max(-100, (n.disposition ?? 20) - 8);
    }
    addLedger(witnesses[0].id, "player", "grudge", cons.ledgerGrudge,
      `금기 ${TABOO_NAMES[art.taboo]} ${art.name} 목격`);
    noteTabooWitness(); // 소문이 굳으면 예고 뒤 정파 토벌대가 온다
    toast(`☠ 금기 ${TABOO_NAMES[art.taboo]} ${art.name} 사용이 목격됐다! 평판 -${cons.standingLoss}` +
      ` · 정파 원한 +${cons.jeongpaGrudge} · 소문이 퍼지기 시작한다` +
      `${entry.tabooSeen > 1 ? ` (목격 ${entry.tabooSeen}번째 — 소문이 굳고 있다)` : ""}`, 6200);
    return true;
  }
  return false;
}
let meditationXpChunk = 0; // 운기 숙련 누적 (5초마다 적용, 주화입마 판정 단위)
/** 운기조식 수련 (sim 틱에서 호출): 지정 무공 숙련이 초당 오른다. */
export function martialMeditationTick(dt) {
  const p = S.player;
  if (!p.meditating || p.downed) return;
  const focus = martialState().focus;
  if (!focus || !learnedEntry(focus)) return;
  const art = martialArtById(focus);
  if (!art || learnedEntry(focus).xp >= MAX_XP) return;
  // 판정 단위를 모아 주화입마 확률이 틱 수에 비례해 폭주하지 않게 한다
  meditationXpChunk += dt; // 초당 숙련 1 기준
  if (meditationXpChunk < 5) return; // 5초 단위로 끊어 적용 (주화입마 판정 단위)
  const amount = meditationXpChunk;
  meditationXpChunk = 0;
  applyMartialGain(focus, amount, "meditation", "meditation");
  if (art.taboo) checkTabooExposure("meditation");
  else {
    // 바른 운기는 금기 흔적을 천천히 씻는다 (완전히 지우는 길은 아니다)
    for (const e of Object.values(martialState().learned))
      if (e.tabooTrace > 0) e.tabooTrace = Math.max(0, e.tabooTrace - 0.2);
  }
}

/** 비급 아이템 사용: 새로 익히거나 숙련 +40. 극의면 소모하지 않는다. */
export function learnFromManual(itemId) {
  const item = itemDefById(itemId), p = S.player;
  const artId = item?.effect?.manual;
  const art = artId ? martialArtById(artId) : null;
  if (!item || !art) return false;
  if (p.downed) { toast("행동불능 상태에서는 비급을 읽을 수 없다"); return false; }
  if (!itemCount(S.inventory || {}, itemId)) {
    toast(`${item.name}이(가) 소지품에 없다`); return false;
  }
  const prev = learnedEntry(artId);
  if (prev && prev.xp >= MAX_XP) {
    toast(`${art.icon} ${art.name}은(는) 이미 극의다. 비급은 아껴 두자`, 3000);
    return false;
  }
  S.inventory = removeItem(S.inventory, itemId);
  p.meditating = false;
  // 문파 비급: 소속·지위·하위 단계·전수 허락이 없으면 훔쳐 배운 것이 된다
  const elig = prev ? { stolen: false, permission: false }
    : learnEligibility(art, { ...learnContextHere(null), via: "manual" });
  const res = applyMartialGain(artId, prev ? MANUAL_XP : 0, "manual", "manual",
    { stolen: elig.stolen, permission: elig.permission });
  if (prev && res && !res.stageUp)
    toast(`${item.icon} ${item.name}을(를) 다시 읽었다. ${art.name} 숙련 +${Math.round(res.gained)} (${stageName(learnedEntry(artId).xp)})`, 3600);
  return true;
}

/** 기연: 동굴에서 비급 아이템을 얻는다 (아직 못 익힌 무공 우선, 결정적 선택). */
export function grantFortuneManual(seedText) {
  // 동굴 기연 비급은 강호·기연 무공만 (문파 비급은 전당포·암시장의 훔친 비급 경로)
  const arts = martialArtDefs().filter((a) => a.tier !== "sect");
  if (!arts.length) return null;
  const unlearned = arts.filter((a) => !learnedEntry(a.id));
  const pool = unlearned.length ? unlearned : arts;
  let hash = 0;
  for (const ch of String(seedText || "fortune")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const art = pool[hash % pool.length];
  return grantItem(art.manualItem, 1) ? art : null;
}
/** 기연: 은거 고수가 직접 전수한다 (못 익힌 무공 우선, 다 알면 숙련). */
export function learnFromFortuneMaster(seedText) {
  // 은거 고수는 강호·기연 무공만 전수한다 (남의 문파 절기 제외)
  const arts = martialArtDefs().filter((a) => a.tier !== "sect");
  if (!arts.length) return null;
  const unlearned = arts.filter((a) => !learnedEntry(a.id));
  let hash = 0;
  for (const ch of String(seedText || "master")) hash = (hash * 37 + ch.charCodeAt(0)) >>> 0;
  if (unlearned.length) {
    const art = unlearned[hash % unlearned.length];
    applyMartialGain(art.id, 0, "fortune", "fortune");
    return art;
  }
  const focus = martialState().focus || arts[hash % arts.length].id;
  applyMartialGain(focus, FORTUNE_XP, "fortune", "fortune");
  return martialArtById(focus);
}

// ---------- 스승 전수 메뉴 재료 (actions.js가 메뉴로 만든다) ----------
/** 현재 상태로 만든 습득 자격 컨텍스트 (신용·서열·스승 원한 포함). */
export function learnContextHere(npc) {
  const grudge = npc ? (S.ledger || []).find((e) =>
    e.subject === npc.id && e.target === "player" &&
    e.kind === "grudge" && !e.settled) : null;
  return {
    sectId: affiliation().sectId, rank: currentRank(),
    contribution: affiliation().contribution || 0,
    credit: S.player.credit || 0,
    magyoRank: S.magyo?.playerRank ?? 24, // 신입 서열 (magyo.js MAGYO_START_RANK)
    teacherGrudge: grudge ? grudge.amount : 0,
    learned: martialState().learned,
    permissions: martialState().permissions || [],
  };
}
// ---------- NPC 무공 성장 런타임 ----------
/**
 * NPC 성장 상태를 지연 초기화/갱신한다. characters.js를 건드리지 않고
 * 시뮬레이션·전투·저장 시점에 여기서 최대 체력 보너스를 반영한다.
 * 저장된 hpBonus/baseMaxHp로 재로드 때 중복 회복되지 않게 하고, 스승·
 * 서열 상대처럼 외부 코드가 최대 체력을 기준값으로 되돌린 경우도 맞춘다.
 */
export function ensureNpcMartialGrowth(npc) {
  if (!npc || !npc.id) return null;
  const job = npc.job || inferNpcJob(npc.name, npc.role);
  const magyoRung = typeof npc.magyoRank === "number" ? npc.magyoRank
    : typeof npc.magyoRung === "number" ? npc.magyoRung : null;
  const profile = npcMartialProfile({
    id: npc.id, name: npc.name, role: npc.role, job,
    faction: npc.faction || npcFaction(npc),
    isElder: !!npc.isElder, magyoRung,
  });
  const profileKey = `${npc.id}|${npc.name}|${npc.role}|${job}|` +
    `${npc.isElder ? 1 : 0}|${magyoRung ?? ""}`;
  const existing = npc.martialGrowth;
  if (existing && existing.profileKey === profileKey) {
    const expected = existing.baseMaxHp + existing.hpBonus;
    if (npc.maxHp !== expected) {
      if (npc.maxHp === existing.baseMaxHp) {
        npc.maxHp = expected;
        if (!npc.dead && npc.hp >= existing.baseMaxHp) npc.hp = expected;
        else if (!npc.dead) npc.hp = Math.min(expected, npc.hp);
      } else {
        existing.baseMaxHp = Math.max(1,
          Math.round(npc.maxHp - existing.hpBonus));
        npc.maxHp = existing.baseMaxHp + existing.hpBonus;
        if (!npc.dead) npc.hp = Math.min(npc.maxHp, npc.hp);
      }
    }
    existing.xp = advanceNpcMartialXp(profile, existing.xp,
      existing.lastGameMin, S.gameMin);
    existing.lastGameMin = Math.max(existing.lastGameMin, S.gameMin);
    const effects = npcMartialEffects(profile, existing.xp);
    const delta = effects.hpBonus - existing.hpBonus;
    if (delta) {
      npc.maxHp += delta;
      if (!npc.dead && delta > 0 && !npc.downed)
        npc.hp = Math.min(npc.maxHp, npc.hp + delta);
      else if (!npc.dead) npc.hp = Math.min(npc.maxHp, npc.hp);
      existing.hpBonus = effects.hpBonus;
    }
    Object.assign(existing, effects, { profile, tier: profile.tier });
    return existing;
  }
  const saved = sanitizeNpcMartial(S.npcPersist?.[npc.id]?.martial,
    profile, S.gameMin);
  const prev = existing || saved;
  const xp = prev
    ? advanceNpcMartialXp(profile, prev.xp, prev.lastGameMin, S.gameMin)
    : initialNpcMartialXp(profile, S.gameMin);
  const effects = npcMartialEffects(profile, xp);
  const prevBonus = prev?.hpBonus || 0;
  const prevBase = prev?.baseMaxHp || 0;
  let baseMaxHp;
  if (prevBase > 0 && npc.maxHp > prevBase + prevBonus)
    baseMaxHp = npc.maxHp - effects.hpBonus; // 외부에서 더 강한 기준값으로 교체됨
  else if (prevBase > 0) baseMaxHp = prevBase;
  else baseMaxHp = npc.maxHp || 55;
  baseMaxHp = Math.max(1, Math.round(baseMaxHp));
  const newMaxHp = baseMaxHp + effects.hpBonus;
  if (npc.dead) {
    npc.hp = Math.min(npc.hp, 0);
  } else if (npc.hp >= baseMaxHp) {
    npc.hp = newMaxHp; // 만피/기준값으로 되돌린 상태는 성장 최대치까지
  } else if (prev && !npc.downed && npc.hp > 0) {
    npc.hp = Math.min(newMaxHp,
      npc.hp + Math.max(0, effects.hpBonus - prevBonus));
  } else {
    npc.hp = Math.min(newMaxHp, npc.hp); // 처음 볼 때 다친 NPC를 회복시키지 않음
  }
  npc.maxHp = newMaxHp;
  npc.martialGrowth = {
    profileKey, profile, tier: profile.tier, xp,
    lastGameMin: S.gameMin, hpBonus: effects.hpBonus, baseMaxHp,
    ...effects,
  };
  return npc.martialGrowth;
}
export function ensureAllNpcMartialGrowth(list = S.npcs) {
  for (const npc of list || []) ensureNpcMartialGrowth(npc);
}
/** npcPersist 저장 레코드 (기억·관계·체력·생사 + 무공 성장). */
export function npcPersistRecord(npc) {
  const growth = ensureNpcMartialGrowth(npc);
  return {
    memories: [...(npc.memories || [])],
    disposition: npc.disposition,
    hp: npc.hp,
    dead: npc.dead,
    ...(growth ? { martial: {
      xp: growth.xp, lastGameMin: growth.lastGameMin,
      hpBonus: growth.hpBonus, baseMaxHp: growth.baseMaxHp,
    } } : {}),
  };
}
/** 전투를 겪은 NPC는 조금 더 자란다 (상한 유지). */
export function gainNpcCombatGrowth(npc, amount = 0.3) {
  const growth = ensureNpcMartialGrowth(npc);
  if (!growth || npc.dead || npc.downed) return growth;
  const next = gainNpcMartialXp(growth.profile, growth, amount, S.gameMin);
  growth.xp = next.xp;
  growth.lastGameMin = next.lastGameMin;
  return ensureNpcMartialGrowth(npc);
}
/** 성장 반영 전투 수치: 기본 속도와 피해에 보너스를 얹는다. */
export function npcCombatStats(npc, baseSpeed, baseDamage) {
  const growth = ensureNpcMartialGrowth(npc);
  return {
    speed: baseSpeed * (growth?.speedFactor || 1),
    damage: baseDamage + (growth?.damageBonus || 0),
    cooldownFactor: growth?.attackCooldownFactor || 1,
    growth,
  };
}

// ---------- 장서각·비급각 건물 상호작용 ----------
/** 플레이어가 실제로 들어간 장서·비급 건물 (밖에서는 열리지 않는다). */
export function currentLibraryBuilding() {
  if (S.wilderness) return null;
  const p = S.player, arts = martialArtDefs();
  const found = (S.openBuildings || [])
    .map((building) => ({
      building,
      kind: classifyLibrarySign(building.sign),
      sectId: sectForLibraryHub(S.locationId, arts),
    }))
    .filter(({ building, kind, sectId }) => kind && sectId &&
      p.pos.x > building.minX && p.pos.x < building.maxX &&
      p.pos.z > building.minZ && p.pos.z < building.maxZ &&
      p.pos.y < (building.baseY || 0) + 2.8)
    .sort((a, b) =>
      Math.hypot(a.building.x - p.pos.x, a.building.z - p.pos.z) -
      Math.hypot(b.building.x - p.pos.x, b.building.z - p.pos.z))[0];
  return found || null;
}
function formalLibraryRead(info) {
  const st = martialState();
  const learnedSect = libraryArts(martialArtDefs(), info.sectId, "vault")
    .concat(libraryArts(martialArtDefs(), info.sectId, "archive"))
    .filter((art, i, arr) => arr.findIndex((a) => a.id === art.id) === i &&
      st.learned[art.id]);
  const focus = learnedSect.find((art) => art.id === st.focus);
  const art = focus || [...learnedSect].sort((a, b) =>
    (st.learned[b.id]?.xp || 0) - (st.learned[a.id]?.xp || 0))[0];
  if (!art) {
    toast("📚 아직 이 문파 무공을 익히지 않아 열람으로 숙련을 올릴 수 없다", 3600);
    return false;
  }
  const key = `sect_library_${S.locationId}`;
  if (S.gameMin < (st.teacherCd[key] || 0)) {
    toast("📚 오늘 서가 열람은 이미 했다. 내일 다시 오자", 3400);
    return false;
  }
  st.teacherCd[key] = S.gameMin + 1440; // 장서각지기 열람과 같은 쿨다운 공유
  const res = applyMartialGain(art.id, 15, "manual", "sect_library");
  if (res && !res.stageUp)
    toast(`📚 ${info.building.sign}에서 ${art.name} 기록을 열람했다. 숙련 +${Math.round(res.gained)}`, 3800);
  return true;
}
function stealLibraryManual(info, art) {
  const current = currentLibraryBuilding();
  if (!current || current.building.sign !== info.building.sign ||
      current.sectId !== info.sectId || current.kind !== info.kind) {
    toast("📚 서가 앞에 서 있어야 비급을 꺼낼 수 있다", 3200);
    return false;
  }
  const access = libraryAccess(art, learnContextHere(null));
  if (access.mode !== "steal") {
    toast(`📚 ${art.name}: ${access.reason}`, 4600);
    return false;
  }
  const st = martialState();
  const key = libraryCooldownKey(S.locationId, info.building.sign);
  const until = st.libraryCd[key] || 0;
  if (S.gameMin < until) {
    const days = Math.ceil((until - S.gameMin) / 1440);
    toast(`📚 ${info.building.sign} 서가는 새로 채워지는 중이다. ${days}일 뒤에 다시 노릴 수 있다`, 4200);
    return false;
  }
  if (!grantItem(art.manualItem, 1)) {
    toast("📚 비급을 챙기지 못했다", 3200);
    return false;
  }
  st.libraryCd[key] = S.gameMin + LIBRARY_STEAL_COOLDOWN_MIN;
  const p = S.player;
  const victim = (S.npcs || [])
    .filter((n) => n.active && !n.dead && !n.downed && n.role !== "bandit" &&
      n.pos.distanceTo(p.pos) < 40)
    .sort((a, b) => {
      const rank = (n) => /장서각|장경각|비급각|서고/.test(`${n.name || ""} ${n.roleTitle || ""}`) ? 0
        : n.job === "guard" || ["martial", "sapa", "beggar"].includes(n.role)
          ? 1 : 2;
      return rank(a) - rank(b) ||
        a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos);
    })[0];
  const witnessed = commitCrime("THEFT", victim ? { victim } : {});
  if (witnessed) {
    S.sectGrudges[S.locationId] = (S.sectGrudges[S.locationId] || 0) + 14;
    const aff = affiliation();
    let contributionLoss = 0;
    if (aff.sectId === info.sectId && aff.contribution > 0) {
      contributionLoss = Math.min(10, aff.contribution);
      aff.contribution -= contributionLoss;
    }
    toast(`📕 ${art.name} 비급을 훔쳤지만 발각됐다! 문파 원한 +14` +
      `${contributionLoss ? ` · 공헌 -${contributionLoss}` : ""}` +
      ` · 읽으면 훔쳐 배운 기록이 남는다`, 5600);
  } else {
    toast(`📕 ${art.name} 비급을 몰래 챙겼다. 빈자리는 흔적으로 남아 조사를 부를 것이다`, 5200);
  }
  checkTitleChange();
  return true;
}
/**
 * 장서각·비급각 서가 메뉴. 장서각지기가 바로 곁에 있으면 NPC 메뉴를
 * 먼저 열어 정식 열람·전수 안내와 충돌하지 않는다.
 */
export function tryLibraryInteract(showMenu) {
  const info = currentLibraryBuilding();
  if (!info) return false;
  const p = S.player;
  const keeperNear = (S.npcs || []).some((n) => n.active && !n.dead &&
    !n.downed && /장서각|장경각|비급각|서고/.test(`${n.name || ""} ${n.roleTitle || ""}`) &&
    n.pos.distanceTo(p.pos) < 2.4);
  if (keeperNear) return false;
  const arts = libraryArts(martialArtDefs(), info.sectId, info.kind);
  if (!arts.length) return false;
  const st = martialState();
  const key = libraryCooldownKey(S.locationId, info.building.sign);
  const until = st.libraryCd[key] || 0;
  const cooldownDays = S.gameMin < until
    ? Math.ceil((until - S.gameMin) / 1440) : 0;
  const opts = [];
  if (affiliation().sectId === info.sectId)
    opts.push({ label: "📚 정식 열람 (익힌 문파 무공 숙련+, 하루 1회)",
      fn: () => formalLibraryRead(info) });
  const ctx = learnContextHere(null);
  for (const art of arts) {
    const access = libraryAccess(art, ctx);
    const stage = SECT_STAGE_NAMES[art.sectStage];
    const dir = DIRECTION_NAMES[art.direction];
    if (access.mode === "steal") {
      opts.push({
        label: cooldownDays
          ? `🔓 ${art.name} 비급 (${stage}·${dir}) — 서가 보충 중 ${cooldownDays}일`
          : `🔓 ${art.name} 비급 훔치기 (${stage}·${dir}${access.copy ? "·사본" : ""})`,
        fn: () => stealLibraryManual(info, art),
      });
    } else if (access.mode === "formal") {
      opts.push({
        label: `📖 ${art.name} (${stage}·${dir}) — 지정 스승 전수 필요`,
        fn: () => toast(`📖 ${art.name}: ${access.reason}` +
          `${art.teacherName ? ` (${art.teacherName})` : ""}`, 4800),
      });
    } else {
      opts.push({
        label: `⛔ ${art.name} (${stage}·${dir}) — 하위 단계 먼저`,
        fn: () => toast(`⛔ ${art.name}: ${access.reason}`, 4400),
      });
    }
  }
  const kindName = info.kind === "vault" ? "비급 서가" : "장서 서가";
  showMenu(`${info.building.sign} ${kindName} — 정식 자격이 없으면 훔치는 길뿐이다`,
    opts);
  return true;
}

/**
 * 사파 고수 문하 스승 본인을 거점에 세운다 (hub-chunk loadLocation에서 호출).
 * 죽은 스승은 npcPersist대로 돌아오지 않는다 — 전수 길도 함께 끊긴다.
 */
export function spawnDesignatedTeacherNpcs() {
  if (S.wilderness) return [];
  const placed = [];
  for (const def of SAPA_MASTER_TEACHERS) {
    if (def.hubId !== S.locationId) continue;
    const spot = safeSpawnNear(def.spot[0], def.spot[1]);
    let npc = S.npcs.find((n) => n.id === def.npcId);
    if (!npc) npc = makeNpc(def.npcId, def.name, spot.x, spot.z,
      def.color, def.line, "sapa", spot.y);
    npc.name = def.name; npc.line = def.line;
    attachUniqueNpcProfile(npc);
    npc.job = "sapa"; npc.faction = "sapa";
    npc.schedule = null; // 스승은 자리를 지킨다 (일과로 비우지 않음)
    npc.wanderRadius = 0.8;
    npc.maxHp = 130; npc.dmg = 9;
    if (!npc.dead) {
      npc.hp = npc.maxHp; npc.downed = false; npc.active = true;
      npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
      npc.home.set(spot.x, spot.y, spot.z);
      npc.pos.set(spot.x, spot.y, spot.z);
      npc.mesh.group.visible = true;
      npc.mesh.group.rotation.z = 0;
      npc.mesh.group.position.copy(npc.pos);
    }
    placed.push(npc);
  }
  return placed;
}
export function teacherContextHere(npc) {
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  if (S.wilderness) return { hubKind: "village", hubFaction: "neutral" };
  const sect = sectHere();
  const info = npc ? sectContactInfo(npc) : null;
  return { hubId: S.locationId, hubKind: loc?.kind, hubFaction: loc?.faction,
    npcFaction: npc ? npcFaction(npc) : undefined,
    sectId: sect?.id, sectFaction: sect?.faction,
    isSectContact: !!(info && sectsHere().some((s) => isSectContact(s, info))) };
}
export function teacherArtsHere(npc) {
  if (!npc) return [];
  const info = sectContactInfo(npc);
  return teacherArtsForNpc(
    { id: npc.id, name: npc.name, roleTitle: npc.roleTitle || null,
      title: npc.title || null, job: info.job, role: npc.role },
    martialArtDefs(), teacherContextHere(npc));
}
/** 스승 메뉴 옵션 목록 [{label, fn}]. 전수/지도 실행까지 포함한다. */
export function teacherMenuOptions(npc) {
  const p = S.player, opts = [];
  const sect = sectHere();
  const isMember = !!sect && affiliation().sectId === sect.id;
  const perks = isMember ? sectPerks(currentRank()) : null;
  for (const art of teacherArtsHere(npc)) {
    const entry = learnedEntry(art.id);
    const stage = entry ? stageOf(entry.xp) : 1;
    const dirLabel = art.direction ? ` · ${DIRECTION_NAMES[art.direction]}` : "";
    // 문파 무공 자격: 소속+지위+하위 단계, 또는 전수 허락 (입문만).
    // 자격이 없으면 스승은 거부한다. 비급으로 훔쳐 배우는 길은 따로 있다.
    if (art.tier === "sect" && !entry) {
      const elig = learnEligibility(art,
        { ...learnContextHere(npc), via: "teacher" });
      if (!elig.ok) {
        const owner = sectDefById(art.sect) ||
          (art.guestTeachable ? { name: art.sectName, homeHubId: art.sect } : null);
        opts.push({ label: `${art.icon} ${art.name} (${SECT_STAGE_NAMES[art.sectStage]}${dirLabel}) — 자격 없음`,
          fn: () => toast(`${npc.name}: “${elig.reason}. ` +
            `${affiliation().sectId === art.sect ? "공헌을 쌓아 지위를 올리고 하위 단계부터 익히게" : "입문하거나 전수 허락을 받게"}.”`, 4600) });
        // 전수 허락 청하기: 입문 무공 지정 스승에게, 진영별 잣대 + 기부.
        // 성도처럼 문파가 겹치는 거점에서도 스승 본인이 창구다.
        if (owner && npc.id === art.teacherNpcId) {
          const perm = permissionEligibility(art, {
            playerFaction: S.faction, standing: p.standing, credit: p.credit,
            sectGrudge: S.sectGrudges[owner.homeHubId] || 0,
            sectId: affiliation().sectId,
            learned: martialState().learned,
            permissions: martialState().permissions || [] });
          opts.push({ label: perm.ok
              ? `🏯 ${art.name} 전수 허락 청하기 (기부 ${permissionCost(art)}냥)`
              : `🏯 ${art.name} 전수 허락 문의`,
            fn: () => {
              if (!perm.ok) {
                toast(`${npc.name}: “${perm.reason}.”`, 4200); return;
              }
              if (p.gold < permissionCost(art)) {
                toast(`${npc.name}: “기부금은 ${permissionCost(art)}냥이오.” (금화 부족)`, 3400);
                return;
              }
              p.gold -= permissionCost(art);
              (martialState().permissions ||= []).push(art.id);
              toast(`🏯 ${owner.name}이(가) ${art.name} 전수를 허락했다. 이제 스승에게 정당하게 배울 수 있다`, 5200);
            } });
        }
        continue;
      }
    }
    const ownSect = art.tier === "sect" && affiliation().sectId === art.sect;
    const cost = teachCost(art, S.faction, !!entry, stage,
      { discount: perks ? perks.teachDiscount : 0, ownSect, credit: p.credit });
    const teachItem = !entry && art.teachItemId
      ? itemDefById(art.teachItemId) : null;
    const itemLabel = teachItem
      ? ` + ${teachItem.name}×${art.teachItemCount}` : "";
    const costLabel = ownSect && art.faction === "jeongpa"
      ? `공헌 ${art.requiredContribution || 0} · 돈 없음`
      : ownSect && art.faction === "magyo"
        ? `서열 ${art.requiredMagyoRank}위 이상 · 공헌 ${art.requiredContribution || 0} · 돈 없음`
        : `${cost}냥${itemLabel}`;
    if (cost === null) {
      opts.push({ label: `${art.icon} ${art.name} — 원수 진영이라 가르쳐 주지 않는다`,
        fn: () => toast(`${npc.name}: “${art.name}은(는) 네놈 진영에 전할 수 없다.”`, 3600) });
      continue;
    }
    if (!entry) {
      const elig = learnEligibility(art,
        { ...learnContextHere(npc), via: "teacher" });
      opts.push({ label: `🙏 ${art.name} 전수받기 (${costLabel}${dirLabel}, ${bonusText(art.bonusPerStage, 1)})`,
        fn: () => {
          if (p.gold < cost) {
            toast(`${npc.name}: “전수비는 ${cost}냥이오. 돈이 모자라 보이오.”`, 3400);
            return;
          }
          if (teachItem &&
              itemCount(S.inventory || {}, art.teachItemId) < art.teachItemCount) {
            toast(`${npc.name}: “${art.name}은(는) ${teachItem.name} ${art.teachItemCount}개를 대가로 받는다. 갖춰 오라.”`, 3800);
            return;
          }
          p.gold -= cost;
          if (teachItem) S.inventory = removeItem(S.inventory,
            art.teachItemId, art.teachItemCount);
          applyMartialGain(art.id, 0, "teacher", "teacher",
            { permission: elig.permission });
        } });
    } else if (entry.xp >= MAX_XP) {
      opts.push({ label: `${art.icon} ${art.name} 극의 — 더 가르칠 것이 없다`,
        fn: () => toast(`${npc.name}: “이미 극의에 닿았네. 정진하게.”`, 3200) });
    } else {
      const cdUntil = martialState().teacherCd[npc.id] || 0;
      const cooling = S.gameMin < cdUntil;
      opts.push({ label: cooling
          ? `${art.icon} ${art.name} 지도 (오늘은 이미 받았다)`
          : `🙏 ${art.name} 지도받기 (${cost === 0 ? "돈 없음" : `${cost}냥`}, 숙련 +${TEACHER_XP} · ${stageName(entry.xp)})`,
        fn: () => {
          if (S.gameMin < (martialState().teacherCd[npc.id] || 0)) {
            toast(`${npc.name}: “오늘 가르침은 여기까지네. 내일 다시 오게.”`, 3400);
            return;
          }
          if (p.gold < cost) {
            toast(`${npc.name}: “지도비는 ${cost}냥이오.” (금화 부족)`, 3400);
            return;
          }
          p.gold -= cost;
          martialState().teacherCd[npc.id] = S.gameMin + TEACHER_COOLDOWN_MIN;
          const res = applyMartialGain(art.id, TEACHER_XP, "teacher", "teacher");
          if (res && !res.stageUp)
            toast(`${npc.name}의 지도. ${art.name} 숙련 +${Math.round(res.gained)} (${stageName(learnedEntry(art.id).xp)})`, 3600);
        } });
    }
  }
  // 지정 스승 안내 (24번+사파·마교 확장): 이 사람이 가르치지 않는 문파
  // 무공은 누가 어디서 가르치는지 알려 준다. 다른 문파의 지정 스승
  // (성도의 구양독 등)에게는 남의 문파 안내를 붙이지 않는다.
  const npcDesignatedSects = new Set(martialArtDefs()
    .filter((a) => a.teacherNpcId === npc.id).map((a) => a.sect));
  if (sect && !(npcDesignatedSects.size && !npcDesignatedSects.has(sect.id))) {
    for (const art of martialArtDefs().filter((a) =>
        a.tier === "sect" && a.sect === sect.id && a.teacherNpcId &&
        a.teacherNpcId !== npc.id)) {
      opts.push({ label: `🏯 ${art.name}은(는) ${art.teacherName}에게 배워야 한다`,
        fn: () => toast(`${npc.name}: “${art.name}은(는) 내가 가르칠 무공이 아니네. ` +
          `${art.teacherPlace ? `${art.teacherPlace}의 ` : ""}${art.teacherName}을(를) 찾아가게.` +
          `${art.specialTeacher ? " 그분만이 전수하는 특수 무공이네." : ""}”`, 4600) });
    }
  }
  return opts;
}
export { martialArtDefs, martialArtById };
