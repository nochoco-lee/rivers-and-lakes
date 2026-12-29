// tools/models/hero-player.mjs — 주인공 히어로 모델 빌더 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_player_skinned.gltf
//   사용법: node tools/models/hero-player.mjs
// 무기는 런타임에 손/칼집에 붙이는 강체 소품이라 여기 넣지 않는다(src/game/hero-weapons.js).
// 흔들리는 장식(sway_*)은 규격에 맞춰 본 하나에 고정해 두고, 런타임이 보조 본으로 다시 묶는다.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { add, sub, mul, norm, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { SkinBuilder, random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint } from "../../src/game/hero-face.js";
import { PALETTE, SHADE_RANGE } from "../../src/game/hero-materials.js";
import { BONE_NAMES, DEFORM_BONE_NAMES, makeSkeleton, skinPart, writeSkinnedGltf } from "./skeleton.mjs";

const PI = Math.PI, TAU = PI * 2;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

// 관절 위치 (정면 +Z, Left = +X)
const SIDE = {
  Shoulder: [0.06, 1.462, 0], Arm: [0.21, 1.43, 0], ForeArm: [0.262, 1.14, -0.006], Hand: [0.278, 0.9, 0.01],
  UpLeg: [0.092, 0.95, 0], Leg: [0.094, 0.51, 0.006], Foot: [0.094, 0.1, -0.008], ToeBase: [0.094, 0.024, 0.088], Toe_End: [0.094, 0.018, 0.164],
};
export const HERO_JOINTS = {
  "mixamorig:Hips": [0, 0.98, 0], "mixamorig:Spine": [0, 1.095, 0], "mixamorig:Spine1": [0, 1.235, 0], "mixamorig:Spine2": [0, 1.375, 0],
  "mixamorig:Neck": [0, 1.54, 0], "mixamorig:Head": [0, 1.6, 0.004],
  ...Object.fromEntries(Object.entries(SIDE).flatMap(([n, [x, y, z]]) => [["mixamorig:Left" + n, [x, y, z]], ["mixamorig:Right" + n, [-x, y, z]]])),
};

