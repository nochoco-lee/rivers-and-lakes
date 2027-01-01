// down-recovery.ts — 행동불능 뒤 적대 해제·회복 유예·반복 쓰러짐 안전 이동 규칙
// 게임 src/game/down-recovery.js 미러. 설계: docs/death-and-revenge.md

/** 반복 쓰러짐 판정 창 (게임 분). 기본 6배속에서 실제 5분에 해당한다. */
export const DOWN_WINDOW_GAME_MIN = 30;
/** 창 안에서 이 횟수째 쓰러지면 안전 거점으로 옮겨져 일어난다. */
export const DOWN_RELOCATE_COUNT = 3;
/** 회복 직후 적대가 다시 붙지 않는 유예 (실제 초). 먼저 공격하면 즉시 끝난다. */
export const RECOVER_GRACE_SEC = 12;
/** 쓰러진 순간 적대 NPC가 물러나는 시간 (실제 초). */
export const DISPERSE_FLEE_SEC = 6;
/** 안전 거점은 쓰러진 자리에서 최소 이만큼 떨어져야 한다 (월드 m). */
export const SAFE_HUB_MIN_DIST = 120;

export interface DownRecoveryState { downs: number[] }
export const emptyDownRecovery = (): DownRecoveryState => ({ downs: [] });

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** 창을 벗어난 쓰러짐 기록을 버린다. 미래 시각(깨진 세이브)도 버린다. */
export function pruneDowns(downs: unknown, gameMin: number): number[] {
  if (!Array.isArray(downs) || !isNum(gameMin)) return [];
  return downs
    .filter((t): t is number =>
      isNum(t) && t <= gameMin && gameMin - t <= DOWN_WINDOW_GAME_MIN)
    .sort((a, b) => a - b)
    .slice(-DOWN_RELOCATE_COUNT);
}

/** 세이브에서 읽은 downRecovery 정리: 깨진 값·오래된 기록은 버린다. */
export function sanitizeDownRecovery(
  raw: unknown, gameMin: number,
): DownRecoveryState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return emptyDownRecovery();
  return { downs: pruneDowns((raw as { downs?: unknown }).downs, gameMin) };
}

/** 쓰러짐을 기록한다. relocate면 회복할 때 안전 거점으로 옮겨져 일어난다. */
export function recordDown(
  raw: DownRecoveryState | null | undefined, gameMin: number,
): { state: DownRecoveryState; count: number; relocate: boolean } {
  const downs = pruneDowns(
    [...(raw && Array.isArray(raw.downs) ? raw.downs : []), gameMin], gameMin);
  return {
    state: { downs },
    count: downs.length,
    relocate: downs.length >= DOWN_RELOCATE_COUNT,
  };
}

export interface GracePlayer { downed?: boolean; recoverGraceT?: number }
/** 쓰러져 있거나 회복 유예 중인가. 이 동안 어떤 적대도 새로 붙지 않는다. */
export const recoverGraceActive = (player: GracePlayer | null | undefined): boolean =>
  !!player && (player.downed === true || (player.recoverGraceT || 0) > 0);

export interface DispersibleNpc {
  active?: boolean; dead?: boolean; downed?: boolean; surrendered?: boolean;
  hostileT?: number; fleeT?: number; decideT?: number;
  path?: unknown; target?: unknown;
  pos?: { x: number; z: number };
}

/** 적대 NPC 전원의 표적을 풀고 흩어지게 한다. 반환: 흩어진 개체 수. */
export function disperseHostiles(
  npcs: DispersibleNpc[] | null | undefined,
  playerPos: { x: number; z: number } | null | undefined,
  opts: { radius?: number; fleeSec?: number; duelOpponent?: unknown } = {},
): number {
  const radius = opts.radius ?? 60;
  const fleeSec = opts.fleeSec ?? DISPERSE_FLEE_SEC;
  const duelOpponent = opts.duelOpponent ?? null;
  let dispersed = 0;
  for (const n of npcs || []) {
    if (!n || n === duelOpponent) continue;
    if (n.active === false || n.dead || n.downed || n.surrendered) continue;
    if (!((n.hostileT || 0) > 0)) continue;
    n.hostileT = 0;
    n.decideT = Math.max(n.decideT || 0, fleeSec);
    n.path = null;
    n.target = null;
    const dist = playerPos && n.pos
      ? Math.hypot(n.pos.x - playerPos.x, n.pos.z - playerPos.z) : 0;
    if (dist <= radius) n.fleeT = Math.max(n.fleeT || 0, fleeSec);
    dispersed++;
  }
  return dispersed;
}

export interface SafeHubCandidate {
  id: string; name?: string; faction?: string; kind?: string; dist: number;
}

/** 진영 기준으로 안전한 거점인가의 등급 (낮을수록 안전). */
export function hubSafetyRank(
  hub: SafeHubCandidate | null | undefined, playerFaction: string,
): number {
  if (!hub) return 99;
  const { faction, kind } = hub;
  if (playerFaction === "magyo") {
    if (faction === "magyo") return 0;
    if (kind === "border") return 1;
    if (faction === "sapa") return 2;
    return 9;
  }
  if (faction === "neutral" && (kind === "city" || kind === "village")) return 0;
  if (faction === "neutral") return 1;
  if (faction === playerFaction) return 2;
  if (faction === "jeongpa" && playerFaction === "nangin") return 3;
  return 9;
}

/** 반복 쓰러짐 뒤 일어날 안전 거점을 고른다. 지금 거점은 제외한다. */
export function chooseSafeHub(
  candidates: SafeHubCandidate[] | null | undefined,
  opts: { playerFaction?: string; currentHubId?: string | null; minDist?: number } = {},
): (SafeHubCandidate & { rank: number }) | null {
  const playerFaction = opts.playerFaction ?? "nangin";
  const currentHubId = opts.currentHubId ?? null;
  const minDist = opts.minDist ?? SAFE_HUB_MIN_DIST;
  const pool = (candidates || [])
    .filter((h) => h && h.id && h.id !== currentHubId && isNum(h.dist))
    .map((h) => ({ ...h, rank: hubSafetyRank(h, playerFaction) }))
    .filter((h) => h.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.dist - b.dist);
  if (!pool.length) return null;
  return pool.find((h) => h.dist >= minDist)
    || pool.find((h) => h.dist >= minDist / 2)
    || pool[0];
}

/** 쓰러진 원인별 회복 대가 미러. 전투 패배만 평판 -5, 추락 등 비전투는 변화 없음. */
export const DOWN_CAUSE_LABEL: Record<string, string> = {
  combat: "패배 소문으로 평판 -5",
  fall: "추락으로 입은 중상",
  drown: "물에 빠져 입은 중상",
  poison: "독으로 입은 중상",
  other: "중상",
};
export function recoveryConsequence(cause?: string): {
  cause: string; standingDelta: number; label: string;
} {
  const key = cause && Object.hasOwn(DOWN_CAUSE_LABEL, cause) ? cause : "other";
  return {
    cause: key,
    standingDelta: key === "combat" ? -5 : 0,
    label: DOWN_CAUSE_LABEL[key],
  };
}
