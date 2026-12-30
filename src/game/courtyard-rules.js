// courtyard-rules.js — 거점 생활키트 규칙 (순수 함수, THREE·S 없음 → 노드 테스트)
// 2026-12-29 거점 생활키트 1차+2차(소림·항주).
// · 약초 채집: 내공 6 · 게임 10분 · 하루 4회(거점별) → 약초(herb) 1개
// · 탕약·환약 조제(연단로): 약초 2개 (금창약: 무료 15분 / 회기단: +8냥 20분) · 하루 2회
// · 차 마시며 휴식: 소림 무료 / 강남 4냥 · 15분 · 체력 +25 · 내공 +30 · 하루 3회
// · 바둑 한 수: 15분 · 하루 2회 → 이기면 은화 5~12냥 · 무공 통찰 +3, 지면 통찰 +1
// · 골동품·잔편 뽑기: 18냥 · 하루 1회 → 결정적(거점·날짜 해시) 결과: 은화·약초·약·통찰
// · 만두: 6냥 · 체력 +20 · 포만감 3시간 · 하루 4접시 (든든한 끼는 기존 buyMeal 재사용)
// ── 2차 ──
// · 매화장 완주(경공 수련): 내공 10 · 10분 · 하루 4회 → 최고 기록(ms) 갱신 · 무공 통찰 +4(첫 2회)/+2
// · 궁도 사격: 내공 8 · 10분 · 하루 4회 → 화살 3대 결정적 링(0~10) · 명중 수에 따라 은화 5~15냥 · 통찰 +3~5
// · 석비 참오: 내공 10 · 15분 · 하루 1회 → 통찰 +10 · 비문 9편 순환 · 2회마다 기연 단서/메모
// · 향 피우고 기원: 하루 1회(거점별) · 강남 5냥 / 소림 소박한 향 무료(평안)·특별한 향 5냥(무운)
//   → 당일 기원 버프: 평안=오늘 차 휴식 회복 +10/+10 · 무운=오늘 수련·비무·사격 통찰 +2
// 상태 모양 (S.courtyard, 세이브 포함):
//   { herb:{hub:{day,count}}, brew:{...}, tea:{...}, go:{hub:{day,count,total}},
//     curio:{...}, food:{...}, plum:{hub:{day,count,best}}, archery:{hub:{day,count,best,dayBest}},
//     stele:{hub:{day,count,total,clues}}, pray:{hub:{day,count}}, blessing:{day,kind,hub} }
//
// 해시: 거점·날짜(·회차)로만 결정 → 세이브를 되돌려도 결과가 바뀌지 않는다 (결정적).

export const COURTYARD_DAY_MIN = 1440;
export const HERB_GATHER_CAP = 4;
export const HERB_GATHER_COST = { energy: 6, gameMin: 10 };
export const HERB_GATHER_YIELD = 1;
export const HERB_BREW_CAP = 2;
export const HERB_BREW_RECIPES = [
  { id: "wound_powder", name: "금창약", herbCost: 2, gold: 0, gameMin: 15 },
  { id: "qi_pill", name: "회기단", herbCost: 2, gold: 8, gameMin: 20 },
];
export const TEA_REST_CAP = 3;
export const TEA_REST_COST = { shaolin: { gold: 0, gameMin: 15 }, jiangnan: { gold: 4, gameMin: 15 },
  luoyang: { gold: 4, gameMin: 15 }, kaifeng: { gold: 4, gameMin: 15 }, suzhou: { gold: 4, gameMin: 15 },
  yangzhou: { gold: 4, gameMin: 15 }, nanjing: { gold: 4, gameMin: 15 }, wuhan: { gold: 4, gameMin: 15 },
  chongqing: { gold: 4, gameMin: 15 }, jinan: { gold: 4, gameMin: 15 } };
export const TEA_REST_GAIN = { hp: 25, energy: 30 };
export const GO_MATCH_CAP = 2;
export const GO_MATCH_COST = { gameMin: 15 };
export const GO_MATCH_REWARD = { winGoldMin: 5, winGoldSpan: 8, winXp: 3, lossXp: 1, winChance: 0.6 };
export const CURIO_COST = 18;
export const CURIO_CAP = 1;
export const MARKET_BUN = { cost: 6, hp: 20, satietyMin: 180, cap: 4 };
export const CURIO_SHOP = { id: "curio_shop", name: "골동품·잔편 상자", item: "curio_box" };
export const CURIO_OUTCOMES = ["silver", "herb", "medicine", "insight"];
export const CURIO_MEDICINES = ["wound_powder", "qi_pill", "antidote"];

// ── 2차 키트: 매화장·궁도 사대 / 석비림·기원 사당 ────────────────────
export const PLUM_RUN_CAP = 4;
export const PLUM_RUN_COST = { energy: 10, gameMin: 10 };
export const PLUM_RUN_XP = { full: 4, late: 2, fullRounds: 2 }; // 첫 2회 +4, 이후 +2
export const PLUM_RUN_TIME = { minMs: 11800, spanMs: 8600 };   // 11.8~20.4초 (10ms 단위)
export const ARCHERY_SHOT_CAP = 4;
export const ARCHERY_SHOT_COST = { energy: 8, gameMin: 10 };
export const ARCHERY_ARROWS = 3;
export const ARCHERY_RING = { max: 10, hitAt: 7 };            // 링 ≥7 = 명중, 10 = 정중앙
export const ARCHERY_GOLD = [0, 5, 10, 15];                    // 화살 3대 중 명중 수 → 은화
export const STELE_COMPREHEND_CAP = 1;
export const STELE_COMPREHEND_COST = { energy: 10, gameMin: 15 };
export const STELE_COMPREHEND_XP = 10;
export const STELE_CLUE_EVERY = 2; // 2·4·6…회참오 때마다 기연 단서/메모 (결정적 마일스톤)
export const PRAY_CAP = 1;
export const PRAY_COST = { shaolin: { peace: 0, fortune: 5 }, jiangnan: { peace: 5, fortune: 5 },
  luoyang: { peace: 5, fortune: 5 }, kaifeng: { peace: 5, fortune: 5 }, suzhou: { peace: 5, fortune: 5 },
  yangzhou: { peace: 5, fortune: 5 }, nanjing: { peace: 5, fortune: 5 }, wuhan: { peace: 5, fortune: 5 },
  chongqing: { peace: 5, fortune: 5 }, jinan: { peace: 5, fortune: 5 } };
export const BLESSINGS = {
  peace: { name: "평안의 기원", desc: "오늘 차 휴식 회복 +10/+10", hp: 10, energy: 10, insight: 0 },
  fortune: { name: "무운의 기원", desc: "오늘 수련·비무·사격 통찰 +2", hp: 0, energy: 0, insight: 2 },
};
export const FORTUNE_INSIGHT_BONUS = BLESSINGS.fortune.insight;
export const BLESSING_KINDS = ["peace", "fortune"];

const KEYS = ["herb", "brew", "tea", "go", "curio", "food", "plum", "archery", "stele", "pray"];
const CAPS = { herb: HERB_GATHER_CAP, brew: HERB_BREW_CAP, tea: TEA_REST_CAP, go: GO_MATCH_CAP,
  curio: CURIO_CAP, food: MARKET_BUN.cap, plum: PLUM_RUN_CAP, archery: ARCHERY_SHOT_CAP,
  stele: STELE_COMPREHEND_CAP, pray: PRAY_CAP };

export const courtyardDay = (gameMin) => Math.floor(Math.max(0, gameMin) / COURTYARD_DAY_MIN);
const finite0 = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
const finiteInt = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : d);

/** 문자열 → 0..1 결정적 해시 (FNV-1a 후 섞기 — economy.economyHash01 과 같은 방식). */
export function courtyardHash01(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

export function emptyCourtyardState() {
  // blessing 은 빈 객체({}) = 당일 기원 없음. (기존 1차 소비 루프가 숫자만 기대하므로 평소엔 빈 객체)
  return { herb: {}, brew: {}, tea: {}, go: {}, curio: {}, food: {}, plum: {}, archery: {}, stele: {}, pray: {}, blessing: {} };
}

/** 세이브에서 읽은 S.courtyard 정리: 깨진 값·음수·NaN·과다 값 버리기 (구버전은 빈 상태). */
export function sanitizeCourtyardState(raw) {
  const out = emptyCourtyardState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const key of KEYS) {
    const src = raw[key];
    if (!src || typeof src !== "object" || Array.isArray(src)) continue;
    for (const [hubId, rec] of Object.entries(src)) {
      if (!hubId || !rec || typeof rec !== "object" || Array.isArray(rec)) continue;
      const day = Math.floor(finite0(rec.day));
      const count = Math.min(CAPS[key], Math.floor(finite0(rec.count)));
      const item = { day, count };
      if (key === "go") item.total = Math.floor(finite0(rec.total));
      if (key === "plum") { item.best = Math.floor(finite0(rec.best)); const sb = Math.floor(finite0(rec.skyBest)); if (sb > 0) item.skyBest = sb; }
      if (key === "archery") { item.best = Math.floor(finite0(rec.best)); item.dayBest = Math.floor(finite0(rec.dayBest)); }
      if (key === "stele") { item.total = Math.floor(finite0(rec.total)); item.clues = Math.floor(finite0(rec.clues)); }
      out[key][hubId] = item;
    }
  }
  const b = raw.blessing;
  if (b && typeof b === "object" && !Array.isArray(b) && BLESSING_KINDS.includes(b.kind) &&
      typeof b.day === "number" && Number.isFinite(b.day) && b.day >= 0) {
    out.blessing = { day: Math.floor(b.day), kind: b.kind, hub: typeof b.hub === "string" ? b.hub : "" };
  }
  return out;
}

/** 오늘(게임 일) 그 거점에서 key 를 몇 번 했는지. 날이 바뀌면 0부터. */
export function dayCount(state, key, hubId, gameMin) {
  const day = courtyardDay(gameMin);
  const rec = state?.[key]?.[hubId];
  const count = rec && rec.day === day ? Math.min(CAPS[key], Math.floor(finite0(rec.count))) : 0;
  return { day, count, left: Math.max(0, CAPS[key] - count), cap: CAPS[key] };
}

/** 바둑 총 대국 수 (거점별, 소문 단계에 쓴다). */
export function goTotal(state, hubId) {
  return Math.floor(finite0(state?.go?.[hubId]?.total));
}

/** 사용 1회를 기록한 새 상태를 돌려준다 (원본 불변). */
export function recordCourtyardUse(state, key, hubId, gameMin) {
  const base = sanitizeCourtyardState(state);
  if (!KEYS.includes(key)) return base;
  const day = courtyardDay(gameMin);
  const prev = base[key][hubId];
  const count = prev && prev.day === day ? Math.min(CAPS[key] - 1, prev.count) + 1 : 1;
  const rec = { day, count };
  if (key === "go") rec.total = (prev ? Math.floor(finite0(prev.total)) : 0) + 1;
  if (key === "plum") { rec.best = prev ? Math.floor(finite0(prev.best)) : 0; const sb = prev ? Math.floor(finite0(prev.skyBest)) : 0; if (sb > 0) rec.skyBest = sb; }
  if (key === "archery") {
    rec.best = prev ? Math.floor(finite0(prev.best)) : 0;
    rec.dayBest = prev && prev.day === day ? Math.floor(finite0(prev.dayBest)) : 0;
  }
  if (key === "stele") {
    rec.total = (prev ? Math.floor(finite0(prev.total)) : 0) + 1;
    rec.clues = prev ? Math.floor(finite0(prev.clues)) : 0;
  }
  base[key][hubId] = rec;
  return base;
}

// ---------- 약초 채집 ----------
export function herbGatherPlan(state, hubId, gameMin, energy) {
  const info = dayCount(state, "herb", hubId, gameMin);
  const cost = { ...HERB_GATHER_COST };
  const base = { ...info, cost, yield: HERB_GATHER_YIELD, ok: true, reason: "" };
  if (info.count >= HERB_GATHER_CAP)
    return { ...base, ok: false, reason: `오늘 약초 채집은 여기까지다 (${HERB_GATHER_CAP}/${HERB_GATHER_CAP}회) — 내일 다시` };
  if (!(energy >= cost.energy))
    return { ...base, ok: false, reason: `내공이 부족하다 (${cost.energy} 필요)` };
  return base;
}

