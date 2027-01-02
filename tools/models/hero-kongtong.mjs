// tools/models/hero-kongtong.mjs — 공동파 장문인 전용 모델 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_kongtong_master_skinned.gltf
//   사용법: node tools/models/hero-kongtong.mjs
// 인자한 권사 노도장(보계, 61세 · 칠상검객): 혼원건에 나무 비녀, 처진 긴 눈썹과 반백 수염, 회청 도포에 청회 비갑(比甲)과 회백 안감·황토 띠,
// 팔뚝 감개와 각반, 허리에는 호리병과 검. 서 있을 때는 주먹을 손바닥으로 감싸는 포권. 등에는 겹산 문장.
import { add, mul, sub, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { HERO_NPCS } from "../../src/game/hero-roster.js";
import { PI, TAU, smooth, range, torsoPoint, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero,
  headW, hipsW, center, unit, flat, tuft, makeLock, armWeights, sleeveShape, TOP, HEM, robeWeights, skirtPoint } from "./hero-kit.mjs";

const DEF = HERO_NPCS.kongtong_sect_master;

// ---------- 몸통: 회청 도포 + 청회 비갑 + 교령 ----------
const openAt = (y) => mix(0.3, 0.44, smooth(1.05, 1.3, y)) + smooth(1.43, 1.56, y) * 0.34;
function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.572, t));
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return clamp(1 + foldTorso(a, p[1]) * 34 - 0.2 * Math.exp(-(((p[1] - 1.12) / 0.025) ** 2)), 0.64, 1.1);
  };
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), { w: bodyWeights, color: shade });
  const vestYs = range(34, (t) => mix(1.02, 1.566, t));
  b.grid("robeDark", vestYs.map((y) => range(60, (t) => {
    const a = mix(openAt(y), TAU - openAt(y), t);
    return torsoPoint(a, y, 0.017 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, color: shade });
  for (const s of [-1, 1])
    b.grid("trim", vestYs.map((y) => [0, 0.08, 0.16, 0.24].map((k) => torsoPoint(s * (openAt(y) + k), y, 0.023 + (k > 0.02 && k < 0.22 ? 0.002 : 0)))),
      { w: bodyWeights, ref: center, uv: (p, j, i) => [j / 5, i / 3] });
  const band = makeBand(b);
  band("inner", [[-0.052, 1.572], [-0.034, 1.49], [-0.006, 1.42], [0.03, 1.345]], 0.028, 0.009);
  band("inner", [[0.052, 1.572], [0.036, 1.495], [0.006, 1.415], [-0.034, 1.33]], 0.028, 0.012);
  band("trim", [[0.074, 1.565], [0.054, 1.47], [0.012, 1.38], [-0.05, 1.28], [-0.085, 1.16]], 0.03, 0.007);
  // 등의 겹산 문장 (range 는 0..1 을 넘긴다)
  b.grid("emblem", range(22, (v) => range(22, (u) => {
    const a = PI - 0.66 + u * 1.32, y = mix(1.445, 1.165, v);
    return torsoPoint(a, y, 0.029 + foldTorso(a, y) * 0.6);
  })), { w: bodyWeights, ref: center, uv: (p, j, i) => [i / 22, 1 - j / 22] });
  b.ellipsoid("trousers", [0, 0.95, 0], [0.14, 0.1, 0.1], { w: hipsW });
}

// ---------- 허리: 넓은 천띠 + 금색 끈 + 매듭과 드림 ----------
function buildSash(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.015, 0.018), ring(1.025, 0.031), ring(1.08, 0.035), ring(1.14, 0.031), ring(1.152, 0.018)],
    { w: bodyWeights, color: (p, j, i) => (j === 2 ? 1.08 : 0.86) + Math.sin(i * 0.9) * 0.05 });
  for (const y of [1.066, 1.092]) b.tube("gold", ring(y, 0.039), () => 0.0036, { seg: 6, caps: false, w: bodyWeights, up: [0, 1, 0] });
  const k = torsoPoint(0.18, 1.078, 0.048);
  b.ellipsoid("sash", k, [0.034, 0.026, 0.018], { w: bodyWeights, seg: 16 });
  b.ellipsoid("jade", [k[0], k[1], k[2] + 0.017], [0.013, 0.013, 0.007], { w: bodyWeights, seg: 14 });
  for (const [a, end, dx] of [[0.14, 0.52, -0.012], [0.26, 0.46, 0.014]]) { // 늘어진 띠 끝
    const pts = [k, ...[0.08, 0.22, 0.36, end].map((t) => skirtPoint(a + dx * t * 4, t, true, 0.024))];
    b.tube("sash", spline(pts, 5), flat(0.022, 0.004, 0.55), { seg: 8, w: robeWeights, up: [1, 0, 0] });
    const tip = pts[pts.length - 1];
    for (let i = -2; i <= 2; i++) // 끝술
      b.tube("gold", [[tip[0] + i * 0.007, tip[1], tip[2]], [tip[0] + i * 0.009, tip[1] - 0.05, tip[2] + 0.002]], () => 0.0026, { seg: 4, w: robeWeights, up: [0, 0, 1] });
  }
}

