// tools/models/hero-nokrim.mjs — 녹림 채주 한협직 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_nokrim_chief_skinned.gltf
//   사용법: node tools/models/hero-nokrim.mjs
// 거구의 산채 두령(48세, 통행료호객): 곰털 어깨깃, 호랑이 가죽 허리싸개, 앞을 튼 쑥녹 전포와 호심경·비늘 배갑,
// 징 박은 완갑, 허리의 엽전 꿰미. 오른손은 개산대도를 세워 짚고 왼손은 통행료 은자를 받아 든다.
import { add, sub, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, frontZ, unit, flat, tuft, makeLock, armWeights, skirtPoint, robeWeights, TOP, HEM } from "./hero-kit.mjs";

const DEF = HERO_NPCS.nokrim_npc1;
const tri = (x) => Math.abs((((x % 1) + 1) % 1) - 0.5) * 2;

/** 털 한 다발: 뿌리에서 아래쪽으로 눕는 가는 뿔 */
function furTufts(b, count, seed, at, { len = 0.03, r = 0.0062, w, tint = [1, 1, 1] }) {
  const rnd = random(seed);
  for (let i = 0; i < count; i++) {
    const [p, out, down, base = tint] = at(rnd(), rnd());
    const l = len * (0.7 + rnd() * 0.7), shade = 0.76 + rnd() * 0.36;
    const mid = add(add(p, mul(out, l * 0.36)), mul(down, l * 0.34)), tip = add(add(p, mul(out, l * 0.4)), mul(down, l * 0.98));
    b.tube("fur", [p, mid, tip], (t) => r * 1.18 * (1 - t * 0.9), { seg: 3, caps: false, w, color: () => base.map((c) => c * shade) });
  }
}

// ---------- 몸통: 드러난 가슴 + 앞을 튼 전포 + 호심경·배갑 ----------
const openAt = (y) => mix(0.04, 0.5, smooth(1.22, 1.46, y)) + smooth(1.47, 1.57, y) * 0.2;
const torsoShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 36 - 0.16 * Math.exp(-(((p[1] - 1.12) / 0.028) ** 2)), 0.68, 1.1);
};
const chestPad = (a, y) => 0.017 * Math.exp(-(((Math.abs(a) - 0.4) / 0.24) ** 2) - (((y - 1.39) / 0.055) ** 2))
  - 0.006 * Math.exp(-((a / 0.07) ** 2)) * smooth(1.24, 1.3, y) * (1 - smooth(1.42, 1.48, y))
  - 0.006 * Math.exp(-(((y - 1.322) / 0.015) ** 2)) * Math.exp(-(((Math.abs(a) - 0.4) / 0.3) ** 2));
const onTorso = (a, y, lift) => torsoPoint(a, y, 0.016 + foldTorso(a, y) * 0.8 + lift);
function strap(b, mat, path, h, lift) {
  const pts = spline(path.map(([a, y]) => [a, y, 0]), 8);
  b.grid(mat, pts.map(([a, y]) => [-1, -0.7, 0, 0.7, 1].map((k) => onTorso(a, y + k * h, lift + (Math.abs(k) < 0.9 ? 0.003 : 0)))),
    { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 2] });
}
function buildTorso(b) {
  b.grid("hand", range(40, (t) => {
    const y = mix(1.14, 1.574, t), o = openAt(y) + 0.14;
    return range(40, (u) => { const a = mix(-o, o, u); return torsoPoint(a, y, chestPad(a, y)); });
  }), { w: bodyWeights, ref: center, color: (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + chestPad(a, p[1]) * 18 - 0.14 * Math.exp(-((a / 0.05) ** 2)) * smooth(1.24, 1.3, p[1]) * (1 - smooth(1.44, 1.5, p[1])), 0.7, 1.12);
  } });
  const ys = range(38, (t) => mix(0.97, 1.568, t));
  b.grid("robe", ys.map((y) => range(72, (t) => onTorso(mix(openAt(y), TAU - openAt(y), t), y, 0))), { w: bodyWeights, ref: center, color: torsoShade });
  for (const s of [-1, 1]) { // 두꺼운 가죽 깃
    const collar = ys.filter((y) => y > 1.2);
    b.grid("leatherDark", collar.map((y) => [0, 0.06, 0.13, 0.2].map((k) => onTorso(s * (openAt(y) + k), y, 0.006 + (k > 0.02 && k < 0.18 ? 0.006 : 0.001)))),
      { w: bodyWeights, ref: center });
  }
  // 엇갈린 가죽 끈과 호심경
  for (const s of [-1, 1]) strap(b, "leather", [[s * 1.15, 1.51], [s * 0.72, 1.41], [s * 0.34, 1.32], [0, 1.275], [-s * 0.42, 1.23], [-s * 1.05, 1.17]], 0.019, 0.012 + (s > 0 ? 0.004 : 0));
  const c = onTorso(0, 1.282, 0.026);
  b.ellipsoid("steel", c, [0.062, 0.062, 0.017], { w: bodyWeights, seg: 28 });
  const circle = (r, z) => range(36, (t) => [c[0] + Math.cos(t * TAU) * r, c[1] + Math.sin(t * TAU) * r, c[2] + z]);
  b.tube("gold", circle(0.062, 0.002), () => 0.0062, { seg: 8, caps: false, w: bodyWeights, up: [0, 0, 1] });
  b.tube("leatherDark", circle(0.038, 0.0145), () => 0.0024, { seg: 5, caps: false, w: bodyWeights, up: [0, 0, 1] });
  b.ellipsoid("gold", [c[0], c[1], c[2] + 0.018], [0.017, 0.017, 0.009], { w: bodyWeights, seg: 16 });
  for (let i = 0; i < 8; i++) { const q = i / 8 * TAU + PI / 8; b.ellipsoid("leatherDark", [c[0] + Math.cos(q) * 0.049, c[1] + Math.sin(q) * 0.049, c[2] + 0.014], [0.0052, 0.0052, 0.004], { w: bodyWeights, seg: 8 }); }
  // 배갑: 겹친 가죽 비늘 두 줄과 징
  for (let row = 0; row < 2; row++) {
    const top = 1.212 - row * 0.046;
    for (let i = 0; i < 20; i++) {
      const a0 = (i + (row % 2) * 0.5) / 20 * TAU - PI, half = PI / 20 * 0.94;
      const at = (u, v) => onTorso(a0 + u * half, top - v * (0.056 + (1 - u * u) * 0.012), 0.008 + v * 0.008 + row * 0.002);
      b.grid("leather", [0, 0.5, 0.82, 1].map((v) => [-1, -0.5, 0, 0.5, 1].map((u) => at(u * (1 - (v > 0.9 ? 0.2 : 0)), v))),
        { w: bodyWeights, ref: center, color: (p, j) => (j === 0 ? 0.66 : 0.86 + (i % 3) * 0.08) });
      const q = onTorso(a0, top - 0.044, 0.019 + row * 0.002);
      b.ellipsoid("steel", q, [0.0048, 0.0048, 0.0048], { w: bodyWeights, seg: 6, rings: 3 });
    }
  }
  // 등의 산채 문장
  b.grid("emblem", range(20, (v) => range(20, (u) => onTorso(PI - 0.56 + u * 1.12, mix(1.4, 1.2, v), 0.026))),
    { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 20, 1 - j / 20] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.142, 0.1, 0.1], { w: hipsW });
}

