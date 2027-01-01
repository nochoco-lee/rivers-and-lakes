// hero-player.js — 주인공 히어로 모델 런타임.
// 몸은 tools/models/hero-player.mjs 가 만든 Mixamo 24본 스킨 모델(hero_player_skinned.gltf),
// 무기는 손·칼집에 붙였다 떼는 강체 소품.
// 동작의 기본 몸짓은 rig.js 의 AnimationMixer(공용 클립 shared_anims.gltf: idle · walk · fist_horse_twin …)가 구동하고,
// 아직 공용 클립이 없는 동작(공격 스윙·경공 도약·가부좌·승마·피격)은 characters.js 의 절차 포즈(proxies)를
// mixer 포즈 위에 가중치로 블렌드한다. 클립을 하나도 못 받았으면 예전처럼 절차 포즈만으로 돈다.
import { clamp } from "./geom.js";
import { loadSkinnedModel, loadClipPack, createRig, CORE_CLIP_PACK } from "./rig.js";
import { makeMaterials } from "./hero-materials.js";
import { WEAPONS, buildWeapon } from "./hero-weapons.js";
import { walkGaitForSpeed, applyWalkGait } from "./walk-gait.js";
import { isBareHandClip, BASIC_ATTACK_RECOVERY_TAIL } from "./basic-attack.js";

export const HERO_URL = new URL("../../assets/models/hero_player_skinned.gltf", import.meta.url).href;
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
export function addSway(model, B, swayBones = SWAY_BONES, swayWeights = SWAY_WEIGHTS) {
  model.group.updateMatrixWorld(true);
  const bones = [...model.bones], inverses = model.skeleton.boneInverses.map((m) => m.clone());
  const bindAt = {};
  for (const [name, parent, at] of swayBones) {
    const bone = new THREE.Bone(); bone.name = "sway_" + name;
    const from = bindAt[parent] || B[parent].getWorldPosition(new THREE.Vector3()).toArray();
    bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    B[parent].add(bone);
    B[name] = bone; bindAt[name] = at;
    bones.push(bone); inverses.push(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]));
  }
  const skeleton = new THREE.Skeleton(bones, inverses), index = (name) => bones.indexOf(B[name]);
  for (const mesh of model.meshes) {
    const weigh = swayWeights[mesh.userData.slot];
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
  model.skeleton = skeleton; // 보조 본까지 포함한 스켈레톤으로 교체(rig.js createRig 가 Hips·rest 를 여기서 읽는다)
}

