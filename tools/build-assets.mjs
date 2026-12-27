// 강호행 절차 생성 에셋 빌더
// 외부 다운로드 없이 코드로 디테일 모델을 만들어 텍스트 glTF(.gltf)로 저장한다.
// 버퍼는 base64 data URI로 내장한다 — GitHub 푸시 도구가 UTF-8 텍스트만 올릴 수 있어
// 바이너리 .glb 대신 텍스트 .gltf를 쓴다. 로더는 .glb도 계속 파싱할 수 있다.
// 규약: Y-up, 1 unit = 1m, 바닥 중앙 피벗(0,0,0), 전방 +Z(게임 내 회전으로 맞춤).
// 사용법: node tools/build-assets.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "models");
mkdirSync(OUT, { recursive: true });

// ---------- 작은 3D 빌더: 파트(상자/원기둥/원뿔/구/프리즘)를 노드별 메시로 합친다 ----------
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const srgbToLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));

class Part {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  quad(a, b, c, d, color) { // a-b-c-d (반시계), 평면 셰이딩
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const base = this.pos.length / 3, col = srgbToLinear(hex(color));
    for (const p of [a, b, c, d]) { this.pos.push(...p); this.nor.push(...n); this.col.push(...col); }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  tri(a, b, c, color) { this.quad(a, b, c, c, color); }
  // 회전 적용 헬퍼: 중심 c 기준 Euler XYZ(라디안)
  xf(p, c, rot) {
    let [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const [rx, ry, rz] = rot || [0, 0, 0];
    let t;
    t = y * Math.cos(rx) - z * Math.sin(rx); z = y * Math.sin(rx) + z * Math.cos(rx); y = t;
    t = x * Math.cos(ry) + z * Math.sin(ry); z = -x * Math.sin(ry) + z * Math.cos(ry); x = t;
    t = x * Math.cos(rz) - y * Math.sin(rz); y = x * Math.sin(rz) + y * Math.cos(rz); x = t;
    return [x + c[0], y + c[1], z + c[2]];
  }
  box(w, h, d, color, x = 0, y = 0, z = 0, rot = null) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2;
    const c = [x, y, z], X = (p) => this.xf(p, c, rot);
    this.quad(X([x0, y0, z1]), X([x1, y0, z1]), X([x1, y1, z1]), X([x0, y1, z1]), color); // 앞 +Z
    this.quad(X([x1, y0, z0]), X([x0, y0, z0]), X([x0, y1, z0]), X([x1, y1, z0]), color); // 뒤
    this.quad(X([x1, y0, z1]), X([x1, y0, z0]), X([x1, y1, z0]), X([x1, y1, z1]), color); // 우
    this.quad(X([x0, y0, z0]), X([x0, y0, z1]), X([x0, y1, z1]), X([x0, y1, z0]), color); // 좌
    this.quad(X([x0, y1, z1]), X([x1, y1, z1]), X([x1, y1, z0]), X([x0, y1, z0]), color); // 위
    this.quad(X([x0, y0, z0]), X([x1, y0, z0]), X([x1, y0, z1]), X([x0, y0, z1]), color); // 아래
    return this;
  }
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 12, rot = null) {
    const c = [x, y, z], X = (p) => this.xf(p, c, rot);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (r, a, yy) => X([x + Math.cos(a) * r, yy, z + Math.sin(a) * r]);
      this.quad(p(rb, a0, y - h / 2), p(rb, a1, y - h / 2), p(rt, a1, y + h / 2), p(rt, a0, y + h / 2), color);
      if (rt > 0.001) this.tri(X([x, y + h / 2, z]), p(rt, a0, y + h / 2), p(rt, a1, y + h / 2), color);
      this.tri(X([x, y - h / 2, z]), p(rb, a1, y - h / 2), p(rb, a0, y - h / 2), color);
    }
    return this;
  }
  cone(r, h, color, x = 0, y = 0, z = 0, seg = 12, rot = null) {
    return this.cyl(0.001, r, h, color, x, y, z, seg, rot);
  }
  sphere(r, color, x = 0, y = 0, z = 0, seg = 12, rings = 8, sy = 1) {
    for (let j = 0; j < rings; j++) {
      const t0 = (j / rings) * Math.PI, t1 = ((j + 1) / rings) * Math.PI;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const P = (t, a) => [x + r * Math.sin(t) * Math.cos(a), y + r * sy * Math.cos(t), z + r * Math.sin(t) * Math.sin(a)];
        this.quad(P(t0, a0), P(t0, a1), P(t1, a1), P(t1, a0), color);
      }
    }
    return this;
  }
  // 기와 지붕 한쪽 면: 처마 끝이 살짝 들리는 곡선 프로파일을 구간으로 나눠 만든다.
  // ridgeZ/ridgeY에서 eaveZ/eaveY로 내려가며 곡률을 준다. tileRows로 기와 골 표현.
  roofSlope(width, ridgeZ, ridgeY, eaveZ, eaveY, color, tileColor) {
    const steps = 6;
    const prof = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = ridgeZ + (eaveZ - ridgeZ) * t;
      // 처마 쪽에서 완만해지며 끝이 들리는 곡선
      const y = ridgeY + (eaveY - ridgeY) * Math.pow(t, 1.35) + Math.pow(Math.max(0, t - 0.82) / 0.18, 2) * 0.16;
      prof.push([z, y]);
    }
    for (let i = 0; i < steps; i++) {
      const [z0, y0] = prof[i], [z1, y1] = prof[i + 1];
      this.quad([-width / 2, y0, z0], [width / 2, y0, z0], [width / 2, y1, z1], [-width / 2, y1, z1], color);
      this.quad([width / 2, y0 - 0.14, z0], [-width / 2, y0 - 0.14, z0],
                [-width / 2, y1 - 0.14, z1], [width / 2, y1 - 0.14, z1], 0x4a3826); // 처마 밑면
    }
    // 기와 단 줄: 경사를 가로지르는 얇은 띠
    for (let i = 1; i < steps; i++) {
      const [z, y] = prof[i];
      this.box(width, 0.07, 0.16, tileColor, 0, y + 0.02, z, [Math.atan2(eaveZ - ridgeZ, ridgeY - eaveY) * 0.4, 0, 0]);
    }
    // 기와 골: 경사를 따라 내려가는 얇은 원기둥 줄
    const cols = Math.floor(width / 0.66);
    const [rz, ry] = prof[0], [ez, ey] = prof[steps];
    const slopeLen = Math.hypot(ez - rz, ey - ry);
    for (let i = 0; i <= cols; i++) {
      const x = -width / 2 + (i / cols) * width;
      this.cyl(0.065, 0.065, slopeLen, tileColor, x, (ry + ey) / 2 + 0.035, (rz + ez) / 2, 6,
        [Math.atan2(-(ez - rz), ey - ry), 0, 0]);
    }
    return this;
  }
}

// 노드 트리: {name, part?, translation?, rotation?(quat), scale?, children?[]}
function node(name, part, opts = {}) {
  return { name, part, translation: opts.t || [0, 0, 0], rotation: opts.r || null,
           scale: opts.s || null, children: opts.children || [], material: opts.material || null };
}

