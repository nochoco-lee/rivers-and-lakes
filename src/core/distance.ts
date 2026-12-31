// distance.ts — 무협 거리 단위 순수 계산 (리·시진·반나절·며칠 길·보·장·척)
// 사용자 지시(2026-12-31, [#4620]·[#4925]): "미터로 표시하지 말고, 무협세계관에
// 맞는 단위와 실제 중국 거리 기반으로 대답하게 해줘. 600m 이러면 세계관이 너무
// 작아보여." → data/geography.json의 실제 위경도(lon/lat)를 하버사인으로 재서
// 두 거점(또는 월드 좌표를 위경도로 투영한 지점) 사이의 실제 중국 거리를
// 리(里, 1리 = 0.5km)와 여정 시간(시진·반나절·며칠 길)으로 말한다.
// 내부 물리·충돌·반경 계산의 m 숫자는 그대로 둔다 — 플레이어에게 보이는
// 대사·안내·지도·UI 문구만 이 모듈을 쓴다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md). 게임 미러:
// src/game/distance.js (같은 알고리즘 — 테스트가 대조한다).

export interface LonLat { lon: number; lat: number }
export interface GeoFrame {
  origin: LonLat;
  worldScaleMetersPerDegree: number;
}

export const EARTH_RADIUS_KM = 6371;
// 전통 1리(里) ≈ 0.5km. 중국 도량형을 깔끔하게 500m로 잡는다.
export const KM_PER_LI = 0.5;
// 도보: 한 시진(2시간)에 약 10리, 하루(6~8시진 걷는 셈) 약 70리 (60~80리).
export const LI_PER_SHICHEN_WALK = 10;
export const LI_PER_DAY_WALK = 70;
// 말·마차: 도보의 2.2배 — 한 시진 약 22리, 하루 약 150리.
export const LI_PER_SHICHEN_HORSE = 22;
export const LI_PER_DAY_HORSE = 150;
// 근거리 단위: 1척 ≈ 0.33m, 1보 ≈ 1.5m, 1장 ≈ 3.3m.
export const CHI_METERS = 0.33;
export const BO_METERS = 1.5;
export const ZHANG_METERS = 3.3;
export const BO_LIMIT_METERS = 45; // 30보까지는 보, 그 위는 장
// 월드 좌표 1m를 실제 중국 거리로 환산하는 계수.
// geography.json: 위경도 1도 = 1008m로 축약. 위도 33° 부근 실제 1도는
// 경도 약 93km·위도 약 111km → 평균 약 102km. 102km / 1008m ≈ 0.1012km/m.
export const GAME_KM_PER_METER = 0.1012;
export const GAME_LI_PER_METER = GAME_KM_PER_METER / KM_PER_LI; // ≈ 0.2024리/m
export const WALK_SPEED_MPS = 5.5;

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** 두 위경도 사이의 실제 대권(하버사인) 거리 (km). */
export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(s), Math.sqrt(Math.max(0, 1 - s)));
  return EARTH_RADIUS_KM * c;
}

/** 월드 좌표 (x, z)를 실제 위경도로 투영한다 (data.js worldFromLonLat의 역). */
export function lonLatFromWorld(
  x: number, z: number, frame: GeoFrame,
): LonLat {
  const scale = frame.worldScaleMetersPerDegree || 1;
  return {
    lon: frame.origin.lon + x / scale,
    lat: frame.origin.lat - z / scale,
  };
}

/** 월드 좌표 지점에서 거점 위경도까지의 실제 거리 (km). */
export function worldHubKm(
  x: number, z: number, hub: LonLat, frame: GeoFrame,
): number {
  return haversineKm(lonLatFromWorld(x, z, frame), hub);
}

export const kmToLi = (km: number): number => km / KM_PER_LI;
export const liToKm = (li: number): number => li * KM_PER_LI;

/** 리(里) 반올림: 10리 미만 1리, 100리 미만 5리, 그 위 10리 단위. */
export function roundLi(li: number): number {
  if (!Number.isFinite(li) || li <= 0) return 0;
  if (li < 10) return Math.max(1, Math.round(li));
  if (li < 100) return Math.round(li / 5) * 5;
  return Math.round(li / 10) * 10;
}

const withComma = (n: number): string =>
  String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "약 150리" — 0 이하/비정상은 "바로 앞". */
export function formatLi(km: number): string {
  const n = roundLi(kmToLi(km));
  if (n <= 0) return "바로 앞";
  return `약 ${withComma(n)}리`;
}

/** 리 수치에서 바로 "약 N리". */
export function formatLiFromLi(li: number): string {
  const n = roundLi(li);
  if (n <= 0) return "바로 앞";
  return `약 ${withComma(n)}리`;
}

