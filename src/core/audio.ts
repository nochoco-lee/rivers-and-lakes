// audio.ts — 소리 장면 판정·믹스·설정 (순수 로직)
// 설계: docs/audio.md, docs/spec-review.md 우선순위 6번 "소리".
// 실제 WebAudio 합성은 게임 레이어(src/game/audio.js)가 맡고, 여기서는
// "어디서·언제 어떤 환경음이 얼마나 들리는가"와 음소거/볼륨 상한 같은
// 규칙만 정한다. 브라우저 API를 쓰지 않으므로 Node에서 테스트할 수 있다.

export const AUDIO_LAYERS = [
  "wind",      // 바람 (산·야외·설원)
  "water",     // 물소리 (운하·강·나루터)
  "market",    // 시장 웅성거림·노점 소리
  "inn",       // 객잔 내부: 웅성거림·잔 부딪힘·현악 뜯기
  "nightlife", // 홍등가: 기루 현악·북·웃음 섞인 웅성거림
  "birds",     // 새벽·낮 새소리
  "crickets",  // 밤 풀벌레
  "rain",      // 빗소리 (실내에서는 지붕 빗소리, docs/weather.md)
] as const;
export type AudioLayer = typeof AUDIO_LAYERS[number];
export type AmbientMix = Record<AudioLayer, number>;

/** 마스터 게인 상한. 절차 합성은 피크가 튀기 쉬워 낮게 잡고 컴프레서와 겹친다. */
export const MASTER_VOLUME_CAP = 0.45;
export const DEFAULT_AUDIO_VOLUME = 0.8;
/** 동시에 울릴 수 있는 단발 보이스 상한 (성능·클리핑 방지). */
export const MAX_AUDIO_VOICES = 24;

export interface AudioSettings { muted: boolean; volume: number }
export const defaultAudioSettings = (): AudioSettings =>
  ({ muted: false, volume: DEFAULT_AUDIO_VOLUME });

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/** 세이브에서 읽은 설정을 안전하게 정리한다. 구버전(없음)은 기본값. */
export function sanitizeAudioSettings(raw: unknown): AudioSettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultAudioSettings();
  const r = raw as { muted?: unknown; volume?: unknown };
  return {
    muted: r.muted === true,
    volume: typeof r.volume === "number" && Number.isFinite(r.volume)
      ? clamp01(r.volume) : DEFAULT_AUDIO_VOLUME,
  };
}

/** 실제 마스터 게인: 음소거면 0, 아니면 볼륨 × 상한을 넘지 않는다. */
export function effectiveMasterGain(settings: AudioSettings): number {
  const s = sanitizeAudioSettings(settings);
  return s.muted ? 0 : s.volume * MASTER_VOLUME_CAP;
}

/** 자동재생 정책: 오디오 컨텍스트는 첫 사용자 입력 뒤에만 시작한다. */
export function canStartAudio(userGesture: boolean, hasAudioContext: boolean): boolean {
  return userGesture && hasAudioContext;
}

export interface AudioSceneInput {
  /** 야외(거점 밖)인가. */
  wilderness?: boolean;
  /** 거점 종류: city/village/sect/sapa/magyo/seoe (data/worldmap.json kind). */
  locationKind?: string | null;
  /** 레이아웃 구역 종류: orthodox/alley/border/canal/residential/gate. */
  zoneKind?: string | null;
  /** 들어간 열린 건물의 시설: inn/gisaeng/gambling/tea/restaurant/shop 등. */
  facility?: string | null;
  /** 길가 객잔 안전 반경 안인가. */
  insideRoadsideInn?: boolean;
  /** 물 구역 안이거나 물가인가 (운하·강·나루터). */
  nearWater?: boolean;
  /** 야외 지형: plain/mountain/water/jungle/desert/snow 등. */
  terrain?: string | null;
  /** 게임 시각 (0~24, 소수 허용). */
  hour?: number;
  /** 근처(반경 ~25m) NPC 수. 웅성거림 밀도에 반영한다. */
  npcNear?: number;
  /** 고도(m). 높을수록 바람이 세진다. */
  elevation?: number;
  /** 날씨 종류 (core/weather.ts WeatherKind). 비/폭우면 빗소리 레이어. */
  weatherKind?: string | null;
  /** 날씨 세기 0.3~1. */
  weatherIntensity?: number;
}

const DAY_KEYS: Array<[number, number]> = [
  [0, 0], [4.5, 0], [6, 0.35], [7.5, 1], [17, 1], [18.5, 0.45], [20, 0], [24, 0],
];
/** 낮 정도 0~1 (새벽·황혼은 중간). */
export function dayFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    const [h0, v0] = DAY_KEYS[i], [h1, v1] = DAY_KEYS[i + 1];
    if (h >= h0 && h <= h1) return v0 + (v1 - v0) * ((h - h0) / (h1 - h0));
  }
  return 0;
}

