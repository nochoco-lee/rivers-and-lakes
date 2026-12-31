// tools/models/hero-kunlun.mjs — 곤륜파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_kunlun_master_skinned.gltf
//   사용법: node tools/models/hero-kunlun.mjs
// 설산의 노검객(묘매, 67세 · 빙심검사): 은빛 머리와 짧고 빽빽한 수염, 흰 털 깃과 긴 망토, 가죽 팔보호대와 장화,
// 앞에 짚고 선 넓은 검(두 손을 손잡이에 모은다), 망토에는 설산과 눈꽃.
import { add, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.kunlun_sect_master;

/** 털 한 다발: 뿌리에서 dir 쪽으로 눕는 가는 뿔 */
function furTufts(b, count, seed, at, { len = 0.03, r = 0.0062, w, mat = "fur" }) {
  const rnd = random(seed);
  for (let i = 0; i < count; i++) {
    const [p, out, down] = at(rnd(), rnd());
    const l = len * (0.7 + rnd() * 0.7);
    const mid = add(add(p, mul(out, l * 0.34)), mul(down, l * 0.34)), tip = add(add(p, mul(out, l * 0.34)), mul(down, l * 0.98)); // 옷 위에 눕는다
    const shade = 0.82 + rnd() * 0.3;
    b.tube(mat, [p, mid, tip], (t) => r * 1.18 * (1 - t * 0.9), { seg: 3, caps: false, w, color: () => shade });
  }
}

// ---------- 몸통: 남청 도포 + 겹옷 + 가죽 끈 ----------
const openAt = (y) => mix(0.24, 0.36, smooth(1.02, 1.3, y)) + smooth(1.43, 1.56, y) * 0.4;
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 34 - 0.2 * Math.exp(-(((p[1] - 1.12) / 0.025) ** 2)), 0.64, 1.1);
  };
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  const coatYs = range(34, (t) => mix(1.02, 1.568, t));
  b.grid("robeDark", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.016 + foldTorso(a, y) * 0.7);
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1])
    b.grid("trim", coatYs.map((y) => [0, 0.08, 0.16, 0.24].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.022 + (k > 0.02 && k < 0.22 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("inner", [[-0.05, 1.572], [-0.032, 1.49], [-0.006, 1.425], [0.024, 1.36]], 0.03, 0.009);
  band("inner", [[0.05, 1.572], [0.034, 1.495], [0.006, 1.42], [-0.03, 1.34]], 0.03, 0.012);
  band("leather", [[-0.155, 1.47], [-0.08, 1.36], [0.01, 1.24], [0.11, 1.13]], 0.034, 0.03); // 가슴을 가로지르는 가죽 끈
  const z = torsoPoint(0, 1.265, 0.046)[2];
  snowClasp(b, [-0.012, 1.262, z], 0.032, bodyWeights);
  b.ellipsoid("trousers", [0, 0.95, 0], [0.14, 0.1, 0.1], { w: hipsW });
}

/** 은 눈꽃 장식 + 빙옥 */
function snowClasp(b, [x, y, z], r, w) {
  b.ellipsoid("steel", [x, y, z], [r * 0.62, r * 0.62, r * 0.22], { w, seg: 18 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + PI / 2;
    b.tube("steel", [[x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, z], [x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2, z - r * 0.08]],
      (t) => r * (0.16 - t * 0.1), { seg: 6, w, up: [0, 0, 1] });
  }
  b.ellipsoid("ice", [x, y, z + r * 0.2], [r * 0.36, r * 0.36, r * 0.24], { w, seg: 14 });
}

// ---------- 털 깃(肩毛): 어깨를 두르는 흰 모피 ----------
function buildMantle(b) {
  // 앞은 낮게 벌어지고 뒤와 옆은 도톰하게 솟는다. a: 0 = 정면
  const path = (a, v) => { // v: 0 = 목 쪽, 1 = 바깥 끝
    const s = Math.sin(a), c = Math.cos(a), side = Math.abs(s) ** 1.2;
    const rx = mix(0.086, 0.268, v), rz = mix(c > 0 ? 0.084 : 0.092, c > 0 ? 0.155 : 0.168, v);
    const y = mix(1.57, c > 0 ? 1.405 : 1.41, v ** 1.25) + Math.sin(v * PI) * (0.026 + side * 0.012) - side * v * 0.012;
    return [s * rx, y, c * rz - 0.006];
  };
  const w = (p) => {
    const sh = smooth(0.14, 0.27, Math.abs(p[0])), side = p[0] > 0 ? "Left" : "Right";
    return [["Spine2", 1 - sh * 0.75], [side + "Shoulder", sh * 0.45], [side + "Arm", sh * 0.3]];
  };
  const gap = 0.42;
  const angles = range(56, (t) => mix(gap, TAU - gap, t));
  b.grid("fur", [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => angles.map((a) => path(a, v))),
    { w, ref: [0, 1.3, 0], color: (p, j, i) => 0.8 + 0.16 * Math.sin(i * 2.3 + j * 1.7) * Math.sin(i * 0.9) });
  furTufts(b, 620, 17, (u, v0) => {
    const a = mix(gap, TAU - gap, u), v = Math.sqrt(v0);
    const p = path(a, v), q = path(a, Math.min(1, v + 0.06)), o = path(a, Math.max(0, v - 0.06));
    const down = unit([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
    const out = unit([Math.sin(a) * 0.5, 0.8, Math.cos(a) * 0.5]);
    return [p, out, down];
  }, { len: 0.034, r: 0.0075, w });
}

// ---------- 망토: 등 뒤로 종아리까지 ----------
const CAPE_TOP = 1.5, CAPE_HEM = 0.26;
function capePoint(a, t, lift = 0) { // a: PI = 등 한가운데
  const s = Math.sin(a), c = Math.cos(a), k = smooth(0, 0.22, t);
  const fold = 1 + t * (0.085 * Math.sin(a * 11 + 1.3) + 0.03 * Math.sin(a * 23));
  const rx = mix(0.17, 0.25, k) + t * 0.14, rz = mix(0.12, 0.165, k) + t ** 1.1 * 0.19;
  return [s * (rx + lift) * fold, mix(CAPE_TOP, CAPE_HEM + Math.abs(s) * 0.05, t), c * (rz + lift) * fold - 0.006];
}
function buildCape(cape) {
  const w = () => [["Spine2", 1]];
  const a0 = PI - 1.32, a1 = PI + 1.32;
  const ts = range(28, (t) => t);
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((CAPE_TOP - p[1]) / (CAPE_TOP - CAPE_HEM), 0, 1);
    return clamp(1 + t * (0.18 * Math.sin(a * 11 + 1.3) + 0.06 * Math.sin(a * 23)), 0.68, 1.16);
  };
  const sheet = (mat, rows, extra = {}) => cape.grid(mat, rows.map((t) => range(60, (u) => capePoint(mix(a0, a1, u), t, extra.lift))),
    { w, ref: (m) => [0, m[1], 0], ...extra });
  sheet("robeDark", ts, { color: shade });
  sheet("robe", ts, { lift: -0.006, color: (p) => shade(p) * 0.85 }); // 안감
  sheet("trim", [0.86, 0.885, 0.915, 0.94], { uv: (p, j, i) => [i / 7, j / 3], lift: 0.004 });
  cape.grid("emblem", range(20, (v) => range(20, (u) => capePoint(PI - 0.56 + u * 1.12, mix(0.24, 0.62, v), 0.007))),
    { w, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [i / 20, 1 - j / 20] });
  furTufts(cape, 520, 23, (u, v) => { // 밑단의 털
    const a = mix(a0, a1, u), t = 0.945 + v * 0.055, p = capePoint(a, t, 0.006);
    return [p, unit([p[0], 0, p[2]]), [0, -1, 0]];
  }, { len: 0.034, r: 0.0072, w });
  for (const a of [a0, a1]) // 앞자락 선
    cape.tube("gold", range(24, (t) => capePoint(a, t, 0.003)), () => 0.004, { seg: 5, w, up: [0, 0, 1] });
}

// ---------- 허리: 넓은 가죽띠 + 은 버클 + 빙옥 + 앞 드림 ----------
function buildSash(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.015, 0.014), ring(1.025, 0.027), ring(1.08, 0.03), ring(1.135, 0.027), ring(1.145, 0.014)],
    { w: bodyWeights, color: (p, j) => (j === 2 ? 1.04 : 0.82) });
  b.grid("leatherDark", [ring(1.045, 0.031), ring(1.05, 0.037), ring(1.11, 0.037), ring(1.115, 0.031)], { w: bodyWeights });
  for (const y of [1.05, 1.11]) b.tube("steel", ring(y, 0.0375), () => 0.0026, { seg: 5, caps: false, w: bodyWeights, up: [0, 1, 0] });
  for (const a of [-1.45, -0.95, -0.52, 0.52, 0.95, 1.45]) {
    const p = torsoPoint(a, 1.08, 0.039);
    b.ellipsoid("steel", p, [0.011, 0.016, 0.011], { w: bodyWeights, seg: 12 });
  }
  snowClasp(b, [0, 1.08, torsoPoint(0, 1.08, 0.046)[2]], 0.046, bodyWeights);
}

// ---------- 자락: 무릎 아래까지의 짧은 전포 + 앞 드림 ----------
const SKIRT_END = 0.74; // skirtPoint 의 t. 종아리 위에서 끝나 장화가 드러난다
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleats = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.95 + t * (0.14 * Math.sin(a * 12 + 0.6) + 0.04 * Math.sin(a * 25)), 0.72, 1.1) * (1 - 0.2 * Math.exp(-t * 16));
  };
  const sheet = (mat, ts, cols, a0, a1, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t * SKIRT_END, coat, extra.lift))), { ...opt, ...extra });
  sheet("robe", range(18, (t) => t), 72, -PI, PI, false, { color: pleats });
  const open = 0.42;
  sheet("robeDark", range(18, (t) => t), 64, open, TAU - open, true, { color: pleats });
  sheet("trim", [0.86, 0.9, 0.95, 0.995], 64, open, TAU - open, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(24, (t) => [0, 0.045, 0.09, 0.13].map((k) => {
      const q = skirtPoint(a + dir * k, t * SKIRT_END * 0.99, true);
      return [q[0] * 1.012, q[1], q[2] * 1.012];
    })), { ...opt, uv: (p, j, i) => [j / 3, i / 3] });
  // 앞 드림(蔽膝)
  const flap = (lift) => range(18, (t) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) => {
    const q = skirtPoint(u * mix(0.3, 0.26, t), t * 0.68, true, lift);
    return [q[0], q[1], q[2]];
  }));
  b.grid("leatherDark", flap(0.01), opt);
  b.grid("sash", flap(0.014).map((r) => r.map((p, i) => (i === 0 || i === 5 ? p : [p[0] * 0.8, p[1], p[2]]))), { ...opt, color: () => 0.8 });
  for (const i of [0, 5]) b.tube("steel", flap(0.016).map((r) => r[i]), () => 0.0032, { seg: 5, w: robeWeights, up: [0, 0, 1] });
  furTufts(b, 300, 31, (u, v) => { // 밑단의 털
    const a = mix(open + 0.1, TAU - open - 0.1, u), t = SKIRT_END * (0.975 + v * 0.03), p = skirtPoint(a, t, true, 0.008);
    return [p, unit([p[0], 0, p[2]]), [0, -1, 0]];
  }, { len: 0.028, r: 0.0065, w: robeWeights });
}

