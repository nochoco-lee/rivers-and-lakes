// hub-preview-plan.js — 거점 실루엣 프록시 계획 (순수 계산, THREE·DOM 없음)
// 2027-01-01: 기존 프리뷰는 중심 거리 532m부터 건물마다 메시를 세워(항주 300개+)
// 드로우콜이 컸고, 경계가 큰 거점은 도착 직전에야 실루엣이 드러나 갑자기
// 나타나는 것처럼 보였다. 이제 경계 사각형까지의 거리 기준으로 훨씬 먼 곳
// (620m)부터 옅게 드러나고, 건물·지붕·성벽·나무를 병합 메시 하나로 만든다.
// 밤에는 등롱 빛 점들이 먼저 보인다. 이름표는 넣지 않는다 (분위기로 읽힌다).
import { canalBridgeZs, layoutRoadSegments, terraceTopAt } from "./road-grounding.js";
import { rectDistance } from "./hub-arrival.js";
import { gateJoinPlan } from "./gate-join-plan.js";

/** 경계 사각형까지 이 거리 안에 들어오면 실루엣을 세운다. */
export const HUB_PREVIEW_LOAD_DIST = 620;
/** 이 거리보다 멀어지면 실루엣을 치운다 (히스테리시스). */
export const HUB_PREVIEW_DROP_DIST = 700;
/** 페이드: LOAD_DIST에서 투명, 이 거리에서 완전히 드러난다. */
export const HUB_PREVIEW_FADE_FULL_DIST = 380;
/** 실루엣 예산: 병합 메시 1개 + 지면 격자 1개 + 물 1개 + 등롱 점 1개, 삼각형 상한. */
export const HUB_PREVIEW_MAX_MESHES = 4;
export const HUB_PREVIEW_MAX_TRIANGLES = 12000;
export const HUB_PREVIEW_MAX_LANTERNS = 160;
export const HUB_PREVIEW_MAX_TREES = 48;

export function hubPreviewRectDist(bounds, dx, dz) {
  return rectDistance(dx, dz, bounds);
}
export function hubPreviewShouldLoad(bounds, dx, dz) {
  return hubPreviewRectDist(bounds, dx, dz) <= HUB_PREVIEW_LOAD_DIST;
}
export function hubPreviewShouldDrop(bounds, dx, dz) {
  return hubPreviewRectDist(bounds, dx, dz) > HUB_PREVIEW_DROP_DIST;
}
/** 배가 거점 경계에 이만큼 가까워지면 실루엣을 지우기 시작한다.
 *  항로 종점이 거점 중심(나루터)이라, 경계 안까지 실루엣을 켜 두면
 *  배가 건물 덩어리를 뚫고 지나간다. 경계 밖에서는 실루엣을 보여
 *  무한·수로채 같은 강 거점도 배에서 진입 전에 건물이 보이게 한다. */
export const HUB_PREVIEW_BOAT_FADE_DIST = 90;
/** 거리별 실루엣 불투명도 0..1 (먼 곳에서는 안개 속에 옅게).
 *  aboard(배 항해 중)면 경계 90m 안쪽으로 갈수록 옅어져 경계에서 사라진다. */
export function hubPreviewOpacity(rectDist, aboard = false) {
  let fade;
  if (rectDist >= HUB_PREVIEW_LOAD_DIST) fade = 0;
  else if (rectDist <= HUB_PREVIEW_FADE_FULL_DIST) fade = 1;
  else fade = (HUB_PREVIEW_LOAD_DIST - rectDist) /
    (HUB_PREVIEW_LOAD_DIST - HUB_PREVIEW_FADE_FULL_DIST);
  if (aboard) fade *= Math.max(0, Math.min(1, rectDist / HUB_PREVIEW_BOAT_FADE_DIST));
  return fade;
}
/** 지면 격자는 경계에 이만큼 가까워지면 사라진다. 실제 지형 청크(플레이어
 *  주변 180m)가 이미 깔린 구간에서 단색 지면판이 그 위를 덮으면, 물가에서
 *  거대한 연두색 판이 물 위로 뻗은 것처럼 보인다 (2027-01-02 무한 서쪽
 *  보고: 경계 12m 밖, 하천 수면 0.8m 위로 기준고도 1.3m 지면판이 뻗음). */
export const HUB_PREVIEW_GROUND_FADE_NEAR = 60;
export const HUB_PREVIEW_GROUND_FADE_FAR = 180;
export function hubPreviewGroundOpacity(rectDist, aboard = false) {
  const t = (rectDist - HUB_PREVIEW_GROUND_FADE_NEAR) /
    (HUB_PREVIEW_GROUND_FADE_FAR - HUB_PREVIEW_GROUND_FADE_NEAR);
  return hubPreviewOpacity(rectDist, aboard) * Math.max(0, Math.min(1, t));
}

const rotXZ = (x, z, ry) => ry
  ? [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)]
  : [x, z];

