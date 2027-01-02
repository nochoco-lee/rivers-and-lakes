// tools/models/anim-packs.mjs — 무공 91종 공통 패밀리 & 전용 클립 팩 빌더
//
// 추가·변경 규격 (2026-12-31 지시서):
//   · 기본 공격 (4무기군): 0.45~0.55s, 1타 단타, loop: false
//   · 일반 초식 (공통 패밀리, palm_strike 등): 1.8~3.0s, 4~6연타, 기·승·전·결 흐름
//   · 전용 절기 (P1/P2 간판 무공): 2.8~4.5s, 6~9연타
//   · 모든 클립은 extras.clipDefs[clipName] 에 weapon · duration · loop · cancelAfter ·
//     dodgeCancel · superArmor · role · hits([{t, dmgRatio, sfx, fx?, stagger}]) 를 포함한다.
//   · 공용 24본 Mixamo 스켈레톤(rest 회전 = identity) · scale 트랙 0개 · 단위 쿼터니언.
//
// 사용:
//   node tools/models/anim-packs.mjs              # 등록된 모든 팩 생성
//   node tools/models/anim-packs.mjs anims_palm   # 지정 팩만 생성

import { join } from "node:path";
import {
  BONE_NAMES, MIXAMO_PREFIX as P, qMul, qInv, qX, qY, qZ, qEuler, QID, fk,
  ABBOT_JOINTS, CHARACTER_JOINTS, CANONICAL_JOINTS, CANONICAL_HIPS, makeSkeleton, writeAnimsGltf,
} from "./skeleton.mjs";
import { easeKeys } from "./animations.mjs";

const poseOf = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [P + k, v]));

// ============================================================
//  공통 유틸 (접지 계산 + 팔꿈치 시상면 보정 + 클립 굽기)
// ============================================================
const SOLE = {
  abbot: [
    { frame: "Foot", rel: [0, -0.082, -0.070] },
    { frame: "Foot", rel: [0, -0.084, 0.040] },
    { frame: "ToeBase", rel: [0, -0.018, 0.012] },
    { frame: "ToeBase", rel: [0, -0.018, 0.108] },
  ],
  character: [
    { frame: "Foot", rel: [0, -0.111, -0.053] },
    { frame: "Foot", rel: [0, -0.111, 0.040] },
    { frame: "ToeBase", rel: [0, -0.018, 0.004] },
    { frame: "ToeBase", rel: [0, -0.008, 0.074] },
  ],
};
function rotV(q, v) {
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
function lowestSole(skel, kind, worldPos, worldQuat, side) {
  let low = Infinity;
  for (const pt of SOLE[kind]) {
    const fi = skel.index.get(P + side + pt.frame);
    low = Math.min(low, worldPos[fi][1] + rotV(worldQuat[fi], pt.rel)[1]);
  }
  return low;
}
function groundedHips(pose, [x, z], skels) {
  let sum = 0;
  for (const { skel, kind } of skels) {
    const { worldPos, worldQuat } = fk(skel, pose, [x, 0, z]);
    sum += Math.min(lowestSole(skel, kind, worldPos, worldQuat, "Left"), lowestSole(skel, kind, worldPos, worldQuat, "Right")) - 0.004;
  }
  return [x, -sum / skels.length, z];
}
function armYaw(yaw, x, z, bend) {
  const arm = qMul(qY(yaw), qMul(qX(x), qZ(z)));
  const pre = qMul(qY(yaw), qMul(qX(x + bend), qZ(z)));
  return { arm, fore: qMul(qInv(arm), pre) };
}
function bakeClip({ name, duration, keys, poseFn, hipsFn, loop }) {
  const times = new Float32Array(keys);
  for (let i = 0; i < keys; i++) times[i] = (duration * i) / (keys - 1);
  const tracks = {};
  for (const bn of BONE_NAMES) tracks[bn] = new Float32Array(keys * 4);
  const hips = new Float32Array(keys * 3);
  const prev = {};
  for (let i = 0; i < keys; i++) {
    const t = times[i], pose = poseFn(t);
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

const _abbot = makeSkeleton(ABBOT_JOINTS), _char = makeSkeleton(CHARACTER_JOINTS);
export const SKELS = [{ skel: _abbot, kind: "abbot" }, { skel: _char, kind: "character" }];

// ============================================================
//  anims_palm #1: palm_strike — 2.4s 일반 초식(5연타, 기·승·전·결)
//    · Hit 1 (0.30s, 15%): [기] 왼손 견제 장타
//    · Hit 2 (0.72s, 15%): [승] 오른손 직선 장타
//    · Hit 3 (1.15s, 15%): [승] 왼손 횡장 (크로스)
//    · Hit 4 (1.58s, 15%): [전] 오른손 상승 장타 (기세 끌어올림)
//    · Hit 5 (2.02s, 40%): [결] 짧은 축기 뒤 깊게 내딛는 오른손 대력 장풍 피니시
//    · 2.05s 이후 이동/다음 입력 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const PALM_STRIKE_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.4,
  loop: false,
  cancelAfter: 2.05,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.30, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.20 },
    { t: 0.72, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.20 },
    { t: 1.15, dmgRatio: 0.15, sfx: "hit",    stagger: 0.25 },
    { t: 1.58, dmgRatio: 0.15, sfx: "hit",    stagger: 0.25 },
    { t: 2.02, dmgRatio: 0.40, sfx: "heavy",  fx: "palm_wave", stagger: 0.55 },
  ],
};

const PALM_STRIKE_KEYS = {
  stance: [[0, 0], [0.20, 0.75], [1.74, 0.82], [2.02, 1.0], [2.14, 0.96], [2.36, 0], [2.4, 0]],
  // 왼장타: 1타(0.30), 3타(1.15)
  lPush: [
    [0, 0], [0.16, 0], [0.30, 1.0], [0.39, 0.86], [0.56, 0],
    [0.98, 0], [1.15, 1.0], [1.24, 0.88], [1.44, 0], [2.4, 0],
  ],
  lCross: [[0, 0], [0.98, 0], [1.15, 0.70], [1.28, 0.40], [1.44, 0], [2.4, 0]],
  // 오른장타: 2타(0.72), 4타 상승장(1.58), 5타 대력 피니시(2.02)
  rPush: [
    [0, 0], [0.56, 0], [0.72, 1.0], [0.82, 0.86], [0.98, 0],
    [1.42, 0], [1.58, 0.96], [1.67, 0.78], [1.78, 0],
    [1.88, 0], [2.02, 1.12], [2.14, 1.02], [2.34, 0], [2.4, 0],
  ],
  rUp: [[0, 0], [1.40, 0], [1.58, 0.85], [1.72, 0.15], [1.80, 0], [2.4, 0]],
  rCoil: [[0, 0], [1.68, 0], [1.82, 1.0], [1.94, 0.10], [2.02, 0], [2.4, 0]],
  // 몸통 비틀림 (Y+ = 오른어깨 앞, Y- = 왼어깨 앞)
  twist: [
    [0, 0], [0.16, -0.10], [0.30, -0.44], [0.40, -0.34], [0.56, -0.12],
    [0.72, 0.54], [0.84, 0.42], [0.98, 0.12],
    [1.15, -0.54], [1.26, -0.40], [1.42, -0.14],
    [1.58, 0.46], [1.70, 0.14], [1.82, -0.56],
    [2.02, 0.72], [2.14, 0.62], [2.36, 0], [2.4, 0],
  ],
  // 전방 숙임·추진
  lean: [
    [0, 0], [0.18, 0.16], [0.30, 0.24], [0.54, 0.14],
    [0.72, 0.30], [0.98, 0.16], [1.15, 0.28], [1.42, 0.16],
    [1.58, 0.14], [1.82, 0.18], [2.02, 0.42], [2.14, 0.36], [2.36, 0], [2.4, 0],
  ],
  // 오른 뒷발 추진(2타·5타)
  rDrive: [[0, 0], [0.58, 0], [0.72, 0.75], [0.90, 0.10], [1.84, 0], [2.02, 1.0], [2.18, 0.25], [2.34, 0], [2.4, 0]],
};

export function palmStrikePose(t) {
  const st = easeKeys(PALM_STRIKE_KEYS.stance, t);
  const lp = easeKeys(PALM_STRIKE_KEYS.lPush, t);
  const lc = easeKeys(PALM_STRIKE_KEYS.lCross, t);
  const rp = easeKeys(PALM_STRIKE_KEYS.rPush, t);
  const ru = easeKeys(PALM_STRIKE_KEYS.rUp, t);
  const rc = easeKeys(PALM_STRIKE_KEYS.rCoil, t);
  const tw = easeKeys(PALM_STRIKE_KEYS.twist, t);
  const lean = easeKeys(PALM_STRIKE_KEYS.lean, t);
  const rDrive = easeKeys(PALM_STRIKE_KEYS.rDrive, t);
  const rpClamp = Math.min(1, rp);

  const hipsQ = qEuler(0.07 * lean, 0.24 * tw, 0);
  const spineQ = qEuler(0.20 * lean, 0.24 * tw, 0);
  const spine1Q = qEuler(0.18 * lean, 0.28 * tw, 0);
  const spine2Q = qEuler(0.13 * lean, 0.30 * tw, 0);
  const neckQ = qEuler(-0.15 * lean, -0.44 * tw, 0);
  const headQ = qEuler(-0.13 * lean, -0.44 * tw, 0);

  // 왼팔: 기본 가드 ↔ 1타 직선 장타 ↔ 3타 횡장 ↔ 5타 반동 허리 당김
  const lShY = -0.26 * lp + 0.10 * rpClamp;
  const lArmX = -0.56 * st - 1.04 * lp + 0.72 * Math.max(0, rp - 0.5) * 0.6;
  const lArmY = -0.72 * tw - 0.24 * lc + 0.26 * lp;
  const lArmZ = 0.16 * st + 0.32 * lc - 0.06 * lp;
  const lBend = -1.52 * st + 1.38 * lp - 0.38 * lc;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12 * st, lBend));

  // 오른팔: 기본 가드 ↔ 2타 직선 장타 ↔ 4타 상승장 ↔ 5타 축기 후 대력 장풍
  const rShY = 0.28 * rpClamp - 0.12 * rc - 0.06 * lp;
  const rArmX = -0.56 * st - 1.08 * rpClamp - 0.36 * ru + 1.08 * rc;
  const rArmY = -0.78 * tw - 0.24 * rpClamp;
  const rArmZ = -0.16 * st - 0.06 * rc + 0.06 * rpClamp;
  const rBend = -1.52 * st + 1.40 * rpClamp - 0.42 * ru - 0.08 * rc;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12 * st, rBend));

  // 다리: 왼발 앞 궁보(활보), 피니시에서 더 낮고 강하게 내딛음
  const hipL = qEuler(-0.42 * st - 0.18 * rDrive, 0, 0.14 * st);
  const hipR = qEuler(0.24 * st + 0.18 * rDrive, 0, -0.14 * st);
  const kneeL = qX(0.50 * st + 0.18 * rDrive);
  const kneeR = qX(0.24 * st + 0.08 * rDrive);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-0.24 * st), qX(0.46 * rDrive)));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(lShY), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.48 * lp),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qX(-0.54 * rpClamp),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.10 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.24 * rDrive),
  });
}
export function palmStrikeHipsAt(t, skels = SKELS) {
  const lean = easeKeys(PALM_STRIKE_KEYS.lean, t);
  const rDrive = easeKeys(PALM_STRIKE_KEYS.rDrive, t);
  const st = easeKeys(PALM_STRIKE_KEYS.stance, t);
  return groundedHips(palmStrikePose(t), [0.008 * st, 0.06 * lean + 0.11 * rDrive], skels);
}

// ============================================================
//  anims_palm #2: palm_twin — 2.5s 일반 초식(5연타, 양손 쌍장 밀치기 · 기·승·전·결)
//    · Hit 1 (0.38s, 14%): [기] 가슴 앞에서 모았다 짧게 내지르는 견제 쌍장
//    · Hit 2 (0.84s, 16%): [승] 크게 원을 그려 바깥에서 안으로 밀어치는 포물 쌍장
//    · Hit 3 (1.26s, 15%): [승] 낮췄다가 위로 들어 올리는 상승 쌍장
//    · Hit 4 (1.62s, 15%): [전] 짧게 당겼다가 부채꼴로 벌리며 터뜨리는 개합 쌍장
//    · Hit 5 (2.12s, 40%): [결] 깊은 축기 후 전방으로 폭발시키는 대력 쌍장 충격파 피니시
//    · 2.16s 이후 이동/다음 입력 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const PALM_TWIN_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.5,
  loop: false,
  cancelAfter: 2.16,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.38, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.20 },
    { t: 0.84, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.22 },
    { t: 1.26, dmgRatio: 0.15, sfx: "hit",    stagger: 0.25 },
    { t: 1.62, dmgRatio: 0.15, sfx: "hit",    stagger: 0.25 },
    { t: 2.12, dmgRatio: 0.40, sfx: "heavy",  fx: "palm_fan_wave", stagger: 0.58 },
  ],
};

const PALM_TWIN_KEYS = {
  horse: [[0, 0], [0.22, 0.72], [0.84, 0.82], [1.26, 0.65], [1.62, 0.82], [1.88, 1.0], [2.12, 0.35], [2.42, 0], [2.5, 0]],
  lunge: [[0, 0], [1.90, 0], [2.12, 1.0], [2.24, 0.94], [2.46, 0], [2.5, 0]],
  gather: [
    [0, 0], [0.20, 0.85], [0.38, 0],
    [0.62, 0.88], [0.84, 0],
    [1.08, 0.78], [1.26, 0],
    [1.46, 0.82], [1.62, 0],
    [1.86, 1.12], [2.00, 0.08], [2.12, 0], [2.5, 0],
  ],
  push: [
    [0, 0], [0.22, 0], [0.38, 0.92], [0.50, 0.25],
    [0.66, 0], [0.84, 1.0], [0.96, 0.22],
    [1.10, 0], [1.26, 0.96], [1.38, 0.22],
    [1.48, 0], [1.62, 1.0], [1.74, 0.16],
    [1.96, 0], [2.12, 1.18], [2.25, 1.04], [2.46, 0], [2.5, 0],
  ],
  flare: [ // 2타·4타 바깥으로 크게 벌리는 부채꼴 호
    [0, 0], [0.56, 0], [0.68, 0.85], [0.84, 0.18], [0.98, 0],
    [1.44, 0], [1.54, 0.65], [1.62, 0.55], [1.74, 0], [2.5, 0],
  ],
  rise: [[0, 0], [1.08, 0], [1.26, 1.0], [1.42, 0.1], [2.5, 0]],
  lean: [
    [0, 0], [0.20, 0.08], [0.38, 0.26], [0.62, 0.10], [0.84, 0.30],
    [1.08, 0.18], [1.26, 0.08], [1.46, 0.16], [1.62, 0.28],
    [1.86, 0.22], [2.12, 0.44], [2.24, 0.38], [2.46, 0], [2.5, 0],
  ],
};

export function palmTwinPose(t) {
  const horse = easeKeys(PALM_TWIN_KEYS.horse, t);
  const lunge = easeKeys(PALM_TWIN_KEYS.lunge, t);
  const gather = easeKeys(PALM_TWIN_KEYS.gather, t);
  const push = easeKeys(PALM_TWIN_KEYS.push, t);
  const flare = easeKeys(PALM_TWIN_KEYS.flare, t);
  const rise = easeKeys(PALM_TWIN_KEYS.rise, t);
  const lean = easeKeys(PALM_TWIN_KEYS.lean, t);
  const pushC = Math.min(1.05, push);
  const gC = Math.min(1, gather);

  const hipsQ = qEuler(0.08 * lean, 0, 0);
  const spineQ = qEuler(0.24 * lean, 0, 0);
  const spine1Q = qEuler(0.20 * lean, 0, 0);
  const spine2Q = qEuler(0.14 * lean, 0, 0);
  const neckQ = qEuler(-0.18 * lean, 0, 0);
  const headQ = qEuler(-0.15 * lean, 0, 0);

  // 대칭 양팔: 허리/가슴 앞으로 모았다가(gather) 쌍장으로 정면 폭발(push)
  const shY = 0.28 * pushC - 0.12 * gC;
  const xBase = 0.48 * gC - 1.66 * pushC - 0.42 * rise;
  const zBase = 0.14 * gC + 0.38 * flare + 0.06 * pushC;
  const yBase = -0.26 * pushC + 0.18 * gC;
  const bend = Math.min(-0.10 * Math.max(pushC, horse), -1.48 * gC - 0.10 * pushC - 0.26 * rise);
  const LA = armYaw(-yBase, xBase, zBase, bend);
  const RA = armYaw(yBase, xBase, -zBase, bend);
  const wrist = qX(-0.56 * Math.min(1, pushC));

  // 다리: 기마세(horse)에서 축기 후, 피니시 쌍장에서 깊은 전방 활보(lunge)
  const hipL = qEuler(-0.46 * horse - 0.72 * lunge, 0, 0.26 * horse + 0.10 * lunge);
  const hipR = qEuler(-0.46 * horse + 0.46 * lunge, 0, -0.26 * horse - 0.14 * lunge);
  const kneeL = qX(0.72 * horse + 0.80 * lunge);
  const kneeR = qX(0.72 * horse + 0.22 * lunge);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.24 * horse + 0.08 * lunge));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-(0.24 * horse + 0.08 * lunge)), qX(0.42 * lunge)));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-shY), RightShoulder: qY(shY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: wrist,
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: wrist,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.14 * lunge),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.30 * lunge),
  });
}
export function palmTwinHipsAt(t, skels = SKELS) {
  const horse = easeKeys(PALM_TWIN_KEYS.horse, t);
  const lunge = easeKeys(PALM_TWIN_KEYS.lunge, t);
  const gather = easeKeys(PALM_TWIN_KEYS.gather, t);
  return groundedHips(palmTwinPose(t), [0.01 * lunge, -0.03 * gather + 0.16 * lunge + 0.02 * horse], skels);
}

// ============================================================
//  anims_palm #3: palm_claw — 2.2s 일반 초식(5연타, 백골조·독조 계열 · 할퀴기/교차 쌍조 피니시)
//    · Hit 1 (0.28s, 14%): [기] 낮게 숙이며 왼손 대각선 할퀴기
//    · Hit 2 (0.62s, 16%): [승] 오른손 바깥→안 갈고리 할퀴기
//    · Hit 3 (1.00s, 16%): [승] 왼손 가로 채찍 할퀴기 (강한 몸통 회전)
//    · Hit 4 (1.36s, 16%): [전] 오른손 올려 치켜 할퀴기
//    · Hit 5 (1.82s, 38%): [결] 축기 뒤 깊게 내딛는 교차 쌍조 찢기 피니시
//    · 1.88s 이후 이동/다음 입력 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const PALM_CLAW_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.2,
  loop: false,
  cancelAfter: 1.88,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.28, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.18 },
    { t: 0.62, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.20 },
    { t: 1.00, dmgRatio: 0.16, sfx: "hit",    stagger: 0.24 },
    { t: 1.36, dmgRatio: 0.16, sfx: "hit",    stagger: 0.26 },
    { t: 1.82, dmgRatio: 0.38, sfx: "heavy",  fx: "claw_rend", stagger: 0.56 },
  ],
};

const PALM_CLAW_KEYS = {
  crouch: [[0, 0], [0.16, 0.85], [1.46, 0.90], [1.62, 1.0], [1.82, 0.65], [1.96, 0.52], [2.16, 0], [2.2, 0]],
  lunge:  [[0, 0], [1.64, 0], [1.82, 1.0], [1.94, 0.90], [2.16, 0], [2.2, 0]],
  // 왼손: 1타(0.28 대각), 3타(1.00 가로), 5타(1.82 쌍조 찢기)
  lSwipe: [
    [0, 0], [0.16, 0], [0.28, 1.0], [0.38, 0.72], [0.54, 0],
    [0.86, 0], [1.00, 1.05], [1.10, 0.80], [1.26, 0],
    [1.68, 0], [1.82, 1.15], [1.94, 0.96], [2.14, 0], [2.2, 0],
  ],
  lSweep: [ // 할퀴기 호(바깥 + → 안 -)
    [0, 0], [0.16, 0.65], [0.28, -0.58], [0.46, 0],
    [0.86, 0.78], [1.00, -0.72], [1.18, 0],
    [1.56, 0.86], [1.68, 0.55], [1.82, -0.32], [1.98, 0], [2.2, 0],
  ],
  // 오른손: 2타(0.62 갈고리), 4타(1.36 올려 할퀴기), 5타(1.82 쌍조 찢기)
  rSwipe: [
    [0, 0], [0.48, 0], [0.62, 1.0], [0.72, 0.74], [0.86, 0],
    [1.22, 0], [1.36, 1.02], [1.46, 0.72], [1.56, 0],
    [1.68, 0], [1.82, 1.15], [1.94, 0.96], [2.14, 0], [2.2, 0],
  ],
  rSweep: [ // 바깥 + → 안 -
    [0, 0], [0.48, 0.72], [0.62, -0.62], [0.78, 0],
    [1.22, 0.30], [1.36, -0.22], [1.50, 0],
    [1.56, 0.86], [1.68, 0.55], [1.82, -0.32], [1.98, 0], [2.2, 0],
  ],
  rUpper: [[0, 0], [1.20, 0], [1.36, 1.0], [1.50, 0.15], [1.58, 0], [2.2, 0]],
  coil:   [[0, 0], [1.48, 0], [1.62, 1.0], [1.74, 0.08], [1.82, 0], [2.2, 0]],
  twist: [
    [0, 0], [0.16, 0.36], [0.28, -0.58], [0.42, -0.28],
    [0.50, -0.36], [0.62, 0.62], [0.76, 0.28],
    [0.86, 0.42], [1.00, -0.66], [1.16, -0.22],
    [1.24, -0.30], [1.36, 0.52], [1.56, 0],
    [1.82, 0.08], [2.14, 0], [2.2, 0],
  ],
  lean: [
    [0, 0], [0.16, 0.26], [0.28, 0.38], [0.48, 0.24],
    [0.62, 0.40], [0.84, 0.24], [1.00, 0.38], [1.22, 0.28],
    [1.36, 0.16], [1.62, 0.20], [1.82, 0.50], [1.94, 0.40], [2.16, 0], [2.2, 0],
  ],
};

export function palmClawPose(t) {
  const cr = easeKeys(PALM_CLAW_KEYS.crouch, t);
  const lunge = easeKeys(PALM_CLAW_KEYS.lunge, t);
  const ls = easeKeys(PALM_CLAW_KEYS.lSwipe, t);
  const lsw = easeKeys(PALM_CLAW_KEYS.lSweep, t);
  const rs = easeKeys(PALM_CLAW_KEYS.rSwipe, t);
  const rsw = easeKeys(PALM_CLAW_KEYS.rSweep, t);
  const ru = easeKeys(PALM_CLAW_KEYS.rUpper, t);
  const coil = easeKeys(PALM_CLAW_KEYS.coil, t);
  const tw = easeKeys(PALM_CLAW_KEYS.twist, t);
  const lean = easeKeys(PALM_CLAW_KEYS.lean, t);

  const hipsQ = qEuler(0.10 * lean, 0.22 * tw, 0);
  const spineQ = qEuler(0.28 * lean, 0.24 * tw, 0);
  const spine1Q = qEuler(0.22 * lean, 0.28 * tw, 0);
  const spine2Q = qEuler(0.16 * lean, 0.32 * tw, 0);
  const neckQ = qEuler(-0.22 * lean, -0.44 * tw, 0);
  const headQ = qEuler(-0.20 * lean, -0.42 * tw, 0);

  const lsC = Math.min(1.05, ls), rsC = Math.min(1.05, rs);

  // 왼팔: 야수 같은 낮은 발톱 가드 → 채찍 할퀴기 → 축기 후 쌍조 피니시
  const lShY = -0.24 * lsC + 0.14 * coil;
  const lArmX = -0.62 * cr - 0.96 * lsC + 0.86 * coil;
  const lArmY = -0.66 * tw - 0.42 * lsw;
  const lArmZ = 0.22 * cr + 0.36 * Math.max(0, lsw) + 0.24 * coil;
  const lBend = Math.min(-0.18 * cr, -1.56 * cr + 1.12 * lsC - 0.38 * Math.abs(lsw));
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  // 오른팔: 갈고리 할퀴기 → 올려 치켜 할퀴기 → 쌍조 피니시
  const rShY = 0.24 * rsC - 0.14 * coil;
  const rArmX = -0.62 * cr - 0.96 * rsC - 0.46 * ru + 0.86 * coil;
  const rArmY = -0.66 * tw + 0.42 * rsw;
  const rArmZ = -0.22 * cr - 0.36 * Math.max(0, rsw) - 0.24 * coil;
  const rBend = Math.min(-0.18 * cr, -1.56 * cr + 1.12 * rsC - 0.36 * ru - 0.34 * Math.abs(rsw));
  const RA = armYaw(rArmY, rArmX, rArmZ, rBend);

  // 손목을 갈고리(조형)처럼 앞으로 꺾어 날카로운 실루엣 강조
  const lHand = qX(0.56 * cr + 0.32 * lsC);
  const rHand = qX(0.56 * cr + 0.32 * rsC);

  // 낮게 웅크린 허보(虛步)/궁보 전환
  const hipL = qEuler(-0.50 * cr - 0.62 * lunge, 0, 0.22 * cr + 0.08 * lunge);
  const hipR = qEuler(-0.34 * cr + 0.44 * lunge, 0, -0.22 * cr - 0.12 * lunge);
  const kneeL = qX(0.76 * cr + 0.66 * lunge);
  const kneeR = qX(0.58 * cr + 0.20 * lunge);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.18 * cr + 0.06 * lunge));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qMul(qY(-(0.18 * cr + 0.06 * lunge)), qX(0.38 * lunge)));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(lShY), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: lHand,
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: rHand,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.12 * lunge),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.28 * lunge),
  });
}
export function palmClawHipsAt(t, skels = SKELS) {
  const cr = easeKeys(PALM_CLAW_KEYS.crouch, t);
  const lunge = easeKeys(PALM_CLAW_KEYS.lunge, t);
  const coil = easeKeys(PALM_CLAW_KEYS.coil, t);
  return groundedHips(palmClawPose(t), [0.012 * cr, -0.02 * coil + 0.18 * lunge + 0.04 * cr], skels);
}

// ============================================================
//  anims_palm #4: kick_snap — 2.3s 일반 초식(5연타, 무영각 계열 · 쾌속 연각 + 회전 강킥 피니시)
//    · Hit 1 (0.30s, 14%): [기] 오른다리 빠른 전방 직차기
//    · Hit 2 (0.68s, 16%): [승] 왼다리 날카로운 측면 돌려차기
//    · Hit 3 (1.08s, 15%): [승] 오른다리 높은 앞차기 (무영 연타 1)
//    · Hit 4 (1.44s, 15%): [전] 왼다리 빠른 채찍 차기 (무영 연타 2)
//    · Hit 5 (1.90s, 40%): [결] 축기 후 몸을 크게 틀어 뻗는 오른다리 강킥 피니시
//    · 1.96s 이후 이동/다음 입력 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const KICK_SNAP_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.3,
  loop: false,
  cancelAfter: 1.96,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.30, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.20 },
    { t: 0.68, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.22 },
    { t: 1.08, dmgRatio: 0.15, sfx: "hit",    stagger: 0.24 },
    { t: 1.44, dmgRatio: 0.15, sfx: "hit",    stagger: 0.26 },
    { t: 1.90, dmgRatio: 0.40, sfx: "heavy",  fx: "shadow_kick_wave", stagger: 0.58 },
  ],
};

const KICK_SNAP_KEYS = {
  guard: [[0, 0], [0.16, 0.90], [2.04, 0.85], [2.26, 0], [2.3, 0]],
  // 오른발 킥: 1타(0.30), 3타(1.08 고각), 5타(1.90 피니시)
  rKick: [
    [0, 0], [0.16, 0], [0.30, 1.0], [0.40, 0.65], [0.54, 0],
    [0.92, 0], [1.08, 1.08], [1.18, 0.72], [1.30, 0],
    [1.72, 0], [1.90, 1.18], [2.02, 0.88], [2.22, 0], [2.3, 0],
  ],
  // 왼발 킥: 2타(0.68 돌려차기), 4타(1.44 채찍차기)
  lKick: [
    [0, 0], [0.52, 0], [0.68, 1.02], [0.78, 0.68], [0.92, 0],
    [1.28, 0], [1.44, 1.04], [1.54, 0.68], [1.68, 0], [2.3, 0],
  ],
  // 무릎 접기(차기 직전 챔버 + 회수)
  rCham: [
    [0, 0], [0.14, 0], [0.22, 0.92], [0.30, 0.08], [0.44, 0.42], [0.54, 0],
    [0.90, 0], [0.99, 0.95], [1.08, 0.06], [1.22, 0.45], [1.30, 0],
    [1.64, 0], [1.78, 1.05], [1.90, 0.06], [2.08, 0.42], [2.22, 0], [2.3, 0],
  ],
  lCham: [
    [0, 0], [0.50, 0], [0.59, 0.92], [0.68, 0.08], [0.82, 0.42], [0.92, 0],
    [1.26, 0], [1.35, 0.92], [1.44, 0.08], [1.58, 0.42], [1.68, 0], [2.3, 0],
  ],
  // 돌려차기·피니시 회전(Y+ = 왼회전, Y- = 오른회전)
  twist: [
    [0, 0], [0.30, 0.24], [0.54, 0], [0.68, -0.58], [0.92, 0],
    [1.08, 0.34], [1.30, 0], [1.44, -0.48], [1.62, -0.34],
    [1.76, -0.56], [1.90, 0.72], [2.06, 0.42], [2.26, 0], [2.3, 0],
  ],
  // 고각 발차기 시 상체 후방 균형 기울기
  leanBack: [
    [0, 0], [0.30, 0.26], [0.54, 0.08], [0.68, 0.30], [0.92, 0.08],
    [1.08, 0.34], [1.30, 0.08], [1.44, 0.28], [1.68, 0.14],
    [1.90, 0.44], [2.04, 0.30], [2.24, 0], [2.3, 0],
  ],
};

export function kickSnapPose(t) {
  const g = easeKeys(KICK_SNAP_KEYS.guard, t);
  const rk = easeKeys(KICK_SNAP_KEYS.rKick, t);
  const lk = easeKeys(KICK_SNAP_KEYS.lKick, t);
  const rc = easeKeys(KICK_SNAP_KEYS.rCham, t);
  const lc = easeKeys(KICK_SNAP_KEYS.lCham, t);
  const tw = easeKeys(KICK_SNAP_KEYS.twist, t);
  const lb = easeKeys(KICK_SNAP_KEYS.leanBack, t);
  const rkC = Math.min(1.08, rk), lkC = Math.min(1.04, lk);
  const rActive = Math.min(1, rk + rc), lActive = Math.min(1, lk + lc);

  // 상체는 균형을 잡기 위해 뒤로 약간 젖히고, 시선은 정면 고정
  const hipsQ = qEuler(-0.22 * lb, 0.30 * tw, 0.10 * (lkC - rkC));
  const spineQ = qEuler(-0.14 * lb + 0.08 * g, 0.22 * tw, 0);
  const spine1Q = qEuler(-0.10 * lb + 0.08 * g, 0.18 * tw, 0);
  const spine2Q = qEuler(-0.04 * lb + 0.06 * g, 0.16 * tw, 0);
  const neckQ = qEuler(0.24 * lb, -0.44 * tw, 0);
  const headQ = qEuler(0.22 * lb, -0.42 * tw, 0);

  // 팔: 타이트한 쌍장 가드 + 발차기 반동 균형 스윙
  const LA = armYaw(-0.34 * tw, -0.68 * g + 0.42 * lkC, 0.22 * g + 0.24 * lkC, -1.62 * g + 0.36 * lkC);
  const RA = armYaw(-0.34 * tw, -0.68 * g + 0.42 * rkC, -0.22 * g - 0.24 * rkC, -1.62 * g + 0.36 * rkC);

  // 다리: 챔버(무릎 접기) → 쭉 뻗는 스냅 킥(knee ≈ 0.06) → 지지발 미세 굴곡
  const lHipX = -1.28 * lkC - 1.12 * lc * (1 - lkC * 0.85) - 0.08 * g * (1 - lActive);
  const rHipX = -1.32 * rkC - 1.16 * rc * (1 - rkC * 0.85) - 0.08 * g * (1 - rActive);
  const hipL = qEuler(lHipX, 0.16 * lkC, 0.08 * g + 0.26 * lkC);
  const hipR = qEuler(rHipX, -0.16 * rkC, -0.08 * g - 0.24 * rkC);
  const kneeL = qX(Math.max(0.05, 1.48 * lc * (1 - lkC * 0.90) + 0.14 * g * (1 - lActive)));
  const kneeR = qX(Math.max(0.05, 1.48 * rc * (1 - rkC * 0.90) + 0.14 * g * (1 - rActive)));

  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = lkC > 0.12 ? qX(0.32 * lkC) : qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * g));
  const footR = rkC > 0.12 ? qX(0.32 * rkC) : qMul(qInv(legChain(hipR, kneeR)), qY(-0.10 * g));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.14 * g), RightShoulder: qY(0.14 * g),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.34 * g),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qX(-0.34 * g),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(0.24 * lkC),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(0.24 * rkC),
  });
}
export function kickSnapHipsAt(t, skels = SKELS) {
  const rk = easeKeys(KICK_SNAP_KEYS.rKick, t);
  const lk = easeKeys(KICK_SNAP_KEYS.lKick, t);
  const g = easeKeys(KICK_SNAP_KEYS.guard, t);
  const z = 0.04 * g + 0.08 * Math.min(1, rk + lk);
  return groundedHips(kickSnapPose(t), [0.015 * (lk - rk), z], skels);
}

// ============================================================
//  anims_transition #1: draw_hip — 0.26s 허리형 발도 전환 클립 (검/도 공용)
//    · 0.00s: 중립
//    · 0.08~0.12s: 오른손이 왼허리 칼집(+X) 손잡이를 교차해 잡고 왼손으로 칼집 입구 고정
//    · swapAt = 0.12s: 칼집 → 손 무기 메시 전환 정점 시점
//    · 0.19s: 칼을 오른쪽 앞 위로 매끄럽게 뽑아냄
//    · 0.26s: 자연스러운 중립 자세 마무리 (1.5~2배속·cancelAfter 블렌딩 안전)
// ============================================================
export const DRAW_HIP_META = {
  role: "transition",
  slot: "hip",
  weapon: "sword",
  appliesTo: ["sword", "dao"],
  duration: 0.26,
  loop: false,
  swapAt: 0.12,
};

