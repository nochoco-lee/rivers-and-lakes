// tools/models/animations.mjs — 공용 Mixamo 클립 13종 (idle · walk · bow · test_raise_arms · fist_horse_twin · swim · punch_1~4 · kick_1~3)
//   · 단타 리메이크 3종: punch_3 왼손 횡훅 · punch_4 오른손 어퍼컷 · kick_3 왼발 돌려차기 (나머지 4단타는 기존 경로 그대로)
//   · test_raise_arms (구 raise_arms): 게임 동작이 아니라 어깨 웨이트·리그 검수용 테스트 포즈
//   · fist_horse_twin (구 baeboshin): 기마세(馬步) → 오른 직권 → 활보(弓步) 쌍권 2.2s 권법 — 팩 미로드/실패 시 안전 폴백 · NPC 기본 권격 겸용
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
  BONE_NAMES, MIXAMO_PREFIX as P, qMul, qInv, qRot, qAxis, qX, qY, qZ, qEuler, QID, clamp, ss, fk,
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
const WALK_LEG = 0.44; // rad, 허벅지 스윙 진폭(25°)
const KNEE_KEYS = [[0.0, 0.08], [0.08, 0.20], [0.22, 0.12], [0.36, 0.20], [0.45, 0.58], [0.54, 0.84], [0.63, 0.74], [0.76, 0.44], [0.88, 0.16], [1.0, 0.08]];
const FOOT_KEYS = [[0.0, -0.16], [0.08, 0.02], [0.24, 0.02], [0.38, 0.08], [0.46, 0.34], [0.54, 0.46], [0.61, 0.10], [0.69, -0.22], [0.78, -0.32], [0.89, -0.22], [1.0, -0.16]];
const TOE_KEYS = [[0.0, 0.10], [0.08, 0.0], [0.30, 0.0], [0.40, -0.20], [0.48, -0.38], [0.56, -0.24], [0.64, 0.0], [1.0, 0.10]];

