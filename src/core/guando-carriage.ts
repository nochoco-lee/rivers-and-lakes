// 관도 마차 코어 로직 (엔진 독립, three/DOM 금지).
// 게임 미러: src/game/guando-carriage.js — 두 파일의 상수·판정은 같아야 한다.
//
// 설계 (2027-01-01 사용자 지시):
// - 거점에서 거점으로 주기적으로 마차가 관도를 다닌다. 역참에서 부르는
//   일회성 마차(stationCarriageOptions)와 달리, 플레이어와 무관하게
//   세계 배경 교통으로 상한 안에서 유지되고 도착하면 반대 방향으로 돌아간다.
// - 플레이어가 관도 위에 서서 길을 막으면 마차가 서서 비켜 달라고 하고,
//   경고를 거듭해도 계속 안 비키면 마부·호위가 공격한다.
// - 중간에서 상호작용으로 돈 내고 탈 수 있다. 요금은 남은 거리 비례,
//   목적지는 마차 진행 방향의 다음 거점이다.

/** 동시에 다니는 관도 마차 상한 (성능 보호 — 메시도 시야 안에서만 세운다). */
export const GUANDO_CARRIAGE_MAX = 3;
/** 마차가 줄었을 때 새 마차를 다시 채우는 최소 간격 (게임 분). */
export const GUANDO_CARRIAGE_SPAWN_INTERVAL_GAME_MIN = 240;
/** 빈 마차의 관도 주행 속도(m/s). 도보 5.5보다 빠르되 따라잡아 말을 걸 수 있다.
 *  승객이 타면 역참 마차와 같은 기마급 속도(RIDE_SPEED.carriage)로 달린다. */
export const GUANDO_CARRIAGE_SPEED = 7;
/** 길막힘 판정 회랑 반폭(m). 관도 폭 3.7~7.4m의 중심부에 서 있을 때만 막은 것으로 본다. */
export const BLOCK_CORRIDOR_HALF_WIDTH = 2.3;
/** 이 거리 앞부터 길막힘을 감지해 속도를 줄인다(m). */
export const BLOCK_DETECT_AHEAD = 16;
/** 마차가 멈춰 서는 최소 간격(m). 플레이어를 치지 않는다. */
export const BLOCK_STOP_AHEAD = 6.5;
/** 1차 경고 뒤 2차 경고까지의 여유(초). */
export const BLOCK_WARN2_AFTER_SEC = 5;
/** 1차 경고 뒤 공격까지의 여유(초). 경고 두 번을 듣고 비킬 시간이 있다. */
export const BLOCK_ATTACK_AFTER_SEC = 11;
/** 공격 단계에서 이만큼 물러나면 마부가 노여움을 풀고 다시 출발한다(m). */
export const BLOCK_DEESCALATE_DIST = 28;

export interface BlockGeometry {
  /** 마차 진행 방향 기준 플레이어의 전방 거리(m). 음수면 마차 뒤/옆. */
  ahead: number;
  /** 진행 방향 기준 측면 거리(m). 부호는 좌우, 절대값이 회랑 판정에 쓰인다. */
  lateral: number;
  /** 마차 앞 회랑 안에 서 있어 길을 막고 있는가. */
  blocking: boolean;
}

/**
 * 마차(heading: atan2(dx, dz) 규약, 전방=(sin, cos)) 기준 플레이어 위치 판정.
 * 옆을 스쳐 지나가는 경우(lateral 큼)와 뒤에 있는 경우(ahead 음수)는 막은 게 아니다.
 */
export function carriageBlockGeometry(input: {
  carriageX: number; carriageZ: number; heading: number;
  playerX: number; playerZ: number;
}): BlockGeometry {
  const dx = input.playerX - input.carriageX;
  const dz = input.playerZ - input.carriageZ;
  const sin = Math.sin(input.heading), cos = Math.cos(input.heading);
  const ahead = dx * sin + dz * cos;
  const lateral = dx * cos - dz * sin;
  const blocking = ahead >= -1 && ahead <= BLOCK_DETECT_AHEAD &&
    Math.abs(lateral) <= BLOCK_CORRIDOR_HALF_WIDTH;
  return { ahead, lateral, blocking };
}

export type BlockStage = 0 | 1 | 2 | 3; // 0 평온, 1 1차 경고, 2 2차 경고, 3 공격
export type BlockAction =
  | "none" | "warn1" | "warn2" | "attack" | "resume" | "hold";

export interface BlockState { stage: BlockStage; blockedSec: number }

/**
 * 길막힘 경고 단계 전이. 순수 함수 — 게임 레이어가 토스트·적대 전환을 맡는다.
 *
 * - 막기 시작하면 즉시 1차 경고(warn1). 계속 서 있으면 5초에 2차(warn2),
 *   11초에 공격(attack). standing=false(길 위를 걸어 이동 중)면 타이머가
 *   오르지 않는다 — 길을 따라 걷는 사람을 공격하지 않는다.
 * - 경고 단계에서 비키면 즉시 풀리고(resume) 마차가 다시 출발한다.
 * - 공격 단계에서는 회랑을 벗어나는 것만으로 풀리지 않는다. 멀리 물러나거나
 *   (deescalateDist 밖) 쓰러지면 풀린다. 그 전까지 마차는 서서 버틴다(hold).
 */
