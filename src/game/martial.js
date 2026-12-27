// martial.js — 무공 성장 최소 루프 (docs/martial-growth.md)
// 규칙(경지·수련 배율·스승 매칭·비용)은 코어 src/core/martial.ts 미러다.
// 무공 정의는 data/martial-arts.json (fetch 실패 시 data.js 내장 복사본).
// 습득 3갈래: 비급 아이템 사용 / 스승 NPC 전수 / 기연(동굴 비급·은거 고수).
// 수련 3갈래: 운기조식(지정 무공) / 실전 적중(검법·장법·마공) / 경공 대시(경공).
// 영구 수치는 S.player.maxHp/maxEnergy/energyRegenBonus에 반영해 둔다
// (기본값 100/100/0 + 무공 보너스). 임시 버프(검 벼리기·숫돌 +10)는
// 그 위에 겹치는 별도 축으로 남는다.
import { WORLD_LOCATIONS, itemDefById, martialArtById, martialArtDefs } from "./data.js?v=202612271447";
import { S, effMaxHp } from "./state.js?v=202612271447";
import { inferNpcJob } from "./rules.js?v=202612271447";
import { toast } from "./ui.js?v=202612271447";
import { grantItem, itemCount, removeItem } from "./economy.js?v=202612271447";
import { affiliation, currentRank, isSectContact, sectHere, sectPerks } from "./sects.js?v=202612271447";

