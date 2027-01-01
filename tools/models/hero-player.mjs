// tools/models/hero-player.mjs — 주인공 히어로 모델 빌더 (공용 Mixamo 24본 스켈레톤)
//   산출물: assets/models/hero_player_skinned.gltf
//   사용법: node tools/models/hero-player.mjs
// 무기는 런타임에 손/칼집에 붙이는 강체 소품이라 여기 넣지 않는다(src/game/hero-weapons.js).
// 흔들리는 장식(sway_*)은 규격에 맞춰 본 하나에 고정해 두고, 런타임이 보조 본으로 다시 묶는다.
import { add, sub, mul, norm, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { random } from "../../src/game/hero-mesh.js";
import { buildHead, headPoint } from "../../src/game/hero-face.js";
import { PI, TAU, smooth, range, TORSO, torsoPoint, frontZ, bodyWeights, foldTorso, makeBand, buildHand, buildFoot, footWeights, make, writeHero } from "./hero-kit.mjs";

// 등판 표면 z 좌표 (-Z 쪽). hero-kit.mjs torsoPoint 의 뒷면 식과 정확히 맞는다.
function backZ(x, y, pad = 0) {
  const [rx, , rb] = sample(TORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
  return -(rb + pad) * Math.max(0, 1 - s * s) ** 0.41;
}

// 등판을 따라 붙는 가죽끈·테두리 띠
function makeBackBand(b) {
  return (mat, points, width, pad, thick = 0.004) => {
    const pts = spline(points.map(([x, y]) => [x, y, 0]), 6);
    let len = 0;
    const lens = pts.map((p, i) => (len += i ? Math.hypot(...sub(p, pts[i - 1])) : 0));
    const rows = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), side = [-t[1], t[0], 0];
      return [-0.5, -0.25, 0.25, 0.5].map((k) => {
        const q = add(p, mul(side, k * width));
        return [q[0], q[1], backZ(q[0], q[1], pad) - (Math.abs(k) < 0.4 ? thick : 0)];
      });
    });
    b.grid(mat, rows, { w: bodyWeights, ref: (m) => [m[0], m[1], 0], uv: (p, j, i) => [lens[j] / 0.09, i / 3] });
  };
}

