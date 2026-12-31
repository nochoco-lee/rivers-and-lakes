// weather.js — 날씨 상태·기후·영향 (거점·야외 공통)
// 설계: docs/weather.md, docs/spec-review.md 우선순위 7번 "날씨".
// 규칙(기후 가중치·전이·영향 수치)은 코어 src/core/weather.ts 미러다.
// 여기서는 현재 위치(거점/야외 월드 좌표)로 기후 입력을 만들고,
// S.weather를 전진시키며, 다른 시스템이 읽을 영향값을 제공한다.
// 연출은 weather-fx.js + main.js 하늘, 소리는 audio.js가 맡는다.
import { S } from "./state.js";
import { hubGeo, hubWorldPos, lonLatFromWorld, terrainAtWorld } from "./data.js";
import { clockOf } from "./rules.js";
import { continuousRank, TOTAL_RANKS } from "./realm.js";

// ---------- 코어 미러 (src/core/weather.ts와 같은 규칙) ----------
export const WEATHER_KINDS = ["clear", "cloudy", "rain", "storm", "fog", "snow", "dust"];
export const WEATHER_LABEL = {
  clear: "맑음", cloudy: "흐림", rain: "비", storm: "폭우",
  fog: "안개", snow: "눈", dust: "황사",
};
export const WEATHER_ICON = {
  clear: "☀", cloudy: "☁", rain: "🌧", storm: "⛈", fog: "🌫", snow: "🌨", dust: "🌪",
};
export const WEATHER_ANNOUNCE = {
  clear: "☀ 하늘이 개었다. 강호의 길이 또렷하다",
  cloudy: "☁ 구름이 하늘을 덮었다",
  rain: "🌧 비가 내리기 시작했다. 사람들은 처마 밑으로 모인다",
  storm: "⛈ 폭우가 쏟아진다! 천둥이 산을 울린다",
  fog: "🌫 안개가 자욱하다. 앞이 잘 보이지 않는다",
  snow: "🌨 눈이 내린다. 발자국이 길 위에 남는다",
  dust: "🌪 황사가 몰아친다. 눈을 뜨기 어렵다",
};
export const SEASONS = ["spring", "summer", "autumn", "winter"];
export const SEASON_LABEL = { spring: "봄", summer: "여름", autumn: "가을", winter: "겨울" };
export function seasonOf(gameMin) {
  const day = Math.max(0, Math.floor(gameMin / 1440));
  const dayOfYear = day % 360;
  const id = SEASONS[Math.min(3, Math.floor(dayOfYear / 90))];
  return { id, name: SEASON_LABEL[id], dayOfYear };
}
const BASE_WEIGHTS = {
  plain:    { clear: 34, cloudy: 26, rain: 16, storm: 4,  fog: 8,  snow: 3,  dust: 2 },
  water:    { clear: 26, cloudy: 26, rain: 26, storm: 7,  fog: 13, snow: 1,  dust: 0 },
  jungle:   { clear: 20, cloudy: 24, rain: 34, storm: 10, fog: 12, snow: 0,  dust: 0 },
  mountain: { clear: 30, cloudy: 24, rain: 14, storm: 5,  fog: 16, snow: 7,  dust: 0 },
  snow:     { clear: 24, cloudy: 22, rain: 2,  storm: 2,  fog: 14, snow: 36, dust: 0 },
  desert:   { clear: 52, cloudy: 16, rain: 2,  storm: 1,  fog: 2,  snow: 0,  dust: 27 },
};
export function weatherRegionKey(input = {}) {
  const terrain = input.terrain && BASE_WEIGHTS[input.terrain] ? input.terrain : "plain";
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : 34;
  return `${terrain}:${Math.floor(lat / 6)}`;
}
export function weatherWeights(input = {}, gameMin = 540) {
  const terrain = input.terrain && BASE_WEIGHTS[input.terrain] ? input.terrain : "plain";
  const w = { ...BASE_WEIGHTS[terrain] };
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : 34;
  const elev = typeof input.elevation === "number" && Number.isFinite(input.elevation)
    ? input.elevation : 0;
  const hour = typeof input.hour === "number" && Number.isFinite(input.hour)
    ? ((input.hour % 24) + 24) % 24 : 12;
  const season = seasonOf(gameMin).id;
  if (lat >= 40) { w.snow *= 2.2; w.rain *= 0.6; }
  else if (lat >= 36) w.snow *= 1.4;
  if (lat <= 27) { w.rain *= 1.35; w.storm *= 1.3; if (terrain !== "mountain") w.snow = 0; }
  if (lat <= 24 && terrain !== "snow") w.snow = 0;
  if (elev > 8) { w.fog *= 1.5; w.snow *= 1.6; w.clear *= 0.85; }
  if (season === "summer") {
    w.rain *= 1.5; w.storm *= 1.9; w.fog *= 0.7;
    if (terrain !== "snow" && lat < 42) w.snow *= 0.05;
  } else if (season === "winter") {
    w.snow *= lat >= 33 || terrain === "mountain" || terrain === "snow" ? 2.4 : 0.7;
    w.rain *= 0.55; w.storm *= 0.4; w.clear *= 1.1;
  } else if (season === "spring") {
    w.rain *= 1.2; w.fog *= 1.25; w.dust *= 1.5;
  } else {
    w.clear *= 1.3; w.fog *= 1.3; w.rain *= 0.8;
  }
  if (hour >= 4 && hour < 9.5) w.fog *= 1.9;
  if (hour >= 13 && hour < 19) w.storm *= 1.4;
  if (hour >= 20 || hour < 4) w.fog *= 1.25;
  for (const k of WEATHER_KINDS) w[k] = Math.max(0, w[k]);
  return w;
}
const TRANSITION_BIAS = {
  clear:  { clear: 0.45, cloudy: 1.8, rain: 0.45, storm: 0.15, fog: 0.8, snow: 0.5, dust: 0.7 },
  cloudy: { clear: 1.1, cloudy: 0.5, rain: 1.7, storm: 0.8, fog: 1.3, snow: 1.3, dust: 0.8 },
  rain:   { clear: 0.55, cloudy: 1.6, rain: 0.55, storm: 1.5, fog: 1.1, snow: 0.6, dust: 0.1 },
  storm:  { clear: 0.35, cloudy: 1.5, rain: 1.8, storm: 0.4, fog: 0.8, snow: 0.3, dust: 0.05 },
  fog:    { clear: 1.5, cloudy: 1.3, rain: 0.8, storm: 0.3, fog: 0.45, snow: 0.7, dust: 0.3 },
  snow:   { clear: 1.1, cloudy: 1.5, rain: 0.4, storm: 0.3, fog: 1.0, snow: 0.55, dust: 0.1 },
  dust:   { clear: 1.4, cloudy: 1.2, rain: 0.5, storm: 0.4, fog: 0.4, snow: 0.2, dust: 0.5 },
};
const DURATION_HOURS = {
  clear: [4, 9], cloudy: [3, 7], rain: [2, 5], storm: [1, 2.5],
  fog: [1.5, 4], snow: [3, 8], dust: [2, 5],
};
const INTENSITY_RANGE = {
  clear: [0.3, 0.6], cloudy: [0.4, 0.8], rain: [0.45, 1], storm: [0.7, 1],
  fog: [0.5, 1], snow: [0.4, 1], dust: [0.5, 1],
};
export function weatherRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rollWeather(prev, input, gameMin, rng) {
  const w = weatherWeights(input, gameMin);
  if (prev) for (const k of WEATHER_KINDS) w[k] *= TRANSITION_BIAS[prev][k] ?? 1;
  let total = 0;
  for (const k of WEATHER_KINDS) total += w[k];
  let pick = rng() * (total || 1);
  let kind = "clear";
  for (const k of WEATHER_KINDS) { pick -= w[k]; if (pick <= 0) { kind = k; break; } }
  const [i0, i1] = INTENSITY_RANGE[kind];
  const [d0, d1] = DURATION_HOURS[kind];
  return {
    kind,
    intensity: i0 + rng() * (i1 - i0),
    durationMin: Math.round((d0 + rng() * (d1 - d0)) * 60),
  };
}
export function initialWeather(input, gameMin, seed = 20261227) {
  const rng = weatherRng(seed);
  const kind = rng() < 0.65 ? "clear" : "cloudy";
  const [d0, d1] = DURATION_HOURS[kind];
  return {
    kind, intensity: 0.4 + rng() * 0.3,
    sinceGameMin: gameMin,
    untilGameMin: gameMin + Math.round((d0 + rng() * (d1 - d0)) * 60),
    seed: seed + 1, regionKey: weatherRegionKey(input),
  };
}
export function advanceWeather(state, input, gameMin) {
  const regionKey = weatherRegionKey(input);
  const expired = gameMin >= state.untilGameMin;
  const regionChanged = regionKey !== state.regionKey;
  if (!expired && !regionChanged) return { state, changed: false };
  const rng = weatherRng(state.seed * 2654435761 + Math.floor(gameMin));
  if (!expired && regionChanged) {
    const w = weatherWeights(input, gameMin);
    const total = WEATHER_KINDS.reduce((s, k) => s + w[k], 0) || 1;
    const compatible = w[state.kind] / total >= 0.02;
    if (compatible && rng() < 0.55)
      return { state: { ...state, regionKey }, changed: false };
  }
  const rolled = rollWeather(state.kind, input, gameMin, rng);
  return {
    state: {
      kind: rolled.kind, intensity: rolled.intensity,
      sinceGameMin: gameMin, untilGameMin: gameMin + rolled.durationMin,
      seed: state.seed + 1, regionKey,
    },
    changed: rolled.kind !== state.kind,
  };
}
const EFFECT_BASE = {
  clear:  { visibility: 1,    moveFactor: 1,    dashFactor: 1,    npcMoveFactor: 1,
    rumorRangeFactor: 1.05, rumorProbFactor: 1.05, witnessFactor: 1, shelter: false,
    sunFactor: 1, skyGrey: 0, fogDensityFactor: 1, fogTint: null, lanternFactor: 1,
    precip: "none", precipRate: 0 },
  cloudy: { visibility: 0.9,  moveFactor: 0.99, dashFactor: 1,    npcMoveFactor: 0.99,
    rumorRangeFactor: 0.95, rumorProbFactor: 0.95, witnessFactor: 0.95, shelter: false,
    sunFactor: 0.62, skyGrey: 0.45, fogDensityFactor: 1.25, fogTint: 0x9aa8b4,
    lanternFactor: 1.08, precip: "none", precipRate: 0 },
  rain:   { visibility: 0.68, moveFactor: 0.92, dashFactor: 0.97, npcMoveFactor: 0.93,
    rumorRangeFactor: 0.72, rumorProbFactor: 0.68, witnessFactor: 0.78, shelter: true,
    sunFactor: 0.42, skyGrey: 0.68, fogDensityFactor: 1.7, fogTint: 0x8a9aa8,
    lanternFactor: 1.35, precip: "rain", precipRate: 0.65 },
  storm:  { visibility: 0.5,  moveFactor: 0.85, dashFactor: 0.94, npcMoveFactor: 0.87,
    rumorRangeFactor: 0.55, rumorProbFactor: 0.5, witnessFactor: 0.62, shelter: true,
    sunFactor: 0.3, skyGrey: 0.85, fogDensityFactor: 2.3, fogTint: 0x6e7c8c,
    lanternFactor: 1.5, precip: "rain", precipRate: 1 },
  fog:    { visibility: 0.34, moveFactor: 0.97, dashFactor: 0.99, npcMoveFactor: 0.95,
    rumorRangeFactor: 0.62, rumorProbFactor: 0.72, witnessFactor: 0.5, shelter: false,
    sunFactor: 0.5, skyGrey: 0.55, fogDensityFactor: 3.6, fogTint: 0xc4d2dc,
    lanternFactor: 1.3, precip: "none", precipRate: 0 },
  snow:   { visibility: 0.58, moveFactor: 0.82, dashFactor: 0.95, npcMoveFactor: 0.85,
    rumorRangeFactor: 0.75, rumorProbFactor: 0.72, witnessFactor: 0.72, shelter: true,
    sunFactor: 0.66, skyGrey: 0.5, fogDensityFactor: 2.0, fogTint: 0xd8e4ee,
    lanternFactor: 1.25, precip: "snow", precipRate: 0.8 },
  dust:   { visibility: 0.45, moveFactor: 0.9,  dashFactor: 0.96, npcMoveFactor: 0.9,
    rumorRangeFactor: 0.65, rumorProbFactor: 0.6, witnessFactor: 0.58, shelter: true,
    sunFactor: 0.48, skyGrey: 0.6, fogDensityFactor: 2.6, fogTint: 0xd8bc82,
    lanternFactor: 1.2, precip: "dust", precipRate: 0.85 },
};
export function weatherEffects(kind, intensity = 0.7) {
  const base = EFFECT_BASE[kind] || EFFECT_BASE.clear;
  const t = Math.max(0.25, Math.min(1, Number.isFinite(intensity) ? intensity : 0.7));
  const toward = (neutral, v) => neutral + (v - neutral) * t;
  return {
    kind,
    intensity: t,
    visibility: toward(1, base.visibility),
    moveFactor: toward(1, base.moveFactor),
    dashFactor: toward(1, base.dashFactor),
    npcMoveFactor: toward(1, base.npcMoveFactor),
    rumorRangeFactor: toward(1, base.rumorRangeFactor),
    rumorProbFactor: toward(1, base.rumorProbFactor),
    witnessFactor: toward(1, base.witnessFactor),
    shelter: base.shelter && t >= 0.45,
    sunFactor: toward(1, base.sunFactor),
    skyGrey: base.skyGrey * t,
    fogDensityFactor: toward(1, base.fogDensityFactor),
    fogTint: base.fogTint,
    lanternFactor: toward(1, base.lanternFactor),
    precip: base.precip,
    precipRate: base.precipRate * t,
  };
}
export function shelterActivity(activity, profile, effects) {
  if (!effects.shelter) return activity;
  if (activity === "leisure") return "home";
  if (activity === "nightlife" &&
      !["sapa", "wanted", "gisaeng", "informant", "gambling"].includes(profile || ""))
    return "home";
  return activity;
}
export function sanitizeWeather(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  if (!WEATHER_KINDS.includes(raw.kind)) return null;
  const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  const intensity = num(raw.intensity), since = num(raw.sinceGameMin);
  const until = num(raw.untilGameMin), seed = num(raw.seed);
  if (intensity === null || since === null || until === null || seed === null) return null;
  return {
    kind: raw.kind,
    intensity: Math.max(0.25, Math.min(1, intensity)),
    sinceGameMin: since,
    untilGameMin: Math.max(until, since),
    seed: Math.floor(seed),
    regionKey: typeof raw.regionKey === "string" ? raw.regionKey : "",
  };
}
export function weatherLine(state, gameMin) {
  return `${WEATHER_ICON[state.kind]} ${WEATHER_LABEL[state.kind]} · ${seasonOf(gameMin).name}`;
}

