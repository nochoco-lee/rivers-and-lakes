// sects.js — 문파 입문·공헌·승급 + 시작 선택 세분화
// 규칙(입문 자격·공헌·지위·이탈 대가)은 코어 src/core/sects.ts 미러다.
// 문파/출신 정의는 data/sects.json (fetch 실패 시 data.js 내장 복사본).
// 낭인은 문파 본거지의 접선 창구 NPC에게 입문하고, 문파 의뢰로 공헌을
// 쌓아 지위가 오르며, 지위 따라 대표 무공 전수·시설 할인·NPC 대우가
// 갈린다. 이탈/파문은 원한을 남기고 낭인으로 돌아간다.
import { originDefById, originDefs, sectDefById, sectDefs } from "./data.js?v=202612281038";
import { S } from "./state.js?v=202612281038";
import { clampStanding, inferNpcJob } from "./rules.js?v=202612281038";
import { toast } from "./ui.js?v=202612281038";
import { STARTING_INVENTORY } from "./economy.js?v=202612281038";
import { playSfx } from "./audio.js?v=202612281038";
import { frontline } from "./frontline.js?v=202612281038";

// ---------- 코어 미러 (src/core/sects.ts와 같은 규칙) ----------
export const emptyAffiliation = () => ({
  originId: null, sectId: null, contribution: 0, joinedAtGameMin: null, former: [],
});
export const RANKS = [
  { rank: 0, minContribution: 0 },
  { rank: 1, minContribution: 30 },
  { rank: 2, minContribution: 90 },
  { rank: 3, minContribution: 200 },
];
export const RANK_NAMES = {
  jeongpa: ["외문제자", "정식제자", "핵심제자", "장로후보"],
  sapa: ["졸개", "정예", "간부", "부두목"],
  magyo: ["교도", "정예교도", "호법후보", "장로후보"],
};
export function rankForContribution(contribution) {
  let rank = 0;
  for (const r of RANKS) if (contribution >= r.minContribution) rank = r.rank;
  return rank;
}
export const rankName = (faction, contribution) =>
  RANK_NAMES[faction][rankForContribution(contribution)];
/** 개방 소속 지위 0~3 (정보망 혜택 판정). 개방 소속이 아니면 -1. */
export function gaebangRank(aff) {
  return aff.sectId === "gaebang"
    ? rankForContribution(aff.contribution) : -1;
}
export function contributionToNextRank(contribution) {
  const rank = rankForContribution(contribution);
  return rank >= RANKS.length - 1
    ? null : RANKS[rank + 1].minContribution - contribution;
}
export function sectPerks(rank) {
  const r = Math.min(3, Math.max(0, rank));
  return {
    teachDiscount: [0, 0.25, 0.5, 0.75][r],
    shopDiscount: [0, 0.1, 0.2, 0.3][r],
    freeTreatment: rank >= 2,
    freeMeal: rank >= 1,
    canLearnRepresentative: rank >= 1,
  };
}
export const sectById = (sects, id) => sects.find((s) => s.id === id) || null;
export const originById = (origins, id) => origins.find((o) => o.id === id) || null;
export const originsForFaction = (origins, faction) =>
  origins.filter((o) => o.faction === faction && !o.legacy);
export const sectHubIds = (sect) =>
  [sect.homeHubId, ...(sect.branchHubIds || [])]; // 본거지+분타 (코어 미러)