// ---------- 곰털 어깨깃 ----------
const BEAR = [0.2, 0.2, 0.26];
function buildMantle(b) {
  const path = (a, v) => { // a: 0 = 정면, v: 0 = 목 쪽, 1 = 바깥 끝
    const s = Math.sin(a), c = Math.cos(a), side = Math.abs(s) ** 1.2;
    const rx = mix(0.09, 0.292, v), rz = mix(c > 0 ? 0.086 : 0.096, c > 0 ? 0.152 : 0.188, v);
    const y = mix(1.575, c > 0 ? 1.43 : 1.4, v ** 1.25) + Math.sin(v * PI) * (0.036 + side * 0.014) - side * v * 0.014;
    return [s * rx, y, c * rz - 0.006];
  };
  const w = (p) => {
    const sh = smooth(0.14, 0.27, Math.abs(p[0])), side = p[0] > 0 ? "Left" : "Right";
    return [["Spine2", 1 - sh * 0.75], [side + "Shoulder", sh * 0.45], [side + "Arm", sh * 0.3]];
  };
  const gap = 0.62;
  const angles = range(60, (t) => mix(gap, TAU - gap, t));
  b.grid("fur", [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => angles.map((a) => path(a, v))),
    { w, ref: [0, 1.3, 0], color: (p, j, i) => BEAR.map((c) => c * (0.85 + 0.18 * Math.sin(i * 2.3 + j * 1.7) * Math.sin(i * 0.9))) });
  furTufts(b, 540, 317, (u, v0) => {
    const a = mix(gap, TAU - gap, u), v = Math.sqrt(v0);
    const p = path(a, v), q = path(a, Math.min(1, v + 0.06)), o = path(a, Math.max(0, v - 0.06));
    return [p, unit([Math.sin(a) * 0.5, 0.8, Math.cos(a) * 0.5]), unit(sub(q, o))];
  }, { len: 0.05, r: 0.0096, w, tint: BEAR });
  // 앞에서 깃을 잇는 쇠장식과 맹수 이빨 목걸이
  const l = path(gap, 0.55);
  for (const p of [l, path(-gap, 0.55)]) b.ellipsoid("gold", add(p, [0, 0.01, 0.022]), [0.02, 0.02, 0.009], { w: bodyWeights, seg: 14 });
  const cord = (u) => { // u = -1..1 (왼쪽 장식 → 오른쪽 장식)
    const x = u * l[0], y = l[1] - 0.006 - 0.058 * (1 - u * u), k = smooth(0.7, 1, Math.abs(u));
    return [x, y, mix(frontZ(x, y, chestPad(0.4, y) + 0.005), l[2] + 0.028, k)];
  };
  b.tube("leatherDark", range(28, (t) => cord(t * 2 - 1)), () => 0.0036, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
  for (let i = -3; i <= 3; i++) {
    const p = cord(i * 0.2), len = 0.044 - Math.abs(i) * 0.007;
    b.ellipsoid(i % 2 ? "jade" : "gold", add(p, [0, -0.003, 0.002]), [0.0062, 0.0062, 0.0062], { w: bodyWeights, seg: 8, rings: 5 });
    if (i % 2 === 0) b.tube("inner", [add(p, [0, -0.007, 0.003]), add(p, [i * 0.0012, -len * 0.62, 0.009]), add(p, [i * 0.0034, -len, 0.007])], (t, j) => [0.0066, 0.0048, 0.0005][j], { seg: 8, w: bodyWeights, up: [1, 0, 0], color: () => 1.12 });
  }
}

// ---------- 허리: 넓은 가죽띠 + 붉은 띠 + 엽전 꿰미 + 돈주머니 ----------
const COPPER = [0.66, 0.44, 0.3];
/** 가운데 네모 구멍이 난 납작한 엽전 */
function coin(b, c, nrm, r, tint) {
  const side = unit([nrm[2], 0, -nrm[0]]), at = (d) => add(c, mul(nrm, d));
  b.tube("gold", [at(-0.0022), at(0.0022)], () => r, { seg: 18, w: robeWeights, up: side, color: () => tint });
  b.tube("gold", range(18, (t) => add(at(0.0026), add(mul(side, Math.cos(t * TAU) * r * 0.86), [0, Math.sin(t * TAU) * r * 0.86, 0]))),
    () => 0.0014, { seg: 4, caps: false, w: robeWeights, up: nrm, color: () => tint.map((v) => v * 1.3) });
  b.tube("leatherDark", [at(0.0022), at(0.0032)], () => r * 0.34, { seg: 4, w: robeWeights, up: unit(add(side, [0, 1, 0])) });
}
function buildBelt(b) {
  const ring = (y, pad) => range(60, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("leatherDark", [ring(1.015, 0.022), ring(1.026, 0.038), ring(1.1, 0.04), ring(1.112, 0.022)], { w: bodyWeights });
  b.grid("sash", [ring(1.09, 0.038), ring(1.1, 0.05), ring(1.138, 0.044), ring(1.15, 0.024)], { w: bodyWeights, color: (p, j, i) => 0.9 + Math.sin(i * 0.9) * 0.1 });
  for (let i = 0; i < 22; i++) b.ellipsoid("steel", torsoPoint((i + 0.5) / 22 * TAU - PI, 1.052, 0.042), [0.0072, 0.0072, 0.0072], { w: bodyWeights, seg: 7, rings: 4 });
  const k = torsoPoint(0, 1.066, 0.048);
  b.ellipsoid("gold", k, [0.044, 0.038, 0.011], { w: bodyWeights, seg: 20 });
  b.ellipsoid("leatherDark", [0, k[1], k[2] + 0.01], [0.018, 0.016, 0.005], { w: bodyWeights, seg: 12 });
  // 붉은 띠 자락
  for (const [dx, end, z] of [[0, 0.36, 0.05], [0.13, 0.3, 0.056]]) {
    const pts = spline([torsoPoint(0.5, 1.115, 0.05), ...[0.08, 0.18, end].map((t) => skirtPoint(0.5 + dx * t * 3, t, true, z))], 6);
    b.tube("sash", pts, flat(0.026, 0.0055, 0.85), { seg: 10, w: robeWeights, up: [1, 0, 0], color: (p, j) => 0.9 + (j % 3) * 0.08 });
  }
  // 통행료로 받은 엽전 꿰미 두 줄
  for (const [a, n] of [[-0.6, 6], [-0.98, 5]]) {
    const top = torsoPoint(a, 1.03, 0.046);
    const pts = range(n - 1, (t) => skirtPoint(a, 0.07 + t * (n - 1) * 0.034, true, 0.056));
    b.tube("inner", [top, ...pts], () => 0.0028, { seg: 5, w: robeWeights, up: [1, 0, 0] });
    pts.forEach((p, i) => coin(b, add(p, [0, 0, 0.004 + (i % 2) * 0.003]), unit([p[0] + Math.sin(i * 2.4) * 0.05, 0.05 + Math.sin(i * 1.7) * 0.03, p[2]]), 0.0225, COPPER.map((v) => v * (0.86 + (i % 3) * 0.12))));
    const q = pts[pts.length - 1];
    for (let i = -2; i <= 2; i++) b.tube("sash", [add(q, [0, -0.022, 0]), [q[0] + i * 0.006, q[1] - 0.085 - (i % 2) * 0.008, q[2] + 0.004]], () => 0.003, { seg: 4, w: robeWeights, up: [0, 0, 1] });
  }
  // 묵직한 돈주머니
  const a = 1.22, c = skirtPoint(a, 0.12, true, 0.07), s = 1.5;
  const bag = [[0.05, 0.019], [0.038, 0.009], [0.022, 0.018], [0.004, 0.028], [-0.018, 0.033], [-0.038, 0.029], [-0.048, 0.015], [-0.05, 0.002]];
  b.tube("leather", bag.map(([h]) => [c[0], c[1] + h * s, c[2]]), (u, i) => { const r = bag[i][1] * s; return [r, r * 0.7]; },
    { seg: 18, w: robeWeights, up: [Math.cos(a), 0, -Math.sin(a)], caps: false, wave: (th, u) => 1 + 0.13 * Math.sin(th * 6) * (u < 0.25 ? 1 : 0.2) });
  b.tube("inner", range(16, (u) => [c[0] + Math.cos(u * TAU) * 0.0145, c[1] + 0.038 * s, c[2] + Math.sin(u * TAU) * 0.012]), () => 0.0036, { seg: 5, caps: false, w: robeWeights, up: [0, 1, 0] });
  b.tube("inner", [torsoPoint(a, 1.04, 0.046), [c[0], c[1] + 0.05 * s, c[2]]], () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
}

// ---------- 자락: 무릎까지 오는 전포 + 호랑이 가죽 ----------
const SLIT = 0.16;
const HEM_T = 0.53;
const pleats = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  return clamp(0.98 + t * (0.16 * Math.sin(a * 11 + 0.4) + 0.07 * Math.sin(a * 23)), 0.68, 1.1) * (1 - 0.18 * Math.exp(-t * 16));
};
const skirtAt = (a, t, lift) => {
  const q = skirtPoint(a, t, true, lift);
  if (Math.abs(q[0]) < 1e-6) q[0] = 0; // 뒤 이음매가 걸을 때 벌어지지 않게
  return q;
};
const exact = (a) => (Math.abs(a - PI) < 1e-6 ? PI : a);
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  b.grid("robe", range(18, (t) => range(104, (u) => skirtAt(exact(mix(SLIT, TAU - SLIT, u)), t * HEM_T, 0))), { ...opt, color: pleats });
  b.grid("leather", [0.93, 0.965, 1].map((k) => range(104, (u) => skirtAt(exact(mix(SLIT, TAU - SLIT, u)), k * HEM_T, 0.0045))), { ...opt, uv: (p, j, i) => [i / 9, j / 3] });
  for (const [a, dir] of [[SLIT, 1], [TAU - SLIT, -1]])
    b.grid("leather", range(18, (t) => [0, 0.04, 0.09].map((k) => skirtAt(a + dir * k, t * HEM_T, 0.006))), opt);
  // 앞 속자락
  b.grid("robeDark", range(14, (t) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((k) => skirtAt(k * 0.24, t * 0.49, -0.006))), { ...opt, color: pleats });
}

/** 호랑이 가죽: 앞은 벌어지고, 가장자리는 다리 모양으로 늘어진다. u 0..1 = 둘레, v 0..1 = 위→아래 */
const PELT_A0 = 0.78;
const peltEnd = (a) => 0.3 + 0.12 * Math.exp(-(((Math.abs(a - PI) - 1.75) / 0.2) ** 2)) + 0.17 * Math.exp(-(((a - PI) / 0.24) ** 2)) + 0.022 * tri(a * 19 / TAU);
const peltPoint = (u, v, lift = 0) => { const a = exact(mix(PELT_A0, TAU - PELT_A0, u)); return skirtAt(a, mix(0.012, peltEnd(a), v), 0.03 + lift + v * 0.008); };
const stripes = (u, v) => { // 등줄기에서 바깥 아래로 흐르는 굵은 줄
  const a = mix(PELT_A0, TAU - PELT_A0, u), d = Math.abs(a - PI);
  const phase = v * 4.6 - d * 0.8 + 0.16 * Math.sin(a * 9 + v * 5);
  const band = phase - Math.floor(phase) < 0.4 * (1 - 0.55 * smooth(1.5, 2.3, d));
  if ((d < 0.075 && v < 0.9) || (band && v < 0.95)) return [0.07, 0.055, 0.06];
  return u < 0.07 || u > 0.93 || v > 0.93 ? [1.14, 1.15, 1.15] : [1.14, 1.08, 0.94];
};
function buildPelt(b) {
  const opt = { w: robeWeights, ref: center };
  b.grid("fur", range(46, (v) => range(84, (u) => peltPoint(u, v))), { ...opt, color: (p, j, i) => stripes(i / 84, j / 46) });
  furTufts(b, 400, 91, (u, q) => {
    const edge = q < 0.55, v = edge ? 0.94 + (q / 0.55) * 0.06 : (q - 0.55) / 0.45 * 0.94;
    const p = peltPoint(u, v, 0.002);
    return [p, unit([p[0], 0, p[2]]), [0, -1, 0], stripes(u, v)];
  }, { len: 0.03, r: 0.007, w: robeWeights });
  // 매듭진 앞발
  for (const s of [-1, 1]) {
    const a = s > 0 ? PELT_A0 + 0.04 : -PELT_A0 - 0.04;
    const pts = spline([torsoPoint(a, 1.06, 0.05), skirtAt(a * 0.92, 0.09, 0.052), skirtAt(a * 0.86, 0.19, 0.05)], 8);
    b.tube("fur", pts, (t) => mix(0.024, 0.016, t), { seg: 10, w: robeWeights, up: [1, 0, 0], color: (p, j) => (j % 5 < 2 ? [0.18, 0.14, 0.13] : [1, 0.95, 0.88]) });
    const q = pts[pts.length - 1];
    b.ellipsoid("fur", q, [0.023, 0.02, 0.019], { w: robeWeights, seg: 12 });
    for (let i = -1; i <= 1; i++) b.tube("inner", [add(q, [i * 0.012, -0.012, 0.008]), add(q, [i * 0.015, -0.036, 0.01])], (t, k) => [0.0042, 0.0004][k], { seg: 5, w: robeWeights, up: [1, 0, 0] });
  }
}

// ---------- 팔: 굵은 맨팔 + 징 박은 완갑 ----------
const ARM = [ // [y, 중심 x, 옆 반폭, 앞뒤 반폭]
  [1.482, 0.16, 0.036, 0.048], [1.455, 0.19, 0.056, 0.062], [1.41, 0.219, 0.062, 0.064], [1.36, 0.233, 0.054, 0.058],
  [1.3, 0.245, 0.053, 0.063], [1.24, 0.251, 0.052, 0.058], [1.19, 0.256, 0.043, 0.047], [1.15, 0.262, 0.039, 0.044],
  [1.105, 0.266, 0.047, 0.05], [1.05, 0.27, 0.045, 0.048], [0.98, 0.274, 0.035, 0.037], [0.93, 0.277, 0.028, 0.033], [0.892, 0.279, 0.024, 0.03],
];
const ARM_ROWS = [...ARM].reverse();
const armPoint = (s, y, a, grow = 0) => {
  const [x, rx, rz] = sample(ARM_ROWS, y);
  return [s * x + Math.sin(a) * (rx + grow), y, Math.cos(a) * (rz + grow) - 0.002];
};
function buildArm(b, s) {
  const w = armWeights(s), ref = (m) => [s * sample(ARM_ROWS, m[1])[0], m[1], 0];
  const ring = (y, grow = 0) => range(30, (t) => armPoint(s, y, t * TAU, grow));
  b.grid("hand", [...ARM.map((r) => r[0]).flatMap((y, i, all) => (i < all.length - 1 ? [y, (y + all[i + 1]) / 2] : [y]))].map((y) => ring(y)),
    { w, ref, color: (p) => clamp(1 - 0.12 * Math.exp(-(((p[1] - 1.17) / 0.022) ** 2)) + 0.07 * Math.exp(-(((p[1] - 1.28) / 0.04) ** 2)), 0.8, 1.12) });
  const hoop = (y, grow, mat, r) => b.tube(mat, ring(y, grow), () => r, { seg: 7, caps: false, w, up: [0, 1, 0] });
  // 윗팔의 가죽 띠
  b.grid("leatherDark", [1.335, 1.32, 1.29, 1.275].map((y, i) => ring(y, i === 1 || i === 2 ? 0.007 : 0.002)), { w, ref });
  hoop(1.322, 0.008, "leather", 0.0035); hoop(1.288, 0.008, "leather", 0.0035);
  // 완갑
  const ys = [1.125, 1.09, 1.05, 1.0, 0.96, 0.935];
  b.grid("leather", ys.map((y) => ring(y, 0.011)), { w, ref, color: (p, j) => 0.9 + (j % 2) * 0.12 });
  for (const y of [1.125, 0.935]) hoop(y, 0.012, "leatherDark", 0.0075);
  for (const y of [1.084, 0.975]) {
    hoop(y, 0.0125, "steel", 0.0042);
    for (let i = 0; i < 10; i++) b.ellipsoid("steel", armPoint(s, y + 0.021 * (y > 1 ? -1 : 1), i / 10 * TAU, 0.014), [0.0062, 0.0062, 0.0062], { w, seg: 6, rings: 3 });
  }
  buildHand(b, s, s > 0 ? 0.12 : 1); // 오른손은 대도, 왼손은 은자를 받아 편 손바닥
}

// ---------- 다리: 헐렁한 바지 + 털 두른 장화 + 쇠 정강이받이 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.098;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.09, 0.985, 0], [s * 0.098, 0.82, 0.004], [s * 0.102, 0.66, 0.006], [s * 0.1, 0.51, 0.008], [x, 0.43, 0.002], [x, 0.38, -0.002]], 7);
  const br = (y) => sample([[0.37, 0.066], [0.43, 0.082], [0.48, 0.074], [0.52, 0.07], [0.66, 0.082], [0.85, 0.088], [0.985, 0.078]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 22, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.06 * Math.sin(a * 5 + t * 19) });
  const boot = spline([[x, 0.4, 0.002], [x, 0.31, -0.006], [x, 0.2, -0.004], [x, 0.08, -0.004]], 8);
  const br2 = (y) => sample([[0.075, 0.042], [0.16, 0.044], [0.26, 0.058], [0.35, 0.064], [0.4, 0.062]], y)[0];
  b.tube("leatherDark", boot, (t, i) => br2(boot[i][1]), { seg: 22, caps: false, w, up: [1, 0, 0] });
  furTufts(b, 95, 71 + s, (u, v) => {
    const a = u * TAU, y = 0.378 + v * 0.032, r = br2(y) + 0.004;
    return [[x + Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], [0, -1, 0]];
  }, { len: 0.044, r: 0.0102, w, tint: BEAR });
  for (const y of [0.33, 0.16]) b.tube("leather", range(24, (t) => [x + Math.cos(t * TAU) * (br2(y) + 0.003), y, Math.sin(t * TAU) * (br2(y) + 0.003) - 0.005]), () => 0.0068, { seg: 6, caps: false, w, up: [0, 1, 0] });
  const plate = (u, v) => { const y = mix(0.355, 0.135, v), a = u * 0.82, r = br2(y) + 0.011 + 0.004 * Math.cos(u * PI / 2); return [x + Math.sin(a) * r, y - (1 - Math.abs(u)) * 0.012 * v, Math.cos(a) * r - 0.005]; };
  b.grid("steel", range(8, (v) => range(8, (u) => plate(u * 2 - 1, v))), { w, ref: (m) => [x, m[1], -0.005], color: () => 0.46 });
  b.tube("gold", range(8, (v) => plate(0, v)), () => 0.0042, { seg: 6, w, up: [1, 0, 0] });
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "leather" });
}

