// roadside-inn.js — 길가 객잔 확장 (docs/roadside-inn.md, spec-review 17번)
// 규칙(가격·숙박·의뢰·정보·건물 배율)은 코어 src/core/roadside-inn.ts 미러다.
// 여기서는 야외 청크가 세운 객잔 부지를 등록하고, 가까워지면 주인·점소이·길손
// NPC를 실제로 세우고(일과 연동), 멀어지면 시야 밖에서 치운다. 객잔은 앉아
// 식사하는 자리, 숙박/운기조식 방(습격 없는 밤), 정보 거래·길 소문·간단
// 의뢰가 모이는 거점으로 동작한다.
import { M, S, checkTitleChange, effMaxHp, effMaxQi } from "./state.js";
import { FATIGUE_RELIEF, SLEEP_BUFF, relievePlayerFatigue, sleepRestorePlayer } from "./vitality-rules.js";
import { makeNpc } from "./characters.js";
import { npcOnDuty, npcScheduleState } from "./schedule.js";
import { itemCount, removeItem, grantItem } from "./economy.js";
import { applyMartialGain, martialArtById, martialState, npcPersistRecord } from "./martial.js";
import { addLedger } from "./systems.js";
import { clampStanding, clockOf, currentPlayerAxes, fmtClock } from "./rules.js";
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
export const ROADSIDE_COTTAGE_SIZE = { w: 8.4, d: 6.2, h: 3.2 };
export const ROADSIDE_INN_SAFE_RADIUS = 14;
export const ROADSIDE_INN_SPAWN_RADIUS = 90;
export const ROADSIDE_INN_DROP_RADIUS = 130;
export const ROADSIDE_INN_PRICES = {
  meal: 15, wine: 12, info: 10, lodging: 25, meditationRoom: 20,
};
export const MEDITATION_ROOM_MIN = 120;
export const MEDITATION_ROOM_XP = 15;
export const SEATED_MEAL_MIN = 30;

// 로드맵 22절(2027-01-02): 민가 최다 > 객잔 중간 > 폐사찰 희귀, 합 6.0% 유지
export const ROADSIDE_SITE_RATES = { cottage: 0.038, inn: 0.017, shrine: 0.005 };
export const ROADSIDE_SITE_TOTAL_RATE = 0.06;
export const ROADSIDE_SITE_CUTS = { cottage: 0.038, inn: 0.055, shrine: 0.06 };