function buildTorso(b) {
  // 몸통: 적정 세그먼트(28×44)로 매끈한 곡선과 주름을 유지하며 폴리곤 절감
  const ys = range(28, (t) => mix(0.97, 1.572, t));
  b.grid("robe", ys.map((y) => range(44, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), {
    w: bodyWeights,
    color: (p) => {
      const a = Math.atan2(p[0], p[2]), f = foldTorso(a, p[1]);
      // 허리띠 아래·겨드랑이·어깨 덧깃 아래에 자연스러운 AO 음영
      const beltAO = 0.28 * Math.exp(-(((p[1] - 1.115) / 0.025) ** 2));
      const backShade = p[2] < -0.02 ? 0.06 * smooth(1.22, 1.48, p[1]) : 0;
      return clamp(1 + f * 40 - beltAO - backShade, 0.52, 1.12);
    },
  });
  const band = makeBand(b);
  const backBand = makeBackBand(b);
  // 속깃(흰색) → 겉깃(비단). 왼쪽 깃이 오른쪽 옆구리로 여며지는 교령
  band("inner", [[-0.05, 1.572], [-0.033, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.028, 0.009);
  band("inner", [[0.05, 1.572], [0.034, 1.495], [0.008, 1.42], [-0.028, 1.355]], 0.028, 0.012);
  band("trim", [[-0.068, 1.566], [-0.052, 1.49], [-0.025, 1.425], [0.012, 1.36]], 0.032, 0.014);
  band("trim", [[0.07, 1.566], [0.056, 1.49], [0.026, 1.41], [-0.03, 1.31], [-0.082, 1.2], [-0.118, 1.1]], 0.036, 0.018);
  // 목 뒤 깃 (입체감 강화)
  b.grid("trim", [[0.07, 1.55], [0.067, 1.594]].map(([r, y]) => range(18, (t) => {
    const a = 0.85 + t * (TAU - 1.7);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.96 - 0.006];
  })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 4.5, j] });
  // 등검·짐을 거는 가죽 가슴끈 (앞→어깨→등을 지나 허리띠로 이어지는 완전한 하네스)
  band("leather", [[-0.178, 1.44], [-0.09, 1.34], [0.02, 1.22], [0.12, 1.13]], 0.026, 0.024);
  // 오른어깨(-X)에서 허리 왼쪽 뒤(+X)로 운견 덧깃 위를 지나 연결되는 대각선 등끈
  backBand("leather", [[-0.172, 1.44], [-0.085, 1.35], [0.02, 1.23], [0.115, 1.12]], 0.028, 0.032, 0.005);
  // 어깨 위 끈 연결고리
  for (const s of [-1, 1]) {
    if (s < 0) {
      // 오른어깨 가죽 끈과 금 장식 버클 (좌측 견갑과의 비대칭 균형)
      b.tube("leatherDark", [[-0.145, 1.47, 0.055], [-0.172, 1.495, 0.0], [-0.165, 1.46, -0.068]], () => 0.014,
        { seg: 6, w: bodyWeights, up: [1, 0, 0] });
      b.ellipsoid("gold", [-0.164, 1.478, -0.045], [0.014, 0.014, 0.009], { seg: 8, rings: 5, w: bodyWeights });
    }
  }
  b.ellipsoid("gold", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.03)], [0.02, 0.02, 0.007], { seg: 10, rings: 6, w: bodyWeights });
  b.ellipsoid("jade", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.036)], [0.008, 0.008, 0.004], { seg: 8, rings: 5, w: bodyWeights });

  // ----- 등·어깨 운견(雲肩) 덧깃: 뒤쪽 위 카메라에서 주인공 실루엣을 또렷하게 살린다 -----
  const yokeCols = 26, yokeRows = 6;
  const yokeGrid = range(yokeRows, (v) => range(yokeCols, (u) => {
    const a = mix(PI * 0.55, PI * 1.45, u); // 등 중심(PI)을 감싸 양 어깨까지
    const edge = Math.abs(u - 0.5) * 2;     // 0=등 중앙, 1=어깨 끝
    const point = Math.exp(-(((u - 0.5) / 0.16) ** 2)) * 0.105; // 중앙 V자 끝단
    const shFlare = Math.sin(edge * PI * 0.85) * 0.035;
    const bottomY = 1.365 - point - shFlare + edge * 0.055;
    const y = mix(1.542, bottomY, v);
    const pad = mix(0.012, 0.022 + 0.008 * Math.exp(-(((u - 0.5) / 0.2) ** 2)), v);
    const [rx, , rb] = sample(TORSO, clamp(y, 0.97, 1.572));
    const c = Math.cos(a), s = Math.sin(a);
    return [(rx + pad) * Math.sign(s) * Math.abs(s) ** 0.82, y, -(rb + pad) * Math.abs(c) ** 0.82];
  }));
  b.grid("robeDark", yokeGrid, {
    w: bodyWeights,
    ref: (m) => [0, m[1], 0.02],
    color: (p, j) => clamp(0.95 - (j / yokeRows) * 0.18 + Math.sin(p[0] * 48) * 0.05, 0.65, 1.08),
  });
  // 덧깃 하단 금테 파이핑 & 비단 띠
  const yokeHem = yokeGrid[yokeGrid.length - 1];
  b.tube("gold", yokeHem, () => 0.0046, { seg: 5, caps: true, w: bodyWeights, up: [0, 1, 0] });
  const yokeTrim = range(2, (k, j) => yokeHem.map((p, i) => {
    const src = yokeGrid[yokeGrid.length - 1 - j][i];
    return [mix(p[0], src[0], k * 0.65), mix(p[1], src[1], k * 0.65), mix(p[2], src[2], k * 0.65) - 0.004];
  }));
  b.grid("trim", yokeTrim, { w: bodyWeights, ref: (m) => [0, m[1], 0.04], uv: (p, j, i) => [i / 4, j] });
  // 등 중앙 다이아몬드 옥장식 & 짧은 술 (후면 시점 포인트)
  const claspY = 1.38, claspZ = backZ(0, claspY, 0.032);
  b.ellipsoid("gold", [0, claspY, claspZ], [0.024, 0.028, 0.008], { seg: 10, rings: 6, w: bodyWeights });
  b.ellipsoid("lacquer", [0, claspY, claspZ - 0.006], [0.015, 0.018, 0.005], { seg: 8, rings: 5, w: bodyWeights });
  b.ellipsoid("jade", [0, claspY, claspZ - 0.009], [0.009, 0.011, 0.004], { seg: 8, rings: 4, w: bodyWeights });
  // 등 중앙 금빛 실선(운견 V자 끝단 1.26 → 허리 뒤 버클 1.12 연결: 어깨 비틀림이 확 읽히도록)
  b.tube("gold", [[0, 1.26, backZ(0, 1.26, 0.024)], [0, 1.19, backZ(0, 1.19, 0.018)], [0, 1.12, backZ(0, 1.12, 0.02)]],
    (t) => 0.0034 - t * 0.0005, { seg: 4, w: bodyWeights, up: [1, 0, 0] });

  // 골반(자락이 벌어져도 비지 않게)
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.095, 0.095], { seg: 14, rings: 8, w: () => [["Hips", 1]] });
}

