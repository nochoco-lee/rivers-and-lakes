// tools/models/hero-heukdo.mjs — 흑도 두목 강기우 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_heukdo_chief_skinned.gltf
//   사용법: node tools/models/hero-heukdo.mjs
// 개봉 뒷골목의 노회한 어른(55세, 혈수도객): 반백을 빗어 넘긴 머리와 짧은 염소수염, 검은 장삼(비스듬한 매듭단추),
// 어깨에 걸친 긴 겉옷(빈 소매), 붉게 감은 손, 왼쪽 허리의 환도, 오른손의 긴 곰방대, 장부·열쇠·술병.
import { add, sub, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, skirtPoint, robeWeights, TOP, HEM } from "./hero-kit.mjs";

const DEF = HERO_NPCS.heukdo_chief;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---------- 몸통: 검은 장삼, 비스듬한 여밈과 붉은 매듭단추 ----------
const torsoShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 40 - 0.18 * Math.exp(-(((p[1] - 1.125) / 0.028) ** 2)), 0.66, 1.1);
};
const onTorso = (a, y, lift) => torsoPoint(a, y, foldTorso(a, y) * 0.6 + lift);
const CLOSURE = [[0.04, 1.565], [-0.16, 1.515], [-0.42, 1.45], [-0.72, 1.41], [-1.04, 1.37], [-1.24, 1.28], [-1.28, 1.14]];
function buildTorso(b) {
  const ys = range(38, (t) => mix(0.97, 1.572, t));
  b.grid("robe", ys.map((y) => range(72, (t) => onTorso(t * TAU - PI, y, 0.008))), { w: bodyWeights, color: torsoShade });
  const line = spline(CLOSURE.map(([a, y]) => [a, y, 0]), 8);
  b.grid("trim", line.map(([a, y]) => [-1, -0.4, 0.4, 1].map((k) => onTorso(a, y + k * 0.0095, 0.012 + (Math.abs(k) < 0.9 ? 0.0018 : 0)))),
    { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 3, i / 3] });
  for (const [a, y] of [[-0.06, 1.541], [-0.42, 1.45], [-0.9, 1.39], [-1.23, 1.29], [-1.275, 1.18]]) { // 반구(盤扣): 두 고리와 매듭
    const c = onTorso(a, y, 0.019), nrm = unit([c[0], 0, c[2]]), side = [nrm[2], 0, -nrm[0]];
    for (const s of [-1, 1]) {
      const o = add(c, mul(side, s * 0.019));
      b.tube("sash", range(14, (t) => add(o, add(mul(side, Math.cos(t * TAU) * 0.012), [0, Math.sin(t * TAU) * 0.0062, 0]))), () => 0.0028, { seg: 5, caps: false, w: bodyWeights, up: nrm });
    }
    b.ellipsoid("sash", add(c, mul(nrm, 0.002)), [0.0085, 0.0085, 0.0085], { w: bodyWeights, seg: 10, rings: 6 });
  }
  // 세운 깃
  const collar = (y, r, gap) => range(48, (t) => {
    const a = mix(gap, TAU - gap, t);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.006, Math.cos(a) * r * 0.96 - 0.006];
  });
  b.grid("robe", [collar(1.54, 0.073, 0.04), collar(1.568, 0.064, 0.06), collar(1.594, 0.062, 0.1), collar(1.616, 0.064, 0.16)], { w: bodyWeights, ref: center });
  b.grid("inner", [collar(1.545, 0.068, 0.06), collar(1.594, 0.057, 0.1), collar(1.62, 0.059, 0.16)], { w: bodyWeights, ref: center });
  b.tube("trim", collar(1.616, 0.0645, 0.16), () => 0.0038, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.13, 0.1, 0.092], { w: hipsW });
}

