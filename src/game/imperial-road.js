// imperial-road.js — 야외 관도(官道) 곡선 중심선 · 품질(포장도) · 길가 등롱 순수 모델
// THREE·DOM 없음 → node 테스트에서 직접 검증한다.
//
// 설계 (2026-01-01 사용자 지시):
//  - 거점 사이 관도는 직선이 아니라 결정적 저주파 곡선으로 휘어 돌아간다.
//    (같은 노선이면 어느 방향에서 보든 같은 곡선 — from|to 를 정렬한 정규 키)
//  - 거점 경계(bounds) 안에서는 옆 오프셋이 정확히 0 → 문/성문과 어긋나지 않는다.
//    다리(bridgePoints)·강 건넘 지점 근처에서도 0으로 수렴 → 다리 상판과 이어진다.
//  - 거점 변두리(경계에서 120m 이내)는 넓고 잘 닦인 관도(폭 ~7.4m, quality 1),
//    중간(120~450m)은 점점 좁아지고 흙길로 변하며, 깊은 야생(450m 밖)은
//    희미한 오솔길(폭 ~3.7m, quality 0)로 자연에 거의 묻힌다.
//  - 길 위(포장도 품질 > 0.3)를 걸으면 완만한 발걸음 보너스(+10% 이내).
//    길 밖 야생을 가로지르는 지름길은 그대로 빠르지만, 관도 옆 수풀에서
//    산적이 튀어나올 수 있다(매복 지점은 중심선에서 옆으로 12~22m).
//  - 물 회피 (2027-01-01 사용자 보고: "관도가 물에 막혀있고 그 옆에 다리가
//    있는 경우 관도가 다리와 이어져야지 물에 막히면 이상할것같아"):
//    강을 따라 나란히 달리거나 물가로 파고드는 구간은 중심선을 둑 쪽으로
//    밀어 관도 가장자리까지 물 밖에 둔다. 강을 실제로 건너는 지점에서는
//    다리(bridgePoints) 구간에서 회피가 0으로 수렴해 관도가 다리 상판과
//    한 줄로 이어지고, 거점 경계 안에서도 0이라 문·성문 정렬이 유지된다.
//  - 성문 접근 (2027-01-01 사용자 보고: "여기도 관도가 벽으로 이어지네"):
//    거점 중심끼리 이은 직선이 성벽에 닿는 노선 끝은 중심→대로 교차점→
//    성문→성문 밖→성벽 모서리 바깥→본선 합류점 경유점으로 꺾는다.
//    성벽 없는 거점과 열린 쪽으로 나가는 노선(소림 북쪽 등)은 그대로다.
import { WORLD_ROUTES, bridgePoints, hubLayoutOf, hubWorldPos, GEOGRAPHY, riverSegments, riverAtWorld } from "./data.js";
import { gateJoinPlan } from "./gate-join-plan.js";

export const ROAD_W_NONE = 3.7;   // 깊은 야생의 희미한 흙길 (m, 전체 폭)
export const ROAD_W_MID = 5.55;   // 중간 구간 (m) — quality 0.5
export const ROAD_W_FULL = 7.4;   // 거점 근처 넓은 관도 (m)
export const ROAD_TAPER_HUB = 150;    // 거점 경계 밖에서 곡선이 최대로 휘기까지 (m)
export const ROAD_TAPER_BRIDGE = 130; // 다리에서 곡선이 0으로 수렴하는 거리 (m)
export const ROAD_QUALITY_FULL_DIST = 120; // 거점 경계에서 이 거리까지는 quality 1
export const ROAD_QUALITY_FADE_DIST = 450; // 이 거리 밖은 quality 0 (희미한 오솔길)
export const ROAD_SPEED_BONUS_THRESHOLD = 0.3;
export const ROAD_SPEED_BONUS_MAX = 0.10;
export const ROAD_AMBUSH_LATERAL_MIN = 12;
export const ROAD_AMBUSH_LATERAL_MAX = 22;
export const ROAD_AMBUSH_HUB_CLEARANCE = 90; // 거점 안전 구역 밖(경계에서 90m 밖)
export const ROAD_AMBUSH_INN_CLEARANCE = 70; // 길가 객잔 안전 구역 밖
export const ROAD_AMBUSH_COOLDOWN_GAME_MIN = 540; // 게임 시간 9시간 쿨다운
export const ROAD_BEACON_INNER_RADIUS = 13;
export const ROAD_BEACON_OUTER_RADIUS = 26;
// 물 회피: 관도 가장자리와 물가 사이에 두는 최소 여유(m)와 회피 오프셋 상한.
export const ROAD_WATER_CLEARANCE = 2.5;
export const ROAD_WATER_AVOID_MAX = 85;
export const ROAD_WATER_AVOID_SAMPLE_M = 8;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v) => { const u = clamp01(v); return u * u * (3 - 2 * u); };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function hash01(h, k) {
  let x = (h + Math.imul(k, 0x9e3779b9)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 두 거점 id 의 방향 무관 정규 노선 키 (from|to 정렬). */
export function canonicalRouteKey(from, to) {
  return from <= to ? `${from}|${to}` : `${to}|${from}`;
}

// ---------- 거점 경계(bounds)와 변두리 거리 ----------
let _hubRects = null;
function hubRects() {
  if (_hubRects) return _hubRects;
  _hubRects = GEOGRAPHY.hubs.map((h) => {
    const w = hubWorldPos(h.id);
    const b = hubLayoutOf(h.id)?.bounds;
    const minX = w.x + (b ? b.minX : -40), maxX = w.x + (b ? b.maxX : 40);
    const minZ = w.z + (b ? b.minZ : -40), maxZ = w.z + (b ? b.maxZ : 40);
    return { id: h.id, x: w.x, z: w.z, minX, maxX, minZ, maxZ };
  });
  return _hubRects;
}

/** 점에서 가장 가까운 거점 경계(bounds) 사각형까지의 거리 (안이면 0). */
export function hubEdgeDistanceAt(x, z) {
  let best2 = Infinity;
  for (const r of hubRects()) {
    const dx = x < r.minX ? r.minX - x : x > r.maxX ? x - r.maxX : 0;
    if (dx * dx >= best2) continue;
    const dz = z < r.minZ ? r.minZ - z : z > r.maxZ ? z - r.maxZ : 0;
    const d2 = dx * dx + dz * dz;
    if (d2 < best2) { best2 = d2; if (!best2) break; }
  }
  return Math.sqrt(best2);
}

/** 거점 경계 기준 부호 거리: 밖이면 +, 안이면 경계까지 깊이만큼 -. */
export function hubSignedDistanceAt(x, z) {
  let best = Infinity;
  for (const r of hubRects()) {
    const dx = x < r.minX ? r.minX - x : x > r.maxX ? x - r.maxX : 0;
    const dz = z < r.minZ ? r.minZ - z : z > r.maxZ ? z - r.maxZ : 0;
    if (dx || dz) {
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) best = d;
    } else {
      const d = -Math.min(x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z);
      if (d < best) best = d;
    }
  }
  return best;
}

/** 거점 경계 변두리 거리(m) → 관도 품질 0..1 (가까우면 1, 깊은 야생 0). */
export function roadQualityFromEdge(edgeDist) {
  if (edgeDist <= ROAD_QUALITY_FULL_DIST) return 1;
  if (edgeDist >= ROAD_QUALITY_FADE_DIST) return 0;
  return 1 - smooth01((edgeDist - ROAD_QUALITY_FULL_DIST) /
    (ROAD_QUALITY_FADE_DIST - ROAD_QUALITY_FULL_DIST));
}

/** quality → 관도 전체 폭(m). near 7.4 / mid 5.55 / far 3.7. */
export function roadWidthForQuality(q) {
  const u = clamp01(q);
  return ROAD_W_NONE + (ROAD_W_FULL - ROAD_W_NONE) * u;
}
export function roadHalfWidthForQuality(q) { return roadWidthForQuality(q) / 2; }

/** 거점 경계에서 도는 점의 관도 품질. */
export function roadQualityAt(x, z) { return roadQualityFromEdge(hubEdgeDistanceAt(x, z)); }

// ---------- 노선 곡선 기하 ----------
function rayExitDistance(r, x, z, ux, uz) {
  const tx = ux > 1e-9 ? (r.maxX - x) / ux : ux < -1e-9 ? (r.minX - x) / ux : Infinity;
  const tz = uz > 1e-9 ? (r.maxZ - z) / uz : uz < -1e-9 ? (r.minZ - z) / uz : Infinity;
  return Math.max(0, Math.min(tx, tz));
}

// ---------- 성문 접근 경유점 ----------
// 성벽(wall)이 있는 거점에서 중심 직선이 성벽에 닿으면, 관도를 성문으로
// 꺾는다. 경유점: 중심 → 대로 교차점 → 성문 → 성문 밖 84m → 성벽 사각형
// 바깥 모서리 → 본선 합류점. 성문 자체는 정확히 지나고, 모서리는 둥글린다.
export const ROAD_GATE_OUT_DIST = 84;
export const ROAD_GATE_WALL_MARGIN = 38;
export const ROAD_GATE_JOIN_OUT = 150;

function segmentRectInterval(ax, az, bx, bz, r) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - r.minX], [dx, r.maxX - ax],
    [-dz, az - r.minZ], [dz, r.maxZ - az]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return null; }
    else {
      const u = q / p;
      if (p < 0) t0 = Math.max(t0, u); else t1 = Math.min(t1, u);
      if (t0 > t1) return null;
    }
  }
  return [t0, t1];
}
function segmentHitsRectInterior(ax, az, bx, bz, r, shrink = 0.01) {
  const inner = { minX: r.minX + shrink, maxX: r.maxX - shrink,
    minZ: r.minZ + shrink, maxZ: r.maxZ - shrink };
  const iv = segmentRectInterval(ax, az, bx, bz, inner);
  return !!iv && iv[1] - iv[0] > 1e-9;
}
function pointRectDistance(x, z, r) {
  return Math.hypot(Math.max(r.minX - x, 0, x - r.maxX),
    Math.max(r.minZ - z, 0, z - r.maxZ));
}