function buildBelt(b, sway) {
  const ring = (y, pad) => range(36, (t) => torsoPoint(t * TAU - PI, y, pad));
  const up = bodyWeights;
  b.grid("leatherDark", [ring(1.038, 0.006), ring(1.045, 0.018), ring(1.115, 0.018), ring(1.122, 0.006)], { w: up });
  b.grid("trim", [ring(1.055, 0.0195), ring(1.068, 0.023), ring(1.092, 0.023), ring(1.105, 0.0195)], {
    w: up, uv: (p, j, i) => [i / 4.5, 0.12 + j * 0.25] });
  for (const y of [1.047, 1.113]) b.tube("gold", ring(y, 0.02), () => 0.0038, { seg: 4, caps: false, w: up, up: [0, 1, 0] });
  // 앞 장식판
  const z = frontZ(0, 1.08, 0.025);
  b.ellipsoid("gold", [0, 1.08, z], [0.043, 0.037, 0.012], { w: up, seg: 16, rings: 8 });
  b.ellipsoid("lacquer", [0, 1.08, z + 0.008], [0.029, 0.025, 0.007], { w: up, seg: 12, rings: 6 });
  b.ellipsoid("jade", [0, 1.08, z + 0.013], [0.017, 0.015, 0.006], { w: up, seg: 10, rings: 5 });
  // 등쪽 허리 장식판 (뒤쪽 위 카메라에서 골반 회전·스윙이 또렷하게 읽히도록)
  const bz = backZ(0, 1.08, 0.026);
  b.ellipsoid("gold", [0, 1.08, bz], [0.046, 0.03, 0.01], { w: up, seg: 14, rings: 7 });
  b.ellipsoid("lacquer", [0, 1.08, bz - 0.007], [0.031, 0.02, 0.006], { w: up, seg: 10, rings: 5 });
  b.ellipsoid("jade", [0, 1.08, bz - 0.011], [0.013, 0.012, 0.005], { w: up, seg: 8, rings: 4 });
  for (const s of [-1, 1]) {
    b.ellipsoid("gold", [s * 0.068, 1.08, backZ(s * 0.068, 1.08, 0.025)], [0.009, 0.014, 0.006], { w: up, seg: 8, rings: 4 });
  }
  // 붉은 매듭과 늘어지는 띠 두 가닥
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.02, 1.042, 0.122], [s * 0.046, 0.97, 0.155], [s * 0.052, 0.82, 0.186],
      [s * 0.066, 0.66, 0.212], [s * 0.072, 0.55 + (s > 0 ? 0.05 : 0), 0.225]], 5);
    const w = () => [["Hips", 1]], tail = sway["sash_" + k];
    tail.grid("sash", path.map((p, i) => {
      const half = 0.017 + (i / path.length) * 0.012;
      return [-1, -0.35, 0.35, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 2.5) * 0.004]);
    }), { w, ref: (m) => [m[0], m[1], 0] });
    const end = path[path.length - 1];
    for (let f = -2; f <= 2; f++)
      tail.tube("gold", [[end[0] + f * 0.011, end[1], end[2]], [end[0] + f * 0.012, end[1] - 0.04, end[2] + 0.004]],
        (t) => 0.004 - t * 0.0025, { seg: 4, w, up: [1, 0, 0] });
  }
  b.ellipsoid("sash", [0.004, 1.043, frontZ(0, 1.043, 0.028)], [0.03, 0.022, 0.018], { seg: 10, rings: 6, w: up });
  // 옥패와 술
  const hang = () => [["Hips", 1]];
  sway.jade.tube("sash", [[0.108, 1.04, 0.115], [0.115, 0.97, 0.15], [0.118, 0.905, 0.168]], () => 0.0035, { seg: 5, w: hang });
  sway.jade.tube("jade", range(16, (t) => [0.118 + Math.sin(t * TAU) * 0.022, 0.878 + Math.cos(t * TAU) * 0.022, 0.17]), () => 0.0085,
    { seg: 6, caps: false, w: hang, up: [0, 0, 1] });
  sway.jade.ellipsoid("gold", [0.119, 0.845, 0.172], [0.01, 0.012, 0.01], { seg: 8, rings: 5, w: hang });
  sway.jade.tube("sash", [[0.119, 0.842, 0.172], [0.122, 0.79, 0.178], [0.124, 0.73, 0.182]], (t) => 0.007 + t * 0.013,
    { seg: 10, w: hang, wave: (a) => 1 + 0.22 * Math.sin(a * 6) });
}

