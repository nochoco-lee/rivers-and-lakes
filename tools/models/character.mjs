// character.mjs — 인물 모델.
// 약 6등신, 겹깃(우임) 도포 + 늘어지는 넓은 소매 + 앞뒤로 갈라진 자락 + 바지·가죽신.
// 게임 쪽 계약: leg_l/leg_r, arm_l/arm_r, upper, skirt_f/skirt_b, skin, torso와
// PERSON_STYLES의 변형 노드 이름. 재질 robe/trim/belt/legs/hair/skin은 인스턴스별로 색을 입힌다.
import { Part, add, mix, mul, norm, sample, spline, sub } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const W = 0xffffff, DARK = 0x1c1410, GOLD = 0xd9b13d, RED = 0xb8322a;
const PIVOT = { skirt: 1.04, arm: [0.243, 1.43], leg: [0.095, 0.92] };
// 관절 위치 (각각 어깨·고관절 기준)
const ELBOW = [0.042, -0.31, -0.004], KNEE = [0, -0.43, 0.008];
const TAU = Math.PI * 2;

// ---------- 몸통 ----------
// [y, 반폭 x, 반깊이 z]
const TORSO = [
  [0.99, 0.148, 0.11], [1.06, 0.134, 0.1], [1.16, 0.158, 0.117], [1.28, 0.198, 0.136],
  [1.37, 0.224, 0.134], [1.44, 0.232, 0.113], [1.485, 0.188, 0.095], [1.515, 0.124, 0.08], [1.535, 0.064, 0.064],
];
// 머리는 목(NECK)을 기준으로 줄여 약 6.5등신을 만든다. NECK은 고개를 돌리는 관절이기도 하다
const NECK = [0, 1.54, 0], HEAD_SCALE = 0.83, NECK_LIFT = 0.03;
const superRing = (y, rx, rz, seg = 18, n = 2.5) => Array.from({ length: seg }, (_, i) => {
  const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
  return [rx * Math.sign(s) * Math.abs(s) ** (2 / n), y, rz * Math.sign(c) * Math.abs(c) ** (2 / n)];
});
const torsoFront = (x, y, pad = 0.008) => {
  const [rx, rz] = sample(TORSO, y);
  return rz * Math.max(0, 1 - Math.min(1, Math.abs(x) / rx) ** 2.5) ** (1 / 2.5) + pad;
};
// 가슴 표면을 따라 붙는 띠: points = [[x, y], ...]
function ribbon(part, points, width, color, pad = 0.01, surface = torsoFront) {
  const pts = spline(points.map(([x, y]) => [x, y, 0]), 3);
  const rows = pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const side = [-t[1], t[0], 0];
    return [-1, 0, 1].map((k) => {
      const q = add(p, mul(side, (k * width) / 2));
      return [q[0], q[1], surface(q[0], q[1], pad + (k === 0 ? 0.004 : 0))];
    });
  });
  part.grid(rows, color, { ref: [0, 1.25, -1] });
}

function buildTorso() {
  const torso = new Part();
  torso.loft(TORSO.map(([y, rx, rz]) => superRing(y, rx, rz)), W, { capStart: false });
  const collar = new Part();
  // 겉깃: 왼 깃이 오른쪽 옆구리로 여며지는 y자
  ribbon(collar, [[0.062, 1.515], [0.035, 1.43], [-0.02, 1.33], [-0.085, 1.2], [-0.128, 1.08]], 0.042, W, 0.016);
  ribbon(collar, [[-0.062, 1.515], [-0.04, 1.44], [-0.005, 1.36]], 0.042, W, 0.012);
  collar.loft([superRing(1.52, 0.082, 0.076, 14, 2), superRing(1.555, 0.063, 0.06, 14, 2)], W,
    { capStart: false, capEnd: false });
  const inner = new Part(); // 속옷 흰 깃
  ribbon(inner, [[0.031, 1.515], [0.01, 1.44], [-0.02, 1.385]], 0.022, 0xf2efe6, 0.009);
  ribbon(inner, [[-0.031, 1.515], [-0.012, 1.455], [0.012, 1.41]], 0.022, 0xf2efe6, 0.006);
  return { torso, collar, inner };
}

function buildBelt() {
  const belt = new Part();
  belt.loft([superRing(1.015, 0.158, 0.12), superRing(1.028, 0.164, 0.126),
    superRing(1.1, 0.158, 0.121), superRing(1.112, 0.15, 0.113)], W, { capStart: false, capEnd: false });
  // 매듭과 늘어진 띠 자락
  belt.blob([0.035, 1.062, 0.135], 0.032, 0.028, 0.022, W, 8, 5);
  for (const [x0, x1, y1] of [[0.022, 0.012, 0.7], [0.052, 0.075, 0.76]])
    belt.tube(spline([[x0, 1.05, 0.135], [(x0 + x1) / 2, 0.9, 0.18], [x1, y1, 0.245]], 3),
      [[0.019, 0.006]], W, { seg: 6 });
  const disc = new Part();
  disc.lathe([[0.01, -0.007], [0.033, -0.007], [0.033, 0.007], [0.01, 0.007]], 0x7fc4a4, { seg: 10 });
  const out = new Part(); // 옥패와 술
  out.tube([[-0.09, 1.04, 0.128], [-0.105, 0.9, 0.175]], 0.004, RED, { seg: 4 });
  out.merge(disc, { r: [Math.PI / 2, 0, 0], t: [-0.107, 0.875, 0.18] });
  out.tube([[-0.109, 0.845, 0.184], [-0.116, 0.74, 0.21]], [0.007, 0.018], RED, { seg: 6 });
  return { belt, jade: out };
}