const _gateInfoCache = new Map();
function perimeterGateInfo(hubId) {
  if (_gateInfoCache.has(hubId)) return _gateInfoCache.get(hubId);
  const layout = hubLayoutOf(hubId);
  const plan = gateJoinPlan(layout?.elements || []);
  const gates = plan.gates.filter((g) => g.perimeter);
  const walls = [...plan.walls, ...plan.fills.filter((f) => f.kind === "wall")
    .map((f) => ({ minX: f.x - f.w / 2, maxX: f.x + f.w / 2,
      minZ: f.z - f.d / 2, maxZ: f.z + f.d / 2 }))];
  const info = gates.length ? { walls, ring: plan.ring, gates } : null;
  _gateInfoCache.set(hubId, info);
  return info;
}

/** 성벽 사각형을 피해 start→end 로 가는 최단 경유점(모서리) 경로. */
function pathAroundRect(start, end, rect) {
  const corners = [
    { x: rect.minX, z: rect.minZ }, { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ }, { x: rect.minX, z: rect.maxZ },
  ];
  const nodes = [start, ...corners, end];
  const dist = nodes.map(() => Infinity), prev = nodes.map(() => -1);
  dist[0] = 0;
  const done = new Set();
  while (done.size < nodes.length) {
    let u = -1, best = Infinity;
    for (let i = 0; i < nodes.length; i++)
      if (!done.has(i) && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break;
    done.add(u);
    if (u === nodes.length - 1) break;
    for (let v = 0; v < nodes.length; v++) {
      if (v === u || done.has(v)) continue;
      const a = nodes[u], b = nodes[v];
      if (segmentHitsRectInterior(a.x, a.z, b.x, b.z, rect)) continue;
      const d = dist[u] + Math.hypot(b.x - a.x, b.z - a.z);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  if (!Number.isFinite(dist[nodes.length - 1])) return [start, end];
  const path = [];
  for (let u = nodes.length - 1; u >= 0; u = prev[u]) path.push(nodes[u]);
  return path.reverse();
}

/** 경유점을 둥글린 조밀한 점열 + 원래 경유점의 호길이 비율. */
function sampleWaypointPath(waypoints) {
  const pts = [{ x: waypoints[0].x, z: waypoints[0].z }];
  const waypointArc = [0];
  let arc = 0;
  const push = (x, z) => {
    const last = pts[pts.length - 1];
    arc += Math.hypot(x - last.x, z - last.z);
    pts.push({ x, z });
  };
  for (let i = 1; i < waypoints.length - 1; i++) {
    const p = waypoints[i], a = waypoints[i - 1], b = waypoints[i + 1];
    const la = Math.hypot(p.x - a.x, p.z - a.z);
    const lb = Math.hypot(b.x - p.x, b.z - p.z);
    const trim = Math.min(p.trim || 0, la * 0.38, lb * 0.38);
    if (trim < 1 || la < 1e-6 || lb < 1e-6) {
      push(p.x, p.z);
    } else {
      const p0 = { x: p.x - (p.x - a.x) / la * trim, z: p.z - (p.z - a.z) / la * trim };
      const p2 = { x: p.x + (b.x - p.x) / lb * trim, z: p.z + (b.z - p.z) / lb * trim };
      push(p0.x, p0.z);
      for (let k = 1; k <= 8; k++) {
        const u = k / 8, v = 1 - u;
        push(v * v * p0.x + 2 * v * u * p.x + u * u * p2.x,
          v * v * p0.z + 2 * v * u * p.z + u * u * p2.z);
      }
    }
    waypointArc.push(arc);
  }
  const lastWp = waypoints[waypoints.length - 1];
  push(lastWp.x, lastWp.z);
  waypointArc.push(arc);
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { points: pts, cum, total: cum[cum.length - 1] || 1,
    waypointFracs: waypointArc.map((a) => a / (arc || 1)) };
}

function baseCurvePointAtS(g, s) {
  const t = clamp01(s / g.len);
  const off = imperialRoadBaseOffset(g, t);
  return { x: g.ax + g.ux * g.len * t + g.nx * off,
    z: g.az + g.uz * g.len * t + g.nz * off };
}

/**
 * 노선 한쪽 끝의 성문 접근 구간. 직선이 성벽에 닿지 않으면 null.
 * dirOut: 거점 중심에서 상대 거점 쪽 단위벡터. isFrom: canonical 시작 끝인가.
 */
function buildGateEnd(g, hubId, center, dirOut, dEdge, isFrom) {
  const info = perimeterGateInfo(hubId);
  if (!info) return null;
  const rayLen = dEdge + 40;
  const ex = dirOut.x * rayLen, ez = dirOut.z * rayLen;
  let clearance = Infinity, hitsWall = false;
  for (const w of info.walls) {
    if (segmentHitsRectInterior(0, 0, ex, ez, w)) hitsWall = true;
    for (let s = 0; s <= rayLen; s += 2)
      clearance = Math.min(clearance,
        pointRectDistance(dirOut.x * s, dirOut.z * s, w));
  }
  if (!hitsWall && clearance >= 5) return null; // 열린 쪽/성문 틈으로 나간다
  let sJoin = Math.min(dEdge + ROAD_GATE_JOIN_OUT, g.len * 0.46);
  // 합류점이 성벽 모서리 장애 사각형 안에 있으면 모서리를 돌아갈 수 없으므로
  // 사각형 밖으로 나올 때까지 합류점을 바깥으로 민다.
  const obstacle0 = { minX: info.ring.minX - ROAD_GATE_WALL_MARGIN,
    maxX: info.ring.maxX + ROAD_GATE_WALL_MARGIN,
    minZ: info.ring.minZ - ROAD_GATE_WALL_MARGIN,
    maxZ: info.ring.maxZ + ROAD_GATE_WALL_MARGIN };
  const joinAt = (s) => baseCurvePointAtS(g, isFrom ? s : g.len - s);
  while (sJoin < g.len * 0.46) {
    const j = joinAt(sJoin);
    const lx = j.x - center.x, lz = j.z - center.z;
    if (lx <= obstacle0.minX || lx >= obstacle0.maxX ||
        lz <= obstacle0.minZ || lz >= obstacle0.maxZ) break;
    sJoin += 20;
  }
  const sMerge = Math.min(sJoin + 90, g.len * 0.49);
  const joinWorld = joinAt(sJoin);
  const joinLocal0 = { x: joinWorld.x - center.x, z: joinWorld.z - center.z };
  // 성문 선택: 방향 정렬이 우선이지만, 대로가 강과 길게 겹치는 문
  // (무한 동·서문 대로가 장강과 나란히 겹침)은 물을 짧게 건너는 문으로 바꾼다.
  const wetLength = (gt) => {
    const gateOut0 = { x: gt.x + gt.outward.x * ROAD_GATE_OUT_DIST,
      z: gt.z + gt.outward.z * ROAD_GATE_OUT_DIST };
    const pts = [{ x: 0, z: 0 }, gt.junction, gt, gateOut0,
      ...pathAroundRect(gateOut0, joinLocal0, obstacle0).slice(1)];
    let wet = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = 0; d <= len; d += 8) {
        const x = center.x + a.x + (b.x - a.x) * (len ? d / len : 0);
        const z = center.z + a.z + (b.z - a.z) * (len ? d / len : 0);
        const r = riverAtWorld(x, z);
        if (r.distMeters <= r.widthMeters / 2 + 3.7) wet += 8;
      }
    }
    return wet;
  };
  const gate = info.gates.slice().sort((a, b) => {
    const score = (gt) => dirOut.x * gt.outward.x + dirOut.z * gt.outward.z -
      Math.max(0, wetLength(gt) - 120) / 250;
    return score(b) - score(a);
  })[0];
  const midWorld = baseCurvePointAtS(g, isFrom ? (sJoin + sMerge) / 2 : g.len - (sJoin + sMerge) / 2);
  const mergeWorld = baseCurvePointAtS(g, isFrom ? sMerge : g.len - sMerge);
  const gateOut = { x: gate.x + gate.outward.x * ROAD_GATE_OUT_DIST,
    z: gate.z + gate.outward.z * ROAD_GATE_OUT_DIST };
  const obstacle = { minX: info.ring.minX - ROAD_GATE_WALL_MARGIN,
    maxX: info.ring.maxX + ROAD_GATE_WALL_MARGIN,
    minZ: info.ring.minZ - ROAD_GATE_WALL_MARGIN,
    maxZ: info.ring.maxZ + ROAD_GATE_WALL_MARGIN };
  const joinLocal = { x: joinWorld.x - center.x, z: joinWorld.z - center.z };
  const around = pathAroundRect(gateOut, joinLocal, obstacle);
  const W = (p, trim) => ({ x: center.x + p.x, z: center.z + p.z, trim });
  const cornerWps = around.slice(1, -1).map((p) => W(p, 24));
  const waypoints = isFrom
    ? [W({ x: 0, z: 0 }, 0), W(gate.junction, 16), W(gate, 0), W(gateOut, 24),
      ...cornerWps, { ...joinWorld, trim: 16 }, { ...midWorld, trim: 0 },
      { ...mergeWorld, trim: 0 }]
    : [{ ...mergeWorld, trim: 0 }, { ...midWorld, trim: 0 },
      { ...joinWorld, trim: 16 }, ...cornerWps.slice().reverse(),
      W(gateOut, 24), W(gate, 0), W(gate.junction, 16), W({ x: 0, z: 0 }, 0)];
  const sampled = sampleWaypointPath(waypoints);
  return { hubId, gateSign: gate.sign, gateX: gate.x, gateZ: gate.z,
    gateWorldX: center.x + gate.x, gateWorldZ: center.z + gate.z,
    outward: gate.outward, sJoin, sMerge,
    t0: isFrom ? 0 : 1 - sMerge / g.len,
    t1: isFrom ? sMerge / g.len : 1,
    ...sampled };
}

/**
 * 제3 거점 성벽 우회 구간. 노선이 남의 성벽 사각형을 관통하면
 * (예: 객잔 마을→소림 관도가 낙양을 가로지름) 성벽 바깥 모서리로 돌아간다.
 */
function buildWallDetours(g) {
  const detours = [];
  const sMin = g.gateEnds?.from?.sMerge || 0;
  const sMax = g.len - (g.gateEnds?.to?.sMerge || 0);
  for (const h of GEOGRAPHY.hubs) {
    if (h.id === g.from || h.id === g.to) continue;
    const info = perimeterGateInfo(h.id);
    if (!info) continue;
    const center = hubWorldPos(h.id);
    const obstacle = { minX: info.ring.minX - ROAD_GATE_WALL_MARGIN,
      maxX: info.ring.maxX + ROAD_GATE_WALL_MARGIN,
      minZ: info.ring.minZ - ROAD_GATE_WALL_MARGIN,
      maxZ: info.ring.maxZ + ROAD_GATE_WALL_MARGIN };
    let first = null, last = null;
    for (let s = sMin; s <= sMax; s += 8) {
      const p = baseCurvePointAtS(g, s);
      const lx = p.x - center.x, lz = p.z - center.z;
      if (lx > obstacle.minX && lx < obstacle.maxX &&
          lz > obstacle.minZ && lz < obstacle.maxZ) {
        if (first === null) first = s;
        last = s;
      }
    }
    if (first === null) continue;
    const sEntry = Math.max(sMin, first - 170);
    const sExit = Math.min(sMax, last + 170);
    const entry = baseCurvePointAtS(g, sEntry);
    const exit = baseCurvePointAtS(g, sExit);
    // 제3 거점은 성벽을 돌아가기보다 성문으로 들어가 대로를 지나 나간다.
    // 들어가는 문과 나가는 문이 같을 때만 성벽 바깥 모서리로 돌아간다.
    const gates = info.gates;
    const entryGate = gates.slice().sort((a, b) =>
      (-g.ux * b.outward.x - g.uz * b.outward.z) -
      (-g.ux * a.outward.x - g.uz * a.outward.z))[0];
    const exitGate = gates.slice().sort((a, b) =>
      (g.ux * b.outward.x + g.uz * b.outward.z) -
      (g.ux * a.outward.x + g.uz * a.outward.z))[0];
    let waypoints;
    if (entryGate && exitGate && entryGate !== exitGate) {
      const W = (p, trim) => ({ x: center.x + p.x, z: center.z + p.z, trim });
      const gateOutOf = (gt) => ({ x: gt.x + gt.outward.x * ROAD_GATE_OUT_DIST,
        z: gt.z + gt.outward.z * ROAD_GATE_OUT_DIST });
      const avenueCross = entryGate.eastWest && !exitGate.eastWest
        ? { x: exitGate.x, z: entryGate.z }
        : !entryGate.eastWest && exitGate.eastWest
          ? { x: entryGate.x, z: exitGate.z }
          : { x: (entryGate.junction.x + exitGate.junction.x) / 2,
              z: (entryGate.junction.z + exitGate.junction.z) / 2 };
      waypoints = [
        { ...entry, trim: 0 }, W(gateOutOf(entryGate), 42), W(entryGate, 0),
        W(entryGate.junction, 16), W(avenueCross, 16), W(exitGate.junction, 16),
        W(exitGate, 0), W(gateOutOf(exitGate), 42), { ...exit, trim: 0 },
      ].filter((p, i, arr) => i === 0 ||
        Math.hypot(p.x - arr[i - 1].x, p.z - arr[i - 1].z) > 1);
    } else {
      const around = pathAroundRect(
        { x: entry.x - center.x, z: entry.z - center.z },
        { x: exit.x - center.x, z: exit.z - center.z }, obstacle);
      waypoints = around.map((p, i) => ({
        x: center.x + p.x, z: center.z + p.z,
        trim: i === 0 || i === around.length - 1 ? 0 : 24,
      }));
    }
    detours.push({ hubId: h.id, sEntry, sExit,
      gateSigns: entryGate && exitGate && entryGate !== exitGate
        ? [entryGate.sign, exitGate.sign] : [],
      t0: sEntry / g.len, t1: sExit / g.len, ...sampleWaypointPath(waypoints) });
  }
  return detours;
}

function gateEndPosition(end, frac) {
  const target = clamp01(frac) * end.total;
  let lo = 0, hi = end.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (end.cum[mid] <= target) lo = mid; else hi = mid;
  }
  const segLen = Math.max(1e-9, end.cum[hi] - end.cum[lo]);
  const f = clamp01((target - end.cum[lo]) / segLen);
  return { x: end.points[lo].x + (end.points[hi].x - end.points[lo].x) * f,
    z: end.points[lo].z + (end.points[hi].z - end.points[lo].z) * f };
}