// ---------- 도포 자락: 앞 2폭 + 뒤 2폭(중앙 뒷트임). 좌우 다리를 각자 따라 열리며 보행이 살아난다 ----------
const SKIRT_TOP = 1.05, HEM = 0.43;
function skirtPoint(a, t, pad = 0) {
  const flare = t ** 0.82, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * (0.095 * Math.sin(a * 12 + 0.5) + 0.03 * Math.sin(a * 24));
  const rx = mix(0.142, 0.268, flare) * pleat + pad, rz = mix(c > 0 ? 0.107 : 0.11, c > 0 ? 0.2 : 0.23, flare) * pleat + pad;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(SKIRT_TOP, HEM + (c < 0 ? -0.025 : 0), t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}
// 각 폭(fl/fr/bl/br)을 해당 다리에 확실히 묶어 뒷트임이 걸음마다 좌우로 벌어지며 장화가 보이게 한다
const skirtWeights = (side) => (p) => {
  const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
  const isFront = side === "fl" || side === "fr";
  const isLeft = side === "fl" || side === "bl";
  const leg = smooth(0.02, 0.42, t) * (isFront ? 0.93 : 0.9);
  const knee = smooth(0.56, 0.42, p[1]) * 0.34;
  const upLeg = isLeft ? "LeftUpLeg" : "RightUpLeg";
  const shin = isLeft ? "LeftLeg" : "RightLeg";
  return [["Hips", 1 - leg], [upLeg, leg * (1 - knee)], [shin, leg * knee]];
};
const pleatShade = (p, t) => {
  const a = Math.atan2(p[0], p[2]);
  // 뒷트임 가장자리 쪽 음영을 살짝 깊게 잡아 입체감 강화
  const slitAO = p[2] < -0.04 ? 0.12 * Math.exp(-((p[0] / 0.035) ** 2)) * t : 0;
  return clamp(0.94 + t * (0.19 * Math.sin(a * 12 + 0.5) + 0.055 * Math.sin(a * 24)) - slitAO, 0.62, 1.12) * (1 - 0.24 * Math.exp(-t * 14));
};
function buildSkirt(b) {
  // 앞 2폭 + 뒤 2폭(PI 기준 ±0.055rad 트임 — 걸을 때 좌우로 갈라지며 흰 속자락·장화가 교차로 보인다)
  const panels = [
    [0.035, 1.5, "fl"],
    [-1.5, -0.035, "fr"],
    [1.56, PI - 0.055, "bl"],
    [PI + 0.055, TAU - 1.56, "br"],
  ];
  for (const [from, to, side] of panels) {
    const cols = 16, w = skirtWeights(side);
    const tOf = (p) => clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
    const sheet = (mat, ts, a0, a1, pad, extra = {}) => b.grid(mat,
      ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t, pad))), { w, ref: (m) => [0, m[1], 0], ...extra });
    sheet("robe", range(16, (t) => t), from, to, 0, { color: (p) => pleatShade(p, tOf(p)) });
    sheet("robeDark", range(8, (t) => t * 0.93), from, to, -0.006, { color: () => 0.68 }); // 안감
    sheet("trim", [0.885, 0.94, 1.004], from, to, 0.005, { uv: (p, j, i) => [i / 4.2, j / 2] });
    // 트임 가장자리 비단 선
    for (const [a, dir] of [[from, 1], [to, -1]])
      b.grid("trim", range(14, (t) => [0, 1].map((k) => skirtPoint(a + dir * k * 0.075, t * 0.91, 0.0065))),
        { w, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [j / 2.5, i] });
  }
  // 허리 뒤 겹자락 (어두운 남색 덧자락 + 비단 끝단: 뒤쪽 위 카메라에서 층감 극대화)
  for (const [from, to, side] of [[PI - 0.86, PI - 0.075, "bl"], [PI + 0.075, PI + 0.86, "br"]]) {
    const w = skirtWeights(side);
    const ts = range(8, (t) => t * 0.48);
    b.grid("robeDark", ts.map((t) => range(10, (u) => skirtPoint(mix(from, to, u), t, 0.015 + t * 0.012))),
      { w, ref: (m) => [0, m[1], 0], color: (p) => clamp(0.92 - ((SKIRT_TOP - p[1]) / 0.35) * 0.16, 0.68, 1.02) });
    const hemT = [0.43, 0.48];
    b.grid("trim", hemT.map((t) => range(10, (u) => skirtPoint(mix(from, to, u), t, 0.019 + t * 0.012))),
      { w, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [i / 3, j] });
    b.tube("gold", range(10, (u) => skirtPoint(mix(from, to, u), 0.48, 0.022 + 0.48 * 0.012)),
      () => 0.0034, { seg: 4, w, up: [0, 1, 0] });
  }
  // 앞 속자락(흰색)
  b.grid("inner", range(6, (t) => range(12, (u) => skirtPoint(mix(-0.55, 0.55, u), t * 0.78, -0.017))),
    { w: skirtWeights("fl"), ref: (m) => [0, m[1], 0], color: () => 0.86 });
  // 뒤 속자락(흰색): 중앙 뒷트임 사이로 살짝 비치며 좌우 걸음의 대비를 살린다
  b.grid("inner", range(6, (t) => range(10, (u) => skirtPoint(mix(PI - 0.36, PI + 0.36, u), t * 0.76, -0.018))),
    { w: (p) => {
      const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
      const leg = smooth(0.05, 0.48, t) * 0.55;
      const left = smooth(-0.04, 0.04, p[0]);
      return [["Hips", 1 - leg], ["LeftUpLeg", leg * left], ["RightUpLeg", leg * (1 - left)]];
    }, ref: (m) => [0, m[1], 0], color: (p) => clamp(0.9 - (SKIRT_TOP - p[1]) * 0.3, 0.65, 0.92) });
}

