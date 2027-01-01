// nature-near.mjs — 근거리 Hero LOD0 나무·소나무·대나무 (Y-up, 바닥 피벗, 음영은 정점색)
// 잎 재질 이름은 반드시 "leaf" (assets.js applyLeafWind 계약), 뿌리 y≈-0.08로 경사지 부유 방지.
import { Part, mix, spline, sample } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";
import { leafCard, leafClump, leafShade, pad, rng } from "./nature.mjs";

const TAU = Math.PI * 2;
const grayHex = (v) => {
  const n = Math.max(0, Math.min(255, Math.round(v)));
  return (n << 16) | (n << 8) | n;
};

export function buildTreeNear() {
  const bark = new Part(), leaf = new Part(), rnd = rng(113);
  const BARK = 0x5a3f2c;
  const barkColor = (j, i, p) => {
    const k = (i * 1.7 + p[1] * 2.3) % 3;
    return k < 1 ? 0x483222 : k < 2 ? BARK : 0x704f36;
  };
  // 땅에 밀착한 뿌리 버트리스 (y=-0.08 스커트)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.32, len = 0.55 + rnd() * 0.4;
    const ca = Math.cos(a), sa = Math.sin(a);
    bark.tube([
      [ca * 0.1, 0.42, sa * 0.1], [ca * len * 0.45, 0.14, sa * len * 0.45],
      [ca * len * 0.85, -0.02, sa * len * 0.85], [ca * len, -0.08, sa * len],
    ], [[0.16, 0.12], [0.11, 0.08], [0.05, 0.035], [0.015, 0.012]], BARK,
    { seg: 6, smooth: false });
  }
  // 완만히 휘며 가늘어지는 줄기 + 세로 껍질 능선
  const trunk = spline([[0, -0.06, 0], [0.04, 0.7, 0.03], [0.21, 1.5, 0.06],
    [0.15, 2.3, 0.01], [0.28, 3.05, 0.02], [0.19, 3.6, -0.02]], 4);
  const radii = [[0, 0.43], [0.1, 0.31], [0.42, 0.22], [0.72, 0.15], [1, 0.075]];
  bark.tube(trunk, trunk.map((_, i) => sample(radii, i / (trunk.length - 1))[0]),
    barkColor, { seg: 12, smooth: false });
  for (let k = 0; k < 4; k++) {
    const a = k * TAU / 4 + 0.3;
    const ridge = trunk.map((p, i) => {
      const r = sample(radii, i / (trunk.length - 1))[0] * 1.05;
      return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r];
    });
    bark.tube(ridge, ridge.map((_, i) => 0.022 * (1 - i / ridge.length * 0.6)),
      0x6a4b34, { seg: 3, caps: false, smooth: false });
  }
  // 비대칭 골격: 1차 가지 + 2차 포크 가지 (아래에서 올려다보면 갈래가 보인다)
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
      barkColor, { seg: 7, smooth: false, caps: false });
    for (let k = 0; k < 3; k++) {
      const t = 0.35 + k * 0.22, bp = limb[Math.min(limb.length - 1, Math.floor(t * limb.length))];
      const a = ci * 1.7 + k * 2.25, len = r * (0.65 + rnd() * 0.4);
      const tip = [bp[0] + Math.cos(a) * len, bp[1] + 0.18 + rnd() * 0.32,
        bp[2] + Math.sin(a) * len];
      bark.tube(spline([bp, tip], 2), [0.045, 0.028, 0.014], BARK,
        { seg: 5, caps: false, smooth: false });
      if (k === 2) leafCard(leaf, tip, [Math.cos(a), 0.6, Math.sin(a)],
        0.35 + rnd() * 0.2, 0.12, grayHex(165 + rnd() * 70));
    }
    // 하늘이 비는 불규칙 잎 군락 (큰 덩어리 + 들쭉날쭉 작은 무리 + 잎 카드)
    const seed = 701 + ci * 31;
    leafClump(leaf, [cx, cy, cz], r * 0.9, r * 0.66, r * 0.84, 11, 6, seed);
    const sx = (ci & 1 ? 1 : -1) * r * 0.42, sz = ((ci % 3) - 1) * r * 0.26;
    leafClump(leaf, [cx + sx, cy - r * 0.16, cz + sz], r * 0.52, r * 0.42, r * 0.5,
      8, 4, seed + 7);
    const crnd = rng(seed + 41);
    for (let k = 0; k < 8; k++) {
      const a = crnd() * TAU, up = 0.12 + crnd() * 0.9;
      const base = [cx + Math.cos(a) * r * 0.72, cy + (crnd() - 0.5) * r * 0.7,
        cz + Math.sin(a) * r * 0.62];
      const len = r * (0.42 + crnd() * 0.38);
      leafCard(leaf, base, [Math.cos(a), up, Math.sin(a)], len, len * 0.28,
        grayHex(145 + crnd() * 102));
    }
  });
  // 뿌리 주변 풀 포기
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + rnd() * 0.4;
    leafCard(leaf, [Math.cos(a) * 0.62, -0.05, Math.sin(a) * 0.62],
      [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], 0.55 + rnd() * 0.2, 0.11, grayHex(150 + rnd() * 60));
  }
  return node("tree_near", bark, { children: [node("leaves", leaf, { material: "leaf" })] });
}

