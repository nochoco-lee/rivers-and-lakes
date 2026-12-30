// 거점 실내 활동 (객잔·주루 앉아 식사, 침실 취침, 주루 손님 자리).
// 열린 건물 내부 가구 배치(src/game/hub-templates.js openBuilding)의
// 탁자·의자·침상 위치를 규칙으로 고정해, 플레이어 상호작용과 NPC 일과
// 앵커가 같은 자리를 쓴다. 렌더링은 건드리지 않는다 — 자리는 건물
// 중심·크기·회전(90도 단위)에서 파생한다. 게임 미러는 src/game/indoor.js.
import { lodgingPlan, type RestPlan } from "./roadside-inn.ts";

export interface IndoorBuilding {
  sign?: string | null;
  facility?: string | null;
  x: number; z: number; w: number; d: number;
  rotationY?: number;
  baseY?: number;                           // 건물 지면 높이 (테라스 위 건물 등)
}
export interface IndoorSeat {
  x: number; z: number; yaw: number;       // 의자 자리 + 탁자를 보는 방향
  y: number;                               // 건물 baseY — 자리 바닥(실내 마루) 높이의 기준
  tableX: number; tableZ: number;
  buildingSign: string | null;
  facility: string;
}
export interface IndoorBed {
  x: number; z: number; yaw: number;       // 침상 옆 서는 자리
  y: number;                               // 건물 baseY
  bedX: number; bedZ: number;
  buildingSign: string | null;
  facility: string;
}
/** 실내 마루 높이 = 건물 baseY + 0.24 (openBuilding 실내 마루) */
export const INDOOR_FLOOR_LIFT = 0.24;
/** 실내 자리와 서 있는 발끝 높이가 같은 층인지 허용 오차 (m) */
export const FLOOR_MATCH_TOL = 0.9;

/** 자리에 앉아 식사/술/차 한 잔에 흐르는 게임 분 (길가 객잔과 동일). */
export const INDOOR_SEATED_MIN = 30;
export const INDOOR_PRICES = { meal: 15, wine: 12, tea: 8 } as const;
export type IndoorDrinkKind = keyof typeof INDOOR_PRICES;

/** 앉아 먹고 마실 수 있는 시설 (탁자·의자가 있는 건물). */
export const SEATED_FACILITIES = ["inn", "restaurant", "tea", "gisaeng", "house"] as const;
/** 침상이 있는 시설. inn/gisaeng은 객실, house는 숙소·민가 침상. */
export const BED_FACILITIES = ["inn", "gisaeng", "house"] as const;

// 로컬(건물 중심 기준, 문은 +z면) → 월드. hub-templates colLocal과 동일.
function toWorld(b: IndoorBuilding, lx: number, lz: number) {
  const rot = b.rotationY || 0;
  const cos = Math.round(Math.cos(rot)), sin = Math.round(Math.sin(rot));
  return { x: b.x + lx * cos + lz * sin, z: b.z - lx * sin + lz * cos };
}
const yawToward = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  Math.atan2(to.x - from.x, to.z - from.z); // 전방 (sin yaw, cos yaw)

/** 건물 안 탁자 자리 (로컬 좌표). src/game/hub-interiors.js diningTableSpots 미러.
 *  중앙 통로(|x| < 1.35)는 비우고 양옆 베이에만 놓는다. 객잔·기루는 오른쪽 맨
 *  뒷줄 한 자리를 침상에 내주고, 좁은 건물(w < 14)에서는 오른쪽 열을 뺀다. */