// ---------- 머리: 가죽끈으로 틀어 올린 상투와 굵게 늘어뜨린 뒷머리 ----------
const HAIRLINE = [[0, 1.828], [18, 1.838], [36, 1.824], [52, 1.794], [66, 1.748], [74, 1.698], [82, 1.724], [96, 1.748],
  [112, 1.715], [128, 1.655], [150, 1.628], [180, 1.62]];
const KNOT = [0, 1.886, -0.05];
function buildHair(b, sway) {
  const rnd = random(431), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.009 + Math.sin(a * 37 + t * 4) * 0.0014 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 56; i++) { // 뒤로 빗어 넘긴 결
    const a = (i + 0.5) / 56 * TAU - PI, y0 = mix(lineAt(a), 1.866, 0.22 + rnd() * 0.2), aa = Math.abs(a);
    lock("hair", [headPoint(a, y0, 0.006, false), headPoint(a * (aa < 2.4 ? 1.22 : 1), mix(y0, 1.874, 0.55), 0.015, false), [Math.sin(a) * 0.022, KNOT[1] - 0.016, KNOT[2] + Math.cos(a) * 0.022]],
      tuft(0.0094, 0.0038, 0.3), { steps: 3, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.72 + rnd() * 0.5 });
  }
  b.ellipsoid("hair", KNOT, [0.032, 0.03, 0.032], { w: headW, seg: 18, color: () => 0.82 });
  for (let i = 0; i < 20; i++) { // 상투에서 굵게 떨어지는 말총
    const u = rnd() * 2 - 1;
    lock("hair", [[u * 0.016, KNOT[1] + 0.012, KNOT[2] - 0.02], [u * 0.035, 1.895, -0.125], [u * 0.06, 1.8, -0.178 - rnd() * 0.012], [u * 0.07, 1.64 + rnd() * 0.06, -0.17]],
      tuft(0.012, 0.0046, 0.16), { into: sway, steps: 3, seg: 4, up: [1, 0, 0], color: () => 0.7 + rnd() * 0.5 });
  }
  for (let i = 0; i < 52; i++) { // 목덜미를 덮는 뒷머리
    const u = (i + 0.5) / 52 * 2 - 1, a = PI + u * 1.3, au = Math.abs(u);
    const root = headPoint(a, mix(1.778, 1.73, au) - rnd() * 0.045, 0.01, false);
    const end = 1.52 + au * au * 0.08 + rnd() * 0.08, z = -0.16 + au * au * 0.068 - rnd() * 0.016;
    lock("hair", [root, [root[0] * 1.08, root[1] - 0.06, Math.min(root[2] - 0.016, z + 0.032)], [root[0] * 1.05 + (rnd() - 0.5) * 0.025, mix(root[1], end, 0.6), z], [root[0] * 0.94 + (rnd() - 0.5) * 0.045, end, z + rnd() * 0.01]],
      tuft(0.0108 + rnd() * 0.004, 0.004, 0.18), { into: sway, steps: 3, seg: 4, up: [1, 0, 0], color: () => 0.7 + rnd() * 0.5 });
  }
  for (const s of [-1, 1]) // 구레나룻 위 잔머리
    for (let i = 0; i < 7; i++) {
      const root = headPoint(s * (1.0 + i * 0.03), 1.79 + rnd() * 0.02, 0.006, false), d = (rnd() - 0.5) * 0.008;
      lock("hair", [root, [s * (0.088 + d), 1.755, 0.036 + d], [s * (0.09 + d), 1.7, 0.028 + d], [s * (0.086 + d), 1.655 + rnd() * 0.03, 0.03 + d]],
        tuft(0.0046, 0.0024, 0.2), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.72 + rnd() * 0.44 });
    }
}
function buildTie(b) {
  const [kx, ky, kz] = KNOT;
  const band = (y, r) => range(36, (t) => [kx + Math.cos(t * TAU) * r, y, kz + Math.sin(t * TAU) * r]);
  b.grid("sash", [band(ky - 0.03, 0.03), band(ky - 0.022, 0.036), band(ky - 0.002, 0.035), band(ky + 0.004, 0.028)], { w: headW, ref: KNOT });
  for (const y of [ky - 0.022, ky - 0.002]) b.tube("steel", band(y, 0.0365), () => 0.0028, { seg: 5, caps: false, w: headW, up: [0, 1, 0] });
  b.tube("inner", [[-0.075, ky - 0.012, kz + 0.006], [-0.03, ky - 0.008, kz], [0.075, ky + 0.012, kz - 0.006]], (t, i) => [0.0016, 0.0062, 0.0052][i], { seg: 8, w: headW, up: [0, 1, 0] }); // 짐승 뼈 비녀
  b.ellipsoid("inner", [0.078, ky + 0.012, kz - 0.006], [0.008, 0.0095, 0.0085], { w: headW, seg: 10 });
}

