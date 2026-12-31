// tools/models/animations.mjs — 공용 Mixamo 클립 6종 (idle · walk · bow · raise_arms · baeboshin · swim)
//
// 모든 클립은 24본 공용 스켈레톤(rest 로컬 회전 = identity)의 "해부학적 회전 델타"로 저작된다.
// → 같은 쿼터니언 트랙이 방장 스님(굽힌 팔·석장)과 일반 캐릭터(곧은 팔)를 똑같이 구동한다.
//   (관절 길이·비율은 각 리그의 rest 로컬 이동이 담당하고, 클립은 방향만 지정)
//
// 회전 부호 규약 (rest = 월드 축 정렬, 정면 +Z, 왼쪽 +X):
//   · X+ : 위로 뻗은 몸통은 앞(+Z)으로 숙임 / 아래로 늘어진 팔다리는 뒤(-Z)로
//   · X- : 아래로 늘어진 팔다리의 앞(+Z) 스윙 · 팔꿈치 굽힘 · 무릎 굽힘은 X+ (정강이가 뒤로)
//   · Z+ : 왼팔(+X)은 바깥·위로 외전 / 오른팔(-X)은 Z-
//   · Y+ : 좌회전(정면 +Z → +X)
//
// Hips 위치 트랙만 절대값이며, 표준 스켈레톤(CANONICAL_HIPS) 높이 기준으로 저장된다.
// 실제 모델은 rig.js 가 (모델 rest Hips − canonicalHips) 만큼 리베이스해 재생한다.

import {
  BONE_NAMES, MIXAMO_PREFIX as P, qMul, qInv, qX, qY, qZ, qEuler, QID, clamp, ss, fk,
  ABBOT_JOINTS, CHARACTER_JOINTS, CANONICAL_HIPS, makeSkeleton,
} from "./skeleton.mjs";

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;

/** 주기 키 보간: keys = [[phase 0..1, value], ...] (오름차순, 0과 1을 넘어 주기적으로 이어짐) */
export function keyLerp(keys, ph) {
  let p = ph - Math.floor(ph);
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, va] = keys[i], [b, vb] = keys[i + 1];
    if (p >= a && p <= b) return mix(va, vb, (p - a) / (b - a));
  }
  const [a, va] = keys[keys.length - 1], [b, vb] = keys[0];
  const span = b + 1 - a;
  return mix(va, vb, ((p - a + 1) % 1) / span);
}
/** 비주기 키 보간(구간별 smoothstep 이징): keys = [[t, value], ...] */
export function easeKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, va] = keys[i], [b, vb] = keys[i + 1];
    if (t <= b) { const u = (t - a) / (b - a); return mix(va, vb, u * u * (3 - 2 * u)); }
  }
  return keys[keys.length - 1][1];
}

const poseOf = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [P + k, v]));

// ============================================================
//  1) idle — 2.4s 루프: 깊은 호흡, 고개 미세한 흔들림, 어깨 이완
// ============================================================
export function idlePose(t) {
  const w = (TAU * t) / 2.4;
  const breath = Math.sin(w);
  const breath2 = Math.sin(w - 0.5) * 0.5;
  return poseOf({
    Hips: qEuler(0.004 * breath, 0.008 * Math.sin(w + 0.7), 0.004 * Math.sin(w - 0.4)),
    Spine: qEuler(0.012 * breath + 0.004, 0.010 * Math.sin(w + 0.4), 0),
    Spine1: qEuler(0.020 * breath + 0.004 * Math.sin(2 * w), 0.012 * Math.sin(w + 0.5), 0),
    Spine2: qEuler(0.024 * breath, 0.012 * Math.sin(w + 0.6), 0),
    Neck: qEuler(-0.010 * breath, -0.016 * Math.sin(w + 0.5), 0),
    Head: qEuler(0.012 * breath2 + 0.012 * Math.sin(2 * w + 0.3), 0.045 * Math.sin(w) + 0.014 * Math.sin(2 * w + 1.0), 0.012 * Math.sin(w + 2.0)),
    LeftShoulder: qZ(0.022 * breath + 0.004 * Math.sin(2 * w + 0.4)),
    RightShoulder: qZ(-0.022 * breath - 0.004 * Math.sin(2 * w + 0.4)),
    LeftArm: qEuler(0.012 * Math.sin(w + 0.4), 0, 0.014 * breath + 0.006 * Math.sin(2 * w)),
    RightArm: qEuler(0.012 * Math.sin(w + 0.4), 0, -0.014 * breath - 0.006 * Math.sin(2 * w)),
    LeftForeArm: qX(-0.022 * breath - 0.01 * (0.5 + 0.5 * Math.sin(w + 0.2))),
    RightForeArm: qX(-0.022 * breath - 0.01 * (0.5 + 0.5 * Math.sin(w + 0.2))),
  });
}
export function idleHips(t) {
  const w = (TAU * t) / 2.4;
  return [0.002 * Math.sin(w + 0.7), 0.003 * Math.sin(w), 0];
}

