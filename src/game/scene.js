// scene.js — 렌더러/씬/카메라/조명 + 기본 도형 헬퍼
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
// 2026-12-27 그래픽 연출: ACES 톤매핑·sRGB·지수 안개·하늘 그라데이션 돔·
// 반구광/반사광·등롱 점광원 풀·파티클(꽃잎/불티/안개)·품질 자동 조절.
// 참고: 雾隐山门(톤매핑/안개/그림자), Vespers(점광원/환경광), Afterlight(조명 연출).
import { M } from "./state.js?v=202612270948";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js?v=202612270948";

// ---------- 품질 프리셋 (자동 조절) ----------
// 모바일 프레임 유지가 우선이다. 시작은 기기 힌트로 정하고, 프레임이
// 계속 낮으면 한 단계씩 내린다 (올리는 건 하지 않는다: 출렁임 방지).
export const QUALITY = {
  level: "high", // high | medium | low
  pixelRatio: 2, shadowMap: 2048, shadowExtent: 34,
  pointLights: 10, petals: 650, embers: 220, mist: 22,
};
const QUALITY_PRESETS = {
  high:   { pixelRatio: 2,   shadowMap: 2048, shadowExtent: 34, pointLights: 10, petals: 650, embers: 220, mist: 22 },
  medium: { pixelRatio: 1.5, shadowMap: 1024, shadowExtent: 28, pointLights: 7,  petals: 380, embers: 140, mist: 14 },
  low:    { pixelRatio: 1,   shadowMap: 512,  shadowExtent: 22, pointLights: 4,  petals: 160, embers: 70,  mist: 8 },
};
function initialQuality() {
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent || "") ||
    (navigator.maxTouchPoints > 0 && Math.min(innerWidth, innerHeight) < 500);
  const cores = navigator.hardwareConcurrency || 4;
  if (mobile && cores <= 4) return "low";
  if (mobile) return "medium";
  return "high";
}

// ---------- 렌더러/씬 ----------
export const canvas = document.getElementById("game");
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = THREE.ACESFilmicToneMapping; // 영화 같은 명암 곡선
renderer.toneMappingExposure = 1.12;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.FogExp2(0x9fc3dd, 0.0075); // 지수 안개: 멀리서 서서히 녹는다
scene.fog.near = 55; scene.fog.far = 190; // 기존 코드가 far로 시야를 정하므로 밀도 환산에 쓴다
export const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 420);

