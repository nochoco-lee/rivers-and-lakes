// 무공 성장 최소 루프 (docs/martial-growth.md)
// 무공 정의는 data/martial-arts.json, 여기서는 검증·경지·수련·스승 매칭의
// 순수 규칙만 둔다. 게임 미러: src/game/martial.js (하네스 패리티 검사).
// 설계 원칙 (docs/faction-balance.md): 세 진영 모두 최고 경지 도달 가능.
// 차이는 속도·안정성·리스크의 모양이다 — 정파는 운기가 안정적이고,
// 사파는 실전이 빠르며, 마교는 전부 빠르지만 주화입마 위험이 따른다.

export type MartialKind = "sword" | "palm" | "staff" | "lightness" | "qigong" | "demon" | "hidden";
/** basic=누구나 배우는 기초 무학, common=진영 무공, sect=문파 대표 무공. */
export type MartialTier = "basic" | "common" | "sect";
export type MartialFaction = "jeongpa" | "sapa" | "magyo" | "neutral";
export type PlayerFaction = "jeongpa" | "sapa" | "magyo" | "nangin";
export type TrainMethod = "meditation" | "combat" | "dash" | "manual" | "teacher" | "fortune";

export interface MartialBonus {
  attack?: number;      // 공격력 (단계당)
  maxEnergy?: number;   // 경공 에너지 상한 (단계당)
  energyRegen?: number; // 경공 에너지 회복/초 (단계당)
  maxHp?: number;       // 최대 체력 (단계당)
}
/** 밸런스 조정 지점 (데이터 분리). 위력은 bonusPerStage가 담당한다. */
export interface MartialBalance {
  speed: number;           // 공격 속도 배율 (1=기본, 경지에 비례해 반영)
  energyCost: number;      // 경공 대시 에너지 소모 배율 (경공 무공만 의미)
  learnDifficulty: number; // 습득 난이도 1~5 (전수비·비급 가격에 반영)
}
export interface MartialArtDef {
  id: string;
  name: string;
  icon: string;
  kind: MartialKind;
  faction: MartialFaction;
  tier: MartialTier;
  sect?: string; // tier=sect일 때 전수 가능한 거점 id (예: huashan)
  desc: string;
  manualItem: string; // data/items.json 비급 아이템 id
  bonusPerStage: MartialBonus;
  balance: MartialBalance;
}
/** 습득한 무공 하나. xp가 경지를 정한다. source는 처음 배운 길. */
export interface LearnedArt { xp: number; source?: string }
export interface MartialState {
  learned: Record<string, LearnedArt>;
  focus: string | null; // 운기조식으로 수련할 무공 id
  teacherCd: Record<string, number>; // npcId -> 다시 지도받을 수 있는 gameMin
}
export const emptyMartial = (): MartialState => ({ learned: {}, focus: null, teacherCd: {} });

export const MARTIAL_KINDS: MartialKind[] =
  ["sword", "palm", "staff", "lightness", "qigong", "demon", "hidden"];
export const MARTIAL_TIERS: MartialTier[] = ["basic", "common", "sect"];
export const MARTIAL_FACTIONS: MartialFaction[] =
  ["jeongpa", "sapa", "magyo", "neutral"];

/** 경지 단계: 입문(습득 즉시) → 소성 → 대성 → 극의. 값은 누적 숙련도 하한. */
export const STAGE_NAMES = ["입문", "소성", "대성", "극의"] as const;
export const STAGE_XP = [0, 50, 150, 350] as const;
export const MAX_XP = STAGE_XP[STAGE_XP.length - 1];
/** 숙련도 → 경지 단계 1~4. */
export function stageOf(xp: number): number {
  let stage = 1;
  for (let i = 0; i < STAGE_XP.length; i++) if (xp >= STAGE_XP[i]) stage = i + 1;
  return stage;
}
export const stageName = (xp: number) => STAGE_NAMES[stageOf(xp) - 1];
/** 다음 경지까지 남은 숙련도. 극의면 null. */
export function xpToNextStage(xp: number): number | null {
  const stage = stageOf(xp);
  return stage >= STAGE_XP.length ? null : STAGE_XP[stage] - xp;
}