// ---------- 장삼 자락: 옆이 트인 긴 자락 ----------
const skirtAt = (a, t, lift) => {
  const q = skirtPoint(a, t, true, lift);
  if (Math.abs(q[0]) < 1e-6) q[0] = 0; // 뒤 이음매가 걸을 때 벌어지지 않게
  return q;
};
const pleats = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  return clamp(0.98 + t * (0.2 * Math.sin(a * 10 + 0.5) + 0.08 * Math.sin(a * 21)), 0.64, 1.12) * (1 - 0.18 * Math.exp(-t * 16));
};
const HEM_T = 0.93;
const slitAt = (t) => 0.012 + 0.16 * smooth(0.3, 1, t / HEM_T);
function buildGown(b) {
  const opt = { w: robeWeights, ref: center };
  for (const [from, to] of [[-PI / 2, PI / 2], [PI / 2, PI * 1.5]]) { // 앞폭·뒷폭
    const at = (u, t, lift) => {
      const a = mix(from + slitAt(t), to - slitAt(t), u);
      return skirtAt(Math.abs(a - PI) < 1e-6 ? PI : a, t, lift);
    };
    b.grid("robe", range(24, (v) => range(56, (u) => at(u, v * HEM_T, 0))), { ...opt, color: pleats });
    b.grid("trim", [0.945, 0.97, 1].map((k) => range(56, (u) => at(u, k * HEM_T, 0.004))), { ...opt, uv: (p, j, i) => [i / 7, j / 2] });
    for (const [u0, u1] of [[0, 0.028], [0.972, 1]])
      b.grid("trim", range(16, (v) => range(2, (k) => at(mix(u0, u1, k), mix(0.3, 1, v) * HEM_T, 0.0045))), { ...opt, uv: (p, j, i) => [j / 2, i / 3] });
  }
  // 트임 사이로 보이는 붉은 안감
  b.grid("inner", range(12, (v) => range(72, (u) => skirtAt(u * TAU - PI, v * 0.86, -0.012))), { ...opt, color: pleats });
}

