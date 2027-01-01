// plum-climb.js — 소림 매화장(梅花樁) 실제 경공 등반 코스: 순수 기하·도약 사거리·상태 기계
// 2026-12-30 Stage 1: 소림사 매화장 기둥을 실제로 점점 높아지는 8기둥 경공 등반 코스로 교체.
// 2026-12-30 Stage 2: 8기둥 → 24기둥 '하늘 나선'(범인 1~8 → 현경 23~24, ~34m).
// 2026-12-30 Stage 3: **잠금 장치 0% — 순수 물리 하늘 나선**(~61.6m).
//   · 9~24번 하늘 기둥에는 어떤 경지 잠금(minMajor·platformLockTier)도 없다. 24개 기둥 전부가
//     진짜 발판이고, 물리적으로 닿으면(대시 도약으로 한 칸 앞을 잡는 짜릿함 포함) 그대로 선다.
//     모자라면 발판을 뚫지 않고 그 앞에서 그대로 떨어진다.
//   · 높이 단차(Δh)와 수평 거리가 쌍 k(1..8)마다 **엄격히 증가**한다 — 예전 8→9(+4.50m) ↔ 10→11(+2.50m) 같은
//     역행 절벽이 없다: 3.25 → 4.15 → 4.80 → 5.65 → 6.65 → 7.75 → 8.95 → 10.25m.
//   · 수평 거리(중심 간)도 3.04 → 3.86 → 4.46 → 5.06 → 5.66 → 6.26 → 6.85 → 7.45m 로 나선이 하늘로 퍼진다.
//
// THREE·S·DOM 없음 → 노드 테스트(tests/plum-climb.test.ts)에서 그대로 검증한다.
// 소림 24기둥 하늘 나선의 기하·상태 기계가 여기 있다. 다른 9개 거점의 낮은 8기둥도
// 같은 상태 기계를 sequential 모드로 써서 실제로 차례로 밟아야만 완주한다.
//
// ── 구조 ──────────────────────────────────────────────────────────────
//  · 1~8번 기둥(범인, 나무·금테): Stage 1 그대로 — 0.50→4.45m, 반경 0.7(8번만 0.95), 지면 나무 기둥.
//    8번 기둥 동쪽 림에 1차 '범인 승종(동종)'.
//  · 9~24번 기둥(하늘 기둥, 8대 경지 × 2기둥): 구름 위에 떠 있는 연꽃 발판(지면 충돌체 없음 → 마당 바닥·궁도 사대를 막지 않는다).
//    각 쌍의 색 = Stage 1 realm.js MAJOR_REALMS[colorTier].hex (쪽빛·비취·호박·홍옥·자수정·월광·황금·성광).
//    24번 기둥(현경, 61.58m, 반경 1.30)에 2차 '천상 현경 승종' + 구름 고리.
//  · 쌍 k(1..8)의 첫 기둥(9,11,13,…,23번)은 문턱 기둥 — 높이·거리가 쌍 k 대경지의 도약력에 맞춰져 있다.
//    아래 대경지 k-1 의 최대(그 경지 끝) 일반 도약 정점 + 착지 여유 0.55m 로도 Δh[k] 에 닿지 않고,
//    대경지 k 초입의 일반 도약이면 여유 있게 내려앉는다 (realm.js lightnessJumpProfile 의 매끄러운 곡선).
//  · 대시 도약(11.5m/s)은 같은 배율에서 정점이 1.465배라, 낮은 경지가 한 쌍 앞(1 계단)까지는 짜릿하게 손을 뻗을 수 있다.
//    하지만 그보다 두 쌍 앞(문턱 k+1)을 한 번의 도약으로 건너뛰지는 못한다 — 8개 쌍 전부 실제 시뮬레이션으로 검증.
//
// 좌표: 매화장 마당 중심 기준 로컬(x 동, z 남). h 는 마당 baseY 기준 상대 높이(m).
// 실제 게임 물리(collision-core.js·rules.js·sim.js)와 같은 수치:
//   · 중력 18 m/s² · 도약 초속 9.5 m/s (경공 대시 중 도약 11.5) × 경지 배율 (realm.js lightnessJumpProfile)
//   · 공중에서도 수평 이동 5.5 m/s × 경지 배율 · 한 틱 1/30초 (오일러: vy -= g·dt, y += vy·dt)
//   · 착지 판정: 발판 윗면이 발끝 높이 + 0.55m 안이면 그 위에 내려선다 (GROUND_STEP_MAX)
//   · STEP_UP 0.42m 아래 단차는 걸어서 올라간다 → 기둥 높이 차는 반드시 이보다 커야 한다(모든 단차 ≥ 0.50m).