// ---------- 자락: 앞판·뒤판이 다리를 따라 따로 흔들린다 ----------
function skirtPoint(a, t, scale = 1) {
  const flare = Math.pow(t, 1.15);
  const pleat = 1 + 0.1 * t * Math.cos(a * 11);
  return [Math.sin(a) * mix(0.152, 0.272, flare) * pleat * scale,
    mix(1.05, 0.34, t) - PIVOT.skirt,
    Math.cos(a) * mix(0.12, 0.245, flare) * pleat * scale];
}
function skirtPanel(from, to, scale) {
  const panel = new Part(), hem = new Part();
  const cols = 20;
  const row = (t, s) => Array.from({ length: cols + 1 }, (_, i) => skirtPoint(mix(from, to, i / cols), t, s));
  panel.grid([0, 0.12, 0.3, 0.5, 0.7, 0.86, 1].map((t) => row(t, scale)),
    (j, i) => (i % 4 === 2 ? 0xe4e4e4 : W), { ref: [0, -0.3, 0] });
  hem.grid([row(0.9, scale * 1.018), row(1.012, scale * 1.022)], W, { ref: [0, -0.3, 0] });
  return { panel, hem };
}
function buildSkirt() {
  const d = Math.PI / 180;
  const f = skirtPanel(-102 * d, 102 * d, 1);
  const b = skirtPanel(78 * d, 282 * d, 0.975);
  // 앞섶: 깃에서 이어지는 세로 선
  const rows = [0, 0.2, 0.4, 0.6, 0.8, 0.92].map((t) =>
    [skirtPoint(-0.62, t, 1.028), skirtPoint(-0.5, t, 1.028)]);
  f.hem.grid(rows, W, { ref: [0, -0.3, 0] });
  return { f, b };
}

// ---------- 소매·팔·손 (원점 = 어깨) ----------
function sleeveRing(c, rx, rz, drape, seg = 14) {
  return Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * TAU, s = Math.sin(a), k = Math.max(0, -s);
    return [c[0] + Math.cos(a) * rx, c[1] - drape * k * k, c[2] + s * rz];
  });
}
function buildArm(sx) {
  const sleeve = new Part(), lower = new Part(), cuff = new Part(), hand = new Part();
  const st = [ // [중심, 반폭, 반깊이, 처짐]: 첫 고리는 몸통 안에서 시작해 어깨선을 잇는다
    [[-0.078, -0.012, 0], 0.012, 0.035, 0], [[-0.04, 0.018, 0], 0.046, 0.058, 0],
    [[0.003, 0.004, 0], 0.056, 0.068, 0], [[0.022, -0.06, 0], 0.056, 0.07, 0],
    [[0.032, -0.18, 0], 0.055, 0.07, 0], [[0.042, -0.31, -0.004], 0.065, 0.086, 0.015],
    [[0.052, -0.43, -0.012], 0.084, 0.112, 0.07], [[0.058, -0.51, -0.016], 0.094, 0.124, 0.13],
  ];
  const rings = st.map(([c, rx, rz, dr]) => sleeveRing([c[0] * sx, c[1], c[2]], rx, rz, dr));
  sleeve.loft(rings.slice(0, 6), W, { capEnd: false }); // 위팔
  lower.loft(rings.slice(5), W, { capStart: false, capEnd: false }); // 아래팔
  lower.blob([ELBOW[0] * sx, ELBOW[1], ELBOW[2]], 0.063, 0.083, 0.083, W, 12, 7); // 굽혀도 틈이 없게
  const lip = (ring, center, s, dy) => ring.map((p) => [center + (p[0] - center) * s, p[1] + dy, p[2] * s]);
  const end = rings[rings.length - 1], cx = 0.058 * sx;
  cuff.grid([lip(end, cx, 1.035, 0.052), lip(end, cx, 1.06, -0.004), lip(end, cx, 0.9, 0.006)], W,
    { closed: true });
  // 소매 안쪽 그늘
  lower.grid([lip(end, cx, 0.92, 0.004), sleeveRing([0.045 * sx, -0.4, -0.01], 0.03, 0.035, 0)],
    0x777777, { closed: true });
  // 손목·손바닥·손가락·엄지
  hand.tube([[0.046 * sx, -0.36, 0], [0.054 * sx, -0.56, 0.008]], [0.033, 0.026], W, { seg: 8 });
  hand.tube(spline([[0.054 * sx, -0.55, 0.008], [0.056 * sx, -0.6, 0.012],
    [0.054 * sx, -0.648, 0.022], [0.048 * sx, -0.672, 0.042]], 2),
    [[0.022, 0.027], [0.024, 0.038], [0.025, 0.043], [0.024, 0.041], [0.021, 0.038], [0.018, 0.033], [0.012, 0.022]],
    W, { seg: 8 });
  hand.tube([[0.05 * sx, -0.575, 0.035], [0.042 * sx, -0.61, 0.064], [0.034 * sx, -0.635, 0.062]],
    [0.017, 0.014, 0.009], W, { seg: 6 });
  return { sleeve, lower, cuff, hand };
}

// ---------- 다리 (원점 = 고관절) ----------
function buildLeg() {
  const thigh = new Part(), leg = new Part(); // leg = 무릎 아래
  thigh.tube([[0, 0.02, 0], [0, -0.18, 0.004], KNEE], [0.066, 0.072, 0.056], W, { seg: 10 });
  leg.blob(KNEE, 0.057, 0.057, 0.057, W, 10, 6);
  leg.tube([KNEE, [0, -0.61, 0], [0, -0.705, 0]], [0.058, 0.082, 0.05], W, { seg: 10 });
  const boot = 0x5a5250;
  leg.tube([[0, -0.69, 0], [0, -0.775, -0.004], [0, -0.855, -0.01]], [0.06, 0.05, 0.05], boot, { seg: 10 });
  leg.lathe([[0.064, -0.712], [0.067, -0.682], [0.054, -0.674]], 0xc8c0b0, { seg: 10 }); // 목단
  leg.tube([[0, -0.868, -0.065], [0, -0.868, -0.03], [0, -0.877, 0.045], [0, -0.884, 0.11], [0, -0.858, 0.158]],
    [[0.036, 0.038], [0.056, 0.048], [0.058, 0.042], [0.048, 0.03], [0.016, 0.014]], boot, { seg: 10 });
  leg.rbox(0.096, 0.018, 0.17, 0.007, 0xc4bcb0, 0, -0.907, 0.022); // 흰 신바닥
  return { thigh, shin: leg };
}