// ---------- 탕약·환약 조제 ----------
export function herbBrewPlan(state, hubId, gameMin, herbCount, gold, recipeId) {
  const info = dayCount(state, "brew", hubId, gameMin);
  const recipe = HERB_BREW_RECIPES.find((r) => r.id === recipeId) || null;
  const base = { ...info, recipe, herbCount: Math.floor(finite0(herbCount)), gold: finite0(gold), ok: true, reason: "" };
  if (!recipe) return { ...base, ok: false, reason: "그런 약은 없다" };
  if (info.count >= HERB_BREW_CAP)
    return { ...base, ok: false, reason: `오늘 조제는 여기까지다 (${HERB_BREW_CAP}/${HERB_BREW_CAP}회) — 내일 다시` };
  if (base.herbCount < recipe.herbCost)
    return { ...base, ok: false, reason: `약초가 부족하다 (${recipe.herbCost}개 필요 · 소지 ${base.herbCount}개)` };
  if (base.gold < recipe.gold)
    return { ...base, ok: false, reason: `은화가 부족하다 (${recipe.gold}냥 필요)` };
  return base;
}

// ---------- 차 마시며 휴식 ----------
export function teaRestPlan(state, hubId, style, gameMin, gold, hp, energy, maxHp, maxEnergy) {
  const info = dayCount(state, "tea", hubId, gameMin);
  const cost = { ...(TEA_REST_COST[style] || TEA_REST_COST.jiangnan) };
  const bless = blessingEffect(state, gameMin); // 평안의 기원: 회복 +10/+10
  const gain = { hp: TEA_REST_GAIN.hp + bless.hp, energy: TEA_REST_GAIN.energy + bless.energy };
  const cur = { hp: finite0(hp), energy: finite0(energy), maxHp: Math.max(1, finite0(maxHp) || 100),
    maxEnergy: Math.max(1, finite0(maxEnergy) || 100) };
  const hpAfter = Math.min(cur.maxHp, cur.hp + gain.hp);
  const energyAfter = Math.min(cur.maxEnergy, cur.energy + gain.energy);
  const base = { ...info, cost, gain, blessed: bless.hp + bless.energy > 0, hpAfter, energyAfter,
    hpGain: Math.max(0, hpAfter - cur.hp), energyGain: Math.max(0, energyAfter - cur.energy), ok: true, reason: "" };
  if (info.count >= TEA_REST_CAP)
    return { ...base, ok: false, reason: `오늘 차는 여기까지 (${TEA_REST_CAP}/${TEA_REST_CAP}회) — 내일 다시` };
  if (base.hpGain <= 0 && base.energyGain <= 0)
    return { ...base, ok: false, reason: "체력과 내공이 이미 가득하다 — 차는 아껴 두자" };
  if (finite0(gold) < cost.gold)
    return { ...base, ok: false, reason: `차값 ${cost.gold}냥이 부족하다` };
  return base;
}

// ---------- 바둑 한 수 ----------
export function goMatchPlan(state, hubId, gameMin) {
  const info = dayCount(state, "go", hubId, gameMin);
  const base = { ...info, total: goTotal(state, hubId), cost: { ...GO_MATCH_COST }, ok: true, reason: "" };
  if (info.count >= GO_MATCH_CAP)
    return { ...base, ok: false, reason: `오늘 바둑은 여기까지 (${GO_MATCH_CAP}/${GO_MATCH_CAP}판) — 내일 다시` };
  return base;
}

/** 바둑 결과: (거점·날짜·오늘 회차) 해시로 결정. 이기면 은화 5~12냥·통찰 3, 지면 통찰 1. */
export function goMatchOutcome(state, hubId, gameMin) {
  const day = courtyardDay(gameMin);
  const info = dayCount(state, "go", hubId, gameMin);
  const key = `${hubId}|${day}|${info.count}`;
  const h = courtyardHash01(`go|${key}`);
  const win = h < GO_MATCH_REWARD.winChance;
  const h2 = courtyardHash01(`go-gold|${key}`);
  const gold = win ? GO_MATCH_REWARD.winGoldMin + Math.floor(h2 * GO_MATCH_REWARD.winGoldSpan) : 0;
  const xp = win ? GO_MATCH_REWARD.winXp : GO_MATCH_REWARD.lossXp;
  const h3 = courtyardHash01(`go-line|${key}`);
  return { win, gold, xp, lineIndex: Math.floor(h3 * 4), round: info.count + 1, total: goTotal(state, hubId) + 1 };
}

// ---------- 골동품·잔편 뽑기 ----------
export function curioDrawPlan(state, hubId, gameMin, gold) {
  const info = dayCount(state, "curio", hubId, gameMin);
  const base = { ...info, cost: CURIO_COST, ok: true, reason: "" };
  if (info.count >= CURIO_CAP)
    return { ...base, ok: false, reason: "오늘은 이미 골동품 상자를 열었다 — 내일 다시" };
  if (finite0(gold) < CURIO_COST)
    return { ...base, ok: false, reason: `은화가 부족하다 (${CURIO_COST}냥 필요)` };
  return base;
}

/** 뽑기 결과: (거점·날짜) 해시로 결정 → { kind, gold?, herb?, item?, xp? } */
export function curioDrawOutcome(hubId, gameMin) {
  const day = courtyardDay(gameMin);
  const key = `${hubId}|${day}`;
  const r = courtyardHash01(`curio|${key}`);
  const r2 = courtyardHash01(`curio2|${key}`);
  if (r < 0.32) return { kind: "silver", gold: 12 + Math.floor(r2 * 11), xp: 0 };
  if (r < 0.56) return { kind: "herb", item: "herb", count: 2, xp: 0 };
  if (r < 0.80) {
    const item = CURIO_MEDICINES[Math.floor(r2 * CURIO_MEDICINES.length) % CURIO_MEDICINES.length];
    return { kind: "medicine", item, count: 1, xp: 0 };
  }
  return { kind: "insight", xp: 4, gold: 0, clueIndex: Math.floor(r2 * 4) };
}

// ---------- 저잣거리 만두 ----------
export function marketFoodPlan(state, hubId, gameMin, gold, kind = "bun") {
  if (kind === "meal") { // 든든한 한 끼는 기존 buyMeal("meal") 재사용 — 여기선 가능 여부만 본다
    const ok = finite0(gold) >= 15;
    return { ok, reason: ok ? "" : "은화가 부족하다 (15냥 필요)", cost: 15, kind, hpGain: 40, satietyMin: 360 };
  }
  const info = dayCount(state, "food", hubId, gameMin);
  const base = { ...info, cost: MARKET_BUN.cost, hpGain: MARKET_BUN.hp, satietyMin: MARKET_BUN.satietyMin,
    kind: "bun", ok: true, reason: "" };
  if (info.count >= MARKET_BUN.cap)
    return { ...base, ok: false, reason: `오늘 만두는 다 나갔다 (${MARKET_BUN.cap}/${MARKET_BUN.cap}) — 내일 다시` };
  if (finite0(gold) < MARKET_BUN.cost)
    return { ...base, ok: false, reason: `은화가 부족하다 (${MARKET_BUN.cost}냥 필요)` };
  return base;
}

// ---------- Kit 4-A: 매화장 완주 (경공 수련) ----------
export function plumRunBest(state, hubId) {
  return Math.floor(finite0(state?.plum?.[hubId]?.best));
}
/** 소림 하늘 나선(24기둥 · 천상 현경 승종) 최고 기록(ms). 0 이면 아직 없다. */
export function plumSkyBest(state, hubId) {
  return Math.floor(finite0(state?.plum?.[hubId]?.skyBest));
}

export function plumRunPlan(state, hubId, gameMin, energy) {
  const info = dayCount(state, "plum", hubId, gameMin);
  const cost = { ...PLUM_RUN_COST };
  const xp = info.count < PLUM_RUN_XP.fullRounds ? PLUM_RUN_XP.full : PLUM_RUN_XP.late;
  const best = plumRunBest(state, hubId);
  const base = { ...info, cost, xp, best, ok: true, reason: "" };
  if (info.count >= PLUM_RUN_CAP)
    return { ...base, ok: false, reason: `오늘 매화장 완주는 여기까지다 (${PLUM_RUN_CAP}/${PLUM_RUN_CAP}회) — 내일 다시` };
  if (!(energy >= cost.energy))
    return { ...base, ok: false, reason: `내공이 부족하다 (${cost.energy} 필요)` };
  return base;
}

/** 완주 기록: (거점·날짜·회차) 해시로 결정적 시간(ms). 11.8~20.4초, 최고 기록 갱신. */
export function plumRunOutcome(state, hubId, gameMin) {
  const day = courtyardDay(gameMin);
  const info = dayCount(state, "plum", hubId, gameMin);
  const key = `${hubId}|${day}|${info.count}`;
  const h = courtyardHash01(`plum-time|${key}`);
  const h2 = courtyardHash01(`plum-line|${key}`);
  const ms = Math.round((PLUM_RUN_TIME.minMs + h * PLUM_RUN_TIME.spanMs) / 10) * 10;
  const prevBest = plumRunBest(state, hubId);
  const newBest = prevBest <= 0 || ms < prevBest;
  const xp = info.count < PLUM_RUN_XP.fullRounds ? PLUM_RUN_XP.full : PLUM_RUN_XP.late;
  const lineIndex = Math.floor(h2 * 4) % 4;
  return { ms, sec: ms / 1000, newBest, best: newBest ? ms : prevBest, xp, round: info.count + 1, lineIndex };
}

/** 완주 1회 기록 + 최고 기록 갱신 (원본 불변). out.sky = true 면 천상(24기둥) 기록(skyBest)을 갱신한다. */
export function recordPlumRun(state, hubId, gameMin, out) {
  const base = recordCourtyardUse(state, "plum", hubId, gameMin);
  const rec = base.plum[hubId];
  if (rec) {
    const field = out?.sky ? "skyBest" : "best";
    const prev = Math.floor(finite0(rec[field]));
    const ms = Math.floor(finite0(out?.ms));
    rec[field] = prev <= 0 || (ms > 0 && ms < prev) ? ms : prev;
  }
  return base;
}

// ---------- Kit 4-A(소림 파일럿): 실제 경공 등반 완주 기록 ----------
// 소림 매화장은 가짜 해시 완주 시간(PLUM_RUN_TIME)을 쓰지 않는다.
// 실제 게임 루프에서 잰 완주 시간(ms)이 그대로 최고 기록(S.courtyard.plum.shaolin.best)이 된다.
// 하루 4회 통찰 보상 상한은 그대로 두되, 상한 뒤에도 기록·최고 경신은 언제나 된다.
/**
 * 실제 등반 완주(ms) 처리 계획 (원본 불변).
 * · best/newBest: 실제 기록 그대로 — PLUM_RUN_TIME 해시 범위와 무관하다.
 * · reward: 오늘 완주 횟수(<4)이고 내공이 충분할 때만 통찰 보상(내공 10·10분 지불).
 *   상한을 채웠거나 내공이 모자라면 보상 없이 기록만 남긴다(계속 도전 가능).
 */
export function plumClimbFinishPlan(state, hubId, gameMin, energy, ms, opts = {}) {
  const sky = Number(opts?.tier) >= 8; // 24번 기둥 천상 현경 승종이면 천상 기록(skyBest)
  const safeMs = Math.max(1, Math.round(finite0(ms)));
  const info = dayCount(state, "plum", hubId, gameMin);
  const prevBest = sky ? plumSkyBest(state, hubId) : plumRunBest(state, hubId);
  const newBest = prevBest <= 0 || safeMs < prevBest;
  const best = newBest ? safeMs : prevBest;
  const xpBase = info.count < PLUM_RUN_XP.fullRounds ? PLUM_RUN_XP.full : PLUM_RUN_XP.late;
  const dailyLeft = info.count < PLUM_RUN_CAP;
  const hasEnergy = finite0(energy) >= PLUM_RUN_COST.energy;
  const reward = dailyLeft && hasEnergy;
  return {
    ms: safeMs, sec: safeMs / 1000, newBest, best, prevBest, sky,
    count: info.count, cap: info.cap, xp: reward ? xpBase : 0,
    cost: reward ? { ...PLUM_RUN_COST } : null, reward,
    reason: reward ? "" : (dailyLeft ? "energy" : "daily_cap"),
  };
}