// ---------- 허리: 붉은 띠 + 가죽띠 + 장부·열쇠·술병 ----------
function buildBelt(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.035, 0.017), ring(1.048, 0.031), ring(1.115, 0.032), ring(1.13, 0.017)], { w: bodyWeights, color: (p, j, i) => 0.9 + Math.sin(i * 1.1) * 0.1 });
  b.grid("leatherDark", [ring(1.062, 0.032), ring(1.068, 0.038), ring(1.096, 0.038), ring(1.102, 0.032)], { w: bodyWeights });
  const k = torsoPoint(0, 1.082, 0.043);
  b.ellipsoid("steel", k, [0.028, 0.022, 0.007], { w: bodyWeights, seg: 18 });
  b.ellipsoid("jade", [0, k[1], k[2] + 0.006], [0.011, 0.01, 0.0045], { w: bodyWeights, seg: 12 });
  for (const [dx, end] of [[0, 0.42], [0.1, 0.34]]) { // 띠 자락
    const pts = spline([torsoPoint(0.22, 1.05, 0.036), ...[0.08, 0.2, end].map((t) => skirtPoint(0.22 + dx * t * 2.4, t, true, 0.026))], 6);
    b.tube("sash", pts, flat(0.022, 0.0048, 0.85), { seg: 10, w: robeWeights, up: [1, 0, 0], color: (p, j) => 0.9 + (j % 3) * 0.08 });
  }
  // 장부: 실로 묶은 책
  {
    const c = skirtPoint(-0.5, 0.1, true, 0.046), n = unit([c[0], 0, c[2]]), side = [n[2], 0, -n[0]];
    const at = (u, v, d) => add([c[0], c[1] + v, c[2]], add(mul(side, u), mul(n, d)));
    const box = (mat, w, h, d0, d1, tint) => {
      for (const d of [d0, d1]) b.grid(mat, [-h, 0, h].map((v) => [-w, 0, w].map((u) => at(u, v, d))), { w: robeWeights, ref: at(0, 0, (d0 + d1) / 2), color: () => tint, flat: true });
      const edge = [[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]];
      b.grid(mat, [d0, d1].map((d) => edge.map(([u, v]) => at(u, v, d))), { w: robeWeights, ref: at(0, 0, (d0 + d1) / 2), color: () => tint, flat: true });
    };
    box("bamboo", 0.037, 0.05, -0.006, 0.008, 1.12);
    box("leather", 0.04, 0.053, 0.0085, 0.012, 0.9);
    box("inner", 0.007, 0.043, 0.0125, 0.014, 1.1);
    for (const v of [-0.03, -0.01, 0.01, 0.03]) b.tube("inner", [at(-0.041, v, 0.013), at(-0.022, v, 0.014)], () => 0.0017, { seg: 4, w: robeWeights, up: [0, 1, 0] });
    b.tube("sash", [at(0, 0.052, 0.004), torsoPoint(-0.5, 1.055, 0.038)], () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
  }
  // 열쇠 꾸러미
  {
    const c = skirtPoint(0.46, 0.09, true, 0.044);
    b.tube("steel", range(18, (t) => [c[0] + Math.cos(t * TAU) * 0.021, c[1] + Math.sin(t * TAU) * 0.021, c[2]]), () => 0.0032, { seg: 5, caps: false, w: robeWeights, up: [0, 0, 1] });
    b.tube("sash", [[c[0], c[1] + 0.02, c[2]], torsoPoint(0.46, 1.055, 0.038)], () => 0.0032, { seg: 5, w: robeWeights, up: [1, 0, 0] });
    for (let i = -1; i <= 1; i++) {
      const top = [c[0] + i * 0.013, c[1] - 0.018, c[2] + 0.003 * i], low = [top[0] + i * 0.012, top[1] - 0.062, top[2] + 0.004];
      b.tube(i ? "steel" : "gold", [top, low], () => 0.0034, { seg: 6, w: robeWeights, up: [1, 0, 0] });
      for (const d of [0.004, 0.017]) b.tube(i ? "steel" : "gold", [[low[0], low[1] + d, low[2]], [low[0] + 0.012, low[1] + d, low[2]]], () => 0.0028, { seg: 5, w: robeWeights, up: [0, 1, 0] });
    }
  }
  // 옛 동료에게 부을 술 한 병
  {
    const a = -1.08, c = skirtPoint(a, 0.17, true, 0.066);
    const jar = [[-0.07, 0.03], [-0.062, 0.046], [-0.03, 0.06], [0.004, 0.058], [0.032, 0.04], [0.046, 0.019], [0.064, 0.018], [0.072, 0.025]];
    b.tube("gourd", jar.map(([h]) => [c[0], c[1] + h, c[2]]), (t, i) => jar[i][1], { seg: 22, w: robeWeights, up: [1, 0, 0] });
    b.ellipsoid("sash", [c[0], c[1] + 0.084, c[2]], [0.022, 0.017, 0.022], { w: robeWeights, seg: 12 });
    b.tube("bamboo", range(18, (t) => [c[0] + Math.cos(t * TAU) * 0.023, c[1] + 0.072, c[2] + Math.sin(t * TAU) * 0.023]), () => 0.0038, { seg: 5, caps: false, w: robeWeights, up: [0, 1, 0] });
    const n = unit([c[0], 0, c[2]]), side = [n[2], 0, -n[0]]; // 붉은 종이 딱지
    b.grid("sash", [-0.032, -0.011, 0.012].map((v) => [-0.5, -0.17, 0.17, 0.5].map((u) => add([c[0], c[1] + v, c[2]], add(mul(n, Math.cos(u) * 0.0615), mul(side, Math.sin(u) * 0.0615))))),
      { w: robeWeights, ref: c, color: () => 1.14 });
    b.tube("bamboo", [[c[0], c[1] + 0.08, c[2]], torsoPoint(a, 1.06, 0.04)], () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
  }
}

// ---------- 환도: 왼쪽 허리에 비스듬히 ----------
const HILT = [0.255, 1.03, 0.17], HILT_UP = unit([0.019, 0.821, 0.571]);
function buildSaber(b) {
  const at = (k) => add(HILT, mul(HILT_UP, k)), up = [0, 0, 1], w = hipsW;
  const back = unit(cross([1, 0, 0], HILT_UP)); // 칼날의 폭 방향
  b.tube("sash", [at(-0.07), at(0.074)], () => [0.0165, 0.0135], { seg: 12, w, up });
  b.tube("leatherDark", range(70, (t) => { const k = mix(-0.064, 0.068, t), q = t * TAU * 9; return add(at(k), add(mul(back, Math.cos(q) * 0.0172), [Math.sin(q) * 0.0142, 0, 0])); }), () => 0.0022, { seg: 4, w, up });
  b.tube("gold", [at(0.07), at(0.09)], () => [0.019, 0.016], { seg: 12, w, up });
  b.tube("gold", range(20, (t) => add(at(0.116), add(mul(HILT_UP, Math.cos(t * TAU) * 0.026), mul(back, Math.sin(t * TAU) * 0.026)))), () => 0.0058, { seg: 7, caps: false, w, up: [1, 0, 0] });
  b.tube("gold", [at(-0.096), at(-0.07)], () => [0.042, 0.02], { seg: 18, w, up });
  b.tube("leatherDark", [at(-0.092), at(-0.27), at(-0.43), at(-0.56), at(-0.6)], (t, i) => [[0.031, 0.0135], [0.03, 0.013], [0.029, 0.0125], [0.027, 0.012], [0.012, 0.006]][i], { seg: 14, w, up });
  for (const k of [-0.13, -0.27, -0.53]) b.tube("gold", [at(k - 0.014), at(k + 0.014)], () => [0.034, 0.016], { seg: 14, w, up });
  b.tube("gold", [at(-0.56), at(-0.59), at(-0.615)], (t, i) => [[0.03, 0.0148], [0.022, 0.011], [0.004, 0.003]][i], { seg: 14, w, up });
  for (const k of [-0.13, -0.27]) // 허리띠에 매단 끈
    b.tube("leather", [add(at(k), mul(back, 0.028)), torsoPoint(1.25 + (k < -0.2 ? 0.55 : 0), 1.06, 0.03)], () => [0.008, 0.0028], { seg: 6, w, up: [1, 0, 0] });
}

// ---------- 어깨에 걸친 겉옷 ----------
const COAT = [ // [y, 반폭, 뒤 깊이, 앞 깊이, 앞섶 벌어짐]
  [0.3, 0.43, 0.345, 0.21, 1.24], [0.7, 0.42, 0.31, 0.19, 1.36], [1.0, 0.402, 0.278, 0.17, 1.5], [1.2, 0.378, 0.232, 0.156, 1.46], [1.38, 0.326, 0.176, 0.136, 1.24],
  [1.455, 0.3, 0.15, 0.12, 0.98], [1.498, 0.262, 0.134, 0.11, 0.8], [1.54, 0.168, 0.11, 0.096, 0.66], [1.578, 0.098, 0.09, 0.082, 0.56]];
const coatPoint = (u, y, lift = 0) => { // u 0..1 = 왼 앞섶 → 등 → 오른 앞섶
  const [rx, rb, rf, gap] = sample(COAT, y), a = mix(gap, TAU - gap, u), s = Math.sin(a), c = Math.cos(a);
  const t = clamp((1.4 - y) / 1.1, 0, 1), fold = 1 + t * (0.065 * Math.sin(a * 12 + 0.8) + 0.028 * Math.sin(a * 25));
  const x = Math.sign(s) * Math.abs(s) ** 0.86 * (rx + lift) * fold;
  return [Math.abs(x) < 1e-6 ? 0 : x, y, c * ((c > 0 ? rf : rb) + lift) * fold - 0.008];
};
const coatW = (p) => {
  const sh = smooth(0.14, 0.27, Math.abs(p[0])) * smooth(1.38, 1.47, p[1]), side = p[0] > 0 ? "Left" : "Right";
  return [["Spine2", 1 - sh * 0.72], [side + "Shoulder", sh * 0.46], [side + "Arm", sh * 0.26]];
};
const coatShade = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((1.4 - p[1]) / 1.1, 0, 1);
  return clamp(1 + t * (0.22 * Math.sin(a * 12 + 0.8) + 0.08 * Math.sin(a * 25)), 0.62, 1.16);
};
function coatSheet(b, ys, w) {
  const ref = (m) => [0, m[1] - 0.05, 0];
  const sheet = (mat, rows, cols, lift, extra = {}) => b.grid(mat, rows.map((y) => cols.map((u) => coatPoint(u, y, lift))), { w, ref, ...extra });
  const all = range(76, (u) => u);
  sheet("robeDark", ys, all, 0, { color: coatShade });
  sheet("inner", ys, all, -0.007, { color: coatShade });
  for (const [u0, u1] of [[0, 0.022], [0.978, 1]]) sheet("trim", ys, [u0, (u0 + u1) / 2, u1], 0.0045, { uv: (p, j, i) => [j / 2, i / 3] });
}
function buildCoat(body, cape) {
  coatSheet(body, [1.578, 1.56, 1.54, 1.52, 1.498, 1.478, 1.455, 1.42, 1.38, 1.36], coatW);
  const spine = () => [["Spine2", 1]];
  coatSheet(cape, range(28, (t) => mix(1.36, 0.3, t)), spine);
  cape.grid("trim", [0.3, 0.322, 0.346].map((y) => range(76, (u) => coatPoint(u, y, 0.005))), { w: spine, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [i / 9, j / 2] });
  cape.grid("emblem", range(20, (v) => range(20, (u) => coatPoint(0.405 + u * 0.19, mix(1.34, 0.98, v), 0.008))),
    { w: spine, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [i / 20, 1 - j / 20] });
  // 겉옷의 뒤로 접힌 깃
  const lapel = (v, t) => {
    const a = mix(0.62, TAU - 0.62, t), r = mix(0.098, 0.15, v), s = Math.sin(a), c = Math.cos(a);
    return [s * r * 1.05, 1.578 + Math.sin(v * PI * 0.75) * 0.034 - v * v * 0.05 - Math.max(0, c) * v * 0.03, c * r * 0.88 - 0.012];
  };
  for (const [mat, d] of [["robeDark", 0], ["inner", -0.006]]) body.grid(mat, [0, 0.33, 0.66, 1].map((v) => range(48, (t) => add(lapel(v, t), [0, d, 0]))), { w: coatW, ref: [0, 1.4, 0] });
  body.tube("trim", range(48, (t) => lapel(1, t)), () => 0.0045, { seg: 6, w: coatW, up: [0, 1, 0] });
  // 앞에서 두 깃을 잇는 끈과 옥 고리
  const l = coatPoint(0, 1.47, 0.012), r = coatPoint(1, 1.47, 0.012);
  for (const p of [l, r]) body.ellipsoid("gold", p, [0.016, 0.016, 0.008], { w: coatW, seg: 12 });
  const cord = spline([l, [l[0] * 0.55, 1.41, torsoPoint(0.5, 1.41, 0.03)[2]], [0, 1.385, torsoPoint(0, 1.385, 0.032)[2]], [r[0] * 0.55, 1.41, torsoPoint(0.5, 1.41, 0.03)[2]], r], 8);
  body.tube("sash", cord, () => 0.0048, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
  const j = [0, 1.385, torsoPoint(0, 1.385, 0.04)[2]];
  body.tube("jade", range(18, (t) => [j[0] + Math.cos(t * TAU) * 0.017, j[1] + Math.sin(t * TAU) * 0.017, j[2]]), () => 0.0056, { seg: 7, caps: false, w: bodyWeights, up: [0, 0, 1] });
  for (let i = -2; i <= 2; i++) body.tube("sash", [[i * 0.002, 1.368, j[2]], [i * 0.006, 1.31, torsoPoint(0, 1.31, 0.026)[2]]], () => 0.0024, { seg: 4, w: bodyWeights, up: [1, 0, 0] });
  // 걸치기만 해서 늘어진 빈 소매
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.27, 1.47, -0.07], [s * 0.36, 1.32, -0.14], [s * 0.412, 1.08, -0.16], [s * 0.432, 0.86, -0.155], [s * 0.442, 0.73, -0.15]], 7);
    const opt = { seg: 20, w: spine, up: [1, 0, 0], caps: false };
    cape.tube("robeDark", path, (t) => [mix(0.022, 0.034, t), mix(0.045, 0.07, t)], { ...opt, color: (p, j2, i) => 0.92 + 0.14 * Math.sin(i * 0.9 + p[1] * 40) });
    cape.tube("inner", path.slice(-9), (t, i) => [mix(0.027, 0.03, t), mix(0.055, 0.064, t)], opt);
    cape.tube("trim", path.slice(-4), (t) => [mix(0.0352, 0.0362, t), mix(0.069, 0.072, t)], { ...opt, uv: (p, j2, i) => [i / 5, j2 / 3] });
  }
}

