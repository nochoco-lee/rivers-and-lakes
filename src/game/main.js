// main.js — 낮밤 조명·렌더 동기화·메인 루프·시작
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { FACTION_START, FIXED_DT, clockOf, titleFor, zoneAtPos } from "./rules.js";
import { M, S } from "./state.js";
import { QUALITY, alleyLight, bounce, camera, canvas, hemi, lanternLight, renderer, resize, scene, skyUniforms, snapShadowFocus, sun, updateEffects, updateGlowMaterials, updateLanterns, updateQuality, updateRenderStats } from "./scene.js";
import { isPostEnabled, resetPostTargets, tryPostRender } from "./post.js";
import { animateHorse, animatePerson, horseMesh, playerMesh, updatePersonLod } from "./characters.js";
import { loadLocation, restoreOccluders, updateHubLod, updateOccluders } from "./hub-chunk.js";
import { updateFoliageLods } from "./assets.js";
import { clampMapView, closeMap, mapCenterPlayer, mapFitAll, mapScale, mapView, mapZoomAt, renderMap, selectMapNodeAt } from "./map.js";
import { $ } from "./dom.js";
import { currentRealmSummary, toast, updateHud, updateJumpChargeHud } from "./ui.js";
import { camPitch, camYaw, joy, keys, setCamPitch, setCamYaw } from "./input.js";
import { computeOrbitCamera } from "./camera-orbit.js";
import { computeFirstPersonCamera } from "./first-person-core.js";
import { isFirstPerson, updateFirstPersonAutoExit } from "./first-person.js";
import {
  createVistaState, matchVistaPoint, stepVistaState, computeVistaRecovery,
  recordVistaDiscovery, serializeVistaBook, computeVistaFogFactor, vistaPointById,
} from "./vista-core.js";
import {
  updateVistaVisuals, applyVistaCamera, vistaSceneDebug, isVistaPhotoMode, clearVistaPhotoMode,
} from "./vista-scene.js";
import { step } from "./sim.js";
import { getActiveHitSequence, getActiveWeaponTransition, stepHitDispatch, stepWeaponTransition } from "./actions.js";
import { ensureTransitionPack, ensureWeaponBasicPack } from "./martial-anim.js";
import { applySaveData, deleteSave, downloadSaveFile, importSaveFile, loadSaveData, rawSaveExists, saveGame, saveSummary } from "./save.js";
import { restoreWilderness } from "./wilderness.js";
import { restoreBoatVoyage } from "./river.js";
import { locationById } from "./map.js";
import { refreshMartialStats } from "./martial.js";
import { applyOrigin, originDefById, originDefs, originsForFaction, sectDefById } from "./sects.js";
import { groundHeight, waterAt } from "./physics.js";
import { sanitizeSpawnY } from "./height-rules.js";
import { hubWorldPos, terrainAtWorld } from "./data.js";
import { storyObjectiveHubId } from "./story.js";
import { insideRoadsideInn } from "./roadside-inn.js";
import { playSfx, registerAudioUnlock, setAudioSuspended, updateAudioScene } from "./audio.js";
import { WEATHER_KINDS, currentWeather, currentWeatherEffects, fogDensityForWeather, forceWeather, horizonFogVeil, resetWeather } from "./weather.js";
import { ensureHorse } from "./horse.js";
import { spawnHit, updateHitFx, updateSwordTrail } from "./combat-fx.js";
import { updateWeatherFx } from "./weather-fx.js";
import { updateWater } from "./water.js";
import { updateWind } from "./wind.js";
import { checkAndRestoreProceduralTextures, debugEvictProceduralCanvases, isCanvasBlank, proceduralCanvasHealth, textureStats, updateSurfaceMaterials } from "./textures.js";
import { updateContactShadows } from "./contact-shadow.js";
import { updatePlumClimbVisuals, updateHerbGameVisuals } from "./courtyard-kits.js";
import { updatePlumClimbHud, debugStartPlumClimb, updateHerbGameHud, debugHerbStart } from "./courtyard-pilot.js";
import { updateFishingVisuals } from "./fishing.js";
import { updateFishingHud, debugFishing, fishingDebugState } from "./fishing.js";
import { HZ_FISHING } from "./fishing-rules.js";
import { debugPlumMaster, debugDummyStrike, debugPlayerTapDummy } from "./mastery-runtime.js";
import { updateNpcV2Faces, recoverNpcV2Textures, npcV2TestSummary, evictNpcFaceCanvases, applyNpcV2Lod } from "./npc-v2.js";
import { NPC_LOD_SPHERE_RADIUS, NPC_LOD_SPHERE_Y, advanceNpcLodAnim, createNpcLodState, resetNpcLodAnim, updateNpcLod } from "./npc-lod.js";
import { preloadNpcProfiles } from "./npc-profiles.js";
import { updateJumpChargeFx } from "./charge-fx.js";
import { jumpChargeProgress } from "./movement.js";

// ---------- 낮밤 조명 ----------
// 시간대 키: [시각, 하늘 위, 지평선, 안개, 태양 강도, 태양색, 노출, 밤 정도]
// 새벽/황혼은 따뜻하고 길게, 낮은 맑고, 밤은 달빛+등불이 주인공이다.
export const SKY_KEYS = [
  [0,    0x0a1226, 0x1c2a44, 0x16203a, 0.14, 0x9db8e8, 0.92, 1],
  [4.5,  0x0d1730, 0x243354, 0x1a2745, 0.16, 0x9db8e8, 0.94, 1],
  [6,    0x35507e, 0xe8a06a, 0xc9a184, 0.55, 0xffa860, 1.05, 0.45],
  [7.5,  0x4278b2, 0xe2eef4, 0xc4d8e6, 1.45, 0xffd9a8, 1.2, 0.08],
  [10,   0x2f66a8, 0xd6ecf6, 0xb8d8ea, 1.95, 0xfff2d8, 1.26, 0],
  [15.5, 0x346cae, 0xd8e8f0, 0xbad2e2, 1.85, 0xffeecf, 1.26, 0],
  [17.5, 0x3e5c8c, 0xf4b070, 0xe0b08c, 1.1, 0xffa860, 1.16, 0.12],
  [18.8, 0x2c3a63, 0xd96a4a, 0x9a6a72, 0.4, 0xff8a50, 1.0, 0.55],
  [20,   0x101a36, 0x2c3a5c, 0x1e2a48, 0.18, 0xa8c0e8, 0.94, 1],
  [24,   0x0a1226, 0x1c2a44, 0x16203a, 0.14, 0x9db8e8, 0.92, 1],
];
export const _skyA = new THREE.Color(), _skyB = new THREE.Color();
const _cloudColor = new THREE.Color();
const _sunFocus = new THREE.Vector3();
const _moonDir = new THREE.Vector3();
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpHex(a, b, t, out) { _c1.setHex(a); _c2.setHex(b); return out.copy(_c1).lerp(_c2, t); }
export let nightFactor = 0, dawnDuskFactor = 0;
export function updateSky() {
  const c = clockOf(S.gameMin);
  const h = c.hour + c.minute / 60;
  let i = 0;
  while (i < SKY_KEYS.length - 2 && h >= SKY_KEYS[i + 1][0]) i++;
  const A = SKY_KEYS[i], B = SKY_KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (h - A[0]) / (B[0] - A[0])));
  const top = lerpHex(A[1], B[1], t, new THREE.Color());
  const horizon = lerpHex(A[2], B[2], t, new THREE.Color());
  const fog = lerpHex(A[3], B[3], t, new THREE.Color());
  if (S.fogTint) fog.lerp(_skyB.setHex(S.fogTint), 0.55); // 남만 독안개/북해 설무
  // 날씨 (docs/weather.md): 하늘 회색 혼합·안개 틴트·태양 감쇠
  const wx = currentWeatherEffects();
  const grey = wx.skyGrey * (1 - (A[7] + (B[7] - A[7]) * t) * 0.45);
  if (grey > 0.01) {
    // 흐린 날에도 차가운 회색 벽이 아니라 봄 안개의 따뜻한 회백색으로 번지게
    top.lerp(_skyB.setHex(0x63788e), grey * 0.72);
    horizon.lerp(_skyB.setHex(0xb8b9ab), grey * 0.66);
  }
  if (wx.fogTint) fog.lerp(_skyB.setHex(wx.fogTint), 0.45 + wx.skyGrey * 0.3);
  const sunInt = (A[4] + (B[4] - A[4]) * t) * wx.sunFactor;
  const night = A[7] + (B[7] - A[7]) * t;
  nightFactor = night;
  // 흐린 낮의 안개도 살짝 따뜻한 회백색으로 (하늘·지평선과 이어지는 봄 연무)
  if (wx.skyGrey > 0.01 && night < 0.9)
    fog.lerp(_skyB.setHex(0xbcc0b2), 0.22 * wx.skyGrey * (1 - night));
  dawnDuskFactor = Math.max(0, 1 - Math.abs(night - 0.5) * 2.4) * (sunInt > 0.3 ? 1 : 0.4);
  skyUniforms.topColor.value.copy(top).convertLinearToSRGB();
  skyUniforms.horizonColor.value.copy(horizon).convertLinearToSRGB();
  skyUniforms.bottomColor.value.copy(fog).convertLinearToSRGB().multiplyScalar(0.72);
  skyUniforms.night.value = night;
  skyUniforms.cloudCover.value = Math.min(0.96,
    0.16 + wx.skyGrey * 0.95 + (currentWeather().kind === "clear" ? 0 : 0.06));
  scene.background.copy(horizon);
  scene.fog.color.copy(fog);
  // 짙은 안개 벽: fog 0.85~1.0 → FogExp2 밀도 0.043~0.056 (18~25m부터 뚜렷, 30~35m 밖은 백색 장막)
  // clear·cloudy는 기존 맑은 공기 그대로. 실내(열린 건물 안·길가 객잔 반경)는 0.22배 완화.
  const indoorNow = S.wilderness ? insideRoadsideInn()
    : (S.openBuildings || []).some((b) =>
        S.player.pos.x > b.minX && S.player.pos.x < b.maxX &&
        S.player.pos.z > b.minZ && S.player.pos.z < b.maxZ &&
        S.player.pos.y < b.baseY + 2.6);
  scene.fog.density = fogDensityForWeather(scene.fog.far || 190, wx, indoorNow);
  // 수묵 원경 산맥(inkHorizon, fog:false) 안개 휘장: 짙은 안개·폭우·눈·황사에서 안개색으로 녹여
  // 화면 상단의 진한 먼 산 띠를 없앤다 (#5230). 맑은 날은 0이라 그대로.
  skyUniforms.fogVeil.value = horizonFogVeil(wx.fogDensityFactor);
  renderer.toneMappingExposure = (A[6] + (B[6] - A[6]) * t) * (1 - wx.skyGrey * 0.07);
  // 태양 궤도: 새벽 동쪽 낮게 → 정오 높게 → 황혼 서쪽 낮게. 밤에는 달빛으로 전환
  const dayT = Math.min(1, Math.max(0, (h - 5.8) / 13.2));
  const ang = dayT * Math.PI;
  const pp = S.player.pos;
  const sunDir = new THREE.Vector3(Math.cos(ang), Math.max(0.06, Math.sin(ang)), 0.42).normalize();
  const nh = h >= 18 ? h - 18 : h + 6;
  const nightT = Math.min(1, Math.max(0, nh / 12));
  _moonDir.set(Math.cos(nightT * Math.PI),
    Math.max(0.10, Math.sin(nightT * Math.PI) * 0.82 + 0.06), -0.28).normalize();
  skyUniforms.moonDir.value.copy(_moonDir);
  const lunar = ((S.gameMin / 1440) / 29.53 + 0.5) % 1;
  skyUniforms.moonPhase.value = 0.5 - 0.5 * Math.cos(lunar * Math.PI * 2);
  if (night > 0.6) sunDir.copy(_moonDir);
  skyUniforms.sunDir.value.copy(sunDir);
  const sunColor = lerpHex(A[5], B[5], t, new THREE.Color());
  skyUniforms.sunColor.value.copy(sunColor).convertLinearToSRGB();
  skyUniforms.sunGlow.value = 0.08 + (1 - night) * 0.92;
  // 구름 색: 맑으면 흰 구름, 흐리면 회색, 밤이면 어둡게, 새벽/황혼엔 햇빛을 머금는다
  _cloudColor.setHex(0xffffff).lerp(_skyB.setHex(0x6b7787), Math.min(1, wx.skyGrey * 1.05));
  _cloudColor.multiplyScalar(1 - night * 0.74);
  _cloudColor.lerp(sunColor, dawnDuskFactor * 0.3);
  skyUniforms.cloudColor.value.copy(_cloudColor).convertLinearToSRGB();
  snapShadowFocus(_sunFocus, pp.x, pp.y, pp.z, sunDir);
  sun.position.set(_sunFocus.x + sunDir.x * 42, _sunFocus.y + sunDir.y * 42, _sunFocus.z + sunDir.z * 42);
  sun.target.position.copy(_sunFocus);
  sun.intensity = sunInt;
  sun.color.copy(sunColor);
  // 반구광: 하늘색/지면색 반사. 반사광(bounce)은 태양 반대쪽에서 약하게
  hemi.color.copy(top).lerp(horizon, 0.45);
  hemi.groundColor.copy(fog).multiplyScalar(0.62);
  hemi.intensity = 0.42 + sunInt * 0.46;
  bounce.position.set(pp.x - sunDir.x * 30, pp.y + 16, pp.z - sunDir.z * 30);
  bounce.target.position.set(pp.x, pp.y, pp.z);
  bounce.color.copy(horizon);
  bounce.intensity = 0.16 + sunInt * 0.22; // 림 라이트
  // 밤하늘 색은 linear로 두면 빛이 거의 사라진다. 밤에는 sRGB 값을 빛의 세기로 쓴다
  for (const c of [hemi.color, hemi.groundColor, bounce.color])
    c.lerp(c.clone().convertLinearToSRGB(), night);
  // 비 오는 밤 객잔 등롱: 궂은 날일수록 등불이 더 따뜻하게 번진다
  lanternLight.intensity = night * 1.1 * wx.lanternFactor;
  alleyLight.intensity = night * 1.0 * wx.lanternFactor;
}

