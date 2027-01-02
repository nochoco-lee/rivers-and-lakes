// build-life.mjs — 일상생활(낚시 9종 + 약초채집 3종 = 12종) 애니메이션 팩 생성기.
// 출력: assets/models/anims_life.gltf
// 규격: 기존 anims_*.gltf 와 동일한 공용 24본(mixamorig:*), 정면 +Z, 발 접지 Y=0, scale 트랙 0.
import fs from "node:fs";
import path from "node:path";

const REF_GLTF_PATH = path.resolve("assets/models/anims_sword.gltf");
const OUT_GLTF_PATH = path.resolve("assets/models/anims_life.gltf");

// ============================================================
//  Quaternion & easing helpers (canonical Mixamo 24-bone conventions)
// ============================================================
const QID = [0, 0, 0, 1];
const qNorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qInv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qAxis = (ax, ay, az, rad) => {
  const s = Math.sin(rad / 2);
  return qNorm([ax * s, ay * s, az * s, Math.cos(rad / 2)]);
};
const qX = (r) => qAxis(1, 0, 0, r);
const qY = (r) => qAxis(0, 1, 0, r);
const qZ = (r) => qAxis(0, 0, 1, r);
const qEuler = (rx, ry, rz) => qMul(qMul(qY(ry), qX(rx)), qZ(rz));
const qRot = (q, v) => {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
};
const armYaw = (ry, rx, rz, bend) => ({
  arm: qNorm(qMul(qY(ry), qMul(qX(rx), qZ(rz)))),
  fore: qX(Math.min(-0.08, bend)),
});
const smooth = (u) => u * u * (3 - 2 * u);
const easeKeys = (keys, t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t <= t1) {
      const u = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * smooth(u);
    }
  }
  return keys[keys.length - 1][1];
};
const pulse = (t, center, halfW) => {
  const d = Math.abs(t - center) / halfW;
  if (d >= 1) return 0;
  return 0.5 * (1 + Math.cos(Math.PI * d));
};
const TAU = Math.PI * 2;

// ============================================================
//  Load canonical 24-bone rig directly from anims_sword.gltf
// ============================================================
const refGltf = JSON.parse(fs.readFileSync(REF_GLTF_PATH, "utf8"));
const BONE_NAMES = refGltf.extras.bones.slice();
const BONE_COUNT = BONE_NAMES.length;
const boneIndex = new Map(BONE_NAMES.map((n, i) => [n, i]));
const refNodeByName = new Map(refGltf.nodes.map((n) => [n.name, n]));
const nodeIdxToName = new Map(refGltf.nodes.map((n, i) => [i, n.name]));
const parentMap = new Map();
for (const n of refGltf.nodes) {
  for (const ch of n.children || []) {
    const chName = nodeIdxToName.get(ch);
    if (boneIndex.has(n.name) && boneIndex.has(chName)) parentMap.set(chName, n.name);
  }
}
const BONE_PARENTS = BONE_NAMES.map((n) => parentMap.get(n) || null);
const LOCAL_TRANS = BONE_NAMES.map((n) => (refNodeByName.get(n).translation || [0, 0, 0]).slice());
const CANONICAL_HIPS = LOCAL_TRANS[0].slice();
const P = "mixamorig:";

function fk(pose = {}, hipsDelta = [0, 0, 0]) {
  const worldPos = new Array(BONE_COUNT);
  const worldQuat = new Array(BONE_COUNT);
  for (let i = 0; i < BONE_COUNT; i++) {
    const name = BONE_NAMES[i];
    const parName = BONE_PARENTS[i];
    const q = pose[name] || QID;
    let lt = LOCAL_TRANS[i];
    if (!parName) {
      lt = [lt[0] + hipsDelta[0], lt[1] + hipsDelta[1], lt[2] + hipsDelta[2]];
      worldPos[i] = lt;
      worldQuat[i] = qNorm(q);
    } else {
      const pi = boneIndex.get(parName);
      const r = qRot(worldQuat[pi], lt);
      worldPos[i] = [worldPos[pi][0] + r[0], worldPos[pi][1] + r[1], worldPos[pi][2] + r[2]];
      worldQuat[i] = qNorm(qMul(worldQuat[pi], q));
    }
  }
  return { worldPos, worldQuat };
}

