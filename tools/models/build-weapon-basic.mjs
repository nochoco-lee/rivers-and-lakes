import fs from "node:fs";
import path from "node:path";

const REF_GLTF_PATH = path.resolve("assets/models/anims_sword.gltf");
const OUT_GLTF_PATH = path.resolve("assets/models/anims_weapon_basic.gltf");

// ============================================================
//  Quaternion & math helpers (matches tools/models/skeleton.mjs)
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
// XYZ Euler order matching skeleton.mjs qEuler(rx, ry, rz)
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
  fore: qX(bend),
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
    if (boneIndex.has(n.name) && boneIndex.has(chName)) {
      parentMap.set(chName, n.name);
    }
  }
}
const BONE_PARENTS = BONE_NAMES.map((n) => parentMap.get(n) || null);
const LOCAL_TRANS = BONE_NAMES.map((n) => (refNodeByName.get(n).translation || [0, 0, 0]).slice());
const CANONICAL_HIPS = LOCAL_TRANS[0].slice();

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
  "mixamorig:LeftFoot",
  "mixamorig:RightFoot",
  "mixamorig:LeftToeBase",
  "mixamorig:RightToeBase",
  "mixamorig:LeftToe_End",
  "mixamorig:RightToe_End",
].map((n) => boneIndex.get(n));

// Ground baseline from rest pose (so Y=0 matches existing packs exactly)
const restWorld = fk({}, [0, 0, 0]).worldPos;
const REST_MIN_Y = Math.min(...FOOT_CHECK.map((i) => restWorld[i][1]));

function groundedHips(pose, [dx, dz]) {
  const { worldPos } = fk(pose, [dx, 0, dz]);
  const minY = Math.min(...FOOT_CHECK.map((i) => worldPos[i][1]));
  return [CANONICAL_HIPS[0] + dx, CANONICAL_HIPS[1] + (REST_MIN_Y - minY), CANONICAL_HIPS[2] + dz];
}

const P = "mixamorig:";
function poseOf(shortMap) {
  const out = {};
  for (const name of BONE_NAMES) out[name] = QID;
  for (const [k, q] of Object.entries(shortMap)) {
    const full = k.startsWith(P) ? k : P + k;
    out[full] = qNorm(q);
  }
  return out;
}

function legBlock(hipsQ, st, sq, lg, rearWeight = 0) {
  const hipL = qEuler(-0.24 * st - 0.22 * sq - 0.16 * lg + 0.18 * rearWeight, 0.06 * st, 0.11 * st);
  const hipR = qEuler(0.14 * st - 0.16 * sq + 0.14 * lg - 0.22 * rearWeight, -0.06 * st, -0.11 * st);
  const kneeL = qX(0.30 * st + 0.34 * sq + 0.18 * lg - 0.12 * rearWeight);
  const kneeR = qX(0.18 * st + 0.28 * sq + 0.12 * lg + 0.26 * rearWeight);
  const chain = (upQ, legQ) => qMul(qMul(hipsQ, upQ), legQ);
  const footL = qMul(qInv(chain(hipL, kneeL)), qY(0.10 * st));
  const footR = qMul(qInv(chain(hipR, kneeR)), qEuler(0.04 * lg, -0.10 * st, 0));
  return { hipL, hipR, kneeL, kneeR, footL, footR };
}

