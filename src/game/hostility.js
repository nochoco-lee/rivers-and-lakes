// hostility.js — 문파/세력 적대 반응 (코어 hostility.ts 미러)
// 소속이 다르면 본거지에서 경계·경고·공격으로 단계가 오른다.
// 목격된 살인은 문파 전체 적대 + 장로 등장. 못 본 범죄는 흔적·조사로만 이어진다.
import { S } from "./state.js?v=202612271109";
import { locationById } from "./map.js?v=202612271109";
import { makeNpc } from "./characters.js?v=202612271109";
import { groundHeight } from "./physics.js?v=202612271109";
import { moveNpcToward } from "./pathfinding.js?v=202612271109";
import { toast } from "./ui.js?v=202612271109";
import { addLedger } from "./systems.js?v=202612271109";
import { WORLD_LOCATIONS, hubWorldPos } from "./data.js?v=202612271109";
import { zoneKindAt } from "./rules.js?v=202612271109";

// ---------- 코어 미러 규칙 ----------
export const ALERT_STAGE_NAME = { 0: "평온", 1: "경계", 2: "경고", 3: "적대" };
const isHomeGround = (kind) =>
  kind === "sect" || kind === "magyo" || kind === "sapa" || kind === "seoe";
export const isOwnFaction = (pf, hf) => pf !== "nangin" && pf === hf;
/** 정파↔마교는 원수지간 — 발견하면 경고 없이 바로 공격한다. */
export const isBloodEnemy = (pf, hf) =>
  (pf === "magyo" && hf === "jeongpa") || (pf === "jeongpa" && hf === "magyo");
export function encounterReaction({ playerFaction: pf, npcFaction: nf, context, disguised }) {
  if (isBloodEnemy(pf, nf)) return disguised ? "watch" : "attack";
  if (pf === "magyo" && nf === "neutral" && (context === "city" || context === "border"))
    return disguised ? "none" : "flee";
  return "none";
}

export function baseAlertStage({ playerFaction: pf, hubFaction: hf, hubKind,
  standing, credit, disguised, sectGrudge, alliedGrudge, knownCriminal }) {
  if (sectGrudge >= 60) return 3;
  if (sectGrudge >= 25) return 2;
  let stage;
  if (hf === "neutral" || !isHomeGround(hubKind)) {
    // 도시: 위장 안 한 마교인은 정파 순찰·협객이 발견 즉시 공격한다
    if (pf === "magyo" && !disguised) stage = 3;
    else stage = standing <= -85 ? 2 : standing <= -55 ? 1 : 0;
  } else if (isOwnFaction(pf, hf)) {
    stage = standing <= -60 ? 1 : 0;
  } else if (isBloodEnemy(pf, hf)) {
    stage = disguised ? 1 : 3; // 원수: 경고 없음. 위장하면 경계까지만
  } else if (hf === "sapa") {
    stage = credit >= 35 ? 0 : 1;
    if (pf === "jeongpa") stage = Math.max(stage, 1);
    if (standing <= -55) stage = Math.max(stage, 1);
  } else if (hf === "seoe") {
    stage = standing >= 45 ? 0 : 1;
  } else {
    stage = pf === "sapa" ? 1 : standing <= -35 ? 1 : 0;
    if (hf === "magyo" && pf !== "nangin") stage = Math.max(stage, 1);
  }
  if (alliedGrudge >= 60) stage = Math.max(stage, 2);
  else if (alliedGrudge >= 25) stage = Math.max(stage, 1);
  if (knownCriminal && isHomeGround(hubKind)) stage = Math.max(stage, 1);
  if (knownCriminal && standing <= -55 && isHomeGround(hubKind)) stage = Math.max(stage, 2);
  if (disguised && sectGrudge < 25 && !isBloodEnemy(pf, hf))
    stage = Math.max(0, stage - 1);
  return Math.min(3, stage);
}

