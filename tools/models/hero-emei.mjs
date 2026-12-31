// tools/models/hero-emei.mjs — 아미파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_emei_master_skinned.gltf
//   사용법: node tools/models/hero-emei.mjs
// 대발수행(帶髮修行)의 여검객: 가운데 가르마의 긴 머리와 금련관·보요(步搖), 흰 대수삼(大袖衫)과 청록 주름치마,
// 왼 어깨에 걸친 금빛 가사, 오른손의 한 손 합장과 염주, 왼 허리의 금정검.
import { add, sub, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, COAT_HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.emei_sect_master;
const WAIST = 1.135; // 가슴 아래에서 시작하는 높은 치마

// ---------- 몸통: 흰 속옷깃 + 짧은 저고리 + 금빛 가사 ----------
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 34, 0.66, 1.1);
  };
  b.grid("inner", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  const openAt = (y) => mix(0.3, 0.42, smooth(1.12, 1.36, y)) + smooth(1.43, 1.56, y) * 0.38;
  const coatYs = range(34, (t) => mix(1.02, 1.568, t));
  b.grid("robe", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.013 + foldTorso(a, y) * 0.7);
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1])
    b.grid("trim", coatYs.map((y) => [0, 0.06, 0.12, 0.17].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.019 + (k > 0.02 && k < 0.16 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("inner", [[-0.05, 1.566], [-0.034, 1.49], [-0.008, 1.42], [0.028, 1.33]], 0.026, 0.01);
  band("robeDark", [[-0.066, 1.562], [-0.052, 1.49], [-0.024, 1.415], [0.018, 1.32], [0.05, 1.22]], 0.02, 0.014);
  band("robeDark", [[0.066, 1.562], [0.052, 1.49], [0.022, 1.405], [-0.03, 1.3], [-0.07, 1.19]], 0.022, 0.017);
  for (const [mat, r0, r1, y0, y1] of [["trim", 0.076, 0.07, 1.543, 1.59], ["inner", 0.065, 0.059, 1.553, 1.598]]) // 목 뒤 깃
    b.grid(mat, [[r0, y0], [r1, y1]].map(([r, y]) => range(24, (t) => {
      const a = 0.95 + t * (TAU - 1.9);
      return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
    })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.13, 0.095, 0.092], { w: hipsW });
  buildKasaya(b);
}

/** 가사(袈裟): 왼 어깨에서 오른 허리로 비껴 두른 금빛 천. 전상(田相)처럼 금실로 칸을 나눈다 */
function buildKasaya(b) {
  const mid = (a) => 1.312 + 0.168 * Math.sin(a) - 0.02 * Math.cos(a);
  const half = (a) => 0.072 - 0.026 * Math.max(0, Math.sin(a));
  const at = (a, v, lift = 0) => torsoPoint(a, clamp(mid(a) + v * half(a), 1.0, 1.53), 0.028 + lift + Math.sin(a * 17 + v * 3) * 0.0018);
  const cols = 72;
  b.grid("sash", [-1, -0.6, -0.2, 0.2, 0.6, 1].map((v) => range(cols, (t) => at(t * TAU - PI, v))),
    { w: bodyWeights, ref: center, color: (p, j, i) => 0.94 + 0.1 * Math.sin(i * 0.9) * Math.sin(j * 2.1) });
  for (const [v, r] of [[-1, 0.0042], [-0.62, 0.0018], [0.62, 0.0018], [1, 0.0042]])
    b.tube("gold", range(cols, (t) => at(t * TAU - PI, v, 0.0025)), () => r, { seg: 5, caps: false, w: bodyWeights, up: [0, 1, 0] });
  for (let k = 0; k < 9; k++) {
    const a = -PI + (k + 0.5) / 9 * TAU;
    b.tube("gold", range(8, (t) => at(a, mix(-0.62, 0.62, t), 0.0025)), () => 0.0017, { seg: 5, w: bodyWeights, up: [1, 0, 0] });
  }
  // 어깨의 고리(鉤紐): 가사를 여미는 옥고리
  const p = at(0.95, 0, 0.012);
  b.tube("jade", range(24, (t) => [p[0] + Math.cos(t * TAU) * 0.022, p[1] + Math.sin(t * TAU) * 0.022, p[2] + 0.004]), () => 0.0058,
    { seg: 8, caps: false, w: bodyWeights, up: [0, 0, 1] });
  b.ellipsoid("gold", p, [0.009, 0.009, 0.007], { w: bodyWeights, seg: 12 });
}

// ---------- 허리: 높은 금빛 띠 + 연꽃 장식 + 무릎 아래까지 흐르는 두 가닥 ----------
function buildSash(b, sway) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("robeDark", [ring(1.0, 0.021), ring(1.05, 0.022), ring(1.1, 0.022), ring(WAIST + 0.005, 0.02)], { w: bodyWeights }); // 치마 허리
  b.grid("sash", [ring(1.09, 0.022), ring(1.096, 0.031), ring(1.12, 0.034), ring(1.148, 0.031), ring(1.154, 0.022)],
    { w: bodyWeights, color: (p, j) => (j === 2 ? 1.05 : 0.86) });
  for (const y of [1.096, 1.148]) b.tube("gold", ring(y, 0.0325), () => 0.0026, { seg: 5, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const z = torsoPoint(0, 1.122, 0.038)[2];
  lotus(b, [0, 1.122, z], 0.034, bodyWeights);
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.018, 1.108, 0.136], [s * 0.032, 0.98, 0.17], [s * 0.042, 0.82, 0.196], [s * 0.052, 0.64, 0.214],
      [s * 0.058, 0.44 + (s > 0 ? 0.08 : 0), 0.224]], 6);
    const tail = sway["sash_" + k];
    tail.grid("sash", path.map((p, i) => {
      const half = 0.013 + (i / path.length) * 0.012;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 3) * 0.004]);
    }), { w: hipsW, ref: (m) => [m[0], m[1], 0] });
    for (const u of [-1, 1])
      tail.tube("gold", path.map((p, i) => [p[0] + u * (0.013 + (i / path.length) * 0.012), p[1], p[2] - 0.003]), () => 0.0016, { seg: 4, w: hipsW });
    const end = path[path.length - 1];
    lotus(tail, [end[0], end[1] - 0.012, end[2] + 0.004], 0.018, hipsW);
  }
}

