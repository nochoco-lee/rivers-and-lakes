// tools/models/hero-dangga.mjs — 사천당가 가주 당천영(만천독영) 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_dangga_master_skinned.gltf
//   사용법: node tools/models/hero-dangga.mjs
// 암기와 독의 명가를 어린 나이에 이어받은 젊은 가주(35세): 반만 묶은 긴 머리와 은관, 높은 깃의 짙은 송록 녹의(綠衣) 장포(옥녹 안감·은백 자수 테, 앞은 짧고 뒤는 긴 자락),
// 가슴을 가로지르는 비도띠, 녹피 암기 주머니와 독병, 반장갑, 수전(袖箭), 긴 장화. 손가락 사이에는 비도 세 자루.
import { add, sub, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, skirtPoint, robeWeights, TOP, HEM } from "./hero-kit.mjs";

const DEF = HERO_NPCS.cd_dangga_youth;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---------- 몸통: 몸에 붙는 송록 녹의 장포, 비스듬히 여민 앞섶, 세운 깃 ----------
const torsoShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 30 - 0.18 * Math.exp(-(((p[1] - 1.125) / 0.028) ** 2)), 0.68, 1.08);
};
const onTorso = (a, y, lift) => torsoPoint(a, y, foldTorso(a, y) * 0.6 + lift);
/** 곡면 위의 (a, y) 점들을 따라 폭 2h 의 띠를 붙인다 */
function strap(b, mat, path, h, lift, opt = {}) {
  const pts = spline(path.map(([a, y]) => [a, y, 0]), 8);
  b.grid(mat, pts.map(([a, y]) => [-1, -0.62, 0, 0.62, 1].map((k) => onTorso(a, y + k * h, lift + (Math.abs(k) < 0.9 ? 0.0022 : 0)))),
    { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 2], ...opt });
}
const FLAP = [[0.42, 1.565], [0.22, 1.5], [-0.05, 1.42], [-0.4, 1.33], [-0.68, 1.23], [-0.74, 1.12]];
function buildTorso(b) {
  const ys = range(38, (t) => mix(0.97, 1.572, t));
  b.grid("robe", ys.map((y) => range(72, (t) => onTorso(t * TAU - PI, y, 0.008))), { w: bodyWeights, color: torsoShade });
  strap(b, "trim", FLAP, 0.018, 0.012);
  for (const [a, y] of [[0.3, 1.527], [-0.15, 1.398], [-0.54, 1.282], [-0.73, 1.18]]) { // 은 매듭단추
    const p = onTorso(a, y, 0.019);
    b.ellipsoid("steel", p, [0.0085, 0.0085, 0.0065], { w: bodyWeights, seg: 10 });
  }
  // 세운 깃: 앞이 살짝 벌어진다
  const collar = (y, r, gap) => range(48, (t) => {
    const a = mix(gap, TAU - gap, t);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.008, Math.cos(a) * r * 0.96 - 0.006];
  });
  b.grid("robe", [collar(1.54, 0.074, 0.08), collar(1.57, 0.064, 0.12), collar(1.598, 0.062, 0.18), collar(1.626, 0.065, 0.3)], { w: bodyWeights, ref: center });
  b.grid("inner", [collar(1.545, 0.068, 0.1), collar(1.6, 0.057, 0.18), collar(1.63, 0.06, 0.3)], { w: bodyWeights, ref: center });
  b.tube("trim", collar(1.626, 0.0655, 0.3), () => 0.0045, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
  // 등의 만천화우 문장 (range 는 0..1 을 넘긴다)
  b.grid("emblem", range(20, (v) => range(20, (u) => {
    const a = PI - 0.6 + u * 1.2, y = mix(1.43, 1.185, v);
    return onTorso(a, y, 0.016);
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 20, 1 - j / 20] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.132, 0.1, 0.092], { w: hipsW });
}

// ---------- 비도띠: 왼 어깨에서 오른 허리로 ----------
const BANDOLIER = [[1.16, 1.505], [0.66, 1.43], [0.24, 1.345], [-0.18, 1.26], [-0.62, 1.18], [-1.1, 1.125]];
function buildBandolier(b) {
  strap(b, "leather", BANDOLIER, 0.022, 0.025);
  strap(b, "leather", [[1.16, 1.505], [1.75, 1.39], [2.45, 1.205], [PI, 1.15], [4.25, 1.125], [TAU - 1.1, 1.125]], 0.02, 0.022);
  const front = spline(BANDOLIER.map(([a, y]) => [a, y, 0]), 12);
  for (let n = 0; n < 6; n++) { // 띠에 꽂은 비도: 손잡이가 위로
    const [a, y] = front[Math.round(mix(0.2, 0.87, n / 5) * (front.length - 1))];
    const c = onTorso(a, y, 0.036), nrm = unit([c[0], 0, c[2] * 1.4]), d = unit([0.3, 1, -c[2] * 0.25]), side = unit(cross(d, nrm));
    const at = (k) => add(add(c, mul(d, k)), mul(nrm, 0.004));
    b.tube("leatherDark", [at(-0.052), at(-0.035), at(0.006)], (t, i) => [[0.003, 0.002], [0.0095, 0.0045], [0.0105, 0.005]][i], { seg: 8, w: bodyWeights, up: side });
    b.tube("steel", [at(0.006), at(0.012)], () => [0.014, 0.0055], { seg: 10, w: bodyWeights, up: side });
    b.tube("sash", [at(0.012), at(0.042)], () => 0.0058, { seg: 8, w: bodyWeights, up: side, color: (p, j) => 0.85 + (j % 2) * 0.3 });
    const r = at(0.052);
    b.tube("steel", range(12, (t) => add(r, add(mul(side, Math.cos(t * TAU) * 0.009), mul(d, Math.sin(t * TAU) * 0.009)))), () => 0.0024, { seg: 5, caps: false, w: bodyWeights, up: nrm });
  }
}

// ---------- 허리: 넓은 가죽띠 + 녹피 암기 주머니 + 독병 ----------
function buildBelt(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("leatherDark", [ring(1.03, 0.018), ring(1.04, 0.029), ring(1.104, 0.03), ring(1.114, 0.018)], { w: bodyWeights });
  b.grid("sash", [ring(1.092, 0.029), ring(1.1, 0.037), ring(1.128, 0.032), ring(1.136, 0.017)], { w: bodyWeights, color: (p, j, i) => 0.92 + Math.sin(i * 0.9) * 0.08 });
  b.tube("steel", ring(1.04, 0.032), () => 0.0028, { seg: 6, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const k = torsoPoint(0, 1.068, 0.036);
  b.ellipsoid("steel", k, [0.034, 0.026, 0.007], { w: bodyWeights, seg: 18 });
  b.ellipsoid("jade", [0, k[1], k[2] + 0.006], [0.012, 0.012, 0.005], { w: bodyWeights, seg: 12 });
  for (let i = 0; i < 3; i++) { // 독병: 마개를 막은 작은 병 셋
    const p = torsoPoint(-0.46 - i * 0.2, 1.02, 0.05);
    b.tube("jade", [[p[0], p[1] - 0.03, p[2]], [p[0], p[1] - 0.022, p[2]], [p[0], p[1] + 0.008, p[2]], [p[0], p[1] + 0.018, p[2]], [p[0], p[1] + 0.028, p[2]]],
      (t, j) => [0.008, 0.0125, 0.0125, 0.0058, 0.0058][j], { seg: 12, w: robeWeights, up: [1, 0, 0] });
    b.ellipsoid("bamboo", [p[0], p[1] + 0.033, p[2]], [0.0072, 0.0065, 0.0072], { w: robeWeights, seg: 10 });
    b.tube("leatherDark", [torsoPoint(-0.46 - i * 0.2, 1.05, 0.033), [p[0], p[1] + 0.022, p[2]]], () => 0.0032, { seg: 5, w: robeWeights, up: [1, 0, 0] });
  }
  for (const [a, s] of [[1.25, 1], [-2.25, 0.86]]) { // 녹피 주머니: 덮개와 은 징
    const c = skirtPoint(a, 0.115, true, 0.032), n = unit([c[0], 0, c[2]]), side = [n[2], 0, -n[0]];
    const at = (u, h, d) => add(add([c[0], c[1] + h * s, c[2]], mul(side, u * s)), mul(n, d));
    const shell = (h, w, d) => range(24, (t) => { const q = t * TAU; return at(Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** 0.6 * w, h, Math.sin(q) * d); });
    b.grid("leather", [shell(-0.068, 0.002, 0.002), shell(-0.064, 0.036, 0.016), shell(-0.04, 0.05, 0.028), shell(0.01, 0.046, 0.024), shell(0.04, 0.04, 0.018)], { w: robeWeights, ref: at(0, 0, -0.01), closed: true });
    b.grid("leather", range(5, (v) => range(12, (u) => at((u * 2 - 1) * 0.047, mix(0.044, -0.006 - (1 - (u * 2 - 1) ** 2) * 0.016, v), mix(0.022, 0.032, v)))), { w: robeWeights, ref: at(0, 0, -0.01), color: () => 0.76 });
    b.ellipsoid("steel", at(0, -0.014, 0.034), [0.007, 0.007, 0.007], { w: robeWeights, seg: 10 });
    for (const u of [-0.026, 0.026]) b.tube("leatherDark", [at(u, 0.036, 0.012), torsoPoint(a + u * 3, 1.05, 0.03)], () => [0.0065, 0.0028], { seg: 6, w: robeWeights, up: side });
  }
}

// ---------- 자락: 앞은 짧게 벌어지고 뒤는 길게 ----------
const endAt = (a) => sample([[0, 0.34], [0.7, 0.39], [1.5, 0.57], [2.3, 0.76], [PI, 0.82]], Math.abs(Math.atan2(Math.sin(a), Math.cos(a))))[0];
const openAt = (t) => mix(0.06, 0.62, smooth(0.04, 0.4, t));
const pleats = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  return clamp(0.97 + t * (0.16 * Math.sin(a * 11 + 0.4) + 0.06 * Math.sin(a * 22)), 0.68, 1.1) * (1 - 0.18 * Math.exp(-t * 16));
};
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const at = (a, t, lift) => {
    const q = skirtPoint(a, t, true, lift);
    if (Math.abs(q[0]) < 1e-6) q[0] = 0; // 뒤 이음매가 걸을 때 벌어지지 않게
    return q;
  };
  /** u 0..1 = 앞섶 왼쪽→뒤→오른쪽, v 0..1 = 허리→밑단 */
  const cloth = (u, v, lift) => {
    const full = mix(0.06, TAU - 0.06, u), t = v * endAt(full), o = openAt(t);
    const a = mix(o, TAU - o, u);
    return at(Math.abs(a - PI) < 1e-6 ? PI : a, t, lift);
  };
  b.grid("robe", range(20, (v) => range(88, (u) => cloth(u, v, 0))), { ...opt, color: pleats });
  b.grid("trim", [0.9, 0.935, 0.965, 0.998].map((v) => range(88, (u) => cloth(u, v, 0.0035))), { ...opt, uv: (p, j, i) => [i / 9, j / 3] });
  for (const edge of [0, 1])
    b.grid("trim", range(20, (v) => [0, 0.008, 0.016, 0.024].map((k) => cloth(edge ? 1 - k : k, v * 0.995, 0.0045))), { ...opt, uv: (p, j, i) => [j / 3, i / 3] });
  // 안감: 뒤 자락 안쪽의 옥녹
  b.grid("inner", range(12, (v) => range(44, (u) => {
    const a = mix(1.15, TAU - 1.15, u);
    return at(Math.abs(a - PI) < 1e-6 ? PI : a, mix(0.25, endAt(a) * 0.985, v), -0.006);
  })), { ...opt, color: () => 0.7 });
  // 앞 드림: 허리띠에서 무릎께까지 늘어지는 뾰족한 천
  const flap = (u, v, lift) => at((u * 2 - 1) * mix(0.44, 0.3, v), v * (0.5 + 0.06 * (1 - Math.abs(u * 2 - 1))), lift);
  b.grid("robeDark", range(16, (v) => range(12, (u) => flap(u, v, 0.008))), { ...opt, color: () => 1.25 });
  for (const [u0, u1] of [[0, 0.09], [0.91, 1]]) b.grid("trim", range(16, (v) => range(2, (k) => flap(mix(u0, u1, k), v, 0.0105))), { ...opt, uv: (p, j, i) => [j / 2, i / 3] });
  b.grid("trim", range(2, (k) => range(12, (u) => flap(u, mix(0.9, 1, k), 0.011))), { ...opt, uv: (p, j, i) => [i / 4, j / 2] });
  const tip = flap(0.5, 1, 0.012);
  b.ellipsoid("jade", [0, tip[1] - 0.012, tip[2]], [0.009, 0.011, 0.005], { w: robeWeights, seg: 10 });
  for (let i = -2; i <= 2; i++) b.tube("sash", [[i * 0.002, tip[1] - 0.022, tip[2]], [i * 0.006, tip[1] - 0.085, tip[2] + 0.002]], () => 0.0026, { seg: 4, w: robeWeights, up: [1, 0, 0] });
  // 속 웃옷 자락
  b.grid("robeDark", range(8, (v) => range(72, (u) => at(u * TAU - PI, v * 0.27, -0.01))), { ...opt, color: pleats });
}

// ---------- 팔: 좁은 소매 + 왼 어깨 가죽 견갑 + 오른 완갑 · 왼 수전 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.04, 0.044], [1.455, 0.192, 0.044, 0.049, 0.054], [1.4, 0.219, 0.048, 0.052, 0.058], [1.3, 0.239, 0.043, 0.046, 0.052],
  [1.19, 0.256, 0.039, 0.042, 0.048], [1.13, 0.264, 0.041, 0.043, 0.052], [1.04, 0.27, 0.042, 0.043, 0.054], [0.97, 0.275, 0.034, 0.035, 0.039], [0.92, 0.278, 0.028, 0.031, 0.031],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const shade = (p) => clamp(1 + Math.sin(p[1] * 110 + p[2] * 45) * 0.12 * Math.exp(-(((p[1] - 1.15) / 0.08) ** 2)), 0.72, 1.08);
  b.grid("robe", [1.482, 1.46, 1.43, 1.4, 1.35, 1.3, 1.25, 1.2, 1.17, 1.14, 1.1, 1.05, 1.0, 0.97, 0.945, 0.92].map((y) => ringAt(y)), { w, ref, color: shade });
  // 완갑: 은 테 두 줄과 끈
  b.grid("leather", [1.085, 1.045, 1.0, 0.965, 0.935].map((y) => ringAt(y, 0.0065)), { w, ref });
  for (const y of [1.085, 1.068, 0.952, 0.935]) b.tube("steel", ringAt(y, 0.008), () => 0.0026, { seg: 6, caps: false, w, up: [0, 1, 0] });
  b.tube("leatherDark", range(60, (t) => {
    const p = ringAt(mix(0.962, 1.058, t), 0.0078);
    return p[Math.round(((t * 5) % 1) * (p.length - 1))];
  }), () => 0.0022, { seg: 5, w, up: [0, 1, 0] });
  const surf = (y, q, grow) => { const p = ringAt(y, grow); return p[Math.round(q * (p.length - 1))]; };
  if (s > 0) {
    // 견갑: 겹친 가죽 비늘 세 장 (바깥쪽 반만)
    for (let i = 0; i < 3; i++) {
      const top = 1.492 - i * 0.04;
      b.grid("leather", [0, 0.5, 1].map((v) => range(18, (u) => {
        const a = mix(0.06, 0.44, u); // 소매 단면의 바깥(+x) 쪽
        return surf(top - v * (0.05 + Math.sin(u * PI) * 0.012), a, 0.012 + v * 0.008 + (2 - i) * 0.0025);
      })), { w, ref, color: () => 0.86 + i * 0.1 });
      b.tube("steel", range(18, (u) => surf(top - 0.05 - Math.sin(u * PI) * 0.012, mix(0.06, 0.44, u), 0.021 + (2 - i) * 0.0025)), () => 0.0026, { seg: 5, w, up: [0, 1, 0] });
    }
    // 수전(袖箭): 완갑 바깥에 얹은 통과 화살촉 셋
    for (const dz of [-0.016, 0, 0.016]) {
      const x = s * 0.319;
      b.tube("steel", [[x, 1.07, dz], [x, 0.952, dz]], () => 0.0072, { seg: 8, w, up: [1, 0, 0] });
      b.tube("gold", [[x, 0.952, dz], [x, 0.944, dz]], () => 0.0088, { seg: 8, w, up: [1, 0, 0] });
      b.tube("steel", [[x, 0.944, dz], [x, 0.93, dz], [x, 0.912, dz]], (t, i) => [0.0036, 0.0048, 0.0004][i], { seg: 4, w, up: [1, 0, 0], flat: true });
    }
    for (const y of [1.045, 0.975]) b.tube("leatherDark", [[s * 0.31, y, -0.027], [s * 0.33, y, 0], [s * 0.31, y, 0.027]], () => [0.0045, 0.0072], { seg: 6, w, up: [0, 1, 0] });
  }
  buildGlove(b, s, s > 0 ? 0.85 : 0.2);
}

