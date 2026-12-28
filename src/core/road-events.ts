// 야외(거점 간) 길 위 사건 코어 로직 (엔진 독립, three/DOM 금지).
//
// 기존 길 위 사건(showTravelEvent)은 메뉴 선택형이라 NPC가 지속 행동하지 않았다.
// 이 모듈은 사건을 "월드 위에 실제로 존재하며 계속 움직이는 무리"로 만든다:
// - 표행/행상인은 출발 거점에서 목적 거점까지 길(직선 구간)을 따라 실제로 이동한다.
// - 녹림은 길목에서 통행료를 요구하고, 거부/전투 시 산채(hideout)로 도망간다.
//   따라가서 산채 도달을 목격하면 산채 위치가 드러난다(revealed).
// - 부상자는 길가에 정지해 있고, 기연(동굴 비급/고수 조우/영약)은 레어하게 나타난다.
//
// 핵심 규칙 (사용자 요구):
// - 시야에 나타난 NPC는 시야에서 사라지지 않는 이상 계속 자기 일을 지속한다.
//   → 플레이어가 시야 반경 안에 있는 사건은 만료로 사라지지 않는다.
// - 시야 밖에서는 추상 진행한다. 단, 속도는 시야 안과 똑같다 — 위치만 계속
//   갱신하므로, 다시 마주치면 그 사이 이동한 만큼 실제로 가 있다.
//   표행은 시야 밖에서도 목적지까지 가서 도착한다(중간에 증발하지 않는다).
//
// 상태는 전부 JSON 직렬화 가능한 값만 담는다 (undefined/Infinity 금지, 없으면 null).
// 좌표는 축약 월드 좌표(m, geography.ts의 worldPosition과 같은 공간)다.
// 게임 연동(스폰 위치 선정, 렌더링, 상호작용 메뉴, 전투)은 게임 레이어가 담당하고,
// 이 모듈은 종류 추첨·상태 생성·시간 전진·상태 전이 판정만 한다.

import type { TravelTerrain } from "./types.ts";

export type RoadEventKind =
  | "caravan"       // 표행: 표국 호위 행렬이 거점→거점 이동
  | "bandit_ambush" // 녹림 습격: 통행료 요구 → 거부/전투 시 산채로 도망
  | "merchant"      // 행상인: 거점→거점 이동
  | "injured"       // 부상자: 길가에 정지
  | "fortune";      // 기연: 레어. 동굴 비급/고수 조우/영약

export const ROAD_EVENT_KINDS: readonly RoadEventKind[] =
  ["caravan", "merchant", "bandit_ambush", "injured", "fortune"];

/** 기연 세부 종류. */
export type FortuneKind = "cave_manual" | "master" | "elixir";
export const FORTUNE_KINDS: readonly FortuneKind[] = ["cave_manual", "master", "elixir"];

export type RoadEventState =
  | "traveling"      // 목적지를 향해 이동 중 (표행/행상인)
  | "demanding_toll" // 길목을 막고 통행료 요구 중 (녹림)
  | "fighting"       // 거부당해 전투 중 (녹림) — 게임 레이어가 전투를 굴린다
  | "fleeing"        // 산채로 도망 중 (녹림)
  | "at_hideout"     // 산채에 도달함. 플레이어가 근접하면 revealed
  | "waiting"        // 정지해 기다림 (부상자/기연)
  | "arrived"        // 목적 거점 도착 (종료)
  | "expired"        // 만료 — 아무도 안 보는 사이 사라짐 (종료)
  | "resolved";      // 상호작용으로 해결됨 (종료)

/** 무리 구성원. 오프셋은 진행 방향 기준 로컬 좌표다 (전방/측면, m). */
export interface RoadEventMember {
  role: string;          // escort_leader/escort/porter/cart/merchant/bandit_leader/bandit/injured/master/cave/herb 등
  offsetForward: number; // 진행 방향 앞(+)/뒤(-)
  offsetSide: number;    // 진행 방향 왼쪽(+)/오른쪽(-) — memberWorldPosition 참고
}

