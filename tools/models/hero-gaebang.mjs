// tools/models/hero-gaebang.mjs — 개방 분타주(개방의 우두머리) 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_gaebang_chief_skinned.gltf
//   사용법: node tools/models/hero-gaebang.mjs
// 호걸형 걸개(심도익, 45세): 덥수룩한 머리와 구레나룻 수염, 기워 입은 누더기(타진 앞섶·해진 밑단),
// 드러난 가슴과 팔, 삼끈 허리띠에 직급 자루와 술 호리병, 맨발 짚신, 그리고 벽옥 타구봉.
import { add, sub, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, buildHand, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, skirtPoint, robeWeights, TOP, HEM } from "./hero-kit.mjs";

const DEF = HERO_NPCS.gaebang_npc1;
/** -1..1 사이를 오가는 삼각파의 절댓값(0..1). 해진 천 가장자리에 쓴다 */
const tri = (x) => Math.abs((((x % 1) + 1) % 1) - 0.5) * 2;

/** 덧댄 헝겊 조각과 듬성듬성한 바늘땀. at(u, v, lift) 는 조각 안 좌표(-0.5..0.5)를 곡면 위 점으로 바꾼다 */
function patch(b, mat, at, opt, seed) {
  const rnd = random(seed), skew = (rnd() - 0.5) * 0.18;
  const p = (u, v, lift) => at(u + v * skew, v - u * skew, lift);
  b.grid(mat, [-0.5, -0.25, 0, 0.25, 0.5].map((v) => [-0.5, -0.25, 0, 0.25, 0.5].map((u) => p(u, v, 0.003))), { ...opt, color: () => 0.86 + rnd() * 0.22 });
  const thread = mat === "inner" ? "leatherDark" : "inner";
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < 4; i++) {
      const k = -0.36 + i * 0.24 + (rnd() - 0.5) * 0.06, flip = side % 2 ? 1 : -1;
      const q = (d) => (side < 2 ? p(k, flip * (0.5 + d), 0.0052) : p(flip * (0.5 + d), k, 0.0052));
      b.tube(thread, [q(-0.09), q(0.09)], () => 0.0016, { seg: 3, w: opt.w, up: [0, 1, 0] });
    }
}

// ---------- 몸통: 드러난 가슴 + 앞섶이 벌어진 누더기 ----------
const openAt = (y) => mix(0.1, 0.52, smooth(1.1, 1.42, y)) + smooth(1.45, 1.57, y) * 0.22;
const torsoShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 42 - 0.18 * Math.exp(-(((p[1] - 1.12) / 0.028) ** 2)), 0.68, 1.1);
};
const chestPad = (a, y) => 0.0135 * Math.exp(-(((Math.abs(a) - 0.4) / 0.24) ** 2) - (((y - 1.38) / 0.055) ** 2))
  - 0.005 * Math.exp(-((a / 0.07) ** 2)) * smooth(1.24, 1.3, y) * (1 - smooth(1.42, 1.48, y))
  - 0.0055 * Math.exp(-(((y - 1.318) / 0.014) ** 2)) * Math.exp(-(((Math.abs(a) - 0.4) / 0.3) ** 2));
