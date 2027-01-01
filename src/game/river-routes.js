// river-routes.js — 뱃길 노선 그래프의 순수 기하 (THREE·DOM 없음)
// river.js 의 노선(운임·항해)과 wild-terrain.js 의 다리 판정(항로가 지나는 다리인가)이
// 같은 수식을 쓰도록 분리했다. 반환하는 좌표는 모두 월드 좌표다.
import { GEOGRAPHY, portById, portWorldPos, riverById, riverAtWorld, worldFromLonLat } from "./data.js";

const W = (lon, lat) => worldFromLonLat(lon, lat);
const portW = (id) => portWorldPos(portById(id));

export function subPolyline(river, a, b) {
  const pts = river.points.map(([lon, lat]) => worldFromLonLat(lon, lat));
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const project = (p) => {
    let best = { s: 0, x: pts[0].x, z: pts[0].z, d: Infinity };
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z;
      const len2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((p.x - pts[i].x) * dx + (p.z - pts[i].z) * dz) / len2));
      const x = pts[i].x + dx * t, z = pts[i].z + dz * t;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best.d) best = { s: cum[i] + Math.sqrt(len2) * t, x, z, d };
    }
    return best;
  };
  const pa = project(a), pb = project(b);
  const [lo, hi] = pa.s <= pb.s ? [pa, pb] : [pb, pa];
  const out = [{ x: lo.x, z: lo.z }];
  for (let i = 0; i < pts.length; i++)
    if (cum[i] > lo.s + 0.01 && cum[i] < hi.s - 0.01) out.push({ ...pts[i] });
  out.push({ x: hi.x, z: hi.z });
  return pa.s <= pb.s ? out : out.reverse();
}

export function routeEdges() {
  const janggangHanshu = W(114.3, 30.6), minjiangMouth = W(104.0, 29.3);
  const weiMouth = W(110.2, 34.6), zhenjiangCanal = W(119.45, 31.985);
  return [
    { a: "chengdu", b: "emei", legs: [
      { riverId: "minjiang", from: portW("chengdu"), to: minjiangMouth },
      { riverId: "janggang", from: minjiangMouth, to: portW("emei") } ] },
    { a: "chengdu", b: "chongqing", legs: [
      { riverId: "minjiang", from: portW("chengdu"), to: minjiangMouth },
      { riverId: "janggang", from: minjiangMouth, to: portW("chongqing") } ] },
    { a: "emei", b: "chongqing", legs: [
      { riverId: "janggang", from: portW("emei"), to: portW("chongqing") } ] },
    { a: "chongqing", b: "wuhan", legs: [
      { riverId: "janggang", from: portW("chongqing"), to: portW("wuhan") } ] },
    { a: "wuhan", b: "surochae", legs: [
      { riverId: "janggang", from: portW("wuhan"), to: portW("surochae") } ] },
    { a: "wudang", b: "wuhan", legs: [
      { riverId: "hanshu", from: portW("wudang"), to: janggangHanshu } ] },
    { a: "wudang", b: "surochae", legs: [
      { riverId: "hanshu", from: portW("wudang"), to: janggangHanshu },
      { riverId: "janggang", from: janggangHanshu, to: portW("surochae") } ] },
    { a: "surochae", b: "nanjing", legs: [
      { riverId: "janggang", from: portW("surochae"), to: portW("nanjing") } ] },
    { a: "nanjing", b: "yangzhou", legs: [
      { riverId: "janggang", from: portW("nanjing"), to: zhenjiangCanal },
      { riverId: "grand_canal", from: zhenjiangCanal, to: portW("yangzhou") } ] },
    { a: "nanjing", b: "suzhou", legs: [
      { riverId: "janggang", from: portW("nanjing"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("suzhou") } ] },
    { a: "yangzhou", b: "suzhou", legs: [
      { riverId: "grand_canal", from: portW("yangzhou"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("suzhou") } ] },
    { a: "yangzhou", b: "hangzhou", legs: [
      { riverId: "grand_canal", from: portW("yangzhou"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("hangzhou") } ] },
    { a: "suzhou", b: "hangzhou", legs: [
      { riverId: "canal", from: portW("suzhou"), to: portW("hangzhou") } ] },
    { a: "suzhou", b: "surochae", legs: [
      { riverId: "canal", from: portW("suzhou"), to: zhenjiangCanal },
      { riverId: "janggang", from: zhenjiangCanal, to: portW("surochae") } ] },
    { a: "kaifeng", b: "yangzhou", legs: [
      { riverId: "grand_canal", from: portW("kaifeng"), to: portW("yangzhou") } ] },
    { a: "kaifeng", b: "surochae", legs: [
      { riverId: "grand_canal", from: portW("kaifeng"), to: zhenjiangCanal },
      { riverId: "janggang", from: zhenjiangCanal, to: portW("surochae") } ] },
    { a: "luoyang", b: "kaifeng", legs: [
      { riverId: "huanghe", from: portW("luoyang"), to: portW("kaifeng") } ] },
    { a: "xian", b: "luoyang", legs: [
      { riverId: "wei", from: portW("xian"), to: weiMouth },
      { riverId: "huanghe", from: weiMouth, to: portW("luoyang") } ] },
  ];
}

export function edgePath(edge, forward) {
  const legs = forward ? edge.legs : [...edge.legs].reverse();
  const waypoints = [], riverIds = [];
  for (const leg of legs) {
    const river = riverById(leg.riverId);
    const pts = subPolyline(river, forward ? leg.from : leg.to, forward ? leg.to : leg.from);
    for (const p of pts) {
      const last = waypoints[waypoints.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.5) waypoints.push(p);
    }
    if (!riverIds.includes(leg.riverId)) riverIds.push(leg.riverId);
  }
  return { waypoints, riverIds };
}

export const pathDistance = (pts) => pts.reduce((d, p, i) =>
  i ? d + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0, 0);

export function downstreamRatio(pts) {
  let down = 0, total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const at = riverAtWorld((pts[i].x + pts[i - 1].x) / 2, (pts[i].z + pts[i - 1].z) / 2);
    total += len;
    if ((dx / len) * at.headingX + (dz / len) * at.headingZ > 0) down += len;
  }
  return total > 0 ? down / total : 0.5;
}

let _boatPolylines = null;
/** 모든 뱃길(노선 엣지 양방향)의 경유점 폴리라인 (월드 좌표). 다리 항로 판정용. */
export function boatRoutePolylines() {
  if (_boatPolylines) return _boatPolylines;
  const out = [];
  for (const e of routeEdges()) {
    out.push(edgePath(e, true).waypoints);
    out.push(edgePath(e, false).waypoints);
  }
  _boatPolylines = out;
  return out;
}

function distToPolyline(pts, x, z) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
    if (d < best) best = d;
  }
  return best;
}

/** 이 다리 지점이 실제 뱃길(항해 노선) 아래를 지나는가 — 배가 통과하는 다리인가. */
export function bridgeOnBoatRoute(bp, tolerance = 25) {
  for (const pts of boatRoutePolylines()) {
    if (distToPolyline(pts, bp.x, bp.z) <= tolerance) return true;
  }
  return false;
}
