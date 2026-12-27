// 데이터 기반 의뢰 (docs/quests.md, docs/hub-reference-city.md).
// 퀘스트 종류는 data/quests.json 퀘스트 풀 템플릿에 둔다 (거점 레이아웃 아님).
// 시점(6게임시간 단위)·조건·확률·쿨다운으로 가용 의뢰가 결정적 시드 랜덤으로
// 생성되고, 수락한 인스턴스는 정의 스냅샷을 들고 거점을 떠나도 유지된다.
// 완료 보상은 돈만이 아니라 평판·신용·은원으로 기록한다.
// 기존 객잔 의뢰 2종(bandit_hunt/delivery)은 systems.ts에 그대로 둔다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md).
import type { WorldState } from "./types.ts";
import { addLedger, clampStanding } from "./systems.ts";
import { addItem } from "./economy.ts";
import { questGiverAvailable } from "./schedule.ts";
import { frontQuestGoldFactor } from "./frontline.ts";
import {
  emptyOrgVault, orgQuestHubId, orgVaultByHub, refundOrgQuestReward,
  reserveOrgQuestReward, settleOrgQuestReward,
} from "./org-vault.ts";

export type QuestStageType = "talk" | "collect" | "defeat" | "reach";
export interface QuestStageDef {
  type: QuestStageType;
  /** talk/defeat 대상 NPC id, collect 수집물 태그 */
  target: string;
  /** collect 필요 개수 (기본 1) */
  count?: number;
  /** HUD/메뉴에 보이는 단계 안내 */
  text: string;
  /** 단계 완료 시 토스트/대사 */
  doneText?: string;
  /** talk/defeat 대상이 있는 거점 (장거리 전달 등). 없으면 수주 거점 */
  hubId?: string;
  /** reach/collect_field/defeat_spawn_field 야외 지점 (월드 좌표) */
  worldX?: number;
  worldZ?: number;
  radius?: number;
  /** 수집물/조사 지점 표시 이름 */
  label?: string;
  /** 수락/거점 진입 시 스폰해야 하는 대상 (수집물·적) */
  spawn?: { kind: "collect" | "foe"; where: "hub" | "field"; name: string; count: number;
    /** 스폰 적의 대사 (비무 도전·취객 등, 없으면 도적 기본 대사) */
    line?: string };
}
export interface QuestRewardDef {
  gold?: number;
  standing?: number; // 평판 단일 축 변동
  credit?: number;   // 신용 변동
  gratitude?: number; // 의뢰인이 플레이어에게 지는 은혜
  grudge?: number;    // 의뢰인이 플레이어에게 품는 원한 (뒷거래 등)
  reason?: string;    // 은원 장부 사유
  items?: { item: string; count: number }[]; // 아이템 보상 (인벤토리로)
}
export interface QuestDef {
  id: string;
  title: string;
  /** 수주 경로: inn/bureau/office/pharmacy/alley/sect/rumor/field 등 */
  source: string;
  giver: string; // 수주 NPC id (같은 거점 레이아웃 npcs에 있어야 한다)
  desc: string;
  stages: QuestStageDef[];
  reward: QuestRewardDef;
  /** 보따리 열기 같은 사파식 해법: 열면 금화 획득·신용 하락·완료 보상 감소 */
  openable?: { gold: number; creditLoss: number; rewardGold: number };
  abandonCreditLoss?: number; // 기본 5
  // 퀘스트 풀 인스턴스 메타 (data/quests.json 템플릿에서 생성)
  templateId?: string;
  scope?: QuestScope;
  originHubId?: string;
  destHubId?: string;
  giverName?: string;
  cooldownDays?: number;
  /** 조직 의뢰면 보상금을 치를 사파 조직 거점 (org-vault.ts). */
  orgHubId?: string | null;
}
export interface QuestProgress {
  questId: string;
  state: "active" | "done" | "abandoned";
  stage: number;   // 현재 단계 인덱스
  count: number;   // 현재 collect 단계 수집 수
  opened: boolean;
  acceptedGameMin: number;
  /** 수락한 인스턴스 정의 스냅샷 (거점을 떠나도 단계·보상이 유지된다) */
  def?: QuestDef;
  /** 수락 때 조직 금고에서 떼어 둔 보상 예약분. */
  orgReservedGold?: number;
  orgReservedItems?: { item: string; count: number }[];
  orgMissingItems?: { item: string; count: number }[];
}

