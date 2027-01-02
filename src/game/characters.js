// characters.js — 캐릭터·말 메시 생성
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js";
import { box, cyl, label, mat, scene, partToGeometry, renderer } from "./scene.js";
import { loadHeroPlayer } from "./hero-player.js";
import { HERO_NPCS, loadHeroNpc } from "./hero-npc.js";
import { windMat } from "./wind.js";
import { AssetManager, BAMBOO_NEAR_LOD, PINE_NEAR_LOD, SHRUB_LOD, TREE_NEAR_LOD } from "./assets.js";
import { mergePerson, farPairs, meshKey } from "./person-merge.js";
import { addCollider, spawnSurfaceHeight } from "./physics.js";
import { clearNpcSpawnSpot, dryNpcSpawnSpot, snapNpcSpawnY } from "./npc-grounding.js";
import { Part } from "./geom.js";
import { createAbbotAvatar } from "./rig.js";
import { createNpcV2Avatar } from "./npc-v2.js";

// ---------- 캐릭터 만들기 ----------
// 스타일별 변형 노드 (character.gltf 안에 전부 들어 있고 보이는 것만 켠다).
// NPC 직업·이름으로 스타일이 정해져 전원이 같은 사람으로 보이지 않는다.
export const PERSON_STYLES = {
  martial:  { show: ["hair_sangtu", "sword_back"], trim: 0xd9b13d },
  female:   { build: 0.91, show: ["hair_bun", "jade"], trim: 0xd98ab8 },
  elder:    { build: 0.95, show: ["hair_sangtu", "beard", "prop_staff"], trim: 0x9a8a72 },
  monk:     { build: 1.05, show: ["hair_bald", "beads", "prop_staff"], trim: 0xc8a86a },
  beggar:   { show: ["hair_long", "patches", "prop_bowl", "gourd"], trim: 0x8a7a5a },
  sapa:     { show: ["hat_hood", "prop_blade"], trim: 0x8a2a3a },
  guard:    { build: 1.08, show: ["helmet", "armor", "prop_blade"], trim: 0xc23a2a },
  scholar:  { build: 0.95, show: ["hat_gat", "book_box", "prop_fan", "jade"], trim: 0x4a6a8a },
  merchant: { show: ["hat_cap", "basket", "jade"], trim: 0xc8a86a },
  commoner: { show: ["hair_sangtu"], trim: 0x8a6a48 },
  worker:   { build: 1.06, show: ["hat_cap", "mustache"], trim: 0x7a8a6a },
  child:    { head: 1.2, show: ["hair_sangtu"], trim: 0xe86a4a, scale: 0.72 },
  wanderer: { show: ["hair_long", "sword_back", "gourd"], trim: 0x5a8a7a },
};
const STYLE_NODES = ["hair_sangtu", "hair_bun", "hair_long", "hair_bald", "beard",
  "mustache", "hat_gat", "hat_hood", "hat_cap", "helmet", "armor", "patches",
  "beads", "sword_back", "gourd", "basket", "book_box",
  "prop_staff", "prop_fan", "prop_blade", "prop_bowl", "jade"];
export function styleForNpc(name = "", role = "") {
  const n = name;
  if (/아이|소년|소녀|동자/.test(n)) return "child";
  if (/스님|승려|대사|주지|소림/.test(n)) return "monk";
  if (/거지|개방/.test(n) || role === "beggar") return "beggar";
  if (/기녀|부인|아주머니|할머니|여인|소저|낭자|어머니|주모/.test(n)) return "female";
  if (/노인|영감|어르신|노파|할아버지/.test(n)) return "elder";
  if (/관졸|포졸|병사|군관|수문|경비|순찰|관아/.test(n)) return "guard";
  if (/서생|학자|선생|유생|문사|서점|훈장/.test(n)) return "scholar";
  if (/상인|행상|객주|전당|포목|비단|상회/.test(n)) return "merchant";
  if (/점소이|주인|뱃사공|장인|대장장이|약사|의원|농부|어부|짐꾼|노점/.test(n)) return "worker";
  if (/도적|산적|왈패|도박|흑도|마교|살수|녹림|수로/.test(n) || role === "sapa" || role === "bandit") return "sapa";
  if (/협객|무인|제자|검객|표사|호위|복수자/.test(n) || role === "martial" || role === "hero") return "martial";
  return "commoner";
}
const SKIN_TONES = [0xe4b28a, 0xd8a27a, 0xecc09a, 0xc99268];
const HAIR_TONES = [0x2a2118, 0x1c1610, 0x3a2c1e, 0x4a4038];
// 원거리 LOD: 뼈대·재질·동작은 그대로 두고 메시의 지오메트리만 가벼운 것으로 바꿔 끼운다
function setupPersonLod(person, root) {
  const merged = mergePerson(root);
  AssetManager.load("character_far").then((template) => {
    if (!template) return;
    const far = new Map();
    template.traverse((o) => { if (o.isMesh) far.set(meshKey(o), o.geometry); });
    person.lodPairs = farPairs(merged, far);
    person.lodFar = false;
  });
}

/** 카메라 거리의 제곱으로 모델을 고른다. 경계에서 깜빡이지 않게 여유를 둔다 */
export function updatePersonLod(person, distSq) {
  if (!person.lodPairs) return;
  const far = person.lodFar ? distSq > 20 * 20 : distSq > 24 * 24;
  if (far === person.lodFar) return;
  person.lodFar = far;
  for (const p of person.lodPairs) {
    p.mesh.geometry = far ? p.far : p.near;
    p.mesh.castShadow = !far && p.shadow;
  }
}

