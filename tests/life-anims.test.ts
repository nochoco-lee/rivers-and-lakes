import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { LIFE_PROP_CATALOG, buildLifePropGeometry } from "../src/game/life-props.js";

const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));

test("anims_life.gltf: 12종(낚시 9 · 약초 3) · 공용 24본 · scale 트랙 0 · 유한 float · 타이밍 메타", () => {
  const g = readJson("../assets/models/anims_life.gltf");
  const boneNames = g.nodes.filter((n: any) => n.name.startsWith("mixamorig:")).map((n: any) => n.name);
  assert.equal(boneNames.length, 24, "공용 24본");
  const scaleTracks = g.animations.flatMap((a: any) => a.channels).filter((c: any) => c.target.path === "scale");
  assert.equal(scaleTracks.length, 0, "scale 트랙 0개");
  for (const b of g.buffers) {
    const buf = Buffer.from(b.uri.split(",")[1], "base64");
    const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    for (let i = 0; i < f.length; i++) assert.ok(Number.isFinite(f[i]), `비유한 float @${i}`);
  }

  const expected: Array<[string, string, boolean, string | null, string | null]> = [
    ["fish_cast", "fishing", false, "fishing_rod", "castAt"],
    ["fish_idle", "fishing", true, "fishing_rod", null],
    ["fish_bite", "fishing", false, "fishing_rod", "biteAt"],
    ["fish_reel", "fishing", true, "fishing_rod", null],
    ["fish_slack", "fishing", true, "fishing_rod", null],
    ["fish_catch", "fishing", false, "fishing_rod", "swapAt"],
    ["fish_hold", "fishing", true, "caught_fish", null],
    ["fish_fail_snap", "fishing", false, "fishing_rod", "failAt"],
    ["fish_fail_miss", "fishing", false, "fishing_rod", "failAt"],
    ["herb_search", "herbalism", true, null, null],
    ["herb_pull", "herbalism", false, "herb_bundle", "swapAt"],
    ["herb_fail", "herbalism", false, null, "failAt"],
  ];

  const names = g.animations.map((a: any) => a.name);
  assert.equal(names.length, expected.length);
  for (const [clipName, activity, loop, prop, eventKey] of expected) {
    assert.ok(names.includes(clipName), `클립 누락: ${clipName}`);
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `extras.clipDefs.${clipName}`);
    assert.equal(meta.role, "life");
    assert.equal(meta.activity, activity);
    assert.equal(meta.loop, loop);
    assert.equal(meta.prop, prop);
    assert.ok(meta.duration > 0.4 && meta.duration <= 3.5);
    if (eventKey) {
      const evT = meta[eventKey];
      assert.ok(typeof evT === "number" && evT > 0 && evT < meta.duration, `${clipName}.${eventKey}=${evT}`);
    }
  }
});

test("일상생활 소품 3종(fishing_rod · caught_fish · herb_bundle) glTF 2.0 · 매니페스트 · 문서 검증", () => {
  const manifestPath = "assets/models/props/manifest.json";
  assert.ok(existsSync(manifestPath));
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.count, 3);
  assert.equal(LIFE_PROP_CATALOG.length, 3);

  for (const spec of LIFE_PROP_CATALOG) {
    const geo = buildLifePropGeometry(spec.id);
    assert.ok(geo.pos.length > 0 && geo.idx.length > 0);
    for (const v of geo.pos) assert.ok(Number.isFinite(v));
    for (const v of geo.col) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
    const file = `assets/models/props/${spec.id}.gltf`;
    assert.ok(existsSync(file));
    const gltf = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(gltf.asset.version, "2.0");
    assert.equal(gltf.meshes.length, 1);
    assert.equal(gltf.nodes[0].extras.forwardAxis, "+Z");
  }

  const doc = readFileSync("docs/models/life-anims.md", "utf8");
  for (const id of ["fish_cast", "fish_idle", "fish_bite", "fish_reel", "fish_slack", "fish_catch", "fish_hold", "fish_fail_snap", "fish_fail_miss", "herb_search", "herb_pull", "herb_fail", "fishing_rod", "caught_fish", "herb_bundle"]) {
    assert.ok(doc.includes(id), `life-anims.md missing ${id}`);
  }
});

import { fishingClipForPhase, herbClipForState } from "../src/game/life-anim.js";

test("생활 클립 매핑: 낚시 phase·약초 상태가 anims_life 클립과 맞는다", () => {
  assert.equal(fishingClipForPhase("casting")?.clip, "fish_cast");
  assert.equal(fishingClipForPhase("waiting")?.clip, "fish_idle");
  assert.equal(fishingClipForPhase("bite")?.clip, "fish_bite");
  assert.equal(fishingClipForPhase("reeling", 0.9)?.clip, "fish_reel");
  assert.equal(fishingClipForPhase("reeling", 0.1)?.clip, "fish_slack");
  assert.equal(fishingClipForPhase("caught")?.clip, "fish_catch");
  assert.equal(fishingClipForPhase("snapped")?.clip, "fish_fail_snap");
  assert.equal(fishingClipForPhase("escaped")?.clip, "fish_fail_miss");
  assert.equal(fishingClipForPhase("idle"), null);
  assert.equal(herbClipForState("search")?.clip, "herb_search");
  assert.equal(herbClipForState("pull")?.prop, "herb_bundle");
  assert.equal(herbClipForState("fail")?.clip, "herb_fail");
});
