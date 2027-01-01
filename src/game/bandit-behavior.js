// bandit-behavior.js — 녹림 산적 무리 순수 판정 (THREE·DOM 없음)
// 설계: docs/road-events.md "산적 행동" 절.
// 원칙: 한 명 쓰러졌다고 무조건 도망가지 않는다. 남은 전력 대비 상대 전력,
// 무리 성향(겁 많음/보통/독함), 한 방의 충격, 산채 안방인지를 함께 본다.

export const BANDIT_COUNT_WEIGHTS = [
  [2, 18], [3, 30], [4, 27], [5, 16], [6, 9],
];
export const BANDIT_MAX_MEMBERS = 8;      // 산채 합류·증원 포함 상한 (성능)
export const HIDEOUT_ALERT_RADIUS = 48;   // 산채 근처로 보면 전원 출동
export const HIDEOUT_ALERT_RESET = 72;    // 이 밖으로 나가야 경계가 풀린다
export const HIDEOUT_REINFORCE_COOLDOWN_MIN = 240; // 증원 쿨다운(게임 분)

/** 등장 산적 수: 2~6명 랜덤 (3~4명이 가장 흔하다). roll은 0~1. */
export function banditCountFromRoll(roll = Math.random()) {
  const total = BANDIT_COUNT_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = Math.min(0.999999, Math.max(0, roll)) * total;
  for (const [count, w] of BANDIT_COUNT_WEIGHTS) {
    x -= w;
    if (x < 0) return count;
  }
  return 3;
}

/**
 * 무리 성향: 우두머리 성격에서 도출한다.
 * resolve(버티는 힘)가 높을수록 독한 무리라 전력 차가 커야 도망간다.
 */
export function banditTemperament(personality = {}) {
  const p = (k, d) => (Number.isFinite(personality[k]) ? personality[k] : d);
  const resolve = p("bravery", 0.45) + p("loyalty", 0.35) * 0.6 +
    p("vengefulness", 0.55) * 0.5 - p("timidity", 0.55) * 0.9;
  if (resolve < 0.28) return { id: "timid", label: "겁 많은", fleeRatio: 1.15 };
  if (resolve > 0.72) return { id: "bold", label: "독한", fleeRatio: 2.1 };
  return { id: "ordinary", label: "보통", fleeRatio: 1.55 };
}

/**
 * 도주 판정. ratio = 상대 전력 / 남은 무리 전력.
 * - 성향별 문턱을 넘는 전력 차면 도망간다 (압도적 공격력이면 자연스럽다).
 * - 절반 이상 쓰러졌고 열세면 문턱이 낮아진다.
 * - 한 방에 체력 대부분이 날아가는 충격(shock)이면 겁 많은·보통 무리는
 *   열세가 아니어도 흩어질 수 있다. 독한 무리는 버틴다.
 * - 산채 안방(homeGround)에서는 문턱이 1.35배로 올라간다.
 */
export function banditFleeDecision({
  groupPower, threatPower, alive, total,
  temperament, homeGround = false, shock = 0,
} = {}) {
  if (!alive || alive <= 0) return { flee: false, reason: "none_alive", ratio: 0 };
  const ratio = Math.max(0, threatPower || 0) / Math.max(1, groupPower || 0);
  const temp = temperament && Number.isFinite(temperament.fleeRatio)
    ? temperament : banditTemperament(temperament || {});
  const threshold = temp.fleeRatio * (homeGround ? 1.35 : 1);
  const downRatio = total > 0 ? (total - alive) / total : 0;
  if (ratio >= threshold) return { flee: true, reason: "overpowered", ratio, threshold };
  if (downRatio >= 0.5 && ratio >= threshold * 0.75)
    return { flee: true, reason: "half_down", ratio, threshold };
  if (shock >= 0.8 && ratio >= 1.0 && temp.id !== "bold")
    return { flee: true, reason: "shock", ratio, threshold };
  return { flee: false, reason: "hold", ratio, threshold };
}

/**
 * 산채 경계 판정: 플레이어가 산채 근처에 오면 전원 출동하고,
 * 상한·쿨다운 안에서만 증원이 붙는다 (무한 스폰 방지).
 */
export function hideoutAlertDecision({
  distance, alive, total, alerted = false,
  gameMin = 0, reinforceReadyAt = 0,
} = {}) {
  if (!alive || alive <= 0) return { alert: false, reinforcements: 0, reason: "none_alive" };
  if (distance > HIDEOUT_ALERT_RADIUS)
    return { alert: false, reinforcements: 0, reason: "far" };
  if (alerted) return { alert: false, reinforcements: 0, reason: "already_alerted" };
  const room = Math.max(0, BANDIT_MAX_MEMBERS - (total || 0));
  const reinforcements = gameMin >= reinforceReadyAt ? Math.min(2, room) : 0;
  return { alert: true, reinforcements, reason: "intruder_near_hideout" };
}