export function buildPineNear() {
  const bark = new Part(), leaf = new Part(), rnd = rng(77);
  const BARK = 0x6a4a34;
  const barkColor = (j, i) => ((i + (j >> 1)) % 3 === 0 ? 0x4c3426 : i % 2 ? BARK : 0x7a5840);
  // 비틀리고 기운 줄기 + 땅을 움켜쥐는 뿌리
  const trunk = spline([[0, -0.07, 0], [0.04, 0.7, 0.02], [0.34, 1.5, 0.06],
    [0.46, 2.35, -0.04], [0.2, 3.1, 0], [0.3, 3.75, 0.05], [0.24, 4.35, -0.02]], 3);
  const R = [[0, 0.37], [0.1, 0.23], [0.45, 0.18], [0.75, 0.12], [1, 0.045]];
  bark.tube(trunk, trunk.map((_, i) => sample(R, i / (trunk.length - 1))[0]),
    barkColor, { seg: 11, smooth: false });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.45, len = 0.55 + rnd() * 0.32;
    bark.tube([[Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08],
      [Math.cos(a) * len * 0.55, 0.11, Math.sin(a) * len * 0.55],
      [Math.cos(a) * len, -0.07, Math.sin(a) * len]],
    [0.14, 0.085, 0.02], BARK, { seg: 6, smooth: false });
  }
  // 수평으로 뻗은 층진 가지 (크리스마스 트리 원뿔이 아닌 무협 소나무 실루엣)
  const limbs = [
    [2.0, [-1.4, 2.55, 0.3], 1.15], [2.45, [1.6, 2.95, -0.35], 1.05],
    [2.95, [-0.9, 3.6, -0.58], 0.98], [3.2, [1.0, 3.85, 0.62], 0.9],
    [1.55, [1.1, 1.95, 0.68], 0.72], [3.6, [0.24, 4.3, -0.02], 1.18],
    [2.7, [-0.45, 3.12, 1.0], 0.78], [1.85, [-0.9, 2.15, -0.65], 0.62],
  ];
  for (const [h, c, r] of limbs) {
    let from = trunk[0];
    for (const p of trunk) if (Math.abs(p[1] - h) < Math.abs(from[1] - h)) from = p;
    const mid = [mix(from[0], c[0], 0.5), mix(from[1], c[1], 0.3), mix(from[2], c[2], 0.55)];
    const limb = spline([from, mid, [c[0], c[1] - 0.04, c[2]]], 2);
    bark.tube(limb, [0.1, 0.08, 0.065, 0.05, 0.032, 0.02],
      barkColor, { seg: 6, smooth: false });
    // 아래에서 보이는 나무 가지 밑면을 위한 보조 가지
    for (const dir of [-1, 1]) {
      const a = Math.atan2(c[2] - from[2], c[0] - from[0]) + dir * 0.65;
      const tip = [mid[0] + Math.cos(a) * r * 0.55, mid[1] - 0.05,
        mid[2] + Math.sin(a) * r * 0.55];
      bark.tube([mid, tip], [0.045, 0.016], BARK, { seg: 4, caps: false, smooth: false });
    }
    pad(leaf, c, r, rnd);
    const c2 = [c[0] + (rnd() - 0.5) * r, c[1] - r * 0.22, c[2] + (rnd() - 0.5) * r];
    pad(leaf, c2, r * 0.55, rnd, false);
    pad(leaf, [c[0] * 0.85, c[1] + r * 0.12, c[2] * 0.85], r * 0.42, rnd, false);
  }
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3 + 0.4;
    const ridge = trunk.map((p, i) => {
      const r = sample(R, i / (trunk.length - 1))[0] * 1.04;
      return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r];
    });
    bark.tube(ridge, ridge.map((_, i) => 0.02 * (1 - i / ridge.length * 0.55)),
      0x7a5840, { seg: 3, caps: false, smooth: false });
  }
  for (const [x, z, s] of [[0.78, 0.52, 0.4], [-0.66, -0.5, 0.28], [1.02, 0.2, 0.2]])
    bark.blob([x, s * 0.45, z], s, s * 0.7, s * 0.85, s > 0.3 ? 0x8a8884 : 0x767470, 7, 4, false);
  return node("pine_near", bark, { children: [node("leaves", leaf, { material: "leaf" })] });
}