/** 반장갑 낀 손: 손바닥과 첫 마디는 가죽, 끝은 맨살 */
function buildGlove(b, s, curl) {
  const side = s > 0 ? "Left" : "Right", fore = side + "ForeArm", wrist = side + "Hand";
  const hx = s * 0.28;
  const hw = (p) => { const h = smooth(0.915, 0.875, p[1]); return [[fore, 1 - h], [wrist, h]]; };
  b.tube("leatherDark", [[hx, 0.914, 0.008], [hx, 0.882, 0.01], [hx + s * 0.003, 0.853, 0.012], [hx + s * 0.002, 0.828, 0.012]],
    (t) => [mix(0.024, 0.018, t), mix(0.029, 0.041, Math.sin(t * PI * 0.65))], { seg: 16, up: [1, 0, 0], w: hw });
  for (let f = 0; f < 4; f++) {
    const z = 0.04 - f * 0.0188, len = [0.95, 1.05, 1, 0.82][f];
    const p0 = [hx + s * 0.004, 0.838, z], p1 = [hx + s * (0.008 - curl * 0.006), 0.8 + (1 - len) * 0.02, z * 1.02];
    const p2 = [hx - s * (0.004 + curl * 0.02), mix(0.772, 0.797, curl), z * 1.02];
    const p3 = [hx - s * (0.008 + curl * 0.022), mix(0.752, 0.826, curl), z];
    const path = spline([p0, p1, p2, p3], 6), cut = 8;
    b.tube("leatherDark", path.slice(0, cut), () => 0.0102, { seg: 10, up: [0, 0, 1], w: hw });
    b.tube("hand", path.slice(cut - 2), (t) => mix(0.009, 0.0068, t), { seg: 10, up: [0, 0, 1], w: hw });
  }
  b.tube("leatherDark", spline([[hx - s * 0.008, 0.885, 0.03], [hx - s * 0.016, 0.852, 0.052]], 4), () => 0.0145, { seg: 10, up: [0, 0, 1], w: hw });
  b.tube("hand", spline([[hx - s * 0.016, 0.852, 0.052], [hx - s * (0.02 + curl * 0.01), 0.824, 0.05], [hx - s * (0.018 + curl * 0.02), 0.808, 0.042 - curl * 0.008]], 5),
    (t) => mix(0.012, 0.008, t), { seg: 10, up: [0, 0, 1], w: hw });
}