// ============================================================
//  2) walk — 1.0s 루프: 한 주기 = 두 걸음 (왼발 앞 · 오른발 앞)
// ============================================================
const WALK_LEG = 0.40; // rad, 허벅지 스윙 진폭(24°)
const KNEE_KEYS = [[0.0, 0.08], [0.08, 0.20], [0.22, 0.12], [0.36, 0.18], [0.45, 0.52], [0.54, 0.74], [0.63, 0.68], [0.76, 0.42], [0.88, 0.16], [1.0, 0.08]];
const FOOT_KEYS = [[0.0, -0.16], [0.08, 0.02], [0.24, 0.02], [0.38, 0.06], [0.46, 0.28], [0.54, 0.40], [0.61, 0.08], [0.69, -0.22], [0.78, -0.30], [0.89, -0.22], [1.0, -0.16]];
const TOE_KEYS = [[0.0, 0.10], [0.08, 0.0], [0.30, 0.0], [0.40, -0.18], [0.48, -0.34], [0.56, -0.22], [0.64, 0.0], [1.0, 0.10]];

export function walkPose(t) {
  const ph = t - Math.floor(t);           // 0..1
  const a = ph * TAU, cos = Math.cos(a), sin = Math.sin(a);
  const half = (ph + 0.5) % 1;
  const a2 = half * TAU, cos2 = Math.cos(a2);
  return poseOf({
    // 다리: 왼발은 ph=0 에 앞(contact), 오른발은 반 주기 뒤
    // 뒤에서 봐도 읽히도록 골반 비틀림(yaw)·기울기(roll)와 다리 좌우 벌어짐을 함께 준다.
    // (앞뒤 스윙만 있으면 뒤에서는 실루엣이 거의 안 바뀌어 움찔움찔하게 보인다)
    // 지지 다리는 바깥으로, 스윙 다리는 몸 중심 쪽으로 지나가며 발 간격이 걸음마다 변한다.
    Hips: qEuler(0.02, -0.07 * cos, 0.035 * sin),
    LeftUpLeg: qEuler(-WALK_LEG * cos, 0, 0.02 + 0.038 * sin),
    RightUpLeg: qEuler(-WALK_LEG * cos2, 0, -0.02 + 0.038 * sin),
    LeftLeg: qX(keyLerp(KNEE_KEYS, ph)),
    RightLeg: qX(keyLerp(KNEE_KEYS, half)),
    LeftFoot: qX(keyLerp(FOOT_KEYS, ph)),
    RightFoot: qX(keyLerp(FOOT_KEYS, half)),
    LeftToeBase: qX(keyLerp(TOE_KEYS, ph)),
    RightToeBase: qX(keyLerp(TOE_KEYS, half)),
    // 몸통: 골반 비틀림(yaw)에 맞서 어깨가 역회전, 살짝 앞으로 기울임
    Spine: qEuler(0.035 + 0.008 * Math.cos(2 * a), 0.030 * cos, -0.018 * sin),
    Spine1: qEuler(0.020, 0.040 * cos, -0.014 * sin),
    Spine2: qEuler(0.015, 0.045 * cos, -0.011 * sin),
    Neck: qEuler(-0.025, -0.035 * cos, 0.008 * sin),
    Head: qEuler(-0.030 + 0.012 * Math.cos(2 * a), -0.045 * cos, 0.008 * sin),
    LeftShoulder: qY(0.040 * cos),
    RightShoulder: qY(0.040 * cos),
    // 팔: 다리와 반대 위상 스윙 + 살짝 외전(소매가 몸통을 뚫지 않게)
    // 뒤로 간 팔은 바깥으로 조금 더 벌려 뒤에서 팔 실루엣이 변하게 한다.
    // 왼팔(석장 든 쪽)은 스윙을 살짝 줄이고 팔꿈치를 조금 더 굽혀 석장 끝이 바닥을 긁지 않게 한다
    LeftArm: qEuler(0.14 * cos - 0.03, 0, 0.10 + 0.035 * Math.max(0, cos)),
    RightArm: qEuler(-0.20 * cos - 0.03, 0, -(0.085 + 0.035 * Math.max(0, -cos))),
    LeftForeArm: qX(-0.36 - 0.14 * Math.max(0, -cos)),
    RightForeArm: qX(-0.22 - 0.18 * Math.max(0, cos)),
  });
}