const FACE_NODES = ["face", "face_f", "face_stern", "face_old"];
// 성별·나이·직업에 맞는 얼굴. 무인·방랑객은 둘 중 하나
function faceFor(style, hash) {
  if (style === "female") return "face_f";
  if (style === "elder") return "face_old";
  if (style === "sapa" || style === "guard") return "face_stern";
  if ((style === "martial" || style === "beggar") && (hash >> 3) % 2) return "face_stern";
  return "face";
}
function hashOf(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function makePerson(bodyColor, hatColor, parent = M.chunkGroup, style = "martial", seedKey = "") {
  const def = PERSON_STYLES[style] || PERSON_STYLES.martial;
  const hash = hashOf(seedKey || style + bodyColor);
  const skinTone = SKIN_TONES[hash % SKIN_TONES.length];
  const hairTone = style === "elder" ? 0xd8d2c4 : HAIR_TONES[hash % HAIR_TONES.length];
  const trimColor = hatColor && hatColor !== bodyColor ? hatColor : def.trim;
  const g = new THREE.Group();
  g.userData.person = true; // 카메라 가림 제거 대상에서 제외
  const scale = (def.scale || 1) * (0.95 + (hash % 11) / 100); // 키 변주
  const build = def.build || 1; // 어깨·몸통의 굵기
  g.scale.set(scale * build, scale, scale * build);
  // ----- 폴백 몸 (에셋 로드 전/실패 시에도 스타일이 읽히게) -----
  const body = cyl(0.25, 0.42, 0.95, bodyColor, 0, 0.98, 0, g, 12);
  const skirt = cyl(0.42, 0.6, 0.56, bodyColor, 0, 0.36, 0, g, 12);
  cyl(0.6, 0.63, 0.09, trimColor, 0, 0.1, 0, g, 12);            // 자락 끝단
  box(0.34, 0.11, 0.06, trimColor, 0, 1.31, 0.27, g).rotation.z = 0.0; // 옷깃
  cyl(0.41, 0.43, 0.16, 0x3a2a1c, 0, 0.82, 0, g, 12);           // 띠
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.235, 14, 11), mat(skinTone));
  head.scale.y = 1.12; head.position.y = 1.68; head.castShadow = true; g.add(head);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 8), mat(skinTone));
  nose.position.set(0, 1.66, 0.24); nose.rotation.x = 1.35; g.add(nose);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 7, 5), mat(0x1c1410));
    eye.position.set(sx * 0.088, 1.715, 0.228); g.add(eye);
    box(0.1, 0.024, 0.024, hairTone, sx * 0.09, 1.795, 0.218, g);
  }
  box(0.085, 0.022, 0.02, 0x9a5a4a, 0, 1.555, 0.235, g);        // 입
  // 머리/모자 폴백
  if (style === "monk") {
    // 민머리 그대로
  } else if (style === "female") {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 12, 9), mat(hairTone));
    hair.position.set(0, 1.74, -0.05); g.add(hair);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(hairTone));
    bun.position.set(0, 1.94, -0.16); g.add(bun);
  } else if (style === "sapa") {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 9), mat(trimColor));
    hood.position.set(0, 1.74, -0.03); g.add(hood);
    box(0.36, 0.16, 0.06, trimColor, 0, 1.6, 0.22, g);
  } else if (style === "guard") {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 9), mat(0x5a4a3a));
    helm.position.set(0, 1.76, -0.02); g.add(helm);
    cyl(0.3, 0.34, 0.07, 0x4a3c2e, 0, 1.7, -0.02, g, 12);
    cyl(0.3, 0.42, 0.7, 0x6a5a44, 0, 1.08, 0, g, 12);           // 갑옷
  } else if (style === "scholar") {
    cyl(0.34, 0.34, 0.035, 0x1e1e24, 0, 1.86, 0, g, 16);
    cyl(0.17, 0.2, 0.3, 0x26262e, 0, 2.02, 0, g, 12);
  } else if (style === "merchant" || style === "worker") {
    cyl(0.2, 0.24, 0.2, trimColor, 0, 1.92, -0.02, g, 12);
    box(0.3, 0.05, 0.24, trimColor, 0, 1.84, 0.2, g);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 12, 9), mat(hairTone));
    hair.position.set(0, 1.74, -0.05); g.add(hair);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.1, 9, 7), mat(hairTone));
    top.position.set(0, 2.0, -0.1); g.add(top);
    if (style === "elder") {
      const beardMesh = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.62, 10), mat(0xe8e4da));
      beardMesh.position.set(0, 1.28, 0.16); beardMesh.rotation.x = Math.PI + 0.18; g.add(beardMesh);
    }
  }
  const armL = new THREE.Group(); armL.position.set(-0.4, 1.38, 0); g.add(armL);
  cyl(0.16, 0.27, 0.46, bodyColor, -0.08, -0.26, 0, armL, 10);
  cyl(0.085, 0.095, 0.4, bodyColor, -0.15, -0.64, 0, armL, 8);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.095, 9, 7), mat(skinTone));
  handL.position.set(-0.17, -0.84, 0); armL.add(handL);
  const armR = new THREE.Group(); armR.position.set(0.4, 1.38, 0); g.add(armR);
  cyl(0.16, 0.27, 0.46, bodyColor, 0.08, -0.26, 0, armR, 10);
  cyl(0.085, 0.095, 0.4, bodyColor, 0.15, -0.64, 0, armR, 8);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.095, 9, 7), mat(skinTone));
  handR.position.set(0.17, -0.84, 0); armR.add(handR);
  const mkLeg = (sx) => {
    const leg = new THREE.Group(); leg.position.set(sx * 0.16, 0.58, 0); g.add(leg);
    cyl(0.115, 0.09, 0.5, 0x4a4a55, 0, -0.28, 0, leg, 9);
    box(0.17, 0.09, 0.36, 0x2a2a2a, 0, -0.545, 0.07, leg);
    return leg;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  parent.add(g);
  const person = { group: g, armL, armR, legL, legR, body, skirt, head, style,
    anim: { phase: Math.random() * 6.28, speed: 0, prevX: null, prevZ: null, blend: 0 } };
  // 캐릭터 에셋이 로드되면 폴백 몸을 숨기고 교체. 스타일 노드만 켠다.
  const placeAsset = () => AssetManager.place("character", g, {
    tint: { robe: bodyColor, trim: trimColor, belt: 0x3a2a1c, legs: 0x716b74,
      hair: hairTone, skin: skinTone },
    onLoad(root) {
      if (person.playerHero || person.npcHero) { root.removeFromParent(); return; } // 히어로 모델이 먼저 붙었다
      for (const name of STYLE_NODES) {
        const n = root.getObjectByName(name);
        if (n && !def.show.includes(name) && n.parent) n.parent.remove(n); // 안 쓰는 변형 제거
      }
      const faceName = faceFor(style, hash);
      for (const name of FACE_NODES) {
        const n = root.getObjectByName(name);
        if (n && name !== faceName && n.parent) n.parent.remove(n);
      }
      const headNode = root.getObjectByName("head"); // 머리 폭을 조금씩 달리한다
      if (headNode && seedKey !== "player") {
        const size = def.head || 1;
        headNode.scale.set((0.95 + ((hash >> 5) % 5) * 0.025) * size, size, size);
      }
      if (seedKey === "player") { // 검을 뽑아 들었으니 등에는 빈 검집만
        const hilt = root.getObjectByName("sword_hilt");
        if (hilt) hilt.visible = false;
      }
      const satgatNode = root.getObjectByName("hat_satgat");
      if (satgatNode) { satgatNode.visible = false; person.hat = satgatNode; }
      const assetArm = root.getObjectByName("arm_r");
      if (assetArm) {
        if (person.sword) person.sword.position.set(0.054, -0.625, 0.025); // 새 모델의 손 위치
        const grip = assetArm.getObjectByName("grip_r") || assetArm; // 손에 든 것은 아래팔을 따라간다
        for (const child of [...person.armR.children])
          if (child.userData.keepWithAsset) grip.add(child);
        person.armR = assetArm;
      }
      const assetArmL = root.getObjectByName("arm_l");
      if (assetArmL) person.armL = assetArmL;
      const assetLegL = root.getObjectByName("leg_l");
      if (assetLegL) person.legL = assetLegL;
      const assetLegR = root.getObjectByName("leg_r");
      if (assetLegR) person.legR = assetLegR;
      for (const [key, name] of [["foreL", "fore_l"], ["foreR", "fore_r"], ["shinL", "shin_l"], ["shinR", "shin_r"]])
        person[key] = root.getObjectByName(name) || null; // 팔꿈치·무릎
      if (seedKey !== "player") setupPersonLod(person, root);
      const staff = root.getObjectByName("prop_staff");
      person.staffHeld = !!(staff && staff.visible);
      const torso = root.getObjectByName("torso");
      if (torso) person.body = torso.children.find((c) => c.isMesh) || torso;
      person.upper = root.getObjectByName("upper") || null;
      person.skirtF = root.getObjectByName("skirt_f") || null;
      person.skirtB = root.getObjectByName("skirt_b") || null;
      if (person.skirtF) person.skirt = null;
      person.root = root;
      const assetHead = root.getObjectByName("skin");
      if (assetHead) person.head = assetHead;
      person.headPivot = root.getObjectByName("head") || null; // 고개 돌리기
      if (typeof playerMesh !== "undefined" && person === playerMesh) updateSatgat();
    },
  });
  placeAsset();
  // 주인공은 전용 히어로 모델로 바꾼다. 받는 동안이나 실패했을 때는 위의 일반 인물로 그린다.
  // 다 불러오면 검수용 훅(window.__testPlayClip)을 붙인다 — 무공 클립을 한 줄로 재생하는 공개 API.
  if (seedKey === "player" && renderer) loadHeroPlayer(person, { renderer }).then(() => {
    updateSatgat();
    if (typeof window !== "undefined" && person.playerHero) {
      window.__playerHero = person.playerHero;
      window.__testPlayClip = (name, opts) => person.playerHero.playClip(name, opts);
    }
  }).catch((e) => console.warn("주인공 히어로 모델을 불러오지 못해 기본 모델을 씁니다:", e.message));
  return person;
}
// 플레이어 (검 + 삿갓)
export const playerMesh = makePerson(0x2e5f8a, 0xd9b13d, scene, "wanderer", "player"); // 플레이어는 청크와 무관하게 상시 존재
{ // 손에 든 검: 칼날·코등이·자루·수술 (원점 = 손)
  const blade = new Part();
  const sec = (z, w, t) => [[w, 0, z], [0, t, z], [-w, 0, z], [0, -t, z]];
  blade.loft([sec(0.07, 0.03, 0.008), sec(0.66, 0.024, 0.007), sec(0.82, 0.002, 0.001)], 0xe4eaf2, { smooth: false });
  blade.rbox(0.13, 0.035, 0.035, 0.01, 0xd9b13d, 0, 0, 0.06);
  blade.tube([[0, 0, -0.11], [0, 0, 0.05]], 0.018, 0x4a2a22, { seg: 8 });
  blade.blob([0, 0, -0.125], 0.027, 0.027, 0.027, 0xd9b13d, 8, 5);
  blade.tube([[0, -0.02, -0.14], [0, -0.09, -0.16], [0, -0.19, -0.16]], [0.006, 0.012, 0.022], 0xb8322a, { seg: 6 });
  const sword = new THREE.Mesh(partToGeometry(blade), new THREE.MeshPhongMaterial({
    vertexColors: true, shininess: 60, specular: 0x8890a0, side: THREE.DoubleSide }));
  sword.castShadow = true;
  sword.position.set(0.17, -0.84, 0);
  sword.rotation.x = 0.75; // 앞 아래를 겨눈다
  sword.userData.keepWithAsset = true; // 캐릭터 에셋 교체 후에도 검 유지
  playerMesh.armR.add(sword);
  playerMesh.sword = sword;
}
export const satgat = cyl(0.02, 0.52, 0.3, 0xc9a86a, 0, 1.95, 0, playerMesh.group, 14);
satgat.userData.keepWithAsset = true;
export function updateSatgat() {
  const disguised = !!(S.player && S.player.disguised);
  satgat.visible = disguised && !playerMesh.hat;
  if (playerMesh.hat) playerMesh.hat.visible = disguised;
}
satgat.visible = false;
// 말 (여정 구간 탑승 연출): 플레이어 아래에 붙어 달린다
export const horseMesh = (() => {
  const g = new THREE.Group(); g.userData.person = true;
  const coat = 0x6a4a30, dark = 0x3a2a1c;
  const body = box(0.62, 0.72, 1.7, coat, 0, 1.05, 0, g);
  const neck = box(0.4, 0.85, 0.5, coat, 0, 1.45, 0.95, g); neck.rotation.x = -0.6;
  box(0.34, 0.4, 0.85, coat, 0, 1.78, 1.35, g);              // 머리 (전방 +Z, 플레이어 yaw와 동일)
  box(0.12, 0.5, 0.7, dark, 0, 1.62, 0.78, g);               // 갈기
  box(0.66, 0.16, 0.8, 0xa03a2a, 0, 1.46, -0.05, g);         // 안장
  const tail = box(0.16, 0.9, 0.16, dark, 0, 1.05, -0.95, g); tail.rotation.x = 0.35;
  const legs = [];
  for (const [lx, lz] of [[-0.22, 0.62], [0.22, 0.62], [-0.22, -0.62], [0.22, -0.62]]) {
    const leg = new THREE.Group(); leg.position.set(lx, 0.85, lz); g.add(leg);
    box(0.17, 0.85, 0.2, coat, 0, -0.42, 0, leg);
    legs.push(leg);
  }
  g.visible = false;
  scene.add(g);
  const horse = { group: g, legs, body };
  AssetManager.place("horse", g, { onLoad(root) {
    const names = ["leg_fl", "leg_fr", "leg_bl", "leg_br"];
    const assetLegs = names.map((n) => root.getObjectByName(n));
    if (assetLegs.every(Boolean)) {
      horse.legs = assetLegs;
      horse.knees = names.map((n) => root.getObjectByName(n.replace("leg_", "knee_")));
    }
    const assetBody = root.getObjectByName("body");
    if (assetBody) horse.body = assetBody;
  } });
  return horse;
})();