export function buildBambooNear() {
  const cane = new Part(), leaf = new Part(), rnd = rng(31);
  const stalks = [
    [0, 0, 5.6, 0.03, 0.071], [-0.55, 0.3, 4.9, -0.06, 0.064],
    [0.6, -0.25, 5.3, 0.07, 0.068], [-0.3, -0.6, 4.4, -0.02, 0.06],
    [0.45, 0.55, 4.65, 0.05, 0.062], [-0.85, -0.35, 3.9, -0.09, 0.056],
  ];
  const blade = (base, a, len, droop, shade) => {
    const dir = [Math.cos(a), 0, Math.sin(a)], side = [-dir[2], 0, dir[0]];
    const at = (t, w) => [base[0] + dir[0] * len * t + side[0] * w, base[1] - droop * len * t * t,
      base[2] + dir[2] * len * t + side[2] * w];
    const w = len * 0.11, n = [dir[0] * 0.5, 1, dir[2] * 0.5];
    const outline = [at(0.32, w), at(0.62, w * 0.72), at(1, 0), at(0.62, -w * 0.72), at(0.32, -w)];
    for (let i = 0; i < outline.length - 1; i++)
      leaf.leafTri(at(0, 0), outline[i], outline[i + 1], shade, n);
  };
  for (const [x, z, h, lean, r0] of stalks) {
    const at = (t) => [x + lean * h * t * t * 1.6, h * t - 0.06, z + lean * h * t * t * 0.5];
    const segs = 8, green = rnd() < 0.3 ? 0x8a9e42 : rnd() < 0.5 ? 0x5c9a4a : 0x6cac52;
    for (let i = 0; i < segs; i++) {
      const a = at(i / segs), b = at((i + 1) / segs), r = r0 * (1 - i / segs * 0.42);
      cane.tube([a, b], [r, r * 0.93], green, { seg: 9, caps: i === segs - 1 });
      // 마디 링: 살짝 부풀고 짙은 띠
      cane.lathe([[r * 0.98, -0.03], [r * 1.34, 0], [r * 0.98, 0.03]],
        0x3e6e38, { x: b[0], y: b[1], z: b[2], seg: 9 });
    }
    // 상단 40%에 갈라진 잔가지와 창끝 모양 잎 다발
    for (let i = 4; i <= segs; i++) {
      const p = at(Math.min(0.99, (i - rnd() * 0.3) / segs)), a = rnd() * TAU, len = 0.34 + rnd() * 0.3;
      const tip = [p[0] + Math.cos(a) * len, p[1] + 0.14, p[2] + Math.sin(a) * len];
      cane.tube([p, tip], [0.016, 0.005], 0x6a9a44, { seg: 4, caps: false });
      const mid = [mix(p[0], tip[0], 0.6), mix(p[1], tip[1], 0.6), mix(p[2], tip[2], 0.6)];
      const fork = [mid[0] + Math.cos(a + 0.8) * len * 0.55, mid[1] + 0.06,
        mid[2] + Math.sin(a + 0.8) * len * 0.55];
      cane.tube([mid, fork], [0.01, 0.004], 0x6a9a44, { seg: 3, caps: false });
      for (const [origin, ang] of [[tip, a], [fork, a + 0.8]])
        for (let j = 0; j < 4; j++) {
          const shade = [0xffffff, 0xd0d0d0, 0xacacac, 0xeef4c8][Math.floor(rnd() * 4)];
          blade(origin, ang + (j - 1.5) * 0.55 + (rnd() - 0.5) * 0.3,
            0.4 + rnd() * 0.28, 0.28 + rnd() * 0.45, shade);
        }
    }
  }
  // 밑동 풀 + 죽순
  for (let i = 0; i < 14; i++) {
    const a = rnd() * TAU, r = 0.2 + rnd() * 0.85;
    blade([Math.cos(a) * r, 0.12, Math.sin(a) * r], rnd() * TAU,
      0.28 + rnd() * 0.2, 0.45, grayHex(170 + rnd() * 70));
  }
  for (const [x, z, h] of [[0.75, -0.7, 0.55], [-0.7, 0.75, 0.38]])
    cane.lathe([[0.09, -0.04], [0.075, h * 0.45], [0.035, h * 0.8], [0.002, h]],
      0x9a7a4a, { x, z, seg: 8 });
  return node("bamboo_near", cane, { children: [node("leaves", leaf, { material: "leaf" })] });
}
