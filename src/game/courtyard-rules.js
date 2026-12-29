// courtyard-rules.js — 거점 생활키트 규칙 (순수 함수, THREE·S 없음 → 노드 테스트)
// 2026-12-29 거점 생활키트 1차(소림·항주).
// · 약초 채집: 내공 6 · 게임 10분 · 하루 4회(거점별) → 약초(herb) 1개
// · 탕약·환약 조제(연단로): 약초 2개 (금창약: 무료 15분 / 회기단: +8냥 20분) · 하루 2회
// · 차 마시며 휴식: 소림 무료 / 강남 4냥 · 15분 · 체력 +25 · 내공 +30 · 하루 3회
// · 바둑 한 수: 15분 · 하루 2회 → 이기면 은화 5~12냥 · 무공 통찰 +3, 지면 통찰 +1
// · 골동품·잔편 뽑기: 18냥 · 하루 1회 → 결정적(거점·날짜 해시) 결과: 은화·약초·약·통찰
// · 만두: 6냥 · 체력 +20 · 포만감 3시간 · 하루 4접시 (든든한 끼는 기존 buyMeal 재사용)
// 상태 모양 (S.courtyard, 세이브 포함):
//   { herb:{hub:{day,count}}, brew:{...}, tea:{...}, go:{hub:{day,count,total}},
//     curio:{...}, food:{...} }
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
export const TEA_REST_COST = { shaolin: { gold: 0, gameMin: 15 }, jiangnan: { gold: 4, gameMin: 15 } };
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

const KEYS = ["herb", "brew", "tea", "go", "curio", "food"];
const CAPS = { herb: HERB_GATHER_CAP, brew: HERB_BREW_CAP, tea: TEA_REST_CAP, go: GO_MATCH_CAP,
  curio: CURIO_CAP, food: MARKET_BUN.cap };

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
  return { herb: {}, brew: {}, tea: {}, go: {}, curio: {}, food: {} };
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
      out[key][hubId] = item;
    }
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
  const gain = { ...TEA_REST_GAIN };
  const cur = { hp: finite0(hp), energy: finite0(energy), maxHp: Math.max(1, finite0(maxHp) || 100),
    maxEnergy: Math.max(1, finite0(maxEnergy) || 100) };
  const hpAfter = Math.min(cur.maxHp, cur.hp + gain.hp);
  const energyAfter = Math.min(cur.maxEnergy, cur.energy + gain.energy);
  const base = { ...info, cost, gain, hpAfter, energyAfter,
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
  },
};

export function courtyardRumorLine(hubId, npcId, tier = 0) {
  const hub = COURTYARD_RUMORS[hubId];
  const lines = hub && hub[npcId];
  if (lines && lines.length) return lines[Math.min(lines.length - 1, Math.max(0, Math.floor(tier)))];
  return "강호 소문은 산문 밖이 더 넓소. 하북팽가·남궁세가·제갈세가·황보세가, 그리고 하오문 이야기가 바람을 타고 들어오지요.";
}
