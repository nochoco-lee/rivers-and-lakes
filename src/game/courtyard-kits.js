// courtyard-kits.js — 거점 생활키트 3D 키트 (2026-12-29 거점 생활키트 1차: 소림·항주)
// `courtyard` 레이아웃 요소의 kit 값(herb_garden · tea_pavilion · market_plaza)에 따라
// 약초원·연단 마당 / 노천 찻집·바둑 정자 / 저잣거리 노점 광장을 세운다.
// 배치 수치는 courtyard-kits-spec.js(순수 기하)가 계산하고, 여기서는 메시 생성·충돌 등록·
// 상호작용 지점 등록만 한다. 다른 거점도 레이아웃에 courtyard 요소만 넣으면 그대로 쓴다.
import { M, S } from "./state.js?v=202612292400";
import { box, cyl, glowMat, label, mat, registerLantern, addVertexGradient, partToGeometry } from "./scene.js?v=202612292400";
import { waterMat, scaleWaterUV } from "./water.js?v=202612292400";
import { addCollider, addPlatform, addWaterZone } from "./physics.js?v=202612292400";
import { tagOccluder, tagOccluderMesh } from "./occluder.js?v=202612292400";
import { Part } from "./geom.js?v=202612292400";
import { curvedRoof } from "./roof.js?v=202612292400";
import { COURTYARD_STYLES, courtyardSpec } from "./courtyard-kits-spec.js?v=202612292400";

const DARK = 0x4a3826;

// 현재 청크 그룹(M.chunkGroup = 키트 그룹)에 바로 붙이는 짧은 헬퍼
const B = (w, h, d, c, x, y, z, kind = null) => box(w, h, d, c, x, y, z, M.chunkGroup, kind);
const C = (rt, rb, h, c, x, y, z, seg = 10, kind = null) => cyl(rt, rb, h, c, x, y, z, M.chunkGroup, seg, kind);

function cone(r, h, seg, color, bottom = 0.72, top = 1.06) {
  const geo = addVertexGradient(new THREE.ConeGeometry(r, h, seg), bottom, top);
  return new THREE.Mesh(geo, mat(color, true));
}
function sph(r, ws, hs, color) {
  const geo = addVertexGradient(new THREE.SphereGeometry(r, ws, hs), 0.74, 1.06);
  return new THREE.Mesh(geo, mat(color, true));
}
function put(mesh, x, y, z, parent) {
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}
/** 기와 지붕 한 채 (roof.js curvedRoof) — 처마 높이 eaveY, 용마루 ridgeY (로컬 y). */
function tiledRoof(W, D, eaveY, ridgeY, over, color, parent, opts = {}) {
  const tile = new Part(), wood = new Part();
  curvedRoof(tile, wood, {
    W, D, eaveY, ridgeY, over, lift: opts.lift ?? 0.32, ribGap: opts.ribGap ?? 0.52,
    ribSteps: 3, cols: opts.cols ?? 8, rows: opts.rows ?? 5, ribR: 0.085,
    rafters: opts.rafters !== false, beasts: false,
  });
  // hub-templates.tileColor 와 같은 기와 밝힘 (어두운 팔레트도 골이 읽히게)
  const lift = (sh) => Math.round(((color >> sh) & 255) + (255 - ((color >> sh) & 255)) * 0.14) << sh;
  const tileHex = (lift(16) | lift(8) | lift(0)) >>> 0;
  const out = [];
  for (const [part, c] of [[tile, tileHex], [wood, 0xffffff]]) {
    const geo = partToGeometry(part);
    const m = new THREE.MeshPhongMaterial({ color: c, vertexColors: true, shininess: 12, specular: 0x202028 });
    m.userData.sharedMat = true;
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); out.push(mesh);
  }
  return out;
}

/** 석등 (등불은 registerLantern → 밤에 빛난다) */
function stoneLantern(lx, lz, style) {
  C(0.3, 0.38, 0.2, style.stoneDark, lx, 0.1, lz, 10, "stone");
  C(0.1, 0.14, 1.05, style.stone, lx, 0.72, lz, 10, "stone");
  B(0.52, 0.12, 0.52, style.stoneDark, lx, 1.31, lz);
  const lamp = B(0.36, 0.4, 0.36, 0xffd9a0, lx, 1.57, lz);
  lamp.material = glowMat(0xffd9a0, 0.85);
  registerLantern(lamp, 0xffa050, 1.3, 13);
  B(0.58, 0.1, 0.58, style.stoneDark, lx, 1.83, lz);
  put(cone(0.48, 0.3, 4, style.roof), lx, 2.02, lz, M.chunkGroup).rotation.y = Math.PI / 4;
  return lamp;
}

/** 대나무 한 포기 (8대 + 밑동 풀) */
function bambooClump(lx, lz, style, seed = 1) {
  let h = (Math.round(lx * 10) * 374761393 + Math.round(lz * 10) * 668265263 + seed * 2246822519) >>> 0;
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  for (let i = 0; i < 8; i++) {
    const bx = (rnd() - 0.5) * 1.5, bz = (rnd() - 0.5) * 1.5, bh = 3.6 + rnd() * 2.2;
    const lean = (rnd() - 0.5) * 0.1;
    C(0.045, 0.07, bh, i % 2 ? 0x4e9a4e : 0x57a857, lx + bx, bh / 2, lz + bz, 7).rotation.z = lean;
    for (let k = 1; k < 4; k++)
      C(0.065, 0.065, 0.05, 0x3e7a3e, lx + bx, (bh / 4) * k, lz + bz, 7);
    for (let k = 0; k < 2; k++) {
      const leaf = cone(0.2, 1.4, 6, k % 2 ? style.leaf : style.leaf2);
      const a = k * 2.1 + i * 0.9;
      leaf.position.set(lx + bx + Math.cos(a) * 0.5, bh - 0.3 - k * 0.5, lz + bz + Math.sin(a) * 0.5);
      leaf.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
      leaf.castShadow = true; M.chunkGroup.add(leaf);
    }
  }
  const mound = sph(0.8, 10, 6, 0x6a7a4a);
  mound.scale.y = 0.32; mound.position.set(lx, 0.08, lz); M.chunkGroup.add(mound);
}

