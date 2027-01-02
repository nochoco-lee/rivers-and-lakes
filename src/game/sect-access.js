// sect-access.js — 문파 거점 출입 허락 (코어 sect-access.ts 미러 + 게임 연동)
// 산 아래 마을·산길은 공개, 산문 안 외곽·객전은 허락받은 손님까지,
// 핵심 구역(본전·장서각·숙소)은 소속 문파원만. 설계 docs/sect-hub-access.md.
import { S } from "./state.js";
import { hubLayoutOf } from "./data.js";
import { zoneAtPos } from "./rules.js";
import { toast } from "./ui.js";
import { affiliation, sectHere } from "./sects.js";

// ---------- 코어 미러 규칙 ----------
export function zoneKindAccessTier(kind) {
  if (kind === "sect_core") return "core";
  if (kind === "sect_outer") return "guest";
  return "public";
}
export const VISIT_PURPOSES = {
  quest: { label: "의뢰·용무", durationMin: 1440 },
  teaching: { label: "무공 전수 청하기", durationMin: 720 },
  sightseeing: { label: "구경·참배", durationMin: 360 },
  join: { label: "입문 문의", durationMin: 720 },
};
export function makePermit(hubId, purpose, gameMin) {
  return { hubId, purpose, grantedAtGameMin: gameMin,
    expiresAtGameMin: gameMin + VISIT_PURPOSES[purpose].durationMin };
}
export function permitActive(permit, hubId, gameMin) {
  return !!permit && permit.hubId === hubId && gameMin < permit.expiresAtGameMin;
}
export function sanitizeSectVisits(raw, validHubIds) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const valid = validHubIds ? new Set(validHubIds) : null;
  for (const [hubId, v] of Object.entries(raw)) {
    if (valid && !valid.has(hubId)) continue;
    if (typeof v !== "object" || v === null) continue;
    if (!v.purpose || !(v.purpose in VISIT_PURPOSES)) continue;
    if (!Number.isFinite(v.grantedAtGameMin) || !Number.isFinite(v.expiresAtGameMin))
      continue;
    if (v.expiresAtGameMin <= v.grantedAtGameMin) continue;
    out[hubId] = { hubId, purpose: v.purpose,
      grantedAtGameMin: v.grantedAtGameMin, expiresAtGameMin: v.expiresAtGameMin };
  }
  return out;
}
// 원수 쌍 — faction-relations.ts HOSTILE_FACTION_PAIRS 미러(정↔마·정↔혈·마↔혈·사↔혈).
const isBloodEnemyPair = (pf, hf) =>
  (pf === "magyo" && hf === "jeongpa") || (pf === "jeongpa" && hf === "magyo") ||
  (pf === "jeongpa" && hf === "blood") || (pf === "blood" && hf === "jeongpa") ||
  (pf === "magyo" && hf === "blood") || (pf === "blood" && hf === "magyo") ||
  (pf === "sapa" && hf === "blood") || (pf === "blood" && hf === "sapa");