export function walkPose(t) {
  const ph = t - Math.floor(t);           // 0..1
  const a = ph * TAU, cos = Math.cos(a), sin = Math.sin(a);
  const half = (ph + 0.5) % 1;
  const a2 = half * TAU, cos2 = Math.cos(a2);
  return poseOf({
    // 다리: 왼발은 ph=0 에 앞(contact), 오른발은 반 주기 뒤
    // 골반 과한 좌우 흔들림(roll/yaw)과 다리 옆 쏠림을 줄여 단정한 무인 보행을 만들고,
    // 팔 앞뒤 스윙·팔꿈치 굴신·무릎 뒤 킥으로 뒤쪽 위에서 걷는 리듬을 살린다.
    Hips: qEuler(0.025 + 0.010 * Math.cos(2 * a), -0.040 * cos, 0.012 * sin),
    LeftUpLeg: qEuler(-WALK_LEG * cos, 0, 0.018),
    RightUpLeg: qEuler(-WALK_LEG * cos2, 0, -0.018),
    LeftLeg: qX(keyLerp(KNEE_KEYS, ph)),
    RightLeg: qX(keyLerp(KNEE_KEYS, half)),
    LeftFoot: qX(keyLerp(FOOT_KEYS, ph)),
    RightFoot: qX(keyLerp(FOOT_KEYS, half)),
    LeftToeBase: qX(keyLerp(TOE_KEYS, ph)),
    RightToeBase: qX(keyLerp(TOE_KEYS, half)),
    // 몸통: 과하지 않은 자연스러운 역회전 + 살짝 앞으로 기울인 중심
    Spine: qEuler(0.038 + 0.008 * Math.cos(2 * a), 0.018 * cos, -0.006 * sin),
    Spine1: qEuler(0.020, 0.022 * cos, -0.005 * sin),
    Spine2: qEuler(0.015, 0.026 * cos, -0.004 * sin),
    Neck: qEuler(-0.025, -0.022 * cos, 0.004 * sin),
    Head: qEuler(-0.030 + 0.010 * Math.cos(2 * a), -0.026 * cos, 0.004 * sin),
    LeftShoulder: qEuler(0, 0.022 * cos, 0.008 * sin),
    RightShoulder: qEuler(0, 0.022 * cos, 0.008 * sin),
    // 팔: 앞뒤로 시원하게 교차하고 뒤로 갈 때 살짝만 바깥으로 열어 뒤 실루엣에 보행 리듬을 준다
    LeftArm: qEuler(0.18 * cos - 0.03, 0, 0.105 + 0.042 * Math.max(0, cos)),
    RightArm: qEuler(-0.24 * cos - 0.03, 0, -(0.095 + 0.042 * Math.max(0, -cos))),
    LeftForeArm: qX(-0.36 - 0.22 * Math.max(0, -cos)),
    RightForeArm: qX(-0.24 - 0.26 * Math.max(0, cos)),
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
//  4) test_raise_arms (구 raise_arms) — 2.0s 원샷(정점 홀드): 양팔을 머리 위 높이로 활짝 — 겨드랑이·소매·가사 가중치 스트레스 테스트
// ============================================================
export const TEST_RAISE_ENV = [[0, 0], [0.45, 1], [1.35, 1], [1.95, 0], [2.0, 0]];
export function testRaisePose(t) {
  const k = easeKeys(TEST_RAISE_ENV, t);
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
export function testRaiseHips(t) {
  const k = easeKeys(TEST_RAISE_ENV, t);
  return [0, 0.004 * k, 0];
}

// ============================================================
//  5) fist_horse_twin (구 baeboshin) — 2.2s 원샷: 기마세(馬步) 직권 → 활보(弓步) 쌍권 권법
//     · 팩 미로드/실패 시 안전 폴백이자 NPC 기본 권격으로도 쓴다. 나중에 진짜 백보신권(百步神拳)
//       전용 절기가 추가돼도 이름이 충돌하지 않게 범용 무공명(fist_horse_twin)으로 부른다.
//     0.00–0.45 기마세(馬步)로 기 모으기 · 0.45–0.80 오른 직권(直拳) · 0.80–1.15 회수·역전
//     1.15–1.55 깊은 활보(弓步) 쌍권(雙拳) 폭발 · 1.55–2.20 잔심 홀드 후 중립 복귀
//     · 정면 +Z, 왼쪽 +X, Y+ = 좌회전(오른어깨가 앞으로).
//     · 주인공(곧은 팔)과 방장 스님(굽은 팔·석장)이 같은 클립 하나로 같은 궤적을 그린다.
//     · 왼손·오른손 손목은 곧게 편 중립(rest) 그대로 둔다 — 주인공·일반 NPC 의 쌍권이
//       손끝이 아래로 꺾이지 않고 팔뚝과 일직선으로 곧게 뻗는다.
//       방장 스님의 굽은 오른팔 펴기와 석장 세우기(왼손목 보정)는 전부 리그별 보정
//       rig.js ABBOT_POSE_OFFSETS.fist_horse_twin 이 맡는다(공용 클립에는 석장용 꺾임 없음).
//     · 다리는 무릎·발목을 월드 기준으로 풀어 발바닥이 바닥에 붙게 하고, Hips 높이는
//       fistHorseTwinHipsAt 이 두 리그의 최저 발바닥에 맞춰 계산한다(walk 과 같은 방식).
// ============================================================
export const STRIKE_KEYS = {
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
export function fistHorseTwinChannels(t) {
  const o = {};
  for (const [k, keys] of Object.entries(STRIKE_KEYS)) o[k] = easeKeys(keys, t);
  return o;
}
/** 몸통 비틀림(yaw)이 걸린 상완에서도 팔꿈치가 시상면(앞뒤)으로만 굽도록 분해:
 *  qArm = qY(yaw)·qX(x)·qZ(z), qFore = qArm⁻¹·qY(yaw)·qX(x+bend)·qZ(z) */
function bentArm(yaw, x, z, bend) {
  const arm = qMul(qY(yaw), qMul(qX(x), qZ(z)));
  const pre = qMul(qY(yaw), qMul(qX(x + bend), qZ(z)));
  return { arm, fore: qMul(qInv(arm), pre) };
}
export function fistHorseTwinPose(t) {
  const c = fistHorseTwinChannels(t);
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
  const RA = bentArm(rArmY, rArmX, rArmZ, rBend);
  // ---- 왼팔: 옆구리로 당겼다가 쌍권으로 앞(+Z) — 오른 직권과 대칭으로 수평하게 뻗는다 ----
  //      (주인공 양 손이 나란히 수평으로 나가고, 왼손목은 중립이라 손끝이 팔뚝과 일직선)
  const lShY = -0.06 * chL - 0.22 * dL;
  const lArmX = 0.42 * chL - 1.78 * dL;
  // 비틀림 동안 옆구리 자세를 붙잡아 주고, 쌍권에서는 오른팔과 같은 높이로 뻗는다
  const lArmY = -0.45 * twist + 0.30 * dL;
  const lArmZ = 0.04 * chL + 0.04 * dL;
  const lBend = -1.32 * chL - 0.10 * dL;
  const LA = bentArm(lArmY, lArmX, lArmZ, lBend);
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
export function fistHorseTwinHipsXZ(t) {
  const c = fistHorseTwinChannels(t);
  return [-0.01 * c.horse + 0.03 * c.lunge, -0.02 * c.horse + 0.14 * c.lunge];
}
function fistHorseTwinHipsAt(t, skels) {
  const pose = fistHorseTwinPose(t);
  const [x, z] = fistHorseTwinHipsXZ(t);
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
//  6) swim — 1.6s 루프: 자유형(크롤) 수영
//     · 앞쪽으로 눕힌 유선형 자세(허리·등이 자연스럽게 수평에 가깝고, 고개만 수면 위로 살짝).
//     · 어깨 롤과 몸통 회전에 맞춘 왼팔/오른팔 교차 스트로크:
//       입수(앞으로 뻗기) → 캐치/풀(물속 아래·뒤로 밀기) → 피니시(골반 옆) → 하이엘보 리커버리(바깥 위로 회수).
//     · 다리는 발등을 펴고 골반에서 출발하는 잔잔한 6비트형 교차 플러터 킥.
// ============================================================
const SWIM_DUR = 1.6;
// 키프레임은 phase(0..1) 주기 보간. 0=입수·뻗기, 0.25=수중 캐치/풀, 0.48=피니시 밀기, 0.72=리커버리 중간(높은 팔꿈치), 1.0=재입수
// armX 는 연속 단조 증가(-2.35 → +3.93 ≈ -2.35)로 회전해야 앞으로 뻗어 물속으로 당기고 등 위로 회수되는 정방향 자유형이 된다.
// (torsoPitch ≈ +0.86 rad 를 감안해 로컬 각도 기준: -3.05 가 머리 앞 수평, -0.85 가 수직 아래, +0.75 가 허리 뒤)
const SWIM_ARM_X = [
  [0.00, -3.05], // 입수 및 전방 글라이드
  [0.14, -2.55], // 캐치 시작(물 잡기)
  [0.28, -1.40], // 수중 풀(어깨 아래 지나기)
  [0.44, -0.25], // 피니시 푸시(허리 옆 밀어내기)
  [0.56,  0.55], // 물밖 출수
  [0.72,  1.82], // 리커버리 정점(팔꿈치 높이 들고 바깥으로)
  [0.86,  2.76], // 전방 스윙
  [1.00,  3.2331853], // -3.05 + 2π (주기 연속)
];
const SWIM_ARM_OUT = [ // 외전(바깥쪽으로 여는 정도, 양수 → Left +Z / Right -Z)
  [0.00, 0.16],
  [0.16, 0.24],
  [0.32, 0.18],
  [0.48, 0.16],
  [0.60, 0.56], // 물밖에서 바깥으로 크게 열어 어깨 충돌 없이 회수
  [0.74, 0.86], // 리커버리 정점
  [0.88, 0.44],
  [1.00, 0.16],
];
const SWIM_ARM_Y = [ // 어깨 내/외회전 (왼팔 기준 부호, 오른팔 반전) — 리커버리 때 손이 팔꿈치보다 낮게 수면 위를 스치도록
  [0.00, -0.10],
  [0.18, -0.25],
  [0.34,  0.30], // 풀 동안 몸쪽 아래로 쓸어내림
  [0.52,  0.15],
  [0.70,  1.15], // 하이엘보 리커버리: 팔꿈치가 위를 향하고 손끝은 아래/바깥으로 늘어짐
  [0.86,  0.55],
  [1.00, -0.10],
];
const SWIM_FORE = [ // 팔꿈치 굽힘(음수, X-)
  [0.00, -0.10], // 전방 신전
  [0.18, -0.45], // 캐치 굽힘
  [0.32, -0.78], // 풀 중간
  [0.46, -0.32], // 피니시 펴기
  [0.58, -0.25], // 출수
  [0.74, -1.35], // 하이엘보 리커버리
  [0.88, -0.52], // 입수 준비
  [1.00, -0.10],
];

function swimArm(ph, side) {
  // keyLerp 는 0..1 경계에서 첫 값과 끝 값을 이어 주므로, 단조 증가하는 armX 만 직접 구간 보간한다.
  const p = ph - Math.floor(ph);
  let armX = SWIM_ARM_X[0][1];
  for (let i = 0; i < SWIM_ARM_X.length - 1; i++) {
    const [a, va] = SWIM_ARM_X[i], [b, vb] = SWIM_ARM_X[i + 1];
    if (p >= a && p <= b) {
      const u = (p - a) / (b - a);
      armX = mix(va, vb, u * u * (3 - 2 * u));
      break;
    }
  }
  const out = keyLerp(SWIM_ARM_OUT, p);
  const ay = keyLerp(SWIM_ARM_Y, p);
  const bend = keyLerp(SWIM_FORE, p);
  const s = side === "Left" ? 1 : -1;
  return {
    arm: qMul(qX(armX), qMul(qZ(s * out), qY(s * ay))),
    fore: qX(bend),
  };
}

export function swimPose(t) {
  const ph = (t / SWIM_DUR) - Math.floor(t / SWIM_DUR);
  const phR = (ph + 0.5) % 1;
  const a = ph * TAU;
  const sin = Math.sin(a), cos = Math.cos(a);
  // 빠른 교차 플러터 킥(스트로크 1주기당 3왕복 = 6비트)
  const k = ph * TAU * 3;
  const kSin = Math.sin(k), kCos = Math.cos(k);
  const LA = swimArm(ph, "Left"), RA = swimArm(phR, "Right");
  // 호흡: 오른팔이 뒤로 빠지는 구간에 고개만 살짝 오른쪽으로 돌려 숨쉬는 리듬(완전 회전은 과하니 절제)
  const breath = Math.max(0, Math.sin(a - 1.15));
  const breathSmooth = breath * breath;
  // 어깨·몸통 롤: 스트로크에 따라 자연스럽게 기울어지며 골반 흔들림은 과하지 않게 절제
  const roll = -Math.sin(a - 0.35);
  return poseOf({
    Hips: qEuler(0.72 + 0.025 * Math.cos(2 * a), 0.045 * roll, 0.075 * roll),
    Spine: qEuler(0.13, 0.05 * roll, 0.055 * roll),
    Spine1: qEuler(0.10, 0.055 * roll, 0.065 * roll),
    Spine2: qEuler(0.08, 0.065 * roll, 0.075 * roll),
    Neck: qEuler(-0.44, -0.05 * roll - 0.14 * breathSmooth, -0.04 * roll),
    Head: qEuler(-0.34 + 0.03 * Math.sin(2 * a), -0.04 * roll - 0.28 * breathSmooth, -0.03 * breathSmooth),
    LeftShoulder: qEuler(0, -0.08 * cos, 0.08 + 0.06 * Math.max(0, -sin)),
    RightShoulder: qEuler(0, 0.08 * cos, -0.08 - 0.06 * Math.max(0, sin)),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    RightArm: RA.arm, RightForeArm: RA.fore,
    // 플러터 킥: 허벅지 위주 교차, 수평에 가깝게 뻗고 발목은 쭉 편다
    LeftUpLeg: qEuler(0.14 + 0.22 * kSin, 0, 0.035),
    RightUpLeg: qEuler(0.14 - 0.22 * kSin, 0, -0.035),
    LeftLeg: qX(0.14 + 0.20 * Math.max(0, -kCos)),
    RightLeg: qX(0.14 + 0.20 * Math.max(0, kCos)),
    LeftFoot: qX(0.55 + 0.10 * Math.max(0, kSin)),
    RightFoot: qX(0.55 + 0.10 * Math.max(0, -kSin)),
    LeftToeBase: qX(0.18), RightToeBase: qX(0.18),
  });
}
export function swimHips(t) {
  const a = (TAU * t) / SWIM_DUR;
  return [0.008 * Math.sin(a), 0.028 * Math.sin(2 * a), 0.014 * Math.cos(2 * a)];
}

// ============================================================
//  7) punch_1 ~ punch_4 — 0.5s 원샷: 범인의 기본 주먹질을 1타씩 분리한 단타 클립
//     punch_1 왼손 잽 · punch_2 오른손 스트레이트 · punch_3 왼손 횡훅(리메이크) · punch_4 오른손 어퍼컷(리메이크)
//     각 클립: 0.00–0.06 가드 준비 · 0.07–0.20 타격 정점(peak=0.20s, 40%) · 0.20–0.38 회수 · 0.38–0.50 중립 복귀
//     · 버튼 1회 = 1클립 = 피해 판정 1회. 콤보로 이어 칠 때는 다음 클립과 fade 0.08s 로 이어 붙인다.
//     · 끝 0.12s(0.38→0.50)는 모든 채널을 0(중립)으로 회수해 idle·walk 로의 페이드가 매끄럽다.
//     · Hips 높이는 punchStrikeHipsAt 이 두 리그 발바닥 최저점에 맞춰 계산한다.
// ============================================================
export const PUNCH_DUR = 0.5;
export const PUNCH_PEAK = 0.20;
const PUNCH_KEYS = {
  // 전체 전투 자세 엔벨로프: 0.06s 만에 가드, 끝 0.12s(0.38→0.50)는 중립으로 회수
  guard: [[0, 0], [0.06, 1], [0.38, 1], [PUNCH_DUR, 0]],
  // 타격 1회 펄스: 0.07s 준비 → 0.20s 정점(1.0) → 0.27s 잔심(0.9) → 0.40s 완전 회수
  hit: [[0, 0], [0.07, 0], [PUNCH_PEAK, 1], [0.27, 0.9], [0.40, 0], [PUNCH_DUR, 0]],
};
export const PUNCH_STRIKES = {
  1: { name: "punch_1", hand: "L", label: "왼손 잽", twist: -0.44, lean: 0.22, drive: 0, hook: 0 },
  2: { name: "punch_2", hand: "R", label: "오른손 스트레이트", twist: 0.56, lean: 0.30, drive: 0.85, hook: 0 },
  3: { name: "punch_3", hand: "L", label: "왼손 횡훅", twist: -0.50, lean: 0.26, drive: 0, hook: 0.65 },
  4: { name: "punch_4", hand: "R", label: "오른손 어퍼컷", twist: 0.68, lean: 0.38, drive: 1.0, hook: 0 },
};

export function punchStrikePose(t, n = 1) {
  if (n === 3) return hookPose(t);
  if (n === 4) return uppercutPose(t);
  const spec = PUNCH_STRIKES[n] || PUNCH_STRIKES[1];
  const g = easeKeys(PUNCH_KEYS.guard, t);
  const s = easeKeys(PUNCH_KEYS.hit, t);
  const lp = spec.hand === "L" ? s : 0;
  const rp = spec.hand === "R" ? s : 0;
  const lh = spec.hand === "L" ? spec.hook * s : 0;
  const tw = spec.twist * s;
  const lean = spec.lean * s;
  const rDrive = spec.drive * s;

  // 골반은 과하게 흔들지 않고 회전만 살짝 따라간다
  const hipsQ = qEuler(0.06 * lean, 0.24 * tw, 0);
  const spineQ = qEuler(0.18 * lean, 0.24 * tw, 0);
  const spine1Q = qEuler(0.16 * lean, 0.28 * tw, 0);
  const spine2Q = qEuler(0.12 * lean, 0.30 * tw, 0);
  // 고개는 정면 상대 고정
  const neckQ = qEuler(-0.14 * lean, -0.44 * tw, 0);
  const headQ = qEuler(-0.12 * lean, -0.44 * tw, 0);

  // 양팔: 기본은 턱 옆 가드(상완 앞으로 살짝 + 팔꿈치 굽힘), 뻗을 때 전방 정면으로 직선 신전
  const lShY = -0.26 * lp + 0.06 * rp;
  const rShY = 0.28 * rp - 0.06 * lp;
  const lArmX = -0.58 * g - 1.04 * lp + 0.18 * rp;
  const lArmY = -0.70 * tw - 0.22 * lh + 0.28 * lp; // 몸통 비틀림을 상쇄해 정면(+Z) 타격
  const lArmZ = 0.16 * g + 0.34 * lh - 0.08 * lp;
  const lBend = -1.62 * g + 1.48 * lp - 0.56 * lh;
  const LA = bentArm(lArmY, lArmX, lArmZ, Math.min(-0.08 * g, lBend));

  const rArmX = -0.58 * g - 1.06 * rp + 0.18 * lp;
  const rArmY = -0.72 * tw - 0.26 * rp;
  const rArmZ = -0.16 * g + 0.08 * rp;
  const rBend = -1.62 * g + 1.50 * rp;
  const RA = bentArm(rArmY, rArmX, rArmZ, Math.min(-0.08 * g, rBend));

  // 다리: 왼발 살짝 앞 스탠스, 오른 뒷발로 체중 추진
  const hipL = qEuler(-0.32 * g - 0.14 * rDrive, 0, 0.12 * g);
  const hipR = qEuler(0.18 * g + 0.16 * rDrive, 0, -0.12 * g);
  const kneeL = qX(0.38 * g + 0.12 * lean);
  const kneeR = qX(0.24 * g + 0.10 * rDrive);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * g));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-0.24 * g), qX(0.42 * rDrive)));
  const toeL = qX(-0.08 * g), toeR = qX(-0.24 * rDrive);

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
export function punchStrikeHipsAt(t, skels, n = 1) {
  if (n === 3) return strikeHipsAt(hookPose(t), hookHipsXZ(t), skels);
  if (n === 4) return strikeHipsAt(uppercutPose(t), uppercutHipsXZ(t), skels);
  const spec = PUNCH_STRIKES[n] || PUNCH_STRIKES[1];
  const s = easeKeys(PUNCH_KEYS.hit, t);
  const pose = punchStrikePose(t, n);
  const x = 0, z = (0.06 * spec.lean + 0.05 * spec.drive) * s;
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, z]);
    const low = Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right"));
    sum += low - 0.004;
  }
  return [x, -sum / skels.length, z];
}

