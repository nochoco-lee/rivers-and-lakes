// tools/models/hero-surochae.mjs — 수로채 두목 하문칠 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_surochae_chief_skinned.gltf
//   사용법: node tools/models/hero-surochae.mjs
// 장강 수적 두령(49세): 뒤로 젖혀 쓴 대삿갓, 짧고 억센 수염과 금귀고리, 맨살 위의 기름 먹인 가죽 조끼,
// 넓은 허리띠와 밧줄 타래·갈고리·소라 나팔, 행전, 그리고 어깨에 걸쳐 멘 물결날 대도.
import { add, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, skirtPoint, robeWeights } from "./hero-kit.mjs";

const DEF = HERO_NPCS.surochae_npc1;
/** -1..1 사이를 오가는 삼각파의 절댓값(0..1) */
const tri = (x) => Math.abs((((x % 1) + 1) % 1) - 0.5) * 2;
/** 뒤 이음매가 걸을 때 벌어지지 않게 x 를 0 에 붙인다 */
const seam = (q) => { if (Math.abs(q[0]) < 1e-6) q[0] = 0; return q; };
/** 꼰 밧줄: 가는 관 두 가닥을 path 둘레로 감는다 */
function rope(b, pts, r, { w, mat = "bamboo", turns = 40, n = 160, shade = 1 } = {}) {
  const path = spline(pts, Math.ceil(n / (pts.length - 1)));
  for (const phase of [0, PI]) {
    const strand = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)];
      const t = unit([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      let u = [-t[2], 0, t[0]];
      if (Math.hypot(...u) < 0.3) u = [1, 0, 0];
      u = unit(u);
      const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      const q = i / (path.length - 1) * turns * TAU + phase;
      return add(p, add(mul(u, Math.cos(q) * r * 0.55), mul(v, Math.sin(q) * r * 0.55)));
    });
    b.tube(mat, strand, () => r * 0.62, { seg: 5, w, up: [0, 1, 0], color: () => shade * (phase ? 0.84 : 1.04) });
  }
}

// ---------- 몸통: 맨살 + 앞이 트인 가죽 조끼 ----------
const openAt = (y) => mix(0.3, 0.56, smooth(1.08, 1.44, y)) + smooth(1.45, 1.57, y) * 0.24;
const vestShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 30 + 0.06 * Math.sin(a * 5 + p[1] * 23) - 0.16 * Math.exp(-(((p[1] - 1.1) / 0.03) ** 2)), 0.7, 1.14);
};
const chestPad = (a, y) => 0.015 * Math.exp(-(((Math.abs(a) - 0.4) / 0.24) ** 2) - (((y - 1.385) / 0.055) ** 2))
  - 0.005 * Math.exp(-((a / 0.07) ** 2)) * smooth(1.2, 1.28, y) * (1 - smooth(1.42, 1.48, y))
  - 0.006 * Math.exp(-(((y - 1.322) / 0.014) ** 2)) * Math.exp(-(((Math.abs(a) - 0.4) / 0.3) ** 2));
const vestPad = (a, y, lift = 0) => 0.017 + foldTorso(a, y) * 0.5 + lift;

