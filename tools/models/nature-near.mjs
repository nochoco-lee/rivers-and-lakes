// nature-near.mjs — 근거리 Hero LOD0 나무·소나무·대나무 (UV 잎 카드 + 부드러운 수피)
// 잎 재질은 "leaf"(assets.js applyLeafWind·alpha cutout), 뿌리 y≈-0.08로 경사지 부유 방지.
import { Part, mix, spline, sample } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const TAU = Math.PI * 2;
const grayHex = (v) => {
  const n = Math.max(0, Math.min(255, Math.round(v)));
  return (n << 16) | (n << 8) | n;
};
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// 잎 카드 1장: 바닥(base)에서 끝(tip)으로 자라는 UV 사각형 (alpha cutout 텍스처 매핑)
function card(leaf, base, dir, len, wid, shade) {
  const d = norm(dir), side = norm([-d[2], 0.25, d[0]]);
  const half = [side[0] * wid, side[1] * wid, side[2] * wid];
  const mid = add3(base, [d[0] * len * 0.42, d[1] * len * 0.42, d[2] * len * 0.42]);
  const tip = add3(base, [d[0] * len, d[1] * len, d[2] * len]);
  const bl = [mid[0] - half[0], mid[1] - half[1], mid[2] - half[2]];
  const br = [mid[0] + half[0], mid[1] + half[1], mid[2] + half[2]];
  const n = norm([d[0] * 0.4, 1, d[2] * 0.4]);
  leaf.leafCardUV(bl, tip, br, base, shade, n,
    [[0, 0.42], [0.5, 1], [1, 0.42], [0.5, 0]]);
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildTreeNear() {
  const bark = new Part(), leaf = new Part(), rnd = rng(113);
  const BARK = 0x5a3f2c;
  const barkColor = (j, i, p) => {
    const k = (i * 1.3 + p[1] * 2.1) % 3;
    return k < 1 ? 0x4d3626 : k < 2 ? BARK : 0x6c4e36;
  };
  // 땅에 밀착한 뿌리 버트리스
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.3, len = 0.55 + rnd() * 0.4;
    const ca = Math.cos(a), sa = Math.sin(a);
    bark.tube([
      [ca * 0.1, 0.42, sa * 0.1], [ca * len * 0.45, 0.14, sa * len * 0.45],
      [ca * len * 0.85, -0.02, sa * len * 0.85], [ca * len, -0.08, sa * len],
    ], [[0.16, 0.12], [0.11, 0.08], [0.05, 0.035], [0.015, 0.012]], BARK,
    { seg: 7, smooth: true });
  }
  // 부드럽게 휘며 가늘어지는 줄기 + 완만한 껍질 능선
  const trunk = spline([[0, -0.06, 0], [0.04, 0.7, 0.03], [0.21, 1.5, 0.06],
    [0.15, 2.3, 0.01], [0.28, 3.05, 0.02], [0.19, 3.6, -0.02]], 5);
  const radii = [[0, 0.43], [0.1, 0.31], [0.42, 0.22], [0.72, 0.15], [1, 0.075]];
  bark.tube(trunk, trunk.map((_, i) => sample(radii, i / (trunk.length - 1))[0]),
    barkColor, { seg: 14, smooth: true });
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + 0.3;
    const ridge = trunk.map((p, i) => {
      const r = sample(radii, i / (trunk.length - 1))[0] * 1.04;
      return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r];
    });
    bark.tube(ridge, ridge.map((_, i) => 0.018 * (1 - i / ridge.length * 0.6)),
      0x6a4b34, { seg: 4, caps: false, smooth: true });
  }
  // 1차 가지 + 2차 포크 + 잔가지 (아래에서 올려다보면 갈래가 읽힌다)
  const clusters = [
    [0.22, 4.45, 0.02, 1.12, 3.15], [-1.5, 3.65, 0.4, 1.0, 1.9],
    [1.55, 3.75, -0.32, 0.98, 2.1], [-0.7, 4.2, -0.9, 0.9, 2.7],
    [1.0, 4.08, 0.9, 0.88, 2.75], [0.8, 3.2, 1.1, 0.75, 2.0],
    [-0.85, 3.22, -1.05, 0.74, 2.05], [0.08, 5.05, -0.28, 0.72, 3.5],
  ];
  clusters.forEach(([cx, cy, cz, r, h], ci) => {
    let from = trunk[0];
    for (const p of trunk) if (Math.abs(p[1] - h) < Math.abs(from[1] - h)) from = p;
    const to = [cx, cy - r * 0.14, cz];
    const mid = [mix(from[0], to[0], 0.52), mix(from[1], to[1], 0.32), mix(from[2], to[2], 0.56)];
    const limb = spline([from, mid, to], 3);
    bark.tube(limb, [0.14, 0.12, 0.095, 0.075, 0.06, 0.042, 0.028],
      barkColor, { seg: 8, smooth: true, caps: false });
    for (let k = 0; k < 4; k++) {
      const t = 0.3 + k * 0.2, bp = limb[Math.min(limb.length - 1, Math.floor(t * limb.length))];
      const a = ci * 1.7 + k * 2.15, len = r * (0.6 + rnd() * 0.45);
      const tip = [bp[0] + Math.cos(a) * len, bp[1] + 0.18 + rnd() * 0.34,
        bp[2] + Math.sin(a) * len];
      bark.tube(spline([bp, tip], 2), [0.045, 0.028, 0.013], BARK,
        { seg: 6, caps: false, smooth: true });
      // 잔가지 끝 잎 카드 무리
      for (let j = 0; j < 5; j++) {
        const ja = a + (j - 2) * 0.55 + (rnd() - 0.5) * 0.4;
        card(leaf, tip, [Math.cos(ja), 0.25 + rnd() * 0.85, Math.sin(ja)],
          0.38 + rnd() * 0.32, 0.16 + rnd() * 0.08, grayHex(160 + rnd() * 92));
      }
    }
    // 수관 전체에 겹겹이 배치한 잎 카드 (하늘이 비는 불규칙 틈 유지)
    const crnd = rng(701 + ci * 31);
    for (let j = 0; j < 38; j++) {
      const a = crnd() * TAU, rad = r * (0.2 + Math.sqrt(crnd()) * 0.85);
      const base = [cx + Math.cos(a) * rad, cy + (crnd() - 0.45) * r * 0.9,
        cz + Math.sin(a) * rad * 0.85];
      card(leaf, base, [Math.cos(a) * 0.65, 0.2 + crnd() * 0.9, Math.sin(a) * 0.65],
        0.46 + crnd() * 0.38, 0.2 + crnd() * 0.1, grayHex(150 + crnd() * 102));
    }
  });
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + rnd() * 0.4;
    card(leaf, [Math.cos(a) * 0.6, -0.05, Math.sin(a) * 0.6],
      [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], 0.55 + rnd() * 0.2, 0.11, grayHex(150 + rnd() * 60));
  }
  return node("tree_near", bark, { children: [node("leaves", leaf, { material: "leaf" })] });
}

