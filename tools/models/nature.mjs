// nature.mjs — 소나무·대나무. leaf 재질은 게임이 지형 색을 입힌다 (정점색은 명암만).
import { Part, add, mix, spline, sample } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const TAU = Math.PI * 2;
export const NATURE_MATERIALS = {
  vertex: {}, leaf: { color: 0x3f7c48, doubleSided: false }, // 법선은 데이터 그대로 (평면 음영 금지)
};
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// 솔잎 층: 가장자리가 들쭉날쭉한 납작한 덩어리 + 바깥으로 삐친 잎
function pad(leaf, [cx, cy, cz], r, rnd, needles = true) {
  const n = 12;
  const jag = Array.from({ length: n }, (_, i) => (i % 2 ? 0.76 : 1.02) + rnd() * 0.16);
  const ring = (k, y, useJag = true) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, s = k * (useJag ? jag[i] : 0.9 + jag[i] * 0.1);
    return [cx + Math.cos(a) * r * s, cy + y * r + (rnd() - 0.5) * r * 0.06, cz + Math.sin(a) * r * s * 0.86];
  });
  leaf.loft([ring(1, -0.06), ring(0.82, 0.14), ring(0.5, 0.3, false), ring(0.16, 0.37, false)],
    (j, i) => [0x8c8c8c, 0xd2d2d2, 0xf0f0f0, 0xffffff][j], { smooth: false });
  // 윗면의 솔잎 다발: 매끈한 갓 모양이 되지 않게 잔가시를 세운다
  const top = [[0.16, 0.37], [0.5, 0.3], [0.82, 0.14], [1.04, -0.05]];
  const tufts = needles ? Math.round(6 + r * 10) : 0;
  for (let i = 0; i < tufts; i++) {
    const a = rnd() * TAU, k = 0.2 + Math.sqrt(rnd()) * 0.86;
    const ca = Math.cos(a), sa = Math.sin(a);
    const c = [cx + ca * r * k, cy + r * sample(top, k)[0] - 0.02, cz + sa * r * k * 0.86];
    const len = r * (0.16 + rnd() * 0.12), shade = [0xffffff, 0xd4d4d4, 0xb4b4b4][i % 3];
    for (const d of [-0.9, 0, 0.9]) {
      const h = a + d + (rnd() - 0.5) * 0.4;
      const tip = [c[0] + Math.cos(h) * len, c[1] + len * (0.35 + rnd() * 0.4) - len * k * 0.35, c[2] + Math.sin(h) * len];
      const side = [-Math.sin(h) * len * 0.17, 0, Math.cos(h) * len * 0.17];
      leaf.leafTri(add(c, side), tip, add(c, [-side[0], 0, -side[2]]), shade, [ca * 0.45, 1, sa * 0.45]);
    }
  }
}

// 먼 거리용 솔잎 층: 솔잎 다발 없이 같은 외곽만 낸다
function farPad(leaf, [cx, cy, cz], r) {
  const n = 7;
  const ring = (k, y) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, s = k * (i % 2 ? 0.9 : 1.08);
    return [cx + Math.cos(a) * r * s, cy + y * r, cz + Math.sin(a) * r * s * 0.86];
  });
  leaf.loft([ring(1.03, -0.05), ring(0.72, 0.22), ring(0.16, 0.39)],
    (j) => [0xa4a4a4, 0xe4e4e4, 0xffffff][j], { smooth: false });
}

