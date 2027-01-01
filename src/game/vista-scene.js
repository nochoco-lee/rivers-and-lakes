// vista-scene.js — 절경 조망 연출 (안개 보간·운해·카메라·HUD 숨김)
// 판정·수치는 vista-core.js 순수 로직이 맡고, 여기는 씬/DOM 연결만 한다.
// main.js가 매 프레임 updateVista(dt)를 부르고, 카메라 거리에 vistaCamScale을 곱한다.
import { S } from "./state.js";
import { scene } from "./scene.js";
import { input, joy, keys, camYaw } from "./input.js";
import { currentWeather } from "./weather.js";
import { clockOf, fmtClock } from "./rules.js";
import { toast } from "./ui.js";
import {
  VISTAS, VISTA_CLOUD_BANDS, createVistaState, stepVista, vistaContains,
  vistaGazeOk, vistaFogScale, vistaCamScale, vistaCaption, recordVistaDiscovery,
} from "./vista-core.js";

const def = VISTAS[0];
const st = createVistaState();
let bands = null; // 운해 띠 메시 2장 (영역 진입 시 생성, 이탈·원복 완료 시 해제)
let captionEl = null, eyeBtn = null, badgeEl = null;
let hudHidden = false;
const HUD_IDS = ["hud", "joyBase", "touch", "chips", "compass", "questTracker", "toast", "edgeMarkers"];
const debugBadge = typeof location !== "undefined"
  && /[?&](vistaDebug|ycDebug)=1/.test(location.search || "");

export const vistaStats = { inZone: false, contemplating: false, fogBlend: 0,
  fogScale: 1, camScale: 1, cloudBands: 0, drawCalls: 0, hudHidden: false };
if (typeof window !== "undefined") window.__vistaStats = vistaStats;

function ensureDom() {
  if (captionEl || typeof document === "undefined") return;
  captionEl = document.createElement("div");
  captionEl.id = "vistaCaption";
  captionEl.style.cssText = "position:fixed;left:50%;top:9%;transform:translateX(-50%);"
    + "max-width:88vw;text-align:center;color:#fff8ea;text-shadow:0 1px 8px rgba(20,30,40,.75);"
    + "font-family:serif;pointer-events:none;opacity:0;transition:opacity 1.2s;z-index:40";
  document.body.appendChild(captionEl);
  eyeBtn = document.createElement("button");
  eyeBtn.id = "vistaEyeBtn";
  eyeBtn.textContent = "👁";
  eyeBtn.setAttribute("aria-label", "절경 스크린샷 모드 (HUD 숨김)");
  eyeBtn.style.cssText = "position:fixed;right:14px;bottom:172px;width:44px;height:44px;"
    + "border-radius:50%;border:1px solid rgba(255,248,234,.65);background:rgba(24,34,44,.45);"
    + "color:#fff8ea;font-size:20px;display:none;z-index:41;cursor:pointer";
  eyeBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); setHudHidden(!hudHidden); });
  document.body.appendChild(eyeBtn);
  document.addEventListener("pointerdown", (e) => {
    if (hudHidden && e.target !== eyeBtn) setHudHidden(false);
  }, true);
  if (debugBadge) {
    badgeEl = document.createElement("div");
    badgeEl.id = "vistaBadge";
    badgeEl.style.cssText = "position:fixed;left:10px;bottom:10px;z-index:42;color:#ffe9b8;"
      + "background:rgba(20,28,36,.72);padding:4px 8px;border-radius:6px;font-size:12px;pointer-events:none";
    document.body.appendChild(badgeEl);
  }
}

function setHudHidden(on) {
  hudHidden = !!on;
  for (const id of HUD_IDS) {
    const el = document.getElementById(id);
    if (el) el.style.visibility = hudHidden ? "hidden" : "";
  }
  if (eyeBtn) eyeBtn.style.opacity = hudHidden ? "0.35" : "1";
  vistaStats.hudHidden = hudHidden;
}

function makeBands() {
  const group = new THREE.Group();
  for (const band of VISTA_CLOUD_BANDS) {
    const geo = new THREE.PlaneGeometry(240, 170, 24, 1);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      // 서쪽 끝으로 갈수록 옅어지는 정점색 그라데이션 (텍스처 0장)
      const t = (pos.getX(i) / 240) + 0.5;
      const c = 0.82 + 0.18 * t;
      colors[i * 3] = c; colors[i * 3 + 1] = c * 0.985; colors[i * 3 + 2] = c * 0.95;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0, vertexColors: true, depthWrite: false,
      side: THREE.DoubleSide, fog: false,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(def.anchor.x - 95, band.y, def.anchor.z);
    mesh.renderOrder = 5;
    mesh.userData.baseOpacity = band.opacity;
    group.add(mesh);
  }
  scene.add(group);
  return group;
}

