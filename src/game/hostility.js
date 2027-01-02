// hostility.js — 문파/세력 적대 반응 (코어 hostility.ts 미러)
// 소속이 다르면 본거지에서 경계·경고·공격으로 단계가 오른다.
// 목격된 살인은 문파 전체 적대 + 장로 등장. 못 본 범죄는 흔적·조사로만 이어진다.
import { S } from "./state.js";
import { locationById } from "./map.js";
import { makeNpc } from "./characters.js";
import { groundHeight, spawnSurfaceHeight } from "./physics.js";
import { moveNpcToward } from "./pathfinding.js";
import { toast } from "./ui.js";
import { addLedger } from "./systems.js";
import { WORLD_LOCATIONS, hubWorldPos } from "./data.js";
import { isVillain, zoneKindAt } from "./rules.js";
import { applyNpcDecision, currentPlayerPower, decideForNpc, decideGroupBehavior, ensurePersonality, npcFaction, npcPower } from "./behavior.js";
import { currentSectAccess, intrusionStage } from "./sect-access.js";
import { effectiveFactionOf, frontline } from "./frontline.js";
import { recoverGraceActive } from "./down-recovery.js";
import { isAboveLocalGround } from "./height-rules.js";
import { subjectJosa } from "./josa.js";

// ---------- 코어 미러 규칙 ----------
export const ALERT_STAGE_NAME = { 0: "평온", 1: "경계", 2: "경고", 3: "적대" };
const isHomeGround = (kind) =>
  kind === "sect" || kind === "magyo" || kind === "sapa" || kind === "seoe";
export const isBorderHub = (kind) => kind === "border"; // 접경 거점 (코어 미러)
export const isOwnFaction = (pf, hf) => pf !== "nangin" && pf === hf;
/**
 * 원수지간(정파↔마교·정파↔혈교·마교↔혈교·사파↔혈교) — 발견하면 경고 없이 바로 공격한다.
 * 코어 faction-relations.ts 의 HOSTILE_FACTION_PAIRS 미러.
 */
export const isBloodEnemy = (pf, hf) =>
  (pf === "magyo" && hf === "jeongpa") || (pf === "jeongpa" && hf === "magyo") ||
  (pf === "jeongpa" && hf === "blood") || (pf === "blood" && hf === "jeongpa") ||
  (pf === "magyo" && hf === "blood") || (pf === "blood" && hf === "magyo") ||
  (pf === "sapa" && hf === "blood") || (pf === "blood" && hf === "sapa");
export function encounterReaction({ playerFaction: pf, npcFaction: nf, context, disguised }) {
  if (isBloodEnemy(pf, nf)) return disguised ? "watch" : "attack";
  // 접경 장터 일반인은 마교인에게 익숙해 도망치지 않는다 (코어 미러).
  if (pf === "magyo" && nf === "neutral" && context === "city")
    return disguised ? "none" : "flee";
  return "none";
}