// far=true: 먼 거리용. 같은 난수 순서로 가까운 모델과 층 위치를 맞춘다
export function buildPine(far = false) {
  const bark = new Part(), leaf = new Part(), rnd = rng(77), unused = new Part();
  const BARK = 0x6a4a34;
  const barkColor = (j, i) => ((i + (j >> 1)) % 3 === 0 ? 0x4c3426 : i % 2 ? BARK : 0x7a5840);
  const trunk = spline([[0, 0, 0], [0.04, 0.7, 0.02], [0.34, 1.5, 0.06], [0.42, 2.35, -0.04], [0.2, 3.1, 0], [0.3, 3.75, 0]], 2);
  const R = [[0, 0.34], [0.1, 0.22], [0.45, 0.17], [0.75, 0.12], [1, 0.05]];
  bark.tube(trunk, trunk.map((_, i) => sample(R, i / (trunk.length - 1))[0]), barkColor, { seg: far ? 4 : 7, smooth: false });
  for (let i = 0; i < 6; i++) { // 뿌리
    const a = (i / 6) * TAU + rnd() * 0.5, len = 0.55 + rnd() * 0.3;
    (far ? unused : bark).tube([[Math.cos(a) * 0.08, 0.4, Math.sin(a) * 0.08], [Math.cos(a) * len * 0.55, 0.11, Math.sin(a) * len * 0.55],
      [Math.cos(a) * len, 0.01, Math.sin(a) * len]], [0.13, 0.08, 0.02], BARK, { seg: 5, smooth: false });
  }
  // [가지 시작 높이, 층 중심, 크기]
  const limbs = [
    [2.0, [-1.35, 2.55, 0.3], 1.15], [2.45, [1.55, 2.95, -0.35], 1.05], [2.95, [-0.85, 3.6, -0.55], 0.98],
    [3.2, [0.95, 3.85, 0.6], 0.9], [1.55, [1.05, 1.95, 0.65], 0.7], [3.6, [0.22, 4.3, -0.02], 1.18],
  ];
  for (const [h, c, r] of limbs) {
    let from = trunk[0];
    for (const p of trunk) if (Math.abs(p[1] - h) < Math.abs(from[1] - h)) from = p;
    const mid = [mix(from[0], c[0], 0.5), mix(from[1], c[1], 0.3), mix(from[2], c[2], 0.55)];
    const limb = [from, mid, [c[0], c[1] - 0.04, c[2]]];
    if (far) bark.tube(limb, [0.09, 0.06, 0.025], BARK, { seg: 3, smooth: false });
    else bark.tube(spline(limb, 2), [0.09, 0.075, 0.06, 0.045, 0.025], BARK, { seg: 5, smooth: false });
    pad(far ? unused : leaf, c, r, rnd);
    const c2 = [c[0] + (rnd() - 0.5) * r, c[1] - r * 0.22, c[2] + (rnd() - 0.5) * r];
    pad(far ? unused : leaf, c2, r * 0.55, rnd, false);
    if (far) { farPad(leaf, c, r); farPad(leaf, c2, r * 0.55); }
  }
  for (const [x, z, s] of [[0.78, 0.52, 0.4], [-0.66, -0.5, 0.28], [1.02, 0.2, 0.2]])
    bark.blob([x, s * 0.35, z], s, s * 0.7, s * 0.85, s > 0.3 ? 0x8a8884 : 0x767470, 6, 3, false);
  return node("pine", bark, { children: [node("leaves", leaf, { material: "leaf" })] });
}