/** data/martial-arts.json 검증. */
export function validateMartialArts(data: unknown): string[] {
  const errors: string[] = [];
  const d = data as { schemaVersion?: number; arts?: MartialArtDef[] };
  if (!d || d.schemaVersion !== 1) errors.push("martial-arts schemaVersion이 1이 아니다");
  if (!Array.isArray(d?.arts)) return [...errors, "arts가 배열이 아니다"];
  if (d.arts.length < 3) errors.push(`무공이 ${d.arts.length}종뿐이다 (최소 3종)`);
  const seen = new Set<string>();
  const kinds = new Set<string>();
  for (const art of d.arts) {
    const at = `art[${art?.id ?? "?"}]`;
    if (!art.id || !art.name || !art.desc || !art.manualItem) {
      errors.push(`${at}: id/name/desc/manualItem 누락`); continue;
    }
    if (seen.has(art.id)) errors.push(`${at}: id 중복`);
    seen.add(art.id);
    if (!MARTIAL_KINDS.includes(art.kind)) errors.push(`${at}: 모르는 kind "${art.kind}"`);
    else kinds.add(art.kind);
    if (!MARTIAL_FACTIONS.includes(art.faction))
      errors.push(`${at}: 모르는 faction "${art.faction}"`);
    if (!MARTIAL_TIERS.includes(art.tier))
      errors.push(`${at}: 모르는 tier "${art.tier}"`);
    if (art.tier === "sect" && !art.sect)
      errors.push(`${at}: 문파 무공인데 sect(거점 id)가 없다`);
    if (art.tier === "basic" && art.faction !== "neutral")
      errors.push(`${at}: 기본 무학은 누구나 배울 수 있어야 한다 (neutral)`);
    const bal = art.balance;
    if (!bal || typeof bal !== "object")
      errors.push(`${at}: balance가 없다`);
    else {
      if (!(bal.speed >= 0.8 && bal.speed <= 1.25))
        errors.push(`${at}: balance.speed 범위 밖 ${bal.speed}`);
      if (!(bal.energyCost >= 0.7 && bal.energyCost <= 1.1))
        errors.push(`${at}: balance.energyCost 범위 밖 ${bal.energyCost}`);
      if (!(Number.isInteger(bal.learnDifficulty) &&
          bal.learnDifficulty >= 1 && bal.learnDifficulty <= 5))
        errors.push(`${at}: balance.learnDifficulty 이상 ${bal.learnDifficulty}`);
    }
    const b = art.bonusPerStage;
    if (!b || typeof b !== "object" || !Object.keys(b).length)
      errors.push(`${at}: bonusPerStage가 비어 있다`);
    else for (const [k, v] of Object.entries(b)) {
      if (!["attack", "maxEnergy", "energyRegen", "maxHp"].includes(k))
        errors.push(`${at}: 모르는 보너스 "${k}"`);
      else if (!(typeof v === "number" && v > 0))
        errors.push(`${at}: 보너스 ${k} 이상 ${v}`);
    }
  }
  // 검법·경공은 최소 루프의 뼈대라 반드시 있어야 한다
  for (const k of ["sword", "lightness"])
    if (!kinds.has(k)) errors.push(`kind "${k}" 무공이 없다`);
  if (!d.arts.some((a) => a.tier === "basic"))
    errors.push("기본 무학(tier=basic)이 없다");
  return errors;
}

// ---------- 영구 수치 ----------
export interface MartialBonuses {
  attack: number; maxEnergy: number; energyRegen: number; maxHp: number;
}
/** 습득 무공 전체의 영구 보너스 합 (경지 단계 × 단계당 수치). */
export function martialBonuses(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[]): MartialBonuses {
  const out: MartialBonuses = { attack: 0, maxEnergy: 0, energyRegen: 0, maxHp: 0 };
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry) continue;
    const stage = stageOf(entry.xp || 0);
    for (const k of Object.keys(out) as (keyof MartialBonuses)[])
      out[k] += (art.bonusPerStage[k] || 0) * stage;
  }
  out.energyRegen = Math.round(out.energyRegen * 100) / 100;
  return out;
}
/**
 * 공격 속도 배율: 습득한 전투 무공 중 가장 빠른 것 기준, 경지에 비례해
 * 반영된다 (입문은 1/4만, 극의는 전부). 위력 높은 무공은 대체로 느리거나
 * 습득이 어렵게 데이터에서 균형을 잡는다.
 */
