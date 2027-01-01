// weapon-slots.js — 주무기 2슬롯(허리·등) + 자동 발도/납도 전환 계획·큐 (순수 모듈, THREE·S 없음 → 노드 단위 테스트)
//
//  · 슬롯: hip = "sword" | "dao" | null (허리 칼집), back = "staff" | null (등 봉)
//  · 초식이 요구하는 무기(requiredWeapon)와 현재 손에 든 무기(drawn + currentWeapon)를 비교해
//      발도(draw_hip/draw_back) · 납도(stow_hip/stow_back) · 즉시(0스텝) · 차단(not_equipped)을 결정한다.
//  · 가방 속 미장착 무기를 꺼내는 일은 절대 없다 — 슬롯에 없는 무기를 요구하면 allowed:false.
//  · 전환 큐는 anims_transition.gltf 클립 메타의 swapAt 을 지날 때 정확히 1회 swap 이벤트,
//    모든 스텝이 끝나면 done 이벤트를 낸다. 시간은 클립 timeScale(기본 1.75배속)로 환산해 센다.

export const TRANSITION_TIME_SCALE = 1.75; // 0.26s → ~0.15s, 0.28s → ~0.16s

/** 허리·등 두 주무기 슬롯의 기본값 — 기존 주인공의 시작 외형(허리 검)을 그대로 보존한다. */
export const DEFAULT_WEAPON_SLOTS = Object.freeze({ hip: "sword", back: null });

export const WEAPON_KINDS = Object.freeze(["sword", "dao", "staff"]);

/** 무기 → 놓이는 슬롯. 그 외(null·unarmed·미지 값)는 null. */
export const WEAPON_SLOT_OF = Object.freeze({ sword: "hip", dao: "hip", staff: "back" });

export const WEAPON_LABELS = Object.freeze({ sword: "검(劍)", dao: "도(刀)", staff: "봉(棒)" });
export const SLOT_LABELS = Object.freeze({ hip: "허리", back: "등" });

/** anims_transition.gltf extras.clipDefs 와 같은 값 (클립 미로드 시에도 시간 계획은 이 표로 이뤄진다). */
export const TRANSITION_CLIP_META = Object.freeze({
  draw_hip: Object.freeze({ action: "draw", slot: "hip", weapon: "sword", duration: 0.26, swapAt: 0.12 }),
  stow_hip: Object.freeze({ action: "stow", slot: "hip", weapon: "sword", duration: 0.26, swapAt: 0.14 }),
  draw_back: Object.freeze({ action: "draw", slot: "back", weapon: "staff", duration: 0.28, swapAt: 0.13 }),
  stow_back: Object.freeze({ action: "stow", slot: "back", weapon: "staff", duration: 0.28, swapAt: 0.15 }),
});

const isWeaponKind = (w) => WEAPON_KINDS.includes(w);

/** sword/dao → "hip", staff → "back", 그 외 null */
export function slotForWeapon(weapon) {
  return WEAPON_SLOT_OF[weapon] || null;
}

/**
 * action("draw" | "stow") + weapon → anims_transition 클립 이름, 없으면 null.
 * 검·도는 허리형(draw_hip/stow_hip), 봉은 등형(draw_back/stow_back) 공용 클립을 쓴다.
 */
export function transitionClipFor(action, weapon) {
  if (action !== "draw" && action !== "stow") return null;
  if (weapon === "sword" || weapon === "dao") return `${action}_hip`;
  if (weapon === "staff") return `${action}_back`;
  return null;
}

/** 현재 무기 종류 → 슬롯에 장착할 수 있는 무기인가(허리엔 검·도, 등엔 봉만). */
export function slotAcceptsWeapon(slot, weapon) {
  if (slot === "hip") return weapon === "sword" || weapon === "dao";
  if (slot === "back") return weapon === "staff";
  return false;
}