export function warningEscalation({ secondsSinceWarn, movedDeeperMeters, nearExit, warnSeconds = 12 }) {
  if (nearExit) return 1;
  if (movedDeeperMeters > 6) return 3;
  if (secondsSinceWarn >= warnSeconds) return 3;
  return 2;
}

export function witnessedCrimeReaction(crime, hubKind, victimIsMember) {
  const home = isHomeGround(hubKind);
  if (crime === "KILLING") return home
    ? { stage: 3, elderAppears: true, sectGrudgeGain: victimIsMember ? 80 : 55, alliedGrudgeGain: 35 }
    : { stage: 2, elderAppears: false, sectGrudgeGain: 30, alliedGrudgeGain: 15 };
  if (crime === "ASSAULT") return home
    ? { stage: 3, elderAppears: false, sectGrudgeGain: victimIsMember ? 35 : 20, alliedGrudgeGain: 10 }
    : { stage: 1, elderAppears: false, sectGrudgeGain: 10, alliedGrudgeGain: 0 };
  return { stage: home ? 2 : 1, elderAppears: false, sectGrudgeGain: home ? 12 : 5, alliedGrudgeGain: 0 };
}

// ---------- 거점 세력 구성원 ----------
/** 이 거점 세력의 무력 구성원 (제자/교도/왈패/순찰). 평민은 제외. */
export function sectMembers() {
  return S.npcs.filter((n) => n.active && !n.dead && !n.downed &&
    (n.role === "martial" || n.role === "sapa" || n.role === "hero" ||
     n.job === "patrol" || n.job === "officer" || n.job === "ally_master") &&
    n.role !== "bandit" && n.role !== "revenge");
}
const isMemberVictim = (loc, victim) => !!victim && isHomeGround(loc.kind) &&
  (victim.role === "martial" || victim.role === "sapa" || victim.role === "hero" ||
   victim.job === "patrol" || victim.job === "officer");

function hubCenter() {
  const b = S.bounds;
  return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
}
// "더 들어갔다"는 출구(역참/길목)에서 멀어진 거리로 잰다.
// 산문→정상처럼 중심 기준으로는 안쪽이 오히려 중심에 가까울 수 있다.
const distFromExit = (loc) => {
  const tp = loc.travelPoint, p = S.player.pos;
  return Math.hypot(p.x - tp.x, p.z - tp.z);
};
function nearExit(loc) {
  const tp = loc.travelPoint, p = S.player.pos;
  return Math.hypot(p.x - tp.x, p.z - tp.z) < 9;
}

const ELDER_NAME = {
  jeongpa: "장로", magyo: "호법", sapa: "두목급 고수", seoe: "빙궁 장로", neutral: "관아 고수",
};
export function spawnElder(loc) {
  const id = `elder_${loc.id}`;
  if (S.npcs.some((n) => n.id === id && !n.dead)) return null;
  const p = S.player.pos;
  // 플레이어에서 14m쯤 떨어진 안쪽에서 등장한다
  const c = hubCenter();
  let dx = c.x - p.x, dz = c.z - p.z;
  const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  const x = p.x + dx * 13, z = p.z + dz * 13;
  const y = groundHeight(x, z, 99) > 20 ? p.y : groundHeight(x, z, 99);
  const elder = makeNpc(id, `${loc.name.split(" ").pop()} ${ELDER_NAME[loc.faction] || "장로"}`,
    x, z, loc.faction === "magyo" ? 0x5a1a1a : 0xe8e0cc,
    "감히 본문에서 피를 보다니!", loc.faction === "sapa" ? "sapa" : "martial", y);
  elder.maxHp = 240; elder.hp = 240;
  elder.dmg = 12; elder.combatSpeed = 5.2; elder.isElder = true;
  elder.hostileT = 30;
  toast(`⚔ ${elder.name}이(가) 나타났다! “감히 여기서 피를 보다니, 목숨으로 갚아라!”`, 4200);
  return elder;
}

