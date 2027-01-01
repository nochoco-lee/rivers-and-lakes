// static-batch.js — 거점 정적 메시 병합 (드로우콜 절감, 2027-01-01 배칭 2차)
//
// 예전에는 같은 "재질 인스턴스"끼리만 합쳤다. 그래서 건물 하나에 색만 다른
// 기둥·가구·소품이 수십 개씩 남아 드로우콜이 그대로였다(소림 천왕전 평지 모바일
// 675 콜 중 290개가 staticBatch 그룹 안의 단일 메시). 이제 두 가지를 더한다:
//   1) 단색 Phong(mat()) 재질은 색을 정점 색으로 구워(공유 흰색 정점색 재질) 서로 다른
//      색끼리도 한 메시로 합친다. 최종 색 = 재질색 × 정점 그라데이션 이므로 결과 픽셀이
//      같다(정점 색 = 그라데이션 × 재질색, 재질색 = 흰색).
//   2) 절차 텍스처 재질(texturedMat)은 반복 수(repeat)가 달라도 같은 종류·색이면 합치고,
//      버텍스 UV 를 반복 수만큼 미리 곱해 반복 1×1 정규 재질을 쓴다(샘플링 결과 동일).
//   3) 거점 루트에 바로 붙은 "가림 제외(occluderNever)" 정적 메시(길·연석·다리·테라스)도
//      같은 규칙으로 한데 합친다. 카메라 가림 반투명 대상이 아니고 LOD 그룹에도 원래
//      들어가지 않던 것들이라 안전하다.
//
// 안전 경계(합치지 않음):
//   - staticBatch=false 로 표시된 그룹(목인 pivot 등)과 자식이 있는 그룹(=동적 파츠 보관)
//   - glowMat(밤에 emissive 가 바뀜), wind 재질(정점 셰이더 스웨이), 투명·반투명 재질
//   - sharedAsset(gltf 에셋: LOD·공유 지오메트리), keepWithAsset(간판), noBatch
//   - occluder 분류(shell/interior/never)가 다르면 다른 버킷 — 가림 반투명은
//     occluderGroup(건물) 단위로만 일어나므로 그룹 경계를 넘지 않는다.
import { texturedMat } from "./textures.js";

const ALLOWED = new Set(["position", "normal", "uv", "color"]);
const PLAIN_SPECULAR = 0x1e1e26, PLAIN_SHININESS = 7;
const lastStats = {
  groups: 0, before: 0, after: 0, merged: 0, saved: 0,
  rootBefore: 0, rootAfter: 0, rootMerged: 0, rootSaved: 0,
  colorBaked: 0, uvScaled: 0,
};

// 단색 Phong 정점색 재질(흰색). mat() 재질의 색은 여기서 정점 색으로 구워 넣는다.
let _plainVertexMat = null;
export function plainVertexMaterial() {
  if (!_plainVertexMat) {
    _plainVertexMat = new THREE.MeshPhongMaterial({
      color: 0xffffff, vertexColors: true, flatShading: true,
      shininess: PLAIN_SHININESS, specular: PLAIN_SPECULAR,
    });
    _plainVertexMat.userData = { sharedMat: true, plainVertexBaked: true };
  }
  return _plainVertexMat;
}
// 테스트용 초기화(같은 프로세스에서 THREE 를 바꿔 끼울 때)
export function resetStaticBatchCaches() { _plainVertexMat = null; }

function commonMaterialOk(mat) {
  if (!mat || Array.isArray(mat)) return false;
  if (mat.transparent === true || mat.opacity < 1) return false;
  if (mat.alphaTest) return false;
  if (mat.polygonOffset) return false;
  if (mat.side !== THREE.FrontSide) return false;
  const u = mat.userData || {};
  if (u.wind || u.glowBase != null) return false;
  return true;
}
// mat(c, vertex) 가 만드는 단색 Phong 재질인가 (색만 다르고 셰이더 파라미터가 같다)
export function isPlainColorPhong(mat) {
  return commonMaterialOk(mat) && mat.isMeshPhongMaterial === true && !mat.map &&
    mat.flatShading === true && mat.shininess === PLAIN_SHININESS &&
    !!mat.specular && mat.specular.getHex() === PLAIN_SPECULAR &&
    (!mat.emissive || mat.emissive.getHex() === 0) && !mat.normalMap;
}
// texturedMat(kind, color, rx, ry, vertex) 가 만드는 절차 텍스처 재질인가
export function isRepeatTexturedPhong(mat) {
  const u = (mat && mat.userData) || {};
  return commonMaterialOk(mat) && mat.isMeshPhongMaterial === true && !!mat.map &&
    !!u.textureKind && mat.flatShading === true &&
    (!mat.emissive || mat.emissive.getHex() === 0);
}
function baseColorHex(mat) {
  const s = mat.userData && mat.userData.surface;
  if (s && s.baseColor != null) return s.baseColor; // 젖은 날씨 보정 전 원색
  return mat.color.getHex();
}
// 이 메시를 어떤 정규 재질로 합칠지 정한다. null 이면 합치지 않는다.
export function mergePlanOf(mesh) {
  const mat = mesh && mesh.material;
  if (!mat || Array.isArray(mat)) return null;
  if (isPlainColorPhong(mat)) {
    return { kind: "plain", material: plainVertexMaterial(), vertex: mat.vertexColors === true,
      color: mat.color, uvScale: null };
  }
  if (isRepeatTexturedPhong(mat)) {
    const u = mat.userData, vertex = mat.vertexColors === true;
    const rx = mat.map.repeat ? mat.map.repeat.x : 1, ry = mat.map.repeat ? mat.map.repeat.y : 1;
    const canon = texturedMat(u.textureKind, baseColorHex(mat), 1, 1, vertex);
    return { kind: "tex", material: canon, vertex, color: null,
      uvScale: [rx || 1, ry || 1], textureKind: u.textureKind };
  }
  return null;
}