const STAGE_TYPES = new Set(["talk", "collect", "defeat", "reach"]);

/** 의뢰 정의 검증. npcIds가 있으면 수주/대상 NPC 존재까지 확인한다. */
export function validateQuestDefs(defs: unknown, npcIds?: string[]): string[] {
  const errors: string[] = [];
  if (defs === undefined) return errors;
  if (!Array.isArray(defs)) return ["quests가 배열이 아니다"];
  const seen = new Set<string>();
  for (const def of defs as QuestDef[]) {
    const at = `quest[${def?.id ?? "?"}]`;
    if (!def.id || !def.title || !def.giver || !def.desc) {
      errors.push(`${at}: id/title/giver/desc 누락`); continue;
    }
    if (seen.has(def.id)) errors.push(`${at}: id 중복`);
    seen.add(def.id);
    if (npcIds && !npcIds.includes(def.giver))
      errors.push(`${at}: 수주 NPC "${def.giver}"가 거점에 없다`);
    if (!Array.isArray(def.stages) || def.stages.length === 0) {
      errors.push(`${at}: stages 없음`); continue;
    }
    for (const st of def.stages) {
      if (!STAGE_TYPES.has(st.type)) errors.push(`${at}: 모르는 단계 타입 "${st.type}"`);
      if (!st.target || !st.text) errors.push(`${at}: 단계 target/text 누락`);
      if ((st.type === "talk" || st.type === "defeat") && npcIds && !st.hubId && !st.spawn && !npcIds.includes(st.target))
        errors.push(`${at}: 단계 대상 NPC "${st.target}"가 거점에 없다`);
      if (st.type === "collect" && st.count !== undefined && !(st.count >= 1))
        errors.push(`${at}: collect count 이상`);
    }
    const r = def.reward || {};
    if (!r.gold && !r.standing && !r.credit && !r.gratitude && !r.grudge)
      errors.push(`${at}: 보상이 비어 있다 (돈만이 아닌 평판/신용/은원 중 하나는 있어야 한다)`);
  }
  return errors;
}

export function newQuestProgress(def: QuestDef, gameMin: number): QuestProgress {
  return { questId: def.id, state: "active", stage: 0, count: 0,
    opened: false, acceptedGameMin: gameMin };
}


function orgRecordFor(state: WorldState, def: QuestDef) {
  const hubId = orgQuestHubId(def);
  if (!hubId || !state.orgVaults) return null;
  const org = orgVaultByHub(hubId)!;
  const rec = state.orgVaults[hubId] ||=
    emptyOrgVault(org, state.gameMinutes);
  return { org, rec };
}
/** 조직 의뢰 수락 시 금고 보상 예약. 조직 의뢰가 아니거나 금고 상태가 없으면 null. */
export function reserveQuestReward(
  state: WorldState, def: QuestDef, prog: QuestProgress,
) {
  const found = orgRecordFor(state, def);
  if (!found) return null;
  const result = reserveOrgQuestReward(found.rec, {
    gold: def.reward.gold || 0, items: def.reward.items || [],
    gameMin: state.gameMinutes, title: def.title });
  prog.orgReservedGold = result.reservedGold;
  prog.orgReservedItems = result.reservedItems;
  prog.orgMissingItems = result.missingItems;
  return { org: found.org, rec: found.rec, ...result };
}

/** 현재 단계. 완료/포기했으면 null. */
export function currentStage(def: QuestDef, prog: QuestProgress): QuestStageDef | null {
  if (prog.state !== "active") return null;
  return def.stages[prog.stage] || null;
}

/**
 * 단계 진행 판정 (순수 함수). 이벤트가 현재 단계와 맞으면 진행도를 갱신하고
 * "advanced"(다음 단계) / "completed"(전 단계 완료) / null(무관)을 반환한다.
 * 완료 보상 적용은 applyQuestReward가 따로 한다 (렌더러 토스트와 분리).
 */
