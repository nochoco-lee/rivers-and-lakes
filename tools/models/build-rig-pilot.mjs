// tools/models/build-rig-pilot.mjs — 공용 Mixamo 24본 스켈레톤 파일럿 빌더
//
// 산출물 (라이브 에셋은 건드리지 않는다 — 파일럿 전용 신규 파일만 쓴다):
//   assets/models/hero_abbot_skinned.gltf   방장 스님 지오메트리 + skins/JOINTS_0/WEIGHTS_0
//   assets/models/character_skinned.gltf    일반 캐릭터 지오메트리(모든 스타일 슬롯) + skins/JOINTS_0/WEIGHTS_0
//   assets/models/shared_anims.gltf         공용 클립 라이브러리 (idle · walk · bow · test_raise_arms · fist_horse_twin · swim · punch_1~4 · kick_1~3)
//
// 사용법: node tools/models/build-rig-pilot.mjs
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rgb } from "../../src/game/geom.js";
import { buildAll as buildAbbot, MAT_DEFS as ABBOT_MAT_DEFS } from "./hero-abbot.mjs";
import { buildCharacter } from "./character.mjs";
import {
  BONE_NAMES, DEFORM_BONE_NAMES, ABBOT_JOINTS, CHARACTER_JOINTS, CANONICAL_JOINTS,
  makeSkeleton, makeSolver, skinPart, mergeSkinnedParts, writeSkinnedGltf, writeAnimsGltf,
} from "./skeleton.mjs";
import { buildClips, CLIP_META } from "./animations.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "models");
const GENERATOR = "ganghohaeng build-rig-pilot.mjs (shared Mixamo-24 skinned pilot)";

// ============================================================
//  방장 스님 — buildAll() 트리 (파트 좌표 = 월드 좌표, 피벗 빼기 없음)
// ============================================================
function abbotMaterialDefs() {
  const defs = {};
  for (const [name, def] of Object.entries(ABBOT_MAT_DEFS)) {
    const m = {
      name,
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: def.metal, roughnessFactor: def.rough },
      doubleSided: true,
      extras: { smooth: true, hero: true },
    };
    if (def.emissive) m.emissiveFactor = def.emissive;
    defs[name] = m;
  }
  return defs;
}

function collectAbbotParts(node, out = []) {
  for (const { part, material } of node.parts || []) {
    if (!part || !part.idx.length) continue;
    out.push({ slot: node.name, tag: part.tag, part, material, noShadow: false });
  }
  for (const c of node.children || []) collectAbbotParts(c, out);
  return out;
}

/**
 * 내부 안감·겉단처럼 겉면을 안쪽에서 따라가는 부위는, 겉면 소스 정점 중 가장 가까운 정점의
 * JOINTS_0/WEIGHTS_0 를 그대로 물려받는다. 자기 위치로 따로 풀면(cut/스케일된 안쪽 지오메트리라)
 * 겉면과 가중치가 미세하게 어긋나고, 팔을 펴거나 치맛자락을 크게 휘두를 때 안감이 겉감을 뚫고 튀어나온다.
 */
function closestPointBary(px, py, pz, a, b, c) {
  // Ericson, Real-Time Collision Detection — 삼각형 내부 최근접점의 무게중심 좌표
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bpx = px - b[0], bpy = py - b[1], bpz = pz - b[2];
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cpx = px - c[0], cpy = py - c[1], cpz = pz - c[2];
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [0, 1 - w, w]; }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  return [1 - v - w, v, w];
}

function inheritSurfaceWeights(dst, sources) {
  // 소스 표면(삼각형)의 무게중심 보간으로 가중치를 물려받는다.
  //  단순 최근접 정점 복사는 가중치장이 빠르게 변하는 이음부에서 어긋나므로(치마 좌우 경계 등)
  //  소스가 그리는 면 그대로의 가중치를 보간해 안감·겉단이 겉면과 똑같이 변형되게 한다.
  const tris = [];
  for (const src of sources) {
    const idx = src.idx, p = src.pos;
    for (let k = 0; k < idx.length; k += 3) {
      const i0 = idx[k], i1 = idx[k + 1], i2 = idx[k + 2];
      tris.push([i0, i1, i2, [p[i0 * 3], p[i0 * 3 + 1], p[i0 * 3 + 2]], [p[i1 * 3], p[i1 * 3 + 1], p[i1 * 3 + 2]], [p[i2 * 3], p[i2 * 3 + 1], p[i2 * 3 + 2]], src]);
    }
  }
  for (let i = 0; i < dst.count; i++) {
    const px = dst.pos[i * 3], py = dst.pos[i * 3 + 1], pz = dst.pos[i * 3 + 2];
    let best = null, bd = Infinity, bb = null;
    for (const t of tris) {
      const bc = closestPointBary(px, py, pz, t[3], t[4], t[5]);
      const qx = t[3][0] * bc[0] + t[4][0] * bc[1] + t[5][0] * bc[2];
      const qy = t[3][1] * bc[0] + t[4][1] * bc[1] + t[5][1] * bc[2];
      const qz = t[3][2] * bc[0] + t[4][2] * bc[1] + t[5][2] * bc[2];
      const d = (qx - px) ** 2 + (qy - py) ** 2 + (qz - pz) ** 2;
      if (d < bd) { bd = d; best = t; bb = bc; }
    }
    if (!best) continue;
    const src = best[6];
    const acc = new Map();
    for (let e = 0; e < 3; e++) {
      const wgt = bb[e]; if (wgt <= 1e-6) continue;
      const vi = best[e];
      for (let k = 0; k < 4; k++) {
        const w = src.weights[vi * 4 + k]; if (w <= 0) continue;
        const j = src.joints[vi * 4 + k];
        acc.set(j, (acc.get(j) || 0) + w * wgt);
      }
    }
    const list = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = list.reduce((s, e) => s + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      if (k < list.length) { dst.joints[i * 4 + k] = list[k][0]; dst.weights[i * 4 + k] = list[k][1] / sum; }
      else { dst.joints[i * 4 + k] = 0; dst.weights[i * 4 + k] = 0; }
    }
  }
}

