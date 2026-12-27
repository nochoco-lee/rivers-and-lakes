// input.js — 키보드/터치 입력
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { S } from "./state.js?v=202612271851";
import { canvas } from "./scene.js?v=202612271851";
import { closeMap, openMap } from "./map.js?v=202612271851";
import { $ } from "./dom.js?v=202612271851";
import { toast } from "./ui.js?v=202612271851";
import { toggleMute, unlockAudio } from "./audio.js?v=202612271851";
import { cancelMenu } from "./actions.js?v=202612271851";
import { toggleArmed } from "./armed.js?v=202612271851";

// ---------- 입력 (PC + 모바일 → 추상 명령) ----------
export const input = { moveX: 0, moveZ: 0, dash: false, leap: false, attack: false, interact: false, disguise: false, meditate: false };
export const keys = {};
export let camYaw = 0, camPitch = 0.42; // 카메라 궤도 각
export function setCamYaw(v) { camYaw = v; } // 하네스/디버그용 시점 방향 설정

addEventListener("keydown", (e) => {
  unlockAudio(); // 첫 입력에서 오디오 시작 (자동재생 정책)
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === "Space") { input.dash = true; e.preventDefault(); } // 경공 대시
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") input.leap = true; // 도약 (별도)
  if (e.code === "KeyF") input.attack = true;
  if (e.code === "KeyE") input.interact = true;
  if (e.code === "KeyQ") input.disguise = true;
  if (e.code === "KeyR") input.meditate = true;
  if (e.code === "Escape") { cancelMenu(); if (S.mapOpen) closeMap(); }
  if (e.code === "KeyR" && !e.repeat && S.started && !S.menuOpen) toggleArmed();
  if (e.code === "KeyM") { if (S.mapOpen) closeMap(); else openMap(); }
  if (e.code === "KeyI") $("detailPanel").classList.toggle("open"); // 소지품 패널
  if (e.code === "KeyN") toast(toggleMute() ? "🔇 소리를 껐다 (N)" : "🔊 소리를 켰다 (N)", 1600);
});
addEventListener("keyup", (e) => keys[e.code] = false);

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
  camPitch = Math.max(0.05, Math.min(1.25, camPitch + dy * 0.004));
  drag.x = e.clientX; drag.y = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  if (drag && e.pointerId === drag.id && e.pointerType === "mouse" &&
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
  bind("btnAtk", "attack"); bind("btnDash", "dash"); bind("btnLeap", "leap"); bind("btnAct", "interact"); bind("btnDis", "disguise"); bind("btnMed", "meditate");
  $("btnMap").addEventListener("pointerdown", (e) => { e.preventDefault(); if (S.mapOpen) closeMap(); else openMap(); });
}
document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
// 배속 조절 (검증용, 기본 6배속=하루 실제 4시간)
document.querySelectorAll(".speedBtn").forEach((btn) => {
  btn.addEventListener("click", () => {
    S.timeScale = Number(btn.dataset.scale);
    document.querySelectorAll(".speedBtn").forEach((b) => b.classList.toggle("on", b === btn));
    toast(`⏱ 배속 ${S.timeScale}x — ${fmtClock(S.gameMin)}`, 1800);
  });
});

