// hub-layout.js — 거점 레이아웃 데이터 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { hubLayoutOf } from "./data.js";
import { M, S } from "./state.js";
import { box, cyl, label, mat } from "./scene.js";
import { AssetManager } from "./assets.js";
import { addCollider, addPlatform, addRamp, colliders } from "./physics.js";
import { WOOD, bamboo, makeNpc, tree } from "./characters.js";
import { buildInnVillage } from "./hub.js";
import { NPC_COLORS, buildAlleyCity, buildBeggarHq, buildCity, buildDock, buildIcePalace, buildJungle, buildMountainSect, buildStockade, building, gateAt, groundPlane, lanternAt, pineAt, rockAt, signpostAt } from "./hub-templates.js";

// ---------- 거점 레이아웃 데이터 빌더 (2026-12-27) ----------
// data/hub-layouts.json의 건물·길·소품·NPC 배치로 거점을 구성한다.
// 거점을 큰 영역으로 키울 때는 코드가 아니라 이 데이터에 건물/구역을 추가한다.
// 레이아웃이 없는 거점은 아래 타입 템플릿 빌더가 폴백으로 구성한다.
export function rotatedColliderDims(w, d, rotationY) {
  if (!rotationY) return [w, d];
  const c = Math.abs(Math.cos(rotationY)), s = Math.abs(Math.sin(rotationY));
  return [w * c + d * s, w * s + d * c]; // 회전 AABB 근사
}
export function buildLayoutElement(el, loc) {
  const baseY = el.baseY || 0;
  switch (el.kind) {
    case "hall": {
      const g = building(el.x, el.z, el.w || 8, el.d || 6, el.h || 3.4, baseY,
        el.wallColor ?? 0xe8dcc0, el.roofColor ?? 0x4a4a55, el.sign || null);
      if (el.rotationY && g) {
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
      const innGroup = new THREE.Group(); innGroup.userData.occluderGroup = true;
      M.chunkGroup.add(innGroup);
      const saved = M.chunkGroup; M.chunkGroup = innGroup;
      const wall = (ww, dd, x, z) => { box(ww, h, dd, WALL, x, baseY + h / 2, z);
        addCollider(x, z, ww, dd, baseY + h); };
      wall(w + 0.4, 0.4, el.x, el.z - d / 2);                    // 뒷벽
      wall(0.4, d + 0.4, el.x - w / 2, el.z);
      wall(0.4, d + 0.4, el.x + w / 2, el.z);                    // 옆벽
      const seg = (w - 2.4) / 2;
      wall(seg, 0.4, el.x - (1.2 + seg / 2), el.z + d / 2);      // 앞벽 (문 구멍 2.4m)
      wall(seg, 0.4, el.x + (1.2 + seg / 2), el.z + d / 2);
      box(2.4, 0.9, 0.4, WALL, el.x, baseY + h - 0.45, el.z + d / 2); // 문 위 인방
      for (const px of [-w / 2, -2.4, 2.4, w / 2])
        cyl(0.16, 0.16, h, 0xa03a2a, el.x + px, baseY + h / 2, el.z + d / 2 + 0.3);
      const roofL = box(w + 1.6, 0.25, d * 0.64, ROOF, el.x, baseY + h + 0.75, el.z - d * 0.26);
      roofL.rotation.x = 0.24;
      const roofR = box(w + 1.6, 0.25, d * 0.64, ROOF, el.x, baseY + h + 0.75, el.z + d * 0.26);
      roofR.rotation.x = -0.24;
      const ridge = box(w + 1.6, 0.3, 1.2, 0x3a3a44, el.x, baseY + h + 1.25, el.z);
      M.innRoof = [roofL, roofR, ridge];
      M.chunkGroup = saved;
      addPlatform(el.x, el.z, w + 1.2, d + 0.8, baseY + h + 0.4); // 지붕 윗면
      if (el.sign) {
        const sign = label(el.sign, "#ffd75e");
        sign.position.set(el.x, baseY + h - 0.1, el.z + d / 2 + 0.6);
        sign.scale.set(3.2, 0.8, 1); M.chunkGroup.add(sign);
      }
      const holder = new THREE.Group(); holder.position.set(el.x, baseY, el.z);
      holder.userData.occluderGroup = true; M.chunkGroup.add(holder);
      AssetManager.place(el.asset || "inn", holder,
        { onLoad() { innGroup.visible = false; M.innRoof = []; } });
      break;
    }
    case "den_building": { // 도박장: 서쪽 문, 지붕 플랫폼
      const w = el.w || 6, d = el.d || 6, h = el.h || 3.0;
      const DW = el.wallColor ?? 0x6a5548;
      const dwall = (ww, dd, x, z) => { box(ww, h, dd, DW, x, baseY + h / 2, z);
        addCollider(x, z, ww, dd, baseY + h); };
      dwall(w + 0.4, 0.4, el.x, el.z + d / 2);
      dwall(w + 0.4, 0.4, el.x, el.z - d / 2);
      dwall(0.4, d + 0.4, el.x + w / 2, el.z);
      const seg = (d - 1.6) / 2;
      dwall(0.4, seg, el.x - w / 2, el.z - (0.8 + seg / 2)); // 서쪽 벽 (문 틈)
      dwall(0.4, seg, el.x - w / 2, el.z + (0.8 + seg / 2));
      const dr = box(w + 1.2, 0.25, d + 1.2, el.roofColor ?? 0x3d2f3a,
        el.x, baseY + h + 0.35, el.z);
      dr.rotation.z = 0.1; M.denRoof.push(dr);
      addPlatform(el.x, el.z, w + 0.8, d + 0.8, baseY + h + 0.3);
      if (el.sign) {
        const dsign = label(el.sign, "#ff9a8a");
        dsign.position.set(el.x - w / 2 - 0.4, baseY + h - 0.3, el.z);
        dsign.scale.set(3.0, 0.75, 1); M.chunkGroup.add(dsign);
      }
      box(2.2, 0.9, 1.1, 0x4a6a4a, el.x, baseY + 0.45, el.z);
      addCollider(el.x, el.z, 2.2, 1.1, baseY + 0.95); // 노름판
      break;
    }
    case "gate": {
      if (el.style === "yard_gate") { // 마당 대문: 기둥 + 지붕 발판
        box(0.35, 2.6, 0.35, WOOD, el.x - 2, baseY + 1.3, el.z);
        box(0.35, 2.6, 0.35, WOOD, el.x + 2, baseY + 1.3, el.z);
        box(5.2, 0.3, 1.4, 0x4a4a55, el.x, baseY + 2.75, el.z);
        addPlatform(el.x, el.z, 5.2, 1.4, baseY + 2.9);
      } else {
        const g = gateAt(el.x, el.z, baseY, el.sign || loc.name, el.color ?? 0xa03a2a);
        if (el.rotationY && g) g.rotation.y = el.rotationY;
      }
      break;
    }
    case "wall": { // 성벽/벽: 충돌 + 윗면 플랫폼 (경공으로 오를 수 있다)
      const h = el.h || 4.5;
      const m = box(el.w || 10, h, el.d || 1.2, el.color ?? 0x9a8a76,
        el.x, baseY + h / 2, el.z);
      if (el.rotationY) m.rotation.y = el.rotationY;
      const [cw, cd] = rotatedColliderDims(el.w || 10, el.d || 1.2, el.rotationY || 0);
      addCollider(el.x, el.z, cw, cd, baseY + h);
      addPlatform(el.x, el.z, cw, cd, baseY + h);
      break;
    }
    case "fence": { // 낮은 담장: 충돌 + 발판 (A* jumpable, 경공으로 뛰어넘기)
      const h = el.h || 1.1;
      const m = box(el.w || 4, h, el.d || 0.35, el.color ?? 0x9a8a72,
        el.x, baseY + h / 2, el.z);
      if (el.rotationY) m.rotation.y = el.rotationY;
      const [cw, cd] = rotatedColliderDims(el.w || 4, el.d || 0.35, el.rotationY || 0);
      addCollider(el.x, el.z, cw, cd, baseY + h);
      addPlatform(el.x, el.z, cw, cd, baseY + h);
      break;
    }
    case "table": { // 부술 수 있는 탁자
      const g = new THREE.Group(); g.position.set(el.x, baseY, el.z); M.chunkGroup.add(g);
      const top = box(1.5, 0.1, 1.0, WOOD, 0, 0.78, 0, g);
      for (const [lx, lz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]])
        box(0.1, 0.75, 0.1, 0x5f3f24, lx, 0.38, lz, g);
      cyl(0.09, 0.11, 0.28, 0xd8d2c4, 0.3, 0.97, 0.1, g);
      const t = { group: g, top, x: el.x, z: el.z, broken: false, respawnT: 0 };
      AssetManager.place("table", g);
      addCollider(el.x, el.z, 1.5, 1.0, baseY + 0.85);
      addPlatform(el.x, el.z, 1.5, 1.0, baseY + 0.85);
      S.tables.push(t);
      break;
    }
    case "chest": {
      const g = new THREE.Group(); g.position.set(el.x, baseY, el.z); M.chunkGroup.add(g);
      box(1.1, 0.6, 0.75, 0x8a5a28, 0, 0.3, 0, g);
      const lid = box(1.15, 0.22, 0.8, 0xa06a30, 0, 0.7, 0, g);
      box(0.18, 0.3, 0.06, 0xd9b13d, 0, 0.55, 0.4, g);
      const lb = label("상자", "#ffd75e"); lb.position.set(0, 1.5, 0);
      lb.userData.keepWithAsset = true; g.add(lb);
      AssetManager.place("chest", g);
      addCollider(el.x, el.z, 1.1, 0.75, baseY + 0.85);
      S.chest = { group: g, lid, x: el.x, z: el.z, looted: false, refillT: 0 };
      break;
    }
    case "stall": { // 노점
      box(el.w || 2.4, el.h || 0.9, el.d || 1.4, 0x8a6a44, el.x, baseY + (el.h || 0.9) / 2, el.z);
      addCollider(el.x, el.z, el.w || 2.4, el.d || 1.4, baseY + (el.h || 0.9) + 0.05);
      const awn = box((el.w || 2.4) + 0.4, 0.1, (el.d || 1.4) + 0.5, 0xb05a3a,
        el.x, baseY + 2.0, el.z);
      awn.rotation.x = 0.18;
      break;
    }
    case "canal": { // 운하: 물 평면 + 다리 + 배
      groundPlane(el.w || 7, el.d || 60, 0x4a7a9a, el.x, el.z, 0.04);
      box(el.w || 7, 0.3, 2.4, 0xb8a888, el.x, 0.55, el.z - 2);
      addPlatform(el.x, el.z - 2, el.w || 7, 2.4, 0.7);
      box(3.2, 0.7, 1.4, 0x7a5230, el.x, 0.35, el.z + 8); // 배
      cyl(0.06, 0.06, 3.2, 0x5f4630, el.x, 2.0, el.z + 8);
      break;
    }
    case "terrace": { // 산악 테라스: 플랫폼 + 절벽 측면 충돌
      const h = el.h || 3;
      box(el.w || 34, h, el.d || 6, el.color ?? 0x8a8a90, el.x, h / 2, el.z).castShadow = false;
      box(el.w || 34, 0.18, el.d || 6, 0x7fae56, el.x, h + 0.05, el.z).castShadow = false;
      addPlatform(el.x, el.z, el.w || 34, el.d || 6, h + 0.14);
      addCollider(el.x, el.z, el.w || 34, el.d || 6, h + 0.14);
      break;
    }
    case "ramp": { // 산길 경사로 + 돌계단
      const w = el.w || 4.4, d = el.d || 5, axis = el.axis || "z";
      if (axis === "z") addRamp(el.x - w / 2, el.x + w / 2, el.z - d / 2, el.z + d / 2, "z", el.h0, el.h1);
      else addRamp(el.x - w / 2, el.x + w / 2, el.z - d / 2, el.z + d / 2, "x", el.h0, el.h1);
      const len = Math.hypot(d, el.h0 - el.h1);
      const slab = box(w, 0.25, len, 0xcbb98a, el.x, (el.h0 + el.h1) / 2 - 0.1, el.z);
      slab.rotation.x = Math.atan2(el.h0 - el.h1, d);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        box(w - 0.4, 0.18, 0.9, 0xb8a888, el.x,
          el.h0 + (el.h1 - el.h0) * t + 0.05, el.z - d / 2 + d * t);
      }
      break;
    }
    case "arena": { // 연무장 바닥
      box(el.w || 13, 0.1, el.d || 5, 0xcbb98a, el.x, baseY + 0.06, el.z).castShadow = false;
      if (el.ring) {
        const ring = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24),
          new THREE.MeshBasicMaterial({ color: 0xd94f3d, transparent: true, opacity: 0.35 }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(el.x, baseY + 0.14, el.z);
        M.chunkGroup.add(ring);
      }
      break;
    }
    case "peak": { // 봉우리
      const s = el.scale || 8;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(s, s * 1.9, 7),
        mat(el.color ?? 0x8a8a90));
      peak.position.set(el.x, baseY + s * 0.8, el.z); peak.castShadow = true;
      M.chunkGroup.add(peak);
      break;
    }
    case "signpost":
      signpostAt(el.x, el.z, baseY);
      break;
    default:
      console.warn("[hub-layout] 모르는 element kind:", el.kind);
  }
}
export function buildHubFromLayout(loc, layout) {
  S.tables = []; S.chest = null; M.innRoof = []; M.denRoof = [];
  groundPlane(layout.ground.w, layout.ground.d, layout.ground.color,
    layout.ground.x || 0, layout.ground.z || 0);
  for (const road of layout.roads || []) {
    const m = box(road.w, 0.06, road.d, road.color ?? 0xcbb98a,
      road.x, (road.y ?? 0) + 0.03, road.z);
    m.castShadow = false;
    if (road.rotationY) m.rotation.y = road.rotationY;
  }
  for (const el of layout.elements) buildLayoutElement(el, loc);
  for (const prop of layout.props || []) {
    const y = prop.baseY || 0;
    if (prop.kind === "tree") tree(prop.x, prop.z, y, prop.color ?? 0x4e8a44);
    else if (prop.kind === "pine") pineAt(prop.x, prop.z, y, !!prop.snow);
    else if (prop.kind === "bamboo") bamboo(prop.x, prop.z, y);
    else if (prop.kind === "rock") rockAt(prop.x, prop.z, y, prop.scale || 1, prop.color ?? 0x8a8a90);
    else if (prop.kind === "lantern") lanternAt(prop.x, prop.z, y, prop.color ?? 0xc23a2a);
  }
  // NPC 배치 (데이터). 특수 역할(협객/도적/복수자)은 전역 참조와 이벤트를 연결한다.
  for (const def of layout.npcs) {
    const npc = makeNpc(def.id, def.name, def.x, def.z,
      def.color ?? NPC_COLORS[def.role] ?? 0x9a7a4a, def.line, def.role, def.y || 0);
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
  S.bounds = { ...layout.bounds };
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
export function buildLocationScene(loc) {
  const layout = hubLayoutOf(loc.id); // 데이터 기반 거점 (data/hub-layouts.json)
  if (layout) { buildHubFromLayout(loc, layout); return; }
  switch (loc.template) {
    case "inn": buildInnVillage(); signpostAt(2.5, 18, 0);
      S.bounds = { minX: -26, maxX: 26, minZ: -24, maxZ: 26 }; break;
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
}
