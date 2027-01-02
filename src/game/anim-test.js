// anim-test.js — 독립 애니메이션 테스트 모드 런타임 (/anim-test.html)
// 히어로 모델(hero_player_skinned.gltf) + core 및 anims_*.gltf 팩의 모든 클립을
// 무기(맨손/sword/dao/staff), 시점(대각선/정면/측면/뒤쪽 위), 속도, 반복, 스크럽,
// 타격 타이밍(hits[i].t) 플래시와 함께 즉시 검수한다.
import { loadSkinnedModel, loadClipPack, createRig, CORE_CLIP_PACK } from "./rig.js";
import { makeMaterials } from "./hero-materials.js";
import { WEAPONS, buildWeapon } from "./hero-weapons.js";
import { SWORD_CATALOG, SWORD_BY_ID } from "./sword-catalog.js";
import { DAO_CATALOG, DAO_BY_ID } from "./dao-catalog.js";
import { STAFF_CATALOG, STAFF_BY_ID } from "./staff-catalog.js";
import { SPEAR_CATALOG, SPEAR_BY_ID } from "./spear-catalog.js";
import { HIDDEN_WEAPON_CATALOG, HIDDEN_WEAPON_BY_ID } from "./hidden-weapon-catalog.js";
import { createHiddenWeaponInstancedMesh } from "./hidden-weapons-fx.js";
import { sampleHiddenVolley, HIDDEN_VOLLEY_MAX, hiddenVolleyProfile } from "./hidden-volley-rules.js";
import { ANIM_PACK_FILES, registerMartialAnimPacks } from "./martial-anim.js";
import { LIFE_PACK_NAME, registerLifeAnimPack } from "./life-anim.js";
import { buildLifePropMesh } from "./life-props.js";
import {
  resolveVfxProfile, getRangedIndicator, getVfxCounts, TIER_SPECS, VFX_PROFILES,
} from "./martial-vfx-rules.js";
import { createMartialVfx } from "./martial-vfx.js";
import {
  ANIM_CAMERA_FOV_DEG,
  clampAnimCameraDistance,
  createOrbitPointerTracker,
  defaultAnimCameraDistance,
} from "./anim-camera-controls.js";

const HERO_URL = new URL("../../assets/models/hero_player_skinned.gltf", import.meta.url).href;
const $ = (id) => document.getElementById(id);

const statusText = $("statusText");
const activeClipLabel = $("activeClipLabel");
const errBox = $("errBox");
const btnTogglePanel = $("btnTogglePanel");
const clipListEl = $("clipList");
const metaGridEl = $("metaGrid");
const hitsRowEl = $("hitsRow");
const hitToastEl = $("hitToast");
const btnPlay = $("btnPlay");
const btnRestart = $("btnRestart");
const btnLoop = $("btnLoop");
const speedSlider = $("speedSlider");
const speedVal = $("speedVal");
const timeReadout = $("timeReadout");
const scrubber = $("scrubber");
const markersEl = $("markers");
const tierBtnsEl = $("tierBtns");
const btnVfxToggle = $("btnVfxToggle");
const presetBtnsEl = $("presetBtns");
const vfxProfileBadge = $("vfxProfileBadge");
const vfxRangedBadge = $("vfxRangedBadge");
const vfxNeedleBadge = $("vfxNeedleBadge");
const vfxParticleBadge = $("vfxParticleBadge");
const vfxHud = $("vfxHud");
const swordSelect = $("swordSelect");
const daoSelect = $("daoSelect"), staffSelect = $("staffSelect"), spearSelect = $("spearSelect"), hiddenSelect = $("hiddenSelect");
const vfxHudName = $("vfxHudName");
const vfxHudRanged = $("vfxHudRanged");
const vfxHudParticles = $("vfxHudParticles");
const camDistSlider = $("camDistSlider");
const camDistVal = $("camDistVal");

const canvasWrap = $("canvasWrap");

function showError(label, err) {
  const msg = `${label}: ${err?.stack || err?.message || err}`;
  console.error(msg);
  if (errBox) {
    errBox.style.display = "block";
    errBox.textContent = msg;
  }
  if (statusText) statusText.textContent = label;
}

window.addEventListener("error", (e) => showError("실행 오류", e.error || e.message));
window.addEventListener("unhandledrejection", (e) => showError("비동기 오류", e.reason));

// 좁은 미리보기 창에서는 패널을 접은 상태로 시작해 캐릭터가 가려지지 않게 한다.
function syncInitialPanel() {
  const narrow = (window.innerWidth || 0) <= 860;
  document.body.classList.toggle("panel-collapsed", narrow);
  btnTogglePanel.textContent = narrow ? "목록 열기" : "목록 접기";
}
syncInitialPanel();
btnTogglePanel.addEventListener("click", () => {
  const collapsed = document.body.classList.toggle("panel-collapsed");
  btnTogglePanel.textContent = collapsed ? "목록 열기" : "목록 접기";
});

