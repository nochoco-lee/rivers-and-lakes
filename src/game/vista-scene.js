// vista-scene.js — 절경 조망(16절) Three.js 연출 + HUD 절경 스크린샷 모드
//  · 날씨 안개(scene.fog.density)와 원경 수묵 산맥 휘장(skyUniforms.fogVeil)을
//    조망 blend에 맞춰 부드럽게 걷는다 — 해제/이탈 시 updateSky가 매 프레임
//    원래 날씨 값으로 되돌리므로 100% 원복된다(이 모듈은 배율만 곱한다).
//  · 발아래 운해(雲海) 띠: 새 텍스처 0장, 절차적 알파 그라데이션 셰이더 평면 2장.
//    조망이 꺼지면 group.visible=false → 드로우콜 0.
//  · 정지 감상 중 카메라 완만한 줌아웃(FOV +9°) — 사용자가 시점을 움직이면 즉시 양보.
//  · HUD 절경 스크린샷 모드(photoMode): body.vista-photo 로 HUD를 전부 숨기고
//    화면 아무 곳이나 탭하면 즉시 복귀. 전투·피격·쓰러짐·이동·조망 해제 시 자동 복귀.
import { scene, camera, skyUniforms } from "./scene.js";
import { $ } from "./dom.js";
import { S } from "./state.js";
import { updateVistaHud } from "./ui.js";
import {
  VISTA_POINTS, vistaPhaseOf, vistaBannerFor, computeVistaFogFactor, vistaWeatherGate, vistaPointById,
} from "./vista-core.js";

// ---------- 1. 안개·원경 휘장 개방 ----------
/**
 * updateSky()가 계산한 이번 프레임 날씨 안개 위에 조망 배율을 곱한다.
 * blend=0이면 아무것도 하지 않는다(기존 날씨 안개 100% 그대로).
 * @returns {number} 적용한 안개 배율(1 = 미적용)
 */
export function applyVistaAtmosphere(blend, weather) {
  const factor = computeVistaFogFactor(blend, weather);
  if (factor >= 0.9995) return 1;
  scene.fog.density *= factor;
  if (skyUniforms.fogVeil) skyUniforms.fogVeil.value *= factor;
  return factor;
}

// ---------- 2. 절차적 운해 띠(새 텍스처 0장) ----------
const CLOUD_VERT = `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const CLOUD_FRAG = `
  uniform float uTime, uOpacity, uScale, uDrift, uLinearOut;
  uniform vec3 uColor, uShade;
  varying vec2 vUv;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(13.7, 7.1); a *= 0.5; }
    return v;
  }
  void main() {
    // 세계 xz 좌표를 그대로 쓴다 — 구름이 바닥에 붙어 있고 바람에 천천히 흘러간다.
    vec2 p = (vec2(vWorld.x, vWorld.z) + vec2(uTime * 2.4 * uDrift, 0.0)) * uScale;
    float n = fbm(p + vec2(0.0, uTime * 0.03 * uDrift));
    float n2 = fbm(p * 1.9 + vec2(11.3, 4.7) + vec2(uTime * 0.06 * uDrift, 0.0));
    float shape = n * 0.68 + n2 * 0.32;
    // 4옥타브 fbm은 값이 0.5 근처(p25~p75 = 0.40~0.54)에 몰리므로 좁은 문턱으로
    // 구름 덩어리와 틈을 뚜렷이 가른다. 세부 결(wisp)이 덩어리 안쪽을 한 번 더 갈라낸다.
    float puff = smoothstep(0.445, 0.505, shape);
    float wisp = smoothstep(0.43, 0.50, n2);
    float cloud = puff * (0.35 + 0.65 * wisp);
    // 평면 사각형 경계를 부드럽게 지운다: 먼 쪽은 길게, 보는 쪽(uv.x=1)은 건물 뒤라 짧게.
    float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.972, vUv.x);
    float edgeZ = smoothstep(0.0, 0.11, vUv.y) * smoothstep(1.0, 0.89, vUv.y);
    float alpha = clamp(cloud * edgeX * edgeZ * uOpacity, 0.0, 0.9);
    if (alpha < 0.004) discard;
    // 빛받은 꼭대기는 흰색, 가장자리·골은 청회빛 그늘 — shape로 음영을 정해 입체감을 준다.
    vec3 col = mix(uShade, uColor, smoothstep(0.36, 0.54, shape));
    if (uLinearOut > 0.5) col = pow(max(col, 0.0), vec3(2.2));
    gl_FragColor = vec4(col, alpha);
  }
