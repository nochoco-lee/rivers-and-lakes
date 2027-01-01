// tools/models/hero-diancang.mjs — 점창파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_diancang_master_skinned.gltf
//   사용법: node tools/models/hero-diancang.mjs
// 온화한 검선(홍락갑, 60세 · 어검수): 높이 묶은 반백 머리와 말총, 말액, 짧게 다듬은 수염,
// 창산의 하늘빛 장포 위에 대리 쪽빛 홀치기염 반비, 가죽 완갑. 검결(劍指)을 맺으면 어깨 곁에 검이 떠 있다.
import { add, sub, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.diancang_sect_master;

// ---------- 몸통: 하늘빛 장포 + 앞이 트인 쪽빛 반비 ----------
const openAt = (y) => mix(0.46, 0.36, smooth(1.05, 1.35, y)) + smooth(1.43, 1.56, y) * 0.28;
const torsoShade = (p) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(1 + foldTorso(a, p[1]) * 32 - 0.16 * Math.exp(-(((p[1] - 1.12) / 0.025) ** 2)), 0.7, 1.08);
};
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: torsoShade });
  const coatYs = range(36, (t) => mix(1.05, 1.566, t));
  b.grid("robeDark", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.017 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, color: torsoShade });
  for (const s of [-1, 1])
    b.grid("trim", coatYs.map((y) => [0, 0.07, 0.14, 0.2].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.023 + (k > 0.02 && k < 0.18 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b); // 흰 교령
  band("inner", [[-0.056, 1.572], [-0.034, 1.49], [-0.004, 1.42], [0.032, 1.34], [0.064, 1.26]], 0.024, 0.009);
  band("inner", [[0.056, 1.572], [0.038, 1.5], [0.008, 1.43], [-0.03, 1.35], [-0.068, 1.26]], 0.024, 0.012);
  // 등의 창산 비검 문장 (range 는 0..1 을 넘긴다)
  b.grid("emblem", range(22, (v) => range(22, (u) => {
    const a = PI - 0.64 + u * 1.28, y = mix(1.43, 1.15, v);
    return torsoPoint(a, y, 0.03 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 22, 1 - j / 22] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.1, 0.095], { w: hipsW });
}

// ---------- 허리: 넓은 가죽띠(은 과판) + 붉은 끈 ----------
const KNOT_A = -0.34;
function buildBelt(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("leather", [ring(1.032, 0.02), ring(1.042, 0.033), ring(1.108, 0.034), ring(1.118, 0.02)], { w: bodyWeights });
  for (const y of [1.044, 1.106]) b.tube("steel", ring(y, 0.036), () => 0.0028, { seg: 6, caps: false, w: bodyWeights, up: [0, 1, 0] });
  for (let i = -5; i <= 5; i++) { // 은 과판
    const a = i * 0.56;
    if (i === 0) continue;
    b.grid("steel", [1.061, 1.075, 1.089].map((y, j) => [-0.075, 0, 0.075].map((k, c) => torsoPoint(a + k, y, j === 1 && c === 1 ? 0.043 : 0.0362))),
      { w: bodyWeights, ref: center });
  }
  const buckle = torsoPoint(0, 1.075, 0.04);
  b.ellipsoid("steel", buckle, [0.031, 0.034, 0.008], { w: bodyWeights, seg: 18 });
  b.ellipsoid("jade", [buckle[0], buckle[1], buckle[2] + 0.006], [0.015, 0.017, 0.005], { w: bodyWeights, seg: 14 });
  b.tube("sash", ring(1.076, 0.047).filter((p, i) => Math.abs(i - 28) > 3), () => 0.0042, { seg: 6, w: bodyWeights, up: [0, 1, 0] });
  const k = torsoPoint(KNOT_A, 1.072, 0.052);
  b.ellipsoid("sash", k, [0.017, 0.016, 0.011], { w: bodyWeights, seg: 12 });
  for (const [dx, end] of [[-0.06, 0.4], [0.05, 0.33]]) { // 늘어진 끈 + 은구슬 + 술
    const pts = spline([k, ...[0.08, 0.18, end].map((t) => skirtPoint(KNOT_A + dx * t * 3, t, true, 0.024))], 6);
    b.tube("sash", pts, () => 0.0045, { seg: 7, w: robeWeights, up: [1, 0, 0] });
    const q = pts[pts.length - 1];
    b.ellipsoid("steel", q, [0.011, 0.014, 0.011], { w: robeWeights, seg: 10 });
    for (let i = -3; i <= 3; i++)
      b.tube("sash", [[q[0] + i * 0.002, q[1] - 0.012, q[2]], [q[0] + i * 0.0052, q[1] - 0.085, q[2] + 0.005 + (i % 2) * 0.004]], () => 0.0026, { seg: 4, w: robeWeights, up: [0, 0, 1] });
  }
}

// ---------- 자락: 장포(발목 위) + 반비의 짧은 자락(홀치기 꽃) ----------
const GOWN_END = 0.86, COAT_END = 0.47, OPEN = 0.6;
const pleats = (p) => {
  const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  return clamp(0.96 + t * (0.13 * Math.sin(a * 12 + 0.4) + 0.05 * Math.sin(a * 23)), 0.74, 1.08) * (1 - 0.18 * Math.exp(-t * 16));
};
/** 홀치기염 꽃: 가운데 점 하나와 꽃잎 여섯. at(a, t) 가 주는 곡면을 따라 붙는다 */
function tieDye(b, at, a, t, opt) {
  const disc = (ca, ct, r) => {
    const mid = at(ca, ct);
    b.grid("inner", [range(6, () => mid), range(6, (u) => at(ca + Math.cos(u * TAU) * r / 0.21, ct + Math.sin(u * TAU) * r / 0.9))], opt);
  };
  disc(a, t, 0.007);
  for (let i = 0; i < 6; i++) disc(a + Math.cos(i * TAU / 6) * 0.018 / 0.21, t + Math.sin(i * TAU / 6) * 0.018 / 0.9, 0.0058);
}
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const sheet = (mat, ts, cols, a0, a1, end, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => {
      const a = mix(a0, a1, u);
      // 장포: 앞뒤로 걷는 다리가 지나갈 여유를 준다. 뒤는 반비 밑에서는 안으로, 그 아래에서 벌어진다
      const back = Math.max(0, -Math.cos(a));
      const room = coat ? 0 : (0.02 * Math.max(0, Math.cos(a)) - 0.012 * back) * smooth(0.15, 0.6, t) + 0.062 * back * smooth(0.52, 0.86, t);
      const q = skirtPoint(a, t * end, coat, (extra.lift ?? 0) + room);
      // 뒤 한가운데 이음매는 x 를 정확히 0 으로: 아니면 양쪽 가중치가 달라져 걸을 때 틈이 벌어진다
      if (Math.abs(q[0]) < 1e-6) q[0] = 0;
      return q;
    })), { ...opt, ...extra });
  sheet("robe", range(20, (t) => t), 72, -PI, PI, GOWN_END, false, { color: pleats });
  sheet("trim", [0.92, 0.95, 0.975, 0.998], 72, -PI, PI, GOWN_END, false, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.003 });
  sheet("inner", [0.995, 1.012], 72, -PI, PI, GOWN_END, false, {});
  sheet("robeDark", range(12, (t) => t), 64, OPEN, TAU - OPEN, COAT_END, true, { color: pleats });
  sheet("trim", [0.9, 0.935, 0.965, 0.998], 64, OPEN, TAU - OPEN, COAT_END, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[OPEN, 1], [TAU - OPEN, -1]])
    b.grid("trim", range(16, (t) => [0, 0.045, 0.09, 0.13].map((k) => {
      const q = skirtPoint(a + dir * k, t * COAT_END * 0.99, true);
      return [q[0] * 1.014, q[1], q[2] * 1.014];
    })), { ...opt, uv: (p, j, i) => [j / 3, i / 3] });
  const APRON = 0.64;
  const apron = (half, lift) => (t, k) => skirtPoint(k * half * mix(1, 1.2, t), t * APRON, true, lift + 0.012 * Math.sin(t * PI * 0.5));
  const cols = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1];
  b.grid("robeDark", range(16, (t) => cols.map((k) => apron(0.3, 0)(t, k))), { ...opt, color: pleats });
  for (const s of [-1, 1])
    b.grid("trim", range(16, (t) => [0.76, 0.88, 1].map((k) => apron(0.3, 0.0035)(t, s * k))), { ...opt, uv: (p, j, i) => [j / 3, i / 2] });
  b.grid("trim", [0.93, 0.965, 1].map((t) => cols.map((k) => apron(0.3, 0.004)(t, k))), { ...opt, uv: (p, j, i) => [i / 2, j / 2] });
  const onApron = (a, t) => skirtPoint(a, t, true, 0.019);
  tieDye(b, onApron, 0, 0.5, opt); tieDye(b, onApron, 0, 0.4, opt);
  const on = (a, t) => skirtPoint(a, t, true, 0.005);
  for (let i = 0; i < 11; i++) { // 자락 밑동을 두른 꽃무늬
    const a = mix(OPEN + 0.34, TAU - OPEN - 0.34, i / 10);
    tieDye(b, on, a, i % 2 ? 0.32 : 0.355, opt);
  }
}