/** 손가락 사이에 부채꼴로 끼운 비도 세 자루(오른손) */
function buildKnives(b) {
  const w = () => [["RightHand", 1]];
  [[0.0306, 0.4], [0.012, 0], [-0.007, -0.4]].forEach(([z, th]) => {
    const base = [-0.279, 0.826, z], d = [0, -Math.cos(th), Math.sin(th)];
    const at = (k) => add(base, mul(d, k));
    b.tube("sash", [at(-0.012), at(0.03)], () => 0.0042, { seg: 8, w, up: [1, 0, 0] });
    b.tube("gold", [at(0.03), at(0.04)], () => [0.0045, 0.0075], { seg: 8, w, up: [1, 0, 0] });
    b.tube("steel", [0.04, 0.07, 0.115, 0.15, 0.178].map(at), (t, i) => [[0.0022, 0.0062], [0.003, 0.0135], [0.0028, 0.0125], [0.0018, 0.007], [0.0002, 0.0004]][i], { seg: 4, w, up: [1, 0, 0], flat: true });
    const r = at(-0.022);
    b.tube("steel", range(10, (t) => [r[0], r[1] + Math.cos(t * TAU) * 0.008, r[2] + Math.sin(t * TAU) * 0.008]), () => 0.0022, { seg: 5, caps: false, w, up: [1, 0, 0] });
  });
}