// far=true: 먼 거리용. 같은 난수 순서로 줄기·잎 위치를 맞추고 잎은 수를 줄여 크게 낸다
export function buildBamboo(far = false) {
  const cane = new Part(), leaf = new Part(), rnd = rng(31), unused = new Part();
  const farBlade = (base, a, len, droop, shade, wide = 0.2) => {
    const dir = [Math.cos(a), 0, Math.sin(a)], w = len * wide;
    const mid = [base[0] + dir[0] * len * 0.6, base[1] - droop * len * 0.36, base[2] + dir[2] * len * 0.6];
    const tip = [base[0] + dir[0] * len, base[1] - droop * len, base[2] + dir[2] * len];
    const n = [dir[0] * 0.5, 1, dir[2] * 0.5];
    for (const s of [1, -1]) leaf.leafTri(base, [mid[0] - dir[2] * w * s, mid[1], mid[2] + dir[0] * w * s], tip, shade, n);
  };
  const stalks = [
    [0, 0, 5.7, 0.03], [-0.55, 0.3, 4.9, -0.06], [0.6, -0.25, 5.3, 0.07], [-0.3, -0.6, 4.4, -0.02],
    [0.45, 0.55, 4.6, 0.05], [-0.85, -0.35, 3.8, -0.09], [0.9, 0.35, 4.1, 0.1], [0.1, -0.95, 5.0, 0.01],
  ];
  const blade = (base, a, len, droop, shade, leaf) => {
    const dir = [Math.cos(a), 0, Math.sin(a)], side = [-dir[2], 0, dir[0]];
    const at = (t, w) => [base[0] + dir[0] * len * t + side[0] * w, base[1] - droop * len * t * t,
      base[2] + dir[2] * len * t + side[2] * w];
    const w = len * 0.1, n = [dir[0] * 0.5, 1, dir[2] * 0.5];
    const outline = [at(0.38, w), at(0.66, w * 0.7), at(1, 0), at(0.66, -w * 0.7), at(0.38, -w)];
    for (let i = 0; i < outline.length - 1; i++) leaf.leafTri(at(0, 0), outline[i], outline[i + 1], shade, n);
  };
  for (const [x, z, h, lean] of stalks) {
    const at = (t) => [x + lean * h * t * t * 1.6, h * t, z + lean * h * t * t * 0.5];
    const segs = 7, green = rnd() < 0.3 ? 0x8a9e42 : rnd() < 0.5 ? 0x5c9a4a : 0x6cac52;
    if (far) cane.tube([0, 1 / 3, 2 / 3, 1].map(at), [0.07, 0.061, 0.05, 0.038], green, { seg: 4 });
    for (let i = 0; i < (far ? 0 : segs); i++) {
      const a = at(i / segs), b = at((i + 1) / segs), r = 0.066 * (1 - i / segs * 0.45);
      cane.tube([a, b], [r, r * 0.93], green, { seg: 8, caps: i === segs - 1 });
      cane.lathe([[r * 1.0, -0.028], [r * 1.34, 0], [r * 1.0, 0.026]], 0xc4cc84, { x: b[0], y: b[1], z: b[2], seg: 8 });
    }
    for (let i = 3; i <= segs; i++) { // 마디에서 뻗는 잔가지와 잎
      const p = at(Math.min(0.99, (i - rnd() * 0.3) / segs)), a = rnd() * TAU, len = 0.32 + rnd() * 0.3;
      const tip = [p[0] + Math.cos(a) * len, p[1] + 0.14, p[2] + Math.sin(a) * len];
      (far ? unused : cane).tube([p, tip], [0.016, 0.006], 0x6a9a44, { seg: 4, caps: false });
      for (let j = 0; j < 7; j++) {
        const args = [tip, a + (j - 3) * 0.55 + (rnd() - 0.5) * 0.4, 0.42 + rnd() * 0.3, 0.3 + rnd() * 0.5,
          [0xffffff, 0xd0d0d0, 0xacacac, 0xeef4c8][Math.floor(rnd() * 4)]];
        if (!far) blade(...args, leaf);
        else if (j % 2) { args[2] *= 1.12; farBlade(...args); }
      }
    }
  }
  for (let i = 0; i < 30; i++) { // 밑동 풀
    const a = rnd() * TAU, r = 0.2 + rnd() * 0.9;
    const args = [[Math.cos(a) * r, 0.22 + rnd() * 0.12, Math.sin(a) * r], rnd() * TAU, 0.28 + rnd() * 0.2, 0.7, 0xbcbcbc];
    if (!far) blade(...args, leaf); else if (i % 3 === 0) farBlade(...args, 0.25);
  }
  for (const [x, z, h] of [[0.75, -0.7, 0.55], [-0.7, 0.75, 0.38]]) // 죽순
    cane.lathe([[0.09, 0], [0.075, h * 0.45], [0.035, h * 0.8], [0.002, h]], 0x9a7a4a, { x, z, seg: far ? 5 : 8 });
  return node("bamboo", cane, { children: [node("leaves", leaf, { material: "leaf" })] });
}
