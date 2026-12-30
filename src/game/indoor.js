// indoor.js — 거점 실내 활동: 객잔·주루 탁자 앉아 식사, 침상 취침,
// 주루 손님 자리 (규칙은 코어 src/core/indoor.ts 미러, docs/indoor.md).
// 자리는 열린 건물(openBuildings)의 가구 배치에서 파생하므로 그래픽
// 파일(scene/textures/characters)을 건드리지 않는다.
import { M, S, checkTitleChange, effMaxHp } from "./state.js?v=202612310730";
import { toast } from "./ui.js?v=202612310730";
import { advanceGameTime, locationById } from "./map.js?v=202612310730";
import { fmtClock } from "./rules.js?v=202612310730";
import { innRoomActive } from "./meditation.js?v=202612310730";
import { currentSectLife } from "./sect-access.js?v=202612310730";
import { deferredRevengeDue, lodgingPlan } from "./roadside-inn.js?v=202612310730";
import { playSfx } from "./audio.js?v=202612310730";

// ---------- 코어 미러 (src/core/indoor.ts와 같은 규칙) ----------
export const INDOOR_SEATED_MIN = 30;
export const INDOOR_PRICES = { meal: 15, wine: 12, tea: 8 };
export const SEATED_FACILITIES = ["inn", "restaurant", "tea", "gisaeng", "house"];
export const BED_FACILITIES = ["inn", "gisaeng", "house"];
/** 실내 마루 높이 = 건물 baseY + 0.24 (openBuilding 실내 마루) */
export const INDOOR_FLOOR_LIFT = 0.24;
/** 실내 자리와 서 있는 발끝 높이가 같은 층인지 허용 오차 (m) */
export const FLOOR_MATCH_TOL = 0.9;