// ---------- 다리: 검은 바지 + 무릎까지 오는 장화 + 허벅지 암기띠 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.092;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.084, 0.985, 0], [s * 0.093, 0.82, 0.004], [s * 0.096, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.075, -0.004]], 7);
  const br = (y) => sample([[0.075, 0.037], [0.16, 0.039], [0.3, 0.05], [0.4, 0.055], [0.52, 0.053], [0.66, 0.064], [0.85, 0.076], [0.985, 0.07]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 20, w, up: [1, 0, 0] });
  const boot = spline([[x, 0.47, 0.006], [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.085, -0.004]], 8);
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]) + 0.009, { seg: 22, caps: false, w, up: [1, 0, 0] });
  const hoop = (y, grow, mat, r) => b.tube(mat, range(24, (t) => [x + Math.cos(t * TAU) * (br(y) + grow), y, Math.sin(t * TAU) * (br(y) + grow)]),
    () => r, { seg: 6, caps: false, w, up: [0, 1, 0] });
  hoop(0.47, 0.011, "steel", 0.004); hoop(0.43, 0.011, "sash", 0.0052); hoop(0.2, 0.011, "leather", 0.0065);
  b.ellipsoid("steel", [x, 0.455, br(0.455) + 0.012], [0.02, 0.026, 0.008], { w, seg: 12 });
  if (s < 0) { // 허벅지에 두른 암기띠
    hoop(0.7, 0.005, "leather", 0.011); hoop(0.65, 0.005, "leather", 0.008);
    for (let i = 0; i < 5; i++) {
      const a = PI * 0.62 + i * 0.22, r = br(0.69) + 0.013, q = [x + Math.cos(a) * r, 0, Math.sin(a) * r];
      b.tube("steel", [[q[0], 0.74, q[2]], [q[0], 0.715, q[2]], [q[0], 0.648, q[2]]], (t, k) => [0.0042, 0.0036, 0.0006][k], { seg: 6, w, up: [1, 0, 0] });
      b.ellipsoid("sash", [q[0], 0.746, q[2]], [0.0052, 0.008, 0.0052], { w, seg: 8 });
    }
  }
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "leather" });
}

