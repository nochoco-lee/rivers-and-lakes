// scene.js — 렌더러/씬/카메라/조명 + 기본 도형 헬퍼
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
// 2026-12-27 그래픽 연출: ACES 톤매핑·sRGB·지수 안개·하늘 그라데이션 돔·
// 반구광/반사광·등롱 점광원 풀·파티클(꽃잎/불티/안개)·품질 자동 조절.
// 참고: 雾隐山门(톤매핑/안개/그림자), Vespers(점광원/환경광), Afterlight(조명 연출).
import { M } from "./state.js";
import { TEXTURE_TILE_METERS, setNormalMapping, texturedMat } from "./textures.js";
import { applyWind, windMat } from "./wind.js";
import { configurePost, isPostEnabled } from "./post.js";
import { Part } from "./geom.js";
import { groundHeight, waterAt } from "./physics.js";

// ---------- 절차 CanvasTexture 공통 헬퍼 (2026-12-31 텍스처 복구) ----------
// 모바일 백그라운드 전환 때 2D <canvas> 픽셀이 비어도, 비어 있는 캔버스를 다시 GPU에
// 덮어쓰지 않도록 새 <canvas>에 다시 그리는 훅(userData.repaintCanvas)을 함께 단다.
function canvasTextureWithRepaint(w, h, paint) {
  const make = () => {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    paint(cv.getContext("2d"), w, h);
    return cv;
  };
  const tex = new THREE.CanvasTexture(make());
  tex.userData.repaintCanvas = () => { tex.image = make(); tex.needsUpdate = true; };
  return tex;
}

// ---------- 품질 프리셋 (자동 조절) ----------
// 모바일 프레임 유지가 우선이다. 시작은 기기 힌트로 정하고, 프레임이
// 계속 낮으면 한 단계씩 내린다 (올리는 건 하지 않는다: 출렁임 방지).
export const QUALITY = {
  level: "high", // high | medium | low
  pixelRatio: 2, shadowMap: 2048, shadowExtent: 34,
  pointLights: 10, petals: 650, embers: 220, mist: 22, fireflies: 90,
};
const QUALITY_PRESETS = {
  high:   { pixelRatio: 2,   shadowMap: 2048, shadowExtent: 34, pointLights: 10, petals: 650, embers: 220, mist: 22, fireflies: 90 },
  medium: { pixelRatio: 1.5, shadowMap: 1024, shadowExtent: 28, pointLights: 7,  petals: 380, embers: 140, mist: 14, fireflies: 48 },
  low:    { pixelRatio: 1,   shadowMap: 512,  shadowExtent: 22, pointLights: 4,  petals: 160, embers: 70,  mist: 8,  fireflies: 0 },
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
renderer.toneMappingExposure = 1.24;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.FogExp2(0x9fc3dd, 0.0028); // 지수 안개: 먼 거리 분위기용만 (가까운 화면은 선명하게)
scene.fog.near = 55; scene.fog.far = 190; // 기존 코드가 far로 시야를 정하므로 밀도 환산에 쓴다
export const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 1800); // near 0.3: 깊이 정밀도 확보(z-fighting 방지)

// ---------- 하늘 돔 (그라데이션 + 태양 글로우 + 별) ----------
export const skyUniforms = {
  topColor: { value: new THREE.Color(0x3a6ea8) },
  horizonColor: { value: new THREE.Color(0xcfe4f2) },
  bottomColor: { value: new THREE.Color(0x8a9a7a) },
  sunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3) },
  moonDir: { value: new THREE.Vector3(-0.45, 0.75, -0.3) },
  moonPhase: { value: 1 },
  sunColor: { value: new THREE.Color(0xffe9c0) },
  sunGlow: { value: 0.55 },
  night: { value: 0 },
  time: { value: 0 },
  cloudCover: { value: 0.22 },
  cloudColor: { value: new THREE.Color(0xffffff) },
  linearOut: { value: 0 },
  fogVeil: { value: 0 }, // 날씨 안개가 짙을 때 inkHorizon 원경 링을 지우는 0..1 휘장 (#5230)
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(360, 24, 14),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 topColor, horizonColor, bottomColor, sunColor, sunDir, moonDir, cloudColor;
      uniform float sunGlow, night, time, cloudCover, linearOut, moonPhase;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise2(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                   mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise2(p); p = p * 2.03 + vec2(13.7, 7.1); a *= 0.5; }
        return v;
      }
      void main(){
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 col = h > 0.0
          ? mix(horizonColor, topColor, pow(h, 0.55))
          : mix(horizonColor, bottomColor, pow(-h, 0.6));
        // 2026-12-29: 지평선 연무 띠 — 흐린 날에도 하늘과 땅 경계가 부드러운 봄 안개로 번지게
        float hb = exp(-abs(h) * 9.0) * (1.0 - night);
        vec3 hazeCol = mix(horizonColor, sunColor, 0.18 * sunGlow) * 1.08;
        col = mix(col, hazeCol, hb * 0.32);
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * (pow(s, 350.0) * 1.6 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.16) * sunGlow;
        vec3 d = normalize(vDir);
        if (night > 0.03 && h > 0.02) {
          vec3 c1 = floor(d * 84.0), c2 = floor(d * 156.0);
          float s1 = step(0.9965, hash(c1)), s2 = step(0.9992, hash(c2));
          float tw1 = 0.72 + 0.28 * sin(time * 1.7 + hash(c1 + 11.0) * 6.2831);
          float tw2 = 0.75 + 0.25 * sin(time * 2.3 + hash(c2 + 5.0) * 6.2831);
          float starVis = night * smoothstep(0.02, 0.35, h) * (1.0 - cloudCover * 0.55);
          col += vec3(0.86, 0.92, 1.0) * (s1 * tw1 * 0.75 + s2 * tw2 * 0.95) * starVis;
        }
        float mvis = smoothstep(0.02, 0.35, night);
        if (mvis > 0.001) {
          vec3 md = normalize(moonDir);
          float mdot = dot(d, md);
          if (mdot > 0.0) {
            vec3 mr = cross(md, vec3(0.0, 1.0, 0.0));
            if (dot(mr, mr) < 0.0001) mr = vec3(1.0, 0.0, 0.0);
            mr = normalize(mr);
            vec3 mu = normalize(cross(mr, md));
            vec2 mp = vec2(dot(d, mr), dot(d, mu)) / max(mdot, 0.001);
            float rr = length(mp), R = 0.02;
            float disc = 1.0 - smoothstep(R * 0.82, R, rr);
            float halfChord = sqrt(max(0.0, R * R - rr * rr));
            float term = mp.x - (1.0 - 2.0 * moonPhase) * halfChord;
            float lit = smoothstep(-0.0025, 0.0025, term);
            float halo = pow(max(mdot, 0.0), 420.0) * 0.42 + pow(max(mdot, 0.0), 36.0) * 0.06;
            col += vec3(0.52, 0.64, 0.86) * halo * mvis * (0.35 + 0.65 * moonPhase);
            col = mix(col, vec3(0.07, 0.10, 0.15), disc * mvis * 0.45);
            col = mix(col, vec3(0.93, 0.95, 1.0), disc * lit * mvis);
          }
        }
        if (h > 0.0 && cloudCover > 0.01) {
          vec2 p = vDir.xz / max(vDir.y, 0.08);
          p = p * 0.55 + vec2(time * 0.0045, time * 0.0018);
          float shape = fbm(p * 1.4) * 0.72 + fbm(p * 2.9 + vec2(7.3, 1.9)) * 0.28;
          float cloud = smoothstep(1.0 - cloudCover, 1.0 - cloudCover * 0.55, shape);
          cloud *= smoothstep(0.02, 0.24, h);
          col = mix(col, cloudColor, cloud * 0.9);
        }
        if (linearOut > 0.5) col = pow(max(col, 0.0), vec3(2.2));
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
export const bounce = new THREE.DirectionalLight(0xbfd4e8, 0.42); // 림/반사광: 실루엣이 배경에서 분리되게 // 반대쪽 하늘 반사광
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
// 멀리 있는 등롱은 배치 글로우만으로 빛나는 것처럼 보인다.
const glowTexture = canvasTextureWithRepaint(128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,.55)");
  grad.addColorStop(0.6, "rgba(255,255,255,.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
});
// 등롱 글로우는 등롱당 Sprite 1개(수백 드로우콜) 대신 Points 1개로 배치한다.
// 각 항목의 월드 위치·색·조상 가시성은 updateLanterns에서 매 프레임 반영한다.
const GLOW_MAX = 1600;
const glowGeometry = new THREE.BufferGeometry();
glowGeometry.setAttribute("position",
  new THREE.BufferAttribute(new Float32Array(GLOW_MAX * 3), 3));