const FOOT_CHECK = [
  "mixamorig:LeftFoot", "mixamorig:RightFoot",
  "mixamorig:LeftToeBase", "mixamorig:RightToeBase",
  "mixamorig:LeftToe_End", "mixamorig:RightToe_End",
].map((n) => boneIndex.get(n));
const REST_MIN_Y = Math.min(...FOOT_CHECK.map((i) => fk({}, [0, 0, 0]).worldPos[i][1]));

function groundedHips(pose, [dx, dz], airLift = 0) {
  const { worldPos } = fk(pose, [dx, 0, dz]);
  const minY = Math.min(...FOOT_CHECK.map((i) => worldPos[i][1]));
  return [CANONICAL_HIPS[0] + dx, CANONICAL_HIPS[1] + (REST_MIN_Y - minY) + airLift, CANONICAL_HIPS[2] + dz];
}

function poseOf(shortMap) {
  const out = {};
  for (const name of BONE_NAMES) out[name] = QID;
  for (const [k, q] of Object.entries(shortMap)) {
    out[k.startsWith(P) ? k : P + k] = qNorm(q);
  }
  return out;
}

function legBlock(hipsQ, st, sq, lg, rearWeight = 0, stepAlt = 0) {
  const hipL = qEuler(
    -0.22 * st - 0.34 * sq - 0.16 * lg + 0.18 * rearWeight - 0.16 * stepAlt,
    0.07 * st,
    0.10 * st
  );
  const hipR = qEuler(
    0.14 * st - 0.28 * sq + 0.16 * lg - 0.22 * rearWeight + 0.16 * stepAlt,
    -0.07 * st,
    -0.10 * st
  );
  const kneeL = qX(Math.max(0, 0.24 * st + 0.52 * sq + 0.16 * lg - 0.08 * rearWeight + 0.12 * stepAlt));
  const kneeR = qX(Math.max(0, 0.16 * st + 0.44 * sq + 0.12 * lg + 0.22 * rearWeight - 0.08 * stepAlt));
  const chain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(chain(hipL, kneeL)), qY(0.06 * st));
  const footR = qMul(qInv(chain(hipR, kneeR)), qEuler(0.03 * lg, -0.06 * st, 0));
  return { hipL, hipR, kneeL, kneeR, footL, footR };
}

function buildFullBody({
  st = 0, sq = 0, lg = 0, rear = 0, stepAlt = 0,
  hipsYaw = 0, hipsPitch = 0, hipsRoll = 0,
  tw = 0, ln = 0, side = 0,
  neckPitch = 0, neckYaw = 0,
  lSh = [0, 0, 0], rSh = [0, 0, 0],
  rArm = [0, 0, 0, -0.3], lArm = [0, 0, 0, -0.3],
  rHand = [0, 0, 0], lHand = [0, 0, 0],
}) {
  const hipsQ = qEuler(hipsPitch + 0.08 * ln + 0.05 * sq, hipsYaw + 0.18 * tw, hipsRoll + 0.04 * side);
  const spineQ = qEuler(0.18 * ln + 0.05 * sq, 0.24 * tw, 0.07 * side);
  const spine1Q = qEuler(0.15 * ln, 0.20 * tw, 0.06 * side);
  const spine2Q = qEuler(0.12 * ln, 0.16 * tw, 0.05 * side);
  const neckQ = qEuler(-0.14 * ln + neckPitch, -0.20 * tw + neckYaw, -0.05 * side);
  const headQ = qEuler(-0.10 * ln + neckPitch * 0.85, -0.16 * tw + neckYaw * 0.85, -0.04 * side);
  const RA = armYaw(rArm[1], rArm[0], rArm[2], rArm[3]);
  const LA = armYaw(lArm[1], lArm[0], lArm[2], lArm[3]);
  const leg = legBlock(hipsQ, st, sq, lg, rear, stepAlt);
  return poseOf({
    Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
    LeftShoulder: qEuler(lSh[0], lSh[1], lSh[2]), RightShoulder: qEuler(rSh[0], rSh[1], rSh[2]),
    LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(lHand[0], lHand[1], lHand[2]),
    RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(rHand[0], rHand[1], rHand[2]),
    LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.04 * st),
    RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.04 * lg),
  });
}