/** 약초 포기 한 개 (kind: leaf | flower | amber) */
function herbPlant(lx, ly, lz, kind, style, seed) {
  let h = (Math.round(lx * 31) * 2654435761 + Math.round(lz * 17) * 40503 + seed * 97) >>> 0;
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  const n = 4 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const leaf = cone(0.11 + rnd() * 0.05, 0.34 + rnd() * 0.22, 5, kind === "leaf" ? style.leaf : style.leaf2);
    leaf.position.set(lx + Math.cos(a) * 0.12, ly + 0.2, lz + Math.sin(a) * 0.12);
    leaf.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    leaf.castShadow = true; M.chunkGroup.add(leaf);
  }
  C(0.025, 0.03, 0.36, kind === "amber" ? style.amber : style.leaf2, lx, ly + 0.24, lz, 6);
  if (kind === "flower" || kind === "amber") {
    const c = kind === "flower" ? (seed % 2 ? style.flowerA : style.flowerB) : style.amber;
    const bloom = sph(kind === "flower" ? 0.1 : 0.08, 7, 5, c);
    bloom.position.set(lx, ly + 0.45, lz); M.chunkGroup.add(bloom);
    if (kind === "flower") {
      const core = sph(0.045, 6, 4, 0xf6e27a);
      core.position.set(lx, ly + 0.52, lz); M.chunkGroup.add(core);
    }
  }
}

// ── 바닥 포장 + 길 연결 ─────────────────────────────────────────
function drawGround(spec, style) {
  const pv = spec.paving;
  const lx = pv.x - spec.cx, lz = pv.z - spec.cz;
  const slab = B(pv.w, 0.07, pv.d, style.paving, lx, 0.035, lz, "paving");
  tagOccluderMesh(slab, "never"); slab.castShadow = false;
  for (const s of [-1, 1]) {
    tagOccluderMesh(B(pv.w + 0.26, 0.1, 0.26, style.pavingEdge, lx, 0.05, lz + s * (pv.d / 2 + 0.13)), "never").castShadow = false;
    tagOccluderMesh(B(0.26, 0.1, pv.d + 0.26, style.pavingEdge, lx + s * (pv.w / 2 + 0.13), 0.05, lz), "never").castShadow = false;
  }
  for (const c of spec.paths) {
    const clx = c.x - spec.cx, clz = c.z - spec.cz;
    const alongX = c.w >= c.d;
    const m = B(c.w, 0.06, c.d, style.paving, clx, 0.03, clz, "paving");
    tagOccluderMesh(m, "never"); m.castShadow = false;
    for (const s of [-1, 1]) {
      const e = alongX
        ? B(c.w, 0.085, 0.2, style.pavingEdge, clx, 0.042, clz + s * (c.d / 2 - 0.1))
        : B(0.2, 0.085, c.d, style.pavingEdge, clx + s * (c.w / 2 - 0.1), 0.042, clz);
      tagOccluderMesh(e, "never"); e.castShadow = false;
    }
  }
}

function addNameLabel(spec) {
  if (!spec.name) return;
  const lb = label(spec.name, "#ffd75e");
  lb.position.set(spec.label.x - spec.cx, spec.label.y - spec.by, spec.label.z - spec.cz);
  lb.scale.set(spec.label.scale[0], spec.label.scale[1], 1);
  lb.userData.keepWithAsset = true;
  M.chunkGroup.add(lb);
}