import { MAJOR_REALMS } from "./realm.js";

export const PLUM_CLIMB_HUBS = ["shaolin"];

/** 소림 매화장이 실제 등반 코스(climb)인 거점인가. */
export function isPlumClimbHub(hubId) {
  return PLUM_CLIMB_HUBS.includes(hubId);
}

export const PLUM_JUMP = {
  gravity: 18,        // rules.GRAVITY
  leapVel: 9.5,       // rules.LEAP_VEL (도약)
  dashLeapVel: 11.5,  // rules.DASH_LEAP_VEL (경공 대시 중 도약)
  moveSpeed: 5.5,     // rules.MOVE_SPEED (공중 이동도 같은 속도)
  stepUp: 0.42,       // collision-core.STEP_UP — 이보다 낮으면 걸어서 올라간다
  playerRadius: 0.42, // sim.js resolveCollidersSwept 반경
  tickDt: 1 / 30,     // rules.FIXED_DT
};

export const PLUM_CLIMB_POLE_R = 0.7;      // 일반 기둥(1~7·하늘 기둥) 착지 발판 반경 (정사각 collider 반폭, 1.4×1.4m)
export const PLUM_CLIMB_BELL_DECK_R = 0.95; // 8번 범인 승종 발판 반경 (1.9×1.9m)
export const PLUM_CLIMB_SUMMIT_R = 1.30;    // 24번 천상 현경 승종 발판 반경 (2.6×2.6m)

// 1~8번: Stage 1 그대로 (범인, 나무·금테).
const BEOMIN_POLES = [
  { lx: -4.65, lz: 3.55, h: 0.50, r: PLUM_CLIMB_POLE_R },
  { lx: -6.38, lz: 1.99, h: 1.00, r: PLUM_CLIMB_POLE_R },
  { lx: -6.66, lz: -0.27, h: 1.55, r: PLUM_CLIMB_POLE_R },
  { lx: -5.41, lz: -2.13, h: 2.15, r: PLUM_CLIMB_POLE_R },
  { lx: -3.28, lz: -2.70, h: 2.75, r: PLUM_CLIMB_POLE_R },
  { lx: -1.35, lz: -1.75, h: 3.35, r: PLUM_CLIMB_POLE_R },
  { lx: -0.53, lz: 0.19, h: 3.90, r: PLUM_CLIMB_POLE_R },
  { lx: -1.17, lz: 2.16, h: 4.45, r: PLUM_CLIMB_BELL_DECK_R, tierBell: true },
];