// ---------- 팔: 넓게 접은 소맷부리 + 붉게 감은 손 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.041, 0.045], [1.455, 0.192, 0.045, 0.05, 0.055], [1.4, 0.219, 0.049, 0.053, 0.059], [1.3, 0.239, 0.044, 0.048, 0.054],
  [1.19, 0.256, 0.043, 0.046, 0.056], [1.13, 0.264, 0.047, 0.05, 0.064], [1.04, 0.27, 0.052, 0.054, 0.066], [0.975, 0.275, 0.052, 0.053, 0.06],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const shade = (p) => clamp(1 + Math.sin(p[1] * 105 + p[2] * 45) * 0.16 * Math.exp(-(((p[1] - 1.15) / 0.08) ** 2)), 0.68, 1.12);
  b.grid("robe", [1.482, 1.46, 1.43, 1.4, 1.35, 1.3, 1.25, 1.2, 1.17, 1.14, 1.1, 1.06, 1.02, 0.99].map((y) => ringAt(y)), { w, ref, color: shade });
  b.grid("inner", [1.04, 1.01, 0.975].map((y, i) => ringAt(y, 0.004 + (i === 1 ? 0.004 : 0))), { w, ref }); // 접어 올린 붉은 소맷부리
  for (const y of [1.042, 0.975]) b.tube("trim", ringAt(y, 0.007), () => 0.0036, { seg: 6, caps: false, w, up: [0, 1, 0] });
  b.grid("inner", [0.975, 1.02].map((y) => ringAt(y, -0.006)), { w, ref, color: () => 0.6 });
  // 팔목과 손바닥에 감은 붉은 천(혈수)
  const side = s > 0 ? "Left" : "Right";
  const hw = (p) => { const h = smooth(0.915, 0.875, p[1]); return [[side + "ForeArm", 1 - h], [side + "Hand", h]]; };
  const hx = s * 0.279;
  const WRAP = [[0.848, 0.0196, 0.0405], [0.876, 0.0205, 0.0375], [0.898, 0.0212, 0.0278], [0.93, 0.0232, 0.028], [0.995, 0.0285, 0.0332]]; // [y, 두께, 너비]
  b.grid("sash", range(44, (v) => range(36, (t) => {
    const y = mix(0.995, 0.848, v), q = t * TAU, [rx, rz] = sample(WRAP, y), g = 1 + 0.045 * Math.max(0, Math.sin(y * 420 + q * s));
    return [hx + Math.cos(q) * rx * g, y, 0.01 + Math.sin(q) * rz * g];
  })), { w: hw, ref: (m) => [hx, m[1], 0.01], closed: true, color: (p, j, i) => { const k = Math.sin(p[1] * 420 + (i / 36) * TAU * s); return k > 0.55 ? 0.62 : 0.94 + 0.12 * k; } });
  const loose = [hx + s * 0.02, 0.965, -0.012]; // 풀려 늘어진 끝
  b.tube("sash", spline([loose, add(loose, [s * 0.012, -0.05, -0.012]), add(loose, [s * 0.008, -0.115, -0.016])], 5), flat(0.009, 0.0022, 0.9), { seg: 6, w: () => [[side + "ForeArm", 1]], up: [0, 0, 1] });
  buildHand(b, s, 1); // 오른손은 곰방대, 왼손은 칼자루
}

