// buildings.mjs — 객잔·전각·패방.
// 재질 wall/roof는 게임이 거점 팔레트로 색을 입힌다. 글씨 현판은 게임이 실제 문구로 덧붙인다.
import { Part } from "../../src/game/geom.js";
import { curvedRoof } from "../../src/game/roof.js";
import { node } from "./gltf.mjs";

const WOOD = 0x80522e, WOOD_D = 0x54341f, RED = 0x9c3226, STONE = 0x9c927e, STONE_D = 0x7c7464,
  GOLD = 0xd9b13d, PAPER = 0xf4e4bc, TEAL = 0x3a6a62, LANTERN = 0xc8362a;

export const BUILDING_MATERIALS = {
  wall: { color: 0xe4d8bc }, roof: { color: 0x596070 }, vertex: {},
  glow: { emissive: 0x6a4418 }, lamp: { emissive: 0x7a1c0c },
};

class Kit {
  constructor() {
    this.v = new Part(); this.wall = new Part(); this.roof = new Part();
    this.glow = new Part(); this.lamp = new Part();
  }
  node(name) {
    return node(name, this.v, { children: [
      node("wall", this.wall, { material: "wall" }),
      node("roof", this.roof, { material: "roof" }),
      node("window_paper", this.glow, { material: "glow", noShadow: true }),
      node("lanterns", this.lamp, { material: "lamp", noShadow: true }),
    ] });
  }
  // 창호: 틀 + 격자 + 창호지. 로컬 +z를 향하는 모양을 rotY로 돌려 붙인다.
  window(w, h, x, y, z, rotY = 0) {
    const f = new Part(), p = new Part();
    p.quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], PAPER);
    for (const s of [-1, 1]) {
      f.box(w + 0.2, 0.11, 0.12, WOOD_D, 0, s * (h / 2 + 0.02), 0.03);
      f.box(0.11, h, 0.12, WOOD_D, s * (w / 2 + 0.02), 0, 0.03);
    }
    const n = Math.max(3, Math.round(w / 0.27));
    for (let i = 1; i < n; i++) f.box(0.028, h, 0.035, WOOD, -w / 2 + (i * w) / n, 0, 0.025);
    for (const t of [0.14, 0.3, 0.7, 0.86]) f.box(w, 0.028, 0.035, WOOD, 0, -h / 2 + t * h, 0.03);
    f.box(w + 0.34, 0.07, 0.2, WOOD, 0, -h / 2 - 0.07, 0.06); // 창턱
    this.v.merge(f, { t: [x, y, z], r: [0, rotY, 0] });
    this.glow.merge(p, { t: [x, y, z], r: [0, rotY, 0] });
  }
  // 둥근 기둥 + 주춧돌
  column(x, z, y0, y1, r = 0.17) {
    this.v.lathe([[r * 1.75, 0], [r * 1.95, 0.08], [r * 1.5, 0.2], [r * 1.12, 0.24]], STONE, { x, y: y0, z, seg: 12 });
    this.v.tube([[x, y0 + 0.22, z], [x, y1, z]], [r * 1.05, r * 0.9], RED, { seg: 12 });
  }
  // 공포: 기둥머리에서 단마다 넓어지는 짜임
  bracket(x, y, z, rotY = 0) {
    const g = new Part();
    g.rbox(0.34, 0.12, 0.34, 0.03, TEAL, 0, 0.06, 0);
    g.rbox(0.72, 0.11, 0.16, 0.025, WOOD, 0, 0.175, 0);
    g.rbox(0.16, 0.11, 0.62, 0.025, WOOD, 0, 0.175, 0);
    for (const s of [-1, 1]) g.rbox(0.18, 0.09, 0.2, 0.02, TEAL, s * 0.3, 0.27, 0);
    g.rbox(1.0, 0.1, 0.15, 0.02, WOOD_D, 0, 0.36, 0);
    this.v.merge(g, { t: [x, y, z], r: [0, rotY, 0] });
  }
  // 주름 등롱 (fallback 점광원 위치와 같은 중심)
  lantern(x, y, z, s = 1, seg = 14) {
    const rows = [];
    const n = seg < 12 ? 6 : 8;
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      rows.push([(0.1 + 0.2 * Math.sin(t * Math.PI)) * s, (t - 0.5) * 0.46 * s]);
    }
    this.lamp.lathe(rows, LANTERN, { x, y, z, seg, smooth: false });
    for (const k of [-1, 1]) this.v.lathe([[0.001, -0.035], [0.125, -0.035], [0.125, 0.035], [0.001, 0.035]], GOLD,
      { x, y: y + k * 0.255 * s, z, seg: 10, sx: s, sz: s, smooth: false });
    this.v.tube([[x, y + 0.28 * s, z], [x, y + 0.5 * s, z]], 0.012, WOOD_D, { seg: 4 });
    this.v.blob([x, y - 0.33 * s, z], 0.04 * s, 0.05 * s, 0.04 * s, GOLD, 6, 4);
    this.v.tube([[x, y - 0.36 * s, z], [x, y - 0.66 * s, z]], [0.02 * s, 0.065 * s], LANTERN, { seg: 8 });
  }
  plaque(w, h, x, y, z) { // 글씨 없는 현판 틀
    this.v.rbox(w, h, 0.1, 0.025, 0x2c1e14, x, y, z);
    for (const s of [-1, 1]) {
      this.v.rbox(w + 0.16, 0.09, 0.15, 0.025, GOLD, x, y + s * h / 2, z + 0.01);
      this.v.rbox(0.09, h, 0.15, 0.025, GOLD, x + s * w / 2, y, z + 0.01);
    }
  }
  stonePlinth(w, d, h) {
    this.v.rbox(w, h - 0.08, d, 0.03, STONE_D, 0, (h - 0.08) / 2, 0);
    this.v.rbox(w + 0.14, 0.1, d + 0.14, 0.03, STONE, 0, h - 0.05, 0);
    for (let x = -w / 2 + 1; x < w / 2 - 0.5; x += 1.25) // 돌 이음매
      for (const s of [-1, 1]) this.v.box(0.035, h - 0.14, 0.02, 0x5c5448, x, (h - 0.1) / 2, s * (d / 2 + 0.006));
  }
}

