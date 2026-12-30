// plum-climb.js — 소림 매화장(梅花樁) 실제 경공 등반 코스: 순수 기하·도약 사거리·상태 기계
// 2026-12-30 Stage 1: 소림사 매화장 기둥을 실제로 점점 높아지는 8기둥 경공 등반 코스로 교체.
// 2026-12-30 Stage 2: 8기둥 → 24기둥 '하늘 나선'(범인 1~8 → 현경 23~24, ~34m).
//
// THREE·S·DOM 없음 → 노드 테스트(tests/plum-climb.test.ts)에서 그대로 검증한다.
// 이 파일은 소림(shaolin) 매화장 전용 옵트인(`courtyard` 요소의 `climb: true`)에만 쓰인다.
// 다른 9개 거점의 매화장은 기존 낮은 발판(courtyard-kits-spec.PLUM_POLES) 그대로다.
//
// ── 구조 ──────────────────────────────────────────────────────────────
//  · 1~8번 기둥(범인, 나무·금테): Stage 1 그대로 — 0.50→4.45m, 반경 0.7(8번만 0.95), 지면 나무 기둥.
//    8번 기둥 동쪽 림에 1차 '범인 승종(동종)'.
//  · 9~24번 기둥(하늘 기둥, 8대 경지 × 2기둥): 구름 위에 떠 있는 발판(지면 충돌체 없음 → 마당 바닥·궁도 사대를 막지 않는다).
//    각 쌍의 색 = Stage 1 realm.js MAJOR_REALMS[colorTier].hex (쪽빛·비취·호박·홍옥·자수정·월광·황금·성광).
//    24번 기둥(현경, 34.00m, 반경 1.30)에 2차 '천상 현경 승종' + 구름 고리.
//  · 쌍 k(1..8)의 첫 기둥(9,11,13,…,23번)은 `minMajor = k` 로 잠긴다 — 경공 경지가 그 대경지에 못 미치면
//    발판의 기운이 밀쳐 낸다(물리: physics.groundHeight skip + 상태 기계 착지 거부).
//  · 8→9번 문턱(Δh 4.50m)은 범인이 대시 도약으로도 물리적으로 닿지 못한다:
//    범인 최대(배율 1.015) 대시 도약 정점 3.784m + 착지 허용 0.55m = 4.334m < 4.50m.
//    입문 초입(배율 1.345, 정점 4.535m)은 여유 있게 넘는다.
//
// 좌표: 매화장 마당 중심 기준 로컬(x 동, z 남). h 는 마당 baseY 기준 상대 높이(m).
// 실제 게임 물리(collision-core.js·rules.js·sim.js)와 같은 수치:
//   · 중력 18 m/s² · 도약 초속 9.5 m/s (경공 대시 중 도약 11.5) × 경지 배율 (realm.js lightnessJumpProfile)
//   · 공중에서도 수평 이동 5.5 m/s × 경지 배율 · 한 틱 1/30초
//   · 착지 판정: 발판 윗면이 발끝 높이 + 0.55m 안이면 그 위에 내려선다 (GROUND_STEP_MAX)
//   · STEP_UP 0.42m 아래 단차는 걸어서 올라간다 → 기둥 높이 차는 반드시 이보다 커야 한다(모든 단차 ≥ 0.50m).

import { MAJOR_REALMS } from "./realm.js?v=202612302380";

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

// 9~24번: 하늘 나선 16기둥. 8번 기둥에서 이어 시계 반대 방향으로 감아 오르며, 반지름 2.46→6.0m 로
// 완만히 퍼진다(이웃 중심 간격 ~3.1m · 바닥 포장 16×14m 안 · 지면 소품과 겹침 없음).
// 쌍 k(1..8): 9·10=입문(쪽빛) … 23·24=현경(성광). 첫 기둥(홀수 번호)이 그 경지의 문턱(minMajor = k).
const SKY_POLES_RAW = [
  { lx: -2.62, lz: -0.55, h: 8.95 },  // 9  입문 1
  { lx: -0.56, lz: -2.84, h: 9.55 },  // 10 입문 2
  { lx: 2.41, lz: -1.99, h: 12.05 },  // 11 삼류 1
  { lx: 3.18, lz: 1.02, h: 12.65 },   // 12 삼류 2
  { lx: 1.16, lz: 3.37, h: 15.25 },   // 13 이류 1
  { lx: -1.95, lz: 3.24, h: 15.85 },  // 14 이류 2
  { lx: -3.92, lz: 0.82, h: 18.55 },  // 15 일류 1
  { lx: -3.56, lz: -2.28, h: 19.15 }, // 16 일류 2
  { lx: -1.17, lz: -4.29, h: 21.95 }, // 17 절정 1
  { lx: 1.96, lz: -4.24, h: 22.55 },  // 18 절정 2
  { lx: 4.36, lz: -2.22, h: 25.50 },  // 19 초절정 1
  { lx: 5.04, lz: 0.84, h: 26.10 },   // 20 초절정 2
  { lx: 3.82, lz: 3.73, h: 29.25 },   // 21 화경 1
  { lx: 1.17, lz: 5.43, h: 29.85 },   // 22 화경 2
  { lx: -1.97, lz: 5.43, h: 33.40 },  // 23 현경 1
  { lx: -4.66, lz: 3.78, h: 34.00, r: PLUM_CLIMB_SUMMIT_R, summit: true }, // 24 현경 2 (천상 승종)
];

