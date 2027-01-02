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
/** 시골 민가(로드맵 22절, 2027-01-02 사용자 확정) 본관 크기(m). 초가/기와 소박한 집 —
 *  실내에 침상·낮은 탁자 하나가 들어가고 거주 NPC 1~2명이 산다. */
export const ROADSIDE_COTTAGE_SIZE = { w: 8.4, d: 6.2, h: 3.2 } as const;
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

export type RoadsideSiteKind = "cottage" | "inn" | "shrine" | null;

/**
 * 야외 건물 생성 비율(로드맵 22절, 2027-01-02 사용자 확정).
 * 예전에는 `객잔 3% + 폐사찰 3%`(1:1)라 폐사찰이 지나치게 흔했다.
 * 이제 민가 최다 > 객잔 중간 > 폐사찰 희귀 — 합 6.0%로 기존 야외 건물 밀도
 * (청크당 건물 수·프레임 비용)는 그대로 유지한다.
 */
export const ROADSIDE_SITE_RATES = {
  cottage: 0.038, // 시골 민가 — 가장 많다 (3.8%)
  inn: 0.017,     // 길가 객잔 — 중간 (1.7%)
  shrine: 0.005,  // 폐사찰 — 희귀 (0.5%)
} as const;
/** 세 종류 확률의 합(청크당 야외 건물이 설 확률). 기존 6% 유지. */
export const ROADSIDE_SITE_TOTAL_RATE = 0.06;
/** 누적 경계값: roll < 0.038 민가, < 0.055 객잔, < 0.06 폐사찰. */
export const ROADSIDE_SITE_CUTS = { cottage: 0.038, inn: 0.055, shrine: 0.06 } as const;

/**
 * 청크 단위 결정적 추첨. roll은 청크 해시에서 뽑은 [0,1) 값이라 같은 청크는
 * 언제나 같은 건물이다 (서라운드↔야외 연속성). 거점 근처·사막·설원에는
 * 서지 않는다. 민가 최다 > 객잔 중간 > 폐사찰 희귀(3.8% / 1.7% / 0.5%).
 */
