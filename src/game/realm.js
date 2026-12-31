// realm.js — 36단계 무협 경지 (코어 src/core/realm.ts 미러)
// 9대 경지(범인·입문·삼류·이류·일류·절정·초절정·화경·현경) × 4소경지(초입·중기·후기·완숙) = 36단계.
// "1성~N성 · 대성"은 개별 무공 전용 — 인물 경지에는 쓰지 않는다 ("원만"·"극기"도 금지).
// 점수 0..100 → 36단계 앵커: [0,1] [15,5] [40,15] [88,27] [100,36] (구간 선형 보간).
// THREE·S·DOM 없음 → 노드 테스트(tests/realm.test.ts)가 코어와 전 구간 대조한다.
// 소스 import 는 쿼리 없이 쓴다 — 배포(_site)에서만 tools/inject-cache-bust.mjs 가 버전 쿼리를 주입한다.

export const MAJOR_REALMS = [
  { id: "beomin", name: "범인", hanja: "凡人", note: "무공과 거리가 먼 평범한 사람", colorKey: "wood", colorName: "나무", hex: "#c79a5e" },
  { id: "immun", name: "입문", hanja: "入門", note: "이제 첫걸음을 뗀 경지", colorKey: "indigo", colorName: "쪽빛", hex: "#5b86e5" },
  { id: "samryu", name: "삼류", hanja: "三流", note: "기본기를 다져 가는 경지", colorKey: "jade", colorName: "비취", hex: "#3fc4a0" },
  { id: "iryu", name: "이류", hanja: "二流", note: "제법 묵직한 실력을 갖춘 경지", colorKey: "amber", colorName: "호박", hex: "#e3a82f" },
  { id: "illyu", name: "일류", hanja: "一流", note: "강호에서 한 수 꼽히는 경지", colorKey: "ruby", colorName: "홍옥", hex: "#e0514a" },
  { id: "jeoljeong", name: "절정", hanja: "絶頂", note: "천하에 이름이 오를 만한 경지", colorKey: "amethyst", colorName: "자수정", hex: "#a065e0" },
  { id: "chojeoljeong", name: "초절정", hanja: "超絶頂", note: "절정을 넘어선 경지", colorKey: "moonlight", colorName: "월광", hex: "#cfe6ff" },
  { id: "hwagyeong", name: "화경", hanja: "化境", note: "도를 깨달아 자연에 통한 경지", colorKey: "gold", colorName: "황금", hex: "#ffd75e" },
  { id: "hyeongyeong", name: "현경", hanja: "玄境", note: "무리의 극, 신선에 가까운 경지", colorKey: "starlight", colorName: "성광", hex: "#fff3c4" },
];

export const SUB_REALMS = ["초입", "중기", "후기", "완숙"];
export const SUB_REALMS_HANJA = ["初入", "中期", "後期", "完熟"];
export const MAJOR_REALM_COUNT = MAJOR_REALMS.length;
export const SUB_REALM_COUNT = SUB_REALMS.length;
export const TOTAL_RANKS = MAJOR_REALM_COUNT * SUB_REALM_COUNT;
export const FORBIDDEN_REALM_WORDS = ["원만", "극기", "대성"];

export const REALM_SCORE_ANCHORS = [[0, 1], [15, 5], [40, 15], [88, 27], [100, 36]];

export function clampRealmScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

export function continuousRank(score) {
  const s = clampRealmScore(score);
  const A = REALM_SCORE_ANCHORS;
  for (let i = 1; i < A.length; i++) {
    if (s <= A[i][0]) {
      const s0 = A[i - 1][0], r0 = A[i - 1][1], s1 = A[i][0], r1 = A[i][1];
      return r0 + ((s - s0) / (s1 - s0)) * (r1 - r0);
    }
  }
  return TOTAL_RANKS;
}

export function scoreAtRank(rank) {
  const r = Math.max(1, Math.min(TOTAL_RANKS, Math.floor(rank)));
  const A = REALM_SCORE_ANCHORS;
  for (let i = 1; i < A.length; i++) {
    if (r <= A[i][1]) {
      const s0 = A[i - 1][0], r0 = A[i - 1][1], s1 = A[i][0], r1 = A[i][1];
      return s0 + ((r - r0) / (r1 - r0)) * (s1 - s0);
    }
  }
  return 100;
}