function buildTorso(b) {
  // 가슴과 배의 맨살
  b.grid("hand", range(44, (t) => {
    const y = mix(1.08, 1.574, t), o = openAt(y) + 0.14;
    return range(40, (u) => { const a = mix(-o, o, u); return torsoPoint(a, y, chestPad(a, y)); });
  }), { w: bodyWeights, ref: center, color: (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + chestPad(a, p[1]) * 20 - 0.12 * Math.exp(-((a / 0.05) ** 2)) * smooth(1.14, 1.22, p[1]) * (1 - smooth(1.44, 1.5, p[1])), 0.72, 1.12);
  } });
  // 누더기 웃옷
  const ys = range(38, (t) => mix(0.97, 1.568, t));
  b.grid("robe", ys.map((y) => range(64, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.016 + foldTorso(a, y) * 0.9);
  })), { w: bodyWeights, ref: center, color: torsoShade });
  for (const s of [-1, 1]) // 거칠게 접은 깃
    b.grid("robeDark", ys.filter((y) => y > 1.07).map((y) => [0, 0.06, 0.13, 0.19].map((k) =>
      torsoPoint(s * (openAt(y) + k * mix(0.7, 1.1, tri(y * 9))), y, 0.022 + (k > 0.02 && k < 0.18 ? 0.006 : 0.001)))),
    { w: bodyWeights, ref: center, color: torsoShade });
  const on = (a0, y0, wa, h) => (u, v, lift) => {
    const a = a0 + u * wa, y = y0 + v * h;
    return torsoPoint(a, y, 0.016 + foldTorso(a, y) * 0.9 + lift);
  };
  const opt = { w: bodyWeights, ref: center };
  patch(b, "robeDark", on(1.12, 1.39, 0.5, 0.085), opt, 11);
  patch(b, "inner", on(-0.98, 1.2, 0.46, 0.08), opt, 12);
  patch(b, "trousers", on(2.25, 1.14, 0.48, 0.09), opt, 13);
  patch(b, "robeDark", on(-2.2, 1.43, 0.42, 0.075), opt, 14);
  // 등의 깁은 헝겊: 밥그릇과 타구봉 (range 는 0..1 을 넘긴다)
  b.grid("emblem", range(16, (v) => range(16, (u) => {
    const a = PI - 0.47 + u * 0.94, y = mix(1.42, 1.18, v);
    return torsoPoint(a, y, 0.022 + foldTorso(a, y) * 0.9);
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 16, 1 - j / 16] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.138, 0.1, 0.098], { w: hipsW });
}

