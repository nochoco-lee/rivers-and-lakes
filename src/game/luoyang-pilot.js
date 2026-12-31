// luoyang-pilot.js — 낙양 전용 생활화·건물 실루엣 파일럿 빌더 (2026-12-31, THREE 측)
// hub-layout.js 의 buildHubFromLayout 에서 `loc.id === "luoyang"` 일 때만 호출된다.
// 계획·지오메트리는 luoyang-street.js / luoyang-buildings.js(순수) 에서 나오고,
// 여기서는 InstancedMesh 묶음 + 정점색 공유 재질 Part 병합 메시로 씬에 굽기만 한다.
//  · 새 텍스처 0장(기존 mat 정점색 계열 + glowMat 만 사용) → VRAM 추가 없음.
//  · 드로우콜: InstancedMesh 16묶음 + 병합 메시 3장(거리 소품 / 건물 변주 / 창호 야광) 수준.
import { M } from "./state.js";
import { mat, glowMat, partToGeometry, registerLantern } from "./scene.js";
import { addCollider, addCircleCollider } from "./physics.js";
import { tagOccluderMesh } from "./occluder.js";
import {
  luoyangStreetPlan, streetPartGeometry, luoyangHeroPart,
  LUOYANG_STREET_VERSION,
} from "./luoyang-street.js";
import {
  luoyangBuildingPlan, luoyangBuildingPart, BUILDING_VARIANT_KO, LUOYANG_BUILDING_VERSION,
} from "./luoyang-buildings.js";

const VCOL = () => mat(0xffffff, true); // 정점색 공용 재질 (scene.js _matCache 캐시 항목) — 병합 메시용
// InstancedMesh 전용 정점색 재질: 비인스턴스 메시와 재질을 공유하면 이 three 빌드에서 instanceColor 가
// 무시되어 흰색으로 나온다(실측) — 인스턴스 메시끼리만 공유하는 별도 재질 1개를 쓴다.
// (색을 쓰는 인스턴스 메시와 안 쓰는 메시가 같은 재질을 공유하면 먼저 컴파일된 쪽 프로그램이
//  재사용되어 instanceColor 가 빠진다 — 그래서 두 재질로 나눈다.)
const _vcolInst = {};
const VCOL_INST = (colored) => {
  const key = colored ? "colored" : "plain";
  if (!_vcolInst[key]) {
    _vcolInst[key] = new THREE.MeshPhongMaterial({
      color: 0xffffff, flatShading: true, vertexColors: true, shininess: 7, specular: 0x1e1e26,
    });
    _vcolInst[key].userData.sharedMat = true;
  }
  return _vcolInst[key];
};
const BULB_AMBER = () => glowMat(0xffb24a, 0.95);
const BULB_RED = () => glowMat(0xff5a36, 0.9);
const GLOW_PANE = () => glowMat(0xffd9a0, 0.68);

function geoOf(part) {
  const geo = partToGeometry(part);
  geo.userData.shared = true;
  return geo;
}

