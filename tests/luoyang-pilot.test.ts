// 낙양 대로 생활화·건물 실루엣 파일럿 검증 (2026-12-31)
// - 낙양 1곳에만 적용되고 나머지 28거점 계획/배치·city-dress 는 건드리지 않는다.
// - 대로·골목 가운데 통행 폭(≥9.0m)을 소품·충돌체가 침범하지 않는다.
// - 소품·건물 변주는 100% 결정론적이고, 건물 변주 4종이 고르게 분포한다.
// - 건물 장식 정점은 문 앞 통행로(|lx|<1.9, 0~3.2m, y<2.4)·다른 건물 발자국·도시 경계를 벗어나지 않는다.
// - (2026-12-31 폴리시) 문·간판 보호 구역(|lx|<3.0m, 문 앞 0~3.2m, y 0~h)에 기둥/수직 부재 침범 0.
// - 등롱 줄 밧줄은 24분할 매끈한 현수선, 머리 위 등롱은 중앙 시야(|x|<3.5m)를 비운다.
// - 메시는 InstancedMesh 묶음 + 정점색 병합 Part 로만 굽고(새 텍스처 0), 소스에 ?v= 하드코딩이 없다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cityDressPlan, isCityDressLayout } from "../src/game/city-dress.js";
import { luoyangStreetPlan, streetPartGeometry, luoyangHeroPart, ROPE_SEGMENTS, CENTER_CLEAR_HALF } from "../src/game/luoyang-street.js";
import {
  luoyangBuildingPlan, luoyangBuildingPart, BUILDING_VARIANTS, BUILDING_PALETTES, isVariantHall,
  DOOR_GUARD_HALF, PILLAR_MIN_X, doubleEavePillarXs, leanToPillarXs,
} from "../src/game/luoyang-buildings.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const ly: any = layouts.find((l) => l.id === "luoyang");
const others = layouts.filter((l) => l.id !== "luoyang");
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");

test("낙양 파일럿: 낙양 1곳에만 적용되고 나머지 28거점은 계획이 없다", () => {
  assert.equal(layouts.length, 29);
  assert.ok(ly);
  for (const l of others) {
    assert.equal(luoyangStreetPlan(l), null, `${l.id} 생활화 계획 없음`);
    assert.equal(luoyangBuildingPlan(l), null, `${l.id} 건물 변주 없음`);
  }
  const hub = src("hub-layout.js");
  assert.match(hub, /if \(loc && loc\.id === "luoyang"\) buildLuoyangPilot\(layout, loc\);/);
  assert.match(hub, /import \{ buildLuoyangPilot \} from "\.\/luoyang-pilot\.js";/);
  // 기존 도시 장식(city-dress)은 낙양 전용 분기를 갖지 않는다 — 다른 거점 동작 무변경
  assert.equal(/luoyang/.test(src("city-dress.js")), false);
  // 낙양 일반 도시 장식도 그대로 살아 있다(덮어쓰지 않음)
  assert.equal(isCityDressLayout(ly), true);
  const generic = cityDressPlan(ly, "luoyang");
  assert.ok(generic && generic.trees.length > 0 && generic.planters.length > 0);
});

