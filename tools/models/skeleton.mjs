// tools/models/skeleton.mjs — 공용 Mixamo 호환 24본 스켈레톤 (외부 의존 0, 순수 JS)
//
// 목적:
//   · 방장 스님(hero_abbot)과 일반 캐릭터(character)가 "똑같은 24본" 위에 스키닝된다.
//   · 같은 AnimationClip(shared_anims.gltf) 하나가 두 체형을 그대로 구동한다.
//
// 좌표 규약 (Mixamo 표준, right-handed, Y-up, 캐릭터 정면 +Z):
//   Left*  = +X (캐릭터의 해부학적 왼쪽)   ·   Right* = -X
//   ※ 저장소의 기존 부품 이름은 +X 를 arm_r/hand_r 이라 부르지만(모델은 +Z 를 바라봄),
//     Mixamo 규약은 왼쪽이 +X 다. 여기서는 Mixamo 를 따른다 → 석장을 든 +X 손은
//     mixamorig:LeftHand, 염주를 어루만지는 -X 손은 mixamorig:RightHand.
//
// 리그 구성 원칙:
//   · 모든 본의 rest 로컬 회전 = identity (월드 축 정렬). 로컬 이동 = 부모 관절 → 자식 관절 벡터.
//     → 애니메이션 클립의 쿼터니언이 "월드 축 기준 해부학적 회전"과 1:1 로 대응하므로,
//       체형(관절 길이·비율)이 달라도 같은 클립이 두 리그에서 같은 방향으로 움직인다.
//   · inverseBindMatrix = translate(-관절 월드 위치) (rest 회전이 identity 라서 정확히 그것).
//   · Hips 위치 바운스만 클립이 절대값으로 갖고, 모델별 rest Hips 높이 차이는 rig.js 가 리베이스한다.

import { writeFileSync } from "node:fs";

export const MIXAMO_PREFIX = "mixamorig:";
const P = MIXAMO_PREFIX;

// 24본: 22 deforming + Mixamo 표준 팁 본 2개(Toe_End, 가중치 없음)
// (Hips, Spine, Spine1, Spine2, Neck, Head, L/R Shoulder·Arm·ForeArm·Hand,
//  L/R UpLeg·Leg·Foot·ToeBase·Toe_End)
export const BONE_NAMES = [
  P + "Hips",
  P + "Spine", P + "Spine1", P + "Spine2", P + "Neck", P + "Head",
  P + "LeftShoulder", P + "LeftArm", P + "LeftForeArm", P + "LeftHand",
  P + "RightShoulder", P + "RightArm", P + "RightForeArm", P + "RightHand",
  P + "LeftUpLeg", P + "LeftLeg", P + "LeftFoot", P + "LeftToeBase", P + "LeftToe_End",
  P + "RightUpLeg", P + "RightLeg", P + "RightFoot", P + "RightToeBase", P + "RightToe_End",
];
export const BONE_PARENTS = [
  null,
  P + "Hips", P + "Spine", P + "Spine1", P + "Spine2", P + "Neck",
  P + "Spine2", P + "LeftShoulder", P + "LeftArm", P + "LeftForeArm",
  P + "Spine2", P + "RightShoulder", P + "RightArm", P + "RightForeArm",
  P + "Hips", P + "LeftUpLeg", P + "LeftLeg", P + "LeftFoot", P + "LeftToeBase",
  P + "Hips", P + "RightUpLeg", P + "RightLeg", P + "RightFoot", P + "RightToeBase",
];
/** 가중치를 실제로 받는(변형하는) 본 = 팁 본(Toe_End) 제외 22본 */
export const DEFORM_BONE_NAMES = BONE_NAMES.filter((n) => !n.endsWith("Toe_End"));
export const BONE_COUNT = BONE_NAMES.length;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
/** smoothstep(a→b) — a>b 여도 동작(내림차순 구간) */
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ============================================================
//  쿼터니언 · 행렬 (xyzw / column-major 4×4)
// ============================================================
export const QID = [0, 0, 0, 1];
export function qMul(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
export function qNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qAxis(x, y, z, ang) {
  const l = Math.hypot(x, y, z) || 1, s = Math.sin(ang / 2);
  return [(x / l) * s, (y / l) * s, (z / l) * s, Math.cos(ang / 2)];
}
export const qX = (a) => qAxis(1, 0, 0, a);
export const qY = (a) => qAxis(0, 1, 0, a);
export const qZ = (a) => qAxis(0, 0, 1, a);
/** 오일러(rad): 적용 순서 Z(롤) → X(피치) → Y(요)  ⇔ q = qY·qX·qZ */
export const qEuler = (x = 0, y = 0, z = 0) => qMul(qY(y), qMul(qX(x), qZ(z)));
/** v 를 쿼터니언 q 로 회전 */
export function qRot(q, v) {
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
/** v → q (쿼터니언으로 v 를 회전한 결과와 같음) */
export const qInv = (q) => [-q[0], -q[1], -q[2], q[3]];

// ============================================================
//  스켈레톤 정의 (관절 월드 위치 → 로컬 이동 + inverseBindMatrices)
// ============================================================
export function makeSkeleton(jointPos) {
  const index = new Map(BONE_NAMES.map((n, i) => [n, i]));
  const pos = BONE_NAMES.map((n) => {
    const p = jointPos[n];
    if (!p) throw new Error("missing joint position: " + n);
    return [p[0], p[1], p[2]];
  });
  const local = BONE_NAMES.map((n, i) => {
    const par = BONE_PARENTS[i];
    if (!par) return pos[i].slice();
    const pp = pos[index.get(par)];
    return [pos[i][0] - pp[0], pos[i][1] - pp[1], pos[i][2] - pp[2]];
  });
  // inverseBindMatrix: rest 월드 행렬 = translate(pos) (회전 identity) → 역행렬 = translate(-pos)
  const ibm = new Float32Array(BONE_COUNT * 16);
  for (let i = 0; i < BONE_COUNT; i++) {
    const o = i * 16;
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -pos[i][0], -pos[i][1], -pos[i][2], 1], o);
  }
  return { names: BONE_NAMES, parents: BONE_PARENTS, index, jointPos: pos, local, ibm };
}

