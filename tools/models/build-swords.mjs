// build-swords.mjs — 검(劍) 33종을 독립 glTF 2.0 파일로 추출한다.
// 출력: assets/models/weapons/<id>.gltf + assets/models/weapons/manifest.json
// 좌표 규격: 원점(0,0,0) = 손잡이 중심(그립 피벗), 칼날 방향 = +Z, 날폭 = ±Y, 두께 = ±X.
// 기존 anims_*.gltf, shared_anims.gltf, server.js, build.mjs는 절대 건드리지 않는다.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rgb } from "../../src/game/geom.js";
import { SWORD_CATALOG } from "../../src/game/sword-catalog.js";
import { buildSwordGeometry, swordSlotMaterial } from "../../src/game/sword-geometry.js";

const OUT_DIR = "assets/models/weapons";
mkdirSync(OUT_DIR, { recursive: true });

function writeSwordGltf(spec) {
  const { hand, stowed, sheathed } = buildSwordGeometry(spec);
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const matIdx = new Map();
  const meshes = [];
  const nodes = [];
  let offset = 0;

  const pushBuf = (typed) => {
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    const bv = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf);
    if (pad) chunks.push(Buffer.alloc(pad));
    offset += buf.length + pad;
    return bv;
  };

  const addAccessor = (typed, type, componentType, extra = {}) => {
    const bv = pushBuf(typed);
    const comps = type === "SCALAR" ? 1 : type === "VEC2" ? 2 : 3;
    const idx = accessors.length;
    accessors.push({ bufferView: bv, componentType, count: typed.length / comps, type, ...extra });
    return idx;
  };

  const getMat = (slot) => {
    if (matIdx.has(slot)) return matIdx.get(slot);
    const def = swordSlotMaterial(spec, slot);
    const alpha = def.transparent ? (def.opacity ?? 0.78) : 1;
    const m = {
      name: `${spec.id}_${slot}`,
      pbrMetallicRoughness: {
        baseColorFactor: [...rgb(def.color), alpha],
        metallicFactor: Number((def.metalness ?? 0).toFixed(4)),
        roughnessFactor: Number((def.roughness ?? 0.5).toFixed(4)),
      },
      doubleSided: true,
    };
    if (def.transparent) m.alphaMode = "BLEND";
    if (def.emissive != null) {
      const k = Math.min(1, def.emissiveIntensity ?? 1);
      m.emissiveFactor = rgb(def.emissive).map((v) => Number(Math.min(1, v * k).toFixed(4)));
    }
    const idx = materials.length;
    materials.push(m);
    matIdx.set(slot, idx);
    return idx;
  };

  const addGroup = (name, swordParts, visibleByDefault = true) => {
    const primitives = [];
    let tris = 0;
    let mnX = Infinity, mnY = Infinity, mnZ = Infinity;
    let mxX = -Infinity, mxY = -Infinity, mxZ = -Infinity;
    for (const [slot, p] of swordParts.parts) {
      if (!p.pos.length || !p.idx.length) continue;
      const count = p.pos.length / 3;
      const pos = new Float32Array(p.pos);
      const nor = new Float32Array(p.nor);
      const uv = new Float32Array(p.uv);
      const col = new Float32Array(p.col);
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < count; i++) {
        const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
          throw new Error(`${spec.id}/${name}/${slot}: non-finite vertex`);
        }
        mn[0] = Math.min(mn[0], px); mn[1] = Math.min(mn[1], py); mn[2] = Math.min(mn[2], pz);
        mx[0] = Math.max(mx[0], px); mx[1] = Math.max(mx[1], py); mx[2] = Math.max(mx[2], pz);
      }
      mnX = Math.min(mnX, mn[0]); mnY = Math.min(mnY, mn[1]); mnZ = Math.min(mnZ, mn[2]);
      mxX = Math.max(mxX, mx[0]); mxY = Math.max(mxY, mx[1]); mxZ = Math.max(mxZ, mx[2]);
      const wide = count > 65535;
      const indices = wide ? new Uint32Array(p.idx) : new Uint16Array(p.idx);
      primitives.push({
        attributes: {
          POSITION: addAccessor(pos, "VEC3", 5126, { min: mn, max: mx }),
          NORMAL: addAccessor(nor, "VEC3", 5126),
          TEXCOORD_0: addAccessor(uv, "VEC2", 5126),
          COLOR_0: addAccessor(col, "VEC3", 5126),
        },
        indices: addAccessor(indices, "SCALAR", wide ? 5125 : 5123),
        material: getMat(slot),
      });
      tris += p.idx.length / 3;
    }
    const meshIdx = meshes.length;
    meshes.push({ name: `${spec.id}_${name}`, primitives });
    const nodeIdx = nodes.length;
    nodes.push({
      name,
      mesh: meshIdx,
      extras: { role: name, visibleByDefault },
    });
    return { nodeIdx, tris, min: [mnX, mnY, mnZ], max: [mxX, mxY, mxZ] };
  };

  // 루트 노드 (0,0,0 = 손잡이 그립 중심, 칼날 = +Z)
  const rootIdx = nodes.length;
  nodes.push({
    name: spec.id,
    children: [],
    extras: {
      id: spec.id,
      displayName: spec.name,
      hanja: spec.hanja,
      tier: spec.tier,
      faction: spec.faction,
      gripPivot: [0, 0, 0],
      bladeAxis: "+Z",
      totalLength: spec.totalLength,
      bladeLen: spec.bladeLen,
      halfWidth: spec.half,
      bladeStyle: spec.bladeStyle,
      guardStyle: spec.guardStyle,
      hiltStyle: spec.hiltStyle,
    },
  });

  const handRes = addGroup("hand", hand, true);
  const stowedRes = addGroup("stowed", stowed, false);
  const sheathedRes = addGroup("sheathed", sheathed, false);
  nodes[rootIdx].children = [handRes.nodeIdx, stowedRes.nodeIdx, sheathedRes.nodeIdx];

  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: "2.0", generator: "ganghohaeng build-swords.mjs" },
    scene: 0,
    scenes: [{ name: spec.id, nodes: [rootIdx] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  };

  const file = `${spec.id}.gltf`;
  const text = JSON.stringify(gltf);
  writeFileSync(join(OUT_DIR, file), text, "utf8");

  return {
    id: spec.id,
    name: spec.name,
    hanja: spec.hanja,
    tier: spec.tier,
    faction: spec.faction,
    file: `assets/models/weapons/${file}`,
    bytes: text.length,
    totalLength: spec.totalLength,
    bladeLen: spec.bladeLen,
    halfWidth: spec.half,
    bladeStyle: spec.bladeStyle,
    guardStyle: spec.guardStyle,
    hiltStyle: spec.hiltStyle,
    hasTassel: !!spec.tassel,
    hasGlow: !!spec.glowMat || spec.fullerStyle === "glow" || spec.stars > 0,
    translucent: !!spec.bladeMat.transparent,
    handTris: handRes.tris,
    handBounds: {
      min: handRes.min.map((v) => Number(v.toFixed(4))),
      max: handRes.max.map((v) => Number(v.toFixed(4))),
    },
  };
}

const manifest = {
  version: 1,
  count: SWORD_CATALOG.length,
  convention: {
    gripPivot: [0, 0, 0],
    bladeAxis: "+Z",
    edgeAxis: "±Y",
    flatAxis: "±X",
    unit: "meters",
  },
  swords: SWORD_CATALOG.map(writeSwordGltf),
};

writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
const totalKB = manifest.swords.reduce((s, x) => s + x.bytes, 0) / 1024;
console.log(`Built ${manifest.count} swords (${totalKB.toFixed(1)} KB total) → ${OUT_DIR}/`);
