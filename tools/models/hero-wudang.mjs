// tools/models/hero-wudang.mjs — 무당파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_wudang_master_skinned.gltf
//   사용법: node tools/models/hero-wudang.mjs
// 노도사(老道士): 백발 상투와 연화관, 긴 흰 눈썹·수염, 흰 도포 위에 남색 학창의,
// 등에는 태극검과 태극·팔괘 문장, 왼손에는 불진(拂塵).
import { add, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS, WHISK_TIP, POMMEL } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero } from "./hero-kit.mjs";

const DEF = HERO_NPCS.wudang_sect_master;
const headW = () => [["Head", 1]];
const hipsW = () => [["Hips", 1]];
const center = (m) => [0, m[1], 0];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };

// ---------- 몸통: 흰 도포 + 앞이 트인 남색 학창의 ----------
const openAt = (y) => mix(0.4, 0.5, smooth(1.02, 1.25, y)) + smooth(1.43, 1.56, y) * 0.3; // 학창의 앞트임 각도
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 34 - 0.22 * Math.exp(-(((p[1] - 1.12) / 0.025) ** 2)), 0.62, 1.1);
  };
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  // 학창의 몸판
  const coatPad = (a, y) => 0.013 + foldTorso(a, y) * 0.7;
  const coatYs = range(34, (t) => mix(1.02, 1.568, t));
  b.grid("robeDark", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, coatPad(a, y));
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1]) // 앞섶을 따라 내려오는 비단 선
    b.grid("trim", coatYs.map((y) => [0, 0.07, 0.14, 0.2].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.019 + (k > 0.02 && k < 0.19 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("inner", [[-0.052, 1.572], [-0.034, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.028, 0.009);
  band("inner", [[0.052, 1.572], [0.035, 1.495], [0.008, 1.42], [-0.03, 1.35]], 0.028, 0.012);
  band("robeDark", [[-0.07, 1.566], [-0.054, 1.49], [-0.026, 1.425], [0.012, 1.36]], 0.022, 0.014);
  band("robeDark", [[0.072, 1.566], [0.058, 1.49], [0.028, 1.41], [-0.028, 1.31], [-0.078, 1.2], [-0.11, 1.11]], 0.024, 0.017);
  // 목 뒤 깃
  for (const [mat, r0, r1, y0, y1] of [["trim", 0.079, 0.073, 1.545, 1.594], ["inner", 0.07, 0.064, 1.555, 1.6]])
    b.grid(mat, [[r0, y0], [r1, y1]].map(([r, y]) => range(24, (t) => {
      const a = 0.85 + t * (TAU - 1.7);
      return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
    })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  // 검을 멘 가죽 끈
  band("leather", [[-0.17, 1.45], [-0.095, 1.34], [0.01, 1.22], [0.11, 1.13]], 0.022, 0.03);
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.095, 0.095], { w: hipsW });
  buildEmblem(b);
}

/** 등판 태극·팔괘 문장: 몸통 뒷면을 따라 붙는 둥근 판 */
function buildEmblem(b) {
  const R = 0.112, yc = 1.245;
  const back = (x, y) => {
    const [rx, , rb] = sample([[1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106], [1.32, 0.18, 0.127, 0.112],
      [1.4, 0.197, 0.122, 0.112], [1.455, 0.2, 0.103, 0.102]], y);
    const pad = 0.019, s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
    return [x, y, -(rb + pad) * Math.max(0, 1 - s * s) ** 0.41];
  };
  b.grid("emblem", range(16, (v) => range(16, (u) => back((u - 0.5) * 2 * R, yc + (v - 0.5) * 2 * R))),
    { w: bodyWeights, ref: [0, yc, 0.1], uv: (p) => [0.5 - p[0] / (2 * R), (p[1] - yc + R) / (2 * R)] });
}

// ---------- 허리띠: 넓은 황동색 띠 + 태극 장식 + 길게 늘어진 두 가닥 ----------
function buildSash(b, sway) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.03, 0.012), ring(1.038, 0.023), ring(1.075, 0.026), ring(1.112, 0.023), ring(1.12, 0.012)],
    { w: bodyWeights, color: (p, j) => (j === 2 ? 1.06 : 0.86) });
  for (const y of [1.04, 1.11]) b.tube("leatherDark", ring(y, 0.0245), () => 0.0028, { seg: 5, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const z = torsoPoint(0, 1.075, 0.03)[2];
  b.ellipsoid("gold", [0, 1.075, z], [0.038, 0.038, 0.01], { w: bodyWeights, seg: 24 });
  b.ellipsoid("inner", [-0.009, 1.075, z + 0.006], [0.02, 0.028, 0.008], { w: bodyWeights, seg: 16 });
  b.ellipsoid("lacquer", [0.009, 1.075, z + 0.006], [0.02, 0.028, 0.008], { w: bodyWeights, seg: 16 });
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.022, 1.035, 0.128], [s * 0.045, 0.97, 0.158], [s * 0.052, 0.82, 0.18],
      [s * 0.062, 0.66, 0.2], [s * 0.066, 0.5 + (s > 0 ? 0.06 : 0), 0.21]], 6);
    const tail = sway["sash_" + k];
    tail.grid("sash", path.map((p, i) => {
      const half = 0.016 + (i / path.length) * 0.012;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 3) * 0.004]);
    }), { w: hipsW, ref: (m) => [m[0], m[1], 0] });
    const end = path[path.length - 1];
    for (let f = -3; f <= 3; f++)
      tail.tube("sash", [[end[0] + f * 0.008, end[1] + 0.002, end[2]], [end[0] + f * 0.0095, end[1] - 0.045, end[2] + 0.003]],
        (t) => 0.0034 - t * 0.002, { seg: 5, w: hipsW, up: [1, 0, 0], color: () => 0.85 });
  }
}