// ============================================================
//  8) kick_1 ~ kick_3 — 0.5s 원샷: 범인의 기본 발길질을 1타씩 분리한 단타 클립
//     kick_1 왼발 앞차기 · kick_2 오른발 앞차기 · kick_3 왼발 돌려차기(리메이크)
//     각 클립: 0.00–0.06 가드 · 0.06–0.13 무릎 당김(chamber) · 0.20 타격 정점(ext=1.0, 40%)
//     · 0.20–0.36 회수 · 0.38–0.50 중립 복귀
//     · 디딤발은 월드 기준 발바닥이 지면(y=0)에 고정되도록 kickStrikeHipsAt 이 높이를 맞춘다.
// ============================================================
export const KICK_DUR = 0.5;
export const KICK_PEAK = 0.20;
const KICK_KEYS = {
  guard: [[0, 0], [0.06, 1], [0.38, 1], [KICK_DUR, 0]],
  // 무릎 당김: 0.13s 에 다 들고 정점(0.20)까지 유지한 뒤 0.28s 에 접고 0.38s 에 내려놓는다
  chamber: [[0, 0], [0.06, 0], [0.13, 1], [KICK_PEAK, 1], [0.28, 0.85], [0.38, 0], [KICK_DUR, 0]],
  // 뻗기: 0.13s 준비 → 0.20s 정점(1.0) → 0.26s 잔심(0.92) → 0.36s 회수
  ext: [[0, 0], [0.13, 0], [KICK_PEAK, 1], [0.26, 0.92], [0.36, 0], [KICK_DUR, 0]],
  // 차는 쪽 반대로 체중이 실리며 디딤발 쪽 골반이 살짝 밀림
  shift: [[0, 0], [0.07, 0], [KICK_PEAK, 1], [0.28, 0.8], [0.40, 0], [KICK_DUR, 0]],
};
export const KICK_STRIKES = {
  1: { name: "kick_1", side: "L", label: "왼발 앞차기", lift: 1.0, shift: 1.0, twist: -0.34, leanBack: 1.0 },
  2: { name: "kick_2", side: "R", label: "오른발 앞차기", lift: 1.0, shift: 1.0, twist: 0.36, leanBack: 1.0 },
  3: { name: "kick_3", side: "L", label: "왼발 돌려차기", lift: 1.06, shift: 1.12, twist: -0.42, leanBack: 1.20 },
};

