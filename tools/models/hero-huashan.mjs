// tools/models/hero-huashan.mjs — 화산파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_huashan_master_skinned.gltf
//   사용법: node tools/models/hero-huashan.mjs
// 중년의 검객: 희끗한 귀밑머리와 은관, 검미(劍眉)와 짧게 다듬은 수염, 흰 도포 위에 자주색 장괘와 어깨 덧깃,
// 등과 자락에는 매화, 왼손에는 검집째 든 매화검, 뒷짐 진 오른손.
import { add, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS, GRIP, SWORD_DIR, HILT_END } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, COAT_HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.huashan_sect_master;

// ---------- 몸통: 흰 도포 + 자주 장괘 + 어깨 덧깃 ----------
const openAt = (y) => mix(0.34, 0.46, smooth(1.02, 1.3, y)) + smooth(1.43, 1.56, y) * 0.34;
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 34 - 0.22 * Math.exp(-(((p[1] - 1.12) / 0.025) ** 2)), 0.62, 1.1);
  };
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  const coatYs = range(34, (t) => mix(1.02, 1.568, t));
  b.grid("robeDark", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.013 + foldTorso(a, y) * 0.7);
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1])
    b.grid("trim", coatYs.map((y) => [0, 0.075, 0.15, 0.22].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.019 + (k > 0.02 && k < 0.2 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("inner", [[-0.052, 1.572], [-0.034, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.026, 0.009);
  band("inner", [[0.052, 1.572], [0.035, 1.495], [0.008, 1.42], [-0.03, 1.35]], 0.026, 0.012);
  band("trim", [[-0.072, 1.566], [-0.055, 1.49], [-0.027, 1.425], [0.012, 1.36]], 0.024, 0.014);
  band("trim", [[0.073, 1.566], [0.059, 1.49], [0.029, 1.41], [-0.028, 1.31], [-0.075, 1.2], [-0.105, 1.11]], 0.026, 0.017);
  for (const [mat, r0, r1, y0, y1] of [["trim", 0.08, 0.074, 1.545, 1.6], ["inner", 0.067, 0.062, 1.553, 1.6]]) // 목 뒤 깃
    b.grid(mat, [[r0, y0], [r1, y1]].map(([r, y]) => range(24, (t) => {
      const a = 0.85 + t * (TAU - 1.7);
      return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
    })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.095, 0.095], { w: hipsW });
  for (const s of [-1, 1]) buildShoulder(b, s);
  buildBackPlum(b);
}

/** 어깨를 덮는 덧깃: 검객의 어깨선을 넓고 각지게 */
function buildShoulder(b, s) {
  // u: 목 → 어깨 끝. [x, y, 앞뒤 반폭, 가장자리 처짐]
  const spine = spline([[0.08, 1.558, 0.078], [0.15, 1.54, 0.11], [0.228, 1.506, 0.1], [0.298, 1.432, 0.084]], 5);
  const drop = (k) => 0.028 + Math.sin(k * PI * 0.85) * 0.038;
  const at = (i, v, lift = 0) => {
    const [x, y, zr] = spine[i], k = i / (spine.length - 1);
    return [s * x, y - v * v * drop(k) + lift * (1 - v * v), v * (zr + lift * 0.6) - 0.004];
  };
  const w = armWeights(s);
  const rows = (lift) => spine.map((_, i) => range(16, (t) => at(i, t * 2 - 1, lift)));
  b.grid("robeDark", rows(0), { w, ref: [s * 0.15, 1.38, 0], color: () => 1.08 });
  b.grid("robeDark", rows(-0.006), { w, ref: [s * 0.15, 1.38, 0], color: () => 0.6 }); // 안감
  const edge = (pts) => b.tube("gold", pts, () => 0.0036, { seg: 6, w, up: [0, 1, 0] });
  edge(range(20, (t) => at(spine.length - 1, t * 2 - 1, 0.001)));
  for (const v of [-1, 1]) edge(spine.map((_, i) => at(i, v, 0.001)));
  const n = spine.length - 4;
  b.ellipsoid("steel", at(n, 0, 0.006), [0.019, 0.009, 0.019], { w, seg: 16 });
  b.ellipsoid("jade", at(n, 0, 0.013), [0.008, 0.006, 0.008], { w, seg: 10 });
}

/** 등판의 매화 가지 */
function buildBackPlum(b) {
  const back = (x, y) => {
    const [rx, , rb] = sample([[1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106], [1.32, 0.18, 0.127, 0.112],
      [1.4, 0.197, 0.122, 0.112], [1.455, 0.2, 0.103, 0.102]], y);
    const pad = 0.02, s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
    return [x, y, -(rb + pad) * Math.max(0, 1 - s * s) ** 0.41];
  };
  b.grid("emblem", range(16, (v) => range(16, (u) => back((u - 0.5) * 0.24, 1.13 + v * 0.29))),
    { w: bodyWeights, ref: [0, 1.27, 0.1], uv: (p) => [0.5 - p[0] / 0.24, (p[1] - 1.13) / 0.29] });
}

// ---------- 허리: 붉은 넓은 띠 + 검은 가죽띠 + 옥 장식, 두 가닥 띠와 매화 패(佩) ----------
function buildSash(b, sway) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.022, 0.012), ring(1.032, 0.023), ring(1.075, 0.026), ring(1.122, 0.023), ring(1.132, 0.012)],
    { w: bodyWeights, color: (p, j) => (j === 2 ? 1.04 : 0.84) });
  b.grid("leatherDark", [ring(1.054, 0.027), ring(1.058, 0.031), ring(1.094, 0.031), ring(1.098, 0.027)], { w: bodyWeights });
  for (const y of [1.058, 1.094]) b.tube("steel", ring(y, 0.0315), () => 0.0022, { seg: 5, caps: false, w: bodyWeights, up: [0, 1, 0] });
  for (const a of [-1.5, -1.0, -0.55, 0.55, 1.0, 1.5])
    b.ellipsoid("steel", torsoPoint(a, 1.076, 0.033), [0.0085, 0.011, 0.0085], { w: bodyWeights, seg: 12 });
  const z = torsoPoint(0, 1.076, 0.036)[2];
  b.ellipsoid("steel", [0, 1.076, z - 0.001], [0.042, 0.033, 0.008], { w: bodyWeights, seg: 24 });
  b.ellipsoid("jade", [0, 1.076, z + 0.004], [0.028, 0.022, 0.008], { w: bodyWeights, seg: 20 });
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.014, 1.028, 0.128], [s * 0.03, 0.96, 0.162], [s * 0.038, 0.84, 0.184], [s * 0.044, 0.7 + (s > 0 ? 0.07 : 0), 0.2]], 7);
    const tail = sway["sash_" + k];
    tail.grid("sash", path.map((p, i) => {
      const half = 0.015 + (i / path.length) * 0.01;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 3) * 0.004]);
    }), { w: hipsW, ref: (m) => [m[0], m[1], 0] });
    const end = path[path.length - 1];
    for (const u of [-1, -0.33, 0.33, 1])
      tail.ellipsoid("gold", [end[0] + u * 0.018, end[1] - 0.006, end[2] + 0.002], [0.0045, 0.008, 0.0045], { w: hipsW, seg: 8 });
  }
  // 패옥: 오른 허리에서 늘어지는 붉은 끈, 은 매화, 옥고리, 수술
  const cord = sway.cord, x = -0.11;
  cord.tube("sash", spline([[x + 0.012, 1.05, 0.118], [x, 0.98, 0.152], [x - 0.006, 0.9, 0.172], [x - 0.01, 0.83, 0.182]], 5),
    () => 0.0036, { seg: 6, w: hipsW });
  blossom(cord, [x - 0.008, 0.9, 0.178], 0.014, "steel", hipsW);
  cord.tube("jade", range(24, (t) => [x - 0.01 + Math.cos(t * TAU) * 0.019, 0.812 + Math.sin(t * TAU) * 0.019, 0.183]), () => 0.0072,
    { seg: 8, caps: false, w: hipsW, up: [0, 0, 1] });
  tasselAt(cord, [x - 0.01, 0.79, 0.183], 0.11, hipsW, 7);
}