export function makeNpc(id, name, x, z, color, line, role = "commoner", y = 0, opts = {}) {
  // y=0은 "지면"이라는 뜻이다. groundHeight(...,99)는 발끝 제한이 없어
  // 지붕·담장 윗면을 골라 NPC가 공중에 뜬다 — 스폰 표면(테라스·마루·다리)만 본다.
  if (y === 0) y = spawnSurfaceHeight(x, z);
  // 데이터 y(테라스 h·전각 baseY)는 시각 메시 기준이라 실제 지지면(테라스 윗면 h+0.14,
  // 열린 전각 실내 마루 baseY+0.24)과 어긋난다 → 가까운 지지면 윗면에 발을 맞춘다.
  else y = snapNpcSpawnY(x, z, y);
  // NPC는 헤엄치지 않는다: 물 구역 안에서 발이 수면에 잠긴 스폰은 가까운 마른 지지면으로 옮긴다.
  if (!S.wilderness) {
    const dry = dryNpcSpawnSpot(x, z, y);
    if (dry) { x = dry.x; y = dry.y; z = dry.z; }
    // 가구·소품·성문 누각 등 충돌체 속 스폰이면 같은 층·같은 건물 안의 가장 가까운 빈 자리로 비킨다.
    // (2027-01-02 전 29거점: 책상·탁자·카운터·항아리·제단 단상 안에 서 있던 NPC 104명)
    const clear = clearNpcSpawnSpot(x, z, y, { openBuildings: S.openBuildings || [], salt: id });
    if (clear) { x = clear.x; y = clear.y; z = clear.z; }
  }
  // ?legacyabbot=1 (테스트 전용): 방장 스님도 예전 일반 승려 모델로 그려 전/후 비교 캡처를 찍는다
  const legacyAbbot = typeof location !== "undefined" && /[?&]legacyabbot=1(&|$)/.test(location.search);
  let m;
  if (id === "shaolin_abbot" && !legacyAbbot) {
    // 방장 스님은 공용 24본 스킨 리그(hero_abbot_skinned.gltf)를 AnimationMixer(shared_anims.gltf)로 구동한다.
    // 로드에 실패하면 예전 피벗 모델(hero_abbot.gltf) → 그것도 실패하면 같은 자리에 일반 소림 승려로 안전 폴백.
    m = createAbbotAvatar(M.chunkGroup, {
      onFail: (person, g) => {
        const fb = makePerson(color, color, g, "monk", id + name);
        delete person.heroAnimate; person.heroState = null;
        const heroGroup = person.group;
        Object.assign(person, fb, { group: heroGroup, isHero: false, hero: false });
      },
    });
  } else if (opts && opts.npcV2 && !HERO_NPCS[id] && id !== "shaolin_abbot") {
    // 일반 NPC 원형 모델 v2(소림 파일럿): dna 는 프로필 실필드(id·name·title·age·grit·martial·personality·origin)에서 결정적으로.
    // 로드에 실패하면 예전 일반 인물(makePerson)로 안전 폴백.
    m = createNpcV2Avatar(M.chunkGroup, {
      id, profile: opts.profile || null, role, job: opts.job, roleTitle: opts.roleTitle || name, name,
      zone: opts.zone || null, hub: opts.hub || null,
      onFail: (person, g) => {
        g.scale.set(1, 1, 1);
        const fb = makePerson(color, color, g, styleForNpc(name, role), id + name);
        delete person.heroAnimate; person.heroState = null;
        const v2Group = person.group;
        Object.assign(person, fb, { group: v2Group, isHero: false, hero: false, npcV2: null });
      },
    });
  } else {
    m = makePerson(color, color, M.chunkGroup, styleForNpc(name, role), id + name);
  }
  m.group.position.set(x, y, z);
  const lb = label(name); lb.position.y = 2.45; m.group.add(lb); m.label = lb; // 거리 LOD용
  // 문파 주요 인물은 전용 모델로 바꾼다(hero-roster.js). 받는 동안이나 실패했을 때는 위의 일반 인물
  if (HERO_NPCS[id] && renderer) loadHeroNpc(m, id, { renderer })
    .catch((e) => console.warn(`${name} 전용 모델을 불러오지 못해 기본 모델을 씁니다:`, e.message));
  const maxHp = role === "martial" ? 80 : role === "sapa" ? 70 : role === "beggar" ? 50 : 55;
  const npc = { id, name, role, pos: new THREE.Vector3(x, y, z), home: new THREE.Vector3(x, y, z),
    mesh: m, disposition: 20, memories: [], line, wanderT: Math.random() * 4, target: null,
    hp: maxHp, maxHp, fleeT: 0, hostileT: 0, swingT: 0, attackCd: 0,
    downed: false, dead: false, downT: 0, active: true };
  const saved = S.npcPersist[id]; // 거점을 떠났다 돌아와도 기억·관계·생사는 유지
  if (saved) {
    npc.memories = [...saved.memories]; npc.disposition = saved.disposition;
    npc.hp = saved.hp; npc.dead = saved.dead;
    if (npc.dead) { npc.active = false; m.group.visible = false; }
  }
  S.npcs.push(npc); return npc;
}

