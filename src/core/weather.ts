// weather.ts — 날씨 상태·기후·영향 (순수 로직)
// 설계: docs/weather.md, docs/spec-review.md 우선순위 7번 "날씨".
// 거점·야외 공통으로 하나의 날씨 상태가 흐르고, 지역(지형·위도·고도)과
// 계절이 다음 날씨의 확률을 정한다. 전이는 시드 RNG로 결정적이라
// 세이브/로드와 (장차) 멀티 동기화에서 같은 하늘이 재현된다.
// 연출(파티클·안개·등롱)과 소리는 게임 레이어가 이 규칙을 읽어 그린다.
import { continuousRank, TOTAL_RANKS } from "./realm.ts";

export const WEATHER_KINDS = [
  "clear",  // 맑음
  "cloudy", // 흐림
  "rain",   // 비
  "storm",  // 폭우 (천둥)
  "fog",    // 안개
  "snow",   // 눈
  "dust",   // 황사·모래바람 (서역 사막)
] as const;
export type WeatherKind = typeof WEATHER_KINDS[number];

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: "맑음", cloudy: "흐림", rain: "비", storm: "폭우",
  fog: "안개", snow: "눈", dust: "황사",
};
export const WEATHER_ICON: Record<WeatherKind, string> = {
  clear: "☀", cloudy: "☁", rain: "🌧", storm: "⛈",
  fog: "🌫", snow: "🌨", dust: "🌪",
};
/** 날씨가 바뀔 때 토스트로 알리는 한 줄. */
export const WEATHER_ANNOUNCE: Record<WeatherKind, string> = {
  clear: "☀ 하늘이 개었다. 강호의 길이 또렷하다",
  cloudy: "☁ 구름이 하늘을 덮었다",
  rain: "🌧 비가 내리기 시작했다. 사람들은 처마 밑으로 모인다",
  storm: "⛈ 폭우가 쏟아진다! 천둥이 산을 울린다",
  fog: "🌫 안개가 자욱하다. 앞이 잘 보이지 않는다",
  snow: "🌨 눈이 내린다. 발자국이 길 위에 남는다",
  dust: "🌪 황사가 몰아친다. 눈을 뜨기 어렵다",
};

export interface WeatherState {
  kind: WeatherKind;
  /** 세기 0.3~1. 맑음/흐림에서는 연출 강도로만 쓴다. */
  intensity: number;
  sinceGameMin: number;
  untilGameMin: number;
  /** 전이 RNG 시드. 굴릴 때마다 증가해 결정성을 유지한다. */
  seed: number;
  /** 기후 구역 키 (지형:위도대). 바뀌면 날씨를 다시 굴릴 수 있다. */
  regionKey: string;
}

// ---------- 계절 ----------
// 1년 = 360일(계절마다 90일), 1일차는 봄 첫날. 하루가 실제 4시간이라
// 계절 변화는 장기 플레이의 배경이고, 당장의 날씨는 지역 기후가 지배한다.
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type SeasonId = typeof SEASONS[number];
export const SEASON_LABEL: Record<SeasonId, string> = {
  spring: "봄", summer: "여름", autumn: "가을", winter: "겨울",
};
export function seasonOf(gameMin: number): { id: SeasonId; name: string; dayOfYear: number } {
  const day = Math.max(0, Math.floor(gameMin / 1440));
  const dayOfYear = day % 360;
  const id = SEASONS[Math.min(3, Math.floor(dayOfYear / 90))];
  return { id, name: SEASON_LABEL[id], dayOfYear };
}

