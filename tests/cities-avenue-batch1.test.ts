// 대도시 대로 생활화 1차 (개봉·서안·항주) 검증 (2027-01-01)
// - 낙양(파일럿) + 개봉·서안·항주 4곳만 옵트인, 나머지 25거점은 계획·변주 없음(city-dress 무변경).
// - 낙양은 공용 빌더로 바꾼 뒤에도 레거시 다이제스트(계획·지오메트리·현판 내림)와 1비트도 다르지 않다.
// - 3도시는 서로 뚜렷한 지역색(팔레트·차양·식물·등롱·건물 리듬)을 가진다.
// - 대로·골목 가운데 통행로(≥9m)·NPC/도착지/출구/건물 문 앞·현판 보호 구역 침범 0.
// - 겹처마 열린 건물은 signDrop 0.4 + ray-triangle 현판 가림 0.
// - 항주 낚시터·잔교(242.6~246.3, z -112~-90 · 잔교 243.7~250.2) 보호 구역에 소품·충돌체·장식 정점 0.
// - 새 텍스처 0장(정점색 + glowMat), ?v= 하드코딩 0, wind/캔버스/라벨 없음.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CITY_THEMES, CITY_AVENUE_HUBS, AVENUE_BATCH1_HUBS, HANGZHOU_PIER_PROTECT, themeFor, LUOYANG_THEME,
} from "../src/game/city-themes.js";
import {
  luoyangStreetPlan, avenueStreetPlan, streetPartGeometry, luoyangHeroPart, avenueHeroPart,
  ROPE_SEGMENTS, CENTER_CLEAR_HALF,
} from "../src/game/luoyang-street.js";
import {
  luoyangBuildingPlan, luoyangBuildingPart, avenueBuildingPlan, avenueBuildingPart,
  luoyangSignDrop, luoyangVariantOf, avenueSignDrop, avenueVariantOf, cityAvenueSignDrop,
  BUILDING_VARIANTS, BUILDING_PALETTES, isVariantHall, DOUBLE_EAVE_SIGN_DROP, DOOR_GUARD_HALF, PILLAR_MIN_X,
} from "../src/game/luoyang-buildings.js";
import { HZ_FISHING } from "../src/game/fishing-rules.js";
import { SIGN_PLANE_H } from "../src/game/sign-clearance.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const byId = (id: string) => layouts.find((l) => l.id === id);
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const sha = (v: any) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
const partSha = (p: any) => sha({ p: p.pos, c: p.col, n: p.nor, i: p.idx });