function buildRouteGeom(fromId, toId) {
  const from = fromId <= toId ? fromId : toId;
  const to = fromId <= toId ? toId : fromId;
  const key = `${from}|${to}`;
  const a = hubWorldPos(from), b = hubWorldPos(to);
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  // 진행 방향 왼쪽 법선(수직). canonical 방향이 고정이라 반대 방향 노선도 같은 곡선을 쓴다.
  const nx = -uz, nz = ux;
  const ra = hubRects().find((r) => r.id === from);
  const rb = hubRects().find((r) => r.id === to);
  const dEdgeA = ra ? rayExitDistance(ra, a.x, a.z, ux, uz) : 40;
  const dEdgeB = rb ? rayExitDistance(rb, b.x, b.z, -ux, -uz) : 40;
  const seed = hashString(key);
  const ph1 = hash01(seed, 1) * Math.PI * 2;
  const ph2 = hash01(seed, 2) * Math.PI * 2;
  const free = len - dEdgeA - dEdgeB - 2 * ROAD_TAPER_HUB;
  const amplitude = free <= 0 ? 0 : Math.min(45, free * 0.32, len * 0.035);
  // 이 노선 위에 놓인 다리 지점(직선 교차점)의 t — 곡선이 다리에서 정확히 0으로 수렴한다.
  const bridges = [];
  for (const bp of bridgePoints()) {
    if (canonicalRouteKey(bp.fromHubId, bp.toHubId) !== key) continue;
    const t = clamp01(((bp.x - a.x) * ux + (bp.z - a.z) * uz) / len);
    bridges.push({ t, x: bp.x, z: bp.z });
  }
  const g = {
    key, from, to, ax: a.x, az: a.z, bx: b.x, bz: b.z,
    len, ux, uz, nx, nz, dEdgeA, dEdgeB, amplitude, ph1, ph2, bridges,
    points: null, avoid: null, gateEnds: null, detours: [],
  };
  g.gateEnds = {
    from: buildGateEnd(g, from, a, { x: ux, z: uz }, dEdgeA, true),
    to: buildGateEnd(g, to, b, { x: -ux, z: -uz }, dEdgeB, false),
  };
  g.detours = buildWallDetours(g);
  g.avoid = buildWaterAvoidance(g);
  g.points = buildPolyline(g, Math.max(8, Math.ceil(len / 8)));
  // 월드 누적 호길이(arcLen): 청크 경계·노선 접합에서도 이어지는 도로 UV 와
  // 다리 구간 실측에 쓴다. (t 는 곡선 옆 오프셋 때문에 실제 거리와 조금 다르다)
  let arc = 0;
  g.points.forEach((p, i) => {
    if (i) arc += Math.hypot(p.x - g.points[i - 1].x, p.z - g.points[i - 1].z);
    p.arcLen = arc;
  });
  g.totalArc = arc;
  g.arcT = g.points.map((p) => p.t);
  g.arcS = g.points.map((p) => p.arcLen);
  return g;
}

