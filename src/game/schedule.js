// schedule.js — NPC 시간대 일과 (docs/npc-schedule.md)
// 규칙(프로필·구간·영업 시간)은 코어 src/core/schedule.ts 미러다.
// 여기서는 레이아웃 데이터(구역·길)로 활동별 앵커 좌표를 산출하고,
// 거점 로드 시 현재 시간대 위치에 NPC를 배치한다. 이후 이동은 sim.js가
// 앵커를 향해 실제로 걸어가는 방식으로 처리한다 (사라지지 않는다).
import { S } from "./state.js";
import { clockOf, inferNpcJob } from "./rules.js";
import { groundHeight } from "./physics.js";
import { clearNpcSpawnSpot } from "./npc-grounding.js";
import { currentWeatherEffects, shelterActivity } from "./weather.js";
import { guestSeatFor } from "./indoor.js";
import { safeNpcSpot } from "./wall-clearance.js";
import { layoutRoadSegments } from "./road-grounding.js";

// ---------- 코어 미러 (src/core/schedule.ts와 같은 규칙) ----------
export const SCHEDULE_SEGMENTS = {
  shopkeeper: [[0, "home"], [7, "work"], [19, "leisure"], [21, "home"]],
  shopkeeper_night: [[0, "home"], [7, "work"], [19, "nightlife"], [22, "home"]],
  smith: [[0, "home"], [7, "work"], [18, "leisure"], [20, "home"]],
  pharmacist: [[0, "home"], [6, "work"], [19, "leisure"], [21, "home"]],
  innkeeper: [[0, "rest"], [6, "work"], [23, "rest"]],
  waiter: [[0, "rest"], [6, "work"], [23, "rest"]],
  restaurant: [[0, "home"], [7, "leisure"], [10, "work"], [22, "home"]],
  tea: [[0, "home"], [8, "work"], [21, "home"]],
  gisaeng: [[0, "work"], [2, "home"], [17, "work"]],
  gambling: [[0, "work"], [2, "home"], [12, "work"]],
  informant: [[0, "work"], [2, "home"], [17, "work"]],
  officer: [[0, "home"], [7, "work"], [18, "patrol"], [22, "home"]],
  official: [[0, "home"], [7, "work"], [18, "leisure"], [21, "home"]],
  clerk: [[0, "home"], [7, "work"], [17, "leisure"], [19, "home"]],
  patrol: [[0, "patrol"]],
  guard: [[0, "patrol"]],
  escort: [[0, "home"], [7, "work"], [18, "leisure"], [22, "home"]],
  porter: [[0, "home"], [6, "work"], [18, "leisure"], [21, "home"]],
  boatman: [[0, "home"], [6, "work"], [18, "leisure"], [21, "home"]],
  resident: [[0, "home"], [7, "leisure"], [19, "home"]],
  resident_night: [[0, "home"], [7, "leisure"], [17, "nightlife"], [23, "home"]],
  traveler: [[0, "rest"], [7, "work"], [17, "leisure"], [22, "rest"]],
  beggar: [[0, "home"], [6, "work"], [19, "leisure"], [22, "home"]],
  sapa: [[0, "nightlife"], [2, "home"], [10, "work"], [17, "nightlife"]],
  martial: [[0, "rest"], [6, "work"], [18, "leisure"], [22, "rest"]],
  wanted: [[0, "nightlife"], [3, "home"], [12, "home"], [19, "nightlife"]],
  station: [[0, "rest"], [6, "work"], [22, "rest"]],
  shrine: [[0, "rest"], [6, "work"], [18, "leisure"], [20, "rest"]],
};
export function scheduleProfileFor(npc) {
  if (npc.role === "bandit" || npc.role === "revenge") return null;
  if (npc.role === "hero") return "patrol";
  switch (npc.job) {
    case "merchant":
      return npc.id && hashOf(npc.id) % 3 === 0 ? "shopkeeper_night" : "shopkeeper";
    case "smith": return "smith";
    case "pharmacist": return "pharmacist";
    case "innkeeper": return "innkeeper";
    case "waiter": return "waiter";
    case "restaurant_host": return "restaurant";
    case "tea_host": return "tea";
    case "gisaeng": return "gisaeng";
    case "gambling_host": return "gambling";
    case "informant": return "informant";
    case "officer": return "officer";
    case "ally_master": case "bureau_chief": return "official";
    case "clerk": return "clerk";
    case "patrol": return "patrol";
    case "escort": return "escort";
    case "porter": return "porter";
    case "boatman": return "boatman";
    case "resident":
      return npc.id && hashOf(npc.id) % 4 === 0 ? "resident_night" : "resident";
    case "traveler": return "traveler";
    case "beggar": return "beggar";
    case "sapa": case "chief": return "sapa";
    case "wanted": return "wanted";
    case "station_keeper": return "station";
    case "shrine_keeper": return "shrine";
    case "guard": return "guard";
    case "martial": return "martial";
    default: break;
  }
  if (npc.role === "martial") return "martial";
  if (npc.role === "sapa") return "sapa";
  if (npc.role === "beggar") return "beggar";
  return "resident";
}
export function scheduleAt(npc, gameMin) {
  const profile = scheduleProfileFor(npc);
  if (!profile) return null;
  const clock = clockOf(gameMin);
  let activity = SCHEDULE_SEGMENTS[profile][0][1];
  for (const [fromHour, act] of SCHEDULE_SEGMENTS[profile])
    if (clock.hour >= fromHour) activity = act;
  return {
    profile, phase: clock.phase, hour: clock.hour, activity,
    onDuty: activity === "work" || activity === "patrol",
    available: activity !== "home" && activity !== "rest",
  };
}
export function questGiverAvailable(npc, gameMin) {
  const s = scheduleAt(npc, gameMin);
  return s ? s.available : true;
}
export const SHOP_HOURS = {
  general: [7, 19], pharmacy: [6, 19], smithy: [7, 18], inn: [6, 23],
  pawn: [8, 19], cloth: [7, 19], book: [7, 19], blackmarket: [17, 2],
};
export function shopOpenAt(shop, gameMin) {
  const [open, close] = SHOP_HOURS[shop];
  const hour = clockOf(gameMin).hour;
  return open <= close ? hour >= open && hour < close
    : hour >= open || hour < close;
}
export function shopHoursLabel(shop) {
  const [open, close] = SHOP_HOURS[shop];
  return `${open}시~${close}시`;
}
export function canTradeAt(npc, shop, gameMin) {
  if (!shopOpenAt(shop, gameMin)) return false;
  const s = scheduleAt(npc, gameMin);
  return s ? s.onDuty : true;
}
export function scheduleLine(npc, gameMin) {
  const s = scheduleAt(npc, gameMin);
  if (!s || s.onDuty) return null;
  switch (s.activity) {
    case "home":
      if (s.profile === "gisaeng" || s.profile === "informant" || s.profile === "gambling")
        return "낮에는 쉬는 시간이오. 해가 지면 홍등가로 오시오.";
      if (s.profile === "clerk" || s.profile === "official" || s.profile === "officer")
        return "관아 일은 끝났소. 볼일은 내일 아침에 오시오.";
      return s.phase === "밤" || s.phase === "새벽"
        ? "밤늦었소. 가게 문은 닫았으니 내일 아침에 오시오."
        : "지금은 집에서 쉬는 중이오. 가게는 아침에 여오.";
    case "rest":
      return s.profile === "traveler"
        ? "객잔에서 쉬는 중이오. 길 이야기는 내일 합시다."
        : "밤늦었소. 쉬는 중이니 급한 일이 아니면 내일 오시오.";
    case "leisure":
      return s.phase === "황혼" || s.phase === "밤"
        ? "하루 일을 마치고 한잔하는 중이오. 볼일은 내일 합시다."
        : "장 보러 나온 참이오. 가게 일은 낮에 합시다.";
    case "nightlife":
      return "밤의 홍등가는 우리 세상이오. 볼일 있으면 말하시오.";
    default:
      return null;
  }
}
export function validateSchedules() {
  const errors = [];
  for (const [profile, segments] of Object.entries(SCHEDULE_SEGMENTS)) {
    if (!segments.length || segments[0][0] !== 0)
      errors.push(`${profile}: 구간이 0시부터 시작하지 않는다`);
    for (let i = 1; i < segments.length; i++)
      if (segments[i][0] <= segments[i - 1][0] || segments[i][0] >= 24)
        errors.push(`${profile}: 구간 시각 이상 ${segments[i][0]}`);
  }
  for (const [shop, [open, close]] of Object.entries(SHOP_HOURS))
    if (open === close || open < 0 || open > 23 || close < 0 || close > 23)
      errors.push(`${shop}: 영업 시간 이상 ${open}~${close}`);
  return errors;
}

