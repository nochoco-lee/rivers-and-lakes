// hub-templates.js — 거점 타입 템플릿 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js";
import { addGroundPatch, box, cyl, glowMat, label, mat, registerLantern, scene, signBoard, partToGeometry } from "./scene.js";
import { waterMat, scaleWaterUV } from "./water.js";
import { mountainPeak } from "./landforms.js";
import { hubPeakColliderParts } from "./landform-shape.js";
import { windMat } from "./wind.js";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js";
import { AssetManager, PINE_NEAR_LOD, ROCK_LOD } from "./assets.js";
import { addCollider, addCircleCollider, addPlatform, addRamp, addRotatedPlatform, addWaterZone } from "./physics.js";
import { ROOF_EAVE_OVER, roofPlatformStrips } from "./roof-platforms.js";
import { bamboo, makeNpc, tree } from "./characters.js";
import { inferNpcJob } from "./rules.js";
import { assignSchedules } from "./schedule.js";
import { Part } from "./geom.js";
import { curvedRoof } from "./roof.js";
import { occluderSnapshot, tagNewOccluderMeshes, tagOccluder, tagOccluderMesh } from "./occluder.js";
import { addBuildingAO } from "./building-ao.js";
import { buildInterior } from "./hub-interiors.js";
import { doorZoneOf } from "./wall-clearance.js";
import { buildLandmarkTiers } from "./courtyard-kits.js";
import { openHallWallHeight, openHallSignLayout, SIGN_BACKING_H, SIGN_BACKING_D, SIGN_PLANE_H, VBOARD_W, VBOARD_H, VBOARD_D } from "./sign-clearance.js";

// ---------- 거점 템플릿 모델링 (Phase 3 1차) ----------
// 전부 손으로 만들지 않고 타입별 템플릿 + 거점별 팔레트/간판/NPC로 구성한다.
// 거점 씬은 청크 단위로 로드/언로드하고, 시뮬레이션 상태(평판/은원/조사/의뢰)는 전역 유지.
export const SECT_PALETTE = { // 문파별 색감
  shaolin: [0xb8a888, 0x8a6a3a, 0x6a8a4a], wudang: [0xd8dcc8, 0x4a6a6a, 0x4e7a5a],
  huashan: [0xe0d8c8, 0x5a6a7a, 0x5a7a4a], emei: [0xdcc8d8, 0x6a5a7a, 0x4e8a6a],
  kunlun: [0xe8ecf0, 0x5a7a9a, 0x9ab8c8], kongtong: [0xd8c8a8, 0x7a6a4a, 0x6a7a4a],
  qingcheng: [0xcfe0c8, 0x4a7a5a, 0x3e7a44], diancang: [0xd8d0c0, 0x6a7a8a, 0x5a8a6a],
};
// kind: 절차 텍스처 종류. 물 평면은 kind=null로 넘겨 단색을 유지한다.
export function groundPlane(w, d, color, x = 0, z = 0, y = 0, kind = "ground") {
  const isWater = kind === null;
  const shared = kind
    ? texturedMat(kind, color, w / TEXTURE_TILE_METERS[kind], d / TEXTURE_TILE_METERS[kind], true)
    : waterMat(color);
  // 지면/수면 평면은 길·테라스·연무장 아래 깔리는 바탕이다. polygonOffset으로
  // 깊이를 뒤로 밀어, 몇 cm 차이로 겹친 표면과 번갈아 이기는 깜빡임을 막는다.
  const material = shared.clone();
  material.polygonOffset = true;
  material.polygonOffsetFactor = 2;
  material.polygonOffsetUnits = 2;
  material.userData = { ...shared.userData, sharedMat: false, sharedMap: true };
  const segX = Math.min(28, Math.max(1, Math.round(w / 4)));
  const segZ = Math.min(28, Math.max(1, Math.round(d / 4)));
  const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
  if (isWater) scaleWaterUV(geo, w, d);
  else addGroundPatch(geo, Math.round(x * 3 + z * 7 + w), 0.17);
  const g = new THREE.Mesh(geo, material);
  g.userData.groundPlane = true;
  tagOccluderMesh(g, "never"); // 지면·물 평면은 반투명 대상이 아니다
  g.rotation.x = -Math.PI / 2; g.position.set(x, y, z); g.receiveShadow = true;
  M.chunkGroup.add(g); return g;
}
// 곡선 기와 지붕 (열린 건물 + 에셋 로드 전 전각). 같은 크기는 지오메트리를,
// 같은 색은 재질을 공유한다 (거점 하나에 수백 채).
const roofGeos = new Map(), roofMats = new Map();
function roofGeometry(w, d, h) {
  const key = `${w}|${d}|${h}`;
  if (!roofGeos.has(key)) {
    const tile = new Part(), wood = new Part();
    curvedRoof(tile, wood, { W: w, D: d, eaveY: h + 0.2, ridgeY: h + 1.25, over: ROOF_EAVE_OVER, lift: 0.36,
      ribGap: 0.66, ribSteps: 3, cols: 6, rows: 4, ribR: 0.1, rafters: false, beasts: false });
    for (const s of [-1, 1]) { // 처마 받침 보: 벽과 지붕 사이를 메운다
      wood.box(w + 0.3, 0.26, 0.24, 0x5f3f24, 0, h + 0.03, s * d / 2);
      wood.box(0.24, 0.26, d + 0.3, 0x5f3f24, s * w / 2, h + 0.03, 0);
      wood.box(w + 0.32, 0.07, 0.26, 0x3a6a62, 0, h - 0.11, s * d / 2);
    }
    roofGeos.set(key, [tile, wood].map((part) => {
      const geo = partToGeometry(part); geo.userData.shared = true; return geo;
    }));
  }
  return roofGeos.get(key);
}
function roofMaterial(color) {
  if (!roofMats.has(color)) {
    const m = new THREE.MeshPhongMaterial({ color, vertexColors: true, shininess: 12, specular: 0x202028 });
    m.userData.sharedMat = true;
    roofMats.set(color, m);
  }
  return roofMats.get(color);
}
// 기와 색은 어두운 팔레트가 많아 골이 읽히도록 조금 밝힌다
export function tileColor(hex) {
  const lift = (shift) => {
    const v = (hex >> shift) & 255;
    return Math.round(v + (255 - v) * 0.14) << shift;
  };
  return lift(16) | lift(8) | lift(0);
}
export function addRoof(w, d, h, roofColor) {
  const [tile, wood] = roofGeometry(w, d, h);
  return [[tile, tileColor(roofColor)], [wood, 0xffffff]].map(([geo, color]) => {
    const m = new THREE.Mesh(geo, roofMaterial(color));
    tagOccluderMesh(m, "shell");
    m.castShadow = true; m.receiveShadow = true;
    M.chunkGroup.add(m);
    return m;
  });
}