export function buildPineNear() {
  const bark = new Part(), leaf = new Part(), rnd = rng(77);
  const BARK = 0x6a4a34;
  const barkColor = (j, i) => ((i + (j >> 1)) % 3 === 0 ? 0x4c3426 : i % 2 ? BARK : 0x7a5840);
  // 비틀리고 기운 줄기 + 뿌리
  const trunk = spline([[0, -0.07, 0], [0.04, 0.7, 0.02], [0.34, 1.5, 0.06],
    [0.46, 2.35, -0.04], [0.2, 3.1, 0], [0.3, 3.75, 0.05], [0.24, 4.35, -0.02]], 4);
  const R = [[0, 0.37], [0.1, 0.23], [0.45, 0.18], [0.75, 0.12], [1, 0.045]];
  bark.tube(trunk, trunk.map((_, i) => sample(R, i / (trunk.length - 1))[0]),
    barkColor, { seg: 16, smooth: true });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.45, len = 0.55 + rnd() * 0.32;
    bark.tube([[Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08],
      [Math.cos(a) * len * 0.55, 0.11, Math.sin(a) * len * 0.55],
      [Math.cos(a) * len, -0.07, Math.sin(a) * len]],
    [0.14, 0.085, 0.02], BARK, { seg: 7, smooth: true });
  }
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3 + 0.4;
    const ridge = trunk.map((p, i) => {
      const r = sample(R, i / (trunk.length - 1))[0] * 1.04;
      return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r];
    });
    bark.tube(ridge, ridge.map((_, i) => 0.02 * (1 - i / ridge.length * 0.55)),
      0x7a5840, { seg: 4, caps: false, smooth: true });
  }
  // 수평으로 뻗은 층진 가지 + 방사형 솔잎 카드 (동양화 소나무 수형)
  const limbs = [
    [1.55, [1.1, 1.95, 0.68], 0.72], [1.85, [-0.9, 2.15, -0.65], 0.62],
    [2.0, [-1.4, 2.55, 0.3], 1.15], [2.45, [1.6, 2.95, -0.35], 1.05],
    [2.7, [-0.45, 3.12, 1.0], 0.78], [2.95, [-0.9, 3.6, -0.58], 0.98],
    [3.2, [1.0, 3.85, 0.62], 0.9], [3.6, [0.24, 4.3, -0.02], 1.18],
    [3.9, [-0.35, 4.62, 0.25], 0.78], [2.2, [0.35, 2.68, 1.25], 0.7],
  ];
  for (const [h, c, r] of limbs) {
    let from = trunk[0];
    for (const p of trunk) if (Math.abs(p[1] - h) < Math.abs(from[1] - h)) from = p;
    const mid = [mix(from[0], c[0], 0.5), mix(from[1], c[1], 0.3), mix(from[2], c[2], 0.55)];
    const limb = spline([from, mid, [c[0], c[1] - 0.04, c[2]]], 3);
    bark.tube(limb, [0.1, 0.085, 0.068, 0.052, 0.036, 0.02, 0.012],
      barkColor, { seg: 8, smooth: true });
    for (const dir of [-1, 0, 1]) {
      const a = Math.atan2(c[2] - from[2], c[0] - from[0]) + dir * 0.72;
      const tip = [mid[0] + Math.cos(a) * r * 0.62, mid[1] - 0.04,
        mid[2] + Math.sin(a) * r * 0.62];
      bark.tube([mid, tip], [0.045, 0.015], BARK, { seg: 6, caps: false, smooth: true });
    }
    // 방사형 바늘잎 뭉치 (납작하게 퍼진 층)
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU + rnd() * 0.22, rad = r * (0.25 + Math.sqrt(rnd()) * 0.85);
      const base = [c[0] + Math.cos(a) * rad, c[1] + (rnd() - 0.5) * 0.1,
        c[2] + Math.sin(a) * rad];
      card(leaf, base, [Math.cos(a) * 0.9, 0.14 + rnd() * 0.28, Math.sin(a) * 0.9],
        0.4 + rnd() * 0.34, 0.16 + rnd() * 0.07, grayHex(155 + rnd() * 96));
    }
  }
  for (const [x, z, s] of [[0.78, 0.52, 0.4], [-0.66, -0.5, 0.28], [1.02, 0.2, 0.2]])
    bark.blob([x, s * 0.45, z], s, s * 0.7, s * 0.85, s > 0.3 ? 0x8a8884 : 0x767470, 8, 5, true);
  return node("pine_near", bark, { children: [node("leaves", leaf, { material: "leaf" })] });
}