const DRAW_HIP_KEYS = {
  // 오른팔이 왼허리 칼집으로 교차(reach) → 정점(swapAt=0.12) → 발도 후 우상방 전개(draw) → 중립 복귀
  reach:  [[0, 0], [0.07, 0.72], [0.12, 1.0], [0.17, 0.25], [0.22, 0], [0.26, 0]],
  draw:   [[0, 0], [0.11, 0], [0.18, 1.0], [0.23, 0.35], [0.26, 0]],
  steady: [[0, 0], [0.08, 0.85], [0.14, 1.0], [0.21, 0.25], [0.26, 0]],
  twist:  [[0, 0], [0.12, 0.42], [0.19, -0.26], [0.26, 0]],
  dip:    [[0, 0], [0.12, 1.0], [0.26, 0]],
};

export function drawHipPose(t) {
  const reach = easeKeys(DRAW_HIP_KEYS.reach, t);
  const draw = easeKeys(DRAW_HIP_KEYS.draw, t);
  const steady = easeKeys(DRAW_HIP_KEYS.steady, t);
  const tw = easeKeys(DRAW_HIP_KEYS.twist, t);
  const dip = easeKeys(DRAW_HIP_KEYS.dip, t);

  const hipsQ = qEuler(0.06 * dip, 0.22 * tw, 0);
  const spineQ = qEuler(0.10 * dip, 0.26 * tw, 0);
  const spine1Q = qEuler(0.08 * dip, 0.24 * tw, 0);
  const spine2Q = qEuler(0.04 * dip, 0.20 * tw, 0);
  const neckQ = qEuler(-0.08 * dip, -0.34 * tw, 0);
  const headQ = qEuler(-0.06 * dip, -0.32 * tw, 0);

  // 오른팔: 왼허리 칼집(+X) 손잡이를 향해 내려 짚어 잡았다가(reach), 우측 앞 위로 매끄럽게 뽑음(draw)
  const rShY = 0.28 * reach - 0.14 * draw;
  const rArmX = -0.36 * reach - 0.92 * draw;
  const rArmY = 0.72 * reach - 0.32 * draw;
  const rArmZ = 0.28 * reach - 0.36 * draw;
  const rBend = -0.84 * reach - 0.36 * draw;
  const RA = armYaw(rArmY, rArmX, rArmZ, rBend);

  // 왼팔: 왼허리 칼집 입구(+0.18, 1.05, 0.03) 옆을 잡아 안정시킨 뒤(steady) 복귀
  const lArmX = -0.26 * steady;
  const lArmY = -0.20 * steady;
  const lArmZ = -0.10 * steady;
  const lBend = -0.96 * steady;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  const hipL = qEuler(-0.16 * dip, 0, 0.08 * dip);
  const hipR = qEuler(-0.10 * dip, 0, -0.08 * dip);
  const kneeL = qX(0.24 * dip);
  const kneeR = qX(0.16 * dip);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.08 * dip));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.08 * dip));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.08 * steady), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.22 * steady),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * reach, 0.22 * draw, -0.18 * draw),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.04 * dip),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.04 * dip),
  });
}
export function drawHipHipsAt(t, skels = SKELS) {
  const dip = easeKeys(DRAW_HIP_KEYS.dip, t);
  return groundedHips(drawHipPose(t), [0, 0.025 * dip], skels);
}

// ============================================================
//  anims_transition #2: stow_hip — 0.26s 허리형 납도 전환 클립 (검/도 공용)
//    · 0.00s: 중립
//    · 0.06s: 오른손이 검·도를 우측 앞 위로 세워 칼집 입구와 정렬, 왼손은 칼집 입구(+X) 고정
//    · swapAt = 0.14s: 오른손이 왼허리 칼집 손잡이 위치로 꽂아 넣는 시점 (손 → 허리 메시 전환)
//    · 0.20s: 손잡이에서 손을 떼며 부드럽게 회수
//    · 0.26s: 자연스러운 중립 자세 마무리 (1.5~2배속·cancelAfter 블렌딩 안전)
// ============================================================
export const STOW_HIP_META = {
  role: "transition",
  slot: "hip",
  weapon: "sword",
  appliesTo: ["sword", "dao"],
  duration: 0.26,
  loop: false,
  swapAt: 0.14,
};

const STOW_HIP_KEYS = {
  // 우상방 정렬(carry) → 왼허리 칼집으로 삽입(sheath, swapAt=0.14) → 손 떼고 중립 복귀
  carry:  [[0, 0], [0.06, 1.0], [0.11, 0.35], [0.15, 0], [0.26, 0]],
  sheath: [[0, 0], [0.07, 0.22], [0.14, 1.0], [0.20, 0.30], [0.26, 0]],
  steady: [[0, 0], [0.06, 0.72], [0.14, 1.0], [0.21, 0.28], [0.26, 0]],
  twist:  [[0, 0], [0.06, -0.24], [0.14, 0.42], [0.21, 0.14], [0.26, 0]],
  dip:    [[0, 0], [0.14, 1.0], [0.26, 0]],
};

export function stowHipPose(t) {
  const carry = easeKeys(STOW_HIP_KEYS.carry, t);
  const sheath = easeKeys(STOW_HIP_KEYS.sheath, t);
  const steady = easeKeys(STOW_HIP_KEYS.steady, t);
  const tw = easeKeys(STOW_HIP_KEYS.twist, t);
  const dip = easeKeys(STOW_HIP_KEYS.dip, t);

  const hipsQ = qEuler(0.06 * dip, 0.22 * tw, 0);
  const spineQ = qEuler(0.10 * dip, 0.26 * tw, 0);
  const spine1Q = qEuler(0.08 * dip, 0.24 * tw, 0);
  const spine2Q = qEuler(0.04 * dip, 0.20 * tw, 0);
  const neckQ = qEuler(-0.08 * dip, -0.34 * tw, 0);
  const headQ = qEuler(-0.06 * dip, -0.32 * tw, 0);

  // 오른팔: 우상방에서 칼끝 정렬(carry) → 왼허리 칼집 손잡이로 정확히 삽입(sheath) → 중립 복귀
  const rShY = 0.28 * sheath - 0.14 * carry;
  const rArmX = -0.36 * sheath - 0.88 * carry;
  const rArmY = 0.72 * sheath - 0.30 * carry;
  const rArmZ = 0.28 * sheath - 0.34 * carry;
  const rBend = -0.84 * sheath - 0.40 * carry;
  const RA = armYaw(rArmY, rArmX, rArmZ, rBend);

  // 왼팔: 칼집 입구(+0.18, 1.05, 0.03) 옆을 먼저 잡아 안내하고(steady) 삽입 후 복귀
  const lArmX = -0.26 * steady;
  const lArmY = -0.20 * steady;
  const lArmZ = -0.10 * steady;
  const lBend = -0.96 * steady;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  const hipL = qEuler(-0.16 * dip, 0, 0.08 * dip);
  const hipR = qEuler(-0.10 * dip, 0, -0.08 * dip);
  const kneeL = qX(0.24 * dip);
  const kneeR = qX(0.16 * dip);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.08 * dip));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.08 * dip));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.08 * steady), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.22 * steady),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.26 * sheath, 0.20 * carry, -0.16 * carry),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.04 * dip),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.04 * dip),
  });
}
export function stowHipHipsAt(t, skels = SKELS) {
  const dip = easeKeys(STOW_HIP_KEYS.dip, t);
  return groundedHips(stowHipPose(t), [0, 0.025 * dip], skels);
}

// ============================================================
//  anims_transition #3: draw_back — 0.28s 등형 발도 전환 클립 (봉/창 공용)
//    · 0.00s: 중립
//    · 0.07~0.13s: 오른손이 오른쪽 어깨 너머 등 중앙(Spine2, 0, 1.25, -0.215)으로 뻗어 봉/창을 쥠
//    · swapAt = 0.13s: 등 → 손 무기 메시 전환 정점 시점
//    · 0.20s: 어깨 너머 앞쪽으로 크게 호를 그리며 뽑아내고 왼손이 받침 준비
//    · 0.28s: 자연스러운 중립 자세 마무리 (1.5~2배속·cancelAfter 블렌딩 안전)
// ============================================================
export const DRAW_BACK_META = {
  role: "transition",
  slot: "back",
  weapon: "staff",
  appliesTo: ["staff"],
  duration: 0.28,
  loop: false,
  swapAt: 0.13,
};

const DRAW_BACK_KEYS = {
  // 오른팔을 어깨 너머 등 뒤로(reach, swapAt=0.13) → 앞으로 뽑아 내림(draw) → 중립 복귀
  reach:   [[0, 0], [0.06, 0.68], [0.13, 1.0], [0.18, 0.28], [0.23, 0], [0.28, 0]],
  draw:    [[0, 0], [0.12, 0], [0.20, 1.0], [0.25, 0.35], [0.28, 0]],
  receive: [[0, 0], [0.10, 0.20], [0.20, 0.90], [0.25, 0.25], [0.28, 0]],
  twist:   [[0, 0], [0.13, -0.40], [0.20, 0.28], [0.28, 0]],
  dip:     [[0, 0], [0.13, 0.85], [0.20, 0.50], [0.28, 0]],
};

export function drawBackPose(t) {
  const reach = easeKeys(DRAW_BACK_KEYS.reach, t);
  const draw = easeKeys(DRAW_BACK_KEYS.draw, t);
  const receive = easeKeys(DRAW_BACK_KEYS.receive, t);
  const tw = easeKeys(DRAW_BACK_KEYS.twist, t);
  const dip = easeKeys(DRAW_BACK_KEYS.dip, t);

  const hipsQ = qEuler(0.05 * dip, 0.18 * tw, 0);
  const spineQ = qEuler(0.08 * dip - 0.06 * reach, 0.24 * tw, 0);
  const spine1Q = qEuler(0.06 * dip - 0.06 * reach, 0.22 * tw, 0);
  const spine2Q = qEuler(0.04 * dip - 0.04 * reach, 0.18 * tw, 0);
  const neckQ = qEuler(-0.04 * dip, -0.28 * tw, 0);
  const headQ = qEuler(-0.04 * dip, -0.26 * tw, 0);

  // 오른팔: 오른쪽 어깨 위로 크게 넘겨 등 뒤 봉/창을 잡고(reach), 앞쪽으로 뽑아 내림(draw)
  const rShY = -0.22 * reach + 0.12 * draw;
  const rArmX = -2.90 * reach - 1.12 * draw;
  const rArmY = -0.08 * reach + 0.28 * draw;
  const rArmZ = 0.26 * reach + 0.24 * draw;
  const rBend = -2.18 * reach - 0.58 * draw;
  const RA = armYaw(rArmY, rArmX, rArmZ, rBend);

  // 왼팔: 앞으로 뽑혀 나오는 봉/창 하단을 받치듯 올려 안정시킨 뒤 중립 복귀
  const lArmX = -0.58 * receive;
  const lArmY = -0.28 * receive;
  const lArmZ = -0.18 * receive;
  const lBend = -0.78 * receive;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  const hipL = qEuler(-0.14 * dip, 0, 0.07 * dip);
  const hipR = qEuler(-0.10 * dip, 0, -0.07 * dip);
  const kneeL = qX(0.22 * dip);
  const kneeR = qX(0.16 * dip);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.07 * dip));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.07 * dip));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.10 * receive), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.18 * receive),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.30 * reach, -0.18 * draw, 0.14 * draw),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.03 * dip),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.03 * dip),
  });
}
export function drawBackHipsAt(t, skels = SKELS) {
  const dip = easeKeys(DRAW_BACK_KEYS.dip, t);
  return groundedHips(drawBackPose(t), [0, 0.02 * dip], skels);
}

// ============================================================
//  anims_transition #4: stow_back — 0.28s 등형 납도 전환 클립 (봉/창 공용)
//    · 0.00s: 중립
//    · 0.06s: 두 손으로 봉/창을 앞쪽 위로 들어 오른쪽 어깨 너머로 넘길 준비
//    · swapAt = 0.15s: 오른손이 등 중앙(Spine2 뒤)에 봉/창을 걸어 놓는 시점 (손 → 등 메시 전환)
//    · 0.22s: 어깨 위에서 오른팔을 부드럽게 회수
//    · 0.28s: 자연스러운 중립 자세 마무리 (1.5~2배속·cancelAfter 블렌딩 안전)
// ============================================================
export const STOW_BACK_META = {
  role: "transition",
  slot: "back",
  weapon: "staff",
  appliesTo: ["staff"],
  duration: 0.28,
  loop: false,
  swapAt: 0.15,
};

const STOW_BACK_KEYS = {
  // 앞상방 거양(carry) → 어깨 너머 등 뒤 거치(place, swapAt=0.15) → 중립 복귀
  carry: [[0, 0], [0.06, 1.0], [0.11, 0.35], [0.16, 0], [0.28, 0]],
  place: [[0, 0], [0.07, 0.22], [0.15, 1.0], [0.21, 0.30], [0.28, 0]],
  guide: [[0, 0], [0.06, 0.88], [0.14, 0.55], [0.21, 0.20], [0.28, 0]],
  twist: [[0, 0], [0.06, 0.26], [0.15, -0.40], [0.22, -0.14], [0.28, 0]],
  dip:   [[0, 0], [0.06, 0.45], [0.15, 0.85], [0.28, 0]],
};

export function stowBackPose(t) {
  const carry = easeKeys(STOW_BACK_KEYS.carry, t);
  const place = easeKeys(STOW_BACK_KEYS.place, t);
  const guide = easeKeys(STOW_BACK_KEYS.guide, t);
  const tw = easeKeys(STOW_BACK_KEYS.twist, t);
  const dip = easeKeys(STOW_BACK_KEYS.dip, t);

  const hipsQ = qEuler(0.05 * dip, 0.18 * tw, 0);
  const spineQ = qEuler(0.08 * dip - 0.06 * place, 0.24 * tw, 0);
  const spine1Q = qEuler(0.06 * dip - 0.06 * place, 0.22 * tw, 0);
  const spine2Q = qEuler(0.04 * dip - 0.04 * place, 0.18 * tw, 0);
  const neckQ = qEuler(-0.04 * dip, -0.28 * tw, 0);
  const headQ = qEuler(-0.04 * dip, -0.26 * tw, 0);

  // 오른팔: 앞상방으로 들어 올린 뒤(carry) 오른쪽 어깨 너머 등 뒤로 정확히 거치(place) → 중립 복귀
  const rShY = -0.22 * place + 0.12 * carry;
  const rArmX = -2.90 * place - 1.12 * carry;
  const rArmY = -0.08 * place + 0.28 * carry;
  const rArmZ = 0.26 * place + 0.24 * carry;
  const rBend = -2.18 * place - 0.58 * carry;
  const RA = armYaw(rArmY, rArmX, rArmZ, rBend);

  // 왼팔: 봉/창 하단을 밀어 올려 어깨 너머 각도를 안내한 뒤(guide) 복귀
  const lArmX = -0.58 * guide;
  const lArmY = -0.28 * guide;
  const lArmZ = -0.18 * guide;
  const lBend = -0.78 * guide;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  const hipL = qEuler(-0.14 * dip, 0, 0.07 * dip);
  const hipR = qEuler(-0.10 * dip, 0, -0.07 * dip);
  const kneeL = qX(0.22 * dip);
  const kneeR = qX(0.16 * dip);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.07 * dip));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.07 * dip));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.10 * guide), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qX(-0.18 * guide),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * place, -0.16 * carry, 0.14 * carry),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.03 * dip),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.03 * dip),
  });
}
export function stowBackHipsAt(t, skels = SKELS) {
  const dip = easeKeys(STOW_BACK_KEYS.dip, t);
  return groundedHips(stowBackPose(t), [0, 0.02 * dip], skels);
}

// ============================================================
//  anims_sword #1: sword_quick — 2.1s 일반 검법 초식(5연타, 기·승·전·결 쾌검)
//    · Hit 1 (0.24s, 14%): [기] 견제 정면 찌르기
//    · Hit 2 (0.58s, 15%): [승] 좌→우 빠른 횡베기
//    · Hit 3 (0.94s, 15%): [승] 우→좌 역수 올려베기
//    · Hit 4 (1.30s, 18%): [전] 반보 전진 연환 찌르기
//    · Hit 5 (1.70s, 38%): [결] 짧은 축기 뒤 깊이 꿰뚫는 일섬 피니시
//    · 1.78s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const SWORD_QUICK_META = {
  role: "family",
  weapon: "sword",
  duration: 2.1,
  loop: false,
  cancelAfter: 1.78,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.24, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.18 },
    { t: 0.58, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.20 },
    { t: 0.94, dmgRatio: 0.15, sfx: "hit",    stagger: 0.22 },
    { t: 1.30, dmgRatio: 0.18, sfx: "hit",    stagger: 0.26 },
    { t: 1.70, dmgRatio: 0.38, sfx: "heavy",  fx: "sword_flash", stagger: 0.48 },
  ],
};

const SWORD_QUICK_KEYS = {
  stance: [[0, 0], [0.16, 0.72], [1.46, 0.80], [1.70, 1.0], [1.82, 0.92], [2.04, 0], [2.1, 0]],
  // 정면 찌르기: 1타(0.24), 4타(1.30), 5타 일섬 피니시(1.70)
  thrust: [
    [0, 0], [0.12, 0], [0.24, 0.96], [0.33, 0.76], [0.44, 0],
    [1.16, 0], [1.30, 1.02], [1.39, 0.82], [1.48, 0],
    [1.56, 0], [1.70, 1.18], [1.82, 1.02], [2.04, 0], [2.1, 0],
  ],
  // 2타 횡베기(0.58): 왼쪽 앞(+X,+Z)에서 오른쪽 앞(-X,+Z)으로 전방 가로 베기
  slashAcross: [[0, 0], [0.42, 0.85], [0.58, -0.85], [0.68, -0.58], [0.80, 0], [2.1, 0]],
  // 3타 올려베기(0.94): 아래에서 우→좌 사선으로 올려 베기
  riseCut: [[0, 0], [0.78, -0.35], [0.94, 0.95], [1.06, 0.55], [1.16, 0], [2.1, 0]],
  // 5타 짧은 축기(1.48~1.60)
  coil: [[0, 0], [1.44, 0], [1.56, 1.0], [1.66, 0.12], [1.72, 0], [2.1, 0]],
  // 몸통 비틀림 (Y+ = 오른어깨 앞, Y- = 왼어깨 앞)
  twist: [
    [0, 0], [0.12, -0.14], [0.24, 0.28], [0.34, 0.20],
    [0.44, 0.34], [0.58, -0.26], [0.70, -0.18],
    [0.80, -0.34], [0.94, 0.34], [1.08, 0.22],
    [1.18, -0.20], [1.30, 0.34], [1.40, 0.22],
    [1.56, -0.44], [1.70, 0.44], [1.82, 0.36], [2.04, 0], [2.1, 0],
  ],
  lean: [
    [0, 0], [0.16, 0.16], [0.24, 0.28], [0.42, 0.14],
    [0.58, 0.22], [0.80, 0.14], [0.94, 0.18], [1.16, 0.16],
    [1.30, 0.32], [1.56, 0.16], [1.70, 0.42], [1.82, 0.34], [2.04, 0], [2.1, 0],
  ],
  lunge: [[0, 0], [0.24, 0.30], [0.44, 0.12], [1.16, 0.22], [1.30, 0.52], [1.56, 0.28], [1.70, 0.85], [1.84, 0.58], [2.06, 0], [2.1, 0]],
};

export function swordQuickPose(t) {
  const st = easeKeys(SWORD_QUICK_KEYS.stance, t);
  const th = easeKeys(SWORD_QUICK_KEYS.thrust, t);
  const sa = easeKeys(SWORD_QUICK_KEYS.slashAcross, t);
  const rc = easeKeys(SWORD_QUICK_KEYS.riseCut, t);
  const cl = easeKeys(SWORD_QUICK_KEYS.coil, t);
  const tw = easeKeys(SWORD_QUICK_KEYS.twist, t);
  const ln = easeKeys(SWORD_QUICK_KEYS.lean, t);
  const lg = easeKeys(SWORD_QUICK_KEYS.lunge, t);

  const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
  const spineQ = qEuler(0.12 * ln, 0.30 * tw, -0.05 * sa);
  const spine1Q = qEuler(0.10 * ln, 0.26 * tw, -0.03 * sa);
  const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.36 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.34 * tw, 0);

  // 오른팔(검수): 직선 정면 찌르기(th) · 전방 횡베기(sa) · 올려베기(rc) · 축기(cl)
  const rShY = 0.16 * th - 0.16 * cl - 0.12 * Math.max(0, -sa);
  const rArmX = -0.18 * st - 1.12 * th - 1.38 * Math.abs(sa) - 1.18 * Math.max(0, rc) + 0.26 * Math.max(0, -rc) + 0.20 * cl;
  const rArmY = -0.18 * th + 0.62 * sa + 0.24 * rc - 0.28 * cl;
  const rArmZ = -0.10 * st + 0.06 * th + 0.12 * sa - 0.16 * cl;
  const rBend = -0.58 * st + 0.42 * th - 0.14 * Math.abs(sa) - 0.22 * Math.max(0, rc) - 0.68 * cl;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(검결): 뒤·옆으로 뻗어 검세 균형 잡기
  const lArmX = 0.22 * st + 0.24 * lg - 0.22 * Math.max(0, rc);
  const lArmY = -0.28 * st - 0.18 * tw;
  const lArmZ = 0.48 * st + 0.20 * lg;
  const lBend = -0.54 * st - 0.18 * lg;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  // 전방 보법(왼발 앞, 오른발 뒤 안정 지지 — 뒷발 들림 억제)
  const hipL = qEuler(-0.30 * st - 0.18 * lg, 0, 0.09 * st);
  const hipR = qEuler(0.20 * st + 0.16 * lg, 0, -0.09 * st);
  const kneeL = qX(0.40 * st + 0.20 * lg);
  const kneeR = qX(0.18 * st + 0.12 * lg);
  const legChain = (up, leg) => qMul(qMul(hipsQ, up), leg);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0, 0.12 * st),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.34 * th + 0.20 * sa - 0.28 * rc, 0.12 * th, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function swordQuickHipsAt(t, skels = SKELS) {
  const lg = easeKeys(SWORD_QUICK_KEYS.lunge, t);
  const tw = easeKeys(SWORD_QUICK_KEYS.twist, t);
  return groundedHips(swordQuickPose(t), [0.025 * tw, 0.22 * lg], skels);
}

// ============================================================
//  anims_sword #2: sword_heavy — 2.5s 중검 초식(5연타, 큰 호의 기·승·전·결)
//    · Hit 1 (0.34s, 14%): [기] 우상→좌하 사선 내려베기
//    · Hit 2 (0.78s, 15%): [승] 좌하→우상 큰 올려베기
//    · Hit 3 (1.22s, 16%): [승] 전방 수평 묵직한 횡참
//    · Hit 4 (1.64s, 15%): [전] 기세를 끌어올리는 대거양 사선참
//    · Hit 5 (2.08s, 40%): [결] 머리 위 전력 거양 뒤 내리찍는 벽력 중검 피니시
//    · 2.15s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const SWORD_HEAVY_META = {
  role: "family",
  weapon: "sword",
  duration: 2.5,
  loop: false,
  cancelAfter: 2.15,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.34, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.24 },
    { t: 0.78, dmgRatio: 0.15, sfx: "hit",    stagger: 0.26 },
    { t: 1.22, dmgRatio: 0.16, sfx: "hit",    stagger: 0.28 },
    { t: 1.64, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.28 },
    { t: 2.08, dmgRatio: 0.40, sfx: "heavy",  fx: "sword_wave", stagger: 0.60 },
  ],
};

const SWORD_HEAVY_KEYS = {
  stance: [[0, 0], [0.18, 0.76], [1.80, 0.84], [2.08, 1.0], [2.20, 0.92], [2.44, 0], [2.5, 0]],
  // 머리 위 들어올림(1타 예비 0.18, 4타 거양 1.64, 5타 대거양 1.88)
  raise: [
    [0, 0], [0.18, 0.82], [0.34, 0],
    [1.46, 0], [1.64, 0.72], [1.88, 1.0], [2.04, 0.12], [2.10, 0], [2.5, 0],
  ],
  // 내려베기(1타 0.34, 5타 벽력 일도양단 2.08)
  cleave: [
    [0, 0], [0.18, 0], [0.34, 0.92], [0.46, 0.66], [0.58, 0],
    [1.92, 0], [2.08, 1.15], [2.22, 0.96], [2.44, 0], [2.5, 0],
  ],
  // 2타 큰 올려베기(0.78)
  upper: [[0, 0], [0.58, -0.35], [0.78, 1.0], [0.92, 0.52], [1.04, 0], [2.5, 0]],
  // 3타 묵직한 전방 횡참(1.22): 좌상 앞 → 우전방
  sweep: [[0, 0], [1.04, 0.85], [1.22, -0.82], [1.34, -0.54], [1.46, 0], [2.5, 0]],
  // 왼손 보조(큰 거양·피니시에 함께 올려 중검 무게감 표현)
  lAssist: [
    [0, 0], [0.18, 0.65], [0.34, 0.45], [0.56, 0],
    [1.64, 0.55], [1.88, 0.95], [2.08, 0.70], [2.26, 0.25], [2.44, 0], [2.5, 0],
  ],
  twist: [
    [0, 0], [0.18, -0.34], [0.34, 0.42], [0.48, 0.28],
    [0.58, 0.38], [0.78, -0.34], [0.94, -0.22],
    [1.04, 0.36], [1.22, -0.32], [1.36, -0.20],
    [1.64, -0.24], [1.88, -0.38], [2.08, 0.46], [2.22, 0.36], [2.44, 0], [2.5, 0],
  ],
  lean: [
    [0, 0], [0.18, -0.14], [0.34, 0.34], [0.58, 0.22],
    [0.78, -0.06], [1.04, 0.14], [1.22, 0.24],
    [1.64, -0.10], [1.88, -0.24], [2.08, 0.46], [2.22, 0.36], [2.44, 0], [2.5, 0],
  ],
  lunge: [[0, 0], [0.34, 0.42], [0.58, 0.18], [1.22, 0.48], [1.88, 0.24], [2.08, 0.92], [2.22, 0.68], [2.46, 0], [2.5, 0]],
};

export function swordHeavyPose(t) {
  const st = easeKeys(SWORD_HEAVY_KEYS.stance, t);
  const rs = easeKeys(SWORD_HEAVY_KEYS.raise, t);
  const cv = easeKeys(SWORD_HEAVY_KEYS.cleave, t);
  const up = easeKeys(SWORD_HEAVY_KEYS.upper, t);
  const sw = easeKeys(SWORD_HEAVY_KEYS.sweep, t);
  const la = easeKeys(SWORD_HEAVY_KEYS.lAssist, t);
  const tw = easeKeys(SWORD_HEAVY_KEYS.twist, t);
  const ln = easeKeys(SWORD_HEAVY_KEYS.lean, t);
  const lg = easeKeys(SWORD_HEAVY_KEYS.lunge, t);

  const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
  const spineQ = qEuler(0.14 * ln, 0.30 * tw, -0.06 * sw);
  const spine1Q = qEuler(0.12 * ln, 0.26 * tw, -0.04 * sw);
  const spine2Q = qEuler(0.08 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.34 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.32 * tw, 0);

  // 오른팔(중검): 크게 들어 올리고(rs) → 전력으로 내려찍고(cv) → 올려베고(up) → 전방 횡참(sw)
  const rShY = -0.16 * rs + 0.20 * cv;
  const rArmX = -0.22 * st - 2.38 * rs - 0.88 * cv - 1.24 * Math.max(0, up) + 0.24 * Math.max(0, -up) - 1.38 * Math.abs(sw);
  const rArmY = -0.14 * rs + 0.16 * cv + 0.22 * up + 0.60 * sw;
  const rArmZ = -0.10 * st + 0.14 * rs + 0.16 * cv + 0.12 * sw;
  const rBend = -0.54 * st - 0.48 * rs + 0.28 * cv - 0.20 * Math.max(0, up) - 0.14 * Math.abs(sw);
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔: 평소 검세 균형, 큰 거양·내리찍기 때 오른손 가까이 받쳐 무게감 강조
  const lArmX = 0.20 * st * (1 - la) - 2.02 * rs * la - 0.82 * cv * la;
  const lArmY = -0.28 * st * (1 - la) - 0.34 * la;
  const lArmZ = 0.46 * st * (1 - la) - 0.28 * la;
  const lBend = -0.52 * st * (1 - la) - 0.62 * la;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 낮고 묵직한 보법(왼발 앞, 오른발 안정 지지)
  const hipL = qEuler(-0.32 * st - 0.18 * lg, 0, 0.10 * st);
  const hipR = qEuler(0.20 * st + 0.16 * lg, 0, -0.10 * st);
  const kneeL = qX(0.42 * st + 0.22 * lg);
  const kneeR = qX(0.20 * st + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.22 * la), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.20 * st - 0.22 * la, 0, 0.10 * st),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.36 * rs + 0.34 * cv - 0.24 * up + 0.16 * sw, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function swordHeavyHipsAt(t, skels = SKELS) {
  const lg = easeKeys(SWORD_HEAVY_KEYS.lunge, t);
  const tw = easeKeys(SWORD_HEAVY_KEYS.twist, t);
  return groundedHips(swordHeavyPose(t), [0.025 * tw, 0.22 * lg], skels);
}

// ============================================================
//  anims_sword #3: sword_spin — 2.4s 회전 검망 초식(6연타, 360° × 2회전)
//    · Hit 1 (0.26s, 12%): [기] 반보 웅크리며 전방 유인 횡베기
//    · Hit 2 (0.60s, 12%): [승] 1차 360° 회전 검망 전반 (180°)
//    · Hit 3 (0.94s, 12%): [승] 1차 회전 완료 (360°)
//    · Hit 4 (1.30s, 14%): [전] 가속 2차 360° 회전 전반 (540°)
//    · Hit 5 (1.66s, 14%): [전] 2차 회전 완료 (720°)
//    · Hit 6 (2.00s, 36%): [결] 원심력을 실은 원형 검광 수평 피니시
//    · 2.06s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const SWORD_SPIN_META = {
  role: "family",
  weapon: "sword",
  duration: 2.4,
  loop: false,
  cancelAfter: 2.06,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.26, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.18 },
    { t: 0.60, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.20 },
    { t: 0.94, dmgRatio: 0.12, sfx: "hit",    stagger: 0.20 },
    { t: 1.30, dmgRatio: 0.14, sfx: "hit",    stagger: 0.22 },
    { t: 1.66, dmgRatio: 0.14, sfx: "hit",    stagger: 0.24 },
    { t: 2.00, dmgRatio: 0.36, sfx: "heavy",  fx: "sword_ring", stagger: 0.52 },
  ],
};

const SWORD_SPIN_KEYS = {
  stance: [[0, 0], [0.16, 0.78], [1.90, 0.92], [2.04, 1.0], [2.18, 0.88], [2.36, 0], [2.4, 0]],
  // 누적 360° × 2회전 (0 → 2π → 4π, 4π는 쿼터니언상 중립과 동일)
  spin: [
    [0, 0], [0.26, 0.22], [0.42, 0.60],
    [0.60, Math.PI], [0.94, Math.PI * 2],
    [1.30, Math.PI * 3], [1.66, Math.PI * 4],
    [1.82, Math.PI * 4 - 0.38], [2.00, Math.PI * 4 + 0.42], [2.18, Math.PI * 4 + 0.20], [2.4, Math.PI * 4],
  ],
  // 팔 펼침(원심력 검망 확장: 1·2차 회전 내내 수평 유지 후 피니시 극대화)
  extend: [[0, 0], [0.18, 0.72], [0.44, 0.96], [1.72, 1.0], [2.00, 1.12], [2.16, 0.74], [2.36, 0], [2.4, 0]],
  // 몸체 높이/숙임 리듬
  lean: [[0, 0], [0.18, 0.20], [0.60, 0.28], [1.30, 0.30], [1.66, 0.26], [2.00, 0.38], [2.18, 0.24], [2.36, 0], [2.4, 0]],
  // 피니시 횡참 파동
  finish: [[0, 0], [1.74, 0], [1.86, 0.82], [2.00, -0.92], [2.16, -0.45], [2.36, 0], [2.4, 0]],
  // 약간의 전진감(회전하며 밟고 들어감)
  lunge: [[0, 0], [0.30, 0.14], [0.94, 0.34], [1.66, 0.56], [2.00, 0.82], [2.18, 0.44], [2.38, 0], [2.4, 0]],
};

export function swordSpinPose(t) {
  const st = easeKeys(SWORD_SPIN_KEYS.stance, t);
  const spin = easeKeys(SWORD_SPIN_KEYS.spin, t);
  const ext = easeKeys(SWORD_SPIN_KEYS.extend, t);
  const ln = easeKeys(SWORD_SPIN_KEYS.lean, t);
  const fn = easeKeys(SWORD_SPIN_KEYS.finish, t);
  const lg = easeKeys(SWORD_SPIN_KEYS.lunge, t);

  const hipsQ = qEuler(0.06 * ln, spin, 0);
  const spineQ = qEuler(0.12 * ln, 0.18 * st, -0.06 * fn);
  const spine1Q = qEuler(0.08 * ln, 0.16 * st, -0.04 * fn);
  const spine2Q = qEuler(0.05 * ln, 0.14 * st, 0);
  const neckQ = qEuler(-0.08 * ln, -0.18 * st, 0);
  const headQ = qEuler(-0.06 * ln, -0.16 * st, 0);

  // 오른팔(검수): 수평으로 넓게 펼쳐 회전 검망 형성 → 피니시 전방 수평 베기
  const rShY = 0.12 * ext - 0.12 * Math.max(0, -fn);
  const rArmX = -1.24 * Math.min(1, ext) - 0.16 * Math.abs(fn);
  const rArmY = -0.18 * ext + 0.58 * fn;
  const rArmZ = -0.34 * ext + 0.16 * fn;
  const rBend = -0.26 * ext;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(검결): 반대쪽으로 펼쳐 원심력 균형
  const lArmX = -0.52 * ext;
  const lArmY = -0.26 * ext;
  const lArmZ = 0.92 * ext;
  const lBend = -0.38 * ext;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  // 낮은 기마·선회 스텝 (hipsQ.y 제외하고 발목 X/Z만 수평 보정하여 발 비틀림 방지)
  const hipL = qEuler(-0.24 * st - 0.12 * lg, 0, 0.12 * st);
  const hipR = qEuler(0.16 * st + 0.12 * lg, 0, -0.12 * st);
  const kneeL = qX(0.36 * st + 0.14 * lg);
  const kneeR = qX(0.28 * st + 0.10 * lg);
  const footL = qMul(qInv(qMul(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(qMul(hipR, kneeR)), qY(-0.10 * st));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.12 * ext), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.12 * ext, 0, 0.12 * ext),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.12 * ext + 0.16 * fn, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.04 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.04 * lg),
  });
}
export function swordSpinHipsAt(t, skels = SKELS) {
  const lg = easeKeys(SWORD_SPIN_KEYS.lunge, t);
  return groundedHips(swordSpinPose(t), [0, 0.18 * lg], skels);
}