export function kickStrikePose(t, n = 1) {
  if (n === 3) return roundhousePose(t);
  const spec = KICK_STRIKES[n] || KICK_STRIKES[1];
  const g = easeKeys(KICK_KEYS.guard, t);
  const c = easeKeys(KICK_KEYS.chamber, t);
  const e = easeKeys(KICK_KEYS.ext, t);
  const s = easeKeys(KICK_KEYS.shift, t);
  const lb = spec.leanBack * s;
  const tw = spec.twist * s;
  const left = spec.side === "L";
  const lc = left ? c : 0, le = left ? e : 0;
  const rc = left ? 0 : c, re = left ? 0 : e;

  // 상체는 발이 나갈 때 자연스럽게 뒤로 젖혀 균형 잡고, 고개는 상대를 정면 주시
  const hipsQ = qEuler(-0.08 * lb, 0.22 * tw, 0);
  const spineQ = qEuler(0.08 * g - 0.18 * lb, 0.18 * tw, 0);
  const spine1Q = qEuler(0.05 * g - 0.16 * lb, 0.16 * tw, 0);
  const spine2Q = qEuler(0.03 * g - 0.10 * lb, 0.12 * tw, 0);
  const neckQ = qEuler(-0.06 * g + 0.16 * lb, -0.26 * tw, 0);
  const headQ = qEuler(-0.06 * g + 0.18 * lb, -0.26 * tw, 0);

  // 양팔: 기본 가드를 올린 상태에서 차는 쪽 팔은 바깥·뒤로 저어 반동 균형을 맞춘다
  const LA = bentArm(0, -0.42 * g + 0.65 * le - 0.22 * re, 0.22 * g + 0.28 * le + 0.18 * re, -1.25 * g + 0.55 * le);
  const RA = bentArm(0, -0.42 * g + 0.65 * re - 0.22 * le, -0.22 * g - 0.28 * re - 0.18 * le, -1.25 * g + 0.55 * re);

  // 다리: 차는 쪽은 허벅지를 높이 들고 무릎을 접었다가 앞으로 뻗고, 디딤발은 살짝만 굽혀 지탱
  const lLift = Math.min(1.22, lc * 1.15 * spec.lift);
  const rLift = Math.min(1.22, rc * 1.15 * spec.lift);
  const lKneeFlex = 0.20 * g + Math.max(0, lc - le * 0.92) * 1.45 - 0.14 * le;
  const rKneeFlex = 0.20 * g + Math.max(0, rc - re * 0.92) * 1.45 - 0.14 * re;

  const hipL = qEuler(-0.06 * g - 1.25 * lLift + 0.16 * rc, 0, 0.08 * g + 0.06 * lc);
  const hipR = qEuler(-0.06 * g - 1.25 * rLift + 0.16 * lc, 0, -0.08 * g - 0.06 * rc);
  const kneeL = qX(Math.max(0.04, lKneeFlex));
  const kneeR = qX(Math.max(0.04, rKneeFlex));

  // 디딤발은 월드 기준 바닥에 수평, 차는 발은 발등을 쭉 밀거나 발끝을 세운다
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const lGround = Math.max(0, 1 - lc * 3.0);
  const rGround = Math.max(0, 1 - rc * 3.0);
  const footLFlat = qInv(legChain(hipL, kneeL));
  const footRFlat = qInv(legChain(hipR, kneeR));
  const footL = lGround > 0.5 ? footLFlat : qX(-0.18 * le + 0.42 * (lc - le));
  const footR = rGround > 0.5 ? footRFlat : qX(-0.18 * re + 0.42 * (rc - re));
  const toeL = qX(0.18 * Math.max(0, lc - le) - 0.12 * le);
  const toeR = qX(0.18 * Math.max(0, rc - re) - 0.12 * re);

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qEuler(0, 0, 0.06 * g + 0.06 * lc),
    RightShoulder: qEuler(0, 0, -0.06 * g - 0.06 * rc),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    RightArm: RA.arm, RightForeArm: RA.fore,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: toeL,
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: toeR,
  });
}
export function kickStrikeHipsAt(t, skels, n = 1) {
  if (n === 3) return roundhouseHipsAt(t, skels);
  const spec = KICK_STRIKES[n] || KICK_STRIKES[1];
  const s = easeKeys(KICK_KEYS.shift, t);
  const pose = kickStrikePose(t, n);
  const x = (spec.side === "L" ? -0.055 : 0.055) * spec.shift * s;
  const z = -0.02 * spec.leanBack * s;
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, z]);
    const low = Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right"));
    sum += low - 0.004;
  }
  return [x, -sum / skels.length, z];
}

