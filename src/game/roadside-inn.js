// roadside-inn.js — 길가 객잔 확장 (docs/roadside-inn.md, spec-review 17번)
// 규칙(가격·숙박·의뢰·정보·건물 배율)은 코어 src/core/roadside-inn.ts 미러다.
// 여기서는 야외 청크가 세운 객잔 부지를 등록하고, 가까워지면 주인·점소이·길손
// NPC를 실제로 세우고(일과 연동), 멀어지면 시야 밖에서 치운다. 객잔은 앉아
// 식사하는 자리, 숙박/운기조식 방(습격 없는 밤), 정보 거래·길 소문·간단
// 의뢰가 모이는 거점으로 동작한다.
import { M, S, checkTitleChange, effMaxHp } from "./state.js";
import { makeNpc } from "./characters.js";
import { npcOnDuty, npcScheduleState } from "./schedule.js";
import { itemCount, removeItem } from "./economy.js";
import { applyMartialGain, martialState, npcPersistRecord } from "./martial.js";
import { addLedger } from "./systems.js";
import { clampStanding, clockOf, fmtClock } from "./rules.js";
import { GEOGRAPHY, hubGeo, hubLayoutOf, hubWorldPos, nearestHubs } from "./data.js";
import { buildRoadRumors, hubDirectionText, nearestHubDirections } from "./road-rumors.js";
import { GAME_KM_PER_METER, formatLi, kmToLi, travelTimePhrase, worldHubKm } from "./distance.js";
import { advanceGameTime } from "./map.js";
import { toast } from "./ui.js";
import { playSfx } from "./audio.js";
import { frontInfoLine } from "./frontline.js";

// ---------- 코어 미러 (src/core/roadside-inn.ts와 같은 규칙) ----------
export const ROADSIDE_INN_SIZE = { w: 11, d: 8, h: 3.8 };
export const ROADSIDE_SHRINE_SIZE = { w: 8.5, d: 6, h: 3.4 };
export const ROADSIDE_INN_SAFE_RADIUS = 14;
export const ROADSIDE_INN_SPAWN_RADIUS = 90;
export const ROADSIDE_INN_DROP_RADIUS = 130;
export const ROADSIDE_INN_PRICES = {
  meal: 15, wine: 12, info: 10, lodging: 25, meditationRoom: 20,
};
export const MEDITATION_ROOM_MIN = 120;
export const MEDITATION_ROOM_XP = 15;
export const SEATED_MEAL_MIN = 30;

export function roadsideSiteKind(roll, terrain, nearHub) {
  if (nearHub || terrain === "desert" || terrain === "snow") return null;
  if (roll < 0.03) return "inn";
  if (roll < 0.06) return "shrine";
  return null;
}

const hashOf = (str) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

export const roadsideInnId = (cx, cz) => `roadside_inn_${cx}_${cz}`;

const INN_NAMES = [
  "청풍객잔", "망월객잔", "송림객잔", "귀래객잔", "일엽객잔", "장풍객잔",
  "백운객잔", "노송객잔", "청류객잔", "안가객잔", "취월객잔", "행운객잔",
];
const OWNER_NAMES = [
  "객잔 주인 노대", "객잔 주인 왕씨", "객잔 주인 진씨", "객잔 주인 유씨",
  "객잔 주인 조씨", "객잔 주인 한씨",
];
const WAITER_NAMES = [
  "점소이 소칠", "점소이 아복", "점소이 삼돌", "점소이 소만",
];
const GUEST_NAMES = [
  "길손 무인", "길손 행상", "길손 서생", "길손 표사",
];

export function roadsideInnNames(siteId) {
  const h = hashOf(siteId);
  return {
    inn: INN_NAMES[h % INN_NAMES.length],
    owner: OWNER_NAMES[(h >>> 4) % OWNER_NAMES.length],
    waiter: WAITER_NAMES[(h >>> 8) % WAITER_NAMES.length],
    guest: GUEST_NAMES[(h >>> 12) % GUEST_NAMES.length],
  };
}

export const ROADSIDE_INN_SPOTS = {
  owner: { x: -2.4, z: -3.35 },
  waiter: { x: 1.8, z: 0.9 },
  guest: { x: 2.2, z: 0.4 },
  ownerRest: { x: -3.4, z: -2.6 },
  waiterRest: { x: 3.3, z: -1.4 },
  guestRest: { x: 2.2, z: 0.4 },
  bedside: { x: 3.35, z: -2.45 },
  meditation: { x: -3.6, z: -1.2 },
  seats: [
    { x: -2.2, z: 0.4, yaw: -Math.PI / 2 },
    { x: 4.1, z: 0.4, yaw: -Math.PI / 2 },
    { x: 0.95, z: 2.3, yaw: -Math.PI / 2 },
  ],
};

const DAY_MIN = 1440;
export const LODGING_CHECKIN = { fromHour: 16, toHour: 6 };
export const LODGING_WAKE_HOUR = 7;