// ---------- 게임 상태 연동 ----------
const hashOf = (str) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
/** NPC 정보 정규화 (직업 추정 포함). 코어 판정 입력과 같은 모양. */
export const npcScheduleInfo = (n) => ({
  id: n.id, name: n.name, job: n.job || inferNpcJob(n.name, n.role),
  role: n.role, zoneKind: n.schedule?.zoneKind ?? null,
});
export const npcScheduleState = (n, gameMin = S.gameMin) =>
  scheduleAt(npcScheduleInfo(n), gameMin);
export const npcOnDuty = (n, gameMin = S.gameMin) => {
  const s = npcScheduleState(n, gameMin);
  return s ? s.onDuty : true;
};
export const npcAvailable = (n, gameMin = S.gameMin) => {
  const s = npcScheduleState(n, gameMin);
  return s ? s.available : true;
};
export const npcScheduleDialogue = (n, gameMin = S.gameMin) =>
  scheduleLine(npcScheduleInfo(n), gameMin);

/** 활동별 배회 반경. 실내 근무(0.6 등)는 원래 값을 지킨다. */
export function scheduleWanderRadius(n, activity) {
  // 주루·객잔 손님 자리 앵커면 탁자 곁에 머문다 (indoor.js)
  if (n.schedule?.anchors?.[activity]?.seat) return 0.3;
  switch (activity) {
    case "work": return n.wanderRadius ?? 2;
    case "home": return 2.2;
    case "leisure": case "nightlife": return 4.2;
    case "rest": return 0.8;
    case "patrol": return n.wanderRadius ?? 2.5;
    default: return 2;
  }
}