// 지붕 밟기 플랫폼: 곡선 지붕(처마 h+0.2, 용마루 h+1.25)을 따라 스트립으로 나눈다.
// 스트립 범위는 처마 끝까지 덮는다 (roof-platforms.js — 벽 바깥 처마에서
// 지붕을 뚫고 떨어지던 버그 수정). roofRect가 있으면 실내 천장 착지를 막는다.
export function addRoofPlatforms(x, z, w, d, baseY, h, rot90 = false, roofRect = null, over = undefined) {
  for (const p of roofPlatformStrips(x, z, w, d, baseY, h, rot90, roofRect, over))
    addPlatform(p.x, p.z, p.w, p.d, p.top, { roofRect: p.roofRect });
}
// 창호 창 (닫힌 건물용): 틀 + 격자살 + 창호지
export function latticeWindow(x, y, z, w = 1.0, hgt = 1.1, lit = false) {
  const before = occluderSnapshot(M.chunkGroup);
  const DARK = 0x4a3826;
  const pane = box(w, hgt, 0.07, lit ? 0xffd9a0 : 0xe8dcc0, x, y, z);
  if (lit) pane.material = glowMat(0xffd9a0, 0.7);
  box(w + 0.12, 0.09, 0.1, DARK, x, y + hgt / 2, z + 0.02);
  box(w + 0.12, 0.09, 0.1, DARK, x, y - hgt / 2, z + 0.02);
  box(0.09, hgt, 0.1, DARK, x - w / 2, y, z + 0.02);
  box(0.09, hgt, 0.1, DARK, x + w / 2, y, z + 0.02);
  for (const off of [-w / 4, 0, w / 4]) box(0.04, hgt, 0.09, DARK, x + off, y, z + 0.04);
  for (const off of [-hgt / 4, hgt / 4]) box(w, 0.04, 0.09, DARK, x, y + off, z + 0.04);
  tagNewOccluderMeshes(M.chunkGroup, before, "shell");
}
// 건물 규모 상향 (docs/roadside-inn.md, spec-review 17번): 이름 있는 건물은
// 실내가 좁다는 피드백에 따라 평면 1.25배를 목표로 한다. 템플릿 거점은
// 간격이 검증되는 곳부터 적용했고(도시 8x6→10x7 등), 레이아웃 도시는 블록
// 셀(약 10m)이 꽉 차 있어 제자리 확대 시 길·이웃과 겹치므로 재생성+그래픽
// 트랙 조율 뒤로 미뤘다 (BUILDING_SCALE_PLAN, roadside-inn.js).
export function building(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts = {}) {
  // 이름이 붙은 건물은 문이 열려 들어갈 수 있다 (opts.open=false로만 닫는다)
  if (signText && opts.open !== false)
    return openBuilding(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts);
  const g = new THREE.Group(); g.position.set(x, baseY, z); g.userData.occluderGroup = true; M.chunkGroup.add(g);
  if (opts.ao !== false) addBuildingAO(x, z, w, d, h, baseY, opts.rotationY || 0);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const neverMeshes = [
    box(w + 0.7, 0.3, d + 0.7, 0x9a8a76, 0, 0.02, 0, M.chunkGroup, "stone"),
  ]; // 기단은 외피가 아니다
  box(w, h, d, wallColor, 0, h / 2, 0, M.chunkGroup, "wall");
  box(w + 0.14, 0.42, d + 0.14, 0x5f3f24, 0, 0.32, 0, M.chunkGroup, "wood"); // 하부 목재 띠
  for (const sx of [-1, 1]) { // 모서리 기둥 + 주춧돌 + 공포
    cyl(0.16, 0.19, h, 0xa03a2a, sx * (w / 2 - 0.05), h / 2, d / 2 + 0.08, M.chunkGroup, 10);
    cyl(0.27, 0.33, 0.3, 0x9a8a76, sx * (w / 2 - 0.05), 0.15, d / 2 + 0.08, M.chunkGroup, 10);
    box(0.55, 0.2, 0.55, 0x4a3826, sx * (w / 2 - 0.05), h - 0.12, d / 2 + 0.08);
  }
  addRoof(w, d, h, roofColor);
  // 문: 틀 + 문짝 + 문살 + 고리 + 계단
  box(1.34, 2.12, 0.1, 0x54381f, 0, 1.06, d / 2 + 0.03);
  for (const sx of [-1, 1]) {
    box(0.58, 1.98, 0.12, 0x6a4a2e, sx * 0.3, 0.99, d / 2 + 0.06, M.chunkGroup, "wood");
    box(0.44, 0.5, 0.05, 0x54381f, sx * 0.3, 1.55, d / 2 + 0.13);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 12), mat(0xd9b13d));
    ring.position.set(sx * 0.14, 1.05, d / 2 + 0.16); g.add(ring);
    for (let i = 0; i < 3; i++) // 문 못 장식
      cyl(0.035, 0.035, 0.05, 0xd9b13d, sx * 0.3, 0.5 + i * 0.55, d / 2 + 0.14, M.chunkGroup, 7)
        .rotation.x = Math.PI / 2;
  }
  neverMeshes.push(
    box(1.7, 0.16, 0.7, 0x9a8a76, 0, 0.08, d / 2 + 0.42, M.chunkGroup, "stone"),
    box(1.45, 0.16, 0.5, 0xb8a888, 0, 0.22, d / 2 + 0.3, M.chunkGroup, "stone"));
  if (w >= 6) {
    latticeWindow(-w / 4 - 0.4, 1.85, d / 2 + 0.03, 1.05, 1.15, false);
    latticeWindow(w / 4 + 0.4, 1.85, d / 2 + 0.03, 1.05, 1.15, true);
  } else latticeWindow(w / 4 + 0.3, 1.8, d / 2 + 0.03, 0.85, 1.0, false);
  tagOccluder(g, "shell"); // 벽·지붕·문·창문·기둥만
  for (const m of neverMeshes) tagOccluderMesh(m, "never");
  M.chunkGroup = saved;
  // 닫힌 건물도 rotationY(90도 단위)만큼 시각 그룹이 돌아간다. 충돌체와
  // 지붕 플랫폼을 함께 돌리지 않으면 짧은쪽 벽 바깥 처마 띠만 비어
  // 지붕에서 떨어진다 (2027-01-02 재제보: 긴쪽은 안 떨어지고 짧은쪽만).
  const rot90 = Math.abs(Math.round(Math.sin(opts.rotationY || 0))) === 1;
  addCollider(x, z, rot90 ? d : w, rot90 ? w : d, baseY + h);
  addRoofPlatforms(x, z, w, d, baseY, h, rot90);
  if (signText) {
    const board = signBoard(signText, Math.min(w * 0.5, 3.2), 0.72);
    board.position.set(0, h - 0.62, d / 2 + 0.24);
    board.userData.keepWithAsset = true;
    tagOccluder(board, "never");
    g.add(board);
    const lb = label(signText, "#ffd75e");
    lb.position.set(0, h + 0.3, d / 2 + 1.1); lb.scale.set(2.4, 0.6, 1);
    lb.userData.keepWithAsset = true;
    tagOccluder(lb, "never");
    g.add(lb);
  }
  // 전각 에셋(8x6 기준)을 건물 크기에 맞춰 스케일 교체. 충돌/플랫폼은 그대로.
  AssetManager.place("hall", g, { scale: [w / 8, (h + 0.9) / 5.3, d / 6],
    tint: { wall: wallColor, roof: tileColor(roofColor) }, shareTint: true });
  return g;
}
// ---------- 열린 건물 (2026-12-27 사용자 지시) ----------
// "이름이 붙은 건물은 문이 열려 있어야 한다. 물론 많은 건물들은 아직 문이 닫혀 있겠지만."
// 간판(sign)이 있는 hall은 문이 열린 채로 서 있고, 안으로 들어가 내부 NPC와
// 상호작용할 수 있다. 이름 없는 건물은 닫힌 문 + 통짜 충돌로 남는다.
// 문은 로컬 +z 면에 있고 rotationY(90도 단위)로 거리 쪽을 향하게 돌린다.
// 내부 가구는 facility 종류별로 배치되며 전부 충돌이 있다.
// 솔리드한 hall 에셋은 문을 막으므로 열린 건물에는 얹지 않는다.
export function facilityOfSign(signText) {
  const s = signText || "";
  const table = [
    [/객잔|주막|여각/, "inn"], [/주루|주점|반당|재당|공양당/, "restaurant"], [/다관|다루|차루|차정|다정/, "tea"],
    [/표국/, "bureau"], [/관아|현아|관청/, "office"], [/약방|의원/, "pharmacy"],
    [/대장간|철방/, "smithy"], [/기루|기방/, "gisaeng"], [/도박|노름/, "gambling"],
    [/암시장|뒷거래/, "blackmarket"], [/포목/, "cloth"], [/비단|견직/, "silk"],
    [/서점|서고|장서|학당|사숙/, "book"], [/전당|전포/, "pawn"], [/창고|곳간/, "warehouse"],
    [/역참|마방/, "station"], [/사당|사찰|폐사/, "shrine"], [/객당|막사|분타|민가/, "house"],
    [/상점|잡화|미곡|어항|어포|과일|점심포|계화고|증병|화과|쌀고|호병/, "shop"],
  ];
  for (const [re, f] of table) if (re.test(s)) return f;
  return "shop";
}
const FACILITY_ACCENT = { // 기둥/등 색: 홍등가는 붉게, 관아는 엄숙하게
  gisaeng: 0xc23a4a, gambling: 0x8a2a3a, blackmarket: 0x5a3a6a,
  office: 0x3a4a6a, inn: 0xa03a2a, restaurant: 0xa03a2a, tea: 0x4a7a5a,
};
export function openBuilding(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts = {}) {
  const facility = opts.facility || facilityOfSign(signText);
  const rotY = opts.rotationY || 0;
  const cos = Math.round(Math.cos(rotY)), sin = Math.round(Math.sin(rotY));
  // 랜드마크 탑(뇌봉탑·황학루 등): 지상 1층만 열린 전각으로 두고, 위로 누각 층·처마·상륜을 올린다.
  // (예전에는 26m짜리 통짜 상자 벽이라 거대한 노란 빈 상자처럼 보였다)
  const pagoda = !!opts.pagoda && h >= 12;
  const hWall = openHallWallHeight(h, pagoda);
  const g = new THREE.Group();
  g.position.set(x, baseY, z); g.rotation.y = rotY;
  g.userData.occluderGroup = true; g.userData.staticBatch = true; M.chunkGroup.add(g);
  if (opts.ao !== false) addBuildingAO(x, z, w, d, hWall, baseY, rotY);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const accent = FACILITY_ACCENT[facility] ?? 0x7a4a32;
  // lamps:false — 폐사찰처럼 버려진 건물: 문 앞 등롱·실내 불빛·창호 불빛을 모두 끈다.
  // 기본(true)이라 거점의 999개 열린 건물은 그대로다.
  const lit = opts.lamps !== false;
  const winColor = lit ? 0xffd9a0 : 0x2f343c;
  const winGlow = lit ? 0.75 : 0.08;
  const WOODC = 0x8a6a48, DARK = 0x4a3826;
  // 로컬 박스 → 월드 AABB 충돌 (90도 단위 회전이라 축이 맞는다). opts는 addCollider 로 그대로 (step·bottom 등)
  const colLocal = (lx, lz, lw, ld, top, opts) => {
    const wx = x + lx * cos + lz * sin, wz = z - lx * sin + lz * cos;
    const swap = Math.abs(sin) === 1;
    addCollider(wx, wz, swap ? ld : lw, swap ? lw : ld, baseY + top, opts);
  };
  // 로컬 발판 → 월드 걷기 발판 (대청·제단 단상처럼 걸어 올라서는 낮은 바닥)
  const platLocal = (lx, lz, lw, ld, top) => {
    const wx = x + lx * cos + lz * sin, wz = z - lx * sin + lz * cos;
    const swap = Math.abs(sin) === 1;
    addPlatform(wx, wz, swap ? ld : lw, swap ? lw : ld, baseY + top, { step: true });
  };
  // 기단(돌 받침) + 바닥은 외피가 아니다 (실내 마루까지 투명해지지 않게)
  tagOccluderMesh(
    box(w + 0.7, 0.3, d + 0.7, 0x9a8a76, 0, 0.02, 0, M.chunkGroup, "stone"),
    "never");
  tagOccluderMesh(
    box(w - 0.1, 0.08, d - 0.1, 0xb09a78, 0, 0.2, 0, M.chunkGroup, "wood"),
    "never"); // 실내 마루
  const shellBefore = occluderSnapshot(g);
  // 문·현판·문기둥·등롱·세로 간판 치수 한 벌 (sign-clearance.js — 현판을 가리지 않는 상호 여유)
  const L = openHallSignLayout(w, d, hWall, { signDrop: opts.signDrop || 0 });
  // 벽: 뒷벽·옆벽 통짜, 앞벽은 문 구멍 + 인방
  const t = 0.35, doorW = L.doorW, doorH = L.doorH;
  const wallSeg = (lw, ld, lx, lz) => { box(lw, hWall, ld, wallColor, lx, hWall / 2, lz, M.chunkGroup, "wall"); colLocal(lx, lz, lw, ld, hWall); };
  wallSeg(w, t, 0, -d / 2 + t / 2);
  wallSeg(t, d, -w / 2 + t / 2, 0);
  wallSeg(t, d, w / 2 - t / 2, 0);
  const segW = (w - doorW) / 2;
  wallSeg(segW, t, -(doorW / 2 + segW / 2), d / 2 - t / 2);
  wallSeg(segW, t, doorW / 2 + segW / 2, d / 2 - t / 2);
  box(doorW, hWall - doorH, t, wallColor, 0, doorH + (hWall - doorH) / 2, d / 2 - t / 2, M.chunkGroup, "wall"); // 인방
  // 열린 문짝: 경첩을 축으로 바깥쪽으로 활짝 젖혀져 있다
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * doorW / 2, 0, d / 2);
    hinge.rotation.y = side * 2.35;
    g.add(hinge);
    const hs = M.chunkGroup; M.chunkGroup = hinge;
    box(doorW / 2, doorH, 0.09, 0x6a4a2e, -side * doorW / 4, doorH / 2, 0, M.chunkGroup, "wood");
    box(doorW / 2 - 0.15, 0.5, 0.11, 0x54381f, -side * doorW / 4, doorH - 0.45, 0); // 문살
    M.chunkGroup = hs;
    // 문기둥: 문틀 위로 머리만 조금 올리고 가로 현판 아랫변 아래에서 끝난다 (현판 관통 0)
    const doorPillarH = L.pillarH;
    cyl(L.pillarR, L.pillarR, doorPillarH, accent, side * L.pillarX, doorPillarH / 2, L.pillarZ); // 문기둥
    colLocal(side * L.pillarX, L.pillarZ, 0.3, 0.3, hWall);
  }
  // 모서리 기둥 + 창 (불빛이 새는 창호)
  for (const sx of [-1, 1]) {
    cyl(0.15, 0.15, hWall, accent, sx * (w / 2 - 0.1), hWall / 2, d / 2 + 0.1);
    cyl(0.26, 0.32, 0.3, 0x9a8a76, sx * (w / 2 - 0.1), 0.15, d / 2 + 0.1); // 주춧돌
    box(0.55, 0.2, 0.55, DARK, sx * (w / 2 - 0.1), hWall - 0.12, d / 2 + 0.1); // 공포 받침
    if (segW > 1.7) {
      const wx = sx * (doorW / 2 + segW / 2);
      box(1.0, 1.05, 0.07, winColor, wx, 1.75, d / 2 + 0.03).material = glowMat(winColor, winGlow);
      box(1.06, 0.09, 0.09, DARK, wx, 2.3, d / 2 + 0.03);
      box(1.06, 0.09, 0.09, DARK, wx, 1.2, d / 2 + 0.03);
      // 창호 살 (격자 문양)
      for (const off of [-0.25, 0, 0.25]) box(0.045, 1.05, 0.09, DARK, wx + off, 1.75, d / 2 + 0.05);
      box(1.0, 0.045, 0.09, DARK, wx, 1.75, d / 2 + 0.05);
    }
    box(0.07, 1.0, 0.95, winColor, sx * (w / 2 + 0.02), 1.75, 0).material = glowMat(winColor, winGlow); // 옆창
  }
  if (pagoda) { // 1층 외벽: 넓은 면마다 창호와 붉은 기둥을 리듬감 있게 채운다
    const doorHalf = doorW / 2 + 1.4;
    const existWin = doorW / 2 + segW / 2; // 기존 정면 창 위치
    for (const sz of [-1, 1]) {
      const n = Math.max(2, Math.floor((w - 4.8) / 2.7));
      for (let i = 0; i <= n; i++) {
        const px = -(w / 2 - 2.4) + ((w - 4.8) * i) / n;
        if (sz === 1 && (Math.abs(px) < doorHalf || Math.abs(Math.abs(px) - existWin) < 1.3)) continue;
        if (i % 2 === 0) {
          box(1.0, 1.0, 0.07, winColor, px, 1.75, sz * (d / 2 + 0.03)).material = glowMat(winColor, winGlow);
          box(1.1, 0.1, 0.1, DARK, px, 2.33, sz * (d / 2 + 0.05));
          box(1.1, 0.1, 0.1, DARK, px, 1.17, sz * (d / 2 + 0.05));
          box(0.06, 1.14, 0.1, DARK, px - 0.56, 1.75, sz * (d / 2 + 0.05));
          box(0.06, 1.14, 0.1, DARK, px + 0.56, 1.75, sz * (d / 2 + 0.05));
          box(0.05, 1.0, 0.09, DARK, px, 1.75, sz * (d / 2 + 0.06));
        } else {
          cyl(0.12, 0.14, hWall, accent, px, hWall / 2, sz * (d / 2 + 0.06), M.chunkGroup, 8);
        }
      }
    }
    for (const sx of [-1, 1]) {
      const n = Math.max(2, Math.floor((d - 4.8) / 2.7));
      for (let i = 0; i <= n; i++) {
        const pz = -(d / 2 - 2.4) + ((d - 4.8) * i) / n;
        if (i % 2 === 0) {
          box(0.07, 1.0, 1.0, winColor, sx * (w / 2 + 0.03), 1.75, pz).material = glowMat(winColor, winGlow);
          box(0.1, 0.1, 1.1, DARK, sx * (w / 2 + 0.05), 2.33, pz);
          box(0.1, 0.1, 1.1, DARK, sx * (w / 2 + 0.05), 1.17, pz);
          box(0.1, 1.14, 0.06, DARK, sx * (w / 2 + 0.05), 1.75, pz - 0.56);
          box(0.1, 1.14, 0.06, DARK, sx * (w / 2 + 0.05), 1.75, pz + 0.56);
        } else {
          cyl(0.12, 0.14, hWall, accent, sx * (w / 2 + 0.06), hWall / 2, pz, M.chunkGroup, 8);
        }
      }
    }
    box(w + 0.16, 0.5, d + 0.16, 0x5f3f24, 0, 0.9, 0, M.chunkGroup, "wood"); // 1층 목재 띠
    box(w + 0.14, 0.22, d + 0.14, 0x4a3826, 0, hWall - 0.32, 0, M.chunkGroup, "wood");
  }
  tagNewOccluderMeshes(g, shellBefore, "shell"); // 벽·문·창문·기둥만
  const propsBefore = occluderSnapshot(g);
  // 문 앞 계단 + 등롱 (열려 있음을 멀리서도 알 수 있게)
  // 안쪽 계단 윗면은 실내 마루(0.24m)와 맞춘다 (예전 0.30m는 마루보다 6cm 높았다)
  box(doorW + 1.1, 0.16, 0.95, 0x9a8a76, 0, 0.08, d / 2 + 0.55, M.chunkGroup, "stone");
  box(doorW + 0.7, 0.16, 0.6, 0xb8a888, 0, 0.16, d / 2 + 0.38, M.chunkGroup, "stone");
  for (const side of [-1, 1]) { // 문 앞 난간
    box(0.09, 0.09, 1.0, DARK, side * (doorW / 2 + 0.62), 0.72, d / 2 + 0.55);
    cyl(0.05, 0.05, 0.72, accent, side * (doorW / 2 + 0.62), 0.36, d / 2 + 0.95);
  }
  // 세로 간판 (거리에서 읽히는 무협식 표식, 글씨 텍스처)
  // 외부 간판·등롱 묶음: 실내에 들어가면 통째로 숨긴다 (카메라를 가리지 않게).
  // 별도 그룹에 모아 정적 병합에서 빠지고(자식이 있는 그룹은 병합 제외) 한 번에 토글한다.
  const signGroup = new THREE.Group(); signGroup.userData.buildingSign = true; g.add(signGroup);
  box(VBOARD_W, VBOARD_H, VBOARD_D, DARK, L.vboardX, L.vboardY, d / 2 + 0.4, signGroup);
  if (signText) {
    const vboard = signBoard(signText, 0.4, 1.66, true);
    vboard.position.set(L.vboardX, L.vboardY, d / 2 + 0.46);
    signGroup.add(vboard);
  }
  // 등불: 기본은 문 양옆 2개(객잔·전각). singleDoorLamp(시골 민가)면 문가 따뜻한 등불 1개만
  // — 객잔의 4방위 8등롱 유도선과 확실히 구분되는 소박한 불빛이다 (로드맵 22절).
  const lampSides = lit ? (opts.singleDoorLamp ? [-1] : [-1, 1]) : [];
  for (const side of lampSides) {
    const lampColor = facility === "gisaeng" || facility === "gambling" ? 0xd94f3d : 0xf2c14e;
    const lampMesh = cyl(L.lampR, L.lampR, L.lampH, lampColor,
      side * L.lampX, L.lampY, L.lampZ, signGroup);
    lampMesh.material = glowMat(lampColor, 0.95);
    box(0.05, L.lampPostH, 0.05, DARK, side * L.lampX, L.lampPostBottomY + L.lampPostH / 2, L.lampZ, signGroup);
    // 문 앞 등롱: 밤에 실제 점광원 (가까운 것만 풀에서 켜진다)
    registerLantern(lampMesh,
      facility === "gisaeng" || facility === "gambling" ? 0xff4a3a
      : facility === "blackmarket" ? 0xb46ae8 : 0xffa050,
      facility === "gisaeng" ? 2.0 : 1.4, 15);
  }
  // 실내 불빛: 창호로 새는 빛 + 실내 점광원 하나 (lamps:false 면 끈다)
  if (lit) {
    const inner = new THREE.Object3D();
    inner.position.set(0, 2.1, 0); g.add(inner);
    registerLantern(inner, 0xffb060, 1.25, 13);
  }
  // 간판 널(글씨 텍스처) + 이름표 — 받침·글씨 면 모두 문기둥·벽·인방 앞면보다 앞에 선다
  box(L.signW + 0.16, SIGN_BACKING_H, SIGN_BACKING_D, DARK, 0, L.signY, L.signBackZ, signGroup);
  if (signText) {
    const board = signBoard(signText, L.signW, SIGN_PLANE_H);
    board.position.set(0, L.signY, L.signPlaneZ);
    signGroup.add(board);
    const lb = label(signText, "#ffd75e");
    lb.position.set(0, hWall + (pagoda ? 0.62 : 0.36), d / 2 + (pagoda ? 2.6 : 1.1)); lb.scale.set(2.7, 0.68, 1);
    signGroup.add(lb);
  }
  tagNewOccluderMeshes(g, propsBefore, "never"); // 계단·난간·간판·등롱·이름표
  const roofMeshes = addRoof(w, d, hWall, roofColor);
  if (pagoda) buildLandmarkTiers(w, d, h, hWall, wallColor, roofColor, accent, DARK);
  const swap = Math.abs(sin) === 1;
  const roofRect = { minX: x - (swap ? d : w) / 2, maxX: x + (swap ? d : w) / 2,
    minZ: z - (swap ? w : d) / 2, maxZ: z + (swap ? w : d) / 2, wallTopY: baseY + hWall };
  addRoofPlatforms(x, z, w, d, baseY, hWall, swap, roofRect);
  addPlatform(x, z, swap ? d - 0.1 : w - 0.1, swap ? w - 0.1 : d - 0.1, baseY + 0.24, { step: true }); // 실내 마루 (걷기 단차: 경사 판정 제외)
  // 문 앞 2단 계단을 걷기 경사로로 잇는다 [#867]: 0 → 0.16m(바깥 계단 0.345m) → 0.24m(마루 0.73m).
  // 계단 시각 메시 윗면(0.16 / 0.24m)과 높이가 같고, 90도 단위로 회전한 전각도 문 방향을 따라간다.
  // 이게 없으면 큰 전각의 넓은 실내 마루(면적>=300)가 경사 판정에서 0.24m 절벽으로 막혀
  // 점프해야만 문에 들어갈 수 있었다.
  // 두 경사로 모두 step: true(걷기 단차 경사로)로 등록한다 — 실내 마루(step 플랫폼)는 경사
  // 판정에서 빠지는데 경사로만 남으면, 문 안(표면 0m)에서 밖으로 나갈 때 경사로 윗면
  // 0.16~0.24m가 한 틱에 솟아 급경사(1.17>0.70)로 막혀 점프해야 나갈 수 있었다 (2026-12-30).
  // 발끝 높이(groundHeight)에는 그대로 반영되어 0 → 0.16 → 0.24m를 부드럽게 오르내린다.
  {
    const rampW = doorW + 1.1;
    const addDoorRamp = (distA, distB, hA, hB) => {
      const ax = x + sin * distA, az = z + cos * distA;
      const bx = x + sin * distB, bz = z + cos * distB;
      if (Math.abs(sin) === 1) { // 문이 ±x 방향
        addRamp(Math.min(ax, bx), Math.max(ax, bx), z - rampW / 2, z + rampW / 2, "x",
          ax < bx ? hA : hB, ax < bx ? hB : hA, "path", { step: true });
      } else { // 문이 ±z 방향
        addRamp(x - rampW / 2, x + rampW / 2, Math.min(az, bz), Math.max(az, bz), "z",
          az < bz ? hA : hB, az < bz ? hB : hA, "path", { step: true });
      }
    };
    // 바깥 계단 경사로는 테라스 윗면(전각 baseY와 최대 0.07m 차이) 아래에서 시작해
    // 문턱 앞 지형과의 이음매에서 경사가 0.7(걷기 한도)을 넘지 않게 한다.
    addDoorRamp(d / 2 + 1.4, d / 2 + 0.68, baseY - 0.12, baseY + 0.16);
    addDoorRamp(d / 2 + 0.68, d / 2 - 0.05, baseY + 0.16, baseY + 0.24);
  }
  // ----- 내부 가구 (건물 크기 비례, 시설별; hub-interiors.js) -----
  const furnitureBefore = occluderSnapshot(g);
  buildInterior({ w, d, h: hWall, facility, signText, WOODC, DARK, accent, colLocal, platLocal, open: true });
  tagNewOccluderMeshes(g, furnitureBefore, "interior"); // 실내 가구·소품 불투명
  M.chunkGroup = saved;
  // 실내 판정 등록 (거점 씬 안에서만; 야외 길가 건물은 광선 반투명으로 충분)
  if (!S.wilderness) {
    const hw = (swap ? d : w) / 2, hd = (swap ? w : d) / 2;
    S.openBuildings.push({ sign: signText, facility, x, z, w, d, rotationY: rotY,
      baseY, group: g, roofMeshes, signGroup,
      minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    (S.doorZones ||= []).push(doorZoneOf({ x, z, w, d, rotationY: rotY })); // NPC 문틈 통과 반경
    (M.buildingSigns ||= []).push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd,
      topY: baseY + 2.6, group: signGroup });
  }
  return g;
}
export function pineAt(x, z, baseY = 0, snow = false) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  // 굽은 줄기 + 가지
  let cx = 0, cy = 0;
  for (const [dx, hh] of [[0.14, 0.95], [0.3, 0.85], [0.16, 0.8]]) {
    const trunk = cyl(0.15, 0.23, hh + 0.15, 0x5f4630, cx + dx / 2, cy + hh / 2, 0, M.chunkGroup, 9);
    trunk.rotation.z = -Math.atan2(dx, hh);
    cx += dx; cy += hh;
  }
  const leafC = snow ? 0xdce8e4 : 0x2e6a44;
  const clusters = [
    [cx, cy + 0.6, 0, 1.5], [cx - 1.15, cy - 0.1, 0.3, 1.12],
    [cx + 1.2, cy - 0.3, -0.25, 1.02], [cx - 0.72, cy - 0.9, -0.5, 0.88],
    [cx + 0.82, cy - 1.1, 0.55, 0.82],
  ];
  for (const [px, py, pz, r] of clusters) {
    const branch = cyl(0.04, 0.08, Math.hypot(px - cx, pz) + 0.4, 0x5f4630,
      (cx + px) / 2, py - 0.35, pz / 2, M.chunkGroup, 7);
    branch.rotation.set(Math.atan2(pz, 1.3) * 0.5, 0, -Math.atan2(px - cx, 1.3));
    for (const [ox, oy, oz, rs, dl] of [[0, 0, 0, 1, 0], [0.18, 0.3, -0.1, 0.7, 0.08]]) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r * rs, 10, 7),
        windMat(new THREE.Color(leafC).offsetHSL(0, 0, dl).getHex(), {
          amplitude: 0.09, frequency: 1.0, minY: -0.2, maxY: 0.85, cross: 0.5,
        }));
      c.scale.y = 0.42;
      c.position.set(px + ox * r, py + oy * r, pz + oz * r);
      c.castShadow = true; g.add(c);
    }
    if (snow) { // 가지 위 눈
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.8, 9, 6), mat(0xf4f8fa));
      cap.scale.y = 0.3; cap.position.set(px, py + r * 0.3, pz); g.add(cap);
    }
  }
  tagOccluder(g, "shell"); // 나무 가림은 기존처럼 유지
  M.chunkGroup = saved;
  AssetManager.place("pine", g, { lod: PINE_NEAR_LOD, rotationY: (Math.abs(x * 7.3 + z * 3.1) % 6.28),
    tint: snow ? { leaf: 0xbcd0cc } : null, shareTint: true });
  addCollider(x, z, 0.7, 0.7, baseY + 5);
}
export function rockAt(x, z, baseY = 0, s = 1, color = 0x8a8a90, mossColor = 0x5a8a4a) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const parts = [[0, 0.5, 0, 0.92], [0.62, 0.3, 0.3, 0.55], [-0.58, 0.26, -0.28, 0.48],
    [0.18, 0.95, -0.12, 0.52]];
  parts.forEach(([px, py, pz, r], i) => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r * s, 0),
      mat(new THREE.Color(color).offsetHSL(0, 0, (i - 1.5) * 0.035).getHex()));
    rock.position.set(px * s, py * s, pz * s);
    rock.rotation.set(s * (i + 1), s * 2 + i, i * 0.7);
    rock.scale.y = 0.82;
    rock.castShadow = true; rock.receiveShadow = true; g.add(rock);
  });
  const moss = new THREE.Mesh(new THREE.SphereGeometry(0.5 * s, 9, 6), mat(mossColor));
  moss.scale.y = 0.3; moss.position.set(0.1 * s, 1.12 * s, -0.05 * s); g.add(moss);
  AssetManager.place("rock", g, { lod: ROCK_LOD, scale: [s, s, s],
    rotationY: Math.abs(x * 4.7 + z * 6.1) % 6.28,
    tint: { rock: color, moss: mossColor }, shareTint: true });
  addCollider(x, z, 1.2 * s, 1.2 * s, baseY + 1.4 * s);
}
export function lanternAt(x, z, baseY = 0, color = 0xc23a2a) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.3, 0.42, 0.4, 0x9a8a76, 0, 0.2, 0, M.chunkGroup, 10, "stone"); // 돌 받침
  cyl(0.07, 0.1, 2.7, 0x5f4630, 0, 1.55, 0, M.chunkGroup, 9);
  box(0.95, 0.11, 0.11, 0x5f4630, 0.32, 2.82, 0);               // 가로대
  box(0.11, 0.55, 0.11, 0x5f4630, 0.02, 2.6, 0).rotation.z = 0.6; // 버팀
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 9), glowMat(color, 0.95));
  lamp.scale.y = 0.85; lamp.position.set(0.72, 2.28, 0); g.add(lamp);
  cyl(0.15, 0.15, 0.08, 0xd9b13d, 0.72, 2.58, 0, M.chunkGroup, 10);
  cyl(0.13, 0.1, 0.08, 0xd9b13d, 0.72, 1.98, 0, M.chunkGroup, 10);
  cyl(0.015, 0.055, 0.42, color, 0.72, 1.72, 0, M.chunkGroup, 8); // 술
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.42, 4), mat(0x4a4a55));
  cap.position.set(0, 3.18, 0); cap.rotation.y = Math.PI / 4; cap.castShadow = true; g.add(cap);
  registerLantern(lamp, color === 0xc23a2a ? 0xff5a3a : 0xffa050, 1.6, 16);
  tagOccluder(g, "never"); // 등롱 소품은 반투명하게 만들지 않는다
  M.chunkGroup = saved;
  AssetManager.place("lantern", g);
}
export function signpostAt(x, z, baseY = 0) { // 역참·길목 표지: 빠른 이동 출발/도착 지점
  tagOccluderMesh(cyl(0.09, 0.11, 2.8, 0x5f4630, x, baseY + 1.4, z), "never");
  tagOccluderMesh(cyl(0.32, 0.42, 0.35, 0x9a8a76, x, baseY + 0.17, z,
    M.chunkGroup, 10, "stone"), "never");
  const board = signBoard("역참", 1.15, 0.52);
  board.position.set(x, baseY + 2.55, z + 0.08);
  tagOccluder(board, "never"); M.chunkGroup.add(board);
  const lb = label("역참·길목", "#ffd75e"); lb.position.set(x, baseY + 3.25, z);
  lb.scale.set(2.0, 0.5, 1); tagOccluder(lb, "never"); M.chunkGroup.add(lb);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.2,
      depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  tagOccluderMesh(ring, "never");
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, baseY + 0.18, z); M.chunkGroup.add(ring);
}
export function gateAt(x, z, baseY, text, color = 0xa03a2a, rotationY = 0) { // 산문/성문 패방
  const g = new THREE.Group(); g.position.set(x, baseY, z); g.rotation.y = rotationY; g.userData.occluderGroup = true; M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const lampMeshes = [];
  for (const sx of [-1, 1]) {
    cyl(0.3, 0.4, 4.4, color, sx * 2.6, 2.2, 0, M.chunkGroup, 12);
    cyl(0.55, 0.66, 0.5, 0x9a8a76, sx * 2.6, 0.25, 0, M.chunkGroup, 12, "stone"); // 주춧돌
    box(0.82, 0.3, 0.82, 0x4a3826, sx * 2.6, 4.52, 0);          // 공포
    cyl(0.15, 0.18, 3.4, color, sx * 3.65, 1.7, 0, M.chunkGroup, 10); // 버팀 기둥
    box(1.35, 0.22, 0.3, 0x4a3826, sx * 3.12, 3.35, 0);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 11, 8), glowMat(0xc23a2a, 0.95));
    lamp.scale.y = 0.85; lamp.position.set(sx * 2.6, 3.12, 0.55); g.add(lamp);
    lampMeshes.push(lamp);
    registerLantern(lamp, 0xff5a3a, 1.5, 15);
  }
  box(7.6, 0.42, 0.55, 0x4a3826, 0, 3.7, 0, M.chunkGroup, "wood");
  box(8.4, 0.45, 0.6, 0x4a3826, 0, 4.64, 0, M.chunkGroup, "wood");
  for (const px of [-1.7, 0, 1.7]) box(0.28, 0.85, 0.4, 0x7a5230, px, 4.17, 0);
  // 작은 기와 지붕 (곡선 처마)
  for (const dir of [-1, 1]) {
    const seg = box(9.2, 0.16, 1.5, 0x4a4a55, 0, 5.18, dir * 0.55, M.chunkGroup, "roof");
    seg.rotation.x = -dir * 0.42;
    for (const sx of [-1, 1]) {
      const tip = box(0.5, 0.13, 0.8, 0x4a4a55, sx * 4.5, 5.32, dir * 1.05, M.chunkGroup, "roof");
      tip.rotation.set(-dir * 0.15, 0, sx * 0.45);
    }
  }
  box(9.0, 0.26, 0.55, 0x3a3a44, 0, 5.48, 0, M.chunkGroup, "roof");
  tagOccluder(g, "shell"); // 기둥·보·지붕만
  for (const lamp of lampMeshes) tagOccluderMesh(lamp, "never");
  M.chunkGroup = saved;
  if (text) { // 이름표 없는 경계 문은 text=null (구역은 분위기로 읽힌다)
    const board = signBoard(text, 2.7, 0.78);
    board.position.set(0, 3.02, 0.42); board.userData.keepWithAsset = true;
    tagOccluder(board, "never"); g.add(board);
    const lb = label(text, "#ffd75e"); lb.position.set(0, 3.85, 0.6);
    lb.scale.set(2.7, 0.68, 1); lb.userData.keepWithAsset = true;
    tagOccluder(lb, "never"); g.add(lb);
  }
  AssetManager.place("city_gate", g);
  const gc = Math.cos(rotationY), gs = Math.sin(rotationY);
  for (const lx of [-3.65, -2.6, 2.6, 3.65]) // 주기둥 + 버팀 기둥 (회전 반영)
    addCollider(x + lx * gc, z - lx * gs, 0.62, 0.62, baseY + 4.2);
  // 패방 지붕 밟기 플랫폼: 시각 지붕(폭 9.2+귀 끝, 깊이 ±1.27) 범위와 맞춘다.
  // 플랫폼이 없으면 경공으로 올라가도 지붕을 뚫고 떨어졌다.
  addRotatedPlatform(x, z, 4.75, 1.27, rotationY, baseY + 5.35);
  return g;
}
export const NPC_COLORS = { martial: 0xd8d2c4, sapa: 0x5a3a5e, beggar: 0x6a6a6a, commoner: 0x9a7a4a };
export function spawnLocNpcs(loc, spots) {
  const created = [];
  loc.npcs.forEach((def, i) => {
    const [x, z, y] = spots[i % spots.length];
    const npc = makeNpc(`${loc.id}_npc${i + 1}`, def.name, x, z,
      NPC_COLORS[def.role] || 0x9a7a4a, def.line, def.role, y || 0);
    npc.job = inferNpcJob(def.name, def.role); // 퀘스트 풀 의뢰인 매칭용
    npc.zone = null;
    created.push(npc);
  });
  assignSchedules(created, null); // 템플릿 거점 간이 일과
}
// 산악 문파 (2026-12-27 산 지형 개선): 정상 전각 → 지그재그 산길 → 산문 → 산 아래 길목.
// 예전 테라스 절벽+가파른 계단(3m/5m=31°)을 버리고, 높이 9m를 3단으로 나눠
// 각 단을 9m 비탈(경사도 0.33, 약 18°)로 잇는다. 비탈 전체는 바위·수풀의 거친
// 노면이라 느리고, 그 위를 지그재그로 오르는 산길(너비 4.4m)만 완만하고 빠르다.
// 옆면은 완충 비탈이라 떨어져도 미끄러져 내려올 뿐 절벽 낙사로 죽지 않는다.
// 급경사(35° 초과)는 걸어 오를 수 없고 경공 대시로만 오른다 (physics.js 경사 판정).
export const MOUNTAIN_LEVELS = [ // [테라스 중심z, 깊이, 높이]
  [-23.5, 11, 9], [-6.5, 5, 6], [7.5, 5, 3],
];
export const MOUNTAIN_BANDS = [ // [z시작, z끝, 시작높이, 끝높이, 산길 중심x]
  [-18, -9, 9.14, 6.14, 10], [-4, 5, 6.14, 3.14, -10], [10, 19, 3.14, 0, 10],
];
export function buildMountainSect(loc, opts = {}) {
  const [wallC, roofC, leafC] = opts.palette || SECT_PALETTE[loc.id] || [0xe0d8c8, 0x5a6a7a, 0x5a7a4a];
  const rockC = opts.rockColor || 0x8a8a90;
  groundPlane(90, 90, opts.groundColor || 0x6f9a52);
  for (const [cz, d, h] of MOUNTAIN_LEVELS) {
    tagOccluderMesh(box(34, h, d, rockC, 0, h / 2, cz), "never")
      .castShadow = false;
    tagOccluderMesh(box(34, 0.18, d, opts.groundColor || 0x7fae56,
      0, h + 0.05, cz), "never").castShadow = false;
    addPlatform(0, cz, 34, d, h + 0.14);
    addCollider(0, cz, 34, d, h + 0.14); // 측면 충돌 (위에서는 비탈로 내려갈 수 있다)
    // 옆면 완충 비탈: 테라스 옆으로 떨어져도 미끄러져 내려온다 (절벽 낙사 방지)
    for (const side of [-1, 1]) {
      const x0 = side * 17, x1 = side * 27;
      const hLow = Math.max(0, h - 7);
      addRamp(Math.min(x0, x1), Math.max(x0, x1), cz - d / 2, cz + d / 2, "x",
        side < 0 ? hLow + 0.14 : h + 0.14, side < 0 ? h + 0.14 : hLow + 0.14, "slope");
      const slab = box(10.4, 0.3, d, rockC, side * 22, (h + hLow) / 2, cz);
      tagOccluderMesh(slab, "never");
      slab.rotation.z = side * Math.atan2(h - hLow, 10);
      slab.castShadow = false;
    }
  }
  for (const [z0, z1, h0, h1, pathX] of MOUNTAIN_BANDS) {
    // 비탈 전체: 거친 노면 (바위·수풀, 느림)
    addRamp(-17, 17, z0, z1, "z", h0, h1, "rough");
    const bandLen = Math.hypot(z1 - z0, h0 - h1);
    const band = box(34, 0.3, bandLen, rockC, 0, (h0 + h1) / 2 - 0.12, (z0 + z1) / 2);
    tagOccluderMesh(band, "never");
    band.rotation.x = Math.atan2(h0 - h1, z1 - z0);
    band.castShadow = false;
    // 산길: 완만하고 빠른 길 (돌 포장 + 낮은 돌계단 + 가장자리 돌)
    addRamp(pathX - 2.2, pathX + 2.2, z0, z1, "z", h0, h1, "path");
    const slab = box(4.4, 0.22, bandLen, 0xcbb98a, pathX, (h0 + h1) / 2 - 0.02, (z0 + z1) / 2,
      M.chunkGroup, "stone");
    tagOccluderMesh(slab, "never");
    slab.rotation.x = Math.atan2(h0 - h1, z1 - z0);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      tagOccluderMesh(box(4.0, 0.14, 0.85, 0xb8a888, pathX,
        h0 + (h1 - h0) * t + 0.04, z0 + (z1 - z0) * t), "never");
    }
    for (const side of [-1, 1]) // 길 가장자리 돌 (길이 눈에 읽히게)
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        rockAt(pathX + side * 2.7, z0 + (z1 - z0) * t, h0 + (h1 - h0) * t - 0.25, 0.45, rockC);
      }
    // 길 밖 울퉁불퉁: 바위·수풀 산포 (결정적 배치, 산길 구간은 비운다)
    for (let i = 0; i < 14; i++) {
      const x = -15 + ((i * 37 + z0 * 13) % 30 + 30) % 30;
      if (Math.abs(x - pathX) < 3.4) continue;
      const z = z0 + 0.8 + ((i * 29) % 75) / 75 * (z1 - z0 - 1.6);
      const y = h0 + (h1 - h0) * (z - z0) / (z1 - z0);
      if (i % 3 === 0) rockAt(x, z, y - 0.3, 0.7 + (i % 4) * 0.22, rockC);
      else {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6),
          windMat(opts.snow ? 0xdce8e4 : leafC, {
            amplitude: 0.07, frequency: 1.25, minY: -0.3, maxY: 0.6, cross: 0.5,
          }));
        tagOccluderMesh(bush, "shell");
        bush.scale.y = 0.62; bush.position.set(x, y + 0.25, z);
        bush.castShadow = true; M.chunkGroup.add(bush);
      }
    }
  }
  // 정상 전각 3채 + 연무장
  building(0, -25, 12, 6.5, 4.4, 9.14, wallC, roofC, loc.name);
  building(-11, -20.5, 7, 5.5, 3.5, 9.14, wallC, roofC, opts.leftHall || "객당");
  building(11, -20.5, 7, 5.5, 3.5, 9.14, wallC, roofC, opts.rightHall || "장서각");
  tagOccluderMesh(box(13, 0.1, 4.2, 0xcbb98a, 0, 9.2, -19.6,
    M.chunkGroup, "dirt"), "never").castShadow = false; // 연무장
  if (opts.arena) { // 마교 서열전 연무장
    const ring = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xd94f3d, transparent: true, opacity: 0.35,
        depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    tagOccluderMesh(ring, "never");
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 9.34, -19.6); M.chunkGroup.add(ring);
  }
  gateAt(0, 20.5, 0, loc.name.split(" ").pop(), opts.gateColor);
  signpostAt(loc.travelPoint.x + 2.5, loc.travelPoint.z, 0);
  // 산세: 양옆 봉우리·바위·소나무 (공용 landforms 산 생성기)
  const peakObstacles = [
    { kind: "hall", x: 0, z: -25, w: 12, d: 6.5 },
    { kind: "hall", x: -11, z: -20.5, w: 7, d: 5.5 },
    { kind: "hall", x: 11, z: -20.5, w: 7, d: 5.5 },
  ];
  const peakTerraces = MOUNTAIN_LEVELS.map(([cz, d]) => [-17, 17, cz - d / 2, cz + d / 2]);
  for (const [x, z, s] of [[-26, -22, 9], [26, -18, 11], [-27, -2, 7], [27, 6, 8], [-25, 16, 6], [26, 21, 5]]) {
    M.chunkGroup.add(mountainPeak({
      x, z, baseY: 0, size: s, color: rockC,
      snow: !!opts.snow, seed: x * 31 + z * 17, ridges: 2,
      skirtColor: opts.groundColor || 0x6f9a52,
    }));
    for (const part of hubPeakColliderParts({ x, z, scale: s }, peakObstacles, [], peakTerraces))
      addCircleCollider(x + part.dx, z + part.dz, part.r, part.top);
  }
  const treeFn = opts.snow ? (x, z, y) => pineAt(x, z, y, true) : (x, z, y) => tree(x, z, y, leafC);
  treeFn(-14.5, -19, 9.14); treeFn(14.5, -19, 9.14); treeFn(-13, -6.5, 6.14);
  treeFn(13, 7.5, 3.14); treeFn(-13, 7.5, 3.14); treeFn(8, 24, 0); treeFn(-9, 25, 0);
  rockAt(-6, -20, 9.14, 1.1, rockC); rockAt(6, -6.5, 6.14, 1, rockC); rockAt(-5, 23, 0, 1.4, rockC);
  if (opts.lanterns) { lanternAt(-4, -18.6, 9.14); lanternAt(4, -18.6, 9.14); lanternAt(0, 23, 0); }
  spawnLocNpcs(loc, [[-4, -19.6, 9.14], [5, -20.5, 9.14], [0, 18.8, 0.35]]);
  S.bounds = { minX: -29, maxX: 29, minZ: -29, maxZ: 29 };
}
export function buildCity(loc) {
  groundPlane(90, 90, 0x86a85e);
  tagOccluderMesh(box(8, 0.06, 52, 0xcbb98a, 0, 0.03, 2, M.chunkGroup,
    "dirt"), "never").castShadow = false; // 큰길
  // 시전 거리는 운하(x 17.5~24.5, 항주·소주 폴백) 앞에서 끝난다 — 물 위를 가로지르지 않는다.
  tagOccluderMesh(box(37.5, 0.06, 7, 0xc4b088, -1.25, 0.03, -8, M.chunkGroup,
    "dirt"), "never").castShadow = false; // 시전 거리
  // 성벽 + 남문
  const wallC = 0x9a8a76;
  tagOccluderMesh(box(50, 4.5, 1.2, wallC, 0, 2.25, -22, M.chunkGroup, "stone"), "shell"); addCollider(0, -22, 50, 1.2, 4.5); addPlatform(0, -22, 50, 1.2, 4.5);
  tagOccluderMesh(box(21, 4.5, 1.2, wallC, -14.5, 2.25, 20, M.chunkGroup, "stone"), "shell"); addCollider(-14.5, 20, 21, 1.2, 4.5); addPlatform(-14.5, 20, 21, 1.2, 4.5);
  tagOccluderMesh(box(21, 4.5, 1.2, wallC, 14.5, 2.25, 20, M.chunkGroup, "stone"), "shell"); addCollider(14.5, 20, 21, 1.2, 4.5); addPlatform(14.5, 20, 21, 1.2, 4.5);
  tagOccluderMesh(box(1.2, 4.5, 43, wallC, -25, 2.25, -1, M.chunkGroup, "stone"), "shell"); addCollider(-25, -1, 1.2, 43, 4.5); addPlatform(-25, -1, 1.2, 43, 4.5);
  tagOccluderMesh(box(1.2, 4.5, 43, wallC, 25, 2.25, -1, M.chunkGroup, "stone"), "shell"); addCollider(25, -1, 1.2, 43, 4.5); addPlatform(25, -1, 1.2, 43, 4.5);
  gateAt(0, 20, 0, loc.name + " 남문", 0x8a4a3a);
  for (const [x, z] of [[-25, -22], [25, -22], [-25, 20], [25, 20]]) // 성루
    building(x, z, 4, 4, 6, 0, 0xa89880, 0x4a4a55);
  building(0, -17, 14, 7, 4.8, 0, 0xe4d8bc, 0x6a4a3a, "관아");
  const signs = ["객잔", "표국", "상점", "약방", "주루", "포목점", "대장간", "서점"];
  let si = 0;
  for (const bx of [-11, 11]) for (const bz of [-13, -5, 3, 11]) {
    building(bx + (bx < 0 ? -2 : 2), bz, 10, 7, 3.8 + (si % 3) * 0.5, 0,
      [0xe8dcc0, 0xdfd0b4, 0xe4d4c0][si % 3], 0x4a4a55, signs[si % signs.length]);
    si++;
  }
  for (const [x, z] of [[-6, -8], [6, -8], [-6, 6], [6, 12]]) { // 노점
    tagOccluderMesh(box(2.4, 0.9, 1.4, 0x8a6a44, x, 0.45, z), "never");
    addCollider(x, z, 2.4, 1.4, 0.95);
    const awn = box(2.8, 0.1, 1.9, 0xb05a3a, x, 2.0, z);
    tagOccluderMesh(awn, "shell"); awn.rotation.x = 0.18;
  }
  if (loc.id === "hangzhou" || loc.id === "suzhou") { // 운하
    groundPlane(7, 60, 0x4a7a9a, 21, 0, 0.04, null); // 운하 물
    addWaterZone(17.5, 24.5, -30, 30, 0.06, { depth: 1.4 });
    tagOccluderMesh(box(7, 0.3, 2.4, 0xb8a888, 21, 0.55, -2), "never");
    addPlatform(21, -2, 7, 2.4, 0.7);
    addCollider(21, -2, 7, 2.4, 0.7, { step: true }); // 수영 중 낮은 상판 관통 방지
    // 다리 양끝 경사로 — 없으면 상판 0.7m 턱에 걸려 점프해야 했다 (2026-12-31 제보)
    for (const sx of [-1, 1]) {
      const inner = 21 + sx * 3.5, outer = 21 + sx * 5.3;
      const ramp = box(1.9, 0.22, 2.4, 0xcbb98a, 21 + sx * 4.4, 0.32, -2);
      tagOccluderMesh(ramp, "never");
      ramp.rotation.z = -sx * 0.37;
      addRamp(Math.min(inner, outer), Math.max(inner, outer), -3.2, -0.8, "x",
        sx < 0 ? 0 : 0.7, sx < 0 ? 0.7 : 0, "path");
    }
    tagOccluderMesh(box(3.2, 0.7, 1.4, 0x7a5230, 21, 0.35, 8), "never"); // 배
    tagOccluderMesh(cyl(0.06, 0.06, 3.2, 0x5f4630, 21, 2.0, 8), "never");
    addCollider(21, 8, 3.2, 1.4, 0.7, { step: true }); // 선체는 고체(수영 관통 방지)
    addPlatform(21, 8, 3.2, 1.4, 0.7);
  }
  tree(-18, 14); tree(18, -16); tree(-18, -16);
  lanternAt(-4.5, 16); lanternAt(4.5, 16); lanternAt(-4.5, -4); lanternAt(4.5, -4);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[-5, 2, 0], [5, -6, 0], [0, 14, 0]]);
  S.bounds = { minX: -29, maxX: 29, minZ: -27, maxZ: 29 };
}
export function buildAlleyCity(loc) { // 흑도 뒷골목
  groundPlane(80, 60, 0x6a6258);
  tagOccluderMesh(box(56, 0.06, 7, 0x8a7a68, 0, 0.03, 0, M.chunkGroup,
    "dirt"), "never").castShadow = false;
  const signs = ["도박장", "기루", "암시장", "전당포", "주루", "약방"];
  let si = 0;
  for (const bz of [-9, 9]) for (const bx of [-16, -6, 4, 14]) {
    building(bx, bz, 9, 6.5, 3.9 + (si % 2), 0, [0x6a5548, 0x5e4a52, 0x655040][si % 3],
      0x3d2f3a, signs[si % signs.length]);
    si++;
  }
  for (const [x, z] of [[-12, -4], [-2, 4], [8, -4], [16, 4], [-19, 3]]) lanternAt(x, z);
  tagOccluderMesh(box(2.2, 0.9, 1.1, 0x4a6a4a, 4, 0.45, 0), "never");
  addCollider(4, 0, 2.2, 1.1, 0.95); // 노름판
  signpostAt(loc.travelPoint.x, loc.travelPoint.z + 3.5, 0);
  spawnLocNpcs(loc, [[-8, 0, 0], [2, -3, 0], [12, 3, 0]]);
  S.bounds = { minX: -27, maxX: 24, minZ: -17, maxZ: 17 };
}
export function buildDock(loc) { // 수로채 나루터
  groundPlane(50, 70, 0x7a9a5e, -12, 0);
  groundPlane(44, 80, 0x3e6a8a, 24, 0, 0.05, null); // 강
  addWaterZone(2, 46, -40, 40, 0.05, { depth: 1.4 });
  tagOccluderMesh(box(18, 0.35, 4.5, 0x9a7a52, 6, 0.35, 0), "never");
  addPlatform(6, 0, 18, 4.5, 0.53); // 부두
  addCollider(6, 0, 18, 4.5, 0.53, { step: true }); // 수영 중 부두 상판 관통 방지
  tagOccluderMesh(box(14, 0.35, 3.5, 0x9a7a52, 4, 0.35, 10), "never");
  addPlatform(4, 10, 14, 3.5, 0.53);
  addCollider(4, 10, 14, 3.5, 0.53, { step: true });
  // 부두 육지쪽 끝 경사로 — 상판 0.53m 턱 없이 걸어 오른다
  for (const [x0, z, d] of [[-3, 0, 4.5], [-3, 10, 3.5]]) {
    const ramp = box(1.7, 0.2, d, 0xb08a5e, x0 - 0.8, 0.24, z);
    tagOccluderMesh(ramp, "never");
    ramp.rotation.z = 0.32;
    addRamp(x0 - 1.6, x0, z - d / 2, z + d / 2, "x", 0, 0.53, "path");
  }
  for (const [x, z, ry] of [[16, -6, 0.4], [19, 7, -0.3], [14, 14, 0.9]]) { // 배
    const hull = box(5.5, 1.0, 2.0, 0x7a5230, x, 0.45, z);
    tagOccluderMesh(hull, "never"); hull.rotation.y = ry;
    tagOccluderMesh(cyl(0.07, 0.07, 4.2, 0x5f4630, x, 2.6, z), "never");
    const sail = box(0.08, 2.6, 2.2, 0xe8dcc0, x, 2.9, z);
    tagOccluderMesh(sail, "never"); sail.rotation.y = ry;
    const bc = Math.abs(Math.cos(ry)), bs = Math.abs(Math.sin(ry));
    const boatCw = 5.5 * bc + 2.0 * bs, boatCd = 5.5 * bs + 2.0 * bc;
    addCollider(x, z, boatCw, boatCd, 0.95, { step: true }); // 선체는 고체(수영 관통 방지)
    addPlatform(x, z, boatCw, boatCd, 0.95);
  }
  building(-14, -8, 8.5, 6, 3.5, 0, 0x8a7358, 0x5a4632, "수로채");
  building(-15, 4, 7.5, 6, 3.3, 0, 0x9a8266, 0x5a4632, "창고");
  building(-8, 13, 7.5, 6, 3.3, 0, 0x8a7358, 0x5a4632, "주막");
  for (const [x, z] of [[-4, -4], [-2, 6], [0, -10]]) { // 짐짝
    tagOccluderMesh(box(1.2, 1.2, 1.2, 0xa8885e, x, 0.6, z), "never");
    addCollider(x, z, 1.2, 1.2, 1.2);
  }
  tree(-20, -14); tree(-19, 14); bamboo(-6, -14);
  signpostAt(loc.travelPoint.x, loc.travelPoint.z + 3.5, 0);
  spawnLocNpcs(loc, [[6, 0, 0.53], [-8, 0, 0], [2, 10, 0.53]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -24, maxZ: 24 };
}
export function buildStockade(loc) { // 녹림 산채
  groundPlane(80, 80, 0x6f9a52);
  tagOccluderMesh(box(36, 4, 18, 0x8a8a7a, 0, 2, -16), "never")
    .castShadow = false;
  tagOccluderMesh(box(36, 0.18, 18, 0x7fae56, 0, 4.05, -16), "never")
    .castShadow = false;
  addPlatform(0, -16, 36, 18, 4.14);
  addCollider(0, -16, 36, 18, 4.14); // 절벽 측면 충돌
  // 산채 오르막: 완만한 산길(경사도 0.38) + 양옆 거친 비탈 (절벽 낙사 방지)
  addRamp(-18, 18, -7, 4, "z", 4.14, 0, "rough");
  const apron = box(36, 0.3, 11.8, 0x8a8a7a, 0, 1.95, -1.5);
  tagOccluderMesh(apron, "never");
  apron.rotation.x = Math.atan2(4.14, 11); apron.castShadow = false;
  addRamp(-3, 3, -7, 4, "z", 4.14, 0, "path");
  const slab = box(6, 0.25, 11.8, 0xcbb98a, 0, 2.02, -1.5);
  tagOccluderMesh(slab, "never"); slab.rotation.x = Math.atan2(4.14, 11);
  // 목책
  for (let x = -17; x <= 17; x += 1.7) {
    if (Math.abs(x) > 3.4)
      tagOccluderMesh(cyl(0.14, 0.17, 3.4, 0x6a4f30, x, 4.14 + 1.7, -7.2), "shell");
    tagOccluderMesh(cyl(0.14, 0.17, 3.4, 0x6a4f30, x, 4.14 + 1.7, -24.8), "shell");
  }
  addCollider(-10.5, -7.2, 13, 0.5, 7.5); addCollider(10.5, -7.2, 13, 0.5, 7.5);
  addCollider(0, -24.8, 35, 0.5, 7.5);
  gateAt(0, -7.2, 4.14, "녹림 산채", 0x5a4632);
  building(0, -20, 11.5, 6.5, 4.0, 4.14, 0x8a7358, 0x5a4632, "채주 막사");
  building(-11, -14, 7.5, 5.5, 3.3, 4.14, 0x9a8266, 0x5a4632, "졸개 막사");
  building(11, -14, 7.5, 5.5, 3.3, 4.14, 0x9a8266, 0x5a4632, "창고");
  // 망루
  for (const [x, z] of [[-15, -9], [15, -9]]) {
    tagOccluderMesh(cyl(0.16, 0.2, 6, 0x6a4f30, x, 4.14 + 3, z), "shell");
    tagOccluderMesh(box(2.6, 0.25, 2.6, 0x8a6a44, x, 4.14 + 6.1, z), "never");
    addPlatform(x, z, 2.6, 2.6, 4.14 + 6.25);
  }
  tree(-14, 8); tree(14, 10); tree(-18, -2); pineAt(17, -4); pineAt(-17, 16);
  rockAt(8, 16, 0, 1.3); rockAt(-9, 20, 0, 1);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -15, 4.14], [-6, -11, 4.14], [0, 4, 0]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -27, maxZ: 27 };
}
export function buildBeggarHq(loc) { // 개방 분타: 허물어진 사당과 움막
  groundPlane(80, 70, 0x8a9a62);
  tagOccluderMesh(box(30, 0.06, 26, 0xb8a888, 0, 0.03, -2, M.chunkGroup,
    "dirt"), "never").castShadow = false;
  building(0, -14, 13.5, 7.5, 4.5, 0, 0xb8a890, 0x6a6258, "개방 분타");
  const broken = box(6, 0.2, 5, 0x6a6258, 8, 4.6, -14);
  tagOccluderMesh(broken, "shell"); broken.rotation.z = 0.35; // 무너진 지붕
  for (const [x, z] of [[-13, -4], [13, -4], [-13, 8], [13, 8]]) { // 움막
    const hut = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.6, 8), mat(0xa89068));
    tagOccluderMesh(hut, "shell");
    hut.position.set(x, 1.3, z); hut.castShadow = true; M.chunkGroup.add(hut);
    addCollider(x, z, 3.4, 3.4, 2.6);
  }
  for (const [x, z] of [[-5, 2], [5, 4], [0, 10]]) // 거지 밥그릇/모닥불
    tagOccluderMesh(cyl(0.5, 0.35, 0.35, 0x8a6a44, x, 0.18, z), "never");
  tree(-19, -12); tree(19, -10); bamboo(17, 13); bamboo(-17, 14);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -7, 0], [-6, 4, 0], [7, 8, 0]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -24, maxZ: 27 };
}
export function buildJungle(loc) { // 남만 밀림 (2026-12-28 거점 1.4배 확대 좌표)
  groundPlane(126, 126, 0x3e6a3a);
  S.fogTint = 0x4a7a4a; scene.fog.near = 25; scene.fog.far = 87;
  for (let i = 0; i < 26; i++) {
    const x = -36.4 + (i * 37 % 52) * 1.4, z = -36.4 + (i * 23 % 52) * 1.4;
    if (Math.abs(x) < 7 && z > -8.4) continue; // 길 비우기
    tree(x, z, 0, i % 3 ? 0x2e7a3e : 0x3e9a4a);
  }
  for (const [x, z] of [[-14, -16.8], [14, -19.6], [0, -28]]) { // 고상 가옥 (실내 공간 확보)
    for (const [dx, dz] of [[-2.8, -2.24], [2.8, -2.24], [-2.8, 2.24], [2.8, 2.24]])
      tagOccluderMesh(cyl(0.14, 0.16, 2.53, 0x5f4630,
        x + dx, 1.27, z + dz), "shell");
    building(x, z, 8.4, 6.3, 3.22, 2.53, 0xa89068, 0x4a6a3a, x === 0 ? "남만 촌락" : null, { open: false }); // 수상 가옥: 사다리 미구현이라 닫힌 문
    addPlatform(x, z, 8.4, 6.3, 2.53);
  }
  for (const [x, z] of [[-9.8, 8.4], [11.2, 14], [-18.2, -2.8]]) { // 독 늪
    const pool = new THREE.Mesh(scaleWaterUV(new THREE.CircleGeometry(3.64, 18), 7.28, 7.28),
      waterMat(0x5ab84a));
    tagOccluderMesh(pool, "never");
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.06, z); M.chunkGroup.add(pool);
  }
  tagOccluderMesh(box(7, 0.06, 61.6, 0x8a7a5a, 0, 0.03, 8.4,
    M.chunkGroup, "dirt"), "never").castShadow = false;
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[-5.6, -8.4, 0], [7, -14, 0], [0, 19.6, 0]]);
  S.bounds = { minX: -39.2, maxX: 39.2, minZ: -39.2, maxZ: 39.2 };
}
export function buildIcePalace(loc) { // 북해빙궁 (2026-12-28 거점 1.4배 확대 좌표)
  groundPlane(126, 126, 0xe8f0f4);
  S.fogTint = 0xcfe0ec; scene.fog.near = 42; scene.fog.far = 119;
  const ice = new THREE.MeshLambertMaterial({ color: 0xa8d4ec, transparent: true, opacity: 0.88 });
  const palace = new THREE.Mesh(new THREE.BoxGeometry(22.4, 8.05, 12.6), ice);
  tagOccluderMesh(palace, "shell");
  palace.position.set(0, 4.03, -25.2); palace.castShadow = true; M.chunkGroup.add(palace);
  addCollider(0, -25.2, 22.4, 12.6, 8.05); addPlatform(0, -25.2, 22.4, 12.6, 8.74);
  for (const x of [-12.6, 12.6]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.08, 3.92, 11.5, 8), ice);
    tagOccluderMesh(tower, "shell");
    tower.position.set(x, 5.75, -25.2); tower.castShadow = true; M.chunkGroup.add(tower);
    addCollider(x, -25.2, 6.16, 6.16, 11.5);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.76, 6.9, 8), ice);
  tagOccluderMesh(spire, "shell");
  spire.position.set(0, 11.5, -25.2); M.chunkGroup.add(spire);
  const lb = label("북해빙궁", "#dff2ff"); lb.position.set(0, 6.44, -18.48);
  lb.scale.set(3.4, 0.85, 1); tagOccluder(lb, "never"); M.chunkGroup.add(lb);
  tagOccluderMesh(box(1.6, 3, 0.15, 0x3a6a8a, 0, 1.5, -18.83), "shell");
  const lake = new THREE.Mesh(scaleWaterUV(new THREE.CircleGeometry(12.6, 26), 25.2, 25.2),
    waterMat(0xbfe0f2));
  tagOccluderMesh(lake, "never");
  lake.rotation.x = -Math.PI / 2; lake.position.set(19.6, 0.05, 11.2); M.chunkGroup.add(lake);
  for (const [x, z, s] of [[-22.4, -11.2, 1.6], [22.4, -14, 1.3], [-26.6, 11.2, 1.1], [28, 25.2, 1.5], [-16.8, 25.2, 0.9]]) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(1.54 * s, 4.83 * s, 6), ice);
    tagOccluderMesh(spike, "shell");
    spike.position.set(x, 2.42 * s, z); spike.castShadow = true; M.chunkGroup.add(spike);
    addCollider(x, z, 2.24 * s, 2.24 * s, 4.83 * s);
  }
  pineAt(-19.6, 2.8, 0, true); pineAt(21, -2.8, 0, true); pineAt(-25.2, 22.4, 0, true); pineAt(15.4, 28, 0, true);
  tagOccluderMesh(box(8.4, 0.06, 56, 0xd4e4ee, 0, 0.03, 8.4,
    M.chunkGroup, "dirt"), "never").castShadow = false;
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -15.4, 0], [-8.4, -8.4, 0], [5.6, 19.6, 0]]);
  S.bounds = { minX: -39.2, maxX: 39.2, minZ: -39.2, maxZ: 39.2 };
}