// ---------- 자락: 발목까지 내려오는 흰 도포 + 앞이 트인 남색 학창의 ----------
const TOP = 1.05, HEM = 0.11, COAT_HEM = 0.17;
const robeWeights = (p) => {
  const t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  const front = smooth(-0.08, 0.05, p[2]);
  const leg = smooth(0.02, 0.4, t) * mix(0.6, 0.72, front);
  const left = smooth(-0.1, 0.1, p[0]), knee = smooth(0.6, 0.38, p[1]) * 0.55;
  return [["Hips", 1 - leg], ["LeftUpLeg", leg * left * (1 - knee)], ["LeftLeg", leg * left * knee],
    ["RightUpLeg", leg * (1 - left) * (1 - knee)], ["RightLeg", leg * (1 - left) * knee]];
};
function skirtPoint(a, t, coat, lift = 0) {
  const flare = t ** 0.85, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * (0.06 * Math.sin(a * 10 + 0.6) + 0.025 * Math.sin(a * 21));
  const pad = (coat ? 0.014 + t * 0.012 : 0) + lift;
  const rx = mix(0.142, coat ? 0.248 : 0.228, flare) * pleat + pad;
  const rz = mix(c > 0 ? 0.107 : 0.11, c > 0 ? 0.17 : coat ? 0.235 : 0.2, flare) * pleat + pad;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(TOP, coat ? COAT_HEM - (c < 0 ? 0.03 : 0) : HEM, t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleatShade = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.95 + t * (0.13 * Math.sin(a * 10 + 0.6) + 0.04 * Math.sin(a * 21)), 0.72, 1.1) * (1 - 0.2 * Math.exp(-t * 16));
  };
  const sheet = (mat, ts, cols, a0, a1, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t, coat, extra.lift))), { ...opt, ...extra });
  // 흰 도포(통자락) + 밑단 선
  sheet("robe", range(22, (t) => t), 72, -PI, PI, false, { color: pleatShade });
  sheet("robeDark", [0.935, 0.955, 0.985, 1], 72, -PI, PI, false, { color: () => 1.05, lift: 0.004 });
  // 학창의: 앞이 트인 긴 자락
  const open = 0.62;
  sheet("robeDark", range(22, (t) => t), 64, open, TAU - open, true, { color: pleatShade });
  sheet("trim", [0.9, 0.925, 0.965, 0.995], 64, open, TAU - open, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(30, (t) => [0, 0.035, 0.075, 0.11].map((k) => {
      const q = skirtPoint(a + dir * k, t * 0.99, true);
      return [q[0] * 1.012, q[1], q[2] * 1.012];
    })), { ...opt, uv: (p, j, i) => [j / 4, i / 3] });
}

