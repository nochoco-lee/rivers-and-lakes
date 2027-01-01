// hit-dispatch.js — 다단타격 런타임 디스패처 (순수 모듈, THREE·S 없음 → 노드 단위 테스트)
//
// 무공 클립 메타(anims_*.gltf extras.clipDefs)의 `hits` 배열을 읽어
//   · 총 피해를 타격별 dmgRatio 로 분할(합 == totalDmg, 반올림 오차는 마지막 타격이 흡수)
//   · 경과 시간(× timeScale)에 따라 각 타격 시점(t)에 onHit 을 순서대로 발동
//   · 경공/회피 캔슬(dodgeCancel) · superArmor · 행동 캔슬 창(cancelAfter) 상태를 제공
//
// 게임 연결은 actions.js 가 맡고, 이 모듈은 상태 기계만 담는다.

/**
 * 총 피해를 hits 의 dmgRatio 비율로 분할한다.
 * 앞 타격은 반올림하고, 남은 몫(반올림 오차)은 마지막 타격이 흡수해 합이 항상 totalDmg 와 정확히 같다.
 * (totalDmg >= 0, hits.length >= 1 전제. 앞 타격 반올림이 총합을 넘지 않게 남은 몫을 넘지 않도록 제한.)
 * @param {number} totalDmg
 * @param {Array<{ dmgRatio?: number, ratio?: number }>} hits
 * @returns {number[]}
 */
export function computeHitDamages(totalDmg, hits) {
  if (!Number.isFinite(totalDmg) || totalDmg < 0)
    throw new RangeError(`hit-dispatch: totalDmg 는 0 이상 유한수여야 합니다 (${totalDmg})`);
  if (!Array.isArray(hits) || hits.length === 0)
    throw new RangeError("hit-dispatch: hits 는 1개 이상의 배열이어야 합니다");
  const total = totalDmg;
  const out = [];
  let applied = 0;
  for (let i = 0; i < hits.length - 1; i++) {
    const h = hits[i] || {};
    const ratio = Number.isFinite(h.dmgRatio) ? h.dmgRatio : (Number.isFinite(h.ratio) ? h.ratio : 0);
    const raw = Math.round(total * ratio);
    const dmg = Math.min(Math.max(0, raw), Math.max(0, total - applied));
    out.push(dmg);
    applied += dmg;
  }
  out.push(total - applied); // 마지막 타격이 반올림 오차를 흡수 → 합 == totalDmg
  return out;
}

/**
 * 클립 메타에서 다단타격 시점을 정규화한다.
 * meta.hits 가 유효한 배열(각 원소 t: number >= 0, dmgRatio: number > 0)일 때만
 * 오름차순 복사본 + cancelAfter(number|null) + dodgeCancel(기본 true) + superArmor(기본 false) 반환.
 * 없거나 형식이 맞지 않으면 null (→ 호출자는 기존 즉시 1방 폴백).
 * @param {any} meta
 * @returns {{ hits: object[], cancelAfter: number|null, dodgeCancel: boolean, superArmor: boolean } | null}
 */
export function normalizeClipTiming(meta) {
  if (!meta || !Array.isArray(meta.hits) || meta.hits.length === 0) return null;
  for (const h of meta.hits) {
    if (!h || typeof h !== "object") return null;
    if (typeof h.t !== "number" || !Number.isFinite(h.t) || h.t < 0) return null;
    if (typeof h.dmgRatio !== "number" || !Number.isFinite(h.dmgRatio) || h.dmgRatio <= 0) return null;
  }
  const hits = meta.hits.map((h) => ({ ...h })).sort((a, b) => a.t - b.t);
  const cancelAfter = typeof meta.cancelAfter === "number" && Number.isFinite(meta.cancelAfter)
    ? meta.cancelAfter : null;
  return {
    hits,
    cancelAfter,
    dodgeCancel: meta.dodgeCancel !== false, // 기본 true
    superArmor: meta.superArmor === true,    // 기본 false
  };
}

/**
 * 다단타격 시퀀스 디스패처를 만든다.
 *
 * start(spec):
 *   { artId, clip, timeScale, hits, duration, cancelAfter, dodgeCancel, superArmor,
 *     totalDmg?, payload?, onHit?(hit, ctx) }
 *   hits 각 원소는 { t, dmgRatio|ratio, sfx?, fx?, stagger?, dmg? } 를 받아
 *   { ...원본, t, ratio, dmg, sfx, fx } 로 정규화해 보관한다.
 *   totalDmg 가 주어지면 computeHitDamages 로 hit.dmg 를 계산하고,
 *   아니면 각 hit.dmg 를 그대로 쓴다.
 */
