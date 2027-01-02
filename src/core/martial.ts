// 무공 성장 최소 루프 (docs/martial-growth.md)
// 무공 정의는 data/martial-arts.json, 여기서는 검증·경지·수련·스승 매칭의
// 순수 규칙만 둔다. 게임 미러: src/game/martial.js (하네스 패리티 검사).
// 설계 원칙 (docs/faction-balance.md): 세 진영 모두 최고 경지 도달 가능.
// 차이는 속도·안정성·리스크의 모양이다 — 정파는 운기가 안정적이고,
// 사파는 실전이 빠르며, 마교는 전부 빠르지만 주화입마 위험이 따른다.
import { isHostileFaction } from "./faction-relations.ts";
import { uniqueDisplayName } from "./unique-npc-profiles.ts";

export type MartialKind = "sword" | "palm" | "staff" | "lightness" | "qigong" | "demon" | "hidden";
/** basic=누구나 배우는 기초 무학, common=강호/진영 무공, sect=문파 무공. */
export type MartialTier = "basic" | "common" | "sect";
/** 방향성: 대인/광역/경공/방어·내공/독·암기 (docs/martial-growth.md). */
export type MartialDirection = "duel" | "area" | "lightness" | "defense" | "hidden";
/** 출처: 문파 체계 / 강호 무학·비급 / 기연 전용. */
export type MartialOrigin = "sect" | "jianghu" | "fortune";
/** 문파 내 단계: 입문 → 중급(대표) → 상승. */
export type SectStage = "intro" | "mid" | "advanced";
export type MartialFaction = "jeongpa" | "sapa" | "magyo" | "blood" | "neutral";
export type PlayerFaction = "jeongpa" | "sapa" | "magyo" | "nangin";
/** 금기 무공 분류: 마공(흡정·혈마공류)/독공/혈공. 데이터 taboo 필드가 정한다. */
export type TabooKind = "demon" | "poison" | "blood";
export const TABOO_KINDS: TabooKind[] = ["demon", "poison", "blood"];
export const TABOO_NAMES: Record<TabooKind, string> =
  { demon: "마공", poison: "독공", blood: "혈공" };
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
  direction: MartialDirection;
  origin: MartialOrigin;
  sect?: string; // tier=sect일 때 소속 문파 id (예: huashan, 당가=dangga)
  sectStage?: SectStage; // 문파 단계 (입문/중급/상승)
  requiredRank?: number; // 전수에 필요한 문파 지위 0~2 (단계와 일치)
  requiredContribution?: number; // 정파·마교 자기 문파 전수 공헌 문턱 (24번+사파·마교 확장)
  requiredCredit?: number; // 사파 전수 신용 문턱 (사파는 공헌이 아니라 신용·대가로 연다)
  requiredMagyoRank?: number; // 마교 전수 서열 상한 (playerRank가 이 값 이하)
  teachItemId?: string; // 사파 상승 전수 물건 대가 (items.json id)
  teachItemCount?: number;
  teacherNpcId?: string; // 문파 무공 지정 스승 NPC id (이 사람만 전수한다)
  teacherName?: string; // 지정 스승 표시 이름 (안내 대사, 실제 NPC 이름과 일치)
  teacherPlace?: string; // 지정 스승이 있는 곳 (안내 대사, 사파·마교)
  specialTeacher?: boolean; // 특수 무공: 단계 스승이 아닌 특정 NPC가 전수
  guestTeachable?: boolean; // 세외 객원 전수: 소속 없이 신용·대가·단계별 허락으로 배운다
  sectName?: string; // 소속 문파 데이터가 없는 세외 세력 표시 이름
  taboo?: TabooKind; // 금기 무공: 몸 흔적·목격 대가·주화입마 가중 (docs/taboo-martial.md)
  prereq?: string; // 먼저 익혀야 하는 같은 문파 하위 단계 무공 id
  desc: string;
  manualItem: string; // data/items.json 비급 아이템 id
  bonusPerStage: MartialBonus;
  balance: MartialBalance;
}
/**
 * 습득한 무공 하나. xp가 경지를 정한다. source는 처음 배운 길.
 * stolen=소속·전수 허락 없이 문파 무공을 훔쳐 배움 (목격/사용 시 발각 대가),
 * permission=전수 허락으로 배움, exposed=훔쳐 배운 사실이 이미 발각됨.
 */
export interface LearnedArt {
  xp: number; source?: string;
  stolen?: boolean; permission?: boolean; exposed?: boolean;
  // 금기 무공이 몸에 남긴 흔적 0~100과 목격 기록. 세이브에 남아 세계가 기억한다.
  tabooTrace?: number; tabooKind?: TabooKind;
  tabooSeen?: number; tabooSeenAt?: number; // 목격 횟수/마지막 목격 gameMin
}
export interface MartialState {
  learned: Record<string, LearnedArt>;
  /** 지금 운용 중인 무공 id (최대 3개). 슬롯 밖 무공은 효과가 나지 않는다. */
  active: string[];
  focus: string | null; // 운기조식으로 수련할 무공 id (슬롯 밖이어도 수련은 된다)
  teacherCd: Record<string, number>; // npcId -> 다시 지도받을 수 있는 gameMin
  permissions: string[]; // 전수 허락을 받은 문파 무공 id (입문 단계만)
  /** 장서각·비급각 절도 쿨다운: "거점:간판" -> 다시 훔칠 수 있는 gameMin. */
  libraryCd: Record<string, number>;
}
export const emptyMartial = (): MartialState =>
  ({ learned: {}, active: [], focus: null, teacherCd: {}, permissions: [],
    libraryCd: {} });
/** 동시 운용 상한: 방향 조합(대인/광역/경공/방어/독암기) 빌드 선택의 핵심. */
export const MAX_ACTIVE_ARTS = 3;

export const MARTIAL_KINDS: MartialKind[] =
  ["sword", "palm", "staff", "lightness", "qigong", "demon", "hidden"];
export const MARTIAL_TIERS: MartialTier[] = ["basic", "common", "sect"];
export const MARTIAL_FACTIONS: MartialFaction[] =
  ["jeongpa", "sapa", "magyo", "blood", "neutral"];
export const MARTIAL_DIRECTIONS: MartialDirection[] =
  ["duel", "area", "lightness", "defense", "hidden"];
