// 강·배 운항·수적 코어 로직 (엔진 독립, three/DOM 금지).
// 설계: docs/river-travel.md, spec-review 우선순위 18번 (2026-12-27).
//
// - 강 확장: 강마다 폭(widthMeters)이 데이터에 있다. 장강 64m·황하 56m처럼
//   큰 배가 다닐 수로가 생기고, 지형 판정·렌더링·물 판정이 같은 폭을 쓴다
//   (geography.ts nearestRiver). 예전 야외 물줄기는 9m 폭 장식이었다.
// - 배 운항: 나루터(ports 13곳) 사이를 강 폴리라인을 따라 실제로 항해한다.
//   순간이동이 아니라 갑판 위에 서서 이동하며, 갑판에서 걷고·싸우고·운기할 수
//   있다. 운임은 거리 비례, 속도는 하류가 빠르고 상류가 느리다.
// - 수적: 항해 중 수적 배가 붙어 유틸리티 AI로 통행료 요구/공격/도망을 정한다.
//   도망가면 수채(水寨) 위치가 드러나고, 쫓아가 소탕할 수 있다 (녹림 패턴의
//   수로 버전). 수로채 소속이면 수적이 건드리지 않는다.
//
// 상태는 전부 JSON 직렬화 가능한 값만 담는다. 좌표는 축약 월드 좌표(m)다.

import { GEOGRAPHY, worldFromLonLat, type GeoPort, type GeoRiver } from "./geography.ts";

// ---------- 강 기하 ----------

export interface RiverSegment {
  riverId: string; riverName: string; widthMeters: number;
  navigable: boolean; danger: number;
  ax: number; az: number; bx: number; bz: number; // 월드 좌표
  length: number; headingX: number; headingZ: number; // a→b 단위벡터 (하류 방향)
}

/** 모든 강의 월드 좌표 구간. 폴리라인 점 순서는 상류→하류다. */
export function riverSegments(): RiverSegment[] {
  const out: RiverSegment[] = [];
  for (const r of GEOGRAPHY.rivers) {
    const pts = r.points.map(([lon, lat]) => worldFromLonLat(lon, lat));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const length = Math.hypot(dx, dz) || 1e-9;
      out.push({ riverId: r.id, riverName: r.name, widthMeters: r.widthMeters,
        navigable: r.navigable, danger: r.danger,
        ax: a.x, az: a.z, bx: b.x, bz: b.z, length,
        headingX: dx / length, headingZ: dz / length });
    }
  }
  return out;
}

export function riverById(id: string): GeoRiver | undefined {
  return GEOGRAPHY.rivers.find((r) => r.id === id);
}
export function portById(id: string): GeoPort | undefined {
  return GEOGRAPHY.ports.find((p) => p.id === id);
}
export function portAtHub(hubId: string): GeoPort | undefined {
  return GEOGRAPHY.ports.find((p) => p.hubId === hubId);
}
export function portWorldPos(port: GeoPort): { x: number; z: number } {
  return worldFromLonLat(port.lon, port.lat);
}

export interface RiverAtPoint {
  riverId: string; riverName: string; widthMeters: number; navigable: boolean;
  distMeters: number;      // 중심선까지 거리
  inWater: boolean;        // 폭/2 안쪽 (실제로 물 위)
  nearBank: boolean;       // 폭/2+14m 안쪽 (물가)
  centerX: number; centerZ: number; // 중심선 위 최근접점
  headingX: number; headingZ: number; // 하류 방향
}