// 9~24번: 하늘 나선 16기둥 (Stage 3 순수 물리, 61.58m).
// 등각 나선(한 걸음 60°, 반지름 3.40m 에서 0.30m 씩 퍼짐) — 8번 기둥에서 이어 반시계로 감아 오르며,
// 중심 간 거리가 3.04 → 7.45m 로 매끄럽게 벌어지고 바닥 포장(20×18m · 반폭 10×9m) 안에 든다.
// 쌍 k(1..8): 9·10=입문(쪽빛) … 23·24=현경(성광). 첫 기둥(홀수 번호)이 그 대경지의 문턱(gate)이다.
// 문턱 Δh: 3.25 → 4.15 → 4.80 → 5.65 → 6.65 → 7.75 → 8.95 → 10.25m (엄격히 증가).
// 쌍 안쪽 Δh: 0.60 → 0.62 → 0.65 → 0.68 → 0.72 → 0.76 → 0.80 → 0.85m (걸어서 못 오른다 > 0.55).
const SKY_POLES_RAW = [
  { lx: -3.399, lz: 0.092, h: 7.70 },   // 9  입문 1 (문턱 Δh 3.25)
  { lx: -1.936, lz: -3.153, h: 8.30 },  // 10 입문 2
  { lx: 1.905, lz: -3.517, h: 12.45 },  // 11 삼류 1 (문턱 Δh 4.15)
  { lx: 4.298, lz: -0.117, h: 13.07 },  // 12 삼류 2
  { lx: 2.407, lz: 3.920, h: 17.87 },   // 13 이류 1 (문턱 Δh 4.80)
  { lx: -2.334, lz: 4.309, h: 18.52 },  // 14 이류 2
  { lx: -5.198, lz: 0.141, h: 24.17 },  // 15 일류 1 (문턱 Δh 5.65)
  { lx: -2.878, lz: -4.687, h: 24.85 }, // 16 일류 2
  { lx: 2.762, lz: -5.100, h: 31.50 },  // 17 절정 1 (문턱 Δh 6.65)
  { lx: 6.098, lz: -0.166, h: 32.22 },  // 18 절정 2
  { lx: 3.349, lz: 5.454, h: 39.97 },   // 19 초절정 1 (문턱 Δh 7.75)
  { lx: -3.191, lz: 5.891, h: 40.73 },  // 20 초절정 2
  { lx: -6.997, lz: 0.190, h: 49.68 },  // 21 화경 1 (문턱 Δh 8.95)
  { lx: -3.820, lz: -6.220, h: 50.48 }, // 22 화경 2
  { lx: 3.620, lz: -6.683, h: 60.73 },  // 23 현경 1 (문턱 Δh 10.25)
  { lx: 7.897, lz: -0.215, h: 61.58, r: PLUM_CLIMB_SUMMIT_R, summit: true }, // 24 현경 2 (천상 승종)
];

export const PLUM_CLIMB_POLES = [
  ...BEOMIN_POLES.map((p) => ({
    ...p, tier: 0, sky: false,
    summit: false, hex: MAJOR_REALMS[0].hex, colorName: MAJOR_REALMS[0].colorName,
    majorName: MAJOR_REALMS[0].name,
  })),
  ...SKY_POLES_RAW.map((p, j) => {
    const tier = 1 + Math.floor(j / 2); // 1..8
    const first = j % 2 === 0;          // 쌍의 첫 기둥 = 문턱
    const m = MAJOR_REALMS[tier];
    return {
      r: PLUM_CLIMB_POLE_R, summit: false, ...p,
      tier, gate: first, sky: true,
      hex: m.hex, colorName: m.colorName, majorName: m.name,
    };
  }),
];
export const PLUM_CLIMB_BEOMIN_COUNT = 8;
export const PLUM_CLIMB_SKY_START_INDEX = 8;
export const PLUM_CLIMB_TIER_BELL_INDEX = 7;           // 8번 기둥: 1차 범인 승종(동종)
export const PLUM_CLIMB_SUMMIT_INDEX = PLUM_CLIMB_POLES.length - 1; // 23 = 24번 기둥: 천상 현경 승종
export const PLUM_CLIMB_HEIGHT = PLUM_CLIMB_POLES[PLUM_CLIMB_SUMMIT_INDEX].h; // 61.58m

// 1차 범인 승종(동종): 8번 기둥 동쪽 림 위 (충돌체 없음 → 착지를 막지 않는다).
// dlx 0.86 < 발판 반경 0.95 라 승종 바로 아래 발판을 밟고 설 수 있고, hitRadius 0.80 안에서
// 발판을 걸어가면 링이 울린다.
export const PLUM_CLIMB_BELL = {
  dlx: 0.86, dlz: 0,
  heightAboveDeck: 1.28,
  hitRadius: 0.80,
};
// 2차 천상 현경 승종(백금 성광 종): 24번 기둥(반경 1.30m) 동쪽 림 위. dlx 0.95 > hitRadius 0.90 이라
// 발판 한가운데는 아직 완주가 아니고, 승종 쪽으로 반걸음 다가가면 우러러 울린다.
export const PLUM_CLIMB_SKY_BELL = {
  dlx: 0.95, dlz: 0,
  heightAboveDeck: 1.42,
  hitRadius: 0.90,
};
// 지면 "도착" 표석(8번 기둥 아래 남쪽) — 기존 도착 표석을 범인 승종 아래로 옮긴 자리
export const PLUM_CLIMB_FINISH_MARKER = { lx: -1.17, lz: 3.75 };
// 이 반경(마당 중심 기준) 안 바닥 착지는 낙하 체력 피해 없음 — 경공 등반장 전체
// (61.58m 정상 발판 모서리까지 가장 먼 모서리가 ~9.32m < 9.5m)
export const PLUM_CLIMB_SAFE_RADIUS = 9.5;

