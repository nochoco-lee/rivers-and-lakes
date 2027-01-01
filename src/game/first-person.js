// first-person.js — 1인칭 모드 상태·전환·HUD 숨김 (순수 로직은 first-person-core.js)
// 2027-01-01 사용자 지시: HUD 대부분 숨김 + 반투명 이동 조이스틱만 유지,
// 시점 변경은 기존 카메라 드래그 그대로. 전환은 #btnView 버튼 또는 V 키.
// 피격·쓰러짐·메뉴·지도에서는 3인칭으로 자동 복귀한다 (main.js가 매 프레임 판정).
import { S } from "./state.js";
import { $ } from "./dom.js";
import { camPitch, setCamPitch } from "./input.js";
import { shouldExitFirstPerson } from "./first-person-core.js";

let firstPerson = false;
let savedThirdPitch = null; // 1인칭 진입 전 3인칭 camPitch (복귀 시 복원)

export const isFirstPerson = () => firstPerson;

function syncButton() {
  const btn = $("btnView");
  if (!btn) return;
  btn.textContent = firstPerson ? "👁 3인칭" : "👁 1인칭";
  btn.setAttribute("aria-pressed", firstPerson ? "true" : "false");
  btn.title = firstPerson ? "3인칭 시점으로 돌아가기 (V)" : "1인칭 시점 — 경치 감상 (V)";
}

export function setFirstPerson(on) {
  const next = !!on;
  if (next === firstPerson) { syncButton(); return firstPerson; }
  firstPerson = next;
  if (firstPerson) {
    savedThirdPitch = camPitch;
    setCamPitch(0); // 눈높이 수평에서 시작 (3인칭 내려다보기 각을 끌고 오지 않는다)
  } else if (savedThirdPitch !== null) {
    setCamPitch(savedThirdPitch);
    savedThirdPitch = null;
  }
  document.body.classList.toggle("first-person", firstPerson);
  syncButton();
  return firstPerson;
}

export const toggleFirstPerson = () => setFirstPerson(!firstPerson);

/**
 * 매 프레임 자동 복귀 판정 (main.js 렌더 동기화에서 호출).
 * 피격·쓰러짐·메뉴·지도 상태면 3인칭으로 돌리고 true를 돌려준다.
 */
export function updateFirstPersonAutoExit() {
  if (!firstPerson) return false;
  const p = S.player;
  if (shouldExitFirstPerson({
    hurtT: p ? p.hurtT : 0, downed: p ? p.downed : false,
    menuOpen: S.menuOpen, mapOpen: S.mapOpen,
  })) {
    setFirstPerson(false);
    return true;
  }
  return false;
}

// 전환 버튼 + V 키. 액션 키(공격·초식·경공·도약·상호작용 등)는 1인칭에서
// 누르면 3인칭으로 복귀해 기존 동작이 그대로 이어지게 한다.
{
  const btn = $("btnView");
  if (btn) btn.addEventListener("pointerdown", (e) => { e.preventDefault(); toggleFirstPerson(); });
  const ACTION_KEYS = new Set(["KeyF", "KeyG", "Space", "ShiftLeft", "ShiftRight",
    "KeyE", "KeyQ", "KeyR", "KeyT", "KeyM", "KeyI", "Escape"]);
  addEventListener("keydown", (e) => {
    if (e.repeat || !S.started) return;
    if (e.code === "KeyV" && !S.menuOpen && !S.mapOpen) toggleFirstPerson();
    else if (firstPerson && ACTION_KEYS.has(e.code)) setFirstPerson(false);
  });
  syncButton();
}