// ---------- 팔: 반비의 반소매 + 좁은 속소매 + 가죽 완갑 ----------
const HALF = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.04, 0.044], [1.455, 0.192, 0.045, 0.049, 0.055], [1.4, 0.22, 0.051, 0.054, 0.062],
  [1.32, 0.237, 0.054, 0.056, 0.064], [1.24, 0.251, 0.058, 0.059, 0.068], [1.19, 0.258, 0.061, 0.06, 0.07],
];
const UNDER = [
  [1.36, 0.233, 0.04, 0.042, 0.046], [1.24, 0.25, 0.043, 0.045, 0.049], [1.15, 0.262, 0.042, 0.043, 0.048],
  [1.08, 0.267, 0.038, 0.039, 0.042], [1.0, 0.272, 0.033, 0.034, 0.036], [0.93, 0.277, 0.028, 0.03, 0.03],
];
function buildArm(b, s) {
  const w = armWeights(s), half = sleeveShape(s, HALF), under = sleeveShape(s, UNDER);
  const shade = (p) => clamp(1 + Math.sin(p[1] * 105 + p[2] * 45) * 0.11 * Math.exp(-(((p[1] - 1.15) / 0.09) ** 2)), 0.74, 1.08);
  b.grid("robeDark", [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.28, 1.24, 1.19].map((y) => half.ringAt(y)), { w, ref: half.ref, color: shade });
  b.grid("trim", [1.235, 1.22, 1.205, 1.19].map((y) => half.ringAt(y, 0.0035)), { w, ref: half.ref, uv: (p, j, i) => [i / 5, j / 3] });
  b.grid("robeDark", [half.ringAt(1.191, -0.002), half.ringAt(1.215, -0.02)], { w, ref: half.ref, color: () => 0.62 });
  b.grid("robe", [1.3, 1.26, 1.22, 1.185, 1.15, 1.115, 1.08, 1.045, 1.01, 0.97, 0.93].map((y) => under.ringAt(y)), { w, ref: under.ref, color: shade });
  b.grid("leather", [1.095, 1.06, 1.025, 0.99, 0.955].map((y) => under.ringAt(y, 0.007)), { w, ref: under.ref });
  for (const y of [1.095, 1.075, 0.975, 0.955])
    b.tube("steel", under.ringAt(y, 0.0085), () => 0.0028, { seg: 6, caps: false, w, up: [0, 1, 0] });
  b.grid("inner", [0.948, 0.938, 0.927].map((y) => under.ringAt(y, 0.0025)), { w, ref: under.ref });
  if (s < 0) buildSwordHand(b, s); // 오른손은 검결
  else buildHand(b, s, 0.5);
}