// ---------- 팔: 넉넉한 윗소매 → 가죽 비구 → 손 ----------
function buildArm(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const fore = side + "ForeArm", arm = side + "Arm", shoulder = side + "Shoulder";
  const armW = (p) => {
    const top = smooth(1.475, 1.385, p[1]) + smooth(0.19, 0.25, p[0] * s) * 0.5, sh = clamp(top, 0, 1);
    const el = smooth(1.2, 1.085, p[1]);
    return [["Spine2", (1 - sh) * 0.45], [shoulder, (1 - sh) * 0.55], [arm, sh * (1 - el)], [fore, sh * el]];
  };
  const path = spline([[s * 0.13, 1.45, -0.004], [s * 0.19, 1.45, -0.004], [s * 0.232, 1.39, -0.004], [s * 0.248, 1.27, -0.006],
    [s * 0.262, 1.14, -0.006], [s * 0.268, 1.07, -0.002], [s * 0.272, 1.025, 0]], 5);
  const radius = (p) => sample([[1.0, 0.039], [1.035, 0.049], [1.075, 0.072], [1.14, 0.066], [1.2, 0.058], [1.3, 0.055],
    [1.39, 0.054], [1.45, 0.048], [1.47, 0.03]], p[1])[0];
  const fold = (a, y) => 1 + Math.sin(y * 150 + a * 2) * 0.06 * Math.exp(-(((y - 1.12) / 0.07) ** 2)) + Math.sin(a * 5 + y * 20) * 0.035;
  b.tube("robe", path, (t, i) => radius(path[i]) * (i < 3 ? 0.72 + i * 0.1 : 1), {
    seg: 18, caps: false, up: [0, 0, 1], w: armW, wave: (a, t) => fold(a, path[Math.round(t * (path.length - 1))][1]),
    color: (p) => clamp(1 + Math.sin(p[1] * 150) * 0.15 * Math.exp(-(((p[1] - 1.12) / 0.07) ** 2)), 0.74, 1.1),
  });
  // 소매 끝단
  const cuffAt = (y, r) => range(18, (t) => [s * 0.271 + Math.cos(t * TAU) * r, y, Math.sin(t * TAU) * r]);
  b.grid("trim", [cuffAt(1.05, 0.068), cuffAt(1.035, 0.056), cuffAt(1.02, 0.045)], { w: armW, uv: (p, j, i) => [i / 4.5, j / 2] });
  // 비구(팔목 보호대)
  const bracer = spline([[s * 0.265, 1.085, -0.003], [s * 0.272, 1.01, 0], [s * 0.277, 0.945, 0.006], [s * 0.279, 0.9, 0.009]], 4);
  const bw = () => [[fore, 1]];
  const br = (y) => sample([[0.895, 0.031], [0.95, 0.034], [1.05, 0.045], [1.09, 0.044]], y)[0];
  b.tube("leather", bracer, (t, i) => br(bracer[i][1]), { seg: 14, caps: false, up: [0, 0, 1], w: bw });
  for (const y of [0.915, 0.985, 1.055]) {
    const x = s * sample([[0.915, 0.278], [0.985, 0.2735], [1.055, 0.268]], y)[0], r = br(y) + 0.003;
    b.tube("gold", range(16, (t) => [x + Math.cos(t * TAU) * r, y, 0.003 + Math.sin(t * TAU) * r]), () => 0.0038,
      { seg: 4, caps: false, w: bw, up: [0, 1, 0] });
  }
  for (let i = 0; i < 3; i++) { // 가죽끈 X자 매듭
    const y = 0.93 + i * 0.04;
    for (const d of [1, -1])
      b.tube("leatherDark", [[s * (0.277 + br(y) + 0.002), y, -0.014 * d], [s * (0.275 + br(y) + 0.004), y + 0.024, 0.02 * d]],
        () => 0.0028, { seg: 4, w: bw, up: [0, 1, 0] });
  }
  buildHand(b, s);
  // 어깨 견갑 (왼쪽 어깨 = +x): 겹쳐 내려오는 가죽판 + 흑칠 중심 + 금테
  if (s > 0) {
    const pw = () => [[shoulder, 0.35], [arm, 0.65]];
    for (let i = 0; i < 3; i++) {
      const cx = 0.214 + i * 0.015, cy = 1.438 - i * 0.052, rx = 0.086 - i * 0.004, rz = 0.09 - i * 0.005;
      const rows = range(6, (v) => range(14, (u) => {
        const a = mix(-PI * 0.54, PI * 0.54, u), e = mix(0.04, 1.72, v);
        const ridge = Math.exp(-(((u - 0.5) / 0.18) ** 2)) * 0.008;
        return [cx + Math.sin(e) * (rx + ridge) * Math.cos(a * 0.35), cy + Math.cos(e) * 0.066 - 0.008, Math.sin(a) * rz * (0.56 + 0.44 * Math.sin(e))];
      }));
      b.grid(i === 1 ? "leatherDark" : "leather", rows, { w: pw, ref: [cx - 0.05, cy - 0.06, 0] });
      b.tube("gold", rows[rows.length - 1], () => 0.0048, { seg: 4, w: pw, up: [0, 1, 0] });
      for (const u of [2, 12]) b.ellipsoid("gold", rows[4][u], [0.007, 0.007, 0.007], { seg: 6, rings: 4, w: pw });
    }
  }
}

