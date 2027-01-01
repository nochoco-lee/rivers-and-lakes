// input.js — 키보드/터치 입력
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js";
import { canvas } from "./scene.js";
import { closeMap, openMap } from "./map.js";
import { $ } from "./dom.js";
import { toast } from "./ui.js";
import { toggleMute, unlockAudio } from "./audio.js";
import { cancelMenu } from "./actions.js";
import { toggleArmed } from "./armed.js";
import { CAM_DEFAULT_PITCH, clampCamPitch } from "./camera-orbit.js";
import { clampFirstPersonPitch } from "./first-person-core.js";
import { parseTimeScale } from "./time-scale.js";

// ---------- 입력 (PC + 모바일 → 추상 명령) ----------
export const input = { moveX: 0, moveZ: 0, dash: false, leap: false, attack: false, technique: false, interact: false, disguise: false, meditate: false,
  dashHeld: false, leapHeld: false }; // 누르고 있는 상태(홀드): 경공 지속·도약 모으기 (#5068)
export const keys = {};
export let camYaw = 0, camPitch = CAM_DEFAULT_PITCH; // 카메라 궤도 각 (음수 = 하늘 올려다보기)
export function setCamYaw(v) { camYaw = v; } // 하네스/디버그용 시점 방향 설정
export function setCamPitch(v) { camPitch = clampCamPitch(v); } // 하네스/디버그용 카메라 높낮이 (CAM_PITCH_MIN..CAM_PITCH_MAX)

addEventListener("keydown", (e) => {
  unlockAudio(); // 첫 입력에서 오디오 시작 (자동재생 정책)
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === "Space") { input.dash = true; input.dashHeld = true; e.preventDefault(); } // 경공 대시 (누르는 즉시, 누르는 만큼)
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") { input.leap = true; input.leapHeld = true; } // 도약 (누르면 모으기, 떼면 발사)
  if (e.code === "KeyF") input.attack = true;
  if (e.code === "KeyG") input.technique = true; // 초식 (내공 소모)
  if (e.code === "KeyE") input.interact = true;
  if (e.code === "KeyQ") input.disguise = true;
  if (e.code === "KeyR") input.meditate = true;
  if (e.code === "Escape") { cancelMenu(); if (S.mapOpen) closeMap(); }
  if (e.code === "KeyT" && S.started && !S.menuOpen) toggleArmed(); // 무장/해제 (R은 운기 전용)
  if (e.code === "KeyM") { if (S.mapOpen) closeMap(); else openMap(); }
  if (e.code === "KeyI") $("detailPanel").classList.toggle("open"); // 소지품 패널
  if (e.code === "KeyN") toast(toggleMute() ? "🔇 소리를 껐다 (N)" : "🔊 소리를 켰다 (N)", 1600);
});
addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (e.code === "Space") input.dashHeld = false;
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") input.leapHeld = false;
});