// ---------- 허리: 헝겊 띠 + 꼰 삼끈 + 직급 자루 + 술 호리병 ----------
function buildBelt(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("robeDark", [ring(1.03, 0.019), ring(1.042, 0.029), ring(1.102, 0.03), ring(1.114, 0.018)], { w: bodyWeights, color: (p, j, i) => 0.9 + Math.sin(i * 1.3) * 0.08 });
  for (const phase of [0, PI]) // 꼰 새끼줄
    b.tube("bamboo", range(220, (t) => {
      const a = t * TAU - PI, q = t * TAU * 38 + phase;
      return torsoPoint(a, 1.07 + Math.sin(q) * 0.0085, 0.037 + Math.cos(q) * 0.0065);
    }), () => 0.0072, { seg: 6, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const k = torsoPoint(0.42, 1.068, 0.052);
  b.ellipsoid("bamboo", k, [0.026, 0.022, 0.016], { w: bodyWeights, seg: 14 });
  for (const [dx, end] of [[-0.05, 0.36], [0.06, 0.29]]) {
    const pts = spline([k, ...[0.08, 0.18, end].map((t) => skirtPoint(0.42 + dx * t * 3, t, true, 0.03))], 6);
    b.tube("bamboo", pts, () => 0.0085, { seg: 8, w: robeWeights, up: [1, 0, 0], color: (p, j) => 0.86 + (j % 2) * 0.24 });
    const q = pts[pts.length - 1];
    for (let i = -2; i <= 2; i++)
      b.tube("bamboo", [q, [q[0] + i * 0.007, q[1] - 0.05 - (i % 2) * 0.01, q[2] + 0.004]], () => 0.0032, { seg: 4, w: robeWeights, up: [0, 0, 1] });
  }
  // 직급을 나타내는 작은 자루들
  const mats = ["inner", "leather", "trousers", "robeDark"];
  [0.64, 0.92, 1.72, 2.16, 2.62, -2.72, -2.28].forEach((a, n) => {
    const t = 0.085 + (n % 3) * 0.018, c = skirtPoint(a, t, true, 0.034), mat = mats[n % 4], s = 1.08 + (n % 2) * 0.2;
    const top = torsoPoint(a, 1.055, 0.04);
    b.tube("bamboo", [top, [c[0], c[1] + 0.034 * s, c[2]]], () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
    const bag = [[0.05, 0.019], [0.038, 0.009], [0.022, 0.018], [0.004, 0.027], [-0.018, 0.031], [-0.038, 0.027], [-0.048, 0.014], [-0.05, 0.002]];
    b.tube(mat, bag.map(([h]) => [c[0], c[1] + h * s, c[2]]), (u, i) => { const r = bag[i][1] * s; return [r, r * 0.68]; },
      { seg: 16, w: robeWeights, up: [Math.cos(a), 0, -Math.sin(a)], caps: false, wave: (th, u) => 1 + 0.13 * Math.sin(th * 6) * (u < 0.25 ? 1 : 0.25), color: () => 0.9 + (n % 3) * 0.08 });
    b.tube("bamboo", range(14, (u) => [c[0] + Math.cos(u * TAU) * 0.0095 * s, c[1] + 0.038 * s, c[2] + Math.sin(u * TAU) * 0.008 * s]), () => 0.0028, { seg: 5, caps: false, w: robeWeights, up: [0, 1, 0] });
  });
  // 술 호리병
  const g = skirtPoint(-1.28, 0.17, true, 0.052);
  b.ellipsoid("gourd", [g[0], g[1] - 0.052, g[2]], [0.052, 0.054, 0.05], { w: robeWeights, seg: 20 });
  b.ellipsoid("gourd", [g[0], g[1] + 0.016, g[2]], [0.031, 0.034, 0.031], { w: robeWeights, seg: 18 });
  b.tube("gourd", [[g[0], g[1] + 0.044, g[2]], [g[0], g[1] + 0.066, g[2]]], () => 0.011, { seg: 10, w: robeWeights, up: [1, 0, 0] });
  b.ellipsoid("bamboo", [g[0], g[1] + 0.07, g[2]], [0.012, 0.009, 0.012], { w: robeWeights, seg: 10 });
  b.tube("bamboo", range(16, (u) => [g[0] + Math.cos(u * TAU) * 0.019, g[1] - 0.014, g[2] + Math.sin(u * TAU) * 0.019]), () => 0.005, { seg: 6, caps: false, w: robeWeights, up: [0, 1, 0] });
  b.tube("bamboo", [torsoPoint(-1.28, 1.06, 0.042), [g[0], g[1] + 0.05, g[2]], [g[0] + 0.004, g[1] - 0.012, g[2] + 0.02]], () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
}

// ---------- 자락: 무릎 길이의 해진 밑단 ----------
const SLIT = 0.07;
const hemAt = (a) => 0.57 + 0.1 * tri(a * 11 / TAU) + 0.035 * Math.sin(a * 5 + 1) + 0.03 * tri(a * 29 / TAU);
const pleats = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  return clamp(0.98 + t * (0.17 * Math.sin(a * 11 + 0.4) + 0.08 * Math.sin(a * 23)), 0.66, 1.1) * (1 - 0.18 * Math.exp(-t * 16));
};
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const at = (a, t, lift) => {
    const q = skirtPoint(a, t, true, lift);
    if (Math.abs(q[0]) < 1e-6) q[0] = 0; // 뒤 이음매가 걸을 때 벌어지지 않게
    return q;
  };
  b.grid("robe", range(18, (t) => range(104, (u) => {
    const a = mix(SLIT, TAU - SLIT, u);
    return at(a > PI - 1e-6 && a < PI + 1e-6 ? PI : a, t * hemAt(a), 0);
  })), { ...opt, color: pleats });
  for (const [a, dir] of [[SLIT, 1], [TAU - SLIT, -1]])
    b.grid("robeDark", range(18, (t) => [0, 0.05, 0.11].map((k) => {
      const q = at(a + dir * k, t * hemAt(a) * 0.98, 0.006);
      return q;
    })), { ...opt });
  const flapCols = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1];
  b.grid("trousers", range(14, (t) => flapCols.map((k) => at(k * 0.3 * mix(1, 0.82, t), t * (0.5 + 0.06 * tri(k * 1.7 + 0.2)), 0.012))), { ...opt, color: pleats });
  patch(b, "inner", (u, v, lift) => at(0.06 + u * 0.22, 0.31 - v * 0.1, 0.012 + lift), opt, 26);
  const on = (a0, t0, wa, h) => (u, v, lift) => at(a0 + u * wa, t0 - v * h, lift);
  patch(b, "inner", on(0.62, 0.38, 0.36, 0.14), opt, 21);
  patch(b, "robeDark", on(-0.9, 0.27, 0.4, 0.13), opt, 22);
  patch(b, "trousers", on(-2.5, 0.42, 0.38, 0.15), opt, 23);
  patch(b, "robeDark", on(2.05, 0.4, 0.34, 0.12), opt, 24);
  patch(b, "inner", on(3.45, 0.24, 0.3, 0.1), opt, 25);
}

// ---------- 팔: 근육이 드러난 맨팔 + 찢어 낸 반소매 + 헝겊 감개 ----------
const ARM = [ // [y, 중심 x, 옆 반폭, 앞뒤 반폭]
  [1.482, 0.16, 0.034, 0.044], [1.455, 0.19, 0.052, 0.056], [1.41, 0.218, 0.055, 0.056], [1.36, 0.231, 0.047, 0.049],
  [1.3, 0.243, 0.046, 0.053], [1.24, 0.25, 0.045, 0.05], [1.19, 0.256, 0.037, 0.04], [1.15, 0.262, 0.033, 0.037],
  [1.105, 0.266, 0.039, 0.042], [1.05, 0.27, 0.037, 0.04], [0.98, 0.274, 0.029, 0.031], [0.93, 0.277, 0.023, 0.027], [0.892, 0.279, 0.02, 0.025],
];
const ARM_ROWS = [...ARM].reverse();
const armPoint = (s, y, a, grow = 0) => {
  const [x, rx, rz] = sample(ARM_ROWS, y);
  return [s * x + Math.sin(a) * (rx + grow), y, Math.cos(a) * (rz + grow) - 0.002];
};
function buildArm(b, s) {
  const w = armWeights(s), ref = (m) => [s * sample(ARM_ROWS, m[1])[0], m[1], 0];
  const ring = (y, grow = 0) => range(28, (t) => armPoint(s, y, t * TAU, grow));
  b.grid("hand", [...ARM.map((r) => r[0]).flatMap((y, i, all) => (i < all.length - 1 ? [y, (y + all[i + 1]) / 2] : [y]))].map((y) => ring(y)),
    { w, ref, color: (p) => clamp(1 - 0.1 * Math.exp(-(((p[1] - 1.165) / 0.022) ** 2)) + 0.05 * Math.exp(-(((p[1] - 1.28) / 0.04) ** 2)), 0.8, 1.1) });
  const end = (a) => 1.285 + 0.055 * tri(a * 7 / TAU + (s > 0 ? 0.3 : 0)) - 0.02 * tri(a * 17 / TAU);
  const sleeve = (y, a, lift) => {
    const t = clamp((1.484 - y) / (1.484 - end(a)), 0, 1);
    return armPoint(s, y, a, 0.012 + t * 0.006 + 0.003 * Math.sin(a * 5 + t * 6) + lift);
  };
  b.grid("robe", range(9, (t) => range(42, (u) => {
    const a = u * TAU;
    return sleeve(mix(1.484, end(a), t), a, 0);
  })), { w, ref, color: (p, j) => clamp(0.94 + 0.12 * Math.sin(p[2] * 150 + j), 0.75, 1.1) });
  patch(b, s > 0 ? "inner" : "robeDark", (u, v, lift) => sleeve(1.39 + v * 0.07, s * 1.5 + u * 0.9, lift - 0.0008), { w, ref }, 31 + s);
  // 팔뚝에 감은 헝겊
  for (let i = 0; i < 6; i++) {
    const y = 0.945 + i * 0.021, tilt = (i % 2 ? 1 : -1) * 0.007;
    b.grid(i % 3 === 1 ? "inner" : "robeDark", [0, 1, 2].map((k) => range(28, (t) => {
      const a = t * TAU;
      return armPoint(s, y + (k - 1) * 0.0115 + Math.cos(a) * tilt, a, k === 1 ? 0.0055 : 0.0025);
    })), { w, ref, color: () => 0.85 + (i % 3) * 0.1 });
  }
  buildHand(b, s, 1); // 오른손은 타구봉, 왼손은 허리에 얹은 주먹
}

// ---------- 다리: 헐렁한 바지 + 행전 + 맨발 짚신 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.096;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.088, 0.985, 0], [s * 0.096, 0.82, 0.004], [s * 0.1, 0.66, 0.006], [s * 0.098, 0.51, 0.008], [x, 0.41, 0.002], [x, 0.345, -0.002]], 7);
  const br = (y) => sample([[0.34, 0.058], [0.4, 0.07], [0.46, 0.066], [0.52, 0.064], [0.66, 0.074], [0.85, 0.08], [0.985, 0.072]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 22, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.07 * Math.sin(a * 5 + t * 19) });
  const calf = spline([[x, 0.365, 0], [x, 0.29, -0.006], [x, 0.2, -0.004], [x, 0.135, -0.003]], 7);
  const cr = (y) => sample([[0.13, 0.034], [0.18, 0.037], [0.27, 0.052], [0.37, 0.056]], y)[0];
  b.tube("robeDark", calf, (t, i) => cr(calf[i][1]), { seg: 22, w, up: [1, 0, 0] });
  b.tube("inner", range(150, (t) => {
    const y = mix(0.145, 0.355, t), a = t * TAU * 6.5;
    return [x + Math.cos(a) * (cr(y) + 0.003), y, Math.sin(a) * (cr(y) + 0.003) - 0.004];
  }), () => 0.0048, { seg: 5, w, up: [0, 1, 0] });
  b.tube("hand", [[x, 0.142, -0.004], [x, 0.11, -0.005], [x, 0.075, -0.008], [x, 0.05, -0.012]], (t, i) => [0.031, 0.027, 0.029, 0.033][i], { seg: 18, w, up: [1, 0, 0] });
  // 맨발
  const sec = [[-0.062, 0.022, 0.056, 0.018], [-0.042, 0.037, 0.082, 0.016], [-0.004, 0.04, 0.092, 0.016], [0.042, 0.043, 0.064, 0.016], [0.092, 0.046, 0.044, 0.016], [0.122, 0.044, 0.035, 0.016]];
  const foot = ([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a), mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.75 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.75 * h, z];
  });
  b.grid("hand", [foot([-0.064, 0.002, 0.04, 0.032]), ...sec.map(foot), foot([0.128, 0.002, 0.028, 0.024])], { w: fw });
  for (let i = 0; i < 5; i++) { // 발가락: 안쪽이 크다
    const tx = x + s * (-0.03 + i * 0.0152), r = [0.0105, 0.0084, 0.0078, 0.0072, 0.0068][i];
    b.ellipsoid("hand", [tx, 0.016 + r * 0.9, 0.134 - i * i * 0.0016], [r * 0.86, r * 0.82, r * 1.5], { w: fw, seg: 10, rings: 6 });
  }
  // 짚신: 바닥과 새끼 끈
  const outline = [[-0.076, 0.028], [-0.05, 0.048], [0, 0.049], [0.05, 0.054], [0.11, 0.055], [0.148, 0.038], [0.16, 0.012]];
  const edge = (y, grow) => range(36, (t) => {
    const u = t < 0.5 ? t * 2 : 2 - t * 2, z = mix(-0.076, 0.16, u);
    return [x + (t < 0.5 ? 1 : -1) * (sample(outline, z)[0] + grow), y, z];
  });
  const mid = (y) => range(36, (t) => [x, y, mix(-0.07, 0.154, t < 0.5 ? t * 2 : 2 - t * 2)]);
  b.grid("bamboo", [mid(0.001), edge(0.001, -0.003), edge(0.008, 0.002), edge(0.016, -0.001), mid(0.016)], { w: fw, color: (p, j, i) => 0.82 + ((i + j) % 2) * 0.26 });
  const post = [x - s * 0.012, 0.05, 0.116];
  for (const k of [-1, 1])
    b.tube("bamboo", spline([post, [x + k * 0.032, 0.062, 0.07], [x + k * 0.046, 0.036, 0.02], [x + k * 0.047, 0.014, 0.008]], 5), () => 0.0052, { seg: 6, w: fw, up: [0, 0, 1] });
  b.tube("bamboo", [post, [post[0], 0.016, 0.13]], () => 0.005, { seg: 6, w: fw, up: [1, 0, 0] });
  b.tube("bamboo", range(22, (t) => [x + Math.cos(t * TAU) * 0.037, 0.092 + Math.sin(t * TAU) * 0.016, -0.008 + Math.sin(t * TAU) * 0.036]), () => 0.0046, { seg: 5, caps: false, w: fw, up: [0, 1, 0] });
}