// ============================================================
//  12 Life Content Clips (Fishing 9 + Herb Gathering 3)
// ============================================================
const CLIPS = [
  // ---- A. 낚시 (Fishing 9종) ----

  // 1. fish_cast (찌 던지기, 1.4s, 단타)
  {
    name: "fish_cast",
    meta: {
      role: "life", activity: "fishing", label: "낚시 찌 던지기",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.4,
      loop: false, castAt: 0.72, cancelAfter: 1.25,
    },
    keys: 29,
    poseAt(t) {
      const wind = easeKeys([[0, 0], [0.46, 1], [0.64, 0.96], [0.80, 0], [1.4, 0]], t);
      const whip = pulse(t, 0.72, 0.16);
      const settle = easeKeys([[0, 0], [0.76, 0], [1.05, 1], [1.4, 1]], t);
      return buildFullBody({
        st: 0.75,
        sq: 0.16 * wind + 0.14 * whip + 0.08 * settle,
        lg: 0.25 * whip + 0.12 * settle,
        rear: 0.34 * wind,
        tw: -0.45 * wind + 0.26 * whip,
        ln: -0.26 * wind + 0.28 * whip + 0.06 * settle,
        neckPitch: -0.10 * wind + 0.08 * settle,
        rArm: [-0.85 - 1.55 * wind + 0.10 * whip - 0.05 * settle, 0.14 * wind - 0.06 * whip, -0.18 * wind, -0.58 - 0.55 * wind + 0.32 * whip],
        lArm: [-0.72 - 0.45 * wind + 0.15 * settle, -0.28 + 0.12 * wind, 0.20, -0.78 - 0.24 * wind + 0.14 * settle],
        rHand: [-0.52 * wind + 0.48 * whip + 0.10 * settle, 0, 0],
        lHand: [-0.22 * wind + 0.20 * whip, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = -0.05 * easeKeys([[0, 0], [0.48, 1], [0.78, 0], [1.4, 0]], t) + 0.06 * pulse(t, 0.74, 0.20);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 2. fish_idle (낚싯대 들고 대기, 2.8s, 루프)
  {
    name: "fish_idle",
    meta: {
      role: "life", activity: "fishing", label: "낚싯대 들고 대기",
      weapon: "unarmed", prop: "fishing_rod", duration: 2.8,
      loop: true,
    },
    keys: 57,
    poseAt(t) {
      const p = (t / 2.8) * TAU;
      const br = Math.sin(p);
      const sw = Math.sin(p * 0.5 + 0.3);
      return buildFullBody({
        st: 0.72,
        sq: 0.10 + 0.03 * br,
        tw: 0.04 * sw,
        ln: 0.06 + 0.025 * br,
        neckPitch: 0.10 + 0.03 * Math.sin(p - 0.5),
        neckYaw: 0.06 * Math.sin(p),
        rArm: [-0.90 - 0.04 * br, -0.08, -0.08, -0.62 - 0.03 * br],
        lArm: [-0.82 - 0.03 * br, -0.34, 0.18, -0.82 - 0.03 * br],
        rHand: [0.06 + 0.03 * br, 0, 0],
        lHand: [0.04, 0, 0],
      });
    },
    hipsAt(t) {
      return groundedHips(this.poseAt(t), [0.01 * Math.sin((t / 2.8) * TAU), 0]);
    },
  },

  // 3. fish_bite (입질 반응 / 챔질, 0.6s, 단타)
  {
    name: "fish_bite",
    meta: {
      role: "life", activity: "fishing", label: "입질 반응·챔질",
      weapon: "unarmed", prop: "fishing_rod", duration: 0.6,
      loop: false, biteAt: 0.14, cancelAfter: 0.48,
    },
    keys: 16,
    poseAt(t) {
      const jerk = pulse(t, 0.18, 0.16);
      const brace = easeKeys([[0, 0], [0.16, 1], [0.46, 0.88], [0.6, 0.55]], t);
      return buildFullBody({
        st: 0.88,
        sq: 0.24 * brace,
        rear: 0.36 * brace,
        tw: -0.14 * jerk,
        ln: -0.30 * jerk - 0.14 * brace,
        neckPitch: -0.08 * jerk + 0.06 * brace,
        rArm: [-0.96 - 0.82 * jerk - 0.25 * brace, -0.06, -0.10, -0.68 - 0.36 * jerk],
        lArm: [-0.86 - 0.54 * jerk - 0.18 * brace, -0.32, 0.16, -0.86 - 0.22 * jerk],
        rHand: [-0.36 * jerk - 0.14 * brace, 0, 0],
        lHand: [-0.20 * jerk, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = -0.05 * easeKeys([[0, 0], [0.20, 1], [0.6, 0.4]], t);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 4. fish_reel (낚싯줄 감기며 당기기, 1.2s, 루프)
  {
    name: "fish_reel",
    meta: {
      role: "life", activity: "fishing", label: "낚싯줄 감기며 당기기",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.2,
      loop: true,
    },
    keys: 25,
    poseAt(t) {
      const p = (t / 1.2) * TAU * 2; // 2회 릴 크랭킹
      const tug = Math.sin(p);
      const crankX = Math.cos(p);
      const crankY = Math.sin(p);
      return buildFullBody({
        st: 0.90,
        sq: 0.22 + 0.05 * tug,
        rear: 0.32 + 0.08 * tug,
        tw: -0.10 + 0.07 * crankX,
        ln: -0.18 - 0.06 * tug,
        neckPitch: 0.08,
        // 오른손: 낚싯대 고정 + 미세한 당김 반동
        rArm: [-1.18 - 0.10 * tug, -0.10, -0.12, -0.78 - 0.08 * tug],
        // 왼손: 릴 손잡이를 앞쪽에서 원운동으로 감는 동작
        lArm: [-0.88 + 0.16 * crankY, -0.34 + 0.14 * crankX, 0.16 + 0.08 * crankX, -1.08 + 0.26 * crankY],
        rHand: [-0.14 - 0.08 * tug, 0, 0],
        lHand: [0.18 * crankX, 0, 0.12 * crankY],
      });
    },
    hipsAt(t) {
      const dz = -0.04 - 0.015 * Math.sin((t / 1.2) * TAU * 2);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 5. fish_slack (낚싯줄 조금 풀기, 1.2s, 루프)
  {
    name: "fish_slack",
    meta: {
      role: "life", activity: "fishing", label: "낚싯줄 조금 풀기",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.2,
      loop: true,
    },
    keys: 25,
    poseAt(t) {
      const p = (t / 1.2) * TAU;
      const ease = Math.sin(p);
      return buildFullBody({
        st: 0.78,
        sq: 0.14 - 0.04 * ease,
        lg: 0.12 + 0.08 * ease,
        tw: 0.06 + 0.05 * ease,
        ln: 0.18 + 0.08 * ease,
        neckPitch: 0.12,
        rArm: [-0.74 + 0.08 * ease, -0.08, -0.08, -0.44 + 0.10 * ease],
        lArm: [-0.76 - 0.12 * ease, -0.26, 0.18, -0.68 - 0.18 * ease],
        rHand: [0.18 + 0.08 * ease, 0, 0],
        lHand: [0.10 - 0.12 * ease, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = 0.03 + 0.02 * Math.sin((t / 1.2) * TAU);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 6. fish_catch (낚시 낚아올리기, 1.6s, 단타)
  {
    name: "fish_catch",
    meta: {
      role: "life", activity: "fishing", label: "낚시 낚아올리기",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.6,
      loop: false, swapAt: 1.05, cancelAfter: 1.45,
    },
    keys: 33,
    poseAt(t) {
      const heave = easeKeys([[0, 0], [0.22, 0.35], [0.58, 1], [0.95, 0.85], [1.6, 0.1]], t);
      const grab = easeKeys([[0, 0], [0.85, 0], [1.10, 1], [1.6, 0.88]], t);
      return buildFullBody({
        st: 0.82,
        sq: 0.22 * (1 - grab * 0.65),
        rear: 0.28 * heave,
        tw: -0.18 * heave,
        ln: -0.28 * heave + 0.06 * grab,
        neckPitch: -0.22 * heave + 0.06 * grab,
        rArm: [-1.05 - 1.25 * heave + 0.08 * grab, -0.08, -0.12, -0.62 - 0.42 * heave + 0.12 * grab],
        lArm: [-0.95 - 0.72 * heave + 0.04 * grab, -0.32 + 0.06 * grab, 0.18, -0.82 - 0.22 * heave - 0.16 * grab],
        rHand: [-0.42 * heave, 0, 0],
        lHand: [-0.14 * heave + 0.18 * grab, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = -0.04 * easeKeys([[0, 0], [0.55, 1], [1.25, 0], [1.6, 0]], t);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 7. fish_hold (낚은 물고기 들고 있기, 2.2s, 루프)
  {
    name: "fish_hold",
    meta: {
      role: "life", activity: "fishing", label: "낚은 물고기 들고 있기",
      weapon: "unarmed", prop: "caught_fish", duration: 2.2,
      loop: true,
    },
    keys: 45,
    poseAt(t) {
      const p = (t / 2.2) * TAU;
      const br = Math.sin(p);
      return buildFullBody({
        st: 0.42,
        sq: 0.04,
        tw: 0.05 * Math.sin(p * 0.5),
        ln: -0.06 - 0.03 * br,
        neckPitch: -0.04 + 0.03 * br,
        neckYaw: 0.06 * Math.sin(p),
        // 양손으로 가슴~얼굴 높이 앞쪽에 물고기를 자랑스레 들어 올린 자세
        rArm: [-1.28 - 0.06 * br, 0.24, -0.10, -0.92 - 0.05 * br],
        lArm: [-1.22 - 0.06 * br, -0.24, 0.10, -0.96 - 0.05 * br],
        rHand: [-0.12, 0, -0.18],
        lHand: [-0.12, 0, 0.18],
      });
    },
    hipsAt(t) {
      return groundedHips(this.poseAt(t), [0, 0]);
    },
  },

  // 8. fish_fail_snap (줄 끊겨서 실패, 1.5s, 단타)
  {
    name: "fish_fail_snap",
    meta: {
      role: "life", activity: "fishing", label: "낚시 줄 끊김 실패",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.5,
      loop: false, failAt: 0.32, cancelAfter: 1.32,
    },
    keys: 31,
    poseAt(t) {
      // 줄이 뚝 끊어지며 장력이 풀려 뒤로 크게 젖혀지는 반동 → 허탈하게 숙여 낚싯대 확인
      const recoil = pulse(t, 0.34, 0.20);
      const slump = easeKeys([[0, 0], [0.55, 0], [0.95, 1], [1.5, 0.92]], t);
      return buildFullBody({
        st: 0.85,
        sq: 0.22 * recoil + 0.10 * slump,
        rear: 0.56 * recoil,
        tw: -0.22 * recoil,
        ln: -0.52 * recoil + 0.26 * slump,
        neckPitch: -0.24 * recoil + 0.34 * slump,
        neckYaw: 0.18 * Math.sin(t * 7) * slump * (1 - clamp01((t - 1.0) / 0.5)),
        rArm: [-1.18 - 0.88 * recoil + 0.58 * slump, -0.14 * recoil, -0.24 * recoil, -0.78 - 0.42 * recoil + 0.36 * slump],
        lArm: [-0.95 - 0.72 * recoil + 0.52 * slump, -0.22 + 0.34 * recoil, 0.38 * recoil, -0.92 - 0.22 * recoil + 0.40 * slump],
        rHand: [-0.40 * recoil + 0.25 * slump, 0, 0],
        lHand: [0.18 * slump, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = -0.14 * easeKeys([[0, 0], [0.34, 1], [0.85, 0.55], [1.5, 0.35]], t);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // 9. fish_fail_miss (다 낚아 올렸는데 놓치기, 1.6s, 단타)
  {
    name: "fish_fail_miss",
    meta: {
      role: "life", activity: "fishing", label: "낚시 놓침 실패",
      weapon: "unarmed", prop: "fishing_rod", duration: 1.6,
      loop: false, failAt: 0.62, cancelAfter: 1.42,
    },
    keys: 33,
    poseAt(t) {
      const heave = pulse(t, 0.30, 0.24);
      const lunge = pulse(t, 0.66, 0.24); // 눈앞에서 놓쳐 왼손으로 허공을 낚아채려 돌진
      const sigh = easeKeys([[0, 0], [0.82, 0], [1.18, 1], [1.6, 0.90]], t);
      return buildFullBody({
        st: 0.80,
        sq: 0.26 * lunge + 0.08 * sigh,
        lg: 0.48 * lunge,
        tw: 0.28 * lunge - 0.06 * heave,
        ln: -0.22 * heave + 0.44 * lunge + 0.22 * sigh,
        neckPitch: -0.16 * heave + 0.28 * lunge + 0.32 * sigh,
        neckYaw: 0.22 * Math.sin(t * 9) * pulse(t, 1.18, 0.32),
        rArm: [-1.15 - 0.95 * heave + 0.26 * lunge + 0.48 * sigh, -0.10, -0.12, -0.70 - 0.30 * heave + 0.26 * sigh],
        lArm: [-0.90 - 0.55 * heave - 0.92 * lunge + 0.55 * sigh, -0.22 + 0.20 * lunge, 0.16, -0.82 + 0.64 * lunge + 0.22 * sigh],
        rHand: [0.22 * sigh, 0, 0],
        lHand: [0.36 * lunge, 0, 0],
      });
    },
    hipsAt(t) {
      const dz = 0.14 * pulse(t, 0.68, 0.30);
      return groundedHips(this.poseAt(t), [0, dz]);
    },
  },

  // ---- B. 약초채집 (Herb Gathering 3종) ----

  // 10. herb_search (허리 숙여 뒤지기, 1.8s, 루프)
  {
    name: "herb_search",
    meta: {
      role: "life", activity: "herbalism", label: "약초 허리숙여 뒤지기",
      weapon: "unarmed", prop: null, duration: 1.8,
      loop: true,
    },
    keys: 37,
    poseAt(t) {
      const p = (t / 1.8) * TAU;
      const sweep = Math.sin(p);
      const bob = Math.sin(p * 2);
      return buildFullBody({
        st: 0.68,
        sq: 0.88 + 0.08 * bob,
        tw: 0.18 * sweep,
        ln: 0.95 + 0.08 * bob,
        neckPitch: 0.42,
        neckYaw: 0.16 * sweep,
        rArm: [-1.15 + 0.12 * bob, -0.14 + 0.24 * sweep, -0.18, -0.42 + 0.18 * bob],
        lArm: [-1.15 - 0.12 * bob, 0.14 + 0.24 * sweep, 0.18, -0.42 - 0.18 * bob],
        rHand: [0.24, 0, -0.22 * sweep],
        lHand: [0.24, 0, 0.22 * sweep],
      });
    },
    hipsAt(t) {
      return groundedHips(this.poseAt(t), [0, 0.04]);
    },
  },

  // 11. herb_pull (약초 뽑으며 몸 일으키기, 1.6s, 단타)
  {
    name: "herb_pull",
    meta: {
      role: "life", activity: "herbalism", label: "약초 뽑으며 일어서기",
      weapon: "unarmed", prop: "herb_bundle", duration: 1.6,
      loop: false, swapAt: 0.52, cancelAfter: 1.45,
    },
    keys: 33,
    poseAt(t) {
      const crouch = easeKeys([[0, 1], [0.34, 1], [0.56, 0.45], [0.95, 0], [1.6, 0]], t);
      const tug = pulse(t, 0.34, 0.16);
      const inspect = pulse(t, 1.02, 0.28);
      const pocket = easeKeys([[0, 0], [1.14, 0], [1.42, 1], [1.6, 0.65]], t);
      return buildFullBody({
        st: 0.68 * crouch + 0.25 * (1 - crouch),
        sq: 0.88 * crouch + 0.14 * tug,
        tw: 0.06 * tug - 0.16 * pocket,
        ln: 0.94 * crouch - 0.18 * tug - 0.04 * inspect + 0.06 * pocket,
        neckPitch: 0.40 * crouch + 0.06 * inspect + 0.14 * pocket,
        rArm: [-1.18 * crouch + 0.32 * tug - 1.05 * inspect - 0.52 * pocket, -0.10 + 0.28 * pocket, -0.12, -0.38 - 0.52 * tug - 0.92 * inspect - 0.88 * pocket],
        lArm: [-1.12 * crouch + 0.28 * tug - 0.58 * inspect - 0.26 * pocket, 0.12 - 0.16 * inspect, 0.12, -0.40 - 0.46 * tug - 0.66 * inspect - 0.42 * pocket],
        rHand: [-0.24 * tug + 0.18 * inspect, 0, -0.18 * pocket],
        lHand: [-0.18 * tug, 0, 0],
      });
    },
    hipsAt(t) {
      return groundedHips(this.poseAt(t), [0, 0.04 * easeKeys([[0, 1], [0.7, 0], [1.6, 0]], t)]);
    },
  },

  // 12. herb_fail (약초 채집 실패/털며 일어서기, 1.3s, 단타)
  {
    name: "herb_fail",
    meta: {
      role: "life", activity: "herbalism", label: "약초 채집 실패",
      weapon: "unarmed", prop: null, duration: 1.3,
      loop: false, failAt: 0.45, cancelAfter: 1.15,
    },
    keys: 27,
    poseAt(t) {
      const crouch = easeKeys([[0, 1], [0.32, 1], [0.55, 0.38], [0.85, 0], [1.3, 0]], t);
      const slip = pulse(t, 0.46, 0.16);
      const dust = pulse(t, 0.98, 0.26);
      const shake = Math.sin(t * 14) * dust;
      return buildFullBody({
        st: 0.62 * crouch + 0.28 * (1 - crouch),
        sq: 0.84 * crouch + 0.18 * slip,
        rear: 0.24 * slip,
        ln: 0.88 * crouch - 0.26 * slip + 0.10 * dust,
        neckPitch: 0.36 * crouch + 0.22 * dust,
        neckYaw: 0.22 * Math.sin(t * 10) * pulse(t, 0.98, 0.30),
        rArm: [-1.14 * crouch - 0.35 * slip - 0.68 * dust, -0.10 + 0.18 * shake, -0.16 * slip, -0.40 - 0.45 * slip - 0.88 * dust],
        lArm: [-1.14 * crouch - 0.35 * slip - 0.68 * dust, 0.10 + 0.18 * shake, 0.16 * slip, -0.40 - 0.45 * slip - 0.88 * dust],
        rHand: [0.24 * dust, 0, -0.25 * shake],
        lHand: [0.24 * dust, 0, 0.25 * shake],
      });
    },
    hipsAt(t) {
      return groundedHips(this.poseAt(t), [0, -0.04 * pulse(t, 0.46, 0.20)]);
    },
  },
];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

// ============================================================
//  glTF 2.0 binary packer (exact match to build-wave3.mjs)
// ============================================================
const chunks = [];
const bufferViews = [];
const accessors = [];
let byteOffset = 0;

function pushFloatAccessor(typed, type, comps) {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  const bv = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length });
  chunks.push(buf);
  if (pad) chunks.push(Buffer.alloc(pad));
  byteOffset += buf.length + pad;
  const acc = { bufferView: bv, componentType: 5126, count: typed.length / comps, type };
  if (comps === 1) {
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < typed.length; i++) {
      if (typed[i] < mn) mn = typed[i];
      if (typed[i] > mx) mx = typed[i];
    }
    acc.min = [mn];
    acc.max = [mx];
  }
  const idx = accessors.length;
  accessors.push(acc);
  return idx;
}

const rootName = "anims_life";
const nodes = [{ name: rootName, children: [1] }];
for (let i = 0; i < BONE_COUNT; i++) {
  const src = refNodeByName.get(BONE_NAMES[i]);
  const node = { name: src.name, translation: src.translation.slice() };
  if (src.children && src.children.length) node.children = src.children.slice();
  nodes.push(node);
}

const animations = [];
const clipSummaries = [];
const clipDefs = {};

for (const def of CLIPS) {
  const dur = def.meta.duration;
  const nKeys = def.keys;
  const times = new Float32Array(nKeys);
  const rotTracks = Array.from({ length: BONE_COUNT }, () => new Float32Array(nKeys * 4));
  const hipsTrans = new Float32Array(nKeys * 3);

  let maxQuatDev = 0;
  let minFootY = Infinity;
  let maxHy = -Infinity;
  let minHy = Infinity;

  for (let k = 0; k < nKeys; k++) {
    const t = k === nKeys - 1 ? dur : (dur * k) / (nKeys - 1);
    times[k] = t;
    const pose = def.poseAt(t);
    const hips = def.hipsAt(t);
    hipsTrans[k * 3] = hips[0];
    hipsTrans[k * 3 + 1] = hips[1];
    hipsTrans[k * 3 + 2] = hips[2];
    if (hips[1] > maxHy) maxHy = hips[1];
    if (hips[1] < minHy) minHy = hips[1];

    const hipsDelta = [hips[0] - CANONICAL_HIPS[0], hips[1] - CANONICAL_HIPS[1], hips[2] - CANONICAL_HIPS[2]];
    const { worldPos } = fk(pose, hipsDelta);
    for (const fi of FOOT_CHECK) {
      if (worldPos[fi][1] < minFootY) minFootY = worldPos[fi][1];
    }
    for (let b = 0; b < BONE_COUNT; b++) {
      let q = qNorm(pose[BONE_NAMES[b]] || QID);
      if (k > 0) {
        const o = (k - 1) * 4;
        const dot = rotTracks[b][o] * q[0] + rotTracks[b][o + 1] * q[1] + rotTracks[b][o + 2] * q[2] + rotTracks[b][o + 3] * q[3];
        if (dot < 0) q = [-q[0], -q[1], -q[2], -q[3]];
      }
      const dev = Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1);
      if (dev > maxQuatDev) maxQuatDev = dev;
      rotTracks[b].set(q, k * 4);
    }
  }

  const timeAcc = pushFloatAccessor(times, "SCALAR", 1);
  const samplers = [];
  const channels = [];
  for (let b = 0; b < BONE_COUNT; b++) {
    const outAcc = pushFloatAccessor(rotTracks[b], "VEC4", 4);
    samplers.push({ input: timeAcc, output: outAcc, interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node: b + 1, path: "rotation" } });
  }
  const hipsOutAcc = pushFloatAccessor(hipsTrans, "VEC3", 3);
  samplers.push({ input: timeAcc, output: hipsOutAcc, interpolation: "LINEAR" });
  channels.push({ sampler: samplers.length - 1, target: { node: 1, path: "translation" } });

  animations.push({ name: def.name, samplers, channels });
  clipSummaries.push({ name: def.name, duration: dur, loop: !!def.meta.loop, keys: nKeys, channels: channels.length });
  clipDefs[def.name] = def.meta;

  console.log(
    `${def.name.padEnd(18)} ${dur.toFixed(1)}s ${def.meta.loop ? "loop " : "once "} ` +
    `${def.meta.activity.padEnd(10)} minFy=${minFootY.toFixed(3)} hipsY=[${minHy.toFixed(2)},${maxHy.toFixed(2)}] quat=${maxQuatDev.toExponential(1)}`
  );
}

const bin = Buffer.concat(chunks);
const gltf = {
  asset: { version: "2.0", generator: "ganghohaeng build-life.mjs (anims_life)" },
  scene: 0,
  scenes: [{ name: rootName, nodes: [0] }],
  nodes,
  buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  bufferViews,
  accessors,
  animations,
  extras: {
    canonicalHips: CANONICAL_HIPS,
    bones: BONE_NAMES,
    clips: clipSummaries,
    pack: rootName,
    clipDefs,
  },
};

fs.mkdirSync(path.dirname(OUT_GLTF_PATH), { recursive: true });
fs.writeFileSync(OUT_GLTF_PATH, JSON.stringify(gltf));
const sizeKB = (fs.statSync(OUT_GLTF_PATH).size / 1024).toFixed(1);
console.log(`\nWrote ${OUT_GLTF_PATH}: ${sizeKB} KB, ${animations.length} clips, 0 scale tracks`);
