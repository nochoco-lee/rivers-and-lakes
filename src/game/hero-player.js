// hero-player.js — 주인공 히어로 모델 런타임.
// 몸은 tools/models/hero-player.mjs 가 만든 Mixamo 24본 스킨 모델(hero_player_skinned.gltf),
// 무기는 손·칼집에 붙였다 떼는 강체 소품. characters.js 의 걷기·공격·탑승·가부좌 동작을 24본에 옮겨 입힌다.
import { clamp } from "./geom.js?v=202612301015";
import { loadSkinnedModel } from "./rig.js?v=202612301015";
import { makeMaterials } from "./hero-materials.js?v=202612301015";
import { WEAPONS, buildWeapon } from "./hero-weapons.js?v=202612301015";

export const HERO_URL = new URL("../../assets/models/hero_player_skinned.gltf?v=202612301015", import.meta.url).href;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- 흔들리는 장식: 보조 본 [이름, 부모(24본 이름 또는 보조 본), 바인드 위치] ----------
const SWAY_BONES = [
  ["tail0", "Head", [0, 1.885, -0.1]], ["tail1", "tail0", [0, 1.76, -0.17]], ["tail2", "tail1", [0, 1.58, -0.18]], ["tail3", "tail2", [0, 1.4, -0.175]],
  ["rib0", "Head", [0, 1.885, -0.11]], ["rib1", "rib0", [0, 1.75, -0.21]],
  ["sashL0", "Hips", [0.045, 1.03, 0.14]], ["sashL1", "sashL0", [0.055, 0.82, 0.185]],
  ["sashR0", "Hips", [-0.045, 1.03, 0.14]], ["sashR1", "sashR0", [-0.055, 0.82, 0.185]],
  ["jade", "Hips", [0.11, 1.04, 0.11]],
];
const chain = (anchor, enter, names, steps = []) => (y) => { // 위→아래로 본을 차례로 넘겨 주는 가중치
  let rest = enter(y);
  const w = [[anchor, 1 - rest]];
  names.forEach((name, i) => {
    const next = i < steps.length ? steps[i](y) : 0;
    w.push([name, rest * (1 - next)]);
    rest *= next;
  });
  return w;
};
const sashChain = (k) => chain("Hips", (y) => smooth(1.04, 0.95, y), [`sash${k}0`, `sash${k}1`], [(y) => smooth(0.88, 0.76, y)]);
const SWAY_WEIGHTS = {
  sway_tail: chain("Head", (y) => smooth(1.86, 1.77, y), ["tail0", "tail1", "tail2", "tail3"],
    [(y) => smooth(1.74, 1.62, y), (y) => smooth(1.56, 1.44, y), (y) => smooth(1.4, 1.28, y)]),
  sway_ribbon: chain("Head", (y) => smooth(1.87, 1.82, y), ["rib0", "rib1"], [(y) => smooth(1.77, 1.68, y)]),
  sway_sash_l: sashChain("L"), sway_sash_r: sashChain("R"),
  sway_jade: chain("Hips", (y) => smooth(1.035, 0.99, y), ["jade"]),
};

/** 본 하나에 고정돼 있던 장식 메시를 보조 본 사슬에 다시 묶는다 */
function addSway(model, B) {
  model.group.updateMatrixWorld(true);
  const bones = [...model.bones], inverses = model.skeleton.boneInverses.map((m) => m.clone());
  const bindAt = {};
  for (const [name, parent, at] of SWAY_BONES) {
    const bone = new THREE.Bone(); bone.name = "sway_" + name;
    const from = bindAt[parent] || B[parent].getWorldPosition(new THREE.Vector3()).toArray();
    bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    B[parent].add(bone);
    B[name] = bone; bindAt[name] = at;
    bones.push(bone); inverses.push(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]));
  }
  const skeleton = new THREE.Skeleton(bones, inverses), index = (name) => bones.indexOf(B[name]);
  for (const mesh of model.meshes) {
    const weigh = SWAY_WEIGHTS[mesh.userData.slot];
    if (!weigh) continue;
    const pos = mesh.geometry.attributes.position, si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const list = weigh(pos.getY(i)).filter((e) => e[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = list.reduce((s, e) => s + e[1], 0) || 1;
      list.forEach(([name, w], k) => { si[i * 4 + k] = index(name); sw[i * 4 + k] = w / sum; });
    }
    mesh.geometry.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
    mesh.geometry.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
    mesh.bind(skeleton, new THREE.Matrix4());
  }
}