function buildTorso(b) {
  b.grid("hand", range(44, (t) => {
    const y = mix(1.06, 1.574, t), o = openAt(y) + 0.16;
    return range(40, (u) => { const a = mix(-o, o, u); return torsoPoint(a, y, chestPad(a, y)); });
  }), { w: bodyWeights, ref: center, color: (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + chestPad(a, p[1]) * 20 - 0.12 * Math.exp(-((a / 0.05) ** 2)) * smooth(1.18, 1.24, p[1]) * (1 - smooth(1.44, 1.5, p[1])), 0.72, 1.12);
  } });
  const ys = range(40, (t) => mix(0.98, 1.566, t));
  b.grid("leather", ys.map((y) => range(72, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return seam(torsoPoint(a, y, vestPad(a, y)));
  })), { w: bodyWeights, ref: center, color: vestShade });
  for (const s of [-1, 1]) { // 앞섶을 두른 가죽 단과 바늘땀
    const edge = (y, k, lift) => torsoPoint(s * (openAt(y) + k), y, vestPad(s * openAt(y), y, lift));
    b.grid("leatherDark", ys.map((y) => [0, 0.035, 0.085, 0.12].map((k) => edge(y, k, k > 0.02 && k < 0.1 ? 0.0075 : 0.0028))), { w: bodyWeights, ref: center });
    for (let y = 1.0; y < 1.54; y += 0.022)
      b.tube("inner", [edge(y, 0.098, 0.009), edge(y + 0.012, 0.102, 0.009)], () => 0.0018, { seg: 4, w: bodyWeights, up: [1, 0, 0] });
  }
  // 앞섶을 여미는 가죽끈 매듭
  for (const y of [1.2, 1.27]) {
    const a = openAt(y) + 0.06, L = torsoPoint(-a, y, vestPad(a, y, 0.013)), R = torsoPoint(a, y, vestPad(a, y, 0.013));
    for (const dy of [-0.022, 0.022])
      b.tube("leatherDark", spline([[L[0], y + dy, L[2]], [0, y, Math.max(L[2], torsoPoint(0, y, 0.016)[2])], [R[0], y - dy, R[2]]], 10),
        () => 0.0042, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
    for (const q of [L, R]) b.ellipsoid("gold", q, [0.0085, 0.0085, 0.006], { w: bodyWeights, seg: 10 });
  }
  // 등의 수로채 물결 문장
  b.grid("emblem", range(18, (v) => range(18, (u) => {
    const a = PI - 0.56 + u * 1.12, y = mix(1.455, 1.175, v);
    return torsoPoint(a, y, vestPad(a, y, 0.006));
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 18, 1 - j / 18] });
  // 목에 건 끈과 조개·강돌
  const neck = (x, y) => torsoPoint(x / 0.16, y, chestPad(x / 0.16, y) + 0.008);
  const cord = [neck(-0.062, 1.53), neck(-0.04, 1.47), neck(0, 1.425), neck(0.04, 1.47), neck(0.062, 1.53)];
  b.tube("leatherDark", spline(cord, 8), () => 0.0028, { seg: 5, w: bodyWeights, up: [0, 0, 1] });
  for (const [x, y, mat, r] of [[-0.028, 1.446, "jade", 0.0095], [0.028, 1.446, "jade", 0.0095], [0, 1.416, "inner", 0.015]]) {
    const q = neck(x, y);
    b.ellipsoid(mat, [q[0], q[1], q[2] + 0.005], [r, r * 1.15, r * 0.6], { w: bodyWeights, seg: 12 });
  }
  b.ellipsoid("trousers", [0, 0.95, 0], [0.14, 0.1, 0.1], { w: hipsW });
}

// ---------- 어깨 견갑(오른쪽): 칼등이 얹히는 가죽 받침 ----------
function buildPauldron(b) {
  const w = armWeights(-1), c = [-0.208, 1.44, -0.004];
  const at = (a, t, grow = 0) => { // t: 0 꼭대기 → 1 가장자리
    const th = t * 1.18;
    return [c[0] - Math.sin(th) * Math.cos(a) * (0.082 + grow) - Math.cos(th) * 0.018,
      c[1] + Math.cos(th) * (0.066 + grow), c[2] + Math.sin(th) * Math.sin(a) * (0.088 + grow)];
  };
  const ref = () => c;
  b.grid("leatherDark", range(12, (t) => range(36, (u) => at(u * TAU, Math.max(0.02, t), 0))), { w, ref });
  for (const t of [0.56, 1]) b.tube("leather", range(40, (u) => at(u * TAU, t, 0.003)), () => 0.0056, { seg: 6, caps: false, w, up: [0, 1, 0] });
  for (let i = 0; i < 9; i++) b.ellipsoid("gold", at(i / 9 * TAU, 0.8, 0.004), [0.0068, 0.0068, 0.0068], { w, seg: 8 });
}

// ---------- 팔: 햇볕에 그을린 맨팔 + 가죽 토시 + 왼팔 물결 문신 ----------
const ARM = [ // [y, 중심 x, 옆 반폭, 앞뒤 반폭]
  [1.482, 0.16, 0.036, 0.046], [1.455, 0.19, 0.056, 0.06], [1.41, 0.218, 0.06, 0.06], [1.36, 0.231, 0.051, 0.052],
  [1.3, 0.243, 0.05, 0.058], [1.24, 0.25, 0.049, 0.054], [1.19, 0.256, 0.04, 0.043], [1.15, 0.262, 0.035, 0.039],
  [1.105, 0.266, 0.042, 0.045], [1.05, 0.27, 0.04, 0.043], [0.98, 0.274, 0.031, 0.033], [0.93, 0.277, 0.024, 0.028], [0.892, 0.279, 0.02, 0.025],
];
const ARM_ROWS = [...ARM].reverse();
const armPoint = (s, y, a, grow = 0) => {
  const [x, rx, rz] = sample(ARM_ROWS, y);
  return [s * x + Math.sin(a) * (rx + grow), y, Math.cos(a) * (rz + grow) - 0.002];
};
function buildArm(b, s) {
  const w = armWeights(s), ref = (m) => [s * sample(ARM_ROWS, m[1])[0], m[1], 0];
  b.grid("hand", ARM.map((r) => r[0]).flatMap((y, i, all) => (i < all.length - 1 ? [y, (y + all[i + 1]) / 2] : [y]))
    .map((y) => range(32, (t) => armPoint(s, y, t * TAU))),
  { w, ref, color: (p) => clamp(1 - 0.1 * Math.exp(-(((p[1] - 1.165) / 0.022) ** 2)) + 0.06 * Math.exp(-(((p[1] - 1.28) / 0.04) ** 2)), 0.8, 1.1) });
  // 토시: 가죽 통 + 테 + 가로지른 끈
  const ys = range(8, (t) => mix(1.085, 0.93, t));
  b.grid("leather", ys.map((y) => range(32, (t) => armPoint(s, y, t * TAU, 0.0062))), { w, ref, color: (p, j) => 0.9 + (j % 3) * 0.08 });
  for (const y of [1.085, 0.93]) b.tube("leatherDark", range(32, (t) => armPoint(s, y, t * TAU, 0.0075)), () => 0.0062, { seg: 6, caps: false, w, up: [0, 1, 0] });
  for (let i = 0; i < 5; i++) {
    const y = 0.948 + i * 0.028;
    for (const d of [-1, 1])
      b.tube("leatherDark", range(8, (t) => armPoint(s, y + d * (t - 0.5) * 0.026, s * 1.55 + (t - 0.5) * 0.9, 0.0098)), () => 0.0028, { seg: 4, w, up: [0, 1, 0] });
  }
  if (s > 0) { // 왼 윗팔의 물결 문신: 살갗에 붙은 짙은 선
    for (const y0 of [1.262, 1.338])
      b.tube("robeDark", range(120, (t) => armPoint(s, y0 + Math.sin(t * TAU * 9) * 0.0035, t * TAU, 0.0007)), () => 0.0019, { seg: 4, caps: false, w, up: [0, 1, 0] });
    for (let n = 0; n < 6; n++) {
      const a0 = n / 6 * TAU;
      b.tube("robeDark", range(28, (t) => {
        const th = t * TAU * 1.35, r = mix(0.026, 0.006, t);
        return armPoint(s, 1.299 + Math.sin(th) * r, a0 + (Math.cos(th) * r) / 0.052, 0.0009);
      }), () => 0.0022, { seg: 4, w, up: [0, 1, 0] });
    }
  }
  buildHand(b, s, 1); // 오른손은 칼자루, 왼손은 허리에 얹은 주먹
}

// ---------- 허리: 넓은 허리띠 + 가죽 혁대 + 밧줄 타래·갈고리·소라 나팔 ----------
function buildBelt(b, sash) {
  const ring = (y, pad) => range(72, (t) => seam(torsoPoint(PI + t * TAU, y, pad)));
  b.grid("sash", [ring(0.985, 0.018), ring(0.998, 0.031), ring(1.045, 0.034), ring(1.105, 0.033), ring(1.15, 0.03), ring(1.165, 0.018)],
    { w: bodyWeights, ref: center, color: (p, j, i) => 0.92 + Math.sin(p[1] * 210 + i * 0.21) * 0.09 });
  b.grid("leatherDark", [ring(1.043, 0.036), ring(1.052, 0.043), ring(1.086, 0.043), ring(1.095, 0.036)], { w: bodyWeights, ref: center });
  const buckle = torsoPoint(0, 1.069, 0.046);
  b.ellipsoid("gold", buckle, [0.034, 0.03, 0.012], { w: bodyWeights, seg: 18 });
  b.ellipsoid("jade", [buckle[0], buckle[1], buckle[2] + 0.01], [0.015, 0.014, 0.007], { w: bodyWeights, seg: 12 });
  // 매듭과 늘어진 두 자락
  const k = torsoPoint(-0.42, 1.03, 0.046);
  b.ellipsoid("sash", k, [0.032, 0.028, 0.02], { w: bodyWeights, seg: 14 });
  for (const [dx, end] of [[-0.035, 0.68], [0.032, 0.74]]) {
    const pts = spline([k, [k[0] + dx * 0.7, 0.94, k[2] + 0.04], [k[0] + dx, 0.84, k[2] + 0.075], [k[0] + dx * 1.3, end, k[2] + 0.09]], 8);
    sash.tube("sash", pts, flat(0.027, 0.004, 0.7), { seg: 8, w: () => [["Hips", 1]], up: [1, 0, 0], color: (p, j) => 0.9 + (j % 3) * 0.07 });
    const q = pts[pts.length - 1];
    for (let i = -3; i <= 3; i++)
      sash.tube("inner", [[q[0] + i * 0.0065, q[1] + 0.004, q[2]], [q[0] + i * 0.0085, q[1] - 0.038 - (i & 1) * 0.008, q[2] + 0.002]], () => 0.0026, { seg: 4, w: () => [["Hips", 1]], up: [0, 0, 1] });
  }
  // 오른쪽 허리의 밧줄 타래와 쇠갈고리
  const h = skirtPoint(-1.5, 0.13, true, 0.07);
  for (let i = 0; i < 3; i++) {
    const r = 0.066 - i * 0.004, dx = -i * 0.011;
    rope(b, range(20, (t) => [h[0] + dx, h[1] - 0.012 + Math.cos(t * TAU) * r, h[2] + Math.sin(t * TAU) * r * 0.82]), 0.0085, { w: robeWeights, turns: 22, n: 80, shade: 1 - i * 0.05 });
  }
  rope(b, [torsoPoint(-1.5, 1.07, 0.05), [h[0] - 0.012, h[1] + 0.085, h[2]], [h[0] - 0.015, h[1] + 0.05, h[2]]], 0.007, { w: robeWeights, turns: 7, n: 40 });
  const hook = [h[0] - 0.03, h[1] - 0.09, h[2] + 0.018];
  b.tube("steel", [add(hook, [0, 0.055, 0]), hook], () => 0.0075, { seg: 8, w: robeWeights, up: [1, 0, 0], color: () => 0.55 });
  b.tube("steel", range(16, (t) => add(hook, [0, 0.063 + Math.sin(t * TAU) * 0.012, Math.cos(t * TAU) * 0.012])), () => 0.0036, { seg: 5, caps: false, w: robeWeights, up: [1, 0, 0], color: () => 0.55 });
  for (let n = 0; n < 3; n++) {
    const a = n / 3 * TAU + 0.5, d = [Math.cos(a), 0, Math.sin(a)];
    b.tube("steel", spline([hook, add(hook, add(mul(d, 0.022), [0, -0.022, 0])), add(hook, add(mul(d, 0.044), [0, -0.012, 0])), add(hook, add(mul(d, 0.046), [0, 0.018, 0]))], 7),
      (t) => mix(0.007, 0.0022, t * t), { seg: 7, w: robeWeights, up: [0, 0, 1], color: () => 0.55 });
  }
  // 배를 부르는 소라 나팔
  const c = skirtPoint(0.78, 0.15, true, 0.065);
  const axis = unit([0.35, -0.85, 0.4]), L = 0.15;
  const conch = range(30, (t) => add(c, mul(axis, (t - 0.45) * L)));
  b.tube("inner", conch, (t) => {
    const r = sample([[0, 0.006], [0.18, 0.022], [0.42, 0.044], [0.62, 0.046], [0.82, 0.03], [0.93, 0.024], [1, 0.034]], t)[0];
    return r * (1 + 0.13 * Math.max(0, Math.sin(t * PI * 11)) * (1 - smooth(0.6, 0.75, t)));
  }, { seg: 20, w: robeWeights, up: [1, 0, 0], caps: false, color: (p, j) => 1.04 - 0.24 * Math.max(0, Math.sin(j * 1.9)) });
  b.ellipsoid("sash", add(c, mul(axis, L * 0.5)), [0.023, 0.008, 0.023], { w: robeWeights, seg: 12 });
  b.tube("leatherDark", spline([torsoPoint(0.78, 1.06, 0.046), add(c, [0.004, 0.068, 0.012]), add(c, mul(axis, -0.06))], 8), () => 0.0036, { seg: 5, w: robeWeights, up: [1, 0, 0] });
}

// ---------- 자락: 허벅지 길이의 갈라진 가죽 자락 ----------
function buildFlaps(b) {
  const opt = { w: robeWeights, ref: center };
  const panels = [[0.12, 1.28, 0.36], [TAU - 1.28, TAU - 0.12, 0.36], [1.5, TAU - 1.5, 0.42]];
  for (const [a0, a1, len] of panels) {
    const n = Math.max(16, Math.round((a1 - a0) * 16)), end = (u) => len + 0.012 * tri(u * 5 + 0.3);
    const at = (u, t, lift) => {
      const a = mix(a0, a1, u);
      return seam(skirtPoint(Math.abs(a - PI) < 1e-6 ? PI : a, t * end(u), true, 0.016 + lift));
    };
    b.grid("leather", range(14, (t) => range(n, (u) => at(u, t, 0))), { ...opt, color: (p, j, i) => clamp(0.96 + 0.1 * Math.sin(i * 0.9) + 0.08 * (j / 14), 0.7, 1.14) });
    b.grid("leatherDark", [0.84, 0.88, 0.96, 1].map((t, j) => range(n, (u) => at(u, t, j === 1 || j === 2 ? 0.0075 : 0.003))), { ...opt });
    b.tube("inner", range(n * 2, (u) => at(u, 0.92, 0.009)), () => 0.002, { seg: 4, w: robeWeights, up: [0, 1, 0] });
    for (const u of [0, 1]) b.tube("leatherDark", range(14, (t) => at(u, t, 0.003)), () => 0.0055, { seg: 6, w: robeWeights, up: [1, 0, 0] });
  }
}

// ---------- 다리: 헐렁한 바지 + 행전 + 기름 먹인 가죽 신 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.096;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.088, 0.985, 0], [s * 0.098, 0.82, 0.004], [s * 0.104, 0.66, 0.006], [s * 0.102, 0.51, 0.01], [x, 0.43, 0.006], [x, 0.385, 0.002]], 7);
  const br = (y) => sample([[0.38, 0.062], [0.43, 0.088], [0.49, 0.086], [0.55, 0.074], [0.66, 0.08], [0.85, 0.084], [0.985, 0.074]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 26, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.08 * Math.sin(a * 5 + t * 21) * smooth(0.3, 0.9, t) + 0.04 * Math.sin(a * 11) });
  const calf = spline([[x, 0.405, 0], [x, 0.31, -0.007], [x, 0.2, -0.005], [x, 0.1, -0.004]], 7);
  const cr = (y) => sample([[0.1, 0.04], [0.18, 0.043], [0.28, 0.06], [0.41, 0.064]], y)[0];
  b.tube("robeDark", calf, (t, i) => cr(calf[i][1]), { seg: 22, w, up: [1, 0, 0] });
  for (const dir of [-1, 1]) // 엇갈려 맨 행전 끈
    b.tube("inner", range(110, (t) => {
      const y = mix(0.125, 0.385, t), a = dir * t * TAU * 3.2;
      return [x + Math.cos(a) * (cr(y) + 0.0028), y, Math.sin(a) * (cr(y) + 0.0028) - 0.005];
    }), () => 0.0036, { seg: 5, w, up: [0, 1, 0] });
  for (const y of [0.39, 0.125])
    b.tube("leather", range(28, (t) => [x + Math.cos(t * TAU) * (cr(y) + 0.004), y, Math.sin(t * TAU) * (cr(y) + 0.004) - 0.005]), () => 0.0085, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "leather" });
}