// ---------- 팔: 넓게 늘어지는 소매 + 흰 속소매 + 손 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.038, 0.042], [1.455, 0.196, 0.05, 0.05, 0.056], [1.4, 0.228, 0.06, 0.057, 0.064],
  [1.32, 0.243, 0.059, 0.057, 0.07], [1.22, 0.251, 0.06, 0.057, 0.084], [1.14, 0.262, 0.065, 0.06, 0.112],
  [1.07, 0.269, 0.07, 0.063, 0.15], [1.01, 0.274, 0.072, 0.064, 0.182], [0.965, 0.277, 0.07, 0.062, 0.175], [0.945, 0.278, 0.064, 0.056, 0.14],
];
function buildArm(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const fore = side + "ForeArm", arm = side + "Arm", shoulder = side + "Shoulder";
  const armW = (p) => {
    const sh = clamp(smooth(1.475, 1.385, p[1]) + smooth(0.19, 0.25, p[0] * s) * 0.5, 0, 1);
    const el = smooth(1.21, 1.08, p[1]);
    return [["Spine2", (1 - sh) * 0.45], [shoulder, (1 - sh) * 0.55], [arm, sh * (1 - el)], [fore, sh * el]];
  };
  const at = (y) => sample([...SLEEVE].reverse().map((r) => r), y);
  const ringAt = (y, grow = 0) => {
    const [x, rx, rf, rb] = at(y);
    return range(36, (t) => {
      const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
      const back = Math.max(0, -c);
      const fold = 1 + 0.05 * Math.sin(a * 6 + y * 26) + 0.05 * Math.sin(y * 120 + a) * Math.exp(-(((y - 1.14) / 0.09) ** 2));
      return [s * x + sn * (rx + grow) * fold * (1 - 0.62 * back ** 1.6),
        y - back ** 3 * smooth(1.2, 1.0, y) * 0.012,
        c * ((c > 0 ? rf : rb) + grow) * fold - 0.004];
    });
  };
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.18, 1.14, 1.105, 1.07, 1.04, 1.01, 0.985, 0.965, 0.945];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 120 + p[2] * 40) * 0.13 * Math.exp(-(((p[1] - 1.14) / 0.1) ** 2)), 0.72, 1.1);
  const ref = (m) => [s * at(m[1])[0], m[1], 0];
  b.grid("robeDark", ys.map((y) => ringAt(y)), { w: armW, ref, color: shade });
  b.grid("trim", [1.005, 0.985, 0.965, 0.945].map((y) => ringAt(y, 0.0035)), { w: armW, ref, uv: (p, j, i) => [i / 6, j / 3] });
  // 흰 속소매
  const inner = spline([[s * 0.256, 1.17, -0.006], [s * 0.266, 1.08, -0.002], [s * 0.272, 1.0, 0.002], [s * 0.277, 0.92, 0.008]], 8);
  b.tube("inner", inner, (t) => mix(0.05, 0.036, t), { seg: 24, caps: false, up: [0, 0, 1], w: armW,
    wave: (a, t) => 1 + 0.05 * Math.sin(a * 5 + t * 14) });
  buildHand(b, s, s > 0 ? 1 : 0.4); // 왼손은 불진 자루를 감아쥔다
}

