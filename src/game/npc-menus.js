// npc-menus.js — NPC 상호작용 메뉴 게이트 판정 (코어 src/core/npc-menus.ts 미러)
// 게이트 정의는 data/npc-menus.json이 단일 출처다. fetch 실패 시
// data.js 내장 복사본(NPC_MENUS_EMBEDDED)을 쓴다. 설계 docs/npc-menus.md.
import { npcMenuGates } from "./data.js?v=202612280810";

export const menuGates = () => npcMenuGates();
// 모듈 로드 시점의 게이트 표 (내장 복사본 기준). 판정은 menuAllowed가
// 매번 최신 표(fetch 반영분)를 읽는다.
export const MENU_GATES = npcMenuGates();
export const menuGateById = (id, gates = npcMenuGates()) =>
  gates.find((g) => g.id === id) ?? null;
export function menuAllowed(id, npc, gates = npcMenuGates()) {
  const gate = menuGateById(id, gates);
  if (!gate) return false;
  const checks = [];
  if (gate.jobs) checks.push(!!npc.job && gate.jobs.includes(npc.job));
  if (gate.roles) checks.push(!!npc.role && gate.roles.includes(npc.role));
  if (gate.nameIncludes)
    checks.push(gate.nameIncludes.some((w) => (npc.name || "").includes(w)));
  if (gate.ids) checks.push(!!npc.id && gate.ids.includes(npc.id));
  return !checks.length || checks.some(Boolean);
}