/** 정방향 기구학: pose = {boneName: quat} (없으면 identity), hipsDelta = [dx,dy,dz] (rest Hips 위치에 더해짐)
 *  → { worldPos: [[x,y,z]...], worldQuat: [quat...] } */
export function fk(skel, pose = {}, hipsDelta = [0, 0, 0]) {
  const n = BONE_COUNT, worldPos = new Array(n), worldQuat = new Array(n);
  for (let i = 0; i < n; i++) {
    const name = skel.names[i], parName = skel.parents[i];
    const q = pose[name] || QID;
    let lt = skel.local[i];
    if (!parName) lt = [lt[0] + hipsDelta[0], lt[1] + hipsDelta[1], lt[2] + hipsDelta[2]];
    if (!parName) {
      worldPos[i] = lt.slice(); worldQuat[i] = qNorm(q);
    } else {
      const pi = skel.index.get(parName);
      const r = qRot(worldQuat[pi], lt);
      worldPos[i] = [worldPos[pi][0] + r[0], worldPos[pi][1] + r[1], worldPos[pi][2] + r[2]];
      worldQuat[i] = qNorm(qMul(worldQuat[pi], q));
    }
  }
  return { worldPos, worldQuat };
}

// ============================================================
//  관절 표 — 두 캐릭터의 해부학 치수 (m)
// ============================================================
/** 방장 스님 (hero_abbot.mjs 치수: 키 ~1.86m, ±X 팔은 이미 석장/염주를 든 굽힘 자세) */
export const ABBOT_JOINTS = {
  [P + "Hips"]: [0, 0.985, 0.000],
  [P + "Spine"]: [0, 1.095, 0.000],
  [P + "Spine1"]: [0, 1.235, 0.000],
  [P + "Spine2"]: [0, 1.375, 0.000],
  [P + "Neck"]: [0, 1.525, 0.000],
  [P + "Head"]: [0, 1.600, 0.006],
  [P + "LeftShoulder"]: [0.048, 1.468, 0.002],
  [P + "LeftArm"]: [0.185, 1.435, 0.004],   // +X: 석장 든 팔
  [P + "LeftForeArm"]: [0.282, 1.162, 0.084],
  [P + "LeftHand"]: [0.344, 1.226, 0.208],
  [P + "RightShoulder"]: [-0.048, 1.468, 0.002],
  [P + "RightArm"]: [-0.185, 1.435, 0.004], // -X: 염주 어루만지는 팔
  [P + "RightForeArm"]: [-0.243, 1.156, 0.070],
  [P + "RightHand"]: [-0.132, 1.147, 0.155],
  [P + "LeftUpLeg"]: [0.092, 0.950, 0.002],
  [P + "LeftLeg"]: [0.096, 0.500, 0.015],
  [P + "LeftFoot"]: [0.100, 0.088, -0.010],
  [P + "LeftToeBase"]: [0.100, 0.022, 0.088],
  [P + "LeftToe_End"]: [0.100, 0.018, 0.186],
  [P + "RightUpLeg"]: [-0.092, 0.950, 0.002],
  [P + "RightLeg"]: [-0.096, 0.500, 0.015],
  [P + "RightFoot"]: [-0.100, 0.088, -0.010],
  [P + "RightToeBase"]: [-0.100, 0.022, 0.088],
  [P + "RightToe_End"]: [-0.100, 0.018, 0.186],
};

