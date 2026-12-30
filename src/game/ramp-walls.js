// ramp-walls.js — 경사로 옆면·밑면 옹벽(쐐기 몸통)과 측면 진입 차단 계산
// 순수 기하 모듈: THREE·DOM·다른 모듈 없음 → 노드 테스트(tests/ramp-walls.test.ts)에서 그대로 검증.
//
// 배경(2026-12-31 사용자 제보, 무당산 wudang):
//   "이렇게 경사면만든것들 옆을 막아야할것같아 저 밑으로 들어가는건 좀 이상한것같아."
//   ramp 경사로는 두께 0.25m 슬래브 한 장뿐이라 옆에서 보면 슬래브 밑 삼각형이 뻥 뚫려 있다.
//   전 29거점 중 10거점·35개 ramp 전부에 대해:
//     · 외곽에 노출된 좌/우 옆면 → 슬래브 밑 지면(baseY)까지 석축 옹벽 + 계단식 차단 콜라이더
//     · 넓은 rough 위에 얹힌 path 처럼 다른 ramp 폭 안에 완전히 묻힌 옆면 → 옹벽·콜라이더 없음
//       (거친 비탈을 가로질러 걷는 플레이어가 보이지 않는 벽에 막히면 안 된다)
//     · 끝단 밑이 지면·테라스에 닿지 않고 공중에 뜬 경우(틈 > 0.2m) → 끝단 수직 옹벽
//     · 상부 입구·하부 입구(경사로 위 보행면)는 절대 막지 않는다:
//       측면 차단 띠의 top = 그 띠 구간의 lowest 경사로 높이 - CLEAR → 경사로 위를 걷는 발(feetY≈경사로 높이)은
//       언제나 top - STEP_TOLERANCE 위에 있어 통과하고, 지면(feetY=0)에서 밑으로 파고드는 발만 막는다.
//
// 좌표 규약: 경사로 축(axis)이 "z"면 진행(along)은 z, 폭(cross)은 x. "x"면 진행은 x, 폭은 z.
//   side 이름: "minX"|"maxX" (axis z 의 좌/우 옆면) · "minZ"|"maxZ" (axis x 의 좌/우 옆면)
//   end 이름:  "min"|"max" (진행축의 낮은/높은 쪽 끝단 — 데이터의 h0 쪽이 min)

export const RAMP_WALL_INSET = 0.02;      // 슬래브 가장자리에서 옹벽 바깥면까지 들이는 간격 (m)
export const RAMP_WALL_THICK = 0.35;      // 옹벽 두께 (m) — 슬래브 안쪽으로 파고 든다
export const RAMP_WALL_TOP_LIP = 0.02;    // 옹벽 윗선 = 경사로 보행면 + 이 값(슬래브 속에 숨어 틈 없이 맞물림)
export const RAMP_WALL_BAND = 2.0;        // 측면 차단 콜라이더 띠 길이 (m) — 띠 안 높이 차 ≤ 약 0.33m
export const RAMP_WALL_BASE_Y = 0;        // 옹벽 바닥 높이 (지면)
export const RAMP_UNDER_GAP_MIN = 0.2;    // 이보다 큰 밑 틈만 끝단 옹벽을 세운다 (m)
export const RAMP_BURIED_TOL = 0.35;      // 다른 ramp 와 높이가 이만큼 안이면 묻힘 (m)
export const RAMP_COLLIDER_CLEAR = 0.05;  // 콜라이더 top = 띠 최저 경사로 높이 - 이 값
export const RAMP_COLLIDER_MIN_TOP = 0.55; // 이보다 낮은 띠는 걷기 단차(GROUND_STEP_MAX)로 보고 콜라이더 생략
const END_SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9];
const EPS = 1e-6;

/** 경사로 요소의 발자국(월드 AABB)과 축·높이. buildLayoutElement 의 기본값(w=4.4,d=5,axis="z")과 같다. */
export function rampFootprint(el) {
  const w = el.w || 4.4, d = el.d || 5, axis = el.axis === "x" ? "x" : "z";
  const h0 = Number.isFinite(el.h0) ? el.h0 : 0, h1 = Number.isFinite(el.h1) ? el.h1 : 0;
  return {
    minX: el.x - w / 2, maxX: el.x + w / 2, minZ: el.z - d / 2, maxZ: el.z + d / 2,
    w, d, axis, h0, h1, surface: el.surface || "path", baseY: el.baseY || 0,
  };
}

