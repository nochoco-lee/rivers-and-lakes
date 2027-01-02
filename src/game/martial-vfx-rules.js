// martial-vfx-rules.js — 무공 경지별 VFX 순수 규칙 + 결정론적 시뮬레이션 (THREE 비의존)
//
// · 경지 4단계(TIER_SPECS): 입문 → 일류 → 절정 → 화경. 기본 무공은 4단계(화경)에서 원거리 해금,
//   당가 만천화우(암기 본연)는 전 단계 투사체.
// · 클립/무공 → VFX 프로필 매핑(resolveVfxProfile): 시그니처 4종(권법 장풍 · 화산 매화 · 무당 태극 ·
//   만천화우 침 폭우) + 그 외 전 클립 폴백(검 · 봉 · 경공 · 내공 · 마공 · 암기).
// · sampleVfxState(out, params): (프로필, 경지, 시간, 길이, hits[])만으로 그 시점의 꽃잎 · 태극 ·
//   장풍 파동 · 비침 폭우 상태를 매번 똑같이 계산한다(스크럽/일시정지/배속/반복에 그대로 대응).
//   렌더링(THREE)은 martial-vfx.js가 이 상태를 InstancedMesh/풀에 그대로 옮겨 그린다.
//   로컬 좌표계: 원점 = 캐릭터 발밑, +Z = 정면, +Y = 위. (런타임이 origin/dir 로 회전·이동)

export const VFX_TIER_IDS = Object.freeze([1, 2, 3, 4]);
export const VFX_TIER_KEYS = Object.freeze({ 1: "entry", 2: "elite", 3: "peak", 4: "transcend" });

/** 경지 4단계 정의. 기본 무공의 ranged는 4단계(화경)에서만 true. */
export const TIER_SPECS = Object.freeze({
  1: Object.freeze({ tier: 1, key: "entry", title: "입문", role: "하수", ranged: false, aura: 0.45, arc: false, wave: false, sigil: "none", ringOpacity: 0.32, particleLabel: "옅은 바람·먼지" }),
  2: Object.freeze({ tier: 2, key: "elite", title: "일류", role: "중수", ranged: false, aura: 0.65, arc: true, wave: false, sigil: "subtle", ringOpacity: 0.62, particleLabel: "기운 + 궤적·파문" }),
  3: Object.freeze({ tier: 3, key: "peak", title: "절정", role: "고수", ranged: false, aura: 0.85, arc: true, wave: false, sigil: "full", ringOpacity: 0.82, particleLabel: "문파 시그니처 개방" }),
  4: Object.freeze({ tier: 4, key: "transcend", title: "화경", role: "극의", ranged: true, aura: 1.0, arc: true, wave: true, sigil: "radiant", ringOpacity: 0.95, particleLabel: "원거리 파동 + 대량 파티클" }),
});

/** 만천화우 비침 수(경지 비례, 단조 증가) */
export const VFX_NEEDLE_COUNTS = Object.freeze([12, 36, 80, 140]);

/** 원거리 파동(검기·장풍) 비행 시간(초). 애니메이션 클립 후반 무거운 타격 뒤에도 화면 안에 들어오게 짧게. */
export const WAVE_LIFE = 0.62;

// 로컬 좌표 상수 (원점 = 캐릭터 발밑, +Z 정면)
export const VFX_ANCHORS = Object.freeze({
  HAND_Y: 1.04,
  IMPACT_Z: 0.6,
  GROUND_Y: 0.03,
  WAVE_START_Z: 0.52,
});

function freezeProfile(def) {
  const p = {
    id: def.id,
    name: def.name,
    icon: def.icon || "✨",
    family: def.family || "palm",
    colors: Object.freeze({ ...def.colors }),
    palette: Object.freeze(def.palette ? [...def.palette] : [def.colors.primary, def.colors.secondary]),
    waveKind: def.waveKind ?? null,
    waveRange: def.waveRange ?? 0,
    waveColor: def.waveColor ?? def.colors.primary,
    waveColor2: def.waveColor2 ?? def.colors.secondary,
    allowsRanged: def.allowsRanged !== false,
    rangedAlways: !!def.rangedAlways,
    moteMode: def.moteMode || "burst",
    moteCounts: Object.freeze(def.moteCounts ? [...def.moteCounts] : [4, 10, 20, 40]),
    petalCounts: def.petalCounts ? Object.freeze([...def.petalCounts]) : null,
    needleCounts: def.needleCounts ? Object.freeze([...def.needleCounts]) : null,
    needleRange: def.needleRange ? Object.freeze([...def.needleRange]) : null,
    sigil: !!def.sigil,
    signature: !!def.signature,
  };
  return Object.freeze(p);
}

/**
 * VFX 프로필 정의.
 * - 시그니처 4종: fist_qi · huashan_plum · wudang_taichi · dangga_rain
 * - 폴백 6종: sword_default · staff_default · lightness_default · qigong_default · demon_default · hidden_default
 */