// 방장 스님: 안쪽에서 겉면을 따라가는 부위 → 물려받을 겉면 (tag, 같은 slot)
const ABBOT_INHERIT = [
  { tag: "sleeve_inner", from: "sleeve", sameSlot: true },
  { tag: "skirt_liner", from: "skirt" },
  { tag: "skirt_seam", from: "skirt" },
  { tag: "kasaya_front_trim", from: "kasaya_front" },
  { tag: "kasaya_back_trim", from: "kasaya_back" },
];

export function buildAbbotSkinned() {
  const skel = makeSkeleton(ABBOT_JOINTS);
  const solve = makeSolver(skel, "abbot");
  const entries = collectAbbotParts(buildAbbot());
  const items = entries.map((e) => ({ ...e, sk: skinPart(e.part, null, solve, { slot: e.slot, tag: e.tag }) }));
  for (const rule of ABBOT_INHERIT) {
    for (const it of items) {
      if (it.tag !== rule.tag) continue;
      const sources = items.filter((o) => o.tag === rule.from && (!rule.sameSlot || o.slot === it.slot)).map((o) => o.sk);
      if (sources.length) inheritSurfaceWeights(it.sk, sources);
    }
  }
  const byMat = new Map();
  for (const e of items) {
    if (!byMat.has(e.material)) byMat.set(e.material, []);
    byMat.get(e.material).push(e.sk);
  }
  const primitives = [];
  for (const [material, list] of byMat) primitives.push({ material, ...mergeSkinnedParts(list) });
  const meshNodes = [{ name: "hero_abbot_skinned_body", primitives }];
  return { skel, meshNodes, materials: abbotMaterialDefs(), parts: entries.length };
}