/** 스펙의 로컬 기둥 → 월드 좌표. h 는 발판 윗면의 월드 높이. */
export function climbPoleWorld(pole, cx, cz, by = 0) {
  return {
    x: cx + pole.lx, z: cz + pole.lz, h: by + pole.h, r: pole.r,
    summit: !!pole.summit, tierBell: !!pole.tierBell, sky: !!pole.sky,
    tier: pole.tier ?? 0, gate: !!pole.gate,
    hex: pole.hex, colorName: pole.colorName, majorName: pole.majorName,
  };
}

/** 매화장 마당(cx, cz, baseY) 기준 코스 월드 데이터. */
export function climbCourseWorld({ cx, cz, by = 0 }) {
  const poles = PLUM_CLIMB_POLES.map((p, i) => ({ ...climbPoleWorld(p, cx, cz, by), index: i }));
  const sb = poles[PLUM_CLIMB_SUMMIT_INDEX];
  const tb = poles[PLUM_CLIMB_TIER_BELL_INDEX];
  const bell = {
    x: sb.x + PLUM_CLIMB_SKY_BELL.dlx, z: sb.z + PLUM_CLIMB_SKY_BELL.dlz,
    y: sb.h + PLUM_CLIMB_SKY_BELL.heightAboveDeck,
    hitRadius: PLUM_CLIMB_SKY_BELL.hitRadius, deckY: sb.h, index: PLUM_CLIMB_SUMMIT_INDEX,
  };
  const tierBell = {
    x: tb.x + PLUM_CLIMB_BELL.dlx, z: tb.z + PLUM_CLIMB_BELL.dlz,
    y: tb.h + PLUM_CLIMB_BELL.heightAboveDeck,
    hitRadius: PLUM_CLIMB_BELL.hitRadius, deckY: tb.h, index: PLUM_CLIMB_TIER_BELL_INDEX,
  };
  return {
    cx, cz, baseY: by, poles, bell, tierBell, safeRadius: PLUM_CLIMB_SAFE_RADIUS,
    tierBellIndex: PLUM_CLIMB_TIER_BELL_INDEX, summitIndex: PLUM_CLIMB_SUMMIT_INDEX,
  };
}

// ---------- 안내 문구 (잠금 없음 · 비차단 도움말) ----------
/** HUD 필 꼬리 — 다음 기둥이 지금 경지보다 높은 대경지의 문턱이면 그 색·이름을 알려 준다.
 *  예: 범인(0)이 8번을 밟으면 "쪽빛(입문) 기둥". 잠금이 아니라 다음 목표 안내일 뿐이다. */
export function climbNextHint(tier, poles, reached) {
  if (!Array.isArray(poles) || !poles.length) return "";
  const last = poles.length - 1;
  const idx = Math.min(last, Math.max(0, (reached ?? -1) + 1));
  const p = poles[idx];
  if (!p) return "";
  const need = Number(p.tier ?? 0);
  const have = Number.isFinite(tier) ? tier : 0;
  if (need <= have) return "";
  const m = MAJOR_REALMS[need] || MAJOR_REALMS[0];
  return `${m.colorName}(${m.name}) 기둥`;
}

/** 다음 기둥에 닿지 못하고 떨어질 때의 순수 물리 안내 — 잠금이 아니라 "높이·거리가 모자란다"는 사실만 말한다. */
export function climbShortfallMessage(pole, tier) {
  if (!pole) return "";
  const need = Number(pole.tier ?? 0);
  const have = Number.isFinite(tier) ? tier : 0;
  const m = MAJOR_REALMS[need] || MAJOR_REALMS[0];
  return need > have
    ? `☁️ 아직 거리가 닿지 않는다 — 다음은 ${m.colorName}(${m.name}) 기둥`
    : `☁️ 아직 거리가 닿지 않는다 — ${m.colorName}(${m.name}) 기둥`;
}

