// hidden-volley-rules.js — 암기 경지별 투사 특수효과 순수 규칙 (THREE·DOM 없음).
// 암기는 손/칼집에 부착하는 무기가 아니다. 발사 순간에만 InstancedMesh 발사체로 나타난다.
// 경지 1 입문 → 4 화경: 개수·속도·퍼짐·호·잔상 길이가 단조 증가한다.
export const HIDDEN_VOLLEY_TIERS = Object.freeze({
  1: Object.freeze({ tier: 1, title: "입문", count: 3, speed: 2.2, range: 3.2, spread: 0.16, arc: 0.04, trail: 1.15, spinBoost: 1 }),
  2: Object.freeze({ tier: 2, title: "일류", count: 6, speed: 3.0, range: 3.8, spread: 0.30, arc: 0.08, trail: 1.45, spinBoost: 1.25 }),
  3: Object.freeze({ tier: 3, title: "절정", count: 12, speed: 4.0, range: 4.4, spread: 0.46, arc: 0.13, trail: 1.85, spinBoost: 1.55 }),
  4: Object.freeze({ tier: 4, title: "화경", count: 24, speed: 5.2, range: 5.2, spread: 0.66, arc: 0.18, trail: 2.4, spinBoost: 1.9 }),
});
export const HIDDEN_VOLLEY_MAX = 24;
export function clampHiddenTier(tier) {
  const n = Math.round(Number(tier));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 1;
}
export function hiddenVolleyProfile(tier) { return HIDDEN_VOLLEY_TIERS[clampHiddenTier(tier)]; }
/** elapsed초 시점 발사체 목록. origin/dir은 로컬 좌표, dir 기본 +Z. 결정론적이라 스크럽에도 같다. */
export function sampleHiddenVolley(tier, elapsed = 0, opts = {}) {
  const p = hiddenVolleyProfile(tier);
  const origin = opts.origin || { x: 0, y: 1.18, z: 0.35 };
  const baseScale = opts.scale ?? 1.55;
  const items = [];
  for (let i = 0; i < p.count; i++) {
    const lane = p.count === 1 ? 0 : (i / (p.count - 1)) * 2 - 1;
    const row = ((i * 7) % 5) / 2 - 1; // 결정론적 세로 분산 -1..1
    const cycle = ((elapsed * p.speed / p.range + i * 0.045) % 1 + 1) % 1;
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
