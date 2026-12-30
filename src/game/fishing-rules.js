// fishing-rules.js — 항주 답수무흔(踏水無痕)·만년화리(萬年花鯉) 낚시 미니게임 순수 규칙
// 2026-12-31 항주 운하 서쪽 어부 나루터 파일럿 (`hangzhou` 옵트인).
// THREE·S·DOM 없음 → 노드 테스트(tests/fishing.test.ts)가 직접 검증한다.
//
// 설계 (설계 규칙: 인월드 미니게임 · 손맛 × 경지 이중 게이트 · 투명 잠금 금지 · 36단계 경지 용어):
//  · 어종 5종: 붕어·비단잉어·은잉어(일반 물고기) · 만년화리(萬年花鯉)·천년자라(千年鱉)(영물).
//  · 포인트 2종: bank(잔교·기슭 일반 물결 — 붕어·비단잉어 중심, 아주 드물게 은잉어·영물)
//               vortex(운하 한가운데 금빛 영물 소용돌이 — 만년화리·천년자라. 답수무흔으로 물 위를
//                      걸어가 닿아야만 바늘을 던질 수 있다 — 투명 잠금이 아니라 거리·수면 물리).
//  · 시간·날씨: 새벽(04:00~07:30) · 비 오는 중 / 비 온 뒤 45분(게임 시간)이면 영물 확률↑·입질 빠름 (약초밭과 같은 리듬).
//  · 답수무흔: 경공 축 점수 64(절정 초입 = rank 21) 이상이면 운하 수면(y = surfaceY)을 밟고 선다.
//              기력은 천천히 줄고(절정 초입 3.6/초 → 현경 완숙 1.0/초), 0이 되면 가라앉는다.
//              낮은 경지(범인~일류)는 물 충돌에 막히거나, 대시로 스쳐 들어가도 가라앉아 기슭으로 밀려난다.
//  · 힘겨루기: 장력(tension 0..100) · 진행도(progress 0..100). 물고기가 때마다 몸부림(surge) 치고
//              감으면 장력↑·진행↑, 놓으면 장력↓·진행↓. 만년화리·천년자라(requiredRank 21)는
//              경지가 모자라면(overwhelm) 장력이 몇 배로 치솟아 진행이 쌓이기 전에 줄이 끊어진다.
//              절정 초입(21) 이상이면 손맛(장력이 높거나 몸부림칠 때 놓기)으로 안정 제압할 수 있다.
//
// 상태 모양 (S.fishing, 런타임 — 세이브 제외):
//   { seed, rngSeq, seq, active, phase:"idle|casting|waiting|bite|reeling|caught|snapped|escaped",
//     phaseT, spot:"bank|vortex", species, waitDur, biteWindow, tension, progress, reelT, escapeT, surge,
//     reelTapT, anglerRank, anglerTitle, condition, caught, snapCount, escapeCount,
//     lastOutcome:{species,reason,tension,progress,sec}, lastCatch:{species,seq,weight,at}, debugHold }

import { continuousRank, realmFromScore } from "./realm.js?v=202612310900";

export const FISHING_HUBS = ["hangzhou"];

/** 항주 낚시 파일럿 옵트인 거점인가. */
export function isFishingHub(hubId) {
  return FISHING_HUBS.includes(hubId);
}

// ---------- 항주 운하 서쪽 어부 나루터 기하 (월드 좌표) ----------
// 운하: x 246.4(서쪽 기슭) ~ 268.8(동쪽 기슭), 중심 x 257.6, 수면 y 0.06, 물 충돌체 top 0.55.
// 잔교: 서쪽 기슭 가장자리(x 243.7, 돌길 끝)에서 경사판으로 0.5m 올라 물 위로 5.3m 뻗는다.
//       상판 윗면 0.5m 는 물 충돌체 top(0.55) - STEP_TOLERANCE(0.12) = 0.43m 위 → 물에 밀리지 않고 선다.
//       기존 hz_fisher(240.8, -100.8, wr 7)와는 2.9m, lantern(238,-86.8)·boat(257.6,-123.2)와는 멀다.
export const HZ_FISHING = {
  hubId: "hangzhou",
  surfaceY: 0.06,
  canal: { westX: 246.4, eastX: 268.8, centerX: 257.6 },
  // 물 위를 밟지 못하는 자가 물에 들어가면 이 기슭 좌표로 밀려난다 (물 충돌체 반경 0.42 + 여유)
  bankStand: { westX: 245.82, eastX: 269.36 },
  pier: {
    z: -100.8,
    width: 2.6,
    rampX0: 243.7, rampX1: 244.9, rampH: 0.5,
    deckX0: 244.9, deckX1: 250.2, deckTop: 0.5,
    lanternX: 249.8, lanternZ: -100.8, lanternGapZ: 1.04,
  },
  station: { x: 248.9, z: -100.8, r: 3.4 },       // 잔교 위 상호작용 지점
  bankZone: { xMin: 242.6, xMax: 246.3, zMin: -112, zMax: -90 }, // 기슭 물가(서쪽)
  bankSpot: { x: 251.6, z: -100.8, r: 1.2 },        // 잔교 앞 일반 수면의 잔물결 포인트
  vortex: { x: 257.6, z: -100.8, r: 5.5, visualR: 2.7 },
  vortexCastRange: 8.2,                              // 소용돌이에 바늘을 던질 수 있는 물 위 최대 거리
  castDist: 4.4,                                     // 낚싯대를 던져 찌가 떨어지는 거리 (m)
  castCheckAngle: 0.7,
  npcFisher: { x: 240.8, z: -100.8, wanderRadius: 7 },
  enterRadius: 11.5,                                 // 소용돌이 반경권에서 낚시를 시작/유지하는 거리
};