/** 월드 좌표에서 가장 가까운 강 판정. 물 판정·렌더링·항해가 공유한다. */
export function riverAtWorld(x: number, z: number): RiverAtPoint {
  let best: RiverSegment | null = null, bestD = Infinity, bestT = 0;
  for (const s of riverSegments()) {
    const t = Math.max(0, Math.min(1,
      ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / (s.length * s.length)));
    const cx = s.ax + (s.bx - s.ax) * t, cz = s.az + (s.bz - s.az) * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d < bestD) { bestD = d; best = s; bestT = t; }
  }
  const s = best!;
  return { riverId: s.riverId, riverName: s.riverName, widthMeters: s.widthMeters,
    navigable: s.navigable, distMeters: bestD,
    inWater: bestD <= s.widthMeters / 2,
    nearBank: bestD <= s.widthMeters / 2 + 14,
    centerX: s.ax + (s.bx - s.ax) * bestT, centerZ: s.az + (s.bz - s.az) * bestT,
    headingX: s.headingX, headingZ: s.headingZ };
}

// ---------- 다리 (길이 강을 건너는 지점) ----------

export interface BridgePoint {
  x: number; z: number;           // 교차 지점 월드 좌표
  riverId: string; riverName: string; widthMeters: number;
  roadHeadingX: number; roadHeadingZ: number; // 길 방향 단위벡터
  fromHubId: string; toHubId: string;
}

function segIntersect(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): { x: number; z: number } | null {
  const rX = bx - ax, rZ = bz - az, sX = dx - cx, sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: ax + rX * t, z: az + rZ * t };
}

/**
 * 거점 간 길(직선 근사)이 강 중심선을 건너는 지점 = 다리가 서는 자리.
 * 강이 넓어져도 기존 길로 건널 수 있게 렌더러가 여기에 다리를 놓는다.
 * routes는 월드맵 길 그래프({from,to})를 받는다 (코어 worldmap 미러와 같은 모양).
 */