/** 진행(along) 좌표 s 에서의 경사로 높이 — collision-core.rampHeightAt 과 같은 식(양끝으로 클램프). */
export function rampHeightAt(el, x, z) {
  const fp = rampFootprint(el);
  return heightFromFootprint(fp, fp.axis === "z" ? z : x);
}
export function heightFromFootprint(fp, s) {
  const a0 = fp.axis === "z" ? fp.minZ : fp.minX, a1 = fp.axis === "z" ? fp.maxZ : fp.maxX;
  const t = (s - a0) / Math.max(0.001, a1 - a0);
  return fp.h0 + (fp.h1 - fp.h0) * Math.min(1, Math.max(0, t));
}

/** 옆면(side)의 교차축 월드 좌표. */
export function sideCoord(fp, side) {
  if (side === "minX") return fp.minX;
  if (side === "maxX") return fp.maxX;
  if (side === "minZ") return fp.minZ;
  if (side === "maxZ") return fp.maxZ;
  throw new Error(`알 수 없는 side: ${side}`);
}
/** 경사로 축에 수직인 두 옆면 이름. */
export function sideNames(fp) {
  return fp.axis === "z" ? ["minX", "maxX"] : ["minZ", "maxZ"];
}

/**
 * 이 옆면이 같은 거점의 다른 ramp 폭 안에 완전히 묻혀 있는가.
 * (axis 가 같고, 진행 범위를 모두 덮으며, 옆면 좌표가 상대 폭의 안쪽이고, 옆면을 따라 높이가 tol 안에서 같으면)
 * 묻힌 옆면에는 옹벽도 콜라이더도 만들지 않는다 — 넓은 비탈을 가로질러 걷는 길을 막지 않기 위해서다.
 * @returns {null | object} 묻어 주는 다른 ramp 요소(없으면 null)
 */
export function isBuriedInside(el, side, others = [], tol = RAMP_BURIED_TOL) {
  const fp = rampFootprint(el);
  if (!sideNames(fp).includes(side)) return null;
  const c = sideCoord(fp, side);
  const a0 = fp.axis === "z" ? fp.minZ : fp.minX, a1 = fp.axis === "z" ? fp.maxZ : fp.maxX;
  for (const o of others) {
    if (!o || o === el || o.kind !== "ramp") continue;
    const ofp = rampFootprint(o);
    if (ofp.axis !== fp.axis) continue;
    // 1) 진행 범위를 모두 덮는다
    const oa0 = fp.axis === "z" ? ofp.minZ : ofp.minX, oa1 = fp.axis === "z" ? ofp.maxZ : ofp.maxX;
    if (a0 < oa0 - 0.05 || a1 > oa1 + 0.05) continue;
    // 2) 옆면 좌표가 상대 폭의 안쪽이다 (경계에 걸친 옆면은 노출로 본다)
    const oc0 = fp.axis === "z" ? ofp.minX : ofp.minZ, oc1 = fp.axis === "z" ? ofp.maxX : ofp.maxZ;
    if (!(c > oc0 + 0.1 && c < oc1 - 0.1)) continue;
    // 3) 옆면을 따라 높이가 tol 안에서 같다 (끝·중간·끝 표본)
    let ok = true;
    for (const t of [0.02, 0.5, 0.98]) {
      const s = a0 + (a1 - a0) * t;
      const x = fp.axis === "z" ? c : s, z = fp.axis === "z" ? s : c;
      if (Math.abs(rampHeightAt(o, x, z) - heightFromFootprint(fp, s)) > tol) { ok = false; break; }
    }
    if (ok) return o;
  }
  return null;
}

function pointInRect(x, z, minX, maxX, minZ, maxZ) {
  return x >= minX - EPS && x <= maxX + EPS && z >= minZ - EPS && z <= maxZ + EPS;
}