// ---------- 어종 ----------
// pull: 감을 때 초당 장력 압박 · progressRate: 감을 때 초당 진행도 · requiredRank: 힘겨루기 경지 문턱
// (requiredRank 21 = 절정 초입 / 경공 점수 64). 일반 물고기는 1(누구나).
export const FISH_SPECIES = {
  fish_crucian: {
    id: "fish_crucian", name: "붕어", hanja: "", icon: "🐟", tier: "common", spot: ["bank"],
    pull: 22, progressRate: 16, requiredRank: 1, patienceSec: 18,
    wait: [1.3, 2.8], biteWindow: 1.6, weight: [0.3, 1.6], price: 10,
    note: "운하 잔교 앞에서 누구나 손맛으로 낚는다",
  },
  fish_carp: {
    id: "fish_carp", name: "비단잉어", hanja: "", icon: "🎏", tier: "common", spot: ["bank"],
    pull: 40, progressRate: 15, requiredRank: 1, patienceSec: 22,
    wait: [1.6, 3.4], biteWindow: 1.55, weight: [1.0, 3.6], price: 28,
    note: "몸부림이 세다 — 장력이 높을 때 잠시 감기를 놓아야 한다",
  },
  fish_silver_carp: {
    id: "fish_silver_carp", name: "은잉어", hanja: "", icon: "✨", tier: "rare", spot: ["bank"],
    pull: 36, progressRate: 16, requiredRank: 1, patienceSec: 24,
    wait: [2.0, 3.8], biteWindow: 1.5, weight: [0.8, 2.4], price: 45,
    note: "아주 드물게 기슭 물결에 오르는 은빛 잉어",
  },
  fish_spirit_carp: {
    id: "fish_spirit_carp", name: "만년화리", hanja: "萬年花鯉", icon: "🌺", tier: "spirit", spot: ["vortex"],
    pull: 46, progressRate: 16, requiredRank: 21, patienceSec: 26,
    wait: [2.2, 4.2], biteWindow: 1.4, weight: [2.0, 6.5], price: 240,
    note: "만 년을 살았다는 금빛·붉은 꽃잎 잉어 — 절정 이상 경지의 내공·경공이 있어야 장력을 이긴다",
  },
  fish_spirit_turtle: {
    id: "fish_spirit_turtle", name: "천년자라", hanja: "千年鱉", icon: "🐢", tier: "spirit", spot: ["vortex"],
    pull: 54, progressRate: 14, requiredRank: 21, patienceSec: 28,
    wait: [2.6, 4.6], biteWindow: 1.35, weight: [4.0, 12.0], price: 300,
    note: "천 년 묵은 영물 자라 — 더 무겁고 더 오래 버틴다",
  },
};
export const FISH_SPECIES_IDS = Object.keys(FISH_SPECIES);
export function fishById(id) { return FISH_SPECIES[id] || null; }

/** 화면·기록에 쓰는 어종 이름 (한자 병기). */
export function fishDisplayName(id) {
  const f = FISH_SPECIES[id];
  if (!f) return "";
  return f.hanja ? `${f.name}(${f.hanja})` : f.name;
}

