// NPC에게 길 묻기 (2026-12-27 사용자 지시).
// 거점 안에서 역참 방향을 상시 표시하지 않는다. NPC에게 물어보면 각자
// 성격·직업·구역에 따라 다른 방식으로 알려준다: 방향+거리 / 랜드마크 기준 /
// 구역 분위기 / 대충 / 모름. 정보상(개방·하오문·점소이)은 정확하고 자세하며,
// 일부는 돈을 받는다. 답변은 실제 좌표 기반이라 거짓말이 되지 않되, 지식
// 수준이 낮은 NPC는 방위를 뭉뚱그리거나 모른다고 답한다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md). 게임 미러:
// src/game/directions.js (같은 알고리즘).
import { shortDistanceText } from "./distance.ts";

export interface DirectionPlace {
  id: string;
  name: string;
  x: number;
  z: number;
  /** inn/office/pharmacy/... 시설 종류 (메뉴 우선순위용) */
  facility?: string | null;
  zoneName?: string | null;
  zoneKind?: string | null;
}
export interface DirectionNpc {
  id: string;
  name: string;
  job?: string | null;
  role?: string | null;
  zoneKind?: string | null;
  x: number;
  z: number;
}
export type DirectionStyle =
  | "precise"    // 정보상: 방향+거리+랜드마크, 정확
  | "direction"  // 방향+거리
  | "landmark"   // 랜드마크 기준
  | "atmosphere" // 구역 분위기 기준
  | "vague"      // 대충 (방위만 뭉뚱그림)
  | "unknown";   // 모름
export interface DirectionAnswer {
  style: DirectionStyle;
  knows: boolean;
  text: string;
  /** 실제 방위각 (북=0, 시계방향, 라디안). 모름이면 null */
  bearing: number | null;
  /** 실제 거리(m) */
  dist: number;
  /** 답변 후 잠시 방향 힌트(가리키는 화살표)를 줘도 되는가 */
  hint: boolean;
  /** 길 안내 값(냥). 0이면 공짜 */
  cost: number;
}

/** 북=-z, 동=+x. 8방위 이름. */
export function bearingName(dx: number, dz: number): string {
  const names = ["북쪽", "북동쪽", "동쪽", "남동쪽", "남쪽", "남서쪽", "서쪽", "북서쪽"];
  const ang = Math.atan2(dx, -dz); // 북=0, 시계방향
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return names[idx];
}
/** 4방위로 뭉뚱그린 이름 (대충 아는 NPC용). 실제 방위에서 최대 45도 오차. */
export function coarseBearingName(dx: number, dz: number): string {
  if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? "동쪽" : "서쪽";
  return dz < 0 ? "북쪽" : "남쪽";
}
export function distPhrase(dist: number): string {
  if (dist < 8) return "바로 코앞";
  if (dist < 25) return "한 골목쯤";
  if (dist < 55) return "두세 골목";
  if (dist < 110) return "한참";
  return "꽤 멀리";
}

// 결정적 해시 (같은 NPC·같은 장소는 같은 지식 수준 — 재시작해도 일관)
function hash01(key: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 8) % 1000) / 1000;
}

const INFORMANT_JOBS = new Set(["informant", "beggar"]);
const LOCAL_EXPERT_JOBS = new Set([
  "waiter", "innkeeper", "station_keeper", "patrol", "officer", "clerk",
  "porter", "escort", "bureau_chief", "ally_master",
]);
/** 구역 분위기 표현 (구역 성격을 써 붙이지 않고 풍경으로 말한다). */
export const ZONE_ATMOSPHERE: Record<string, string> = {
  alley: "붉은 등롱이 줄지어 걸린 골목",
  orthodox: "청백 등이 걸리고 관졸이 오가는 거리",
  border: "사람이 북적이는 시전 거리",
  canal: "운하 물소리가 들리는 나루터 쪽",
  gate: "성문과 마방이 있는 쪽",
  residential: "민가가 조용한 골목",
  office: "관졸이 오가는 거리",
};

/**
 * NPC가 이 장소를 얼마나 아는가 (0~1).
 * 정보상·점소이·순찰은 거점 전체를 알고, 주민은 자기 구역만, 여행객은
 * 대개 모른다. 사파는 홍등가(alley), 무림인은 관아 거리(orthodox)에 밝다.
 */
