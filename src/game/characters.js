// characters.js — 캐릭터·말 메시 생성
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js?v=202612270948";
import { box, cyl, label, mat, scene } from "./scene.js?v=202612270948";
import { AssetManager } from "./assets.js?v=202612270948";
import { addCollider } from "./physics.js?v=202612270948";

// ---------- 캐릭터 만들기 ----------
export function makePerson(bodyColor, hatColor, parent = M.chunkGroup) {
  const g = new THREE.Group();
  g.userData.person = true; // 카메라 가림 제거 대상에서 제외
  const body = cyl(0.26, 0.34, 0.95, bodyColor, 0, 0.95, 0, g);       // 몸통(도포)
  const skirt = cyl(0.34, 0.52, 0.55, bodyColor, 0, 0.42, 0, g);       // 도포 자락 (걷기 흔들림)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mat(0xf0c8a0));
  head.position.y = 1.68; head.castShadow = true; g.add(head);
  cyl(0.3, 0.3, 0.09, hatColor, 0, 1.86, 0, g);                        // 모자 챙
  cyl(0.17, 0.19, 0.22, hatColor, 0, 1.98, 0, g);
  const armL = new THREE.Group(); armL.position.set(-0.42, 1.38, 0); g.add(armL);
  box(0.14, 0.7, 0.14, bodyColor, 0, -0.33, 0, armL);
  const armR = new THREE.Group(); armR.position.set(0.42, 1.38, 0); g.add(armR);
  box(0.14, 0.7, 0.14, bodyColor, 0, -0.33, 0, armR);
  const legL = new THREE.Group(); legL.position.set(-0.16, 0.58, 0); g.add(legL);
  box(0.17, 0.52, 0.19, 0x4a4a55, 0, -0.28, 0, legL);
  box(0.16, 0.1, 0.34, 0x2a2a2a, 0, -0.53, 0.06, legL);
  const legR = new THREE.Group(); legR.position.set(0.16, 0.58, 0); g.add(legR);
  box(0.17, 0.52, 0.19, 0x4a4a55, 0, -0.28, 0, legR);
  box(0.16, 0.1, 0.34, 0x2a2a2a, 0, -0.53, 0.06, legR);
  parent.add(g);
  const person = { group: g, armL, armR, legL, legR, body, skirt, head,
    anim: { phase: Math.random() * 6.28, speed: 0, prevX: null, prevZ: null, blend: 0 } };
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
      const assetArmL = root.getObjectByName("arm_l");
      if (assetArmL) person.armL = assetArmL;
      const assetLegL = root.getObjectByName("leg_l");
      if (assetLegL) person.legL = assetLegL;
      const assetLegR = root.getObjectByName("leg_r");
      if (assetLegR) person.legR = assetLegR;
      const robe = root.getObjectByName("robe");
      if (robe) { person.skirt = robe; if (robe.children[0]) person.body = robe.children[0]; }
      const assetHead = root.getObjectByName("head");
      if (assetHead) person.head = assetHead;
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
  const horse = { group: g, legs, body };
  AssetManager.place("horse", g, { onLoad(root) {
    const names = ["leg_fl", "leg_fr", "leg_bl", "leg_br"];
    const assetLegs = names.map((n) => root.getObjectByName(n));
    if (assetLegs.every(Boolean)) horse.legs = assetLegs;
    const assetBody = root.getObjectByName("body");
    if (assetBody) horse.body = assetBody;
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
  for (let i = 0; i < 7; i++) {
    const bx = (Math.random() - .5) * 1.7, bz = (Math.random() - .5) * 1.7, h = 4 + Math.random() * 2.2;
    cyl(0.055, 0.075, h, i % 2 ? 0x4e9a4e : 0x57a857, bx, h / 2, bz);
    for (let k = 1; k < 5; k++) // 마디
      cyl(0.075, 0.075, 0.06, 0x3e7a3e, bx, (h / 5) * k, bz);
    for (let k = 0; k < 3; k++) { // 잎 다발
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.5, 6), mat(k % 2 ? 0x3e8a3e : 0x4e9a4e));
      const a = k * 2.1 + i;
      leaf.position.set(bx + Math.cos(a) * 0.45, h - 0.3 - k * 0.45, bz + Math.sin(a) * 0.45);
      leaf.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
      leaf.castShadow = true; g.add(leaf);
    }
  }
  M.chunkGroup = saved;
  AssetManager.place("bamboo", g);
  addCollider(x, z, 0.7, 0.7, baseY + 5);
}
export function tree(x, z, baseY = 0, leafColor = 0x4e8a44) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.22, 0.36, 2.6, WOOD, 0.1, 1.3, 0); // 굽은 줄기
  cyl(0.14, 0.2, 1.4, WOOD, 0.45, 2.9, 0.1);
  for (const [cx, cy, cz, r] of [[0.5, 4.1, 0, 1.7], [-0.9, 3.4, 0.4, 1.25],
      [1.5, 3.3, -0.4, 1.15], [-0.3, 2.9, -0.8, 1.0], [0.9, 4.8, 0.3, 1.05]]) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 7), mat(leafColor));
    c.scale.y = 0.62; c.position.set(cx, cy, cz); c.castShadow = true; g.add(c);
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(r * 0.68, 9, 6),
      mat(new THREE.Color(leafColor).offsetHSL(0, 0, 0.07).getHex()));
    c2.scale.y = 0.6; c2.position.set(cx, cy + r * 0.34, cz); c2.castShadow = true; g.add(c2);
  }
  for (let i = 0; i < 6; i++) { // 밑동 풀
    const a = i * 1.05;
    const grass = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 5), mat(0x5a9a4a));
    grass.position.set(Math.cos(a) * 0.55, 0.26, Math.sin(a) * 0.55);
    grass.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(grass);
  }
  M.chunkGroup = saved;
  AssetManager.place("pine", g, { scale: [1.15, 1.05, 1.15] });
  addCollider(x, z, 0.8, 0.8, baseY + 5);
}


