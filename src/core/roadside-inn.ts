// 길가 객잔 확장 + 건물 규모 상향 계획 (docs/roadside-inn.md, spec-review 17번).
// 거점 밖 야외 청크에 드물게 서던 장식용 "길가 객잔"을 주인·점소이가 상주하고
// 앉아 식사하고, 숙박/운기조식 방에서 습격 없이 밤을 보낼 수 있는 정보·의뢰
// 거점으로 만든다. 이 모듈은 순수 규칙만 둔다: 어느 청크에 객잔이 서는가,
// 가격·숙박 시간·의뢰 종류·정보 우선순위·건물 배율 계획. 메시/NPC 스폰과
// 메뉴 실행은 게임 레이어(src/game/roadside-inn.js, actions.js)가 담당하고
// 규칙 수치는 이 파일과 미러를 유지한다 (하네스 패리티 검사).

/** 길가 객잔 본관 크기(m). 기존 장식 건물 7x5x3.2에서 키웠다 (실내에 탁자
 *  3개·카운터·침상이 들어가고 앉을 자리가 생기는 최소 크기). */
export const ROADSIDE_INN_SIZE = { w: 11, d: 8, h: 3.8 } as const;
/** 폐사찰(탐색 포인트)도 함께 키운 크기. */
export const ROADSIDE_SHRINE_SIZE = { w: 8.5, d: 6, h: 3.4 } as const;
/** 객잔 안전 반경(m): 이 안에서는 새 길 위 사건이 생기지 않고 복수자가
 *  들어오지 못한다. 숙박 중 습격 없음 보장의 공간 기준이다. */
export const ROADSIDE_INN_SAFE_RADIUS = 14;
/** 주인·점소이 NPC 메시를 세우는/치우는 거리(m). 시야 밖에서만 치운다. */
export const ROADSIDE_INN_SPAWN_RADIUS = 90;
export const ROADSIDE_INN_DROP_RADIUS = 130;

/** 서비스 가격(냥). 식사·술·정보는 거점 객잔과 같은 값을 쓴다. */
export const ROADSIDE_INN_PRICES = {
  meal: 15, wine: 12, info: 10, lodging: 25, meditationRoom: 20,
} as const;
/** 운기조식 방 이용 시간(게임 분)과 지정 무공 숙련 상승. */
export const MEDITATION_ROOM_MIN = 120;
export const MEDITATION_ROOM_XP = 15;
/** 자리 잡고 식사하면 이만큼 게임 시간이 흐른다 (앉아서 먹는 시간). */
export const SEATED_MEAL_MIN = 30;

// ---------- 어느 청크에 서는가 ----------

export type RoadsideSiteKind = "inn" | "shrine" | null;

/**
 * 청크 단위 결정적 추첨. roll은 청크 해시에서 뽑은 [0,1) 값이라 같은 청크는
 * 언제나 같은 건물이다 (서라운드↔야외 연속성). 거점 근처·사막·설원에는
 * 서지 않는다. 확률은 기존 장식 건물과 같다: 객잔 3% + 폐사찰 3%.
 */
export function roadsideSiteKind(
  roll: number, terrain: string, nearHub: boolean,
): RoadsideSiteKind {
  if (nearHub || terrain === "desert" || terrain === "snow") return null;
  if (roll < 0.03) return "inn";
  if (roll < 0.06) return "shrine";
  return null;
}

const hashOf = (str: string) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** 객잔 고유 id. 청크 좌표가 곧 정체성이라 세이브 없이도 같은 객잔이다. */
export const roadsideInnId = (cx: number, cz: number) => `roadside_inn_${cx}_${cz}`;

const INN_NAMES = [
  "청풍객잔", "망월객잔", "송림객잔", "귀래객잔", "일엽객잔", "장풍객잔",
  "백운객잔", "노송객잔", "청류객잔", "안가객잔", "취월객잔", "행운객잔",
] as const;
const OWNER_NAMES = [
  "객잔 주인 노대", "객잔 주인 왕씨", "객잔 주인 진씨", "객잔 주인 유씨",
  "객잔 주인 조씨", "객잔 주인 한씨",
] as const;
const WAITER_NAMES = [
  "점소이 소칠", "점소이 아복", "점소이 삼돌", "점소이 소만",
] as const;
const GUEST_NAMES = [
  "길손 무인", "길손 행상", "길손 서생", "길손 표사",
] as const;