/** 다섯 꽃잎의 매화 (+Z 를 바라본다) */
function blossom(b, [x, y, z], r, mat, w) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + PI / 2;
    b.ellipsoid(mat, [x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, z], [r * 0.5, r * 0.5, r * 0.24], { w, seg: 10, rings: 6 });
  }
  b.ellipsoid("gold", [x, y, z + r * 0.22], [r * 0.26, r * 0.26, r * 0.2], { w, seg: 8, rings: 6 });
}
function tasselAt(b, [x, y, z], length, w, seed) {
  const rnd = random(seed);
  b.ellipsoid("gold", [x, y, z], [0.008, 0.009, 0.008], { w, seg: 10 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU, len = length * (0.85 + rnd() * 0.3);
    b.tube("sash", [[x, y - 0.006, z], [x + Math.cos(a) * 0.01, y - 0.03, z + Math.sin(a) * 0.01],
      [x + Math.cos(a) * 0.014, y - len, z + Math.sin(a) * 0.014]], (t) => 0.0022 - t * 0.0012, { seg: 5, w });
  }
}

// ---------- 자락: 흰 도포 + 앞이 트인 자주 장괘 + 뒷자락의 매화 ----------
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleatShade = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.95 + t * (0.13 * Math.sin(a * 10 + 0.6) + 0.04 * Math.sin(a * 21)), 0.72, 1.1) * (1 - 0.2 * Math.exp(-t * 16));
  };
  const sheet = (mat, ts, cols, a0, a1, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t, coat, extra.lift))), { ...opt, ...extra });
  sheet("robe", range(22, (t) => t), 72, -PI, PI, false, { color: pleatShade });
  sheet("robeDark", [0.905, 0.93, 0.975, 1], 72, -PI, PI, false, { color: () => 1.05, lift: 0.004 });
  sheet("gold", [0.893, 0.903], 72, -PI, PI, false, { lift: 0.0048 });
  const open = 0.6;
  sheet("robeDark", range(22, (t) => t), 64, open, TAU - open, true, { color: pleatShade });
  sheet("trim", [0.9, 0.925, 0.965, 0.995], 64, open, TAU - open, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(30, (t) => [0, 0.04, 0.085, 0.125].map((k) => {
      const q = skirtPoint(a + dir * k, t * 0.99, true);
      return [q[0] * 1.012, q[1], q[2] * 1.012];
    })), { ...opt, uv: (p, j, i) => [j / 4, i / 3] });
  b.grid("emblem", range(18, (v) => range(18, (u) => skirtPoint(PI - 0.3 + u * 1.15, mix(0.42, 0.89, v), true, 0.007))),
    { ...opt, uv: (p, j, i) => [i / 18, 1 - j / 18] });
}