/** 노선 g 의 t 위치에서의 누적 호길이(m). 청크·노선이 달라도 같은 월드 기준이다. */
export function imperialRoadArcLength(g, t) {
  const u = clamp01(t);
  const T = g.arcT, L = g.arcS;
  if (!T || !T.length) return u * g.len;
  if (u <= T[0]) return L[0];
  if (u >= T[T.length - 1]) return L[L.length - 1];
  let lo = 0, hi = T.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= u) lo = mid; else hi = mid; }
  const f = (u - T[lo]) / Math.max(1e-9, T[hi] - T[lo]);
  return L[lo] + (L[hi] - L[lo]) * f;
}

/** 누적 호길이 s(m)에 해당하는 t (0..1). 노선 길이 밖은 양끝으로 클램프한다. */
export function imperialRoadTAtArc(g, s) {
  const T = g.arcT, L = g.arcS;
  if (!T || !T.length) return clamp01(s / Math.max(1e-9, g.len));
  if (s <= L[0]) return T[0];
  if (s >= L[L.length - 1]) return T[T.length - 1];
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid] <= s) lo = mid; else hi = mid; }
  const f = (s - L[lo]) / Math.max(1e-9, L[hi] - L[lo]);
  return T[lo] + (T[hi] - T[lo]) * f;
}