function makeInstanced(items, geo, material, setup, { colors = null, castShadow = true, receiveShadow = true } = {}) {
  if (!items.length) return null;
  const inst = new THREE.InstancedMesh(geo, material, items.length);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  items.forEach((it, i) => {
    d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1);
    setup(it, d);
    d.updateMatrix(); inst.setMatrixAt(i, d.matrix);
    if (colors) { col.setHex(colors(it)); inst.setColorAt(i, col); }
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = castShadow; inst.receiveShadow = receiveShadow;
  if (typeof inst.computeBoundingSphere === "function") inst.computeBoundingSphere();
  else inst.frustumCulled = false;
  tagOccluderMesh(inst, "never");
  M.chunkGroup.add(inst);
  return inst;
}

function collidersOf(list) {
  for (const c of list) {
    if (c.type === "circle") addCircleCollider(c.x, c.z, c.r, c.top);
    else addCollider(c.x, c.z, c.w, c.d, c.top);
  }
}

// 레이아웃별 계획·지오메트리 캐시: 같은 레이아웃(정적 데이터)이면 재방문 때 다시 굽지 않는다.
// (지오메트리는 userData.shared 라 청크 unload 때 dispose 되지 않으므로, 매번 새로 굽으면 샌다)
const _geoCache = new WeakMap();

export function luoyangPilotGeometries(layout) {
  let c = _geoCache.get(layout);
  if (c) return c;
  const plan = luoyangStreetPlan(layout);
  const bplan = luoyangBuildingPlan(layout);
  if (!plan || !bplan) return null;
  const bp = luoyangBuildingPart(bplan);
  const parts = streetPartGeometry();
  const geo = {};
  for (const name of Object.keys(parts)) geo[name] = geoOf(parts[name]);
  c = { plan, bplan, bp, geo,
    heroGeo: geoOf(luoyangHeroPart(plan)),
    buildingGeo: geoOf(bp.part),
    glowGeo: bp.glow.pos.length ? geoOf(bp.glow) : null };
  _geoCache.set(layout, c);
  return c;
}

export function buildLuoyangPilot(layout, loc) {
  if (!loc || loc.id !== "luoyang" || !layout || layout.id !== "luoyang") return null;
  const cached = luoyangPilotGeometries(layout);
  if (!cached) return null;
  const { plan, bplan, bp, geo } = cached;
  const G = (name) => geo[name];
  const vcol = VCOL();          // 병합 메시(히어로·건물)
  const instPlain = VCOL_INST(false);   // 색 없는 InstancedMesh(기둥·밧줄·캡)
  const instMat = VCOL_INST(true);      // instanceColor 를 쓰는 InstancedMesh 묶음
  let meshes = 0;
  const add = (m) => { if (m) meshes++; return m; };

  // ---------- ① 대로 생활화: InstancedMesh 묶음 ----------
  // 가로등 기둥 · 밧줄
  add(makeInstanced(plan.posts, G("post"), instPlain, (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = it.rot; }));
  add(makeInstanced(plan.ropes, G("rope"), instPlain, (it, d) => {
    d.position.set(it.x, it.y, it.z); d.rotation.z = it.ang; d.scale.set(it.len, 1, 1);
  }, { castShadow: false }));
  // 등롱 발광체(호박/붉은) + 상하 나무 캡 — 건물 변주 등롱까지 합쳐 한 묶음
  const bulbsAll = plan.bulbs.concat(bp.bulbs.map((b) => ({ ...b, fromBuilding: true })));
  const amber = bulbsAll.filter((b) => !b.red), red = bulbsAll.filter((b) => b.red);
  const bulbSetup = (it, d) => { d.position.set(it.x, it.y, it.z); d.scale.setScalar(it.s || 1); };
  add(makeInstanced(amber, G("bulb"), BULB_AMBER(), bulbSetup, { castShadow: false }));
  add(makeInstanced(red, G("bulb"), BULB_RED(), bulbSetup, { castShadow: false }));
  add(makeInstanced(bulbsAll.filter((b) => b.cap), G("cap"), instPlain, bulbSetup, { castShadow: false }));
  // 시장 좌판 (천 4색 × 나무 틀)
  add(makeInstanced(plan.stalls, G("stallCloth"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.stalls, G("stallWood"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.wood }));
  // 술독 · 곡물 포대 · 나무 상자(쌓기 포함) · 도자기 항아리
  add(makeInstanced(plan.barrels, G("barrel"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot; d.scale.setScalar(it.s || 1);
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.sacks, G("sack"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.color }));
  const cratesAll = [];
  for (const c of plan.crates) {
    cratesAll.push(c);
    if (c.stack) cratesAll.push({ ...c, x: c.x + 0.08, z: c.z - 0.05, rot: c.rot + 0.5, s: (c.s || 1) * 0.78, y: 0.52, stack: false });
  }
  add(makeInstanced(cratesAll, G("crate"), instMat, (it, d) => {
    d.position.set(it.x, it.y || 0, it.z); d.rotation.y = it.rot; d.scale.setScalar(it.s || 1);
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.jars, G("jar"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.scale.setScalar(it.s || 1);
  }, { colors: (it) => it.color }));
  // 모란 덤불 · 꽃송이
  add(makeInstanced(plan.peonies, G("peonyLeaf"), instMat, (it, d) => {
    d.position.set(it.x, it.y || 0, it.z); d.rotation.y = it.rot; d.scale.setScalar(it.s || 1);
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.blooms, G("peonyBloom"), instMat, (it, d) => {
    d.position.set(it.x, it.y, it.z); d.scale.setScalar(it.s || 1);
  }, { colors: (it) => it.color, castShadow: false }));
  // 대나무 의자 · 탁자 · 손수레
  add(makeInstanced(plan.chairs, G("chair"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.tables, G("table"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.color }));
  add(makeInstanced(plan.carts, G("cart"), instMat, (it, d) => {
    d.position.set(it.x, 0, it.z); d.rotation.y = it.rot;
  }, { colors: (it) => it.color }));

  // 패루·석정·게시판·돌벤치·석등 몸체 — 정점색 병합 메시 1장
  const heroMesh = new THREE.Mesh(cached.heroGeo, vcol);
  heroMesh.castShadow = true; heroMesh.receiveShadow = true;
  tagOccluderMesh(heroMesh, "never");
  M.chunkGroup.add(heroMesh); meshes++;
  // 등롱 점광원 앵커(빈 Object3D → 글로우 점 + 가까운 것만 점광원 풀)
  for (const l of plan.lights) {
    const o = new THREE.Object3D();
    o.position.set(l.x, l.y, l.z);
    M.chunkGroup.add(o);
    registerLantern(o, l.color, l.strength, l.dist);
  }
  collidersOf(plan.colliders);

  // ---------- ② 건물 실루엣 다양화: 정점색 병합 메시 1장 (+ 창호 야광 1장) ----------
  const bMesh = new THREE.Mesh(cached.buildingGeo, vcol);
  bMesh.castShadow = true; bMesh.receiveShadow = true;
  tagOccluderMesh(bMesh, "never");
  M.chunkGroup.add(bMesh); meshes++;
  if (cached.glowGeo) {
    const gMesh = new THREE.Mesh(cached.glowGeo, GLOW_PANE());
    gMesh.castShadow = false; gMesh.receiveShadow = false;
    tagOccluderMesh(gMesh, "never");
    M.chunkGroup.add(gMesh); meshes++;
  }
  collidersOf(bp.colliders);

  // ---------- 보고용 통계 ----------
  const stats = {
    version: LUOYANG_STREET_VERSION, buildingVersion: LUOYANG_BUILDING_VERSION,
    drawMeshes: meshes,
    instanced: {
      posts: plan.posts.length, ropes: plan.ropes.length, bulbsAmber: amber.length, bulbsRed: red.length,
      caps: bulbsAll.filter((b) => b.cap).length, stalls: plan.stalls.length, barrels: plan.barrels.length,
      sacks: plan.sacks.length, crates: cratesAll.length, jars: plan.jars.length,
      peonies: plan.peonies.length, blooms: plan.blooms.length, chairs: plan.chairs.length,
      tables: plan.tables.length, carts: plan.carts.length,
    },
    merged: { heroTriangles: heroMesh.geometry.index.count / 3, buildingTriangles: bMesh.geometry.index.count / 3,
      glowTriangles: bp.glow.pos.length ? bp.glow.idx.length / 3 : 0 },
    street: plan.counts,
    arches: plan.arches.map((a) => ({ z: a.z, span: a.span })),
    strings: plan.strings.map((s) => s.z),
    lights: plan.lights.length, colliders: plan.colliders.length + bp.colliders.length,
    buildings: { total: bplan.buildings.length, variants: bplan.counts, variantKo: BUILDING_VARIANT_KO,
      palettes: bplan.palettes },
  };
  if (typeof window !== "undefined") window.__luoyangPilotStats = stats;
  return stats;
}