// ---------- 포인트(스팟) ----------
// bank: 붕어·비단잉어 중심, 아주 드물게 은잉어·영물.
// vortex: 만년화리·천년자라만 — 물 위로 걸어가(답수무흔) 소용돌이 곁에서 던져야 닿는다.
export const FISHING_SPOTS = {
  bank: {
    id: "bank", name: "기슭 물가", label: "잔교 앞 물결",
    weights: { fish_crucian: 62, fish_carp: 27, fish_silver_carp: 7, fish_spirit_carp: 2.6, fish_spirit_turtle: 1.4 },
  },
  vortex: {
    id: "vortex", name: "금빛 영물 소용돌이", label: "운하 한가운데 소용돌이",
    weights: { fish_spirit_carp: 70, fish_spirit_turtle: 30 },
  },
};

// ---------- 시간·날씨 (약초밭 herbCondition 과 같은 리듬) ----------
export const FISH_CONDITION = {
  dawnStart: 4 * 60,        // 04:00
  dawnEnd: 7 * 60 + 30,     // 07:30
  dampWindowMin: 45,        // 비가 그친 뒤 45분(게임 시간)
  spiritDawnMul: 2.6,       // 새벽 영물 확률 배수
  spiritDampMul: 2.4,       // 비 오는 중 / 비 온 직후
  spiritDawnDampMul: 3.8,   // 새벽 + 빗기운
  biteSpeedDawn: 0.78,      // 입질까지 걸리는 시간 배수 (작을수록 빠름)
  biteSpeedDamp: 0.76,
  biteSpeedBoth: 0.62,
};

export function fishingCondition(gameMin, weatherKind = "clear", lastRainGameMin = null) {
  const gm = Number.isFinite(Number(gameMin)) ? Number(gameMin) : 0;
  const dayMin = ((gm % 1440) + 1440) % 1440;
  const dawn = dayMin >= FISH_CONDITION.dawnStart && dayMin < FISH_CONDITION.dawnEnd;
  const raining = weatherKind === "rain" || weatherKind === "storm";
  const sinceRain = lastRainGameMin == null ? Infinity : gm - Number(lastRainGameMin);
  const damp = raining || (sinceRain >= 0 && sinceRain <= FISH_CONDITION.dampWindowMin);
  const spiritMul = dawn && damp ? FISH_CONDITION.spiritDawnDampMul
    : dawn ? FISH_CONDITION.spiritDawnMul
      : damp ? FISH_CONDITION.spiritDampMul : 1;
  const biteSpeedMul = dawn && damp ? FISH_CONDITION.biteSpeedBoth
    : dawn ? FISH_CONDITION.biteSpeedDawn
      : damp ? FISH_CONDITION.biteSpeedDamp : 1;
  const banner = dawn && damp ? "🌅 새벽 빗기운 — 영물이 물결을 탄다!"
    : dawn ? "🌅 새벽 물때 — 영물이 오른다!"
      : damp ? "🌧 비 직후 물때 — 영물이 오른다!" : "";
  return { dawn, damp, raining, spiritMul, biteSpeedMul, banner };
}

/** 스팟·기운에 따른 어종 가중치 (영물 가중치에만 spiritMul 적용). */
export function speciesWeightsForSpot(spotId, cond) {
  const spot = FISHING_SPOTS[spotId] || FISHING_SPOTS.bank;
  const mul = cond && Number.isFinite(cond.spiritMul) ? cond.spiritMul : 1;
  return Object.entries(spot.weights).map(([id, w]) => ({
    id, weight: FISH_SPECIES[id].tier === "spirit" ? w * mul : w,
  }));
}

/** 0..1 결정적 굴림 → 어종 id. */
export function pickSpecies(spotId, cond, roll) {
  const list = speciesWeightsForSpot(spotId, cond);
  const total = list.reduce((a, b) => a + b.weight, 0);
  let r = Math.min(1 - 1e-9, Math.max(0, Number.isFinite(roll) ? roll : 0)) * total;
  for (const e of list) { r -= e.weight; if (r < 0) return e.id; }
  return list[list.length - 1].id;
}

/** 이 스팟·기운에서 영물이 걸릴 확률 (0..1). */
export function spiritShare(spotId, cond) {
  const list = speciesWeightsForSpot(spotId, cond);
  const total = list.reduce((a, b) => a + b.weight, 0);
  const sp = list.filter((e) => FISH_SPECIES[e.id].tier === "spirit").reduce((a, b) => a + b.weight, 0);
  return total > 0 ? sp / total : 0;
}