export function buildInn() {
  const k = new Kit(), v = k.v;
  const W = 14, D = 10, H = 3.2, y0 = 0.35, top = y0 + H;
  k.stonePlinth(15, 11, y0);
  for (const [w, h, d, z] of [[4.6, 0.13, 0.5, 6.15], [4.0, 0.25, 0.45, 5.75]])
    v.rbox(w, h, d, 0.025, STONE, 0, h / 2, z);
  // 벽 (정문 x -1.2..1.2)
  k.wall.box(W, H, 0.34, 0xffffff, 0, y0 + H / 2, -D / 2);
  for (const s of [-1, 1]) {
    k.wall.box(0.34, H, D, 0xffffff, s * W / 2, y0 + H / 2, 0);
    k.wall.box(5.8, H, 0.34, 0xffffff, s * 4.1, y0 + H / 2, D / 2);
  }
  k.wall.box(2.4, 0.8, 0.34, 0xffffff, 0, top - 0.4, D / 2);
  // 목조 뼈대: 하인방·중인방·창방과 벽기둥
  const beam = (y, h, color) => {
    v.box(W + 0.5, h, 0.46, color, 0, y, -D / 2);
    for (const s of [-1, 1]) {
      v.box(0.46, h, D + 0.5, color, s * W / 2, y, 0);
      v.box(5.9, h, 0.46, color, s * 4.15, y, D / 2);
    }
  };
  beam(y0 + 0.28, 0.56, WOOD_D);
  beam(y0 + 0.66, 0.12, WOOD);
  beam(top - 0.12, 0.24, WOOD);
  v.box(2.5, 0.24, 0.46, WOOD, 0, top - 0.12, D / 2);
  v.box(2.5, 0.16, 0.46, WOOD_D, 0, top - 0.78, D / 2);
  for (const x of [-7, -4.15, -1.28, 1.28, 4.15, 7])
    for (const s of [-1, 1]) v.box(0.24, H, 0.46, WOOD_D, x, y0 + H / 2, s * D / 2);
  for (const z of [-1.9, 1.3])
    for (const s of [-1, 1]) v.box(0.46, H, 0.24, WOOD_D, s * W / 2, y0 + H / 2, z);
  // 회랑 기둥 열
  for (const x of [-6.8, -4.15, -1.75, 1.75, 4.15, 6.8]) {
    k.column(x, 5.62, y0, top - 0.02, 0.15);
    k.bracket(x, top - 0.18, 5.62);
  }
  v.box(14.4, 0.2, 0.22, WOOD_D, 0, top + 0.02, 5.62);
  v.box(14.4, 0.14, 0.1, TEAL, 0, top - 0.2, 5.66);
  // 창
  for (const x of [-5.55, -2.72, 2.72, 5.55]) k.window(1.7, 1.45, x, y0 + 1.75, D / 2 + 0.2);
  for (const z of [-3.45, -0.3, 2.9]) {
    k.window(1.5, 1.4, -W / 2 - 0.2, y0 + 1.75, z, -Math.PI / 2);
    k.window(1.5, 1.4, W / 2 + 0.2, y0 + 1.75, z, Math.PI / 2);
  }
  for (const x of [-4.8, -1.6, 1.6, 4.8]) k.window(1.6, 1.4, x, y0 + 1.75, -D / 2 - 0.2, Math.PI);
  // 안으로 열린 문짝
  for (const s of [-1, 1]) {
    const door = new Part();
    door.rbox(1.12, 2.3, 0.08, 0.02, WOOD, 0, 0, 0);
    for (let i = -2; i <= 2; i++) door.box(0.03, 0.9, 0.11, WOOD_D, i * 0.18, 0.5, 0);
    door.box(0.9, 0.06, 0.11, WOOD_D, 0, 0.98, 0); door.box(0.9, 0.06, 0.11, WOOD_D, 0, 0.02, 0);
    door.rbox(0.82, 0.62, 0.11, 0.02, WOOD_D, 0, -0.55, 0);
    door.blob([-s * 0.42, 0, 0.08], 0.06, 0.06, 0.04, GOLD, 8, 5);
    v.merge(door, { t: [s * 1.45, y0 + 1.16, D / 2 - 0.65], r: [0, s * 1.15, 0] });
  }
  k.plaque(2.9, 0.62, 0, top - 0.38, 5.84);
  for (const s of [-1, 1]) {
    k.lantern(s * 2.45, top - 0.58, 6.0);
    k.lantern(s * 5.5, top - 0.55, 5.95, 0.85);
  }
  curvedRoof(k.roof, v, { W, D, eaveY: top + 0.33, ridgeY: top + 2.05, over: 1.3, lift: 0.62,
    ribGap: 0.46, cols: 18, ridgeHalf: 4.2 });
  return k.node("inn");
}

