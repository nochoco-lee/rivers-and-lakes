// hub-layout.js — 거점 레이아웃 데이터 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { hubLayoutOf } from "./data.js";
import { profileMap, nameplateText, nameplateSub, npcProfilesFor, preloadNpcProfiles } from "./npc-profiles.js";
import { createDummyState } from "./mastery-demo.js";
import { M, S } from "./state.js";
import { box, cyl, label, mat, glowMat, addInnPlaque, tuftGeometry, tuftMaterial, windBox, lanternRegistry, addVertexGradient } from "./scene.js";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js";
import { rampWallPlan, wallPieceGeometry } from "./ramp-walls.js";
import { waterMat, scaleWaterUV } from "./water.js";
import { mountainPeak } from "./landforms.js";
import { hubPeakColliderParts } from "./landform-shape.js";
import { AssetManager } from "./assets.js";
import { addCollider, addCircleCollider, addPlatform, addRamp, addWaterZone, colliders, safeSpawnNear, waterZones } from "./physics.js";
import { carveWaterZonesByRects } from "./collision-core.js";
import { WOOD, bamboo, makeNpc, tree } from "./characters.js";
import { NPC_V2_HUBS } from "./npc-v2.js";
import { buildInnVillage } from "./hub.js";
import { assignSchedules } from "./schedule.js";
import { addStaticContactShadow, clearStaticContactShadows } from "./contact-shadow.js";
import { addBuildingAO, clearBuildingAO, updateBuildingAO } from "./building-ao.js";
import { NPC_COLORS, buildAlleyCity, buildBeggarHq, buildCity, buildDock, buildIcePalace, buildJungle, buildMountainSect, buildStockade, addRoofPlatforms, building, gateAt, groundPlane, lanternAt, pineAt, rockAt, signpostAt } from "./hub-templates.js";
import { occluderSnapshot, tagNewOccluderMeshes, tagOccluder, tagOccluderMesh } from "./occluder.js";
import { batchStaticGroups } from "./static-batch.js";
import { windMat } from "./wind.js";
import { cityDressPlan, isCityDressLayout } from "./city-dress.js";
import { buildLuoyangPilot } from "./luoyang-pilot.js";
import { buildWuhanYellowCrane } from "./wuhan-yellow-crane.js";
import { luoyangSignDrop, cityAvenueSignDrop } from "./luoyang-buildings.js";
import { buildCityAvenuePilot, AVENUE_BATCH1_HUBS, isCityAvenueHub } from "./city-avenue-pilot.js";
import { AVENUE_BATCH2_HUBS } from "./city-avenue-pilot.js";
import { AVENUE_BATCH3_HUBS } from "./city-avenue-pilot.js";
import { roadDetailPoints } from "./ground-detail.js";
import { gateJoinPlan } from "./gate-join-plan.js";
import { buildArenaStage } from "./arena-kit.js";
import { arenaZonesFromLayout } from "./duel-rules.js";
import { lifeKeyFor, npcLifeState, wantedIdentityForSlot } from "./npc-life.js";
import { buildCourtyard } from "./courtyard-kits.js";
import { ROAD_LAYER_LIFT, ROAD_CURB_CENTER_ABOVE_BASE, roadSurfaceLayers, roadBaseY, arenaFloorCenterY, arenaRingY, layoutRoadSegments, canalBridgeZs } from "./road-grounding.js";
export { ROAD_LAYER_LIFT, roadSurfaceLayers } from "./road-grounding.js";

// ---------- 거점 레이아웃 데이터 빌더 (2026-12-27) ----------
// data/hub-layouts.json의 건물·길·소품·NPC 배치로 거점을 구성한다.
// 거점을 큰 영역으로 키울 때는 코드가 아니라 이 데이터에 건물/구역을 추가한다.
// 레이아웃이 없는 거점은 아래 타입 템플릿 빌더가 폴백으로 구성한다.
export function rotatedColliderDims(w, d, rotationY) {
  if (!rotationY) return [w, d];
  const c = Math.abs(Math.cos(rotationY)), s = Math.abs(Math.sin(rotationY));
  return [w * c + d * s, w * s + d * c]; // 회전 AABB 근사
}
// 길 층 분리(겹침 그래프 색칠 + 1.8cm 층간 띄움)와 지면 앉힘 규칙은
// road-grounding.js(순수 함수)가 맡는다 — tests/road-grounding.test.ts 가 같은 식을 검증한다.
// 경사로 옹벽 색: 거점 테라스와 같은 석재 색(없으면 경사로 색).
function rampWallColor(el, layout) {
  if (el.wallColor !== undefined) return el.wallColor;
  const terr = layout && layout.elements
    ? layout.elements.find((e) => e && e.kind === "terrace" && e.color !== undefined) : null;
  if (terr) return terr.color;
  return (el.surface || "path") === "path" ? 0xb9a77e : (el.color ?? 0x8a8a90);
}
// 경사로 옹벽 조각 1장(사각/사다리꼴 단면 × 두께) → 석재 메시. UV는 미터 기준으로 타일링한다.
function addRampWallMesh(piece, color) {
  const g = wallPieceGeometry(piece, TEXTURE_TILE_METERS.stone || 2.8);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(g.positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(g.uvs, 2));
  geo.setIndex(g.indices);
  addVertexGradient(geo, 0.74, 1.04); // 아래 어둡게(접지 그림자) · 위 밝게 — 다른 석재 상자와 같은 결
  const m = new THREE.Mesh(geo, texturedMat("stone", color, 1, 1, true));
  m.userData.rampWall = true;
  m.castShadow = false; m.receiveShadow = true;
  tagOccluderMesh(m, "never");
  M.chunkGroup.add(m);
  return m;
}