export interface RoadEvent {
  id: string;
  kind: RoadEventKind;
  state: RoadEventState;
  /** 무리 중심의 축약 월드 좌표(m). */
  worldX: number;
  worldZ: number;
  /** 진행 방향 단위벡터. 정지 사건은 마지막 방향(기본 북쪽 -z)을 유지한다. */
  headingX: number;
  headingZ: number;
  originHubId: string | null; // 출발 거점 (표행/행상인)
  destHubId: string | null;   // 목적 거점 (표행/행상인)
  destX: number | null;       // 목적지 월드 좌표. traveling이면 non-null
  destZ: number | null;
  hideoutX: number | null;    // 산채 월드 좌표 (녹림). 생성 시 확정된다
  hideoutZ: number | null;
  /** 이동 속도(m/s). 표행/행상인은 행군 속도, 녹림은 도망 속도, 정지 사건은 0. */
  speed: number;
  members: RoadEventMember[];
  terrain: TravelTerrain;     // 발생 지형 (가중치·연출용)
  fortuneKind: FortuneKind | null; // 기연일 때만 non-null
  tollGold: number;           // 녹림 통행료(냥). 그 외 0
  createdGameMin: number;
  /**
   * 만료 게임 분. 정지 사건(부상자/기연/통행료 요구/미발견 산채)은 이 시각을
   * 지나면 아무도 안 보는 사이 사라진다. 이동 중 사건(표행/행상인/도망 중 녹림)은
   * 도착/산채 도달이 먼저라 advance에서 만료시키지 않으며, 이 값은 게임 레이어가
   * 정리 시점을 판단하는 참고값이다 (isRoadEventExpired).
   */
  expiresGameMin: number;
  /** 산채 위치/기연 장소가 플레이어에게 드러났는가. 한 번 true면 되돌아가지 않는다. */
  revealed: boolean;
  revealedGameMin: number | null;
  /** 상호작용으로 해결됐는가 (통행료 지불/부상자 도움/기연 획득 등). */
  resolved: boolean;
  outcome: string | null;     // 해결 방식 (paid_toll/helped/claimed/ignored 등, 게임 레이어가 정한다)
  elapsedSec: number;         // 생성 후 전진된 실제 시간 누적(초)
}

/** 종류별 기본 이동 속도(m/s). 도보 5.5, 기마 14.3 (geography.ts) 기준. */
export const ROAD_EVENT_SPEED: Record<RoadEventKind, number> = {
  caravan: 3.2,       // 수레 행렬이라 도보보다 느리다 — 따라잡아 동행/호위 가능
  merchant: 4.0,      // 짐 진 행상인. 도보로 따라잡을 수 있다
  bandit_ambush: 6.0, // 도망 속도. 도보(5.5)보다 살짝 빨라 경공/말이 있어야 붙지만,
                      // 산채까지 140~260m라 도보로도 시야 안에 둔 채 쫓아갈 수 있다
  injured: 0,
  fortune: 0,
};

/** 플레이어 시야 반경(m). 이 안에 있는 사건은 만료로 사라지지 않는다. */
export const ROAD_EVENT_SIGHT_RADIUS = 120;
/** 산채 드러남 판정 반경(m). 도망치는 녹림을 쫓아 이 안에 들어오면 산채가 드러난다. */
export const HIDEOUT_REVEAL_RADIUS = 70;
/** 기연 장소 발견 판정 반경(m). */
export const FORTUNE_REVEAL_RADIUS = 45;
/** 녹림 산채가 습격 지점에서 떨어진 거리 범위(m). */
export const HIDEOUT_MIN_DIST = 140;
export const HIDEOUT_MAX_DIST = 260;

const GAME_MIN_PER_DAY = 1440;

// ---------- 종류 추첨 ----------

/**
 * 지형별 사건 종류 가중치. 기연은 어느 지형에서도 레어(전체 5% 미만, 가장 낮음)다.
 * - 산길: 녹림(산채)이 많고 동굴 기연도 조금 는다. 표행은 험해 줄어든다.
 * - 평야/수향: 표행·행상인이 오가는 길이라 그쪽이 많고 녹림은 적다.
 * - 밀림/설원: 부상자와 기연(영약/은거 고수)이 상대적으로 는다.
 * - 사막: 대상 행상인이 많고 기연은 드물다.
 */