/** 슬롯 값 정리 — 잘못된 값(허리에 봉, 등에 검 등)은 버리고 구버전 세이브/빈 값은 기본값으로 채운다. */
export function sanitizeWeaponSlots(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_WEAPON_SLOTS };
  const hip = raw.hip === undefined ? DEFAULT_WEAPON_SLOTS.hip
    : slotAcceptsWeapon("hip", raw.hip) ? raw.hip : null;
  const back = slotAcceptsWeapon("back", raw.back) ? raw.back : null;
  return { hip, back };
}

/** 슬롯에 무기를 장착한 새 슬롯을 돌려준다 (같은 슬롯의 기존 무기는 교체). 원본은 건드리지 않는다. */
export function withWeaponEquipped(slots, weapon) {
  const next = sanitizeWeaponSlots(slots);
  const slot = slotForWeapon(weapon);
  if (!slot) return next;
  next[slot] = weapon;
  return next;
}

/** 슬롯에서 무기를 빼놓은 새 슬롯을 돌려준다. */
export function withWeaponUnequipped(slots, weapon) {
  const next = sanitizeWeaponSlots(slots);
  const slot = slotForWeapon(weapon);
  if (!slot) return next;
  if (next[slot] === weapon) next[slot] = null;
  return next;
}

/** 세이브에서 읽은 현재 무기 — 유효하고 슬롯에 장착돼 있으면 그것, 아니면 장착 무기/기본 검. */
export function sanitizeActiveWeapon(rawWeapon, slots) {
  const s = sanitizeWeaponSlots(slots);
  if (isWeaponKind(rawWeapon) && s[slotForWeapon(rawWeapon)] === rawWeapon) return rawWeapon;
  return s.hip || s.back || "sword";
}

/**
 * 초식의 anim 메타에서 요구 무기를 정한다.
 * data/martial-arts.json 의 anim.weapon 이 sword/dao/staff 면 그 무기, 없으면 "unarmed"
 * (palm_* · fist_horse_twin · kick_snap · qigong · lightness · hidden 계열은 맨손).
 */
export function requiredWeaponForArt(art) {
  const w = art?.anim?.weapon;
  return (w === "sword" || w === "dao" || w === "staff") ? w : "unarmed";
}

/** null/undefined/""/"unarmed" → "unarmed" */
export function normalizeRequiredWeapon(requiredWeapon) {
  return isWeaponKind(requiredWeapon) ? requiredWeapon : "unarmed";
}

/**
 * 초식 하나를 펼치기까지의 무기 전환 계획.
 *
 * @param {{
 *   slots?: { hip?: string|null, back?: string|null },
 *   currentWeapon?: string|null,
 *   drawn?: boolean,
 *   requiredWeapon?: string|null,
 * }} input
 * @returns {{ allowed: boolean, steps: Array<{ kind: "draw"|"stow", clip: string|null, weapon: string, slot: string|null }>, requiredWeapon: string, reason?: string, missingWeapon?: string, slot?: string|null }}
 */
export function planWeaponTransition({ slots, currentWeapon = null, drawn = false, requiredWeapon = null } = {}) {
  const s = sanitizeWeaponSlots(slots);
  const req = normalizeRequiredWeapon(requiredWeapon);
  const isDrawn = !!drawn;
  const cur = isWeaponKind(currentWeapon) ? currentWeapon : null;

  const step = (kind, weapon) => ({
    kind, clip: transitionClipFor(kind, weapon), weapon,
    slot: slotForWeapon(weapon),
  });

  if (req === "unarmed") {
    const steps = (isDrawn && currentWeapon)
      ? [step("stow", currentWeapon)]
      : [];
    return { allowed: true, steps, requiredWeapon: req };
  }

  // 무기 초식: 반드시 해당 슬롯에 장착돼 있어야 한다 (가방 속 미장착 무기 소환 금지)
  const slot = slotForWeapon(req);
  if (!slot || s[slot] !== req) {
    return { allowed: false, reason: "not_equipped", missingWeapon: req, slot, steps: [], requiredWeapon: req };
  }
  if (isDrawn && cur === req) return { allowed: true, steps: [], requiredWeapon: req }; // 이미 들고 있다 — 0ms 즉시
  if (!isDrawn) return { allowed: true, steps: [step("draw", req)], requiredWeapon: req };
  // 다른 무기를 들고 있다: 먼저 수납하고(현재 무기) → 요구 무기를 뽑는다
  const steps = [];
  if (cur) steps.push(step("stow", cur));
  steps.push(step("draw", req));
  return { allowed: true, steps, requiredWeapon: req };
}

