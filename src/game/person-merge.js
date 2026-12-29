// person-merge.js — NPC 인물의 작은 메시들을 관절마다 하나로 합쳐 드로우콜을 줄인다
// 재질 색을 버텍스 컬러에 구워 넣고, 같은 차림새끼리는 지오메트리를 함께 쓴다.

// 따로 움직이는 마디. torso는 숨쉬며 오르내리므로 상체의 나머지도 여기에 합친다
const PIVOTS = new Set(["torso", "skirt_f", "skirt_b", "head", "arm_l", "arm_r", "fore_l", "fore_r",
  "leg_l", "leg_r", "shin_l", "shin_r"]);
const geometries = new Map(); // 차림새 서명 → 합친 지오메트리 (LRU 상한: 거점을 옮겨 다녀도 무한히 쌓이지 않게)
const CACHE_MAX = 512;
let material = null;

export const meshKey = (o) => o.name || (o.parent ? o.parent.name + "#" + o.parent.children.indexOf(o) : "");

function bake(parts, lookup) {
  const position = [], normal = [], color = [], index = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let base = 0;
  for (const part of parts) {
    const g = (lookup && lookup.get(part.key)) || part.geometry;
    const p = g.attributes.position, n = g.attributes.normal;
    const c = part.material.vertexColors ? g.attributes.color : null, tint = part.material.color;
    nm.getNormalMatrix(part.matrix);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(part.matrix); position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); normal.push(v.x, v.y, v.z);
      color.push(tint.r * (c ? c.getX(i) : 1), tint.g * (c ? c.getY(i) : 1), tint.b * (c ? c.getZ(i) : 1));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) index.push(base + i);
    base += p.count;
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, data] of [["position", position], ["normal", normal], ["color", color]])
    geo.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  geo.setIndex(index);
  geo.userData.shared = true; // 캐시 공유: 청크 dispose에서 제외
  return geo;
}

function cached(tag, parts, lookup) {
  const id = tag + "|" + parts.map((p) =>
    `${p.key}:${p.material.color.getHex()}:${p.matrix.elements[12].toFixed(3)},${p.matrix.elements[13].toFixed(3)}`).join(";");
  const hit = geometries.get(id);
  if (hit) { geometries.delete(id); geometries.set(id, hit); return hit; }
  const geo = bake(parts, lookup);
  geometries.set(id, geo);
  while (geometries.size > CACHE_MAX) {
    const [oldId, oldGeo] = geometries.entries().next().value;
    geometries.delete(oldId);
    oldGeo.dispose(); // 사용 중이어도 다음 렌더에서 다시 올라간다
  }
  return geo;
}

/** root의 에셋 메시를 마디별로 합친다. 마디 노드 이름은 그대로 남는다. */
export function mergePerson(root) {
  const groups = new Map(); // 마디 → 합칠 메시들
  const walk = (node, pivot, matrix) => {
    for (const child of [...node.children]) {
      if (!child.visible || child.userData.keepWithAsset) continue; // 삿갓·손에 따로 든 것
      if (child.isMesh) {
        if (!child.userData.sharedAsset && !child.userData.ownedMaterial) continue;
        if (!pivot) continue;
        if (!groups.has(pivot)) groups.set(pivot, []);
        groups.get(pivot).push({ mesh: child, key: meshKey(child), geometry: child.geometry,
          material: child.material, matrix });
        continue;
      }
      child.updateMatrix();
      let next = pivot, m = matrix.clone().multiply(child.matrix);
      if (child.name === "upper") next = child.getObjectByName("torso") || pivot;
      if (PIVOTS.has(child.name)) { next = child; m = new THREE.Matrix4(); }
      // upper 바로 아래의 장식은 torso 좌표로 옮긴다
      if (node.name === "upper" && !PIVOTS.has(child.name) && next) {
        next.updateMatrix();
        m = next.matrix.clone().invert().multiply(child.matrix);
      }
      walk(child, next, m);
    }
  };
  walk(root, null, new THREE.Matrix4());
  if (!material) {
    const source = [...groups.values()].flat().find((p) => p.material.vertexColors);
    if (!source) return [];
    material = source.material.clone();
    material.color.setHex(0xffffff);
    material.name = "person";
    material.userData.sharedMat = true;
  }
  const merged = [];
  for (const [pivot, parts] of groups) {
    const mesh = new THREE.Mesh(cached("near", parts), material);
    mesh.castShadow = parts.some((p) => p.mesh.castShadow);
    mesh.receiveShadow = true;
    mesh.userData.sharedAsset = true;
    for (const p of parts) p.mesh.parent.remove(p.mesh);
    pivot.add(mesh);
    merged.push({ mesh, parts, shadow: mesh.castShadow });
  }
  return merged;
}

/** 멀리 쓸 지오메트리를 같은 구성으로 합친다. far: meshKey → 가벼운 지오메트리 */
export function farPairs(merged, far) {
  // 원거리 지오메트리는 처음 멀어질 때만 만든다 (가까운 NPC까지 미리 만들면 메모리만 는다)
  return merged.map((m) => {
    const pair = { mesh: m.mesh, near: m.mesh.geometry, shadow: m.shadow, _far: null };
    Object.defineProperty(pair, "far", {
      get() { return pair._far || (pair._far = cached("far", m.parts, far)); },
    });
    return pair;
  });
}
