// characters.js — 캐릭터·말 메시 생성
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js?v=202612270137";
import { box, cyl, label, mat, scene } from "./scene.js?v=202612270137";
import { AssetManager } from "./assets.js?v=202612270137";
import { addCollider } from "./physics.js?v=202612270137";

// ---------- 캐릭터 만들기 ----------
export function makePerson(bodyColor, hatColor, parent = M.chunkGroup) {
  const g = new THREE.Group();
  g.userData.person = true; // 카메라 가림 제거 대상에서 제외
  const body = cyl(0.26, 0.34, 0.95, bodyColor, 0, 0.95, 0, g);       // 몸통(도포)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat(0xf0c8a0));
  head.position.y = 1.68; head.castShadow = true; g.add(head);
  cyl(0.3, 0.3, 0.09, hatColor, 0, 1.86, 0, g);                        // 모자 챙
  cyl(0.17, 0.19, 0.22, hatColor, 0, 1.98, 0, g);
  const armL = box(0.14, 0.7, 0.14, bodyColor, -0.42, 1.05, 0, g);
  const armR = new THREE.Group(); armR.position.set(0.42, 1.38, 0); g.add(armR);
  box(0.14, 0.7, 0.14, bodyColor, 0, -0.33, 0, armR);
  parent.add(g);
  const person = { group: g, armR, body, head };
  // 캐릭터 에셋이 로드되면 폴백 몸을 숨기고 교체. arm_r 노드를 스윙 피벗으로 승계한다.
  AssetManager.place("character", g, {
    tint: { robe: bodyColor, belt: 0x3a2a1c, legs: 0x4a4a55 },
    onLoad(root) {
      const assetArm = root.getObjectByName("arm_r");
      if (assetArm) {
        for (const child of [...person.armR.children]) // 검 등 표시 유지 자식만 이전
          if (child.userData.keepWithAsset) assetArm.add(child);
        person.armR = assetArm;
      }
      const robe = root.getObjectByName("robe");
      if (robe && robe.children[0]) person.body = robe.children[0];
      const hat = root.getObjectByName("hat");
      if (hat) person.hat = hat;
      if (typeof playerMesh !== "undefined" && person === playerMesh) updateSatgat();
    },
  });
  return person;
}
// 플레이어 (검 + 삿갓)
export const playerMesh = makePerson(0x2e5f8a, 0x2e5f8a, scene); // 플레이어는 청크와 무관하게 상시 존재
{
  const sword = box(0.05, 1.0, 0.11, 0xd8dee6, 0, -0.95, 0, playerMesh.armR);
  sword.rotation.x = 0.3;
  sword.userData.keepWithAsset = true; // 캐릭터 에셋 교체 후에도 검 유지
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
  const horse = { group: g, legs };
  AssetManager.place("horse", g, { onLoad(root) {
    const names = ["leg_fl", "leg_fr", "leg_bl", "leg_br"];
    const assetLegs = names.map((n) => root.getObjectByName(n));
    if (assetLegs.every(Boolean)) horse.legs = assetLegs;
  } });
  return horse;
})();

export function makeNpc(id, name, x, z, color, line, role = "commoner", y = 0) {
  const m = makePerson(color, color);
  m.group.position.set(x, y, z);
  const lb = label(name); lb.position.y = 2.45; m.group.add(lb); m.label = lb; // 거리 LOD용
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
export function bamboo(x, z, baseY = 0) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  for (let i = 0; i < 5; i++) {
    const bx = (Math.random() - .5) * 1.6, bz = (Math.random() - .5) * 1.6, h = 4 + Math.random() * 2;
    cyl(0.06, 0.08, h, 0x4e9a4e, bx, h / 2, bz);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 7), mat(0x3e8a3e));
    leaf.position.set(bx, h + 0.6, bz); leaf.castShadow = true; g.add(leaf);
  }
  M.chunkGroup = saved;
  AssetManager.place("bamboo", g);
  addCollider(x, z, 0.7, 0.7, baseY + 5);
}
export function tree(x, z, baseY = 0, leafColor = 0x4e8a44) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.25, 0.35, 2.4, WOOD, 0, 1.2, 0);
  const c = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8), mat(leafColor));
  c.position.set(0, 3.8, 0); c.castShadow = true; g.add(c);
  M.chunkGroup = saved;
  AssetManager.place("pine", g, { scale: [1.15, 1.05, 1.15] });
  addCollider(x, z, 0.8, 0.8, baseY + 5);
}

