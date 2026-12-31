// distance.js — 무협 거리 단위 계산 (코어 src/core/distance.ts 미러 · 의존성 없는 순수 모듈)
// 실제 중국 위경도(data/geography.json) 기반 하버사인 거리로 리(里)·시진·반나절·며칠 길·
// 보·장·척을 말한다. 내부 물리·충돌 반경의 m는 그대로 두고 플레이어 문구만 이 모듈을 쓴다.

export const EARTH_RADIUS_KM = 6371;
export const KM_PER_LI = 0.5; // 전통 1리 ≈ 0.5km
export const LI_PER_SHICHEN_WALK = 10; // 도보 한 시진(2시간) ≈ 10리
export const LI_PER_DAY_WALK = 70;     // 도보 하루 ≈ 70리 (60~80리)
export const LI_PER_SHICHEN_HORSE = 22; // 말·마차 한 시진 ≈ 22리
export const LI_PER_DAY_HORSE = 150;    // 말·마차 하루 ≈ 150리
export const CHI_METERS = 0.33;
export const BO_METERS = 1.5;
export const ZHANG_METERS = 3.3;
export const BO_LIMIT_METERS = 45;
export const GAME_KM_PER_METER = 0.1012; // 월드 1m ≈ 실제 0.1012km (위도 33°·1008m/도)
export const GAME_LI_PER_METER = GAME_KM_PER_METER / KM_PER_LI;
export const WALK_SPEED_MPS = 5.5;

const rad = (deg) => (deg * Math.PI) / 180;

/** 두 위경도 사이의 실제 대권(하버사인) 거리 (km). */
export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(s), Math.sqrt(Math.max(0, 1 - s)));
  return EARTH_RADIUS_KM * c;
}

/** 월드 좌표 (x, z)를 실제 위경도로 투영 (data.js worldFromLonLat의 역). */
export function lonLatFromWorld(x, z, frame) {
  const scale = frame.worldScaleMetersPerDegree || 1;
  return {
    lon: frame.origin.lon + x / scale,
    lat: frame.origin.lat - z / scale,
  };
}

/** 월드 좌표 지점에서 거점 위경도까지의 실제 거리 (km). */
export function worldHubKm(x, z, hub, frame) {
  return haversineKm(lonLatFromWorld(x, z, frame), hub);
}

export const kmToLi = (km) => km / KM_PER_LI;
export const liToKm = (li) => li * KM_PER_LI;

/** 리(里) 반올림: 10리 미만 1리, 100리 미만 5리, 그 위 10리 단위. */
export function roundLi(li) {
  if (!Number.isFinite(li) || li <= 0) return 0;
  if (li < 10) return Math.max(1, Math.round(li));
  if (li < 100) return Math.round(li / 5) * 5;
  return Math.round(li / 10) * 10;
}

const withComma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "약 150리" — 0 이하/비정상은 "바로 앞". */
export function formatLi(km) {
  const n = roundLi(kmToLi(km));
  if (n <= 0) return "바로 앞";
  return `약 ${withComma(n)}리`;
}

export function formatLiFromLi(li) {
  const n = roundLi(li);
  if (n <= 0) return "바로 앞";
  return `약 ${withComma(n)}리`;
}

const DAY_NAMES = ["", "하루", "이틀", "사흘", "나흘", "닷새",
  "엿새", "이레", "여드레", "아흐레", "열흘"];

function dayPhrase(days) {
  if (days <= 10) return `${DAY_NAMES[Math.max(1, Math.ceil(days))]} 길`;
  if (days <= 12) return "열흘 남짓";
  if (days <= 18) return "보름 길";
  const d = Math.max(20, Math.round(days / 10) * 10);
  return `약 ${withComma(d)}일 길`;
}

/** 여정 시간 표현: 도보(walk) / 말·마차(horse). */
export function travelTimePhrase(li, mode = "walk") {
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

/** "약 150리 (걸어서 사흘 길, 말로 이틀 길)". */
export function distanceSpeech(km) {
  const li = kmToLi(km);
  if (!Number.isFinite(li) || li <= 0) return "바로 앞";
  return `${formatLi(km)} (걸어서 ${travelTimePhrase(li, "walk")}, 말로 ${travelTimePhrase(li, "horse")})`;
}

/** 가까운 거리(거점 안·수십 걸음): 척·보·장. 42m → "28보", 100m → "30장". */
export function shortDistanceText(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return "바로 앞";
  if (meters < BO_METERS) return `${Math.max(1, Math.round(meters / CHI_METERS))}척`;
  if (meters < BO_LIMIT_METERS) return `${Math.max(1, Math.round(meters / BO_METERS))}보`;
  return `${Math.max(1, Math.round(meters / ZHANG_METERS))}장`;
}

/** 높이·거리(경공 도약·기둥 높이): 1장 미만은 척, 그 위는 장(10장 이상은 정수). */
export function heightText(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return "0척";
  if (meters < ZHANG_METERS) return `${Math.max(1, Math.round(meters / CHI_METERS))}척`;
  const z = meters / ZHANG_METERS;
  return z >= 10 ? `${Math.round(z)}장` : `${z.toFixed(1)}장`;
}

/** 산·고원의 고도: "약 455장" (1,500m → 455장). */
export function elevationText(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return "평지";
  return `약 ${withComma(Math.max(1, Math.round(meters / ZHANG_METERS)))}장`;
}

/** 월드 좌표 m(게임 이동 거리·사건 거리)를 실제 거리 리(里) 문구로. */
export function formatGameMeters(meters) {
  return formatLi(meters * GAME_KM_PER_METER);
}

export const gameMetersToLi = (meters) => meters * GAME_LI_PER_METER;

/** 기승 누적 거리: "약 247리". 0이면 "0리". */
export function rideDistanceText(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return "0리";
  return `약 ${withComma(Math.max(1, Math.round(meters * GAME_LI_PER_METER)))}리`;
}

/** 말 속도를 도보 대비 배수로: "도보의 2.6배". */
export function speedRatioText(mps) {
  if (!Number.isFinite(mps) || mps <= 0) return "도보";
  return `도보의 ${(mps / WALK_SPEED_MPS).toFixed(1)}배`;
}

/** 게임 시간(시간 단위)을 무협 시진·날 표현으로. */
export function gameHoursText(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return "금방";
  if (hours <= 1) return "반 시진";
  if (hours <= 2) return "한 시진";
  if (hours <= 4) return "두 시진";
  if (hours <= 6) return "반나절";
  if (hours <= 12) return "하루 길";
  const days = Math.round(hours / 12);
  return dayPhrase(days);
}
