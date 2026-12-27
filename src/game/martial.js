// martial.js — 무공 성장 최소 루프 (docs/martial-growth.md)
// 규칙(경지·수련 배율·스승 매칭·비용)은 코어 src/core/martial.ts 미러다.
// 무공 정의는 data/martial-arts.json (fetch 실패 시 data.js 내장 복사본).
// 습득 3갈래: 비급 아이템 사용 / 스승 NPC 전수 / 기연(동굴 비급·은거 고수).
// 수련 3갈래: 운기조식(지정 무공) / 실전 적중(검법·장법·마공) / 경공 대시(경공).
// 영구 수치는 S.player.maxHp/maxEnergy/energyRegenBonus에 반영해 둔다
// (기본값 100/100/0 + 무공 보너스). 임시 버프(검 벼리기·숫돌 +10)는
// 그 위에 겹치는 별도 축으로 남는다.
import { WORLD_LOCATIONS, itemDefById, martialArtById, martialArtDefs, sectDefById } from "./data.js?v=202612280020";
import { S, effMaxHp } from "./state.js?v=202612280020";
import { clampStanding, inferNpcJob } from "./rules.js?v=202612280020";
import { toast } from "./ui.js?v=202612280020";
import { grantItem, itemCount, removeItem } from "./economy.js?v=202612280020";
import { npcFaction } from "./behavior.js?v=202612280020";
import { affiliation, currentRank, isSectContact, leaveCurrentSect, sectHere, sectPerks } from "./sects.js?v=202612280020";
import { makeNpc } from "./characters.js?v=202612280020";
import { safeSpawnNear } from "./physics.js?v=202612280020";

// ---------- 코어 미러 (src/core/martial.ts와 같은 규칙) ----------
export const STAGE_NAMES = ["입문", "소성", "대성", "극의"];
export const STAGE_XP = [0, 50, 150, 350];
export const MAX_XP = STAGE_XP[STAGE_XP.length - 1];
export const TEACHER_XP = 30;
export const TEACHER_COOLDOWN_MIN = 1440;
export const MANUAL_XP = 40;
export const FORTUNE_XP = 60;
export const emptyMartial = () =>
  ({ learned: {}, focus: null, teacherCd: {}, permissions: [] });
