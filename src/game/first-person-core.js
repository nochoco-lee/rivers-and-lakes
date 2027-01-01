// first-person-core.js — 1인칭 시점 순수 로직 (THREE·DOM 없음 → 노드 테스트에서 그대로 검증)
// 2027-01-01 사용자 지시: 황학루 발코니에서 반투명 건물에 가려 경치 감상이 어려워
// 1인칭 모드를 둔다. HUD는 대부분 숨기고 반투명 이동 조이스틱만 남기며,
// 시점 변경은 기존 카메라 드래그(camYaw·camPitch) 그대로 쓴다.
//
// ── 방향 규약 (기존 3인칭과 동일) ────────────────────────────────────
//  3인칭 궤도 카메라는 플레이어 기준 (sin(yaw), cos(yaw)) 쪽에 서서 플레이어를 본다.
//  따라서 플레이어가 바라보는 전방은 -(sin(yaw), cos(yaw))이고,
//  이동 입력 전진(W·조이스틱 위, sim.js moveWx/moveWz)과 같은 방향이다.
//  camPitch는 3인칭에서 내려다보기 양수·올려다보기 음수이므로,
//  1인칭 시선 앙각은 -camPitch다. 드래그 감각(위로 끌면 올려다봄)이 그대로 이어진다.

export const FP_EYE_HEIGHT = 1.62;        // 눈높이 (발 기준)
export const FP_MOUNTED_EYE_BONUS = 0.7;  // 승마 시 말 위 눈높이 가산 (main.js 모델 오프셋과 동일)
export const FP_PITCH_MIN = -1.25;        // camPitch 하한 = 시선 앙각 +71.6° (하늘 올려다보기)
export const FP_PITCH_MAX = 1.25;         // camPitch 상한 = 시선 앙각 -71.6° (발밑 내려다보기)
export const FP_LOOK_DIST = 10;           // lookAt 목표 거리

/** 1인칭에서 camPitch 클램프. 비유한값은 수평(0)으로. */
export function clampFirstPersonPitch(p) {
  const v = Number.isFinite(p) ? p : 0;
  return Math.max(FP_PITCH_MIN, Math.min(FP_PITCH_MAX, v));
}

/**
 * 1인칭 카메라 위치(눈)와 주시점.
 * 눈은 플레이어 위치에 그대로 두므로 벽·처마에 카메라가 박히지 않는다
 * (플레이어 충돌체가 이미 몸이 들어갈 수 있는 자리만 허용한다).
 * @param {{x:number,y:number,z:number,yaw:number,pitch:number,mounted?:boolean}} o
 */
export function computeFirstPersonCamera(o) {
  const eyeY = o.y + FP_EYE_HEIGHT + (o.mounted ? FP_MOUNTED_EYE_BONUS : 0);
  const pitch = clampFirstPersonPitch(o.pitch);
  const gaze = -pitch; // 시선 앙각
  const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
  const ch = Math.cos(gaze);
  return {
    camX: o.x, camY: eyeY, camZ: o.z,
    lookX: o.x + fx * ch * FP_LOOK_DIST,
    lookY: eyeY + Math.sin(gaze) * FP_LOOK_DIST,
    lookZ: o.z + fz * ch * FP_LOOK_DIST,
    gaze,
    forwardX: fx, forwardZ: fz,
  };
}

/**
 * 1인칭 자동 복귀 판정. 피격·쓰러짐·메뉴·지도처럼 액션 UI가 필요한 상황에서는
 * 3인칭으로 돌아가 HUD와 액션 버튼을 되살린다.
 * @param {{hurtT?:number,downed?:boolean,menuOpen?:boolean,mapOpen?:boolean}} s
 */
export function shouldExitFirstPerson(s) {
  if (!s) return false;
  return (s.hurtT || 0) > 0 || !!s.downed || !!s.menuOpen || !!s.mapOpen;
}

// 1인칭에서 숨기는 HUD 요소 id 목록 (index.html CSS body.first-person와 일치해야 한다).
// 남기는 것: 이동 조이스틱(#joyBase, 반투명)과 시점 전환 버튼(#btnView, 해제 수단).
export const FP_HIDDEN_HUD_IDS = Object.freeze([
  "hud", "chips", "questTracker", "compass", "edgeMarkers", "toast",
  "climbPill", "herbPill", "fishPill", "detailPanel", "locOverlay",
]);
export const FP_KEPT_IDS = Object.freeze(["joyBase", "btnView"]);