// ── Kit 1: 약초원 · 연단 마당 ────────────────────────────────────
function drawHerbGarden(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  const beds = spec.colliders.filter((c) => c.kind === "bed");
  for (const c of beds) {
    const lx = Lx(c), lz = Lz(c);
    B(c.w, 0.34, c.d, style.stone, lx, 0.17, lz, "stone");
    B(c.w + 0.1, 0.07, c.d + 0.1, style.stoneDark, lx, 0.36, lz);
    B(c.w - 0.3, 0.05, c.d - 0.3, style.soil, lx, 0.375, lz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      B(0.22, 0.46, 0.22, style.stoneDark, lx + sx * (c.w / 2 - 0.12), 0.23, lz + sz * (c.d / 2 - 0.12));
  }
  spec.bedHerbs.forEach(([bi, ox, oz, kind], i) => {
    const b = beds[bi]; if (!b) return;
    herbPlant(Lx(b) + ox, 0.39, Lz(b) + oz, kind, style, i);
  });
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "furnace") { // 연단로: 돌 받침 + 흙빛 솥몸통 + 아가리 불빛 + 놋솥 + 연기
      B(1.9, 0.26, 1.9, style.stoneDark, lx, 0.13, lz, "stone");
      C(0.64, 0.8, 0.95, 0x8a6a4e, lx, 0.74, lz, 14, "stone");
      C(0.76, 0.76, 0.12, 0x5f4332, lx, 0.78, lz, 14);
      C(0.7, 0.7, 0.09, 0x5f4332, lx, 0.42, lz, 14);
      B(0.7, 0.5, 0.12, 0x3a2a1e, lx, 0.58, lz + 0.7); // 아가리 틀
      const mouth = B(0.54, 0.36, 0.1, 0xff7a2a, lx, 0.56, lz + 0.75);
      mouth.material = glowMat(0xff7a2a, 0.95);
      registerLantern(mouth, 0xff7a2a, 1.9, 15);
      B(0.78, 0.09, 0.16, 0x3a2a1e, lx, 0.88, lz + 0.72);
      B(0.78, 0.09, 0.16, 0x3a2a1e, lx, 0.28, lz + 0.72);
      C(0.52, 0.66, 0.16, 0x5f4332, lx, 1.29, lz, 14);
      const ember = sph(0.36, 10, 6, 0xff8a3a);
      ember.material = glowMat(0xff8a3a, 0.9); ember.scale.y = 0.42;
      ember.position.set(lx, 1.34, lz); g.add(ember);
      C(0.26, 0.21, 0.3, 0xb08a3a, lx + 0.22, 1.62, lz - 0.1, 10); // 놋 약탕기
      C(0.3, 0.3, 0.05, 0x8a6a2a, lx + 0.22, 1.79, lz - 0.1, 10);
      C(0.05, 0.05, 0.4, 0x3a2a1e, lx + 0.22, 1.95, lz - 0.1, 6).rotation.z = 0.5; // 국자 자루
      for (const [oy, r] of [[2.08, 0.14], [2.26, 0.19]]) { // 연기 힌트 (따뜻한 빛무리)
        const puff = sph(r, 8, 5, 0xffd8b0);
        puff.material = glowMat(0xffd8b0, 0.16); puff.position.set(lx + 0.05, oy, lz - 0.04); g.add(puff);
      }
    } else if (c.kind === "rack") { // 약초 건조대
      for (const s of [-1, 1]) {
        B(0.1, 1.72, 0.1, style.wood, lx, 0.86, lz + s * 1.12);
        B(0.44, 0.08, 0.1, style.woodDark, lx, 0.05, lz + s * 1.12);
      }
      B(0.09, 0.09, 2.4, style.wood, lx, 1.63, lz);
      B(0.08, 0.08, 2.3, style.wood, lx, 0.95, lz);
      for (const [k, kind] of [[-0.82, 0], [0, 1], [0.82, 0]]) {
        C(0.014, 0.014, 0.36, 0x8a7a4a, lx, 1.44, lz + k, 5);
        const b = cone(0.15, 0.44, 6, kind ? style.amber : style.leaf2);
        b.rotation.x = Math.PI;
        b.position.set(lx, 1.1, lz + k); g.add(b);
      }
    } else if (c.kind === "crate") {
      B(0.9, 0.78, 0.9, style.wood, lx, 0.39, lz, "wood");
      B(0.96, 0.1, 0.96, style.woodDark, lx, 0.83, lz);
      B(0.78, 0.04, 0.78, 0x6a5a3a, lx, 0.9, lz);
      for (const [ox, oz, col] of [[-0.2, 0.12, style.leaf2], [0.16, -0.1, style.amber], [0.05, 0.22, style.leaf]]) {
        const sp = cone(0.1, 0.3, 5, col);
        sp.position.set(lx + ox, 1.05, lz + oz); sp.rotation.z = ox * 1.2; g.add(sp);
      }
    } else if (c.kind === "mortar") { // 돌 절구 + 공이
      C(0.34, 0.27, 0.5, style.stone, lx, 0.25, lz, 12, "stone");
      C(0.28, 0.28, 0.09, style.stoneDark, lx, 0.5, lz, 12);
      C(0.26, 0.26, 0.05, 0x4a3a2a, lx, 0.545, lz, 12);
      C(0.045, 0.065, 0.62, style.wood, lx + 0.16, 0.62, lz + 0.04, 7).rotation.z = -0.5;
    } else if (c.kind === "basin") { // 물동이 (두레박)
      C(0.5, 0.42, 0.55, style.stoneDark, lx, 0.28, lz, 14, "stone");
      C(0.43, 0.43, 0.05, 0x4a8aa0, lx, 0.555, lz, 14);
      C(0.17, 0.13, 0.26, style.wood, lx + 0.42, 0.62, lz - 0.3, 10);
      C(0.014, 0.014, 0.4, style.woodDark, lx + 0.42, 0.86, lz - 0.3, 5).rotation.z = 0.9;
    } else if (c.kind === "sign") { // 나무 표지
      C(0.06, 0.075, 2.24, style.wood, lx, 1.12, lz, 8);
      B(0.98, 0.56, 0.08, style.woodDark, lx, 1.86, lz + 0.02);
      B(0.86, 0.44, 0.03, 0xe9dcc0, lx, 1.86, lz + 0.07);
      for (const [ox, col] of [[-0.24, style.leaf], [0, style.amber], [0.24, style.leaf2]]) {
        const h = cone(0.06, 0.24, 5, col);
        h.position.set(lx + ox, 1.9, lz + 0.1); g.add(h);
      }
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    }
  }
}