// ---------- 동작 옮기기 ----------
// characters.js 는 +X 팔에 칼을 든다. 히어로는 규격대로 오른손(−X)이라 좌우를 거울처럼 옮긴다.
const PROXIES = ["armL", "armR", "foreL", "foreR", "legL", "legR", "shinL", "shinR", "upper", "headPivot", "root"];
function retarget(B, p) {
  const set = (bone, src, k = 1) => bone.rotation.set(src.rotation.x * k, -src.rotation.y * k, -src.rotation.z * k);
  set(B.RightArm, p.armR); set(B.LeftArm, p.armL);
  set(B.RightForeArm, p.foreR); set(B.LeftForeArm, p.foreL);
  set(B.RightUpLeg, p.legR); set(B.LeftUpLeg, p.legL);
  set(B.RightLeg, p.shinR); set(B.LeftLeg, p.shinL);
  for (const [foot, leg, shin] of [[B.RightFoot, p.legR, p.shinR], [B.LeftFoot, p.legL, p.shinL]])
    foot.rotation.x = clamp(-(leg.rotation.x + shin.rotation.x) * 0.65, -0.55, 0.55); // 발바닥은 바닥과 나란히
  set(B.Spine, p.upper, 0.4); set(B.Spine1, p.upper, 0.35); set(B.Spine2, p.upper, 0.25);
  set(B.Neck, p.headPivot, 0.4); set(B.Head, p.headPivot, 0.6);
  B.Hips.position.set(0, B.Hips.userData.rest[1] + p.root.position.y + p.upper.position.y, 0);
}

/**
 * person(makePerson의 결과)의 몸을 히어로 모델로 바꾼다. 실패하면 예외를 던지고 기존 모델을 그대로 둔다.
 * 이후 매 프레임 person.playerHero.update(dt, {armed, weapon, hurt, light, speed}) 를 animatePerson 뒤에 부른다.
 */