// ---------- Three.js 스튜디오 ----------
function viewSize() {
  const w = Math.max(1, canvasWrap.clientWidth || window.innerWidth || 800);
  const h = Math.max(1, canvasWrap.clientHeight || window.innerHeight || 600);
  return [w, h];
}
const [initW, initH] = viewSize();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2331);
scene.fog = new THREE.Fog(0x1b2331, 10, 26);

const camera = new THREE.PerspectiveCamera(ANIM_CAMERA_FOV_DEG, initW / initH, 0.05, 60);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(initW, initH);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if ("outputEncoding" in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
if ("toneMapping" in renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
}
canvasWrap.appendChild(renderer.domElement);
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  showError("WebGL 컨텍스트 손실", "화면을 새로고침 해주세요.");
});

// 3점 스튜디오 조명 (preview-rig.html 기준) — 정면·측면·후방 모두 또렷하게 보이게
scene.add(new THREE.HemisphereLight(0xdce6ff, 0x3b332b, 0.95));
const keyLight = new THREE.DirectionalLight(0xfff1da, 2.15);
keyLight.position.set(3.4, 5.4, 4.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 16;
keyLight.shadow.bias = -0.0005;
const sc = 2.6;
keyLight.shadow.camera.left = -sc; keyLight.shadow.camera.right = sc;
keyLight.shadow.camera.top = sc; keyLight.shadow.camera.bottom = -sc;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xa9c4ff, 0.95);
fillLight.position.set(-4.2, 2.6, 3.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffdfb6, 1.25);
rimLight.position.set(-2.4, 3.4, -4.6);
scene.add(rimLight);

const rearFill = new THREE.DirectionalLight(0x9bc2ff, 0.85);
rearFill.position.set(2.8, 2.2, -3.8);
scene.add(rearFill);

// 바닥 원형 단상 + 그리드
const stage = new THREE.Mesh(
  new THREE.CylinderGeometry(1.75, 1.85, 0.05, 64),
  new THREE.MeshStandardMaterial({ color: 0x323a4a, roughness: 0.82, metalness: 0.06 }),
);
stage.position.y = -0.025;
stage.receiveShadow = true;
scene.add(stage);

const stageRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.75, 0.012, 8, 96),
  new THREE.MeshBasicMaterial({ color: 0xc9a45a }),
);
stageRing.rotation.x = Math.PI / 2;
stageRing.position.y = 0.002;
scene.add(stageRing);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(10, 64),
  new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.95, metalness: 0.02 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.052;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(8, 16, 0x3f4e68, 0x263144);
grid.position.y = 0.001;
scene.add(grid);

// 타격 타이밍(hits[i].t) 시각화 충격파 링
const fxRingMat = new THREE.MeshBasicMaterial({ color: 0xe0b857, transparent: true, opacity: 0, side: THREE.DoubleSide });
const fxRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 48), fxRingMat);
fxRing.rotation.x = -Math.PI / 2;
fxRing.position.set(0, 0.016, 0.35);
scene.add(fxRing);

// 무공 경지별 공용 VFX 런타임(권법 장풍 · 화산 매화 · 무당 태극 · 만천화우 침 폭우)
const vfx = createMartialVfx(scene);

// ---------- 오빗 카메라 ----------
// 기본 거리는 화면 비율로 정한다. 세로 모바일에서는 기존 3.9m가 너무 가까워
// 캐릭터와 무기 궤적이 화면 밖으로 잘렸으므로, 동작 전체가 들어오는 거리에서 시작한다.
let cameraDistanceManual = false;
let activeCameraPreset = "iso";
const orbit = {
  yaw: 0.58,
  pitch: 0.22,
  dist: defaultAnimCameraDistance(initW / initH),
  targetY: 0.94,
  targetZ: 0,
};
const CAM_PRESETS = {
  iso: { yaw: 0.58, pitch: 0.22, targetY: 0.94, targetZ: 0 },
  front: { yaw: 0, pitch: 0.12, targetY: 0.94, targetZ: 0 },
  side: { yaw: Math.PI / 2, pitch: 0.14, targetY: 0.94, targetZ: 0 },
  rearAbove: { yaw: Math.PI + 0.14, pitch: 0.42, targetY: 0.96, targetZ: 0 },
  // 이펙트 뷰: 캐릭터를 왼쪽에 두고 정면(+Z) 파동이 화면 오른쪽으로 날아가는 구도
  fx: { yaw: -1.2, pitch: 0.3, minDist: 6.9, targetY: 0.95, targetZ: 0.8 },
};
function syncCameraDistanceUi() {
  if (camDistSlider) camDistSlider.value = String(orbit.dist);
  if (camDistVal) camDistVal.textContent = `${orbit.dist.toFixed(1)}m`;
}
function setCameraDistance(dist, { manual = true } = {}) {
  orbit.dist = clampAnimCameraDistance(dist);
  cameraDistanceManual = manual;
  syncCameraDistanceUi();
}
function applyCameraPreset(name) {
  const p = CAM_PRESETS[name];
  if (!p) return false;
  const [w, h] = viewSize();
  const framingDist = Math.max(defaultAnimCameraDistance(w / h), p.minDist || 0);
  activeCameraPreset = name;
  Object.assign(orbit, p);
  delete orbit.minDist;
  setCameraDistance(framingDist, { manual: false });
  updateCamera();
  for (const b of document.querySelectorAll("#camBtns button")) {
    b.classList.toggle("on", b.dataset.cam === name);
  }
  return true;
}
function updateCamera() {
  orbit.dist = clampAnimCameraDistance(orbit.dist);
  const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
  const tz = orbit.targetZ || 0;
  camera.position.set(
    Math.sin(orbit.yaw) * cp * orbit.dist,
    orbit.targetY + sp * orbit.dist,
    tz + Math.cos(orbit.yaw) * cp * orbit.dist,
  );
  camera.lookAt(0, orbit.targetY, tz);
  camera.updateMatrixWorld(true);
  syncCameraDistanceUi();
}
updateCamera();
vfx.setCamera(camera);