// ============================================================
//  anims_sword #4: dao_cleave — 2.4s 대도 초식(5연타, 호쾌한 사선 횡베기·내려치기)
//    · Hit 1 (0.32s, 15%): [기] 우상→좌하 호쾌한 사선 대도 베기
//    · Hit 2 (0.72s, 15%): [승] 좌하→우상 거친 역수 긁어올리기
//    · Hit 3 (1.14s, 16%): [승] 좌→우 넓게 쓸어버리는 대도 가로 베기
//    · Hit 4 (1.56s, 14%): [전] 몸통 회전으로 가속하는 역수 사선 베기
//    · Hit 5 (1.98s, 40%): [결] 깊게 밟고 들어가 가르는 대도 파산참 피니시
//    · 2.04s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const DAO_CLEAVE_META = {
  role: "family",
  weapon: "dao",
  duration: 2.4,
  loop: false,
  cancelAfter: 2.04,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.32, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.24 },
    { t: 0.72, dmgRatio: 0.15, sfx: "hit",    stagger: 0.26 },
    { t: 1.14, dmgRatio: 0.16, sfx: "hit",    stagger: 0.28 },
    { t: 1.56, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.26 },
    { t: 1.98, dmgRatio: 0.40, sfx: "heavy",  fx: "dao_arc", stagger: 0.58 },
  ],
};

const DAO_CLEAVE_KEYS = {
  stance: [[0, 0], [0.16, 0.80], [1.74, 0.86], [1.98, 1.0], [2.12, 0.90], [2.36, 0], [2.4, 0]],
  // 사선 대도 베기: 1타 우상→좌하(0.32), 2~4타 동안 0 유지 후 5타 대도 파산참(1.98)
  diag: [
    [0, 0], [0.16, 0.92], [0.32, -0.96], [0.46, -0.62], [0.56, 0],
    [1.64, 0], [1.80, 0.98], [1.98, -1.08], [2.14, -0.74], [2.34, 0], [2.4, 0],
  ],
  // 2타 역수 올려베기(0.72)
  rip: [[0, 0], [0.56, -0.45], [0.72, 0.96], [0.86, 0.56], [0.98, 0], [2.4, 0]],
  // 3타 좌→우 넓은 횡베기(1.14) & 4타 역수 가로참(1.56)
  sweep: [
    [0, 0], [0.98, 0.92], [1.14, -0.92], [1.28, -0.58], [1.38, 0],
    [1.42, -0.58], [1.56, 0.86], [1.66, 0.42], [1.74, 0], [2.4, 0],
  ],
  // 몸통 비틀림 (거칠고 호쾌한 대도 스윙)
  twist: [
    [0, 0], [0.16, -0.40], [0.32, 0.44], [0.46, 0.26],
    [0.56, 0.34], [0.72, -0.34], [0.88, -0.20],
    [0.98, 0.34], [1.14, -0.28], [1.28, -0.18],
    [1.42, -0.26], [1.56, 0.34], [1.76, -0.48],
    [1.98, 0.56], [2.14, 0.40], [2.36, 0], [2.4, 0],
  ],
  lean: [
    [0, 0], [0.16, -0.10], [0.32, 0.34], [0.56, 0.22],
    [0.72, -0.02], [0.98, 0.14], [1.14, 0.28],
    [1.42, 0.18], [1.56, 0.22], [1.76, -0.16],
    [1.98, 0.46], [2.14, 0.36], [2.36, 0], [2.4, 0],
  ],
  lunge: [[0, 0], [0.32, 0.40], [0.56, 0.16], [1.14, 0.44], [1.56, 0.36], [1.76, 0.22], [1.98, 0.96], [2.14, 0.64], [2.38, 0], [2.4, 0]],
};

export function daoCleavePose(t) {
  const st = easeKeys(DAO_CLEAVE_KEYS.stance, t);
  const dg = easeKeys(DAO_CLEAVE_KEYS.diag, t);
  const rp = easeKeys(DAO_CLEAVE_KEYS.rip, t);
  const sw = easeKeys(DAO_CLEAVE_KEYS.sweep, t);
  const tw = easeKeys(DAO_CLEAVE_KEYS.twist, t);
  const ln = easeKeys(DAO_CLEAVE_KEYS.lean, t);
  const lg = easeKeys(DAO_CLEAVE_KEYS.lunge, t);

  const dgUp = Math.max(0, dg), dgDn = Math.max(0, -dg);
  const rpUp = Math.max(0, rp), rpDn = Math.max(0, -rp);

  const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
  const spineQ = qEuler(0.14 * ln, 0.30 * tw, -0.07 * sw);
  const spine1Q = qEuler(0.10 * ln, 0.26 * tw, -0.04 * sw);
  const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.34 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.32 * tw, 0);

  // 오른팔(대도): 넓고 호쾌한 사선·전방 수평 호
  const rShY = -0.18 * dgUp + 0.22 * dgDn;
  const rArmX = -0.20 * st - 1.92 * dgUp - 1.02 * dgDn - 1.02 * rpUp + 0.20 * rpDn - 0.96 * Math.abs(sw);
  const rArmY = -0.24 * dgUp + 0.32 * dgDn + 0.24 * rp + 0.56 * sw;
  const rArmZ = -0.18 * st - 0.14 * dgUp + 0.22 * dgDn - 0.08 * Math.abs(sw);
  const rBend = -0.44 * st - 0.34 * dgUp + 0.22 * dgDn - 0.18 * rpUp - 0.14 * Math.abs(sw);
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 반대쪽으로 넓게 열어 균형·패기 강조
  const lArmX = 0.24 * st + 0.18 * dgDn - 0.28 * rpUp;
  const lArmY = -0.32 * st - 0.22 * tw;
  const lArmZ = 0.56 * st + 0.22 * dgUp;
  const lBend = -0.58 * st - 0.16 * lg;
  const LA = armYaw(lArmY, lArmX, lArmZ, lBend);

  // 넓고 묵직한 대도 보법 (뒷발 들림 억제)
  const hipL = qEuler(-0.32 * st - 0.18 * lg, 0, 0.11 * st);
  const hipR = qEuler(0.20 * st + 0.16 * lg, 0, -0.11 * st);
  const kneeL = qX(0.42 * st + 0.22 * lg);
  const kneeR = qX(0.20 * st + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.11 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.11 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.12 * st), RightShoulder: qY(rShY),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0, 0.10 * st),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * dgUp + 0.26 * dgDn - 0.20 * rp + 0.18 * sw, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function daoCleaveHipsAt(t, skels = SKELS) {
  const lg = easeKeys(DAO_CLEAVE_KEYS.lunge, t);
  const tw = easeKeys(DAO_CLEAVE_KEYS.twist, t);
  return groundedHips(daoCleavePose(t), [0.03 * tw, 0.22 * lg], skels);
}

// ============================================================
//  anims_staff #1: staff_sweep — 2.4s 양손 봉법 횡타·원형 쓸기 초식(5연타)
//    · Hit 1 (0.32s, 14%): [기] 양손 좌→우 수평 횡타
//    · Hit 2 (0.72s, 15%): [승] 양손 우→좌 역수 횡타
//    · Hit 3 (1.14s, 16%): [승] 허리 낮춘 전방 하단 쓸기(저횡소)
//    · Hit 4 (1.56s, 15%): [전] 머리 위로 감아 올리는 거양 회전 예비타
//    · Hit 5 (1.98s, 40%): [결] 깊게 밟고 들어가 양손으로 후려치는 전력 대횡소 피니시
//    · 2.04s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const STAFF_SWEEP_META = {
  role: "family",
  weapon: "staff",
  duration: 2.4,
  loop: false,
  cancelAfter: 2.04,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.32, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.22 },
    { t: 0.72, dmgRatio: 0.15, sfx: "hit",    stagger: 0.24 },
    { t: 1.14, dmgRatio: 0.16, sfx: "hit",    stagger: 0.26 },
    { t: 1.56, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.24 },
    { t: 1.98, dmgRatio: 0.40, sfx: "heavy",  fx: "staff_arc", stagger: 0.56 },
  ],
};

const STAFF_SWEEP_KEYS = {
  stance: [[0, 0], [0.16, 0.80], [1.74, 0.86], [1.98, 1.0], [2.14, 0.88], [2.36, 0], [2.4, 0]],
  // 양손 수평 횡타: 1타(0.32, +→-), 2타(0.72, -→+), 5타 대횡소(1.98, +→-)
  sweep: [
    [0, 0], [0.16, 0.78], [0.32, -0.82], [0.46, -0.58],
    [0.56, -0.78], [0.72, 0.82], [0.86, 0.52], [0.96, 0],
    [1.64, 0], [1.78, 0.90], [1.98, -0.96], [2.16, -0.60], [2.34, 0], [2.4, 0],
  ],
  // 3타 하단 쓸기(1.14): 구간 격리 [0.92..1.36]
  lowSweep: [[0, 0], [0.94, 0], [1.02, 0.65], [1.14, -0.82], [1.26, -0.45], [1.36, 0], [2.4, 0]],
  // 4타 머리 위 거양 회전(1.56): 구간 격리 [1.36..1.74]
  raise: [[0, 0], [1.36, 0], [1.56, 0.92], [1.66, 0.35], [1.74, 0], [2.4, 0]],
  // 몸통 비틀림 (양손과 일체 회전)
  twist: [
    [0, 0], [0.16, 0.34], [0.32, -0.34], [0.48, -0.22],
    [0.56, -0.30], [0.72, 0.34], [0.88, 0.20],
    [1.02, 0.28], [1.14, -0.32], [1.28, -0.18],
    [1.56, -0.26], [1.78, 0.42], [1.98, -0.46], [2.16, -0.28], [2.36, 0], [2.4, 0],
  ],
  lean: [
    [0, 0], [0.16, 0.14], [0.32, 0.24], [0.72, 0.24],
    [1.02, 0.34], [1.14, 0.44], [1.34, 0.20],
    [1.56, -0.12], [1.78, 0.12], [1.98, 0.36], [2.16, 0.26], [2.36, 0], [2.4, 0],
  ],
  lunge: [[0, 0], [0.32, 0.30], [0.72, 0.34], [1.14, 0.48], [1.56, 0.22], [1.78, 0.24], [1.98, 0.92], [2.16, 0.58], [2.38, 0], [2.4, 0]],
};

export function staffSweepPose(t) {
  const st = easeKeys(STAFF_SWEEP_KEYS.stance, t);
  const sw = easeKeys(STAFF_SWEEP_KEYS.sweep, t);
  const lw = easeKeys(STAFF_SWEEP_KEYS.lowSweep, t);
  const rs = easeKeys(STAFF_SWEEP_KEYS.raise, t);
  const tw = easeKeys(STAFF_SWEEP_KEYS.twist, t);
  const ln = easeKeys(STAFF_SWEEP_KEYS.lean, t);
  const lg = easeKeys(STAFF_SWEEP_KEYS.lunge, t);

  const swMag = Math.abs(sw), lwMag = Math.abs(lw);

  const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
  const spineQ = qEuler(0.14 * ln, 0.30 * tw, -0.05 * sw - 0.06 * lw);
  const spine1Q = qEuler(0.10 * ln, 0.26 * tw, -0.03 * sw - 0.04 * lw);
  const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.34 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.32 * tw, 0);

  // 양손 공통 스윙(봉을 두 손으로 쥐고 전방에서 함께 회전·쓸기)
  const armXCommon = -0.34 * st - 0.72 * swMag - 0.34 * lwMag - 1.56 * rs;
  const armYawCommon = 0.52 * sw + 0.54 * lw;

  // 오른팔(봉 뒤/중앙 파지)
  const rArmX = armXCommon - 0.14 * swMag;
  const rArmY = armYawCommon + 0.14 * st;
  const rArmZ = -0.14 * st - 0.06 * swMag;
  const rBend = -0.58 * st - 0.18 * swMag - 0.22 * rs;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔(봉 앞/보조 파지 — 오른손과 같은 방향으로 따라 이동하며 봉 거리 유지)
  const lArmX = armXCommon - 0.28 * st - 0.08 * swMag;
  const lArmY = armYawCommon - 0.22 * st;
  const lArmZ = -0.16 * st + 0.06 * swMag;
  const lBend = -0.78 * st - 0.14 * swMag - 0.20 * rs;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 낮고 안정된 봉법 기마·전방 보법 (뒷발 들림 억제)
  const hipL = qEuler(-0.30 * st - 0.18 * lg - 0.08 * lwMag, 0, 0.12 * st);
  const hipR = qEuler(0.18 * st + 0.16 * lg + 0.06 * lwMag, 0, -0.12 * st);
  const kneeL = qX(0.42 * st + 0.20 * lg + 0.14 * lwMag);
  const kneeR = qX(0.22 * st + 0.12 * lg + 0.10 * lwMag);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.12 * swMag), RightShoulder: qY(0.10 * st - 0.12 * swMag),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.20 * st, 0.10 * sw, 0),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.18 * st + 0.14 * sw - 0.22 * rs, -0.08 * sw, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function staffSweepHipsAt(t, skels = SKELS) {
  const lg = easeKeys(STAFF_SWEEP_KEYS.lunge, t);
  const tw = easeKeys(STAFF_SWEEP_KEYS.twist, t);
  return groundedHips(staffSweepPose(t), [0.025 * tw, 0.20 * lg], skels);
}

// ============================================================
//  anims_staff #2: staff_thrust — 2.2s 양손 봉법 직선 연환 찌르기 초식(5연타)
//    · Hit 1 (0.26s, 14%): [기] 양손 중단 직선 찌르기
//    · Hit 2 (0.64s, 15%): [승] 깊게 당겼다 내미는 연환 찌르기
//    · Hit 3 (1.02s, 15%): [승] 상단 사선 올려 찌르기
//    · Hit 4 (1.38s, 16%): [전] 하단 찌르기(하체 견제)
//    · Hit 5 (1.80s, 40%): [결] 큰 축기 뒤 전신 체중 실어 꿰뚫는 파천 찌르기 피니시
//    · 1.86s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const STAFF_THRUST_META = {
  role: "family",
  weapon: "staff",
  duration: 2.2,
  loop: false,
  cancelAfter: 1.86,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.26, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.20 },
    { t: 0.64, dmgRatio: 0.15, sfx: "hit",    stagger: 0.22 },
    { t: 1.02, dmgRatio: 0.15, sfx: "hit",    stagger: 0.22 },
    { t: 1.38, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.24 },
    { t: 1.80, dmgRatio: 0.40, sfx: "heavy",  fx: "staff_pierce", stagger: 0.56 },
  ],
};

const STAFF_THRUST_KEYS = {
  stance: [[0, 0], [0.14, 0.80], [1.56, 0.88], [1.80, 1.0], [1.94, 0.90], [2.16, 0], [2.2, 0]],
  // 양손 직선 찌르기 펌프: 음수=후방 당김(축기), 양수=전방 뻗음(타격)
  pump: [
    [0, 0], [0.12, -0.58], [0.26, 0.92], [0.36, 0.68],
    [0.50, -0.68], [0.64, 0.96], [0.74, 0.72],
    [0.88, -0.60], [1.02, 0.92], [1.14, 0.66],
    [1.26, -0.56], [1.38, 0.90], [1.48, 0.60],
    [1.62, -0.92], [1.80, 1.18], [1.94, 0.96], [2.14, 0], [2.2, 0],
  ],
  // 찌르기 높이 보정: +1=상단(3타 1.02), -1=하단(4타 1.38)
  aim: [
    [0, 0], [0.80, 0], [1.02, 0.88], [1.18, 0.20],
    [1.26, -0.15], [1.38, -0.82], [1.52, -0.25], [1.62, 0], [2.2, 0],
  ],
  twist: [
    [0, 0], [0.12, -0.30], [0.26, 0.34],
    [0.50, -0.34], [0.64, 0.38],
    [0.88, -0.30], [1.02, 0.34],
    [1.26, -0.28], [1.38, 0.32],
    [1.62, -0.44], [1.80, 0.48], [1.94, 0.36], [2.14, 0], [2.2, 0],
  ],
  lean: [
    [0, 0], [0.12, 0.08], [0.26, 0.28],
    [0.50, 0.08], [0.64, 0.30],
    [0.88, 0.06], [1.02, 0.16],
    [1.26, 0.26], [1.38, 0.44],
    [1.62, 0.08], [1.80, 0.42], [1.94, 0.32], [2.14, 0], [2.2, 0],
  ],
  lunge: [[0, 0], [0.26, 0.30], [0.64, 0.46], [1.02, 0.38], [1.38, 0.52], [1.62, 0.24], [1.80, 0.96], [1.96, 0.62], [2.16, 0], [2.2, 0]],
};

export function staffThrustPose(t) {
  const st = easeKeys(STAFF_THRUST_KEYS.stance, t);
  const pm = easeKeys(STAFF_THRUST_KEYS.pump, t);
  const am = easeKeys(STAFF_THRUST_KEYS.aim, t);
  const tw = easeKeys(STAFF_THRUST_KEYS.twist, t);
  const ln = easeKeys(STAFF_THRUST_KEYS.lean, t);
  const lg = easeKeys(STAFF_THRUST_KEYS.lunge, t);

  const ext = Math.max(0, pm), back = Math.max(0, -pm);
  const hi = Math.max(0, am), lo = Math.max(0, -am);

  const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
  const spineQ = qEuler(0.14 * ln, 0.30 * tw, 0);
  const spine1Q = qEuler(0.10 * ln, 0.26 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.34 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.32 * tw, 0);

  // 오른팔(봉 뒤 손잡이): 후방 축기(back) ↔ 정면 밀어내기(ext), 상/하단 각도(hi/lo)
  const rArmX = -0.22 * st - 0.92 * ext + 0.34 * back - 0.42 * hi + 0.36 * lo;
  const rArmY = -0.14 * ext - 0.10 * back;
  const rArmZ = -0.08 * st + 0.08 * ext;
  const rBend = -0.78 * st + 0.56 * ext - 0.48 * back;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔(봉 앞 보조): 오른손과 나란히 전방으로 뻗어 직선 궤도 유지
  const lArmX = -0.44 * st - 0.88 * ext + 0.18 * back - 0.44 * hi + 0.34 * lo;
  const lArmY = -0.26 * st - 0.06 * ext;
  const lArmZ = -0.12 * st;
  const lBend = -0.82 * st + 0.56 * ext - 0.32 * back;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 전방 직선 보법 (뒷발 들림 억제)
  const hipL = qEuler(-0.30 * st - 0.18 * lg - 0.06 * lo, 0, 0.11 * st);
  const hipR = qEuler(0.18 * st + 0.16 * lg + 0.06 * lo, 0, -0.11 * st);
  const kneeL = qX(0.42 * st + 0.20 * lg + 0.12 * lo);
  const kneeR = qX(0.20 * st + 0.12 * lg + 0.08 * lo);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.11 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.11 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.14 * ext), RightShoulder: qY(0.10 * st + 0.18 * ext - 0.16 * back),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st - 0.14 * ext, 0, 0),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.20 * st - 0.18 * ext, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function staffThrustHipsAt(t, skels = SKELS) {
  const lg = easeKeys(STAFF_THRUST_KEYS.lunge, t);
  const tw = easeKeys(STAFF_THRUST_KEYS.twist, t);
  return groundedHips(staffThrustPose(t), [0.02 * tw, 0.22 * lg], skels);
}

// ============================================================
//  anims_hidden #1: hidden_throw — 2.0s 한 손 날렵 암기 투척 초식(5연타)
//    · Hit 1 (0.22s, 15%): [기] 오른손 측면 재빠른 1연 비침 투척
//    · Hit 2 (0.54s, 15%): [승] 왼손 역수 연속 투척
//    · Hit 3 (0.88s, 16%): [승] 오른손 소매 털기 정면 투척
//    · Hit 4 (1.24s, 16%): [전] 몸을 낮춘 측면 스텝 왼손 저자세 투척
//    · Hit 5 (1.62s, 38%): [결] 허리 뒤까지 크게 감아 쏘아 보내는 연주비침 피니시
//    · 1.70s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const HIDDEN_THROW_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.0,
  loop: false,
  cancelAfter: 1.70,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.22, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.16 },
    { t: 0.54, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.16 },
    { t: 0.88, dmgRatio: 0.16, sfx: "hit",    stagger: 0.18 },
    { t: 1.24, dmgRatio: 0.16, sfx: "hit",    stagger: 0.18 },
    { t: 1.62, dmgRatio: 0.38, sfx: "heavy",  fx: "hidden_dart", stagger: 0.42 },
  ],
};

const HIDDEN_THROW_KEYS = {
  stance: [[0, 0], [0.12, 0.72], [1.44, 0.82], [1.62, 1.0], [1.74, 0.86], [1.96, 0], [2.0, 0]],
  // 오른손 투척: 음수=장전(뒤/가슴 앞), 양수=전방 날렵 스냅 투척 (1타 0.22, 3타 0.88, 5타 1.62)
  rThrow: [
    [0, 0], [0.10, -0.68], [0.22, 0.98], [0.32, 0.62], [0.42, 0],
    [0.74, -0.72], [0.88, 1.02], [0.98, 0.64], [1.10, 0],
    [1.46, -0.96], [1.62, 1.18], [1.76, 0.82], [1.96, 0], [2.0, 0],
  ],
  // 왼손 투척: 2타(0.54), 4타 저자세(1.24)
  lThrow: [
    [0, 0], [0.40, 0], [0.44, -0.68], [0.54, 0.98], [0.64, 0.58], [0.74, 0],
    [1.08, 0], [1.12, -0.72], [1.24, 1.02], [1.34, 0.62], [1.46, 0], [2.0, 0],
  ],
  // 4타 저자세 회피 숙임
  duck: [[0, 0], [1.06, 0], [1.24, 1.0], [1.38, 0.35], [1.48, 0], [2.0, 0]],
  // 좌우 민첩 체중 이동
  sidestep: [[0, 0], [0.22, -0.05], [0.54, 0.06], [0.88, -0.05], [1.24, 0.11], [1.62, -0.06], [1.96, 0], [2.0, 0]],
  twist: [
    [0, 0], [0.10, -0.34], [0.22, 0.42],
    [0.42, 0.34], [0.54, -0.44],
    [0.74, -0.38], [0.88, 0.46],
    [1.10, 0.36], [1.24, -0.46],
    [1.46, -0.52], [1.62, 0.58], [1.76, 0.40], [1.96, 0], [2.0, 0],
  ],
  lean: [
    [0, 0], [0.22, 0.24], [0.54, 0.22], [0.88, 0.28], [1.24, 0.42], [1.46, 0.12], [1.62, 0.38], [1.96, 0], [2.0, 0],
  ],
  lunge: [[0, 0], [0.22, 0.24], [0.54, 0.18], [0.88, 0.34], [1.24, 0.26], [1.46, 0.14], [1.62, 0.72], [1.76, 0.46], [1.96, 0], [2.0, 0]],
};

export function hiddenThrowPose(t) {
  const st = easeKeys(HIDDEN_THROW_KEYS.stance, t);
  const rt = easeKeys(HIDDEN_THROW_KEYS.rThrow, t);
  const lt = easeKeys(HIDDEN_THROW_KEYS.lThrow, t);
  const dk = easeKeys(HIDDEN_THROW_KEYS.duck, t);
  const tw = easeKeys(HIDDEN_THROW_KEYS.twist, t);
  const ln = easeKeys(HIDDEN_THROW_KEYS.lean, t);
  const lg = easeKeys(HIDDEN_THROW_KEYS.lunge, t);

  const rOut = Math.max(0, rt), rBack = Math.max(0, -rt);
  const lOut = Math.max(0, lt), lBack = Math.max(0, -lt);

  const hipsQ = qEuler(0.06 * ln + 0.08 * dk, 0.28 * tw, 0);
  const spineQ = qEuler(0.14 * ln + 0.10 * dk, 0.30 * tw, 0);
  const spine1Q = qEuler(0.10 * ln + 0.06 * dk, 0.26 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.34 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.32 * tw, 0);

  // 오른팔: 가슴/허리 뒤로 감아 당겼다(rBack) 전방 일직선 스냅 투척(rOut)
  const rArmX = -0.22 * st - 1.18 * rOut + 0.42 * rBack;
  const rArmY = -0.18 * rOut - 0.36 * rBack;
  const rArmZ = -0.14 * st - 0.12 * rBack + 0.08 * rOut;
  const rBend = -0.68 * st + 0.46 * rOut - 0.56 * rBack;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 반대쪽 연속 비침 투척(lOut/lBack)
  const lArmX = -0.22 * st - 1.18 * lOut + 0.42 * lBack;
  const lArmY = 0.18 * lOut + 0.36 * lBack;
  const lArmZ = 0.14 * st + 0.12 * lBack - 0.08 * lOut;
  const lBend = -0.68 * st + 0.46 * lOut - 0.56 * lBack;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 민첩한 낮은 보법 (뒷발 들림 억제)
  const hipL = qEuler(-0.28 * st - 0.16 * lg - 0.18 * dk, 0, 0.10 * st);
  const hipR = qEuler(0.18 * st + 0.14 * lg - 0.16 * dk, 0, -0.10 * st);
  const kneeL = qX(0.38 * st + 0.18 * lg + 0.28 * dk);
  const kneeR = qX(0.22 * st + 0.12 * lg + 0.24 * dk);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.12 * lOut + 0.12 * lBack), RightShoulder: qY(0.12 * rOut - 0.12 * rBack),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.36 * lOut + 0.26 * lBack, 0, 0),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.36 * rOut + 0.26 * rBack, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function hiddenThrowHipsAt(t, skels = SKELS) {
  const lg = easeKeys(HIDDEN_THROW_KEYS.lunge, t);
  const ss = easeKeys(HIDDEN_THROW_KEYS.sidestep, t);
  return groundedHips(hiddenThrowPose(t), [ss, 0.16 * lg], skels);
}

// ============================================================
//  anims_hidden #2: hidden_fan — 2.2s 양손 부채꼴·교차 산탄 투척 초식(5연타)
//    · Hit 1 (0.28s, 14%): [기] 양손을 가슴 앞에서 좌우로 활짝 펼쳐 쏘는 부채꼴 산탄
//    · Hit 2 (0.64s, 15%): [승] 오른손 상단 · 왼손 하단 교차 산탄 투척
//    · Hit 3 (1.00s, 15%): [승] 왼손 상단 · 오른손 하단 역교차 산탄 투척
//    · Hit 4 (1.38s, 16%): [전] 양손을 허리에서 끌어올려 전방 상단으로 펼치는 상승 산탄
//    · Hit 5 (1.78s, 40%): [결] 깊게 웅크렸다가 양손을 전방 좌우로 폭발적으로 흩뿌리는 만천 부채꼴 피니시
//    · 1.86s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const HIDDEN_FAN_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.2,
  loop: false,
  cancelAfter: 1.86,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.28, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.16 },
    { t: 0.64, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.18 },
    { t: 1.00, dmgRatio: 0.15, sfx: "hit",    stagger: 0.18 },
    { t: 1.38, dmgRatio: 0.16, sfx: "hit",    stagger: 0.20 },
    { t: 1.78, dmgRatio: 0.40, sfx: "heavy",  fx: "hidden_fan", stagger: 0.46 },
  ],
};

const HIDDEN_FAN_KEYS = {
  stance: [[0, 0], [0.12, 0.76], [1.56, 0.86], [1.78, 1.0], [1.94, 0.82], [2.16, 0], [2.2, 0]],
  // 양손 가슴 안쪽 장전(gather): 각 타격 직전 교차로 모으기
  gather: [
    [0, 0], [0.14, 0.92], [0.22, 0.24], [0.28, 0],
    [0.44, 0], [0.50, 0.86], [0.58, 0.22], [0.64, 0],
    [0.80, 0], [0.86, 0.86], [0.94, 0.22], [1.00, 0],
    [1.16, 0], [1.24, 0.90], [1.32, 0.18], [1.38, 0],
    [1.54, 0], [1.62, 1.08], [1.72, 0.20], [1.78, 0],
    [2.2, 0],
  ],
  // 양손 전방 부채꼴 전개(fan): 양손이 동시에 전방 좌우로 활짝 펼쳐짐
  fan: [
    [0, 0], [0.16, 0], [0.28, 0.96], [0.38, 0.62], [0.46, 0],
    [0.52, 0], [0.64, 0.94], [0.74, 0.56], [0.82, 0],
    [0.88, 0], [1.00, 0.94], [1.10, 0.56], [1.18, 0],
    [1.26, 0], [1.38, 0.98], [1.48, 0.58], [1.56, 0],
    [1.64, 0], [1.78, 1.24], [1.94, 0.84], [2.16, 0], [2.2, 0],
  ],
  // 상·하 교차 산탄: +1 = 오른손 상단/왼손 하단(2타), -1 = 왼손 상단/오른손 하단(3타)
  hl: [
    [0, 0], [0.44, 0], [0.64, 1.0], [0.76, 0.40], [0.84, 0],
    [1.00, -1.0], [1.12, -0.40], [1.20, 0], [2.2, 0],
  ],
  // 4타 상승 산탄
  rise: [[0, 0], [1.16, 0], [1.38, 1.0], [1.50, 0.45], [1.58, 0], [2.2, 0]],
  // 5타 전 웅크림(crouch)
  crouch: [[0, 0], [1.48, 0], [1.62, 1.0], [1.74, 0.42], [1.82, 0.14], [2.04, 0], [2.2, 0]],
  // 상체 회전(교차 타격 리듬)
  twist: [
    [0, 0], [0.14, 0], [0.28, 0.04],
    [0.50, -0.26], [0.64, 0.24],
    [0.86, 0.26], [1.00, -0.24],
    [1.24, 0], [1.38, 0],
    [1.62, -0.10], [1.78, 0.12], [1.98, 0], [2.2, 0],
  ],
  lean: [
    [0, 0], [0.14, -0.06], [0.28, 0.22],
    [0.50, 0.14], [0.64, 0.24],
    [0.86, 0.14], [1.00, 0.24],
    [1.24, 0.34], [1.38, -0.06],
    [1.62, 0.44], [1.78, 0.36], [1.94, 0.20], [2.16, 0], [2.2, 0],
  ],
  lunge: [
    [0, 0], [0.28, 0.22], [0.64, 0.26], [1.00, 0.26], [1.38, 0.32],
    [1.62, 0.18], [1.78, 0.76], [1.94, 0.48], [2.16, 0], [2.2, 0],
  ],
};

export function hiddenFanPose(t) {
  const st = easeKeys(HIDDEN_FAN_KEYS.stance, t);
  const g = easeKeys(HIDDEN_FAN_KEYS.gather, t);
  const f = easeKeys(HIDDEN_FAN_KEYS.fan, t);
  const hl = easeKeys(HIDDEN_FAN_KEYS.hl, t);
  const rs = easeKeys(HIDDEN_FAN_KEYS.rise, t);
  const cr = easeKeys(HIDDEN_FAN_KEYS.crouch, t);
  const tw = easeKeys(HIDDEN_FAN_KEYS.twist, t);
  const ln = easeKeys(HIDDEN_FAN_KEYS.lean, t);
  const lg = easeKeys(HIDDEN_FAN_KEYS.lunge, t);

  const rHigh = Math.max(0, hl), rLow = Math.max(0, -hl);
  const lHigh = Math.max(0, -hl), lLow = Math.max(0, hl);

  const hipsQ = qEuler(0.06 * ln + 0.12 * cr, 0.20 * tw, 0);
  const spineQ = qEuler(0.14 * ln + 0.14 * cr - 0.10 * rs, 0.22 * tw, 0);
  const spine1Q = qEuler(0.10 * ln + 0.08 * cr - 0.08 * rs, 0.18 * tw, 0);
  const spine2Q = qEuler(0.06 * ln - 0.06 * rs, 0.14 * tw, 0);
  const neckQ = qEuler(-0.12 * ln - 0.08 * cr + 0.06 * rs, -0.24 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.06 * cr + 0.04 * rs, -0.20 * tw, 0);

  // 오른팔: 가슴 앞 모음(g, +Z 안쪽) → 전방 좌우 부채꼴 전개(f, -Y/-Z 바깥쪽) + 상하 교차 + 상승
  const rArmX = -0.24 * st - 0.68 * g - 1.06 * f - 0.26 * rHigh + 0.20 * rLow - 0.34 * rs;
  const rArmY = 0.26 * g - 0.56 * f;
  const rArmZ = -0.14 * st + 0.42 * g - 0.28 * f;
  const rBend = -0.72 * st - 0.66 * g + 0.54 * f;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔: 거울 대칭 + 역교차(lHigh/lLow) + 상승
  const lArmX = -0.24 * st - 0.68 * g - 1.06 * f - 0.26 * lHigh + 0.20 * lLow - 0.34 * rs;
  const lArmY = -0.26 * g + 0.56 * f;
  const lArmZ = 0.14 * st - 0.42 * g + 0.28 * f;
  const lBend = -0.72 * st - 0.66 * g + 0.54 * f;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 안정된 낮은 마보·전궁 보법 (웅크림 및 피니시 뒷발 접지 유지)
  const hipL = qEuler(-0.28 * st - 0.16 * lg - 0.28 * cr, 0, 0.12 * st);
  const hipR = qEuler(0.16 * st + 0.14 * lg - 0.24 * cr, 0, -0.12 * st);
  const kneeL = qX(0.36 * st + 0.18 * lg + 0.42 * cr);
  const kneeR = qX(0.22 * st + 0.12 * lg + 0.38 * cr);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.14 * g - 0.18 * f), RightShoulder: qY(-0.14 * g + 0.18 * f),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.34 * f + 0.24 * g, 0, -0.18 * f),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.34 * f + 0.24 * g, 0, 0.18 * f),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function hiddenFanHipsAt(t, skels = SKELS) {
  const lg = easeKeys(HIDDEN_FAN_KEYS.lunge, t);
  const tw = easeKeys(HIDDEN_FAN_KEYS.twist, t);
  return groundedHips(hiddenFanPose(t), [0.04 * tw, 0.18 * lg], skels);
}

