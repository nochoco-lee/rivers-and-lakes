// ui-compass.js — 원형 나침반·버튼 라벨 순수 계산 (DOM·THREE 없음, 노드 테스트 대상)
// 2026-12-31 모바일 UI 개편: 가로 띠 나침반 → 원형 나침반(붉은 북쪽 바늘 회전 + 목표 금색 점).
// 규칙 수치는 src/core/geography.ts 컴퍼스 미러를 그대로 유지한다 (ui.js 가 재수출).
export const normalizeAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a <= -Math.PI) a += Math.PI * 2; return a; };
export const compassRelativeAngle = (bearing, yaw) => normalizeAngle((Math.PI - bearing) - (-yaw)); // 0=전방, +=오른쪽
// 나침반 반시야각 ±108°: 정북을 봐도 동·서가 양쪽에 보인다 (코어 COMPASS_HALF_FOV 미러)
export const COMPASS_HALF_FOV = Math.PI * 0.6;
export const COMPASS_TICKS = [
  ["북", 0, true], ["북동", Math.PI / 4, false], ["동", Math.PI / 2, true],
  ["동남", Math.PI * 3 / 4, false], ["남", Math.PI, true],
  ["남서", -Math.PI * 3 / 4, false], ["서", -Math.PI / 2, true],
  ["서북", -Math.PI / 4, false],
];
export const compassHeading = (yaw) => { const h = (-yaw) % (Math.PI * 2); return h < 0 ? h + Math.PI * 2 : h; };
export const compassPointName = (heading) =>
  COMPASS_TICKS[Math.round(compassHeading(-heading) / (Math.PI / 4)) % 8][0];
export const compassBarRatio = (rel, halfFov = COMPASS_HALF_FOV) => Math.abs(rel) > halfFov ? null : rel / halfFov;
export const edgeMarkerRatio = (rel) => {
  const sx = Math.sin(rel), sy = -Math.cos(rel), m = Math.max(Math.abs(sx), Math.abs(sy)) || 1;
  return { x: sx / m, y: sy / m };
};

// ---------- 원형 나침반 (2026-12-31 모바일 UI 개편) ----------
/** 원형 나침반 북쪽 바늘 회전각(도, SVG rotate 시계방향 +). 카메라 전방 heading 만큼 바늘을 반대로 돌린다. */
export const compassDialRotationDeg = (yaw) => {
  const deg = -(compassHeading(yaw) * 180) / Math.PI;
  return deg <= -180 ? deg + 360 : deg; // (-180, 180] 로 정규화 (남쪽 = 180)
};
/** 원형 나침반 가장자리 목표 금색 점 위치 (viewBox 100×100). rel=0 이 목표가 정면(위쪽), radius=40 이 테두리 안쪽. */
export const compassObjectiveMarker = (bearing, yaw, radius = 40) => {
  const rel = compassRelativeAngle(bearing, yaw);
  return { rel, relDeg: (rel * 180) / Math.PI, x: 50 + Math.sin(rel) * radius, y: 50 - Math.cos(rel) * radius };
};

// ---------- 우측 버튼 컴팩트 라벨 (2026-12-31) ----------
/** 초식 버튼의 짧은 한 줄 라벨용: "무당 면장" → "면장", "백보신권" → "백보신권" */
export function shortArtName(name) {
  const s = String(name || "").trim();
  const parts = s.split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : s;
}
/** 초식 버튼 라벨: 두 줄 대신 "초식 · 면장" 같은 한 줄 컴팩트 라벨. */
export function compactTechniqueLabel({ plan = null, cd = 0, armed = false, energy = 0 } = {}) {
  if (!plan) return "초식 · 없음";
  if (cd > 0) return `초식 · ${cd.toFixed(1)}초`;
  if (plan.requiresWeapon && !armed) return "초식 · 무장 필요";
  if (energy < plan.cost) return "초식 · 내공 부족";
  return `초식 · ${shortArtName(plan.artName)}`;
}