// ============================================================
//  9) 리메이크 단타 3종 — punch_3 왼손 횡훅 · punch_4 오른손 어퍼컷 · kick_3 왼발 돌려차기
//     · 나머지 단타 4종(punch_1·2, kick_1·2)과 기존 6클립은 예전 코드 경로를 그대로 쓴다 → 바이트 동일.
//     · 팔·다리는 "월드 방향 목표"(rest 아래 -Y 를 목표 방향으로 옮기는 최소 회전)로 저작한다:
//       상완·전완·허벅지·정강이 방향을 각각 따로 주므로 팔꿈치·무릎 굽힘과 실루엣이 그대로 결정된다.
//     · 모든 채널은 기존 엔벨로프(guard·hit / guard·chamber·ext) 안에서만 움직여 0.20s 정점 ·
//       끝 0.12s 중립 복귀 · 시작/끝 0 을 지킨다.
// ============================================================
const _DEG = Math.PI / 180;
const _DOWN = [0, -1, 0];
const _norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** 방위(0=정면 +Z, + = 캐릭터 왼쪽 +X)·고도(+ = 위) 단위 방향 */
const _dirAzEl = (azDeg, elDeg) => {
  const a = azDeg * _DEG, e = elDeg * _DEG, c = Math.cos(e);
  return [Math.sin(a) * c, Math.sin(e), Math.cos(a) * c];
};
/** rest 아래(-Y) 방향을 dir 로 옮기는 최소 회전 */
function _qFromDown(dir) {
  const d = _norm3(dir), dot = -d[1];
  if (dot > 0.999999) return QID;
  if (dot < -0.999999) return qX(Math.PI);
  const ax = _norm3([-d[2], 0, d[0]]);
  return qAxis(ax[0], ax[1], ax[2], Math.acos(Math.max(-1, Math.min(1, dot))));
}
const _blendDir = (weights, dirs) => {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < dirs.length; i++) { const w = weights[i]; if (!w) continue; x += dirs[i][0] * w; y += dirs[i][1] * w; z += dirs[i][2] * w; }
  return _norm3([x, y, z]);
};
const _rotDown = (q) => qRot(q, _DOWN);
// 가드 자세의 팔 방향 (기존 punch/kick 가드 bentArm 의 g=1 자세와 같은 방향)
const PUNCH_GUARD_L = { arm: _rotDown(qMul(qX(-0.58), qZ(0.16))), fore: _rotDown(qMul(qX(-2.20), qZ(0.16))) };
const PUNCH_GUARD_R = { arm: _rotDown(qMul(qX(-0.58), qZ(-0.16))), fore: _rotDown(qMul(qX(-2.20), qZ(-0.16))) };
const KICK_GUARD_L = { arm: _rotDown(qMul(qX(-0.42), qZ(0.22))), fore: _rotDown(qMul(qX(-1.67), qZ(0.22))) };
const KICK_GUARD_R = { arm: _rotDown(qMul(qX(-0.42), qZ(-0.22))), fore: _rotDown(qMul(qX(-1.67), qZ(-0.22))) };

/** 단타 발바닥 접지: 두 리그의 최저 발바닥(왼·오른발 중 더 낮은 쪽)을 지면 0.004m 에 맞춘 Hips 높이 */
function strikeHipsAt(pose, xz, skels) {
  const [x, z] = xz;
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, z]);
    const low = Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right"));
    sum += low - 0.004;
  }
  return [x, -sum / skels.length, z];
}

