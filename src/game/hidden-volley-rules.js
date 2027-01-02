// hidden-volley-rules.js — 암기 경지별 투사 특수효과 순수 규칙 (THREE·DOM 없음).
// 암기는 손/칼집에 부착하는 무기가 아니다. 애니메이션 타격 시점에 몸 조금 앞에서 발사돼
// 비행 중에만 InstancedMesh 발사체로 나타난다.
// 경지 1 입문 → 4 화경: 개수·속도·퍼짐·호·잔상 길이가 단조 증가한다.
export const HIDDEN_VOLLEY_TIERS = Object.freeze({
  1: Object.freeze({ tier: 1, title: "입문", count: 3, speed: 2.2, range: 3.2, spread: 0.16, arc: 0.04, trail: 1.15, spinBoost: 1 }),
  2: Object.freeze({ tier: 2, title: "일류", count: 6, speed: 3.0, range: 3.8, spread: 0.30, arc: 0.08, trail: 1.45, spinBoost: 1.25 }),
  3: Object.freeze({ tier: 3, title: "절정", count: 12, speed: 4.0, range: 4.4, spread: 0.46, arc: 0.13, trail: 1.85, spinBoost: 1.55 }),
  4: Object.freeze({ tier: 4, title: "화경", count: 24, speed: 5.2, range: 5.2, spread: 0.66, arc: 0.18, trail: 2.4, spinBoost: 1.9 }),
});
export const HIDDEN_VOLLEY_MAX = 24;
/** 발사 시작점: 몸 중심이 아니라 던지는 손 쪽, 몸 조금 앞(+Z 정면). */
export const HIDDEN_LAUNCH_ORIGIN = Object.freeze({ x: -0.2, y: 1.3, z: 0.55 });
/** 한 번의 던짐 안에서 발사체가 차례로 떠나는 간격(초). */
export const HIDDEN_LAUNCH_STAGGER = 0.006;
export function clampHiddenTier(tier) {
  const n = Math.round(Number(tier));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 1;
}
export function hiddenVolleyProfile(tier) { return HIDDEN_VOLLEY_TIERS[clampHiddenTier(tier)]; }
/**
 * 클립 타격 메타에서 발사 시점을 뽑는다. 타격 메타가 없으면 클립 35% 지점을 던짐 시점으로 본다.
 * hits: Array<{ t: number }> | number[]
 */
export function hiddenLaunchTimes(hits, duration = 0) {
  const times = (Array.isArray(hits) ? hits : [])
    .map((h) => (typeof h === "number" ? h : h?.t))
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);
  if (times.length) return times;
  return duration > 0 ? [duration * 0.35] : [];
}
/**
 * elapsed초 시점 발사체 목록. origin/dir은 로컬 좌표, dir 기본 +Z. 결정론적이라 스크럽에도 같다.
 * opts.launchTimes(또는 opts.hits+opts.duration)를 주면 타격 시점에 맞춰 발사한다:
 * 발사 전에는 없고, 가장 최근 타격에서 떠난 발사체만 비행 시간(range/speed) 동안 보인다.
 * 주지 않으면 상시 순환(미리보기용)이다.
 */
export function sampleHiddenVolley(tier, elapsed = 0, opts = {}) {
  const p = hiddenVolleyProfile(tier);
  const origin = opts.origin || HIDDEN_LAUNCH_ORIGIN;
  const baseScale = opts.scale ?? 1.55;
  const launchTimes = opts.launchTimes || (opts.hits || opts.duration ? hiddenLaunchTimes(opts.hits, opts.duration) : null);
  let launchAt = null;
  if (launchTimes) {
    for (const t of launchTimes) if (t <= elapsed) launchAt = t;
    if (launchAt == null) return [];
  }
  const flightTime = p.range / p.speed;
  const items = [];
  for (let i = 0; i < p.count; i++) {
    const lane = p.count === 1 ? 0 : (i / (p.count - 1)) * 2 - 1;
    const row = ((i * 7) % 5) / 2 - 1; // 결정론적 세로 분산 -1..1
    let cycle;
    if (launchAt != null) {
      const age = elapsed - launchAt - i * HIDDEN_LAUNCH_STAGGER;
      if (age < 0 || age > flightTime) continue;
      cycle = age / flightTime;
    } else {
      cycle = ((elapsed * p.speed / p.range + i * 0.045) % 1 + 1) % 1;
    }
    const dist = cycle * p.range;
    items.push({
      x: origin.x + lane * p.spread * cycle,
      y: origin.y + row * p.spread * 0.42 * cycle + Math.sin(cycle * Math.PI) * p.arc,
      z: origin.z + dist,
      dx: lane * p.spread / p.range,
      dy: row * p.spread * 0.42 / p.range + Math.cos(cycle * Math.PI) * p.arc * Math.PI / p.range,
      dz: 1,
      scale: baseScale,
      scaleZ: baseScale * p.trail,
      phase: i * 0.7,
      spinBoost: p.spinBoost,
    });
  }
  return items;
}