export function directionKnowledge(npc: DirectionNpc, place: DirectionPlace): number {
  const job = npc.job || "";
  const jitter = hash01(`${npc.id}|${place.id}`) * 0.24 - 0.12;
  let base: number;
  if (INFORMANT_JOBS.has(job) || npc.role === "beggar") base = 0.97;
  else if (LOCAL_EXPERT_JOBS.has(job)) base = 0.9;
  else if (job === "traveler") base = 0.18;
  else if (job === "merchant" || job === "boatman") base = 0.72;
  else if (npc.role === "sapa" || job === "sapa" || job === "gambling_host" || job === "gisaeng")
    base = place.zoneKind === "alley" ? 0.92 : 0.45;
  else if (npc.role === "martial" || npc.role === "hero")
    base = place.zoneKind === "orthodox" ? 0.88 : 0.55;
  else base = 0.55; // 주민 등
  // 같은 구역이면 잘 알고, 다른 구역이면 덜 안다 (정보상은 예외)
  if (npc.zoneKind && place.zoneKind && !INFORMANT_JOBS.has(job)) {
    base += npc.zoneKind === place.zoneKind ? 0.22 : -0.18;
  }
  // 가까이 있는 장소는 대체로 안다
  const dist = Math.hypot(place.x - npc.x, place.z - npc.z);
  if (dist < 30) base += 0.25;
  else if (dist > 140) base -= 0.12;
  return Math.max(0, Math.min(1, base + jitter));
}

/** NPC 성격·직업에 따른 답변 방식. */
export function directionStyle(npc: DirectionNpc, place: DirectionPlace, knowledge: number): DirectionStyle {
  if (knowledge < 0.32) return "unknown";
  if (knowledge < 0.5) return "vague";
  const job = npc.job || "";
  if (INFORMANT_JOBS.has(job) || npc.role === "beggar") return "precise";
  if (job === "waiter" || job === "innkeeper" || job === "merchant" ||
      job === "boatman" || job === "restaurant_host" || job === "tea_host")
    return "landmark";
  if (npc.role === "sapa" || job === "sapa" || job === "gambling_host" || job === "gisaeng")
    return "atmosphere";
  if (job === "patrol" || job === "officer" || job === "clerk" ||
      job === "station_keeper" || job === "escort" || job === "porter")
    return "direction";
  // 주민 등은 해시로 방향/랜드마크를 가른다 (NPC마다 다르게)
  return hash01(`${npc.id}|style`) < 0.5 ? "direction" : "landmark";
}

/**
 * 길 안내 값. 정보상은 돈을 받고, 나머지는 공짜로 알려준다.
 * 개방 거지는 사문 제자에게 우대한다: 정식제자(rank 1+) 무료,
 * 외문제자 1냥, 외인 2냥. 하오문 정보상은 개방 제자라도 3냥이다.
 */
export function directionCost(npc: DirectionNpc, gaebangRank = -1): number {
  if (npc.job === "beggar" || npc.role === "beggar")
    return gaebangRank >= 1 ? 0 : gaebangRank === 0 ? 1 : 2;
  if (npc.job === "informant") return 3;
  return 0;
}

const UNKNOWN_LINES = [
  "글쎄, 이 동네 사람은 아니라서… 객잔 점소이한테 물어보시오.",
  "그건 잘 모르겠소. 개방 거지나 점소이가 빠삭하오.",
  "음, 들어는 봤는데 어디쯤인지는… 다른 사람에게 물어보시오.",
];

/**
 * 길 묻기 답변 생성. landmarks는 목적지 근처 랜드마크 후보(다른 이름 건물).
 * 좌표는 거점 로컬 좌표. from은 묻는 위치(플레이어/NPC 근처).
 */