/** 현재 거점의 기본 경계 단계 (원한·소문·소속 반영). */
export function currentBaseStage(loc) {
  const p = S.player;
  return baseAlertStage({
    playerFaction: S.faction, hubFaction: loc.faction, hubKind: loc.kind,
    standing: p.standing, credit: p.credit, disguised: p.disguised,
    sectGrudge: S.sectGrudges[loc.id] || 0,
    alliedGrudge: S.factionGrudges[loc.faction] || 0,
    knownCriminal: S.npcs.some((n) => n.memories.length > 0) || !!S.accusation,
  });
}

/**
 * 도시에서 마교인을 공격하는 정파 순찰·협객. 악명이 나쁠수록, 접경(시전) 구역일수록
 * 더 많이·더 멀리서 달려든다. 본거지 적대는 구성원 전체가 대상이다.
 */
export function cityAttackers(loc) {
  const p = S.player;
  const border = zoneKindAt(p.pos.x, p.pos.z) === "border";
  const cap = (p.standing <= -85 ? 99 : p.standing <= -55 ? 5 : 3) + (border ? 2 : 0);
  const radius = (p.standing <= -85 ? 55 : p.standing <= -55 ? 45 : 35) + (border ? 10 : 0);
  return sectMembers()
    .filter((n) => n.pos.distanceTo(p.pos) < radius)
    .sort((x, y) => x.pos.distanceTo(p.pos) - y.pos.distanceTo(p.pos))
    .slice(0, cap);
}
const isCityMagyoHunt = (loc) =>
  loc.faction === "neutral" && S.faction === "magyo" && !S.player.disguised;

function setStage(loc, stage, reason) {
  const a = S.sectAlert;
  if (!a || a.stage === stage) return;
  const prev = a.stage;
  a.stage = stage;
  if (stage === 1 && prev === 0)
    toast(`👁 ${loc.name} 사람들이 경계하며 지켜본다…`, 3200);
  if (stage === 2) {
    a.warnT = 0; a.warnDistFromExit = distFromExit(loc);
    const guard = sectMembers()[0];
    const who = guard ? guard.name : loc.name;
    toast(`⚠ ${who}: “${reason || "여기는 아무나 들어오는 곳이 아니오. 물러나시오!"}” (물러나지 않으면 공격한다)`, 4200);
  }
  if (stage === 3) {
    if (isCityMagyoHunt(loc)) {
      toast(`⚔ 마교인이다! 정파 순찰과 협객들이 검을 뽑고 달려든다!`, 4200);
      for (const n of cityAttackers(loc)) n.hostileT = Math.max(n.hostileT || 0, 20);
    } else if (isBloodEnemy(S.faction, loc.faction)) {
      toast(`⚔ ${S.faction === "magyo" ? "마교 놈이다" : "정파 놈이다"}! 묻지도 않고 검부터 뽑는다!`, 4200);
      for (const n of sectMembers()) n.hostileT = Math.max(n.hostileT || 0, 20);
    } else {
      toast(`⚔ ${loc.name} 전체가 적대한다! 제자들이 달려든다!`, 4200);
      for (const n of sectMembers()) n.hostileT = Math.max(n.hostileT || 0, 20);
    }
  }
  if (stage < 3 && prev === 3)
    for (const n of sectMembers()) if (!n.isElder) n.hostileT = 0;
}

/**
 * 범죄가 목격됐을 때 세력 반응을 적용한다 (systems.commitCrime / 확인 사살에서 호출).
 * 목격자가 없으면 호출하지 않는다 — 그 경우 흔적·조사만 남는다.
 */