// ---------- 길잡이 바람 ----------
// 주이야기(없으면 진행 중 의뢰) 목적지 거점 방향. 고스트 오브 쓰시마의 바람길처럼
// 꽃잎과 바람 줄무늬가 그쪽으로 살짝 흐른다 (scene.js updateEffects 6번째 인자).
function guideWindDir(pp) {
  if (!S.started) return null;
  let targetHub = null;
  if (S.story) { try { targetHub = storyObjectiveHubId(S.story); } catch { targetHub = null; } }
  if (!targetHub || targetHub === S.locationId) {
    targetHub = null;
    for (const prog of Object.values(S.cityQuests || {})) {
      if (!prog || prog.state !== "active" || !prog.def) continue;
      const st = prog.def.stages && prog.def.stages[prog.stage];
      const th = (st && st.hubId) || prog.def.destHubId || null;
      if (th && th !== S.locationId) { targetHub = th; break; }
    }
  }
  if (!targetHub) return null;
  const hw = hubWorldPos(targetHub);
  if (!hw) return null;
  const pw = S.wilderness ? { x: S.wilderness.worldX, z: S.wilderness.worldZ } : pp;
  const dx = hw.x - pw.x, dz = hw.z - pw.z, d = Math.hypot(dx, dz);
  if (d < 25) return null;
  return { x: dx / d, z: dz / d };
}

// ---------- 16절 천하 주유 · 절경 조망 런타임 (vista-core · vista-scene) ----------
// 순수 판정·상태 전이는 vista-core, 안개·운해·FOV·배너·스크린샷 모드는 vista-scene.
// 다른 거점·야외에서는 매 프레임 blend=0으로 원복한다(날씨 안개 100% 복원).
const vistaState = createVistaState();
let vistaPoint = null;
let vistaTestDisabled = false; // ?test=1&vista=0 검수용 A/B: 조망 연출 끔
let vistaLastX = null, vistaLastZ = null;
function vistaHostileNear(p) {
  for (const n of S.npcs) {
    if (!n || !n.active || n.dead || (n.hostileT || 0) <= 0) continue;
    const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z;
    if (dx * dx + dz * dz < 26 * 26) return true;
  }
  return false;
}
export function stepVistaFrame(dt) {
  const p = S.player;
  const wx = currentWeather();
  if (!p || !S.started || vistaTestDisabled || S.wilderness || S.locationId !== "wuhan") {
    vistaPoint = null;
    vistaState.id = null; vistaState.dwell = 0; vistaState.active = false;
    vistaState.blend = 0; vistaState.justActivated = false; vistaState.justDeactivated = false;
    updateVistaVisuals(dt, { blend: 0, active: false, point: null, gameMin: S.gameMin, weatherKind: wx.kind });
    vistaLastX = p ? p.pos.x : null; vistaLastZ = p ? p.pos.z : null;
    return vistaState;
  }
  // 절경 좌표의 y는 거점 로컬 고도다(실지리 축척의 절대 고도 S.player.pos.y에서
  // 거점 기준고도 S.hubBaseY를 뺀다 — 무한은 +1.3m).
  const match = matchVistaPoint({ hubId: S.locationId, x: p.pos.x, y: p.pos.y - (S.hubBaseY || 0), z: p.pos.z, yaw: camYaw });
  const dx = vistaLastX === null ? 0 : p.pos.x - vistaLastX;
  const dz = vistaLastZ === null ? 0 : p.pos.z - vistaLastZ;
  vistaLastX = p.pos.x; vistaLastZ = p.pos.z;
  const intendMove = !!(keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD ||
    Math.hypot(joy.x || 0, joy.y || 0) > 0.12 || p.dashT > 0 || p.leapCharging || (p.vy || 0) > 0.4);
  const moving = intendMove || Math.hypot(dx, dz) > 0.02 || !!S.horse.mounted;
  const wantThreat = !!match || vistaState.active || vistaState.blend > 0.01;
  const hostile = wantThreat && vistaHostileNear(p);
  const combat = p.swingT > 0 || p.hurtT > 0 || !!S.duel || hostile;
  const downed = !!p.downed;
  const blocked = !!(S.menuOpen || S.mapOpen);
  const next = stepVistaState(vistaState, { point: match, moving, combat, downed, blocked }, dt);
  Object.assign(vistaState, next);
  vistaPoint = next.id ? vistaPointById(next.id) : null;
  if (next.justActivated && vistaPoint) {
    const rec = recordVistaDiscovery(S, vistaPoint.id, S.gameMin);
    S.vistaBook = rec.vistaBook;
    if (rec.added) toast(`명승 기록 — ${vistaPoint.name}`, 3600);
  }
  // 조용히 감상 중 소량 기력 회복(상한·속도 제한은 computeVistaRecovery)
  if (next.active && next.blend > 0.5 && !combat && !moving && !downed) {
    const rec = computeVistaRecovery(dt, p.energy, p.maxEnergy || 100);
    p.energy = rec.qi;
  }
  updateVistaVisuals(dt, {
    blend: next.blend, active: next.active, point: vistaPoint, gameMin: S.gameMin,
    weatherKind: wx.kind, night: nightFactor, dawnDusk: dawnDuskFactor,
    combat, downed, moving,
  });
  return next;
}

