// NPC 시간대 일과 (docs/npc-schedule.md, spec-review 우선순위 4번).
// 직업·역할·구역으로 일과 프로필을 정하고, 게임 시간(코어 time.ts의
// 새벽/아침/낮/황혼/밤 구간과 같은 기준)으로 지금 무엇을 하는지 판정한다.
// 순수 로직만 둔다: 앵커 좌표 산출·이동은 게임 레이어(src/game/schedule.js)가
// 레이아웃 데이터(구역·길)를 보고 결정한다. 규칙은 게임 미러와 동일해야 한다.
import { clockOf } from "./time.ts";

export type DayPhase = "새벽" | "아침" | "낮" | "황혼" | "밤";
export type ScheduleActivity =
  | "work"      // 일터(가게·관아·객잔 등 원래 자리)
  | "patrol"    // 순찰 동선 (밤에도 돈다)
  | "leisure"   // 시전·객잔 거리에서 쉬기/장보기/저녁
  | "nightlife" // 홍등가에서 활동
  | "home"      // 주거 골목의 집 근처
  | "rest";     // 일터 숙소·객잔 방에서 쉼 (자리 자체는 일터 근처)

export type ScheduleProfile =
  | "shopkeeper" | "shopkeeper_night" | "smith" | "pharmacist" | "innkeeper" | "waiter"
  | "restaurant" | "tea" | "gisaeng" | "gambling" | "informant"
  | "officer" | "official" | "clerk" | "patrol" | "escort" | "porter"
  | "boatman" | "resident" | "resident_night" | "traveler" | "beggar" | "sapa" | "martial"
  | "guard" | "wanted" | "station" | "shrine";

export interface ScheduleNpcInfo {
  id?: string; name?: string; job?: string | null; role?: string;
  zoneKind?: string | null;
}

/** [시작 시각(시), 활동] 구간 표. 0시부터 시작해 다음 구간 전까지 이어진다. */
type Segments = [number, ScheduleActivity][];
export const SCHEDULE_SEGMENTS: Record<ScheduleProfile, Segments> = {
  // 상인은 낮에 가게, 황혼에 문 닫고 저녁, 밤늦게 귀가
  shopkeeper: [[0, "home"], [7, "work"], [19, "leisure"], [21, "home"]],
  // 상인 일부는 문 닫고 홍등가로 간다 (id 해시로 결정, 아래 profileFor)
  shopkeeper_night: [[0, "home"], [7, "work"], [19, "nightlife"], [22, "home"]],
  smith: [[0, "home"], [7, "work"], [18, "leisure"], [20, "home"]],
  pharmacist: [[0, "home"], [6, "work"], [19, "leisure"], [21, "home"]],
  // 객잔은 밤늦게까지: 주인·점소이는 23시까지 일하고 객잔에서 쉰다
  innkeeper: [[0, "rest"], [6, "work"], [23, "rest"]],
  waiter: [[0, "rest"], [6, "work"], [23, "rest"]],
  restaurant: [[0, "home"], [7, "leisure"], [10, "work"], [22, "home"]],
  tea: [[0, "home"], [8, "work"], [21, "home"]],
  // 홍등가는 밤에 활발하다: 기녀·정보상은 황혼부터 새벽 2시까지
  gisaeng: [[0, "work"], [2, "home"], [17, "work"]],
  gambling: [[0, "work"], [2, "home"], [12, "work"]],
  informant: [[0, "work"], [2, "home"], [17, "work"]],
  // 관아는 밤에 한산하다: 서리는 황혼에 퇴근, 관졸 두목은 초저녁 순찰 뒤 귀가.
  // 순찰 관졸·문지기는 밤에도 돈다.
  officer: [[0, "home"], [7, "work"], [18, "patrol"], [22, "home"]],
  official: [[0, "home"], [7, "work"], [18, "leisure"], [21, "home"]],
  clerk: [[0, "home"], [7, "work"], [17, "leisure"], [19, "home"]],
  patrol: [[0, "patrol"]],
  guard: [[0, "patrol"]],
  escort: [[0, "home"], [7, "work"], [18, "leisure"], [22, "home"]],
  porter: [[0, "home"], [6, "work"], [18, "leisure"], [21, "home"]],
  boatman: [[0, "home"], [6, "work"], [18, "leisure"], [21, "home"]],
  // 주민은 아침·낮에 시전으로 나와 장을 보고, 황혼이 지나면 집으로
  resident: [[0, "home"], [7, "leisure"], [19, "home"]],
  // 주민 일부는 밤 올빼미: 황혼부터 홍등가, 23시에 귀가
  resident_night: [[0, "home"], [7, "leisure"], [17, "nightlife"], [23, "home"]],
  // 여행객은 낮에 길을 다니고 저녁은 객잔 거리, 밤은 객잔에서 쉰다
  traveler: [[0, "rest"], [7, "work"], [17, "leisure"], [22, "rest"]],
  beggar: [[0, "home"], [6, "work"], [19, "leisure"], [22, "home"]],
  // 사파 왈패는 낮엔 제 구역, 황혼부터 홍등가로 몰린다
  sapa: [[0, "nightlife"], [2, "home"], [10, "work"], [17, "nightlife"]],
  martial: [[0, "rest"], [6, "work"], [18, "leisure"], [22, "rest"]],
  wanted: [[0, "nightlife"], [3, "home"], [12, "home"], [19, "nightlife"]],
  station: [[0, "rest"], [6, "work"], [22, "rest"]],
  shrine: [[0, "rest"], [6, "work"], [18, "leisure"], [20, "rest"]],
};