// ── Kit 2: 노천 찻집 · 바둑 정자 ─────────────────────────────────
function drawTeaPavilion(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  const pav = spec.pavilion;
  const plx = pav.x - spec.cx, plz = pav.z - spec.cz;
  // 정자 마루 (돌 기단 + 나무 마루 상판)
  B(pav.w, 0.2, pav.d, style.stone, plx, 0.1, plz, "stone");
  B(pav.w - 0.1, 0.06, pav.d - 0.1, style.wood, plx, 0.23, plz, "wood");
  B(pav.w + 0.14, 0.08, pav.d + 0.14, style.stoneDark, plx, 0.04, plz);
  B(2.2, 0.14, 0.5, style.stoneDark, plx, 0.07, plz + pav.d / 2 + 0.32, "stone"); // 남쪽 디딤돌
  for (const c of spec.colliders) {
    if (c.kind !== "pillar") continue;
    const lx = Lx(c), lz = Lz(c);
    C(0.22, 0.26, 0.12, style.stoneDark, lx, 0.32, lz, 10, "stone");
    C(0.13, 0.16, pav.pillarH - 0.3, style.accent, lx, 0.26 + (pav.pillarH - 0.3) / 2, lz, 10);
    B(0.42, 0.14, 0.42, DARK, lx, pav.pillarH - 0.08, lz);
    B(0.36, 0.12, 0.36, style.gold, lx, 0.66, lz);
  }
  for (const s of [-1, 1]) {
    B(pav.w - 0.2, 0.18, 0.18, style.wood, plx, pav.pillarH - 0.22, plz + s * 2.45);
    B(0.18, 0.18, pav.d - 0.2, style.wood, plx + s * 2.45, pav.pillarH - 0.22, plz);
  }
  // 곡선 기와 지붕 (우진각)
  const eaveY = pav.pillarH - 0.12, ridgeY = eaveY + 1.5;
  tiledRoof(pav.w + 0.5, pav.d + 0.5, eaveY, ridgeY, 0.72, style.roof, g, { lift: 0.4, cols: 10, rows: 6 });
  C(0.1, 0.16, 0.34, style.gold, plx, ridgeY + 0.1, plz, 8);
  const fin = sph(0.17, 9, 6, style.gold); fin.position.set(plx, ridgeY + 0.36, plz); g.add(fin);

  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "table") {
      B(c.w, 0.07, c.d, style.wood, lx, 0.6, lz, "wood");
      B(c.w - 0.12, 0.04, c.d - 0.12, 0x9a7a52, lx, 0.645, lz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        B(0.09, 0.34, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.1), 0.43, lz + sz * (c.d / 2 - 0.1));
      if (c.use === "tea") { // 찻주전자 + 찻잔
        const pot = sph(0.13, 10, 7, 0x7a5a48); pot.scale.y = 0.86; pot.position.set(lx - 0.08, 0.76, lz - 0.04); g.add(pot);
        C(0.035, 0.05, 0.1, 0x7a5a48, lx - 0.08, 0.88, lz - 0.04, 7);
        C(0.025, 0.035, 0.18, 0x7a5a48, lx + 0.08, 0.78, lz - 0.04, 6).rotation.z = -0.9;
        C(0.06, 0.06, 0.03, 0x7a5a48, lx - 0.08, 0.93, lz - 0.04, 8);
        for (const [ox, oz] of [[0.26, 0.16], [0.28, -0.2], [0.05, 0.22], [-0.3, 0.2], [-0.28, -0.2]])
          C(0.05, 0.035, 0.06, 0xe9e2d2, lx + ox, 0.7, lz + oz, 8);
      } else if (c.use === "go") { // 바둑판 + 흑·백 통
        B(0.74, 0.05, 0.74, 0xd9b87a, lx, 0.695, lz);
        B(0.8, 0.035, 0.8, style.woodDark, lx, 0.665, lz);
        for (let i = -2; i <= 2; i++) {
          B(0.7, 0.012, 0.018, 0x4a3a24, lx, 0.724, lz + i * 0.14);
          B(0.018, 0.012, 0.7, 0x4a3a24, lx + i * 0.14, 0.724, lz);
        }
        for (const [sx, sz, col] of [[-0.55, -0.2, 0x24242a], [0.55, -0.2, 0xf2f0ea]]) {
          C(0.13, 0.1, 0.14, style.woodDark, lx + sx, 0.7, lz + sz, 10);
          C(0.11, 0.11, 0.04, col, lx + sx, 0.76, lz + sz, 10);
        }
        for (const [ox, oz, col] of [[-0.14, -0.14, 0x1e1e22], [0.14, 0.0, 0x1e1e22], [0.0, 0.14, 0xf4f2ec], [-0.14, 0.14, 0xf4f2ec], [0.14, -0.14, 0x1e1e22]]) {
          const st = sph(0.035, 6, 4, col); st.position.set(lx + ox, 0.745, lz + oz); g.add(st);
        }
      }
    } else if (c.kind === "bench") {
      if (Math.abs(lz - plz) < 2.6 && Math.abs(lx - plx) < 2.6) { // 정자 안 평상
        B(c.w, 0.08, c.d, style.wood, lx, 0.48, lz, "wood");
        for (const sx of [-1, 1]) B(0.1, 0.2, c.d - 0.06, style.woodDark, lx + sx * (c.w / 2 - 0.1), 0.36, lz);
      } else { // 야외 긴 의자
        B(c.w, 0.09, c.d, style.wood, lx, 0.42, lz, "wood");
        for (const sx of [-1, 1]) for (const sz of [-1, 1])
          B(0.09, 0.38, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.12), 0.19, lz + sz * (c.d / 2 - 0.1));
        B(c.w, 0.08, 0.07, style.woodDark, lx, 0.56, lz - c.d / 2 + 0.04);
      }
    } else if (c.kind === "rim") {
      B(c.w, 0.28, c.d, style.stoneDark, lx, 0.14, lz, "stone");
      B(c.w, 0.05, c.d, style.stone, lx, 0.285, lz);
    } else if (c.kind === "water") {
      const geo = scaleWaterUV(new THREE.PlaneGeometry(c.w, c.d), c.w, c.d);
      const wm = new THREE.Mesh(geo, waterMat(style.water, { opacity: 0.9 }));
      wm.rotation.x = -Math.PI / 2; wm.position.set(lx, 0.165, lz); wm.receiveShadow = true;
      tagOccluderMesh(wm, "never"); g.add(wm);
      B(c.w, 0.04, c.d, 0x2e4a54, lx, 0.09, lz); // 연못 바닥
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    } else if (c.kind === "bamboo") {
      bambooClump(lx, lz, style, 7);
    } else if (c.kind === "sign") {
      C(0.055, 0.07, 2.16, style.wood, lx, 1.08, lz, 8);
      B(0.96, 0.54, 0.08, style.woodDark, lx, 1.8, lz + 0.02);
      B(0.84, 0.42, 0.03, 0xe9dcc0, lx, 1.8, lz + 0.07);
      C(0.08, 0.05, 0.1, style.leaf, lx, 1.82, lz + 0.1, 8).rotation.x = Math.PI / 2;
    }
  }
  // 연잎 · 연꽃
  for (const [lx0, lz0, kind] of spec.lilies) {
    const pad = C(0.29, 0.29, 0.03, style.leaf, lx0, 0.185, lz0, 10);
    pad.castShadow = false;
    if (kind !== "pad") {
      const col = kind === "pink" ? style.flowerA : 0xf4f0e8;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const petal = cone(0.07, 0.2, 5, col);
        petal.position.set(lx0 + Math.cos(a) * 0.07, 0.27, lz0 + Math.sin(a) * 0.07);
        petal.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
        g.add(petal);
      }
      const core = sph(0.05, 6, 4, 0xf4d058); core.position.set(lx0, 0.32, lz0); g.add(core);
    }
  }
}