/** 검결(劍指): 검지와 중지를 모아 곧게 펴고, 약지·소지를 접어 엄지로 누른다 */
function buildSwordHand(b, s) {
  const fore = (s > 0 ? "Left" : "Right") + "ForeArm", wrist = (s > 0 ? "Left" : "Right") + "Hand";
  const hx = s * 0.28;
  const hw = (p) => { const h = smooth(0.915, 0.875, p[1]); return [[fore, 1 - h], [wrist, h]]; };
  b.tube("hand", [[hx, 0.91, 0.008], [hx, 0.882, 0.01], [hx + s * 0.003, 0.853, 0.012], [hx + s * 0.002, 0.828, 0.012]],
    (t) => [mix(0.022, 0.017, t), mix(0.027, 0.039, Math.sin(t * PI * 0.65))], { seg: 16, up: [1, 0, 0], w: hw });
  for (let f = 0; f < 4; f++) {
    const straight = f < 2, z = [0.033, 0.0155, -0.002, -0.018][f];
    const pts = straight
      ? [[hx + s * 0.004, 0.838, z], [hx + s * 0.005, 0.8, z], [hx + s * 0.003, 0.768, z], [hx + s * 0.001, 0.74 + f * -0.004, z]]
      : [[hx + s * 0.004, 0.838, z], [hx + s * 0.004, 0.805, z], [hx - s * 0.022, 0.801, z], [hx - s * 0.026, 0.828, z]];
    b.tube("hand", spline(pts, 5), (t) => mix(0.0098, 0.0068, t) * (1 + 0.09 * Math.max(0, Math.sin(t * PI * 3))), { seg: 10, up: [0, 0, 1], w: hw });
  }
  b.tube("hand", spline([[hx - s * 0.008, 0.885, 0.03], [hx - s * 0.024, 0.852, 0.038], [hx - s * 0.032, 0.826, 0.022], [hx - s * 0.03, 0.815, 0.002]], 5),
    (t) => mix(0.0145, 0.0078, t), { seg: 10, up: [0, 0, 1], w: hw });
}

