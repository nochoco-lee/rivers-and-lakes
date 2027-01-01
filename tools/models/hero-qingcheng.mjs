// tools/models/hero-qingcheng.mjs — 청성파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_qingcheng_master_skinned.gltf
//   사용법: node tools/models/hero-qingcheng.mjs
// 온화한 노검객(보청, 62세 · 심청검수): 윤건과 늘어진 끈, 세 갈래 긴 수염, 연청록 장삼 위에 짙은 청록 대창의,
// 비단 띠에 옥패, 손때 묻은 목검. 서 있을 때는 한 손으로 수염을 쓴다. 등에는 대나무 문장.
import { add, mul, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.qingcheng_sect_master;

// ---------- 몸통: 연청록 장삼 + 앞이 트인 청록 대창의 ----------
const openAt = (y) => mix(0.5, 0.4, smooth(1.05, 1.35, y)) + smooth(1.43, 1.56, y) * 0.26;
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 32 - 0.18 * Math.exp(-(((p[1] - 1.11) / 0.025) ** 2)), 0.68, 1.08);
  };
  b.grid("inner", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  const coatYs = range(36, (t) => mix(0.985, 1.566, t));
  b.grid("robe", coatYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.018 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1])
    b.grid("trim", coatYs.map((y) => [0, 0.07, 0.14, 0.21].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.024 + (k > 0.02 && k < 0.2 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("trim", [[-0.056, 1.572], [-0.038, 1.49], [-0.01, 1.42], [0.03, 1.34]], 0.026, 0.009);
  band("trim", [[0.056, 1.572], [0.04, 1.495], [0.01, 1.415], [-0.04, 1.32], [-0.08, 1.22]], 0.028, 0.012);
  // 등의 대나무 문장 (range 는 0..1 을 넘긴다)
  b.grid("emblem", range(22, (v) => range(22, (u) => {
    const a = PI - 0.64 + u * 1.28, y = mix(1.43, 1.16, v);
    return torsoPoint(a, y, 0.03 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 22, 1 - j / 22] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.1, 0.095], { w: hipsW });
}

// ---------- 허리: 가는 비단 띠 + 나비매듭 + 늘어진 끈 ----------
const KNOT_A = -0.2;
function buildSash(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.045, 0.019), ring(1.056, 0.03), ring(1.1, 0.031), ring(1.112, 0.019)],
    { w: bodyWeights, color: (p, j, i) => 0.92 + Math.sin(i * 0.8) * 0.06 });
  b.tube("gold", ring(1.078, 0.034), () => 0.0028, { seg: 6, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const k = torsoPoint(KNOT_A, 1.078, 0.044);
  b.ellipsoid("sash", k, [0.02, 0.018, 0.012], { w: bodyWeights, seg: 14 });
  for (const s of [-1, 1]) // 나비 고리
    b.tube("sash", spline([k, [k[0] + s * 0.03, k[1] + 0.018, k[2] + 0.004], [k[0] + s * 0.05, k[1] + 0.002, k[2]], [k[0] + s * 0.028, k[1] - 0.012, k[2] + 0.003], k], 5),
      flat(0.008, 0.003, 0.2), { seg: 8, w: bodyWeights, up: [0, 0, 1] });
  for (const [dx, end] of [[-0.035, 0.46], [0.045, 0.4]]) { // 긴 끈 두 가닥
    const pts = [k, ...[0.08, 0.2, 0.32, end].map((t) => skirtPoint(KNOT_A + dx * t * 3, t, false, 0.034))];
    b.tube("sash", spline(pts, 5), flat(0.013, 0.0032, 0.55), { seg: 8, w: robeWeights, up: [1, 0, 0] });
  }
}

// ---------- 옥패(허리에 매달려 흔들린다) ----------
function buildJade(g) {
  const w = () => [["jade0", 1]];
  const top = torsoPoint(0.5, 1.06, 0.036), x = 0.118, z = 0.168;
  g.tube("sash", [top, [x - 0.006, 0.99, z - 0.01], [x, 0.93, z]], () => 0.003, { seg: 6, w, up: [1, 0, 0] });
  g.tube("jade", range(24, (t) => [x + Math.cos(t * TAU) * 0.027, 0.9 + Math.sin(t * TAU) * 0.027, z]), () => 0.0085, { seg: 8, caps: false, w, up: [0, 0, 1] });
  g.ellipsoid("gold", [x, 0.93, z], [0.009, 0.006, 0.008], { w, seg: 10 });
  g.ellipsoid("gold", [x, 0.866, z], [0.009, 0.007, 0.008], { w, seg: 10 });
  for (let i = -3; i <= 3; i++)
    g.tube("sash", [[x + i * 0.002, 0.862, z], [x + i * 0.0062, 0.775, z + (i % 2) * 0.004]], () => 0.0026, { seg: 4, w, up: [0, 0, 1] });
}

// ---------- 자락: 장삼(정강이) + 대창의 자락 ----------
const GOWN_END = 0.86, COAT_END = 0.8;
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleats = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.96 + t * (0.13 * Math.sin(a * 12 + 0.9) + 0.05 * Math.sin(a * 25)), 0.74, 1.08) * (1 - 0.18 * Math.exp(-t * 16));
  };
  const sheet = (mat, ts, cols, a0, a1, end, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => {
      const a = mix(a0, a1, u);
      // 속 장삼: 앞은 걷는 다리가 지나갈 여유, 뒤는 겉옷을 뚫지 않게 안으로
      const room = coat ? 0 : (0.02 * Math.max(0, Math.cos(a)) - 0.026 * Math.max(0, -Math.cos(a))) * smooth(0.15, 0.6, t);
      return skirtPoint(a, t * end, coat, (extra.lift ?? 0) + room);
    })), { ...opt, ...extra });
  sheet("inner", range(20, (t) => t), 72, -PI, PI, GOWN_END, false, { color: pleats });
  sheet("trim", [0.93, 0.955, 0.975, 0.998], 72, -PI, PI, GOWN_END, false, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.003 });
  const open = 0.54;
  sheet("robe", range(18, (t) => t), 64, open, TAU - open, COAT_END, true, { color: pleats });
  sheet("trim", [0.89, 0.93, 0.96, 0.995], 64, open, TAU - open, COAT_END, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(24, (t) => [0, 0.045, 0.09, 0.13].map((k) => {
      const q = skirtPoint(a + dir * k, t * COAT_END * 0.99, true);
      return [q[0] * 1.012, q[1], q[2] * 1.012];
    })), { ...opt, uv: (p, j, i) => [j / 3, i / 3] });
}

