// rig.js — 공용 Mixamo 24본 스켈레톤 런타임 (GLTFLoader + THREE.AnimationMixer 래퍼)
//
//   · shared_anims.gltf 의 공용 클립(idle · walk · bow · test_raise_arms · fist_horse_twin)을 한 번만 읽고 캐시한다.
//   · 스키닝 모델(hero_player_skinned / hero_abbot_skinned / character_skinned)을 읽어 SkinnedMesh+Skeleton 으로
//     조립하고 같은 클립을 THREE.AnimationMixer 로 구동한다.
//   · 두 리그는 rest 회전이 모두 identity 인 공용 뼈대라, 클립의 쿼터니언 트랙이 체형과 무관하게 그대로 통한다.
//     Hips 위치 트랙만 모델 rest 높이에 맞게 리베이스한다(클립은 표준 Hips 높이 기준으로 저장).
//   · 클립 팩 레지스트리(registerClipPack / loadClipPack / getClip)로 무공 클립을 팩 단위로 지연 로드하고,
//     리그는 클립이 실제로 필요할 때만 mixer.clipAction(clip) 을 만든다(ensureAction / ensureClip).
//
// Three.js 는 게임과 같이 전역 THREE(vendor/three.min.js, r149)를 사용한다.
import { heroAbbotMaterials, createHeroAbbot } from "./hero-abbot.js";
export { heroAbbotMaterials };

const PREFIX = "mixamorig:";
export const BONE_SHORTS = [
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
  "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
  "RightShoulder", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToe_End",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToe_End",
];
export const BONE_NAMES = BONE_SHORTS.map((s) => PREFIX + s);
/** Three.js PropertyBinding 이 노드 이름에서 예약문자를 지우는 규칙과 동일 (mixamorig:Hips → mixamorigHips) */
export const sanitizeName = (n) => String(n).replace(/\s/g, "_").replace(/[\[\]\.:\/]/g, "");
const sanitizedBone = (short) => sanitizeName(PREFIX + short);

// ============================================================
//  glTF (텍스트 .gltf + base64 버퍼) 읽기
// ============================================================
function parseGltfBuffer(buffer) {
  const json = JSON.parse(new TextDecoder().decode(buffer));
  const uri = json.buffers[0].uri;
  if (!uri.startsWith("data:")) throw new Error("rig.js: embedded base64 buffer expected");
  const raw = atob(uri.slice(uri.indexOf(",") + 1));
  const bin = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(bin);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { json, bin };
}
function readAccessor(json, bin, index) {
  const acc = json.accessors[index], view = json.bufferViews[acc.bufferView];
  const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const off = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count * ncomp;
  const ct = acc.componentType;
  let arr;
  if (ct === 5126) arr = new Float32Array(bin, off, count).slice();
  else if (ct === 5123) arr = new Uint16Array(bin, off, count).slice();
  else if (ct === 5125) arr = new Uint32Array(bin, off, count).slice();
  else if (ct === 5121) { const src = new Uint8Array(bin, off, count); arr = acc.normalized ? Float32Array.from(src, (v) => v / 255) : src.slice(); }
  else if (ct === 5120) { const src = new Int8Array(bin, off, count); arr = acc.normalized ? Float32Array.from(src, (v) => Math.max(-1, v / 127)) : src.slice(); }
  else throw new Error("rig.js: unsupported componentType " + ct);
  return arr;
}

// ============================================================
//  공용 클립 라이브러리 (shared_anims.gltf) — 한 번만 로드·캐시
// ============================================================
const _clipCache = new Map();

/**
 * shared_anims.gltf → { clips: {name: THREE.AnimationClip}, list: [AnimationClip], canonicalHips: [x,y,z], meta: {name:{duration,loop}} }
 * 클립 트랙은 Three.js 규약대로 정규화된 본 이름(mixamorigHips.quaternion / .position)을 쓴다.
 */