let _routeGeoms = null, _routeGeomMap = null;
/** 모든 WORLD_ROUTES 의 곡선 기하 (캐시). */
export function imperialRoadGeometries() {
  if (_routeGeoms) return _routeGeoms;
  _routeGeoms = [];
  _routeGeomMap = new Map();
  for (const r of WORLD_ROUTES) {
    const key = canonicalRouteKey(r.from, r.to);
    if (_routeGeomMap.has(key)) continue;
    const g = buildRouteGeom(r.from, r.to);
    _routeGeoms.push(g);
    _routeGeomMap.set(key, g);
  }
  return _routeGeoms;
}
export function imperialRoadGeometry(from, to) {
  imperialRoadGeometries();
  return _routeGeomMap.get(canonicalRouteKey(from, to)) || null;
}

/** 물 회피를 빼기 전 기본 곡선 오프셋(m). 거점 경계·다리에서 정확히 0. */
export function imperialRoadBaseOffset(g, t) {
  if (!g.amplitude) return 0;
  const distA = t * g.len, distB = (1 - t) * g.len;
  const env = smooth01((distA - g.dEdgeA) / ROAD_TAPER_HUB) *
    smooth01((distB - g.dEdgeB) / ROAD_TAPER_HUB);
  if (env <= 0) return 0;
  const shape = 0.68 * Math.sin(2 * Math.PI * t + g.ph1) +
    0.32 * Math.sin(4 * Math.PI * t + g.ph2);
  let bridgeWin = 1;
  for (const b of g.bridges) {
    const w = smooth01(Math.abs(t - b.t) * g.len / ROAD_TAPER_BRIDGE);
    if (w < bridgeWin) bridgeWin = w;
  }
  return g.amplitude * env * shape * bridgeWin;
}

/** 가장 가까운 하천 구간까지의 거리·물가 반폭·중심선 위 최근접점. */
function nearestRiverAt(x, z) {
  let best = null, bestD = Infinity;
  for (const s of riverSegments()) {
    // 경계 상자로 먼 구간을 먼저 거른다 (전 노선 표본 검사 비용 절감).
    if (s._minX === undefined) {
      s._minX = Math.min(s.ax, s.bx); s._maxX = Math.max(s.ax, s.bx);
      s._minZ = Math.min(s.az, s.bz); s._maxZ = Math.max(s.az, s.bz);
    }
    const reach = bestD;
    if (x < s._minX - reach || x > s._maxX + reach ||
        z < s._minZ - reach || z > s._maxZ + reach) continue;
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const l2 = dx * dx + dz * dz || 1e-9;
    const u = clamp01(((x - s.ax) * dx + (z - s.az) * dz) / l2);
    const cx = s.ax + dx * u, cz = s.az + dz * u;
    const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d2 < bestD * bestD) {
      bestD = Math.sqrt(d2);
      best = { d: bestD, cx, cz, half: s.widthMeters / 2, seg: s };
    }
  }
  return best;
}

/**
 * 물 회피 오프셋 표본을 만든다. 기본 곡선이 강물(관도 가장자리 기준)에
 * 닿는 구간을 둑 쪽으로 밀어내되, 거점 경계 안과 다리 건넘 구간에서는
 * 회피를 0으로 수렴시킨다 — 관도는 다리에서만 물을 건넌다.
 * 반환: { n, values } (t=i/n 표본의 추가 옆 오프셋) 또는 null(회피 불필요).
 */
