// tools/models/build-rig-pilot.mjs — 공용 Mixamo 24본 스켈레톤 파일럿 빌더
//
// 산출물 (라이브 에셋은 건드리지 않는다 — 파일럿 전용 신규 파일만 쓴다):
//   assets/models/hero_abbot_skinned.gltf   방장 스님 지오메트리 + skins/JOINTS_0/WEIGHTS_0
//   assets/models/character_skinned.gltf    일반 캐릭터 지오메트리(모든 스타일 슬롯) + skins/JOINTS_0/WEIGHTS_0
//   assets/models/shared_anims.gltf         공용 클립 라이브러리 (idle · walk · bow · raise_arms)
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

export function buildAbbotSkinned() {
  const skel = makeSkeleton(ABBOT_JOINTS);
  const solve = makeSolver(skel, "abbot");
  const entries = collectAbbotParts(buildAbbot());
  const byMat = new Map();
  for (const e of entries) {
    if (!byMat.has(e.material)) byMat.set(e.material, []);
    const skinned = skinPart(e.part, null, solve, { slot: e.slot, tag: e.tag });
    byMat.get(e.material).push(skinned);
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
  if (node.part && node.part.idx && node.part.idx.length && !seen.has(node.part)) {
    seen.add(node.part);
    out.push({ slot: node.name, part: node.part, material: node.material || "vertex", noShadow: !!node.noShadow, offset: world });
  }
  for (const c of node.children || []) collectCharParts(c, world, seen, out);
  return out;
}

export function buildCharacterSkinned() {
  const skel = makeSkeleton(CHARACTER_JOINTS);
  const solve = makeSolver(skel, "character");
  const entries = collectCharParts(buildCharacter(), [0, 0, 0], new Set(), []);
  const bySlot = new Map();
  for (const e of entries) {
    const skinned = skinPart(e.part, e.offset, solve, { slot: e.slot });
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