// ---------- 곰방대(오른손) + 담배쌈지 ----------
const GRIP = [-0.27, 0.822, 0.012], SHIFT = 0.006, BOWL_UP = unit([-0.52, -0.854, 0]);
function buildPipe(prop, pouch) {
  const w = () => [["RightHand", 1]], at = (k) => add(GRIP, [0, 0, k]), up = [1, 0, 0];
  prop.tube("leatherDark", range(22, (t) => at(mix(-0.2, 0.14, t))), () => 0.0082, { seg: 10, w, up, color: (p, j, i) => 0.9 + 0.35 * Math.max(0, Math.sin(p[2] * 190) * Math.sin(j * 1.9)) });
  prop.tube("gold", [at(0.135), at(0.158)], () => 0.0096, { seg: 12, w, up });
  prop.tube("jade", [at(0.156), at(0.19), at(0.212), at(0.22)], (t, i) => [0.0078, 0.0062, 0.0086, 0.004][i], { seg: 12, w, up });
  prop.tube("gold", [at(-0.215), at(-0.198)], () => 0.0098, { seg: 12, w, up });
  const neck = at(-0.225), tip = add(neck, mul(BOWL_UP, 0.012));
  prop.tube("gold", spline([at(-0.21), neck, tip], 5), () => 0.0075, { seg: 10, w, up });
  const cup = (k) => add(tip, mul(BOWL_UP, k));
  prop.tube("gold", [cup(0), cup(0.008), cup(0.022), cup(0.03)], (t, i) => [0.009, 0.016, 0.019, 0.0215][i], { seg: 16, w, up, caps: false });
  prop.ellipsoid("leatherDark", cup(0.024), [0.0165, 0.007, 0.0165], { w, seg: 12 });
  prop.ellipsoid("sash", cup(0.029), [0.009, 0.0042, 0.009], { w, seg: 10, color: () => 1.15 }); // 불씨
  for (const k of [-0.1, 0.075]) prop.tube("gold", [at(k - 0.006), at(k + 0.006)], () => 0.0096, { seg: 12, w, up });
  // 담배쌈지: hang 뼈라 곰방대가 기울어도 아래로 늘어진다
  const t = () => [["tas0", 1]], p = add(at(-0.14), [-SHIFT, -0.008, 0]);
  pouch.tube("sash", [add(p, [0, 0.008, 0]), add(p, [0.002, -0.07, 0.004])], () => 0.0024, { seg: 5, w: t, up: [1, 0, 0] });
  const bag = [[-0.068, 0.006], [-0.082, 0.017], [-0.104, 0.027], [-0.128, 0.026], [-0.144, 0.015], [-0.149, 0.002]];
  pouch.tube("inner", bag.map(([h]) => add(p, [0.002, h, 0.004])), (u, i) => [bag[i][1], bag[i][1] * 0.62], { seg: 16, w: t, up: [1, 0, 0], wave: (th, u) => 1 + 0.14 * Math.sin(th * 5) * (u < 0.3 ? 1 : 0.15) });
  pouch.tube("gold", range(14, (u) => add(p, [0.002 + Math.cos(u * TAU) * 0.013, -0.078, 0.004 + Math.sin(u * TAU) * 0.009])), () => 0.0028, { seg: 5, caps: false, w: t, up: [0, 1, 0] });
  for (let i = -2; i <= 2; i++) pouch.tube("sash", [add(p, [0.002, -0.147, 0.004]), add(p, [0.002 + i * 0.006, -0.19 - (i % 2) * 0.006, 0.006])], () => 0.002, { seg: 4, w: t, up: [1, 0, 0] });
}