// ---------- 코어 미러 (src/core/martial.ts와 같은 규칙) ----------
export const STAGE_NAMES = ["입문", "소성", "대성", "극의"];
export const STAGE_XP = [0, 50, 150, 350];
export const MAX_XP = STAGE_XP[STAGE_XP.length - 1];
export const TEACHER_XP = 30;
export const TEACHER_COOLDOWN_MIN = 1440;
export const MANUAL_XP = 40;
export const FORTUNE_XP = 60;
export const emptyMartial = () => ({ learned: {}, focus: null, teacherCd: {} });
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
export function bonusText(b, stage = 1) {
  const parts = [];
  if (b.attack) parts.push(`공격력 +${b.attack * stage}`);
  if (b.maxHp) parts.push(`최대 체력 +${b.maxHp * stage}`);
  if (b.maxEnergy) parts.push(`경공 에너지 +${b.maxEnergy * stage}`);
  if (b.energyRegen) parts.push(`내공 회복 +${(b.energyRegen * stage).toFixed(1)}/초`);
  return parts.join(" · ");
}
export function gainMartialXp(state, artId, amount, source) {
  const prev = state.learned[artId];
  const prevXp = prev?.xp || 0;
  const nextXp = Math.min(MAX_XP, Math.max(0, prevXp + amount));
  const next = {
    learned: { ...state.learned,
      [artId]: { xp: nextXp, source: prev?.source || source } },
    focus: state.focus || artId,
    teacherCd: { ...state.teacherCd },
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
export function teacherArtsForNpc(npc, arts, ctx = {}) {
  const job = npc.job || "";
  const basic = arts.filter((a) => a.tier === "basic");
  const common = (f) => arts.filter((a) => a.faction === f && a.tier === "common");
  const neutralCommon = common("neutral");
  const dedup = (list) => [...new Map(list.map((a) => [a.id, a])).values()];
  if (job === "master") return [...arts];
  // 문파 대표 무공은 그 문파 본거지의 접선 창구만 전수한다 (코어 미러)
  if ((ctx.hubId || ctx.sectId) && (npc.role === "martial" || ctx.isSectContact)) {
    const sectArts = arts.filter((a) => a.tier === "sect" &&
      (a.sect === ctx.sectId || a.sect === ctx.hubId));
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
    return dedup([...basic, ...common("magyo"), ...common("sapa")]);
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
  const difficulty = art.balance?.learnDifficulty ?? 3;
  const discount = Math.min(0.9, Math.max(0, opts.discount || 0));
  if (alreadyLearned) return Math.round(25 * stage * (1 - discount));
  const base = art.faction === playerFaction ? 60
    : art.faction === "neutral" || playerFaction === "nangin" ? 80 : 120;
  return Math.round(base * (0.5 + difficulty * 0.25) * (1 - discount));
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
      out.learned[id] = {
        xp: Math.min(MAX_XP, Math.max(0, entry.xp)),
        source: typeof entry.source === "string" ? entry.source : undefined,
      };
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
export function applyMartialGain(artId, baseAmount, method, source) {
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
  const res = gainMartialXp(martialState(), artId, amount, source);
  S.martial = res.state;
  refreshMartialStats();
  if (deviated)
    toast(`🩸 주화입마! 기혈이 뒤틀렸다. 내상과 함께 ${art.name} 숙련은 절반만 올랐다`, 4200);
  if (res.learnedNew)
    toast(`${art.icon} ${art.name}을(를) 익혔다! 경지 입문 — ${bonusText(art.bonusPerStage, 1)} (영구)`, 4600);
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
  const res = applyMartialGain(artId, prev ? MANUAL_XP : 0, "manual", "manual");
  if (prev && res && !res.stageUp)
    toast(`${item.icon} ${item.name}을(를) 다시 읽었다. ${art.name} 숙련 +${Math.round(res.gained)} (${stageName(learnedEntry(artId).xp)})`, 3600);
  return true;
}

/** 기연: 동굴에서 비급 아이템을 얻는다 (아직 못 익힌 무공 우선, 결정적 선택). */
export function grantFortuneManual(seedText) {
  const arts = martialArtDefs();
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
  const arts = martialArtDefs();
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
export function teacherContextHere(npc) {
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  if (S.wilderness) return { hubKind: "village", hubFaction: "neutral" };
  const sect = sectHere();
  const info = npc ? { role: npc.role,
    job: npc.job || inferNpcJob(npc.name, npc.role), name: npc.name } : null;
  return { hubId: S.locationId, hubKind: loc?.kind, hubFaction: loc?.faction,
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
    // 문파 대표 무공은 본문 정식제자(rank 1+)부터 전수한다 (지위 해금).
    // 비급으로 익히는 길은 그대로 열려 있다.
    if (art.tier === "sect" && !entry &&
        !(isMember && perks.canLearnRepresentative)) {
      opts.push({ label: `${art.icon} ${art.name} — ${sect ? sect.name : "문파"} 정식제자부터 전수한다`,
        fn: () => toast(`${npc.name}: “${art.name}은(는) 본문 정식제자에게만 전하네. ` +
          `${isMember ? "공헌을 쌓아 지위를 올리게" : "입문부터 하게"}.”`, 4200) });
      continue;
    }
    const cost = teachCost(art, S.faction, !!entry, stage,
      { discount: perks ? perks.teachDiscount : 0 });
    if (cost === null) {
      opts.push({ label: `${art.icon} ${art.name} — 원수 진영이라 가르쳐 주지 않는다`,
        fn: () => toast(`${npc.name}: “${art.name}은(는) 네놈 진영에 전할 수 없다.”`, 3600) });
      continue;
    }
    if (!entry) {
      opts.push({ label: `🙏 ${art.name} 전수받기 (${cost}냥, ${bonusText(art.bonusPerStage, 1)})`,
        fn: () => {
          if (p.gold < cost) {
            toast(`${npc.name}: “전수비는 ${cost}냥이오. 돈이 모자라 보이오.”`, 3400);
            return;
          }
          p.gold -= cost;
          applyMartialGain(art.id, 0, "teacher", "teacher");
        } });
    } else if (entry.xp >= MAX_XP) {
      opts.push({ label: `${art.icon} ${art.name} 극의 — 더 가르칠 것이 없다`,
        fn: () => toast(`${npc.name}: “이미 극의에 닿았네. 정진하게.”`, 3200) });
    } else {
      const cdUntil = martialState().teacherCd[npc.id] || 0;
      const cooling = S.gameMin < cdUntil;
      opts.push({ label: cooling
          ? `${art.icon} ${art.name} 지도 (오늘은 이미 받았다)`
          : `🙏 ${art.name} 지도받기 (${cost}냥, 숙련 +${TEACHER_XP} · ${stageName(entry.xp)})`,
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
  return opts;
}
export { martialArtDefs, martialArtById };
