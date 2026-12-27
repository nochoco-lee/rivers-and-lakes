// audio.js — 절차 생성 소리 (환경음·타격·객잔)
// 설계: docs/audio.md, docs/spec-review.md 우선순위 6번 "소리".
// 외부 샘플 없이 WebAudio 합성만 쓴다: 노이즈 버퍼를 필터로 깎아 바람·물·
// 웅성거림을 만들고, 오실레이터로 현악 뜯기·종·새·풀벌레·효과음을 낸다.
// 장면 판정·믹스·볼륨 상한 규칙은 코어 src/core/audio.ts 미러다.
// 자동재생 정책: 컨텍스트는 첫 사용자 입력(unlockAudio) 뒤에만 만든다.

// ---------- 코어 미러 (src/core/audio.ts와 같은 규칙) ----------
export const AUDIO_LAYERS = [
  "wind", "water", "market", "inn", "nightlife", "birds", "crickets", "rain",
];
export const MASTER_VOLUME_CAP = 0.45;
export const DEFAULT_AUDIO_VOLUME = 0.8;
export const MAX_AUDIO_VOICES = 24;
export const defaultAudioSettings = () =>
  ({ muted: false, volume: DEFAULT_AUDIO_VOLUME });
const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
export function sanitizeAudioSettings(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return defaultAudioSettings();
  return {
    muted: raw.muted === true,
    volume: typeof raw.volume === "number" && Number.isFinite(raw.volume)
      ? clamp01(raw.volume) : DEFAULT_AUDIO_VOLUME,
  };
}
export function effectiveMasterGain(settings) {
  const s = sanitizeAudioSettings(settings);
  return s.muted ? 0 : s.volume * MASTER_VOLUME_CAP;
}
export function canStartAudio(userGesture, hasAudioContext) {
  return userGesture && hasAudioContext;
}
const DAY_KEYS = [
  [0, 0], [4.5, 0], [6, 0.35], [7.5, 1], [17, 1], [18.5, 0.45], [20, 0], [24, 0],
];
export function dayFactor(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    const [h0, v0] = DAY_KEYS[i], [h1, v1] = DAY_KEYS[i + 1];
    if (h >= h0 && h <= h1) return v0 + (v1 - v0) * ((h - h0) / (h1 - h0));
  }
  return 0;
}
export function ambientMixFor(input = {}) {
  const mix = { wind: 0, water: 0, market: 0, inn: 0, nightlife: 0, birds: 0, crickets: 0, rain: 0 };
  const hour = typeof input.hour === "number" && Number.isFinite(input.hour)
    ? input.hour : 12;
  const day = dayFactor(hour);
  const night = 1 - day;
  const crowd = clamp01((input.npcNear ?? 0) / 18);
  const indoor = !!input.facility;
  const kind = input.locationKind || null;
  const zone = input.zoneKind || null;
  const terrain = input.terrain || null;

  let wind = input.wilderness ? 0.38 : 0.14;
  if (terrain === "mountain" || terrain === "snow" || terrain === "desert") wind += 0.3;
  if (kind === "sect" || kind === "magyo") wind += 0.22;
  if (kind === "border") wind += 0.18; // 접경 황야 바람
  if (kind === "seoe") wind += 0.1;
  wind += clamp01(((input.elevation ?? 0) - 4) / 30) * 0.25;
  wind *= 0.85 + night * 0.3;
  mix.wind = indoor ? wind * 0.12 : wind;

  let water = 0;
  if (input.nearWater) water = 0.68;
  else if (zone === "canal") water = 0.5;
  else if (terrain === "water") water = 0.45;
  mix.water = indoor ? water * 0.3 : water;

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
    market *= 0.12 + day * 0.88;
    market *= 0.45 + crowd * 0.55;
  }
  mix.market = market;

  let inn = 0;
  if (input.facility === "inn" || input.facility === "restaurant") inn = 0.9;
  else if (input.facility === "tea") inn = 0.55;
  else if (input.insideRoadsideInn) inn = 0.75;
  else if (!input.wilderness && kind === "village" && !indoor) inn = 0.3;
  if (inn > 0) inn *= 0.55 + (1 - Math.abs(day - 0.35)) * 0.45;
  mix.inn = inn;

  let nightlife = 0;
  if (input.facility === "gisaeng") nightlife = 0.95;
  else if (input.facility === "gambling" || input.facility === "blackmarket")
    nightlife = 0.6;
  else if (!input.wilderness && !indoor &&
      (zone === "alley" || kind === "sapa")) nightlife = 0.15 + night * 0.75;
  if (nightlife > 0 && !indoor) nightlife *= 0.5 + crowd * 0.5;
  mix.nightlife = nightlife;

  const nature = indoor ? 0.08
    : input.wilderness ? 1
    : kind === "sect" || kind === "village" || kind === "seoe" ? 0.75
    : kind === "city" ? 0.3 : 0.5;
  const dawn = clamp01(1 - Math.abs(hour - 6.2) / 2.2);
  mix.birds = nature * (day * 0.55 + dawn * 0.5) *
    (terrain === "desert" || terrain === "snow" ? 0.25 : 1);
  mix.crickets = nature * night * 0.8 *
    (terrain === "snow" || terrain === "desert" ? 0.15 : 1);

  // 날씨 (docs/weather.md, 코어 미러): 빗소리 레이어 + 바깥 소리 감쇠.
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
export function dominantLayer(mix) {
  let best = "quiet", bestGain = 0.04;
  for (const layer of AUDIO_LAYERS)
    if (mix[layer] > bestGain) { best = layer; bestGain = mix[layer]; }
  return best;
}
export const AUDIO_SFX = [
  "swing", "hit", "hurt", "dash", "leap", "land", "footstep", "hoof",
  "tableBreak", "throwHit", "coin", "questComplete", "sectBell", "innDoor",
  "rankUp", "uiClick", "thunder",
];
export const SFX_SPECS = {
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
export const sfxSpec = (name) => SFX_SPECS[name] || null;
export function footstepIntervalSec(speedMps, mounted = false) {
  if (!Number.isFinite(speedMps) || speedMps < 0.6) return Infinity;
  const stride = mounted ? 2.6 : 1.55;
  return Math.max(0.16, Math.min(0.85, stride / speedMps));
}

// ---------- WebAudio 엔진 (게임 레이어 전용) ----------
let settings = defaultAudioSettings();
let ctx = null, master = null, ambientBus = null, sfxBus = null;
let noiseBuffer = null;
const layerNodes = {}; // layer -> {gain, scale}
let currentMix = ambientMixFor({});
let currentInput = {};
let activeVoices = 0;
const lastSfxAt = new Map();
const nextEventAt = { birds: 0, crickets: 0, inn: 0, nightlife: 0, market: 0, thunder: 0 };
let lastMixAppliedAt = -1e9;
let footstepAcc = 0;
const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export const getAudioSettings = () => ({ ...settings });
export function setAudioSettings(raw) {
  settings = sanitizeAudioSettings(raw);
  applyMasterGain();
  return getAudioSettings();
}
export function setMuted(muted) {
  settings = { ...settings, muted: !!muted };
  applyMasterGain();
  if (!settings.muted && ctx && ctx.state === "suspended") ctx.resume?.();
  return settings.muted;
}
export const toggleMute = () => setMuted(!settings.muted);
export function setVolume(volume) {
  settings = sanitizeAudioSettings({ ...settings, volume });
  applyMasterGain();
  return settings.volume;
}
export function audioState() {
  return {
    started: !!ctx,
    contextState: ctx ? ctx.state : "none",
    muted: settings.muted, volume: settings.volume,
    masterGain: effectiveMasterGain(settings),
    mix: { ...currentMix }, dominant: dominantLayer(currentMix),
    activeVoices,
  };
}

function applyMasterGain() {
  if (!ctx || !master) return;
  const target = effectiveMasterGain(settings);
  try {
    master.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
  } catch { master.gain.value = target; }
}

function makeNoiseBuffer() {
  const len = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { // 살짝 갈색빛 노이즈: 거친 백색소음보다 바람·웅성거림에 가깝다
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = Math.max(-1, Math.min(1, last * 3.2 + white * 0.18));
  }
  return buffer;
}

// 레이어별 노이즈 필터 설정. scale은 믹스(0~1)를 실제 게인으로 줄이는 값이다.
const LAYER_NOISE = {
  wind:      { type: "lowpass",  freq: 420, q: 0.5, scale: 0.2,  lfoHz: 0.07, lfoDepth: 170, amHz: 0 },
  water:     { type: "bandpass", freq: 900, q: 0.7, scale: 0.15, lfoHz: 0.13, lfoDepth: 260, amHz: 0 },
  market:    { type: "bandpass", freq: 650, q: 0.4, scale: 0.13, lfoHz: 0.21, lfoDepth: 120, amHz: 3.1 },
  inn:       { type: "bandpass", freq: 520, q: 0.4, scale: 0.11, lfoHz: 0.17, lfoDepth: 90,  amHz: 2.2 },
  nightlife: { type: "bandpass", freq: 760, q: 0.4, scale: 0.1,  lfoHz: 0.19, lfoDepth: 110, amHz: 1.7 },
  rain:      { type: "highpass", freq: 1150, q: 0.4, scale: 0.17, lfoHz: 0.09, lfoDepth: 220, amHz: 0 },
};
function buildGraph() {
  master = ctx.createGain();
  master.gain.value = effectiveMasterGain(settings);
  let head = master;
  if (typeof ctx.createDynamicsCompressor === "function") {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 8;
    comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); head = comp;
  }
  head.connect(ctx.destination);
  ambientBus = ctx.createGain(); ambientBus.gain.value = 0.9;
  ambientBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
  sfxBus.connect(master);
  noiseBuffer = makeNoiseBuffer();
  for (const layer of AUDIO_LAYERS) {
    const gain = ctx.createGain(); gain.gain.value = 0;
    gain.connect(ambientBus);
    const cfg = LAYER_NOISE[layer];
    layerNodes[layer] = { gain, scale: cfg ? cfg.scale : 1 };
    if (!cfg) continue; // 새·풀벌레는 단발 합성만 (상시 노이즈 없음)
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = cfg.type; filter.frequency.value = cfg.freq; filter.Q.value = cfg.q;
    let node = src;
    node.connect(filter); node = filter;
    if (cfg.amHz) { // 웅성거림의 오르내림 (여러 목소리 흉내)
      const am = ctx.createGain(); am.gain.value = 0.72;
      const lfo = ctx.createOscillator(); lfo.frequency.value = cfg.amHz;
      const depth = ctx.createGain(); depth.gain.value = 0.28;
      lfo.connect(depth); depth.connect(am.gain); lfo.start();
      node.connect(am); node = am;
    }
    node.connect(gain);
    const lfo = ctx.createOscillator(); lfo.frequency.value = cfg.lfoHz;
    const depth = ctx.createGain(); depth.gain.value = cfg.lfoDepth;
    lfo.connect(depth); depth.connect(filter.frequency); lfo.start();
    src.start();
  }
  applyMix(true);
}

