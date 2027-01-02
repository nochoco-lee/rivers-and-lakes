import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DAO_CATALOG } from "../src/game/dao-catalog.js";
import { STAFF_CATALOG } from "../src/game/staff-catalog.js";
import { SPEAR_CATALOG } from "../src/game/spear-catalog.js";
import { HIDDEN_WEAPON_CATALOG } from "../src/game/hidden-weapon-catalog.js";
import { buildDaoGeometry } from "../src/game/dao-geometry.js";
import { buildStaffGeometry } from "../src/game/staff-geometry.js";
import { buildSpearGeometry } from "../src/game/spear-geometry.js";
import { buildHiddenWeaponGeometry } from "../src/game/hidden-weapon-geometry.js";
import { HIDDEN_VOLLEY_TIERS, sampleHiddenVolley } from "../src/game/hidden-volley-rules.js";

const catalogs = [DAO_CATALOG, STAFF_CATALOG, SPEAR_CATALOG, HIDDEN_WEAPON_CATALOG];
test("다른 무기 카탈로그 수량·순수 명사 이름", () => {
  assert.deepEqual(catalogs.map((c) => c.length), [24, 20, 18, 12]);
  for (const c of catalogs) for (const w of c) {
    assert.ok(w.name && !/(한 개|한 병|한 자루|한 필|한 봉지|한 알|×\d)/.test(w.name), w.name);
  }
  const ids = catalogs.flatMap((c) => c.map((w) => w.id));
  assert.equal(new Set(ids).size, ids.length);
});
test("도·봉·창·암기 기하 생성", () => {
  for (const w of DAO_CATALOG) assert.ok(buildDaoGeometry(w).hand.triangles > 0, w.id);
  for (const w of STAFF_CATALOG) assert.ok(buildStaffGeometry(w).hand.triangles > 0, w.id);
  for (const w of SPEAR_CATALOG) assert.ok(buildSpearGeometry(w).hand.triangles > 0, w.id);
  for (const w of HIDDEN_WEAPON_CATALOG) {
    const g = buildHiddenWeaponGeometry(w);
    assert.ok(g.triangles >= w.triBudget[0] && g.triangles <= w.triBudget[1], `${w.id} ${g.triangles}`);
  }
});
test("암기 경지별 개수·속도·퍼짐·잔상 단조 증가, 손 부착 아님", () => {
  const tiers = [1, 2, 3, 4].map((t) => HIDDEN_VOLLEY_TIERS[t]);
  for (const k of ["count", "speed", "spread", "arc", "trail"]) {
    for (let i = 1; i < 4; i++) assert.ok(tiers[i][k] > tiers[i - 1][k], k);
  }
  assert.deepEqual(tiers.map((t) => sampleHiddenVolley(t.tier, 0.2).length), [3, 6, 12, 24]);
  assert.deepEqual(sampleHiddenVolley(4, 0.2), sampleHiddenVolley(4, 0.2));
  const hero = readFileSync(new URL("../src/game/hero-weapons.js", import.meta.url), "utf8");
  assert.match(hero, /HIDDEN_WEAPON_BY_ID\[kind\]/);
  assert.doesNotMatch(hero, /\.\.\.Object\.fromEntries\(HIDDEN_WEAPON_CATALOG/);
  const anim = readFileSync(new URL("../src/game/anim-test.js", import.meta.url), "utf8");
  assert.match(anim, /sampleHiddenVolley\(vfxTier/);
});