/** (x,z) 아래에서 경사로 자신을 뺀 지지 지형 높이 (테라스 윗면 h+0.14 · 다른 ramp 표면 · 지면 0). */
export function supportHeightAt(x, z, self, elements = []) {
  let g = 0;
  for (const t of elements) {
    if (!t || t.kind !== "terrace") continue;
    const w = t.w || 34, d = t.d || 6;
    if (pointInRect(x, z, t.x - w / 2, t.x + w / 2, t.z - d / 2, t.z + d / 2))
      g = Math.max(g, (t.h || 0) + 0.14);
  }
  for (const r of elements) {
    if (!r || r.kind !== "ramp" || r === self) continue;
    const fpr = rampFootprint(r);
    if (pointInRect(x, z, fpr.minX, fpr.maxX, fpr.minZ, fpr.maxZ))
      g = Math.max(g, heightFromFootprint(fpr, fpr.axis === "z" ? z : x));
  }
  return g;
}

/** 끝단(max/min) 가장자리 밑 틈의 최댓값. 지지 지형이 경사로 높이와 같으면 0. */
export function endGap(el, end, elements = []) {
  const fp = rampFootprint(el);
  const a0 = fp.axis === "z" ? fp.minZ : fp.minX, a1 = fp.axis === "z" ? fp.maxZ : fp.maxX;
  const s = end === "min" ? a0 : a1;
  const h = heightFromFootprint(fp, s);
  let maxGap = 0;
  for (const t of END_SAMPLES) {
    const across = fp.axis === "z" ? fp.minX + (fp.maxX - fp.minX) * t : fp.minZ + (fp.maxZ - fp.minZ) * t;
    const x = fp.axis === "z" ? across : s, z = fp.axis === "z" ? s : across;
    maxGap = Math.max(maxGap, h - supportHeightAt(x, z, el, elements));
  }
  return { h, gap: maxGap };
}

function makePiece(kind, side, alongAxis, a0, a1, top0, top1, baseY, cOut, cIn) {
  return { kind, side, alongAxis, a0, a1, top0, top1, baseY, cOut, cIn,
    maxTop: Math.max(top0, top1) };
}

/**
 * 경사로 하나의 옹벽·차단 계획.
 * @param el      layout 의 ramp 요소
 * @param elements 같은 거점의 layout.elements (테라스·다른 ramp 판정용)
 * @returns {{
 *   footprint: object,
 *   sides: Array<{side:string, buried:boolean, buriedBy:object|null, maxHeight:number, piece:object|null}>,
 *   ends: Array<{end:"min"|"max", h:number, gap:number, needsWall:boolean, piece:object|null}>,
 *   pieces: Array<object>,   // 옹벽 메시 1장씩(노출 옆면 + 뜬 끝단)
 *   colliders: Array<{x:number,z:number,w:number,d:number,top:number,kind:"rampSide"|"rampEnd",side:string}>,
 *   underGap: boolean,       // 슬래브 밑에 뚫린 틈이 있는가
 *   exposedSides: number, endWalls: number,
 * }}
 */