// ---------- 다리: 흰 행전 + 검은 헝겊신(흰 밑창) ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.094;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.085, 0.985, 0], [s * 0.092, 0.82, 0.004], [s * 0.094, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.075, -0.004]], 7);
  const br = (y) => sample([[0.075, 0.04], [0.16, 0.04], [0.3, 0.055], [0.42, 0.062], [0.52, 0.056], [0.66, 0.06], [0.85, 0.067], [0.985, 0.064]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 22, w, up: [1, 0, 0] });
  for (const d of [1, -1]) // 행전의 X자 끈
    b.tube("leatherDark", range(48, (t) => {
      const y = mix(0.12, 0.36, t), a = d * t * TAU * 2 + (d > 0 ? 0 : PI);
      return [x + Math.cos(a) * (br(y) + 0.003), y, Math.sin(a) * (br(y) + 0.003) - 0.003];
    }), () => 0.0032, { seg: 5, w, up: [0, 1, 0] });
  b.tube("leatherDark", range(24, (t) => [x + Math.cos(t * TAU) * 0.047, 0.1, Math.sin(t * TAU) * 0.047 - 0.004]),
    () => 0.01, { seg: 8, caps: false, w: fw, up: [0, 1, 0] });
  buildFoot(b, s, fw, { welt: "inner" });
}

// ---------- 머리: 백발 상투 + 긴 눈썹 + 콧수염 + 가슴까지 내려오는 수염 ----------
const HAIRLINE = [[0, 1.826], [20, 1.824], [40, 1.81], [56, 1.79], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.627], [180, 1.62]];
const KNOT = [0, 1.874, -0.05];
const flat = (width, thick, tip = 0.1) => (t) => {
  const k = Math.max(tip, Math.sin(PI * (0.12 + t * 0.86)) ** 0.7);
  return [width * k, thick * k];
};
/** 뿌리(t=0)와 끝(t=1)이 가늘어지는 터럭: 털이 살갗에서 돋아난 것처럼 보인다 */
const tuft = (width, thick, root = 0.3) => (t) => {
  const k = Math.max(0.07, smooth(-0.02, root, t) * (1 - 0.88 * smooth(0.55, 1, t)));
  return [width * k, thick * k];
};
function buildHair(b, sway) {
  const rnd = random(53);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    const lift = 0.0012 + smooth(0, 0.2, t) * 0.0085 + Math.sin(a * 41 + t * 4) * 0.0012 * Math.min(1, j);
    return headPoint(a, y, lift, false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.78 : j === 1 ? 0.9 : 1) });
  const lock = (mat, pts, radius, { w = headW, steps = 4, seg = 5, up = [1, 0, 0], into = b, color } = {}) => {
    const path = spline(pts, steps);
    into.tube(mat, path, radius, { seg, w, up, color, uv: (p, j, i) => [i / 8 + pts[1][0] * 7, j / path.length] });
  };
  for (let i = 0; i < 48; i++) { // 헤어라인에서 상투로 쓸어 올린 결
    const a = ((i + 0.5) / 48) * TAU - PI + (rnd() - 0.5) * 0.08, y0 = lineAt(a) + 0.004;
    lock("hair", [headPoint(a, y0, 0.004, false), headPoint(a * 0.93, mix(y0, 1.869, 0.45), 0.012, false),
      headPoint(a * 0.85, mix(y0, 1.869, 0.8), 0.014, false), [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.02]],
      tuft(0.0082, 0.0032, 0.42), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.9 + rnd() * 0.18 });
  }
  b.ellipsoid("hair", [0, 1.89, -0.055], [0.037, 0.034, 0.039], { w: headW, seg: 24 });
  // 귀밑머리: 관자놀이에서 가슴 앞으로 길게
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const dx = i * 0.004, end = 1.43 - i * 0.022 + rnd() * 0.02;
      lock("hair", [[s * (0.068 + dx * 0.4), 1.8 - i * 0.006, 0.042 - i * 0.012], [s * (0.089 + dx * 0.3), 1.745, 0.03 - i * 0.01],
        [s * (0.09 + dx), 1.67, 0.032 - i * 0.008], [s * (0.096 + dx), 1.58, 0.058 - i * 0.006],
        [s * (0.094 + dx), 1.51, 0.104 - i * 0.004], [s * (0.084 + dx * 2), end, 0.133 - i * 0.003]],
        flat(0.0062, 0.0024), { into: sway.hair, steps: 5, seg: 6 });
    }
  // 뒤로 흘러내리는 긴 백발
  for (let i = 0; i < 38; i++) {
    const u = (i + 0.5) / 38, a = mix(PI * 0.5, PI * 1.5, u), x = Math.sin(a), back = -Math.cos(a);
    const end = 1.36 + rnd() * 0.12 + Math.abs(x) * 0.06;
    lock("hair", [headPoint(a, 1.8 - rnd() * 0.02, 0.006, false), headPoint(a, 1.71, 0.014, false),
      [x * 0.088, 1.63, -0.085 - back * 0.055], [x * 0.098, 1.53, -0.095 - back * 0.075],
      [x * 0.09 + (rnd() - 0.5) * 0.02, 1.4, -0.11 - back * 0.082], [x * 0.064 + (rnd() - 0.5) * 0.03, end, -0.12 - back * 0.075]],
      flat(0.012 + rnd() * 0.006, 0.0046), { into: sway.hair, steps: 4, seg: 6, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.86 + rnd() * 0.2 });
  }
  buildBrows(lock);
  buildBeard(lock, sway, rnd);
}