function disposeBands() {
  if (!bands) return;
  scene.remove(bands);
  for (const mesh of bands.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
  bands = null;
}

function playerMoving() {
  if (Math.hypot(joy.x, joy.y) > 0.18) return true;
  if (keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD
      || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight) return true;
  return !!(input.attack || input.technique || input.interact || input.dash
    || input.leap || input.disguise || input.meditate || S.player.swingT > 0);
}

function vistaBlocked() {
  const p = S.player;
  if (!S.started || S.menuOpen || S.mapOpen || S.duel || p.downed || p.meditating) return true;
  if (p.hurtT > 0) return true; // 피격 직후
  return (S.npcs || []).some((n) => n.hostileT > 0 && n.active && !n.downed && !n.dead
    && n.pos.distanceToSquared(p.pos) < 40 * 40); // 전투 중
}

/** 매 프레임 호출. updateSky가 정한 안개 밀도에 조망 배율을 얹는다. */
export function updateVista(dt) {
  ensureDom();
  const p = S.player;
  const inZone = !S.wilderness && vistaContains(def, S.locationId, p.pos);
  const moving = playerMoving();
  const blocked = vistaBlocked();
  // 카메라 수평 시선 = 궤도 반대 방향
  const facing = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
  const ev = stepVista(st, {
    inZone, moving, blocked, gazeOk: vistaGazeOk(def, facing),
    nowSec: performance.now() / 1000,
  }, dt);

  const scale = vistaFogScale(st.fogBlend, currentWeather().kind);
  if (scene.fog) scene.fog.density *= scale;

  if ((st.inZone || st.fogBlend > 0) && !bands) bands = makeBands();
  if (bands) {
    const t = performance.now() / 1000;
    bands.children.forEach((mesh, i) => {
      mesh.material.opacity = mesh.userData.baseOpacity * st.fogBlend;
      mesh.position.x = def.anchor.x - 95 + Math.sin(t * 0.05 + i * 1.7) * 3; // 천천히 흐른다
    });
    if (!st.inZone && st.fogBlend <= 0) disposeBands();
  }

  if (ev.contemplationStarted) {
    const { book, recorded } = recordVistaDiscovery(S.vistaBook, def.id, fmtClock(S.gameMin));
    S.vistaBook = book;
    if (recorded) toast(`🌅 강호 명승 화첩에 '${def.title}'을 새겼다`, 3600);
  }
  if (ev.healPct > 0) {
    // 내공·기력은 이 게임에서 같은 energy 스탯이다.
    p.energy = Math.min(p.maxEnergy, p.energy + p.maxEnergy * ev.healPct / 100);
  }
  if (captionEl) {
    if (ev.showCaption) {
      const c = clockOf(S.gameMin);
      const cap = vistaCaption(def, c.hour + c.minute / 60);
      captionEl.innerHTML = "";
      const title = document.createElement("div");
      title.textContent = cap.title;
      title.style.cssText = "font-size:19px;letter-spacing:.35em;margin-bottom:6px";
      const verse = document.createElement("div");
      verse.textContent = `"${cap.verse}"`;
      verse.style.cssText = "font-size:14px;line-height:1.55";
      const sub = document.createElement("div");
      sub.textContent = cap.subtitle;
      sub.style.cssText = "font-size:12px;opacity:.85;margin-top:4px";
      captionEl.append(title, verse, sub);
    }
    captionEl.style.opacity = st.contemplating && st.captionT > 0 ? "1" : "0";
  }
  if (eyeBtn) eyeBtn.style.display = st.contemplating ? "block" : "none";
  if (hudHidden && (moving || blocked || !st.contemplating)) setHudHidden(false);

  vistaStats.inZone = st.inZone;
  vistaStats.contemplating = st.contemplating;
  vistaStats.fogBlend = Math.round(st.fogBlend * 1000) / 1000;
  vistaStats.fogScale = Math.round(scale * 1000) / 1000;
  vistaStats.camScale = Math.round(vistaCamScale(st) * 1000) / 1000;
  vistaStats.cloudBands = bands ? bands.children.length : 0;
  vistaStats.drawCalls = bands ? bands.children.length : 0; // 운해 2콜이 전부
  if (badgeEl) badgeEl.textContent =
    `vista zone=${st.inZone} gaze=${vistaGazeOk(def, facing)} contemplate=${st.contemplating} `
    + `fog×${vistaStats.fogScale} cam×${vistaStats.camScale} draw+${vistaStats.drawCalls}`;
  return vistaStats;
}

export function vistaCameraScale() { return vistaCamScale(st); }