export function createHitDispatcher() {
  let seq = null;

  function start(spec = {}) {
    const rawHits = Array.isArray(spec?.hits) ? spec.hits : [];
    if (rawHits.length === 0) { seq = null; return null; }
    const sorted = rawHits
      .map((h) => ({ ...(h || {}) }))
      .sort((a, b) => (Number(a.t) || 0) - (Number(b.t) || 0));
    const payload = spec.payload && typeof spec.payload === "object" ? spec.payload : {};
    const totalDmg = Number.isFinite(spec.totalDmg)
      ? spec.totalDmg
      : (Number.isFinite(payload.totalDmg) ? payload.totalDmg : null);
    const damages = totalDmg != null
      ? computeHitDamages(totalDmg, sorted)
      : sorted.map((h) => (Number.isFinite(h.dmg) ? h.dmg : 0));
    const hits = sorted.map((h, i) => {
      const ratio = Number.isFinite(h.ratio) ? h.ratio
        : (Number.isFinite(h.dmgRatio) ? h.dmgRatio : 0);
      const t = Number.isFinite(h.t) ? h.t : 0;
      return {
        ...h,
        t,
        ratio,
        dmgRatio: Number.isFinite(h.dmgRatio) ? h.dmgRatio : ratio,
        dmg: damages[i],
        sfx: h.sfx ?? null,
        fx: h.fx ?? null,
      };
    });
    const ts = Number(spec.timeScale);
    seq = {
      artId: spec.artId ?? null,
      clip: typeof spec.clip === "string" ? spec.clip : (spec.clip?.name ?? null),
      timeScale: Number.isFinite(ts) && ts > 0 ? ts : 1,
      hits,
      elapsed: 0,
      nextIdx: 0,
      duration: Number.isFinite(spec.duration) && spec.duration > 0 ? spec.duration : null,
      cancelAfter: Number.isFinite(spec.cancelAfter) ? spec.cancelAfter : null,
      dodgeCancel: spec.dodgeCancel !== false,
      superArmor: spec.superArmor === true,
      payload,
      onHit: typeof spec.onHit === "function" ? spec.onHit : null,
    };
    return seq;
  }

  /**
   * 시간을 진행하고 elapsed >= hit.t 인 미발동 타격을 순서대로 모두 발동한다.
   * dt <= 0 이면 진행하지 않는다. 모든 타격이 발동하고 duration 이 경과하면(또는 duration 이 없으면
   * 마지막 타격 발동 직후) 시퀀스를 종료한다. 발동한 타격 수를 반환한다.
   */
  function step(dt) {
    const current = seq;
    if (!current) return 0;
    const d = Number(dt);
    if (!(d > 0)) return 0;
    current.elapsed += d * current.timeScale;
    let fired = 0;
    while (seq === current && current.nextIdx < current.hits.length &&
           current.elapsed >= current.hits[current.nextIdx].t) {
      const index = current.nextIdx;
      const hit = current.hits[index];
      current.nextIdx++;
      fired++;
      const ctx = {
        index, elapsed: current.elapsed, timeScale: current.timeScale,
        artId: current.artId, clip: current.clip, payload: current.payload,
      };
      if (current.onHit) {
        try { current.onHit(hit, ctx); }
        catch (err) { console.error("hit-dispatch: onHit 예외", err); }
      }
    }
    if (seq === current) {
      const allFired = current.nextIdx >= current.hits.length;
      if (allFired && (current.duration == null || current.elapsed >= current.duration)) seq = null;
    }
    return fired;
  }

  /**
   * 시퀀스를 취소한다. reason === "dodge" 이고 force 가 아니면 dodgeCancel === false 인 초식은 거부(false).
   * 그 외에는 즉시 제거하고 true.
   */
  function cancel(opts = {}) {
    const current = seq;
    if (!current) return false;
    const reason = opts?.reason ?? null;
    const force = !!opts?.force;
    if (reason === "dodge" && !force && current.dodgeCancel === false) return false;
    seq = null;
    return true;
  }

  return {
    get active() { return seq; },
    start,
    step,
    cancel,
    hasSuperArmor() { return !!seq && seq.superArmor === true; },
    canDodgeCancel() { return !!seq && seq.dodgeCancel !== false; },
    canActionCancel() {
      if (!seq) return false;
      return seq.cancelAfter == null || seq.elapsed >= seq.cancelAfter;
    },
  };
}