export const WOOD = 0x7a5230;
// 결정적 변주 (같은 자리 나무는 같은 모양)
function seededAt(x, z, salt = 0) {
  let h = (Math.round(x * 10) * 374761393 + Math.round(z * 10) * 668265263 + salt * 2246822519) >>> 0;
  return () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
}
export function bamboo(x, z, baseY = 0) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const rnd = seededAt(x, z, 3);
  for (let i = 0; i < 7; i++) {
    const bx = (rnd() - .5) * 1.9, bz = (rnd() - .5) * 1.9, h = 4.2 + rnd() * 2.4;
    const lean = (rnd() - 0.5) * 0.09;
    cyl(0.05, 0.075, h, i % 2 ? 0x4e9a4e : 0x57a857, bx, h / 2, bz, M.chunkGroup, 8).rotation.z = lean;
    for (let k = 1; k < 4; k++)
      cyl(0.072, 0.072, 0.055, 0x3e7a3e, bx + lean * (h / 4) * k * -1, (h / 4) * k, bz, M.chunkGroup, 8);
    for (let k = 0; k < 3; k++) { // 잎 다발
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.6, 6),
        windMat(k % 2 ? 0x3e8a3e : 0x55a84e, {
          amplitude: 0.16, frequency: 1.45, minY: -0.35, maxY: 0.8, cross: 0.7,
        }));
      const a = k * 1.26 + i * 0.7;
      leaf.position.set(bx + Math.cos(a) * 0.55, h - 0.25 - (k % 3) * 0.5, bz + Math.sin(a) * 0.55);
      leaf.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
      leaf.castShadow = true; g.add(leaf);
    }
  }
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 7), mat(0x6a7a4a));
  mound.scale.y = 0.32; mound.position.y = 0.08; g.add(mound); // 밑동 풀
  M.chunkGroup = saved;
  AssetManager.place("bamboo", g, { lod: BAMBOO_NEAR_LOD, rotationY: rnd() * 6.28 });
  addCollider(x, z, 0.7, 0.7, baseY + 5);
}
export function tree(x, z, baseY = 0, leafColor = 0x4e8a44) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const rnd = seededAt(x, z, 5);
  const lean = (rnd() - 0.5) * 0.35;
  // 굽은 줄기: 구간 원기둥 + 뿌리
  let cx = 0, cy = 0;
  for (let i = 0; i < 3; i++) {
    const segH = 1.0 - i * 0.12, dx = lean * (i + 1) * 0.4;
    const trunk = cyl(0.17 - i * 0.035, 0.24 - i * 0.04, segH + 0.2, WOOD,
      cx + dx / 2, cy + segH / 2, 0, M.chunkGroup, 9);
    trunk.rotation.z = -Math.atan2(dx, segH);
    cx += dx; cy += segH;
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd();
    const root = cyl(0.05, 0.11, 0.85, WOOD, Math.cos(a) * 0.42, 0.14, Math.sin(a) * 0.42, M.chunkGroup, 7);
    root.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
  }
  // 가지 + 잎 덩어리 층 (아래 어둡게, 위 밝게)
  const base = new THREE.Color(leafColor);
  const clusters = [
    [cx, cy + 1.15, 0, 1.65], [cx - 1.15, cy + 0.55, 0.35, 1.2],
    [cx + 1.25, cy + 0.45, -0.3, 1.1], [cx - 0.55, cy + 0.15, -0.85, 0.95],
    [cx + 0.7, cy + 1.65, 0.3, 1.0], [cx - 0.9, cy + 1.3, -0.5, 0.85],
  ];
  for (const [px, py, pz, r] of clusters) {
    const branch = cyl(0.045, 0.09, Math.hypot(px - cx, pz) + 0.5, WOOD,
      (cx + px) / 2, py - 0.42, pz / 2, M.chunkGroup, 7);
    branch.rotation.set(Math.atan2(pz, 1.4) * 0.5, 0, -Math.atan2(px - cx, 1.4));
    const layers = [[0, 0, 0, 1, -0.05], [0.2, 0.34, -0.12, 0.7, 0.08]];
    for (const [ox, oy, oz, rs, dl] of layers) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r * rs, 10, 7),
        windMat(base.clone().offsetHSL((rnd() - 0.5) * 0.03, 0, dl).getHex(), {
          amplitude: 0.11, frequency: 1.05, minY: -0.25, maxY: 0.9, cross: 0.55,
        }));
      c.scale.y = 0.62;
      c.position.set(px + ox * r, py + oy * r, pz + oz * r);
      c.castShadow = true; g.add(c);
    }
  }
  for (let i = 0; i < 4; i++) { // 밑동 풀 포기
    const a = i * 0.79 + rnd() * 0.4;
    const grass = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 5),
      windMat(i % 2 ? 0x5a9a4a : 0x6aa854, {
        amplitude: 0.12, frequency: 1.6, minY: -0.28, maxY: 0.3, cross: 0.5,
      }));
    grass.position.set(Math.cos(a) * 0.68, 0.27, Math.sin(a) * 0.68);
    grass.rotation.set(Math.sin(a) * 0.38, 0, -Math.cos(a) * 0.38);
    g.add(grass);
  }
  M.chunkGroup = saved;
  const size = 0.88 + rnd() * 0.3;
  AssetManager.place("tree", g, { lod: TREE_NEAR_LOD,
    scale: [size, 0.92 + size * 0.12, size], rotationY: rnd() * 6.28,
    tint: { leaf: leafColor }, shareTint: true });
  addCollider(x, z, 0.8, 0.8, baseY + 5);
}