export function bridgePoints(
  routes: readonly { from: string; to: string }[],
  hubPos: (id: string) => { x: number; z: number } | null,
): BridgePoint[] {
  const out: BridgePoint[] = [];
  const segs = riverSegments();
  for (const r of routes) {
    const a = hubPos(r.from), b = hubPos(r.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    for (const s of segs) {
      const hit = segIntersect(a.x, a.z, b.x, b.z, s.ax, s.az, s.bx, s.bz);
      if (!hit) continue;
      // 거점 코앞 교차는 거점 자체의 다리/부두가 담당한다 (중복 방지)
      if (Math.hypot(hit.x - a.x, hit.z - a.z) < 42 ||
          Math.hypot(hit.x - b.x, hit.z - b.z) < 42) continue;
      if (out.some((o) => Math.hypot(o.x - hit.x, o.z - hit.z) < 30)) continue;
      out.push({ x: hit.x, z: hit.z, riverId: s.riverId, riverName: s.riverName,
        widthMeters: s.widthMeters,
        roadHeadingX: dx / len, roadHeadingZ: dz / len,
        fromHubId: r.from, toHubId: r.to });
    }
  }
  return out;
}

// ---------- 수로 그래프 (나루터 간 항로) ----------

export interface Waypoint { x: number; z: number }
export interface RiverRoute {
  fromPortId: string; toPortId: string;
  waypoints: Waypoint[];       // 출발 나루터 → 도착 나루터 (강 중심선 따라)
  distanceMeters: number;
  riverIds: string[];          // 지나는 강들 (순서대로, 중복 제거)
  downstreamRatio: number;     // 하류 구간 비율 0~1 (속도·시간 계산용)
}

/** 강 폴리라인에서 두 지점 사이 부분 경로 (상류→하류 순서로 반환). */
function subPolyline(river: GeoRiver, a: Waypoint, b: Waypoint): Waypoint[] {
  const pts = river.points.map(([lon, lat]) => worldFromLonLat(lon, lat));
  // 각 점의 누적 거리와, a/b의 투영 위치(누적 거리)를 구한다
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const project = (p: Waypoint) => {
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
  const out: Waypoint[] = [{ x: lo.x, z: lo.z }];
  for (let i = 0; i < pts.length; i++)
    if (cum[i] > lo.s + 0.01 && cum[i] < hi.s - 0.01) out.push({ ...pts[i] });
  out.push({ x: hi.x, z: hi.z });
  return pa.s <= pb.s ? out : out.reverse();
}

interface RouteEdge {
  a: string; b: string;         // 나루터 id
  legs: { riverId: string; from: Waypoint; to: Waypoint }[]; // 강 구간들 (a→b 방향)
}

const W = (lon: number, lat: number): Waypoint => worldFromLonLat(lon, lat);
const portW = (id: string): Waypoint => portWorldPos(portById(id)!);

/** 나루터 간 직접 항로 간선. 합류 지점을 거쳐 강을 갈아탄다. */
function routeEdges(): RouteEdge[] {
  const janggangHanshu = W(114.3, 30.6);   // 한수→장강 합류 (무한)
  const minjiangMouth = W(104.0, 29.3);    // 민강→장강 합류
  const weiMouth = W(110.2, 34.6);         // 위수→황하 합류
  const zhenjiangCanal = W(119.45, 31.985); // 대운하·강남 운하↔장강 교차 (진강)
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

function edgePath(edge: RouteEdge, forward: boolean): { waypoints: Waypoint[]; riverIds: string[] } {
  const legs = forward ? edge.legs : [...edge.legs].reverse();
  const waypoints: Waypoint[] = [];
  const riverIds: string[] = [];
  for (const leg of legs) {
    const river = riverById(leg.riverId)!;
    const from = forward ? leg.from : leg.to;
    const to = forward ? leg.to : leg.from;
    const pts = subPolyline(river, from, to);
    for (const p of pts) {
      const last = waypoints[waypoints.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.5) waypoints.push(p);
    }
    if (!riverIds.includes(leg.riverId)) riverIds.push(leg.riverId);
  }
  return { waypoints, riverIds };
}

function pathDistance(pts: Waypoint[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++)
    d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return d;
}

/** 구간이 하류 방향인지: 강 중심선 하류 방향과의 내적. */
function downstreamRatio(pts: Waypoint[]): number {
  let down = 0, total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const at = riverAtWorld((pts[i].x + pts[i - 1].x) / 2, (pts[i].z + pts[i - 1].z) / 2);
    const dot = (dx / len) * at.headingX + (dz / len) * at.headingZ;
    total += len;
    if (dot > 0) down += len;
  }
  return total > 0 ? down / total : 0.5;
}

/** 나루터에서 배로 닿을 수 있는 모든 목적지와 항로 (다익스트라). */
export function riverRoutesFrom(fromPortId: string): RiverRoute[] {
  const edges = routeEdges();
  const dist = new Map<string, number>([[fromPortId, 0]]);
  const prev = new Map<string, { via: string; edge: RouteEdge; forward: boolean }>();
  const queue = [fromPortId];
  const edgeDist = (e: RouteEdge, forward: boolean) =>
    pathDistance(edgePath(e, forward).waypoints);
  while (queue.length) {
    queue.sort((x, y) => (dist.get(x) ?? Infinity) - (dist.get(y) ?? Infinity));
    const cur = queue.shift()!;
    for (const e of edges) {
      const forward = e.a === cur;
      if (!forward && e.b !== cur) continue;
      const next = forward ? e.b : e.a;
      const nd = (dist.get(cur) ?? Infinity) + edgeDist(e, forward);
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd);
        prev.set(next, { via: cur, edge: e, forward });
        queue.push(next);
      }
    }
  }
  const out: RiverRoute[] = [];
  for (const port of GEOGRAPHY.ports) {
    if (port.id === fromPortId || !dist.has(port.id)) continue;
    // 경로 복원
    const chain: { edge: RouteEdge; forward: boolean }[] = [];
    let cur = port.id;
    while (cur !== fromPortId) {
      const p = prev.get(cur);
      if (!p) break;
      chain.unshift({ edge: p.edge, forward: p.forward });
      cur = p.via;
    }
    const waypoints: Waypoint[] = [];
    const riverIds: string[] = [];
    for (const { edge, forward } of chain) {
      const part = edgePath(edge, forward);
      for (const p of part.waypoints) {
        const last = waypoints[waypoints.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.5) waypoints.push(p);
      }
      for (const id of part.riverIds) if (!riverIds.includes(id)) riverIds.push(id);
    }
    out.push({ fromPortId, toPortId: port.id, waypoints,
      distanceMeters: pathDistance(waypoints), riverIds,
      downstreamRatio: downstreamRatio(waypoints) });
  }
  return out.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function riverRoute(fromPortId: string, toPortId: string): RiverRoute | null {
  return riverRoutesFrom(fromPortId).find((r) => r.toPortId === toPortId) ?? null;
}

// ---------- 운임·속도·시간 ----------

export const BOAT_BASE_FARE = 8;          // 기본 운임(냥)
export const BOAT_FARE_PER_METER = 0.01375 / 2.8; // 거리 비례 운임 (1008m/도 스케일 환산)
export const BOAT_SPEED = 14;              // 큰 배 항해 속도 m/s (기마급. 세계 스케일 4배에 맞춰 9→14)
export const BOAT_GAME_MIN_PER_METER = { downstream: 1 / 2.8, upstream: 1.75 / 2.8 } as const;

export interface FareContext {
  /** 수로채 소속/출신이면 반값. */
  surochaeMember?: boolean;
  /** 사파 신용이 높으면 흥정으로 깎인다 (0~100). */
  credit?: number;
}

/** 운임(냥). 거리 비례 + 소속/신용 할인. 최소 5냥. */
export function boatFare(route: RiverRoute, ctx: FareContext = {}): number {
  let fare = BOAT_BASE_FARE + route.distanceMeters * BOAT_FARE_PER_METER;
  if (ctx.surochaeMember) fare *= 0.5;
  else if ((ctx.credit ?? 0) >= 50) fare *= 0.85;
  return Math.max(5, Math.round(fare));
}

/** 항해 속도 m/s. 하류는 물살을 타고 빠르고, 상류는 거슬러 느리다. */
export function boatSpeed(route: { downstreamRatio: number }): number {
  return BOAT_SPEED * (0.82 + 0.36 * route.downstreamRatio);
}

/** 항해에 드는 게임 분 (거리·물살 방향 연동). */
export function boatGameMinutes(route: RiverRoute): number {
  const per = BOAT_GAME_MIN_PER_METER.upstream +
    (BOAT_GAME_MIN_PER_METER.downstream - BOAT_GAME_MIN_PER_METER.upstream) *
    route.downstreamRatio;
  return route.distanceMeters * per;
}

// ---------- 항해 상태 ----------

export type VoyageState =
  | "sailing"    // 항해 중
  | "halted"     // 수적 조우 등으로 멈춤 (메뉴/전투)
  | "anchored"   // 수채 앞 등 물가 정박 (내려서 활동, 다시 승선해 재개)
  | "arrived";   // 도착 (종료)

export interface PirateMember { hp: number; maxHp: number; down: boolean; chief: boolean }

export interface PirateEncounter {
  state: "approaching" | "demanding" | "fighting" | "fleeing" | "surrendered" | "resolved";
  tollGold: number;
  members: PirateMember[];
  hideoutX: number; hideoutZ: number; // 수채 물가 지점 (월드)
  hideoutRevealed: boolean;
  decision: PirateAction | null;      // 유틸리티 AI가 고른 행동
  outcome: string | null;             // paid/credit/fought/fled/looted 등
}

export interface BoatVoyage {
  id: string;
  fromPortId: string;
  toPortId: string;
  waypoints: Waypoint[];
  riverIds: string[];
  distanceMeters: number;
  downstreamRatio: number;
  farePaid: number;
  worldX: number; worldZ: number;     // 배 중심 월드 좌표
  heading: number;                    // 진행 방향 yaw (atan2(dx,dz))
  segIndex: number;                   // 현재 향하는 웨이포인트 인덱스
  traveledMeters: number;
  state: VoyageState;
  startedGameMin: number;
  /** 수적 조우를 다음에 굴릴 누적 항해 거리(m). */
  nextPirateAtMeters: number;
  pirate: PirateEncounter | null;
  /** 정박 중이면 원래 항로를 여기 보관하고 waypoints는 정박지로 간다. */
  resume: { waypoints: Waypoint[]; segIndex: number; toPortId: string } | null;
  anchoredAtHideout: boolean;
  /** 멈춘 상태에서 기다리는 선택 (수적 요구/수채 추격). 메뉴를 닫아도 뱃사공에게 다시 물을 수 있다. */
  pendingChoice: string | null;
}

export function createVoyage(
  route: RiverRoute, farePaid: number, startedGameMin: number, id = "voyage",
): BoatVoyage {
  const start = route.waypoints[0];
  const next = route.waypoints[1] ?? start;
  return {
    id, fromPortId: route.fromPortId, toPortId: route.toPortId,
    waypoints: route.waypoints.map((p) => ({ ...p })),
    riverIds: [...route.riverIds],
    distanceMeters: route.distanceMeters,
    downstreamRatio: route.downstreamRatio,
    farePaid,
    worldX: start.x, worldZ: start.z,
    heading: Math.atan2(next.x - start.x, next.z - start.z),
    segIndex: 1, traveledMeters: 0,
    state: "sailing", startedGameMin,
    nextPirateAtMeters: 130,
    pirate: null, resume: null, anchoredAtHideout: false, pendingChoice: null,
  };
}

export interface VoyageAdvance {
  movedMeters: number;
  dx: number; dz: number;   // 이번 전진의 월드 이동량 (갑판 위 사람들을 실어 나르는 데 쓴다)
  arrived: boolean;
  gameMinutes: number;      // 이번 전진으로 흐른 게임 시간
}

/**
 * 항해를 dtSec만큼 전진시킨다. sailing일 때만 움직이고, 웨이포인트를 따라
 * 강 중심선을 탄다. 큰 dt도 도착 지점을 overshoot하지 않는다.
 */
export function advanceVoyage(v: BoatVoyage, dtSec: number): VoyageAdvance {
  const out: VoyageAdvance = { movedMeters: 0, dx: 0, dz: 0, arrived: false, gameMinutes: 0 };
  if (v.state !== "sailing" || dtSec <= 0) return out;
  let budget = boatSpeed(v) * dtSec;
  while (budget > 0 && v.segIndex < v.waypoints.length) {
    const target = v.waypoints[v.segIndex];
    const dx = target.x - v.worldX, dz = target.z - v.worldZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) { v.segIndex++; continue; }
    v.heading = Math.atan2(dx, dz);
    const step = Math.min(dist, budget);
    v.worldX += (dx / dist) * step;
    v.worldZ += (dz / dist) * step;
    out.dx += (dx / dist) * step;
    out.dz += (dz / dist) * step;
    out.movedMeters += step;
    v.traveledMeters += step;
    budget -= step;
    if (step >= dist - 1e-9) v.segIndex++;
  }
  if (v.segIndex >= v.waypoints.length) {
    v.state = "arrived";
    out.arrived = true;
  }
  const per = BOAT_GAME_MIN_PER_METER.upstream +
    (BOAT_GAME_MIN_PER_METER.downstream - BOAT_GAME_MIN_PER_METER.upstream) *
    v.downstreamRatio;
  out.gameMinutes = out.movedMeters * per;
  return out;
}