export function roadEventWeights(terrain: TravelTerrain): Record<RoadEventKind, number> {
  const base: Record<RoadEventKind, number> = {
    caravan: 30, merchant: 25, bandit_ambush: 25, injured: 15, fortune: 2,
  };
  switch (terrain) {
    case "mountain":
      return { ...base, caravan: 22, merchant: 18, bandit_ambush: 38, injured: 14, fortune: 3.5 };
    case "plain":
      return { ...base, caravan: 36, merchant: 30, bandit_ambush: 16, injured: 13, fortune: 1.5 };
    case "water":
      return { ...base, caravan: 24, merchant: 34, bandit_ambush: 18, injured: 12, fortune: 1.5 };
    case "jungle":
      return { ...base, caravan: 16, merchant: 18, bandit_ambush: 24, injured: 20, fortune: 4 };
    case "snow":
      return { ...base, caravan: 16, merchant: 18, bandit_ambush: 20, injured: 22, fortune: 3.5 };
    case "desert":
      return { ...base, caravan: 26, merchant: 34, bandit_ambush: 20, injured: 18, fortune: 1 };
  }
}

/** 가중치에서 기연이 차지하는 비율(0~1). 레어 여부 확인/튜닝용. */
export function fortuneShare(terrain: TravelTerrain): number {
  const w = roadEventWeights(terrain);
  const total = ROAD_EVENT_KINDS.reduce((s, k) => s + w[k], 0);
  return w.fortune / total;
}

/**
 * 사건 종류 추첨. rand는 [0,1) 난수 함수 (결정적 테스트를 위해 주입받는다).
 * 기연이 마지막 구간이라 rand가 1에 가까울 때만 나온다.
 */
export function rollRoadEventKind(rand: () => number, terrain: TravelTerrain): RoadEventKind {
  const w = roadEventWeights(terrain);
  const total = ROAD_EVENT_KINDS.reduce((s, k) => s + w[k], 0);
  let r = Math.min(Math.max(rand(), 0), 0.999999) * total;
  for (const kind of ROAD_EVENT_KINDS) {
    r -= w[kind];
    if (r < 0) return kind;
  }
  return "fortune";
}

/** 기연 세부 종류 추첨: 동굴 비급이 가장 흔하고 영약이 가장 드물다. */
export function rollFortuneKind(rand: () => number): FortuneKind {
  const r = Math.min(Math.max(rand(), 0), 0.999999);
  if (r < 0.5) return "cave_manual";
  if (r < 0.8) return "master";
  return "elixir";
}

// ---------- 생성 ----------

export interface CreateRoadEventOptions {
  /** 고유 id. 생략하면 종류/시각/좌표로 결정적 id를 만든다 — 동시 다발 스폰 시에는
   *  게임 레이어가 WorldState.nextEventSeq 등으로 고유 id를 넘기는 편이 안전하다. */
  id?: string;
  worldX: number;
  worldZ: number;
  createdGameMin: number;
  terrain?: TravelTerrain;
  originHubId?: string | null;
  destHubId?: string | null;
  destX?: number | null;
  destZ?: number | null;
  /** 산채 좌표. 녹림인데 생략하면 습격 지점에서 140~260m 떨어진 곳에 rand로 정한다. */
  hideoutX?: number | null;
  hideoutZ?: number | null;
  speed?: number;
  members?: RoadEventMember[];
  fortuneKind?: FortuneKind;
  tollGold?: number;
  expiresGameMin?: number;
  /** 산채 위치/기연 종류 등 무작위 결정용. 기본 Math.random. */
  rand?: () => number;
}

function defaultMembers(kind: RoadEventKind, fortuneKind: FortuneKind | null): RoadEventMember[] {
  switch (kind) {
    case "caravan":
      return [
        { role: "cart", offsetForward: 0, offsetSide: 0 },
        { role: "escort_leader", offsetForward: 4.5, offsetSide: 0 },
        { role: "escort", offsetForward: 2, offsetSide: 2.4 },
        { role: "escort", offsetForward: -3, offsetSide: -2.4 },
        { role: "porter", offsetForward: -2, offsetSide: 1.8 },
        { role: "porter", offsetForward: -4.5, offsetSide: -1.8 },
      ];
    case "merchant":
      return [
        { role: "merchant", offsetForward: 0, offsetSide: 0 },
        { role: "porter", offsetForward: -2.8, offsetSide: 1.4 },
      ];
    case "bandit_ambush":
      return [
        { role: "bandit_leader", offsetForward: 0, offsetSide: 0 },
        { role: "bandit", offsetForward: 1.5, offsetSide: 2.8 },
        { role: "bandit", offsetForward: -1, offsetSide: -3 },
      ];
    case "injured":
      return [{ role: "injured", offsetForward: 0, offsetSide: 0 }];
    case "fortune":
      return [{
        role: fortuneKind === "master" ? "master" : fortuneKind === "elixir" ? "herb" : "cave",
        offsetForward: 0, offsetSide: 0,
      }];
  }
}