export function loadSharedClips(url) {
  if (_clipCache.has(url)) return _clipCache.get(url);
  const promise = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`shared clips ${url}: ${res.status}`);
    const { json, bin } = parseGltfBuffer(await res.arrayBuffer());
    const canonicalHips = (json.extras && json.extras.canonicalHips) || [0, 1, 0];
    const defs = Object.fromEntries(((json.extras && json.extras.clips) || []).map((c) => [c.name, c]));
    // extras.clipDefs 는 팩(anims_*.gltf)에선 { 클립명: 메타 } 객체, 공용 shared_anims.gltf 에선 [{ name, ... }] 배열이다.
    // 두 형식 모두 클립명 기준으로 펼쳐 extras.clips 위에 덧씌운다 → 공용 클립의 hits·cancelAfter·weapon 메타도
    // clip.userData 로 들어가 normalizeClipTiming·anim-test 검수 페이지가 그대로 읽는다.
    const rawDefs = json.extras && json.extras.clipDefs;
    const richDefs = Array.isArray(rawDefs)
      ? Object.fromEntries(rawDefs.filter((d) => d && typeof d.name === "string").map((d) => [d.name, d]))
      : (rawDefs && typeof rawDefs === "object" ? rawDefs : {});
    const clips = {}, list = [], meta = {};
    for (const anim of json.animations || []) {
      const tracks = [];
      for (const ch of anim.channels) {
        const node = json.nodes[ch.target.node];
        const nodeName = sanitizeName(node.name);
        const sampler = anim.samplers[ch.sampler];
        const times = readAccessor(json, bin, sampler.input);
        const values = readAccessor(json, bin, sampler.output);
        if (ch.target.path === "rotation") tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values));
        else if (ch.target.path === "translation") tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values));
      }
      const duration = Math.max(...tracks.map((t) => t.times[t.times.length - 1]));
      const clip = new THREE.AnimationClip(anim.name, duration, tracks);
      const merged = { ...(defs[anim.name] || {}), ...(richDefs[anim.name] || {}) };
      clip.userData = { ...merged, loop: merged.loop !== false, duration, canonicalHips };
      meta[anim.name] = clip.userData;
      clips[anim.name] = clip;
      list.push(clip);
    }
    return { clips, list, canonicalHips, meta };
  })();
  _clipCache.set(url, promise);
  promise.catch(() => _clipCache.delete(url));
  return promise;
}

// ============================================================
//  클립 팩 레지스트리 — 팩 단위 지연 로드 + 전역 공유 클립
// ============================================================
// 무공이 수십~수백 개로 늘어나면 shared_anims.gltf 한 파일이 커진다. 그때는 문파·무기별 팩
// (같은 형식의 .gltf, 8~20클립)을 나눠 두고,
//   registerClipPack('anims_sword', url)  → 이름·경로만 선언 (아직 안 받음)
//   await loadClipPack('anims_sword')     → 처음 필요할 때 1회만 받아 전역 레지스트리에 병합
//   getClip('...')                        → 이미 받아 둔 공유 AnimationClip (전 리그 1벌) 또는 null
// 리그(createRig)는 클립이 실제로 필요할 때만 ensureAction / ensureClip 으로 mixer.clipAction(clip) 을 만든다.
// → 클립이 100개여도 노는 클립은 메모리 1벌뿐이고 CPU 도 쓰지 않는다.
const _clipPacks = new Map();    // packName -> { name, url, promise, bundle }
const _clipRegistry = new Map(); // clipName -> 공유 AnimationClip (정규 = 리그별 리베이스 전 원본)
const _clipPackOf = new Map();   // clipName -> packName
export const CORE_CLIP_PACK = "core";

function registerClips(clips, packName) {
  for (const [name, clip] of Object.entries(clips || {})) {
    if (!_clipRegistry.has(name)) _clipRegistry.set(name, clip);
    if (packName && !_clipPackOf.has(name)) _clipPackOf.set(name, packName);
  }
}

/** 팩 이름과 URL 을 선언한다(아직 내려받지 않음). 같은 이름을 다시 등록하면 교체한다. */
export function registerClipPack(packName, url) {
  if (!packName || !url) throw new Error("rig.js: registerClipPack(name, url) 이 필요합니다");
  const entry = { name: packName, url: String(url), promise: null, bundle: null };
  _clipPacks.set(packName, entry);
  return entry;
}
export function hasClipPack(packName) { return _clipPacks.has(packName); }
export function getClipPackUrl(packName) { const e = _clipPacks.get(packName); return e ? e.url : null; }
/** 클립이 어느 팩에서 왔는지 (아직 모르면 null) */
export function getClipPackName(clipName) { return _clipPackOf.get(clipName) || null; }
/** 이미 로드된 공유 AnimationClip. 아직 없으면 null (예외 없음) */
export function getClip(clipName) { return _clipRegistry.get(clipName) || null; }

/**
 * 팩을 1회만 내려받아 파싱하고 전역 클립 레지스트리에 병합한다.
 * 동시 호출은 같은 in-flight promise 를 공유한다. 모르는 팩 이름이면 null 로 resolve.
 * 네트워크·파싱 실패는 거부(reject)하되 캐시를 비워 다음 호출에서 재시도할 수 있다.
 */
export function loadClipPack(packName = CORE_CLIP_PACK) {
  const entry = _clipPacks.get(packName);
  if (!entry) return Promise.resolve(null);
  if (entry.bundle) return Promise.resolve(entry.bundle);
  if (entry.promise) return entry.promise;
  entry.promise = loadSharedClips(entry.url).then((bundle) => {
    entry.bundle = bundle;
    registerClips(bundle.clips, packName);
    return bundle;
  }).catch((err) => {
    entry.promise = null;
    throw err;
  });
  return entry.promise;
}

// 기본 팩: 지금은 shared_anims.gltf 한 파일이 곧 'core' 팩이다.
// (나중에 팩을 나눌 때는 이 한 줄만 바꾸면 된다 — 클립 이름과 API 는 그대로)
registerClipPack(CORE_CLIP_PACK, new URL("../../assets/models/shared_anims.gltf", import.meta.url).href);