glowGeometry.setAttribute("color",
  new THREE.BufferAttribute(new Float32Array(GLOW_MAX * 3), 3));
glowGeometry.setDrawRange(0, 0);
const glowBatchMat = new THREE.PointsMaterial({
  map: glowTexture, size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0,
  depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending,
});
glowBatchMat.userData = { sharedMap: true };
export const lanternGlow = new THREE.Points(glowGeometry, glowBatchMat);
lanternGlow.frustumCulled = false;
lanternGlow.renderOrder = 2;
scene.add(lanternGlow);
const _glowColor = new THREE.Color();
export const lanternRegistry = []; // {obj, color, strength, dist, phase} (disposeChunk가 prune)
export function registerLantern(obj, color = 0xffa050, strength = 1.5, dist = 15) {
  if (!obj) return null;
  const entry = { obj, color, strength, dist, phase: Math.random() * Math.PI * 2 };
  lanternRegistry.push(entry);
  return entry;
}
// 청크 교체 시 호출: 씬에서 떨어진 등롱 항목을 즉시 제거한다.
// (안 지우면 옛 청크 전체를 레지스트리가 붙잡아 메모리가 샌다)
export function pruneLanterns() {
  for (let i = lanternRegistry.length - 1; i >= 0; i--) {
    const obj = lanternRegistry[i].obj;
    let n = obj, inScene = false;
    while (n) { if (n === scene) { inScene = true; break; } n = n.parent; }
    if (!inScene) lanternRegistry.splice(i, 1);
  }
}
export const lightPool = [];
for (let i = 0; i < QUALITY_PRESETS.high.pointLights; i++) {
  const l = new THREE.PointLight(0xffa050, 0, 15, 2);
  scene.add(l); lightPool.push(l);
}
const LIGHT_POOL_MAX = 56;
const lightPoolTexture = canvasTextureWithRepaint(128, 128, (g) => {
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.52)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.16)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
});
const lightPoolMat = new THREE.MeshBasicMaterial({
  map: lightPoolTexture, color: 0xffffff, transparent: true, opacity: 0,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
});
const lightPoolGeo = new THREE.PlaneGeometry(1, 1);
lightPoolGeo.rotateX(-Math.PI / 2);
export const lanternLightPools = new THREE.InstancedMesh(lightPoolGeo, lightPoolMat, LIGHT_POOL_MAX);
lanternLightPools.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
lanternLightPools.frustumCulled = false;
lanternLightPools.visible = false;
lanternLightPools.renderOrder = 0;
scene.add(lanternLightPools);
const _poolDummy = new THREE.Object3D();
const _poolColor = new THREE.Color();
const _poolEntries = [];
function poolLimit() {
  return QUALITY.level === "high" ? 56 : QUALITY.level === "medium" ? 34 : 18;
}
function clearLanternLightPools() {
  _poolEntries.length = 0;
  lanternLightPools.count = 0;
  lanternLightPools.visible = false;
  lightPoolMat.opacity = 0;
}
function updateLanternPoolColors(night, tick) {
  const n = _poolEntries.length;
  if (!n) { clearLanternLightPools(); return; }
  for (let i = 0; i < n; i++) {
    const e = _poolEntries[i];
    const k = Math.min(1, 0.3 + e.strength * 0.25) * (0.9 + 0.1 * Math.sin(tick * 0.35 + e.phase));
    _poolColor.setHex(e.color).multiplyScalar(k);
    lanternLightPools.setColorAt(i, _poolColor);
  }
  if (lanternLightPools.instanceColor) lanternLightPools.instanceColor.needsUpdate = true;
  lanternLightPools.count = n;
  lanternLightPools.visible = true;
  lightPoolMat.opacity = 0.38 * night;
}
function rebuildLanternLightPools(alive, night, tick) {
  _poolEntries.length = 0;
  const limit = poolLimit();
  let written = 0;
  for (let i = 0; i < alive.length && written < limit; i++) {
    const a = alive[i];
    if (a.d2 > 36 * 36) break;
    const gy = groundHeight(a.x, a.z, Math.max(0, a.y - 1.6));
    const zone = waterAt(a.x, a.z);
    if (zone && gy <= zone.surfaceY + 0.25) continue;
    const radius = Math.min(4.8, Math.max(2.0, a.e.dist * 0.22));
    _poolDummy.position.set(a.x, gy + 0.078, a.z);
    _poolDummy.rotation.set(0, 0, 0);
    _poolDummy.scale.set(radius * 2, 1, radius * 2);
    _poolDummy.updateMatrix();
    lanternLightPools.setMatrixAt(written, _poolDummy.matrix);
    _poolEntries.push({ color: a.e.color, strength: a.e.strength, phase: a.e.phase, radius });
    written++;
  }
  lanternLightPools.instanceMatrix.needsUpdate = true;
  updateLanternPoolColors(night, tick);
}
const _lp = new THREE.Vector3();
let lanternTick = -1000;
export function updateLanterns(playerPos, night, tick) {
  // 글로우 세기는 밤 정도에 비례 (낮에는 꺼진다)
  if (night <= 0.02) {
    lanternGlow.visible = false;
    for (const l of lightPool) l.intensity = 0;
    clearLanternLightPools();
    lanternTick = -1;
    return;
  }
  // 배치 글로우: 씬에 붙어 있고 조상이 보이는 등롱만 위치/색을 채운다.
  const gpos = glowGeometry.attributes.position, gcol = glowGeometry.attributes.color;
  let gn = 0;
  for (let i = lanternRegistry.length - 1; i >= 0; i--) {
    const e = lanternRegistry[i], obj = e.obj;
    let n = obj, inScene = false, visible = true;
    while (n) {
      if (n === scene) { inScene = true; break; }
      if (n.visible === false) visible = false;
      n = n.parent;
    }
    if (!inScene) { lanternRegistry.splice(i, 1); continue; }
    if (!visible || gn >= GLOW_MAX) continue;
    obj.getWorldPosition(_lp);
    gpos.setXYZ(gn, _lp.x, _lp.y, _lp.z);
    _glowColor.setHex(e.color);
    gcol.setXYZ(gn, _glowColor.r, _glowColor.g, _glowColor.b);
    gn++;
  }
  gpos.needsUpdate = true; gcol.needsUpdate = true;
  glowGeometry.setDrawRange(0, gn);
  glowBatchMat.opacity = 0.85 * night;
  lanternGlow.visible = gn > 0;
  updateLanternPoolColors(night, tick);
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
    const obj = e.obj;
    let n = obj, inScene = false, visible = true;
    while (n) { if (n === scene) { inScene = true; break; } if (n.visible === false) visible = false; n = n.parent; }
    if (!inScene) { lanternRegistry.splice(i, 1); continue; }
    if (!visible) continue;
    obj.getWorldPosition(_lp);
    const d2 = (_lp.x - playerPos.x) ** 2 + (_lp.z - playerPos.z) ** 2;
    if (d2 < 46 * 46) alive.push({ e, d2, x: _lp.x, y: _lp.y, z: _lp.z });
  }
  alive.sort((a, b) => a.d2 - b.d2);
  rebuildLanternLightPools(alive, night, tick);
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