// ── Kit 3: 저잣거리 노점 광장 ───────────────────────────────────
function drawStallGoods(stall, lx, lz, style, g) {
  const dir = stall.side === "east" ? -1 : 1;
  const cx0 = lx + dir * 0.42; // 카운터 윗면 중심
  const top = 0.915;
  if (stall.stallKind === "bun") { // 시루 찜통 + 만두
    for (const oz of [-0.72, 0.62]) {
      for (let k = 0; k < 3; k++) C(0.3, 0.3, 0.15, 0xc9a86a, cx0, top + 0.08 + k * 0.155, lz + oz, 12);
      put(cone(0.32, 0.16, 12, 0xb8945a), cx0, top + 0.54, lz + oz, g);
      put(cone(0.05, 0.08, 6, 0x8a6a40), cx0, top + 0.64, lz + oz, g);
    }
    for (const [ox, oz] of [[0.26, -0.05], [0.18, 0.28], [0.32, 0.36]]) {
      const bun = sph(0.085, 7, 5, 0xf4ecd8); bun.scale.y = 0.8; bun.position.set(cx0 + ox * dir, top + 0.06, lz + oz); g.add(bun);
    }
  } else if (stall.stallKind === "fruit") { // 과일 바구니
    for (const oz of [-0.8, 0, 0.8]) {
      C(0.33, 0.26, 0.16, 0xa8885a, cx0, top + 0.08, lz + oz, 10);
      for (let k = 0; k < 5; k++) {
        const col = [0xd9683a, 0xe0a03a, 0xa84a3a, 0x8aa84a][(k + Math.round(oz * 3) + 8) % 4];
        const f = sph(0.09, 7, 5, col);
        f.position.set(cx0 + Math.cos(k * 1.3) * 0.14, top + 0.2 + (k % 2) * 0.05, lz + oz + Math.sin(k * 1.3) * 0.14);
        g.add(f);
      }
    }
  } else if (stall.stallKind === "tea") { // 차 주전자 + 찻잔 + 찻잎 통
    const pot = sph(0.14, 10, 7, 0x5a6a52); pot.scale.y = 0.85; pot.position.set(cx0, top + 0.16, lz - 0.4); g.add(pot);
    C(0.04, 0.055, 0.1, 0x5a6a52, cx0, top + 0.29, lz - 0.4, 7);
    C(0.025, 0.035, 0.2, 0x5a6a52, cx0 + 0.1 * dir, top + 0.18, lz - 0.4, 6).rotation.z = -0.9 * dir;
    for (let k = 0; k < 4; k++) C(0.05, 0.035, 0.06, 0xe9e2d2, cx0 - 0.15 * dir + (k % 2) * 0.26 * dir, top + 0.04, lz + 0.1 + Math.floor(k / 2) * 0.22, 8);
    C(0.16, 0.16, 0.3, 0x7a6a4a, cx0, top + 0.15, lz + 0.82, 10);
    put(cone(0.18, 0.1, 10, 0x8a7a5a), cx0, top + 0.35, lz + 0.82, g);
  } else if (stall.stallKind === "silk") { // 비단 필
    const cols = [style.cloth[0], style.cloth[1], style.cloth[2], style.cloth[3]];
    for (let k = 0; k < 4; k++) {
      B(0.44, 0.13, 0.62, cols[k], cx0 + (k % 2 ? 0.16 : -0.16) * dir, top + 0.075 + Math.floor(k / 2) * 0.14,
        lz - 0.9 + (k % 2) * 0.72 * 1.7 - 0.3, "cloth");
    }
    B(0.4, 0.11, 0.5, cols[1], cx0, top + 0.06, lz + 0.82);
    B(0.4, 0.11, 0.5, cols[0], cx0, top + 0.17, lz + 0.82);
  } else if (stall.stallKind === "curio") { // 골동품·잔편: 청동 거울·단지·쪽지·잔편
    C(0.26, 0.22, 0.16, 0x8a6a4a, cx0, top + 0.07, lz - 0.85, 10);
    C(0.2, 0.2, 0.04, 0x9aa07a, cx0, top + 0.19, lz - 0.85, 14).rotation.x = 0.9; // 청동 거울
    C(0.16, 0.13, 0.3, 0x6a7a8a, cx0 + 0.16 * dir, top + 0.15, lz - 0.1, 10);
    C(0.1, 0.12, 0.16, 0xb8964a, cx0 - 0.2 * dir, top + 0.08, lz + 0.14, 10);
    B(0.5, 0.035, 0.36, 0xe9dcc0, cx0, top + 0.025, lz + 0.76);
    for (const [ox, oz, c] of [[-0.12, 0.7, 0x8a9a8a], [0.08, 0.8, 0xa88a5a], [0.16, 0.68, 0x6a8a7a]]) {
      put(cone(0.06, 0.12, 4, c), cx0 + ox * dir, top + 0.08, lz + oz, g);
    }
    C(0.03, 0.03, 0.3, 0x6a5a3a, cx0 - 0.25 * dir, top + 0.16, lz - 0.36, 6).rotation.z = 0.8; // 낡은 붓
  } else if (stall.stallKind === "herb") { // 약초 단
    for (const [oz, col] of [[-0.9, style.leaf2], [-0.35, style.amber], [0.2, style.leaf], [0.75, style.leaf2]]) {
      B(0.44, 0.06, 0.42, 0xb8966a, cx0, top + 0.03, lz + oz);
      for (let k = 0; k < 3; k++) {
        const b = cone(0.1, 0.3, 5, col);
        b.position.set(cx0 + (k - 1) * 0.13 * dir, top + 0.17, lz + oz + (k % 2) * 0.06);
        g.add(b);
      }
    }
  } else if (stall.stallKind === "incense") { // 향·염주
    for (let k = 0; k < 3; k++) {
      C(0.1, 0.1, 0.12, 0x8a5a3a, cx0, top + 0.06, lz - 0.85 + k * 0.32, 9);
      for (let j = 0; j < 5; j++) {
        C(0.012, 0.012, 0.42, 0xb84a3a, cx0 + (j - 2) * 0.03, top + 0.32, lz - 0.85 + k * 0.32 + (j % 2) * 0.03, 5)
          .rotation.z = (j - 2) * 0.05;
      }
    }
    for (const [ox, oz, c] of [[-0.2, 0.75, 0x6a4a32], [0.2, 0.8, 0xb5372a]]) { // 염주 두 줄
      for (let k = 0; k < 8; k++) {
        const bead = sph(0.035, 6, 4, c);
        bead.position.set(cx0 + ox * dir + Math.cos(k * 0.785) * 0.11, top + 0.06, lz + oz + Math.sin(k * 0.785) * 0.11);
        g.add(bead);
      }
    }
  } else if (stall.stallKind === "sandals") { // 짚신·순례 물품
    for (let k = 0; k < 4; k++) {
      B(0.2, 0.05, 0.4, k % 2 ? 0xc9b070 : 0xd8c084, cx0 + (k % 2 ? 0.15 : -0.15) * dir,
        top + 0.04 + Math.floor(k / 2) * 0.06, lz - 0.85 + Math.floor(k / 2) * 0.5);
    }
    for (let k = 0; k < 2; k++) C(0.06, 0.06, 0.5, style.wood, cx0, top + 0.05, lz + 0.6 + k * 0.16, 7).rotation.z = Math.PI / 2;
    const gourd = sph(0.13, 9, 6, 0xc9a05a); gourd.scale.y = 1.15; gourd.position.set(cx0 + 0.18 * dir, top + 0.14, lz + 0.9); g.add(gourd);
  }
}