// ---------- 팔: 통 좁은 소매 + 가죽 팔보호대 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.032, 0.042, 0.046], [1.455, 0.198, 0.058, 0.058, 0.064], [1.4, 0.23, 0.068, 0.064, 0.072],
  [1.32, 0.243, 0.064, 0.062, 0.074], [1.22, 0.251, 0.062, 0.061, 0.08], [1.14, 0.262, 0.064, 0.061, 0.086],
  [1.07, 0.267, 0.054, 0.052, 0.062], [1.0, 0.272, 0.045, 0.044, 0.048], [0.945, 0.277, 0.036, 0.037, 0.038], [0.912, 0.278, 0.031, 0.033, 0.033],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.18, 1.14, 1.105, 1.07, 1.035, 1.0, 0.97, 0.945, 0.912];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 120 + p[2] * 40) * 0.13 * Math.exp(-(((p[1] - 1.15) / 0.1) ** 2)), 0.72, 1.1);
  b.grid("robe", ys.map((y) => ringAt(y)), { w, ref, color: shade });
  const br = [1.105, 1.07, 1.035, 1.0, 0.97, 0.945, 0.915];
  b.grid("leatherDark", br.map((y) => ringAt(y, 0.006)), { w, ref });
  for (const y of [1.098, 1.02, 0.925]) b.tube("steel", ringAt(y, 0.0085), () => 0.0036, { seg: 5, caps: false, w, up: [0, 1, 0] });
  furTufts(b, 90, 41 + s, (u, v) => {
    const p = ringAt(1.108 + v * 0.016, 0.006)[Math.floor(u * 36) % 36], c = ref(p);
    return [p, unit([p[0] - c[0], 0, p[2]]), [0, -1, 0]];
  }, { len: 0.022, r: 0.0058, w });
  buildHand(b, s, 1); // 두 손 모두 긴 자루를 감아쥔다
}

