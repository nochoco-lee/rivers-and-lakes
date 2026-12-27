// armed.ts — 무장/비무장 상태와 구역별 단속 (2026-12-27 사용자 지시)
//
// 규칙:
// - 비무장이면 공격(근접·암기 투척)할 수 없다. 무장 토글로 뽑는다.
// - 거점 안, 특히 정파 구역·관문·시장·민가에서는 무장하면 사람들이
//   경계하고 치안 담당(순찰·관졸·협객·문파 무인)이 무장해제를 경고한다.
//   유예 시간이 지나도 해제하지 않으면 치안 담당이 공격한다.
// - 야외/위험 지역에서는 무장해도 경계가 없다.
// - 사파 영역(홍등가·뒷골목 alley)과 사파·마교 거점에서는 치안 담당이
//   거의 없고 무장 경고도 약하거나 없다 (구역 성격 차등).
//   도시 레이아웃도 순찰·협객을 alley에 배치하지 않는다.
// - 자기 문파 본거지의 소속원, 높은 지위, 높은 평판(협객 이상)은
//   허용 범위가 넓다. 악명이 높으면(마두) 유예가 짧다.

export type ArmedLevel = "free" | "tolerated" | "warn" | "strict";

export interface ArmedContext {
  armed: boolean;
  inHub: boolean;
  hubFaction?: string | null; // jeongpa | sapa | magyo | neutral | sect...
  zoneKind?: string | null; // orthodox | alley | market | gate | border | residential | seoe...
  isSectHomeMember?: boolean; // 이 거점이 내 문파 본거지이고 소속원
  sectRank?: number; // 0 외문제자 ~ 5 문주
  standing?: number; // 평판
  faction?: string | null; // 플레이어 진영
  inSelfDefense?: boolean; // 악당·살수가 먼저 덤벼 싸우는 중 (정당방위 무장)
}

export interface ArmedAllowance {
  level: ArmedLevel;
  /** 경고 후 공격까지 유예(초). free/tolerated는 Infinity. */
  graceSec: number;
  reason: string;
}

export function armedAllowance(ctx: ArmedContext): ArmedAllowance {
  if (!ctx.armed) return { level: "free", graceSec: Infinity, reason: "비무장" };
  // 살수·도적이 먼저 덤빈 정당방위 전투 중 무장은 단속하지 않는다.
  // 전투가 끝나면 경고 타이머가 처음부터 다시 시작돼 해제할 유예가 생긴다.
  if (ctx.inSelfDefense)
    return { level: "free", graceSec: Infinity,
      reason: "정당방위 전투 중 무장" };
  if (!ctx.inHub)
    return { level: "free", graceSec: Infinity, reason: "야외에서는 무장이 자연스럽다" };
  const zone = ctx.zoneKind ?? null;
  // 사파 영역: 치안 담당이 거의 없고 단속도 없다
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
  // 여기서부터 단속 구역
  let grace = zone === "orthodox" ? 6
    : zone === "gate" ? 7
    : zone === "residential" ? 10
    : zone === "market" ? 12
    : zone === "border" ? 14
    : 10;
  if (standing <= -30) grace = Math.max(3, grace - 4); // 마두는 얼굴이 알려졌다
  else if (standing >= 25) grace += 6; // 호협은 조금 더 봐준다
  if ((ctx.sectRank ?? 0) >= 3) grace += 6; // 문파 지위가 있으면 예우
  return {
    level: standing <= -30 ? "strict" : "warn",
    graceSec: grace,
    reason: zone === "orthodox"
      ? "정파 구역에서는 무장해제가 예의다"
      : "거점 안에서는 무장을 거두는 것이 예의다",
  };
}

/** 치안 담당인가: 순찰·관졸·협객·(문파 본거지의) 무인. */
export function isGuardNpc(npc: {
  job?: string | null; role?: string | null;
}, sectHome: boolean): boolean {
  if (npc.job === "patrol" || npc.job === "officer" || npc.job === "guard")
    return true;
  if (npc.role === "hero") return true;
  return sectHome && npc.role === "martial";
}

/**
 * 구역별 치안 담당 밀도(설계 수치): 사파 영역은 0, 정파 구역이 가장 높다.
 * 레이아웃 생성·검증과 단속 강도의 기준이다.
 */
export function guardDensity(zoneKind: string | null | undefined,
  hubFaction?: string | null): number {
  if (hubFaction === "sapa" || hubFaction === "magyo") return 0.1;
  switch (zoneKind) {
    case "alley": return 0; // 사파 영역: 포졸·정파 무인이 잘 없다
    case "orthodox": return 1;
    case "gate": return 0.8;
    case "border": return 0.6;
    case "market": return 0.5;
    case "residential": return 0.4;
    case "seoe": return 0.2;
    default: return 0.3;
  }
}

export interface ArmedWarnState {
  warned: boolean;
  warnT: number; // 경고 후 경과(초)
  hostile: boolean; // 치안 담당이 공격 중
}
export const emptyArmedWarn = (): ArmedWarnState =>
  ({ warned: false, warnT: 0, hostile: false });

/**
 * 무장 단속 한 틱. 반환 이벤트: warn(경고 시작) | hostile(공격 시작) |
 * cleared(해제/이탈로 종료) | null.
 * 치안 담당이 시야(guardNear)에 없으면 경고 타이머가 진행되지 않는다.
 */
export function armedWarnStep(state: ArmedWarnState, ctx: ArmedContext,
  guardNear: boolean, dt: number): string | null {
  const allow = armedAllowance(ctx);
  if (!ctx.armed || allow.level === "free" || allow.level === "tolerated") {
    if (state.warned || state.hostile) {
      state.warned = false; state.warnT = 0; state.hostile = false;
      return "cleared";
    }
    return null;
  }
  if (!guardNear) return null; // 보는 치안 담당이 없으면 경고도 없다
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