export async function loadHeroPlayer(person, { renderer, url = HERO_URL } = {}) {
  const { materials, all, rim } = makeMaterials(renderer);
  const model = await loadSkinnedModel(url, { materialFor: (name) => materials[name] || null });
  const B = Object.fromEntries(model.bones.map((b) => [b.userData.gltfName.replace("mixamorig:", ""), b]));
  model.group.updateMatrixWorld(true);
  const restAt = (name) => B[name].getWorldPosition(new THREE.Vector3());
  const gripAt = new THREE.Vector3(-0.28, 0.842, 0.012).sub(restAt("RightHand"));
  const hip = new THREE.Group(), back = new THREE.Group(); // 칼집은 왼쪽 허리, 봉은 등
  hip.position.set(0.176, 1.055, 0.03).sub(restAt("Hips"));
  hip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.12, -0.74, -0.66).normalize());
  back.position.set(0, 1.25, -0.215).sub(restAt("Spine2"));
  back.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.5, 0.75, 0).normalize());
  B.Hips.add(hip); B.Spine2.add(back);
  addSway(model, B);

  const slot = (name) => model.meshes.filter((m) => m.userData.slot === name);
  const blink = slot("blink"), satgat = slot("satgat");
  const soft = [materials.skin, materials.eye, materials.hair, materials.lash]; // 얼굴의 그림자 줄무늬 방지
  for (const m of model.meshes) {
    m.userData.sharedAsset = true;
    m.geometry.userData.shared = true;
    if (soft.includes(m.material)) m.receiveShadow = false;
  }
  for (const m of blink) { m.visible = false; m.castShadow = false; }
  const hat = {
    get visible() { return !!satgat[0]?.visible; },
    set visible(on) { for (const m of satgat) m.visible = !!on; },
  };
  hat.visible = false;

  // ----- 무기 -----
  const arsenal = {};
  let kind = null, drawn = false, current = null;
  const show = () => {
    if (current) {
      current.hand.visible = drawn;
      current.sheathed.visible = !drawn && !current.back;
      current.stowed.visible = current.back ? !drawn : true;
    }
    person.sword = current && drawn ? current.hand : null; // 검 궤적이 따라간다
  };
  const setWeapon = (next) => {
    if (next === kind) return;
    kind = next;
    if (current) for (const o of [current.hand, current.stowed, current.sheathed]) o.removeFromParent();
    current = null;
    if (next && WEAPONS[next]) {
      current = arsenal[next] || (arsenal[next] = buildWeapon(materials, next));
      current.hand.position.copy(gripAt);
      current.hand.rotation.x = 0.75; // 앞 아래를 겨눈다
      B.RightHand.add(current.hand);
      (current.back ? back : hip).add(current.stowed);
      hip.add(current.sheathed);
    }
    show();
  };
  const setDrawn = (on) => { if (drawn !== !!on) { drawn = !!on; show(); } };

  // ----- 몸 바꿔 끼우기 -----
  const proxies = Object.fromEntries(PROXIES.map((n) => [n, new THREE.Object3D()]));
  for (const child of person.group.children) if (!child.isSprite) child.visible = false; // 예비 몸 숨김
  model.group.name = "hero_player";
  model.group.userData.keepWithAsset = true; // 늦게 온 일반 인물 에셋이 숨기지 않게
  person.group.add(model.group);
  person.group.scale.set(1, 1, 1);
  Object.assign(person, proxies, { head: B.Head, body: B.Spine2, skirtF: null, skirtB: null, skirt: null, hat, sword: null, staffHeld: false, idle: null });

  // [보조 본, 달릴 때 뒤로 날리는 정도, 최대각, 바람, 옆 흔들림, 밀어내는 다리]
  const springs = [
    ["tail0", 0.05, 0.38, 0.02, 0.03], ["tail1", 0.05, 0.36, 0.035, 0.05], ["tail2", 0.05, 0.4, 0.05, 0.07],
    ["tail3", 0.035, 0.28, 0.07, 0.09], ["rib0", 0.07, 0.5, 0.08, 0.12], ["rib1", 0.035, 0.25, 0.12, 0.16],
    ["sashL0", -0.05, 0.3, 0.025, 0.04, "legL"], ["sashL1", -0.02, 0.2, 0.04, 0.05],
    ["sashR0", -0.045, 0.3, 0.03, 0.04, "legR"], ["sashR1", -0.025, 0.2, 0.045, 0.05],
    ["jade", -0.05, 0.4, 0.03, 0.08, "legL"],
  ].map(([name, drag, max, wind, sway, leg], i) => ({ bone: B[name], drag, max, wind, sway, leg, a: 0, v: 0, seed: i * 1.7 }));

  let time = 0, nextBlink = 2.5, hurt = false;
  person.playerHero = {
    bones: B, proxies, meshes: model.meshes, setWeapon, setDrawn,
    update(dt, o = {}) {
      time += dt;
      retarget(B, proxies);
      setWeapon(o.weapon === undefined ? kind || "sword" : o.weapon);
      setDrawn(o.armed);
      const speed = Math.min(14, o.speed ?? person.anim?.speed ?? 0), step = Math.min(dt, 1 / 30);
      for (const s of springs) {
        const push = s.drag < 0 ? Math.max(-s.max, speed * s.drag) : Math.min(s.max, speed * s.drag);
        const goal = push + Math.sin(time * (1.7 + speed * 0.55) + s.seed) * s.wind * (0.45 + Math.min(1, speed * 0.3));
        s.v += ((goal - s.a) * 42 - s.v * 7) * step;
        s.a += s.v * step;
        // 앞으로 나간 다리는 그 위의 띠를 밀어낸다
        s.bone.rotation.x = s.leg ? Math.min(s.a, proxies[s.leg].rotation.x * 0.85) : s.a;
        s.bone.rotation.z = Math.sin(time * 1.15 + s.seed * 2.3) * s.sway * (0.4 + Math.min(1, speed * 0.2));
      }
      if (speed < 0.2) B.Spine2.rotation.x += Math.sin(time * 1.7) * 0.012; // 숨
      nextBlink -= dt;
      const closed = nextBlink < 0.11;
      for (const m of blink) m.visible = closed;
      if (nextBlink < 0) nextBlink = 2.2 + Math.random() * 3.5;
      const light = clamp(o.light ?? 1, 0.16, 1.1);
      rim.value = 0.55 * light;
      const changed = hurt !== !!o.hurt;
      hurt = !!o.hurt;
      for (const m of all) {
        if (m.envMap) m.envMapIntensity = m.userData.envAmount * light;
        if (changed) {
          if (hurt) { m.emissive.setRGB(0.32, 0.03, 0.02); m.emissiveIntensity = 1; }
          else { m.emissive.copy(m.userData.glow); m.emissiveIntensity = m.userData.glowAmount; }
        } else if (!hurt) m.emissiveIntensity = m.userData.glowAmount * light;
      }
    },
  };
  setWeapon("sword");
  retarget(B, proxies);
  return person;
}