// ---------- 렌더 동기화 ----------
let _boatLocalPrev = null;
// NPC v2 LOD(거리·안개·프러스텀·애니메이션 주기) 판정용 부품 — 매 프레임 재사용
const _npcLodScreen = new THREE.Matrix4();
const _npcLodFrustum = new THREE.Frustum();
const _npcLodSphere = new THREE.Sphere();
let npcLodStats = null; // 마지막 프레임 LOD 요약 (?test=1 __testPerf 훅·보고용)
export function syncMeshes(dt = 1 / 60) {
  const p = S.player;
  // 다단타격 런타임: 매 프레임 경과·hit 발동 (메뉴·정지 중에는 진행 금지, downed 시 강제 취소)
  stepHitDispatch(dt);
  // 주무기 2슬롯 자동 발도·납도 전환: 매 프레임 경과·swapAt 스왑·완료 시 초식 실행 (weapon-slots.js)
  stepWeaponTransition(dt);
  updateSky();
  stepVistaFrame(dt); // 절경 조망: 정지 감상 판정 + 안개·운해·배너·스크린샷 모드
  // 배가 실어 나른 만큼의 로컬 이동량. 갑판 위 사람의 걷기 애니메이션
  // 속도에서 빼야 서 있는 선원·승객이 제자리에서 뛰지 않는다.
  let carrierDx = 0, carrierDz = 0;
  const voyage = S.boatVoyage;
  if (voyage && S.wilderness && voyage.state !== "anchored") {
    const bx = voyage.worldX - S.wilderness.worldX0;
    const bz = voyage.worldZ - S.wilderness.worldZ0;
    if (_boatLocalPrev) {
      carrierDx = bx - _boatLocalPrev.x;
      carrierDz = bz - _boatLocalPrev.z;
      if (Math.hypot(carrierDx, carrierDz) > 3) { carrierDx = 0; carrierDz = 0; }
    }
    _boatLocalPrev = { x: bx, z: bz };
  } else _boatLocalPrev = null;
  const aboard = !!(voyage && voyage.state !== "anchored");
  const mounted = S.horse.mounted;
  playerMesh.group.position.copy(p.pos);
  playerMesh.group.rotation.y = p.yaw;
  // 말 메시: 타고 있으면 플레이어 아래, 내리면 곁(따라오기)/기다리는 자리.
  // 위치 판정은 horse.js updateHorsePos, 여기서는 기존 모델을 놓기만 한다.
  const horsePos = ensureHorse().pos;
  horseMesh.group.visible = mounted || !!horsePos.visible;
  if (mounted) {
    horseMesh.group.position.copy(p.pos);
    horseMesh.group.rotation.y = p.yaw;
  } else if (horsePos.visible) {
    horseMesh.group.position.set(horsePos.x, horsePos.y || 0, horsePos.z);
    horseMesh.group.rotation.y = horsePos.yaw || 0;
  }
  if (horseMesh.group.visible) {
    const gait = animateHorse(horseMesh, dt);
    horseMesh.group.position.y += gait.bob;
    horseMesh.group.rotation.x = gait.pitch;
    if (mounted) playerMesh.group.position.y += 0.7 + gait.bob * 1.25; // 말 위 + 달리는 흔들림
  }
  // 모으기 도약(#5068): 기를 모으는 동안 살짝 웅크린다 (보호 파일 hero-player.js 무수정 — 그룹 스케일만)
  const chargeK = p.leapCharging ? jumpChargeProgress(p.leapChargeT) : 0;
  const crouchY = (p.meditating && !playerMesh.playerHero ? 0.82 : 1) * (1 - 0.14 * chargeK);
  playerMesh.group.scale.set(1 + 0.05 * chargeK, crouchY, 1 + 0.05 * chargeK);
  const personOpts = {
    carrierDx: aboard ? carrierDx : 0, carrierDz: aboard ? carrierDz : 0,
    mounted, meditating: p.meditating, downed: p.downed,
    airborne: !mounted && (p.dashT > 0 || p.vy > 1.2 || (p.airPeakY != null && p.pos.y > groundHeight(p.pos.x, p.pos.z, p.pos.y) + 0.4 && p.vy < -1)), // 경공 대시 자세
    swimming: p.waterMode === "swim",
    swinging: p.swingT > 0, attack: p.swingT > 0 ? 1 - p.swingT / 0.28 : null,
    hit: p.hurtT > 0 ? 1 - p.hurtT / 0.3 : null,
  };
  animatePerson(playerMesh, dt, personOpts);
  // 히어로 모델: 기본 보행은 AnimationMixer 클립(idle·walk), 없는 동작(공격·경공·가부좌·승마)은 위 절차 포즈를 블렌드.
  // 무기(p.weapon: sword·dao·staff·null)와 2슬롯(허리·등) 부착·흔들림·눈깜박임도 여기서 갱신한다.
  playerMesh.playerHero?.update(dt, { ...personOpts, armed: p.armed, weapon: p.weapon, weaponSlots: S.weaponSlots, hurt: p.hurtT > 0, light: sun.intensity / 1.5 });
  // 타격 효과: 베는 구간에만 검 궤적, 피격 타이머가 새로 오르면 섬광
  updateSwordTrail(playerMesh.sword, p.swingT > 0.28 * 0.25 && p.swingT < 0.28 * 0.85);
  if (p.hurtT > (playerMesh.fxHurtT || 0)) spawnHit(p.pos, 0xff7a5a);
  playerMesh.fxHurtT = p.hurtT;
  // NPC 걷기 애니메이션 (보이는 것만, 먼 NPC는 생략해 성능 유지)
  // NPC v2 LOD (src/game/npc-lod.js, 2026-12-31): 거리·안개·프러스텀으로 표시/그림자/애니메이션 주기를 정한다.
  //  · 판정은 순수 모듈, 메시 반영은 applyNpcV2Lod(rig.group.visible · castShadow 만 건드림).
  //  · 장문인·방장 스님·일반 makePerson NPC(npcV2 없음)는 기존 경로 그대로.
  const wx = currentWeatherEffects(); // 시야(안개) — NPC LOD 가시 거리와 아래 물·바람 갱신이 함께 쓴다
  camera.updateMatrixWorld();
  _npcLodScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _npcLodFrustum.setFromProjectionMatrix(_npcLodScreen);
  const lodQ = QUALITY.level, lodVis = wx.visibility;
  const lodStat = { npcs: 0, v2: 0, visible: 0, hidden: 0, frustumCulled: 0, rangeCulled: 0, shadow: 0, animated: 0, strideSkipped: 0, near: 0, mid: 0, far: 0, none: 0 };
  let npcIdx = 0;
  for (const n of S.npcs) {
    npcIdx++;
    // 마지막 일격도 보이도록 생사 검사 전에 확인한다
    if ((n.hitT || 0) > (n.fxHitT || 0) && n.mesh.group.visible) spawnHit(n.mesh.group.position);
    n.fxHitT = n.hitT || 0;
    if (!n.active || n.dead || !n.mesh.group.visible) continue;
    updatePersonLod(n.mesh, n.mesh.group.position.distanceToSquared(camera.position));
    const v2 = n.mesh.npcV2;
    if (v2 && v2.ready) {
      lodStat.v2++;
      const g = n.mesh.group;
      _npcLodSphere.center.set(g.position.x, g.position.y + NPC_LOD_SPHERE_Y, g.position.z);
      _npcLodSphere.radius = NPC_LOD_SPHERE_RADIUS;
      const inFrustum = _npcLodFrustum.intersectsSphere(_npcLodSphere);
      if (!v2.lod) v2.lod = createNpcLodState(npcIdx);
      const flags = {
        talk: !!S.menuOpen && g.position.distanceToSquared(p.pos) < 36, // 대화 중(메뉴 열림 + 바로 앞)
        hostile: n.hostileT > 0,
        chasing: n.fleeT > 0,
        quest: n.job === "story",
        hero: !!(n.mesh.isHero || n.mesh.hero || n.mesh.npcHero),
        combat: n.hostileT > 0 || n.fleeT > 0 || n.swingT > 0 || n.hitT > 0 || !!n.demoLock || !!(S.duel && S.duel.opponent === n),
      };
      const d = updateNpcLod(v2.lod, { dist: Math.sqrt(n.mesh.group.position.distanceToSquared(camera.position)), inFrustum, quality: lodQ, visibility: lodVis, flags });
      applyNpcV2Lod(n.mesh, { hidden: !d.visible, castShadow: d.castShadow });
      if (!d.visible) {
        if (d.inRange) lodStat.frustumCulled++; else lodStat.rangeCulled++;
        resetNpcLodAnim(v2.lod);
        lodStat.hidden++;
        continue;
      }
      lodStat.visible++; if (d.castShadow) lodStat.shadow++; lodStat[d.band]++;
      if (g.position.distanceToSquared(p.pos) > 60 * 60) continue; // 플레이어 기준 60m 밖은 기존과 같이 애니메이션 생략
      const step = advanceNpcLodAnim(v2.lod, d.animPeriod, dt);
      if (!step.run) { lodStat.strideSkipped++; continue; }
      lodStat.animated++;
      animatePerson(n.mesh, step.dt, { downed: n.downed, swinging: n.swingT > 0, idle: true,
        carrierDx: n.onBoat ? carrierDx : 0, carrierDz: n.onBoat ? carrierDz : 0,
        attack: n.swingT > 0 ? Math.max(0, 1 - n.swingT / 0.3) : null,
        hit: n.hitT > 0 ? 1 - n.hitT / 0.3 : null });
      continue;
    }
    lodStat.npcs++;
    if (n.mesh.group.position.distanceToSquared(p.pos) > 60 * 60) continue;
    animatePerson(n.mesh, dt, { downed: n.downed, swinging: n.swingT > 0, idle: !n.mesh.npcHero,
      carrierDx: n.onBoat ? carrierDx : 0, carrierDz: n.onBoat ? carrierDz : 0,
      attack: n.swingT > 0 ? Math.max(0, 1 - n.swingT / 0.3) : null,
      hit: n.hitT > 0 ? 1 - n.hitT / 0.3 : null });
    n.mesh.npcHero?.update(dt, { downed: n.downed, swinging: n.swingT > 0, light: sun.intensity / 1.5 });
  }
  npcLodStats = lodStat;
  updateHitFx(dt);
  updateContactShadows(p, S.npcs, horseMesh.group);
  updateWater(dt, {
    night: nightFactor, skyColor: hemi.color,
    rain: wx.precip && wx.precip !== "none" ? Math.min(1, wx.precipRate || 0) : 0,
  });
  const wk = currentWeather().kind;
  updateWind(dt, wk === "storm" ? 1.65 : wk === "dust" ? 1.5 : wx.precip === "rain" ? 1.25 : 1);
  const wet = wx.precip === "rain" ? Math.min(1, wx.precipRate || 0)
    : wx.precip === "snow" ? Math.min(0.5, (wx.precipRate || 0) * 0.5) : 0;
  updateSurfaceMaterials({ wet, night: nightFactor });
  updateGlowMaterials(nightFactor);
  updateLanterns(p.pos, Math.min(1.35, nightFactor * wx.lanternFactor), S.tick);
  // 안개 날씨에는 땅안개 스프라이트도 짙어진다 (scene.js 미수정, 입력만 조정)
  const mistBoost = currentWeather().kind === "fog" ? 0.95
    : wx.precip === "rain" ? 0.35 : 0;
  const wildTerrain = S.wilderness ? terrainAtWorld(S.wilderness.worldX, S.wilderness.worldZ).terrain : null;
  const fireflyActivity = nightFactor > 0.08 && (!wx.precip || wx.precip === "none") && wk !== "fog" &&
    wildTerrain !== "desert" && wildTerrain !== "snow" ? 1 : 0;
  updateEffects(dt, p.pos, nightFactor, Math.max(dawnDuskFactor, mistBoost), fireflyActivity,
    guideWindDir(p.pos));
  updateWeatherFx(dt, p.pos, wx, nightFactor, lastSheltered);
  updateJumpChargeFx(dt, p, chargeK, !!p.leapCharging); // 발밑 기운 링 + 만충 금빛 반짝임 (#5068)
  updateJumpChargeHud(p.leapCharging ? chargeK : -1);  // 도약 버튼 원형 테두리 게이지
  if (!playerMesh.playerHero) playerMesh.body.material.color.setHex(p.hurtT > 0 ? 0xd94f3d : 0x2e5f8a);
  // 1인칭: 피격·메뉴 등 액션 상황이면 3인칭 자동 복귀. 주인공 모델은 숨기고 눈높이 카메라.
  updateFirstPersonAutoExit();
  const firstPerson = isFirstPerson();
  playerMesh.group.visible = !firstPerson;
  const target = p.pos.clone().add(new THREE.Vector3(0, 1.7, 0));
  if (firstPerson) {
    // 눈은 플레이어 위치 그대로 — 벽·처마에 카메라가 박히지 않고, 반투명 외피도 필요 없다.
    // 3인칭에서 걸린 건물 반투명·간판 숨김을 매 프레임 복원해 1인칭에 남기지 않는다.
    restoreOccluders();
    const eye = computeFirstPersonCamera({
      x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: camYaw, pitch: camPitch, mounted,
    });
    camera.position.set(eye.camX, eye.camY, eye.camZ);
    camera.lookAt(eye.lookX, eye.lookY, eye.lookZ);
  } else {
    // 3인칭 카메라 궤도 (camPitch<0 = 하늘 올려다보기: 카메라는 지면 위 0.72m 이상, 시선은 위로 — camera-orbit.js)
    const dist = S.testCamDist || 9.5;
    const orbit = computeOrbitCamera({
      x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: camYaw, pitch: camPitch, dist,
      groundAt: (cx, cz) => Math.max(p.pos.y, groundHeight(cx, cz, p.pos.y + 2)),
    });
    camera.position.set(orbit.camX, orbit.camY, orbit.camZ);
    camera.lookAt(orbit.lookX, orbit.lookY, orbit.lookZ);
    // 건물 안/뒤에서도 보이게: 지붕·앞벽 등 가리는 메시를 숨긴다
    updateOccluders(target);
  }
  // 절경 조망: 정지 감상 중 완만한 줌아웃(FOV) — 사용자 시점 드래그가 들어오면 즉시 양보
  applyVistaCamera(dt, camera, { camYaw, camPitch, blend: vistaState.blend });
  updateHubLod();
  updateFoliageLods(dt);
  updateHud();
  updatePlumClimbVisuals(dt, performance.now()); // 소림 매화장: 다음 기둥 하이라이트·승종·깃발 살랑임
  updatePlumClimbHud(); // 등반 중 미니 HUD 필
  updateHerbGameVisuals(dt, performance.now()); // 소림 약초밭: 솟음·시듦 경고 링·채집 버스트
  updateHerbGameHud(); // 약초밭 채집 라운드 미니 HUD 필
  updateFishingVisuals(dt, performance.now()); // 항주 운하: 금빛 소용돌이·만년화리 도약·낚싯대/줄/찌·연꽃 파문 링
  updateFishingHud(); // 항주 낚시 미니 HUD 필 (#fishPill)
}