/** 작은 연꽃 (+Z 를 바라본다) */
function lotus(b, [x, y, z], r, w, mat = "blossom") {
  for (const [a, len] of [[-1.25, 0.8], [1.25, 0.8], [-0.62, 0.95], [0.62, 0.95], [0, 1.1]]) {
    const rows = range(5, (v) => {
      const half = r * 0.42 * Math.sin(PI * (0.12 + v * 0.88)) ** 0.8 * (v > 0.95 ? 0.1 : 1), d = v * r * len;
      return [-1, 0, 1].map((u) => [x + Math.sin(a) * d + Math.cos(a) * u * half, y - r * 0.4 + Math.cos(a) * d - Math.sin(a) * u * half,
        z + (u ? 0 : r * 0.2) + v * r * 0.16]);
    });
    b.grid(mat, rows, { w, ref: [x, y, z - 1] });
  }
  b.ellipsoid("gold", [x, y - r * 0.36, z + r * 0.18], [r * 0.34, r * 0.18, r * 0.22], { w, seg: 10, rings: 6 });
}

// ---------- 자락: 청록 주름치마 + 앞이 넓게 트인 흰 대수삼 ----------
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleats = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.95 + Math.min(1, t * 3) * (0.17 * Math.sin(a * 26) + 0.05 * Math.sin(a * 9)), 0.7, 1.14);
  };
  const skirt = (a, t, lift = 0) => { // 도포 자락에 잔주름을 더한다
    const q = skirtPoint(a, t, false, lift), k = 1 + Math.min(1, t * 3) * 0.028 * Math.sin(a * 26);
    return [q[0] * k, q[1], q[2] * k];
  };
  const skirtSheet = (mat, ts, extra = {}) => b.grid(mat, ts.map((t) => range(130, (u) => skirt(mix(-PI, PI, u), t, extra.lift))), { ...opt, ...extra });
  skirtSheet("robeDark", range(22, (t) => t), { color: pleats });
  skirtSheet("trim", [0.905, 0.93, 0.965, 0.99], { uv: (p, j, i) => [i / 11, j / 3], lift: 0.004 });
  skirtSheet("gold", [0.893, 0.903], { lift: 0.005 });
  const open = 0.92;
  const fold = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - COAT_HEM), 0, 1);
    return clamp(0.99 + t * (0.1 * Math.sin(a * 10 + 0.6) + 0.04 * Math.sin(a * 21)), 0.76, 1.1);
  };
  b.grid("robe", range(22, (t) => t).map((t) => range(64, (u) => skirtPoint(mix(open, TAU - open, u), t, true, 0.004))), { ...opt, color: fold });
  b.grid("trim", [0.895, 0.92, 0.96, 0.995].map((t) => range(64, (u) => skirtPoint(mix(open, TAU - open, u), t, true, 0.0085))),
    { ...opt, uv: (p, j, i) => [i / 7, j / 3] });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(30, (t) => [0, 0.035, 0.07, 0.1].map((k) => {
      const q = skirtPoint(a + dir * k, t * 0.99, true, 0.006);
      return [q[0] * 1.008, q[1], q[2] * 1.008];
    })), { ...opt, uv: (p, j, i) => [j / 4, i / 3] });
  b.grid("emblem", range(18, (v) => range(18, (u) => skirtPoint(PI - 0.62 + u * 1.24, mix(0.46, 0.87, v), true, 0.012))),
    { ...opt, uv: (p, j, i) => [i / 18, 1 - j / 18] });
}