export function roadsideSiteKind(roll, terrain, nearHub) {
  if (nearHub || terrain === "desert" || terrain === "snow") return null;
  if (roll < ROADSIDE_SITE_CUTS.cottage) return "cottage";
  if (roll < ROADSIDE_SITE_CUTS.inn) return "inn";
  if (roll < ROADSIDE_SITE_CUTS.shrine) return "shrine";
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
export const roadsideSiteId = (kind, cx, cz) =>
  kind === "cottage" ? `roadside_cottage_${cx}_${cz}`
    : kind === "shrine" ? `roadside_shrine_${cx}_${cz}`
    : `roadside_inn_${cx}_${cz}`;
export function roadsideSiteSize(kind) {
  if (kind === "inn") return ROADSIDE_INN_SIZE;
  if (kind === "shrine") return ROADSIDE_SHRINE_SIZE;
  return ROADSIDE_COTTAGE_SIZE;
}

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

// ---------- 시골 민가: 거주 NPC·성향 4종 (코어 미러, 로드맵 22절) ----------
// 유저 확정 확률(인심 > 문전박대 > 위장 도적 > 은둔 고수): 65% / 22% / 11% / 2%.
export const COTTAGE_DISPOSITION_RATES = [
  { id: "kind", pct: 65 }, { id: "wary", pct: 22 },
  { id: "bandit", pct: 11 }, { id: "hermit", pct: 2 },
];
/** 민가 성향 — 부지 id 해시의 0..99 버킷으로 결정적(같은 민가는 언제나 같은 성향). */
export function cottageDisposition(siteId) {
  const b = hashOf(`${siteId}|disposition`) % 100;
  if (b < 65) return "kind";
  if (b < 87) return "wary";
  if (b < 98) return "bandit";
  return "hermit";
}
export const COTTAGE_GREETINGS = {
  kind: "어서 오시오, 고단해 보이시네.",
  wary: "밤늦게 웬 낯선 이요! 비키시오!",
  bandit: "어서 오시오! 먼 길 오셨는데 따뜻한 국 한 그릇 대접하겠소.",
  hermit: "…온 김에 차 한 잔하고 가겠는가.",
};
export const COTTAGE_SPOTS = {
  owner: { x: 0.5, z: -1.4 }, ownerRest: { x: 0.8, z: -1.9 },
  second: { x: -1.5, z: 0.4 }, secondRest: { x: -1.7, z: 0.95 },
};
const COTTAGE_SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "신"];
export function cottageSiteName(siteId) {
  const h = hashOf(`${siteId}|residents`);
  return `${COTTAGE_SURNAMES[h % COTTAGE_SURNAMES.length]}씨네 초가`;
}
export function cottageResidents(siteId) {
  const h = hashOf(`${siteId}|residents`);
  const sur = (i) => COTTAGE_SURNAMES[i % COTTAGE_SURNAMES.length];
  const two = cottageDisposition(siteId) === "bandit" || ((h >>> 5) & 1) === 1;
  const out = [{
    suffix: "owner", job: "farmer", name: `초가 주인 ${sur(h % COTTAGE_SURNAMES.length)}씨`,
    color: 0x8a7a5c, wander: 0.55, spot: COTTAGE_SPOTS.owner, rest: COTTAGE_SPOTS.ownerRest,
  }];
  if (two) out.push({
    suffix: "second", job: "farmer",
    name: `초가 아낙 ${sur((h >>> 11) % COTTAGE_SURNAMES.length)}씨`,
    color: 0x9a6f66, wander: 0.45, spot: COTTAGE_SPOTS.second, rest: COTTAGE_SPOTS.secondRest,
  });
  return out;
}
export const COTTAGE_KIND_MEAL = { hp: 35, energy: 40, satietyMin: 360, gameMin: 20 };
export const COTTAGE_KIND_REST = { hp: 70, energy: 100, injury: 15, gameMin: 120 };
export const COTTAGE_WARY_PAY = 20;
export const COTTAGE_WARY_STANDING = 50;
export const COTTAGE_HERMIT_XP = 30;
export const COTTAGE_HERMIT_PILL = "qi_pill";
export function cottageBanditStash(siteId) {
  return 40 + (hashOf(`${siteId}|stash`) % 31);
}
export const COTTAGE_BANDIT_DRAIN = 0.2;
export const COTTAGE_SENSE = { energyFrac: 0.9, innerQi: 25, lowInnerQi: 12, standing: 50 };
export function cottageSensesBandit(s) {
  const e = Number(s.energyFrac) || 0;
  const q = Number(s.innerQi) || 0;
  const st = Number(s.standing) || 0;
  return q >= COTTAGE_SENSE.innerQi || st >= COTTAGE_SENSE.standing ||
    (e >= COTTAGE_SENSE.energyFrac && q >= COTTAGE_SENSE.lowInnerQi);
}

