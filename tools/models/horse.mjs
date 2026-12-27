// horse.mjs — 말 모델. 다리 4개는 노드 분리(트롯), 전방 +Z, 안장 윗면 약 1.6m.
import { Part, add, mix, norm, sample, spline, sub, mul, cross } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const COAT = 0x8a5832, DARK = 0x2a1c14, BELLY = 0xa06c42, MUZZLE = 0x4a3428,
  LEATHER = 0x5a3620, RED = 0xa8342a, GOLD = 0xd9b13d, STEEL = 0x9aa2ac;
const TAU = Math.PI * 2;

// 몸통 단면: [z, 중심 y, 반폭, 반높이]
const BODY = [
  [-0.9, 1.3, 0.07, 0.09], [-0.82, 1.27, 0.2, 0.24], [-0.62, 1.245, 0.29, 0.335], [-0.4, 1.225, 0.285, 0.32],
  [-0.12, 1.185, 0.262, 0.295], [0.18, 1.18, 0.272, 0.31], [0.46, 1.215, 0.27, 0.355],
  [0.68, 1.205, 0.232, 0.33], [0.82, 1.19, 0.16, 0.23], [0.89, 1.18, 0.05, 0.08],
];
const bodyPoint = (z, a, pad = 0) => {
  const [y, rx, ry] = sample(BODY, z);
  return [Math.sin(a) * (rx + pad), y + Math.cos(a) * (ry + pad), z];
};

function buildBody() {
  const b = new Part();
  b.loft(BODY.map(([z]) => Array.from({ length: 18 }, (_, i) => bodyPoint(z, (i / 18) * TAU))),
    (j, i, p) => (p[1] < 0.98 ? BELLY : COAT));
  // 목
  const neck = spline([[0, 1.3, 0.6], [0, 1.58, 0.86], [0, 1.86, 1.0], [0, 2.02, 1.12]], 4);
  b.tube(neck, neck.map((_, i) => {
    const t = i / (neck.length - 1);
    return [mix(0.17, 0.085, t), mix(0.29, 0.135, Math.pow(t, 0.8))];
  }), COAT, { seg: 14 });
  // 머리
  const head = spline([[0, 2.05, 1.06], [0, 2.02, 1.18], [0, 1.88, 1.34], [0, 1.74, 1.46], [0, 1.66, 1.52]], 3);
  const R = [[0, 0.07, 0.09], [0.18, 0.118, 0.14], [0.42, 0.1, 0.125], [0.66, 0.07, 0.085],
    [0.86, 0.082, 0.085], [1, 0.052, 0.055]];
  b.tube(head, head.map((_, i) => sample(R, i / (head.length - 1))), (j, i, p) => (p[1] < 1.8 ? MUZZLE : COAT), { seg: 14 });
  for (const s of [-1, 1]) {
    b.tube([[s * 0.072, 2.1, 1.1], [s * 0.095, 2.21, 1.085], [s * 0.102, 2.31, 1.1]],
      [[0.042, 0.022], [0.034, 0.02], [0.004, 0.004]], COAT, { seg: 8 });
    b.blob([s * 0.105, 1.99, 1.235], 0.022, 0.028, 0.034, DARK, 8, 6);
    b.blob([s * 0.117, 1.998, 1.25], 0.006, 0.007, 0.007, 0xf4f0e8, 5, 3);
    b.blob([s * 0.052, 1.695, 1.545], 0.02, 0.026, 0.02, 0x140c08, 7, 5);
  }
  // 이마 흰 점
  b.blob([0, 2.02, 1.285], 0.028, 0.07, 0.018, 0xe8dcc8, 8, 6);
  // 갈기: 목 등선을 따라 겹쳐 늘어지는 갈래
  const lockAt = (t, len, s) => {
    const k = Math.floor(t * (neck.length - 1)), p = neck[k], n = neck[Math.min(k + 1, neck.length - 1)];
    const dir = norm(sub(n, neck[Math.max(0, k - 1)]));
    const up = norm(cross([1, 0, 0], dir)); // 목의 위·뒤쪽
    const h = mix(0.29, 0.135, Math.pow(t, 0.8));
    const top = add(p, mul(up, up[1] > 0 ? h * 0.93 : -h * 0.93));
    b.tube([top, add(top, [s * 0.11, -len * 0.3, -0.07]), add(top, [s * 0.15, -len, -0.11])],
      [[0.05, 0.028], [0.044, 0.018], [0.004, 0.004]], DARK, { seg: 6 });
  };
  for (let i = 0; i < 16; i++) lockAt(0.04 + i * 0.058, 0.3 - i * 0.008 + (i % 3) * 0.03, i % 4 === 3 ? -0.6 : 1);
  for (const x of [-0.03, 0.02, 0.055])
    b.tube([[x * 0.5, 2.15, 1.1], [x, 2.13, 1.23], [x * 1.7, 2.02, 1.29]],
      [[0.03, 0.016], [0.026, 0.012], [0.003, 0.003]], DARK, { seg: 6 });
  // 꼬리
  const tail = spline([[0, 1.42, -0.84], [0, 1.4, -1.04], [0, 1.14, -1.16], [0, 0.82, -1.17], [0, 0.5, -1.1]], 4);
  const TR = [[0, 0.06, 0.06], [0.25, 0.085, 0.07], [0.6, 0.13, 0.08], [0.85, 0.09, 0.055], [1, 0.006, 0.006]];
  b.tube(tail, tail.map((_, i) => sample(TR, i / (tail.length - 1))), (j, i) => (i % 2 ? DARK : 0x3a281c), { seg: 12 });
  return b;
}