/** 객잔 이름·상주 NPC 이름은 id 해시로 결정적이다 (같은 객잔은 같은 주인). */
export function roadsideInnNames(siteId: string) {
  const h = hashOf(siteId);
  return {
    inn: INN_NAMES[h % INN_NAMES.length],
    owner: OWNER_NAMES[(h >>> 4) % OWNER_NAMES.length],
    waiter: WAITER_NAMES[(h >>> 8) % WAITER_NAMES.length],
    guest: GUEST_NAMES[(h >>> 12) % GUEST_NAMES.length],
  };
}

/**
 * 실내 자리 오프셋(건물 중심 기준, 문은 +z). 열린 건물 가구 배치
 * (hub-templates openBuilding inn: 카운터 z=-d/2+1.15, 탁자 3개, 침상)와
 * 같은 좌표계를 쓴다. 그래픽 트랙이 가구 배치를 바꾸면 여기도 맞춰야 한다.
 */
export const ROADSIDE_INN_SPOTS = {
  owner: { x: -2.4, z: -3.35 },     // 카운터 뒤
  waiter: { x: 1.8, z: 0.9 },       // 탁자 사이 (서빙 동선)
  guest: { x: 2.2, z: 0.4 },        // 동쪽 탁자 서쪽 의자 (앉은 길손)
  ownerRest: { x: -3.4, z: -2.6 },  // 밤 휴식 (서쪽 안쪽)
  waiterRest: { x: 3.3, z: -1.4 },  // 밤 휴식 (침상 곁)
  guestRest: { x: 2.2, z: 0.4 },    // 길손은 밤에도 탁자 곁에서 쉰다
  bedside: { x: 3.35, z: -2.45 },   // 숙박 후 일어나는 자리 (침상 옆)
  meditation: { x: -3.6, z: -1.2 }, // 운기조식 방 자리 (서쪽 안쪽)
  seats: [                          // 앉아서 식사하는 자리 (의자 위치+바라보는 방향)
    { x: -2.2, z: 0.4, yaw: -Math.PI / 2 },
    { x: 4.1, z: 0.4, yaw: -Math.PI / 2 },
    { x: 0.95, z: 2.3, yaw: -Math.PI / 2 },
  ],
} as const;

// ---------- 상주 NPC 자리·일과 (부지 지면 높이) ----------

export interface RoadsideAnchor {
  x: number; y: number; z: number; zoneKind: null;
}
export interface RoadsideStaffDef {
  suffix: "owner" | "waiter" | "guest";
  job: string;
  name: string;
  color: number;
  wander: number;
  line: string;
  /** 스폰 자리 (부지 지면 높이 siteY) */
  pos: RoadsideAnchor;
  /** 일과 앵커 — 모두 siteY 높이 */
  anchors: {
    work: RoadsideAnchor; rest: RoadsideAnchor; home: RoadsideAnchor;
    leisure: RoadsideAnchor; nightlife: RoadsideAnchor; patrol: RoadsideAnchor;
  };
}

/**
 * 길가 객잔 상주 NPC(주인·점소이·길손)의 자리와 일과 앵커를 부지 지면 높이
 * siteY 로 계산한다. 야외 지형은 0m 가 아니라 2~15m (산간은 그 이상)라 y=0 으로
 * 두면 NPC 가 묻힌 객잔의 지붕 위나 땅속에 선다 (2027-01-01 제보).
 */