export function baseAlertStage({ playerFaction: pf, hubFaction: hf, hubKind,
  standing, credit, disguised, sectGrudge, alliedGrudge, knownCriminal,
  frontBalance }) {
  if (sectGrudge >= 60) return 3;
  if (sectGrudge >= 25) return 2;
  let stage;
  if (hubKind === "border") {
    // 접경 거점 (2026-12-27): 본거지처럼 발견 즉시 전면전이 아니라
    // 경계·경고·거래가 섞이는 완충 지대다. 마교 세력이 중원 길목까지
    // 뻗었지만, 정파 순찰도 같은 장터에 있어 서로 눈치를 본다.
    if (hf === "magyo") {
      // 혈운관 접경 전초: 천마신교 분타. 교도는 평온, 사파는 신용으로
      // 거래하고, 정파인은 경고부터 받는다 (물러나지 않으면 적대 격상).
      if (pf === "magyo")
        stage = standing <= -60 ? 1 : 0; // 악명 높은 교도는 분타에서도 경계
      else if (pf === "jeongpa")
        stage = disguised ? 1 : 2; // 원수지만 접경이라 경고부터
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1; // 신용 있는 사파는 거래 상대
      else
        stage = standing <= -35 ? 1 : 0; // 낭인 손님은 대체로 받는다
    } else if (hf === "jeongpa") {
      // 정파가 장악한 접경 거점 (황사진/혈운관 함락, frontline.js): 혈운관의 거울상
      if (pf === "jeongpa")
        stage = standing <= -35 ? 1 : 0;
      else if (pf === "magyo")
        stage = disguised ? 1 : 2;
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1;
      else
        stage = standing <= -55 ? 1 : 0;
    } else {
      // 황사진 접경 시장: 중립 장터. 전선이 기울면 감시 방향도 기운다.
      const fb = frontBalance ?? 0;
      if (pf === "magyo")
        stage = fb <= -40 ? 0
          : disguised ? (fb >= 40 ? 2 : 0)
          : standing <= -55 || fb >= 40 ? 2 : 1;
      else if (pf === "jeongpa")
        stage = fb <= -40 ? 1 : standing <= -55 ? 1 : 0;
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1; // 신용 낮은 사파는 순찰이 경계
      else
        stage = standing <= -55 ? 1 : 0; // 낭인은 평온
    }
  } else if (hf === "neutral" || !isHomeGround(hubKind)) {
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
  } else if (hf === "blood") {
    // 혈교 총단: 원수(정파·마교·사파)는 위 isBloodEnemy에서 적대(3).
    // 적대 진영이 아닌 낭인도 혈교는 환영하지 않는다 — 경계(1), 악명 높으면 경고(2).
    stage = standing <= -55 ? 2 : 1;
  } else {
    stage = pf === "sapa" ? 1 : standing <= -35 ? 1 : 0;
    if (hf === "magyo" && pf !== "nangin") stage = Math.max(stage, 1);
  }
  if (alliedGrudge >= 60) stage = Math.max(stage, 2);
  else if (alliedGrudge >= 25) stage = Math.max(stage, 1);
  if (knownCriminal && (isHomeGround(hubKind) || isBorderHub(hubKind))) stage = Math.max(stage, 1);
  if (knownCriminal && standing <= -55 && (isHomeGround(hubKind) || isBorderHub(hubKind))) stage = Math.max(stage, 2);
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

export function witnessedCrimeReaction(crime, hubKind, victimIsMember,
    victimIsVillain = false) {
  // 악당 토벌/정당방위(주이야기 살수 포함)는 목격돼도 세력 적대가 아니다.
  if (victimIsVillain) return { stage: 0, elderAppears: false,
    sectGrudgeGain: 0, alliedGrudgeGain: 0 };
  const home = isHomeGround(hubKind) || isBorderHub(hubKind); // 접경도 목격 범죄는 본거지급
  if (crime === "KILLING") return home
    ? { stage: 3, elderAppears: true, sectGrudgeGain: victimIsMember ? 80 : 55, alliedGrudgeGain: 35 }
    : { stage: 2, elderAppears: false, sectGrudgeGain: 30, alliedGrudgeGain: 15 };
  if (crime === "EXTORTION") return home
    ? { stage: 3, elderAppears: false, sectGrudgeGain: victimIsMember ? 30 : 18, alliedGrudgeGain: 8 }
    : { stage: 1, elderAppears: false, sectGrudgeGain: 8, alliedGrudgeGain: 0 };
  if (crime === "ASSAULT") return home
    ? { stage: 3, elderAppears: false, sectGrudgeGain: victimIsMember ? 35 : 20, alliedGrudgeGain: 10 }
    : { stage: 1, elderAppears: false, sectGrudgeGain: 10, alliedGrudgeGain: 0 };
  if (crime === "TRESPASS") return { stage: home ? 2 : 1, elderAppears: false,
    sectGrudgeGain: home ? 6 : 3, alliedGrudgeGain: 0 };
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
  jeongpa: "장로", magyo: "호법", sapa: "두목급 고수", blood: "혈호법", seoe: "빙궁 장로", neutral: "관아 고수",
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
  const y = spawnSurfaceHeight(x, z);
  const effFaction = effectiveFactionOf(loc); // 접경 장악 진영의 고수가 나온다
  const elder = makeNpc(id, `${loc.name.split(" ").pop()} ${ELDER_NAME[effFaction] || "장로"}`,
    x, z, effFaction === "magyo" ? 0x5a1a1a : effFaction === "blood" ? 0x8a1a2a : 0xe8e0cc,
    "감히 본문에서 피를 보다니!", effFaction === "sapa" ? "sapa" : "martial", y);
  elder.faction = effFaction;
  elder.maxHp = 240; elder.hp = 240;
  elder.dmg = 12; elder.combatSpeed = 5.2; elder.isElder = true;
  const decision = decideForNpc(elder, "witnessed_crime", {
    homeGround: true, crimeSeverity: 1, duty: 0.95, witnessed: true, escapeChance: 0.3,
  });
  applyNpcDecision(elder, decision, { hostileSeconds: 30 });
  if (decision.action !== "attack") elder.hostileT = 30; // 장로는 물러서지 않는다
  toast(`⚔ ${elder.name}${subjectJosa(elder.name)} 나타났다! “감히 여기서 피를 보다니, 목숨으로 갚아라!”`, 4200);
  return elder;
}

/** 현재 거점의 기본 경계 단계 (원한·소문·소속·출입 등급 반영). */
export function currentBaseStage(loc, access = currentSectAccess(loc)) {
  const p = S.player;
  const effFaction = effectiveFactionOf(loc);
  let stage = baseAlertStage({
    playerFaction: S.faction, hubFaction: effFaction, hubKind: loc.kind,
    standing: p.standing, credit: p.credit, disguised: p.disguised,
    sectGrudge: S.sectGrudges[loc.id] || 0,
    alliedGrudge: S.factionGrudges[effFaction] || 0,
    knownCriminal: S.npcs.some((n) => n.memories.length > 0) || !!S.accusation,
    frontBalance: frontline().balance,
  });
  // 출입 등급 구역이 있는 문파 거점: 산 아래 마을·산길(공개)에서는 소속만으로
  // 경계하지 않는다 (원수 진영·원한은 기존 규칙 유지). 허락받은 손님도 평온.
  // 예외: 사파 산채의 관문 앞길(sect_path)은 신용을 재는 자리라, 신용 낮은
  // 긴장 진영은 공개 구역이어도 경계(1)를 받는다 (녹림 통행료 관문).
  if (access && stage < 3 && (S.sectGrudges[loc.id] || 0) < 25) {
    const sapaGate = effFaction === "sapa" && access.zone &&
      access.zone.kind === "sect_path";
    if (access.tier === "public" && !sapaGate &&
        access.decision.relation !== "blood_enemy") {
      const allied = S.factionGrudges[effFaction] || 0;
      const cap = allied >= 60 ? 2 : allied >= 25 || p.standing <= -55 ? 1 : 0;
      stage = Math.min(stage, cap);
    }
    else if (!access.violation && access.tier === "guest" && !access.isMember)
      stage = 0;
    // 소속원은 소문·범죄 기록만으로 경계하지 않는다 (원한이 크면 기존 규칙)
    if (access.isMember) stage = 0;
  }
  return stage;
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
  // 누가 달려들지는 각자 판단한다: 원수(마교인)를 본 순찰·협객은 대개 공격하지만,
  // 혼자이고 겁이 많거나 상대 악명이 크면 감시·도움 요청으로 물러설 수 있다.
  // cap은 "한 번에 몰리는 수"의 상한일 뿐, 행동 자체는 상황+성격이 정한다.
  return sectMembers()
    .filter((n) => n.pos.distanceTo(p.pos) < radius)
    .sort((x, y) => x.pos.distanceTo(p.pos) - y.pos.distanceTo(p.pos))
    .filter((n) => {
      const decision = decideForNpc(n, "encounter", {
        bloodEnemy: true, crimeSeverity: 0.7, witnessed: true,
        terrainAdvantage: border ? 0.15 : 0,
      });
      if (decision.action === "watch" || decision.action === "warn" ||
          decision.action === "call_help") n.guardDuty = true;
      return decision.action === "attack" || decision.action === "call_help";
    })
    .slice(0, cap);
}
const isCityMagyoHunt = (loc) =>
  loc.faction === "neutral" && S.faction === "magyo" && !S.player.disguised &&
  loc.kind !== "border"; // 접경 시장은 경계 감시까지만, 도시처럼 사냥하지 않는다
// 접경 시장에서 적대(3)까지 격상되면 곤륜 순찰·협객만 공격한다 (상인·연락책 제외).
const isBorderMarketHunt = (loc) =>
  S.faction === "magyo" && loc.kind === "border" &&
  effectiveFactionOf(loc) === "neutral"; // 장악되면 수비대 전체가 상대한다

function setStage(loc, stage, reason, perception = {}) {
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
    // 적대 단계에서도 구성원 전원이 기계적으로 달려들지는 않는다. 각자 전력·
    // 동료·의무·성격으로 공격/감시/도움 요청/도망을 정한다. 원수 본거지에서는
    // bloodEnemy 가중치가 커서 사실상 전원이 검을 뽑는다.
    const blood = isBloodEnemy(S.faction, effectiveFactionOf(loc)) || isCityMagyoHunt(loc);
    const candidates = (isCityMagyoHunt(loc) || isBorderMarketHunt(loc)) ? cityAttackers(loc) : sectMembers();
    let attackers = 0;
    for (const n of candidates) {
      if (isCityMagyoHunt(loc)) { // cityAttackers에서 이미 결정됨
        n.hostileT = Math.max(n.hostileT || 0, 20); attackers++; continue;
      }
      const decision = decideForNpc(n, "intrusion", {
        bloodEnemy: blood, homeGround: isHomeGround(loc.kind),
        crimeSeverity: perception.crimeSeverity ?? (blood ? 0.8 : 0.55),
        witnessed: true, escapeChance: 0.45,
        grudge: S.sectGrudges[loc.id] || 0,
      });
      applyNpcDecision(n, decision, { hostileSeconds: 20, fleeSeconds: 6 });
      if (decision.action === "attack" || decision.action === "call_help") attackers++;
      if (decision.action === "call_help" && !a.elderSpawned &&
          (isHomeGround(loc.kind) || isBorderHub(loc.kind))) {
        a.elderSpawned = true; spawnElder(loc); // 도움 요청 = 장로 소환
      }
    }
    if (isCityMagyoHunt(loc))
      toast(`⚔ 마교인이다! 정파 순찰과 협객들이 검을 뽑고 달려든다!`, 4200);
    else if (blood && effectiveFactionOf(loc) === "blood")
      toast(`⚔ 혈교의 제단이다! ${S.faction === "sapa" ? "사파 놈" : S.faction === "magyo" ? "마교 놈" : "정파 놈"}은 제물일 뿐 — 피의 제사가 시작된다!`, 4200);
    else if (blood)
      toast(`⚔ ${S.faction === "magyo" ? "마교 놈이다" : "정파 놈이다"}! 묻지도 않고 검부터 뽑는다!`, 4200);
    else
      toast(attackers
        ? `⚔ ${loc.name} 전체가 적대한다! 제자들이 달려든다!`
        : `👁 ${loc.name} 사람들이 경계하며 물러선다…`, 4200);
  }
  if (stage < 3 && prev === 3)
    for (const n of sectMembers()) if (!n.isElder) n.hostileT = 0;
}