// ---------- 몸통 단면 [y, 반폭, 앞, 뒤] ----------
const TORSO = [
  [0.97, 0.146, 0.104, 0.106], [1.05, 0.13, 0.096, 0.096], [1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106],
  [1.32, 0.18, 0.127, 0.112], [1.4, 0.197, 0.122, 0.112], [1.455, 0.2, 0.103, 0.102], [1.505, 0.172, 0.086, 0.092],
  [1.545, 0.114, 0.076, 0.08], [1.572, 0.068, 0.066, 0.066],
];
const torsoPoint = (a, y, pad = 0) => {
  const [rx, rf, rb] = sample(TORSO, y), c = Math.cos(a), s = Math.sin(a);
  return [(rx + pad) * Math.sign(s) * Math.abs(s) ** 0.82, y, Math.sign(c) * Math.abs(c) ** 0.82 * ((c > 0 ? rf : rb) + pad)];
};
const frontZ = (x, y, pad = 0) => {
  const [rx, rf] = sample(TORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
  return (rf + pad) * Math.max(0, 1 - s * s) ** 0.41;
};
// 척추 사슬: 관절 높이 앞뒤로 부드럽게 넘긴다
const SPINE = [["Hips", 1.095, 0.045], ["Spine", 1.235, 0.05], ["Spine1", 1.375, 0.05], ["Spine2", 1.54, 0.025], ["Neck", 1.6, 0.025], ["Head", 9, 0.01]];
const bodyWeights = (p) => {
  let below = 1;
  return SPINE.map(([bone, top, half]) => {
    const up = smooth(top - half, top + half, p[1]), w = below * (1 - up);
    below *= up;
    return [bone, w];
  });
};
// 가슴·배의 천 주름: 각도·높이에 따른 반지름 변화와 그늘
const foldTorso = (a, y) => {
  const waist = Math.exp(-(((y - 1.13) / 0.075) ** 2)), pit = Math.exp(-(((y - 1.31) / 0.09) ** 2)) * Math.abs(Math.sin(a));
  return Math.sin(a * 13 + Math.sin(y * 31)) * 0.0042 * waist + Math.sin(y * 95 + a * 5) * 0.0035 * pit;
};

function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), {
    w: bodyWeights,
    color: (p) => {
      const a = Math.atan2(p[0], p[2]), f = foldTorso(a, p[1]);
      return clamp(1 + f * 38 - 0.3 * Math.exp(-(((p[1] - 1.115) / 0.02) ** 2)), 0.55, 1.12);
    },
  });
  // 겉옷 위를 따라 붙는 띠 (깃·가슴끈). points = [[x, y], ...]
  const band = (mat, points, width, pad, thick = 0.004) => {
    const pts = spline(points.map(([x, y]) => [x, y, 0]), 8);
    let len = 0;
    const lens = pts.map((p, i) => (len += i ? Math.hypot(...sub(p, pts[i - 1])) : 0));
    const rows = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), side = [-t[1], t[0], 0];
      return [-0.5, -0.36, 0, 0.36, 0.5].map((k) => {
        const q = add(p, mul(side, k * width));
        return [q[0], q[1], frontZ(q[0], q[1], pad) + (Math.abs(k) < 0.45 ? thick : 0)];
      });
    });
    b.grid(mat, rows, { w: bodyWeights, ref: (m) => [m[0], m[1], 0], uv: (p, j, i) => [lens[j] / 0.09, i / 4] });
  };
  // 속깃(흰색) → 겉깃(비단). 왼쪽 깃이 오른쪽 옆구리로 여며지는 교령
  band("inner", [[-0.05, 1.572], [-0.033, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.028, 0.009);
  band("inner", [[0.05, 1.572], [0.034, 1.495], [0.008, 1.42], [-0.028, 1.355]], 0.028, 0.012);
  band("trim", [[-0.068, 1.566], [-0.052, 1.49], [-0.025, 1.425], [0.012, 1.36]], 0.032, 0.014);
  band("trim", [[0.07, 1.566], [0.056, 1.49], [0.026, 1.41], [-0.03, 1.31], [-0.082, 1.2], [-0.118, 1.1]], 0.036, 0.018);
  // 목 뒤 깃
  b.grid("trim", [[0.07, 1.55], [0.064, 1.592]].map(([r, y]) => range(24, (t) => {
    const a = 0.85 + t * (TAU - 1.7);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
  })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  // 등검·짐을 거는 가죽 가슴끈
  band("leather", [[-0.175, 1.44], [-0.09, 1.34], [0.02, 1.22], [0.12, 1.13]], 0.026, 0.024);
  b.ellipsoid("gold", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.03)], [0.02, 0.02, 0.007], { w: bodyWeights });
  b.ellipsoid("jade", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.036)], [0.008, 0.008, 0.004], { w: bodyWeights });
  // 골반(자락이 벌어져도 비지 않게)
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.095, 0.095], { w: () => [["Hips", 1]] });
}

function buildBelt(b, sway) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  const up = bodyWeights;
  b.grid("leatherDark", [ring(1.038, 0.006), ring(1.045, 0.017), ring(1.115, 0.017), ring(1.122, 0.006)], { w: up });
  b.grid("trim", [ring(1.055, 0.0185), ring(1.068, 0.022), ring(1.092, 0.022), ring(1.105, 0.0185)], {
    w: up, uv: (p, j, i) => [i / 6, 0.12 + j * 0.25] });
  for (const y of [1.047, 1.113]) b.tube("gold", ring(y, 0.019), () => 0.0036, { seg: 6, caps: false, w: up, up: [0, 1, 0] });
  // 앞 장식판
  const z = frontZ(0, 1.08, 0.024);
  b.ellipsoid("gold", [0, 1.08, z], [0.043, 0.037, 0.012], { w: up, seg: 24 });
  b.ellipsoid("lacquer", [0, 1.08, z + 0.008], [0.029, 0.025, 0.007], { w: up, seg: 20 });
  b.ellipsoid("jade", [0, 1.08, z + 0.013], [0.017, 0.015, 0.006], { w: up, seg: 16 });
  // 붉은 매듭과 늘어지는 띠 두 가닥
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.02, 1.042, 0.122], [s * 0.046, 0.97, 0.155], [s * 0.052, 0.82, 0.186],
      [s * 0.066, 0.66, 0.212], [s * 0.072, 0.55 + (s > 0 ? 0.05 : 0), 0.225]], 6);
    const w = () => [["Hips", 1]], tail = sway["sash_" + k];
    tail.grid("sash", path.map((p, i) => {
      const half = 0.017 + (i / path.length) * 0.012;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 3) * 0.004]);
    }), { w, ref: (m) => [m[0], m[1], 0] });
    const end = path[path.length - 1];
    for (let f = -2; f <= 2; f++)
      tail.tube("gold", [[end[0] + f * 0.011, end[1], end[2]], [end[0] + f * 0.012, end[1] - 0.04, end[2] + 0.004]],
        (t) => 0.004 - t * 0.0025, { seg: 5, w, up: [1, 0, 0] });
  }
  b.ellipsoid("sash", [0.004, 1.043, frontZ(0, 1.043, 0.028)], [0.03, 0.022, 0.018], { w: up });
  // 옥패와 술
  const hang = () => [["Hips", 1]];
  sway.jade.tube("sash", [[0.108, 1.04, 0.115], [0.115, 0.97, 0.15], [0.118, 0.905, 0.168]], () => 0.0035, { seg: 6, w: hang });
  sway.jade.tube("jade", range(24, (t) => [0.118 + Math.sin(t * TAU) * 0.022, 0.878 + Math.cos(t * TAU) * 0.022, 0.17]), () => 0.0085,
    { seg: 8, caps: false, w: hang, up: [0, 0, 1] });
  sway.jade.ellipsoid("gold", [0.119, 0.845, 0.172], [0.01, 0.012, 0.01], { w: hang });
  sway.jade.tube("sash", [[0.119, 0.842, 0.172], [0.122, 0.79, 0.178], [0.124, 0.73, 0.182]], (t) => 0.007 + t * 0.013,
    { seg: 14, w: hang, wave: (a) => 1 + 0.22 * Math.sin(a * 7) });
}