// ---------- 소리 장면 (docs/audio.md) ----------
// 장소·구역·시설·시간대·주변 인구로 환경음 믹스를 정한다. 컨텍스트는
// 첫 입력 뒤에만 생기고(registerAudioUnlock), 그전에는 무음이다.
registerAudioUnlock();
let audioFrame = 0, prevAudioPlace = null, lastSheltered = false;
function updateAudioPlace() {
  if (++audioFrame % 12 !== 0 && prevAudioPlace) return; // 약 0.2초마다
  const p = S.player;
  const loc = locationById(S.locationId);
  const zone = S.wilderness ? null : zoneAtPos(p.pos.x, p.pos.z);
  const building = S.wilderness ? null : (S.openBuildings || []).find((b) =>
    p.pos.x > b.minX && p.pos.x < b.maxX && p.pos.z > b.minZ && p.pos.z < b.maxZ &&
    p.pos.y < b.baseY + 2.6);
  const facility = building ? building.facility : null;
  const roadsideInn = !!S.wilderness && insideRoadsideInn();
  lastSheltered = !!facility || roadsideInn; // 실내에서는 날씨 파티클을 끈다
  const clock = clockOf(S.gameMin);
  let npcNear = 0;
  for (const n of S.npcs)
    if (n.active && !n.dead && n.pos.distanceToSquared(p.pos) < 25 * 25) npcNear++;
  updateAudioScene({
    wilderness: !!S.wilderness,
    locationKind: loc ? loc.kind : null,
    zoneKind: zone ? zone.kind : null,
    facility,
    insideRoadsideInn: roadsideInn,
    nearWater: !!waterAt(p.pos.x, p.pos.z) || (zone && zone.kind === "canal"),
    terrain: S.wilderness
      ? terrainAtWorld(S.wilderness.worldX, S.wilderness.worldZ).terrain : null,
    hour: clock.hour + clock.minute / 60,
    npcNear,
    elevation: p.pos.y,
    weatherKind: currentWeather().kind, // 빗소리·천둥 레이어 (docs/weather.md)
    weatherIntensity: currentWeather().intensity,
  });
  // 진입 큐: 객잔 문 풍경 / 문파 본거지 종
  const place = `${S.wilderness ? "wild" : S.locationId}|${facility || ""}|${roadsideInn ? "roadside" : ""}`;
  if (S.started && prevAudioPlace && place !== prevAudioPlace) {
    if ((facility && ["inn", "restaurant", "tea", "gisaeng"].includes(facility)) ||
        (roadsideInn && !prevAudioPlace.endsWith("|roadside")))
      playSfx("innDoor");
    else if (!S.wilderness && loc && (loc.kind === "sect" || loc.kind === "magyo") &&
        !prevAudioPlace.startsWith(`${S.locationId}|`))
      playSfx("sectBell");
  }
  prevAudioPlace = place;
}