export function buildBambooNear() {
  const cane = new Part(), leaf = new Part(), rnd = rng(31);
  const stalks = [
    [0, 0, 5.6, 0.03, 0.071], [-0.55, 0.3, 4.9, -0.06, 0.064],
    [0.6, -0.25, 5.3, 0.07, 0.068], [-0.3, -0.6, 4.4, -0.02, 0.06],
    [0.45, 0.55, 4.65, 0.05, 0.062], [-0.85, -0.35, 3.9, -0.09, 0.056],
  ];
  for (const [x, z, h, lean, r0] of stalks) {
    const at = (t) => [x + lean * h * t * t * 1.6, h * t - 0.06, z + lean * h * t * t * 0.5];
    const segs = 8, green = rnd() < 0.3 ? 0x8a9e42 : rnd() < 0.5 ? 0x5c9a4a : 0x6cac52;
    for (let i = 0; i < segs; i++) {
      const a = at(i / segs), b = at((i + 1) / segs), r = r0 * (1 - i / segs * 0.42);
      cane.tube([a, b], [r, r * 0.93], green, { seg: 10, caps: i === segs - 1, smooth: true });
      cane.lathe([[r * 0.98, -0.03], [r * 1.36, 0], [r * 0.98, 0.03]],
        0x3e6e38, { x: b[0], y: b[1], z: b[2], seg: 10, smooth: true });
    }
    // 상단 40%의 마디에서 갈라진 잔가지 + 뾰족한 댓잎 카드
    for (let i = 4; i <= segs; i++) {
      const p = at(Math.min(0.99, (i - rnd() * 0.3) / segs)), a = rnd() * TAU, len = 0.34 + rnd() * 0.3;
      const tip = [p[0] + Math.cos(a) * len, p[1] + 0.14, p[2] + Math.sin(a) * len];
      cane.tube([p, tip], [0.016, 0.005], 0x6a9a44, { seg: 5, caps: false, smooth: true });
      const mid = [mix(p[0], tip[0], 0.6), mix(p[1], tip[1], 0.6), mix(p[2], tip[2], 0.6)];
      const fork = [mid[0] + Math.cos(a + 0.8) * len * 0.55, mid[1] + 0.06,
        mid[2] + Math.sin(a + 0.8) * len * 0.55];
      cane.tube([mid, fork], [0.01, 0.004], 0x6a9a44, { seg: 4, caps: false, smooth: true });
      for (const [origin, ang] of [[tip, a], [fork, a + 0.8]])
        for (let j = 0; j < 4; j++) {
          const ja = ang + (j - 1.5) * 0.55 + (rnd() - 0.5) * 0.3;
          card(leaf, origin, [Math.cos(ja), 0.08 - rnd() * 0.32, Math.sin(ja)],
            0.42 + rnd() * 0.3, 0.09 + rnd() * 0.04, grayHex(170 + rnd() * 82));
        }
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU, r = 0.2 + rnd() * 0.85;
    card(leaf, [Math.cos(a) * r, 0.12, Math.sin(a) * r],
      [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], 0.28 + rnd() * 0.2, 0.07, grayHex(170 + rnd() * 70));
  }
  for (const [x, z, h] of [[0.75, -0.7, 0.55], [-0.7, 0.75, 0.38]])
    cane.lathe([[0.09, -0.04], [0.075, h * 0.45], [0.035, h * 0.8], [0.002, h]],
      0x9a7a4a, { x, z, seg: 8, smooth: true });
  return node("bamboo_near", cane, { children: [node("leaves", leaf, { material: "leaf" })] });
}