// ---------- 절차 걷기 애니메이션 ----------
// 실제 이동 속도로 위상을 굴려 팔다리 스윙·몸 흔들림·도포 자락을 만든다.
// 정지 시 숨쉬기, 달리기 시 큰 스윙+전경, 경공(공중) 시 다리 벌림+팔 펼침,
// 운기 시 가부좌, 공격 스윙은 오른팔만 애니메이션이 양보한다.
export function animatePerson(person, dt, opts = {}) {
  const a = person.anim || (person.anim = { phase: 0, speed: 0, prevX: null, prevZ: null, blend: 0 });
  const g = person.group;
  if (opts.downed || opts.dead) { a.speed = 0; return; }
  // 속도 추정: 그룹 위치 변화 (텔레포트/청크 전환은 무시)
  let speed = opts.speed;
  if (speed == null) {
    if (a.prevX == null || dt <= 0) speed = 0;
    else {
      const d = Math.hypot(g.position.x - a.prevX, g.position.z - a.prevZ);
      speed = d > 3 ? 0 : d / dt;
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
  const swing = (0.5 + run * 0.45) * blend;
  const legSwing = Math.sin(ph) * swing;
  const armSwing = Math.sin(ph) * swing * 0.75;
  const bob = Math.abs(Math.cos(ph)) * (0.035 + run * 0.05) * blend;
  const breathe = Math.sin(performance.now() * 0.0016 + ph) * 0.012 * (1 - blend);

  if (opts.meditating) { // 가부좌: 다리 접고 팔을 무릎에
    if (person.legL) { person.legL.rotation.set(-1.35, 0.5, 0.7); }
    if (person.legR) { person.legR.rotation.set(-1.35, -0.5, -0.7); }
    if (person.armL) person.armL.rotation.set(-0.55, 0, 0.35);
    if (person.armR && !opts.swinging) person.armR.rotation.set(-0.55, 0, -0.35);
    if (person.skirt) person.skirt.rotation.set(0, 0, 0);
    return;
  }
  if (opts.airborne) { // 경공: 한 다리 접고 한 다리 뻗고 팔 펼침
    if (person.legL) person.legL.rotation.set(-0.85, 0, 0.12);
    if (person.legR) person.legR.rotation.set(0.55, 0, -0.12);
    if (person.armL) person.armL.rotation.set(-0.4, 0, 0.85);
    if (person.armR && !opts.swinging) person.armR.rotation.set(0.35, 0, -0.85);
    if (person.skirt) person.skirt.rotation.set(0.16, 0, Math.sin(ph * 2) * 0.06);
    return;
  }
  if (opts.mounted) { // 말 위: 다리 벌려 감싸고 몸은 트롯에 맡긴다
    if (person.legL) person.legL.rotation.set(-0.5, 0, 0.55);
    if (person.legR) person.legR.rotation.set(-0.5, 0, -0.55);
    if (person.armL) person.armL.rotation.set(-0.45, 0, 0.15);
    if (person.armR && !opts.swinging) person.armR.rotation.set(-0.2, 0, -0.1);
    if (person.skirt) person.skirt.rotation.set(0.08, 0, 0);
    return;
  }
  if (person.legL) person.legL.rotation.set(legSwing, 0, 0.03);
  if (person.legR) person.legR.rotation.set(-legSwing, 0, -0.03);
  if (person.armL) person.armL.rotation.set(-armSwing + breathe, 0, 0.1 + blend * 0.05);
  if (person.armR && !opts.swinging)
    person.armR.rotation.set(armSwing - 0.08 + breathe, 0, -0.1 - blend * 0.05);
  if (person.skirt) { // 도포 자락: 걸음 반대쪽으로 늦게 흔들린다
    person.skirt.rotation.z = Math.sin(ph - 0.7) * 0.07 * blend;
    person.skirt.rotation.x = (0.04 + run * 0.1) * blend + Math.cos(ph * 2 - 0.7) * 0.025 * blend;
  }
  // 몸 상하 흔들림은 그룹 자식 전체가 아니라 몸통/머리에만 살짝 (위치 판정과 분리)
  if (person.body && person.body.position) person.body.position.y =
    (person.body.userData.baseY ??= person.body.position.y) + bob + breathe * 0.5;
  return { speed: spd, blend, phase: ph };
}