export function roadsideStaffPlan(
  site: { id: string; name?: string; x: number; z: number; y?: number },
): RoadsideStaffDef[] {
  const siteY = site.y ?? 0;
  const names = roadsideInnNames(site.id);
  const anchor = (spot: { x: number; z: number }): RoadsideAnchor =>
    ({ x: site.x + spot.x, z: site.z + spot.z, y: siteY, zoneKind: null });
  const defs = [
    { suffix: "owner" as const, name: names.owner, job: "innkeeper", color: 0x8a6a2e,
      spot: ROADSIDE_INN_SPOTS.owner, rest: ROADSIDE_INN_SPOTS.ownerRest,
      wander: 0.35, line: `어서 오시오. ${site.name ?? "객잔"}이오. 방도 있고, 길 소식도 있소.` },
    { suffix: "waiter" as const, name: names.waiter, job: "waiter", color: 0x5a7a4a,
      spot: ROADSIDE_INN_SPOTS.waiter, rest: ROADSIDE_INN_SPOTS.waiterRest,
      wander: 1.5, line: "객관님, 무엇을 드시겠습니까? 앉으실 자리도 있습죠." },
    { suffix: "guest" as const, name: names.guest, job: "traveler", color: 0x7a6a8a,
      spot: ROADSIDE_INN_SPOTS.guest, rest: ROADSIDE_INN_SPOTS.guestRest,
      wander: 0.3, line: "길이 험해 여기서 쉬는 중이오. 소문이나 나눕시다." },
  ];
  return defs.map((d) => {
    const work = anchor(d.spot), rest = anchor(d.rest);
    return {
      suffix: d.suffix, job: d.job, name: d.name, color: d.color,
      wander: d.wander, line: d.line, pos: { ...work },
      anchors: { work, rest, home: rest, leisure: work, nightlife: work, patrol: work },
    };
  });
}

// ---------- 숙박 / 운기조식 방 ----------

const DAY_MIN = 1440;
/** 숙박 접수 시간대(시): 오후 4시부터 새벽 6시 전까지. 낮에는 운기 방을 쓴다. */
export const LODGING_CHECKIN = { fromHour: 16, toHour: 6 } as const;
/** 기상 시각(시). 숙박은 다음 날 아침 7시에 일어난다. */
export const LODGING_WAKE_HOUR = 7;

export interface RestPlan {
  ok: boolean;
  reason?: string;
  /** 일어나는 게임 분 (ok일 때) */
  wakeGameMin: number;
  /** 흐르는 게임 분 */
  durationMin: number;
}

/**
 * 숙박 계획: 접수 시간대에만 받고, 다음 아침 7시에 일어난다.
 * 새벽에 들면 그날 아침 7시 기상이라 짧게 자는 대신 값은 같다.
 */