// ------------------------------------------------------------
//  9-1) punch_3 — 왼손 큰 횡훅 (Left Wide Hook)
//     0.06–0.11 왼팔을 어깨 높이 옆으로 활짝 벌린 와인드업(몸은 살짝 왼쪽으로 열림)
//     → 0.20 정점: 팔꿈치 약 100° 로 접어 어깨 높이 수평 호를 그리며 정면을 가로질러 감김 +
//        상체 · 골반을 오른쪽으로 크게 비틀어(왼어깨가 앞으로) 왼손이 정면 중앙을 지나고 오른손은 턱 가드.
// ------------------------------------------------------------
const HOOK_WIND_KEYS = [[0, 0], [0.05, 0.60], [0.10, 1.0], [0.145, 0.50], [PUNCH_PEAK, 0], [0.27, 0], [0.40, 0], [PUNCH_DUR, 0]];
const HOOK_DIRS = {
  windL: { arm: _dirAzEl(100, 6), fore: _dirAzEl(78, 12) },      // 왼팔: 어깨 높이 옆으로(살짝 뒤까지) 활짝 (살짝 굽힘)
  strikeL: { arm: _dirAzEl(35, 8), fore: _dirAzEl(-50, 12) },     // 왼팔: 수평 호를 그리며 정면 중앙을 가로질러 감김 (팔꿈치 안쪽 ~95°, 주먹은 몸 앞 중앙선)
  strikeR: { arm: _norm3([-0.14, -0.86, 0.49]), fore: _norm3([0.16, 0.86, 0.48]) }, // 오른팔: 턱 가드
};
function hookPose(t) {
  const g = easeKeys(PUNCH_KEYS.guard, t);
  const s = easeKeys(PUNCH_KEYS.hit, t);
  const w = easeKeys(HOOK_WIND_KEYS, t);
  // 몸통: 와인드업에서 살짝 왼쪽으로 열었다가(+) 타격에서 오른쪽으로 크게 비틀린다(음수 = 왼어깨 앞)
  const tw = -1.04 * s + 0.24 * w;
  const lean = 0.24 * s - 0.05 * w;
  const hipsQ = qEuler(0.05 * lean, 0.26 * tw, 0);
  const spineQ = qEuler(0.17 * lean, 0.24 * tw, 0);
  const spine1Q = qEuler(0.16 * lean, 0.27 * tw, 0);
  const spine2Q = qEuler(0.12 * lean, 0.28 * tw, 0);
  const neckQ = qEuler(-0.11 * lean, -0.42 * tw, 0);   // 고개는 상대 정면 고정
  const headQ = qEuler(-0.10 * lean, -0.42 * tw, 0);
  const W_sp3 = qMul(qMul(qMul(qMul(hipsQ, spineQ), spine1Q), spine2Q), QID);
  const lShQ = qY(-0.28 * s + 0.14 * w);
  const rShQ = qY(0.10 * s);
  const W_lSh = qMul(W_sp3, lShQ), W_rSh = qMul(W_sp3, rShQ);
  // 상태 가중치: rest(1-g) · 와인드업 · 타격 · 가드
  const wr = 1 - g, ww = g * w * (1 - s), ws = g * s, wg = g * Math.max(0, 1 - w - s);
  const WL = [wr, ww, ws, wg];
  const W_lArm = _qFromDown(_blendDir(WL, [_DOWN, HOOK_DIRS.windL.arm, HOOK_DIRS.strikeL.arm, PUNCH_GUARD_L.arm]));
  const W_lFore = _qFromDown(_blendDir(WL, [_DOWN, HOOK_DIRS.windL.fore, HOOK_DIRS.strikeL.fore, PUNCH_GUARD_L.fore]));
  const W_rArm = _qFromDown(_blendDir(WL, [_DOWN, PUNCH_GUARD_R.arm, HOOK_DIRS.strikeR.arm, PUNCH_GUARD_R.arm]));
  const W_rFore = _qFromDown(_blendDir(WL, [_DOWN, PUNCH_GUARD_R.fore, HOOK_DIRS.strikeR.fore, PUNCH_GUARD_R.fore]));
  // 다리: 왼발 살짝 앞 스탠스 + 훅 회전에 맞춰 뒷발(오른발)이 발끝으로 돌아 축을 받친다
  const hipL = qEuler(-0.32 * g - 0.05 * w, 0, 0.12 * g);
  const hipR = qEuler(0.18 * g, 0, -0.12 * g);
  const kneeL = qX(0.38 * g + 0.10 * s);
  const kneeR = qX(0.24 * g + 0.16 * s);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * g + 0.24 * s));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.24 * g - 0.55 * s));
  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: lShQ, RightShoulder: rShQ,
    LeftArm: qMul(qInv(W_lSh), W_lArm), LeftForeArm: qMul(qInv(W_lArm), W_lFore),
    RightArm: qMul(qInv(W_rSh), W_rArm), RightForeArm: qMul(qInv(W_rArm), W_rFore),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.08 * g),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.30 * s),
  });
}
function hookHipsXZ(t) {
  const s = easeKeys(PUNCH_KEYS.hit, t);
  return [0, 0.055 * s];
}

// ------------------------------------------------------------
//  9-2) punch_4 — 오른손 어퍼컷 (Right Uppercut)
//     0.06–0.13 상체와 골반을 낮게 웅크리고 오른팔을 옆구리 아래로 떨어뜨림(무릎 굽힘·오른 어깨 처짐)
//     → 0.20 정점: 무릎·허리를 펴며 오른팔을 아래에서 위로 크게 치켜올림(팔꿈치 ~98° · 오른손이 턱 앞) +
//        오른 어깨 회전 · 왼팔은 옆구리 뒤로 당겨 반동. 뒷발 뒤꿈치가 들린다.
// ------------------------------------------------------------
const UPPERCUT_LOAD_KEYS = [[0, 0], [0.05, 0.65], [0.09, 1.0], [0.13, 0.90], [0.17, 0.38], [PUNCH_PEAK, 0], [0.27, 0], [0.40, 0], [PUNCH_DUR, 0]];
const UPPERCUT_DIRS = {
  loadR: { arm: _norm3([-0.25, -0.85, -0.45]), fore: _norm3([-0.10, -0.60, 0.79]) },  // 오른팔: 아래·뒤로 처진 챔버
  strikeR: { arm: _norm3([-0.02, -0.12, 0.99]), fore: _norm3([0.00, 0.90, 0.44]) }, // 오른팔: 아래→앞위로 치켜올림 (팔꿈치 안쪽 ~110°)
  strikeL: { arm: _norm3([0.30, -0.68, -0.67]), fore: _norm3([-0.15, -0.55, 0.82]) }, // 왼팔: 뒤로 당김 (팔꿈치 안쪽 ~77°)
};
function uppercutPose(t) {
  const g = easeKeys(PUNCH_KEYS.guard, t);
  const s = easeKeys(PUNCH_KEYS.hit, t);
  const d = easeKeys(UPPERCUT_LOAD_KEYS, t);
  // 몸통: 웅크릴 때 앞으로 숙이고 오른 어깨를 떨어뜨렸다가(roll +), 정점에서 살짝 젖히며 오른 어깨를 앞·위로 민다
  const hipsQ = qEuler(0.12 * d - 0.02 * s, 0.16 * s - 0.04 * d, 0.05 * d - 0.02 * s);
  const spineQ = qEuler(0.22 * d - 0.05 * s, 0.17 * s - 0.03 * d, 0.05 * d - 0.02 * s);
  const spine1Q = qEuler(0.18 * d - 0.05 * s, 0.17 * s - 0.03 * d, 0.04 * d - 0.01 * s);
  const spine2Q = qEuler(0.12 * d - 0.03 * s, 0.17 * s - 0.03 * d, 0.03 * d - 0.01 * s);
  const neckQ = qEuler(-0.20 * d + 0.06 * s, -0.24 * s + 0.05 * d, -0.08 * d);
  const headQ = qEuler(-0.14 * d + 0.05 * s, -0.26 * s + 0.05 * d, -0.06 * d);
  const W_sp3 = qMul(qMul(qMul(qMul(hipsQ, spineQ), spine1Q), spine2Q), QID);
  const lShQ = qY(-0.12 * s + 0.06 * d);
  const rShQ = qMul(qY(0.24 * s), qZ(-0.26 * s + 0.12 * d));
  const W_lSh = qMul(W_sp3, lShQ), W_rSh = qMul(W_sp3, rShQ);
  const wr = 1 - g, wl = g * d * (1 - s), ws = g * s, wg = g * Math.max(0, 1 - d - s);
  const W_rArm = _qFromDown(_blendDir([wr, wl, ws, wg], [_DOWN, UPPERCUT_DIRS.loadR.arm, UPPERCUT_DIRS.strikeR.arm, PUNCH_GUARD_R.arm]));
  const W_rFore = _qFromDown(_blendDir([wr, wl, ws, wg], [_DOWN, UPPERCUT_DIRS.loadR.fore, UPPERCUT_DIRS.strikeR.fore, PUNCH_GUARD_R.fore]));
  const W_lArm = _qFromDown(_blendDir([wr, wl, ws, wg], [_DOWN, PUNCH_GUARD_L.arm, UPPERCUT_DIRS.strikeL.arm, PUNCH_GUARD_L.arm]));
  const W_lFore = _qFromDown(_blendDir([wr, wl, ws, wg], [_DOWN, PUNCH_GUARD_L.fore, UPPERCUT_DIRS.strikeL.fore, PUNCH_GUARD_L.fore]));
  // 다리: 웅크림(d)에서 양 무릎을 깊게 굽혔다가 정점에서 펴며 몸이 솟는다
  const hipL = qEuler(-0.32 * g - 0.18 * d, 0, 0.12 * g);
  const hipR = qEuler(0.18 * g - 0.16 * d, 0, -0.12 * g);
  const kneeL = qX(0.38 * g + 0.32 * d);
  const kneeR = qX(0.24 * g + 0.30 * d);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * g));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-0.24 * g), qX(0.80 * s)));
  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: lShQ, RightShoulder: rShQ,
    LeftArm: qMul(qInv(W_lSh), W_lArm), LeftForeArm: qMul(qInv(W_lArm), W_lFore),
    RightArm: qMul(qInv(W_rSh), W_rArm), RightForeArm: qMul(qInv(W_rArm), W_rFore),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.08 * g),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.40 * s),
  });
}
function uppercutHipsXZ(t) {
  const s = easeKeys(PUNCH_KEYS.hit, t);
  const d = easeKeys(UPPERCUT_LOAD_KEYS, t);
  return [0, 0.05 * s + 0.03 * d];
}

