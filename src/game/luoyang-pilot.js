// luoyang-pilot.js — 대도시 대로 생활화 공용 파일럿 빌더 (THREE 측)
// 낙양 파일럿(2026-12-31)을 도시 테마(city-themes.js) 주입형으로 확장했다(2027-01-01 1차 개봉·서안·항주).
//  · hub-layout.js 의 buildHubFromLayout 에서 낙양은 buildLuoyangPilot(=낙양 테마), 1차 3도시는
//    buildCityAvenuePilot 을 부른다(city-avenue-pilot.js 가 공개 진입점).
//  · 계획·지오메트리는 luoyang-street.js / luoyang-buildings.js(순수) 에서 나오고,
//    여기서는 InstancedMesh 묶음 + 정점색 공유 재질 Part 병합 메시로 씬에 굽기만 한다.
//  · 새 텍스처 0장(기존 mat 정점색 계열 + glowMat 만 사용) → VRAM 추가 없음.
//  · 드로우콜: InstancedMesh 16묶음(+항주 식물 변주) + 병합 메시 3장(거리 소품 / 건물 변주 / 창호 야광) 수준.
import { M } from "./state.js";
import { mat, glowMat, partToGeometry, registerLantern } from "./scene.js";
import { addCollider, addCircleCollider } from "./physics.js";
import { tagOccluderMesh } from "./occluder.js";
import { LUOYANG_THEME, avenueThemeFor } from "./city-themes.js";
import {
  avenueStreetPlan, avenueHeroPart, streetPartGeometry, LUOYANG_STREET_VERSION,
} from "./luoyang-street.js";
import {
  avenueBuildingPlan, avenueBuildingPart, BUILDING_VARIANT_KO, LUOYANG_BUILDING_VERSION,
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
// 등롱 발광 재질 — 도시 테마 색(밤낮 발광은 scene.js updateGlowMaterials 가 맡는다)
const BULB_AMBER = (theme) => glowMat(theme.bulb.amber, 0.95);
const BULB_RED = (theme) => glowMat(theme.bulb.red, 0.9);
const GLOW_PANE = (theme) => glowMat(theme.glowPane.color, theme.glowPane.intensity);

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
    // bottom 이 있는 충돌체(2층 주루 상층 몸체)는 옥상 위 구간에만 막힌다 — 1층 실내 개방
    if (c.type === "circle") addCircleCollider(c.x, c.z, c.r, c.top);
    else addCollider(c.x, c.z, c.w, c.d, c.top, c.bottom != null ? { bottom: c.bottom } : {});
  }
}

// 레이아웃별 계획·지오메트리 캐시: 같은 레이아웃(정적 데이터)이면 재방문 때 다시 굽지 않는다.
// (지오메트리는 userData.shared 라 청크 unload 때 dispose 되지 않으므로, 매번 새로 굽으면 샌다)
const _geoCache = new WeakMap();

export function cityAvenueGeometries(layout, theme = avenueThemeFor(layout && layout.id)) {
  if (!layout || !theme || layout.id !== theme.id) return null;
  let c = _geoCache.get(layout);
  if (c) return c;
  const plan = avenueStreetPlan(layout, theme);
  const bplan = avenueBuildingPlan(layout, theme);
  if (!plan || !bplan) return null;
  const bp = avenueBuildingPart(bplan, theme);
  const parts = streetPartGeometry(theme);
  const geo = {};
  for (const name of Object.keys(parts)) geo[name] = geoOf(parts[name]);
  c = { plan, bplan, bp, geo, theme,
    heroGeo: geoOf(avenueHeroPart(plan, theme)),
    buildingGeo: geoOf(bp.part),
    glowGeo: bp.glow.pos.length ? geoOf(bp.glow) : null };
  _geoCache.set(layout, c);
  return c;
}

/** 낙양 파일럿 호환 래퍼. */
export function luoyangPilotGeometries(layout) {
  if (!layout || layout.id !== "luoyang") return null;
  return cityAvenueGeometries(layout, LUOYANG_THEME);
}