export function shrub(x, z, baseY = 0, leafColor = 0x5a8a4a) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const rnd = seededAt(x, z, 7);
  const base = new THREE.Color(leafColor);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + rnd() * 0.7, r = 0.22 + rnd() * 0.28;
    const c = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5),
      windMat(base.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08).getHex(), {
        amplitude: 0.07, frequency: 1.35, minY: 0, maxY: 0.9, cross: 0.5,
      }));
    c.scale.y = 0.72;
    c.position.set(Math.cos(a) * r * 0.7, 0.32 + rnd() * 0.3, Math.sin(a) * r * 0.7);
    c.castShadow = true; g.add(c);
  }
  M.chunkGroup = saved;
  const size = 0.82 + rnd() * 0.42;
  AssetManager.place("shrub", g, { lod: SHRUB_LOD, scale: [size, size, size],
    rotationY: rnd() * 6.28, tint: { leaf: leafColor }, shareTint: true });
}

// 말 걸음: 실제 이동 속도로 대각선 트롯을 굴린다. 서 있으면 다리를 모으고 선다.
export function animateHorse(horse, dt) {
  const a = horse.anim || (horse.anim = { phase: 0, amp: 0, x: null, z: null });
  const p = horse.group.position;
  let d = a.x == null ? 0 : Math.hypot(p.x - a.x, p.z - a.z);
  if (d > 3) d = 0; // 순간이동
  a.x = p.x; a.z = p.z;
  const speed = dt > 0 ? Math.min(16, d / dt) : 0;
  a.amp += (Math.min(1, speed / 5) - a.amp) * Math.min(1, dt * 8);
  if (speed > 0.25) a.phase += dt * (4 + speed * 0.9);
  const s = Math.sin(a.phase), c = Math.cos(a.phase), swing = s * 0.55 * a.amp;
  // 순서: 앞왼, 앞오른, 뒤왼, 뒤오른. 대각선 다리가 같이 움직인다
  [1, -1, -1, 1].forEach((side, i) => {
    horse.legs[i].rotation.x = swing * side;
    const knee = horse.knees && horse.knees[i];
    if (!knee) return;
    const lift = Math.max(0, -c * side) * a.amp; // 다리가 앞으로 나가는 동안 접는다
    knee.rotation.x = i < 2 ? lift * 1.5 : -lift * 0.8; // 앞무릎은 뒤로, 뒷비절은 앞으로
  });
  return { bob: Math.abs(s) * 0.08 * a.amp, pitch: Math.sin(a.phase * 2) * 0.03 * a.amp };
}