// ---------- 머리 ----------
// [y, 반폭, 앞 깊이, 뒤 깊이]
const HEAD = [
  [1.562, 0.024, 0.052, 0.01], [1.585, 0.07, 0.105, 0.052], [1.625, 0.108, 0.13, 0.095],
  [1.675, 0.132, 0.14, 0.128], [1.725, 0.14, 0.14, 0.148], [1.785, 0.141, 0.14, 0.153],
  [1.838, 0.126, 0.126, 0.14], [1.877, 0.094, 0.095, 0.107], [1.902, 0.034, 0.036, 0.04],
];
const headPoint = (a, y, s = 1, pad = 0) => {
  const [rx, rf, rb] = sample(HEAD, y), c = Math.cos(a);
  return [Math.sin(a) * (rx * s + pad), y, c * ((c > 0 ? rf : rb) * s + pad)];
};
const faceZ = (x, y, pad = 0.002) => {
  const [rx, rf] = sample(HEAD, y);
  return rf * Math.sqrt(Math.max(0, 1 - Math.min(1, x / rx) ** 2)) + pad;
};

// 피부 음영(정점 색): 볼 홍조, 눈두덩·콧방울 옆·턱 밑 그늘
function skinShade(p) {
  const [x, y, z] = p, ax = Math.abs(x);
  const near = (cx, cy, rx, ry) => z > 0 ? Math.max(0, 1 - Math.hypot((ax - cx) / rx, (y - cy) / ry)) : 0;
  const cheek = near(0.082, 1.668, 0.05, 0.035), socket = near(0.05, 1.722, 0.052, 0.028),
    side = near(0.022, 1.685, 0.02, 0.035), jaw = Math.max(0, Math.min(1, (1.6 - y) / 0.04));
  const dim = 1 - socket * 0.12 - side * 0.1 - jaw * 0.12;
  const c = [255 * dim, 255 * dim * (1 - cheek * 0.17), 255 * dim * (1 - cheek * 0.18)].map(Math.round);
  return (c[0] << 16) | (c[1] << 8) | c[2];
}

function buildHeadBase() {
  const skin = new Part();
  const ys = Array.from({ length: 17 }, (_, j) => HEAD[0][0] + (HEAD[HEAD.length - 1][0] - HEAD[0][0]) * (j / 16));
  skin.grid(ys.map((y) => Array.from({ length: 28 }, (_, i) => headPoint((i / 28) * TAU, y))),
    (j, i, p) => skinShade(p), { closed: true });
  skin.tube([[0, 1.47, -0.004], [0, 1.54, 0], [0, 1.61, 0.008]], [0.062, 0.052, 0.056], W, { seg: 10 });
  // 코
  const top = [0, 1.722, faceZ(0, 1.722, 0)], tip = [0, 1.678, faceZ(0, 1.678, 0.028)],
    base = [0, 1.665, faceZ(0, 1.665, 0)];
  for (const s of [-1, 1]) {
    const wing = [s * 0.02, 1.67, faceZ(0.02, 1.67, 0)];
    skin.tri(top, wing, tip, W); skin.tri(wing, base, tip, W);
    skin.blob([s * 0.141, 1.705, -0.008], 0.018, 0.036, 0.026, 0xf4e4e0, 8, 5); // 귀
  }
  return { skin };
}

// 얼굴 생김새 4종. 게임은 그중 하나만 남긴다
const FACES = {
  face: { brow: 0x241a14, browW: 0.0105, browY: [1.743, 1.754, 1.75], eye: 0.0085, lip: [0x96483f, 0xb4685c] },
  face_f: { brow: 0x3a2a20, browW: 0.006, browY: [1.744, 1.759, 1.751], eye: 0.0096, lip: [0xb03a40, 0xd05a58], lash: true },
  face_stern: { brow: 0x1a120c, browW: 0.0125, browY: [1.734, 1.75, 1.762], eye: 0.0065, lip: [0x84403a, 0xa45e54], frown: 0.005 },
  face_old: { brow: 0x8a8378, browW: 0.009, browY: [1.745, 1.752, 1.741], eye: 0.0052, lip: [0x8a5a50, 0xa87268], lines: true, frown: 0.003 },
};
function buildFace(o) {
  const face = new Part();
  const stroke = (pts, width, color, pad) => ribbon(face, pts, width, color, pad,
    (x, y, p) => faceZ(Math.abs(x), y, p));
  for (const s of [-1, 1]) {
    const x = s * 0.05, h = o.eye * 1.1;
    face.blob([x, 1.713, faceZ(0.05, 1.713, -0.002)], 0.0195, h, 0.005, 0xf2ece4, 10, 6); // 흰자
    face.blob([x - s * 0.001, 1.7125, faceZ(0.05, 1.713, 0.0022)], o.eye, o.eye, 0.0025, 0x3a2416, 10, 6); // 홍채
    face.blob([x - s * 0.001, 1.7125, faceZ(0.05, 1.713, 0.0042)], o.eye * 0.5, o.eye * 0.55, 0.0012, DARK, 8, 5);
    face.blob([x + s * 0.003, 1.7125 + o.eye * 0.4, faceZ(0.05, 1.716, 0.0058)], 0.0022, 0.0022, 0.001, W, 5, 3);
    stroke([[s * 0.029, 1.713 + h * 0.35], [s * 0.05, 1.713 + h * 1.05], [s * 0.071, 1.713 + h * 0.45],
      ...(o.lash ? [[s * 0.08, 1.713 + h * 0.75]] : [])], o.lash ? 0.0062 : 0.0048, 0x1c120c, 0.0065); // 윗눈꺼풀
    const [b0, b1, b2] = o.browY;
    stroke([[s * 0.02, b0], [s * 0.04, (b0 + b1) / 2 + 0.002], [s * 0.062, b1]], o.browW, o.brow, 0.004);
    stroke([[s * 0.06, b1], [s * 0.078, (b1 + b2) / 2 + 0.001], [s * 0.094, b2 - 0.003]], o.browW * 0.62, o.brow, 0.004);
    if (o.lines) { // 눈가·팔자 주름
      stroke([[s * 0.078, 1.712], [s * 0.098, 1.706]], 0.0028, 0xa8705a, 0.002);
      stroke([[s * 0.028, 1.672], [s * 0.042, 1.648], [s * 0.046, 1.627]], 0.0034, 0xa8705a, 0.002);
    }
  }
  if (o.lines) for (const y of [1.776, 1.793])
    stroke([[-0.05, y], [0, y + 0.004], [0.05, y]], 0.0028, 0xa8705a, 0.002);
  const f = o.frown || 0;
  stroke([[-0.029, 1.632 - f], [-0.01, 1.6375], [0, 1.635], [0.01, 1.6375], [0.029, 1.632 - f]], 0.0068, o.lip[0], 0.003);
  stroke([[-0.021, 1.627 - f], [0, 1.6235], [0.021, 1.627 - f]], 0.0085, o.lip[1], 0.0028);
  return face;
}

