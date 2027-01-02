// swords.test.ts — 검(劍) 33종 카탈로그 · 순수 기하 · 독립 glTF 2.0 추출 결과 검증
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { SWORD_CATALOG, SWORD_BY_ID, SWORD_POMMEL_END_Z } from "../src/game/sword-catalog.js";
import { buildSwordGeometry } from "../src/game/sword-geometry.js";

const WEAPON_DIR = "assets/models/weapons";

const EXPECTED_NAMES = [
  "목검", "철검", "청강검", "현철검", "정양검", "매화검", "태극검", "청련검", "운룡검", "군자검",
  "자하검", "한빙검", "비연검", "흑사검", "청송검", "단목검", "용천검", "의천검", "혈영검", "천마검",
  "무영검", "담로검", "어장검", "순균검", "거궐검", "태아검", "간장검", "막야검", "용연검", "추수검",
  "비상검", "칠성검", "흑요검",
];

test("검 33종 카탈로그 완전성 및 중복 없음", () => {
  assert.equal(SWORD_CATALOG.length, 33);
  const ids = new Set(SWORD_CATALOG.map((s) => s.id));
  const names = new Set(SWORD_CATALOG.map((s) => s.name));
  assert.equal(ids.size, 33, "중복 ID 발견");
  assert.equal(names.size, 33, "중복 이름 발견");
  for (const n of EXPECTED_NAMES) {
    assert.ok(names.has(n), `누락된 검: ${n}`);
  }
});

test("길이 규격 및 그립 피벗(0,0,0) · +Z 칼날 방향 검증", () => {
  assert.equal(SWORD_BY_ID.yitian_sword.totalLength, 1.12);
  assert.ok(SWORD_BY_ID.yuchang_sword.totalLength < 1.0 && SWORD_BY_ID.yuchang_sword.half >= 0.032);
  assert.ok(SWORD_BY_ID.juque_sword.half >= 0.042 && SWORD_BY_ID.heavy_iron_sword.half >= 0.038);

  for (const s of SWORD_CATALOG) {
    if (s.id !== "yuchang_sword") {
      assert.ok(s.totalLength >= 1.0 && s.totalLength <= 1.12, `${s.id} totalLength=${s.totalLength}`);
    }
    const { hand, stowed, sheathed } = buildSwordGeometry(s);
    assert.ok(hand.parts.has("blade") && hand.parts.has("guard") && hand.parts.has("hilt"));
    assert.ok(stowed.parts.has("scabbard"));
    assert.ok(sheathed.parts.has("hilt"));

    const blade = hand.parts.get("blade");
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < blade.pos.length; i += 3) {
      const x = blade.pos[i], y = blade.pos[i + 1], z = blade.pos[i + 2];
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${s.id} non-finite vertex`);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const expectedMaxZ = s.totalLength + SWORD_POMMEL_END_Z; // totalLength - 0.13
    assert.ok(Math.abs(maxZ - expectedMaxZ) < 0.005, `${s.id} maxZ=${maxZ} expected=${expectedMaxZ}`);
    assert.ok(minZ > 0.07 && minZ < 0.09, `${s.id} blade minZ=${minZ}`);
    assert.ok(Math.abs((minX + maxX) / 2) < 0.005, `${s.id} blade X center drift`);
    assert.ok(Math.abs((minY + maxY) / 2) < 0.01, `${s.id} blade Y center drift`);
  }
});

test("개별 특징: 반투명 얼음·발광 혈조·칠성·물결날·무검수·산화·팁 그라데이션", () => {
  assert.equal(SWORD_BY_ID.ice_sword.bladeMat.transparent, true);
  assert.equal(SWORD_BY_ID.yitian_sword.fullerStyle, "glow");
  assert.equal(SWORD_BY_ID.tianmo_sword.fullerStyle, "glow");
  assert.equal(SWORD_BY_ID.zixia_sword.fullerStyle, "glow");
  assert.equal(SWORD_BY_ID.qixing_sword.stars, 7);
  assert.ok(SWORD_BY_ID.black_snake_sword.waveAmp > 0);
  assert.ok(SWORD_BY_ID.yuchang_sword.waveAmp > 0);
  assert.equal(SWORD_BY_ID.yuchang_sword.tassel, null);
  assert.equal(SWORD_BY_ID.shadowless_sword.tassel, null);
  assert.equal(SWORD_BY_ID.longyuan_sword.oxidation, true);
  assert.ok(SWORD_BY_ID.blood_shadow_sword.tipTint);
  assert.ok(SWORD_BY_ID.frost_sword.tipTint);
  assert.ok(SWORD_BY_ID.danmu_sword.tipTint);

  const qixing = buildSwordGeometry(SWORD_BY_ID.qixing_sword);
  assert.ok(qixing.hand.parts.has("glow"), "칠성검 glow 파츠 누락");

  const longyuan = buildSwordGeometry(SWORD_BY_ID.longyuan_sword);
  const col = longyuan.hand.parts.get("blade").col;
  const distinct = new Set();
  for (let i = 0; i < col.length; i += 3) distinct.add(`${col[i].toFixed(2)},${col[i + 1].toFixed(2)},${col[i + 2].toFixed(2)}`);
  assert.ok(distinct.size > 3, "용연검 산화/팁 정점색 변화 부족");
});

test("독립 glTF 2.0 33종 파일 및 manifest.json 유효성", () => {
  const manifestPath = join(WEAPON_DIR, "manifest.json");
  assert.ok(existsSync(manifestPath), "manifest.json 없음");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.count, 33);
  assert.equal(manifest.swords.length, 33);

  for (const entry of manifest.swords) {
    assert.ok(existsSync(entry.file), `${entry.file} 없음`);
    const gltf = JSON.parse(readFileSync(entry.file, "utf8"));
    assert.equal(gltf.asset.version, "2.0");
    assert.ok(gltf.nodes.some((n) => n.name === "hand"));
    assert.ok(gltf.nodes.some((n) => n.name === "stowed"));
    assert.ok(gltf.nodes.some((n) => n.name === "sheathed"));
    assert.ok(gltf.buffers[0].uri.startsWith("data:application/octet-stream;base64,"));

    const bin = Buffer.from(gltf.buffers[0].uri.split(",")[1], "base64");
    assert.equal(bin.length, gltf.buffers[0].byteLength);

    for (const acc of gltf.accessors) {
      if (acc.type === "VEC3" && acc.componentType === 5126) {
        const bv = gltf.bufferViews[acc.bufferView];
        const f32 = new Float32Array(bin.buffer, bin.byteOffset + bv.byteOffset, acc.count * 3);
        for (let i = 0; i < f32.length; i++) {
          assert.ok(Number.isFinite(f32[i]), `${entry.id} NaN/Inf float at accessor ${i}`);
        }
      }
    }

    if (entry.id === "ice_sword") {
      assert.ok(gltf.materials.some((m) => m.alphaMode === "BLEND"), "한빙검 BLEND 재질 누락");
    }
    if (["yitian_sword", "tianmo_sword", "zixia_sword", "qixing_sword"].includes(entry.id)) {
      assert.ok(gltf.materials.some((m) => Array.isArray(m.emissiveFactor)), `${entry.id} emissiveFactor 누락`);
    }
    assert.ok(entry.handBounds.max[2] > 0.72, `${entry.id} +Z blade bound too short: ${entry.handBounds.max[2]}`);
    assert.ok(entry.handBounds.min[2] < -0.1, `${entry.id} pommel bound missing: ${entry.handBounds.min[2]}`);
  }
});
