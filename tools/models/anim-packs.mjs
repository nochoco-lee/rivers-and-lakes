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
