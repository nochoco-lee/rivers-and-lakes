// hub.js — 객잔 마을 거점 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js?v=202612291500";
import { box, cyl, label, mat, registerLantern, addInnPlaque } from "./scene.js?v=202612291500";
import { texturedMat } from "./textures.js?v=202612291500";
import { AssetManager } from "./assets.js?v=202612291500";
import { addCollider, addPlatform } from "./physics.js?v=202612291500";
import { WOOD, bamboo, makeNpc, tree } from "./characters.js?v=202612291500";
import { assignSchedules } from "./schedule.js?v=202612291500";
import { occluderSnapshot, tagNewOccluderMeshes, tagOccluder, tagOccluderMesh } from "./occluder.js?v=202612291500";

// ---------- 거점 청크: 객잔 마을 (기존 씬, 시작 거점) ----------
export function buildInnVillage() {
  S.tables = []; S.chest = null;
  // ---------- 월드 건설 ----------
  // 땅 (마당 + 길)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), texturedMat("ground", 0x7fae56, 15, 15));
  tagOccluderMesh(ground, "never");
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; M.chunkGroup.add(ground);
  tagOccluderMesh(box(7, 0.06, 34, 0xcbb98a, 0, 0.03, 8, M.chunkGroup, "dirt"),
    "never").castShadow = false;       // 흙길
  tagOccluderMesh(box(20, 0.06, 15, 0xb8a888, 0, 0.03, 1, M.chunkGroup, "dirt"),
    "never").castShadow = false;      // 객잔 마당

  // 객잔 건물: x -7..7, z -13..-3, 벽 높이 3.2, 지붕 윗면 3.6
  // 폴백 도형을 그룹에 모아두고 inn 에셋 로드 시 교체한다 (충돌/플랫폼은 유지).
  const WALL = 0xe8dcc0, ROOF = 0x4a4a55;
  const innGroup = new THREE.Group(); innGroup.userData.occluderGroup = true; M.chunkGroup.add(innGroup);
  const savedChunkInn = M.chunkGroup; M.chunkGroup = innGroup;
  function wall(w, d, x, z) { box(w, 3.2, d, WALL, x, 1.6, z, M.chunkGroup, "wall"); addCollider(x, z, w, d, 3.2); }
  wall(14.4, 0.4, 0, -13);                       // 뒷벽
  wall(0.4, 10.4, -7, -8); wall(0.4, 10.4, 7, -8); // 옆벽
  wall(5.6, 0.4, -4.4, -3); wall(5.6, 0.4, 4.4, -3); // 앞벽 (문 구멍 x -1.2..1.2)
  box(2.4, 0.9, 0.4, WALL, 0, 2.75, -3, M.chunkGroup, "wall");          // 문 위 인방
  for (const px of [-7, -2.4, 2.4, 7]) cyl(0.16, 0.16, 3.2, 0xa03a2a, px, 1.6, -2.7); // 기둥
  // 지붕: 경사면 2장 + 올라설 수 있는 평평한 윗면 플랫폼
  const roofL = box(15.6, 0.25, 6.4, ROOF, 0, 3.95, -10.6, M.chunkGroup, "roof"); roofL.rotation.x = 0.24;
  const roofR = box(15.6, 0.25, 6.4, ROOF, 0, 3.95, -5.4, M.chunkGroup, "roof");  roofR.rotation.x = -0.24;
  const ridge = box(15.6, 0.3, 1.2, 0x3a3a44, 0, 4.45, -8, M.chunkGroup, "roof");    // 용마루
  M.innRoof = [roofL, roofR, ridge]; // 실내 진입 시 반투명 처리
  tagOccluder(innGroup, "shell"); // 벽·기둥·지붕만
  M.chunkGroup = savedChunkInn;
  addPlatform(0, -8, 15.2, 10.8, 3.6);           // 지붕 윗면 (경공으로 착지 가능)
  // 간판
  { // 객잔 문 앞 등불 + 실내 불빛
    const doorLamp = new THREE.Object3D(); doorLamp.position.set(0, 2.6, -2.4); M.chunkGroup.add(doorLamp);
    registerLantern(doorLamp, 0xffa050, 1.9, 17);
    const innerLamp = new THREE.Object3D(); innerLamp.position.set(0, 2.4, -8); M.chunkGroup.add(innerLamp);
    registerLantern(innerLamp, 0xffb060, 1.5, 15);
  }
  const sign = label("객잔 客棧", "#ffd75e"); sign.position.set(0, 3.1, -2.4);
  sign.scale.set(3.2, 0.8, 1); tagOccluder(sign, "never");
  {
    const signG = new THREE.Group(); signG.userData.buildingSign = true;
    signG.add(sign); M.chunkGroup.add(signG);
    (M.buildingSigns ||= []).push({ minX: -7.2, maxX: 7.2, minZ: -13.2, maxZ: -2.8,
      topY: 2.6, group: signG });
  }
  { // 에셋은 중심 (0,-8)에 배치. 로드되면 폴백을 숨기고 지붕 가림은 광선 판정에 맡긴다.
    const holder = new THREE.Group(); holder.position.set(0, 0, -8); holder.userData.occluderGroup = true; M.chunkGroup.add(holder);
    AssetManager.place("inn", holder, { onLoad() {
      innGroup.visible = false; M.innRoof = [];
      const beforePlaque = occluderSnapshot(holder);
      addInnPlaque(holder, "客棧");
      tagNewOccluderMeshes(holder, beforePlaque, "never");
    } });
  }

  // 마당 담장 (낮은 벽, 경공 발판) + 대문
  function fence(w, d, x, z) {
    tagOccluderMesh(box(w, 1.1, d, 0x9a8a72, x, 0.55, z, M.chunkGroup, "wall"),
      "shell");
    addCollider(x, z, w, d, 1.1); addPlatform(x, z, w, d, 1.1);
  }
  fence(9, 0.35, -6.5, 7); fence(9, 0.35, 6.5, 7);
  fence(0.35, 14, -11, 0);
  fence(0.35, 8, 11, -3); fence(0.35, 4, 11, 5); // 동쪽 담장: z 1..3 틈 → 뒷골목
  tagOccluderMesh(box(0.35, 2.6, 0.35, WOOD, -2, 1.3, 7), "shell");
  tagOccluderMesh(box(0.35, 2.6, 0.35, WOOD, 2, 1.3, 7), "shell");
  tagOccluderMesh(box(5.2, 0.3, 1.4, ROOF, 0, 2.75, 7, M.chunkGroup, "roof"),
    "shell");
  addPlatform(0, 7, 5.2, 1.4, 2.9); // 대문 지붕

  // 대나무/나무

  // 탁자 (부술 수 있음)
  function makeTable(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); M.chunkGroup.add(g);
    const top = box(1.5, 0.1, 1.0, WOOD, 0, 0.78, 0, g, "wood");
    for (const [lx, lz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]])
      box(0.1, 0.75, 0.1, 0x5f3f24, lx, 0.38, lz, g);
    cyl(0.09, 0.11, 0.28, 0xd8d2c4, 0.3, 0.97, 0.1, g); // 술병
    const t = { group: g, top, x, z, broken: false, respawnT: 0 };
    tagOccluder(g, "never");
    AssetManager.place("table", g);
    addCollider(x, z, 1.5, 1.0, 0.85); addPlatform(x, z, 1.5, 1.0, 0.85);
    S.tables.push(t); return t;
  }
  makeTable(-4, -6); makeTable(0.5, -7.5); makeTable(4.5, -6); makeTable(-3.5, -10.5); makeTable(4, -11);
  makeTable(-6, 2.5); // 마당 탁자

  // 보물상자 (절도 대상)
  {
    const g = new THREE.Group(); g.position.set(5.6, 0, -11.8); M.chunkGroup.add(g);
    box(1.1, 0.6, 0.75, 0x8a5a28, 0, 0.3, 0, g, "wood");
    const lid = box(1.15, 0.22, 0.8, 0xa06a30, 0, 0.7, 0, g);
    box(0.18, 0.3, 0.06, 0xd9b13d, 0, 0.55, 0.4, g);
    const lb = label("상자", "#ffd75e"); lb.position.set(0, 1.5, 0);
    lb.userData.keepWithAsset = true; g.add(lb);
    tagOccluder(g, "never");
    AssetManager.place("chest", g);
    addCollider(5.6, -11.8, 1.1, 0.75, 0.85);
    S.chest = { group: g, lid, x: 5.6, z: -11.8, looted: false, refillT: 0 };
  }

  M.denRoof = []; // 도박장 지붕 (실내 진입 시 반투명)
  // ---------- 뒷골목/도박장 (동쪽, x>12: 붉은 등, 순찰 개입 약함) ----------
  tagOccluderMesh(box(13, 0.06, 20, 0x8a7a68, 17.5, 0.03, 1, M.chunkGroup,
    "dirt"), "never").castShadow = false; // 뒷골목 땅
  {
    // 도박장 건물: x 15..21, z 4..10, 문은 서쪽(x=15, z 6..8)
    const DW = 0x6a5548;
    function dwall(w, d, x, z) {
      tagOccluderMesh(box(w, 3.0, d, DW, x, 1.5, z, M.chunkGroup, "wall"),
        "shell");
      addCollider(x, z, w, d, 3.0);
    }
    dwall(6.4, 0.4, 18, 10); dwall(6.4, 0.4, 18, 4);
    dwall(0.4, 6.4, 21, 7);
    dwall(0.4, 2.2, 15, 5.1); dwall(0.4, 2.2, 15, 8.9); // 서쪽 벽 (문 틈 z 6.2..7.8)
    const dr = box(7.2, 0.25, 7.2, 0x3d2f3a, 18, 3.35, 7, M.chunkGroup, "roof");
    tagOccluderMesh(dr, "shell");
    dr.rotation.z = 0.1; M.denRoof.push(dr);
    addPlatform(18, 7, 6.8, 6.8, 3.3);
    const dsign = label("도박장 賭博場", "#ff9a8a"); dsign.position.set(14.6, 2.7, 7);
    dsign.scale.set(3.0, 0.75, 1); tagOccluder(dsign, "never");
    {
      const signG = new THREE.Group(); signG.userData.buildingSign = true;
      signG.add(dsign); M.chunkGroup.add(signG);
      (M.buildingSigns ||= []).push({ minX: 14.8, maxX: 21.2, minZ: 3.8, maxZ: 10.2,
        topY: 2.6, group: signG });
    }
    for (const [lx, lz] of [[14.2, 3.2], [14.2, 10.8], [13, -2]]) { // 붉은 등롱
      tagOccluderMesh(cyl(0.05, 0.05, 2.6, WOOD, lx, 1.3, lz), "never");
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(0xc23a2a));
      tagOccluderMesh(lamp, "never");
      lamp.position.set(lx, 2.5, lz); M.chunkGroup.add(lamp);
      registerLantern(lamp, 0xff5a3a, 1.8, 16);
    }
    tagOccluderMesh(box(2.2, 0.9, 1.1, 0x4a6a4a, 18, 0.45, 7), "interior");
    addCollider(18, 7, 2.2, 1.1, 0.95); // 노름판
    const alleySign = label("뒷골목", "#d8c9a8"); alleySign.position.set(12.5, 2.2, 2);
    tagOccluder(alleySign, "never"); M.chunkGroup.add(alleySign);
  }

  bamboo(-13, -6); bamboo(13, -10); bamboo(-14, 4); bamboo(14, 6); bamboo(-9, -16); bamboo(10, -17);
  tree(-16, 12); tree(17, 14); tree(18, -4); tree(-18, -12);
  M.innkeeper = makeNpc("innkeeper", "객잔 주인", -4.5, -11.5, 0x8a6a2e, "어서 오시오. 술 한 잔 하시겠소?");
  makeNpc("waiter", "점소이", 1.5, -5.5, 0x5a7a4a, "객관님, 무엇을 드시겠습니까?");
  makeNpc("beggar", "개방 거지", -5.5, 5.5, 0x6a6a6a, "한 푼만 주시오… 강호 소식은 개방이 다 압니다.", "beggar");
  makeNpc("sapa1", "사파 왈패", 16.5, 8.5, 0x5a3a5e, "여긴 우리 구역이오. 볼일 없으면 가시오.", "sapa");
  makeNpc("sapa2", "도박꾼", 19.5, 5.5, 0x7a4a3a, "한 판만 더… 이번엔 딸 것 같소.", "sapa");
  M.merchant = makeNpc("merchant", "행상인", 3.5, 12.5, 0x9a7a4a, "좋은 물건 많소. 구경하시오.");
  // 순찰 정파 협객: 상시 존재, 객잔 주변 순찰 (스폰 아님)
  M.hero = makeNpc("hero", "정파 협객", -8, 10, 0xe8e4da, "강호의 평온은 협으로 지킨다.", "hero");
  M.hero.maxHp = 90; if (!S.npcPersist.hero) M.hero.hp = 90;
  S.hero = { npc: M.hero, state: "patrol", wp: 0, timer: 0, loseT: 0,
    waypoints: [[-8, 10], [8, 10], [8, -1], [0, -1.5], [-8, -1]] };
  // 도적 행패 이벤트용 NPC (행상인을 괴롭힌다)
  M.bandit = makeNpc("bandit", "도적", 6.5, 14.5, 0x3a3a3a, "돈 내놔!", "bandit"); M.bandit.aggressor = true;
  M.bandit.maxHp = 55; if (!S.npcPersist.bandit) M.bandit.hp = 55;
  S.banditEvent = { state: "waiting", timer: 14, witnessed: false, shoveT: 0 };
  // 복수자: 원한이 큰 NPC의 형제. 평소엔 맵 밖에 있다가 원한이 쌓이면 찾아온다 (스폰이 아닌 등장 연출)
  M.brother = makeNpc("brother", "복수자", 0, 24, 0x6a2a2a, "내 형제의 원한을 갚겠다!", "revenge");
  M.brother.maxHp = 80; if (!S.npcPersist.brother) M.brother.hp = 80; M.brother.active = false; M.brother.mesh.group.visible = false;

  assignSchedules(S.npcs, null); // 시간대 일과 (레이아웃 폴백 경로)
  // 거점을 떠났다 돌아와도 객잔 상태(탁자/상자/도적 이벤트/협객 상태)는 유지된다
  const ip = S.innPersist;
  if (ip) {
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