// ---------- 도포 자락: 앞 두 폭 + 뒤 폭. 다리를 따라 매끄럽게 휜다 ----------
const SKIRT_TOP = 1.05, HEM = 0.43;
function skirtPoint(a, t, pad = 0) {
  const flare = t ** 0.82, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * (0.085 * Math.sin(a * 11 + 0.6) + 0.03 * Math.sin(a * 23));
  const rx = mix(0.142, 0.262, flare) * pleat + pad, rz = mix(c > 0 ? 0.107 : 0.11, c > 0 ? 0.2 : 0.225, flare) * pleat + pad;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(SKIRT_TOP, HEM + (c < 0 ? -0.03 : 0), t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}
const skirtWeights = (front) => (p) => {
  const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
  const leg = smooth(0.04, 0.72, t) * (front ? 0.82 : 0.6) + smooth(0, 0.5, t) * (front ? 0.06 : 0.14);
  const left = smooth(-0.07, 0.07, p[0]), knee = smooth(0.56, 0.42, p[1]) * 0.3;
  return [["Hips", 1 - leg], ["LeftUpLeg", leg * left * (1 - knee)], ["LeftLeg", leg * left * knee],
    ["RightUpLeg", leg * (1 - left) * (1 - knee)], ["RightLeg", leg * (1 - left) * knee]];
};
const pleatShade = (p, t) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(0.93 + t * (0.17 * Math.sin(a * 11 + 0.6) + 0.05 * Math.sin(a * 23)), 0.66, 1.12) * (1 - 0.22 * Math.exp(-t * 14));
};
function buildSkirt(b) {
  const panels = [[0.035, 1.5, true], [-1.5, -0.035, true], [1.56, TAU - 1.56, false]];
  for (const [from, to, front] of panels) {
    const cols = front ? 26 : 56, w = skirtWeights(front);
    const tOf = (p) => clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
    const sheet = (mat, ts, a0, a1, pad, extra = {}) => b.grid(mat,
      ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t, pad))), { w, ref: (m) => [0, m[1], 0], ...extra });
    sheet("robe", range(22, (t) => t), from, to, 0, { color: (p) => pleatShade(p, tOf(p)) });
    sheet("robeDark", range(12, (t) => t * 0.93), from, to, -0.006, { color: () => 0.7 }); // 안감
    sheet("trim", [0.885, 0.92, 0.96, 1.004], from, to, 0.0045, { uv: (p, j, i) => [i / (front ? 6 : 6.5), j / 3] });
    // 트임 가장자리 선
    for (const [a, dir] of [[from, 1], [to, -1]])
      b.grid("trim", range(20, (t) => [0, 0.5, 1].map((k) => skirtPoint(a + dir * k * 0.085, t * 0.9, 0.006))),
        { w, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [j / 3.2, i / 2] });
  }
  // 속자락(흰색): 트임 사이로 살짝 보인다
  b.grid("inner", range(8, (t) => range(20, (u) => skirtPoint(mix(-0.55, 0.55, u), t * 0.78, -0.017))),
    { w: skirtWeights(true), ref: (m) => [0, m[1], 0], color: () => 0.86 });
}