/** 최고 기록만 갱신(횟수·날짜는 오늘 기준으로 정리). 원본 불변. sky=true 면 skyBest. */
export function recordPlumBest(state, hubId, ms, gameMin, sky = false) {
  const base = sanitizeCourtyardState(state);
  const day = courtyardDay(gameMin);
  const prev = base.plum[hubId];
  const field = sky ? "skyBest" : "best";
  const prevBest = prev ? Math.floor(finite0(prev[field])) : 0;
  const msv = Math.floor(finite0(ms));
  if (!(msv > 0)) return base;
  const count = prev && prev.day === day ? prev.count : 0;
  const rec = { day, count, best: prev ? Math.floor(finite0(prev.best)) : 0 };
  const prevSky = prev ? Math.floor(finite0(prev.skyBest)) : 0;
  if (prevSky > 0) rec.skyBest = prevSky;
  rec[field] = prevBest <= 0 || msv < prevBest ? msv : prevBest;
  base.plum[hubId] = rec;
  return base;
}

/** 실제 등반 완주 기록 반영 (원본 불변): 보상 있으면 완주 1회+최고, 없으면 최고만. */
export function recordPlumClimbFinish(state, hubId, gameMin, out) {
  const sky = !!out?.sky || Number(out?.tier) >= 8;
  if (out?.reward) return recordPlumRun(state, hubId, gameMin, { ms: out?.ms, sky });
  return recordPlumBest(state, hubId, out?.ms, gameMin, sky);
}

// ---------- Kit 4-B: 궁도 사격 ----------
export function archeryShotPlan(state, hubId, gameMin, energy) {
  const info = dayCount(state, "archery", hubId, gameMin);
  const cost = { ...ARCHERY_SHOT_COST };
  const best = Math.floor(finite0(state?.archery?.[hubId]?.best));
  const base = { ...info, cost, arrows: ARCHERY_ARROWS, best, ok: true, reason: "" };
  if (info.count >= ARCHERY_SHOT_CAP)
    return { ...base, ok: false, reason: `오늘 궁도 사격은 여기까지다 (${ARCHERY_SHOT_CAP}/${ARCHERY_SHOT_CAP}회) — 내일 다시` };
  if (!(energy >= cost.energy))
    return { ...base, ok: false, reason: `내공이 부족하다 (${cost.energy} 필요)` };
  return base;
}

/** 사격 결과: 화살 3대의 링(0~10)을 (거점·날짜·회차) 해시로 결정. 명중 수에 따라 은화 5~15냥·통찰 3~5. */
export function archeryShotOutcome(state, hubId, gameMin) {
  const day = courtyardDay(gameMin);
  const info = dayCount(state, "archery", hubId, gameMin);
  const key = `${hubId}|${day}|${info.count}`;
  const arrows = [];
  for (let i = 0; i < ARCHERY_ARROWS; i++) {
    const r = courtyardHash01(`archery|${key}|${i}`);
    const ring = Math.max(0, Math.min(ARCHERY_RING.max, ARCHERY_RING.max - Math.floor(Math.pow(r, 1.15) * 11)));
    arrows.push(ring);
  }
  const hits = arrows.filter((v) => v >= ARCHERY_RING.hitAt).length;
  const bulls = arrows.filter((v) => v === ARCHERY_RING.max).length;
  const score = arrows.reduce((a, b) => a + b, 0);
  const gold = ARCHERY_GOLD[Math.min(hits, ARCHERY_GOLD.length - 1)];
  const xp = 3 + Math.min(2, hits); // 3~5
  const prev = state?.archery?.[hubId];
  const prevBest = Math.floor(finite0(prev?.best));
  const prevDayBest = prev && prev.day === day ? Math.floor(finite0(prev.dayBest)) : 0;
  const newBest = prevBest <= 0 || score > prevBest;
  const newDayBest = prevDayBest <= 0 || score > prevDayBest;
  return { arrows, hits, bulls, score, gold, xp, newBest, newDayBest,
    best: newBest ? score : prevBest, dayBest: newDayBest ? score : prevDayBest, round: info.count + 1 };
}

/** 사격 1회 기록 + 최고 점수 갱신 (원본 불변). */
export function recordArcheryShot(state, hubId, gameMin, out) {
  const base = recordCourtyardUse(state, "archery", hubId, gameMin);
  const rec = base.archery[hubId];
  if (rec) {
    const prevBest = Math.floor(finite0(rec.best));
    const score = Math.floor(finite0(out?.score));
    rec.best = prevBest <= 0 || score > prevBest ? score : prevBest;
    rec.dayBest = Math.floor(finite0(out?.dayBest));
  }
  return base;
}

// ---------- Kit 5-A: 석비 참오(碑文 參悟) ----------
// 비문은 참오할 때마다 다음 편으로 진화한다 (소림·화산·무당·남궁세가·하북팽가·제갈세가·강호 기연).
export const STELE_PASSAGES = [
  { source: "소림 · 달마동", text: "…면벽 구년, 벽을 등진 자의 그림자가 돌에 스며 있다. 검을 쥐기 전에 어깨를 내리고, 어깨를 내리기 전에 숨을 바닥에 묻으라." },
  { source: "화산 · 자소궁", text: "…자소궁의 검은 하늘 높이 올라간다. 한 번 내리친 검을 거두지 않고 다시 뻗을 줄 아는 자가 진짜 화산 제자다." },
  { source: "무당 · 금정", text: "…물은 바위를 이기지 못하고 바위는 물에 깎인다. 태극의 둥근 마음으로 부드러움과 단단함을 한 몸에 안으라." },
  { source: "남궁세가 · 문장", text: "…청운검은 구름을 헤치듯 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다 — 남궁세가 가전검법 첫 자세." },
  { source: "하북팽가 · 표석", text: "…창 한 자루가 강북을 울렸다. 회전은 손목에서 나오고 회전의 끝은 허리에서 나온다 — 하북팽가 창결(槍訣)." },
  { source: "제갈세가 · 팔진석", text: "…여덟 문이 열리고 하나의 길이 남는다. 진법을 읽는 눈은 적의 발걸음을 먼저 읽는다 — 제갈세가 팔진의 결." },
  { source: "강호 기연 · 무명비", text: "…숭산 아래 강물에서 헤매던 늙은 어부가 검 한 자루를 주며 말했다. '이 검은 임자보다 오래 살았다.'" },
  { source: "소림 · 나한당", text: "…팔백 년 전 나한권을 세운 승려의 글. 주먹은 앞으로 나아가되 마음은 뒤로 물러서라." },
  { source: "강호 기연 · 협객의 낙서", text: "…이름을 남기지 않은 협객이 비석에 새긴 한 줄. '강호에 발을 들인 자, 처음 마음을 잊지 말라.'" },
];
export const STELE_CLUES = [
  "비석 옆면에 작은 도해가 있다 — 초식 하나의 첫 자세가 눈에 들어온다 (초식 단서).",
  "비문 사이로 바람이 스치자 손끝이 저절로 움직인다 — 검을 내리치는 각이 잡힌다 (초식 단서).",
  "돌에 남은 발자국 무늬가 경공의 보법과 겹쳐 보인다 — 발을 내딛는 법을 깨우쳤다 (기연 메모).",
  "비석 갈라진 틈에 낡은 쪽지가 끼어 있다 — 누군가 남긴 초식 풀이 구절이 보인다 (기연 메모).",
];
export const STELE_PASSAGE_SOURCES = STELE_PASSAGES.map((p) => p.source);

