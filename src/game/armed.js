// armed.js — 무장/비무장 상태와 구역별 단속 (2026-12-27 사용자 지시)
// 규칙은 코어 src/core/armed.ts 미러다. 비무장이면 공격할 수 없고,
// 거점 안(특히 정파 구역)에서는 무장하면 사람들이 경계하고 치안 담당이
// 무장해제를 경고하다가, 유예가 지나면 공격한다. 야외·사파 영역
// (홍등가·뒷골목)·사파/마교 거점에서는 단속이 없거나 약하다.
// 자기 문파 본거지 소속원·높은 지위·높은 평판은 허용 범위가 넓다.
import { S } from "./state.js?v=202612302380";
import { WORLD_LOCATIONS, sectDefs } from "./data.js?v=202612302380";
import { isVillain, zoneKindAt } from "./rules.js?v=202612302380";
import { toast, updateHud } from "./ui.js?v=202612302380";
import { playSfx } from "./audio.js?v=202612302380";
import { recoverGraceActive } from "./down-recovery.js?v=202612302380";

// ---------- 코어 미러 ----------
export function armedAllowance(ctx) {
  if (!ctx.armed) return { level: "free", graceSec: Infinity, reason: "비무장" };
  if (ctx.inSelfDefense) // 살수·도적이 먼저 덤빈 정당방위 전투 중
    return { level: "free", graceSec: Infinity, reason: "정당방위 전투 중 무장" };
  if (!ctx.inHub)
    return { level: "free", graceSec: Infinity, reason: "야외에서는 무장이 자연스럽다" };
  const zone = ctx.zoneKind ?? null;
  if (zone === "alley")
    return { level: "free", graceSec: Infinity,
      reason: "사파 영역이라 무장 단속이 없다" };
  if (ctx.hubFaction === "sapa" || ctx.hubFaction === "magyo")
    return { level: "tolerated", graceSec: Infinity,
      reason: "이곳은 무장한 자가 드물지 않다" };
  if (ctx.isSectHomeMember && (ctx.sectRank ?? 0) >= 1)
    return { level: "free", graceSec: Infinity,
      reason: "내 문파 본거지에서는 무장이 허용된다" };
  if (ctx.isSectHomeMember)
    return { level: "tolerated", graceSec: Infinity,
      reason: "외문제자라도 본거지에서는 봐준다" };
  const standing = ctx.standing ?? 0;
  if (standing >= 45)
    return { level: "tolerated", graceSec: Infinity,
      reason: "협객의 명성이 있어 무장을 눈감아 준다" };
  let grace = zone === "orthodox" ? 6
    : zone === "gate" ? 7
    : zone === "residential" ? 10
    : zone === "market" ? 12
    : zone === "border" ? 14
    : 10;
  if (standing <= -30) grace = Math.max(3, grace - 4);
  else if (standing >= 25) grace += 6;
  if ((ctx.sectRank ?? 0) >= 3) grace += 6;
  return {
    level: standing <= -30 ? "strict" : "warn",
    graceSec: grace,
    reason: zone === "orthodox"
      ? "정파 구역에서는 무장해제가 예의다"
      : "거점 안에서는 무장을 거두는 것이 예의다",
  };
}
export function isGuardNpc(npc, sectHome) {
  if (npc.job === "patrol" || npc.job === "officer" || npc.job === "guard")
    return true;
  if (npc.role === "hero") return true;
  return sectHome && npc.role === "martial";
}
export function guardDensity(zoneKind, hubFaction) {
  if (hubFaction === "sapa" || hubFaction === "magyo") return 0.1;
  switch (zoneKind) {
    case "alley": return 0;
    case "orthodox": return 1;
    case "gate": return 0.8;
    case "border": return 0.6;
    case "market": return 0.5;
    case "residential": return 0.4;
    case "seoe": return 0.2;
    default: return 0.3;
  }
}
export const emptyArmedWarn = () => ({ warned: false, warnT: 0, hostile: false });
export function armedWarnStep(state, ctx, guardNear, dt) {
  const allow = armedAllowance(ctx);
  if (!ctx.armed || allow.level === "free" || allow.level === "tolerated") {
    if (state.warned || state.hostile) {
      state.warned = false; state.warnT = 0; state.hostile = false;
      return "cleared";
    }
    return null;
  }
  if (!guardNear) return null;
  if (!state.warned) {
    state.warned = true; state.warnT = 0;
    return "warn";
  }
  state.warnT += dt;
  if (!state.hostile && state.warnT >= allow.graceSec) {
    state.hostile = true;
    return "hostile";
  }
  return null;
}