// ============================================================
//  anims_qigong #1: qigong_channel — 2.4s 단전 기운 응집 · 호신강기 전개(4연타)
//    · Hit 1 (0.42s, 18%): [기] 마보 침신 후 양손을 넓게 감아 단전으로 끌어모으는 1차 파동
//    · Hit 2 (0.90s, 20%): [승] 단전에서 가슴 앞까지 기운을 끌어올리는 내공 응집 파동
//    · Hit 3 (1.40s, 22%): [전] 양손을 머리 위 하늘로 치켜세워 천지기를 받아들이는 수렴 파동
//    · Hit 4 (1.92s, 40%): [결] 깊게 웅크려 압축한 뒤 양장을 사방으로 폭발 전개하는 호신강기 링 피니시
//    · 2.04s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const QIGONG_CHANNEL_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.4,
  loop: false,
  cancelAfter: 2.04,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.42, dmgRatio: 0.18, sfx: "whoosh", stagger: 0.16 },
    { t: 0.90, dmgRatio: 0.20, sfx: "hit",    stagger: 0.20 },
    { t: 1.40, dmgRatio: 0.22, sfx: "hit",    stagger: 0.22 },
    { t: 1.92, dmgRatio: 0.40, sfx: "heavy",  fx: "qigong_ring", stagger: 0.46 },
  ],
};

const QIGONG_CHANNEL_KEYS = {
  // 마보(馬步) 기마세 유지
  stance: [[0, 0], [0.22, 0.85], [1.92, 1.0], [2.12, 0.72], [2.36, 0], [2.4, 0]],
  // 1타 전 외곽 쓸기(sweepOut): 양팔을 넓게 벌려 외기를 끌어들임
  sweepOut: [[0, 0], [0.18, 0.92], [0.34, 0.22], [0.42, 0], [2.4, 0]],
  // 단전 응집(dantian): 양손을 아랫배 앞 작은 공 형태로 모음
  dantian: [
    [0, 0], [0.24, 0], [0.42, 1.0], [0.58, 0.72], [0.72, 0], [2.4, 0],
  ],
  // 2타 가슴 앞 상승 응집(chest)
  chest: [
    [0, 0], [0.58, 0], [0.90, 1.0], [1.08, 0.42], [1.20, 0], [2.4, 0],
  ],
  // 3타 천지기 흡수(sky): 양팔을 머리 위로 활짝 치켜올림
  sky: [
    [0, 0], [1.08, 0], [1.40, 1.0], [1.56, 0.35], [1.66, 0], [2.4, 0],
  ],
  // 4타 직전 압축·웅크림(compress)
  compress: [
    [0, 0], [1.52, 0], [1.72, 1.0], [1.84, 0.26], [1.92, 0], [2.4, 0],
  ],
  // 4타 호신강기 폭발 전개(burst)
  burst: [
    [0, 0], [1.76, 0], [1.92, 1.0], [2.10, 0.78], [2.34, 0], [2.4, 0],
  ],
  // 가슴 펴기·상체 호흡(breath): 음수=살짝 젖힘(기운 확장), 양수=살짝 숙임(응집)
  breath: [
    [0, 0], [0.18, -0.08], [0.42, 0.20], [0.90, 0.04],
    [1.40, -0.18], [1.72, 0.34], [1.92, -0.12], [2.12, -0.06], [2.36, 0], [2.4, 0],
  ],
  // 약간의 하체 침강(squat): 압축과 마보 피니시에서 묵직한 중심 유지
  squat: [
    [0, 0], [0.42, 0.45], [0.90, 0.32], [1.40, 0.14],
    [1.72, 0.96], [1.92, 0.56], [2.12, 0.34], [2.36, 0], [2.4, 0],
  ],
};

export function qigongChannelPose(t) {
  const st = easeKeys(QIGONG_CHANNEL_KEYS.stance, t);
  const sw = easeKeys(QIGONG_CHANNEL_KEYS.sweepOut, t);
  const dt = easeKeys(QIGONG_CHANNEL_KEYS.dantian, t);
  const ch = easeKeys(QIGONG_CHANNEL_KEYS.chest, t);
  const sk = easeKeys(QIGONG_CHANNEL_KEYS.sky, t);
  const cp = easeKeys(QIGONG_CHANNEL_KEYS.compress, t);
  const bu = easeKeys(QIGONG_CHANNEL_KEYS.burst, t);
  const br = easeKeys(QIGONG_CHANNEL_KEYS.breath, t);
  const sq = easeKeys(QIGONG_CHANNEL_KEYS.squat, t);

  const hipsQ = qEuler(0.06 * br + 0.08 * sq, 0, 0);
  const spineQ = qEuler(0.10 * br + 0.08 * sq, 0, 0);
  const spine1Q = qEuler(0.08 * br, 0, 0);
  const spine2Q = qEuler(0.06 * br, 0, 0);
  const neckQ = qEuler(-0.12 * sk - 0.08 * br, 0, 0);
  const headQ = qEuler(-0.12 * sk - 0.06 * br, 0, 0);

  // 오른팔 대칭 운기 궤적:
  //   sweepOut(외곽) → dantian(단전 앞) → chest(가슴 앞) → sky(머리 위) → compress(가슴 밀착) → burst(전방 좌우 폭발)
  const rArmX = -0.18 * st - 0.55 * sw - 0.24 * dt - 1.04 * ch - 2.38 * sk - 0.44 * cp - 1.38 * bu;
  const rArmY = -0.45 * sw + 0.30 * dt + 0.24 * ch + 0.42 * cp - 0.48 * bu;
  const rArmZ = -0.16 * st - 0.62 * sw + 0.28 * dt + 0.28 * ch - 0.28 * sk + 0.30 * cp - 0.24 * bu;
  const rBend = -0.44 * st - 0.24 * sw - 0.72 * dt - 0.92 * ch - 0.16 * sk - 0.96 * cp - 0.14 * bu;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔 정확 거울 대칭
  const lArmX = rArmX;
  const lArmY = -rArmY;
  const lArmZ = -rArmZ;
  const lBend = rBend;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 묵직한 대칭 마보(馬步) — 양발 완전 접지 유지
  const hipL = qEuler(-0.26 * st - 0.30 * sq, 0.10 * st, 0.18 * st);
  const hipR = qEuler(-0.26 * st - 0.30 * sq, -0.10 * st, -0.18 * st);
  const kneeL = qX(0.32 * st + 0.48 * sq);
  const kneeR = qX(0.32 * st + 0.48 * sq);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qY(-0.14 * st));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.12 * sw + 0.14 * dt + 0.16 * cp - 0.18 * bu),
    RightShoulder: qY(0.12 * sw - 0.14 * dt - 0.16 * cp + 0.18 * bu),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.28 * bu + 0.18 * dt + 0.24 * ch, 0, -0.22 * bu),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * bu + 0.18 * dt + 0.24 * ch, 0, 0.22 * bu),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.04 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.04 * st),
  });
}
export function qigongChannelHipsAt(t, skels = SKELS) {
  return groundedHips(qigongChannelPose(t), [0, 0], skels);
}

// ============================================================
//  anims_qigong #2: demon_burst — 2.3s 웅크림 흡기 · 혈기 폭발(4연타)
//    · Hit 1 (0.34s, 18%): [기] 상체를 낮게 내밀며 오른팔 흡정 갈퀴를 전방으로 뻗기
//    · Hit 2 (0.78s, 20%): [승] 양팔을 거칠게 몸 안쪽으로 끌어당기는 흡기(吸氣) 폭흡 파동
//    · Hit 3 (1.24s, 20%): [전] 비틀며 양손을 심장 앞에 깊게 움켜쥐는 웅크림 혈기 응축
//    · Hit 4 (1.72s, 42%): [결] 상체를 뒤로 젖히며 고개를 치켜들고 양팔을 좌우로 찢어 펼치는 혈해 폭발 피니시
//    · 1.96s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const DEMON_BURST_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.3,
  loop: false,
  cancelAfter: 1.96,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.34, dmgRatio: 0.18, sfx: "whoosh", stagger: 0.18 },
    { t: 0.78, dmgRatio: 0.20, sfx: "hit",    stagger: 0.22 },
    { t: 1.24, dmgRatio: 0.20, sfx: "hit",    stagger: 0.22 },
    { t: 1.72, dmgRatio: 0.42, sfx: "heavy",  fx: "demon_burst", stagger: 0.50 },
  ],
};

const DEMON_BURST_KEYS = {
  stance: [[0, 0], [0.16, 0.80], [1.72, 1.0], [1.96, 0.82], [2.26, 0], [2.3, 0]],
  // 1타 오른팔 전방 흡정 갈퀴 뻗기(reach)
  reach: [[0, 0], [0.16, -0.32], [0.34, 1.0], [0.48, 0.62], [0.58, 0], [2.3, 0]],
  // 2타 양팔 흡기 끌어당기기(absorb): 전방→가슴/복부 안쪽
  absorb: [[0, 0], [0.48, 0], [0.60, 0.55], [0.78, 1.0], [0.94, 0.36], [1.04, 0], [2.3, 0]],
  // 3타·4타 전 깊은 웅크림 혈기 응축(coil)
  coil: [
    [0, 0], [0.96, 0], [1.24, 0.88], [1.46, 1.12], [1.58, 0.34], [1.72, 0], [2.3, 0],
  ],
  // 4타 혈기 폭발 전개(erupt): 양팔을 넓게 뒤·바깥으로 찢어 펼침
  erupt: [[0, 0], [1.54, 0], [1.72, 1.16], [1.94, 0.86], [2.24, 0], [2.3, 0]],
  // 포식성 숙임(+)/포효 젖힘(-)
  lean: [
    [0, 0], [0.18, 0.14], [0.34, 0.36], [0.78, 0.24],
    [1.24, 0.44], [1.46, 0.56], [1.72, -0.30], [1.96, -0.14], [2.26, 0], [2.3, 0],
  ],
  twist: [
    [0, 0], [0.18, -0.26], [0.34, 0.38], [0.78, -0.12],
    [1.24, -0.34], [1.46, 0.18], [1.72, 0], [2.3, 0],
  ],
  squat: [
    [0, 0], [0.34, 0.32], [0.78, 0.48], [1.24, 0.82], [1.46, 1.05],
    [1.72, 0.42], [1.96, 0.28], [2.26, 0], [2.3, 0],
  ],
  lunge: [
    [0, 0], [0.34, 0.52], [0.78, 0.18], [1.24, 0.12], [1.46, 0.08],
    [1.72, 0.62], [1.96, 0.38], [2.26, 0], [2.3, 0],
  ],
};

export function demonBurstPose(t) {
  const st = easeKeys(DEMON_BURST_KEYS.stance, t);
  const rc = easeKeys(DEMON_BURST_KEYS.reach, t);
  const ab = easeKeys(DEMON_BURST_KEYS.absorb, t);
  const cl = easeKeys(DEMON_BURST_KEYS.coil, t);
  const er = easeKeys(DEMON_BURST_KEYS.erupt, t);
  const ln = easeKeys(DEMON_BURST_KEYS.lean, t);
  const tw = easeKeys(DEMON_BURST_KEYS.twist, t);
  const sq = easeKeys(DEMON_BURST_KEYS.squat, t);
  const lg = easeKeys(DEMON_BURST_KEYS.lunge, t);

  const rcOut = Math.max(0, rc), rcBack = Math.max(0, -rc);
  const erPos = Math.max(0, er);

  const hipsQ = qEuler(0.08 * ln + 0.06 * sq, 0.22 * tw, 0);
  const spineQ = qEuler(0.18 * ln + 0.08 * sq, 0.24 * tw, 0);
  const spine1Q = qEuler(0.14 * ln, 0.20 * tw, 0);
  const spine2Q = qEuler(0.10 * ln, 0.14 * tw, 0);
  const neckQ = qEuler(-0.14 * ln - 0.18 * erPos, -0.26 * tw, 0);
  const headQ = qEuler(-0.12 * ln - 0.22 * erPos, -0.22 * tw, 0);

  // 오른팔: 흡정 갈퀴 뻗기(rcOut) → 흡기 끌어당기기(ab) → 심장 앞 웅크림(cl) → 폭발적 양팔 전개(er)
  const rArmX = -0.26 * st - 1.32 * rcOut + 0.34 * rcBack - 0.42 * ab - 0.62 * cl - 1.12 * erPos;
  const rArmY = -0.14 * rcOut - 0.32 * rcBack + 0.22 * ab + 0.42 * cl - 0.72 * erPos;
  const rArmZ = -0.16 * st + 0.06 * rcOut + 0.26 * ab + 0.38 * cl - 0.36 * erPos;
  const rBend = -0.56 * st + 0.42 * rcOut - 0.44 * rcBack - 0.82 * ab - 0.96 * cl + 0.34 * erPos;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔: 1타 보조 균형 → 흡기(ab) → 심장 앞 교차 응축(cl) → 폭발적 좌우 찢기(er)
  const lArmX = -0.26 * st - 0.38 * rcOut - 0.48 * ab - 0.66 * cl - 1.12 * erPos;
  const lArmY = -0.20 * rcOut - 0.22 * ab - 0.42 * cl + 0.72 * erPos;
  const lArmZ = 0.16 * st + 0.22 * rcOut - 0.26 * ab - 0.38 * cl + 0.36 * erPos;
  const lBend = -0.56 * st - 0.48 * rcOut - 0.82 * ab - 0.96 * cl + 0.34 * erPos;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 야성적인 낮은 보법 (웅크림 깊게, 폭발 시 든든하게 접지)
  const hipL = qEuler(-0.30 * st - 0.28 * sq - 0.14 * lg, 0.08 * st, 0.18 * st);
  const hipR = qEuler(0.14 * st - 0.24 * sq + 0.12 * lg, -0.08 * st, -0.18 * st);
  const kneeL = qX(0.38 * st + 0.46 * sq + 0.16 * lg);
  const kneeR = qX(0.24 * st + 0.42 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.04 * lg, -0.14 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.16 * ab + 0.18 * cl - 0.24 * erPos),
    RightShoulder: qY(-0.16 * ab - 0.18 * cl + 0.24 * erPos),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.36 * ab + 0.38 * cl - 0.32 * erPos, 0, -0.24 * erPos),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.30 * rcOut + 0.36 * ab + 0.38 * cl - 0.32 * erPos, 0, 0.24 * erPos),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function demonBurstHipsAt(t, skels = SKELS) {
  const lg = easeKeys(DEMON_BURST_KEYS.lunge, t);
  return groundedHips(demonBurstPose(t), [0, 0.16 * lg], skels);
}

// ============================================================
//  anims_lightness #1: lightness_dash — 2.0s 저자세 고속 질주 · 잔상 스텝(4연타)
//    · Hit 1 (0.28s, 20%): [기] 상체를 낮춰 오른쪽으로 미끄러지는 1보 신형 도약 스텝
//    · Hit 2 (0.68s, 20%): [승] 왼쪽으로 급전환하며 잔상을 남기는 2보 교차 질주 스텝
//    · Hit 3 (1.12s, 22%): [전] 양팔을 뒤로 젖히고 전방으로 치고 나가는 3보 유성 쾌주
//    · Hit 4 (1.56s, 38%): [결] 낮은 자세로 급제동하며 한 손을 앞으로 뻗고 뒷팔을 펴는 귀영 정지 피니시
//    · 1.70s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const LIGHTNESS_DASH_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.0,
  loop: false,
  cancelAfter: 1.70,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.28, dmgRatio: 0.20, sfx: "whoosh", stagger: 0.14 },
    { t: 0.68, dmgRatio: 0.20, sfx: "whoosh", stagger: 0.14 },
    { t: 1.12, dmgRatio: 0.22, sfx: "whoosh", stagger: 0.16 },
    { t: 1.56, dmgRatio: 0.38, sfx: "heavy",  fx: "lightness_dash", stagger: 0.24 },
  ],
};

const LIGHTNESS_DASH_KEYS = {
  stance: [[0, 0], [0.12, 0.85], [1.56, 1.0], [1.74, 0.78], [1.96, 0], [2.0, 0]],
  // 지그재그 횡이동 (+X=왼, -X=오른)
  side: [
    [0, 0], [0.28, -0.18], [0.48, -0.06], [0.68, 0.18],
    [0.92, 0.04], [1.12, -0.04], [1.56, 0.06], [1.74, 0.02], [1.96, 0], [2.0, 0],
  ],
  // 유선형 전경사(lean): 질주 시 깊게 앞으로 숙여 공기저항 최소화
  lean: [
    [0, 0], [0.12, 0.34], [0.28, 0.56], [0.48, 0.38], [0.68, 0.58],
    [0.92, 0.42], [1.12, 0.72], [1.34, 0.50], [1.56, 0.36], [1.74, 0.22], [1.96, 0], [2.0, 0],
  ],
  // 상체 측면 뱅크/회전(bank)
  bank: [
    [0, 0], [0.28, -0.44], [0.48, 0], [0.68, 0.44],
    [0.92, 0], [1.12, -0.12], [1.56, 0.38], [1.74, 0.22], [1.96, 0], [2.0, 0],
  ],
  // 양팔 후방 유선형 젖힘(stream): 1·2·3보 고속 질주
  stream: [
    [0, 0], [0.14, 0.38], [0.28, 0.92], [0.48, 0.62], [0.68, 0.94],
    [0.92, 0.66], [1.12, 1.12], [1.34, 0.55], [1.46, 0], [2.0, 0],
  ],
  // 4타 급제동 자세(brake): 오른손 전방 가드·왼팔 뒤로 날개처럼 펼침
  brake: [[0, 0], [1.34, 0], [1.56, 1.0], [1.74, 0.76], [1.96, 0], [2.0, 0]],
  // 전진 런지 스트라이드(+Z)
  lunge: [
    [0, 0], [0.28, 0.46], [0.68, 0.52], [1.12, 0.88], [1.34, 0.66],
    [1.56, 0.62], [1.74, 0.38], [1.96, 0], [2.0, 0],
  ],
  // 고속 보법 다리 교대(+1=왼다리 앞, -1=오른다리 앞)
  stride: [
    [0, 0], [0.28, 1.0], [0.68, -1.0], [1.12, 1.0], [1.56, 0.85], [1.96, 0], [2.0, 0],
  ],
};

export function lightnessDashPose(t) {
  const st = easeKeys(LIGHTNESS_DASH_KEYS.stance, t);
  const ln = easeKeys(LIGHTNESS_DASH_KEYS.lean, t);
  const bk = easeKeys(LIGHTNESS_DASH_KEYS.bank, t);
  const sm = easeKeys(LIGHTNESS_DASH_KEYS.stream, t);
  const br = easeKeys(LIGHTNESS_DASH_KEYS.brake, t);
  const sd = easeKeys(LIGHTNESS_DASH_KEYS.stride, t);
  const lg = easeKeys(LIGHTNESS_DASH_KEYS.lunge, t);

  const lFwd = Math.max(0, sd), rFwd = Math.max(0, -sd);

  const hipsQ = qEuler(0.10 * ln, 0.24 * bk, -0.14 * bk);
  const spineQ = qEuler(0.18 * ln, 0.22 * bk, -0.10 * bk);
  const spine1Q = qEuler(0.14 * ln, 0.16 * bk, -0.06 * bk);
  const spine2Q = qEuler(0.10 * ln, 0.12 * bk, 0);
  // 고개는 정면 주시(깊은 숙임 상쇄)
  const neckQ = qEuler(-0.26 * ln, -0.24 * bk, 0.08 * bk);
  const headQ = qEuler(-0.22 * ln, -0.20 * bk, 0.06 * bk);

  // 오른팔: 고속 질주 시 뒤로 젖혀 바람을 가름(sm) → 급제동 시 전방 수직/수평 장법 견제(br)
  const rArmX = -0.14 * st + 0.88 * sm - 1.34 * br;
  const rArmY = -0.18 * sm - 0.12 * br;
  const rArmZ = -0.18 * st - 0.28 * sm + 0.10 * br;
  const rBend = -0.44 * st + 0.18 * sm + 0.26 * br;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔: 고속 질주 시 뒤로 젖힘(sm) → 급제동 시 뒤·바깥으로 날개처럼 균형(br)
  const lArmX = -0.14 * st + 0.88 * sm + 0.64 * br;
  const lArmY = 0.18 * sm + 0.34 * br;
  const lArmZ = 0.18 * st + 0.28 * sm + 0.56 * br;
  const lBend = -0.44 * st + 0.18 * sm - 0.16 * br;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 빠른 교대 보법 (지상 접지 안정)
  const hipL = qEuler(-0.34 * lFwd + 0.20 * rFwd - 0.18 * st - 0.10 * lg, 0, 0.12 * st);
  const hipR = qEuler(-0.34 * rFwd + 0.20 * lFwd - 0.18 * st + 0.08 * lg, 0, -0.12 * st);
  const kneeL = qX(0.36 * st + 0.24 * lFwd + 0.14 * rFwd);
  const kneeR = qX(0.36 * st + 0.24 * rFwd + 0.14 * lFwd);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qEuler(0.04 * rFwd, 0.08 * st, 0));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.04 * lFwd, -0.08 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.14 * sm - 0.18 * br), RightShoulder: qY(0.14 * sm + 0.18 * br),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.24 * sm + 0.20 * br, 0, 0),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.24 * sm - 0.34 * br, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function lightnessDashHipsAt(t, skels = SKELS) {
  const ss = easeKeys(LIGHTNESS_DASH_KEYS.side, t);
  const lg = easeKeys(LIGHTNESS_DASH_KEYS.lunge, t);
  return groundedHips(lightnessDashPose(t), [ss, 0.24 * lg], skels);
}

// ============================================================
//  anims_lightness #2: lightness_float — 2.2s 답설·답수 체공 도약(4연타)
//    · Hit 1 (0.34s, 18%): [기] 발끝으로 수면을 톡 밟아 가볍게 떠오르는 1단 답수 도약
//    · Hit 2 (0.78s, 20%): [승] 양팔을 제비 날개처럼 펼치며 우측으로 선회 체공하는 2단 답설 활공
//    · Hit 3 (1.24s, 22%): [전] 반대 방향으로 부드럽게 몸을 돌려 가장 높게 솟아오르는 3단 소요 체공
//    · Hit 4 (1.72s, 40%): [결] 발밑 수파·눈꽃 링을 퍼뜨리며 깃털처럼 사뿐히 착지하는 피니시
//    · 1.88s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const LIGHTNESS_FLOAT_META = {
  role: "family",
  weapon: "unarmed",
  duration: 2.2,
  loop: false,
  cancelAfter: 1.88,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.34, dmgRatio: 0.18, sfx: "whoosh", stagger: 0.14 },
    { t: 0.78, dmgRatio: 0.20, sfx: "whoosh", stagger: 0.14 },
    { t: 1.24, dmgRatio: 0.22, sfx: "whoosh", stagger: 0.16 },
    { t: 1.72, dmgRatio: 0.40, sfx: "heavy",  fx: "lightness_float", stagger: 0.24 },
  ],
};

const LIGHTNESS_FLOAT_KEYS = {
  stance: [[0, 0], [0.16, 0.80], [1.72, 1.0], [1.94, 0.65], [2.16, 0], [2.2, 0]],
  // 실제 체공 높이(airLift, meters): 1단(0.16m) → 2단(0.24m) → 3단 최고(0.32m) → 사뿐 착지(0.00m)
  airLift: [
    [0, 0], [0.14, 0.00], [0.34, 0.16], [0.54, 0.04],
    [0.78, 0.24], [1.00, 0.06],
    [1.24, 0.32], [1.54, 0.12], [1.72, 0.00], [2.2, 0],
  ],
  // 우아한 좌우 활공 궤적
  side: [
    [0, 0], [0.34, -0.08], [0.78, -0.18], [1.00, 0.00],
    [1.24, 0.18], [1.54, 0.06], [1.72, 0], [2.2, 0],
  ],
  // 제비 날개(wing): 체공 시 양팔을 부드럽게 좌우로 펼침
  wing: [
    [0, 0], [0.14, 0.22], [0.34, 0.85], [0.54, 0.50],
    [0.78, 1.02], [1.00, 0.58], [1.24, 1.12], [1.54, 0.72],
    [1.72, 0.90], [1.94, 0.45], [2.16, 0], [2.2, 0],
  ],
  // 좌우 선회 뱅크(+1=오른 활공 기울기, -1=왼 활공 기울기)
  bank: [
    [0, 0], [0.34, -0.26], [0.78, -0.44], [1.00, 0],
    [1.24, 0.44], [1.54, 0.14], [1.72, 0], [2.2, 0],
  ],
  // 학/제비 체공 다리 자세: 한쪽 무릎 가볍게 들어올림 (+1=왼다리 들기, -1=오른다리 들기)
  tuck: [
    [0, 0], [0.14, 0], [0.34, 0.72], [0.54, 0.18],
    [0.78, -0.88], [1.00, 0.16], [1.24, 0.96], [1.54, 0.34],
    [1.72, 0], [2.2, 0],
  ],
  // 착지 충격 흡수 살짝 굽힘
  land: [[0, 0], [0.14, 0.36], [0.24, 0], [0.54, 0.18], [0.64, 0], [1.56, 0], [1.72, 0.48], [1.94, 0.18], [2.16, 0], [2.2, 0]],
};

export function lightnessFloatPose(t) {
  const st = easeKeys(LIGHTNESS_FLOAT_KEYS.stance, t);
  const wg = easeKeys(LIGHTNESS_FLOAT_KEYS.wing, t);
  const bk = easeKeys(LIGHTNESS_FLOAT_KEYS.bank, t);
  const tk = easeKeys(LIGHTNESS_FLOAT_KEYS.tuck, t);
  const ld = easeKeys(LIGHTNESS_FLOAT_KEYS.land, t);
  const air = easeKeys(LIGHTNESS_FLOAT_KEYS.airLift, t);

  const lLift = Math.max(0, tk), rLift = Math.max(0, -tk);
  const liftAmt = Math.min(1, air / 0.25);

  const hipsQ = qEuler(-0.04 * liftAmt + 0.06 * ld, 0.22 * bk, -0.14 * bk);
  const spineQ = qEuler(-0.06 * liftAmt + 0.10 * ld, 0.20 * bk, -0.10 * bk);
  const spine1Q = qEuler(-0.04 * liftAmt + 0.06 * ld, 0.16 * bk, -0.06 * bk);
  const spine2Q = qEuler(-0.04 * liftAmt, 0.12 * bk, 0);
  const neckQ = qEuler(0.06 * liftAmt - 0.08 * ld, -0.22 * bk, 0.08 * bk);
  const headQ = qEuler(0.04 * liftAmt - 0.06 * ld, -0.18 * bk, 0.06 * bk);

  // 양팔 제비 날개 활공: 옆으로 부드럽게 펼치고 손목이 하늘로 살짝 들림
  const rArmX = -0.18 * st - 0.28 * wg + 0.16 * bk;
  const rArmY = -0.14 * wg;
  const rArmZ = -0.16 * st - 0.96 * wg + 0.20 * Math.max(0, -bk);
  const rBend = -0.34 * st - 0.12 * wg;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  const lArmX = -0.18 * st - 0.28 * wg - 0.16 * bk;
  const lArmY = 0.14 * wg;
  const lArmZ = 0.16 * st + 0.96 * wg - 0.20 * Math.max(0, bk);
  const lBend = -0.34 * st - 0.12 * wg;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 가벼운 답설·답수 발끝 포인트 & 무릎 접기
  const hipL = qEuler(-0.14 * st - 0.62 * lLift + 0.22 * rLift - 0.20 * ld, 0, 0.08 * st);
  const hipR = qEuler(-0.14 * st - 0.62 * rLift + 0.22 * lLift - 0.20 * ld, 0, -0.08 * st);
  const kneeL = qX(0.18 * st + 0.78 * lLift + 0.16 * rLift + 0.34 * ld);
  const kneeR = qX(0.18 * st + 0.78 * rLift + 0.16 * lLift + 0.34 * ld);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qEuler(0.42 * lLift, 0.08 * st, 0));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.42 * rLift, -0.08 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.08 * wg), RightShoulder: qY(0.08 * wg),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.18 * wg, 0, 0.28 * wg),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.18 * wg, 0, -0.28 * wg),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(0.24 * lLift),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(0.24 * rLift),
  });
}
export function lightnessFloatHipsAt(t, skels = SKELS) {
  const ss = easeKeys(LIGHTNESS_FLOAT_KEYS.side, t);
  const air = easeKeys(LIGHTNESS_FLOAT_KEYS.airLift, t);
  const h = groundedHips(lightnessFloatPose(t), [ss, 0.12 * Math.sin(Math.PI * Math.min(1, t / 2.2))], skels);
  return [h[0], h[1] + air, h[2]];
}

// ============================================================
//  [P1 전용] anims_palm #5: gaebang_dragon_palm — 3.6s 개방 항룡장(7연타)
//    · Hit 1 (0.36s, 10%): [기·잠룡물용] 낮은 말보 오른손 비틀어 밀기
//    · Hit 2 (0.78s, 11%): [승·견룡재전] 왼장 교대 정면 강장
//    · Hit 3 (1.22s, 11%): [승·신룡파미] 오른 상단·왼 하단 대각 횡장
//    · Hit 4 (1.66s, 12%): [전·시승육룡] 양장 하늘로 치올리는 쌍룡 승천장
//    · Hit 5 (2.12s, 12%): [전·비룡재천] 오른팔 맹렬한 관통 연타장
//    · Hit 6 (2.54s, 12%): [결·항룡축기] 깊은 기마세 허리 쌍장 응축 파동
//    · Hit 7 (2.98s, 32%): [결·항룡유회] 양장을 앞으로 폭발시키는 금빛 용형 충격파 피니시
//    · 3.16s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const GAEBANG_DRAGON_PALM_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.6,
  loop: false,
  cancelAfter: 3.16,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.36, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.18 },
    { t: 0.78, dmgRatio: 0.11, sfx: "hit",    stagger: 0.20 },
    { t: 1.22, dmgRatio: 0.11, sfx: "hit",    stagger: 0.22 },
    { t: 1.66, dmgRatio: 0.12, sfx: "hit",    stagger: 0.24 },
    { t: 2.12, dmgRatio: 0.12, sfx: "hit",    stagger: 0.26 },
    { t: 2.54, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.28 },
    { t: 2.98, dmgRatio: 0.32, sfx: "heavy",  fx: "golden_dragon_wave", stagger: 0.62 },
  ],
};

const GAEBANG_DRAGON_PALM_KEYS = {
  stance: [[0, 0], [0.18, 0.85], [2.98, 1.0], [3.22, 0.82], [3.54, 0], [3.6, 0]],
  // 오른장 전방 추장: 1타(0.36), 5타(2.12)
  rPush: [
    [0, 0], [0.18, -0.78], [0.36, 1.05], [0.52, 0.56], [0.62, 0],
    [1.92, 0], [1.96, -0.82], [2.12, 1.12], [2.26, 0.60], [2.36, 0], [3.6, 0],
  ],
  // 왼장 전방 추장: 2타(0.78)
  lPush: [
    [0, 0], [0.58, 0], [0.62, -0.80], [0.78, 1.08], [0.94, 0.56], [1.04, 0], [3.6, 0],
  ],
  // 3타 대각 횡장(sweep): 오른손 상단 횡격 · 왼손 하단 쓸기
  sweep: [[0, 0], [1.02, 0], [1.08, -0.58], [1.22, 1.05], [1.36, 0.48], [1.44, 0], [3.6, 0]],
  // 4타 쌍룡 승천장(rise): 양장을 머리 위로 치올림
  rise: [[0, 0], [1.44, 0], [1.54, -0.35], [1.66, 1.08], [1.82, 0.48], [1.92, 0], [3.6, 0]],
  // 6타 항룡 축기(coil): 깊은 말보 + 양장을 허리 양옆으로 크게 당겨 모음
  coil: [[0, 0], [2.34, 0], [2.54, 1.08], [2.74, 1.24], [2.86, 0.28], [2.98, 0], [3.6, 0]],
  // 7타 항룡유회 폭발 쌍장(twin): 양장을 앞으로 묵직하게 뻗으며 비틀어 폭발
  twin: [[0, 0], [2.80, 0], [2.98, 1.26], [3.22, 0.90], [3.54, 0], [3.6, 0]],
  // 상체 회전
  twist: [
    [0, 0], [0.18, -0.38], [0.36, 0.46],
    [0.62, 0.36], [0.78, -0.48],
    [1.08, -0.42], [1.22, 0.44],
    [1.50, 0], [1.66, 0],
    [1.96, -0.44], [2.12, 0.52],
    [2.36, 0], [2.54, -0.10], [2.74, 0.10], [2.98, 0], [3.6, 0],
  ],
  // 묵직한 전경사
  lean: [
    [0, 0], [0.18, 0.16], [0.36, 0.34], [0.78, 0.36], [1.22, 0.30],
    [1.50, 0.34], [1.66, -0.12], [2.12, 0.38],
    [2.54, 0.44], [2.74, 0.52], [2.98, 0.42], [3.22, 0.24], [3.54, 0], [3.6, 0],
  ],
  // 말보(기마) 침강
  squat: [
    [0, 0], [0.36, 0.46], [0.78, 0.50], [1.22, 0.52], [1.66, 0.20],
    [2.12, 0.52], [2.54, 0.92], [2.74, 1.08], [2.98, 0.58], [3.22, 0.38], [3.54, 0], [3.6, 0],
  ],
  // 전진 런지 (+Z)
  lunge: [
    [0, 0], [0.36, 0.36], [0.78, 0.42], [1.22, 0.38], [1.66, 0.30],
    [2.12, 0.54], [2.54, 0.16], [2.74, 0.10], [2.98, 0.88], [3.22, 0.56], [3.54, 0], [3.6, 0],
  ],
};