export const MAJOR_UNLOCK_HINTS = [
  "기초를 다져 입문의 문턱에 선다",
  "경공 도약 높이·거리 ↑ · 매화장 쪽빛 기둥에 닿는다",
  "매화장 비취 기둥에 닿는다 · 목각인형이 더 크게 흔들린다",
  "매화장 호박 기둥에 닿는다 · 내공 운용이 한층 깊어진다",
  "매화장 홍옥 기둥에 닿는다 · 초식 위력이 한 단계 오른다",
  "매화장 자수정 기둥에 닿는다 · 강호의 고수가 이름을 알아본다",
  "매화장 월광 기둥에 닿는다 · 경공이 바람을 가른다",
  "매화장 황금 기둥에 닿는다 · 화경의 문이 열린다",
  "매화장 성광 기둥(약 19장)에 닿는다 · 현경의 문이 열린다",
];

export const SUB_STEP_HINTS = [
  "경공 도약 높이·거리 ↑",
  "경공 도약 높이·거리 ↑ · 매화장 쪽빛 기둥 도전!",
  "목각인형이 더 크게 흔들린다 · 경공 도약력 ↑",
  "초식 위력·경공 도약력 ↑",
  "강호에 이름이 오른다 · 경공 도약력 ↑",
  "매화장 자수정 기둥이 손에 닿는다 · 경공 도약력 ↑",
  "경공이 바람을 가른다 · 도약력 ↑",
  "화경의 경지 — 매화장 황금 기둥이 빛난다",
  "현경의 극 — 강호가 그대의 이름을 부른다",
];

export const PEAK_HINT = "현경 완숙 — 무리의 극에 올랐다";

export function titleForRank(rank) {
  const r = Math.max(1, Math.min(TOTAL_RANKS, Math.floor(rank)));
  return `${MAJOR_REALMS[Math.floor((r - 1) / SUB_REALM_COUNT)].name} ${SUB_REALMS[(r - 1) % SUB_REALM_COUNT]}`;
}

export function nextHintFor(nextRank) {
  const r = Math.max(1, Math.min(TOTAL_RANKS, Math.floor(nextRank)));
  const subIndex = (r - 1) % SUB_REALM_COUNT;
  const majorIndex = Math.floor((r - 1) / SUB_REALM_COUNT);
  if (subIndex === 0 && majorIndex > 0) return MAJOR_UNLOCK_HINTS[majorIndex];
  if (majorIndex === 0) return SUB_STEP_HINTS[0];
  return SUB_STEP_HINTS[majorIndex];
}

export function realmFromScore(score) {
  const s = clampRealmScore(score);
  const cont = continuousRank(s);
  const rank = Math.min(TOTAL_RANKS, Math.max(1, Math.floor(cont + 1e-9)));
  const majorIndex = Math.floor((rank - 1) / SUB_REALM_COUNT);
  const subIndex = (rank - 1) % SUB_REALM_COUNT;
  const major = MAJOR_REALMS[majorIndex];
  const sub = SUB_REALMS[subIndex];
  const progressPct = rank >= TOTAL_RANKS
    ? 100
    : Math.min(99, Math.max(0, Math.round((cont - rank) * 100)));
  const nextRank = rank < TOTAL_RANKS ? rank + 1 : null;
  return {
    rank, majorIndex, major: major.name, majorHanja: major.hanja, majorId: major.id,
    subIndex, sub, subHanja: SUB_REALMS_HANJA[subIndex],
    title: `${major.name} ${sub}`, titleHanja: `${major.hanja} ${SUB_REALMS_HANJA[subIndex]}`,
    note: major.note,
    colorTier: majorIndex, colorKey: major.colorKey, colorName: major.colorName, hex: major.hex,
    score: Math.round(s * 100) / 100,
    progressPct,
    nextRank,
    nextTitle: nextRank ? titleForRank(nextRank) : null,
    nextHint: nextRank ? nextHintFor(nextRank) : PEAK_HINT,
  };
}

// ---------- 플레이어 5축 (무공·내공·경공·의술·담력) ----------
export const AXIS_KEYS = ["martial", "innerQi", "lightness", "medicine", "grit"];
export const AXIS_LABELS = { martial: "무공", innerQi: "내공", lightness: "경공", medicine: "의술", grit: "담력" };
export const MAX_ART_XP = 350;
export const AXIS_CURVE = { k: 3.0, full: 14.0 };

export function axisScoreFromPoints(points) {
  const p = Math.max(0, Number(points) || 0);
  if (p <= 0) return 0;
  if (p >= AXIS_CURVE.full) return 100;
  const raw = 100 * (1 - Math.exp(-p / AXIS_CURVE.k)) / (1 - Math.exp(-AXIS_CURVE.full / AXIS_CURVE.k));
  return Math.round(Math.max(0, Math.min(100, raw)) * 100) / 100;
}