// ---------- 머리: 반만 올려 묶은 긴 생머리, 은관과 비녀, 비스듬한 앞머리 ----------
const HAIRLINE = [[0, 1.822], [18, 1.828], [36, 1.82], [52, 1.796], [66, 1.75], [74, 1.696], [82, 1.728], [96, 1.75],
  [112, 1.716], [128, 1.652], [150, 1.628], [180, 1.62]];
const KNOT = [0, 1.884, -0.045];
function buildHair(b, sway) {
  const rnd = random(881), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.008 + Math.sin(a * 41 + t * 3) * 0.0011 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 56; i++) { // 정수리에서 매듭으로 모은 결
    const a = (i + 0.5) / 56 * TAU - PI, y0 = mix(lineAt(a), 1.866, 0.35), aa = Math.abs(a);
    const mid = headPoint(a * (aa < 2.4 ? 1.2 : 1), mix(y0, 1.874, 0.55), 0.013, false);
    lock("hair", [headPoint(a, y0, 0.006, false), mid, [Math.sin(a) * 0.016, KNOT[1] - 0.012, KNOT[2] + Math.cos(a) * 0.016]],
      tuft(0.0072, 0.0028, 0.3), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.76 + rnd() * 0.45 });
  }
  b.ellipsoid("hair", KNOT, [0.023, 0.022, 0.023], { w: headW, seg: 16, color: () => 0.82 });
  for (let i = 0; i < 20; i++) { // 매듭에서 뒤로 넘어가는 가닥
    const u = rnd() * 2 - 1;
    lock("hair", [[u * 0.012, KNOT[1] + 0.006, KNOT[2] - 0.016], [u * 0.026, 1.884, -0.108], [u * 0.044, 1.8, -0.148 - rnd() * 0.01], [u * 0.05, 1.68 + rnd() * 0.04, -0.15]],
      tuft(0.0075, 0.003, 0.18), { into: sway, steps: 4, seg: 5, up: [1, 0, 0], color: () => 0.76 + rnd() * 0.45 });
  }
  for (let i = 0; i < 92; i++) { // 등으로 곧게 떨어지는 긴 머리
    const u = (i + 0.5) / 92 * 2 - 1, a = PI + u * 1.3, au = Math.abs(u);
    const root = headPoint(a, mix(1.795, 1.73, au) - rnd() * 0.04, 0.01, false);
    const end = 1.415 + au * au * 0.13 + rnd() * 0.045, z = -0.16 + au * au * 0.074 - rnd() * 0.012;
    lock("hair", [root, [root[0] * 1.05, root[1] - 0.07, Math.min(root[2] - 0.014, z + 0.032)],
      [root[0] * 1.02 + (rnd() - 0.5) * 0.008, mix(root[1], end, 0.6), z], [root[0] * 0.86 + (rnd() - 0.5) * 0.012, end, z + 0.004]],
      tuft(0.0088 + rnd() * 0.003, 0.0032, 0.18), { into: sway, steps: 5, seg: 5, up: [1, 0, 0], color: () => 0.76 + rnd() * 0.46 });
  }
  // 앞머리: 왼쪽 가르마에서 오른 눈썹 바깥으로 비스듬히 넘긴 다발
  for (let i = 0; i < 44; i++) {
    const k = i / 43, d = (rnd() - 0.5) * 0.005, root = headPoint(0.44 - k * 0.62, 1.826 - (rnd() - 0.5) * 0.008, 0.005, false);
    const x1 = -0.012 - k * 0.046, y1 = 1.809 - k * 0.022 - (rnd() - 0.5) * 0.008;
    const x2 = -0.06 - k * 0.022, y2 = 1.772 - k * 0.022;
    lock("hair", [root, [x1 + d, y1, faceZ(x1, y1, 0.009 + rnd() * 0.006)], [x2 + d, y2, faceZ(x2, y2, 0.012 + rnd() * 0.004)],
      [-0.085 - k * 0.006 + d, 1.685 + rnd() * 0.035 - k * 0.02, 0.06 - k * 0.012]],
      tuft(0.0052, 0.0022, 0.18), { steps: 5, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.46 });
  }
  for (let i = 0; i < 18; i++) { // 가르마 왼쪽의 짧은 앞머리
    const k = i / 17, root = headPoint(0.46 + k * 0.48, 1.824, 0.005, false), d = (rnd() - 0.5) * 0.005;
    lock("hair", [root, [0.056 + k * 0.022 + d, 1.8 - k * 0.012, faceZ(0.058 + k * 0.02, 1.8 - k * 0.012, 0.01)], [0.079 + k * 0.006 + d, 1.752 - k * 0.012, 0.064 - k * 0.012], [0.083 + d, 1.69 - k * 0.012, 0.055 - k * 0.012]],
      tuft(0.0046, 0.0022, 0.18), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.44 });
  }
  for (const s of [-1, 1]) // 귀 앞으로 가슴께까지 내려오는 옆머리
    for (let i = 0; i < 8; i++) {
      const d = (rnd() - 0.5) * 0.007, root = headPoint(s * (0.92 + i * 0.03), 1.8, 0.006, false);
      lock("hair", [root, [s * (0.082 + d), 1.755, 0.046 + d], [s * (0.088 + d), 1.675, 0.04 + d], [s * (0.086 + d), 1.61, 0.052 + d], [s * (0.082 + d * 2), 1.545 + rnd() * 0.035, 0.08 + d]],
        tuft(0.0046, 0.0022, 0.16), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.42 });
    }
}