// 낙양 파일럿 원본(2026-12-31, main 40c4759)에서 캡처한 다이제스트 — 공용화 뒤에도 이 값 그대로여야 한다.
// 색이 들어간 지오메트리 다이제스트(hero·buildingPart·일부 parts)는 처음 캡처 값이 잘못 박혀 있어
// 2027-01-01에 바로잡았다. 레거시 원본(40c4759)과 현재 공용 빌더가 모든 다이제스트에서 완전히
// 같은 값을 내는 것을 양쪽 체크아웃에서 직접 계산해 확인한 뒤, 그 실제 값으로 갱신한 것이다.
// (2027-01-02 재확인: d57c609 가 이 다이제스트 상수들을 실제 값에서 다른 값으로 잘못 바꿔 main 의 이 테스트가
//  깨져 있었다. 소스 변경 없이 d57c609~1 체크아웃에서 9/9 통과하던 원래 값들로 되돌린다.)
const LEGACY = {
  streetPlan: "60c8e2e1fa5629dfb8fc19ed1d3e12001b9670214bed83a30bef01f86a16c047",
  hero: "edace12d040062b92b2cd48ca60ef7138c26f88cf2537cd16a2530a367005223",
  buildingPlan: "465b82955cf7b9599c0ff23af367ec844667f533306607b9b2c98774b2723388",
  buildingPart: "117c0b3352b988c30fced61b32a3568c194e38af0f8740c95e2f2f5718564e4e",
  glow: "df0852b21bac682d5105801dd8bb1d8eaac3138b9c6e00c6ad5d40c9ef44c31e",
  bulbs: "1ec65e97421e1eb317d43de9d853cbaee8a326e402c6c9b8f05eebf0c05ba423",
  // 2027-01-02: two-story 상층 콜라이더에 bottom(옥상 위 시작 높이)을 추가해 1층 실내를 개방했다.
  // 계획·지오메트리·등롱·현판은 그대로고 충돌체 목록만 바뀐다(낙양 115개 중 two-story 23개에 bottom).
  colliders: "65ec62bc4ee467184541168d5bad6082191f7fa4e69a5ed6ac5ec7bbc785cb5b",
  signDrops: "244eac0a7f41f9c53b8645e45f10cb73850ac43910536f0bca21a430c571e1ee",
  parts: {
    barrel: ["e78b28c6e802ca4f2498afa2f61c1cde926986b6fbc063c38fa0563fa0ab1145", 180],
    bulb: ["716dadf43ccf34cf2d0f2a562736c37bf967be1701c8d648d549ac1f61bfa6f2", 80],
    cap: ["e135476e0098df491b01e198196f320a3e12337baca177b3b1352039cbaedccb", 40],
    cart: ["6452f75e0e5e005b409e843c21a0d834725ca309d347d1c8029f9566f7c650f1", 220],
    chair: ["e0c34fd0ab5033c7fa92ab47351474f62123986c8fdc634548969052dcdfbe64", 140],
    crate: ["f687256c0009a802ecbf9e684f58bf1bf6875471469baa4025f5c140e148d7cd", 36],
    jar: ["84ff4aafb59ff6058581f023f40b9b8d9f20f9e448fa119d382d061017fa7b4a", 90],
    peonyBloom: ["b91f5eaac22ab9392e8e1d2178d433ec3cdc6d3ae4b82de1467571c45f9723cc", 56],
    peonyLeaf: ["c443a05f4a2387326f6d12c0ac35762a1ef75de23022f9a4a20dbf33a9f59b8c", 128],
    post: ["0b4ba2e23adbdf5f5db50d37d31524ae531388135559cb602a9d6f1be5e4fddb", 164],
    sack: ["173c186d925d37cd8faef8eef1e793124bb40491a8a5a0673cc3b56ecccd6485", 76],
    stallCloth: ["7969bce62084af6d61ad00f3ec5e15c9d558b7c9ddaa9aabc5a966b9021313d1", 48],
    stallWood: ["25fb8533fc7c86c96e851b0b528694c042bdf4c3da0f8ead3e420202e5a1983a", 96],
    table: ["74f817282650ee1a1d7ce40b38a7b55758db2fb4639234559ac15ff74adcd803", 116],
  } as Record<string, [string, number]>,
};
const LEGACY_COUNTS = {
  strings: 14, posts: 28, ropes: 14, bulbs: 108, lights: 16, arches: 2, stalls: 9, barrels: 33, sacks: 18,
  crates: 12, jars: 31, peonies: 151, blooms: 389, chairs: 12, tables: 6, carts: 5, benches: 16,
  stoneLanterns: 16, wells: 3, boards: 4, colliders: 86,
};

// 대로 한가운데 통행로: 중심에서 안쪽 가장자리까지 (테마 centerClear)
function avenueOf(L: any, th: any) {
  const roads = L.roads || [];
  return roads.find((r: any) => Math.abs(r.x) < 0.01 && r.w >= th.avenueMinW && r.d >= 400) ||
    roads.find((r: any) => r.w >= th.avenueMinW && r.d >= 400);
}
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

