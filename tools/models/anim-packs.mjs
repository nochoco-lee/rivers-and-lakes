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