// ---------- 도약 물리: 한 번의 도약으로 다음 발판에 닿는가 ----------
/** 도약 포물선: 최고 높이(m)와 총 체공 시간(초). */
export function jumpProfile(vy = PLUM_JUMP.leapVel, gravity = PLUM_JUMP.gravity) {
  return { apex: (vy * vy) / (2 * gravity), airTime: (2 * vy) / gravity };
}

/** dh(m) 더 높은 발판에 내려앉기까지의 체공 시간(초). 최고 높이에 못 미치면 null. */
export function airTimeToHeight(dh, vy = PLUM_JUMP.leapVel, gravity = PLUM_JUMP.gravity) {
  const disc = vy * vy - 2 * gravity * dh;
  if (!(disc >= 0)) return null;
  return (vy + Math.sqrt(disc)) / gravity;
}

/**
 * 도약 한 번(vy)으로 수평 거리 dist(m)·높이 차 dh(m)인 발판에 닿을 수 있는가.
 * · 반환의 margin = 같은 체공 시간에 공중 이동으로 더 갈 수 있는 수평 거리(m).
 * · 실제 착지 판정은 발끝 +0.55m(GROUND_STEP_MAX) 안의 발판 윗면을 받아 준다 →
 *   물리적으로 닿는 최대 높이는 apex + landTolerance. (opts.landTolerance 기본 0.55)
 * · 참고: 실제 게임 틱(1/30초 오일러)의 정점은 연속 공식 apex 보다 약 vy·dt/2 (0.16~0.19m) 낮다.
 *   테스트는 실제 틱 시뮬레이션(leapTo)으로 그 차이까지 검증한다.
 */
export function jumpReach(dh, dist, opts = {}) {
  const vy = opts.vy ?? PLUM_JUMP.leapVel;
  const gravity = opts.gravity ?? PLUM_JUMP.gravity;
  const speed = opts.speed ?? PLUM_JUMP.moveSpeed;
  const tol = opts.landTolerance ?? 0.55;
  const effDh = Math.max(0, dh - tol);
  const t = airTimeToHeight(effDh, vy, gravity);
  if (t === null) return { ok: false, airTime: null, reach: 0, margin: -Infinity };
  const reach = speed * t;
  return { ok: reach >= dist, airTime: t, reach, margin: reach - dist };
}

/**
 * 연속된 발판(지면 → 1번 → … → 정상)의 도약 사거리 보고서.
 * 각 항목: { from, to, dh, centerDist, edgeGap, airTime, reach, margin }
 *  · from = -1 은 지면(0m)에서 1번 기둥으로 가는 첫 도약(시발점→1번 거리 기준).
 *  · opts.vy / opts.speed 로 그 경지의 도약력(lightnessJumpProfile)을 넘길 수 있다.
 */
export function climbReachReport(poles = PLUM_CLIMB_POLES, opts = {}) {
  const out = [];
  const stepUp = opts.stepUp ?? PLUM_JUMP.stepUp;
  let prev = null;
  for (let i = 0; i < poles.length; i++) {
    const p = poles[i];
    if (i === 0) {
      const fromStart = opts.startDist ?? 1.63; // 시발점(-5.8,4.7)→1번 기둥(-4.65,3.55)
      const r = jumpReach(p.h, fromStart, opts);
      out.push({ from: -1, to: 0, dh: p.h, centerDist: fromStart,
        edgeGap: fromStart - p.r, needsJump: p.h > stepUp, ...r });
    } else {
      const d = Math.hypot(p.lx - prev.lx, p.lz - prev.lz);
      const dh = p.h - prev.h;
      const r = jumpReach(dh, d, opts);
      out.push({ from: i - 1, to: i, dh, centerDist: d,
        edgeGap: d - prev.r - p.r, needsJump: dh > stepUp, ...r });
    }
    prev = p;
  }
  return out;
}

// ---------- 등반 상태 기계 (순수) ----------
// 활성 런: { active, elapsedMs, current, reached, via, tierBellRung }
//   current : 지금 발로 서 있는 기둥 인덱스(공중이면 -1)
//   reached : 이번 도전에서 밟은 가장 높은 기둥 인덱스 (-1 이면 아직 1번 전)
//   elapsedMs: 실제 경과 시간(게임 루프 dt 누적 → 메뉴/탭 전환 시 자연히 멈춘다)
//   tierBellRung: 이번 도전에서 1차 범인 승종(8번 기둥 동종)을 울렸는가
export function idleClimbState() {
  return { active: false, elapsedMs: 0, current: -1, reached: -1, via: null, tierBellRung: false };
}