// 모바일 브라우저가 스크롤·확대 제스처를 가져가지 않도록 캔버스 터치를 전부 받는다.
renderer.domElement.style.touchAction = "none";
const orbitPointers = createOrbitPointerTracker({
  onRotate(dx, dy) {
    orbit.yaw -= dx * 0.008;
    orbit.pitch = Math.max(-0.08, Math.min(1.25, orbit.pitch + dy * 0.007));
    updateCamera();
  },
  onZoom(scale) {
    setCameraDistance(orbit.dist * scale);
    updateCamera();
  },
});
renderer.domElement.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch { /* 캡처 불가 환경에서도 추적은 계속 */ }
  orbitPointers.pointerDown(e.pointerId, e.clientX, e.clientY);
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!orbitPointers.activeCount()) return;
  e.preventDefault();
  orbitPointers.pointerMove(e.pointerId, e.clientX, e.clientY);
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  renderer.domElement.addEventListener(type, (e) => {
    orbitPointers.pointerUp(e.pointerId);
  });
}
renderer.domElement.addEventListener("wheel", (e) => {
  e.preventDefault();
  setCameraDistance(orbit.dist + e.deltaY * 0.002);
  updateCamera();
}, { passive: false });
camDistSlider?.addEventListener("input", () => {
  setCameraDistance(Number(camDistSlider.value));
  updateCamera();
});

for (const btn of document.querySelectorAll("#camBtns button")) {
  btn.addEventListener("click", () => applyCameraPreset(btn.dataset.cam));
}

function resize() {
  const [w, h] = viewSize();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  // 사용자가 거리를 직접 정하지 않았다면 회전·창 크기 변화에 맞춰 기본 구도를 유지한다.
  if (!cameraDistanceManual) {
    const minDist = CAM_PRESETS[activeCameraPreset]?.minDist || 0;
    setCameraDistance(Math.max(defaultAnimCameraDistance(w / h), minDist), { manual: false });
    updateCamera();
  }
}
window.addEventListener("resize", resize);
if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(resize).observe(canvasWrap);
}

// ---------- 모델 · 무기 · 팩 로드 ----------
let rig = null;
let clipEntries = []; // { name, pack, clip, meta }
let activeEntry = null;
let playing = true, looping = true, speed = 1, scrubTime = 0, lastHitIdx = -1;
let ringTimer = 0, ringHeavy = false, toastTimer = 0;
let vfxTier = 3;
let vfxEnabled = true;
let vfxProfile = null;
let lastHudText = "";

// 시그니처 4종 바로보기: 대표 전용 클립(없으면 폴백 클립)
const VFX_PRESETS = {
  fist_qi: { clip: "gaebang_dragon_palm", fallback: ["palm_strike", "palm_twin", "palm_claw"] },
  huashan_plum: { clip: "huashan_plum_bloom", fallback: ["sword_quick", "sword_spin"] },
  wudang_taichi: { clip: "wudang_taiji_sword", fallback: ["sword_spin", "sword_heavy"] },
  dangga_rain: { clip: "dangga_rain", fallback: ["hidden_fan", "hidden_throw"] },
};
let arsenal = {}, currentWeaponObj = null, currentWeaponKind = "", materials = null, B = null, gripAt = null, hip = null, back = null;
const lifePropCache = {};
let currentLifeProp = null;

function setLifeProp(propId) {
  if (currentLifeProp) {
    currentLifeProp.removeFromParent();
    currentLifeProp = null;
  }
  if (!propId || !B || !gripAt) return;
  let mesh = lifePropCache[propId];
  if (!mesh) {
    mesh = buildLifePropMesh(propId);
    mesh.position.copy(gripAt);
    if (propId === "fishing_rod") mesh.rotation.set(0.65, 0, 0);
    else if (propId === "caught_fish") mesh.rotation.set(0, Math.PI / 2, 0);
    else if (propId === "herb_bundle") mesh.rotation.set(-0.2, 0, 0);
    lifePropCache[propId] = mesh;
  }
  B.RightHand.add(mesh);
  currentLifeProp = mesh;
}