export function buildLayoutElement(el, loc, layout = null, gatePlan = null, elIndex = -1) {
  const baseY = el.baseY || 0;
  switch (el.kind) {
    case "hall": {
      // 무한 황학루 파일럿: 랜드마크 외관 + 다층 온디맨드 실내로 교체한다(다른 거점 무변경).
      if (loc && loc.id === "wuhan" && el.sign === "황학루") { buildWuhanYellowCrane(el, loc); break; }
      // 이름 붙은 건물은 문이 열려 들어갈 수 있다 (el.open=false로만 닫는다).
      // 열린 건물은 building()이 회전까지 반영해 벽·가구 충돌을 만든다.
      const open = el.open ?? !!el.sign;
      if (!open) { const [cw0, cd0] = rotatedColliderDims(el.w || 8, el.d || 6, el.rotationY || 0);
        (S.closedHalls = S.closedHalls || []).push({ minX: el.x - cw0 / 2, maxX: el.x + cw0 / 2,
          minZ: el.z - cd0 / 2, maxZ: el.z + cd0 / 2 }); }
      const g = building(el.x, el.z, el.w || 8, el.d || 6, el.h || 3.4, baseY,
        el.wallColor ?? 0xe8dcc0, el.roofColor ?? 0x4a4a55, el.sign || null,
        // 낙양 겹처마(double-eave) 열린 건물은 아래 겹처마 띠·주랑 들보가 현판 윗획 앞을 지나므로
        // openBuilding 이 현판을 그만큼 내려 단다 (다른 거점·변주는 0 그대로).
        { open, facility: el.facility, rotationY: el.rotationY || 0, pagoda: !!el.landmark,
          signDrop: loc && loc.id === "luoyang" ? luoyangSignDrop(layout, el)
            : (loc && isCityAvenueHub(loc.id) ? cityAvenueSignDrop(layout, el) : 0) });
      if (!open && el.rotationY && g) {
        g.rotation.y = el.rotationY;
        const [cw, cd] = rotatedColliderDims(el.w || 8, el.d || 6, el.rotationY);
        const col = colliders[colliders.length - 1];
        if (col) { col.minX = el.x - cw / 2; col.maxX = el.x + cw / 2;
          col.minZ = el.z - cd / 2; col.maxZ = el.z + cd / 2; }
      }
      break;
    }
    case "inn_building": { // 문 구멍 있는 벽 + 지붕 플랫폼 (실내 진입 가능)
      const w = el.w || 14, d = el.d || 10, h = el.h || 3.2;
      const WALL = el.wallColor ?? 0xe8dcc0, ROOF = el.roofColor ?? 0x4a4a55;
      addBuildingAO(el.x, el.z, w, d, h, baseY, 0);
      const innGroup = new THREE.Group(); innGroup.userData.occluderGroup = true;
      M.chunkGroup.add(innGroup);
      const saved = M.chunkGroup; M.chunkGroup = innGroup;
      const wall = (ww, dd, x, z) => { box(ww, h, dd, WALL, x, baseY + h / 2, z, M.chunkGroup, "wall");
        addCollider(x, z, ww, dd, baseY + h); };
      wall(w + 0.4, 0.4, el.x, el.z - d / 2);                    // 뒷벽
      wall(0.4, d + 0.4, el.x - w / 2, el.z);
      wall(0.4, d + 0.4, el.x + w / 2, el.z);                    // 옆벽
      const seg = (w - 2.4) / 2;
      wall(seg, 0.4, el.x - (1.2 + seg / 2), el.z + d / 2);      // 앞벽 (문 구멍 2.4m)
      wall(seg, 0.4, el.x + (1.2 + seg / 2), el.z + d / 2);
      box(2.4, 0.9, 0.4, WALL, el.x, baseY + h - 0.45, el.z + d / 2, M.chunkGroup, "wall"); // 문 위 인방
      for (const px of [-w / 2, -2.4, 2.4, w / 2])
        cyl(0.16, 0.16, h, 0xa03a2a, el.x + px, baseY + h / 2, el.z + d / 2 + 0.3);
      const roofL = box(w + 1.6, 0.25, d * 0.64, ROOF, el.x, baseY + h + 0.75, el.z - d * 0.26, M.chunkGroup, "roof");
      roofL.rotation.x = 0.24;
      const roofR = box(w + 1.6, 0.25, d * 0.64, ROOF, el.x, baseY + h + 0.75, el.z + d * 0.26, M.chunkGroup, "roof");
      roofR.rotation.x = -0.24;
      const ridge = box(w + 1.6, 0.3, 1.2, 0x3a3a44, el.x, baseY + h + 1.25, el.z, M.chunkGroup, "roof");
      M.innRoof = [roofL, roofR, ridge];
      tagOccluder(innGroup, "shell"); // 벽·기둥·지붕만
      M.chunkGroup = saved;
      // 폴백 객잔 지붕 실측: 폭 w+1.6(짧은쪽 처마 0.8m), 깊이 방향은
      // 경사 슬래브 끝이 ±(0.5708d+0.03). 플랫폼 입력 치수를 그 범위에
      // 맞춰 짧은쪽·긴쪽 처마 끝까지 덮는다.
      addRoofPlatforms(el.x, el.z, w + 0.2, d * 1.1416 - 1.34, baseY, h, false,
        { minX: el.x - w / 2, maxX: el.x + w / 2, minZ: el.z - d / 2, maxZ: el.z + d / 2, wallTopY: baseY + h }); // 지붕 윗면 (실내 천장 착지 방지)
      (S.doorZones ||= []).push({ minX: el.x - 1.2, maxX: el.x + 1.2,
        minZ: el.z + d / 2 - 0.52, maxZ: el.z + d / 2 + 0.22 }); // NPC 문틈 통과 구역 (앞벽 문 구멍 2.4m)
      if (el.sign) {
        const sign = label(el.sign, "#ffd75e");
        sign.position.set(el.x, baseY + h - 0.1, el.z + d / 2 + 0.6);
        sign.scale.set(3.2, 0.8, 1); tagOccluder(sign, "never");
        const signG = new THREE.Group(); signG.userData.buildingSign = true;
        signG.add(sign); M.chunkGroup.add(signG);
        (M.buildingSigns ||= []).push({ minX: el.x - w / 2, maxX: el.x + w / 2,
          minZ: el.z - d / 2, maxZ: el.z + d / 2, topY: baseY + 2.6, group: signG });
      }
      const holder = new THREE.Group(); holder.position.set(el.x, baseY, el.z);
      holder.userData.occluderGroup = true; M.chunkGroup.add(holder);
      AssetManager.place(el.asset || "inn", holder, { onLoad() {
        innGroup.visible = false; M.innRoof = [];
        if (!el.asset) {
          const beforePlaque = occluderSnapshot(holder);
          addInnPlaque(holder, el.sign || "客棧");
          tagNewOccluderMeshes(holder, beforePlaque, "never");
        }
      } });
      break;
    }
    case "den_building": { // 도박장: 서쪽 문, 지붕 플랫폼
      const w = el.w || 6, d = el.d || 6, h = el.h || 3.0;
      const DW = el.wallColor ?? 0x6a5548;
      addBuildingAO(el.x, el.z, w, d, h, baseY, 0);
      const shellMeshes = [];
      const dwall = (ww, dd, x, z) => {
        shellMeshes.push(box(ww, h, dd, DW, x, baseY + h / 2, z,
          M.chunkGroup, "wall"));
        addCollider(x, z, ww, dd, baseY + h);
      };
      dwall(w + 0.4, 0.4, el.x, el.z + d / 2);
      dwall(w + 0.4, 0.4, el.x, el.z - d / 2);
      dwall(0.4, d + 0.4, el.x + w / 2, el.z);
      const seg = (d - 1.6) / 2;
      dwall(0.4, seg, el.x - w / 2, el.z - (0.8 + seg / 2)); // 서쪽 벽 (문 틈)
      dwall(0.4, seg, el.x - w / 2, el.z + (0.8 + seg / 2));
      const dr = box(w + 1.2, 0.25, d + 1.2, el.roofColor ?? 0x3d2f3a,
        el.x, baseY + h + 0.35, el.z, M.chunkGroup, "roof");
      dr.rotation.z = 0.1; M.denRoof.push(dr); shellMeshes.push(dr);
      for (const m of shellMeshes) tagOccluderMesh(m, "shell");
      addRoofPlatforms(el.x, el.z, w, d, baseY, h, false,
        { minX: el.x - w / 2, maxX: el.x + w / 2, minZ: el.z - d / 2, maxZ: el.z + d / 2, wallTopY: baseY + h });
      (S.doorZones ||= []).push({ minX: el.x - w / 2 - 0.3, maxX: el.x - w / 2 + 0.25,
        minZ: el.z - 0.8, maxZ: el.z + 0.8 }); // NPC 문틈 통과 구역 (서쪽 문 구멍 1.6m)
      if (el.sign) {
        const dsign = label(el.sign, "#ff9a8a");
        dsign.position.set(el.x - w / 2 - 0.4, baseY + h - 0.3, el.z);
        dsign.scale.set(3.0, 0.75, 1); tagOccluder(dsign, "never");
        const signG = new THREE.Group(); signG.userData.buildingSign = true;
        signG.add(dsign); M.chunkGroup.add(signG);
        (M.buildingSigns ||= []).push({ minX: el.x - w / 2, maxX: el.x + w / 2,
          minZ: el.z - d / 2, maxZ: el.z + d / 2, topY: baseY + 2.6, group: signG });
      }
      tagOccluderMesh(box(2.2, 0.9, 1.1, 0x4a6a4a, el.x, baseY + 0.45, el.z),
        "interior"); // 노름판은 실내 가구
      addCollider(el.x, el.z, 2.2, 1.1, baseY + 0.95); // 노름판
      break;
    }
    case "gate": {
      if (el.style === "yard_gate") { // 마당 대문: 기둥 + 지붕 발판
        tagOccluderMesh(box(0.35, 2.6, 0.35, WOOD, el.x - 2, baseY + 1.3, el.z), "shell");
        tagOccluderMesh(box(0.35, 2.6, 0.35, WOOD, el.x + 2, baseY + 1.3, el.z), "shell");
        tagOccluderMesh(box(5.2, 0.3, 1.4, 0x4a4a55, el.x, baseY + 2.75, el.z,
          M.chunkGroup, "roof"), "shell");
        addPlatform(el.x, el.z, 5.2, 1.4, baseY + 2.9);
      } else {
        gateAt(el.x, el.z, baseY, el.sign || null, el.color ?? 0xa03a2a, el.rotationY || 0); // 간판 없는 문은 이름표 없음
      }
      break;
    }
    case "wall":
    case "fence": { // 성벽/담장: 충돌 + 윗면 플랫폼 (경공으로 오를 수 있다)
      const isWall = el.kind === "wall";
      const h = el.h || (isWall ? 4.5 : 1.1);
      // 문을 가로막는 구간은 문 구멍을 잘라 낸 조각들로 세운다 (gate-join-plan).
      const pieces = gatePlan?.splits.get(elIndex) ||
        [{ x: el.x, z: el.z, w: el.w || (isWall ? 10 : 4), d: el.d || (isWall ? 1.2 : 0.35) }];
      for (const p of pieces) {
        const m = box(p.w, h, p.d, el.color ?? (isWall ? 0x9a8a76 : 0x9a8a72),
          p.x, baseY + h / 2, p.z, M.chunkGroup, isWall ? "stone" : "wall");
        tagOccluderMesh(m, "shell");
        if (el.rotationY) m.rotation.y = el.rotationY;
        const [cw, cd] = rotatedColliderDims(p.w, p.d, el.rotationY || 0);
        addCollider(p.x, p.z, cw, cd, baseY + h);
        addPlatform(p.x, p.z, cw, cd, baseY + h);
      }
      break;
    }
    case "table": { // 부술 수 있는 탁자
      const g = new THREE.Group(); g.position.set(el.x, baseY, el.z); M.chunkGroup.add(g);
      const top = box(1.5, 0.1, 1.0, WOOD, 0, 0.78, 0, g, "wood");
      for (const [lx, lz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]])
        box(0.1, 0.75, 0.1, 0x5f3f24, lx, 0.38, lz, g);
      cyl(0.09, 0.11, 0.28, 0xd8d2c4, 0.3, 0.97, 0.1, g);
      const t = { group: g, top, x: el.x, z: el.z, broken: false, respawnT: 0 };
      tagOccluder(g, "never");
      AssetManager.place("table", g);
      addCollider(el.x, el.z, 1.5, 1.0, baseY + 0.85);
      addPlatform(el.x, el.z, 1.5, 1.0, baseY + 0.85);
      S.tables.push(t);
      break;
    }
    case "chest": {
      const g = new THREE.Group(); g.position.set(el.x, baseY, el.z); M.chunkGroup.add(g);
      box(1.1, 0.6, 0.75, 0x8a5a28, 0, 0.3, 0, g, "wood");
      const lid = box(1.15, 0.22, 0.8, 0xa06a30, 0, 0.7, 0, g);
      box(0.18, 0.3, 0.06, 0xd9b13d, 0, 0.55, 0.4, g);
      const lb = label("상자", "#ffd75e"); lb.position.set(0, 1.5, 0);
      lb.userData.keepWithAsset = true; g.add(lb);
      tagOccluder(g, "never");
      AssetManager.place("chest", g);
      addCollider(el.x, el.z, 1.1, 0.75, baseY + 0.85);
      S.chest = { group: g, lid, x: el.x, z: el.z, looted: false, refillT: 0 };
      break;
    }
    case "stall": { // 노점 (간판이 있어도 건물은 아니라 문 개념 없음)
      const g = new THREE.Group(); g.position.set(el.x, baseY, el.z);
      g.userData.occluderGroup = true;
      if (el.rotationY) g.rotation.y = el.rotationY;
      M.chunkGroup.add(g);
      const saved = M.chunkGroup; M.chunkGroup = g;
      tagOccluderMesh(box(el.w || 2.4, el.h || 0.9, el.d || 1.4, 0x8a6a44,
        0, (el.h || 0.9) / 2, 0, M.chunkGroup, "wood"), "never");
      tagOccluderMesh(box((el.w || 2.4) + 0.16, 0.1, (el.d || 1.4) + 0.16,
        0x6a4a2e, 0, (el.h || 0.9) + 0.05, 0), "never"); // 상판
      const stallShellBefore = occluderSnapshot(g);
      // 천막: 두 장으로 접힌 듯 기울고 가장자리 술
      const awn = box((el.w || 2.4) + 0.55, 0.08, (el.d || 1.4) * 0.62,
        el.color ?? 0xb05a3a, 0, 2.12, (el.d || 1.4) * 0.22, M.chunkGroup, "cloth");
      awn.rotation.x = 0.34;
      const awn2 = box((el.w || 2.4) + 0.55, 0.08, (el.d || 1.4) * 0.55,
        el.color ?? 0xb05a3a, 0, 2.2, -(el.d || 1.4) * 0.24, M.chunkGroup, "cloth");
      awn2.rotation.x = -0.22;
      for (const px of [-1, 1]) for (const pz of [-1, 1])
        cyl(0.05, 0.06, 2.05, 0x5f4630, px * ((el.w || 2.4) / 2), 1.02, pz * ((el.d || 1.4) / 2));
      tagNewOccluderMeshes(g, stallShellBefore, "shell"); // 천막·기둥만
      const stallPropsBefore = occluderSnapshot(g);
      // 진열 상품 (자루·항아리·과일 더미)
      for (let i = 0; i < 4; i++)
        cyl(0.22, 0.29, 0.42, [0xd98a6a, 0x9ab86a, 0xc2a878, 0xb86a8a][i],
          -0.85 + i * 0.57, (el.h || 0.9) + 0.3, -0.18);
      for (let i = 0; i < 5; i++) {
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6),
          mat([0xe86a4a, 0xf2c14e, 0x9ab86a][i % 3]));
        fruit.position.set(-0.6 + (i % 3) * 0.24, (el.h || 0.9) + 0.2 + Math.floor(i / 3) * 0.17, 0.38);
        fruit.castShadow = true; g.add(fruit);
      }
      if (el.sign) {
        const lb = label(el.sign, "#ffe9a8");
        lb.position.set(0, 2.45, 0.4); lb.scale.set(1.9, 0.48, 1); g.add(lb);
      }
      tagNewOccluderMeshes(g, stallPropsBefore, "never"); // 진열 상품·간판
      M.chunkGroup = saved;
      addStaticContactShadow(el.x, el.z, baseY, (el.w || 2.4) * 0.5, (el.d || 1.4) * 0.68, el.rotationY || 0);
      const [cw, cd] = rotatedColliderDims(el.w || 2.4, el.d || 1.4, el.rotationY || 0);
      addCollider(el.x, el.z, cw, cd, baseY + (el.h || 0.9) + 0.05);
      break;
    }
    case "canal": { // 운하: 물 평면 + 다리(들) + 배. 물은 헤엄쳐 건널 수 있다 (2026-12-31 수영)
      const cw = el.w || 7, cd = el.d || 60;
      groundPlane(cw, cd, 0x4a7a9a, el.x, el.z, 0.04, null); // 운하 물
      addWaterZone(el.x - cw / 2, el.x + cw / 2, el.z - cd / 2, el.z + cd / 2, 0.06, { depth: 1.4 });
      groundPlane(cw - 1.2, cd, 0x5a8ab0, el.x, el.z, 0.09, null); // 아래 수면과 5cm 분리(z-fighting 방지)
      // 데이터 다리 + 길이 건너는데 다리가 없는 지점(남경·양주)은 길 중심에 다리를 세운다.
      const bridges = canalBridgeZs(layout, { x: el.x, z: el.z, w: cw, d: cd,
        minX: el.x - cw / 2, maxX: el.x + cw / 2, minZ: el.z - cd / 2, maxZ: el.z + cd / 2,
        bridges: el.bridges && el.bridges.length ? el.bridges : [el.z - 2] });
      // 예전에는 다리 구간만 빼고 물 충돌체(top 0.55)를 깔아 기슭에서 걸어 들어갈 수
      // 없었고 점프해야 했다 (2026-12-31 사용자 제보). 이제 운하는 수영으로 건넌다.
      // NPC 길찾기는 물 구역을 blocked로 칠해 다리로 돌아간다 (pathfinding.js).
      for (const bz of bridges) {
        // 아치 다리: 상판 + 난간 + 계단 느낌의 양끝 경사
        tagOccluderMesh(box(cw + 1.2, 0.3, 3.0, 0xb8a888, el.x, 0.62, bz,
          M.chunkGroup, "stone"), "never");
        addPlatform(el.x, bz, cw + 1.2, 3.0, 0.77);
        // 낮은 다리 상판 측면도 고체다. step이라 경사로에서 걸어 오르는 동선은
        // 막지 않지만, 수영 중 상판을 뚫고 지나가지는 못한다.
        addCollider(el.x, bz, cw + 1.2, 3.0, 0.77, { step: true });
        for (const sz of [-1, 1]) {
          tagOccluderMesh(box(cw + 1.2, 0.5, 0.18, 0x9a8a76,
            el.x, 1.05, bz + sz * 1.4), "never");
          addCollider(el.x, bz + sz * 1.4, cw + 1.2, 0.18, 1.3);
        }
        for (const sx of [-1, 1]) {
          const ramp = box(1.6, 0.22, 3.0, 0xcbb98a, el.x + sx * (cw / 2 + 1.2), 0.38, bz);
          tagOccluderMesh(ramp, "never");
          ramp.rotation.z = -sx * 0.32;
          // 경사로 안쪽 끝을 상판 가장자리(cw/2+0.6)·상판 높이(0.77)에 정확히 맞춘다.
          // 예전엔 상판과 0.2m 겹치고 발끝이 0.05m 떠 있어 턱이 생겼다.
          const inner = el.x + sx * (cw / 2 + 0.6), outer = el.x + sx * (cw / 2 + 2.2);
          addRamp(Math.min(inner, outer), Math.max(inner, outer),
            bz - 1.5, bz + 1.5, "x", sx < 0 ? 0 : 0.77, sx < 0 ? 0.77 : 0, "path");
        }
      }
      break;
    }
    case "terrace": { // 산악 테라스: 플랫폼 + 절벽 측면 충돌
      const h = el.h || 3;
      tagOccluderMesh(box(el.w || 34, h, el.d || 6, el.color ?? 0x8a8a90,
        el.x, h / 2, el.z, M.chunkGroup, "stone"), "never").castShadow = false;
      tagOccluderMesh(box(el.w || 34, 0.18, el.d || 6, el.topColor ?? 0x7fae56,
        el.x, h + 0.05, el.z, M.chunkGroup, "ground"), "never").castShadow = false;
      addPlatform(el.x, el.z, el.w || 34, el.d || 6, h + 0.14);
      addCollider(el.x, el.z, el.w || 34, el.d || 6, h + 0.14);
      break;
    }
    case "ramp": { // 산길/비탈 경사로. surface: path(산길)|rough(거친 비탈)|slope(완충 비탈)
      const w = el.w || 4.4, d = el.d || 5, axis = el.axis || "z";
      const surface = el.surface || "path";
      if (axis === "z") addRamp(el.x - w / 2, el.x + w / 2, el.z - d / 2, el.z + d / 2, "z", el.h0, el.h1, surface);
      else addRamp(el.x - w / 2, el.x + w / 2, el.z - d / 2, el.z + d / 2, "x", el.h0, el.h1, surface);
      const run = axis === "z" ? d : w;
      const len = Math.hypot(run, el.h0 - el.h1);
      const color = surface === "path" ? 0xcbb98a : (el.color ?? 0x8a8a90);
      // 산길은 거친 비탈 위에 얹힌 길이다. 같은 중심·두께로 만들면 윗면이
      // 정확히 겹쳐 두 텍스처가 번갈아 이기며 깜빡이므로 7cm 띄운다.
      const lift = surface === "path" ? 0.07 : 0;
      const slab = axis === "z"
        ? box(w, 0.25, len, color, el.x, (el.h0 + el.h1) / 2 - 0.08 + lift, el.z, M.chunkGroup, "stone")
        : box(len, 0.25, d, color, el.x, (el.h0 + el.h1) / 2 - 0.08 + lift, el.z, M.chunkGroup, "stone");
      slab.userData.rampSurface = surface;
      if (axis === "z") slab.rotation.x = Math.atan2(el.h0 - el.h1, d);
      else slab.rotation.z = Math.atan2(el.h1 - el.h0, w);
      tagOccluderMesh(slab, "never");
      slab.castShadow = false;
      if (surface === "path" && axis === "z") // 산길 돌계단
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          tagOccluderMesh(box(w - 0.4, 0.14, 0.85, 0xb8a888, el.x,
            el.h0 + (el.h1 - el.h0) * t + 0.13, el.z - d / 2 + d * t), "never"); // 산길 윗면보다 확실히 위
        }
      // 옆면·밑면 석축 옹벽 + 측면 진입 차단 (2026-12-31 사용자 제보): 슬래브 밑 삼각형이 뻥 뚫려
      // 밑으로 들어갈 수 있던 문제. 노출 옆면·뜬 끝단만 옹벽을 세우고(넓은 rough 위 path 옆면은 묻힘 → 생략),
      // 콜라이더 top은 띠 최저 높이 - 0.05 → 경사로 위 보행은 그대로, 지면에서 밑으로 파고드는 발만 막는다.
      const wallPlan = rampWallPlan(el, layout && layout.elements ? layout.elements : [el]);
      const wallColor = rampWallColor(el, layout);
      for (const piece of wallPlan.pieces) addRampWallMesh(piece, wallColor);
      for (const c of wallPlan.colliders) addCollider(c.x, c.z, c.w, c.d, c.top);
      break;
    }
    case "courtyard": { // 거점 생활키트(약초원·다관·저잣거리) — courtyard-kits.js
      buildCourtyard(el);
      break;
    }
    case "arena": { // 연무장 바닥 — stage 설정이 있으면 높인 돌 연무대 키트(arena-kit.js)로
      if (el.stage) { buildArenaStage(el); break; }
      tagOccluderMesh(box(el.w || 13, 0.1, el.d || 5, 0xcbb98a,
        el.x, arenaFloorCenterY(layout, el), el.z, M.chunkGroup, "dirt"), "never").castShadow = false; // 지면 + 0.062 (겹친 길 최상층 +0.056 위)
      if (el.ring) {
        const ring = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24),
          new THREE.MeshBasicMaterial({ color: 0xd94f3d, transparent: true, opacity: 0.35,
            depthWrite: false, polygonOffset: true,
            polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        tagOccluderMesh(ring, "never");
        ring.rotation.x = -Math.PI / 2; ring.position.set(el.x, arenaRingY(layout, el), el.z);
        M.chunkGroup.add(ring);
      }
      break;
    }
    case "peak": { // 봉우리 (공용 landforms 산 생성기; el.snow로 설선 선택)
      const s = el.scale || 8;
      M.chunkGroup.add(mountainPeak({
        x: el.x, z: el.z, baseY, size: s, color: el.color ?? 0x8a8a90,
        snow: !!el.snow, seed: el.x * 31 + el.z * 17, ridges: 2,
        skirtColor: el.skirtColor ?? null,
      }));
      // 본봉·곁봉 분할 충돌체. 각 원을 건물·길·담장을 막지 않게 그 자리까지만 줄인다.
      for (const part of hubPeakColliderParts(el, layout ? layout.elements : [el], layout ? (layout.roads || []) : []))
        addCircleCollider(el.x + part.dx, el.z + part.dz, part.r, baseY + part.top);
      break;
    }
    case "signpost":
      signpostAt(el.x, el.z, baseY);
      break;
    default:
      console.warn("[hub-layout] 모르는 element kind:", el.kind);
  }
}
export function buildLayoutProp(prop) {
  const y = prop.baseY || 0, x = prop.x, z = prop.z;
  const g = new THREE.Group(); g.position.set(x, y, z);
  if (prop.rotationY) g.rotation.y = prop.rotationY;
  g.userData.staticBatch = true;
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  switch (prop.kind) {
    case "tree": M.chunkGroup = saved; tree(x, z, y, prop.color ?? 0x4e8a44); return;
    case "pine": M.chunkGroup = saved; pineAt(x, z, y, !!prop.snow); return;
    case "bamboo": M.chunkGroup = saved; bamboo(x, z, y); return;
    case "rock": M.chunkGroup = saved;
      addStaticContactShadow(x, z, y, 0.72 * (prop.scale || 1), 0.62 * (prop.scale || 1), prop.rotationY || 0);
      rockAt(x, z, y, prop.scale || 1, prop.color ?? 0x8a8a90); return;
    case "lantern": M.chunkGroup = saved;
      lanternAt(x, z, y, prop.color ?? 0xc23a2a); return;
    case "crate":
      box(0.9, 0.85, 0.9, 0xa8885e, 0, 0.42, 0, M.chunkGroup, "wood");
      box(0.95, 0.12, 0.95, 0x8a6a44, 0, 0.9, 0);
      addCollider(x, z, 0.95, 0.95, y + 0.95);
      addStaticContactShadow(x, z, y, 0.68, 0.68, prop.rotationY || 0);
      break;
    case "jar": {
      const jarBody = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 9),
        mat(prop.color ?? 0x9a6a52));
      jarBody.scale.y = 1.05; jarBody.position.y = 0.46; jarBody.castShadow = true; g.add(jarBody);
      cyl(0.24, 0.3, 0.22, 0x7a5238, 0, 0.95, 0);
      cyl(0.3, 0.3, 0.07, 0x6a4530, 0, 1.08, 0); // 뚜껑
      cyl(0.47, 0.47, 0.09, 0x7a5238, 0, 0.52, 0); // 띠 무늬
      addCollider(x, z, 0.8, 0.8, y + 1.0);
      addStaticContactShadow(x, z, y, 0.52, 0.52, prop.rotationY || 0);
      break;
    }
    case "cart": // 손수레
      box(1.7, 0.14, 1.05, 0x8a6a44, 0, 0.62, 0, M.chunkGroup, "wood");
      for (const sz of [-1, 1]) box(1.7, 0.42, 0.09, 0x7a5a38, 0, 0.88, sz * 0.5, M.chunkGroup, "wood");
      box(0.09, 0.42, 1.05, 0x7a5a38, -0.82, 0.88, 0);
      box(0.8, 0.55, 0.8, 0xc2a878, -0.3, 1.15, 0);
      cyl(0.3, 0.38, 0.6, 0xb89a6a, 0.45, 1.05, 0.15); // 자루
      for (const sz of [-1, 1]) {
        const wheel = cyl(0.44, 0.44, 0.09, 0x5f4630, 0.25, 0.44, sz * 0.58, M.chunkGroup, 14);
        wheel.rotation.x = Math.PI / 2;
        for (let k = 0; k < 3; k++) { // 바퀴살
          const spoke = box(0.8, 0.06, 0.05, 0x8a6a44, 0.25, 0.44, sz * 0.64);
          spoke.rotation.z = k * Math.PI / 3;
        }
        box(1.15, 0.08, 0.08, 0x5f4630, 1.28, 0.58, sz * 0.4);
      }
      addCollider(x, z, 1.8, 1.2, y + 1.0);
      addStaticContactShadow(x, z, y, 1.08, 0.74, prop.rotationY || 0);
      break;
    case "well": // 우물
      cyl(0.78, 0.88, 0.85, 0x9a8a76, 0, 0.42, 0, M.chunkGroup, 12, "stone");
      cyl(0.84, 0.84, 0.14, 0xb8a888, 0, 0.9, 0, M.chunkGroup, 12, "stone"); // 테두리
      cyl(0.62, 0.62, 0.1, 0x2a4a5e, 0, 0.84, 0);
      for (const sx of [-1, 1]) box(0.13, 1.85, 0.13, 0x5f4630, sx * 0.82, 1.3, 0);
      const wellRoof1 = box(2.1, 0.12, 0.85, 0x4a4a55, 0, 2.32, -0.36, M.chunkGroup, "roof");
      wellRoof1.rotation.x = 0.42;
      const wellRoof2 = box(2.1, 0.12, 0.85, 0x4a4a55, 0, 2.32, 0.36, M.chunkGroup, "roof");
      wellRoof2.rotation.x = -0.42;
      cyl(0.07, 0.07, 1.7, 0x7a5230, 0, 1.95, 0).rotation.z = Math.PI / 2; // 두레박 축
      cyl(0.16, 0.2, 0.3, 0x8a6a44, 0, 1.25, 0); // 두레박
      addCollider(x, z, 1.6, 1.6, y + 0.9);
      addStaticContactShadow(x, z, y, 0.98, 0.98, prop.rotationY || 0);
      break;
    case "boat": // 운하 배 (뱃사공 옆)
      box(1.7, 0.5, 4.2, 0x7a5230, 0, 0.3, 0, M.chunkGroup, "wood");
      const bow = box(1.45, 0.5, 1.1, 0x7a5230, 0, 0.48, 2.45, M.chunkGroup, "wood");
      bow.rotation.x = -0.38;
      const stern = box(1.45, 0.5, 1.0, 0x7a5230, 0, 0.45, -2.4, M.chunkGroup, "wood");
      stern.rotation.x = 0.34;
      for (const sx of [-1, 1]) box(0.12, 0.34, 4.3, 0x8a6a44, sx * 0.82, 0.68, 0);
      const cabinRoof = cyl(0.85, 0.85, 1.9, 0x9a7a52, 0, 0.95, -0.6, M.chunkGroup, 10);
      cabinRoof.rotation.x = Math.PI / 2; cabinRoof.scale.set(1, 1, 0.62); // 둥근 지붕 선실
      cyl(0.05, 0.05, 3.0, 0x5f4630, 0, 1.9, 1.2);
      windBox(0.06, 0.7, 0.5, 0xc23a2a, 0, 3.05, 1.45, M.chunkGroup, { amplitude: 0.12 }); // 깃발
      // 선체는 고체다. 부두·기슭에서 낮은 단차로 올라타는 동선은 step으로
      // 허용하되, 수영 중 선체를 뚫고 지나가지는 못하게 한다.
      const [boatCw, boatCd] = rotatedColliderDims(1.76, 5.9, prop.rotationY || 0);
      addCollider(x, z, boatCw, boatCd, y + 0.85, { step: true });
      addPlatform(x, z, boatCw, boatCd, y + 0.85);
      addStaticContactShadow(x, z, y, 1.02, 2.2, prop.rotationY || 0);
      break;
    case "banner": // 깃발/현수막 기둥
      cyl(0.07, 0.09, 3.6, 0x5f4630, 0, 1.8, 0);
      windBox(0.08, 1.9, 0.65, prop.color ?? 0xc23a2a, 0, 2.45, 0.42);
      addCollider(x, z, 0.35, 0.35, y + 3.6);
      addStaticContactShadow(x, z, y, 0.34, 0.34, prop.rotationY || 0);
      break;
    case "herb": { // 약초 등 수집물
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 6),
          mat(prop.color ?? 0x5a9a4a));
        leaf.position.set(Math.cos(i * 1.26) * 0.22, 0.28, Math.sin(i * 1.26) * 0.22);
        leaf.castShadow = true; g.add(leaf);
      }
      cyl(0.09, 0.13, 0.3, 0xd98ab8, 0, 0.45, 0); // 꽃
      addStaticContactShadow(x, z, y, 0.36, 0.36, prop.rotationY || 0);
      break;
    }
    case "pagoda": { // 탑림 석탑: 기단 + 층층 탑신·처마 + 금 상륜 (2026-12-29 소림사 밀도 개편)
      const s = prop.scale || 1;
      const color = prop.color ?? 0x9a9488;
      const dark = new THREE.Color(color).offsetHSL(0, 0, -0.09).getHex();
      box(1.5 * s, 0.3 * s, 1.5 * s, color, 0, 0.15 * s, 0, M.chunkGroup, "stone");
      box(1.15 * s, 0.24 * s, 1.15 * s, dark, 0, 0.42 * s, 0);
      const tiers = Math.max(3, Math.min(6, Math.round(3 + s)));
      let ty = 0.54 * s;
      for (let i = 0; i < tiers; i++) {
        const k = 1 - i * 0.14;
        const bw = 0.8 * s * k, bh = 0.42 * s;
        box(bw, bh, bw, color, 0, ty + bh / 2, 0, M.chunkGroup, "stone");
        ty += bh;
        const ew = bw + 0.44 * s * k;
        box(ew, 0.12 * s, ew, dark, 0, ty + 0.06 * s, 0, M.chunkGroup, "roof");
        box(ew * 0.6, 0.1 * s, ew * 0.6, color, 0, ty + 0.17 * s, 0, M.chunkGroup, "stone");
        ty += 0.22 * s;
      }
      cyl(0.05 * s, 0.09 * s, 0.5 * s, 0xd9b13d, 0, ty + 0.25 * s, 0, M.chunkGroup, 8);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 8, 6), mat(0xd9b13d));
      fin.position.set(0, ty + 0.56 * s, 0); fin.castShadow = true; g.add(fin);
      addCollider(x, z, 1.5 * s, 1.5 * s, y + ty + 0.5 * s);
      addStaticContactShadow(x, z, y, 0.92 * s, 0.92 * s, prop.rotationY || 0);
      tagOccluder(g, "shell"); M.chunkGroup = saved; return;
    }
    case "dummy": { // 목인항 목인 (나무 기둥 + 짚 몸통 훈련용 목인)
      // 밑동을 축으로 실시간으로 기울 수 있게 부품을 pivot 그룹에 담는다
      // (pivot 은 Group 이라 static-batch 병합에서 자동으로 빠진다).
      const s = prop.scale || 1;
      const pivot = new THREE.Group(); g.add(pivot);
      g.userData.staticBatch = false;
      const P = pivot;
      cyl(0.13 * s, 0.17 * s, 0.5 * s, 0x5f4630, 0, 0.25 * s, 0, P, 8);
      cyl(0.07 * s, 0.07 * s, 1.5 * s, 0x6a4f30, 0, 1.25 * s, 0, P, 8);
      box(1.3 * s, 0.14 * s, 0.14 * s, 0x6a4f30, 0, 1.78 * s, 0, P);
      box(0.26 * s, 0.2 * s, 0.2 * s, 0xb89a6a, 0, 1.9 * s, 0, P);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27 * s, 0.2 * s, 0.78 * s, 9), mat(0xc2a878));
      body.position.set(0, 1.4 * s, 0); body.castShadow = true; P.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 9, 7), mat(0xd8c8a0));
      head.position.set(0, 2.05 * s, 0); head.castShadow = true; P.add(head);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.29 * s, 0.29 * s, 0.1 * s, 9), mat(0x9a3a2a));
      band.position.set(0, 1.5 * s, 0); P.add(band);
      addCollider(x, z, 0.7 * s, 0.7 * s, y + 2.2 * s);
      addStaticContactShadow(x, z, y, 0.5 * s, 0.5 * s, prop.rotationY || 0);
      // 목인은 어느 거점에서든 목인항 수련 상호작용 지점이 된다 (arena-pilot.js)
      (S.arenaStations ||= []).push({ kind: "dummies", hubId: S.locationId, x, z, y,
        title: "목인항", radius: 2.4, points: [{ x, z }], source: "prop" });
      // 전 거점 목인 실제 타격 대상으로 등록 — pivot 을 밑동 축으로 기울인다.
      // 소림 실연 NPC도 같은 레지스트리를 쓴다.
      (M.dummies ||= []).push({
        x, y, z, scale: s, group: g, pivot, state: createDummyState() });
      tagOccluder(g, "shell"); M.chunkGroup = saved; return;
    }
    case "incense": { // 향로 (사찰 마당·전각 앞)
      const s = prop.scale || 1;
      cyl(0.5 * s, 0.62 * s, 0.16 * s, 0x9a8a76, 0, 0.08 * s, 0, M.chunkGroup, 12, "stone");
      for (const a of [0, 2.094, 4.188])
        cyl(0.07 * s, 0.09 * s, 0.34 * s, 0x6a5a44, Math.cos(a) * 0.3 * s, 0.35 * s, Math.sin(a) * 0.3 * s, M.chunkGroup, 7);
      cyl(0.44 * s, 0.32 * s, 0.42 * s, 0x6a5a44, 0, 0.7 * s, 0, M.chunkGroup, 12);
      cyl(0.5 * s, 0.44 * s, 0.09 * s, 0x7a6a50, 0, 0.95 * s, 0, M.chunkGroup, 12);
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.27 * s, 9, 6), glowMat(0xff7a2a, 0.9));
      ember.scale.y = 0.5; ember.position.set(0, 0.97 * s, 0); g.add(ember);
      for (const dx of [-0.12, 0, 0.12])
        cyl(0.015 * s, 0.015 * s, 0.42 * s, 0x7a3a2a, dx * s, 1.22 * s, 0, M.chunkGroup, 5);
      addCollider(x, z, 1.1 * s, 1.1 * s, y + 1.0 * s);
      addStaticContactShadow(x, z, y, 0.62 * s, 0.62 * s, prop.rotationY || 0);
      break;
    }
    default:
      console.warn("[hub-layout] 모르는 prop kind:", prop.kind);
  }
  tagOccluder(g, "never"); // 상자·항아리·수레·우물·배·깃발·약초 등 소품
  M.chunkGroup = saved;
  if (prop.tag) { // 퀘스트 수집물: 이름표 + 상호작용 수집 (actions.js)
    const lb = label(prop.label || prop.tag, "#b8ffb8");
    lb.position.set(0, 1.15, 0); lb.scale.set(1.5, 0.38, 1);
    tagOccluder(lb, "never"); g.add(lb);
    S.collectibles.push({ tag: prop.tag, label: prop.label || prop.tag,
      x, y, z, group: g, taken: false });
  }
}
// 바닥 디테일 산포: 길 가장자리 풀 포기, 낙엽, 물웅덩이 반사.
// 전부 InstancedMesh라 거점이 커도 드로우콜은 몇 개뿐이다.
// 지점 계산은 ground-detail.js(순수 함수)가 맡는다 — 고가 길 가장자리 풀은
// 받쳐 주는 테라스 안에 드는 것만 남겨 허공에 뜨지 않게 한다 ([#836]).
export function scatterGroundDetail(layout) {
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const { tufts: verge, leaves, puddles } = roadDetailPoints(layout);
  const dummy = new THREE.Object3D();
  const addInstanced = (geo, material, pts, place) => {
    if (!pts.length) return;
    const inst = new THREE.InstancedMesh(geo, material, pts.length);
    pts.forEach(([x, z, y], i) => { place(x, z, i, y || 0); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix); });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    tagOccluderMesh(inst, "never"); // 풀·낙엽·물웅덩이는 가림 후보가 아니다
    M.chunkGroup.add(inst);
  };
  // roadDetailPoints 의 y 는 길이 딛고 선 지면 높이다(평지 0, 테라스 윗면).
  addInstanced(tuftGeometry(), tuftMaterial(0x6fa84e), verge, (x, z, i, y) => {
    dummy.position.set(x, y + 0.02, z);
    dummy.rotation.set(0, rnd() * 6.28, 0);
    const sc = 0.65 + rnd() * 0.55; dummy.scale.set(sc, sc * (0.75 + rnd() * 0.45), sc);
  });
  addInstanced(new THREE.CircleGeometry(0.22, 6),
    new THREE.MeshPhongMaterial({ color: 0xc88a4a, polygonOffset: true,
      polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), leaves, (x, z, i, y) => {
      dummy.position.set(x, y + 0.09, z); // 길 윗면(지면 최대 +0.056)보다 3.4cm 위
      dummy.rotation.set(-Math.PI / 2, 0, rnd() * 6.28);
      const sc = 0.7 + rnd() * 1.1; dummy.scale.set(sc, sc * 0.7, 1);
    });
  addInstanced(scaleWaterUV(new THREE.CircleGeometry(0.85, 14), 1.7, 1.7),
    waterMat(0x9ac4dc), puddles, (x, z, i, y) => {
    dummy.position.set(x, y + 0.08, z); // 길 윗면(지면 최대 +0.056)보다 2.4cm 위(z-fighting 방지)
    dummy.rotation.set(-Math.PI / 2, 0, rnd() * 6.28);
    dummy.scale.set(1 + rnd() * 0.9, 0.62 + rnd() * 0.5, 1);
  });
  return { tufts: verge.length, leaves: leaves.length, puddles: puddles.length };
}
export function buildHubFromLayout(loc, layout) {
  S.tables = []; S.chest = null; M.innRoof = []; M.denRoof = []; M.buildingSigns = [];
  S.openBuildings = []; S.collectibles = []; S.closedHalls = []; S.doorZones = [];
  S.arenaStations = []; // 연무대 상호작용 지점 (arena-kit.js·dummy prop이 등록)
  S.courtyardStations = []; // 거점 생활키트 상호작용 지점 (courtyard-kits.js가 등록)
  M.plumClimbFx = null; M.plumClimbCourse = null; S.plumClimb = null; // 전 거점 매화장 실제 코스 런타임(거점 로드 때 초기화)
  M.archeryRange = null; S.archeryGame = null; S.dummyTraining = null; // 궁도·목인항 실제 행동 수련 런타임
  M.herbGarden = null; M.herbGameFx = null; S.herbGame = null; // 약초밭 솟음·채집 미니게임 런타임(거점 로드 때 초기화)
  M.dummies = []; M.masteryDemo = null; // 소림 실연(목인 스프링·매화장 사범) 런타임 — 거점 로드 때 초기화
  groundPlane(layout.ground.w, layout.ground.d, layout.ground.color,
    layout.ground.x || 0, layout.ground.z || 0);
  const roadLayers = roadSurfaceLayers(layout.roads || []);
  // 운하를 건너는 길은 양안에서 끊고 다리 상판이 잇는다 (2026-12-31 사용자 제보:
  // 다리 아래로 더 넓은 도로가 물 위를 가로지르면 다리가 무의미해 보인다).
  layoutRoadSegments(layout).forEach((road) => {
    const roadIdx = road.roadIndex;
    const lift = 0.03 + roadLayers[roadIdx] * ROAD_LAYER_LIFT;
    // 돌길 높이는 데이터의 road.y 가 아니라 실제 충돌 지면(테라스 윗면·평지 0)에서
    // -0.08 로 앉힌다 (소림사 파일럿 5.30 = 5.38 - 0.08). 그래야 발끝이 돌판에 파묻히지 않는다.
    const baseY = roadBaseY(layout, road.sourceRoad || road);
    const m = box(road.w, 0.07, road.d, road.color ?? 0xcbb98a,
      road.x, baseY + 0.035 + lift, road.z, M.chunkGroup, "paving");
    m.userData.roadLayer = roadLayers[roadIdx];
    tagOccluderMesh(m, "never");
    m.castShadow = false;
    if (road.rotationY) m.rotation.y = road.rotationY;
    // 길 가장자리 돌 띠 (경계가 자연스럽게 읽히게). 방향은 끊기 전 원본 길 기준 —
    // 운하에서 잘린 조각은 폭·깊이 대소가 뒤집힐 수 있다.
    const src = road.sourceRoad || road;
    const alongX = src.w >= src.d;
    for (const side of [-1, 1]) {
      const ew = alongX ? road.w : 0.42, ed = alongX ? 0.42 : road.d;
      const ex = alongX ? road.x : road.x + side * (road.w / 2 + 0.18);
      const ez = alongX ? road.z + side * (road.d / 2 + 0.18) : road.z;
      const edge = box(ew, 0.1, ed, 0x9a8a76, ex, baseY + ROAD_CURB_CENTER_ABOVE_BASE + lift, ez, M.chunkGroup, "stone");
      tagOccluderMesh(edge, "never");
      edge.castShadow = false;
    }
  });
  scatterGroundDetail(layout);
  const gatePlan = gateJoinPlan(layout.elements || []);
  layout.elements.forEach((el, i) => buildLayoutElement(el, loc, layout, gatePlan, i));
  // 문·성벽 접합: 구멍 양옆을 같은 벽으로 메우고 성벽 문은 인방·지붕으로
  // 잇는다. 패방이 성벽에서 떨어져 홀로 서지 않게 한다 (gate-join-plan).
  for (const f of gatePlan.fills) {
    const m = box(f.w, f.h, f.d, f.color ?? 0x9a8a76,
      f.x, f.baseY + f.h / 2, f.z, M.chunkGroup, f.kind === "wall" ? "stone" : "wall");
    tagOccluderMesh(m, "shell");
    addCollider(f.x, f.z, f.w, f.d, f.baseY + f.h);
    addPlatform(f.x, f.z, f.w, f.d, f.baseY + f.h);
  }
  for (const gate of gatePlan.gates) {
    if (gate.lintel) {
      const L = gate.lintel, lh = L.y1 - L.y0;
      const m = box(L.w, lh, L.d, L.color ?? 0x9a8a76,
        L.x, L.y0 + lh / 2, L.z, M.chunkGroup, "stone");
      tagOccluderMesh(m, "shell");
      addCollider(L.x, L.z, L.w, L.d, L.y1, { bottom: L.y0 });
      // 인방은 머리 위 구조물이다. overhead 표시가 없으면 플랫폼 top=충돌체 top이라
      // 지형 표면으로 잡혀 문 아래 진입이 경사 판정에 막힌다 (무한 남문 제보).
      addPlatform(L.x, L.z, L.w, L.d, L.y1, { kind: "overhead" });
    }
    if (gate.roof) {
      const R = gate.roof, rh = R.y1 - R.y0;
      const m = box(R.w, rh, R.d, R.color, R.x, R.y0 + rh / 2, R.z,
        M.chunkGroup, "roof");
      tagOccluderMesh(m, "shell");
      addPlatform(R.x, R.z, R.w, R.d, R.y1, { kind: "overhead" });
    }
  }
  for (const prop of layout.props || []) buildLayoutProp(prop);
  if (isCityDressLayout(layout)) buildCityDressing(layout, loc); // 도시 대로·빈 터 생활 장식 (2026-12-29 Phase 2)
  // 낙양 파일럿(2026-12-31): 대로 생활화(InstancedMesh 묶음) + 건물 실루엣 변주 — 낙양 1곳에만 옵트인!
  if (loc && loc.id === "luoyang") buildLuoyangPilot(layout, loc);
  // 대도시 대로 생활화 1차(2027-01-01): 개봉·서안·항주 — 같은 공용 빌더에 도시 테마를 주입해 옵트인
  if (loc && AVENUE_BATCH1_HUBS.includes(loc.id)) buildCityAvenuePilot(layout, loc);
  // 대도시 대로 생활화 2차(2027-01-02): 소주·성도·양주·금릉 — 같은 공용 빌더(avenueThemeFor)로 옵트인
  if (loc && AVENUE_BATCH2_HUBS.includes(loc.id)) buildCityAvenuePilot(layout, loc);
  // 대도시 대로 생활화 3차(2027-01-02): 무한·중경·제남 — 11도시 완성, 같은 공용 빌더로 옵트인
  if (loc && AVENUE_BATCH3_HUBS.includes(loc.id)) buildCityAvenuePilot(layout, loc);
  // 열린 전각이 운하·연못 물구역과 겹치면(수로 위에 전각을 세운 레이아웃) 실내 마루(수면 +0.18m)가
  // 물 사각형 안에 들어가 플레이어가 들어가면 수영으로 가라앉았다 (2027-01-02 성도 6채·개봉 3채·제남 1채).
  // 물구역에서 열린 전각 발자국을 도려내 실내·문턱을 마른 마루로 둔다 (물 평면 메시는 마루·기단 아래라 시각 변화 없음).
  if ((S.openBuildings || []).length && waterZones.length) {
    const carved = carveWaterZonesByRects(waterZones,
      S.openBuildings.map((b) => ({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ })));
    waterZones.length = 0; waterZones.push(...carved);
  }
  // NPC 배치 (데이터). 특수 역할(협객/도적/복수자)은 전역 참조와 이벤트를 연결한다.
  // 인물 프로필 레이어: 전 29거점(소림 포함)이 거점별 JSON(data/npc-profiles/{hubId}.json)을 미리 받아 둔
  // 캐시(npcProfilesFor)에서 읽는다 — 소림 프로필 디렉터리 통합(2026-12-31).
  const hubId = S.locationId;
  const profList = npcProfilesFor(hubId);
  const profMap = profList && profList.length ? profileMap(profList) : null;
  const npcV2 = NPC_V2_HUBS.has(hubId); // 전 29거점 새 원형 모델 v2 (HERO_NPCS·shaolin_abbot 은 전용 모델 보존)
  // 머리 위 2줄 이름표(이름 + 직함). 프로필이 있으면 실명·직함·별호 색, 없으면 1줄 직함 그대로.
  const applyNpcProfile = (npc, prof, def) => {
    npc.profile = prof;
    npc.roleTitle = prof.title || def.name; // 원래 직함 보존 (기존 name 매칭 호환)
    npc.title = npc.roleTitle;
    npc.name = prof.name; // 개인 이름·법명
    // 머리 위 이름표를 실명 + 직함 2줄로 교체 (라벨 스프라이트는 공유 캐시 → 교체만 한다)
    if (npc.mesh.label) npc.mesh.group.remove(npc.mesh.label);
    const sub = nameplateSub(prof);
    const lb = label(nameplateText(prof), prof.epithet ? "#ffe9a8" : "#fff", sub ? { sub } : null);
    lb.position.y = sub ? 2.52 : 2.45; // 2줄 배지는 조금 높게 — 정수리·관모와 겹치지 않게
    npc.mesh.group.add(lb); npc.mesh.label = lb;
  };
  for (const def of layout.npcs) {
    // 현상수배범은 명부가 정한다: 은퇴한 슬롯은 비어 있고, 재배치된
    // 새 수배범은 바뀐 이름으로 선다 (npc-life.js, 2026-12-31 피드백).
    const wantedIdentity = def.job === "wanted"
      ? wantedIdentityForSlot(npcLifeState(S), def.id, S.gameMin) : null;
    if (def.job === "wanted" && !wantedIdentity) continue;
    const prof0 = profMap ? profMap.get(def.id) : null;
    const npc = makeNpc(def.id, wantedIdentity?.display || def.name, def.x, def.z,
      def.color ?? NPC_COLORS[def.role] ?? 0x9a7a4a, def.line, def.role, def.y || 0,
      npcV2 ? { npcV2: true, profile: prof0, roleTitle: def.name, job: def.job, zone: def.zone, hub: hubId } : undefined);
    if (profMap) {
      const prof = profMap.get(def.id);
      if (prof) applyNpcProfile(npc, prof, def);
    }
    npc.job = def.job || null;          // 서비스/의뢰 수주 메뉴 결정 (actions.js)
    npc.faction = def.faction || null;  // 접경 시장 연락책·순찰처럼 거점 진영과 다를 때
    npc.zone = def.zone || null;
    npc.sectId = def.sectId || null;    // 방문 문파 제자·동문 지원 판정 (sim.js)
    npc.route = def.route || null;      // 일과 동선 (sim.js, A* 경유)
    npc.routeIdx = 0; npc.routePauseT = 0;
    npc.wanderRadius = def.wanderRadius ?? null;
    npc.arenaRole = def.arenaRole || null; // 연무대 역할: spar_master(친선 비무)·rumor(소문꾼) — arena-pilot.js
    npc.courtyardRole = def.courtyardRole || null; // 생활키트 역할: herb_keeper·tea_master·go_master·food_vendor·curio_vendor·gossip — courtyard-pilot.js
    if (def.speed) npc.speed = def.speed;
    if (def.job === "wanted") {
      npc.aggressor = true; // 현상수배범: 토벌 대상(악당 판정)
      npc.wantedGeneration = wantedIdentity.generation;
      npc.wantedName = wantedIdentity.name;
      npc.lifeKey = lifeKeyFor(npc);
      // 명부에 살아 있는 정체성은 이전 점유자의 사망 기록을 물려받지 않는다.
      npc.dead = false; npc.downed = false; npc.downT = 0;
      if (!(npc.hp > 0)) npc.hp = npc.maxHp;
      npc.active = true;
      if (npc.mesh?.group) npc.mesh.group.visible = true;
    }
    if (def.id === "innkeeper") M.innkeeper = npc;
    if (def.id === "merchant") M.merchant = npc;
    if (def.role === "hero") {
      M.hero = npc; M.hero.maxHp = 90; if (!S.npcPersist.hero) M.hero.hp = 90;
      S.hero = { npc: M.hero, state: "patrol", wp: 0, timer: 0, loseT: 0,
        waypoints: layout.patrolWaypoints || [[def.x, def.z]] };
    }
    if (def.role === "bandit") {
      M.bandit = npc; M.bandit.aggressor = true;
      M.bandit.maxHp = 55; if (!S.npcPersist.bandit) M.bandit.hp = 55;
      S.banditEvent = { state: "waiting", timer: 14, witnessed: false, shoveT: 0 };
    }
    if (def.role === "revenge") {
      M.brother = npc; M.brother.maxHp = 80;
      if (!S.npcPersist.brother) M.brother.hp = 80;
      if (def.inactive) { M.brother.active = false; M.brother.mesh.group.visible = false; }
    }
  }
  // 늦게 도착한 거점 프로필 JSON(진입 전 미리 받지 못한 경우): 도착하면 같은 거점 NPC 에 이름·직함·DNA 를 덧입힌다.
  if (npcV2 && !profMap) {
    const npcsAtBuild = S.npcs;
    preloadNpcProfiles(hubId).then((list) => {
      if (!list || !list.length) return; // 실패 시 직함 이름 그대로 안전 폴백
      if (S.locationId !== hubId || S.npcs !== npcsAtBuild) return; // 이미 다른 거점으로 떠났다
      const lateMap = profileMap(list);
      const defById = new Map(layout.npcs.map((d) => [d.id, d]));
      for (const npc of npcsAtBuild) {
        if (npc.profile) continue;
        const prof = lateMap.get(npc.id), def = defById.get(npc.id);
        if (!prof || !def) continue;
        applyNpcProfile(npc, prof, def);
        if (npc.mesh && typeof npc.mesh.refreshNpcV2Profile === "function") npc.mesh.refreshNpcV2Profile(prof, def);
      }
    });
  }
  S.bounds = { ...layout.bounds }; // safeSpawnNear가 쓰므로 NPC 재배치 전에 설정
  assignSchedules(S.npcs, layout); // 시간대 일과 앵커 + 현재 시간대 위치 배치
  // 닫힌 건물 안에 스폰된 NPC(항주 배회 주민 등)는 벽을 뚫고 나오므로 밖으로 옮긴다
  for (const npc of S.npcs) {
    if ((S.closedHalls || []).some((r) => npc.pos.x > r.minX && npc.pos.x < r.maxX &&
        npc.pos.z > r.minZ && npc.pos.z < r.maxZ)) {
      const spot = safeSpawnNear(npc.pos.x, npc.pos.z);
      npc.pos.set(spot.x, spot.y, spot.z);
      if (npc.home) { npc.home.x = spot.x; npc.home.z = spot.z; }
    }
  }
  // 거점을 떠났다 돌아와도 객잔 상태 유지 (기존 동작)
  if (loc.id === "inn_village" && S.innPersist) {
    const ip = S.innPersist;
    ip.tablesBroken.forEach((b, i) => { if (b && S.tables[i]) {
      S.tables[i].broken = true; S.tables[i].respawnT = 25;
      S.tables[i].group.rotation.z = 0.5; S.tables[i].group.position.y = -0.25; } });
    if (ip.chestLooted && S.chest) { S.chest.looted = true; S.chest.refillT = 35;
      S.chest.lid.rotation.x = -0.9; S.chest.lid.position.z = -0.3; }
    S.banditEvent = ip.banditEvent;
    if (S.hero && ip.heroState && ip.heroState !== "fight" && ip.heroState !== "warn")
      S.hero.state = ip.heroState;
  }
}
// ---------- 도시 대로 생활 장식 메시 생성 (2026-12-29 Phase 2 · Unit 5) ----------
// 계획(city-dress.js, 순수 계산)을 메시로 만든다. 수목·대나무·등롱은 기존 빌더
// (에셋 LOD·등롱 풀·충돌·가림 분류 재사용), 반복 소품(석화분·관목·꽃·깃발·장독)은
// InstancedMesh로 종류당 1~4 드로우콜만 쓴다.
function dressInstanced(items, geo, material, setup, addColliderFn = null) {
  if (!items.length) return null;
  const inst = new THREE.InstancedMesh(geo, material, items.length);
  const d = new THREE.Object3D();
  items.forEach((it, i) => {
    d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1);
    setup(it, d, i); d.updateMatrix(); inst.setMatrixAt(i, d.matrix);
    if (addColliderFn) addColliderFn(it);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true; inst.receiveShadow = true;
  tagOccluderMesh(inst, "never"); // 풀·꽃·소품처럼 카메라 가림 반투명 대상이 아니다
  M.chunkGroup.add(inst);
  return inst;
}
function hashAngle(x, z) {
  let h = (Math.round(x * 37) * 374761393 + Math.round(z * 53) * 668265263) >>> 0;
  h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
  return (h / 4294967296) * Math.PI * 2;
}
export function buildCityDressing(layout, loc) {
  const hubId = loc && loc.id;
  const plan = cityDressPlan(layout, hubId);
  if (!plan) return null;
  // 수목·대나무·등롱: 기존 빌더 재사용 (에셋 모델·LOD·등롱 점광원·충돌 자동)
  for (const t of plan.trees) buildLayoutProp({ kind: "tree", x: t.x, z: t.z, color: t.color });
  for (const b of plan.bamboo) buildLayoutProp({ kind: "bamboo", x: b.x, z: b.z });
  for (const l of plan.lanterns) buildLayoutProp({ kind: "lantern", x: l.x, z: l.z, color: l.color });
  // 1) 석조 화분 + 화분 관목
  if (plan.planters.length) {
    const boxGeo = new THREE.BoxGeometry(1.9, 0.52, 1.0); boxGeo.translate(0, 0.26, 0);
    const bushGeo = new THREE.SphereGeometry(0.56, 8, 6); bushGeo.scale(1.55, 0.72, 0.85); bushGeo.translate(0, 0.78, 0);
    const bushMat = windMat(0x4f8c48, { amplitude: 0.05, frequency: 1.4, minY: 0.5, maxY: 1.15, cross: 0.5 });
    const setup = (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = it.rot; };
    const collide = (it) => { const [cw, cd] = rotatedColliderDims(1.9, 1.0, it.rot); addCollider(it.x, it.z, cw, cd, 0.58); };
    dressInstanced(plan.planters, boxGeo, mat(0x9d8f78), setup, collide);
    dressInstanced(plan.planters, bushGeo, bushMat, setup);
  }
  // 2) 관목(둥근 덤불) — 색 변주 3가지
  const shrubGeo = new THREE.SphereGeometry(0.7, 8, 5); shrubGeo.scale(1.12, 0.62, 1.0); shrubGeo.translate(0, 0.40, 0);
  [0x4f8a44, 0x5f9a4e, 0x427c40].forEach((color, v) => {
    const list = plan.shrubs.filter((s) => (s.variant % 3) === v);
    dressInstanced(list, shrubGeo, windMat(color, { amplitude: 0.06, frequency: 1.35, minY: 0.08, maxY: 0.78, cross: 0.5 }),
      (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = hashAngle(it.x, it.z); d.scale.setScalar(it.scale); });
  });
  // 3) 꽃 포기 — 화단(지면)·화분 위 공용
  const flowerGeo = (() => {
    const g = new THREE.BufferGeometry(), pos = [], nor = [], idx = [];
    const stem = new THREE.CylinderGeometry(0.016, 0.022, 0.28, 4);
    stem.translate(0, 0.14, 0);
    const merge = (src) => {
      const base = pos.length / 3, p = src.attributes.position, n = src.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
      }
      for (let i = 0; i < src.index.count; i++) idx.push(base + src.index.getX(i));
      src.dispose();
    };
    merge(stem);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5, ca = Math.cos(a), sa = Math.sin(a);
      const petal = new THREE.BufferGeometry();
      petal.setAttribute("position", new THREE.Float32BufferAttribute([
        0, 0.30, 0, ca * 0.12 - sa * 0.055, 0.35, sa * 0.12 + ca * 0.055,
        ca * 0.19, 0.31, sa * 0.19, ca * 0.12 + sa * 0.055, 0.35, sa * 0.12 - ca * 0.055,
      ], 3));
      petal.setIndex([0, 1, 2, 0, 2, 3]);
      petal.computeVertexNormals();
      merge(petal);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  })();
  [0xe88aa6, 0xf2d24e, 0xf4efe2, 0xb48ae0].forEach((color, v) => {
    const list = plan.blossoms.filter((b) => (b.variant % 4) === v);
    dressInstanced(list, flowerGeo, windMat(color, { amplitude: 0.07, frequency: 1.6, minY: 0.05, maxY: 0.45, cross: 0.5 }),
      (it, d) => { d.position.set(it.x, it.y, it.z); d.rotation.y = hashAngle(it.x + 7, it.z - 3); d.scale.setScalar(it.scale); });
  });
  // 4) 깃발 기둥 + 펄럭이는 천 (바람 재질)
  if (plan.pennants.length) {
    const poleGeo = new THREE.CylinderGeometry(0.065, 0.095, 3.9, 7); poleGeo.translate(0, 1.95, 0);
    dressInstanced(plan.pennants, poleGeo, mat(0x5f4630),
      (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = it.rot; },
      (it) => addCollider(it.x, it.z, 0.24, 0.24, 3.9));
    const clothGeo = new THREE.BoxGeometry(0.07, 1.9, 0.68); clothGeo.translate(0, 0, 0.42);
    [0xc23a2a, 0x3f6a9a, 0xd9a13d, 0x4a8a6a].forEach((color, v) => {
      const list = plan.pennants.filter((p) => (p.variant % 4) === v);
      dressInstanced(list, clothGeo,
        windMat(color, { amplitude: 0.15, frequency: 1.35, minY: -0.86, maxY: 0.86, cross: 0.7 }),
        (it, d) => { d.position.set(it.x, 2.45, it.z); d.rotation.y = it.rot; });
    });
  }
  // 5) 장독·나무통 — 길가 잔디 클러스터 소품
  if (plan.barrels.length) {
    const barrelGeo = new THREE.CylinderGeometry(0.33, 0.37, 0.82, 10); barrelGeo.translate(0, 0.41, 0);
    [0x8a6a44, 0x7d5c3a].forEach((color, v) => {
      const list = plan.barrels.filter((b) => (b.variant % 2) === v);
      dressInstanced(list, barrelGeo, mat(color),
        (it, d) => { d.position.set(it.x, 0, it.z); d.rotation.y = hashAngle(it.x, it.z); },
        (it) => addCollider(it.x, it.z, 0.74, 0.74, 0.85));
    });
  }
  const stats = { trees: plan.trees.length, bamboo: plan.bamboo.length, lanterns: plan.lanterns.length,
    pennants: plan.pennants.length, planters: plan.planters.length, shrubs: plan.shrubs.length,
    blossoms: plan.blossoms.length, barrels: plan.barrels.length };
  if (typeof window !== "undefined") {
    (window.__cityDressStats = window.__cityDressStats || {})[hubId || "?"] = stats;
  }
  return stats;
}
function finalizeHubScene() {
  if (!S.wilderness) {
    const exclude = new Set(lanternRegistry.map((e) => e.obj));
    for (const b of S.openBuildings || [])
      for (const m of b.roofMeshes || []) exclude.add(m);
    for (const m of M.innRoof || []) exclude.add(m);
    for (const m of M.denRoof || []) exclude.add(m);
    batchStaticGroups(M.chunkGroup, exclude);
  }
  updateBuildingAO();
}
export function buildLocationScene(loc) {
  S.openBuildings = []; S.collectibles = []; M.buildingSigns = [];
  S.closedHalls = []; S.doorZones = [];
  clearStaticContactShadows();
  clearBuildingAO();
  const layout = hubLayoutOf(loc.id); // 데이터 기반 거점 (data/hub-layouts.json)
  // 비무대 영역(모든 거점의 arena 요소) — 비무대 전용 비무 규칙이 쓴다 (duel-rules.js).
  // 레이아웃 없는 템플릿 거점은 비무대가 없다.
  S.arenaZones = layout ? arenaZonesFromLayout(layout, loc.name || "") : [];
  if (layout) { buildHubFromLayout(loc, layout); finalizeHubScene(); return; }
  switch (loc.template) {
    case "inn": buildInnVillage(); signpostAt(3.5, 25.2, 0); // 레이아웃 없을 때만 쓰는 폴백 (내장 레이아웃이 우선)
      S.bounds = { minX: -36.4, maxX: 36.4, minZ: -33.6, maxZ: 36.4 }; break;
    case "mountain_sect":
      buildMountainSect(loc, { snow: loc.id === "kunlun",
        leftHall: loc.id === "shaolin" ? "달마당" : "객당",
        rightHall: loc.id === "shaolin" ? "장경각" : "장서각" }); break;
    case "magyo_fortress":
      buildMountainSect(loc, { palette: [0x4a4048, 0x2a222c, 0x3a4a3e], rockColor: 0x55505c,
        groundColor: 0x5e6a58, leftHall: "호법당", rightHall: "마공각",
        gateColor: 0x8a2a2a, lanterns: true, arena: true }); break;
    case "city": buildCity(loc); break;
    case "alley_city": buildAlleyCity(loc); break;
    case "dock": buildDock(loc); break;
    case "bandit_stockade": buildStockade(loc); break;
    case "beggar_hq": buildBeggarHq(loc); break;
    case "jungle": buildJungle(loc); break;
    case "ice_palace": buildIcePalace(loc); break;
    default: buildCity(loc);
  }
  finalizeHubScene();
}