/** 낮고 곧게 뻗은 짙은 눈썹 */
function buildBrows(lock) {
  const rnd = random(53);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 42; i++) {
      const k = (i % 14) / 13, row = Math.floor(i / 14), x = mix(0.009, 0.054, k) + (rnd() - 0.5) * 0.002;
      if (s > 0 && x > 0.034 && x < 0.042) continue; // 칼자국이 지나간 자리
      const y = 1.7364 + k * 0.0052 + (row - 1) * 0.0022 * (1 - k * 0.5) + (rnd() - 0.5) * 0.0014;
      lock("hair", [on(x, y - 0.0012, 0.001), on(x + 0.005, y + 0.0008, 0.0036), on(x + 0.012, y + 0.0018, 0.004)],
        tuft(0.0023, 0.0014), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.36 });
    }
  }
}
/** 왼 눈썹에서 광대뼈까지 지나간 칼자국 */
function buildScar(b) {
  for (const [from, to] of [[1.772, 1.733], [1.7105, 1.681]]) {
    const pts = range(10, (t) => { const y = mix(from, to, t), x = 0.0335 + (1.772 - y) * 0.12; return [x, y, faceZ(x, y, 0.0012)]; });
    b.tube("hand", pts, (t) => 0.0006 + 0.0013 * Math.sin(t * PI), { seg: 5, w: headW, up: [1, 0, 0], color: () => [1.15, 0.94, 0.94] });
  }
}