/** 일반 캐릭터 (character.mjs 치수: 정면 +Z 를 바라보고 팔을 곧게 내린 중립 자세, 키 ~1.9m) */
export const CHARACTER_JOINTS = {
  [P + "Hips"]: [0, 0.980, 0.000],
  [P + "Spine"]: [0, 1.095, 0.000],
  [P + "Spine1"]: [0, 1.235, 0.000],
  [P + "Spine2"]: [0, 1.375, 0.000],
  [P + "Neck"]: [0, 1.520, 0.000],
  [P + "Head"]: [0, 1.600, 0.004],
  [P + "LeftShoulder"]: [0.055, 1.462, 0.000],
  [P + "LeftArm"]: [0.243, 1.430, 0.000],   // +X (구 arm_r)
  [P + "LeftForeArm"]: [0.285, 1.120, -0.004],
  [P + "LeftHand"]: [0.297, 0.885, 0.006],
  [P + "RightShoulder"]: [-0.055, 1.462, 0.000],
  [P + "RightArm"]: [-0.243, 1.430, 0.000], // -X (구 arm_l)
  [P + "RightForeArm"]: [-0.285, 1.120, -0.004],
  [P + "RightHand"]: [-0.297, 0.885, 0.006],
  [P + "LeftUpLeg"]: [0.095, 0.920, 0.002],
  [P + "LeftLeg"]: [0.095, 0.490, 0.008],
  [P + "LeftFoot"]: [0.095, 0.115, -0.010],
  [P + "LeftToeBase"]: [0.095, 0.022, 0.086],
  [P + "LeftToe_End"]: [0.095, 0.018, 0.176],
  [P + "RightUpLeg"]: [-0.095, 0.920, 0.002],
  [P + "RightLeg"]: [-0.095, 0.490, 0.008],
  [P + "RightFoot"]: [-0.095, 0.115, -0.010],
  [P + "RightToeBase"]: [-0.095, 0.022, 0.086],
  [P + "RightToe_End"]: [-0.095, 0.018, 0.176],
};

/** shared_anims.gltf 안의 표준(canonical) 스켈레톤 — 클립의 Hips 이동은 이 높이 기준으로 저장된다 */
export const CANONICAL_JOINTS = CHARACTER_JOINTS;
export const CANONICAL_HIPS = CANONICAL_JOINTS[P + "Hips"].slice();

// ============================================================
//  가중치 솔버 (부위·재질 인식)
// ============================================================
const HEAD_RIGID = P + "Head";

/**
 * @param {object} skel makeSkeleton(...) 결과
 * @param {"abbot"|"character"} kind
 * @returns {(p:number[], info:{slot:string, tag?:string}) => Array<[number, number]> | null}
 */