function buildBrows(lock) {
  const rnd = random(41);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    // 눈썹 결: 짧은 털을 비스듬히 심는다
    for (let i = 0; i < 22; i++) {
      const k = i / 21, x = mix(0.009, 0.053, k) + (rnd() - 0.5) * 0.002;
      const y = mix(1.743, 1.751, Math.sin(k * PI * 0.62)) + (rnd() - 0.5) * 0.004;
      lock("hair", [on(x, y - 0.0016, 0.0008), on(x + 0.006, y + 0.0012, 0.0033), on(x + 0.013, y + 0.0022, 0.0042)],
        tuft(0.0016, 0.001), { steps: 3, seg: 4, up: [0, 1, 0], color: () => 0.82 + rnd() * 0.3 });
    }
    // 뺨까지 늘어지는 긴 눈썹(壽眉) 몇 올
    for (let i = 0; i < 3; i++) {
      lock("hair", [on(0.03 + i * 0.006, 1.749, 0.003), on(0.052, 1.752 - i * 0.0015, 0.005),
        [s * (0.071 + i * 0.003), 1.743 - i * 0.001, 0.076 - i * 0.004], [s * (0.086 + i * 0.004), 1.72 - i * 0.004, 0.071 - i * 0.004],
        [s * (0.09 + i * 0.006), 1.685 + i * 0.008, 0.074 - i * 0.004]],
        tuft(0.0019, 0.0012, 0.15), { steps: 5, seg: 4, up: [0, 1, 0] });
    }
  }
}