const DAY_NAMES = ["", "하루", "이틀", "사흘", "나흘", "닷새",
  "엿새", "이레", "여드레", "아흐레", "열흘"];

function dayPhrase(days: number): string {
  if (days <= 10) return `${DAY_NAMES[Math.max(1, Math.ceil(days))]} 길`;
  if (days <= 12) return "열흘 남짓";
  if (days <= 18) return "보름 길";
  const d = Math.max(20, Math.round(days / 10) * 10);
  return `약 ${withComma(d)}일 길`;
}

/**
 * 여정 시간 표현. mode: 도보("walk") / 말·마차("horse").
 * 도보: 반 시진(≤5리) · 한 시진(≤10리) · 두 시진(≤20리) · 반나절(≤40리) ·
 *      하루 길(≤70리) · 이틀 길 … 열흘 길 · 보름 길 · 약 N일 길.
 */
export function travelTimePhrase(li: number, mode: "walk" | "horse" = "walk"): string {
  if (!Number.isFinite(li) || li <= 0) return "바로 앞";
  const shichenLi = mode === "horse" ? LI_PER_SHICHEN_HORSE : LI_PER_SHICHEN_WALK;
  const dayLi = mode === "horse" ? LI_PER_DAY_HORSE : LI_PER_DAY_WALK;
  if (li <= shichenLi * 0.5) return "반 시진";
  if (li <= shichenLi) return "한 시진";
  if (li <= shichenLi * 2) return "두 시진";
  if (li <= shichenLi * 4) return "반나절";
  const days = li / dayLi;
  if (days <= 1) return "하루 길";
  return dayPhrase(days);
}

/** "약 150리 (걸어서 사흘 길, 말로 이틀 길)" — 사람이 길을 알려줄 때의 한 줄. */
export function distanceSpeech(km: number): string {
  const li = kmToLi(km);
  if (!Number.isFinite(li) || li <= 0) return "바로 앞";
  return `${formatLi(km)} (걸어서 ${travelTimePhrase(li, "walk")}, 말로 ${travelTimePhrase(li, "horse")})`;
}

/** 가까운 거리(거점 안·수십 걸음): 척·보·장. 예) 42m → "28보", 100m → "30장". */
export function shortDistanceText(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "바로 앞";
  if (meters < BO_METERS) return `${Math.max(1, Math.round(meters / CHI_METERS))}척`;
  if (meters < BO_LIMIT_METERS) return `${Math.max(1, Math.round(meters / BO_METERS))}보`;
  return `${Math.max(1, Math.round(meters / ZHANG_METERS))}장`;
}

/** 높이·거리(경공 도약·기둥 높이): 1장 미만은 척, 그 위는 장(10장 이상은 정수). */
export function heightText(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0척";
  if (meters < ZHANG_METERS) return `${Math.max(1, Math.round(meters / CHI_METERS))}척`;
  const z = meters / ZHANG_METERS;
  return z >= 10 ? `${Math.round(z)}장` : `${z.toFixed(1)}장`;
}

/** 산·고원의 고도: "약 455장" (1,500m → 455장). */
export function elevationText(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "평지";
  return `약 ${withComma(Math.max(1, Math.round(meters / ZHANG_METERS)))}장`;
}

/** 월드 좌표 m(게임 이동 거리·사건 거리)를 실제 거리 리(里) 문구로. */
export function formatGameMeters(meters: number): string {
  return formatLi(meters * GAME_KM_PER_METER);
}

/** 게임 이동 거리(m)를 리 수치로. */
export const gameMetersToLi = (meters: number): number =>
  meters * GAME_LI_PER_METER;

/** 기승 누적 거리: "약 247리". 0이면 "0리". */
export function rideDistanceText(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0리";
  return `약 ${withComma(Math.max(1, Math.round(meters * GAME_LI_PER_METER)))}리`;
}

/** 말 속도를 도보 대비 배수로: "도보의 2.6배". */
export function speedRatioText(mps: number): string {
  if (!Number.isFinite(mps) || mps <= 0) return "도보";
  return `도보의 ${(mps / WALK_SPEED_MPS).toFixed(1)}배`;
}

/** 게임 시간(시간 단위)을 무협 시진·날 표현으로: 0.5h→반 시진, 2h→한 시진, 6h→반나절. */
export function gameHoursText(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "금방";
  if (hours <= 1) return "반 시진";
  if (hours <= 2) return "한 시진";
  if (hours <= 4) return "두 시진";
  if (hours <= 6) return "반나절";
  if (hours <= 12) return "하루 길";
  const days = Math.round(hours / 12);
  return dayPhrase(days);
}
