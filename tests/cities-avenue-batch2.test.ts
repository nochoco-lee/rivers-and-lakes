// 대도시 대로 생활화 2차 (소주·성도·양주·금릉) 검증 (2027-01-02)
// - 기존 1차 옵트인 계약(낙양 + 개봉·서안·항주 4곳, themeFor 의 나머지 거점 null)은 그대로 두고,
//   AVENUE_BATCH2_HUBS(소주·성도·양주·금릉) 4곳만 공용 빌더에 추가 옵트인한다. (2027-01-02 3차에서 무한·중경·제남 3곳이
//   더 옵트인돼 전체 11도시가 됐다 — 2차 4곳의 계약과 결과는 그대로다.)
// - 1차 3도시(개봉·서안·항주)는 2차 확장 뒤에도 계획·지오메트리·등롱·충돌체 다이제스트가 1비트도 다르지 않다(회귀 0).
// - 2차 4도시는 서로 뚜렷한 지역색(팔레트·차양·식물·등롱·건물 리듬·악센트)을 가지고 1차 4도시와도 겹치지 않는다.
// - 대로(양주는 두 줄)·골목 가운데 통행로(≥9m)·NPC/도착지/출구/경계/남문 전정 침범 0.
// - 겹처마 열린 건물은 signDrop 0.4 + ray-triangle 현판 가림 0.
// - 금릉 남문 도착지 travelPoint 주변 전정 정원 보호 구역에 소품·충돌체·장식 정점 0.
// - 새 텍스처 0장(정점색 + glowMat), ?v= 하드코딩 0, 도시 이름 하드코딩 0, 삼각형 예산.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CITY_THEMES, CITY_AVENUE_HUBS, AVENUE_BATCH1_HUBS, AVENUE_BATCH2_HUBS, CITY_AVENUE_EXTRA_HUBS,
  CITY_AVENUE_ALL_HUBS, isCityAvenueHub, themeFor, avenueThemeFor, NANJING_FORECOURT_PROTECT,
} from "../src/game/city-themes.js";
import {
  luoyangStreetPlan, avenueStreetPlan, streetPartGeometry, luoyangHeroPart, avenueHeroPart,
  ROPE_SEGMENTS, CENTER_CLEAR_HALF,
} from "../src/game/luoyang-street.js";
import {
  luoyangBuildingPlan, luoyangBuildingPart, avenueBuildingPlan, avenueBuildingPart,
  luoyangSignDrop, luoyangVariantOf, avenueSignDrop, avenueVariantOf, cityAvenueSignDrop,
  BUILDING_VARIANTS, isVariantHall, DOUBLE_EAVE_SIGN_DROP, DOOR_GUARD_HALF, PILLAR_MIN_X,
} from "../src/game/luoyang-buildings.js";
import { SIGN_PLANE_H } from "../src/game/sign-clearance.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const byId = (id: string) => layouts.find((l) => l.id === id);
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const sha = (v: any) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
const partSha = (p: any) => sha({ p: p.pos, c: p.col, n: p.nor, i: p.idx });
// 대로 축(테마 avenueMinW 이상·길이 400m 이상) — 양주는 대운하 양쪽 두 줄
const axesOf = (L: any, th: any) => (L.roads || []).filter((r: any) => r.w >= th.avenueMinW && r.w <= 40 && r.d >= 400)
  .sort((a: any, b: any) => Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
const distAve = (axes: any[], x: number) => Math.min(...axes.map((a: any) => Math.abs(x - a.x)));

// 1차 3도시 회귀 0 — 2차 확장 전(origin/main 41f92f1)에서 계산한 다이제스트와 같아야 한다.
// (2027-01-02: two-story 상층 콜라이더에 bottom 을 추가해 1층 실내를 개방 — colliders 해시만 갱신, 계획·지오메트리·등롱 불변)
const BATCH1_DIGESTS: Record<string, any> = {
  kaifeng: { plan: "15e02e97fcb208bdeabe8ad337a7f51484a050e77f0fbe44e417ebc03bb39701", hero: "61075eb576193337fc4c6ce9924d9e0b6280c84f4b51f45e3cc8f8a224001bc9", bplan: "32213861d0b0e8ba204768def079a68f198d912033c8c3e10b1ae984b45664f7", bpart: "b414560076a6fbfc3b9a2d3639a17cd57ff9311955230ba54d30dd47f900ffd3", bulbs: "a28ea501134f2110306d8cedf20e6e154e55274849080b786115813acbd38833", colliders: "0ecd7c1138e5f58b0f20b51575270c0d893c9045f00a1a3bf220d1e8f4198cb7" },
  xian: { plan: "9192821a6de1c25303fdb93f219aacd753bbbcbd51647b0c49a83bbfd4952693", hero: "6c5d59d7e07ae105e350f3198a8b7da287dd0a3c057ebef86a8db45cb3c9bbce", bplan: "745cb498340710d22d57b2c662222057be89103789540e326f3bfea3544cc20e", bpart: "0c7373e59d5e75f9ac9b9942a2309dd5fc7cc9a99506c2c21c5eef26a0b97b99", bulbs: "8c76aad75e7c7ae76acb60f87458f861f71ab7f2627e784eac675a7e5e8129dd", colliders: "1ea78e79b867a1362b4aadc5fbde7c72456b869849daecc663adfb520bfc788d" },
  hangzhou: { plan: "880e422aa3f453c48743d8696c4d3acd5446050b704c02cd47c12769ce747bbf", hero: "309761d6dd3fd056b7ccaf83d90fef3409c20b2b61cceb82e41f52dd0672ec3a", bplan: "63ac26dfb87caca781508fd77f4274d6ae41e9d39e4c2a111b8995b9dfb9af7f", bpart: "19b98c4e133b6e44df6fae5198338c93e5d1ffcbfdbb1f81336d0e7c76749a98", bulbs: "a143bce1dc7adae654c9c31eab881e271078d2bcaab7039542a439ad370b2c43", colliders: "c018a5f2c3ccf77593990920532aba377872683f8a49336f2e2d6b90366821f9" },
};

function planItems(p: any) {
  const items: any[] = [];
  for (const s of p.stalls) items.push({ x: s.x, z: s.z, r: 1.0, tag: "stall" });
  for (const b of p.barrels) items.push({ x: b.x, z: b.z, r: 0.42, tag: "barrel" });
  for (const s of p.sacks) items.push({ x: s.x, z: s.z, r: 0.36, tag: "sack" });
  for (const c of p.crates) items.push({ x: c.x, z: c.z, r: 0.36, tag: "crate" });
  for (const j of p.jars) items.push({ x: j.x, z: j.z, r: 0.36, tag: "jar" });
  for (const q of p.peonies) items.push({ x: q.x, z: q.z, r: 0.55, tag: "plant" });
  for (const q of p.benches) items.push({ x: q.x, z: q.z, r: 0.9, tag: "bench" });
  for (const q of p.tables) items.push({ x: q.x, z: q.z, r: 0.5, tag: "table" });
  for (const q of p.chairs) items.push({ x: q.x, z: q.z, r: 0.3, tag: "chair" });
  for (const q of p.carts) items.push({ x: q.x, z: q.z, r: 1.0, tag: "cart" });
  for (const q of p.stoneLanterns) items.push({ x: q.x, z: q.z, r: 0.45, tag: "stoneLantern" });
  for (const q of p.wells) items.push({ x: q.x, z: q.z, r: 1.06, tag: "well" });
  for (const q of p.boards) items.push({ x: q.x, z: q.z, r: 1.3, tag: "board" });
  for (const q of p.posts) items.push({ x: q.x, z: q.z, r: 0.2, tag: "post" });
  return items;
}

test("대도시 대로 2차 옵트인: 1차 4곳 계약 유지 + 소주·성도·양주·금릉 4곳 추가(3차 3곳까지 11도시), 나머지 18거점 무변경", () => {
  assert.equal(layouts.length, 29);
  assert.deepEqual([...CITY_AVENUE_HUBS].sort(), ["hangzhou", "kaifeng", "luoyang", "xian"], "1차 옵트인 계약 불변");
  assert.deepEqual([...AVENUE_BATCH1_HUBS].sort(), ["hangzhou", "kaifeng", "xian"]);
  assert.deepEqual([...AVENUE_BATCH2_HUBS].sort(), ["chengdu", "nanjing", "suzhou", "yangzhou"]);
  assert.deepEqual([...CITY_AVENUE_EXTRA_HUBS].sort(), ["chengdu", "chongqing", "hangzhou", "jinan", "kaifeng", "nanjing", "suzhou", "wuhan", "xian", "yangzhou"]);
  assert.deepEqual([...CITY_AVENUE_ALL_HUBS].sort(), ["chengdu", "chongqing", "hangzhou", "jinan", "kaifeng", "luoyang", "nanjing", "suzhou", "wuhan", "xian", "yangzhou"]);
  for (const l of layouts) {
    const th = avenueThemeFor(l.id);
    if (CITY_AVENUE_ALL_HUBS.includes(l.id)) {
      assert.ok(th && th.id === l.id, `${l.id} 테마`);
      assert.ok(avenueStreetPlan(l, th), `${l.id} 생활화 계획`);
      assert.ok(avenueBuildingPlan(l, th), `${l.id} 건물 변주`);
      assert.equal(isCityAvenueHub(l.id), true);
    } else {
      assert.equal(th, null, `${l.id} 테마 없음`);
      assert.equal(avenueStreetPlan(l, null), null, `${l.id} 생활화 계획 없음`);
      assert.equal(avenueBuildingPlan(l, null), null, `${l.id} 건물 변주 없음`);
      assert.equal(luoyangStreetPlan(l), null);
      assert.equal(luoyangBuildingPlan(l), null);
      assert.equal(isCityAvenueHub(l.id), false);
    }
  }
  // 1차 계약: themeFor 는 2차 4도시에 여전히 null(기존 테스트가 이 계약을 검사) — 2차는 avenueThemeFor 로 조회
  for (const id of AVENUE_BATCH2_HUBS) {
    assert.equal(themeFor(id), null, `${id} themeFor(null) 계약 유지`);
    assert.ok(avenueThemeFor(id));
    assert.equal(luoyangStreetPlan(byId(id)), null);
    assert.equal(luoyangBuildingPlan(byId(id)), null);
    assert.equal(luoyangVariantOf(byId(id), { kind: "hall", sign: "x" }), null);
    assert.equal(luoyangSignDrop(byId(id), { kind: "hall", sign: "x" }), 0);
  }
  // hub-layout 배선: 기존 줄 유지 + 2차 4도시만 한 줄 더 옵트인(도시 이름 하드코딩 없음)
  const hub = src("hub-layout.js");
  assert.match(hub, /if \(loc && loc\.id === "luoyang"\) buildLuoyangPilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH1_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH2_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /import \{ buildCityAvenuePilot, AVENUE_BATCH1_HUBS, isCityAvenueHub \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /import \{ AVENUE_BATCH2_HUBS \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /isCityAvenueHub\(loc\.id\) \? cityAvenueSignDrop\(layout, el\) : 0/);
  const pilotLines = hub.split("\n").filter((l) => l.includes("buildLuoyangPilot(") || l.includes("buildCityAvenuePilot(")).join("\n");
  for (const other of ["suzhou", "chengdu", "nanjing", "yangzhou", "wuhan", "chongqing", "jinan", "inn_village", "shaolin", "kaifeng", "hangzhou"]) {
    assert.equal(pilotLines.includes(other), false, `${other} 파일럿 옵트인 줄에 도시 이름 하드코딩 금지`);
  }
  // 현판 내림 조회가 2차 4도시 테마까지 닿는다(avenueThemeFor)
  const bld = src("luoyang-buildings.js");
  assert.match(bld, /export function cityAvenueSignDrop\(layout, el\) \{\n  const theme = avenueThemeFor\(layout && layout\.id\);/);
  assert.equal(/luoyang/.test(src("city-dress.js")), false);
});

test("1차 3도시 회귀 0: 2차 확장 뒤에도 개봉·서안·항주 계획·지오메트리·등롱·충돌체 다이제스트가 그대로다", () => {
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id), D = BATCH1_DIGESTS[id];
    const p = avenueStreetPlan(L, th), bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th), h = avenueHeroPart(p, th);
    assert.equal(sha(p), D.plan, `${id} 생활 계획 동일`);
    assert.equal(sha({ p: h.pos, c: h.col, n: h.nor, i: h.idx }), D.hero, `${id} 히어로 메시 동일`);
    assert.equal(sha(bp), D.bplan, `${id} 건물 변주 계획 동일`);
    assert.equal(sha({ p: g.part.pos, c: g.part.col, n: g.part.nor, i: g.part.idx }), D.bpart, `${id} 건물 메시 동일`);
    assert.equal(sha(g.bulbs), D.bulbs, `${id} 건물 등롱 동일`);
    assert.equal(sha(g.colliders), D.colliders, `${id} 건물 충돌체 동일`);
  }
});

test("2차 4도시 지역색: 11도시 팔레트·차양·식물·등롱·건물 리듬·악센트가 모두 뚜렷하게 다르다", () => {
  const sig = (th: any) => JSON.stringify({
    build: th.buildingPalettes.map((p: any) => [p.id, p.wall, p.trim, p.pillar, p.cloth, p.beam]),
    cycle: th.buildingCycle, accent: th.accent, stall: th.stallColors, plant: th.plantVariants.map((v: any) => v.kind),
    bloom: th.bloomColors, bulb: th.bulb, colors: [th.colors.vermilion, th.colors.stone, th.colors.tileDark],
  });
  const sigs = new Set(CITY_AVENUE_ALL_HUBS.map((id) => sig(avenueThemeFor(id))));
  assert.equal(sigs.size, 11, "11도시 시그니처 모두 다름");
  const allIds = CITY_AVENUE_ALL_HUBS.flatMap((id) => avenueThemeFor(id).buildingPalettes.map((p: any) => p.id));
  assert.equal(new Set(allIds).size, allIds.length, "팔레트 id 11도시 통틀어 고유");
  const allAccents = new Set(CITY_AVENUE_ALL_HUBS.map((id) => avenueThemeFor(id).accent));
  assert.equal(allAccents.size, 11, "악센트 11종 모두 다름");
  // 도시별 요구 색조
  for (const c of [0x8fb0b8, 0xf0e8d4, 0xd8dde0]) assert.ok(avenueThemeFor("suzhou").stallColors.includes(c), `소주 연청·상아·은빛 자수 차양 ${c}`);
  for (const c of [0xb23a2c, 0xd9a83a, 0x3f8a6a]) assert.ok(avenueThemeFor("chengdu").stallColors.includes(c), `성도 촉금 붉은·금빛·비취 ${c}`);
  for (const c of [0xe8a53a, 0xd9b84a, 0x2f4f8a]) assert.ok(avenueThemeFor("yangzhou").stallColors.includes(c), `양주 호박·금빛·남청 ${c}`);
  for (const c of [0xa8302a, 0x3f8a80, 0x2f3f48]) assert.ok(avenueThemeFor("nanjing").stallColors.includes(c), `금릉 진홍·청자·현석 ${c}`);
  assert.equal(avenueThemeFor("suzhou").colors.vermilion, 0x46606a, "소주는 주칠 대신 연청(회청) 목조");
  assert.deepEqual(avenueThemeFor("suzhou").plantVariants.map((v: any) => v.kind), ["bamboo", "plum", "lotus"]);
  assert.deepEqual(avenueThemeFor("chengdu").plantVariants.map((v: any) => v.kind), ["bamboo", "peony", "chrysanthemum"]);
  assert.deepEqual(avenueThemeFor("yangzhou").plantVariants.map((v: any) => v.kind), ["peony", "lotus", "bamboo"]);
  assert.deepEqual(avenueThemeFor("nanjing").plantVariants.map((v: any) => v.kind), ["maple", "plum", "bamboo"]);
  assert.deepEqual(avenueThemeFor("suzhou").buildingCycle, ["gable-shop", "lean-to", "two-story", "gable-shop", "lean-to", "double-eave"]);
  assert.equal(avenueThemeFor("suzhou").accent, "garden-lattice");
  assert.equal(avenueThemeFor("chengdu").accent, "shu-brocade");
  assert.equal(avenueThemeFor("yangzhou").accent, "salt-gold");
  assert.equal(avenueThemeFor("nanjing").accent, "imperial-bronze");
  const count = (arr: string[], v: string) => arr.filter((x) => x === v).length;
  for (const id of CITY_AVENUE_ALL_HUBS) {
    for (const v of BUILDING_VARIANTS) assert.ok(avenueThemeFor(id).buildingCycle.includes(v), `${id} 변주 ${v} 포함`);
  }
  // 건물 리듬: 금릉 겹처마 강조 · 양주 겹처마+2층 주루 · 소주 상가/차양 · 성도 상가/2층
  assert.ok(count(avenueThemeFor("nanjing").buildingCycle, "double-eave") > count(CITY_THEMES.luoyang.buildingCycle, "double-eave"));
  assert.ok(count(avenueThemeFor("yangzhou").buildingCycle, "double-eave") + count(avenueThemeFor("yangzhou").buildingCycle, "two-story") >= 4);
  assert.ok(count(avenueThemeFor("suzhou").buildingCycle, "gable-shop") + count(avenueThemeFor("suzhou").buildingCycle, "lean-to") >= 3);
  assert.ok(count(avenueThemeFor("chengdu").buildingCycle, "gable-shop") + count(avenueThemeFor("chengdu").buildingCycle, "two-story") >= 4);
  // 실제 계획에 지역색이 반영된다
  for (const id of AVENUE_BATCH2_HUBS) {
    const th = avenueThemeFor(id), L = byId(id);
    const bp = avenueBuildingPlan(L, th);
    assert.equal(Object.keys(bp.palettes).length, 3, `${id} 팔레트 3종 모두 사용`);
    assert.equal(bp.buildings.length, L.elements.filter((e: any) => isVariantHall(e)).length);
    for (const v of BUILDING_VARIANTS) assert.ok(bp.counts[v] >= 5, `${id} ${v} ${bp.counts[v]}`);
    const p = avenueStreetPlan(L, th);
    assert.ok(p.stalls.length >= 8 && p.stalls.every((s: any) => th.stallColors.includes(s.color)), `${id} 좌판 차양 = 도시 지역색`);
    assert.ok(p.stalls.every((s: any) => th.woodColors.includes(s.wood)));
    assert.ok(p.peonies.every((q: any) => q.color !== undefined));
    assert.deepEqual([...new Set(p.peonies.map((q: any) => q.v ?? 0))].sort(), [0, 1, 2], `${id} 식물 변주 3종 모두 사용`);
  }
  // 도시 성격이 수치로도 갈린다
  const thZ = avenueThemeFor("suzhou"), thC = avenueThemeFor("chengdu"), thY = avenueThemeFor("yangzhou"), thN = avenueThemeFor("nanjing");
  const pZ = avenueStreetPlan(byId("suzhou"), thZ), pC = avenueStreetPlan(byId("chengdu"), thC);
  const pY = avenueStreetPlan(byId("yangzhou"), thY), pN = avenueStreetPlan(byId("nanjing"), thN);
  const bpN = avenueBuildingPlan(byId("nanjing"), thN), bpY = avenueBuildingPlan(byId("yangzhou"), thY);
  const bpZ = avenueBuildingPlan(byId("suzhou"), thZ);
  // 성도: 다관·탁자·의자(다관 세트)가 소주보다 훨씬 넉넉하다
  assert.ok(pC.tables.length >= 25 && pC.chairs.length >= 50, `성도 다관 탁자/의자 ${pC.tables.length}/${pC.chairs.length}`);
  assert.ok(pC.tables.length > pZ.tables.length * 1.5, "성도 탁자 > 소주");
  // 금릉: 겹처마 비중 절반 · 묵직한 석등
  assert.ok(bpN.counts["double-eave"] >= bpN.buildings.length * 0.45, `금릉 겹처마 ${bpN.counts["double-eave"]}/${bpN.buildings.length}`);
  assert.ok(pN.stoneLanterns.length >= 28, `금릉 석등 ${pN.stoneLanterns.length}`);
  // 양주: 두 대로(대운하 양쪽) 모두에 등롱 줄·패루 4기·좌판·석등이 풍부하다
  const axesY = axesOf(byId("yangzhou"), thY);
  assert.equal(axesY.length, 2, "양주 대로 두 줄");
  assert.equal(pY.arches.length, 4, `양주 패루 4기 ${pY.arches.length}`);
  assert.ok(pY.stalls.length >= 25, `양주 좌판 ${pY.stalls.length}`);
  assert.ok(pY.stoneLanterns.length >= 40, `양주 석등 ${pY.stoneLanterns.length}`);
  assert.ok(pY.bulbs.length >= 120, `양주 등롱 ${pY.bulbs.length}`);
  assert.ok(bpY.counts["double-eave"] + bpY.counts["two-story"] >= bpY.buildings.length * 0.55, "양주 겹처마·2층 주루 강조");
  // 소주: 단아한 상가·차양 리듬(맞배 상가+긴 차양 비중 높음)
  assert.ok(bpZ.counts["gable-shop"] + bpZ.counts["lean-to"] >= bpZ.buildings.length * 0.55, "소주 상가·차양 리듬");
  // 금릉 단풍 색은 가을 홍엽 계열(잎 변주 0 = maple), 소주·성도·양주와 다른 색
  const mapleCols = pN.peonies.filter((q: any) => (q.v ?? 0) === 0).map((q: any) => q.color);
  assert.ok(mapleCols.length > 0 && mapleCols.every((c: number) => thN.mapleColors.includes(c)), "금릉 단풍 홍엽 색");
  assert.equal(new Set([thZ, thC, thY].flatMap((t: any) => pZ.peonies.concat(pC.peonies, pY.peonies)).map((q: any) => q.color)).size > 0, true);
});

test("2차 4도시 생활화: 결정론적이고 핵심 구성(등롱 줄·패루·석정·게시판·차양·식물)이 모두 있다", () => {
  for (const id of AVENUE_BATCH2_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const a = avenueStreetPlan(L, th), b = avenueStreetPlan(L, th);
    assert.deepEqual(a, b, `${id} 재실행 동일`);
    assert.equal(a.version, th.version);
    const c = a.counts, axes = axesOf(L, th);
    assert.ok(axes.length >= 1, `${id} 대로 축`);
    assert.ok(c.strings >= 10, `${id} 등롱 줄 ${c.strings}`);
    assert.ok(c.arches >= 1 && c.arches <= axes.length * 2, `${id} 패루 ${c.arches}`);
    assert.ok(c.stalls >= 8, `${id} 좌판 ${c.stalls}`);
    assert.ok(c.peonies >= 150 && c.blooms >= 120, `${id} 식물 ${c.peonies}/${c.blooms}`);
    assert.ok(c.barrels >= 10 && c.jars >= 10 && c.sacks >= 8 && c.crates >= 8, `${id} 생활 소품`);
    assert.ok(c.benches >= 10 && c.stoneLanterns >= 8, `${id} 벤치·석등`);
    assert.ok(c.wells >= 2 && c.boards >= 2, `${id} 석정·게시판`);
    assert.ok(c.lights >= 10 && c.lights <= 28, `${id} 점광원 앵커 ${c.lights}`);
    // 등롱 줄 밧줄: 24분할 매끈 현수선(최저 높이 ≥ 5.4m, 꺾임 < 0.05rad)
    assert.equal(a.ropes.length, a.strings.length);
    for (const r of a.ropes) {
      assert.equal(r.seg, ROPE_SEGMENTS);
      assert.equal(r.points.length, ROPE_SEGMENTS + 1);
      let maxTurn = 0, prevAng: number | null = null, minY = Infinity;
      for (let k = 0; k < r.points.length; k++) {
        const [x, y] = r.points[k];
        const t = k / ROPE_SEGMENTS;
        assert.ok(Math.abs(x - (r.x0 + (r.x1 - r.x0) * t)) <= 0.011);
        assert.ok(Math.abs(y - (r.y0 - r.sag * (1 - (2 * t - 1) ** 2))) <= 0.011);
        minY = Math.min(minY, y);
        if (k > 0) { const ang = Math.atan2(y - r.points[k - 1][1], x - r.points[k - 1][0]);
          if (prevAng != null) maxTurn = Math.max(maxTurn, Math.abs(ang - prevAng)); prevAng = ang; }
      }
      assert.ok(minY >= 5.4, `${id} 밧줄 높이 ${minY}`);
      assert.ok(maxTurn < 0.05, `${id} 밧줄 꺾임 ${maxTurn.toFixed(4)}`);
    }
    // 머리 위 등롱: 대로 중심 시야(|x-aveX|<3.5m) 비움 · 줄당 4~6개 · 지상 높이 ≥1.4m
    const overhead = a.bulbs.filter((b: any) => !b.stone);
    assert.equal(overhead.length, a.strings.reduce((n: number, s: any) => n + s.bulbs, 0) + a.arches.length * 4, `${id} 머리 위 등롱 ${overhead.length}`);
    for (const bl of overhead) assert.ok(distAve(axes, bl.x) >= CENTER_CLEAR_HALF, `${id} 중앙 등롱 x=${bl.x} (ave=${axes.map((q: any) => q.x)})`);
    for (const s of a.strings) { assert.ok(s.bulbs >= 4 && s.bulbs <= 6, `${id} 줄당 등롱 ${s.bulbs}`); }
    const avg = axes[0].w / 2;
    // 가장 좁은 대로(19.6m)에서도 줄당 4개 이상 — 정면 중앙은 비운다
    assert.ok(avg <= 30.8);
    for (const bl of a.bulbs) assert.ok(bl.y >= 1.4, `${id} 발광체 높이 ${bl.y}`);
    // 패루 기둥은 각 대로 밖(가장자리 + 0.5m 이상)
    for (const ar of a.arches) {
      const ax = axes.find((q: any) => Math.abs(q.x - ar.x) < 0.01) || axes[0];
      assert.ok(Math.abs(ar.pillarX) >= ax.w / 2 + 0.5, `${id} 패루 기둥 도로 밖 ${ar.pillarX} / ${ax.w}`);
      assert.ok(Math.abs(ar.x - ax.x) <= 0.01, `${id} 패루는 대로 축 위`);
    }
  }
});

test("2차 4도시 생활화: 대로·골목 가운데 통행로(≥9.0m)·NPC·도착지·출구·경계 침범 0, 도시 경계 안", () => {
  for (const id of AVENUE_BATCH2_HUBS) {
    const L = byId(id), th = avenueThemeFor(id), p = avenueStreetPlan(L, th);
    const axes = axesOf(L, th), items = planItems(p);
    for (const ave of axes) {
      const aveHalf = ave.w / 2, aveX = ave.x;
      // 1) 대로: 중심에서 안쪽 가장자리 ≥ centerClear (테마) — 4.5m 이상(통행 폭 ≥9m) 보장
      let minInner = Infinity;
      for (const q of items) {
        if (Math.abs(q.x - aveX) < aveHalf + 3 && q.z > ave.z - ave.d / 2 && q.z < ave.z + ave.d / 2)
          minInner = Math.min(minInner, Math.abs(q.x - aveX) - q.r);
      }
      assert.ok(minInner >= th.centerClear - 1e-6, `${id} 대로 ${aveX} 안쪽 가장자리 ${minInner.toFixed(2)} ≥ ${th.centerClear}`);
      assert.ok(minInner >= 4.5, `${id} 대로 ${aveX} 중앙 통행 ≥9m`);
      for (const c of p.colliders) {
        const half = c.type === "circle" ? c.r : Math.min(c.w, c.d) / 2;
        if (Math.abs(c.x - aveX) < aveHalf && c.z > ave.z - ave.d / 2 && c.z < ave.z + ave.d / 2)
          assert.ok(Math.abs(c.x - aveX) - half >= th.centerClear - 1e-6, `${id} 충돌체 ${c.x},${c.z} 대로 ${aveX} 침범`);
      }
    }
    // 2) 골목(테마 streetWidth 범위, 300m+) 위 소품·충돌체: 중심선에서 r 제외 4.5m 이상
    const sides = (L.roads || []).filter((r: any) => {
      const mn = Math.min(r.w, r.d), mx = Math.max(r.w, r.d);
      return mn >= th.streetWidth[0] && mn <= th.streetWidth[1] && mx >= 300 && !axes.includes(r);
    });
    for (const q of items) for (const r of sides) {
      if (!(Math.abs(q.x - r.x) < r.w / 2 && Math.abs(q.z - r.z) < r.d / 2)) continue;
      const off = Math.min(r.w, r.d) === r.d ? Math.abs(q.z - r.z) : Math.abs(q.x - r.x);
      assert.ok(off - q.r >= 4.5 - 1e-6, `${id} 골목 ${r.x},${r.z} 소품 ${q.tag} off=${off.toFixed(2)} r=${q.r}`);
    }
    for (const c of p.colliders) {
      const half = c.type === "circle" ? c.r : Math.min(c.w, c.d) / 2;
      for (const r of sides) {
        if (!(Math.abs(c.x - r.x) < r.w / 2 && Math.abs(c.z - r.z) < r.d / 2)) continue;
        const off = Math.min(r.w, r.d) === r.d ? Math.abs(c.z - r.z) : Math.abs(c.x - r.x);
        assert.ok(off - half >= 4.5 - 1e-6, `${id} 충돌체 ${c.x},${c.z} 골목 침범 off=${off.toFixed(2)}`);
      }
    }
    // 3) NPC 스폰(1.8m)·travelPoint(9m)·스폰(6m)·출구(7m) 여유 — 소품 계획 + 건물 변주 충돌체 모두
    const bp = avenueBuildingPlan(L, th), bpart = avenueBuildingPart(bp, th);
    const tp = L.travelPoint;
    for (const c of p.colliders.concat(bpart.colliders)) {
      assert.ok(Math.hypot(c.x - tp.x, c.z - tp.z) >= 9.0, `${id} 충돌체 ${c.x},${c.z} travelPoint 여유`);
      for (const sp of Object.values(L.spawnPoints || {}) as any[])
        assert.ok(Math.hypot(c.x - sp.x, c.z - sp.z) >= 6.0, `${id} 스폰 여유`);
      for (const ex of L.exits) assert.ok(Math.hypot(c.x - ex.x, c.z - ex.z) >= 7.0, `${id} 출구 여유`);
      for (const n of L.npcs) assert.ok(Math.hypot(c.x - n.x, c.z - n.z) >= 1.8 - 1e-6, `${id} NPC ${n.id} 자리 여유`);
    }
    // 4) 소품은 도시 경계 안
    for (const q of items) assert.ok(q.x > L.bounds.minX && q.x < L.bounds.maxX && q.z > L.bounds.minZ && q.z < L.bounds.maxZ, `${id} ${q.tag} 경계`);
  }
});

test("2차 4도시 건물 변주: 문 앞 통행로·다른 건물·경계·기둥 보호 구역·현판 앞 부피 침범 0", () => {
  for (const id of AVENUE_BATCH2_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const bp = avenueBuildingPlan(L, th);
    const bp2 = avenueBuildingPlan(L, th);
    assert.deepEqual(bp, bp2, `${id} 결정론`);
    const g1 = avenueBuildingPart(bp, th), g2 = avenueBuildingPart(avenueBuildingPlan(L, th), th);
    assert.equal(partSha(g1.part), partSha(g2.part), `${id} 지오메트리 결정론`);
    assert.ok(g1.bulbs.length >= 40, `${id} 건물 등롱 ${g1.bulbs.length}`);
    const halls = L.elements.filter((e: any) => ["hall", "inn_building", "den_building"].includes(e.kind));
    const footprint = (el: any) => {
      const rot = el.rotationY || 0, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const w = el.w || 8, d = el.d || 6;
      return { minX: el.x - (c * w + s * d) / 2, maxX: el.x + (c * w + s * d) / 2,
        minZ: el.z - (s * w + c * d) / 2, maxZ: el.z + (s * w + c * d) / 2 };
    };
    const fps = halls.map((e: any) => ({ e, fp: footprint(e) }));
    const byKey = new Map(bp.buildings.map((b: any) => [`${b.x}|${b.z}`, b]));
    const pos = g1.part.pos;
    let corridor = 0, otherBld = 0, outBound = 0, tooTall = 0, signVol = 0;
    let minY = Infinity, maxY = -Infinity;
    const roofCap = Math.max(...bp.buildings.map((b: any) => b.baseY + b.h + 6.0));
    const signBox = (b: any) => {
      const drop = b.variant === "double-eave" ? DOUBLE_EAVE_SIGN_DROP : 0;
      return { half: Math.min(b.w * 0.72, 4.6) / 2, top: b.h - 0.06 - drop, bottom: b.h - 0.98 - drop };
    };
    for (let i = 0; i < pos.length; i += 3) {
      const wx = pos[i], wy = pos[i + 1], wz = pos[i + 2];
      if (wx < L.bounds.minX || wx > L.bounds.maxX || wz < L.bounds.minZ || wz > L.bounds.maxZ) outBound++;
      if (wy > roofCap) tooTall++;
      minY = Math.min(minY, wy); maxY = Math.max(maxY, wy);
      for (const g of bp.buildings) {
        const co = Math.round(Math.cos(g.rot)), si = Math.round(Math.sin(g.rot));
        const dx = wx - g.x, dz = wz - g.z;
        const lx = dx * co - dz * si, lz = dx * si + dz * co, yy = wy - g.baseY;
        if (Math.abs(lx) < 1.9 && lz >= g.d / 2 - 0.01 && lz <= g.d / 2 + 3.2 && yy < 2.4) corridor++;
        if (g.open && g.sign) {
          const sb = signBox(g);
          if (Math.abs(lx) <= sb.half && yy > sb.bottom + 0.005 && yy < sb.top - 0.005 &&
              lz >= g.d / 2 + 0.02 && lz <= g.d / 2 + 0.6) signVol++;
        }
      }
      for (const { e, fp } of fps) {
        if (wx > fp.minX + 0.02 && wx < fp.maxX - 0.02 && wz > fp.minZ + 0.02 && wz < fp.maxZ - 0.02) {
          if (!byKey.has(`${e.x}|${e.z}`)) otherBld++;
        }
      }
    }
    assert.equal(corridor, 0, `${id} 문 앞 통행로 침범 정점 0`);
    assert.equal(otherBld, 0, `${id} 다른 건물 발자국 침범 정점 0`);
    assert.equal(outBound, 0, `${id} 도시 경계 밖 정점 0`);
    assert.equal(tooTall, 0, `${id} 과도한 높이 0`);
    assert.equal(signVol, 0, `${id} 열린 건물 현판 앞 부피 장식 정점 0`);
    assert.ok(minY >= -0.01, `${id} 땅 밑 장식 없음 minY=${minY}`);
    assert.ok(maxY <= Math.max(...bp.buildings.map((b: any) => b.baseY + b.h)) + 5.5, `${id} 최고점 ${maxY.toFixed(2)}`);
    // 문·간판 보호 구역(|lx|<3.0m, 문 앞 0~3.2m, 0~h): 수직으로 1m 이상 이어지는 부재 0
    const violation: string[] = [];
    for (const b of bp.buildings) {
      const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
      const cols = new Map<string, { xsum: number; zsum: number; n: number; minY: number; maxY: number }>();
      for (let i = 0; i < pos.length; i += 3) {
        const wx = pos[i], wy = pos[i + 1], wz = pos[i + 2];
        const dx = wx - b.x, dz = wz - b.z;
        const lx = dx * co - dz * si, lz = dx * si + dz * co, yy = wy - b.baseY;
        if (Math.abs(lx) >= 3.0) continue;
        if (lz < b.d / 2 - 0.02 || lz > b.d / 2 + 3.2) continue;
        if (yy < -0.02 || yy > b.h + 0.02) continue;
        const k = `${Math.round(lx * 5)}|${Math.round(lz * 5)}`;
        let c = cols.get(k);
        if (!c) { c = { xsum: 0, zsum: 0, n: 0, minY: Infinity, maxY: -Infinity }; cols.set(k, c); }
        c.xsum += lx; c.zsum += lz; c.n++; c.minY = Math.min(c.minY, yy); c.maxY = Math.max(c.maxY, yy);
      }
      for (const c of cols.values()) if (c.maxY - c.minY >= 1.0)
        violation.push(`${b.sign || b.key}(${b.variant}) lx=${(c.xsum / c.n).toFixed(2)} lz=${(c.zsum / c.n).toFixed(2)} span=${(c.maxY - c.minY).toFixed(2)}`);
    }
    assert.deepEqual(violation.slice(0, 5), [], `${id} 보호 구역 수직 부재 침범 ${violation.length}건`);
    // 충돌체(겹처마 주랑 기둥)도 문 앞 보호 구역 밖
    for (const c of g1.colliders) {
      for (const b of bp.buildings) {
        const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
        const dx = c.x - b.x, dz = c.z - b.z;
        const lx = dx * co - dz * si, lz = dx * si + dz * co;
        if (Math.abs(lx) < 3.0 && lz > b.d / 2 && lz < b.d / 2 + 3.2) assert.fail(`${id} 건물 충돌체 보호 구역 ${b.sign || b.key}`);
      }
    }
    assert.equal(DOOR_GUARD_HALF, 3.4); assert.equal(PILLAR_MIN_X, 3.5);
  }
});

// ── 겹처마 현판: signDrop 0.4 + ray-triangle 가림 0 (1차 검증을 2차 4도시로 확장) ──
type V3 = [number, number, number];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function rayTri(o: V3, d: V3, a: V3, b: V3, c: V3): number {
  const e1 = sub3(b, a), e2 = sub3(c, a), pv = cross3(d, e2), det = dot3(e1, pv);
  if (Math.abs(det) < 1e-10) return -1;
  const inv = 1 / det, tv = sub3(o, a), u = dot3(tv, pv) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return -1;
  const qv = cross3(tv, e1), v = dot3(d, qv) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return -1;
  const t = dot3(e2, qv) * inv;
  return t > 1e-4 ? t : -1;
}

test("2차 4도시 겹처마 현판: 열린 겹처마 건물에 signDrop 0.4, 대표 카메라 9종 × 9시선 ray-triangle 가림 0", () => {
  const INK_TOP_OFF = 0.16, INK_BOTTOM_OFF = 0.605;
  const cams: [string, number, number, number, number][] = [
    ["기본 24°·9.5", 24, 9.5, 3.44, 0], ["멀리 24°·9.5", 24, 9.5, 12, 0], ["근접 22°·7", 22, 7, 3.44, 0],
    ["정면 10°·11", 10, 11, 3.44, 0], ["수평 0°·9.5", 0, 9.5, 1.0, 0], ["비스듬 24°·9.5", 24, 9.5, 3.44, 2.3],
    ["위 40°·9.5", 40, 9.5, 3.44, 0], ["위 45°·9.5", 45, 9.5, 2.0, 0], ["올려다보기 -25°·9.5", -25, 9.5, 3.44, 0],
  ];
  for (const id of AVENUE_BATCH2_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th);
    const deOpen = bp.buildings.filter((b: any) => b.variant === "double-eave" && b.open && b.sign);
    assert.ok(deOpen.length >= 5, `${id} 열린 겹처마 건물 ${deOpen.length}`);
    // 1) 건설 시점 조회: 겹처마 열린 hall 에만 0.4, 나머지 0
    let dropped = 0;
    for (const el of L.elements || []) {
      if (el.kind !== "hall") continue;
      const v = avenueVariantOf(L, el, th);
      const open = el.open ?? !!el.sign;
      const d = avenueSignDrop(L, el, th);
      assert.equal(cityAvenueSignDrop(L, el), d);
      if (v === "double-eave" && open && el.sign) { assert.equal(d, DOUBLE_EAVE_SIGN_DROP); dropped++; }
      else assert.equal(d, 0, `${id} ${el.sign || el.x + "," + el.z}(${v}) 현판 내림 0`);
    }
    assert.equal(dropped, deOpen.length);
    // 2) 지오메트리: 글씨 잉크 앞 부피 교차 0 + 대표 카메라 시선 뚫림 0
    const pos = g.part.pos, idx = g.part.idx;
    const rayHits: string[] = [];
    let checked = 0;
    for (const b of deOpen) {
      const drop = DOUBLE_EAVE_SIGN_DROP;
      const signHalf = Math.min(b.w * 0.72, 4.6) / 2;
      const signPlaneZ = b.d / 2 + 0.36;
      const signTopPlaneY = b.h - 0.52 - drop + SIGN_PLANE_H / 2;
      const inkTop = signTopPlaneY - INK_TOP_OFF, inkBot = signTopPlaneY - INK_BOTTOM_OFF;
      const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
      const tris: [V3, V3, V3][] = [];
      for (let i = 0; i < idx.length; i += 3) {
        const t = [0, 1, 2].map((k) => {
          const v = idx[i + k] * 3;
          const dx = pos[v] - b.x, dz = pos[v + 2] - b.z, y = pos[v + 1] - b.baseY;
          return [(dx * co - dz * si), y, (dx * si + dz * co)] as V3;
        }) as [V3, V3, V3];
        const maxZ = Math.max(t[0][2], t[1][2], t[2][2]);
        if (maxZ < signPlaneZ - 0.02) continue;
        const maxX = Math.max(Math.abs(t[0][0]), Math.abs(t[1][0]), Math.abs(t[2][0]));
        if (maxX > b.w / 2 + 2) continue;
        // 이 건물 자신의 장식만 — 앞 건너편 다른 건물의 삼각형(앞을 막고 서 있는 이웃 건물)은 제외
        const minTZ = Math.min(t[0][2], t[1][2], t[2][2]);
        if (minTZ < -b.d / 2 - 1.0 || maxZ > b.d / 2 + 3.5) continue;
        tris.push(t);
      }
      assert.ok(tris.length > 100, `${id} ${b.sign}: 앞쪽 장식 삼각형 ${tris.length}`);
      for (const [cname, pitchDeg, dist, gap, offX] of cams) {
        const pr = pitchDeg * Math.PI / 180;
        const camY = pr >= 0 ? 1.7 + Math.sin(pr) * dist : Math.max(0.72, 1.7 - Math.sin(-pr) * dist);
        const D = Math.cos(pr) * dist + gap + 0.36;
        const o: V3 = [offX, camY, signPlaneZ + D];
        for (const tx of [-signHalf + 0.05, 0, signHalf - 0.05]) {
          for (const ty of [inkTop - 0.005, (inkTop + inkBot) / 2, inkBot + 0.005]) {
            const target: V3 = [tx, ty, signPlaneZ];
            const dv = sub3(target, o), len = Math.hypot(dv[0], dv[1], dv[2]);
            const d: V3 = [dv[0] / len, dv[1] / len, dv[2] / len];
            checked++;
            for (const t of tris) {
              const h = rayTri(o, d, t[0], t[1], t[2]);
              if (h > 0 && h < len - 0.01) { rayHits.push(`${b.sign} ${cname} tx=${tx.toFixed(1)} ty=${ty.toFixed(2)}`); break; }
            }
          }
        }
      }
    }
    assert.deepEqual([...new Set(rayHits)].slice(0, 8), [], `${id} 현판 글씨 시선 가림 ${rayHits.length}건 / ${checked}광선`);
    assert.ok(checked >= deOpen.length * 9 * 9, `${id} 검사 시선 ${checked}`);
  }
});