// ---------- 짙은 안개 벽 (FogExp2 밀도) — src/core/weather.ts 미러 ----------
// fog 0.85 → 0.0436 · fog 1.0 → 0.0558 (30m 불투명도 0.79~0.94, 18~25m부터 뚜렷)
// clear·cloudy는 기존 맑은 공기(≈0.0027~0.0036) 그대로. 실내는 0.22배만 남긴다.
export const FOG_WALL_GAIN = 0.0115;
export const FOG_WALL_POWER = 1.6;
export const INDOOR_FOG_FACTOR = 0.22;
export const FOG_WALL_MAX = 0.056; // 가장 짙은 안개 상한(30m 불투명도 0.94)
export function fogDensityForWeather(far, wx, indoor = false) {
  const farSafe = Number.isFinite(far) ? Math.max(40, far) : 190;
  const base = 0.52 / farSafe;
  const f = Math.max(1, Number(wx && wx.fogDensityFactor) || 1);
  const thick = FOG_WALL_GAIN * Math.pow(f - 1, FOG_WALL_POWER);
  return indoor ? base + thick * INDOOR_FOG_FACTOR : Math.min(FOG_WALL_MAX, base + thick);
}
export function fogOpacityAt(distance, density) {
  const o = Math.max(0, distance) * Math.max(0, density);
  return 1 - Math.exp(-(o * o));
}
// 수목 원경 산맥(inkHorizon) 안개 휘장 — 코어 horizonFogVeil 미러 (#5230)
export const HORIZON_FOG_FADE_FACTOR = 1.5;
export function horizonFogVeil(fogDensityFactor) {
  const f = Number.isFinite(Number(fogDensityFactor)) ? Number(fogDensityFactor) : 1;
  return Math.max(0, Math.min(1, (Math.max(1, f) - 1) / HORIZON_FOG_FADE_FACTOR));
}