// ---------- 다리: 바지 + 무릎 높이 가죽 장화 (뒤꿈치·장식 강화) ----------
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const w = (p) => { const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]); return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]]; };
  const path = spline([[s * 0.085, 0.985, 0], [s * 0.092, 0.82, 0.004], [s * 0.094, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [s * 0.094, 0.43, 0], [s * 0.094, 0.36, 0]], 4);
  b.tube("trousers", path, (t, i) => sample([[0.36, 0.052], [0.41, 0.076], [0.47, 0.067], [0.52, 0.058], [0.66, 0.06], [0.85, 0.067],
    [0.985, 0.064]], path[i][1])[0], {
    seg: 14, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.05 * Math.sin(a * 4 + t * 28) * smooth(0.55, 0.85, t),
  });
  const sw = footWeights(s);
  const x = s * 0.094;
  const boot = spline([[x, 0.42, 0], [x, 0.33, -0.004], [x, 0.22, -0.004], [x, 0.13, -0.006], [x, 0.075, -0.004]], 4);
  const br = (y) => sample([[0.07, 0.049], [0.13, 0.046], [0.24, 0.058], [0.34, 0.065], [0.42, 0.063]], y)[0];
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]), { seg: 14, caps: false, w: sw });
  const loop = (mat, y, extra, r) => b.tube(mat, range(16, (t) => [x + Math.cos(t * TAU) * (br(y) + extra), y,
    Math.sin(t * TAU) * (br(y) + extra) - 0.003]), () => r, { seg: 5, caps: false, w: sw, up: [0, 1, 0] });
  loop("leather", 0.415, 0.005, 0.012); loop("gold", 0.402, 0.009, 0.0035);
  loop("leather", 0.29, 0.003, 0.0075); loop("leather", 0.17, 0.003, 0.0075);
  // 장화 뒤쪽 세로 가죽띠 + 뒤꿈치 금장식 (보행 시 뒤에서 발 들림이 뚜렷하게 읽히도록)
  b.tube("leather", [[x, 0.405, -0.066], [x, 0.28, -0.064], [x, 0.14, -0.053], [x, 0.075, -0.058]],
    () => 0.007, { seg: 4, w: sw, up: [1, 0, 0] });
  b.ellipsoid("gold", [x, 0.085, -0.061], [0.022, 0.009, 0.006], { seg: 8, rings: 4, w: sw });
  for (const y of [0.29, 0.17]) b.ellipsoid("gold", [x + s * (br(y) + 0.008), y, 0.004], [0.006, 0.012, 0.012], { seg: 6, rings: 4, w: sw });
  buildFoot(b, s, sw);
}