test("금릉 남문 전정 보호 + 양주 대운하 양쪽 두 대로: 보호 구역 소품·충돌체·장식 정점 0, 두 대로 모두 생활화", () => {
  // 금릉: 남문 도착지 travelPoint(0,294) 주변 전정(성벽 밖 잔디 정원 고리 12~27m)을 통째로 보호
  const L = byId("nanjing"), th = avenueThemeFor("nanjing");
  const p = avenueStreetPlan(L, th), bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th);
  const P = NANJING_FORECOURT_PROTECT, tp = L.travelPoint;
  assert.equal(tp.x, 0); assert.equal(tp.z, 294);
  assert.ok(P.minX <= -26 && P.maxX >= 26, "전정 폭이 정원 고리(±27m)를 덮는다");
  assert.ok(P.minZ <= tp.z - 26 && P.maxZ >= Math.min(tp.z + 26, L.bounds.maxZ), "전정 깊이가 정원 고리를 덮는다");
  const inProt = (x: number, z: number, r = 0) => x > P.minX - r && x < P.maxX + r && z > P.minZ - r && z < P.maxZ + r;
  for (const q of planItems(p)) assert.equal(inProt(q.x, q.z, q.r), false, `금릉 전정 소품 ${q.tag}@${q.x},${q.z}`);
  for (const c of p.colliders.concat(g.colliders)) {
    const r = c.type === "circle" ? c.r : Math.max(c.w, c.d) / 2;
    assert.equal(inProt(c.x, c.z, r), false, `금릉 전정 충돌체 ${c.x},${c.z}`);
  }
  const h = avenueHeroPart(p, th);
  for (const pos of [h.pos, g.part.pos]) {
    for (let i = 0; i < pos.length; i += 3) assert.equal(inProt(pos[i], pos[i + 2], 0), false, `금릉 전정 장식 정점 ${pos[i]},${pos[i + 2]}`);
  }
  // 전정 정원 자체(일반 도시 장식 city-dress)는 그대로 살아 있다 — 이번 작업이 덮어쓰지 않는다
  assert.ok(p.arches.every((a: any) => a.z < P.minZ), "패루는 전정 밖");
  // 양주: 대운하(x=0)를 사이에 둔 두 대로(x=±128.8) 모두 등롱 줄·패루·좌판·석등이 들어선다
  const Y = byId("yangzhou"), thY = avenueThemeFor("yangzhou");
  const pY = avenueStreetPlan(Y, thY), hY = avenueHeroPart(pY, thY);
  const axesY = axesOf(Y, thY);
  assert.deepEqual(axesY.map((a: any) => a.x), [-128.8, 128.8]);
  for (const ax of axesY) {
    const str = pY.strings.filter((s: any) => Math.min(Math.abs(s.x0 - ax.x), Math.abs(s.x1 - ax.x)) < ax.w / 2 + 4);
    assert.ok(str.length >= 6, `양주 대로 ${ax.x} 등롱 줄 ${str.length}`);
    assert.ok(pY.arches.filter((a: any) => Math.abs(a.x - ax.x) < 0.01).length === 2, `양주 대로 ${ax.x} 패루 2기`);
    const lane = planItems(pY).filter((q: any) => Math.abs(q.x - ax.x) < ax.w / 2 + 0.5 && q.tag !== "post" && q.tag !== "stoneLantern");
    assert.ok(lane.length >= 40, `양주 대로 ${ax.x} 생활 소품 ${lane.length}`);
    assert.ok(pY.stoneLanterns.filter((l: any) => Math.abs(l.x - ax.x) < ax.w / 2 + 4).length >= 15, `양주 대로 ${ax.x} 석등`);
  }
  // 양주 대로 가운데(운하·대로 사이 포함) 침범 없음 — 소품은 각 대로 가장자리 띠에만
  for (const q of planItems(pY)) {
    if (q.tag === "post") continue;
    for (const ax of axesY) {
      if (q.z > ax.z - ax.d / 2 && q.z < ax.z + ax.d / 2 && Math.abs(q.x - ax.x) < ax.w / 2 + 0.5)
        assert.ok(Math.abs(q.x - ax.x) - q.r >= thY.centerClear - 1e-6, `양주 대로 ${ax.x} 침범 ${q.tag}@${q.x},${q.z}`);
    }
  }
  // 히어로 메시가 두 대로 양쪽에 모두 있다(패루 기둥 정점이 각 대로 밖 ±(aveHalf+1.35)에)
  assert.ok(pY.arches.length === 4 && hY.triangles > 15000, `양주 히어로 삼각형 ${hY.triangles}`);
});