// ---------- 절차 걷기 애니메이션 ----------
// 실제 이동 속도로 위상을 굴려 팔다리 스윙·몸 흔들림·도포 자락을 만든다.
// 정지 시 숨쉬기, 달리기 시 큰 스윙+전경, 경공(공중) 시 다리 벌림+팔 펼침,
// 운기 시 가부좌, 공격 스윙은 오른팔만 애니메이션이 양보한다.
// 공격 자세 키: [진행도, 오른팔 x, 오른팔 z, 오른팔꿈치, 왼팔 x, 왼팔 z, 왼팔꿈치, 몸통 비틀기, 숙임]
// 음수 x = 앞으로, 팔꿈치 값 = 굽힘, 몸통 양수 = 오른어깨를 뒤로
const ATTACKS = [
  [ // 내려베기: 머리 위로 들어 올려 비스듬히 긋는다
    [0.2, -2.5, 0.45, 1.5, -0.7, -0.3, 0.9, 0.4, -0.06],
    [0.46, -0.95, -0.15, 0.1, 0.35, -0.4, 0.5, -0.4, 0.2],
    [0.7, -0.25, -0.35, 0.25, 0.45, -0.4, 0.5, -0.5, 0.22],
  ],
  [ // 가로베기: 왼쪽으로 감았다가 바깥으로 쓸어낸다
    [0.2, -1.35, -0.75, 1.5, -0.4, -0.35, 0.8, -0.45, 0.04],
    [0.46, -1.45, 0.55, 0.15, 0.1, -0.6, 0.6, 0.25, 0.1],
    [0.7, -1.15, 1.05, 0.2, 0.2, -0.65, 0.6, 0.45, 0.1],
  ],
];
const ease = (k) => k * k * (3 - 2 * k);

// 걷기·자세 위에 공격 동작을 덮어쓴다. t = 0(시작)~1(끝)
function applyAttack(person, t, variant, standing) {
  const { armL, armR, foreL, foreR, upper } = person;
  if (!armR) return;
  // 시작·끝은 지금 자세라서 걷기와 매끄럽게 이어진다
  const rest = [0, armR.rotation.x, armR.rotation.z, foreR ? -foreR.rotation.x : 0,
    armL ? armL.rotation.x : 0, armL ? armL.rotation.z : 0, foreL ? -foreL.rotation.x : 0, 0, 0];
  const keys = [rest, ...ATTACKS[variant], [1, ...rest.slice(1)]];
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const A = keys[i], B = keys[i + 1], k = ease(Math.max(0, Math.min(1, (t - A[0]) / (B[0] - A[0]))));
  const [, rx, rz, re, lx, lz, le, yaw, lean] = A.map((v, j) => v + (B[j] - v) * k);
  armR.rotation.set(rx, 0, rz);
  if (armL) armL.rotation.set(lx, 0, lz);
  if (foreR) foreR.rotation.x = -re;
  if (foreL) foreL.rotation.x = -le;
  if (upper) {
    upper.rotation.y += yaw; upper.rotation.x += lean;
    upper.position.z -= 0.92 * Math.sin(lean); // 골반을 축으로 숙인다
  }
  const w = Math.sin(Math.PI * t) * standing; // 서 있을 때만 앞발을 내딛는다
  if (w > 0 && person.legL && person.legR) {
    person.legL.rotation.x -= 0.45 * w; person.legR.rotation.x += 0.3 * w;
    if (person.skirtF) person.skirtF.rotation.x -= 0.45 * w; // 내딛는 다리를 자락이 따라간다
    if (person.shinL) person.shinL.rotation.x += 0.4 * w;
    if (person.shinR) person.shinR.rotation.x += 0.1 * w;
    if (person.root) person.root.position.y -= 0.055 * w;
  }
}

// NPC 대기 동작: [오른팔 x, z, 팔꿈치, 팔뚝 안쪽, 왼팔 x, z, 팔꿈치, 팔뚝 안쪽, 고개 숙임, 고개 흔들림 폭]
// 팔뚝 안쪽 값 = 몸 가운데로 모으는 정도. look은 팔을 그대로 두고 고개만 돌린다
const IDLES = {
  look: { head: 0, turn: 0.75 },
  fold: { arms: [-0.3, 0.05, 1.5, 1.0, -0.42, -0.05, 1.45, 1.0], head: 0, turn: 0.25 }, // 팔짱
  behind: { arms: [0.42, 0.04, 0.3, 0.75, 0.42, -0.04, 0.3, 0.75], head: -0.06, turn: 0.45 }, // 뒷짐
  chin: { arms: [-0.55, -0.12, 2.3, 0.45, -0.2, -0.05, 1.45, 1.0], head: 0.1, turn: 0.12 }, // 턱 괴고 생각
};
const IDLE_KINDS = Object.keys(IDLES);