/** 짧게 다듬은 구레나룻과 턱수염, 아래로 처진 콧수염 */
const beardTop = (a) => sample([[0, 1.636], [0.35, 1.64], [0.62, 1.652], [0.9, 1.668], [1.12, 1.692], [1.34, 1.722]], Math.abs(a))[0];
const beardLow = (a) => sample([[0, 1.601], [0.5, 1.605], [0.9, 1.622], [1.12, 1.648], [1.34, 1.694]], Math.abs(a))[0];
function buildBeard(b, lock) {
  const rnd = random(157);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  b.grid("hair", range(10, (v) => range(52, (t) => {
    const a = (t * 2 - 1) * 1.32;
    return headPoint(a, mix(beardTop(a), beardLow(a), v), 0.0016 + Math.sin(v * PI) * 0.0036);
  })), { w: headW, ref: [0, 1.67, 0], color: () => 0.8, uv: (p, j, i) => [i / 6, j / 4] });
  for (let i = 0; i < 260; i++) {
    const a = (rnd() * 2 - 1) * 1.3, v = rnd(), root = headPoint(a, mix(beardTop(a), beardLow(a), v), 0.002);
    const n = [Math.sin(a), 0, Math.cos(a)], chin = Math.abs(a) < 0.4, len = 0.008 + rnd() * 0.008 + (chin ? 0.036 * v : 0);
    const mid = add(root, add(mul(n, 0.004 + rnd() * 0.003), [(rnd() - 0.5) * 0.004, -len * 0.5, 0]));
    const tip = add(root, add(mul(n, 0.004 + rnd() * 0.004), [chin ? -a * 0.01 : 0, -len, 0]));
    lock("hair", [root, mid, tip], tuft(0.0042 + rnd() * 0.0018, 0.0023, 0.15), { steps: 1, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.72 + rnd() * 0.54 });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 22; i++) {
      const k = i / 21, x = 0.001 + k * 0.019, y = 1.668 - k * k * 0.004 + (rnd() - 0.5) * 0.002;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.008, y - 0.004, 0.0058), on(s, x + 0.014 + rnd() * 0.003, y - 0.024 - k * 0.012, 0.0058)],
        tuft(0.0032, 0.0021, 0.18), { steps: 3, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.44 });
    }
}

