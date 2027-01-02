// npc-profiles.js — NPC 인물 레이어(이름·직함·별호·능력·성격·배경·인연) 순수 로직
// data/npc-profiles/{hubId}.json (전 29거점 1,946명 — 소림 115명 포함)을 뒤에 얹어, hub-layouts.json 의 기존
// id/name/role/job/line 은 그대로 두고 개인 이름·인연·맥락 대사를 제공한다.
//
// THREE·S·DOM 없음 → 노드 테스트(tests/npc-profiles.test.ts)에서 그대로 검증한다.
// 숫자 능력치는 머리 위에 띄우지 않는다(사용자 "보여 주지 말고 겪게 하라").
// 인물 살펴보기에서는 통일된 36단계 무협 경지(9대 경지 × 4소경지)로만 표현한다 — realm.js.
//   예: 혜공 무공 96 → 현경 초입 · 청운 경공 86 → 초절정 중기 · 진소이 무공 11 → 범인 후기
import { realmFromScore } from "./realm.js";

/** 0..100 능력치 → 36단계 경지 등급 { key, name, title, note, realm }. */
export function qualitativeTier(score) {
  const r = realmFromScore(score);
  return {
    key: r.majorId, name: `${r.major}(${r.majorHanja})`, title: r.title,
    note: r.note, realm: r,
  };
}

/** 인물의 핵심 무공 등급(무공·내공 중 높은 쪽) — 36단계 경지. */
export function overallTier(stats) {
  const s = stats || {};
  return qualitativeTier(Math.max(Number(s.martial) || 0, Number(s.innerQi) || 0));
}

/** 36단계 경지 이름 한 줄 — 숫자 없이 "무공 현경 초입 · 내공 현경 초입 · 경공 초절정 중기 · 의술 절정 중기". */
export function strengthSummary(stats) {
  const s = stats || {};
  const t = overallTier(s);
  return `무공 ${realmFromScore(s.martial).title} · 내공 ${realmFromScore(s.innerQi).title} · ` +
    `경공 ${realmFromScore(s.lightness).title} · 의술 ${realmFromScore(s.medicine).title}\n` +
    `— 경지 ${t.realm.title}(${t.realm.titleHanja}) · ${t.note}`;
}

/** 프로필 배열 → id→profile Map (런타임·테스트 공용). */
export function profileMap(profiles) {
  const m = new Map();
  for (const p of profiles || []) if (p && p.id) m.set(p.id, p);
  return m;
}

export function findProfile(id, profiles) {
  return (profiles || []).find((p) => p && p.id === id) || null;
}

/** 머리 위 이름표용 짧은 이름(개인 이름·법명). */
export function profileName(profile) {
  return profile?.name || "";
}

/** 머리 위 2줄 이름표의 아랫줄 — 직함(예: "지객승"·"점소이"). 이름과 같거나 비면 빈 문자열(1줄로만 그린다). */
export function nameplateSub(profile) {
  if (!profile) return "";
  const sub = String(profile.title || "").trim();
  if (!sub || sub === profile.name) return "";
  // 17절 현상금 소문 추리: 현상수배범 이름표에는 수배 배지(직함 "현상수배범 …")를 직접 표시하지 않는다.
  // 머리 위 이름표는 일반 주민과 같은 1줄 실명만 — 누가 수배범인지는 소문과 관찰로 추리한다.
  if (isWantedBadgeTitle(sub)) return "";
  return sub;
}
/** 이름표 아랫줄에 뜨면 신분을 스포일하는 수배 배지 문구인가. */
export function isWantedBadgeTitle(title) {
  return /현상수배범|\[수배\]|💰/.test(String(title ?? ""));
}

/** `혜공 (방장 스님) · 숭산 노수(嵩山老叟)` — 메뉴 머리말·인물 카드 제목. */
export function profileTitleLine(profile) {
  if (!profile) return "";
  const base = `${profile.name} (${profile.title})`;
  return profile.epithet ? `${base} · ${profile.epithet}` : base;
}