// ---------- 머리: 덥수룩한 머리, 헝겊 두건, 대충 틀어 올린 상투 ----------
const HAIRLINE = [[0, 1.838], [18, 1.842], [36, 1.828], [52, 1.796], [66, 1.748], [74, 1.698], [82, 1.724], [96, 1.748],
  [112, 1.715], [128, 1.655], [150, 1.628], [180, 1.62]];
const KNOT = [0, 1.886, -0.056];
function buildHair(b, sway) {
  const rnd = random(613), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.009 + Math.sin(a * 21 + t * 9) * 0.0028 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 10, j / 8], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 150; i++) { // 헝클어진 머리칼
    const a = (rnd() * 2 - 1) * PI, aa = Math.abs(a), y0 = mix(Math.max(lineAt(a) + 0.006, 1.8), 1.868, rnd());
    const turn = (rnd() - 0.5) * 0.7 + (aa < 0.25 ? Math.sign(a || 1) * 0.5 : 0), a1 = a + turn, a2 = a + turn * 1.9;
    const drop = 0.02 + rnd() * 0.035;
    lock("hair", [headPoint(a, y0, 0.005, false), headPoint(a1, y0 - drop * 0.25, 0.015 + rnd() * 0.006, false),
      headPoint(a2, Math.max(aa < 1.1 ? 1.818 : 1.7, y0 - drop), 0.013 + rnd() * 0.012, false)],
      tuft(0.0085 + rnd() * 0.004, 0.0036, 0.25), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.72 + rnd() * 0.46 });
  }
  b.ellipsoid("hair", KNOT, [0.036, 0.032, 0.036], { w: headW, seg: 18, color: () => 0.82 });
  for (let i = 0; i < 30; i++) { // 상투에서 삐져나온 가닥
    const a = rnd() * TAU, h = rnd() * 0.9 + 0.1;
    const dir = unit([Math.cos(a) * (1 - h * 0.5), h, Math.sin(a) * (1 - h * 0.5) - 0.35]);
    const root = add(KNOT, mul(dir, 0.024));
    lock("hair", [root, add(KNOT, mul(dir, 0.042 + rnd() * 0.008)), add(add(KNOT, mul(dir, 0.046 + rnd() * 0.016)), [0, -0.02 - rnd() * 0.016, -0.01])],
      tuft(0.0075, 0.0034, 0.18), { steps: 3, seg: 4, up: [0, 0, 1], color: () => 0.7 + rnd() * 0.5 });
  }
  for (let i = 0; i < 84; i++) { // 등으로 흘러내린 헝클어진 머리
    const u = (i + 0.5) / 84 * 2 - 1, a = PI + u * 1.35, au = Math.abs(u);
    const root = headPoint(a, mix(1.79, 1.73, au) - rnd() * 0.05, 0.01, false);
    const end = 1.49 + au * au * 0.08 + rnd() * 0.1, z = -0.158 + au * au * 0.07 - rnd() * 0.022;
    lock("hair", [root, [root[0] * 1.09, root[1] - 0.06, Math.min(root[2] - 0.018, z + 0.035)],
      [root[0] * 1.06 + (rnd() - 0.5) * 0.04, mix(root[1], end, 0.6), z], [root[0] * 0.98 + (rnd() - 0.5) * 0.075, end, z + rnd() * 0.012]],
      tuft(0.009 + rnd() * 0.005, 0.0036, 0.18), { into: sway, steps: 4, seg: 5, up: [1, 0, 0], color: () => 0.7 + rnd() * 0.52 });
  }
  for (const s of [-1, 1]) // 뺨 옆으로 늘어진 머리
    for (let i = 0; i < 16; i++) {
      const a = s * (0.86 + rnd() * 0.36), root = headPoint(a, 1.8 + rnd() * 0.03, 0.008, false), d = (rnd() - 0.5) * 0.012;
      lock("hair", [root, [s * (0.088 + d), 1.765, 0.05 + d * 2], [s * (0.098 + d), 1.7, 0.034 + d * 2], [s * (0.092 + d * 3), 1.62 + rnd() * 0.04, 0.028 + d * 3]],
        tuft(0.0058, 0.0028, 0.2), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.7 + rnd() * 0.46 });
    }
}