// ---------- 다리: 바지 + 장화 ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.092;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = spline([[s * 0.086, 0.985, 0], [s * 0.094, 0.82, 0.004], [s * 0.096, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.075, -0.004]], 7);
  const br = (y) => sample([[0.075, 0.04], [0.16, 0.043], [0.3, 0.056], [0.42, 0.06], [0.52, 0.06], [0.66, 0.068], [0.85, 0.076], [0.985, 0.07]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 20, w, up: [1, 0, 0] });
  const boot = spline([[x, 0.37, 0], [x, 0.22, -0.004], [x, 0.085, -0.004]], 8);
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]) + 0.01, { seg: 22, caps: false, w, up: [1, 0, 0] });
  b.tube("inner", range(24, (t) => [x + Math.cos(t * TAU) * (br(0.22) + 0.012), 0.22, Math.sin(t * TAU) * (br(0.22) + 0.012) - 0.002]),
    () => 0.0045, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "inner" });
}

// ---------- 머리: 빗어 올린 높은 상투와 말총, 은관·비녀, 말액 ----------
const HAIRLINE = [[0, 1.834], [18, 1.838], [36, 1.83], [52, 1.8], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.66], [150, 1.636], [180, 1.628]];
const KNOT = [0, 1.892, -0.048];
function buildHair(b, sway) {
  const rnd = random(419), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.006 + Math.sin(a * 43 + t * 3) * 0.0011 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 76; i++) { // 이마와 옆에서 상투로 빗어 올린 결
    const a = (i + 0.5) / 76 * TAU - PI, y0 = lineAt(a) + 0.004, aa = Math.abs(a);
    const mid = headPoint(a * (aa < 2.4 ? 1.22 : 1), mix(y0, 1.872, 0.58), 0.011, false);
    const end = [Math.sin(a) * 0.02, KNOT[1] - 0.016, KNOT[2] + Math.cos(a) * 0.02];
    lock("hair", [headPoint(a, y0, 0.002, false), mid, end], tuft(0.0068, 0.0026, 0.35), { steps: 4, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.76 + rnd() * 0.42 });
  }
  b.ellipsoid("hair", KNOT, [0.028, 0.027, 0.028], { w: headW, seg: 18, color: () => 0.82 });
  for (let i = 0; i < 16; i++) { // 상투를 감아 돌린 타래
    const h = (i / 15 - 0.5) * 0.04, r = Math.sqrt(Math.max(0.1, 1 - (h / 0.03) ** 2)) * 0.029, a0 = rnd() * TAU;
    lock("hair", range(5, (t) => [KNOT[0] + Math.cos(a0 + t * 4.2) * r, KNOT[1] + h + t * 0.006, KNOT[2] + Math.sin(a0 + t * 4.2) * r]),
      tuft(0.0052, 0.0024, 0.25), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.74 + rnd() * 0.5 });
  }
  for (let i = 0; i < 66; i++) { // 상투에서 등으로 흘러내리는 말총
    const u = rnd() * 2 - 1, v = rnd(), au = Math.abs(u);
    const end = 1.47 + v * 0.1 + au * 0.03;
    lock("hair", [[u * 0.016, KNOT[1] - 0.004 + v * 0.012, KNOT[2] - 0.022], [u * 0.032, 1.902 + v * 0.018, -0.112],
      [u * 0.05, 1.8, -0.158 - v * 0.016], [u * 0.058, mix(1.8, end, 0.6), -0.17 - v * 0.02], [u * 0.04 + (rnd() - 0.5) * 0.016, end, -0.158 - v * 0.018]],
      tuft(0.0092 + rnd() * 0.004, 0.0036, 0.16), { into: sway, steps: 4, seg: 5, up: [1, 0, 0], color: () => 0.74 + rnd() * 0.48 });
  }
  for (const s of [-1, 1]) // 관자놀이의 두 가닥 귀밑머리
    for (let i = 0; i < 9; i++) {
      const d = (rnd() - 0.5) * 0.006, root = headPoint(s * (0.84 + i * 0.022), lineAt(0.8) + 0.006, 0.002, false);
      lock("hair", [root, [s * (0.078 + d), 1.77, 0.058 + d], [s * (0.082 + d), 1.715, 0.052 + d], [s * (0.08 + d * 2), 1.662 - (i % 3) * 0.012, 0.058 + d]],
        tuft(0.0044, 0.0022, 0.2), { steps: 4, seg: 4, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.4 });
    }
}