// ---------- 자락: 속 도포(정강이) + 비갑 자락(무릎) ----------
const ROBE_END = 0.74, VEST_END = 0.64; // 걸을 때 각반이 자락을 뚫지 않을 길이
function buildSkirt(b) {
  const opt = { w: robeWeights, ref: center };
  const pleats = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
    return clamp(0.95 + t * (0.15 * Math.sin(a * 13 + 0.4) + 0.05 * Math.sin(a * 27)), 0.72, 1.1) * (1 - 0.2 * Math.exp(-t * 16));
  };
  const sheet = (mat, ts, cols, a0, a1, end, coat, extra = {}) =>
    b.grid(mat, ts.map((t) => range(cols, (u) => {
      const a = mix(a0, a1, u);
      const room = coat ? 0 : 0.02 * Math.max(0, Math.cos(a)) * smooth(0.2, 0.65, t); // 걷는 다리가 지나갈 앞쪽 여유
      return skirtPoint(a, t * end, coat, (extra.lift ?? 0) + room);
    })), { ...opt, ...extra });
  sheet("robe", range(20, (t) => t), 72, -PI, PI, ROBE_END, false, { color: pleats });
  sheet("trim", [0.9, 0.93, 0.96, 0.998], 72, -PI, PI, ROBE_END, false, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.003 });
  const open = 0.5;
  sheet("robeDark", range(18, (t) => t), 64, open, TAU - open, VEST_END, true, { color: pleats });
  sheet("trim", [0.87, 0.91, 0.95, 0.995], 64, open, TAU - open, VEST_END, true, { uv: (p, j, i) => [i / 7, j / 3], lift: 0.0035 });
  for (const [a, dir] of [[open, 1], [TAU - open, -1]])
    b.grid("trim", range(24, (t) => [0, 0.045, 0.09, 0.13].map((k) => {
      const q = skirtPoint(a + dir * k, t * VEST_END * 0.99, true);
      return [q[0] * 1.012, q[1], q[2] * 1.012];
    })), { ...opt, uv: (p, j, i) => [j / 3, i / 3] });
}

