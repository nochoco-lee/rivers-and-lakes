// npc-v2.js — 일반 NPC 원형 모델 v3(npc_base_skinned.gltf 남성 · npc_female_skinned.gltf 여성) 실게임 런타임 (전 29거점)
//
//   · 대상: NPC_V2_HUBS 에 포함된 거점(전 29거점)의 일반 NPC. 전용 모델(방장 스님 hero_abbot,
//     주인공 hero-player, 무당·화산 장문인 hero-wudang/hero-huashan)은 절대 건드리지 않는다.
//   · 모델: 공용 24본 스켈레톤 · 9재질 슬롯(skin, eye, hair, robe, robeDark, inner, sash, trousers, boot).
//     남성 v3 5,464 tris · 294.7KB / 여성 v3 5,108 tris · 284.2KB — 둘 다 1회만 읽고(loadTemplate,
//     29거점 공용 원형 2개), NPC마다 본·스켈레톤·SkinnedMesh 인스턴스만 복제한다.
//     gender === "f"(아미 비구니 민머리 포함)는 여성 모델, 그 밖에는 남성 모델을 인스턴스화한다.
//     머리 토글 노드: 남성 hair_topknot/hair_loose/hair_bun · 여성 hair_bun/hair_loose(+ 메시 없는 hair_nun = 민머리).
//     프로필이 늦게 도착해 성별이 뒤집히면(refreshNpcV2Profile) 리그를 새 성별 모델로 다시 조립한다.
//   · 재질: 옷 색은 NPC DNA 팔레트별 공유 재질(sharedMat). 'boot' 슬롯은 흰색 × 정점색 그대로 무광
//     (roughness 0.92, metalness 0, envMap 없음, hero rim 없음, emissive 없음) — hero-materials.js 는 건드리지 않는다.
//   · 얼굴: hero-face.js paintFace 를 256×256 캔버스에 그리는 LRU 24슬롯 풀(npc-face-pool.js)에서
//     ≤14m 장착 / >18m 반환(프레임당 2장 굽기). 14m 밖은 기본 피부 재질(무텍스처)로 저비용 폴백.
//   · 애니메이션: 공용 shared_anims.gltf(idle·walk·fist_horse_twin)를 AnimationMixer 로 구동(rig.js createRig).
//     매화장 사범 청운의 도약·수련승 무경의 미끄러짐은 mastery-runtime 이 붙인 person.plumPhase 로 자세를 얹는다.
//   · 텍스처 복구: 얼굴 슬롯 캔버스·눈 텍스처가 모바일 백그라운드 복귀로 비면 새 <canvas> 로 다시 그린다.
import { loadSkinnedModel, createRig, loadClipPack, CORE_CLIP_PACK } from "./rig.js";
import { canvasTexture } from "./hero-mesh.js";
import { paintEye } from "./hero-face.js";
import { npcDna, dnaSummary } from "./npc-dna.js";
import { createNpcFacePool, faceLodAction, NPC_FACE_POOL_MAX, NPC_FACE_NEAR, NPC_FACE_FAR, NPC_FACE_BAKE_PER_FRAME } from "./npc-face-pool.js";
import { isCanvasBlank } from "./textures.js";
import { camera } from "./scene.js";
import { S } from "./state.js";
import { modelForGender, hairSlotFor } from "./npc-v2-router.js";
import { walkGaitForSpeed, applyWalkGait } from "./walk-gait.js";

/** 새 NPC v2 모델을 쓰는 거점 (전 29거점 100% — 구 character_skinned 일반 NPC 없음. HERO_NPCS·shaolin_abbot·story_* 는 그대로) */
export const NPC_V2_HUBS = new Set([
  "shaolin", "wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang",
  "hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village",
  "magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market",
]);
export const NPC_BASE_URL = new URL("../../assets/models/npc_base_skinned.gltf", import.meta.url).href;
export const NPC_FEMALE_URL = new URL("../../assets/models/npc_female_skinned.gltf", import.meta.url).href;