export function gaebangDragonPalmPose(t) {
  const st = easeKeys(GAEBANG_DRAGON_PALM_KEYS.stance, t);
  const rp = easeKeys(GAEBANG_DRAGON_PALM_KEYS.rPush, t);
  const lp = easeKeys(GAEBANG_DRAGON_PALM_KEYS.lPush, t);
  const sw = easeKeys(GAEBANG_DRAGON_PALM_KEYS.sweep, t);
  const rs = easeKeys(GAEBANG_DRAGON_PALM_KEYS.rise, t);
  const cl = easeKeys(GAEBANG_DRAGON_PALM_KEYS.coil, t);
  const twP = easeKeys(GAEBANG_DRAGON_PALM_KEYS.twin, t);
  const tw = easeKeys(GAEBANG_DRAGON_PALM_KEYS.twist, t);
  const ln = easeKeys(GAEBANG_DRAGON_PALM_KEYS.lean, t);
  const sq = easeKeys(GAEBANG_DRAGON_PALM_KEYS.squat, t);
  const lg = easeKeys(GAEBANG_DRAGON_PALM_KEYS.lunge, t);

  const rOut = Math.max(0, rp), rBack = Math.max(0, -rp);
  const lOut = Math.max(0, lp), lBack = Math.max(0, -lp);
  const swOut = Math.max(0, sw), swBack = Math.max(0, -sw);
  const rsUp = Math.max(0, rs), rsDn = Math.max(0, -rs);
  const twOut = Math.max(0, twP);

  const hipsQ = qEuler(0.08 * ln + 0.08 * sq, 0.24 * tw, 0);
  const spineQ = qEuler(0.16 * ln + 0.08 * sq, 0.26 * tw, 0);
  const spine1Q = qEuler(0.12 * ln, 0.22 * tw, 0);
  const spine2Q = qEuler(0.08 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.14 * ln - 0.12 * rsUp, -0.26 * tw, 0);
  const headQ = qEuler(-0.12 * ln - 0.12 * rsUp, -0.22 * tw, 0);

  // 오른팔: 추장(rOut) · 대각상단횡격(swOut) · 승천(rsUp) · 허리축기(cl) · 항룡쌍장피니시(twOut)
  const rArmX = -0.28 * st - 1.18 * rOut + 0.48 * rBack - 1.48 * swOut + 0.26 * swBack
    - 2.28 * rsUp + 0.30 * rsDn + 0.56 * cl - 1.16 * twOut;
  const rArmY = -0.14 * rOut - 0.36 * rBack + 0.32 * swOut - 0.34 * swBack - 0.14 * cl - 0.08 * twOut;
  const rArmZ = -0.16 * st + 0.06 * rOut - 0.18 * rBack + 0.18 * swOut - 0.24 * swBack
    - 0.22 * rsUp - 0.28 * cl + 0.08 * twOut;
  const rBend = -0.74 * st + 0.54 * rOut - 0.52 * rBack + 0.32 * swOut - 0.22 * swBack
    + 0.42 * rsUp - 0.62 * cl + 0.56 * twOut;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 교대추장(lOut) · 대각하단쓸기(swOut) · 승천(rsUp) · 허리축기(cl) · 항룡쌍장피니시(twOut)
  const lArmX = -0.28 * st - 1.18 * lOut + 0.48 * lBack - 0.84 * swOut + 0.24 * swBack
    - 2.28 * rsUp + 0.30 * rsDn + 0.56 * cl - 1.16 * twOut;
  const lArmY = 0.14 * lOut + 0.36 * lBack - 0.30 * swOut + 0.34 * swBack + 0.14 * cl + 0.08 * twOut;
  const lArmZ = 0.16 * st - 0.06 * lOut + 0.18 * lBack - 0.18 * swOut + 0.24 * swBack
    + 0.22 * rsUp + 0.28 * cl - 0.08 * twOut;
  const lBend = -0.74 * st + 0.54 * lOut - 0.52 * lBack + 0.28 * swOut - 0.22 * swBack
    + 0.42 * rsUp - 0.62 * cl + 0.56 * twOut;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 손목: 용장(龍掌) 직립 — 손바닥을 앞으로 바짝 세워 묵직하게 밀어냄
  const palmFlip = (out, back) => qEuler(-0.62 * out + 0.28 * back, 0, 0);
  const rHand = qEuler(-0.62 * (rOut + twOut) - 0.36 * swOut - 0.30 * rsUp + 0.34 * (rBack + cl), 0, 0.28 * twOut);
  const lHand = qEuler(-0.62 * (lOut + twOut) - 0.36 * swOut - 0.30 * rsUp + 0.34 * (lBack + cl), 0, -0.28 * twOut);

  // 묵직한 말보(기마) — 전방 폭발 시 안정된 전궁 접지
  const hipL = qEuler(-0.32 * st - 0.28 * sq - 0.14 * lg, 0.10 * st, 0.20 * st);
  const hipR = qEuler(-0.16 * st - 0.26 * sq + 0.12 * lg, -0.10 * st, -0.20 * st);
  const kneeL = qX(0.38 * st + 0.46 * sq + 0.16 * lg);
  const kneeR = qX(0.28 * st + 0.42 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.14 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.14 * (lOut + twOut) + 0.16 * (lBack + cl)),
    RightShoulder: qY(0.14 * (rOut + twOut) - 0.16 * (rBack + cl)),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: lHand,
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: rHand,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function gaebangDragonPalmHipsAt(t, skels = SKELS) {
  const lg = easeKeys(GAEBANG_DRAGON_PALM_KEYS.lunge, t);
  const tw = easeKeys(GAEBANG_DRAGON_PALM_KEYS.twist, t);
  return groundedHips(gaebangDragonPalmPose(t), [0.02 * tw, 0.20 * lg], skels);
}

// ============================================================
//  [P1 전용] anims_sword #5: huashan_plum_bloom — 3.4s 화산 매화만발검(8연타)
//    · Hit 1 (0.30s,  8%): [기] 전방 도약 1연 상단 쾌속 찌르기
//    · Hit 2 (0.58s,  8%): [기] 전방 도약 2연 중단 쾌속 찌르기
//    · Hit 3 (0.86s, 10%): [기] 전방 도약 3연 깊게 관통 찌르기
//    · Hit 4 (1.24s, 10%): [승] 우하→좌상 매화 올려베기
//    · Hit 5 (1.60s, 10%): [승] 좌상→우하 매화 대각 내려베기
//    · Hit 6 (2.00s, 11%): [전] 360° 회전 개화 1연 횡참
//    · Hit 7 (2.38s, 11%): [전] 360° 회전 개화 2연 횡참
//    · Hit 8 (2.82s, 32%): [결] 가볍게 솟았다 착지하며 만개 매화 피니시 대참
//    · 2.98s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const HUASHAN_PLUM_BLOOM_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.4,
  loop: false,
  cancelAfter: 2.98,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.30, dmgRatio: 0.08, sfx: "whoosh", stagger: 0.14 },
    { t: 0.58, dmgRatio: 0.08, sfx: "whoosh", stagger: 0.14 },
    { t: 0.86, dmgRatio: 0.10, sfx: "hit",    stagger: 0.16 },
    { t: 1.24, dmgRatio: 0.10, sfx: "hit",    stagger: 0.18 },
    { t: 1.60, dmgRatio: 0.10, sfx: "hit",    stagger: 0.18 },
    { t: 2.00, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.20 },
    { t: 2.38, dmgRatio: 0.11, sfx: "hit",    stagger: 0.22 },
    { t: 2.82, dmgRatio: 0.32, sfx: "heavy",  fx: "plum_bloom_flurry", stagger: 0.56 },
  ],
};

const HUASHAN_PLUM_BLOOM_KEYS = {
  stance: [[0, 0], [0.14, 0.82], [2.82, 1.0], [3.04, 0.80], [3.34, 0], [3.4, 0]],
  // 1·2·3타 전방 도약 3연 쾌속 찌르기(thrust)
  thrust: [
    [0, 0], [0.14, -0.68], [0.30, 1.02], [0.42, -0.52], [0.58, 1.08],
    [0.70, -0.58], [0.86, 1.18], [1.00, 0.52], [1.08, 0], [3.4, 0],
  ],
  // 3연 찌르기 높이 변화(+1=상단, 0=중단, -1=깊은 중단)
  tHeight: [
    [0, 0], [0.30, 0.65], [0.58, 0.0], [0.86, -0.25], [1.08, 0], [3.4, 0],
  ],
  // 4타 올려베기(+1), 5타 대각 내려베기(-1)
  diag: [
    [0, 0], [1.04, 0], [1.08, -0.65], [1.24, 1.02], [1.38, 0.42], [1.44, 0],
    [1.48, 0.82], [1.60, -1.04], [1.72, -0.35], [1.78, 0], [3.4, 0],
  ],
  // 6·7타 360° 회전 개화(spinY: 라디안, 0 → 2π 부드러운 단방향 회전)
  spinY: [
    [0, 0], [1.74, 0], [2.00, Math.PI * 0.72], [2.22, Math.PI * 1.40],
    [2.52, Math.PI * 2.0], [3.4, Math.PI * 2.0],
  ],
  // 회전 개화 중 팔 전방 수평 확장(bloom)
  bloom: [
    [0, 0], [1.74, 0], [1.90, 0.96], [2.38, 1.04], [2.54, 0.25], [2.62, 0], [3.4, 0],
  ],
  // 8타 만개 매화 피니시 대참(fin): 오른쪽 크게 당겼다가 정면 수평 폭발 베기
  finWind: [[0, 0], [2.56, 0], [2.68, 1.0], [2.76, 0.20], [2.82, 0], [3.4, 0]],
  finSlash: [[0, 0], [2.68, 0], [2.82, 1.18], [3.04, 0.86], [3.34, 0], [3.4, 0]],
  // 가벼운 도약(airLift): 3연 찌르기(0.08m) + 피니시 도약(0.18m)
  airLift: [
    [0, 0], [0.16, 0], [0.30, 0.08], [0.42, 0.02], [0.58, 0.08], [0.70, 0.02], [0.86, 0.10], [1.04, 0],
    [2.58, 0], [2.70, 0.18], [2.82, 0.00], [3.4, 0],
  ],
  twist: [
    [0, 0], [0.14, -0.34], [0.30, 0.36], [0.42, -0.26], [0.58, 0.38], [0.70, -0.32], [0.86, 0.44],
    [1.08, -0.38], [1.24, 0.42], [1.46, 0.36], [1.60, -0.44], [1.74, 0],
    [2.56, 0], [2.68, -0.58], [2.82, 0.56], [3.04, 0.32], [3.34, 0], [3.4, 0],
  ],
  lean: [
    [0, 0], [0.30, 0.32], [0.58, 0.34], [0.86, 0.40],
    [1.24, 0.18], [1.60, 0.34], [2.00, 0.20], [2.38, 0.22],
    [2.68, 0.14], [2.82, 0.38], [3.04, 0.22], [3.34, 0], [3.4, 0],
  ],
  lunge: [
    [0, 0], [0.30, 0.32], [0.58, 0.46], [0.86, 0.64],
    [1.24, 0.36], [1.60, 0.42], [2.00, 0.34], [2.38, 0.38],
    [2.68, 0.20], [2.82, 0.78], [3.04, 0.48], [3.34, 0], [3.4, 0],
  ],
};

export function huashanPlumBloomPose(t) {
  const st = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.stance, t);
  const th = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.thrust, t);
  const thH = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.tHeight, t);
  const dg = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.diag, t);
  const sp = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.spinY, t);
  const bl = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.bloom, t);
  const fw = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.finWind, t);
  const fs = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.finSlash, t);
  const tw = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.twist, t);
  const ln = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.lean, t);
  const lg = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.lunge, t);

  const thOut = Math.max(0, th), thBack = Math.max(0, -th);
  const dgUp = Math.max(0, dg), dgDn = Math.max(0, -dg);

  // Hips 회전: spinY(단방향 2π 회전)과 twist 분리 → 발 수평화는 spinY 제외(뒤틀림 방지)
  const hipsPR = qX(0.06 * ln);
  const hipsQ = qMul(qY(sp + 0.24 * tw), hipsPR);
  const spineQ = qEuler(0.14 * ln, 0.26 * tw, 0);
  const spine1Q = qEuler(0.10 * ln, 0.22 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.10 * ln, -0.26 * tw, 0);
  const headQ = qEuler(-0.08 * ln, -0.22 * tw, 0);

  // 검지 오른팔: 3연 찌르기(thOut) · 올려베기(dgUp) · 내려베기(dgDn) · 회전 개화(bl) · 피니시(fw→fs)
  const rArmX = -0.20 * st
    - 1.24 * thOut - 0.28 * thH * thOut + 0.36 * thBack
    - 1.68 * dgUp - 0.72 * dgDn
    - 1.42 * bl
    - 1.38 * fw - 1.32 * fs;
  const rArmY = -0.16 * thOut - 0.32 * thBack
    + 0.24 * dgUp - 0.30 * dgDn
    - 0.38 * bl
    - 0.76 * fw + 0.56 * fs;
  const rArmZ = -0.14 * st + 0.06 * thOut - 0.14 * thBack
    + 0.16 * dgUp - 0.18 * dgDn
    - 0.24 * bl
    - 0.28 * fw + 0.22 * fs;
  const rBend = -0.52 * st + 0.44 * thOut - 0.58 * thBack
    + 0.26 * (dgUp + dgDn) + 0.36 * bl - 0.12 * fw + 0.42 * fs;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 검결(劍訣) — 우아하게 뒤/옆으로 균형을 잡으며 회전 개화 시 날개처럼 펼침
  const lArmX = -0.22 * st + 0.42 * thOut - 0.32 * dgUp + 0.20 * dgDn - 0.92 * bl - 0.40 * fw + 0.48 * fs;
  const lArmY = 0.24 * thOut + 0.58 * bl + 0.26 * fs;
  const lArmZ = 0.20 * st + 0.36 * thOut + 0.46 * bl + 0.32 * fs;
  const lBend = -0.46 * st - 0.22 * bl - 0.24 * fs;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 경쾌한 화산 보법 (hipsQ.y 제외로 회전 시 발 뒤틀림 0)
  const hipL = qEuler(-0.28 * st - 0.16 * lg, 0, 0.12 * st);
  const hipR = qEuler(0.16 * st + 0.12 * lg, 0, -0.12 * st);
  const kneeL = qX(0.34 * st + 0.18 * lg);
  const kneeR = qX(0.22 * st + 0.10 * lg);
  const footL = qMul(qInv(qMul(qMul(hipsPR, hipL), kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(qMul(qMul(hipsPR, hipR), kneeR)), qEuler(0.05 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.16 * bl - 0.14 * fs),
    RightShoulder: qY(0.14 * thOut - 0.22 * fw + 0.20 * fs),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.24 * bl, 0, -0.16 * bl),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * thOut - 0.22 * fs, 0, 0.22 * fs),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function huashanPlumBloomHipsAt(t, skels = SKELS) {
  const lg = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.lunge, t);
  const air = easeKeys(HUASHAN_PLUM_BLOOM_KEYS.airLift, t);
  const h = groundedHips(huashanPlumBloomPose(t), [0, 0.24 * lg], skels);
  return [h[0], h[1] + air, h[2]];
}

// ============================================================
//  [P1 전용] anims_sword #6: wudang_taiji_sword — 3.8s 무당 태극검(7연타)
//    · Hit 1 (0.42s, 10%): [기·삼환투월] 우→좌 완만한 태극 원호 흘려 받기
//    · Hit 2 (0.90s, 11%): [승·대요수] 좌→우 되돌아오는 부드러운 음(陰) 원호
//    · Hit 3 (1.38s, 12%): [승·진보난추] 반보 전진과 함께 고요하게 뻗는 직선 찌르기
//    · Hit 4 (1.88s, 12%): [전·신선지노] 360° 완만 선회 음양 원호 흘리기
//    · Hit 5 (2.36s, 12%): [전·삼재귀일] 상단에서 아래로 감아 내리는 양(陽) 하강 원호
//    · Hit 6 (2.80s, 11%): [결·태극응집] 가슴 앞 검과 검결이 교차하는 고요한 압축 파동
//    · Hit 7 (3.22s, 32%): [결·태극합일] 전방 깊숙이 관통하는 청백 음양 일직선 찌르기 피니시
//    · 3.36s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const WUDANG_TAIJI_SWORD_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.8,
  loop: false,
  cancelAfter: 3.36,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.42, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.16 },
    { t: 0.90, dmgRatio: 0.11, sfx: "hit",    stagger: 0.18 },
    { t: 1.38, dmgRatio: 0.12, sfx: "hit",    stagger: 0.20 },
    { t: 1.88, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.20 },
    { t: 2.36, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 2.80, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.20 },
    { t: 3.22, dmgRatio: 0.32, sfx: "heavy",  fx: "taiji_yin_yang_arc", stagger: 0.56 },
  ],
};

const WUDANG_TAIJI_SWORD_KEYS = {
  stance: [[0, 0], [0.22, 0.80], [3.22, 1.0], [3.46, 0.72], [3.76, 0], [3.8, 0]],
  // 1·2타 태극 원호 스윙(+1=우측 바깥, -1=좌측 안쪽)
  arcX: [
    [0, 0], [0.20, 0.92], [0.42, -0.96], [0.68, -0.78], [0.90, 0.96], [1.14, 0], [3.8, 0],
  ],
  // 원호 높이 파동(sin형 완만한 상하 곡선)
  arcY: [
    [0, 0], [0.20, -0.25], [0.42, 0.32], [0.68, 0.48], [0.90, -0.18], [1.14, 0], [3.8, 0],
  ],
  // 3타(1.38) · 7타(3.22) 고요한 직선 찌르기(thrust)
  thrust: [
    [0, 0], [1.14, 0], [1.22, -0.62], [1.38, 1.04], [1.54, 0.38], [1.62, 0],
    [2.92, 0], [3.04, -0.72], [3.22, 1.24], [3.46, 0.84], [3.74, 0], [3.8, 0],
  ],
  // 4·5타 완만한 360° 태극 선회(spinY: 0 → 2π)
  spinY: [
    [0, 0], [1.58, 0], [1.88, Math.PI * 0.70], [2.22, Math.PI * 1.48],
    [2.56, Math.PI * 2.0], [3.8, Math.PI * 2.0],
  ],
  // 선회 중 유려한 검 원호(orbit)
  orbit: [
    [0, 0], [1.58, 0], [1.88, 0.98], [2.14, 1.05], [2.36, 0.92], [2.56, 0.24], [2.66, 0], [3.8, 0],
  ],
  // 5타 하강 원호(drop)
  drop: [[0, 0], [2.06, 0], [2.16, -0.55], [2.36, 0.95], [2.54, 0.28], [2.64, 0], [3.8, 0]],
  // 6타 가슴 앞 검·검결 태극 응집(gather)
  gather: [[0, 0], [2.58, 0], [2.80, 1.0], [2.98, 0.32], [3.08, 0], [3.8, 0]],
  // 상체 회전
  twist: [
    [0, 0], [0.20, -0.34], [0.42, 0.38], [0.68, 0.28], [0.90, -0.38],
    [1.22, -0.32], [1.38, 0.36], [1.58, 0],
    [2.64, 0], [2.80, -0.18], [3.04, -0.44], [3.22, 0.42], [3.46, 0.22], [3.74, 0], [3.8, 0],
  ],
  lean: [
    [0, 0], [0.42, 0.14], [0.90, 0.16], [1.38, 0.28],
    [1.88, 0.12], [2.36, 0.22], [2.80, 0.18], [3.22, 0.34], [3.46, 0.18], [3.74, 0], [3.8, 0],
  ],
  squat: [
    [0, 0], [0.42, 0.38], [0.90, 0.42], [1.38, 0.34],
    [1.88, 0.26], [2.36, 0.48], [2.80, 0.66], [3.22, 0.44], [3.46, 0.26], [3.74, 0], [3.8, 0],
  ],
  lunge: [
    [0, 0], [0.42, 0.24], [0.90, 0.26], [1.38, 0.54],
    [1.88, 0.28], [2.36, 0.32], [2.80, 0.14], [3.22, 0.78], [3.46, 0.48], [3.74, 0], [3.8, 0],
  ],
};

export function wudangTaijiSwordPose(t) {
  const st = easeKeys(WUDANG_TAIJI_SWORD_KEYS.stance, t);
  const ax = easeKeys(WUDANG_TAIJI_SWORD_KEYS.arcX, t);
  const ay = easeKeys(WUDANG_TAIJI_SWORD_KEYS.arcY, t);
  const th = easeKeys(WUDANG_TAIJI_SWORD_KEYS.thrust, t);
  const sp = easeKeys(WUDANG_TAIJI_SWORD_KEYS.spinY, t);
  const ob = easeKeys(WUDANG_TAIJI_SWORD_KEYS.orbit, t);
  const dr = easeKeys(WUDANG_TAIJI_SWORD_KEYS.drop, t);
  const ga = easeKeys(WUDANG_TAIJI_SWORD_KEYS.gather, t);
  const tw = easeKeys(WUDANG_TAIJI_SWORD_KEYS.twist, t);
  const ln = easeKeys(WUDANG_TAIJI_SWORD_KEYS.lean, t);
  const sq = easeKeys(WUDANG_TAIJI_SWORD_KEYS.squat, t);
  const lg = easeKeys(WUDANG_TAIJI_SWORD_KEYS.lunge, t);

  const thOut = Math.max(0, th), thBack = Math.max(0, -th);
  const drUp = Math.max(0, -dr), drDn = Math.max(0, dr);

  // Hips: spinY(완만 2π 회전) 분리 → 발 뒤틀림 0
  const hipsPR = qX(0.05 * ln + 0.06 * sq);
  const hipsQ = qMul(qY(sp + 0.22 * tw), hipsPR);
  const spineQ = qEuler(0.12 * ln + 0.06 * sq, 0.24 * tw, 0);
  const spine1Q = qEuler(0.08 * ln, 0.20 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.14 * tw, 0);
  const neckQ = qEuler(-0.08 * ln, -0.24 * tw, 0);
  const headQ = qEuler(-0.06 * ln, -0.20 * tw, 0);

  // 오른팔: 완만한 태극 원호(ax/ay) · 고요한 직선 찌르기(thOut) · 선회(ob) · 하강(dr) · 응집(ga)
  const rArmX = -0.22 * st
    - 1.18 * Math.abs(ax) - 0.34 * ay
    - 1.24 * thOut + 0.32 * thBack
    - 1.38 * ob
    - 0.62 * drUp + 0.32 * drDn
    - 0.88 * ga;
  const rArmY = -0.62 * ax - 0.16 * thOut - 0.28 * thBack - 0.42 * ob + 0.32 * ga;
  const rArmZ = -0.16 * st - 0.26 * ax + 0.08 * thOut - 0.24 * ob + 0.28 * ga;
  const rBend = -0.58 * st + 0.22 * Math.abs(ax) + 0.46 * thOut - 0.48 * thBack + 0.32 * ob - 0.56 * ga;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔(검결): 오른팔과 항상 음양의 원호 균형을 이루며 가슴 앞에서 엇갈려 흐름
  const lArmX = -0.24 * st - 0.92 * Math.abs(ax) + 0.28 * ay + 0.38 * thOut - 0.86 * ob - 0.86 * ga;
  const lArmY = -0.44 * ax + 0.22 * thOut + 0.56 * ob - 0.36 * ga;
  const lArmZ = 0.22 * st + 0.24 * Math.max(0, ax) + 0.34 * thOut + 0.42 * ob - 0.30 * ga;
  const lBend = -0.68 * st - 0.24 * ob - 0.52 * ga;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.14, lBend));

  // 유려하고 낮은 무당 태극 보법 (hipsQ.y 제외로 발 뒤틀림 0)
  const hipL = qEuler(-0.28 * st - 0.22 * sq - 0.14 * lg, 0.08 * st, 0.16 * st);
  const hipR = qEuler(0.12 * st - 0.18 * sq + 0.12 * lg, -0.08 * st, -0.16 * st);
  const kneeL = qX(0.34 * st + 0.36 * sq + 0.16 * lg);
  const kneeR = qX(0.24 * st + 0.32 * sq + 0.10 * lg);
  const footL = qMul(qInv(qMul(qMul(hipsPR, hipL), kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(qMul(qMul(hipsPR, hipR), kneeR)), qEuler(0.04 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.14 * ob + 0.16 * ga),
    RightShoulder: qY(-0.14 * ax + 0.16 * thOut - 0.16 * ga),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.20 * ga + 0.18 * ob, 0, -0.18 * ob),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.30 * thOut + 0.18 * ga, 0, 0.18 * ax),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function wudangTaijiSwordHipsAt(t, skels = SKELS) {
  const lg = easeKeys(WUDANG_TAIJI_SWORD_KEYS.lunge, t);
  const ax = easeKeys(WUDANG_TAIJI_SWORD_KEYS.arcX, t);
  return groundedHips(wudangTaijiSwordPose(t), [0.06 * ax, 0.22 * lg], skels);
}

// ============================================================
//  [P1 전용] anims_palm #6: shaolin_vajra_palm — 3.7s 소림 금강장(6연타)
//    · Hit 1 (0.48s, 12%): [기·합장] 가슴 앞에서 두 손바닥을 모아 불광을 깨우는 합장 파동
//    · Hit 2 (0.96s, 13%): [승·나한전보] 묵직한 전진 보폭 + 오른손 금강 대력장
//    · Hit 3 (1.44s, 13%): [승·반야역장] 왼손 교대 금강 대력장
//    · Hit 4 (1.96s, 14%): [전·대력진지] 보폭을 밟아 가라앉히며 양장을 아래로 내리찍는 진지 파동
//    · Hit 5 (2.46s, 14%): [결·금강합장] 양장을 다시 가슴 앞에 합장해 불광을 응축
//    · Hit 6 (2.98s, 34%): [결·금강불괴] 큰 보폭을 밟으며 쌍장을 일직선으로 폭밀어 황금 불광 원형 파동 피니시
//    · 3.24s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const SHAOLIN_VAJRA_PALM_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.7,
  loop: false,
  cancelAfter: 3.24,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.48, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.18 },
    { t: 0.96, dmgRatio: 0.13, sfx: "hit",    stagger: 0.24 },
    { t: 1.44, dmgRatio: 0.13, sfx: "hit",    stagger: 0.24 },
    { t: 1.96, dmgRatio: 0.14, sfx: "hit",    stagger: 0.28 },
    { t: 2.46, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.26 },
    { t: 2.98, dmgRatio: 0.34, sfx: "heavy",  fx: "golden_vajra_wave", stagger: 0.64 },
  ],
};

const SHAOLIN_VAJRA_PALM_KEYS = {
  stance: [[0, 0], [0.22, 0.85], [2.98, 1.0], [3.26, 0.80], [3.64, 0], [3.7, 0]],
  // 1타(0.48) · 5타(2.46) 경건하고 묵직한 합장(namaste)
  prayer: [
    [0, 0], [0.22, 0.72], [0.48, 1.0], [0.66, 0.55], [0.76, 0],
    [2.18, 0], [2.46, 1.06], [2.68, 0.96], [2.80, 0.24], [2.98, 0], [3.7, 0],
  ],
  // 2타 오른손 대력장(rPush)
  rPush: [[0, 0], [0.72, 0], [0.78, -0.78], [0.96, 1.08], [1.14, 0.50], [1.22, 0], [3.7, 0]],
  // 3타 왼손 대력장(lPush)
  lPush: [[0, 0], [1.20, 0], [1.26, -0.78], [1.44, 1.08], [1.62, 0.50], [1.70, 0], [3.7, 0]],
  // 4타 대력진지(slam): 머리 위로 들었다가 무릎·지면 앞으로 강하게 내려찍기
  slam: [[0, 0], [1.66, 0], [1.78, -0.92], [1.96, 1.04], [2.12, 0.42], [2.20, 0], [3.7, 0]],
  // 6타 금강불괴 정면 쌍장(twin): 합장에서 폭발적으로 일직선으로 밀어냄
  twin: [[0, 0], [2.76, 0], [2.98, 1.24], [3.26, 0.88], [3.62, 0], [3.7, 0]],
  twist: [
    [0, 0], [0.48, 0],
    [0.78, -0.34], [0.96, 0.44],
    [1.26, 0.34], [1.44, -0.44],
    [1.70, 0], [2.46, 0], [2.98, 0], [3.7, 0],
  ],
  lean: [
    [0, 0], [0.48, 0.04], [0.96, 0.34], [1.44, 0.34],
    [1.78, -0.14], [1.96, 0.48], [2.46, 0.08], [2.68, 0.24],
    [2.98, 0.42], [3.26, 0.22], [3.64, 0], [3.7, 0],
  ],
  squat: [
    [0, 0], [0.48, 0.36], [0.96, 0.54], [1.44, 0.54],
    [1.78, 0.22], [1.96, 0.96], [2.46, 0.48], [2.68, 0.84],
    [2.98, 0.62], [3.26, 0.34], [3.64, 0], [3.7, 0],
  ],
  lunge: [
    [0, 0], [0.48, 0.10], [0.96, 0.44], [1.44, 0.52],
    [1.78, 0.24], [1.96, 0.40], [2.46, 0.18], [2.68, 0.16],
    [2.98, 0.88], [3.26, 0.52], [3.64, 0], [3.7, 0],
  ],
};

export function shaolinVajraPalmPose(t) {
  const st = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.stance, t);
  const pr = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.prayer, t);
  const rp = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.rPush, t);
  const lp = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.lPush, t);
  const sl = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.slam, t);
  const twP = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.twin, t);
  const tw = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.twist, t);
  const ln = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.lean, t);
  const sq = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.squat, t);
  const lg = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.lunge, t);

  const rOut = Math.max(0, rp), rBack = Math.max(0, -rp);
  const lOut = Math.max(0, lp), lBack = Math.max(0, -lp);
  const slUp = Math.max(0, -sl), slDn = Math.max(0, sl);
  const twOut = Math.max(0, twP);

  const hipsQ = qEuler(0.08 * ln + 0.08 * sq, 0.22 * tw, 0);
  const spineQ = qEuler(0.16 * ln + 0.08 * sq, 0.24 * tw, 0);
  const spine1Q = qEuler(0.12 * ln, 0.20 * tw, 0);
  const spine2Q = qEuler(0.08 * ln, 0.14 * tw, 0);
  const neckQ = qEuler(-0.12 * ln - 0.08 * slUp, -0.24 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.08 * slUp, -0.20 * tw, 0);

  // 오른팔: 합장(pr) · 오른대력장(rOut) · 진지내려찍기(slUp→slDn) · 쌍장불광피니시(twOut)
  const rArmX = -0.24 * st - 0.92 * pr - 1.18 * rOut + 0.44 * rBack - 2.18 * slUp - 0.42 * slDn - 1.18 * twOut;
  const rArmY = 0.44 * pr - 0.14 * rOut - 0.34 * rBack - 0.06 * twOut;
  const rArmZ = -0.14 * st + 0.42 * pr + 0.06 * rOut - 0.18 * rBack - 0.16 * slUp + 0.10 * slDn + 0.08 * twOut;
  const rBend = -0.58 * st - 0.88 * pr + 0.44 * rOut - 0.48 * rBack + 0.36 * slUp + 0.24 * slDn + 0.46 * twOut;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 합장(pr) · 왼대력장(lOut) · 진지내려찍기(slUp→slDn) · 쌍장불광피니시(twOut)
  const lArmX = -0.24 * st - 0.92 * pr - 1.18 * lOut + 0.44 * lBack - 2.18 * slUp - 0.42 * slDn - 1.18 * twOut;
  const lArmY = -0.44 * pr + 0.14 * lOut + 0.34 * lBack + 0.06 * twOut;
  const lArmZ = 0.14 * st - 0.42 * pr - 0.06 * lOut + 0.18 * lBack + 0.16 * slUp - 0.10 * slDn - 0.08 * twOut;
  const lBend = -0.58 * st - 0.88 * pr + 0.44 * lOut - 0.48 * lBack + 0.36 * slUp + 0.24 * slDn + 0.46 * twOut;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 손목: 합장 시 수직 맞대기 · 장타 시 금강직립장
  const rHand = qEuler(-0.56 * (rOut + twOut) + 0.30 * pr + 0.22 * slDn, 0, -0.30 * pr + 0.24 * twOut);
  const lHand = qEuler(-0.56 * (lOut + twOut) + 0.30 * pr + 0.22 * slDn, 0, 0.30 * pr - 0.24 * twOut);

  // 소림 부동금강(不動金剛) 낮은 보법 — 양발 단단히 접지
  const hipL = qEuler(-0.30 * st - 0.28 * sq - 0.14 * lg, 0.10 * st, 0.18 * st);
  const hipR = qEuler(-0.14 * st - 0.26 * sq + 0.12 * lg, -0.10 * st, -0.18 * st);
  const kneeL = qX(0.36 * st + 0.46 * sq + 0.16 * lg);
  const kneeR = qX(0.26 * st + 0.42 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.14 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.16 * pr - 0.14 * (lOut + twOut) + 0.16 * lBack),
    RightShoulder: qY(-0.16 * pr + 0.14 * (rOut + twOut) - 0.16 * rBack),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: lHand,
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: rHand,
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function shaolinVajraPalmHipsAt(t, skels = SKELS) {
  const lg = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.lunge, t);
  const tw = easeKeys(SHAOLIN_VAJRA_PALM_KEYS.twist, t);
  return groundedHips(shaolinVajraPalmPose(t), [0.02 * tw, 0.20 * lg], skels);
}