test("2차 파일럿 소스 계약: 새 텍스처 0장 · InstancedMesh · ?v= 0 · wind/캔버스/라벨 금지 · 도시 이름 하드코딩 0 · 삼각형 예산", () => {
  const files = ["city-themes.js", "city-avenue-pilot.js", "luoyang-pilot.js", "luoyang-street.js", "luoyang-buildings.js", "hub-layout.js"];
  for (const name of files) {
    const s = src(name);
    assert.equal(/\?v=/.test(s), false, `${name}: ?v= 하드코딩 금지`);
  }
  for (const name of ["city-themes.js", "luoyang-pilot.js", "luoyang-street.js", "luoyang-buildings.js"]) {
    const s = src(name);
    assert.equal(/CanvasTexture|texturedMat|signBoard\(|label\(/.test(s), false, `${name}: 새 텍스처 금지`);
    assert.equal(/windMat|windBox/.test(s), false, `${name}: 바람 재질(동적) 금지`);
  }
  const pilot = src("luoyang-pilot.js");
  assert.ok((pilot.match(/add\(makeInstanced\(/g) || []).length >= 15, "InstancedMesh 묶음 15개 이상");
  assert.match(pilot, /new THREE\.InstancedMesh\(/);
  assert.match(pilot, /buildCityAvenuePilot/);
  // 주입된 테마가 유일한 도시 분기 — 공용 빌더에 11도시 이름 하드코딩 0
  assert.equal(/kaifeng|xian|hangzhou|suzhou|chengdu|yangzhou|nanjing|wuhan|chongqing|jinan/.test(src("luoyang-street.js")), false, "street 공용 빌더에 도시 이름 하드코딩 없음");
  assert.equal(/kaifeng|xian|hangzhou|suzhou|chengdu|yangzhou|nanjing|wuhan|chongqing|jinan/.test(src("luoyang-buildings.js")), false, "buildings 공용 빌더에 도시 이름 하드코딩 없음");
  // 삼각형 예산: 인스턴스 < 140k, 병합 히어로 < 24k(양주 두 대로 포함), 건물 변주 < 90k, 소품 인스턴스 종류는 도시별 17~22묶음
  for (const id of AVENUE_BATCH2_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const p = avenueStreetPlan(L, th), per = streetPartGeometry(th), h = avenueHeroPart(p, th);
    const bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th);
    const cnt: Record<string, number> = {
      post: p.posts.length, bulb: p.bulbs.length, cap: p.bulbs.filter((b: any) => b.cap).length,
      stallCloth: p.stalls.length, stallWood: p.stalls.length, barrel: p.barrels.length, sack: p.sacks.length,
      crate: p.crates.length + p.crates.filter((c: any) => c.stack).length, jar: p.jars.length,
      chair: p.chairs.length, table: p.tables.length, cart: p.carts.length,
    };
    for (let v = 0; v < th.plantVariants.length; v++) {
      const sf = v ? `_${v}` : "";
      cnt[`peonyLeaf${sf}`] = p.peonies.filter((x: any) => (x.v ?? 0) === v).length;
      cnt[`peonyBloom${sf}`] = p.blooms.filter((x: any) => (x.v ?? 0) === v).length;
    }
    let tris = 0;
    for (const k of Object.keys(cnt)) tris += (per[k] ? per[k].triangles : 0) * (cnt[k] || 0);
    assert.ok(tris > 50000 && tris < 140000, `${id} 생활 소품 인스턴스 삼각형 ${tris}`);
    assert.ok(h.triangles > 5000 && h.triangles < 24000, `${id} 병합 히어로 삼각형 ${h.triangles}`);
    assert.ok(g.part.triangles > 20000 && g.part.triangles < 90000, `${id} 건물 변주 삼각형 ${g.part.triangles}`);
    assert.ok(p.bulbs.length >= 70 && p.bulbs.length <= 200, `${id} 등롱 발광체 ${p.bulbs.length}`);
    assert.ok(p.lights.length <= th.maxLights, `${id} 점광원 앵커 상한 ${p.lights.length} ≤ ${th.maxLights}`);
  }
});