// ---------- 팔: 흰 소매 + 자주 끝동 + 손 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.038, 0.042], [1.455, 0.196, 0.048, 0.048, 0.054], [1.4, 0.226, 0.056, 0.054, 0.06],
  [1.32, 0.24, 0.054, 0.053, 0.062], [1.22, 0.249, 0.052, 0.052, 0.068], [1.14, 0.26, 0.056, 0.054, 0.082],
  [1.07, 0.267, 0.059, 0.056, 0.104], [1.01, 0.272, 0.06, 0.056, 0.122], [0.965, 0.276, 0.056, 0.052, 0.112], [0.945, 0.277, 0.05, 0.048, 0.09],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.18, 1.14, 1.105, 1.07, 1.04, 1.01, 0.985, 0.965, 0.945];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 120 + p[2] * 40) * 0.13 * Math.exp(-(((p[1] - 1.14) / 0.1) ** 2)), 0.72, 1.1);
  b.grid("robe", ys.map((y) => ringAt(y)), { w, ref, color: shade });
  b.grid("robeDark", [1.075, 1.04, 1.01, 0.985, 0.965, 0.945].map((y) => ringAt(y, 0.0028)), { w, ref });
  b.grid("trim", [1.0, 0.985, 0.965, 0.945].map((y) => ringAt(y, 0.0052)), { w, ref, uv: (p, j, i) => [i / 6, j / 3] });
  b.tube("gold", ringAt(1.078, 0.004), () => 0.0028, { seg: 5, caps: false, w, up: [0, 1, 0] });
  const inner = spline([[s * 0.256, 1.17, -0.006], [s * 0.266, 1.08, -0.002], [s * 0.272, 1.0, 0.002], [s * 0.277, 0.92, 0.008]], 8);
  b.tube("inner", inner, (t) => mix(0.047, 0.033, t), { seg: 24, caps: false, up: [0, 0, 1], w,
    wave: (a, t) => 1 + 0.05 * Math.sin(a * 5 + t * 14) });
  buildHand(b, s, s > 0 ? 1 : 0.35); // 왼손은 검집을 감아쥔다
}