// ============================================================
//  스키닝 모델 로더
// ============================================================
function makeDefaultMaterial(def) {
  const pbr = (def && def.pbrMetallicRoughness) || {};
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: pbr.roughnessFactor ?? 0.85, metalness: pbr.metallicFactor ?? 0.0,
    vertexColors: true, side: THREE.DoubleSide,
  });
  m.name = def ? def.name : "";
  return m;
}

/**
 * 스키닝 glTF → { json, bin, bones(24), skeleton, meshes:[SkinnedMesh], group, materialDefs }
 * @param {string} url
 * @param {{ materialFor?: (name:string, def:object)=>THREE.Material }} opts
 */
export async function loadSkinnedModel(url, opts = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`skinned model ${url}: ${res.status}`);
  const { json, bin } = parseGltfBuffer(await res.arrayBuffer());
  const nodes = json.nodes;
  if (!json.skins || json.skins.length !== 1) throw new Error("rig.js: expected exactly one skin");
  const skinDef = json.skins[0];

  // --- 뼈대: 스킨 관절(24본)을 glTF 순서대로. 부모-자식은 노드 children 으로 잇는다.
  const boneByNode = new Map();
  const makeBone = (nodeIdx) => {
    if (boneByNode.has(nodeIdx)) return boneByNode.get(nodeIdx);
    const nd = nodes[nodeIdx];
    const b = new THREE.Bone();
    b.name = sanitizeName(nd.name);
    b.userData.gltfName = nd.name;
    const t = nd.translation || [0, 0, 0];
    b.position.set(t[0], t[1], t[2]);
    b.userData.rest = [t[0], t[1], t[2]];
    boneByNode.set(nodeIdx, b);
    for (const c of nd.children || []) if (skinDef.joints.includes(c)) b.add(makeBone(c));
    return b;
  };
  const jointNodes = skinDef.joints;
  for (const j of jointNodes) makeBone(j);
  const topJoint = jointNodes.find((j) => !jointNodes.some((p) => p !== j && (nodes[p].children || []).includes(j)));
  const hipsNode = skinDef.skeleton != null ? skinDef.skeleton : topJoint;

  // Skeleton 은 joints 순서 = skin.joints 순서. inverseBindMatrices 도 같은 순서.
  const ibm = readAccessor(json, bin, skinDef.inverseBindMatrices);
  const boneInverses = [];
  for (let i = 0; i < jointNodes.length; i++) boneInverses.push(new THREE.Matrix4().fromArray(ibm, i * 16));
  const bonesOrdered = jointNodes.map((j) => boneByNode.get(j));
  const skeleton = new THREE.Skeleton(bonesOrdered, boneInverses);
  skeleton.name = skinDef.name || "mixamorig_24";

  // --- 메시 노드들(mesh + skin)
  const group = new THREE.Group();
  group.name = json.scenes[json.scene || 0].name || "rig";
  group.add(boneByNode.get(hipsNode));
  const materialDefs = Object.fromEntries((json.materials || []).map((m) => [m.name, m]));
  const matCache = new Map();
  const getMaterial = (def) => {
    if (matCache.has(def.name)) return matCache.get(def.name);
    const m = opts.materialFor ? opts.materialFor(def.name, def) : null;
    const mat = m || makeDefaultMaterial(def);
    matCache.set(def.name, mat);
    return mat;
  };
  const meshes = [];
  nodes.forEach((nd, idx) => {
    if (nd.mesh == null || nd.skin == null) return;
    const meshDef = json.meshes[nd.mesh];
    meshDef.primitives.forEach((prim, pi) => {
      const geo = new THREE.BufferGeometry();
      const at = prim.attributes;
      geo.setAttribute("position", new THREE.BufferAttribute(readAccessor(json, bin, at.POSITION), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(readAccessor(json, bin, at.NORMAL), 3));
      if (at.COLOR_0 != null) geo.setAttribute("color", new THREE.BufferAttribute(readAccessor(json, bin, at.COLOR_0), 3));
      if (at.TEXCOORD_0 != null) geo.setAttribute("uv", new THREE.BufferAttribute(readAccessor(json, bin, at.TEXCOORD_0), 2));
      geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(readAccessor(json, bin, at.JOINTS_0), 4));
      geo.setAttribute("skinWeight", new THREE.BufferAttribute(readAccessor(json, bin, at.WEIGHTS_0), 4));
      geo.setIndex(new THREE.BufferAttribute(readAccessor(json, bin, prim.indices), 1));
      geo.computeBoundingSphere();
      const def = json.materials[prim.material];
      const mesh = new THREE.SkinnedMesh(geo, getMaterial(def));
      mesh.name = meshDef.name + (meshDef.primitives.length > 1 ? "_" + pi : "");
      mesh.userData.slot = nd.name;
      const noShadow = !!(nd.extras && nd.extras.noShadow);
      mesh.castShadow = !noShadow; mesh.receiveShadow = !noShadow;
      mesh.frustumCulled = false;   // 스키닝 시 변형된 바운딩을 피한다(소수 파일럿 메시)
      group.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
      meshes.push(mesh);
    });
  });

  return { json, bin, group, skeleton, bones: bonesOrdered, boneByNode, meshes, materialDefs, name: group.name };
}