// ---------- 머리카락: 두피 + 쓸어올린 결 + 앞머리 + 볼륨감 있는 뒷머리 (폴리곤 대폭 최적화) ----------
const HAIRLINE = [[0, 1.813], [22, 1.81], [42, 1.798], [56, 1.782], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.627], [180, 1.62]];
const KNOT = [0, 1.872, -0.062];
function buildHair(b, sway) {
  const head = () => [["Head", 1]];
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const cols = 48;
  const scalp = [0, 0.08, 0.2, 0.36, 0.56, 0.76, 0.92, 1].map((t, j) => range(cols, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    const lift = 0.0014 + smooth(0, 0.2, t) * 0.0105 + Math.sin(a * 25 + t * 4) * 0.0016 * Math.min(1, j);
    return headPoint(a, y, lift, false);
  }));
  b.grid("hair", scalp, { w: head, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 6, j / 7] });
  const rnd = random(31);
  const lock = (mat, pts, radius, w = head, steps = 3, up = [1, 0, 0], into = b, seg = 5) => {
    const path = spline(pts, steps);
    into.tube(mat, path, radius, { seg, w, up, uv: (p, j, i) => [i / seg + pts[1][0] * 7, j / path.length] });
  };
  const flat = (width, thick) => (t) => {
    const k = Math.max(0.06, Math.sin(PI * (0.14 + t * 0.86)) ** 0.7);
    return [width * k, thick * k];
  };
  // 헤어라인에서 상투로 쓸어 올린 결 (더 넓고 매끈한 28가닥으로 결 살리면서 폴리곤 절감)
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * TAU - PI + (rnd() - 0.5) * 0.08, y0 = lineAt(a) + 0.004;
    const mid = headPoint(a * 0.93, mix(y0, 1.869, 0.45), 0.0145, false);
    const near = headPoint(a * 0.85, mix(y0, 1.869, 0.8), 0.0165, false);
    lock("hair", [headPoint(a, y0, 0.004, false), mid, near, [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.02]],
      flat(0.013, 0.0042), head, 3, [Math.cos(a), 0, -Math.sin(a)], b, 5);
  }
  // 상투 고무줄 뭉치와 속발관
  b.ellipsoid("hair", [0, 1.888, -0.07], [0.039, 0.033, 0.041], { w: head, seg: 16, rings: 8 });
  const crownRing = (y, rx, rz) => range(18, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.008, -0.07 + Math.cos(t * TAU) * rz]);
  b.grid("gold", [crownRing(1.884, 0.043, 0.045), crownRing(1.906, 0.039, 0.041), crownRing(1.928, 0.031, 0.031)], { w: head });
  for (const y of [1.884, 1.928]) b.tube("gold", crownRing(y, y > 1.9 ? 0.031 : 0.044, y > 1.9 ? 0.031 : 0.046), () => 0.0034,
    { seg: 4, caps: false, w: head, up: [0, 1, 0] });
  b.ellipsoid("jade", [0, 1.902, -0.028], [0.011, 0.014, 0.006], { seg: 8, rings: 5, w: head });
  b.ellipsoid("hair", [0, 1.93, -0.07], [0.024, 0.02, 0.024], { seg: 10, rings: 6, w: head });
  // 옥비녀 (양 끝 옥구슬 + 금비녀)
  b.tube("gold", [[-0.074, 1.908, -0.07], [0.074, 1.908, -0.07]], () => 0.0044, { seg: 6, w: head, up: [0, 1, 0] });
  for (const s of [-1, 1]) b.ellipsoid("jade", [s * 0.078, 1.908, -0.07], [0.01, 0.01, 0.01], { seg: 8, rings: 5, w: head });
  // 앞머리: 가르마에서 양쪽 뺨 옆으로 흘러내린다
  for (const s of [-1, 1]) {
    const L = (pts, w, t) => lock("hair", pts.map(([x, y, z]) => [s * x, y, z]), flat(w, t), head, 5, [1, 0, 0], b, 5);
    L([[0.012, 1.848, 0.07], [0.046, 1.832, 0.083], [0.076, 1.79, 0.07], [0.088, 1.725, 0.052], [0.087, 1.66, 0.05], [0.08, 1.648, 0.058]], 0.0095, 0.0032);
    L([[0.004, 1.852, 0.068], [0.035, 1.842, 0.084], [0.066, 1.812, 0.078], [0.084, 1.765, 0.058], [0.093, 1.71, 0.034]], 0.01, 0.0032);
    L([[0.022, 1.846, 0.072], [0.058, 1.82, 0.084], [0.079, 1.768, 0.072], [0.084, 1.71, 0.067], [0.076, 1.668, 0.072]], 0.0048, 0.002);
    L([[0.074, 1.79, 0.03], [0.086, 1.745, 0.026], [0.087, 1.69, 0.022], [0.082, 1.64, 0.02]], 0.0085, 0.0032);
  }
  // 가르마에서 관자놀이로 비껴 넘긴 앞머리
  const onHead = (s, pts) => pts.map(([deg, y, pad]) => headPoint(s * deg * PI / 180, y, pad, false));
  for (const s of [-1, 1]) {
    lock("hair", onHead(s, [[1, 1.858, 0.008], [14, 1.838, 0.008], [30, 1.822, 0.008], [46, 1.802, 0.008], [60, 1.772, 0.008], [68, 1.735, 0.008], [70, 1.7, 0.007]]),
      flat(0.013, 0.0034), head, 4, [0, 1, 0], b, 5);
    lock("hair", onHead(s, [[2, 1.852, 0.006], [16, 1.827, 0.006], [28, 1.808, 0.006], [38, 1.792, 0.006], [50, 1.772, 0.007], [60, 1.744, 0.007]]),
      flat(s > 0 ? 0.0095 : 0.008, 0.0026), head, 4, [0, 1, 0], b, 5);
    lock("hair", onHead(s, [[30, 1.85, 0.012], [52, 1.822, 0.012], [68, 1.786, 0.012], [76, 1.748, 0.011], [78, 1.705, 0.01]]),
      flat(0.0145, 0.0042), head, 4, [0, 1, 0], b, 5);
  }
  // 뒤로 길게 늘어뜨린 머리 다발 (넓은 층감 리본 18가닥: 폴리곤 18,240 → ~5,800 tris, 실루엣은 더 풍성!)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU, r = i % 3 === 0 ? 0.5 : 1, jx = Math.sin(a) * r, jz = Math.cos(a) * r;
    const isOuter = i % 3 === 1;
    const end = isOuter ? 1.19 + rnd() * 0.16 : 1.24 + rnd() * 0.15;
    lock("hair", [
      [jx * 0.018, 1.892, -0.08 + jz * 0.014],
      [jx * 0.036, 1.89 + jz * 0.012, -0.14],
      [jx * 0.056, 1.8, -0.184 + jz * 0.02],
      [jx * 0.072, 1.65, -0.188 + jz * 0.02],
      [jx * 0.08 + (rnd() - 0.5) * 0.022, 1.48, -0.186 + jz * 0.022],
      [jx * 0.068 + (rnd() - 0.5) * 0.04, end + 0.11, -0.19 + jz * 0.018],
      [jx * 0.048, end, -0.2],
    ], flat(isOuter ? 0.024 + rnd() * 0.006 : 0.028 + rnd() * 0.006, 0.0085), head, 4, [1, 0, 0], sway.tail, 6);
  }
  // 붉은 머리끈 & 금 테두리 고리
  b.tube("sash", range(18, (t) => [Math.sin(t * TAU) * 0.034, 1.891 + Math.cos(t * TAU) * 0.032, -0.108 - Math.cos(t * TAU) * 0.004]),
    () => 0.009, { seg: 6, caps: false, w: head, up: [0, 0, 1] });
  b.tube("gold", range(18, (t) => [Math.sin(t * TAU) * 0.036, 1.891 + Math.cos(t * TAU) * 0.034, -0.12 - Math.cos(t * TAU) * 0.004]),
    () => 0.003, { seg: 4, caps: false, w: head, up: [0, 0, 1] });
  // 붉은 머리끈 꼬리 2가닥 + 끝단 금장식 (뒤쪽 위 카메라에서 좌우 흔들림이 극대화된다)
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.022, 1.89, -0.116], [s * 0.056, 1.855, -0.195], [s * 0.088, 1.76, -0.242],
      [s * 0.104, 1.63, -0.244], [s * (0.115 + s * 0.012), 1.49 + s * 0.045, -0.258]], 5);
    sway.ribbon.grid("sash", path.map((p, i) => {
      const half = 0.01 + Math.sin((i / path.length) * PI) * 0.008 + (i / path.length) * 0.007;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1] + u * half * 0.2 * s, p[2] - (u ? 0 : 0.003)]);
    }), { w: head, ref: (m) => [m[0], m[1], 0] });
    const tip = path[path.length - 1];
    sway.ribbon.ellipsoid("gold", [tip[0], tip[1] - 0.01, tip[2]], [0.009, 0.012, 0.006], { seg: 6, rings: 4, w: head });
  }
}