function toWorld(b, lx, lz) {
  const rot = b.rotationY || 0;
  const cos = Math.round(Math.cos(rot)), sin = Math.round(Math.sin(rot));
  return { x: b.x + lx * cos + lz * sin, z: b.z - lx * sin + lz * cos };
}
const yawToward = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// 로컬 탁자 자리 (src/core/indoor.ts diningTableSpots 미러; hub-interiors.js와 같은 식)
export function diningTableSpots(w, d, facility) {
  if (facility === "house") {
    const spots = [[w / 4, 0.2]];
    if (w >= 20 && d >= 12) spots.push([-w / 4 - 0.2, 0.2]);
    return spots;
  }
  const aisle = 1.35;
  const bedSide = facility === "inn" || facility === "gisaeng";
  const cols = Math.max(1, Math.min(4, Math.floor((w / 2 - aisle - 1.15) / 3.4)));
  const rows = Math.max(1, Math.min(4, Math.floor((d - 3.2) / 3.6)));
  const xa = aisle + 1.15, xb = w / 2 - 1.15;
  const za = -d / 2 + 3.0, zb = d / 2 - 1.8;
  const xs = [];
  for (let k = 0; k < cols; k++) xs.push(cols === 1 ? (xa + xb) / 2 : xa + (k + 0.5) * (xb - xa) / cols);
  const zs = [];
  for (let r = 0; r < rows; r++) zs.push(rows === 1 ? (za + zb) / 2 : za + r * (zb - za) / (rows - 1));
  const spots = [];
  for (const z of zs) for (const x of xs) {
    spots.push([-x, z]);
    if (!(bedSide && w < 14)) spots.push([x, z]);
  }
  if (bedSide && rows > 1) {
    const idx = spots.findIndex(([x, z]) => x > 0 && z === zs[0] && x === xs[xs.length - 1]);
    if (idx >= 0 && spots.length > 1) spots.splice(idx, 1);
  }
  return spots;
}
export function bedSpots(w, d, facility) {
  const out = [];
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
export function indoorSeats(b) {
  const facility = b.facility || "";
  if (!SEATED_FACILITIES.includes(facility)) return [];
  const tables = diningTableSpots(b.w, b.d, facility);
  const seats = [];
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
export function indoorBed(b) {
  const facility = b.facility || "";
  if (!BED_FACILITIES.includes(facility)) return null;
  const lx = facility === "house" ? -b.w / 2 + 1.0 : b.w / 2 - 1.0;
  const lz = -b.d / 2 + 1.6;
  const bed = toWorld(b, lx, lz);
  const beside = toWorld(b, lx + (lx < 0 ? 1.1 : -1.1), lz);
  return { ...beside, y: b.baseY ?? 0, yaw: yawToward(beside, bed),
    bedX: bed.x, bedZ: bed.z, buildingSign: b.sign ?? null, facility };
}
/** 실내 자리와 발끝 높이(feetY)가 같은 층인지. feetY가 null이면 층을 가리지 않는다. */
function sameFloor(spotY, feetY) {
  if (feetY === null || feetY === undefined) return true;
  return Math.abs(spotY + INDOOR_FLOOR_LIFT - feetY) <= FLOOR_MATCH_TOL;
}
/** 위치에서 가장 가까운 실내 자리 (반경 안·같은 층일 때만).
 *  feetY를 주면 지면 아래(테라스 위 건물 아래)의 자리는 잡히지 않는다. */
export function nearestIndoorSeat(buildings, x, z, radius = 1.8, feetY = null) {
  let best = null;
  for (const b of buildings) for (const spot of indoorSeats(b)) {
    if (!sameFloor(spot.y, feetY)) continue;
    const dist = Math.hypot(spot.x - x, spot.z - z);
    if (dist <= radius && (!best || dist < best.dist))
      best = { spot, dist, building: b };
  }
  return best;
}
export function nearestIndoorBed(buildings, x, z, radius = 1.8, feetY = null) {
  let best = null;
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
export function guestSeatFacilities(activity) {
  switch (activity) {
    case "nightlife": return ["gisaeng", "restaurant", "inn"];
    case "leisure": return ["restaurant", "inn", "tea", "gisaeng"];
    case "rest": return ["inn", "restaurant"];
    default: return [];
  }
}
const hashOf = (str) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function guestSeatFor(buildings, npcId, activity, homeX, homeZ) {
  for (const facility of guestSeatFacilities(activity)) {
    const seats = buildings.filter((b) => b.facility === facility)
      .flatMap((b) => indoorSeats(b));
    if (!seats.length) continue;
    seats.sort((a, b) =>
      ((a.x - homeX) ** 2 + (a.z - homeZ) ** 2) -
      ((b.x - homeX) ** 2 + (b.z - homeZ) ** 2));
    const near = seats.slice(0, Math.max(4, Math.floor(seats.length / 3)));
    return near[hashOf(`${npcId}|guest|${activity}`) % near.length];
  }
  return null;
}
export function sleepDecision(gameMin, opts) {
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

// ---------- 플레이어 실내 상호작용 ----------
function staffOnDuty(building) {
  // 건물 안/근처 근무 중인 주인·점소이가 있어야 주문을 받는다.
  // 테라스 위 전각은 같은 층(발끝 높이 차 ≤ 2.5m)의 직원만 인정한다.
  return S.npcs.some((n) => n.active && !n.dead && !n.downed &&
    ["innkeeper", "waiter", "restaurant_host", "tea_host", "gisaeng"]
      .includes(n.job) &&
    Math.abs(n.pos.y - (building.baseY || 0)) < 2.5 &&
    Math.hypot(n.pos.x - building.x, n.pos.z - building.z) <
      Math.max(building.w, building.d));
}
function sitAt(spot) {
  const p = S.player;
  p.pos.set(spot.x, p.pos.y, spot.z);
  p.yaw = spot.yaw;
  p.meditating = false;
}
/** 탁자 자리에 앉아 식사/술/차. 시간 30분이 흐르고 효과가 붙는다. */
export function seatedIndoor(hit, kind = "meal") {
  const p = S.player, { spot, building } = hit;
  if (building.facility !== "house" && !staffOnDuty(building)) {
    toast(`${building.sign || "이 집"}: 지금은 주문받을 사람이 없다. 영업 시간에 오자.`, 3400);
    return false;
  }
  const cost = building.facility === "house" ? 0 : INDOOR_PRICES[kind];
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return false; }
  p.gold -= cost;
  if (cost > 0) playSfx("coin");
  sitAt(spot);
  advanceGameTime(INDOOR_SEATED_MIN);
  const where = building.sign || "탁자 자리";
  if (kind === "meal") {
    p.satietyUntil = S.gameMin + 6 * 60;
    p.hp = Math.min(effMaxHp(), p.hp + 40);
    toast(`🍚 ${where} 자리에 앉아 뜨끈한 우육면을 먹었다. 체력 +40, 포만감 6시간 (${INDOOR_SEATED_MIN}분)`, 3600);
  } else if (kind === "wine") {
    p.drunkUntil = S.gameMin + 3 * 60;
    p.energy = Math.min(p.maxEnergy || 100, p.energy + 30);
    p.hp = Math.min(effMaxHp(), p.hp + 15);
    toast(`🍶 ${where} 자리에 앉아 술 한 잔. 경공 에너지 +30, 취기 3시간`, 3400);
  } else {
    p.energy = Math.min(p.maxEnergy || 100, p.energy + 15);
    p.hp = Math.min(effMaxHp(), p.hp + 10);
    toast(`🍵 ${where} 자리에 앉아 차 한 잔. 머리가 맑아진다 (에너지 +15)`, 3400);
  }
  return true;
}
/** 앉아서 손님 소문 듣기 (하루 1회). 곁 손님 대사가 있으면 그걸 듣는다. */
export function seatedRumor(hit) {
  const day = Math.floor(S.gameMin / 1440);
  if (S.indoorRumorDay === day) {
    toast("오늘 들을 소문은 다 들었다. 내일 또 앉아 보자.", 3200);
    return false;
  }
  S.indoorRumorDay = day;
  sitAt(hit.spot);
  advanceGameTime(15);
  const guest = S.npcs.find((n) => n.active && !n.dead && !n.downed &&
    n.scheduleActivity && ["leisure", "nightlife", "rest"].includes(n.scheduleActivity) &&
    Math.hypot(n.pos.x - hit.spot.x, n.pos.z - hit.spot.z) < 6);
  toast(guest
    ? `🗞 곁자리 ${guest.name}: “${guest.line || "강호 소식은 술잔 자리에서 다 나오오."}”`
    : "🗞 손님들 이야기가 오간다. 강호는 오늘도 소란하다.", 5200);
  return true;
}
/** 침상 취침: 아침 7시 기상, 체력·내공 가득, 복수 도래는 기상 후로. */
export function sleepIndoor(hit) {
  const p = S.player, { spot, building } = hit;
  if (S.duel) { toast("비무 중에는 잘 수 없다."); return false; }
  const hostile = S.npcs.some((n) => n.active && !n.dead && !n.downed &&
    (n.hostileT || 0) > 0 &&
    Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) < 20);
  if (hostile) { toast("밖이 소란하다. 싸움이 가라앉은 뒤에 자자.", 3600); return false; }
  const life = currentSectLife(locationById(S.locationId));
  const decision = sleepDecision(S.gameMin, {
    facility: building.facility,
    roomActive: innRoomActive(S.innRoom, S.locationId, S.gameMin),
    memberLodging: !!life?.life?.actions?.sectLodging && life.tier !== "public",
  });
  if (!decision.allowed) { toast(`🛏 ${decision.reason}`, 4200); return false; }
  p.pos.set(spot.x, p.pos.y, spot.z);
  p.yaw = spot.yaw;
  p.meditating = false;
  S.horse.mounted = false;
  advanceGameTime(decision.plan.durationMin);
  let deferred = false;
  if (S.revenge && S.revenge.state === "coming") {
    const due = deferredRevengeDue(S.revenge.dueGameMin, decision.plan.wakeGameMin);
    if (due !== null) {
      S.revenge.dueGameMin = due;
      S.revenge.warnGameMin = Math.min(S.revenge.warnGameMin, due - 60);
      deferred = true;
    }
  }
  p.hp = effMaxHp();
  p.energy = p.maxEnergy || 100;
  p.injuryT = 0;
  p.drunkUntil = 0;
  p.satietyUntil = Math.max(p.satietyUntil, S.gameMin + 3 * 60);
  toast(`🛏 ${building.sign || "침상"}에서 밤을 보냈다. ${fmtClock(S.gameMin)} 기상, 체력·내공 가득, 내상 해소` +
    (deferred ? " (복수자는 들어오지 못하고 물러났다…)" : ""), 5200);
  checkTitleChange();
  return true;
}

/**
 * 상호작용 지점에서의 실내 메뉴. 탁자/침상 가까이(1.8m)면 메뉴를 열고
 * true. NPC 대화보다 자리 상호작용을 우선하되, 반경이 좁아 대화와
 * 겹치지 않는다.
 */
export function tryIndoorInteract(showMenu) {
  if (S.wilderness || S.player.downed || S.horse.mounted) return false;
  const p = S.player;
  const buildings = S.openBuildings || [];
  // 발끝 높이(p.pos.y)로 같은 층의 자리만 찾는다 — 테라스 위 전각(baseY > 0)도 들어가 앉을 수 있고,
  // 지면에서 테라스 위 전각의 자리가 잡히지 않는다.
  const bed = nearestIndoorBed(buildings, p.pos.x, p.pos.z, 1.8, p.pos.y);
  const seat = nearestIndoorSeat(buildings, p.pos.x, p.pos.z, 1.8, p.pos.y);
  if (bed && (!seat || bed.dist <= seat.dist)) {
    showMenu(`${bed.building.sign || "침실"} 침상 — 자고 일어나겠소?`, [
      { label: "🛏 침상에서 잔다 (아침 7시 기상·체력 가득)",
        fn: () => sleepIndoor(bed) },
    ]);
    return true;
  }
  if (!seat) return false;
  const b = seat.building;
  const opts = [];
  if (b.facility === "tea")
    opts.push({ label: `🍵 이 자리에 앉아 차 주문 (${INDOOR_PRICES.tea}냥)`,
      fn: () => seatedIndoor(seat, "tea") });
  else {
    opts.push({ label: `🍚 이 자리에 앉아 식사 주문 (${b.facility === "house" ? "무료" : INDOOR_PRICES.meal + "냥"})`,
      fn: () => seatedIndoor(seat, "meal") });
    if (b.facility !== "house")
      opts.push({ label: `🍶 이 자리에 앉아 술 주문 (${INDOOR_PRICES.wine}냥)`,
        fn: () => seatedIndoor(seat, "wine") });
  }
  opts.push({ label: "🗞 앉아서 손님 소문 듣기", fn: () => seatedRumor(seat) });
  showMenu(`${b.sign || "탁자 자리"} 탁자 자리 — 앉아서 쉬어 가겠소?`, opts);
  return true;
}