// ---------- 팔: 넓은 소매를 팔꿈치 아래에서 조이고 팔뚝은 천으로 감는다 ----------
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [1.482, 0.165, 0.03, 0.04, 0.044], [1.455, 0.194, 0.05, 0.052, 0.058], [1.4, 0.224, 0.058, 0.058, 0.066],
  [1.32, 0.24, 0.06, 0.062, 0.076], [1.22, 0.255, 0.07, 0.068, 0.096], [1.16, 0.262, 0.072, 0.066, 0.098],
  [1.115, 0.265, 0.052, 0.05, 0.056], [1.0, 0.272, 0.046, 0.046, 0.048], [0.945, 0.277, 0.038, 0.039, 0.04], [0.912, 0.278, 0.031, 0.033, 0.033],
];
function buildArm(b, s) {
  const w = armWeights(s), { ringAt, ref } = sleeveShape(s, SLEEVE);
  const ys = [1.482, 1.46, 1.43, 1.4, 1.36, 1.32, 1.27, 1.22, 1.19, 1.16, 1.135, 1.115];
  const shade = (p) => clamp(1 + Math.sin(p[1] * 110 + p[2] * 40) * 0.13 * Math.exp(-(((p[1] - 1.17) / 0.09) ** 2)), 0.72, 1.1);
  b.grid("robe", ys.map((y) => ringAt(y)), { w, ref, color: shade });
  b.grid("inner", [1.12, 1.085, 1.05, 1.015, 0.98, 0.945, 0.918].map((y) => ringAt(y, 0.002)), { w, ref, color: () => 0.92 });
  for (const dir of [1, -1]) { // 엇갈려 감은 가죽 끈
    const pts = range(54, (t) => ringAt(mix(1.105, 0.932, t), 0.0052)[(((Math.round(dir * t * 108) + (dir > 0 ? 0 : 18)) % 36) + 36) % 36]);
    b.tube("leather", pts, () => 0.0032, { seg: 5, w, up: [0, 1, 0] });
  }
  for (const y of [1.117, 0.924]) b.tube("gold", ringAt(y, 0.006), () => 0.0042, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildHand(b, s, s < 0 ? 1 : 0.78); // 오른 주먹을 왼손이 감싼다
}

// ---------- 다리: 바지 + 각반 + 검은 천신(흰 밑창) ----------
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
  const br = (y) => sample([[0.075, 0.042], [0.16, 0.044], [0.3, 0.062], [0.42, 0.07], [0.52, 0.066], [0.66, 0.072], [0.85, 0.08], [0.985, 0.072]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 22, w, up: [1, 0, 0] });
  const wrap = spline([[x, 0.43, 0.003], [x, 0.36, 0], [x, 0.22, -0.004], [x, 0.085, -0.004]], 8);
  b.tube("inner", wrap, (t, i) => br(wrap[i][1]) + 0.005, { seg: 24, caps: false, w, up: [1, 0, 0], color: (p) => 0.86 + 0.06 * Math.sin(p[1] * 190) });
  const at = (y, a, pad) => [x + Math.cos(a) * (br(y) + pad), y, Math.sin(a) * (br(y) + pad) - 0.002];
  for (const dir of [1, -1])
    b.tube("leatherDark", range(48, (t) => at(mix(0.42, 0.13, t), dir * t * TAU * 3 + (dir > 0 ? 0 : PI), 0.007)), () => 0.0034, { seg: 5, w, up: [0, 1, 0] });
  for (const y of [0.43, 0.125])
    b.tube("sash", range(24, (t) => at(y, t * TAU, 0.01)), () => 0.0075, { seg: 6, caps: false, w, up: [0, 1, 0] });
  buildFoot(b, s, fw, { sole: "leatherDark", welt: "inner" });
}

// ---------- 머리: 반백 머리를 모두 틀어 올리고 혼원건 ----------
const HAIRLINE = [[0, 1.838], [18, 1.842], [36, 1.838], [52, 1.808], [66, 1.752], [74, 1.7], [82, 1.732], [96, 1.754],
  [112, 1.72], [128, 1.652], [150, 1.628], [180, 1.622]];