/** 은 속발관 + 가로지른 비녀 + 비녀 끝의 보라 술 */
function buildCrown(b, tassel) {
  const [kx, ky, kz] = KNOT;
  const band = (y, r) => range(36, (t) => [kx + Math.cos(t * TAU) * r, y, kz + Math.sin(t * TAU) * r]);
  const dim = () => 0.62;
  b.grid("steel", [band(ky - 0.022, 0.024), band(ky - 0.012, 0.028), band(ky + 0.01, 0.027), band(ky + 0.014, 0.022)], { w: headW, ref: KNOT, color: dim });
  for (const y of [ky - 0.012, ky + 0.01]) b.tube("gold", band(y, 0.0285), () => 0.0022, { seg: 5, caps: false, w: headW, up: [0, 1, 0] });
  for (const [a, h] of [[0, 0.03], [-0.62, 0.019], [0.62, 0.019]]) { // 앞의 세 날
    const x = kx + Math.sin(a) * 0.027, z = kz + Math.cos(a) * 0.027;
    b.tube("steel", [[x, ky + 0.004, z], [x * 1.06, ky + 0.004 + h * 0.5, z + 0.001], [x * 1.1, ky + 0.01 + h, z - 0.002]], (t, j) => [[0.0092, 0.0026], [0.007, 0.0024], [0.0006, 0.0006]][j], { seg: 8, w: headW, up: [1, 0, 0], color: dim });
  }
  b.ellipsoid("jade", [kx, ky - 0.008, kz + 0.029], [0.0065, 0.0085, 0.004], { w: headW, seg: 12 });
  b.tube("steel", [[-0.06, ky - 0.004, kz], [0.068, ky + 0.004, kz]], (t) => 0.0018 + t * 0.0016, { seg: 8, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [0.07, ky + 0.004, kz], [0.0058, 0.0055, 0.0055], { w: headW, seg: 10 });
  const t = () => [["pin0", 1]], p = [0.072, ky, kz];
  tassel.tube("sash", [p, [0.074, ky - 0.03, kz]], () => 0.0018, { seg: 5, w: t, up: [1, 0, 0] });
  tassel.ellipsoid("steel", [0.074, ky - 0.034, kz], [0.0058, 0.0072, 0.0058], { w: t, seg: 10 });
  for (let i = -3; i <= 3; i++)
    tassel.tube("sash", [[0.074 + i * 0.001, ky - 0.04, kz], [0.076 + i * 0.0032, ky - 0.1 - (i % 2) * 0.006, kz + i * 0.002]], () => 0.0019, { seg: 4, w: t, up: [0, 0, 1] });
}

/** 가늘고 날카롭게 뻗은 눈썹 */
function buildBrows(lock) {
  const rnd = random(131);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 26; i++) {
      const k = (i % 13) / 12, row = i < 13 ? 0 : 1, x = mix(0.012, 0.052, k) + (rnd() - 0.5) * 0.0016;
      const y = 1.7395 + k * 0.0052 + Math.sin(k * PI) * 0.0022 + row * 0.0014 * (1 - k) + (rnd() - 0.5) * 0.001;
      lock("hair", [on(x, y - 0.0006, 0.001), on(x + 0.0055, y + 0.0006, 0.0028), on(x + 0.012, y + 0.001, 0.0032)],
        tuft(0.0015, 0.001), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.3 });
    }
  }
}