// 구역 안 길 위 지점 후보: 길 사각형과 구역의 교집합 중심선을 7m 간격으로 찍는다.
function roadPointsInZone(layout, zone) {
  const pts = [];
  // 운하에서 끊긴 길 조각만 후보로 삼는다 — 물 위 앵커 방지.
  for (const road of layoutRoadSegments(layout)) {
    const minX = Math.max(zone.minX, road.x - road.w / 2);
    const maxX = Math.min(zone.maxX, road.x + road.w / 2);
    const minZ = Math.max(zone.minZ, road.z - road.d / 2);
    const maxZ = Math.min(zone.maxZ, road.z + road.d / 2);
    if (minX > maxX || minZ > maxZ) continue;
    if (maxX - minX >= maxZ - minZ) {
      const z = (minZ + maxZ) / 2;
      for (let x = minX + 2; x <= maxX - 1; x += 7) pts.push({ x, z });
      if (!pts.length || pts[pts.length - 1].x < maxX - 3)
        pts.push({ x: (minX + maxX) / 2, z });
    } else {
      const x = (minX + maxX) / 2;
      for (let z = minZ + 2; z <= maxZ - 1; z += 7) pts.push({ x, z });
    }
  }
  return pts;
}
/**
 * 구역 종류별 앵커: spawn에서 가까운 후보들 중 NPC id 해시로 고른다.
 * 가까운 쪽을 고르는 이유는 통근이 도시를 가로지르지 않게 하기 위해서고,
 * 해시 분산으로 한 지점에 몰리지 않게 한다. 결정적이라 세이브 없이도
 * 같은 NPC는 항상 같은 집/단골 자리를 갖는다.
 */
function anchorForZoneKinds(layout, kinds, npc, salt) {
  if (!layout?.zones?.length) return null;
  for (const kind of kinds) {
    const pts = [];
    for (const zone of layout.zones)
      if (zone.kind === kind) pts.push(...roadPointsInZone(layout, zone));
    if (!pts.length) continue;
    const sx = npc.home.x, sz = npc.home.z;
    pts.sort((a, b) =>
      ((a.x - sx) ** 2 + (a.z - sz) ** 2) - ((b.x - sx) ** 2 + (b.z - sz) ** 2));
    const near = pts.slice(0, Math.max(8, Math.floor(pts.length / 4)));
    const p = near[hashOf(`${npc.id}|${salt}`) % near.length];
    const off = (hashOf(`${npc.id}|${salt}|off`) % 100) / 100 - 0.5;
    return { x: p.x + off * 2.4, z: p.z + off * 1.8, y: 0, zoneKind: kind };
  }
  return null;
}
function roadAnchor(layout, npc, salt) {
  // 구역 없는 레이아웃(객잔 마을 등): 길 위 지점을 해시로 고른다.
  if (!layout?.roads?.length) return null;
  const pts = [];
  for (const road of layoutRoadSegments(layout)) {
    if (road.w >= road.d) {
      for (let x = road.x - road.w / 2 + 2; x <= road.x + road.w / 2 - 1; x += 5)
        pts.push({ x, z: road.z });
    } else {
      for (let z = road.z - road.d / 2 + 2; z <= road.z + road.d / 2 - 1; z += 5)
        pts.push({ x: road.x, z });
    }
  }
  if (!pts.length) return null;
  const p = pts[hashOf(`${npc.id}|${salt}`) % pts.length];
  return { x: p.x, z: p.z, y: 0, zoneKind: null };
}