function buildTack() {
  const t = new Part();
  // 안장 담요 (몸통 곡면을 따라)
  const cloth = (z0, z1, a, pad, color) => {
    const rows = Array.from({ length: 7 }, (_, j) => {
      const z = mix(z0, z1, j / 6);
      return Array.from({ length: 15 }, (_, i) => bodyPoint(z, mix(-a, a, i / 14), pad));
    });
    t.grid(rows, color, { ref: [0, 1.2, (z0 + z1) / 2] });
  };
  cloth(-0.4, 0.38, 1.72, 0.016, GOLD);
  cloth(-0.36, 0.34, 1.6, 0.024, RED);
  cloth(-0.22, 0.22, 1.0, 0.036, 0x4a2c1a);
  // 안장: 앞뒤가 솟은 가죽 좌석
  const seat = spline([[0, 1.625, -0.27], [0, 1.55, -0.14], [0, 1.515, 0.02], [0, 1.555, 0.17], [0, 1.66, 0.27]], 3);
  const SR = [[0, 0.12, 0.035], [0.3, 0.17, 0.05], [0.55, 0.14, 0.05], [0.8, 0.1, 0.05], [1, 0.045, 0.035]];
  t.tube(seat, seat.map((_, i) => sample(SR, i / (seat.length - 1))), LEATHER, { seg: 14 });
  t.tube([[-0.13, 1.6, -0.27], [-0.06, 1.66, -0.28], [0.06, 1.66, -0.28], [0.13, 1.6, -0.27]], 0.02, GOLD, { seg: 7 });
  t.blob([0, 1.71, 0.28], 0.035, 0.04, 0.035, GOLD, 8, 6);
  // 뱃대끈
  t.grid([0.02, 0.1].map((z) => Array.from({ length: 24 }, (_, i) => bodyPoint(z, (i / 24) * TAU, 0.014))),
    LEATHER, { closed: true, ref: [0, 1.19, 0.06] });
  for (const s of [-1, 1]) {
    t.tube([[s * 0.2, 1.5, 0.06], [s * 0.33, 1.25, 0.08], [s * 0.36, 1.0, 0.1]], [[0.008, 0.024]], LEATHER, { seg: 6 });
    const ring = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * TAU;
      return [s * 0.365, 0.93 + Math.cos(a) * 0.07, 0.1 + Math.sin(a) * 0.065];
    });
    t.tube(ring, 0.012, STEEL, { seg: 6, caps: false });
    t.rbox(0.07, 0.02, 0.13, 0.006, STEEL, s * 0.365, 0.86, 0.1);
    // 고삐
    t.tube(spline([[s * 0.082, 1.74, 1.45], [s * 0.2, 1.66, 1.02], [s * 0.17, 1.72, 0.6], [s * 0.03, 1.7, 0.3]], 4),
      0.011, LEATHER, { seg: 5 });
    t.tube([[s * 0.084, 1.74, 1.45], [s * 0.115, 1.95, 1.28], [s * 0.098, 2.14, 1.09]], 0.011, LEATHER, { seg: 5 });
    t.blob([s * 0.09, 1.745, 1.455], 0.02, 0.028, 0.028, GOLD, 7, 5);
  }
  // 굴레 띠 (코·이마)
  const band = (center, axis, rx, ry) => {
    const u = [1, 0, 0], v = norm(cross(axis, u));
    t.tube(Array.from({ length: 17 }, (_, i) => {
      const a = (i / 16) * TAU;
      return add(center, add(mul(u, Math.cos(a) * rx), mul(v, Math.sin(a) * ry)));
    }), 0.012, LEATHER, { seg: 5, caps: false, side: axis });
  };
  band([0, 1.745, 1.452], norm([0, -0.72, 0.69]), 0.08, 0.091);
  band([0, 2.04, 1.15], norm([0, -0.6, 0.8]), 0.116, 0.138);
  // 가슴걸이 술
  t.tube(spline([[-0.265, 1.34, 0.46], [-0.19, 1.14, 0.8], [0, 1.08, 0.9], [0.19, 1.14, 0.8], [0.265, 1.34, 0.46]], 4),
    [[0.012, 0.03]], LEATHER, { seg: 6, side: [0, 1, 0] });
  t.blob([0, 1.02, 0.91], 0.035, 0.05, 0.035, RED, 8, 6);
  t.blob([0, 1.08, 0.915], 0.028, 0.028, 0.02, GOLD, 8, 5);
  return t;
}