// ------------------------------------------------------------
//  9-3) kick_3 — 왼발 돌려차기 (Left Roundhouse Kick)
//     · 디딤발(오른발)은 바닥에 두고 발끝을 오른쪽으로 돌려 축을 받치며, 골반(Hips)·척추를 오른쪽으로 크게
//       열어 비튼다(Y-). 상체는 반대로 왼쪽·뒤로 젖혀 균형을 잡고 고개는 상대를 향한다(카운터 회전).
//     · 왼다리: 0.06–0.13 무릎을 옆(정면 왼쪽)으로 들어 정강이를 접은 챔버 → 0.20 정점: 왼 다리를
//       정면 상단을 가로질러 오른쪽 앞으로 뻗어 후려찬다(허벅지·정강이 방향을 방위/고도로 직접 저작).
//     · 양팔: 왼팔은 뒤·왼쪽으로 크게 저어 반동, 오른팔은 몸 앞으로 들어 균형을 잡는다.
// ------------------------------------------------------------
const ROUND_TURN_KEYS = [[0, 0], [0.06, 0], [0.13, 0.50], [KICK_PEAK, 1.0], [0.26, 0.95], [0.36, 0], [KICK_DUR, 0]];
// 돌려차기 진행: 0-0.13 챔버(정면 왼쪽에서 무릎을 세움) → 0.20 정점(정면 상단) → 0.27 오른쪽으로 계속 후려 넘김(팔로스루)
const ROUND_SWING_KEYS = [[0, 0], [0.06, 0], [0.13, 0], [KICK_PEAK, 1.0], [0.27, 1.22], [KICK_DUR, 1.22]];
const ROUND_DIRS = {
  thighC: { az: 68, el: 12 }, shinC: { az: 50, el: -55 },   // 챔버: 허벅지를 옆으로 들고 무릎을 접음
  thighP: { az: -16, el: 16 }, shinP: { az: -4, el: 8 },    // 정점: 정면 상단을 가로질러 오른쪽 앞으로 후려차기
  lArm: _norm3([0.72, -0.30, -0.62]), lFore: _norm3([0.40, -0.55, -0.73]),   // 왼팔: 뒤·왼쪽으로 저음
  rArm: _norm3([-0.30, -0.15, 0.94]), rFore: _norm3([0.45, 0.25, 0.86]),     // 오른팔: 앞으로 들어 균형
};
function roundhousePose(t) {
  const g = easeKeys(KICK_KEYS.guard, t);
  const c = easeKeys(KICK_KEYS.chamber, t);
  const q = easeKeys(ROUND_SWING_KEYS, t);
  const qs = Math.min(q, 1);            // 0.20 이후에는 팔로스루(q>1) 동안 고도·굽힘은 정점 값을 유지
  const k = easeKeys(ROUND_TURN_KEYS, t);
  // 몸통: 골반·척추를 오른쪽으로 크게 비틀고(Y-), 왼쪽·뒤로 젖힘(Z- = 왼쪽 기울기, X- = 뒤로)
  const hipsQ = qEuler(-0.03 * k, -0.72 * k, -0.06 * k);
  const spineQ = qEuler(-0.05 * k, -0.14 * k, -0.05 * k);
  const spine1Q = qEuler(-0.05 * k, -0.14 * k, -0.05 * k);
  const spine2Q = qEuler(-0.04 * k, -0.14 * k, -0.05 * k);
  const neckQ = qEuler(0.08 * k, 0.55 * k, 0.04 * k);
  const headQ = qEuler(0.04 * k, 0.45 * k, 0.03 * k);
  const W_sp3 = qMul(qMul(qMul(qMul(hipsQ, spineQ), spine1Q), spine2Q), QID);
  const lShQ = qMul(qY(0.10 * k), qZ(0.06 * g + 0.08 * k));
  const rShQ = qMul(qY(0.12 * k), qZ(-0.06 * g - 0.08 * k));
  const W_lSh = qMul(W_sp3, lShQ), W_rSh = qMul(W_sp3, rShQ);
  const wr = 1 - g, wg = g * (1 - k), wb = g * k;
  const WA = [wr, wb, wg];
  const W_lArm = _qFromDown(_blendDir(WA, [_DOWN, ROUND_DIRS.lArm, KICK_GUARD_L.arm]));
  const W_lFore = _qFromDown(_blendDir(WA, [_DOWN, ROUND_DIRS.lFore, KICK_GUARD_L.fore]));
  const W_rArm = _qFromDown(_blendDir(WA, [_DOWN, ROUND_DIRS.rArm, KICK_GUARD_R.arm]));
  const W_rFore = _qFromDown(_blendDir(WA, [_DOWN, ROUND_DIRS.rFore, KICK_GUARD_R.fore]));
  // 왼다리(차는 다리): 허벅지·정강이 방향을 방위(챔버 → 정점 → 팔로스루)와 고도로 직접 저작
  const azT = ROUND_DIRS.thighC.az + (ROUND_DIRS.thighP.az - ROUND_DIRS.thighC.az) * q;
  const elT = -90 + (ROUND_DIRS.thighC.el + 90) * c + (ROUND_DIRS.thighP.el - ROUND_DIRS.thighC.el) * qs * c;
  const azS = ROUND_DIRS.shinC.az + (ROUND_DIRS.shinP.az - ROUND_DIRS.shinC.az) * q;
  const elS = -90 + (ROUND_DIRS.shinC.el + 90) * c + (ROUND_DIRS.shinP.el - ROUND_DIRS.shinC.el) * qs * c;
  const W_lThigh = _qFromDown(_dirAzEl(azT, elT));
  const W_lShin = _qFromDown(_dirAzEl(azS, elS));
  const point = c * (0.80 + 0.50 * qs);        // 발등을 펴 정강이 쪽으로 (인스텝)
  // 오른다리(디딤발): 몸이 열린 만큼 무릎을 살짝 굽힌 축, 발끝은 오른쪽으로 돌아 바닥에 평평
  const W_rThigh = _qFromDown(_norm3([0, -1, 0.16 * k]));
  const W_rShin = _qFromDown(_norm3([0, -1, -0.16 * k]));
  const W_rFoot = qY(-0.55 * k);
  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: lShQ, RightShoulder: rShQ,
    LeftArm: qMul(qInv(W_lSh), W_lArm), LeftForeArm: qMul(qInv(W_lArm), W_lFore),
    RightArm: qMul(qInv(W_rSh), W_rArm), RightForeArm: qMul(qInv(W_rArm), W_rFore),
    LeftUpLeg: qMul(qInv(hipsQ), W_lThigh), LeftLeg: qMul(qInv(W_lThigh), W_lShin),
    LeftFoot: qX(point), LeftToeBase: qX(0.10 * qs * c),
    RightUpLeg: qMul(qInv(hipsQ), W_rThigh), RightLeg: qMul(qInv(W_rThigh), W_rShin),
    RightFoot: qMul(qInv(W_rShin), W_rFoot), RightToeBase: QID,
  });
}
function roundhouseHipsAt(t, skels) {
  const k = easeKeys(ROUND_TURN_KEYS, t);
  return strikeHipsAt(roundhousePose(t), [-0.07 * k, -0.02 * k], skels);
}