/** 남은 항해 거리(m). */
export function voyageRemainingMeters(v: BoatVoyage): number {
  let d = 0, px = v.worldX, pz = v.worldZ;
  for (let i = v.segIndex; i < v.waypoints.length; i++) {
    d += Math.hypot(v.waypoints[i].x - px, v.waypoints[i].z - pz);
    px = v.waypoints[i].x; pz = v.waypoints[i].z;
  }
  return d;
}

// ---------- 갑판 ----------

/** 큰 배 갑판 크기(m). 길이 방향이 진행 방향이다. */
export const BOAT_DECK = { length: 26, width: 8.4, deckY: 1.25 } as const;

/**
 * 갑판 위 로컬 오프셋(좌우/전후)을 월드 좌표로. heading은 배의 yaw.
 * 전후 +가 뱃머리(진행 방향), 좌우 +가 오른쪽이다.
 */
export function deckToWorld(
  v: { worldX: number; worldZ: number; heading: number },
  side: number, forward: number,
): Waypoint {
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  return { x: v.worldX + side * cos + forward * sin,
           z: v.worldZ - side * sin + forward * cos };
}

/** 월드 좌표의 갑판 로컬 오프셋 (deckToWorld 역변환). */
export function worldToDeck(
  v: { worldX: number; worldZ: number; heading: number },
  x: number, z: number,
): { side: number; forward: number } {
  const dx = x - v.worldX, dz = z - v.worldZ;
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  return { side: dx * cos - dz * sin, forward: dx * sin + dz * cos };
}