function buildBeard(lock, sway, rnd) {
  const beard = sway.beard;
  // 콧수염: 코 밑에서 입가를 감싸며 길게
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const k = i * 0.0016, on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
      lock("hair", [on(0.003, 1.6655 - k, 0.002), on(0.017, 1.6625 - k, 0.007), on(0.029, 1.649 - k * 2, 0.008),
        [s * (0.038 + i * 0.002), 1.625 - i * 0.004, 0.097], [s * (0.045 + i * 0.002), 1.585 - i * 0.006, 0.108],
        [s * (0.047 + i * 0.001), 1.535 - i * 0.009, 0.122]],
        (t) => [mix(0.0036, 0.0006, t ** 1.4), mix(0.0022, 0.0004, t)], { into: beard, steps: 4, up: [0, 1, 0] });
    }
  // 턱수염의 속살(덩어리) 위에 결을 올린다
  const core = spline([[0, 1.632, 0.072], [0, 1.6, 0.093], [0, 1.545, 0.114], [0, 1.48, 0.128], [0, 1.41, 0.142], [0, 1.36, 0.148]], 8);
  beard.tube("hair", core, (t) => [mix(0.036, 0.004, t ** 1.6) * (0.8 + 0.2 * Math.sin(PI * Math.min(1, t * 2))), mix(0.014, 0.003, t)],
    { seg: 20, up: [1, 0, 0], w: headW, color: () => 0.84, wave: (a) => 1 + 0.12 * Math.sin(a * 9) });
  for (let i = 0; i < 64; i++) {
    const u = (i % 32 + 0.5) / 32 * 2 - 1, layer = i < 32 ? 0 : 1;
    const a = u * 1.12 + (rnd() - 0.5) * 0.05, y0 = 1.6135 + Math.abs(u) ** 2 * 0.03 + layer * 0.006 + (Math.abs(u) < 0.45 ? 0 : 0.004);
    const root = headPoint(a, Math.min(1.65, y0 + (rnd() - 0.5) * 0.009), 0.001), x = root[0];
    const tipY = 1.345 + Math.abs(u) ** 1.6 * 0.17 + rnd() * 0.035 + layer * 0.045;
    lock("hair", [root, [x * 1.02, root[1] - 0.026, root[2] + 0.013], [x * 0.84, 1.555, 0.112 - Math.abs(u) * 0.022 + layer * 0.007],
      [x * 0.62 + (rnd() - 0.5) * 0.01, (1.555 + tipY) / 2, 0.132 - Math.abs(u) * 0.02 + layer * 0.007],
      [x * 0.36 + (rnd() - 0.5) * 0.014, tipY, 0.148 - Math.abs(u) * 0.016 + layer * 0.004]],
      tuft(0.0058 + rnd() * 0.003, 0.0025, 0.3), { into: beard, steps: 4, color: () => 0.74 + rnd() * 0.36 });
  }
  // 뺨과 턱선의 잔수염: 수염이 살갗에서 흐릿하게 시작되게
  for (let i = 0; i < 46; i++) {
    const u = (i + 0.5) / 46 * 2 - 1;
    if (Math.abs(u) < 0.22) continue; // 입 아래는 비워 둔다
    const a = u * 1.3, y = 1.628 + Math.abs(u) ** 1.7 * 0.042 + (rnd() - 0.5) * 0.01;
    lock("hair", [headPoint(a, y, 0.0006), headPoint(a * 0.97, y - 0.014, 0.0045), headPoint(a * 0.94, y - 0.03, 0.006)],
      tuft(0.0021, 0.001, 0.5), { steps: 3, seg: 4, color: () => 0.78 + rnd() * 0.25 });
  }
}