const hashOf = (str: string) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** 직업·역할 → 일과 프로필. 이벤트 전용 역할(도적·복수자)은 일과 없음(null). */
export function scheduleProfileFor(npc: ScheduleNpcInfo): ScheduleProfile | null {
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

export interface ScheduleState {
  profile: ScheduleProfile;
  phase: DayPhase;
  hour: number;
  activity: ScheduleActivity;
  /** 일터에서 근무 중인가 (상점·시설 서비스 가능 조건) */
  onDuty: boolean;
  /** 의뢰를 내줄 수 있는 상태인가 (집·휴식 중이면 아님) */
  available: boolean;
}

/** 게임 분 → 이 NPC의 지금 일과. 시간대 판정은 clockOf와 통일한다. */
export function scheduleAt(npc: ScheduleNpcInfo, gameMin: number): ScheduleState | null {
  const profile = scheduleProfileFor(npc);
  if (!profile) return null;
  const clock = clockOf(gameMin);
  const segments = SCHEDULE_SEGMENTS[profile];
  let activity = segments[0][1];
  for (const [fromHour, act] of segments)
    if (clock.hour >= fromHour) activity = act;
  return {
    profile, phase: clock.phase, hour: clock.hour, activity,
    onDuty: activity === "work" || activity === "patrol",
    available: activity !== "home" && activity !== "rest",
  };
}

/** 의뢰인 가용성: 집에 있거나 쉬는 중이면 새 의뢰를 내지 않는다. */
export function questGiverAvailable(npc: ScheduleNpcInfo, gameMin: number): boolean {
  const s = scheduleAt(npc, gameMin);
  return s ? s.available : true; // 일과 없는 역할은 기존대로
}

// ---------- 상점 영업 시간 ----------
export type ShopKind = "general" | "pharmacy" | "smithy" | "inn"
  | "pawn" | "cloth" | "book" | "blackmarket";
/** [여는 시각, 닫는 시각] (시). 닫는 시각이 여는 시각보다 작으면 자정을 넘긴다. */
export const SHOP_HOURS: Record<ShopKind, [number, number]> = {
  general: [7, 19], pharmacy: [6, 19], smithy: [7, 18], inn: [6, 23],
  pawn: [8, 19], cloth: [7, 19], book: [7, 19], blackmarket: [17, 2],
};
export function shopOpenAt(shop: ShopKind, gameMin: number): boolean {
  const [open, close] = SHOP_HOURS[shop];
  const hour = clockOf(gameMin).hour;
  return open <= close ? hour >= open && hour < close
    : hour >= open || hour < close;
}
export function shopHoursLabel(shop: ShopKind): string {
  const [open, close] = SHOP_HOURS[shop];
  return `${open}시~${close}시`;
}
/**
 * 지금 이 NPC와 거래할 수 있는가: 상점 영업 시간 안이고 주인도 근무 중이어야
 * 한다. 주루·다루 주인은 객잔 영업 시간 안에서도 자기 근무 시간에만 판다.
 */
export function canTradeAt(npc: ScheduleNpcInfo, shop: ShopKind, gameMin: number): boolean {
  if (!shopOpenAt(shop, gameMin)) return false;
  const s = scheduleAt(npc, gameMin);
  return s ? s.onDuty : true;
}

/** 활동별 대사. 근무 중이면 null(기존 대사 사용), 그 외에는 시간대 대사. */
export function scheduleLine(npc: ScheduleNpcInfo, gameMin: number): string | null {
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

/** 일과 구간 표 검증 (0시 시작·시각 오름차순). 오류 메시지 배열 반환. */
export function validateSchedules(): string[] {
  const errors: string[] = [];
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