export function lodgingPlan(gameMin) {
  const inDay = ((Math.floor(gameMin) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const hour = Math.floor(inDay / 60);
  const open = hour >= LODGING_CHECKIN.fromHour || hour < LODGING_CHECKIN.toHour;
  if (!open)
    return { ok: false, reason: "숙박은 오후 4시부터 받소. 낮에는 운기조식 방을 쓰시오.",
      wakeGameMin: gameMin, durationMin: 0 };
  const dayStart = Math.floor(gameMin) - inDay;
  let wake = dayStart + LODGING_WAKE_HOUR * 60;
  if (wake <= gameMin) wake += DAY_MIN;
  return { ok: true, wakeGameMin: wake, durationMin: wake - Math.floor(gameMin) };
}

export function meditationRoomPlan(gameMin) {
  return { ok: true, wakeGameMin: Math.floor(gameMin) + MEDITATION_ROOM_MIN,
    durationMin: MEDITATION_ROOM_MIN };
}

export function deferredRevengeDue(dueGameMin, wakeGameMin) {
  if (dueGameMin === null || dueGameMin > wakeGameMin) return null;
  return wakeGameMin + 120;
}

export const ROADSIDE_ERRANDS = {
  parcel: { kind: "parcel", title: "보따리 전달", itemId: null, itemCount: 0,
    rewardGold: 45, rewardCredit: 4, rewardStanding: 0 },
  supply_ration: { kind: "supply_ration", title: "건량 납품", itemId: "dried_ration",
    itemCount: 3, rewardGold: 28, rewardCredit: 2, rewardStanding: 0 },
  supply_medicine: { kind: "supply_medicine", title: "금창약 납품",
    itemId: "wound_powder", itemCount: 1, rewardGold: 38, rewardCredit: 0,
    rewardStanding: 2 },
  bandit_watch: { kind: "bandit_watch", title: "녹림 물리치기", itemId: null,
    itemCount: 0, rewardGold: 55, rewardCredit: 0, rewardStanding: 6 },
};

export function roadsideErrandKind(siteId, day, banditsNear) {
  if (banditsNear) return "bandit_watch";
  const pool = ["parcel", "supply_ration", "supply_medicine"];
  return pool[hashOf(`${siteId}|errand|${day}`) % pool.length];
}

export function roadsideInfoKind(ctx) {
  if (ctx.accused) return "accusation";
  if (ctx.tracePending) return "trace";
  if (ctx.revengeComing) return "revenge";
  if (ctx.banditsNear) return "bandits";
  if (ctx.caravanNear) return "caravan";
  if (ctx.rumorSpread) return "rumor";
  return "roads";
}

export function sanitizeRoadsideInns(raw) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const [id, rec] of Object.entries(raw)) {
    if (!id.startsWith("roadside_inn_")) continue;
    if (typeof rec !== "object" || rec === null) continue;
    const num = (v) =>
      typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : 0;
    out[id] = { rumorDay: num(rec.rumorDay), errandDoneDay: num(rec.errandDoneDay) };
  }
  return out;
}

export function sanitizeRoadsideErrand(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  if (typeof raw.siteId !== "string" || !raw.siteId.startsWith("roadside_inn_"))
    return null;
  if (typeof raw.kind !== "string" || !(raw.kind in ROADSIDE_ERRANDS)) return null;
  const str = (v) => (typeof v === "string" && v ? v : null);
  return {
    siteId: raw.siteId,
    kind: raw.kind,
    day: typeof raw.day === "number" && Number.isFinite(raw.day)
      ? Math.floor(raw.day) : 0,
    targetHubId: str(raw.targetHubId),
    targetName: str(raw.targetName),
    banditEventId: str(raw.banditEventId),
  };
}

export const BUILDING_SCALE_PLAN = [
  { kind: "roadside_inn", scale: 1.57, applied: true,
    note: "길가 객잔 7x5→11x8. 탁자 3개·침상·앉을 자리가 들어가는 크기" },
  { kind: "roadside_shrine", scale: 1.21, applied: true,
    note: "폐사찰 7x5→8.5x6" },
  { kind: "template_named", scale: 1.25, applied: true,
    note: "템플릿 거점 이름 있는 건물 8x6→10x7 등 간격이 검증되는 곳만" },
  { kind: "city_named", scale: 1.25, applied: false,
    note: "레이아웃 도시 이름 있는 건물. 블록 셀 10→12.5m 재생성 필요" },
  { kind: "city_unnamed", scale: 1.15, applied: false,
    note: "레이아웃 도시 무명 건물. 같은 재생성에서 함께" },
  { kind: "landmark", scale: 1.1, applied: false,
    note: "관아·표국 등 이미 9~16m인 랜드마크. 재생성 때 소폭만" },
];

export function scaledBuildingSize(w, d, scale) {
  const r1 = (v) => Math.round(v * 10) / 10;
  return { w: r1(w * scale), d: r1(d * scale) };
}

// ---------- 부지 등록 / 상주 NPC ----------

const today = () => clockOf(S.gameMin).day;
const recordOf = (siteId) =>
  (S.roadsideInns[siteId] ||= { rumorDay: 0, errandDoneDay: 0 });