/** 차단 토스트 문구 — 미장착 무기 요구 시 허리/등 슬롯 안내. */
export function weaponSlotBlockedMessage(plan) {
  const w = plan?.missingWeapon || null;
  const slot = plan?.slot || slotForWeapon(w);
  const label = WEAPON_LABELS[w] || w || "무기";
  const slotLabel = SLOT_LABELS[slot] || "무기";
  const particle = w === "dao" ? "가" : "이"; // 검(劍)·봉(棒)은 받침 있음, 도(刀)는 없음
  return `${slot === "back" ? "🪵" : "🗡️"} ${slotLabel} 슬롯에 ${label}${particle} 장착돼 있지 않습니다 — 먼저 장착하세요`;
}

/**
 * 전환 큐 상태기계.
 *   start({ steps, payload, onSwap?, onDone?, timeScale? }) → 정규화된 첫 스텝/핸들 또는 null
 *   step(dt) → 이벤트 배열:
 *       { stepIndex, enter: { index, kind, weapon, clip, slot } }   (다음 스텝 시작 시)
 *       { stepIndex, swap: { kind, weapon, clip, slot } }           (그 스텝 t >= swapAt 정확히 1회)
 *       { done: true, payload }                                     (모든 스텝 완료 시 정확히 1회)
 *   cancel() → 진행 중이면 true (남은 스텝 0, 이후 step 은 아무 이벤트도 내지 않는다)
 *
 * 시간 계산: 각 스텝 elapsed 는 클립 시간(초)이고 dt(실시간) × timeScale 만큼 진행한다.
 * 스텝이 끝난 뒤 남은 실시간(timeBudget)은 다음 스텝으로 넘겨 프레임 경계 드리프트를 없앤다.
 * opts.metaForClip(clip) 로 실제 gltf extras(duration·swapAt)를 주입할 수 있고 없으면 TRANSITION_CLIP_META.
 */