function setWeapon(kind) {
  currentWeaponKind = kind || "";
  if (currentWeaponKind) setLifeProp(null);
  for (const b of document.querySelectorAll("#weaponBtns button")) {
    b.classList.toggle("on", (b.dataset.weapon || "") === currentWeaponKind);
  }
  if (swordSelect) swordSelect.value = SWORD_BY_ID[currentWeaponKind] ? currentWeaponKind : "";
  if (daoSelect) daoSelect.value = DAO_BY_ID[currentWeaponKind] ? currentWeaponKind : "";
  if (staffSelect) staffSelect.value = STAFF_BY_ID[currentWeaponKind] ? currentWeaponKind : "";
  if (spearSelect) spearSelect.value = SPEAR_BY_ID[currentWeaponKind] ? currentWeaponKind : "";
  if (!B || !materials) return;
  if (currentWeaponObj) {
    for (const o of [currentWeaponObj.hand, currentWeaponObj.stowed, currentWeaponObj.sheathed]) o.removeFromParent();
    currentWeaponObj = null;
  }
  if (currentWeaponKind && WEAPONS[currentWeaponKind]) {
    currentWeaponObj = arsenal[currentWeaponKind] || (arsenal[currentWeaponKind] = buildWeapon(materials, currentWeaponKind));
    currentWeaponObj.hand.position.copy(gripAt);
    currentWeaponObj.hand.rotation.x = 0.75;
    currentWeaponObj.hand.visible = true;
    currentWeaponObj.sheathed.visible = false;
    currentWeaponObj.stowed.visible = false;
    B.RightHand.add(currentWeaponObj.hand);
    (currentWeaponObj.back ? back : hip).add(currentWeaponObj.stowed);
    hip.add(currentWeaponObj.sheathed);
  }
}

function triggerHitFx(hit, idx) {
  ringHeavy = (hit.dmgRatio || 0) >= 0.3 || hit.sfx === "heavy";
  ringTimer = ringHeavy ? 0.42 : 0.24;
  fxRingMat.color.setHex(ringHeavy ? 0xff6e57 : 0xe0b857);
  toastTimer = 0.45;
  const pct = Math.round((hit.dmgRatio || 0) * 100);
  hitToastEl.textContent = `HIT ${idx + 1} · ${pct}% · ${hit.sfx || "hit"}${hit.fx ? " · " + hit.fx : ""}`;
  hitToastEl.classList.toggle("heavy", ringHeavy);
  hitToastEl.classList.add("show");
}

function renderMeta(entry) {
  const m = entry.meta || {};
  const dur = entry.clip.duration;
  const rows = [
    ["팩", entry.pack],
    ["역할", m.role || (m.loop ? "loop" : "core")],
    ["길이", `${dur.toFixed(2)}s`],
    ["무기/소품", m.prop || m.weapon || "—"],
    ["반복", m.loop ? "loop" : "once"],
    m.role === "life"
      ? ["활동", m.activity || "—"]
      : ["회피/슈퍼아머", `${m.dodgeCancel ? "O" : "X"} / ${m.superArmor ? "O" : "X"}`],
  ];
  metaGridEl.innerHTML = rows.map(([k, v]) => `<div>${k}: <b>${v}</b></div>`).join("");
  const hits = Array.isArray(m.hits) ? m.hits : [];
  const lifeEvents = [
    ["castAt", m.castAt],
    ["biteAt", m.biteAt],
    ["swapAt", m.swapAt],
    ["failAt", m.failAt],
  ].filter(([, v]) => typeof v === "number");
  if (hits.length) {
    hitsRowEl.innerHTML = hits.map((h, i) => `<span class="hitChip${(h.dmgRatio || 0) >= 0.3 ? " heavy" : ""}" data-idx="${i}">#${i + 1} ${h.t.toFixed(2)}s (${Math.round((h.dmgRatio || 0) * 100)}%)</span>`).join("");
  } else if (lifeEvents.length) {
    hitsRowEl.innerHTML = lifeEvents.map(([k, t]) => `<span class="hitChip">${k} ${t.toFixed(2)}s</span>`).join("");
  } else {
    hitsRowEl.innerHTML = `<span class="hitChip">타격 메타 없음</span>`;
  }
  markersEl.innerHTML = "";
  for (const h of hits) {
    const d = document.createElement("div");
    d.className = `marker${(h.dmgRatio || 0) >= 0.3 ? " heavy" : ""}`;
    d.style.left = `${(h.t / dur) * 100}%`;
    markersEl.appendChild(d);
  }
  for (const [, t] of lifeEvents) {
    const d = document.createElement("div");
    d.className = "marker heavy";
    d.style.left = `${(t / dur) * 100}%`;
    markersEl.appendChild(d);
  }
  if (m.cancelAfter != null && m.cancelAfter > 0 && m.cancelAfter <= dur) {
    const c = document.createElement("div");
    c.className = "marker cancel";
    c.style.left = `${(m.cancelAfter / dur) * 100}%`;
    markersEl.appendChild(c);
  }
}

let activeAction = null;
let loadedModel = null;