// ---------- 다리: 검은 바지 + 흰 밑창의 검은 장화 ----------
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
  const boot = spline([[x, 0.43, 0.002], [x, 0.32, -0.002], [x, 0.2, -0.004], [x, 0.085, -0.004]], 7);
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]) + 0.007, { seg: 24, caps: false, w, up: [1, 0, 0] });
  for (const y of [0.425, 0.405])
    b.tube(y > 0.41 ? "gold" : "steel", range(24, (t) => [x + Math.cos(t * TAU) * (br(y) + 0.009), y, Math.sin(t * TAU) * (br(y) + 0.009)]),
      () => 0.0036, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildFoot(b, s, fw, { welt: "inner" });
}

// ---------- 머리: 올린 머리 + 희끗한 귀밑머리 + 검미 + 짧은 수염 ----------
const HAIRLINE = [[0, 1.82], [20, 1.824], [38, 1.818], [54, 1.796], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.652], [150, 1.622], [180, 1.615]];
const KNOT = [0, 1.874, -0.048];
function buildHair(b, sway) {
  const rnd = random(71), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const temple = (a) => Math.abs(a) > 0.95 && Math.abs(a) < 1.75;
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.0012 + smooth(0, 0.2, t) * 0.0085 + Math.sin(a * 41 + t * 4) * 0.0012 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.8 : j === 1 ? 0.9 : 1) });
  for (let i = 0; i < 52; i++) { // 헤어라인에서 상투로 빗어 올린 결. 관자놀이는 희끗하다
    const a = ((i + 0.5) / 52) * TAU - PI + (rnd() - 0.5) * 0.07, y0 = lineAt(a) + 0.004;
    lock(temple(a) && i % 2 ? "hairGrey" : "hair", [headPoint(a, y0, 0.004, false), headPoint(a * 0.93, mix(y0, 1.869, 0.45), 0.012, false),
      headPoint(a * 0.85, mix(y0, 1.869, 0.8), 0.014, false), [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.02]],
      tuft(0.0078, 0.003, 0.42), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.88 + rnd() * 0.22 });
  }
  b.ellipsoid("hair", [0, 1.897, -0.05], [0.035, 0.042, 0.037], { w: headW, seg: 24 });
  for (const s of [-1, 1]) // 귀 앞으로 가늘게 늘어뜨린 귀밑머리
    for (let i = 0; i < 3; i++) {
      const dx = i * 0.004, end = 1.47 - i * 0.03 + rnd() * 0.02;
      lock(i === 1 ? "hairGrey" : "hair", [[s * (0.066 + dx * 0.4), 1.8 - i * 0.006, 0.044 - i * 0.012], [s * (0.088 + dx * 0.3), 1.745, 0.03 - i * 0.01],
        [s * (0.092 + dx), 1.67, 0.028 - i * 0.008], [s * (0.102 + dx), 1.58, 0.042 - i * 0.006], [s * (0.104 + dx), end, 0.088 - i * 0.004]],
        flat(0.0046, 0.002), { into: sway.hair, steps: 5, seg: 6 });
    }
  for (let i = 0; i < 40; i++) { // 뒤로 흘러내리는 긴 머리
    const u = (i + 0.5) / 40, a = mix(PI * 0.5, PI * 1.5, u), x = Math.sin(a), back = -Math.cos(a);
    const end = 1.33 + rnd() * 0.12 + Math.abs(x) * 0.07;
    lock(i % 9 === 4 ? "hairGrey" : "hair", [headPoint(a, 1.8 - rnd() * 0.02, 0.006, false), headPoint(a, 1.71, 0.014, false),
      [x * 0.086, 1.63, -0.085 - back * 0.055], [x * 0.094, 1.53, -0.096 - back * 0.074],
      [x * 0.082 + (rnd() - 0.5) * 0.02, 1.4, -0.112 - back * 0.08], [x * 0.05 + (rnd() - 0.5) * 0.02, end, -0.124 - back * 0.072]],
      flat(0.012 + rnd() * 0.005, 0.0046), { into: sway.hair, steps: 4, seg: 6, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.84 + rnd() * 0.26 });
  }
  buildBrows(lock);
  buildBeard(lock, rnd);
}