/** 이마에 질끈 동여맨 헝겊과 뒤로 늘어진 두 자락 */
function buildBand(b, ribbon) {
  const ring = (dy, pad) => range(64, (t) => {
    const a = t * TAU - PI, y = 1.794 - (1 - Math.cos(a)) * 0.012 + Math.sin(a * 2.3) * 0.002;
    return headPoint(a, y + dy, pad, false);
  });
  b.grid("robeDark", [ring(-0.013, 0.0115), ring(-0.009, 0.0138), ring(0.001, 0.0128), ring(0.009, 0.014), ring(0.013, 0.0115)],
    { w: headW, ref: [0, 1.79, -0.01], color: (p, j, i) => 0.88 + (j % 2) * 0.14 + Math.sin(i * 0.7) * 0.05 });
  const k = headPoint(2.7, 1.77, 0.022, false);
  b.ellipsoid("robeDark", k, [0.02, 0.018, 0.016], { w: headW, seg: 12 });
  for (const [dx, end] of [[0.02, 1.6], [0.07, 1.65]]) {
    const pts = spline([k, [k[0] + dx * 0.6, 1.73, -0.17], [k[0] + dx, (1.73 + end) / 2, -0.19], [k[0] + dx * 1.35, end, -0.184]], 8);
    ribbon.tube("robeDark", pts, flat(0.014, 0.003, 0.5), { seg: 8, w: () => [["Head", 1]], up: [1, 0, 0] });
  }
}