// ============================================================
//  [P1 전용] anims_hidden #3: dangga_rain — 3.4s 당가 만천화우(8연타 · #76 dart_master_rain 공유)
//    · Hit 1 (0.32s,  8%): [기] 오른소매 털기 전방 단발 침 세례
//    · Hit 2 (0.64s,  8%): [기] 왼소매 털기 반대 방향 교차 발사
//    · Hit 3 (0.98s,  9%): [승] 가슴 앞 양손 부채꼴 산탄 1차
//    · Hit 4 (1.34s,  9%): [승] 도약 개시 상승 하향 투척
//    · Hit 5 (1.74s, 10%): [전] 공중 반회전(airLift=0.28m) 양소매 전방위 난사 1차
//    · Hit 6 (2.12s, 11%): [전] 공중 최고점(airLift=0.34m) 360° 회전 난사 2차
//    · Hit 7 (2.50s, 11%): [결] 착지 직전 공중 하향 부채꼴 투척
//    · Hit 8 (2.86s, 34%): [결·만천화우] 착지 웅크림 후 양팔을 사방으로 폭펼치는 은빛 침 비 피니시
//    · 2.98s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const DANGGA_RAIN_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.4,
  loop: false,
  cancelAfter: 2.98,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.32, dmgRatio: 0.08, sfx: "whoosh", stagger: 0.14 },
    { t: 0.64, dmgRatio: 0.08, sfx: "whoosh", stagger: 0.14 },
    { t: 0.98, dmgRatio: 0.09, sfx: "hit",    stagger: 0.16 },
    { t: 1.34, dmgRatio: 0.09, sfx: "hit",    stagger: 0.16 },
    { t: 1.74, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.18 },
    { t: 2.12, dmgRatio: 0.11, sfx: "hit",    stagger: 0.18 },
    { t: 2.50, dmgRatio: 0.11, sfx: "hit",    stagger: 0.20 },
    { t: 2.86, dmgRatio: 0.34, sfx: "heavy",  fx: "silver_needle_rain", stagger: 0.56 },
  ],
};

const DANGGA_RAIN_KEYS = {
  stance: [[0, 0], [0.16, 0.80], [2.86, 1.0], [3.08, 0.80], [3.34, 0], [3.4, 0]],
  // 1타 오른소매 털기
  rFlick: [[0, 0], [0.16, -0.72], [0.32, 1.04], [0.46, 0.52], [0.54, 0], [3.4, 0]],
  // 2타 왼소매 털기
  lFlick: [[0, 0], [0.46, 0], [0.50, -0.72], [0.64, 1.04], [0.78, 0.52], [0.84, 0], [3.4, 0]],
  // 양손 가슴 앞 모음(gather): 3타 직전, 8타 피니시 직전
  gather: [
    [0, 0], [0.78, 0], [0.86, 0.96], [0.94, 0.18], [0.98, 0],
    [2.60, 0], [2.72, 1.12], [2.80, 0.20], [2.86, 0], [3.4, 0],
  ],
  // 양손 부채꼴/전방위 전개(fan): 3타(0.98) · 4타(1.34) · 5·6타(1.74~2.12 공중) · 7타(2.50) · 8타(2.86)
  fan: [
    [0, 0], [0.88, 0], [0.98, 1.02], [1.14, 0.42],
    [1.34, 0.96], [1.50, 0.72],
    [1.74, 1.14], [2.12, 1.18], [2.50, 0.98],
    [2.64, 0.20], [2.72, 0], [2.86, 1.32], [3.08, 0.88], [3.34, 0], [3.4, 0],
  ],
  // 공중 체공 높이(airLift, meters)
  airLift: [
    [0, 0], [1.18, 0.00], [1.34, 0.14], [1.74, 0.28], [2.12, 0.34],
    [2.50, 0.14], [2.72, 0.00], [3.4, 0],
  ],
  // 공중 360° 회전(spinY: 0 → 2π)
  spinY: [
    [0, 0], [1.46, 0], [1.74, Math.PI * 0.65], [2.12, Math.PI * 1.38],
    [2.48, Math.PI * 2.0], [3.4, Math.PI * 2.0],
  ],
  // 공중 무릎 접기(tuck)
  tuck: [[0, 0], [1.24, 0], [1.74, 0.78], [2.12, 0.92], [2.50, 0.42], [2.72, 0], [3.4, 0]],
  // 착지/발사 전 웅크림(crouch)
  crouch: [[0, 0], [1.14, 0.42], [1.34, 0], [2.58, 0], [2.72, 1.02], [2.86, 0.46], [3.08, 0.24], [3.34, 0], [3.4, 0]],
  twist: [
    [0, 0], [0.16, -0.34], [0.32, 0.42],
    [0.50, 0.34], [0.64, -0.42],
    [0.86, 0], [3.4, 0],
  ],
  lean: [
    [0, 0], [0.32, 0.24], [0.64, 0.24], [0.98, 0.20],
    [1.34, 0.12], [1.74, 0.18], [2.12, 0.20], [2.50, 0.28],
    [2.72, 0.46], [2.86, 0.22], [3.08, 0.12], [3.34, 0], [3.4, 0],
  ],
  lunge: [
    [0, 0], [0.32, 0.26], [0.64, 0.28], [0.98, 0.34],
    [1.34, 0.38], [2.12, 0.32], [2.72, 0.18], [2.86, 0.72], [3.08, 0.42], [3.34, 0], [3.4, 0],
  ],
};

export function danggaRainPose(t) {
  const st = easeKeys(DANGGA_RAIN_KEYS.stance, t);
  const rf = easeKeys(DANGGA_RAIN_KEYS.rFlick, t);
  const lf = easeKeys(DANGGA_RAIN_KEYS.lFlick, t);
  const g = easeKeys(DANGGA_RAIN_KEYS.gather, t);
  const f = easeKeys(DANGGA_RAIN_KEYS.fan, t);
  const sp = easeKeys(DANGGA_RAIN_KEYS.spinY, t);
  const tk = easeKeys(DANGGA_RAIN_KEYS.tuck, t);
  const cr = easeKeys(DANGGA_RAIN_KEYS.crouch, t);
  const tw = easeKeys(DANGGA_RAIN_KEYS.twist, t);
  const ln = easeKeys(DANGGA_RAIN_KEYS.lean, t);
  const lg = easeKeys(DANGGA_RAIN_KEYS.lunge, t);

  const rOut = Math.max(0, rf), rBack = Math.max(0, -rf);
  const lOut = Math.max(0, lf), lBack = Math.max(0, -lf);

  // Hips: 공중 360° spinY 분리 → 발 뒤틀림 0
  const hipsPR = qX(0.06 * ln + 0.10 * cr);
  const hipsQ = qMul(qY(sp + 0.24 * tw), hipsPR);
  const spineQ = qEuler(0.14 * ln + 0.12 * cr, 0.24 * tw, 0);
  const spine1Q = qEuler(0.10 * ln + 0.08 * cr, 0.20 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.14 * tw, 0);
  const neckQ = qEuler(-0.12 * ln - 0.06 * cr, -0.24 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.04 * cr, -0.20 * tw, 0);

  // 오른팔: 단발 소매털기(rOut/rBack) · 가슴 앞 장전(g) · 전방위 은빛 비 산탄(f)
  const rArmX = -0.24 * st - 1.18 * rOut + 0.36 * rBack - 0.64 * g - 1.12 * f;
  const rArmY = -0.16 * rOut - 0.34 * rBack + 0.32 * g - 0.64 * f;
  const rArmZ = -0.14 * st + 0.06 * rOut - 0.14 * rBack + 0.40 * g - 0.32 * f;
  const rBend = -0.62 * st + 0.44 * rOut - 0.52 * rBack - 0.72 * g + 0.48 * f;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 거울 대칭 + 교차 소매털기(lOut/lBack)
  const lArmX = -0.24 * st - 1.18 * lOut + 0.36 * lBack - 0.64 * g - 1.12 * f;
  const lArmY = 0.16 * lOut + 0.34 * lBack - 0.32 * g + 0.64 * f;
  const lArmZ = 0.14 * st - 0.06 * lOut + 0.14 * lBack - 0.40 * g + 0.32 * f;
  const lBend = -0.62 * st + 0.44 * lOut - 0.52 * lBack - 0.72 * g + 0.48 * f;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 경쾌한 공중 제비 다리 접기(tuck) + 착지 웅크림(cr) (spinY 제외로 발 뒤틀림 0)
  const hipL = qEuler(-0.26 * st - 0.56 * tk - 0.28 * cr - 0.12 * lg, 0, 0.12 * st);
  const hipR = qEuler(0.14 * st - 0.42 * tk - 0.24 * cr + 0.10 * lg, 0, -0.12 * st);
  const kneeL = qX(0.32 * st + 0.78 * tk + 0.42 * cr + 0.14 * lg);
  const kneeR = qX(0.22 * st + 0.68 * tk + 0.38 * cr + 0.10 * lg);
  const footL = qMul(qInv(qMul(qMul(hipsPR, hipL), kneeL)), qEuler(0.36 * tk, 0.10 * st, 0));
  const footR = qMul(qInv(qMul(qMul(hipsPR, hipR), kneeR)), qEuler(0.32 * tk + 0.04 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.14 * g - 0.20 * f - 0.12 * lOut),
    RightShoulder: qY(-0.14 * g + 0.20 * f + 0.12 * rOut),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.34 * (lOut + f) + 0.24 * g, 0, -0.22 * f),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.34 * (rOut + f) + 0.24 * g, 0, 0.22 * f),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(0.20 * tk - 0.04 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(0.18 * tk - 0.04 * lg),
  });
}
export function danggaRainHipsAt(t, skels = SKELS) {
  const lg = easeKeys(DANGGA_RAIN_KEYS.lunge, t);
  const air = easeKeys(DANGGA_RAIN_KEYS.airLift, t);
  const h = groundedHips(danggaRainPose(t), [0, 0.18 * lg], skels);
  return [h[0], h[1] + air, h[2]];
}

// ============================================================
//  [P1 전용] anims_staff #3: gaebang_dog_staff — 3.6s 개방 타구봉법(7연타)
//    · Hit 1 (0.36s, 10%): [기·반결] 하단 침신 봉 우→좌 휘감기 쓸기
//    · Hit 2 (0.78s, 10%): [기·인결] 하단 역방향 좌→우 휘감기 쓸기
//    · Hit 3 (1.22s, 12%): [승·전결] 발목 걸어 좌상으로 퍼올리는 걸어 넘어뜨리기(Trip Hook)
//    · Hit 4 (1.68s, 12%): [승·봉결] 가슴 높이 정면 직선 밀어 찌르기
//    · Hit 5 (2.14s, 12%): [전·요결] 봉 크게 수평 회전 후 상단 진입
//    · Hit 6 (2.56s, 12%): [결·축기] 양손 머리 위 전력 들어 올림
//    · Hit 7 (2.96s, 32%): [결·천하무구] 정면 지면으로 전력 내려찍는 타구봉 강타 피니시
//    · 3.16s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const GAEBANG_DOG_STAFF_META = {
  role: "dedicated",
  weapon: "staff",
  duration: 3.6,
  loop: false,
  cancelAfter: 3.16,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.36, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.16 },
    { t: 0.78, dmgRatio: 0.10, sfx: "hit",    stagger: 0.18 },
    { t: 1.22, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 1.68, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 2.14, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.22 },
    { t: 2.56, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.24 },
    { t: 2.96, dmgRatio: 0.32, sfx: "heavy",  fx: "dog_staff_slam", stagger: 0.62 },
  ],
};

const GAEBANG_DOG_STAFF_KEYS = {
  stance: [[0, 0], [0.18, 0.85], [2.96, 1.0], [3.22, 0.78], [3.54, 0], [3.6, 0]],
  // 1·2타 하단 휘감기(+1=우측, -1=좌측) · 5타 수평 큰 회전
  sweep: [
    [0, 0], [0.18, -0.78], [0.36, 0.96], [0.58, 0.76], [0.78, -0.96], [0.98, 0],
    [1.92, 0], [2.14, 1.04], [2.32, 0.30], [2.42, 0], [3.6, 0],
  ],
  // 1·2타 낮은 하단 자세 깊이
  low: [[0, 0], [0.18, 0.70], [0.78, 0.95], [0.98, 0], [3.6, 0]],
  // 3타 걸어 넘어뜨리기(trip): 아래에서 좌상으로 강하게 퍼올림
  hook: [[0, 0], [0.98, 0], [1.06, -0.52], [1.22, 1.08], [1.40, 0.38], [1.48, 0], [3.6, 0]],
  // 4타 정면 봉 찌르기(thrust)
  thrust: [[0, 0], [1.46, 0], [1.54, -0.62], [1.68, 1.06], [1.84, 0.42], [1.92, 0], [3.6, 0]],
  // 6타 머리 위 높이 들기(raise) · 7타 전력 내려찍기(slam)
  raise: [[0, 0], [2.32, 0], [2.56, 1.08], [2.74, 1.16], [2.86, 0.24], [2.96, 0], [3.6, 0]],
  slam: [[0, 0], [2.76, 0], [2.96, 1.18], [3.22, 0.80], [3.54, 0], [3.6, 0]],
  twist: [
    [0, 0], [0.18, -0.36], [0.36, 0.44], [0.58, 0.34], [0.78, -0.46],
    [1.06, -0.30], [1.22, 0.42], [1.54, -0.26], [1.68, 0.30],
    [1.96, -0.40], [2.14, 0.48], [2.56, 0], [2.96, 0], [3.6, 0],
  ],
  lean: [
    [0, 0], [0.36, 0.40], [0.78, 0.42], [1.22, 0.14], [1.68, 0.34],
    [2.14, 0.24], [2.56, -0.18], [2.74, -0.22], [2.96, 0.50], [3.22, 0.28], [3.54, 0], [3.6, 0],
  ],
  squat: [
    [0, 0], [0.36, 0.68], [0.78, 0.72], [1.22, 0.34], [1.68, 0.42],
    [2.14, 0.46], [2.56, 0.22], [2.96, 0.78], [3.22, 0.42], [3.54, 0], [3.6, 0],
  ],
  lunge: [
    [0, 0], [0.36, 0.30], [0.78, 0.32], [1.22, 0.36], [1.68, 0.58],
    [2.14, 0.36], [2.56, 0.16], [2.96, 0.80], [3.22, 0.48], [3.54, 0], [3.6, 0],
  ],
};

export function gaebangDogStaffPose(t) {
  const st = easeKeys(GAEBANG_DOG_STAFF_KEYS.stance, t);
  const sw = easeKeys(GAEBANG_DOG_STAFF_KEYS.sweep, t);
  const lw = easeKeys(GAEBANG_DOG_STAFF_KEYS.low, t);
  const hk = easeKeys(GAEBANG_DOG_STAFF_KEYS.hook, t);
  const th = easeKeys(GAEBANG_DOG_STAFF_KEYS.thrust, t);
  const rs = easeKeys(GAEBANG_DOG_STAFF_KEYS.raise, t);
  const sl = easeKeys(GAEBANG_DOG_STAFF_KEYS.slam, t);
  const tw = easeKeys(GAEBANG_DOG_STAFF_KEYS.twist, t);
  const ln = easeKeys(GAEBANG_DOG_STAFF_KEYS.lean, t);
  const sq = easeKeys(GAEBANG_DOG_STAFF_KEYS.squat, t);
  const lg = easeKeys(GAEBANG_DOG_STAFF_KEYS.lunge, t);

  const swMag = Math.abs(sw);
  const hkUp = Math.max(0, hk), hkDn = Math.max(0, -hk);
  const thOut = Math.max(0, th), thBack = Math.max(0, -th);

  const hipsQ = qEuler(0.06 * ln + 0.06 * sq, 0.26 * tw, 0);
  const spineQ = qEuler(0.16 * ln + 0.06 * sq, 0.28 * tw, -0.05 * sw);
  const spine1Q = qEuler(0.12 * ln, 0.24 * tw, -0.03 * sw);
  const spine2Q = qEuler(0.08 * ln, 0.18 * tw, 0);
  const neckQ = qEuler(-0.12 * ln - 0.10 * rs, -0.30 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.10 * rs, -0.26 * tw, 0);

  // 양손 공통 봉 궤적 (d(LH, RH) 일정하게 유지)
  const armXCommon = -0.34 * st
    - 0.68 * swMag + 0.24 * lw * swMag
    - 1.48 * hkUp + 0.28 * hkDn
    - 0.92 * thOut + 0.34 * thBack
    - 2.26 * rs
    - 0.64 * sl;
  const armYawCommon = 0.50 * sw + 0.26 * hkUp - 0.20 * hkDn;

  // 오른팔(봉 중앙/뒤 파지)
  const rArmX = armXCommon - 0.12 * swMag - 0.10 * thOut;
  const rArmY = armYawCommon + 0.14 * st;
  const rArmZ = -0.14 * st - 0.06 * swMag + 0.18 * rs;
  const rBend = -0.58 * st - 0.16 * swMag + 0.38 * thOut - 0.44 * thBack - 0.22 * rs + 0.34 * sl;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

  // 왼팔(봉 앞 보조 파지 — 항상 오른손과 일정 간격 유지)
  const lArmX = armXCommon - 0.26 * st - 0.06 * swMag - 0.18 * thOut;
  const lArmY = armYawCommon - 0.22 * st;
  const lArmZ = -0.16 * st + 0.06 * swMag - 0.18 * rs;
  const lBend = -0.78 * st - 0.12 * swMag + 0.36 * thOut - 0.20 * rs + 0.30 * sl;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 낮은 개방 봉법 기마·전궁 보법 (지상 접지 안정)
  const hipL = qEuler(-0.30 * st - 0.24 * sq - 0.16 * lg, 0, 0.14 * st);
  const hipR = qEuler(0.14 * st - 0.20 * sq + 0.14 * lg, 0, -0.14 * st);
  const kneeL = qX(0.38 * st + 0.40 * sq + 0.18 * lg);
  const kneeR = qX(0.22 * st + 0.36 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.12 * swMag + 0.10 * thOut),
    RightShoulder: qY(0.10 * st - 0.12 * swMag + 0.12 * thOut),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.20 * st, 0.10 * sw, 0),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.18 * st + 0.14 * sw - 0.24 * rs + 0.20 * sl, -0.08 * sw, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function gaebangDogStaffHipsAt(t, skels = SKELS) {
  const lg = easeKeys(GAEBANG_DOG_STAFF_KEYS.lunge, t);
  const tw = easeKeys(GAEBANG_DOG_STAFF_KEYS.twist, t);
  return groundedHips(gaebangDogStaffPose(t), [0.025 * tw, 0.22 * lg], skels);
}

// ============================================================
//  anims_qigong #3 (P1 전용): cheonma_qigong — 3.8s 천마신공 · 흑적 기류 폭주(7연타)
//    · 컨셉: 두 팔 벌려 하늘 보며 흑적 기류 폭주 / 지면 균열 오라
//    · Hit 1 (0.38s,  8%): [기] 단전 흑적 마기 각성 — 양손을 아래로 눌러 지면 기류 점화
//    · Hit 2 (0.86s, 10%): [기] 오른팔 역순 흡기 — 흑적 기류를 가슴 안쪽으로 휘감아 흡인
//    · Hit 3 (1.34s, 12%): [승] 양팔 X자 교차 응축 — 깊은 웅크림으로 단전 앞 마기 압축
//    · Hit 4 (1.82s, 12%): [승] 1차 사선 마기 개방 — 상체를 비틀며 양팔을 벌려 충격파 방출
//    · Hit 5 (2.28s, 12%): [전] 천마 포효 축기 — 낮은 기마 자세로 양팔을 허리 옆에 말아 응축
//    · Hit 6 (2.70s, 14%): [전] 하늘을 향한 개방 — 두 팔 벌려 하늘을 보며 흑적 기류 폭주
//    · Hit 7 (3.06s, 32%): [결] 천마신공 대폭발 — 지면 균열 오라와 전방위 흑적 파동 피니시
//    · 3.36s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const CHEONMA_QIGONG_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.8,
  loop: false,
  cancelAfter: 3.36,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.38, dmgRatio: 0.08, sfx: "whoosh", stagger: 0.16 },
    { t: 0.86, dmgRatio: 0.10, sfx: "hit",    stagger: 0.20 },
    { t: 1.34, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 1.82, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.24 },
    { t: 2.28, dmgRatio: 0.12, sfx: "hit",    stagger: 0.26 },
    { t: 2.70, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.28 },
    { t: 3.06, dmgRatio: 0.32, sfx: "heavy",  fx: "cheonma_crimson_rift", stagger: 0.65 },
  ],
};

const CHEONMA_QIGONG_KEYS = {
  stance: [
    [0, 0], [0.20, 0.86], [3.06, 1.0], [3.36, 0.82], [3.74, 0], [3.8, 0],
  ],
  // 1타: 양손을 단전 아래/지면으로 눌러 흑적 오라 점화
  pressDown: [
    [0, 0], [0.18, 0.42], [0.38, 1.0], [0.58, 0.35], [0.70, 0], [3.8, 0],
  ],
  // 2타: 오른팔 우선 흡기 회전
  drawIn: [
    [0, 0], [0.58, 0], [0.86, 1.0], [1.06, 0.44], [1.18, 0], [3.8, 0],
  ],
  // 3타: 양팔 깊게 교차 응축 (심장/단전 앞 X자)
  crossCoil: [
    [0, 0], [1.04, 0], [1.34, 1.05], [1.54, 0.45], [1.66, 0], [3.8, 0],
  ],
  // 4타: 1차 사선 개방 방출
  flare1: [
    [0, 0], [1.56, 0], [1.82, 0.96], [2.00, 0.38], [2.12, 0], [3.8, 0],
  ],
  // 5타: 깊은 기마 자세 + 양팔 허리 옆 축기
  chargeLow: [
    [0, 0], [2.00, 0], [2.28, 1.08], [2.46, 0.72], [2.56, 0], [3.8, 0],
  ],
  // 6·7타: 두 팔 벌려 하늘을 보며 흑적 기류 폭주 → 대폭발
  skyRoar: [
    [0, 0], [2.46, 0], [2.70, 0.88], [2.88, 0.74], [3.06, 1.18], [3.34, 0.86], [3.70, 0], [3.8, 0],
  ],
  // 상체 숙임(+) / 하늘 향해 젖힘(-)
  lean: [
    [0, 0], [0.38, 0.34], [0.86, 0.22], [1.34, 0.56], [1.82, -0.08],
    [2.28, 0.52], [2.70, -0.34], [3.06, -0.46], [3.36, -0.22], [3.74, 0], [3.8, 0],
  ],
  // 상체 비틀림
  twist: [
    [0, 0], [0.38, 0], [0.86, -0.34], [1.34, 0.14], [1.82, 0.42],
    [2.28, -0.18], [2.70, 0], [3.06, 0], [3.8, 0],
  ],
  // 깊은 마교 기마/웅크림
  squat: [
    [0, 0], [0.38, 0.62], [0.86, 0.48], [1.34, 1.02], [1.82, 0.52],
    [2.28, 1.12], [2.70, 0.44], [3.06, 0.54], [3.36, 0.32], [3.74, 0], [3.8, 0],
  ],
  // 폭발 시 반보 전진 접지
  lunge: [
    [0, 0], [0.38, 0.18], [0.86, 0.10], [1.34, 0.04], [1.82, 0.32],
    [2.28, 0.06], [2.70, 0.34], [3.06, 0.52], [3.36, 0.30], [3.74, 0], [3.8, 0],
  ],
};

export function cheonmaQigongPose(t) {
  const st = easeKeys(CHEONMA_QIGONG_KEYS.stance, t);
  const pd = easeKeys(CHEONMA_QIGONG_KEYS.pressDown, t);
  const di = easeKeys(CHEONMA_QIGONG_KEYS.drawIn, t);
  const cc = easeKeys(CHEONMA_QIGONG_KEYS.crossCoil, t);
  const fl = easeKeys(CHEONMA_QIGONG_KEYS.flare1, t);
  const cl = easeKeys(CHEONMA_QIGONG_KEYS.chargeLow, t);
  const sr = Math.max(0, easeKeys(CHEONMA_QIGONG_KEYS.skyRoar, t));
  const ln = easeKeys(CHEONMA_QIGONG_KEYS.lean, t);
  const tw = easeKeys(CHEONMA_QIGONG_KEYS.twist, t);
  const sq = easeKeys(CHEONMA_QIGONG_KEYS.squat, t);
  const lg = easeKeys(CHEONMA_QIGONG_KEYS.lunge, t);

  const hipsQ = qEuler(0.06 * ln + 0.06 * sq, 0.18 * tw, 0);
  const spineQ = qEuler(0.16 * ln + 0.06 * sq, 0.22 * tw, 0);
  const spine1Q = qEuler(0.14 * ln, 0.18 * tw, 0);
  const spine2Q = qEuler(0.12 * ln, 0.14 * tw, 0);
  // 하늘을 올려다보는 고개 젖힘 (skyRoar 구간에서 더욱 극적인 앙각)
  const neckQ = qEuler(-0.10 * ln - 0.34 * sr, -0.20 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.38 * sr, -0.18 * tw, 0);

  // 오른팔: 지면 압박(pd) → 흡기(di) → X자 응축(cc) → 사선 개방(fl) → 허리 축기(cl) → 하늘 포효 폭주(sr)
  const rArmX = -0.24 * st - 0.18 * pd - 0.62 * di - 0.88 * cc - 0.94 * fl + 0.18 * cl - 1.48 * sr;
  const rArmY = 0.08 * pd + 0.36 * di + 0.40 * cc - 0.62 * fl - 0.26 * cl - 0.72 * sr;
  const rArmZ = -0.18 * st - 0.10 * pd + 0.22 * di + 0.32 * cc - 0.38 * fl - 0.22 * cl - 0.46 * sr;
  const rBend = -0.46 * st + 0.16 * pd - 0.88 * di - 0.98 * cc + 0.24 * fl - 0.94 * cl + 0.34 * sr;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 지면 압박(pd) → 보조 수인(di) → X자 응축(cc) → 사선 개방(fl) → 허리 축기(cl) → 하늘 포효 폭주(sr)
  const lArmX = -0.24 * st - 0.18 * pd - 0.38 * di - 0.92 * cc - 0.86 * fl + 0.18 * cl - 1.48 * sr;
  const lArmY = -0.08 * pd - 0.22 * di - 0.40 * cc + 0.62 * fl + 0.26 * cl + 0.72 * sr;
  const lArmZ = 0.18 * st + 0.10 * pd - 0.12 * di - 0.32 * cc + 0.38 * fl + 0.22 * cl + 0.46 * sr;
  const lBend = -0.46 * st + 0.16 * pd - 0.66 * di - 0.98 * cc + 0.24 * fl - 0.94 * cl + 0.34 * sr;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 묵직한 마교 기마 보법 (지면 균열 오라 중에도 양발 단단히 접지)
  const hipL = qEuler(-0.24 * st - 0.28 * sq - 0.14 * lg, 0.08 * st, 0.20 * st);
  const hipR = qEuler(0.10 * st - 0.24 * sq + 0.14 * lg, -0.08 * st, -0.20 * st);
  const kneeL = qX(0.32 * st + 0.46 * sq + 0.16 * lg);
  const kneeR = qX(0.22 * st + 0.42 * sq + 0.14 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.04 * lg, -0.14 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.10 * di + 0.20 * cc - 0.18 * fl - 0.28 * sr),
    RightShoulder: qY(-0.12 * di - 0.20 * cc + 0.18 * fl + 0.28 * sr),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(0.28 * pd + 0.34 * cc - 0.38 * sr, 0, -0.28 * sr),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(0.28 * pd + 0.32 * di + 0.34 * cc - 0.38 * sr, 0, 0.28 * sr),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function cheonmaQigongHipsAt(t, skels = SKELS) {
  const lg = easeKeys(CHEONMA_QIGONG_KEYS.lunge, t);
  return groundedHips(cheonmaQigongPose(t), [0, 0.14 * lg], skels);
}

// ============================================================
//  anims_sword #7 (P2 전용): emei_golden_sword — 3.3s 아미 금정검법(6연타)
//    · 컨셉: 우아한 측면 반보 + 수직 금빛 일섬
//    · Hit 1 (0.38s, 10%): [기] 측면 반보 수평 견제 베기 — 오른발 반보 이동하며 정갈한 초식
//    · Hit 2 (0.86s, 12%): [기] 반대 반보 사선 올려베기 — 금정 일출처럼 솟구치는 상향 호
//    · Hit 3 (1.34s, 14%): [승] 단아한 직선 일검 찌르기 — 왼손 검결을 뒤로 세워 균형
//    · Hit 4 (1.82s, 14%): [승] 측면 회피 반보 후 좌→우 정밀 횡참
//    · Hit 5 (2.28s, 16%): [전] 금정 수직 거양 — 검을 머리 위 수직으로 곱게 들어 올려 기운 집결
//    · Hit 6 (2.62s, 34%): [결] 수직 금빛 일섬 — 반보 파고들며 위에서 아래로 정확히 가르는 피니시
//    · 2.90s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const EMEI_GOLDEN_SWORD_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.3,
  loop: false,
  cancelAfter: 2.90,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.38, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.16 },
    { t: 0.86, dmgRatio: 0.12, sfx: "hit",    stagger: 0.18 },
    { t: 1.34, dmgRatio: 0.14, sfx: "hit",    stagger: 0.22 },
    { t: 1.82, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.22 },
    { t: 2.28, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.26 },
    { t: 2.62, dmgRatio: 0.34, sfx: "heavy",  fx: "emei_golden_slash", stagger: 0.58 },
  ],
};

const EMEI_GOLDEN_SWORD_KEYS = {
  stance: [
    [0, 0], [0.18, 0.82], [2.62, 1.0], [2.90, 0.82], [3.24, 0], [3.3, 0],
  ],
  // 우아한 측면 반보 (오른쪽 + / 왼쪽 -)
  sideStep: [
    [0, 0], [0.18, 0.12], [0.38, 0.22], [0.64, 0.04], [0.86, -0.20],
    [1.14, -0.04], [1.34, 0.06], [1.62, 0.18], [1.82, 0.22], [2.06, 0.10],
    [2.28, 0.02], [2.62, 0], [3.24, 0], [3.3, 0],
  ],
  // 1·4타 수평 횡참 (좌→우 -) / (우→좌 +)
  sweep: [
    [0, 0], [0.18, 0.68], [0.38, -0.66], [0.54, -0.42], [0.66, 0],
    [1.62, 0.74], [1.82, -0.78], [1.98, -0.44], [2.08, 0], [3.3, 0],
  ],
  // 2타 금정 일출 사선 올려베기
  upper: [
    [0, 0], [0.64, -0.34], [0.86, 1.02], [1.04, 0.52], [1.14, 0], [3.3, 0],
  ],
  // 3타 직선 일검 찌르기
  thrust: [
    [0, 0], [1.14, -0.36], [1.34, 1.04], [1.50, 0.50], [1.62, 0], [3.3, 0],
  ],
  // 5타 금정 수직 거양 (머리 위 수직)
  raise: [
    [0, 0], [2.04, 0], [2.28, 1.0], [2.46, 0.88], [2.56, 0.14], [2.62, 0], [3.3, 0],
  ],
  // 6타 수직 금빛 일섬 (위→아래 정중앙)
  slash: [
    [0, 0], [2.46, 0], [2.62, 1.12], [2.80, 0.88], [3.16, 0], [3.3, 0],
  ],
  // 왼손 검결 보조 (거양·일섬 때 오른손목 근처로 곱게 받쳐 기품 유지)
  lAssist: [
    [0, 0], [2.04, 0], [2.28, 0.88], [2.46, 0.86], [2.62, 0.62], [2.90, 0.24], [3.20, 0], [3.3, 0],
  ],
  // 단정한 상체 비틀림 (절제된 아미 검법)
  twist: [
    [0, 0], [0.18, -0.26], [0.38, 0.30], [0.66, 0.22], [0.86, -0.28],
    [1.14, -0.18], [1.34, 0.26], [1.62, 0.30], [1.82, -0.30],
    [2.08, -0.14], [2.28, -0.16], [2.62, 0.22], [2.90, 0.12], [3.24, 0], [3.3, 0],
  ],
  // 상체 숙임(+) / 젖힘(-)
  lean: [
    [0, 0], [0.38, 0.10], [0.86, -0.06], [1.34, 0.20], [1.82, 0.12],
    [2.28, -0.16], [2.62, 0.34], [2.90, 0.18], [3.24, 0], [3.3, 0],
  ],
  lunge: [
    [0, 0], [0.38, 0.24], [0.86, 0.18], [1.34, 0.56], [1.82, 0.24],
    [2.28, 0.14], [2.62, 0.82], [2.90, 0.46], [3.24, 0], [3.3, 0],
  ],
};