export const VFX_PROFILES = Object.freeze({
  fist_qi: freezeProfile({
    id: "fist_qi", name: "권법 장풍", icon: "👊", family: "palm", signature: true,
    colors: { primary: 0xffd76a, secondary: 0xfff4d6, accent: 0xffb347, dark: 0x9a5a12 },
    waveKind: "qi_orb", waveRange: 3.9, waveColor: 0xffd76a, waveColor2: 0xfff4d6,
    allowsRanged: true, moteMode: "burst", moteCounts: [4, 10, 22, 44],
  }),
  huashan_plum: freezeProfile({
    id: "huashan_plum", name: "화산 매화검", icon: "🌸", family: "sword", signature: true,
    colors: { primary: 0xff9ec7, secondary: 0xfff1f7, accent: 0xff6fa8, dark: 0x7a2148 },
    palette: [0xffc2dd, 0xfff2f7, 0xff8fbe, 0xff6fa8, 0xffffff],
    waveKind: "sword_crescent", waveRange: 4.1, waveColor: 0xffa9d0, waveColor2: 0xffffff,
    allowsRanged: true, moteMode: "petalglint", moteCounts: [3, 8, 14, 24],
    petalCounts: [0, 14, 52, 96],
  }),
  wudang_taichi: freezeProfile({
    id: "wudang_taichi", name: "무당 태극검", icon: "☯️", family: "sword", signature: true,
    colors: { primary: 0x8ee3ff, secondary: 0xeaf9ff, accent: 0x3f8fdc, dark: 0x0d2b4a },
    waveKind: "taiji_wave", waveRange: 4.0, waveColor: 0x8ee3ff, waveColor2: 0xeaf9ff,
    allowsRanged: true, moteMode: "helix", moteCounts: [4, 10, 24, 48],
    sigil: true,
  }),
  dangga_rain: freezeProfile({
    id: "dangga_rain", name: "당가 만천화우", icon: "🌧", family: "hidden", signature: true,
    colors: { primary: 0xdfefff, secondary: 0x8bff9e, accent: 0x64e68a, dark: 0x1f4d3a },
    palette: [0xdfefff, 0x8bff9e, 0xb8ffd0, 0x9fe8ff],
    waveKind: null, waveRange: 0, waveColor: 0xdfefff, waveColor2: 0x8bff9e,
    allowsRanged: true, rangedAlways: true, moteMode: "needleSpark", moteCounts: [4, 8, 12, 16],
    needleCounts: [...VFX_NEEDLE_COUNTS], needleRange: [1.6, 2.15, 2.7, 3.25],
  }),
  sword_default: freezeProfile({
    id: "sword_default", name: "검법 · 도법", icon: "⚔️", family: "sword",
    colors: { primary: 0xcfe8ff, secondary: 0xffffff, accent: 0x8fc4ff, dark: 0x2b4a78 },
    waveKind: "blade_wave", waveRange: 3.8, waveColor: 0xcfe8ff, waveColor2: 0xffffff,
    allowsRanged: true, moteMode: "burst", moteCounts: [4, 10, 18, 34],
  }),
  staff_default: freezeProfile({
    id: "staff_default", name: "봉술 · 창법", icon: "🥢", family: "staff",
    colors: { primary: 0xffd98a, secondary: 0xfff3d1, accent: 0xd6a24a, dark: 0x6a4a16 },
    waveKind: "staff_wave", waveRange: 3.4, waveColor: 0xffd98a, waveColor2: 0xfff3d1,
    allowsRanged: true, moteMode: "burst", moteCounts: [4, 8, 16, 28],
  }),
  lightness_default: freezeProfile({
    id: "lightness_default", name: "경공 · 보법", icon: "💨", family: "lightness",
    colors: { primary: 0xbfe9ff, secondary: 0xeaf8ff, accent: 0x8ad4ff, dark: 0x274b66 },
    waveKind: null, waveRange: 0, allowsRanged: false, moteMode: "dust", moteCounts: [6, 10, 14, 20],
  }),
  qigong_default: freezeProfile({
    id: "qigong_default", name: "내공 · 심법", icon: "🌀", family: "qigong",
    colors: { primary: 0x9ad7ff, secondary: 0xe6f6ff, accent: 0x5fb4ff, dark: 0x1c3a5e },
    waveKind: "qi_wave", waveRange: 3.6, waveColor: 0x9ad7ff, waveColor2: 0xe6f6ff,
    allowsRanged: true, moteMode: "helix", moteCounts: [4, 10, 20, 40],
  }),
  demon_default: freezeProfile({
    id: "demon_default", name: "마교 마공", icon: "🩸", family: "qigong",
    colors: { primary: 0xd85cff, secondary: 0xff5a78, accent: 0xff3b6b, dark: 0x3c1046 },
    waveKind: "demon_wave", waveRange: 3.9, waveColor: 0xd85cff, waveColor2: 0xff5a78,
    allowsRanged: true, moteMode: "helix", moteCounts: [4, 10, 22, 44],
  }),
  hidden_default: freezeProfile({
    id: "hidden_default", name: "암기 · 비도", icon: "🎯", family: "hidden",
    colors: { primary: 0xffe08a, secondary: 0xd7fff0, accent: 0xffc55a, dark: 0x5a4a1c },
    waveKind: "dart_wave", waveRange: 3.6, waveColor: 0xffe08a, waveColor2: 0xd7fff0,
    allowsRanged: true, moteMode: "burst", moteCounts: [4, 8, 16, 28],
  }),
});

export const VFX_PROFILE_IDS = Object.freeze(Object.keys(VFX_PROFILES));
export const SIGNATURE_PROFILE_IDS = Object.freeze(["fist_qi", "huashan_plum", "wudang_taichi", "dangga_rain"]);

const FALLBACK_PROFILE_ID = "lightness_default";
const NEUTRAL_FIST_PROFILE_ID = "fist_qi";

export function clampTier(tier) {
  const n = Math.round(Number(tier));
  if (!Number.isFinite(n)) return 1;
  return n < 1 ? 1 : n > 4 ? 4 : n;
}

export function getVfxProfile(id) {
  return VFX_PROFILES[id] || null;
}