// ── 도시별 석비 참오 비문 (2026-12-29 배치 4: 낙양·개봉·소주) ──
// 소림·항주는 위 STELE_PASSAGES 9편을 그대로 쓰고, 낙양·개봉·소주는 그 도시의 땅이름·사찰·옛일을 담은 9편을 쓴다.
export const STELE_PASSAGES_BY_HUB = {
  luoyang: [
    { source: "낙양 · 용문석굴", text: "…이백 년 전 석공들이 벽을 깎아 부처를 새겼다. 손끝의 힘은 벽을 밀지 않고 돌의 결을 따라 흐른다." },
    { source: "낙양 · 백마사", text: "…서역에서 불경을 실은 흰 말이 낙수에 닿아 쉬었다. 마음이 고요하면 발이 먼저 멈춘다." },
    { source: "낙양 · 모란정", text: "…봄이면 모란꽃이 성 아래를 붉게 물들인다. 꽃을 피우는 것은 꺾는 손이 아니라 기다리는 가지다." },
    { source: "남궁세가 · 동도 별장", text: "…청운검의 첫 구절은 낙수 물가에서 쓰였다. 구름을 헤치는 검은 물결처럼 곧게 나간다." },
    { source: "하북팽가 · 낙양 표석", text: "…창끝이 낙수를 가르던 자리에 글을 새겼다. 회전은 손목이 아니라 허리에서 온다." },
    { source: "제갈세가 · 동도 석각", text: "…여덟 문이 열리는 성 아래에서 묘수를 적었다. 판을 읽는 눈은 사람의 걸음을 먼저 읽는다." },
    { source: "황보세가 · 모란원", text: "…모란 아래 바위를 치며 철권을 익혔다. 주먹은 꽃잎처럼 가볍게, 뿌리는 바위처럼 무겁게." },
    { source: "강호 기연 · 낙양 무명비", text: "…낙수 나루의 늙은 뱃사공이 남긴 한 줄. '물은 낮은 곳으로 가면서도 강을 이룬다.'" },
    { source: "강호 기연 · 동도 낙서", text: "…이름 없는 협객이 성벽에 새긴 글. '중원을 걷는 자, 제왕의 길에도 발자국을 남기지 말라.'" },
  ],
  kaifeng: [
    { source: "개봉 · 철탑", text: "…굽은 여덟 면의 유리벽이 구름을 비춘다. 마음이 한쪽으로 기울지 않으면 몸도 기울지 않는다." },
    { source: "개봉 · 대상국사", text: "…황제가 나라를 세운 자리에서 승려의 글을 새겼다. 큰 도는 사람을 다스리되 먼저 자기 마음을 다스린다." },
    { source: "개봉 · 포청천 사당", text: "…검은 얼굴의 판관이 법을 세웠다. 칼은 빠르게, 판단은 느리게 — 의심과 확신 사이에서 멈추라." },
    { source: "남궁세가 · 변량 별관", text: "…청운검은 구름을 헤치듯 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 변수 표석", text: "…황하와 변수가 만나는 곳에서 창을 꽂았다. 한 자루 창이 북쪽 강호를 울린 것은 그 회전이다." },
    { source: "제갈세가 · 변량 팔진비", text: "…여덟 문이 열리고 하나의 길이 남는다. 진법은 적을 가두는 것이 아니라 아군의 발을 재게 하는 것이다." },
    { source: "황보세가 · 변량 무관", text: "…대송 무관의 연습석에 글을 새겼다. 철권의 무게는 주먹이 아니라 발바닥에서 올라온다." },
    { source: "강호 기연 · 청명하 유람객", text: "…청명절 변수 다리 위의 낙서. '사람과 짐수레와 배가 오가는 세상을 한 그림에 담으려면, 먼저 걸음을 멈추라.'" },
    { source: "강호 기연 · 변량 무명비", text: "…변하의 밤 물길에 수표가 남긴 한 줄. '물이 불어나도 배는 제 길을 잃지 않는다.'" },
  ],
  suzhou: [
    { source: "소주 · 고소대", text: "…동오의 누각이 달을 받는다. 높은 곳에 오를수록 발을 조심하라는 글을 새겼다." },
    { source: "소주 · 한산사", text: "…한밤의 종소리가 배 위까지 닿았다. 마음이 잠기면 종소리도 멀리서 들린다." },
    { source: "소주 · 태호", text: "…큰 호수의 물은 바람 한 점에도 일렁인다. 흔들림을 이기는 것은 물이 아니라 물의 깊이다." },
    { source: "소주 · 오월 석교", text: "…다리 아래 배가 스치던 자리에 글을 새겼다. 부드러운 물살이 돌다리를 이백 년 깎아 냈다." },
    { source: "남궁세가 · 소주 별장", text: "…청운검의 자세는 물위를 걷는 발끝에서 시작한다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 강남 상단 창결", text: "…강남까지 내려온 북방 창법의 단편. 회전은 손목에서 나오고 회전의 끝은 허리에서 나온다." },
    { source: "제갈세가 · 수향 팔진도", text: "…물길을 여덟 갈래로 나눈 진법도. 길을 아는 자는 배를 젓지 않고도 도착한다." },
    { source: "강호 기연 · 산당가 낙서", text: "…산당가 뒷골목 담장에 남은 오래된 글. '동오의 사당에는 금은 재물이 쌓였어도 백성의 노래만 남았다.'" },
    { source: "강호 기연 · 수향 무명비", text: "…소주 나루터의 뱃사공이 새긴 한 줄. '물 위의 길은 보이지 않지만, 뱃사공은 언제나 돌아온다.'" },
  ],
  // ── 배치 5: 신도시 5곳 (양주·남경·무한·중경·제남) ──
  yangzhou: [
    { source: "양주 · 수서호", text: "…수서호 버들가지가 물 위로 늘어졌다. 바람이 불면 버들도 꺾이지 않고 물결에 몸을 맡긴다." },
    { source: "양주 · 이십사교", text: "…이십사교 달빛이 다리 위에 내려앉았다. 달은 밤마다 기울어도 제 길을 잃지 않는다." },
    { source: "양주 · 대명사", text: "…대명사의 새벽 종소리가 운하까지 닿았다. 마음이 고요하면 종소리 따라 발이 가벼워진다." },
    { source: "양주 · 염상회관", text: "…염상 배들이 대운하를 가득 채웠다. 소금은 물에 녹아도 강은 그 무게를 견딘다." },
    { source: "남궁세가 · 양주 별원", text: "…청운검 첫 구절은 양주 염창에서 쓰였다. 구름을 헤치는 검은 물결처럼 곧게 나간다." },
    { source: "하북팽가 · 운하 표석", text: "…대운하 뱃머리에 창끝을 꽂아 자리를 표했다. 회전은 손목이 아니라 허리에서 온다." },
    { source: "제갈세가 · 수서호 석각", text: "…여덟 문이 열리는 물길 위에서 묘수를 적었다. 판을 읽는 눈은 사람의 걸음을 먼저 읽는다." },
    { source: "황보세가 · 이십사교 연석", text: "…다리 아래 바위를 치며 철권을 익혔다. 주먹은 버들처럼 가볍게, 뿌리는 바위처럼 무겁게." },
    { source: "강호 기연 · 양주 무명비", text: "…수서호 나루의 늙은 뱃사공이 남긴 한 줄. '물은 낮은 곳으로 가면서도 큰 강을 이룬다.'" },
  ],
  nanjing: [
    { source: "남경 · 금릉 황성", text: "…육조고도 금릉의 황성이 안개 속에 솟았다. 높은 담일수록 문은 낮은 곳에 있다." },
    { source: "남경 · 진회하", text: "…진회하 밤배에 등불이 흔들린다. 물결이 흔들려도 뱃사공의 손은 곧다." },
    { source: "남경 · 보은사 유리탑", text: "…보은사 유리탑이 밤마다 천리를 비춘다. 빛은 스스로 타면서 남을 밝힌다." },
    { source: "남경 · 자금산", text: "…자금산 구름이 궁궐을 감췄다. 구름을 헤치는 자만 산 위의 길을 본다." },
    { source: "남궁세가 · 금릉 별관", text: "…청운검은 구름을 헤치듯 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 진회하 표석", text: "…진회하 나루에 창을 세웠다. 회전은 손목에서 나오고 그 끝은 허리에서 나온다." },
    { source: "제갈세가 · 금릉 팔진비", text: "…여덟 문이 열리고 하나의 길이 남는다. 진법은 적을 가두는 것이 아니라 아군의 발을 재게 한다." },
    { source: "황보세가 · 육조 무관", text: "…육조 옛 무관의 연습석에 철권의 글이 새겨졌다. 주먹의 무게는 발바닥에서 올라온다." },
    { source: "강호 기연 · 금릉 무명비", text: "…진회하 나루의 뱃사공이 남긴 한 줄. '육조의 배는 백 번을 가도 제 물길을 잊지 않는다.'" },
  ],
  wuhan: [
    { source: "무한 · 황학루", text: "…황학루에 올라 장강을 굽어본다. 강은 천 년을 흘러도 제 이름을 바꾸지 않는다." },
    { source: "무한 · 장강 나루", text: "…장강 물결이 한수와 만나 삼진회두를 이룬다. 두 물이 만나도 바다로 가는 길은 하나다." },
    { source: "무한 · 귀원사", text: "…귀원선사 옛터에 종소리가 남았다. 종은 치는 자를 기다리지만 소리는 스스로 울리지 않는다." },
    { source: "무한 · 무창 고성", text: "…무창 성벽에 남은 화살 자국은 방패보다 깊다. 막는 것보다 견디는 것이 오래 남는다." },
    { source: "남궁세가 · 무한 별원", text: "…청운검은 장강 물결처럼 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 한수 표석", text: "…한수 나루에 창을 꽂았다. 회전은 손목에서 나오고 회전의 끝은 허리에서 나온다." },
    { source: "제갈세가 · 황학루 석각", text: "…여덟 문이 열리는 강 위에서 묘수를 적었다. 판을 읽는 눈은 사람의 걸음을 먼저 읽는다." },
    { source: "황보세가 · 무창 연석", text: "…강가 바위를 치며 철권을 익혔다. 주먹은 강물처럼 부드럽게, 뿌리는 바위처럼 무겁게." },
    { source: "강호 기연 · 무한 무명비", text: "…장강 나루 뱃사공이 새긴 한 줄. '큰 강은 낮은 곳으로 흐르며 모든 물을 품는다.'" },
  ],
  chongqing: [
    { source: "중경 · 조천문", text: "…조천문 망루에 안개가 내려앉는다. 높은 곳에서 낮을 내려다볼 줄 알아야 길을 잃지 않는다." },
    { source: "중경 · 가릉강", text: "…가릉강 협곡 물살이 절벽을 깎는다. 물은 돌을 이기지 못하고 돌은 물에 깎인다." },
    { source: "중경 · 홍애동", text: "…홍애동 절벽에 등불이 줄지어 걸렸다. 어두운 골목에도 불 한 점이면 길이 보인다." },
    { source: "중경 · 파촉 산성", text: "…파촉 산성의 계단은 구름 위로 이어졌다. 한 계단 오를 때마다 숨을 고르는 자가 먼저 닿는다." },
    { source: "남궁세가 · 중경 별원", text: "…청운검은 안개를 가르듯 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 가릉강 표석", text: "…협곡 나루에 창을 세웠다. 회전은 손목에서 나오고 회전의 끝은 허리에서 나온다." },
    { source: "제갈세가 · 산성 팔진석", text: "…여덟 문이 열리고 하나의 길이 남는다. 안개 속에서도 진법을 읽는 눈은 적의 발걸음을 먼저 본다." },
    { source: "황보세가 · 파촉 연석", text: "…절벽 바위를 치며 철권을 익혔다. 주먹은 안개처럼 가볍게, 뿌리는 바위처럼 무겁게." },
    { source: "강호 기연 · 중경 무명비", text: "…가릉강 뱃사공이 새긴 한 줄. '협곡을 지나는 배는 급류를 거슬러 오르지 않는다.'" },
  ],
  jinan: [
    { source: "제남 · 표돌천", text: "…표돌천 물줄기가 바위를 뚫고 솟는다. 천하제일천은 소리를 내지 않고 흐른다." },
    { source: "제남 · 대명호", text: "…대명호 버들이 물 위로 늘어졌다. 바람이 불어도 버들은 뿌리를 버리지 않는다." },
    { source: "제남 · 천불산", text: "…천불산 바위벽에 새겨진 부처들이 동녘을 바라본다. 손을 모은 자세보다 마음을 모은 자세가 깊다." },
    { source: "제남 · 산동 무림회관", text: "…산동 호걸들의 연습석에는 창과 검의 자국이 겹겹이 남았다. 이기는 자보다 다시 일어나는 자가 강하다." },
    { source: "남궁세가 · 제남 별관", text: "…청운검은 표돌천 물줄기처럼 곧게 나간다. 검이 기울지 않으면 길도 기울지 않는다." },
    { source: "하북팽가 · 대명호 표석", text: "…산동과 하북을 잇는 나루에 창을 꽂았다. 회전은 손목에서 나오고 회전의 끝은 허리에서 나온다." },
    { source: "제갈세가 · 제남 팔진비", text: "…여덟 문이 열리고 하나의 길이 남는다. 진법은 적을 가두는 것이 아니라 아군의 발을 재게 한다." },
    { source: "황보세가 · 산동 연석", text: "…호수 바위를 치며 철권을 익혔다. 주먹은 물결처럼 가볍게, 뿌리는 바위처럼 무겁게." },
    { source: "강호 기연 · 제남 무명비", text: "…대명호 뱃사공이 새긴 한 줄. '샘은 깊은 곳에서 솟아야 마르지 않는다.'" },
  ],
};

export function stelePassagesFor(hubId) {
  return STELE_PASSAGES_BY_HUB[hubId] || STELE_PASSAGES;
}

export function steleComprehendPlan(state, hubId, gameMin, energy) {
  const info = dayCount(state, "stele", hubId, gameMin);
  const cost = { ...STELE_COMPREHEND_COST };
  const total = Math.floor(finite0(state?.stele?.[hubId]?.total));
  const base = { ...info, cost, xp: STELE_COMPREHEND_XP, total, nextTotal: total + 1, ok: true, reason: "" };
  if (info.count >= STELE_COMPREHEND_CAP)
    return { ...base, ok: false, reason: "오늘 석비 참오는 이미 했다 — 내일 다시 (하루 1회)" };
  if (!(energy >= cost.energy))
    return { ...base, ok: false, reason: `내공이 부족하다 (${cost.energy} 필요)` };
  return base;
}

/** 참오 결과: total 번째 비문 편(순환) · 통찰 +10 · 2회마다 기연 단서/메모(결정적). */
export function steleComprehendOutcome(state, hubId, gameMin) {
  const total = Math.floor(finite0(state?.stele?.[hubId]?.total));
  const nextTotal = total + 1;
  const passages = stelePassagesFor(hubId);
  const passageIndex = total % passages.length;
  const passage = passages[passageIndex];
  const clue = nextTotal % STELE_CLUE_EVERY === 0;
  const clueIndex = clue
    ? Math.floor(courtyardHash01(`stele-clue|${hubId}|${nextTotal}`) * STELE_CLUES.length) % STELE_CLUES.length
    : -1;
  return { passageIndex, passage, xp: STELE_COMPREHEND_XP, total: nextTotal, clue, clueIndex };
}

export function recordSteleComprehend(state, hubId, gameMin, out) {
  const base = recordCourtyardUse(state, "stele", hubId, gameMin);
  const rec = base.stele[hubId];
  if (rec) rec.clues = Math.floor(finite0(rec.clues)) + (out?.clue ? 1 : 0);
  return base;
}

// ---------- Kit 5-B: 향 피우고 기원(祈願) + 당일 기원 버프 ----------
export function prayCost(style, kind) {
  const c = PRAY_COST[style] || PRAY_COST.jiangnan;
  return kind === "fortune" ? c.fortune : c.peace;
}

/** 지금 유효한 당일 기원 버프 (날이 바뀌면 사라진다). 없으면 null. */
export function activeBlessing(state, gameMin) {
  const b = state?.blessing;
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  if (!BLESSING_KINDS.includes(b.kind)) return null;
  if (Math.floor(finite0(b.day)) !== courtyardDay(gameMin)) return null;
  const def = BLESSINGS[b.kind];
  return { day: Math.floor(finite0(b.day)), kind: b.kind, hub: typeof b.hub === "string" ? b.hub : "",
    name: def.name, desc: def.desc, hp: def.hp, energy: def.energy, insight: def.insight };
}

