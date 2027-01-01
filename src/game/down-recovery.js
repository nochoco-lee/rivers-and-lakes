// down-recovery.js — 행동불능 뒤 적대 해제·회복 유예·반복 쓰러짐 안전 이동 규칙
// (순수 함수, THREE·S 없음 → 노드 테스트. 코어 src/core/down-recovery.ts 미러)
// 설계: docs/death-and-revenge.md "쓰러진 뒤에는 흩어진다" (2026-12-30 피드백)
// 플레이어가 쓰러지면 늑대든 적대 NPC든 시체를 향해 달려들지 않고 흩어진다.
// 같은 자리에서 일어나도 잠깐은 다시 덮치지 않으며, 짧은 시간에 반복해
// 쓰러지면 적 무리에서 떨어진 안전한 거점 역참에서 일어난다.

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

export const emptyDownRecovery = () => ({ downs: [] });

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** 창을 벗어난 쓰러짐 기록을 버린다. 미래 시각(깨진 세이브)도 버린다. */
export function pruneDowns(downs, gameMin) {
  if (!Array.isArray(downs) || !isNum(gameMin)) return [];
  return downs
    .filter((t) => isNum(t) && t <= gameMin && gameMin - t <= DOWN_WINDOW_GAME_MIN)
    .sort((a, b) => a - b)
    .slice(-DOWN_RELOCATE_COUNT);
}

/** 세이브에서 읽은 S.downRecovery 정리: 깨진 값·오래된 기록은 버린다. */
export function sanitizeDownRecovery(raw, gameMin) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return emptyDownRecovery();
  return { downs: pruneDowns(raw.downs, gameMin) };
}

/**
 * 쓰러짐을 기록한다. 반환 { state, count, relocate } —
 * relocate면 회복할 때 안전 거점으로 옮겨져 일어난다.
 */
export function recordDown(raw, gameMin) {
  const downs = pruneDowns(
    [...(raw && Array.isArray(raw.downs) ? raw.downs : []), gameMin], gameMin);
  return {
    state: { downs },
    count: downs.length,
    relocate: downs.length >= DOWN_RELOCATE_COUNT,
  };
}

/** 쓰러져 있거나 회복 유예 중인가. 이 동안 어떤 적대도 새로 붙지 않는다. */
export const recoverGraceActive = (player) =>
  !!player && (player.downed === true || (player.recoverGraceT || 0) > 0);

/**
 * 적대 NPC 전원의 표적을 풀고 흩어지게 한다.
 * - hostileT를 0으로: sim 전투 AI가 더는 쫓지 않는다.
 * - 가까운 개체는 fleeT로 플레이어 반대쪽으로 물러난 뒤 일상 동선으로 돌아간다.
 * - 항복한 자·쓰러진 자·죽은 자·공식 대결 상대는 건드리지 않는다.
 * 반환: 흩어진 개체 수.
 */
export function disperseHostiles(npcs, playerPos, opts = {}) {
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

/**
 * 진영 기준으로 안전한 거점인가의 등급 (낮을수록 안전).
 * 마교인은 중원 도시에서 순찰이 바로 공격하므로 본산·접경이 안전하고,
 * 그 외에는 중립 도시·마을이 가장 안전하다. 원수 본거지는 피한다.
 */
export function hubSafetyRank(hub, playerFaction) {
  if (!hub) return 99;
  const { faction, kind } = hub;
  if (playerFaction === "magyo") {
    if (faction === "magyo") return 0;
    if (kind === "border") return 1;
    if (faction === "sapa") return 2;
    return 9; // 중원 도시·정파 본산은 발견 즉시 공격받는다
  }
  if (faction === "neutral" && (kind === "city" || kind === "village")) return 0;
  if (faction === "neutral") return 1; // 접경 시장 등
  if (faction === playerFaction) return 2; // 같은 진영 본거지 역참
  if (faction === "jeongpa" && playerFaction === "nangin") return 3;
  if (faction === "sapa" && playerFaction === "sapa") return 2;
  return 9; // 원수·세외 본거지
}

/**
 * 반복 쓰러짐 뒤 일어날 안전 거점을 고른다.
 * candidates: [{ id, name, faction, kind, dist }] (쓰러진 자리 기준 월드 거리)
 * - 지금 있는 거점은 제외한다 (같은 자리 반복 방지).
 * - 최소 거리(SAFE_HUB_MIN_DIST) 이상 떨어진 안전한 곳 중 가장 가까운 곳.
 * - 없으면 거리 조건을 단계적으로 풀되, 안전 등급은 끝까지 지킨다.
 */
export function chooseSafeHub(candidates, opts = {}) {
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

/**
 * 쓰러진 원인별 회복 대가. 전투 패배만 패배 소문으로 평판이 떨어진다.
 * 추락·익사·독 같은 전투 아닌 쓰러짐은 패배가 아니므로 평판·악명 변화가 없다
 * (2027-01-02 피드백: 떨어져 죽었는데 패배 평판 문구가 이상하다).
 */
export const DOWN_CAUSE_LABEL = {
  combat: "패배 소문으로 평판 -5",
  fall: "추락으로 입은 중상",
  drown: "물에 빠져 입은 중상",
  poison: "독으로 입은 중상",
  other: "중상",
};
export function recoveryConsequence(cause) {
  const key = Object.hasOwn(DOWN_CAUSE_LABEL, cause) ? cause : "other";
  return {
    cause: key,
    standingDelta: key === "combat" ? -5 : 0,
    label: DOWN_CAUSE_LABEL[key],
  };
}