// ============================================================
//  3) bow — 2.0s 원샷: 합장 경례(포권례) — 허리 30° + 목/고개 숙임, 오른손을 가슴으로
// ============================================================
export const BOW_ENV = [[0, 0], [0.45, 1], [1.25, 1], [1.85, 0], [2.0, 0]];
export function bowPose(t) {
  const k = easeKeys(BOW_ENV, t);
  return poseOf({
    Hips: qX(0.04 * k),
    LeftUpLeg: qX(-0.06 * k), RightUpLeg: qX(-0.06 * k),
    LeftLeg: qX(0.12 * k), RightLeg: qX(0.12 * k),
    LeftFoot: qX(-0.06 * k), RightFoot: qX(-0.06 * k),
    Spine: qX(0.17 * k), Spine1: qX(0.17 * k), Spine2: qX(0.15 * k),
    Neck: qX(0.14 * k), Head: qX(0.10 * k),
    LeftShoulder: qZ(0.05 * k), RightShoulder: qZ(-0.05 * k),
    // 왼팔(석장 든 팔): 상체가 숙는 만큼 어깨를 펴서 석장은 세워 둔 채 몸 앞으로 따라온다
    LeftArm: qMul(qY(-0.15 * k), qMul(qX(-0.40 * k), qZ(-0.02 * k))),
    LeftForeArm: qX(-0.14 * k),
    // 오른팔(빈손): 가슴 앞으로 들어 올려 포권/합장
    RightArm: qMul(qY(0.40 * k), qMul(qX(-0.88 * k), qZ(0.15 * k))),
    RightForeArm: qX(-1.15 * k),
  });
}
export function bowHips(t) {
  const k = easeKeys(BOW_ENV, t);
  return [0, -0.010 * k, -0.020 * k];
}

// ============================================================
//  4) raise_arms — 2.0s 원샷(정점 홀드): 양팔을 머리 위 높이로 활짝 — 겨드랑이·소매·가사 가중치 스트레스 테스트
// ============================================================
export const RAISE_ENV = [[0, 0], [0.45, 1], [1.35, 1], [1.95, 0], [2.0, 0]];
export function raisePose(t) {
  const k = easeKeys(RAISE_ENV, t);
  return poseOf({
    Hips: qX(-0.02 * k),
    Spine: qX(-0.04 * k), Spine1: qX(-0.02 * k), Spine2: qX(-0.03 * k),
    Neck: qX(-0.04 * k), Head: qX(-0.09 * k),
    LeftShoulder: qZ(0.20 * k), RightShoulder: qZ(-0.20 * k),
    // 외전 ~135° + 살짝 뒤로 젖힌 활짝 든 자세, 팔꿈치 미세 굽힘, 손목은 곧게 편 자연스러운 열린 손바닥.
    // (석장 든 방장 스님의 손목/석장 정리는 공용 클립을 더럽히지 않고 rig.js 의 리그별 poseOffsets 로만 한다)
    LeftArm: qMul(qZ(1.95 * k), qX(0.40 * k)),
    RightArm: qMul(qZ(-1.95 * k), qX(0.40 * k)),
    LeftForeArm: qX(-0.06 * k),
    RightForeArm: qX(-0.06 * k),
  });
}
export function raiseHips(t) {
  const k = easeKeys(RAISE_ENV, t);
  return [0, 0.004 * k, 0];
}