// ---------- 런타임 ----------
export const isArmed = () => S.player.armed === true;
export function setArmed(on, silent = false) {
  S.player.armed = !!on;
  if (!silent) {
    playSfx(on ? "draw" : "click");
    toast(on ? "⚔ 무장했다. 거점 안에서는 경계를 살 수 있다 (무장 버튼/T로 해제)"
      : "🕊 무장을 거뒀다.", 2600);
  }
  updateHud();
}
export function toggleArmed() { setArmed(!isArmed()); }

export function armedContext() {
  const p = S.player;
  const aff = S.affiliation || {};
  const homeSect = !S.wilderness && aff.sectId
    ? sectDefs().find((x) => x.id === aff.sectId &&
        (x.homeHubId === S.locationId || (x.branchHubIds || []).includes(S.locationId))) : null;
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  const contribution = aff.contribution || 0;
  return {
    armed: isArmed(),
    inHub: !S.wilderness,
    hubFaction: loc ? loc.faction : null,
    zoneKind: S.wilderness ? null : zoneKindAt(p.pos.x, p.pos.z),
    isSectHomeMember: !!homeSect,
    sectRank: contribution >= 200 ? 3 : contribution >= 90 ? 2
      : contribution >= 30 ? 1 : 0,
    standing: p.standing,
    faction: S.faction,
    // 악당(주이야기 살수 등)이 적대 중인 동안은 무장 단속을 멈춘다.
    // 전리품을 줍는 사이 치안 담당이 공격해 오는 사고 방지.
    inSelfDefense: S.npcs.some((n) => n.active && !n.dead && !n.downed &&
      (n.hostileT || 0) > 0 && isVillain(n)),
  };
}

const warnState = emptyArmedWarn();
let warnedGuardIds = new Set();
export const armedWarnState = () => warnState;

/** 매 틱 무장 단속 (sim.step). 경고 → 유예 → 치안 담당 공격. */
export function updateArmed(dt) {
  const p = S.player;
  if (recoverGraceActive(p)) return; // 쓰러짐·회복 유예 중 무장 단속 없음
  if (S.duel) { // 공식 대결(비무·서열전) 중 무장은 단속 대상이 아니다
    if (warnState.warned || warnState.hostile) {
      warnState.warned = false; warnState.warnT = 0; warnState.hostile = false;
      for (const n of S.npcs)
        if (warnedGuardIds.has(n.id) && (n.hostileT || 0) > 0) n.hostileT = 0;
      warnedGuardIds = new Set();
    }
    return;
  }
  const ctx = armedContext();
  const allow = armedAllowance(ctx);
  const sectHome = ctx.isSectHomeMember;
  const guards = (allow.level === "warn" || allow.level === "strict")
    ? S.npcs.filter((n) => !n.dead && !n.downed && isGuardNpc(n, sectHome) &&
        Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) < 16)
    : [];
  const event = armedWarnStep(warnState, ctx, guards.length > 0, dt);
  if (event === "warn") {
    warnedGuardIds = new Set(guards.map((g) => g.id));
    const g = guards[0];
    toast(`⚠ ${g ? g.name : "치안 담당"}: “거점 안에서 무장을 거두시오! ` +
      `${Math.round(allow.graceSec)}초 안에 오른쪽 무장 버튼을 눌러 해제하시오.”`, 4200);
    // 주변 사람들이 경계한다
    for (const n of S.npcs) {
      if (n.dead || n.downed || n.role !== "commoner") continue;
      if (Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) < 9)
        n.disposition = Math.max(-100, (n.disposition || 0) - 2);
    }
  } else if (event === "hostile") {
    for (const g of guards) { g.hostileT = Math.max(g.hostileT || 0, 14); }
    warnedGuardIds = new Set(guards.map((g) => g.id));
    toast("⚔ 무장해제 경고를 무시했다! 치안 담당이 제압에 나선다. " +
      "무장 버튼을 눌러 거두면 멈춘다.", 4200);
  } else if (event === "cleared") {
    for (const n of S.npcs)
      if (warnedGuardIds.has(n.id) && (n.hostileT || 0) > 0) n.hostileT = 0;
    warnedGuardIds = new Set();
    if (isArmed() === false) toast("🕊 무장을 거두자 경계가 풀렸다.", 2600);
  }
  // 적대 중에는 치안 담당이 계속 붙는다
  if (warnState.hostile)
    for (const g of guards) g.hostileT = Math.max(g.hostileT || 0, 3);
}