test("대도시 대로 1차 옵트인: 낙양+개봉·서안·항주 4곳만, 나머지 25거점은 계획·변주 없음", () => {
  assert.equal(layouts.length, 29);
  assert.deepEqual([...CITY_AVENUE_HUBS].sort(), ["hangzhou", "kaifeng", "luoyang", "xian"]);
  assert.deepEqual([...AVENUE_BATCH1_HUBS].sort(), ["hangzhou", "kaifeng", "xian"]);
  for (const l of layouts) {
    const th = themeFor(l.id);
    if (CITY_AVENUE_HUBS.includes(l.id)) {
      assert.ok(th && th.id === l.id, `${l.id} 테마`);
      assert.ok(avenueStreetPlan(l, th), `${l.id} 생활화 계획`);
      assert.ok(avenueBuildingPlan(l, th), `${l.id} 건물 변주`);
    } else {
      assert.equal(th, null, `${l.id} 테마 없음`);
      assert.equal(avenueStreetPlan(l, th), null, `${l.id} 생활화 계획 없음`);
      assert.equal(avenueBuildingPlan(l, th), null, `${l.id} 건물 변주 없음`);
      assert.equal(luoyangStreetPlan(l), null);
      assert.equal(luoyangBuildingPlan(l), null);
    }
  }
  // 기존 낙양 래퍼는 낙양이 아닌 도시에 null (레거시 계약) — 개봉·서안·항주도 포함
  for (const id of AVENUE_BATCH1_HUBS) {
    assert.equal(luoyangStreetPlan(byId(id)), null);
    assert.equal(luoyangBuildingPlan(byId(id)), null);
    assert.equal(luoyangVariantOf(byId(id), { kind: "hall", sign: "x" }), null);
    assert.equal(luoyangSignDrop(byId(id), { kind: "hall", sign: "x" }), 0);
  }
  // hub-layout 배선: 낙양 기존 줄 유지 + 1차 3도시만 공용 빌더로 옵트인, 나머지 도시는 어디에도 없다
  const hub = src("hub-layout.js");
  assert.match(hub, /if \(loc && loc\.id === "luoyang"\) buildLuoyangPilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH1_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /import \{ buildCityAvenuePilot, AVENUE_BATCH1_HUBS, isCityAvenueHub \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /isCityAvenueHub\(loc\.id\) \? cityAvenueSignDrop\(layout, el\) : 0/);
  // 파일럿 빌더 호출 줄에는 낙양(기존)과 공용 AVENUE_BATCH1_HUBS 만 있다 — 다른 도시 이름이 옵트인 줄에 없다
  const pilotLines = hub.split("\n").filter((l) => l.includes("buildLuoyangPilot(") || l.includes("buildCityAvenuePilot(")).join("\n");
  assert.equal(pilotLines.includes("luoyang") && /buildCityAvenuePilot\(layout, loc\)/.test(pilotLines), true);
  for (const other of ["suzhou", "chengdu", "nanjing", "yangzhou", "inn_village", "shaolin", "kaifeng", "hangzhou"]) {
    assert.equal(pilotLines.includes(other), false, `${other} 파일럿 옵트인 금지`);
  }
  // city-dress 는 여전히 낙양 전용 분기를 갖지 않는다(다른 거점 도시 장식 무변경)
  assert.equal(/luoyang/.test(src("city-dress.js")), false);
});

test("낙양 픽셀 동일: 공용 테마 빌더로 바꿔도 레거시 계획·지오메트리·현판 내림 다이제스트가 그대로다", () => {
  const ly: any = byId("luoyang");
  const plan = luoyangStreetPlan(ly);
  assert.equal(sha(plan), LEGACY.streetPlan, "낙양 생활 계획 JSON 동일");
  assert.deepEqual(plan.counts, LEGACY_COUNTS);
  // 공용 API 에 낙양 테마를 넘긴 결과도 같은 객체 내용
  assert.deepEqual(avenueStreetPlan(ly, LUOYANG_THEME), plan);
  const hero = luoyangHeroPart(plan);
  assert.equal(sha({ p: hero.pos, c: hero.col, n: hero.nor, i: hero.idx }), LEGACY.hero, "낙양 히어로 병합 메시 동일");
  assert.equal(hero.triangles, 8936);
  assert.deepEqual(avenueHeroPart(plan, LUOYANG_THEME).pos, hero.pos);
  const per = streetPartGeometry();
  assert.deepEqual(Object.keys(per).sort(), Object.keys(LEGACY.parts).sort(), "인스턴스 지오메트리 종류 동일");
  for (const k of Object.keys(LEGACY.parts)) {
    const [h, tris] = LEGACY.parts[k];
    assert.equal(partSha(per[k]), h, `낙양 인스턴스 지오메트리 ${k} 동일`);
    assert.equal(per[k].triangles, tris, `${k} 삼각형`);
  }
  const bp = luoyangBuildingPlan(ly);
  assert.equal(sha(bp), LEGACY.buildingPlan, "낙양 건물 변주 계획 동일");
  assert.equal(bp.buildings.length, 92);
  assert.deepEqual(bp.counts, { "gable-shop": 23, "two-story": 23, "double-eave": 23, "lean-to": 23 });
  assert.deepEqual(avenueBuildingPlan(ly, LUOYANG_THEME), bp);
  const bpart = luoyangBuildingPart(bp);
  assert.equal(partSha(bpart.part), LEGACY.buildingPart, "낙양 건물 변주 메시 동일");
  assert.equal(partSha(bpart.glow), LEGACY.glow, "낙양 창호 야광 동일");
  assert.equal(sha(bpart.bulbs), LEGACY.bulbs, "낙양 건물 등롱 동일");
  assert.equal(sha(bpart.colliders), LEGACY.colliders, "낙양 건물 충돌체 동일");
  assert.deepEqual(avenueBuildingPart(bp, LUOYANG_THEME).part.pos, bpart.part.pos);
  const drops = ly.elements.filter((e: any) => e.kind === "hall")
    .map((e: any) => [e.sign || null, luoyangVariantOf(ly, e), luoyangSignDrop(ly, e)]);
  assert.equal(sha(drops), LEGACY.signDrops, "낙양 현판 내림 동일");
});

test("3도시 지역색: 도시마다 팔레트·차양·식물·등롱·건물 리듬이 뚜렷하게 다르다", () => {
  const sig = (th: any) => JSON.stringify({
    build: th.buildingPalettes.map((p: any) => [p.id, p.wall, p.trim, p.pillar, p.cloth, p.beam]),
    cycle: th.buildingCycle, accent: th.accent, stall: th.stallColors, plant: th.plantVariants.map((v: any) => v.kind),
    bloom: th.bloomColors, bulb: th.bulb, colors: [th.colors.vermilion, th.colors.stone, th.colors.tileDark],
  });
  const sigs = new Set(CITY_AVENUE_HUBS.map((id) => sig(CITY_THEMES[id])));
  assert.equal(sigs.size, 4, "4도시 시그니처 모두 다름");
  // 팔레트 색이 도시 간에 겹치지 않는다(팔레트 id 도 고유)
  const allIds = CITY_AVENUE_HUBS.flatMap((id) => CITY_THEMES[id].buildingPalettes.map((p: any) => p.id));
  assert.equal(new Set(allIds).size, allIds.length, "팔레트 id 고유");
  // 도시별 요구 색조
  for (const c of [0xd9a13d, 0x2f4f8a]) assert.ok(CITY_THEMES.kaifeng.stallColors.includes(c), `개봉 오색 비단 차양 ${c}`);
  for (const c of [0xa83a2a, 0x5a6a78, 0xc9a45a]) assert.ok(CITY_THEMES.xian.stallColors.includes(c), `서안 주홍·청회·황토 ${c}`);
  for (const c of [0x8fb8a8, 0xf0b8c8, 0xf2e8d2]) assert.ok(CITY_THEMES.hangzhou.stallColors.includes(c), `항주 옥빛·연분홍·상아 ${c}`);
  assert.deepEqual(CITY_THEMES.kaifeng.plantVariants.map((v: any) => v.kind), ["chrysanthemum"]);
  assert.deepEqual(CITY_THEMES.xian.plantVariants.map((v: any) => v.kind), ["peony"]);
  assert.deepEqual(CITY_THEMES.hangzhou.plantVariants.map((v: any) => v.kind), ["lotus", "bamboo", "plum"]);
  // 건물 변주 리듬: 서안은 겹처마 강조, 개봉은 상가·2층 주루 강조, 항주는 상가·차양 강조
  const count = (arr: string[], v: string) => arr.filter((x) => x === v).length;
  assert.ok(count(CITY_THEMES.xian.buildingCycle, "double-eave") > count(CITY_THEMES.luoyang.buildingCycle, "double-eave"));
  assert.ok(count(CITY_THEMES.kaifeng.buildingCycle, "gable-shop") + count(CITY_THEMES.kaifeng.buildingCycle, "two-story") >= 4);
  assert.ok(count(CITY_THEMES.hangzhou.buildingCycle, "gable-shop") + count(CITY_THEMES.hangzhou.buildingCycle, "lean-to") >= 4);
  for (const id of CITY_AVENUE_HUBS) {
    for (const v of BUILDING_VARIANTS) assert.ok(CITY_THEMES[id].buildingCycle.includes(v), `${id} 변주 ${v} 포함`);
  }
  // 실제 계획(개봉·서안·항주)에 지역색이 반영된다
  for (const id of AVENUE_BATCH1_HUBS) {
    const th = themeFor(id), L = byId(id);
    const bp = avenueBuildingPlan(L, th);
    assert.ok(Object.keys(bp.palettes).length === 3, `${id} 팔레트 3종 모두 사용`);
    assert.equal(bp.buildings.length, L.elements.filter((e: any) => isVariantHall(e)).length);
    for (const v of BUILDING_VARIANTS) assert.ok(bp.counts[v] >= 5, `${id} ${v} ${bp.counts[v]}`);
    const p = avenueStreetPlan(L, th);
    assert.ok(p.stalls.every((s: any) => th.stallColors.includes(s.color)), `${id} 좌판 차양 = 도시 지역색`);
    assert.ok(p.peonies.every((q: any) => q.color !== undefined));
  }
  // 개봉은 좌판·수레가 많고(상업 활기), 서안은 석등이 많고, 항주는 식물 변주 3종이 모두 섞인다
  const pk = avenueStreetPlan(byId("kaifeng"), CITY_THEMES.kaifeng);
  const px = avenueStreetPlan(byId("xian"), CITY_THEMES.xian);
  const ph = avenueStreetPlan(byId("hangzhou"), CITY_THEMES.hangzhou);
  assert.ok(pk.stalls.length >= 15, `개봉 좌판 ${pk.stalls.length}`);
  assert.ok(pk.stalls.length > px.stalls.length, "개봉 상업 활기");
  assert.ok(px.stoneLanterns.length >= 20, `서안 석등 ${px.stoneLanterns.length}`);
  const pv = new Set(ph.peonies.map((q: any) => q.v ?? 0));
  assert.deepEqual([...pv].sort(), [0, 1, 2], "항주 연꽃·대나무·매화 세 변주");
  assert.ok(ph.stoneLanterns.length >= 20, `항주 물가 석등 ${ph.stoneLanterns.length}`);
});

test("3도시 생활화: 결정론적이고 핵심 구성(등롱 줄·패루·석정·게시판·차양·식물)이 모두 있다", () => {
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id);
    const a = avenueStreetPlan(L, th), b = avenueStreetPlan(L, th);
    assert.deepEqual(a, b, `${id} 재실행 동일`);
    assert.ok(a.version === th.version);
    const c = a.counts;
    assert.ok(c.strings >= 10, `${id} 등롱 줄 ${c.strings}`);
    assert.ok(c.arches >= 1 && c.arches <= 2, `${id} 패루 ${c.arches}`);
    assert.ok(c.stalls >= 8, `${id} 좌판 ${c.stalls}`);
    assert.ok(c.peonies >= 120 && c.blooms >= 250, `${id} 식물 ${c.peonies}/${c.blooms}`);
    assert.ok(c.barrels >= 10 && c.jars >= 10 && c.sacks >= 8 && c.crates >= 8, `${id} 생활 소품`);
    assert.ok(c.benches >= 10 && c.stoneLanterns >= 8, `${id} 벤치·석등`);
    assert.ok(c.wells >= 2 && c.boards >= 2, `${id} 석정·게시판`);
    assert.ok(c.lights >= 10 && c.lights <= 25, `${id} 점광원 앵커 ${c.lights}`);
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
    // 머리 위 등롱: 정면 시야 중앙(|x|<3.5m) 비움 · 줄당 6개 · 지상 높이 ≥1.4m
    const overhead = a.bulbs.filter((b: any) => !b.stone);
    assert.equal(overhead.length, a.strings.length * 6 + a.arches.length * 4, `${id} 머리 위 등롱 ${overhead.length}`);
    for (const bl of overhead) assert.ok(Math.abs(bl.x) >= CENTER_CLEAR_HALF, `${id} 중앙 등롱 ${bl.x}`);
    for (const s of a.strings) assert.equal(s.bulbs, 6);
    for (const bl of a.bulbs) assert.ok(bl.y >= 1.4, `${id} 발광체 높이 ${bl.y}`);
    // 패루 기둥은 대로 밖(가장자리 + 0.5m 이상)
    const ave = avenueOf(L, th);
    for (const ar of a.arches) assert.ok(Math.abs(ar.pillarX) >= ave.w / 2 + 0.5, `${id} 패루 기둥 도로 밖`);
  }
});