export function rampWallPlan(el, elements = []) {
  const fp = rampFootprint(el);
  const others = elements.filter((e) => e && e.kind === "ramp" && e !== el);
  const baseY = Math.min(RAMP_WALL_BASE_Y, fp.baseY);
  const T = RAMP_WALL_THICK, INSET = RAMP_WALL_INSET, LIP = RAMP_WALL_TOP_LIP;
  const aStart = fp.axis === "z" ? fp.minZ : fp.minX, aEnd = fp.axis === "z" ? fp.maxZ : fp.maxX;
  const crossStart = fp.axis === "z" ? fp.minX : fp.minZ, crossEnd = fp.axis === "z" ? fp.maxX : fp.maxZ;
  const crossAxis = fp.axis === "z" ? "x" : "z";
  const sides = [], ends = [], pieces = [], colliders = [];

  // ---- 좌/우 옆면 ----
  for (const side of sideNames(fp)) {
    const buriedBy = isBuriedInside(el, side, others);
    const coord = sideCoord(fp, side);
    let maxHeight = 0;
    for (let i = 0; i <= 8; i++) maxHeight = Math.max(maxHeight, heightFromFootprint(fp, aStart + (aEnd - aStart) * i / 8));
    if (buriedBy) { sides.push({ side, buried: true, buriedBy, maxHeight, piece: null }); continue; }
    const isMin = side === "minX" || side === "minZ";
    const cOut = isMin ? coord + INSET : coord - INSET;
    const cIn = isMin ? cOut + T : cOut - T;
    const a0 = aStart + INSET, a1 = aEnd - INSET;
    const top0 = heightFromFootprint(fp, a0) + LIP, top1 = heightFromFootprint(fp, a1) + LIP;
    const piece = makePiece("side", side, fp.axis, a0, a1, top0, top1, baseY, cOut, cIn);
    pieces.push(piece);
    sides.push({ side, buried: false, buriedBy: null, maxHeight, piece });

    // 계단식 차단 띠: 띠 최저 높이 - CLEAR 를 top 으로 → 경사로 위 보행자는 절대 안 걸리고
    // 지면에서 옆/밑으로 파고드는 발만 막는다. 0.55m 이하 띠는 걷기 단차(기존 규칙)에 맡긴다.
    const span = a1 - a0;
    const n = Math.max(1, Math.ceil(span / RAMP_WALL_BAND));
    for (let i = 0; i < n; i++) {
      const s0 = a0 + span * i / n, s1 = a0 + span * (i + 1) / n;
      const hLow = Math.min(heightFromFootprint(fp, s0), heightFromFootprint(fp, s1));
      const top = hLow - RAMP_COLLIDER_CLEAR;
      if (top <= RAMP_COLLIDER_MIN_TOP + EPS) continue;
      const alongMin = s0, alongMax = s1;
      const crossMin = Math.min(cOut, cIn), crossMax = Math.max(cOut, cIn);
      const minX = crossAxis === "x" ? crossMin : alongMin, maxX = crossAxis === "x" ? crossMax : alongMax;
      const minZ = crossAxis === "z" ? crossMin : alongMin, maxZ = crossAxis === "z" ? crossMax : alongMax;
      colliders.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ,
        top, kind: "rampSide", side });
    }
  }

  // ---- 진행축 양 끝단: 밑이 지면·테라스에 닿지 않은 끝만 수직 옹벽 ----
  for (const end of ["min", "max"]) {
    const s = end === "min" ? aStart : aEnd;
    const h = heightFromFootprint(fp, s);
    const { gap } = endGap(el, end, elements);
    const needsWall = gap > RAMP_UNDER_GAP_MIN + EPS;
    let piece = null;
    if (needsWall) {
      const isMin = end === "min";
      const cOut = isMin ? s + INSET : s - INSET;
      const cIn = isMin ? cOut + T : cOut - T;
      const a0 = crossStart + INSET, a1 = crossEnd - INSET;
      const top = h + LIP;
      piece = makePiece("end", end === "min" ? (fp.axis === "z" ? "minZ" : "minX") : (fp.axis === "z" ? "maxZ" : "maxX"),
        crossAxis, a0, a1, top, top, baseY, cOut, cIn);
      piece.end = end;
      pieces.push(piece);
      const topC = h - RAMP_COLLIDER_CLEAR;
      if (topC > RAMP_COLLIDER_MIN_TOP + EPS) {
        const alongAxis = crossAxis;
        const crossMin = Math.min(cOut, cIn), crossMax = Math.max(cOut, cIn);
        const minX = alongAxis === "x" ? a0 : crossMin, maxX = alongAxis === "x" ? a1 : crossMax;
        const minZ = alongAxis === "z" ? a0 : crossMin, maxZ = alongAxis === "z" ? a1 : crossMax;
        colliders.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ,
          top: topC, kind: "rampEnd", side: piece.side });
      }
    }
    ends.push({ end, h, gap, needsWall, piece });
  }

  const exposedSides = sides.filter((s) => !s.buried).length;
  const endWalls = ends.filter((e) => e.needsWall).length;
  const sideGap = sides.some((s) => !s.buried && s.maxHeight > RAMP_UNDER_GAP_MIN + EPS);
  const endGapAny = ends.some((e) => e.gap > RAMP_UNDER_GAP_MIN + EPS);
  return { footprint: fp, sides, ends, pieces, colliders,
    underGap: sideGap || endGapAny, exposedSides, endWalls };
}

/** 슬래브 밑에 뚫린 틈(노출 옆면 높이 또는 뜬 끝단)이 있는가. */
export function hasUnderGap(el, elements = []) {
  return rampWallPlan(el, elements).underGap;
}

/** 거점 하나(layout.elements)의 모든 ramp 계획. */
export function rampWallPlans(elements = []) {
  return elements.filter((e) => e && e.kind === "ramp").map((el) => ({ el, plan: rampWallPlan(el, elements) }));
}

