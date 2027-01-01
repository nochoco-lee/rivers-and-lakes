// vista-core.js — 천하 주유·절경 조망(16절) 순수 로직 (THREE·DOM 없음)
// 2027-01-02 무한 황학루 5층 발코니 PoC. 화산 관일대·무당산 금정·항주 봉탑처럼
// 다른 절경도 VISTA_POINTS 배열에 항목 하나만 더하면 같은 규칙(정지 감상·안개
// 개방·운해·화첩 기록·기력 회복)을 그대로 쓴다.
//
// ── 좌표 규약 ─────────────────────────────────────────────────────────
//  matchVistaPoint가 받는 x·y·z에서 x·z는 거점 로컬 월드 좌표(S.player.pos),
//  y는 거점 로컬 고도(S.player.pos.y - S.hubBaseY)다. 실지리 축척의 절대 고도는
//  거점마다 기준고도(hubBaseY)가 더해지므로(무한 +1.3m) 호출자(main)가 뺀다.
//  황학루 5층 발코니 정면 중앙 = multofloor-core의 YELLOW_CRANE_FLOORS[4]와
//  localToWorld에서 직접 계산한다(하드코딩 중복 없음):
//    local (0, (coreD/2 + balconyD/2)/2 = 11.625) → world [167.575, 24.25, -156.8]
//  바라보는 시선은 월드 -x(무한 시가지·장강·수묵 원경 산맥).
//  yaw는 카메라/시선의 yaw(camYaw)이고, 전방 벡터는 기존 1인칭과 같이
//  -(sin(yaw), cos(yaw))다. yaw = π/2 → 전방 (-1, 0) = 월드 -x.
import { YELLOW_CRANE, YELLOW_CRANE_FLOORS, localToWorld, worldToLocal } from "./multifloor-core.js";

// ── 조망 데이터 ────────────────────────────────────────────────────────
const TOP_FLOOR = YELLOW_CRANE_FLOORS[YELLOW_CRANE_FLOORS.length - 1];
const FRONT_CENTER_LOCAL_Z = (TOP_FLOOR.coreD / 2 + TOP_FLOOR.balconyD / 2) / 2; // 11.625
const ANCHOR_XZ = localToWorld(0, FRONT_CENTER_LOCAL_Z, YELLOW_CRANE);
const ANCHOR_Y = YELLOW_CRANE.baseY + TOP_FLOOR.y; // 6.41 + 17.84 = 24.25

// 영역 여유: 1~4층은 층간 4.4m라 ±1.2m 판정으로 섞이지 않는다.
export const VISTA_Y_TOLERANCE = 1.2;
export const VISTA_FACING_MIN_DOT = Math.cos(75 * Math.PI / 180); // 정면 -x 기준 ±75°
export const VISTA_SIDE_MIN_Z = 4.0; // 측면 발코니는 앞쪽 절반만 허용(뒤편 배제)

export const VISTA_POINTS = Object.freeze([
  Object.freeze({
    id: "wuhan_yellow_crane",
    hubId: YELLOW_CRANE.hubId, // "wuhan"
    name: "황학루 · 장강 조망",
    place: "황학루",
    subject: "장강 조망",
    poem: "황학이 한 번 떠난 뒤 돌아오지 않으니, 천 년 흰 구름만 유유히 흐르네.",
    phases: Object.freeze({
      dawn: "새벽 운해",
      noon: "정오 청명",
      sunset: "노을 적강",
      night: "밤 등불",
    }),
    // 시선·운해·카메라 기준점(거점 로컬 월드 좌표)
    anchor: Object.freeze({ x: ANCHOR_XZ.x, y: ANCHOR_Y, z: ANCHOR_XZ.z }),
    facing: Object.freeze({ x: -1, z: 0 }),
    floor: TOP_FLOOR.floor, // 5
    floorLocalY: TOP_FLOOR.y, // 17.84
    // 판정은 건물 로컬 좌표로 한다(회전 -90°의 황학루와 같은 변환).
    area: Object.freeze({
      frontHalfW: TOP_FLOOR.balconyW / 2, // 20.5
      coreHalfD: TOP_FLOOR.coreD / 2, // 10.5
      maxZ: TOP_FLOOR.balconyD / 2, // 12.75
      coreHalfW: TOP_FLOOR.coreW / 2, // 18
      sideMinZ: VISTA_SIDE_MIN_Z,
    }),
    // 운해 띠 배치 힌트(월드 xz·고도는 anchor 기준, y는 거점 로컬 고도)
    cloud: Object.freeze({
      layers: Object.freeze([
        Object.freeze({ dropY: 9.0, ahead: 192, depth: 400, width: 620, opacity: 1.0, scale: 0.22, drift: 0.9 }),
        Object.freeze({ dropY: 5.4, ahead: 128, depth: 300, width: 470, opacity: 0.78, scale: 0.36, drift: 1.35 }),
      ]),
    }),
  }),
]);

