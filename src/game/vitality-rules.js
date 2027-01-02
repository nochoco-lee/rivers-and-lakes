// vitality-rules.js — 체력·기력·내공·피로도 순수 규칙 (로드맵 24절, 2027-01-02)
// THREE·S·DOM 없음 → 노드 테스트(tests/vitality-qi-fatigue.test.ts)가 직접 검증한다.
//
// 사용자 확정 [#9043]·[#9085]·[#9098]:
//   "hp 가 빨리회복되는것같은데 회복속도를 낮추거나, 먹거나 쉬는 행위로만 회복이 되게하면 어떨까?
//    그리고 내공도 빨리 회복되어서 운기조식을 할 이유가 없는데 … 경공은 내공이랑 분리할까?
//    그리고 피로도 시스템을 따로 도입해서 객잔 휴식 같은걸 좀 활용하게할까?"
//   "경공은 기력 외에 내공도 아주 조금은 소모하게하자 아예 안쓰는건 좀 이상하네"
//
// 설계 한 줄 요약:
//  · 세 통 — HP(체력) · 기력(energy: 경공 주 소모, 빠른 자동 회복) · 내공(qi: 무공 초식·운기조식).
//  · HP 자연 회복은 아주 느리게(배부름 0.05/초 · 피난처 0.08/초 · 운기조식 3.0/초).
//    먹기·금창약·객잔/민가 휴식·운기조식만이 의미 있는 회복이다.
//  · 내공은 평상시 0.45/초로 더디게 차고, 운기조식 중에는 11/초(+실내 보너스)로 빠르게 찬다.
//  · 경공은 기력 주 소모 + 내공 소량(풀 대시 1.8 · 벽차기 1.0 · 답수무흔 1.0/초).
//    내공이 0이어도 걷기·달리기·도약·경공(88% 속도)은 절대 막히지 않는다.
//    답수무흔(수면 밟기)만 풀린다 — 물은 헤엄쳐 건널 수 있으므로 갇히지 않는다.
//  · 피로도(0~100): 이동·경공·전투·야간 활동으로 누적. 단계별로 HP·내공 유효 상한이
//    100% / 90% / 80% / 70% 로 줄어든다(별도 4번째 막대 없이 HP·내공 바 끝 어두운 잠금 영역).
//    객잔 객실·사문 숙소·민가의 숙면으로 0 이 되고, 6게임시간 '숙면' 버프가 붙는다.

const num = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

// ---------- 체력(HP) 자연 회복 (초당) ----------
// 로드맵 24절 이전: 배부름 0.8 · 피난처 0.35 · 운기조식 3.5 → 가만히 서서 만피가 됐다.
export const HP_REGEN = {
  satiated: 0.05,  // 배부름 상태 자연 회복 (0.8 → 0.05, 16배↓ · 사실상 전투 후 자연 만피 없음)
  shelter: 0.08,   // 비·눈 피난처 온기 (0.35 → 0.08)
  meditate: 3.0,   // 운기조식 (3.5 → 3.0, 여전히 의미 있는 회복)
};
export const SATIETY_MAX_HP_BONUS = 20; // 배부름 최대 체력 +20 (기존 buyMeal 미러)

// ---------- 내공(qi) ----------
export const QI_MAX_BASE = 100;
export const QI_REGEN = {
  natural: 0.45,              // 평상시 자동 회복 (초당) — 더디다. 운기조식이 필요한 이유.
  meditate: 11,               // 운기조식 중 회복 (초당) — 시원하게 빠르다
  shelteredMeditateMult: 1.08, // 실내·안전처 운기조식 소폭 보너스
  bonusNaturalScale: 0.35,    // 내공 계열 무공(energyRegen) 보너스가 평상시 회복에 붙는 비율
  bonusMeditateScale: 1.0,    // 운기조식 중에는 보너스 그대로
  sleepBuffMult: 1.25,        // 숙면 버프 중 내공 자연 회복 +25%
};
export const QI_MAX_PER_REGEN = 5; // 내공 회복 보너스 1.0 → 최대 내공 +5 (런타임 계산, 무공 데이터 스키마 불변)