/** 지점 상호작용으로 도전 시작 (타이머는 지금부터). 1번 기둥에 바로 내려앉으면 자유 등반 시작. */
export function startClimbRun(run, via = "station") {
  return { active: true, elapsedMs: 0, current: -1, reached: -1, via, tierBellRung: false };
}

/** 지금 눈으로 찾아야 할 다음 기둥 인덱스 (없으면 1번 기둥 = 0). */
export function climbTargetIndex(run, count = PLUM_CLIMB_POLES.length) {
  const last = Math.max(0, count - 1);
  if (!run || !run.active) return 0;
  return Math.min(last, Math.max(0, run.reached + 1));
}

/** 기둥별 시각 상태: "next"(다음 목표 금빛) | "done"(밟은 기둥 옥빛) | "idle". */
export function climbPoleVisualState(run, index, count = PLUM_CLIMB_POLES.length) {
  if (!run || !run.active) return index === 0 ? "next" : "idle";
  const target = climbTargetIndex(run, count);
  if (index < target) return "done";
  if (index === target) return "next";
  return "idle";
}

/**
 * 한 틱 진행. 원본을 바꾸지 않고 { run, events } 를 돌려준다.
 * frame: {
 *   dtMs, grounded, downed, x, y, z, tier (플레이어 경공 대경지 0..8, 기본 0 — 승종 완주 구분에만 쓴다),
 *   onFloor (발이 바닥에 닿음), inZone (코스 마당 안),
 *   poles: [{ x, z, h, r, tier, summit, tierBell }],
 *   bell: 천상 현경 승종 { x, z, hitRadius } · tierBell: 범인 승종 { x, z, hitRadius },
 *   sequential: 낮은 매화장처럼 다음 기둥을 건너뛰어 밟아도 진행으로 치지 않는다.
 * }
 * events:
 *   { type:"started", via, index } · { type:"landed", index, reached }
 *   { type:"progress", index, reached } · { type:"summit", index }
 *   { type:"tierBell", index:7, tier:0 }  ← 범인 이상 플레이어가 8번 동종을 스쳐 울림 (런 계속)
 *   { type:"finished", ms, tier, index }  ← tier 0: 범인 승종(8번) / tier 8: 천상 현경 승종(24번)
 *   { type:"fell", reached } · { type:"cancelled" }
 * 잠금 없음: 24개 기둥 모두 실제 착지 판정 대상이다 (물리적으로 서면 그대로 기록된다).
 */