// ---------- glTF 직렬화 (텍스트 .gltf + base64 버퍼) ----------
function writeGltf(file, root, materials) {
  const nodes = [], meshes = [], accessors = [], bufferViews = [], chunks = [];
  let offset = 0;
  const pushBuffer = (arr, type) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf); if (pad) chunks.push(Buffer.alloc(pad));
    offset += buf.length + pad;
    return bufferViews.length - 1;
  };
  const addAccessor = (arr, type, compType, minMax, normalized = false) => {
    const view = pushBuffer(arr);
    const count = arr.length / (type === "SCALAR" ? 1 : type === "VEC2" ? 2 : type === "VEC3" ? 3 : 4);
    const acc = { bufferView: view, componentType: compType, count, type };
    if (normalized) acc.normalized = true;
    if (minMax) { acc.min = minMax[0]; acc.max = minMax[1]; }
    accessors.push(acc);
    return accessors.length - 1;
  };
  const bounds = (pos) => {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3)
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
    return [mn, mx];
  };
  const matIndex = new Map();
  const materialFor = (name) => {
    if (!name) name = "vertex";
    if (matIndex.has(name)) return matIndex.get(name);
    const def = (materials && materials[name]) || {};
    const base = def.color != null ? [...srgbToLinear(hex(def.color)), 1] : [1, 1, 1, 1];
    matIndex.set(name, matIndex.size);
    return matIndex.get(name);
  };
  const matDefs = [];
  const ensureMaterial = (name) => {
    const i = materialFor(name);
    if (!matDefs[i]) {
      const def = (materials && materials[name]) || {};
      const base = def.color != null ? [...srgbToLinear(hex(def.color)), def.opacity ?? 1] : [1, 1, 1, 1];
      matDefs[i] = { name: name || "vertex",
        pbrMetallicRoughness: { baseColorFactor: base, metallicFactor: def.metallic ?? 0.0, roughnessFactor: def.roughness ?? 0.85 },
        doubleSided: true };
      if ((def.opacity ?? 1) < 1) matDefs[i].alphaMode = "BLEND";
      if (def.emissive != null) matDefs[i].emissiveFactor = srgbToLinear(hex(def.emissive));
    }
    return i;
  };
  const walk = (n) => {
    const idx = nodes.length;
    const out = { name: n.name };
    nodes.push(out);
    if (n.translation.some((v) => v !== 0)) out.translation = n.translation;
    if (n.rotation) out.rotation = n.rotation;
    if (n.scale) out.scale = n.scale;
    if (n.part && n.part.pos.length) {
      const p = n.part;
      const pos = new Float32Array(p.pos), nor = new Float32Array(p.nor);
      // AO 흉내 + 면별 색 변주: 아래쪽·아래 향한 면은 어둡게, 면마다 미세하게
      // 다른 명암으로 스타일라이즈드 로우폴리 질감을 만든다.
      const col = new Float32Array(p.col);
      {
        const [mn, mx] = bounds(p.pos);
        const spanY = Math.max(0.001, mx[1] - mn[1]);
        for (let i = 0; i < pos.length / 3; i++) {
          const yn = (p.pos[i * 3 + 1] - mn[1]) / spanY;
          let f = 0.74 + 0.34 * Math.pow(yn, 0.7);          // 아래 그늘
          f *= 0.82 + 0.18 * Math.max(0, p.nor[i * 3 + 1]); // 아래 향한 면 어둡게
          const q = Math.floor(i / 4);                       // 면(quad) 단위 변주
          let hsh = (q * 2654435761) >>> 0;
          hsh = ((hsh ^ (hsh >> 13)) * 1274126177) >>> 0;
          f *= 0.94 + ((hsh % 1000) / 1000) * 0.12;
          col[i * 3] *= f; col[i * 3 + 1] *= f; col[i * 3 + 2] *= f;
        }
      }
      const use32 = pos.length / 3 > 65535;
      const ind = use32 ? new Uint32Array(p.idx) : new Uint16Array(p.idx);
      // 법선 Int8 / 색상 Uint8 양자화: 파일이 절반 이하로 줄고 화면 차이는 없다
      const norQ = new Int8Array(nor.length);
      for (let i = 0; i < nor.length; i++) norQ[i] = Math.round(Math.max(-1, Math.min(1, nor[i])) * 127);
      const colQ = new Uint8Array(col.length);
      for (let i = 0; i < col.length; i++) colQ[i] = Math.round(Math.max(0, Math.min(1, col[i])) * 255);
      meshes.push({ name: n.name, primitives: [{
        attributes: {
          POSITION: addAccessor(pos, "VEC3", 5126, bounds(p.pos)),
          NORMAL: addAccessor(norQ, "VEC3", 5120, null, true),
          COLOR_0: addAccessor(colQ, "VEC3", 5121, null, true),
        },
        indices: addAccessor(ind, "SCALAR", use32 ? 5125 : 5123),
        material: ensureMaterial(n.material),
      }] });
      out.mesh = meshes.length - 1;
    }
    if (n.children.length) out.children = n.children.map(walk);
    return idx;
  };
  const rootIdx = walk(root);
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: "2.0", generator: "ganghohaeng build-assets (procedural)" },
    scene: 0,
    scenes: [{ name: root.name, nodes: [rootIdx] }],
    nodes, meshes, materials: matDefs, accessors, bufferViews,
    buffers: [{ byteLength: bin.length,
      uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  };
  const text = JSON.stringify(gltf);
  writeFileSync(join(OUT, file), text, "utf8");
  const total = Buffer.byteLength(text, "utf8");
  const verts = meshes.reduce((s, m) => s + accessors[m.primitives[0].attributes.POSITION].count, 0);
  console.log(`${file}: ${(total / 1024).toFixed(1)}KB nodes=${nodes.length} meshes=${meshes.length} verts=${verts}`);
  return total;
}

// ---------- 공통 팔레트 ----------
const C = {
  wall: 0xe8dcc0, wallDark: 0xd8c8a8, wood: 0x7a5230, woodDark: 0x5f3f24, woodRed: 0xa03a2a,
  roof: 0x4a4a55, roofTile: 0x5a5a66, roofDark: 0x3a3a44, stone: 0x9a8a72, stoneDark: 0x7a6e5c,
  paper: 0xf2e6c8, gold: 0xd9b13d, red: 0xc23a2a, green: 0x4e8a44, pine: 0x2e6a44,
  trunk: 0x5f4630, skin: 0xf0c8a0,
};