export function emeiGoldenSwordPose(t) {
  const st = easeKeys(EMEI_GOLDEN_SWORD_KEYS.stance, t);
  const ss = easeKeys(EMEI_GOLDEN_SWORD_KEYS.sideStep, t);
  const sw = easeKeys(EMEI_GOLDEN_SWORD_KEYS.sweep, t);
  const up = easeKeys(EMEI_GOLDEN_SWORD_KEYS.upper, t);
  const th = easeKeys(EMEI_GOLDEN_SWORD_KEYS.thrust, t);
  const rs = easeKeys(EMEI_GOLDEN_SWORD_KEYS.raise, t);
  const sl = easeKeys(EMEI_GOLDEN_SWORD_KEYS.slash, t);
  const la = easeKeys(EMEI_GOLDEN_SWORD_KEYS.lAssist, t);
  const tw = easeKeys(EMEI_GOLDEN_SWORD_KEYS.twist, t);
  const ln = easeKeys(EMEI_GOLDEN_SWORD_KEYS.lean, t);
  const lg = easeKeys(EMEI_GOLDEN_SWORD_KEYS.lunge, t);

  const upOut = Math.max(0, up), upBack = Math.max(0, -up);
  const thOut = Math.max(0, th), thBack = Math.max(0, -th);

  const hipsQ = qEuler(0.05 * ln, 0.24 * tw, -0.14 * ss);
  const spineQ = qEuler(0.10 * ln, 0.24 * tw, -0.10 * ss);
  const spine1Q = qEuler(0.08 * ln, 0.20 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.08 * ln, -0.26 * tw, 0.08 * ss);
  const headQ = qEuler(-0.06 * ln, -0.24 * tw, 0.06 * ss);

  // 오른팔(장검): 측면 견제(sw) → 일출 상향(up) → 직선 찌르기(th) → 수직 거양(rs) → 금빛 일섬(sl)
  const rArmX = -0.20 * st
    - 1.24 * Math.abs(sw)
    - 1.48 * upOut + 0.22 * upBack
    - 1.04 * thOut + 0.30 * thBack
    - 2.48 * rs
    - 0.96 * sl;
  const rArmY = 0.56 * sw + 0.16 * up - 0.14 * thOut - 0.26 * thBack - 0.08 * rs + 0.08 * sl;
  const rArmZ = -0.14 * st + 0.10 * sw + 0.08 * up + 0.12 * rs + 0.14 * sl;
  const rBend = -0.50 * st - 0.14 * Math.abs(sw) - 0.18 * upOut + 0.44 * thOut - 0.48 * thBack - 0.34 * rs + 0.28 * sl;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(검결): 평소 우아한 대각 검결 자세, 수직 거양·일섬 때 오른손목 근처로 곱게 받침
  const lArmX = (0.18 * st - 0.34 * Math.abs(sw) + 0.28 * thOut) * (1 - la) - 2.08 * rs * la - 0.88 * sl * la;
  const lArmY = (-0.28 * st - 0.24 * thOut) * (1 - la) - 0.36 * la;
  const lArmZ = (0.48 * st + 0.18 * thOut) * (1 - la) - 0.24 * la;
  const lBend = (-0.58 * st - 0.18 * upOut) * (1 - la) - 0.52 * la;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 가볍고 절제된 아미 반보·전궁 보법
  const hipL = qEuler(-0.24 * st - 0.16 * lg, 0, 0.10 * st + 0.22 * ss);
  const hipR = qEuler(0.14 * st + 0.14 * lg, 0, -0.10 * st - 0.22 * ss);
  const kneeL = qX(0.32 * st + 0.20 * lg);
  const kneeR = qX(0.20 * st + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.04 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.20 * la),
    RightShoulder: qY(-0.12 * rs + 0.16 * sl + 0.10 * thOut),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.18 * st - 0.22 * la, 0, 0.14 * st),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(0.14 * sw - 0.22 * upOut - 0.28 * thOut - 0.34 * rs + 0.34 * sl, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function emeiGoldenSwordHipsAt(t, skels = SKELS) {
  const lg = easeKeys(EMEI_GOLDEN_SWORD_KEYS.lunge, t);
  const ss = easeKeys(EMEI_GOLDEN_SWORD_KEYS.sideStep, t);
  return groundedHips(emeiGoldenSwordPose(t), [ss, 0.20 * lg], skels);
}

// ============================================================
//  anims_sword #8 (P2 전용): diancang_flying_sword — 3.4s 점창 어검술(7연타)
//    · 컨셉: 한 손 검결(인) 자세 유지 → 공중 부유 검 발사
//    · Hit 1 (0.38s, 10%): [기] 검결 결인 — 왼손을 가슴 앞에 세워 인을 맺고 어검 기운 점화
//    · Hit 2 (0.82s, 11%): [기] 1차 비검 발사 — 검결을 유지한 채 오른팔을 전방으로 날렵하게 뻗어 사출
//    · Hit 3 (1.26s, 11%): [승] 우측 어검 선회 지시 — 부유 검을 우측 상단 호로 돌려 궤도 압박
//    · Hit 4 (1.70s, 12%): [승] 좌측 교차 어검 지시 — 오른팔을 좌전방으로 꺾어 반대편에서 교차 타격
//    · Hit 5 (2.14s, 12%): [전] 천공 부유 인양 — 오른팔을 하늘로 들어 올려 공중 검을 집결
//    · Hit 6 (2.48s, 12%): [전] 사출 정렬 — 반보 응축하며 검결 손끝과 시선을 정면 일직선으로 정렬
//    · Hit 7 (2.76s, 32%): [결] 공중 부유 검 일제 발사 — 한 손 검결 유지 채 결정적 직선 지시 피니시
//    · 2.98s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const DIANCANG_FLYING_SWORD_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.4,
  loop: false,
  cancelAfter: 2.98,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.38, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.16 },
    { t: 0.82, dmgRatio: 0.11, sfx: "hit",    stagger: 0.18 },
    { t: 1.26, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.18 },
    { t: 1.70, dmgRatio: 0.12, sfx: "hit",    stagger: 0.20 },
    { t: 2.14, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.22 },
    { t: 2.48, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 2.76, dmgRatio: 0.32, sfx: "heavy",  fx: "diancang_flying_sword", stagger: 0.56 },
  ],
};

const DIANCANG_FLYING_SWORD_KEYS = {
  stance: [
    [0, 0], [0.20, 0.82], [2.76, 1.0], [2.98, 0.86], [3.34, 0], [3.4, 0],
  ],
  // 왼손 검결(인) 자세 — 시전 내내 가슴 앞에 흔들림 없이 고요하게 유지
  mudra: [
    [0, 0], [0.20, 0.72], [0.38, 1.0], [2.76, 1.0], [2.98, 0.88], [3.32, 0], [3.4, 0],
  ],
  // 1타 어검 점화 / 6타 사출 정렬 (오른손을 검결 근처로 모아 기운 동기화)
  focus: [
    [0, 0], [0.20, 0.40], [0.38, 1.0], [0.58, 0.24], [0.68, 0],
    [2.32, 0], [2.48, 0.92], [2.62, 0.18], [2.68, 0], [3.4, 0],
  ],
  // 2타 1차 비검 발사 / 7타 공중 부유 검 일제 발사 지시
  launch: [
    [0, 0], [0.64, -0.28], [0.82, 0.96], [1.00, 0.48], [1.10, 0],
    [2.56, -0.34], [2.76, 1.18], [2.98, 0.82], [3.30, 0], [3.4, 0],
  ],
  // 3타 우측 어검 선회(-) / 4타 좌측 교차 지시(+)
  orbit: [
    [0, 0], [1.08, 0], [1.26, -0.96], [1.46, -0.44], [1.54, 0.24],
    [1.70, 0.92], [1.90, 0.36], [2.00, 0], [3.4, 0],
  ],
  // 5타 천공 부유 인양
  hoverUp: [
    [0, 0], [1.92, 0], [2.14, 1.02], [2.32, 0.56], [2.44, 0], [3.4, 0],
  ],
  // 절제된 상체 비틀림 (검결 축 유지)
  twist: [
    [0, 0], [0.38, -0.14], [0.82, 0.24], [1.26, -0.32], [1.70, 0.28],
    [2.14, -0.16], [2.48, -0.22], [2.76, 0.32], [2.98, 0.18], [3.34, 0], [3.4, 0],
  ],
  // 상체 미세 숙임(+) / 하늘 올려다봄(-)
  lean: [
    [0, 0], [0.38, 0.08], [0.82, 0.18], [1.26, -0.06], [1.70, 0.10],
    [2.14, -0.20], [2.48, 0.14], [2.76, 0.26], [2.98, 0.12], [3.34, 0], [3.4, 0],
  ],
  // 가벼운 점창 유영 보법 (6타 반보 응축 → 7타 정면 사출 전진)
  lunge: [
    [0, 0], [0.38, 0.14], [0.82, 0.44], [1.26, 0.20], [1.70, 0.34],
    [2.14, 0.16], [2.48, 0.04], [2.76, 0.72], [2.98, 0.44], [3.34, 0], [3.4, 0],
  ],
};

export function diancangFlyingSwordPose(t) {
  const st = easeKeys(DIANCANG_FLYING_SWORD_KEYS.stance, t);
  const md = easeKeys(DIANCANG_FLYING_SWORD_KEYS.mudra, t);
  const fc = easeKeys(DIANCANG_FLYING_SWORD_KEYS.focus, t);
  const lc = easeKeys(DIANCANG_FLYING_SWORD_KEYS.launch, t);
  const ob = easeKeys(DIANCANG_FLYING_SWORD_KEYS.orbit, t);
  const hu = easeKeys(DIANCANG_FLYING_SWORD_KEYS.hoverUp, t);
  const tw = easeKeys(DIANCANG_FLYING_SWORD_KEYS.twist, t);
  const ln = easeKeys(DIANCANG_FLYING_SWORD_KEYS.lean, t);
  const lg = easeKeys(DIANCANG_FLYING_SWORD_KEYS.lunge, t);

  const lcOut = Math.max(0, lc), lcBack = Math.max(0, -lc);
  const obAbs = Math.abs(ob);

  const hipsQ = qEuler(0.04 * ln, 0.18 * tw, 0);
  const spineQ = qEuler(0.08 * ln, 0.20 * tw, 0);
  const spine1Q = qEuler(0.07 * ln, 0.16 * tw, 0);
  const spine2Q = qEuler(0.05 * ln, 0.12 * tw, 0);
  const neckQ = qEuler(-0.08 * ln - 0.16 * hu, -0.22 * tw, 0);
  const headQ = qEuler(-0.06 * ln - 0.14 * hu, -0.20 * tw, 0);

  // 오른팔(어검 지시): 기운 점화/정렬(fc) → 전방 발사(lc) → 좌우 궤도 선회(ob) → 천공 인양(hu)
  const rArmX = -0.22 * st
    - 0.68 * fc
    - 1.06 * lcOut + 0.30 * lcBack
    - 0.94 * obAbs
    - 2.18 * hu;
  const rArmY = 0.22 * fc - 0.08 * lcOut - 0.26 * lcBack + 0.56 * ob - 0.12 * hu;
  const rArmZ = -0.14 * st + 0.12 * fc - 0.04 * lcOut - 0.26 * Math.max(0, -ob) + 0.14 * Math.max(0, ob) - 0.16 * hu;
  const rBend = -0.46 * st - 0.58 * fc + 0.42 * lcOut - 0.48 * lcBack - 0.16 * obAbs - 0.24 * hu;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(한 손 검결/인 자세 유지): 가슴 앞에서 흔들림 없이 단아하고 고요하게 고정
  const lArmX = -0.22 * st - 0.62 * md;
  const lArmY = -0.28 * md;
  const lArmZ = 0.14 * st - 0.22 * md;
  const lBend = -0.36 * st - 0.88 * md;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.14, lBend));

  // 고요하고 기품 있는 점창 보법 (양발 안정 접지)
  const hipL = qEuler(-0.22 * st - 0.16 * lg, 0.06 * st, 0.12 * st);
  const hipR = qEuler(0.14 * st + 0.12 * lg, -0.06 * st, -0.12 * st);
  const kneeL = qX(0.28 * st + 0.18 * lg);
  const kneeR = qX(0.18 * st + 0.10 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.04 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.12 * md),
    RightShoulder: qY(0.12 * fc + 0.16 * lcOut - 0.12 * Math.max(0, -ob)),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.26 * md, 0.08 * md, 0.12 * md),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(-0.22 * fc - 0.34 * lcOut + 0.16 * ob - 0.24 * hu, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function diancangFlyingSwordHipsAt(t, skels = SKELS) {
  const lg = easeKeys(DIANCANG_FLYING_SWORD_KEYS.lunge, t);
  const ob = easeKeys(DIANCANG_FLYING_SWORD_KEYS.orbit, t);
  return groundedHips(diancangFlyingSwordPose(t), [0.05 * ob, 0.18 * lg], skels);
}

// ============================================================
//  anims_sword #9 (P2 전용): kunlun_dragon_sword — 3.6s 곤륜 운룡검법(7연타)
//    · 컨셉: 허공 선회 굽이 베기 / 설백·빙청 용 궤적
//    · Hit 1 (0.38s, 10%): [기] 운룡 기세 — 좌→우 낮게 감아 올리는 설백 굽이 베기
//    · Hit 2 (0.86s, 11%): [기] 승룡 반전 — 반대 방향으로 크게 휘돌며 높이 감아 베기
//    · Hit 3 (1.36s, 11%): [승] 허공 도약 개시 — 도약 부양하며 360° 선회 궤적 진입
//    · Hit 4 (1.82s, 12%): [승] 운룡 선회참 — 허공 180° 통과 중 전방위를 쓰는 빙청 검기
//    · Hit 5 (2.24s, 12%): [전] 구름 회오리 하강 — 360° 회전 완주 직전 하단 굽이 베기
//    · Hit 6 (2.62s, 12%): [전] 착지 응축 — 낮은 기마로 가라앉혀 용머리처럼 검기 집결
//    · Hit 7 (2.96s, 32%): [결] 운룡출수 대횡참 — 전방으로 길게 뻗어 가르는 거대 용 궤적 피니시
//    · 3.16s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const KUNLUN_DRAGON_SWORD_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.6,
  loop: false,
  cancelAfter: 3.16,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.38, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.16 },
    { t: 0.86, dmgRatio: 0.11, sfx: "hit",    stagger: 0.18 },
    { t: 1.36, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.20 },
    { t: 1.82, dmgRatio: 0.12, sfx: "hit",    stagger: 0.22 },
    { t: 2.24, dmgRatio: 0.12, sfx: "whoosh", stagger: 0.22 },
    { t: 2.62, dmgRatio: 0.12, sfx: "hit",    stagger: 0.24 },
    { t: 2.96, dmgRatio: 0.32, sfx: "heavy",  fx: "kunlun_dragon_arc", stagger: 0.60 },
  ],
};

const KUNLUN_DRAGON_SWORD_KEYS = {
  stance: [
    [0, 0], [0.20, 0.84], [2.96, 1.0], [3.16, 0.84], [3.54, 0], [3.6, 0],
  ],
  // 굽이치는 횡·사선 스윕 (좌 + / 우 -)
  coil: [
    [0, 0], [0.18, 0.72], [0.38, -0.78], [0.62, -0.84], [0.86, 0.92],
    [1.14, 0.42], [1.36, -0.76], [1.82, 0.88], [2.24, -0.92],
    [2.48, -0.22], [2.62, 0.96], [2.96, -1.16], [3.18, -0.76], [3.52, 0], [3.6, 0],
  ],
  // 파동치는 상하 고저 (상향 올려베기 + / 하향 쓸어베기 -)
  waveY: [
    [0, 0], [0.38, -0.45], [0.86, 0.82], [1.36, 0.66], [1.82, -0.35],
    [2.24, -0.72], [2.62, 0.38], [2.96, 0.24], [3.52, 0], [3.6, 0],
  ],
  // 허공 360° 선회 (1.20s → 2.34s, Hips PR 분리로 발 뒤틀림 0)
  spinY: [
    [0, 0], [1.20, 0], [1.48, Math.PI * 0.48], [1.82, Math.PI * 1.12],
    [2.10, Math.PI * 1.72], [2.34, Math.PI * 2], [3.6, Math.PI * 2],
  ],
  // 허공 도약 부양 (1.20s → 2.38s)
  airLift: [
    [0, 0], [1.18, 0], [1.40, 0.14], [1.78, 0.24], [2.14, 0.14], [2.38, 0], [3.6, 0],
  ],
  // 상체 비틀림
  twist: [
    [0, 0], [0.18, -0.30], [0.38, 0.36], [0.62, 0.32], [0.86, -0.38],
    [1.14, -0.20], [1.36, 0.28], [1.82, -0.26], [2.24, 0.32],
    [2.62, -0.44], [2.96, 0.50], [3.18, 0.34], [3.54, 0], [3.6, 0],
  ],
  // 상체 숙임(+) / 승천 젖힘(-)
  lean: [
    [0, 0], [0.38, 0.16], [0.86, -0.14], [1.36, -0.18], [1.82, 0.12],
    [2.24, 0.24], [2.62, 0.30], [2.96, 0.28], [3.18, 0.14], [3.54, 0], [3.6, 0],
  ],
  // 응축 기마 (착지 후 6타 깊은 웅크림)
  squat: [
    [0, 0], [0.38, 0.34], [0.86, 0.24], [1.36, 0.12], [1.82, 0.20],
    [2.24, 0.32], [2.62, 0.88], [2.96, 0.44], [3.18, 0.28], [3.54, 0], [3.6, 0],
  ],
  lunge: [
    [0, 0], [0.38, 0.26], [0.86, 0.34], [1.36, 0.48], [1.82, 0.42],
    [2.24, 0.28], [2.62, 0.16], [2.96, 0.96], [3.18, 0.62], [3.54, 0], [3.6, 0],
  ],
};

export function kunlunDragonSwordPose(t) {
  const st = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.stance, t);
  const cl = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.coil, t);
  const wy = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.waveY, t);
  const sp = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.spinY, t);
  const ar = Math.max(0, easeKeys(KUNLUN_DRAGON_SWORD_KEYS.airLift, t));
  const tw = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.twist, t);
  const ln = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.lean, t);
  const sq = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.squat, t);
  const lg = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.lunge, t);

  const clAbs = Math.abs(cl);
  const wyUp = Math.max(0, wy), wyDn = Math.max(0, -wy);

  // Hips: spinY(360° 선회)와 hipsPR 분리 → 착지·공중 발 뒤틀림 0
  const hipsPR = qX(0.05 * ln + 0.05 * sq);
  const hipsQ = qMul(qY(sp + 0.22 * tw), hipsPR);
  const spineQ = qEuler(0.12 * ln + 0.06 * sq, 0.26 * tw, -0.08 * cl);
  const spine1Q = qEuler(0.10 * ln, 0.22 * tw, -0.05 * cl);
  const spine2Q = qEuler(0.08 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.08 * ln - 0.10 * wyUp, -0.26 * tw, 0.04 * cl);
  const headQ = qEuler(-0.06 * ln - 0.08 * wyUp, -0.22 * tw, 0);

  // 오른팔(운룡검): 굽이치는 대호 횡참(cl) + 승룡/잠룡 상하 파동(wy)
  const rArmX = -0.22 * st - 1.18 * clAbs - 0.56 * wyUp + 0.34 * wyDn;
  const rArmY = 0.62 * cl - 0.12 * wyUp;
  const rArmZ = -0.14 * st + 0.16 * cl - 0.14 * Math.max(0, -cl) - 0.08 * wyUp;
  const rBend = -0.46 * st + 0.14 * clAbs - 0.12 * wyUp + 0.20 * wyDn;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(용미 균형): 오른검과 반대 궤도로 흐르며 공중 회전 시 날개처럼 균형
  const lArmX = -0.20 * st - 0.64 * clAbs - 0.36 * ar - 0.22 * wyUp;
  const lArmY = -0.44 * cl - 0.34 * ar;
  const lArmZ = 0.22 * st + 0.34 * ar + 0.18 * Math.max(0, cl) + 0.12 * Math.max(0, -cl);
  const lBend = -0.58 * st - 0.16 * ar - 0.12 * clAbs;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 지상 보법 → 공중 회전 시 살짝 접어 유려한 승룡 자세(hipsPR 기준으로 발 뒤틀림 0)
  const airTuck = Math.min(1, ar / 0.22);
  const hipL = qEuler(-0.26 * st - 0.22 * sq - 0.14 * lg - 0.22 * airTuck, 0.06 * st, 0.14 * st);
  const hipR = qEuler(0.14 * st - 0.16 * sq + 0.14 * lg + 0.24 * airTuck, -0.06 * st, -0.14 * st);
  const kneeL = qX(0.34 * st + 0.36 * sq + 0.16 * lg + 0.42 * airTuck);
  const kneeR = qX(0.22 * st + 0.32 * sq + 0.12 * lg + 0.34 * airTuck);
  const footL = qMul(qInv(qMul(qMul(hipsPR, hipL), kneeL)), qEuler(0.20 * airTuck, 0.12 * st, 0));
  const footR = qMul(qInv(qMul(qMul(hipsPR, hipR), kneeR)), qEuler(0.05 * lg + 0.24 * airTuck, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.12 * cl - 0.14 * ar),
    RightShoulder: qY(0.14 * cl - 0.10 * wyUp),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.18 * st + 0.16 * ar, 0, 0.16 * st),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(0.18 * cl - 0.24 * wyUp + 0.22 * wyDn, 0, 0.14 * cl),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st + 0.18 * airTuck),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg + 0.18 * airTuck),
  });
}
export function kunlunDragonSwordHipsAt(t, skels = SKELS) {
  const lg = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.lunge, t);
  const cl = easeKeys(KUNLUN_DRAGON_SWORD_KEYS.coil, t);
  const ar = Math.max(0, easeKeys(KUNLUN_DRAGON_SWORD_KEYS.airLift, t));
  const [hx, hy, hz] = groundedHips(kunlunDragonSwordPose(t), [0.06 * cl, 0.22 * lg], skels);
  return [hx, hy + ar, hz];
}

// ============================================================
//  anims_sword #10 (P2 전용): nokrim_mountain_blade — 3.7s 녹림 개산대도(6연타)
//    · 컨셉: 양손 머리 위 전력 들어 올림 → 지면 찍는 대도 강타
//    · Hit 1 (0.42s, 11%): [기] 양손 우→좌 묵직한 수평 베기
//    · Hit 2 (0.94s, 12%): [기] 좌하→우상 거친 역수 올려베기
//    · Hit 3 (1.48s, 13%): [승] 체중 실린 양손 사선 내려베기
//    · Hit 4 (2.02s, 14%): [승] 몸을 비틀어 대도를 끌어 올리는 예비 횡참
//    · Hit 5 (2.54s, 15%): [전] 양손 머리 위 전력 거양 — 대도를 하늘 끝까지 들어 올림
//    · Hit 6 (2.94s, 35%): [결] 개산대도 지면 강타 — 산을 가르는 수직 내려찍기 피니시
//    · 3.26s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const NOKRIM_MOUNTAIN_BLADE_META = {
  role: "dedicated",
  weapon: "dao",
  duration: 3.7,
  loop: false,
  cancelAfter: 3.26,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.42, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.22 },
    { t: 0.94, dmgRatio: 0.12, sfx: "hit",    stagger: 0.24 },
    { t: 1.48, dmgRatio: 0.13, sfx: "hit",    stagger: 0.26 },
    { t: 2.02, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.28 },
    { t: 2.54, dmgRatio: 0.15, sfx: "whoosh", stagger: 0.30 },
    { t: 2.94, dmgRatio: 0.35, sfx: "heavy",  fx: "nokrim_mountain_slam", stagger: 0.68 },
  ],
};

const NOKRIM_MOUNTAIN_BLADE_KEYS = {
  stance: [
    [0, 0], [0.22, 0.86], [2.94, 1.0], [3.26, 0.84], [3.64, 0], [3.7, 0],
  ],
  // 1·4타 묵직한 수평 베기 (우→좌 + / 좌→우 -)
  sweep: [
    [0, 0], [0.20, -0.78], [0.42, 0.88], [0.64, 0.56], [0.74, 0],
    [1.76, 0.68], [2.02, -0.86], [2.22, -0.44], [2.32, 0], [3.7, 0],
  ],
  // 2타 거친 좌하→우상 올려베기
  upper: [
    [0, 0], [0.72, -0.42], [0.94, 1.04], [1.14, 0.54], [1.26, 0], [3.7, 0],
  ],
  // 3타 사선 내려베기
  chop: [
    [0, 0], [1.24, -0.62], [1.48, 0.96], [1.66, 0.64], [1.78, 0], [3.7, 0],
  ],
  // 5타 양손 머리 위 전력 거양 (overhead raise)
  raise: [
    [0, 0], [2.22, 0], [2.54, 1.06], [2.74, 0.96], [2.86, 0.22], [2.94, 0], [3.7, 0],
  ],
  // 6타 개산대도 지면 강타 (수직 내려찍기)
  slam: [
    [0, 0], [2.76, 0], [2.94, 1.18], [3.16, 0.94], [3.56, 0], [3.7, 0],
  ],
  // 양손 파지 보조 (3·5·6타에 강하게 양손으로 대도 자루를 맞잡음)
  twoHand: [
    [0, 0], [0.22, 0.42], [0.42, 0.72], [0.94, 0.66], [1.48, 0.92],
    [2.02, 0.72], [2.54, 1.0], [2.94, 1.0], [3.26, 0.58], [3.60, 0], [3.7, 0],
  ],
  // 야성적 상체 비틀림
  twist: [
    [0, 0], [0.20, -0.40], [0.42, 0.44], [0.72, 0.36], [0.94, -0.40],
    [1.24, -0.32], [1.48, 0.38], [1.76, 0.36], [2.02, -0.42],
    [2.54, -0.14], [2.94, 0.16], [3.26, 0.10], [3.64, 0], [3.7, 0],
  ],
  // 상체 숙임(+) / 거양 젖힘(-)
  lean: [
    [0, 0], [0.42, 0.20], [0.94, -0.10], [1.48, 0.34], [2.02, 0.14],
    [2.54, -0.32], [2.74, -0.26], [2.94, 0.60], [3.16, 0.46], [3.62, 0], [3.7, 0],
  ],
  // 낮은 녹림 보법 (피니시 강타 시 깊게 웅크림)
  squat: [
    [0, 0], [0.42, 0.36], [0.94, 0.28], [1.48, 0.52], [2.02, 0.42],
    [2.54, 0.22], [2.94, 0.96], [3.16, 0.72], [3.62, 0], [3.7, 0],
  ],
  lunge: [
    [0, 0], [0.42, 0.36], [0.94, 0.22], [1.48, 0.54], [2.02, 0.24],
    [2.54, 0.14], [2.94, 0.94], [3.16, 0.68], [3.62, 0], [3.7, 0],
  ],
};

export function nokrimMountainBladePose(t) {
  const st = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.stance, t);
  const sw = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.sweep, t);
  const up = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.upper, t);
  const ch = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.chop, t);
  const rs = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.raise, t);
  const sl = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.slam, t);
  const th = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.twoHand, t);
  const tw = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.twist, t);
  const ln = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.lean, t);
  const sq = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.squat, t);
  const lg = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.lunge, t);

  const upOut = Math.max(0, up), upBack = Math.max(0, -up);
  const chOut = Math.max(0, ch), chBack = Math.max(0, -ch);

  const hipsQ = qEuler(0.08 * ln + 0.05 * sq, 0.26 * tw, 0);
  const spineQ = qEuler(0.18 * ln + 0.06 * sq, 0.28 * tw, -0.06 * sw);
  const spine1Q = qEuler(0.14 * ln, 0.24 * tw, -0.04 * sw);
  const spine2Q = qEuler(0.10 * ln, 0.18 * tw, 0);
  const neckQ = qEuler(-0.12 * ln - 0.16 * rs, -0.30 * tw, 0);
  const headQ = qEuler(-0.10 * ln - 0.14 * rs, -0.26 * tw, 0);

  // 오른팔(대도 주도): 수평 베기(sw) → 올려베기(up) → 사선 내려베기(ch) → 양손 머리 위 전력 거양(rs) → 지면 강타(sl)
  const rArmX = -0.22 * st
    - 1.12 * Math.abs(sw)
    - 1.38 * upOut + 0.26 * upBack
    - 0.92 * chOut - 1.98 * chBack
    - 2.52 * rs
    - 0.56 * sl;
  const rArmY = -0.58 * sw + 0.22 * up + 0.14 * chOut - 0.18 * chBack - 0.10 * rs + 0.14 * sl;
  const rArmZ = -0.14 * st + 0.10 * sw + 0.12 * chOut + 0.26 * rs + 0.24 * sl;
  const rBend = -0.46 * st - 0.14 * Math.abs(sw) - 0.20 * upOut + 0.22 * chOut - 0.36 * chBack - 0.24 * rs + 0.30 * sl;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(양손 대도 파지 보조): 거양·강타 시 오른손과 가깝게 자루를 맞잡음
  const lArmX = (-0.18 * st + 0.16 * st * (1 - th))
    + (-1.04 * Math.abs(sw) - 1.28 * upOut + 0.22 * upBack - 0.88 * chOut - 1.88 * chBack - 2.38 * rs - 0.52 * sl) * th;
  const lArmY = (-0.28 * st) * (1 - th)
    + (-0.54 * sw + 0.18 * up + 0.10 * chOut - 0.14 * chBack - 0.28 * rs - 0.30 * sl) * th;
  const lArmZ = (0.42 * st) * (1 - th)
    + (-0.16 * st - 0.26 * rs - 0.24 * sl) * th;
  const lBend = (-0.54 * st) * (1 - th)
    + (-0.48 * st - 0.28 * rs + 0.22 * sl) * th;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 묵직한 녹림 개산 보법 (양발 든든 접지)
  const hipL = qEuler(-0.30 * st - 0.26 * sq - 0.18 * lg, 0.08 * st, 0.16 * st);
  const hipR = qEuler(0.18 * st - 0.20 * sq + 0.16 * lg, -0.08 * st, -0.16 * st);
  const kneeL = qX(0.40 * st + 0.42 * sq + 0.20 * lg);
  const kneeR = qX(0.22 * st + 0.36 * sq + 0.14 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.22 * th),
    RightShoulder: qY(-0.14 * rs + 0.18 * sl),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.18 * st - 0.22 * rs + 0.24 * sl, 0, 0.10 * st),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(-0.18 * upOut + 0.22 * chOut - 0.36 * rs + 0.40 * sl, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function nokrimMountainBladeHipsAt(t, skels = SKELS) {
  const lg = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.lunge, t);
  const tw = easeKeys(NOKRIM_MOUNTAIN_BLADE_KEYS.twist, t);
  return groundedHips(nokrimMountainBladePose(t), [0.03 * tw, 0.24 * lg], skels);
}

// ============================================================
//  anims_sword #11 (P2 전용): qingcheng_net_sword — 3.3s 청성 천라검망(8연타)
//    · 컨셉: 연속 교차 4연참으로 화면 앞 격자 검망 형성
//    · Hit 1 (0.30s,  9%): [기] 교차 1참 — 우상→좌하 급사선 베기 (\)
//    · Hit 2 (0.62s,  9%): [기] 교차 2참 — 좌상→우하 역교차 사선 베기 (/)
//    · Hit 3 (0.94s,  9%): [승] 교차 3참 — 우→좌 중단 수평 쾌참 (─)
//    · Hit 4 (1.26s,  9%): [승] 교차 4참 — 상→하 정중앙 수직 일참 (│) — 격자 검망 완성
//    · Hit 5 (1.64s, 10%): [승] 좌하→우상 대각 올려베기 (검망 확장)
//    · Hit 6 (2.00s, 11%): [전] 우하→좌상 역교차 올려베기 (검망 봉쇄)
//    · Hit 7 (2.34s, 11%): [전] 정면 중심 고속 찌르기 (검망 고정)
//    · Hit 8 (2.68s, 32%): [결] 천라검망 폭발 — 정면 대폭 횡참과 함께 격자 폭발 피니시
//    · 2.90s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const QINGCHENG_NET_SWORD_META = {
  role: "dedicated",
  weapon: "sword",
  duration: 3.3,
  loop: false,
  cancelAfter: 2.90,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.30, dmgRatio: 0.09, sfx: "whoosh", stagger: 0.14 },
    { t: 0.62, dmgRatio: 0.09, sfx: "hit",    stagger: 0.14 },
    { t: 0.94, dmgRatio: 0.09, sfx: "whoosh", stagger: 0.14 },
    { t: 1.26, dmgRatio: 0.09, sfx: "hit",    stagger: 0.16 },
    { t: 1.64, dmgRatio: 0.10, sfx: "whoosh", stagger: 0.18 },
    { t: 2.00, dmgRatio: 0.11, sfx: "hit",    stagger: 0.18 },
    { t: 2.34, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.20 },
    { t: 2.68, dmgRatio: 0.32, sfx: "heavy",  fx: "qingcheng_net_lattice", stagger: 0.56 },
  ],
};

const QINGCHENG_NET_SWORD_KEYS = {
  stance: [
    [0, 0], [0.16, 0.86], [2.68, 1.0], [2.90, 0.84], [3.24, 0], [3.3, 0],
  ],
  // 좌우 교차 스윕 (좌 + / 우 -): 1·2·3·5·6·8타 격자 가로선/사선 궤적
  crossX: [
    [0, 0], [0.14, -0.78], [0.30, 0.82],
    [0.46, 0.84], [0.62, -0.84],
    [0.78, -0.88], [0.94, 0.88],
    [1.10, 0.04], [1.26, 0],
    [1.46, 0.78], [1.64, -0.82],
    [1.82, -0.80], [2.00, 0.84],
    [2.18, 0.06], [2.34, 0],
    [2.50, 0.92], [2.68, -1.14], [2.90, -0.76], [3.22, 0], [3.3, 0],
  ],
  // 상하 교차 높이 (상 + / 하 -): 1·2 내려베기, 4 수직 일참, 5·6 올려베기
  crossY: [
    [0, 0], [0.14, 0.82], [0.30, -0.44],
    [0.46, 0.84], [0.62, -0.44],
    [0.78, 0.06], [0.94, 0.02],
    [1.10, 0.96], [1.26, -0.58],
    [1.46, -0.50], [1.64, 0.78],
    [1.82, -0.50], [2.00, 0.80],
    [2.18, 0.14], [2.34, 0.08],
    [2.50, 0.18], [2.68, 0.08], [3.22, 0], [3.3, 0],
  ],
  // 7타 정면 중심 고속 찌르기
  thrust: [
    [0, 0], [2.14, -0.34], [2.34, 1.04], [2.48, 0.24], [2.56, 0], [3.3, 0],
  ],
  // 날렵한 상체 비틀림 (교차 방향 동기화)
  twist: [
    [0, 0], [0.14, -0.30], [0.30, 0.34], [0.46, 0.32], [0.62, -0.34],
    [0.78, -0.36], [0.94, 0.38], [1.10, -0.10], [1.26, 0.12],
    [1.46, 0.30], [1.64, -0.34], [1.82, -0.32], [2.00, 0.36],
    [2.18, -0.18], [2.34, 0.22], [2.50, 0.36], [2.68, -0.48], [2.90, -0.30], [3.24, 0], [3.3, 0],
  ],
  // 상체 미세 숙임(+) / 젖힘(-)
  lean: [
    [0, 0], [0.30, 0.20], [0.62, 0.20], [0.94, 0.14], [1.10, -0.14], [1.26, 0.30],
    [1.64, -0.06], [2.00, -0.06], [2.34, 0.24], [2.68, 0.26], [2.90, 0.12], [3.24, 0], [3.3, 0],
  ],
  // 가볍고 탄력 있는 청성 보법
  squat: [
    [0, 0], [0.30, 0.28], [0.62, 0.30], [0.94, 0.32], [1.26, 0.44],
    [1.64, 0.24], [2.00, 0.24], [2.34, 0.36], [2.68, 0.50], [2.90, 0.30], [3.24, 0], [3.3, 0],
  ],
  lunge: [
    [0, 0], [0.30, 0.26], [0.62, 0.30], [0.94, 0.32], [1.26, 0.40],
    [1.64, 0.26], [2.00, 0.30], [2.34, 0.62], [2.68, 0.86], [2.90, 0.54], [3.24, 0], [3.3, 0],
  ],
};