export function diningTableSpots(w: number, d: number, facility: string): [number, number][] {
  if (facility === "house") {
    const spots: [number, number][] = [[w / 4, 0.2]];
    if (w >= 20 && d >= 12) spots.push([-w / 4 - 0.2, 0.2]);
    return spots;
  }
  const aisle = 1.35;
  const bedSide = facility === "inn" || facility === "gisaeng";
  const cols = Math.max(1, Math.min(4, Math.floor((w / 2 - aisle - 1.15) / 3.4)));
  const rows = Math.max(1, Math.min(4, Math.floor((d - 3.2) / 3.6)));
  const xa = aisle + 1.15, xb = w / 2 - 1.15;
  const za = -d / 2 + 3.0, zb = d / 2 - 1.8;
  const xs: number[] = [];
  for (let k = 0; k < cols; k++) xs.push(cols === 1 ? (xa + xb) / 2 : xa + (k + 0.5) * (xb - xa) / cols);
  const zs: number[] = [];
  for (let r = 0; r < rows; r++) zs.push(rows === 1 ? (za + zb) / 2 : za + r * (zb - za) / (rows - 1));
  const spots: [number, number][] = [];
  for (const z of zs) for (const x of xs) {
    spots.push([-x, z]);
    if (!(bedSide && w < 14)) spots.push([x, z]);
  }
  if (bedSide && rows > 1) { // 침상 자리(오른쪽 맨 뒤)와 겹치는 탁자 하나를 덜어 둔다
    const idx = spots.findIndex(([x, z]) => x > 0 && z === zs[0] && x === xs[xs.length - 1]);
    if (idx >= 0 && spots.length > 1) spots.splice(idx, 1);
  }
  return spots;
}

/** 건물 안 침상 자리 (로컬 좌표). house는 왼쪽 뒤, inn/gisaeng은 오른쪽 뒤에서 시작. */
export function bedSpots(w: number, d: number, facility: string): [number, number][] {
  const out: [number, number][] = [];
  if (facility === "inn" || facility === "gisaeng") {
    const n = Math.max(1, Math.min(4, Math.floor((d - 2.2) / 4.6)));
    const z0 = -d / 2 + 1.6, z1 = d / 2 - 1.9;
    for (let i = 0; i < n; i++)
      out.push([w / 2 - 1.0, n === 1 ? z0 : z0 + (z1 - z0) * i / (n - 1)]);
    return out;
  }
  if (facility === "house") {
    const n = Math.max(1, Math.min(6, Math.floor((d - 3.2) / 2.45) + 1));
    const z0 = -d / 2 + 1.6, z1 = d / 2 - 1.55;
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? z0 : z0 + (z1 - z0) * i / (n - 1);
      out.push([-w / 2 + 1.0, z], [w / 2 - 1.0, z]);
    }
    return out;
  }
  return out;
}

/** 건물 안 탁자 자리 전부. 가구 배치와 같은 로컬 좌표를 쓴다. */
export function indoorSeats(b: IndoorBuilding): IndoorSeat[] {
  const facility = b.facility || "";
  if (!(SEATED_FACILITIES as readonly string[]).includes(facility)) return [];
  const tables = diningTableSpots(b.w, b.d, facility);
  const seats: IndoorSeat[] = [];
  for (const [tx, tz] of tables) {
    const table = toWorld(b, tx, tz);
    for (const side of [-0.95, 0.95]) {
      const seat = toWorld(b, tx + side, tz);
      seats.push({ ...seat, y: b.baseY ?? 0, yaw: yawToward(seat, table),
        tableX: table.x, tableZ: table.z,
        buildingSign: b.sign ?? null, facility });
    }
  }
  return seats;
}

/** 건물 안 침상 자리 (없으면 null). 침상 옆에 서서 자는 자리다. */
export function indoorBed(b: IndoorBuilding): IndoorBed | null {
  const facility = b.facility || "";
  if (!(BED_FACILITIES as readonly string[]).includes(facility)) return null;
  const lx = facility === "house" ? -b.w / 2 + 1.0 : b.w / 2 - 1.0;
  const lz = -b.d / 2 + 1.6;
  const bed = toWorld(b, lx, lz);
  const beside = toWorld(b, lx + (lx < 0 ? 1.1 : -1.1), lz);
  return { ...beside, y: b.baseY ?? 0, yaw: yawToward(beside, bed),
    bedX: bed.x, bedZ: bed.z, buildingSign: b.sign ?? null, facility };
}

export interface IndoorSpotHit<T> { spot: T; dist: number; building: IndoorBuilding }

/** 실내 자리와 발끝 높이(feetY)가 같은 층인지. feetY가 null이면 층을 가리지 않는다. */
function sameFloor(spotY: number, feetY: number | null | undefined): boolean {
  if (feetY === null || feetY === undefined) return true;
  return Math.abs(spotY + INDOOR_FLOOR_LIFT - feetY) <= FLOOR_MATCH_TOL;
}
/** 플레이어·NPC 위치에서 가장 가까운 실내 자리 (반경 안·같은 층일 때만).
 *  feetY를 주면 지면 아래(테라스 위 건물 아래)의 자리는 잡히지 않는다. */