// 창호 창문: 틀 + 격자살 + 창호지
function windowUnit(p, w, h, x, y, z, rotY = 0) {
  const g = new Part();
  g.box(w, h, 0.06, C.paper, 0, 0, 0);
  g.box(w + 0.12, 0.1, 0.1, C.woodDark, 0, h / 2, 0.02);
  g.box(w + 0.12, 0.1, 0.1, C.woodDark, 0, -h / 2, 0.02);
  g.box(0.1, h, 0.1, C.woodDark, -w / 2, 0, 0.02);
  g.box(0.1, h, 0.1, C.woodDark, w / 2, 0, 0.02);
  const cols = Math.max(2, Math.round(w / 0.45));
  for (let i = 1; i < cols; i++) g.box(0.045, h, 0.05, C.woodDark, -w / 2 + (i / cols) * w, 0, 0.045);
  for (let i = 1; i < 3; i++) g.box(w, 0.045, 0.05, C.woodDark, 0, -h / 2 + (i / 3) * h, 0.045);
  // 가운데 마름모 문양 (전통 창살)
  const dia = Math.min(w, h) * 0.3;
  for (const [rx, ry, rz] of [[0, dia / 2, 0.78], [0, -dia / 2, -0.78]])
    g.box(dia * 1.35, 0.04, 0.04, C.woodDark, rx, ry, 0.05, [0, 0, rz]);
  g.box(0.09, 0.09, 0.05, C.gold, 0, 0, 0.055, [0, 0, Math.PI / 4]);
  // rotY 회전해 p에 병합
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  const base = p.pos.length / 3;
  for (let i = 0; i < g.pos.length; i += 3) {
    const lx = g.pos[i], ly = g.pos[i + 1], lz = g.pos[i + 2];
    p.pos.push(x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos);
    const nx = g.nor[i], ny = g.nor[i + 1], nz = g.nor[i + 2];
    p.nor.push(nx * cos + nz * sin, ny, -nx * sin + nz * cos);
    p.col.push(g.col[i], g.col[i + 1], g.col[i + 2]);
  }
  for (const ix of g.idx) p.idx.push(base + ix);
}
// 간판판 위에 금색 획으로 글자 흉내 (텍스처 없이 입체 획)
function signStrokes(p, x, y, z, w, chars = 3) {
  const cw = w / chars;
  for (let c = 0; c < chars; c++) {
    const cx = x - w / 2 + cw * (c + 0.5);
    const seed = (c * 37 + chars * 11) % 5;
    p.box(cw * 0.62, 0.055, 0.03, C.gold, cx, y + 0.2, z);
    p.box(0.055, 0.46, 0.03, C.gold, cx + (seed - 2) * 0.04, y, z);
    p.box(cw * (0.4 + seed * 0.07), 0.05, 0.03, C.gold, cx, y - 0.05, z);
    p.box(cw * 0.55, 0.05, 0.03, C.gold, cx, y - 0.22, z);
    if (seed % 2) p.box(0.05, 0.3, 0.03, C.gold, cx - cw * 0.22, y - 0.08, z, [0, 0, 0.5]);
    if (seed % 3) p.box(0.05, 0.3, 0.03, C.gold, cx + cw * 0.22, y - 0.08, z, [0, 0, -0.5]);
  }
}
// 등롱 한 개를 파트에 추가
function lanternUnit(p, x, y, z, color = C.red, s = 1) {
  p.cyl(0.02 * s, 0.02 * s, 0.35 * s, C.woodDark, x, y + 0.42 * s, z, 6);
  p.cyl(0.13 * s, 0.13 * s, 0.07 * s, C.gold, x, y + 0.26 * s, z, 10);
  p.sphere(0.3 * s, color, x, y, z, 12, 8, 0.82);
  p.cyl(0.13 * s, 0.1 * s, 0.07 * s, C.gold, x, y - 0.26 * s, z, 10);
  p.cyl(0.015 * s, 0.05 * s, 0.4 * s, color, x, y - 0.48 * s, z, 8); // 술
}
// 기와 지붕 전체 (양쪽 경사 + 용마루 + 처마 끝 장식)
function tiledRoof(p, width, depth, wallTopY, ridgeY, color = C.roof, tile = C.roofTile) {
  const eaveY = wallTopY + 0.25, half = depth / 2 + 0.9;
  p.roofSlope(width + 1.6, -0.0, ridgeY, half, eaveY, color, tile);       // 앞(+Z)
  const back = new Part();
  back.roofSlope(width + 1.6, 0.0, ridgeY, half, eaveY, color, tile);
  // 뒤쪽은 Z 반전해 병합 (법선 뒤집힘 보정: 인덱스 순서 교환)
  const base = p.pos.length / 3;
  for (let i = 0; i < back.pos.length; i += 3) {
    p.pos.push(back.pos[i], back.pos[i + 1], -back.pos[i + 2]);
    p.nor.push(back.nor[i], back.nor[i + 1], -back.nor[i + 2]);
    p.col.push(back.col[i], back.col[i + 1], back.col[i + 2]);
  }
  for (let i = 0; i < back.idx.length; i += 3)
    p.idx.push(base + back.idx[i], base + back.idx[i + 2], base + back.idx[i + 1]);
  // 용마루 + 양끝 치미(장식)
  p.box(width + 1.7, 0.34, 0.7, C.roofDark, 0, ridgeY + 0.1, 0);
  for (const sx of [-1, 1]) {
    p.box(0.5, 0.8, 0.8, C.roofDark, sx * (width / 2 + 0.75), ridgeY + 0.35, 0, [0, 0, sx * -0.35]);
    p.cone(0.22, 0.7, C.roofDark, sx * (width / 2 + 0.95), ridgeY + 0.75, 0, 8, [0, 0, sx * -0.5]);
  }
  // 박공(측면 삼각 벽)
  for (const sx of [-1, 1]) {
    const x = sx * width / 2;
    p.tri([x, wallTopY, -depth / 2], [x, wallTopY, depth / 2], [x, ridgeY - 0.1, 0], C.wallDark);
  }
}

// ---------- 1. 객잔 (14 x 10, 벽 3.2, 지붕 용마루 ~4.9) ----------
function buildInn() {
  const p = new Part();
  // 기단·돌계단
  p.box(15, 0.35, 11, C.stone, 0, 0.17, 0);
  p.box(4.4, 0.18, 1.1, C.stoneDark, 0, 0.09, 5.9);
  p.box(3.6, 0.18, 0.8, C.stone, 0, 0.27, 5.55);
  // 벽 (앞면 문 구멍 x -1.2..1.2)
  const W = 14, D = 10, H = 3.2, y0 = 0.35;
  p.box(W, H, 0.4, C.wall, 0, y0 + H / 2, -D / 2);
  p.box(0.4, H, D, C.wall, -W / 2, y0 + H / 2, 0);
  p.box(0.4, H, D, C.wall, W / 2, y0 + H / 2, 0);
  p.box(5.8, H, 0.4, C.wall, -4.1, y0 + H / 2, D / 2);
  p.box(5.8, H, 0.4, C.wall, 4.1, y0 + H / 2, D / 2);
  p.box(2.4, 0.95, 0.4, C.wall, 0, y0 + H - 0.47, D / 2); // 인방
  // 벽 하부 목재 띠 + 모서리 기둥
  p.box(W + 0.15, 0.5, D + 0.15, C.woodDark, 0, y0 + 0.25, 0);
  for (const [x, z] of [[-7, -5], [7, -5], [-7, 5], [7, 5]])
    p.cyl(0.19, 0.22, H + 0.3, C.woodRed, x, y0 + H / 2, z, 10);
  // 앞 기둥 열 + 공포(받침) 흉내
  for (const x of [-5.6, -2.8, 2.8, 5.6]) {
    p.cyl(0.17, 0.2, H + 0.55, C.woodRed, x, y0 + (H + 0.55) / 2, 5.7, 10);
    p.box(0.7, 0.22, 0.7, C.woodDark, x, y0 + H + 0.45, 5.7);
    p.box(0.95, 0.16, 0.5, C.wood, x, y0 + H + 0.62, 5.7);
  }
  p.box(W + 0.6, 0.28, 0.35, C.woodDark, 0, y0 + H + 0.32, 5.7); // 앞 도리
  // 창호 창문: 앞 4, 옆 각 2, 뒤 3
  for (const x of [-5.2, -3.1, 3.1, 5.2]) windowUnit(p, 1.5, 1.5, x, y0 + 1.85, D / 2 + 0.22);
  for (const z of [-2.6, 1.8]) {
    windowUnit(p, 1.5, 1.5, -W / 2 - 0.22, y0 + 1.85, z, -Math.PI / 2);
    windowUnit(p, 1.5, 1.5, W / 2 + 0.22, y0 + 1.85, z, Math.PI / 2);
  }
  for (const x of [-4.2, 0, 4.2]) windowUnit(p, 1.5, 1.5, x, y0 + 1.85, -D / 2 - 0.22, Math.PI);
  // 문짝 (열린 상태로 양쪽에)
  for (const sx of [-1, 1]) {
    p.box(1.15, 2.25, 0.09, C.wood, sx * 1.55, y0 + 1.12, D / 2 - 0.55, [0, sx * 0.9, 0]);
    p.sphere(0.07, C.gold, sx * 1.15, y0 + 1.1, D / 2 - 0.15, 8, 6);
  }
  // 간판판 (글자는 게임 라벨이 담당, 판만 모델링)
  p.box(3.4, 0.95, 0.14, C.woodDark, 0, y0 + H + 0.05, 5.95);
  p.box(3.15, 0.72, 0.05, 0x2e2118, 0, y0 + H + 0.05, 6.03);
  signStrokes(p, 0, y0 + H + 0.05, 6.08, 2.7, 3);
  // 처마 등롱
  lanternUnit(p, -2.8, y0 + H - 0.15, 6.05);
  lanternUnit(p, 2.8, y0 + H - 0.15, 6.05);
  lanternUnit(p, -6.4, y0 + H - 0.15, 5.6, C.red, 0.85);
  lanternUnit(p, 6.4, y0 + H - 0.15, 5.6, C.red, 0.85);
  // 지붕
  tiledRoof(p, W, D, y0 + H, y0 + H + 1.55);
  return node("inn", p);
}