/** 클립별 명시적 시그니처(애니메이션 팩 클립명 · 전용 무공 id) */
const SIGNATURE_CLIP_IDS = Object.freeze({
  dangga_rain: "dangga_rain",
  dart_master_rain: "dangga_rain",
  huashan_plum_bloom: "huashan_plum",
  wudang_taiji_sword: "wudang_taichi",
  gaebang_dragon_palm: "fist_qi",
  shaolin_vajra_palm: "fist_qi",
});

function hintProfile(hint) {
  const s = typeof hint === "string" ? hint.toLowerCase() : "";
  if (!s) return null;
  if (s.includes("huashan") || s.includes("화산")) return "huashan_plum";
  if (s.includes("wudang") || s.includes("무당")) return "wudang_taichi";
  if (s.includes("dangga_rain") || s.includes("dart_master_rain") || s.includes("만천화우")) return "dangga_rain";
  return null;
}

function genericProfileId(name) {
  const s = typeof name === "string" ? name.toLowerCase() : "";
  if (!s) return null;
  if (s === "dangga_rain" || s.startsWith("dangga_rain")) return "dangga_rain";
  if (s.startsWith("huashan")) return "huashan_plum";
  if (s.startsWith("wudang")) return "wudang_taichi";
  if (/^(palm|fist|kick|punch)_/.test(s) || s.includes("dragon_palm") || s.includes("vajra_palm") || s.includes("fist")) return "fist_qi";
  if (/^(sword|dao|blade)_/.test(s) || s.includes("sword") || s.includes("blade")) return "sword_default";
  if (/^staff_/.test(s) || s.includes("staff") || s.includes("spear")) return "staff_default";
  if (/^(lightness|draw|stow)_/.test(s) || s.includes("lightness") || s.includes("step")) return "lightness_default";
  if (/^demon_/.test(s) || s.startsWith("cheonma") || s.includes("demon")) return "demon_default";
  if (/^qigong_/.test(s) || s.includes("qigong")) return "qigong_default";
  if (/^hidden_/.test(s) || s.includes("hidden")) return "hidden_default";
  return null;
}

/**
 * 클립/무공 → VFX 프로필.
 * @param {string} clipId 클립명(palm_twin, huashan_plum_bloom …) 또는 무공 id(huashan_plum_sword …)
 * @param {string} [family] 클립/무공 패밀리(sword_quick, palm_twin …)
 * @param {string} [sectHint] 문파/무공 힌트(huashan_plum_sword, wudang_cotton_palm, '화산' …)
 * @returns {object} VFX_PROFILES 항목(항상 non-null)
 */