export const isSectHub = (sect, hubId) => sectHubIds(sect).includes(hubId);
export const sectAtHub = (sects, hubId, preferredSectId) => {
  if (preferredSectId) {
    const mine = sects.find((s) => s.id === preferredSectId &&
      isSectHub(s, hubId));
    if (mine) return mine;
  }
  return sects.find((s) => isSectHub(s, hubId)) || null;
};
export function isSectContact(sect, npc) {
  if (npc.role && sect.contactRoles.includes(npc.role)) return true;
  if (npc.job && (sect.contactJobs || []).includes(npc.job)) return true;
  if (npc.name && (sect.contactNameIncludes || [])
      .some((w) => npc.name.includes(w))) return true;
  return false;
}
export function joinEligibility(state, sect, ctx) {
  if (state.sectId === sect.id) return { ok: false, reason: "이미 이 문파의 일원이다" };
  if (state.sectId) return { ok: false, reason: "이미 다른 문파에 속해 있다. 먼저 그곳을 떠나야 한다" };
  if (state.former.some((f) => f.sectId === sect.id && f.reason === "expel"))
    return { ok: false, reason: "파문당한 문파는 다시 받아주지 않는다" };
  if (ctx.sectGrudge >= 25)
    return { ok: false, reason: "이 문파와 원한이 깊어 문을 열어주지 않는다" };
  const blood = (ctx.faction === "jeongpa" && sect.faction === "magyo") ||
    (ctx.faction === "magyo" && sect.faction === "jeongpa");
  if (blood) return { ok: false, reason: "원수 진영의 문파는 입문을 받지 않는다" };
  if (sect.faction === "jeongpa") {
    if (ctx.faction === "sapa" && ctx.standing < 20)
      return { ok: false, reason: "사파 출신은 평판 +20 이상이어야 정파가 받아준다 (개과천선 증명)" };
    if (ctx.standing < -10)
      return { ok: false, reason: "평판이 너무 나빠 정파 문파가 받아주지 않는다 (평판 -10 이상 필요)" };
  }
  if (sect.faction === "sapa" && ctx.credit < 10)
    return { ok: false, reason: "신용이 너무 낮아 사파 조직이 받아주지 않는다 (신용 10 이상 필요)" };
  if (sect.faction === "magyo" && ctx.faction === "nangin" && ctx.standing > 10)
    return { ok: false, reason: "협객의 이름이 높은 자는 마교가 경계한다 (평판 +10 이하 필요)" };
  return { ok: true, reason: "" };
}
export function joinSect(state, sect, gameMin) {
  return {
    state: { ...state, sectId: sect.id, contribution: 0,
      joinedAtGameMin: gameMin, former: [...state.former] },
    faction: sect.faction,
  };
}
export function contributionForQuest(quest, sect) {
  if (!sect) return 0;
  const sectSources = ["sect", "magyo", "sapa", "ally"];
  if (!quest.source || !sectSources.includes(quest.source)) return 0;
  const base = quest.scope === "long" ? 30 : quest.scope === "field" ? 20 : 12;
  if (quest.originHubId && isSectHub(sect, quest.originHubId)) return base; // 분타 전액
  const sourceFaction = quest.source === "sect" || quest.source === "ally"
    ? "jeongpa" : quest.source;
  return sourceFaction === sect.faction ? Math.floor(base / 2) : 0;
}
export function gainContribution(state, amount) {
  const before = rankForContribution(state.contribution);
  if (!state.sectId || amount <= 0)
    return { state, gained: 0, rankUp: false, rank: before };
  const next = { ...state, contribution: state.contribution + amount,
    former: [...state.former] };
  const rank = rankForContribution(next.contribution);
  return { state: next, gained: amount, rankUp: rank > before, rank };
}
export function leaveSect(state, sect, opts) {
  const rank = rankForContribution(state.contribution);
  const expelled = !!opts.expelled;
  return {
    state: { ...state, sectId: null, contribution: 0, joinedAtGameMin: null,
      former: [...state.former,
        { sectId: sect.id, reason: expelled ? "expel" : "leave",
          gameMin: opts.gameMin }] },
    faction: "nangin",
    grudgeGain: expelled ? 40 + rank * 15 : 15 + rank * 10,
    standingLoss: sect.faction === "jeongpa" ? (expelled ? 15 : 5) : 0,
    creditLoss: sect.faction === "sapa" ? (expelled ? 15 : 5) : 0,
  };
}
export function sanitizeAffiliation(raw, opts = {}) {
  const out = emptyAffiliation();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const sects = opts.sectIds ? new Set(opts.sectIds) : null;
  const origins = opts.originIds ? new Set(opts.originIds) : null;
  if (typeof raw.originId === "string" && (!origins || origins.has(raw.originId)))
    out.originId = raw.originId;
  if (typeof raw.sectId === "string" && (!sects || sects.has(raw.sectId)))
    out.sectId = raw.sectId;
  if (typeof raw.contribution === "number" && Number.isFinite(raw.contribution))
    out.contribution = Math.max(0, raw.contribution);
  if (!out.sectId) out.contribution = 0;
  if (typeof raw.joinedAtGameMin === "number" && Number.isFinite(raw.joinedAtGameMin))
    out.joinedAtGameMin = raw.joinedAtGameMin;
  if (Array.isArray(raw.former)) {
    for (const f of raw.former) {
      if (!f || typeof f.sectId !== "string") continue;
      if (sects && !sects.has(f.sectId)) continue;
      out.former.push({
        sectId: f.sectId,
        reason: f.reason === "expel" ? "expel" : "leave",
        gameMin: typeof f.gameMin === "number" && Number.isFinite(f.gameMin)
          ? f.gameMin : 0,
      });
    }
  }
  return out;
}