// ---------- 2. 전각 (8 x 6 기준, 게임에서 스케일) ----------
function buildHall() {
  const p = new Part();
  const W = 8, D = 6, H = 3.4, y0 = 0.4;
  p.box(W + 1.2, 0.4, D + 1.2, C.stone, 0, 0.2, 0);
  p.box(3.2, 0.2, 1.0, C.stoneDark, 0, 0.1, D / 2 + 1.0);
  p.box(W, H, D, C.wall, 0, y0 + H / 2, 0);
  p.box(W + 0.15, 0.45, D + 0.15, C.woodDark, 0, y0 + 0.22, 0);
  for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]])
    p.cyl(0.18, 0.21, H + 0.3, C.woodRed, x, y0 + H / 2, z, 10);
  for (const x of [-3.2, 3.2]) p.cyl(0.16, 0.19, H + 0.5, C.woodRed, x, y0 + (H + 0.5) / 2, D / 2 + 0.65, 10);
  p.box(W + 0.5, 0.26, 0.32, C.woodDark, 0, y0 + H + 0.3, D / 2 + 0.65);
  // 문 + 창
  p.box(1.7, 2.5, 0.12, C.woodDark, 0, y0 + 1.25, D / 2 + 0.04);
  p.box(0.78, 2.3, 0.06, C.wood, -0.42, y0 + 1.2, D / 2 + 0.12);
  p.box(0.78, 2.3, 0.06, C.wood, 0.42, y0 + 1.2, D / 2 + 0.12);
  p.sphere(0.07, C.gold, -0.14, y0 + 1.2, D / 2 + 0.2, 8, 6);
  p.sphere(0.07, C.gold, 0.14, y0 + 1.2, D / 2 + 0.2, 8, 6);
  for (const x of [-2.7, 2.7]) windowUnit(p, 1.6, 1.6, x, y0 + 1.95, D / 2 + 0.22);
  for (const z of [-1.4, 1.4]) {
    windowUnit(p, 1.4, 1.5, -W / 2 - 0.22, y0 + 1.95, z, -Math.PI / 2);
    windowUnit(p, 1.4, 1.5, W / 2 + 0.22, y0 + 1.95, z, Math.PI / 2);
  }
  p.box(2.8, 0.8, 0.13, C.woodDark, 0, y0 + H + 0.02, D / 2 + 0.85);
  signStrokes(p, 0, y0 + H + 0.02, D / 2 + 0.94, 2.3, 3);
  lanternUnit(p, -3.2, y0 + H - 0.1, D / 2 + 0.9, C.red, 0.9);
  lanternUnit(p, 3.2, y0 + H - 0.1, D / 2 + 0.9, C.red, 0.9);
  tiledRoof(p, W, D, y0 + H, y0 + H + 1.45);
  return node("hall", p);
}

// ---------- 3. 성문/산문 패방 (폭 7.2, 높이 ~5.2) ----------
function buildGate() {
  const p = new Part();
  for (const sx of [-1, 1]) {
    p.cyl(0.34, 0.42, 4.4, C.woodRed, sx * 2.6, 2.2, 0, 12);
    p.cyl(0.55, 0.65, 0.5, C.stone, sx * 2.6, 0.25, 0, 12); // 주춧돌
    p.box(0.8, 0.3, 0.8, C.woodDark, sx * 2.6, 4.5, 0);
    // 버팀 기둥
    p.cyl(0.16, 0.19, 3.4, C.woodRed, sx * 3.6, 1.7, 0, 10);
    p.box(1.3, 0.22, 0.3, C.woodDark, sx * 3.1, 3.35, 0);
  }
  p.box(7.6, 0.42, 0.55, C.woodDark, 0, 3.7, 0);   // 아래 횡목
  p.box(8.4, 0.45, 0.6, C.woodDark, 0, 4.62, 0);   // 위 횡목
  for (const x of [-1.7, 0, 1.7]) p.box(0.28, 0.85, 0.4, C.wood, x, 4.15, 0);
  p.box(3.0, 0.85, 0.14, C.woodDark, 0, 3.05, 0.32); // 현판판
  p.box(2.75, 0.62, 0.05, 0x2e2118, 0, 3.05, 0.4);
  signStrokes(p, 0, 3.05, 0.45, 2.3, 3);
  // 작은 기와 지붕
  const roof = new Part();
  tiledRoof(roof, 8.2, 1.5, 4.85, 5.75);
  const base = p.pos.length / 3;
  for (let i = 0; i < roof.pos.length; i += 3) {
    p.pos.push(roof.pos[i], roof.pos[i + 1], roof.pos[i + 2]);
    p.nor.push(roof.nor[i], roof.nor[i + 1], roof.nor[i + 2]);
    p.col.push(roof.col[i], roof.col[i + 1], roof.col[i + 2]);
  }
  for (const ix of roof.idx) p.idx.push(base + ix);
  lanternUnit(p, -2.6, 3.15, 0.55, C.red, 0.9);
  lanternUnit(p, 2.6, 3.15, 0.55, C.red, 0.9);
  return node("city_gate", p);
}

// ---------- 4. 소나무 ----------
function buildPine() {
  const p = new Part();
  // 굽은 줄기 (구간 원기둥)
  let x = 0, y = 0;
  const bends = [[0.12, 0.9], [0.3, 0.85], [0.18, 0.8], [-0.05, 0.75]];
  for (const [dx, h] of bends) {
    p.cyl(0.16, 0.24, h + 0.15, C.trunk, x + dx / 2, y + h / 2, 0, 9, [0, 0, -Math.atan2(dx, h)]);
    x += dx; y += h;
  }
  // 가지 + 솔잎 덩어리 (납작한 구 여러 개)
  const clusters = [
    [x, y + 0.55, 0, 1.5], [x - 1.15, y - 0.15, 0.3, 1.15], [x + 1.2, y - 0.35, -0.25, 1.05],
    [x - 0.75, y - 0.95, -0.5, 0.9], [x + 0.85, y - 1.15, 0.55, 0.85], [x + 0.1, y - 1.6, -0.2, 0.75],
  ];
  for (const [cx, cy, cz, r] of clusters) {
    p.cyl(0.05, 0.09, Math.hypot(cx - x, cz) + 0.4, C.trunk,
      (x + cx) / 2, cy - 0.32, cz / 2, 7, [Math.atan2(cz, 1) * 0.4, 0, -Math.atan2(cx - x, 1.2)]);
    p.sphere(r, C.pine, cx, cy, cz, 12, 8, 0.42);
    p.sphere(r * 0.74, 0x3a7a4e, cx + r * 0.18, cy + r * 0.24, cz - r * 0.12, 11, 7, 0.4);
    p.sphere(r * 0.52, 0x4a8a58, cx - r * 0.3, cy + r * 0.34, cz + r * 0.2, 10, 6, 0.42);
    p.sphere(r * 0.6, 0x26543a, cx + r * 0.42, cy - r * 0.16, cz + r * 0.3, 9, 6, 0.38);
  }
  // 뿌리·바위
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.cone(0.16, 0.8, C.trunk, Math.cos(a) * 0.4, 0.12, Math.sin(a) * 0.4, 7,
      [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1]);
  }
  p.sphere(0.55, 0x8a8a90, 0.75, 0.18, 0.55, 9, 6, 0.55);
  p.sphere(0.38, 0x7a7a80, -0.7, 0.12, -0.5, 8, 6, 0.5);
  return node("pine", p);
}

