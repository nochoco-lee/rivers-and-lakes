// walk-gait.js — 속도에 맞춘 보행 보정 (공용 walk 클립 위에 얹는 절차 오버레이)
//
// 공용 walk 클립(1.0s = 두 걸음)은 한 걸음 약 0.78m, 즉 1.56m/s 보행 기준으로 저작돼 있다.
// 재생 속도만 올리면 주인공 이동 속도 5.5m/s에서는 보폭이 모자라 발이 땅에서 미끄러지고,
// 다리 스윙이 앞뒤 방향뿐이라 뒤에서 보면 실루엣이 거의 안 바뀌어 움찔움찔하게 보인다.
// → 속도가 오르면 주기(rate)와 함께 보폭 진폭(strideScale)을 키워 발 미끄러짐을 줄이고,
//   골반 좌우 이동·회전, 팔 외전처럼 뒤에서 읽히는 요소를 걸음 위상에 맞춰 더한다.
// rig.js poseOffsets 콜백에서 부른다 (본 회전·위치 복원은 rig.js 가 맡는다).

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 클립 한 걸음이 지면을 이동하는 거리(m) — animations.mjs walkPose 기준 */
export const CLIP_STEP_LENGTH = 0.78;

/**
 * 이동 속도(m/s) → { rate: 클립 재생 배속(주기/s), strideScale: 보폭 진폭 배율 }
 * rate × 두 걸음 × (0.78 × strideScale) ≈ 속도가 되도록 맞춘다.
 *  · 1.35m/s: rate 0.93, strideScale 0.93 (클립 원본에 가까움)
 *  · 5.5m/s(주인공 기본): rate 1.87, strideScale 1.89 (한 걸음 약 1.47m)
 */
export function walkGaitForSpeed(speed) {
  const s = Math.max(0, speed || 0);
  const strideScale = clamp(0.62 + s * 0.23, 0.55, 1.9);
  const rate = clamp(s / (2 * CLIP_STEP_LENGTH * strideScale), 0.55, 2.0);
  return { rate, strideScale };
}

/** 위상 중심에서 봉긋 솟는 종 모양 가중치 (0..1) */
const bump = (ph, center) => {
  const c = Math.cos(TAU * (ph - center));
  return c > 0 ? c * c : 0;
};

/**
 * walk 클립이 구동한 본 포즈 위에 속도 보정을 더한다.
 * @param {object} bones rig.bones (짧은 본 이름 → THREE.Bone)
 * @param {number} phase 클립 위상 0..1 (0 = 왼발 접지, 0.5 = 오른발 접지)
 * @param {number} strideScale walkGaitForSpeed 의 보폭 배율
 */
export function applyWalkGait(bones, phase, strideScale) {
  if (!bones || !bones.Hips) return;
  const ph = ((phase % 1) + 1) % 1;
  const a = TAU * ph, cos = Math.cos(a), sin = Math.sin(a);
  const k = strideScale - 1;                 // 클립 원본 대비 보폭 증감
  const fast = Math.max(0, k);               // 빠르게 걸을 때만 더하는 요소
  const swayK = Math.min(strideScale, 1.6);  // 뒤에서 읽히는 흔들림 강도

  // 다리: 허벅지 스윙 진폭을 보폭 배율만큼 키운다 (클립은 LeftUpLeg.x = -0.40·cos)
  if (bones.LeftUpLeg) bones.LeftUpLeg.rotation.x += -0.52 * k * cos;
  if (bones.RightUpLeg) bones.RightUpLeg.rotation.x += 0.52 * k * cos;
  // 무릎: 스윙 초반(발을 앞으로 가져오는 구간)에 더 굽혀 뒤에서도 정강이 각도가 읽히게
  if (bones.LeftLeg) bones.LeftLeg.rotation.x += 0.38 * k * bump(ph, 0.58);
  if (bones.RightLeg) bones.RightLeg.rotation.x += 0.38 * k * bump(ph, 0.08);
  // 발: 차고 나가는 구간에 발뒤꿈치가 들리며 발끝으로 밀어내는 각도를 키운다
  if (bones.LeftFoot) bones.LeftFoot.rotation.x += 0.22 * k * bump(ph, 0.50);
  if (bones.RightFoot) bones.RightFoot.rotation.x += 0.22 * k * bump(ph, 0.00);
  if (bones.LeftToeBase) bones.LeftToeBase.rotation.x += -0.15 * fast * bump(ph, 0.50);
  if (bones.RightToeBase) bones.RightToeBase.rotation.x += -0.15 * fast * bump(ph, 0.00);

  // 팔: 다리와 반대 위상 스윙을 키우고, 뒤로 간 팔은 바깥으로 살짝 벌려 뒤 실루엣이 변하게
  if (bones.LeftArm) {
    bones.LeftArm.rotation.x += 0.17 * k * cos;
    bones.LeftArm.rotation.z += 0.05 * swayK * Math.max(0, cos);
  }
  if (bones.RightArm) {
    bones.RightArm.rotation.x += -0.22 * k * cos;
    bones.RightArm.rotation.z -= 0.05 * swayK * Math.max(0, -cos);
  }

  // 골반·몸통: 비틀림(yaw)과 기울기(roll)를 속도에 맞춰 키우고 어깨는 역회전
  bones.Hips.rotation.y += -0.020 * fast * cos;
  bones.Hips.rotation.z += 0.015 * fast * sin;
  if (bones.Spine2) {
    bones.Spine2.rotation.y += 0.02 * fast * cos;
    bones.Spine2.rotation.z += -0.01 * fast * sin;
  }
  // 골반 좌우 이동: 클립(±1.2cm)에 빠른 보행에서만 조금 더한다. 합쳐도 ±2.2cm 안팎이라
  // 뒤에서 읽히되 뒤뚱거리지 않는다 (느린 보행은 클립 원본 그대로)
  bones.Hips.position.x += 0.011 * fast * sin;
  // 다리가 앞뒤로 크게 벌어진 접지 구간에는 골반을 낮춰 발이 땅에 닿게 하고,
  // 다리가 모이는 구간에는 솟아오르는 상하 탄력을 준다 (보폭을 키우면 접지 발이 떠오르기 때문)
  bones.Hips.position.y += -0.17 * k * Math.abs(cos) + 0.012 * fast * Math.cos(2 * a);
}