/** 야외 청크가 객잔 건물을 세울 때 부지를 등록한다 (로컬+월드 좌표, 지면 높이 y). */
export function registerRoadsideInn(cx, cz, x, z, worldX, worldZ, y = 0) {
  const id = roadsideInnId(cx, cz);
  if (S.roadsideSites.some((s) => s.id === id)) return;
  S.roadsideSites.push({ id, cx, cz, x, z, worldX, worldZ, y,
    name: roadsideInnNames(id).inn, staffSpawned: false });
}

function despawnStaff(site) {
  if (!site.staffSpawned) return;
  site.staffSpawned = false;
  for (const n of [...S.npcs]) {
    if (n.roadsideInnId !== site.id) continue;
    S.npcPersist[n.id] = npcPersistRecord(n);
    n.mesh.group.visible = false;
    S.npcs.splice(S.npcs.indexOf(n), 1);
  }
}

/** 청크 언로드 시 부지 제거 (NPC는 시야 밖에서만 치운다). */
export function unregisterRoadsideInnChunk(cx, cz) {
  const idx = S.roadsideSites.findIndex((s) => s.cx === cx && s.cz === cz);
  if (idx < 0) return;
  despawnStaff(S.roadsideSites[idx]);
  S.roadsideSites.splice(idx, 1);
}

export function clearRoadsideInns() {
  for (const site of S.roadsideSites) despawnStaff(site);
  S.roadsideSites = [];
}

// ---------- 상주 NPC 자리·일과 (부지 지면 높이) — src/core/roadside-inn.ts 미러 ----------

/** 주인·점소이·길손의 자리·일과 앵커를 부지 지면 높이 site.y 로 계산한다. */
export function roadsideStaffPlan(site) {
  const siteY = site.y ?? 0;
  const names = roadsideInnNames(site.id);
  const anchor = (spot) => ({ x: site.x + spot.x, z: site.z + spot.z, y: siteY,
    zoneKind: null });
  const defs = [
    { suffix: "owner", name: names.owner, job: "innkeeper", color: 0x8a6a2e,
      spot: ROADSIDE_INN_SPOTS.owner, rest: ROADSIDE_INN_SPOTS.ownerRest,
      wander: 0.35, line: `어서 오시오. ${site.name ?? "객잔"}이오. 방도 있고, 길 소식도 있소.` },
    { suffix: "waiter", name: names.waiter, job: "waiter", color: 0x5a7a4a,
      spot: ROADSIDE_INN_SPOTS.waiter, rest: ROADSIDE_INN_SPOTS.waiterRest,
      wander: 1.5, line: "객관님, 무엇을 드시겠습니까? 앉으실 자리도 있습죠." },
    { suffix: "guest", name: names.guest, job: "traveler", color: 0x7a6a8a,
      spot: ROADSIDE_INN_SPOTS.guest, rest: ROADSIDE_INN_SPOTS.guestRest,
      wander: 0.3, line: "길이 험해 여기서 쉬는 중이오. 소문이나 나눕시다." },
  ];
  return defs.map((d) => {
    const work = anchor(d.spot), rest = anchor(d.rest);
    return { suffix: d.suffix, job: d.job, name: d.name, color: d.color,
      wander: d.wander, line: d.line, pos: { ...work },
      anchors: { work, rest, home: rest, leisure: work, nightlife: work, patrol: work } };
  });
}

function spawnStaff(site) {
  if (site.staffSpawned) return;
  site.staffSpawned = true;
  const siteY = site.y ?? 0; // 부지 지면 높이 (야외 지형 2~15m — 0 이면 지붕·땅속)
  for (const def of roadsideStaffPlan(site)) {
    // makeNpc 는 y===0 이면 groundHeight(...,99)로 가장 높은 플랫폼(객잔 지붕!)을 고른다.
    // 부지 지면을 직접 넘겨 상주 NPC 가 마루(≈siteY+0.24)에 서게 한다.
    const npc = makeNpc(`${site.id}_${def.suffix}`, def.name, def.pos.x, def.pos.z,
      def.color, def.line, "commoner", siteY > 0 ? siteY : 0.001);
    npc.pos.y = siteY; npc.home.y = siteY; npc.mesh.group.position.y = siteY;
    npc.job = def.job;
    npc.roadsideInnId = site.id;
    npc.roadsideRole = def.suffix;
    npc.wanderRadius = def.wander;
    // 일과 연동: 근무(06~23시)에는 제자리, 밤에는 객잔 안 휴식 자리로 옮긴다.
    // 앵커를 객잔 좌표로 직접 잡는다 (템플릿 거점 간이 앵커는 야외 좌표에서
    // 중심 쪽으로 끌려가므로 쓰지 않는다).
    npc.schedule = { profile: def.job === "traveler" ? "traveler" : def.job,
      zoneKind: null, anchors: def.anchors };
    const state = npcScheduleState(npc);
    npc.scheduleActivity = state ? state.activity : "work";
    if (state && (state.activity === "rest" || state.activity === "home")) {
      const rest = def.anchors.rest;
      npc.pos.set(rest.x, siteY, rest.z);
      npc.mesh.group.position.copy(npc.pos);
    }
  }
}