export function makeSolver(skel, kind) {
  const I = skel.index;
  const J = (short) => skel.jointPos[I.get(P + short)];
  const out = new Map();
  const add = (short, w) => {
    if (w <= 1e-5) return;
    const j = I.get(short.startsWith("mixamorig:") ? short : P + short);
    out.set(j, (out.get(j) || 0) + w);
  };
  const finish = () => [...out.entries()].sort((a, b) => b[1] - a[1]);
  const reset = () => out.clear();

  // ---- 공통: 척추 사슬 (Hips → Spine → Spine1 → Spine2) 높이 블렌드 ----
  function spineChain(p) {
    const y = p[1];
    const yH = J("Hips")[1], yS = J("Spine")[1], yS1 = J("Spine1")[1], yS2 = J("Spine2")[1];
    if (y <= yH) return add("Hips", 1);
    if (y >= yS2) return add("Spine2", 1);
    if (y < yS) { const u = ss(yH, yS, y); add("Hips", 1 - u); add("Spine", u); }
    else if (y < yS1) { const u = ss(yS, yS1, y); add("Spine", 1 - u); add("Spine1", u); }
    else { const u = ss(yS1, yS2, y); add("Spine1", 1 - u); add("Spine2", u); }
  }
  // ---- 공통: 몸통 윗 모서리 → 겨드랑이/어깨뼈(Shoulder 본)로 살짝 넘김 ----
  function shoulderBlend(p) {
    const ax = Math.abs(p[0]);
    const X0 = kind === "abbot" ? 0.125 : 0.135, X1 = kind === "abbot" ? 0.205 : 0.218;
    const w = ss(X0, X1, ax) * ss(1.30, 1.445, p[1]) * 0.62;
    if (w <= 1e-4) return;
    const cur = [...out.entries()];
    out.clear();
    for (const [j, v] of cur) out.set(j, v * (1 - w));
    add(p[0] >= 0 ? "LeftShoulder" : "RightShoulder", w);
  }
  function torsoRule(p, { collarNeck = false } = {}) {
    reset(); spineChain(p);
    if (collarNeck) {
      const wN = 0.38 * ss(1.505, 1.60, p[1]);
      if (wN > 1e-4) {
        const cur = [...out.entries()]; out.clear();
        for (const [j, v] of cur) out.set(j, v * (1 - wN));
        add("Neck", wN);
      }
    }
    shoulderBlend(p);
    return finish();
  }

  // ---- 공통: 치맛자락/가사 아래자락 — Hips + 좌/우 UpLeg·Leg (높이·좌우 X 기반 부드러운 드레이프) ----
  function skirtRule(p, o) {
    reset();
    const y = p[1], x = p[0];
    const t = clamp((o.top - y) / (o.top - o.hem), 0, 1);
    const fLeg = Math.pow(t, o.pow ?? 1.25);
    const Wleg = o.legMax * fLeg;
    // 좌우 가중치 전환 폭: 허리에서는 좁게, 자락(밑단)으로 갈수록 넓게 퍼뜨려
    //  반대 위상으로 흔들리는 좌우 다리 사이의 전단(꼬임)이 한 두 칼럼에 몰려 삼각형이 뒤집히지(검게 튀지) 않게 한다.
    const sideX = o.sideXHem != null ? mix(o.sideX, o.sideXHem, t) : o.sideX;
    const sL = ss(-sideX, sideX, x);                 // +X → Left
    const fShin = o.shin * ss(o.shinY0, o.shinY1, y);     // 자락 아래쪽이 무릎(정강이)을 살짝 따라간다
    add("Hips", 1 - Wleg);
    const wl = Wleg * sL, wr = Wleg * (1 - sL);
    add("LeftUpLeg", wl * (1 - fShin)); add("LeftLeg", wl * fShin);
    add("RightUpLeg", wr * (1 - fShin)); add("RightLeg", wr * fShin);
    return finish();
  }

  // ---- 공통: 다리 (허벅지→무릎→발목→발가락) ----
  function legRule(p, side, o) {
    reset();
    const y = p[1];
    const tKnee = ss(o.kneeY + o.kneeR, o.kneeY - o.kneeR, y);
    const tFoot = ss(o.footY + o.footR, o.footY - o.footR, y);
    const wHips = ss(o.hipY0, o.hipY1, y) * (o.hipMax ?? 0.35);
    const rest = 1 - wHips;
    if (wHips > 1e-4) add("Hips", wHips);
    const wUp = rest * (1 - tKnee);
    const wLeg = rest * tKnee * (1 - tFoot);
    const wFoot = rest * tKnee * tFoot;
    const k = side + "";
    add(k + "UpLeg", wUp);
    add(k + "Leg", wLeg);
    const wToe = ss(o.toeZ0, o.toeZ1, p[2] - o.toePivotZ) * ss(o.toeY0, o.toeY1, y);
    add(k + "Foot", wFoot * (1 - wToe));
    add(k + "ToeBase", wFoot * wToe);
    return finish();
  }

  // ---- 공통: 팔 — 관절 사슬(어깨→팔꿈치→손목→손끝) 투영 ----
  function armRule(p, side, o) {
    reset();
    const jn = (s) => J(side + s);
    const A = [jn("Arm"), jn("ForeArm"), jn("Hand")];
    const dirEnd = (() => {
      // 손끝 방향 = 전완 방향 연장
      const d = [A[2][0] - A[1][0], A[2][1] - A[1][1], A[2][2] - A[1][2]];
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      return [A[2][0] + (d[0] / l) * 0.12, A[2][1] + (d[1] / l) * 0.12, A[2][2] + (d[2] / l) * 0.12];
    })();
    const pts = [A[0], A[1], A[2], dirEnd];
    const segDir = [], segLen = [];
    for (let k = 0; k < 3; k++) {
      const ab = [pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1], pts[k + 1][2] - pts[k][2]];
      const l = Math.hypot(ab[0], ab[1], ab[2]) || 1e-6;
      segDir.push([ab[0] / l, ab[1] / l, ab[2] / l]); segLen.push(l);
    }
    // 팔을 따라가는 매개변수 s: 세 구간(위팔·아래팔·손)까지의 거리 반비례 가중으로 구간별 s_k 를
    // 블렌드한다. 최근접 점 하나를 고르면 굽은 팔(방장 스님)의 넓은 소매 고리 안쪽 정점이
    // 위·아래팔 어느 쪽과도 비슷하게 가까워 s 가 0↔1 로 튀고(고리가 찢기며 안감이 뚫는 원인),
    // 고리 한가운데에 가중치 단절이 생겼다. 거리 기반 블렌드는 고리 전체가 같은 s 를 받아
    // 매끄럽고, 팔이 곧은 캐릭터에서는 기존 최근접 투영과 같은 결과가 된다.
    let acc = 0, sumW = 0, sumS = 0;
    for (let k = 0; k < 3; k++) {
      const a = pts[k];
      const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      let t = (ap[0] * segDir[k][0] + ap[1] * segDir[k][1] + ap[2] * segDir[k][2]) / segLen[k];
      if (k === 0) t = Math.max(-0.6, Math.min(1, t)); else t = Math.max(0, Math.min(1, t));
      const cp = [a[0] + segDir[k][0] * segLen[k] * t, a[1] + segDir[k][1] * segLen[k] * t, a[2] + segDir[k][2] * segLen[k] * t];
      const d = Math.hypot(p[0] - cp[0], p[1] - cp[1], p[2] - cp[2]);
      const w = 1 / Math.pow(d + 0.10, 4);
      sumW += w; sumS += w * (acc + t * segLen[k]);
      acc += segLen[k];
    }
    const sBest = sumS / sumW;
    const upperLen = segLen[0], foreLen = segLen[1];
    const s = sBest;
    // 어깨 안쪽(몸통에 박혀 있는 소매 시작 고리)은 Shoulder(쇄골) → Arm 으로
    const wSh = clamp((0.055 - s) / 0.155, 0, 1) * 0.55;
    const rest = 1 - wSh;
    const tE = ss(upperLen - o.elbowR, upperLen + o.elbowR, s);
    let wFore = rest * tE;
    if (o.allowHand) {
      const tH = ss(upperLen + foreLen - o.wristR, upperLen + foreLen + o.wristR, s);
      const wHand = wFore * tH;
      wFore *= 1 - tH;
      add(side + "Hand", wHand);
    }
    add(side + "Shoulder", wSh);
    add(side + "Arm", rest * (1 - tE));
    add(side + "ForeArm", wFore);
    return finish();
  }

  // ---- 방장 스님: 머리·얼굴 고정 부품 → Head 100% ----
  const ABBOT_HEAD_RIGID = new Set(["head", "ears", "eyes_white", "iris", "glint", "lids", "lashes", "scars", "brows", "mustache", "beard"]);
  function abbotNeckRule(p) {
    reset();
    const wHead = ss(1.595, 1.665, p[1]);
    const a = ss(1.43, 1.55, p[1]);
    add("Head", wHead);
    add("Neck", (1 - wHead) * a);
    const rest = (1 - wHead) * (1 - a);
    if (rest > 1e-4) {
      const cur = []; spineChain(p); for (const [j, v] of out.entries()) cur.push([j, v]); out.clear();
      for (const [j, v] of cur) out.set(j, v * rest);
    }
    return finish();
  }
  // 걸음걸이에서 뒤로 흔들리는 다리(허벅지→종아리→발)를 치맛자락이 놓치지 않도록 추종을 강화하되,
  // 좌우 가중치 전환 폭(sideX→sideXHem)을 밑단으로 갈수록 넓혀 반대 위상 전단이 삼각형을 뒤집지 않게 한다.
  const abbotSkirtOpts = { top: 1.03, hem: 0.145, pow: 0.9, legMax: 0.9, sideX: 0.06, sideXHem: 0.3, shin: 0.8, shinY0: 0.85, shinY1: 0.18 };
  // 가사(진홍 겉옷) 아래자락은 치마보다 얇고 단단한 천 → 다리 추종을 조금 줄여 각진 들뜸을 막는다
  const abbotKasayaOpts = { top: 1.03, hem: 0.505, pow: 1.4, legMax: 0.55, sideX: 0.12, shin: 0.22, shinY0: 0.60, shinY1: 0.45 };
  const abbotLegOpts = { kneeY: J("LeftLeg")[1], kneeR: 0.065, footY: J("LeftFoot")[1], footR: 0.05, hipY0: 0.90, hipY1: 1.015, hipMax: 0.35, toeZ0: 0.050, toeZ1: 0.130, toePivotZ: 0.018, toeY0: 0.115, toeY1: 0.045 };
  const abbotArmOpts = { elbowR: 0.062, wristR: 0.03, allowHand: false };
  const abbotHandArmOpts = { elbowR: 0.05, wristR: 0.028, allowHand: true };
  // 염주 거사구슬 술: 말리 밑 어태치와 같은 가중치로 고정(늘어짐 방지)
  const ABBOT_MALA_TASSEL = (() => {
    const r = new Map();
    r.set(I.get(P + "Spine2"), 0.60);
    r.set(I.get(P + "Spine"), 0.344);
    r.set(I.get(P + "Hips"), 0.056);
    return [...r.entries()];
  })();
  function abbotMalaRule(p) {
    reset();
    spineChain(p);
    const cur = [...out.entries()]; out.clear();
    for (const [j, v] of cur) out.set(j, v * 0.40);
    add("Spine2", 0.60);
    return finish();
  }

  // ---- 일반 캐릭터 ----
  const charSkirtOpts = { top: 1.05, hem: 0.34, pow: 1.0, legMax: 0.92, sideX: 0.07, sideXHem: 0.28, shin: 0.65, shinY0: 0.74, shinY1: 0.33 };
  const charLegOpts = { kneeY: J("LeftLeg")[1], kneeR: 0.06, footY: J("LeftFoot")[1], footR: 0.045, hipY0: 0.855, hipY1: 0.945, hipMax: 0.35, toeZ0: 0.048, toeZ1: 0.125, toePivotZ: 0.0, toeY0: 0.10, toeY1: 0.04 };
  const charArmOpts = { elbowR: 0.058, wristR: 0.03, allowHand: false };
  const charHandArmOpts = { elbowR: 0.05, wristR: 0.026, allowHand: true };
  /** 캐릭터는 머리·얼굴·목이 한 Part('skin') 에 들어 있어 반지름+높이로 나눈다 */
  function charSkinRule(p) {
    reset();
    const y = p[1], r = Math.hypot(p[0], p[2] - 0.004);
    const base = ss(1.575, 1.625, y);
    const radial = ss(0.046, 0.064, r) * ss(1.530, 1.556, y);
    const wHead = clamp(base + (1 - base) * radial, 0, 1);
    const nW = ss(1.485, 1.545, y);
    add("Head", wHead);
    add("Neck", (1 - wHead) * nW);
    add("Spine2", (1 - wHead) * (1 - nW));
    return finish();
  }

  // ============================================================
  //  분류기
  // ============================================================
  const CHAR_TORSO = new Set(["torso", "collar", "collar_inner", "belt", "jade", "armor", "patches", "beads", "sword_back", "sword_hilt", "gourd", "basket", "book_box"]);
  const CHAR_SKIRT = new Set(["skirt_f", "skirt_f_hem", "skirt_b", "skirt_b_hem"]);
  const CHAR_PROP = new Set(["prop_staff", "prop_fan", "prop_blade", "prop_bowl"]);
  const CHAR_HEAD_RIGID = new Set(["face", "face_f", "face_stern", "face_old", "hair_sangtu", "sangtu_pin", "hair_bun", "bun_pin", "hair_long", "hair_tie",
    "hair_bald", "beard", "mustache", "hat_satgat", "hat_gat", "hair_under_gat", "hat_hood", "hat_cap", "hair_under_cap", "helmet", "hair_under_helmet"]);

  if (kind === "abbot") {
    return function solveAbbot(p, info) {
      const tag = info.tag || "", slot = info.slot || "";
      if (ABBOT_HEAD_RIGID.has(tag)) { reset(); add("Head", 1); return finish(); }
      if (tag === "neck") return abbotNeckRule(p);
      if (tag === "mala_beads" || tag === "mala_cord" || tag === "mala_guru") return abbotMalaRule(p);
      if (tag === "mala_tassel" || slot === "mala_tassel") return ABBOT_MALA_TASSEL.map((e) => e.slice());
      if (tag === "sash_tail") return skirtRule(p, abbotSkirtOpts);
      if (tag === "skirt" || tag === "skirt_seam" || tag === "skirt_liner") return skirtRule(p, abbotSkirtOpts);
      if (tag === "kasaya_front" || tag === "kasaya_back" || tag === "kasaya_front_trim" || tag === "kasaya_back_trim")
        return p[1] >= 1.03 ? torsoRule(p) : skirtRule(p, abbotKasayaOpts);
      if (tag === "torso" || tag === "collar" || tag === "collar_inner" || tag === "sash" || tag === "kasaya_band" || tag === "kasaya_trim" || tag === "clasp")
        return torsoRule(p, { collarNeck: tag === "collar" || tag === "collar_inner" });
      if (tag === "trousers" || tag === "shoes") return legRule(p, p[0] >= 0 ? "Left" : "Right", abbotLegOpts);
      if (tag === "sleeve" || tag === "sleeve_inner") return armRule(p, p[0] >= 0 ? "Left" : "Right", abbotArmOpts);
      if (tag === "hand_r" || tag === "hand_l") { reset(); add(p[0] >= 0 ? "LeftHand" : "RightHand", 1); return finish(); }
      if (tag === "staff_shaft" || tag === "staff_metal" || /^ring\d$/.test(tag) || slot === "staff" || slot.startsWith("ring_")) {
        reset(); add("LeftHand", 1); return finish(); // +X 손(석장) = Mixamo LeftHand
      }
      return null;
    };
  }
  // kind === "character"
  return function solveCharacter(p, info) {
    const slot = info.slot || "";
    if (CHAR_TORSO.has(slot)) return torsoRule(p, { collarNeck: slot === "collar" || slot === "collar_inner" });
    if (CHAR_SKIRT.has(slot)) return skirtRule(p, charSkirtOpts);
    if (slot === "skin") return charSkinRule(p);
    if (CHAR_HEAD_RIGID.has(slot)) { reset(); add("Head", 1); return finish(); }
    if (slot === "arm_l" || slot === "arm_r") return armRule(p, p[0] >= 0 ? "Left" : "Right", charArmOpts);        // 소매 위팔
    if (slot === "grip_l" || slot === "grip_r" || slot === "cuff_l" || slot === "cuff_r")
      return armRule(p, p[0] >= 0 ? "Left" : "Right", charArmOpts);                                               // 아래팔 소매·소맷단
    if (slot === "hand_l" || slot === "hand_r") return armRule(p, p[0] >= 0 ? "Left" : "Right", charHandArmOpts);
    if (CHAR_PROP.has(slot)) { reset(); add(p[0] >= 0 ? "LeftHand" : "RightHand", 1); return finish(); }
    if (slot === "leg_l" || slot === "leg_r" || slot === "shin_l" || slot === "shin_r" || slot === "foot_l" || slot === "foot_r")
      return legRule(p, p[0] >= 0 ? "Left" : "Right", charLegOpts);
    return null;
  };
}