function buildBrows(lock) {
  const rnd = random(41);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 34; i++) { // 미간에서 관자놀이로 치켜 올라가는 검미
      const k = (i % 17) / 16, row = i < 17 ? 0 : 1, x = mix(0.008, 0.05, k) + (rnd() - 0.5) * 0.0015;
      const y = 1.7385 + k * 0.015 + row * 0.0026 * (1 - k * 0.6) + (rnd() - 0.5) * 0.0018;
      lock("hair", [on(x, y - 0.001, 0.0008), on(x + 0.006, y + 0.0018, 0.0031), on(x + 0.013, y + 0.0044, 0.0038)],
        tuft(0.0019 - k * 0.0005, 0.0011), { steps: 3, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.25 });
    }
  }
}

function buildBeard(lock, rnd) {
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) { // 인중에서 입가로 단정히 흐르는 콧수염
      const k = i / 15, x = 0.0008 + k * 0.019, y = 1.6668 - k * k * 0.004 + (rnd() - 0.5) * 0.0012;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.005, y - 0.0032, 0.0046), on(s, x + 0.0095, y - 0.0082, 0.0052),
        on(s, x + 0.012, y - 0.0125 - k * 0.004, 0.0042)], tuft(0.0025, 0.0015, 0.2), { steps: 4, seg: 4, up: [0, 1, 0], color: () => 0.85 + rnd() * 0.25 });
    }
    for (let i = 0; i < 4; i++) // 입가 아래로 늘어지는 긴 올
      lock("hair", [on(s, 0.015 + i * 0.002, 1.663, 0.003), on(s, 0.027 + i * 0.001, 1.652, 0.0065), on(s, 0.031 + i * 0.001, 1.636, 0.0062),
        on(s, 0.031 + i * 0.0012, 1.618 - i * 0.005, 0.006)], tuft(0.0021, 0.0013, 0.2), { steps: 4, seg: 4, up: [0, 1, 0] });
  }
  for (let i = 0; i < 5; i++) { // 아랫입술 밑
    const u = (i - 2) / 2;
    lock("hair", [on(1, u * 0.008, 1.6385, 0.001), on(1, u * 0.007, 1.629, 0.006), on(1, u * 0.004, 1.617, 0.007)],
      tuft(0.0024, 0.0014, 0.35), { steps: 3, seg: 4 });
  }
  for (let i = 0; i < 54; i++) { // 뾰족하게 다듬은 턱수염
    const u = ((i % 18) + 0.5) / 18 * 2 - 1, layer = Math.floor(i / 18);
    const root = headPoint(u * 0.52, 1.612 + u * u * 0.01 + layer * 0.006, 0.001), x = root[0];
    const tip = 1.542 + Math.abs(u) ** 1.4 * 0.05 + layer * 0.014 + rnd() * 0.008;
    lock(i % 11 === 5 ? "hairGrey" : "hair", [root, [x * 0.9, root[1] - 0.018, root[2] + 0.014 + layer * 0.002],
      [x * 0.55, (root[1] + tip) / 2 - 0.008, root[2] + 0.022], [x * 0.18, tip, root[2] + 0.024]],
      tuft(0.0054, 0.0024, 0.25), { steps: 4, color: () => 0.8 + rnd() * 0.35 });
  }
}

