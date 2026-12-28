// 도시 대로·빈 터 생활 장식 계획 검증 (2026-12-29 Phase 2 · Unit 5).
// src/game/city-dress.js는 THREE 없이 순수 계산만 하므로 노드에서 바로 검증한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cityDressPlan, isCityDressLayout } from "../src/game/city-dress.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts = data.layouts;
const cities = layouts.filter((l: any) => isCityDressLayout(l));
const allItems = (p: any) => [...p.trees, ...p.bamboo, ...p.lanterns, ...p.pennants,
  ...p.planters, ...p.shrubs, ...p.barrels, ...p.blossoms];

test("도시 장식: 도시 11곳에만 적용되고 문파·마을 레이아웃은 건드리지 않는다", () => {
  assert.equal(cities.length, 11);
  for (const id of ["hangzhou", "luoyang", "kaifeng", "xian", "suzhou", "chengdu",
    "yangzhou", "nanjing", "wuhan", "chongqing", "jinan"])
    assert.ok(cities.some((c: any) => c.id === id), `${id}은 도시로 판정돼야 한다`);
  for (const l of layouts) {
    if (["inn_village", "shaolin", "wudang", "gaebang", "surochae", "magyo_hq"].includes(l.id)) {
      assert.equal(isCityDressLayout(l), false, `${l.id}은 도시 장식 대상이 아니다`);
      assert.equal(cityDressPlan(l, l.id), null);
    }
  }
});

test("도시 장식: 결정적이고 도로 표면·건물 발자국·travelPoint 여유를 침범하지 않는다", () => {
  for (const l of cities) {
    const p = cityDressPlan(l, l.id);
    assert.ok(p, `${l.id} 계획`);
    assert.deepEqual(cityDressPlan(l, l.id), p, `${l.id} 같은 시드는 같은 배치`);
    const items = allItems(p);
    assert.ok(items.length > 120, `${l.id} 장식 수 ${items.length}`);
    for (const o of items) {
      assert.ok(o.x > l.bounds.minX && o.x < l.bounds.maxX &&
        o.z > l.bounds.minZ && o.z < l.bounds.maxZ, `${l.id} 경계 안`);
      for (const r of l.roads) {
        const on = Math.abs(o.x - r.x) < r.w / 2 && Math.abs(o.z - r.z) < r.d / 2;
        assert.equal(on, false, `${l.id} 도로 표면에 소품 (${o.x.toFixed(1)},${o.z.toFixed(1)})`);
      }
      for (const e of l.elements) {
        if (e.kind !== "hall" && e.kind !== "inn_building" && e.kind !== "den_building") continue;
        const rot = Math.abs(Math.sin(e.rotationY || 0)) > 0.5;
        const w = rot ? (e.d || 6) : (e.w || 8), d = rot ? (e.w || 8) : (e.d || 6);
        const inside = Math.abs(o.x - e.x) < w / 2 && Math.abs(o.z - e.z) < d / 2;
        assert.equal(inside, false, `${l.id} 건물 안에 소품 (${o.x.toFixed(1)},${o.z.toFixed(1)})`);
      }
      const tp = l.travelPoint;
      assert.ok(Math.hypot(o.x - tp.x, o.z - tp.z) >= 9, `${l.id} travelPoint 9m 여유`);
    }
  }
});
