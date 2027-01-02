// gltf.mjs — 노드 트리 → 텍스트 glTF(.gltf, base64 버퍼 내장).
// 텍스트로 저장하는 이유: GitHub 푸시 도구가 UTF-8만 올릴 수 있다. 로더는 .glb도 읽는다.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { rgb } from "../../src/game/geom.js";

// 노드: {name, part?, t?, material?, children?, noShadow?}
export function node(name, part, opts = {}) {
  return { name, part, t: opts.t || [0, 0, 0], children: opts.children || [],
    material: opts.material || "vertex", noShadow: !!opts.noShadow };
}

// materials: {이름: {color, roughness, emissive, smooth}}
// shade: 높이에 따른 음영을 구워 넣는 기준 높이(m)
export function writeGltf(outDir, file, root, materials = {}, { shade = 2 } = {}) {
  const nodes = [], meshes = [], accessors = [], bufferViews = [], chunks = [], matDefs = [], matIndex = new Map();
  const seen = new Map(); // 같은 파트를 두 노드가 쓰면 메시를 공유한다 (좌우 다리)
  let offset = 0;
  const accessor = (arr, type, componentType, extra = {}) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf); if (pad) chunks.push(Buffer.alloc(pad));
    offset += buf.length + pad;
    accessors.push({ bufferView: bufferViews.length - 1, componentType,
      count: arr.length / (type === "SCALAR" ? 1 : type === "VEC2" ? 2 : 3), type, ...extra });
    return accessors.length - 1;
  };
  const material = (name) => {
    if (!matIndex.has(name)) {
      const def = materials[name] || {};
      const m = { name, pbrMetallicRoughness: {
        baseColorFactor: def.color != null ? [...rgb(def.color), 1] : [1, 1, 1, 1],
        metallicFactor: 0, roughnessFactor: def.roughness ?? 0.85 }, doubleSided: def.doubleSided ?? true,
        extras: { smooth: def.smooth ?? true } };
      if (def.emissive != null) m.emissiveFactor = rgb(def.emissive);
      matIndex.set(name, matDefs.length); matDefs.push(m);
    }
    return matIndex.get(name);
  };
  const walk = (n, origin) => {
    const idx = nodes.length, out = { name: n.name };
    nodes.push(out);
    if (n.t.some((v) => v !== 0)) out.translation = n.t;
    if (n.noShadow) out.extras = { noShadow: true };
    const world = origin.map((v, i) => v + n.t[i]);
    if (n.part && n.part.pos.length) {
      const key = n.part;
      if (!seen.has(key)) {
        const p = n.part, count = p.pos.length / 3;
        const pos = new Float32Array(p.pos), nor = new Int8Array(count * 3), col = new Uint8Array(count * 3);
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < count; i++) {
          const h = Math.max(0, Math.min(1, (p.pos[i * 3 + 1] + world[1]) / shade));
          // 땅에 가까울수록, 아래를 향할수록 살짝 어둡게 (구운 AO)
          const f = (0.8 + 0.22 * Math.sqrt(h)) * (1 - 0.14 * Math.max(0, -p.nor[i * 3 + 1]));
          for (let k = 0; k < 3; k++) {
            const j = i * 3 + k;
            mn[k] = Math.min(mn[k], p.pos[j]); mx[k] = Math.max(mx[k], p.pos[j]);
            nor[j] = Math.round(Math.max(-1, Math.min(1, p.nor[j])) * 127);
            col[j] = Math.round(Math.max(0, Math.min(1, p.col[j] * f)) * 255);
          }
        }
        const wide = count > 65535;
        meshes.push({ name: n.name, primitives: [{
          attributes: {
            POSITION: accessor(pos, "VEC3", 5126, { min: mn, max: mx }),
            NORMAL: accessor(nor, "VEC3", 5120, { normalized: true }),
            COLOR_0: accessor(col, "VEC3", 5121, { normalized: true }),
            ...(p.uv && p.uv.length === count * 2
              ? { TEXCOORD_0: accessor(new Float32Array(p.uv), "VEC2", 5126) } : {}),
          },
          indices: accessor(wide ? new Uint32Array(p.idx) : new Uint16Array(p.idx), "SCALAR", wide ? 5125 : 5123),
          material: material(n.material),
        }] });
        seen.set(key, meshes.length - 1);
      }
      out.mesh = seen.get(key);
    }
    if (n.children.length) out.children = n.children.map((c) => walk(c, world));
    return idx;
  };
  const rootIdx = walk(root, [0, 0, 0]);
  const bin = Buffer.concat(chunks);
  const text = JSON.stringify({
    asset: { version: "2.0", generator: "ganghohaeng build-assets (procedural)" },
    scene: 0, scenes: [{ name: root.name, nodes: [rootIdx] }],
    nodes, meshes, materials: matDefs, accessors, bufferViews,
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  });
  writeFileSync(join(outDir, file), text, "utf8");
  const tris = meshes.reduce((s, m) => s + accessors[m.primitives[0].indices].count / 3, 0);
  console.log(`${file}: ${(text.length / 1024).toFixed(1)}KB meshes=${meshes.length} tris=${tris}`);
  return text.length;
}