const emptyMix = (): AmbientMix => ({
  wind: 0, water: 0, market: 0, inn: 0, nightlife: 0, birds: 0, crickets: 0, rain: 0,
});

/**
 * 장소·시간대·주변 인구로 환경음 레이어 게인(0~1)을 정한다.
 * 실내(facility)에서는 바깥 소리가 줄고 그 시설의 소리가 주인공이 된다.
 */
export function ambientMixFor(input: AudioSceneInput = {}): AmbientMix {
  const mix = emptyMix();
  const hour = typeof input.hour === "number" && Number.isFinite(input.hour)
    ? input.hour : 12;
  const day = dayFactor(hour);
  const night = 1 - day;
  const crowd = clamp01((input.npcNear ?? 0) / 18);
  const indoor = !!input.facility;
  const kind = input.locationKind || null;
  const zone = input.zoneKind || null;
  const terrain = input.terrain || null;

  // 바람: 야외·산·높은 곳에서 세고, 실내에서는 거의 사라진다.
  let wind = input.wilderness ? 0.38 : 0.14;
  if (terrain === "mountain" || terrain === "snow" || terrain === "desert") wind += 0.3;
  if (kind === "sect" || kind === "magyo") wind += 0.22;
  if (kind === "border") wind += 0.18; // 접경 황야 바람 // 산 위 문파·요새
  if (kind === "seoe") wind += 0.1;
  wind += clamp01(((input.elevation ?? 0) - 4) / 30) * 0.25;
  wind *= 0.85 + night * 0.3; // 밤바람이 조금 더 들린다
  mix.wind = indoor ? wind * 0.12 : wind;

  // 물: 물가·운하 구역·나루터에서. 실내에서는 창밖 소리로 약해진다.
  let water = 0;
  if (input.nearWater) water = 0.68;
  else if (zone === "canal") water = 0.5;
  else if (terrain === "water") water = 0.45;
  mix.water = indoor ? water * 0.3 : water;

  // 시장: 시전 거리(border)가 낮에 가장 시끄럽고, 밤에는 문을 닫는다.
  let market = 0;
  if (!input.wilderness && !indoor) {
    if (zone === "border") market = 0.85;
    else if (zone === "gate") market = 0.5;
    else if (zone === "residential") market = 0.3;
    else if (zone === "orthodox" || zone === "office") market = 0.22;
    else if (zone === "alley") market = 0.18;
    else if (kind === "city") market = 0.55;
    else if (kind === "village") market = 0.4;
    else if (kind === "sapa") market = 0.35;
    else if (kind === "border") market = 0.6; // 접경 장터 웅성거림
    market *= 0.12 + day * 0.88;          // 밤 시장 소음 급감
    market *= 0.45 + crowd * 0.55;        // 사람이 없으면 웅성거림도 없다
  }
  mix.market = market;

  // 객잔: 객잔·주점·다관 실내와 길가 객잔이 주인공. 저녁에 가장 붐빈다.
  let inn = 0;
  if (input.facility === "inn" || input.facility === "restaurant") inn = 0.9;
  else if (input.facility === "tea") inn = 0.55;
  else if (input.insideRoadsideInn) inn = 0.75;
  else if (!input.wilderness && kind === "village" && !indoor) inn = 0.3;
  if (inn > 0) inn *= 0.55 + (1 - Math.abs(day - 0.35)) * 0.45; // 황혼~밤 초입 피크
  mix.inn = inn;

  // 홍등가: 밤에 살아난다. 기루·도박장 실내는 낮에도 그 분위기다.
  let nightlife = 0;
  if (input.facility === "gisaeng") nightlife = 0.95;
  else if (input.facility === "gambling" || input.facility === "blackmarket")
    nightlife = 0.6;
  else if (!input.wilderness && !indoor &&
      (zone === "alley" || kind === "sapa")) nightlife = 0.15 + night * 0.75;
  if (nightlife > 0 && !indoor) nightlife *= 0.5 + crowd * 0.5;
  mix.nightlife = nightlife;

  // 새·풀벌레: 도시 한복판·실내에서는 줄고, 야외·문파·마을에서 또렷하다.
  const nature = indoor ? 0.08
    : input.wilderness ? 1
    : kind === "sect" || kind === "village" || kind === "seoe" ? 0.75
    : kind === "city" ? 0.3 : 0.5;
  const dawn = clamp01(1 - Math.abs(hour - 6.2) / 2.2); // 새벽에 새가 가장 운다
  mix.birds = nature * (day * 0.55 + dawn * 0.5) *
    (terrain === "desert" || terrain === "snow" ? 0.25 : 1);
  mix.crickets = nature * night * 0.8 *
    (terrain === "snow" || terrain === "desert" ? 0.15 : 1);

  // 날씨 (docs/weather.md): 비/폭우는 빗소리가 주인공이 되고 바깥 소리가
  // 잦아든다. 실내에서는 지붕 빗소리로 줄고 객잔 웅성거림이 오히려 커진다
  // (비를 피해 사람들이 모인다). 눈·황사는 바람이 세지고 새·풀벌레가 멎는다.
  const wk = input.weatherKind || null;
  const wi = clamp01(typeof input.weatherIntensity === "number" &&
    Number.isFinite(input.weatherIntensity) ? input.weatherIntensity : 0.7);
  if (wk === "rain" || wk === "storm") {
    const base = wk === "storm" ? 0.95 : 0.5 + wi * 0.4;
    const roofed = indoor || !!input.insideRoadsideInn;
    mix.rain = roofed ? base * 0.48 : base;
    mix.wind = clamp01(mix.wind + (wk === "storm" ? 0.35 : 0.1) * wi * (indoor ? 0.3 : 1));
    mix.market *= wk === "storm" ? 0.3 : 0.55;
    mix.nightlife *= indoor ? 1 : 0.6;
    mix.birds *= 0.12; mix.crickets *= 0.25;
    if (mix.inn > 0) mix.inn = clamp01(mix.inn * 1.18);
  } else if (wk === "snow" || wk === "dust") {
    mix.wind = clamp01(mix.wind + (wk === "dust" ? 0.45 : 0.28) * wi * (indoor ? 0.25 : 1));
    mix.birds *= 0.2; mix.crickets *= 0.1; mix.market *= 0.6;
  } else if (wk === "fog") {
    mix.birds *= 0.45; mix.market *= 0.8;
  }

  for (const layer of AUDIO_LAYERS) mix[layer] = clamp01(mix[layer]);
  return mix;
}