test("낙양 생활화: 100% 결정론적이고 핵심 구성(등롱 줄·패루·모란·석정·게시판)이 모두 있다", () => {
  const a = luoyangStreetPlan(ly), b = luoyangStreetPlan(ly);
  assert.deepEqual(a, b, "재실행 동일");
  const c = a.counts;
  assert.ok(c.strings >= 10, `등롱 줄 ${c.strings}`);
  assert.ok(c.arches >= 1 && c.arches <= 2, `패루 ${c.arches}`);
  assert.ok(c.stalls >= 8, `시장 좌판 ${c.stalls}`);
  assert.ok(c.peonies >= 100 && c.blooms >= 250, `모란 ${c.peonies}/${c.blooms}`);
  assert.ok(c.barrels >= 15 && c.jars >= 15 && c.sacks >= 10 && c.crates >= 8, "술독·항아리·포대·상자");
  assert.ok(c.benches >= 10 && c.stoneLanterns >= 8, "돌벤치·석등");
  assert.ok(c.wells >= 2 && c.boards >= 2, "석정·게시판");
  assert.ok(c.lights >= 10 && c.lights <= 20, `점광원 앵커 ${c.lights}`);
  // 등롱 줄은 모두 머리 위(밧줄 ≥ 5.4m, 등롱 ≥ 4.8m) — 지상 충돌 0
  for (const s of a.strings) assert.ok(s.y0 - s.sag >= 5.4, `밧줄 높이 ${s.z}`);
  for (const b2 of a.bulbs) assert.ok(b2.y >= 1.4, `발광체 높이 ${b2.y}`);
  for (const r of a.ropes) for (const pt of r.points) assert.ok(pt[1] >= 5.4, `밧줄 점 높이 ${r.z}`);
  // 패루 들보는 차량·보행 높이 위 — 기둥은 대로 가장자리(±15.4m) 밖 잔디에 선다
  const aveHalfW = ly.roads.find((r: any) => r.x === 0 && r.w === 30.8 && r.d >= 400).w / 2;
  for (const ar of a.arches) assert.ok(Math.abs(ar.pillarX) >= aveHalfW + 0.5, "패루 기둥 도로 밖");
  // 좌표·개수가 직렬화 가능한 수치
  assert.equal(JSON.stringify(luoyangHeroPart(a).pos).length, JSON.stringify(luoyangHeroPart(b).pos).length);
});

test("낙양 생활화: 대로·골목 가운데 통행 폭(≥9.0m) 침범 0건 — 모든 소품·충돌체가 도로 가장자리 띠 안", () => {
  const p = luoyangStreetPlan(ly);
  const roads: any[] = ly.roads;
  const avenue = roads.find((r) => r.x === 0 && r.w === 30.8 && r.d >= 400);
  assert.ok(avenue);
  const aveHalf = avenue.w / 2;
  // 1) 대로 위 소품: 안쪽 가장자리가 중심에서 10.9m 이상 (가운데 21.8m 확보 ≥ 9.0m)
  let minInner = Infinity;
  const items: any[] = [];
  for (const s of p.stalls) items.push({ x: s.x, z: s.z, r: 1.0, tag: "stall" });
  for (const b of p.barrels) items.push({ x: b.x, z: b.z, r: 0.42, tag: "barrel" });
  for (const s of p.sacks) items.push({ x: s.x, z: s.z, r: 0.36, tag: "sack" });
  for (const c of p.crates) items.push({ x: c.x, z: c.z, r: 0.36, tag: "crate" });
  for (const j of p.jars) items.push({ x: j.x, z: j.z, r: 0.36, tag: "jar" });
  for (const q of p.peonies) items.push({ x: q.x, z: q.z, r: 0.55, tag: "peony" });
  for (const q of p.benches) items.push({ x: q.x, z: q.z, r: 0.9, tag: "bench" });
  for (const q of p.tables) items.push({ x: q.x, z: q.z, r: 0.5, tag: "table" });
  for (const q of p.chairs) items.push({ x: q.x, z: q.z, r: 0.3, tag: "chair" });
  for (const q of p.carts) items.push({ x: q.x, z: q.z, r: 1.0, tag: "cart" });
  for (const q of p.stoneLanterns) items.push({ x: q.x, z: q.z, r: 0.45, tag: "stoneLantern" });
  for (const q of p.wells) items.push({ x: q.x, z: q.z, r: 1.06, tag: "well" });
  for (const q of p.boards) items.push({ x: q.x, z: q.z, r: 1.3, tag: "board" });
  for (const q of p.posts) items.push({ x: q.x, z: q.z, r: 0.2, tag: "post" });
  for (const q of items) {
    // 대로(세로 띠) 위에 있으면?
    if (Math.abs(q.x) < aveHalf + 2 && q.z > avenue.z - avenue.d / 2 && q.z < avenue.z + avenue.d / 2) {
      minInner = Math.min(minInner, Math.abs(q.x) - q.r);
    }
  }
  assert.ok(minInner >= 10.9, `대로 가운데 최소 안쪽 가장자리 ${minInner.toFixed(2)}m (≥10.9)`);
  assert.ok(minInner * 2 >= 9.0, "대로 중앙 통행 폭 ≥ 9.0m");
  // 2) 골목(15~20m 도로) 위 소품: 중심선에서 4.5m 이상(가운데 ≥ 9.0m) 비운다
  const sideStreets = roads.filter((r) => {
    const mn = Math.min(r.w, r.d), mx = Math.max(r.w, r.d);
    return mn >= 14 && mn <= 22 && mx >= 300 && r !== avenue;
  });
  assert.ok(sideStreets.length >= 10);
  for (const q of items) {
    for (const r of sideStreets) {
      const onX = Math.abs(q.x - r.x) < r.w / 2 && Math.abs(q.z - r.z) < r.d / 2;
      if (!onX) continue;
      const off = Math.min(r.w, r.d) === r.d ? Math.abs(q.z - r.z) : Math.abs(q.x - r.x);
      assert.ok(off - q.r >= 4.5, `골목 중앙 ${r.x},${r.z} 소품 ${q.tag} off=${off.toFixed(2)}`);
    }
  }
  // 3) 충돌체도 같은 규칙: 도로 위에 있으면 가운데 통로(≥9.0m)를 막지 않는다
  for (const c of p.colliders) {
    const half = c.type === "circle" ? c.r : Math.min(c.w, c.d) / 2;
    if (Math.abs(c.x) < aveHalf && c.z > avenue.z - avenue.d / 2 && c.z < avenue.z + avenue.d / 2)
      assert.ok(Math.abs(c.x) - half >= 10.9, `충돌체 ${c.x},${c.z} 대로 중앙 침범`);
    for (const r of sideStreets) {
      if (Math.abs(c.x - r.x) < r.w / 2 && Math.abs(c.z - r.z) < r.d / 2) {
        const off = Math.min(r.w, r.d) === r.d ? Math.abs(c.z - r.z) : Math.abs(c.x - r.x);
        assert.ok(off - half >= 4.5, `충돌체 ${c.x},${c.z} 골목 중앙 침범 off=${off.toFixed(2)}`);
      }
    }
  }
  // 4) 충돌체는 NPC 스폰(1.8m)·travelPoint(9m)·스폰(6m)·출구(7m) 여유를 지킨다
  const tp = ly.travelPoint;
  for (const c of p.colliders) {
    const half = c.type === "circle" ? c.r : Math.hypot(c.w, c.d) / 2;
    assert.ok(Math.hypot(c.x - tp.x, c.z - tp.z) >= 9.0, `충돌체 ${c.x},${c.z} travelPoint 여유`);
    for (const sp of Object.values(ly.spawnPoints || {}) as any[])
      assert.ok(Math.hypot(c.x - sp.x, c.z - sp.z) >= 6.0, "스폰 여유");
    for (const ex of ly.exits) assert.ok(Math.hypot(c.x - ex.x, c.z - ex.z) >= 7.0, "출구 여유");
    for (const n of ly.npcs) assert.ok(Math.hypot(c.x - n.x, c.z - n.z) >= 1.8 - 1e-6, `NPC ${n.id} 자리 여유`);
  }
  // 5) 소품은 모두 도시 경계 안
  for (const q of items) assert.ok(q.x > ly.bounds.minX && q.x < ly.bounds.maxX && q.z > ly.bounds.minZ && q.z < ly.bounds.maxZ);
});