function drawMarketPlaza(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  spec.stalls.forEach((s, i) => {
    const lx = Lx(s), lz = Lz(s);
    const dir = s.side === "east" ? -1 : 1;
    const cloth = style.cloth[i % style.cloth.length];
    const cloth2 = style.cloth[(i + 1) % style.cloth.length];
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      B(0.13, 2.58, 0.13, style.wood, lx + sx * 0.82, 1.29, lz + sz * 1.42);
    B(0.85, 0.86, 2.86, style.wood, lx + dir * 0.42, 0.43, lz, "wood");       // 카운터
    B(0.95, 0.07, 2.98, style.woodDark, lx + dir * 0.42, 0.88, lz);
    B(0.3, 1.95, 2.86, style.woodDark, lx - dir * 0.72, 0.98, lz);            // 뒤 선반
    for (let k = 0; k < 2; k++) B(0.36, 0.05, 2.86, style.wood, lx - dir * 0.66, 1.25 + k * 0.62, lz);
    const awning = B(2.16, 0.09, 3.2, cloth, lx, 2.4, lz);                     // 기울인 천막
    awning.rotation.z = -dir * 0.17;
    B(0.06, 0.3, 3.1, cloth2, lx + dir * 1.06, 2.14, lz);                     // 앞 휘장
    B(0.05, 0.05, 3.2, style.woodDark, lx + dir * 1.02, 2.3, lz);
    B(0.05, 0.05, 3.2, style.woodDark, lx - dir * 1.02, 2.52, lz);
    const lb = label(s.name, "#ffe9a8");
    lb.position.set(lx, 3.05, lz); lb.scale.set(1.9, 0.48, 1);
    g.add(lb);
    drawStallGoods(s, lx, lz, style, g);
  });
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "pole") {
      C(0.2, 0.26, 0.18, style.stoneDark, lx, 0.09, lz, 10, "stone");
      C(0.085, 0.11, 3.55, style.wood, lx, 1.86, lz, 8);
      const ball = sph(0.11, 8, 6, style.gold); ball.position.set(lx, 3.72, lz); g.add(ball);
    } else if (c.kind === "cart") { // 손수레
      B(1.64, 0.12, 1.0, style.wood, lx, 0.6, lz, "wood");
      for (const sz of [-1, 1]) B(1.64, 0.34, 0.09, style.woodDark, lx, 0.82, lz + sz * 0.46);
      for (const sz of [-1, 1]) {
        C(0.4, 0.4, 0.09, 0x5f4630, lx, 0.4, lz + sz * 0.56, 14).rotation.x = Math.PI / 2;
        C(0.1, 0.1, 0.12, style.gold, lx, 0.4, lz + sz * 0.58, 8).rotation.x = Math.PI / 2;
        B(0.9, 0.07, 0.07, style.woodDark, lx + 1.15, 0.66, lz + sz * 0.32);
      }
      const sack = sph(0.3, 9, 6, 0xc2a878); sack.scale.set(1.1, 0.9, 1); sack.position.set(lx - 0.25, 0.84, lz); g.add(sack);
      const sack2 = sph(0.22, 9, 6, 0xb89a6a); sack2.position.set(lx + 0.3, 0.78, lz + 0.08); g.add(sack2);
    } else if (c.kind === "bench") {
      B(c.w, 0.09, c.d, style.wood, lx, 0.42, lz, "wood");
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        B(0.09, 0.38, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.12), 0.19, lz + sz * (c.d / 2 - 0.1));
    } else if (c.kind === "crate") {
      B(0.9, 0.78, 0.9, style.wood, lx, 0.39, lz, "wood");
      B(0.96, 0.1, 0.96, style.woodDark, lx, 0.83, lz);
      B(0.8, 0.03, 0.8, 0x6a5a3a, lx, 0.89, lz);
      const pile = sph(0.22, 8, 5, style.cloth[(Math.round(c.x + c.z) % 2 + 2) % 2]);
      pile.scale.y = 0.55; pile.position.set(lx, 0.94, lz); g.add(pile);
    } else if (c.kind === "jar") {
      const jar = sph(0.4, 11, 8, 0x9a6a52); jar.scale.y = 1.05; jar.position.set(lx, 0.42, lz); g.add(jar);
      C(0.2, 0.26, 0.18, 0x7a5238, lx, 0.86, lz, 10);
      C(0.27, 0.27, 0.06, 0x6a4530, lx, 0.98, lz, 10);
      C(0.4, 0.4, 0.07, 0x7a5238, lx, 0.46, lz, 11);
    }
  }
  // 가랜드 밧줄 (처짐)
  for (const gr of spec.garlands) {
    const x1 = gr.x1 - spec.cx, x2 = gr.x2 - spec.cx, z = gr.z1 - spec.cz, y = gr.y - spec.by;
    const sag = 0.34, n = 8;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const ax = x1 + (x2 - x1) * t0, bx = x1 + (x2 - x1) * t1;
      const ay = y - sag * Math.sin(Math.PI * t0), by2 = y - sag * Math.sin(Math.PI * t1);
      const len = Math.hypot(bx - ax, by2 - ay);
      const seg = B(len, 0.035, 0.035, 0x5a4630, (ax + bx) / 2, (ay + by2) / 2, z);
      seg.rotation.z = Math.atan2(by2 - ay, bx - ax);
    }
  }
  const lampColor = spec.style === "shaolin" ? 0xffb04a : 0xd94f3d;
  spec.garlandLanterns.forEach((p, i) => {
    const lx = p.x - spec.cx, lz = p.z - spec.cz, ly = p.y - spec.by;
    C(0.02, 0.02, 0.12, DARK, lx, ly + 0.16, lz, 5);
    const lamp = sph(0.17, 9, 6, lampColor);
    lamp.material = glowMat(lampColor, 0.95); lamp.scale.y = 1.12;
    lamp.position.set(lx, ly, lz); g.add(lamp);
    C(0.07, 0.07, 0.09, style.gold, lx, ly + 0.2, lz, 8);
    C(0.05, 0.05, 0.1, style.gold, lx, ly - 0.2, lz, 6);
    if (i % 3 === 0) registerLantern(lamp, lampColor, 1.2, 12);
  });
}