// ---------- 절차 포즈(proxies) 옮기기 ----------
// characters.js 는 +X 팔에 칼을 든다. 히어로는 규격대로 오른손(−X)이라 좌우를 거울처럼 옮긴다.
export const PROXIES = ["armL", "armR", "foreL", "foreR", "legL", "legR", "shinL", "shinR", "upper", "headPivot", "root"];
export function retarget(B, p) {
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

// mixer 가 구동한 본 포즈 위에 절차 포즈를 w(0..1) 만큼 slerp 로 블렌드한다.
//  · retarget 이 값을 주지 않던 본(어깨·손·발가락·Hips 회전)은 예전처럼 identity 로 되돌린다.
//  · Hips 위치는 mixer 의 x·z(클립 이동)를 살리면서 높이만 절차 목표로 맞춘다.
const _pE = new THREE.Euler(), _pQ = new THREE.Quaternion(), _pI = new THREE.Quaternion();
function blendProxyPose(B, p, w) {
  if (w <= 0) return;
  const sl = (bone, src, k = 1) => {
    if (!bone || !src) return;
    _pE.set(src.rotation.x * k, -src.rotation.y * k, -src.rotation.z * k);
    _pQ.setFromEuler(_pE);
    bone.quaternion.slerp(_pQ, w);
  };
  sl(B.RightArm, p.armR); sl(B.LeftArm, p.armL);
  sl(B.RightForeArm, p.foreR); sl(B.LeftForeArm, p.foreL);
  sl(B.RightUpLeg, p.legR); sl(B.LeftUpLeg, p.legL);
  sl(B.RightLeg, p.shinR); sl(B.LeftLeg, p.shinL);
  for (const [bone, leg, shin] of [[B.RightFoot, p.legR, p.shinR], [B.LeftFoot, p.legL, p.shinL]]) {
    _pE.set(clamp(-(leg.rotation.x + shin.rotation.x) * 0.65, -0.55, 0.55), 0, 0);
    _pQ.setFromEuler(_pE);
    bone.quaternion.slerp(_pQ, w);
  }
  sl(B.Spine, p.upper, 0.4); sl(B.Spine1, p.upper, 0.35); sl(B.Spine2, p.upper, 0.25);
  sl(B.Neck, p.headPivot, 0.4); sl(B.Head, p.headPivot, 0.6);
  for (const b of [B.Hips, B.LeftShoulder, B.RightShoulder, B.LeftHand, B.RightHand,
    B.LeftToeBase, B.RightToeBase, B.LeftToe_End, B.RightToe_End]) b.quaternion.slerp(_pI, w);
  const restY = B.Hips.userData.rest[1];
  B.Hips.position.x += (0 - B.Hips.position.x) * w;
  B.Hips.position.y += (restY + p.root.position.y + p.upper.position.y - B.Hips.position.y) * w;
  B.Hips.position.z += (0 - B.Hips.position.z) * w;
}

/**
 * person(makePerson의 결과)의 몸을 히어로 모델로 바꾼다. 실패하면 예외를 던지고 기존 모델을 그대로 둔다.
 * 이후 매 프레임 person.playerHero.update(dt, {armed, weapon, hurt, light, ...animatePerson opts}) 를 animatePerson 뒤에 부른다.
 */
export async function loadHeroPlayer(person, { renderer, url = HERO_URL } = {}) {
  const { materials, all, rim } = makeMaterials(renderer);
  const model = await loadSkinnedModel(url, { materialFor: (name) => materials[name] || null });
  // 공용 클립(core 팩)은 스키닝 모델과 함께 받는다. 실패해도 히어로 모델은 뜨고, 그때는 절차 포즈로 돈다.
  let clipsBundle = null;
  try { clipsBundle = await loadClipPack(CORE_CLIP_PACK); }
  catch (e) { console.warn("공용 클립을 불러오지 못해 절차 동작으로 그립니다:", e.message); }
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

  // AnimationMixer 구동 리그. walk 에는 속도 적응 보폭 보정을 얹는다 (walk-gait.js):
  // 이동 속도 5.5m/s 에 클립 보폭(한 걸음 0.78m)만으로는 발이 미끄러지고 뒤에서 움찔하게 보인다.
  let walkStrideScale = 1;
  const rig = createRig(model, clipsBundle, {
    poseOffsets: { walk: (bones, ctx) => applyWalkGait(bones, ctx.time ?? 0, walkStrideScale) },
  });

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
  // 주무기 2슬롯(허리·등, weapon-slots.js): 장착된 무기는 모두 몸에 붙여 두고, 활성 무기(kind)만
  // drawn 이면 손(right hand)에 · 아니면 제 슬롯(허리 칼집/등)에 수납해 보인다. 나머지 슬롯 무기도 수납 상태로 보인다.
  const arsenal = {};
  let kind = null, drawn = false, current = null;
  let slotLoadout = []; // 장착된 무기 종류(허리·등 순) — 비어 있으면 예전처럼 활성 무기 하나만
  let equipped = new Set();
  let actionClip = null, actionInterruptible = true;
  const weaponFor = (w) => {
    const o = arsenal[w] || (arsenal[w] = buildWeapon(materials, w));
    if (!o.hand.parent) { // 최초 장착: 손·허리/등 슬롯 자리에 붙인다 (hero-weapons.js 의 back·hip 규칙)
      o.hand.position.copy(gripAt);
      o.hand.rotation.x = 0.75; // 앞 아래를 겨눈다
      B.RightHand.add(o.hand);
      (o.back ? back : hip).add(o.stowed);
      hip.add(o.sheathed);
    }
    return o;
  };
  // 발도(drawn) 중에는 어떤 클립이 재생돼도 무기를 강제로 수납하지 않는다 —
  // 손에 든 무기와 검 궤적(person.sword)이 그대로 유지된다 (PR #33의 punch/kick stow 제거).
  const show = () => {
    if (current) {
      current.hand.visible = drawn;
      current.sheathed.visible = !drawn && !current.back;
      current.stowed.visible = current.back ? !drawn : true;
    }
    // 비활성 슬롯 무기(예: 검을 든 채 등에 봉, 봉을 든 채 허리에 검)는 제 슬롯에 수납된 모습 그대로 보인다
    for (const w of equipped) {
      if (w === kind) continue;
      const o = arsenal[w];
      if (!o) continue;
      o.hand.visible = false;
      o.sheathed.visible = !o.back;
      o.stowed.visible = true;
    }
    person.sword = current && drawn ? current.hand : null; // 검 궤적이 따라간다
  };
  const syncWeapons = () => {
    for (const [w, o] of Object.entries(arsenal)) { // 장착도 활성도 아닌 무기는 몸에서 떼어 낸다
      if (equipped.has(w) || w === kind) continue;
      for (const part of [o.hand, o.stowed, o.sheathed]) part.removeFromParent();
    }
    for (const w of equipped) weaponFor(w);
    if (kind && WEAPONS[kind]) weaponFor(kind);
    show();
  };
  const setWeapon = (next) => {
    const target = next && WEAPONS[next] ? next : null;
    if (target === kind) return;
    kind = target;
    current = target ? weaponFor(target) : null;
    syncWeapons();
  };
  /** 주무기 2슬롯 장착 목록 갱신 — [slots.hip, slots.back] (null·중복은 걸러 낸다) */
  const setLoadout = (list) => {
    const next = Array.from(new Set((list || []).filter((w) => w && WEAPONS[w])));
    if (next.length === slotLoadout.length && next.every((w, i) => slotLoadout[i] === w)) return;
    slotLoadout = next; equipped = new Set(next);
    syncWeapons();
  };
  const setDrawn = (on) => { if (drawn !== !!on) { drawn = !!on; show(); } };
  const setWeaponDrawn = (on) => setDrawn(on); // weapon-slots.js swapAt 정점에서 호출하는 별칭


  // ----- 몸 바꿔 끼우기 -----
  const proxies = Object.fromEntries(PROXIES.map((n) => [n, new THREE.Object3D()]));
  for (const child of person.group.children) if (!child.isSprite) child.visible = false; // 예비 몸 숨김
  model.group.name = "hero_player";
  model.group.userData.keepWithAsset = true; // 늦게 온 일반 인물 에셋이 숨기지 않게
  person.group.add(model.group);
  person.group.scale.set(1, 1, 1);
  Object.assign(person, proxies, { head: B.Head, body: B.Spine2, skirtF: null, skirtB: null, skirt: null, hat, sword: null, staffHeld: false, idle: null });

  // [보조 본, 달릴 때 뒤로 날리는 정도, 최대각, 바람, 옆 흔들림, 밀어내는 다리, 걸음 위상 지연, 걸음 흔들림 강도, 상하 바운스 강도]
  const springs = [
    ["tail0", 0.06, 0.42, 0.02, 0.03, null, 0.0, 0.024, 0.042],
    ["tail1", 0.06, 0.4, 0.035, 0.05, null, 0.55, 0.042, 0.068],
    ["tail2", 0.055, 0.44, 0.05, 0.07, null, 1.15, 0.058, 0.088],
    ["tail3", 0.04, 0.32, 0.07, 0.09, null, 1.8, 0.072, 0.074],
    ["rib0", 0.08, 0.52, 0.08, 0.12, null, 0.4, 0.06, 0.09],
    ["rib1", 0.045, 0.3, 0.12, 0.16, null, 1.25, 0.09, 0.1],
    ["sashL0", -0.05, 0.3, 0.025, 0.04, "legL", 0.3, 0.018, 0.032],
    ["sashL1", -0.02, 0.2, 0.04, 0.05, null, 0.9, 0.026, 0.036],
    ["sashR0", -0.045, 0.3, 0.03, 0.04, "legR", 0.3, 0.018, 0.032],
    ["sashR1", -0.025, 0.2, 0.045, 0.05, null, 0.9, 0.026, 0.036],
    ["jade", -0.05, 0.4, 0.03, 0.08, "legL", 0.7, 0.036, 0.042],
  ].map(([name, drag, max, wind, sway, leg, lag, strideSway, strideBounce], i) => ({
    bone: B[name], drag, max, wind, sway,
    leg: leg && B[{ legL: "LeftUpLeg", legR: "RightUpLeg" }[leg]],
    lag, strideSway, strideBounce,
    a: 0, v: 0, az: 0, vz: 0, seed: i * 1.7,
  }));

  let time = 0, nextBlink = 2.5, hurt = false, overrideW = 0, baseReady = false, walkWeight = 0;
  const startIdle = () => { if (rig.playClip("idle", { fade: 0, loop: true })) baseReady = true; };

  /** 원샷·루프 클립(예: fist_horse_twin, punch_1~4·kick_1~3, walk)을 재생. 우선순위가 높은 보행은 idle 로 돌아간다.
   *  무공류 원샷은 끝나면(onFinished) 자동으로 보행으로 돌아온다. 이동이 빨라지면 중간에 접는다. */
  function startAction(name, opts = {}) {
    if (!baseReady) return null;
    if (name === "idle") { actionClip = null; return rig.playClip(name, opts); }
    const action = rig.playClip(name, {
      fade: opts.fade ?? 0.18, loop: opts.loop, timeScale: opts.timeScale ?? 1,
      clampWhenFinished: opts.clampWhenFinished,
      onFinished: (e) => { if (actionClip === name) actionClip = null; if (opts.onFinished) opts.onFinished(e); },
    });
    if (action) { actionClip = name; actionInterruptible = opts.interruptible !== false; }
    return action;
  }
  /** 1줄로 무공/원샷 클립을 재생하는 공개 API. 아직 로드 안 된 클립이면 팩에서 찾아 붙인다. */
  function playClip(name, opts = {}) {
    if (baseReady) return startAction(name, opts);
    rig.ensureClip(name, opts.pack).then((action) => {
      if (!action) return;
      if (!baseReady) startIdle();
      startAction(name, opts);
    }).catch(() => {});
    return null;
  }

  /** 재생 중인 원샷 클립(특히 맨손 기본 공격 punch_*·kick_*)을 즉시 접는다 — 초식/무공 발동 시 사용.
   *  현재 클립을 idle 로 짧게 크로스페이드하고 절차 오버레이 가중치를 1 로 올려 초식 스윙이 바로 덮이게 한다. */
  function cancelActionClip() {
    if (!actionClip) return false;
    const was = actionClip;
    actionClip = null; actionInterruptible = true;
    if (baseReady && rig.current === was) rig.playClip("idle", { fade: 0.06, loop: true });
    overrideW = 1;
    return true;
  }

  person.playerHero = {
    bones: B, proxies, meshes: model.meshes, rig, setWeapon, setDrawn, setWeaponDrawn, setLoadout, playClip, cancelActionClip,
    /** 무장해서 손에 무기를 들고 있는 상태인가 (drawn && weapon mesh) — 맨손 클립 분기 기준 */
    weaponInHand: () => !!(drawn && current),
    get actionClip() { return actionClip; },
    get currentClip() { return rig.current; },
    get mixerReady() { return baseReady; },
    get loadout() { return [...slotLoadout]; },
    get equippedKinds() { return [...equipped]; },
    update(dt, o = {}) {
      time += dt;
      if (o.weaponSlots) setLoadout([o.weaponSlots.hip, o.weaponSlots.back]);
      setWeapon(o.weapon === undefined ? kind || "sword" : o.weapon);
      setDrawn(o.armed);
      const speed = Math.min(14, o.speed ?? person.anim?.speed ?? 0), step = Math.min(dt, 1 / 30);

      // 클립이 늦게라도 레지스트리에 올라오면 그때 idle 로 시동
      if (!baseReady && rig.ensureAction("idle")) startIdle();

      // ---- mixer: 보행(idle ↔ walk)과 원샷 무공 ----
      const frozen = !!o.downed; // 쓰러지면 포즈를 멈춘다 (group.rotation.z 회전은 actions.js 가 맡는다)
      if (baseReady && !frozen) {
        if (actionClip && rig.current !== actionClip) actionClip = null;
        if (actionClip && actionInterruptible && speed > 1.4 && !o.airborne && !o.meditating && !o.mounted)
          actionClip = null; // 움직이기 시작하면 무공을 접고 보행으로
        // 맨손 공격 클립 끝자락(회수 구간)에 이동 입력이 들어오면 보행으로 자연스럽게 빠져나간다
        if (actionClip && isBareHandClip(actionClip) && speed > 0.25 && !o.airborne && !o.meditating && !o.mounted) {
          const act = rig.actions[actionClip], clipDur = rig.clips[actionClip]?.duration ?? 0;
          if (!act || clipDur - act.time <= BASIC_ATTACK_RECOVERY_TAIL) actionClip = null;
        }
        if (o.swimming && !o.mounted && !o.airborne) {
          // 자유형 수영 클립(swim): 물속에서는 보행보다 우선한다.
          actionClip = null;
          const rate = speed > 0.25 ? 1.1 : 0.65; // 제자리에서는 천천히 젓는다
          if (rig.current !== "swim") rig.playClip("swim", { fade: 0.22, loop: true, timeScale: rate });
          if (rig.actions.swim) rig.actions.swim.timeScale = rate;
        } else if (!actionClip) {
          const moving = speed > 0.25 && !o.mounted && !o.meditating && !o.airborne;
          if (moving) {
            // 주기와 보폭 진폭을 함께 키워 발 미끄러짐을 줄인다 (walk-gait.js)
            const gait = walkGaitForSpeed(speed);
            walkStrideScale = gait.strideScale;
            if (rig.current !== "walk") rig.playClip("walk", { fade: 0.18, loop: true, timeScale: gait.rate });
            if (rig.actions.walk) rig.actions.walk.timeScale = gait.rate;
          } else if (rig.current !== "idle") {
            rig.playClip("idle", { fade: 0.22, loop: true });
          }
        }
        rig.update(dt);
      }

      // ---- 포즈: 클립이 있으면 mixer 위에 절차 오버레이(공격·경공·가부좌·승마·피격)를 블렌드 ----
      // 맨손 기본 공격·무공 클립(palm_strike 등)이 재생 중이면 절차 스윙이 덮어쓰지 않는다 (idle·walk·swim 제외)
      const clipAttack = !!actionClip && actionClip !== "idle" && actionClip !== "walk" && actionClip !== "swim";
      const procedural = !!o.meditating || !!o.mounted || !!o.airborne || (!!o.swinging && !clipAttack) || o.hit != null;
      if (!baseReady) {
        retarget(B, proxies); // 클립 전/실패: 예전처럼 매 프레임 절차 포즈 그대로
      } else if (!frozen) {
        const targetW = procedural ? 1 : 0;
        overrideW += (targetW - overrideW) * Math.min(1, dt * 18);
        if (targetW === 0 && overrideW < 0.01) overrideW = 0;
        blendProxyPose(B, proxies, overrideW);
      }

      // ---- 흔들리는 장식(보조 본): 걷는 중엔 실제 보행 위상(walk.time)에 동기화해 뒤쪽 위에서 리듬이 확 산다 ----
      const walking = baseReady && rig.current === "walk" && !o.mounted && !o.meditating && !o.airborne;
      const walkTarget = walking ? clamp((speed - 0.15) / 2.2, 0, 1) : 0;
      walkWeight += (walkTarget - walkWeight) * Math.min(1, dt * 10);
      const walkAngle = rig.actions.walk ? rig.actions.walk.time * Math.PI * 2 : time * 6;
      const speedK = 0.55 + Math.min(1.25, speed * 0.2);

      for (const s of springs) {
        const push = s.drag < 0 ? Math.max(-s.max, speed * s.drag) : Math.min(s.max, speed * s.drag);
        const breezeX = Math.sin(time * (1.7 + speed * 0.55) + s.seed) * s.wind * (0.45 + Math.min(1, speed * 0.3));
        const bounceX = Math.sin(walkAngle * 2 - s.lag) * s.strideBounce * speedK * walkWeight;
        const goal = push + breezeX * (1 - 0.5 * walkWeight) + bounceX;
        s.v += ((goal - s.a) * 52 - s.v * 7.5) * step;
        s.a += s.v * step;
        // 앞으로 나간 다리는 그 위의 띠를 밀어낸다 (실제로 구동 중인 허벅지 본의 회전을 읽는다)
        s.bone.rotation.x = s.leg ? Math.min(s.a, s.leg.rotation.x * 0.85) : s.a;

        const breezeZ = Math.sin(time * 1.15 + s.seed * 2.3) * s.sway * (0.4 + Math.min(1, speed * 0.2));
        // 어깨·골반 비틀림과 어긋나며 물결치는 좌우 채찍 움직임 (포니테일·붉은 머리끈이 핵심)
        const whipZ = Math.sin(walkAngle - s.lag) * s.strideSway * speedK * walkWeight;
        const goalZ = breezeZ * (1 - 0.65 * walkWeight) + whipZ;
        s.vz += ((goalZ - s.az) * 46 - s.vz * 6.8) * step;
        s.az += s.vz * step;
        s.bone.rotation.z = s.az;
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
  if (rig.ensureAction("idle")) startIdle(); else retarget(B, proxies);
  return person;
}