export function onCrimeWitnessed(crime, victim) {
  if (S.wilderness) return null;
  const loc = locationById(S.locationId);
  if (!loc) return null;
  const reaction = witnessedCrimeReaction(crime, loc.kind, isMemberVictim(loc, victim));
  if (reaction.sectGrudgeGain > 0)
    S.sectGrudges[loc.id] = (S.sectGrudges[loc.id] || 0) + reaction.sectGrudgeGain;
  if (reaction.alliedGrudgeGain > 0 && loc.faction !== "neutral")
    S.factionGrudges[loc.faction] = (S.factionGrudges[loc.faction] || 0) + reaction.alliedGrudgeGain;
  if (!S.sectAlert || S.sectAlert.locationId !== loc.id) resetSectAlert(loc);
  if (reaction.stage > S.sectAlert.stage) setStage(loc, reaction.stage,
    crime === "KILLING" ? "살인자다! 잡아라!" : "감히 본문에서 행패를!");
  else if (reaction.stage === 3)
    for (const n of sectMembers()) n.hostileT = Math.max(n.hostileT || 0, 20);
  if (reaction.elderAppears && !S.sectAlert.elderSpawned) {
    S.sectAlert.elderSpawned = true;
    spawnElder(loc);
  }
  if (crime === "KILLING" && isHomeGround(loc.kind))
    addLedger(`sect_${loc.id}`, "player", "grudge", 60, `${loc.name}에서의 살인`);
  return reaction;
}

export function resetSectAlert(loc) {
  S.sectAlert = { locationId: loc.id, stage: 0, warnT: 0,
    warnDistFromExit: distFromExit(loc), welcomed: false, elderSpawned: false, tick: 0 };
  return S.sectAlert;
}

let borderEncounterReadyAt = 0; // 게임 분 기준 접경 조우 쿨다운
/**
 * 접경 야외: 원수 진영 거점 근처(도착 반경 밖, 280m 안)를 위장 없이 지나면
 * 그쪽 순찰이 마주쳐 바로 전투가 벌어진다. 쿨다운 반나절.
 */
function updateBorderEncounter() {
  const p = S.player;
  if (p.disguised || p.downed || S.gameMin < borderEncounterReadyAt) return;
  if (S.faction !== "magyo" && S.faction !== "jeongpa") return;
  const w = S.wilderness;
  for (const loc of WORLD_LOCATIONS) {
    if (!isBloodEnemy(S.faction, loc.faction) || !isHomeGround(loc.kind)) continue;
    const hw = hubWorldPos(loc.id);
    if (!hw) continue;
    const dist = Math.hypot(hw.x - w.worldX, hw.z - w.worldZ);
    if (dist > 280 || dist < 150) continue; // 너무 멀면 안 마주치고, 가까우면 거점 진입이 먼저
    borderEncounterReadyAt = S.gameMin + 720;
    const dx = (hw.x - w.worldX) / (dist || 1), dz = (hw.z - w.worldZ) / (dist || 1);
    const name = loc.faction === "magyo" ? "마교 순찰 교도" : "정파 순찰 제자";
    for (let i = 0; i < 2; i++) {
      const x = p.pos.x + dx * 16 + (i ? 3 : -3), z = p.pos.z + dz * 16;
      const n = makeNpc(`border_${loc.id}_${Math.floor(S.gameMin)}_${i}`, name, x, z,
        loc.faction === "magyo" ? 0x5a1a1a : 0xe8e0cc,
        S.faction === "magyo" ? "마교 놈이다! 검을 뽑아라!" : "정파 놈이다! 죽여라!",
        "martial", groundHeight(x, z, 99));
      n.hostileT = 30; n.dmg = 7; n.combatSpeed = 4.8;
    }
    toast(`⚔ 접경에서 ${name}와 마주쳤다! 원수끼리 말은 필요 없다!`, 4200);
    return;
  }
}