export function sectRelation(input) {
  if (input.isMember) return "member";
  if (isBloodEnemyPair(input.playerFaction, input.hubFaction) && !input.disguised)
    return "blood_enemy";
  if (input.playerFaction !== "nangin" && input.playerFaction === input.hubFaction)
    return "same_faction";
  return "outsider";
}
export function sectAccessDecision(input) {
  const relation = sectRelation(input);
  if (input.tier === "public")
    return { allowed: true, relation, requiredAction: "none",
      reason: "산 아래 마을과 산길은 누구나 오간다" };
  if (relation === "member")
    return { allowed: true, relation, requiredAction: "none",
      reason: "소속 문파원은 자유롭게 출입한다" };
  if (relation === "blood_enemy")
    return { allowed: false, relation, requiredAction: "leave",
      reason: "원수 진영은 허락 대상이 아니다 (발견 즉시 적대)" };
  if (input.sectGrudge >= 25)
    return { allowed: false, relation, requiredAction: "leave",
      reason: "이 문파와 원한이 쌓여 출입이 막혔다" };
  if (input.tier === "core")
    return { allowed: false, relation, requiredAction: "member_only",
      reason: "핵심 구역(본전·장서각·숙소)은 소속 문파원만 들어간다" };
  if (input.hasPermit)
    return { allowed: true, relation, requiredAction: "none",
      reason: "산문지기의 허락을 받은 손님이다 (객전·연무장까지)" };
  return { allowed: false, relation, requiredAction: "ask_gate",
    reason: relation === "same_faction"
      ? "같은 진영이라도 산문에서 허락을 받아야 들어간다"
      : "산문지기에게 용무를 밝히고 허락을 받아야 들어간다" };
}
export function permitDecision(input) {
  const durationMin = VISIT_PURPOSES[input.purpose].durationMin;
  const deny = (reason) => ({ granted: false, reason, durationMin });
  const grant = (reason) => ({ granted: true, reason, durationMin });
  const relation = sectRelation({ ...input, tier: "guest", hasPermit: false });
  if (relation === "member") return grant("소속 문파원은 허락이 필요 없다");
  if (relation === "blood_enemy")
    return deny("원수 진영의 자는 산문을 넘을 수 없다");
  if (input.sectGrudge >= 25)
    return deny("본문과 원한이 쌓인 자는 들일 수 없다");
  if (input.alliedGrudge >= 60)
    return deny("같은 진영 문파를 건드렸다는 소문이 돌아 들일 수 없다");
  if (input.knownCriminal && input.standing <= -35)
    return deny("행적이 알려진 자라 산문을 열 수 없다");
  if (relation === "same_faction")
    return grant("같은 진영의 손님이다. 객전과 연무장까지 드시오");
  const tense = input.playerFaction !== "nangin" &&
    input.playerFaction !== input.hubFaction;
  if (tense) {
    if (input.credit >= 35 && input.standing > -35)
      return grant("신용을 보고 들이겠소. 객전 밖으로는 나가지 마시오");
    return deny("진영이 다른 자는 신용이 서지 않으면 들일 수 없소");
  }
  if (input.standing <= -55) return deny("악명이 자자해 산문을 열 수 없소");
  if (input.purpose === "teaching" && input.standing < 0)
    return deny("전수를 청하려면 먼저 이름값을 하시오 (평판 부족)");
  return grant("용무를 확인했소. 객전과 연무장까지 드시오");
}
export const INTRUSION_GRACE_SEC = { guest: 12, core: 6 };
export function intrusionStage({ tier, allowed, secondsInside }) {
  if (allowed || tier === "public") return 0;
  const grace = tier === "core" ? INTRUSION_GRACE_SEC.core
    : INTRUSION_GRACE_SEC.guest;
  return secondsInside >= grace ? 3 : 2;
}