// ============================================================
//  5) baeboshin — 2.2s 원샷: 백보신권(百步神拳)
//     0.00–0.45 기마세(馬步)로 기 모으기 · 0.45–0.80 오른 직권(直拳) · 0.80–1.15 회수·역전
//     1.15–1.55 깊은 활보(弓步) 쌍권(雙拳) 폭발 · 1.55–2.20 잔심 홀드 후 중립 복귀
//     · 정면 +Z, 왼쪽 +X, Y+ = 좌회전(오른어깨가 앞으로).
//     · 주인공(곧은 팔)과 방장 스님(굽은 팔·석장)이 같은 클립 하나로 같은 궤적을 그린다.
//     · 왼손·오른손 손목은 곧게 편 중립(rest) 그대로 둔다 — 주인공·일반 NPC 의 쌍권이
//       손끝이 아래로 꺾이지 않고 팔뚝과 일직선으로 곧게 뻗는다.
//       방장 스님의 굽은 오른팔 펴기와 석장 세우기(왼손목 보정)는 전부 리그별 보정
//       rig.js ABBOT_POSE_OFFSETS.baeboshin 이 맡는다(공용 클립에는 석장용 꺾임 없음).
//     · 다리는 무릎·발목을 월드 기준으로 풀어 발바닥이 바닥에 붙게 하고, Hips 높이는
//       baeboshinHipsAt 이 두 리그의 최저 발바닥에 맞춰 계산한다(walk 과 같은 방식).
// ============================================================
export const BAE_KEYS = {
  horse: [[0, 0], [0.45, 1], [0.95, 1], [1.20, 0.95], [1.40, 0.45], [1.55, 0.08], [1.72, 0.08], [2.05, 0.05], [2.2, 0]],
  lunge: [[0, 0], [1.18, 0], [1.36, 0.55], [1.55, 1], [1.72, 1], [1.95, 0.32], [2.14, 0], [2.2, 0]],
  lean: [[0, 0], [0.45, 0.20], [0.80, 0.30], [1.05, 0.16], [1.20, 0.18], [1.55, 0.38], [1.72, 0.36], [2.05, 0.05], [2.2, 0]],
  // 몸통 비틀림(rad, Y+ = 오른어깨 앞): 기세 반대로 감았다가(음) 오른 직권에 크게 실리고(양) 역전(음) 후 쌍권에서 정면
  twist: [[0, 0], [0.42, -0.16], [0.55, -0.18], [0.80, 0.58], [0.90, 0.50], [1.06, -0.30], [1.20, -0.22], [1.40, 0.06], [1.57, 0.04], [1.72, 0.04], [2.05, 0], [2.2, 0]],
  // 오른팔: 옆구리 장검(chamber) ↔ 직권(pR) ↔ 쌍권(dR)
  chR: [[0, 0], [0.42, 1], [0.50, 1], [0.62, 0.15], [0.80, 0], [0.86, 0], [1.02, 0.75], [1.15, 1], [1.25, 0.55], [1.45, 0], [2.2, 0]],
  pR: [[0, 0], [0.50, 0], [0.62, 0.35], [0.80, 1], [0.86, 0.95], [0.98, 0.15], [1.05, 0], [2.2, 0]],
  dR: [[0, 0], [1.15, 0], [1.30, 0.45], [1.55, 1], [1.72, 1], [1.95, 0.35], [2.12, 0], [2.2, 0]],
  // 왼팔: 옆구리(chL) ↔ 쌍권(dL)
  chL: [[0, 0], [0.45, 1], [1.22, 1], [1.42, 0.3], [1.57, 0], [2.2, 0]],
  dL: [[0, 0], [1.18, 0], [1.32, 0.45], [1.57, 1], [1.72, 1], [1.98, 0.35], [2.15, 0], [2.2, 0]],
};
export function baeboshinChannels(t) {
  const o = {};
  for (const [k, keys] of Object.entries(BAE_KEYS)) o[k] = easeKeys(keys, t);
  return o;
}
/** 몸통 비틀림(yaw)이 걸린 상완에서도 팔꿈치가 시상면(앞뒤)으로만 굽도록 분해:
 *  qArm = qY(yaw)·qX(x)·qZ(z), qFore = qArm⁻¹·qY(yaw)·qX(x+bend)·qZ(z) */
