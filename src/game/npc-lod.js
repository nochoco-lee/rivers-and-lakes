// npc-lod.js — NPC v2 거리·시야·애니메이션 LOD 순수 로직 (THREE 비의존 · 단위 테스트용)
//
//  소림·낙양·항주처럼 NPC 가 수십~수백 명 모이는 거점(소림 115명)에서 시각 손실을 거의 없이
//  GPU/CPU 부담을 줄인다. 적용은 npc-v2.js(그림자·표시) 와 main.js(프레임 루프)가 맡는다.
//
//   · visible   — 카메라 프러스텀 밖(등 뒤) · 안개 너머 원거리 컬링.
//                 대화 대상 · 적대/추격 · 퀘스트 대상 · 장문인(hero) 은 더 멀리까지 보존.
//   · castShadow — 근거리만 실시간 그림자(더 먼 NPC 는 contact-shadow.js 발밑 그림자에 맡김).
//                 경계에서 깜빡이지 않게 히스테리시스. 장문인은 shadowExtent 안쪽에서 항상 유지.
//                 카메라 등 바로 뒤(dist ≤ shadowGuardDist)라도 그림자가 땅에 드리우는 가까운 NPC 는 남긴다.
//   · animStride — 거리 밴드별 애니메이션 갱신 주기.
//                   0~18m 매 프레임 · 18~36m 2~3프레임 · 36~60m 5~6프레임 · >60m 스킵(전투/도주/추격 예외).
//                   건너뛴 프레임의 dt 를 모아 한 번에 넘기므로(clampAccumulatedDt) 속도는 100% 그대로.
//
//  상태(state)는 NPC 마다 하나(person.npcV2.lod). 이 모듈은 순수 계산만 하며 THREE·DOM 을 쓰지 않는다.

/** 품질 등급별 LOD 수치. shadowExtent 는 scene.js QUALITY_PRESETS 의 그림자 범위와 같은 값. */
export const NPC_LOD_PRESETS = {
  high:   { visibleDist: 95, shadowDist: 26, shadowGuardDist: 12, nearDist: 18, midDist: 36, farDist: 60, strideMid: 3, strideFar: 6, keepVisibleDist: 135, shadowExtent: 34 },
  medium: { visibleDist: 72, shadowDist: 18, shadowGuardDist: 12, nearDist: 18, midDist: 36, farDist: 60, strideMid: 3, strideFar: 6, keepVisibleDist: 135, shadowExtent: 28 },
  low:    { visibleDist: 55, shadowDist: 12, shadowGuardDist: 12, nearDist: 18, midDist: 36, farDist: 60, strideMid: 2, strideFar: 5, keepVisibleDist: 135, shadowExtent: 22 },
};

/** 프러스텀 판정용 구: NPC 그룹 원점(발밑) 기준 반경(m) — 머리끝까지 덮는 넉넉한 값 */
export const NPC_LOD_SPHERE_RADIUS = 1.8;
/** 구 중심을 그룹 원점에서 위로 올리는 높이(m) — 몸통 중앙 */
export const NPC_LOD_SPHERE_Y = 1.0;

/** 경계 왕복 깜빡임 방지 여유 */
export const NPC_LOD_HYSTERESIS = { visible: 1.06, shadow: 1.12, band: 2 };

/** 안개·폭우 시야(weather visibility, 1=맑음)에서도 남겨 두는 최소 비율 */
export const NPC_LOD_MIN_VISIBILITY = 0.45;

/** 애니메이션 누적 dt 상한(초) — 오래 숨겼다 돌아왔을 때 한 번에 튀지 않게 */
export const NPC_LOD_MAX_ANIM_DT = 0.25;

export function npcLodPreset(level) {
  return NPC_LOD_PRESETS[level] || NPC_LOD_PRESETS.high;
}

/** 날씨 시야를 반영한 가시 거리. 짙은 안개(visibility 0.34)여도 최소 45% 는 남긴다. */
export function effectiveVisibleDist(base, visibility = 1) {
  const v = Number.isFinite(visibility) ? Math.max(NPC_LOD_MIN_VISIBILITY, Math.min(1, visibility)) : 1;
  return base * v;
}

/** NPC 마다 하나씩 두는 LOD 상태. seed 로 프레임 위상을 흩어 갱신이 한 프레임에 몰리지 않게 한다. */
export function createNpcLodState(seed = 0) {
  return {
    visible: true,   // 거리 게이트(히스테리시스) 통과 여부
    shadow: true,    // 그림자 게이트(히스테리시스) 통과 여부
    band: "none",    // "near" | "mid" | "far" | "none"
    frame: Math.abs(seed | 0) % 6, // 스트라이드 위상
    accDt: 0,        // 건너뛴 프레임의 누적 dt
    hidden: false,   // 최종 표시 여부(프러스텀 포함)
    castShadow: true,
    animPeriod: 1,
  };
}