// ---------- 경공의 내공 소량 소모 + 내공 0 안전망 ----------
export const LIGHTNESS_QI = {
  dash: 1.8,                   // 풀 경공 한 번(DASH_DURATION 0.45초) 내공 소모 — 짧게 떼면 쓴 만큼만
  wallKick: 1.0,               // 벽차기 1회
  waterWalkPerSec: 1.0,        // 답수무흔(수면 밟기) 유지 초당
  dashEmptySpeedFactor: 0.88,  // 내공 0이어도 경공은 88% 속도로 계속 (기력이 있으면 절대 막히지 않는다)
};

// ---------- 피로도(fatigue 0~100) ----------
export const FATIGUE = {
  max: 100,
  // 단계별 유효 상한 배율 (HP·내공 공통). 30 미만 100% / 30~59 90% / 60~84 80% / 85+ 70%
  tiers: [
    { min: 0, scale: 1 },
    { min: 30, scale: 0.9 },
    { min: 60, scale: 0.8 },
    { min: 85, scale: 0.7 },
  ],
  badgeMin: 30,        // HUD '피로' 배지 표시 문턱
  movePerSec: 0.05,    // 도보·달리기 이동 중 (초당, 실제 시간)
  dashPerSec: 0.9,     // 경공 대시 중 추가 (초당)
  nightPerSec: 0.05,   // 밤(22:00~05:00) 활동 중 추가 (초당)
  hitTaken: 1.2,       // 피격 1회
  strike: 0.25,        // 내 타격 1회 적중
  technique: 1.0,      // 초식·절기 시전 1회 (방어·경공 초식 포함)
  nightStartHour: 22,
  nightEndHour: 5,
};
// 가벼운 휴식(숙면이 아닌 것)은 피로를 일부만 덜어 낸다 — 숙박의 가치를 남긴다
export const FATIGUE_RELIEF = {
  tea: 20,             // 다방·차 휴식 (courtyard teaRestPlan)
  meditationRoom: 25,  // 길가 객잔 운기조식 방 (2시간)
};
// 숙면(객잔 객실 침상 · 사문 숙소 · 길가 객잔 숙박 · 민가 단잠/허깐 휴식)
export const SLEEP_BUFF = {
  minutes: 360,        // 게임 시간 6시간 지속
  fatigueScale: 0.5,   // 버프 중 피로 누적 절반
  qiRegenMult: 1.25,   // 버프 중 내공 자연 회복 +25% (QI_REGEN.sleepBuffMult 미러)
};

// ---------- 기본 계산 ----------
export function clampFatigue(v) { return Math.max(0, Math.min(FATIGUE.max, num(v, 0))); }

/** 피로도 → 유효 상한 배율 (1 / 0.9 / 0.8 / 0.7). */
export function fatigueScale(fatigue) {
  const f = clampFatigue(fatigue);
  let scale = 1;
  for (const t of FATIGUE.tiers) if (f >= t.min) scale = t.scale;
  return scale;
}
/** 피로도 → 상한 퍼센트 (100/90/80/70) — HUD·안내 문구용. */
export const fatigueCapPercent = (fatigue) => Math.round(fatigueScale(fatigue) * 100);
/** '피로' 배지 문턱 이상인가. */
export const isFatigued = (fatigue) => clampFatigue(fatigue) >= FATIGUE.badgeMin;

export function isRestBuffActive(restBuffUntil, gameMin) {
  return num(restBuffUntil, 0) > num(gameMin, 0);
}
export function restBuffRemainingMin(restBuffUntil, gameMin) {
  return Math.max(0, Math.ceil(num(restBuffUntil, 0) - num(gameMin, 0)));
}

/** 유효 최대 체력 = (기본 maxHp + 배부름 20) × 피로 상한 배율. */
export function effMaxHpFor({ maxHp, satiated = false, fatigue = 0 } = {}) {
  const base = Math.max(1, num(maxHp, 100)) + (satiated ? SATIETY_MAX_HP_BONUS : 0);
  return Math.max(1, Math.round(base * fatigueScale(fatigue)));
}
/** 유효 최대 내공 = maxQi × 피로 상한 배율. */
export function effMaxQiFor({ maxQi, fatigue = 0 } = {}) {
  const base = Math.max(1, num(maxQi, QI_MAX_BASE));
  return Math.max(1, Math.round(base * fatigueScale(fatigue)));
}
/** 내공 계열 무공의 회복 보너스 합 → 최대 내공 (100 + bonus×5). */
export function qiMaxFromRegen(regenBonus) {
  return QI_MAX_BASE + Math.round(Math.max(0, num(regenBonus, 0)) * QI_MAX_PER_REGEN);
}