test("3도시 생활화: 대로·골목 가운데 통행로(≥9.0m)·NPC·도착지·출구·경계 침범 0, 도시 경계 안", () => {
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id), p = avenueStreetPlan(L, th);
    const ave = avenueOf(L, th), aveHalf = ave.w / 2;
    const items = planItems(p);
    // 1) 대로: 중심에서 안쪽 가장자리 ≥ centerClear (테마) — 4.5m 이상(통행 폭 ≥9m) 보장
    let minInner = Infinity;
    for (const q of items) {
      if (Math.abs(q.x) < aveHalf + 3 && q.z > ave.z - ave.d / 2 && q.z < ave.z + ave.d / 2)
        minInner = Math.min(minInner, Math.abs(q.x) - q.r);
    }
    assert.ok(minInner >= th.centerClear - 1e-6, `${id} 대로 안쪽 가장자리 ${minInner.toFixed(2)} ≥ ${th.centerClear}`);
    assert.ok(minInner >= 4.5, `${id} 대로 중앙 통행 ≥9m`);
    // 2) 골목(15~22m, 300m+) 위 소품: 중심선에서 r 제외 4.5m 이상
    const sides = (L.roads || []).filter((r: any) => {
      const mn = Math.min(r.w, r.d), mx = Math.max(r.w, r.d);
      return mn >= th.streetWidth[0] && mn <= th.streetWidth[1] && mx >= 300 && r !== ave;
    });
    for (const q of items) for (const r of sides) {
      if (!(Math.abs(q.x - r.x) < r.w / 2 && Math.abs(q.z - r.z) < r.d / 2)) continue;
      const off = Math.min(r.w, r.d) === r.d ? Math.abs(q.z - r.z) : Math.abs(q.x - r.x);
      assert.ok(off - q.r >= 4.5 - 1e-6, `${id} 골목 ${r.x},${r.z} 소품 ${q.tag} off=${off.toFixed(2)} r=${q.r}`);
    }
    // 3) 충돌체도 같은 규칙
    for (const c of p.colliders) {
      const half = c.type === "circle" ? c.r : Math.min(c.w, c.d) / 2;
      if (Math.abs(c.x) < aveHalf && c.z > ave.z - ave.d / 2 && c.z < ave.z + ave.d / 2)
        assert.ok(Math.abs(c.x) - half >= th.centerClear - 1e-6, `${id} 충돌체 ${c.x},${c.z} 대로 침범`);
      for (const r of sides) {
        if (!(Math.abs(c.x - r.x) < r.w / 2 && Math.abs(c.z - r.z) < r.d / 2)) continue;
        const off = Math.min(r.w, r.d) === r.d ? Math.abs(c.z - r.z) : Math.abs(c.x - r.x);
        assert.ok(off - half >= 4.5 - 1e-6, `${id} 충돌체 ${c.x},${c.z} 골목 침범 off=${off.toFixed(2)}`);
      }
    }
    // 4) NPC 스폰(1.8m)·travelPoint(9m)·스폰(6m)·출구(7m) 여유 — 소품 계획 + 건물 변주 충돌체 모두
    const bp = avenueBuildingPlan(L, th), bpart = avenueBuildingPart(bp, th);
    const tp = L.travelPoint;
    for (const c of p.colliders.concat(bpart.colliders)) {
      assert.ok(Math.hypot(c.x - tp.x, c.z - tp.z) >= 9.0, `${id} 충돌체 ${c.x},${c.z} travelPoint 여유`);
      for (const sp of Object.values(L.spawnPoints || {}) as any[])
        assert.ok(Math.hypot(c.x - sp.x, c.z - sp.z) >= 6.0, `${id} 스폰 여유`);
      for (const ex of L.exits) assert.ok(Math.hypot(c.x - ex.x, c.z - ex.z) >= 7.0, `${id} 출구 여유`);
      for (const n of L.npcs) assert.ok(Math.hypot(c.x - n.x, c.z - n.z) >= 1.8 - 1e-6, `${id} NPC ${n.id} 자리 여유`);
    }
    // 5) 소품은 도시 경계 안
    for (const q of items) assert.ok(q.x > L.bounds.minX && q.x < L.bounds.maxX && q.z > L.bounds.minZ && q.z < L.bounds.maxZ, `${id} ${q.tag} 경계`);
  }
});