/** 당일 기원 버프의 효과 — 없으면 0. */
export function blessingEffect(state, gameMin) {
  const b = activeBlessing(state, gameMin);
  return b ? { hp: b.hp, energy: b.energy, insight: b.insight } : { hp: 0, energy: 0, insight: 0 };
}

export function prayPlan(state, hubId, style, gameMin, gold, kind = "peace") {
  const k = kind === "fortune" ? "fortune" : "peace";
  const info = dayCount(state, "pray", hubId, gameMin);
  const cost = prayCost(style, k);
  const base = { ...info, kind: k, blessing: BLESSINGS[k], cost: { gold: cost }, ok: true, reason: "" };
  if (info.count >= PRAY_CAP)
    return { ...base, ok: false, reason: "오늘은 이미 향을 피웠다 — 내일 다시 (하루 1회)" };
  if (!(finite0(gold) >= cost))
    return { ...base, ok: false, reason: `은화가 부족하다 (${cost}냥 필요)` };
  return base;
}

/** 기원 기록 + 당일 버프 적용(새 상태). 날짜·종류·거점만 저장한다. */
export function recordPray(state, hubId, style, gameMin, kind = "peace") {
  const k = kind === "fortune" ? "fortune" : "peace";
  const base = recordCourtyardUse(state, "pray", hubId, gameMin);
  base.blessing = { day: courtyardDay(gameMin), kind: k, hub: hubId };
  return base;
}

// ---------- 소문 (거점 안내 + 바깥 강호: 하북팽가·남궁세가·제갈세가·황보세가·하오문) ----------
export function courtyardRumorTier(state, hubId) {
  const t = goTotal(state, hubId);
  return t >= 6 ? 2 : t >= 2 ? 1 : 0;
}