// ---------- 팔: 손목으로 갈수록 넓어지는 큰 소매 + 속 소맷부리 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.04, 0.044], [1.455, 0.194, 0.048, 0.05, 0.056], [1.4, 0.222, 0.054, 0.056, 0.064],
  [1.32, 0.238, 0.056, 0.058, 0.066], [1.22, 0.254, 0.056, 0.058, 0.072], [1.15, 0.262, 0.053, 0.053, 0.078],
  [1.08, 0.266, 0.053, 0.051, 0.084], [1.01, 0.271, 0.055, 0.052, 0.09], [0.955, 0.275, 0.054, 0.051, 0.084], [0.93, 0.277, 0.05, 0.048, 0.074],
];
const CUFF = [[1.0, 0.271, 0.034, 0.036, 0.04], [0.94, 0.276, 0.033, 0.035, 0.037], [0.905, 0.278, 0.029, 0.031, 0.031]];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.185, 1.15, 1.115, 1.08, 1.045, 1.01, 0.982, 0.955, 0.93];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 105 + p[2] * 45) * 0.12 * Math.exp(-(((p[1] - 1.14) / 0.09) ** 2)), 0.74, 1.08);
  b.grid("robe", ys.map((y) => ringAt(y)), { w, ref, color: shade });
  b.grid("trim", [0.972, 0.958, 0.944, 0.93].map((y) => ringAt(y, 0.0035)), { w, ref, uv: (p, j, i) => [i / 5, j / 3] });
  b.grid("robeDark", [ringAt(0.931, -0.002), ringAt(0.945, -0.02)], { w, ref, color: () => 0.7 }); // 소매 안쪽
  const cuff = sleeveShape(s, CUFF);
  b.grid("inner", [1.0, 0.975, 0.95, 0.927, 0.905].map((y) => cuff.ringAt(y)), { w, ref: cuff.ref });
  buildHand(b, s, s > 0 ? 1 : 0.68); // 왼손은 목검을 쥐고, 오른손은 수염을 가볍게 잡는다
}

// ---------- 다리: 바지 + 검은 장화 ----------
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
  b.tube("inner", range(24, (t) => [x + Math.cos(t * TAU) * (br(0.24) + 0.012), 0.24, Math.sin(t * TAU) * (br(0.24) + 0.012) - 0.002]),
    () => 0.0055, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "inner" });
}