// ---------- 팔: 넉넉한 윗소매 → 가죽 비구 → 손 ----------
function buildArm(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const fore = side + "ForeArm", arm = side + "Arm", shoulder = side + "Shoulder", wrist = side + "Hand";
  const armW = (p) => {
    const top = smooth(1.475, 1.385, p[1]) + smooth(0.19, 0.25, p[0] * s) * 0.5, sh = clamp(top, 0, 1);
    const el = smooth(1.2, 1.085, p[1]);
    return [["Spine2", (1 - sh) * 0.45], [shoulder, (1 - sh) * 0.55], [arm, sh * (1 - el)], [fore, sh * el]];
  };
  const path = spline([[s * 0.13, 1.45, -0.004], [s * 0.19, 1.45, -0.004], [s * 0.232, 1.39, -0.004], [s * 0.248, 1.27, -0.006],
    [s * 0.262, 1.14, -0.006], [s * 0.268, 1.07, -0.002], [s * 0.272, 1.025, 0]], 7);
  const radius = (p) => sample([[1.0, 0.04], [1.035, 0.05], [1.075, 0.07], [1.14, 0.064], [1.2, 0.057], [1.3, 0.055],
    [1.39, 0.054], [1.45, 0.048], [1.47, 0.03]], p[1])[0];
  const fold = (a, y) => 1 + Math.sin(y * 150 + a * 2) * 0.055 * Math.exp(-(((y - 1.12) / 0.07) ** 2)) + Math.sin(a * 5 + y * 20) * 0.035;
  b.tube("robe", path, (t, i) => radius(path[i]) * (i < 4 ? 0.7 + i * 0.09 : 1), {
    seg: 28, caps: false, up: [0, 0, 1], w: armW, wave: (a, t) => fold(a, path[Math.round(t * (path.length - 1))][1]),
    color: (p) => clamp(1 + Math.sin(p[1] * 150) * 0.14 * Math.exp(-(((p[1] - 1.12) / 0.07) ** 2)), 0.75, 1.1),
  });
  // 소매 끝단
  const cuffAt = (y, r) => range(28, (t) => [s * 0.271 + Math.cos(t * TAU) * r, y, Math.sin(t * TAU) * r]);
  b.grid("trim", [cuffAt(1.05, 0.066), cuffAt(1.035, 0.056), cuffAt(1.02, 0.045)], { w: armW, uv: (p, j, i) => [i / 7, j / 2] });
  // 비구(팔목 보호대)
  const bracer = spline([[s * 0.265, 1.085, -0.003], [s * 0.272, 1.01, 0], [s * 0.277, 0.945, 0.006], [s * 0.279, 0.9, 0.009]], 6);
  const bw = (p) => [[fore, 1]];
  const br = (y) => sample([[0.895, 0.031], [0.95, 0.034], [1.05, 0.045], [1.09, 0.044]], y)[0];
  b.tube("leather", bracer, (t, i) => br(bracer[i][1]), { seg: 24, caps: false, up: [0, 0, 1], w: bw });
  for (const y of [0.915, 0.985, 1.055]) {
    const x = s * sample([[0.915, 0.278], [0.985, 0.2735], [1.055, 0.268]], y)[0], r = br(y) + 0.003;
    b.tube("gold", range(28, (t) => [x + Math.cos(t * TAU) * r, y, 0.003 + Math.sin(t * TAU) * r]), () => 0.0036,
      { seg: 6, caps: false, w: bw, up: [0, 1, 0] });
  }
  for (let i = 0; i < 4; i++) { // 가죽끈 X자 매듭
    const y = 0.928 + i * 0.033;
    for (const d of [1, -1])
      b.tube("leatherDark", [[s * (0.277 + br(y) + 0.002), y, -0.014 * d], [s * (0.275 + br(y) + 0.004), y + 0.024, 0.02 * d]],
        () => 0.0028, { seg: 5, w: bw, up: [0, 1, 0] });
  }
  // 손: 손바닥 + 마디가 있는 손가락. 오른손은 칼자루를 감아쥔다
  const curl = s < 0 ? 1 : 0.45, hx = s * 0.28; // 오른손(−X)은 칼자루를 감아쥔다
  const hw = (p) => { const h = smooth(0.915, 0.875, p[1]); return [[fore, 1 - h], [wrist, h]]; };
  b.tube("hand", [[hx, 0.91, 0.008], [hx, 0.882, 0.01], [hx + s * 0.003, 0.853, 0.012], [hx + s * 0.002, 0.828, 0.012]],
    (t) => [mix(0.022, 0.017, t), mix(0.027, 0.039, Math.sin(t * PI * 0.65))], { seg: 16, up: [1, 0, 0], w: hw });
  for (let f = 0; f < 4; f++) {
    const z = 0.04 - f * 0.0188, len = [0.95, 1.05, 1, 0.82][f];
    const p0 = [hx + s * 0.004, 0.838, z], p1 = [hx + s * (0.008 - curl * 0.006), 0.8 + (1 - len) * 0.02, z * 1.02];
    const p2 = [hx - s * (0.004 + curl * 0.02), mix(0.772, 0.797, curl), z * 1.02];
    const p3 = [hx - s * (0.008 + curl * 0.022), mix(0.752, 0.826, curl), z];
    b.tube("hand", spline([p0, p1, p2, p3], 5), (t) => mix(0.0096, 0.007, t) * (1 + 0.1 * Math.max(0, Math.sin(t * PI * 3))),
      { seg: 10, up: [0, 0, 1], w: hw });
  }
  b.tube("hand", spline([[hx - s * 0.008, 0.885, 0.03], [hx - s * 0.016, 0.852, 0.052], [hx - s * (0.02 + curl * 0.01), 0.824, 0.05],
    [hx - s * (0.018 + curl * 0.02), 0.808, 0.042 - curl * 0.008]], 5), (t) => mix(0.0145, 0.008, t),
    { seg: 10, up: [0, 0, 1], w: hw });
  // 어깨 견갑 (왼쪽 어깨 = +x): 겹쳐 내려오는 가죽판 + 금테
  if (s > 0) {
    const pw = () => [[shoulder, 0.35], [arm, 0.65]];
    for (let i = 0; i < 3; i++) {
      const cx = 0.216 + i * 0.014, cy = 1.432 - i * 0.052, rx = 0.082 - i * 0.004, rz = 0.086 - i * 0.005;
      const rows = range(8, (v) => range(20, (u) => {
        const a = mix(-PI * 0.52, PI * 0.52, u), e = mix(0.04, 1.72, v);
        return [cx + Math.sin(e) * rx * Math.cos(a * 0.35), cy + Math.cos(e) * 0.064 - 0.008, Math.sin(a) * rz * (0.55 + 0.45 * Math.sin(e))];
      }));
      b.grid(i === 1 ? "leatherDark" : "leather", rows, { w: pw, ref: [cx - 0.05, cy - 0.06, 0] });
      b.tube("gold", rows[rows.length - 1], () => 0.0045, { seg: 6, w: pw, up: [0, 1, 0] });
      for (const u of [3, 17]) b.ellipsoid("gold", rows[6][u], [0.007, 0.007, 0.007], { seg: 8, rings: 6, w: pw });
    }
  }
}