function baeArm(yaw, x, z, bend) {
  const arm = qMul(qY(yaw), qMul(qX(x), qZ(z)));
  const pre = qMul(qY(yaw), qMul(qX(x + bend), qZ(z)));
  return { arm, fore: qMul(qInv(arm), pre) };
}
export function baeboshinPose(t) {
  const c = baeboshinChannels(t);
  const { horse, lunge, lean, twist, chR, pR, dR, dL, chL } = c;
  // ---- 몸통: 앞으로 기울임 + 비틀림(고개는 90% 되돌려 정면 고정) ----
  const hipsQ = qEuler(0.10 * lean, 0.18 * twist, 0);
  const spineQ = qEuler(0.30 * lean, 0.24 * twist, 0);
  const spine1Q = qEuler(0.28 * lean, 0.28 * twist, 0);
  const spine2Q = qEuler(0.22 * lean, 0.30 * twist, 0.02 * twist);
  const neckQ = qEuler(-0.22 * lean, -0.40 * twist, 0);
  const headQ = qEuler(-0.20 * lean, -0.42 * twist, 0);
  // ---- 다리: 기마세(horse: 넓게 벌려 앉음) + 활보(lunge: 왼발 앞·오른발 뒤) ----
  const hipL = qEuler(-0.50 * horse - 0.72 * lunge, 0, 0.30 * horse + 0.08 * lunge);
  const hipR = qEuler(-0.50 * horse + 0.48 * lunge, 0, -0.30 * horse - 0.14 * lunge);
  const kneeL = qX(0.78 * horse + 0.80 * lunge);
  const kneeR = qX(0.78 * horse + 0.22 * lunge);
  // 발은 월드 기준 목표 자세(기마세는 발끝 살짝 밖, 활보 뒷발은 뒤꿈치를 들어 발 앞꿈치로 딛음)에서 역산
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.28 * horse + 0.06 * lunge));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-(0.28 * horse + 0.08 * lunge)), qX(0.72 * lunge)));
  const toeL = qX(-0.15 * lunge), toeR = qX(-0.35 * lunge);
  // ---- 오른팔: 옆구리로 당겼다가 정면(+Z) 직권 ----
  const rShY = 0.26 * pR + 0.22 * dR - 0.04 * chR;
  const rArmX = 0.46 * chR - 1.72 * pR - 1.78 * dR;
  // 몸통 비틀림 + 어깨 내밈(yaw)을 상완에서 되돌려 주먹이 월드 정면(+Z)으로 날아가게(index)
  const rArmY = -(twist + rShY) - 0.16 * dR;
  const rArmZ = -0.14 * chR - 0.02 * pR - 0.06 * dR;
  const rBend = -1.55 * chR - 0.10 * pR - 0.10 * dR;
  const RA = baeArm(rArmY, rArmX, rArmZ, rBend);
  // ---- 왼팔: 옆구리로 당겼다가 쌍권으로 앞(+Z) — 오른 직권과 대칭으로 수평하게 뻗는다 ----
  //      (주인공 양 손이 나란히 수평으로 나가고, 왼손목은 중립이라 손끝이 팔뚝과 일직선)
  const lShY = -0.06 * chL - 0.22 * dL;
  const lArmX = 0.42 * chL - 1.78 * dL;
  // 비틀림 동안 옆구리 자세를 붙잡아 주고, 쌍권에서는 오른팔과 같은 높이로 뻗는다
  const lArmY = -0.45 * twist + 0.30 * dL;
  const lArmZ = 0.04 * chL + 0.04 * dL;
  const lBend = -1.32 * chL - 0.10 * dL;
  const LA = baeArm(lArmY, lArmX, lArmZ, lBend);
  // 양손 손목은 클립에서 건드리지 않는다(중립 rest = 팔뚝과 일직선).
  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(lShY), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    RightArm: RA.arm, RightForeArm: RA.fore,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: toeL,
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: toeR,
  });
}
/** Hips 의 좌우·앞뒤 이동(기마세에서 살짝 뒤·낮게, 활보에서 앞(+Z)으로 크게 실림) */
export function baeboshinHipsXZ(t) {
  const c = baeboshinChannels(t);
  return [-0.01 * c.horse + 0.03 * c.lunge, -0.02 * c.horse + 0.14 * c.lunge];
}
function baeboshinHipsAt(t, skels) {
  const pose = baeboshinPose(t);
  const [x, z] = baeboshinHipsXZ(t);
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, z]);
    const low = Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right"));
    sum += low - 0.004; // 발바닥이 지면(0)에 닿도록
  }
  return [x, -sum / skels.length, z];
}

