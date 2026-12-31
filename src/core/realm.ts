// realm.ts — 36단계 무협 경지 코어 (9대 경지 × 4소경지) · 플레이어 5축 · 경공 도약 프로필
// 2026-12-30 사용자 확정 정전(正典):
//   9대 경지: 범인(凡人) 입문(入門) 삼류(三流) 이류(二流) 일류(一流) 절정(絶頂) 초절정(超絶頂) 화경(化境) 현경(玄境)
//   4소경지: 초입 中期 중기 後期 후기 完熟 완숙   → 9 × 4 = 36단계 (rank 1..36)
//   · "1성~N성 · 대성(大成)"은 개별 무공(초식·심법)에만 쓰는 말 — 인물 경지에는 절대 쓰지 않는다.
//   · "원만"·"극기"는 경지 이름에 쓰지 않는다 (금지어).
//
// 점수(0..100) → 36단계 매핑: 앵커 [점수, 연속단계] 사이를 선형 보간한다.
//   [0,1] [15,5] [40,15] [88,27] [100,36]
//   · 0~15 = 범인(1~4)      · 15~25 = 입문(5~8)   · 25~35 = 삼류(9~12)
//   · 35~48 = 이류(13~16)   · 48~64 = 일류(17~20)  · 64~80 = 절정(21~24)
//   · 80~88 = 초절정(25~28) · 88~96 = 화경(29~32)  · 96~100 = 현경(33~36)
//   소림 인물 보정(실측): 진소이 무공 11 → 범인 후기 · 각명 무공 28 → 삼류 중기 ·
//   무경 경공 36 → 이류 초입 · 청운 경공 86 → 초절정 중기 · 혜공 무공 96/내공 97 → 현경 초입.
//   현경 완숙(36)은 점수 100 — 플레이어의 전설적인 정점 자리로 남겨 둔다.
//
// THREE·S·DOM 없음 → 노드 테스트(tests/realm.test.ts)에서 그대로 검증한다.
// 브라우저 미러: src/game/realm.js (같은 공식·같은 수치, 테스트가 0..100 전 구간 대조).

export interface MajorRealmDef {
  id: string;
  name: string;
  hanja: string;
  note: string;
  colorKey: string;
  colorName: string;
  hex: string;
}

export const MAJOR_REALMS: MajorRealmDef[] = [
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

export const SUB_REALMS = ["초입", "중기", "후기", "완숙"] as const;
export const SUB_REALMS_HANJA = ["初入", "中期", "後期", "完熟"] as const;
export const MAJOR_REALM_COUNT = MAJOR_REALMS.length; // 9
export const SUB_REALM_COUNT = SUB_REALMS.length;     // 4
export const TOTAL_RANKS = MAJOR_REALM_COUNT * SUB_REALM_COUNT; // 36

/** 경지 이름에 절대 쓰면 안 되는 말 (개별 무공 전용어·비정전 표현). */
export const FORBIDDEN_REALM_WORDS = ["원만", "극기", "대성"] as const;

/** [점수, 연속 단계] 앵커 — 구간마다 정수 단계에서 꺾이므로 연속단계의 소수부가 곧 진행도다. */
export const REALM_SCORE_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [15, 5], [40, 15], [88, 27], [100, 36],
];