// ---------- 메인 루프: 고정 틱 accumulator ----------
export let last = performance.now(), acc = 0;
// 브라우저를 나갔다 돌아오면 모바일 GPU가 WebGL 컨텍스트를 버리거나, 안드로이드 브라우저가
// offscreen 2D <canvas> 픽셀 버퍼를 비운다 (2026-12-31 제보: 홈 복귀 후 땅·돌길만 까매짐).
// - visibilitychange 복귀(force=false): 건강한 텍스처는 건드리지 않고, 픽셀이 비어 확인된
//   절차 캔버스만 "새 <canvas>"에 다시 그려 갈아 끼운다 (불필요한 재업로드·GPU 스파이크 0).
// - webglcontextrestored / pageshow persisted(force=true): 전 재질·텍스처 재업로드,
//   빈 캔버스 텍스처는 재그리기 훅이 있으면 새 캔버스로, 없으면 검은 캔버스 업로드를 건너뛴다.
let glContextLost = false;
let resumeRecheckTimer = 0;
function isCanvasImage(img) {
  return !!(img && typeof img === "object" && typeof img.getContext === "function");
}
export function refreshRenderState({ reason = "resume", force = false } = {}) {
  last = performance.now(); acc = 0; // 복귀 직후 dt 폭주·품질 강등 방지
  resetPostTargets(); // 후처리 타깃·셰이더도 다음 프레임에 새로 만든다
  resize();
  const recovery = checkAndRestoreProceduralTextures({ force });
  const npcFaces = recoverNpcV2Textures({ force }); // NPC v2 얼굴 256px 슬롯·눈 텍스처 eviction 복구 (빈 캔버스만 새 <canvas>)
  if (force) {
    const textures = new Set();
    scene.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material
        : obj.material ? [obj.material] : [];
      for (const mat of mats) {
        mat.needsUpdate = true;
        for (const v of Object.values(mat))
          if (v && v.isTexture) textures.add(v);
        if (mat.uniforms)
          for (const u of Object.values(mat.uniforms))
            if (u && u.value && u.value.isTexture) textures.add(u.value);
      }
    });
    for (const tex of textures) {
      if (isCanvasImage(tex.image)) {
        if (isCanvasBlank(tex.image)) {
          // 비어 있는 캔버스를 GPU에 덮어쓰면 새로고침 전까지 까맣게 남는다 → 재그리기 훅이 있을 때만 복구.
          if (tex.userData && typeof tex.userData.repaintCanvas === "function") {
            try { tex.userData.repaintCanvas(); }
            catch (e) { console.warn("[render] 캔버스 텍스처 재그리기 실패", e); }
          } else console.warn("[render] 빈 캔버스 텍스처는 재업로드를 건너뛴다");
        } else tex.needsUpdate = true;
      } else tex.needsUpdate = true;
    }
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    renderer.shadowMap.needsUpdate = true;
  }
  updateSky(); // 조명·안개·노출을 현재 시각 기준으로 다시 쓴다
  return { reason, force, ...recovery, npcFaces };
}
/** 복귀 후 모바일 EGL 웨이크업 지연을 고려한 안전 재점검: rAF 2프레임 뒤 + ~300ms 뒤 1회 (타이머 중복 방지). */
export function scheduleResumeRecheck() {
  if (typeof requestAnimationFrame === "function")
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!glContextLost) { checkAndRestoreProceduralTextures({ force: false }); recoverNpcV2Textures({ force: false }); }
    }));
  if (resumeRecheckTimer) clearTimeout(resumeRecheckTimer);
  resumeRecheckTimer = setTimeout(() => {
    resumeRecheckTimer = 0;
    if (!glContextLost) { checkAndRestoreProceduralTextures({ force: false }); recoverNpcV2Textures({ force: false }); }
  }, 300);
}
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault(); // 복원 이벤트를 받을 수 있게 한다
  glContextLost = true;
});
canvas.addEventListener("webglcontextrestored", () => {
  glContextLost = false;
  refreshRenderState({ reason: "webglcontextrestored", force: true });
});
addEventListener("pageshow", (e) => {
  if (e.persisted) refreshRenderState({ reason: "pageshow", force: true });
});
export function frame(now) {
  requestAnimationFrame(frame);
  if (glContextLost) { last = now; return; } // 복원 전에는 그리지 않는다
  const realDt = Math.min(0.25, Math.max(0, (now - last) / 1000));
  acc += realDt;
  last = now;
  while (acc >= FIXED_DT) { step(FIXED_DT); acc -= FIXED_DT; }
  updateQuality(realDt);
  updateAudioPlace();
  syncMeshes(Math.min(realDt, 0.05));
  updateNpcV2Faces(); // NPC v2(소림): 카메라·플레이어 거리 히스테리시스로 얼굴 슬롯 장착/반환, 프레임당 최대 2장 굽기
  if (!tryPostRender(renderer, scene, camera)) {
    skyUniforms.linearOut.value = isPostEnabled() ? 1 : 0;
    renderer.render(scene, camera);
  }
  updateRenderStats();
}
// ---------- 세이브/이어하기 (docs/spec-review.md 지속성) ----------
// 자동 저장은 sim 틱(30초마다)과 페이지 숨김/종료 시점에 한다.
{
  // 세이브 데이터로 게임을 시작/재개한다 (이어하기·파일 가져오기 공용)
  const startFromSave = async (data) => {
    const sum = saveSummary(data);
    const at = applySaveData(data);
    M.lastTitle = titleFor(S.player.standing);
    if (at.wilderness) { restoreWilderness(at.wilderness); restoreBoatVoyage(); } // 항해 중이면 배·선원·수적 복원
    else {
      await preloadNpcProfiles(at.locationId); // 이어하기 거점 프로필을 먼저 받아 두고 NPC를 세운다(로딩 타이밍 0)
      loadLocation(at.locationId, "travel");
      // 저장한 자리 그대로 선다 (역참으로 순간이동하지 않는다)
      S.player.pos.set(at.playerPos.x, at.playerPos.y, at.playerPos.z);
    }
    if (!S.boatVoyage) {
      S.player.pos.y = groundHeight(S.player.pos.x, S.player.pos.z, S.player.pos.y + 0.6);
      S.player.vy = 0; S.player.airPeakY = null;
    }
    S.started = true;
    $("startOverlay").style.display = "none";
    toast(`📜 ${sum.day}일차, 강호로 돌아왔다. 세계는 너를 기억하고 있다`, 4200);
  };
  const saved = loadSaveData();
  if (saved) {
    const sum = saveSummary(saved);
    const loc = locationById(sum.locationId);
    const btn = $("btnContinue");
    btn.style.display = "";
    const originName = originDefById(saved.affiliation?.originId)?.name;
    const sectName = sectDefById(saved.affiliation?.sectId)?.name;
    $("continueInfo").textContent =
      `${originName || FACTION_START[sum.faction].name}` +
      `${sectName ? ` · ${sectName} 소속` : ""} · ${sum.day}일차 · ` +
      `${saved.wilderness ? "야외 길 위" : (loc ? loc.name : sum.locationId)}에서 이어진다`;
    $("newGameNote").style.display = "";
    btn.addEventListener("click", () => {
      const data = loadSaveData();
      if (data) startFromSave(data);
    });
  }
  if (!saved && rawSaveExists()) {
    // 원본은 있는데 복구까지 실패한 경우: 조용히 사라진 것처럼 보이지 않게
    // 알리고, 새 게임을 고르기 전까지 원본을 덮어쓰지 않는다.
    const note = $("newGameNote");
    if (note) {
      note.style.display = "";
      note.textContent = "⚠ 저장된 기록을 읽을 수 없어 이어하기를 열지 못했다. " +
        "원본은 그대로 남아 있으니, 아래 '세이브 파일 내보내기'로 원본을 받아 둘 수 있다. " +
        "새 게임을 시작하면 원본을 덮어쓴다.";
    }
  }
  // 세이브 파일 내보내기/가져오기 (다른 PC·폰에서 이어하기)
  const doExport = () => {
    if (S.started) saveGame(); // 현재 상태부터 저장하고 그걸 내보낸다
    const name = downloadSaveFile();
    toast(name ? `📜 세이브 파일을 내보냈다: ${name}` : "내보낼 세이브가 없다", 3600);
  };
  const fileInput = $("saveFileInput");
  const doImportClick = () => { fileInput.value = ""; fileInput.click(); };
  for (const id of ["btnExportSave", "btnExportSaveStart"]) {
    const b = $(id); if (b) b.addEventListener("click", doExport);
  }
  for (const id of ["btnImportSave", "btnImportSaveStart"]) {
    const b = $(id); if (b) b.addEventListener("click", doImportClick);
  }
  if (fileInput) fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const existing = loadSaveData();
    if ((existing || S.started) && typeof confirm === "function" &&
        !confirm("지금 세이브를 가져온 파일로 덮어쓴다. 계속하겠는가?")) return;
    const res = await importSaveFile(file);
    if (!res.ok) {
      toast(`세이브 파일을 읽을 수 없다: ${res.errors.join(", ")}`, 4200);
      return;
    }
    startFromSave(res.data);
  });
  const saveNow = $("btnSaveNow"), del = $("btnDeleteSave"), state = $("saveState");
  if (saveNow) saveNow.addEventListener("click", () => {
    const ok = saveGame();
    if (state) state.textContent = ok ? "저장됨" : "저장 실패";
    // 저장하면 상세 패널을 닫아 화면이 어둡게 남아 있지 않게 한다
    // (2026-12-27 피드백: 저장했더니 화면이 어두워짐).
    if (ok) $("detailPanel").classList.remove("open");
    toast(ok ? "📜 저장했다. 다음에 와도 세계는 기억한다" : "저장할 수 없다 (저장소 문제)", 3000);
  });
  if (del) del.addEventListener("click", () => {
    // 저장 버튼 바로 옆이라 오터치로 지워지지 않게 확인을 받는다
    if (typeof confirm === "function" &&
        !confirm("세이브를 정말 지우겠는가? 이어하기가 사라진다.")) return;
    deleteSave();
    if (state) state.textContent = "삭제됨";
    toast("세이브를 지웠다. 다음 시작은 새 강호다", 3000);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { saveGame(); setAudioSuspended(true); }
    else {
      setAudioSuspended(false);
      if (!glContextLost) {
        // 복귀: 픽셀이 비어 확인된 절차 캔버스만 새 캔버스로 복구(force=false).
        // 건강한 텍스처는 재업로드하지 않아 모바일 GPU 스파이크·깜빡임을 피한다.
        refreshRenderState({ reason: "visible", force: false });
        scheduleResumeRecheck(); // EGL 웨이크업 지연 대비 rAF×2 + ~300ms 안전 재점검
      }
    }
  });
  addEventListener("pagehide", () => saveGame());
}
// ---------- 시작 선택: 진영 → 출신(문파·집단·지점) 2단계 ----------
// 선택지는 data/sects.json 데이터로 분리돼 있고 (fetch 실패 시 내장 복사본),
// 출신마다 장단점이 표시되며 출신은 세이브에 남는다 (docs/faction-balance.md).
const FACTION_CHOICES = [
  ["jeongpa", "정파", "구파일방·세가 중 출신 문파를 고른다. 규율과 지원, 느린 대신 단단한 성장."],
  ["sapa", "사파", "녹림·흑도·수로채·스승 소집단 중 고른다. 자유롭고 빠르지만 토벌과 신용의 세계."],
  ["magyo", "마교", "천마신교 본산 또는 접경 전초(혈운관) 시작. 가장 빠른 성장, 대신 정파와 적대하고 중원까지 접경을 거쳐야 한다."],
  ["nangin", "낭인 (독자 노선)", "시작 도시를 고른다. 규율도 보호도 없다. 문파 입문은 나중에 스스로 연다."],
];
// 큰 도시(항주 등)는 첫 거점을 만드는 데 몇 초 걸려 브라우저가 멈춘 것처럼
// 보인다. 로딩 막을 두 프레임 먼저 그려 "눌렀는데 반응이 없다"는 인상을 없앤다
// (2026-12-29 실제 브라우저에서 낭인(항주) 시작 시 3초 넘게 멈추던 문제).
async function startNewGameSmooth(originId) {
  const ov = $("loadingOverlay"), txt = $("loadingText");
  const hubId = originDefById(originId)?.hubId;
  if (ov) { const name = originDefById(originId)?.name || "강호"; if (txt) txt.textContent = `${name} — 거점을 짓는 중…`; ov.style.display = "flex"; }
  if (hubId) await preloadNpcProfiles(hubId); // 출신 거점 프로필 JSON(정파 7개 거점)을 먼저 받아 두고 NPC를 세운다
  if (!ov) { startNewGame(originId); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { startNewGame(originId); }
    finally { ov.style.display = "none"; }
  }));
}
export function startNewGame(originId) {
  resetWeather(); // 새 강호의 첫 하늘은 출신 거점 기후로 다시 굴린다
  S.magyo = null; // 마교 서열은 신입(24위)부터 다시 (magyo.js 기본값)
  S.bounty = null; // 현상금 장부는 빈 상태부터 (crime.js 기본값)
  S.story = null; // 주이야기 1막은 처음부터 (story.js 기본값)
  S.lootDrops = []; S.player.armed = false; // 전리품·무장 초기화
  S.player.weapon = "sword"; S.player.weaponDrawn = false; // 주무기·발도 상태 초기화
  // 로드맵 24절: 새 강호는 내공 가득·피로 0·숙면 버프 없음
  S.player.qi = S.player.maxQi || 100; S.player.fatigue = 0; S.player.restBuffUntil = 0;
  S.weaponSlots = { hip: "sword", back: null }; // 주무기 2슬롯 기본값 (허리 검)
  S.hunting = null; // 사냥 기록도 빈 상태부터 (wildlife.js 기본값)
  S.infoNetwork = null; // 개방 정보망 쿨다운도 빈 상태부터 (info-network.js)
  S.vistaBook = {}; // 강호 명승 화첩도 새 강호와 함께 비운다 (vista-core.js)
  vistaState.id = null; vistaState.dwell = 0; vistaState.active = false; vistaState.blend = 0;
  vistaPoint = null; vistaLastX = null; vistaLastZ = null; clearVistaPhotoMode();
  const origin = applyOrigin(originId);
  if (!origin) return false;
  refreshMartialStats(); // 시작 무공 영구 수치 반영
  M.lastTitle = titleFor(S.player.standing);
  loadLocation(origin.hubId, "start");
  if (origin.spawn) {
    const [x, z] = origin.spawn;
    const y = groundHeight(x, z, 99);
    S.player.pos.set(x, sanitizeSpawnY(y, S.hubBaseY), z);
  }
  S.started = true;
  saveGame(); // 새 게임 시작 즉시 저장 (기존 세이브 덮어씀)
  $("startOverlay").style.display = "none";
  toast(`${origin.intro} 경계를 걸어 나가면 야외 길이 이어진다. (지도 M·나침반)`, 5600);
  return true;
}
{
  const factionBox = $("factionBtns"), originBox = $("originBtns");
  const renderOrigins = (faction) => {
    if (!originBox) return;
    originBox.innerHTML = "";
    originBox.style.display = "flex";
    if (factionBox) factionBox.style.display = "none";
    for (const origin of originsForFaction(originDefs(), faction)) {
      const b = document.createElement("button");
      b.className = "factionBtn";
      b.dataset.origin = origin.id;
      b.innerHTML = "";
      const title = document.createElement("span");
      title.textContent = origin.name;
      const small = document.createElement("small");
      small.textContent = `장점: ${origin.pros} · 단점: ${origin.cons}` +
        ` (평판 ${origin.standing > 0 ? "+" : ""}${origin.standing} · 신용 ${origin.credit} · 금화 ${origin.gold}냥)`;
      b.appendChild(title); b.appendChild(small);
      // 진영 버튼을 누른 같은 탭이 그 자리의 출신까지 눌러 시작해 버리지 않게,
      // 출신 버튼에서 새로 시작된 눌림이 있을 때만 실행한다 (메뉴와 같은 방지).
      let down = false, downY = 0;
      b.addEventListener("pointerdown", (e) => { down = true; downY = e.clientY; });
      // 스크롤 제스처로 넘어가면 pointercancel이 오고, 크게 움직인 뒤의
      // click은 선택이 아니다 (스크롤하다 출신이 눌리는 일 방지)
      b.addEventListener("pointercancel", () => { down = false; });
      b.addEventListener("pointerup", (e) => {
        if (Math.abs(e.clientY - downY) > 12) down = false;
      });
      b.addEventListener("click", (e) => {
        const fresh = down; down = false;
        if (fresh || !e.detail) startNewGameSmooth(origin.id);
      });
      originBox.appendChild(b);
    }
    const back = document.createElement("button");
    back.className = "factionBtn";
    back.textContent = "← 진영 다시 고르기";
    let backDown = false, backDownY = 0;
    back.addEventListener("pointerdown", (e) => {
      backDown = true; backDownY = e.clientY;
    });
    back.addEventListener("pointercancel", () => { backDown = false; });
    back.addEventListener("pointerup", (e) => {
      if (Math.abs(e.clientY - backDownY) > 12) backDown = false;
    });
    back.addEventListener("click", (e) => {
      const fresh = backDown; backDown = false;
      if (!fresh && e.detail) return;
      originBox.style.display = "none";
      if (factionBox) factionBox.style.display = "flex";
    });
    originBox.appendChild(back);
  };
  if (factionBox) {
    for (const [faction, name, desc] of FACTION_CHOICES) {
      const b = document.createElement("button");
      b.className = "factionBtn";
      b.dataset.faction = faction;
      const title = document.createElement("span");
      title.textContent = name;
      const small = document.createElement("small");
      small.textContent = desc;
      b.appendChild(title); b.appendChild(small);
      b.addEventListener("click", () => renderOrigins(faction));
      factionBox.appendChild(b);
    }
  }
}
$("mapCloseBtn").addEventListener("click", closeMap);
// 지도 조작: 드래그 이동 · 핀치/휠 확대 · 버튼 (모바일 터치 포함)
$("mapZoomIn").addEventListener("click", () => mapZoomAt(1.45));
$("mapZoomOut").addEventListener("click", () => mapZoomAt(1 / 1.45));
$("mapFitBtn").addEventListener("click", mapFitAll);
$("mapMeBtn").addEventListener("click", () => mapCenterPlayer(Math.max(mapView.zoom, 4.2)));
{
  const box = $("mapBox"), pointers = new Map();
  let lastPinch = 0, dragStart = null;
  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = box.getBoundingClientRect();
    mapZoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  box.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#mapControls")) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragStart = { x: e.clientX, y: e.clientY };
    M.mapDragMoved = false;
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { // 핀치 줌
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch > 0 && d > 0) {
        const r = box.getBoundingClientRect();
        mapZoomAt(d / lastPinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      }
      lastPinch = d; M.mapDragMoved = true;
    } else if (pointers.size === 1) { // 드래그 이동
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (dragStart && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 10) M.mapDragMoved = true;
      if (M.mapDragMoved) {
        const sc = mapScale();
        mapView.cx -= dx / sc; mapView.cy -= dy / sc;
        clampMapView(); renderMap();
      }
    }
  });
  const endPointer = (e) => {
    // 탭(드래그 아님)이면 가장 가까운 노드를 선택한다. pointer capture가
    // 노드 버튼의 click을 가로채므로 선택 판정은 여기서 한다.
    if (e.type === "pointerup" && pointers.size === 1 && !M.mapDragMoved &&
        !e.target.closest?.("#mapControls")) {
      const r = box.getBoundingClientRect();
      selectMapNodeAt(e.clientX - r.left, e.clientY - r.top);
    }
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (pointers.size === 0) setTimeout(() => { M.mapDragMoved = false; }, 0);
  };
  box.addEventListener("pointerup", endPointer);
  box.addEventListener("pointercancel", endPointer);
}