test("3도시 건물 변주: 문 앞 통행로·다른 건물·경계·기둥 보호 구역·현판 앞 부피 침범 0", () => {
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id);
    const bp = avenueBuildingPlan(L, th);
    const bp2 = avenueBuildingPlan(L, th);
    assert.deepEqual(bp, bp2, `${id} 결정론`);
    const g1 = avenueBuildingPart(bp, th), g2 = avenueBuildingPart(avenueBuildingPlan(L, th), th);
    assert.equal(partSha(g1.part), partSha(g2.part), `${id} 지오메트리 결정론`);
    assert.ok(g1.bulbs.length >= 50, `${id} 건물 등롱 ${g1.bulbs.length}`);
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
    // 기둥 계약: double-eave 주랑 기둥·lean-to 차양 기둥 모두 |lx| ≥ 3.5m
    assert.equal(DOOR_GUARD_HALF, 3.4); assert.equal(PILLAR_MIN_X, 3.5);
  }
});

// ── 겹처마 현판: signDrop 0.4 + ray-triangle 가림 0 (낙양 명당주루 검증을 3도시로 확장) ──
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

test("3도시 겹처마 현판: 열린 겹처마 건물에 signDrop 0.4, 대표 카메라 9종 × 9시선 ray-triangle 가림 0", () => {
  const INK_TOP_OFF = 0.16, INK_BOTTOM_OFF = 0.605;
  const cams: [string, number, number, number, number][] = [
    ["기본 24°·9.5", 24, 9.5, 3.44, 0], ["멀리 24°·9.5", 24, 9.5, 12, 0], ["근접 22°·7", 22, 7, 3.44, 0],
    ["정면 10°·11", 10, 11, 3.44, 0], ["수평 0°·9.5", 0, 9.5, 1.0, 0], ["비스듬 24°·9.5", 24, 9.5, 3.44, 2.3],
    ["위 40°·9.5", 40, 9.5, 3.44, 0], ["위 45°·9.5", 45, 9.5, 2.0, 0], ["올려다보기 -25°·9.5", -25, 9.5, 3.44, 0],
  ];
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id);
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

test("항주 잔교·낚시터 보호: 소품·충돌체·장식 정점 0, 어부 자리 7m 밖, 낚시 규칙 불변", () => {
  const L = byId("hangzhou"), th = themeFor("hangzhou");
  const p = avenueStreetPlan(L, th);
  const bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th);
  const P = HANGZHOU_PIER_PROTECT;
  // 보호 구역이 실제 잔교·기슭·상호작용 지점·npc 어부를 덮는다
  assert.ok(P.minX <= HZ_FISHING.bankZone.xMin - 1 && P.maxX >= HZ_FISHING.station.x + HZ_FISHING.station.r);
  assert.ok(P.minZ <= HZ_FISHING.pier.z - 10 && P.maxZ >= HZ_FISHING.pier.z + 10);
  const inProt = (x: number, z: number, r = 0) => x > P.minX - r && x < P.maxX + r && z > P.minZ - r && z < P.maxZ + r;
  for (const q of planItems(p)) assert.equal(inProt(q.x, q.z, q.r), false, `항주 잔교권 소품 ${q.tag}@${q.x},${q.z}`);
  for (const c of p.colliders.concat(g.colliders)) {
    const r = c.type === "circle" ? c.r : Math.max(c.w, c.d) / 2;
    assert.equal(inProt(c.x, c.z, r), false, `항주 잔교권 충돌체 ${c.x},${c.z}`);
  }
  const h = avenueHeroPart(p, th);
  for (const pos of [h.pos, g.part.pos]) {
    for (let i = 0; i < pos.length; i += 3) assert.equal(inProt(pos[i], pos[i + 2], 0), false, `항주 잔교권 장식 정점 ${pos[i]},${pos[i + 2]}`);
  }
  // 낚시꾼 자리·잔교 상판·기슭 물가 반경 밖
  for (const q of planItems(p)) {
    assert.ok(Math.hypot(q.x - HZ_FISHING.npcFisher.x, q.z - HZ_FISHING.npcFisher.z) >= 7.0, `어부 자리 근접 ${q.tag}@${q.x},${q.z}`);
    assert.ok(Math.hypot(q.x - HZ_FISHING.station.x, q.z - HZ_FISHING.station.z) >= HZ_FISHING.station.r + q.r, `잔교 지점 근접 ${q.tag}`);
    assert.ok(Math.hypot(q.x - HZ_FISHING.bankSpot.x, q.z - HZ_FISHING.bankSpot.z) >= HZ_FISHING.bankSpot.r + q.r, `기슭 물결 근접 ${q.tag}`);
  }
  // 낚시 상수 불변(파일럿 계약)
  assert.equal(HZ_FISHING.pier.rampX0, 243.7);
  assert.equal(HZ_FISHING.station.x, 248.9);
  assert.equal(HZ_FISHING.vortex.centerX ?? HZ_FISHING.vortex.x, 257.6);
  assert.equal(HZ_FISHING.bankZone.zMin, -112);
});