/** 플레이어 로컬 좌표에서 가장 가까운 객잔 부지. */
export function nearestRoadsideInn(maxDist = Infinity) {
  if (!S.wilderness) return null;
  let best = null, bestD = maxDist;
  for (const site of S.roadsideSites) {
    const d = Math.hypot(site.x - S.player.pos.x, site.z - S.player.pos.z);
    if (d < bestD) { bestD = d; best = site; }
  }
  return best ? { site: best, dist: bestD } : null;
}

/** 객잔 안전 반경 안인가 (새 사건·복수자 진입 차단 기준). */
export const insideRoadsideInn = () =>
  !!nearestRoadsideInn(ROADSIDE_INN_SAFE_RADIUS);

/** 앉을 자리 근처인가 (탁자 상호작용). */
export function nearestRoadsideSeat(maxDist = 2.2) {
  const near = nearestRoadsideInn(ROADSIDE_INN_SAFE_RADIUS);
  if (!near) return null;
  for (const seat of ROADSIDE_INN_SPOTS.seats) {
    const x = near.site.x + seat.x, z = near.site.z + seat.z;
    if (Math.hypot(x - S.player.pos.x, z - S.player.pos.z) < maxDist)
      return { site: near.site, seat: { x, z, yaw: seat.yaw } };
  }
  return null;
}

/**
 * sim 틱/청크 갱신에서 호출: 가까우면 상주 NPC를 세우고, 시야 밖(130m)이면
 * 치운다. 의뢰 완료 판정(보따리 도착·녹림 해결)도 여기서 한다.
 */
export function updateRoadsideInns() {
  if (!S.wilderness) {
    if (S.roadsideSites.length) clearRoadsideInns();
  } else {
    const w = S.wilderness;
    for (const site of S.roadsideSites) {
      const d = Math.hypot(site.worldX - w.worldX, site.worldZ - w.worldZ);
      if (d <= ROADSIDE_INN_SPAWN_RADIUS) spawnStaff(site);
      else if (d > ROADSIDE_INN_DROP_RADIUS) despawnStaff(site);
    }
  }
  checkErrandCompletion();
}

// ---------- 길 위 사건 맥락 ----------

function roadContext(site) {
  const bandits = S.roadEvents.find((e) => e.kind === "bandits" && !e.resolved &&
    ["demand", "fighting", "negotiating"].includes(e.state) &&
    Math.hypot(e.worldX - site.worldX, e.worldZ - site.worldZ) < 260);
  const caravan = S.roadEvents.find((e) =>
    (e.kind === "caravan" || e.kind === "merchant") && !e.resolved &&
    Math.hypot(e.worldX - site.worldX, e.worldZ - site.worldZ) < 320);
  return { bandits: bandits || null, caravan: caravan || null };
}

const hubNameOf = (id) =>
  nearestHubs(0, 0, 99).find((h) => h.id === id)?.name || id;

/** 길 소문·정보 거래의 "가까운 거점" 문구 — 실제 중국 위경도 기반 리(里)와 여정 시간. */
function nearestHubPhrases(site, near) {
  return near.map((h, i) => {
    const g = hubGeo(h.id);
    const km = g ? worldHubKm(site.worldX, site.worldZ, g, GEOGRAPHY)
      : h.dist * GAME_KM_PER_METER;
    const li = kmToLi(km);
    return i === 0
      ? `${h.name} ${formatLi(km)} (걸어서 ${travelTimePhrase(li)}, 말로 ${travelTimePhrase(li, "horse")})`
      : `${h.name} ${formatLi(km)} (걸어서 ${travelTimePhrase(li)})`;
  }).join(", ");
}

// ---------- 서비스: 앉아 식사 / 정보 / 소문 ----------

function sitAt(site, seat) {
  const p = S.player;
  const s = seat || { x: site.x + ROADSIDE_INN_SPOTS.seats[0].x,
    z: site.z + ROADSIDE_INN_SPOTS.seats[0].z,
    yaw: ROADSIDE_INN_SPOTS.seats[0].yaw };
  p.pos.set(s.x, site.y ?? 0, s.z);
  p.yaw = s.yaw;
  p.meditating = false;
}

/** 자리에 앉아 식사/술. 점소이가 근무 중일 때만 주문받는다. */
export function seatedMeal(site, kind = "meal", seat = null) {
  const p = S.player;
  const waiter = S.npcs.find((n) => n.roadsideInnId === site.id &&
    n.roadsideRole === "waiter" && !n.dead && !n.downed);
  if (!waiter || !npcOnDuty(waiter)) {
    toast(`${site.name}: 밤에는 주방이 닫혔소. 숙박이나 운기 방을 쓰시오.`, 3400);
    return false;
  }
  const cost = kind === "meal" ? ROADSIDE_INN_PRICES.meal : ROADSIDE_INN_PRICES.wine;
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return false; }
  p.gold -= cost;
  sitAt(site, seat);
  advanceGameTime(SEATED_MEAL_MIN);
  if (kind === "meal") {
    p.satietyUntil = S.gameMin + 6 * 60;
    p.hp = Math.min(effMaxHp(), p.hp + 40);
    toast(`🍚 ${site.name} 자리에 앉아 뜨끈한 우육면을 먹었다. 체력 +40, 포만감 6시간 (${SEATED_MEAL_MIN}분)`, 3600);
  } else {
    p.drunkUntil = S.gameMin + 3 * 60;
    p.energy = Math.min(p.maxEnergy || 100, p.energy + 30);
    p.hp = Math.min(effMaxHp(), p.hp + 15);
    toast(`🍶 ${site.name} 자리에 앉아 술 한 잔. 경공 에너지 +30, 취기 3시간`, 3400);
  }
  return true;
}