// ---------- 맹수 추격 중단: 피난처 안전 반경 차별화 (코어 미러) ----------
// 민가·객잔: 외곽 안전 반경(건물 반지름 + 11m)만 들어서도 맹수가 추격을 포기한다.
// 폐사찰: 지붕 아래 실내 안까지 들어가야 비로소 포기하고 문 밖에서 물러난다.
export const BEAST_SHELTER_MARGIN = 11;
export const BEAST_REFUGE_CALM_SEC = 5;
export const BEAST_REFUGE_TOAST_CD = 12;
export function roadsideFootprintInside(kind, dx, dz) {
  const s = roadsideSiteSize(kind);
  return Math.abs(dx) <= s.w / 2 - 0.35 && Math.abs(dz) <= s.d / 2 - 0.35;
}
export function beastShelterOuterRadius(kind) {
  if (kind === "shrine") return 0;
  const s = roadsideSiteSize(kind);
  return Math.round((Math.hypot(s.w / 2, s.d / 2) + BEAST_SHELTER_MARGIN) * 100) / 100;
}
export function beastShelteredAt(kind, dist, inside) {
  if (!kind) return false;
  if (kind === "shrine") return !!inside;
  if (inside) return true;
  return dist <= beastShelterOuterRadius(kind);
}
export function beastRefugeRepels(kind, dist, inside, behavior) {
  if (!kind || behavior === "flee") return false;
  return beastShelteredAt(kind, dist, inside);
}
export function subjectJosa(word) {
  const s = String(word || "");
  if (!s) return "이";
  const c = s.charCodeAt(s.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return "가";
  return (c - 0xac00) % 28 === 0 ? "가" : "이";
}
// 야외 민가·객잔 거주 NPC 이름표가 보이는 문 앞 반경(m) — 문턱에 바짝 다가가면 보인다.
export const ROADSIDE_DOOR_LABEL_RANGE = 1.8;
/** 야외 건물(민가·객잔) 거주 NPC 이름표 가시성 (2027-01-02).
 *  dx·dz = 플레이어 − 부지 중심(로컬, 문은 +z 정면 중앙). 실내(발자국 안)에 들어왔거나
 *  문 앞 문턱까지 바짝 다가갔을 때만 보여, 밖에서 건물 간판 위로 이름표가 비쳐 보이지 않게 한다. */
export function roadsideResidentLabelVisible(kind, dx, dz) {
  if (!kind) return true;
  if (roadsideFootprintInside(kind, dx, dz)) return true;
  const s = roadsideSiteSize(kind);
  return Math.hypot(dx, dz - s.d / 2) <= ROADSIDE_DOOR_LABEL_RANGE;
}
export function beastRepelLine(kind, animalName) {
  const n = `${animalName}${subjectJosa(animalName)}`;
  if (kind === "cottage") return `🏠 민가 불빛에 ${n} 물러났습니다.`;
  if (kind === "inn") return `🏮 객잔 불빛에 ${n} 물러났습니다.`;
  if (kind === "shrine") return `🏚 폐사찰 지붕 아래로 들어서자 ${n} 문 밖에서 물러났습니다.`;
  return null;
}

// ---------- 부지 등록 / 상주 NPC ----------

const today = () => clockOf(S.gameMin).day;
const recordOf = (siteId) =>
  (S.roadsideInns[siteId] ||= { rumorDay: 0, errandDoneDay: 0 });

/** 야외 청크가 건물을 세울 때 부지를 등록한다 (로컬+월드 좌표, 지면 높이 y, 종류 kind).
 *  kind: "inn"(길가 객잔, 기본) | "cottage"(시골 민가) | "shrine"(폐사찰). */
export function registerRoadsideInn(cx, cz, x, z, worldX, worldZ, y = 0, kind = "inn") {
  const id = roadsideSiteId(kind, cx, cz);
  if (S.roadsideSites.some((s) => s.id === id)) return null;
  const name = kind === "inn" ? roadsideInnNames(id).inn
    : kind === "shrine" ? "폐사찰" : cottageSiteName(id);
  const site = { id, kind, cx, cz, x, z, worldX, worldZ, y, name, staffSpawned: false };
  S.roadsideSites.push(site);
  return site;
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

// ---------- 시골 민가 상주 NPC + 성향별 상호작용 (로드맵 22절) ----------
// 위장 도적이 드러났음을 기억하는 NPC 기억 표식 (`S.npcPersist[id].memories`).
export const COTTAGE_AMBUSH_EVENT = "evt_cottage_ambush";

/** 민가 거주 NPC 1~2명을 세운다. 이름표는 중립(성향 스포일러 없음), 첫 대사만 성향별. */
function spawnCottageStaff(site) {
  const siteY = site.y ?? 0;
  const disp = (site.disposition ||= cottageDisposition(site.id));
  for (const def of cottageResidents(site.id)) {
    const id = `${site.id}_${def.suffix}`;
    const savedMem = S.npcPersist[id]?.memories || [];
    const ambushed = disp === "bandit" && savedMem.includes(COTTAGE_AMBUSH_EVENT);
    const line = ambushed ? "…이미 들켰다. 여기서 돌아갈 수는 없지." : COTTAGE_GREETINGS[disp];
    const npc = makeNpc(id, def.name, site.x + def.spot.x, site.z + def.spot.z,
      def.color, line, "commoner", siteY > 0 ? siteY : 0.001);
    npc.pos.y = siteY; npc.home.y = siteY; npc.mesh.group.position.y = siteY;
    npc.job = ambushed ? "bandit" : def.job;
    npc.roadsideInnId = site.id;
    npc.roadsideRole = def.suffix;
    npc.cottageSiteId = site.id;
    npc.wanderRadius = def.wander;
    npc.cottageDisposition = disp;
    if (ambushed) { npc.role = "bandit"; npc.hostileT = 8; site.ambushed = true; site.revealed = true; }
  }
}

/** 위장 도적 무리가 전멸하면 숨겨둔 은자를 찾고, 쓰러진 도적은 다시 일어나지 않는다. */
function checkCottageRaids() {
  for (const site of S.roadsideSites) {
    if ((site.kind || "inn") !== "cottage" || !site.ambushed || site.raided) continue;
    const crew = S.npcs.filter((n) => n.roadsideInnId === site.id);
    if (!crew.length || crew.some((n) => !n.dead && !n.downed)) continue;
    site.raided = true;
    for (const n of crew) {
      if (n.dead) continue;
      n.dead = true; n.downed = false; n.active = false; n.hostileT = 0;
      if (n.mesh?.group) n.mesh.group.visible = false;
      S.npcPersist[n.id] = npcPersistRecord(n); // 추격자·야외 재진입에도 영구 제압 유지
    }
    const p = S.player;
    const stash = cottageBanditStash(site.id);
    p.gold += stash;
    playSfx("questComplete");
    toast(`💰 위장 도적 무리를 물리쳤다! ${site.name} 곳간에서 숨겨둔 은자 ${stash}냥을 찾았다`, 4600);
    checkTitleChange();
  }
}

function spawnStaff(site) {
  if (site.staffSpawned) return;
  const kind = site.kind || "inn";
  if (kind === "shrine") { site.staffSpawned = true; return; } // 폐사찰은 버려진 곳 — 상주 NPC 없음
  site.staffSpawned = true;
  if (kind === "cottage") { spawnCottageStaff(site); return; }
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

/** 플레이어 로컬 좌표에서 가장 가까운 길가 부지 (kinds 로 종류 제한). */
export function nearestRoadsideSite(maxDist = Infinity, kinds = null) {
  if (!S.wilderness) return null;
  let best = null, bestD = maxDist;
  for (const site of S.roadsideSites) {
    if (kinds && !kinds.includes(site.kind || "inn")) continue;
    const d = Math.hypot(site.x - S.player.pos.x, site.z - S.player.pos.z);
    if (d < bestD) { bestD = d; best = site; }
  }
  return best ? { site: best, dist: bestD } : null;
}

/** 사람이 사는 길가 거점(객잔·민가) 중 가장 가까운 곳. 폐사찰은 버려진 곳이라 제외. */
export function nearestRoadsideInn(maxDist = Infinity) {
  return nearestRoadsideSite(maxDist, ["inn", "cottage"]);
}

/** 객잔·민가 안전 반경 안인가 (새 사건·복수자 진입 차단·날씨 피난 기준). */
export const insideRoadsideInn = () =>
  !!nearestRoadsideInn(ROADSIDE_INN_SAFE_RADIUS);

/** 폐사찰 지붕 아래 실내 안인가 (버려졌어도 지붕은 비를 막는다). */
export function insideRoadsideShrine(x = S.player.pos.x, z = S.player.pos.z) {
  for (const site of S.roadsideSites) {
    if ((site.kind || "inn") !== "shrine") continue;
    if (roadsideFootprintInside("shrine", x - site.x, z - site.z)) return site;
  }
  return null;
}

/** 야외 날씨 피난처: 객잔·민가 안전 반경 또는 폐사찰 지붕 아래. */
export const shelteredAtRoadside = () =>
  insideRoadsideInn() || !!insideRoadsideShrine();

/**
 * 플레이어가 맹수 추격을 막아 주는 피난처 자리인지 (로드맵 22절).
 * 민가·객잔: 외곽 안전 반경(건물 반지름 + 11m)만 들어서도 참.
 * 폐사찰: 지붕 아래 실내(inside)까지 들어가야 참 — 문 앞·외곽에서는 계속 쫓아온다.
 */
export function nearestBeastRefuge(x = S.player.pos.x, z = S.player.pos.z) {
  let best = null;
  for (const site of S.roadsideSites) {
    const kind = site.kind || "inn";
    const dx = x - site.x, dz = z - site.z;
    const dist = Math.hypot(dx, dz);
    const inside = roadsideFootprintInside(kind, dx, dz);
    if (!beastShelteredAt(kind, dist, inside)) continue;
    if (!best || dist < best.dist) best = { site, kind, dist, inside };
  }
  return best;
}

/** 앉을 자리 근처인가 (객잔 탁자 상호작용 — 민가에는 탁자 자리 메뉴가 없다). */
export function nearestRoadsideSeat(maxDist = 2.2) {
  const near = nearestRoadsideSite(ROADSIDE_INN_SAFE_RADIUS, ["inn"]);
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
    checkCottageRaids();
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
    // 로드맵 24절: 길가 객잔 숙박 = 숙면 — 피로 0(상한 100% 복구) · 체력·내공·기력 가득 · 숙면 버프
    sleepRestorePlayer(p, S.gameMin);
    toast(`🛏 ${site.name}에서 습격 없이 밤을 보냈다. ${fmtClock(S.gameMin)} 기상, 피로 해소·체력·내공 가득` +
      ` · 숙면 버프 ${SLEEP_BUFF.minutes / 60}시간` +
      (deferred ? " (복수자는 객잔에 들어오지 못하고 물러났다…)" : ""), 5200);
  } else {
    p.hp = Math.min(effMaxHp(), p.hp + 60);
    p.energy = p.maxEnergy || 100;
    p.qi = effMaxQi(); // 운기조식 방 2시간 — 내공이 가득 찬다
    relievePlayerFatigue(p, FATIGUE_RELIEF.meditationRoom); // 피로는 일부만 덜어 낸다 (숙박의 가치)
    p.injuryT = Math.max(0, p.injuryT - 15);
    const focus = martialState().focus;
    if (focus) applyMartialGain(focus, MEDITATION_ROOM_XP, "meditation", "meditation");
    toast(`🧘 ${site.name} 운기조식 방에서 ${MEDITATION_ROOM_MIN / 60}시간 운기했다. 체력 +60, 내공 가득, 피로 -${FATIGUE_RELIEF.meditationRoom}` +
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

// ---------- 시골 민가 상호작용 (성향 4종: 인심·경계·위장 도적·은둔 고수) ----------
// 이름표·외관으로는 성향을 알 수 없고(스포일러 금지), 대화를 걸면 첫 대사로 드러난다.
export const COTTAGE_HERMIT_GIFT_EVENT = "evt_cottage_hermit_gift";
const cottageDispo = (site) => (site.disposition ||= cottageDisposition(site.id));
// 민가 하루 제한 기록 — S.roadsideInns 를 공유하되 저장 시 sanitize 가
// roadside_inn_ 접두사만 남기므로 다음에 다시 오면 초기화된다(가벼운 하루 한도).
const cottageRec = (siteId) => (S.roadsideInns[siteId] ||= { rumorDay: 0, errandDoneDay: 0 });

/** 지금 플레이어의 기력·내공·평판이 위장 도적을 눈치챌 만큼 예민한가. */
function playerSensesBandit() {
  const p = S.player;
  return cottageSensesBandit({
    energyFrac: (Number(p.energy) || 0) / Math.max(1, Number(p.maxEnergy) || 100),
    innerQi: Number(currentPlayerAxes().innerQi) || 0,
    standing: Number(p.standing) || 0,
  });
}

/** 인심 좋은 집: 따뜻한 밥·차 대접 (무료, 하루 1번). */
function cottageKindMeal(site) {
  const p = S.player;
  const rec = cottageRec(site.id);
  if (rec.kindMealDay === today()) {
    toast(`${site.name}: “오늘은 이미 배불리 대접했지요. 내일 또 들르시오.”`, 3400);
    return false;
  }
  rec.kindMealDay = today();
  advanceGameTime(COTTAGE_KIND_MEAL.gameMin);
  p.satietyUntil = Math.max(p.satietyUntil, S.gameMin + COTTAGE_KIND_MEAL.satietyMin);
  p.hp = Math.min(effMaxHp(), p.hp + COTTAGE_KIND_MEAL.hp);
  p.energy = Math.min(p.maxEnergy || 100, p.energy + COTTAGE_KIND_MEAL.energy);
  toast(`🍚 ${site.name}: “어서 오시오, 고단해 보이시네.” 따뜻한 밥과 차를 대접받았다. ` +
    `체력 +${COTTAGE_KIND_MEAL.hp}, 기력 +${COTTAGE_KIND_MEAL.energy}, 포만감 6시간`, 4600);
  return true;
}

/** 따뜻한 집·은둔 고수의 무료 휴식 (하루 1번). */
function cottageKindRest(site) {
  const p = S.player;
  const rec = cottageRec(site.id);
  if (rec.kindRestDay === today()) {
    toast(`${site.name}: “오늘은 이미 푹 쉬어 갔지요. 내일 또 오시오.”`, 3400);
    return false;
  }
  if (S.revenge && S.revenge.state === "fighting") {
    toast(`${site.name}: “바로 밖이 소란한데 어찌 쉬겠소.”`, 3400);
    return false;
  }
  rec.kindRestDay = today();
  advanceGameTime(COTTAGE_KIND_REST.gameMin);
  // 로드맵 24절: 민가 아랫목 단잠도 숙면 — 피로 0·숙면 버프
  sleepRestorePlayer(p, S.gameMin);
  toast(`🛏 ${site.name} 아랫목에서 ${COTTAGE_KIND_REST.gameMin / 60}시간 단잠을 잤다. ` +
    `체력·내공 가득, 피로 해소·숙면 버프 ${SLEEP_BUFF.minutes / 60}시간`, 4600);
  return true;
}

/** 경계심 강한 집주인 설득: 정파 평판이 높거나 은자를 건네면 한 번만 들어준다. */
function cottageWaryPersuade(site) {
  const p = S.player;
  const rec = cottageRec(site.id);
  if (rec.waryDay === today()) {
    toast(`${site.name}: “오늘은 한 번뿐이오. 어서 가시오!”`, 3400);
    return false;
  }
  const byStanding = p.standing >= COTTAGE_WARY_STANDING;
  if (!byStanding) {
    if (p.gold < COTTAGE_WARY_PAY) {
      toast(`민가 주인: “밤늦게 웬 낯선 이요! 비키시오!” 문전박대당했다. ` +
        `(은자 ${COTTAGE_WARY_PAY}냥·정파 평판 ${COTTAGE_WARY_STANDING}+ 중 하나면 설득할 수 있다)`, 4200);
      return false;
    }
    p.gold -= COTTAGE_WARY_PAY;
  }
  rec.waryDay = today();
  advanceGameTime(180);
  // 로드맵 24절: 헛간에서 몸을 녹인 지불/설득 휴식도 숙면 — 피로 0·숙면 버프
  sleepRestorePlayer(p, S.gameMin, { satietyMin: 240 });
  toast(byStanding
    ? `🛏 ${site.name}: “…정파의 이름이로군. 한 번만 들이겠소.” 헛간에서 몸을 녹였다. 체력·내공 가득, 피로 해소`
    : `💰 민가 주인: “…은자 ${COTTAGE_WARY_PAY}냥이라면 한 번만 들이지.” 헛간에서 몸을 녹였다. 체력·내공 가득, 피로 해소`, 4600);
  return true;
}

/** 은둔 고수/기연: 담백한 대화 뒤 짧은 가르침(무공 숙련 영구+) 또는 영약 선물 — 평생 1번. */
function cottageHermitTalk(site, npc) {
  if (npc?.memories?.includes(COTTAGE_HERMIT_GIFT_EVENT)) {
    toast(`${site.name}의 노인: “마음이 흔들리면 다시 오게. 차는 언제나 있네.”`, 4000);
    return false;
  }
  const st = martialState();
  const learned = Object.keys(st.learned || {});
  const focus = st.focus && st.learned?.[st.focus] ? st.focus : learned[0] || null;
  if (focus) {
    const art = martialArtById(focus);
    const res = applyMartialGain(focus, COTTAGE_HERMIT_XP, "teacher", "cottage_hermit");
    if (!res) {
      // 이미 최고 경지 — 대신 영약을 준다
      grantItem(COTTAGE_HERMIT_PILL, 1);
      toast(`🧘 은둔 고수: “네 무공은 이미 여기까지 왔구나.” 대신 영약을 내어 주었다. 회기단 1개`, 4400);
    } else {
      toast(`🧘 은둔 고수의 짧은 가르침: “호흡을 골반 아래로 가라앉혀라.” ` +
        `${art ? art.icon + art.name + " " : ""}숙련 +${Math.round(res.gained || 0)} (영구)`, 4800);
    }
  } else {
    grantItem(COTTAGE_HERMIT_PILL, 1);
    toast(`🧘 은둔 고수: “아직 무공은 이르니 이나 먹고 가게.” 영약 회기단 1개를 받았다`, 4600);
  }
  if (npc && !npc.memories.includes(COTTAGE_HERMIT_GIFT_EVENT))
    npc.memories.push(COTTAGE_HERMIT_GIFT_EVENT);
  if (npc) npc.line = "마음이 흔들리면 다시 오게. 차는 언제나 있네.";
  return true;
}

/** 위장 도적: 밥·잠자리를 받은 뒤 수면약·기습으로 돌변한다. */
function cottageBanditAmbush(site, via = "meal") {
  const p = S.player;
  site.revealed = true; site.ambushed = true;
  advanceGameTime(via === "rest" ? 40 : 15);
  p.satietyUntil = Math.max(p.satietyUntil, S.gameMin + 300);
  p.hp = Math.min(effMaxHp(), p.hp + 15);
  p.energy = Math.floor((p.maxEnergy || 100) * COTTAGE_BANDIT_DRAIN); // 수면약: 기력이 뚝
  playSfx("hit", 0.6);
  toast(via === "rest"
    ? `🛏 ${site.name}: “편히 쉬시오…” 눈이 스르르 감기더니 어라, 몸이 왜 이리… (기력 저하)`
    : `🍲 ${site.name}: 국을 비우자 어라, 몸이 왜 이리… (기력 저하)`, S.testMode ? 900000 : 2600);
  // 한 박자 늦게 "위장 도적이었다!" — 같은 틱에 두 토스트를 쓰면 앞 문구가 묻힌다.
  const warnLine = "⚠ 위장 도적이었다! 품에서 칼을 꺼내 든다 — 선제공격을 받았다!";
  const warn = () => toast(warnLine, S.testMode ? 900000 : 5600);
  if (typeof setTimeout === "function") setTimeout(warn, 650); else warn();
  const crew = S.npcs.filter((n) => n.roadsideInnId === site.id && !n.dead);
  for (const n of crew) {
    n.role = "bandit"; n.job = "bandit"; n.hostileT = 30; n.aggressor = false;
    n.decideT = 8; // 첫 8초는 즉시 항복·도주 재판단을 미룬다 — 기습의 한 방을 실제로 받는다
    n.maxHp = Math.max(n.maxHp, 50); n.hp = Math.max(n.hp, 45);
    n.line = "이제 와서 돌아갈 수는 없다!";
    if (!n.memories.includes(COTTAGE_AMBUSH_EVENT)) n.memories.push(COTTAGE_AMBUSH_EVENT);
  }
}

/** 정체를 간파하고 먼저 베는 선제공격 (상대 체력을 조금 깎아 둔 채 적대로). */
function cottageBanditStrikeFirst(site) {
  site.revealed = true; site.ambushed = true;
  const crew = S.npcs.filter((n) => n.roadsideInnId === site.id && !n.dead && !n.downed);
  toast(`⚔ 위장 도적의 정체를 간파하고 먼저 베었다!`, S.testMode ? 900000 : 4200);
  for (const n of crew) {
    n.role = "bandit"; n.job = "bandit"; n.hostileT = 30; n.aggressor = false;
    n.decideT = 8;
    n.maxHp = Math.max(n.maxHp, 50); n.hp = Math.min(n.hp, 38);
    n.line = "크윽…! 들켰나!";
    if (!n.memories.includes(COTTAGE_AMBUSH_EVENT)) n.memories.push(COTTAGE_AMBUSH_EVENT);
  }
}

/** 수상한 기색을 살폈을 때의 선택지 (선제공격·회피·모르는 척). */
function cottageBanditClue(site, npc, showMenu) {
  site.clueFound = true;
  const sharp = playerSensesBandit();
  toast(sharp
    ? `🔍 마당엔 말 두 필, 방 구석엔 피 묻은 자루… 주인의 웃음이 어색하게 굳었다. 눈썰미가 이를 읽었다 — 위장 도적이 틀림없다!`
    : `🔍 마당엔 말 두 필이 대기 중이고 방 구석엔 피 묻은 자루가 보인다. 심상치 않다…`, S.testMode ? 900000 : 4800);
  if (typeof showMenu === "function") {
    showMenu(`${site.name} — 수상한 기색이 느껴진다`, [
      { label: "⚔ 선제공격한다 (정체를 간파·기습)", fn: () => cottageBanditStrikeFirst(site) },
      { label: "🚪 조용히 빠져나간다", fn: () => toast(`🚪 수상한 기색을 눈치채고 ${site.name}를 조용히 빠져나왔다. 도적들은 눈치채지 못한 듯하다…`, 4200) },
      { label: "🍲 모르는 척 국을 먹어 본다", fn: () => cottageBanditAmbush(site, "meal") },
    ]);
  }
  return true;
}

/** 시골 민가 메뉴 (민가 NPC 전용). */
export function cottageMenuOptions(site, npc, showMenu = null) {
  const opts = [];
  const disp = cottageDispo(site);
  site.revealed = true; // 첫 대화로 성향이 드러난다 (이름표는 끝까지 중립)
  if (site.ambushed) {
    opts.push({ label: "⚔ 위장 도적이 칼을 들고 노려본다", fn: () =>
      toast("위장 도적의 칼날이 번뜩인다. 먼저 베어야 살아남는다!", 3200) });
    return opts;
  }
  if (disp === "kind") {
    opts.push({ label: `🍚 따뜻한 밥과 차 대접받기 (무료 · 체력+${COTTAGE_KIND_MEAL.hp}·기력+${COTTAGE_KIND_MEAL.energy}·포만감 6시간)`,
      fn: () => cottageKindMeal(site) });
    opts.push({ label: `🛏 무료 휴식 (${COTTAGE_KIND_REST.gameMin / 60}시간 · 체력+${COTTAGE_KIND_REST.hp}·기력 가득)`,
      fn: () => cottageKindRest(site) });
    opts.push({ label: "🗞 길가 소문 듣기", fn: () => hearRoadRumor(site) });
    opts.push({ label: "🧭 가까운 거점 길 묻기", fn: () => askRoadsideDirections(site, "guest") });
  } else if (disp === "wary") {
    opts.push({ label: `🗣 사정하며 설득하기 (정파 평판 ${COTTAGE_WARY_STANDING}+ 또는 은자 ${COTTAGE_WARY_PAY}냥)`,
      fn: () => cottageWaryPersuade(site) });
    opts.push({ label: "🚪 돌아간다 (문전박대)", fn: () =>
      toast(`${site.name} 주인: “밤늦게 웬 낯선 이요! 비키시오!” 쫓겨났다.`, 3600) });
  } else if (disp === "hermit") {
    opts.push({ label: "🧘 노인의 담백한 이야기를 듣고 가르침을 청한다", fn: () => cottageHermitTalk(site, npc) });
    opts.push({ label: "🍵 차 한 잔으로 몸을 녹인다 (무료 휴식)", fn: () => cottageKindRest(site) });
  } else if (disp === "bandit") {
    if (site.clueFound || playerSensesBandit()) {
      opts.push({ label: "⚔ 정체를 간파했다 — 선제공격", fn: () => cottageBanditStrikeFirst(site) });
      opts.push({ label: "🚪 조용히 빠져나간다", fn: () =>
        toast(`🚪 정체를 눈치채고 ${site.name}를 조용히 빠져나왔다.`, 3800) });
    } else {
      opts.push({ label: "🍲 따뜻한 국 한 그릇 (무료 · 포만감 5시간)", fn: () => cottageBanditAmbush(site, "meal") });
      opts.push({ label: "🛏 잠시 쉬어간다 (무료)", fn: () => cottageBanditAmbush(site, "rest") });
      opts.push({ label: "🔍 방 안을 둘러본다 (수상한 기색 살피기)", fn: () => cottageBanditClue(site, npc, showMenu) });
      opts.push({ label: "🚪 그냥 나간다", fn: () => toast(`민가 주인: “벌써 가시오? 길 조심하시오.”`, 3200) });
    }
  }
  return opts;
}

// ---------- 메뉴 옵션 (actions.js tryInteract에 붙인다) ----------

/** 주인·점소이·길손·민가 거주민 메뉴. 근무 시간 밖에는 숙박/운기 방만 연다. */
export function roadsideMenuOptions(npc, showMenu = null) {
  if (npc.cottageSiteId) {
    const cs = S.roadsideSites.find((s) => s.id === npc.cottageSiteId);
    return cs ? cottageMenuOptions(cs, npc, showMenu) : [];
  }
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
    id: s.id, kind: s.kind || "inn", name: s.name, worldX: Math.round(s.worldX),
    worldZ: Math.round(s.worldZ), y: +(s.y ?? 0).toFixed(2), staff: s.staffSpawned,
    staffCount: S.npcs.filter((n) => n.roadsideInnId === s.id).length,
    disposition: s.kind === "cottage" ? cottageDisposition(s.id) : null,
    outerRadius: beastShelterOuterRadius(s.kind || "inn"),
  }));
}