// ---------- 연화관(蓮花冠) · 옥비녀 · 관끈 ----------
function buildCrown(b, sway) {
  const cy = 1.892, cz = -0.052;
  const ring = (y, rx, rz) => range(32, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.006, cz + Math.cos(t * TAU) * rz]);
  b.grid("lacquer", [ring(cy - 0.008, 0.04, 0.043), ring(cy + 0.016, 0.037, 0.04)], { w: headW });
  b.tube("gold", ring(cy - 0.008, 0.0415, 0.0445), () => 0.0034, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  b.tube("gold", ring(cy + 0.016, 0.0385, 0.0415), () => 0.0026, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  const petal = (a, base, height, lean, width) => {
    const dir = [Math.sin(a), 0, Math.cos(a)], side = [Math.cos(a), 0, -Math.sin(a)];
    const rows = range(8, (v) => {
      const w = width * Math.sin(PI * (0.22 + v * 0.78)) ** 0.8 * (v > 0.98 ? 0.05 : 1);
      const r = base + Math.sin(v * PI * 0.7) * 0.012 - v * v * lean;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [dir[0] * r + side[0] * u * w, cy + 0.012 + v * height,
        cz + dir[2] * r + side[2] * u * w]);
    });
    b.grid("lacquer", rows, { w: headW, ref: [0, cy, cz], color: () => 1.15 });
    for (const i of [0, 4]) b.tube("gold", rows.map((r) => r[i]), () => 0.0018, { seg: 5, w: headW, up: side });
  };
  for (let i = 0; i < 5; i++) petal((i / 5) * TAU + PI / 5, 0.034, 0.05, 0.012, 0.019);
  for (let i = 0; i < 5; i++) petal((i / 5) * TAU, 0.024, 0.066, 0.004, 0.015);
  b.ellipsoid("jade", [0, cy + 0.008, cz + 0.043], [0.009, 0.012, 0.006], { w: headW, seg: 14 });
  b.ellipsoid("jade", [0, cy + 0.072, cz], [0.008, 0.01, 0.008], { w: headW, seg: 14 });
  // 가로지르는 비녀
  b.tube("jade", [[-0.075, cy + 0.006, cz], [0.075, cy + 0.006, cz]], () => 0.0042, { seg: 8, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [0.082, cy + 0.006, cz], [0.011, 0.009, 0.009], { w: headW, seg: 12 });
  b.ellipsoid("gold", [-0.078, cy + 0.006, cz], [0.006, 0.006, 0.006], { w: headW, seg: 10 });
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.022, cy - 0.004, -0.092], [s * 0.05, 1.86, -0.165], [s * 0.07, 1.78, -0.205],
      [s * 0.082, 1.67, -0.215], [s * (0.088 + s * 0.01), 1.55 + s * 0.035, -0.235]], 7);
    sway.ribbon.grid("robeDark", path.map((p, i) => {
      const half = 0.007 + Math.sin((i / path.length) * PI) * 0.006 + (i / path.length) * 0.006;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1] + u * half * 0.2 * s, p[2] - (u ? 0 : 0.003)]);
    }), { w: headW, ref: (m) => [m[0], m[1], 0], color: () => 1.2 });
  }
}

// ---------- 불진(拂塵): 왼손의 자루 + 늘어지는 흰 총채 ----------
function buildWhisk(prop, tail) {
  const [x, y, z1] = WHISK_TIP, hand = () => [["LeftHand", 1]];
  prop.tube("wood", [[x, y, -0.075], [x, y, 0.06], [x, y, z1 - 0.02]], () => 0.0105, { seg: 12, w: hand, up: [0, 1, 0] });
  for (const z of [-0.07, -0.045, 0.085, z1 - 0.03])
    prop.tube("gold", range(20, (t) => [x + Math.cos(t * TAU) * 0.0118, y + Math.sin(t * TAU) * 0.0118, z]), () => 0.0028,
      { seg: 6, caps: false, w: hand, up: [0, 0, 1] });
  prop.ellipsoid("jade", [x, y, -0.088], [0.015, 0.015, 0.016], { w: hand, seg: 16 });
  prop.tube("gold", [[x, y, z1 - 0.03], [x, y, z1 + 0.002]], (t) => mix(0.013, 0.02, t), { seg: 14, w: hand, up: [0, 1, 0] });
  const rnd = random(19);
  for (let i = 0; i < 56; i++) {
    const a = rnd() * TAU, r = 0.004 + rnd() * 0.012, spread = 0.018 + rnd() * 0.036, len = 0.36 + rnd() * 0.12;
    const dx = Math.cos(a), dz = Math.sin(a);
    tail.tube("hair", spline([[x + dx * r, y + 0.006, z1 + dz * r * 0.6], [x + dx * spread * 0.8, y - 0.03, z1 + 0.01 + dz * spread * 0.5],
      [x + dx * spread, y - len * 0.45, z1 + 0.012 + dz * spread * 0.6], [x + dx * spread * 0.55, y - len, z1 + 0.008 + dz * spread * 0.35]], 4),
      (t) => mix(0.0031, 0.0007, t), { seg: 4, w: hand, up: [1, 0, 0] });
  }
}