/**
 * 기본 만료 시각. 야외 이동은 게임 시간이 거리 비례로 빨리 흐르므로(도보 1m=10게임분)
 * 이동 사건은 여정 길이에 비례해 넉넉히 잡는다 — 도착 전에 만료되는 일은 없다.
 */
function defaultExpiresGameMin(
  kind: RoadEventKind, fortuneKind: FortuneKind | null,
  createdGameMin: number, travelDist: number,
): number {
  switch (kind) {
    case "caravan":
    case "merchant":
      return createdGameMin + travelDist * 10 * 1.5 + GAME_MIN_PER_DAY;
    case "bandit_ambush":
      // 통행료를 요구하다가도, 산채에 숨어서도 며칠은 그 자리에 있다.
      // 쫓아가는 동안 게임 시간이 흘러도(200m 추격 ≈ 2000게임분) 만료되지 않게 넉넉히.
      return createdGameMin + 5 * GAME_MIN_PER_DAY;
    case "injured":
      return createdGameMin + 2 * GAME_MIN_PER_DAY; // 그 사이 누군가 돕거나 스스로 떠난다
    case "fortune":
      // 동굴 비급은 오래 남고, 은거 고수는 머무는 기간이 짧다.
      return createdGameMin +
        (fortuneKind === "cave_manual" ? 14 : fortuneKind === "elixir" ? 7 : 2) * GAME_MIN_PER_DAY;
  }
}

/**
 * 사건 생성. 종류별 초기 상태:
 * - caravan/merchant: dest가 있으면 traveling, 없으면 waiting(게임 레이어가 목적지 지정 전).
 * - bandit_ambush: demanding_toll. 산채 좌표는 이때 확정된다(도망칠 곳이 미리 있어야 한다).
 * - injured/fortune: waiting.
 */
export function createRoadEvent(kind: RoadEventKind, opts: CreateRoadEventOptions): RoadEvent {
  const rand = opts.rand ?? Math.random;
  const fortuneKind = kind === "fortune" ? (opts.fortuneKind ?? rollFortuneKind(rand)) : null;
  const destX = opts.destX ?? null;
  const destZ = opts.destZ ?? null;
  const hasDest = destX !== null && destZ !== null;

  let hideoutX = opts.hideoutX ?? null;
  let hideoutZ = opts.hideoutZ ?? null;
  if (kind === "bandit_ambush" && (hideoutX === null || hideoutZ === null)) {
    const ang = rand() * Math.PI * 2;
    const dist = HIDEOUT_MIN_DIST + rand() * (HIDEOUT_MAX_DIST - HIDEOUT_MIN_DIST);
    hideoutX = opts.worldX + Math.sin(ang) * dist;
    hideoutZ = opts.worldZ + Math.cos(ang) * dist;
  }

  const state: RoadEventState =
    kind === "bandit_ambush" ? "demanding_toll"
    : kind === "caravan" || kind === "merchant" ? (hasDest ? "traveling" : "waiting")
    : "waiting";

  // 초기 진행 방향: 목적지(또는 산채) 쪽. 정지 사건은 북쪽(-z).
  const tx = hasDest ? destX : hideoutX;
  const tz = hasDest ? destZ : hideoutZ;
  let headingX = 0, headingZ = -1;
  if (tx !== null && tz !== null) {
    const dx = tx - opts.worldX, dz = tz - opts.worldZ;
    const len = Math.hypot(dx, dz);
    if (len > 1e-9) { headingX = dx / len; headingZ = dz / len; }
  }

  const travelDist = hasDest
    ? Math.hypot(destX - opts.worldX, destZ - opts.worldZ) : 0;

  return {
    id: opts.id ??
      `road-${kind}-${Math.round(opts.createdGameMin)}-${Math.round(opts.worldX)}-${Math.round(opts.worldZ)}`,
    kind,
    state,
    worldX: opts.worldX,
    worldZ: opts.worldZ,
    headingX,
    headingZ,
    originHubId: opts.originHubId ?? null,
    destHubId: opts.destHubId ?? null,
    destX,
    destZ,
    hideoutX: kind === "bandit_ambush" ? hideoutX : null,
    hideoutZ: kind === "bandit_ambush" ? hideoutZ : null,
    speed: opts.speed ?? ROAD_EVENT_SPEED[kind],
    members: opts.members ?? defaultMembers(kind, fortuneKind),
    terrain: opts.terrain ?? "plain",
    fortuneKind,
    tollGold: kind === "bandit_ambush" ? (opts.tollGold ?? 15) : 0,
    createdGameMin: opts.createdGameMin,
    expiresGameMin: opts.expiresGameMin ??
      defaultExpiresGameMin(kind, fortuneKind, opts.createdGameMin, travelDist),
    revealed: false,
    revealedGameMin: null,
    resolved: false,
    outcome: null,
    elapsedSec: 0,
  };
}