const KNOT = [0, 1.874, -0.044];
function buildHair(b, beard) {
  const rnd = random(131), lock = makeLock(b);
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(96, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    return headPoint(a, y, 0.001 + smooth(0, 0.2, t) * 0.007 + Math.sin(a * 41 + t * 4) * 0.0012 * Math.min(1, j), false);
  }));
  b.grid("hair", scalp, { w: headW, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.76 : j === 1 ? 0.88 : 1) });
  for (let i = 0; i < 72; i++) { // 사방에서 정수리로 빗어 올린 결
    const a = ((i + 0.5) / 72) * TAU - PI + (rnd() - 0.5) * 0.05, y0 = lineAt(a) + 0.004;
    lock("hair", [headPoint(a, y0, 0.003, false), headPoint(a, mix(y0, 1.869, 0.45), 0.0105, false),
      headPoint(a, mix(y0, 1.869, 0.78), 0.011, false), [KNOT[0] + Math.sin(a) * 0.03, KNOT[1] - 0.008, KNOT[2] + Math.cos(a) * 0.03]],
      tuft(0.0068, 0.0026, 0.42), { steps: 3, up: [Math.cos(a), 0, -Math.sin(a)], color: () => 0.76 + rnd() * 0.42 });
  }
  // 혼원건: 검은 둥근 관, 가운데로 상투가 솟고 나무 비녀가 가로지른다
  const disc = (r, y) => range(36, (t) => [KNOT[0] + Math.cos(t * TAU) * r, y, KNOT[2] + Math.sin(t * TAU) * r]);
  b.grid("lacquer", [disc(0.05, 1.85), disc(0.052, 1.866), disc(0.049, 1.892), disc(0.041, 1.908), disc(0.022, 1.913)], { w: headW, ref: [0, 1.85, KNOT[2]], closed: true });
  b.tube("gold", disc(0.0525, 1.862), () => 0.0028, { seg: 5, caps: false, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [0, 1.878, KNOT[2] + 0.051], [0.011, 0.014, 0.005], { w: headW, seg: 14 });
  b.ellipsoid("hair", [0, 1.922, KNOT[2]], [0.023, 0.022, 0.023], { w: headW, seg: 20 });
  b.tube("wood", [[-0.082, 1.915, KNOT[2] - 0.004], [0.078, 1.921, KNOT[2] + 0.004]], () => 0.0042, { seg: 8, w: headW, up: [0, 1, 0] });
  b.ellipsoid("jade", [0.084, 1.9215, KNOT[2] + 0.0043], [0.009, 0.007, 0.007], { w: headW, seg: 12 });
  buildBrows(lock);
  buildBeard(b, lock, beard, rnd);
}