// ---------- 기후 ----------
// 지형(data/geography.json terrain)별 기본 가중치. 위도·고도·계절·시각이
// 곱해져 지역 하늘이 갈린다: 강남 수향은 비·안개, 남만 밀림은 폭우,
// 북해 설원은 눈, 서역 사막은 황사, 산악 문파는 안개·눈.
export interface ClimateInput {
  terrain?: string | null;  // plain/mountain/water/jungle/desert/snow
  lat?: number | null;      // 위도 (북위)
  elevation?: number | null; // 고도 m (플레이어 y 근사)
  hour?: number | null;     // 게임 시각 0~24 (새벽 안개 등)
}
const BASE_WEIGHTS: Record<string, Record<WeatherKind, number>> = {
  plain:    { clear: 34, cloudy: 26, rain: 16, storm: 4,  fog: 8,  snow: 3,  dust: 2 },
  water:    { clear: 26, cloudy: 26, rain: 26, storm: 7,  fog: 13, snow: 1,  dust: 0 },
  jungle:   { clear: 20, cloudy: 24, rain: 34, storm: 10, fog: 12, snow: 0,  dust: 0 },
  mountain: { clear: 30, cloudy: 24, rain: 14, storm: 5,  fog: 16, snow: 7,  dust: 0 },
  snow:     { clear: 24, cloudy: 22, rain: 2,  storm: 2,  fog: 14, snow: 36, dust: 0 },
  desert:   { clear: 52, cloudy: 16, rain: 2,  storm: 1,  fog: 2,  snow: 0,  dust: 27 },
};

/** 기후 구역 키: 같은 구역 안에서는 하늘이 이어지고, 넘으면 다시 굴릴 수 있다. */
export function weatherRegionKey(input: ClimateInput = {}): string {
  const terrain = input.terrain && BASE_WEIGHTS[input.terrain] ? input.terrain : "plain";
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : 34;
  return `${terrain}:${Math.floor(lat / 6)}`;
}

export function weatherWeights(
  input: ClimateInput = {}, gameMin = 540,
): Record<WeatherKind, number> {
  const terrain = input.terrain && BASE_WEIGHTS[input.terrain] ? input.terrain : "plain";
  const w = { ...BASE_WEIGHTS[terrain] };
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : 34;
  const elev = typeof input.elevation === "number" && Number.isFinite(input.elevation)
    ? input.elevation : 0;
  const hour = typeof input.hour === "number" && Number.isFinite(input.hour)
    ? ((input.hour % 24) + 24) % 24 : 12;
  const season = seasonOf(gameMin).id;

  // 위도: 북쪽일수록 눈, 남쪽일수록 비. 남쪽 저지대에서는 눈이 오지 않는다.
  if (lat >= 40) { w.snow *= 2.2; w.rain *= 0.6; }
  else if (lat >= 36) w.snow *= 1.4;
  if (lat <= 27) { w.rain *= 1.35; w.storm *= 1.3; if (terrain !== "mountain") w.snow = 0; }
  if (lat <= 24 && terrain !== "snow") w.snow = 0;
  // 고도: 산 위는 안개가 잦고, 겨울·북쪽 산은 눈이 쌓인다.
  if (elev > 8) { w.fog *= 1.5; w.snow *= 1.6; w.clear *= 0.85; }
  // 계절
  if (season === "summer") {
    w.rain *= 1.5; w.storm *= 1.9; w.fog *= 0.7;
    if (terrain !== "snow" && lat < 42) w.snow *= 0.05;
  } else if (season === "winter") {
    w.snow *= lat >= 33 || terrain === "mountain" || terrain === "snow" ? 2.4 : 0.7;
    w.rain *= 0.55; w.storm *= 0.4; w.clear *= 1.1;
  } else if (season === "spring") {
    w.rain *= 1.2; w.fog *= 1.25; w.dust *= 1.5;
  } else { // 가을: 맑고, 새벽 안개가 잦다
    w.clear *= 1.3; w.fog *= 1.3; w.rain *= 0.8;
  }
  // 시각: 안개는 새벽~아침, 폭우는 오후에 몰린다.
  if (hour >= 4 && hour < 9.5) w.fog *= 1.9;
  if (hour >= 13 && hour < 19) w.storm *= 1.4;
  if (hour >= 20 || hour < 4) w.fog *= 1.25;
  for (const k of WEATHER_KINDS) w[k] = Math.max(0, w[k]);
  return w;
}