function buildWaterAvoidance(g) {
  const n = Math.max(8, Math.ceil(g.len / ROAD_WATER_AVOID_SAMPLE_M));
  const ds = g.len / n;
  const base = [], halfW = [], fade = [], bridgeFade = [], river0 = [], baseXY = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const off = imperialRoadBaseOffset(g, t);
    const x = g.ax + g.ux * g.len * t + g.nx * off;
    const z = g.az + g.uz * g.len * t + g.nz * off;
    base.push(off);
    baseXY.push({ x, z });
    // 거점 깊숙한 안쪽에서는 회피 없음(중심·문 정렬). 경계 안 120m부터
    // 서서히 켜 경계 밖 20m에서 다 켜진다 — 강가에 앉은 거점(개봉·수적채
    // 등)에서 나가는 관도가 경계를 벗어날 때 이미 둑에 붙어 있게 한다.
    // 성문 자체에서는 0으로 수렴해 문을 정확히 지난다.
    const signed = hubSignedDistanceAt(x, z);
    halfW.push(roadHalfWidthForQuality(roadQualityFromEdge(Math.max(0, signed))));
    fade.push(smooth01((signed + 120) / 140));
    bridgeFade.push(1);
    river0.push(nearestRiverAt(x, z));
  }
  // 다리 건넘 구간(기본 곡선이 물에 닿는 연속 구간)에서는 회피를 끄고
  // 양쪽 70m에 걸쳐 서서히 켠다 — 상판이 관도를 그대로 이어받는다.
  for (const b of g.bridges) {
    const iB = Math.round(b.t * n);
    let iL = iB, iR = iB, dry = 0;
    while (iL > 0 && dry <= 2) {
      iL--;
      if (river0[iL].d < river0[iL].half + halfW[iL] + ROAD_WATER_CLEARANCE) dry = 0;
      else dry++;
    }
    dry = 0;
    while (iR < n && dry <= 2) {
      iR++;
      if (river0[iR].d < river0[iR].half + halfW[iR] + ROAD_WATER_CLEARANCE) dry = 0;
      else dry++;
    }
    iL = Math.max(0, Math.min(iL, iB - 2));
    iR = Math.min(n, Math.max(iR, iB + 2));
    for (let i = 0; i <= n; i++) {
      const dOut = i < iL ? (iL - i) * ds : i > iR ? (i - iR) * ds : 0;
      const f = smooth01(dOut / 70);
      if (f < bridgeFade[i]) bridgeFade[i] = f;
      if (f < fade[i]) fade[i] = f;
    }
  }
  // 물가 구간마다 둑 한쪽을 골라 끝까지 유지한다. 기본 곡선이 중심선을
  // 넘나드는 구간에서 표본마다 가까운 쪽 둑으로 밀면 관도가 물 한가운데서
  // 반대 둑으로 건너가 버린다 — 들어온 쪽 둑을 따라가게 한다. 다리 건넘
  // 구간(bridgeFade 0)은 구간을 끊어 반대 둑으로 넘어갈 수 있게 한다.
  const runSign = new Array(n + 1).fill(0);
  {
    const near = river0.map((r, i) =>
      r.d < r.half + halfW[i] + ROAD_WATER_CLEARANCE + 35 && bridgeFade[i] > 0.05);
    let i = 0;
    while (i <= n) {
      if (!near[i]) { i++; continue; }
      let j = i, gap = 0;
      while (j + 1 <= n && gap <= 25) {
        j++;
        if (near[j]) gap = 0; else gap++;
      }
      j -= gap;
      let sign = 0;
      for (let k = i; k <= j && !sign; k++) {
        if (fade[k] < 0.5) continue;
        const lat = (baseXY[k].x - river0[k].cx) * g.nx +
          (baseXY[k].z - river0[k].cz) * g.nz;
        if (Math.abs(lat) > 5) sign = Math.sign(lat);
      }
      if (!sign) {
        let wsum = 0;
        for (let k = i; k <= j; k++) {
          const lat = (baseXY[k].x - river0[k].cx) * g.nx +
            (baseXY[k].z - river0[k].cz) * g.nz;
          wsum += lat;
        }
        sign = Math.sign(wsum) || 1;
      }
      for (let k = i; k <= j; k++) runSign[k] = sign;
      i = j + 1;
    }
  }
  // 물가에서 먼 표본은 회피가 0이다 — 물가 근처 구간만 반복 계산한다.
  const active = [];
  for (let i = 0; i <= n; i++) {
    if (river0[i].d >= river0[i].half + halfW[i] + ROAD_WATER_CLEARANCE + 100) continue;
    const lo = Math.max(0, i - 16), hi = Math.min(n, i + 16);
    const last = active[active.length - 1];
    if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
    else active.push([lo, hi]);
  }
  if (!active.length) return null;
  let values = new Array(n + 1).fill(0);
  let anyWet = false;
  for (let iter = 0; iter < 8; iter++) {
    const raw = values.slice();
    for (const [lo, hi] of active) for (let i = lo; i <= hi; i++) {
      if (fade[i] <= 0) { raw[i] = 0; continue; }
      const t = i / n;
      const off = base[i] + values[i];
      const x = g.ax + g.ux * g.len * t + g.nx * off;
      const z = g.az + g.uz * g.len * t + g.nz * off;
      const r = nearestRiverAt(x, z);
      const need = r.half + halfW[i] + ROAD_WATER_CLEARANCE;
      if (r.d >= need) continue;
      anyWet = true;
      // 고른 둑 쪽으로 중심선에서 need 만큼 떨어진 자리까지 민다.
      // lat = 중심선에서 노선 법선 방향으로 잰 옆 거리(부호 = 둑 쪽).
      const lat = (x - r.cx) * g.nx + (z - r.cz) * g.nz;
      let ax = x - r.cx, az = z - r.cz;
      const ad = Math.hypot(ax, az);
      const proj = ad > 0.01 ? (ax / ad) * g.nx + (az / ad) * g.nz : 0;
      const sign = runSign[i] || Math.sign(lat) || Math.sign(proj);
      if (!sign) continue; // 중심선 위 — 다리/거점 구간이 담당한다
      const delta = (sign * need - lat) / Math.max(0.5, Math.abs(proj));
      raw[i] = clamp(values[i] + delta, -ROAD_WATER_AVOID_MAX, ROAD_WATER_AVOID_MAX);
    }
    if (!anyWet) return null;
    // 완만하게 다듬는다(상자 블러 2회). 다듬으며 줄어든 만큼은 다음
    // 반복에서 잔여량을 다시 밀어 넣어 물가 여유를 회복한다.
    let cur = raw;
    for (let pass = 0; pass < 2; pass++) {
      const radius = pass === 0 ? 4 : 2;
      const next = cur.slice();
      for (const [lo, hi] of active) for (let i = lo; i <= hi; i++) {
        let sum = 0, cnt = 0;
        for (let k = Math.max(0, i - radius); k <= Math.min(n, i + radius); k++) {
          sum += cur[k]; cnt++;
        }
        next[i] = sum / cnt;
      }
      cur = next;
    }
    values = cur.map((v, i) => clamp(v * fade[i], -ROAD_WATER_AVOID_MAX, ROAD_WATER_AVOID_MAX));
  }
  if (!values.some((v) => Math.abs(v) > 0.01)) return null;
  return { n, values };
}

/** t 위치의 물 회피 추가 오프셋(m). 거점 경계 안·다리 중심에서는 정확히 0. */
export function imperialRoadWaterAvoidOffset(g, t) {
  if (!g.avoid) return 0;
  const distA = t * g.len, distB = (1 - t) * g.len;
  if (distA <= g.dEdgeA - 120 || distB <= g.dEdgeB - 120) return 0;
  for (const b of g.bridges)
    if (Math.abs(t - b.t) * g.len < 4) return 0;
  // 성문 접근·성벽 우회 구간에서는 물 회피를 끈다 — 대로·성문 정렬이
  // 우선이고, 대로가 운하·강을 건너는 자리는 다리가 잇는다.
  // 합류점 밖 160m에 걸쳐 서서히 켜 둑 회피로 이어진다.
  let gateFade = 1;
  const gf = g.gateEnds?.from, gt = g.gateEnds?.to;
  if (gf) gateFade = Math.min(gateFade, smooth01((t - gf.t1) * g.len / 160));
  if (gt) gateFade = Math.min(gateFade, smooth01((gt.t0 - t) * g.len / 160));
  for (const d of g.detours || []) {
    const outside = t < d.t0 ? (d.t0 - t) * g.len
      : t > d.t1 ? (t - d.t1) * g.len : 0;
    gateFade = Math.min(gateFade, smooth01(outside / 160));
  }
  if (gateFade <= 0) return 0;
  const u = clamp01(t) * g.avoid.n;
  const i = Math.min(g.avoid.n - 1, Math.floor(u));
  const f = u - i;
  return (g.avoid.values[i] * (1 - f) + g.avoid.values[i + 1] * f) * gateFade;
}

/** 물 회피를 빼기 전 중심선 좌표 (성문 접근 구간은 경유점 경로). */
function imperialRoadBasePosition(g, t) {
  const u = clamp01(t);
  const gf = g.gateEnds?.from, gt = g.gateEnds?.to;
  if (gf && u <= gf.t1) return gateEndPosition(gf, gf.t1 > 0 ? u / gf.t1 : 0);
  if (gt && u >= gt.t0)
    return gateEndPosition(gt, gt.t1 > gt.t0 ? (u - gt.t0) / (gt.t1 - gt.t0) : 1);
  for (const d of g.detours || [])
    if (u >= d.t0 && u <= d.t1)
      return gateEndPosition(d, d.t1 > d.t0 ? (u - d.t0) / (d.t1 - d.t0) : 0);
  const off = imperialRoadBaseOffset(g, u);
  return { x: g.ax + g.ux * g.len * u + g.nx * off,
    z: g.az + g.uz * g.len * u + g.nz * off };
}

/** t 위치의 곡선 중심선 좌표만 (접선 미분 없이 빠르게). 다리 구간 실측용. */
export function imperialRoadPosition(g, t) {
  const u = clamp01(t);
  const base = imperialRoadBasePosition(g, u);
  const avoid = imperialRoadWaterAvoidOffset(g, u);
  const x = base.x + g.nx * avoid, z = base.z + g.nz * avoid;
  const offset = (x - g.ax) * g.nx + (z - g.az) * g.nz;
  return { t: u, x, z, offset };
}