export function artPointValue(art, entry, active) {
  const xpRaw = Number(entry?.xp);
  const xp = Math.max(0, Math.min(MAX_ART_XP, Number.isFinite(xpRaw) ? xpRaw : 0));
  const mastery = 0.25 + 0.75 * (xp / MAX_ART_XP);
  const tierMul = art?.tier === "basic" ? 0.55 : art?.tier === "common" ? 0.85 : 1.0;
  const activeMul = active ? 1.0 : 0.4;
  return tierMul * mastery * activeMul;
}

const numOr0 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function sumDailyCounts(obj) {
  if (!obj || typeof obj !== "object") return 0;
  let total = 0;
  for (const rec of Object.values(obj)) total += numOr0(rec?.count);
  return total;
}

export function computePlayerFiveAxes(state, arts = [], opts = {}) {
  const st = state || {};
  const m = st.martial || {};
  const learned = (m.learned && typeof m.learned === "object") ? m.learned : {};
  const activeList = Array.isArray(m.active) ? m.active : null;
  const activeSet = new Set(activeList || Object.keys(learned));
  const defs = new Map();
  for (const a of arts || []) if (a && a.id) defs.set(a.id, a);

  let pMartial = 0, pInner = 0, pLightness = 0;
  for (const id of Object.keys(learned)) {
    const art = defs.get(id);
    if (!art) continue;
    const pts = artPointValue(art, learned[id], activeSet.has(id));
    if (art.kind === "lightness") pLightness += pts;
    else if (art.kind === "qigong") pInner += pts;
    else pMartial += pts;
  }

  const spar = st.arena?.spar || {};
  let wins = 0, losses = 0;
  for (const rec of Object.values(spar)) {
    wins += numOr0(rec?.wins);
    losses += numOr0(rec?.losses);
  }
  pMartial += Math.min(1.2, wins * 0.08 + losses * 0.02);

  let doneQuests = 0;
  const cq = st.cityQuests || {};
  for (const q of Object.values(cq)) if (q?.state === "done") doneQuests++;

  const cy = st.courtyard || {};
  let plumBest = 0;
  for (const rec of Object.values(cy.plum || {})) plumBest = Math.max(plumBest, numOr0(rec?.best));
  if (plumBest > 0) pLightness += 0.35;

  const inv = st.inventory || {};
  const herbHeld = Math.min(0.6, numOr0(inv.herb) * 0.04);
  const pills = numOr0(inv.wound_powder) + numOr0(inv.qi_pill) + numOr0(inv.antidote) + numOr0(inv.spirit_herb) * 2;
  const pillPts = Math.min(0.3, pills * 0.03);
  const brewPts = Math.min(0.6, sumDailyCounts(cy.brew) * 0.12);
  const herbPts = Math.min(0.4, sumDailyCounts(cy.herb) * 0.05);
  const pMedicine = herbHeld + pillPts + brewPts + herbPts;

  const standing = Math.max(0, Math.min(100, Number(st.player?.standing) || 0));
  let steleTotal = 0;
  for (const rec of Object.values(cy.stele || {})) steleTotal += numOr0(rec?.total);
  const storyStage = Math.max(0, Math.min(6, Math.floor(numOr0(st.story?.stage))));
  const pGrit = standing * 0.01 + Math.min(1.2, wins * 0.12 + losses * 0.05)
    + storyStage * 0.08 + Math.min(0.5, doneQuests * 0.05) + Math.min(0.3, steleTotal * 0.02);

  const ov = opts?.axesOverride || st.__axesOverride || null;
  const pick = (key, pts) => {
    if (ov && Number.isFinite(Number(ov[key]))) return clampRealmScore(ov[key]);
    return axisScoreFromPoints(pts);
  };
  return {
    martial: pick("martial", pMartial),
    innerQi: pick("innerQi", pInner),
    lightness: pick("lightness", pLightness),
    medicine: pick("medicine", pMedicine),
    grit: pick("grit", pGrit),
  };
}

export const OVERALL_WEIGHTS = { martial: 0.40, innerQi: 0.35, lightness: 0.25 };

export function overallScoreFromAxes(axes) {
  const a = axes || {};
  const v = (Number(a.martial) || 0) * OVERALL_WEIGHTS.martial +
    (Number(a.innerQi) || 0) * OVERALL_WEIGHTS.innerQi +
    (Number(a.lightness) || 0) * OVERALL_WEIGHTS.lightness;
  return Math.round(clampRealmScore(v) * 100) / 100;
}