// ---------- 야외 노출 (비·폭우·눈) 체력/기력 손실 + 피난 + 내공 내성 — 코어 미러 ----------
export const EXPOSURE_RESIST_MAX = 0.65;
export const EXPOSURE_COLD_BONUS = 1.3;
export const EXPOSURE_HP_FLOOR = 1;
const EXPOSURE_RANGE = {
  rain:  { hp: [0.12, 0.25], energy: [0.45, 0.9] },
  storm: { hp: [0.45, 0.85], energy: [0.9, 1.6] },
  snow:  { hp: [0.35, 0.75], energy: [0.7, 1.3] },
  dust:  { hp: [0, 0], energy: [0, 0.15] },
};
const EXPOSURE_LABEL = {
  rain:  "🌧 찬 비에 옷이 젖는다 — 처마 밑으로 피하자",
  storm: "⛈ 폭우에 몸이 얼어붙는다 — 지붕 아래로 피하자!",
  snow:  "🌨 눈보라에 한기가 스며든다 — 불을 피하자!",
  dust:  "🌪 황사가 목을 조인다 — 물 한 모금의 여유를",
};
export function exposureResistance(neigongScore) {
  const s = Math.max(0, Math.min(100, Number.isFinite(Number(neigongScore)) ? Number(neigongScore) : 0));
  const rank = continuousRank(s);
  const t = Math.max(0, Math.min(1, (rank - 1) / (TOTAL_RANKS - 1)));
  return Math.round(EXPOSURE_RESIST_MAX * Math.pow(t, 0.85) * 10000) / 10000;
}
function exposureResistanceOf(v) {
  if (v && typeof v === "object") {
    if (Number.isFinite(Number(v.rank))) {
      const r = Math.max(1, Math.min(TOTAL_RANKS, Number(v.rank)));
      const t = (r - 1) / (TOTAL_RANKS - 1);
      return Math.round(EXPOSURE_RESIST_MAX * Math.pow(t, 0.85) * 10000) / 10000;
    }
    return exposureResistance(Number(v.score) || 0);
  }
  return exposureResistance(Number(v) || 0);
}
export function weatherExposureDrain(wx, opts = {}) {
  const none = { hpPerSec: 0, energyPerSec: 0, label: "" };
  if (!wx) return none;
  if (opts.sheltered || opts.downed || opts.frozen) return none;
  const kind = String(wx.kind || "");
  const range = EXPOSURE_RANGE[kind];
  if (!range) return none;
  const rawT = opts.intensity != null ? opts.intensity : wx.intensity;
  const t = Math.max(0.25, Math.min(1, Number.isFinite(Number(rawT)) ? Number(rawT) : 0.7));
  const k = (t - 0.25) / 0.75;
  const keep = 1 - exposureResistanceOf(opts.neigongRankOrScore);
  const lat = Number(opts.lat);
  const terrain = opts.terrain || "";
  const cold = kind === "snow" &&
    ((Number.isFinite(lat) && lat >= 38) || terrain === "mountain" || terrain === "snow")
    ? EXPOSURE_COLD_BONUS : 1;
  const hp = (range.hp[0] + (range.hp[1] - range.hp[0]) * k) * cold * keep;
  const energy = (range.energy[0] + (range.energy[1] - range.energy[0]) * k) * cold * keep;
  const r4 = (x) => Math.round(x * 10000) / 10000;
  return { hpPerSec: r4(hp), energyPerSec: r4(energy), label: EXPOSURE_LABEL[kind] || "" };
}