// ---------- 태극검: 등에 비껴 멘 칠흑 검집 + 자루 + 수술 ----------
function buildSword(prop, tassel) {
  const spine = () => [["Spine2", 1]];
  const mouth = [-0.165, 1.6, -0.15], tip = [0.215, 0.84, -0.19];
  const d = unit(tip.map((v, i) => v - mouth[i])), along = (k) => add(mouth, d.map((v) => v * k));
  const len = Math.hypot(...tip.map((v, i) => v - mouth[i]));
  prop.tube("lacquer", [along(0), along(len * 0.5), along(len)], (t) => [0.024 - t * 0.005, 0.011], { seg: 18, w: spine, up: unit([d[1], -d[0], 0]) });
  const band = (k, r, mat = "gold", thick = 0.009) =>
    prop.tube(mat, [along(k - thick), along(k + thick)], () => [r, 0.0138], { seg: 18, w: spine, up: unit([d[1], -d[0], 0]) });
  band(0.012, 0.028); band(0.17, 0.0255); band(0.4, 0.0245); band(len - 0.022, 0.022, "gold", 0.022);
  // 코등이와 자루
  const side = unit([d[1], -d[0], 0]);
  prop.tube("gold", [add(along(-0.012), side.map((v) => v * -0.048)), along(-0.02), add(along(-0.012), side.map((v) => v * 0.048))],
    (t) => 0.0075 + Math.sin(t * PI) * 0.006, { seg: 10, w: spine, up: [0, 0, 1] });
  prop.tube("leatherDark", [along(-0.025), along(-0.1), along(-0.158)], () => 0.0125, { seg: 14, w: spine, up: side });
  for (let i = 0; i < 6; i++) prop.tube("sash", [along(-0.038 - i * 0.02), along(-0.046 - i * 0.02)], () => 0.0138, { seg: 12, w: spine, up: side });
  prop.ellipsoid("gold", POMMEL, [0.017, 0.019, 0.014], { w: spine, seg: 16 });
  // 수술: 자루 끝에서 늘어진다
  const [px, py, pz] = POMMEL, rnd = random(3);
  tassel.tube("sash", [[px, py - 0.008, pz], [px - 0.004, py - 0.055, pz - 0.004]], () => 0.0032, { seg: 6, w: spine });
  tassel.ellipsoid("jade", [px - 0.004, py - 0.064, pz - 0.004], [0.009, 0.011, 0.009], { w: spine, seg: 12 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU, len2 = 0.085 + rnd() * 0.03;
    tassel.tube("sash", [[px - 0.004, py - 0.072, pz - 0.004], [px - 0.004 + Math.cos(a) * 0.011, py - 0.1, pz - 0.004 + Math.sin(a) * 0.011],
      [px - 0.004 + Math.cos(a) * 0.015, py - 0.072 - len2, pz - 0.004 + Math.sin(a) * 0.015]], (t) => 0.0022 - t * 0.0012, { seg: 5, w: spine });
  }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make();
  const sway = { hair: make(), beard: make(), ribbon: make(), sash_l: make(), sash_r: make(), whisk: make(), tassel: make() };
  buildTorso(body); buildSash(body, { sash_l: sway.sash_r, sash_r: sway.sash_l }); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway); buildCrown(body, sway);
  buildWhisk(prop, sway.whisk); buildSword(prop, sway.tassel);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.6, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-wudang.mjs", palette });