export function roadsideSiteKind(
  roll: number, terrain: string, nearHub: boolean,
): RoadsideSiteKind {
  if (nearHub || terrain === "desert" || terrain === "snow") return null;
  if (roll < ROADSIDE_SITE_CUTS.cottage) return "cottage";
  if (roll < ROADSIDE_SITE_CUTS.inn) return "inn";
  if (roll < ROADSIDE_SITE_CUTS.shrine) return "shrine";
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
/** 종류별 부지 id — 민가·폐사찰은 객잔과 다른 접두사를 쓴다(세이브 객잔 기록과 섞이지 않게). */
export const roadsideSiteId = (kind: RoadsideSiteKind, cx: number, cz: number) =>
  kind === "cottage" ? `roadside_cottage_${cx}_${cz}`
    : kind === "shrine" ? `roadside_shrine_${cx}_${cz}`
    : `roadside_inn_${cx}_${cz}`;

/** 종류별 건물 치수. 알 수 없는 값은 민가 크기로 떨어뜨린다. */
export function roadsideSiteSize(kind: string | null) {
  if (kind === "inn") return ROADSIDE_INN_SIZE;
  if (kind === "shrine") return ROADSIDE_SHRINE_SIZE;
  return ROADSIDE_COTTAGE_SIZE;
}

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

// ---------- 시골 민가: 거주 NPC·성향 4종 (로드맵 22절) ----------
// 유저 확정 확률(인심 > 문전박대 > 위장 도적 > 은둔 고수): 65% / 22% / 11% / 2%.
export type CottageDisposition = "kind" | "wary" | "bandit" | "hermit";
export const COTTAGE_DISPOSITION_RATES: ReadonlyArray<{ id: CottageDisposition; pct: number }> = [
  { id: "kind", pct: 65 },
  { id: "wary", pct: 22 },
  { id: "bandit", pct: 11 },
  { id: "hermit", pct: 2 },
];
/**
 * 민가 성향 — 부지 id 해시의 0..99 버킷으로 결정적이다(같은 민가는 언제나 같은 성향).
 * 들어와 말을 걸거나 쉬기 전에는 이름표·외관으로 성향을 알 수 없다(스포일러 금지).
 */
export function cottageDisposition(siteId: string): CottageDisposition {
  const b = hashOf(`${siteId}|disposition`) % 100;
  if (b < 65) return "kind";
  if (b < 87) return "wary";
  if (b < 98) return "bandit";
  return "hermit";
}
/** 성향별 첫 인사(대화 메뉴 머리말). 이름표에는 쓰지 않는다. */
export const COTTAGE_GREETINGS: Record<CottageDisposition, string> = {
  kind: "어서 오시오, 고단해 보이시네.",
  wary: "밤늦게 웬 낯선 이요! 비키시오!",
  bandit: "어서 오시오! 먼 길 오셨는데 따뜻한 국 한 그릇 대접하겠소.",
  hermit: "…온 김에 차 한 잔하고 가겠는가.",
};
/** 민가 실내 거주 자리(건물 중심 기준, 문 +z). 중앙 통로 |x| < 1.3 안이라 가구와 겹치지 않는다. */
export const COTTAGE_SPOTS = {
  owner: { x: 0.5, z: -1.4 },
  ownerRest: { x: 0.8, z: -1.9 },
  second: { x: -1.5, z: 0.4 },
  secondRest: { x: -1.7, z: 0.95 },
} as const;
export interface CottageResidentDef {
  suffix: "owner" | "second";
  job: "farmer";
  /** 중립 이름(성향 스포일러 없음) */
  name: string;
  color: number;
  wander: number;
  spot: { x: number; z: number };
  rest: { x: number; z: number };
}
const COTTAGE_SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "신"] as const;
/** 민가 부지 이름(토스트·기록용). 같은 부지는 같은 이름이다. */
export function cottageSiteName(siteId: string): string {
  const h = hashOf(`${siteId}|residents`);
  return `${COTTAGE_SURNAMES[h % COTTAGE_SURNAMES.length]}씨네 초가`;
}
/** 거주 NPC 1~2명 — 결정적. 위장 도적은 무리라서 항상 2명이다. */
export function cottageResidents(siteId: string): CottageResidentDef[] {
  const h = hashOf(`${siteId}|residents`);
  const sur = (i: number) => COTTAGE_SURNAMES[i % COTTAGE_SURNAMES.length];
  const two = cottageDisposition(siteId) === "bandit" || ((h >>> 5) & 1) === 1;
  const out: CottageResidentDef[] = [{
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
/** 인심 좋은 집 대접: 따뜻한 밥·차(포만·체력·기력) */
export const COTTAGE_KIND_MEAL = { hp: 35, energy: 40, satietyMin: 360, gameMin: 20 } as const;
/** 인심 좋은 집 무료 휴식 */
export const COTTAGE_KIND_REST = { hp: 70, energy: 100, injury: 15, gameMin: 120 } as const;
/** 경계심 강한 집주인 설득: 은자 또는 정파 평판 기준 */
export const COTTAGE_WARY_PAY = 20;
export const COTTAGE_WARY_STANDING = 50;
/** 은둔 고수 가르침: 무공 숙련도 소량 영구 상승(익힌 무공이 없으면 회기단 선물) */
export const COTTAGE_HERMIT_XP = 30;
export const COTTAGE_HERMIT_PILL = "qi_pill";
/** 위장 도적 무리를 물리쳤을 때 찾는 숨겨둔 은자(냥) — 부지 id 결정적. */
export function cottageBanditStash(siteId: string): number {
  return 40 + (hashOf(`${siteId}|stash`) % 31);
}
/** 위장 도적의 수면약/기습: 선택한 식사·휴식 뒤 기력이 이 배율로 떨어진다. */
export const COTTAGE_BANDIT_DRAIN = 0.2;
/**
 * 눈썰미(내공·평판·기력) — 높으면 민가에 들어서는 순간 위장 도적의 어색한 기척을
 * 눈치챈다(선제공격·회피 선택지가 열린다). 내공 경지가 높거나(25+) 정파 평판이
 * 높거나(50+) 기력이 가득 찬 무인(기력 90%+ · 내공 12+)만 해당한다 — 발품을
 * 막 걸음한 길손은 대개 속아 수면약·기습을 당한다(일부러 둘러보는 단서 선택도 따로 있다).
 */
export const COTTAGE_SENSE = { energyFrac: 0.9, innerQi: 25, lowInnerQi: 12, standing: 50 } as const;
export function cottageSensesBandit(s: { energyFrac: number; innerQi: number; standing: number }): boolean {
  const e = Number(s.energyFrac) || 0;
  const q = Number(s.innerQi) || 0;
  const st = Number(s.standing) || 0;
  return q >= COTTAGE_SENSE.innerQi || st >= COTTAGE_SENSE.standing ||
    (e >= COTTAGE_SENSE.energyFrac && q >= COTTAGE_SENSE.lowInnerQi);
}

// ---------- 맹수 추격 중단: 피난처 안전 반경 차별화 (로드맵 22절) ----------
// 민가·객잔: 외곽 안전 반경(건물 반지름 + 11m)만 들어서도 불빛·사람 기척을 피해
//   맹수가 추격을 포기하고 물러난다.
// 폐사찰: 외곽만 가서는 물러나지 않고 계속 추격 — 지붕 아래 실내 안까지 들어가야
//   비로소 포기하고 문 밖에서 어슬렁거리다 돌아간다.
export const BEAST_SHELTER_MARGIN = 11; // 건물 벽 밖 불빛·기척이 미치는 거리(m)
export const BEAST_REFUGE_CALM_SEC = 5; // 포기한 맹수가 물러나는 시간(초)
export const BEAST_REFUGE_TOAST_CD = 12; // "물러났습니다" 토스트 쿨다운(초)
/** 건물 발자국 안(지붕 아래 실내)인가 — 벽 두께 0.35m 안쪽. */
export function roadsideFootprintInside(kind: string | null, dx: number, dz: number): boolean {
  const s = roadsideSiteSize(kind);
  return Math.abs(dx) <= s.w / 2 - 0.35 && Math.abs(dz) <= s.d / 2 - 0.35;
}
/** 맹수 추격을 포기시키는 외곽 안전 반경(m). 폐사찰은 0(외곽 없음 — 실내에만). */
export function beastShelterOuterRadius(kind: string | null): number {
  if (kind === "shrine") return 0;
  const s = roadsideSiteSize(kind);
  return Math.round((Math.hypot(s.w / 2, s.d / 2) + BEAST_SHELTER_MARGIN) * 100) / 100;
}
/** 플레이어가 이 피난처에서 맹수를 막아 주는 자리에 있는가. */
export function beastShelteredAt(kind: string | null, dist: number, inside: boolean): boolean {
  if (!kind) return false;
  if (kind === "shrine") return !!inside; // 폐사찰은 지붕 아래 실내에 들어가야
  if (inside) return true;
  return dist <= beastShelterOuterRadius(kind);
}
/** 이 짐승(행동 성향)이 피난처 때문에 추격을 포기하는가. 도망 짐승은 애초에 추격하지 않는다. */
export function beastRefugeRepels(
  kind: string | null, dist: number, inside: boolean, behavior: string,
): boolean {
  if (!kind || behavior === "flee") return false;
  return beastShelteredAt(kind, dist, inside);
}
/** 한국어 주격 조사(받침 있으면 이, 없으면 가). */
export function subjectJosa(word: string): string {
  const s = String(word || "");
  if (!s) return "이";
  const c = s.charCodeAt(s.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return "가";
  return (c - 0xac00) % 28 === 0 ? "가" : "이";
}
/** 야외 민가·객잔 거주 NPC 이름표가 보이는 문 앞 반경(m) — 문턱에 바짝 다가가면 보인다. */
export const ROADSIDE_DOOR_LABEL_RANGE = 1.8;
/**
 * 야외 건물(민가·객잔) 거주 NPC 이름표 가시성 (2027-01-02).
 * dx·dz = 플레이어 − 부지 중심(로컬, 문은 +z 정면 중앙). 실내(발자국 안)에 들어왔거나
 * 문 앞 문턱까지 바짝 다가갔을 때만 보여, 밖에서 건물 간판 위로 이름표가 비쳐 보이지 않게 한다.
 * kind 가 null 이면(부지 없음) 항상 보인다.
 */
export function roadsideResidentLabelVisible(kind: string | null, dx: number, dz: number): boolean {
  if (!kind) return true;
  if (roadsideFootprintInside(kind, dx, dz)) return true;
  const s = roadsideSiteSize(kind);
  return Math.hypot(dx, dz - s.d / 2) <= ROADSIDE_DOOR_LABEL_RANGE;
}
/** 맹수가 피난처 불빛·기척에 물러날 때의 토스트 1줄. */
export function beastRepelLine(kind: string | null, animalName: string): string | null {
  const n = `${animalName}${subjectJosa(animalName)}`;
  if (kind === "cottage") return `🏠 민가 불빛에 ${n} 물러났습니다.`;
  if (kind === "inn") return `🏮 객잔 불빛에 ${n} 물러났습니다.`;
  if (kind === "shrine") return `🏚 폐사찰 지붕 아래로 들어서자 ${n} 문 밖에서 물러났습니다.`;
  return null;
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