/**
 * 옹벽 조각 하나를 직각기둥(사각/사다리꼴 단면 × 두께)으로 만드는 정점·삼각형 목록.
 * 렌더러(hub-layout.js)가 THREE.BufferGeometry 로 옮기고, 테스트는 와인딩·폭·높이를 검증한다.
 * 정점 규약: p(a, y, c) = alongAxis==="z" ? [c, y, a] : [a, y, c]  (a=진행, y=높이, c=폭 방향)
 * 각 면은 바깥을 향하는 CCW 노멀. UV는 미터 기준(u = 진행 방향 거리, v = 높이).
 */
export function wallPieceGeometry(piece, tile = 2.8) {
  const { alongAxis, a0, a1, top0, top1, baseY, cOut, cIn } = piece;
  const P = (a, y, c) => (alongAxis === "z" ? [c, y, a] : [a, y, c]);
  const positions = [], normals = [], uvs = [], indices = [];
  const vert = (a, y, c, nx, ny, nz, u, v) => {
    const p = P(a, y, c);
    positions.push(p[0], p[1], p[2]);
    normals.push(nx, ny, nz); uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  // normal hint 를 (along, y, cross) → 월드 방향 벡터로
  const W = (na, ny, nc) => (alongAxis === "z" ? [nc, ny, na] : [na, ny, nc]);
  const quad = (v0, v1, v2, v3, hint) => {
    // v0..v3: [a,y,c,u,v]
    const p = [v0, v1, v2, v3].map(([a, y, c]) => P(a, y, c));
    const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...n) || 1; n = n.map((x) => x / len);
    const flip = (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2]) < 0;
    const order = flip ? [v0, v3, v2, v1] : [v0, v1, v2, v3];
    const nn = flip ? n.map((x) => -x) : n;
    const base = positions.length / 3;
    for (const [a, y, c, u, v] of order) vert(a, y, c, nn[0], nn[1], nn[2], u / tile, v / tile);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const outSign = cIn > cOut ? -1 : 1; // 바깥면 법선은 cOut 에서 cIn 반대 방향
  const dA = (a1 - a0), dH = top1 - top0, slopeLen = Math.hypot(dA, dH) || 1;
  const H = Math.max(0.001, top0 - baseY);
  // 1) 바깥면 (c = cOut) — 석축이 보이는 주 면
  quad([a0, baseY, cOut, 0, 0], [a1, baseY, cOut, dA, 0], [a1, top1, cOut, dA, top1 - baseY], [a0, top0, cOut, 0, top0 - baseY],
    W(0, 0, outSign));
  // 2) 안쪽 면 (c = cIn)
  quad([a0, baseY, cIn, 0, 0], [a1, baseY, cIn, dA, 0], [a1, top1, cIn, dA, top1 - baseY], [a0, top0, cIn, 0, top0 - baseY],
    W(0, 0, -outSign));
  // 3) 끝 캡 (a = a0 → -along, a = a1 → +along)
  const thick = Math.abs(cIn - cOut);
  const cMin = Math.min(cOut, cIn);
  quad([a0, baseY, cOut, 0, 0], [a0, baseY, cIn, thick, 0], [a0, top0, cIn, thick, top0 - baseY], [a0, top0, cOut, 0, top0 - baseY],
    W(-1, 0, 0));
  quad([a1, baseY, cOut, 0, 0], [a1, baseY, cIn, thick, 0], [a1, top1, cIn, thick, top1 - baseY], [a1, top1, cOut, 0, top1 - baseY],
    W(1, 0, 0));
  // 4) 밑면 (y = baseY)
  quad([a0, baseY, cOut, 0, cOut - cMin], [a1, baseY, cOut, dA, cOut - cMin], [a1, baseY, cIn, dA, cIn - cMin], [a0, baseY, cIn, 0, cIn - cMin],
    W(0, -1, 0));
  // 5) 윗면 (슬래브 속에 묻히는 경사 윗선, 위를 향한다)
  quad([a0, top0, cOut, 0, cOut - cMin], [a1, top1, cOut, slopeLen, cOut - cMin], [a1, top1, cIn, slopeLen, cIn - cMin], [a0, top0, cIn, 0, cIn - cMin],
    W(-dH, dA, 0));
  return { positions, normals, uvs, indices, height: H, thickness: thick, length: slopeLen };
}