/**
 * Part (pos/nor/col/uv/idx) 정점마다 가중치를 풀어 스키닝 속성 배열 생성.
 * top-4 정규화(합 = 1), 미미한 가중치(<1e-3) 제거 후 재정규화.
 */
export function skinPart(part, offset, solve, info) {
  const count = part.pos.length / 3;
  const pos = new Float32Array(count * 3), nor = new Int8Array(count * 3), col = new Uint8Array(count * 3);
  const uv = part.uv && part.uv.length ? new Float32Array(count * 2) : null;
  const joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  const wide = count > 65535;
  const idx = wide ? new Uint32Array(part.idx) : new Uint16Array(part.idx);
  const ox = offset ? offset[0] : 0, oy = offset ? offset[1] : 0, oz = offset ? offset[2] : 0;
  for (let i = 0; i < count; i++) {
    const p = [part.pos[i * 3] + ox, part.pos[i * 3 + 1] + oy, part.pos[i * 3 + 2] + oz];
    pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
    for (let k = 0; k < 3; k++) {
      nor[i * 3 + k] = Math.round(clamp(part.nor[i * 3 + k], -1, 1) * 127);
      col[i * 3 + k] = Math.round(clamp(part.col[i * 3 + k], 0, 1) * 255);
    }
    if (uv) { uv[i * 2] = part.uv[i * 2]; uv[i * 2 + 1] = part.uv[i * 2 + 1]; }
    const raw = solve(p, info);
    if (!raw || !raw.length) throw new Error(`no weight rule for part tag=${info.tag} slot=${info.slot} at ${p.map((v) => v.toFixed(2))}`);
    let list = raw.map(([j, w]) => [j, w]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = list.reduce((s, e) => s + e[1], 0);
    list = list.filter((e) => e[1] / sum >= 1e-3);
    sum = list.reduce((s, e) => s + e[1], 0);
    for (let k = 0; k < 4; k++) {
      if (k < list.length) { joints[i * 4 + k] = list[k][0]; weights[i * 4 + k] = list[k][1] / sum; }
      else { joints[i * 4 + k] = 0; weights[i * 4 + k] = 0; }
    }
  }
  return { pos, nor, col, uv, joints, weights, idx, count };
}

/** 여러 Part 스키닝 결과를 하나의 프리미티브(재질 단위)로 합친다 */
export function mergeSkinnedParts(list) {
  let count = 0, ic = 0; const hasUV = !!list[0].uv;
  for (const s of list) { count += s.count; ic += s.idx.length; }
  const pos = new Float32Array(count * 3), nor = new Int8Array(count * 3), col = new Uint8Array(count * 3);
  const uv = hasUV ? new Float32Array(count * 2) : null;
  const joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  const wide = count > 65535;
  const idx = wide ? new Uint32Array(ic) : new Uint16Array(ic);
  let vo = 0, io = 0;
  for (const s of list) {
    pos.set(s.pos, vo * 3); nor.set(s.nor, vo * 3); col.set(s.col, vo * 3);
    if (uv && s.uv) uv.set(s.uv, vo * 2);
    joints.set(s.joints, vo * 4); weights.set(s.weights, vo * 4);
    for (let i = 0; i < s.idx.length; i++) idx[io + i] = s.idx[i] + vo;
    vo += s.count; io += s.idx.length;
  }
  return { pos, nor, col, uv, joints, weights, idx, count };
}

// ============================================================
//  glTF 쓰기 — 스키닝 모델 (텍스트 .gltf, base64 버퍼 내장)
// ============================================================
class GltfWriter {
  constructor() { this.nodes = []; this.meshes = []; this.accessors = []; this.bufferViews = []; this.chunks = []; this.offset = 0; this.materials = []; this.matIndex = new Map(); }
  acc(arr, type, componentType, extra = {}) {
    const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    this.bufferViews.push({ buffer: 0, byteOffset: this.offset, byteLength: buf.length });
    this.chunks.push(buf); if (pad) this.chunks.push(Buffer.alloc(pad));
    this.offset += buf.length + pad;
    this.accessors.push({ bufferView: this.bufferViews.length - 1, componentType, count: arr.length / ncomp, type, ...extra });
    return this.accessors.length - 1;
  }
  material(name, def) {
    if (!this.matIndex.has(name)) {
      this.matIndex.set(name, this.materials.length);
      this.materials.push(def);
    }
    return this.matIndex.get(name);
  }
  node(def) { this.nodes.push(def); return this.nodes.length - 1; }
  buffer() { return Buffer.concat(this.chunks); }
  finish(gltf) {
    gltf.buffers = [{ byteLength: this.buffer().length, uri: "data:application/octet-stream;base64," + this.buffer().toString("base64") }];
    return gltf;
  }
}

/** 관절 노드들(24본)을 writer.nodes 에 추가. rootNodeIdx 의 자식으로 Hips 를 붙인다 */
function addBoneNodes(w, skel, rootIdx) {
  const boneNodeIdx = new Array(BONE_COUNT);
  const childrenOf = BONE_NAMES.map(() => []);
  for (let i = 0; i < BONE_COUNT; i++) {
    const par = BONE_PARENTS[i];
    if (par) childrenOf[skel.index.get(par)].push(i);
  }
  for (let i = 0; i < BONE_COUNT; i++) {
    const def = { name: BONE_NAMES[i], translation: skel.local[i].map((v) => +v.toFixed(6)) };
    boneNodeIdx[i] = w.node(def);
  }
  for (let i = 0; i < BONE_COUNT; i++) if (childrenOf[i].length) w.nodes[boneNodeIdx[i]].children = childrenOf[i].map((c) => boneNodeIdx[c]);
  w.nodes[rootIdx].children = [...(w.nodes[rootIdx].children || []), boneNodeIdx[0]];
  return boneNodeIdx;
}

/**
 * 스키닝 모델 glTF 쓰기.
 * @param {string} outPath
 * @param {object} o
 *   generator, sceneName, rootName, skel
 *   meshNodes: [{name, primitives:[{material, pos, nor, col, uv, joints, weights, idx}]}]
 *   materials: {name: gltf material def}
 *   extras
 */
export function writeSkinnedGltf(outPath, o) {
  const w = new GltfWriter();
  const rootIdx = w.node({ name: o.rootName, children: [] });
  const stats = { tris: 0, verts: 0, meshes: 0, prims: 0, bySlot: {} };
  let maxJoint = 0, minWeightSum = Infinity, maxWeightSum = -Infinity;
  for (const mn of o.meshNodes) {
    const primitives = [];
    for (const pr of mn.primitives) {
      if (!pr.count) continue;
      let mnx = [Infinity, Infinity, Infinity], mxx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pr.count; i++) for (let k = 0; k < 3; k++) {
        const v = pr.pos[i * 3 + k];
        if (v < mnx[k]) mnx[k] = v; if (v > mxx[k]) mxx[k] = v;
      }
      for (let i = 0; i < pr.count; i++) {
        let s = 0;
        for (let k = 0; k < 4; k++) { s += pr.weights[i * 4 + k]; if (pr.joints[i * 4 + k] > maxJoint) maxJoint = pr.joints[i * 4 + k]; }
        if (s < minWeightSum) minWeightSum = s; if (s > maxWeightSum) maxWeightSum = s;
      }
      const attrs = {
        POSITION: w.acc(pr.pos, "VEC3", 5126, { min: mnx.map((v) => +v.toFixed(6)), max: mxx.map((v) => +v.toFixed(6)) }),
        NORMAL: w.acc(pr.nor, "VEC3", 5120, { normalized: true }),
        COLOR_0: w.acc(pr.col, "VEC3", 5121, { normalized: true }),
      };
      if (pr.uv) attrs.TEXCOORD_0 = w.acc(pr.uv, "VEC2", 5126);
      attrs.JOINTS_0 = w.acc(pr.joints, "VEC4", 5123);
      attrs.WEIGHTS_0 = w.acc(pr.weights, "VEC4", 5126);
      const wide = pr.idx instanceof Uint32Array;
      primitives.push({
        attributes: attrs,
        indices: w.acc(pr.idx, "SCALAR", wide ? 5125 : 5123),
        material: w.material(pr.material, o.materials[pr.material]),
      });
      stats.tris += pr.idx.length / 3; stats.verts += pr.count; stats.prims++;
      stats.bySlot[mn.name] = (stats.bySlot[mn.name] || 0) + pr.idx.length / 3;
    }
    if (!primitives.length) continue;
    w.meshes.push({ name: mn.name, primitives });
    const meshNode = w.node({ name: mn.name, mesh: w.meshes.length - 1, skin: 0, ...(mn.noShadow ? { extras: { noShadow: true } } : {}) });
    w.nodes[rootIdx].children.push(meshNode);
    stats.meshes++;
  }
  const boneNodeIdx = addBoneNodes(w, o.skel, rootIdx);
  const ibmAcc = w.acc(o.skel.ibm, "MAT4", 5126);
  const gltf = {
    asset: { version: "2.0", generator: o.generator },
    scene: 0,
    scenes: [{ name: o.sceneName, nodes: [rootIdx] }],
    nodes: w.nodes, meshes: w.meshes, materials: w.materials,
    skins: [{ name: "mixamorig_24", joints: boneNodeIdx, skeleton: boneNodeIdx[0], inverseBindMatrices: ibmAcc }],
    accessors: w.accessors, bufferViews: w.bufferViews,
    ...(o.extras ? { extras: o.extras } : {}),
  };
  const text = JSON.stringify(w.finish(gltf));
  writeFileSync(outPath, text, "utf8");
  return { bytes: Buffer.byteLength(text), ...stats, maxJoint, minWeightSum, maxWeightSum, joints: BONE_COUNT };
}