`;

let cloudGroup = null;
let cloudAnchorId = null;
let cloudBaseY = null;
const cloudLayers = [];
let cloudTime = 0;
const _cloudHi = new THREE.Color(), _cloudLo = new THREE.Color(), _cloudTmp = new THREE.Color();

function buildCloudSea(point, baseY) {
  if (cloudGroup) {
    scene.remove(cloudGroup);
    for (const l of cloudLayers) { l.mesh.geometry.dispose(); l.mesh.material.dispose(); }
    cloudLayers.length = 0;
  }
  cloudGroup = new THREE.Group();
  cloudGroup.name = "vista-cloud-sea";
  const a = point.anchor;
  // point.anchor.y는 거점 로컬 고도라 실제 월드 y에는 거점 기준고도(hubBaseY)를 더한다.
  cloudBaseY = baseY;
  for (const def of point.cloud.layers) {
    const geo = new THREE.PlaneGeometry(def.depth, def.width, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xfff4e0) },
      uShade: { value: new THREE.Color(0xb9c8da) },
      uScale: { value: def.scale },
      uDrift: { value: def.drift },
      uLinearOut: skyUniforms.linearOut,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG,
      // FrontSide: 평면 법선이 +y라 발코니(위)에서만 보인다 — 반투명 양면 렌더의 2패스(드로우콜 2배)를 피한다
      transparent: true, depthWrite: false, depthTest: true, side: THREE.FrontSide, fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    // 시선(-x) 방향으로 depth 만큼 펼친다: 앞쪽 가장자리가 건물 뒤(발코니 안쪽)에 걸쳐
    // 보는 쪽 경계가 드러나지 않는다.
    mesh.position.set(a.x - def.ahead, baseY + a.y - def.dropY, a.z);
    mesh.rotation.y = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.renderOrder = 3;
    mesh.visible = false;
    cloudGroup.add(mesh);
    cloudLayers.push({ mesh, uniforms, def });
  }
  scene.add(cloudGroup);
  cloudAnchorId = point.id;
  cloudTime = 0;
}

function cloudPalette(info) {
  const night = Math.max(0, Math.min(1, Number(info.night) || 0));
  const dawnDusk = Math.max(0, Math.min(1, Number(info.dawnDusk) || 0));
  const horizon = skyUniforms.horizonColor.value;
  const sun = skyUniforms.sunColor.value;
  // 낮: 한지처럼 따뜻한 흰 구름 + 청회빛 그늘 · 새벽/노을: 해빛을 머금은 적금 · 밤: 달빛 청회색
  _cloudHi.setHex(0xfafcff).lerp(horizon, 0.12);
  _cloudHi.lerp(sun, 0.55 * dawnDusk);
  _cloudLo.copy(_cloudHi).multiplyScalar(0.36).lerp(_cloudTmp.setHex(0x4f7fc8), 0.62);
  if (night > 0.01) {
    _cloudHi.lerp(_cloudTmp.setHex(0x9db1d0), night * 0.7).multiplyScalar(1 - night * 0.52);
    _cloudLo.setHex(0x1b2740).lerp(_cloudTmp.setHex(0x33486b), 0.4);
  }
  return { hi: _cloudHi, lo: _cloudLo };
}

function updateVistaCloudSea(dt, blend, info) {
  if (!cloudGroup && !(blend > 0.004)) return false; // 조망 전에는 운해 메시를 아예 만들지 않는다
  const point = info.point || VISTA_POINTS[0];
  if (!point || !point.cloud) { if (cloudGroup) cloudGroup.visible = false; return false; }
  if (!cloudGroup || cloudAnchorId !== point.id || cloudBaseY !== (S.hubBaseY || 0)) {
    buildCloudSea(point, S.hubBaseY || 0);
  }
  const visible = blend > 0.004;
  cloudGroup.visible = visible;
  if (!visible) return false;
  cloudTime += Number.isFinite(dt) && dt > 0 ? dt : 0;
  const total = Number.isFinite(Number(info.gameMin)) ? Number(info.gameMin) : 0;
  const hour = (((total % 1440) + 1440) % 1440) / 60;
  const phase = vistaPhaseOf(hour);
  const phaseMul = phase === "dawn" ? 1.15 : phase === "sunset" ? 1.1 : phase === "night" ? 0.78 : 0.85;
  const mood = 0.6 + 0.4 * vistaWeatherGate(info.weatherKind);
  const pal = cloudPalette(info);
  for (const l of cloudLayers) {
    l.uniforms.uTime.value = cloudTime;
    l.uniforms.uOpacity.value = l.def.opacity * blend * phaseMul * mood;
    l.uniforms.uColor.value.copy(pal.hi);
    l.uniforms.uShade.value.copy(pal.lo);
    l.mesh.visible = true;
  }
  return true;
}

// ---------- 3. 카메라 완만한 줌아웃(FOV) ----------
export const VISTA_BASE_FOV = 58;
export const VISTA_FOV_BOOST = 9; // 정지 감상 시 FOV 58 → 67 완만한 줌아웃
export const VISTA_CAM_YIELD_SEC = 2.4; // 사용자 시점 조작 뒤 자동 줌아웃을 멈추는 시간
let camYield = 0, lastCamYaw = null, lastCamPitch = null, fovOffset = 0;

/**
 * 조망 중 카메라 FOV 보간. 사용자의 카메라 드래그(camYaw·camPitch 변화)가
 * 들어오면 즉시(같은 프레임에) 자동 줌아웃 목표를 0으로 되돌려 양보한다.
 */
export function applyVistaCamera(dt, cam, o) {
  if (!cam) return 0;
  const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  const yaw = o && Number.isFinite(o.camYaw) ? o.camYaw : 0;
  const pitch = o && Number.isFinite(o.camPitch) ? o.camPitch : 0;
  if (lastCamYaw !== null &&
      (Math.abs(yaw - lastCamYaw) > 1e-4 || Math.abs(pitch - lastCamPitch) > 1e-4)) {
    camYield = VISTA_CAM_YIELD_SEC;
  }
  lastCamYaw = yaw; lastCamPitch = pitch;
  camYield = Math.max(0, camYield - d);
  const blend = o && Number.isFinite(o.blend) ? Math.max(0, Math.min(1, o.blend)) : 0;
  const target = VISTA_FOV_BOOST * blend * Math.max(0, 1 - camYield / VISTA_CAM_YIELD_SEC);
  const diff = target - fovOffset;
  const rate = diff > 0 ? 5.0 : 14.0; // 열 때는 완만(9°/5°/s≈1.8초), 해제·양보는 즉시에 가깝게
  const maxStep = rate * d;
  fovOffset += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep;
  const nextFov = VISTA_BASE_FOV + fovOffset;
  if (Math.abs((cam.fov || 0) - nextFov) > 0.001) {
    cam.fov = nextFov;
    if (typeof cam.updateProjectionMatrix === "function") cam.updateProjectionMatrix();
  }
  return fovOffset;
}

// ---------- 4. HUD 절경 스크린샷 모드 ----------
let photoMode = false;
let photoAllowed = false;
let lastDom = { showBanner: false, name: "", poem: "", phaseLabel: "", showPhotoBtn: false, photoMode: false };

export const isVistaPhotoMode = () => photoMode;

export function setVistaPhotoMode(on) {
  const next = !!on && photoAllowed;
  if (next === photoMode) return photoMode;
  photoMode = next;
  return photoMode;
}

function bindPhotoDom() {
  if (typeof document === "undefined") return;
  const btn = $("vistaPhotoBtn");
  if (btn && btn.addEventListener) {
    btn.addEventListener("pointerdown", (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (e && e.stopPropagation) e.stopPropagation();
      if (photoAllowed && !photoMode) photoMode = true;
    });
  }
  const catcher = $("vistaPhotoCatcher");
  if (catcher && catcher.addEventListener) {
    catcher.addEventListener("pointerdown", (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (photoMode) photoMode = false; // 화면 아무 곳이나 탭 → 즉시 복귀
    });
  }
  addEventListener("keydown", (e) => {
    if (!photoMode) return;
    if (e.code === "Escape" || e.code === "Enter" || e.code === "Space") photoMode = false;
  });
}
bindPhotoDom();

/**
 * 매 프레임 조망 연출 갱신(main.syncMeshes에서 호출).
 * info: { blend(0..1), active, point, gameMin, weatherKind, night, dawnDusk,
 *         combat, downed, moving }
 */
export function updateVistaVisuals(dt, info) {
  const raw = Number(info && info.blend);
  const blend = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
  const point = info && info.point ? (typeof info.point === "string" ? vistaPointById(info.point) : info.point) : null;
  const active = !!(info && info.active && point);
  // 안전장치: 전투·피격·쓰러짐·이동·조망 해제 중엔 절경 스크린샷 모드를 즉시 끝낸다.
  photoAllowed = active && blend > 0.15;
  if (photoMode && (!photoAllowed || (info && (info.combat || info.downed || info.moving)))) photoMode = false;
  const fogFactor = applyVistaAtmosphere(blend, info && info.weatherKind);
  const cloudVisible = updateVistaCloudSea(dt, point ? blend : 0, info || {});
  const banner = active ? vistaBannerFor(point, info.gameMin) : null;
  const dom = {
    showBanner: !!banner,
    name: banner ? banner.name : "",
    poem: banner ? banner.poem : "",
    phaseLabel: banner ? banner.phaseLabel : "",
    showPhotoBtn: photoAllowed && !photoMode,
    photoMode,
  };
  if (dom.showBanner !== lastDom.showBanner || dom.name !== lastDom.name ||
      dom.poem !== lastDom.poem || dom.phaseLabel !== lastDom.phaseLabel ||
      dom.showPhotoBtn !== lastDom.showPhotoBtn || dom.photoMode !== lastDom.photoMode) {
    lastDom = dom;
    updateVistaHud(dom);
  }
  return { fogFactor, cloudVisible, photoMode };
}

/** ?test=1 검수 훅용 조망 연출 스냅숏. */
export function vistaSceneDebug() {
  return {
    photoMode,
    photoAllowed,
    fogDensity: Math.round(scene.fog.density * 1000000) / 1000000,
    fogVeil: skyUniforms.fogVeil ? Math.round(skyUniforms.fogVeil.value * 1000) / 1000 : 0,
    cloudVisible: !!(cloudGroup && cloudGroup.visible),
    cloudLayers: cloudGroup && cloudGroup.visible ? cloudLayers.length : 0,
    cloudY: cloudLayers.map((l) => Math.round(l.mesh.position.y * 100) / 100),
    cloudOpacity: cloudLayers.map((l) => Math.round(l.uniforms.uOpacity.value * 1000) / 1000),
    fov: Math.round((camera.fov || 0) * 100) / 100,
    fovOffset: Math.round(fovOffset * 100) / 100,
    camYield: Math.round(camYield * 100) / 100,
  };
}

/** 테스트/거점 전환용: 사진 모드 강제 해제. */
export function clearVistaPhotoMode() {
  photoMode = false;
}