export function answerDirections(
  npc: DirectionNpc,
  place: DirectionPlace,
  from: { x: number; z: number },
  landmarks: DirectionPlace[] = [],
  gaebangRank = -1,
): DirectionAnswer {
  const dx = place.x - from.x, dz = place.z - from.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  const knowledge = directionKnowledge(npc, place);
  const style = directionStyle(npc, place, knowledge);
  const cost = directionCost(npc, gaebangRank);
  const dir = bearingName(dx, dz);
  const near = landmarks
    .filter((l) => l.id !== place.id && l.name !== place.name)
    .map((l) => ({ l, d: Math.hypot(l.x - place.x, l.z - place.z) }))
    .filter(({ d }) => d <= 48)
    .sort((a, b) => a.d - b.d)[0]?.l;
  const zoneBit = place.zoneName ? `${place.zoneName} 쪽` : null;
  const atmo = place.zoneKind ? ZONE_ATMOSPHERE[place.zoneKind] : null;

  let text: string;
  switch (style) {
    case "unknown":
      text = UNKNOWN_LINES[Math.floor(hash01(`${npc.id}|${place.id}|u`) * UNKNOWN_LINES.length)];
      return { style, knows: false, text, bearing: null, dist, hint: false, cost: 0 };
    case "vague":
      text = dist < 8
        ? `${place.name}? 바로 이 근처일 텐데…`
        : `${place.name}이라… 아마 ${coarseBearingName(dx, dz)} 어딘가일 거요. 정확히는 모르겠소.`;
      break;
    case "precise":
      text = dist < 8
        ? `${place.name}은 바로 저기요. 코앞이니 금방 찾소.`
        : `${place.name}은 ${dir}으로 ${distPhrase(dist)}, 약 ${shortDistanceText(dist)}쯤이오.` +
          (near ? ` ${near.name} ${near.x <= place.x ? "동쪽" : "서쪽"} 옆이니 간판 보고 가시오.` : "") +
          (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "direction":
      text = dist < 8
        ? `${place.name}은 바로 저기 있소.`
        : `${dir}으로 ${distPhrase(dist)} 가면 ${place.name}이(가) 나오오.` +
          (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "landmark":
      text = dist < 8
        ? `${place.name}? 바로 저기잖소.`
        : near
          ? `${near.name} 아시오? 그 ${bearingName(place.x - near.x, place.z - near.z)} 옆이 ${place.name}이오. 여기서 ${dir}으로 ${distPhrase(dist)} 가면 되오.`
          : `${dir}으로 ${distPhrase(dist)} 가면 ${place.name} 간판이 보이오.` +
            (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "atmosphere":
      text = dist < 8
        ? `${place.name}? 바로 저기요, 저기.`
        : `${atmo ? `${atmo}으로` : `${dir}으로`} 가다 보면 ${place.name}이(가) 나오오. ${dir}으로 ${distPhrase(dist)}쯤이오.`;
      break;
  }
  return { style, knows: true, text, bearing, dist, hint: style !== "vague", cost };
}

/** 시설 우선순위 (길 묻기 메뉴에 먼저 보여줄 장소). */
const FACILITY_PRIORITY: Record<string, number> = {
  station: 0, inn: 1, office: 2, pharmacy: 3, smithy: 4, bureau: 5,
  restaurant: 6, tea: 7, shop: 8, pawn: 9, book: 10, shrine: 11,
  martial: 12, gate: 13,
};
/**
 * 길 묻기 메뉴용 장소 목록 정렬: 주요 시설 먼저, 그다음 가까운 순.
 * 같은 이름은 가장 가까운 하나만 남긴다.
 */
export function sortAskablePlaces(
  places: DirectionPlace[],
  from: { x: number; z: number },
  limit = 10,
): DirectionPlace[] {
  const seen = new Set<string>();
  return places
    .map((p) => ({ p, d: Math.hypot(p.x - from.x, p.z - from.z) }))
    .sort((a, b) =>
      (FACILITY_PRIORITY[a.p.facility || ""] ?? 20) - (FACILITY_PRIORITY[b.p.facility || ""] ?? 20) ||
      a.d - b.d)
    .filter(({ p }) => !seen.has(p.name) && seen.add(p.name))
    .slice(0, limit)
    .map(({ p }) => p);
}

export interface DirectionPlaceGroup {
  id: "landmark" | "facility" | "other" | "gate";
  title: string;
  places: DirectionPlace[];
}

const LANDMARK_FACILITIES = new Set(["shrine", "martial"]);
const LANDMARK_NAME = /(루|탑|각|궁|사|성|교|호|정|원|산|봉|암|관|대|문)$/;

/**
 * 길 묻기 스크롤 목록용 그룹 (2027-01-02 사용자 지시).
 * 예전에는 주요 시설 9곳만 보여줘 황학루 같은 명소가 목록에서 잘렸다.
 * 이제 이름 있는 장소를 전부, 명소·전각 → 주요 시설 → 그 밖의 장소 →
 * 성문 순으로 묶어 스크롤로 고르게 한다. 같은 이름은 가장 가까운 하나만.
 */
export function groupAskablePlaces(
  places: DirectionPlace[],
  from: { x: number; z: number },
): DirectionPlaceGroup[] {
  const nearestByName = new Map<string, { p: DirectionPlace; d: number }>();
  for (const p of places) {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    const prev = nearestByName.get(p.name);
    if (!prev || d < prev.d) nearestByName.set(p.name, { p, d });
  }
  const groups: Record<DirectionPlaceGroup["id"], { p: DirectionPlace; d: number }[]> = {
    landmark: [], facility: [], other: [], gate: [],
  };
  for (const entry of nearestByName.values()) {
    const f = entry.p.facility || "";
    if (f === "gate") groups.gate.push(entry);
    else if (LANDMARK_FACILITIES.has(f) ||
        (!(f in FACILITY_PRIORITY) && LANDMARK_NAME.test(entry.p.name)))
      groups.landmark.push(entry);
    else if (f in FACILITY_PRIORITY) groups.facility.push(entry);
    else groups.other.push(entry);
  }
  const byDist = (a: { d: number }, b: { d: number }) => a.d - b.d;
  groups.landmark.sort(byDist);
  groups.other.sort(byDist);
  groups.gate.sort(byDist);
  groups.facility.sort((a, b) =>
    (FACILITY_PRIORITY[a.p.facility || ""] ?? 20) -
      (FACILITY_PRIORITY[b.p.facility || ""] ?? 20) || a.d - b.d);
  const defs: [DirectionPlaceGroup["id"], string][] = [
    ["landmark", "🏯 명소·전각"],
    ["facility", "🏮 주요 시설"],
    ["other", "🧺 그 밖의 장소"],
    ["gate", "🚪 성문·출구"],
  ];
  return defs
    .map(([id, title]) => ({ id, title, places: groups[id].map(({ p }) => p) }))
    .filter((g) => g.places.length > 0);
}

export interface DirectionHub {
  id: string;
  name: string;
  /** 현재 위치 기준 월드 좌표 차이 (동=+x, 남=+z) */
  dx: number;
  dz: number;
  /** 실제 위경도 기준 거리 문구 (예: 약 220리) */
  distText: string;
  /** 도보 여정 시간 문구 */
  travelText?: string | null;
}

/**
 * 가까운 다른 거점 길 묻기 답변. 거점 안 NPC 지식 범위를 따른다:
 * 여행객은 모르고, 대충 아는 이는 방위만 뭉뚱그리며, 아는 이는
 * 방향·거리(리)·여정 시간을 말한다. 정보상 길값은 거점 안과 같다.
 */
export function answerHubDirections(
  npc: DirectionNpc,
  hub: DirectionHub,
  gaebangRank = -1,
): DirectionAnswer {
  const dist = Math.hypot(hub.dx, hub.dz);
  const place: DirectionPlace = {
    id: `hub:${hub.id}`, name: hub.name,
    x: npc.x + hub.dx, z: npc.z + hub.dz, facility: null,
  };
  const knowledge = directionKnowledge(npc, place);
  const style = directionStyle(npc, place, knowledge);
  const cost = directionCost(npc, gaebangRank);
  if (style === "unknown") {
    const text = UNKNOWN_LINES[
      Math.floor(hash01(`${npc.id}|${place.id}|u`) * UNKNOWN_LINES.length)];
    return { style, knows: false, text, bearing: null, dist, hint: false, cost: 0 };
  }
  const dir = bearingName(hub.dx, hub.dz);
  const text = style === "vague"
    ? `${hub.name}이라… 아마 ${coarseBearingName(hub.dx, hub.dz)} 어딘가일 거요. 정확히는 모르겠소.`
    : `${hub.name}은 여기서 ${dir}으로 ${hub.distText}` +
      (hub.travelText ? `, 걸어서 ${hub.travelText} 길이오.` : "이오.") +
      " 성문을 나가 관도를 따르면 되오.";
  return { style, knows: true, text, bearing: Math.atan2(hub.dx, -hub.dz),
    dist, hint: false, cost };
}