// ---------- 팔: 길게 늘어지는 대수(大袖) + 손 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.036, 0.04], [1.455, 0.19, 0.043, 0.044, 0.05], [1.4, 0.22, 0.049, 0.049, 0.056],
  [1.32, 0.235, 0.049, 0.049, 0.062], [1.22, 0.244, 0.05, 0.05, 0.084], [1.14, 0.255, 0.058, 0.053, 0.122],
  [1.07, 0.264, 0.066, 0.058, 0.17], [1.01, 0.27, 0.07, 0.062, 0.222], [0.96, 0.273, 0.07, 0.06, 0.25],
  [0.92, 0.275, 0.066, 0.056, 0.222], [0.892, 0.276, 0.058, 0.05, 0.165],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.18, 1.14, 1.105, 1.07, 1.04, 1.01, 0.985, 0.96, 0.935, 0.915, 0.892];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 120 + p[2] * 40) * 0.12 * Math.exp(-(((p[1] - 1.12) / 0.1) ** 2)), 0.74, 1.1);
  b.grid("robe", ys.map((y) => ringAt(y)), { w, ref, color: shade });
  b.grid("robeDark", ys.map((y) => ringAt(y, -0.004)), { w, ref, color: () => 0.8 }); // 소매 안감
  b.grid("trim", [0.945, 0.928, 0.91, 0.892].map((y) => ringAt(y, 0.0035)), { w, ref, uv: (p, j, i) => [i / 6, j / 3] });
  b.tube("gold", ringAt(0.95, 0.004), () => 0.0024, { seg: 5, caps: false, w, up: [0, 1, 0] });
  const inner = spline([[s * 0.256, 1.17, -0.006], [s * 0.266, 1.08, -0.002], [s * 0.272, 1.0, 0.002], [s * 0.277, 0.905, 0.009]], 8);
  b.tube("inner", inner, (t) => mix(0.042, 0.027, t), { seg: 24, caps: false, up: [0, 0, 1], w,
    wave: (a, t) => 1 + 0.05 * Math.sin(a * 5 + t * 14) });
  buildHand(b, s, s > 0 ? 0.7 : 0.12); // 오른손은 곧게 펴 합장, 왼손은 검자루에 얹는다
}

// ---------- 다리: 흰 버선과 수놓은 신 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.094;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.084, 0.985, 0], [s * 0.09, 0.82, 0.004], [s * 0.092, 0.66, 0.004], [s * 0.093, 0.51, 0.006],
    [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.075, -0.004]], 7);
  const br = (y) => sample([[0.075, 0.034], [0.16, 0.033], [0.3, 0.046], [0.42, 0.052], [0.52, 0.047], [0.66, 0.053], [0.85, 0.062], [0.985, 0.062]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 20, w, up: [1, 0, 0] });
  buildFoot(b, s, fw, { sole: "robeDark", welt: "inner" });
  lotus(b, [x, 0.062, 0.13], 0.016, fw);
}