/** 객잔 기준 가까운 거점 방향 목록 (실제 위경도 거리 리·여정 시간). */
function hubDirectionsFrom(site, count = 5) {
  const hubs = GEOGRAPHY.hubs.map((h) => {
    const w = hubWorldPos(h.id);
    return w ? { id: h.id, name: h.name, worldX: w.x, worldZ: w.z } : null;
  }).filter(Boolean);
  return nearestHubDirections({ x: site.worldX, z: site.worldZ }, hubs, count);
}

const hubDistText = (site) => (meters, hub) => {
  const g = hubGeo(hub.id);
  const km = g ? worldHubKm(site.worldX, site.worldZ, g, GEOGRAPHY)
    : meters * GAME_KM_PER_METER;
  return formatLi(km);
};
const hubTravelText = (site) => (meters, hub) => {
  const g = hubGeo(hub.id);
  const km = g ? worldHubKm(site.worldX, site.worldZ, g, GEOGRAPHY)
    : meters * GAME_KM_PER_METER;
  return travelTimePhrase(kmToLi(km));
};

/**
 * 길가 객잔 길묻기: 가까운 순 거점의 방향·거리를 알려준다.
 * 주인(5곳+길 상태)·점소이(4곳+여정 시간)·길손(지나온 3곳)이 다르되
 * 방향·거리는 실제 좌표 기반이라 정확하다. 무료다 (길값은 정보상 몫).
 */
export function askRoadsideDirections(site, role = "owner") {
  const { bandits } = roadContext(site);
  const text = hubDirectionText(hubDirectionsFrom(site), {
    style: role, formatDist: hubDistText(site),
    travelPhrase: hubTravelText(site),
    roadNote: role === "owner" && bandits
      ? "다만 근처 길목에 녹림이 있다는 소문이 있으니 조심하시오." : null,
  });
  toast(`🧭 ${site.name} 길 안내: ${text}`, 6400);
  return text;
}

/** 실제 상태(길 위 사건·수배범 배치·토벌/복수 예고·접경)에서 소문 맥락 수집. */
function roadRumorContext(site) {
  const wanted = [];
  for (const h of GEOGRAPHY.hubs) {
    const layout = hubLayoutOf(h.id);
    const w = hubWorldPos(h.id);
    if (!layout || !w) continue;
    for (const n of layout.npcs || []) {
      if (n.job !== "wanted") continue;
      if (S.npcPersist?.[n.id]?.dead) continue; // 이미 죽은 수배범은 소문에 없다
      wanted.push({ name: n.name, hubName: h.name, worldX: w.x, worldZ: w.z });
    }
  }
  const nearBorder = ["magyo_outpost", "border_market"].some((id) => {
    const w = hubWorldPos(id);
    return w && Math.hypot(w.x - site.worldX, w.z - site.worldZ) < 1200;
  });
  return {
    now: S.gameMin,
    from: { x: site.worldX, z: site.worldZ },
    player: { faction: S.faction, standing: S.player.standing,
      sectId: S.affiliation?.sectId || null },
    events: (S.roadEvents || []).map((e) => ({
      kind: e.kind, worldX: e.worldX, worldZ: e.worldZ,
      createdGameMin: e.createdGameMin, state: e.state, resolved: e.resolved,
      sectName: e.sectName, faction: e.faction, patrolLabel: e.patrolLabel,
      destName: e.destHubId ? hubNameOf(e.destHubId) : null,
      originName: e.originHubId ? hubNameOf(e.originHubId) : null,
      memberCount: (e.members || []).filter((m) => !m.down).length,
    })),
    wanted,
    pursuitDueGameMin: S.tabooPursuit?.dueGameMin ?? null,
    bountyHunterDueGameMin: S.bounty?.hunterDueGameMin ?? null,
    revengeDueGameMin: S.revenge?.state === "coming"
      ? S.revenge.dueGameMin : null,
    frontLine: nearBorder ? frontInfoLine() : null,
    formatDist: (m) => formatLi(m * GAME_KM_PER_METER),
  };
}

/** 유용한 길 소문 목록 (우선순위순). 실제 상태 근거만. */
export const roadRumorsAt = (site) => buildRoadRumors(roadRumorContext(site));

/** 길 소문 (하루 1회 무료): 실제 순찰·도적·수배범·기연 소식을 전한다. */
export function hearRoadRumor(site) {
  const rec = recordOf(site.id);
  if (rec.rumorDay === today()) {
    toast(`${site.name}: 오늘 소문은 다 들었소. 내일 또 오시오.`, 3200);
    return false;
  }
  rec.rumorDay = today();
  const rumor = roadRumorsAt(site)[0];
  const msg = rumor ? rumor.text
    : `근처 길은 조용하오. 가까운 거점은 ${nearestHubPhrases(site, nearestHubs(site.worldX, site.worldZ, 2))}이오.`;
  toast(`🗞 ${site.name} 길 소문: ${msg}`, 6200);
  return true;
}