export function vistaPointById(id) {
  return VISTA_POINTS.find((p) => p.id === id) || null;
}

/** 시간대(시 0..24) → 상(새벽/정오/노을/밤). */
export function vistaPhaseOf(hour) {
  const h = Number.isFinite(Number(hour)) ? ((Number(hour) % 24) + 24) % 24 : 12;
  if (h >= 4.5 && h < 8) return "dawn";
  if (h >= 8 && h < 16.5) return "noon";
  if (h >= 16.5 && h < 19.5) return "sunset";
  return "night";
}

/** 게임 분(gameMin) 기준 배너 문구 묶음. */
export function vistaBannerFor(pointOrId, gameMin) {
  const p = typeof pointOrId === "string" ? vistaPointById(pointOrId) : pointOrId;
  if (!p) return null;
  const total = Number.isFinite(Number(gameMin)) ? Number(gameMin) : 0;
  const hour = (((total % 1440) + 1440) % 1440) / 60;
  const phase = vistaPhaseOf(hour);
  return { id: p.id, name: p.name, place: p.place, subject: p.subject, poem: p.poem, phase, phaseLabel: p.phases[phase] };
}

// ── 영역·시선 판정 ─────────────────────────────────────────────────────
function inVistaArea(p, x, y, z) {
  if (Math.abs(y - p.anchor.y) > VISTA_Y_TOLERANCE) return false; // 1~4층·지붕·계단 배제
  const local = worldToLocal(x, z, YELLOW_CRANE);
  const ax = Math.abs(local.x), lz = local.z;
  const a = p.area;
  // 정면 발코니 띠(벽 coreD/2 바깥 ~ 난간 balconyD/2 안쪽)
  const inFront = ax <= a.frontHalfW && lz >= a.coreHalfD && lz <= a.maxZ;
  // 측면 발코니 앞쪽 여유(몸통 옆 ~ 정면 발코니 모서리)
  const inSide = ax >= a.coreHalfW && ax <= a.frontHalfW && lz >= a.sideMinZ && lz <= a.coreHalfD;
  return inFront || inSide;
}

function facingVista(p, yaw) {
  if (!Number.isFinite(yaw)) return false;
  const vx = -Math.sin(yaw), vz = -Math.cos(yaw); // 시선 전방
  return vx * p.facing.x + vz * p.facing.z >= VISTA_FACING_MIN_DOT;
}

/**
 * 현재 자리가 어느 절경의 감상 영역인가.
 * @param {{hubId?:string|null,x:number,y:number,z:number,yaw:number}} o
 * @returns 절경 항목 또는 null
 */
export function matchVistaPoint(o) {
  if (!o || typeof o !== "object") return null;
  const { hubId, x, y, z, yaw } = o;
  if (typeof hubId !== "string" || !hubId) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  for (const p of VISTA_POINTS) {
    if (p.hubId !== hubId) continue;
    if (!inVistaArea(p, x, y, z)) continue;
    if (!facingVista(p, yaw)) continue;
    return p;
  }
  return null;
}

// ── 정지 감상 상태 기계 ────────────────────────────────────────────────
export const VISTA_DWELL_SEC = 1.5; // 무이동 정지 유지 시간
export const VISTA_BLEND_IN_SEC = 1.2; // 0→1 완만한 개방
export const VISTA_BLEND_OUT_SEC = 0.3; // 해제는 즉시에 가깝게 부드럽게

export function createVistaState() {
  return { id: null, dwell: 0, active: false, blend: 0, justActivated: false, justDeactivated: false };
}

/**
 * 한 프레임 진행(순수 함수 — 새 상태 객체 반환).
 * input: { point, moving, combat, downed, blocked }
 *  · point가 있고 이동·전투·쓰러짐·메뉴가 없으면 dwell이 차며 1.5초 뒤 active=true.
 *  · 이동·전투·쓰러짐이면 그 프레임에 active=false, blend는 0.3초에 걸쳐 0으로.
 */
export function stepVistaState(state, input, dt) {
  const prev = state && typeof state === "object" ? state : createVistaState();
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const point = input && input.point ? input.point : null;
  const pointId = point ? point.id : null;
  const busy = !!(input && (input.moving || input.combat || input.downed || input.blocked));
  const canAdmire = !!pointId && !busy;
  const samePoint = pointId !== null && prev.id === pointId;
  const dwell = canAdmire ? (samePoint ? Math.max(0, prev.dwell || 0) : 0) + step : 0;
  const active = canAdmire && dwell >= VISTA_DWELL_SEC - 1e-9;
  let blend = Math.max(0, Math.min(1, Number(prev.blend) || 0));
  if (active) blend = Math.min(1, blend + step / VISTA_BLEND_IN_SEC);
  else blend = Math.max(0, blend - step / VISTA_BLEND_OUT_SEC);
  const id = canAdmire ? pointId : (blend > 0 ? (prev.id ?? null) : null);
  return {
    id,
    dwell,
    active,
    blend,
    justActivated: active && !prev.active,
    justDeactivated: !active && !!prev.active,
  };
}