// ---------- 은관(銀冠) · 매화 장식 · 관끈 ----------
function buildCrown(b, sway) {
  const cy = 1.888, cz = -0.048;
  const ring = (y, r) => range(32, (t) => [Math.sin(t * TAU) * r, y - Math.cos(t * TAU) * 0.005, cz + Math.cos(t * TAU) * r * 1.05]);
  b.grid("sash", [ring(cy - 0.014, 0.038), ring(cy - 0.002, 0.038)], { w: headW });
  b.grid("steel", [ring(cy - 0.004, 0.0405), ring(cy + 0.018, 0.0385)], { w: headW });
  for (const [y, r] of [[cy - 0.004, 0.0415], [cy + 0.018, 0.0395]])
    b.tube("gold", ring(y, r), () => 0.0028, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  // 앞뒤의 뾰족한 관판
  for (const [face, height, spread] of [[1, 0.082, 1.15], [-1, 0.06, 0.9]]) {
    const rows = range(12, (v) => range(16, (t) => {
      const a = (t * 2 - 1) * spread * (1 - v ** 1.7) * (1 - 0.001), r = 0.043 - v * v * 0.012;
      return [Math.sin(a) * r, cy + 0.008 + v * height, cz + face * Math.cos(a) * r * 1.05];
    }));
    b.grid("steel", rows, { w: headW, ref: [0, cy + 0.02, cz] });
    for (const i of [0, 16]) b.tube("gold", rows.map((r) => r[i]), () => 0.002, { seg: 5, w: headW, up: [0, 0, 1] });
  }
  blossom(b, [0, cy + 0.035, cz + 0.047], 0.019, "blossom", headW);
  b.tube("steel", [[-0.082, cy + 0.006, cz], [0.082, cy + 0.006, cz]], () => 0.0038, { seg: 8, w: headW, up: [0, 1, 0] });
  for (const s of [-1, 1]) b.ellipsoid("jade", [s * 0.086, cy + 0.006, cz], [0.009, 0.008, 0.008], { w: headW, seg: 12 });
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.02, cy - 0.008, -0.09], [s * 0.048, 1.855, -0.165], [s * 0.066, 1.775, -0.202],
      [s * 0.078, 1.665, -0.212], [s * (0.084 + s * 0.01), 1.55 + s * 0.04, -0.232]], 7);
    sway.ribbon.grid("sash", path.map((p, i) => {
      const half = 0.006 + Math.sin((i / path.length) * PI) * 0.005 + (i / path.length) * 0.006;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1] + u * half * 0.2 * s, p[2] - (u ? 0 : 0.003)]);
    }), { w: headW, ref: (m) => [m[0], m[1], 0] });
  }
}