// 전각 (8×6 기준, 게임이 건물 크기에 맞춰 늘인다). 거점에 수백 채가 깔리므로 가볍게.
export function buildHall() {
  const k = new Kit(), v = k.v;
  const W = 8, D = 6, H = 3.4, y0 = 0.4, top = y0 + H;
  v.rbox(W + 1.2, y0, D + 1.2, 0.05, STONE, 0, y0 / 2, 0);
  v.rbox(3.0, 0.2, 0.9, 0.03, STONE_D, 0, 0.1, D / 2 + 1.0);
  k.wall.box(W, H + 0.25, D, 0xffffff, 0, y0 + (H + 0.25) / 2, 0);
  v.box(W + 0.12, 0.6, D + 0.12, WOOD_D, 0, y0 + 0.3, 0);
  v.box(W + 0.14, 0.3, D + 0.14, WOOD, 0, top - 0.15, 0);
  v.box(W + 0.16, 0.08, D + 0.16, TEAL, 0, top - 0.34, 0);
  for (const x of [-W / 2, -1.25, 1.25, W / 2])
    for (const s of [-1, 1]) v.box(0.22, H, 0.16, WOOD_D, x, y0 + H / 2, s * (D / 2 + 0.03));
  for (const s of [-1, 1]) {
    v.box(0.16, H, 0.22, WOOD_D, s * (W / 2 + 0.03), y0 + H / 2, 0);
    k.column(s * 3.3, D / 2 + 0.55, y0, top, 0.14);
    k.bracket(s * 3.3, top - 0.26, D / 2 + 0.55);
    k.lantern(s * 2.55, top - 0.8, D / 2 + 0.62, 0.85, 9);
  }
  v.box(W + 0.3, 0.18, 0.2, WOOD_D, 0, top + 0.02, D / 2 + 0.55);
  // 두 짝 문
  v.box(1.95, 2.5, 0.08, WOOD_D, 0, y0 + 1.25, D / 2 + 0.04);
  for (const s of [-1, 1]) {
    v.rbox(0.82, 2.3, 0.07, 0.02, RED, s * 0.43, y0 + 1.18, D / 2 + 0.11);
    for (const y of [0.55, 1.15, 1.75])
      for (const x of [0.2, 0.43, 0.66]) v.box(0.055, 0.055, 0.03, GOLD, s * x, y0 + y, D / 2 + 0.155);
    k.window(1.35, 1.35, s * 2.65, y0 + 1.9, D / 2 + 0.09);
    for (const z of [-1.45, 1.45]) k.window(1.3, 1.3, s * (W / 2 + 0.09), y0 + 1.9, z, s * Math.PI / 2);
  }
  curvedRoof(k.roof, v, { W, D, eaveY: top + 0.2, ridgeY: top + 1.95, over: 1.0, lift: 0.55,
    ribGap: 0.72, ribSteps: 4, cols: 8, rows: 5, ribR: 0.12, ridgeHalf: 2.1, rafters: false, beasts: false });
  return k.node("hall");
}