export function combatSpeedFactor(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[]): number {
  let best = 1;
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry || !trainsByMethod(art, "combat")) continue;
    const f = 1 + ((art.balance?.speed ?? 1) - 1) * stageOf(entry.xp || 0) / 4;
    if (f > best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
/** 경공 대시 에너지 소모 배율: 습득한 경공 중 가장 가벼운 것 기준. */
export function dashCostFactor(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[]): number {
  let best = 1;
  for (const art of arts) {
    const entry = learned?.[art.id];
    if (!entry || art.kind !== "lightness") continue;
    const f = 1 - (1 - (art.balance?.energyCost ?? 1)) * stageOf(entry.xp || 0) / 4;
    if (f < best) best = f;
  }
  return Math.round(best * 1000) / 1000;
}
/** 보너스 한 줄 요약 (UI/토스트용). */
export function bonusText(b: MartialBonus, stage = 1): string {
  const parts: string[] = [];
  if (b.attack) parts.push(`공격력 +${b.attack * stage}`);
  if (b.maxHp) parts.push(`최대 체력 +${b.maxHp * stage}`);
  if (b.maxEnergy) parts.push(`경공 에너지 +${b.maxEnergy * stage}`);
  if (b.energyRegen) parts.push(`내공 회복 +${(b.energyRegen * stage).toFixed(1)}/초`);
  return parts.join(" · ");
}

// ---------- 습득/수련 ----------
export interface GainResult {
  state: MartialState;
  learnedNew: boolean;  // 이번에 새로 익혔는가
  stageUp: boolean;     // 경지가 올랐는가
  stage: number;        // 적용 후 경지
  gained: number;       // 실제로 오른 숙련도
}
/**
 * 무공 숙련도를 올린다 (없으면 습득=입문). 불변: 새 상태 반환.
 * 극의(MAX_XP)를 넘지 않는다.
 */
export function gainMartialXp(state: MartialState, artId: string, amount: number,
    source?: string): GainResult {
  const prev = state.learned[artId];
  const prevXp = prev?.xp || 0;
  const nextXp = Math.min(MAX_XP, Math.max(0, prevXp + amount));
  const next: MartialState = {
    learned: { ...state.learned,
      [artId]: { xp: nextXp, source: prev?.source || source } },
    focus: state.focus || artId, // 처음 배운 무공이 기본 수련 대상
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
/** 수련 방식별로 숙련도가 오르는 무공 종류. 운기는 지정 무공 하나만. */
export function trainsByMethod(art: MartialArtDef, method: TrainMethod): boolean {
  switch (method) {
    case "combat": return art.kind === "sword" || art.kind === "palm" ||
      art.kind === "staff" || art.kind === "demon" || art.kind === "hidden";
    case "dash": return art.kind === "lightness";
    default: return true; // meditation/manual/teacher/fortune은 대상이 정해져 있다
  }
}
/**
 * 진영별 수련 배율 (faction-balance: 정파 안정·사파 실전·마교 빠름).
 * 내공심법은 운기조식에서 더 잘 오른다.
 */
export function trainingMultiplier(playerFaction: PlayerFaction,
    art: MartialArtDef, method: TrainMethod): number {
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
/**
 * 주화입마 위험 (수련 1회/묶음당 확률). 마공은 누구에게나 위험하고,
 * 마교인은 어떤 무공이든 무리하게 몰아붙이는 버릇이 있다.
 * 정파·사파·낭인의 일반 무공 수련은 안전하다 (안정성의 대가/보상).
 */
export function deviationRisk(playerFaction: PlayerFaction,
    art: MartialArtDef, method: TrainMethod): number {
  if (method === "manual" || method === "fortune") return 0; // 읽고 깨닫는 길은 안전
  if (art.faction === "magyo") return playerFaction === "magyo" ? 0.015 : 0.05;
  if (playerFaction === "magyo") return 0.008;
  return 0;
}
/** 정파↔마교처럼 서로 원수인 진영인가 (스승 전수 거부 판정). */
export const opposingFactions = (a: string, b: string) =>
  (a === "jeongpa" && b === "magyo") || (a === "magyo" && b === "jeongpa");

// ---------- 스승 전수 ----------
export interface TeacherNpcInfo {
  id?: string; name?: string; job?: string | null; role?: string;
}
export interface TeacherContext {
  hubId?: string;      // 현재 거점 id (문파 무공 전수 판정)
  hubKind?: string;    // village/city/sect/sapa/magyo/seoe
  hubFaction?: string; // jeongpa/sapa/magyo/seoe/neutral
  sectId?: string;     // 현재 거점을 본거지로 삼는 문파 id (당가=chengdu)
  sectFaction?: MartialFaction; // 그 문파 진영 (공통 무공 목록용)
  isSectContact?: boolean; // 이 NPC가 문파 접선 창구인가 (당가 약방 등)
}
/**
 * 이 NPC가 가르칠 수 있는 무공 목록. 스승이 아니면 빈 배열.
 * 무림맹 지부장·무관 교관(ally_master)은 정파 무공, 표국주는 검법·경공,
 * 문파 본거지의 무인은 그 진영 무공, 사파 고수는 사파 무공을 전수한다.
 * 기본 무학은 어느 스승에게나 배울 수 있고, 문파 대표 무공(매화검법 등)은
 * 그 문파 본거지에서만 전수된다.
 */
export function teacherArtsForNpc(npc: TeacherNpcInfo, arts: MartialArtDef[],
    ctx: TeacherContext = {}): MartialArtDef[] {
  const job = npc.job || "";
  const basic = arts.filter((a) => a.tier === "basic");
  const common = (f: MartialFaction) =>
    arts.filter((a) => a.faction === f && a.tier === "common");
  const neutralCommon = common("neutral");
  const dedup = (list: MartialArtDef[]) =>
    [...new Map(list.map((a) => [a.id, a])).values()];
  if (job === "master") return [...arts]; // 은거 고수
  // 문파 대표 무공은 그 문파 본거지의 접선 창구만 전수한다 (화산 매화검법,
  // 성도 당가 약방의 추혼침법 등). sect 필드는 문파 id이며, 구 데이터의
  // 거점 id와도 대조한다 (화산 등 본거지=문파 id인 경우).
  if ((ctx.hubId || ctx.sectId) &&
      (npc.role === "martial" || ctx.isSectContact)) {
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
/** 전수 비용(냥): 같은 진영이면 싸고, 남의 진영 무공은 비싸다. 원수 진영은 거부. */
export function teachCost(art: MartialArtDef, playerFaction: PlayerFaction,
    alreadyLearned: boolean, stage = 1,
    opts: { discount?: number } = {}): number | null {
  if (opposingFactions(playerFaction, art.faction)) return null; // 스승이 거부
  const difficulty = art.balance?.learnDifficulty ?? 3;
  const discount = Math.min(0.9, Math.max(0, opts.discount || 0));
  if (alreadyLearned) return Math.round(25 * stage * (1 - discount)); // 지도받기
  // 습득 난이도가 전수비에 반영된다 (기본 무학은 싸고 문파 무공은 비싸다)
  const base = art.faction === playerFaction ? 60
    : art.faction === "neutral" || playerFaction === "nangin" ? 80 : 120;
  return Math.round(base * (0.5 + difficulty * 0.25) * (1 - discount));
}
/** 지도 1회 숙련도 / 같은 스승 재지도 쿨다운(게임 분). */
export const TEACHER_XP = 30;
export const TEACHER_COOLDOWN_MIN = 1440; // 하루
/** 비급을 읽었을 때: 새로 익히면 입문, 이미 알면 숙련 +40. */
export const MANUAL_XP = 40;
/** 기연(은거 고수) 가르침 숙련도. */
export const FORTUNE_XP = 60;

// ---------- 세이브 정리 ----------
/** 세이브/외부 입력 정리: 모르는 무공·이상한 숙련도는 버린다 (구버전 호환). */
export function sanitizeMartial(raw: unknown,
    validIds?: Iterable<string>): MartialState {
  const out = emptyMartial();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validIds ? new Set(validIds) : null;
  const r = raw as { learned?: unknown; focus?: unknown; teacherCd?: unknown };
  if (typeof r.learned === "object" && r.learned !== null && !Array.isArray(r.learned)) {
    for (const [id, entry] of Object.entries(r.learned as Record<string, unknown>)) {
      if (valid && !valid.has(id)) continue;
      const e = entry as { xp?: unknown; source?: unknown };
      if (typeof e !== "object" || e === null) continue;
      if (typeof e.xp !== "number" || !Number.isFinite(e.xp)) continue;
      out.learned[id] = {
        xp: Math.min(MAX_XP, Math.max(0, e.xp)),
        source: typeof e.source === "string" ? e.source : undefined,
      };
    }
  }
  if (typeof r.focus === "string" && out.learned[r.focus]) out.focus = r.focus;
  else out.focus = Object.keys(out.learned)[0] || null;
  if (typeof r.teacherCd === "object" && r.teacherCd !== null &&
      !Array.isArray(r.teacherCd)) {
    for (const [id, until] of Object.entries(r.teacherCd as Record<string, unknown>))
      if (typeof until === "number" && Number.isFinite(until))
        out.teacherCd[id] = until;
  }
  return out;
}