/**
 * 범죄가 목격됐을 때 세력 반응을 적용한다 (systems.commitCrime / 확인 사살에서 호출).
 * 목격자가 없으면 호출하지 않는다 — 그 경우 흔적·조사만 남는다.
 */
export const isSanctionedDuelHit = (duelOpponentId, victimId) =>
  !!duelOpponentId && duelOpponentId === victimId;
export function onCrimeWitnessed(crime, victim) {
  if (S.wilderness) return null;
  // 공식 대결 상대 타격은 세력 적대로 번지지 않는다 (서열전 버그 수정)
  if (victim && isSanctionedDuelHit(S.duel?.opponent?.id, victim.id))
    return null;
  // 악당(도적·먼저 공격한 자·주이야기 살수) 처치는 범죄가 아니다:
  // 전리품을 줍거나 확인 사살해도 거점 전체가 적대하면 안 된다.
  if (victim && isVillain(victim)) return null;
  const loc = locationById(S.locationId);
  if (!loc) return null;
  const reaction = witnessedCrimeReaction(crime, loc.kind,
    isMemberVictim(loc, victim), isVillain(victim));
  if (reaction.sectGrudgeGain > 0)
    S.sectGrudges[loc.id] = (S.sectGrudges[loc.id] || 0) + reaction.sectGrudgeGain;
  const effFaction = effectiveFactionOf(loc);
  if (reaction.alliedGrudgeGain > 0 && effFaction !== "neutral")
    S.factionGrudges[effFaction] = (S.factionGrudges[effFaction] || 0) + reaction.alliedGrudgeGain;
  if (!S.sectAlert || S.sectAlert.locationId !== loc.id) resetSectAlert(loc);
  const severity = crime === "KILLING" ? 1 : crime === "ASSAULT" || crime === "EXTORTION" ? 0.65 : 0.3;
  if (reaction.stage > S.sectAlert.stage) setStage(loc, reaction.stage,
    crime === "KILLING" ? "살인자다! 잡아라!" : "감히 본문에서 행패를!",
    { crimeSeverity: severity });
  else if (reaction.stage === 3)
    for (const n of sectMembers()) {
      const decision = decideForNpc(n, "witnessed_crime", {
        homeGround: isHomeGround(loc.kind), crimeSeverity: severity,
        witnessed: true, grudge: S.sectGrudges[loc.id] || 0, escapeChance: 0.45,
      });
      applyNpcDecision(n, decision, { hostileSeconds: 20, fleeSeconds: 6 });
    }
  if (reaction.elderAppears && !S.sectAlert.elderSpawned) {
    S.sectAlert.elderSpawned = true;
    spawnElder(loc);
  }
  if (crime === "KILLING" && (isHomeGround(loc.kind) || isBorderHub(loc.kind)))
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
  if (p.disguised || recoverGraceActive(p) || S.gameMin < borderEncounterReadyAt) return;
  if (S.faction !== "magyo" && S.faction !== "jeongpa") return;
  const w = S.wilderness;
  for (const loc of WORLD_LOCATIONS) {
    const effFaction = effectiveFactionOf(loc); // 접경 장악 진영 순찰과 마주친다
    if (!isBloodEnemy(S.faction, effFaction) ||
        !(isHomeGround(loc.kind) || isBorderHub(loc.kind))) continue; // 혈운관 근처 정파인도 순찰과 마주친다
    const hw = hubWorldPos(loc.id);
    if (!hw) continue;
    const dist = Math.hypot(hw.x - w.worldX, hw.z - w.worldZ);
    if (dist > 280 || dist < 150) continue; // 너무 멀면 안 마주치고, 가까우면 거점 진입이 먼저
    borderEncounterReadyAt = S.gameMin + 720;
    const dx = (hw.x - w.worldX) / (dist || 1), dz = (hw.z - w.worldZ) / (dist || 1);
    const name = effFaction === "magyo" ? "마교 순찰 교도"
      : effFaction === "blood" ? "혈교 순찰 교도" : "정파 순찰 제자";
    const patrol = [];
    for (let i = 0; i < 2; i++) {
      const x = p.pos.x + dx * 16 + (i ? 3 : -3), z = p.pos.z + dz * 16;
      const n = makeNpc(`border_${loc.id}_${Math.floor(S.gameMin)}_${i}`, name, x, z,
        effFaction === "magyo" ? 0x5a1a1a : effFaction === "blood" ? 0x8a1a2a : 0xe8e0cc,
        effFaction === "blood" ? "혈교의 제물이군! 피를 바쳐라!"
          : S.faction === "magyo" ? "마교 놈이다! 검을 뽑아라!" : "정파 놈이다! 죽여라!",
        "martial", groundHeight(x, z, 99));
      n.dmg = 7; n.combatSpeed = 4.8; n.faction = effFaction;
      patrol.push(n);
    }
    // 접경 순찰도 무리 단위로 판단한다. 원수라 대개 바로 공격하지만, 상대가
    // 압도적으로 강하면 감시하며 물러나 보고할 수도 있다.
    const decision = decideGroupBehavior(
      patrol.map((n) => ({ personality: ensurePersonality(n), power: npcPower(n),
        faction: effFaction })),
      { context: "encounter", bloodEnemy: true, duty: 0.8, distance: 16,
        threatPower: currentPlayerPower(), playerStanding: p.standing, playerCredit: p.credit,
        escapeChance: 0.7, witnessed: false },
      { currentAction: null });
    for (const n of patrol) {
      n.behavior = { action: decision.action, context: "encounter", tick: S.tick };
      applyNpcDecision(n, decision, { hostileSeconds: 30, fleeSeconds: 8 });
    }
    toast(decision.action === "attack" || decision.action === "call_help"
      ? `⚔ 접경에서 ${name}와 마주쳤다! 원수끼리 말은 필요 없다!`
      : `👁 접경에서 ${name}가 이쪽을 경계하며 물러난다… 보고가 올라갈 것이다.`, 4200);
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

  const access = currentSectAccess(loc);
  const base = currentBaseStage(loc, access);
  // 산문 허락 안내: 허락 없이 산길에서 산문에 가까워지면 한 번 알린다.
  if (access && !access.isMember && !access.hasPermit && !a.gateHinted &&
      access.zone && access.zone.kind === "sect_path") {
    const guard = S.npcs.find((n) => n.job === "guard" && n.active && !n.dead);
    if (guard && guard.pos.distanceTo(p.pos) < 20) {
      a.gateHinted = true;
      toast(`🚪 산문 앞이다. ${guard.name}에게 용무를 밝히고 허락을 받아야 ` +
        `객전·연무장에 들어갈 수 있다 (핵심 구역은 소속원만)`, 5200);
    }
  }
  // 무단 진입: 허락 없이 외곽/핵심 구역에 있으면 경고 → 유예 후 적대.
  // 허용 구역으로 물러나면 경계로 가라앉는다 (원한·원수 적대는 기존 규칙).
  const accessViolation = !!(access && access.violation && base < 3);
  if (accessViolation) {
    a.accessT = (a.accessT || 0) + dt;
    const expired = access.permit && !access.hasPermit;
    const reason = expired
      ? "허락 시간이 지났소. 산문 밖으로 물러나시오!"
      : access.tier === "core"
        ? "핵심 구역은 본문 제자만 들어오오. 당장 물러나시오!"
        : "허락 없이 산문을 넘었소. 물러나 산문지기에게 허락을 받으시오!";
    const stage = intrusionStage({ tier: access.tier, allowed: false,
      secondsInside: a.accessT });
    if (stage === 3) { if (a.stage < 3) setStage(loc, 3); }
    else if (a.stage !== 2) setStage(loc, 2, reason); // 위장 등으로 적대에서 경고로 가라앉음
    else if (!a.accessWarned) { a.accessWarned = true; toast(`⚠ ${reason}`, 4200); }
  }
  if (!accessViolation && a.accessT) { a.accessT = 0; a.accessWarned = false; }
  // 무단 진입 경고를 받고 허용 구역으로 물러나면 경계로 가라앉는다.
  if (access && !access.violation && a.stage === 2 && base < 2) {
    setStage(loc, 1); toast("물러나자 경계가 조금 풀렸다… 산문에서 허락을 받자", 3200);
  }
  if (!a.welcomed && base === 0 &&
      (isHomeGround(loc.kind) || isBorderHub(loc.kind)) &&
      (access ? access.isMember : isOwnFaction(S.faction, effectiveFactionOf(loc)))) {
    a.welcomed = true;
    toast(`🏯 ${loc.name}에 돌아왔다. 제자들이 예를 갖춘다.`, 3200);
  }
  if (accessViolation) { /* 위 무단 진입 판정이 단계를 정한다 */ }
  else if (a.stage < base) setStage(loc, base);
  else if (a.stage === 2) {
    a.warnT += dt;
    const next = warningEscalation({
      secondsSinceWarn: a.warnT,
      movedDeeperMeters: distFromExit(loc) - (a.warnDistFromExit || 0),
      nearExit: nearExit(loc),
    });
    if (next === 3) setStage(loc, 3);
    else if (next === 1 && base < 2) { setStage(loc, 1); toast("물러나자 경계가 조금 풀렸다…", 2600); }
  } else if (a.stage === 3 && recoverGraceActive(p)) {
    // 쓰러짐·회복 유예 중에는 적대 단계여도 새로 달려들지 않는다.
    // 단계 자체는 남아 있어, 유예가 끝날 때까지 머물면 다시 적대한다.
  } else if (a.stage === 3) {
    // 적대 유지. 원수 본거지·도시 마교인 사냥은 위장 없이 거점에 있는 한
    // 가라앉지 않는다 — 따돌려도 다시 발견하면 바로 공격한다.
    // 위장하거나 원한이 식어 기본 단계가 내려가면 그때 가라앉는다.
    const members = sectMembers();
    const nearest = members.length
      ? Math.min(...members.map((n) => n.pos.distanceTo(p.pos))) : Infinity;
    if (base < 3 && (nearest > 42 || (!access && isAboveLocalGround(p.pos.y, S.hubBaseY, 3.2)) || p.disguised)) {
      a.calmT = (a.calmT || 0) + dt;
      if (a.calmT > 5) {
        a.calmT = 0;
        setStage(loc, Math.max(1, base));
        toast("따돌렸다. 하지만 이 문파의 원한과 소문은 남는다…", 3600);
      }
    } else {
      a.calmT = 0;
      const attackers = (isCityMagyoHunt(loc) || isBorderMarketHunt(loc)) ? cityAttackers(loc)
        : members.filter((n) => n.pos.distanceTo(p.pos) < 45);
      for (const n of attackers) {
        // 도망/항복/감시를 택한 구성원은 적대 단계에서도 다시 끌어오지 않는다.
        // 단, 주기적으로 재판단해 상황이 바뀌면(동료 합류 등) 다시 달려들 수 있다.
        n.decideT = (n.decideT || 0) - dt;
        if (n.decideT <= 0 && !n.isElder) {
          n.decideT = 2.5;
          const decision = decideForNpc(n, "combat", {
            bloodEnemy: isBloodEnemy(S.faction, effectiveFactionOf(loc)),
            homeGround: isHomeGround(loc.kind), crimeSeverity: 0.7,
            witnessed: true, escapeChance: 0.45,
            grudge: S.sectGrudges[loc.id] || 0,
          });
          applyNpcDecision(n, decision, { hostileSeconds: 6, fleeSeconds: 5 });
          if (decision.action === "call_help" && !a.elderSpawned &&
          (isHomeGround(loc.kind) || isBorderHub(loc.kind))) {
            a.elderSpawned = true; spawnElder(loc);
          }
        } else if (!n.behavior || n.behavior.action === "attack" || n.isElder) {
          n.hostileT = Math.max(n.hostileT || 0, 6);
        }
      }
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
      if (n.pos.distanceTo(p.pos) >= radius) continue;
      // 일반인도 전원 기계적으로 도망가지 않는다. 겁·악명·거리로 갈린다.
      const decision = decideForNpc(n, "encounter", {
        crimeSeverity: 0.7, witnessed: true, escapeChance: 0.8,
      });
      applyNpcDecision(n, decision, { fleeSeconds: 1.6 });
      if (decision.action === "flee") fled = true;
    }
    if (fled && !a.cityFleeToasted) {
      a.cityFleeToasted = true;
      toast("😱 사람들이 마교인을 보고 흩어져 도망친다!", 3200);
    }
  }

  // 경계(1)·경고(2): 문지기 1~2명이 다가와 감시/막아선다
  if ((a.stage === 1 || a.stage === 2) && !p.downed) {
    const guards = sectMembers()
      .filter((n) => loc.kind !== "border" ||
        (npcFaction(n) !== S.faction && npcFaction(n) !== "sapa"))
      .sort((x, y) => x.pos.distanceTo(p.pos) - y.pos.distanceTo(p.pos)).slice(0, 2);
    for (const g of guards) {
      if (g.hostileT > 0 || (S.duel && S.duel.opponent === g)) continue;
      // 문지기도 판단한다: 대개 경고/감시지만, 원수거나 범죄 심각도가 높으면
      // 단계와 무관하게 검을 뽑을 수 있다.
      g.decideT = (g.decideT || 0) - dt;
      if (g.decideT <= 0) {
        g.decideT = 2;
        const decision = decideForNpc(g, "intrusion", {
          bloodEnemy: isBloodEnemy(S.faction, effectiveFactionOf(loc)) && !p.disguised,
          homeGround: isHomeGround(loc.kind),
          crimeSeverity: a.stage === 2 ? 0.45 : 0.15, witnessed: true,
          escapeChance: 0.4, grudge: S.sectGrudges[loc.id] || 0,
        });
        // 무단 진입 경고 중에는 유예 시간(intrusionStage)이 격상을 정한다.
        // 문지기 판단이 경고를 건너뛰어 바로 공격하게 두지 않는다.
        if (decision.action === "attack" && !accessViolation &&
            loc.kind !== "border") { setStage(loc, 3); break; }
        if (decision.action === "call_help" && !accessViolation &&
            !a.elderSpawned &&
            (isHomeGround(loc.kind) || isBorderHub(loc.kind))) {
          a.elderSpawned = true; spawnElder(loc);
        }
        g.guardAction = decision.action;
      }
      const d = g.pos.distanceTo(p.pos);
      const keep = (a.stage === 2 || g.guardAction === "warn") ? 3.2 : 6.5;
      if (d > keep + 0.6) moveNpcToward(g, p.pos.x, p.pos.z, a.stage === 2 ? 3.4 : 2.6, dt, { combat: true });
      else g.mesh.group.rotation.y = Math.atan2(p.pos.x - g.pos.x, p.pos.z - g.pos.z);
      g.mesh.group.position.copy(g.pos);
      g.guardDuty = true;
    }
  }
}