/** 머리 위 이름표 문구 — 모바일에서도 읽히게 개인 이름만. 직함·별호는 메뉴 머리말에. */
export function nameplateText(profile) {
  if (!profile) return "";
  return profile.name;
}

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const PERSONALITY_BEATS = {
  온화함: ["눈가에 옅은 웃음을 띤다.", "말끝마다 상대를 안심시키는 온기가 배어 있다."],
  무뚝뚝함: ["말을 짧게 끊고는 턱으로 앞을 가리킨다.", "표정은 굳었지만 대답은 정확하다."],
  수다스러움: ["말문이 열리면 숨 돌릴 틈 없이 이야기가 쏟아진다.", "할 말이 많은 사람이라 지나가는 이야기까지 붙잡아 둔다."],
  의협심: ["앞에 곤란이 보이면 발이 먼저 나서는 사람이다.", "말보다 행동이 앞서는 기개가 어깨에 배어 있다."],
  호승심: ["눈에 겨루고 싶은 기색이 또렷이 비친다.", "한 번 붙어 보고 싶다는 말이 목끝에서 맴돈다."],
  신중함: ["상대를 살피고 나서야 천천히 입을 연다.", "말 한마디를 고르는 사이에 이미 속을 다 헤아렸다."],
  쾌활함: ["웃음소리가 먼저 도착한다.", "무슨 일이든 크게 웃어 넘기는 기색이다."],
  엄격함: ["허리를 곧게 펴고 규율부터 말한다.", "눈빛이 매서워 조금만 흐트러져도 곧바로 들킨다."],
  청렴함: ["맑은 눈빛으로 거리낄 것 없이 말한다.", "오직 자기 몫만 받는다는 태도가 몸에 배었다."],
  익살스러움: ["말끝마다 능청스러운 농담이 하나씩 붙는다.", "진지한 이야기에도 눈을 동그랗게 떼는 장난기가 있다."],
  묵묵함: ["대답은 짧고, 눈빛이 나머지를 말해 준다.", "입은 다물고도 손은 하는 일을 쉬지 않는다."],
  다정함: ["누가 지나가면 먼저 안부를 묻는다.", "이야기 사이사이 걱정하는 마음이 묻어난다."],
  호기심: ["궁금한 것이 있으면 참지 못하고 묻는다.", "눈이 반짝이며 새 이야기를 기다리는 기색이다."],
  냉철함: ["감정을 덜어 낸 목소리로 핵심만 짚는다.", "말이 차갑다 못해 또렷하다."],
  인내심: ["한 번 앉은 자리에서 좀처럼 일어나지 않는다.", "느려도 멈추지 않는 태도가 몸에 배었다."],
  겸손함: ["고개를 숙여 합장하며 몸을 낮춘다.", "자기 이야기보다 남의 이야기를 먼저 꺼낸다."],
  자애로움: ["손을 내밀어 어깨를 가볍게 두드린다.", "나이 든 스승의 눈처럼 부드러운 시선이 머문다."],
  과묵함: ["벽을 마주한 듯 대답이 없다.", "입을 열지 않아도 분위기가 고요히 가라앉는다."],
  낙천적: ["어떤 이야기에도 웃음으로 받아 넘긴다.", "마음이 넓어 작은 일에 흔들리지 않는다."],
};

function timeBeat(hour) {
  const h = ((Number(hour) || 0) % 24 + 24) % 24;
  if (h < 5) return "깊은 밤이라 숭산 바람이 소매를 파고든다";
  if (h < 7) return "동이 트는 숭산 자락에 새벽 이슬이 내려앉았다";
  if (h < 11) return "아침 햇살이 산문 위로 막 내려왔다";
  if (h < 15) return "한낮의 숭산 계곡이 햇빛에 하얗게 빛난다";
  if (h < 18) return "오후 햇살이 늘어져 돌계단이 따뜻하다";
  if (h < 20) return "노을이 산등성이를 붉게 물들이고 있다";
  return "밤이 내려 산문에 등불이 하나둘 밝는다";
}

function weatherBeat(kind) {
  if (kind === "rain" || kind === "storm") return "빗줄기가 처마 끝을 두드린다";
  if (kind === "snow") return "눈발이 조용히 어깨에 쌓인다";
  if (kind === "fog") return "짙은 안개가 안부를 가린다";
  if (kind === "cloudy") return "구름이 낮게 깔려 하늘이 흐리다";
  if (kind === "dust") return "먼지 섞인 바람이 눈을 찡그리게 한다";
  return "";
}

function firstSentence(text) {
  if (!text) return "";
  const m = String(text).match(/^[^.。!?]+[.。!?]?/);
  return m ? m[0].trim() : String(text).trim();
}

/**
 * 인물의 맥락 대사 — 원래 line + 성격 한 마디 + 배경 한 줄 + 시간대·날씨.
 * 두 마을 주민·두 승려가 서로 다른 사람처럼 느껴지게 만든다.
 */
export function buildProfileGreeting(profile, ctx = {}) {
  if (!profile) return ctx.baseLine || "";
  const h = hashStr(profile.id + "|" + (ctx.variant ?? 0));
  const base = ctx.baseLine ? String(ctx.baseLine).trim() : "";
  const beats = PERSONALITY_BEATS[profile.personality] || ["조용히 고개를 끄덕인다."];
  const pBeat = beats[h % beats.length];
  const bBeat = profile.background ? firstSentence(profile.background) : "";
  const tb = timeBeat(ctx.hour ?? 9);
  const wb = weatherBeat(ctx.weatherKind || "clear");
  // 시간대 + (있으면) 날씨 한 마디.
  const season = wb ? `${tb}, ${wb}.` : `${tb}.`;
  return [base, pBeat, bBeat, season].filter(Boolean).join(" ");
}

/** 인연 목록을 이름·직함이 붙은 문장으로. */
export function relationLines(profile, byId) {
  if (!profile || !Array.isArray(profile.relations)) return [];
  const get = (id) => (byId instanceof Map ? byId.get(id) : byId?.[id]);
  return profile.relations.map((r) => {
    const t = get(r.targetId);
    const nm = t ? `${t.name}(${t.title})` : r.targetId;
    return `${r.type} ${nm} — ${r.note}`;
  });
}