// ---------- 게임 상태 연동 ----------
export const affiliation = () => (S.affiliation ||= emptyAffiliation());
export const currentSect = () => sectDefById(affiliation().sectId);
export const currentOrigin = () => originDefById(affiliation().originId);
export const currentRank = () => rankForContribution(affiliation().contribution);
export const sectHere = () => {
  if (S.wilderness) return null;
  // 혈운관 분타가 정파에 함락되면 분타 혜택·접선이 끊긴다 (frontline.js)
  if (S.locationId === "magyo_outpost" &&
      frontline().control.magyo_outpost !== "magyo") return null;
  return sectAtHub(sectDefs(), S.locationId, affiliation().sectId);
};
export const isMemberHere = () => {
  const sect = sectHere();
  return !!sect && affiliation().sectId === sect.id;
};
/** NPC가 현재 거점 문파의 접선 창구인가 (입문·이탈 메뉴 표시). */
export function sectContactHere(npc) {
  const sect = sectHere();
  if (!sect || !npc) return null;
  const info = { role: npc.role,
    job: npc.job || inferNpcJob(npc.name, npc.role), name: npc.name };
  return isSectContact(sect, info) ? sect : null;
}
/** 현재 거점이 내 문파 본거지일 때의 혜택 (아니면 null). */
export function perksHere() {
  return isMemberHere() ? sectPerks(currentRank()) : null;
}
/** 소속 한 줄 (HUD 상세 패널·호칭 표시용). */
export function affiliationLine() {
  const aff = affiliation(), sect = currentSect(), origin = currentOrigin();
  const parts = [];
  if (origin) parts.push(`출신 ${origin.name}`);
  if (sect) {
    const next = contributionToNextRank(aff.contribution);
    parts.push(`${sect.name} ${rankName(sect.faction, aff.contribution)}` +
      ` (공헌 ${Math.floor(aff.contribution)}${next === null ? " · 최고 지위" : ` · 다음 지위까지 ${next}`})`);
  } else if (S.playerSect) {
    const ps = S.playerSect;
    parts.push(`${ps.name} 문주 (제자 ${ps.disciples.length} · 자금 ${Math.floor(ps.treasury)}냥 · 문파 평판 ${Math.round(ps.reputation)})`);
  } else parts.push("무소속 낭인");
  return parts.join(" · ");
}

/**
 * 출신 적용 (새 게임): 진영·평판·신용·금화·소지품·시작 무공·소속을 정한다.
 * 씬 로드와 무공 수치 반영(refreshMartialStats)은 호출자(main)가 한다.
 * 반환: 출신 정의 또는 null.
 */
export function applyOrigin(originId) {
  const origin = originDefById(originId);
  if (!origin) return null;
  const p = S.player;
  S.faction = origin.faction;
  p.standing = origin.standing;
  p.credit = origin.credit;
  p.gold = origin.gold;
  p.hp = 100; p.energy = 100; p.heat = 0; p.disguised = false;
  p.injuryT = 0; p.satietyUntil = 0; p.drunkUntil = 0; p.weaponBuffUntil = 0;
  S.debt = 0;
  S.inventory = { ...STARTING_INVENTORY };
  S.shops = {}; // 새 게임: 상점 재고·흥정 기록 초기화 (economy.js)
  for (const [id, n] of Object.entries(origin.startItems || {}))
    S.inventory[id] = (S.inventory[id] || 0) + n;
  const learned = {};
  for (const artId of origin.startArts || [])
    learned[artId] = { xp: 0, source: "origin" };
  S.martial = { learned, active: (origin.startArts || []).slice(0, 3), focus: (origin.startArts || [])[0] || null, teacherCd: {}, permissions: [], libraryCd: {} };
  S.playerSect = null; // 새 게임: 자기 문파 없음 (player-sect.js)
  S.affiliation = {
    originId: origin.id,
    sectId: origin.sectId,
    contribution: origin.sectId ? 10 : 0, // 출신 제자는 외문에서 조금 앞선 출발
    joinedAtGameMin: origin.sectId ? S.gameMin : null,
    former: [],
  };
  return origin;
}

/** 입문 실행 (메뉴에서 호출). 성공하면 true. */
export function joinSectHere(npc) {
  const sect = sectContactHere(npc) || sectHere();
  if (!sect) return false;
  if (S.playerSect) { // 자기 문파 문주는 남의 문파에 입문할 수 없다 (해산 먼저)
    toast(`${npc ? npc.name : sect.name}: “${S.playerSect.name} 문주께서 어찌 남의 문하에 드시오. 문파를 해산하고 오시오.”`, 4600);
    return false;
  }
  const p = S.player;
  const elig = joinEligibility(affiliation(), sect, {
    faction: S.faction, standing: p.standing, credit: p.credit,
    sectGrudge: S.sectGrudges[sect.homeHubId] || 0,
  });
  if (!elig.ok) {
    toast(`${npc ? npc.name : sect.name}: “${elig.reason}.”`, 4200);
    return false;
  }
  const res = joinSect(affiliation(), sect, S.gameMin);
  S.affiliation = res.state;
  S.faction = res.faction;
  playSfx("sectBell");
  toast(`🏯 ${sect.name}에 입문했다. 지위는 ${rankName(sect.faction, 0)}. ` +
    `문파 의뢰로 공헌을 쌓으면 지위가 오른다`, 5200);
  return true;
}

