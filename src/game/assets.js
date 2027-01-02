// assets.js — 에셋 매니페스트 + glTF 로더 + 폴백
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { collectOccluders } from "./hub-chunk.js";
import { tagOccluderMesh } from "./occluder.js";
import { applyWind } from "./wind.js";
import { camera } from "./scene.js";
import { NEAR_DISTANCE, NEAR_HYSTERESIS, FAR_DISTANCE, assetBaseId, foliageTierAt } from "./foliage-lod.js";
import { getNearLeafMaterial } from "./leaf-textures.js";
export { NEAR_DISTANCE, NEAR_HYSTERESIS, FAR_DISTANCE, foliageTierAt };

// ---------- 에셋 로더 (매니페스트 + glTF 폴백) ----------
// assets/manifest.json을 fetch해 논리 ID별 .gltf(텍스트+base64 버퍼)를 비동기로 읽는다. .glb도 파싱 가능.
// 파일이 없거나 fetch가 실패하면(단일 HTML 미리보기 등) 기존 단순 도형 폴백을 그대로 쓴다.
// Three r149 내장본에는 GLTFLoader가 없어 최소 glTF 파서를 직접 구현했다.
// 지원 범위: 노드 TRS/자식, 메시 POSITION/NORMAL/COLOR_0, 인덱스, PBR baseColor/발광.
// ASSET_LOADER_START
export function parseGlb(buffer) { // ArrayBuffer -> {gltf, bin} (순수 파서, 테스트에서 추출해 검증)
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67)
    throw new Error("not a glb");
  if (dv.getUint32(4, true) !== 2) throw new Error("glb version != 2");
  let off = 12, gltf = null, bin = null;
  while (off + 8 <= buffer.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const chunk = buffer.slice(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (!gltf || !bin) throw new Error("glb missing json/bin chunk");
  return { gltf, bin };
}
export function glbAccessorData(gltf, bin, index) {
  const acc = gltf.accessors[index];
  const view = gltf.bufferViews[acc.bufferView];
  const comp = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array, 5120: Int8Array }[acc.componentType];
  const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const byteOffset = (view.byteOffset || 0) + (acc.byteOffset || 0);
  if (view.byteStride && view.byteStride !== comp.BYTES_PER_ELEMENT * ncomp) {
    const out = new comp(acc.count * ncomp);
    const src = new DataView(bin);
    for (let i = 0; i < acc.count; i++)
      for (let k = 0; k < ncomp; k++) {
        const o = byteOffset + i * view.byteStride + k * comp.BYTES_PER_ELEMENT;
        out[i * ncomp + k] = comp === Float32Array ? src.getFloat32(o, true)
          : comp === Uint32Array ? src.getUint32(o, true)
          : comp === Uint16Array ? src.getUint16(o, true) : src.getUint8(o);
      }
    return out;
  }
  const raw = new comp(bin, byteOffset, acc.count * ncomp);
  if (acc.normalized) { // 양자화된 법선(Int8)/색상(Uint8)을 실수로 복원
    const out = new Float32Array(raw.length);
    const scale = comp === Int8Array ? 1 / 127 : 1 / 255;
    for (let i = 0; i < raw.length; i++) out[i] = raw[i] * scale;
    return out;
  }
  return raw;
}
export function parseGltfText(buffer) { // 텍스트 .gltf (buffers[0].uri = base64 data URI) -> {gltf, bin}
  const gltf = JSON.parse(new TextDecoder().decode(buffer));
  const uri = gltf.buffers && gltf.buffers[0] && gltf.buffers[0].uri;
  if (!uri || !uri.startsWith("data:")) throw new Error("gltf buffer uri not embedded data URI");
  const b64 = uri.slice(uri.indexOf(",") + 1);
  const raw = atob(b64);
  const bin = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(bin);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { gltf, bin };
}
export function parseAsset(buffer) { // .glb 바이너리 / .gltf 텍스트 자동 판별
  const dv = new DataView(buffer);
  if (buffer.byteLength >= 4 && dv.getUint32(0, true) === 0x46546c67) return parseGlb(buffer);
  return parseGltfText(buffer);
}
export function buildGlbTemplate(buffer) { // 파싱 결과를 THREE 오브젝트 템플릿으로 (인스턴스는 clone)
  const { gltf, bin } = parseAsset(buffer);
  const materials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const base = pbr.baseColorFactor || [1, 1, 1, 1];
    const mat = new THREE.MeshPhongMaterial({
      color: new THREE.Color(base[0], base[1], base[2]),
      vertexColors: true, flatShading: !(m.extras && m.extras.smooth), shininess: 7, specular: 0x1e1e26,
      transparent: base[3] < 1, opacity: base[3],
      side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (m.emissiveFactor) mat.emissive = new THREE.Color(...m.emissiveFactor);
    mat.name = m.name || "";
    return mat;
  });
  if (!materials.length) materials.push(new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true }));
  const geometries = (gltf.meshes || []).map((mesh) => mesh.primitives.map((prim) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(
      glbAccessorData(gltf, bin, prim.attributes.POSITION), 3));
    if (prim.attributes.NORMAL != null)
      geo.setAttribute("normal", new THREE.BufferAttribute(
        glbAccessorData(gltf, bin, prim.attributes.NORMAL), 3));
    else geo.computeVertexNormals();
    if (prim.attributes.COLOR_0 != null) {
      const col = glbAccessorData(gltf, bin, prim.attributes.COLOR_0);
      const itemSize = gltf.accessors[prim.attributes.COLOR_0].type === "VEC4" ? 4 : 3;
      geo.setAttribute("color", new THREE.BufferAttribute(col, itemSize));
    }
    if (prim.attributes.TEXCOORD_0 != null)
      geo.setAttribute("uv", new THREE.BufferAttribute(
        glbAccessorData(gltf, bin, prim.attributes.TEXCOORD_0), 2));
    if (prim.indices != null)
      geo.setIndex(new THREE.BufferAttribute(glbAccessorData(gltf, bin, prim.indices), 1));
    geo.userData.shared = true; // 템플릿 공유: 청크 dispose에서 제외
    return { geo, material: materials[prim.material || 0] || materials[0] };
  }));
  const buildNode = (index) => {
    const def = gltf.nodes[index];
    const obj = new THREE.Group();
    obj.name = def.name || "";
    if (def.translation) obj.position.fromArray(def.translation);
    if (def.rotation) obj.quaternion.fromArray(def.rotation);
    if (def.scale) obj.scale.fromArray(def.scale);
    if (def.mesh != null)
      for (const { geo, material } of geometries[def.mesh]) {
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = !(def.extras && def.extras.noShadow); mesh.receiveShadow = true;
        mesh.userData.sharedAsset = true; // 캐시 공유: 청크 dispose에서 제외
        obj.add(mesh);
      }
    for (const child of def.children || []) obj.add(buildNode(child));
    return obj;
  };
  const sceneDef = gltf.scenes[gltf.scene || 0];
  const root = new THREE.Group();
  root.name = sceneDef.name || "asset";
  for (const n of sceneDef.nodes) root.add(buildNode(n));
  return root;
}
// ASSET_LOADER_END
// 에셋이 수십 개 붙는 큰 거점에서 로드마다 전체 청크를 다시 훑으면 프레임이 죽는다.
// 같은 틱에 몰린 로드는 한 번만 가림 후보를 다시 모은다.
let collectScheduled = false;
export function scheduleCollectOccluders() {
  if (collectScheduled) return;
  collectScheduled = true;
  setTimeout(() => { collectScheduled = false; collectOccluders(); }, 0);
}
// 소나무는 수백 그루라 멀리서는 가벼운 모델을 쓴다
export const PINE_NEAR_LOD = { id: "pine_far", distance: FAR_DISTANCE, near: "pine_near" };
export const BAMBOO_NEAR_LOD = { id: "bamboo_far", distance: FAR_DISTANCE, near: "bamboo_near" };
export const TREE_NEAR_LOD = { id: "tree_far", distance: FAR_DISTANCE, near: "tree_near" };
export const PINE_LOD = { id: "pine_far", distance: FAR_DISTANCE };
export const BAMBOO_LOD = { id: "bamboo_far", distance: FAR_DISTANCE };
export const TREE_LOD = { id: "tree_far", distance: FAR_DISTANCE };
export const ROCK_LOD = { id: "rock_far", distance: 24 };
export const SHRUB_LOD = { id: "shrub_far", distance: 22 };
const _lodPos = new THREE.Vector3();
const foliageLods = new Set();
let foliageLodTimer = 0;
/** 프레임 루프(syncMeshes)에서 0.25초 간격으로 나무 LOD 거리 전환을 갱신한다. */
export function updateFoliageLods(dt = 0) {
  foliageLodTimer += dt;
  if (foliageLodTimer < 0.25 && dt > 0) return;
  foliageLodTimer = 0;
  for (const lod of foliageLods) {
    if (!lod.parent || !lod.levels.length) { foliageLods.delete(lod); continue; }
    lod.update(camera);
  }
}
const SHELL_ASSETS = new Set(["hall", "inn", "city_gate"]);
const NEVER_ASSETS = new Set(["table", "chest", "lantern", "horse", "character"]);
const TREE_ASSETS = new Set(["pine", "pine_near", "pine_far", "bamboo", "bamboo_near", "bamboo_far",
  "tree", "tree_near", "tree_far", "shrub", "shrub_far"]);