// 전이 편향: 하늘은 한 번에 뒤집히지 않는다 (맑음→흐림→비→폭우→흐림…).
const TRANSITION_BIAS: Record<WeatherKind, Partial<Record<WeatherKind, number>>> = {
  clear:  { clear: 0.45, cloudy: 1.8, rain: 0.45, storm: 0.15, fog: 0.8, snow: 0.5, dust: 0.7 },
  cloudy: { clear: 1.1, cloudy: 0.5, rain: 1.7, storm: 0.8, fog: 1.3, snow: 1.3, dust: 0.8 },
  rain:   { clear: 0.55, cloudy: 1.6, rain: 0.55, storm: 1.5, fog: 1.1, snow: 0.6, dust: 0.1 },
  storm:  { clear: 0.35, cloudy: 1.5, rain: 1.8, storm: 0.4, fog: 0.8, snow: 0.3, dust: 0.05 },
  fog:    { clear: 1.5, cloudy: 1.3, rain: 0.8, storm: 0.3, fog: 0.45, snow: 0.7, dust: 0.3 },
  snow:   { clear: 1.1, cloudy: 1.5, rain: 0.4, storm: 0.3, fog: 1.0, snow: 0.55, dust: 0.1 },
  dust:   { clear: 1.4, cloudy: 1.2, rain: 0.5, storm: 0.4, fog: 0.4, snow: 0.2, dust: 0.5 },
};
const DURATION_HOURS: Record<WeatherKind, [number, number]> = {
  clear: [4, 9], cloudy: [3, 7], rain: [2, 5], storm: [1, 2.5],
  fog: [1.5, 4], snow: [3, 8], dust: [2, 5],
};
const INTENSITY_RANGE: Record<WeatherKind, [number, number]> = {
  clear: [0.3, 0.6], cloudy: [0.4, 0.8], rain: [0.45, 1], storm: [0.7, 1],
  fog: [0.5, 1], snow: [0.4, 1], dust: [0.5, 1],
};

/** 결정적 RNG (mulberry32). 같은 시드면 같은 하늘 전이가 재현된다. */
export function weatherRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 다음 날씨를 굴린다. prev가 있으면 전이 편향을, 없으면 기후 가중치만 쓴다. */
export function rollWeather(
  prev: WeatherKind | null, input: ClimateInput, gameMin: number, rng: () => number,
): { kind: WeatherKind; intensity: number; durationMin: number } {
  const w = weatherWeights(input, gameMin);
  if (prev) for (const k of WEATHER_KINDS) w[k] *= TRANSITION_BIAS[prev][k] ?? 1;
  let total = 0;
  for (const k of WEATHER_KINDS) total += w[k];
  let pick = rng() * (total || 1);
  let kind: WeatherKind = "clear";
  for (const k of WEATHER_KINDS) { pick -= w[k]; if (pick <= 0) { kind = k; break; } }
  const [i0, i1] = INTENSITY_RANGE[kind];
  const [d0, d1] = DURATION_HOURS[kind];
  return {
    kind,
    intensity: i0 + rng() * (i1 - i0),
    durationMin: Math.round((d0 + rng() * (d1 - d0)) * 60),
  };
}

/** 새 게임 첫 하늘: 첫날 아침은 맑거나 흐리게 시작해 세계를 먼저 보여준다. */
export function initialWeather(
  input: ClimateInput, gameMin: number, seed = 20261227,
): WeatherState {
  const rng = weatherRng(seed);
  const kind: WeatherKind = rng() < 0.65 ? "clear" : "cloudy";
  const [d0, d1] = DURATION_HOURS[kind];
  return {
    kind, intensity: 0.4 + rng() * 0.3,
    sinceGameMin: gameMin,
    untilGameMin: gameMin + Math.round((d0 + rng() * (d1 - d0)) * 60),
    seed: seed + 1, regionKey: weatherRegionKey(input),
  };
}

/**
 * 날씨 전진 판정 (순수). 만료됐거나, 기후 구역을 넘어 지금 날씨가 그곳
 * 하늘과 맞지 않으면(밀림의 눈, 사막 밖 황사 등) 다시 굴린다.
 * 구역이 바뀌어도 절반은 하늘이 이어진다 (경계에서 하늘이 튀지 않게).
 */