/** 은 속발관 + 가로지른 비녀 + 이마의 말액(옥 장식)과 뒤로 늘어진 두 가닥 */
function buildCrown(b, ribbon) {
  const [kx, ky, kz] = KNOT;
  const band = (y, r) => range(40, (t) => [kx + Math.cos(t * TAU) * r, y, kz + Math.sin(t * TAU) * r]);
  b.grid("steel", [band(ky - 0.026, 0.028), band(ky - 0.012, 0.0325), band(ky - 0.004, 0.031)], { w: headW, ref: KNOT });
  b.tube("gold", band(ky - 0.026, 0.029), () => 0.0026, { seg: 6, caps: false, w: headW, up: [0, 1, 0] });
  const crest = (u, h, r) => { // 앞을 감싸는 세 봉우리(창산) 모양 판
    const q = u * 1.15, top = 0.006 + 0.016 * Math.exp(-((u / 0.24) ** 2)) + 0.009 * Math.exp(-(((Math.abs(u) - 0.66) / 0.19) ** 2));
    return [kx + Math.sin(q) * r, ky - 0.012 + top * h, kz + Math.cos(q) * r];
  };
  b.grid("steel", [0, 0.5, 1].map((h) => range(40, (t) => crest(t * 2 - 1, h, 0.0335 + h * 0.002))), { w: headW, ref: KNOT });
  b.tube("gold", range(40, (t) => crest(t * 2 - 1, 1, 0.036)), () => 0.0019, { seg: 6, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [kx, ky - 0.012, kz + 0.034], [0.008, 0.01, 0.004], { w: headW, seg: 12 });
  b.tube("steel", [[-0.07, ky + 0.008, kz], [0.064, ky + 0.002, kz]], (t) => 0.0034 * (1 - t * 0.4), { seg: 8, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [-0.075, ky + 0.0085, kz], [0.011, 0.008, 0.008], { w: headW, seg: 12 });

  const ring = (dy, pad) => range(64, (t) => {
    const a = t * TAU - PI, y = 1.79 - (1 - Math.cos(a)) * 0.012;
    return headPoint(a, y + dy, pad, false);
  });
  b.grid("robeDark", [ring(-0.0095, 0.012), ring(-0.005, 0.0145), ring(0.005, 0.0145), ring(0.0095, 0.012)], { w: headW, ref: [0, 1.79, -0.01] });
  for (const dy of [-0.0085, 0.0085]) b.tube("steel", ring(dy, 0.0152), () => 0.0015, { seg: 5, caps: false, w: headW, up: [0, 1, 0] });
  const front = headPoint(0, 1.79, 0.017, false);
  b.ellipsoid("steel", front, [0.014, 0.012, 0.005], { w: headW, seg: 14 });
  b.ellipsoid("jade", [front[0], front[1], front[2] + 0.004], [0.008, 0.007, 0.004], { w: headW, seg: 12 });
  for (const s of [-1, 1]) {
    const pts = spline([headPoint(s * 3.0, 1.766, 0.016, false), [s * 0.05, 1.72, -0.176], [s * 0.084, 1.63, -0.19], [s * 0.098, 1.53, -0.186]], 8);
    ribbon.tube("robeDark", pts, flat(0.011, 0.0024, 0.35), { seg: 8, w: () => [["Head", 1]], up: [1, 0, 0] });
  }
}

/** 곧게 뻗다 끝이 치켜 올라간 검미 */
function buildBrows(lock) {
  const rnd = random(53);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 34; i++) {
      const k = (i % 17) / 16, row = i < 17 ? 0 : 1, x = mix(0.01, 0.054, k) + (rnd() - 0.5) * 0.002;
      const y = 1.7388 + k * 0.0062 + row * 0.0022 + (rnd() - 0.5) * 0.0014;
      lock("hair", [on(x, y - 0.0008, 0.001), on(x + 0.006, y + 0.0012, 0.0033), on(x + 0.013, y + 0.002 - k * 0.001, 0.0038)],
        tuft(0.0019, 0.0012), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.62 + rnd() * 0.3 });
    }
  }
}