export const DIRECTION_NAMES = {
  duel: "대인", area: "광역", lightness: "경공", defense: "방어·내공", hidden: "독·암기",
};
export const SECT_STAGE_NAMES = { intro: "입문", mid: "중급", advanced: "상승" };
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
export function martialBonuses(learned, arts) {
  const out = { attack: 0, maxEnergy: 0, energyRegen: 0, maxHp: 0 };
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry) continue;
    const stage = stageOf(entry.xp || 0);
    for (const k of Object.keys(out)) out[k] += (art.bonusPerStage[k] || 0) * stage;
  }
  out.energyRegen = Math.round(out.energyRegen * 100) / 100;
  return out;
}
export function combatSpeedFactor(learned, arts) {
  let best = 1;
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry || !trainsByMethod(art, "combat")) continue;
    const f = 1 + ((art.balance?.speed ?? 1) - 1) * stageOf(entry.xp || 0) / 4;
    if (f > best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
export function dashCostFactor(learned, arts) {
  let best = 1;
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry || art.kind !== "lightness") continue;
    const f = 1 - (1 - (art.balance?.energyCost ?? 1)) * stageOf(entry.xp || 0) / 4;
    if (f < best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
export function directionFactors(learned, arts, targetCount = 1) {
  const bestStage = {};
  for (const art of arts) {
    const entry = learned?.[art.id];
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
export function bonusText(b, stage = 1) {
  const parts = [];
  if (b.attack) parts.push(`공격력 +${b.attack * stage}`);
  if (b.maxHp) parts.push(`최대 체력 +${b.maxHp * stage}`);
  if (b.maxEnergy) parts.push(`경공 에너지 +${b.maxEnergy * stage}`);
  if (b.energyRegen) parts.push(`내공 회복 +${(b.energyRegen * stage).toFixed(1)}/초`);
  return parts.join(" · ");
}
export function gainMartialXp(state, artId, amount, source, opts = {}) {
  const prev = state.learned[artId];
  const prevXp = prev?.xp || 0;
  const nextXp = Math.min(MAX_XP, Math.max(0, prevXp + amount));
  const next = {
    learned: { ...state.learned,
      [artId]: { xp: nextXp, source: prev?.source || source,
        ...(prev?.stolen || opts.stolen ? { stolen: true } : {}),
        ...(prev?.permission || opts.permission ? { permission: true } : {}),
        ...(prev?.exposed ? { exposed: true } : {}) } },
    focus: state.focus || artId,
    teacherCd: { ...state.teacherCd },
    permissions: [...(state.permissions || [])],
  };
  return {
    state: next,
    learnedNew: !prev,
    stageUp: !!prev && stageOf(nextXp) > stageOf(prevXp),
    stage: stageOf(nextXp),
    gained: nextXp - prevXp,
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
export function deviationRisk(playerFaction, art, method) {
  if (method === "manual" || method === "fortune") return 0;
  if (art.faction === "magyo") return playerFaction === "magyo" ? 0.015 : 0.05;
  if (playerFaction === "magyo") return 0.008;
  return 0;
}
export const opposingFactions = (a, b) =>
  (a === "jeongpa" && b === "magyo") || (a === "magyo" && b === "jeongpa");
/** 문파 무공의 지정 스승인가 (24번+사파·마교 확장, 코어 미러). */
export function isDesignatedTeacher(npc, art) {
  if (!art.teacherNpcId) return true;
  return !!npc.id && npc.id === art.teacherNpcId;
}
// 사파 고수 문하 스승 본인 (코어 SAPA_MASTER_TEACHERS 미러).
// 문하는 스승 한 사람이 전 단계를 전수하므로 거점 로드 시 세운다.
export const SAPA_MASTER_TEACHERS = [
  { npcId: "poison_master_npc", name: "독왕 구양독", hubId: "chengdu",
    sectId: "poison_master", spot: [-84, 50], color: 0x3a4a2a,
    line: "독은 약과 종이 한 장 차이다. 제자라면 값을 치르고 배워라." },
  { npcId: "dart_master_npc", name: "비수객 유엽", hubId: "suzhou",
    sectId: "dart_master", spot: [-84, 22], color: 0x2a3a4a,
    line: "잎사귀처럼 가볍게, 비수처럼 정확하게. 신용 없는 자는 안 가르친다." },
  { npcId: "black_master_npc", name: "흑도 거두 마삼도", hubId: "heukdo",
    sectId: "black_master", spot: [-16, 0], color: 0x4a2a3a,
    line: "내 제자는 조직원이 아니다. 내 이름값은 신용으로 치러라." },
  { npcId: "river_master_npc", name: "수적 두목 강표", hubId: "surochae",
    sectId: "river_master", spot: [11, -1], color: 0x2a4a5a,
    line: "강 위에서는 내 이름이 통행증이다. 물길 읽는 법부터 배워라." },
  { npcId: "sapa_master_npc", name: "무명객", hubId: "inn_village",
    sectId: "sapa_master", spot: [14, 11.5], color: 0x3a3a3a,
    line: "이름은 없다. 가르침은 있으나, 공짜는 아니다." },
];
export function teacherArtsForNpc(npc, arts, ctx = {}) {
  const job = npc.job || "";
  const basic = arts.filter((a) => a.tier === "basic");
  const common = (f) => arts.filter((a) => a.faction === f && a.tier === "common");
  const neutralCommon = common("neutral");
  const dedup = (list) => [...new Map(list.map((a) => [a.id, a])).values()];
  // 은거 고수는 강호·기연 무공만 전수한다 (남의 문파 절기 제외, 코어 미러)
  if (job === "master") return arts.filter((a) => a.tier !== "sect");
  const designated = arts.filter((a) => a.teacherNpcId && npc.id === a.teacherNpcId);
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
  if (ctx.hubKind === "sect" && npc.role === "martial")
    return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  if (ctx.hubKind === "magyo" && npc.role === "martial")
    // 마교 문파 무공도 지정 스승만 전수한다 (코어 미러)
    return dedup([...basic, ...common("magyo"), ...common("sapa"),
      ...arts.filter((a) => a.tier === "sect" && a.sect === "magyo" &&
        isDesignatedTeacher(npc, a))]);
  if (ctx.hubKind === "border" && npc.role === "martial") {
    // 접경 거점: 분타 교도·시장 연락책은 마교 공통 무공까지, 곤륜 순찰은
    // 정파 공통 무공까지 전수한다. 문파 대표 무공은 본거지·분타 접선만.
    const f = ctx.npcFaction || ctx.hubFaction;
    if (f === "magyo")
      return dedup([...basic, ...common("magyo"), ...common("sapa"), ...neutralCommon]);
    if (f === "jeongpa")
      return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  }
  if (ctx.hubKind === "sapa" && (npc.role === "sapa" || npc.role === "martial"))
    return dedup([...basic, ...common("sapa"), ...neutralCommon]);
  if ((job === "sapa" || job === "gambling_host" || job === "informant") &&
      npc.role === "sapa")
    return dedup([...basic, ...common("sapa"), ...neutralCommon]);
  if (npc.role === "hero")
    return dedup([...basic, ...arts.filter((a) => a.tier !== "sect" &&
      (a.kind === "sword" || a.kind === "lightness"))]);
  return [];
}
export function teachCost(art, playerFaction, alreadyLearned, stage = 1, opts = {}) {
  if (opposingFactions(playerFaction, art.faction)) return null;
  // 정파·마교 자기 문파는 공헌(마교는 서열까지), 사파는 대가+신용 할인 (코어 미러)
  if (opts.ownSect && art.tier === "sect" &&
      (art.faction === "jeongpa" || art.faction === "magyo")) return 0;
  const difficulty = art.balance?.learnDifficulty ?? 3;
  const creditDiscount = art.faction === "sapa"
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
  if ((ctx.permissions || []).includes(art.id))
    return { ...no, permission: true };
  const isMember = ctx.sectId === art.sect;
  const rankOk = (ctx.rank || 0) >= (art.requiredRank || 0);
  const contributionOk = (art.faction !== "jeongpa" && art.faction !== "magyo") ||
    typeof art.requiredContribution !== "number" ||
    (ctx.contribution || 0) >= art.requiredContribution;
  // 마교 서열 게이트, 사파 신용·원한은 스승 거래 게이트만 (코어 미러)
  const magyoRankOk = art.faction !== "magyo" ||
    typeof art.requiredMagyoRank !== "number" ||
    (ctx.magyoRank ?? 99) <= art.requiredMagyoRank;
  const creditOk = art.faction !== "sapa" || ctx.via !== "teacher" ||
    typeof art.requiredCredit !== "number" ||
    (ctx.credit || 0) >= art.requiredCredit;
  const grudgeOk = art.faction !== "sapa" || ctx.via !== "teacher" ||
    (ctx.teacherGrudge || 0) < TEACHER_GRUDGE_REFUSE;
  const prereqOk = !art.prereq || !!ctx.learned?.[art.prereq];
  if (isMember && rankOk && contributionOk && magyoRankOk && creditOk &&
      grudgeOk && prereqOk) return no;
  const stageName = art.sectStage ? SECT_STAGE_NAMES[art.sectStage] : "";
  const owner = sectDefById(art.sect)?.name || art.sect;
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
export function permissionEligibility(art, ctx) {
  if (art.tier !== "sect" || art.sectStage !== "intro")
    return { ok: false, reason: "전수 허락은 문파 입문 무공에만 열린다" };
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
  return {
    sectGrudge: ownSect ? Math.floor(base.grudge / 2) : base.grudge,
    factionGrudge: ownSect ? 0 : Math.floor(base.grudge / 3),
    standingLoss: art.faction === "jeongpa" ? base.standing : 0,
    creditLoss: art.faction === "sapa" ? base.standing : 0,
    expel: otherSect || (ownSect && stage === "advanced"),
    pursuit: !ownSect && base.grudge >= 25,
  };
}

export function sanitizeMartial(raw, validIds) {
  const out = emptyMartial();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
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
  if (Array.isArray(raw.permissions))
    out.permissions = [...new Set(raw.permissions.filter(
      (id) => typeof id === "string" && (!valid || valid.has(id))))];
  return out;
}

// ---------- 게임 상태 연동 ----------
export const martialState = () => (S.martial ||= emptyMartial());
export const learnedEntry = (artId) => martialState().learned[artId] || null;
export const currentBonuses = () =>
  martialBonuses(martialState().learned, martialArtDefs());
export const attackBonus = () => currentBonuses().attack;
export const maxEnergyOf = () => S.player.maxEnergy || 100;

/** 무공 보너스를 플레이어 수치에 반영한다 (습득·경지 상승·로드·새 게임 시). */
export function refreshMartialStats() {
  const p = S.player, b = currentBonuses();
  p.maxHp = 100 + b.maxHp;
  p.attackBonus = b.attack; // behavior.js 전력 판정이 순환 import 없이 읽는다
  p.attackSpeedFactor = combatSpeedFactor(martialState().learned, martialArtDefs());
  p.dashCostFactor = dashCostFactor(martialState().learned, martialArtDefs());
  const dir = directionFactors(martialState().learned, martialArtDefs(), 1);
  p.defenseFactor = dir.defenseFactor; // 방어 방향: 받는 피해 감소
  p.hiddenFactor = dir.hiddenFactor;   // 독·암기 방향: 투척 피해 증가
  p.maxEnergy = 100 + b.maxEnergy;
  p.energyRegenBonus = b.energyRegen;
  p.energy = Math.min(p.maxEnergy, p.energy);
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
  const risk = deviationRisk(S.faction, art, method);
  let deviated = false;
  if (risk > 0 && Math.random() < risk) {
    deviated = true;
    amount *= 0.5;
    const p = S.player;
    p.hp = Math.max(1, p.hp - 15);
    p.injuryT = Math.max(p.injuryT, 25);
    p.meditating = false;
  }
  const res = gainMartialXp(martialState(), artId, amount, source, opts);
  S.martial = res.state;
  refreshMartialStats();
  if (deviated)
    toast(`🩸 주화입마! 기혈이 뒤틀렸다. 내상과 함께 ${art.name} 숙련은 절반만 올랐다`, 4200);
  if (res.learnedNew) {
    toast(`${art.icon} ${art.name}을(를) 익혔다! 경지 입문 — ${bonusText(art.bonusPerStage, 1)} (영구)`, 4600);
    if (opts.stolen)
      toast(`⚠ ${art.name}은(는) 훔쳐 배운 무공이다. 주인 문파 사람 앞에서 쓰면 발각되어 원한·추격·파문이 따른다`, 5600);
  }
  else if (res.stageUp)
    toast(`${art.icon} ${art.name} 경지가 ${STAGE_NAMES[res.stage - 1]}(으)로 올랐다! ${bonusText(art.bonusPerStage, res.stage)} (영구)`, 4600);
  return res;
}

/** 실전 적중/경공 대시 수련: 방식에 맞는 습득 무공 전부에 숙련이 오른다. */
export function trainByAction(method) {
  const base = method === "combat" ? 3 : method === "dash" ? 2 : 0;
  if (!base || S.player.downed) return;
  for (const art of martialArtDefs()) {
    if (!learnedEntry(art.id) || !trainsByMethod(art, method)) continue;
    applyMartialGain(art.id, base, method, method);
  }
  checkStolenExposure();
}
/**
 * 훔쳐 배운 문파 무공 사용 발각: 주인 문파 본거지나 내 문파 본거지에서
 * 무인 목격자(20m 안) 앞에서 쓰면 드러난다. 대가는 코어
 * exposureConsequence 규칙 — 주인 문파 원한(추격 구간), 평판/신용,
 * 다른 문파 소속이면 파문. 한 번 발각되면 같은 무공으로 다시 치르지 않는다.
 */
export function checkStolenExposure() {
  const st = martialState(), here = sectHere(), p = S.player;
  if (!here || S.wilderness) return false;
  const witness = (S.npcs || []).some((n) => n.active && !n.dead && !n.downed &&
    ["martial", "hero", "sapa"].includes(n.role) &&
    n.pos.distanceTo(p.pos) < 20);
  if (!witness) return false;
  for (const art of martialArtDefs()) {
    const entry = st.learned[art.id];
    if (!entry?.stolen || entry.exposed || art.tier !== "sect") continue;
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
    toast(`⚠ 훔쳐 배운 ${art.name}이(가) 발각됐다! ${owner ? owner.name : art.sect} 원한 +${cons.sectGrudge}` +
      `${cons.pursuit ? " — 주인 문파의 추격·적대가 시작된다" : ""}` +
      `${cons.standingLoss ? ` · 평판 -${cons.standingLoss}` : ""}` +
      `${cons.creditLoss ? ` · 신용 -${cons.creditLoss}` : ""}`, 6200);
    if (cons.expel) leaveCurrentSect(true); // 파문 (소속 문파 원한 추가)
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
  const info = npc ? { role: npc.role,
    job: npc.job || inferNpcJob(npc.name, npc.role), name: npc.name } : null;
  return { hubId: S.locationId, hubKind: loc?.kind, hubFaction: loc?.faction,
    npcFaction: npc ? npcFaction(npc) : undefined,
    sectId: sect?.id, sectFaction: sect?.faction,
    isSectContact: !!(sect && info && isSectContact(sect, info)) };
}
export function teacherArtsHere(npc) {
  if (!npc) return [];
  return teacherArtsForNpc(
    { id: npc.id, name: npc.name, job: npc.job || inferNpcJob(npc.name, npc.role),
      role: npc.role },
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
        const owner = sectDefById(art.sect);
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
            permissions: martialState().permissions || [] });
          opts.push({ label: perm.ok
              ? `🏯 ${art.name} 전수 허락 청하기 (기부 ${PERMISSION_COST}냥)`
              : `🏯 ${art.name} 전수 허락 문의`,
            fn: () => {
              if (!perm.ok) {
                toast(`${npc.name}: “${perm.reason}.”`, 4200); return;
              }
              if (p.gold < PERMISSION_COST) {
                toast(`${npc.name}: “기부금은 ${PERMISSION_COST}냥이오.” (금화 부족)`, 3400);
                return;
              }
              p.gold -= PERMISSION_COST;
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