// ---------- 답수무흔(踏水無痕) ----------
// 경공 축 점수 64 = 절정 초입(rank 21). 그 이상이면 항주 운하 수면을 밟고 선다.
export const WATER_WALK = {
  minRank: 21,
  minScore: 64,
  drainTop: 3.6,        // 절정 초입: 초당 기력 소모
  drainMin: 1.0,        // 현경 완숙
  ringStepDist: 0.95,   // 이만큼 걸을 때마다 발밑 연꽃 파문 링
  minEnergy: 0.5,       // 이 아래면 수면을 밟지 못한다
  surfaceEps: 0.08,     // 수면 판정 여유 (m)
};

/** 경공 점수 0..100 → 답수무흔 가능? (절정 초입 = rank 21 = 점수 64 이상) */
export function canWaterWalk(lightnessScore) {
  const s = Number(lightnessScore);
  if (!Number.isFinite(s)) return false;
  return realmFromScore(s).rank >= WATER_WALK.minRank;
}

/** 수면을 밟고 서 있는 동안의 초당 기력 소모 (경지가 오를수록 줄어든다). 못 밟으면 0. */
export function waterWalkDrainPerSec(lightnessScore) {
  if (!canWaterWalk(lightnessScore)) return 0;
  const cont = continuousRank(lightnessScore);
  const span = 36 - WATER_WALK.minRank;
  const k = Math.max(0, Math.min(1, (cont - WATER_WALK.minRank) / span));
  return Math.round((WATER_WALK.drainTop - (WATER_WALK.drainTop - WATER_WALK.drainMin) * k) * 100) / 100;
}

export function waterWalkInfo(lightnessScore) {
  const realm = realmFromScore(Number.isFinite(Number(lightnessScore)) ? Number(lightnessScore) : 0);
  const can = realm.rank >= WATER_WALK.minRank;
  return {
    canWalk: can, rank: realm.rank, title: realm.title,
    drainPerSec: waterWalkDrainPerSec(lightnessScore),
    need: can ? "" : "절정 초입(絶頂 初入) 이상의 경공 — 답수무흔(踏水無痕)",
  };
}

/** 물에 막혔을 때의 자연스러운 안내 (투명 잠금·팝업 대신 토스트 한 줄). */
export function waterWalkBlockMessage(lightnessScore, energy = 100) {
  const info = waterWalkInfo(lightnessScore);
  if (info.canWalk && Number(energy) <= WATER_WALK.minEnergy)
    return "⚡ 기력이 바닥나 답수무흔을 펼 수 없다 — 기력을 채워야 물 위를 밟는다";
  return "🌊 물 위를 밟고 서기엔 경공이 아직 얕다 — 절정(絶頂) 이상 경공의 답수무흔(踏水無痕)이 필요하다";
}

// ---------- 낚시 경지 (힘겨루기 내공·경공) ----------
/** 내공·경공 중 높은 축의 경지 (절정 초입 = rank 21). */
export function anglerRankFromAxes(axes) {
  const light = realmFromScore(axes && Number.isFinite(axes.lightness) ? axes.lightness : 0);
  const inner = realmFromScore(axes && Number.isFinite(axes.innerQi) ? axes.innerQi : 0);
  const useLight = light.rank >= inner.rank;
  const use = useLight ? light : inner;
  return {
    rank: use.rank, title: use.title,
    source: useLight ? "lightness" : "innerQi",
    lightnessRank: light.rank, innerQiRank: inner.rank,
  };
}

// ---------- 상태 머신 & 힘겨루기 물리 ----------
export const FISHING_PHASES = ["idle", "casting", "waiting", "bite", "reeling", "caught", "snapped", "escaped"];

export const FISHING_TUNING = {
  castSec: 0.45,            // 던지기 동작
  resultSec: 1.9,           // 결과 표시 뒤 idle 복귀
  tensionMax: 100,
  tensionDecay: 45,         // 감기를 놓을 때 장력 완화 (초당)
  surgePeriod: 1.35,        // 물고기 몸부림 주기 (초)
  surgeFrac: 0.38,          // 주기 중 몸부림 구간 비율
  surgeAmp: 1.5,            // 몸부림 때 추가 장력 압박
  surgeRelease: 0.15,       // 놓고 있어도 몸부림 중에는 장력이 약간 오른다
  calmPull: 0.26,           // 평소 감을 때 장력 압박
  slackEscapeSec: 2.2,      // 줄이 이만큼 늘어져 있으면 바늘을 뱉는다
  progressDecay: 5.5,       // 놓을 때 진행도 감소 (초당)
  lowRankTensionAmp: 2.8,   // 경지 부족 시 장력 상승 배율 (1 + 2.8×overwhelm, overwhelm=(deficit+3)/5)
  lowRankProgressCut: 0.55, // 경지 부족 시 진행도 감소
  masteryTensionCut: 0.35,  // 필요 경지 위로 오를수록 장력 완화
  masteryProgressGain: 0.25, // 필요 경지 위로 오를수록 진행도 상승
  earlyHookPenaltySec: 0.6, // 너무 성급한 챔질: 물고기가 놀라 더 기다려야 한다
  reelTapSec: 0.22,         // 탭 한 번의 감기 지속
};