/** 갑판 밖으로 나가지 않게 로컬 오프셋을 클램프한다 (난간). */
export function clampToDeck(side: number, forward: number): { side: number; forward: number } {
  const hw = BOAT_DECK.width / 2 - 0.5, hl = BOAT_DECK.length / 2 - 0.7;
  return { side: Math.max(-hw, Math.min(hw, side)),
           forward: Math.max(-hl, Math.min(hl, forward)) };
}

export function onDeck(
  v: { worldX: number; worldZ: number; heading: number }, x: number, z: number,
): boolean {
  const d = worldToDeck(v, x, z);
  return Math.abs(d.side) <= BOAT_DECK.width / 2 &&
    Math.abs(d.forward) <= BOAT_DECK.length / 2;
}

// ---------- 수적 유틸리티 AI ----------

export type PirateAction = "demand_toll" | "attack" | "flee" | "ignore";

export interface PiratePerception {
  /** 수적 무리 전력 합 / 상대(플레이어+선원) 전력. */
  piratePower: number;
  targetPower: number;
  /** 우두머리 성격 (behavior.ts Personality 부분집합). */
  greed: number; bravery: number; timidity: number; caution: number;
  /** 실은 짐·승객의 가치 0~1 (운임·거리에서 파생). */
  cargoValue: number;
  playerStanding: number;  // -100~100 (악명이 높으면 건드리기 꺼린다)
  playerCredit: number;    // 0~100 (사파 신용이 높으면 말로 푼다)
  /** 수로채 소속/출신이면 같은 물길 식구라 건드리지 않는다. */
  surochaeMember?: boolean;
  /** 사파 진영인가 (녹림의 법을 아는 사이). */
  sapaFaction?: boolean;
  night?: boolean;
  /** 수채가 가까워 도망칠 곳이 확실한가 0~1. */
  escapeChance?: number;
  /** 이미 한 명 이상 쓰러졌는가 (전투 중 재판단). */
  membersDownRatio?: number;
  hpRatio?: number;
}