// ---------- 하늘 돔 (그라데이션 + 태양 글로우 + 별) ----------
export const skyUniforms = {
  topColor: { value: new THREE.Color(0x3a6ea8) },
  horizonColor: { value: new THREE.Color(0xcfe4f2) },
  bottomColor: { value: new THREE.Color(0x8a9a7a) },
  sunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3) },
  sunColor: { value: new THREE.Color(0xffe9c0) },
  sunGlow: { value: 0.55 },
  night: { value: 0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(360, 24, 14),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 topColor, horizonColor, bottomColor, sunColor, sunDir;
      uniform float sunGlow, night;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      void main(){
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 col = h > 0.0
          ? mix(horizonColor, topColor, pow(h, 0.55))
          : mix(horizonColor, bottomColor, pow(-h, 0.6));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * (pow(s, 350.0) * 1.6 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.16) * sunGlow;
        if (night > 0.03 && h > 0.02) {
          vec3 cell = floor(normalize(vDir) * 90.0);
          float star = step(0.997, hash(cell)) * night * smoothstep(0.02, 0.35, h);
          col += vec3(0.9, 0.95, 1.0) * star * 0.8;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
skyDome.renderOrder = -10;
skyDome.frustumCulled = false;
scene.add(skyDome);

// ---------- 조명 ----------
// 반구광(하늘/지면 반사) + 태양 + 반대쪽 반사광(bounce)으로 전역조명을 흉내 낸다.
export const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a5a, 0.95);
scene.add(hemi);
export const bounce = new THREE.DirectionalLight(0xbfd4e8, 0.28); // 반대쪽 하늘 반사광
bounce.position.set(-20, 14, -10);
scene.add(bounce); scene.add(bounce.target);
export const lanternLight = new THREE.PointLight(0xff9a50, 0, 18); // (구) 객잔 등불 — 풀과 병행
lanternLight.position.set(0, 3, -1); scene.add(lanternLight);
export const alleyLight = new THREE.PointLight(0xff6a4a, 0, 16); // (구) 도박장 등롱
alleyLight.position.set(15, 3, 7); scene.add(alleyLight);
export const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(18, 30, 12); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 110;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target); // target은 플레이어를 따라간다 (main.js)

// ---------- 등롱 점광원 풀 + 글로우 ----------
// 등롱은 수백 개가 될 수 있어 실제 PointLight는 플레이어 가까운 것만 풀에서 켠다.
// 멀리 있는 등롱은 글로우 스프라이트만으로 빛나는 것처럼 보인다.
const glowTexture = (() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,.55)");
  grad.addColorStop(0.6, "rgba(255,255,255,.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
})();
const glowMaterials = new Map();
function glowMaterial(color) {
  if (!glowMaterials.has(color)) {
    const m = new THREE.SpriteMaterial({
      map: glowTexture, color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    m.userData = { sharedMap: true };
    glowMaterials.set(color, m);
  }
  return glowMaterials.get(color);
}
export const lanternRegistry = []; // {obj, color, strength, dist, phase}
export function registerLantern(obj, color = 0xffa050, strength = 1.5, dist = 15) {
  if (!obj) return null;
  const glow = new THREE.Sprite(glowMaterial(color));
  glow.scale.set(2.6, 2.6, 1);
  glow.userData.sharedAsset = true; // 공유 재질/텍스처 dispose 방지
  obj.add(glow);
  const entry = { obj, color, strength, dist, phase: Math.random() * Math.PI * 2 };
  lanternRegistry.push(entry);
  return entry;
}
export const lightPool = [];
for (let i = 0; i < QUALITY_PRESETS.high.pointLights; i++) {
  const l = new THREE.PointLight(0xffa050, 0, 15, 2);
  scene.add(l); lightPool.push(l);
}
const _lp = new THREE.Vector3();
let lanternTick = -1;
export function updateLanterns(playerPos, night, tick) {
  // 글로우 세기는 밤 정도에 비례 (낮에는 꺼진다)
  for (const m of glowMaterials.values()) m.opacity = 0.85 * night;
  if (night <= 0.02) { for (const l of lightPool) l.intensity = 0; return; }
  if (tick - lanternTick < 10) { // 재배정은 1/3초마다, 깜빡임만 매 프레임
    for (const l of lightPool)
      if (l.intensity > 0 && l.userData.base != null)
        l.intensity = l.userData.base * (0.9 + 0.1 * Math.sin(tick * 0.35 + l.userData.phase));
    return;
  }
  lanternTick = tick;
  // 살아 있는(씬에 붙은) 등롱 중 가까운 것만 고른다. 청크가 교체되면 자동으로 빠진다.
  const alive = [];
  for (let i = lanternRegistry.length - 1; i >= 0; i--) {
    const e = lanternRegistry[i];
    let n = e.obj, inScene = false, visible = true;
    while (n) { if (n === scene) { inScene = true; break; } if (n.visible === false) visible = false; n = n.parent; }
    if (!inScene) { lanternRegistry.splice(i, 1); continue; }
    if (!visible) continue;
    e.obj.getWorldPosition(_lp);
    const d2 = (_lp.x - playerPos.x) ** 2 + (_lp.z - playerPos.z) ** 2;
    if (d2 < 46 * 46) alive.push({ e, d2, x: _lp.x, y: _lp.y, z: _lp.z });
  }
  alive.sort((a, b) => a.d2 - b.d2);
  const max = QUALITY.pointLights;
  for (let i = 0; i < lightPool.length; i++) {
    const l = lightPool[i], a = alive[i];
    if (!a || i >= max) { l.intensity = 0; l.userData.base = 0; continue; }
    l.position.set(a.x, a.y, a.z);
    l.color.setHex(a.e.color);
    l.distance = a.e.dist;
    l.userData.base = a.e.strength * night;
    l.userData.phase = a.e.phase;
    l.intensity = l.userData.base;
  }
}

// ---------- 파티클: 꽃잎/잎, 불티, 안개 ----------
function softTexture(inner, outer) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, inner); grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
function makePoints(count, size, map, blending, opacity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const mat = new THREE.PointsMaterial({
    size, map, transparent: true, opacity, depthWrite: false,
    vertexColors: true, blending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}
const PETAL_COLORS = [0xf6c8d8, 0xf2e3b8, 0xa8c686, 0xe8a0b4, 0xffffff];
export const petals = makePoints(QUALITY_PRESETS.high.petals, 0.22,
  softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), THREE.NormalBlending, 0.85);
export const embers = makePoints(QUALITY_PRESETS.high.embers, 0.14,
  softTexture("rgba(255,220,160,1)", "rgba(255,120,40,0)"), THREE.AdditiveBlending, 0.9);
const petalSeed = [], emberSeed = [];
{
  const pc = petals.geometry.attributes.color, ec = embers.geometry.attributes.color;
  const c = new THREE.Color();
  for (let i = 0; i < QUALITY_PRESETS.high.petals; i++) {
    petalSeed.push({ x: Math.random(), y: Math.random(), z: Math.random(),
      fall: 0.25 + Math.random() * 0.5, sway: 0.6 + Math.random() * 1.4, ph: Math.random() * 6.28 });
    c.setHex(PETAL_COLORS[i % PETAL_COLORS.length]);
    pc.setXYZ(i, c.r, c.g, c.b);
  }
  for (let i = 0; i < QUALITY_PRESETS.high.embers; i++) {
    emberSeed.push({ x: Math.random(), y: Math.random(), z: Math.random(),
      rise: 0.3 + Math.random() * 0.7, sway: 1 + Math.random() * 2, ph: Math.random() * 6.28 });
    c.setHex(i % 3 ? 0xffa040 : 0xffd080);
    ec.setXYZ(i, c.r, c.g, c.b);
  }
}
// 안개 스프라이트: 땅 가까이 큰 옅은 덩어리가 천천히 흐른다
const mistTexture = softTexture("rgba(255,255,255,.55)", "rgba(255,255,255,0)");
const mistMaterial = new THREE.SpriteMaterial({
  map: mistTexture, transparent: true, opacity: 0, depthWrite: false, color: 0xdfeaf2,
});
export const mists = [];
for (let i = 0; i < QUALITY_PRESETS.high.mist; i++) {
  const sp = new THREE.Sprite(mistMaterial);
  const s = 14 + Math.random() * 22;
  sp.scale.set(s, s * 0.32, 1);
  sp.userData = { x: Math.random(), z: Math.random(), drift: 0.1 + Math.random() * 0.25, ph: Math.random() * 6.28 };
  scene.add(sp); mists.push(sp);
}
let effectsTime = 0;
export function updateEffects(dt, playerPos, night, dawnDusk) {
  effectsTime += dt;
  const t = effectsTime;
  skyDome.position.copy(camera.position);
  // 꽃잎: 플레이어 주변 44m 상자 안에서 떨어지며 흔들린다 (상자는 플레이어를 따라간다)
  {
    const pos = petals.geometry.attributes.position, n = QUALITY.petals;
    petals.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) {
      const s = petalSeed[i];
      const y = 9 - ((s.y * 9 + t * s.fall) % 9);
      pos.setXYZ(i,
        playerPos.x + ((s.x * 44 + t * 0.7) % 44) - 22 + Math.sin(t * s.sway + s.ph) * 1.2,
        playerPos.y + y,
        playerPos.z + s.z * 44 - 22 + Math.cos(t * s.sway * 0.8 + s.ph) * 1.2);
    }
    pos.needsUpdate = true;
    petals.material.opacity = 0.85 * (1 - night * 0.75);
  }
  // 불티: 밤에 등불 주변처럼 떠오른다
  {
    const pos = embers.geometry.attributes.position, n = QUALITY.embers;
    embers.geometry.setDrawRange(0, n);
    embers.visible = night > 0.05;
    if (embers.visible) for (let i = 0; i < n; i++) {
      const s = emberSeed[i];
      const y = (s.y * 5 + t * s.rise) % 5;
      pos.setXYZ(i,
        playerPos.x + s.x * 36 - 18 + Math.sin(t * s.sway + s.ph) * 0.8,
        playerPos.y + 0.3 + y,
        playerPos.z + s.z * 36 - 18 + Math.cos(t * s.sway + s.ph) * 0.8);
    }
    pos.needsUpdate = true;
    embers.material.opacity = 0.9 * night;
  }
  // 안개: 새벽·황혼·밤에 짙어진다
  mistMaterial.opacity = 0.16 * Math.max(dawnDusk, night * 0.7);
  for (let i = 0; i < mists.length; i++) {
    const sp = mists[i];
    sp.visible = i < QUALITY.mist && mistMaterial.opacity > 0.01;
    if (!sp.visible) continue;
    const u = sp.userData;
    sp.position.set(
      playerPos.x + ((u.x * 90 + t * u.drift) % 90) - 45,
      playerPos.y + 1.2 + Math.sin(t * 0.1 + u.ph) * 0.5,
      playerPos.z + u.z * 90 - 45);
  }
}

// ---------- 품질 적용/자동 조절 ----------
export function applyQuality(level) {
  QUALITY.level = level;
  Object.assign(QUALITY, QUALITY_PRESETS[level]);
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY.pixelRatio));
  if (sun.shadow.mapSize.x !== QUALITY.shadowMap) {
    sun.shadow.mapSize.set(QUALITY.shadowMap, QUALITY.shadowMap);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  const e = QUALITY.shadowExtent;
  sun.shadow.camera.left = -e; sun.shadow.camera.right = e;
  sun.shadow.camera.top = e; sun.shadow.camera.bottom = -e;
  sun.shadow.camera.updateProjectionMatrix();
  resize();
}
let fpsEma = 60, slowTime = 0;
export function updateQuality(dt) {
  if (dt <= 0) return;
  fpsEma = fpsEma * 0.95 + (1 / dt) * 0.05;
  if (fpsEma < 42) {
    slowTime += dt;
    if (slowTime > 4) { // 4초 넘게 느리면 한 단계 내린다
      slowTime = 0; fpsEma = 60;
      if (QUALITY.level === "high") applyQuality("medium");
      else if (QUALITY.level === "medium") applyQuality("low");
    }
  } else slowTime = Math.max(0, slowTime - dt);
}
applyQuality(initialQuality());

export function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

export const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
// 스스로 빛나는 재질 (창호 불빛·등롱): 밤에도 밝게 보인다
export const glowMat = (c, intensity = 0.85) => new THREE.MeshLambertMaterial({
  color: c, emissive: c, emissiveIntensity: intensity,
});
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