export function stepClimbRun(run, frame) {
  let st = run && run.active ? { ...run } : idleClimbState();
  if (run && run.active && st.tierBellRung == null) st.tierBellRung = false;
  const events = [];
  const poles = Array.isArray(frame?.poles) ? frame.poles : [];
  const N = poles.length;
  const dtMs = Number.isFinite(frame?.dtMs) ? Math.max(0, frame.dtMs) : 0;
  if (!N) return { run: idleClimbState(), events };
  const tier = Number.isFinite(frame?.tier) ? Math.max(0, Math.floor(frame.tier)) : 0;

  // 쓰러짐·코스 밖 이탈 → 조용히 취소
  if (frame.downed || (st.active && frame.inZone === false)) {
    return { run: idleClimbState(), events: st.active ? [{ type: "cancelled" }] : [] };
  }

  if (st.active) st.elapsedMs += dtMs;

  // 착지 판정: 발이 기둥 플랫폼(정사각 박스) 위에 있고, 발 높이가 발판 윗면과 맞을 때.
  // 순수 물리 — 경지 잠금은 없다. 물리 쪽(physics.groundHeight)이 실어 준 발 높이를 그대로 믿는다.
  let land = -1;
  if (frame.grounded) {
    for (let i = 0; i < N; i++) {
      const p = poles[i];
      if (Math.abs(frame.y - p.h) <= 0.08 &&
          Math.abs(frame.x - p.x) <= p.r && Math.abs(frame.z - p.z) <= p.r) {
        land = i; break;
      }
    }
  }

  // 비활성: 1번 기둥에 직접 내려앉으면 자유 등반 시작 (타이머 0부터)
  if (!st.active) {
    if (land === 0) {
      st = { active: true, elapsedMs: 0, current: 0, reached: 0, via: "free", tierBellRung: false };
      events.push({ type: "started", via: "free", index: 0 });
      events.push({ type: "landed", index: 0, reached: 0 });
      events.push({ type: "progress", index: 0, reached: 0 });
    }
    return { run: st, events };
  }

  // 활성: 착지한 기둥 기록. 뒤로 내려가거나 아래 기둥을 밟아도 벌점 없음.
  // 위 기둥을 건너뛰어 바로 밟아도 된다 — 물리적으로 닿았다면 그게 실력이다.
  st.current = land;
  if (land >= 0) {
    if (frame.sequential && land > st.reached + 1) {
      // 낮은 매화장은 여덟 기둥을 차례로 밟는 코스다. 마지막 기둥에 바로 뛰어올라도
      // 앞 기둥을 밟지 않았으면 진행·완주로 치지 않는다.
      if (land !== run?.current) events.push({ type: "skipped", index: land, reached: st.reached });
    } else if (land > st.reached) {
      st.reached = land;
      events.push({ type: "landed", index: land, reached: st.reached });
      events.push({ type: "progress", index: land, reached: st.reached });
      if (poles[land]?.summit) events.push({ type: "summit", index: land });
    } else if (land !== run?.current) {
      events.push({ type: "landed", index: land, reached: st.reached });
    }
  }

  // 1차 범인 승종(8번 기둥 동종): 발판 위에서 승종 반경 안에 들어오면 울린다.
  //  · 범인(tier 0): 여기서 완주 — 실제 ms 로 finished(tier 0), 런 종료.
  //  · 입문 이상: '범인 승종' 을 스쳐 울린 뒤 런은 계속된다(하늘 나선으로 이어 오른다).
  const tierIdx = poles.findIndex((p) => p.tierBell);
  if (tierIdx >= 0 && land === tierIdx && frame.tierBell) {
    const d = Math.hypot(frame.x - frame.tierBell.x, frame.z - frame.tierBell.z);
    if (d <= frame.tierBell.hitRadius) {
      if (tier <= 0) {
        const ms = Math.max(1, Math.round(st.elapsedMs));
        events.push({ type: "finished", ms, tier: 0, index: tierIdx });
        return { run: idleClimbState(), events };
      }
      if (!st.tierBellRung) {
        st.tierBellRung = true;
        events.push({ type: "tierBell", index: tierIdx, tier: 0 });
      }
    }
  }

  // 2차 천상 현경 승종(24번 기둥): 정상 발판에 서서 승종(수평 반경)을 터치 → 완주
  const summitIdx = poles.findIndex((p) => p.summit);
  const topIdx = summitIdx >= 0 ? summitIdx : N - 1;
  if (land === topIdx && frame.bell) {
    const d = Math.hypot(frame.x - frame.bell.x, frame.z - frame.bell.z);
    if (d <= frame.bell.hitRadius) {
      const ms = Math.max(1, Math.round(st.elapsedMs));
      events.push({ type: "finished", ms, tier: poles[topIdx]?.tier ?? 8, index: topIdx });
      return { run: idleClimbState(), events };
    }
  }

  // 낮은 매화장(승종 없음): 마지막 기둥까지 차례로 밟으면 그 자리에서 완주다.
  if (tierIdx < 0 && summitIdx < 0 && land === N - 1 && st.reached === N - 1) {
    const ms = Math.max(1, Math.round(st.elapsedMs));
    events.push({ type: "finished", ms, tier: 0, index: N - 1 });
    return { run: idleClimbState(), events };
  }

  // 낙하: 1번 기둥 이상을 밟은 뒤 바닥에 내려오면 즉시 초기화 (체력 피해·쓰러짐 없음)
  if (st.reached >= 0 && frame.onFloor) {
    events.push({ type: "fell", reached: st.reached });
    return { run: idleClimbState(), events };
  }

  return { run: st, events };
}
