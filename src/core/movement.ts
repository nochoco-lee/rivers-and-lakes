// 모으기(차지) 도약 · 누르는 동안 이어지는 경공 (2026-12-31 사용자 승인 #5068).
// "톡 치면 가볍게 낮은 도약, 길게 누르면 자세를 낮춰 기를 모으고 떼면 슭! 경지 비례 최대 높이"
// "경공은 누르는 즉시 — 짧게 톡 치면 짧은 스텝(기력도 적게), 길게 누르면 기력이 닿는 만큼 활강 질주"
// 여기서는 순수한 곡선·한계만 둔다. 게임 미러: src/game/movement.js (하네스 패리티 검사).
// 렌더링·DOM import 금지.
//
// ⚠️ 최대 한계 보존: 풀차지 계수는 정확히 1.00 캡, 대시 최대 지속은 기존 DASH_DURATION(0.45s)
// 그대로다. 그래서 매화장 24기둥 61.58m 순수 물리 상한이 1mm도 바뀌지 않는다.

// ---------- 모으기 도약 ----------
export const JUMP_CHARGE_TAP_SEC = 0.12;    // 이 시간 이하의 톡 누름 = 가볍게 낮은 도약
export const JUMP_CHARGE_MAX_SEC = 0.55;    // 이 시간 이상 누르면 만충(100%)
export const JUMP_CHARGE_TAP_FACTOR = 0.5;  // 톡 도약 수직 속도 배율 (정점 높이 ≈ 25%)
export const JUMP_CHARGE_MIN_FACTOR = 0.48; // 톡 도약 허용 하한 (문서·검증용)
export const JUMP_CHARGE_MAX_FACTOR = 1;    // 절대 상한 — 풀차지 = 기존 최대 도약 그대로

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const finiteOr0 = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/**
 * 누른 시간(초) → 도약 수직 속도 배율.
 * - holdSec <= 0.12 : 톡 도약 = 0.50 (가볍게 낮은 도약 — 계단·발목 담장을 편하게 넘는다)
 * - 0.12 < holdSec < 0.55 : easeOut 이차 곡선으로 0.50 → 1.00 부드럽게 상승
 * - holdSec >= 0.55 : 1.00 캡 (절대 초과 금지)
 */
export function jumpChargeFactor(holdSec: number): number {
  const t = Math.max(0, finiteOr0(holdSec));
  if (t <= JUMP_CHARGE_TAP_SEC) return JUMP_CHARGE_TAP_FACTOR;
  if (t >= JUMP_CHARGE_MAX_SEC) return JUMP_CHARGE_MAX_FACTOR;
  const k = (t - JUMP_CHARGE_TAP_SEC) / (JUMP_CHARGE_MAX_SEC - JUMP_CHARGE_TAP_SEC);
  const ease = 1 - (1 - k) * (1 - k); // easeOutQuad: 초반에 빠르게 차오르고 만충에서 부드럽게 멎는다
  return JUMP_CHARGE_TAP_FACTOR + (JUMP_CHARGE_MAX_FACTOR - JUMP_CHARGE_TAP_FACTOR) * ease;
}

/** 모으기 게이지 진행률 0..1 (기운 링 · btnLeap 테두리 게이지 · 웅크림 포즈). */
export function jumpChargeProgress(holdSec: number): number {
  const t = Math.max(0, finiteOr0(holdSec));
  return clamp01(t / JUMP_CHARGE_MAX_SEC);
}

/** 만충 도달 여부 (금빛 반짝임·게이지 100% 표시). */
export function isJumpChargeFull(holdSec: number): boolean {
  return finiteOr0(holdSec) >= JUMP_CHARGE_MAX_SEC;
}

/** 예상 정점 높이(m) — 검증용: 풀차지 1.00이 기존 최대(vy0²/2g)와 정확히 같음을 확인한다. */
export function jumpApexHeight(vy0: number, holdSec: number, gravity = 18): number {
  const v = vy0 * jumpChargeFactor(holdSec);
  return (v * v) / (2 * gravity);
}

// ---------- 누르는 동안 이어지는 경공(대시) ----------
// 최대 지속은 기존 DASH_DURATION(0.45s)과 같다 — 더 길어지지 않는다.
export const DASH_HOLD_MAX_SEC = 0.45;   // 최대 대시 지속(기존 DASH_DURATION 미러)
export const DASH_MIN_STEP_SEC = 0.08;   // 누르자마자 떼도 최소 이만큼은 스텝이 나간다
export const DASH_ENERGY_BASE = 18;      // 기존 DASH_COST 미러 (풀홀드 총 소모)

/** 홀드 시간(초) → 실제 대시 지속(초). 최소 스텝~최대 지속 사이로 잘린다. */
export function dashDurationForHold(holdSec: number): number {
  const t = Math.max(0, finiteOr0(holdSec));
  return Math.max(DASH_MIN_STEP_SEC, Math.min(DASH_HOLD_MAX_SEC, t));
}

/** 대시 최소 스텝 비용 (톡 스텝을 낼 수 있는 최소 기력). */
export function dashMinCost(cost = DASH_ENERGY_BASE): number {
  const c = Math.max(0, finiteOr0(cost));
  return Math.max(1, Math.round(c * DASH_MIN_STEP_SEC / DASH_HOLD_MAX_SEC));
}

/** 쓴 시간(초)만큼의 기력 소모 — 매 틱 비례 소모의 총량과 같다 (풀홀드 = cost). */
export function dashEnergyUsed(usedSec: number, cost = DASH_ENERGY_BASE): number {
  const c = Math.max(0, finiteOr0(cost));
  const frac = clamp01(finiteOr0(usedSec) / DASH_HOLD_MAX_SEC);
  return Math.round(c * frac * 100) / 100;
}

/** 한 틱 기력 소모량. dt마다 합치면 풀홀드에 정확히 cost가 된다. */
export function dashEnergyTickCost(cost: number, dt: number): number {
  const c = Math.max(0, finiteOr0(cost));
  const d = Math.max(0, finiteOr0(dt));
  return c * d / DASH_HOLD_MAX_SEC;
}

/**
 * 대시를 이번 틱에도 이어갈지: 누르고 있으면 최대 지속까지, 떼면 최소 스텝을 채운 뒤 종료.
 * 기력이 바닥나거나 쓰러지면 즉시 끝난다.
 */
export function dashShouldContinue(s: {
  held: boolean; usedSec: number; energy: number; downed?: boolean; mounted?: boolean;
}): boolean {
  if (s.downed || s.mounted) return false;
  const energy = typeof s.energy === "number" && Number.isFinite(s.energy) ? s.energy : 0;
  if (energy <= 0) return false;
  const used = Math.max(0, finiteOr0(s.usedSec));
  if (!s.held) return used < DASH_MIN_STEP_SEC;
  return used < DASH_HOLD_MAX_SEC;
}

/** UI 입력 요소에 포커스가 있으면(채팅·입력칸) 모으기·도약을 취소한다. */
export function uiInputFocused(doc?: {
  activeElement?: { tagName?: string; isContentEditable?: boolean } | null;
} | null): boolean {
  const d = doc !== undefined ? doc : (typeof document !== "undefined" ? (document as any) : null);
  const el = d && d.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
}
