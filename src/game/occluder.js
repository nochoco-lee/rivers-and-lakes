// occluder.js — 카메라 가림 반투명 범위 분류
// 벽·지붕·문·창문·기둥 같은 건물 외피만 반투명하게 한다. 실내 가구와
// NPC·탁자·상자·등롱·간판 같은 소품은 불투명을 유지한다.
// 분류가 없는 옛 메시(나무·바위·산 등)는 기존처럼 가림 후보로 둔다.

const KIND_FLAGS = {
  shell: "occluderShell",
  interior: "occluderInterior",
  never: "occluderNever",
};

export function tagOccluderMesh(mesh, kind, floor = null) {
  if (!mesh || !KIND_FLAGS[kind]) return mesh;
  mesh.userData ||= {};
  for (const flag of Object.values(KIND_FLAGS)) mesh.userData[flag] = false;
  mesh.userData[KIND_FLAGS[kind]] = true;
  // 다층 건물 외피는 층 번호를 함께 단다. 주인공 층과 그 아래는 반투명
  // 대상에서 빼서 서 있는 바닥까지 사라지지 않게 하기 위해서다.
  if (Number.isFinite(floor)) mesh.userData.occluderFloor = floor;
  else delete mesh.userData.occluderFloor;
  return mesh;
}

export function occluderFloor(mesh) {
  const floor = mesh?.userData?.occluderFloor;
  return Number.isFinite(floor) ? floor : null;
}

/**
 * 다층 건물 안에서 주인공이 있는 층과 반투명하게 만들 층을 정한다.
 * local은 건물 로컬 좌표(발 높이 y), spec은 건물 평면 반폭과 층 수치다.
 * 건물 밖이면 ghostFloors=null(기존처럼 외피 전체가 가림 후보)이고, 안이면
 * 주인공 층과 그 아래는 불투명, 위층 외피와 지붕(floorCount+1)만 반투명이다.
 * 층 경계에서는 히스테리시스를 둬 계단 중간·점프에서 상태가 깜빡이지 않게 한다.
 */
export function multifloorGhostState(local, spec, prevFloor = null) {
  if (!local || !spec) return { inside: false, playerFloor: null, ghostFloors: null };
  const margin = spec.margin ?? 0.8;
  const topY = spec.firstFloorY + (spec.floorCount - 1) * spec.floorRise + spec.floorRise;
  const inside = Math.abs(local.x) <= spec.halfW + margin &&
    Math.abs(local.z) <= spec.halfD + margin &&
    local.y >= -1 && local.y <= topY + 2.6;
  if (!inside) return { inside: false, playerFloor: null, ghostFloors: null };
  const raw = (local.y - spec.firstFloorY) / spec.floorRise + 1;
  let playerFloor = Math.max(1, Math.min(spec.floorCount, Math.round(raw)));
  const hysteresis = spec.hysteresis ?? 0.6;
  if (Number.isFinite(prevFloor) && prevFloor >= 1 && prevFloor <= spec.floorCount &&
      Math.abs(playerFloor - prevFloor) === 1) {
    const boundaryY = spec.firstFloorY +
      ((prevFloor + playerFloor) / 2 - 1) * spec.floorRise;
    const crossed = playerFloor > prevFloor
      ? local.y >= boundaryY + hysteresis
      : local.y <= boundaryY - hysteresis;
    if (!crossed) playerFloor = prevFloor;
  }
  const ghostFloors = [];
  for (let floor = playerFloor + 1; floor <= spec.floorCount + 1; floor++)
    ghostFloors.push(floor);
  return { inside: true, playerFloor, ghostFloors };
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
export function ghostableOccluderMeshes(group, ghostFloors = null) {
  const meshes = [];
  if (!group) return meshes;
  const visit = (o) => {
    if (o.isMesh && isVisibleWithin(o, group)) meshes.push(o);
  };
  visit(group);
  group.traverse?.(visit);
  // ghostFloors가 주어지면 그 층 외피만 반투명하게 한다. 층 표시가 없는
  // 옛 외피는 기존처럼 포함하고, 주인공 층 이하는 바닥까지 불투명하게 남긴다.
  const floorOk = (m) => {
    if (!ghostFloors) return true;
    const floor = occluderFloor(m);
    return floor === null || ghostFloors.includes(floor);
  };
  const shells = meshes.filter((m) => occluderKind(m) === "shell" && floorOk(m));
  if (meshes.some((m) => occluderKind(m) === "shell")) return shells;
  return meshes.filter((m) => isOccluderCandidate(m) && floorOk(m));
}