/** 굵고 치켜 올라간 눈썹 */
function buildBrows(lock) {
  const rnd = random(97);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 60; i++) {
      const k = (i % 20) / 19, row = Math.floor(i / 20), x = mix(0.01, 0.052, k) + (rnd() - 0.5) * 0.002;
      const y = 1.7372 + k * 0.0078 + (row - 1) * 0.0022 * (1 - k * 0.5) + (rnd() - 0.5) * 0.0016;
      lock("hair", [on(x, y - 0.0014, 0.001), on(x + 0.005, y + 0.0012, 0.0038), on(x + 0.0115, y + 0.0028, 0.0042)],
        tuft(0.0018, 0.0012), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.36 });
    }
  }
}

/** 구레나룻에서 턱까지 뒤덮은 짧고 억센 수염 */
const beardTop = (a) => sample([[0, 1.636], [0.35, 1.64], [0.62, 1.652], [0.9, 1.668], [1.12, 1.692], [1.34, 1.726]], Math.abs(a))[0];
const beardLow = (a) => sample([[0, 1.603], [0.5, 1.606], [0.9, 1.62], [1.12, 1.644], [1.34, 1.69]], Math.abs(a))[0];
function buildBeard(b, lock) {
  const rnd = random(739);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  b.grid("hair", range(10, (v) => range(52, (t) => {
    const a = (t * 2 - 1) * 1.32;
    return headPoint(a, mix(beardTop(a), beardLow(a), v), 0.0018 + Math.sin(v * PI) * 0.004);
  })), { w: headW, ref: [0, 1.67, 0], color: () => 0.78, uv: (p, j, i) => [i / 6, j / 4] });
  for (let i = 0; i < 420; i++) {
    const a = (rnd() * 2 - 1) * 1.3, v = rnd(), root = headPoint(a, mix(beardTop(a), beardLow(a), v), 0.002);
    const n = [Math.sin(a), 0, Math.cos(a)], len = 0.013 + rnd() * 0.015 + (Math.abs(a) < 0.55 ? 0.012 * v : 0);
    const mid = add(root, add(mul(n, 0.006 + rnd() * 0.004), [(rnd() - 0.5) * 0.006, -len * 0.45, 0]));
    const tip = add(root, add(mul(n, 0.007 + rnd() * 0.006), [(rnd() - 0.5) * 0.012, -len, 0]));
    lock("hair", [root, mid, tip], tuft(0.0034 + rnd() * 0.0016, 0.002, 0.15), { steps: 2, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.72 + rnd() * 0.56 });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 24; i++) { // 콧수염
      const k = i / 23, x = 0.001 + k * 0.021, y = 1.6678 - k * k * 0.004 + (rnd() - 0.5) * 0.002;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.008, y - 0.003, 0.0062), on(s, x + 0.015 + rnd() * 0.004, y - 0.017 - k * 0.01, 0.006)],
        tuft(0.0034, 0.0022, 0.18), { steps: 3, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.44 });
    }
}

