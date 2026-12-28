const ALLOWED = new Set(["position", "normal", "uv", "color"]);
const lastStats = { groups: 0, before: 0, after: 0, merged: 0, saved: 0 };

function attrSignature(geo) {
  return Object.keys(geo.attributes).filter((k) => ALLOWED.has(k)).sort()
    .map((k) => `${k}:${geo.attributes[k].itemSize}`).join(",");
}

function mergeBucket(bucket, group) {
  const first = bucket[0];
  const attrs = first.attrs;
  let vertexCount = 0;
  let indexCount = 0;
  for (const e of bucket) {
    const count = e.geo.attributes.position.count;
    vertexCount += count;
    indexCount += e.geo.index ? e.geo.index.count : count;
  }
  const out = {};
  for (const name of attrs) {
    const itemSize = first.geo.attributes[name].itemSize;
    out[name] = {
      itemSize,
      array: new Float32Array(vertexCount * itemSize),
    };
  }
  const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let vOff = 0;
  let iOff = 0;
  for (const e of bucket) {
    e.mesh.updateMatrix();
    const m = e.mesh.matrix;
    normalMatrix.getNormalMatrix(m);
    const geo = e.geo;
    const count = geo.attributes.position.count;
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    for (let i = 0; i < count; i++) {
      for (const name of attrs) {
        const dst = out[name].array;
        const itemSize = out[name].itemSize;
        const base = (vOff + i) * itemSize;
        const attr = geo.attributes[name];
        if (name === "position") {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          dst[base] = v.x; dst[base + 1] = v.y; dst[base + 2] = v.z;
        } else if (name === "normal" && nor) {
          n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
          dst[base] = n.x; dst[base + 1] = n.y; dst[base + 2] = n.z;
        } else if (attr) {
          for (let k = 0; k < itemSize; k++) dst[base + k] = attr.array[i * itemSize + k];
        }
      }
    }
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) index[iOff++] = idx.getX(i) + vOff;
    } else {
      for (let i = 0; i < count; i++) index[iOff++] = i + vOff;
    }
    vOff += count;
  }
  const mergedGeo = new THREE.BufferGeometry();
  for (const name of attrs) mergedGeo.setAttribute(name,
    new THREE.BufferAttribute(out[name].array, out[name].itemSize));
  mergedGeo.setIndex(new THREE.BufferAttribute(index, 1));
  mergedGeo.computeBoundingBox();
  mergedGeo.computeBoundingSphere();
  const merged = new THREE.Mesh(mergedGeo, first.mesh.material);
  merged.castShadow = first.mesh.castShadow;
  merged.receiveShadow = first.mesh.receiveShadow;
  merged.renderOrder = first.mesh.renderOrder;
  merged.frustumCulled = first.mesh.frustumCulled;
  // 가림 분류(외피/실내/소품)를 병합 메시에도 유지한다
  merged.userData = { ...(first.mesh.userData || {}) };
  for (const e of bucket) group.remove(e.mesh);
  group.add(merged);
  for (const e of bucket) {
    if (e.geo.userData && e.geo.userData.shared) continue;
    e.geo.dispose();
  }
  return true;
}

export function batchStaticGroups(root, exclude = null) {
  lastStats.groups = 0; lastStats.before = 0; lastStats.after = 0;
  lastStats.merged = 0; lastStats.saved = 0;
  if (!root || !root.children) return { ...lastStats };
  const targets = [];
  for (const child of root.children) {
    if (child && child.userData && child.userData.staticBatch) targets.push(child);
  }
  for (const group of targets) {
    const before = group.children.filter((o) => o.isMesh).length;
    if (before < 2) continue;
    lastStats.groups++;
    lastStats.before += before;
    const buckets = new Map();
    for (const o of group.children) {
      if (!o.isMesh || o.isInstancedMesh || !o.visible || o.children.length) continue;
      if (exclude && exclude.has(o)) continue;
      if (o.userData && (o.userData.sharedAsset || o.userData.keepWithAsset || o.userData.noBatch)) continue;
      const mat = o.material;
      if (!mat || Array.isArray(mat)) continue;
      if (mat.userData && mat.userData.wind) continue;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) continue;
      if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) continue;
      const attrs = Object.keys(geo.attributes).filter((k) => ALLOWED.has(k)).sort();
      if (!attrs.includes("position")) continue;
      const occ = o.userData?.occluderShell ? "shell" : o.userData?.occluderInterior ? "interior" : o.userData?.occluderNever ? "never" : "";
      const key = `${mat.uuid}|${attrSignature(geo)}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${o.frustumCulled ? 1 : 0}|${occ}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ mesh: o, geo, attrs });
    }
    for (const bucket of buckets.values()) {
      if (bucket.length < 2) continue;
      if (mergeBucket(bucket, group)) lastStats.merged++;
    }
    const after = group.children.filter((o) => o.isMesh).length;
    lastStats.after += after;
    lastStats.saved += Math.max(0, before - after);
  }
  return { ...lastStats };
}

export function staticBatchState() {
  return { ...lastStats };
}