/** 짧게 다듬은 수염: 콧수염과 턱의 염소수염 */
function buildBeard(b, lock) {
  const rnd = random(523);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  for (const s of [-1, 1])
    for (let i = 0; i < 18; i++) {
      const k = i / 17, x = 0.001 + k * 0.019, y = 1.667 - k * k * 0.004 + (rnd() - 0.5) * 0.0014;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.008, y - 0.003, 0.0052), on(s, x + 0.015 + rnd() * 0.003, y - 0.015 - k * 0.008, 0.004)],
        tuft(0.0027, 0.0018, 0.18), { steps: 3, seg: 4, up: [0, 0, 1], color: () => 0.8 + rnd() * 0.36 });
    }
  const rows = range(8, (v) => range(28, (t) => { // 턱 끝 속살
    const u = t * 2 - 1, a = u * 0.5;
    return headPoint(a, mix(1.632 + u * u * 0.01, 1.603 + u * u * 0.01, v), 0.0012 + Math.sin(v * PI * 0.8) * 0.005 * (1 - Math.abs(u) * 0.6));
  }));
  b.grid("hair", rows, { w: headW, ref: [0, 1.66, 0], color: () => 0.76 });
  b.tube("hair", spline([[0, 1.612, faceZ(0, 1.612, -0.004)], [0, 1.588, 0.121], [0, 1.568, 0.12]], 5),
    (t) => [0.012 * (1 - t * 0.92), 0.006 * (1 - t * 0.85)], { seg: 12, w: headW, up: [1, 0, 0], color: () => 0.76 });
  for (let i = 0; i < 96; i++) {
    const u = rnd() * 2 - 1, v = rnd(), au = Math.abs(u);
    const root = headPoint(u * 0.44, mix(1.634, 1.604, v), 0.0015);
    const end = 1.538 + au * au * 0.045 + rnd() * 0.04;
    lock("hair", [root, [root[0] * 0.96, root[1] - 0.022, root[2] + 0.01], [root[0] * 0.5 + (rnd() - 0.5) * 0.018, end, 0.119 - au * 0.01 + rnd() * 0.006]],
      tuft(0.003 + rnd() * 0.0016, 0.0017, 0.2), { steps: 3, seg: 5, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.46 });
  }
}