export function advanceQuest(
  def: QuestDef, prog: QuestProgress,
  event: { type: QuestStageType; target: string },
): "advanced" | "completed" | null {
  const st = currentStage(def, prog);
  if (!st || st.type !== event.type || st.target !== event.target) return null;
  if (st.type === "collect" || (st.type === "defeat" && (st.count || 1) > 1)) {
    prog.count++;
    if (prog.count < (st.count || 1)) return "advanced"; // 수집/토벌 중 (단계 유지)
  }
  prog.stage++;
  prog.count = 0;
  if (prog.stage >= def.stages.length) {
    prog.state = "done";
    return "completed";
  }
  return "advanced";
}

/** 완료 보상 적용: 금화·평판·신용·은원·아이템. 반환: 실제 받은 금화.
 * 조직 의뢰는 예약분+금고 잔액에서 치르고, 모자란 몫은 조직 빚으로 남는다. */
export function applyQuestReward(
  state: WorldState, def: QuestDef, prog: QuestProgress,
  opts: { itemPrices?: Record<string, number> } = {},
): number {
  const p = state.player, r = def.reward || {};
  let gold = r.gold || 0;
  if (prog.opened && def.openable) gold = def.openable.rewardGold;
  const orgFound = orgRecordFor(state, def);
  let grantItems = r.items || [];
  if (orgFound) {
    const settled = settleOrgQuestReward(orgFound.rec, {
      dueGold: gold, reservedGold: prog.orgReservedGold || 0,
      missingItems: prog.orgMissingItems || [], itemPrices: opts.itemPrices,
      gameMin: state.gameMinutes, title: def.title });
    gold = settled.paidGold;
    grantItems = [...(prog.orgReservedItems || []), ...settled.grantedItems];
    prog.orgReservedGold = 0; prog.orgReservedItems = []; prog.orgMissingItems = [];
  }
  p.gold += gold;
  if (r.standing) p.reputation.standing = clampStanding(p.reputation.standing + r.standing);
  if (r.credit) p.reputation.credit = Math.max(0, Math.min(100, p.reputation.credit + r.credit));
  const reason = r.reason || def.title;
  if (r.gratitude) addLedger(state, def.giver, p.id, "gratitude", r.gratitude, reason);
  if (r.grudge) addLedger(state, def.giver, p.id, "grudge", r.grudge, reason);
  if (prog.opened && def.openable)
    addLedger(state, def.giver, p.id, "grudge", 10, "맡긴 물건이 열려 있었다");
  for (const ri of grantItems) p.inventory = addItem(p.inventory || {}, ri.item, ri.count);
  return gold;
}

/** 포기 대가: 신용 하락 + 의뢰인 원한 소량 (docs/quests.md). */
export function applyQuestAbandon(state: WorldState, def: QuestDef, prog: QuestProgress): void {
  const orgFound = orgRecordFor(state, def);
  if (orgFound) {
    refundOrgQuestReward(orgFound.rec, {
      reservedGold: prog.orgReservedGold || 0,
      reservedItems: prog.orgReservedItems || [],
      gameMin: state.gameMinutes, title: def.title });
    prog.orgReservedGold = 0; prog.orgReservedItems = []; prog.orgMissingItems = [];
  }
  prog.state = "abandoned";
  const p = state.player;
  p.reputation.credit = Math.max(0,
    p.reputation.credit - (def.abandonCreditLoss ?? 5));
  addLedger(state, def.giver, p.id, "grudge", 5, "의뢰를 저버림");
}

/** 보따리 열기 (사파식 해법): 내용물 획득, 신용 하락, 완료 보상 감소. */
export function applyQuestOpen(state: WorldState, def: QuestDef, prog: QuestProgress): boolean {
  if (!def.openable || prog.opened || prog.state !== "active") return false;
  prog.opened = true;
  state.player.gold += def.openable.gold;
  state.player.reputation.credit = Math.max(0,
    state.player.reputation.credit - def.openable.creditLoss);
  return true;
}