// ---------- 상태 전이 (게임 레이어 상호작용) ----------

/** 종료된 사건인가 (도착/만료/해결). 게임 레이어는 이런 사건을 목록에서 치운다. */
export function isRoadEventDone(ev: RoadEvent): boolean {
  return ev.resolved || ev.state === "arrived" || ev.state === "expired" || ev.state === "resolved";
}

/** 만료 시각을 지났는가 (상태와 무관한 단순 판정 — 정리 판단용). */
export function isRoadEventExpired(ev: RoadEvent, gameMin: number): boolean {
  return gameMin >= ev.expiresGameMin;
}

/** 통행료 거부 → 전투 시작. 녹림이 demanding_toll일 때만. */
export function engageBanditAmbush(ev: RoadEvent): boolean {
  if (ev.kind !== "bandit_ambush" || ev.state !== "demanding_toll") return false;
  ev.state = "fighting";
  return true;
}

/**
 * 녹림 도망 시작 (거부 직후든, 전투에서 밀려서든). 이후 advance가 산채까지
 * 실제로 이동시키고, 플레이어가 쫓아와 근접하면 산채가 드러난다.
 */
export function beginBanditFlight(ev: RoadEvent): boolean {
  if (ev.kind !== "bandit_ambush") return false;
  if (ev.state !== "demanding_toll" && ev.state !== "fighting") return false;
  if (ev.hideoutX === null || ev.hideoutZ === null) return false;
  ev.state = "fleeing";
  return true;
}

/** 상호작용 해결 (통행료 지불/부상자 도움·외면/기연 획득/표행 호위 완료 등). */
export function resolveRoadEvent(ev: RoadEvent, outcome: string): boolean {
  if (isRoadEventDone(ev)) return false;
  ev.resolved = true;
  ev.outcome = outcome;
  ev.state = "resolved";
  return true;
}

// ---------- 위치 헬퍼 ----------

export function roadEventDistanceTo(ev: RoadEvent, x: number, z: number): number {
  return Math.hypot(ev.worldX - x, ev.worldZ - z);
}

/** 구성원의 월드 좌표. 로컬 오프셋(전방/측면)을 현재 진행 방향으로 회전시킨다. */
export function memberWorldPosition(
  ev: RoadEvent, member: RoadEventMember,
): { x: number; z: number } {
  // 측면 단위벡터: 진행 방향을 왼쪽으로 90° 회전 (x,z) -> (z,-x) 가 아니라
  // 전방 -z 규약에서 왼쪽은 -x 쪽이다. heading=(0,-1)이면 side=(-1,0).
  const sideX = ev.headingZ, sideZ = -ev.headingX;
  return {
    x: ev.worldX + ev.headingX * member.offsetForward + sideX * member.offsetSide,
    z: ev.worldZ + ev.headingZ * member.offsetForward + sideZ * member.offsetSide,
  };
}

// ---------- 시간 전진 ----------

export interface AdvanceRoadEventOptions {
  /** 현재 게임 분. 주면 만료 판정을 한다. 생략하면 만료 판정 없이 이동만 한다. */
  gameMin?: number;
  /** 산채/기연 드러남 반경 덮어쓰기(m). 기본값은 종류별 상수. */
  revealRadius?: number;
  /** 시야 반경 덮어쓰기(m). 이 안에 플레이어가 있으면 만료되지 않는다. */
  sightRadius?: number;
}

export interface RoadEventAdvance {
  movedMeters: number;    // 이번 전진에서 이동한 거리
  arrived: boolean;       // 이번 전진에서 목적 거점에 도착했는가
  reachedHideout: boolean;// 이번 전진에서 산채에 도달했는가
  revealedNow: boolean;   // 이번 전진에서 산채/기연이 처음 드러났는가
  expired: boolean;       // 이번 전진에서 만료됐는가
  done: boolean;          // 전진 후 종료 상태인가
}