/**
 * 첫 사용자 입력 뒤에만 호출한다 (자동재생 정책).
 * 컨텍스트가 없으면 만들고, 있으면 재개한다. 실패해도 게임은 계속된다.
 */
export function unlockAudio() {
  try {
    if (ctx) { if (ctx.state === "suspended") ctx.resume?.(); return true; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!canStartAudio(true, typeof AC === "function")) return false;
    ctx = new AC();
    buildGraph();
    if (ctx.state === "suspended") ctx.resume?.();
    return true;
  } catch { ctx = null; return false; }
}
/** 첫 포인터/키 입력에서 오디오를 연다. 리스너는 한 번만 등록한다. */
let unlockBound = false;
export function registerAudioUnlock() {
  if (unlockBound || typeof addEventListener !== "function") return;
  unlockBound = true;
  const open = () => unlockAudio();
  addEventListener("pointerdown", open, { passive: true });
  addEventListener("keydown", open);
  addEventListener("click", open, { passive: true });
}
/** 탭이 숨으면 재우고, 돌아오면 깨운다 (배터리·백그라운드 소음 방지). */
export function setAudioSuspended(suspended) {
  if (!ctx) return;
  try {
    if (suspended && ctx.state === "running") ctx.suspend?.();
    else if (!suspended && ctx.state === "suspended" && !settings.muted) ctx.resume?.();
  } catch { /* 무시 */ }
}