// ---------- 머리: 가운데 가르마 + 높은 쪽 + 긴 뒷머리 + 뺨을 감싸는 옆머리 ----------
const HAIRLINE = [[0, 1.82], [20, 1.816], [40, 1.8], [56, 1.774], [66, 1.752], [74, 1.708], [82, 1.732], [96, 1.754],
  [112, 1.712], [128, 1.65], [150, 1.618], [180, 1.61]];
const BUN = [0, 1.875, -0.062];
function buildHair(b, sway) {
  const rnd = random(29), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.0012 + smooth(0, 0.2, t) * 0.0092, false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.84 : 1) });
  for (const s of [-1, 1])
    for (let i = 0; i < 16; i++) { // 가르마에서 귀 뒤를 지나 쪽으로 넘기는 결
      const k = i / 15, lift = 0.0125 - k * 0.002 + rnd() * 0.0012;
      const start = headPoint(s * 0.05, mix(1.8225, 1.8665, k), 0.0075, false);
      const over = headPoint(s * mix(0.72, 1.35, k), mix(1.791, 1.852, k) + rnd() * 0.004, lift, false);
      const behind = headPoint(s * mix(1.45, 2.2, k), mix(1.748, 1.842, k), lift + 0.001, false);
      lock("hair", [start, over, behind, [BUN[0] + s * (0.03 - k * 0.02), mix(1.79, BUN[1], k), BUN[2] - 0.036]],
        tuft(0.0092, 0.0032, 0.2), { steps: 5, up: [0, 0, 1], color: () => 0.9 + rnd() * 0.2 });
    }
  for (let i = 0; i < 24; i++) { // 목덜미에서 쪽으로 빗어 올린 결
    const a = mix(PI * 0.56, PI * 1.44, i / 23);
    lock("hair", [headPoint(a, lineAt(a) + 0.006, 0.004, false), headPoint(a, mix(lineAt(a), 1.82, 0.55), 0.013, false),
      [BUN[0] + Math.sin(a) * 0.036, BUN[1] - 0.022, BUN[2] + Math.cos(a) * 0.04]],
      tuft(0.0095, 0.0032, 0.35), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.9 + rnd() * 0.18 });
  }
  // 쪽(髻): 둥근 속 위에 감아 올린 가닥, 그 뒤의 두 고리
  b.ellipsoid("hair", BUN, [0.043, 0.036, 0.042], { w: headW, seg: 28 });
  for (let i = 0; i < 9; i++) {
    const tilt = (i / 9) * PI;
    lock("hair", range(10, (t) => {
      const a = t * TAU * 0.92 + tilt * 2;
      return [BUN[0] + Math.cos(a) * 0.044 * Math.cos(tilt), BUN[1] + Math.sin(a) * 0.037, BUN[2] + Math.cos(a) * 0.043 * Math.sin(tilt)];
    }), flat(0.0068, 0.003), { steps: 2, up: [0, 1, 0], color: () => 0.92 + rnd() * 0.22 });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const d = i * 0.0052;
      lock("hair", [[s * 0.016, 1.89, -0.072 - d * 0.3], [s * (0.05 + d), 1.93 - d, -0.082 - d * 0.4], [s * (0.084 + d), 1.9 - d, -0.09],
        [s * (0.07 + d * 0.6), 1.848 + d * 0.5, -0.096], [s * 0.03, 1.842, -0.096 - d * 0.3]],
        flat(0.0064, 0.0028), { steps: 6, seg: 6, up: [0, 0, 1], color: () => 0.92 + rnd() * 0.2 });
    }
  for (let i = 0; i < 46; i++) { // 허리까지 내려오는 긴 머리
    const u = (i + 0.5) / 46, a = mix(PI * 0.54, PI * 1.46, u), x = Math.sin(a), back = -Math.cos(a);
    const end = 1.08 + rnd() * 0.12 + Math.abs(x) * 0.09;
    lock("hair", [headPoint(a, 1.76 - rnd() * 0.02, 0.006, false), headPoint(a, 1.69, 0.016, false),
      [x * 0.082, 1.61, -0.082 - back * 0.058], [x * 0.092, 1.5, -0.098 - back * 0.076],
      [x * 0.094 + (rnd() - 0.5) * 0.016, 1.36, -0.112 - back * 0.084], [x * 0.076 + (rnd() - 0.5) * 0.02, 1.23, -0.118 - back * 0.082],
      [x * 0.044 + (rnd() - 0.5) * 0.022, end, -0.124 - back * 0.074]],
      flat(0.0115 + rnd() * 0.005, 0.0044), { into: sway.hair, steps: 4, seg: 6, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.84 + rnd() * 0.3 });
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) { // 뺨을 따라 가슴까지 흘러내리는 옆머리
      const dx = i * 0.0036, end = 1.42 - i * 0.024 + rnd() * 0.02;
      lock("hair", [[s * (0.05 + dx), 1.83 - i * 0.004, 0.064 - i * 0.012], [s * (0.084 + dx * 0.4), 1.765, 0.048 - i * 0.01],
        [s * (0.083 + dx * 0.6), 1.685, 0.038 - i * 0.008], [s * (0.086 + dx), 1.6, 0.058 - i * 0.006],
        [s * (0.092 + dx), 1.52, 0.098 - i * 0.004], [s * (0.084 + dx * 1.6), end, 0.13 - i * 0.003]],
        flat(0.0054, 0.0022), { into: sway.side, steps: 5, seg: 6 });
    }
    sway.side.tube("gold", [[s * 0.09, 1.51, 0.098], [s * 0.091, 1.49, 0.102]], () => 0.0115, { seg: 12, w: headW, up: [1, 0, 0] });
  }
  for (const s of [-1, 1]) { // 가늘고 긴 눈썹 결
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 18; i++) {
      const k = i / 17, x = mix(0.012, 0.049, k);
      const y = sample([[0.012, 1.7466], [0.026, 1.7508], [0.04, 1.752], [0.055, 1.7474]], x)[0];
      lock("hair", [on(x, y - 0.0006, 0.0006), on(x + 0.0055, y + 0.0007, 0.0022), on(x + 0.011, y + 0.0004, 0.0025)],
        tuft(0.0009 - k * 0.0002, 0.0007), { steps: 3, seg: 4, up: [0, 1, 0], color: () => 0.85 });
    }
  }
}

