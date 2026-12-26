// 데이터 기반 의뢰 (docs/quests.md, docs/hub-reference-city.md).
// 의뢰 정의는 거점 레이아웃 데이터(data/hub-layouts.json의 quests)에 둔다.
// 수주 경로(객잔/표국/관아/약방/할렘가…)와 단계(talk/collect/defeat)를
// 데이터로 표현하고, 완료 보상은 돈만이 아니라 평판·신용·은원으로 기록한다.
// 기존 객잔 의뢰 2종(bandit_hunt/delivery)은 systems.ts에 그대로 둔다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md).
import type { WorldState } from "./types.ts";
import { addLedger, clampStanding } from "./systems.ts";

export type QuestStageType = "talk" | "collect" | "defeat";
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
}
export interface QuestRewardDef {
  gold?: number;
  standing?: number; // 평판 단일 축 변동
  credit?: number;   // 신용 변동
  gratitude?: number; // 의뢰인이 플레이어에게 지는 은혜
  grudge?: number;    // 의뢰인이 플레이어에게 품는 원한 (뒷거래 등)
  reason?: string;    // 은원 장부 사유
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
}
export interface QuestProgress {
  questId: string;
  state: "active" | "done" | "abandoned";
  stage: number;   // 현재 단계 인덱스
  count: number;   // 현재 collect 단계 수집 수
  opened: boolean;
  acceptedGameMin: number;
}

const STAGE_TYPES = new Set(["talk", "collect", "defeat"]);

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
      if ((st.type === "talk" || st.type === "defeat") && npcIds && !npcIds.includes(st.target))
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
  if (st.type === "collect") {
    prog.count++;
    if (prog.count < (st.count || 1)) return "advanced"; // 수집 중 (단계 유지)
  }
  prog.stage++;
  prog.count = 0;
  if (prog.stage >= def.stages.length) {
    prog.state = "done";
    return "completed";
  }
  return "advanced";
}

/** 완료 보상 적용: 금화·평판·신용·은원. 반환: 실제 받은 금화. */
export function applyQuestReward(state: WorldState, def: QuestDef, prog: QuestProgress): number {
  const p = state.player, r = def.reward || {};
  let gold = r.gold || 0;
  if (prog.opened && def.openable) gold = def.openable.rewardGold;
  p.gold += gold;
  if (r.standing) p.reputation.standing = clampStanding(p.reputation.standing + r.standing);
  if (r.credit) p.reputation.credit = Math.max(0, Math.min(100, p.reputation.credit + r.credit));
  const reason = r.reason || def.title;
  if (r.gratitude) addLedger(state, def.giver, p.id, "gratitude", r.gratitude, reason);
  if (r.grudge) addLedger(state, def.giver, p.id, "grudge", r.grudge, reason);
  if (prog.opened && def.openable)
    addLedger(state, def.giver, p.id, "grudge", 10, "맡긴 물건이 열려 있었다");
  return gold;
}

/** 포기 대가: 신용 하락 + 의뢰인 원한 소량 (docs/quests.md). */
export function applyQuestAbandon(state: WorldState, def: QuestDef, prog: QuestProgress): void {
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