/**
 * 3축 체격(sx·sy·sz) 적용 + Head 본 역보정.
 *   루트 g.scale = (height*buildX, height, height*buildZ) — 발바닥 y=0 기준 유지, 키(height)는 그대로.
 *   Head 본(자식 머리·눈 포함)만 (1/buildX, 1, 1/buildZ) 로 역보정해 덩치를 키워도 얼굴이 옆으로 퍼지거나
 *   뚱뚱해지지 않는다. 공용 클립(shared_anims.gltf)은 rotation·translation 트랙만 있고 scale 트랙이 0개라
 *   AnimationMixer 가 bone.scale 을 덮어쓰지 않는다(트랙 없음 → PropertyMixer 가 건드리지 않음).
 */
function applyBuild3Axis(g, rig, dna) {
  g.scale.set(dna.height * dna.buildX, dna.height, dna.height * dna.buildZ);
  const head = rig && rig.bones ? rig.bones.Head : null;
  if (head) head.scale.set(Math.round((1 / dna.buildX) * 1000) / 1000, 1, Math.round((1 / dna.buildZ) * 1000) / 1000);
  return head ? [head.scale.x, head.scale.y, head.scale.z] : null;
}

// ---------- 템플릿 (남·여 원형 2개를 한 번만 fetch·파싱 — 29거점 공용) ----------
let _tpl = null, _tplPromise = null;
function loadTemplate() {
  if (_tpl) return Promise.resolve(_tpl);
  if (!_tplPromise) {
    _tplPromise = Promise.all([
      loadSkinnedModel(NPC_BASE_URL),
      // 여성 원형 모델을 못 받으면 남성 모델로 안전 폴백(전체 NPC 로딩은 계속된다)
      loadSkinnedModel(NPC_FEMALE_URL).catch((err) => { console.warn("[npc-v2] 여성 원형 모델을 불러오지 못해 남성 모델로 대체합니다:", err.message); return null; }),
      loadClipPack(CORE_CLIP_PACK),
    ])
      .then(([male, female, clips]) => { _tpl = { male, female: female || null, clips }; return _tpl; })
      .catch((err) => { _tplPromise = null; throw err; });
  }
  return _tplPromise;
}

/** 템플릿의 공유 지오메트리를 그대로 쓰고, 본·스켈레톤·SkinnedMesh 만 NPC별로 복제한다. */
function instantiateModel(t) {
  const boneMap = new Map();
  for (const b of t.bones) {
    const nb = new THREE.Bone();
    nb.name = b.name;
    nb.userData.gltfName = b.userData.gltfName;
    nb.userData.rest = b.userData.rest ? b.userData.rest.slice() : null;
    nb.position.copy(b.position); nb.quaternion.copy(b.quaternion); nb.scale.copy(b.scale);
    boneMap.set(b, nb);
  }
  for (const b of t.bones) {
    const nb = boneMap.get(b);
    if (b.parent && boneMap.has(b.parent)) boneMap.get(b.parent).add(nb);
  }
  const rootBone = t.bones.find((b) => !boneMap.has(b.parent)) || t.bones[0];
  const bones = t.bones.map((b) => boneMap.get(b));
  const skeleton = new THREE.Skeleton(bones, t.skeleton.boneInverses); // inverseBind 는 템플릿과 공유(읽기 전용)
  skeleton.name = t.skeleton.name;
  const group = new THREE.Group();
  group.name = "npc_base";
  group.add(boneMap.get(rootBone));
  const meshes = [];
  for (const src of t.meshes) {
    const mesh = new THREE.SkinnedMesh(src.geometry, src.material); // 지오메트리 공유
    mesh.name = src.name;
    mesh.userData = { ...src.userData };
    mesh.userData.baseCastShadow = !!src.castShadow; // LOD 가 castShadow 를 켜고 끌 때 되돌릴 템플릿 원본값
    mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    meshes.push(mesh);
  }
  return { group, skeleton, bones, meshes, materialDefs: t.materialDefs };
}