/** 호리호리하고 날랜 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 0.97], [1.12, 0.95], [1.24, 0.99], [1.34, 1.04], [1.45, 1.06], [1.57, 1.02]];
  const SHIFT = 0.006;
  for (const b of builders) {
    const arm = new Set();
    for (const [name, i] of Object.entries(b.boneIndex)) if (/(Arm|Hand|Shoulder)$/.test(name)) arm.add(i);
    for (const p of b.parts.values())
      for (let v = 0; v < p.pos.length / 3; v++) {
        const i = v * 3, y = p.pos[i + 1];
        let x = p.pos[i], wa = 0;
        for (let k = 0; k < 4; k++) if (arm.has(p.si[v * 4 + k])) wa += p.sw[v * 4 + k];
        const s = Math.sign(x);
        if (y < 1.56) {
          const k = sample(WIDTH, Math.max(0.6, y))[0];
          const body = s * (Math.abs(x) < 0.17 ? Math.abs(x) * k : Math.abs(x) + 0.17 * (k - 1));
          x = mix(body, x + s * SHIFT, clamp(wa, 0, 1));
        }
        p.pos[i] = x;
      }
  }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make(), tassel = make();
  const sway = { hair: make() };
  buildTorso(body); buildBandolier(body); buildBelt(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair);
  buildCrown(body, tassel); buildBrows(makeLock(body));
  buildKnives(prop);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, sway_hair: sway.hair, sway_pin: tassel };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.5, 0.2] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-dangga.mjs", palette });