// ---------- 무공 VFX 연동 (경지 4단계 · 시그니처 4종 · 결정론적 스크럽) ----------
function resolveEntryProfile(entry) {
  if (!entry) return VFX_PROFILES.fist_qi;
  return resolveVfxProfile(entry.name, entry.name, entry.pack);
}

/** 현재 클립·경지·시점으로 VFX를 다시 맞춘다(클립 선택 · 스크럽 · 경지 변경 · 재시작 시). */
function syncVfx(t) {
  if (!activeEntry) return;
  vfxProfile = resolveEntryProfile(activeEntry);
  const dur = activeEntry.clip.duration;
  const hits = Array.isArray(activeEntry.meta?.hits) ? activeEntry.meta.hits : [];
  vfx.setEnabled(vfxEnabled);
  vfx.trigger({
    profile: vfxProfile.id, tier: vfxTier, origin: [0, 0, 0], dir: [0, 0, 1],
    hits, duration: dur, time: t, seed: activeEntry.name,
  });
  updateVfxUi();
}

function updateVfxUi() {
  const profile = vfxProfile || VFX_PROFILES.fist_qi;
  const ri = getRangedIndicator(profile, vfxTier);
  const counts = getVfxCounts(profile, vfxTier);
  const st = vfx.stats();
  const spec = TIER_SPECS[vfxTier];
  if (vfxProfileBadge) vfxProfileBadge.textContent = `${profile.icon} ${profile.name}`;
  if (vfxRangedBadge) {
    vfxRangedBadge.textContent = vfxEnabled ? ri.badge : "이펙트 OFF";
    vfxRangedBadge.className = `vfxBadge${ri.tone === "gold" ? " gold" : ri.tone === "jade" ? " jade" : ""}`;
  }
  if (vfxNeedleBadge) {
    const show = !!profile.needleCounts;
    vfxNeedleBadge.style.display = show ? "" : "none";
    if (show) vfxNeedleBadge.textContent = `비침 ${counts.needles}발`;
  }
  if (vfxParticleBadge) vfxParticleBadge.textContent = `파티클 ${vfxEnabled ? st.activeParticles : 0}`;
  const hud = `${spec.tier} ${spec.title} · ${profile.icon} ${profile.name} · ${vfxEnabled ? (ri.ranged ? ri.short : "근거리") : "OFF"} · ${vfxEnabled ? st.activeParticles : 0} 파티클`;
  if (vfxHud && hud !== lastHudText) {
    lastHudText = hud;
    vfxHudName.textContent = `${profile.icon} ${profile.name}`;
    vfxHud.querySelector(".hudTier").textContent = `경지 ${spec.tier} ${spec.title}`;
    vfxHudRanged.textContent = vfxEnabled ? (ri.ranged ? ri.short : "근거리") : "이펙트 OFF";
    vfxHudRanged.className = `hudRanged${ri.ranged ? (ri.rangedAlways ? " jade" : "") : " off"}`;
    vfxHudParticles.textContent = String(vfxEnabled ? st.activeParticles : 0);
  }
  for (const b of tierBtnsEl ? tierBtnsEl.querySelectorAll("button") : []) {
    b.classList.toggle("on", Number(b.dataset.tier) === vfxTier);
  }
  if (btnVfxToggle) {
    btnVfxToggle.textContent = vfxEnabled ? "이펙트 ON" : "이펙트 OFF";
    btnVfxToggle.classList.toggle("on", vfxEnabled);
  }
}

function setVfxTier(tier) {
  const n = Number(tier);
  if (![1, 2, 3, 4].includes(n) || n === vfxTier) return;
  vfxTier = n;
  updateHiddenVolley();
  if (activeEntry) {
    // 같은 시점에서 경지만 교체 — 즉시 단계 차이를 비교할 수 있게
    startActiveClip(scrubTime);
  } else updateVfxUi();
}

function setVfxEnabled(on) {
  vfxEnabled = !!on;
  if (activeEntry) startActiveClip(scrubTime);
  else updateVfxUi();
}

function setPreset(presetId) {
  const preset = VFX_PRESETS[presetId];
  if (!preset || !clipEntries.length) return null;
  const pick = [preset.clip, ...preset.fallback].find((n) => clipEntries.some((e) => e.name === n));
  if (!pick) return null;
  playing = true;
  updatePlayUi();
  selectClip(pick);
  return pick;
}

for (const btn of tierBtnsEl ? tierBtnsEl.querySelectorAll("button") : []) {
  btn.addEventListener("click", () => setVfxTier(Number(btn.dataset.tier)));
}
if (btnVfxToggle) btnVfxToggle.addEventListener("click", () => setVfxEnabled(!vfxEnabled));
for (const btn of presetBtnsEl ? presetBtnsEl.querySelectorAll("button") : []) {
  btn.addEventListener("click", () => setPreset(btn.dataset.preset));
}