/**
 * 레이아웃 → 실루엣 계획. 좌표는 거점 로컬(기준고도 0)이며, 렌더링 쪽에서
 * 그룹 y를 hubBaseElevation만큼 올려 실제 거점 씬과 같은 높이에 앉힌다.
 * boxes: {w,h,d,color,x,y,z,rotX,rotY} / cones: {rTop,rBottom,h,color,x,y,z,seg}
 * waters: boxes와 같은 모양 / lanterns: {x,y,z,color}
 */
export function hubPreviewPlan(layout, opts = {}) {
  const boxes = [], cones = [], waters = [], lanterns = [];
  if (!layout || !layout.bounds)
    return { boxes, cones, waters, lanterns, ground: null, triangles: 0 };
  const b = layout.bounds;
  // grounded(떠 보이는 거점): 평평한 지면 원반·길을 생략하고 건물 벽을
  // skirtDepth만큼 아래로 연장해 지형에 닿게 한다. 실루엣 자체는 생략하지
  // 않는다 — 진입 전에 건물이 전혀 안 보이다 도착 순간 나타나는 것이 문제였다.
  const skirt = Math.max(0, opts.skirtDepth || 0);
  const grounded = skirt > 0;
  const box = (w, h, d, color, x, y, z, rotX = 0, rotY = 0) =>
    boxes.push({ w, h, d, color, x, y, z, rotX, rotY });
  // 벽 연장 박스: 윗면(top)은 그대로 두고 아래로만 늘린다.
  const wallBox = (w, h, d, color, x, top, z, rotY = 0) =>
    box(w, h + skirt, d, color, x, top - (h + skirt) / 2, z, 0, rotY);
  // 지면: 경계 사각형 격자. 예전엔 경계+24m 단색 상자 한 장이라, 하천이
  // 경계를 스치는 거점(무한 서쪽 등)에서는 지면판이 수면 위로 그대로 뻗어
  // 거대한 연두색 판으로 보였다. 이제 정점 높이를 실제 지형에 맞추고,
  // 기준고도보다 0.75m 넘게 낮은 셀(하천 바닥·물가)은 비워 물이 드러나게
  // 한다. groundSampleAt(x,z)는 기준고도 대비 지형 높이(m)를 돌려준다.
  let ground = null;
  if (!grounded) {
    const minX = b.minX - 12, maxX = b.maxX + 12;
    const minZ = b.minZ - 12, maxZ = b.maxZ + 12;
    const cols = Math.max(8, Math.min(24, Math.round((maxX - minX) / 26)));
    const rows = Math.max(8, Math.min(24, Math.round((maxZ - minZ) / 26)));
    const sampleAt = typeof opts.groundSampleAt === "function"
      ? opts.groundSampleAt : () => 0;
    const heights = [], omit = [];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const x = minX + (maxX - minX) * i / cols;
        const z = minZ + (maxZ - minZ) * j / rows;
        const rel = sampleAt(x, z);
        heights.push(Number.isFinite(rel) ? rel : 0);
      }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const corners = [j * (cols + 1) + i, j * (cols + 1) + i + 1,
          (j + 1) * (cols + 1) + i, (j + 1) * (cols + 1) + i + 1];
        omit.push(corners.some((k) => heights[k] < -0.75));
      }
    ground = { minX, maxX, minZ, maxZ, cols, rows,
      color: layout.ground?.color ?? 0x7fae56, heights, omit };
  }
  for (const road of grounded ? [] : layoutRoadSegments(layout)) {
    box(road.w, 0.06, road.d, road.color ?? 0xcbb98a, road.x,
      terraceTopAt(layout, road.x, road.z) + 0.02 + (road.roadIndex % 3) * 0.018,
      road.z, 0, road.rotationY || 0);
  }
  const building = (el) => {
    const w = el.w || 8, d = el.d || 6, h = el.h || 3.4, baseY = el.baseY || 0;
    const ry = el.rotationY || 0;
    wallBox(w, h, d, el.wallColor ?? 0xe8dcc0, el.x, baseY + h, el.z, ry);
    const slabD = d / 2 + 0.7;
    for (const s of [-1, 1]) {
      const [ox, oz] = rotXZ(0, s * d / 4, ry);
      box(w + 0.8, 0.18, slabD, el.roofColor ?? 0x4a4a55,
        el.x + ox, baseY + h + 0.42, el.z + oz, s * 0.42, ry);
    }
  };
  const gatePlan = gateJoinPlan(layout.elements || []);
  (layout.elements || []).forEach((el, elIndex) => {
    const baseY = el.baseY || 0;
    if (el.kind === "hall" || el.kind === "inn_building" || el.kind === "den_building") {
      building(el);
    } else if (el.kind === "wall" || el.kind === "fence") {
      const pieces = gatePlan.splits.get(elIndex) ||
        [{ x: el.x, z: el.z, w: el.w || 10, d: el.d || 1.2 }];
      for (const p of pieces)
        wallBox(p.w, el.h || 4.5, p.d, el.color ?? 0x9a8a76,
          p.x, baseY + (el.h || 4.5), p.z, el.rotationY || 0);
    } else if (el.kind === "gate") {
      const c = el.color ?? 0xa03a2a;
      const eastWest = Math.abs(Math.sin(el.rotationY || 0)) > 0.5;
      for (const s of [-1, 1]) {
        const px = eastWest ? el.x : el.x + s * 2.6;
        const pz = eastWest ? el.z + s * 2.6 : el.z;
        wallBox(0.5, 4.2, 0.5, c, px, baseY + 4.2, pz);
        lanterns.push({ x: px, y: baseY + 3.4, z: pz, color: 0xffa050 });
      }
      box(eastWest ? 0.7 : 7.2, 0.5, eastWest ? 7.2 : 0.7,
        0x4a4a55, el.x, baseY + 4.35, el.z);
    } else if (el.kind === "canal") {
      const cw = el.w || 7, cd = el.d || 60;
      waters.push({ w: cw, h: 0.08, d: cd, color: 0x4a7a9a, x: el.x, y: 0.05, z: el.z, rotX: 0, rotY: 0 });
      for (const bz of canalBridgeZs(layout, { x: el.x, z: el.z, w: cw, d: cd,
        minX: el.x - cw / 2, maxX: el.x + cw / 2, minZ: el.z - cd / 2, maxZ: el.z + cd / 2,
        bridges: el.bridges && el.bridges.length ? el.bridges : [el.z - 2] }))
        box(cw + 1.2, 0.3, 3, 0xb8a888, el.x, 0.62, bz);
    } else if (el.kind === "terrace") {
      wallBox(el.w || 34, el.h || 3, el.d || 6, el.color ?? 0x8a8a90,
        el.x, el.h || 3, el.z);
      box(el.w || 34, 0.18, el.d || 6, el.topColor ?? 0x7fae56,
        el.x, (el.h || 3) + 0.05, el.z);
    } else if (el.kind === "peak") {
      const s = el.scale || 8;
      cones.push({ rTop: 0.2, rBottom: s * 0.95, h: s * 1.6 + skirt,
        color: el.color ?? 0x8a8a90, x: el.x, y: s * 0.8 - skirt / 2, z: el.z, seg: 7 });
    } else if (el.kind === "stall" && (layout.elements || []).length <= 160) {
      wallBox(el.w || 2.4, 1.6, el.d || 1.4, el.color ?? 0xb05a3a, el.x, baseY + 1.6, el.z);
    }
    // table/chest/signpost/arena/courtyard/ramp 같은 작은 요소는 실루엣에서 생략
  });
  // 문·성벽 접합 채움·인방·지붕도 실루엣에 넣는다 (gate-join-plan).
  for (const f of gatePlan.fills)
    wallBox(f.w, f.h, f.d, f.color ?? 0x9a8a76, f.x, f.baseY + f.h, f.z);
  for (const gate of gatePlan.gates) {
    if (gate.lintel)
      box(gate.lintel.w, gate.lintel.y1 - gate.lintel.y0, gate.lintel.d,
        gate.lintel.color ?? 0x9a8a76, gate.lintel.x,
        (gate.lintel.y0 + gate.lintel.y1) / 2, gate.lintel.z);
    if (gate.roof)
      box(gate.roof.w, gate.roof.y1 - gate.roof.y0, gate.roof.d,
        gate.roof.color, gate.roof.x, (gate.roof.y0 + gate.roof.y1) / 2, gate.roof.z);
  }
  const props = layout.props || [];
  const trees = props.filter((p) => p.kind === "tree" || p.kind === "pine");
  const treeStep = Math.max(1, Math.ceil(trees.length / HUB_PREVIEW_MAX_TREES));
  for (let i = 0; i < trees.length; i += treeStep) {
    const p = trees[i], baseY = p.baseY || 0;
    wallBox(0.45, 2.2, 0.45, 0x6a4a30, p.x, baseY + 2.2, p.z);
    cones.push({ rTop: 0.15, rBottom: 1.9, h: 3.6, color: p.color ?? 0x4e8a44,
      x: p.x, y: baseY + 3.6, z: p.z, seg: 7 });
  }
  const lamps = props.filter((p) => p.kind === "lantern");
  const lampStep = Math.max(1, Math.ceil(lamps.length / HUB_PREVIEW_MAX_LANTERNS));
  for (let i = 0; i < lamps.length && lanterns.length < HUB_PREVIEW_MAX_LANTERNS; i += lampStep) {
    const p = lamps[i];
    lanterns.push({ x: p.x, y: (p.baseY || 0) + 2.6, z: p.z, color: p.color ?? 0xffa050 });
  }
  const groundCells = ground ? ground.omit.filter((o) => !o).length : 0;
  const triangles = (boxes.length + waters.length) * 12 + groundCells * 2 +
    cones.reduce((s, c) => s + c.seg * 4, 0);
  return { boxes, cones, waters, lanterns, ground, triangles, grounded, skirtDepth: skirt };
}