/** 믹스에서 가장 큰 레이어 이름 (장면 라벨·디버그용). 전부 0이면 "quiet". */
export function dominantLayer(mix: AmbientMix): AudioLayer | "quiet" {
  let best: AudioLayer | "quiet" = "quiet", bestGain = 0.04;
  for (const layer of AUDIO_LAYERS)
    if (mix[layer] > bestGain) { best = layer; bestGain = mix[layer]; }
  return best;
}

// ---------- 효과음 스펙 ----------
export const AUDIO_SFX = [
  "swing", "hit", "hurt", "dash", "leap", "land", "footstep", "hoof",
  "tableBreak", "throwHit", "coin", "questComplete", "sectBell", "innDoor",
  "rankUp", "uiClick", "thunder",
] as const;
export type AudioSfx = typeof AUDIO_SFX[number];

export interface SfxSpec { durationSec: number; gain: number; cooldownMs: number }
/** 효과음별 길이·게인 상한·연타 쿨다운. 게인은 마스터 상한 아래에서 다시 곱해진다. */
export const SFX_SPECS: Record<AudioSfx, SfxSpec> = {
  swing:        { durationSec: 0.16, gain: 0.35, cooldownMs: 120 },
  hit:          { durationSec: 0.18, gain: 0.8,  cooldownMs: 90 },
  hurt:         { durationSec: 0.22, gain: 0.7,  cooldownMs: 180 },
  dash:         { durationSec: 0.42, gain: 0.55, cooldownMs: 250 },
  leap:         { durationSec: 0.25, gain: 0.4,  cooldownMs: 200 },
  land:         { durationSec: 0.14, gain: 0.5,  cooldownMs: 200 },
  footstep:     { durationSec: 0.09, gain: 0.32, cooldownMs: 90 },
  hoof:         { durationSec: 0.1,  gain: 0.45, cooldownMs: 90 },
  tableBreak:   { durationSec: 0.4,  gain: 0.85, cooldownMs: 300 },
  throwHit:     { durationSec: 0.2,  gain: 0.7,  cooldownMs: 150 },
  coin:         { durationSec: 0.35, gain: 0.45, cooldownMs: 200 },
  questComplete:{ durationSec: 0.9,  gain: 0.6,  cooldownMs: 800 },
  sectBell:     { durationSec: 1.6,  gain: 0.55, cooldownMs: 1500 },
  innDoor:      { durationSec: 0.5,  gain: 0.5,  cooldownMs: 800 },
  rankUp:       { durationSec: 1.1,  gain: 0.6,  cooldownMs: 800 },
  uiClick:      { durationSec: 0.06, gain: 0.25, cooldownMs: 60 },
  thunder:      { durationSec: 2.2,  gain: 0.75, cooldownMs: 4000 },
};
export const sfxSpec = (name: string): SfxSpec | null =>
  (SFX_SPECS as Record<string, SfxSpec>)[name] || null;

/** 발걸음 간격(초): 빠를수록 잦고, 말은 네 박자라 더 잦다. 멈추면 Infinity. */
export function footstepIntervalSec(speedMps: number, mounted = false): number {
  if (!Number.isFinite(speedMps) || speedMps < 0.6) return Infinity;
  const stride = mounted ? 2.6 : 1.55; // 한 걸음/한 박자 거리(m)
  return Math.max(0.16, Math.min(0.85, stride / speedMps));
}