export const PLUM_CLIMB_POLES = [
  ...BEOMIN_POLES.map((p) => ({
    ...p, tier: 0, minMajor: 0, sky: false,
    summit: false, hex: MAJOR_REALMS[0].hex, colorName: MAJOR_REALMS[0].colorName,
    majorName: MAJOR_REALMS[0].name,
  })),
  ...SKY_POLES_RAW.map((p, j) => {
    const tier = 1 + Math.floor(j / 2); // 1..8
    const first = j % 2 === 0;          // 쌍의 첫 기둥 = 대경지 문턱
    const m = MAJOR_REALMS[tier];
    return {
      r: PLUM_CLIMB_POLE_R, summit: false, ...p,
      tier, minMajor: tier, gate: first, sky: true,
      hex: m.hex, colorName: m.colorName, majorName: m.name,
    };
  }),
];
export const PLUM_CLIMB_BEOMIN_COUNT = 8;
export const PLUM_CLIMB_SKY_START_INDEX = 8;
export const PLUM_CLIMB_TIER_BELL_INDEX = 7;           // 8번 기둥: 1차 범인 승종(동종)
export const PLUM_CLIMB_SUMMIT_INDEX = PLUM_CLIMB_POLES.length - 1; // 23 = 24번 기둥: 천상 현경 승종
export const PLUM_CLIMB_HEIGHT = PLUM_CLIMB_POLES[PLUM_CLIMB_SUMMIT_INDEX].h; // 34.00m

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
export const PLUM_CLIMB_SAFE_RADIUS = 9.5;

/** 스펙의 로컬 기둥 → 월드 좌표. h 는 발판 윗면의 월드 높이. */
export function climbPoleWorld(pole, cx, cz, by = 0) {
  return {
    x: cx + pole.lx, z: cz + pole.lz, h: by + pole.h, r: pole.r,
    summit: !!pole.summit, tierBell: !!pole.tierBell, sky: !!pole.sky,
    tier: pole.tier ?? 0, minMajor: pole.minMajor ?? 0,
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

/** 이 기둥이 경공 경지 tier(대경지 0..8)에게 잠겨 있는가. */
export function climbPoleLocked(pole, tier) {
  const need = pole?.minMajor ?? 0;
  const have = Number.isFinite(tier) ? tier : 0;
  return need > have;
}

/** 기둥의 필요 대경지(0 이면 잠금 없음). */
export function climbPoleRequirement(pole) {
  return Math.max(0, pole?.minMajor ?? 0);
}

/** 다음 목표 기둥이 잠겨 있을 때의 안내 (HUD 필 꼬리) — 예: "쪽빛(입문) 기둥". */
export function climbNextLockHint(tier, poles, reached) {
  if (!Array.isArray(poles) || !poles.length) return "";
  const last = poles.length - 1;
  const idx = Math.min(last, Math.max(0, (reached ?? -1) + 1));
  const p = poles[idx];
  if (!p || !climbPoleLocked(p, tier)) return "";
  const m = MAJOR_REALMS[p.tier] || MAJOR_REALMS[0];
  return `${m.colorName}(${m.name}) 기둥`;
}

/** 잠긴 기둥에 막혔을 때 안내 문구. */
export function climbLockedMessage(tier, poles, reached) {
  if (!Array.isArray(poles) || !poles.length) return "";
  const last = poles.length - 1;
  const idx = Math.min(last, Math.max(0, (reached ?? -1) + 1));
  const p = poles[idx];
  if (!p || !climbPoleLocked(p, tier)) return "";
  const need = MAJOR_REALMS[p.tier] || MAJOR_REALMS[0];
  const cur = MAJOR_REALMS[Math.max(0, Math.min(MAJOR_REALMS.length - 1, Number.isFinite(tier) ? tier : 0))];
  return `☁️ 아직 이 구간은 경공 ${need.name} 경지가 필요합니다 — 현재 ${cur.name}`;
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
 *   dtMs, grounded, downed, x, y, z, tier (플레이어 경공 대경지 0..8, 기본 0),
 *   onFloor (발이 바닥에 닿음), inZone (코스 마당 안),
 *   poles: [{ x, z, h, r, tier, minMajor, summit, tierBell }],
 *   bell: 천상 현경 승종 { x, z, hitRadius } · tierBell: 범인 승종 { x, z, hitRadius },
 * }
 * events:
 *   { type:"started", via, index } · { type:"landed", index, reached }
 *   { type:"progress", index, reached } · { type:"summit", index }
 *   { type:"tierBell", index:7, tier:0 }  ← 범인 이상 플레이어가 8번 동종을 스쳐 울림 (런 계속)
 *   { type:"finished", ms, tier, index }  ← tier 0: 범인 승종(8번) / tier 8: 천상 현경 승종(24번)
 *   { type:"fell", reached } · { type:"cancelled" }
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
  // 경지가 모자라 잠긴 기둥은 밟을 수 없다 (물리 쪽도 physics.groundHeight 가 같은 잠금을 건너뛴다).
  let land = -1;
  if (frame.grounded) {
    for (let i = 0; i < N; i++) {
      const p = poles[i];
      if (climbPoleLocked(p, tier)) continue;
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
  // 위 기둥을 건너뛰어 바로 밟아도 된다(실력껏 — 단, 잠긴 기둥은 위에서 걸러졌다).
  st.current = land;
  if (land >= 0) {
    if (land > st.reached) {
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

  // 낙하: 1번 기둥 이상을 밟은 뒤 바닥에 내려오면 즉시 초기화 (체력 피해·쓰러짐 없음)
  if (st.reached >= 0 && frame.onFloor) {
    events.push({ type: "fell", reached: st.reached });
    return { run: idleClimbState(), events };
  }

  return { run: st, events };
}