function anchorsFor(npc, layout, profile, zoneKind) {
  const work = { x: npc.home.x, z: npc.home.z, y: npc.home.y, zoneKind };
  // 기녀·정보상·도박장 주인은 주거 골목에서 자고 밤에 홍등가로 출근한다.
  // 개방 거지·수배범·사파는 홍등가 자체가 거처다.
  const alleyHome = zoneKind === "alley" &&
    ["beggar", "wanted", "sapa"].includes(profile);
  // 문파 거점: 산 아래 마을(sect_village)이 주민의 집·장터이고, 산문 안
  // 제자·근무자는 숙소/일터에서 쉰다 (밤에 산 아래로 통근하지 않는다).
  const sectResident = zoneKind === "sect_outer" || zoneKind === "sect_core";
  const home = sectResident ? work : anchorForZoneKinds(layout,
      alleyHome ? ["alley", "residential", "sect_village"]
        : ["residential", "sect_village", "alley"], npc, "home")
    || roadAnchor(layout, npc, "home") || work;
  // 실내 손님 자리: 여가/밤놀이/여행객 휴식은 주루·객잔 탁자에 앉는다.
  // 건물은 레이아웃 열린 건물(sign 있는 hall)에서 파생한다 (indoor.js).
  const buildings = (layout?.elements || [])
    .filter((e) => e.kind === "hall" && e.sign)
    .map((e) => ({ sign: e.sign, facility: e.facility, x: e.x, z: e.z,
      w: e.w, d: e.d, rotationY: e.rotationY || 0, baseY: e.baseY || 0 }));
  const guestAnchor = (activity) => {
    if (sectResident) return null;
    const seat = guestSeatFor(buildings, npc.id, activity, npc.home.x, npc.home.z);
    // 테라스 위 전각(baseY > 0)의 손님 자리는 그 층 높이(seat.y)를 그대로 쓴다 — y: 0 으로 두면
    // 건물 바닥 아래(지면)에 NPC가 서게 된다.
    return seat ? { x: seat.x, z: seat.z, y: seat.y ?? 0, zoneKind: null, seat } : null;
  };
  const leisure = sectResident ? work
    : guestAnchor("leisure")
    || anchorForZoneKinds(layout, ["border", "market", "gate", "sect_village"], npc, "leisure")
    || roadAnchor(layout, npc, "leisure") || work;
  // 문파 거점에는 홍등가가 없다: 밤 활동 앵커를 아무 길(핵심 구역 길 포함)에서
  // 뽑으면 마을 주민이 밤에 본전 앞에 나타난다. 여가 앵커(마을)로 대신한다.
  const sectHub = (layout?.zones || []).some((z) => z.kind?.startsWith("sect_"));
  const nightlife = guestAnchor("nightlife")
    || anchorForZoneKinds(layout, ["alley"], npc, "nightlife")
    || (sectHub ? leisure : roadAnchor(layout, npc, "nightlife")) || leisure;
  const anchors = {
    work, home, leisure, nightlife,
    // 여행객은 객잔 탁자 자리에서, 객잔 직원·무인·역참지기는 일터에서 쉰다
    rest: profile === "traveler" ? (guestAnchor("rest") || leisure) : work,
    // 관졸 두목의 초저녁 순찰은 시전 거리, 순찰 관졸은 route 동선이 따로 있다
    patrol: profile === "officer" ? leisure : work,
  };
  // 앵커가 건물 벽 띠 안이면 정리: 실내(탁자 자리 등)는 벽 안쪽 1m 상자로, 야외는 외벽 1m 밖으로
  // (2026-12-29 [#732] NPC 벽 뚫림 방지 — 게스트 자리 석석이 벽 안쪽 1m 미만인 곳이 있다)
  for (const key of Object.keys(anchors)) {
    const a = anchors[key];
    if (!a) continue;
    const spot = safeNpcSpot(S.openBuildings || [], S.closedHalls || [], a.x, a.z, a.y ?? 0);
    a.x = spot.x; a.z = spot.z;
  }
  return anchors;
}