// ============================================================
//  일반 캐릭터 — buildCharacter() 노드 트리 (파트 좌표는 노드 피벗 기준 → 누적 이동 적용)
// ============================================================
const CHAR_MATERIALS = {
  robe: { color: 0x2e5f8a }, trim: { color: 0xd9b13d }, belt: { color: 0x3a2a1c },
  legs: { color: 0x4a4a55 }, hair: { color: 0x2a2118 }, skin: { color: 0xf0c8a0 }, cap: { color: 0x4c5866 }, vertex: {},
};
function characterMaterialDefs() {
  const defs = {};
  for (const [name, def] of Object.entries(CHAR_MATERIALS)) {
    defs[name] = {
      name,
      pbrMetallicRoughness: { baseColorFactor: def.color != null ? [...rgb(def.color), 1] : [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: def.roughness ?? 0.85 },
      doubleSided: def.doubleSided ?? true,
      extras: { smooth: def.smooth ?? true },
    };
  }
  return defs;
}

function collectCharParts(node, origin, seen, out) {
  const t = node.t || [0, 0, 0];
  const world = [origin[0] + t[0], origin[1] + t[1], origin[2] + t[2]];
  // 같은 Part 객체라도 놓이는 위치(offset)가 다르면 다른 파트다!
  //  (character.mjs 의 leg_l/leg_r 은 같은 thigh 파트, shin_l/shin_r 은 같은 shin 파트를
  //   ±0.095 m 위치에서 공유한다 → part 객체만으로 중복 제거하면 +X 다리(부츠)가 통째로 사라졌다.)
  //  반대로 hair_under_gat/cap/helmet 처럼 같은 자리의 겹침 파트는 한 번만 스키닝한다.
  const key = `${world[0].toFixed(4)},${world[1].toFixed(4)},${world[2].toFixed(4)}`;
  if (node.part && node.part.idx && node.part.idx.length) {
    if (!seen.has(node.part)) seen.set(node.part, new Set());
    const offs = seen.get(node.part);
    if (!offs.has(key)) {
      offs.add(key);
      out.push({ slot: node.name, part: node.part, material: node.material || "vertex", noShadow: !!node.noShadow, offset: world });
    }
  }
  for (const c of node.children || []) collectCharParts(c, world, seen, out);
  return out;
}

// 일반 캐릭터: 치맛단 띠(skirt_*_hem)는 바로 위 치마 판(skirt_*)의 가중치를 물려받아 경계에서 어긋나지 않게 한다
const CHAR_INHERIT = [
  { slot: "skirt_f_hem", from: "skirt_f" },
  { slot: "skirt_b_hem", from: "skirt_b" },
];

export function buildCharacterSkinned() {
  const skel = makeSkeleton(CHARACTER_JOINTS);
  const solve = makeSolver(skel, "character");
  const entries = collectCharParts(buildCharacter(), [0, 0, 0], new Map(), []);
  const skinnedEntries = entries.map((e) => ({ ...e, sk: skinPart(e.part, e.offset, solve, { slot: e.slot }) }));
  for (const rule of CHAR_INHERIT) {
    const sources = skinnedEntries.filter((o) => o.slot === rule.from).map((o) => o.sk);
    if (!sources.length) continue;
    for (const it of skinnedEntries) if (it.slot === rule.slot) inheritSurfaceWeights(it.sk, sources);
  }
  const bySlot = new Map();
  for (const e of skinnedEntries) {
    const skinned = e.sk;
    if (!bySlot.has(e.slot)) bySlot.set(e.slot, { primitives: [], noShadow: e.noShadow });
    const slot = bySlot.get(e.slot);
    let pr = slot.primitives.find((p) => p.material === e.material);
    if (!pr) { pr = { material: e.material, list: [] }; slot.primitives.push(pr); }
    pr.list.push(skinned);
  }
  const meshNodes = [];
  for (const [name, slot] of bySlot) {
    meshNodes.push({ name, noShadow: slot.noShadow, primitives: slot.primitives.map((p) => ({ material: p.material, ...mergeSkinnedParts(p.list) })) });
  }
  return { skel, meshNodes, materials: characterMaterialDefs(), parts: entries.length };
}

// ============================================================
//  실행
// ============================================================
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const t0 = Date.now();
  // 1) 방장 스님
  const ab = buildAbbotSkinned();
  // noShadow 원본 노드 정보(재질 기반) — 방장은 glint 만 그림자 없음
  const rAb = writeSkinnedGltf(join(OUT, "hero_abbot_skinned.gltf"), {
    generator: GENERATOR, sceneName: "hero_abbot_skinned", rootName: "hero_abbot_skinned", skel: ab.skel, meshNodes: ab.meshNodes, materials: ab.materials,
    extras: { rig: "mixamo-24-shared", bones: BONE_NAMES, deformBones: DEFORM_BONE_NAMES, front: "+Z", leftAxis: "+X", canonicalHips: CANONICAL_JOINTS["mixamorig:Hips"] },
  });
  console.log(`hero_abbot_skinned.gltf: ${(rAb.bytes / 1024).toFixed(1)} KB, tris=${rAb.tris}, verts=${rAb.verts}, prims=${rAb.prims}, sourceParts=${ab.parts}, maxJoint=${rAb.maxJoint}, wSum=[${rAb.minWeightSum.toFixed(6)}, ${rAb.maxWeightSum.toFixed(6)}]`);

  // 2) 일반 캐릭터
  const ch = buildCharacterSkinned();
  const rCh = writeSkinnedGltf(join(OUT, "character_skinned.gltf"), {
    generator: GENERATOR, sceneName: "character_skinned", rootName: "character_skinned", skel: ch.skel, meshNodes: ch.meshNodes, materials: ch.materials,
    extras: { rig: "mixamo-24-shared", bones: BONE_NAMES, deformBones: DEFORM_BONE_NAMES, front: "+Z", leftAxis: "+X", canonicalHips: CANONICAL_JOINTS["mixamorig:Hips"] },
  });
  console.log(`character_skinned.gltf:  ${(rCh.bytes / 1024).toFixed(1)} KB, tris=${rCh.tris}, verts=${rCh.verts}, meshes=${rCh.meshes}, prims=${rCh.prims}, sourceParts=${ch.parts}, maxJoint=${rCh.maxJoint}, wSum=[${rCh.minWeightSum.toFixed(6)}, ${rCh.maxWeightSum.toFixed(6)}]`);

  // 3) 공용 클립 라이브러리
  const clips = buildClips();
  const rAn = writeAnimsGltf(join(OUT, "shared_anims.gltf"), {
    generator: GENERATOR, rootName: "shared_anims", sceneName: "shared_anims",
    skel: makeSkeleton(CANONICAL_JOINTS), clips,
    extras: { clipDefs: CLIP_META },
  });
  console.log(`shared_anims.gltf:        ${(rAn.bytes / 1024).toFixed(1)} KB, clips=${rAn.clips.map((c) => `${c.name}(${c.duration}s,${c.keys}k,${c.channels}ch${c.loop ? ",loop" : ""})`).join(" ")}`);
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${OUT}`);
}