// ---------- 다리: 바지 + 무릎 높이 가죽 장화 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const w = (p) => { const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]); return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]]; };
  const path = spline([[s * 0.085, 0.985, 0], [s * 0.092, 0.82, 0.004], [s * 0.094, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [s * 0.094, 0.43, 0], [s * 0.094, 0.36, 0]], 6);
  b.tube("trousers", path, (t, i) => sample([[0.36, 0.052], [0.41, 0.076], [0.47, 0.067], [0.52, 0.06], [0.66, 0.068], [0.85, 0.078],
    [0.985, 0.07]], path[i][1])[0], {
    seg: 22, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.05 * Math.sin(a * 4 + t * 30) * smooth(0.55, 0.85, t),
  });
  const sw = (p) => {
    const foot = smooth(0.15, 0.08, p[1]), toe = foot * smooth(0.065, 0.11, p[2]);
    return [[shin, 1 - foot], [side + "Foot", foot - toe], [side + "ToeBase", toe]];
  };
  const x = s * 0.094;
  const boot = spline([[x, 0.42, 0], [x, 0.33, -0.004], [x, 0.22, -0.004], [x, 0.13, -0.006], [x, 0.075, -0.004]], 5);
  const br = (y) => sample([[0.07, 0.049], [0.13, 0.046], [0.24, 0.057], [0.34, 0.063], [0.42, 0.062]], y)[0];
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]), { seg: 22, caps: false, w: sw });
  const loop = (mat, y, extra, r) => b.tube(mat, range(24, (t) => [x + Math.cos(t * TAU) * (br(y) + extra), y,
    Math.sin(t * TAU) * (br(y) + extra) - 0.003]), () => r, { seg: 8, caps: false, w: sw, up: [0, 1, 0] });
  loop("leather", 0.415, 0.004, 0.011); loop("gold", 0.403, 0.008, 0.003);
  loop("leather", 0.29, 0.002, 0.007); loop("leather", 0.17, 0.002, 0.007);
  for (const y of [0.29, 0.17]) b.ellipsoid("gold", [x + s * (br(y) + 0.008), y, 0.004], [0.006, 0.012, 0.012], { seg: 8, rings: 6, w: sw });
  // 발: 뒤꿈치→코 단면. 코끝이 살짝 들린 화(靴)
  const sec = [[-0.064, 0.026, 0.05, 0.012], [-0.045, 0.046, 0.094, 0.008], [-0.005, 0.052, 0.108, 0.008], [0.04, 0.052, 0.08, 0.008],
    [0.09, 0.05, 0.056, 0.008], [0.125, 0.04, 0.046, 0.012], [0.15, 0.022, 0.036, 0.024], [0.162, 0.004, 0.03, 0.034]];
  const ring = ([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
    const mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.7 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.7 * h, z];
  });
  const foot = [ring([-0.066, 0.002, 0.04, 0.03]), ...sec.map(ring)];
  b.grid("leatherDark", foot, { w: sw });
  b.grid("leather", sec.map(([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU;
    return [x + Math.cos(a) * (rx + 0.004), bot + 0.004 + Math.sin(a) * 0.012, z];
  })), { w: sw });
}

