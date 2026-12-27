// props.mjs — 등롱 기둥·탁자·보물상자.
import { Part, add, mix, spline } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const WOOD = 0x80522e, WOOD_D = 0x54341f, STONE = 0x9c927e, GOLD = 0xd9b13d, RED = 0xb8322a, IRON = 0x4a4a54;
const TAU = Math.PI * 2;

export function buildLantern() {
  const v = new Part(), lamp = new Part();
  v.lathe([[0.001, 0], [0.42, 0], [0.42, 0.1], [0.3, 0.16], [0.26, 0.34], [0.32, 0.4], [0.14, 0.46], [0.001, 0.46]],
    STONE, { seg: 8, smooth: false });
  v.tube([[0, 0.42, 0], [0, 3.0, 0]], [0.095, 0.065], WOOD_D, { seg: 8 });
  v.tube(spline([[0, 2.72, 0], [0.3, 2.98, 0], [0.6, 2.95, 0], [0.74, 2.8, 0], [0.66, 2.72, 0]], 4), 0.038, WOOD, { seg: 6 });
  v.tube([[0, 2.4, 0], [0.34, 2.86, 0]], 0.028, WOOD, { seg: 6 });
  // 작은 기와 갓: 귀가 들린 사각 지붕
  const sq = (r, y, lift) => Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * TAU + Math.PI / 4, corner = i % 4 === 0 ? 1 : i % 2 === 0 ? 0 : 0.3;
    const m = r / Math.max(Math.abs(Math.cos(a - Math.PI / 4)) + Math.abs(Math.sin(a - Math.PI / 4)), 1) * 1.3;
    return [Math.cos(a) * m, y + lift * corner, Math.sin(a) * m];
  });
  v.loft([sq(0.52, 3.0, 0.11), sq(0.34, 3.1, 0.03), sq(0.14, 3.22, 0), sq(0.03, 3.34, 0)], 0x555c6c, { smooth: false });
  v.blob([0, 3.4, 0], 0.065, 0.09, 0.065, GOLD, 8, 5);
  const x = 0.72, y = 2.25, s = 1.1;
  const profile = [];
  for (let j = 0; j <= 8; j++) profile.push([(0.11 + 0.21 * Math.sin((j / 8) * Math.PI)) * s, (j / 8 - 0.5) * 0.5 * s]);
  lamp.lathe(profile, RED, { x, y, seg: 14, smooth: false });
  for (const k of [-1, 1]) v.lathe([[0.001, -0.035], [0.14, -0.035], [0.14, 0.035], [0.001, 0.035]], GOLD,
    { x, y: y + k * 0.29, seg: 10, smooth: false });
  v.tube([[x, y + 0.3, 0], [0.66, 2.72, 0]], 0.01, WOOD_D, { seg: 4 });
  v.tube([[x, y - 0.33, 0], [x, y - 0.68, 0]], [0.02, 0.075], RED, { seg: 8 });
  v.blob([x, y - 0.34, 0], 0.04, 0.05, 0.04, GOLD, 6, 4);
  return node("lantern", v, { children: [node("paper", lamp, { material: "lamp", noShadow: true })] });
}