/** 이탈/파문 실행: 원한·평판/신용 대가를 치르고 낭인이 된다. */
export function leaveCurrentSect(expelled = false) {
  const sect = currentSect();
  if (!sect) return false;
  const p = S.player;
  const res = leaveSect(affiliation(), sect, { expelled, gameMin: S.gameMin });
  S.affiliation = res.state;
  S.faction = res.faction;
  S.sectGrudges[sect.homeHubId] =
    (S.sectGrudges[sect.homeHubId] || 0) + res.grudgeGain;
  if (res.standingLoss) p.standing = clampStanding(p.standing - res.standingLoss);
  if (res.creditLoss) p.credit = Math.max(0, p.credit - res.creditLoss);
  toast(expelled
    ? `🏯 ${sect.name}에서 파문당했다. 문파의 원한이 남았다 (원한 +${res.grudgeGain})`
    : `🏯 ${sect.name}에서 떠났다. 이제 낭인이다. 문파의 원한이 남았다 (원한 +${res.grudgeGain})`,
    5200);
  return true;
}

/**
 * 의뢰 완료 공헌 적용 (quests.js applyReward에서 호출).
 * 반환: 토스트에 붙일 문구 또는 "".
 */
export function contributionForCompletedQuest(def) {
  const sect = currentSect();
  const amount = contributionForQuest(
    { source: def.source, scope: def.scope, originHubId: def.originHubId }, sect);
  if (!amount) return "";
  const res = gainContribution(affiliation(), amount);
  S.affiliation = res.state;
  if (res.rankUp) {
    playSfx("rankUp");
    toast(`🏯 ${sect.name} 지위가 ${rankName(sect.faction, res.state.contribution)}` +
      `(으)로 올랐다! (공헌 ${Math.floor(res.state.contribution)})`, 5200);
  }
  return ` · ${sect.name} 공헌 +${amount}`;
}

/**
 * 문파 메뉴 옵션 (actions.js가 상호작용 메뉴에 붙인다).
 * showMenu는 이탈 확인 서브메뉴용 콜백.
 */
export function sectMenuOptions(npc, showMenu) {
  const sect = sectContactHere(npc);
  if (!sect) return [];
  const aff = affiliation(), p = S.player, opts = [];
  if (aff.sectId === sect.id) {
    const next = contributionToNextRank(aff.contribution);
    const perks = sectPerks(currentRank());
    opts.push({
      label: `🏯 ${sect.name} ${rankName(sect.faction, aff.contribution)} ` +
        `(공헌 ${Math.floor(aff.contribution)}${next === null ? " · 최고 지위" : ` · 다음 지위까지 ${next}`})`,
      fn: () => toast(`${npc.name}: “${rankName(sect.faction, aff.contribution)}` +
        `${currentRank() >= 1 ? "님" : ""}, 문파 의뢰를 맡아 공헌을 쌓으시오. ` +
        `전수 할인 ${Math.round(perks.teachDiscount * 100)}%` +
        `${perks.freeMeal ? " · 사문 식사 무료" : ""}` +
        `${perks.freeTreatment ? " · 치료 무료" : ""}.”`, 5200),
    });
    opts.push({
      label: `🏯 ${sect.name} 떠나기 (이탈 — 원한이 남는다)`,
      fn: () => showMenu(
        `${sect.name}에서 떠나면 낭인이 되고 문파 원한이 남는다. 정말 떠나겠는가?`,
        [{ label: "떠난다", fn: () => leaveCurrentSect(false) }]),
    });
  } else if (!aff.sectId) {
    const elig = joinEligibility(aff, sect, {
      faction: S.faction, standing: p.standing, credit: p.credit,
      sectGrudge: S.sectGrudges[sect.homeHubId] || 0,
    });
    opts.push({
      label: elig.ok
        ? `🏯 ${sect.name}에 입문한다 (${rankName(sect.faction, 0)}부터)`
        : `🏯 ${sect.name} 입문 문의`,
      fn: () => joinSectHere(npc),
    });
  }
  return opts;
}
export { sectDefs, originDefs, sectDefById, originDefById };
