// 게임 시간 변환을 한 곳에서 관리한다 (docs/game-time.md).
// 기본 6배속: 실제 1분 = 게임 6분, 하루(게임 24시간) = 실제 4시간.
// 배수는 설정값(WorldState.timeScale)으로 분리 — 멀티에서는 서버 시간 기준으로 동기화 가능.

export const TIME_SCALE_DEFAULT = 6;
/** 프로토타입 검증용 배속 선택지. 기본값은 6. */
export const TIME_SCALES = [1, 6, 60, 600] as const;
export const GAME_MIN_PER_DAY = 1440;
export const GAME_MIN_PER_HOUR = 60;
/** 게임 시작 시각: 1일차 오전 9시. */
export const START_GAME_MINUTES = 9 * GAME_MIN_PER_HOUR;

/** 실제 초 → 게임 분. 배속 6이면 실제 60초 = 게임 6분. */
export function gameMinutesForRealSeconds(realSeconds: number, timeScale: number): number {
  return (realSeconds * timeScale) / 60;
}
/** 고정 틱 1개가 전진시키는 게임 분. */
export function gameMinutesPerTick(dtRealSeconds: number, timeScale: number): number {
  return gameMinutesForRealSeconds(dtRealSeconds, timeScale);
}
export const daysToGameMinutes = (days: number) => days * GAME_MIN_PER_DAY;
export const hoursToGameMinutes = (hours: number) => hours * GAME_MIN_PER_HOUR;

export interface GameClock {
  day: number;    // 1일차부터
  hour: number;   // 0~23
  minute: number; // 0~59
  phase: "새벽" | "아침" | "낮" | "황혼" | "밤";
  isNight: boolean;
}

/** 누적 게임 분 → 날짜·시각·낮밤. HUD 표시와 조명 계산의 단일 기준. */
export function clockOf(gameMinutes: number): GameClock {
  const total = Math.max(0, Math.floor(gameMinutes));
  const day = Math.floor(total / GAME_MIN_PER_DAY) + 1;
  const inDay = total % GAME_MIN_PER_DAY;
  const hour = Math.floor(inDay / GAME_MIN_PER_HOUR);
  const minute = inDay % GAME_MIN_PER_HOUR;
  const phase: GameClock["phase"] =
    hour >= 5 && hour < 7 ? "새벽" :
    hour >= 7 && hour < 11 ? "아침" :
    hour >= 11 && hour < 17 ? "낮" :
    hour >= 17 && hour < 19 ? "황혼" : "밤";
  return { day, hour, minute, phase, isNight: phase === "밤" };
}

export function formatClock(gameMinutes: number): string {
  const c = clockOf(gameMinutes);
  const hh = String(c.hour).padStart(2, "0");
  const mm = String(c.minute).padStart(2, "0");
  return `${c.day}일차 ${hh}:${mm} ${c.phase}`;
}
