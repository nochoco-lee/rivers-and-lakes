// sign-clearance.js — 열린 건물(openBuilding) 문기둥·가로 현판·문 앞 등롱의 상호 여유 (순수, THREE 비의존)
//
// hub-templates.js openBuilding() 이 이 수치를 그대로 써서 메시를 만든다.
// 규칙(2026-12-31 사용자 지적 #5605 "간판을 아직 가리는거 안보여?"):
//  1) 문기둥 꼭대기는 가로 현판 아랫변 '아래'에서 멈춘다 — 붉은 문기둥 2개가 현판 글자를 세로로 꿰뚫지 않는다.
//  2) 현판 앞면 z 는 벽·인방 앞면(d/2)과 문기둥 앞면(d/2+0.27)보다 앞에 선다.
//  3) 문 앞 등롱과 그 매단 기둥도 현판 아랫변 아래에 머문다(낮은 건물에서는 등롱이 조금 내려온다).
//  4) 세로 간판(깃발)은 현판 오른쪽 바깥에 따로 선다 — 현판 넓이와 겹치지 않는다.
// tests/building-sign-clearance.test.ts 가 이 함수를 여러 치수와 전 29거점 열린 건물 전부에 돌려 검증한다.

export const WALL_T = 0.35;               // 앞벽 두께(인방 두께) — openBuilding
export const DOOR_WIDE_MIN = 9;           // 이 폭 이상이면 넓은 문(2.2m)
export const DOOR_W_WIDE = 2.2, DOOR_W_NARROW = 1.8;
export const DOOR_MAX_H = 2.3;            // 문틀 높이 상한 (hWall - 0.5 와의 최솟값)

// 가로 현판: 간판 널(받침)과 글씨 면(plane)
export const SIGN_CENTER_UP = 0.52;       // 간판 널 중심 y = hWall - 0.52
export const SIGN_BACKING_H = 0.92;       // 간판 널 세로 → 아랫변 hWall - 0.98
export const SIGN_BACKING_D = 0.12;       // 간판 널 두께
export const SIGN_PLANE_H = 0.8;          // 글씨 면 세로
export const SIGN_W_FRAC = 0.72, SIGN_W_MAX = 4.6; // 가로 = min(w*0.72, 4.6)
export const SIGN_BACKING_OFF = 0.28;     // 받침 널 중심 z = d/2 + 0.28 → 앞면 d/2 + 0.34
export const SIGN_PLANE_OFF = 0.36;       // 글씨 면 z = d/2 + 0.36

// 문기둥
export const PILLAR_R = 0.13;
export const PILLAR_OFF_Z = 0.14;         // 문기둥 중심 z = d/2 + 0.14 → 앞면 d/2 + 0.27
export const PILLAR_GAP_X = 0.18;         // 문기둥 x = ±(doorW/2 + 0.18)
export const PILLAR_HEAD_UP = 0.12;       // 문틀(doorH) 위로 조금 올라 인방을 받치는 머리
export const PILLAR_MIN_H = 1.6;
export const PILLAR_TOP_CLEAR = 0.04;     // 문기둥 꼭대기와 현판 아랫변 사이 최소 여유

// 문 앞 등롱 + 매단 기둥
export const LAMP_R = 0.17, LAMP_H = 0.44;
export const LAMP_OFF_X = 0.55, LAMP_OFF_Z = 0.4;
export const LAMP_Y_IDEAL = 2.45;         // 등롱 중심 높이(기본)
export const LAMP_POST_TOP_IDEAL = 3.1;   // 매단 기둥 꼭대기(기본)
export const LAMP_POST_H = 0.5;           // 매단 기둥 길이(기본)
export const LAMP_POST_SINK = 0.07;       // 매단 기둥이 등롱 위 뚜껑 속에 박히는 깊이
export const LAMP_CLEAR = 0.06;           // 등롱·매단 기둥과 현판 아랫변 사이 여유

// 세로 간판(간판 깃발)
export const VBOARD_W = 0.46, VBOARD_H = 1.78, VBOARD_D = 0.09;
export const VBOARD_OFF_X = 0.45, VBOARD_OFF_Z = 0.4, VBOARD_CENTER_UP = 0.97;