// ---------- 다리: 두꺼운 바지 + 털 달린 가죽 장화 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.094;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.088, 0.985, 0], [s * 0.096, 0.82, 0.004], [s * 0.098, 0.66, 0.004], [s * 0.096, 0.51, 0.006],
    [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.075, -0.004]], 7);
  const br = (y) => sample([[0.075, 0.044], [0.16, 0.046], [0.3, 0.062], [0.42, 0.068], [0.52, 0.062], [0.66, 0.07], [0.85, 0.078], [0.985, 0.072]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 22, w, up: [1, 0, 0] });
  const boot = spline([[x, 0.47, 0.004], [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.085, -0.004]], 7);
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]) + 0.009, { seg: 24, caps: false, w, up: [1, 0, 0] });
  for (const y of [0.34, 0.2])
    b.tube("leather", range(24, (t) => [x + Math.cos(t * TAU) * (br(y) + 0.012), y, Math.sin(t * TAU) * (br(y) + 0.012) - 0.002]),
      () => 0.0065, { seg: 6, caps: false, w, up: [0, 1, 0] });
  furTufts(b, 110, 53 + s, (u, v) => {
    const a = u * TAU, y = 0.455 + v * 0.028, r = br(y) + 0.008;
    return [[x + Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], [0, -1, 0]];
  }, { len: 0.03, r: 0.0068, w });
  buildFoot(b, s, fw, { welt: "leather" });
}