/** 정보 거래 (10냥): 내게 닥친 일부터 알려준다 (코어 우선순위). */
export function buyRoadsideInfo(site) {
  const p = S.player;
  if (p.gold < ROADSIDE_INN_PRICES.info) {
    toast(`점소이: “정보값 ${ROADSIDE_INN_PRICES.info}냥은 주셔야죠, 객관님.” (금화 부족)`);
    return false;
  }
  p.gold -= ROADSIDE_INN_PRICES.info;
  const { bandits, caravan } = roadContext(site);
  const kind = roadsideInfoKind({
    accused: !!S.accusation,
    tracePending: S.traces.some((t) => !t.resolved),
    revengeComing: !!(S.revenge && S.revenge.state === "coming"),
    banditsNear: !!bandits,
    caravanNear: !!caravan,
    rumorSpread: S.npcs.some((n) => n.memories.length),
  });
  const near = nearestHubs(site.worldX, site.worldZ, 2);
  const info = {
    accusation: "지목된 건은 객잔 주인이나 협객에게 소명하면 평판 일부를 회복할 수 있답니다.",
    trace: "어딘가에서 사건을 조사 중이래요. 흔적이 사라지면 흐지부지될 수도 있답니다.",
    revenge: "원한 맺힌 집안의 형제가 며칠 안에 닿는다는 소문이에요. 객잔에서 밤을 보내면 습격은 피할 수 있어요.",
    bandits: roadRumorsAt(site).find((r) => r.kind === "bandits")?.text ||
      "이 근처 길목에 녹림이 있어요. 통행료를 내거나, 돌아가거나, 주인에게 의뢰를 받아 물리치세요.",
    caravan: `${hubNameOf(caravan?.destHubId)}로 가는 표행이 이 길을 지나요. 호위를 돕면 사례가 있답니다.`,
    rumor: `소문은 이미 ${S.npcs.filter((n) => n.memories.length).length}명에게 퍼졌어요. 개방 거지가 알면 더 빨라져요.`,
    roads: roadRumorsAt(site)[0]?.text ||
      `가까운 거점은 ${nearestHubPhrases(site, near)}이에요.`,
  }[kind];
  toast(`🗞 점소이의 정보 (${ROADSIDE_INN_PRICES.info}냥): ${info}`, 5200);
  return true;
}

// ---------- 서비스: 숙박 / 운기조식 방 (습격 없는 밤) ----------

function restBlockedReason(site) {
  const p = S.player;
  if (S.duel) return "비무 중에는 쉴 수 없다.";
  if (S.revenge && S.revenge.state === "fighting")
    return "복수자가 바로 밖에 있다! 먼저 해결해야 한다.";
  const hostile = S.npcs.some((n) => n.active && !n.dead && !n.downed &&
    (n.hostileT || 0) > 0 &&
    Math.hypot(n.pos.x - site.x, n.pos.z - site.z) < 30);
  if (hostile) return "객잔 밖이 소란하다. 싸움이 가라앉은 뒤에 쉬자.";
  const { bandits } = roadContext(site);
  if (bandits && Math.hypot(bandits.worldX - site.worldX,
      bandits.worldZ - site.worldZ) < 60)
    return "녹림이 객잔 코앞 길목을 막고 있다. 먼저 해결해야 한다.";
  if (p.downed) return "행동불능 상태에서는 쉴 수 없다.";
  return null;
}

/**
 * 숙박(lodging: 다음 아침 7시 기상) / 운기조식 방(meditation: 2시간).
 * 휴식 중에는 습격이 없다: 복수 도래가 구간에 걸리면 기상 후로 미루고,
 * 새 길 위 사건은 객잔 반경에서 생기지 않으며(maybeSpawnRoadEvent 가드),
 * 코앞의 적대자는 입실을 막는다.
 */