export interface PirateDecision {
  action: PirateAction;
  scores: { action: PirateAction; score: number }[];
  tollGold: number;
}

/**
 * 수적 무리의 행동을 유틸리티 점수로 정한다 (녹림 무리 판단의 수로 버전).
 * 탐욕스럽고 우세하면 통행료를 요구하고, 압도적이면 바로 습격하며,
 * 상대가 강하거나 악명 높으면 물러나 수채로 도망간다.
 * 수로채 식구는 건드리지 않는다 (ignore).
 */
export function decidePirateAction(p: PiratePerception): PirateDecision {
  const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const advantage = Math.max(-1, Math.min(1,
    Math.log2(Math.max(0.1, p.piratePower) / Math.max(0.1, p.targetPower)) / 2));
  const feared = clamp01(-p.playerStanding / 100);
  const respected = clamp01(p.playerStanding / 100);
  const credit = clamp01(p.playerCredit / 100);
  const down = clamp01(p.membersDownRatio ?? 0);
  const wounded = 1 - clamp01(p.hpRatio ?? 1);
  const escape = clamp01(p.escapeChance ?? 0.8);
  const kin = p.surochaeMember ? 1 : 0;
  const sapaKin = p.sapaFaction ? 0.5 : 0;

  const scores: { action: PirateAction; score: number }[] = [
    { action: "demand_toll", score:
      0.55 + p.greed * 0.9 + clamp01(p.cargoValue) * 0.55 +
      advantage * 0.45 + (p.night ? 0.12 : 0) +
      credit * 0.25 + sapaKin * 0.3 -
      feared * 0.55 - down * 0.8 - wounded * 0.4 - kin * 3 },
    { action: "attack", score:
      0.1 + p.bravery * 0.75 + advantage * 1.15 +
      clamp01(p.cargoValue) * 0.35 + (p.night ? 0.18 : 0) -
      p.caution * 0.35 - feared * 0.7 - respected * 0.25 -
      credit * 0.45 - sapaKin * 0.5 - down * 0.9 - wounded * 0.6 - kin * 3 },
    { action: "flee", score:
      0.05 + p.timidity * 0.7 - advantage * 1.05 +
      feared * 0.75 + down * 1.0 + wounded * 0.65 +
      escape * 0.3 - p.greed * 0.25 },
    { action: "ignore", score:
      0.0 + kin * 3 + credit * 0.35 + sapaKin * 0.45 +
      feared * 0.3 - clamp01(p.cargoValue) * 0.3 - p.greed * 0.35 },
  ];
  scores.sort((a, b) => b.score - a.score);
  const tollGold = Math.round(18 + clamp01(p.cargoValue) * 42 + p.greed * 15);
  return { action: scores[0].action, scores, tollGold };
}