// ---------- 머리: 반백 머리를 뒤로 빗어 늘어뜨리고 윤건 ----------
const HAIRLINE = [[0, 1.836], [18, 1.84], [36, 1.832], [52, 1.802], [66, 1.75], [74, 1.698], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.63], [180, 1.622]];
function buildHair(b, sway) {
  const rnd = random(229), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.007 + Math.sin(a * 39 + t * 4) * 0.0012 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 40; i++) { // 옆머리: 관자놀이에서 뒤로 넘긴 결
    const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / 19;
    const a0 = s * mix(0.72, 1.75, k), y0 = lineAt(a0) + 0.006;
    lock("hair", [headPoint(a0, y0, 0.003, false), headPoint(a0 + s * 0.5, mix(y0, 1.79, 0.55), 0.011, false),
      headPoint(s * 2.6, mix(1.8, 1.72, k), 0.012, false), headPoint(s * 2.95, 1.7 - k * 0.04, 0.013, false)],
      tuft(0.007, 0.0026, 0.4), { steps: 3, up: [Math.cos(a0), 0, -Math.sin(a0)], color: () => 0.78 + rnd() * 0.4 });
  }
  for (let i = 0; i < 74; i++) { // 등으로 흘러내리는 긴 머리
    const u = (i + 0.5) / 74 * 2 - 1, a = PI + u * 1.22, au = Math.abs(u);
    const root = headPoint(a, mix(1.8, 1.74, au) - rnd() * 0.04, 0.009, false);
    const end = 1.5 + au * au * 0.07 + rnd() * 0.06, z = -0.162 + au * au * 0.06 - rnd() * 0.012;
    lock("hair", [root, [root[0] * 1.04, root[1] - 0.07, Math.min(root[2] - 0.012, z + 0.035)],
      [root[0] * 0.98 + (rnd() - 0.5) * 0.012, mix(root[1], end, 0.6), z], [root[0] * 0.82 + (rnd() - 0.5) * 0.018, end, z + 0.004]],
      tuft(0.0085 + rnd() * 0.003, 0.0032, 0.2), { into: sway, steps: 4, seg: 5, up: [1, 0, 0], color: () => 0.76 + rnd() * 0.44 });
  }
}

/** 윤건: 이마 띠에서 위로 주름 잡혀 올라가는 두건 + 옥 장식. 뒤의 끈 두 가닥은 ribbon 묶음 */
function buildCap(b, ribbon) {
  const rows = [[0, 1], [0.014, 1.03], [0.042, 1.04], [0.068, 0.99], [0.088, 0.87], [0.099, 0.62], [0.103, 0.04]];
  const base = range(48, (t) => {
    const a = t * TAU - PI, y = 1.832 - (1 - Math.cos(a)) * 0.016; // 앞은 높고 뒤는 낮게
    return headPoint(a, y, 0.014, false);
  });
  const ridge = (i) => 1 + 0.05 * Math.max(0, Math.cos((i / 48) * TAU * 6));
  const rings = rows.map(([h, k], j) => base.map((p, i) => {
    const r = k * (j > 1 && j < 6 ? ridge(i) : 1);
    return [p[0] * r, p[1] + h + (j > 2 ? (p[1] - 1.816) * -0.6 * (j - 2) / 4 : 0), (p[2] + 0.01) * r - 0.01 - j * 0.0035];
  }));
  b.grid("robe", rings, { w: headW, ref: [0, 1.82, -0.01], closed: true, color: (p, j, i) => 0.9 + 0.22 * (ridge(i) - 1) / 0.05 });
  // 윤건의 세로 능선: 두건 표면에서 x 가 같은 점을 앞뒤로 이어 붙인다
  const onRing = (j, x, front) => {
    const ring = rings[j], zs = ring.map((p) => p[2]), mid = (Math.max(...zs) + Math.min(...zs)) / 2;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      if ((p[2] + q[2]) / 2 > mid !== front || (p[0] - x) * (q[0] - x) > 0 || p[0] === q[0]) continue;
      const t = (x - p[0]) / (q[0] - p[0]);
      return [x, mix(p[1], q[1], t) - 0.001, mix(p[2], q[2], t) + (front ? 0.0008 : -0.0008)];
    }
    return null;
  };
  for (const x of [-0.03, 0, 0.03]) {
    const up = [1, 2, 3, 4, 5].map((j) => onRing(j, x, true)), down = [5, 4, 3, 2, 1].map((j) => onRing(j, x, false));
    const f = up[4], k = down[0], top = [x, Math.max(f[1], k[1]), (f[2] + k[2]) / 2];
    b.tube("robeDark", spline([...up, top, ...down], 4), () => 0.0032, { seg: 8, w: headW, up: [1, 0, 0] });
  }
  b.grid("trim", [-0.002, 0.007, 0.016, 0.024].map((h) => base.map((p) => [p[0] * 1.035, p[1] + h, (p[2] + 0.01) * 1.035 - 0.01])),
    { w: headW, ref: [0, 1.83, -0.01], closed: true, uv: (p, j, i) => [i / 6, j / 3] });
  const front = base[24];
  b.ellipsoid("jade", [0, front[1] + 0.012, front[2] + 0.009], [0.013, 0.015, 0.006], { w: headW, seg: 14 });
  for (const s of [-1, 1]) { // 늘어지는 끈
    const pts = spline([[s * 0.026, 1.815, -0.108], [s * 0.04, 1.76, -0.155], [s * 0.052, 1.66, -0.176], [s * 0.066, 1.56, -0.18]], 8);
    ribbon.tube("robe", pts, flat(0.016, 0.0028, 0.3), { seg: 8, w: () => [["Head", 1]], up: [1, 0, 0] });
    const tip = pts[pts.length - 1];
    ribbon.tube("gold", [[tip[0] - 0.014, tip[1], tip[2]], [tip[0] + 0.014, tip[1], tip[2]]], () => 0.0032, { seg: 6, w: () => [["Head", 1]], up: [0, 1, 0] });
  }
}