// ---------- 게임 상태 연동 ----------
/** 이 거점에 출입 등급 구역(sect_outer/sect_core)이 있는가. */
export function hubHasSectAccess(hubId) {
  const layout = hubLayoutOf(hubId);
  return !!(layout && (layout.zones || []).some(
    (z) => z.kind === "sect_outer" || z.kind === "sect_core"));
}
/** 플레이어가 지금 선 구역의 출입 등급과 판정. 등급 구역 없는 거점은 null. */
export function currentSectAccess(loc) {
  if (!loc || S.wilderness || !hubHasSectAccess(loc.id)) return null;
  const zone = zoneAtPos(S.player.pos.x, S.player.pos.z);
  const tier = zoneKindAccessTier(zone && zone.kind);
  const sect = sectHere();
  const isMember = !!sect && affiliation().sectId === sect.id;
  const permit = (S.sectVisits || {})[loc.id] || null;
  const hasPermit = permitActive(permit, loc.id, S.gameMin);
  const decision = sectAccessDecision({
    playerFaction: S.faction, hubFaction: loc.faction, isMember, tier,
    hasPermit, disguised: S.player.disguised,
    sectGrudge: S.sectGrudges[loc.id] || 0,
  });
  return { zone, tier, sect, isMember, permit, hasPermit, decision,
    violation: tier !== "public" && !decision.allowed };
}
/** 산문지기에게 허락을 청한다. 성공하면 S.sectVisits에 시간 제한 허락 기록. */
export function requestSectPermit(loc, purpose, guardName) {
  const sect = sectHere();
  const isMember = !!sect && affiliation().sectId === sect.id;
  const decision = permitDecision({
    playerFaction: S.faction, hubFaction: loc.faction, isMember, purpose,
    disguised: S.player.disguised, sectGrudge: S.sectGrudges[loc.id] || 0,
    standing: S.player.standing, credit: S.player.credit,
    knownCriminal: S.npcs.some((n) => n.memories.length > 0) || !!S.accusation,
    alliedGrudge: S.factionGrudges[loc.faction] || 0,
  });
  const who = guardName || "산문지기";
  if (!decision.granted) {
    toast(`🚪 ${who}: “${decision.reason}”`, 4200);
    return decision;
  }
  if (!isMember) {
    S.sectVisits = S.sectVisits || {};
    S.sectVisits[loc.id] = makePermit(loc.id, purpose, S.gameMin);
  }
  const hours = Math.round(decision.durationMin / 60);
  toast(`🚪 ${who}: “${decision.reason}” ` +
    `(허락 ${hours}시간 · 객전·연무장까지, 핵심 구역은 소속원만)`, 5200);
  return decision;
}
/** 산문지기 상호작용 메뉴 (actions.js가 붙인다). 소속원이면 메뉴 없음. */
export function gateMenuOptions(npc, loc) {
  if (!loc || npc.job !== "guard" || !hubHasSectAccess(loc.id)) return [];
  const access = currentSectAccess(loc);
  if (!access || access.isMember) return [];
  if (access.hasPermit) {
    const leftH = Math.max(1, Math.round(
      (access.permit.expiresAtGameMin - S.gameMin) / 60));
    return [{ label: `🚪 출입 허락 확인 (${VISIT_PURPOSES[access.permit.purpose].label} · ${leftH}시간 남음)`,
      fn: () => toast(`${npc.name}: “허락이 살아 있소. 객전과 연무장까지 드시오. ` +
        `본전·장서각 쪽 핵심 구역은 본문 제자만 들어가오.”`, 4600) }];
  }
  return Object.entries(VISIT_PURPOSES).map(([purpose, info]) => ({
    label: `🚪 산문 출입 허락 청하기 — ${info.label} (${Math.round(info.durationMin / 60)}시간)`,
    fn: () => requestSectPermit(loc, purpose, npc.name),
  }));
}
// ---------- 문파원/외인 생활 액션 분기 (코어 미러, 우선순위 23번) ----------
export function sectLifeAccess({ relation, tier, hasPermit, purpose }) {
  const member = relation === "member";
  const guest = !member && relation !== "blood_enemy" && hasPermit;
  const purposeOk = (list) => member || (guest && (!purpose || list.includes(purpose)));
  const actions = {
    arenaTraining: member,
    sectMeal: member || guest,
    sectLodging: member,
    library: member,
    sectQuest: member || purposeOk(["quest", "join"]),
    duel: member || guest,
    teaching: member || purposeOk(["teaching", "join"]),
  };
  const noPermit = "산문 허락 없이는 사문 안쪽 일을 청할 수 없다. 산문지기에게 용무를 밝히시오";
  const memberOnly = "숙소와 장서각은 본문 제자만 드나든다. 손님은 객전과 연무장까지요";
  const blood = "원수 진영의 자와는 말도 섞지 않는다";
  const purposeReason = "허락받은 용무가 아니다. 산문지기에게 목적을 다시 밝히시오";
  const reasonFor = (a) => {
    if (actions[a]) return "";
    if (relation === "blood_enemy") return blood;
    if (a === "sectLodging" || a === "library" || a === "arenaTraining")
      return guest ? memberOnly : noPermit;
    if (guest) return purposeReason;
    return tier === "public"
      ? "그 일은 산문 안에서만 한다. 먼저 산문지기에게 허락을 받으시오"
      : noPermit;
  };
  const reasons = Object.fromEntries(Object.keys(actions).map((a) => [a, reasonFor(a)]));
  const tone = member ? "member"
    : relation === "blood_enemy" ? "blood_enemy"
    : guest && relation === "same_faction" ? "same_faction_guest"
    : guest ? "guest" : "outsider";
  const greeting = member
    ? "사문으로 돌아오셨소. 연무장과 숙소, 장서각은 언제든 쓰시오"
    : relation === "blood_enemy" ? blood
    : guest && relation === "same_faction"
      ? "같은 진영의 손님이시군요. 객전과 연무장까지 드시오. 숙소와 장서각은 본문 제자만 드나듭니다"
    : guest ? "허락받은 손님이시군요. 객전 밖으로는 나가지 마시오"
    : "외인이 산문 안쪽 일을 청하려면 먼저 산문지기에게 허락을 받으시오";
  return { relation, tone, actions, reasons, greeting };
}
/** 지금 거점이 문파 거점(등급 구역 보유)이면 생활 액션 판정, 아니면 null. */
export function currentSectLife(loc) {
  const access = currentSectAccess(loc);
  if (!access) return null;
  const life = sectLifeAccess({
    relation: access.decision.relation, tier: access.tier,
    hasPermit: access.hasPermit,
    purpose: access.hasPermit ? access.permit.purpose : null,
  });
  return { ...access, life };
}
/** NPC가 사문 안쪽 사람인가 (외곽·핵심 구역 근무자/무인). 마을 사람은 아니다. */
export function isSectInnerNpc(npc) {
  return !!npc && (npc.zone === "outer" || npc.zone === "core" ||
    /지객|연무장|수제자|장서각|계율|장로|내문지기|반당지기|약방 제자|대장간 제자/.test(`${npc.name || ""} ${npc.roleTitle || ""}`));
}