/** 열린 건물 외벽 높이(hWall). 랜드마크 탑(pagoda)은 지상 1층만 열린 전각으로 낮춘다. */
export function openHallWallHeight(h, pagoda = false) {
  return pagoda ? Math.max(4.6, Math.min(6.2, h * 0.22)) : h;
}

/**
 * openBuilding() 문·현판·문기둥·등롱·세로 간판의 로컬 치수 한 벌 (로컬 +z = 정문 앞).
 * opts.signDrop: 현판을 그만큼 내려 단다(기본 0). 낙양 겹처마 변주처럼 처마·들보 장식이
 * 현판 윗부분 앞을 지나가는 건물에서만 쓴다(luoyang-buildings.js DOUBLE_EAVE_SIGN_DROP).
 * 문기둥·등롱·매단 기둥은 모두 signBottom 에서 파생되므로 함께 내려온다.
 */
export function openHallSignLayout(w, d, hWall, opts = {}) {
  const doorW = w >= DOOR_WIDE_MIN ? DOOR_W_WIDE : DOOR_W_NARROW;
  const doorH = Math.min(DOOR_MAX_H, hWall - 0.5);

  const signW = Math.min(w * SIGN_W_FRAC, SIGN_W_MAX);
  const signDrop = Math.max(0, Number(opts.signDrop) || 0);
  const signY = hWall - SIGN_CENTER_UP - signDrop;
  const signBottom = signY - SIGN_BACKING_H / 2; // = hWall - 0.98 - signDrop
  const signTop = signY + SIGN_BACKING_H / 2;
  const signBackZ = d / 2 + SIGN_BACKING_OFF;
  const signBackFrontZ = signBackZ + SIGN_BACKING_D / 2;
  const signPlaneZ = d / 2 + SIGN_PLANE_OFF;

  // 벽 앞면과 인방 앞면은 같은 평면(d/2) — 인방 상자는 중심 d/2 - WALL_T/2, 두께 WALL_T
  const wallFrontZ = d / 2;
  const lintelFrontZ = d / 2;

  const pillarX = doorW / 2 + PILLAR_GAP_X;
  const pillarZ = d / 2 + PILLAR_OFF_Z;
  const pillarFrontZ = pillarZ + PILLAR_R; // d/2 + 0.27
  // 문틀 위로 머리만 올리고, 어떤 건물 높이에서도 현판 아랫변 아래에서 끝난다
  const pillarH = Math.min(Math.max(PILLAR_MIN_H, doorH + PILLAR_HEAD_UP), signBottom - PILLAR_TOP_CLEAR);
  const pillarTopY = pillarH;

  // 문 앞 등롱: 현판 아랫변 아래로 들어가는 만큼만 내려오고 매단 기둥도 같은 선을 넘지 않는다
  const lampX = doorW / 2 + LAMP_OFF_X;
  const lampZ = d / 2 + LAMP_OFF_Z;
  const lampY = Math.min(LAMP_Y_IDEAL, signBottom - LAMP_CLEAR - LAMP_H / 2);
  const lampTopY = lampY + LAMP_H / 2;
  const lampPostTopY = Math.min(LAMP_POST_TOP_IDEAL, signBottom - LAMP_CLEAR);
  const lampPostBottomY = lampTopY - LAMP_POST_SINK;
  const lampPostH = Math.max(0.08, lampPostTopY - lampPostBottomY);

  // 세로 간판: 현판 오른쪽 바깥 (겹치면 바깥으로 더 민다)
  const vboardX = Math.max(w / 2 - VBOARD_OFF_X, signW / 2 + VBOARD_W / 2 + 0.05);
  const vboardLeftX = vboardX - VBOARD_W / 2;
  const vboardY = hWall - VBOARD_CENTER_UP;

  return {
    doorW, doorH, signW, signY, signDrop, signBottom, signTop,
    signBackZ, signBackFrontZ, signPlaneZ, wallFrontZ, lintelFrontZ,
    pillarX, pillarZ, pillarR: PILLAR_R, pillarFrontZ, pillarH, pillarTopY,
    lampX, lampZ, lampR: LAMP_R, lampH: LAMP_H, lampY, lampTopY,
    lampPostTopY, lampPostBottomY, lampPostH,
    vboardX, vboardLeftX, vboardY,
  };
}