/**
 * 사건을 dtSec(실제 초)만큼 전진시킨다. ev를 직접 수정하고, 이번에 일어난 일을 돌려준다.
 *
 * - traveling: 목적지를 향해 speed로 이동, 닿으면 정확히 스냅하고 arrived.
 *   큰 dt(시야 밖 추상 진행의 따라잡기)도 목적지를 overshoot하지 않는다.
 * - fleeing: 산채를 향해 이동, 닿으면 at_hideout. 플레이어가 산채 반경 안에
 *   있으면(쫓아온 경우) 그 자리에서 revealed.
 * - at_hideout/waiting(기연): 플레이어 근접 시 revealed 판정만 한다.
 * - demanding_toll/fighting/waiting: 이동 없음 (전투·대화는 게임 레이어).
 * - 만료: gameMin이 만료 시각을 지났고, 정지 상태이며, 플레이어가 시야 밖에
 *   있을 때만 expired. 이동 중 사건과 시야 안 사건은 만료로 사라지지 않는다.
 *   드러난 산채/기연(revealed)도 만료되지 않는다 — 아는 장소는 남는다.
 *
 * playerWorld가 null이면 시야 밖 추상 진행이다. 이동 속도는 시야 안과 동일하다.
 */
export function advanceRoadEvent(
  ev: RoadEvent,
  dtSec: number,
  playerWorld: { x: number; z: number } | null = null,
  opts: AdvanceRoadEventOptions = {},
): RoadEventAdvance {
  const result: RoadEventAdvance = {
    movedMeters: 0, arrived: false, reachedHideout: false,
    revealedNow: false, expired: false, done: isRoadEventDone(ev),
  };
  if (result.done) return result;

  const dt = Number.isFinite(dtSec) ? Math.max(0, dtSec) : 0;
  ev.elapsedSec += dt;

  // 이동: traveling은 목적지, fleeing은 산채. 그 외 상태는 제자리.
  const target =
    ev.state === "traveling" && ev.destX !== null && ev.destZ !== null
      ? { x: ev.destX, z: ev.destZ }
    : ev.state === "fleeing" && ev.hideoutX !== null && ev.hideoutZ !== null
      ? { x: ev.hideoutX, z: ev.hideoutZ }
    : null;
  if (target && dt > 0 && ev.speed > 0) {
    const dx = target.x - ev.worldX, dz = target.z - ev.worldZ;
    const dist = Math.hypot(dx, dz);
    const step = ev.speed * dt;
    if (dist <= step) {
      result.movedMeters = dist;
      ev.worldX = target.x;
      ev.worldZ = target.z;
      if (dist > 1e-9) { ev.headingX = dx / dist; ev.headingZ = dz / dist; }
      if (ev.state === "traveling") { ev.state = "arrived"; result.arrived = true; }
      else { ev.state = "at_hideout"; result.reachedHideout = true; }
    } else {
      ev.headingX = dx / dist;
      ev.headingZ = dz / dist;
      ev.worldX += ev.headingX * step;
      ev.worldZ += ev.headingZ * step;
      result.movedMeters = step;
    }
  } else if (target && Math.hypot(target.x - ev.worldX, target.z - ev.worldZ) <= 1e-9) {
    // 이미 목표 지점에 서 있는 경우 (생성 위치 = 목적지/산채)도 도달로 친다.
    if (ev.state === "traveling") { ev.state = "arrived"; result.arrived = true; }
    else { ev.state = "at_hideout"; result.reachedHideout = true; }
  }

  // 드러남 판정: 산채에 도달한 녹림, 또는 기연 장소에 플레이어가 근접했을 때.
  if (!ev.revealed && playerWorld) {
    const revealAt =
      ev.kind === "bandit_ambush" && ev.state === "at_hideout" &&
        ev.hideoutX !== null && ev.hideoutZ !== null
        ? { x: ev.hideoutX, z: ev.hideoutZ, r: opts.revealRadius ?? HIDEOUT_REVEAL_RADIUS }
      : ev.kind === "fortune" && ev.state === "waiting"
        ? { x: ev.worldX, z: ev.worldZ, r: opts.revealRadius ?? FORTUNE_REVEAL_RADIUS }
      : null;
    if (revealAt &&
        Math.hypot(playerWorld.x - revealAt.x, playerWorld.z - revealAt.z) <= revealAt.r) {
      ev.revealed = true;
      ev.revealedGameMin = opts.gameMin ?? null;
      result.revealedNow = true;
    }
  }

  // 만료 판정: 정지 상태 + 시야 밖 + 미발견일 때만. 이동 중/시야 안/드러난 사건은 지속한다.
  const stationary =
    ev.state === "waiting" || ev.state === "demanding_toll" ||
    ev.state === "fighting" || ev.state === "at_hideout";
  if (stationary && !ev.revealed && opts.gameMin !== undefined &&
      isRoadEventExpired(ev, opts.gameMin)) {
    const sight = opts.sightRadius ?? ROAD_EVENT_SIGHT_RADIUS;
    const inSight = playerWorld !== null &&
      roadEventDistanceTo(ev, playerWorld.x, playerWorld.z) <= sight;
    if (!inSight) {
      ev.state = "expired";
      result.expired = true;
    }
  }

  result.done = isRoadEventDone(ev);
  return result;
}