test("3도시 파일럿 소스 계약: 새 텍스처 0장 · InstancedMesh · ?v= 0 · wind/캔버스/라벨 금지", () => {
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
  // 주입된 테마가 유일한 도시 분기 — 도시별 하드코딩 분기 없이 테마 데이터로 갈린다
  const street = src("luoyang-street.js");
  assert.equal(/kaifeng|xian|hangzhou/.test(street), false, "street 공용 빌더에 도시 이름 하드코딩 없음");
  const bld = src("luoyang-buildings.js");
  assert.equal(/kaifeng|xian|hangzhou/.test(bld), false, "buildings 공용 빌더에 도시 이름 하드코딩 없음");
  // 삼각형 예산: 인스턴스 < 135k, 병합 히어로 < 14k, 건물 변주는 도시 크기에 비례
  for (const id of AVENUE_BATCH1_HUBS) {
    const L = byId(id), th = themeFor(id);
    const p = avenueStreetPlan(L, th), per = streetPartGeometry(th), h = avenueHeroPart(p, th);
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
    assert.ok(tris > 50000 && tris < 135000, `${id} 생활 소품 인스턴스 삼각형 ${tris}`);
    assert.ok(h.triangles > 5000 && h.triangles < 14000, `${id} 병합 히어로 삼각형 ${h.triangles}`);
  }
});