// ---------- 공유 재질 ----------
const sharedMats = new Map();
function linearHex(hex, target) {
  target.setHex(hex);
  if (THREE.ColorManagement?.legacyMode !== false) target.convertSRGBToLinear(); // makeMaterials 와 같은 색 관리 규약
  return target;
}
function standardMat(name, hex, roughness, emissive = 0.08) {
  const key = `${name}|${hex}|${roughness}|${emissive}`;
  const hit = sharedMats.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, side: THREE.DoubleSide, color: 0xffffff });
  linearHex(hex, m.color);
  if (emissive > 0) { m.emissive.copy(m.color); m.emissiveIntensity = emissive; } // 게임 조명에서 옷이 너무 어둡지 않게 살짝
  m.name = name; m.userData.sharedMat = true;
  sharedMats.set(key, m);
  return m;
}
let _bootMat = null, _eyeMat = null, _eyeTex = null, _defaultSkinMat = null;
/** boot: 흰색 × 정점색(linear albedo 구움) 그대로 무광 — envMap·rim·emissive 없음 */
function getBootMat() {
  if (!_bootMat) {
    _bootMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    _bootMat.name = "boot"; _bootMat.userData.sharedMat = true;
  }
  return _bootMat;
}
function getEyeTex() {
  if (!_eyeTex) _eyeTex = canvasTexture(256, 128, (ctx, W, H) => paintEye(ctx, W, H)); // repaintCanvas 훅 포함
  return _eyeTex;
}
function getEyeMat() {
  if (!_eyeMat) {
    const tex = getEyeTex();
    _eyeMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.08,
      color: 0xffffff, vertexColors: true, roughness: 0.16, metalness: 0, side: THREE.DoubleSide });
    _eyeMat.name = "eye"; _eyeMat.userData.sharedMat = true;
  }
  return _eyeMat;
}
/** 14m 밖 원거리 폴백: 얼굴 텍스처 없이 따뜻한 피부색 × 정점색(저비용) */
function getDefaultSkinMat() {
  if (!_defaultSkinMat) {
    _defaultSkinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
    linearHex(0xc58c69, _defaultSkinMat.color);
    _defaultSkinMat.emissive.copy(_defaultSkinMat.color); _defaultSkinMat.emissiveIntensity = 0.08;
    _defaultSkinMat.name = "skin_default"; _defaultSkinMat.userData.sharedMat = true;
  }
  return _defaultSkinMat;
}
const paletteCache = new Map();
function materialsForDna(dna) {
  let clothes = paletteCache.get(dna.paletteKey);
  if (!clothes) {
    const p = dna.palette;
    clothes = {
      robe: standardMat("robe", p.robe, 0.84), robeDark: standardMat("robeDark", p.robeDark, 0.84),
      inner: standardMat("inner", p.inner, 0.9), sash: standardMat("sash", p.sash, 0.66), trousers: standardMat("trousers", p.trousers, 0.84),
    };
    paletteCache.set(dna.paletteKey, clothes);
  }
  const hair = standardMat("hair", dna.hairColor, 0.5, 0.05);
  return { ...clothes, hair, boot: getBootMat(), eye: getEyeMat(), skin: getDefaultSkinMat() };
}

// ---------- 얼굴 풀 · 거리 LOD ----------
let _pool = null;
function pool() { return _pool || (_pool = createNpcFacePool()); }
const v2Npcs = new Set();
const faceWaiters = new Map(); // faceKey -> person

function applyFace(person, slot) {
  const v2 = person.npcV2;
  if (v2.faceAssigned) return;
  for (const m of v2.skinMeshes) m.material = slot.material;
  v2.faceAssigned = true;
}
function detachFace(person) {
  const v2 = person.npcV2;
  for (const m of v2.skinMeshes) m.material = v2.defaultSkinMat;
  v2.faceAssigned = false;
  if (v2.slotKey) faceWaiters.delete(v2.slotKey);
  v2.slotKey = null;
}
function releaseFace(person) {
  const key = person.npcV2.slotKey;
  if (key && _pool) _pool.release(key);
  detachFace(person);
}

/**
 * 매 프레임(main.frame → syncMeshes 뒤): v2 NPC 거리 히스테리시스로 얼굴 슬롯을 장착/반환하고
 * 프레임당 최대 2장만 굽는다(pump). 14m 밖은 기본 얼굴 재질.
 */
