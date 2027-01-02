// 대도시 대로 생활화 3차 (무한·중경·제남 — 11도시 완성) 검증 (2027-01-02)
// - 기존 1·2차 계약(낙양 + 1차 4곳 = CITY_AVENUE_HUBS, themeFor 는 1차 4곳만)은 그대로 두고,
//   AVENUE_BATCH3_HUBS(무한·중경·제남) 3곳만 공용 빌더에 추가 옵트인한다. 나머지 18거점은 계획·변주 없음.
// - 기존 8도시(낙양·개봉·서안·항주·소주·성도·양주·금릉)는 3차 확장 뒤에도 계획·지오메트리·등롱·충돌체 다이제스트가
//   1비트도 다르지 않다(±0 회귀). PR #103 의 two-story 상층 콜라이더 bottom 은 그대로 상속된다.
// - 3차 3도시는 서로 뚜렷한 지역색(팔레트·차양·식물·등롱·건물 리듬·악센트)을 가지고 기존 8도시와도 겹치지 않는다.
// - 대로(제남은 두 줄)·골목 가운데 통행로(≥9m)·NPC/도착지/출구/경계/건물 문 앞 침범 0.
// - 무한: 황학루(179.2,-156.8) 건물 발자국 보호 구역에 소품·충돌체·장식 정점 0, 황학루는 건물 변주 대상 제외,
//   wuhan-yellow-crane.js·multifloor-core.js·vista-core.js·vista-scene.js 4파일 바이트 동일(무변경).
// - 제남: 운하 위 전각(산동마방) 실내 dry 보행 — PR #103 물구역 도려내기 100% 상속 확인.
// - 새 two-story 건물 전부에 상층 콜라이더 bottom 존재(1층 실내 개방) 확인.
// - 겹처마 열린 건물은 signDrop 0.4 + ray-triangle 현판 가림 0.
// - 새 텍스처 0장(정점색 + glowMat), ?v= 하드코딩 0, 도시 이름 하드코딩 0, 삼각형 예산.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CITY_THEMES, CITY_AVENUE_HUBS, AVENUE_BATCH1_HUBS, AVENUE_BATCH2_HUBS, AVENUE_BATCH3_HUBS,
  CITY_AVENUE_EXTRA_HUBS, CITY_AVENUE_ALL_HUBS, CITY_AVENUE_BATCH3_THEMES, isCityAvenueHub,
  themeFor, avenueThemeFor, WUHAN_YELLOW_CRANE_PROTECT, LUOYANG_THEME,
} from "../src/game/city-themes.js";
import {
  luoyangStreetPlan, avenueStreetPlan, streetPartGeometry, luoyangHeroPart, avenueHeroPart,
  ROPE_SEGMENTS, CENTER_CLEAR_HALF,
} from "../src/game/luoyang-street.js";
import {
  luoyangBuildingPlan, luoyangBuildingPart, avenueBuildingPlan, avenueBuildingPart,
  luoyangSignDrop, luoyangVariantOf, avenueSignDrop, avenueVariantOf, cityAvenueSignDrop,
  BUILDING_VARIANTS, isVariantHall, DOUBLE_EAVE_SIGN_DROP, DOOR_GUARD_HALF, PILLAR_MIN_X,
  TWO_STORY_UPPER_LIFT, TWO_STORY_UPPER_H, TWO_STORY_ROOF_TOP,
} from "../src/game/luoyang-buildings.js";
import { SIGN_PLANE_H } from "../src/game/sign-clearance.js";
import { carveWaterZonesByRects } from "../src/game/collision-core.js";
import { waterStateAt } from "../src/game/water-state.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const byId = (id: string) => layouts.find((l) => l.id === id);
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const sha = (v: any) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
const partSha = (p: any) => sha({ p: p.pos, c: p.col, n: p.nor, i: p.idx });
const fileSha = (rel: string) => createHash("sha256").update(readFileSync(new URL(`../${rel}`, import.meta.url))).digest("hex");
const themeOf = (id: string) => (id === "luoyang" ? LUOYANG_THEME : avenueThemeFor(id));
// 대로 축(테마 avenueMinW 이상·길이 400m 이상) — 제남은 두 줄(x=-117.6 · x=190.4)
const axesOf = (L: any, th: any) => (L.roads || []).filter((r: any) => r.w >= th.avenueMinW && r.w <= 40 && r.d >= 400)
  .sort((a: any, b: any) => Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
const distAve = (axes: any[], x: number) => Math.min(...axes.map((a: any) => Math.abs(x - a.x)));

// 기존 8도시 회귀 0 — 3차 확장 전(4fcf1fa, PR #103)에서 계산한 다이제스트와 같아야 한다.
// (two-story 상층 콜라이더 bottom 포함. 3차 작업은 공용 빌더에 새 악센트 분기 3개만 더했고 기존 분기는 그대로다.)
const PRE_BATCH3_DIGESTS: Record<string, any> = {
  luoyang: { plan: "60c8e2e1fa5629dfb8fc19ed1d3e12001b9670214bed83a30bef01f86a16c047", hero: "edace12d040062b92b2cd48ca60ef7138c26f88cf2537cd16a2530a367005223", bplan: "465b82955cf7b9599c0ff23af367ec844667f533306607b9b2c98774b2723388", bpart: "117c0b3352b988c30fced61b32a3568c194e38af0f8740c95e2f2f5718564e4e", glow: "df0852b21bac682d5105801dd8bb1d8eaac3138b9c6e00c6ad5d40c9ef44c31e", bulbs: "1ec65e97421e1eb317d43de9d853cbaee8a326e402c6c9b8f05eebf0c05ba423", colliders: "65ec62bc4ee467184541168d5bad6082191f7fa4e69a5ed6ac5ec7bbc785cb5b" },
  kaifeng: { plan: "15e02e97fcb208bdeabe8ad337a7f51484a050e77f0fbe44e417ebc03bb39701", hero: "61075eb576193337fc4c6ce9924d9e0b6280c84f4b51f45e3cc8f8a224001bc9", bplan: "32213861d0b0e8ba204768def079a68f198d912033c8c3e10b1ae984b45664f7", bpart: "b414560076a6fbfc3b9a2d3639a17cd57ff9311955230ba54d30dd47f900ffd3", glow: "6b1c5e675b351fd4e25c7151bd5c78d008aef26d843960e5040c9c68cdaf6fdc", bulbs: "a28ea501134f2110306d8cedf20e6e154e55274849080b786115813acbd38833", colliders: "0ecd7c1138e5f58b0f20b51575270c0d893c9045f00a1a3bf220d1e8f4198cb7" },
  xian: { plan: "9192821a6de1c25303fdb93f219aacd753bbbcbd51647b0c49a83bbfd4952693", hero: "6c5d59d7e07ae105e350f3198a8b7da287dd0a3c057ebef86a8db45cb3c9bbce", bplan: "745cb498340710d22d57b2c662222057be89103789540e326f3bfea3544cc20e", bpart: "0c7373e59d5e75f9ac9b9942a2309dd5fc7cc9a99506c2c21c5eef26a0b97b99", glow: "4e7a32e53d76e861d0e20f9ee3137b66077c75ad4b15b438e56d146ce18cc276", bulbs: "8c76aad75e7c7ae76acb60f87458f861f71ab7f2627e784eac675a7e5e8129dd", colliders: "1ea78e79b867a1362b4aadc5fbde7c72456b869849daecc663adfb520bfc788d" },
  hangzhou: { plan: "880e422aa3f453c48743d8696c4d3acd5446050b704c02cd47c12769ce747bbf", hero: "309761d6dd3fd056b7ccaf83d90fef3409c20b2b61cceb82e41f52dd0672ec3a", bplan: "63ac26dfb87caca781508fd77f4274d6ae41e9d39e4c2a111b8995b9dfb9af7f", bpart: "19b98c4e133b6e44df6fae5198338c93e5d1ffcbfdbb1f81336d0e7c76749a98", glow: "7b16a354d4c8038d69ce5ce9ee96bafb7c6392029ad05759418e7afd5e0d3265", bulbs: "a143bce1dc7adae654c9c31eab881e271078d2bcaab7039542a439ad370b2c43", colliders: "c018a5f2c3ccf77593990920532aba377872683f8a49336f2e2d6b90366821f9" },
  suzhou: { plan: "f02b3d4dac25f564f6015a4e31dd5632858b6219a7abc30ac694eb14f7e3e5f5", hero: "b495c021e5f23547dc2a6d2588ee883c147471d7a18401e2a72c5dc50bcbebaa", bplan: "fb51c9e3515a72529aee9de8dd860895de8467b322fcd422a0d3e0b8dcb3b5da", bpart: "dd0f784de10ae0c5b631feead13ea57148c62bc82af38d61be56026868ee9416", glow: "ce41f828790ef1e643f704721e5adf131260b1fae28a4a6e5cb8217d6f67d461", bulbs: "bf9d2744aeb8a9a44e3ec20438f7a955ccbd5eb98b9231a2a951b37fbbdf1a95", colliders: "fe084f0d2256cedaf4aedb08c7b58117cfc5e2321ac1fcd6c6afb44bb980bfa3" },
  chengdu: { plan: "25f8d386b63e61c2ac6bd68cb753274fd5395429a0345e35f6c449fc3d5d506d", hero: "ff0d228602b1884e98948c1e8fc35d530a47ede84e66eab9eb19f4b3c735cedb", bplan: "de158580a1622d559cb33b365042b50b755da8f8dc4ca2020a2db9c33ef1948c", bpart: "4e8be620ad4a9834f18f61b594293200a690f0032c0773f0cc614c62c76f98ad", glow: "6ad18e3aa908d87240171062c5681948fb718f47798f9b7d1d66f6e2fcd74505", bulbs: "f6785ca92ae9c4eb86eda3337cd2ff436cf6b1d9fc7a35b00c5becd9fdf8defc", colliders: "5377f83443efa62e7173c501356a5e77b1d4c8054188d4ab5579632fd948f11b" },
  yangzhou: { plan: "066411be2b97555788003fa88a622689ed4cc05550585e16d2211c3c186e2330", hero: "a2badf67827cf8e85d196e2e6ce4edc141cdac5fca980934aa1bd27779669c05", bplan: "de7c9f0d3e6b3e60480ca37f56b89aab487ec210899d9439b97f262c99822101", bpart: "5695a9e6401f6e2bc9f6bf9dda95c92f1274895fdfc3ab8d2c3e95ad0c8ef4a5", glow: "1ccf6cf26f40a0e300bc067472370dc5a3483bca18a858bcabf84301137a1305", bulbs: "79364b1f91268713982d8ab10ffb811b94be8b54e01dcaba294b802e291a535d", colliders: "99a7f6ebb33e9025680bbf28a0a18c5249f5c365855927fb80515a2969da3cdb" },
  nanjing: { plan: "7e9110cb2a0087dbc378e02f91d35a622885166376107dbf025db4ec633e6cfc", hero: "147d7a7af198afcc002532bf475511033b0843f1d280757d608f04e86b99005c", bplan: "706a15c6a8c84a53b357ebb97f6d26472a28aa29ef39625985a21a55ef8352ea", bpart: "1fdce81a8f5bbf825fb1e0a135cd0be29751e621f95915c3d728207e009a3ad1", glow: "38633deba9c168b29794805c4117ce72185dec4cf8068899a9652e15de20cca7", bulbs: "b9118cfa60bb87de8db1cfd5ac8cc5ec19feaaba34e7af5e8ee631f4b3a32c90", colliders: "4ec2b04466816fe2e62405bad9eff0c74544772c1ff2845008bf2e0be6998e9c" },
};
// 3차 3도시 다이제스트 — 결정론 고정값.
const BATCH3_DIGESTS: Record<string, any> = {
  wuhan: { plan: "a6ebc12bc83a0a655f57baa6afa5067ce26c478303b01783185125b035e01810", hero: "88b3c7e8aa63a76ff5cb881b85d87fa6b54b1e4e580b301f631d47ccad0aba72", bplan: "3fc3871bf9e2fdf9cd26b6e9b61577b913232f9c2cf74097ad19228b4dc8f665", bpart: "4b6498e483e6f1120028ecad8d12586c18b8470d80a774cd84a8c995934032ef", bulbs: "e9c7d03c036d2ca4e43a4fdfa006a088430bc724f8e7a96455b0499be59578f5", colliders: "477507ca14232c2cf6d3cc045e23a698b01f132e65001a6e4a273554922fcb5a" },
  chongqing: { plan: "29d57fe6455ffc5f39a3eeed3d5bc7ccdf2beeeab394a0108867ceec7cdcdbc4", hero: "ff8af4264d5095d73bfe82f7a09818b160770f27cad4d24092c228398976d327", bplan: "290469968dddb1a407ea8403b840d50c59beef0d894315f068e105a71cf090ec", bpart: "b076a1c6d424c3079f3b21e6f5e9f7e163d5cdd30f748b22afcae2d8bc0fc6b8", bulbs: "9060f39890ddf97d95bcb36a37cd029a7d89766a507cd99d3ab2ae7ae17d9c1a", colliders: "7a9d263df20a19559a60451a919b6f5fbb57c6eab2c10c567e7328b7d29fa38b" },
  jinan: { plan: "8f9f5342b3076c0bea05c80ce5f65bbec81d5ac7aa939e2d6c67ba4e16cbc430", hero: "48cf604f1ef0fc2f2378ce2eddcc060fbd049830341a91ff101b5de472d4fb59", bplan: "2da80c4f1bf1006614329800822f5f284688110a112b8aaceb7f1249130e2496", bpart: "ea01d09f8fff0e27c396a1bc10d6b098fd12078c867cd733440b90f5cadac329", bulbs: "0e60032860128b0ec0f77a996b5782ceeffb9bf490bfe5b26c4dfdb46f238afd", colliders: "ded57d6bcae661add4d0d3c33f7d2e04ae9cf9d6c47481036fd53aba269327e0" },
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

test("대도시 대로 3차 옵트인: 1차 4곳 계약 유지 + 무한·중경·제남 3곳 추가로 11도시 완성, 나머지 18거점 무변경", () => {
  assert.equal(layouts.length, 29);
  assert.deepEqual([...CITY_AVENUE_HUBS].sort(), ["hangzhou", "kaifeng", "luoyang", "xian"], "1차 옵트인 계약 불변");
  assert.deepEqual([...AVENUE_BATCH1_HUBS].sort(), ["hangzhou", "kaifeng", "xian"]);
  assert.deepEqual([...AVENUE_BATCH2_HUBS].sort(), ["chengdu", "nanjing", "suzhou", "yangzhou"]);
  assert.deepEqual([...AVENUE_BATCH3_HUBS].sort(), ["chongqing", "jinan", "wuhan"]);
  assert.deepEqual(Object.keys(CITY_AVENUE_BATCH3_THEMES).sort(), ["chongqing", "jinan", "wuhan"]);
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
      assert.equal(avenueStreetPlan(l, th), null, `${l.id} 생활화 계획 없음`);
      assert.equal(avenueBuildingPlan(l, th), null, `${l.id} 건물 변주 없음`);
      assert.equal(luoyangStreetPlan(l), null);
      assert.equal(luoyangBuildingPlan(l), null);
      assert.equal(isCityAvenueHub(l.id), false);
    }
  }
  // 1차 계약: themeFor 는 3차 3도시에도 null(기존 계약 유지) — 3차는 avenueThemeFor 로 조회
  for (const id of AVENUE_BATCH3_HUBS) {
    assert.equal(themeFor(id), null, `${id} themeFor(null) 계약 유지`);
    assert.ok(avenueThemeFor(id));
    assert.equal(luoyangStreetPlan(byId(id)), null);
    assert.equal(luoyangBuildingPlan(byId(id)), null);
    assert.equal(luoyangVariantOf(byId(id), { kind: "hall", sign: "x" }), null);
    assert.equal(luoyangSignDrop(byId(id), { kind: "hall", sign: "x" }), 0);
  }
  // hub-layout 배선: 기존 줄들 유지 + 3차 3도시만 한 줄 더 옵트인(도시 이름 하드코딩 없음)
  const hub = src("hub-layout.js");
  assert.match(hub, /if \(loc && loc\.id === "luoyang"\) buildLuoyangPilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH1_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH2_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /if \(loc && AVENUE_BATCH3_HUBS\.includes\(loc\.id\)\) buildCityAvenuePilot\(layout, loc\);/);
  assert.match(hub, /import \{ buildCityAvenuePilot, AVENUE_BATCH1_HUBS, isCityAvenueHub \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /import \{ AVENUE_BATCH2_HUBS \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /import \{ AVENUE_BATCH3_HUBS \} from "\.\/city-avenue-pilot\.js";/);
  assert.match(hub, /isCityAvenueHub\(loc\.id\) \? cityAvenueSignDrop\(layout, el\) : 0/);
  const pilotLines = hub.split("\n").filter((l) => l.includes("buildLuoyangPilot(") || l.includes("buildCityAvenuePilot(")).join("\n");
  for (const other of ["wuhan", "chongqing", "jinan", "suzhou", "chengdu", "nanjing", "yangzhou", "inn_village", "shaolin", "kaifeng", "hangzhou"]) {
    assert.equal(pilotLines.includes(other), false, `${other} 파일럿 옵트인 줄에 도시 이름 하드코딩 금지`);
  }
  // 현판 내림 조회가 3차 3도시 테마까지 닿는다(avenueThemeFor)
  const bld = src("luoyang-buildings.js");
  assert.match(bld, /export function cityAvenueSignDrop\(layout, el\) \{\n  const theme = avenueThemeFor\(layout && layout\.id\);/);
  assert.equal(/luoyang/.test(src("city-dress.js")), false);
});

test("기존 8도시 회귀 0: 3차 확장 뒤에도 낙양·1차·2차 8도시 계획·지오메트리·등롱·충돌체 다이제스트가 그대로다", () => {
  for (const id of ["luoyang", "kaifeng", "xian", "hangzhou", "suzhou", "chengdu", "yangzhou", "nanjing"]) {
    const L = byId(id), th = themeOf(id), D = PRE_BATCH3_DIGESTS[id];
    const p = avenueStreetPlan(L, th), bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th), h = avenueHeroPart(p, th);
    assert.equal(sha(p), D.plan, `${id} 생활 계획 동일`);
    assert.equal(partSha(h), D.hero, `${id} 히어로 메시 동일`);
    assert.equal(sha(bp), D.bplan, `${id} 건물 변주 계획 동일`);
    assert.equal(partSha(g.part), D.bpart, `${id} 건물 메시 동일`);
    assert.equal(partSha(g.glow), D.glow, `${id} 창호 야광 동일`);
    assert.equal(sha(g.bulbs), D.bulbs, `${id} 건물 등롱 동일`);
    assert.equal(sha(g.colliders), D.colliders, `${id} 건물 충돌체 동일`);
  }
  // 3차 3도시 고정 다이제스트(결정론)
  for (const id of AVENUE_BATCH3_HUBS) {
    const L = byId(id), th = avenueThemeFor(id), D = BATCH3_DIGESTS[id];
    const p = avenueStreetPlan(L, th), bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th), h = avenueHeroPart(p, th);
    assert.equal(sha(p), D.plan, `${id} 생활 계획 고정`);
    assert.equal(partSha(h), D.hero, `${id} 히어로 메시 고정`);
    assert.equal(sha(bp), D.bplan, `${id} 건물 변주 계획 고정`);
    assert.equal(partSha(g.part), D.bpart, `${id} 건물 메시 고정`);
    assert.equal(sha(g.bulbs), D.bulbs, `${id} 건물 등롱 고정`);
    assert.equal(sha(g.colliders), D.colliders, `${id} 건물 충돌체 고정`);
    assert.deepEqual(avenueStreetPlan(L, th), p, `${id} 재실행 동일`);
    assert.deepEqual(avenueBuildingPlan(L, th), bp, `${id} 건물 변주 재실행 동일`);
  }
});

test("3차 3도시 지역색: 11도시 팔레트·차양·식물·등롱·건물 리듬·악센트가 모두 뚜렷하게 다르고 기존 8도시와 중복 0", () => {
  const sig = (th: any) => JSON.stringify({
    build: th.buildingPalettes.map((p: any) => [p.id, p.wall, p.trim, p.pillar, p.cloth, p.beam]),
    cycle: th.buildingCycle, accent: th.accent, stall: th.stallColors, plant: th.plantVariants.map((v: any) => v.kind),
    bloom: th.bloomColors, bulb: th.bulb, colors: [th.colors.vermilion, th.colors.stone, th.colors.tileDark],
  });
  const sigs = new Set(CITY_AVENUE_ALL_HUBS.map((id) => sig(avenueThemeFor(id))));
  assert.equal(sigs.size, 11, "11도시 시그니처 모두 다름");
  const allIds = CITY_AVENUE_ALL_HUBS.flatMap((id) => avenueThemeFor(id).buildingPalettes.map((p: any) => p.id));
  assert.equal(new Set(allIds).size, allIds.length, "팔레트 id 11도시 통틀어 고유(33종)");
  assert.equal(allIds.length, 33);
  const allAccents = new Set(CITY_AVENUE_ALL_HUBS.map((id) => avenueThemeFor(id).accent));
  assert.equal(allAccents.size, 11, "악센트 11종 모두 다름(낙양 null 포함)");
  const stallArrays = new Set(CITY_AVENUE_ALL_HUBS.map((id) => JSON.stringify(avenueThemeFor(id).stallColors)));
  assert.equal(stallArrays.size, 11, "차양 팔레트 11도시 모두 다름");
  // 도시별 요구 색조 (brief)
  for (const c of [0x3f5f7a, 0xe0a83a, 0xa63224]) assert.ok(avenueThemeFor("wuhan").stallColors.includes(c), `무한 청회·호박금·짙은 주홍 차양 ${c.toString(16)}`);
  assert.equal(avenueThemeFor("wuhan").colors.vermilion, 0xa63224, "무한 짙은 주홍 기둥");
  for (const c of [0xb23a22, 0x8a4a2a, 0x3a3632, 0xc98a3a]) assert.ok(avenueThemeFor("chongqing").stallColors.includes(c), `중경 주홍·등갈색·묵철·황토 차양 ${c.toString(16)}`);
  for (const c of [0x8fc4bc, 0xf0f0e8, 0x9cb8d0]) assert.ok(avenueThemeFor("jinan").stallColors.includes(c), `제남 옥청·석회백·연하늘 차양 ${c.toString(16)}`);
  assert.equal(avenueThemeFor("jinan").colors.tileDark, 0x4f6a80, "제남 연하늘 유광 기와 톤");
  assert.ok(avenueThemeFor("jinan").tileLift >= 0.16, "제남 유광 기와 밝기");
  // 식물 변주(기존 8도시와 조합까지 다르다)
  assert.deepEqual(avenueThemeFor("wuhan").plantVariants.map((v: any) => v.kind), ["lotus", "chrysanthemum", "bamboo"]);
  assert.deepEqual(avenueThemeFor("chongqing").plantVariants.map((v: any) => v.kind), ["plum", "peony", "bamboo"]);
  assert.deepEqual(avenueThemeFor("jinan").plantVariants.map((v: any) => v.kind), ["lotus", "bamboo", "chrysanthemum"]);
  assert.equal(avenueThemeFor("wuhan").accent, "harbor-amber");
  assert.equal(avenueThemeFor("chongqing").accent, "cliff-lantern");
  assert.equal(avenueThemeFor("jinan").accent, "spring-mist");
  assert.equal(avenueThemeFor("wuhan").buildingCycle.includes("two-story"), true);
  // 등롱 색 — 무한 호박금↔주홍, 중경 붉은 제등 강조, 제남 석회백↔옥청 (서로 다름)
  assert.notDeepEqual(avenueThemeFor("wuhan").bulb, avenueThemeFor("chongqing").bulb);
  assert.notDeepEqual(avenueThemeFor("chongqing").bulb, avenueThemeFor("jinan").bulb);
  assert.notDeepEqual(avenueThemeFor("jinan").bulb, avenueThemeFor("wuhan").bulb);
  assert.ok(avenueThemeFor("chongqing").bulb.red < 0xff4000, "중경 붉은 제등이 가장 붉다");
  for (const id of CITY_AVENUE_ALL_HUBS) {
    for (const v of BUILDING_VARIANTS) assert.ok(avenueThemeFor(id).buildingCycle.includes(v), `${id} 변주 ${v} 포함`);
  }
  // 실제 계획에 지역색이 반영된다
  for (const id of AVENUE_BATCH3_HUBS) {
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
  const pW = avenueStreetPlan(byId("wuhan"), avenueThemeFor("wuhan"));
  const pC = avenueStreetPlan(byId("chongqing"), avenueThemeFor("chongqing"));
  const pJ = avenueStreetPlan(byId("jinan"), avenueThemeFor("jinan"));
  const gC = avenueBuildingPart(avenueBuildingPlan(byId("chongqing"), avenueThemeFor("chongqing")), avenueThemeFor("chongqing"));
  // 무한: 장강 나루 상업·다관 — 탁자·의자가 넉넉하고 좌판이 활기차다
  assert.ok(pW.tables.length >= 25 && pW.chairs.length >= 50, `무한 다관 탁자/의자 ${pW.tables.length}/${pW.chairs.length}`);
  assert.ok(pW.tables.length > pC.tables.length, "무한 다관 탁자 > 중경");
  assert.ok(pW.stalls.length >= 10, `무한 좌판 ${pW.stalls.length}`);
  // 중경: 붉은 등롱이 처마에 달리고 산성 포목·찻집 거리 — 악센트가 건물마다 붉은 제등 2기를 단다
  const redC = gC.bulbs.filter((b: any) => b.red === true).length;
  assert.ok(gC.bulbs.length >= 100, `중경 건물 등롱 ${gC.bulbs.length}`);
  assert.ok(redC >= 100, `중경 건물 붉은 제등 ${redC}개`);
  assert.ok(redC >= avenueBuildingPlan(byId("chongqing"), avenueThemeFor("chongqing")).buildings.length * 1.5, "중경 건물 대부분에 붉은 제등 2기");
  assert.ok(pC.stalls.length >= 20, `중경 포목점 좌판 ${pC.stalls.length}`);
  // 제남: 두 대로(x=-117.6 폭 25.2 · x=190.4 폭 22.4) 모두 등롱 줄·패루·석등·소품이 들어선다
  const axesJ = axesOf(byId("jinan"), avenueThemeFor("jinan"));
  assert.deepEqual(axesJ.map((a: any) => a.x), [-117.6, 190.4]);
  assert.equal(pJ.arches.length, 4, `제남 패루 4기 ${pJ.arches.length}`);
  for (const ax of axesJ) {
    const str = pJ.strings.filter((s: any) => Math.min(Math.abs(s.x0 - ax.x), Math.abs(s.x1 - ax.x)) < ax.w / 2 + 4);
    assert.ok(str.length >= 6, `제남 대로 ${ax.x} 등롱 줄 ${str.length}`);
    assert.ok(pJ.arches.filter((a: any) => Math.abs(a.x - ax.x) < 0.01).length === 2, `제남 대로 ${ax.x} 패루 2기`);
    const lane = planItems(pJ).filter((q: any) => Math.abs(q.x - ax.x) < ax.w / 2 + 0.5 && q.tag !== "post" && q.tag !== "stoneLantern");
    assert.ok(lane.length >= 40, `제남 대로 ${ax.x} 생활 소품 ${lane.length}`);
    assert.ok(pJ.stoneLanterns.filter((l: any) => Math.abs(l.x - ax.x) < ax.w / 2 + 4).length >= 12, `제남 대로 ${ax.x} 석등`);
  }
  assert.ok(pJ.stalls.length >= 25, `제남 좌판 ${pJ.stalls.length}`);
});

test("3차 3도시 생활화: 결정론적이고 핵심 구성(등롱 줄·패루·석정·게시판·차양·식물)이 모두 있다", () => {
  for (const id of AVENUE_BATCH3_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const a = avenueStreetPlan(L, th), b = avenueStreetPlan(L, th);
    assert.deepEqual(a, b, `${id} 재실행 동일`);
    assert.equal(a.version, th.version);
    const c = a.counts, axes = axesOf(L, th);
    assert.ok(axes.length >= 1, `${id} 대로 축`);
    if (id === "jinan") assert.equal(axes.length, 2, "제남 두 대로"); else assert.equal(axes.length, 1, `${id} 한 대로`);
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
    for (const bl of a.bulbs) assert.ok(bl.y >= 1.4, `${id} 발광체 높이 ${bl.y}`);
    // 패루 기둥은 각 대로 밖(가장자리 + 0.5m 이상)
    for (const ar of a.arches) {
      const ax = axes.find((q: any) => Math.abs(q.x - ar.x) < 0.01) || axes[0];
      assert.ok(Math.abs(ar.pillarX) >= ax.w / 2 + 0.5, `${id} 패루 기둥 도로 밖 ${ar.pillarX} / ${ax.w}`);
      assert.ok(Math.abs(ar.x - ax.x) <= 0.01, `${id} 패루는 대로 축 위`);
    }
  }
});

test("3차 3도시 생활화: 대로·골목 가운데 통행로(≥9.0m)·NPC·도착지·출구·경계 침범 0, 도시 경계 안", () => {
  for (const id of AVENUE_BATCH3_HUBS) {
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

test("3차 3도시 건물 변주: 문 앞 통행로·다른 건물·경계·기둥 보호 구역·현판 앞 부피 침범 0", () => {
  for (const id of AVENUE_BATCH3_HUBS) {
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

// ── 겹처마 현판: signDrop 0.4 + ray-triangle 가림 0 (1·2차 검증을 3차 3도시로 확장) ──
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

test("3차 3도시 겹처마 현판: 열린 겹처마 건물에 signDrop 0.4, 대표 카메라 9종 × 9시선 ray-triangle 가림 0", () => {
  const INK_TOP_OFF = 0.16, INK_BOTTOM_OFF = 0.605;
  const cams: [string, number, number, number, number][] = [
    ["기본 24°·9.5", 24, 9.5, 3.44, 0], ["멀리 24°·9.5", 24, 9.5, 12, 0], ["근접 22°·7", 22, 7, 3.44, 0],
    ["정면 10°·11", 10, 11, 3.44, 0], ["수평 0°·9.5", 0, 9.5, 1.0, 0], ["비스듬 24°·9.5", 24, 9.5, 3.44, 2.3],
    ["위 40°·9.5", 40, 9.5, 3.44, 0], ["위 45°·9.5", 45, 9.5, 2.0, 0], ["올려다보기 -25°·9.5", -25, 9.5, 3.44, 0],
  ];
  for (const id of AVENUE_BATCH3_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th);
    const deOpen = bp.buildings.filter((b: any) => b.variant === "double-eave" && b.open && b.sign);
    assert.ok(deOpen.length >= 3, `${id} 열린 겹처마 건물 ${deOpen.length}`);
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

// ── 무한 황학루 보호: 건물 발자국·기단·경사로·5층 파일 무변경 ──────────────────────────
test("무한 황학루 보호: 보호 구역·기단 테라스·진입 경사로에 소품·충돌체·장식 정점 0, 황학루는 건물 변주 제외, 보호 4파일 바이트 동일", () => {
  const L = byId("wuhan"), th = avenueThemeFor("wuhan");
  const p = avenueStreetPlan(L, th), bp = avenueBuildingPlan(L, th), g = avenueBuildingPart(bp, th), h = avenueHeroPart(p, th);
  const yc: any = L.elements.find((e: any) => e.sign === "황학루");
  assert.ok(yc, "황학루 요소 존재");
  assert.equal(yc.x, 179.2); assert.equal(yc.z, -156.8); assert.equal(yc.landmark, true);
  assert.equal(yc.kind, "hall");
  // 1) 황학루는 랜드마크라 건물 변주 대상에서 빠진다 — 외관·5층 발코니·계단을 건드리지 않는다
  assert.equal(isVariantHall(yc), false);
  assert.equal(bp.buildings.some((b: any) => b.sign === "황학루" || (Math.abs(b.x - 179.2) < 0.01 && Math.abs(b.z + 156.8) < 0.01)), false, "황학루는 변주 계획에 없다");
  // 2) 보호 구역(황학루 발자국 + 4m): 소품·충돌체·장식 정점 0
  const P = WUHAN_YELLOW_CRANE_PROTECT;
  assert.ok(P.minX <= 179.2 - 14 - 2 && P.maxX >= 179.2 + 14 + 2, "보호 구역이 건물 폭(x±14)을 덮는다");
  assert.ok(P.minZ <= -156.8 - 22.4 - 2 && P.maxZ >= -156.8 + 22.4 + 2, "보호 구역이 건물 깊이(z±22.4)를 덮는다");
  const inProt = (x: number, z: number, r = 0) => x > P.minX - r && x < P.maxX + r && z > P.minZ - r && z < P.maxZ + r;
  for (const q of planItems(p)) assert.equal(inProt(q.x, q.z, q.r), false, `황학루 보호 소품 ${q.tag}@${q.x},${q.z}`);
  for (const c of p.colliders) {
    const r = c.type === "circle" ? c.r : Math.max(c.w, c.d) / 2;
    assert.equal(inProt(c.x, c.z, r), false, `황학루 보호 충돌체 ${c.x},${c.z}`);
  }
  for (const pos of [h.pos, g.part.pos]) {
    for (let i = 0; i < pos.length; i += 3) assert.equal(inProt(pos[i], pos[i + 2], 0), false, `황학루 보호 장식 정점 ${pos[i]},${pos[i + 2]}`);
  }
  // 3) 기단 테라스(179.2,-95.2 · 162.4×218.4)와 진입 경사로(78.4,-67.2 · 39.2×22.4): 소품·대로 충돌체 0
  const terrace = L.elements.find((e: any) => e.kind === "terrace" && e.x === 179.2);
  const ramp = L.elements.find((e: any) => e.kind === "ramp" && e.x === 78.4);
  assert.ok(terrace && ramp, "황학루 기단·진입 경사로 요소");
  const inRect = (e: any, x: number, z: number, r = 0) => Math.abs(x - e.x) < e.w / 2 + r && Math.abs(z - e.z) < e.d / 2 + r;
  for (const q of planItems(p)) {
    assert.equal(inRect(terrace, q.x, q.z, q.r), false, `황학루 테라스 소품 ${q.tag}@${q.x},${q.z}`);
    assert.equal(inRect(ramp, q.x, q.z, q.r), false, `황학루 경사로 소품 ${q.tag}@${q.x},${q.z}`);
  }
  for (const c of p.colliders) assert.equal(inRect(terrace, c.x, c.z, 1) || inRect(ramp, c.x, c.z, 1), false, `황학루 테라스·경사로 충돌체 ${c.x},${c.z}`);
  // 4) 무한 대로는 황학루 서쪽(x=-11.2) 장강 나루 대로 — 보호 구역과 겹치지 않는다
  const axes = axesOf(L, th);
  assert.deepEqual(axes.map((a: any) => a.x), [-11.2]);
  assert.ok(axes[0].x + axes[0].w / 2 < P.minX, "대로와 황학루 보호 구역 분리");
  // 5) 보호 4파일은 바이트 하나도 바뀌지 않았다
  assert.equal(fileSha("src/game/wuhan-yellow-crane.js"), "0e9eeb8d2f1102d3ca19bdd95734c73e7225682c94c0ec6da10b1c9c674600b9");
  assert.equal(fileSha("src/game/multifloor-core.js"), "ce65c17791b01c6d495faf585ac5f967796c7ddbce99045ae45aa5a79a8a02e4");
  assert.equal(fileSha("src/game/vista-core.js"), "78748efe3795c52312d8505e4732fba30c915ce62b682cb0aab4f831c710ce7b");
  assert.equal(fileSha("src/game/vista-scene.js"), "9fe29a051b9c82c7d159f3523ca1bd3020a76a6d1c730bedcd9afd580ce954ba");
});

// ── 제남 운하-전각: PR #103 상속 확인 ────────────────────────────────────────────────
test("제남 운하 위 전각(산동마방) 실내 dry 보행: 물구역 도려내기 상속 + 마루 위 dry·운하는 수영 유지", () => {
  const L = byId("jinan");
  const canal = L.elements.find((e: any) => e.kind === "canal");
  const canalRect = { minX: canal.x - canal.w / 2, maxX: canal.x + canal.w / 2, minZ: canal.z - canal.d / 2, maxZ: canal.z + canal.d / 2 };
  const openHalls = L.elements.filter((e: any) => e.kind === "hall" && e.sign && e.open !== false).map((e: any) => {
    const rot = e.rotationY || 0, swap = Math.abs(Math.round(Math.sin(rot))) === 1;
    const w = e.w || 8, d = e.d || 6;
    return { sign: e.sign, minX: e.x - (swap ? d : w) / 2, maxX: e.x + (swap ? d : w) / 2,
      minZ: e.z - (swap ? w : d) / 2, maxZ: e.z + (swap ? w : d) / 2 };
  });
  const overlapArea = (a: any, b: any) => Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)) *
    Math.max(0, Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ));
  const over = openHalls.filter((b: any) => overlapArea(b, canalRect) > 0.01);
  assert.deepEqual(over.map((b: any) => b.sign), ["산동마방"], "운하와 겹친 열린 전각은 산동마방 1채(PR #103 기준)");
  // hub-layout 이 열린 전각 발자국으로 물구역을 도려내는 PR #103 배선을 그대로 갖는다
  const hub = src("hub-layout.js");
  assert.match(hub, /const carved = carveWaterZonesByRects\(waterZones,\s*S\.openBuildings\.map\(\(b\) => \(\{ minX: b\.minX, maxX: b\.maxX, minZ: b\.minZ, maxZ: b\.maxZ \}\)\)\);/);
  assert.match(hub, /waterZones\.length = 0; waterZones\.push\(\.\.\.carved\);/);
  // 도려낸 뒤 산동마방 실내에는 물구역이 남지 않는다
  const zones = carveWaterZonesByRects([{ ...canalRect, surfaceY: 0.06, depth: 1.4 }], openHalls);
  for (const b of over) for (const z of zones) assert.ok(overlapArea(b, z) <= 1e-6, `${b.sign}: 물구역이 전각 안에 남음`);
  // 실내 마루(수면 +0.18)는 dry, 운하 바닥은 수영을 유지한다
  const floorY = 0.06 + 0.18;
  assert.equal(waterStateAt({ surfaceY: 0.06, depth: 1.4 }, { feetY: floorY, groundY: floorY }).mode, "dry");
  assert.equal(waterStateAt({ surfaceY: 0.06, depth: 1.4 }, { feetY: 0.06, groundY: -0.2 }).mode, "swim");
  // 제남 테마는 운하·전각·물 구역을 건드리지 않는다 — 도시 계획은 대로변 소품만 더한다
  const th = avenueThemeFor("jinan");
  const p = avenueStreetPlan(L, th);
  const inHall = (b: any, x: number, z: number, r = 0) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r;
  for (const q of planItems(p)) for (const b of over) assert.equal(inHall(b, q.x, q.z, q.r), false, `산동마방 실내 소품 ${q.tag}`);
});

// ── two-story 1층 실내 개방 (PR #103 상속) ─────────────────────────────────────────
test("3차 3도시 two-story 전부: 상층 콜라이더에 bottom 존재 — 1층 실내 머리 여유 2.5m 이상, bottom 없는 박스 0", () => {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  let total = 0;
  for (const id of AVENUE_BATCH3_HUBS) {
    const L = byId(id), th = avenueThemeFor(id);
    const bp = avenueBuildingPlan(L, th), part = avenueBuildingPart(bp, th);
    const twoStory = bp.buildings.filter((b: any) => b.variant === "two-story");
    total += twoStory.length;
    assert.ok(twoStory.length >= 5, `${id} two-story ${twoStory.length}채`);
    const boxes = part.colliders.filter((c: any) => c.type === "box");
    assert.equal(boxes.length, twoStory.length, `${id}: two-story 건물 수만큼 상층 콜라이더`);
    for (const b of twoStory) {
      const sy = Math.sin(b.rot), zc = -b.d * 0.03;
      const cx = b.x + zc * sy, cz = b.z + zc * Math.cos(b.rot);
      const c: any = boxes.find((x: any) => Math.abs(x.x - cx) < 0.02 && Math.abs(x.z - cz) < 0.02);
      assert.ok(c, `${id} ${b.sign || b.key}: two-story 상층 콜라이더 존재`);
      assert.equal(c.bottom, round2(b.baseY + b.h + TWO_STORY_UPPER_LIFT), `${id} ${b.sign || b.key}: bottom`);
      assert.equal(c.top, round2(b.baseY + b.h + TWO_STORY_UPPER_LIFT + TWO_STORY_UPPER_H + TWO_STORY_ROOF_TOP), `${id} ${b.sign || b.key}: top`);
      assert.ok(c.bottom - (b.baseY + 0.24) >= 2.5, `${id} ${b.sign || b.key}: 1층 머리 여유`);
    }
    assert.equal(boxes.filter((c: any) => c.bottom == null).length, 0, `${id}: bottom 없는 상층 박스 0`);
  }
  assert.ok(total >= 20, `3도시 two-story 합계 ${total}채`);
});

test("3차 파일럿 소스 계약: 새 텍스처 0장 · InstancedMesh · ?v= 0 · wind/캔버스/라벨 금지 · 도시 이름 하드코딩 0 · 삼각형 예산", () => {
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
  // 새 악센트 3종이 공용 건물 장식에 실제로 배선돼 있다
  const bld = src("luoyang-buildings.js");
  for (const accent of ["harbor-amber", "cliff-lantern", "spring-mist"]) assert.ok(bld.includes(`theme.accent === "${accent}"`), `악센트 ${accent}`);
  // 삼각형 예산: 인스턴스 < 180k(제남은 두 대로), 병합 히어로 < 24k, 건물 변주 < 90k
  for (const id of AVENUE_BATCH3_HUBS) {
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
    assert.ok(tris > 50000 && tris < 180000, `${id} 생활 소품 인스턴스 삼각형 ${tris}`);
    assert.ok(h.triangles > 5000 && h.triangles < 24000, `${id} 병합 히어로 삼각형 ${h.triangles}`);
    assert.ok(g.part.triangles > 20000 && g.part.triangles < 90000, `${id} 건물 변주 삼각형 ${g.part.triangles}`);
    assert.ok(p.bulbs.length >= 70 && p.bulbs.length <= 300, `${id} 등롱 발광체 ${p.bulbs.length}`);
    assert.ok(p.lights.length <= th.maxLights, `${id} 점광원 앵커 상한 ${p.lights.length} ≤ ${th.maxLights}`);
  }
});