function startActiveClip(atTime = 0) {
  if (!activeEntry || !rig) return;
  const dur = activeEntry.clip.duration;
  const t = Math.max(0, Math.min(dur, atTime));
  if (playing) {
    activeAction = rig.playClip(activeEntry.name, {
      fade: 0,
      loop: looping,
      timeScale: speed,
      clampWhenFinished: !looping,
      restart: true,
    });
    if (activeAction) {
      activeAction.time = t;
      activeAction.paused = false;
      rig.update(0);
    }
  } else {
    rig.setPose(activeEntry.name, t);
    activeAction = rig.actions[activeEntry.name] || null;
  }
  if (loadedModel) loadedModel.group.updateMatrixWorld(true);
  scrubTime = t;
  scrubber.value = String(t);
  timeReadout.textContent = `${t.toFixed(2)} / ${dur.toFixed(2)}s`;
  syncVfx(t);
  updateHiddenVolley();
}

function selectClip(name) {
  const entry = clipEntries.find((e) => e.name === name);
  if (!entry || !rig) return;
  activeEntry = entry;
  activeClipLabel.textContent = name;
  scrubTime = 0;
  lastHitIdx = -1;
  scrubber.max = String(entry.clip.duration);
  scrubber.value = "0";
  for (const b of clipListEl.querySelectorAll("button")) {
    b.classList.toggle("on", b.dataset.clip === name);
  }
  renderMeta(entry);
  if (entry.meta?.role === "life") {
    setWeapon("");
    setLifeProp(entry.meta.prop || null);
    looping = !!entry.meta.loop;
    updatePlayUi();
  } else if (entry.meta?.weapon === "sword" && SWORD_BY_ID[currentWeaponKind]) {
    setWeapon(currentWeaponKind);
  } else if (entry.meta?.weapon === "dao" && DAO_BY_ID[currentWeaponKind]) {
    setWeapon(currentWeaponKind);
  } else if (entry.meta?.weapon === "staff" && (STAFF_BY_ID[currentWeaponKind] || SPEAR_BY_ID[currentWeaponKind])) {
    setWeapon(currentWeaponKind);
  } else if (entry.meta?.weapon && entry.meta.weapon !== "unarmed" && WEAPONS[entry.meta.weapon]) {
    setWeapon(entry.meta.weapon);
  } else if (entry.meta?.weapon === "unarmed") {
    setWeapon("");
    setLifeProp(null);
  }
  startActiveClip(0);
  renderer.render(scene, camera);
}

function updatePlayUi() {
  btnPlay.textContent = playing ? "일시정지" : "재생";
  btnPlay.classList.toggle("on", playing);
  btnLoop.classList.toggle("on", looping);
}

btnPlay.addEventListener("click", () => {
  playing = !playing;
  updatePlayUi();
  if (activeEntry) {
    if (playing && scrubTime >= activeEntry.clip.duration - 0.005) {
      lastHitIdx = -1;
      startActiveClip(0);
    } else {
      startActiveClip(scrubTime);
    }
  }
});
btnRestart.addEventListener("click", () => {
  lastHitIdx = -1;
  playing = true;
  updatePlayUi();
  startActiveClip(0);
});
btnLoop.addEventListener("click", () => {
  looping = !looping;
  updatePlayUi();
  if (activeAction) {
    activeAction.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, looping ? Infinity : 1);
    activeAction.clampWhenFinished = !looping;
  }
});
speedSlider.addEventListener("input", () => {
  speed = Number(speedSlider.value) || 1;
  speedVal.textContent = `${speed.toFixed(2)}x`;
  if (activeAction) activeAction.timeScale = speed;
});
scrubber.addEventListener("input", () => {
  if (!activeEntry || !rig) return;
  playing = false;
  updatePlayUi();
  scrubTime = Number(scrubber.value) || 0;
  lastHitIdx = -1;
  startActiveClip(scrubTime);
});
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    btnPlay.click();
  } else if (e.key === "r" || e.key === "R") {
    btnRestart.click();
  }
});
for (const btn of document.querySelectorAll("#weaponBtns button")) {
  btn.addEventListener("click", () => setWeapon(btn.dataset.weapon || ""));
}
if (swordSelect) {
  for (const s of SWORD_CATALOG) {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = `${s.name}(${s.hanja}) · ${s.faction} · ${s.totalLength.toFixed(2)}m`;
    swordSelect.appendChild(opt);
  }
  swordSelect.addEventListener("change", () => setWeapon(swordSelect.value || "sword"));
}