// ── 진입점 ───────────────────────────────────────────────────────
/**
 * `courtyard` 요소를 세운다. spec이 없으면 null.
 * 반환: courtyardSpec 결과 (테스트·디버그용).
 */
export function buildCourtyard(el) {
  const spec = courtyardSpec(el);
  if (!spec) return null;
  const style = COURTYARD_STYLES[spec.style];
  const g = new THREE.Group();
  g.position.set(spec.cx, spec.by, spec.cz);
  g.userData.staticBatch = true;
  g.userData.courtyardKit = spec.kit;
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;

  drawGround(spec, style);
  if (spec.kit === "herb_garden") drawHerbGarden(spec, style, g);
  else if (spec.kit === "tea_pavilion") drawTeaPavilion(spec, style, g);
  else if (spec.kit === "market_plaza") drawMarketPlaza(spec, style, g);
  addNameLabel(spec);

  M.chunkGroup = saved;
  tagOccluder(g, "never"); // 키트 부품은 카메라 가림 반투명 대상이 아니다

  // ── 충돌·플랫폼·물 구역 등록 (spec 그대로) ─────────────────────
  for (const p of spec.platforms) addPlatform(p.x, p.z, p.w, p.d, p.top, { step: true });
  for (const c of spec.colliders) addCollider(c.x, c.z, c.w, c.d, c.top, { step: !!c.step, water: !!c.water });
  for (const w of spec.water) addWaterZone(w.x - w.w / 2, w.x + w.w / 2, w.z - w.d / 2, w.z + w.d / 2, w.surfaceY);

  // ── 상호작용 지점 등록 (courtyard-pilot.js) ────────────────────
  S.courtyardStations ||= [];
  for (const st of spec.stations)
    S.courtyardStations.push({ ...st, hubId: S.locationId, style: spec.style, kit: spec.kit, courtyardName: spec.name });
  return spec;
}