// ---------- 퀘스트 풀 (data/quests.json 템플릿 → 시점별 가용 의뢰) ----------
// 모두 항상 가능한 게 아니다: 6게임시간 단위 구간(period)마다 템플릿×의뢰인
// 조합이 결정적 시드 해시로 확률 등장/소멸하고, 조건(소속·평판·신용·거점
// 종류·구역·시간대)과 쿨다운을 통과한 것만 의뢰인이 그때그때 낸다.
// 같은 템플릿도 대상·장소·개수·보상이 변형된다. 게임 미러: src/game/quests.js
export type QuestScope = "hub" | "field" | "long";
export interface NpcMatch {
  jobs?: string[]; roles?: string[]; zoneKinds?: string[]; npcIds?: string[];
}
export interface QuestStageSpec {
  kind: "talk_target" | "talk_giver" | "collect_hub" | "collect_field" |
    "defeat_target" | "defeat_spawn_hub" | "defeat_spawn_field" |
    "reach_field" | "deliver_dest";
  text: string;
  doneText?: string;
  target?: NpcMatch;
  count?: [number, number];
  distance?: [number, number]; // 야외 지점/목적지 거리 (월드 m)
  foeNames?: string[];
  foeLines?: string[]; // 스폰 적 대사 변형 (비무·소란 등 성격 표현)
  dest?: { kinds?: string[]; templates?: string[]; factions?: string[] };
}
export interface QuestTemplate {
  id: string;
  scope: QuestScope;
  source: string;
  titles: string[];
  descs: string[];
  giver: NpcMatch;
  stages: QuestStageSpec[];
  reward: { goldRange: [number, number]; standing?: number; credit?: number;
    gratitude?: number; grudge?: number; reason?: string;
    /** 확률로 섞이는 아이템 보상 (인스턴스 생성 시 결정적 주사위) */
    rewardItems?: { item: string; count: number; chance: number }[] };
  chance: number;       // 구간마다 등장 확률 0..1
  cooldownDays: number; // 완료/포기 후 같은 거점에서 다시 나오기까지
  conditions?: {
    playerFactions?: string[]; minStanding?: number; maxStanding?: number;
    minCredit?: number; hubKinds?: string[]; hubTemplates?: string[];
    hubFactions?: string[]; hubIds?: string[]; excludeHubIds?: string[];
    phases?: string[]; // 새벽/아침/낮/황혼/밤
    frontMin?: number; frontMax?: number; // 접경 전선 세력도 범위 (frontline.ts)
    supplyMax?: number; // 접경 보급이 이 이하일 때만 (보급 의뢰)
  };
  items?: string[];
  places?: string[];
  openable?: boolean;
  crossZone?: boolean; // true인 소수 템플릿만 구역 경계를 넘는 대상을 고른다 (기본은 같은 구역 우선)
}
export interface QuestNpcInfo {
  id: string; name: string; job?: string | null; role?: string; zoneKind?: string | null;
}
export interface QuestHubInfo {
  id: string; name: string; kind: string; template: string; faction: string;
  worldX: number; worldZ: number; npcs: QuestNpcInfo[];
}
export interface QuestGenContext {
  seed: number;
  gameMin: number;
  faction: string;
  standing: number;
  credit: number;
  hub: QuestHubInfo;
  locations: QuestHubInfo[]; // 장거리 목적지 후보 (월드 좌표·NPC 포함)
  cooldownUntil: Record<string, number>; // "templateId@hubId" -> gameMin
  activeTemplateIds: string[];           // 이미 진행 중인 템플릿은 중복 제안 안 함
  frontBalance?: number; // 접경 전선 세력도 (frontline.ts, 없으면 0)
  frontSupply?: number;  // 접경 보급 (없으면 50)
}
export const QUEST_REFRESH_GAME_MIN = 360; // 6게임시간마다 의뢰 목록이 바뀐다
export const questPeriodOf = (gameMin: number) =>
  Math.floor(Math.max(0, gameMin) / QUEST_REFRESH_GAME_MIN);
export const questCooldownKey = (templateId: string, hubId: string) =>
  `${templateId}@${hubId}`;