export function lanternLightPoolState() {
  const first = _poolEntries[0];
  return {
    built: true, instances: lanternLightPools.count, max: LIGHT_POOL_MAX,
    visible: lanternLightPools.visible, opacity: lightPoolMat.opacity,
    entries: _poolEntries.length, radius: first ? first.radius : 0,
    color: first ? first.color : 0,
  };
}

// ---------- 파티클: 꽃잎/잎, 불티, 안개 ----------
function softTexture(inner, outer) {
  return canvasTextureWithRepaint(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, inner); grad.addColorStop(1, outer);
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  });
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
export const petals = makePoints(QUALITY_PRESETS.high.petals, 0.15,
  softTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), THREE.NormalBlending, 0.55);
export const embers = makePoints(QUALITY_PRESETS.high.embers, 0.14,
  softTexture("rgba(255,220,160,1)", "rgba(255,120,40,0)"), THREE.AdditiveBlending, 0.9);
export const fireflies = makePoints(QUALITY_PRESETS.high.fireflies, 0.22,
  softTexture("rgba(220,255,170,1)", "rgba(120,220,80,0)"), THREE.AdditiveBlending, 0.85);
const petalSeed = [], emberSeed = [], fireflySeed = [];
{
  const pc = petals.geometry.attributes.color, ec = embers.geometry.attributes.color;
  const fc = fireflies.geometry.attributes.color;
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
  for (let i = 0; i < QUALITY_PRESETS.high.fireflies; i++) {
    fireflySeed.push({ x: Math.random(), z: Math.random(), h: Math.random() * 1.3,
      dx: 0.15 + Math.random() * 0.35, dz: 0.15 + Math.random() * 0.35,
      sway: 0.5 + Math.random() * 1.1, ph: Math.random() * 6.28, ph2: Math.random() * 6.28 });
    c.setHex(i % 4 === 0 ? 0xf0ffb0 : (i % 2 ? 0xd8ff8a : 0xb6f06a));
    fc.setXYZ(i, c.r, c.g, c.b);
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
// ---------- 수묵 원경 산맥 (지평선 실루엣 링) ----------
// 도시 안에서도 사방 지평선에 겹겹의 산 능선이 수묵 담채처럼 흐리게 걸리게
// 한다. 카메라 x/z를 따라 움직이고 밑동은 그날 하늘 지평선색에 녹아든다.
// (2026-12-29 실제 브라우저: 항주 지평선이 평평한 회색 벽처럼 보이던 문제)
// 기본 카메라(내려다보는 각 camPitch 0.42rad)에서 화면에 보이는 하늘 띠는
// 지평선 위 0~5°뿐이다. 능선 높이는 그 띠 안에 들어오도록 낮게 잡는다:
// 먼 겹 2.4~5.1°, 중간 겹 1.7~4.1°, 가까운 겹 0.8~2.9°.
const HORIZON_LAYERS = [
  { r: 345, h: 18, amp: 16, ink: 0x6f8a9f, mix: 0.56, opacity: 0.6, seed: 1.3 },
  { r: 298, h: 13, amp: 12, ink: 0x4a6b73, mix: 0.5, opacity: 0.68, seed: 4.1 },
  { r: 252, h: 8, amp: 9, ink: 0x35534f, mix: 0.44, opacity: 0.74, seed: 7.7 },
];
const horizonGroup = new THREE.Group();
horizonGroup.name = "inkHorizon";
horizonGroup.userData.shared = true;
scene.add(horizonGroup);
const horizonRanges = [];
{
  const SEG = 120, TAU = Math.PI * 2;
  for (let li = 0; li < HORIZON_LAYERS.length; li++) {
    const L = HORIZON_LAYERS[li];
    const pos = new Float32Array((SEG + 1) * 2 * 3);
    const hAttr = new Float32Array((SEG + 1) * 2);
    const idx = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * TAU;
      const n = 0.5 + 0.28 * Math.sin(a * 3 + L.seed) + 0.16 * Math.sin(a * 7 + L.seed * 1.9) +
        0.09 * Math.sin(a * 13 + L.seed * 2.7) + 0.06 * Math.sin(a * 23 + L.seed * 3.3);
      const k = Math.max(0.12, Math.min(1.15, n));
      const top = L.h + L.amp * k;
      const x = Math.cos(a) * L.r, z = Math.sin(a) * L.r;
      const o = i * 6, h = i * 2;
      pos[o] = x; pos[o + 1] = -30; pos[o + 2] = z;
      pos[o + 3] = x; pos[o + 4] = top; pos[o + 5] = z;
      // 높이 정규화 vH = y / top: 밑동(-30m)은 음수로 두어 지평선(y=0)에서 0, 능선 끝에서 1이 된다.
      // 예전 0..1 은 -30m 밑동 기준이라 지상에 보이는 부분이 전부 짙은 먹빛으로 차 검은 띠를 만들었다.
      hAttr[h] = -30 / Math.max(1, top); hAttr[h + 1] = 1;
      if (i < SEG) {
        const b = i * 2, t0 = b + 1, b2 = b + 2, t2 = b + 3;
        idx.push(b, b2, t0, t0, b2, t2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aH", new THREE.BufferAttribute(hAttr, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(L.ink) },
        uBottom: { value: new THREE.Color(0xcfe4f2) },
        uOpacity: { value: L.opacity },
        uLinearOut: skyUniforms.linearOut,
      },
      vertexShader: `attribute float aH; varying float vH;
        void main(){ vH = aH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uTop, uBottom; uniform float uOpacity, uLinearOut; varying float vH;
        void main(){
          float tH = clamp(vH, 0.0, 1.0);
          // 지평선 밑동은 안개색으로 녹아들고 능선으로 갈수록 먹빛이 된다 — 먼 지평선 검은 띠 제거.
          float k = smoothstep(0.16, 0.96, tH);
          vec3 col = mix(uBottom, uTop, k);
          if (uLinearOut > 0.5) col = pow(max(col, 0.0), vec3(2.2));
          gl_FragColor = vec4(col, (0.12 + 0.88 * k) * uOpacity);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -8 + li;
    horizonGroup.add(mesh);
    horizonRanges.push({ mesh, mat, def: L });
  }
}
const _hrColor = new THREE.Color(), _hrHaze = new THREE.Color(), _hrFog = new THREE.Color();

// ---------- 길잡이 바람 결 (고스트 오브 쓰시마식 디제틱 유도) ----------
// 진행 중인 주이야기/의뢰 목적지 방향으로 바람 줄무늬와 꽃잎이 살짝 흐른다.
// 목적지가 없으면 산들바람만 남는다. main.js가 guide={x,z}를 넘겨준다.
const STREAK_COUNT = 28;
const streakTexture = canvasTextureWithRepaint(16, 128, (g) => {
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.35, "rgba(255,255,255,.5)");
  grad.addColorStop(0.7, "rgba(255,255,255,.85)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 16, 128);
});
const streakGeo = new THREE.PlaneGeometry(0.16, 3.4);
streakGeo.rotateX(-Math.PI / 2);
const streakMat = new THREE.MeshBasicMaterial({
  map: streakTexture, color: 0xfff6e2, transparent: true, opacity: 0,
  depthWrite: false, side: THREE.DoubleSide, fog: false,
});
const windStreaks = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
windStreaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
windStreaks.frustumCulled = false;
windStreaks.visible = false;
windStreaks.renderOrder = 1;
scene.add(windStreaks);
const streakSeed = [];
for (let i = 0; i < STREAK_COUNT; i++)
  streakSeed.push({ x: (Math.random() - 0.5) * 40, z: (Math.random() - 0.5) * 40,
    y: 0.35 + Math.random() * 1.9, spd: 6 + Math.random() * 5,
    len: 0.7 + Math.random() * 0.8, w: 0.7 + Math.random() * 0.8 });
const streakDummy = new THREE.Object3D();
let guideK = 0, guideX = 1, guideZ = 0.15;

let effectsTime = 0;
export function updateEffects(dt, playerPos, night, dawnDusk, fireflyActivity = 1, guide = null) {
  effectsTime += dt;
  const t = effectsTime;
  skyDome.position.copy(camera.position);
  skyUniforms.time.value = effectsTime;
  // 길잡이 바람 방향 부드럽게 전환 (목적지 방향 → 없으면 산들바람)
  if (guide && (guide.x || guide.z)) {
    guideX += (guide.x - guideX) * Math.min(1, dt * 2.2);
    guideZ += (guide.z - guideZ) * Math.min(1, dt * 2.2);
    guideK += (1 - guideK) * Math.min(1, dt * 1.6);
  } else {
    guideK += (0 - guideK) * Math.min(1, dt * 0.8);
  }
  const gLen = Math.hypot(guideX, guideZ) || 1;
  const gjx = guideX / gLen, gjz = guideZ / gLen;
  const wrap44 = (v) => ((v % 44) + 44) % 44;
  // 꽃잎: 플레이어 주변 44m 상자 안에서 떨어지며 흔들린다 (상자는 플레이어를 따라간다)
  // 길잡이 바람이 있으면 바람결을 따라 목적지 쪽으로 조금 더 실려 간다.
  {
    const pos = petals.geometry.attributes.position, n = QUALITY.petals;
    petals.geometry.setDrawRange(0, n);
    const pwx = 0.7 + gjx * 3.2 * guideK, pwz = 0.15 + gjz * 3.2 * guideK;
    for (let i = 0; i < n; i++) {
      const s = petalSeed[i];
      const y = 9 - ((s.y * 9 + t * s.fall) % 9);
      pos.setXYZ(i,
        playerPos.x + wrap44(s.x * 44 + t * pwx) - 22 + Math.sin(t * s.sway + s.ph) * 1.2,
        playerPos.y + y,
        playerPos.z + wrap44(s.z * 44 + t * pwz) - 22 + Math.cos(t * s.sway * 0.8 + s.ph) * 1.2);
    }
    pos.needsUpdate = true;
    petals.material.opacity = 0.55 * (1 - night * 0.75);
  }
  // 바람 줄무늬: 길잡이 방향으로 흐르는 옅은 바람 결 (목적지가 있을 때만)
  {
    const show = guideK > 0.02 && night < 0.85;
    windStreaks.visible = show;
    streakMat.opacity = 0.34 * guideK * (1 - night * 0.55);
    if (show) {
      const rotY = Math.atan2(gjx, gjz);
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = streakSeed[i];
        s.x += gjx * s.spd * dt * (0.35 + 0.65 * guideK);
        s.z += gjz * s.spd * dt * (0.35 + 0.65 * guideK);
        if (s.x > 20) s.x -= 40; else if (s.x < -20) s.x += 40;
        if (s.z > 20) s.z -= 40; else if (s.z < -20) s.z += 40;
        streakDummy.position.set(playerPos.x + s.x, playerPos.y + s.y + Math.sin(t * 1.7 + i) * 0.12,
          playerPos.z + s.z);
        streakDummy.rotation.set(0, rotY, 0);
        streakDummy.scale.set(s.w, 1, s.len);
        streakDummy.updateMatrix();
        windStreaks.setMatrixAt(i, streakDummy.matrix);
      }
      windStreaks.instanceMatrix.needsUpdate = true;
    }
  }
  // 수묵 원경 산맥: 카메라를 따라다니며 하늘 지평선 연무색에 밑동을 맞춘다
  horizonGroup.position.set(camera.position.x, 0, camera.position.z);
  {
    const nightF = skyUniforms.night.value;
    const horizon = skyUniforms.horizonColor.value, sunC = skyUniforms.sunColor.value;
    // 짙은 안개·폭우·눈·황사(#5230): fog:false 셰이더인 원경 링을 안개색으로 녹여
    // 화면 상단에 진한 먼 산 띠가 남지 않게 한다. 맑은 날(veil 0)은 기존 수묵 풍경 그대로.
    const veil = Math.max(0, Math.min(1, skyUniforms.fogVeil ? skyUniforms.fogVeil.value : 0));
    // 원경 산맥 밑동은 날씨와 무관하게 그 순간의 안개색(scene.fog.color)에 잇는다 —
    // 먼 지형이 안개 속으로 사라지는 색과 같아야 지평선에 검은 띠가 남지 않는다.
    _hrFog.copy(scene.fog.color).convertLinearToSRGB();
    _hrHaze.copy(horizon).lerp(
      _hrColor.copy(horizon).lerp(sunC, 0.18 * skyUniforms.sunGlow.value).multiplyScalar(1.08),
      0.32 * (1 - nightF));
    for (const r of horizonRanges) {
      const u = r.mat.uniforms;
      u.uBottom.value.copy(_hrHaze).lerp(_hrFog, Math.max(0.82, veil));
      if (veil > 0.001) u.uBottom.value.copy(_hrFog);
      _hrColor.setHex(r.def.ink).lerp(horizon, r.def.mix);
      if (nightF > 0.01) _hrColor.multiplyScalar(1 - nightF * 0.68);
      if (dawnDusk > 0.01) _hrColor.lerp(sunC, Math.min(0.35, dawnDusk * 0.22));
      if (veil > 0.001) _hrColor.lerp(_hrFog, veil);
      u.uTop.value.copy(_hrColor);
      u.uOpacity.value = r.def.opacity * (1 - nightF * 0.12) * (1 - veil);
    }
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
  // 반딧불: 밤에 풀숲·물가 근처에서 천천히 떠오른다
  {
    const pos = fireflies.geometry.attributes.position, n = QUALITY.fireflies;
    fireflies.geometry.setDrawRange(0, n);
    fireflies.visible = night > 0.08 && fireflyActivity > 0 && n > 0;
    fireflies.material.opacity = 0.85 * night * fireflyActivity;
    if (fireflies.visible) for (let i = 0; i < n; i++) {
      const s = fireflySeed[i];
      const x = playerPos.x + ((s.x * 34 + t * s.dx) % 34) - 17 + Math.sin(t * s.sway + s.ph) * 1.1;
      const z = playerPos.z + ((s.z * 34 + t * s.dz) % 34) - 17 + Math.cos(t * s.sway * 0.8 + s.ph) * 1.1;
      if (waterAt(x, z)) { pos.setXYZ(i, x, -999, z); continue; }
      const gy = Math.max(groundHeight(x, z, playerPos.y + 2), playerPos.y - 0.8);
      pos.setXYZ(i, x, gy + 0.45 + s.h + Math.sin(t * 1.3 + s.ph2) * 0.35, z);
    }
    pos.needsUpdate = true;
  }
  // 안개: 새벽·황혼·밤에 짙어진다
  mistMaterial.opacity = 0.065 * Math.max(dawnDusk, night * 0.7); // 땅안개는 옅게 (화면이 뿌예지지 않게)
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
  configurePost(level);
  skyUniforms.linearOut.value = isPostEnabled() ? 1 : 0;
  setNormalMapping(level !== "low");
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
// 그림자 초점을 텍셀 크기에 맞춰 고정 격자로 스냅한다. 플레이어가 움직일 때
// 섀도우 맵 샘플이 반텍셀씩 흔들려 생기는 그림자 떨림을 줄인다.
const _shadowRight = new THREE.Vector3(), _shadowUp = new THREE.Vector3();
const _WORLD_UP = new THREE.Vector3(0, 1, 0);
export function snapShadowFocus(out, x, y, z, sunDir) {
  const texel = (QUALITY.shadowExtent * 2) / Math.max(1, QUALITY.shadowMap);
  _shadowRight.crossVectors(_WORLD_UP, sunDir);
  if (_shadowRight.lengthSq() < 1e-6) _shadowRight.set(1, 0, 0);
  else _shadowRight.normalize();
  _shadowUp.crossVectors(sunDir, _shadowRight).normalize();
  const r = x * _shadowRight.x + y * _shadowRight.y + z * _shadowRight.z;
  const u = x * _shadowUp.x + y * _shadowUp.y + z * _shadowUp.z;
  const f = x * sunDir.x + y * sunDir.y + z * sunDir.z;
  const qr = Math.round(r / texel) * texel;
  const qu = Math.round(u / texel) * texel;
  const qf = Math.round(f / texel) * texel;
  return out.set(
    _shadowRight.x * qr + _shadowUp.x * qu + sunDir.x * qf,
    _shadowRight.y * qr + _shadowUp.y * qu + sunDir.y * qf,
    _shadowRight.z * qr + _shadowUp.z * qu + sunDir.z * qf);
}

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
// ---------- 렌더 예산 계측 ----------
// 하네스/디버그용: 실제 renderer.info가 있으면 렌더 패스 합계를, 없으면
// 가시 오브젝트 기준 추정치를 준다. 매 프레임 비용을 줄이려 30프레임마다 갱신.
export let frameStats = null;
let statsFrame = 0;
export function computeRenderStats() {
  const out = { drawCalls: 0, triangles: 0, meshes: 0, instancedMeshes: 0,
    instances: 0, shadowCasters: 0, sprites: 0, points: 0 };
  scene.traverseVisible((o) => {
    if (o.isMesh) {
      const n = o.isInstancedMesh ? o.count : 1;
      out.drawCalls++; out.meshes++;
      if (o.isInstancedMesh) { out.instancedMeshes++; out.instances += o.count; }
      const geo = o.geometry;
      if (geo) {
        const verts = geo.index ? geo.index.count
          : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
        out.triangles += Math.floor(verts / 3) * n;
      }
      if (o.castShadow) out.shadowCasters++;
    } else if (o.isSprite) { out.drawCalls++; out.sprites++; }
    else if (o.isPoints) { out.drawCalls++; out.points++; }
    else if (o.isLine) { out.drawCalls++; }
  });
  const info = renderer.info && renderer.info.render;
  out.rendererCalls = info && Number.isFinite(info.calls) ? info.calls : null;
  out.rendererTriangles = info && Number.isFinite(info.triangles) ? info.triangles : null;
  return out;
}
export function updateRenderStats(force = false) {
  if (!force && ++statsFrame % 30 !== 0) return frameStats;
  frameStats = computeRenderStats();
  return frameStats;
}
applyQuality(initialQuality());

export function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

// 스타일라이즈드 로우폴리 셰이딩: flatShading으로 면이 또렷하게 갈리고,
// 약한 specular로 재질감이 산다. 정점 그라데이션으로 AO(아래쪽 그늘)를 흉내 낸다.
const _matCache = new Map();
export const mat = (c, vertex = false) => {
  const key = c + "|" + (vertex ? 1 : 0);
  if (!_matCache.has(key)) {
    if (_matCache.size > 600) _matCache.clear(); // 무한 성장 방지 (살아 있는 메시는 참조 유지)
    const m = new THREE.MeshPhongMaterial({
      color: c, flatShading: true, vertexColors: vertex, shininess: 7, specular: 0x1e1e26,
    });
    m.userData.sharedMat = true; // 가림 반투명 시 복제해서 쓴다
    _matCache.set(key, m);
  }
  return _matCache.get(key);
};
// 스스로 빛나는 재질 (창호 불빛·등롱): 낮에는 은은하게, 밤에는 따뜻하게
const _glowCache = new Map();
const _glowMats = new Set();
const _glowWarm = new THREE.Color(0xffa64a);
let _glowNight = 0;
const _glowTmp = new THREE.Color();
function applyGlowMaterial(m) {
  const t = Math.max(0, Math.min(1, _glowNight));
  m.emissiveIntensity = m.userData.glowBase * (0.3 + 0.85 * t);
  _glowTmp.setHex(m.userData.glowHex).lerp(_glowWarm, t * 0.35);
  m.emissive.copy(_glowTmp);
}
export const glowMat = (c, intensity = 0.85) => {
  const key = c + "|" + intensity;
  let m = _glowCache.get(key);
  if (!m) {
    m = new THREE.MeshPhongMaterial({
      color: c, emissive: c, emissiveIntensity: intensity, flatShading: true,
    });
    m.userData.sharedMat = true;
    m.userData.glowBase = intensity;
    m.userData.glowHex = c;
    applyGlowMaterial(m);
    _glowCache.set(key, m);
    _glowMats.add(m);
  }
  return m;
};
export function updateGlowMaterials(night = 0) {
  const t = Math.max(0, Math.min(1, night));
  if (Math.abs(t - _glowNight) < 0.005) return;
  _glowNight = t;
  for (const m of _glowMats) applyGlowMaterial(m);
}
export function glowMaterialState() {
  const first = _glowMats.values().next().value;
  return {
    count: _glowMats.size, night: _glowNight,
    intensity: first ? first.emissiveIntensity : 0,
    emissive: first ? first.emissive.getHex() : 0,
  };
}
// 정점 색상 그라데이션: 아래 어둡게(AO), 위 밝게. 지면 패치 노이즈에도 쓴다.
export function addVertexGradient(geo, bottom = 0.76, top = 1.06) {
  const pos = geo.attributes.position;
  geo.computeBoundingBox();
  const minY = geo.boundingBox.min.y, maxY = geo.boundingBox.max.y;
  const span = Math.max(0.001, maxY - minY);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    const v = bottom + (top - bottom) * t * t;
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}
// 지면 패치: 큰 명암 덩어리를 정점 색상으로 (텍스처 반복이 눈에 안 띄게)
export function addGroundPatch(geo, seed = 1, amp = 0.16) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const blobs = [];
  for (let i = 0; i < 26; i++) blobs.push([rnd(), rnd(), 0.1 + rnd() * 0.24, (rnd() - 0.5) * 2]);
  geo.computeBoundingBox();
  const bb = geo.boundingBox, sx = Math.max(0.001, bb.max.x - bb.min.x),
    sy = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - bb.min.x) / sx, v = (pos.getY(i) - bb.min.y) / sy;
    let n = 0;
    for (const [bx, by, br, bv] of blobs) {
      const d = Math.hypot(u - bx, v - by);
      if (d < br) n += bv * (1 - d / br) ** 2;
    }
    const c = Math.max(0.72, Math.min(1.14, 1 + n * amp));
    col[i * 3] = c; col[i * 3 + 1] = c * (1 + n * 0.03); col[i * 3 + 2] = c * (1 - n * 0.04);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}
// geom.js의 Part → BufferGeometry (정점색은 이미 linear)
export function partToGeometry(part) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(part.pos), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(part.nor), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(part.col), 3));
  geo.setIndex(new THREE.BufferAttribute(part.pos.length / 3 > 65535
    ? new Uint32Array(part.idx) : new Uint16Array(part.idx), 1));
  return geo;
}
// 풀 포기(원점 = 밑동). 정점색은 명암만 담고 색은 재질이 정한다.
let tuftGeo = null;
export function tuftGeometry() {
  if (tuftGeo) return tuftGeo;
  const tuft = new Part();
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, r = 0.03 + (i % 3) * 0.05, h = 0.2 + ((i * 5) % 7) * 0.035;
    const dx = Math.cos(a), dz = Math.sin(a), w = 0.028;
    const at = (t, side) => [dx * (r + t * t * h * 0.55) - dz * side, h * t, dz * (r + t * t * h * 0.55) + dx * side];
    const up = [dx * 0.25, 1, dz * 0.25];
    tuft.leafTri(at(0, -w), at(0, w), at(0.6, w * 0.6), 0xa4a4a4, up);
    tuft.leafTri(at(0, -w), at(0.6, w * 0.6), at(1, 0), 0xf0f0f0, up);
  }
  tuftGeo = partToGeometry(tuft);
  tuftGeo.userData.shared = true;
  return tuftGeo;
}
export function tuftMaterial(color) {
  const m = new THREE.MeshLambertMaterial({ color, vertexColors: true });
  // 풀 포기: 밑동은 고정하고 잎 끝만 바람에 흔들리게 (인스턴스별 월드 위상)
  return applyWind(m, { amplitude: 0.075, frequency: 1.55, minY: 0, maxY: 0.32, cross: 0.45 });
}
// kind(선택): textures.js 절차 텍스처 종류. 반복 수는 상자 실제 크기로 계산한다.
const _boxGeoCache = new Map(), _cylGeoCache = new Map();
function boxGeo(w, h, d) {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
  if (!_boxGeoCache.has(key)) {
    if (_boxGeoCache.size > 900) _boxGeoCache.clear();
    const geo = addVertexGradient(new THREE.BoxGeometry(w, h, d), h > 1.2 ? 0.72 : 0.86, 1.05);
    geo.userData.shared = true;
    _boxGeoCache.set(key, geo);
  }
  return _boxGeoCache.get(key);
}
function cylGeo(rt, rb, h, seg) {
  const key = `${rt.toFixed(3)}|${rb.toFixed(3)}|${h.toFixed(2)}|${seg}`;
  if (!_cylGeoCache.has(key)) {
    if (_cylGeoCache.size > 600) _cylGeoCache.clear();
    const geo = addVertexGradient(new THREE.CylinderGeometry(rt, rb, h, seg), 0.78, 1.05);
    geo.userData.shared = true;
    _cylGeoCache.set(key, geo);
  }
  return _cylGeoCache.get(key);
}
export function box(w, h, d, c, x, y, z, parent = M.chunkGroup, kind = null) {
  let material;
  if (kind) {
    const tile = TEXTURE_TILE_METERS[kind] || 3;
    const flat = h < 0.35; // 지붕판·길·바닥은 윗면(w×d) 기준
    material = texturedMat(kind, c,
      (flat ? w : Math.max(w, d)) / tile,
      (flat ? d : h) / tile, true);
  } else material = mat(c, true);
  const geo = boxGeo(w, h, d);
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
// 바람에 흔들리는 천/깃발 상자. 지오메트리는 공용 박스 캐시, 재질은 wind.js 캐시.
export function windBox(w, h, d, c, x, y, z, parent = M.chunkGroup, opts = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), windMat(c, {
    vertexColors: true, amplitude: 0.16, frequency: 1.35,
    minY: -(h / 2) * 0.92, maxY: (h / 2) * 0.92, cross: 0.7, ...opts,
  }));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
export function cyl(rt, rb, h, c, x, y, z, parent = M.chunkGroup, seg = 10, kind = null) {
  const material = kind
    ? texturedMat(kind, c, (2 * Math.PI * Math.max(rt, rb)) / (TEXTURE_TILE_METERS[kind] || 3),
        h / (TEXTURE_TILE_METERS[kind] || 3), true)
    : mat(c, true);
  const geo = cylGeo(rt, rb, h, seg);
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
const _labelCache = new Map();
// label(text, color, opts) — 기본은 기존 1줄 배지 그대로. 2줄 이름표(이름 + 직함)는
//   text 에 "\n" 이 있거나 opts.sub 가 있을 때만 그린다 (예: label("혜오", "#ffe9a8", { sub: "지객승" })).
//   1줄: 이름(굵게, color) / 2줄: 직함(작게, 은은한 연금색 · maxWidth 로 넘침 방지).
//   간판·표지판의 단줄 label("소림 매화장") 은 모양·크기 그대로 보존한다.
export function label(text, color = "#fff", opts = null) {
  let line1 = String(text ?? "");
  let sub = opts && opts.sub != null ? String(opts.sub).trim() : "";
  if (line1.includes("\n")) { const parts = line1.split("\n"); line1 = parts[0]; if (!sub) sub = (parts[1] || "").trim(); }
  if (sub && sub === line1) sub = "";
  const twoLine = !!sub;
  const cacheKey = twoLine ? `${line1}|${color}|sub:${sub}` : `${line1}|${color}`;
  // 2줄 배지만 컴팩트: 가로 1.70→1.55, 세로 0.42→0.485 (캔버스 512×160 = 비율 3.2 그대로, 글자도 12% 작게).
  // 배지 폭 tw 를 내용에 맞춰 타이트하게(+34, 상한 456) 잘라, 1.5m 안에 붙어 선 두 NPC 의 2줄 이름표가 덜 겹친다.
  // 1줄 간판·표지판은 기존 1.70×0.42·512×128 그대로(무변경).
  const scaleX = twoLine ? 1.55 : 1.7;
  const scaleY = twoLine ? 0.485 : 0.42;
  if (_labelCache.has(cacheKey)) {
    const sp = new THREE.Sprite(_labelCache.get(cacheKey));
    sp.scale.set(scaleX, scaleY, 1); sp.userData.sharedAsset = true; return sp;
  }
  const tex = twoLine
    ? canvasTextureWithRepaint(512, 160, (g) => {
      g.textAlign = "center";
      g.font = "bold 52px 'Malgun Gothic', sans-serif";
      const w1 = g.measureText(line1).width;
      g.font = "600 30px 'Malgun Gothic', sans-serif";
      const w2 = g.measureText(sub).width;
      const tw = Math.min(456, Math.max(w1, w2) + 34);
      g.fillStyle = "rgba(24,16,10,.64)";
      g.beginPath();
      if (g.roundRect) g.roundRect((512 - tw) / 2, 8, tw, 144, 18);
      else g.rect((512 - tw) / 2, 8, tw, 144);
      g.fill();
      g.strokeStyle = "rgba(217,177,61,.7)"; g.lineWidth = 3; g.stroke();
      g.fillStyle = color; g.font = "bold 52px 'Malgun Gothic', sans-serif";
      g.fillText(line1, 256, 64, 448);
      g.fillStyle = "rgba(240,224,185,.92)"; g.font = "600 30px 'Malgun Gothic', sans-serif";
      g.fillText(sub, 256, 114, 432);
    })
    : canvasTextureWithRepaint(512, 128, (g) => {
      g.font = "bold 62px 'Malgun Gothic', sans-serif"; g.textAlign = "center";
      g.fillStyle = "rgba(24,16,10,.62)";
      const tw = Math.min(480, g.measureText(line1).width + 56);
      g.beginPath();
      if (g.roundRect) g.roundRect((512 - tw) / 2, 18, tw, 92, 16);
      else g.rect((512 - tw) / 2, 18, tw, 92);
      g.fill();
      g.strokeStyle = "rgba(217,177,61,.75)"; g.lineWidth = 3; g.stroke();
      g.fillStyle = color; g.fillText(line1, 256, 84);
    });
  tex.anisotropy = 4; tex.encoding = THREE.sRGBEncoding;
  const material = new THREE.SpriteMaterial({ map: tex, depthTest: false });
  material.userData.sharedMat = true;
  _labelCache.set(cacheKey, material);
  const sp = new THREE.Sprite(material);
  sp.scale.set(scaleX, scaleY, 1); sp.userData.sharedAsset = true; return sp;
}
// 간판 널: 나무판에 글씨를 새긴 듯한 텍스처 (세로 간판 지원)
const _signCache = new Map();
export function signBoard(text, w = 2.6, h = 0.72, vertical = false) {
  const cacheKey = text + "|" + (vertical ? "v" : "h");
  if (!_signCache.has(cacheKey)) _signCache.set(cacheKey, makeSignMaterial(text, vertical));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), _signCache.get(cacheKey));
  m.castShadow = true; m.userData.sharedAsset = true;
  return m;
}
export function addInnPlaque(holder, text) {
  const board = signBoard(text, 2.72, 0.54);
  board.position.set(0, 3.17, 5.93);
  board.userData.keepWithAsset = true;
  holder.add(board);
}
function makeSignMaterial(text, vertical) {
  const W = vertical ? 160 : 640, H = vertical ? 640 : 176;
  const tex = canvasTextureWithRepaint(W, H, (g) => {
    g.fillStyle = "#3a2818"; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { // 나무결
      g.fillStyle = `rgba(${90 + Math.random() * 60},${60 + Math.random() * 40},30,${0.12 + Math.random() * 0.2})`;
      if (vertical) g.fillRect(Math.random() * W, 0, 2, H);
      else g.fillRect(0, Math.random() * H, W, 2);
    }
    g.strokeStyle = "#d9b13d"; g.lineWidth = 7;
    g.strokeRect(10, 10, W - 20, H - 20);
    g.strokeStyle = "rgba(217,177,61,.45)"; g.lineWidth = 2;
    g.strokeRect(22, 22, W - 44, H - 44);
    g.fillStyle = "#f2d98a"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,.8)"; g.shadowBlur = 3; g.shadowOffsetY = 3;
    if (vertical) {
      const chars = [...text].slice(0, 5);
      g.font = "bold 104px 'Malgun Gothic', serif";
      chars.forEach((ch, i) =>
        g.fillText(ch, W / 2, (H / (chars.length + 0.4)) * (i + 0.72)));
    } else {
      let size = 104;
      g.font = `bold ${size}px 'Malgun Gothic', serif`;
      while (g.measureText(text).width > W - 90 && size > 40) {
        size -= 8; g.font = `bold ${size}px 'Malgun Gothic', serif`;
      }
      g.fillText(text, W / 2, H / 2 + 4);
    }
  });
  tex.anisotropy = 8; tex.encoding = THREE.sRGBEncoding;
  const material = new THREE.MeshPhongMaterial({ map: tex, shininess: 10 });
  material.userData.sharedMat = true;
  return material;
}