// ------------------------------------------------------------
//  fist_horse_twin 2연타 메타 (공용 클립 라이브러리의 첫 다단타격 메타)
//  · 타격 정점은 STRIKE_KEYS 의 실제 키프레임 봉우리(0.05s 간격 45키)를 FK 로 실측해 맞췄다.
//    - 1타 오른 직권(pR): 0.80s 에 pR=1.00 · 오른 손목 앞(+Z) 최대 0.750 · 어깨→손목 0.702
//    - 2타 활보 쌍권(dR·dL + lunge): 1.55s 에 dR=1.00 · 1.55~1.72s 홀드, 오른손 +Z 최대 0.785(1.55s)
//  · 잔심 홀드(1.55~1.72s)가 풀려 중립으로 돌아가기 시작하는 1.85s 부터 행동 캔슬을 연다
//    (길이 2.2s 의 0.35s 전 — palm_strike 2.4s→cancelAfter 2.05 와 같은 규격).
//  · dmgRatio 합 = 0.35 + 0.65 = 1.00 (1타 직권보다 쌍권 폭발에 65% 를 싣는다).
// ------------------------------------------------------------
export const FIST_HORSE_TWIN_META = {
  role: "family",
  weapon: "unarmed",
  cancelAfter: 1.85,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.80, dmgRatio: 0.35, sfx: "hit", stagger: 0.25 },
    { t: 1.55, dmgRatio: 0.65, sfx: "heavy", stagger: 0.55 },
  ],
};

export const PUNCH_COMBO = ["punch_1", "punch_2", "punch_3", "punch_4"];
export const KICK_COMBO = ["kick_1", "kick_2", "kick_3"];
/** 7개 단타 기본 공격 클립 메타 (런타임 src/game/basic-attack.js 와 같은 이름·순서) */
export const BASIC_ATTACK_CLIPS = [
  ...Object.values(PUNCH_STRIKES).map((s) => ({ name: s.name, kind: "punch", hand: s.hand, label: s.label, duration: PUNCH_DUR, peak: PUNCH_PEAK, loop: false })),
  ...Object.values(KICK_STRIKES).map((s) => ({ name: s.name, kind: "kick", hand: s.side, label: s.label, duration: KICK_DUR, peak: KICK_PEAK, loop: false })),
];

/** 13개 공용 클립 정의 → writeAnimsGltf 입력 형식 */
export function buildClips() {
  const idle = bakeClip({ name: "idle", duration: 2.4, keys: 25, poseFn: idlePose, hipsFn: idleHips, loop: true });
  const walk = bakeClip({ name: "walk", duration: 1.0, keys: 33, poseFn: walkPose, hipsFn: (t) => walkHipsAt(t, SKELS), loop: true });
  const bow = bakeClip({ name: "bow", duration: 2.0, keys: 25, poseFn: bowPose, hipsFn: bowHips, loop: false });
  const test_raise_arms = bakeClip({ name: "test_raise_arms", duration: 2.0, keys: 25, poseFn: testRaisePose, hipsFn: testRaiseHips, loop: false });
  const fist_horse_twin = bakeClip({ name: "fist_horse_twin", duration: 2.2, keys: 45, poseFn: fistHorseTwinPose, hipsFn: (t) => fistHorseTwinHipsAt(t, SKELS), loop: false });
  const swim = bakeClip({ name: "swim", duration: SWIM_DUR, keys: 33, poseFn: swimPose, hipsFn: swimHips, loop: true });
  // 단타 기본 공격: 0.5s · 21키(0.025s 간격) → 정점 0.20s 가 정확히 샘플(index 8)에 잡힌다
  const punches = [1, 2, 3, 4].map((n) => bakeClip({
    name: `punch_${n}`, duration: PUNCH_DUR, keys: 21,
    poseFn: (t) => punchStrikePose(t, n), hipsFn: (t) => punchStrikeHipsAt(t, SKELS, n), loop: false,
  }));
  const kicks = [1, 2, 3].map((n) => bakeClip({
    name: `kick_${n}`, duration: KICK_DUR, keys: 21,
    poseFn: (t) => kickStrikePose(t, n), hipsFn: (t) => kickStrikeHipsAt(t, SKELS, n), loop: false,
  }));
  return [idle, walk, bow, test_raise_arms, fist_horse_twin, swim, ...punches, ...kicks];
}

export const CLIP_META = [
  { name: "idle", duration: 2.4, loop: true },
  { name: "walk", duration: 1.0, loop: true },
  { name: "bow", duration: 2.0, loop: false },
  { name: "test_raise_arms", duration: 2.0, loop: false },
  { name: "fist_horse_twin", duration: 2.2, loop: false, ...FIST_HORSE_TWIN_META },
  { name: "swim", duration: SWIM_DUR, loop: true },
  ...BASIC_ATTACK_CLIPS.map((c) => ({ name: c.name, duration: c.duration, loop: false, peak: c.peak, kind: c.kind, hand: c.hand, label: c.label })),
];