test("낙양 건물 변주: 4종이 고르게 분포하고 결정론적이며 성문 망루·탑은 건드리지 않는다", () => {
  const halls = ly.elements.filter((e: any) => e.kind === "hall");
  const gates = halls.filter((e: any) => e.zone === "gate" && !e.sign);
  const landmark = halls.filter((e: any) => e.landmark);
  assert.equal(gates.length, 12);
  assert.equal(landmark.length, 1);
  const bp = luoyangBuildingPlan(ly);
  const bp2 = luoyangBuildingPlan(ly);
  assert.deepEqual(bp, bp2, "재실행 동일");
  assert.equal(bp.buildings.length, halls.length - gates.length - landmark.length);
  assert.equal(bp.buildings.length, 92);
  for (const v of BUILDING_VARIANTS) {
    assert.ok(bp.counts[v] >= 15, `${v} 분포 ${bp.counts[v]}`);
    assert.ok(bp.counts[v] <= 30, `${v} 과밀 ${bp.counts[v]}`);
  }
  assert.equal(Object.keys(bp.counts).length, 4);
  assert.equal(Object.keys(bp.palettes).length, BUILDING_PALETTES.length);
  for (const b of bp.buildings) {
    assert.ok(BUILDING_VARIANTS.includes(b.variant));
    assert.ok(b.palette >= 0 && b.palette < BUILDING_PALETTES.length);
    assert.equal(b.landmark, undefined);
    assert.equal(b.zone === "gate" && !b.sign, false);
  }
  // 열린 건물·닫힌 건물 양쪽에 변주가 고루 섞인다
  const open = bp.buildings.filter((b: any) => b.open).length;
  assert.ok(open >= 50 && open <= 55, `열린 건물 ${open}`);
  for (const v of BUILDING_VARIANTS) {
    assert.ok(bp.buildings.some((b: any) => b.variant === v && b.open), `${v} 열린 건물`);
    assert.ok(bp.buildings.some((b: any) => b.variant === v && !b.open), `${v} 닫힌 건물`);
  }
  assert.equal(isVariantHall({ kind: "hall", landmark: true, x: 0, z: 0, w: 40, d: 40 }), false);
  assert.equal(isVariantHall({ kind: "stall", x: 0, z: 0 }), false);
});