function round3(v) { return Math.round(v * 1000) / 1000; }
const finiteNum = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 문자열 → 0..1 결정적 해시 (FNV-1a + 섞기). */
export function fishingHash01(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

/** 결정적 난수 한 알 (state.rngSeq 소비). */
function draw(st, salt = "f") {
  st.rngSeq = (st.rngSeq || 0) + 1;
  return fishingHash01(`${st.seed}|${salt}|${st.rngSeq}`);
}

export function createFishingState(opts = {}) {
  const seed = Number.isFinite(opts.seed) ? Math.floor(opts.seed) : 20261231;
  return {
    seed: seed >>> 0, rngSeq: 0, seq: 0,
    active: false, phase: "idle", phaseT: 0,
    spot: null, species: null,
    waitDur: 0, biteWindow: 0,
    tension: 0, progress: 0, reelT: 0, escapeT: 0, surge: 0, reelTapT: 0,
    anglerRank: 1, anglerTitle: "범인 초입",
    condition: null,
    bobberX: 0, bobberZ: 0, originX: 0, originZ: 0,
    caught: 0, snapCount: 0, escapeCount: 0,
    lastOutcome: null, lastCatch: null,
    focusSpecies: null, // 검수·캡처용 어종 고정
    debugHold: false,
  };
}

function cloneState(s) {
  return {
    ...s,
    condition: s.condition ? { ...s.condition } : null,
    lastOutcome: s.lastOutcome ? { ...s.lastOutcome } : null,
    lastCatch: s.lastCatch ? { ...s.lastCatch } : null,
  };
}

/** 물고기 몸부림(0..1): reelT 주기의 surgeFrac 구간에서 부드럽게 솟았다 잦아든다. */
export function fishingSurge(reelT) {
  const T = FISHING_TUNING;
  const ph = (((reelT || 0) % T.surgePeriod) + T.surgePeriod) % T.surgePeriod / T.surgePeriod;
  if (ph >= T.surgeFrac) return 0;
  const s = Math.sin(Math.PI * (ph / T.surgeFrac));
  return s * s;
}

/**
 * 어종 저항력 vs 플레이어 경지(angle rank) → 배율.
 * 절정 초입(21) 미만이면 overwhelm>0: 장력이 급등하고 진행도가 깎인다.
 * 경지가 높을수록(mastery) 장력은 완화되고 진행도는 빨라진다.
 */
export function rankFactors(fish, anglerRank) {
  const T = FISHING_TUNING;
  const r = Math.max(1, Math.floor(Number.isFinite(anglerRank) ? anglerRank : 1));
  const need = fish && fish.requiredRank ? fish.requiredRank : 1;
  const deficit = Math.max(0, need - r);
  const overwhelm = deficit <= 0 ? 0 : Math.min(1, (deficit + 3) / 5);
  const mastery = clamp01((r - need) / 15);
  return {
    deficit, overwhelm: Math.round(overwhelm * 1000) / 1000,
    mastery: Math.round(mastery * 1000) / 1000,
    tensionMul: (1 + T.lowRankTensionAmp * overwhelm) * (1 - T.masteryTensionCut * mastery),
    progressMul: (1 - T.lowRankProgressCut * overwhelm) * (1 + T.masteryProgressGain * mastery),
  };
}

/** 찌가 떨어질 자리 (플레이어 앞 dir 방향으로 dist). */
export function castBobber(fromX, fromZ, dirX, dirZ, dist = HZ_FISHING.castDist) {
  const len = Math.hypot(dirX, dirZ) || 1;
  return { x: fromX + (dirX / len) * dist, z: fromZ + (dirZ / len) * dist };
}

/**
 * 찌가 떨어지는 좌표가 어느 포인트인가.
 * onWater = 던지는 사람이 수면 위(답수무흔)에 서 있는가. 잔교 끝에서 아무리 멀리 던져도
 * 물 위에 서 있지 않으면 bank(일반 물결)다 — 소용돌이 영물은 물 위로 걸어가야 닿는다.
 */
export function castSpotFor(bobber, opts = {}) {
  const v = HZ_FISHING.vortex;
  const db = Math.hypot(bobber.x - v.x, bobber.z - v.z);
  const pd = finiteNum(opts.playerDistToVortex, Infinity);
  const vortex = !!opts.onWater && db <= v.r && pd <= HZ_FISHING.vortexCastRange;
  return { spot: vortex ? "vortex" : "bank", distToVortex: Math.round(db * 100) / 100 };
}

/** 어종·굴림 → 무게(근) 표기값. */
export function fishWeight(fish, roll) {
  const range = fish && Array.isArray(fish.weight) ? fish.weight : [1, 1];
  const w = range[0] + (range[1] - range[0]) * clamp01(roll);
  return Math.round(w * 10) / 10;
}

/** 낚시 시작(던지기). 원본 불변. ctx: { spot, gameMin, weatherKind, lastRainGameMin, anglerRank, anglerTitle, bobberX, bobberZ, originX, originZ, forceSpecies } */
export function startFishing(state, ctx = {}) {
  const base = state ? cloneState(state) : createFishingState();
  const st = cloneState(base);
  const spot = FISHING_SPOTS[ctx.spot] ? ctx.spot : "bank";
  const cond = fishingCondition(ctx.gameMin ?? 0, ctx.weatherKind || "clear", ctx.lastRainGameMin ?? null);
  st.rngSeq = (st.rngSeq || 0) + 1;
  st.seq = (st.seq || 0) + 1;
  const forced = ctx.forceSpecies || st.focusSpecies;
  const speciesId = forced && FISH_SPECIES[forced] ? forced : pickSpecies(spot, cond, draw(st, "species"));
  const fish = FISH_SPECIES[speciesId];
  st.active = true; st.phase = "casting"; st.phaseT = 0;
  st.spot = spot; st.species = speciesId;
  st.waitDur = round3((fish.wait[0] + draw(st, "wait") * (fish.wait[1] - fish.wait[0])) * cond.biteSpeedMul);
  st.biteWindow = fish.biteWindow;
  st.tension = 0; st.progress = 0; st.reelT = 0; st.escapeT = 0; st.surge = 0; st.reelTapT = 0;
  st.condition = cond;
  st.anglerRank = Math.max(1, Math.floor(finiteNum(ctx.anglerRank, 1)));
  st.anglerTitle = ctx.anglerTitle || st.anglerTitle || "범인 초입";
  st.bobberX = finiteNum(ctx.bobberX, st.bobberX);
  st.bobberZ = finiteNum(ctx.bobberZ, st.bobberZ);
  st.originX = finiteNum(ctx.originX, st.originX);
  st.originZ = finiteNum(ctx.originZ, st.originZ);
  st.lastOutcome = null;
  return st;
}

/** 챔질(상호작용·챔질 버튼). 원본 불변. */
export function fishingHook(state) {
  const src = state || createFishingState();
  const st = cloneState(src);
  if (!st.active) return { state: st, event: null };
  const T = FISHING_TUNING;
  if (st.phase === "bite") {
    st.phase = "reeling"; st.phaseT = 0;
    st.tension = 14; st.progress = 0; st.reelT = 0; st.escapeT = 0; st.surge = 0; st.reelTapT = 0;
    return { state: st, event: { type: "hooked", species: st.species } };
  }
  if (st.phase === "waiting") {
    // 너무 성급한 챔질 — 물고기가 놀라 조금 더 기다려야 한다
    st.waitDur = round3(finiteNum(st.waitDur) + T.earlyHookPenaltySec);
    return { state: st, event: { type: "early", species: st.species } };
  }
  if (st.phase === "reeling") {
    st.reelTapT = Math.max(finiteNum(st.reelTapT), T.reelTapSec);
    return { state: st, event: { type: "reelTap", species: st.species } };
  }
  return { state: st, event: null };
}

/** 감기 탭 (공격 버튼·감기 버튼 짧은 누름). */
export function fishingReelTap(state) {
  const src = state || createFishingState();
  const st = cloneState(src);
  if (st.active && st.phase === "reeling")
    st.reelTapT = Math.max(finiteNum(st.reelTapT), FISHING_TUNING.reelTapSec);
  return st;
}

/** 낚시 중단(놓기 버튼·자리 이탈). 원본 불변. */
export function fishingCancel(state) {
  const src = state || createFishingState();
  const st = cloneState(src);
  if (!st.active) return { state: st, event: null };
  const species = st.species;
  st.active = false; st.phase = "idle"; st.phaseT = 0; st.species = null;
  st.tension = 0; st.progress = 0; st.reelT = 0; st.escapeT = 0; st.surge = 0; st.reelTapT = 0;
  return { state: st, event: { type: "cancelled", species } };
}

/**
 * 한 틱 전진 (순수 — 원본 불변).
 * ctx: { reelHeld: boolean(감기 홀드 또는 탭), gameMin }
 * 반환: { state, events }
 */
export function stepFishing(state, dt, ctx = {}) {
  const events = [];
  const d = finiteNum(dt);
  const src = state || createFishingState();
  if (!src.active || d <= 0 || src.debugHold) return { state: src, events };
  const st = cloneState(src);
  const T = FISHING_TUNING;
  st.phaseT = finiteNum(st.phaseT) + d;
  const fish = FISH_SPECIES[st.species] || FISH_SPECIES.fish_crucian;

  if (st.phase === "casting") {
    if (st.phaseT >= T.castSec) {
      st.phase = "waiting"; st.phaseT = 0;
      events.push({ type: "waiting", species: st.species, spot: st.spot, waitDur: st.waitDur });
    }
  } else if (st.phase === "waiting") {
    if (st.phaseT >= st.waitDur) {
      st.phase = "bite"; st.phaseT = 0;
      events.push({ type: "bite", species: st.species, spot: st.spot, window: st.biteWindow });
    }
  } else if (st.phase === "bite") {
    if (st.phaseT >= st.biteWindow) {
      st.phase = "escaped"; st.phaseT = 0;
      st.escapeCount = Math.floor(finiteNum(st.escapeCount)) + 1;
      st.lastOutcome = { species: st.species, reason: "timeout", tension: 0, progress: 0, sec: 0 };
      events.push({ type: "escaped", species: st.species, reason: "timeout" });
    }
  } else if (st.phase === "reeling") {
    const hold = !!ctx.reelHeld || finiteNum(st.reelTapT) > 0;
    if (finiteNum(st.reelTapT) > 0) st.reelTapT = Math.max(0, st.reelTapT - d);
    st.reelT = finiteNum(st.reelT) + d;
    const surge = fishingSurge(st.reelT);
    st.surge = round3(surge);
    const rf = rankFactors(fish, st.anglerRank);
    let dT;
    if (hold) {
      dT = fish.pull * (T.calmPull + T.surgeAmp * surge) * rf.tensionMul;
      st.progress = Math.min(100, finiteNum(st.progress) + fish.progressRate * rf.progressMul * d);
    } else {
      dT = fish.pull * T.surgeRelease * surge * rf.tensionMul - T.tensionDecay;
      st.progress = Math.max(0, finiteNum(st.progress) - T.progressDecay * (0.6 + 0.9 * surge) * d);
    }
    st.tension = Math.max(0, Math.min(T.tensionMax, finiteNum(st.tension) + dT * d));
    if (st.tension <= 1 && !hold) st.escapeT = finiteNum(st.escapeT) + d;
    else st.escapeT = Math.max(0, finiteNum(st.escapeT) - d * 2);

    if (st.progress >= 100) {
      st.phase = "caught"; st.phaseT = 0;
      st.caught = Math.floor(finiteNum(st.caught)) + 1;
      st.lastOutcome = { species: st.species, reason: "caught", tension: Math.round(st.tension), progress: 100,
        sec: Math.round(st.reelT * 10) / 10 };
      st.lastCatch = { species: st.species, seq: st.seq, at: finiteNum(ctx.gameMin), weight: fishWeight(fish, draw(st, "weight")) };
      events.push({ type: "caught", species: st.species, weight: st.lastCatch.weight });
    } else if (st.tension >= T.tensionMax || st.reelT >= (fish.patienceSec || 24)) {
      // 장력 100% 또는 오래 끌다 낚싯줄이 버티지 못했다 (경지가 모자라면 진행이 쌓이지 않고 버티기만 하게 된다)
      const exhausted = st.tension < T.tensionMax;
      st.phase = "snapped"; st.phaseT = 0;
      st.snapCount = Math.floor(finiteNum(st.snapCount)) + 1;
      st.lastOutcome = { species: st.species, reason: "snapped", cause: exhausted ? "exhausted" : "tension",
        tension: Math.round(st.tension), progress: Math.round(st.progress),
        sec: Math.round(st.reelT * 10) / 10 };
      events.push({ type: "snapped", species: st.species, cause: st.lastOutcome.cause });
    } else if (st.escapeT >= T.slackEscapeSec) {
      st.phase = "escaped"; st.phaseT = 0;
      st.escapeCount = Math.floor(finiteNum(st.escapeCount)) + 1;
      st.lastOutcome = { species: st.species, reason: "slack", tension: Math.round(st.tension), progress: Math.round(st.progress),
        sec: Math.round(st.reelT * 10) / 10 };
      events.push({ type: "escaped", species: st.species, reason: "slack" });
    }
  } else if (st.phase === "caught" || st.phase === "snapped" || st.phase === "escaped") {
    if (st.phaseT >= T.resultSec) {
      st.active = false; st.phase = "idle"; st.phaseT = 0; st.species = null;
    }
  }
  return { state: st, events };
}

// ---------- HUD 모델 ----------
/** 미니 HUD 필(`#fishPill`) 문구·바 모델 (순수). 진행 중이 아니면 null. */
export function fishingHudModel(state) {
  if (!state || !state.active) return null;
  const fish = FISH_SPECIES[state.species] || null;
  const name = fishDisplayName(state.species);
  const spot = FISHING_SPOTS[state.spot] || FISHING_SPOTS.bank;
  const phase = state.phase;
  const tensionPct = Math.max(0, Math.min(100, Math.round(finiteNum(state.tension))));
  const progressPct = Math.max(0, Math.min(100, Math.round(finiteNum(state.progress))));
  const cond = state.condition || null;
  let text = "", hint = "", hook = false, reel = false, bars = false;
  if (phase === "casting") {
    text = "🎣 낚싯대를 던지는 중…";
  } else if (phase === "waiting") {
    text = `🎣 입질을 기다리는 중… (${spot.label}${cond && cond.banner ? ` · ${cond.banner}` : ""})`;
    hint = "찌가 꿀렁이며 입질이 온다 — 챔질(E · 챔질!)";
  } else if (phase === "bite") {
    text = "❗ 입질! 지금 챔질하라!";
    hint = "E · 상호작용 · [챔질!]";
    hook = true;
  } else if (phase === "reeling") {
    text = `🎣 ${name} 힘겨루기 · 장력 ${tensionPct}% · 진행 ${progressPct}%`;
    hint = "감기(F·공격 홀드 / [감기]) — 장력이 100%에 닿으면 줄이 끊어진다";
    reel = true; bars = true;
  } else if (phase === "caught") {
    const w = state.lastCatch && Number.isFinite(state.lastCatch.weight) ? ` · ${state.lastCatch.weight}근` : "";
    text = `🏆 월척! ${name}${w}`;
  } else if (phase === "snapped") {
    text = `💥 장력 한계 — 낚싯줄이 끊어졌다! ${name}`;
  } else if (phase === "escaped") {
    const reason = state.lastOutcome && state.lastOutcome.reason;
    text = reason === "timeout" ? `💧 입질을 놓쳤다 — ${name}이(가) 미끼만 물고 달아났다`
      : reason === "slack" ? `💧 줄이 늘어져 ${name}이(가) 바늘을 뱉었다`
        : `💧 ${name}을(를) 놓쳤다`;
  } else {
    text = "🎣 낚시";
  }
  return {
    phase, text, hint, hook, reel, bars,
    tensionPct, progressPct, species: state.species, fishName: name,
    spotId: state.spot, spotName: spot.name, spotLabel: spot.label,
    danger: tensionPct >= 75, spirit: !!(fish && fish.tier === "spirit"),
  };
}

/** 결과 요약(토스트·기록용 문구 조각). */
export function fishingOutcomeLine(speciesId, reason) {
  const f = FISH_SPECIES[speciesId];
  const name = fishDisplayName(speciesId);
  if (!f) return "";
  if (reason === "caught") {
    if (f.tier === "spirit") return `✨ 영물 ${name} — ${f.note}`;
    return `${f.name} — ${f.note}`;
  }
  if (reason === "snapped") {
    if (f.requiredRank > 1) return `${name}은(는) 장력이 몇 배로 치솟는다 — 절정(絶頂) 이상의 내공·경공으로 답수무흔·장력 제압이 필요하다`;
    return `${name}의 몸부림에 줄이 터졌다 — 장력이 높을 때 감기를 잠시 놓아라`;
  }
  if (reason === "timeout") return "찌가 꿀렁일 때 챔질(E · 챔질!)을 늦추지 마라";
  if (reason === "slack") return "감기를 놓은 채 너무 오래 두었다 — 줄이 늘어지면 바늘을 뱉는다";
  return "";
}