// ---------- 투척 암기: 손 부착 없이 경지별 발사체 특수효과 ----------
const hiddenFxPool = new Map();
let activeHiddenFx = null;
function setHiddenVolley(id) {
  if (activeHiddenFx) { activeHiddenFx.mesh.visible = false; activeHiddenFx = null; }
  if (hiddenSelect) hiddenSelect.value = id && HIDDEN_WEAPON_BY_ID[id] ? id : "";
  if (!id || !HIDDEN_WEAPON_BY_ID[id]) return;
  let fx = hiddenFxPool.get(id);
  if (!fx) { fx = createHiddenWeaponInstancedMesh(id, HIDDEN_VOLLEY_MAX); scene.add(fx.mesh); hiddenFxPool.set(id, fx); }
  fx.mesh.visible = true; activeHiddenFx = fx; updateHiddenVolley();
}
// 암기는 클립 타격 시점에 맞춰 몸 조금 앞에서 발사된다. 상시 순환이 아니라
// 현재 클립 시점(scrubTime)과 타격 메타로 결정론적으로 샘플링해 스크럽·배속·반복에도 맞는다.
function updateHiddenVolley() {
  if (!activeHiddenFx) return;
  const hits = Array.isArray(activeEntry?.meta?.hits) ? activeEntry.meta.hits : [];
  const duration = activeEntry?.clip?.duration || 0;
  activeHiddenFx.updateVolley(sampleHiddenVolley(vfxTier, scrubTime, { hits, duration }), scrubTime);
}
function fillWeaponSelect(el, catalog, fallback) {
  if (!el) return;
  for (const w of catalog) { const o=document.createElement("option"); o.value=w.id; o.textContent=`${w.name}(${w.hanja})`; el.appendChild(o); }
  el.addEventListener("change", () => setWeapon(el.value || fallback));
}
fillWeaponSelect(daoSelect, DAO_CATALOG, "dao");
fillWeaponSelect(staffSelect, STAFF_CATALOG, "staff");
fillWeaponSelect(spearSelect, SPEAR_CATALOG, "staff");
if (hiddenSelect) {
  for (const h of HIDDEN_WEAPON_CATALOG) { const o=document.createElement("option"); o.value=h.id; o.textContent=`${h.name}(${h.hanja}) · 경지별 발사`; hiddenSelect.appendChild(o); }
  hiddenSelect.addEventListener("change", () => setHiddenVolley(hiddenSelect.value || ""));
}

async function init() {
  registerMartialAnimPacks();
  try {
    materials = makeMaterials(renderer).materials;
  } catch (err) {
    console.warn("anim-test.js: 절차 재질 생성 실패, 기본 정점색 재질로 대체:", err);
    materials = null;
  }
  const model = await loadSkinnedModel(HERO_URL, materials ? { materialFor: (n) => materials[n] || null } : {});
  B = Object.fromEntries(model.bones.map((b) => [b.userData.gltfName.replace("mixamorig:", ""), b]));
  model.group.updateMatrixWorld(true);
  const restAt = (name) => B[name].getWorldPosition(new THREE.Vector3());
  gripAt = new THREE.Vector3(-0.28, 0.842, 0.012).sub(restAt("RightHand"));
  hip = new THREE.Group(); back = new THREE.Group();
  hip.position.set(0.176, 1.055, 0.03).sub(restAt("Hips"));
  hip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.12, -0.74, -0.66).normalize());
  back.position.set(0, 1.25, -0.215).sub(restAt("Spine2"));
  back.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.5, 0.75, 0).normalize());
  B.Hips.add(hip); B.Spine2.add(back);
  for (const m of model.meshes) {
    if (m.userData.slot === "blink" || m.userData.slot === "satgat") m.visible = false;
    m.castShadow = true;
    m.frustumCulled = false;
    if (materials && [materials.skin, materials.eye, materials.hair, materials.lash].includes(m.material)) {
      m.receiveShadow = false;
    }
  }
  loadedModel = model;
  scene.add(model.group);
  resize();
  renderer.render(scene, camera);
  statusText.textContent = `캐릭터(${model.meshes.length}) 로드됨 · 클립 받는 중…`;

  // core + 존재하는 anims_* 팩 + anims_life 병렬 로드
  registerLifeAnimPack();
  const packNames = [...Object.keys(ANIM_PACK_FILES), LIFE_PACK_NAME];
  const [coreRes, ...packResults] = await Promise.allSettled([
    loadClipPack(CORE_CLIP_PACK),
    ...packNames.map((p) => loadClipPack(p)),
  ]);
  const loadedBundles = [];
  const core = coreRes.status === "fulfilled" ? coreRes.value : null;
  if (core) loadedBundles.push({ pack: "core", bundle: core });
  else if (coreRes.status === "rejected") console.error("core 클립 팩 로드 실패:", coreRes.reason);
  packResults.forEach((res, i) => {
    if (res.status === "fulfilled" && res.value) {
      loadedBundles.push({ pack: packNames[i], bundle: res.value });
    } else if (res.status === "rejected" && packNames[i] === "anims_palm") {
      console.error("anims_palm 로드 실패:", res.reason);
    }
  });

  rig = createRig(model, core);
  const sorted = [...loadedBundles].sort((a, b) => (a.pack === "core" ? 1 : -1) - (b.pack === "core" ? 1 : -1));
  clipEntries = [];
  for (const { pack, bundle } of sorted) {
    for (const clip of bundle.list) {
      clipEntries.push({ name: clip.name, pack, clip, meta: bundle.meta?.[clip.name] || clip.userData || {} });
      rig.ensureAction(clip.name);
    }
  }

  if (clipEntries.length === 0) {
    const reason = coreRes.status === "rejected" ? coreRes.reason : "클립 팩이 비어 있습니다.";
    showError("애니메이션 클립 로드 실패", reason);
    return;
  }

  clipListEl.innerHTML = "";
  for (const e of clipEntries) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "clipBtn";
    b.dataset.clip = e.name;
    b.innerHTML = `<span>${e.name}</span><small>${e.pack === "core" ? "core" : e.pack.replace("anims_", "")} · ${e.clip.duration.toFixed(1)}s</small>`;
    b.addEventListener("click", () => { playing = true; updatePlayUi(); selectClip(e.name); });
    clipListEl.appendChild(b);
  }

  setWeapon("");
  updatePlayUi();
  const preferred = new URLSearchParams(window.location.search).get("clip");
  const initial = (preferred && clipEntries.some((e) => e.name === preferred))
    ? preferred
    : (clipEntries.find((e) => e.name === "palm_claw")?.name || clipEntries.find((e) => e.pack !== "core")?.name || clipEntries[0]?.name);
  if (initial) selectClip(initial);
  statusText.textContent = `${loadedBundles.length}팩 · ${clipEntries.length}클립`;
  updateVfxUi();
  window.__animTest = {
    scene, camera, renderer, rig, model, selectClip, vfx, orbit, updateCamera, CAM_PRESETS,
    setTier: setVfxTier,
    setVfxEnabled,
    setPreset, setWeapon, setHiddenVolley, hiddenVolleyProfile,
    setScrub(t) {
      if (!activeEntry) return;
      playing = false;
      updatePlayUi();
      scrubTime = Math.max(0, Math.min(activeEntry.clip.duration, Number(t) || 0));
      scrubber.value = String(scrubTime);
      lastHitIdx = -1;
      startActiveClip(scrubTime);
      renderer.render(scene, camera);
    },
    setCameraPreset(name) {
      applyCameraPreset(name);
    },
    setCameraDistance, applyCameraPreset,
    getVfxInfo() {
      const profile = vfxProfile || resolveEntryProfile(activeEntry);
      return {
        clip: activeEntry?.name || null,
        tier: vfxTier,
        enabled: vfxEnabled,
        profile: profile?.id || null,
        profileName: profile?.name || null,
        ranged: getRangedIndicator(profile, vfxTier),
        counts: getVfxCounts(profile, vfxTier),
        stats: vfx.stats(),
        time: scrubTime,
        duration: activeEntry?.clip?.duration || 0,
      };
    },
  };
}