// ---------- 머리카락: 두피 + 쓸어올린 결 + 앞머리 + 길게 묶은 뒷머리 ----------
const HAIRLINE = [[0, 1.813], [22, 1.81], [42, 1.798], [56, 1.782], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.627], [180, 1.62]];
const KNOT = [0, 1.872, -0.062];
function buildHair(b, sway) {
  const head = () => [["Head", 1]];
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const cols = 96;
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(cols, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    const lift = 0.0012 + smooth(0, 0.2, t) * 0.0095 + Math.sin(a * 37 + t * 4) * 0.0014 * Math.min(1, j);
    return headPoint(a, y, lift, false);
  }));
  b.grid("hair", scalp, { w: head, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9] });
  const rnd = random(31);
  const lock = (mat, pts, radius, w = head, steps = 6, up = [1, 0, 0], into = b) => {
    const path = spline(pts, steps);
    into.tube(mat, path, radius, { seg: 8, w, up, uv: (p, j, i) => [i / 8 + pts[1][0] * 7, j / path.length] });
  };
  const flat = (width, thick) => (t) => {
    const k = Math.max(0.06, Math.sin(PI * (0.14 + t * 0.86)) ** 0.7);
    return [width * k, thick * k];
  };
  // 헤어라인에서 상투로 쓸어 올린 결
  for (let i = 0; i < 46; i++) {
    const a = ((i + 0.5) / 46) * TAU - PI + (rnd() - 0.5) * 0.08, y0 = lineAt(a) + 0.004;
    const mid = headPoint(a * 0.93, mix(y0, 1.869, 0.45), 0.014, false);
    const near = headPoint(a * 0.85, mix(y0, 1.869, 0.8), 0.016, false);
    lock("hair", [headPoint(a, y0, 0.004, false), mid, near, [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.02]],
      flat(0.0085, 0.0035), head, 5, [Math.cos(a), 0, -Math.sin(a)]);
  }
  // 상투 고무줄 뭉치와 속발관
  b.ellipsoid("hair", [0, 1.888, -0.07], [0.038, 0.032, 0.04], { w: head, seg: 24 });
  const crownRing = (y, rx, rz) => range(28, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.008, -0.07 + Math.cos(t * TAU) * rz]);
  b.grid("gold", [crownRing(1.884, 0.042, 0.044), crownRing(1.906, 0.038, 0.04), crownRing(1.928, 0.03, 0.03)], { w: head });
  for (const y of [1.884, 1.928]) b.tube("gold", crownRing(y, y > 1.9 ? 0.03 : 0.043, y > 1.9 ? 0.03 : 0.045), () => 0.0032,
    { seg: 6, caps: false, w: head, up: [0, 1, 0] });
  b.ellipsoid("jade", [0, 1.902, -0.028], [0.011, 0.014, 0.006], { w: head });
  b.ellipsoid("hair", [0, 1.93, -0.07], [0.024, 0.02, 0.024], { w: head });
  b.tube("gold", [[-0.068, 1.908, -0.07], [0.068, 1.908, -0.07]], () => 0.0042, { seg: 8, w: head, up: [0, 1, 0] });
  for (const s of [-1, 1]) b.ellipsoid("jade", [s * 0.072, 1.908, -0.07], [0.009, 0.009, 0.009], { w: head });
  // 앞머리: 가르마에서 양쪽 뺨 옆으로 흘러내린다
  for (const s of [-1, 1]) {
    const L = (pts, w, t) => lock("hair", pts.map(([x, y, z]) => [s * x, y, z]), flat(w, t), head, 8, [1, 0, 0]);
    L([[0.012, 1.848, 0.07], [0.046, 1.832, 0.083], [0.076, 1.79, 0.07], [0.088, 1.725, 0.052], [0.087, 1.66, 0.05], [0.08, 1.648, 0.058]], 0.0085, 0.003);
    L([[0.004, 1.852, 0.068], [0.035, 1.842, 0.084], [0.066, 1.812, 0.078], [0.084, 1.765, 0.058], [0.093, 1.71, 0.034]], 0.009, 0.003);
    L([[0.022, 1.846, 0.072], [0.058, 1.82, 0.084], [0.079, 1.768, 0.072], [0.084, 1.71, 0.067], [0.076, 1.668, 0.072]], 0.0042, 0.0018);
    L([[0.074, 1.79, 0.03], [0.086, 1.745, 0.026], [0.087, 1.69, 0.022], [0.082, 1.64, 0.02]], 0.0075, 0.003);
  }
  // 가르마에서 관자놀이로 비껴 넘긴 앞머리: 이마 모서리를 덮어 M자 헤어라인을 만든다
  const onHead = (s, pts) => pts.map(([deg, y, pad]) => headPoint(s * deg * PI / 180, y, pad, false));
  for (const s of [-1, 1]) {
    lock("hair", onHead(s, [[1, 1.858, 0.008], [14, 1.838, 0.008], [30, 1.822, 0.008], [46, 1.802, 0.008], [60, 1.772, 0.008], [68, 1.735, 0.008], [70, 1.7, 0.007]]),
      flat(0.0125, 0.0032), head, 6, [0, 1, 0]);
    lock("hair", onHead(s, [[2, 1.852, 0.006], [16, 1.827, 0.006], [28, 1.808, 0.006], [38, 1.792, 0.006], [50, 1.772, 0.007], [60, 1.744, 0.007]]),
      flat(s > 0 ? 0.009 : 0.0075, 0.0024), head, 6, [0, 1, 0]);
    lock("hair", onHead(s, [[30, 1.85, 0.012], [52, 1.822, 0.012], [68, 1.786, 0.012], [76, 1.748, 0.011], [78, 1.705, 0.01]]),
      flat(0.014, 0.004), head, 6, [0, 1, 0]);
  }
  // 뒤로 길게 늘어뜨린 머리 다발
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * TAU, r = i % 3 === 0 ? 0.55 : 1, jx = Math.sin(a) * r, jz = Math.cos(a) * r;
    const end = 1.18 + rnd() * 0.2;
    lock("hair", [[jx * 0.018, 1.892, -0.08 + jz * 0.014], [jx * 0.034, 1.89 + jz * 0.012, -0.135], [jx * 0.05, 1.8, -0.175 + jz * 0.02],
      [jx * 0.066, 1.65, -0.172 + jz * 0.022], [jx * 0.074 + (rnd() - 0.5) * 0.02, 1.48, -0.168 + jz * 0.02],
      [jx * 0.062 + (rnd() - 0.5) * 0.04, end + 0.1, -0.172 + jz * 0.018], [jx * 0.044, end, -0.182]],
      flat(0.017 + rnd() * 0.007, 0.0075), head, 6, [1, 0, 0], sway.tail);
  }
  // 붉은 머리끈
  b.tube("sash", range(28, (t) => [Math.sin(t * TAU) * 0.033, 1.891 + Math.cos(t * TAU) * 0.031, -0.108 - Math.cos(t * TAU) * 0.004]),
    () => 0.0085, { seg: 8, caps: false, w: head, up: [0, 0, 1] });
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.022, 1.89, -0.116], [s * 0.052, 1.855, -0.19], [s * 0.078, 1.76, -0.232],
      [s * 0.092, 1.63, -0.232], [s * (0.1 + s * 0.012), 1.5 + s * 0.04, -0.245]], 7);
    sway.ribbon.grid("sash", path.map((p, i) => {
      const half = 0.009 + Math.sin((i / path.length) * PI) * 0.007 + (i / path.length) * 0.006;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1] + u * half * 0.2 * s, p[2] - (u ? 0 : 0.003)]);
    }), { w: head, ref: (m) => [m[0], m[1], 0] });
  }
}