function applyMix(force = false) {
  if (!ctx) return;
  const t = nowMs();
  if (!force && t - lastMixAppliedAt < 200) return;
  lastMixAppliedAt = t;
  for (const layer of AUDIO_LAYERS) {
    const node = layerNodes[layer];
    if (!node) continue;
    const target = currentMix[layer] * node.scale;
    try { node.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.6); }
    catch { node.gain.gain.value = target; }
  }
}

/**
 * 장면 입력으로 환경음 믹스를 갱신하고, 레이어별 단발 소리(새·풀벌레·
 * 현악·잔)를 확률로 예약한다. 컨텍스트가 없어도 믹스는 계산해 둔다
 * (첫 입력 전에는 무음, 입력 뒤 바로 그 장면 소리로 시작).
 */
export function updateAudioScene(input = {}) {
  currentInput = { ...input };
  currentMix = ambientMixFor(currentInput);
  applyMix();
  if (!ctx || settings.muted) return { ...currentMix };
  const t = nowMs();
  const due = (key, mixGain, minMs, maxMs) => {
    if (mixGain < 0.15 || t < nextEventAt[key]) return false;
    nextEventAt[key] = t + (minMs + Math.random() * (maxMs - minMs)) / Math.max(0.25, mixGain);
    return true;
  };
  if (due("birds", currentMix.birds, 900, 4200)) birdChirp();
  if (due("crickets", currentMix.crickets, 800, 2000)) cricketPulse();
  if (due("inn", currentMix.inn, 1000, 3000)) {
    if (Math.random() < 0.22) cupClink("inn"); else pluck("inn", 0);
  }
  if (due("nightlife", currentMix.nightlife, 1200, 3200)) {
    if (Math.random() < 0.35) woodBlock("nightlife"); else pluck("nightlife", -5);
  }
  if (due("market", currentMix.market, 1600, 4200)) {
    if (Math.random() < 0.3) cupClink("market"); else woodBlock("market");
  }
  // 폭우의 천둥: 7~20초 간격으로 멀리서 울린다 (실내에서는 작게)
  if (currentInput.weatherKind === "storm" && t >= nextEventAt.thunder) {
    nextEventAt.thunder = t + 7000 + Math.random() * 13000;
    playSfx("thunder", currentInput.facility ? 0.55 : 1);
  }
  return { ...currentMix };
}