// 성문/산문 패방 (폭 7.2). 기둥 위치 x=±2.6은 충돌 판정과 같다.
export function buildGate() {
  const k = new Kit(), v = k.v;
  for (const s of [-1, 1]) {
    k.column(s * 2.6, 0, 0, 4.45, 0.3);
    k.column(s * 3.68, 0, 0, 3.45, 0.14);
    for (const z of [-1, 1]) { // 포고석
      v.rbox(0.42, 0.34, 0.42, 0.04, STONE_D, s * 2.6, 0.17, z * 0.55);
      v.tube([[s * 2.6 - 0.16, 0.66, z * 0.52], [s * 2.6 + 0.16, 0.66, z * 0.52]], 0.3, STONE, { seg: 14 });
    }
    v.rbox(1.35, 0.24, 0.3, 0.03, WOOD_D, s * 3.14, 3.3, 0);
    // 까치발 (보 밑 장식)
    v.tube([[s * 2.32, 2.85, 0], [s * 2.1, 3.32, 0], [s * 1.62, 3.48, 0]], [0.07, 0.085, 0.05], TEAL, { seg: 7 });
    k.bracket(s * 2.6, 4.45, 0);
    k.lantern(s * 2.6, 3.1, 0.6, 0.9);
    v.tube([[s * 2.6, 3.55, 0.2], [s * 2.6, 3.55, 0.6]], 0.03, WOOD_D, { seg: 5 });
  }
  for (const [y, w, h] of [[3.68, 7.5, 0.4], [4.66, 8.3, 0.42]]) {
    v.rbox(w, h, 0.46, 0.05, RED, 0, y, 0);
    for (const x of [-w / 2 + 0.55, -1.2, 1.2, w / 2 - 0.55]) {
      v.box(0.5, h + 0.015, 0.475, TEAL, x, y, 0);
      for (const s of [-1, 1]) v.box(0.05, h + 0.02, 0.48, GOLD, x + s * 0.28, y, 0);
    }
  }
  for (const x of [-1.75, -0.6, 0.6, 1.75]) k.bracket(x, 3.9, 0);
  k.plaque(2.9, 0.84, 0, 3.03, 0.26);
  curvedRoof(k.roof, v, { W: 8.0, D: 0.8, eaveY: 5.02, ridgeY: 5.75, over: 0.75, lift: 0.5,
    ribGap: 0.42, ribSteps: 4, cols: 16, rows: 4, ridgeHalf: 3.6 });
  return k.node("city_gate");
}