// ---------- 초당 회복 ----------
/** 초당 HP 자연 회복. 노출(비·눈)·행동불능이면 0. (노출 피해 자체는 weather.js가 따로 준다) */
export function hpRegenPerSec({ meditating = false, satiated = false, sheltering = false, exposed = false, downed = false } = {}) {
  if (exposed || downed) return 0;
  if (meditating) return HP_REGEN.meditate + (sheltering ? HP_REGEN.shelter : 0);
  return (satiated ? HP_REGEN.satiated : 0) + (sheltering ? HP_REGEN.shelter : 0);
}
/**
 * 초당 내공 회복. 평상시 0.45(+보너스×0.35), 운기조식 중 11(+보너스) × 실내 1.08.
 * 노출·행동불능·답수무흔 보행 중이면 0. 숙면 버프 중 평상시 회복 ×1.25.
 */
export function qiRegenPerSec({
  meditating = false, exposed = false, downed = false, sheltered = false,
  waterWalking = false, qiRegenBonus = 0, restBuffed = false, frozen = false,
} = {}) {
  if (exposed || downed || waterWalking || frozen) return 0;
  const bonus = Math.max(0, num(qiRegenBonus, 0));
  if (meditating)
    return (QI_REGEN.meditate + bonus * QI_REGEN.bonusMeditateScale) *
      (sheltered ? QI_REGEN.shelteredMeditateMult : 1);
  const rate = QI_REGEN.natural + bonus * QI_REGEN.bonusNaturalScale;
  return restBuffed ? rate * QI_REGEN.sleepBuffMult : rate;
}

// ---------- 경공 내공 ----------
/** 경공 대시 한 틱의 내공 소모 = 풀 대시 1.8 × (dt / DASH_DURATION). 쓴 만큼만. */
export function dashQiTickCost(dt, dashDuration = 0.45) {
  const d = Math.max(0, num(dt, 0)), dur = Math.max(0.001, num(dashDuration, 0.45));
  return LIGHTNESS_QI.dash * Math.min(1, d / dur);
}
/** 내공을 0 아래로 내리지 않고 차감. 내공이 0이어도 경공 자체는 막지 않는다. */
export function spendQi(qi, cost) {
  return Math.max(0, num(qi, 0) - Math.max(0, num(cost, 0)));
}
/** 내공이 바닥났을 때 경공 속도 배율(안전망) — 0이면 0.88, 있으면 1. */
export function dashSpeedFactorForQi(qi) {
  return num(qi, 0) > 0 ? 1 : LIGHTNESS_QI.dashEmptySpeedFactor;
}
/** 답수무흔(수면 밟기) 유지 가능? 내공이 0이면 풀린다 (물은 헤엄쳐 건넌다). */
export const canHoldWaterWalk = (qi) => num(qi, 0) > 0;

// ---------- 피로도 누적·회복 ----------
/** 밤 시간대(22:00~05:00)인가. */
export function isNightHour(gameMin) {
  const inDay = ((Math.floor(num(gameMin, 0)) % 1440) + 1440) % 1440;
  const hour = Math.floor(inDay / 60);
  return hour >= FATIGUE.nightStartHour || hour < FATIGUE.nightEndHour;
}
/** 초당 피로 누적(버프 배율 전). mounted(기마)는 이동·경공 피로 없음. */
export function fatiguePerSec({ moving = false, mounted = false, dashing = false, night = false } = {}) {
  if (mounted) return 0;
  const rate = (moving ? FATIGUE.movePerSec : 0) + (dashing ? FATIGUE.dashPerSec : 0) +
    (night ? FATIGUE.nightPerSec : 0);
  return rate;
}
/** 피로 누적: 숙면 버프 중이면 절반만 쌓인다. 0~100 클램프. */
export function addFatigue(fatigue, amount, { restBuffed = false } = {}) {
  const a = num(amount, 0);
  if (a <= 0) return clampFatigue(fatigue);
  const mult = restBuffed ? SLEEP_BUFF.fatigueScale : 1;
  return clampFatigue(num(fatigue, 0) + a * mult);
}
/** 피로 경감 (차 휴식·운기조식 방 등). 0 아래로 내리지 않는다. */
export function relieveFatigue(fatigue, amount) {
  return clampFatigue(num(fatigue, 0) - Math.max(0, num(amount, 0)));
}