function applyIdle(person, dt, still) {
  const s = person.idle || (person.idle = { kind: null, t: 0, dur: 0, wait: Math.random() * 3, w: 0, side: 1 });
  if (!still) { s.kind = null; s.w = 0; s.wait = 0.5 + Math.random() * 2; return; }
  if (!s.kind) {
    s.wait -= dt;
    if (s.wait > 0) return;
    // 지팡이를 쥔 사람은 팔을 바꾸지 않는다
    s.kind = person.staffHeld ? "look" : IDLE_KINDS[Math.floor(Math.random() * IDLE_KINDS.length)];
    s.t = 0; s.dur = 3 + Math.random() * 4; s.side = Math.random() < 0.5 ? -1 : 1;
  }
  s.t += dt;
  const out = s.t > s.dur;
  s.w = Math.max(0, Math.min(1, s.w + (out ? -dt : dt) / 0.6));
  const g = IDLES[s.kind], w = ease(s.w), mix = (from, to) => from + (to - from) * w;
  const head = person.headPivot;
  if (head) head.rotation.set(g.head * w, Math.sin(s.t * 1.3) * g.turn * s.side * w, 0);
  if (g.arms) [[person.armR, person.foreR, g.arms.slice(0, 4), -1], [person.armL, person.foreL, g.arms.slice(4), 1]]
    .forEach(([arm, fore, [x, z, elbow, inward], sign]) => {
      if (!arm) return;
      arm.rotation.x = mix(arm.rotation.x, x); arm.rotation.z = mix(arm.rotation.z, z);
      if (fore) fore.rotation.set(mix(fore.rotation.x, -elbow), 0, sign * inward * w);
    });
  if (out && s.w === 0) { s.kind = null; s.wait = 1 + Math.random() * 4; }
}

// 피격 움찔: 상체와 고개가 뒤로 젖고 팔이 벌어진다. t = 0(맞은 순간)~1
function applyFlinch(person, t) {
  const k = Math.sin(Math.PI * Math.sqrt(Math.max(0, Math.min(1, t))));
  const { upper, headPivot, armL, armR, shinL, shinR } = person;
  if (upper) {
    upper.rotation.x -= 0.28 * k; upper.rotation.y += 0.18 * k;
    upper.position.z += 0.92 * Math.sin(0.28 * k); // 골반을 축으로
    upper.position.y += 0.92 * (1 - Math.cos(0.28 * k));
  }
  if (headPivot) headPivot.rotation.x -= 0.12 * k;
  if (armL) armL.rotation.z -= 0.4 * k;
  if (armR) armR.rotation.z += 0.4 * k;
  if (shinL) shinL.rotation.x += 0.2 * k;
  if (shinR) shinR.rotation.x += 0.3 * k;
}

/** opts.hit = 피격 진행도(0~1). opts.idle = 가만히 있을 때 대기 동작(NPC용). opts.attack = 공격 진행도(0~1). 연속 공격은 두 가지 베기를 번갈아 쓴다 */
export function animatePerson(person, dt, opts = {}) {
  if (person.heroAnimate) { person.heroAnimate(dt, opts); return; } // 방장 스님: 전용 미세 호흡 애니메이션
  const result = poseBody(person, dt, opts);
  const a = person.anim;
  if (opts.idle) applyIdle(person, dt, !!a && a.blend < 0.05 && a.speed < 0.25 &&
    !(opts.swinging || opts.hit != null || opts.downed || opts.dead || opts.meditating || opts.airborne || opts.mounted));
  const flinch = () => {
    if (opts.hit != null && !opts.downed && !opts.dead) applyFlinch(person, opts.hit);
    return result;
  };
  if (opts.attack == null || opts.downed || opts.dead) { if (a) a.attackT = null; return flinch(); }
  if (a.attackT == null || opts.attack < a.attackT) a.combo = ((a.combo ?? -1) + 1) % ATTACKS.length;
  a.attackT = opts.attack;
  applyAttack(person, opts.attack, a.combo, opts.mounted || opts.airborne ? 0 : 1 - a.blend);
  return flinch();
}