test("낙양 건물 변주 지오메트리: 문 앞 통행로·다른 건물·도시 경계를 절대 침범하지 않는다", () => {
  const bp = luoyangBuildingPlan(ly);
  const g1 = luoyangBuildingPart(bp);
  const g2 = luoyangBuildingPart(luoyangBuildingPlan(ly));
  assert.equal(g1.part.pos.length, g2.part.pos.length);
  assert.ok(g1.part.pos.every((v: number, i: number) => v === g2.part.pos[i]), "지오메트리 결정론");
  assert.ok(g1.part.triangles > 10000 && g1.part.triangles < 80000, `삼각형 ${g1.part.triangles}`);
  assert.ok(g1.bulbs.length >= 60, `건물 등롱 ${g1.bulbs.length}`);

  const footprint = (el: any) => {
    const rot = el.rotationY || 0, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const w = el.w || 8, d = el.d || 6;
    return { minX: el.x - (c * w + s * d) / 2, maxX: el.x + (c * w + s * d) / 2,
      minZ: el.z - (s * w + c * d) / 2, maxZ: el.z + (s * w + c * d) / 2 };
  };
  const halls = ly.elements.filter((e: any) => ["hall", "inn_building", "den_building"].includes(e.kind));
  const fps = halls.map((e: any) => ({ e, fp: footprint(e) }));
  const pos = g1.part.pos;
  let corridor = 0, otherBld = 0, outBound = 0, maxY = -Infinity, minY = Infinity;
  const byKey = new Map(bp.buildings.map((b: any) => [`${b.x}|${b.z}`, b]));
  const roofCap = Math.max(...bp.buildings.map((b: any) => b.baseY + b.h + 6.0));
  let tooTall = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const wx = pos[i], wy = pos[i + 1], wz = pos[i + 2];
    if (wx < ly.bounds.minX || wx > ly.bounds.maxX || wz < ly.bounds.minZ || wz > ly.bounds.maxZ) outBound++;
    maxY = Math.max(maxY, wy); minY = Math.min(minY, wy);
    if (wy > roofCap) tooTall++;
    for (const g of bp.buildings) {
      const co = Math.round(Math.cos(g.rot)), si = Math.round(Math.sin(g.rot));
      const dx = wx - g.x, dz = wz - g.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co, lyy = wy - g.baseY;
      if (Math.abs(lx) < 1.9 && lz >= g.d / 2 - 0.01 && lz <= g.d / 2 + 3.2 && lyy < 2.4) corridor++;
    }
    for (const { e, fp } of fps) {
      if (wx > fp.minX + 0.02 && wx < fp.maxX - 0.02 && wz > fp.minZ + 0.02 && wz < fp.maxZ - 0.02) {
        if (!byKey.has(`${e.x}|${e.z}`)) otherBld++;
      }
    }
  }
  assert.equal(corridor, 0, "문 앞 통행로 침범 정점 0");
  assert.equal(otherBld, 0, "다른 건물 발자국 침범 정점 0");
  assert.equal(outBound, 0, "도시 경계 밖 정점 0");
  assert.equal(tooTall, 0, "과도한 높이 0");
  assert.ok(minY >= -0.01, `땅 밑 장식 없음 minY=${minY}`);
  assert.ok(maxY <= Math.max(...bp.buildings.map((b: any) => b.baseY + b.h)) + 5.5, `최고점 ${maxY}`);
  // 충돌체: 주랑 기둥(겹처마)·2층 몸체만 — 문 앞 1.9m 안에는 없다
  for (const c of g1.colliders) {
    for (const g of bp.buildings) {
      const co = Math.round(Math.cos(g.rot)), si = Math.round(Math.sin(g.rot));
      const dx = c.x - g.x, dz = c.z - g.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co;
      if (Math.abs(lx) < 2.1 && lz > g.d / 2 && lz < g.d / 2 + 3.4) assert.fail(`건물 충돌체 문 앞: ${g.sign}`);
    }
  }
});