export function restAtRoadsideInn(site, kind) {
  const p = S.player;
  const blocked = restBlockedReason(site);
  if (blocked) { toast(`${site.name}: ${blocked}`, 3800); return false; }
  const plan = kind === "lodging" ? lodgingPlan(S.gameMin)
    : meditationRoomPlan(S.gameMin);
  if (!plan.ok) { toast(`${site.name} 주인: “${plan.reason}”`, 3800); return false; }
  const cost = kind === "lodging" ? ROADSIDE_INN_PRICES.lodging
    : ROADSIDE_INN_PRICES.meditationRoom;
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return false; }
  p.gold -= cost;
  const spot = kind === "lodging" ? ROADSIDE_INN_SPOTS.bedside
    : ROADSIDE_INN_SPOTS.meditation;
  p.pos.set(site.x + spot.x, site.y ?? 0, site.z + spot.z);
  p.meditating = false;
  S.horse.mounted = false;
  advanceGameTime(plan.durationMin);
  // 습격 없음 보장: 복수 도래가 휴식 구간에 걸렸으면 기상 후로 미룬다
  let deferred = false;
  if (S.revenge && S.revenge.state === "coming") {
    const due = deferredRevengeDue(S.revenge.dueGameMin, plan.wakeGameMin);
    if (due !== null) {
      S.revenge.dueGameMin = due;
      S.revenge.warnGameMin = Math.min(S.revenge.warnGameMin, due - 60);
      deferred = true;
    }
  }
  if (kind === "lodging") {
    p.hp = effMaxHp();
    p.energy = p.maxEnergy || 100;
    p.injuryT = 0;
    p.drunkUntil = 0;
    p.satietyUntil = Math.max(p.satietyUntil, S.gameMin + 3 * 60);
    toast(`🛏 ${site.name}에서 습격 없이 밤을 보냈다. ${fmtClock(S.gameMin)} 기상, 체력·내공 가득, 내상 해소` +
      (deferred ? " (복수자는 객잔에 들어오지 못하고 물러났다…)" : ""), 5200);
  } else {
    p.hp = Math.min(effMaxHp(), p.hp + 60);
    p.energy = p.maxEnergy || 100;
    p.injuryT = Math.max(0, p.injuryT - 15);
    const focus = martialState().focus;
    if (focus) applyMartialGain(focus, MEDITATION_ROOM_XP, "meditation", "meditation");
    toast(`🧘 ${site.name} 운기조식 방에서 ${MEDITATION_ROOM_MIN / 60}시간 운기했다. 체력 +60, 내공 가득` +
      (focus ? ", 수련 무공 숙련 상승" : "") +
      (deferred ? " (복수자는 객잔에 들어오지 못했다)" : ""), 5200);
  }
  checkTitleChange();
  return true;
}

// ---------- 간단 의뢰 ----------

function errandOffer(site) {
  if (S.roadsideErrand) return null;
  if (recordOf(site.id).errandDoneDay === today()) return null;
  const { bandits } = roadContext(site);
  const kind = roadsideErrandKind(site.id, today(), !!bandits);
  return { kind, def: ROADSIDE_ERRANDS[kind], bandits };
}

function acceptErrand(site, offer) {
  const near = nearestHubs(site.worldX, site.worldZ, 1)[0];
  S.roadsideErrand = {
    siteId: site.id, kind: offer.kind, day: today(),
    targetHubId: offer.kind === "parcel" ? near.id : null,
    targetName: offer.kind === "parcel" ? near.name : null,
    banditEventId: offer.kind === "bandit_watch" ? offer.bandits.id : null,
  };
  const desc = {
    parcel: `이 보따리를 ${near.name}까지 전해 주시오. 도착하면 사례가 닿을 거요.`,
    supply_ration: "건량 3개를 구해 오시오. 길손들 요기로 쓸 거요.",
    supply_medicine: "금창약 1개를 구해 오시오. 다친 길손이 가끔 들르오.",
    bandit_watch: "근처 길목 녹림을 물리쳐 주시오. 항복시키거나 소탕하면 되오.",
  }[offer.kind];
  toast(`📜 ${site.name} 의뢰: ${offer.def.title} — ${desc} (보상 ${offer.def.rewardGold}냥)`, 5200);
}

function finishErrand(siteId, msg) {
  const errand = S.roadsideErrand;
  if (!errand) return;
  const def = ROADSIDE_ERRANDS[errand.kind];
  const p = S.player;
  p.gold += def.rewardGold;
  if (def.rewardCredit) p.credit = Math.min(100, p.credit + def.rewardCredit);
  if (def.rewardStanding)
    p.standing = clampStanding(p.standing + def.rewardStanding);
  recordOf(siteId).errandDoneDay = today();
  addLedger(`${siteId}_owner`, "player", "gratitude", 10,
    `길가 객잔 의뢰 해결: ${def.title}`);
  S.roadsideErrand = null;
  playSfx("questComplete");
  toast(`📜 ${msg} 보상 ${def.rewardGold}냥` +
    (def.rewardCredit ? `, 신용 +${def.rewardCredit}` : "") +
    (def.rewardStanding ? `, 평판 +${def.rewardStanding}` : ""), 4800);
  checkTitleChange();
}

function checkErrandCompletion() {
  const errand = S.roadsideErrand;
  if (!errand) return;
  if (errand.kind === "parcel" && !S.wilderness &&
      S.locationId === errand.targetHubId)
    finishErrand(errand.siteId,
      `${errand.targetName}에 보따리를 전했다! 객잔 주인의 사례가 닿았다.`);
  else if (errand.kind === "bandit_watch") {
    const ev = S.roadEvents.find((e) => e.id === errand.banditEventId);
    if (!ev || ev.resolved || ["surrendered", "abandoned"].includes(ev.state) ||
        ev.members.every((m) => m.down))
      finishErrand(errand.siteId,
        "녹림이 물러났다는 소식이 객잔에 닿았다!");
  }
}