// ============================================================
//  발 고정 패스: walk 의 Hips 높이를 두 리그의 발바닥 최저점에 맞춰 계산
//    → 체형 차이(다리 길이 7%)를 두 리그 평균으로 나눠, 디딤발이 땅에 닿는다.
// ============================================================
const SOLE = {
  // rel = rest 월드의 발바닥 표본점 − 해당 관절(Foot/ToeBase) rest 위치
  abbot: {
    pts: [
      { frame: "Foot", rel: [0, -0.082, -0.070] },     // 뒤꿈치
      { frame: "Foot", rel: [0, -0.084, 0.040] },      // 발바닥 가운데
      { frame: "ToeBase", rel: [0, -0.018, 0.012] },   // 앞꿈치(발가락 관절 밑)
      { frame: "ToeBase", rel: [0, -0.018, 0.108] },   // 발끝
    ],
  },
  character: {
    pts: [
      { frame: "Foot", rel: [0, -0.111, -0.053] },
      { frame: "Foot", rel: [0, -0.111, 0.040] },
      { frame: "ToeBase", rel: [0, -0.018, 0.004] },
      { frame: "ToeBase", rel: [0, -0.008, 0.074] },
    ],
  },
};

function rotV(q, v) {
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
function lowestSole(skel, kind, worldPos, worldQuat, side) {
  const cfg = SOLE[kind];
  let low = Infinity;
  const idx = (n) => skel.index.get(P + n);
  for (const pt of cfg.pts) {
    const fi = idx(side + pt.frame);
    const w = rotV(worldQuat[fi], pt.rel);
    low = Math.min(low, worldPos[fi][1] + w[1]);
  }
  return low;
}
function walkHipsAt(t, skels) {
  const pose = walkPose(t);
  // 골반 좌우 이동: 체중이 실린 발 쪽으로 옮겨 간다 (뒤에서 읽히되 뒤뚱거리지 않게 ±1.2cm,
  // walk-gait 보정과 합쳐도 주인공 속도에서 ±2.2cm 안팎)
  const x = 0.012 * Math.sin(t * TAU);
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, 0]);
    const low = Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right"));
    sum += low - 0.004; // 발바닥이 정확히 지면(0)에 닿도록
  }
  return [x, -sum / skels.length, 0];
}

// ============================================================
//  클립 굽기 (샘플링 → 키프레임 트랙)
// ============================================================
const _abbot = makeSkeleton(ABBOT_JOINTS), _char = makeSkeleton(CHARACTER_JOINTS);
const SKELS = [{ skel: _abbot, kind: "abbot" }, { skel: _char, kind: "character" }];

function bakeClip({ name, duration, keys, poseFn, hipsFn, loop }) {
  const times = new Float32Array(keys);
  for (let i = 0; i < keys; i++) times[i] = (duration * i) / (keys - 1);
  const tracks = {};
  for (const bn of BONE_NAMES) tracks[bn] = new Float32Array(keys * 4);
  const hips = new Float32Array(keys * 3);
  let prev = {};
  for (let i = 0; i < keys; i++) {
    const t = times[i];
    const pose = poseFn(t);
    for (const bn of BONE_NAMES) {
      let q = pose[bn] || QID;
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
      if (prev[bn] && prev[bn][0] * q[0] + prev[bn][1] * q[1] + prev[bn][2] * q[2] + prev[bn][3] * q[3] < 0) q = q.map((v) => -v);
      prev[bn] = q;
      tracks[bn].set(q, i * 4);
    }
    const hd = hipsFn(t);
    hips.set([CANONICAL_HIPS[0] + hd[0], CANONICAL_HIPS[1] + hd[1], CANONICAL_HIPS[2] + hd[2]], i * 3);
  }
  return { name, duration, loop, times, tracks, hips, keys };
}