export function clampRealmScore(score: number): number {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

/** 0..100 점수 → 연속 단계 1..36 (실수). */
export function continuousRank(score: number): number {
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

/** 정수 단계(1..36)의 점수 문턱값. */
export function scoreAtRank(rank: number): number {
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

export interface RealmStep {
  rank: number;          // 1..36
  majorIndex: number;    // 0..8
  major: string;         // "범인".."현경"
  majorHanja: string;    // "凡人".."玄境"
  majorId: string;       // "beomin".."hyeongyeong"
  subIndex: number;      // 0..3
  sub: string;           // "초입".."완숙"
  subHanja: string;      // "初入".."完熟"
  title: string;         // "범인 초입"
  titleHanja: string;    // "凡人 初入"
  note: string;          // 경지 한 줄 설명
  colorTier: number;     // 0..8 = majorIndex
  colorKey: string;
  colorName: string;
  hex: string;
  score: number;         // 반올림 전 원점수(클램프)
  progressPct: number;   // 현재 소경지 안 진행도 0..100 (36단계면 100)
  nextRank: number | null;
  nextTitle: string | null;
  nextHint: string;
}

/** 다음 단계가 새 대경지의 문턱(초입)일 때의 안내 — 매화장 새 색 기둥에 손이 닿기 시작한다
 *  (잠금이 아니라 순수 물리 — 높이와 거리가 경공 경지의 도약력으로 닿느냐로 정해진다). */
export const MAJOR_UNLOCK_HINTS: string[] = [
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

/** 같은 대경지 안 다음 소경지로 갈 때의 안내. */
export const SUB_STEP_HINTS: string[] = [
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

export function titleForRank(rank: number): string {
  const r = Math.max(1, Math.min(TOTAL_RANKS, Math.floor(rank)));
  return `${MAJOR_REALMS[Math.floor((r - 1) / SUB_REALM_COUNT)].name} ${SUB_REALMS[(r - 1) % SUB_REALM_COUNT]}`;
}

export function nextHintFor(nextRank: number): string {
  const r = Math.max(1, Math.min(TOTAL_RANKS, Math.floor(nextRank)));
  const subIndex = (r - 1) % SUB_REALM_COUNT;
  const majorIndex = Math.floor((r - 1) / SUB_REALM_COUNT);
  if (subIndex === 0 && majorIndex > 0) return MAJOR_UNLOCK_HINTS[majorIndex];
  if (majorIndex === 0) return SUB_STEP_HINTS[0];
  return SUB_STEP_HINTS[majorIndex];
}

/** 0..100 점수 → 36단계 경지. 단조 증가, 모든 rank 1..36 도달 가능. */
export function realmFromScore(score: number): RealmStep {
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
// 수동 스탯 분배 없음 — 실제 S 상태(배운 무공 숙련·비무 전적·약초/조제·평판/주이야기)에서
// 자동으로 유도한다. 각 축 점수는 NPC 능력치와 같은 0..100 눈금이라 인물 카드와 바로 비교된다.
export const AXIS_KEYS = ["martial", "innerQi", "lightness", "medicine", "grit"] as const;
export const AXIS_LABELS: Record<string, string> = {
  martial: "무공", innerQi: "내공", lightness: "경공", medicine: "의술", grit: "담력",
};

export interface FiveAxes {
  martial: number;
  innerQi: number;
  lightness: number;
  medicine: number;
  grit: number;
}

export const MAX_ART_XP = 350; // martial.js MAX_XP(극의) 미러

// 축 점수 곡선: 원점수 P → 0..100. P=0이면 0, P=AXIS_FULL_POINTS(14)에서 정확히 100.
// 3점에서 63.8(=일류 완숙 부근), 6점에서 87.3(초절정 중기 부근).
export const AXIS_CURVE = { k: 3.0, full: 14.0 };

export function axisScoreFromPoints(points: number): number {
  const p = Math.max(0, Number(points) || 0);
  if (p <= 0) return 0;
  if (p >= AXIS_CURVE.full) return 100;
  const raw = 100 * (1 - Math.exp(-p / AXIS_CURVE.k)) / (1 - Math.exp(-AXIS_CURVE.full / AXIS_CURVE.k));
  return Math.round(Math.max(0, Math.min(100, raw)) * 100) / 100;
}

/** 무공 하나의 원점수: 등급(기초 0.55·강호 0.85·문파 1.0) × 숙련(0.25~1.0) × 운용(1.0)/대기(0.4). */
export function artPointValue(art: any, entry: any, active: boolean): number {
  const xpRaw = Number(entry?.xp);
  const xp = Math.max(0, Math.min(MAX_ART_XP, Number.isFinite(xpRaw) ? xpRaw : 0));
  const mastery = 0.25 + 0.75 * (xp / MAX_ART_XP);
  const tierMul = art?.tier === "basic" ? 0.55 : art?.tier === "common" ? 0.85 : 1.0;
  const activeMul = active ? 1.0 : 0.4;
  return tierMul * mastery * activeMul;
}

const numOr0 = (v: any): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function sumDailyCounts(obj: any): number {
  if (!obj || typeof obj !== "object") return 0;
  let total = 0;
  for (const rec of Object.values(obj)) total += numOr0((rec as any)?.count);
  return total;
}

/**
 * 플레이어 5축 자동 유도 (0..100).
 * state: 런타임 S (player·martial·arena·inventory·courtyard·cityQuests·story),
 * arts : data/martial-arts.json 의 arts 배열 (또는 martialArtDefs()).
 */
export function computePlayerFiveAxes(state: any, arts: any[] = [], opts: any = {}): FiveAxes {
  const st = state || {};
  const m = st.martial || {};
  const learned = (m.learned && typeof m.learned === "object") ? m.learned : {};
  const activeList = Array.isArray(m.active) ? m.active : null;
  const activeSet = new Set<string>(activeList || Object.keys(learned));
  const defs = new Map<string, any>();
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

  // 비무(연무대 친선 비무) 전적 — 무공·담력
  const spar = st.arena?.spar || {};
  let wins = 0, losses = 0;
  for (const rec of Object.values(spar)) {
    wins += numOr0((rec as any)?.wins);
    losses += numOr0((rec as any)?.losses);
  }
  pMartial += Math.min(1.2, wins * 0.08 + losses * 0.02);

  // 완료한 거점 의뢰 (일회성 의뢰는 상태에서 사라지므로 남아 있는 cityQuests 기준)
  let doneQuests = 0;
  const cq = st.cityQuests || {};
  for (const q of Object.values(cq)) if ((q as any)?.state === "done") doneQuests++;

  // 경공: 매화장 완주 기록(PB)이 있으면 보너스
  const cy = st.courtyard || {};
  let plumBest = 0;
  for (const rec of Object.values(cy.plum || {})) plumBest = Math.max(plumBest, numOr0((rec as any)?.best));
  if (plumBest > 0) pLightness += 0.35;

  // 의술: 소지 약초·환약, 조제(연단) 횟수, 약초 채집 횟수
  const inv = st.inventory || {};
  const herbHeld = Math.min(0.6, numOr0(inv.herb) * 0.04);
  const pills = numOr0(inv.wound_powder) + numOr0(inv.qi_pill) + numOr0(inv.antidote) + numOr0(inv.spirit_herb) * 2;
  const pillPts = Math.min(0.3, pills * 0.03);
  const brewPts = Math.min(0.6, sumDailyCounts(cy.brew) * 0.12);
  const herbPts = Math.min(0.4, sumDailyCounts(cy.herb) * 0.05);
  const pMedicine = herbHeld + pillPts + brewPts + herbPts;

  // 담력: 평판(0..100)·비무 전적·주이야기 진행·석비 참오
  const standing = Math.max(0, Math.min(100, Number(st.player?.standing) || 0));
  let steleTotal = 0;
  for (const rec of Object.values(cy.stele || {})) steleTotal += numOr0((rec as any)?.total);
  const storyStage = Math.max(0, Math.min(6, Math.floor(numOr0(st.story?.stage))));
  const pGrit = standing * 0.01 + Math.min(1.2, wins * 0.12 + losses * 0.05)
    + storyStage * 0.08 + Math.min(0.5, doneQuests * 0.05) + Math.min(0.3, steleTotal * 0.02);

  // 테스트 전용 미리보기 축 덮어쓰기 (세이브에 절대 남지 않는다)
  const ov = opts?.axesOverride || st.__axesOverride || null;
  const pick = (key: keyof FiveAxes, pts: number): number => {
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

/** 종합 경지 점수 = 무공 0.40 + 내공 0.35 + 경공 0.25 (전투 3축). */
export const OVERALL_WEIGHTS = { martial: 0.40, innerQi: 0.35, lightness: 0.25 } as const;

export function overallScoreFromAxes(axes: FiveAxes): number {
  const a = axes || ({} as FiveAxes);
  const v = (Number(a.martial) || 0) * OVERALL_WEIGHTS.martial +
    (Number(a.innerQi) || 0) * OVERALL_WEIGHTS.innerQi +
    (Number(a.lightness) || 0) * OVERALL_WEIGHTS.lightness;
  return Math.round(clampRealmScore(v) * 100) / 100;
}

/** 5축 + 종합 경지 한 묶음 (UI·테스트 훅 공용). */
export function playerRealmSummary(state: any, arts: any[] = [], opts: any = {}) {
  const axes = computePlayerFiveAxes(state, arts, opts);
  const overallScore = overallScoreFromAxes(axes);
  const overall = realmFromScore(overallScore);
  const axisRealms = {} as Record<string, RealmStep>;
  for (const k of AXIS_KEYS) axisRealms[k] = realmFromScore(axes[k]);
  const lightnessProfile = lightnessJumpProfile(axes.lightness);
  return { axes, axisRealms, overallScore, overall, lightnessProfile };
}

// ---------- 경공 도약 프로필 (Stage 2: 24기둥 하늘 나선 매화장이 쓴다) ----------
// 실제 게임 물리(rules.js·lightness.ts 미러): 중력 18 · 도약 초속 9.5 · 대시 도약 11.5 · 이동 5.5.
export const JUMP_PHYSICS = { gravity: 18, leapVel: 9.5, dashLeapVel: 11.5, moveSpeed: 5.5 } as const;
export const JUMP_VEL_SCALE_MAX = 2.55;   // 현경 완숙(점수 100)에서 도약 초속 배율
export const MOVE_SPEED_SCALE_MAX = 1.75; // 현경 완숙(점수 100)에서 수평 이동 배율
// 도약 배율이 오르기 시작하는 연속 축 좌표 t = (연속단계-1)/4. t=0.8 은 점수 12(범인 후기 경계).
// → 점수 0..12(범인 초입~중기)는 도약 배율 정확히 1.0 (1일차 이동·기존 1~8번 기둥 그대로).
export const JUMP_RISE_START_T = 0.8;
export const MAX_AXIS_T = (TOTAL_RANKS - 1) / SUB_REALM_COUNT; // 8.75

// 2026-12-30 Stage 3(소림 24기둥 순수 물리 하늘 나선 · ~61.6m): 잠금 장치 없이 높이·거리만으로 오르는 매끄러운 곡선.
//   · t = 대경지 좌표(범인 0~1, 입문 1~2, …, 현경 8~8.75). 대경지 안에서는 선형으로 완만히, 문턱(정수 t)에서 작게 상승.
//   · 범인(t≤0.8 = 점수 ≤12)은 정확히 1.000 — 1일차 이동·기존 1~8번 기둥 체감은 그대로.
//   · 문턱 배율이 1.115 → 1.275 → 1.379 → 1.503 → 1.637 → 1.772 → 1.907 → 2.044 로 매끄럽게 오른다.
//     각 문턱 쌍의 높이·거리는 '아래 대경지 최대 도약 정점 + 0.55m' 보다 살짝 높고 '그 대경지 초입 정점 + 0.55m' 안에 들어온다
//     (tests/plum-climb.test.ts 가 8개 문턱 전부 실제 물리 시뮬레이션으로 검증한다).
//   · 현경 완숙(점수 100)은 정확히 2.55(정점 16.30m) — 현경 구간에서 2.044→2.55 로 크게 솟아 '현경의 위엄'을 남긴다.
export const JUMP_REALM_ENTRY_SCALE: ReadonlyArray<number> = [1.0, 1.115, 1.275, 1.379, 1.503, 1.637, 1.772, 1.907, 2.044];
export const JUMP_REALM_PEAK_SCALE: ReadonlyArray<number> = [1.005, 1.208, 1.312, 1.436, 1.570, 1.705, 1.840, 1.977, 2.55];
/** 대경지 좌표 t(0..8.75) → 도약 초속 배율(반올림 전). */
export function jumpVelScaleAt(t: number): number {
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

export interface LightnessJumpProfile {
  lightness: number;
  realm: RealmStep;
  majorIndex: number;
  colorTier: number;
  colorKey: string;
  colorName: string;
  hex: string;
  jumpVelScale: number;
  moveSpeedScale: number;
  leapVel: number;
  dashLeapVel: number;
  moveSpeed: number;
  maxReachableHeight: number;     // 일반 도약 정점 높이(m)
  maxReachableGap: number;        // 일반 도약 체공 중 수평 도달 거리(m)
  dashLeapHeight: number;         // 경공 대시 중 도약 정점 높이(m)
  dashLeapGap: number;            // 경공 대시 중 도약 수평 도달 거리(m)
  airTime: number;                // 일반 도약 체공 시간(초)
}

const round4 = (v: number): number => Math.round(v * 10000) / 10000;

/** 경공 점수(0..100) → 도약 배율·도달 높이/거리·기둥 색 등급(0..8). */
export function lightnessJumpProfile(lightnessScore: number): LightnessJumpProfile {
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