/** 플레이어형 객체에 피로를 더한다 (숙면 버프 반영·클램프). 런타임 편의 헬퍼. */
export function addPlayerFatigue(p, amount, gameMin) {
  if (!p) return 0;
  p.fatigue = addFatigue(p.fatigue, amount,
    { restBuffed: isRestBuffActive(p.restBuffUntil, gameMin) });
  return p.fatigue;
}
/** 플레이어형 객체에 피로 경감을 적용한다. */
export function relievePlayerFatigue(p, amount) {
  if (!p) return 0;
  p.fatigue = relieveFatigue(p.fatigue, amount);
  return p.fatigue;
}
/** 피로 상한이 줄어든 만큼 현재 hp·qi를 유효 상한 안으로 맞춘다. */
export function clampPlayerVitals(p, gameMin) {
  if (!p) return null;
  const satiated = num(gameMin, 0) < num(p.satietyUntil, 0);
  const mh = effMaxHpFor({ maxHp: p.maxHp, satiated, fatigue: p.fatigue });
  const mq = effMaxQiFor({ maxQi: p.maxQi, fatigue: p.fatigue });
  p.hp = Math.max(0, Math.min(num(p.hp, 0), mh));
  p.qi = Math.max(0, Math.min(num(p.qi, QI_MAX_BASE), mq));
  return { effMaxHp: mh, effMaxQi: mq };
}

/**
 * 숙면 결과를 플레이어형 객체에 적용한다 (객잔 객실 침상 · 사문 숙소 · 길가 객잔 숙박 · 민가 단잠).
 *  · 피로 0 → 유효 상한 100% 복구, 체력·내공·기력 가득, 내상·취기 해소
 *  · 배부름 3시간(min satietyMin) + '숙면' 버프(restBuffUntil = gameMin + 6시간)
 * 시간 진행(advanceGameTime)·복수 도래 미루기는 호출자(런타임)가 맡는다.
 */
export function sleepRestorePlayer(p, gameMin, { satietyMin = 180 } = {}) {
  if (!p) return null;
  const now = num(gameMin, 0);
  p.fatigue = 0;
  p.restBuffUntil = now + SLEEP_BUFF.minutes;
  p.satietyUntil = Math.max(num(p.satietyUntil, 0), now + satietyMin);
  p.injuryT = 0;
  p.drunkUntil = 0;
  p.hp = effMaxHpFor({ maxHp: p.maxHp, satiated: now < p.satietyUntil, fatigue: 0 });
  p.maxQi = Math.max(1, Math.round(num(p.maxQi, QI_MAX_BASE)));
  p.qi = p.maxQi;
  p.maxEnergy = Math.max(1, Math.round(num(p.maxEnergy, 100)));
  p.energy = p.maxEnergy;
  return { hp: p.hp, qi: p.qi, energy: p.energy, fatigue: p.fatigue, restBuffUntil: p.restBuffUntil };
}

// ---------- 구버전 세이브 호환 ----------
/**
 * qi / maxQi / fatigue / restBuffUntil 이 없는 구버전 세이브 → 안전한 기본값.
 *  · maxQi 없음 → 100, qi 없음 → maxQi(가득), fatigue 없음 → 0, restBuffUntil 없음 → 0
 *  · 망가진 값(음수·NaN·상한 초과)은 정리한다.
 */
export function sanitizeVitality(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const mq = num(src.maxQi, NaN);
  const maxQi = Number.isFinite(mq) && mq >= 1 ? Math.min(10000, Math.round(mq)) : QI_MAX_BASE;
  const q = num(src.qi, NaN);
  const qi = Number.isFinite(q) ? Math.max(0, Math.min(maxQi, q)) : maxQi;
  const fatigue = clampFatigue(num(src.fatigue, 0));
  const rest = num(src.restBuffUntil, 0);
  const restBuffUntil = rest > 0 ? rest : 0;
  return { qi, maxQi, fatigue, restBuffUntil };
}