// ---------- 런타임 (게임 상태 연동) ----------
/** 현재 위치의 기후 입력: 거점은 거점 지리, 야외는 월드 좌표 지형·위도. */
export function climateInputHere() {
  const clock = clockOf(S.gameMin);
  const hour = clock.hour + clock.minute / 60;
  if (S.wilderness) {
    const { worldX, worldZ } = S.wilderness;
    const info = terrainAtWorld(worldX, worldZ);
    return { terrain: info.terrain, lat: lonLatFromWorld(worldX, worldZ).lat,
      elevation: S.player.pos.y, hour };
  }
  const hub = hubWorldPos(S.locationId);
  const geo = hubGeo(S.locationId);
  const info = hub ? terrainAtWorld(hub.x, hub.z) : { terrain: "plain" };
  return { terrain: info.terrain, lat: geo ? geo.lat : 34,
    elevation: S.player.pos.y, hour };
}

/** 날씨 상태가 없으면 첫 하늘을 굴린다 (새 게임·구버전 세이브). */
export function ensureWeather() {
  if (!S.weather || !sanitizeWeather(S.weather))
    S.weather = initialWeather(climateInputHere(), S.gameMin,
      20261227 + (S.questSeed % 997));
  return S.weather;
}
export const currentWeather = () => ensureWeather();
let effectsCache = { key: "", effects: null };
export function currentWeatherEffects() {
  const w = ensureWeather();
  const key = `${w.kind}:${w.intensity}`;
  if (effectsCache.key !== key)
    effectsCache = { key, effects: weatherEffects(w.kind, w.intensity) };
  return effectsCache.effects;
}
export const weatherHudLine = () => weatherLine(ensureWeather(), S.gameMin);