export function nearestIndoorSeat(buildings: IndoorBuilding[],
    x: number, z: number, radius = 1.8, feetY: number | null = null): IndoorSpotHit<IndoorSeat> | null {
  let best: IndoorSpotHit<IndoorSeat> | null = null;
  for (const b of buildings) for (const spot of indoorSeats(b)) {
    if (!sameFloor(spot.y, feetY)) continue;
    const dist = Math.hypot(spot.x - x, spot.z - z);
    if (dist <= radius && (!best || dist < best.dist))
      best = { spot, dist, building: b };
  }
  return best;
}
export function nearestIndoorBed(buildings: IndoorBuilding[],
    x: number, z: number, radius = 1.8, feetY: number | null = null): IndoorSpotHit<IndoorBed> | null {
  let best: IndoorSpotHit<IndoorBed> | null = null;
  for (const b of buildings) {
    const spot = indoorBed(b);
    if (!spot) continue;
    if (!sameFloor(spot.y, feetY)) continue;
    const dist = Math.hypot(spot.x - x, spot.z - z);
    if (dist <= radius && (!best || dist < best.dist))
      best = { spot, dist, building: b };
  }
  return best;
}

/**
 * 주루·객잔 손님 자리 배정: 일과 활동이 여가/밤놀이/여행객 휴식인 NPC를
 * 건물 안 탁자 자리에 앉힌다. 같은 자리에 몰리지 않게 NPC id 해시로
 * 자리를 고르고, 시설 우선순위는 활동별로 다르다 (밤놀이는 기루·주루,
 * 여가는 주루·객잔·다루, 여행객 휴식은 객잔).
 */
export function guestSeatFacilities(activity: string): string[] {
  switch (activity) {
    case "nightlife": return ["gisaeng", "restaurant", "inn"];
    case "leisure": return ["restaurant", "inn", "tea", "gisaeng"];
    case "rest": return ["inn", "restaurant"];
    default: return [];
  }
}
const hashOf = (str: string) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function guestSeatFor(buildings: IndoorBuilding[], npcId: string,
    activity: string, homeX: number, homeZ: number): IndoorSeat | null {
  for (const facility of guestSeatFacilities(activity)) {
    const seats = buildings.filter((b) => b.facility === facility)
      .flatMap((b) => indoorSeats(b));
    if (!seats.length) continue;
    // 일터에서 가까운 건물들의 자리 중 해시로 고른다 (도시 가로지르기 방지)
    seats.sort((a, b) =>
      ((a.x - homeX) ** 2 + (a.z - homeZ) ** 2) -
      ((b.x - homeX) ** 2 + (b.z - homeZ) ** 2));
    const near = seats.slice(0, Math.max(4, Math.floor(seats.length / 3)));
    return near[hashOf(`${npcId}|guest|${activity}`) % near.length];
  }
  return null;
}

export interface SleepDecision {
  allowed: boolean;
  reason: string | null;
  plan: RestPlan;
}
/**
 * 침상 취침 판정. 객잔 침상은 빌린 객실이 있을 때만, 숙소(house) 침상은
 * 소속원 숙소일 때만 잔다. 남의 침상에서 함부로 자지 않는다.
 * 시간 규칙은 길가 객잔 숙박과 동일 (오후 4시 접수, 아침 7시 기상).
 */
export function sleepDecision(gameMin: number, opts: {
  facility: string; roomActive?: boolean; memberLodging?: boolean;
}): SleepDecision {
  const plan = lodgingPlan(gameMin);
  if (opts.facility === "house" && !opts.memberLodging)
    return { allowed: false, plan,
      reason: "남의 숙소 침상이다. 소속원 숙소나 객잔 객실에서 자자." };
  if (opts.facility !== "house" && !opts.roomActive)
    return { allowed: false, plan,
      reason: "객실을 먼저 빌려야 침상에서 잘 수 있다. 주인·점소이에게 객실을 청하자." };
  if (!plan.ok) return { allowed: false, plan, reason: plan.reason ?? null };
  return { allowed: true, plan, reason: null };
}