// ---------- 개산대도(오른손) + 통행료 은자(왼손) ----------
const GRIP = [-0.27, 0.822, 0.012], BUTT = 1.075, GUARD = 0.5, SHIFT = 0.032;
/** 날 단면 [z, 날 쪽 x, 등 쪽 x] — 손아귀 기준. 날은 몸 바깥(-x)을 본다 */
const BLADE = [[0.53, -0.032, 0.022], [0.62, -0.062, 0.026], [0.74, -0.078, 0.027], [0.86, -0.1, 0.028], [0.96, -0.128, 0.03],
  [1.03, -0.136, 0.032], [1.09, -0.118, 0.042], [1.14, -0.074, 0.062], [1.17, -0.018, 0.074], [1.19, 0.052, 0.076]];
function buildBlade(prop, w) {
  const at = (x, y, k) => add(GRIP, [x, y, k]);
  const zs = range(40, (t) => mix(BLADE[0][0], BLADE[BLADE.length - 1][0], t));
  const edges = (k) => { const [e, s] = sample(BLADE, k); return [e, s]; };
  const across = [0, 0.16, 0.3, 0.55, 0.8, 1];
  for (const side of [-1, 1]) {
    const face = zs.map((k) => {
      const [e, s] = edges(k);
      return across.map((t) => at(mix(e, s, t), side * (t < 0.2 ? 0.0004 + t * 0.028 : mix(0.0062, 0.0075, t)) * (k > 1.17 ? 0.4 : 1), k));
    });
    prop.grid("steel", face, { w, ref: (m) => [m[0], GRIP[1], m[2]], color: (p, j, i) => (i < 2 ? 1.08 : i === 2 ? 0.76 : 0.46), flat: true });
    // 등을 따라 상감한 금선과 날의 구름 무늬
    const line = zs.filter((k) => k > 0.56 && k < 1.08).map((k) => { const [e, s] = edges(k); return at(mix(e, s, 0.78), side * 0.0082, k); });
    prop.tube("gold", line, () => 0.0022, { seg: 5, w, up: [0, 1, 0] });
    for (let n = 0; n < 4; n++) {
      const k = 0.65 + n * 0.11, [e, s] = edges(k), cx = mix(e, s, 0.5);
      prop.tube("gold", range(14, (t) => at(cx + Math.cos(t * TAU * 0.9) * 0.017 * (1 - t * 0.5), side * 0.0078, k + Math.sin(t * TAU * 0.9) * 0.022 * (1 - t * 0.5))), () => 0.0017, { seg: 4, w, up: [0, 1, 0] });
    }
  }
  // 칼등의 쇠고리
  for (const k of [0.7, 0.82, 0.94]) {
    const [, s] = edges(k);
    prop.tube("gold", range(16, (t) => at(s + 0.017 + Math.cos(t * TAU) * 0.019, 0, k + Math.sin(t * TAU) * 0.019)), () => 0.0034, { seg: 5, caps: false, w, up: [0, 1, 0] });
  }
}
function buildGlaive(prop, tassel) {
  const w = () => [["RightHand", 1]], at = (k) => add(GRIP, [0, 0, k]), up = [1, 0, 0];
  const R = 0.019;
  prop.tube("leatherDark", range(30, (t) => at(mix(-BUTT, GUARD, t))), () => R, { seg: 14, w, up, color: (p, j) => 0.86 + (j % 2) * 0.1 });
  // 손아귀의 붉은 감개
  prop.tube("sash", range(90, (t) => { const k = mix(-0.16, 0.13, t), q = t * TAU * 17; return add(GRIP, [Math.cos(q) * (R + 0.0016), Math.sin(q) * (R + 0.0016), k]); }),
    () => 0.0045, { seg: 5, w, up: [0, 0, 1] });
  for (const k of [-0.5, -0.18, 0.15, 0.4]) prop.tube("gold", [at(k - 0.012), at(k + 0.012)], () => R + 0.0034, { seg: 14, w, up });
  // 물미
  prop.tube("steel", [at(-BUTT + 0.05), at(-BUTT + 0.01), at(-BUTT - 0.045)], (t, i) => [R + 0.005, R + 0.004, 0.002][i], { seg: 12, w, up, color: () => 0.6 });
  // 날받이
  prop.tube("gold", [at(GUARD - 0.075), at(GUARD - 0.055), at(GUARD - 0.02), at(GUARD), at(GUARD + 0.035), at(GUARD + 0.05)], (t, i) => [R + 0.002, R + 0.014, R + 0.007, R + 0.02, R + 0.016, R + 0.004][i], { seg: 18, w, up });
  prop.ellipsoid("jade", add(at(GUARD + 0.012), [0, 0.039, 0]), [0.012, 0.008, 0.015], { w, seg: 12 });
  prop.ellipsoid("jade", add(at(GUARD + 0.012), [0, -0.039, 0]), [0.012, 0.008, 0.015], { w, seg: 12 });
  buildBlade(prop, w);
  // 붉은 술: 날받이 아래에 매단다
  const t = () => [["tas0", 1]], p = add(at(GUARD - 0.065), [-SHIFT, 0, 0]);
  tassel.tube("sash", range(16, (u) => add(p, [Math.cos(u * TAU) * (R + 0.004), Math.sin(u * TAU) * (R + 0.004), 0])), () => 0.006, { seg: 6, caps: false, w: t, up: [0, 0, 1] });
  for (let i = 0; i < 16; i++) {
    const q = i / 16 * TAU, dir = [Math.cos(q), Math.sin(q), 0];
    tassel.tube("sash", spline([add(p, mul(dir, R + 0.006)), add(p, add(mul(dir, R + 0.018), [0, -0.05, 0])), add(p, add(mul(dir, R + 0.016), [0, -0.15 - (i % 3) * 0.015, 0]))], 5),
      () => 0.0036, { seg: 4, w: t, up: [1, 0, 0], color: () => 0.85 + (i % 3) * 0.12 });
  }
}
/** 말굽 모양 은자(元寶): 왼손 바닥 위에 얹는다(바닥 = -x) */
function buildIngot(prop) {
  const w = () => [["LeftHand", 1]], c = [0.245, 0.825, 0.012];
  const rows = range(16, (t) => {
    const u = t * 2 - 1, half = 0.046, end = Math.abs(u) ** 3;
    const ry = 0.02 * Math.sqrt(Math.max(0, 1 - u ** 4)) + 0.0015, h = 0.009 + end * 0.012;
    return range(16, (v) => { const q = v * TAU; return [c[0] - end * 0.012 - Math.cos(q) * h * (1 - end * 0.55), c[1] + Math.sin(q) * ry * 1.25, c[2] + u * half]; });
  });
  prop.grid("steel", rows, { w, ref: (m) => [c[0] - Math.abs((m[2] - c[2]) / 0.046) ** 3 * 0.012, c[1], m[2]], color: () => 1.05 });
  prop.ellipsoid("steel", [c[0] - 0.01, c[1], c[2]], [0.011, 0.015, 0.017], { w, seg: 14 });
}