/** 길고 끝이 처진 자미(慈眉) */
function buildBrows(lock) {
  const rnd = random(61);
  for (const s of [-1, 1]) {
    const on = (x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
    for (let i = 0; i < 30; i++) {
      const k = (i % 15) / 14, row = i < 15 ? 0 : 1, x = mix(0.01, 0.05, k) + (rnd() - 0.5) * 0.002;
      const y = 1.7405 + Math.sin(k * PI * 0.75) * 0.007 + row * 0.0028 + (rnd() - 0.5) * 0.002;
      lock("hair", [on(x, y - 0.0014, 0.001), on(x + 0.006, y + 0.0008, 0.004), on(x + 0.0135, y - 0.0006 - k * 0.003, 0.005)],
        tuft(0.0023, 0.0014), { steps: 2, seg: 4, up: [0, 1, 0], color: () => 0.92 + rnd() * 0.26 });
    }
    for (let i = 0; i < 7; i++) { // 눈꼬리 밖으로 늘어지는 눈썹 꼬리
      const d = (i - 3) * 0.0016;
      lock("hair", [on(0.048, 1.744 + d, 0.003), on(0.062, 1.741 + d, 0.007), [s * (0.071 + rnd() * 0.003), 1.726 + d, faceZ(s * 0.062, 1.73, 0.007)],
        [s * (0.074 + rnd() * 0.006), 1.705 + d - rnd() * 0.012, faceZ(s * 0.06, 1.71, 0.008)]],
        tuft(0.0021, 0.0014, 0.15), { steps: 3, seg: 4, up: [0, 0, 1], color: () => 0.96 + rnd() * 0.22 });
    }
  }
}

/** 처진 긴 콧수염 + 가슴까지 오는 반백 수염. 아래쪽은 beard 묶음에 담아 흔든다 */
function buildBeard(b, lock, beard, rnd) {
  const on = (s, x, y, pad) => [s * x, y, faceZ(s * x, y, pad)];
  for (const s of [-1, 1])
    for (let i = 0; i < 16; i++) {
      const k = i / 15, x = 0.001 + k * 0.018, y = 1.6675 - k * k * 0.004 + (rnd() - 0.5) * 0.0016;
      lock("hair", [on(s, x, y, 0.001), on(s, x + 0.008, y - 0.004, 0.0065), on(s, x + 0.016, y - 0.016, 0.009),
        [s * (x + 0.026), y - 0.04 - (1 - k) * 0.012, faceZ(s * 0.03, 1.63, 0.015)], [s * (x + 0.03 + rnd() * 0.006), y - 0.07 - rnd() * 0.02, 0.14]],
        tuft(0.0034, 0.002, 0.18), { steps: 4, seg: 5, up: [0, 1, 0], color: () => 0.86 + rnd() * 0.3 });
    }
  const rows = range(10, (v) => range(36, (t) => { // 턱을 덮는 속살
    const u = t * 2 - 1, a = u * 1.3;
    const y0 = 1.636 + Math.abs(u) ** 1.8 * 0.05, y1 = 1.578 + Math.abs(u) ** 1.6 * 0.074;
    const y = mix(y0, Math.min(y0 - 0.004, y1), v);
    const p = headPoint(a, Math.max(1.602, y), 0.002 + Math.sin(v * PI * 0.8) * 0.009 * (1 - Math.abs(u) * 0.55));
    return y < 1.602 ? [p[0] * (1 - (1.602 - y) * 6), y, p[2] + (1.602 - y) * 0.2] : p;
  }));
  b.grid("hair", rows, { w: headW, ref: [0, 1.66, 0], color: () => 0.74 });
  for (let i = 0; i < 120; i++) { // 가슴까지 흐르는 긴 결
    const u = rnd() * 2 - 1, v = rnd(), au = Math.abs(u);
    const a = u * 1.25, y = mix(1.636 + au ** 1.8 * 0.05, 1.608 + au ** 1.8 * 0.05, v);
    const root = headPoint(a, y, 0.002), end = 1.43 + au * au * 0.15 + rnd() * 0.04;
    const z = 0.158 - au * 0.035 + v * 0.008 + rnd() * 0.008;
    lock("hair", [root, [root[0] * 1.02, root[1] - 0.035, Math.max(root[2] + 0.012, z - 0.02)],
      [root[0] * 0.82, mix(root[1], end, 0.6), z], [root[0] * 0.5 + (rnd() - 0.5) * 0.012, end, z - 0.006]],
      tuft(0.0054 + rnd() * 0.0028, 0.003, 0.24), { into: beard, steps: 3, seg: 5, up: [0, 0, 1], color: () => 0.74 + rnd() * 0.46 });
  }
}

// ---------- 검(왼허리, 칼집째) ----------
function buildSword(prop) {
  const w = hipsW;
  const mouth = [0.214, 1.04, 0.07], tip = [0.292, 0.5, -0.27], D = unit(sub(tip, mouth));
  const along = (k) => add(mouth, mul(D, k)), len = Math.hypot(...sub(tip, mouth)), up = [1, 0, 0];
  prop.tube("lacquer", [along(0), along(len * 0.5), along(len)], flat(0.021, 0.009, 0.8), { seg: 12, w, up });
  for (const k of [0.015, len * 0.3, len - 0.03]) prop.tube("gold", [along(k - 0.014), along(k + 0.014)], () => [0.0235, 0.012], { seg: 14, w, up });
  prop.tube("gold", [along(-0.012), along(0.004)], () => [0.034, 0.016], { seg: 14, w, up }); // 코등이
  prop.tube("leatherDark", [along(-0.012), along(-0.12)], () => 0.0128, { seg: 12, w, up });
  for (let i = 0; i < 5; i++) prop.tube("sash", [along(-0.022 - i * 0.02), along(-0.03 - i * 0.02)], () => 0.0142, { seg: 10, w, up });
  prop.ellipsoid("gold", along(-0.132), [0.018, 0.018, 0.018], { w, seg: 14 });
  prop.tube("leather", [torsoPoint(1.15, 1.075, 0.04), along(0.06)], () => 0.005, { seg: 6, w, up: [0, 0, 1] }); // 끈
}

// ---------- 호리병(오른 허리) ----------
function buildGourd(g) {
  const w = () => [["gourd0", 1]];
  const top = torsoPoint(-1.2, 1.05, 0.04), x = -0.245, z = 0.09;
  g.tube("gold", [top, [x + 0.012, 1.0, z - 0.004], [x, 0.952, z]], () => 0.0032, { seg: 6, w, up: [0, 0, 1] });
  g.ellipsoid("gourd", [x, 0.832, z], [0.048, 0.05, 0.048], { w, seg: 24, rings: 16 });
  g.ellipsoid("gourd", [x, 0.904, z], [0.029, 0.03, 0.029], { w, seg: 20, rings: 12 });
  g.tube("gourd", [[x, 0.862, z], [x, 0.884, z]], () => 0.018, { seg: 14, w });
  g.tube("gourd", [[x, 0.928, z], [x, 0.95, z]], (t) => 0.012 - t * 0.003, { seg: 12, w });
  g.ellipsoid("wood", [x, 0.955, z], [0.011, 0.01, 0.011], { w, seg: 10 });
  g.tube("sash", range(20, (t) => [x + Math.cos(t * TAU) * 0.021, 0.873, z + Math.sin(t * TAU) * 0.021]), () => 0.0042, { seg: 6, caps: false, w, up: [0, 1, 0] });
  for (let i = -1; i <= 1; i++)
    g.tube("sash", [[x + i * 0.004, 0.873, z + 0.023], [x + i * 0.012, 0.8, z + 0.052]], () => 0.0028, { seg: 5, w, up: [1, 0, 0] });
}

/** 다부진 노권사: 가슴과 배가 두툼하다 */
function shape(builders) {
  const WIDTH = [[0.6, 1], [0.95, 1.06], [1.12, 1.11], [1.24, 1.09], [1.34, 1.09], [1.45, 1.08], [1.57, 1.04]];
  const SHIFT = 0.014;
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
          if (y > 0.95 && y < 1.5 && wa < 0.5) p.pos[i + 2] *= 1 + (k - 1) * 0.8;
        } else if (y < 1.77 && Math.abs(x) < 0.14) x *= 1 + 0.05 * Math.exp(-(((y - 1.66) / 0.05) ** 2));
        p.pos[i] = x;
      }
  }
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), prop = make();
  const sway = { beard: make(), gourd: make() };
  buildTorso(body); buildSash(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink, { eyeOpen: DEF.eyeOpen }); buildHair(body, sway.beard);
  buildSword(prop); buildGourd(sway.gourd);
  shape([body, blink, prop, sway.beard, sway.gourd]);
  return { body, blink, prop, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

const palette = { ...PALETTE, emblem: [0xffffff, 0.5, 0.2], gourd: [0xb9772f, 0.34, 0] };
for (const [name, hex] of Object.entries(DEF.colors)) palette[name] = [hex, ...palette[name].slice(1)];
writeHero(DEF.model, buildAll(), { generator: "ganghohaeng hero-kongtong.mjs", palette });