// ---------- 5. 대나무 군락 ----------
function buildBamboo() {
  const p = new Part();
  const stalks = [
    [0, 0, 5.6, 0.03], [-0.55, 0.3, 4.8, -0.05], [0.6, -0.25, 5.2, 0.06],
    [-0.3, -0.6, 4.3, -0.02], [0.45, 0.55, 4.6, 0.04], [-0.85, -0.35, 3.9, -0.07],
    [0.9, 0.35, 4.1, 0.08], [0.1, -0.95, 4.9, 0.0],
  ];
  for (const [x, z, h, lean] of stalks) {
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const y0 = (i / segs) * h, sh = h / segs;
      const cx = x + lean * y0;
      p.cyl(0.055, 0.065, sh, i % 2 ? 0x4e9a4e : 0x57a857, cx, y0 + sh / 2, z, 8, [0, 0, -lean]);
      p.cyl(0.075, 0.075, 0.06, 0x3e7a3e, cx + lean * sh / 2, y0 + sh, z, 8); // 마디
    }
    // 잎: 가느다란 원뿔 다발
    const topX = x + lean * h;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + x;
      const ly = h - 0.4 - (i % 3) * 0.55;
      p.cone(0.16, 1.5, i % 2 ? 0x3e8a3e : 0x4e9a4e,
        topX + Math.cos(a) * 0.55, ly, z + Math.sin(a) * 0.55, 6,
        [Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15]);
    }
  }
  p.sphere(0.7, 0x6a7a4a, 0, 0.1, 0, 9, 6, 0.35); // 밑동 풀
  return node("bamboo", p);
}

// ---------- 6. 등롱 기둥 ----------
function buildLantern() {
  const p = new Part();
  p.cyl(0.3, 0.42, 0.4, C.stone, 0, 0.2, 0, 10);
  p.cyl(0.07, 0.1, 2.7, C.woodDark, 0, 1.55, 0, 9);
  p.box(0.95, 0.11, 0.11, C.woodDark, 0.32, 2.82, 0);       // 가로대
  p.box(0.11, 0.5, 0.11, C.woodDark, 0, 2.62, 0, [0, 0, 0.6]); // 버팀
  lanternUnit(p, 0.72, 2.25, 0, C.red, 1.15);
  // 작은 지붕
  p.cone(0.55, 0.4, C.roof, 0, 3.15, 0, 4);
  p.sphere(0.09, C.gold, 0, 3.42, 0, 8, 6);
  return node("lantern", p);
}

