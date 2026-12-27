// weather.ts — 날씨 상태·기후·영향 (순수 로직)
// 설계: docs/weather.md, docs/spec-review.md 우선순위 7번 "날씨".
// 거점·야외 공통으로 하나의 날씨 상태가 흐르고, 지역(지형·위도·고도)과
// 계절이 다음 날씨의 확률을 정한다. 전이는 시드 RNG로 결정적이라
// 세이브/로드와 (장차) 멀티 동기화에서 같은 하늘이 재현된다.
// 연출(파티클·안개·등롱)과 소리는 게임 레이어가 이 규칙을 읽어 그린다.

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