/**
 * 애니메이션 전용 glTF (공용 클립 라이브러리).
 * clips: [{ name, duration, loop, times: Float32Array, tracks: { [boneName]: Float32Array(count*4 quat) }, hips: Float32Array(count*3 translation) }]
 */
export function writeAnimsGltf(outPath, o) {
  const w = new GltfWriter();
  const rootIdx = w.node({ name: o.rootName || "shared_anims", children: [] });
  const boneNodeIdx = addBoneNodes(w, o.skel, rootIdx);
  const animations = [];
  const clipInfo = [];
  for (const clip of o.clips) {
    const times = clip.times;
    const inputAcc = w.acc(times, "SCALAR", 5126, { min: [times[0]], max: [times[times.length - 1]] });
    const channels = [], samplers = [];
    for (let b = 0; b < BONE_COUNT; b++) {
      const name = BONE_NAMES[b];
      const q = clip.tracks[name] || null;
      if (!q) continue;
      const outAcc = w.acc(q, "VEC4", 5126);
      samplers.push({ input: inputAcc, output: outAcc, interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: boneNodeIdx[b], path: "rotation" } });
    }
    if (clip.hips) {
      const outAcc = w.acc(clip.hips, "VEC3", 5126);
      samplers.push({ input: inputAcc, output: outAcc, interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: boneNodeIdx[0], path: "translation" } });
    }
    animations.push({ name: clip.name, channels, samplers });
    clipInfo.push({ name: clip.name, duration: clip.duration, loop: !!clip.loop, keys: times.length, channels: channels.length });
  }
  const gltf = {
    asset: { version: "2.0", generator: o.generator },
    scene: 0,
    scenes: [{ name: o.sceneName || "shared_anims", nodes: [rootIdx] }],
    nodes: w.nodes, animations, accessors: w.accessors, bufferViews: w.bufferViews,
    extras: { canonicalHips: CANONICAL_HIPS, bones: BONE_NAMES, clips: clipInfo, ...(o.extras || {}) },
  };
  const text = JSON.stringify(w.finish(gltf));
  writeFileSync(outPath, text, "utf8");
  return { bytes: Buffer.byteLength(text), animations: animations.length, clips: clipInfo };
}
