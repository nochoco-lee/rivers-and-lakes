// hero-core.js — 문파 주요 인물(hero-npc.js)의 24본 스킨 모델 장착, 장식 흔들림, 깜빡임, 조명.
//   절차 동작 옮기기와 보조 본 묶기는 주인공(hero-player.js)의 것을 그대로 쓴다.
import { clamp } from "./geom.js?v=202612310730";
import { loadSkinnedModel } from "./rig.js?v=202612310730";
import { PROXIES, addSway, retarget } from "./hero-player.js?v=202612310730";

/**
 * person(makePerson의 결과)의 몸을 스킨 모델로 바꾼다. 실패하면 예외를 던지고 기존 모델을 그대로 둔다.
 *   sway = { bones: [[이름, 부모, 바인드 위치]], weights: { 슬롯: y→가중치 },
 *            springs: [[본, 달릴 때 날림, 최대각, 바람, 옆 흔들림, 밀어내는 다리?, 늘어뜨림?]] }
 *   prepare(model, B): 인물에 붙이기 전에 부른다(무기 거치대처럼 바인드 좌표로 계산할 것).
 *   persistent: 청크가 바뀌어도 남는 인물(주인공)이면 true. 아니면 청크 dispose 때 지오메트리를 함께 버린다.
 */
export async function attachHero(person, { name, url, materials, all, rim, sway, prepare, persistent = false }) {
  const model = await loadSkinnedModel(url, { materialFor: (n) => materials[n] || null });
  const B = Object.fromEntries(model.bones.map((b) => [b.userData.gltfName.replace("mixamorig:", ""), b]));
  model.group.updateMatrixWorld(true);
  const prepared = prepare ? prepare(model, B) : null;
  addSway(model, B, sway.bones, sway.weights);

  const blink = model.meshes.filter((m) => m.userData.slot === "blink");
  const soft = [materials.skin, materials.eye, materials.hair, materials.lash]; // 얼굴의 그림자 줄무늬 방지
  const sphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.8);
  for (const m of model.meshes) {
    if (persistent) { m.userData.sharedAsset = true; m.geometry.userData.shared = true; }
    else { m.frustumCulled = true; m.geometry.boundingSphere = sphere.clone(); } // 화면 밖이면 그리지 않는다
    if (soft.includes(m.material)) m.receiveShadow = false;
  }
  for (const m of blink) { m.visible = false; m.castShadow = false; }

  const proxies = Object.fromEntries(PROXIES.map((n) => [n, new THREE.Object3D()]));
  for (const child of person.group.children) if (!child.isSprite) child.visible = false; // 예비 몸 숨김
  model.group.name = name;
  model.group.userData.keepWithAsset = true; // 늦게 온 일반 인물 에셋이 숨기지 않게
  person.group.add(model.group);
  person.group.scale.set(1, 1, 1);
  Object.assign(person, proxies, { head: B.Head, body: B.Spine2, skirtF: null, skirtB: null, skirt: null,
    sword: null, staffHeld: false, idle: null, lodPairs: null });

  const springs = sway.springs.map(([bone, drag, max, wind, side, leg, hang], i) =>
    ({ bone: B[bone], drag, max, wind, sway: side, leg, hang, a: 0, v: 0, seed: i * 1.7 }));
  const qParent = new THREE.Quaternion(), qModel = new THREE.Quaternion(), qSway = new THREE.Quaternion(), e = new THREE.Euler();

  let time = 0, nextBlink = 2.5, hurt = false;
  /** 매 프레임: proxies의 자세를 24본에 옮기고 장식·숨·깜빡임·조명을 갱신한다 */
  const tick = (dt, o = {}) => {
    time += dt;
    retarget(B, proxies);
    const speed = Math.min(14, o.speed ?? person.anim?.speed ?? 0), step = Math.min(dt, 1 / 30);
    for (const s of springs) {
      const push = s.drag < 0 ? Math.max(-s.max, speed * s.drag) : Math.min(s.max, speed * s.drag);
      const goal = push + Math.sin(time * (1.7 + speed * 0.55) + s.seed) * s.wind * (0.45 + Math.min(1, speed * 0.3));
      s.v += ((goal - s.a) * 42 - s.v * 7) * step;
      s.a += s.v * step;
      // 앞으로 나간 다리는 그 위의 띠를 밀어낸다
      const x = s.leg ? Math.min(s.a, proxies[s.leg].rotation.x * 0.85) : s.a;
      const z = Math.sin(time * 1.15 + s.seed * 2.3) * s.sway * (0.4 + Math.min(1, speed * 0.2));
      if (s.hang) { // 손에 든 술처럼 부모가 돌아도 아래로 늘어진다
        s.bone.parent.getWorldQuaternion(qParent);
        model.group.getWorldQuaternion(qModel).invert();
        s.bone.quaternion.copy(qModel.multiply(qParent)).invert().multiply(qSway.setFromEuler(e.set(x, 0, z)));
      } else { s.bone.rotation.x = x; s.bone.rotation.z = z; }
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
  };
  return { model, B, proxies, prepared, tick };
}