// ---------- 표행 동승·역참 마차 / NPC끼리 사건·세력 동향 ----------
// spec-review 11번(NPC끼리 사건)과 이동 수단 후속(표행 동승·역참 마차).
// 플레이어가 없어도 표행과 녹림은 길에서 맞붙고, 결과는 소식이 돼
// 거점까지 거리만큼 늦게 닿는다. 세력 동향은 그 누적이다.

export type RideKind = "caravan" | "carriage";
export const RIDE_SPEED: Record<RideKind, number> = {
  caravan: 8,    // 승객이 타면 표행이 속보로 간다 (도보보다 빠름)
  carriage: 16,  // 역참 마차: 기마급, 대신 운임과 길 위 사건 위험
};
/** 운임: 거리 비례 + 기본료. 표행은 호위 중이면 무료, 마차는 정파 동향이 좋으면 할인. */
export function rideFare(kind: RideKind, distanceMeters: number,
    opts: { escorting?: boolean; jeongpaTrend?: number; credit?: number } = {}): number {
  if (kind === "caravan" && opts.escorting) return 0;
  const d = Math.max(0, distanceMeters);
  const base = kind === "carriage" ? 18 + d * (0.055 / 2.8) : 8 + d * (0.03 / 2.8); // 1008m/도 환산
  const trendDiscount = kind === "carriage"
    ? Math.max(0, Math.min(0.25, (opts.jeongpaTrend || 0) / 200)) : 0;
  const creditDiscount = Math.max(0, Math.min(0.2, ((opts.credit || 0) - 30) / 350));
  return Math.max(5, Math.round(base * (1 - trendDiscount - creditDiscount)));
}
export function rideGameMinutes(kind: RideKind, distanceMeters: number): number {
  // 여정 게임 시간은 거리·수단 속도 비례 (걷기 2.5/2.8분/m 기준 환산)
  return Math.round(Math.max(0, distanceMeters) * (kind === "carriage" ? 0.55 / 2.8 : 1.1 / 2.8));
}

export type NpcClashOutcome = "caravan_repels" | "bandits_loot" | "standoff";
export interface NpcClashInput {
  escortPower: number; banditPower: number;
  playerHelpPower?: number; // 곁에서 돕는 플레이어 전력 (없으면 0)
  rand?: () => number;
}
export interface NpcClashResult {
  outcome: NpcClashOutcome;
  escortDown: number; banditDown: number; lootGold: number;
  trendDelta: Record<string, number>;
  headline: string;
}
/** 표행/마차와 녹림의 NPC끼리 대결 판정. 전력비와 운으로 갈리고 양쪽에 피해가 남는다. */
export function resolveNpcClash(input: NpcClashInput): NpcClashResult {
  const rand = input.rand ?? Math.random;
  const escort = Math.max(1, input.escortPower + (input.playerHelpPower || 0));
  const bandit = Math.max(1, input.banditPower);
  const ratio = escort / bandit;
  const roll = rand();
  if (ratio >= 1.25 || (ratio >= 0.9 && roll < 0.45)) {
    return { outcome: "caravan_repels",
      escortDown: roll < 0.3 ? 1 : 0, banditDown: 1 + (roll < 0.5 ? 1 : 0),
      lootGold: 0, trendDelta: { jeongpa: 4, sapa: -3 },
      headline: "표사들이 녹림을 물리치고 길을 열었다" };
  }
  if (ratio <= 0.72 || (ratio < 0.95 && roll > 0.72)) {
    return { outcome: "bandits_loot",
      escortDown: 1 + (roll > 0.85 ? 1 : 0), banditDown: roll < 0.25 ? 1 : 0,
      lootGold: 60 + Math.round(rand() * 70),
      trendDelta: { jeongpa: -3, sapa: 5 },
      headline: "녹림이 표행을 털어 산채로 달아났다" };
  }
  return { outcome: "standoff", escortDown: 0, banditDown: 0, lootGold: 0,
    trendDelta: { jeongpa: 1, sapa: 1 },
    headline: "표행과 녹림이 길목에서 대치하다 물러났다" };
}