export function updateNpcV2Faces() {
  if (!v2Npcs.size) return;
  if (!_pool) pool();
  const ref = S.player && S.player.pos ? S.player.pos : camera.position;
  for (const person of v2Npcs) {
    const v2 = person.npcV2;
    if (!v2.ready) continue;
    if (v2.slotKey) { // LRU 로 슬롯을 빼앗겼거나 풀에서 사라졌으면 기본 얼굴로 복귀
      const s = _pool.get(v2.slotKey);
      if (!s || s.key !== v2.slotKey) detachFace(person);
    }
    const g = person.group;
    if (!g.visible) { if (v2.slotKey) releaseFace(person); continue; }
    const dc = g.position.distanceTo(camera.position), dp = g.position.distanceTo(ref);
    const dist = Math.min(dc, dp);
    v2.dist = dist;
    const act = faceLodAction(dist, !!v2.slotKey);
    if (act === "attach") {
      const slot = _pool.acquire(v2.faceKey, v2.dna);
      v2.slotKey = v2.faceKey; faceWaiters.set(v2.faceKey, person);
      if (slot.ready && slot.key === v2.faceKey) applyFace(person, slot); // 히트: 즉시 장착
    } else if (act === "release") releaseFace(person);
    else if (v2.slotKey) _pool.touch(v2.slotKey);
  }
  const baked = _pool.pump(NPC_FACE_BAKE_PER_FRAME);
  for (const slot of baked) {
    const person = faceWaiters.get(slot.key);
    if (person && person.npcV2.slotKey === slot.key) applyFace(person, slot);
  }
}

/**
 * 텍스처 복구(모바일 백그라운드 복귀): 얼굴 슬롯 캔버스·눈 텍스처가 비었으면 새 <canvas> 로 다시 그린다.
 * refreshRenderState(force=false 경로 포함)와 scheduleResumeRecheck 에서 호출.
 */
export function recoverNpcV2Textures({ force = false } = {}) {
  const out = { faceChecked: 0, faceEvicted: [], faceRepainted: [], faceTexturesUpdated: 0, eyeRepainted: false };
  if (_pool) {
    const r = _pool.recover();
    out.faceChecked = r.checked; out.faceEvicted = r.evicted; out.faceRepainted = r.repainted; out.faceTexturesUpdated = r.texturesUpdated;
    if (force) for (const s of _pool.slots) if (s.key && s.texture) s.texture.needsUpdate = true;
  }
  if (_eyeTex && _eyeTex.image && typeof _eyeTex.image.getContext === "function") {
    if (force || isCanvasBlank(_eyeTex.image)) {
      if (_eyeTex.userData && typeof _eyeTex.userData.repaintCanvas === "function") { _eyeTex.userData.repaintCanvas(); out.eyeRepainted = true; }
    }
  }
  return out;
}

/** 검수 훅용: 활성 얼굴 캔버스의 2D 백킹 스토어를 비워 eviction 을 재현한다. */
export function evictNpcFaceCanvases() {
  return _pool ? _pool.evictCanvases() : [];
}

/** 거점 언로드: v2 등록·얼굴 풀 슬롯 텍스처/재질을 안전 dispose. */
export function disposeNpcV2Hub() {
  for (const person of v2Npcs) {
    const v2 = person.npcV2;
    if (v2) { v2.ready = false; v2.slotKey = null; v2.faceAssigned = false; }
  }
  v2Npcs.clear(); faceWaiters.clear();
  const disposed = _pool ? _pool.dispose() : 0;
  return { disposed };
}