export function resolveVfxProfile(clipId, family, sectHint) {
  const clip = typeof clipId === "string" ? clipId.toLowerCase() : "";
  const fam = typeof family === "string" ? family.toLowerCase() : "";
  const key = clip.replace(/^.*\//, "");

  // 1) 명시적 시그니처 클립/무공
  const sig = SIGNATURE_CLIP_IDS[key];
  if (sig) return VFX_PROFILES[sig];
  if (key.startsWith("dangga_rain") || key.startsWith("huashan")) return VFX_PROFILES[key.startsWith("dangga_rain") ? "dangga_rain" : "huashan_plum"];
  if (key.startsWith("wudang")) return VFX_PROFILES.wudang_taichi;

  // 2) 문파 힌트
  const hinted = hintProfile(sectHint);
  if (hinted) return VFX_PROFILES[hinted];

  // 3) 클립명 → 패밀리 → 기본 폴백 순서
  const fromClip = genericProfileId(key);
  if (fromClip) return VFX_PROFILES[fromClip];
  const fromFamily = genericProfileId(fam);
  if (fromFamily) return VFX_PROFILES[fromFamily];
  return VFX_PROFILES[FALLBACK_PROFILE_ID];
}

/** 만천화우 비침 발수(1→12, 2→36, 3→80, 4→140). 범위 밖 tier는 1..4로 클램프. */
export function getNeedleCountForTier(tier) {
  return VFX_NEEDLE_COUNTS[clampTier(tier) - 1];
}

/** 경지별 프로필 예산(파티클 상한) — UI 배지·테스트용 */
export function getVfxCounts(profileOrId, tier) {
  const p = typeof profileOrId === "string" ? VFX_PROFILES[profileOrId] : profileOrId;
  const t = clampTier(tier) - 1;
  if (!p) return { petals: 0, motes: 0, needles: 0 };
  return {
    petals: p.petalCounts ? p.petalCounts[t] : 0,
    motes: p.moteCounts ? p.moteCounts[t] : 0,
    needles: p.needleCounts ? p.needleCounts[t] : 0,
  };
}

/**
 * 원거리 가능 여부 + UI 배지.
 * 기본 무공은 4단계(화경)만 원거리 해금. 만천화우(rangedAlways)는 전 단계 투사체. 경공은 원거리 없음.
 */
export function getRangedIndicator(profileOrId, tier) {
  const p = typeof profileOrId === "string" ? VFX_PROFILES[profileOrId] : profileOrId;
  const t = clampTier(tier);
  if (!p) return { ranged: false, rangedAlways: false, unlockedAtTier: null, range: 0, badge: "—", short: "—", tone: "muted" };
  if (p.rangedAlways) {
    const n = p.needleCounts ? p.needleCounts[t - 1] : 0;
    return {
      ranged: true, rangedAlways: true, unlockedAtTier: 1,
      range: p.needleRange ? p.needleRange[t - 1] : 0,
      badge: `투사체 · 비침 ${n}발`, short: `비침 ${n}발`, label: "전 단계 투사체", tone: "jade",
    };
  }
  if (!p.allowsRanged) {
    return { ranged: false, rangedAlways: false, unlockedAtTier: null, range: 0, badge: "이동기 · 원거리 없음", short: "이동기", label: "원거리 없음", tone: "muted" };
  }
  if (t === 4) {
    return {
      ranged: true, rangedAlways: false, unlockedAtTier: 4, range: p.waveRange,
      badge: "원거리 해금 · 화경 파동", short: "원거리 해금", label: `${p.waveRange.toFixed(1)}m 파동 발사`, tone: "gold",
    };
  }
  return {
    ranged: false, rangedAlways: false, unlockedAtTier: 4, range: 0,
    badge: t === 3 ? "근거리 · 절정" : "근거리", short: "근거리",
    label: "4단계 화경에서 원거리 해금", tone: "muted",
  };
}

// ---------- 순수 유틸 ----------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

/** 정수 해시 → [0,1). (i, k, seed) 조합으로 항상 같은 난수(결정론적 파티클). */
export function hash01(a, b, c) {
  let h = (Math.imul((a | 0) + 1, 374761393) + Math.imul((b | 0) + 1, 668265263) + Math.imul((c | 0) + 1, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function hashSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) return seed | 0;
  const s = String(seed ?? "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

/** hits 메타 정규화: {t, dmgRatio, heavy} 오름차순. 없으면 클립 중반 1회 타격으로 간주. */
export function normalizeHits(hits, duration) {
  const dur = Number.isFinite(duration) && duration > 0 ? duration : 2;
  const out = [];
  if (Array.isArray(hits)) {
    for (const h of hits) {
      const t = typeof h === "number" ? h : Number(h && h.t);
      if (!Number.isFinite(t) || t < 0 || t > dur) continue;
      const dmgRatio = h && typeof h === "object" && Number.isFinite(h.dmgRatio) ? h.dmgRatio : 0.15;
      const heavy = !!(h && typeof h === "object" && (dmgRatio >= 0.3 || h.sfx === "heavy"));
      out.push({ t, dmgRatio, heavy });
    }
  }
  out.sort((a, b) => a.t - b.t);
  if (out.length === 0) out.push({ t: dur * 0.42, dmgRatio: 0.2, heavy: false });
  return out.slice(0, 12);
}

// ---------- 상태 버퍼 ----------
export const VFX_CAPS = Object.freeze({ rings: 10, arcs: 10, waves: 10, sigils: 2, petals: 160, motes: 184, needles: 144 });

function makeItems(cap, make) {
  return { count: 0, cap, items: Array.from({ length: cap }, make) };
}

/** 재사용 가능한 상태 버퍼 생성 (프레임마다 새 객체를 만들지 않는다). */
export function createVfxState() {
  return {
    profileId: null,
    tier: 1,
    time: 0,
    duration: 0,
    spec: TIER_SPECS[1],
    ranged: null,
    aura: { active: false, intensity: 0, size: 1, y: VFX_ANCHORS.HAND_Y, hex: 0 },
    rings: makeItems(VFX_CAPS.rings, () => ({ x: 0, y: 0, z: 0, radius: 0.3, opacity: 0, hex: 0 })),
    arcs: makeItems(VFX_CAPS.arcs, () => ({ x: 0, y: 0, z: 0, scale: 1, roll: 0, tilt: 0, opacity: 0, hex: 0 })),
    waves: makeItems(VFX_CAPS.waves, () => ({ x: 0, y: 0, z: 0, scale: 1, opacity: 0, spin: 0, progress: 0, age: 0, life: WAVE_LIFE, kind: null, hex: 0, hex2: 0, heavy: false })),
    sigils: makeItems(VFX_CAPS.sigils, () => ({ mode: "ground", x: 0, y: 0, z: 0, size: 1, opacity: 0, spin: 0, hex: 0, hex2: 0 })),
    petals: makeItems(VFX_CAPS.petals, () => ({ x: 0, y: 0, z: 0, spin: 0, tumble: 0, size: 0.1, opacity: 0, hex: 0 })),
    motes: makeItems(VFX_CAPS.motes, () => ({ x: 0, y: 0, z: 0, size: 0.08, opacity: 0, hex: 0 })),
    needles: makeItems(VFX_CAPS.needles, () => ({ x: 0, y: 0, z: 0, yaw: 0, tilt: 0, length: 0.34, opacity: 0, hex: 0 })),
    guide: { visible: false, kind: "arc", radius: 0, opacity: 0, hex: 0 },
    stats: { petals: 0, motes: 0, needles: 0, waves: 0, rings: 0, arcs: 0, sigils: 0, particles: 0, ranged: false },
  };
}

/**
 * 결정론적 VFX 상태 샘플링.
 * @param {object} out createVfxState() 버퍼
 * @param {{ profile: string|object, tier: number, time: number, duration: number, hits?: Array<{t:number,dmgRatio?:number}>, seed?: number|string }} params
 */
export function sampleVfxState(out, params) {
  const profile = typeof params.profile === "string" ? VFX_PROFILES[params.profile] || VFX_PROFILES.fist_qi : (params.profile || VFX_PROFILES.fist_qi);
  const tier = clampTier(params.tier);
  const spec = TIER_SPECS[tier];
  const duration = Number.isFinite(params.duration) && params.duration > 0 ? params.duration : 2;
  const time = clamp(Number.isFinite(params.time) ? params.time : 0, 0, duration);
  const hits = normalizeHits(params.hits, duration);
  const seed = (hashSeed(params.seed ?? profile.id) + tier * 7919) | 0;
  const { HAND_Y, IMPACT_Z, GROUND_Y, WAVE_START_Z } = VFX_ANCHORS;
  const colors = profile.colors;

  out.profileId = profile.id;
  out.tier = tier;
  out.time = time;
  out.duration = duration;
  out.spec = spec;
  const ri = getRangedIndicator(profile, tier);
  out.ranged = ri;

  out.aura.active = false; out.aura.intensity = 0; out.aura.hex = colors.primary;
  out.rings.count = 0; out.arcs.count = 0; out.waves.count = 0; out.sigils.count = 0;
  out.petals.count = 0; out.motes.count = 0; out.needles.count = 0;
  out.guide.visible = false; out.guide.opacity = 0; out.guide.kind = "arc"; out.guide.radius = 0; out.guide.hex = colors.accent;
  const push = (bucket) => {
    if (bucket.count >= bucket.cap) return null;
    return bucket.items[bucket.count++];
  };

  const firstHit = hits[0].t;
  const lastHit = hits[hits.length - 1].t;
  const fadeClip = clamp01(time / 0.16) * clamp01((duration - time) / 0.28);
  const waveEnabled = tier === 4 && spec.wave && !!profile.waveKind;

  // ---------- 1) 기운 오라 ----------
  if (fadeClip > 0.001) {
    out.aura.active = true;
    out.aura.intensity = spec.aura * fadeClip * (0.86 + 0.14 * Math.sin(time * 9.5));
    out.aura.size = 0.6 + 0.13 * tier;
    out.aura.y = HAND_Y;
    out.aura.hex = colors.primary;
  }

  // ---------- 2) 공통 먼지/바람 모트 (1단계 옅은 잔상) ----------
  const dustN = profile.moteMode === "dust" ? profile.moteCounts[tier - 1] : (tier === 1 ? 4 : 2);
  for (let i = 0; i < dustN; i++) {
    const it = push(out.motes);
    if (!it) break;
    const h1 = hash01(i, 101, seed), h2 = hash01(i, 102, seed), h3 = hash01(i, 103, seed), h4 = hash01(i, 104, seed);
    const phase = (h2 + time * 0.22 * (0.6 + h1)) % 1;
    it.x = (h3 * 2 - 1) * 0.55 + Math.sin(time * 0.9 + i) * 0.08;
    it.y = 0.1 + phase * 1.35;
    it.z = 0.12 + h4 * 0.6 + phase * 0.25;
    it.opacity = fadeClip * (tier === 1 ? 0.42 : 0.26) * Math.sin(Math.PI * phase);
    it.size = 0.07 + 0.05 * h1;
    it.hex = tier === 1 ? colors.secondary : colors.primary;
  }

  // ---------- 3) 타격 지점 충격파 링 ----------
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi];
    const age = time - h.t;
    if (age < 0) continue;
    const dangga = !!profile.rangedAlways;
    if (dangga && !h.heavy) continue; // 만천화우는 마지막 무거운 타격에만 독기 충격파
    const life = dangga ? 0.5 : (tier === 1 ? 0.24 : 0.44);
    if (age > life) continue;
    const u = age / life;
    const it = push(out.rings);
    if (!it) break;
    const k = 1 - h.t / duration;
    it.x = 0;
    it.y = GROUND_Y;
    it.z = dangga ? 1.15 : IMPACT_Z + (h.heavy ? 0.12 : 0.04 * (hi % 3));
    it.radius = dangga
      ? 0.3 + u * (0.72 + 0.15 * tier)
      : (tier === 1 ? 0.15 : 0.19) + u * (0.28 + 0.07 * tier) * (0.9 + 0.2 * k);
    it.opacity = Math.pow(1 - u, 1.5) * (dangga ? 0.5 : spec.ringOpacity * 0.62) * (h.heavy ? 1.15 : 1);
    it.hex = dangga ? colors.secondary : colors.primary;
  }

  // ---------- 4) 슬래시 궤적 아크 (2단계 이상) ----------
  if (spec.arc && !profile.rangedAlways) {
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi];
      const age = time - h.t;
      const life = 0.24;
      if (age < 0 || age > life) continue;
      const u = age / life;
      const it = push(out.arcs);
      if (!it) break;
      const dirSign = hi % 2 === 0 ? 1 : -1;
      it.x = 0;
      it.y = HAND_Y + (hi % 2 ? 0.14 : -0.06) + (h.heavy ? 0.06 : 0);
      it.z = 0.18;
      it.scale = 0.6 + 0.085 * tier + 0.14 * u;
      it.roll = dirSign * (0.95 - 1.9 * u);
      it.tilt = -0.42 - (hi % 2) * 0.3 - (h.heavy ? 0.25 : 0);
      it.opacity = Math.pow(1 - u, 1.35) * (0.42 + 0.06 * tier) * (h.heavy ? 1.2 : 1);
      it.hex = colors.primary;
    }
  }

  // ---------- 5) 태극 음양 진법 (무당 · 3단계 본격 개방) ----------
  if (profile.sigil && spec.sigil !== "none" && fadeClip > 0.001) {
    const subtle = spec.sigil === "subtle";
    const sizeMul = tier === 2 ? 0.72 : tier === 3 ? 1.0 : 1.18;
    const g = push(out.sigils);
    if (g) {
      g.mode = "ground";
      g.x = 0; g.y = GROUND_Y + 0.006; g.z = 0.32;
      g.size = 1.55 * sizeMul;
      g.opacity = (subtle ? 0.36 : 0.86) * fadeClip * (0.9 + 0.1 * Math.sin(time * 4));
      g.spin = time * 0.85;
      g.hex = colors.primary; g.hex2 = colors.secondary;
    }
    if (!subtle) {
      const f = push(out.sigils);
      if (f) {
        f.mode = "front";
        f.x = 0; f.y = HAND_Y + 0.04; f.z = 0.66;
        f.size = 1.02 * sizeMul;
        f.opacity = (tier === 4 ? 0.82 : 0.6) * fadeClip * (0.9 + 0.1 * Math.sin(time * 5 + 0.7));
        f.spin = -time * 1.25;
        f.hex = colors.secondary; f.hex2 = colors.primary;
      }
    }
  }

  // ---------- 6) 4단계 화경 원거리 파동 (검기 초승달 · 장풍 구체 · 태극 파동) ----------
  if (waveEnabled) {
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi];
      const age = time - h.t;
      if (age < 0 || age > WAVE_LIFE) continue;
      const it = push(out.waves);
      if (!it) break;
      const u = age / WAVE_LIFE;
      const ease = 1 - Math.pow(1 - u, 1.5);
      it.x = 0;
      it.y = HAND_Y + (h.heavy ? 0.03 : 0);
      it.z = WAVE_START_Z + ease * (profile.waveRange - WAVE_START_Z);
      it.progress = u;
      it.age = age;
      it.life = WAVE_LIFE;
      it.scale = (h.heavy ? 1.22 : 0.92) * (1 + 0.32 * u);
      it.opacity = Math.min(1, age / 0.05) * Math.pow(1 - u, 0.85) * (h.heavy ? 1 : 0.85);
      it.spin = age * (profile.waveKind === "taiji_wave" ? 3.2 : 1.4);
      it.kind = profile.waveKind;
      it.hex = profile.waveColor;
      it.hex2 = profile.waveColor2;
      it.heavy = h.heavy;
    }
  }

  // ---------- 7) 사거리 가이드 (4단계 원거리 해금 / 만천화우 전 단계 원뿔) ----------
  if (profile.rangedAlways && profile.needleRange) {
    const fade = clamp01(time / 0.2) * clamp01((duration - time) / 0.25);
    if (fade > 0.01) {
      out.guide.visible = true;
      out.guide.kind = "cone";
      out.guide.radius = profile.needleRange[tier - 1] + 0.3;
      out.guide.opacity = 0.34 * fade * (0.82 + 0.18 * Math.sin(time * 4.2));
      out.guide.hex = colors.accent;
    }
  } else if (ri.ranged && profile.waveKind) {
    const until = Math.min(duration, lastHit + WAVE_LIFE + 0.1);
    if (time >= firstHit && time <= until) {
      out.guide.visible = true;
      out.guide.kind = "arc";
      out.guide.radius = profile.waveRange + 0.25;
      out.guide.opacity = 0.3 + 0.08 * Math.sin(time * 6.0);
      out.guide.hex = profile.waveColor;
    }
  }

  // ---------- 8) 화산 매화 꽃잎 ----------
  if (profile.petalCounts) {
    const petalN = profile.petalCounts[tier - 1];
    if (petalN > 0) {
      const pal = profile.palette;
      const emitStart = 0.05;
      const emitEnd = Math.max(emitStart + 0.2, Math.min(duration - 0.04, lastHit + 0.4));
      for (let i = 0; i < petalN; i++) {
        let s;
        if (i % 3 === 0) {
          const h = hits[Math.floor(i / 3) % hits.length];
          s = h.t + (hash01(i, 1, seed) - 0.5) * 0.1;
        } else {
          s = emitStart + (emitEnd - emitStart) * ((i + hash01(i, 2, seed)) / petalN);
        }
        const life = 1.05 + hash01(i, 3, seed) * 0.85;
        const age = time - s;
        if (age < 0 || age > life) continue;
        const it = push(out.petals);
        if (!it) break;
        const u = age / life;
        const ang = hash01(i, 4, seed) * TAU;
        const r0 = 0.3 + hash01(i, 5, seed) * 0.95;
        it.x = Math.cos(ang + age * 1.35) * r0 * (0.75 + 0.35 * u) + (hash01(i, 7, seed) - 0.5) * 0.4;
        let y = 0.5 + hash01(i, 8, seed) * 1.5 - age * 0.24 + Math.sin(ang + age * 2.4) * 0.07;
        if (y < 0.05) y = 0.05 + (0.05 - y) * 0.12;
        it.y = y;
        it.z = 0.1 + hash01(i, 6, seed) * 1.05 + age * (0.22 + 0.34 * hash01(i, 9, seed)) + u * 0.55;
        it.opacity = Math.min(1, age / 0.1) * (1 - u * u * u) * (0.82 + 0.18 * hash01(i, 12, seed));
        it.size = 0.095 + hash01(i, 10, seed) * 0.085;
        it.spin = ang + age * (2.2 + hash01(i, 11, seed) * 5.5);
        it.tumble = age * (2.6 + hash01(i, 13, seed) * 4.5);
        it.hex = pal[i % pal.length];
      }
      // 4단계 화경: 매화 꽃잎을 머금은 검기 파동 궤적
      if (waveEnabled) {
        for (let w = 0; w < out.waves.count; w++) {
          const wv = out.waves.items[w];
          for (let j = 0; j < 8; j++) {
            const lag = j * 0.034 + hash01(w * 17 + j, 51, seed) * 0.02;
            const a2 = wv.age - lag;
            if (a2 < 0) continue;
            const p2 = clamp01(a2 / WAVE_LIFE);
            const z2 = WAVE_START_Z + (1 - Math.pow(1 - p2, 1.5)) * (profile.waveRange - WAVE_START_Z);
            const it = push(out.petals);
            if (!it) break;
            it.x = (hash01(w * 17 + j, 52, seed) - 0.5) * (0.55 + 0.9 * p2);
            it.y = HAND_Y + (hash01(w * 17 + j, 53, seed) - 0.5) * 0.8 - lag * 0.55;
            it.z = z2 - 0.15 - j * 0.03;
            it.opacity = (1 - j / 9) * wv.opacity * 0.95;
            it.size = 0.095 + hash01(w * 17 + j, 54, seed) * 0.06;
            it.spin = lag * 40 + j;
            it.tumble = lag * 30;
            it.hex = pal[j % pal.length];
          }
        }
      }
    }
  }

  // ---------- 9) 기운 모트 (권법 타격 불꽃 · 매화 검광 · 무당/내공 나선 기류 · 만천화우 독안개) ----------
  const moteN = profile.moteCounts[tier - 1];
  const mode = profile.moteMode;
  if (mode === "helix") {
    for (let i = 0; i < moteN; i++) {
      const it = push(out.motes);
      if (!it) break;
      const ang = time * (2.0 + hash01(i, 201, seed) * 1.6) + i * 2.399;
      const r = 0.42 + hash01(i, 202, seed) * 0.55;
      const phase = (hash01(i, 203, seed) + time * (0.45 + 0.5 * hash01(i, 204, seed))) % 1;
      it.x = Math.cos(ang) * r;
      it.y = 0.18 + phase * 1.3;
      it.z = 0.15 + Math.sin(ang) * r * 0.85;
      it.opacity = fadeClip * (0.6 + 0.35 * Math.sin(time * 6 + i * 1.7)) * (0.55 + 0.45 * tier / 4);
      it.size = 0.06 + hash01(i, 205, seed) * 0.055;
      it.hex = i % 2 ? colors.primary : colors.secondary;
    }
  } else if (mode === "burst") {
    const perHit = Math.max(2, Math.round(moteN / Math.max(1, hits.length)));
    for (let hi = 0; hi < hits.length; hi++) {
      const age = time - hits[hi].t;
      if (age < 0 || age > 0.44) continue;
      const u = age / 0.44;
      for (let j = 0; j < perHit; j++) {
        const idx = hi * 13 + j;
        const it = push(out.motes);
        if (!it) break;
        const ang = hash01(idx, 210, seed) * TAU;
        const spd = 0.45 + hash01(idx, 211, seed) * 1.35;
        it.x = Math.cos(ang) * u * spd * 0.62;
        it.y = HAND_Y + Math.sin(ang) * u * spd * 0.5;
        it.z = IMPACT_Z - 0.1 + u * (0.15 + hash01(idx, 212, seed) * 0.95);
        it.opacity = Math.pow(1 - u, 1.6) * (0.7 + 0.3 * hash01(idx, 213, seed)) * (tier === 1 ? 0.55 : 1);
        it.size = (0.06 + hash01(idx, 214, seed) * 0.07) * (1 - u * 0.45);
        it.hex = j % 2 ? colors.primary : colors.secondary;
      }
    }
  } else if (mode === "petalglint") {
    const perHit = Math.max(1, Math.round(moteN / Math.max(1, hits.length)));
    for (let hi = 0; hi < hits.length; hi++) {
      const age = time - hits[hi].t;
      if (age < 0 || age > 0.3) continue;
      const u = age / 0.3;
      for (let j = 0; j < perHit; j++) {
        const idx = hi * 11 + j;
        const it = push(out.motes);
        if (!it) break;
        const a = (hash01(idx, 220, seed) - 0.5) * 2.4;
        it.x = Math.sin(a) * 0.55 * (0.7 + 0.5 * u);
        it.y = HAND_Y + (hash01(idx, 221, seed) - 0.5) * 0.7 + u * 0.25;
        it.z = 0.25 + Math.cos(a) * 0.5 + u * 0.45;
        it.opacity = Math.pow(1 - u, 1.5) * 0.9;
        it.size = (0.05 + hash01(idx, 222, seed) * 0.06) * (1 - u * 0.3);
        it.hex = j % 2 ? colors.secondary : colors.primary;
      }
    }
  } else if (mode === "needleSpark" && profile.needleRange) {
    // 만천화우: 착탄 지점 주변에 피어오르는 독안개(연옥)
    const range = profile.needleRange[tier - 1];
    for (let i = 0; i < moteN; i++) {
      const it = push(out.motes);
      if (!it) break;
      const phase = (hash01(i, 230, seed) + time * 0.3) % 1;
      const d = 0.6 + hash01(i, 231, seed) * (range - 0.6);
      const lat = (hash01(i, 232, seed) * 2 - 1) * (0.1 + d * 0.33);
      it.x = lat;
      it.y = 0.08 + phase * 0.55;
      it.z = d;
      it.opacity = fadeClip * 0.34 * (0.6 + 0.4 * Math.sin(time * 3 + i));
      it.size = 0.1 + hash01(i, 233, seed) * 0.08;
      it.hex = colors.secondary;
    }
  }

  // ---------- 10) 만천화우 비침 폭우 (12 → 36 → 80 → 140발) ----------
  // "하늘을 덮는 비침 폭우": 마지막 무거운 타격(heavy)에 대량 폭우를 몰아주고, 낙하 시간을 길게
  // (0.9~1.26초) 잡아 앞 타격들의 물결과 겹치게 한다 → 4단계 화경 피크에 80~115발+가 동시에 하늘을 덮는다.
  if (profile.needleCounts && profile.needleRange) {
    const N = profile.needleCounts[tier - 1];
    const range = profile.needleRange[tier - 1];
    const weights = hits.map((h) => (h.heavy ? 9.5 : 1));
    let totalW = 0;
    for (const w of weights) totalW += w;
    const slots = [];
    let acc = 0;
    for (let k = 0; k < hits.length; k++) {
      const start = Math.round((acc / totalW) * N);
      acc += weights[k];
      const end = Math.round((acc / totalW) * N);
      slots.push({ start, end, t: hits[k].t });
    }
    const RAIN_LAND_LEAD = 0.06;  // 타격 직전 착탄 리드(초)
    const RAIN_LAND_SPAN = 0.42;  // 타격 한 번의 비침 착탄 창(초) — 이 창 안에서 차례로 꽂힌다
    const FALL_MIN = 0.9, FALL_SPAN = 0.36; // 낙하(비행) 시간 0.9~1.26초 — 길어서 앞뒤 타격 물결이 겹쳐 폭우가 된다
    const landCap = Math.max(0.05, duration - 0.08); // 클립이 끝나기 전에 반드시 착탄하도록
    for (let i = 0; i < N; i++) {
      let k = slots.length - 1;
      for (let s = 0; s < slots.length; s++) {
        if (i >= slots[s].start && i < slots[s].end) { k = s; break; }
      }
      const slot = slots[k];
      const nk = Math.max(1, slot.end - slot.start);
      const local = (i - slot.start) / nk;
      // 착탄 시각을 타격 시각 주변에 배정하고, 그보다 F(낙하 시간)만큼 먼저 상공에서 솎아져 나온다.
      const impact = Math.min(landCap, slot.t - RAIN_LAND_LEAD + local * RAIN_LAND_SPAN + hash01(i, 301, seed) * 0.04);
      const F = FALL_MIN + hash01(i, 302, seed) * FALL_SPAN;
      const sTime = impact - F;
      const age = time - sTime;
      if (age < 0) continue;
      const sparkLife = 0.26;
      if (age >= F + sparkLife) continue;
      const d = 0.7 + (range - 0.7) * Math.pow(hash01(i, 303, seed), 0.8);
      const lat = (hash01(i, 304, seed) * 2 - 1) * (0.1 + d * 0.34);
      if (age < F) {
        const u = age / F;
        const y0 = 3.5 + hash01(i, 305, seed) * 1.5;
        const sx = lat * 1.15 + (hash01(i, 306, seed) - 0.5) * 0.3;
        const sz = d - 0.9 - hash01(i, 307, seed) * 0.3;
        const dx = lat - sx, dy = 0.05 - y0, dz = d - sz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const hz = Math.hypot(dx, dz);
        const it = push(out.needles);
        if (!it) break;
        it.x = lerp(sx, lat, u);
        it.y = lerp(y0, 0.05, u);
        it.z = lerp(sz, d, u);
        it.yaw = Math.atan2(dx, dz);
        it.tilt = Math.atan2(-hz / len, -dy / len);
        it.length = 0.48 + hash01(i, 308, seed) * 0.22;
        it.opacity = 0.95;
        it.hex = i % 4 === 0 ? colors.secondary : colors.primary;
      } else {
        let su = (age - F) / sparkLife;
        if (su < 0) su = 0;
        if (su > 1) su = 1;
        const it = push(out.motes);
        if (!it) break;
        it.x = lat + (hash01(i, 310, seed) - 0.5) * 0.34 * su;
        it.y = 0.05 + su * (0.18 + hash01(i, 311, seed) * 0.3);
        it.z = d + (hash01(i, 312, seed) - 0.5) * 0.34 * su;
        it.opacity = Math.pow(1 - su, 1.5);
        it.size = (0.1 + hash01(i, 313, seed) * 0.09) * (1 - su * 0.3);
        it.hex = i % 5 === 0 ? 0xdfefff : colors.secondary;
      }
    }
  }

  // ---------- 11) 4단계 파동 꼬리 모트 ----------
  if (waveEnabled) {
    for (let w = 0; w < out.waves.count; w++) {
      const wv = out.waves.items[w];
      for (let j = 0; j < 6; j++) {
        const lag = j * 0.045 + hash01(w * 23 + j, 401, seed) * 0.025;
        const a2 = wv.age - lag;
        if (a2 < 0) continue;
        const p2 = clamp01(a2 / WAVE_LIFE);
        const z2 = WAVE_START_Z + (1 - Math.pow(1 - p2, 1.5)) * (profile.waveRange - WAVE_START_Z);
        const it = push(out.motes);
        if (!it) break;
        it.x = (hash01(w * 23 + j, 402, seed) - 0.5) * (0.4 + 0.55 * p2);
        it.y = HAND_Y + (hash01(w * 23 + j, 403, seed) - 0.5) * 0.55;
        it.z = z2 - 0.08 - j * 0.02;
        it.opacity = wv.opacity * (1 - j / 7) * 0.85;
        it.size = 0.07 + hash01(w * 23 + j, 404, seed) * 0.07;
        it.hex = j % 2 ? wv.hex2 : wv.hex;
      }
    }
  }

  // ---------- 통계 ----------
  out.stats.petals = out.petals.count;
  out.stats.motes = out.motes.count;
  out.stats.needles = out.needles.count;
  out.stats.waves = out.waves.count;
  out.stats.rings = out.rings.count;
  out.stats.arcs = out.arcs.count;
  out.stats.sigils = out.sigils.count;
  out.stats.particles = out.petals.count + out.motes.count + out.needles.count;
  out.stats.ranged = ri.ranged;
  return out;
}