// 머리를 덮는 껍질. line = [[|각도(도)|, 헤어라인 y], ...]
const HAIRLINE = [[0, 1.815], [32, 1.808], [58, 1.772], [76, 1.718], [100, 1.73], [126, 1.635], [180, 1.605]];
function shell(part, line, scale, color, top = 1.905) {
  const n = 24;
  const rows = [];
  const lineAt = (i) => {
    let a = (i / n) * TAU; if (a > Math.PI) a -= TAU;
    return [a, sample(line, Math.abs(a) * 180 / Math.PI)[0]];
  };
  rows.push(Array.from({ length: n }, (_, i) => { const [a, y] = lineAt(i); return headPoint(a, y, 1.005); }));
  for (const t of [0, 0.2, 0.42, 0.64, 0.82, 0.95])
    rows.push(Array.from({ length: n }, (_, i) => {
      const [a, y] = lineAt(i);
      return headPoint(a, mix(y, top, t), scale, 0.006);
    }));
  rows.push(Array.from({ length: n }, () => [0, top + (scale - 1) * 0.17 + 0.008, -0.01]));
  part.grid(rows, color, { closed: true });
  return part;
}
const hairShade = (j, i) => (i % 2 ? 0xd8d8d8 : W);
const hairCap = (line = HAIRLINE) => shell(new Part(), line, 1.075, hairShade);
function lock(part, pts, radii, color = W) {
  part.tube(spline(pts, 3), expand(radii, (pts.length - 1) * 3 + 1), color, { seg: 7 });
}
const expand = (radii, count) => Array.from({ length: count }, (_, i) => {
  const t = (i / (count - 1)) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(t));
  const a = [].concat(radii[k]), b = [].concat(radii[k + 1]);
  return [mix(a[0], b[0], t - k), mix(a[a.length - 1], b[b.length - 1], t - k)];
});
const sideLocks = (part, endY) => {
  for (const s of [-1, 1])
    lock(part, [[s * 0.085, 1.85, 0.095], [s * 0.138, 1.78, 0.06], [s * 0.147, 1.69, 0.028],
      [s * 0.138, endY, 0.032]], [[0.024, 0.014], [0.022, 0.014], [0.018, 0.012], [0.006, 0.005]]);
};

function buildHair() {
  // 상투 (무인·평민)
  const sangtu = hairCap();
  sangtu.blob([0, 1.948, -0.04], 0.052, 0.05, 0.052, W, 10, 6);
  const sangtuPin = new Part();
  sangtuPin.lathe([[0.04, 0], [0.047, 0.012], [0.04, 0.028]], 0x2e2a30, { y: 1.902, z: -0.038, seg: 10 });
  sangtuPin.tube([[-0.085, 1.95, -0.04], [0.085, 1.95, -0.04]], 0.0065, GOLD, { seg: 6 });
  sangtuPin.blob([0.09, 1.95, -0.04], 0.014, 0.014, 0.014, GOLD, 6, 4);
  // 여인: 쪽머리 + 고리 머리 + 뒤로 흐르는 머리
  const bun = hairCap();
  sideLocks(bun, 1.57);
  bun.blob([0, 1.79, -0.165], 0.085, 0.072, 0.06, hairShade, 12, 7);
  for (const s of [-1, 1])
    lock(bun, [[s * 0.02, 1.9, -0.03], [s * 0.075, 1.975, -0.03], [s * 0.105, 1.93, -0.05],
      [s * 0.06, 1.885, -0.07]], [0.02, 0.024, 0.02, 0.016]);
  lock(bun, [[0, 1.74, -0.17], [0, 1.6, -0.15], [0, 1.42, -0.155], [0, 1.24, -0.155]],
    [[0.085, 0.035], [0.095, 0.028], [0.075, 0.022], [0.012, 0.008]]);
  const bunPin = new Part();
  bunPin.tube([[0.03, 1.8, -0.2], [0.17, 1.865, -0.17]], 0.006, GOLD, { seg: 5 });
  for (const [x, y, z, c] of [[0.135, 1.86, -0.035, 0xe890b0], [-0.14, 1.835, -0.02, 0xf2c14e]]) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      bunPin.blob([x, y + Math.sin(a) * 0.022, z + Math.cos(a) * 0.022], 0.012, 0.016, 0.016, c, 6, 4);
    }
    bunPin.blob([x * 1.06, y, z], 0.011, 0.011, 0.011, 0xfff4c0, 6, 4);
  }
  bunPin.tube([[0.165, 1.862, -0.172], [0.172, 1.79, -0.17]], 0.004, GOLD, { seg: 4 });
  // 긴머리: 높게 묶어 늘어뜨린 머리 (낭인·개방)
  const long = hairCap();
  sideLocks(long, 1.6);
  lock(long, [[0, 1.875, -0.09], [0, 1.885, -0.175], [0, 1.79, -0.232], [0, 1.6, -0.222],
    [0, 1.42, -0.205], [0, 1.24, -0.22]],
    [[0.035, 0.035], [0.058, 0.05], [0.068, 0.045], [0.062, 0.035], [0.042, 0.024], [0.004, 0.004]]);
  const tie = new Part();
  tie.tube([[0, 1.878, -0.112], [0, 1.884, -0.145]], 0.05, RED, { seg: 10 });
  for (const s of [-1, 1])
    lock(tie, [[s * 0.025, 1.89, -0.15], [s * 0.075, 1.8, -0.27], [s * 0.095, 1.66, -0.28]],
      [[0.015, 0.004], [0.018, 0.004], [0.006, 0.003]], RED);
  // 승려: 계인
  const bald = new Part();
  for (const [x, z] of [[-0.028, 0.05], [0.028, 0.05], [-0.028, 0.01], [0.028, 0.01], [-0.028, -0.03], [0.028, -0.03]])
    bald.blob([x, 1.901 - (z > 0.03 ? 0.008 : 0), z], 0.009, 0.004, 0.009, 0x8a6a58, 6, 3);
  return { sangtu, sangtuPin, bun, bunPin, long, tie, bald };
}