/**
 * 수적 조우 확률 (항해 거리 구간마다 한 번 굴린다).
 * 강의 위험도·밤·짐 가치가 올리고, 수로채 소속·사파 신용이 내린다.
 */
export function pirateEncounterChance(opts: {
  riverDanger: number; night?: boolean; cargoValue?: number;
  surochaeMember?: boolean; credit?: number;
}): number {
  if (opts.surochaeMember) return 0;
  let chance = 0.16 + opts.riverDanger * 0.34 +
    (opts.night ? 0.1 : 0) + clamp01(opts.cargoValue ?? 0.4) * 0.12;
  if ((opts.credit ?? 0) >= 50) chance *= 0.55;
  return Math.max(0, Math.min(0.75, chance));
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** 수채 위치: 조우 지점에서 강둑 쪽으로 벗어난 물가 지점. */
export function pirateHideoutPoint(
  x: number, z: number, rand: () => number = Math.random,
): Waypoint {
  const at = riverAtWorld(x, z);
  const side = rand() < 0.5 ? -1 : 1;
  // 하류 방향의 왼쪽/오른쪽 둑 너머 55~95m, 강을 따라 조금 어긋나게
  const px = at.headingZ * side, pz = -at.headingX * side;
  const out = at.widthMeters / 2 + 38 + rand() * 42;
  const along = (rand() - 0.5) * 90;
  return { x: at.centerX + px * out + at.headingX * along,
           z: at.centerZ + pz * out + at.headingZ * along };
}

// ---------- 세이브 정리 ----------

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 깨진/구버전 항해 상태를 걸러 낸다. 유효하면 BoatVoyage, 아니면 null. */
export function sanitizeVoyage(raw: unknown): BoatVoyage | null {
  if (!isObj(raw)) return null;
  const from = typeof raw.fromPortId === "string" ? portById(raw.fromPortId) : undefined;
  const to = typeof raw.toPortId === "string" ? portById(raw.toPortId) : undefined;
  if (!from || !to) return null;
  if (!Array.isArray(raw.waypoints) || raw.waypoints.length < 2) return null;
  const waypoints: Waypoint[] = [];
  for (const p of raw.waypoints) {
    if (!isObj(p) || !isNum(p.x) || !isNum(p.z)) return null;
    waypoints.push({ x: p.x, z: p.z });
  }
  if (!isNum(raw.worldX) || !isNum(raw.worldZ) || !isNum(raw.heading)) return null;
  const state = ["sailing", "halted", "anchored", "arrived"].includes(String(raw.state))
    ? raw.state as VoyageState : "sailing";
  if (state === "arrived") return null;
  const segIndex = isNum(raw.segIndex)
    ? Math.max(1, Math.min(waypoints.length - 1, Math.floor(raw.segIndex))) : 1;
  let pirate: PirateEncounter | null = null;
  if (isObj(raw.pirate) && isNum(raw.pirate.hideoutX) && isNum(raw.pirate.hideoutZ) &&
      Array.isArray(raw.pirate.members)) {
    const members: PirateMember[] = [];
    for (const m of raw.pirate.members) {
      if (!isObj(m) || !isNum(m.hp) || !isNum(m.maxHp)) continue;
      members.push({ hp: m.hp, maxHp: m.maxHp, down: !!m.down, chief: !!m.chief });
    }
    if (members.length) {
      pirate = {
        state: ["approaching", "demanding", "fighting", "fleeing", "surrendered", "resolved"]
          .includes(String(raw.pirate.state))
          ? raw.pirate.state as PirateEncounter["state"] : "demanding",
        tollGold: isNum(raw.pirate.tollGold) ? raw.pirate.tollGold : 25,
        members,
        hideoutX: raw.pirate.hideoutX, hideoutZ: raw.pirate.hideoutZ,
        hideoutRevealed: !!raw.pirate.hideoutRevealed,
        decision: typeof raw.pirate.decision === "string"
          ? raw.pirate.decision as PirateAction : null,
        outcome: typeof raw.pirate.outcome === "string" ? raw.pirate.outcome : null,
      };
    }
  }
  let resume: BoatVoyage["resume"] = null;
  if (isObj(raw.resume) && Array.isArray(raw.resume.waypoints) &&
      typeof raw.resume.toPortId === "string" && portById(raw.resume.toPortId)) {
    const pts: Waypoint[] = [];
    let ok = true;
    for (const p of raw.resume.waypoints) {
      if (!isObj(p) || !isNum(p.x) || !isNum(p.z)) { ok = false; break; }
      pts.push({ x: p.x, z: p.z });
    }
    if (ok && pts.length >= 2)
      resume = { waypoints: pts,
        segIndex: isNum(raw.resume.segIndex)
          ? Math.max(1, Math.min(pts.length - 1, Math.floor(raw.resume.segIndex))) : 1,
        toPortId: raw.resume.toPortId };
  }
  return {
    id: typeof raw.id === "string" ? raw.id : "voyage",
    fromPortId: from.id, toPortId: to.id,
    waypoints,
    riverIds: Array.isArray(raw.riverIds)
      ? raw.riverIds.filter((x): x is string => typeof x === "string") : [],
    distanceMeters: isNum(raw.distanceMeters) ? raw.distanceMeters : pathDistance(waypoints),
    downstreamRatio: isNum(raw.downstreamRatio)
      ? Math.max(0, Math.min(1, raw.downstreamRatio)) : 0.5,
    farePaid: isNum(raw.farePaid) ? raw.farePaid : 0,
    worldX: raw.worldX, worldZ: raw.worldZ, heading: raw.heading,
    segIndex,
    traveledMeters: isNum(raw.traveledMeters) ? raw.traveledMeters : 0,
    state: state === "halted" && !pirate ? "sailing" : state,
    startedGameMin: isNum(raw.startedGameMin) ? raw.startedGameMin : 0,
    nextPirateAtMeters: isNum(raw.nextPirateAtMeters) ? raw.nextPirateAtMeters : 200,
    pirate, resume,
    anchoredAtHideout: !!raw.anchoredAtHideout,
    // 격퇴/도주 뒤 선택 메뉴가 닫힌 채 저장됐어도 뱃사공에게서 재개할 수 있게
    pendingChoice: typeof raw.pendingChoice === "string" ? raw.pendingChoice
      : pirate && (pirate.state === "resolved" || pirate.state === "fleeing")
        ? "chase_hideout" : null,
  };
}