// ── 날씨별 안개 개방 ───────────────────────────────────────────────────
export const VISTA_FOG_OPEN = 0.78; // 맑은 날은 안개 밀도를 22%까지 낮춰 시야를 크게 연다
export const VISTA_BAD_WEATHER_OPEN = 0.7; // 비·폭우·눈·짙은 안개는 맑은 날 개방량의 70%만
export const VISTA_WEATHER_OPEN_GATE = Object.freeze({
  clear: 1,
  cloudy: 0.9,
  dust: 0.78,
  rain: VISTA_BAD_WEATHER_OPEN,
  storm: VISTA_BAD_WEATHER_OPEN,
  snow: VISTA_BAD_WEATHER_OPEN,
  fog: VISTA_BAD_WEATHER_OPEN,
});
export function vistaWeatherGate(kind) {
  const g = VISTA_WEATHER_OPEN_GATE[kind];
  return Number.isFinite(g) ? g : 1;
}

/**
 * 조망 중 안개 밀도 배율(1 = 기존 날씨 그대로, 낮을수록 시야 개방).
 * @param {number} blend 0..1
 * @param {string|{kind?:string,weatherKind?:string}} weather 날씨 종류 또는 효과 객체
 */
export function computeVistaFogFactor(blend, weather) {
  const b = Math.max(0, Math.min(1, Number.isFinite(Number(blend)) ? Number(blend) : 0));
  const kind = typeof weather === "string"
    ? weather
    : (weather && typeof weather === "object" ? (weather.kind || weather.weatherKind || "clear") : "clear");
  return 1 - b * VISTA_FOG_OPEN * vistaWeatherGate(kind);
}

// ── 명승 화첩(vistaBook) ───────────────────────────────────────────────
// 구조: { [pointId]: { discoveredAtGameMin:number, visits:number } }
export function emptyVistaBook() {
  return {};
}

/** 깨진 값·모르는 명승 id를 걸러 새 객체로 돌려준다. */
export function sanitizeVistaBook(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const p of VISTA_POINTS) {
    const rec = raw[p.id];
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) continue;
    const at = Number(rec.discoveredAtGameMin);
    const visits = Number(rec.visits);
    out[p.id] = {
      discoveredAtGameMin: Number.isFinite(at) ? Math.max(0, Math.round(at)) : 0,
      visits: Number.isFinite(visits) ? Math.max(1, Math.floor(visits)) : 1,
    };
  }
  return out;
}

/** JSON 직렬화용 새 평범 객체(모르는 키·NaN 제거, 알려진 명승만). */
export function serializeVistaBook(book) {
  const clean = sanitizeVistaBook(book);
  const out = {};
  for (const p of VISTA_POINTS) if (clean[p.id]) out[p.id] = { ...clean[p.id] };
  return out;
}

/**
 * 화첩에 최초 발견을 기록한다(중복 방지). 입력 save는 건드리지 않고
 * 갱신된 save 사본과 vistaBook, added(이번에 처음 기록됐는지)를 돌려준다.
 */
export function recordVistaDiscovery(save, id, gameMin = 0) {
  const src = save && typeof save === "object" && !Array.isArray(save) ? save : {};
  const prev = sanitizeVistaBook(src.vistaBook);
  if (!vistaPointById(id)) return { save: src, vistaBook: prev, added: false };
  const had = Object.prototype.hasOwnProperty.call(prev, id);
  const next = { ...prev };
  if (had) {
    next[id] = { discoveredAtGameMin: prev[id].discoveredAtGameMin, visits: prev[id].visits + 1 };
  } else {
    const at = Number(gameMin);
    next[id] = { discoveredAtGameMin: Number.isFinite(at) ? Math.max(0, Math.round(at)) : 0, visits: 1 };
  }
  return { save: { ...src, vistaBook: next }, vistaBook: next, added: !had };
}

export function vistaDiscovered(book, id) {
  const clean = sanitizeVistaBook(book);
  return !!clean[id];
}

// ── 조용한 감상 회복 ───────────────────────────────────────────────────
export const VISTA_QI_RECOVER_RATE = 1.2; // 초당 기력(내공) 소량 회복
/**
 * 조망 감상 중 기력 회복. 속도 제한(초당 1.2)과 상한(maxQi)을 지킨다.
 * @returns {{qi:number, gained:number, capped:boolean}}
 */
export function computeVistaRecovery(dt, curQi, maxQi) {
  const max = Number.isFinite(Number(maxQi)) ? Math.max(0, Number(maxQi)) : 0;
  const curRaw = Number.isFinite(Number(curQi)) ? Math.max(0, Number(curQi)) : 0;
  const cur = Math.min(max, curRaw);
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const room = Math.max(0, max - cur);
  const gain = Math.min(room, d * VISTA_QI_RECOVER_RATE);
  return { qi: cur + gain, gained: gain, capped: gain >= room && room > 0 };
}