/** 매 틱 호출: 경계 단계 갱신 + 경계/경고 중 문지기 행동. */
export function updateSectAlert(dt) {
  if (!S.started) return;
  if (S.wilderness) { updateBorderEncounter(); return; }
  const loc = locationById(S.locationId);
  if (!loc) return;
  if (!S.sectAlert || S.sectAlert.locationId !== loc.id) resetSectAlert(loc);
  const a = S.sectAlert, p = S.player;

  // 원한은 게임 시간으로 식는다 (하루 4)
  const decay = 4 * (dt * S.timeScale / 60) / 1440;
  for (const k of Object.keys(S.sectGrudges))
    S.sectGrudges[k] = Math.max(0, S.sectGrudges[k] - decay);
  for (const k of Object.keys(S.factionGrudges))
    S.factionGrudges[k] = Math.max(0, S.factionGrudges[k] - decay);

  const base = currentBaseStage(loc);
  if (!a.welcomed && base === 0 && isHomeGround(loc.kind) && isOwnFaction(S.faction, loc.faction)) {
    a.welcomed = true;
    toast(`🏯 ${loc.name}에 돌아왔다. 제자들이 예를 갖춘다.`, 3200);
  }
  if (a.stage < base) setStage(loc, base);
  else if (a.stage === 2) {
    a.warnT += dt;
    const next = warningEscalation({
      secondsSinceWarn: a.warnT,
      movedDeeperMeters: distFromExit(loc) - (a.warnDistFromExit || 0),
      nearExit: nearExit(loc),
    });
    if (next === 3) setStage(loc, 3);
    else if (next === 1 && base < 2) { setStage(loc, 1); toast("물러나자 경계가 조금 풀렸다…", 2600); }
  } else if (a.stage === 3) {
    // 적대 유지. 원수 본거지·도시 마교인 사냥은 위장 없이 거점에 있는 한
    // 가라앉지 않는다 — 따돌려도 다시 발견하면 바로 공격한다.
    // 위장하거나 원한이 식어 기본 단계가 내려가면 그때 가라앉는다.
    const members = sectMembers();
    const nearest = members.length
      ? Math.min(...members.map((n) => n.pos.distanceTo(p.pos))) : Infinity;
    if (base < 3 && (nearest > 42 || p.pos.y > 3.2 || p.disguised)) {
      a.calmT = (a.calmT || 0) + dt;
      if (a.calmT > 5) {
        a.calmT = 0;
        setStage(loc, Math.max(1, base));
        toast("따돌렸다. 하지만 이 문파의 원한과 소문은 남는다…", 3600);
      }
    } else {
      a.calmT = 0;
      const attackers = isCityMagyoHunt(loc) ? cityAttackers(loc)
        : members.filter((n) => n.pos.distanceTo(p.pos) < 45);
      for (const n of attackers) n.hostileT = Math.max(n.hostileT || 0, 6);
    }
  } else if (a.stage > base && a.stage === 1 && base === 0) {
    setStage(loc, 0);
  }

  // 도시 일반인은 위장 안 한 마교인을 보면 도망친다 (악명이 나쁠수록 멀리서부터)
  if (isCityMagyoHunt(loc) && !p.downed) {
    const radius = p.standing <= -55 ? 16 : 10;
    let fled = false;
    for (const n of S.npcs) {
      if (!n.active || n.dead || n.downed || n.role !== "commoner") continue;
      if (n.pos.distanceTo(p.pos) < radius) { n.fleeT = Math.max(n.fleeT || 0, 1.6); fled = true; }
    }
    if (fled && !a.cityFleeToasted) {
      a.cityFleeToasted = true;
      toast("😱 사람들이 마교인을 보고 흩어져 도망친다!", 3200);
    }
  }

  // 경계(1)·경고(2): 문지기 1~2명이 다가와 감시/막아선다
  if ((a.stage === 1 || a.stage === 2) && !p.downed) {
    const guards = sectMembers()
      .sort((x, y) => x.pos.distanceTo(p.pos) - y.pos.distanceTo(p.pos)).slice(0, 2);
    for (const g of guards) {
      if (g.hostileT > 0 || (S.duel && S.duel.opponent === g)) continue;
      const d = g.pos.distanceTo(p.pos);
      const keep = a.stage === 2 ? 3.2 : 6.5; // 경고면 앞을 막고, 경계면 거리 두고 감시
      if (d > keep + 0.6) moveNpcToward(g, p.pos.x, p.pos.z, a.stage === 2 ? 3.4 : 2.6, dt);
      else g.mesh.group.rotation.y = Math.atan2(p.pos.x - g.pos.x, p.pos.z - g.pos.z);
      g.mesh.group.position.copy(g.pos);
      g.guardDuty = true;
    }
  }
}