// ============================================================
//  리그 인스턴스: 공용 클립 부착 + AnimationMixer (지연 clipAction)
// ============================================================
/**
 * @param {object} model loadSkinnedModel 결과 (addSway 보조 본이 붙어 있어도 된다)
 * @param {object|null} clipsBundle loadSharedClips / loadClipPack 결과. null 이면 클립은 나중에 ensureClip 으로 붙인다.
 * @param {{ bindTo?: THREE.Object3D, poseOffsets?: object, packName?: string }} opts
 */
export function createRig(model, clipsBundle, opts = {}) {
  const hips = model.skeleton.bones.find((b) => b.name === sanitizedBone("Hips"));
  const hipsRest = hips && hips.userData.rest ? hips.userData.rest : [hips ? hips.position.x : 0, hips ? hips.position.y : 0, hips ? hips.position.z : 0];
  const clips = {};   // 이 리그용 클립 (Hips 높이만 리베이스한 사본, 델타 0이면 전역 공유 인스턴스 그대로)
  const actions = {}; // mixer.clipAction(clip) — 실제로 필요할 때 만든다
  const mixer = new THREE.AnimationMixer(model.group);
  const bones = {};
  for (const b of model.skeleton.bones) {
    if (!b.userData || !b.userData.gltfName) continue; // addSway 보조 본 등은 짧은 본 맵에서 제외
    bones[b.userData.gltfName.replace(PREFIX, "")] = b;
  }
  const restPose = model.skeleton.bones.map((b) => (b.userData.rest ? b.userData.rest.slice() : [b.position.x, b.position.y, b.position.z]));

  // 초기 번들 클립은 전역 레지스트리에 올리고(전 리그 1벌 공유) 이 리그의 clips 에 준비한다.
  if (clipsBundle && clipsBundle.clips) registerClips(clipsBundle.clips, opts.packName || CORE_CLIP_PACK);
  const hipsTrackName = sanitizedBone("Hips") + ".position";
  const canonHips = (clip) => (clip.userData && clip.userData.canonicalHips) || (clipsBundle && clipsBundle.canonicalHips) || [0, 0.98, 0];
  function rebaseClip(clip) {
    const canon = canonHips(clip);
    const dx = hipsRest[0] - canon[0], dy = hipsRest[1] - canon[1], dz = hipsRest[2] - canon[2];
    if (dx === 0 && dy === 0 && dz === 0) return clip; // 표준 높이 리그(주인공·일반 캐릭터)는 공유 인스턴스 그대로
    const tracks = clip.tracks.map((tr) => {
      if (tr.name !== hipsTrackName) return tr.clone();
      const v = new Float32Array(tr.values);
      for (let i = 0; i < v.length; i += 3) { v[i] += dx; v[i + 1] += dy; v[i + 2] += dz; }
      return new THREE.VectorKeyframeTrack(tr.name, tr.times, v);
    });
    const c = new THREE.AnimationClip(clip.name, clip.duration, tracks);
    c.userData = { ...clip.userData };
    return c;
  }
  for (const [name, clip] of Object.entries((clipsBundle && clipsBundle.clips) || {})) clips[name] = rebaseClip(clip);

  function clipFor(name) {
    if (clips[name]) return clips[name];
    const raw = getClip(name); // 전역 레지스트리(초기 번들 + 다른 팩에서 미리 받아 둔 클립)
    if (!raw) return null;
    clips[name] = rebaseClip(raw);
    return clips[name];
  }

  /** 클립이 이미 로드돼 있으면 mixer.clipAction 을 1회만 만들어 캐시한다. 없으면 null (예외 없음) */
  function ensureAction(name) {
    if (actions[name]) return actions[name];
    const clip = clipFor(name);
    if (!clip) return null;
    const action = mixer.clipAction(clip);
    actions[name] = action;
    return action;
  }

  // 리그별 포즈 오프셋(선택): 공용 클립은 모든 체형에 공통인 해부학적 회전만 담고,
  // 이 리그의 rest 체형(굽힌 팔·석장 등) 때문에만 필요한 미세 보정을 본 로컬 회전에 덧곱한다.
  //   poseOffsets = { [clipName]: { [boneShort]: { axis:[x,y,z], angle } | [x,y,z,w] } | (bones, ctx) => void }
  //   · 정적 맵: 클립이 구동한 본 로컬 회전에 보정 쿼터니언을 덧곱한다(rest 로컬 회전 identity → 로컬 축 = rest 월드 축).
  //   · 콜백: 클립이 구동한 본 회전을 읽어 프레임마다 동적으로 보정한다(예: 방장 스님 fist_horse_twin 석장 세우기).
  //           ctx = { rig, action, clip, time } — time 은 클립 안의 경과 초(action.time).
  const poseOffsets = opts.poseOffsets || null;
  // Three.js PropertyMixer 는 "이번 프레임 계산값 == 지난 프레임에 쓴 값" 이면 setValue 를 건너뛴다.
  // 포즈 오프셋은 mixer.update 뒤에 본 쿼터니언을 직접 고치므로, 그 전 값을 스냅샷해 두었다가
  // 다음 mixer.update 전에 되돌려 이 불변식(본 값 == mixer 가 마지막에 쓴 값)을 지킨다.
  // → 보정이 끝난 클립(idle)으로 돌아갈 때 보정이 남지 않는다.
  let _offSnap = null, _offSnapPos = null, _offSnapOn = false;
  function snapshotBones() {
    const list = model.skeleton.bones;
    if (!_offSnap) {
      _offSnap = list.map(() => new THREE.Quaternion());
      _offSnapPos = list.map(() => new THREE.Vector3());
    }
    for (let i = 0; i < list.length; i++) {
      _offSnap[i].copy(list[i].quaternion);
      _offSnapPos[i].copy(list[i].position); // 콜백이 Hips 위치(좌우 이동 등)를 고쳐도 누적되지 않게
    }
    _offSnapOn = true;
  }
  function restoreBones() {
    if (!_offSnapOn) return;
    const list = model.skeleton.bones;
    for (let i = 0; i < list.length; i++) {
      list[i].quaternion.copy(_offSnap[i]);
      list[i].position.copy(_offSnapPos[i]);
    }
    _offSnapOn = false;
  }
  function applyPoseOffsets(name) {
    const off = poseOffsets && name && poseOffsets[name];
    if (!off) return;
    const action = actions[name] || null;
    snapshotBones();
    if (typeof off === "function") {
      off(bones, { rig, action, clip: clips[name] || null, time: action ? action.time : 0 });
      return;
    }
    if (!rig._q) rig._q = new THREE.Quaternion();
    if (!rig._v) rig._v = new THREE.Vector3();
    for (const [short, def] of Object.entries(off)) {
      const b = bones[short];
      if (!b) continue;
      offsetQuat(rig._q, rig._v, def);
      b.quaternion.multiply(rig._q);   // rest 로컬 회전이 identity 라 로컬 축 = rest 월드 축
    }
  }

  let currentName = null;
  const finishedCb = new Map(); // action -> onFinished (LoopOnce 재생이 끝났을 때 1회)
  mixer.addEventListener("finished", (e) => {
    const cb = finishedCb.get(e.action);
    if (!cb) return;
    finishedCb.delete(e.action);
    try { cb(e); } catch (err) { console.error("rig.js: onFinished", err); }
  });

  const resetRest = () => {
    model.skeleton.bones.forEach((b, i) => {
      b.quaternion.identity();
      b.position.set(restPose[i][0], restPose[i][1], restPose[i][2]);
    });
  };

  const rig = {
    model, group: model.group, skeleton: model.skeleton, bones, meshes: model.meshes, mixer, clips, actions,
    get current() { return currentName; },

    ensureAction,

    /**
     * 클립을 아직 안 받았으면 등록된 팩(기본 core)에서 지연 로드한 뒤 이 리그의 mixer 에 붙인다.
     * 모르는 클립·팩이거나 로드 실패면 예외 없이 null.
     * @param {string} name @param {string} [packName] 클립이 들어 있는 팩 (생략 시 레지스트리·core 에서 찾는다)
     */
    async ensureClip(name, packName) {
      let action = ensureAction(name);
      if (action) return action;
      const packs = [];
      if (packName) packs.push(packName);
      const known = getClipPackName(name);
      if (known) packs.push(known);
      if (!packs.includes(CORE_CLIP_PACK)) packs.push(CORE_CLIP_PACK);
      for (const p of packs) {
        if (!hasClipPack(p)) continue;
        try { await loadClipPack(p); }
        catch (err) { console.warn(`rig.js: 클립 팩 '${p}' 로드 실패 — ${err.message}`); }
        action = ensureAction(name);
        if (action) return action;
      }
      return null;
    },

    /**
     * 크로스페이드로 클립 재생 시작. 클립이 아직 없으면 null (예외 없음).
     * opts: { fade=0.25, loop(기본 클립 메타), timeScale=1, clampWhenFinished(기본 !loop), onFinished, restart=true }
     */
    playClip(name, { fade = 0.25, loop, timeScale = 1, clampWhenFinished, onFinished, restart = true } = {}) {
      const action = ensureAction(name);
      if (!action) return null;
      const clip = clips[name];
      const isLoop = loop == null ? (!clip.userData || clip.userData.loop !== false) : !!loop;
      if (currentName === name && !restart) {
        action.timeScale = timeScale;
        if (onFinished) finishedCb.set(action, onFinished);
        return action;
      }
      restoreBones();
      const prev = currentName && currentName !== name ? actions[currentName] : null;
      if (prev) finishedCb.delete(prev);
      action.reset();
      action.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
      action.clampWhenFinished = clampWhenFinished == null ? !isLoop : !!clampWhenFinished;
      action.timeScale = timeScale;
      action.enabled = true;
      action.setEffectiveWeight(1);
      action.play();
      if (prev && fade > 0) prev.crossFadeTo(action, fade, false);
      else if (prev) prev.stop();
      if (fade > 0 && !prev) action.fadeIn(fade);
      if (onFinished) finishedCb.set(action, onFinished); else finishedCb.delete(action);
      currentName = name;
      return action;
    },

    /** playClip 과 같되 기본으로 0.3s 크로스페이드 */
    crossFadeTo(name, opts2 = {}) {
      return rig.playClip(name, { fade: 0.3, ...opts2 });
    },

    /** 결정적 정지 자세: 클립을 time(초) 위치에 고정해 스크럽한다 (검수 스크린샷용) */
    setPose(name, time) {
      const action = ensureAction(name);
      if (!action) throw new Error("rig.js: unknown clip " + name);
      const clip = clips[name];
      restoreBones();
      mixer.stopAllAction();
      finishedCb.clear();
      resetRest();
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.setEffectiveWeight(1);
      action.enabled = true;
      action.play();
      // LoopRepeat 클립은 끝을 넘지 않도록 감는다
      let t = time;
      if (clip.userData.loop) t = ((t % clip.duration) + clip.duration) % clip.duration;
      else t = Math.max(0, Math.min(clip.duration, t));
      mixer.setTime(t);
      currentName = name;
      applyPoseOffsets(name);
      model.group.updateMatrixWorld(true);
      return t;
    },

    /** 정지 자세(rest)로 되돌림 */
    rest() {
      restoreBones();
      mixer.stopAllAction();
      finishedCb.clear();
      resetRest();
      currentName = null;
      model.group.updateMatrixWorld(true);
    },

    update(dt) {
      restoreBones();
      mixer.update(dt);
      applyPoseOffsets(currentName);
    },
  };
  return rig;
}