/** 부드럽게 휜 눈썹, 끝이 살짝 처진다 */
function buildBrows(lock) {
  const rnd = random(77);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 30; i++) {
      const k = (i % 15) / 14, row = i < 15 ? 0 : 1, x = mix(0.011, 0.052, k) + (rnd() - 0.5) * 0.002;
      const y = 1.7405 + Math.sin(k * PI * 0.8) * 0.0062 + row * 0.0024 + (rnd() - 0.5) * 0.0018;
      lock("hair", [on(x, y - 0.0012, 0.001), on(x + 0.006, y + 0.0006, 0.0035), on(x + 0.0135, y - 0.0008 - k * 0.0028, 0.0045)],
        tuft(0.002, 0.0013), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.8 + rnd() * 0.3 });
    }
  }
}

/** 세 갈래 긴 수염: 양쪽 콧수염, 양쪽 귀밑 수염, 가운데 턱수염 */
function buildBeard(b, lock, beard) {
  const rnd = random(311);
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) { // 콧수염: 입가를 지나 길게
      const k = i / 15, x = 0.001 + k * 0.017, y = 1.6672 - k * k * 0.004 + (rnd() - 0.5) * 0.0016;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.009, y - 0.004, 0.0065), on(s, x + 0.018, y - 0.018, 0.01),
        [s * (0.038 + rnd() * 0.006), 1.57, 0.14], [s * (0.036 + rnd() * 0.01), 1.47 + rnd() * 0.035, 0.158 + rnd() * 0.006]],
        tuft(0.0034, 0.0022, 0.18), { into: beard, steps: 4, seg: 5, up: [0, 0, 1], color: () => 0.84 + rnd() * 0.32 });
    }
    beard.tube("hair", spline([headPoint(s * 1.02, 1.64, -0.004), [s * 0.062, 1.585, 0.108], [s * 0.057, 1.53, 0.132], [s * 0.05, 1.46, 0.146]], 6),
      (t) => [0.015 * (1 - t * 0.85), 0.008 * (1 - t * 0.8)], { seg: 10, w: () => [["Head", 1]], up: [1, 0, 0], color: () => 0.72 });
    for (let i = 0; i < 24; i++) { // 귀밑에서 턱선을 따라 내려오는 갈래
      const a = s * (0.86 + rnd() * 0.42), y = 1.628 + rnd() * 0.034;
      const root = headPoint(a, y, 0.002);
      lock("hair", [root, [root[0] * 1.05, y - 0.045, root[2] + 0.028], [s * (0.056 + rnd() * 0.012), 1.53, 0.138 + rnd() * 0.01],
        [s * (0.048 + rnd() * 0.016), 1.43 + rnd() * 0.05, 0.15 + rnd() * 0.008]],
        tuft(0.0048, 0.0026, 0.2), { into: beard, steps: 3, seg: 5, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.4 });
    }
  }
  const rows = range(8, (v) => range(28, (t) => { // 턱 끝 속살
    const u = t * 2 - 1, a = u * 0.62;
    const y = mix(1.633 + u * u * 0.012, 1.603 + u * u * 0.012, v);
    return headPoint(a, y, 0.0015 + Math.sin(v * PI * 0.8) * 0.007 * (1 - Math.abs(u) * 0.6));
  }));
  b.grid("hair", rows, { w: headW, ref: [0, 1.66, 0], color: () => 0.74 });
  beard.tube("hair", spline([[0, 1.612, faceZ(0, 1.612, -0.004)], [0, 1.575, 0.133], [0, 1.49, 0.147], [0, 1.4, 0.152], [0, 1.36, 0.152]], 6),
    (t) => [0.03 * (1 - t * 0.9), 0.012 * (1 - t * 0.85)], { seg: 14, w: () => [["Head", 1]], up: [1, 0, 0], color: () => 0.74 });
  for (let i = 0; i < 84; i++) { // 가운데 갈래
    const u = rnd() * 2 - 1, v = rnd(), au = Math.abs(u);
    const root = headPoint(u * 0.52, mix(1.636, 1.606, v), 0.002);
    const end = 1.34 + au * au * 0.08 + rnd() * 0.05, z = 0.165 - au * 0.012 + rnd() * 0.008;
    lock("hair", [root, [root[0], root[1] - 0.035, Math.max(root[2] + 0.016, z - 0.022)],
      [root[0] * 0.62, mix(root[1], end, 0.58), z], [root[0] * 0.3 + (rnd() - 0.5) * 0.01, end, z - 0.004]],
      tuft(0.0056 + rnd() * 0.0024, 0.003, 0.22), { into: beard, steps: 4, seg: 5, up: [0, 0, 1], color: () => 0.76 + rnd() * 0.46 });
  }
}