// ---------- 금련관(金蓮冠) · 비녀 · 보요(步搖) ----------
function buildCrown(b, sway) {
  const cy = 1.905, cz = -0.052;
  const ring = (y, r) => range(32, (t) => [Math.sin(t * TAU) * r, y - Math.cos(t * TAU) * 0.006, cz + Math.cos(t * TAU) * r]);
  b.grid("gold", [ring(cy - 0.006, 0.034), ring(cy + 0.008, 0.032)], { w: headW });
  b.tube("jade", ring(cy + 0.001, 0.0345), () => 0.003, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  const petal = (a, base, height, flare, width, mat) => {
    const dir = [Math.sin(a), 0, Math.cos(a)], side = [Math.cos(a), 0, -Math.sin(a)];
    const rows = range(8, (v) => {
      const w = width * Math.sin(PI * (0.2 + v * 0.8)) ** 0.8 * (v > 0.98 ? 0.05 : 1);
      const r = base + Math.sin(v * PI * 0.75) * 0.011 + v * v * flare;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [dir[0] * r + side[0] * u * w, cy + 0.004 + v * height + u * u * 0.003, cz + dir[2] * r + side[2] * u * w]);
    });
    b.grid(mat, rows, { w: headW, ref: [0, cy, cz] });
    b.tube("gold", rows.map((r) => r[2]), () => 0.0012, { seg: 4, w: headW, up: side });
  };
  for (let i = 0; i < 8; i++) petal((i / 8) * TAU, 0.028, 0.038, 0.012, 0.016, "gold");
  for (let i = 0; i < 6; i++) petal((i / 6) * TAU + PI / 6, 0.018, 0.052, 0.003, 0.0135, "blossom");
  b.ellipsoid("jade", [0, cy + 0.052, cz], [0.011, 0.014, 0.011], { w: headW, seg: 14 });
  // 앞머리의 작은 금련 장식
  lotus(b, [0, 1.858, headPoint(0, 1.853, 0.014, false)[2]], 0.02, headW, "gold");
  b.ellipsoid("jade", [0, 1.853, headPoint(0, 1.853, 0.02, false)[2]], [0.005, 0.006, 0.004], { w: headW, seg: 10 });
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    b.tube("gold", [[s * 0.012, cy - 0.016, cz + 0.008], [s * 0.096, cy - 0.04, -0.022]], () => 0.0032, { seg: 8, w: headW, up: [0, 1, 0] });
    lotus(b, [s * 0.098, cy - 0.038, -0.016], 0.017, headW);
    const dangle = sway["boyo_" + k]; // 걸을 때 흔들리는 구슬 드림
    for (let c = 0; c < 3; c++) {
      const x = s * (0.096 + (c - 1) * 0.004), z = -0.02 + (c - 1) * 0.013, len = c === 1 ? 6 : 4;
      for (let i = 0; i < len; i++)
        dangle.ellipsoid(i % 2 ? "jade" : "gold", [x, cy - 0.052 - i * 0.017, z], [0.0044, 0.0062, 0.0044], { w: headW, seg: 8, rings: 6 });
      dangle.ellipsoid("blossom", [x, cy - 0.055 - len * 0.017, z], [0.0058, 0.009, 0.0058], { w: headW, seg: 10, rings: 6 });
    }
  }
}