/**
 * @param {object} state createNpcLodState() 결과 (제자리 갱신)
 * @param {object} input
 *   dist        카메라까지 거리(m)
 *   inFrustum   카메라 프러스텀 구 판정 결과
 *   quality     QUALITY.level ("high" | "medium" | "low")
 *   visibility  currentWeatherEffects().visibility (1=맑음)
 *   flags       { talk, hostile, chasing, quest, hero, combat }
 *                 talk    대화 중인 대상
 *                 hostile 적대 상태(hostileT>0)
 *                 chasing 도주·추격 중(fleeT>0)
 *                 quest   퀘스트 대상(job === "story" 등)
 *                 hero    문파 장문인·주요 인물
 *                 combat  스윙·피격·비무·실연 등 매 프레임 애니메이션이 필요한 상태
 * @returns {{ visible:boolean, inRange:boolean, castShadow:boolean, animPeriod:number, band:string, limit:number }}
 */
export function updateNpcLod(state, input = {}) {
  const preset = npcLodPreset(input.quality);
  const dist = Math.max(0, Number.isFinite(input.dist) ? input.dist : 0);
  const vis = input.visibility == null ? 1 : input.visibility;
  const fl = input.flags || {};
  const keep = !!(fl.talk || fl.hostile || fl.chasing || fl.quest || fl.hero);
  const combat = !!fl.combat || !!fl.hostile || !!fl.chasing;
  const H = NPC_LOD_HYSTERESIS;

  // 1) 거리 가시 게이트 — 예외 대상은 더 멀리까지 보존
  const baseLimit = effectiveVisibleDist(preset.visibleDist, vis);
  const limit = keep
    ? Math.max(baseLimit, effectiveVisibleDist(preset.keepVisibleDist, vis))
    : baseLimit;
  if (state.visible) { if (dist > limit * H.visible) state.visible = false; }
  else if (dist < limit) state.visible = true;

  // 2) 그림자 게이트 — 근거리만. 장문인은 shadowExtent 안쪽에서 항상 유지
  const shadowLimit = fl.hero ? Math.max(preset.shadowDist, preset.shadowExtent) : preset.shadowDist;
  if (state.shadow) { if (dist > shadowLimit * H.shadow) state.shadow = false; }
  else if (dist < shadowLimit) state.shadow = true;

  // 3) 최종 표시 — 거리 게이트 × 프러스텀. 카메라 등 바로 뒤라도 가까운 그림자 투사자는 남긴다.
  const inView = input.inFrustum !== false;
  const nearBehindShadow = dist <= preset.shadowGuardDist && state.shadow;
  state.hidden = !(state.visible && (inView || keep || nearBehindShadow));
  state.castShadow = !state.hidden && state.shadow && (inView || keep || nearBehindShadow);

  // 4) 애니메이션 밴드 (경계 히스테리시스)
  const near = preset.nearDist, mid = preset.midDist, far = preset.farDist, bh = H.band;
  let band = state.band;
  if (band === "near") {
    if (dist > near + bh) band = dist > far + bh ? "far" : "mid";
  } else if (band === "mid") {
    if (dist < near) band = "near";
    else if (dist > far + bh) band = "far";
  } else if (band === "far") {
    if (dist > far + bh) band = "none";
    else if (dist < mid) band = dist < near ? "near" : "mid";
  } else {
    if (dist < near) band = "near";
    else if (dist < mid) band = "mid";
    else if (dist < far) band = "far";
  }
  state.band = band;
  state.animPeriod = combat ? 1
    : band === "near" ? 1
    : band === "mid" ? preset.strideMid
    : band === "far" ? preset.strideFar
    : 0;

  return {
    visible: !state.hidden,
    inRange: state.visible,
    castShadow: state.castShadow,
    animPeriod: state.animPeriod,
    band,
    limit,
  };
}

/**
 * 애니메이션 갱신 시점 판정. 건너뛴 프레임의 dt 를 모아 두었다가 갱신할 때 한 번에 돌려준다.
 * → 같은 시간 동안 같은 양의 애니메이션 시간이 흘러 슬로모션이 생기지 않는다.
 * @returns {{ run:boolean, dt:number }}
 */
export function advanceNpcLodAnim(state, period, dt) {
  const d = Math.max(0, Number.isFinite(dt) ? dt : 0);
  state.accDt += d;
  if (state.accDt > NPC_LOD_MAX_ANIM_DT) state.accDt = NPC_LOD_MAX_ANIM_DT; // 폭주 방지
  state.frame += 1;
  if (period === 1) {
    const out = state.accDt; state.accDt = 0; state.frame = 0;
    return { run: true, dt: out };
  }
  if (period > 1 && state.frame >= period) {
    const out = state.accDt; state.accDt = 0; state.frame = 0;
    return { run: true, dt: out };
  }
  return { run: false, dt: 0 };
}

/** 숨김(컬링) 중에는 누적을 버린다 — 다시 보일 때 묵은 시간이 한꺼번에 들어오지 않게 */
export function resetNpcLodAnim(state) {
  state.accDt = 0; state.frame = 0;
}