// 다리: 원점 = 어깨/고관절, 지면은 -1.05
function buildLeg(front) {
  const l = new Part(), low = new Part(); // low = 앞무릎·뒷비절 아래
  const pts = front
    ? [[0, 0.1, 0], [0, -0.18, 0.012], [0, -0.45, 0.02], [0, -0.53, 0.028], [0, -0.62, 0.018], [0, -0.86, 0.018], [0, -0.93, 0.045], [0, -0.985, 0.068]]
    : [[0, 0.12, 0.04], [0, -0.14, 0.035], [0, -0.38, -0.07], [0, -0.5, -0.115], [0, -0.6, -0.095], [0, -0.86, -0.045], [0, -0.93, -0.015], [0, -0.985, 0.012]];
  const radii = front
    ? [[0.09, 0.14], [0.072, 0.092], [0.05, 0.058], [0.058, 0.064], [0.038, 0.044], [0.038, 0.046], [0.052, 0.056], [0.042, 0.048]]
    : [[0.11, 0.19], [0.096, 0.145], [0.056, 0.078], [0.052, 0.082], [0.04, 0.05], [0.038, 0.048], [0.052, 0.058], [0.042, 0.048]];
  const k = pts[3], r = radii[3];
  l.tube(pts.slice(0, 4), radii.slice(0, 4), COAT, { seg: 10 });
  low.blob(k, r[0] * 1.02, r[1] * 0.98, r[1] * 0.98, COAT, 10, 6); // 굽혀도 틈이 없게
  low.tube(pts.slice(3), radii.slice(3), (j) => (j >= 1 ? DARK : COAT), { seg: 10 });
  const z = pts[pts.length - 1][2] + 0.008;
  low.lathe([[0.002, -1.05], [0.078, -1.048], [0.058, -0.97], [0.04, -0.96]], 0x241c18, { z, seg: 12, sz: 1.1 });
  return { upper: l, low, knee: k };
}

export function buildHorse() {
  const body = buildBody();
  body.merge(buildTack());
  const front = buildLeg(true), back = buildLeg(false);
  // 관절 노드 아래에 원래 좌표를 되돌리는 노드를 둔다
  const leg = (side, g, at) => node("leg_" + side, g.upper, { t: at, children: [
    node("knee_" + side, null, { t: g.knee, children: [
      node("shank_" + side, g.low, { t: g.knee.map((v) => -v) }),
    ] }),
  ] });
  return node("horse", null, { children: [
    node("body", body),
    leg("fl", front, [-0.17, 1.05, 0.56]),
    leg("fr", front, [0.17, 1.05, 0.56]),
    leg("bl", back, [-0.18, 1.05, -0.62]),
    leg("br", back, [0.18, 1.05, -0.62]),
  ] });
}