// ---------- 머리: 은빛 긴 머리 + 짧은 상투 + 은 머리띠 + 빽빽한 수염 ----------
const HAIRLINE = [[0, 1.832], [18, 1.836], [36, 1.834], [52, 1.808], [66, 1.752], [74, 1.7], [82, 1.732], [96, 1.754],
  [112, 1.72], [128, 1.652], [150, 1.62], [180, 1.612]];
const KNOT = [0, 1.868, -0.07];
function buildHair(b, sway) {
  const rnd = random(97), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.008 + Math.sin(a * 37 + t * 4) * 0.0012 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.78 : j === 1 ? 0.9 : 1) });
  for (let i = 0; i < 52; i++) { // 이마에서 뒤로 빗어 넘긴 결
    const a = ((i + 0.5) / 52) * TAU - PI + (rnd() - 0.5) * 0.07, y0 = lineAt(a) + 0.004;
    lock("hair", [headPoint(a, y0, 0.003, false), headPoint(a * 1.02, mix(y0, 1.869, 0.45), 0.012, false),
      headPoint(a * 1.1, mix(y0, 1.869, 0.72), 0.013, false), [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.012]],
      tuft(0.0078, 0.003, 0.42), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.82 + rnd() * 0.3 });
  }
  b.ellipsoid("hair", [0, 1.875, -0.086], [0.03, 0.03, 0.032], { w: headW, seg: 22 });
  for (const y of [1.868, 1.884])
    b.tube("leatherDark", range(24, (t) => [Math.cos(t * TAU) * 0.031, y, -0.086 + Math.sin(t * TAU) * 0.033]), () => 0.0045, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  for (let i = 0; i < 42; i++) { // 어깨 너머로 흐르는 긴 머리
    const u = (i + 0.5) / 42, a = mix(PI * 0.5, PI * 1.5, u), x = Math.sin(a), back = -Math.cos(a);
    const end = 1.38 + rnd() * 0.1 + Math.abs(x) * 0.08;
    lock("hair", [headPoint(a, 1.79 - rnd() * 0.02, 0.006, false), headPoint(a, 1.71, 0.015, false),
      [x * 0.09, 1.63, -0.088 - back * 0.055], [x * 0.11, 1.55, -0.11 - back * 0.07],
      [x * 0.108 + (rnd() - 0.5) * 0.02, 1.46, -0.135 - back * 0.07], [x * 0.085 + (rnd() - 0.5) * 0.03, end, -0.155 - back * 0.055]],
      flat(0.012 + rnd() * 0.006, 0.0048), { into: sway.hair, steps: 4, seg: 6, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.8 + rnd() * 0.32 });
  }
  // 은 머리띠와 이마의 빙옥
  const circlet = (a) => headPoint(a, 1.8 + Math.cos(a) * 0.004 - Math.max(0, -Math.cos(a)) * 0.02, 0.0135, false);
  b.tube("steel", range(64, (t) => circlet(t * TAU - PI)), () => [0.0062, 0.0036], { seg: 8, caps: false, w: headW, up: [0, 1, 0] });
  const f = circlet(0);
  snowClasp(b, [0, f[1], f[2] + 0.004], 0.017, headW);
  for (const s of [-1, 1]) lock("steel", [circlet(s * 0.34), circlet(s * 0.18), [0, f[1] - 0.011, f[2] + 0.004]], () => 0.0018, { steps: 4 });
  buildBrows(lock);
  buildBeard(b, lock, rnd);
}