// ============================================================
//  11 single-hit weapon basic attack clip definitions
// ============================================================
const CLIPS = [
  // ---- SWORD (3) ----
  {
    name: "sword_basic_1",
    meta: {
      role: "basic",
      weapon: "sword",
      duration: 0.48,
      loop: false,
      cancelAfter: 0.36,
      hitT: 0.22,
      hits: [{ t: 0.22, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.14 }],
    },
    keys: 19,
    poseAt(t) {
      // 우상→좌하 빠른 사선 베기
      const st = easeKeys([[0, 0], [0.10, 0.85], [0.34, 0.80], [0.46, 0], [0.48, 0]], t);
      const swX = easeKeys([[0, 0], [0.11, -0.82], [0.22, 0.84], [0.34, 0.62], [0.46, 0], [0.48, 0]], t);
      const swY = easeKeys([[0, 0], [0.11, 0.90], [0.22, -0.46], [0.34, -0.32], [0.46, 0], [0.48, 0]], t);
      const tw = easeKeys([[0, 0], [0.11, -0.42], [0.22, 0.46], [0.34, 0.30], [0.46, 0], [0.48, 0]], t);
      const ln = easeKeys([[0, 0], [0.11, -0.12], [0.22, 0.26], [0.34, 0.14], [0.46, 0], [0.48, 0]], t);
      const lg = easeKeys([[0, 0], [0.11, 0.10], [0.22, 0.52], [0.34, 0.30], [0.46, 0], [0.48, 0]], t);
      const cyUp = Math.max(0, swY), cyDn = Math.max(0, -swY);

      const hipsQ = qEuler(0.05 * ln, 0.24 * tw, 0);
      const spineQ = qEuler(0.10 * ln, 0.28 * tw, -0.05 * swX);
      const spine1Q = qEuler(0.08 * ln, 0.22 * tw, -0.03 * swX);
      const spine2Q = qEuler(0.06 * ln, 0.16 * tw, 0);
      const neckQ = qEuler(-0.08 * ln, -0.26 * tw, 0);
      const headQ = qEuler(-0.06 * ln, -0.22 * tw, 0);

      const rArmX = -0.22 * st - 1.10 * Math.abs(swX) - 1.02 * cyUp + 0.24 * cyDn;
      const rArmY = 0.72 * swX;
      const rArmZ = -0.14 * st + 0.18 * swX - 0.16 * Math.max(0, -swX);
      const rBend = -0.44 * st + 0.18 * Math.abs(swX) - 0.18 * cyUp + 0.16 * cyDn;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.26 * st + 0.24 * swX, 0.14 * st - 0.26 * Math.abs(swX), 0.42 * st, -0.56 * st);
      const leg = legBlock(hipsQ, st, 0.20 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(-0.10 * st), RightShoulder: qY(-0.14 * swX),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.14 * st, 0, 0.10 * st),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.20 * cyUp + 0.22 * cyDn, 0, 0.16 * swX),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.05 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.05 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.11, 0.10], [0.22, 0.52], [0.34, 0.30], [0.46, 0], [0.48, 0]], t);
      const tw = easeKeys([[0, 0], [0.11, -0.42], [0.22, 0.46], [0.34, 0.30], [0.46, 0], [0.48, 0]], t);
      return groundedHips(this.poseAt(t), [0.025 * tw, 0.14 * lg]);
    },
  },
  {
    name: "sword_basic_2",
    meta: {
      role: "basic",
      weapon: "sword",
      duration: 0.48,
      loop: false,
      cancelAfter: 0.36,
      hitT: 0.22,
      hits: [{ t: 0.22, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.14 }],
    },
    keys: 19,
    poseAt(t) {
      // 좌→우 날렵한 횡베기 (역수 연결)
      const st = easeKeys([[0, 0], [0.10, 0.85], [0.34, 0.80], [0.46, 0], [0.48, 0]], t);
      const swX = easeKeys([[0, 0], [0.11, 0.84], [0.22, -0.92], [0.34, -0.62], [0.46, 0], [0.48, 0]], t);
      const tw = easeKeys([[0, 0], [0.11, 0.42], [0.22, -0.48], [0.34, -0.32], [0.46, 0], [0.48, 0]], t);
      const ln = easeKeys([[0, 0], [0.22, 0.16], [0.34, 0.10], [0.46, 0], [0.48, 0]], t);
      const lg = easeKeys([[0, 0], [0.11, 0.12], [0.22, 0.48], [0.34, 0.28], [0.46, 0], [0.48, 0]], t);

      const hipsQ = qEuler(0.04 * ln, 0.24 * tw, 0);
      const spineQ = qEuler(0.08 * ln, 0.28 * tw, -0.05 * swX);
      const spine1Q = qEuler(0.06 * ln, 0.24 * tw, -0.03 * swX);
      const spine2Q = qEuler(0.05 * ln, 0.18 * tw, 0);
      const neckQ = qEuler(-0.06 * ln, -0.28 * tw, 0);
      const headQ = qEuler(-0.05 * ln, -0.24 * tw, 0);

      const rArmX = -0.22 * st - 1.18 * Math.abs(swX);
      const rArmY = 0.76 * swX;
      const rArmZ = -0.14 * st + 0.18 * swX - 0.18 * Math.max(0, -swX);
      const rBend = -0.42 * st + 0.20 * Math.abs(swX);
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.24 * st + 0.28 * swX, 0.12 * st - 0.28 * Math.abs(swX), 0.44 * st, -0.58 * st);
      const leg = legBlock(hipsQ, st, 0.18 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(-0.08 * st + 0.08 * swX), RightShoulder: qY(-0.16 * swX),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.14 * st, 0, 0.10 * st),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.06 * st, 0, 0.20 * swX),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.05 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.05 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.11, 0.12], [0.22, 0.48], [0.34, 0.28], [0.46, 0], [0.48, 0]], t);
      const tw = easeKeys([[0, 0], [0.11, 0.42], [0.22, -0.48], [0.34, -0.32], [0.46, 0], [0.48, 0]], t);
      return groundedHips(this.poseAt(t), [0.025 * tw, 0.13 * lg]);
    },
  },
  {
    name: "sword_basic_3",
    meta: {
      role: "basic",
      weapon: "sword",
      duration: 0.52,
      loop: false,
      cancelAfter: 0.40,
      hitT: 0.24,
      hits: [{ t: 0.24, dmgRatio: 1.0, sfx: "hit", stagger: 0.20 }],
    },
    keys: 21,
    poseAt(t) {
      // 반보 내디디며 정면(+Z) 직선 찌르기
      const st = easeKeys([[0, 0], [0.10, 0.86], [0.38, 0.82], [0.50, 0], [0.52, 0]], t);
      const th = easeKeys([[0, 0], [0.11, -0.48], [0.24, 1.12], [0.36, 0.68], [0.50, 0], [0.52, 0]], t);
      const thOut = Math.max(0, th), thBack = Math.max(0, -th);
      const tw = easeKeys([[0, 0], [0.11, -0.36], [0.24, 0.36], [0.38, 0.22], [0.50, 0], [0.52, 0]], t);
      const ln = easeKeys([[0, 0], [0.11, -0.06], [0.24, 0.28], [0.38, 0.14], [0.50, 0], [0.52, 0]], t);
      const lg = easeKeys([[0, 0], [0.11, 0.06], [0.24, 0.84], [0.38, 0.46], [0.50, 0], [0.52, 0]], t);

      const hipsQ = qEuler(0.05 * ln, 0.22 * tw, 0);
      const spineQ = qEuler(0.12 * ln, 0.26 * tw, 0);
      const spine1Q = qEuler(0.08 * ln, 0.20 * tw, 0);
      const spine2Q = qEuler(0.06 * ln, 0.14 * tw, 0);
      const neckQ = qEuler(-0.10 * ln, -0.26 * tw, 0);
      const headQ = qEuler(-0.08 * ln, -0.22 * tw, 0);

      const rArmX = -0.20 * st - 1.08 * thOut + 0.38 * thBack;
      const rArmY = -0.10 * thOut - 0.26 * thBack;
      const rArmZ = -0.14 * st + 0.10 * thOut;
      const rBend = -0.44 * st + 0.44 * thOut - 0.56 * thBack;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.24 * st - 0.22 * thOut, 0.24 * st + 0.26 * thOut, 0.44 * st + 0.14 * thOut, -0.58 * st);
      const leg = legBlock(hipsQ, st, 0.24 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(-0.10 * st), RightShoulder: qY(-0.16 * thBack + 0.22 * thOut),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.16 * st, 0, 0.12 * st),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.34 * thOut, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.05 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.05 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.11, 0.06], [0.24, 0.84], [0.38, 0.46], [0.50, 0], [0.52, 0]], t);
      return groundedHips(this.poseAt(t), [0, 0.22 * lg]);
    },
  },

  // ---- DAO (3) ----
  {
    name: "dao_basic_1",
    meta: {
      role: "basic",
      weapon: "dao",
      duration: 0.52,
      loop: false,
      cancelAfter: 0.40,
      hitT: 0.24,
      hits: [{ t: 0.24, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.20 }],
    },
    keys: 21,
    poseAt(t) {
      // 허리 비틀어 우→좌 묵직한 수평 베기
      const st = easeKeys([[0, 0], [0.12, 0.88], [0.38, 0.82], [0.50, 0], [0.52, 0]], t);
      const swX = easeKeys([[0, 0], [0.13, -0.92], [0.24, 0.96], [0.38, 0.68], [0.50, 0], [0.52, 0]], t);
      const tw = easeKeys([[0, 0], [0.13, -0.52], [0.24, 0.56], [0.38, 0.36], [0.50, 0], [0.52, 0]], t);
      const ln = easeKeys([[0, 0], [0.13, 0.08], [0.24, 0.24], [0.38, 0.14], [0.50, 0], [0.52, 0]], t);
      const lg = easeKeys([[0, 0], [0.13, 0.10], [0.24, 0.58], [0.38, 0.34], [0.50, 0], [0.52, 0]], t);

      const hipsQ = qEuler(0.06 * ln, 0.30 * tw, 0);
      const spineQ = qEuler(0.14 * ln, 0.34 * tw, -0.06 * swX);
      const spine1Q = qEuler(0.10 * ln, 0.28 * tw, -0.04 * swX);
      const spine2Q = qEuler(0.06 * ln, 0.20 * tw, 0);
      const neckQ = qEuler(-0.08 * ln, -0.34 * tw, 0);
      const headQ = qEuler(-0.06 * ln, -0.30 * tw, 0);

      const rArmX = -0.22 * st - 1.18 * Math.abs(swX);
      const rArmY = 0.78 * swX;
      const rArmZ = -0.16 * st + 0.18 * swX - 0.18 * Math.max(0, -swX);
      const rBend = -0.44 * st + 0.22 * Math.abs(swX);
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.30 * st - 0.18 * tw, 0.22 * st, 0.52 * st, -0.58 * st);
      const leg = legBlock(hipsQ, st, 0.30 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(-0.12 * st), RightShoulder: qY(-0.16 * swX),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0, 0.10 * st),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.10 * st, 0, 0.18 * swX),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.06 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.06 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.13, 0.10], [0.24, 0.58], [0.38, 0.34], [0.50, 0], [0.52, 0]], t);
      const tw = easeKeys([[0, 0], [0.13, -0.52], [0.24, 0.56], [0.38, 0.36], [0.50, 0], [0.52, 0]], t);
      return groundedHips(this.poseAt(t), [0.03 * tw, 0.16 * lg]);
    },
  },
  {
    name: "dao_basic_2",
    meta: {
      role: "basic",
      weapon: "dao",
      duration: 0.50,
      loop: false,
      cancelAfter: 0.38,
      hitT: 0.23,
      hits: [{ t: 0.23, dmgRatio: 1.0, sfx: "hit", stagger: 0.20 }],
    },
    keys: 21,
    poseAt(t) {
      // 좌하→우상 거친 올려베기
      const st = easeKeys([[0, 0], [0.11, 0.88], [0.36, 0.82], [0.48, 0], [0.50, 0]], t);
      const swX = easeKeys([[0, 0], [0.12, 0.78], [0.23, -0.78], [0.36, -0.54], [0.48, 0], [0.50, 0]], t);
      const swY = easeKeys([[0, 0], [0.12, -0.52], [0.23, 1.02], [0.36, 0.64], [0.48, 0], [0.50, 0]], t);
      const tw = easeKeys([[0, 0], [0.12, 0.44], [0.23, -0.46], [0.36, -0.28], [0.48, 0], [0.50, 0]], t);
      const ln = easeKeys([[0, 0], [0.12, 0.26], [0.23, -0.18], [0.36, -0.06], [0.48, 0], [0.50, 0]], t);
      const lg = easeKeys([[0, 0], [0.12, 0.10], [0.23, 0.52], [0.36, 0.30], [0.48, 0], [0.50, 0]], t);
      const upOut = Math.max(0, swY), upDn = Math.max(0, -swY);

      const hipsQ = qEuler(0.06 * ln, 0.28 * tw, 0);
      const spineQ = qEuler(0.14 * ln, 0.30 * tw, -0.06 * swX);
      const spine1Q = qEuler(0.10 * ln, 0.24 * tw, -0.04 * swX);
      const spine2Q = qEuler(0.06 * ln, 0.18 * tw, 0);
      const neckQ = qEuler(-0.08 * ln, -0.30 * tw, 0);
      const headQ = qEuler(-0.06 * ln, -0.26 * tw, 0);

      const rArmX = -0.22 * st - 0.96 * Math.abs(swX) - 1.32 * upOut + 0.32 * upDn;
      const rArmY = 0.72 * swX;
      const rArmZ = -0.14 * st + 0.16 * swX - 0.18 * Math.max(0, -swX);
      const rBend = -0.42 * st - 0.20 * upOut + 0.18 * upDn + 0.16 * Math.abs(swX);
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.28 * st, 0.22 * st + 0.14 * upDn, 0.52 * st + 0.14 * upOut, -0.58 * st);
      const leg = legBlock(hipsQ, st, 0.28 * st + 0.22 * upDn, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(-0.10 * st), RightShoulder: qY(-0.14 * swX),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.16 * st, 0, 0.10 * st),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.26 * upOut + 0.22 * upDn, 0, 0.14 * swX),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.06 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.06 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.12, 0.10], [0.23, 0.52], [0.36, 0.30], [0.48, 0], [0.50, 0]], t);
      const tw = easeKeys([[0, 0], [0.12, 0.44], [0.23, -0.46], [0.36, -0.28], [0.48, 0], [0.50, 0]], t);
      return groundedHips(this.poseAt(t), [0.025 * tw, 0.14 * lg]);
    },
  },
  {
    name: "dao_basic_3",
    meta: {
      role: "basic",
      weapon: "dao",
      duration: 0.54,
      loop: false,
      cancelAfter: 0.42,
      hitT: 0.27,
      hits: [{ t: 0.27, dmgRatio: 1.0, sfx: "heavy", stagger: 0.30 }],
    },
    keys: 23,
    poseAt(t) {
      // 살짝 도약 감성으로 머리 위→정면 내려찍기 (양손 대도 보조)
      const st = easeKeys([[0, 0], [0.12, 0.88], [0.40, 0.84], [0.52, 0], [0.54, 0]], t);
      const rs = easeKeys([[0, 0], [0.14, 1.04], [0.20, 0.62], [0.27, 0], [0.54, 0]], t);
      const sl = easeKeys([[0, 0], [0.19, 0], [0.27, 1.14], [0.40, 0.86], [0.52, 0], [0.54, 0]], t);
      const th = easeKeys([[0, 0], [0.12, 0.94], [0.27, 1.0], [0.40, 0.72], [0.52, 0], [0.54, 0]], t);
      const ln = easeKeys([[0, 0], [0.14, -0.26], [0.27, 0.48], [0.40, 0.34], [0.52, 0], [0.54, 0]], t);
      const sq = easeKeys([[0, 0], [0.14, 0.12], [0.27, 0.78], [0.40, 0.54], [0.52, 0], [0.54, 0]], t);
      const lg = easeKeys([[0, 0], [0.14, 0.16], [0.27, 0.76], [0.40, 0.50], [0.52, 0], [0.54, 0]], t);

      const hipsQ = qEuler(0.08 * ln + 0.05 * sq, 0, 0);
      const spineQ = qEuler(0.18 * ln + 0.05 * sq, 0, 0);
      const spine1Q = qEuler(0.14 * ln, 0, 0);
      const spine2Q = qEuler(0.10 * ln, 0, 0);
      const neckQ = qEuler(-0.10 * ln - 0.14 * rs, 0, 0);
      const headQ = qEuler(-0.08 * ln - 0.12 * rs, 0, 0);

      const rArmX = -0.22 * st - 2.48 * rs - 0.62 * sl;
      const rArmY = -0.08 * rs + 0.12 * sl;
      const rArmZ = -0.14 * st + 0.24 * rs + 0.24 * sl;
      const rBend = -0.44 * st - 0.24 * rs + 0.28 * sl;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));

      const lArmX = -0.20 * st + (-2.34 * rs - 0.58 * sl) * th;
      const lArmY = -0.26 * rs * th - 0.28 * sl * th;
      const lArmZ = 0.20 * st * (1 - th) + (-0.24 * rs - 0.24 * sl) * th;
      const lBend = -0.44 * st - 0.28 * rs * th + 0.22 * sl * th;
      const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));
      const leg = legBlock(hipsQ, st, sq, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.20 * th), RightShoulder: qY(-0.12 * rs + 0.16 * sl),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.20 * rs + 0.24 * sl, 0, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.34 * rs + 0.38 * sl, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.06 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.06 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.14, 0.16], [0.27, 0.76], [0.40, 0.50], [0.52, 0], [0.54, 0]], t);
      const airLift = Math.max(0, easeKeys([[0, 0], [0.12, 0.08], [0.18, 0.09], [0.25, 0], [0.54, 0]], t));
      const [hx, hy, hz] = groundedHips(this.poseAt(t), [0, 0.20 * lg]);
      return [hx, hy + airLift, hz];
    },
  },

  // ---- STAFF (3, two-handed: RightHand lead + LeftHand assist) ----
  {
    name: "staff_basic_1",
    meta: {
      role: "basic",
      weapon: "staff",
      duration: 0.48,
      loop: false,
      cancelAfter: 0.36,
      hitT: 0.22,
      hits: [{ t: 0.22, dmgRatio: 1.0, sfx: "hit", stagger: 0.16 }],
    },
    keys: 19,
    poseAt(t) {
      // 양손 미끄러지며 정면 빠른 찌르기
      const st = easeKeys([[0, 0], [0.10, 0.88], [0.34, 0.82], [0.46, 0], [0.48, 0]], t);
      const th = easeKeys([[0, 0], [0.11, -0.44], [0.22, 1.08], [0.34, 0.62], [0.46, 0], [0.48, 0]], t);
      const thOut = Math.max(0, th), thBack = Math.max(0, -th);
      const tw = easeKeys([[0, 0], [0.11, -0.34], [0.22, 0.28], [0.34, 0.18], [0.46, 0], [0.48, 0]], t);
      const ln = easeKeys([[0, 0], [0.11, -0.06], [0.22, 0.24], [0.34, 0.12], [0.46, 0], [0.48, 0]], t);
      const lg = easeKeys([[0, 0], [0.11, 0.04], [0.22, 0.68], [0.34, 0.36], [0.46, 0], [0.48, 0]], t);

      const hipsQ = qEuler(0.05 * ln, 0.20 * tw, 0);
      const spineQ = qEuler(0.10 * ln, 0.24 * tw, 0);
      const spine1Q = qEuler(0.08 * ln, 0.18 * tw, 0);
      const spine2Q = qEuler(0.05 * ln, 0.12 * tw, 0);
      const neckQ = qEuler(-0.08 * ln, -0.22 * tw, 0);
      const headQ = qEuler(-0.06 * ln, -0.20 * tw, 0);

      // 양손 봉 파지: 오른손 뒤에서 앞으로 밀어 찌름, 왼손은 봉 앞쪽 가이드로 미끄러지며 받침
      const rArmX = -0.32 * st - 0.92 * thOut + 0.42 * thBack;
      const rArmY = -0.10 * thOut - 0.18 * thBack;
      const rArmZ = -0.14 * st + 0.14 * thOut;
      const rBend = -0.62 * st + 0.46 * thOut - 0.68 * thBack;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

      const lArmX = -0.78 * st - 0.56 * thOut + 0.16 * thBack;
      const lArmY = -0.32 * st + 0.10 * thOut;
      const lArmZ = -0.18 * st - 0.08 * thOut;
      const lBend = -0.56 * st + 0.34 * thOut - 0.18 * thBack;
      const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));
      const leg = legBlock(hipsQ, st, 0.26 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.14 * st), RightShoulder: qY(-0.12 * thBack + 0.18 * thOut),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.26 * thOut, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.05 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.05 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.11, 0.04], [0.22, 0.68], [0.34, 0.36], [0.46, 0], [0.48, 0]], t);
      return groundedHips(this.poseAt(t), [0, 0.18 * lg]);
    },
  },
  {
    name: "staff_basic_2",
    meta: {
      role: "basic",
      weapon: "staff",
      duration: 0.52,
      loop: false,
      cancelAfter: 0.40,
      hitT: 0.24,
      hits: [{ t: 0.24, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.18 }],
    },
    keys: 21,
    poseAt(t) {
      // 우→좌 넓은 반원 횡치기 (양손 파지)
      const st = easeKeys([[0, 0], [0.12, 0.88], [0.38, 0.82], [0.50, 0], [0.52, 0]], t);
      const sw = easeKeys([[0, 0], [0.13, -0.86], [0.24, 0.90], [0.38, 0.62], [0.50, 0], [0.52, 0]], t);
      const tw = easeKeys([[0, 0], [0.13, -0.46], [0.24, 0.50], [0.38, 0.32], [0.50, 0], [0.52, 0]], t);
      const ln = easeKeys([[0, 0], [0.24, 0.20], [0.38, 0.12], [0.50, 0], [0.52, 0]], t);
      const lg = easeKeys([[0, 0], [0.13, 0.10], [0.24, 0.52], [0.38, 0.30], [0.50, 0], [0.52, 0]], t);

      const hipsQ = qEuler(0.05 * ln, 0.28 * tw, 0);
      const spineQ = qEuler(0.10 * ln, 0.32 * tw, -0.05 * sw);
      const spine1Q = qEuler(0.08 * ln, 0.26 * tw, -0.03 * sw);
      const spine2Q = qEuler(0.05 * ln, 0.18 * tw, 0);
      const neckQ = qEuler(-0.08 * ln, -0.32 * tw, 0);
      const headQ = qEuler(-0.06 * ln, -0.28 * tw, 0);

      const rArmX = -0.36 * st - 0.82 * Math.abs(sw);
      const rArmY = 0.56 * sw;
      const rArmZ = -0.14 * st + 0.20 * sw - 0.12 * Math.max(0, -sw);
      const rBend = -0.62 * st + 0.16 * Math.abs(sw);
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.14, rBend));

      const lArmX = -0.46 * st - 0.72 * Math.abs(sw);
      const lArmY = 0.44 * sw - 0.22 * st;
      const lArmZ = -0.12 * st - 0.16 * Math.abs(sw);
      const lBend = -0.66 * st + 0.14 * Math.abs(sw);
      const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.14, lBend));
      const leg = legBlock(hipsQ, st, 0.28 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.14 * st - 0.10 * sw), RightShoulder: qY(-0.14 * sw),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0.10 * sw, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.14 * st, -0.08 * sw, 0.14 * sw),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.06 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.06 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.13, 0.10], [0.24, 0.52], [0.38, 0.30], [0.50, 0], [0.52, 0]], t);
      const tw = easeKeys([[0, 0], [0.13, -0.46], [0.24, 0.50], [0.38, 0.32], [0.50, 0], [0.52, 0]], t);
      return groundedHips(this.poseAt(t), [0.03 * tw, 0.15 * lg]);
    },
  },
  {
    name: "staff_basic_3",
    meta: {
      role: "basic",
      weapon: "staff",
      duration: 0.54,
      loop: false,
      cancelAfter: 0.42,
      hitT: 0.27,
      hits: [{ t: 0.27, dmgRatio: 1.0, sfx: "heavy", stagger: 0.28 }],
    },
    keys: 23,
    poseAt(t) {
      // 뒷발 체중 이동 + 양손 머리 위→정면 내려치기
      const st = easeKeys([[0, 0], [0.12, 0.88], [0.40, 0.84], [0.52, 0], [0.54, 0]], t);
      const rw = easeKeys([[0, 0], [0.13, 1.0], [0.22, 0.16], [0.27, 0], [0.54, 0]], t);
      const rs = easeKeys([[0, 0], [0.14, 1.02], [0.21, 0.62], [0.27, 0], [0.54, 0]], t);
      const sl = easeKeys([[0, 0], [0.20, 0], [0.27, 1.12], [0.40, 0.82], [0.52, 0], [0.54, 0]], t);
      const ln = easeKeys([[0, 0], [0.14, -0.24], [0.27, 0.42], [0.40, 0.28], [0.52, 0], [0.54, 0]], t);
      const sq = easeKeys([[0, 0], [0.14, 0.34], [0.27, 0.72], [0.40, 0.48], [0.52, 0], [0.54, 0]], t);
      const lg = easeKeys([[0, 0], [0.14, -0.44], [0.27, 0.74], [0.40, 0.44], [0.52, 0], [0.54, 0]], t);

      const hipsQ = qEuler(0.08 * ln + 0.04 * sq, 0, 0);
      const spineQ = qEuler(0.16 * ln + 0.05 * sq, 0, 0);
      const spine1Q = qEuler(0.12 * ln, 0, 0);
      const spine2Q = qEuler(0.08 * ln, 0, 0);
      const neckQ = qEuler(-0.10 * ln - 0.14 * rs, 0, 0);
      const headQ = qEuler(-0.08 * ln - 0.12 * rs, 0, 0);

      // 양손 봉 머리 위 거양 간격 보정(±0.18*rs) → d(LH,RH) ≈ 0.38..0.48m 안정 파지
      const rArmX = -0.32 * st - 2.38 * rs - 0.72 * sl;
      const rArmY = -0.06 * rs + 0.08 * sl;
      const rArmZ = -0.14 * st + 0.18 * rs + 0.18 * sl;
      const rBend = -0.52 * st - 0.28 * rs + 0.26 * sl;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.12, rBend));

      const lArmX = -0.36 * st - 2.26 * rs - 0.68 * sl;
      const lArmY = 0.06 * rs - 0.08 * sl;
      const lArmZ = 0.14 * st - 0.18 * rs - 0.18 * sl;
      const lBend = -0.54 * st - 0.30 * rs + 0.22 * sl;
      const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.12, lBend));
      const leg = legBlock(hipsQ, st, sq, Math.max(0, lg), rw);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.14 * st), RightShoulder: qY(-0.12 * rs + 0.14 * sl),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * rs + 0.20 * sl, 0, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.28 * rs + 0.32 * sl, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.06 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.06 * Math.max(0, lg)),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.14, -0.44], [0.27, 0.74], [0.40, 0.44], [0.52, 0], [0.54, 0]], t);
      return groundedHips(this.poseAt(t), [0, 0.20 * lg]);
    },
  },

  // ---- HIDDEN (2, weapon: "unarmed" per validate-rig.py & anims_hidden.gltf) ----
  {
    name: "hidden_basic_1",
    meta: {
      role: "basic",
      weapon: "unarmed",
      duration: 0.46,
      loop: false,
      cancelAfter: 0.34,
      hitT: 0.19,
      hits: [{ t: 0.19, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.12 }],
    },
    keys: 19,
    poseAt(t) {
      // 오른손 짧은 예비 후 정면 빠른 투척
      const st = easeKeys([[0, 0], [0.09, 0.82], [0.34, 0.76], [0.44, 0], [0.46, 0]], t);
      const th = easeKeys([[0, 0], [0.10, -0.78], [0.19, 1.12], [0.32, 0.56], [0.44, 0], [0.46, 0]], t);
      const thOut = Math.max(0, th), thBack = Math.max(0, -th);
      const tw = easeKeys([[0, 0], [0.10, -0.38], [0.19, 0.40], [0.34, 0.24], [0.44, 0], [0.46, 0]], t);
      const ln = easeKeys([[0, 0], [0.10, -0.06], [0.19, 0.22], [0.34, 0.10], [0.44, 0], [0.46, 0]], t);
      const lg = easeKeys([[0, 0], [0.10, 0.04], [0.19, 0.42], [0.34, 0.22], [0.44, 0], [0.46, 0]], t);

      const hipsQ = qEuler(0.04 * ln, 0.22 * tw, 0);
      const spineQ = qEuler(0.08 * ln, 0.26 * tw, 0);
      const spine1Q = qEuler(0.06 * ln, 0.20 * tw, 0);
      const spine2Q = qEuler(0.05 * ln, 0.14 * tw, 0);
      const neckQ = qEuler(-0.06 * ln, -0.24 * tw, 0);
      const headQ = qEuler(-0.05 * ln, -0.20 * tw, 0);

      const rArmX = -0.20 * st - 1.12 * thOut + 0.56 * thBack;
      const rArmY = -0.10 * thOut - 0.34 * thBack;
      const rArmZ = -0.14 * st + 0.08 * thOut - 0.20 * thBack;
      const rBend = -0.44 * st + 0.42 * thOut - 0.92 * thBack;
      const RA = armYaw(rArmY, rArmX, rArmZ, Math.min(-0.10, rBend));
      const LA = armYaw(-0.24 * st, -0.34 * st, 0.28 * st, -0.68 * st);
      const leg = legBlock(hipsQ, st, 0.18 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.08 * st), RightShoulder: qY(-0.18 * thBack + 0.22 * thOut),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(-0.18 * st, 0, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(0.28 * thBack - 0.46 * thOut, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.04 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.04 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.10, 0.04], [0.19, 0.42], [0.34, 0.22], [0.44, 0], [0.46, 0]], t);
      return groundedHips(this.poseAt(t), [0, 0.12 * lg]);
    },
  },
  {
    name: "hidden_basic_2",
    meta: {
      role: "basic",
      weapon: "unarmed",
      duration: 0.46,
      loop: false,
      cancelAfter: 0.34,
      hitT: 0.19,
      hits: [{ t: 0.19, dmgRatio: 1.0, sfx: "whoosh", stagger: 0.12 }],
    },
    keys: 19,
    poseAt(t) {
      // 상체 비틀며 왼손 연속 속투 (미러 궤적)
      const st = easeKeys([[0, 0], [0.09, 0.82], [0.34, 0.76], [0.44, 0], [0.46, 0]], t);
      const th = easeKeys([[0, 0], [0.10, -0.78], [0.19, 1.12], [0.32, 0.56], [0.44, 0], [0.46, 0]], t);
      const thOut = Math.max(0, th), thBack = Math.max(0, -th);
      const tw = easeKeys([[0, 0], [0.10, 0.40], [0.19, -0.42], [0.34, -0.26], [0.44, 0], [0.46, 0]], t);
      const ln = easeKeys([[0, 0], [0.10, -0.06], [0.19, 0.22], [0.34, 0.10], [0.44, 0], [0.46, 0]], t);
      const lg = easeKeys([[0, 0], [0.10, 0.04], [0.19, 0.44], [0.34, 0.22], [0.44, 0], [0.46, 0]], t);

      const hipsQ = qEuler(0.04 * ln, 0.22 * tw, 0);
      const spineQ = qEuler(0.08 * ln, 0.26 * tw, 0);
      const spine1Q = qEuler(0.06 * ln, 0.20 * tw, 0);
      const spine2Q = qEuler(0.05 * ln, 0.14 * tw, 0);
      const neckQ = qEuler(-0.06 * ln, -0.24 * tw, 0);
      const headQ = qEuler(-0.05 * ln, -0.20 * tw, 0);

      const lArmX = -0.20 * st - 1.12 * thOut + 0.56 * thBack;
      const lArmY = 0.10 * thOut + 0.34 * thBack;
      const lArmZ = 0.14 * st - 0.08 * thOut + 0.20 * thBack;
      const lBend = -0.44 * st + 0.42 * thOut - 0.92 * thBack;
      const LA = armYaw(lArmY, lArmX, lArmZ, Math.min(-0.10, lBend));
      const RA = armYaw(0.24 * st, -0.34 * st, -0.28 * st, -0.68 * st);
      const leg = legBlock(hipsQ, st, 0.18 * st, lg);

      return poseOf({
        Hips: hipsQ, Spine: spineQ, Spine1: spine1Q, Spine2: spine2Q, Neck: neckQ, Head: headQ,
        LeftShoulder: qY(0.18 * thBack - 0.22 * thOut), RightShoulder: qY(-0.08 * st),
        LeftArm: LA.arm, LeftForeArm: LA.fore, LeftHand: qEuler(0.28 * thBack - 0.46 * thOut, 0, 0),
        RightArm: RA.arm, RightForeArm: RA.fore, RightHand: qEuler(-0.18 * st, 0, 0),
        LeftUpLeg: leg.hipL, LeftLeg: leg.kneeL, LeftFoot: leg.footL, LeftToeBase: qX(-0.04 * st),
        RightUpLeg: leg.hipR, RightLeg: leg.kneeR, RightFoot: leg.footR, RightToeBase: qX(-0.04 * lg),
      });
    },
    hipsAt(t) {
      const lg = easeKeys([[0, 0], [0.10, 0.04], [0.19, 0.44], [0.34, 0.22], [0.44, 0], [0.46, 0]], t);
      return groundedHips(this.poseAt(t), [0, 0.12 * lg]);
    },
  },
];