export const COURTYARD_RUMORS = {
  shaolin: {
    shaolin_teapav_master: [
      "숭산 차는 계곡물로 우려야 제맛이오. …강호에서는 하북팽가의 창법이 강북을 울린다 하고, 남궁세가의 가전검법은 대대로 이어졌다지요.",
      "차를 두 번 비우니 귀가 트이는군요. 제갈세가는 진법으로 웅거하고 황보세가는 고수를 기른다오. …하오문이라는 곳은 소문을 사고파는 자들이지요.",
      "여기까지 오셨으면 소문도 익었군요. 하북팽가·남궁세가·제갈세가·황보세가—이 네 성가가 북쪽 강호를 갈라 나눴고, 하오문 소식통은 남쪽까지 손을 뻗쳤다오.",
    ],
    shaolin_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …하북팽가는 창 한 자루로 강북을 평정했다 하더군.",
      "묘수는 한 수 뒤를 보는 법이라오. 남궁세가의 검과 제갈세가의 진법, 황보세가의 철권도 다 그런 셈이지.",
      "이 판은 세 수 뒤를 내다본 것이오. 강호도 같소. 다섯 성가의 뜻이 부딪히는 자리에 하오문의 소문꾼이 끼어 있지.",
    ],
    shaolin_herbgarden_monk: [
      "약사전 곁 본초원이오. 백출·황기는 숭산 자락에서도 자라지요. …하북팽가의 창상약은 뼈를 잘 붙인다 하오.",
      "약도 때를 아는 법. 계절이 지난 약은 독이 되지요. …남궁세가와 제갈세가가 약재를 크게 들였다는 소문이 북에서 났더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두어 스스로 약을 짓는다 하고, 하오문 소식에는 그 값이 배나 다르다더군요.",
    ],
    shaolin_market_pilgrim: [
      "공양 만두 냄새가 좋지요? …참배 오는 길에 들었는데, 하북팽가의 표행이 숭산 아래에 와 있더군요.",
      "소문 듣자니 남궁세가 사람이 이 길을 지났다지요. 황보세가 무관도 산문 밖에서 풀을 팔더군요.",
      "제갈세가의 셈법이라니. 산문 입구 시세가 하오문 소식통 입에서 먼저 돌았소.",
    ],
    shaolin_market_bun: [
      "갓 쪄 낸 공양 만두요! …참배 온 이들이 하북팽가 표행 이야기를 하더군요.",
      "만두가 절로 팔리는 날이오. 남궁세가·제갈세가 사람들도 이 길을 지났다지요.",
      "황보세가 무관도 산문 앞에서 만두를 사 갔소. 하오문 소식통 말로는 큰 장이 선다더군요.",
    ],
    shaolin_market_incense: [
      "향 한 줄로 마음을 밝히시오. …강호엔 하북팽가의 창이 밝다지요.",
      "염주를 돌리면 마음이 가라앉소. 남궁세가와 황보세가 이야기가 향 연기처럼 번지더군요.",
      "제갈세가의 진법도 하오문 소문 앞에선 향 연기 같소. 다섯 성가가 숭산 아래를 노린다는 말도 있지요.",
    ],
    shaolin_market_sandals: [
      "짚신 곱게 삼았소. …하북팽가 표행꾼들이 이 짚신을 찾더군요.",
      "길을 걷는 이가 늘었소. 남궁세가 젊은이도 한 켤레 사 갔지요.",
      "제갈세가·황보세가 행차가 올 때면 짚신이 동이 난다고 하오. 하오문 소식이 아니면 몰랐을 일이지요.",
    ],
    shaolin_market_talisman: [
      "부적 한 장이면 재액을 막지요. …하북팽가 창날을 막는 부적은 없다지만요.",
      "잔편 속에도 기연이 숨기 마련. 남궁세가·제갈세가 집안에서도 이런 잔편을 찾는다더군요.",
      "황보세가가 보낸 수하가 내 잔편을 다 훑고 갔소. 하오문 소식통도 같은 걸 찾고 있더군요.",
    ],
    shaolin_market_pilgrim2: [
      "공양 만두 냄새에 발이 절로 멈추오. …하북팽가 표행꾼들도 여기서 쉬어 갔지요.",
      "산문 앞 장터에 남궁세가와 제갈세가 사람이 번갈아 들렀소.",
      "황보세가 무관이 산문 앞에서 무엇을 찾는지 아시오? 하오문 소식통이 따라붙어 있었소.",
    ],
    // ── 2차: 소림 매화장·석비림 ──
    shaolin_plum_master: [
      "매화장 기둥은 낮아 보여도 도약이 없으면 발이 닿지 않소. 강호에선 하북팽가의 창법도 길에서처럼 발을 먼저 익히지요.",
      "기둥 사이를 뛰어 건너는 보법… 남궁세가의 청운검보와도 통한다오. 구름 위를 걷는 발놀림이라더군요.",
      "오늘 완주는 몇 초였소? 제갈세가가 진법을 짤 때도 발을 먼저 본다고 하오. 황보세가의 철권수련도 그러했고, 하오문은 그 기록을 사 가더군요.",
    ],
    shaolin_plum_disciple: [
      "사부님이 제 시간을 매일 적어 두시오. 하북팽가 표행이 숭산 아래에서 활시위를 시험하더군요.",
      "도약은 발끝이 아니라 허리로 하는 거라 하셨소. 남궁세가의 검보도 같은 결이라 하더군요.",
      "언젠가 사부님 기록을 넘고 싶소. 제갈세가·황보세가의 고수들도 매일처럼 발을 씻는다 하고, 하오문에선 내 기록으로 내기를 건다지요.",
    ],
    shaolin_plum_archer: [
      "과녁은 세 개, 화살은 세 대요. 들으셨소? 하북팽가 창법 고수들이 이 길을 지났다고요.",
      "정중앙을 맞히면 손끝이 찌릿하오. 남궁세가의 신궁이 소림에 와 있었다는 말도 있지요.",
      "바람을 읽으면 빗나가는 화살도 돌아오더군요. 제갈세가의 팔진도 바람을 읽는다 하고, 황보세가·하오문 소식통도 활 이야기를 좋아하오.",
    ],
    shaolin_stele_keeper: [
      "석비 한 기마다 누군가의 길이 새겨져 있소. 하북팽가의 창결도 어느 비에 적혀 있지요.",
      "비문을 읽으면 마음이 고요해지오. 화산의 검, 무당의 태극, 남궁세가의 청운검… 다 같은 산 아래 이야기요.",
      "이 비림의 주석비에는 이름 없는 협객의 기연도 적혀 있소. 제갈세가의 팔진과 황보세가의 철권, 그리고 하오문이 감춘 소문까지 — 돌은 다 기억하지요.",
    ],
    shaolin_stele_pilgrim: [
      "향을 한 줄 올리고 가는데, 비문이 사람 마음을 읽는 것 같더군요. 하북팽가 원정길에 나선 분들이 여기서 기원했다지요.",
      "석비를 만지면 손끝이 시리오. 남궁세가의 젊은 검객도 여기서 오래 서 있었다 하더군요.",
      "돌밑에 누워 있던 말들이 꿈에 나왔소. 화산·무당·제갈세가·황보세가가 다 이 비 앞에서 머리를 숙였다고 하니, 하오문 소식통도 한 번은 와 봐야 할 테지요.",
    ],
  },
  hangzhou: {
    hz_teapav_master: [
      "서호의 물빛 같은 차 한 잔이오. …강호 남쪽엔 하오문 소식통이 많아 하북팽가 이야기까지 귀에 들어오지요.",
      "차 상에는 남궁세가의 검 이야기와 제갈세가의 진법 이야기가 오가오. 황보세가의 고수는 좀처럼 얼굴을 안 비치고요.",
      "이 물빛을 여러 번 보셨군요. 하북팽가·남궁세가·제갈세가·황보세가, 그리고 소문을 사고파는 하오문—이 다섯이 강호의 저울이라오.",
    ],
    hz_teapav_gomaster: [
      "바둑은 한 수씩 두는 법이오. …하북팽가의 창은 한 자루로 강북을 울렸고, 남궁세가의 검은 대대로 이어졌지요.",
      "판을 읽는 눈이 생겼군요. 제갈세가는 돌을 진법처럼 놓고, 황보세가는 철권으로 판을 뒤엎지요.",
      "이제야 판이 보이나요? 강호도 이 수의 흐름과 같소. 다섯 성가의 수읽기에 하오문이 소문을 얹는 것이지요.",
    ],
    hz_herbgarden_keeper: [
      "인화약방 곁 약재 마당이오. 여기 약초는 서호 안개를 먹고 자라지요. …하북팽가의 창상약은 빼어나다 하오.",
      "장마엔 습기를 빼야 약이 살지요. 제갈세가·황보세가 같은 큰 집은 약재를 단단히 틀어쥔다더군요.",
      "남궁세가에서도 약사를 보냈다는 소문이오. 하북팽가의 창법은 약으로 버틴다 하니 약이 곧 무공이지요.",
    ],
    hz_market_caller: [
      "어서 오시오, 오늘 만두가 딱 나왔소! …하오문 소식통이 저 골목을 오간다오, 하북팽가 상단 이야기 들었소?",
      "손님, 소문 한 보따리 사 가시오. 남궁세가가 비단을 들여와 이 길 상회가 난리요.",
      "제갈세가 셈법이 이 거리 시세를 쥐고, 황보세가 무관이 물건을 밀어낸다오. 하오문 소식으로도 확인하시오.",
    ],
    hz_market_kid: [
      "아저씨, 만두 세 개 사줘요! …저기 커다란 분이 하북팽가 사람이라던데?",
      "제가 들었어요, 남궁세가랑 하오문이 소문을 사고판대요!",
      "커다란 분이 말했어요 — 황보세가랑 제갈세가가 내일도 온다고!",
    ],
    hz_market_cloth: [
      "비단 한 필에 이만큼? …하북팽가 상단이 들여온 천이라 값이 오르락내리락 하오.",
      "남궁세가 사람이 비단을 사 갔다오. 제갈세가 셈법이 시세를 뒤집었더군요.",
      "황보세가가 비단을 전부 쓸어갔다는 소문이 하오문에서 먼저 났소.",
    ],
    hz_market_bun: [
      "뜨끈한 만두요! …하북팽가 상단이 와서 만두를 사 갔지요.",
      "남궁세가 비단 상인도 한 접시 먹고 갔소. 장사는 소문을 타고 도는 법이지요.",
      "제갈세가·황보세가에서 사람을 보냈다니 이 거리에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    hz_market_curio: [
      "골동품에 깨진 잔편… 하북팽가 창날 조각일지도 모르지요.",
      "남궁세가·제갈세가 수집가들이 내 상자를 찾아오오. 오늘은 무엇이 나올지 두고 보시지요.",
      "황보세가의 무관도 이 상자를 열어 봤지요. 하오문 소식통은 내 상자 속 사연을 더 잘 안다오.",
    ],
    hz_market_herbal: [
      "산에서 캔 약초요. …하북팽가 창상약에 드는 약재도 이 거리에서 나갔소.",
      "제갈세가 약사가 와서 황기·백출을 실어 갔다오. 값이 오를 조짐이지요.",
      "남궁세가·황보세가도 약을 찾네요. 하오문 소식통 말로는 다섯 성가가 다 이 약초를 노린다오.",
    ],
    hz_market_fruit: [
      "오늘 딴 과일이오! …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "남궁세가 사람이 과일을 산 값이 시세를 흔들었소. 제갈세가 셈법도 부럽지 않더군요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 거리 시세를 적어 간다오.",
    ],
    hz_market_tea: [
      "서호 찻잎이라오. …하북팽가 사람도 이 차를 사 갔지요.",
      "남궁세가·황보세가 집에서 찻잎 상자를 주문했오. 하오문 소식으로 값이 올랐다오.",
      "제갈세가 셈법으로 찻잎 값이 오르내리오. 다섯 성가가 다 이 거리 차를 마신다지요.",
    ],
    hz_market_walker: [
      "오늘 장터는 사람이 많네요. …하북팽가 표행이 들어왔다고 해요.",
      "남궁세가 젊은이가 저 다관에 앉아 바둑을 둔대요. 제갈세가 사람도 왔고요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요? 하오문 소식통이 붙어 다니더군요.",
    ],
    // ── 2차: 항주 궁도·매화장·서호 기원사 ──
    hz_plum_master: [
      "항주 궁도 사대는 누구나 도전할 수 있소. 과녁 셋, 화살 셋 — 오늘 점수를 적어 두지요. 하북팽가의 창법 고수도 이 근처를 지났다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가의 신궁들이 이 사대를 가끔 찾아온답니다.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가의 진법사도, 황보세가의 권사도, 하오문의 소식통도 이 사대의 기록을 적어 간다오.",
    ],
    hz_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 어제 하북팽가 표행꾼이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 남궁세가의 검보도 그렇게 시작한대요.",
      "제 목표는 사부님 기록 경신이오. 제갈세가 셈법이 이 사대 승부에 돈을 걸고, 하오문 소식통이 결과를 팔아 넘긴다지요. 황보세가 무관도 구경 왔고요.",
    ],
    hz_plum_idler: [
      "저는 구경만 하는 편이오. 사대에서 화살 날아가는 걸 보면 속이 시원하지요. 하북팽가 사람들이 구경을 많이 온다오.",
      "오늘 누가 정중앙을 맞혔는지 아시오? 남궁세가 젊은이가 한 번 쏘고 갔다더군요.",
      "강호의 온갖 이야기가 여기서 다 돌아요. 제갈세가·황보세가 고수들도 지나가고, 하오문 소식통은 기둥 옆에서 수군거리지요.",
    ],
    hz_stele_keeper: [
      "서호 기원사는 소원을 적어 거는 곳이오. 하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가의 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가의 팔진과 황보세가의 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    hz_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하북팽가 표행의 무사들이 무사 귀환을 빌었다고 하더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 남궁세가에서 온 학사도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 그런데 여기 앉은 늙은이가 제 갈 길을 알아본다오 — 제갈세가도, 황보세가도, 하오문 소식통도 다 이 절 앞을 지나갔지요.",
    ],
  },
  // ── 배치 4: 낙양 · 개봉 · 소주 (2026-12-29) ──
  luoyang: {
    ly_herbgarden_keeper: [
      "낙양 본초원이오. 백출과 모란 뿌리를 캐어 달이지요. …하북팽가의 창상약도 이 낙수 자락에서 배웠다더군요.",
      "모란은 뿌리까지 약이 되지요. …남궁세가와 제갈세가가 낙양 약재를 크게 들였다는 소문이 동도에 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 본초원의 값을 배나 부른다더군요.",
    ],
    ly_teapav_master: [
      "모란 다관에 오신 걸 환영하오. 낙수 물로 우린 차 한 잔이 좋지요. …하북팽가의 표행이 동도에 들어왔다는 말이 있소.",
      "차를 두 번째 비우니 귀가 트이는군요. …남궁세가의 검객과 제갈세가의 진법사가 이 다관 자리를 다투지요.",
      "여기까지 오셨으면 소문도 익었군요. 황보세가의 무관과 하오문 소식통까지 다섯 성가가 동도를 오간다오.",
    ],
    ly_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …하북팽가는 창 한 자루로 강북을 평정했다 하더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 남궁세가의 검과 제갈세가의 진법도 다 그런 셈이지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가의 철권과 하오문의 소문도 판 위의 수읽기와 같소.",
    ],
    ly_market_bun: [
      "갓 쪄 낸 동도 만두요! …참배 오는 길에 하북팽가 표행꾼들이 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가와 제갈세가 사람들도 이 저잣거리를 지났다지요.",
      "황보세가 무관도 만두를 사 갔소. 하오문 소식통 말로는 큰 장이 선다더군요.",
    ],
    ly_market_curio: [
      "골동품에 깨진 잔편… 낙양 옛 돌조각일지도 모르지요. 하북팽가 창날 조각도 있어요.",
      "남궁세가·제갈세가 수집가들이 내 상자를 찾아오오. 오늘은 무엇이 나올지 두고 보시지요.",
      "황보세가의 무관도 이 상자를 열어 봤지요. 하오문 소식통은 내 상자 속 사연을 더 잘 안다오.",
    ],
    ly_market_gossip: [
      "올해 모란은 유난히 붉습니다. …하북팽가 원정길 나선 이들이 모란 한 가지를 꽂아 갔지요.",
      "남궁세가의 부인도 모란을 사 갔다는 소문이오. 제갈세가 셈법이 꽃값까지 흔든다니 놀랍지요.",
      "황보세가 사람도 모란을 찾는다오. 하오문 소식통 말로는 동도모란 품평이 곧 열린다더군요.",
    ],
    ly_market_fruit: [
      "오늘 딴 복숭아요! 모란원 냇가에서 자란 것이라 달지요. …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "남궁세가 사람이 복숭아를 산 값이 시세를 흔들었소. 제갈세가 셈법도 부럽지 않더군요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 동도 시세를 적어 간다오.",
    ],
    ly_market_walker: [
      "동도 저잣거리는 늘 사람이 많네요. …하북팽가 표행이 들어왔다 해요.",
      "남궁세가 젊은이가 모란 다관에 앉아 바둑을 둔대요. 제갈세가 사람도 왔고요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요? 하오문 소식통이 붙어 다니더군요.",
    ],
    ly_plum_master: [
      "낙수 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가의 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    ly_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 하북팽가 표행꾼이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 남궁세가 검보도 그렇게 시작한대요.",
      "제 목표는 사부님 기록 경신이오. 제갈세가가 이 사대 승부에 돈을 걸고 하오문이 결과를 판다지요. 황보세가 무관도 구경 왔고요.",
    ],
    ly_stele_keeper: [
      "백마 기원사는 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가의 팔진과 황보세가의 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    ly_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하북팽가 표행의 무사들이 무사 귀환을 빌었다고 하더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 남궁세가에서 온 학사도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 그런데 여기 앉은 늙은이가 제 갈 길을 알아본다오 — 제갈세가도, 황보세가도, 하오문 소식통도 다 이 절 앞을 지나갔지요.",
    ],
  },
  kaifeng: {
    kf_herbgarden_keeper: [
      "개봉 약재원이오. 변하 자락의 약초는 기름지지요. …하북팽가 창상약도 이 약재원의 약초를 썼다더군요.",
      "장마 뒤엔 습기를 빼야 약이 살지요. …남궁세가와 제갈세가가 약재를 크게 들였다는 소문이 변량에 났더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 약재원의 값을 배나 부른다더군요.",
    ],
    kf_teapav_master: [
      "청명 다루에 오신 걸 환영하오. 변하 물로 우린 차 한 잔이 좋지요. …하북팽가 표행이 번루에 들어왔소.",
      "차를 두 번째 비우니 귀가 트이는군요. …남궁세가의 검객과 제갈세가의 진법사가 이 다루 자리를 다투지요.",
      "여기까지 오셨으면 소문도 익었군요. 황보세가의 무관과 하오문 소식통까지 다섯 성가가 번루를 오간다오.",
    ],
    kf_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …하북팽가는 창 한 자루로 강북을 평정했다 하더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 남궁세가의 검과 제갈세가의 진법도 다 그런 셈이지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가의 철권과 하오문의 소문도 판 위의 수읽기와 같소.",
    ],
    kf_market_bun: [
      "갓 쪄 낸 변량 만두요! …하북팽가 상단이 와서 만두를 사 갔지요.",
      "남궁세가 사람도 한 접시 먹고 갔소. 장사는 소문을 타고 도는 법이지요.",
      "제갈세가·황보세가에서 사람을 보냈다니 이 번루에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    kf_market_curio: [
      "골동품에 깨진 잔편… 철탑 옛 기와 조각일지도 모르지요. 하북팽가 창날 조각도 있어요.",
      "남궁세가·제갈세가 수집가들이 내 상자를 찾아오오. 오늘은 무엇이 나올지 두고 보시지요.",
      "황보세가의 무관도 이 상자를 열어 봤지요. 하오문 소식통은 내 상자 속 사연을 더 잘 안다오.",
    ],
    kf_market_gossip: [
      "변수 비단 한 필에 이만큼? …하북팽가 상단이 들여온 천이라 값이 오르락내리락 하오.",
      "남궁세가 사람이 비단을 사 갔다오. 제갈세가 셈법이 시세를 뒤집었더군요.",
      "황보세가가 비단을 전부 쓸어갔다는 소문이 하오문에서 먼저 났소.",
    ],
    kf_market_fruit: [
      "청명절에 먹는 과일이오. 변하 냇가에서 실어 왔지요. …하북팽가 표행꾼이 한 바구니 다 사 갔소.",
      "남궁세가 사람이 과일을 산 값이 시세를 흔들었소. 제갈세가 셈법도 부럽지 않더군요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 번루 시세를 적어 간다오.",
    ],
    kf_market_walker: [
      "번루 저잣거리는 사람이 많네요. …하북팽가 표행이 들어왔다고 해요.",
      "남궁세가 젊은이가 저 청명 다루에 앉아 바둑을 둔대요. 제갈세가 사람도 왔고요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요? 하오문 소식통이 붙어 다니더군요.",
    ],
    kf_plum_master: [
      "대송 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가의 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    kf_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 하북팽가 표행꾼이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 남궁세가 검보도 그렇게 시작한대요.",
      "제 목표는 사부님 기록 경신이오. 제갈세가가 이 사대 승부에 돈을 걸고 하오문이 결과를 판다지요. 황보세가 무관도 구경 왔고요.",
    ],
    kf_stele_keeper: [
      "변량 석비림은 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가의 팔진과 황보세가의 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    kf_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하북팽가 표행의 무사들이 무사 귀환을 빌었다고 하더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 남궁세가에서 온 학사도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 그런데 여기 앉은 늙은이가 제 갈 길을 알아본다오 — 제갈세가도, 황보세가도, 하오문 소식통도 다 이 석비림 앞을 지나갔지요.",
    ],
  },
  suzhou: {
    sz_herbgarden_keeper: [
      "소주 본초원이오. 태호 자락의 약초는 물기를 먹고 자라지요. …하북팽가의 창상약도 이 약초를 썼다더군요.",
      "장마엔 습기를 빼야 약이 살지요. …남궁세가와 제갈세가가 수향 약재를 크게 들였다는 소문이 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 본초원의 값을 배나 부른다더군요.",
    ],
    sz_teapav_master: [
      "고소 노천 다관에 오신 걸 환영하오. 한산의 안개를 담은 차 한 잔이오. …하북팽가 표행이 소주에 들어왔소.",
      "차를 두 번째 비우니 귀가 트이는군요. …남궁세가의 검객과 제갈세가의 진법사가 이 다관 자리를 다투지요.",
      "여기까지 오셨으면 소문도 익었군요. 황보세가의 무관과 하오문 소식통까지 다섯 성가가 소주를 오간다오.",
    ],
    sz_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …하북팽가는 창 한 자루로 강북을 평정했다 하더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 남궁세가의 검과 제갈세가의 진법도 다 그런 셈이지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가의 철권과 하오문의 소문도 판 위의 수읽기와 같소.",
    ],
    sz_market_bun: [
      "갓 쪄 낸 산당 만두요! …하북팽가 상단이 와서 만두를 사 갔지요.",
      "남궁세가 사람도 한 접시 먹고 갔소. 장사는 소문을 타고 도는 법이지요.",
      "제갈세가·황보세가에서 사람을 보냈다니 이 시전에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    sz_market_curio: [
      "골동품에 깨진 잔편… 오월 옛 기와 조각일지도 모르지요. 하북팽가 창날 조각도 있어요.",
      "남궁세가·제갈세가 수집가들이 내 상자를 찾아오오. 오늘은 무엇이 나올지 두고 보시지요.",
      "황보세가의 무관도 이 상자를 열어 봤지요. 하오문 소식통은 내 상자 속 사연을 더 잘 안다오.",
    ],
    sz_market_gossip: [
      "수향 비단 한 필에 이만큼? …하북팽가 상단이 들여온 천이라 값이 오르락내리락 하오.",
      "남궁세가 사람이 비단을 사 갔다오. 제갈세가 셈법이 시세를 뒤집었더군요.",
      "황보세가가 비단을 전부 쓸어갔다는 소문이 하오문에서 먼저 났소.",
    ],
    sz_market_fruit: [
      "태호에서 실어 온 과일이오. 물기가 많고 달지요. …하북팽가 상단이 한 바구니 다 사 갔지요.",
      "남궁세가 사람이 과일을 산 값이 시세를 흔들었소. 제갈세가 셈법도 부럽지 않더군요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 시전 시세를 적어 간다오.",
    ],
    sz_market_walker: [
      "산당 시전은 사람이 많네요. …하북팽가 표행이 들어왔다고 해요.",
      "남궁세가 젊은이가 저 고소 노천 다관에 앉아 바둑을 둔대요. 제갈세가 사람도 왔고요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요? 하오문 소식통이 붙어 다니더군요.",
    ],
    sz_plum_master: [
      "소주 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가의 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    sz_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 하북팽가 표행꾼이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 남궁세가 검보도 그렇게 시작한대요.",
      "제 목표는 사부님 기록 경신이오. 제갈세가가 이 사대 승부에 돈을 걸고 하오문이 결과를 판다지요. 황보세가 무관도 구경 왔고요.",
    ],
    sz_stele_keeper: [
      "한산 기원사는 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가의 팔진과 황보세가의 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    sz_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하북팽가 표행의 무사들이 무사 귀환을 빌었다고 하더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 남궁세가에서 온 학사도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 그런데 여기 앉은 늙은이가 제 갈 길을 알아본다오 — 제갈세가도, 황보세가도, 하오문 소식통도 다 한산사 앞을 지나갔지요.",
    ],
  },
  // ── 배치 5: 신도시 5곳 (양주·남경·무한·중경·제남) ──
  yangzhou: {
    yz_herbgarden_keeper: [
      "양주 본초원이오. 수서호 버들 그늘 약초로 금창약을 달이지요. …하북팽가의 창상약도 이 버들약을 썼다더군요.",
      "장마엔 습기를 빼야 약이 살지요. …남궁세가와 염상들이 수서호 약재를 크게 들였다는 소문이 양주에 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 제갈세가의 약사도 황보세가의 무관도 이 본초원을 찾았고, 하오문 소식통은 값을 배나 부른다더군요.",
    ],
    yz_teapav_master: [
      "수서호 다관에 오신 걸 환영하오. 물빛 같은 차 한 잔이 좋지요. …하오문 소식통이 이십사교를 오간다오.",
      "차를 두 번째 비우니 귀가 트이는군요. …하북팽가의 표행이 양주 염창에 들어왔다는 말이 있소.",
      "여기까지 오셨으면 소문도 익었군요. 남궁세가의 검객과 제갈세가의 진법사가 이 다관 자리를 다투고, 하북팽가 표행은 염상을 등에 업었다오.",
    ],
    yz_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …남궁세가의 청운검은 구름을 헤치듯 곧다 하더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 제갈세가의 팔진도도 이 판처럼 수를 읽지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가의 철권과 하오문의 소문도 판 위의 수읽기와 같소.",
    ],
    yz_market_bun: [
      "갓 쪄 낸 양주 만두요! …수서호로 가는 하북팽가 표행꾼들이 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가 사람들도 이 염상 저잣거리를 지났다지요.",
      "제갈세가와 황보세가에서 사람을 보냈다니 이 저잣거리에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    yz_market_curio: [
      "골동품에 깨진 잔편… 수서호 옛 기와일지도 모르지요. 제갈세가 수집가들이 이런 조각을 찾는다오.",
      "황보세가의 무관도 이 상자를 열어 봤지요. 무엇이 나올지는 하늘만 아오.",
      "하오문 소식통은 내 상자 속 사연을 더 잘 알고, 하북팽가 창날 조각은 값이 두 배라오.",
    ],
    yz_market_gossip: [
      "수서호 비단 한 필에 이만큼? …황보세가에서도 비단을 보낸다더군요.",
      "하오문 소식통이 염상 시세를 앞서 나른다오. 이십사교 배가 들고 나는 짐마다 값이 달라지지요.",
      "남궁세가가 비단을 쓸어갔고, 하북팽가 상단이 그 뒤를 쫓는다는 소문이 양주에 돌더군요.",
    ],
    yz_market_fruit: [
      "오늘 딴 복숭아요! 수서호 냇가에서 자란 것이라 달지요. …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "제갈세가 셈법이 과일값까지 흔든다니 놀랍지요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 저잣거리 시세를 적어 간다오.",
    ],
    yz_market_walker: [
      "염상 저잣거리는 늘 사람이 많네요. …남궁세가 젊은이가 수서호 다관에 앉아 바둑을 둔대요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요?",
      "제갈세가 사람도, 하오문 소식통도 이십사교 다리 위에서 수군거리더군요.",
    ],
    yz_plum_master: [
      "양주 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가의 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    yz_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 제갈세가 사람들이 이 매화장을 구경 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 하오문 소식통은 내 기록을 팔아 넘긴다지요.",
      "제 목표는 사부님 기록 경신이오. 황보세가 무관도 구경 왔고 남궁세가 검객도 한 번 쏘고 갔지요.",
    ],
    yz_stele_keeper: [
      "대명 기원사는 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가의 팔진과 황보세가의 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    yz_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하오문 소식통이 이십사교 다리에서 소문을 팔더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 황보세가에서 온 무관도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 남궁세가와 하북팽가 사람들도 다 이 대명사 앞을 지나갔지요.",
    ],
  },
  nanjing: {
    nj_herbgarden_keeper: [
      "금릉 약재원이오. 자금산 자락 약초로 금창약을 달이지요. …하북팽가의 창상약도 이 흙을 썼다더군요.",
      "장마엔 습기를 빼야 약이 살지요. …남궁세가와 제갈세가가 금릉 약재를 크게 들였다는 소문이 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 약재원 값을 배나 부른다더군요.",
    ],
    nj_teapav_master: [
      "진회 다루에 오신 걸 환영하오. 진회하 물빛을 담은 차 한 잔이오. …하오문 소식통이 진회하 뱃길을 오간다오.",
      "차를 두 번째 비우니 귀가 트이는군요. …하북팽가 표행이 부자묘 시전에 들어왔다는 말이 있소.",
      "여기까지 오셨으면 소문도 익었군요. 남궁세가 검객과 제갈세가 진법사가 이 다루 자리를 다투고, 황보세가 무관도 진회하를 건넜다오.",
    ],
    nj_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …남궁세가 청운검은 육조의 오랜 이름이라더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 제갈세가 팔진도도 이 판처럼 수를 읽지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가 철권과 하오문 소문도 판 위 수읽기와 같소.",
    ],
    nj_market_bun: [
      "갓 쪄 낸 금릉 만두요! …하북팽가 표행꾼들이 부자묘 앞에서 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가 사람들도 이 시전을 지났다지요.",
      "제갈세가와 황보세가에서 사람을 보냈다니 부자묘에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    nj_market_curio: [
      "육조 옛 기와 조각에 잔편… 제갈세가 수집가들이 이런 조각을 찾는다오.",
      "황보세가 무관도 이 상자를 열어 봤지요. 무엇이 나올지는 두고 보시지요.",
      "하오문 소식통은 내 상자 속 사연을 더 잘 알고, 하북팽가 창날 조각은 금릉에서 값이 두 배라오.",
    ],
    nj_market_gossip: [
      "금릉 운금 한 필에 이만큼? …황보세가에서도 운금을 보낸다더군요.",
      "하오문 소식통이 시전 시세를 앞서 나른다오. 진회하 배가 실어 오는 짐마다 값이 다르지요.",
      "남궁세가가 운금을 쓸어갔고 하북팽가 상단이 그 뒤를 쫓는다는 소문이 부자묘에 돌더군요.",
    ],
    nj_market_fruit: [
      "진회하에서 실어 온 과일이오! …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "제갈세가 셈법이 과일값까지 흔든다니 놀랍지요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 시전 시세를 적어 간다오.",
    ],
    nj_market_walker: [
      "부자묘 시전은 사람이 많네요. …남궁세가 젊은이가 진회 다루에 앉아 바둑을 둔대요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요?",
      "제갈세가 사람도, 하오문 소식통도 진회하 다리 위에서 수군거리더군요.",
    ],
    nj_plum_master: [
      "자금 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    nj_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 제갈세가 사람들이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 하오문 소식통이 내 기록을 팔아 넘긴다지요.",
      "제 목표는 사부님 기록 경신이오. 황보세가 무관도 구경 왔고 남궁세가 검객도 한 번 쏘고 갔지요.",
    ],
    nj_stele_keeper: [
      "금릉 석비림은 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 육조의 옛 글에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가 팔진과 황보세가 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    nj_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하오문 소식통이 진회하 나루에서 소문을 팔더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 황보세가에서 온 무관도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 남궁세가와 하북팽가 사람들도 다 이 석비림 앞을 지나갔지요.",
    ],
  },
  wuhan: {
    wh_herbgarden_keeper: [
      "한양 약재 마당이오. 장강 물기운 먹은 약초로 금창약을 달이지요. …하북팽가 창상약도 이 약초를 썼다더군요.",
      "안개가 잦은 계절엔 습기를 빼야 약이 살지요. …남궁세가와 제갈세가가 무한 약재를 크게 들였다는 소문이 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 마당 값을 배나 부른다더군요.",
    ],
    wh_teapav_master: [
      "황학 다정에 오신 걸 환영하오. 황학루 아래 한수 물로 우린 차 한 잔이오. …하오문 소식통이 장강 나루를 오간다오.",
      "차를 두 번째 비우니 귀가 트이는군요. …하북팽가 표행이 삼진 장터에 들어왔다는 말이 있소.",
      "여기까지 오셨으면 소문도 익었군요. 남궁세가 검객과 제갈세가 진법사가 이 다정 자리를 다투고, 황보세가 무관도 장강을 건넜다오.",
    ],
    wh_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …남궁세가 청운검은 장강을 건너는 검이라더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 제갈세가 팔진도도 이 판처럼 수를 읽지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가 철권과 하오문 소문도 판 위 수읽기와 같소.",
    ],
    wh_market_bun: [
      "뜨끈한 무창 만두요! …하북팽가 표행꾼들이 장강 시전에서 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가 사람들도 이 장강 시전을 지났다지요.",
      "제갈세가와 황보세가에서 사람을 보냈다니 장강 시전에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    wh_market_curio: [
      "황학루 옛 기와 조각에 잔편… 제갈세가 수집가들이 이런 조각을 찾는다오.",
      "황보세가 무관도 이 상자를 열어 봤지요. 무엇이 나올지는 두고 보시지요.",
      "하오문 소식통은 내 상자 속 사연을 더 잘 알고, 하북팽가 창날 조각은 장강에서 값이 두 배라오.",
    ],
    wh_market_gossip: [
      "장강 비단 한 필에 이만큼? …황보세가에서도 비단을 보낸다더군요.",
      "하오문 소식통이 삼진회두 시세를 앞서 나른다오. 한수 배가 실어 오는 짐마다 값이 다르지요.",
      "남궁세가가 비단을 쓸어갔고 하북팽가 상단이 그 뒤를 쫓는다는 소문이 장강 시전에 돌더군요.",
    ],
    wh_market_fruit: [
      "장강에서 실어 온 과일이오! …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "제갈세가 셈법이 과일값까지 흔든다니 놀랍지요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 시전 시세를 적어 간다오.",
    ],
    wh_market_walker: [
      "장강 시전은 사람이 많네요. …남궁세가 젊은이가 황학 다정에 앉아 바둑을 둔대요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요?",
      "제갈세가 사람도, 하오문 소식통도 한수 나루에서 수군거리더군요.",
    ],
    wh_plum_master: [
      "무창 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    wh_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 제갈세가 사람들이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 하오문 소식통이 내 기록을 팔아 넘긴다지요.",
      "제 목표는 사부님 기록 경신이오. 황보세가 무관도 구경 왔고 남궁세가 검객도 한 번 쏘고 갔지요.",
    ],
    wh_stele_keeper: [
      "귀원 기원사는 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가 팔진과 황보세가 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    wh_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하오문 소식통이 장강 나루에서 소문을 팔더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 황보세가에서 온 무관도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 남궁세가와 하북팽가 사람들도 다 이 귀원사 앞을 지나갔지요.",
    ],
  },
  chongqing: {
    cq_herbgarden_keeper: [
      "파촉 본초원이오. 안개 낀 산성 자락 약초로 금창약을 달이지요. …하북팽가 창상약도 이 약초를 썼다더군요.",
      "안개가 잦은 계절엔 습기를 빼야 약이 살지요. …남궁세가와 제갈세가가 파촉 약재를 크게 들였다는 소문이 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 본초원 값을 배나 부른다더군요.",
    ],
    cq_teapav_master: [
      "협곡 다관에 오신 걸 환영하오. 가릉강 물빛을 담은 차 한 잔이오. …하오문 소식통이 산성 계단을 오간다오.",
      "차를 두 번째 비우니 귀가 트이는군요. …하북팽가 표행이 산성 저잣거리에 들어왔다는 말이 있소.",
      "여기까지 오셨으면 소문도 익었군요. 남궁세가 검객과 제갈세가 진법사가 이 다관 자리를 다투고, 황보세가 무관도 안개를 뚫고 왔다오.",
    ],
    cq_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …남궁세가 청운검은 안개를 가르는 검이라더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 제갈세가 팔진도도 이 판처럼 수를 읽지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가 철권과 하오문 소문도 판 위 수읽기와 같소.",
    ],
    cq_market_bun: [
      "뜨끈한 산성 만두요! …하북팽가 표행꾼들이 산성 저잣거리에서 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가 사람들도 이 저잣거리를 지났다지요.",
      "제갈세가와 황보세가에서 사람을 보냈다니 산성에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    cq_market_curio: [
      "조천문 옛 기와 조각에 잔편… 제갈세가 수집가들이 이런 조각을 찾는다오.",
      "황보세가 무관도 이 상자를 열어 봤지요. 무엇이 나올지는 두고 보시지요.",
      "하오문 소식통은 내 상자 속 사연을 더 잘 알고, 하북팽가 창날 조각은 파촉에서 값이 두 배라오.",
    ],
    cq_market_gossip: [
      "홍애동 비단 한 필에 이만큼? …황보세가에서도 비단을 보낸다더군요.",
      "하오문 소식통이 산성 시세를 앞서 나른다오. 가릉강 배가 실어 오는 짐마다 값이 다르지요.",
      "남궁세가가 비단을 쓸어갔고 하북팽가 상단이 그 뒤를 쫓는다는 소문이 산성에 돌더군요.",
    ],
    cq_market_fruit: [
      "파촉 협곡에서 실어 온 과일이오! …하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "제갈세가 셈법이 과일값까지 흔든다니 놀랍지요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 저잣거리 시세를 적어 간다오.",
    ],
    cq_market_walker: [
      "산성 저잣거리는 계단마다 사람이 많네요. …남궁세가 젊은이가 협곡 다관에 앉아 바둑을 둔대요.",
      "황보세가 무관이 저 계단에서 무엇을 찾는지 아세요?",
      "제갈세가 사람도, 하오문 소식통도 조천문 망루 아래에서 수군거리더군요.",
    ],
    cq_plum_master: [
      "파촉 궁도 사대는 누구나 도전하는 곳이오. …하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    cq_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 제갈세가 사람들이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 하오문 소식통이 내 기록을 팔아 넘긴다지요.",
      "제 목표는 사부님 기록 경신이오. 황보세가 무관도 구경 왔고 남궁세가 검객도 한 번 쏘고 갔지요.",
    ],
    cq_stele_keeper: [
      "조천 기원사는 소원을 적어 거는 곳이오. …하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가 팔진과 황보세가 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    cq_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하오문 소식통이 조천문 아래에서 소문을 팔더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 황보세가에서 온 무관도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 남궁세가와 하북팽가 사람들도 다 이 조천문 앞을 지나갔지요.",
    ],
  },
  jinan: {
    jn_herbgarden_keeper: [
      "제남 약재원이오. 표돌천 물기운 먹은 약초로 금창약을 달이지요. …산동 호걸들이 하북팽가 창상약을 자주 찾소.",
      "대명호 버들 그늘엔 습기가 차 약을 잘 말려야 하지요. …남궁세가와 제갈세가가 산동 약재를 크게 들였다는 소문이 돌더군요.",
      "귀한 약은 값이 아니라 사람을 봅니다. 황보세가는 약사를 따로 두었고, 하오문 소식통은 이 약재원 값을 배나 부른다더군요.",
    ],
    jn_teapav_master: [
      "표돌 다관에 오신 걸 환영하오. 천하제일천 물로 우린 차 한 잔이오. …하오문 소식통이 대명호 나루를 오간다오.",
      "차를 두 번째 비우니 귀가 트이는군요. …하북팽가 표행이 대명호 시전에 들어왔다는 말이 있소.",
      "여기까지 오셨으면 소문도 익었군요. 남궁세가 검객과 제갈세가 진법사가 이 다관 자리를 다투고, 황보세가 무관도 표돌천을 건넜다오.",
    ],
    jn_teapav_gomaster: [
      "한 수 놓다 보면 사람이 보이오. …산동 호걸 중에는 남궁세가 청운검을 익힌 이도 있다더군요.",
      "묘수는 한 수 뒤를 보는 법이라오. 제갈세가 팔진도도 이 판처럼 수를 읽지요.",
      "이 판은 세 수 뒤를 내다본 것이오. 황보세가 철권과 하오문 소문도 판 위 수읽기와 같소.",
    ],
    jn_market_bun: [
      "뜨끈한 제남 만두요! …산동 호걸들과 하북팽가 표행꾼들이 한 접시씩 사 갔지요.",
      "만두가 절로 팔리는 날이오. 남궁세가 사람들도 이 대명 시전을 지났다지요.",
      "제갈세가와 황보세가에서 사람을 보냈다니 대명 시전에 큰 장이 서겠소. 하오문 소식으로도 들었소.",
    ],
    jn_market_curio: [
      "산동 옛 기와 조각에 잔편… 제갈세가 수집가들이 이런 조각을 찾는다오.",
      "황보세가 무관도 이 상자를 열어 봤지요. 무엇이 나올지는 두고 보시지요.",
      "하오문 소식통은 내 상자 속 사연을 더 잘 알고, 하북팽가 창날 조각은 제남에서 값이 두 배라오.",
    ],
    jn_market_gossip: [
      "산동 비단 한 필에 이만큼? …황보세가에서도 비단을 보낸다더군요.",
      "하오문 소식통이 대명 시전 시세를 앞서 나른다오. 대명호 배가 실어 오는 짐마다 값이 다르지요.",
      "남궁세가가 비단을 쓸어갔고 하북팽가 상단이 그 뒤를 쫓는다는 소문이 제남에 돌더군요.",
    ],
    jn_market_fruit: [
      "대명호 냇가에서 실어 온 과일이오! …산동 호걸들과 하북팽가 표행꾼이 한 바구니 다 사 갔지요.",
      "제갈세가 셈법이 과일값까지 흔든다니 놀랍지요.",
      "황보세가 무관도 과일을 안 가리네요. 하오문 소식통이 이 대명 시전 시세를 적어 간다오.",
    ],
    jn_market_walker: [
      "대명 시전은 산동 호걸들로 붐비네요. …남궁세가 젊은이가 표돌 다관에 앉아 바둑을 둔대요.",
      "황보세가 무관이 저 골목에서 무엇을 찾는지 아세요?",
      "제갈세가 사람도, 하오문 소식통도 초연루 아래에서 수군거리더군요.",
    ],
    jn_plum_master: [
      "제남 궁도 사대는 누구나 도전하는 곳이오. …산동 호걸과 하북팽가 창법 고수도 이 사대를 지나갔다더군요.",
      "사격은 숨을 내쉬는 순간에 쏘는 법이오. 남궁세가 신궁이 이 사대를 찾아온 적도 있지요.",
      "최고 점수를 세우면 구경꾼이 몰려오지요. 제갈세가 진법사도 황보세가 권사도 하오문 소식통도 기록을 적어 간다오.",
    ],
    jn_plum_disciple: [
      "저는 매화장 기둥을 다섯 번째에야 건넜소. 제갈세가 사람들이 구경을 오더군요.",
      "도약할 때 허리를 한 번 접으라더군요. 하오문 소식통이 내 기록을 팔아 넘긴다지요.",
      "제 목표는 사부님 기록 경신이오. 황보세가 무관도 구경 왔고 산동 호걸도 한 번 쏘고 갔지요.",
    ],
    jn_stele_keeper: [
      "천불 기원사는 소원을 적어 거는 곳이오. …산동 호걸과 하북팽가 원정길의 무운을 빌었지요.",
      "석비 비문은 읽는 사람마다 다르게 읽히오. 남궁세가 검객은 청운검 구절에서 눈을 떼지 못했다지요.",
      "향 한 줄에 하루가 평안해지지요. 제갈세가 팔진과 황보세가 철권 이야기까지 비에 새겨져 있다오 — 하오문이 그 글을 탐내더군요.",
    ],
    jn_stele_pilgrim: [
      "오늘은 향을 한 줄 올리고 가려고요. 하오문 소식통이 대명호 나루에서 소문을 팔더군요.",
      "비문을 천천히 읽다 보니 마음이 가라앉아요. 황보세가에서 온 무관도 이 비 앞에서 한참 서 있었다지요.",
      "제 소원은 평안뿐이오. 남궁세가와 하북팽가 사람들도 다 이 천불산 앞을 지나갔지요.",
    ],
  },
};

/**
 * 소문꾼 메뉴를 주는 생활키트 역할 (2차 매화장·석비림 역할 포함).
 */
export const COURTYARD_RUMOR_ROLES = new Set([
  "tea_master", "go_master", "gossip", "rumor", "herb_keeper", "food_vendor", "curio_vendor",
  "plum_master", "archery_master", "archery_disciple", "stele_keeper", "pilgrim",
]);

export function courtyardRumorLine(hubId, npcId, tier = 0) {
  const hub = COURTYARD_RUMORS[hubId];
  const lines = hub && hub[npcId];
  if (lines && lines.length) return lines[Math.min(lines.length - 1, Math.max(0, Math.floor(tier)))];
  return "강호 소문은 산문 밖이 더 넓소. 하북팽가·남궁세가·제갈세가·황보세가, 그리고 하오문 이야기가 바람을 타고 들어오지요.";
}
