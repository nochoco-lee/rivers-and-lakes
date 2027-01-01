// 근거리 Hero LOD0 나무 3종만 재현성 있게 생성한다 (기존 mid/far 에셋은 건드리지 않음)
// 사용법: node tools/build-nature-near.mjs
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeGltf } from "./models/gltf.mjs";
import { NATURE_MATERIALS } from "./models/nature.mjs";
import { buildBambooNear, buildPineNear, buildTreeNear } from "./models/nature-near.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "models");
let total = 0;
for (const [file, build] of [
  ["tree_near.gltf", buildTreeNear],
  ["pine_near.gltf", buildPineNear],
  ["bamboo_near.gltf", buildBambooNear],
]) total += writeGltf(OUT, file, build(), NATURE_MATERIALS, { shade: 3 });
console.log(`hero LOD0: ${(total / 1024).toFixed(1)}KB, 3 assets -> ${OUT}`);
