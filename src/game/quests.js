// quests.js — 데이터 기반 의뢰 엔진 (도시 레퍼런스: docs/hub-reference-city.md)
// 의뢰 정의는 거점 레이아웃 데이터(data/hub-layouts.json의 quests)에 있고,
// 규칙(단계 판정·보상·포기·열기)은 src/core/quests.ts와 같은 수치를 쓴다.
// 기존 객잔 의뢰 2종은 actions.js에 그대로 있다.
import { hubLayoutOf } from "./data.js?v=202612270118";
import { S, checkTitleChange } from "./state.js?v=202612270118";
import { clampStanding } from "./rules.js?v=202612270118";
import { addLedger } from "./systems.js?v=202612270118";
import { toast } from "./ui.js?v=202612270118";

/** 현재 거점 레이아웃에 정의된 의뢰 목록. */
export function questDefsHere() {
  const layout = hubLayoutOf(S.locationId);
  return (layout && layout.quests) || [];
}
export function questDefById(id) {
  return questDefsHere().find((q) => q.id === id) || null;
}
export function questProgress(id) { return S.cityQuests[id] || null; }
export function currentStageOf(def, prog) {
  if (!def || !prog || prog.state !== "active") return null;
  return def.stages[prog.stage] || null;
}
/** 이 NPC가 주는 의뢰 중 아직 안 받은 것. */
export function questsOfferedBy(npcId) {
  return questDefsHere().filter((q) => q.giver === npcId && !S.cityQuests[q.id]);
}
/** 진행 중인 의뢰 목록 (HUD/패널용). */
export function activeCityQuests() {
  return questDefsHere()
    .map((def) => ({ def, prog: S.cityQuests[def.id] }))
    .filter(({ prog }) => prog && prog.state === "active");
}

export function acceptCityQuest(id) {
  const def = questDefById(id);
  if (!def || S.cityQuests[id]) return false;
  S.cityQuests[id] = { questId: id, state: "active", stage: 0, count: 0,
    opened: false, acceptedGameMin: S.gameMin };
  toast(`📜 의뢰 수락: ${def.title}\n${def.stages[0].text}`, 3600);
  return true;
}

function applyReward(def, prog) {
  const p = S.player, r = def.reward || {};
  let gold = r.gold || 0;
  if (prog.opened && def.openable) gold = def.openable.rewardGold;
  p.gold += gold;
  if (r.standing) p.standing = clampStanding(p.standing + r.standing);
  if (r.credit) p.credit = Math.max(0, Math.min(100, p.credit + r.credit));
  const reason = r.reason || def.title;
  if (r.gratitude) addLedger(def.giver, "player", "gratitude", r.gratitude, reason);
  if (r.grudge) addLedger(def.giver, "player", "grudge", r.grudge, reason);
  if (prog.opened && def.openable)
    addLedger(def.giver, "player", "grudge", 10, "맡긴 물건이 열려 있었다");
  const parts = [];
  if (gold) parts.push(`${gold}냥`);
  if (r.standing) parts.push(`평판 ${r.standing > 0 ? "+" : ""}${r.standing}`);
  if (r.credit) parts.push(`신용 ${r.credit > 0 ? "+" : ""}${r.credit}`);
  toast(`✅ 의뢰 완료: ${def.title}${parts.length ? ` (${parts.join(" · ")})` : ""}`, 3800);
  checkTitleChange();
}

/**
 * 단계 이벤트 판정. talk(상호작용)/collect(수집)/defeat(제압·처치)가
 * 현재 단계와 맞으면 진행하고, 전 단계가 끝나면 보상을 적용한다.
 * 반환: 진행된 의뢰 def 목록 (메뉴에서 대사 표시에 쓴다).
 */
export function questEvent(type, target) {
  const advanced = [];
  for (const { def, prog } of activeCityQuests()) {
    const st = currentStageOf(def, prog);
    if (!st || st.type !== type || st.target !== target) continue;
    if (st.type === "collect") {
      prog.count++;
      if (prog.count < (st.count || 1)) {
        toast(`🌿 ${st.text} (${prog.count}/${st.count})`, 2200);
        advanced.push(def);
        continue;
      }
    }
    prog.stage++;
    prog.count = 0;
    if (st.doneText) toast(st.doneText, 3200);
    if (prog.stage >= def.stages.length) {
      prog.state = "done";
      applyReward(def, prog);
    } else {
      toast(`📜 ${def.title}: ${def.stages[prog.stage].text}`, 3200);
    }
    advanced.push(def);
  }
  return advanced;
}

export function abandonCityQuest(id) {
  const def = questDefById(id), prog = S.cityQuests[id];
  if (!def || !prog || prog.state !== "active") return false;
  prog.state = "abandoned";
  const loss = def.abandonCreditLoss ?? 5;
  S.player.credit = Math.max(0, S.player.credit - loss);
  addLedger(def.giver, "player", "grudge", 5, "의뢰를 저버림");
  toast(`의뢰를 포기했다: ${def.title} (신용 -${loss})`, 3000);
  return true;
}

/** 보따리 열기: 사파식 해법. 내용물 획득·신용 하락·완료 보상 감소. */
export function openCityQuestParcel(id) {
  const def = questDefById(id), prog = S.cityQuests[id];
  if (!def || !def.openable || !prog || prog.opened || prog.state !== "active")
    return false;
  prog.opened = true;
  S.player.gold += def.openable.gold;
  S.player.credit = Math.max(0, S.player.credit - def.openable.creditLoss);
  toast(`보따리를 열었다… 금화 ${def.openable.gold}냥이 들어 있다. (신용 -${def.openable.creditLoss})`, 3400);
  return true;
}

/** HUD 한 줄 요약: 진행 중 의뢰의 현재 단계. */
export function cityQuestHudLine() {
  const act = activeCityQuests();
  if (!act.length) return "";
  const { def, prog } = act[0];
  const st = currentStageOf(def, prog);
  const count = st && st.type === "collect" && st.count > 1
    ? ` (${prog.count}/${st.count})` : "";
  const more = act.length > 1 ? ` 외 ${act.length - 1}건` : "";
  return `📜 ${def.title}: ${st ? st.text : ""}${count}${more}`;
}