// ---------- 매화검: 왼손에 검집째 든다. 코등이가 손 앞, 검집이 뒤 아래로 ----------
function buildSword(prop, tassel) {
  const hand = () => [["LeftHand", 1]];
  const d = unit(SWORD_DIR), along = (k) => add(GRIP, d.map((v) => v * k));
  const up = [1, 0, 0], side = unit([0, -d[2], d[1]]);
  prop.tube("lacquer", [along(0.052), along(0.4), along(0.74)], (t) => [0.0115 - t * 0.002, 0.024 - t * 0.006], { seg: 18, w: hand, up });
  const band = (k, r, half = 0.009, mat = "steel") =>
    prop.tube(mat, [along(k - half), along(k + half)], () => [0.0135, r], { seg: 18, w: hand, up });
  band(0.06, 0.0285); band(0.15, 0.026); band(0.44, 0.0235); band(0.72, 0.021, 0.026);
  band(0.163, 0.0265, 0.003, "gold"); band(0.453, 0.024, 0.003, "gold");
  for (let i = 0; i < 3; i++) { // 검집의 은매화
    const p = along(0.24 + i * 0.07);
    prop.ellipsoid("blossom", [p[0] + 0.0118, p[1], p[2]], [0.003, 0.01, 0.01], { w: hand, seg: 10, rings: 6 });
    prop.ellipsoid("gold", [p[0] + 0.0142, p[1], p[2]], [0.0022, 0.0035, 0.0035], { w: hand, seg: 8, rings: 6 });
  }
  const g = along(0.042);
  prop.tube("gold", [add(along(0.022), side.map((v) => v * -0.05)), g, add(along(0.022), side.map((v) => v * 0.05))],
    (t) => 0.0068 + Math.sin(t * PI) * 0.0062, { seg: 10, w: hand, up });
  prop.tube("leatherDark", [along(0.036), along(-0.06), along(-0.142)], () => 0.0118, { seg: 14, w: hand, up });
  for (let i = 0; i < 6; i++) prop.tube("sash", [along(-0.03 - i * 0.018), along(-0.037 - i * 0.018)], () => 0.0132, { seg: 12, w: hand, up });
  band(-0.146, 0.017, 0.007, "gold");
  prop.ellipsoid("steel", HILT_END, [0.014, 0.017, 0.017], { w: hand, seg: 16 });
  // 검수(劍穗): 자루 끝에서 늘어진다
  const [px, py, pz] = HILT_END;
  tassel.tube("sash", [[px, py - 0.01, pz], [px, py - 0.06, pz + 0.002]], () => 0.0032, { seg: 6, w: hand });
  tassel.ellipsoid("jade", [px, py - 0.07, pz + 0.002], [0.01, 0.012, 0.01], { w: hand, seg: 12 });
  tasselAt(tassel, [px, py - 0.086, pz + 0.002], 0.11, hand, 3);
}

/** 각진 턱: 턱 높이의 머리 둘레만 옆으로 넓힌다 (같은 얼굴 틀을 쓰는 인물끼리 인상을 달리한다) */
function squareJaw(builders, amount) {
  for (const b of builders) for (const p of b.parts.values())
    for (let i = 0; i < p.pos.length; i += 3) {
      const y = p.pos[i + 1];
      if (y < 1.55 || y > 1.77 || Math.abs(p.pos[i]) > 0.14) continue;
      const k = 1 + amount * Math.exp(-(((y - 1.646) / 0.042) ** 2));
      p.pos[i] *= k;
      const n = unit([p.nor[i] / k, p.nor[i + 1], p.nor[i + 2]]);
      p.nor[i] = n[0]; p.nor[i + 1] = n[1]; p.nor[i + 2] = n[2];
    }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make();
  const sway = { hair: make(), ribbon: make(), sash_l: make(), sash_r: make(), cord: make(), tassel: make() };
  buildTorso(body); buildSash(body, { sash_l: sway.sash_r, sash_r: sway.sash_l, cord: sway.cord }); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway); buildCrown(body, sway);
  buildSword(prop, sway.tassel);
  squareJaw([body, blink], 0.052);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.6, 0], hairGrey: [0xaaa49c, 0.42, 0], blossom: [0xd4577a, 0.55, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-huashan.mjs", palette });