/**
 * 랜드마크 탑(뇌봉탑·황학루 등) 위층 누각: 지상 1층 지붕 위에 줄어드는 누각 층과 처마,
 * 상륜 금탑을 올린다. hub-templates.openBuilding 이 opts.pagoda 일 때 부른다.
 * 반환값: 상륜 꼭대기 y (로컬)
 */
export function buildLandmarkTiers(w, d, h, hWall, wallColor, roofColor, accent, DARKC = DARK) {
  const g = M.chunkGroup;
  const scales = [0.66, 0.48, 0.33, 0.2];
  const n = scales.length;
  const rise = Math.max(0.7, Math.min(1.05, (h - hWall) * 0.06));
  const overlap = rise * 0.55;
  const finial = Math.max(2.0, (h - hWall) * 0.14);
  const yb0 = hWall + 0.75;
  const ti = Math.max(1.4, (h - finial - yb0 - (n - 1) * overlap - rise) / n);
  let yb = yb0;
  for (let i = 0; i < n; i++) {
    const sc = scales[i];
    const tw = w * sc, td = d * sc;
    B(tw + 0.9, 0.22, td + 0.9, DARKC, 0, yb - 0.1, 0);          // 발코니 띠
    B(tw, ti, td, wallColor, 0, yb + ti / 2, 0, "wall");          // 누각 벽
    B(tw + 0.12, 0.28, td + 0.12, 0x5f3f24, 0, yb + 0.18, 0);    // 하부 목재 띠
    B(tw + 0.08, 0.16, td + 0.08, accent, 0, yb + ti - 0.1, 0);  // 상단 붉은 띠
    for (const sx of [-1, 1]) for (const sz of [-1, 1])          // 모서리 붉은 기둥 4
      C(0.14, 0.17, ti, accent, sx * (tw / 2 - 0.1), yb + ti / 2, sz * (td / 2 - 0.1), 8);
    const wy = yb + ti * 0.55, wh = Math.min(1.15, ti * 0.5);
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {         // 앞뒤 창호 (불빛)
      const wx = sx * tw * 0.22, ww = Math.min(1.0, tw * 0.16);
      const pane = B(ww, wh, 0.07, 0xffd9a0, wx, wy, sz * (td / 2 + 0.03));
      pane.material = glowMat(0xffd9a0, 0.8);
      B(ww + 0.08, 0.08, 0.09, DARKC, wx, wy + wh / 2, sz * (td / 2 + 0.05));
      B(ww + 0.08, 0.08, 0.09, DARKC, wx, wy - wh / 2, sz * (td / 2 + 0.05));
      B(0.05, wh, 0.09, DARKC, wx, wy, sz * (td / 2 + 0.05));
    }
    for (const sx of [-1, 1]) {                                   // 좌우 창호
      const ww = Math.min(0.95, td * 0.18);
      const pane = B(0.07, wh * 0.9, ww, 0xffd9a0, sx * (tw / 2 + 0.03), wy, 0);
      pane.material = glowMat(0xffd9a0, 0.8);
      B(0.09, 0.08, ww + 0.08, DARKC, sx * (tw / 2 + 0.05), wy + wh * 0.45, 0);
      B(0.09, 0.08, ww + 0.08, DARKC, sx * (tw / 2 + 0.05), wy - wh * 0.45, 0);
    }
    tiledRoof(tw + 0.4, td + 0.4, yb + ti + 0.1, yb + ti + 0.1 + rise, 0.95, roofColor, g,
      { lift: 0.34, cols: 8, rows: 5, rafters: false, ribGap: 0.62 });
    yb = yb + ti + overlap;
  }
  // 상륜: 금빛 노반·탑파·보주 (꼭대기 = h)
  const topY = h - finial;
  C(0.42, 0.5, 0.4, 0xd9b13d, 0, topY + 0.15, 0, 12);
  C(0.12, 0.2, finial * 0.62, 0xd9b13d, 0, topY + 0.4 + finial * 0.31, 0, 10);
  for (const [f, r] of [[0.34, 0.34], [0.55, 0.28], [0.75, 0.22]])
    C(r, r, 0.07, 0xe6c250, 0, topY + finial * f, 0, 12);
  const orb = sph(0.2, 9, 6, 0xe6c250); orb.position.set(0, topY + finial * 0.9, 0); g.add(orb);
  put(cone(0.14, 0.4, 8, 0xe6c250), 0, topY + finial - 0.14, 0, g);
  return h;
}