function buildBeards() {
  const WHITE = 0xe6e2d8;
  const beard = new Part();
  lock(beard, [[0, 1.605, 0.105], [0, 1.52, 0.155], [0, 1.43, 0.165], [0, 1.33, 0.155]],
    [[0.055, 0.03], [0.058, 0.028], [0.036, 0.018], [0.003, 0.003]], WHITE);
  for (const s of [-1, 1]) {
    lock(beard, [[s * 0.008, 1.657, 0.148], [s * 0.05, 1.635, 0.142], [s * 0.075, 1.56, 0.135]],
      [0.012, 0.009, 0.002], WHITE);
    lock(beard, [[s * 0.03, 1.754, 0.142], [s * 0.085, 1.758, 0.125], [s * 0.125, 1.71, 0.095]],
      [0.009, 0.007, 0.002], WHITE); // 긴 눈썹
  }
  const mustache = new Part();
  for (const s of [-1, 1])
    lock(mustache, [[s * 0.004, 1.655, 0.148], [s * 0.035, 1.648, 0.145], [s * 0.062, 1.612, 0.128]],
      [0.011, 0.009, 0.002], 0x2a2118);
  lock(mustache, [[0, 1.6, 0.118], [0, 1.555, 0.125], [0, 1.515, 0.115]], [0.025, 0.018, 0.002], 0x2a2118);
  return { beard, mustache };
}