// ---------- 머리: 뒤로 묶은 머리, 두건, 대삿갓, 금귀고리 ----------
const HAIRLINE = [[0, 1.826], [18, 1.834], [36, 1.822], [52, 1.794], [66, 1.746], [74, 1.698], [82, 1.724], [96, 1.748],
  [112, 1.712], [128, 1.652], [150, 1.626], [180, 1.62]];
function buildHair(b, sway) {
  const rnd = random(827), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  b.grid("hair", [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.008 + Math.sin(a * 23 + t * 7) * 0.0022 * Math.min(1, j), false);
  })), { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 10, j / 8], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  const tie = [0, 1.665, -0.122];
  for (let i = 0; i < 78; i++) { // 뒤통수에서 목덜미로 모이는 머리칼
    const a = PI + ((i + 0.5) / 78 * 2 - 1) * 2.2, y0 = mix(Math.max(lineAt(a) + 0.02, 1.74), 1.86, rnd());
    const m = headPoint(mix(a, a < PI ? PI - 0.4 : PI + 0.4, 0.4), mix(y0, tie[1], 0.55), 0.014, false);
    lock("hair", [headPoint(a, y0, 0.006, false), m, add(tie, [Math.sin(a) * 0.014, (rnd() - 0.5) * 0.012, Math.cos(a) * 0.012])],
      tuft(0.0092 + rnd() * 0.0034, 0.0028, 0.2), { steps: 3, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.74 + rnd() * 0.46 });
  }
  b.tube("sash", range(18, (t) => add(tie, [Math.cos(t * TAU) * 0.024, Math.sin(t * TAU) * 0.008, Math.sin(t * TAU) * 0.022])), () => 0.0075, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  for (let i = 0; i < 48; i++) { // 등으로 늘어진 묶음 머리
    const a = rnd() * TAU, r = Math.sqrt(rnd()), d = [Math.cos(a) * r, Math.sin(a) * r];
    const end = 1.42 + rnd() * 0.07;
    lock("hair", [add(tie, [d[0] * 0.016, 0, d[1] * 0.01]), [d[0] * 0.036, 1.6, -0.17 + d[1] * 0.02],
      [d[0] * 0.048 + (rnd() - 0.5) * 0.012, 1.52, -0.178 + d[1] * 0.018], [d[0] * 0.036 + (rnd() - 0.5) * 0.04, end, -0.172 + d[1] * 0.016]],
    tuft(0.0105 + rnd() * 0.0045, 0.004, 0.16), { into: sway, steps: 3, seg: 4, up: [1, 0, 0], color: () => 0.7 + rnd() * 0.52 });
  }
  for (const s of [-1, 1]) // 뺨 옆의 잔머리
    for (let i = 0; i < 8; i++) {
      const a = s * (0.94 + rnd() * 0.22), root = headPoint(a, 1.796 + rnd() * 0.02, 0.008, false), d = (rnd() - 0.5) * 0.01;
      lock("hair", [root, [s * (0.09 + d), 1.75, 0.046 + d], [s * (0.097 + d), 1.69, 0.032 + d], [s * (0.094 + d * 3), 1.645 + rnd() * 0.035, 0.03 + d * 2]],
        tuft(0.0042, 0.0022, 0.2), { steps: 4, seg: 4, up: [0, 0, 1], color: () => (i % 3 === 0 ? 2.2 : 0.76 + rnd() * 0.44) });
    }
  // 이마의 두건
  const ring = (dy, pad) => range(64, (t) => {
    const a = t * TAU - PI, y = 1.79 - (1 - Math.cos(a)) * 0.01;
    return headPoint(a, y + dy, pad, false);
  });
  b.grid("robe", [ring(-0.015, 0.0105), ring(-0.01, 0.013), ring(0.004, 0.0122), ring(0.016, 0.0132), ring(0.022, 0.0105)],
    { w: headW, ref: [0, 1.79, -0.01], color: (p, j, i) => 0.9 + (j % 2) * 0.12 + Math.sin(i * 0.9) * 0.05 });
  // 왼쪽 귀의 금귀고리
  const ear = headPoint(1.62, 1.683, 0.016, false);
  b.tube("gold", range(20, (t) => add(ear, [0.002, -0.014 + Math.cos(t * TAU) * 0.017, Math.sin(t * TAU) * 0.015])), () => 0.0032, { seg: 6, caps: false, w: headW, up: [1, 0, 0] });
}