/** 보정 정의 → out 쿼터니언. { axis, angle } | [x,y,z,w], k = 부분 강도(0..1) */
function offsetQuat(out, ax, def, k = 1) {
  if (Array.isArray(def)) return out.set(def[0], def[1], def[2], def[3]);
  return out.setFromAxisAngle(ax.set(def.axis[0], def.axis[1], def.axis[2]).normalize(), def.angle * k);
}

// ============================================================
//  방장 스님 fist_horse_twin 동적 보정
//  공용 클립 fist_horse_twin 은 양손목을 곧게 편 중립으로 두므로(주인공·일반 NPC 쌍권이 팔뚝과
//  일직선으로 자연스럽게 뻗는다), 방장 스님 rest 체형(굽은 팔 ~90°·석장) 때문에만 필요한
//  보정을 이 리그별 콜백에서 프레임마다 계산한다.
// ============================================================
const STRIKE_ABBOT_ELBOW = { axis: [-0.565, 0.299, 0.769], angle: -1.5 };
// 오른팔 팔꿈치 펴기 강도 0→1→0: idle 과의 이음새(0s·2.2s)에서 튀지 않게, 지르는 구간(0.45–1.75s)은 1
const STRIKE_ABBOT_ELBOW_ENV = [[0, 0], [0.42, 1], [1.78, 1], [2.2, 0]];
// 석장(+Y)의 모델 루트 기준 X 기울기 목표(rad, + = 석장 끝이 앞 +Z 로 기움):
// 기마세 9° 앞("석장 끝이 얼굴 앞을 지나지 않고 머리 위")
const STRIKE_ABBOT_STAFF_TILT = [[0, 0], [0.45, 0.16], [0.80, 0.16], [1.05, 0.18], [1.20, 0.16], [1.57, -0.20], [1.72, -0.20], [2.05, 0], [2.2, 0]];