function buildHats() {
  // 삿갓: 대나무살 원뿔 (위장)
  const satgat = new Part();
  const cone = [[0.43, 1.81], [0.34, 1.862], [0.24, 1.92], [0.12, 1.99], [0.015, 2.035]];
  satgat.lathe(cone, 0xc9a86a, { seg: 24 });
  satgat.lathe([[0.425, 1.803], [0.3, 1.852], [0.14, 1.9]], 0x8a6e42, { seg: 24 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    satgat.tube(cone.map(([r, y]) => [Math.cos(a) * (r + 0.002), y + 0.004, Math.sin(a) * (r + 0.002)]),
      0.006, 0xa4854c, { seg: 4 });
  }
  for (const [r, y] of [[0.43, 1.81], [0.24, 1.922]])
    satgat.lathe([[r - 0.008, y - 0.006], [r + 0.01, y], [r - 0.008, y + 0.01]], 0x8f7340, { seg: 24 });
  satgat.blob([0, 2.04, 0], 0.03, 0.022, 0.03, 0x6a5230, 8, 4);
  // 갓
  const gat = new Part();
  gat.lathe([[0.14, 1.832], [0.3, 1.83], [0.31, 1.838], [0.14, 1.848]], 0x2a2a32, { seg: 24 });
  gat.lathe([[0.15, 1.835], [0.14, 1.88], [0.115, 1.99], [0.1, 2.025], [0.06, 2.037], [0.001, 2.04]], 0x2e2e38,
    { seg: 18, sz: 1.1 });
  gat.lathe([[0.146, 1.852], [0.141, 1.878]], 0x5a5a6a, { seg: 18, sz: 1.1 });
  for (const s of [-1, 1]) { // 갓끈
    const cord = spline([[s * 0.15, 1.835, 0.04], [s * 0.147, 1.69, 0.09], [s * 0.09, 1.58, 0.135], [0, 1.545, 0.15]], 4);
    gat.tube(cord, 0.004, 0x2a2018, { seg: 4 });
    for (const k of [3, 6, 9]) gat.blob(cord[k], 0.009, 0.009, 0.009, 0xc8923a, 6, 4);
  }
  // 두건 + 복면 (trim 색)
  const hood = shell(new Part(), [[0, 1.82], [30, 1.805], [62, 1.73], [85, 1.6], [180, 1.54]], 1.17, W, 1.915);
  const mask = [];
  for (const [y, s] of [[1.572, 1.1], [1.625, 1.13], [1.678, 1.12]])
    mask.push(Array.from({ length: 15 }, (_, i) => headPoint(mix(-1.55, 1.55, i / 14), y, s, 0.014)));
  hood.grid(mask, 0xb0b0b0, { ref: [0, 1.62, -0.2] });
  lock(hood, [[0.03, 1.72, -0.18], [0.07, 1.6, -0.22], [0.1, 1.46, -0.21]],
    [[0.04, 0.012], [0.035, 0.01], [0.006, 0.004]]);
  // 두건 모자 (상인·점소이)
  const cap = shell(new Part(), [[0, 1.805], [40, 1.8], [90, 1.77], [180, 1.73]], 1.12, W, 1.925);
  cap.blob([0, 1.925, -0.085], 0.066, 0.05, 0.062, 0xe0e0e0, 10, 6);
  for (const s of [-1, 1])
    lock(cap, [[s * 0.03, 1.76, -0.175], [s * 0.07, 1.67, -0.2], [s * 0.08, 1.57, -0.19]],
      [[0.024, 0.006], [0.02, 0.005], [0.006, 0.003]]);
  // 관졸 투구: 둥근 발 + 챙 + 목가림 + 붉은 술
  const helmet = shell(new Part(), [[0, 1.83], [60, 1.8], [90, 1.77], [180, 1.74]], 1.14, 0x6e6258, 1.925);
  helmet.lathe([[0.17, 1.806], [0.232, 1.784], [0.235, 1.796], [0.168, 1.83]], 0x4e4238, { seg: 20, sz: 1.06 });
  helmet.lathe([[0.035, 1.93], [0.02, 1.975], [0.008, 2.02]], GOLD, { seg: 8 });
  helmet.lathe([[0.002, 2.005], [0.042, 1.955], [0.002, 2.05]], RED, { seg: 8 });
  const flap = [];
  for (const [y, s] of [[1.765, 1.15], [1.685, 1.22], [1.61, 1.3]])
    flap.push(Array.from({ length: 13 }, (_, i) =>
      headPoint(mix(1.85, TAU - 1.85, i / 12), y, s, 0.012)));
  helmet.grid(flap, (j) => (j === 2 ? 0x8a2a24 : 0x5c4c3c), { ref: [0, 1.66, 0] });
  helmet.rbox(0.05, 0.075, 0.02, 0.008, GOLD, 0, 1.848, faceZ(0, 1.845, 0.028));
  return { satgat, gat, hood, cap, helmet };
}

function buildOutfits() {
  const armor = new Part();
  const rows = [1.09, 1.145, 1.2, 1.255, 1.31, 1.365, 1.43];
  for (let i = 0; i < rows.length - 1; i++) { // 찰갑 단
    const [ax, az] = sample(TORSO, rows[i]), [bx, bz] = sample(TORSO, rows[i + 1]);
    armor.loft([superRing(rows[i] - 0.008, ax + 0.038, az + 0.038), superRing(rows[i + 1], bx + 0.028, bz + 0.029)],
      i % 2 ? 0x8a765a : 0x67573f, { capStart: false, capEnd: false });
  }
  armor.blob([0, 1.33, 0.164], 0.055, 0.055, 0.022, 0xc8a85a, 12, 6);
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) // 어깨 갑옷
      armor.blob([s * (0.262 + i * 0.022), 1.455 - i * 0.045, 0], 0.082 - i * 0.008, 0.042, 0.108 - i * 0.008,
        i % 2 ? 0x8a765a : 0x67573f, 10, 5);
  const patches = new Part();
  for (const [x, y, s, c] of [[-0.09, 1.25, 0.075, 0x9a8660], [0.11, 1.17, 0.06, 0x6a7a66], [0.02, 1.4, 0.045, 0x857058]]) {
    const at = (dx, dy) => [x + dx, y + dy, torsoFront(x + dx, y + dy, 0.02)];
    patches.quad(at(-s / 2, -s / 2), at(s / 2, -s / 3), at(s / 2.4, s / 2), at(-s / 2, s / 2.6), c);
  }
  for (const [a, t, c] of [[0.55, 0.62, 0x9a8a68], [-0.2, 0.8, 0x6a7466], [2.6, 0.55, 0x8a7458]]) {
    const at = (da, dt) => add(skirtPoint(a + da, t + dt, 1.045), [0, PIVOT.skirt, 0]);
    patches.quad(at(-0.22, -0.08), at(0.2, -0.06), at(0.18, 0.09), at(-0.2, 0.1), c);
  }
  const beads = new Part();
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU, x = Math.sin(a) * 0.105;
    const y = 1.395 + Math.cos(a) * 0.11;
    beads.blob([x, y, torsoFront(x, Math.min(y, 1.47), 0.038)], 0.017, 0.017, 0.017, 0x5a3820, 7, 5);
  }
  beads.tube([[0, 1.285, 0.17], [0, 1.21, 0.175]], [0.012, 0.022], GOLD, { seg: 6 });
  // 등에 멘 검 (검집 + 자루는 따로 숨길 수 있게)
  const A = [-0.2, 0.82, -0.235], B = [0.13, 1.46, -0.19];
  const dir = norm(sub(B, A));
  const at = (k) => add(B, mul(dir, k));
  const sheath = new Part();
  sheath.tube([A, B], [[0.026, 0.016], [0.03, 0.018]], 0x34303a, { seg: 8 });
  for (const k of [-0.7, -0.4, -0.03])
    sheath.tube([at(k), at(k + 0.035)], [[0.033, 0.022], [0.033, 0.022]], GOLD, { seg: 8 });
  const strap = [[-0.15, 1.475], [-0.05, 1.33], [0.06, 1.2], [0.135, 1.1]];
  ribbon(sheath, strap, 0.028, 0x5a3c28, 0.022);
  const hilt = new Part();
  hilt.tube([at(0), at(0.02)], [[0.06, 0.028]], GOLD, { seg: 10 });
  hilt.tube([at(0.02), at(0.19)], 0.019, 0x4a2a22, { seg: 8 });
  hilt.blob(at(0.205), 0.028, 0.028, 0.028, GOLD, 8, 5);
  hilt.tube([at(0.22), add(at(0.22), [0.05, -0.06, -0.01]), add(at(0.22), [0.06, -0.16, -0.01])],
    [0.006, 0.012, 0.02], RED, { seg: 5 });
  const gourd = new Part();
  gourd.lathe([[0.002, 0], [0.055, 0.012], [0.075, 0.062], [0.055, 0.112], [0.028, 0.135], [0.048, 0.168],
    [0.042, 0.2], [0.014, 0.222], [0.014, 0.25], [0.002, 0.252]], 0xc99a4e, { x: -0.215, y: 0.77, z: 0.09, seg: 12 });
  gourd.lathe([[0.031, 0], [0.031, 0.016]], RED, { x: -0.215, y: 0.897, z: 0.09, seg: 12 });
  gourd.tube([[-0.215, 0.91, 0.09], [-0.15, 1.05, 0.09]], 0.005, 0x5a3c28, { seg: 4 });
  const basket = new Part();
  for (let i = 0; i < 8; i++) {
    const y = 0.93 + i * 0.062, r = 0.125 + i * 0.008;
    basket.lathe([[r, y], [r + 0.015, y + 0.031], [r + 0.008, y + 0.062]], i % 2 ? 0x9a763e : 0xb8945a,
      { z: -0.275, seg: 14, sz: 0.82 });
  }
  basket.lathe([[0.185, 1.42], [0.2, 1.445], [0.18, 1.465]], 0x7a5a30, { z: -0.275, seg: 14, sz: 0.82 });
  basket.blob([0.02, 1.49, -0.275], 0.15, 0.085, 0.12, 0xe4d8bc, 12, 7);
  basket.tube([[-0.1, 1.52, -0.3], [0.1, 1.53, -0.25]], 0.035, 0x8a4a3a, { seg: 8 });
  for (const s of [-1, 1]) ribbon(basket, [[s * 0.12, 1.49], [s * 0.13, 1.34], [s * 0.125, 1.2]], 0.026, 0x6a4a2a, 0.018);
  const book = new Part();
  book.rbox(0.34, 0.46, 0.19, 0.015, 0x7a5232, 0, 1.17, -0.245);
  for (const x of [-0.155, 0.155]) book.rbox(0.025, 0.62, 0.025, 0.006, 0x4e3420, x, 1.25, -0.33);
  book.tube([[-0.18, 1.55, -0.33], [0.18, 1.55, -0.33]], 0.016, 0x4e3420, { seg: 6 });
  for (const y of [1.07, 1.21, 1.35]) book.rbox(0.29, 0.015, 0.02, 0.004, 0x3a2416, 0, y, -0.345);
  for (const [x, c] of [[-0.09, 0xe8dcc0], [0, 0xd8c8a0], [0.085, 0xe8e0cc]])
    book.tube([[x, 1.36, -0.25], [x + 0.015, 1.5, -0.26]], 0.035, c, { seg: 8 });
  for (const s of [-1, 1]) ribbon(book, [[s * 0.12, 1.49], [s * 0.13, 1.33], [s * 0.125, 1.18]], 0.026, 0x4e3420, 0.018);
  return { armor, patches, beads, sheath, hilt, gourd, basket, book };
}

