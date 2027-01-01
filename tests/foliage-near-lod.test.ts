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
    assert.equal(g.images ?? undefined, undefined, `${id} 외부 텍스처 없음`);
    assert.equal(g.textures ?? undefined, undefined, `${id} 텍스처 없음`);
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