// ---------- 타구봉: 마디진 벽옥 지팡이(오른손) + 끝에 맨 붉은 천 ----------
const GRIP = [-0.27, 0.822, 0.012], BUTT = 1.09, HEAD_END = 0.56, SHIFT = 0.018;
function buildStaff(prop, tassel) {
  const w = () => [["RightHand", 1]], at = (k) => add(GRIP, [0, 0, k]), up = [1, 0, 0];
  const R = 0.0158;
  prop.tube("jade", range(40, (t) => at(mix(-BUTT, HEAD_END, t))), () => R, { seg: 14, w, up,
    color: (p) => 0.84 + 0.2 * tri(p[2] * 2.6) + 0.06 * Math.sin(p[2] * 61) });
  for (let k = -BUTT + 0.07; k < HEAD_END - 0.03; k += 0.182) { // 대나무 마디
    if (Math.abs(k) < 0.06) continue;
    prop.tube("jade", [at(k - 0.011), at(k - 0.003), at(k + 0.003), at(k + 0.011)], (t, i) => [R, R + 0.0036, R + 0.0036, R][i], { seg: 14, w, up, color: () => 0.62 });
  }
  for (const [k, dir] of [[HEAD_END, 1], [-BUTT, -1]]) {
    prop.tube("gold", [at(k - dir * 0.03), at(k)], () => R + 0.0022, { seg: 14, w, up });
    prop.ellipsoid("gold", at(k + dir * 0.002), [R * 0.9, R * 0.9, 0.009], { w, seg: 14 });
  }
  // 붉은 천: hang 뼈라 지팡이가 기울어도 아래로 늘어진다
  const t = () => [["tas0", 1]], p = add(at(HEAD_END - 0.055), [-SHIFT, 0, 0]);
  tassel.tube("sash", range(16, (u) => add(p, [Math.cos(u * TAU) * (R + 0.002), Math.sin(u * TAU) * (R + 0.002), 0])), () => 0.0045, { seg: 6, caps: false, w: t, up: [0, 0, 1] });
  for (const [dx, dz, len] of [[-0.012, 0.012, 0.24], [0.01, -0.014, 0.18]])
    tassel.tube("sash", spline([add(p, [-R, 0, 0]), add(p, [-R - 0.012, -0.05, dz * 0.5]), add(p, [-R + dx, -len * 0.6, dz]), add(p, [-R + dx * 2.2, -len, dz * 1.3])], 6),
      flat(0.012, 0.0028, 0.65), { seg: 8, w: t, up: [0, 0, 1] });
}

/** 떡 벌어진 장사 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 1.03], [1.12, 1.03], [1.24, 1.07], [1.34, 1.12], [1.45, 1.13], [1.57, 1.06]];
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
  const sway = { hair: make(), ribbon: make() };
  buildTorso(body); buildBelt(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair);
  buildBand(body, sway.ribbon); buildBrows(makeLock(body)); buildBeard(body, makeLock(body));
  buildStaff(prop, tassel);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])), sway_tassel: tassel };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.8, 0], gourd: [0xa8662a, 0.34, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-gaebang.mjs", palette });