/** 새 게임: 하늘을 비워 출신 거점 기후로 다시 굴리게 한다. */
export function resetWeather() { S.weather = null; effectsCache = { key: "", effects: null }; }

/** 디버그·하네스용 강제 날씨. 실제 전이는 updateWeather가 맡는다. */
export function forceWeather(kind, intensity = 0.85, durationMin = 600) {
  const prev = ensureWeather();
  S.weather = {
    kind, intensity,
    sinceGameMin: S.gameMin, untilGameMin: S.gameMin + durationMin,
    seed: prev.seed + 1, regionKey: weatherRegionKey(climateInputHere()),
  };
  return S.weather;
}

let updateCounter = 0;
/**
 * sim 틱에서 호출. 만료/기후 구역 변경 시에만 다시 굴리고,
 * 종류가 바뀌면 바뀐 kind를 반환한다 (토스트는 sim이 낸다).
 * 지형 판정 비용을 줄이려 1초(30틱)에 한 번만 구역을 확인한다.
 */
export function updateWeather() {
  const w = ensureWeather();
  if (S.gameMin < w.sinceGameMin) { // 시간 되감기(세이브 로드 등): 구간을 현재로 당긴다
    const span = Math.max(60, w.untilGameMin - w.sinceGameMin);
    S.weather = { ...w, sinceGameMin: S.gameMin, untilGameMin: S.gameMin + span };
    return null;
  }
  const expired = S.gameMin >= w.untilGameMin;
  if (!expired && (++updateCounter % 30 !== 0)) return null;
  const { state, changed } = advanceWeather(w, climateInputHere(), S.gameMin);
  S.weather = state;
  return changed ? state.kind : null;
}