// ---------- 단발 합성 헬퍼 ----------
function claimVoice(durationSec) {
  if (activeVoices >= MAX_AUDIO_VOICES) return false;
  activeVoices++;
  let released = false;
  const release = () => { if (!released) { released = true; activeVoices--; } };
  setTimeout(release, Math.ceil(durationSec * 1000) + 60);
  return release;
}
function tone({ type = "sine", freq, freqEnd, dur, gain, delay = 0, dest }) {
  if (!ctx) return false;
  const release = claimVoice(dur + delay);
  if (!release) return false;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.012, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(dest || sfxBus);
  osc.onended = release;
  osc.start(t0); osc.stop(t0 + dur + 0.05);
  return true;
}
function noiseBurst({ type = "lowpass", freq, freqEnd, q = 0.7, dur, gain, delay = 0, dest }) {
  if (!ctx || !noiseBuffer) return false;
  const release = claimVoice(dur + delay);
  if (!release) return false;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer; src.loop = true;
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t0);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.01, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter); filter.connect(g); g.connect(dest || sfxBus);
  src.onended = release;
  src.start(t0); src.stop(t0 + dur + 0.05);
  return true;
}
const PENTATONIC = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];
function pluck(layer, semitoneShift = 0) { // 가야금/비파처럼 뜯는 현
  const base = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)] *
    Math.pow(2, semitoneShift / 12);
  const dest = layerNodes[layer]?.gain;
  tone({ type: "triangle", freq: base, dur: 0.85, gain: 0.14, dest });
  tone({ type: "sine", freq: base * 2, dur: 0.4, gain: 0.05, dest });
}
function cupClink(layer) {
  tone({ freq: 2100 + Math.random() * 900, dur: 0.22, gain: 0.06,
    dest: layerNodes[layer]?.gain });
}
function woodBlock(layer) {
  tone({ type: "sine", freq: 620 + Math.random() * 180, freqEnd: 300,
    dur: 0.09, gain: 0.12, dest: layerNodes[layer]?.gain });
}
function birdChirp() {
  const dest = layerNodes.birds?.gain;
  const f = 2400 + Math.random() * 1600;
  const n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++)
    tone({ freq: f, freqEnd: f * (1.15 + Math.random() * 0.25),
      dur: 0.09, gain: 0.045, delay: i * 0.13, dest });
}
function cricketPulse() {
  const dest = layerNodes.crickets?.gain;
  for (let i = 0; i < 5; i++)
    tone({ freq: 4200 + Math.random() * 500, dur: 0.045, gain: 0.028,
      delay: i * 0.09, dest });
}