/** 대삿갓: 앞을 들어 뒤로 젖혀 쓴다. r = 중심축에서의 거리, drop = 아랫면 여부 */
const HAT = { y: 1.842, R: 0.3, H: 0.15, tilt: 0.24, z: -0.006 };
const hatPoint = (a, r, under = 0) => {
  const k = r / HAT.R;
  const rel = HAT.H * (1 - k) * (1 + 0.16 * k) - under, zz = Math.cos(a) * r;
  const c = Math.cos(HAT.tilt), s = Math.sin(HAT.tilt);
  return [Math.sin(a) * r, HAT.y + rel * c + zz * s, HAT.z + zz * c - rel * s];
};
function buildHat(b) {
  const radii = range(18, (t) => Math.max(0.006, t * HAT.R));
  const weave = (j, i) => (0.93 + ((j + i) % 2) * 0.13) * (i % 6 === 0 ? 0.72 : 1) * (j % 5 === 4 ? 0.76 : 1);
  b.grid("bamboo", radii.map((r) => range(72, (u) => hatPoint(u * TAU + PI, r))), { w: headW, ref: () => [0, 1.6, 0], color: (p, j, i) => weave(j, i), flat: true });
  b.grid("bamboo", radii.filter((r, j) => j % 2 === 0).map((r) => range(48, (u) => hatPoint(u * TAU + PI, r, 0.012))), { w: headW, ref: () => [0, 2.4, 0], color: (p, j, i) => (i % 2 ? 0.52 : 0.36) * (j % 3 === 2 ? 0.8 : 1), flat: true });
  b.tube("leatherDark", range(72, (t) => hatPoint(t * TAU, HAT.R, 0.006)), () => 0.0105, { seg: 7, caps: false, w: headW, up: [0, 1, 0] });
  for (const r of [0.075, 0.19]) b.tube("wood", range(56, (t) => hatPoint(t * TAU, r, -0.0025)), () => 0.0042, { seg: 5, caps: false, w: headW, up: [0, 1, 0] });
  const top = hatPoint(0, 0);
  b.ellipsoid("leather", [top[0], top[1] + 0.002, top[2]], [0.03, 0.022, 0.03], { w: headW, seg: 14 });
  b.ellipsoid("jade", [top[0], top[1] + 0.028, top[2] - 0.004], [0.013, 0.015, 0.013], { w: headW, seg: 10 });
  for (const s of [-1, 1]) { // 턱끈
    const from = hatPoint(s * 1.36, 0.125, 0.008);
    b.tube("leatherDark", spline([from, [s * 0.1, 1.73, 0.03], [s * 0.08, 1.645, 0.06], [s * 0.032, 1.586, 0.076], [0, 1.576, 0.08]], 8), () => 0.0022, { seg: 5, w: headW, up: [0, 0, 1] });
  }
  b.ellipsoid("jade", [0, 1.573, 0.083], [0.0072, 0.0072, 0.006], { w: headW, seg: 10 });
}