// ---------- 삿갓 (위장할 때만) ----------
function buildSatgat(b) {
  const w = () => [["Head", 1]];
  const cone = [[0.36, 1.8], [0.29, 1.846], [0.2, 1.9], [0.1, 1.972], [0.012, 2.02]];
  const ring = (r, y) => range(32, (t) => [Math.cos(t * TAU) * r, y, Math.sin(t * TAU) * r]);
  b.grid("bamboo", cone.map(([r, y]) => ring(r, y)), { ref: [0, 1.67, 0], w, uv: (p, j, i) => [i / 5.5, j / 4] });
  b.grid("wood", [[0.355, 1.794], [0.24, 1.852], [0.11, 1.9]].map(([r, y]) => ring(r, y)), { w, ref: [0, 2.17, 0] });
  for (const [r, y] of [[0.36, 1.8], [0.2, 1.902]]) b.tube("wood", ring(r + 0.003, y), () => 0.006, { seg: 5, caps: false, w, up: [0, 1, 0] });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    b.tube("wood", cone.map(([r, y]) => [Math.cos(a) * (r + 0.002), y + 0.003, Math.sin(a) * (r + 0.002)]), () => 0.0034, { seg: 4, w });
  }
  b.ellipsoid("wood", [0, 2.026, 0], [0.024, 0.018, 0.024], { seg: 10, rings: 6, w });
}

// ---------- 조립 · 내보내기 ----------
export function buildAll() {
  const body = make(), blink = make(), satgat = make();
  const sway = { tail: make(), ribbon: make(), sash_l: make(), sash_r: make(), jade: make() };
  buildTorso(body); buildBelt(body, { sash_l: sway.sash_r, sash_r: sway.sash_l, jade: sway.jade }); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHead(body, blink); buildHair(body, sway); buildSatgat(satgat);
  return { body, blink, satgat, ...Object.fromEntries(Object.entries(sway).map(([k, b]) => ["sway_" + k, b])) };
}

writeHero("hero_player_skinned", buildAll(), { generator: "ganghohaeng hero-player.mjs" });
