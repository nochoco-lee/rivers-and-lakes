import { scene } from "./scene.js?v=202612311300";
import { groundHeight, waterAt } from "./physics.js?v=202612311300";

const MAX_INSTANCES = 192;
const STATIC_CAP = 110;
const LIFT = 0.075;
const staticList = [];
let staticDirty = true, staticCount = 0;
let mesh = null, texture = null;
const dummy = new THREE.Object3D();

function paintContactShadow(cv) {
  cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, "rgba(0,0,0,0.85)");
  grad.addColorStop(0.42, "rgba(0,0,0,0.42)");
  grad.addColorStop(0.72, "rgba(0,0,0,0.12)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return cv;
}

function ensureMesh() {
  if (mesh) return;
  const cv = paintContactShadow(document.createElement("canvas"));
  texture = new THREE.CanvasTexture(cv);
  // 2026-12-31 텍스처 복구: 백그라운드에서 비워진 캔버스를 다시 GPU에 덮어쓰지 않게 재그리기 훅.
  texture.userData.repaintCanvas = () => {
    texture.image = paintContactShadow(document.createElement("canvas"));
    texture.needsUpdate = true;
  };
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: texture, color: 0xffffff, transparent: true, opacity: 0.42,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  mesh = new THREE.InstancedMesh(geo, mat, MAX_INSTANCES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.visible = false;
  scene.add(mesh);
}

function writeBlob(i, x, z, y, rx, rz, rot = 0) {
  dummy.position.set(x, y + LIFT, z);
  dummy.rotation.set(0, rot, 0);
  dummy.scale.set(rx * 2, 1, rz * 2);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}

export function addStaticContactShadow(x, z, y, rx, rz = rx, rotY = 0) {
  if (staticList.length >= STATIC_CAP) return null;
  const entry = { x, z, y, rx, rz, rotY };
  staticList.push(entry);
  staticDirty = true;
  return entry;
}

export function clearStaticContactShadows() {
  staticList.length = 0;
  staticCount = 0;
  staticDirty = true;
}

export function updateContactShadows(player, npcs = [], horseGroup = null) {
  ensureMesh();
  if (staticDirty) {
    staticCount = Math.min(staticList.length, STATIC_CAP, MAX_INSTANCES - 16);
    for (let i = 0; i < staticCount; i++) {
      const b = staticList[i];
      writeBlob(i, b.x, b.z, b.y, b.rx, b.rz, b.rotY);
    }
    staticDirty = false;
  }
  let n = staticCount;
  const put = (x, z, y, rx, rz, rot = 0) => {
    if (n >= MAX_INSTANCES) return;
    const zone = waterAt(x, z);
    if (zone && y <= zone.surfaceY + 0.3) return;
    writeBlob(n++, x, z, y, rx, rz, rot);
  };
  const px = player ? player.pos.x : 0;
  const pz = player ? player.pos.z : 0;
  const horseVisible = !!(horseGroup && horseGroup.visible);
  const horseNear = horseVisible &&
    Math.hypot(horseGroup.position.x - px, horseGroup.position.z - pz) < 0.3;
  if (horseVisible) {
    const hp = horseGroup.position;
    const hy = groundHeight(hp.x, hp.z, Math.max(hp.y, 0.2));
    put(hp.x, hp.z, hy, 0.55, 0.95, horseGroup.rotation.y || 0);
  }
  if (player && !horseNear) {
    const pp = player.pos;
    const py = groundHeight(pp.x, pp.z, Math.max(pp.y, 0.2));
    const air = Math.max(0, pp.y - py);
    const shrink = Math.max(0.55, 1 - air * 0.08);
    put(pp.x, pp.z, py, 0.46 * shrink, 0.46 * shrink);
  }
  for (const npc of npcs) {
    if (!npc.active || npc.dead || !npc.mesh || !npc.mesh.group.visible || npc.onBoat) continue;
    const gp = npc.mesh.group.position;
    if ((gp.x - px) ** 2 + (gp.z - pz) ** 2 > 58 * 58) continue;
    const gy = groundHeight(gp.x, gp.z, Math.max(gp.y, 0.2));
    const r = npc.downed ? 0.55 : 0.44;
    put(gp.x, gp.z, gy, r, r);
  }
  mesh.count = n;
  mesh.visible = n > 0;
  mesh.instanceMatrix.needsUpdate = true;
  return n;
}

export function contactShadowState() {
  return {
    built: !!mesh, instances: mesh ? mesh.count : 0,
    staticCount, staticTotal: staticList.length, max: MAX_INSTANCES,
    visible: !!(mesh && mesh.visible),
  };
}