// ---------- 염주: 합장한 오른손에 걸어 늘어뜨린다 ----------
function buildBeads(beads) {
  const w = () => [["RightHand", 1]], x = -0.28, top = 0.848, z = 0.012;
  const n = 30;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const p = [x + Math.sin(a) * 0.036 * (1 - 0.25 * Math.cos(a)), top - (1 - Math.cos(a)) * 0.072, z + Math.cos(a * 2) * 0.012];
    beads.ellipsoid(i % 10 === 0 ? "jade" : "wood", p, [0.0082, 0.0082, 0.0082], { w, seg: 10, rings: 8 });
  }
  beads.ellipsoid("jade", [x, top - 0.158, z], [0.012, 0.014, 0.012], { w, seg: 12 });
  const rnd = random(5);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    beads.tube("sash", [[x, top - 0.17, z], [x + Math.cos(a) * 0.009, top - 0.2, z + Math.sin(a) * 0.009],
      [x + Math.cos(a) * 0.012, top - 0.24 - rnd() * 0.02, z + Math.sin(a) * 0.012]], (t) => 0.002 - t * 0.001, { seg: 5, w });
  }
}

// ---------- 금정검(金頂劍): 왼 허리에 찬 가는 검. 흰 검집에 금장 ----------
const MOUTH = [0.215, 1.0, 0.085], DIR = unit([0.05, -0.6, -0.8]);
function buildSword(prop) {
  const w = () => [["Hips", 1]];
  const along = (k) => add(MOUTH, DIR.map((v) => v * k));
  const up = [1, 0, 0], side = unit([0, -DIR[2], DIR[1]]);
  prop.tube("inner", [along(0), along(0.36), along(0.7)], (t) => [0.0105 - t * 0.0018, 0.02 - t * 0.005], { seg: 18, w, up });
  const band = (k, r, half = 0.009, mat = "gold") => prop.tube(mat, [along(k - half), along(k + half)], () => [0.0125, r], { seg: 18, w, up });
  band(0.01, 0.0245, 0.014); band(0.11, 0.022); band(0.33, 0.0195); band(0.685, 0.018, 0.028);
  band(0.128, 0.022, 0.003, "jade"); band(0.35, 0.0198, 0.003, "jade");
  prop.tube("gold", [add(along(-0.028), side.map((v) => v * -0.042)), along(-0.014), add(along(-0.028), side.map((v) => v * 0.042))],
    (t) => 0.006 + Math.sin(t * PI) * 0.0058, { seg: 10, w, up });
  prop.tube("robeDark", [along(-0.02), along(-0.09), along(-0.172)], () => 0.0105, { seg: 14, w, up });
  for (let i = 0; i < 6; i++) prop.tube("gold", [along(-0.04 - i * 0.022), along(-0.045 - i * 0.022)], () => 0.0115, { seg: 12, w, up });
  lotus(prop, along(-0.192), 0.017, w, "gold");
  prop.ellipsoid("jade", along(-0.19), [0.011, 0.012, 0.012], { w, seg: 14 });
  // 검을 매단 끈
  for (const k of [0.11, 0.33]) {
    const q = along(k), a = k < 0.2 ? 0.95 : 1.9;
    prop.tube("sash", spline([torsoPoint(a, 1.06, 0.033), [(q[0] + torsoPoint(a, 1.06, 0.033)[0]) / 2 + 0.014, (q[1] + 1.06) / 2, q[2] * 0.8], q], 5),
      () => 0.0036, { seg: 6, w });
  }
}