test("낙양 파일럿 메시: InstancedMesh 묶음 + 정점색 병합(새 텍스처 0) · ?v= 하드코딩 0", () => {
  const pilot = src("luoyang-pilot.js");
  const street = src("luoyang-street.js");
  const bld = src("luoyang-buildings.js");
  // InstancedMesh 사용: makeInstanced 호출 15개 이상, 종류별 1묶음
  const instCalls = (pilot.match(/add\(makeInstanced\(/g) || []).length;
  assert.ok(instCalls >= 15, `InstancedMesh 묶음 ${instCalls}`);
  assert.match(pilot, /new THREE\.InstancedMesh\(/);
  // 새 텍스처/캔버스 없음 — 기존 정점색 공유 재질(mat) + glowMat 만 사용
  for (const [name, s] of [["luoyang-pilot.js", pilot], ["luoyang-street.js", street], ["luoyang-buildings.js", bld]] as const) {
    assert.equal(/CanvasTexture|texturedMat|signBoard\(|label\(/.test(s), false, `${name}: 새 텍스처 금지`);
    assert.equal(/\?v=/.test(s), false, `${name}: ?v= 하드코딩 금지`);
  }
  assert.equal(/\?v=/.test(src("hub-layout.js")), false);
  // 지오메트리 삼각형 예산(모바일): 생활 소품 Instanced < 110k, 병합 히어로(밧줄 관 포함) < 12k
  const p = luoyangStreetPlan(ly);
  const per = streetPartGeometry();
  const map: any = { posts: ["post"], stalls: ["stallCloth", "stallWood"], barrels: ["barrel"],
    sacks: ["sack"], crates: ["crate"], jars: ["jar"], peonies: ["peonyLeaf"], blooms: ["peonyBloom"],
    chairs: ["chair"], tables: ["table"], carts: ["cart"] };
  let tris = p.bulbs.length * per.bulb.triangles + p.bulbs.filter((b: any) => b.cap).length * per.cap.triangles;
  for (const k of Object.keys(map)) for (const g of map[k]) tris += p[k].length * per[g].triangles;
  assert.ok(tris < 110000, `생활 소품 삼각형 ${tris}`);
  const hero = luoyangHeroPart(p);
  assert.ok(hero.triangles > 8500 && hero.triangles < 12000, `병합 히어로 삼각형 ${hero.triangles} (밧줄 관 포함)`);
  // 불 켜지는 것은 발광체·창호뿐, 소품 본체는 정적(바람 재질 없음)
  assert.equal(/windMat|windBox/.test(pilot + street + bld), false);
});

test("낙양 폴리시 2-1: 문·간판 보호 구역(|lx|<3.0m, 문 앞 0~3.2m, y 0~h)에 기둥·수직 부재 침범 0", () => {
  const bp = luoyangBuildingPlan(ly);
  const g = luoyangBuildingPart(bp);
  // (1) 기둥 목록 계약: double-eave 주랑 기둥 · lean-to 차양 기둥 모두 |lx| ≥ 3.5m (보호 구역 3.4m + 여유)
  const de = bp.buildings.filter((b: any) => b.variant === "double-eave");
  const lt = bp.buildings.filter((b: any) => b.variant === "lean-to");
  assert.equal(de.length, 23); assert.equal(lt.length, 23);
  for (const b of de) {
    const xs = doubleEavePillarXs(b.w);
    assert.ok(xs.length >= 2, `double-eave ${b.sign || b.key} 기둥 ${xs.length}`);
    for (const x of xs) assert.ok(Math.abs(x) >= PILLAR_MIN_X && Math.abs(x) >= DOOR_GUARD_HALF, `double-eave ${b.w} 기둥 x=${x}`);
  }
  for (const b of lt) {
    const awW = Math.min(b.w * 0.8, 20);
    const xs = leanToPillarXs(awW);
    assert.ok(xs.length >= 2, `lean-to ${b.sign || b.key} 기둥 ${xs.length}`);
    for (const x of xs) assert.ok(Math.abs(x) >= PILLAR_MIN_X && Math.abs(x) >= DOOR_GUARD_HALF, `lean-to ${b.w} 기둥 x=${x}`);
  }
  // 좁은 건물(가상 w=8)은 안쪽/전체 기둥을 생략해 문·현판을 비운다
  assert.deepEqual(doubleEavePillarXs(8), []);
  assert.deepEqual(leanToPillarXs(6), []);
  // (2) 생성 정점 전수 검사: 보호 구역(|lx|<3.0, lz d/2~d/2+3.2, 0≤y≤h)에서 수직으로 1m 이상
  //     이어지는 부재(기둥·벽기둥)가 하나도 없다. 수평 깃발·처마 띠·현판·등롱 팔은 수직 스팬 < 1m 라 제외된다.
  const pos = g.part.pos;
  const violation: string[] = [];
  for (const b of bp.buildings) {
    const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
    const cols = new Map<string, { xsum: number; zsum: number; n: number; minY: number; maxY: number }>();
    for (let i = 0; i < pos.length; i += 3) {
      const wx = pos[i], wy = pos[i + 1], wz = pos[i + 2];
      const dx = wx - b.x, dz = wz - b.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co, lyy = wy - b.baseY;
      if (Math.abs(lx) >= 3.0) continue;
      if (lz < b.d / 2 - 0.02 || lz > b.d / 2 + 3.2) continue;
      if (lyy < -0.02 || lyy > b.h + 0.02) continue;
      const k = `${Math.round(lx * 5)}|${Math.round(lz * 5)}`; // 0.2m 칸
      let c = cols.get(k);
      if (!c) { c = { xsum: 0, zsum: 0, n: 0, minY: Infinity, maxY: -Infinity }; cols.set(k, c); }
      c.xsum += lx; c.zsum += lz; c.n++; c.minY = Math.min(c.minY, lyy); c.maxY = Math.max(c.maxY, lyy);
    }
    for (const c of cols.values()) {
      const span = c.maxY - c.minY;
      if (span >= 1.0) violation.push(`${b.sign || b.key}(${b.variant}) lx=${(c.xsum / c.n).toFixed(2)} lz=${(c.zsum / c.n).toFixed(2)} span=${span.toFixed(2)}`);
    }
  }
  assert.deepEqual(violation, [], `보호 구역 수직 부재 침범: ${violation.slice(0, 5).join(" / ")}`);
  // (3) 충돌체(겹처마 주랑 기둥)도 보호 구역 밖
  for (const c of g.colliders) {
    for (const b of bp.buildings) {
      const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
      const dx = c.x - b.x, dz = c.z - b.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co;
      if (Math.abs(lx) < 3.0 && lz > b.d / 2 && lz < b.d / 2 + 3.2) assert.fail(`건물 충돌체 보호 구역: ${b.sign || b.key}`);
    }
  }
  // (4) gable-shop 현판: 처마에 가리지 않게 살짝 앞·아래 — 닫힌 상가 현판이 벽면(zf)보다 0.3m 이상 앞,
  //     박공 밑면은 기존 처마(h+0.2)보다 위(h+0.45 이상)에서 시작한다.
  const bld = src("luoyang-buildings.js");
  assert.match(bld, /const baseY = h \+ 0\.5;/);
  assert.match(bld, /lp\.box\(2\.5, 0\.72, 0\.09, 0x2a1e14, 0, h - 0\.58, zf \+ 0\.36\)/);
  const closedGable = bp.buildings.filter((b: any) => b.variant === "gable-shop" && (!b.open || !b.sign));
  assert.ok(closedGable.length >= 1);
  for (const b of closedGable) {
    const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
    let maxFront = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      const wx = pos[i], wy = pos[i + 1], wz = pos[i + 2];
      const dx = wx - b.x, dz = wz - b.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co, lyy = wy - b.baseY;
      if (Math.abs(lx) <= 1.35 && lyy >= b.h - 1.0 && lyy <= b.h - 0.15 && lz > b.d / 2 - 0.1 && lz < b.d / 2 + 1.0)
        maxFront = Math.max(maxFront, lz);
    }
    assert.ok(maxFront >= b.d / 2 + 0.3, `닫힌 gable-shop 현판 앞으로 ${maxFront}`);
  }
});

test("낙양 폴리시 2-2/2-3: 24분할 매끈한 현수선 밧줄 + 정면 시야 중앙(|x|<3.5m) 등롱 회피", () => {
  const p = luoyangStreetPlan(ly);
  // (1) 밧줄: 줄마다 하나의 연속 현수선 — 24분할(25점) 이상, 연속 세그먼트 꺾임이 아주 작다(계단 현상 0)
  assert.equal(p.ropes.length, p.strings.length, "밧줄은 줄마다 1개 곡선");
  assert.equal(p.ropes.length, 14);
  assert.ok(ROPE_SEGMENTS >= 24);
  for (const r of p.ropes) {
    assert.equal(r.seg, ROPE_SEGMENTS);
    assert.equal(r.points.length, ROPE_SEGMENTS + 1);
    assert.equal(r.points[0][2], r.z);
    let maxTurn = 0;
    let prevAng = null;
    let minY = Infinity, minI = -1;
    for (let k = 0; k < r.points.length; k++) {
      const [x, y] = r.points[k];
      // 현수선 식과 일치 (처짐 sag, 중앙 최저)
      const t = k / ROPE_SEGMENTS;
      assert.ok(Math.abs(x - (r.x0 + (r.x1 - r.x0) * t)) <= 0.011);
      assert.ok(Math.abs(y - (r.y0 - r.sag * (1 - (2 * t - 1) ** 2))) <= 0.011);
      if (y < minY) { minY = y; minI = k; }
      if (k > 0) {
        const a = Math.atan2(y - r.points[k - 1][1], x - r.points[k - 1][0]);
        if (prevAng != null) maxTurn = Math.max(maxTurn, Math.abs(a - prevAng));
        prevAng = a;
      }
    }
    assert.equal(minI, ROPE_SEGMENTS / 2, `최저점 중앙 ${r.z}`);
    assert.ok(minY >= 5.4, `밧줄 최저 높이 ${minY}`);
    assert.ok(maxTurn < 0.05, `밧줄 꺾임 ${maxTurn.toFixed(4)}rad (${r.z})`);
  }
  // 8토막 직선 인스턴스 폐기: 인스턴스 지오메트리에 rope 없음 + 히어로 병합에 Part.tube 로 굽는다
  const per: any = streetPartGeometry();
  assert.equal(per.rope, undefined, "밧줄 인스턴스 지오메트리 폐기");
  const street = src("luoyang-street.js");
  const pilot = src("luoyang-pilot.js");
  assert.match(street, /p\.tube\(rope\.points, 0\.016, 0x3a2c20, \{ seg: 4, caps: false, side: \[0, 0, 1\] \}\)/);
  assert.equal(/makeInstanced\(plan\.ropes/.test(pilot), false, "밧줄 InstancedMesh 폐기");
  assert.equal(/parts\.rope\b/.test(street), false);
  // (2) 머리 위 매단 등롱·발광체는 모두 |x| ≥ 3.5m — 정면 3시점 중앙 시야를 비운다
  assert.equal(CENTER_CLEAR_HALF, 3.5);
  const overhead = p.bulbs.filter((b: any) => !b.stone);
  assert.equal(overhead.length, p.strings.length * 6 + p.arches.length * 4, `머리 위 등롱 ${overhead.length}`);
  for (const b of overhead) assert.ok(Math.abs(b.x) >= CENTER_CLEAR_HALF, `중앙 등롱 ${b.x} (${b.z})`);
  for (const s of p.strings) assert.equal(s.bulbs, 6, `줄당 등롱 ${s.bulbs}`);
  // 줄 중앙(0m)에는 등롱 없음: 가장 가까운 두 등롱이 좌우 대칭
  const s0 = p.strings[0];
  const bs0 = p.bulbs.filter((b: any) => b.z === s0.z && !b.stone).map((b: any) => b.x).sort((a: number, b: number) => a - b);
  assert.deepEqual(bs0.map((x: number) => Math.abs(x) >= 3.5), [true, true, true, true, true, true]);
  assert.ok(bs0[2] < -5 && bs0[3] > 5, `중앙 빈 폭 ${bs0[2]}~${bs0[3]}`);
});