// ============================================================
//  Bake all 11 clips into exact anims_*.gltf schema
// ============================================================
const chunks = [];
let byteOffset = 0;
const bufferViews = [];
const accessors = [];

function pushFloatAccessor(arr, type, componentCount) {
  const f32 = arr instanceof Float32Array ? arr : new Float32Array(arr);
  const buf = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
  const bvIdx = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length });
  chunks.push(buf);
  byteOffset += buf.length;

  const count = f32.length / componentCount;
  const min = new Array(componentCount).fill(Infinity);
  const max = new Array(componentCount).fill(-Infinity);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < componentCount; c++) {
      const v = f32[i * componentCount + c];
      if (!Number.isFinite(v)) throw new Error(`Non-finite float at ${i}:${c}`);
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  }
  const accIdx = accessors.length;
  accessors.push({ bufferView: bvIdx, componentType: 5126, count, type, min, max });
  return accIdx;
}

const rootName = "anims_weapon_basic";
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
  for (let k = 0; k < nKeys; k++) {
    const t = k === nKeys - 1 ? dur : (dur * k) / (nKeys - 1);
    times[k] = t;
    const pose = def.poseAt(t);
    const hips = def.hipsAt(t);
    hipsTrans[k * 3] = hips[0];
    hipsTrans[k * 3 + 1] = hips[1];
    hipsTrans[k * 3 + 2] = hips[2];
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
    const sIdx = samplers.length;
    samplers.push({ input: timeAcc, output: outAcc, interpolation: "LINEAR" });
    channels.push({ sampler: sIdx, target: { node: b + 1, path: "rotation" } });
  }
  const hipsOutAcc = pushFloatAccessor(hipsTrans, "VEC3", 3);
  const hsIdx = samplers.length;
  samplers.push({ input: timeAcc, output: hipsOutAcc, interpolation: "LINEAR" });
  channels.push({ sampler: hsIdx, target: { node: 1, path: "translation" } });

  animations.push({ name: def.name, samplers, channels });
  clipSummaries.push({ name: def.name, duration: dur, loop: false, keys: nKeys, channels: channels.length });
  clipDefs[def.name] = def.meta;

  // Print FK summary for verification
  const sampleTs = [0.00, Number((def.meta.hitT * 0.5).toFixed(2)), def.meta.hitT, dur];
  const pts = sampleTs.map((ts) => {
    const p = def.poseAt(ts);
    const h = def.hipsAt(ts);
    const { worldPos } = fk(p, [h[0] - CANONICAL_HIPS[0], h[1] - CANONICAL_HIPS[1], h[2] - CANONICAL_HIPS[2]]);
    const rh = worldPos[boneIndex.get(P + "RightHand")];
    const lh = worldPos[boneIndex.get(P + "LeftHand")];
    const d = Math.hypot(rh[0] - lh[0], rh[1] - lh[1], rh[2] - lh[2]);
    return `t=${ts.toFixed(2)}:RH(${rh[0].toFixed(2)},${rh[1].toFixed(2)},${rh[2].toFixed(2)}) LH(${lh[0].toFixed(2)},${lh[1].toFixed(2)},${lh[2].toFixed(2)}) d=${d.toFixed(2)}`;
  });
  console.log(`${def.name} (${dur}s, hitT=${def.meta.hitT}s, weapon=${def.meta.weapon}, quatDev=${maxQuatDev.toExponential(2)}, minFootY=${minFootY.toFixed(3)})`);
  console.log("  " + pts.join(" | "));
}

const bin = Buffer.concat(chunks);
const gltf = {
  asset: { version: "2.0", generator: "ganghohaeng build-weapon-basic.mjs (anims_weapon_basic)" },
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