// ---------- 다리: 검은 바지 + 천 장화 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.092;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.084, 0.985, 0], [s * 0.093, 0.82, 0.004], [s * 0.096, 0.66, 0.004], [s * 0.094, 0.51, 0.006], [x, 0.36, 0], [x, 0.26, -0.004]], 7);
  const br = (y) => sample([[0.24, 0.054], [0.32, 0.062], [0.4, 0.058], [0.52, 0.055], [0.66, 0.066], [0.85, 0.077], [0.985, 0.07]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 20, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.05 * Math.sin(a * 5 + t * 21) });
  const boot = spline([[x, 0.3, 0], [x, 0.2, -0.004], [x, 0.075, -0.004]], 8);
  b.tube("leatherDark", boot, (t, i) => sample([[0.075, 0.039], [0.18, 0.043], [0.3, 0.05]], boot[i][1])[0], { seg: 22, caps: false, w, up: [1, 0, 0] });
  for (const [y, mat, r] of [[0.3, "sash", 0.0052], [0.282, "leather", 0.0036]]) {
    const q = sample([[0.075, 0.039], [0.18, 0.043], [0.3, 0.05]], y)[0] + 0.002;
    b.tube(mat, range(24, (t) => [x + Math.cos(t * TAU) * q, y, Math.sin(t * TAU) * q]), () => r, { seg: 6, caps: false, w, up: [0, 1, 0] });
  }
  buildFoot(b, s, fw, { sole: "leather", welt: "sash" });
}