// ============================================================
//  6) swim — 1.4s 루프 (자리표시): raise_arms의 팔 거상 + walk 다리 킥을 섞은 임시 수영.
//     진짜 수영 클립이 생기면 이 poseFn만 교체하면 된다 (이름·루프 유지).
//     양팔을 번갈아 크게 젓고(자유형), 몸은 앞으로 기울이며 다리는 가볍게 찬다.
// ============================================================
export function swimPose(t) {
  const a = (TAU * t) / 1.4;
  const sin = Math.sin(a), cos = Math.cos(a);
  return poseOf({
    Hips: qEuler(0.42, 0.05 * sin, 0.09 * sin), // 앞으로 기울인 수영 자세 + 몸통 롤
    Spine: qEuler(0.10, 0.04 * sin, 0.03 * sin),
    Spine1: qEuler(0.06, 0.03 * sin, 0.02 * sin),
    Spine2: qEuler(0.02, 0.02 * sin, 0.01 * sin),
    Neck: qX(-0.34), Head: qEuler(-0.22 + 0.03 * Math.sin(2 * a), 0.10 * sin, 0),
    LeftShoulder: qZ(0.10), RightShoulder: qZ(-0.10),
    // 팔 젓기: 어깨 X축 한 바퀴 회전을 반 주기 어긋나게 (왼팔 a, 오른팔 a+π)
    LeftArm: qEuler(-a, 0, 0.28),
    RightArm: qEuler(-a - Math.PI, 0, -0.28),
    LeftForeArm: qX(-0.35 - 0.30 * Math.max(0, Math.sin(a + 0.6))),
    RightForeArm: qX(-0.35 - 0.30 * Math.max(0, Math.sin(a + Math.PI + 0.6))),
    // 다리 킥: walk 스윙을 줄여 번갈아 찬다
    LeftUpLeg: qEuler(0.30 * cos, 0, 0.03),
    RightUpLeg: qEuler(-0.30 * cos, 0, -0.03),
    LeftLeg: qX(0.22 + 0.18 * Math.max(0, -sin)),
    RightLeg: qX(0.22 + 0.18 * Math.max(0, sin)),
    LeftFoot: qX(0.35), RightFoot: qX(0.35),
  });
}
export function swimHips(t) {
  const a = (TAU * t) / 1.4;
  return [0.01 * Math.sin(a), 0.03 * Math.sin(2 * a), 0];
}

/** 6개 공용 클립 정의 → writeAnimsGltf 입력 형식 */
export function buildClips() {
  const idle = bakeClip({ name: "idle", duration: 2.4, keys: 25, poseFn: idlePose, hipsFn: idleHips, loop: true });
  const walk = bakeClip({ name: "walk", duration: 1.0, keys: 33, poseFn: walkPose, hipsFn: (t) => walkHipsAt(t, SKELS), loop: true });
  const bow = bakeClip({ name: "bow", duration: 2.0, keys: 25, poseFn: bowPose, hipsFn: bowHips, loop: false });
  const raise_arms = bakeClip({ name: "raise_arms", duration: 2.0, keys: 25, poseFn: raisePose, hipsFn: raiseHips, loop: false });
  const baeboshin = bakeClip({ name: "baeboshin", duration: 2.2, keys: 45, poseFn: baeboshinPose, hipsFn: (t) => baeboshinHipsAt(t, SKELS), loop: false });
  const swim = bakeClip({ name: "swim", duration: 1.4, keys: 33, poseFn: swimPose, hipsFn: swimHips, loop: true });
  return [idle, walk, bow, raise_arms, baeboshin, swim];
}

export const CLIP_META = [
  { name: "idle", duration: 2.4, loop: true },
  { name: "walk", duration: 1.0, loop: true },
  { name: "bow", duration: 2.0, loop: false },
  { name: "raise_arms", duration: 2.0, loop: false },
  { name: "baeboshin", duration: 2.2, loop: false },
  { name: "swim", duration: 1.4, loop: true },
];