/** 굵고 치켜 올라간 눈썹 */
function buildBrows(lock) {
  const rnd = random(131);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 60; i++) {
      const k = (i % 20) / 19, row = Math.floor(i / 20), x = mix(0.01, 0.052, k) + (rnd() - 0.5) * 0.002;
      const y = 1.737 + k * 0.007 + (row - 1) * 0.0021 * (1 - k * 0.5) + (rnd() - 0.5) * 0.0016;
      lock("hair", [on(x, y - 0.0014, 0.001), on(x + 0.005, y + 0.0011, 0.0036), on(x + 0.0115, y + 0.0024, 0.004)],
        tuft(0.0018, 0.0012), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.36 });
    }
  }
}

/** 턱을 덮은 짧은 수염과 늘어진 콧수염. 턱끝에는 희끗한 가닥이 섞인다 */
const beardTop = (a) => sample([[0, 1.636], [0.35, 1.64], [0.62, 1.65], [0.9, 1.664], [1.12, 1.688], [1.34, 1.72]], Math.abs(a))[0];
const beardLow = (a) => sample([[0, 1.604], [0.5, 1.608], [0.9, 1.622], [1.12, 1.646], [1.34, 1.69]], Math.abs(a))[0];
function buildBeard(b, lock) {
  const rnd = random(911);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  b.grid("hair", range(10, (v) => range(52, (t) => {
    const a = (t * 2 - 1) * 1.32;
    return headPoint(a, mix(beardTop(a), beardLow(a), v), 0.0016 + Math.sin(v * PI) * 0.0034);
  })), { w: headW, ref: [0, 1.67, 0], color: () => 0.8, uv: (p, j, i) => [i / 6, j / 4] });
  for (let i = 0; i < 240; i++) {
    const a = (rnd() * 2 - 1) * 1.3, v = rnd(), root = headPoint(a, mix(beardTop(a), beardLow(a), v), 0.002);
    const n = [Math.sin(a), 0, Math.cos(a)], len = 0.01 + rnd() * 0.011 + (Math.abs(a) < 0.4 ? 0.026 * v : 0);
    const mid = add(root, add(mul(n, 0.005 + rnd() * 0.003), [(rnd() - 0.5) * 0.005, -len * 0.45, 0]));
    const tip = add(root, add(mul(n, 0.006 + rnd() * 0.005), [(rnd() - 0.5) * 0.01, -len, 0]));
    const grey = (Math.abs(a) < 0.3 && rnd() < 0.3) || rnd() < 0.05;
    lock("hair", [root, mid, tip], tuft(0.0038 + rnd() * 0.0016, 0.0021, 0.15), { steps: 2, seg: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => (grey ? 2.8 : 0.72 + rnd() * 0.52) });
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 26; i++) {
      const k = i / 25, x = 0.001 + k * 0.022, y = 1.668 - k * k * 0.004 + (rnd() - 0.5) * 0.002;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.01, y - 0.004, 0.0066), on(s, x + 0.019 + rnd() * 0.004, y - 0.024 - k * 0.012, 0.0062)],
        tuft(0.0034, 0.0022, 0.18), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.78 + rnd() * 0.44 });
    }
}

