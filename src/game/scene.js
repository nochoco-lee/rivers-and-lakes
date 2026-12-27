// scene.js — 렌더러/씬/카메라/조명 + 기본 도형 헬퍼
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M } from "./state.js?v=202612270404";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js?v=202612270404";

// ---------- 렌더러/씬 ----------
export const canvas = document.getElementById("game");
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.Fog(0x87b5d6, 45, 110);
export const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 340);

export const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a5a, 0.95);
scene.add(hemi);
export const lanternLight = new THREE.PointLight(0xff9a50, 0, 18); // 밤에 객잔 앞 등불
lanternLight.position.set(0, 3, -1); scene.add(lanternLight);
export const alleyLight = new THREE.PointLight(0xff6a4a, 0, 16); // 밤에 도박장 붉은 등롱
alleyLight.position.set(15, 3, 7); scene.add(alleyLight);
export const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(18, 30, 12); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
scene.add(sun); scene.add(sun.target); // target은 플레이어를 따라간다 (main.js)

export function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

export const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
// kind(선택): textures.js 절차 텍스처 종류(roof/wall/ground/dirt/stone/wood).
// 반복 수는 상자 실제 크기로 계산해 큰 건물에서도 무늬 크기가 일정하다.
export function box(w, h, d, c, x, y, z, parent = M.chunkGroup, kind = null) {
  let material = mat(c);
  if (kind) {
    const tile = TEXTURE_TILE_METERS[kind] || 3;
    const flat = h < 0.35; // 지붕판·길·바닥은 윗면(w×d) 기준
    material = texturedMat(kind, c,
      (flat ? w : Math.max(w, d)) / tile,
      (flat ? d : h) / tile);
  }
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
export function cyl(rt, rb, h, c, x, y, z, parent = M.chunkGroup, seg = 10, kind = null) {
  const material = kind
    ? texturedMat(kind, c, (2 * Math.PI * Math.max(rt, rb)) / (TEXTURE_TILE_METERS[kind] || 3),
        h / (TEXTURE_TILE_METERS[kind] || 3))
    : mat(c);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
export function label(text, color = "#fff") {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
  const g = cv.getContext("2d");
  g.font = "bold 34px sans-serif"; g.textAlign = "center";
  g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(28, 8, 200, 48);
  g.fillStyle = color; g.fillText(text, 128, 44);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
  sp.scale.set(1.7, 0.42, 1); return sp;
}