export function qingchengNetSwordPose(t) {
  const st = easeKeys(QINGCHENG_NET_SWORD_KEYS.stance, t);
  const cx = easeKeys(QINGCHENG_NET_SWORD_KEYS.crossX, t);
  const cy = easeKeys(QINGCHENG_NET_SWORD_KEYS.crossY, t);
  const th = easeKeys(QINGCHENG_NET_SWORD_KEYS.thrust, t);
  const tw = easeKeys(QINGCHENG_NET_SWORD_KEYS.twist, t);
  const ln = easeKeys(QINGCHENG_NET_SWORD_KEYS.lean, t);
  const sq = easeKeys(QINGCHENG_NET_SWORD_KEYS.squat, t);
  const lg = easeKeys(QINGCHENG_NET_SWORD_KEYS.lunge, t);

  const cxAbs = Math.abs(cx);
  const cyUp = Math.max(0, cy), cyDn = Math.max(0, -cy);
  const thOut = Math.max(0, th), thBack = Math.max(0, -th);

  const hipsQ = qEuler(0.05 * ln + 0.04 * sq, 0.22 * tw, 0);
  const spineQ = qEuler(0.12 * ln + 0.05 * sq, 0.26 * tw, -0.06 * cx);
  const spine1Q = qEuler(0.08 * ln, 0.22 * tw, -0.04 * cx);
  const spine2Q = qEuler(0.06 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.08 * ln, -0.26 * tw, 0.04 * cx);
  const headQ = qEuler(-0.06 * ln, -0.22 * tw, 0);

  // 오른팔(청성검): 빠르고 정밀한 연속 교차 격자 참격(cx, cy) + 중심 찌르기(th)
  const rArmX = -0.22 * st - 1.16 * cxAbs - 1.85 * cyUp + 0.22 * cyDn - 1.06 * thOut + 0.30 * thBack;
  const rArmY = 0.72 * cx - 0.14 * thOut - 0.24 * thBack;
  const rArmZ = -0.14 * st + 0.18 * cx - 0.16 * Math.max(0, -cx) + 0.06 * thOut;
  const rBend = -0.44 * st + 0.16 * cxAbs - 0.16 * cyUp + 0.18 * cyDn + 0.42 * thOut - 0.44 * thBack;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔(검결 균형): 오른검 교차와 반대로 살짝 열려 쾌검의 민첩함 강조
  const lArmX = 0.16 * st - 0.36 * cxAbs - 0.18 * cyUp + 0.24 * thOut;
  const lArmY = -0.28 * st + 0.30 * cx - 0.20 * thOut;
  const lArmZ = 0.44 * st + 0.18 * cxAbs + 0.14 * thOut;
  const lBend = -0.58 * st - 0.12 * cxAbs;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));

  // 경쾌하고 민첩한 청성 보법 (양발 안정 접지)
  const hipL = qEuler(-0.24 * st - 0.20 * sq - 0.16 * lg, 0.06 * st, 0.12 * st);
  const hipR = qEuler(0.14 * st - 0.14 * sq + 0.14 * lg, -0.06 * st, -0.12 * st);
  const kneeL = qX(0.32 * st + 0.30 * sq + 0.18 * lg);
  const kneeR = qX(0.20 * st + 0.24 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.10 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(-0.10 * st + 0.10 * cx),
    RightShoulder: qY(-0.14 * cx + 0.16 * thOut),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.16 * st, 0, 0.12 * st),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(-0.22 * cyUp + 0.24 * cyDn - 0.28 * thOut, 0, 0.18 * cx),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function qingchengNetSwordHipsAt(t, skels = SKELS) {
  const lg = easeKeys(QINGCHENG_NET_SWORD_KEYS.lunge, t);
  const cx = easeKeys(QINGCHENG_NET_SWORD_KEYS.crossX, t);
  return groundedHips(qingchengNetSwordPose(t), [0.05 * cx, 0.20 * lg], skels);
}

// ============================================================
//  anims_palm #7 (P2 전용): bukhae_ice_palm — 3.4s 북해빙장(6연타)
//    · 컨셉: 한 손 뒤로 숨겼다 뻗는 장타 / 서리·빙정 폭발
//    · Hit 1 (0.40s, 11%): [기] 오른손 등 뒤 은닉 → 왼손 서리 견제 장타
//    · Hit 2 (0.86s, 12%): [기] 은닉한 오른손 기습 빙장 발사
//    · Hit 3 (1.36s, 13%): [승] 왼손 등 뒤 은닉 → 오른손 측면 한파 횡장
//    · Hit 4 (1.84s, 14%): [승] 은닉한 왼손 급발사 장타
//    · Hit 5 (2.30s, 16%): [전] 시그니처 응축 — 오른손을 등 뒤 깊게 숨겨 한기 집결
//    · Hit 6 (2.70s, 34%): [결] 서리·빙정 폭발 — 등 뒤에서 뻗어내는 정면 대빙장 피니시
//    · 2.98s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const BUKHAE_ICE_PALM_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.4,
  loop: false,
  cancelAfter: 2.98,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.40, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.16 },
    { t: 0.86, dmgRatio: 0.12, sfx: "hit",    stagger: 0.20 },
    { t: 1.36, dmgRatio: 0.13, sfx: "whoosh", stagger: 0.20 },
    { t: 1.84, dmgRatio: 0.14, sfx: "hit",    stagger: 0.22 },
    { t: 2.30, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.24 },
    { t: 2.70, dmgRatio: 0.34, sfx: "heavy",  fx: "bukhae_frost_burst", stagger: 0.62 },
  ],
};

const BUKHAE_ICE_PALM_KEYS = {
  stance: [
    [0, 0], [0.18, 0.84], [2.70, 1.0], [2.98, 0.84], [3.34, 0], [3.4, 0],
  ],
  // 오른팔: 등 뒤 은닉(-) ↔ 정면 빙장 급발사(+)
  rPalm: [
    [0, 0], [0.18, -0.78], [0.40, -1.0], [0.64, -0.68], [0.86, 1.04],
    [1.08, 0.42], [1.36, 0.86], [1.62, 0.18], [1.84, -0.64],
    [2.08, -0.92], [2.30, -1.16], [2.52, -0.74], [2.70, 1.24], [2.98, 0.82], [3.32, 0], [3.4, 0],
  ],
  // 왼팔: 정면 서리 견제(+) ↔ 등 뒤 은닉(-)
  lPalm: [
    [0, 0], [0.18, 0.42], [0.40, 0.94], [0.64, 0.24], [0.86, -0.70],
    [1.14, -0.82], [1.36, -1.02], [1.62, -0.66], [1.84, 1.04],
    [2.08, 0.24], [2.30, 0.52], [2.52, 0.40], [2.70, -0.34], [2.98, -0.18], [3.32, 0], [3.4, 0],
  ],
  // 6타 왼팔 한파 확산 스윕 (정면에서 좌측 바깥으로 크게 펼쳐 전방위 빙정 폭발)
  lFan: [
    [0, 0], [2.52, 0], [2.70, 1.08], [2.98, 0.72], [3.32, 0], [3.4, 0],
  ],
  // 서늘한 상체 비틀림 (은닉한 어깨를 깊게 뒤로 빼 탄력 확보)
  twist: [
    [0, 0], [0.40, -0.42], [0.86, 0.44], [1.36, 0.46], [1.84, -0.46],
    [2.30, -0.58], [2.52, -0.38], [2.70, 0.52], [2.98, 0.30], [3.34, 0], [3.4, 0],
  ],
  lean: [
    [0, 0], [0.40, 0.14], [0.86, 0.24], [1.36, 0.12], [1.84, 0.24],
    [2.30, -0.06], [2.70, 0.32], [2.98, 0.16], [3.34, 0], [3.4, 0],
  ],
  squat: [
    [0, 0], [0.40, 0.26], [0.86, 0.36], [1.36, 0.30], [1.84, 0.38],
    [2.30, 0.72], [2.70, 0.52], [2.98, 0.32], [3.34, 0], [3.4, 0],
  ],
  lunge: [
    [0, 0], [0.40, 0.28], [0.86, 0.56], [1.36, 0.28], [1.84, 0.58],
    [2.30, 0.08], [2.70, 0.94], [2.98, 0.58], [3.34, 0], [3.4, 0],
  ],
};

export function bukhaeIcePalmPose(t) {
  const st = easeKeys(BUKHAE_ICE_PALM_KEYS.stance, t);
  const rp = easeKeys(BUKHAE_ICE_PALM_KEYS.rPalm, t);
  const lp = easeKeys(BUKHAE_ICE_PALM_KEYS.lPalm, t);
  const lf = easeKeys(BUKHAE_ICE_PALM_KEYS.lFan, t);
  const tw = easeKeys(BUKHAE_ICE_PALM_KEYS.twist, t);
  const ln = easeKeys(BUKHAE_ICE_PALM_KEYS.lean, t);
  const sq = easeKeys(BUKHAE_ICE_PALM_KEYS.squat, t);
  const lg = easeKeys(BUKHAE_ICE_PALM_KEYS.lunge, t);

  const rOut = Math.max(0, rp), rHide = Math.max(0, -rp);
  const lOut = Math.max(0, lp), lHide = Math.max(0, -lp);

  const hipsQ = qEuler(0.05 * ln + 0.04 * sq, 0.22 * tw, 0);
  const spineQ = qEuler(0.12 * ln + 0.05 * sq, 0.26 * tw, 0);
  const spine1Q = qEuler(0.09 * ln, 0.22 * tw, 0);
  const spine2Q = qEuler(0.06 * ln, 0.16 * tw, 0);
  const neckQ = qEuler(-0.08 * ln, -0.26 * tw, 0);
  const headQ = qEuler(-0.06 * ln, -0.22 * tw, 0);

  // 오른팔: 등 뒤 깊게 은닉(rHide → +rArmX로 뒤로 젖히며 허리 뒤 숨김) ↔ 정면 급발사(rOut)
  const rArmX = -0.18 * st - 1.06 * rOut + 0.62 * rHide;
  const rArmY = -0.14 * rOut - 0.56 * rHide;
  const rArmZ = -0.14 * st + 0.06 * rOut - 0.22 * rHide;
  const rBend = -0.44 * st + 0.42 * rOut - 0.72 * rHide;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 정면 서리 견제(lOut) ↔ 등 뒤 은닉(lHide) + 피니시 한파 확산(lf)
  const lArmX = -0.18 * st - 1.06 * lOut + 0.58 * lHide - 0.86 * lf;
  const lArmY = 0.14 * lOut + 0.54 * lHide + 0.62 * lf;
  const lArmZ = 0.14 * st - 0.06 * lOut + 0.20 * lHide + 0.36 * lf;
  const lBend = -0.44 * st + 0.42 * lOut - 0.70 * lHide + 0.18 * lf;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 날카롭고 차분한 북해빙궁 보법
  const hipL = qEuler(-0.26 * st - 0.22 * sq - 0.16 * lg, 0.06 * st, 0.14 * st);
  const hipR = qEuler(0.14 * st - 0.16 * sq + 0.14 * lg, -0.06 * st, -0.14 * st);
  const kneeL = qX(0.34 * st + 0.34 * sq + 0.18 * lg);
  const kneeR = qX(0.22 * st + 0.28 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.12 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.12 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.14 * lOut - 0.18 * lHide - 0.18 * lf),
    RightShoulder: qY(0.16 * rOut + 0.20 * rHide),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(-0.46 * lOut - 0.14 * lf, 0, -0.18 * lf),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(-0.50 * rOut, 0, 0),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.05 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.05 * lg),
  });
}
export function bukhaeIcePalmHipsAt(t, skels = SKELS) {
  const lg = easeKeys(BUKHAE_ICE_PALM_KEYS.lunge, t);
  const tw = easeKeys(BUKHAE_ICE_PALM_KEYS.twist, t);
  return groundedHips(bukhaeIcePalmPose(t), [0.03 * tw, 0.20 * lg], skels);
}

// ============================================================
//  anims_qigong #4 (P2 전용): nanman_mango_art — 3.6s 만고귀종(6연타)
//    · 컨셉: 양손 지면 내리치며 보라·녹색 독기 소용돌이 방출
//    · Hit 1 (0.40s, 11%): [기] 주변 독기를 낮게 휘감아 끌어 모음
//    · Hit 2 (0.88s, 12%): [기] 오른손 독기 갈퀴 1차 살포
//    · Hit 3 (1.36s, 13%): [승] 양손 원형 교차 응집 — 보라·녹색 고독 집결
//    · Hit 4 (1.84s, 14%): [승] 양팔 머리 위 대거양 — 독기 소용돌이 상승
//    · Hit 5 (2.34s, 16%): [전] 양손 지면 내리치기 — 깊은 저자세로 바닥 강타
//    · Hit 6 (2.76s, 34%): [결] 보라·녹색 독기 소용돌이 전방위 방출 피니시
//    · 3.16s 이후 캔슬 허용(cancelAfter) · 회피 캔슬 · 슈퍼아머
// ============================================================
export const NANMAN_MANGO_ART_META = {
  role: "dedicated",
  weapon: "unarmed",
  duration: 3.6,
  loop: false,
  cancelAfter: 3.16,
  dodgeCancel: true,
  superArmor: true,
  hits: [
    { t: 0.40, dmgRatio: 0.11, sfx: "whoosh", stagger: 0.16 },
    { t: 0.88, dmgRatio: 0.12, sfx: "hit",    stagger: 0.20 },
    { t: 1.36, dmgRatio: 0.13, sfx: "hit",    stagger: 0.22 },
    { t: 1.84, dmgRatio: 0.14, sfx: "whoosh", stagger: 0.24 },
    { t: 2.34, dmgRatio: 0.16, sfx: "whoosh", stagger: 0.26 },
    { t: 2.76, dmgRatio: 0.34, sfx: "heavy",  fx: "nanman_poison_vortex", stagger: 0.64 },
  ],
};

const NANMAN_MANGO_ART_KEYS = {
  stance: [
    [0, 0], [0.20, 0.84], [2.76, 1.0], [3.16, 0.84], [3.54, 0], [3.6, 0],
  ],
  // 1타 독기 긁어 모으기
  gather: [
    [0, 0], [0.20, 0.56], [0.40, 1.0], [0.62, 0.32], [0.72, 0], [3.6, 0],
  ],
  // 2타 오른손 독조 살포
  clawR: [
    [0, 0], [0.64, -0.32], [0.88, 1.0], [1.08, 0.38], [1.18, 0], [3.6, 0],
  ],
  // 3타 양손 가슴 앞 고독 응집
  coil: [
    [0, 0], [1.12, 0], [1.36, 1.02], [1.56, 0.44], [1.66, 0], [3.6, 0],
  ],
  // 4타 양팔 머리 위 대거양
  lift: [
    [0, 0], [1.60, 0], [1.84, 1.04], [2.04, 0.90], [2.20, 0.20], [2.34, 0], [3.6, 0],
  ],
  // 5타 양손 지면 내리치기 (바닥 강타)
  slam: [
    [0, 0], [2.12, 0], [2.34, 1.18], [2.52, 0.84], [2.64, 0.22], [2.76, 0], [3.6, 0],
  ],
  // 6타 독기 소용돌이 전방위 방출
  vortex: [
    [0, 0], [2.56, 0], [2.76, 1.16], [3.16, 0.78], [3.50, 0], [3.6, 0],
  ],
  twist: [
    [0, 0], [0.40, -0.18], [0.88, 0.42], [1.36, -0.22], [1.84, 0],
    [2.34, 0], [2.76, 0], [3.6, 0],
  ],
  // 숙임(+) / 거양 젖힘(-)
  lean: [
    [0, 0], [0.40, 0.28], [0.88, 0.26], [1.36, 0.36], [1.84, -0.26],
    [2.34, 0.76], [2.52, 0.56], [2.76, -0.14], [3.16, -0.06], [3.54, 0], [3.6, 0],
  ],
  // 지면 내리치기 시 깊게 주저앉음
  squat: [
    [0, 0], [0.40, 0.42], [0.88, 0.44], [1.36, 0.68], [1.84, 0.28],
    [2.34, 1.24], [2.52, 1.02], [2.76, 0.52], [3.16, 0.30], [3.54, 0], [3.6, 0],
  ],
  lunge: [
    [0, 0], [0.40, 0.14], [0.88, 0.42], [1.36, 0.16], [1.84, 0.14],
    [2.34, 0.46], [2.76, 0.58], [3.16, 0.34], [3.54, 0], [3.6, 0],
  ],
};

export function nanmanMangoArtPose(t) {
  const st = easeKeys(NANMAN_MANGO_ART_KEYS.stance, t);
  const gt = easeKeys(NANMAN_MANGO_ART_KEYS.gather, t);
  const cr = easeKeys(NANMAN_MANGO_ART_KEYS.clawR, t);
  const cl = easeKeys(NANMAN_MANGO_ART_KEYS.coil, t);
  const lf = easeKeys(NANMAN_MANGO_ART_KEYS.lift, t);
  const sl = easeKeys(NANMAN_MANGO_ART_KEYS.slam, t);
  const vx = Math.max(0, easeKeys(NANMAN_MANGO_ART_KEYS.vortex, t));
  const tw = easeKeys(NANMAN_MANGO_ART_KEYS.twist, t);
  const ln = easeKeys(NANMAN_MANGO_ART_KEYS.lean, t);
  const sq = easeKeys(NANMAN_MANGO_ART_KEYS.squat, t);
  const lg = easeKeys(NANMAN_MANGO_ART_KEYS.lunge, t);

  const crOut = Math.max(0, cr), crBack = Math.max(0, -cr);

  const hipsQ = qEuler(0.08 * ln + 0.08 * sq, 0.20 * tw, 0);
  const spineQ = qEuler(0.20 * ln + 0.08 * sq, 0.24 * tw, 0);
  const spine1Q = qEuler(0.16 * ln, 0.20 * tw, 0);
  const spine2Q = qEuler(0.12 * ln, 0.14 * tw, 0);
  const neckQ = qEuler(-0.14 * ln - 0.12 * vx, -0.24 * tw, 0);
  const headQ = qEuler(-0.12 * ln - 0.12 * vx, -0.20 * tw, 0);

  // 오른팔: 독기 긁어모으기(gt) → 독조 살포(cr) → 응집(cl) → 대거양(lf) → 지면 내리치기(sl) → 소용돌이 확산(vx)
  const rArmX = -0.24 * st - 0.62 * gt - 1.12 * crOut + 0.28 * crBack - 0.86 * cl - 2.38 * lf - 0.42 * sl - 1.14 * vx;
  const rArmY = 0.24 * gt - 0.14 * crOut - 0.28 * crBack + 0.36 * cl - 0.18 * lf + 0.16 * sl - 0.72 * vx;
  const rArmZ = -0.16 * st + 0.20 * gt + 0.06 * crOut + 0.30 * cl - 0.22 * lf + 0.18 * sl - 0.42 * vx;
  const rBend = -0.46 * st - 0.44 * gt + 0.38 * crOut - 0.48 * crBack - 0.90 * cl - 0.22 * lf + 0.28 * sl + 0.30 * vx;
  const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

  // 왼팔: 양손 대칭 고독술 동작 (2타는 보조 균형)
  const lArmX = -0.24 * st - 0.62 * gt - 0.32 * crOut - 0.88 * cl - 2.38 * lf - 0.42 * sl - 1.14 * vx;
  const lArmY = -0.24 * gt - 0.20 * crOut - 0.36 * cl + 0.18 * lf - 0.16 * sl + 0.72 * vx;
  const lArmZ = 0.16 * st - 0.20 * gt + 0.18 * crOut - 0.30 * cl + 0.22 * lf - 0.18 * sl + 0.42 * vx;
  const lBend = -0.46 * st - 0.44 * gt - 0.40 * crOut - 0.90 * cl - 0.22 * lf + 0.28 * sl + 0.30 * vx;
  const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));

  // 깊게 가라앉는 남만 고독 보법 (바닥 내리치기 안정 접지)
  const hipL = qEuler(-0.28 * st - 0.32 * sq - 0.14 * lg, 0.08 * st, 0.18 * st);
  const hipR = qEuler(0.14 * st - 0.26 * sq + 0.12 * lg, -0.08 * st, -0.18 * st);
  const kneeL = qX(0.36 * st + 0.52 * sq + 0.16 * lg);
  const kneeR = qX(0.24 * st + 0.46 * sq + 0.12 * lg);
  const legChain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(legChain(hipL, kneeL)), qY(0.14 * st));
  const footR = qMul(qInv(legChain(hipR, kneeR)), qEuler(0.05 * lg, -0.14 * st, 0));

  return poseOf({
    Hips: hipsQ,
    Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qY(0.14 * gt + 0.18 * cl - 0.24 * vx),
    RightShoulder: qY(-0.14 * gt - 0.18 * cl + 0.24 * vx),
    LeftArm: LA.arm, LeftForeArm: LA.fore,
    LeftHand: qEuler(0.28 * gt + 0.32 * cl - 0.26 * lf + 0.46 * sl - 0.30 * vx, 0, -0.24 * vx),
    RightArm: RA.arm, RightForeArm: RA.fore,
    RightHand: qEuler(0.28 * gt - 0.30 * crOut + 0.32 * cl - 0.26 * lf + 0.46 * sl - 0.30 * vx, 0, 0.24 * vx),
    LeftUpLeg: hipL, LeftLeg: kneeL, LeftFoot: footL, LeftToeBase: qX(-0.06 * st),
    RightUpLeg: hipR, RightLeg: kneeR, RightFoot: footR, RightToeBase: qX(-0.06 * lg),
  });
}
export function nanmanMangoArtHipsAt(t, skels = SKELS) {
  const lg = easeKeys(NANMAN_MANGO_ART_KEYS.lunge, t);
  return groundedHips(nanmanMangoArtPose(t), [0, 0.16 * lg], skels);
}

// ============================================================
//  팩 레지스트리 (하나씩 순차 추가)
// ============================================================
export const PACK_DEFS = {
  anims_palm: () => [
    {
      name: "palm_strike",
      duration: PALM_STRIKE_META.duration,
      keys: 49,
      loop: PALM_STRIKE_META.loop,
      meta: PALM_STRIKE_META,
      poseFn: palmStrikePose,
      hipsFn: (t) => palmStrikeHipsAt(t, SKELS),
    },
    {
      name: "palm_twin",
      duration: PALM_TWIN_META.duration,
      keys: 51,
      loop: PALM_TWIN_META.loop,
      meta: PALM_TWIN_META,
      poseFn: palmTwinPose,
      hipsFn: (t) => palmTwinHipsAt(t, SKELS),
    },
    {
      name: "palm_claw",
      duration: PALM_CLAW_META.duration,
      keys: 45,
      loop: PALM_CLAW_META.loop,
      meta: PALM_CLAW_META,
      poseFn: palmClawPose,
      hipsFn: (t) => palmClawHipsAt(t, SKELS),
    },
    {
      name: "kick_snap",
      duration: KICK_SNAP_META.duration,
      keys: 47,
      loop: KICK_SNAP_META.loop,
      meta: KICK_SNAP_META,
      poseFn: kickSnapPose,
      hipsFn: (t) => kickSnapHipsAt(t, SKELS),
    },
    {
      name: "gaebang_dragon_palm",
      duration: GAEBANG_DRAGON_PALM_META.duration,
      keys: 73,
      loop: GAEBANG_DRAGON_PALM_META.loop,
      meta: GAEBANG_DRAGON_PALM_META,
      poseFn: gaebangDragonPalmPose,
      hipsFn: (t) => gaebangDragonPalmHipsAt(t, SKELS),
    },
    {
      name: "shaolin_vajra_palm",
      duration: SHAOLIN_VAJRA_PALM_META.duration,
      keys: 75,
      loop: SHAOLIN_VAJRA_PALM_META.loop,
      meta: SHAOLIN_VAJRA_PALM_META,
      poseFn: shaolinVajraPalmPose,
      hipsFn: (t) => shaolinVajraPalmHipsAt(t, SKELS),
    },
    {
      name: "bukhae_ice_palm",
      duration: BUKHAE_ICE_PALM_META.duration,
      keys: 86,
      loop: BUKHAE_ICE_PALM_META.loop,
      meta: BUKHAE_ICE_PALM_META,
      poseFn: bukhaeIcePalmPose,
      hipsFn: (t) => bukhaeIcePalmHipsAt(t, SKELS),
    },
  ],
  anims_transition: () => [
    {
      name: "draw_hip",
      duration: DRAW_HIP_META.duration,
      keys: 14,
      loop: DRAW_HIP_META.loop,
      meta: DRAW_HIP_META,
      poseFn: drawHipPose,
      hipsFn: (t) => drawHipHipsAt(t, SKELS),
    },
    {
      name: "stow_hip",
      duration: STOW_HIP_META.duration,
      keys: 14,
      loop: STOW_HIP_META.loop,
      meta: STOW_HIP_META,
      poseFn: stowHipPose,
      hipsFn: (t) => stowHipHipsAt(t, SKELS),
    },
    {
      name: "draw_back",
      duration: DRAW_BACK_META.duration,
      keys: 15,
      loop: DRAW_BACK_META.loop,
      meta: DRAW_BACK_META,
      poseFn: drawBackPose,
      hipsFn: (t) => drawBackHipsAt(t, SKELS),
    },
    {
      name: "stow_back",
      duration: STOW_BACK_META.duration,
      keys: 15,
      loop: STOW_BACK_META.loop,
      meta: STOW_BACK_META,
      poseFn: stowBackPose,
      hipsFn: (t) => stowBackHipsAt(t, SKELS),
    },
  ],
  anims_sword: () => [
    {
      name: "sword_quick",
      duration: SWORD_QUICK_META.duration,
      keys: 43,
      loop: SWORD_QUICK_META.loop,
      meta: SWORD_QUICK_META,
      poseFn: swordQuickPose,
      hipsFn: (t) => swordQuickHipsAt(t, SKELS),
    },
    {
      name: "sword_heavy",
      duration: SWORD_HEAVY_META.duration,
      keys: 51,
      loop: SWORD_HEAVY_META.loop,
      meta: SWORD_HEAVY_META,
      poseFn: swordHeavyPose,
      hipsFn: (t) => swordHeavyHipsAt(t, SKELS),
    },
    {
      name: "sword_spin",
      duration: SWORD_SPIN_META.duration,
      keys: 61,
      loop: SWORD_SPIN_META.loop,
      meta: SWORD_SPIN_META,
      poseFn: swordSpinPose,
      hipsFn: (t) => swordSpinHipsAt(t, SKELS),
    },
    {
      name: "dao_cleave",
      duration: DAO_CLEAVE_META.duration,
      keys: 49,
      loop: DAO_CLEAVE_META.loop,
      meta: DAO_CLEAVE_META,
      poseFn: daoCleavePose,
      hipsFn: (t) => daoCleaveHipsAt(t, SKELS),
    },
    {
      name: "huashan_plum_bloom",
      duration: HUASHAN_PLUM_BLOOM_META.duration,
      keys: 85,
      loop: HUASHAN_PLUM_BLOOM_META.loop,
      meta: HUASHAN_PLUM_BLOOM_META,
      poseFn: huashanPlumBloomPose,
      hipsFn: (t) => huashanPlumBloomHipsAt(t, SKELS),
    },
    {
      name: "wudang_taiji_sword",
      duration: WUDANG_TAIJI_SWORD_META.duration,
      keys: 96,
      loop: WUDANG_TAIJI_SWORD_META.loop,
      meta: WUDANG_TAIJI_SWORD_META,
      poseFn: wudangTaijiSwordPose,
      hipsFn: (t) => wudangTaijiSwordHipsAt(t, SKELS),
    },
    {
      name: "emei_golden_sword",
      duration: EMEI_GOLDEN_SWORD_META.duration,
      keys: 83,
      loop: EMEI_GOLDEN_SWORD_META.loop,
      meta: EMEI_GOLDEN_SWORD_META,
      poseFn: emeiGoldenSwordPose,
      hipsFn: (t) => emeiGoldenSwordHipsAt(t, SKELS),
    },
    {
      name: "diancang_flying_sword",
      duration: DIANCANG_FLYING_SWORD_META.duration,
      keys: 86,
      loop: DIANCANG_FLYING_SWORD_META.loop,
      meta: DIANCANG_FLYING_SWORD_META,
      poseFn: diancangFlyingSwordPose,
      hipsFn: (t) => diancangFlyingSwordHipsAt(t, SKELS),
    },
    {
      name: "kunlun_dragon_sword",
      duration: KUNLUN_DRAGON_SWORD_META.duration,
      keys: 91,
      loop: KUNLUN_DRAGON_SWORD_META.loop,
      meta: KUNLUN_DRAGON_SWORD_META,
      poseFn: kunlunDragonSwordPose,
      hipsFn: (t) => kunlunDragonSwordHipsAt(t, SKELS),
    },
    {
      name: "nokrim_mountain_blade",
      duration: NOKRIM_MOUNTAIN_BLADE_META.duration,
      keys: 93,
      loop: NOKRIM_MOUNTAIN_BLADE_META.loop,
      meta: NOKRIM_MOUNTAIN_BLADE_META,
      poseFn: nokrimMountainBladePose,
      hipsFn: (t) => nokrimMountainBladeHipsAt(t, SKELS),
    },
    {
      name: "qingcheng_net_sword",
      duration: QINGCHENG_NET_SWORD_META.duration,
      keys: 83,
      loop: QINGCHENG_NET_SWORD_META.loop,
      meta: QINGCHENG_NET_SWORD_META,
      poseFn: qingchengNetSwordPose,
      hipsFn: (t) => qingchengNetSwordHipsAt(t, SKELS),
    },
  ],
  anims_staff: () => [
    {
      name: "staff_sweep",
      duration: STAFF_SWEEP_META.duration,
      keys: 49,
      loop: STAFF_SWEEP_META.loop,
      meta: STAFF_SWEEP_META,
      poseFn: staffSweepPose,
      hipsFn: (t) => staffSweepHipsAt(t, SKELS),
    },
    {
      name: "staff_thrust",
      duration: STAFF_THRUST_META.duration,
      keys: 45,
      loop: STAFF_THRUST_META.loop,
      meta: STAFF_THRUST_META,
      poseFn: staffThrustPose,
      hipsFn: (t) => staffThrustHipsAt(t, SKELS),
    },
    {
      name: "gaebang_dog_staff",
      duration: GAEBANG_DOG_STAFF_META.duration,
      keys: 91,
      loop: GAEBANG_DOG_STAFF_META.loop,
      meta: GAEBANG_DOG_STAFF_META,
      poseFn: gaebangDogStaffPose,
      hipsFn: (t) => gaebangDogStaffHipsAt(t, SKELS),
    },
  ],
  anims_hidden: () => [
    {
      name: "hidden_throw",
      duration: HIDDEN_THROW_META.duration,
      keys: 41,
      loop: HIDDEN_THROW_META.loop,
      meta: HIDDEN_THROW_META,
      poseFn: hiddenThrowPose,
      hipsFn: (t) => hiddenThrowHipsAt(t, SKELS),
    },
    {
      name: "hidden_fan",
      duration: HIDDEN_FAN_META.duration,
      keys: 45,
      loop: HIDDEN_FAN_META.loop,
      meta: HIDDEN_FAN_META,
      poseFn: hiddenFanPose,
      hipsFn: (t) => hiddenFanHipsAt(t, SKELS),
    },
    {
      name: "dangga_rain",
      duration: DANGGA_RAIN_META.duration,
      keys: 85,
      loop: DANGGA_RAIN_META.loop,
      meta: DANGGA_RAIN_META,
      poseFn: danggaRainPose,
      hipsFn: (t) => danggaRainHipsAt(t, SKELS),
    },
  ],
  anims_qigong: () => [
    {
      name: "qigong_channel",
      duration: QIGONG_CHANNEL_META.duration,
      keys: 49,
      loop: QIGONG_CHANNEL_META.loop,
      meta: QIGONG_CHANNEL_META,
      poseFn: qigongChannelPose,
      hipsFn: (t) => qigongChannelHipsAt(t, SKELS),
    },
    {
      name: "demon_burst",
      duration: DEMON_BURST_META.duration,
      keys: 47,
      loop: DEMON_BURST_META.loop,
      meta: DEMON_BURST_META,
      poseFn: demonBurstPose,
      hipsFn: (t) => demonBurstHipsAt(t, SKELS),
    },
    {
      name: "cheonma_qigong",
      duration: CHEONMA_QIGONG_META.duration,
      keys: 96,
      loop: CHEONMA_QIGONG_META.loop,
      meta: CHEONMA_QIGONG_META,
      poseFn: cheonmaQigongPose,
      hipsFn: (t) => cheonmaQigongHipsAt(t, SKELS),
    },
    {
      name: "nanman_mango_art",
      duration: NANMAN_MANGO_ART_META.duration,
      keys: 91,
      loop: NANMAN_MANGO_ART_META.loop,
      meta: NANMAN_MANGO_ART_META,
      poseFn: nanmanMangoArtPose,
      hipsFn: (t) => nanmanMangoArtHipsAt(t, SKELS),
    },
  ],
  anims_lightness: () => [
    {
      name: "lightness_dash",
      duration: LIGHTNESS_DASH_META.duration,
      keys: 41,
      loop: LIGHTNESS_DASH_META.loop,
      meta: LIGHTNESS_DASH_META,
      poseFn: lightnessDashPose,
      hipsFn: (t) => lightnessDashHipsAt(t, SKELS),
    },
    {
      name: "lightness_float",
      duration: LIGHTNESS_FLOAT_META.duration,
      keys: 45,
      loop: LIGHTNESS_FLOAT_META.loop,
      meta: LIGHTNESS_FLOAT_META,
      poseFn: lightnessFloatPose,
      hipsFn: (t) => lightnessFloatHipsAt(t, SKELS),
    },
  ],
};

export function buildPack(packName, outDir = join("assets", "models")) {
  const factory = PACK_DEFS[packName];
  if (!factory) throw new Error(`Unknown anim pack: ${packName}`);
  const defs = factory();
  const clips = defs.map((d) => bakeClip(d));
  const clipDefs = Object.fromEntries(defs.map((d) => [d.name, d.meta]));
  const outPath = join(outDir, `${packName}.gltf`);
  const r = writeAnimsGltf(outPath, {
    generator: `ganghohaeng anim-packs.mjs (${packName})`,
    rootName: packName, sceneName: packName,
    skel: makeSkeleton(CANONICAL_JOINTS), clips,
    extras: { pack: packName, clipDefs },
  });
  return { outPath, ...r };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const targets = process.argv.slice(2);
  const names = targets.length ? targets : Object.keys(PACK_DEFS);
  for (const name of names) {
    const r = buildPack(name);
    console.log(`${name}.gltf: ${(r.bytes / 1024).toFixed(1)} KB, clips: ${r.clips.map((c) => `${c.name}(${c.duration}s,${c.keys}k${c.loop ? ",loop" : ""})`).join(" ")}`);
  }
}