function poseBody(person, dt, opts) {
  const a = person.anim || (person.anim = { phase: 0, speed: 0, prevX: null, prevZ: null, blend: 0 });
  const g = person.group;
  if (opts.downed || opts.dead) { a.speed = 0; return; }
  // 속도 추정: 그룹 위치 변화에서 실어 나르는 것(배)의 이동을 뺀 상대 속도.
  // 배 위 선원·승객은 가만히 서 있어도 배 속도(11~16m/s)만큼 위치가
  // 움직여서, 빼지 않으면 전원이 제자리에서 달리는 것처럼 보였다.
  // 또 sim 고정 틱(30Hz)과 렌더(60Hz)가 어긋나 한 프레임씩 몰아서
  // 움직이므로, 순간 속도 대신 짧은 구간(0.15초) 평균으로 잰다.
  // 먼 NPC의 간소화 이동(6/18틱 몰아서)도 이 평균으로 걷기로 보인다.
  let speed = opts.speed;
  if (speed == null) {
    if (a.prevX == null || dt <= 0) speed = a.speed || 0;
    else {
      const d = Math.hypot(
        g.position.x - a.prevX - (opts.carrierDx || 0),
        g.position.z - a.prevZ - (opts.carrierDz || 0));
      a.distAcc = (a.distAcc || 0) + (d > 3 ? 0 : d); // 텔레포트/청크 전환 무시
      a.timeAcc = (a.timeAcc || 0) + dt;
      if (a.timeAcc >= 0.15) {
        a.measured = a.distAcc / a.timeAcc;
        a.distAcc = 0; a.timeAcc = 0;
      }
      speed = a.measured || 0;
    }
  }
  a.prevX = g.position.x; a.prevZ = g.position.z;
  a.speed += (Math.min(speed, 16) - a.speed) * Math.min(1, dt * 10); // 부드럽게
  const spd = a.speed;
  const moving = spd > 0.25 && !opts.mounted;
  a.blend += ((moving ? 1 : 0) - a.blend) * Math.min(1, dt * 8);
  const blend = a.blend;
  if (moving) a.phase += dt * (2.2 + spd * 1.55); // 보폭 주기: 빠를수록 잦게
  const ph = a.phase;
  const run = Math.max(0, Math.min(1, (spd - 3.2) / 3)); // 달리기 정도
  // 스윙 폭은 속도에 비례한다. 예전에는 산책 속도(1m/s)에서도 최대 폭으로
  // 팔다리를 휘둘러 전원이 뛰는 것처럼 보였다.
  const swing = (0.2 + Math.min(spd, 3.2) * 0.11 + run * 0.4) * blend;
  const legSwing = Math.sin(ph) * swing;
  const armSwing = Math.sin(ph) * swing * 0.75;
  const bob = Math.abs(Math.cos(ph)) * (0.035 + run * 0.05) * blend;
  const breathe = Math.sin(performance.now() * 0.0016 + ph) * 0.012 * (1 - blend);

  // 자락 앞판·뒤판 (앞으로 젖히면 음수)
  const drape = (front, back) => {
    if (person.skirtF) person.skirtF.rotation.x = front;
    if (person.skirtB) person.skirtB.rotation.x = back;
  };
  if (person.root) person.root.position.y = opts.meditating ? -0.66 : 0; // 가부좌는 바닥에 앉는다
  if (person.upper) { person.upper.position.set(0, 0, 0); person.upper.rotation.set(0, 0, 0); }
  // 팔꿈치(앞으로 굽힘 = 음수)·무릎(뒤로 굽힘 = 양수)
  const bend = (elbowL, elbowR, kneeL, kneeR) => {
    if (person.headPivot) person.headPivot.rotation.set(0, 0, 0);
    if (person.foreL) person.foreL.rotation.set(-elbowL, 0, 0);
    if (person.foreR) person.foreR.rotation.z = 0;
    if (person.foreR) person.foreR.rotation.x = opts.swinging ? -0.3 : person.staffHeld ? 0 : -elbowR;
    if (person.shinL) person.shinL.rotation.x = kneeL;
    if (person.shinR) person.shinR.rotation.x = kneeR;
  };
  if (opts.meditating) { // 가부좌: 다리 접고 팔을 무릎에
    if (person.legL) { person.legL.rotation.set(-1.45, -0.9, 0); }
    if (person.legR) { person.legR.rotation.set(-1.45, 0.9, 0); }
    if (person.armL) person.armL.rotation.set(-0.55, 0, -0.12);
    if (person.armR && !opts.swinging) person.armR.rotation.set(-0.55, 0, 0.12);
    if (person.skirt) person.skirt.rotation.set(0, 0, 0);
    drape(-1.3, 0.9);
    bend(0.75, 0.75, 2.3, 2.3);
    return;
  }
  if (opts.airborne) { // 경공: 한 다리 접고 한 다리 뻗고 팔 펼침
    if (person.legL) person.legL.rotation.set(-0.85, 0, 0.12);
    if (person.legR) person.legR.rotation.set(0.55, 0, -0.12);
    if (person.armL) person.armL.rotation.set(-0.4, 0, -0.95);
    if (person.armR && !opts.swinging) person.armR.rotation.set(0.35, 0, 0.95);
    if (person.skirt) person.skirt.rotation.set(0.16, 0, Math.sin(ph * 2) * 0.06);
    drape(-0.7, 0.65);
    bend(0.35, 0.35, 1.5, 0.45);
    return;
  }
  if (opts.mounted) { // 말 위: 다리 벌려 감싸고 몸은 트롯에 맡긴다
    if (person.legL) person.legL.rotation.set(-0.75, 0, -0.55);
    if (person.legR) person.legR.rotation.set(-0.75, 0, 0.55);
    if (person.armL) person.armL.rotation.set(-0.55, 0, 0.05);
    if (person.armR && !opts.swinging) person.armR.rotation.set(-0.3, 0, 0.1);
    if (person.skirt) person.skirt.rotation.set(0.08, 0, 0);
    drape(-1.0, 0.55);
    bend(0.7, 0.7, 1.1, 1.1);
    return;
  }
  if (person.legL) person.legL.rotation.set(legSwing, 0, 0.03);
  if (person.legR) person.legR.rotation.set(-legSwing, 0, -0.03);
  if (person.armL) person.armL.rotation.set(-armSwing + breathe, 0, -0.07 - blend * 0.05);
  if (person.armR && !opts.swinging)
    person.armR.rotation.set(armSwing - 0.08 + breathe, 0, 0.07 + blend * 0.05);
  // 무릎은 다리가 앞으로 나가는 동안 접고 디딜 때 편다. 팔꿈치는 달릴수록 접고 앞으로 갈 때 더 접는다
  const lift = Math.cos(ph), kneeAmp = (0.3 + Math.min(spd, 3.2) * 0.16 + run * 0.7) * blend, stance = (0.05 + run * 0.2) * blend;
  const elbow = 0.14 + run * 1.15 * blend, pump = 0.4 * blend;
  bend(elbow + Math.max(0, Math.sin(ph)) * pump, elbow + Math.max(0, -Math.sin(ph)) * pump,
    stance + Math.max(0, -lift) * kneeAmp, stance + Math.max(0, lift) * kneeAmp);
  // 자락: 앞판은 앞으로 나간 다리를, 뒤판은 뒤로 빠진 다리를 따라간다
  drape(Math.min(legSwing, -legSwing) * 0.8 - run * 0.08 * blend,
    Math.max(legSwing, -legSwing) * 0.65 + run * 0.18 * blend);
  if (person.skirt) { // 도포 자락: 걸음 반대쪽으로 늦게 흔들린다
    person.skirt.rotation.z = Math.sin(ph - 0.7) * 0.07 * blend;
    person.skirt.rotation.x = (0.04 + run * 0.1) * blend + Math.cos(ph * 2 - 0.7) * 0.025 * blend;
  }
  // 몸 상하 흔들림은 그룹 자식 전체가 아니라 몸통/머리에만 살짝 (위치 판정과 분리)
  if (person.upper) { // 골반을 축으로 앞으로 숙이고 걸음에 맞춰 어깨를 비튼다
    const lean = (0.035 + run * 0.17) * blend, hip = 0.92;
    person.upper.rotation.set(lean, Math.sin(ph) * (0.07 + run * 0.05) * blend, 0);
    person.upper.position.set(0, bob + breathe * 0.5 + hip * (1 - Math.cos(lean)), -hip * Math.sin(lean));
  }
  else if (person.body && person.body.position) person.body.position.y =
    (person.body.userData.baseY ??= person.body.position.y) + bob + breathe * 0.5;
  return { speed: spd, blend, phase: ph };
}
