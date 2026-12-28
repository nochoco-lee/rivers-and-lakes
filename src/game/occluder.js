// occluder.js — 카메라 가림 반투명 범위 분류
// 벽·지붕·문·창문·기둥 같은 건물 외피만 반투명하게 한다. 실내 가구와
// NPC·탁자·상자·등롱·간판 같은 소품은 불투명을 유지한다.
// 분류가 없는 옛 메시(나무·바위·산 등)는 기존처럼 가림 후보로 둔다.

const KIND_FLAGS = {
  shell: "occluderShell",
  interior: "occluderInterior",
  never: "occluderNever",
};

export function tagOccluderMesh(mesh, kind) {
  if (!mesh || !KIND_FLAGS[kind]) return mesh;
  mesh.userData ||= {};
  for (const flag of Object.values(KIND_FLAGS)) mesh.userData[flag] = false;
  mesh.userData[KIND_FLAGS[kind]] = true;
  return mesh;
}

export function tagOccluder(root, kind) {
  if (!root) return root;
  if (root.isMesh) tagOccluderMesh(root, kind);
  root.traverse?.((o) => { if (o.isMesh) tagOccluderMesh(o, kind); });
  return root;
}

export function occluderSnapshot(root) {
  const meshes = new Set();
  if (!root) return meshes;
  if (root.isMesh) meshes.add(root);
  root.traverse?.((o) => { if (o.isMesh) meshes.add(o); });
  return meshes;
}

/** 건물 생성 단계 사이에 새로 생긴 메시만 분류한다 (외피→소품→가구). */
export function tagNewOccluderMeshes(root, before, kind) {
  const tagged = [];
  if (!root) return tagged;
  const visit = (o) => {
    if (o.isMesh && !before.has(o)) {
      tagOccluderMesh(o, kind);
      tagged.push(o);
    }
  };
  visit(root);
  root.traverse?.(visit);
  return tagged;
}

export function occluderKind(mesh) {
  const u = mesh?.userData || {};
  if (u.occluderInterior) return "interior";
  if (u.occluderNever) return "never";
  if (u.occluderShell) return "shell";
  return null;
}

function hasAncestorFlag(mesh, flag) {
  let n = mesh;
  while (n) {
    if (n.userData?.[flag]) return true;
    n = n.parent;
  }
  return false;
}

export function isOccluderCandidate(mesh) {
  if (!mesh?.isMesh) return false;
  const kind = occluderKind(mesh);
  if (kind === "interior" || kind === "never") return false;
  if (hasAncestorFlag(mesh, "person") || hasAncestorFlag(mesh, "hubPreview"))
    return false;
  return true;
}

export function isOccluderVisible(mesh) {
  let n = mesh;
  while (n) {
    if (n.visible === false) return false;
    n = n.parent;
  }
  return true;
}

function isVisibleWithin(mesh, group) {
  let n = mesh;
  while (n) {
    if (n.visible === false) return false;
    if (n === group) return true;
    n = n.parent;
  }
  return true;
}

/**
 * 그룹 안에서 실제로 반투명하게 만들 메시.
 * 외피 표시가 하나라도 있으면 외피만, 없으면 옛 방식대로 후보만 고른다.
 * 어느 경우에도 실내 가구·소품·사람은 포함하지 않는다.
 */
export function ghostableOccluderMeshes(group) {
  const meshes = [];
  if (!group) return meshes;
  const visit = (o) => {
    if (o.isMesh && isVisibleWithin(o, group)) meshes.push(o);
  };
  visit(group);
  group.traverse?.(visit);
  const shells = meshes.filter((m) => occluderKind(m) === "shell");
  if (shells.length) return shells;
  return meshes.filter(isOccluderCandidate);
}