export interface WorldNews {
  id: string; text: string; severity: number;
  createdGameMin: number; arriveGameMin: number;
  hubId: string | null; read: boolean;
}
/** 소식이 거점까지 닿는 시간: 개방/하오문 망을 타도 거리만큼 늦는다. */
export function newsArrivalGameMin(createdGameMin: number,
    distanceMeters: number, severity = 1): number {
  const speed = severity >= 3 ? 14 : severity === 2 ? 10 : 7; // m/게임분
  return Math.round(createdGameMin + Math.max(20, distanceMeters / speed));
}
export function createWorldNews(id: string, text: string, createdGameMin: number,
    distanceMeters: number, hubId: string | null, severity = 1): WorldNews {
  return { id, text, severity: Math.max(1, Math.min(3, Math.round(severity))),
    createdGameMin, arriveGameMin: newsArrivalGameMin(createdGameMin, distanceMeters, severity),
    hubId, read: false };
}
export function sanitizeWorldNews(raw: unknown, gameMin = 0): WorldNews[] {
  if (!Array.isArray(raw)) return [];
  const out: WorldNews[] = [];
  for (const n of raw) {
    if (!n || typeof n !== "object") continue;
    const o = n as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.text !== "string") continue;
    const created = typeof o.createdGameMin === "number" ? o.createdGameMin : gameMin;
    const arrive = typeof o.arriveGameMin === "number" ? o.arriveGameMin : created;
    if (gameMin - arrive > 7 * GAME_MIN_PER_DAY) continue; // 일주일 지난 소식은 버린다
    out.push({ id: o.id, text: o.text.slice(0, 160),
      severity: Math.max(1, Math.min(3, Math.round(
        typeof o.severity === "number" ? o.severity : 1))),
      createdGameMin: created, arriveGameMin: arrive,
      hubId: typeof o.hubId === "string" ? o.hubId : null,
      read: o.read === true });
  }
  return out.slice(-24);
}
export interface FactionTrends { jeongpa: number; sapa: number; magyo: number }
export const emptyFactionTrends = (): FactionTrends =>
  ({ jeongpa: 0, sapa: 0, magyo: 0 });
export function applyTrendDelta(trends: FactionTrends,
    delta: Record<string, number>): FactionTrends {
  const out = { ...trends };
  for (const k of ["jeongpa", "sapa", "magyo"] as const)
    if (typeof delta[k] === "number")
      out[k] = Math.max(-100, Math.min(100, Math.round((out[k] + delta[k]) * 10) / 10));
  return out;
}
/** 동향은 하루에 조금씩 0으로 식는다 (세계는 한 사건으로 영원히 기울지 않는다). */
export function decayFactionTrends(trends: FactionTrends, days: number): FactionTrends {
  const f = Math.pow(0.92, Math.max(0, days));
  return { jeongpa: Math.round(trends.jeongpa * f * 10) / 10,
    sapa: Math.round(trends.sapa * f * 10) / 10,
    magyo: Math.round(trends.magyo * f * 10) / 10 };
}
export function sanitizeFactionTrends(raw: unknown): FactionTrends {
  const out = emptyFactionTrends();
  if (!raw || typeof raw !== "object") return out;
  const o = raw as Record<string, unknown>;
  for (const k of ["jeongpa", "sapa", "magyo"] as const)
    if (typeof o[k] === "number" && Number.isFinite(o[k]))
      out[k] = Math.max(-100, Math.min(100, o[k]));
  return out;
}
export function factionTrendLine(trends: FactionTrends): string {
  const label = (v: number) => v >= 25 ? "세짐" : v >= 8 ? "조금 세짐"
    : v <= -25 ? "약해짐" : v <= -8 ? "조금 약해짐" : "보통";
  return `세력 동향 — 정파 ${label(trends.jeongpa)} · 사파 ${label(trends.sapa)} · 마교 ${label(trends.magyo)}`;
}
