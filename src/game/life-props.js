// life-props.js — 일상생활 소품 3종(낚싯대 · 낚은 물고기 · 약초 다발) 순수 기하 + Three.js 빌더.
// 좌표 규격: 원점(0,0,0) = 손 그립/중심, 앞쪽/끝 방향 = +Z.
import { norm, cross, sub, rgb } from "./geom.js";

const TAU = Math.PI * 2;

export const LIFE_PROP_CATALOG = [
  {
    id: "fishing_rod",
    name: "대나무 낚싯대",
    activity: "fishing",
    length: 1.95,
    description: "그립 중심 원점, +Z 방향으로 가늘어지는 황죽 낚싯대 + 붉은 손잡이끈 + 황동 릴",
  },
  {
    id: "caught_fish",
    name: "강호 잉어",
    activity: "fishing",
    length: 0.46,
    description: "배 중심 원점, +Z 머리 방향, 청은색 등·밝은 배·붉은 지느러미 저폴리곤 물고기",
  },
  {
    id: "herb_bundle",
    name: "영초 약초 다발",
    activity: "herbalism",
    length: 0.36,
    description: "줄기 그립 원점, 흙 묻은 뿌리(-Z) + 청록 약초 잎·금빛 봉오리(+Z)",
  },
];

export const LIFE_PROP_BY_ID = Object.fromEntries(LIFE_PROP_CATALOG.map((p) => [p.id, p]));

function newBuf() {
  return { pos: [], nor: [], col: [], idx: [] };
}

function addTri(b, p0, p1, p2, c0, c1 = c0, c2 = c0) {
  const n = norm(cross(sub(p1, p0), sub(p2, p0)));
  const base = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  b.nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  b.col.push(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]);
  b.idx.push(base, base + 1, base + 2);
}

function addTube(b, z0, z1, r0, r1, segs, col0, col1 = col0, y0 = 0, y1 = 0) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    const p00 = [Math.cos(a0) * r0, Math.sin(a0) * r0 + y0, z0];
    const p10 = [Math.cos(a1) * r0, Math.sin(a1) * r0 + y0, z0];
    const p01 = [Math.cos(a0) * r1, Math.sin(a0) * r1 + y1, z1];
    const p11 = [Math.cos(a1) * r1, Math.sin(a1) * r1 + y1, z1];
    addTri(b, p00, p10, p11, col0, col0, col1);
    addTri(b, p00, p11, p01, col0, col1, col1);
  }
}

