// 강호행 절차 생성 에셋 빌더
// 외부 다운로드 없이 코드로 모델을 만들어 텍스트 glTF(.gltf)로 저장한다.
// 규약: Y-up, 1 unit = 1m, 바닥 중앙 피벗(0,0,0), 전방 +Z(게임 내 회전으로 맞춤).
// 모델 정의는 tools/models/, 지오메트리 도구는 src/game/geom.js·roof.js (게임과 공용).
// 사용법: node tools/build-assets.mjs  (manifest.json의 에셋 version도 올릴 것)
import { setLowDetail } from "../src/game/geom.js";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeGltf } from "./models/gltf.mjs";
import { buildCharacter } from "./models/character.mjs";
import { buildHorse } from "./models/horse.mjs";
import { BUILDING_MATERIALS, buildGate, buildHall, buildInn } from "./models/buildings.mjs";
import { NATURE_MATERIALS, buildBamboo, buildPine, buildRock, buildShrub, buildTree } from "./models/nature.mjs";
import { buildChest, buildLantern, buildTable } from "./models/props.mjs";
import { ANIMAL_IDS, ANIMAL_MATERIALS, buildAnimalModel } from "./models/animals.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "models");
mkdirSync(OUT, { recursive: true });

const CHARACTER_MATERIALS = {
  robe: { color: 0x2e5f8a }, trim: { color: 0xd9b13d }, belt: { color: 0x3a2a1c },
  legs: { color: 0x4a4a55 }, hair: { color: 0x2a2118 }, skin: { color: 0xf0c8a0 }, cap: { color: 0x4c5866 }, vertex: {},
};
const ASSETS = [
  ["inn.gltf", buildInn, BUILDING_MATERIALS, { shade: 3 }],
  ["hall.gltf", buildHall, BUILDING_MATERIALS, { shade: 3 }],
  ["city_gate.gltf", buildGate, BUILDING_MATERIALS, { shade: 3 }],
  ["pine.gltf", buildPine, NATURE_MATERIALS, { shade: 3 }],
  ["pine_far.gltf", () => buildPine(true), NATURE_MATERIALS, { shade: 3 }],
  ["bamboo.gltf", () => buildBamboo(), NATURE_MATERIALS, { shade: 3 }],
  ["bamboo_far.gltf", () => buildBamboo(true), NATURE_MATERIALS, { shade: 3 }],
  ["tree.gltf", buildTree, NATURE_MATERIALS, { shade: 3 }],
  ["tree_far.gltf", () => buildTree(true), NATURE_MATERIALS, { shade: 3 }],
  ["rock.gltf", buildRock, NATURE_MATERIALS, { shade: 3 }],
  ["rock_far.gltf", () => buildRock(true), NATURE_MATERIALS, { shade: 3 }],
  ["shrub.gltf", buildShrub, NATURE_MATERIALS, { shade: 3 }],
  ["shrub_far.gltf", () => buildShrub(true), NATURE_MATERIALS, { shade: 3 }],
  ["lantern.gltf", buildLantern, { vertex: {}, lamp: { emissive: 0x7a1c0c } }, { shade: 2 }],
  ["character.gltf", buildCharacter, CHARACTER_MATERIALS, { shade: 1.6 }],
  ["character_far.gltf", () => { setLowDetail(true); const n = buildCharacter(); setLowDetail(false); return n; }, CHARACTER_MATERIALS, { shade: 1.6 }],
  ["horse.gltf", buildHorse, { vertex: {} }, { shade: 1.6 }],
  ["table.gltf", buildTable, { vertex: {} }, { shade: 0.8 }],
  ["chest.gltf", buildChest, { vertex: {} }, { shade: 0.8 }],
  ...ANIMAL_IDS.map((id) => [`animal_${id}.gltf`, () => buildAnimalModel(id), ANIMAL_MATERIALS, { shade: 1.8 }]),
];
let total = 0;
for (const [file, build, materials, opts] of ASSETS) total += writeGltf(OUT, file, build(), materials, opts);
console.log(`total ${(total / 1024).toFixed(1)}KB, ${ASSETS.length} assets -> ${OUT}`);