function meshAttributeSignature(mesh, plan) {
  const geo = mesh.geometry;
  const keys = Object.keys(geo.attributes).filter((k) => ALLOWED.has(k)).sort();
  // 단색 재질은 합칠 때 color 속성을 항상 만들어 넣으므로 유무로 버킷을 가르지 않는다.
  const sig = plan && plan.kind === "plain" ? keys.filter((k) => k !== "color") : keys;
  return sig.map((k) => `${k}:${geo.attributes[k].itemSize}`).join(",");
}
function occluderClassOf(o) {
  const u = o.userData || {};
  if (u.occluderShell) return "shell";
  if (u.occluderInterior) return "interior";
  if (u.occluderNever) return "never";
  return "";
}
function bucketKeyOf(mesh, plan) {
  const mat = mesh.material;
  const tail = `${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${mesh.frustumCulled ? 1 : 0}|${occluderClassOf(mesh)}`;
  const sig = meshAttributeSignature(mesh, plan);
  if (plan.kind === "plain") return `P|${sig}|${tail}`;
  const colorHex = baseColorHex(mat).toString(16);
  // 반복 수는 버킷을 가르지 않는다 — 버텍스 UV 로 곱해서 합친다.
  return `T|${plan.textureKind}|${colorHex}|${plan.vertex ? 1 : 0}|${sig}|${tail}`;
}

function canMergeMesh(o, exclude) {
  if (!o || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
  if (!o.visible || o.children.length) return false;
  if (exclude && exclude.has(o)) return false;
  const u = o.userData || {};
  if (u.sharedAsset || u.keepWithAsset || u.noBatch) return false;
  const geo = o.geometry;
  if (!geo || !geo.attributes || !geo.attributes.position) return false;
  if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return false;
  return true;
}

// 버킷(같은 정규 재질·속성)을 한 메시로 굽는다.
function mergeBucket(bucket, parent) {
  const first = bucket[0];
  const plan = first.plan;
  // 출력 속성 목록: 첫 지오메트리의 허용 속성 (+ 단색은 color 를 항상 포함)
  const outNames = [];
  for (const name of ["position", "normal", "uv", "color"]) {
    if (first.geo.attributes[name]) outNames.push(name);
  }
  if (plan.kind === "plain" && !outNames.includes("color")) outNames.push("color");
  const itemSizes = {};
  for (const name of outNames) {
    itemSizes[name] = name === "color" ? 3 : (first.geo.attributes[name] ? first.geo.attributes[name].itemSize : 1);
  }
  let vertexCount = 0, indexCount = 0;
  for (const e of bucket) {
    const count = e.geo.attributes.position.count;
    vertexCount += count;
    indexCount += e.geo.index ? e.geo.index.count : count;
  }
  const out = {};
  for (const name of outNames) out[name] = new Float32Array(vertexCount * itemSizes[name]);
  const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let vOff = 0, iOff = 0;
  for (const e of bucket) {
    const mesh = e.mesh;
    mesh.updateMatrix();
    const mm = mesh.matrix;
    normalMatrix.getNormalMatrix(mm);
    const geo = e.geo;
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const col = geo.attributes.color;
    const p = e.plan;
    const ur = p.uvScale ? p.uvScale[0] : 1, vr = p.uvScale ? p.uvScale[1] : 1;
    for (let i = 0; i < pos.count; i++) {
      const base = vOff + i;
      v.fromBufferAttribute(pos, i).applyMatrix4(mm);
      const pb = base * 3;
      out.position[pb] = v.x; out.position[pb + 1] = v.y; out.position[pb + 2] = v.z;
      if (out.normal) {
        if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
        else n.set(0, 1, 0);
        const nb = base * 3;
        out.normal[nb] = n.x; out.normal[nb + 1] = n.y; out.normal[nb + 2] = n.z;
      }
      if (out.uv) {
        const ub = base * itemSizes.uv;
        if (uv) { out.uv[ub] = uv.getX(i) * ur; out.uv[ub + 1] = uv.getY(i) * vr; }
        else { out.uv[ub] = 0; out.uv[ub + 1] = 0; }
      }
      if (out.color) {
        const cb = base * 3;
        if (p.kind === "plain") {
          // 최종 색 = 재질색 × (정점색 있으면 정점 그라데이션). 재질을 흰색으로 두고 여기 굽는다.
          const c = p.color;
          if (p.vertex && col) {
            out.color[cb] = col.getX(i) * c.r; out.color[cb + 1] = col.getY(i) * c.g; out.color[cb + 2] = col.getZ(i) * c.b;
          } else {
            out.color[cb] = c.r; out.color[cb + 1] = c.g; out.color[cb + 2] = c.b;
          }
        } else if (col) {
          out.color[cb] = col.getX(i); out.color[cb + 1] = col.getY(i); out.color[cb + 2] = col.getZ(i);
        } else {
          out.color[cb] = 1; out.color[cb + 1] = 1; out.color[cb + 2] = 1;
        }
      }
    }
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) index[iOff++] = idx.getX(i) + vOff;
    } else {
      for (let i = 0; i < pos.count; i++) index[iOff++] = i + vOff;
    }
    vOff += pos.count;
  }
  const mergedGeo = new THREE.BufferGeometry();
  for (const name of outNames) {
    mergedGeo.setAttribute(name, new THREE.BufferAttribute(out[name], itemSizes[name]));
  }
  mergedGeo.setIndex(new THREE.BufferAttribute(index, 1));
  mergedGeo.computeBoundingBox();
  mergedGeo.computeBoundingSphere();
  const merged = new THREE.Mesh(mergedGeo, plan.material);
  merged.castShadow = first.mesh.castShadow;
  merged.receiveShadow = first.mesh.receiveShadow;
  merged.renderOrder = first.mesh.renderOrder;
  merged.frustumCulled = first.mesh.frustumCulled;
  // 가림 분류(외피/실내/소품)를 병합 메시에도 유지한다
  merged.userData = { ...(first.mesh.userData || {}) };
  delete merged.userData._worldPos; delete merged.userData._boundR;
  merged.userData.staticBatchMerged = true;
  merged.userData.batchCount = bucket.length;
  for (const e of bucket) parent.remove(e.mesh);
  parent.add(merged);
  for (const e of bucket) {
    if (e.geo.userData && e.geo.userData.shared) continue;
    e.geo.dispose();
  }
  if (plan.kind === "plain") lastStats.colorBaked += bucket.length; else lastStats.uvScaled += bucket.length;
  return true;
}