// ---------- 7. 캐릭터 (노드 분리: 팔·다리 피벗 + 스타일 변형 노드) ----------
// 한 파일 안에 머리/모자/수염/소지품 변형 노드를 전부 넣고, 게임이 NPC
// 직업·이름에 따라 보이는 노드만 켠다 (characters.js PERSON_STYLES).
// 재질: robe/trim/belt/legs/hair/skin은 게임이 인스턴스별로 색을 입힌다.
function buildCharacter() {
  const W = 0xffffff;
  // ----- 도포 몸통 -----
  const robe = new Part();
  robe.cyl(0.24, 0.34, 0.62, W, 0, 1.12, 0, 11);            // 가슴
  robe.cyl(0.34, 0.44, 0.42, W, 0, 0.72, 0, 11);            // 허리~자락 시작
  robe.cyl(0.44, 0.6, 0.52, W, 0, 0.32, 0, 11);             // 퍼지는 자락
  robe.box(0.3, 0.66, 0.05, W, 0, 0.6, 0.5, [0.16, 0, 0]);  // 앞자락 겹침
  robe.box(0.26, 0.5, 0.05, W, 0.13, 0.66, 0.48, [0.14, 0, -0.1]);
  for (let i = 0; i < 8; i++) {                              // 자락 주름
    const a = (i / 8) * Math.PI * 2;
    robe.box(0.045, 0.5, 0.045, W, Math.cos(a) * 0.52, 0.32, Math.sin(a) * 0.52,
      [Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24]);
  }
  const trim = new Part(); // 옷깃·자락 끝·소매 끝 장식 (accent 색)
  trim.box(0.36, 0.11, 0.06, W, -0.02, 1.3, 0.26, [0.45, 0, 0.5]);  // 옷깃 V
  trim.box(0.36, 0.11, 0.06, W, 0.02, 1.3, 0.26, [0.45, 0, -0.5]);
  trim.cyl(0.6, 0.64, 0.1, W, 0, 0.1, 0, 11);               // 자락 끝단
  trim.cyl(0.27, 0.3, 0.09, W, 0, 1.42, 0, 10);             // 목둘레
  const belt = new Part();
  belt.cyl(0.4, 0.43, 0.17, W, 0, 0.86, 0, 11);
  belt.box(0.18, 0.13, 0.06, C.gold, 0, 0.86, 0.42);        // 버클
  belt.box(0.15, 0.44, 0.05, W, 0.2, 0.58, 0.44, [0.12, 0, 0.1]); // 띠 자락
  belt.sphere(0.085, 0x7ab8a0, -0.32, 0.78, 0.3, 9, 7);     // 옥패
  belt.cyl(0.02, 0.02, 0.2, C.red, -0.32, 0.6, 0.3, 6);     // 옥패 술
  const legGeo = () => {
    const leg = new Part();
    leg.cyl(0.115, 0.135, 0.34, W, 0, -0.2, 0, 10);         // 바지 상단
    leg.cyl(0.095, 0.085, 0.26, W, 0, -0.46, 0, 9);         // 종아리 (각반)
    leg.box(0.17, 0.09, 0.36, 0x2a2a2a, 0, -0.545, 0.07);   // 신발
    leg.box(0.17, 0.13, 0.09, 0x2a2a2a, 0, -0.5, -0.1);
    leg.box(0.15, 0.07, 0.12, 0x3a3a3a, 0, -0.5, 0.26, [-0.5, 0, 0]); // 들린 코
    return leg;
  };
  // ----- 머리: 피부 / 얼굴 / 머리 변형 -----
  const skin = new Part();
  skin.sphere(0.235, W, 0, 1.68, 0, 13, 10, 1.12);          // 얼굴
  skin.sphere(0.17, W, 0, 1.55, 0.1, 10, 7, 0.9);           // 턱·볼
  skin.cone(0.045, 0.13, W, 0, 1.66, 0.24, 8, [1.35, 0, 0]); // 코
  skin.sphere(0.05, W, -0.235, 1.67, 0, 8, 6);              // 귀
  skin.sphere(0.05, W, 0.235, 1.67, 0, 8, 6);
  skin.cyl(0.095, 0.125, 0.2, W, 0, 1.43, 0, 10);           // 목
  const face = new Part();
  face.sphere(0.032, 0xffffff, -0.088, 1.715, 0.212, 8, 6); // 눈 흰자
  face.sphere(0.032, 0xffffff, 0.088, 1.715, 0.212, 8, 6);
  face.sphere(0.019, 0x1c1410, -0.088, 1.715, 0.238, 7, 5); // 눈동자
  face.sphere(0.019, 0x1c1410, 0.088, 1.715, 0.238, 7, 5);
  face.box(0.1, 0.024, 0.024, 0x2a2118, -0.09, 1.795, 0.218, [0, 0, 0.14]);  // 눈썹
  face.box(0.1, 0.024, 0.024, 0x2a2118, 0.09, 1.795, 0.218, [0, 0, -0.14]);
  face.box(0.085, 0.022, 0.02, 0x9a5a4a, 0, 1.555, 0.238);  // 입
  face.sphere(0.045, 0xe8a888, -0.145, 1.62, 0.185, 8, 6, 0.7); // 볼
  face.sphere(0.045, 0xe8a888, 0.145, 1.62, 0.185, 8, 6, 0.7);
  const hairBase = () => { // 뒤통수·옆머리 (모든 머리 스타일 공통 바탕)
    const h = new Part();
    h.sphere(0.245, W, 0, 1.74, -0.045, 10, 7, 1.05);
    h.box(0.09, 0.34, 0.2, W, -0.21, 1.58, -0.05);          // 옆머리
    h.box(0.09, 0.34, 0.2, W, 0.21, 1.58, -0.05);
    h.box(0.34, 0.5, 0.1, W, 0, 1.5, -0.2);                 // 뒷머리
    return h;
  };
  const hairSangtu = hairBase();
  hairSangtu.sphere(0.1, W, 0, 2.0, -0.1, 9, 7);           // 상투
  hairSangtu.cyl(0.02, 0.02, 0.4, C.gold, 0, 2.0, -0.1, 6, [0, 0, Math.PI / 2]); // 비녀
  hairSangtu.cyl(0.13, 0.16, 0.1, 0x3a3a44, 0, 1.93, -0.1, 11); // 망건
  const hairBun = hairBase();                                // 여인 쪽머리
  hairBun.sphere(0.13, W, 0, 1.94, -0.16, 10, 7);
  hairBun.cyl(0.018, 0.018, 0.42, C.gold, 0.05, 1.98, -0.16, 6, [0, 0, Math.PI / 2.4]);
  hairBun.sphere(0.045, 0xd98ab8, 0.24, 1.9, -0.1, 8, 6);   // 꽃 장식
  hairBun.sphere(0.035, 0xf2c14e, -0.22, 1.86, -0.06, 8, 6);
  const hairLong = hairBase();                               // 긴머리 (낭인·마교)
  hairLong.box(0.4, 0.95, 0.13, W, 0, 1.18, -0.26, [0.06, 0, 0]);
  hairLong.box(0.1, 0.7, 0.08, W, -0.24, 1.32, 0.08);
  hairLong.box(0.1, 0.7, 0.08, W, 0.24, 1.32, 0.08);
  hairLong.cyl(0.16, 0.19, 0.09, C.red, 0, 1.9, -0.06, 11); // 머리띠
  const hairBald = new Part();                               // 승려: 민머리 + 계인 점
  for (const [dx, dz] of [[0, 0.1], [-0.07, 0.05], [0.07, 0.05], [-0.07, 0.15], [0.07, 0.15], [0, 0.2]])
    hairBald.sphere(0.02, 0x8a6a52, dx, 1.9, dz, 6, 5);
  const beard = new Part();                                  // 노인 수염
  beard.cone(0.16, 0.62, 0xe8e4da, 0, 1.28, 0.16, 11, [0.18, 0, 0]);
  beard.box(0.2, 0.06, 0.06, 0xe8e4da, 0, 1.585, 0.235);    // 콧수염
  beard.box(0.11, 0.03, 0.03, 0xe8e4da, -0.09, 1.81, 0.22, [0, 0, 0.2]); // 흰 눈썹
  beard.box(0.11, 0.03, 0.03, 0xe8e4da, 0.09, 1.81, 0.22, [0, 0, -0.2]);
  const mustache = new Part();
  mustache.box(0.22, 0.055, 0.06, 0x2a2118, 0, 1.585, 0.235);
  mustache.cone(0.09, 0.3, 0x2a2118, 0, 1.42, 0.19, 9, [0.15, 0, 0]);
  // ----- 모자 변형 -----
  const hatSatgat = new Part();                              // 삿갓 (위장 토글 노드)
  hatSatgat.cone(0.56, 0.36, 0xc9a86a, 0, 1.98, 0, 18);
  hatSatgat.cyl(0.57, 0.6, 0.05, 0xb8945a, 0, 1.82, 0, 18);
  for (let i = 0; i < 10; i++) {                             // 삿갓 결
    const a = (i / 10) * Math.PI * 2;
    hatSatgat.box(0.03, 0.03, 0.52, 0xa8844e, Math.cos(a) * 0.3, 1.9, Math.sin(a) * 0.3, [0, -a, 0]);
  }
  const hatGat = new Part();                                 // 갓 (서생·관인)
  hatGat.cyl(0.34, 0.34, 0.035, 0x1e1e24, 0, 1.86, 0, 18);
  hatGat.cyl(0.17, 0.2, 0.3, 0x26262e, 0, 2.02, 0, 11);
  hatGat.cyl(0.205, 0.205, 0.05, 0x3a3a44, 0, 1.9, 0, 11);
  const hatHood = new Part();                                // 두건 (사파·도적)
  hatHood.sphere(0.27, W, 0, 1.74, -0.03, 14, 10, 1.02);
  hatHood.box(0.36, 0.16, 0.06, W, 0, 1.6, 0.22);           // 복면
  hatHood.box(0.12, 0.34, 0.05, W, -0.2, 1.5, -0.16, [0, 0, 0.25]); // 두건 자락
  const hatCap = new Part();                                 // 상인·점소이 모자
  hatCap.cyl(0.2, 0.24, 0.2, W, 0, 1.92, -0.02, 10);
  hatCap.box(0.3, 0.05, 0.24, W, 0, 1.84, 0.2);
  hatCap.sphere(0.06, C.red, 0, 2.05, -0.02, 8, 6);
  const helmet = new Part();                                 // 관졸 투구
  helmet.sphere(0.28, 0x5a4a3a, 0, 1.76, -0.02, 14, 9, 0.95);
  helmet.cyl(0.3, 0.34, 0.07, 0x4a3c2e, 0, 1.7, -0.02, 11);
  helmet.cone(0.05, 0.34, C.red, 0, 2.12, -0.02, 8);         // 술
  helmet.box(0.07, 0.16, 0.05, C.gold, 0, 1.84, 0.26);
  // ----- 몸 변형: 갑옷 / 누더기 / 염주 -----
  const armor = new Part();
  armor.cyl(0.3, 0.4, 0.66, 0x6a5a44, 0, 1.08, 0, 11);
  for (let r = 0; r < 3; r++)
    armor.cyl(0.33 + r * 0.035, 0.35 + r * 0.035, 0.09, r % 2 ? 0x7a6a50 : 0x5c4e3a, 0, 1.28 - r * 0.2, 0, 11);
  armor.sphere(0.17, 0x6a5a44, -0.4, 1.4, 0, 10, 7, 0.75);  // 견갑
  armor.sphere(0.17, 0x6a5a44, 0.4, 1.4, 0, 10, 7, 0.75);
  const patches = new Part();                                // 거지 누더기 조각
  for (const [x, y, z, c] of [[-0.2, 1.05, 0.3, 0x8a7a5a], [0.24, 0.62, 0.42, 0x6a7a6a],
      [-0.3, 0.4, 0.4, 0x9a8a6a], [0.12, 1.3, 0.26, 0x7a6a52]])
    patches.box(0.2, 0.24, 0.04, c, x, y, z, [0.15, 0, 0.2]);
  const beads = new Part();                                  // 승려 염주
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    beads.sphere(0.035, 0x5a3a22, Math.cos(a) * 0.2, 1.34 + Math.sin(a) * 0.13, 0.16 + Math.cos(a) * 0.02, 7, 5);
  }
  // ----- 소지품 (등/허리) -----
  const swordBack = new Part();
  swordBack.box(0.1, 1.0, 0.17, 0x3a3a44, 0.15, 1.14, -0.36, [0.1, 0, 0.48]); // 검집
  swordBack.cyl(0.04, 0.04, 0.32, 0x2a2a2a, 0.42, 1.66, -0.4, 8, [0, 0, 0.48]); // 검자루
  swordBack.sphere(0.06, C.gold, 0.5, 1.8, -0.4, 8, 6);
  swordBack.box(0.16, 0.05, 0.2, C.gold, 0.35, 1.53, -0.39, [0, 0, 0.48]); // 검격
  const gourd = new Part();                                  // 술병 호리병 (허리)
  gourd.sphere(0.13, 0xc8a86a, -0.42, 0.72, 0.18, 9, 7);
  gourd.sphere(0.09, 0xd8ba7a, -0.42, 0.88, 0.18, 10, 7);
  gourd.cyl(0.035, 0.035, 0.09, 0x8a6a3a, -0.42, 0.99, 0.18, 7);
  const basket = new Part();                                 // 등짐 바구니 (행상)
  basket.cyl(0.34, 0.26, 0.62, 0xa8844e, 0, 1.05, -0.44, 10);
  basket.cyl(0.36, 0.36, 0.08, 0x8a6a3a, 0, 1.38, -0.44, 10);
  basket.sphere(0.2, 0xe8dcc0, 0, 1.46, -0.44, 10, 7, 0.7); // 짐 보따리
  const bookBox = new Part();                                // 책 상자 (서생)
  bookBox.box(0.5, 0.62, 0.24, 0x6a4a2e, 0, 1.08, -0.42);
  bookBox.box(0.42, 0.1, 0.26, 0xe8dcc0, 0, 1.44, -0.42);
  // ----- 팔 (소매 변형은 재질 trim으로) -----
  const armGeo = (sx) => {
    const a = new Part(); // 피벗 = 어깨
    a.sphere(0.17, W, sx * 0.03, -0.02, 0, 9, 7);          // 어깨
    a.cyl(0.16, 0.27, 0.46, W, sx * 0.08, -0.26, 0, 13, [0, 0, sx * 0.18]); // 넓은 소매
    a.cyl(0.085, 0.095, 0.4, W, sx * 0.15, -0.64, 0, 10, [0, 0, sx * 0.08]); // 팔
    a.sphere(0.095, W, sx * 0.17, -0.84, 0, 10, 8, 1.15);   // 손 (skin 재질은 노드 단위라 robe와 분리 불가 → 손은 별도 파트)
    for (let f = 0; f < 4; f++)                              // 손가락
      a.box(0.035, 0.13, 0.04, W, sx * 0.17 + (f - 1.5) * 0.045, -0.95, 0.01);
    return a;
  };
  // 손만 피부색으로: 팔 노드 안에 skin 재질 자식 노드를 따로 둔다
  const handGeo = (sx) => {
    const hnd = new Part();
    hnd.sphere(0.098, W, sx * 0.17, -0.84, 0, 10, 8, 1.15);
    for (let f = 0; f < 4; f++)
      hnd.box(0.037, 0.14, 0.042, W, sx * 0.17 + (f - 1.5) * 0.046, -0.96, 0.01);
    hnd.box(0.04, 0.11, 0.04, W, sx * 0.1, -0.9, 0.06, [0, 0, sx * 0.7]); // 엄지
    return hnd;
  };
  const sleeveTrim = (sx) => {
    const t = new Part();
    t.cyl(0.27, 0.31, 0.11, W, sx * 0.12, -0.48, 0, 13, [0, 0, sx * 0.18]); // 소매 끝단
    return t;
  };
  // 손에 드는 소품 (오른팔 자식, 스타일별 토글)
  const propStaff = new Part();                              // 지팡이/곤봉
  propStaff.cyl(0.035, 0.045, 1.9, 0x6a4a2e, 0.2, -0.55, 0.08, 8);
  propStaff.sphere(0.07, 0x8a6a3a, 0.2, 0.42, 0.08, 8, 6);
  const propFan = new Part();                                // 접선 부채
  propFan.box(0.05, 0.34, 0.3, 0xe8dcc0, 0.2, -1.0, 0.14, [0.5, 0, 0]);
  propFan.box(0.06, 0.2, 0.06, 0x5a3a22, 0.2, -0.88, 0.02);
  const propBlade = new Part();                              // 도 (관졸·사파)
  propBlade.box(0.045, 0.85, 0.13, 0xd8dee6, 0.2, -1.32, 0.05, [0.25, 0, 0]);
  propBlade.box(0.14, 0.05, 0.18, C.gold, 0.2, -0.92, -0.02);
  propBlade.cyl(0.04, 0.04, 0.24, 0x3a2a1c, 0.2, -0.82, -0.04, 8);
  const propBowl = new Part();                               // 거지 밥그릇
  propBowl.cyl(0.16, 0.09, 0.1, 0x8a7a62, 0.2, -0.95, 0.1, 11);
  return node("character", null, { children: [
    node("robe", robe, { material: "robe" }),
    node("trim", trim, { material: "trim" }),
    node("belt", belt, { material: "belt" }),
    node("armor", armor),
    node("patches", patches),
    node("beads", beads),
    node("sword_back", swordBack),
    node("gourd", gourd),
    node("basket", basket),
    node("book_box", bookBox),
    node("leg_l", legGeo(), { t: [-0.16, 0.58, 0], material: "legs" }),
    node("leg_r", legGeo(), { t: [0.16, 0.58, 0], material: "legs" }),
    node("head", null, { children: [
      node("skin", skin, { material: "skin" }),
      node("face", face),
      node("hair_sangtu", hairSangtu, { material: "hair" }),
      node("hair_bun", hairBun, { material: "hair" }),
      node("hair_long", hairLong, { material: "hair" }),
      node("hair_bald", hairBald),
      node("beard", beard),
      node("mustache", mustache),
      node("hat_satgat", hatSatgat),
      node("hat_gat", hatGat),
      node("hat_hood", hatHood, { material: "trim" }),
      node("hat_cap", hatCap, { material: "trim" }),
      node("helmet", helmet),
    ] }),
    node("arm_l", armGeo(-1), { t: [-0.4, 1.38, 0], material: "robe", children: [
      node("sleeve_trim_l", sleeveTrim(-1), { material: "trim" }),
      node("hand_l", handGeo(-1), { material: "skin" }),
    ] }),
    node("arm_r", armGeo(1), { t: [0.4, 1.38, 0], material: "robe", children: [
      node("sleeve_trim_r", sleeveTrim(1), { material: "trim" }),
      node("hand_r", handGeo(1), { material: "skin" }),
      node("prop_staff", propStaff),
      node("prop_fan", propFan),
      node("prop_blade", propBlade),
      node("prop_bowl", propBowl),
    ] }),
  ] });
}

