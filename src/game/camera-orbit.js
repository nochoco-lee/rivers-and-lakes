// camera-orbit.js — 3인칭 궤도 카메라 계산 (순수 함수 · THREE/S/DOM 없음 → 노드 테스트에서 그대로 검증)
// 2026-12-30: 위를 올려다보기 해금 — 소림 24기둥 순수 물리 하늘 나선 매화장(61.58m)의 천상 현경 승종을
// 플레이어가 직접 올려다볼 수 있도록 camPitch 하한을 음수(-0.82rad ≈ -47°)까지 연다.
//
// ── 수식 ──────────────────────────────────────────────────────────────
//  target  = (x, y + CAM_TARGET_HEIGHT(1.7), z)  — 플레이어 가슴/머리 높이
//  pitch ≥ 0 (내려다보기): 예전 그대로 target 주위 궤도.
//      cam  = target + (sin(yaw), 0, cos(yaw)) · cos(pitch)·dist + (0, sin(pitch)·dist, 0)
//      look = target                       → 시선 내려보기 각 = pitch
//  pitch < 0 (올려다보기, θ = -pitch ∈ (0, 0.82]):
//      r     = cos(θ) · dist               — 수평 반경 (pitch=0 에서 dist 로 연속)
//      camY  = max(floorY, target.y - sin(θ)·dist)   — 가상 궤도 높이를 지면 위로 제한
//              floorY = groundY + CAM_FLOOR_CLEARANCE(0.72)  ← 땅 속으로 절대 안 들어간다
//      gaze  = θ - CAM_LOOKUP_COMPRESS·θ²  (0≤θ≤0.82 → 0..~42.4° · 단조 증가 · θ=0 기울기 1)
//      look  = (x, camY + r·tan(gaze), z)  — 플레이어 발치 기둥 위 하늘의 한 점
//  · θ→0: camY→target.y, gaze→0, look→target (위치·시선 모두 C¹ 연속 — 스냅 없음)
//  · 가상 궤도가 아직 지면 위일 때(θ ≲ 0.103)는 look≈target 그대로 — 예전 궤도의 연장선.
//  · 지면에 닿은 뒤에도 시선은 gaze(θ) 로 계속 위를 향한다 (단조 증가).
//  · pitch ≥ 0 구간의 결과는 예전 공식과 소수점까지 동일하다.

export const CAM_PITCH_MIN = -0.82;  // ≈ -47.0° 하늘 올려다보기
export const CAM_PITCH_MAX = 1.25;   // ≈ +71.6° 내려다보기 (기존 그대로)
export const CAM_DEFAULT_PITCH = 0.42; // ≈ +24.1° 기본 시점 (기존 그대로)
export const CAM_TARGET_HEIGHT = 1.7;  // target = 플레이어 feet + 1.7m
export const CAM_FLOOR_CLEARANCE = 0.72; // 카메라 최저 높이 = 지면 + 0.72m (>= 0.70 보장)
export const CAM_LOOKUP_COMPRESS = 0.12; // 시선 앙각 = θ - 0.12θ² (최대 42.4°, 단조)

/** setCamPitch·드래그가 함께 쓰는 단일 클램프. */
export function clampCamPitch(p) {
  const v = Number.isFinite(p) ? p : CAM_DEFAULT_PITCH;
  return Math.max(CAM_PITCH_MIN, Math.min(CAM_PITCH_MAX, v));
}

/**
 * 3인칭 궤도 카메라의 위치와 주시점.
 * @param {{x:number,y:number,z:number,yaw:number,pitch:number,dist:number,groundAt?:(cx:number,cz:number)=>number}} o
 * @returns {{camX:number,camY:number,camZ:number,lookX:number,lookY:number,lookZ:number,gaze:number}}
 *   gaze = 수평선 위 시선 앙각(rad). pitch ≥ 0 이면 내려보기 각 = pitch (앙각은 -pitch).
 */
export function computeOrbitCamera(o) {
  const { x, y, z, yaw, pitch, dist } = o;
  const targetY = y + CAM_TARGET_HEIGHT;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (pitch >= 0) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return {
      camX: x + sy * cp * dist,
      camY: targetY + sp * dist,
      camZ: z + cy * cp * dist,
      lookX: x, lookY: targetY, lookZ: z,
      gaze: -pitch,
    };
  }
  const theta = -pitch;
  const r = Math.cos(theta) * dist;
  const camX = x + sy * r, camZ = z + cy * r;
  const groundY = typeof o.groundAt === "function" ? (Number(o.groundAt(camX, camZ)) || 0) : (o.groundY || 0);
  const floorY = groundY + CAM_FLOOR_CLEARANCE;
  const camY = Math.max(floorY, targetY - Math.sin(theta) * dist);
  const gaze = theta - CAM_LOOKUP_COMPRESS * theta * theta;
  return {
    camX, camY, camZ,
    lookX: x, lookY: camY + r * Math.tan(gaze), lookZ: z,
    gaze,
  };
}