export const DIRECTION_NAMES: Record<MartialDirection, string> = {
  duel: "대인", area: "광역", lightness: "경공", defense: "방어·내공", hidden: "독·암기",
};
/** 방향을 쉬운 말로 (상세 패널 안내). 빌드 선택이 체감되게 한다. */
export const DIRECTION_EFFECT_TEXT: Record<MartialDirection, string> = {
  duel: "한 명과 싸울 때 강하다",
  area: "여럿과 싸울 때 강하고 주변 적도 함께 맞는다",
  lightness: "경공 대시에 드는 기운이 줄어든다",
  defense: "덜 다치고 내공이 빨리 찬다",
  hidden: "던지는 암기가 강해진다",
};
export const MARTIAL_ORIGINS: MartialOrigin[] = ["sect", "jianghu", "fortune"];
export const SECT_STAGES: SectStage[] = ["intro", "mid", "advanced"];
export const SECT_STAGE_NAMES: Record<SectStage, string> = {
  intro: "입문", mid: "중급", advanced: "상승",
};
/** 단계별 전수 지위 문턱: 입문 외문제자(0), 중급 정식제자(1), 상승 핵심제자(2). */
export const SECT_STAGE_RANK: Record<SectStage, number> =
  { intro: 0, mid: 1, advanced: 2 };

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

/**
 * data/martial-arts.json 검증. sectIds를 주면 문파마다 입문/중급/상승
 * 3단계 체계가 갖춰졌는지도 본다 (무당파가 화산검법을 배우는 일 방지).
 */
export function validateMartialArts(data: unknown,
    opts: { sectIds?: Iterable<string> } = {}): string[] {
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
    if (!MARTIAL_DIRECTIONS.includes(art.direction))
      errors.push(`${at}: 모르는 direction "${art.direction}"`);
    if (!MARTIAL_ORIGINS.includes(art.origin))
      errors.push(`${at}: 모르는 origin "${art.origin}"`);
    if (art.taboo !== undefined && !TABOO_KINDS.includes(art.taboo))
      errors.push(`${at}: 모르는 taboo "${art.taboo}"`);
    if (art.taboo && art.tier === "basic")
      errors.push(`${at}: 기본 무학은 금기 무공일 수 없다`);
    if (art.tier === "sect" && !art.sect)
      errors.push(`${at}: 문파 무공인데 sect(문파 id)가 없다`);
    if (art.origin === "sect" && art.tier !== "sect")
      errors.push(`${at}: 문파 출처인데 tier가 sect가 아니다`);
    if (art.tier === "sect") {
      if (art.origin !== "sect")
        errors.push(`${at}: 문파 무공인데 origin이 sect가 아니다`);
      if (!art.sectStage || !SECT_STAGES.includes(art.sectStage))
        errors.push(`${at}: 문파 단계(sectStage)가 없다`);
      else if (art.requiredRank !== SECT_STAGE_RANK[art.sectStage])
        errors.push(`${at}: requiredRank가 단계와 어긋난다`);
      // 지정 스승 체계는 전 진영 공통: 문파 무공은 정해진 한 사람만 전수한다.
      // 해금 축은 진영마다 다르다 — 정파 공헌, 사파 신용·대가, 마교 공헌+서열.
      if (!art.teacherNpcId || !art.teacherName)
        errors.push(`${at}: 문파 무공은 지정 스승(teacherNpcId/teacherName)이 있어야 한다`);
      if ((art.faction === "jeongpa" || art.faction === "blood") &&
          typeof art.requiredContribution !== "number")
        errors.push(`${at}: 정파·혈교 문파 무공은 공헌 문턱이 있어야 한다`);
      if (art.faction === "sapa" && typeof art.requiredCredit !== "number")
        errors.push(`${at}: 사파 문파 무공은 신용 문턱(requiredCredit)이 있어야 한다`);
      if (art.faction === "magyo" &&
          (typeof art.requiredContribution !== "number" ||
           typeof art.requiredMagyoRank !== "number"))
        errors.push(`${at}: 마교 문파 무공은 공헌·서열 문턱이 있어야 한다`);
      if (art.guestTeachable &&
          (art.faction !== "neutral" || typeof art.requiredCredit !== "number" ||
           !art.sectName || !art.teacherPlace))
        errors.push(`${at}: 세외 객원 무공은 neutral·신용 문턱·sectName·teacherPlace가 있어야 한다`);
      if (art.teachItemId &&
          !(Number.isInteger(art.teachItemCount) && (art.teachItemCount || 0) > 0))
        errors.push(`${at}: teachItemId가 있으면 teachItemCount가 양의 정수여야 한다`);
      if (art.sectStage !== "intro" && !art.prereq)
        errors.push(`${at}: 중급/상승 무공인데 prereq(하위 단계)가 없다`);
    } else if (art.sect || art.sectStage || art.prereq) {
      errors.push(`${at}: 문파 무공이 아닌데 sect/sectStage/prereq가 있다`);
    }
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
  // 방향성 분포: 다섯 방향 모두 있어야 빌드 선택이 성립한다
  for (const dir of MARTIAL_DIRECTIONS)
    if (!d.arts.some((a) => a.direction === dir))
      errors.push(`방향 "${dir}" 무공이 없다`);
  // prereq는 같은 문파의 바로 아래 단계여야 한다 (성장 경로)
  const byId = new Map(d.arts.map((a) => [a.id, a]));
  for (const art of d.arts) {
    if (!art.prereq) continue;
    const pre = byId.get(art.prereq);
    if (!pre) errors.push(`art[${art.id}]: prereq "${art.prereq}"가 없다`);
    else if (pre.sect !== art.sect)
      errors.push(`art[${art.id}]: prereq가 다른 문파 무공이다`);
    else if (SECT_STAGES.indexOf(pre.sectStage!) !==
        SECT_STAGES.indexOf(art.sectStage!) - 1)
      errors.push(`art[${art.id}]: prereq가 바로 아래 단계가 아니다`);
  }
  if (opts.sectIds) for (const sectId of opts.sectIds) {
    const mine = d.arts.filter((a) => a.tier === "sect" && a.sect === sectId);
    for (const stage of SECT_STAGES)
      if (!mine.some((a) => a.sectStage === stage))
        errors.push(`문파 ${sectId}: ${SECT_STAGE_NAMES[stage]} 단계 무공이 없다`);
  }
  return errors;
}

// ---------- 영구 수치 ----------
export interface MartialBonuses {
  attack: number; maxEnergy: number; energyRegen: number; maxHp: number;
}
/**
 * 운용 슬롯 정리: 배운 무공만, 중복 없이, 최대 3개.
 * active가 undefined면 구버전(전부 운용하던 시절)으로 보고 undefined를 돌려준다.
 */