/** ?test=1 검수 훅(window.__testNpcPool): 풀 통계·NPC별 DNA 요약 */
export function npcV2TestSummary(opts = {}) {
  const stats = _pool ? _pool.stats() : { active: 0, max: NPC_FACE_POOL_MAX, hits: 0, misses: 0, paints: 0, evictions: 0, pending: 0, slots: 0, bytes: 0, maxBytes: NPC_FACE_POOL_MAX * 351277, lru: [] };
  const npcs = []; let monks = 0, lays = 0, males = 0, females = 0, faceEquipped = 0; const hairCounts = {};
  for (const person of v2Npcs) {
    const v2 = person.npcV2; if (!v2 || !v2.ready) continue;
    const d = v2.dna;
    if (d.monk) monks++; else lays++;
    if (v2.modelKind === "female") females++; else males++;
    hairCounts[d.hair] = (hairCounts[d.hair] || 0) + 1;
    if (v2.faceAssigned) faceEquipped++;
    const head = v2.rig && v2.rig.bones ? v2.rig.bones.Head : null;
    npcs.push({ id: v2.id, name: d.name, monk: d.monk, gender: d.gender, model: v2.modelKind || "male", browArch: d.browArch || 0,
      hair: d.hair, hairColor: dnaSummary(d).hairColor, height: d.height,
      build: d.build, buildX: d.buildX, buildZ: d.buildZ, bulk: d.bulk, skin: d.skin, palette: d.paletteKey, age: d.age,
      headScale: head ? [Math.round(head.scale.x * 1000) / 1000, Math.round(head.scale.y * 1000) / 1000, Math.round(head.scale.z * 1000) / 1000] : null,
      x: Math.round(person.group.position.x * 10) / 10, y: Math.round(person.group.position.y * 10) / 10, z: Math.round(person.group.position.z * 10) / 10,
      dist: v2.dist != null ? Math.round(v2.dist * 10) / 10 : null,
      face: v2.faceAssigned ? "slot" : (v2.slotKey ? "pending" : "default") });
  }
  npcs.sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999));
  const limit = Number.isFinite(opts.limit) ? opts.limit : 14;
  return {
    hub: S.locationId, v2Count: v2Npcs.size, monks, lays, males, females,
    femaleModelCount: females, femaleTemplate: !!(_tpl && _tpl.female), hairCounts, faceEquipped,
    active: stats.active, max: stats.max, near: NPC_FACE_NEAR, far: NPC_FACE_FAR, bakePerFrame: NPC_FACE_BAKE_PER_FRAME,
    hits: stats.hits, misses: stats.misses, paints: stats.paints, evictions: stats.evictions, pending: stats.pending,
    slots: stats.slots, bytes: stats.bytes, maxBytes: stats.maxBytes, lru: stats.lru.slice(0, 8),
    npcs: npcs.slice(0, limit),
  };
}

// ---------- NPC 아바타 (characters.js makeNpc 가 부른다) ----------
const _euler = new THREE.Euler();
function addBone(bones, name, x, y, z) {
  const b = bones[name]; if (!b) return;
  _euler.setFromQuaternion(b.quaternion, "XYZ");
  _euler.x += x; _euler.y += y; _euler.z += z;
  b.quaternion.setFromEuler(_euler);
}

/**
 * 일반 NPC v2 아바타. createAbbotAvatar 와 같은 person 모양(그룹·armL/armR 프록시·anim·heroAnimate)을 만든다.
 * opts = { id, profile, role, job, roleTitle, faceKey, onFail(person, g), onReady(person) }
 */