function buildProps() { // 오른팔(arm_r) 좌표계. 손 ≈ (0.054, -0.62, 0.025)
  const hand = [0.054, -0.625, 0.025];
  const staff = new Part();
  staff.tube([[0.07, -1.41, 0.07], [0.056, -0.9, 0.045], hand, [0.04, -0.15, 0.06], [0.05, 0.2, 0.07]],
    [0.017, 0.021, 0.021, 0.022, 0.026], 0x6e4c2c, { seg: 8 });
  staff.blob([0.05, 0.25, 0.07], 0.042, 0.055, 0.042, 0x8a6238, 8, 6);
  staff.lathe([[0.026, -0.05], [0.028, 0]], GOLD, { x: 0.05, y: 0.2, z: 0.07, seg: 8 });
  const fan = new Part();
  const rib = (a, r) => [hand[0] + Math.sin(a) * r * 0.25, hand[1] - Math.cos(a) * r * 0.55 + 0.02,
    hand[2] + Math.sin(a) * r * 0.9 + 0.05];
  for (let i = 0; i < 8; i++) {
    const a = mix(-0.2, 1.5, i / 8), b = mix(-0.2, 1.5, (i + 1) / 8);
    fan.quad(rib(a, 0.09), rib(a, 0.25), rib(b, 0.25), rib(b, 0.09), i % 2 ? 0xf0e8d4 : 0xddd2b8);
    fan.tube([hand, rib(a, 0.1)], 0.004, 0x5a3a22, { seg: 4 });
  }
  const blade = new Part(); // 환도(刀)
  const d = norm([0.06, -0.72, 0.69]), up = norm([0, 0.69, 0.72]);
  const P = (k, o = 0) => add(add(hand, mul(d, k)), mul(up, o));
  blade.tube([P(-0.1), P(0.06)], 0.018, 0x3a2418, { seg: 8 });
  blade.blob(P(-0.115), 0.026, 0.026, 0.026, GOLD, 8, 5);
  blade.tube([P(0.06), P(0.08)], [[0.052, 0.03]], GOLD, { seg: 10 });
  const edge = [[0.08, -0.024, 0.022], [0.3, -0.03, 0.024], [0.52, -0.038, 0.03], [0.66, -0.02, 0.05], [0.73, 0.045, 0.052]];
  for (const s of [-1, 1])
    for (let i = 0; i < edge.length - 1; i++) {
      const [k0, a0, b0] = edge[i], [k1, a1, b1] = edge[i + 1];
      blade.quad(add(P(k0, a0), [s * 0.002, 0, 0]), add(P(k1, a1), [s * 0.002, 0, 0]),
        add(P(k1, (a1 + b1) / 2), [s * 0.009, 0, 0]), add(P(k0, (a0 + b0) / 2), [s * 0.009, 0, 0]), 0xeef2f6);
      blade.quad(add(P(k0, (a0 + b0) / 2), [s * 0.009, 0, 0]), add(P(k1, (a1 + b1) / 2), [s * 0.009, 0, 0]),
        add(P(k1, b1), [s * 0.004, 0, 0]), add(P(k0, b0), [s * 0.004, 0, 0]), 0xaab2bc);
    }
  const bowl = new Part();
  bowl.lathe([[0.045, -0.035], [0.082, -0.005], [0.095, 0.04], [0.084, 0.042], [0.07, 0.006], [0.002, -0.01]],
    0x9a8668, { x: 0.052, y: -0.68, z: 0.085, seg: 12 });
  return { staff, fan, blade, bowl };
}

