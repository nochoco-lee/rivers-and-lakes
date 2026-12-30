// plum-climb.js — 소림 매화장(梅花樁) 실제 경공 등반 코스: 순수 기하·도약 사거리·상태 기계
// 2026-12-30 사용자 요청: "소림사 매화장 기둥을 실제로 점점 높아지는 경공 등반 코스로 바꾸고,
// 진짜 발판 착지·낙하·실시간 타이머·꼭대기 깃발 터치 파일럿을 만들어 줘!"
//
// THREE·S·DOM 없음 → 노드 테스트(tests/plum-climb.test.ts)에서 그대로 검증한다.
// 이 파일은 소림(shaolin) 매화장 전용 옵트인(`courtyard` 요소의 `climb: true`)에만 쓰인다.
// 다른 9개 거점의 매화장은 기존 낮은 발판(courtyard-kits-spec.PLUM_POLES) 그대로다.
//
// 좌표: 매화장 마당 중심 기준 로컬(x 동, z 남). h 는 마당 baseY 기준 상대 높이(m).
// 배치: 시발점(남서)에서 시작해 시계 반대 방향으로 감아 오르는 3/4 나선 계단.
//   기둥마다 높이 차 0.50~0.60m (> STEP_UP 0.42 → 걸어서는 못 오르고 반드시 도약).
//   최고 정상 발판 4.45m · 정상 반경 0.95m(넓은 금빛 발판) · 승종(銅鐘)은 발판 동쪽 림.
//
// 실제 게임 물리(collision-core.js·rules.js·sim.js)와 같은 수치:
//   · 중력 18 m/s² · 도약 초속 9.5 m/s (경공 중 도약 11.5) → 최고 높이 2.507m, 체공 1.056s
//   · 공중에서도 수평 이동 5.5 m/s · 한 틱 1/30초
//   · STEP_UP 0.42m 아래 단차는 걸어서 올라간다 → 기둥 높이 차는 반드시 이보다 커야 한다.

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

export const PLUM_CLIMB_POLE_R = 0.7;    // 일반 기둥 착지 발판 반경 (정사각 collider 반폭, 1.4×1.4m)
export const PLUM_CLIMB_SUMMIT_R = 0.95; // 정상 발판 반경 (1.9×1.9m)
export const PLUM_CLIMB_POLES = [
  { lx: -4.65, lz: 3.55, h: 0.50, r: PLUM_CLIMB_POLE_R },
  { lx: -6.38, lz: 1.99, h: 1.00, r: PLUM_CLIMB_POLE_R },
  { lx: -6.66, lz: -0.27, h: 1.55, r: PLUM_CLIMB_POLE_R },
  { lx: -5.41, lz: -2.13, h: 2.15, r: PLUM_CLIMB_POLE_R },
  { lx: -3.28, lz: -2.70, h: 2.75, r: PLUM_CLIMB_POLE_R },
  { lx: -1.35, lz: -1.75, h: 3.35, r: PLUM_CLIMB_POLE_R },
  { lx: -0.53, lz: 0.19, h: 3.90, r: PLUM_CLIMB_POLE_R },
  { lx: -1.17, lz: 2.16, h: 4.45, r: PLUM_CLIMB_SUMMIT_R, summit: true },
];
export const PLUM_CLIMB_SUMMIT_INDEX = PLUM_CLIMB_POLES.length - 1;

// 정상 승종(銅鐘): 발판 동쪽 림 위에 매달려 있다 (충돌체 없음 → 착지를 막지 않는다).
// dlx 0.86 < 정상 반경 0.95 이라 승종 바로 아래 발판을 밟고 설 수 있고, hitRadius 0.80
// 안에서 발판을 걸어가면 완주가 된다.
export const PLUM_CLIMB_BELL = {
  dlx: 0.86, dlz: 0,
  heightAboveDeck: 1.28,
  hitRadius: 0.80,
};
// 지면 "도착" 표석(정상 기둥 아래 남쪽) — 기존 도착 표석을 승종 아래로 옮긴 자리
export const PLUM_CLIMB_FINISH_MARKER = { lx: -1.17, lz: 3.75 };
// 이 반경(마당 중심 기준) 안 바닥 착지는 낙하 체력 피해 없음 — 경공 등반장 전체
export const PLUM_CLIMB_SAFE_RADIUS = 9.5;

/** 스펙의 로컬 기둥 → 월드 좌표. h 는 발판 윗면의 월드 높이. */
export function climbPoleWorld(pole, cx, cz, by = 0) {
  return { x: cx + pole.lx, z: cz + pole.lz, h: by + pole.h, r: pole.r, summit: !!pole.summit };
}