function addBox(b, cx, cy, cz, hx, hy, hz, col) {
  const v = [
    [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
    [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
    [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
  ];
  const faces = [
    [0, 3, 2, 1], [4, 5, 6, 7],
    [0, 1, 5, 4], [2, 3, 7, 6],
    [0, 4, 7, 3], [1, 2, 6, 5],
  ];
  for (const [a, c, d, e] of faces) {
    addTri(b, v[a], v[c], v[d], col);
    addTri(b, v[a], v[d], v[e], col);
  }
}

// 1) 대나무 낚싯대 (원점=손 그립, 총 1.95m, -0.22..+1.73m)
function buildFishingRod() {
  const b = newBuf();
  const gripC = rgb(0x8e2e24);
  const bambooC = rgb(0xb8964e);
  const nodeC = rgb(0x6e5428);
  const tipC = rgb(0xd8c896);
  const brassC = rgb(0xc89e3c);
  const lineC = rgb(0xe8f0f8);

  // 손잡이 + 뒤 마개
  addTube(b, -0.22, 0.14, 0.017, 0.016, 8, gripC, gripC);
  addTube(b, -0.24, -0.22, 0.019, 0.018, 8, nodeC, nodeC);
  // 황동 릴 (손잡이 앞쪽 아래)
  addBox(b, 0, -0.048, 0.18, 0.022, 0.032, 0.032, brassC);
  // 마디 있는 대나무 장대 (약간 위쪽/앞쪽 호를 그림)
  const segs = [
    [0.14, 0.56, 0.014, 0.012, 0.0, 0.008],
    [0.56, 0.98, 0.012, 0.0095, 0.008, 0.012],
    [0.98, 1.38, 0.0095, 0.0068, 0.012, 0.002],
    [1.38, 1.73, 0.0068, 0.0038, 0.002, -0.035],
  ];
  for (const [z0, z1, r0, r1, y0, y1] of segs) {
    addTube(b, z0, z1, r0, r1, 6, bambooC, z1 > 1.5 ? tipC : bambooC, y0, y1);
    addTube(b, z0 - 0.01, z0 + 0.012, r0 * 1.24, r0 * 1.24, 6, nodeC, nodeC, y0, y0);
  }
  // 낚싯줄(끝에서 아래로 살짝 늘어진 짧은 기준선)
  addTube(b, 1.72, 1.735, 0.0018, 0.0016, 4, lineC, lineC, -0.035, -0.46);
  return { ...b, roughness: 0.58, metalness: 0.12, doubleSided: true };
}

// 2) 강호 잉어 (원점=몸통 중심, +Z 머리, 전체 ~0.46m)
function buildCaughtFish() {
  const b = newBuf();
  const topC = rgb(0x3a647a);
  const bellyC = rgb(0xe6dec8);
  const finC = rgb(0xc85838);

  // 머리(앞쪽 뿔) → 몸통 중앙 → 꼬리 자루
  const head = [0, 0.005, 0.22];
  const tailRoot = [0, 0, -0.14];
  const rings = [
    { z: 0.12, rx: 0.042, ry: 0.056 },
    { z: 0.0, rx: 0.056, ry: 0.078 },
    { z: -0.08, rx: 0.036, ry: 0.052 },
  ];
  const ringPts = rings.map((r) => [
    [0, r.ry, r.z],
    [r.rx, 0, r.z],
    [0, -r.ry, r.z],
    [-r.rx, 0, r.z],
  ]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const c = i === 0 || i === 3 ? topC : bellyC;
    addTri(b, head, ringPts[0][j], ringPts[0][i], c);
    addTri(b, ringPts[0][i], ringPts[0][j], ringPts[1][j], c);
    addTri(b, ringPts[0][i], ringPts[1][j], ringPts[1][i], c);
    addTri(b, ringPts[1][i], ringPts[1][j], ringPts[2][j], c);
    addTri(b, ringPts[1][i], ringPts[2][j], ringPts[2][i], c);
    addTri(b, ringPts[2][i], ringPts[2][j], tailRoot, c);
  }
  // 꼬리지느러미 (부채형)
  addTri(b, tailRoot, [0, 0.082, -0.24], [0, 0, -0.21], finC);
  addTri(b, tailRoot, [0, 0, -0.21], [0, -0.082, -0.24], finC);
  // 등지느러미
  addTri(b, [0, 0.058, 0.08], [0, 0.125, -0.02], [0, 0.048, -0.09], finC);
  // 양 가슴지느러미
  addTri(b, [0.044, -0.018, 0.06], [0.105, -0.036, -0.02], [0.042, -0.028, -0.02], finC);
  addTri(b, [-0.044, -0.018, 0.06], [-0.042, -0.028, -0.02], [-0.105, -0.036, -0.02], finC);
  return { ...b, roughness: 0.34, metalness: 0.22, doubleSided: true };
}

// 3) 영초 약초 다발 (원점=줄기 그립, -0.14..+0.22m)
function buildHerbBundle() {
  const b = newBuf();
  const rootC = rgb(0x6e4f32);
  const stemC = rgb(0x3a6e38);
  const leafC = rgb(0x3ea064);
  const flowerC = rgb(0xf0ca54);

  // 뿌리(-Z)
  addTube(b, -0.13, -0.02, 0.012, 0.02, 5, rootC, stemC);
  // 줄기
  addTube(b, -0.02, 0.18, 0.012, 0.008, 6, stemC, stemC);
  // 사방 잎사귀 5매
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const dx = Math.cos(a), dy = Math.sin(a);
    const zBase = 0.06 + (i % 2) * 0.03;
    const tip = [dx * 0.095, dy * 0.095, zBase + 0.11];
    const sideA = [-dy * 0.028, dx * 0.028, zBase + 0.04];
    const sideB = [dy * 0.028, -dx * 0.028, zBase + 0.04];
    addTri(b, [0, 0, zBase], sideA, tip, stemC, leafC, leafC);
    addTri(b, [0, 0, zBase], tip, sideB, stemC, leafC, leafC);
  }
  // 금빛 꽃봉오리(+Z 끝)
  addBox(b, 0, 0, 0.195, 0.024, 0.024, 0.026, flowerC);
  return { ...b, roughness: 0.72, metalness: 0.0, doubleSided: true };
}

export function buildLifePropGeometry(id) {
  switch (id) {
    case "fishing_rod": return buildFishingRod();
    case "caught_fish": return buildCaughtFish();
    case "herb_bundle": return buildHerbBundle();
    default: throw new Error(`Unknown life prop: ${id}`);
  }
}

export function buildLifePropMesh(id) {
  const geo = buildLifePropGeometry(id);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(geo.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(geo.nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(geo.col, 3));
  g.setIndex(geo.idx);
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: geo.roughness,
    metalness: geo.metalness,
    side: geo.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (THREE.ColorManagement?.legacyMode !== false) m.color.convertSRGBToLinear();
  const mesh = new THREE.Mesh(g, m);
  mesh.name = `life_prop_${id}`;
  mesh.castShadow = true;
  return mesh;
}