function buildBrows(lock) {
  const rnd = random(61);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 40; i++) { // 숱 많은 흰 눈썹
      const k = (i % 20) / 19, row = i < 20 ? 0 : 1, x = mix(0.009, 0.054, k) + (rnd() - 0.5) * 0.002;
      const y = 1.7405 + Math.sin(k * PI * 0.7) * 0.0085 + row * 0.003 + (rnd() - 0.5) * 0.0025;
      lock("hair", [on(x, y - 0.0016, 0.001), on(x + 0.006, y + 0.001, 0.0042), on(x + 0.0135, y + 0.0004 - k * 0.002, 0.0052)],
        tuft(0.0025 - k * 0.0004, 0.0015), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.95 + rnd() * 0.25 });
    }
  }
}

function buildBeard(b, lock, rnd) {
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  for (const s of [-1, 1])
    for (let i = 0; i < 18; i++) { // 두텁게 덮는 콧수염
      const k = i / 17, x = 0.001 + k * 0.02, y = 1.668 - k * k * 0.004 + (rnd() - 0.5) * 0.0016;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.007, y - 0.004, 0.0062), on(s, x + 0.012, y - 0.012, 0.0075),
        on(s, x + 0.015, y - 0.022 - k * 0.012, 0.0072)], tuft(0.0034, 0.0021, 0.2), { steps: 4, seg: 5, up: [0, 1, 0], color: () => 0.86 + rnd() * 0.26 });
    }
  // 턱수염의 속살
  {
    const rows = range(10, (v) => range(36, (t) => {
      const u = t * 2 - 1, a = u * 1.36;
      const y0 = 1.636 + Math.abs(u) ** 1.8 * 0.052, y1 = 1.578 + Math.abs(u) ** 1.6 * 0.076;
      const y = mix(y0, Math.min(y0 - 0.004, y1), v);
      const p = headPoint(a, Math.max(1.602, y), 0.002 + Math.sin(v * PI * 0.8) * 0.009 * (1 - Math.abs(u) * 0.55));
      return y < 1.602 ? [p[0] * (1 - (1.602 - y) * 6), y, p[2] + (1.602 - y) * 0.2] : p;
    }));
    b.grid("hair", rows, { w: headW, ref: [0, 1.66, 0], color: () => 0.76 });
  }
  for (let i = 0; i < 170; i++) { // 속살 위의 결
    const u = rnd() * 2 - 1, v = rnd();
    const a = u * 1.34, y = mix(1.638 + Math.abs(u) ** 1.8 * 0.052, 1.606 + Math.abs(u) ** 1.8 * 0.05, v);
    const root = headPoint(a, y, 0.002), len = (0.03 + rnd() * 0.03) * (1 - Math.abs(u) * 0.55);
    lock("hair", [root, [root[0] * 1.03, root[1] - len * 0.4, root[2] + 0.009], [root[0] * 0.95, root[1] - len, root[2] + 0.011]],
      tuft(0.0055 + rnd() * 0.0025, 0.003, 0.3), { steps: 2, seg: 4, color: () => 0.78 + rnd() * 0.4 });
  }
}

