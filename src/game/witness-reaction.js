// witness-reaction.js — 사망/행동불능 목격 반응 런타임 적용
// 판단 규칙은 npc-life.js witnessReactionFor(성격·진영·관계). 여기는
// 현재 거점 NPC들에게 제한된 범위·시간으로만 적용한다 (연쇄 학살 방지).
import { S } from "./state.js";
import { isVillain } from "./rules.js";
import { toast } from "./ui.js";
import { subjectJosa } from "./josa.js";
import { ensurePersonality, npcPower } from "./behavior.js";
import { sameSideNpc, WITNESS_RADIUS, WITNESS_REACTION_SEC,
  witnessReactionFor } from "./npc-life.js";

const MAX_ATTACKERS = 6;
const MAX_REACTORS = 14;

/**
 * victim이 쓰러지거나 죽은 것을 본 주변 사람들이 반응한다.
 * opts: { killer: "player"|NPC|null, legitimate, officialDuel, severity, silent }
 * - 정당 토벌/공식 대결은 비동료가 가해자를 공격하지 않는다.
 * - 동료·의리 있는 자는 덤비고, 겁 많은 일반인은 도망가거나 도움을 부른다.
 * - 반응은 반경·인원·지속 시간이 제한되고, 같은 목격자는 쿨다운을 받는다.
 */
export function reactWitnessesToDown(victim, opts = {}) {
  if (!victim?.pos || opts.officialDuel) return [];
  const killer = opts.killer ?? "player";
  const killerNpc = killer && killer !== "player" ? killer : null;
  const legitimate = opts.legitimate ?? isVillain(victim);
  const killerPower = killerNpc ? npcPower(killerNpc)
    : 10 + (S.player.level || 1) * 2 + (S.player.damage || 0);
  const candidates = S.npcs
    .filter((n) => n !== victim && n !== killerNpc && n.active && !n.dead &&
      !n.downed && n.pos && !(n.witnessCooldownT > 0) &&
      n.pos.distanceTo(victim.pos) <= WITNESS_RADIUS)
    .sort((a, b) => a.pos.distanceTo(victim.pos) - b.pos.distanceTo(victim.pos))
    .slice(0, MAX_REACTORS);
  const results = [];
  let attackers = 0, fled = 0, called = 0;
  for (const n of candidates) {
    const decision = witnessReactionFor({
      role: n.role, job: n.job, faction: n.faction,
      personality: ensurePersonality(n), power: npcPower(n),
      ally: sameSideNpc(n, victim),
      distance: n.pos.distanceTo(victim.pos),
    }, {
      victimVillain: isVillain(victim), legitimate,
      killerPower, severity: opts.severity ?? 1,
    });
    let action = decision.action;
    // 같은 녹림 무리 동료는 한 명 쓰러졌다고 흩어지지 않는다.
    // 도주는 무리 재판단(성향·전력 차)이 정하고, 목격 반응은 덤비는 쪽으로 모은다.
    if (victim.roadEventId && n.roadEventId === victim.roadEventId &&
        ["bandit", "bandit_chief"].includes(n.job)) action = "attack";
    if (action === "attack" && attackers >= MAX_ATTACKERS) action = "call_help";
    n.witnessCooldownT = 45;
    n.witnessReaction = action;
    n.witnessReactionT = WITNESS_REACTION_SEC;
    if (action === "attack") {
      attackers++;
      if (!killerNpc || killerNpc.allyWithPlayer) {
        // 주인공(또는 주인공 편)이 가해자면 기존 적대 파이프라인으로 덤빈다.
        n.hostileT = Math.max(n.hostileT || 0, WITNESS_REACTION_SEC);
        n.witnessTargetId = null;
      } else {
        // NPC 가해자는 sim이 제한 시간만 쫓아 제압하게 한다.
        n.witnessTargetId = killerNpc.id;
        n.witnessAttackT = WITNESS_REACTION_SEC;
      }
      n.fleeT = 0;
    } else if (action === "flee") {
      fled++;
      n.fleeT = Math.max(n.fleeT || 0, 8);
      n.witnessFleeFrom = { x: victim.pos.x, z: victim.pos.z };
      n.hostileT = 0;
      n.witnessTargetId = null;
      n.witnessAttackT = 0;
    } else if (action === "call_help") {
      called++;
      n.callHelpT = WITNESS_REACTION_SEC;
      // 도움을 부르면 가까운 치안·무림인이 경계한다 (즉시 전면 적대는 아님).
      for (const helper of S.npcs) {
        if (helper === n || helper.dead || helper.downed || !helper.active) continue;
        if (!["patrol", "officer", "escort", "guard"].includes(helper.job) &&
            helper.role !== "hero") continue;
        if (helper.pos?.distanceTo(victim.pos) > WITNESS_RADIUS + 12) continue;
        helper.alertT = Math.max(helper.alertT || 0, WITNESS_REACTION_SEC);
        if (!legitimate && !killerNpc)
          helper.hostileT = Math.max(helper.hostileT || 0, 10);
      }
    }
    results.push({ npc: n, action });
  }
  if (!opts.silent && results.length) {
    if (attackers && fled)
      toast(`⚔ 목격자 ${attackers}명이 덤벼들고 ${fled}명은 달아난다!`, 3400);
    else if (attackers)
      toast(`⚔ ${victim.name}의 동료들이 가해자에게 덤벼든다!`, 3400);
    else if (fled && called)
      toast(`🏃 사람들이 달아나며 도움을 부른다!`, 3200);
    else if (fled)
      toast(`🏃 ${victim.name}${subjectJosa(victim.name)} 쓰러지자 사람들이 달아난다.`, 3000);
    else if (called)
      toast(`📣 목격자가 도움을 부른다!`, 3000);
  }
  return results;
}