export function createNpcV2Avatar(parent, opts = {}) {
  const g = new THREE.Group();
  g.name = "npc_v2_" + (opts.id || "npc");
  g.userData.person = true;
  if (parent) parent.add(g);
  const dnaOpts = { profile: opts.profile || null, id: opts.id, name: opts.name, role: opts.role, job: opts.job, roleTitle: opts.roleTitle, zone: opts.zone || null, hub: opts.hub || null };
  let dna = npcDna(dnaOpts); // 늦게 도착한 프로필(refreshNpcV2Profile)이 바꿀 수 있다 — 재조립·Head 역보정이 최신 DNA 를 읽는다
  const person = {
    group: g, style: dna.monk ? "monk" : (dna.gender === "f" ? "female" : "commoner"), isHero: false, hero: false,
    armL: new THREE.Object3D(), armR: new THREE.Object3D(), // sim.js 가 공격 시 rotation.x 만 건드린다 — 무해한 프록시
    legL: null, legR: null, foreL: null, foreR: null, shinL: null, shinR: null,
    upper: null, skirtF: null, skirtB: null, skirt: null, root: null, staffHeld: false,
    anim: { phase: 0, speed: 0, prevX: null, prevZ: null, blend: 0 },
    rig: null, mixerReady: false, heroState: null, dna, plumPhase: null,
    npcV2: { id: opts.id || dna.id, dna, dnaOpts, ready: false, rig: null, meshes: [], skinMeshes: [], slotMats: [],
      modelKind: null, // "male" | "female" — 실제로 인스턴스화된 원형 모델
      faceKey: opts.faceKey || opts.id || dna.id, slotKey: null, defaultSkinMat: null, faceAssigned: false, dist: null, headScale: null },
  };
  // 3축 체격 — 원점 y=0 이 발바닥이라 그룹 원점(지면) 기준 스케일로 떠 있거나 파묻히지 않는다 (Head 역보정은 리그 생성 뒤)
  g.scale.set(dna.height * dna.buildX, dna.height, dna.height * dna.buildZ);

  let rig = null, baseReady = false, swingOn = false;

  /** 공용 클립을 직접 재생(검수·연출용) */
  person.playClip = (name, o = {}) => (baseReady && rig ? rig.playClip(name, o) : null);

  person.heroAnimate = (dt, o = {}) => {
    // LOD 애니메이션 스트라이드(main.js)가 건너뛴 프레임의 dt 를 모아서 넘기므로 상한을 0.25s 로 둔다
    // (36~60m 6프레임 = 60fps 0.1s, 30fps 0.2s — 상한 0.1s 였다면 저프레임에서 슬로모션이 생긴다).
    dt = Math.min(Math.max(dt || 0, 0), 0.25);
    const a = person.anim;
    if (a.prevX != null && dt > 0) {
      const d = Math.hypot(g.position.x - a.prevX, g.position.z - a.prevZ);
      const target = d > 9 || d > 14 * dt ? 0 : d / dt; // 텔레포트·프레임 끊김 무시
      a.speed += (target - a.speed) * Math.min(1, dt * 6);
    }
    a.prevX = g.position.x; a.prevZ = g.position.z;
    if (!baseReady || !rig) return;
    const phase = person.plumPhase || null;
    const down = !!(o.downed || o.dead);
    // 1) 공격(휘두름·목인 강타): 공용 권법 클립 fist_horse_twin(기마세 직권→활보 쌍권, 구 baeboshin)을 짧게 빠르게
    if (o.swinging && !down) {
      if (!swingOn) {
        swingOn = true;
        const act = rig.playClip("fist_horse_twin", { fade: 0.06, loop: false, timeScale: 3.4, clampWhenFinished: false, restart: true,
          onFinished: () => { swingOn = false; } });
        if (!act) swingOn = false;
      }
    } else if (swingOn && !o.swinging) swingOn = false;
    if (!swingOn) {
      const hop = phase === "hop" || phase === "slip";
      const moving = !down && (a.speed > 0.22 || hop);
      if (moving) {
        // 주인공과 같은 속도 적응 보폭 (walk-gait.js) — 도망·추격처럼 빠를 때 발 미끄러짐 방지
        const gait = walkGaitForSpeed(a.speed);
        person._walkStrideScale = phase === "hop" ? 1 : gait.strideScale;
        const rate = phase === "hop" ? 1.7 : gait.rate;
        if (rig.current !== "walk") rig.playClip("walk", { fade: 0.22, loop: true, timeScale: rate });
        if (rig.actions.walk) rig.actions.walk.timeScale = rate;
      } else if (rig.current !== "idle") rig.playClip("idle", { fade: 0.3, loop: true });
    }
    rig.update(dt);
    // 2) 매화장 실연 자세 — 클립 위에 덧입힌다
    if (phase === "hop") { // 청운: 경공 도약(한 다리 접고 한 다리 뻗고 팔을 벌린다)
      addBone(rig.bones, "LeftUpLeg", -0.6, 0, 0.12); addBone(rig.bones, "RightUpLeg", 0.5, 0, -0.12);
      addBone(rig.bones, "LeftLeg", 0.9, 0, 0); addBone(rig.bones, "RightLeg", 0.3, 0, 0);
      addBone(rig.bones, "LeftArm", 0, 0, -0.8); addBone(rig.bones, "RightArm", 0, 0, 0.8);
      addBone(rig.bones, "Spine", 0.16, 0, 0);
    } else if (phase === "slip") { // 무경: 기둥에서 미끄러짐(팔을 허우적)
      addBone(rig.bones, "LeftArm", -1.9, 0, -0.5); addBone(rig.bones, "RightArm", -1.7, 0, 0.5);
      addBone(rig.bones, "Spine", -0.22, 0, 0);
      addBone(rig.bones, "LeftUpLeg", -0.45, 0, 0.15); addBone(rig.bones, "RightUpLeg", 0.35, 0, -0.1);
    }
  };

  /**
   * 지금 dna 의 성별에 맞는 원형 모델(남성 npc_base_skinned / 여성 npc_female_skinned)로 리그를 조립해 g 에 붙인다.
   * 처음 조립(heroReady)과, 늦은 프로필로 성별이 뒤집혀 모델을 바꿔야 할 때(refreshNpcV2Profile) 둘 다 이 함수를 쓴다.
   * 지오메트리·공유 재질은 템플릿 것이고 본·스켈레톤·SkinnedMesh 만 NPC별로 새로 만든다.
   */
  function attachBase(tpl) {
    const v2 = person.npcV2;
    if (rig) { // 모델 교체: 옛 리그만 떼어 낸다(공유 지오메트리·재질은 다른 NPC 가 계속 쓴다)
      if (rig.group.parent === g) g.remove(rig.group);
      if (rig.mixer && typeof rig.mixer.stopAllAction === "function") rig.mixer.stopAllAction();
    }
    const pick = modelForGender(tpl, dna.gender);
    const model = instantiateModel(pick.model);
    rig = createRig(model, tpl.clips, {
      poseOffsets: { walk: (bones, ctx) => applyWalkGait(bones, ctx.time ?? 0, person._walkStrideScale ?? 1) },
    });
    const mats = materialsForDna(dna);
    v2.defaultSkinMat = mats.skin;
    v2.modelKind = pick.kind; // "male" | "female"
    v2.slotMats = []; v2.skinMeshes = [];
    const hairNode = hairSlotFor(dna, pick.kind);
    for (const mesh of rig.meshes) {
      const slotName = (mesh.material && mesh.material.name) || "";
      v2.slotMats.push({ mesh, matName: slotName, castShadow: mesh.userData.baseCastShadow }); // 나중에 프로필 DNA 가 바뀌면 같은 슬롯으로 다시 바른다
      if (slotName === "skin") { mesh.material = mats.skin; v2.skinMeshes.push(mesh); }
      else if (mats[slotName]) mesh.material = mats[slotName];
      mesh.userData.sharedAsset = true;          // 지오메트리·공유 재질은 disposeChunk 가 건드리지 않는다
      mesh.geometry.userData.shared = true;
      if (mesh.userData.slot && mesh.userData.slot.startsWith("hair_")) {
        mesh.visible = mesh.userData.slot === hairNode; // 민머리면 머리 메시 모두 숨김 · 여성 topknot 는 bun 폴백
        if (!mesh.visible) mesh.castShadow = false;
      }
      if (slotName === "skin" || slotName === "eye" || slotName === "hair") mesh.receiveShadow = false;
    }
    rig.group.name = "npc_base";
    rig.group.userData.keepWithAsset = true;
    g.add(rig.group);
    v2.headScale = applyBuild3Axis(g, rig, dna); // 3축 체격 + Head 본 역보정
    person.rig = rig; v2.rig = rig; v2.meshes = rig.meshes; v2.ready = true; baseReady = true; person.mixerReady = true;
  }

  person.heroReady = (async () => {
    let tpl;
    try { tpl = await loadTemplate(); }
    catch (err) { console.warn("[npc-v2] 원형 모델을 불러오지 못해 기본 모델로 내려갑니다:", err.message); if (opts.onFail) opts.onFail(person, g); return false; }
    if (!g.parent) return false; // 이미 거점을 떠난 그룹
    attachBase(tpl); // 성별 라우팅: gender === "f" → npc_female_skinned.gltf, 그 밖 → npc_base_skinned.gltf
    rig.playClip("idle", { fade: 0, loop: true });
    v2Npcs.add(person);
    if (opts.onReady) opts.onReady(person);
    return true;
  })();

  /**
   * 늦게 도착한 인물 프로필로 외형 DNA 를 다시 계산해 같은 아바타에 덧입힌다(거점 진입 직후 프로필 JSON 이
   * 미처 도착하지 못한 경우의 안전장치). 얼굴 슬롯은 반납하고 다음 프레임에 새 DNA 로 다시 굽는다.
   * 성별이 "m" → "f" 로 뒤늦게 확인돼 모델이 달라지면 같은 자리에서 리그를 새 원형 모델로 다시 조립한다.
   */
  person.refreshNpcV2Profile = (profile, def = {}) => {
    const v2 = person.npcV2;
    if (!v2) return false;
    const next = {
      profile, id: v2.id, name: def.name || v2.dnaOpts.name, role: def.role || v2.dnaOpts.role, job: def.job || v2.dnaOpts.job,
      roleTitle: def.name || v2.dnaOpts.roleTitle, zone: def.zone || v2.dnaOpts.zone, hub: def.zone ? (v2.dnaOpts.hub || hubOfId(v2.id)) : v2.dnaOpts.hub,
    };
    dna = npcDna(next); // closure dna 갱신 — 아직 heroReady 전이면 그 조립이 이 DNA 를 쓴다
    person.dna = dna; v2.dna = dna; v2.dnaOpts = next;
    person.style = dna.monk ? "monk" : (dna.gender === "f" ? "female" : "commoner");
    if (!v2.ready) return true; // 원형 모델 로드 전 — attachBase 가 이 DNA 로 조립한다
    if (v2.slotKey && _pool) _pool.release(v2.slotKey);
    faceWaiters.delete(v2.faceKey);
    v2.slotKey = null; v2.faceAssigned = false;
    const wantKind = (_tpl && _tpl.female && dna.gender === "f") ? "female" : "male";
    if (wantKind !== v2.modelKind) { // 성별이 뒤늦게 확인돼 모델이 달라지면 같은 자리에서 리그를 새로 조립
      attachBase(_tpl);
      rig.playClip("idle", { fade: 0, loop: true });
      return true;
    }
    const mats = materialsForDna(dna);
    v2.defaultSkinMat = mats.skin;
    const hairNode = hairSlotFor(dna, v2.modelKind);
    for (const { mesh, matName, castShadow } of v2.slotMats) {
      if (matName === "skin") mesh.material = mats.skin;
      else if (mats[matName]) mesh.material = mats[matName];
      if (mesh.userData.slot && mesh.userData.slot.startsWith("hair_")) {
        mesh.visible = mesh.userData.slot === hairNode;
        mesh.castShadow = mesh.visible && castShadow !== false;
      }
    }
    v2.headScale = applyBuild3Axis(g, rig, dna);
    return true;
  };
  return person;
}
function hubOfId(id) { const s = String(id || ""); const i = s.indexOf("_"); return i > 0 ? s.slice(0, i) : ""; }

/**
 * NPC v2 LOD 적용 (npc-lod.js 판정 결과를 실제 메시에 반영).
 *   · 그룹 단위 표시는 rig.group.visible 로만 끈다 — 개별 mesh.visible(헤어·눈썹 토글)와
 *     person.group.visible(게임 로직: active·dead·sim 거리 표시)은 건드리지 않는다.
 *   · castShadow 는 템플릿 원본값(userData.baseCastShadow) × LOD 판정.
 *   · SkinnedMesh.frustumCulled 는 끈 채로 두고, 프러스텀 판정은 main.js 가 group 위치 구(球)로 한다.
 */
export function applyNpcV2Lod(person, { hidden = false, castShadow = true } = {}) {
  const v2 = person && person.npcV2;
  if (!v2 || !v2.ready || !v2.rig) return false;
  const rg = v2.rig.group;
  if (rg.visible === hidden) rg.visible = !hidden; // hidden=true → 표시 끔
  const want = castShadow !== false;
  for (const mesh of v2.meshes) {
    const on = want && mesh.userData.baseCastShadow !== false;
    if (mesh.castShadow !== on) mesh.castShadow = on;
  }
  return true;
}