/**
 * `👤 인물 살펴보기` 카드 문구 (여러 줄). 숫자 능력치 대신 정성적 등급만 쓴다.
 */
export function profileInfoLines(profile, byId) {
  if (!profile) return [];
  const rels = relationLines(profile, byId);
  const lines = [
    `👤 ${profileTitleLine(profile)}`,
    `${profile.personality} · ${profile.age}세 · ${profile.origin} 출신`,
    profile.background,
    strengthSummary(profile.stats),
    rels.length ? `인연\n${rels.map((r) => `· ${r}`).join("\n")}` : "인연 — 아직 얽힌 사람이 없다",
  ];
  return lines;
}

export function profileInfoText(profile, byId) {
  return profileInfoLines(profile, byId).join("\n");
}

// ---------- 거점별 프로필 JSON 로더 (2026-12-31 Batch 1·2·3 — 전 29거점 통합) ----------
// 전 29거점 1,946명(소림 115 + 정파 513 + 도시·마을 938 + 사파·마교·새외·개방·접경 380)이 모두
// data/npc-profiles/{hubId}.json 을 거점 진입 전에 그 파일만 fetch 해 캐시한다(소림도 같은 경로 — data.js 내장 미러·구 data/npc-profiles.json 폐기).
//   · 무협 번들 비대화 방지: data.js 에 인라인하지 않는다(거점당 ~20~95KB).
//   · 로딩 타이밍: wilderness 등 진입 경로가 거점 반경 안에 들면 preloadNpcProfiles(hubId)를 먼저 불러
//     캐시에 넣는다. 혹시 늦게 도착해도 hub-layout 이 이름표·프로필을 나중에 덧입힌다(안전 폴백: 프로필 없이 직함 이름).
//   · fetch 실패 시: 프로필 없이 안전 폴백(재시도는 30초 뒤).
export const NPC_PROFILE_SPLIT_HUBS = [
  "shaolin", "wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang",
  "hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village",
  "magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market",
];
export const NPC_PROFILE_VERSION = "dev";
const hubProfiles = new Map();   // hubId -> profiles[]
const hubRequests = new Map();   // hubId -> Promise<profiles[]|null>
const hubFailedAt = new Map();   // hubId -> 마지막 실패 시각(ms)
const PROFILE_RETRY_MS = 30000;

/** 테스트·폴백용: 거점 프로필을 직접 캐시에 넣는다. */
export function setNpcProfiles(hubId, profiles) {
  if (hubId && Array.isArray(profiles) && profiles.length) hubProfiles.set(hubId, profiles);
}
/** 캐시 초기화(테스트용). */
export function resetNpcProfileCache() { hubProfiles.clear(); hubRequests.clear(); hubFailedAt.clear(); }
/** 동기 조회 — 캐시에 있으면 프로필 배열, 없으면 null. */
export function npcProfilesFor(hubId) {
  return hubProfiles.get(hubId) || null;
}
/** 프로필 로드(비동기). 이미 캐시에 있으면 즉시 resolve. 실패 시 null. */
export function loadNpcProfiles(hubId, opts = {}) {
  if (!hubId) return Promise.resolve(null);
  const cached = hubProfiles.get(hubId);
  if (cached) return Promise.resolve(cached);
  if (!NPC_PROFILE_SPLIT_HUBS.includes(hubId)) return Promise.resolve(null); // 분리 JSON 이 없는 거점
  if (hubRequests.has(hubId)) return hubRequests.get(hubId);
  const now = Date.now();
  const failedAt = hubFailedAt.get(hubId);
  if (failedAt && now - failedAt < PROFILE_RETRY_MS && !opts.retry) return Promise.resolve(null);
  const fetchImpl = opts.fetchImpl || (typeof fetch === "function" ? fetch : null);
  let url = null;
  if (opts.url) url = opts.url;
  else {
    const base = opts.baseUri || (typeof document !== "undefined" && document.baseURI) || undefined;
    try { url = new URL(`data/npc-profiles/${hubId}.json?v=${NPC_PROFILE_VERSION}`, base).href; } catch { url = null; }
  }
  if (!fetchImpl || !url) return Promise.resolve(null);
  const p = Promise.resolve()
    .then(() => fetchImpl(url))
    .then((r) => (r && r.ok ? r.json() : null))
    .then((data) => {
      hubRequests.delete(hubId);
      if (data && data.schemaVersion === 1 && data.hubId === hubId && Array.isArray(data.profiles) && data.profiles.length) {
        hubProfiles.set(hubId, data.profiles);
        hubFailedAt.delete(hubId);
        if (typeof console !== "undefined") console.info("[npc-profiles] loaded", hubId, data.profiles.length, "profiles");
        return data.profiles;
      }
      hubFailedAt.set(hubId, Date.now());
      return null;
    })
    .catch(() => { hubRequests.delete(hubId); hubFailedAt.set(hubId, Date.now()); return null; });
  hubRequests.set(hubId, p);
  return p;
}
/** 거점 진입 전 미리 받아 두는 별칭(캐시 hit 이면 즉시 끝난다). */
export function preloadNpcProfiles(hubId, opts = {}) { return loadNpcProfiles(hubId, opts); }