/** 떡 벌어진 거한 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1.02], [0.95, 1.08], [1.12, 1.14], [1.24, 1.18], [1.34, 1.19], [1.45, 1.17], [1.57, 1.09]];
  for (const b of builders) {
    const arm = new Set();
    for (const [name, i] of Object.entries(b.boneIndex)) if (/(Arm|Hand|Shoulder)$/.test(name)) arm.add(i);
    for (const p of b.parts.values())
      for (let v = 0; v < p.pos.length / 3; v++) {
        const i = v * 3, y = p.pos[i + 1];
        let x = p.pos[i], wa = 0;
        for (let k = 0; k < 4; k++) if (arm.has(p.si[v * 4 + k])) wa += p.sw[v * 4 + k];
        wa = clamp(wa, 0, 1);
        const s = Math.sign(x);
        if (y < 1.56) {
          const k = sample(WIDTH, Math.max(0.6, y))[0];
          const body = s * (Math.abs(x) < 0.17 ? Math.abs(x) * k : Math.abs(x) + 0.17 * (k - 1));
          x = mix(body, x + s * SHIFT, wa);
        }
        p.pos[i] = x;
        if (y > 0.95 && y < 1.55) p.pos[i + 2] *= mix(1 + 0.1 * smooth(0.95, 1.1, y) * (1 - smooth(1.45, 1.55, y)), 1, wa); // 두툼한 몸통
      }
  }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make(), tassel = make();
  const sway = { hair: make() };
  buildTorso(body); buildMantle(body); buildBelt(body); buildSkirt(body); buildPelt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair); buildTie(body);
  buildBrows(makeLock(body)); buildScar(body); buildBeard(body, makeLock(body));
  buildGlaive(prop, tassel); buildIngot(prop);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, sway_hair: sway.hair, sway_tassel: tassel };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.8, 0], fur: [0xe2953a, 0.95, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-nokrim.mjs", palette });