// ---------- 테스트 진입 (?test=1 / test.html, docs/test-entry.md) ----------
// 그래픽 스크린캡처·자동 테스트가 시작 화면(진영/출신 선택)에서 막히지 않게
// 기본 캐릭터로 바로 3D 장면에 들어간다. 테스트 모드는 세이브를 쓰지 않는다
// (save.js saveGame 가드). 파라미터: origin, hub, x, z, yaw(도), time(HH:MM),
// weather(clear/cloudy/rain/storm/fog/snow/dust), freeze=1(시간 정지).
export function parseTestParams(search) {
  const q = new URLSearchParams(search || "");
  if (q.get("test") !== "1") return null;
  const num = (key) => {
    const v = q.get(key);
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  let gameMin = null;
  const time = q.get("time");
  if (time) {
    const m = time.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) gameMin = (Number(m[1]) % 24) * 60 + Math.min(59, Number(m[2] || 0));
    else if (Number.isFinite(Number(time)))
      gameMin = Math.floor(((Number(time) % 24) + 24) % 24 * 60);
  }
  const weather = q.get("weather");
  const out = {
    origin: q.get("origin") || "origin_nangin_hangzhou",
    hub: q.get("hub") || null,
    x: num("x"), z: num("z"), yawDeg: num("yaw"),
    gameMin,
    weather: WEATHER_KINDS.includes(weather) ? weather : null,
    freeze: q.get("freeze") === "1",
  };
  // 캡처 보조 파라미터(지정했을 때만 포함): y(강제 바닥 높이), camdist(카메라 거리), campitch(카메라 높낮이, 도)
  const y = num("y"); if (y !== null) out.y = y;
  const camDist = num("camdist"); if (camDist !== null) out.camDist = camDist;
  const camPitchDeg = num("campitch"); if (camPitchDeg !== null) out.camPitchDeg = camPitchDeg;
  const camYawDeg = num("camyaw"); if (camYawDeg !== null) out.camYawDeg = camYawDeg;
  // 매화장 등반 검수 보조: climb=N(0번 기둥부터) · climbMs=누적 ms — 실제 등반 상태기계로 그 자리에 선다
  const climb = num("climb"); if (climb !== null) out.climb = climb;
  const climbMs = num("climbMs"); if (climbMs !== null) out.climbMs = climbMs;
  // 실연(實演) 검수 보조: demo=plum&demoPole=7 / demo=dummy&demoDummy=2&demoPower=90&demoHold=3
  const demo = q.get("demo"); if (demo) out.demo = demo;
  const demoPole = num("demoPole"); if (demoPole !== null) out.demoPole = demoPole;
  const demoDummy = num("demoDummy"); if (demoDummy !== null) out.demoDummy = demoDummy;
  const demoPower = num("demoPower"); if (demoPower !== null) out.demoPower = demoPower;
  const demoHold = num("demoHold"); if (demoHold !== null) out.demoHold = demoHold;
  const demoFreeze = q.get("demoFreeze") === "1"; if (demoFreeze) out.demoFreeze = true;
  // 약초밭 솟음·채집 검수 보조: herbDemo=1(라운드 배치) · herbRare=1 · herbPicked/herbCombo/herbElapsed/herbSpirits
  if (q.get("herbDemo") === "1") out.herbDemo = true;
  if (q.get("herbRare") === "1") out.herbRare = true;
  if (q.get("herbHold") === "1") out.herbHold = true; // 검수용: 라운드 시간·약초 나이를 멈춰 배치 고정
  const herbLayout = q.get("herbLayout"); if (herbLayout) out.herbLayout = herbLayout; // spirit = 영초만 네 밭에
  for (const k of ["herbPicked", "herbCombo", "herbElapsed", "herbSpirits"]) {
    const v = num(k); if (v !== null) out[k] = v;
  }
  // 36단계 경지 미리보기(테스트 전용, 세이브 제외): realmScore=70 → 5축을 그 점수로, testLightness=80 → 경공 축만
  const realmScore = num("realmScore"); if (realmScore !== null) out.realmScore = realmScore;
  const testLightness = num("testLightness"); if (testLightness !== null) out.testLightness = testLightness;
  // 항주 낚시 파일럿 검수 보조: fishSpot=1(잔교 끝 즉시 스폰) · fishWaterWalk=1(수면 위 스폰, 기본 testLightness=72=절정 후기)
  //   · fishDemo=cast|bite|reel|caught (고정 포즈/HUD) · fishSpecies=만년화리 등 어종 고정
  if (q.get("fishSpot") === "1") out.fishSpot = true;
  if (q.get("fishWaterWalk") === "1") out.fishWaterWalk = true;
  const fishDemo = q.get("fishDemo"); if (fishDemo) out.fishDemo = fishDemo;
  const fishSpecies = q.get("fishSpecies"); if (fishSpecies) out.fishSpecies = fishSpecies;
  // 절경 조망 A/B 검수 보조: vista=0이면 조망 연출을 끄고 일반 시야를 찍는다
  if (q.get("vista") === "0") out.vistaOff = true;
  return out;
}
export function startTestEntry(params) {
  if (!params) return false;
  S.testMode = true; // startNewGame의 즉시 저장부터 막는다
  let origin = params.origin;
  if (!originDefById(origin)) {
    console.warn(`[test] 모르는 origin ${origin} — 기본 출신으로 시작`);
    origin = "origin_nangin_hangzhou";
  }
  if (!startNewGame(origin)) return false;
  if (params.hub && params.hub !== S.locationId) {
    if (locationById(params.hub)) loadLocation(params.hub, "travel");
    else console.warn(`[test] 모르는 hub ${params.hub} — 출신 거점 유지`);
  }
  if (params.x !== null || params.z !== null) {
    const x = params.x ?? S.player.pos.x, z = params.z ?? S.player.pos.z;
    const y = params.y ?? groundHeight(x, z, 99);
    S.player.pos.set(x, sanitizeSpawnY(y, S.hubBaseY), z);
  }
  if (params.yawDeg !== null) S.player.yaw = params.yawDeg * Math.PI / 180;
  if (params.camPitchDeg != null) setCamPitch(params.camPitchDeg * Math.PI / 180);
  if (params.camYawDeg != null) setCamYaw(params.camYawDeg * Math.PI / 180);
  if (params.camDist != null) S.testCamDist = params.camDist;
  if (params.climb != null) {
    const c = debugStartPlumClimb(params.climb, params.climbMs ?? 0);
    if (c) S.player.pos.set(c.x, c.y, c.z);
  }
  if (params.gameMin !== null) S.gameMin = params.gameMin;
  if (params.weather) forceWeather(params.weather, 0.85, 100000);
  if (params.freeze) S.timeScale = 0;
  vistaTestDisabled = params.vistaOff === true;
  // 항주 낚시 검수 스폰: 답수무흔 기본 경지(절정 후기 = 72)는 다른 경지 파라미터가 없을 때만
  if (params.fishWaterWalk && params.testLightness == null && params.realmScore == null) params.testLightness = 72;
  if (params.realmScore != null || params.testLightness != null) {
    const clamp0 = (v) => Math.max(0, Math.min(100, v));
    const axesOverride = {};
    if (params.realmScore != null) {
      const r = clamp0(params.realmScore);
      for (const k of ["martial", "innerQi", "lightness", "medicine", "grit"]) axesOverride[k] = r;
    }
    if (params.testLightness != null) axesOverride.lightness = clamp0(params.testLightness);
    M.realmPreview = { axesOverride };
  }
  if (params.fishSpot) {
    // 잔교 끝 상호작용 지점 — 운하(동쪽)·소용돌이를 바라본다
    S.player.pos.set(HZ_FISHING.station.x - 0.3, HZ_FISHING.pier.deckTop, HZ_FISHING.pier.z);
    S.player.vy = 0; S.player.yaw = Math.PI / 2;
    setCamYaw(-Math.PI / 2);
    if (params.camDist == null) S.testCamDist = 8.5;
    if (params.camPitchDeg == null) setCamPitch(0.34);
  }
  if (params.fishWaterWalk) {
    // 답수무흔으로 선 운하 수면 위 (소용돌이 근처) — 수면 높이 y = surfaceY
    S.player.pos.set(252.4, HZ_FISHING.surfaceY, HZ_FISHING.pier.z);
    S.player.vy = 0; S.player.yaw = Math.PI / 2;
    setCamYaw(-Math.PI / 2);
    if (params.camDist == null) S.testCamDist = 9.5;
    if (params.camPitchDeg == null) setCamPitch(0.3);
  }
  if (typeof document !== "undefined" && document.body)
    document.body.dataset.testMode = "ready";
  if (typeof window !== "undefined") {
    window.__ganghohaengTest = { started: true, origin, hub: S.locationId,
      x: S.player.pos.x, z: S.player.pos.z, gameMin: S.gameMin,
      climb: params.climb ?? null };
    // 실연 검수 훅 (?test=1 전용)
    window.__testHerbStart = (opts) => debugHerbStart(Object.assign({
      forceRare: !!params.herbRare, picked: params.herbPicked ?? 0, combo: params.herbCombo ?? 0,
      elapsed: params.herbElapsed ?? 0, spirits: params.herbSpirits ?? 0, hold: !!params.herbHold,
      layout: params.herbLayout,
    }, opts || {}));
    const herbSnap = () => {
      const st = S.herbGame || {};
      return { active: !!st.active, elapsed: st.elapsed || 0, picked: st.picked || 0, combo: st.combo || 0,
        bestCombo: st.bestCombo || 0, bestPicks: st.bestPicks || 0,
        condition: st.condition || null,
        sprouts: (st.sprouts || []).map((sp) => ({ id: sp.id, kind: sp.kind, stage: sp.stage, age: sp.age, bed: sp.bed, slot: sp.slot, x: sp.x, z: sp.z })) };
    };
    window.__testHerbState = () => {
      const snap = herbSnap();
      const pill = $("herbPill"), txt = $("herbPillText"), chip = $("herbPillSpirit");
      snap.hudText = txt ? txt.textContent : null;
      snap.hudChip = chip && chip.style.display !== "none" ? chip.textContent : null;
      snap.hudVisible = !!(pill && pill.style.display !== "none");
      snap.herbCount = S.inventory ? (S.inventory.herb || 0) : 0;
      snap.herbDay = (S.courtyard && S.courtyard.herb && S.courtyard.herb[S.locationId]) || null;
      snap.gold = S.player.gold; snap.energy = S.player.energy; snap.qi = S.player.qi; snap.fatigue = S.player.fatigue; snap.gameMin = S.gameMin;
      snap.diag = { errs: (typeof window !== "undefined" && window.__errs) || [],
        garden: !!M.herbGarden, fx: !!M.herbGameFx, stations: (S.courtyardStations || []).length,
        chunkKids: M.chunkGroup ? M.chunkGroup.children.length : -1,
        cam: camera.position.toArray().map((v) => Math.round(v * 10) / 10),
        pos: S.player.pos.toArray().map((v) => Math.round(v * 10) / 10), camDist: S.testCamDist || 9.5 };
      return snap;
    };
    // 항주 낚시 검수 훅 (?test=1 전용): fishDemo 고정 포즈 · 상태 스냅숏
    window.__testFishing = (mode, opts) => debugFishing(mode, opts || {});
    window.__testFishingState = () => fishingDebugState();
    if (params.fishDemo) {
      const r = debugFishing(params.fishDemo, { species: params.fishSpecies });
      console.log("[test] fishing demo", JSON.stringify(r));
    }
    window.__testDemoPlumMaster = (poleIdx, opts) => debugPlumMaster(poleIdx, opts || {});
    // 36단계 경지 검수 훅: 현재 경지 요약(5축·진행도·다음 보상·경공 도약) + 화면 문구
    window.__testRealmState = () => {
      const v = currentRealmSummary();
      const axisTitles = {};
      for (const k of Object.keys(v.axisRealms)) axisTitles[k] = v.axisRealms[k].title;
      const txt = (id) => { const el = $(id); return el ? el.textContent : null; };
      const byId = (id) => $(id);
      return {
        overallScore: v.overallScore,
        overall: { title: v.overall.title, titleHanja: v.overall.titleHanja, rank: v.overall.rank,
          progressPct: v.overall.progressPct, nextTitle: v.overall.nextTitle, nextHint: v.overall.nextHint,
          majorIndex: v.overall.majorIndex, colorName: v.overall.colorName },
        axes: v.axes, axisTitles,
        lightnessProfile: v.lightnessProfile,
        preview: M.realmPreview || null,
        hudRealmText: txt("realmHudTitle") + " " + txt("realmHudStep"),
        panel: { title: txt("realmTitle"), step: txt("realmStep"), next: txt("realmNextText"),
          pct: txt("realmPct"), hint: txt("realmHintLine"), jump: txt("realmJumpLine"),
          barWidth: byId("realmBarFill") ? byId("realmBarFill").style.width : null,
          axisRows: Array.from(document.querySelectorAll("#realmAxes .realmAxisRow"))
            .map((r) => r.textContent) },
      };
    };
    window.__testDummyStrike = (dummyIdx, power, opts) => debugDummyStrike(dummyIdx, power, opts || {});
    // 텍스처 복구 검수 훅 (2026-12-31): 백그라운드 eviction 재현 → 새로고침 없이 자동 복원 증명.
    window.__testTextureRecovery = {
      evict: (kinds) => debugEvictProceduralCanvases(kinds || null),
      // 옛 동작(무조건 tex.needsUpdate=true) 재현: 비워진 캔버스를 GPU에 덮어써 까맣게 만든다.
      simulateOldReupload: () => {
        const textures = new Set();
        scene.traverse((obj) => {
          const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
          for (const mat of mats) {
            for (const v of Object.values(mat)) if (v && v.isTexture) textures.add(v);
            if (mat.uniforms)
              for (const u of Object.values(mat.uniforms)) if (u && u.value && u.value.isTexture) textures.add(u.value);
          }
        });
        let n = 0;
        for (const tex of textures) { tex.needsUpdate = true; n++; }
        return n;
      },
      check: (opts) => checkAndRestoreProceduralTextures(opts || {}),
      refresh: (opts) => refreshRenderState(Object.assign({ reason: "test" }, opts || {})),
      health: () => proceduralCanvasHealth(),
      stats: () => textureStats(),
    };
    // NPC 원형 모델 v2 검수 훅 (?test=1 전용): 활성 슬롯 수·상한 24·hit/miss·NPC별 DNA 요약·eviction 재현/복구
    const npcPoolHook = (opts) => npcV2TestSummary(opts || {});
    npcPoolHook.evict = () => evictNpcFaceCanvases();
    npcPoolHook.recover = () => recoverNpcV2Textures({ force: false });
    npcPoolHook.refresh = () => recoverNpcV2Textures({ force: true });
    npcPoolHook.check = () => npcV2TestSummary({ limit: 0 });
    window.__testNpcPool = npcPoolHook;
    // NPC LOD 성능 검수 훅 (?test=1 전용): 마지막 프레임 LOD 요약·품질·렌더 예산
    window.__testPerf = () => {
      const r = renderer.info && renderer.info.render ? renderer.info.render : {};
      return {
        quality: QUALITY.level, visibility: currentWeatherEffects().visibility,
        lod: npcLodStats ? { ...npcLodStats } : null,
        render: { calls: r.calls ?? null, triangles: r.triangles ?? null },
        memory: renderer.info && renderer.info.memory ? { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures } : null,
      };
    };
    // 스크린샷 검수용 토스트 훅 (?test=1 전용): 실제 게임 문구를 고정 시간(기본 15분) 띄워 캡처한다.
    window.__testToast = (msg, ms = 900000) => { toast(msg, ms); return msg; };
    // 다단타격 검수 훅 (?test=1 전용): 활성 시퀀스 읽기 전용 스냅숏
    window.__testHitDispatchState = () => getActiveHitSequence();
    // 주무기 2슬롯·자동 발도/납도 검수 훅 (?test=1 전용)
    window.__testWeaponState = () => ({
      weapon: S.player.weapon || null, weaponDrawn: !!S.player.weaponDrawn, armed: S.player.armed === true,
      slots: { ...S.weaponSlots },
      transition: getActiveWeaponTransition(),
      hitSeq: !!getActiveHitSequence(),
      heroClip: playerMesh?.playerHero?.currentClip ?? null,
      heroActionClip: playerMesh?.playerHero?.actionClip ?? null,
      heroLoadout: playerMesh?.playerHero?.loadout ?? [],
      energy: S.player.energy, qi: S.player.qi, fatigue: S.player.fatigue, techniqueCd: S.player.techniqueCd,
    });
    window.__testPlayerStrikeDummy = (dummyIdx) => debugPlayerTapDummy(dummyIdx);
    // 절경 조망 A/B 검수용: 조망 연출을 잠시 끄거나 켠다(같은 화면·같은 시각 비교)
    window.__testVistaDisable = (on) => { vistaTestDisabled = !!on; return vistaTestDisabled; };
    // 절경 조망 검수 훅 (?test=1 전용): 상태·안개·운해·FOV·배너·화첩 스냅숏
    window.__testVistaState = () => {
      const sd = vistaSceneDebug();
      const p = S.player;
      const match = (!S.wilderness && p)
        ? matchVistaPoint({ hubId: S.locationId, x: p.pos.x, y: p.pos.y - (S.hubBaseY || 0), z: p.pos.z, yaw: camYaw })
        : null;
      const el = (id) => document.getElementById(id);
      return {
        disabled: vistaTestDisabled,
        active: vistaState.active,
        blend: Math.round(vistaState.blend * 1000) / 1000,
        dwell: Math.round(vistaState.dwell * 100) / 100,
        pointId: vistaState.id, pointName: vistaPoint ? vistaPoint.name : null,
        matchId: match ? match.id : null,
        bannerOn: !!(el("vistaBanner") && el("vistaBanner").classList.contains("on")),
        bannerName: el("vistaBannerName") ? el("vistaBannerName").textContent : null,
        bannerPhase: el("vistaBannerPhase") ? el("vistaBannerPhase").textContent : null,
        bannerPoem: el("vistaBannerPoem") ? el("vistaBannerPoem").textContent : null,
        photoBtnOn: !!(el("vistaPhotoBtn") && el("vistaPhotoBtn").classList.contains("on")),
        photoMode: isVistaPhotoMode(),
        bodyClass: document.body.classList.contains("vista-photo"),
        weather: currentWeather().kind,
        fogFactor: Math.round(computeVistaFogFactor(vistaTestDisabled ? 0 : vistaState.blend, currentWeather().kind) * 1000) / 1000,
        energy: Math.round(p.energy * 100) / 100, maxEnergy: p.maxEnergy || 100,
        pos: [Math.round(p.pos.x * 100) / 100, Math.round(p.pos.y * 100) / 100, Math.round(p.pos.z * 100) / 100],
        camYaw: Math.round(camYaw * 1000) / 1000,
        vistaBook: serializeVistaBook(S.vistaBook),
        ...sd,
      };
    };
    window.__testMasteryState = () => ({
      hub: S.locationId,
      dummies: (M.dummies || []).map((d, i) => ({
        i, x: d.x, z: d.z, tier: d.state?.tier || null,
        deg: d.state ? Math.round(Math.hypot(d.state.ax, d.state.az) * 180 / Math.PI * 10) / 10 : 0,
      })),
      master: M.masteryDemo?.plum?.state?.master?.phase || null,
      masterPos: M.masteryDemo?.plum?.state?.master?.pos || null,
      novice: M.masteryDemo?.plum?.state?.novice?.phase || null,
    });
    if (params.herbDemo) {
      const r = debugHerbStart({
        forceRare: !!params.herbRare, picked: params.herbPicked ?? 0, combo: params.herbCombo ?? 0,
        elapsed: params.herbElapsed ?? 0, spirits: params.herbSpirits ?? 0, hold: !!params.herbHold,
        layout: params.herbLayout,
      });
      console.log("[test] herb demo", JSON.stringify(r));
    }
    if (params.demo === "plum") {
      const r = debugPlumMaster(params.demoPole ?? 7, { freeze: params.demoFreeze ?? true });
      console.log("[test] demo plum", JSON.stringify(r));
    } else if (params.demo === "dummy") {
      const r = debugDummyStrike(params.demoDummy ?? 2, params.demoPower ?? 90,
        { hold: params.demoHold ?? 3 });
      console.log("[test] demo dummy", JSON.stringify(r));
    }
  }
  console.log(`[test] entered origin=${origin} hub=${S.locationId} ` +
    `pos=(${S.player.pos.x.toFixed(1)},${S.player.pos.z.toFixed(1)}) ` +
    `gameMin=${Math.round(S.gameMin)} weather=${params.weather || "auto"}`);
  return true;
}