// ---------- 머리: 반백을 곱게 빗어 넘겨 낮게 틀어 올린다 ----------
const HAIRLINE = [[0, 1.838], [18, 1.846], [36, 1.842], [52, 1.808], [66, 1.756], [74, 1.698], [82, 1.724], [96, 1.748],
  [112, 1.715], [128, 1.652], [150, 1.628], [180, 1.62]];
const KNOT = [0, 1.842, -0.108];
function buildHair(b) {
  const rnd = random(277), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const streak = (a) => (rnd() < 0.16 + 0.34 * Math.exp(-(((Math.abs(a) - 1.15) / 0.4) ** 2)) ? 1.12 + rnd() * 0.03 : 0.5 + rnd() * 0.26);
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.007 + Math.sin(a * 39 + t * 3) * 0.0012 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j, i) => (j === 0 ? 0.56 : 0.6 + 0.16 * Math.sin(i * 2.9) * Math.sin(i * 0.7)) });
  for (let i = 0; i < 96; i++) { // 이마에서 뒤통수 매듭까지 넘긴 결
    const a = (i + 0.5) / 96 * TAU - PI, aa = Math.abs(a), y0 = mix(lineAt(a), 1.866, aa < 1.2 ? 0.03 : 0.1 + rnd() * 0.2), tint = streak(a);
    const mid = aa < 1.35 ? headPoint(a * 1.7, mix(y0, 1.868, 0.6), 0.012, false) : headPoint(Math.sign(a) * mix(aa, PI, 0.45), mix(y0, KNOT[1], 0.55), 0.012, false);
    lock("hair", [headPoint(a, y0, 0.005, false), mid, [Math.sin(a) * 0.02, KNOT[1] + (aa < 1.5 ? 0.018 : -0.012), KNOT[2] + (aa < 1.5 ? 0.014 : -0.004)]],
      tuft(0.0064, 0.0026, 0.25), { steps: 4, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => tint });
  }
  b.ellipsoid("hair", KNOT, [0.032, 0.029, 0.03], { w: headW, seg: 18, color: (p) => 0.66 + 0.3 * Math.max(0, Math.sin(p[0] * 380 + p[1] * 260)) });
  for (const s of [-1, 1]) // 관자놀이에서 흘러내린 흰 가닥
    for (let i = 0; i < 4; i++) {
      const root = headPoint(s * (0.8 + i * 0.05), 1.82 - i * 0.004, 0.006, false), d = (rnd() - 0.5) * 0.006;
      lock("hair", [root, [s * (0.08 + d), 1.775, 0.06 + d], [s * (0.086 + d), 1.715, 0.052 + d], [s * (0.082 + d * 2), 1.655 - rnd() * 0.02, 0.062 + d]],
        tuft(0.0028, 0.0015, 0.16), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 1.1 });
    }
}
function buildPin(b) {
  const [kx, ky, kz] = KNOT;
  b.tube("steel", range(28, (t) => [kx + Math.cos(t * TAU) * 0.027, ky + Math.sin(t * TAU) * 0.025, kz + 0.018]), () => 0.0042, { seg: 6, caps: false, w: headW, up: [0, 0, 1], color: () => 0.6 });
  b.tube("leatherDark", [[-0.066, ky - 0.012, kz - 0.004], [0.066, ky + 0.018, kz - 0.004]], (t) => 0.0025 + t * 0.0022, { seg: 8, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [0.07, ky + 0.019, kz - 0.004], [0.0075, 0.007, 0.007], { w: headW, seg: 10 });
}

/** 가운데로 모이는 희끗한 눈썹 */
function buildBrows(lock) {
  const rnd = random(389);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 32; i++) {
      const k = (i % 16) / 15, row = Math.floor(i / 16), x = mix(0.01, 0.052, k) + (rnd() - 0.5) * 0.0018;
      const y = 1.7375 + k * 0.006 + Math.sin(k * PI) * 0.0016 + row * 0.0015 * (1 - k * 0.5) + (rnd() - 0.5) * 0.0012;
      const tint = rnd() < 0.3 ? 1.14 : 0.62 + rnd() * 0.24;
      lock("hair", [on(x, y - 0.0009, 0.001), on(x + 0.0052, y + 0.0006, 0.0031), on(x + 0.0122, y + 0.0012, 0.0036)],
        tuft(0.0017, 0.0011), { steps: 2, seg: 4, up: [0, 1, 0], color: () => tint });
    }
  }
}
/** 가늘게 늘어뜨린 콧수염과 뾰족하게 다듬은 턱수염 */
function buildBeard(b, lock) {
  const rnd = random(467);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  const grey = () => (rnd() < 0.45 ? 1.1 + rnd() * 0.05 : 0.56 + rnd() * 0.3);
  for (const s of [-1, 1])
    for (let i = 0; i < 18; i++) {
      const k = i / 17, x = 0.0012 + k * 0.017, y = 1.6682 - k * k * 0.0032 + (rnd() - 0.5) * 0.0016, tint = grey();
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.009, y - 0.0036, 0.0054), on(s, x + 0.017, y - 0.018 - k * 0.012, 0.0052), on(s, x + 0.019 + rnd() * 0.002, y - 0.036 - k * 0.018, 0.0046)],
        tuft(0.0021, 0.0015, 0.12), { steps: 3, seg: 4, up: [0, 0, 1], color: () => tint });
    }
  for (let i = 0; i < 110; i++) {
    const x = (rnd() * 2 - 1) * 0.022, y = 1.628 - rnd() * 0.022, len = 0.026 + rnd() * 0.024 * (1 - Math.abs(x) / 0.026), tint = grey();
    const root = [x, y, faceZ(x, y, 0.0015)];
    lock("hair", [root, add(root, [-x * 0.25, -len * 0.5, 0.008]), add(root, [-x * 0.72, -len, 0.004])], tuft(0.0028 + rnd() * 0.0012, 0.0018, 0.12),
      { steps: 2, seg: 4, up: [1, 0, 0], color: () => tint });
  }
}

/** 꼿꼿하고 마른 노장의 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 0.98], [1.12, 0.97], [1.24, 1], [1.34, 1.04], [1.45, 1.06], [1.57, 1.02]];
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
  const body = make(), blink = make(), prop = make(), pouch = make();
  const sway = { cape: make() };
  buildTorso(body); buildGown(body); buildBelt(body); buildSaber(body); buildCoat(body, sway.cape);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body); buildPin(body);
  buildBrows(makeLock(body)); buildBeard(body, makeLock(body));
  buildPipe(prop, pouch);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, sway_cape: sway.cape, sway_tassel: pouch };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.8, 0], gourd: [0x6a3620, 0.3, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-heukdo.mjs", palette });
