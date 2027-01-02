// build-life-props.mjs — 일상생활 소품 3종(낚싯대 · 강호 잉어 · 약초 다발)을 독립 glTF 2.0 파일로 추출한다.
// 출력: assets/models/props/<id>.gltf + assets/models/props/manifest.json
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LIFE_PROP_CATALOG, buildLifePropGeometry } from "../../src/game/life-props.js";

const OUT_DIR = "assets/models/props";
mkdirSync(OUT_DIR, { recursive: true });

function writePropGltf(spec) {
  const geo = buildLifePropGeometry(spec.id);
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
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
  const addAcc = (typed, type, componentType, extra = {}) => {
    const bv = pushBuf(typed);
    const comps = type === "SCALAR" ? 1 : 3;
    const idx = accessors.length;
    accessors.push({ bufferView: bv, componentType, count: typed.length / comps, type, ...extra });
    return idx;
  };

  const pos = new Float32Array(geo.pos);
  const nor = new Float32Array(geo.nor);
  const col = new Float32Array(geo.col);
  const indices = new Uint16Array(geo.idx);
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    mn[0] = Math.min(mn[0], pos[i]); mn[1] = Math.min(mn[1], pos[i + 1]); mn[2] = Math.min(mn[2], pos[i + 2]);
    mx[0] = Math.max(mx[0], pos[i]); mx[1] = Math.max(mx[1], pos[i + 1]); mx[2] = Math.max(mx[2], pos[i + 2]);
  }

  const prim = {
    attributes: {
      POSITION: addAcc(pos, "VEC3", 5126, { min: mn, max: mx }),
      NORMAL: addAcc(nor, "VEC3", 5126),
      COLOR_0: addAcc(col, "VEC3", 5126),
    },
    indices: addAcc(indices, "SCALAR", 5123),
    material: 0,
  };
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: "2.0", generator: "ganghohaeng build-life-props.mjs" },
    scene: 0,
    scenes: [{ name: spec.id, nodes: [0] }],
    nodes: [{ name: spec.id, mesh: 0, extras: { ...spec, origin: [0, 0, 0], forwardAxis: "+Z" } }],
    meshes: [{ name: `${spec.id}_mesh`, primitives: [prim] }],
    materials: [{
      name: `${spec.id}_mat`,
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: geo.metalness,
        roughnessFactor: geo.roughness,
      },
      doubleSided: !!geo.doubleSided,
    }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  };
  const file = `${spec.id}.gltf`;
  const text = JSON.stringify(gltf);
  writeFileSync(join(OUT_DIR, file), text, "utf8");
  return {
    ...spec,
    file: `assets/models/props/${file}`,
    bytes: text.length,
    triangles: geo.idx.length / 3,
    bounds: {
      min: mn.map((v) => Number(v.toFixed(4))),
      max: mx.map((v) => Number(v.toFixed(4))),
    },
  };
}

const manifest = {
  version: 1,
  count: LIFE_PROP_CATALOG.length,
  convention: { origin: [0, 0, 0], forwardAxis: "+Z", unit: "meters" },
  props: LIFE_PROP_CATALOG.map(writePropGltf),
};
writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
console.log(`Built ${manifest.count} life props → ${OUT_DIR}/`);