function completeSupplyErrand(site) {
  const errand = S.roadsideErrand;
  const def = ROADSIDE_ERRANDS[errand.kind];
  if (itemCount(S.inventory || {}, def.itemId) < def.itemCount) {
    toast(`${site.name} 주인: “${def.title} 물건이 아직 모자라오.”`, 3400);
    return;
  }
  S.inventory = removeItem(S.inventory, def.itemId, def.itemCount);
  finishErrand(site.id, `${site.name}에 납품을 마쳤다!`);
}

// ---------- 메뉴 옵션 (actions.js tryInteract에 붙인다) ----------

/** 주인·점소이·길손 메뉴. 근무 시간 밖에는 숙박/운기 방만 연다. */
export function roadsideMenuOptions(npc) {
  if (!npc.roadsideInnId) return [];
  const site = S.roadsideSites.find((s) => s.id === npc.roadsideInnId);
  if (!site) return [];
  const opts = [];
  const onDuty = npcOnDuty(npc);
  if (npc.roadsideRole === "guest") {
    opts.push({ label: "🧭 가까운 거점 길 묻기", fn: () =>
      askRoadsideDirections(site, "guest") });
    opts.push({ label: "🗞 길 소문 나누기", fn: () => hearRoadRumor(site) });
    return opts;
  }
  if (onDuty) {
    opts.push({ label: "🧭 가까운 거점 길 묻기", fn: () =>
      askRoadsideDirections(site, npc.roadsideRole) });
    opts.push({ label: `🍚 자리에 앉아 식사 (${ROADSIDE_INN_PRICES.meal}냥, 체력+40·포만감)`,
      fn: () => seatedMeal(site, "meal") });
    opts.push({ label: `🍶 자리에 앉아 술 한 잔 (${ROADSIDE_INN_PRICES.wine}냥, 내공+·취기)`,
      fn: () => seatedMeal(site, "wine") });
    if (npc.roadsideRole === "waiter")
      opts.push({ label: `🗞 정보 거래 (${ROADSIDE_INN_PRICES.info}냥)`,
        fn: () => buyRoadsideInfo(site) });
    opts.push({ label: "🗞 길 소문 듣기", fn: () => hearRoadRumor(site) });
  }
  // 숙박·운기 방은 밤에 주인이 쉬는 중이어도 깨워서 받는다 (안전한 밤 보장)
  const plan = lodgingPlan(S.gameMin);
  opts.push({ label: plan.ok
      ? `🛏 숙박 (${ROADSIDE_INN_PRICES.lodging}냥, 아침 7시 기상·습격 없는 밤)`
      : `🛏 숙박 (오후 4시부터 접수, ${ROADSIDE_INN_PRICES.lodging}냥)`,
    fn: () => restAtRoadsideInn(site, "lodging") });
  opts.push({ label: `🧘 운기조식 방 (${ROADSIDE_INN_PRICES.meditationRoom}냥, 2시간·숙련+)`,
    fn: () => restAtRoadsideInn(site, "meditation") });
  if (npc.roadsideRole === "owner" && onDuty) {
    const errand = S.roadsideErrand;
    if (errand && errand.siteId === site.id) {
      const def = ROADSIDE_ERRANDS[errand.kind];
      if (def.itemId)
        opts.push({ label: `📜 ${def.title} 납품하기 (소지 ${itemCount(S.inventory || {}, def.itemId)}/${def.itemCount})`,
          fn: () => completeSupplyErrand(site) });
      else
        opts.push({ label: `📜 의뢰 진행 중: ${def.title}`, fn: () =>
          toast(errand.kind === "parcel"
            ? `보따리를 ${errand.targetName}까지 전하면 된다.`
            : "근처 녹림을 항복시키거나 소탕하면 된다.", 3800) });
      opts.push({ label: "📜 의뢰 포기 (신용 -3)", fn: () => {
        S.roadsideErrand = null;
        S.player.credit = Math.max(0, S.player.credit - 3);
        toast("의뢰를 포기했다. 신용 -3", 3200);
      } });
    } else if (!errand) {
      const offer = errandOffer(site);
      if (offer)
        opts.push({ label: `📜 간단 의뢰: ${offer.def.title} (보상 ${offer.def.rewardGold}냥)`,
          fn: () => acceptErrand(site, offer) });
    }
  }
  return opts;
}

/** 탁자 자리 상호작용 메뉴 (점소이를 거치지 않고 앉는다). */
export function roadsideSeatOptions(found) {
  if (!found) return [];
  const { site, seat } = found;
  return [
    { label: `🍚 이 자리에 앉아 식사 주문 (${ROADSIDE_INN_PRICES.meal}냥)`,
      fn: () => seatedMeal(site, "meal", seat) },
    { label: "🗞 앉아서 길 소문 듣기", fn: () => {
      sitAt(site, seat); hearRoadRumor(site);
    } },
  ];
}

/** 하네스/디버그용 요약 */
export function roadsideInnSummary() {
  return S.roadsideSites.map((s) => ({
    id: s.id, name: s.name, worldX: Math.round(s.worldX),
    worldZ: Math.round(s.worldZ), y: +(s.y ?? 0).toFixed(2), staff: s.staffSpawned,
    staffCount: S.npcs.filter((n) => n.roadsideInnId === s.id).length,
  }));
}