export function advanceWeather(
  state: WeatherState, input: ClimateInput, gameMin: number,
): { state: WeatherState; changed: boolean } {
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

// ---------- 영향 ----------
// 최소 2개가 아니라 시야·이동·소문·NPC 동선 네 축에 모두 닿는다.
// 수치는 "체감되지만 플레이를 막지 않는" 선: 폭우에도 길은 갈 수 있다.
export interface WeatherEffects {
  /** 이 영향값을 만든 날씨 종류 (노출·안개 벽 판정이 읽는다) */
  kind: WeatherKind;
  /** 세기 0.25~1로 클램프한 값 (노출·안개 벽 판정이 읽는다) */
  intensity: number;
  /** 시야 배율 0.3~1 (안개 밀도·NPC 이름표/메시 표시·목격 범위) */
  visibility: number;
  /** 플레이어 도보/승마 속도 배율 */
  moveFactor: number;
  /** 경공 대시 속도 배율 (내공이라 덜 받는다) */
  dashFactor: number;
  /** NPC 이동 속도 배율 */
  npcMoveFactor: number;
  /** 소문 전파 거리 배율 */
  rumorRangeFactor: number;
  /** 소문 전파 확률 배율 */
  rumorProbFactor: number;
  /** 범죄 목격 범위 배율 */
  witnessFactor: number;
  /** 비를 피해 처마·집으로 모이는 날씨인가 (NPC 동선) */
  shelter: boolean;
  /** 태양 강도 배율 */
  sunFactor: number;
  /** 하늘 회색 혼합 0~1 */
  skyGrey: number;
  /** 안개 밀도 배율 (scene.fog) */
  fogDensityFactor: number;
  /** 안개 색 틴트 (hex) 또는 null */
  fogTint: number | null;
  /** 등롱 글로우/광원 배율 (비 오는 밤 객잔 등롱) */
  lanternFactor: number;
  precip: "none" | "rain" | "snow" | "dust";
  /** 강수 파티클 비율 0~1 */
  precipRate: number;
}
const EFFECT_BASE: Record<WeatherKind, WeatherEffects> = {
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
/** 세기(intensity)로 중립값(1 또는 0)에서 영향 쪽으로 보간한다. */
export function weatherEffects(kind: WeatherKind, intensity = 0.7): WeatherEffects {
  const base = EFFECT_BASE[kind] || EFFECT_BASE.clear;
  const t = Math.max(0.25, Math.min(1, Number.isFinite(intensity) ? intensity : 0.7));
  const toward = (neutral: number, v: number) => neutral + (v - neutral) * t;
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

/** 처마 밑으로 모이는 활동 판정: 여가·밤나들이(직업이 아닌 경우)는 집으로. */
export function shelterActivity(
  activity: string, profile: string | null, effects: WeatherEffects,
): string {
  if (!effects.shelter) return activity;
  if (activity === "leisure") return "home";
  if (activity === "nightlife" &&
      !["sapa", "wanted", "gisaeng", "informant", "gambling"].includes(profile || ""))
    return "home";
  return activity;
}

// ---------- 짙은 안개 벽 (FogExp2 밀도) ----------
// 세기 0.85~1.0의 안개는 FogExp2 밀도 0.042~0.056 → 18~25m부터 뚜렷하게 흐려지고
// 30~35m 밖은 백색 장막(30m 불투명도 0.79~0.94), 0~8m의 발밑·캐릭터는 선명하다.
// clear(1.0)·cloudy(1.25)는 기존의 맑은 공기 그대로(밀도 ≈ 0.0027~0.0036).
// 식: density = 0.52/far + GAIN·(fogDensityFactor-1)^POWER.
//   fog 0.85 → 3.21 → 0.0436 · fog 1.0 → 3.6 → 0.0558
//   storm 1.0 → 2.3 → 0.0205 · dust 0.9 → 2.44 → 0.0235 · snow 0.9 → 1.9 → 0.0127
//   rain 0.9 → 1.63 → 0.0085  (폭우·황사·눈도 확실히 시야가 좁아진다)
// 실내(열린 건물 안·길가 객잔/폐사찰 반경)에서는 방이 뿌옇게 덮이지 않게 0.22배만 남긴다.
export const FOG_WALL_GAIN = 0.0115;
export const FOG_WALL_POWER = 1.6;
export const INDOOR_FOG_FACTOR = 0.22;
export const FOG_WALL_MAX = 0.056; // 가장 짙은 안개 상한(30m 불투명도 0.94)
/** 날씨 영향값으로부터 FogExp2 안개 밀도(1/m)를 구한다. far는 기존 scene.fog.far. */
export function fogDensityForWeather(
  far: number,
  wx: Pick<WeatherEffects, "fogDensityFactor"> | { fogDensityFactor?: number } | null | undefined,
  indoor = false,
): number {
  const farSafe = Number.isFinite(far) ? Math.max(40, far) : 190;
  const base = 0.52 / farSafe;
  const f = Math.max(1, Number(wx && wx.fogDensityFactor) || 1);
  const thick = FOG_WALL_GAIN * Math.pow(f - 1, FOG_WALL_POWER);
  return indoor ? base + thick * INDOOR_FOG_FACTOR : Math.min(FOG_WALL_MAX, base + thick);
}
/** 거리 d(m)에서 FogExp2 불투명도: 1 - exp(-(d·rho)^2). 1이면 완전히 가려진다. */
export function fogOpacityAt(distance: number, density: number): number {
  const o = Math.max(0, distance) * Math.max(0, density);
  return 1 - Math.exp(-(o * o));
}
// ---------- 수묵 원경 산맥(inkHorizon) 안개 휘장 (#5230) ----------
// 항주 등 거점 지평선의 inkHorizon 링은 커스텀 셰이더(fog:false)라 FogExp2를 받지 않는다.
// 그래서 짙은 안개(0.85)일 때도 진한 먹빛 띠가 하늘 위에 그대로 떠 보였다.
// 날씨 안개가 짙어질수록(fogDensityFactor 상승) 이 원경 링의 불투명도를 0으로 빼고
// 색을 안개색으로 섞어, 하늘·지평선·먼 산이 한 색의 안개로 매끈하게 이어지게 한다.
// clear(1.0)·cloudy(1.25)는 veil 0~0.17이라 맑은 날 수묵 산수 풍경은 그대로 남는다.
export const HORIZON_FOG_FADE_FACTOR = 1.5; // fogDensityFactor - 1 이 이 값에 닿으면 완전히 사라진다
export function horizonFogVeil(fogDensityFactor: number): number {
  const f = Number.isFinite(Number(fogDensityFactor)) ? Number(fogDensityFactor) : 1;
  return Math.max(0, Math.min(1, (Math.max(1, f) - 1) / HORIZON_FOG_FADE_FACTOR));
}

// ---------- 야외 노출 (비·폭우·눈) 체력/기력 손실 + 피난 + 내공 내성 ----------
// 비·폭우·눈을 야외에서 맞으면 체력과 기력이 서서히 빠지고, 지붕(열린 건물 안·
// 길가 객잔/폐사찰) 아래에 있으면 즉시 0이 된다. clear/cloudy/fog는 손실 없음,
// 황사만 아주 미세한 기력 손실. 내공(5축 innerQi 점수 0..100)이 깊을수록
// 범인 초입 0% → 현경 완숙 65%까지 경감한다. 체력은 자연 날씨로는 1 아래로
// 내려가지 않는다(기상 피해로 쓰러지지 않음 — 저체력 경고만 낸다).
export const EXPOSURE_RESIST_MAX = 0.65;   // 현경 완숙(내공 100) 경감률
export const EXPOSURE_COLD_BONUS = 1.3;    // 북부(lat>=38)·산악·설원 한기 +30%
export const EXPOSURE_HP_FLOOR = 1;        // 자연 날씨 피해의 체력 하한
const EXPOSURE_RANGE: Record<string, { hp: [number, number]; energy: [number, number] }> = {
  rain:  { hp: [0.12, 0.25], energy: [0.45, 0.9] },
  storm: { hp: [0.45, 0.85], energy: [0.9, 1.6] },
  snow:  { hp: [0.35, 0.75], energy: [0.7, 1.3] },
  dust:  { hp: [0, 0], energy: [0, 0.15] },
};
const EXPOSURE_LABEL: Record<string, string> = {
  rain:  "🌧 찬 비에 옷이 젖는다 — 처마 밑으로 피하자",
  storm: "⛈ 폭우에 몸이 얼어붙는다 — 지붕 아래로 피하자!",
  snow:  "🌨 눈보라에 한기가 스며든다 — 불을 피하자!",
  dust:  "🌪 황사가 목을 조인다 — 물 한 모금의 여유를",
};

export interface ExposureOptions {
  /** 지붕 아래(열린 건물 안·길가 객잔/폐사찰)인가 — 즉시 0 */
  sheltered?: boolean;
  /** 내공 점수(0..100) 또는 {score}·{rank}(1..36) 경지 */
  neigongRankOrScore?: number | { score?: number; rank?: number } | null;
  terrain?: string | null;
  lat?: number | null;
  elev?: number | null;
  /** 세기 0.25~1 (없으면 wx.intensity) */
  intensity?: number | null;
  /** 쓰러진 상태면 0 */
  downed?: boolean;
  /** 시간 정지(?test=1&freeze=1 등)면 0 */
  frozen?: boolean;
}
export interface ExposureDrain {
  hpPerSec: number;
  energyPerSec: number;
  label: string;
}

/** 내공 내성: 5축 내공 점수 0 → 0%, 100(현경 완숙) → 65%. 경지 단계에 따라 단조 증가. */
export function exposureResistance(neigongScore: number): number {
  const s = Math.max(0, Math.min(100, Number.isFinite(Number(neigongScore)) ? Number(neigongScore) : 0));
  const rank = continuousRank(s);
  const t = Math.max(0, Math.min(1, (rank - 1) / (TOTAL_RANKS - 1)));
  return Math.round(EXPOSURE_RESIST_MAX * Math.pow(t, 0.85) * 10000) / 10000;
}
function exposureResistanceOf(v: ExposureOptions["neigongRankOrScore"]): number {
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

/** 비·폭우·눈 야외 노출의 초당 체력·기력 손실과 안내 문구. 순수 함수. */
export function weatherExposureDrain(
  wx: Pick<WeatherEffects, "kind" | "intensity"> | { kind?: string; intensity?: number } | null | undefined,
  opts: ExposureOptions = {},
): ExposureDrain {
  const none: ExposureDrain = { hpPerSec: 0, energyPerSec: 0, label: "" };
  if (!wx) return none;
  if (opts.sheltered || opts.downed || opts.frozen) return none;
  const kind = String(wx.kind || "");
  const range = EXPOSURE_RANGE[kind];
  if (!range) return none; // clear / cloudy / fog
  const rawT = opts.intensity != null ? opts.intensity : wx.intensity;
  const t = Math.max(0.25, Math.min(1, Number.isFinite(Number(rawT)) ? Number(rawT) : 0.7));
  const k = (t - 0.25) / 0.75; // 0.25 → 0, 1.0 → 1
  const keep = 1 - exposureResistanceOf(opts.neigongRankOrScore);
  const lat = Number(opts.lat);
  const terrain = opts.terrain || "";
  const cold = kind === "snow" &&
    ((Number.isFinite(lat) && lat >= 38) || terrain === "mountain" || terrain === "snow")
    ? EXPOSURE_COLD_BONUS : 1;
  const hp = (range.hp[0] + (range.hp[1] - range.hp[0]) * k) * cold * keep;
  const energy = (range.energy[0] + (range.energy[1] - range.energy[0]) * k) * cold * keep;
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return { hpPerSec: r4(hp), energyPerSec: r4(energy), label: EXPOSURE_LABEL[kind] || "" };
}

// ---------- 세이브 ----------
/** 세이브에서 읽은 날씨를 정리한다. 깨졌으면 null (호출자가 새로 굴린다). */
export function sanitizeWeather(raw: unknown): WeatherState | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!WEATHER_KINDS.includes(r.kind as WeatherKind)) return null;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
  const intensity = num(r.intensity), since = num(r.sinceGameMin);
  const until = num(r.untilGameMin), seed = num(r.seed);
  if (intensity === null || since === null || until === null || seed === null) return null;
  return {
    kind: r.kind as WeatherKind,
    intensity: Math.max(0.25, Math.min(1, intensity)),
    sinceGameMin: since,
    untilGameMin: Math.max(until, since),
    seed: Math.floor(seed),
    regionKey: typeof r.regionKey === "string" ? r.regionKey : "",
  };
}

/** HUD 한 줄: "🌧 비 · 봄" */
export function weatherLine(state: WeatherState, gameMin: number): string {
  return `${WEATHER_ICON[state.kind]} ${WEATHER_LABEL[state.kind]} · ${seasonOf(gameMin).name}`;
}