/** t(0=A → 1=B) 에서 직선 기준 중심선의 옆 오프셋(m). 양끝·다리에서 정확히 0. */
export function imperialRoadOffset(g, t) {
  return imperialRoadPosition(g, t).offset;
}

/** t 위치의 곡선 중심선 좌표·접선·품질·폭. */
export function imperialRoadPointAt(g, t) {
  const u = clamp01(t);
  const pos = imperialRoadPosition(g, u);
  const off = pos.offset, x = pos.x, z = pos.z;
  // 접선 = 중심선 좌표 수치 미분 (성문 접근 경유점 구간도 같은 식으로 잰다)
  const eps = 0.0006;
  const p0 = imperialRoadPosition(g, Math.max(0, u - eps));
  const p1 = imperialRoadPosition(g, Math.min(1, u + eps));
  let tx = p1.x - p0.x, tz = p1.z - p0.z;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  const quality = roadQualityAt(x, z);
  const halfWidth = roadHalfWidthForQuality(quality);
  return { routeKey: g.key, from: g.from, to: g.to, t: u, x, z, tx, tz,
    offset: off, quality, halfWidth, arcLen: imperialRoadArcLength(g, u) };
}

function buildPolyline(g, n) {
  const ts = new Set();
  for (let i = 0; i <= n; i++) ts.add(i / n);
  // 성문·모서리 경유점이 표본에서 빠지지 않게 그 t 를 정확히 넣는다.
  for (const end of [g.gateEnds?.from, g.gateEnds?.to, ...(g.detours || [])]) {
    if (!end) continue;
    for (const f of end.waypointFracs) ts.add(end.t0 + f * (end.t1 - end.t0));
  }
  const pts = [];
  for (const t of [...ts].sort((a, b) => a - b)) {
    const pos = imperialRoadPosition(g, t);
    const quality = roadQualityAt(pos.x, pos.z);
    pts.push({ x: pos.x, z: pos.z, t, quality,
      halfWidth: roadHalfWidthForQuality(quality) });
  }
  return pts;
}

/**
 * 지형 평탄화·산 클리어런스용 곡선 구간 목록 (maxLen 이하 길이의 직선 조각).
 * 반환: [{ax,az,bx,bz,t0,t1,routeKey,from,to}] — WORLD_ROUTES 순서와 같다.
 */
const _terrainSegCache = new Map();
export function imperialRoadTerrainSegments(maxLen = 48) {
  const key = String(maxLen);
  if (_terrainSegCache.has(key)) return _terrainSegCache.get(key);
  const out = [];
  for (const g of imperialRoadGeometries()) {
    const n = Math.max(2, Math.ceil(g.len / Math.max(8, maxLen)));
    let prev = imperialRoadPointAt(g, 0);
    for (let i = 1; i <= n; i++) {
      const t1 = i / n;
      const p = imperialRoadPointAt(g, t1);
      out.push({ ax: prev.x, az: prev.z, bx: p.x, bz: p.z, t0: prev.t, t1: p.t,
        routeKey: g.key, from: g.from, to: g.to });
      prev = p;
    }
  }
  _terrainSegCache.set(key, out);
  return out;
}

// ---------- 청크별 1m 표본 (굽은 관도 리본 메시용) ----------
const CHUNK_CAND_CELL = 36;
let _chunkCandidates = null;
function chunkCandidates() {
  if (_chunkCandidates) return _chunkCandidates;
  _chunkCandidates = new Map();
  for (const g of imperialRoadGeometries()) {
    for (const p of g.points) {
      const cx0 = Math.floor((p.x - 12) / CHUNK_CAND_CELL);
      const cx1 = Math.floor((p.x + 12) / CHUNK_CAND_CELL);
      const cz0 = Math.floor((p.z - 12) / CHUNK_CAND_CELL);
      const cz1 = Math.floor((p.z + 12) / CHUNK_CAND_CELL);
      for (let cx = cx0; cx <= cx1; cx++)
        for (let cz = cz0; cz <= cz1; cz++) {
          const k = cx + "," + cz;
          let set = _chunkCandidates.get(k);
          if (!set) _chunkCandidates.set(k, set = new Set());
          set.add(g);
        }
    }
  }
  return _chunkCandidates;
}

const _chunkRuns = new Map();
/**
 * 야외 청크(cx,cz) 안에 들어오는 관도 중심선의 1m 간격 표본 구간들.
 * 청크 경계에서 세그먼트 중점이 어느 청크에 속하느냐로 나누므로 이웃 청크와
 * 끝점을 공유해 이음매가 없다. 물 절단(강·호수)은 wilderness.js 가 표본마다 판정한다.
 * 반환: [{ routeKey, points:[{x,z,t,tx,tz,quality,halfWidth}] }]
 */
export function imperialRoadRunsForChunk(cx, cz, chunk = CHUNK_CAND_CELL) {
  const key = cx + "," + cz + "," + chunk;
  const cached = _chunkRuns.get(key);
  if (cached) return cached;
  if (_chunkRuns.size > 500) _chunkRuns.clear();
  const minX = cx * chunk, maxX = minX + chunk;
  const minZ = cz * chunk, maxZ = minZ + chunk;
  const pad = 12;
  const insidePad = (p) => p.x >= minX - pad && p.x <= maxX + pad &&
    p.z >= minZ - pad && p.z <= maxZ + pad;
  const runs = [];
  const cand = chunkCandidates().get(cx + "," + cz);
  if (cand) for (const g of cand) {
    const pts = g.points;
    let i = 0;
    while (i < pts.length) {
      if (!insidePad(pts[i])) { i++; continue; }
      let j = i;
      while (j + 1 < pts.length && insidePad(pts[j + 1])) j++;
      const tStart = pts[Math.max(0, i - 1)].t;
      const tEnd = pts[Math.min(pts.length - 1, j + 1)].t;
      const n = Math.max(1, Math.ceil((tEnd - tStart) * g.len)); // 1m 간격
      let cur = [], prev = null;
      for (let k = 0; k <= n; k++) {
        const t = clamp01(tStart + (tEnd - tStart) * k / n);
        const p = imperialRoadPointAt(g, t);
        if (prev) {
          const mx = (prev.x + p.x) / 2, mz = (prev.z + p.z) / 2;
          if (mx >= minX && mx < maxX && mz >= minZ && mz < maxZ) {
            if (!cur.length) cur.push(prev);
            cur.push(p);
          } else if (cur.length) {
            runs.push({ routeKey: g.key, points: cur }); cur = [];
          }
        }
        prev = p;
      }
      if (cur.length) runs.push({ routeKey: g.key, points: cur });
      i = j + 1;
    }
  }
  _chunkRuns.set(key, runs);
  return runs;
}