const LEAF_WIND = {
  pine: { amplitude: 0.095, frequency: 1.05, minY: 1.1, maxY: 5.2, cross: 0.55 },
  bamboo: { amplitude: 0.13, frequency: 1.45, minY: 0.8, maxY: 5.4, cross: 0.7 },
  tree: { amplitude: 0.11, frequency: 1.0, minY: 1.1, maxY: 4.9, cross: 0.55 },
  shrub: { amplitude: 0.07, frequency: 1.35, minY: 0.15, maxY: 1.3, cross: 0.5 },
};
function applyLeafWind(root, assetId) {
  const spec = LEAF_WIND[assetBaseId(assetId)];
  if (!spec) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && m.name === "leaf") applyWind(m, spec);
  });
}
/** 에셋 노드 이름으로 카메라 가림 범위를 정한다 (등롱·소품은 불투명). */
export function tagAssetOccluders(root, assetId) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (NEVER_ASSETS.has(assetId) || assetId.startsWith("animal_")) { tagOccluderMesh(o, "never"); return; }
    if (TREE_ASSETS.has(assetId)) { tagOccluderMesh(o, "shell"); return; }
    if (!SHELL_ASSETS.has(assetId)) return;
    const names = [];
    let n = o;
    while (n && n !== root.parent) {
      if (n.name) names.push(n.name);
      if (n === root) break;
      n = n.parent;
    }
    if (names.includes("lanterns")) tagOccluderMesh(o, "never");
    else if (names.some((name) =>
      ["wall", "roof", "window_paper"].includes(name)))
      tagOccluderMesh(o, "shell");
    else tagOccluderMesh(o, "never");
  });
  return root;
}
export const AssetManager = {
  manifest: null, manifestUrl: null, templates: new Map(), tints: new Map(), failed: false,
  async init() {
    if (this.manifest || this.failed) return;
    try {
      this.manifestUrl = new URL("assets/manifest.json", document.baseURI);
      const res = await fetch(this.manifestUrl);
      if (!res.ok) throw new Error("manifest " + res.status);
      this.manifest = await res.json();
    } catch (e) {
      this.failed = true; // 단일 HTML 미리보기 등: 폴백 도형으로 계속
      console.info("[assets] manifest load failed, using fallback shapes", e);
    }
  },
  load(id) { // 템플릿 Promise (실패 시 null)
    if (!this.templates.has(id)) {
      const entry = { template: undefined, promise: null };
      entry.promise = (async () => {
        await this.init();
        const entry = this.manifest && this.manifest.assets && this.manifest.assets[id];
        if (!entry) return null;
        const url = new URL(entry.path, this.manifestUrl);
        if (entry.version) url.searchParams.set("v", entry.version);
        const res = await fetch(url);
        if (!res.ok) throw new Error(id + " " + res.status);
        return buildGlbTemplate(await res.arrayBuffer());
      })().then((t) => { entry.template = t; return t; })
        .catch((e) => {
          console.info("[assets] load failed:", id, e);
          entry.template = null;
          return null;
        });
      this.templates.set(id, entry);
    }
    return this.templates.get(id).promise;
  },
  // placeholder 그룹에 에셋을 비동기로 붙인다. 로드 성공 시 폴백 자식을 숨긴다.
  // opts: {scale:[x,y,z], rotationY, tint:{materialName:hex}, shareTint, lod:{id,distance}, onLoad(root)}
  place(id, placeholder, opts = {}) {
    const own = new Map(); // 이 인스턴스 전용 재질 (이름당 하나)
    const make = (template, assetId = id) => {
      const root = template.clone(true);
      root.traverse((o) => { if (o.isMesh) o.userData.sharedAsset = true; });
      tagAssetOccluders(root, assetId);
      if (assetId.endsWith("_near")) {
        const leafMat = getNearLeafMaterial(assetBaseId(assetId));
        if (leafMat) root.traverse((o) => {
          if (o.isMesh && o.material && o.material.name === "leaf") o.material = leafMat;
        });
      }
      if (opts.scale) root.scale.set(...opts.scale);
      if (opts.rotationY) root.rotation.y = opts.rotationY;
      if (opts.tint) root.traverse((o) => {
        if (!o.isMesh || opts.tint[o.material.name] == null) return;
        const name = o.material.name, color = opts.tint[name];
        const cache = opts.shareTint ? this.tints : own;
        const key = opts.shareTint ? o.material.uuid + "|" + color : name;
        if (!cache.has(key)) {
          const m = o.material.clone();
          m.color.setHex(color);
          if (opts.shareTint) m.userData.sharedMat = true; // 가림 반투명 시 복제해서 쓴다
          cache.set(key, m);
        }
        o.material = cache.get(key);
        if (!opts.shareTint) { o.userData.sharedAsset = false; o.userData.ownedMaterial = true; }
      });
      applyLeafWind(root, assetId);
      return root;
    };
    const attach = (template, farTemplate, nearTemplate) => {
      if (!template || !placeholder.parent) return; // 청크가 이미 교체됨
      let root = make(template);
      if (farTemplate && THREE.LOD) { // 카메라에서 멀면 가벼운 모델로 바꿔 그린다
        const lod = new THREE.LOD();
        lod.addLevel(root, opts.lod.near ? NEAR_DISTANCE : 0);
        lod.addLevel(make(farTemplate, opts.lod.id), opts.lod.distance);
        lod.autoUpdate = false;
        lod.userData.tier = opts.lod.near ? 0 : 1;
        lod.userData.nearLoaded = false;
        const updateTier = () => {
          if (!lod.levels.length) return;
          lod.getWorldPosition(_lodPos);
          const d = camera.position.distanceTo(_lodPos);
          const tier = foliageTierAt(d, [NEAR_DISTANCE, opts.lod.distance],
            NEAR_HYSTERESIS, lod.userData.tier);
          lod.userData.tier = tier;
          for (let i = 0; i < lod.levels.length; i++)
            lod.levels[i].object.visible = Math.min(i, lod.levels.length - 1) ===
              Math.min(tier, lod.levels.length - 1);
        };
        lod.update = updateTier;
        foliageLods.add(lod);
        updateTier();
        root = lod;
        if (opts.lod.near) {
          const nearId = opts.lod.near;
          const cachedNear = this.templates.get(nearId);
          const addNear = (nearT) => {
            if (!nearT || !placeholder.parent) return;
            lod.addLevel(make(nearT, nearId), 0);
            lod.userData.nearLoaded = true;
            updateTier();
          };
          if (cachedNear && cachedNear.template !== undefined) addNear(cachedNear.template);
          else setTimeout(() => {
            if (placeholder.parent) this.load(nearId).then(addNear);
          }, 0);
        }
      }
      for (const child of [...placeholder.children])
        if (!child.userData.keepWithAsset) child.visible = false;
      placeholder.add(root);
      placeholder.userData.assetRoot = root;
      scheduleCollectOccluders();
      if (opts.onLoad) opts.onLoad(root);
    };
    // 이미 로드된 템플릿은 동기로 붙인다. 비동기 큐에 쌓이면 교체된 옛 청크를
    // 클로저가 붙잡아 메모리가 샌다 (거점 재입장 반복 시).
    const ids = opts.lod ? [id, opts.lod.id] : [id];
    const cached = ids.map((k) => this.templates.get(k));
    if (cached.every((c) => c && c.template !== undefined)) attach(...cached.map((c) => c.template));
    else Promise.all(ids.map((k) => this.load(k))).then((t) => attach(...t));
    return placeholder;
  },
};
AssetManager.init();