export function nextBlockState(
  prev: BlockState,
  input: {
    blocking: boolean;
    standing: boolean;
    dtSec: number;
    distToPlayer: number;
    playerDowned: boolean;
  },
): { state: BlockState; action: BlockAction } {
  const dt = Number.isFinite(input.dtSec) ? Math.max(0, input.dtSec) : 0;
  if (prev.stage === 3) {
    if (input.playerDowned || input.distToPlayer > BLOCK_DEESCALATE_DIST)
      return { state: { stage: 0, blockedSec: 0 }, action: "resume" };
    return { state: prev, action: "hold" };
  }
  if (!input.blocking) {
    if (prev.stage > 0)
      return { state: { stage: 0, blockedSec: 0 }, action: "resume" };
    return { state: { stage: 0, blockedSec: 0 }, action: "none" };
  }
  if (!input.standing) {
    // 길 위를 걷는 중 — 마차는 속도를 줄여 따라가되 경고는 올리지 않는다.
    return { state: prev, action: "none" };
  }
  const blockedSec = prev.blockedSec + dt;
  if (blockedSec >= BLOCK_ATTACK_AFTER_SEC)
    return { state: { stage: 3, blockedSec }, action: "attack" };
  if (blockedSec >= BLOCK_WARN2_AFTER_SEC) {
    return {
      state: { stage: 2, blockedSec },
      action: prev.stage < 2 ? "warn2" : "none",
    };
  }
  return {
    state: { stage: 1, blockedSec },
    action: prev.stage < 1 ? "warn1" : "none",
  };
}

/** 감속: 막힌 앞 간격에 따라 속도를 줄이고 stopAhead 앞에서는 완전히 선다. */
export function blockedCarriageSpeed(desiredSpeed: number, ahead: number): number {
  if (ahead <= BLOCK_STOP_AHEAD) return 0;
  if (ahead >= BLOCK_DETECT_AHEAD) return desiredSpeed;
  return Math.min(desiredSpeed, (ahead - BLOCK_STOP_AHEAD) * 1.2);
}

/** 새 관도 마차를 채울 수 있는가 (상한·주기). 처음 세계가 열릴 때는 간격 없이 채운다. */
export function guandoSpawnAllowed(input: {
  activeGuando: number;
  lastSpawnGameMin: number | null;
  nowGameMin: number;
}): boolean {
  if (input.activeGuando >= GUANDO_CARRIAGE_MAX) return false;
  if (input.lastSpawnGameMin === null) return true;
  return input.nowGameMin - input.lastSpawnGameMin >=
    GUANDO_CARRIAGE_SPAWN_INTERVAL_GAME_MIN;
}

/**
 * 중간 탑승 요금: 남은 거리 비례 + 기본료. 역참 마차 운임(rideFare carriage)과
 * 같은 식이라, 중간에서 타면 그만큼 싸진다. 정파 동향·신용 할인도 같다.
 */
export function guandoFare(
  remainingMeters: number,
  opts: { jeongpaTrend?: number; credit?: number } = {},
): number {
  const d = Math.max(0, remainingMeters);
  const base = 18 + d * (0.055 / 2.8); // 1008m/도 환산 (rideFare 미러)
  const trendDiscount =
    Math.max(0, Math.min(0.25, (opts.jeongpaTrend || 0) / 200));
  const creditDiscount =
    Math.max(0, Math.min(0.2, ((opts.credit || 0) - 30) / 350));
  return Math.max(5, Math.round(base * (1 - trendDiscount - creditDiscount)));
}

export type BoardingRefusal =
  | "insufficient_gold" | "in_combat" | "already_riding"
  | "carriage_hostile" | "driver_down" | "occupied";

/** 중간 탑승 가능 판정. 돈 부족·전투 중·적대 중인 마차 등은 태우지 않는다. */
export function boardingCheck(input: {
  gold: number;
  fare: number;
  inCombat: boolean;
  alreadyRiding: boolean;
  carriageHostile: boolean;
  driverDown: boolean;
  occupied: boolean;
}): { ok: boolean; reason: BoardingRefusal | null } {
  if (input.driverDown) return { ok: false, reason: "driver_down" };
  if (input.carriageHostile) return { ok: false, reason: "carriage_hostile" };
  if (input.alreadyRiding) return { ok: false, reason: "already_riding" };
  if (input.occupied) return { ok: false, reason: "occupied" };
  if (input.inCombat) return { ok: false, reason: "in_combat" };
  if (input.gold < input.fare) return { ok: false, reason: "insufficient_gold" };
  return { ok: true, reason: null };
}