/** 건장한 체구: 어깨와 가슴을 넓히고 팔은 그만큼 밖으로, 턱은 각지게 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 1.03], [1.12, 1.05], [1.24, 1.08], [1.34, 1.1], [1.45, 1.09], [1.57, 1.04]];
  const SHIFT = 0.012;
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
          if (y > 1.05 && y < 1.5 && wa < 0.5) p.pos[i + 2] *= 1.05;
        } else if (y < 1.77 && Math.abs(x) < 0.14) x *= 1 + 0.06 * Math.exp(-(((y - 1.648) / 0.045) ** 2));
        p.pos[i] = x;
      }
  }
}

// ---------- 넓은 검: 오른손에 쥔다. 서 있을 때는 끝을 땅에 짚는다 ----------
const GRIP = [-0.27, 0.822, 0.012], BLADE = unit([0, -0.5, -0.866]);
function buildSword(prop) {
  const w = () => [["RightHand", 1]];
  const along = (k) => add(GRIP, mul(BLADE, k));
  const side = unit([0, -BLADE[2], BLADE[1]]), up = [1, 0, 0]; // side: 칼날의 폭 방향
  // 칼날: 마름모 단면
  const profile = [[0.09, 0.034], [0.3, 0.033], [0.6, 0.031], [0.86, 0.029], [0.96, 0.02], [1.03, 0.0015]];
  for (const [fx, sh] of [[1, 1], [-1, 0.82]]) {
    prop.grid("steel", profile.map(([k, half]) => [-1, -0.55, 0, 0.55, 1].map((u) => {
      const p = add(along(k), mul(side, u * half));
      return [p[0] + fx * 0.0075 * (1 - Math.abs(u)) * Math.min(1, half / 0.02), p[1], p[2]];
    })), { w, ref: (m) => [GRIP[0], m[1], m[2]], flat: true, color: () => sh * 1.05 });
    prop.tube("ice", [along(0.12), along(0.8)].map((p) => [p[0] + fx * 0.0078, p[1], p[2]]), () => 0.0022, { seg: 5, w, up });
  }
  // 코등이: 넓은 은빛 날개
  prop.tube("steel", [add(along(0.1), mul(side, -0.085)), add(along(0.072), mul(side, -0.04)), along(0.064), add(along(0.072), mul(side, 0.04)), add(along(0.1), mul(side, 0.085))],
    (t) => [0.011, 0.006 + Math.sin(t * PI) * 0.01], { seg: 12, w, up });
  prop.ellipsoid("ice", [GRIP[0] - 0.012, along(0.068)[1], along(0.068)[2]], [0.006, 0.014, 0.014], { w, seg: 12 });
  prop.ellipsoid("ice", [GRIP[0] + 0.012, along(0.068)[1], along(0.068)[2]], [0.006, 0.014, 0.014], { w, seg: 12 });
  // 손잡이와 자루 끝: 위 손바닥이 자루 끝을 감싸 누를 높이
  prop.tube("leatherDark", [along(0.06), along(-0.01), along(-0.066)], () => 0.0135, { seg: 14, w, up });
  for (let i = 0; i < 5; i++) prop.tube("leather", [along(0.045 - i * 0.022), along(0.038 - i * 0.022)], () => 0.0148, { seg: 12, w, up });
  prop.tube("steel", [along(-0.062), along(-0.078)], () => 0.018, { seg: 14, w, up });
  prop.ellipsoid("steel", along(-0.09), [0.02, 0.02, 0.02], { w, seg: 16 });
  prop.ellipsoid("ice", [GRIP[0] + 0.017, along(-0.09)[1], along(-0.09)[2]], [0.007, 0.01, 0.01], { w, seg: 10 });
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make();
  const sway = { hair: make(), cape: make() };
  buildTorso(body); buildSash(body); buildSkirt(body); buildMantle(body); buildCape(sway.cape);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway);
  buildSword(prop);
  shape([body, blink, prop, sway.cape, sway.hair]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.5, 0.2], fur: [0xe6e4df, 0.95, 0], ice: [0x8fd4f2, 0.12, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-kunlun.mjs", palette });