/** 현재 시간대 활동 위치에 NPC를 놓는다 (거점 로드 시 초기 배치). */
export function placeNpcAtSchedule(npc, gameMin = S.gameMin) {
  if (!npc.schedule || npc.dead || !npc.active) return;
  const s = npcScheduleState(npc, gameMin);
  if (!s) return;
  // 궂은 날 거점에 들어서면 여가 NPC는 이미 집/처마 밑에 있다 (docs/weather.md)
  const activity = shelterActivity(s.activity, s.profile, currentWeatherEffects());
  npc.scheduleActivity = activity;
  npc.weatherShelter = activity !== s.activity;
  if (activity === "work" || activity === "patrol") return; // 원래 자리/동선 시작점
  const anchor = npc.schedule.anchors[activity];
  if (!anchor) return;
  const wr = scheduleWanderRadius(npc, activity) * 0.55;
  const a = (hashOf(`${npc.id}|place`) % 628) / 100;
  const r = wr * ((hashOf(`${npc.id}|placeR`) % 100) / 100);
  npc.pos.set(anchor.x + Math.cos(a) * r, anchor.y ?? 0, anchor.z + Math.sin(a) * r);
  // 배치 좌표가 벽 띠에 들어가지 않게: 실내면 벽 안쪽 1m 상자로, 실외면 외벽 1m 밖으로 ([#732])
  const spot = safeNpcSpot(S.openBuildings || [], S.closedHalls || [], npc.pos.x, npc.pos.z, anchor.y ?? 0);
  npc.pos.x = spot.x; npc.pos.z = spot.z;
  npc.pos.y = groundHeight(npc.pos.x, npc.pos.z, (anchor.y ?? 0) + 0.55);
  // 앵커 옆 배회 오프셋 자리가 가구·소품·성문 누각 등 충돌체 속이면 같은 층·같은 건물 안 빈 자리로 비킨다.
  const clear = clearNpcSpawnSpot(npc.pos.x, npc.pos.z, npc.pos.y, { openBuildings: S.openBuildings || [], salt: `${npc.id}|place` });
  if (clear) { npc.pos.x = clear.x; npc.pos.y = clear.y; npc.pos.z = clear.z; }
  npc.mesh.group.position.copy(npc.pos);
  npc.path = null; npc.target = null; npc.wanderT = 0;
}

/**
 * 레이아웃 거점 NPC 전원에게 일과를 부여한다. layout이 null이면
 * 템플릿 거점용 간이 앵커(중심 쪽 이동)를 쓴다.
 */
export function assignSchedules(npcs, layout) {
  const zoneKindOf = {};
  for (const z of layout?.zones || []) zoneKindOf[z.id] = z.kind;
  for (const npc of npcs) {
    // 거점 생활키트 NPC(약초승·차 장인·바둑 노인·좌판 주인·행상·순례객)는 하루 종일 마당을 지킨다.
    // 일정 앵커를 붙이면 낮에 다른 구역으로 끌려가므로, 일정 없이 제자리에서 wanderRadius 만큼만 배회한다.
    if (npc.courtyardRole) { npc.schedule = null; continue; }
    const info = {
      id: npc.id, name: npc.name,
      job: npc.job || inferNpcJob(npc.name, npc.role), role: npc.role,
      zoneKind: zoneKindOf[npc.zone] || null,
    };
    const profile = scheduleProfileFor(info);
    if (!profile) { npc.schedule = null; continue; }
    let anchors;
    if (layout) {
      anchors = anchorsFor(npc, layout, profile, info.zoneKind);
    } else {
      // 템플릿 거점: 높은 테라스 위 NPC는 자리를 지키고, 지면 NPC는
      // 밤/저녁에 거점 중심 쪽으로 자리를 옮긴다.
      const work = { x: npc.home.x, z: npc.home.z, y: npc.home.y, zoneKind: null };
      const toward = (f) => npc.home.y > 1 ? work
        : { x: npc.home.x * f, z: npc.home.z * f, y: npc.home.y, zoneKind: null };
      anchors = {
        work, home: toward(0.45), leisure: toward(0.7),
        nightlife: profile === "sapa" ? work : toward(0.6),
        rest: profile === "traveler" ? toward(0.7) : work,
        patrol: work,
      };
    }
    npc.schedule = { profile, zoneKind: info.zoneKind, anchors };
    placeNpcAtSchedule(npc);
  }
}

/** 구역 종류별 현재 인구 (하네스·검증용). 구역 밖은 "outside". */
export function schedulePopulationByZoneKind(npcs, layout) {
  const counts = {};
  for (const n of npcs) {
    if (!n.active || n.dead) continue;
    const zone = (layout?.zones || []).find((zn) =>
      n.pos.x >= zn.minX && n.pos.x <= zn.maxX &&
      n.pos.z >= zn.minZ && n.pos.z <= zn.maxZ);
    const kind = zone ? zone.kind : "outside";
    counts[kind] = (counts[kind] || 0) + 1;
  }
  return counts;
}