// ---------- 삿갓 (위장할 때만) ----------
function buildSatgat(b) {
  const w = () => [["Head", 1]];
  const cone = [[0.36, 1.8], [0.29, 1.846], [0.2, 1.9], [0.1, 1.972], [0.012, 2.02]];
  const ring = (r, y) => range(48, (t) => [Math.cos(t * TAU) * r, y, Math.sin(t * TAU) * r]);
  b.grid("bamboo", cone.map(([r, y]) => ring(r, y)), { ref: [0, 1.67, 0], w, uv: (p, j, i) => [i / 8, j / 4] });
  b.grid("wood", [[0.355, 1.794], [0.24, 1.852], [0.11, 1.9]].map(([r, y]) => ring(r, y)), { w, ref: [0, 2.17, 0] });
  for (const [r, y] of [[0.36, 1.8], [0.2, 1.902]]) b.tube("wood", ring(r + 0.003, y), () => 0.006, { seg: 6, caps: false, w, up: [0, 1, 0] });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    b.tube("wood", cone.map(([r, y]) => [Math.cos(a) * (r + 0.002), y + 0.003, Math.sin(a) * (r + 0.002)]), () => 0.0032, { seg: 5, w });
  }
  b.ellipsoid("wood", [0, 2.026, 0], [0.024, 0.018, 0.024], { w });
}