export function createTransitionQueue(opts = {}) {
  const metaForClip = typeof opts.metaForClip === "function"
    ? opts.metaForClip
    : (clip) => TRANSITION_CLIP_META[clip] || null;
  let q = null; // { steps, index, payload, onSwap, onDone }

  const normalizeStep = (raw, defaultTimeScale) => {
    const kind = raw?.kind === "draw" ? "draw" : raw?.kind === "stow" ? "stow" : null;
    const weapon = isWeaponKind(raw?.weapon) ? raw.weapon : null;
    const clip = raw?.clip ?? (kind && weapon ? transitionClipFor(kind, weapon) : null);
    const meta = (clip && metaForClip(clip)) || (clip && TRANSITION_CLIP_META[clip]) || {};
    const swapAt = Number.isFinite(raw?.swapAt) ? raw.swapAt : (Number.isFinite(meta.swapAt) ? meta.swapAt : 0.12);
    const duration = Number.isFinite(raw?.duration) ? raw.duration : (Number.isFinite(meta.duration) ? meta.duration : 0.26);
    const timeScale = Number.isFinite(raw?.timeScale) && raw.timeScale > 0
      ? raw.timeScale : (Number.isFinite(defaultTimeScale) && defaultTimeScale > 0 ? defaultTimeScale : TRANSITION_TIME_SCALE);
    return {
      kind, weapon, clip,
      slot: raw?.slot ?? slotForWeapon(weapon) ?? meta.slot ?? null,
      swapAt: Math.max(0, swapAt), duration: Math.max(0, duration), timeScale,
      elapsed: 0, swapped: false,
    };
  };

  function start(spec = {}) {
    const rawSteps = Array.isArray(spec?.steps) ? spec.steps : [];
    const defaultTs = Number.isFinite(spec?.timeScale) && spec.timeScale > 0 ? spec.timeScale : TRANSITION_TIME_SCALE;
    const steps = rawSteps.filter((s) => s && (s.kind === "draw" || s.kind === "stow"))
      .map((s) => normalizeStep(s, defaultTs));
    const payload = spec?.payload ?? null;
    const onSwap = typeof spec?.onSwap === "function" ? spec.onSwap : null;
    const onDone = typeof spec?.onDone === "function" ? spec.onDone : null;
    q = null;
    if (steps.length === 0) {
      // 전환할 스텝이 없어도 완료 통지는 정확히 1회
      if (onDone) { try { onDone(payload, { done: true, payload }); } catch (err) { console.error("weapon-slots: onDone 예외", err); } }
      return null;
    }
    q = { steps, index: 0, payload, onSwap, onDone };
    return q;
  }

  function fireSwap(cur, index, events) {
    const swap = { kind: cur.kind, weapon: cur.weapon, clip: cur.clip, slot: cur.slot };
    const ev = { stepIndex: index, swap };
    events.push(ev);
    if (q && typeof q.onSwap === "function") {
      try { q.onSwap(swap, ev); } catch (err) { console.error("weapon-slots: onSwap 예외", err); }
    }
  }

  function step(dt) {
    const events = [];
    if (!q) return events;
    const d = Number(dt);
    if (!(d > 0)) return events;
    let budget = d; // 남은 실시간(초)
    let guard = 0;
    while (q && budget > 0 && guard++ < 128) {
      const index = q.index;
      const cur = q.steps[index];
      cur.elapsed += budget * cur.timeScale;
      // swapAt 통과: 스텝마다 정확히 1회
      if (!cur.swapped && cur.elapsed >= cur.swapAt) {
        cur.swapped = true;
        fireSwap(cur, index, events);
      }
      if (cur.elapsed < cur.duration) break; // 스텝 계속 진행 중
      // 이 스텝 종료 — 남은 실시간을 다음 스텝으로 넘긴다
      const overshootReal = (cur.elapsed - cur.duration) / cur.timeScale;
      if (index + 1 < q.steps.length) {
        q.index = index + 1;
        const nxt = q.steps[q.index];
        events.push({
          stepIndex: q.index,
          enter: { index: q.index, kind: nxt.kind, weapon: nxt.weapon, clip: nxt.clip, slot: nxt.slot },
        });
        budget = Math.max(0, overshootReal);
        continue;
      }
      const payload = q.payload;
      const onDone = q.onDone;
      q = null;
      const doneEv = { done: true, payload };
      events.push(doneEv);
      if (typeof onDone === "function") {
        try { onDone(payload, doneEv); } catch (err) { console.error("weapon-slots: onDone 예외", err); }
      }
      break;
    }
    return events;
  }

  function cancel() {
    if (!q) return false;
    q = null;
    return true;
  }

  return {
    start,
    step,
    cancel,
    get active() { return !!q; },
    get payload() { return q ? q.payload : null; },
    get totalSteps() { return q ? q.steps.length : 0; },
    get index() { return q ? q.index : -1; },
    /** 남은 스텝 수(진행 중인 현재 스텝 포함) — 취소하면 0 */
    get remainingSteps() { return q ? q.steps.length - q.index : 0; },
    get current() {
      if (!q) return null;
      const cur = q.steps[q.index];
      return {
        index: q.index, total: q.steps.length, kind: cur.kind, weapon: cur.weapon, clip: cur.clip,
        slot: cur.slot, elapsed: cur.elapsed, swapAt: cur.swapAt, duration: cur.duration,
        timeScale: cur.timeScale, swapped: cur.swapped,
      };
    },
  };
}

// ---------- 게임 런타임 공용 기본 큐 (순수 상태만 — 실제 메시·클립 처리는 actions.js) ----------
const gameQueue = createTransitionQueue();
export const getTransitionQueue = () => gameQueue;
export function startTransitionQueue(spec) { return gameQueue.start(spec); }
export function stepTransitionQueue(dt) { return gameQueue.step(dt); }
export function cancelTransitionQueue() { return gameQueue.cancel(); }
export const transitionQueueActive = () => gameQueue.active;