/** 효과음 재생. 컨텍스트 없음/음소거/쿨다운/보이스 상한이면 false. */
export function playSfx(name, intensity = 1) {
  const spec = sfxSpec(name);
  if (!spec || !ctx || settings.muted) return false;
  const t = nowMs();
  if (t - (lastSfxAt.get(name) || -1e9) < spec.cooldownMs) return false;
  lastSfxAt.set(name, t);
  const g = spec.gain * Math.max(0.2, Math.min(1.3, intensity || 1));
  switch (name) {
    case "swing":
      noiseBurst({ type: "bandpass", freq: 1100, freqEnd: 320, q: 1.4, dur: 0.16, gain: g * 0.5 });
      break;
    case "hit":
      noiseBurst({ freq: 900, freqEnd: 180, dur: 0.16, gain: g * 0.55 });
      tone({ type: "triangle", freq: 150, freqEnd: 70, dur: 0.16, gain: g * 0.4 });
      break;
    case "hurt":
      tone({ type: "triangle", freq: 240, freqEnd: 95, dur: 0.22, gain: g * 0.45 });
      noiseBurst({ freq: 700, freqEnd: 200, dur: 0.18, gain: g * 0.3 });
      break;
    case "dash":
      noiseBurst({ type: "bandpass", freq: 380, freqEnd: 1900, q: 1.1, dur: 0.42, gain: g * 0.5 });
      break;
    case "leap":
      noiseBurst({ type: "bandpass", freq: 500, freqEnd: 1200, q: 1, dur: 0.22, gain: g * 0.35 });
      break;
    case "land":
      noiseBurst({ freq: 320, freqEnd: 110, dur: 0.14, gain: g * 0.55 });
      tone({ freq: 95, freqEnd: 55, dur: 0.14, gain: g * 0.4 });
      break;
    case "footstep":
      noiseBurst({ freq: 260 + Math.random() * 160, freqEnd: 120, dur: 0.09, gain: g * 0.5 });
      break;
    case "hoof":
      noiseBurst({ freq: 520, freqEnd: 190, dur: 0.08, gain: g * 0.55 });
      tone({ freq: 180, freqEnd: 90, dur: 0.08, gain: g * 0.3, delay: 0.07 });
      break;
    case "tableBreak":
      for (let i = 0; i < 4; i++)
        noiseBurst({ type: "bandpass", freq: 900 - i * 140, q: 2, dur: 0.14,
          gain: g * 0.5, delay: i * 0.07 });
      noiseBurst({ freq: 500, freqEnd: 120, dur: 0.38, gain: g * 0.45 });
      break;
    case "throwHit":
      noiseBurst({ type: "bandpass", freq: 1600, freqEnd: 500, q: 1.6, dur: 0.14, gain: g * 0.4 });
      tone({ type: "triangle", freq: 180, freqEnd: 80, dur: 0.16, gain: g * 0.4, delay: 0.08 });
      break;
    case "coin":
      tone({ freq: 1568, dur: 0.16, gain: g * 0.35 });
      tone({ freq: 2093, dur: 0.3, gain: g * 0.3, delay: 0.07 });
      break;
    case "questComplete":
      [523.25, 587.33, 659.25, 783.99].forEach((f, i) =>
        tone({ type: "triangle", freq: f, dur: 0.7, gain: g * 0.32, delay: i * 0.13 }));
      break;
    case "rankUp":
      [392, 523.25, 659.25, 783.99].forEach((f, i) =>
        tone({ type: "triangle", freq: f, dur: 0.9, gain: g * 0.3, delay: i * 0.16 }));
      break;
    case "sectBell":
      [196, 392, 587.33].forEach((f, i) =>
        tone({ freq: f, dur: 1.6 - i * 0.35, gain: g * (0.42 - i * 0.1) }));
      break;
    case "innDoor":
      noiseBurst({ freq: 420, freqEnd: 160, dur: 0.3, gain: g * 0.4 });
      tone({ freq: 1568, dur: 0.45, gain: g * 0.22, delay: 0.12 }); // 문 풍경
      break;
    case "uiClick":
      tone({ freq: 880, dur: 0.06, gain: g * 0.4 });
      break;
    case "thunder": // 낮은 노이즈가 길게 굴러간다
      noiseBurst({ freq: 220, freqEnd: 55, dur: 2.1, gain: g * 0.8 });
      noiseBurst({ type: "bandpass", freq: 480, freqEnd: 140, q: 0.8,
        dur: 0.7, gain: g * 0.35, delay: 0.06 });
      tone({ freq: 52, freqEnd: 36, dur: 1.8, gain: g * 0.4 });
      break;
    default:
      return false;
  }
  return true;
}

/**
 * 이동 거리 누적으로 발걸음/말발굽을 낸다. sim이 매 틱 실제 이동 거리를 준다.
 * 경공 대시 중·공중에서는 호출하지 않거나 grounded=false로 준다.
 */
export function updateFootsteps(distanceMoved, speedMps, mounted = false, grounded = true) {
  if (!grounded || !Number.isFinite(distanceMoved) || distanceMoved <= 0 ||
      footstepIntervalSec(speedMps, mounted) === Infinity) {
    if (!grounded) footstepAcc = 0;
    return false;
  }
  footstepAcc += distanceMoved;
  const stride = mounted ? 2.6 : 1.55;
  if (footstepAcc < stride) return false;
  footstepAcc = Math.min(footstepAcc - stride, stride * 0.5);
  return playSfx(mounted ? "hoof" : "footstep",
    Math.max(0.55, Math.min(1.15, speedMps / (mounted ? 12 : 5.5))));
}
export const resetFootsteps = () => { footstepAcc = 0; };