/** animations.mjs easeKeys 와 같은 구간별 smoothstep 보간 */
function offsetEaseKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, va] = keys[i], [b, vb] = keys[i + 1];
    if (t <= b) { const u = (t - a) / (b - a); return va + (vb - va) * u * u * (3 - 2 * u); }
  }
  return keys[keys.length - 1][1];
}

let _offQ = null, _offQ2 = null, _offV = null, _offUp = null;
/**
 * @param {object} bones createRig 의 bones 맵 (짧은 본 이름 → THREE.Bone)
 * @param {{ rig: object, action: object|null, clip: object|null, time: number }} ctx
 *   1) RightForeArm: rest ~90° 굽은 오른팔 팔꿈치를 경첩축 둘레로 펴서 주인공(곧은 팔)과 같은
 *      직권 궤도로 주먹이 나가게 한다 — 0→1→0 으로 부드럽게 블렌드.
 *   2) LeftHand: 석장은 왼손에 rigid(rest 축 +Y)라, 클립이 구동한 LeftForeArm 의 모델 루트 기준
 *      회전을 읽어 석장이 목표 방향(위 + 약간의 앞/뒤 기울기)을 향하도록 왼손목 로컬 회전을 푼다.
 *      → 석장 머리가 머리/얼굴을 가로지르지 않고 늘 위로 서며, 왼손목 꺾임은 이 리그에만 적용된다.
 */