function collectBuckets(meshes, candidatesFor) {
  const buckets = new Map();
  for (const o of meshes) {
    if (!canMergeMesh(o, candidatesFor.exclude)) continue;
    if (!candidatesFor.accept(o)) continue;
    const plan = mergePlanOf(o);
    if (!plan) continue;
    const key = bucketKeyOf(o, plan);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ mesh: o, geo: o.geometry, plan });
  }
  return buckets;
}
function mergeGroupChildren(group, exclude, stats) {
  const before = group.children.filter((o) => o.isMesh).length;
  if (before < 2) return;
  stats.groups++;
  stats.before += before;
  const buckets = collectBuckets(group.children, { exclude, accept: () => true });
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    if (mergeBucket(bucket, group)) stats.merged++;
  }
  const after = group.children.filter((o) => o.isMesh).length;
  stats.after += after;
  stats.saved += Math.max(0, before - after);
}
// 거점 루트에 바로 붙은 "가림 제외(never)" 정적 메시(길·연석·다리·테라스) 병합.
// LOD 그룹·가림 후보에 원래 포함되지 않던 것들만 대상으로 한다.
function mergeRootNeverMeshes(root, exclude, stats) {
  const before = root.children.filter((o) => o.isMesh).length;
  stats.rootBefore = before;
  const buckets = collectBuckets(root.children, {
    exclude,
    accept: (o) => {
      const u = o.userData || {};
      if (u.groundPlane) return false; // 지면·물 평면은 지면 패치 정점색·polygonOffset 재질이라 그대로 둔다
      return u.occluderNever === true; // 가림 반투명 후보가 아닌 정적 메시만 (길·연석·다리·테라스·계단)
    },
  });
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    if (mergeBucket(bucket, root)) stats.rootMerged++;
  }
  const after = root.children.filter((o) => o.isMesh).length;
  stats.rootAfter = after;
  stats.rootSaved = Math.max(0, before - after);
}

export function batchStaticGroups(root, exclude = null) {
  lastStats.groups = 0; lastStats.before = 0; lastStats.after = 0;
  lastStats.merged = 0; lastStats.saved = 0;
  lastStats.rootBefore = 0; lastStats.rootAfter = 0; lastStats.rootMerged = 0; lastStats.rootSaved = 0;
  lastStats.colorBaked = 0; lastStats.uvScaled = 0;
  if (!root || !root.children) return { ...lastStats };
  const targets = [];
  for (const child of root.children) {
    if (child && child.userData && child.userData.staticBatch) targets.push(child);
  }
  for (const group of targets) mergeGroupChildren(group, exclude, lastStats);
  mergeRootNeverMeshes(root, exclude, lastStats);
  return { ...lastStats };
}

export function staticBatchState() {
  return { ...lastStats };
}
