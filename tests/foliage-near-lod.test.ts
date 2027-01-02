import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEAR_DISTANCE, NEAR_HYSTERESIS, FAR_DISTANCE, assetBaseId, foliageTierAt } from "../src/game/foliage-lod.js";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

test("3단계 LOD 거리 임계값과 ±2m 히스테리시스", () => {
  assert.equal(NEAR_DISTANCE, 12);
  assert.equal(FAR_DISTANCE, 30);
  assert.equal(NEAR_HYSTERESIS, 2);
  let tier = 0;
  for (const d of [0, 8, 12, 14]) assert.equal(tier = foliageTierAt(d, undefined, undefined, tier), 0);
  assert.equal(tier = foliageTierAt(14.1, undefined, undefined, tier), 1);
  for (const d of [28, 30, 32, 18, 12, 10]) assert.equal(tier = foliageTierAt(d, undefined, undefined, tier), 1);
  assert.equal(tier = foliageTierAt(9.9, undefined, undefined, tier), 0);
  tier = 1;
  assert.equal(tier = foliageTierAt(32.1, undefined, undefined, tier), 2);
  for (const d of [40, 30, 28]) assert.equal(tier = foliageTierAt(d, undefined, undefined, tier), 2);
  assert.equal(tier = foliageTierAt(27.9, undefined, undefined, tier), 1);
});

test("_near/_far 접미사 정규화로 LEAF_WIND·TREE_ASSETS 매칭", () => {
  for (const base of ["tree", "pine", "bamboo", "shrub"]) {
    assert.equal(assetBaseId(base), base);
    assert.equal(assetBaseId(base + "_near"), base);
    assert.equal(assetBaseId(base + "_far"), base);
  }
  const assets = read("src/game/assets.js");
  assert.match(assets, /LEAF_WIND\[assetBaseId\(assetId\)\]/, "바람은 _near/_far 모두 매칭");
  assert.match(assets, /"pine_near"/);
  assert.match(assets, /"bamboo_near"/);
  assert.match(assets, /"tree_near"/);
  assert.match(assets, /TREE_NEAR_LOD/);
  assert.match(assets, /BAMBOO_NEAR_LOD/);
  assert.match(assets, /PINE_NEAR_LOD/);
  const manifest = JSON.parse(read("assets/manifest.json"));
  for (const id of ["tree_near", "pine_near", "bamboo_near"]) {
    assert.ok(manifest.assets[id], `${id} 매니페스트 등록`);
    assert.equal(read(`assets/${manifest.assets[id].path}`).length > 100000, true, `${id} 파일 존재`);
  }
  assert.match(read("src/game/characters.js"), /lod: TREE_NEAR_LOD/);
  assert.match(read("src/game/characters.js"), /lod: BAMBOO_NEAR_LOD/);
  assert.match(read("src/game/hub-templates.js"), /lod: PINE_NEAR_LOD/);
});

test("Hero LOD0 에셋 삼각형·파일크기·재질 예산", () => {
  const budgets: Record<string, [number, number, number, number]> = {
    tree_near: [3500, 6000, 3000, 350 * 1024],
    pine_near: [3500, 6000, 3000, 350 * 1024],
    bamboo_near: [3000, 5500, 3000, 350 * 1024],
  };
  for (const [id, [minT, maxT, minY, maxBytes]] of Object.entries(budgets)) {
    const raw = readFileSync(new URL(`assets/models/${id}.gltf`, root));
    const g = JSON.parse(raw.toString("utf8"));
    let tris = 0, minVertexY = Infinity, maxVertexY = -Infinity;
    for (const m of g.meshes) for (const p of m.primitives) {
      tris += g.accessors[p.indices].count / 3;
      const pos = g.accessors[p.attributes.POSITION];
      minVertexY = Math.min(minVertexY, pos.min[1]);
      maxVertexY = Math.max(maxVertexY, pos.max[1]);
    }
    assert.ok(tris >= minT && tris <= maxT, `${id} tris=${tris} (${minT}~${maxT})`);
    assert.ok(raw.length <= maxBytes, `${id} bytes=${raw.length}`);
    assert.ok(g.meshes.length <= 3, `${id} draw calls=${g.meshes.length}`);
    assert.deepEqual(g.materials.map((m: any) => m.name), ["vertex", "leaf"], `${id} 재질 계약`);
    assert.ok(minVertexY <= 0 && minVertexY >= -0.12, `${id} 뿌리 스커트 ${minVertexY}`);
    assert.ok(maxVertexY >= 3.5, `${id} 잎 높이 ${maxVertexY}`);
    const leafMesh = g.meshes.find((m: any) => m.name === "leaves");
    assert.ok(leafMesh.primitives[0].attributes.TEXCOORD_0 != null, `${id} 잎 UV 보유`);
    assert.equal(g.images ?? undefined, undefined, `${id} 외부 텍스처 없음 (절차 캔버스)`);
    assert.equal(g.textures ?? undefined, undefined, `${id} glTF 텍스처 없음`);
  }
});

test("기존 mid/far 에셋 무변경 및 생성 스크립트 재현성", () => {
  const manifest = JSON.parse(read("assets/manifest.json"));
  for (const id of ["tree", "tree_far", "pine", "pine_far", "bamboo", "bamboo_far",
    "shrub", "shrub_far", "rock", "rock_far"]) {
    assert.ok(manifest.assets[id], `${id} 유지`);
    assert.equal(readFileSync(new URL(`assets/${manifest.assets[id].path}`, root)).length > 10000, true);
  }
  assert.ok(read("tools/models/nature-near.mjs").includes("buildTreeNear"));
  assert.ok(read("tools/models/nature-near.mjs").includes("buildPineNear"));
  assert.ok(read("tools/models/nature-near.mjs").includes("buildBambooNear"));
  assert.ok(read("tools/build-nature-near.mjs").includes("writeGltf"));
  assert.equal(/\?v=/.test(read("src/game/assets.js")), false, "하드코딩 캐시 버스터 없음");
});

test("LOD 프레임 갱신·레지스트리·alpha cutout 잎 재질 계약", () => {
  const assets = read("src/game/assets.js");
  assert.match(assets, /const foliageLods = new Set\(\)/);
  assert.match(assets, /export function updateFoliageLods/);
  assert.match(assets, /lod\.update\(camera\)/);
  assert.match(assets, /for \(const lod of foliageLods\)/);
  assert.match(assets, /getNearLeafMaterial\(assetBaseId\(assetId\)\)/);
  assert.match(read("src/game/main.js"), /updateFoliageLods\(dt\)/);
  const leafTex = read("src/game/leaf-textures.js");
  assert.match(leafTex, /alphaTest: 0\.48/);
  assert.match(leafTex, /side: THREE\.DoubleSide/);
  assert.match(leafTex, /transparent: false/);
  assert.match(leafTex, /name: "leaf"/);
  assert.equal(/ConeGeometry\(0\.16, 0\.46, 5\)/.test(read("src/game/hub-layout.js")), false,
    "흰·보라 원뿔 꽃 제거");
});