export function buildCityAvenuePilot(layout, loc, theme = avenueThemeFor(loc && loc.id)) {
  if (!loc || !theme || loc.id !== theme.id || !layout || layout.id !== theme.id) return null;
  const cached = cityAvenueGeometries(layout, theme);
  if (!cached) return null;
  const { plan, bplan, bp, geo } = cached;
  const G = (name) => geo[name];
  const vcol = VCOL();          // 병합 메시(히어로·건물)
  const instPlain = VCOL_INST(false);   // 색 없는 InstancedMesh(기둥·밧줄·캡)
  const instMat = VCOL_INST(true);      // instanceColor 를 쓰는 InstancedMesh 묶음
  let meshes = 0;
  const add = (m) => { if (m) meshes++; return m; };

  // ---------- ① 대로 생활화: InstancedMesh 묶음 ----------
  // 가로등 기둥 (밧줄은 매끈한 현수선 Part.tube 로 히어로 병합 메시에 함께 굽는다 — 인스턴스 8토막 봉 폐기)
  add(makeInstanced(plan.posts, G("post"), instPlain, (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = it.rot; }));
  // 등롱 발광체(호박/붉은) + 상하 나무 캡 — 건물 변주 등롱까지 합쳐 한 묶음
  const bulbsAll = plan.bulbs.concat(bp.bulbs.map((b) => ({ ...b, fromBuilding: true })));
  const amber = bulbsAll.filter((b) => !b.red), red = bulbsAll.filter((b) => b.red);
  const bulbSetup = (it, d) => { d.position.set(it.x, it.y, it.z); d.scale.setScalar(it.s || 1); };
  add(makeInstanced(amber, G("bulb"), BULB_AMBER(theme), bulbSetup, { castShadow: false }));
  add(makeInstanced(red, G("bulb"), BULB_RED(theme), bulbSetup, { castShadow: false }));
  add(makeInstanced(bulbsAll.filter((b) => b.cap), G("cap"), instPlain, bulbSetup, { castShadow: false }));
  // 시장 좌판 (도시 테마 차양 색 × 나무 틀)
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
  // 식물 변주(모란/국화/연꽃·대나무·매화): 변주별 잎(줄기) InstancedMesh 1묶음 + 꽃 1묶음
  const plantVariants = Math.max(1, (theme.plantVariants || []).length);
  const leafSetup = (it, d) => {
    d.position.set(it.x, it.y || 0, it.z); d.rotation.y = it.rot; d.scale.setScalar(it.s || 1);
  };
  for (let v = 0; v < plantVariants; v++) {
    const suffix = v === 0 ? "" : `_${v}`;
    const leafs = plan.peonies.filter((it) => (it.v || 0) === v);
    const blooms = plan.blooms.filter((it) => (it.v || 0) === v);
    if (leafs.length) add(makeInstanced(leafs, G(`peonyLeaf${suffix}`), instMat, leafSetup, { colors: (it) => it.color }));
    if (blooms.length && G(`peonyBloom${suffix}`)) add(makeInstanced(blooms, G(`peonyBloom${suffix}`), instMat, (it, d) => {
      d.position.set(it.x, it.y, it.z); d.scale.setScalar(it.s || 1);
    }, { colors: (it) => it.color, castShadow: false }));
  }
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
    const gMesh = new THREE.Mesh(cached.glowGeo, GLOW_PANE(theme));
    gMesh.castShadow = false; gMesh.receiveShadow = false;
    tagOccluderMesh(gMesh, "never");
    M.chunkGroup.add(gMesh); meshes++;
  }
  collidersOf(bp.colliders);

  // ---------- 보고용 통계 ----------
  const stats = {
    city: theme.id, theme: theme.id,
    version: theme.id === "luoyang" ? LUOYANG_STREET_VERSION : theme.version,
    buildingVersion: theme.id === "luoyang" ? LUOYANG_BUILDING_VERSION : theme.buildingVersion,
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
  if (typeof window !== "undefined") {
    (window.__cityAvenuePilotStats = window.__cityAvenuePilotStats || {})[theme.id] = stats;
    if (theme.id === "luoyang") window.__luoyangPilotStats = stats;
  }
  return stats;
}

/** 낙양 파일럿 호환 래퍼 — 낙양 테마 그대로(픽셀 동일). */
export function buildLuoyangPilot(layout, loc) {
  if (!loc || loc.id !== "luoyang" || !layout || layout.id !== "luoyang") return null;
  return buildCityAvenuePilot(layout, loc, LUOYANG_THEME);
}