/** 여성의 몸선: 어깨·허리를 좁히고 팔은 그만큼 안으로, 손은 작게, 얼굴은 갸름하게 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 1.02], [1.05, 0.9], [1.13, 0.84], [1.24, 0.9], [1.34, 0.92], [1.45, 0.89], [1.56, 0.9]];
  const SHIFT = 0.018;
  for (const b of builders) {
    const arm = new Set(), hand = new Set();
    for (const [name, i] of Object.entries(b.boneIndex)) {
      if (/(Arm|Hand|Shoulder)$/.test(name)) arm.add(i);
      if (/Hand$/.test(name)) hand.add(i);
    }
    for (const p of b.parts.values())
      for (let v = 0; v < p.pos.length / 3; v++) {
        const i = v * 3;
        let x = p.pos[i], y = p.pos[i + 1], z = p.pos[i + 2];
        let wa = 0, wh = 0;
        for (let k = 0; k < 4; k++) {
          if (arm.has(p.si[v * 4 + k])) wa += p.sw[v * 4 + k];
          if (hand.has(p.si[v * 4 + k])) wh += p.sw[v * 4 + k];
        }
        const s = Math.sign(x);
        if (wh > 0) { // 손은 손목을 중심으로 조금 작게
          const c = [s * 0.279, 0.875, 0.012], k = 1 - 0.1 * wh;
          x = c[0] + (x - c[0]) * k; y = c[1] + (y - c[1]) * k; z = c[2] + (z - c[2]) * k;
        }
        if (y < 1.56) {
          const k = sample(WIDTH, Math.max(0.6, y))[0];
          const body = s * (Math.abs(x) < 0.17 ? Math.abs(x) * k : Math.abs(x) - 0.17 * (1 - k));
          x = mix(body, x - s * SHIFT, clamp(wa, 0, 1));
          if (z > 0 && wa < 0.5) // 저고리 앞섶의 완만한 볼륨
            z += 0.014 * Math.exp(-(((y - 1.305) / 0.052) ** 2)) * Math.exp(-(((Math.abs(x) - 0.062) / 0.052) ** 2)) * smooth(0, 0.05, z);
        } else if (y < 1.8 && Math.abs(x) < 0.14) {
          x *= 1 - 0.085 * Math.exp(-(((y - 1.632) / 0.05) ** 2)); // 갸름한 턱
          if (z > 0.06) z -= 0.0042 * Math.exp(-((x / 0.012) ** 2) - (((y - 1.69) / 0.022) ** 2)); // 낮은 콧날
        }
        if (y >= 1.52 && y < 1.6 && Math.hypot(x, z) < 0.075) { // 가는 목
          const k = 1 - 0.1 * smooth(1.52, 1.56, y) * smooth(1.6, 1.575, y);
          x *= k; z *= k;
        }
        p.pos[i] = x; p.pos[i + 1] = y; p.pos[i + 2] = z;
      }
  }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make();
  const sway = { hair: make(), side: make(), boyo_l: make(), boyo_r: make(), sash_l: make(), sash_r: make(), beads: make() };
  buildTorso(body); buildSash(body, { sash_l: sway.sash_r, sash_r: sway.sash_l }); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen, lash: 1.6 }); buildHair(body, sway);
  buildCrown(body, { boyo_l: sway.boyo_r, boyo_r: sway.boyo_l });
  buildSword(prop); buildBeads(sway.beads);
  shape([body, blink, sway.beads, sway.side, sway.hair]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.55, 0.25], blossom: [0xe48aa4, 0.55, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-emei.mjs", palette });