// ---------- 손때 묻은 목검(왼손) ----------
const GRIP = [0.27, 0.822, 0.012], BLADE = unit([0, -0.6, -0.8]);
function buildSword(prop) {
  const w = () => [["LeftHand", 1]], along = (k) => add(GRIP, mul(BLADE, k)), up = [1, 0, 0];
  const worn = (p) => { // 손과 가까울수록 손때로 어둡게
    const d = Math.hypot(p[0] - GRIP[0], p[1] - GRIP[1], p[2] - GRIP[2]);
    return clamp(0.7 + smooth(0.08, 0.34, d) * 0.5 + Math.sin(d * 150) * 0.05, 0.6, 1.25);
  };
  const blade = [0.07, 0.2, 0.36, 0.52, 0.66, 0.72, 0.75].map(along);
  const width = [0.021, 0.0205, 0.0195, 0.0185, 0.017, 0.012, 0.003];
  prop.tube("wood", blade, (t, i) => [width[i], 0.0072 * (i > 4 ? 0.7 : 1)], { seg: 10, w, up, color: worn });
  prop.tube("wood", [along(0.058), along(0.078)], () => [0.03, 0.016], { seg: 16, w, up, color: () => 0.72 });
  prop.tube("wood", [along(-0.085), along(0.058)], () => 0.0125, { seg: 12, w, up, color: () => 0.62 });
  for (let i = 0; i < 6; i++) prop.tube("leatherDark", [along(-0.068 + i * 0.021), along(-0.056 + i * 0.021)], () => 0.0139, { seg: 12, w, up });
  prop.ellipsoid("wood", along(-0.096), [0.017, 0.017, 0.017], { w, seg: 14, color: () => 0.66 });
  const end = along(-0.108); // 자루 끝의 짧은 술
  for (let i = -1; i <= 1; i++)
    prop.tube("sash", [end, [end[0] + i * 0.004, end[1] - 0.022, end[2] + 0.006], [end[0] + i * 0.01, end[1] - 0.055, end[2] + 0.008]], () => 0.0036, { seg: 5, w, up });
}

/** 호리호리한 선비형 체구 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 0.99], [1.12, 0.97], [1.24, 0.99], [1.34, 1.02], [1.45, 1.03], [1.57, 1.01]];
  const SHIFT = 0.004;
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
  const body = make(), blink = make(), prop = make();
  const sway = { beard: make(), hair: make(), ribbon: make(), jade: make() };
  buildTorso(body); buildSash(body); buildJade(sway.jade); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.hair);
  buildCap(body, sway.ribbon); buildBrows(makeLock(body)); buildBeard(body, makeLock(body), sway.beard);
  buildSword(prop);
  shape([body, blink, prop, ...Object.values(sway)]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.5, 0.2] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-qingcheng.mjs", palette });
