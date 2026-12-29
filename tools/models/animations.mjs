// tools/models/animations.mjs — 공용 Mixamo 클립 4종 (idle · walk · bow · raise_arms)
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
  BONE_NAMES, MIXAMO_PREFIX as P, qMul, qX, qY, qZ, qEuler, QID, clamp, ss, fk,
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
    Hips: qEuler(0.02, -0.09 * cos, 0.035 * sin),
    LeftUpLeg: qX(-WALK_LEG * cos),
    RightUpLeg: qX(-WALK_LEG * cos2),
    LeftLeg: qX(keyLerp(KNEE_KEYS, ph)),
    RightLeg: qX(keyLerp(KNEE_KEYS, half)),
    LeftFoot: qX(keyLerp(FOOT_KEYS, ph)),
    RightFoot: qX(keyLerp(FOOT_KEYS, half)),
    LeftToeBase: qX(keyLerp(TOE_KEYS, ph)),
    RightToeBase: qX(keyLerp(TOE_KEYS, half)),
    // 몸통: 골반 비틀림(yaw)에 맞서 어깨가 역회전, 살짝 앞으로 기울임
    Spine: qEuler(0.035 + 0.008 * Math.cos(2 * a), 0.030 * cos, -0.015 * sin),
    Spine1: qEuler(0.020, 0.040 * cos, -0.012 * sin),
    Spine2: qEuler(0.015, 0.045 * cos, -0.010 * sin),
    Neck: qEuler(-0.025, -0.035 * cos, 0.008 * sin),
    Head: qEuler(-0.030 + 0.012 * Math.cos(2 * a), -0.045 * cos, 0.008 * sin),
    LeftShoulder: qY(0.040 * cos),
    RightShoulder: qY(0.040 * cos),
    // 팔: 다리와 반대 위상 스윙 + 살짝 외전(소매가 몸통을 뚫지 않게)
    // 왼팔(석장 든 쪽)은 스윙을 살짝 줄이고 팔꿈치를 조금 더 굽혀 석장 끝이 바닥을 긁지 않게 한다
    LeftArm: qEuler(0.14 * cos - 0.03, 0, 0.10),
    RightArm: qEuler(-0.20 * cos - 0.03, 0, -0.085),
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
    // 외전 ~135° + 살짝 뒤로 젖힌 활짝 든 자세, 팔꿈치 미세 굽힘.
    // 손목은 안쪽으로 살짝 접어(왼손의 석장이 얼굴 앞을 가로지르지 않고 머리 위로 비스듬히 솟게)
    LeftArm: qMul(qZ(1.95 * k), qX(0.40 * k)),
    RightArm: qMul(qZ(-1.95 * k), qX(0.40 * k)),
    LeftForeArm: qX(-0.06 * k),
    RightForeArm: qX(-0.06 * k),
    LeftHand: qZ(-1.05 * k),
    RightHand: qZ(1.05 * k),
  });
}
export function raiseHips(t) {
  const k = easeKeys(RAISE_ENV, t);
  return [0, 0.004 * k, 0];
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
  const x = 0.008 * Math.sin(t * TAU);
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

/** 4개 공용 클립 정의 → writeAnimsGltf 입력 형식 */
export function buildClips() {
  const idle = bakeClip({ name: "idle", duration: 2.4, keys: 25, poseFn: idlePose, hipsFn: idleHips, loop: true });
  const walk = bakeClip({ name: "walk", duration: 1.0, keys: 33, poseFn: walkPose, hipsFn: (t) => walkHipsAt(t, SKELS), loop: true });
  const bow = bakeClip({ name: "bow", duration: 2.0, keys: 25, poseFn: bowPose, hipsFn: bowHips, loop: false });
  const raise_arms = bakeClip({ name: "raise_arms", duration: 2.0, keys: 25, poseFn: raisePose, hipsFn: raiseHips, loop: false });
  return [idle, walk, bow, raise_arms];
}

export const CLIP_META = [
  { name: "idle", duration: 2.4, loop: true },
  { name: "walk", duration: 1.0, loop: true },
  { name: "bow", duration: 2.0, loop: false },
  { name: "raise_arms", duration: 2.0, loop: false },
];