// ---------- 8. 말 (다리 노드 분리: 트롯 애니메이션) ----------
function buildHorse() {
  const coat = 0x6a4a30, dark = 0x3a2a1c, light = 0x8a6544;
  const body = new Part();
  body.sphere(0.62, coat, 0, 1.12, -0.05, 14, 10, 0.78);        // 몸통(둥글게)
  body.box(0.66, 0.72, 1.55, coat, 0, 1.1, -0.05);
  body.sphere(0.42, coat, 0, 1.18, 0.72, 12, 9, 0.9);           // 가슴
  body.sphere(0.46, coat, 0, 1.16, -0.78, 12, 9, 0.92);         // 엉덩이
  // 목·머리 (전방 +Z)
  body.cyl(0.24, 0.38, 0.95, coat, 0, 1.58, 0.92, 11, [-0.72, 0, 0]);
  body.box(0.34, 0.42, 0.9, coat, 0, 1.94, 1.42, [0.5, 0, 0]);  // 머리
  body.box(0.26, 0.3, 0.42, light, 0, 1.78, 1.82, [0.5, 0, 0]); // 주둥이
  for (const sx of [-1, 1]) {
    body.cone(0.08, 0.3, coat, sx * 0.14, 2.28, 1.12, 7, [0, 0, sx * -0.18]); // 귀
    body.sphere(0.055, 0x1a1210, sx * 0.19, 2.02, 1.5, 8, 6);               // 눈
    body.sphere(0.045, 0x2a1c14, sx * 0.09, 1.72, 2.0, 7, 5);               // 콧구멍
  }
  // 갈기·꼬리
  for (let i = 0; i < 6; i++)
    body.box(0.1, 0.55, 0.3, dark, 0, 1.95 - i * 0.16, 0.72 + i * 0.02, [-0.72, 0, 0]);
  body.cyl(0.05, 0.14, 1.05, dark, 0, 0.95, -1.28, 9, [0.4, 0, 0]);
  // 안장·굴레
  body.box(0.78, 0.14, 0.95, 0xa03a2a, 0, 1.5, -0.05);          // 안장 담요
  body.box(0.6, 0.16, 0.7, 0x5a3a22, 0, 1.62, -0.05);           // 안장
  body.box(0.5, 0.22, 0.12, 0x5a3a22, 0, 1.78, -0.38, [-0.4, 0, 0]);
  body.box(0.5, 0.2, 0.12, 0x5a3a22, 0, 1.76, 0.28, [0.4, 0, 0]);
  for (const sx of [-1, 1]) {
    body.box(0.05, 0.5, 0.16, 0x4a3220, sx * 0.4, 1.22, 0.05);  // 등자끈
    body.box(0.16, 0.05, 0.24, 0x9aa2ac, sx * 0.42, 0.95, 0.05); // 등자
    body.cyl(0.025, 0.025, 0.85, dark, sx * 0.2, 1.86, 1.42, 6, [1.1, 0, 0]); // 굴레
  }
  const legGeo = () => {
    const l = new Part(); // 피벗 = 어깨/엉덩이 관절
    l.cyl(0.13, 0.1, 0.5, coat, 0, -0.25, 0, 9);
    l.cyl(0.085, 0.07, 0.42, coat, 0, -0.68, 0.02, 8);
    l.box(0.15, 0.11, 0.2, 0x2e2620, 0, -0.92, 0.05);           // 발굽
    return l;
  };
  return node("horse", null, { children: [
    node("body", body),
    node("leg_fl", legGeo(), { t: [-0.24, 0.95, 0.62] }),
    node("leg_fr", legGeo(), { t: [0.24, 0.95, 0.62] }),
    node("leg_bl", legGeo(), { t: [-0.24, 0.95, -0.68] }),
    node("leg_br", legGeo(), { t: [0.24, 0.95, -0.68] }),
  ] });
}