// ---------- 물결날 대도(오른손): 자루 끝에 붉은 술. +y 가 칼등(어깨에 얹힘), -y 가 날 ----------
const GRIP = [-0.27, 0.822, 0.012], BUTT = 0.13, GUARD = 0.085, SHIFT = 0.014;
// [길이 k, 날 y, 등 y]
const BLADE = [[0.108, -0.028, 0.022], [0.2, -0.042, 0.022], [0.34, -0.052, 0.023], [0.5, -0.066, 0.024], [0.64, -0.086, 0.025],
  [0.74, -0.092, 0.024], [0.8, -0.072, 0.012], [0.85, -0.035, -0.002], [0.885, -0.012, -0.01]];
function buildSaber(prop, tassel) {
  const w = () => [["RightHand", 1]], at = (y, x, k) => add(GRIP, [x, y, k]), up = [1, 0, 0];
  const R = 0.0165;
  prop.tube("leatherDark", range(16, (t) => at(0, 0, mix(-BUTT, GUARD, t))), () => R, { seg: 12, w, up });
  prop.tube("sash", range(80, (t) => { const k = mix(-0.112, 0.07, t), q = t * TAU * 12; return at(Math.sin(q) * (R + 0.0014), Math.cos(q) * (R + 0.0014), k); }), () => 0.0042, { seg: 5, w, up: [0, 0, 1] });
  prop.tube("gold", [at(0, 0, -BUTT - 0.026), at(0, 0, -BUTT - 0.008), at(0, 0, -BUTT + 0.012)], (t, i) => [R * 0.5, R + 0.008, R + 0.003][i], { seg: 14, w, up });
  prop.tube("gold", range(18, (t) => at(Math.cos(t * TAU) * 0.019, 0, -BUTT - 0.04 + Math.sin(t * TAU) * 0.019)), () => 0.0042, { seg: 6, caps: false, w, up });
  prop.tube("gold", [at(0, 0, GUARD - 0.006), at(0, 0, GUARD + 0.012), at(0, 0, GUARD + 0.028)], (t, i) => [[0.016, 0.022], [0.019, 0.046], [0.012, 0.026]][i], { seg: 18, w, up });
  const ks = range(48, (t) => mix(BLADE[0][0], BLADE[BLADE.length - 1][0], t));
  // 칼등은 물결처럼 굽이친다
  const edges = (k) => { const [e, s] = sample(BLADE, k); return [e, s + 0.0075 * Math.sin(k * 44) * smooth(0.18, 0.3, k) * (1 - smooth(0.66, 0.74, k))]; };
  const across = [0, 0.16, 0.34, 0.56, 0.8, 1];
  for (const side of [-1, 1]) {
    prop.grid("steel", ks.map((k) => {
      const [e, s] = edges(k);
      return across.map((t) => at(mix(e, s, t), side * (t < 0.2 ? 0.0004 + t * 0.026 : mix(0.0056, 0.0068, t)) * (k > 0.83 ? 0.4 : 1), k));
    }), { w, ref: (m) => [GRIP[0], m[1], m[2]], color: (p, j, i) => (i < 2 ? 0.9 : i === 2 ? 0.6 : 0.36), flat: true });
    // 날 옆면의 물결 상감
    for (const [d, phase] of [[0.46, 0], [0.7, 1.7]])
      prop.tube("gold", range(60, (t) => {
        const k = mix(0.17, 0.72, t), [e, s] = sample(BLADE, k);
        return at(mix(e, s, d) + 0.0062 * Math.sin(k * 62 + phase), side * 0.0078, k);
      }), () => 0.0017, { seg: 4, w, up: [1, 0, 0] });
  }
  // 술: 자루 끝 고리에 매단다
  const t = () => [["tas0", 1]], p = add(at(0, 0, -BUTT - 0.052), [-SHIFT, 0, 0]);
  tassel.ellipsoid("jade", p, [0.012, 0.012, 0.012], { w: t, seg: 10 });
  for (let i = 0; i < 14; i++) {
    const q = i / 14 * TAU, dir = [Math.cos(q), 0, Math.sin(q)];
    tassel.tube("sash", spline([p, add(p, add(mul(dir, 0.012), [0, -0.04, 0])), add(p, add(mul(dir, 0.013), [0, -0.12 - (i % 3) * 0.012, 0]))], 5),
      () => 0.0034, { seg: 4, w: t, up: [1, 0, 0], color: () => 0.85 + (i % 3) * 0.12 });
  }
}

/** 뱃일로 다져진 다부진 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 1.02], [1.12, 1.01], [1.24, 1.05], [1.34, 1.09], [1.45, 1.1], [1.57, 1.05]];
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
  const sway = { hair: make(), sash: make() };
  buildTorso(body); buildPauldron(body); buildBelt(body, sway.sash); buildFlaps(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair); buildHat(body);
  buildBrows(makeLock(body)); buildBeard(body, makeLock(body));
  buildSaber(prop, tassel);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])), sway_tassel: tassel };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.8, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-surochae.mjs", palette });