// 카메라 드래그 (마우스/터치 공용) + 클릭 공격
export let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  unlockAudio();
  if (e.pointerType === "touch" && e.clientX < innerWidth * 0.45) return; // 왼쪽은 조이스틱 영역
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  camYaw -= dx * 0.005;
  // 시점 변경은 1인칭에서도 기존 드래그 그대로. 클램프만 1인칭 범위(위아래 대칭)로 바꾼다.
  const clampPitch = document.body.classList.contains("first-person")
    ? clampFirstPersonPitch : clampCamPitch;
  camPitch = clampPitch(camPitch + dy * 0.004); // 위로 끌면(dy<0) 하늘 올려다보기
  drag.x = e.clientX; drag.y = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  if (drag && e.pointerId === drag.id && e.pointerType === "mouse" &&
      !document.body.classList.contains("first-person") && // 1인칭은 경치 감상 — 클릭 공격 없음
      drag.moved < 6 && performance.now() - drag.t < 350) input.attack = true; // 클릭 = 공격
  drag = null;
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// 모바일: 가상 조이스틱 + 버튼
// 미리보기 환경에서 터치 감지가 실패하는 경우가 있어 항상 표시 (PC에서는 마우스로도 조작 가능)
document.body.classList.add("touch");
export const joy = { active: false, id: null, x: 0, y: 0 };
{
  const base = $("joyBase"), knob = $("joyKnob");
  const setKnob = (dx, dy) => knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  base.addEventListener("pointerdown", (e) => { joy.active = true; joy.id = e.pointerId; base.setPointerCapture(e.pointerId); move(e); });
  base.addEventListener("pointermove", (e) => { if (joy.active && e.pointerId === joy.id) move(e); });
  const end = (e) => { if (e.pointerId === joy.id) { joy.active = false; joy.x = joy.y = 0; setKnob(0, 0); } };
  base.addEventListener("pointerup", end); base.addEventListener("pointercancel", end);
  function move(e) {
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy), max = 44;
    if (d > max) { dx *= max / d; dy *= max / d; }
    joy.x = dx / max; joy.y = dy / max; setKnob(dx, dy);
  }
  const bind = (id, key) => $(id).addEventListener("pointerdown", (e) => { e.preventDefault(); input[key] = true; });
  // 홀드 버튼(경공·도약): 누르는 동안 Held, 떼거나 취소·포커스 이탈하면 해제 (#5068)
  const holdPtr = { leap: null, dash: null };
  const bindHold = (id, key) => {
    const el = $(id);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      holdPtr[key] = e.pointerId;
      input[key] = true; input[key + "Held"] = true;
      try { el.setPointerCapture(e.pointerId); } catch { /* 캡처 미지원 환경 무시 */ }
    });
    const release = (e) => {
      if (holdPtr[key] !== null && e && e.pointerId !== undefined && e.pointerId !== holdPtr[key]) return;
      holdPtr[key] = null; input[key + "Held"] = false;
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
  };
  bind("btnAtk", "attack"); bind("btnTech", "technique"); bind("btnAct", "interact"); bind("btnDis", "disguise"); bind("btnMed", "meditate");
  bindHold("btnDash", "dash"); bindHold("btnLeap", "leap");
  // 손가락이 버튼 밖에서 떨어지거나 끊겨도 홀드가 끼이지 않는다
  const releaseHoldPointer = (e) => {
    for (const key of ["leap", "dash"])
      if (holdPtr[key] !== null && holdPtr[key] === e.pointerId) { holdPtr[key] = null; input[key + "Held"] = false; }
  };
  addEventListener("pointerup", releaseHoldPointer);
  addEventListener("pointercancel", releaseHoldPointer);
  // 창 포커스 이탈·탭 숨김: 누르고 있던 상태를 모두 놓는다 (모으기·경공 끼임 방지)
  const releaseAllHeld = () => {
    input.leapHeld = false; input.dashHeld = false;
    holdPtr.leap = holdPtr.dash = null;
  };
  addEventListener("blur", releaseAllHeld);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAllHeld(); });
  $("btnMap").addEventListener("pointerdown", (e) => { e.preventDefault(); if (S.mapOpen) closeMap(); else openMap(); });
}
// 전역 touchmove 차단은 게임 화면의 당겨 새로고침·고무줄 스크롤만 막는다.
// 시작 화면(진영/출신 선택)·메뉴·패널처럼 실제로 스크롤되는 영역 안에서는
// 막으면 안 된다 — 예전에는 무조건 막아 실기기에서 선택 화면이 전혀
// 스크롤되지 않았다 (CSS pan-y만으로는 이 핸들러를 이길 수 없다).
const SCROLLABLE_IDS = new Set(["startOverlay", "originBtns", "menuBtns",
  "detailPanel", "questPanel", "mapInfo"]);
export function isScrollableTouchTarget(target) {
  let el = target;
  for (let depth = 0; el && depth < 12; depth++, el = el.parentElement) {
    if (el.id && SCROLLABLE_IDS.has(el.id)) return true;
    if (typeof el.scrollHeight === "number" &&
        typeof el.clientHeight === "number" &&
        el.scrollHeight > el.clientHeight + 1 &&
        typeof getComputedStyle === "function") {
      const oy = getComputedStyle(el).overflowY;
      if (oy === "auto" || oy === "scroll") return true;
    }
  }
  return false;
}
document.addEventListener("touchmove", (e) => {
  if (!isScrollableTouchTarget(e.target)) e.preventDefault();
}, { passive: false });
// 배속 조절 (검증용, 기본 6배속=하루 실제 4시간)
// .speedBtn은 표시 설정·저장 버튼도 쓰는 공용 스킨 클래스라, data-scale 있는
// 버튼에만 배속 핸들러를 단다. 없으면 Number(undefined)=NaN이 timeScale에
// 들어가 gameMin·평판까지 오염된다 (2027-01-02 위치 표시 검은 화면).
document.querySelectorAll(".speedBtn[data-scale]").forEach((btn) => {
  btn.addEventListener("click", () => {
    S.timeScale = parseTimeScale(btn.dataset.scale, S.timeScale);
    document.querySelectorAll(".speedBtn[data-scale]").forEach((b) => b.classList.toggle("on", b === btn));
    toast(`⏱ 배속 ${S.timeScale}x — ${fmtClock(S.gameMin)}`, 1800);
  });
});