export function buildTable() {
  const p = new Part();
  // 팔선탁
  p.rbox(1.6, 0.075, 1.05, 0.02, WOOD, 0, 0.81, 0);
  p.rbox(1.46, 0.09, 0.91, 0.015, WOOD_D, 0, 0.735, 0);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      p.tube(spline([[sx * 0.66, 0.72, sz * 0.4], [sx * 0.69, 0.42, sz * 0.42], [sx * 0.65, 0.16, sz * 0.4],
        [sx * 0.7, 0, sz * 0.43]], 3), 0.048, WOOD_D, { seg: 7 });
  for (const s of [-1, 1]) {
    p.rbox(1.3, 0.055, 0.05, 0.012, WOOD, 0, 0.22, s * 0.4);
    p.rbox(0.05, 0.055, 0.78, 0.012, WOOD, s * 0.66, 0.22, 0);
  }
  // 술 단지·찻주전자·잔·음식
  p.lathe([[0.001, 0.85], [0.085, 0.85], [0.13, 0.93], [0.125, 1.02], [0.06, 1.09], [0.055, 1.12], [0.001, 1.12]],
    0x6a4030, { x: 0.45, z: 0.12, seg: 14 });
  p.lathe([[0.001, 1.1], [0.082, 1.1], [0.07, 1.15], [0.03, 1.18], [0.001, 1.185]], RED, { x: 0.45, z: 0.12, seg: 14 });
  p.lathe([[0.062, 1.095], [0.068, 1.11]], GOLD, { x: 0.45, z: 0.12, seg: 14 });
  p.lathe([[0.001, 0.85], [0.06, 0.85], [0.095, 0.9], [0.08, 0.95], [0.04, 0.975], [0.02, 0.995], [0.001, 0.997]],
    0xdce4e0, { x: 0.08, z: -0.22, seg: 12 });
  p.tube([[0.16, 0.9, -0.22], [0.21, 0.94, -0.22], [0.23, 0.985, -0.22]], [0.018, 0.012, 0.008], 0xdce4e0, { seg: 6 });
  p.tube([[0.0, 0.95, -0.22], [-0.05, 0.93, -0.22], [-0.01, 0.875, -0.22]], 0.009, 0xdce4e0, { seg: 5 });
  for (const [x, z] of [[0.18, 0.3], [0.62, -0.2], [-0.55, 0.3]])
    p.lathe([[0.022, 0.85], [0.045, 0.9], [0.037, 0.9], [0.018, 0.865]], 0xf0ead8, { x, z, seg: 10 });
  for (const [x, z] of [[-0.35, -0.08], [0.2, 0.02]])
    p.lathe([[0.001, 0.85], [0.1, 0.852], [0.19, 0.878], [0.175, 0.884], [0.09, 0.866]], 0xe4e0d0, { x, z, seg: 16 });
  for (const [x, z] of [[-0.41, -0.11], [-0.29, -0.11], [-0.35, -0.01]])
    p.lathe([[0.001, 0.86], [0.058, 0.875], [0.052, 0.915], [0.02, 0.94], [0.001, 0.946]], 0xf2e6cc, { x, z, seg: 10 });
  for (let i = 0; i < 9; i++)
    p.blob([0.2 + Math.cos(i * 2.3) * 0.08 * ((i % 3) / 2), 0.885 + (i % 2) * 0.015, 0.02 + Math.sin(i * 2.3) * 0.08],
      0.033, 0.022, 0.028, i % 3 ? 0x9a5430 : 0x5a8a3a, 7, 4);
  p.tube([[-0.05, 0.858, 0.2], [0.32, 0.858, 0.36]], 0.008, WOOD_D, { seg: 4 });
  p.tube([[-0.04, 0.858, 0.23], [0.33, 0.858, 0.39]], 0.008, WOOD_D, { seg: 4 });
  // 북 모양 걸상
  for (const [x, z] of [[-0.45, -0.95], [0.45, 0.95]]) {
    p.lathe([[0.001, 0], [0.2, 0], [0.22, 0.04], [0.19, 0.07], [0.255, 0.24], [0.19, 0.41], [0.22, 0.44],
      [0.21, 0.49], [0.001, 0.5]], WOOD, { x, z, seg: 14 });
    for (const y of [0.1, 0.38]) p.lathe([[0.215, y - 0.012], [0.232, y], [0.215, y + 0.012]], GOLD, { x, z, seg: 14 });
    p.blob([x, 0.5, z], 0.17, 0.03, 0.17, RED, 14, 4);
  }
  return node("table", p);
}

export function buildChest() {
  const p = new Part();
  p.rbox(1.14, 0.54, 0.76, 0.03, 0x8a5428, 0, 0.36, 0);
  for (let i = -2; i <= 2; i++) p.box(0.012, 0.5, 0.775, 0x5a3418, i * 0.215, 0.37, 0);
  // 둥근 뚜껑
  const arc = (x, pad) => Array.from({ length: 13 }, (_, i) => {
    const a = mix(-Math.PI / 2, Math.PI / 2, i / 12);
    return [x, 0.64 + Math.cos(a) * (0.23 + pad), Math.sin(a) * (0.39 + pad)];
  });
  p.loft([arc(-0.58, 0), arc(0.58, 0)], (j, i) => (i % 2 ? 0xa0662e : 0x935a28), { smooth: false });
  for (const x of [-0.44, 0, 0.44]) { // 쇠테
    if (x) p.rbox(0.11, 0.56, 0.79, 0.012, IRON, x, 0.36, 0);
    p.loft([arc(x - 0.055, 0.014), arc(x + 0.055, 0.014)], IRON, { smooth: false });
    for (const a of [-1.1, -0.5, 0.5, 1.1])
      p.blob([x, 0.64 + Math.cos(a) * 0.25, Math.sin(a) * 0.41], 0.02, 0.02, 0.02, GOLD, 6, 3);
  }
  p.rbox(1.19, 0.07, 0.81, 0.012, IRON, 0, 0.63, 0);
  p.rbox(1.19, 0.07, 0.81, 0.012, IRON, 0, 0.13, 0);
  p.rbox(0.22, 0.25, 0.04, 0.02, GOLD, 0, 0.55, 0.405);
  p.blob([0, 0.55, 0.43], 0.035, 0.035, 0.015, 0x6a5018, 8, 4);
  p.box(0.022, 0.06, 0.012, 0x2a2008, 0, 0.51, 0.432);
  for (const s of [-1, 1]) {
    p.tube([[s * 0.57, 0.48, -0.15], [s * 0.64, 0.4, -0.09], [s * 0.64, 0.4, 0.09], [s * 0.57, 0.48, 0.15]], 0.022, IRON, { seg: 6 });
    for (const z of [-0.3, 0.3]) p.rbox(0.14, 0.1, 0.14, 0.03, WOOD_D, s * 0.47, 0.05, z);
  }
  return node("chest", p);
}