export function playerRealmSummary(state, arts = [], opts = {}) {
  const axes = computePlayerFiveAxes(state, arts, opts);
  const overallScore = overallScoreFromAxes(axes);
  const overall = realmFromScore(overallScore);
  const axisRealms = {};
  for (const k of AXIS_KEYS) axisRealms[k] = realmFromScore(axes[k]);
  const lightnessProfile = lightnessJumpProfile(axes.lightness);
  return { axes, axisRealms, overallScore, overall, lightnessProfile };
}

// ---------- 경공 도약 프로필 (Stage 2: 24기둥 하늘 나선 매화장이 쓴다) ----------
export const JUMP_PHYSICS = { gravity: 18, leapVel: 9.5, dashLeapVel: 11.5, moveSpeed: 5.5 };
export const JUMP_VEL_SCALE_MAX = 2.55;
export const MOVE_SPEED_SCALE_MAX = 1.75;
export const JUMP_RISE_START_T = 0.8;
export const MAX_AXIS_T = (TOTAL_RANKS - 1) / SUB_REALM_COUNT;
// 대경지 문턱 배율 — 순수 물리 24기둥 하늘 나선(Stage 3)의 매끄러운 곡선 (코어 src/core/realm.ts 미러 — 테스트가 전 구간 대조).
// 문턱 1.115→2.044 로 매끄럽게 오르고, 현경 구간에서 2.044→2.55 로 크게 솟는다.
export const JUMP_REALM_ENTRY_SCALE = [1.0, 1.115, 1.275, 1.379, 1.503, 1.637, 1.772, 1.907, 2.044];
export const JUMP_REALM_PEAK_SCALE = [1.005, 1.208, 1.312, 1.436, 1.570, 1.705, 1.840, 1.977, 2.55];
export function jumpVelScaleAt(t) {
  const t0 = Math.max(0, Math.min(MAX_AXIS_T, Number(t) || 0));
  if (t0 <= JUMP_RISE_START_T) return 1;
  if (t0 >= MAX_AXIS_T) return JUMP_VEL_SCALE_MAX;
  const m = Math.min(MAJOR_REALM_COUNT - 1, Math.floor(t0 + 1e-9));
  if (m === 0) {
    const u = (t0 - JUMP_RISE_START_T) / (1 - JUMP_RISE_START_T);
    return 1 + (JUMP_REALM_PEAK_SCALE[0] - 1) * u;
  }
  const span = m === MAJOR_REALM_COUNT - 1 ? (MAX_AXIS_T - m) : 1;
  const u = Math.min(1, Math.max(0, (t0 - m) / span));
  const e = JUMP_REALM_ENTRY_SCALE[m], p = JUMP_REALM_PEAK_SCALE[m];
  return e + (p - e) * u;
}

const round4 = (v) => Math.round(v * 10000) / 10000;

export function lightnessJumpProfile(lightnessScore) {
  const score = clampRealmScore(lightnessScore);
  const realm = realmFromScore(score);
  const cont = continuousRank(score);
  const t = (cont - 1) / SUB_REALM_COUNT;
  const jumpVelScale = round4(jumpVelScaleAt(t));
  const frac = (jumpVelScale - 1) / (JUMP_VEL_SCALE_MAX - 1);
  const moveSpeedScale = round4(1 + (MOVE_SPEED_SCALE_MAX - 1) * frac);
  const g = JUMP_PHYSICS.gravity;
  const leapVel = round4(JUMP_PHYSICS.leapVel * jumpVelScale);
  const dashLeapVel = round4(JUMP_PHYSICS.dashLeapVel * jumpVelScale);
  const moveSpeed = round4(JUMP_PHYSICS.moveSpeed * moveSpeedScale);
  const airTime = round4((2 * leapVel) / g);
  const dashAirTime = (2 * dashLeapVel) / g;
  return {
    lightness: score,
    realm, majorIndex: realm.majorIndex,
    colorTier: realm.majorIndex, colorKey: realm.colorKey, colorName: realm.colorName, hex: realm.hex,
    jumpVelScale, moveSpeedScale, leapVel, dashLeapVel, moveSpeed, airTime,
    maxReachableHeight: round4((leapVel * leapVel) / (2 * g)),
    maxReachableGap: round4(moveSpeed * airTime),
    dashLeapHeight: round4((dashLeapVel * dashLeapVel) / (2 * g)),
    dashLeapGap: round4(moveSpeed * dashAirTime),
  };
}