export function abbotStrikeOffsets(bones, { rig, action, time }) {
  if (!_offQ) {
    _offQ = new THREE.Quaternion(); _offQ2 = new THREE.Quaternion();
    _offV = new THREE.Vector3(); _offUp = new THREE.Vector3(0, 1, 0);
  }
  const t = time != null ? time : (action ? action.time : 0);
  // 1) 오른팔 팔꿈치 펴기 (0→1→0)
  const elbow = bones.RightForeArm;
  if (elbow) {
    const k = offsetEaseKeys(STRIKE_ABBOT_ELBOW_ENV, t);
    if (k > 1e-4) elbow.quaternion.multiply(offsetQuat(_offQ, _offV, STRIKE_ABBOT_ELBOW, k));
  }
  // 2) 석장 세우기: LeftForeArm 의 모델 루트 좌표계 회전 (rest 회전 identity → 부모 사슬 로컬 회전의 곱)
  const hand = bones.LeftHand, fore = bones.LeftForeArm;
  if (hand && fore) {
    _offQ.identity();
    for (let b = fore; b && b !== rig.group; b = b.parent) _offQ.premultiply(b.quaternion);
    // 목표 석장 방향(루트 좌표계) = qX(tilt)·up = (0, cos tilt, sin tilt)
    const tilt = offsetEaseKeys(STRIKE_ABBOT_STAFF_TILT, t);
    _offV.set(0, Math.cos(tilt), Math.sin(tilt));
    // 손 로컬 프레임에서의 목표 방향 = rootQ(fore)⁻¹ · target
    _offV.applyQuaternion(_offQ2.copy(_offQ).invert()).normalize();
    // 손 로컬 +Y(석장)를 그 방향으로 보내는 최소 회전 → 손목 비틀림 최소
    hand.quaternion.setFromUnitVectors(_offUp, _offV);
  }
}

/**
 * 방장 스님 전용 포즈 보정 (리그별 poseOffsets — 공용 클립 shared_anims.gltf 는 손목까지 곧은
 * 모든 체형 공통 자세 그대로 두고, 이 리그의 rest 체형 때문에만 필요한 보정을 여기에 둔다).
 *   · test_raise_arms (구 raise_arms):
 *       - rest 에서 굽어 있는 양팔(팔꿈치 ~90°)을 경첩축(rest 위팔×아래팔) 둘레로 펴서
 *         양팔을 자연스러운 V 자로 높이 올린다.
 *       - 석장을 쥔 왼손(+X)은 손목을 돌려 석장이 머리/얼굴을 가로지르지 않고 몸 옆에서 수직으로 솟게 한다.
 *   · fist_horse_twin (구 baeboshin): 동적 콜백 abbotStrikeOffsets — 오른팔 굽힘 펴기(0→1→0 블렌드) + 왼손목 석장 세우기.
 */
export const ABBOT_POSE_OFFSETS = {
  test_raise_arms: {
    LeftForeArm: { axis: [-0.850, -0.154, 0.504], angle: -1.5 },
    RightForeArm: { axis: [-0.565, 0.299, 0.769], angle: -1.5 },
    LeftHand: { axis: [0, 0, 1], angle: -1.0 },
  },
  fist_horse_twin: abbotStrikeOffsets,
};

/** 편의: 모델 URL + 클립 URL → 리그 생성 (클립은 URL 별로 캐시) */
export async function loadRig(modelUrl, clipsUrl, opts = {}) {
  const [model, clipsBundle] = await Promise.all([loadSkinnedModel(modelUrl, opts), loadSharedClips(clipsUrl)]);
  const rig = createRig(model, clipsBundle, opts);
  rig.clipsBundle = clipsBundle;
  if (opts.parent) opts.parent.add(rig.group);
  return rig;
}