// ---------- 조립 · 내보내기 ----------
const boneIndex = Object.fromEntries(BONE_NAMES.map((n, i) => [n.replace("mixamorig:", ""), i]));
const make = () => new SkinBuilder(boneIndex);

/** SkinBuilder 묶음 → glTF 프리미티브 목록(재질 단위) */
function primitives(builder) {
  const list = [];
  for (const [material, p] of builder.parts) {
    const part = { pos: p.pos, nor: p.nor, uv: p.uv, idx: p.idx, col: p.col.map((v) => v / SHADE_RANGE) };
    let v = 0;
    const solve = () => { const at = v++ * 4; return [0, 1, 2, 3].map((k) => [p.si[at + k], p.sw[at + k]]).filter((e) => e[1] > 0); };
    list.push({ material, ...skinPart(part, null, solve, { tag: material, slot: "hero" }) });
  }
  return list;
}

export function buildAll() {
  const body = make(), blink = make(), satgat = make();
  const sway = { tail: make(), ribbon: make(), sash_l: make(), sash_r: make(), jade: make() };
  buildTorso(body); buildBelt(body, { sash_l: sway.sash_r, sash_r: sway.sash_l, jade: sway.jade }); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink); buildHair(body, sway); buildSatgat(satgat);
  return { body, blink, satgat, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

function materialDefs() {
  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return Object.fromEntries(Object.entries(PALETTE).map(([name, [hex, rough, metal]]) => [name, {
    name, doubleSided: true, extras: { smooth: true, hero: true },
    pbrMetallicRoughness: {
      baseColorFactor: [...[16, 8, 0].map((s) => +Math.min(1, linear(((hex >> s) & 255) / 255) * SHADE_RANGE).toFixed(4)), 1],
      metallicFactor: metal, roughnessFactor: rough,
    },
  }]));
}

const groups = buildAll();
const meshNodes = Object.entries(groups).map(([name, b]) => ({ name, primitives: primitives(b), noShadow: name === "blink" }));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "models", "hero_player_skinned.gltf");
const stats = writeSkinnedGltf(out, {
  generator: "ganghohaeng hero-player.mjs", sceneName: "hero_player_skinned", rootName: "hero_player_skinned",
  skel: makeSkeleton(HERO_JOINTS), meshNodes, materials: materialDefs(),
  extras: { rig: "mixamo-24-shared", bones: BONE_NAMES, deformBones: DEFORM_BONE_NAMES, front: "+Z", leftAxis: "+X" },
});
console.log(`hero_player_skinned.gltf: ${stats.tris} tris, ${stats.verts} verts, ${(stats.bytes / 1024 / 1024).toFixed(2)} MB`);