let prevNow = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.max(0, Math.min(0.05, (now - prevNow) / 1000));
  prevNow = now;

  if (rig && activeEntry) {
    const dur = activeEntry.clip.duration;
    if (playing && dur > 0) {
      if (!activeAction) startActiveClip(scrubTime);
      const prevT = scrubTime;
      rig.update(dt);
      if (loadedModel) loadedModel.group.updateMatrixWorld(true);
      scrubTime = activeAction ? Math.max(0, Math.min(dur, activeAction.time)) : 0;
      if (!looping && activeAction && !activeAction.isRunning()) {
        scrubTime = dur;
        playing = false;
        updatePlayUi();
      } else if (looping && scrubTime < prevT) {
        lastHitIdx = -1;
      }
      scrubber.value = String(scrubTime);
      timeReadout.textContent = `${scrubTime.toFixed(2)} / ${dur.toFixed(2)}s`;

      const hits = Array.isArray(activeEntry.meta?.hits) ? activeEntry.meta.hits : [];
      // 재생 중에도 같은 결정론 시점함수로 VFX를 맞춘다(배속·반복·일시정지 그대로 반영)
      vfx.updateToTime(scrubTime, dur, { hits });
      updateVfxUi();
      hits.forEach((h, i) => {
        if (prevT <= h.t && scrubTime >= h.t && i !== lastHitIdx) {
          lastHitIdx = i;
          triggerHitFx(h, i);
        }
      });
      for (const chip of hitsRowEl.querySelectorAll(".hitChip")) {
        const i = Number(chip.dataset.idx);
        const h = hits[i];
        chip.classList.toggle("flash", !!h && Math.abs(scrubTime - h.t) < 0.14);
      }
    } else if (vfxEnabled) {
      // 일시정지/스크럽 중에도 카메라 회전에 맞춰 빌보드·파티클을 같은 시점으로 다시 그린다
      vfx.updateToTime(scrubTime, dur, { hits: activeEntry.meta?.hits || [] });
    }
  }

  if (ringTimer > 0) {
    ringTimer = Math.max(0, ringTimer - dt);
    const maxT = ringHeavy ? 0.42 : 0.24;
    const p = 1 - ringTimer / maxT;
    const s = 0.65 + p * (ringHeavy ? 2.4 : 1.35);
    fxRing.scale.set(s, s, 1);
    fxRingMat.opacity = (1 - p) * (ringHeavy ? 0.95 : 0.72);
  } else fxRingMat.opacity = 0;

  if (toastTimer > 0) {
    toastTimer = Math.max(0, toastTimer - dt);
    if (toastTimer === 0) hitToastEl.classList.remove("show");
  }

  updateHiddenVolley();
  renderer.render(scene, camera);
}

init().catch((err) => showError("로드 실패", err));
requestAnimationFrame(loop);