// ---------- 가장 가까운 관도 찾기 (공간 격자) ----------
const GRID_CELL = 64;
let _roadGrid = null;
function roadGrid() {
  if (_roadGrid) return _roadGrid;
  const grid = new Map();
  const geoms = imperialRoadGeometries();
  for (const g of geoms) {
    const pts = g.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const seg = { g, p0, p1 };
      const x0 = Math.floor((Math.min(p0.x, p1.x) - 1) / GRID_CELL);
      const x1 = Math.floor((Math.max(p0.x, p1.x) + 1) / GRID_CELL);
      const z0 = Math.floor((Math.min(p0.z, p1.z) - 1) / GRID_CELL);
      const z1 = Math.floor((Math.max(p0.z, p1.z) + 1) / GRID_CELL);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const k = cx + "," + cz;
          let arr = grid.get(k);
          if (!arr) grid.set(k, arr = []);
          arr.push(seg);
        }
    }
  }
  _roadGrid = grid;
  return grid;
}

/**
 * 점 (x,z) 에서 가장 가까운 관도 중심선까지의 정보.
 * maxDist(m) 까지만 찾는다. 없으면 null.
 * 반환: { routeKey, from, to, t, centerX, centerZ, tx, tz, distance, lateral, side,
 *          quality, halfWidth, width }
 */
export function nearestImperialRoad(x, z, maxDist = 32) {
  const grid = roadGrid();
  const r = Math.max(1, Math.ceil(maxDist / GRID_CELL));
  const cx = Math.floor(x / GRID_CELL), cz = Math.floor(z / GRID_CELL);
  let best = null, bestD = Infinity;
  const seen = new Set();
  for (let dx = -r; dx <= r; dx++)
    for (let dz = -r; dz <= r; dz++) {
      const arr = grid.get((cx + dx) + "," + (cz + dz));
      if (!arr) continue;
      for (const seg of arr) {
        if (seen.has(seg)) continue;
        seen.add(seg);
        const { p0, p1 } = seg;
        const sx = p1.x - p0.x, sz = p1.z - p0.z;
        const l2 = sx * sx + sz * sz || 1e-9;
        const u = clamp01(((x - p0.x) * sx + (z - p0.z) * sz) / l2);
        const qx = p0.x + sx * u, qz = p0.z + sz * u;
        const d = Math.hypot(x - qx, z - qz);
        if (d < bestD) {
          bestD = d;
          best = { seg, u, qx, qz };
        }
      }
    }
  if (!best || bestD > maxDist) return null;
  const { seg, u, qx, qz } = best;
  const { p0, p1, g } = seg;
  const sx = p1.x - p0.x, sz = p1.z - p0.z;
  const sl = Math.hypot(sx, sz) || 1;
  const tx = sx / sl, tz = sz / sl;
  const px = tz, pz = -tx; // 진행 방향 오른쪽 법선
  const lateral = (x - qx) * px + (z - qz) * pz;
  const quality = p0.quality + (p1.quality - p0.quality) * u;
  const halfWidth = p0.halfWidth + (p1.halfWidth - p0.halfWidth) * u;
  const t = p0.t + (p1.t - p0.t) * u;
  return {
    routeKey: g.key, from: g.from, to: g.to, t,
    centerX: qx, centerZ: qz, tx, tz,
    distance: bestD, lateral, side: lateral >= 0 ? 1 : -1,
    quality, halfWidth, width: halfWidth * 2,
  };
}

// ---------- 길 위 발걸음 보너스 ----------
/** 관도 품질(0..1) → 도보 속도 배율. quality > 0.3 일 때만 +0~10%, 길 밖은 1.0. */
export function roadSpeedFactor(quality) {
  if (typeof quality !== "number" || !(quality > ROAD_SPEED_BONUS_THRESHOLD)) return 1;
  const k = clamp01((quality - ROAD_SPEED_BONUS_THRESHOLD) / (1 - ROAD_SPEED_BONUS_THRESHOLD));
  return 1 + ROAD_SPEED_BONUS_MAX * k;
}
export function isOnImperialRoad(road, extra = 0.35) {
  return !!road && road.distance <= road.halfWidth + extra;
}

// ---------- 수풀 산적 매복 ----------
/** 0..1 난수 → 관도 옆 매복 거리 12~22m. */
export function ambushLateralFromRoll(roll) {
  return ROAD_AMBUSH_LATERAL_MIN +
    clamp01(Number.isFinite(roll) ? roll : 0.5) * (ROAD_AMBUSH_LATERAL_MAX - ROAD_AMBUSH_LATERAL_MIN);
}
/** 관도 중심선에서 옆(side=±1)으로 lateral 만큼 떨어진 수풀 매복 지점. */
export function roadsideAmbushPoint(road, side = 1, lateral = 15) {
  const lat = clamp(lateral, ROAD_AMBUSH_LATERAL_MIN, ROAD_AMBUSH_LATERAL_MAX);
  const s = side < 0 ? -1 : 1;
  const px = road.tz, pz = -road.tx; // 진행 방향 오른쪽 법선
  return { x: road.centerX + px * s * lat, z: road.centerZ + pz * s * lat,
    lateral: lat, side: s };
}
/** 쿨다운(게임 분)이 지났는가. */
export function ambushReady(lastGameMin, nowGameMin,
  cooldown = ROAD_AMBUSH_COOLDOWN_GAME_MIN) {
  if (lastGameMin === null || lastGameMin === undefined || !Number.isFinite(lastGameMin)) return true;
  return nowGameMin - lastGameMin >= cooldown;
}
/**
 * 수풀 매복이 허용되는지 순수 판정.
 * state: { hubEdgeDist, innDist, recoverGrace, activeCount, maxActive, onRoad,
 *          lastGameMin, nowGameMin, blocked }
 */
export function bushAmbushAllowed(state) {
  if (state.blocked) return false;
  if (state.recoverGrace) return false;
  if (!state.onRoad) return false;
  if (!(state.hubEdgeDist >= ROAD_AMBUSH_HUB_CLEARANCE)) return false;
  if (!(state.innDist >= ROAD_AMBUSH_INN_CLEARANCE)) return false;
  if (!(state.activeCount < state.maxActive)) return false;
  return ambushReady(state.lastGameMin, state.nowGameMin);
}

// ---------- 길가 객잔 4방향 8등롱 유도선 ----------
/**
 * 객잔 중심(siteX, siteZ) 둘레 4방향(±X, ±Z) inner(13m)·outer(26m) 8개 등롱 자리.
 * 반환: [{ x, z, ring: "inner"|"outer", dir: "+X"|"-X"|"+Z"|"-Z", radius }]
 * 순서: inner 4개 → outer 4개. outer 에서 inner 로 13m, inner 에서 객잔 벽까지 7.5~9m.
 */
export function roadsideInnBeaconPlan(siteX, siteZ) {
  const dirs = [
    { dir: "+X", dx: 1, dz: 0 }, { dir: "-X", dx: -1, dz: 0 },
    { dir: "+Z", dx: 0, dz: 1 }, { dir: "-Z", dx: 0, dz: -1 },
  ];
  const out = [];
  for (const ring of ["inner", "outer"]) {
    const radius = ring === "inner" ? ROAD_BEACON_INNER_RADIUS : ROAD_BEACON_OUTER_RADIUS;
    for (const d of dirs)
      out.push({ x: siteX + d.dx * radius, z: siteZ + d.dz * radius,
        ring, dir: d.dir, radius });
  }
  return out;
}