export function buildCharacter() {
  const { torso, collar, inner } = buildTorso();
  const { belt, jade } = buildBelt();
  const skirt = buildSkirt();
  const { skin } = buildHeadBase();
  const hair = buildHair(), beards = buildBeards(), hats = buildHats(), out = buildOutfits(), props = buildProps();
  const leg = buildLeg();
  const flat = { noShadow: true };
  const underHair = hairCap();
  const under = (name) => node(name, underHair, { material: "hair", ...flat }); // 모자를 벗기면 함께 사라진다
  // 관절 노드: 피벗(name) 아래에 원래 좌표를 되돌리는 노드(off)를 두어 모델 좌표를 그대로 쓴다
  const joint = (name, at, off, opts, children) => node(name, null, { t: at, children: [
    node(off, opts.part, { material: opts.material, t: (opts.at || at).map((v) => -v), children }),
  ] });
  const arm = (sx, name, children = []) => {
    const a = buildArm(sx), side = name.slice(-1);
    return node(name, a.sleeve, { material: "robe", t: [sx * PIVOT.arm[0], PIVOT.arm[1], 0], children: [
      joint("fore_" + side, [ELBOW[0] * sx, ELBOW[1], ELBOW[2]], "grip_" + side,
        { part: a.lower, material: "robe" }, [
          node("cuff_" + side, a.cuff, { material: "trim", ...flat }),
          node("hand_" + side, a.hand, { material: "skin", ...flat }),
          ...children,
        ]),
    ] });
  };
  const legNode = (sx, name) => {
    const side = name.slice(-1);
    return node(name, leg.thigh, { material: "legs", t: [sx * PIVOT.leg[0], PIVOT.leg[1], 0], children: [
      joint("shin_" + side, KNEE, "foot_" + side, { part: leg.shin, material: "legs" }, []),
    ] });
  };
  const panel = (name, p) => node(name, p.panel, { material: "robe", t: [0, PIVOT.skirt, 0], children: [
    node(name + "_hem", p.hem, { material: "trim", ...flat }),
  ] });
  const character = node("character", null, { children: [
    node("upper", null, { children: [
      node("torso", torso, { material: "robe" }),
      node("collar", collar, { material: "trim", ...flat }),
      node("collar_inner", inner, flat),
      node("belt", belt, { material: "belt" }),
      node("jade", jade, flat),
      panel("skirt_f", skirt.f),
      panel("skirt_b", skirt.b),
      node("armor", out.armor),
      node("patches", out.patches, flat),
      node("beads", out.beads, flat),
      node("sword_back", out.sheath, { children: [node("sword_hilt", out.hilt)] }),
      node("gourd", out.gourd),
      node("basket", out.basket),
      node("book_box", out.book),
      joint("head", [NECK[0], NECK[1] + NECK_LIFT, NECK[2]], "head_base", { at: NECK }, [
        node("skin", skin, { material: "skin" }),
        ...Object.entries(FACES).map(([name, o]) => node(name, buildFace(o), flat)),
        node("hair_sangtu", hair.sangtu, { material: "hair", children: [node("sangtu_pin", hair.sangtuPin, flat)] }),
        node("hair_bun", hair.bun, { material: "hair", children: [node("bun_pin", hair.bunPin, flat)] }),
        node("hair_long", hair.long, { material: "hair", children: [node("hair_tie", hair.tie, flat)] }),
        node("hair_bald", hair.bald, flat),
        node("beard", beards.beard),
        node("mustache", beards.mustache, flat),
        node("hat_satgat", hats.satgat),
        node("hat_gat", hats.gat, { children: [under("hair_under_gat")] }),
        node("hat_hood", hats.hood, { material: "trim" }),
        node("hat_cap", hats.cap, { material: "cap", children: [under("hair_under_cap")] }),
        node("helmet", hats.helmet, { children: [under("hair_under_helmet")] }),
      ]),
      arm(-1, "arm_l"),
      arm(1, "arm_r", [
        node("prop_staff", props.staff),
        node("prop_fan", props.fan, flat),
        node("prop_blade", props.blade),
        node("prop_bowl", props.bowl),
      ]),
    ] }),
    legNode(-1, "leg_l"),
    legNode(1, "leg_r"),
  ] });
  shrinkHead(character);
  return character;
}

// head_base 아래의 모든 파트를 NECK 기준으로 줄인다 (여러 노드가 함께 쓰는 파트는 한 번만)
function shrinkHead(root) {
  const done = new Set();
  const walk = (n, inHead) => {
    if (inHead && n.part && !done.has(n.part)) {
      done.add(n.part);
      const p = n.part.pos;
      for (let i = 0; i < p.length; i++) p[i] = NECK[i % 3] + (p[i] - NECK[i % 3]) * HEAD_SCALE;
    }
    n.children.forEach((c) => walk(c, inHead || n.name === "head_base"));
  };
  walk(root, false);
}
