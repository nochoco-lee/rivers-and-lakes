import { scene } from "./scene.js?v=202612311300";
import { S } from "./state.js?v=202612311300";

const MAX_STRIPS = 1024;
const GROUND_WIDTH = 0.9;
const WALL_OFFSET = 0.04;
const GROUND_LIFT = 0.085;

const baseEntries = [];
const eaveEntries = [];
const groundEntries = [];
const dummy = new THREE.Object3D();

let baseMesh = null, eaveMesh = null, groundMesh = null;
let dirty = true;

function paintGradient(darkTop, cv) {
  cv.width = 16; cv.height = 64;
  const g = cv.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 64);
  const dark = "rgba(10,8,6,0.58)";
  const clear = "rgba(10,8,6,0)";
  grad.addColorStop(0, darkTop ? dark : clear);
  grad.addColorStop(1, darkTop ? clear : dark);
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 64);
  return cv;
}
function gradientTexture(darkTop) {
  const tex = new THREE.CanvasTexture(paintGradient(darkTop, document.createElement("canvas")));
  // 2026-12-31 텍스처 복구: evicted 캔버스를 덮어쓰지 않게 새 캔버스에 재그리기 훅.
  tex.userData.repaintCanvas = () => {
    tex.image = paintGradient(darkTop, document.createElement("canvas"));
    tex.needsUpdate = true;
  };
  return tex;
}

function bandMaterial(tex) {
  return new THREE.MeshBasicMaterial({
    map: tex, color: 0xffffff, transparent: true, opacity: 1,
    depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

function makeInstanced(geo, mat) {
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_STRIPS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
  return mesh;
}

function ensureMeshes() {
  if (baseMesh) return;
  const wallGeo = new THREE.PlaneGeometry(1, 1);
  const baseMat = bandMaterial(gradientTexture(false));
  const eaveMat = bandMaterial(gradientTexture(true));
  baseMesh = makeInstanced(wallGeo, baseMat);
  eaveMesh = makeInstanced(wallGeo, eaveMat);
  const groundGeo = new THREE.PlaneGeometry(1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  groundMesh = makeInstanced(groundGeo, bandMaterial(gradientTexture(true)));
}

function flushLayer(mesh, entries, vertical) {
  const n = Math.min(entries.length, MAX_STRIPS);
  for (let i = 0; i < n; i++) {
    const e = entries[i];
    dummy.position.set(e.x, e.y, e.z);
    dummy.rotation.set(0, e.ry, 0);
    if (vertical) dummy.scale.set(e.w, e.h, 1);
    else dummy.scale.set(e.w, 1, e.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.count = n;
  mesh.visible = n > 0;
  mesh.instanceMatrix.needsUpdate = true;
  return n;
}

export function addBuildingAO(x, z, w, d, h, baseY = 0, rotY = 0) {
  if (S.wilderness) return;
  ensureMeshes();
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  const bandH = Math.min(0.62, Math.max(0.34, h * 0.18));
  const groundW = (span) => span + GROUND_WIDTH * 1.5;
  const sides = [
    { lx: 0, lz: d / 2, nx: 0, nz: 1, ry: 0, span: w },
    { lx: 0, lz: -d / 2, nx: 0, nz: -1, ry: Math.PI, span: w },
    { lx: w / 2, lz: 0, nx: 1, nz: 0, ry: Math.PI / 2, span: d },
    { lx: -w / 2, lz: 0, nx: -1, nz: 0, ry: -Math.PI / 2, span: d },
  ];
  for (const s of sides) {
    const wx = x + s.lx * cos + s.lz * sin;
    const wz = z - s.lx * sin + s.lz * cos;
    const nxw = s.nx * cos + s.nz * sin;
    const nzw = -s.nx * sin + s.nz * cos;
    const ry = rotY + s.ry;
    baseEntries.push({
      x: wx + nxw * WALL_OFFSET, y: baseY + 0.08 + bandH / 2, z: wz + nzw * WALL_OFFSET,
      ry, w: s.span, h: bandH,
    });
    eaveEntries.push({
      x: wx + nxw * WALL_OFFSET, y: baseY + h - bandH / 2 - 0.01, z: wz + nzw * WALL_OFFSET,
      ry, w: s.span, h: bandH,
    });
    groundEntries.push({
      x: wx + nxw * (GROUND_WIDTH / 2), y: baseY + GROUND_LIFT,
      z: wz + nzw * (GROUND_WIDTH / 2), ry, w: groundW(s.span), d: GROUND_WIDTH,
    });
  }
  dirty = true;
}

export function clearBuildingAO() {
  baseEntries.length = 0;
  eaveEntries.length = 0;
  groundEntries.length = 0;
  dirty = true;
  if (baseMesh) {
    for (const m of [baseMesh, eaveMesh, groundMesh]) { m.count = 0; m.visible = false; }
  }
}

export function updateBuildingAO() {
  if (!baseMesh && !baseEntries.length) return buildingAOState();
  ensureMeshes();
  if (dirty) {
    flushLayer(baseMesh, baseEntries, true);
    flushLayer(eaveMesh, eaveEntries, true);
    flushLayer(groundMesh, groundEntries, false);
    dirty = false;
  }
  return buildingAOState();
}

export function buildingAOState() {
  return {
    built: !!baseMesh,
    base: baseMesh ? baseMesh.count : 0,
    eave: eaveMesh ? eaveMesh.count : 0,
    ground: groundMesh ? groundMesh.count : 0,
    baseTotal: baseEntries.length,
    eaveTotal: eaveEntries.length,
    groundTotal: groundEntries.length,
    max: MAX_STRIPS,
    visible: !!(baseMesh && baseMesh.visible),
  };
}