// ============================================================
//  방장 스님 스키닝 아바타 — hero_abbot_skinned.gltf + AnimationMixer
//  characters.js 의 makeNpc 가 쓰는 person 모양 그대로 만든다.
//    · 성공: 공용 24본 리그(ABBOT_POSE_OFFSETS: test_raise_arms·fist_horse_twin 보정) + idle/walk/원샷 클립
//    · 실패: 예전 피벗 모델(hero_abbot.gltf) → 그것도 실패하면 opts.onFail(일반 승려 폴백)
// ============================================================
export const ABBOT_SKINNED_URL = new URL("../../assets/models/hero_abbot_skinned.gltf", import.meta.url).href;
const _clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createAbbotAvatar(parent, opts = {}) {
  const g = new THREE.Group();
  g.name = "hero_abbot";
  g.userData.person = true;
  if (parent) parent.add(g);
  const person = {
    group: g, style: "monk", isHero: true, hero: true,
    armL: new THREE.Object3D(), armR: new THREE.Object3D(), // sim.js 가 공격 시 rotation 만 건드림 — 무해
    legL: null, legR: null, foreL: null, foreR: null, shinL: null, shinR: null,
    upper: null, skirtF: null, skirtB: null, skirt: null, root: null, staffHeld: true,
    anim: { phase: 0, speed: 0, prevX: null, prevZ: null, blend: 0 },
    rig: null, mixerReady: false, heroState: null,
  };
  let rig = null, baseReady = false, actionClip = null;

  /** 원샷·루프 클립(예: bow·fist_horse_twin·walk)을 재생한다. 원샷은 끝나면 idle/walk 로 돌아간다. */
  person.playClip = (name, o = {}) => {
    if (!baseReady || !rig) return null;
    if (name === "idle") { actionClip = null; return rig.playClip(name, o); }
    const action = rig.playClip(name, {
      fade: o.fade ?? 0.25, loop: o.loop, timeScale: o.timeScale ?? 1,
      clampWhenFinished: o.clampWhenFinished,
      onFinished: (e) => { if (actionClip === name) actionClip = null; if (o.onFinished) o.onFinished(e); },
    });
    if (action) actionClip = name;
    return action;
  };

  person.heroAnimate = (dt, o = {}) => {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const a = person.anim;
    if (a.prevX != null && dt > 0) {
      const d = Math.hypot(g.position.x - a.prevX, g.position.z - a.prevZ);
      a.speed += ((d > 4 ? 0 : d / dt) - a.speed) * Math.min(1, dt * 6);
    }
    a.prevX = g.position.x; a.prevZ = g.position.z;
    if (!baseReady || !rig) return;
    if (actionClip && rig.current !== actionClip) actionClip = null;
    if (!actionClip) {
      const moving = a.speed > 0.18 && !o.downed && !o.dead;
      if (moving) {
        const rate = _clamp(a.speed / 1.2, 0.6, 1.9);
        if (rig.current !== "walk") rig.playClip("walk", { fade: 0.25, loop: true, timeScale: rate });
        if (rig.actions.walk) rig.actions.walk.timeScale = rate;
      } else if (rig.current !== "idle") {
        rig.playClip("idle", { fade: 0.3, loop: true });
      }
    }
    rig.update(dt);
  };

  function fallbackToLegacy() {
    const legacy = createHeroAbbot(parent, {
      group: g,
      onFail: (p2, g2) => { if (opts.onFail) opts.onFail(person, g2); },
    });
    Object.assign(person, legacy, { group: g, isHero: true, hero: true, rig: null, mixerReady: false });
    return legacy.heroReady;
  }

  person.heroReady = (async () => {
    let model, clipsBundle;
    try {
      [model, clipsBundle] = await Promise.all([
        loadSkinnedModel(ABBOT_SKINNED_URL, { materialFor: (name) => heroAbbotMaterials()[name] || null }),
        loadClipPack(CORE_CLIP_PACK),
      ]);
      if (!clipsBundle) throw new Error("core 클립 팩 없음");
    } catch (err) {
      console.warn("[abbot] 스키닝 리그 로드 실패 — 예전 모델로 내려갑니다:", err.message);
      return fallbackToLegacy();
    }
    if (!g.parent) return false; // 이미 거점을 떠난 그룹
    rig = createRig(model, clipsBundle, { poseOffsets: ABBOT_POSE_OFFSETS });
    applyHeroAbbotMaterials(rig);
    g.add(rig.group);
    person.rig = rig;
    baseReady = true;
    person.mixerReady = true;
    rig.playClip("idle", { fade: 0, loop: true });
    if (typeof window !== "undefined") {
      window.__abbotRig = rig; // 검수·테스트용 (콘솔에서 rig.current 확인)
      window.__testAbbotClip = (name, o) => person.playClip(name, o);
    }
    if (opts.onReady) opts.onReady(person);
    return true;
  })();
  return person;
}

/** 방장 스님 절차 PBR 재질(hero-abbot.js 와 동일)로 스키닝 메시를 칠한다 */
export function applyHeroAbbotMaterials(rig) {
  const mats = heroAbbotMaterials();
  for (const mesh of rig.meshes) {
    const name = mesh.material && mesh.material.name;
    if (mats[name]) mesh.material = mats[name];
  }
  return rig;
}

/** 일반 캐릭터(character_skinned)의 재질을 게임 characters.js 의 tint 와 같은 색으로 입힌다 (재질 이름별 1개 공유) */
export function tintCharacter(rig, tint) {
  if (!rig._tintMats) {
    rig._tintMats = {};
    for (const mesh of rig.meshes) {
      const base = mesh.material, name = base && base.name;
      if (!name) continue;
      if (!rig._tintMats[name]) {
        const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: base.roughness ?? 0.85, metalness: base.metalness ?? 0, vertexColors: true, side: THREE.DoubleSide });
        m.name = name;
        rig._tintMats[name] = m;
      }
      mesh.material = rig._tintMats[name];
    }
  }
  for (const [name, m] of Object.entries(rig._tintMats)) if (tint && tint[name] != null) m.color.setHex(tint[name]);
  return rig;
}