/** 매화장 마당(cx, cz, baseY) 기준 코스 월드 데이터. */
export function climbCourseWorld({ cx, cz, by = 0 }) {
  const poles = PLUM_CLIMB_POLES.map((p) => climbPoleWorld(p, cx, cz, by));
  const s = poles[PLUM_CLIMB_SUMMIT_INDEX];
  const bell = {
    x: s.x + PLUM_CLIMB_BELL.dlx, z: s.z + PLUM_CLIMB_BELL.dlz,
    y: s.h + PLUM_CLIMB_BELL.heightAboveDeck,
    hitRadius: PLUM_CLIMB_BELL.hitRadius,
  };
  return { cx, cz, baseY: by, poles, bell, safeRadius: PLUM_CLIMB_SAFE_RADIUS };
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
 * margin = 같은 체공 시간에 공중 이동으로 더 갈 수 있는 수평 거리(m).
 */
export function jumpReach(dh, dist, opts = {}) {
  const vy = opts.vy ?? PLUM_JUMP.leapVel;
  const gravity = opts.gravity ?? PLUM_JUMP.gravity;
  const speed = opts.speed ?? PLUM_JUMP.moveSpeed;
  const t = airTimeToHeight(dh, vy, gravity);
  if (t === null) return { ok: false, airTime: null, reach: 0, margin: -Infinity };
  const reach = speed * t;
  return { ok: reach >= dist, airTime: t, reach, margin: reach - dist };
}

/**
 * 연속된 발판(지면 → 1번 → … → 정상)의 도약 사거리 보고서.
 * 각 항목: { from, to, dh, centerDist, edgeGap, airTime, reach, margin }
 *  · from = -1 은 지면(0m)에서 1번 기둥으로 가는 첫 도약(시발점→1번 거리 기준).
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
// 활성 런: { active, elapsedMs, current, reached, via }
//   current : 지금 발로 서 있는 기둥 인덱스(공중이면 -1)
//   reached : 이번 도전에서 밟은 가장 높은 기둥 인덱스 (-1 이면 아직 1번 전)
//   elapsedMs: 실제 경과 시간(게임 루프 dt 누적 → 메뉴/탭 전환 시 자연히 멈춘다)
export function idleClimbState() {
  return { active: false, elapsedMs: 0, current: -1, reached: -1, via: null };
}

/** 지점 상호작용으로 도전 시작 (타이머는 지금부터). 1번 기둥에 바로 내려앉으면 자유 등반 시작. */
export function startClimbRun(run, via = "station") {
  return { active: true, elapsedMs: 0, current: -1, reached: -1, via };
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
 *   dtMs, grounded, downed, x, y, z,
 *   onFloor (발이 바닥에 닿음), inZone (코스 마당 안),
 *   poles: [{ x, z, h, r }], bell: { x, z, hitRadius },
 * }
 * events:
 *   { type:"started", via, index } · { type:"landed", index, reached }
 *   { type:"progress", index, reached } · { type:"summit", index }
 *   { type:"finished", ms } · { type:"fell", reached } · { type:"cancelled" }
 */
export function stepClimbRun(run, frame) {
  let st = run && run.active ? { ...run } : idleClimbState();
  const events = [];
  const poles = Array.isArray(frame?.poles) ? frame.poles : [];
  const N = poles.length;
  const dtMs = Number.isFinite(frame?.dtMs) ? Math.max(0, frame.dtMs) : 0;
  if (!N) return { run: idleClimbState(), events };

  // 쓰러짐·코스 밖 이탈 → 조용히 취소
  if (frame.downed || (st.active && frame.inZone === false)) {
    return { run: idleClimbState(), events: st.active ? [{ type: "cancelled" }] : [] };
  }

  if (st.active) st.elapsedMs += dtMs;

  // 착지 판정: 발이 기둥 플랫폼(정사각 박스) 위에 있고, 발 높이가 발판 윗면과 맞을 때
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
      st = { active: true, elapsedMs: 0, current: 0, reached: 0, via: "free" };
      events.push({ type: "started", via: "free", index: 0 });
      events.push({ type: "landed", index: 0, reached: 0 });
      events.push({ type: "progress", index: 0, reached: 0 });
    }
    return { run: st, events };
  }

  // 활성: 착지한 기둥 기록. 뒤로 내려가거나 아래 기둥을 밟아도 벌점 없음.
  // 위 기둥을 건너뛰어 바로 밟아도 된다(실력껏).
  st.current = land;
  if (land >= 0) {
    if (land > st.reached) {
      st.reached = land;
      events.push({ type: "landed", index: land, reached: st.reached });
      events.push({ type: "progress", index: land, reached: st.reached });
      if (land === N - 1) events.push({ type: "summit", index: land });
    } else if (land !== run?.current) {
      events.push({ type: "landed", index: land, reached: st.reached });
    }
  }

  // 완주: 정상 발판에 서서 승종(수평 반경)을 터치
  if (land === N - 1 && frame.bell) {
    const d = Math.hypot(frame.x - frame.bell.x, frame.z - frame.bell.z);
    if (d <= frame.bell.hitRadius) {
      const ms = Math.max(1, Math.round(st.elapsedMs));
      events.push({ type: "finished", ms });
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