// ---------- 9. 탁자 (술병·잔 포함) ----------
function buildTable() {
  const p = new Part();
  p.box(1.6, 0.09, 1.05, C.wood, 0, 0.8, 0);
  p.box(1.45, 0.07, 0.9, C.woodDark, 0, 0.73, 0);
  for (const [lx, lz] of [[-0.68, -0.4], [0.68, -0.4], [-0.68, 0.4], [0.68, 0.4]]) {
    p.box(0.11, 0.76, 0.11, C.woodDark, lx, 0.38, lz);
    p.box(0.16, 0.08, 0.16, C.woodDark, lx, 0.04, lz);
  }
  p.box(1.36, 0.08, 0.07, C.wood, 0, 0.22, -0.4);
  p.box(1.36, 0.08, 0.07, C.wood, 0, 0.22, 0.4);
  // 술병·잔·안주 접시
  p.cyl(0.055, 0.085, 0.3, 0xd8d2c4, 0.32, 1.0, 0.12, 10);
  p.cyl(0.03, 0.05, 0.12, 0xd8d2c4, 0.32, 1.2, 0.12, 8);
  p.cyl(0.035, 0.035, 0.05, C.red, 0.32, 1.28, 0.12, 8);
  for (const [x, z] of [[0.05, 0.28], [0.55, -0.18]]) {
    p.cyl(0.07, 0.045, 0.07, 0xf0ead8, x, 0.88, z, 10);
    p.cyl(0.06, 0.06, 0.015, 0xc8a86a, x, 0.915, z, 10);
  }
  p.cyl(0.24, 0.17, 0.07, 0xe4dcc8, -0.35, 0.88, -0.1, 12);
  p.sphere(0.16, 0x9a5a34, -0.35, 0.94, -0.1, 10, 6, 0.45);
  // 의자 두 개
  for (const sx of [-1, 1]) {
    const cx = sx * 0.45, cz = sx > 0 ? 0.95 : -0.95;
    p.box(0.55, 0.08, 0.5, C.wood, cx, 0.48, cz);
    for (const [dx, dz] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]])
      p.box(0.08, 0.48, 0.08, C.woodDark, cx + dx, 0.24, cz + dz);
    p.box(0.55, 0.5, 0.07, C.wood, cx, 0.82, cz + (sx > 0 ? 0.24 : -0.24));
  }
  return node("table", p);
}

// ---------- 10. 보물상자 ----------
function buildChest() {
  const p = new Part();
  p.box(1.15, 0.58, 0.78, 0x8a5a28, 0, 0.32, 0);
  // 곡면 뚜껑 (구간 상자)
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5, ang = (t - 0.5) * Math.PI * 0.85;
    p.box(1.2, 0.09, 0.24, i % 2 ? 0xa06a30 : 0x96602c,
      0, 0.62 + Math.cos(ang) * 0.2, Math.sin(ang) * 0.36, [ang, 0, 0]);
  }
  // 쇠테·자물쇠
  for (const x of [-0.42, 0.42]) {
    p.box(0.13, 0.62, 0.84, 0x4a4a52, x, 0.34, 0);
    p.box(0.13, 0.1, 0.84, 0x5a5a64, x, 0.78, 0);
  }
  p.box(1.2, 0.1, 0.84, 0x4a4a52, 0, 0.1, 0);
  p.box(0.24, 0.32, 0.08, C.gold, 0, 0.52, 0.43);
  p.sphere(0.07, 0x8a6a1e, 0, 0.44, 0.48, 9, 7);
  for (const sx of [-1, 1]) // 손잡이
    p.cyl(0.03, 0.03, 0.34, 0x4a4a52, sx * 0.62, 0.42, 0, 7, [Math.PI / 2, 0, 0]);
  for (const [x, z] of [[-0.48, -0.3], [0.48, -0.3], [-0.48, 0.3], [0.48, 0.3]])
    p.box(0.14, 0.12, 0.14, C.woodDark, x, 0.06, z);
  return node("chest", p);
}

const ASSETS = [
  ["inn.gltf", buildInn, null],
  ["hall.gltf", buildHall, null],
  ["city_gate.gltf", buildGate, null],
  ["pine.gltf", buildPine, null],
  ["bamboo.gltf", buildBamboo, null],
  ["lantern.gltf", buildLantern, null],
  ["character.gltf", buildCharacter, {
    robe: { color: 0x2e5f8a }, trim: { color: 0xd9b13d }, belt: { color: 0x3a2a1c },
    legs: { color: 0x4a4a55 }, hair: { color: 0x2a2118 }, skin: { color: 0xf0c8a0 },
  }],
  ["horse.gltf", buildHorse, null],
  ["table.gltf", buildTable, null],
  ["chest.gltf", buildChest, null],
];
let total = 0;
for (const [file, build, materials] of ASSETS) total += writeGltf(file, build(), materials);
console.log(`total ${(total / 1024).toFixed(1)}KB, ${ASSETS.length} assets -> ${OUT}`);