export function lodgingPlan(gameMin: number): RestPlan {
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

/** 운기조식 방 계획: 시간대 무관 2시간. */
export function meditationRoomPlan(gameMin: number): RestPlan {
  return { ok: true, wakeGameMin: Math.floor(gameMin) + MEDITATION_ROOM_MIN,
    durationMin: MEDITATION_ROOM_MIN };
}

/**
 * 휴식 중 습격 없음 보장 규칙: 복수 도래 시각이 휴식 구간에 걸리면
 * 기상 후 2시간으로 미룬다. 객잔 안에서는 복수자가 들어오지 못한다.
 * 미룰 필요가 없으면 null.
 */
export function deferredRevengeDue(
  dueGameMin: number | null, wakeGameMin: number,
): number | null {
  if (dueGameMin === null || dueGameMin > wakeGameMin) return null;
  return wakeGameMin + 120;
}

// ---------- 간단 의뢰 (정보·의뢰 거점) ----------

export type RoadsideErrandKind =
  | "parcel"           // 가까운 거점까지 보따리 전달
  | "supply_ration"    // 건량 납품
  | "supply_medicine"  // 금창약 납품
  | "bandit_watch";    // 근처 녹림이 물러나게 하기

export interface RoadsideErrandDef {
  kind: RoadsideErrandKind;
  title: string;
  itemId: string | null;
  itemCount: number;
  rewardGold: number;
  rewardCredit: number;
  rewardStanding: number;
}

export const ROADSIDE_ERRANDS: Record<RoadsideErrandKind, RoadsideErrandDef> = {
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

/**
 * 오늘 이 객잔의 의뢰 종류. 객잔+날짜 해시로 결정적이라 같은 날 다시 와도
 * 같은 의뢰다. 근처에 녹림이 실제로 있으면 그게 우선이다 (길 위 사건 연결).
 */
export function roadsideErrandKind(
  siteId: string, day: number, banditsNear: boolean,
): RoadsideErrandKind {
  if (banditsNear) return "bandit_watch";
  const pool: RoadsideErrandKind[] = ["parcel", "supply_ration", "supply_medicine"];
  return pool[hashOf(`${siteId}|errand|${day}`) % pool.length];
}

// ---------- 정보 거래 ----------

export type RoadsideInfoKind =
  | "accusation" | "trace" | "revenge" | "bandits" | "caravan" | "rumor" | "roads";

export interface RoadsideInfoContext {
  accused: boolean;
  tracePending: boolean;
  revengeComing: boolean;
  banditsNear: boolean;
  caravanNear: boolean;
  rumorSpread: boolean;
}

/** 점소이 정보 우선순위: 내게 닥친 일부터, 없으면 길 소식, 없으면 길 안내. */
export function roadsideInfoKind(ctx: RoadsideInfoContext): RoadsideInfoKind {
  if (ctx.accused) return "accusation";
  if (ctx.tracePending) return "trace";
  if (ctx.revengeComing) return "revenge";
  if (ctx.banditsNear) return "bandits";
  if (ctx.caravanNear) return "caravan";
  if (ctx.rumorSpread) return "rumor";
  return "roads";
}

// ---------- 객잔 상태 세이브 정리 ----------

export interface RoadsideInnRecord {
  rumorDay: number;      // 길 소문을 들은 날 (하루 1회 무료)
  errandDoneDay: number; // 의뢰를 마친 날 (하루 1건)
}
export type RoadsideInnState = Record<string, RoadsideInnRecord>;

export interface RoadsideErrandState {
  siteId: string;
  kind: RoadsideErrandKind;
  day: number;
  targetHubId: string | null;
  targetName: string | null;
  banditEventId: string | null;
}

/** 구버전 세이브(객잔 상태 없음)는 빈 상태로, 깨진 기록은 걸러 낸다. */
export function sanitizeRoadsideInns(raw: unknown): RoadsideInnState {
  const out: RoadsideInnState = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const [id, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (!id.startsWith("roadside_inn_")) continue;
    if (typeof rec !== "object" || rec === null) continue;
    const r = rec as Record<string, unknown>;
    const num = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : 0;
    out[id] = { rumorDay: num(r.rumorDay), errandDoneDay: num(r.errandDoneDay) };
  }
  return out;
}

export function sanitizeRoadsideErrand(raw: unknown): RoadsideErrandState | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.siteId !== "string" || !e.siteId.startsWith("roadside_inn_"))
    return null;
  if (typeof e.kind !== "string" || !(e.kind in ROADSIDE_ERRANDS)) return null;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    siteId: e.siteId,
    kind: e.kind as RoadsideErrandKind,
    day: typeof e.day === "number" && Number.isFinite(e.day) ? Math.floor(e.day) : 0,
    targetHubId: str(e.targetHubId),
    targetName: str(e.targetName),
    banditEventId: str(e.banditEventId),
  };
}

// ---------- 건물 규모 상향 계획 (docs/roadside-inn.md 검토 결과) ----------

export interface BuildingScaleEntry {
  kind: string;
  /** 평면 배율 (가로·세로 공통). 높이는 별도로 소폭만 올린다. */
  scale: number;
  /** 이번 작업에서 실제로 적용했는가 */
  applied: boolean;
  note: string;
}

/**
 * 건물 종류별 배율 결정. 핵심 제약: 레이아웃 도시(항주·낙양·개봉)는 블록
 * 셀(약 10m)에 건물이 이미 꽉 차 있어(가로 상한 셀-1.6m) 제자리에서 키우면
 * 길·이웃 건물과 겹친다. 1.25배면 셀 12.5m가 필요해 같은 bounds에서는
 * 건물 수가 약 36% 줄거나 bounds가 25% 커져야 한다. 그래서 도시 레이아웃은
 * 재생성+그래픽 트랙(지붕 비례·실내 가구·에셋 스케일) 조율 뒤로 미루고,
 * 여유가 있는 길가 건물·템플릿 거점부터 적용한다.
 */
export const BUILDING_SCALE_PLAN: BuildingScaleEntry[] = [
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

/** 배율 적용 크기 (소수 1자리). 계획표 수치 검증용. */
export function scaledBuildingSize(w: number, d: number, scale: number) {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { w: r1(w * scale), d: r1(d * scale) };
}