export function normalizeActive(
    learned: Record<string, LearnedArt>,
    active?: Iterable<string> | null): string[] | undefined {
  if (active === undefined || active === null) return undefined;
  const out: string[] = [];
  for (const id of active)
    if (typeof id === "string" && learned?.[id] && !out.includes(id) &&
        out.length < MAX_ACTIVE_ARTS) out.push(id);
  return out;
}
/** 슬롯 밖 무공을 뺀 습득 기록. active를 안 주면 전체(구버전 호환). */
export function activeLearned(learned: Record<string, LearnedArt>,
    active?: Iterable<string> | null): Record<string, LearnedArt> {
  const slots = normalizeActive(learned, active);
  if (!slots) return learned || {};
  const out: Record<string, LearnedArt> = {};
  for (const id of slots) out[id] = learned[id];
  return out;
}
export const isActiveArt = (state: MartialState, artId: string): boolean =>
  (normalizeActive(state.learned, state.active) || []).includes(artId);
/**
 * 자동 선택 점수: 경지·숙련과 보너스 크기로 "강한 무공"을 가린다.
 * 구세이브 마이그레이션과 슬롯 자동 채우기에 쓴다 (결정적).
 */
export function artPowerScore(art: MartialArtDef | undefined,
    entry: LearnedArt | undefined): number {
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
/**
 * 구세이브(운용 슬롯 없음) 자동 선택: 강한 무공 3개.
 * 수련 지정(focus)은 플레이어 의도라 약간 우대하고, 동점이면 id 순이다.
 */
export function autoActiveArts(learned: Record<string, LearnedArt>,
    arts?: MartialArtDef[], focus?: string | null): string[] {
  const byId = new Map((arts || []).map((a) => [a.id, a]));
  const score = (id: string) => artPowerScore(byId.get(id), learned[id]) +
    (id === focus ? 25 : 0);
  const ranked = Object.keys(learned || {}).sort((x, y) =>
    score(y) - score(x) || x.localeCompare(y));
  const out: string[] = [];
  for (const id of ranked)
    if (!out.includes(id) && out.length < MAX_ACTIVE_ARTS) out.push(id);
  return out;
}
export interface ActiveChangeResult {
  state: MartialState; ok: boolean; reason: string;
  /** 슬롯이 가득 차 교체 대상을 골라야 하는가 (UI 2단계 교체). */
  needsReplace: boolean;
}
const withActive = (state: MartialState, active: string[]): MartialState => ({
  learned: state.learned, active, focus: state.focus,
  teacherCd: { ...state.teacherCd }, permissions: [...(state.permissions || [])],
  libraryCd: { ...(state.libraryCd || {}) },
});
/** 운용 켜기/끄기. 가득 찬 상태에서 켜려 하면 needsReplace로 알린다. */
export function toggleActiveArt(state: MartialState,
    artId: string): ActiveChangeResult {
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
/** 가득 찬 슬롯에서 outId를 빼고 inId를 운용한다 (자리 순서 유지). */
export function replaceActiveArt(state: MartialState, outId: string,
    inId: string): ActiveChangeResult {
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
/** 운용 목록을 통째로 정한다 (상한·중복·미습득은 걸러 낸다). */
export function setActiveArts(state: MartialState,
    ids: Iterable<string>): MartialState {
  return withActive(state, normalizeActive(state.learned, ids) || []);
}

/** 운용 중인 무공의 보너스 합 (경지 단계 × 단계당 수치). 슬롯 밖은 0. */
export function martialBonuses(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[],
    active?: Iterable<string> | null): MartialBonuses {
  const on = activeLearned(learned, active);
  const out: MartialBonuses = { attack: 0, maxEnergy: 0, energyRegen: 0, maxHp: 0 };
  for (const art of arts) {
    const entry = on[art.id];
    if (!entry) continue;
    const stage = stageOf(entry.xp || 0);
    for (const k of Object.keys(out) as (keyof MartialBonuses)[])
      out[k] += (art.bonusPerStage[k] || 0) * stage;
  }
  out.energyRegen = Math.round(out.energyRegen * 100) / 100;
  return out;
}
/**
 * 공격 속도 배율: 운용 중인 전투 무공 중 가장 빠른 것 기준, 경지에 비례해
 * 반영된다 (입문은 1/4만, 극의는 전부). 위력 높은 무공은 대체로 느리거나
 * 습득이 어렵게 데이터에서 균형을 잡는다.
 */
export function combatSpeedFactor(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[],
    active?: Iterable<string> | null): number {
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
/** 경공 대시 에너지 소모 배율: 운용 중인 경공 중 가장 가벼운 것 기준.
 * 슬롯에 경공이 없어도 기본 대시는 그대로 된다 (필수 이동 유지). */
export function dashCostFactor(
    learned: Record<string, LearnedArt>, arts: MartialArtDef[],
    active?: Iterable<string> | null): number {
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
/**
 * 방향성 상성 판정. 운용 중인 무공의 방향·경지가 전투 모양을 바꾼다.
 * - 대인(duel): 상대가 1명이면 피해 증가, 무리전에서는 보너스 없음
 * - 광역(area): 상대가 2명 이상이면 피해 증가 + 주변 적에게 스플래시
 * - 방어(defense): 받는 피해 감소
 * - 독·암기(hidden): 암기 투척 피해 증가
 * 경공은 dashCostFactor가 담당한다. 각 방향은 가장 높은 경지 하나만 센다.
 */
export interface DirectionFactors {
  damageFactor: number; splashFactor: number;
  defenseFactor: number; hiddenFactor: number;
}
export function directionFactors(learned: Record<string, LearnedArt>,
    arts: MartialArtDef[], targetCount = 1,
    active?: Iterable<string> | null): DirectionFactors {
  const on = activeLearned(learned, active);
  const bestStage: Partial<Record<MartialDirection, number>> = {};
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
/**
 * 초식: 운용 중인 무공 하나를 골라 내공(경공과 공유하는 에너지)을 써서
 * 방향별 큰 기술을 낸다. 수련 지정 무공이 운용 중이고 지금 무장 상태로
 * 쓸 수 있으면 그 무공을, 아니면 쓸 수 있는 운용 무공 중 가장 강한 것을
 * 고른다. 대인·광역·독암기는 무장이 필요하고 방어·경공은 비무장에서도
 * 쓸 수 있어, 비무장 상태에서는 방어/경공 초식으로 자연히 대체된다.
 */
export interface TechniquePlan {
  artId: string;
  direction: MartialDirection;
  stage: number;          // 경지 단계 1~4
  cost: number;           // 내공(에너지) 소모
  cooldownSec: number;    // 재사용 대기 (실시간 초)
  range: number;          // 사거리 m (경공은 0)
  arcDot: number;         // 전방 판정 cos 하한 (낮을수록 넓다)
  damageFactor: number;   // 기본 피해 배율 (방어·경공은 0)
  splashFactor: number;   // 광역 보조 대상 피해 비율
  knockback: number;      // 밀어내기 m
  poisonDps: number;      // 독 지속 피해/초 (체력 1 아래로는 내리지 않음)
  poisonSec: number;
  guardSec: number;       // 방어 초식 지속
  guardFactor: number;    // 방어 중 받는 피해 배율
  dashSec: number;        // 경공 초식 대시 지속
  dashSpeedFactor: number;
  requiresArmed: boolean;
  trainXp: number;        // 사용 시 해당 무공 수련량
}
const TECHNIQUE_BASE: Record<MartialDirection, {
  cost: number; cooldownSec: number; range: number; arcDot: number;
  damageFactor: number; splashFactor: number; knockback: number;
}> = {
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
const round3 = (v: number) => Math.round(v * 1000) / 1000;
export function techniquePlanForArt(art: MartialArtDef,
    entry: LearnedArt): TechniquePlan {
  const stage = stageOf(entry.xp || 0);
  const sectStage = art.sectStage === "advanced" ? 2
    : art.sectStage === "mid" ? 1 : 0;
  const base = TECHNIQUE_BASE[art.direction];
  const up = stage - 1;
  return {
    artId: art.id,
    direction: art.direction,
    stage,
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
export function chooseTechnique(state: MartialState, arts: MartialArtDef[],
    opts: { armed?: boolean } = {}): TechniquePlan | null {
  const byId = new Map(arts.map((a) => [a.id, a]));
  const active = normalizeActive(state.learned, state.active) || [];
  const plans = active
    .map((id) => {
      const art = byId.get(id), entry = state.learned[id];
      return art && entry ? techniquePlanForArt(art, entry) : null;
    })
    .filter((p): p is TechniquePlan => !!p);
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

/**
 * 장서각·비급각 침입 절도. 건물 종류가 꺼낼 수 있는 단계를 정한다:
 * 장서각/장경각은 입문·중급, 비급각류는 중급·상승. 정식 자격이 있는
 * 미습득 무공은 여기서 공짜로 배우지 못하고 지정 스승 전수를 유지한다.
 * 자격이 모자라거나 외인인 경우에만 비급을 훔칠 수 있고, 읽을 때 기존
 * 습득 자격 규칙이 stolen 기록을 붙인다.
 */
export type LibraryKind = "archive" | "vault";
export function classifyLibrarySign(sign: string | null | undefined):
    LibraryKind | null {
  const s = sign || "";
  if (/정보각/.test(s)) return null; // 개방 정보망과 겹쳐 비급 절도 대상 아님
  if (/비급각|비급방|비급 막사|마공각|고독방|주술방/.test(s)) return "vault";
  if (/장서각|장경각/.test(s)) return "archive";
  return null;
}
export function sectForLibraryHub(hubId: string,
    arts: MartialArtDef[]): string | null {
  if (hubId === "magyo_hq" || hubId === "magyo_outpost") return "magyo";
  if (hubId === "nanman" || hubId === "bukhae") return hubId;
  return arts.some((a) => a.tier === "sect" && a.sect === hubId) ? hubId : null;
}
export function libraryArts(arts: MartialArtDef[], sectId: string,
    kind: LibraryKind): MartialArtDef[] {
  const stages: SectStage[] = kind === "archive"
    ? ["intro", "mid"] : ["mid", "advanced"];
  return arts
    .filter((a) => a.tier === "sect" && a.sect === sectId &&
      !!a.sectStage && stages.includes(a.sectStage))
    .sort((a, b) => SECT_STAGE_RANK[a.sectStage!] -
      SECT_STAGE_RANK[b.sectStage!] || a.name.localeCompare(b.name));
}
export interface LibraryAccess {
  mode: "steal" | "formal" | "blocked";
  reason: string;
  /** 이미 익힌 무공의 숙련용 사본을 훔치는 경우. */
  copy: boolean;
}
export function libraryAccess(art: MartialArtDef,
    ctx: Omit<LearnContext, "via">): LibraryAccess {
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
export const libraryCooldownKey = (hubId: string, sign: string) =>
  `${hubId}:${sign}`;

/**
 * NPC 무공 성장. 이름·역할·직업으로 결정적으로 등급을 정하고, 게임
 * 시간이 흐르면 숙련도가 상한까지 천천히 오른다. 일반 주민은 낮은
 * 상한에서 멈춰 시간이 지나도 무림 고수가 되지 않는다. 전투를 겪으면
 * 조금 더 오르지만 상한은 그대로다.
 */
export type NpcMartialTier = "master" | "martial" | "common";
export interface NpcMartialProfile {
  tier: NpcMartialTier;
  startXp: number;
  capXp: number;
  dailyRate: number;
}
export interface NpcMartialState {
  xp: number;
  lastGameMin: number;
  hpBonus: number;    // 이미 최대 체력에 반영된 보너스 (재로드 중복 방지)
  baseMaxHp: number;  // 성장 보너스를 뺀 기준 최대 체력
}
export interface NpcMartialEffects {
  stage: number;
  hpBonus: number;
  damageBonus: number;
  speedFactor: number;
  attackCooldownFactor: number;
  label: string | null; // 무인급 이상만 경지를 드러낸다
}
const npcHash = (str: string) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function npcMartialProfile(input: {
  id?: string; name?: string; role?: string; job?: string;
  faction?: string; isElder?: boolean; magyoRung?: number | null;
}): NpcMartialProfile {
  const text = `${input.name || ""} ${input.job || ""} ${input.role || ""} ` +
    `${input.faction || ""}`;
  const master = !!input.isElder || input.role === "hero" ||
    (typeof input.magyoRung === "number" && input.magyoRung <= 8) ||
    /장로|문주|교주|호법|맹주|채주|두목|거두|독왕|스승|고수|협객|지부장|당주|좌호법|우호법|대장|ally_master/.test(text);
  const martial = master ||
    ["martial", "sapa", "bandit", "hero", "revenge", "beggar"]
      .includes(input.role || "") ||
    /무인|제자|순찰|관졸|표사|표국|도적|왈패|살수|수적|호위|문지기|경비|병사|교도|졸개|정예|간부|거지|patrol|officer|guard|escort|story/.test(text);
  const tier: NpcMartialTier = master ? "master" : martial ? "martial" : "common";
  const h = npcHash(`${input.id || ""}|${input.name || ""}|${tier}`);
  if (tier === "master")
    return { tier, startXp: 180 + (h % 141), capXp: 350, dailyRate: 1.2 };
  if (tier === "martial")
    return { tier, startXp: 20 + (h % 121), capXp: 260, dailyRate: 2 };
  return { tier, startXp: h % 36, capXp: 80, dailyRate: 0.35 };
}
export function advanceNpcMartialXp(profile: NpcMartialProfile, xp: number,
    fromGameMin: number, toGameMin: number): number {
  const cur = Math.min(profile.capXp, Math.max(0, xp || 0));
  if (!(toGameMin > fromGameMin) || cur >= profile.capXp) return cur;
  const days = (toGameMin - fromGameMin) / 1440;
  const slow = Math.max(0.18, 1 - (cur / profile.capXp) * 0.72);
  return round3(Math.min(profile.capXp,
    cur + profile.dailyRate * days * slow));
}
/** 처음 만난 NPC도 게임 시작(1일차 09:00)부터 지난 시간만큼 자라 있다. */
export function initialNpcMartialXp(profile: NpcMartialProfile,
    gameMin: number): number {
  return advanceNpcMartialXp(profile, profile.startXp, 540, gameMin);
}
export function npcMartialEffects(profile: NpcMartialProfile,
    xp: number): NpcMartialEffects {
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
export function gainNpcMartialXp(profile: NpcMartialProfile,
    state: NpcMartialState, amount: number,
    gameMin: number): NpcMartialState {
  const advanced = advanceNpcMartialXp(profile, state.xp,
    state.lastGameMin, gameMin);
  return { ...state,
    xp: round3(Math.min(profile.capXp, Math.max(0, advanced + amount))),
    lastGameMin: Math.max(state.lastGameMin, gameMin) };
}
export function sanitizeNpcMartial(raw: unknown,
    profile: NpcMartialProfile, gameMin = 540): NpcMartialState | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.xp !== "number" || !Number.isFinite(r.xp)) return null;
  const num = (v: unknown, fallback: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.min(hi, Math.max(lo, v)) : fallback;
  return {
    xp: round3(Math.min(profile.capXp, Math.max(0, r.xp))),
    lastGameMin: num(r.lastGameMin, gameMin, 0, Number.MAX_SAFE_INTEGER),
    hpBonus: Math.round(num(r.hpBonus, 0, 0, 80)),
    baseMaxHp: Math.round(num(r.baseMaxHp, 0, 0, 500)),
  };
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
  activated: boolean;   // 새로 익혀 빈 슬롯에 바로 운용됐는가
  activeFull: boolean;  // 새로 익혔지만 슬롯이 가득 차 효과 없음
}
/**
 * 무공 숙련도를 올린다 (없으면 습득=입문). 불변: 새 상태 반환.
 * 극의(MAX_XP)를 넘지 않는다.
 */
export function gainMartialXp(state: MartialState, artId: string, amount: number,
    source?: string,
    opts: { stolen?: boolean; permission?: boolean } = {}): GainResult {
  const prev = state.learned[artId];
  const prevXp = prev?.xp || 0;
  const nextXp = Math.min(MAX_XP, Math.max(0, prevXp + amount));
  const learnedNext = { ...state.learned,
      [artId]: { xp: nextXp, source: prev?.source || source,
        // 훔쳐 배운 기록은 숙련이 올라도 지워지지 않는다
        ...(prev?.stolen || opts.stolen ? { stolen: true } : {}),
        ...(prev?.permission || opts.permission ? { permission: true } : {}),
        ...(prev?.exposed ? { exposed: true } : {}),
        ...(prev?.tabooTrace ? { tabooTrace: prev.tabooTrace } : {}),
        ...(prev?.tabooKind ? { tabooKind: prev.tabooKind } : {}),
        ...(prev?.tabooSeen ? { tabooSeen: prev.tabooSeen } : {}),
        ...(prev?.tabooSeenAt !== undefined
          ? { tabooSeenAt: prev.tabooSeenAt } : {}) } };
  // 운용 슬롯: 기존 선택 유지. 구버전 상태(active 없음)는 배운 순서 앞 3개로
  // 보고(실제 로드는 sanitizeMartial이 강한 순으로 채운다), 새로 익힌 무공은
  // 빈 슬롯이 있을 때만 바로 운용한다. 가득 차면 플레이어가 교체해 고른다.
  const active = normalizeActive(learnedNext, state.active) ??
    Object.keys(state.learned).slice(0, MAX_ACTIVE_ARTS);
  const activated = !prev && active.length < MAX_ACTIVE_ARTS;
  if (activated) active.push(artId);
  const next: MartialState = {
    learned: learnedNext,
    active,
    focus: state.focus || artId, // 처음 배운 무공이 기본 수련 대상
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
/** 금기 무공 무게 0~3: 입문 1, 중급·강호 2, 상승·기연 3. 금기가 아니면 0. */
export function tabooSeverity(art: MartialArtDef): number {
  if (!art.taboo) return 0;
  if (art.sectStage === "advanced" || art.origin === "fortune") return 3;
  if (art.sectStage === "intro") return 1;
  return 2;
}
/** 수련·사용이 몸에 남기는 흔적 증가량. 비급 읽기는 습득 때만 옅게 남는다. */
export function tabooTraceGain(art: MartialArtDef, method: TrainMethod,
    learnedNew = false): number {
  const sev = tabooSeverity(art);
  if (!sev) return 0;
  if (learnedNew) return sev * 2;
  if (method === "combat") return sev * 0.6;
  if (method === "dash" || method === "meditation" || method === "teacher")
    return sev * 0.3;
  return 0;
}
/** 몸 흔적 단계 이름. 선명해질수록 목격자가 알아보기 쉽다. */
export function tabooTraceStage(trace: number): string {
  if (!(trace > 0)) return "없음";
  if (trace < 25) return "옅음";
  if (trace < 50) return "선명";
  if (trace < 75) return "깊음";
  return "골수";
}
/** 흔적이 선명하면 목격 인식 범위가 넓어진다 (기본 20m). */
export function tabooWitnessRange(trace: number): number {
  return trace >= 75 ? 30 : trace >= 50 ? 26 : trace >= 25 ? 22 : 20;
}
export function deviationRisk(playerFaction: PlayerFaction,
    art: MartialArtDef, method: TrainMethod, trace = 0): number {
  if (method === "manual" || method === "fortune") return 0; // 읽고 깨닫는 길은 안전
  let risk = 0;
  if (art.faction === "magyo") risk = playerFaction === "magyo" ? 0.015 : 0.05;
  else if (playerFaction === "magyo") risk = 0.008;
  // 금기 무공은 독공·혈공도 몸을 상하게 하고, 흔적이 깊을수록 더 위험하다
  const sev = tabooSeverity(art);
  if (sev && art.faction !== "magyo")
    risk += (art.taboo === "blood" ? 0.006 : 0.004) * sev;
  if (sev) risk += Math.min(100, Math.max(0, trace)) / 100 * 0.02;
  return Math.round(risk * 10000) / 10000;
}
/** 정파↔마교·정파↔혈교·마교↔혈교·사파↔혈교처럼 서로 원수인 진영인가 (스승 전수 거부 판정). */
export const opposingFactions = (a: string, b: string) => isHostileFaction(a, b);

// ---------- 스승 전수 ----------
export interface TeacherNpcInfo {
  id?: string; name?: string; roleTitle?: string | null; title?: string | null;
  job?: string | null; role?: string;
}
export interface TeacherContext {
  hubId?: string;      // 현재 거점 id (문파 무공 전수 판정)
  hubKind?: string;    // village/city/sect/sapa/magyo/seoe
  hubFaction?: string; // jeongpa/sapa/magyo/seoe/neutral
  sectId?: string;     // 현재 거점을 본거지로 삼는 문파 id (당가=chengdu)
  sectFaction?: MartialFaction; // 그 문파 진영 (공통 무공 목록용)
  isSectContact?: boolean; // 이 NPC가 문파 접선 창구인가 (당가 약방 등)
  npcFaction?: string;     // 접경 거점에서 이 NPC의 진영 (연락책·순찰 구분)
}
/**
 * 이 NPC가 가르칠 수 있는 무공 목록. 스승이 아니면 빈 배열.
 * 무림맹 지부장·무관 교관(ally_master)은 정파 무공, 표국주는 검법·경공,
 * 문파 본거지의 무인은 그 진영 무공, 사파 고수는 사파 무공을 전수한다.
 * 기본 무학은 어느 스승에게나 배울 수 있고, 문파 대표 무공(매화검법 등)은
 * 그 문파 본거지에서만 전수된다.
 */
/** 문파 무공의 지정 스승인가 (24번+사파·마교 확장). 지정이 없으면 기존 규칙. */
export function isDesignatedTeacher(npc: TeacherNpcInfo, art: MartialArtDef): boolean {
  if (!art.teacherNpcId) return true;
  return !!npc.id && npc.id === art.teacherNpcId;
}
/**
 * 사범·장로·문주·두목처럼 무공을 가르칠 자격 있는 직함인가.
 * 평범한 제자·무승·공양 승려·차객·순찰·문지기·왈패·졸개는 여기 걸리지 않는다.
 * (지정 스승은 이 판정과 별개로 isDesignatedTeacher가 먼저 가린다.)
 */
export function isMartialInstructor(npc: TeacherNpcInfo): boolean {
  const text = `${npc?.roleTitle || npc?.title || ""} ${npc?.name || ""}`;
  return /사범|교관|강사|장문인|문주|방주|방장 스님|장로|좌주|법사|당주|채주|두목|거두|혈운관 대장|마교 호법|수제자|연무장 사형|고수/.test(text);
}
/**
 * 사파 고수 문하의 스승 본인. 조직(녹림/흑도/수로채)과 달리 문하는
 * 스승 한 사람이 입문→상승을 전부 전수하므로, 그 인물이 월드에 서 있어야
 * 한다. 게임 미러(src/game/martial.js)가 거점 로드 시 이 표로 스폰한다.
 * spot은 거점 안 좌표 [x, z] (충돌 회피는 게임 쪽 safeSpawnNear).
 */
export interface DesignatedTeacherNpc {
  npcId: string; name: string; hubId: string; sectId: string;
  spot: [number, number]; color: number; line: string;
}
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
export const SAPA_MASTER_TEACHERS: DesignatedTeacherNpc[] = SAPA_MASTER_TEACHER_DEFS.map((d) => ({
  ...d, name: uniqueDisplayName(d.npcId),
}));
export function teacherArtsForNpc(npc: TeacherNpcInfo, arts: MartialArtDef[],
    ctx: TeacherContext = {}): MartialArtDef[] {
  const job = npc.job || "";
  const basic = arts.filter((a) => a.tier === "basic");
  const common = (f: MartialFaction) =>
    arts.filter((a) => a.faction === f && a.tier === "common");
  const neutralCommon = common("neutral");
  const dedup = (list: MartialArtDef[]) =>
    [...new Map(list.map((a) => [a.id, a])).values()];
  // 은거 고수는 강호·기연 무공만 전수한다. 남의 문파 절기를 가르치지 않는다.
  if (job === "master") return arts.filter((a) => a.tier !== "sect");
  // 지정 스승(장서각지기·정보원 거지 등)은 무인 역할이 아니어도 그 무공만은
  // 전수한다. 특수 무공은 그 한 사람에게만 배울 수 있다 (24번).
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
  // 문파 대표 무공은 그 문파 본거지의 접선 창구만 전수한다 (화산 매화검법,
  // 성도 당가 약방의 추혼침법 등). sect 필드는 문파 id이며, 구 데이터의
  // 거점 id와도 대조한다 (화산 등 본거지=문파 id인 경우).
  if ((ctx.hubId || ctx.sectId) &&
      (npc.role === "martial" || ctx.isSectContact)) {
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
  // 아래 진영 공통 무공 전수는 실제 사범·장로·문주·두목 같은 교관급만 받는다
  // (평범한 문파원·졸개에게 "무공 전수 청하기"가 붙지 않게).
  const instructor = isMartialInstructor(npc);
  if (ctx.hubKind === "sect" && npc.role === "martial" && instructor)
    return dedup([...basic, ...common("jeongpa"), ...neutralCommon]);
  if (ctx.hubKind === "magyo" && npc.role === "martial" && instructor)
    // 마교 문파 무공도 지정 스승만 전수한다 (감독·다른 서열은 안내만)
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
/** 전수 비용(냥): 같은 진영이면 싸고, 남의 진영 무공은 비싸다. 원수 진영은 거부. */
export function teachCost(art: MartialArtDef, playerFaction: PlayerFaction,
    alreadyLearned: boolean, stage = 1,
    opts: { discount?: number; ownSect?: boolean; credit?: number } = {}): number | null {
  if (opposingFactions(playerFaction, art.faction)) return null; // 스승이 거부
  // 정파·마교·혈교 자기 문파 전수·지도는 돈이 아니라 공헌(마교는 서열까지)으로
  // 연다. 사파는 자기 문하라도 대가를 치른다 — 신용이 높으면 깎아 준다.
  if (opts.ownSect && art.tier === "sect" &&
      (art.faction === "jeongpa" || art.faction === "magyo" || art.faction === "blood")) return 0;
  const difficulty = art.balance?.learnDifficulty ?? 3;
  const creditDiscount = art.faction === "sapa" || art.guestTeachable
    ? ((opts.credit || 0) >= 50 ? 0.3 : (opts.credit || 0) >= 35 ? 0.15 : 0) : 0;
  const discount = Math.min(0.9, Math.max(0, (opts.discount || 0) + creditDiscount));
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

// ---------- 습득 자격·훔쳐 배우기·전수 허락 ----------
export type LearnVia = "teacher" | "manual" | "fortune" | "origin";
export interface LearnContext {
  sectId?: string | null;   // 현재 소속 문파
  rank?: number;            // 현재 문파 지위 0~3
  contribution?: number;    // 현재 문파 공헌 (정파·마교 전수 문턱)
  credit?: number;          // 신용 (사파 전수 문턱, 스승 거래에서만)
  magyoRank?: number;       // 마교 서열 (작을수록 높다, 마교 전수 문턱)
  teacherGrudge?: number;   // 지정 스승이 나에게 품은 원한 (은원 장부)
  learned?: Record<string, LearnedArt>;
  permissions?: string[];   // 전수 허락 받은 무공 id
  via: LearnVia;
}
/** 사파 스승이 원한 때문에 전수를 거부하는 문턱 (은원 장부 amount). */
export const TEACHER_GRUDGE_REFUSE = 10;
export interface LearnEligibility {
  ok: boolean;        // 이 길로 배울 수 있는가 (스승은 거부할 수 있다)
  stolen: boolean;    // 배우면 훔쳐 배운 것으로 기록되는가
  permission: boolean;
  reason: string;     // 거부/경고 사유 (UI 표시용)
}
/**
 * 습득 자격 판정. 문파 무공은 그 문파 소속(지위+하위 단계 충족)이거나
 * 전수 허락이 있어야 정당하게 배운다 (무당파가 화산검법을 익히면 이상하다).
 * 스승은 자격 없는 자에게 전수하지 않지만, 비급·기연으로 몰래 익히는 길은
 * 열려 있고 그 경우 훔쳐 배운 것으로 기록되어 발각 시 대가가 따른다.
 * 강호·기연 무공(문파 외)은 누구나 정당하게 배울 수 있다.
 */
export function learnEligibility(art: MartialArtDef,
    ctx: LearnContext): LearnEligibility {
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
  // 마교 서열: 자리가 자격이다. 서열 없이 마공을 익히면(비급 포함) 교율 위반.
  const magyoRankOk = art.faction !== "magyo" ||
    typeof art.requiredMagyoRank !== "number" ||
    (ctx.magyoRank ?? 99) <= art.requiredMagyoRank;
  // 사파 신용·스승 원한은 거래 게이트다. 비급으로 익히는 길까지
  // 훔쳐 배우기로 만들지 않는다 (사파는 비급 거래가 일상이다).
  const creditOk = (art.faction !== "sapa" && !art.guestTeachable) || ctx.via !== "teacher" ||
    typeof art.requiredCredit !== "number" ||
    (ctx.credit || 0) >= art.requiredCredit;
  const grudgeOk = (art.faction !== "sapa" && !art.guestTeachable) || ctx.via !== "teacher" ||
    (ctx.teacherGrudge || 0) < TEACHER_GRUDGE_REFUSE;
  const prereqOk = !art.prereq || !!ctx.learned?.[art.prereq];
  if (isMember && rankOk && contributionOk && magyoRankOk && creditOk &&
      grudgeOk && prereqOk) return no;
  const stageName = art.sectStage ? SECT_STAGE_NAMES[art.sectStage] : "";
  const reason = !isMember
    ? `${art.name}은(는) ${art.sectName || art.sect}의 ${stageName} 무공이라 소속·전수 허락 없이는 정당하게 배울 수 없다`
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
  // 비급/기연으로 몰래 익히기: 소속원의 지위·단계 미달도 규율 위반이다
  return { ok: true, stolen: true, permission: false, reason };
}
/** 전수 허락 조건: 입문 단계만, 같은 진영·높은 평판·원한 없음·기부. */
export const PERMISSION_STANDING = 50;
export const PERMISSION_COST = 100;
export const PERMISSION_CREDIT = 35; // 사파 전수 허락 신용 문턱
export function permissionCost(art: MartialArtDef): number {
  return art.guestTeachable
    ? PERMISSION_COST * (art.sectStage === "advanced" ? 3
      : art.sectStage === "mid" ? 2 : 1)
    : PERMISSION_COST;
}
export function permissionEligibility(art: MartialArtDef, ctx: {
  playerFaction: PlayerFaction; standing: number; sectGrudge: number;
  credit?: number;
  sectId?: string | null; permissions?: string[];
  learned?: Record<string, LearnedArt>;
}): { ok: boolean; reason: string } {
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
  // 허락의 잣대도 진영마다 다르다: 정파는 평판, 사파는 신용,
  // 마교는 협객의 이름이 높지 않은 자만 경계를 푼다.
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
export interface ExposureConsequence {
  sectGrudge: number;    // 무공 주인 문파 원한 (본거지 sectGrudges)
  factionGrudge: number; // 주인 진영 원한
  standingLoss: number;
  creditLoss: number;
  expel: boolean;        // 소속 문파에서 파문되는가
  pursuit: boolean;      // 주인 문파 추격·적대 (원한 25+ 구간 진입)
  heat: number;          // 관아 주목도 (소문이 퍼지는 속도·협객 개입)
  ledgerGrudge: number;  // 목격자/주인 문파 대표 은원 장부 원한
  rumor: boolean;        // 목격자 기억에 남아 소문으로 퍼지는가
  traceGain: number;     // 발각으로 몸 흔적이 더 선명해지는 양 (금기만)
}
/**
 * 훔쳐 배운 무공이 목격/사용으로 발각됐을 때의 대가.
 * 단계가 높을수록 무겁다. 다른 문파 소속원이 훔쳐 배우면 파문되고,
 * 소속 문파의 상승 무공을 지위 없이 몰래 익혀도 파문이다.
 * 주인 문파 원한이 25를 넘으면 본거지에서 추격·적대 구간에 들어간다
 * (hostility baseAlertStage 규칙과 연결).
 */
export function exposureConsequence(art: MartialArtDef, ctx: {
  playerSectId?: string | null;
}): ExposureConsequence {
  const stage = art.sectStage || "intro";
  const base = stage === "advanced" ? { grudge: 55, standing: 15 }
    : stage === "mid" ? { grudge: 35, standing: 10 }
    : { grudge: 20, standing: 5 };
  const ownSect = !!ctx.playerSectId && ctx.playerSectId === art.sect;
  const otherSect = !!ctx.playerSectId && ctx.playerSectId !== art.sect;
  // 훔친 무공이 금기까지 겹치면 문파 반응이 더 무겁다: 정파 눈총(평판)과
  // 소문·은원이 함께 남고, 몸 흔적도 선명해져 다음 목격이 쉬워진다.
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

export interface TabooWitnessConsequence {
  standingLoss: number;   // 정파 눈총: 평판 하락
  creditLoss: number;     // 사파 안에서도 신용이 깎이는 경우
  jeongpaGrudge: number;  // 정파 진영 원한 (토벌 우선순위 축)
  heat: number;           // 관아 주목도
  ledgerGrudge: number;   // 목격자 은원 장부 원한
  rumor: boolean;
  traceGain: number;
  exempt: boolean;        // 교내 마공·자기 문파 안 독공처럼 정당해 대가 없음
}
/** 금기 무공 목격 재발 방지 쿨다운 (게임 분, 하루). 흔적 자체는 계속 쌓인다. */
export const TABOO_WITNESS_COOLDOWN_MIN = 1440;
/**
 * 금기 무공을 무인 목격자 앞에서 쓴 대가. 훔쳐 배우기와 달리 정당하게
 * 배웠어도(당가 독공·마교 마공) 강호의 눈은 남는다. 단 자기 본거지
 * 안에서는 정당하다: 마교인이 교내에서 마공을, 당가 소속원이 당가에서
 * 독공을 쓰는 것은 대가가 없다. 목격이 반복될수록 소문이 굳어 대가가
 * 커진다 (seenCount 가중, 최대 3배).
 */
export function tabooWitnessConsequence(art: MartialArtDef, ctx: {
  playerFaction: PlayerFaction;
  playerSectId?: string | null;
  hubFaction?: string;    // 현재 거점 진영 (야외면 neutral)
  hubSectId?: string | null; // 현재 거점 본거지 문파
  seenCount?: number;     // 이 무공이 이미 목격된 횟수
}): TabooWitnessConsequence {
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
  // 사파 골목 안 독공·혈공은 눈총만으로 끝나지만, 마공은 어디서든 무겁다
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

// ---------- 세이브 정리 ----------
/** 세이브/외부 입력 정리: 모르는 무공·이상한 숙련도는 버린다 (구버전 호환). */
export function sanitizeMartial(raw: unknown,
    validIds?: Iterable<string | MartialArtDef>): MartialState {
  const out = emptyMartial();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  // 무공 정의 배열을 주면 구세이브 자동 선택을 강한 순으로 할 수 있다.
  const defs = validIds ? [...validIds].filter(
    (v): v is MartialArtDef => typeof v === "object" && v !== null) : [];
  const valid = validIds ? new Set([...validIds].map(
    (v) => typeof v === "string" ? v : v.id)) : null;
  const r = raw as { learned?: unknown; active?: unknown; focus?: unknown;
    teacherCd?: unknown; permissions?: unknown; libraryCd?: unknown };
  if (typeof r.learned === "object" && r.learned !== null && !Array.isArray(r.learned)) {
    for (const [id, entry] of Object.entries(r.learned as Record<string, unknown>)) {
      if (valid && !valid.has(id)) continue;
      const e = entry as { xp?: unknown; source?: unknown;
        stolen?: unknown; permission?: unknown; exposed?: unknown;
        tabooTrace?: unknown; tabooKind?: unknown;
        tabooSeen?: unknown; tabooSeenAt?: unknown };
      if (typeof e !== "object" || e === null) continue;
      if (typeof e.xp !== "number" || !Number.isFinite(e.xp)) continue;
      const clean: LearnedArt = {
        xp: Math.min(MAX_XP, Math.max(0, e.xp)),
        source: typeof e.source === "string" ? e.source : undefined,
      };
      if (e.stolen === true) clean.stolen = true;
      if (e.permission === true) clean.permission = true;
      if (e.exposed === true) clean.exposed = true;
      if (typeof e.tabooTrace === "number" && Number.isFinite(e.tabooTrace) &&
          e.tabooTrace > 0)
        clean.tabooTrace = Math.min(100, e.tabooTrace);
      if (typeof e.tabooKind === "string" &&
          TABOO_KINDS.includes(e.tabooKind as TabooKind))
        clean.tabooKind = e.tabooKind as TabooKind;
      if (typeof e.tabooSeen === "number" && Number.isFinite(e.tabooSeen) &&
          e.tabooSeen > 0)
        clean.tabooSeen = Math.floor(e.tabooSeen);
      if (typeof e.tabooSeenAt === "number" &&
          Number.isFinite(e.tabooSeenAt) && e.tabooSeenAt >= 0)
        clean.tabooSeenAt = e.tabooSeenAt;
      out.learned[id] = clean;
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
  // 구버전 세이브에는 libraryCd가 없다 (빈 기록으로 호환)
  if (typeof r.libraryCd === "object" && r.libraryCd !== null &&
      !Array.isArray(r.libraryCd)) {
    for (const [key, until] of Object.entries(
        r.libraryCd as Record<string, unknown>))
      if (key && typeof until === "number" && Number.isFinite(until) &&
          until >= 0)
        out.libraryCd[key] = until;
  }
  // 구버전 세이브에는 permissions가 없다 (빈 배열로 호환)
  if (Array.isArray(r.permissions))
    out.permissions = [...new Set(r.permissions.filter(
      (id): id is string => typeof id === "string" && (!valid || valid.has(id))))];
  // 운용 슬롯: 새 세이브는 선택 그대로(상한·중복·미습득 정리), 구세이브
  // (active 없음)는 강한 무공 3개를 자동 선택해 로드한다.
  out.active = Array.isArray(r.active)
    ? (normalizeActive(out.learned,
        r.active.filter((id): id is string => typeof id === "string")) || [])
    : autoActiveArts(out.learned, defs.length ? defs : undefined, out.focus);
  return out;
}
