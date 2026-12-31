// movement.js — 모으기 도약 · 누르는 동안 경공 (코어 src/core/movement.ts 미러)
// 순수 함수만 둔다 (DOM·렌더 import 없음 → 노드 테스트에서 코어와 패리티 대조).
// 최대 한계 보존: 풀차지 계수 1.00 캡 · 대시 최대 지속 DASH_DURATION(0.45s) 그대로.
export const JUMP_CHARGE_TAP_SEC = 0.12;
export const JUMP_CHARGE_MAX_SEC = 0.55;
export const JUMP_CHARGE_TAP_FACTOR = 0.5;
export const JUMP_CHARGE_MIN_FACTOR = 0.48;
export const JUMP_CHARGE_MAX_FACTOR = 1;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const finiteOr0 = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** 누른 시간(초) → 도약 수직 속도 배율 (톡 0.50 · 0.12~0.55 easeOut 상승 · 0.55 이상 1.00 캡). */
export function jumpChargeFactor(holdSec) {
  const t = Math.max(0, finiteOr0(holdSec));
  if (t <= JUMP_CHARGE_TAP_SEC) return JUMP_CHARGE_TAP_FACTOR;
  if (t >= JUMP_CHARGE_MAX_SEC) return JUMP_CHARGE_MAX_FACTOR;
  const k = (t - JUMP_CHARGE_TAP_SEC) / (JUMP_CHARGE_MAX_SEC - JUMP_CHARGE_TAP_SEC);
  const ease = 1 - (1 - k) * (1 - k);
  return JUMP_CHARGE_TAP_FACTOR + (JUMP_CHARGE_MAX_FACTOR - JUMP_CHARGE_TAP_FACTOR) * ease;
}
/** 모으기 게이지 진행률 0..1. */
export function jumpChargeProgress(holdSec) {
  const t = Math.max(0, finiteOr0(holdSec));
  return clamp01(t / JUMP_CHARGE_MAX_SEC);
}
export function isJumpChargeFull(holdSec) {
  return finiteOr0(holdSec) >= JUMP_CHARGE_MAX_SEC;
}
export function jumpApexHeight(vy0, holdSec, gravity = 18) {
  const v = vy0 * jumpChargeFactor(holdSec);
  return (v * v) / (2 * gravity);
}
export const DASH_HOLD_MAX_SEC = 0.45;
export const DASH_MIN_STEP_SEC = 0.08;
export const DASH_ENERGY_BASE = 18;
export function dashDurationForHold(holdSec) {
  const t = Math.max(0, finiteOr0(holdSec));
  return Math.max(DASH_MIN_STEP_SEC, Math.min(DASH_HOLD_MAX_SEC, t));
}
export function dashMinCost(cost = DASH_ENERGY_BASE) {
  const c = Math.max(0, finiteOr0(cost));
  return Math.max(1, Math.round(c * DASH_MIN_STEP_SEC / DASH_HOLD_MAX_SEC));
}
export function dashEnergyUsed(usedSec, cost = DASH_ENERGY_BASE) {
  const c = Math.max(0, finiteOr0(cost));
  const frac = clamp01(finiteOr0(usedSec) / DASH_HOLD_MAX_SEC);
  return Math.round(c * frac * 100) / 100;
}
export function dashEnergyTickCost(cost, dt) {
  const c = Math.max(0, finiteOr0(cost));
  const d = Math.max(0, finiteOr0(dt));
  return c * d / DASH_HOLD_MAX_SEC;
}
export function dashShouldContinue(s) {
  if (s.downed || s.mounted) return false;
  const energy = typeof s.energy === "number" && Number.isFinite(s.energy) ? s.energy : 0;
  if (energy <= 0) return false;
  const used = Math.max(0, finiteOr0(s.usedSec));
  if (!s.held) return used < DASH_MIN_STEP_SEC;
  return used < DASH_HOLD_MAX_SEC;
}
export function uiInputFocused(doc) {
  const d = doc !== undefined ? doc : (typeof document !== "undefined" ? document : null);
  const el = d && d.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
}