/** 결정적 시드 RNG (문자열 키 → 0..1 수열). 같은 시점·같은 키는 같은 값. */
export function questRng(key: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let seed = h >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(rng: () => number, arr: T[]): T =>
  arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
const rangeInt = (rng: () => number, [lo, hi]: [number, number]) =>
  lo + Math.floor(rng() * (hi - lo + 1));

export function phaseOfGameMin(gameMin: number): string {
  const hour = Math.floor((Math.max(0, gameMin) % 1440) / 60);
  return hour >= 5 && hour < 7 ? "새벽" : hour >= 7 && hour < 11 ? "아침" :
    hour >= 11 && hour < 17 ? "낮" : hour >= 17 && hour < 19 ? "황혼" : "밤";
}
export function npcMatches(npc: QuestNpcInfo, m?: NpcMatch): boolean {
  if (!m) return true;
  if (m.npcIds && !m.npcIds.includes(npc.id)) return false;
  if (m.jobs && !(npc.job && m.jobs.includes(npc.job)) &&
      !(m.roles && npc.role && m.roles.includes(npc.role))) return false;
  if (!m.jobs && m.roles && !(npc.role && m.roles.includes(npc.role))) return false;
  if (m.zoneKinds && !(npc.zoneKind && m.zoneKinds.includes(npc.zoneKind))) return false;
  return true;
}
function templateConditionsOk(t: QuestTemplate, ctx: QuestGenContext): boolean {
  const c = t.conditions || {};
  if (c.playerFactions && !c.playerFactions.includes(ctx.faction)) return false;
  if (c.minStanding !== undefined && ctx.standing < c.minStanding) return false;
  if (c.maxStanding !== undefined && ctx.standing > c.maxStanding) return false;
  if (c.minCredit !== undefined && ctx.credit < c.minCredit) return false;
  if (c.hubKinds && !c.hubKinds.includes(ctx.hub.kind)) return false;
  if (c.hubTemplates && !c.hubTemplates.includes(ctx.hub.template)) return false;
  if (c.hubFactions && !c.hubFactions.includes(ctx.hub.faction)) return false;
  if (c.hubIds && !c.hubIds.includes(ctx.hub.id)) return false;
  if (c.excludeHubIds && c.excludeHubIds.includes(ctx.hub.id)) return false;
  if (c.phases && !c.phases.includes(phaseOfGameMin(ctx.gameMin))) return false;
  if (c.frontMin !== undefined && (ctx.frontBalance ?? 0) < c.frontMin) return false;
  if (c.frontMax !== undefined && (ctx.frontBalance ?? 0) > c.frontMax) return false;
  if (c.supplyMax !== undefined && (ctx.frontSupply ?? 50) > c.supplyMax) return false;
  if ((ctx.cooldownUntil[questCooldownKey(t.id, ctx.hub.id)] || 0) > ctx.gameMin)
    return false;
  if (ctx.activeTemplateIds.includes(t.id)) return false;
  return true;
}
/** 단계 대상/목적지가 실제로 존재하는지 (완료 불가능한 의뢰를 내지 않는다). */
function stageFeasible(t: QuestTemplate, ctx: QuestGenContext, giver: QuestNpcInfo): boolean {
  for (const st of t.stages) {
    if (st.kind === "talk_target" || st.kind === "defeat_target") {
      if (!ctx.hub.npcs.some((n) => n.id !== giver.id && npcMatches(n, st.target)))
        return false;
    } else if (st.kind === "deliver_dest") {
      if (!destCandidates(t, st, ctx).length) return false;
    }
  }
  return true;
}
function destCandidates(t: QuestTemplate, st: QuestStageSpec, ctx: QuestGenContext) {
  const [lo, hi] = st.distance || [100, 100000];
  return ctx.locations.filter((loc) => {
    if (loc.id === ctx.hub.id) return false;
    const d = Math.hypot(loc.worldX - ctx.hub.worldX, loc.worldZ - ctx.hub.worldZ);
    if (d < lo || d > hi) return false;
    const dest = st.dest || {};
    if (dest.kinds && !dest.kinds.includes(loc.kind)) return false;
    if (dest.templates && !dest.templates.includes(loc.template)) return false;
    if (dest.factions && !dest.factions.includes(loc.faction)) return false;
    return loc.npcs.some((n) => npcMatches(n, st.target));
  });
}
const fill = (text: string, vars: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

/** 템플릿+의뢰인을 구체 인스턴스로 변형 생성 (대상·장소·개수·보상 랜덤). */
export function instantiateQuest(
  t: QuestTemplate, ctx: QuestGenContext, giver: QuestNpcInfo, period: number,
): QuestDef {
  const rng = questRng(`${ctx.seed}|${t.id}|${ctx.hub.id}|${giver.id}|${period}|variant`);
  const instanceId = `q_${t.id}_${ctx.hub.id}_${giver.id}_${period}`;
  const item = t.items?.length ? pick(rng, t.items) : "물건";
  const place = t.places?.length ? pick(rng, t.places) : "거점 밖 길목";
  // 접경 의뢰는 전선이 긴장할수록 위험 수당이 붙는다 (frontline.ts)
  const gold = Math.round(rangeInt(rng, t.reward.goldRange) *
    (ctx.hub.kind === "border" ? frontQuestGoldFactor(ctx.frontBalance ?? 0) : 1));
  const rewardItems = (t.reward.rewardItems || [])
    .filter((ri) => rng() < ri.chance)
    .map((ri) => ({ item: ri.item, count: ri.count }));
  // 장거리 목적지 먼저 확정 (제목/설명 치환용)
  let dest: QuestHubInfo | null = null, destNpc: QuestNpcInfo | null = null;
  const deliverSpec = t.stages.find((s) => s.kind === "deliver_dest");
  if (deliverSpec) {
    dest = pick(rng, destCandidates(t, deliverSpec, ctx));
    destNpc = pick(rng, dest.npcs.filter((n) => npcMatches(n, deliverSpec.target)));
  }
  const vars: Record<string, string> = {
    giver: giver.name, item, place, hub: ctx.hub.name,
    dest: dest ? dest.name : "", target: destNpc ? destNpc.name : "",
  };
  const stages: QuestStageDef[] = t.stages.map((st, i) => {
    const count = st.count ? rangeInt(rng, st.count) : 1;
    const fieldPoint = () => {
      const [lo, hi] = st.distance || [90, 170];
      const dist = lo + rng() * (hi - lo), ang = rng() * Math.PI * 2;
      return { worldX: ctx.hub.worldX + Math.cos(ang) * dist,
               worldZ: ctx.hub.worldZ + Math.sin(ang) * dist };
    };
    switch (st.kind) {
      case "talk_giver":
        return { type: "talk" as const, target: giver.id, hubId: ctx.hub.id,
          text: fill(st.text, vars), doneText: st.doneText && fill(st.doneText, vars) };
      case "talk_target": case "defeat_target": {
        const cands = ctx.hub.npcs.filter(
          (n) => n.id !== giver.id && npcMatches(n, st.target));
        // 의뢰는 기본적으로 한 구역 안에서완결된다: 같은 구역 대상이 있으면
        // 그쪽을 고르고, 경계를 넘는 건 crossZone 템플릿만 자연스럽게 허용.
        const sameZone = (!t.crossZone && giver.zoneKind)
          ? cands.filter((n) => n.zoneKind === giver.zoneKind) : [];
        const target = pick(rng, sameZone.length ? sameZone : cands);
        const v = { ...vars, target: target.name };
        return { type: st.kind === "talk_target" ? "talk" as const : "defeat" as const,
          target: target.id, hubId: ctx.hub.id, text: fill(st.text, v),
          doneText: st.doneText && fill(st.doneText, v) };
      }
      case "collect_hub":
        return { type: "collect" as const, target: `${instanceId}_item${i}`, count,
          hubId: ctx.hub.id, label: item, text: fill(st.text, vars),
          spawn: { kind: "collect" as const, where: "hub" as const, name: item, count } };
      case "collect_field": {
        const pt = fieldPoint();
        return { type: "collect" as const, target: `${instanceId}_item${i}`, count,
          ...pt, radius: 8, label: item, text: fill(st.text, vars),
          spawn: { kind: "collect" as const, where: "field" as const, name: item, count } };
      }
      case "reach_field": {
        const pt = fieldPoint();
        return { type: "reach" as const, target: `${instanceId}_point${i}`,
          ...pt, radius: 7, label: place, text: fill(st.text, vars) };
      }
      case "defeat_spawn_hub": case "defeat_spawn_field": {
        const foe = st.foeNames?.length ? pick(rng, st.foeNames) : "도적";
        const v = { ...vars, foe };
        const where = st.kind === "defeat_spawn_hub" ? "hub" as const : "field" as const;
        return { type: "defeat" as const, target: `${instanceId}_foe${i}`, count,
          ...(where === "field" ? fieldPoint() : { hubId: ctx.hub.id }),
          radius: 8, label: foe, text: fill(st.text, v),
          spawn: { kind: "foe" as const, where, name: foe, count,
            ...(st.foeLines?.length ? { line: pick(rng, st.foeLines) } : {}) } };
      }
      case "deliver_dest": {
        const v = { ...vars, target: destNpc!.name, dest: dest!.name };
        return { type: "talk" as const, target: destNpc!.id, hubId: dest!.id,
          text: fill(st.text, v), doneText: st.doneText && fill(st.doneText, v) };
      }
    }
  });
  return {
    id: instanceId, templateId: t.id, scope: t.scope, source: t.source,
    title: fill(pick(rng, t.titles), vars), desc: fill(pick(rng, t.descs), vars),
    giver: giver.id, giverName: giver.name, stages,
    reward: { gold, standing: t.reward.standing, credit: t.reward.credit,
      gratitude: t.reward.gratitude, grudge: t.reward.grudge,
      reason: t.reward.reason,
      ...(rewardItems.length ? { items: rewardItems } : {}) },
    openable: t.openable ? { gold: Math.round(gold * 0.6), creditLoss: 8,
      rewardGold: Math.round(gold * 0.3) } : undefined,
    originHubId: ctx.hub.id, destHubId: dest?.id, cooldownDays: t.cooldownDays,
    orgHubId: orgQuestHubId({ originHubId: ctx.hub.id, source: t.source,
      giver: giver.id, giverRole: giver.role }),
  };
}

/** 거점당 가용 의뢰 상한 (2026-12-28 거점 내 의뢰 확충과 함께 상향). */
export const questOfferCap = (hubKind: string): number =>
  hubKind === "city" ? 12 : hubKind === "border" ? 9 : 7;
/** 상한 중 거점 내(hub) 의뢰에 먼저 배정하는 몫. 초반에는 거점을 나가지
 *  않아도 콘텐츠가 이어져야 하므로 야외/장거리가 자리를 다 차지하지 못한다. */
export const questHubQuota = (hubKind: string): number =>
  Math.ceil(questOfferCap(hubKind) * 0.7);

/**
 * 현재 시점·거점에서 의뢰인들이 내는 가용 의뢰 목록.
 * 결정적: 같은 seed+gameMin 구간+상태면 같은 목록, 구간이 바뀌면 달라진다.
 * 의뢰인당 최대 2건, 거점당 최대 (도시 12 / 접경 9 / 그 외 7)건.
 * 거점 내 의뢰가 상한의 70%까지 먼저 채워지고 나머지를 야외/장거리가 채운다
 * (거점 내 후보가 모자라면 그만큼 야외/장거리로 메운다).
 */
export function generateQuestOffers(
  templates: QuestTemplate[], ctx: QuestGenContext,
): QuestDef[] {
  const period = questPeriodOf(ctx.gameMin);
  const candidates: { t: QuestTemplate; giver: QuestNpcInfo; score: number }[] = [];
  for (const t of templates) {
    if (!templateConditionsOk(t, ctx)) continue;
    for (const giver of ctx.hub.npcs) {
      if (!npcMatches(giver, t.giver)) continue;
      // 의뢰인이 집에 있거나 쉬는 중이면 새 의뢰를 내지 않는다 (일과 연동)
      if (!questGiverAvailable(giver, ctx.gameMin)) continue;
      if (!stageFeasible(t, ctx, giver)) continue;
      const roll = questRng(`${ctx.seed}|${t.id}|${ctx.hub.id}|${giver.id}|${period}`)();
      if (roll < t.chance) candidates.push({ t, giver, score: roll / t.chance });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const perGiver = new Map<string, number>();
  const seenTemplateGiver = new Set<string>();
  const cap = questOfferCap(ctx.hub.kind);
  const hubQuota = questHubQuota(ctx.hub.kind);
  const offers: QuestDef[] = [];
  const take = (hubOnly: boolean, limit: number) => {
    for (const c of candidates) {
      if (offers.length >= limit) break;
      if (hubOnly && c.t.scope !== "hub") continue;
      const key = `${c.t.id}|${c.giver.id}`;
      if (seenTemplateGiver.has(key)) continue;
      if ((perGiver.get(c.giver.id) || 0) >= 2) continue;
      seenTemplateGiver.add(key);
      perGiver.set(c.giver.id, (perGiver.get(c.giver.id) || 0) + 1);
      offers.push(instantiateQuest(c.t, ctx, c.giver, period));
    }
  };
  take(true, hubQuota); // 거점 내 의뢰 우선 배정
  take(false, cap);     // 남은 자리는 야외/장거리(와 남은 거점 내)로
  return offers;
}

/** data/quests.json 검증. */
export function validateQuestTemplates(data: unknown): string[] {
  const errors: string[] = [];
  const d = data as { schemaVersion?: number; templates?: QuestTemplate[] };
  if (!d || d.schemaVersion !== 1) errors.push("quests schemaVersion이 1이 아니다");
  if (!Array.isArray(d?.templates)) return [...errors, "templates가 배열이 아니다"];
  const seen = new Set<string>();
  const scopes = new Set(["hub", "field", "long"]);
  const kinds = new Set(["talk_target", "talk_giver", "collect_hub", "collect_field",
    "defeat_target", "defeat_spawn_hub", "defeat_spawn_field", "reach_field", "deliver_dest"]);
  for (const t of d.templates) {
    const at = `template[${t?.id ?? "?"}]`;
    if (!t.id || !t.titles?.length || !t.descs?.length || !t.giver) {
      errors.push(`${at}: id/titles/descs/giver 누락`); continue;
    }
    if (seen.has(t.id)) errors.push(`${at}: id 중복`);
    seen.add(t.id);
    if (!scopes.has(t.scope)) errors.push(`${at}: 모르는 scope "${t.scope}"`);
    if (!(t.chance > 0 && t.chance <= 1)) errors.push(`${at}: chance 이상 ${t.chance}`);
    if (!(t.cooldownDays >= 0)) errors.push(`${at}: cooldownDays 이상`);
    if (!t.stages?.length) errors.push(`${at}: stages 없음`);
    for (const st of t.stages || [])
      if (!kinds.has(st.kind)) errors.push(`${at}: 모르는 단계 kind "${st.kind}"`);
    const r = t.reward || ({} as QuestTemplate["reward"]);
    if (!r.goldRange || !(r.goldRange[0] > 0) || r.goldRange[1] < r.goldRange[0])
      errors.push(`${at}: reward.goldRange 이상`);
    for (const ri of r.rewardItems || [])
      if (!ri.item || !(ri.count >= 1) || !(ri.chance > 0 && ri.chance <= 1))
        errors.push(`${at}: reward.rewardItems 이상 ${JSON.stringify(ri)}`);
    const cond = t.conditions || {};
    for (const k of ["frontMin", "frontMax"] as const)
      if (cond[k] !== undefined && !(cond[k]! >= -100 && cond[k]! <= 100))
        errors.push(`${at}: conditions.${k} 범위 이상 ${cond[k]}`);
    if (cond.supplyMax !== undefined && !(cond.supplyMax >= 0 && cond.supplyMax <= 100))
      errors.push(`${at}: conditions.supplyMax 범위 이상 ${cond.supplyMax}`);
    if (t.scope === "hub") {
      const hubKinds = new Set(["talk_target", "talk_giver", "collect_hub",
        "defeat_target", "defeat_spawn_hub"]);
      for (const st of t.stages || [])
        if (!hubKinds.has(st.kind))
          errors.push(`${at}: 거점 내 의뢰에 거점 밖 단계 "${st.kind}"가 있다`);
    }
    if (t.scope === "long" && !t.stages?.some((s) => s.kind === "deliver_dest"))
      errors.push(`${at}: 장거리인데 deliver_dest 단계가 없다`);
    if (t.scope === "field" && !t.stages?.some((s) => s.kind.endsWith("_field")))
      errors.push(`${at}: 야외인데 _field 단계가 없다`);
  }
  return errors;
}