// ---------- 어검: 오른 어깨 곁에 칼끝을 아래로 하고 떠 있는 검 ----------
const FLY_P = [-0.4, 1.75, -0.09], FLY_T = [-0.47, 0.84, -0.1];
function buildFlyingSword(g) {
  const w = () => [["fly0", 1]];
  const len = Math.hypot(...sub(FLY_T, FLY_P)), dir = unit(sub(FLY_T, FLY_P));
  const at = (k, dx = 0, dz = 0) => add(add(FLY_P, mul(dir, k)), [dx, 0, dz]);
  g.ellipsoid("steel", at(0.012), [0.017, 0.015, 0.013], { w, seg: 14 });
  g.ellipsoid("gold", at(0.028), [0.015, 0.006, 0.012], { w, seg: 12 });
  g.tube("leatherDark", [at(0.03), at(0.175)], () => 0.0125, { seg: 12, w, up: [1, 0, 0] });
  for (let i = 0; i < 6; i++) g.tube("sash", [at(0.042 + i * 0.022), at(0.052 + i * 0.022)], () => 0.0139, { seg: 12, w, up: [1, 0, 0] });
  g.ellipsoid("steel", at(0.19), [0.03, 0.017, 0.017], { w, seg: 16 });
  for (const s of [-1, 1]) // 구름 모양 검격
    g.tube("steel", spline([at(0.188, s * 0.022), at(0.193, s * 0.052), at(0.212, s * 0.064), at(0.228, s * 0.052)], 6),
      (t) => [0.009 * (1 - t * 0.7), 0.008 * (1 - t * 0.6)], { seg: 8, w, up: [0, 0, 1] });
  g.ellipsoid("ice", at(0.19, 0, 0.016), [0.009, 0.01, 0.004], { w, seg: 10 });
  g.ellipsoid("ice", at(0.19, 0, -0.016), [0.009, 0.01, 0.004], { w, seg: 10 });
  const ks = [0.2, 0.34, 0.52, 0.68, 0.8, 0.86, len], widths = [0.025, 0.0235, 0.022, 0.0205, 0.0165, 0.0095, 0.0006];
  g.tube("steel", ks.map((k) => at(k)), (t, i) => [widths[i], 0.0062 * (i === 6 ? 0.1 : 1)], { seg: 4, w, up: [1, 0, 0], flat: true });
  for (const z of [-0.0064, 0.0064]) // 날에 서린 검기
    g.tube("ice", [0.225, 0.4, 0.6, 0.78].map((k) => at(k, 0, z)), (t) => 0.0025 * (1 - t * 0.6), { seg: 5, w, up: [1, 0, 0] });
  for (const [k0, r, a0, span] of [[0.34, 0.075, 0.3, 4.4], [0.54, 0.066, 2.6, 4.2], [0.72, 0.052, 4.9, 4]]) // 날을 휘감는 바람
    g.tube("ice", range(26, (t) => {
      const a = a0 + t * span;
      return at(k0 + t * 0.085, Math.cos(a) * r * (1 - t * 0.25), Math.sin(a) * r * (1 - t * 0.25));
    }), (t) => { const k = Math.sin(t * PI) ** 1.2; return [0.0015 * k, 0.0052 * k]; }, { seg: 6, w, up: [1, 0, 0] });
  // 검수(劍穗): 자루 끝에서 바깥으로 늘어진다
  const knot = at(0.03, -0.028, 0.004);
  g.tube("sash", [at(0.004), at(-0.012, -0.016), knot], () => 0.0028, { seg: 5, w, up: [0, 0, 1] });
  g.ellipsoid("jade", knot, [0.011, 0.012, 0.009], { w, seg: 10 });
  for (let i = -3; i <= 3; i++)
    g.tube("sash", spline([knot, [knot[0] - 0.026 + i * 0.002, knot[1] - 0.06, knot[2] + i * 0.002], [knot[0] - 0.034 + i * 0.0065, knot[1] - 0.17 - (i % 2) * 0.012, knot[2] + i * 0.004]], 4),
      () => 0.0026, { seg: 4, w, up: [0, 0, 1] });
}

/** 곧고 날렵한 검객 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 0.99], [1.12, 0.97], [1.24, 1], [1.34, 1.04], [1.45, 1.06], [1.57, 1.02]];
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
  const body = make(), blink = make(), fly = make();
  const sway = { hair: make(), ribbon: make() };
  buildTorso(body); buildBelt(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair);
  buildCrown(body, sway.ribbon); buildBrows(makeLock(body)); buildBeard(body, makeLock(body));
  shape([body, blink, ...Object.values(sway)]);
  buildFlyingSword(fly);
  return { body, blink, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])), sway_fly: fly };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.5, 0.2], ice: [0x9fe6ff, 0.12, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-diancang.mjs", palette });