// 지도 이동 버튼 없음: 지도는 위치 확인용, 이동은 직접 걸어서 한다.
const testParams = typeof location !== "undefined"
  ? parseTestParams(location.search) : null;
if (testParams) {
  // 검수 진입(?test=1&hub=…): 출신 거점과 지정 거점의 프로필 JSON 을 먼저 받아 두고 첫 씬을 세운다
  const bootHubs = [testParams.hub, originDefById(testParams.origin)?.hubId].filter(Boolean);
  await Promise.all(bootHubs.map((h) => preloadNpcProfiles(h)));
}
if (!startTestEntry(testParams)) {
  await preloadNpcProfiles("inn_village"); // 시작 화면 배경(객잔 마을) NPC 도 2줄 이름표·v2 로 섭니다
  loadLocation("inn_village", "travel"); // 시작 화면 배경 + 객잔 청크 준비
}
ensureTransitionPack(); // 발도/납도 전환 클립 팩(anims_transition)을 백그라운드로 미리 받아 둔다 (미로드여도 스왑 즉시 경로로 동작)
ensureWeaponBasicPack(); // 무기별 기본공격 단타 팩(anims_weapon_basic)을 백그라운드로 미리 받아 둔다 (미로드여도 맨손 단타 폴백)
requestAnimationFrame(frame);

