// mastery-demo.js — "보여 주지 말고 겪게 하라" 실연(實演) 순수 물리·상태 기계
// (1) 목각인형(木人) 스프링 물리: 내공 강도(등급)에 따른 기울기·떨림·파편 버스트
// (2) 매화장 경공 실연: 매화장 사범의 8기둥 포물선 등반·정상 승종, 수련승의 미끄러짐
//
// THREE·S·DOM 없음 → 노드 테스트(tests/mastery-demo.test.ts)에서 그대로 검증한다.
// 런타임 배선은 mastery-runtime.js(메시·토스트·사운드), 규칙 수치는 이 파일이 단일 원천.

// ---------- 전투력 → 등급 ----------
export const STAGE_XP = [0, 50, 150, 350]; // src/core/martial.ts STAGE_XP 미러

export function stageOfXp(xp) {
  let stage = 1;
  for (let i = 0; i < STAGE_XP.length; i++) if ((xp || 0) >= STAGE_XP[i]) stage = i + 1;
  return stage;
}

/** NPC 프로필 능력치(무공·내공) → 실전 타격 세기 0..100. */
export function npcStrikePower(stats) {
  const m = Number(stats?.martial) || 0, q = Number(stats?.innerQi) || 0;
  return Math.max(0, Math.min(100, Math.round(m * 0.55 + q * 0.45)));
}

/**
 * 플레이어의 실제 무공 상태 → 타격 세기 0..100.
 * 익힌 무공의 경지(입문·소성·대성·극의)와 숙련도, 영구 공격 보너스에서 나온다.
 * 갓 시작한 초보(한 가지 무공 입문·숙련 0)는 20 → 하수 등급.
 */
export function playerStrikePower({ learned = {}, active = [], attackBonus = 0 } = {}) {
  const ids = Array.isArray(active) && active.length ? active : Object.keys(learned || {});
  const STAGE_POWER = [12, 26, 44, 62];
  let sum = 0;
  for (const id of ids) {
    const e = learned?.[id];
    if (!e) continue;
    const st = stageOfXp(e.xp || 0);
    const prog = Math.max(0, Math.min(12, (e.xp || 0) / 30));
    sum += STAGE_POWER[st - 1] + prog;
  }
  const power = 8 + sum + Math.max(0, Number(attackBonus) || 0) * 1.5;
  return Math.max(0, Math.min(100, Math.round(power)));
}

// ---------- 목각인형 스프링 물리 ----------
// 각도(도) 단위 2축 기울기: ax = +x 쪽 기울기, az = +z 쪽 기울기.
// 얇은 강체 기둥의 감쇠 조화 진동: x'' = -k·x - c·x'
export const DUMMY_SPRING = {
  k: 100,            // ω0 = 10 rad/s
  c: 2.6,            // ζ ≈ 0.13 — 한두 번 크게 휘청이고 잦아든다
  v0PerRad: 12.3,    // 목표 최대 기울기(rad) → 초기 각속도(rad/s) (수치 보정)
  maxSubStep: 1 / 120,
  restEpsDeg: 0.05,
};

export const DUMMY_TIERS = {
  novice: {
    key: "novice", name: "하수", maxTiltDeg: 4.2, ring: false, chipCount: 0, dust: 0.35,
    shake: 0.1, sound: "툭", feedback: "툭 — 목인이 겨우 살짝 흔들린다",
    burst: { ringColor: null, chipColor: null },
  },
  adept: {
    key: "adept", name: "숙련", maxTiltDeg: 15.5, ring: true, chipCount: 3, dust: 0.6,
    shake: 0.35, sound: "탁!", feedback: "탁! — 목인이 묵직하게 휘청인다",
    burst: { ringColor: 0xd9c9a8, chipColor: 0x8a6a3a },
  },
  master: {
    key: "master", name: "고수", maxTiltDeg: 33.0, ring: true, chipCount: 12, dust: 1.0,
    shake: 0.95, sound: "콰앙!", feedback: "콰앙! — 목인이 부러질 듯 크게 휘몰아치고 나무 파편이 튄다",
    burst: { ringColor: 0xffd75e, chipColor: 0xc9a25a },
  },
};

export const DUMMY_TIER_THRESHOLDS = { noviceBelow: 30, adeptBelow: 65 };

export function dummyTierForPower(power) {
  const p = Number.isFinite(power) ? power : 0;
  if (p >= DUMMY_TIER_THRESHOLDS.adeptBelow) return DUMMY_TIERS.master;
  if (p >= DUMMY_TIER_THRESHOLDS.noviceBelow) return DUMMY_TIERS.adept;
  return DUMMY_TIERS.novice;
}

export function createDummyState() {
  return { ax: 0, az: 0, vx: 0, vz: 0, t: 0, maxDeg: 0, tier: "novice" };
}

/** 한 번의 타격 계획(순수): 등급·최대 기울기·파편·충격 링·소리. */
export function dummyHitBurst(power, dirX = 0, dirZ = 1) {
  const tier = dummyTierForPower(power);
  const len = Math.hypot(dirX, dirZ) || 1;
  return {
    tier: tier.key, tierName: tier.name, maxTiltDeg: tier.maxTiltDeg,
    dirX: dirX / len, dirZ: dirZ / len,
    ring: tier.ring, ringColor: tier.burst.ringColor,
    chipCount: tier.chipCount, chipColor: tier.burst.chipColor,
    dust: tier.dust, shake: tier.shake, sound: tier.sound, feedback: tier.feedback,
  };
}

/**
 * 목각인형 타격: 원본 상태를 바꾸지 않고 새 상태를 돌려준다.
 * dirX/dirZ = 쳐는 쪽 → 목인 방향(단위 벡터). 기울기는 그 방향으로 일어난다.
 */
export function strikeDummy(state, power, opts = {}) {
  const base = state && typeof state === "object" ? { ...state } : createDummyState();
  const burst = dummyHitBurst(power, opts.dirX ?? 0, opts.dirZ ?? 1);
  const peakRad = (burst.maxTiltDeg * Math.PI) / 180;
  const v0 = peakRad * DUMMY_SPRING.v0PerRad;
  base.vx = (Number(base.vx) || 0) + burst.dirX * v0;
  base.vz = (Number(base.vz) || 0) + burst.dirZ * v0;
  base.t = 0;
  base.tier = burst.tier;
  base.hits = (base.hits || 0) + 1;
  return { state: base, burst };
}

/** 감쇠 스프링 한 틱(순수). 작은 dt는 자동으로 잘게 나눠 적분한다. */
export function stepDummySpring(state, dt) {
  const s = state ? { ...state } : createDummyState();
  let remain = Math.max(0, Number(dt) || 0);
  const { k, c } = DUMMY_SPRING;
  let guard = 0;
  while (remain > 1e-9 && guard++ < 400) {
    const h = Math.min(remain, DUMMY_SPRING.maxSubStep);
    // 반음암적분: 속도 먼저, 위치 다음 (안정적)
    s.vx += (-k * s.ax - c * s.vx) * h;
    s.vz += (-k * s.az - c * s.vz) * h;
    s.ax += s.vx * h;
    s.az += s.vz * h;
    remain -= h;
    s.t += h;
  }
  const deg = Math.hypot(s.ax, s.az) * (180 / Math.PI);
  if (deg > (s.maxDeg || 0)) s.maxDeg = deg;
  if (deg < DUMMY_SPRING.restEpsDeg && Math.hypot(s.vx, s.vz) < 0.02) {
    s.ax = 0; s.az = 0; s.vx = 0; s.vz = 0;
  }
  return { state: s, deg, rest: s.ax === 0 && s.az === 0 };
}

/** 목각인형이 잦아들 때까지 걸리는 시간(초) — 등급 비교·테스트용. */
export function dummySettleSeconds(power, maxSeconds = 20) {
  let { state } = strikeDummy(createDummyState(), power);
  let t = 0, restRun = 0;
  const dt = 1 / 60;
  let peak = 0;
  while (t < maxSeconds) {
    const r = stepDummySpring(state, dt);
    state = r.state; t += dt;
    peak = Math.max(peak, r.deg);
    if (r.deg < 0.25) restRun += dt; else restRun = 0;
    if (restRun >= 0.25 && t > 0.3) break;
  }
  return { seconds: t, peakDeg: peak };
}

// ---------- 매화장 경공 실연 상태 기계 ----------
export const PLUM_DEMO_TIMING = {
  masterWait: 4.5,
  noviceWait: 5.5,
  hopTime: 0.56,       // 기둥→기둥 한 번의 포물선 도약
  startHopTime: 0.6,   // 시발점 → 1번 기둥
  summitPause: 1.9,    // 1차 범인 승종에서 울리고 머무는 시간
  skyPause: 3.2,       // 하늘 정거장(20번 월광 기둥)에서 바람을 가르며 머무는 시간
  vaultTime: 0.95,     // 정상 → 바닥 복귀 (기본 · 높이에 따라 길어진다)
  vaultArc: 1.15,
  hopArc: 0.85,
  slipAt: 0.58,        // 수련승이 3번 기둥으로 가다가 미끄러지는 진행 비율
  slipFallTime: 0.42,
  recoverTime: 1.5,
  noviceReturnTime: 0.7,
};

export const NOVICE_SLIP_LINE = "앗, 3번 기둥이 아직 높군!";
export const MASTER_SUMMIT_LINE = "정상 승종까지 여덟 걸음, 바람이 좋군.";
export const MASTER_SKY_LINE = "하늘 나선도 바람이 좋군 — 스무 번째 달빛 기둥까지.";
// 청운(경공 초절정 중기)이 번갈아 오르는 정거장: 범인 승종(8번 기둥) ↔ 월광 초절정 쌍(20번 기둥 · 인덱스 19).
export const PLUM_DEMO_SKY_TOP_INDEX = 19;

/** 매화장 마당 로컬 좌표 → 월드. (plum-climb.js PLUM_CLIMB_POLES 기준) */
function poleAt(course, i) {
  const p = course.poles[i];
  return { x: p.x, y: p.h, z: p.z };
}

/** 시발점(PLUM_START 로컬 -6.8, 5.4) 월드 좌표. */
export function plumDemoStart(course) {
  // courtyard-kits-spec.PLUM_START 와 같은 수치 (순환 import 없이 대조 테스트로 고정)
  return { x: course.cx - 6.8, y: course.baseY || 0, z: course.cz + 5.4 };
}

function lerp(a, b, u) { return a + (b - a) * u; }

function yawToward(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

function newActor(pos, yaw = 0) {
  return {
    phase: "wait", t: 0, hop: -1, from: { ...pos }, to: { ...pos },
    pos: { ...pos }, yaw, bellRung: false, slipDone: false,
  };
}

export function createPlumDemoState(course) {
  const start = plumDemoStart(course);
  const mStart = { ...start };
  const nStart = { x: start.x + 0.75, y: start.y, z: start.z - 0.35 };
  return {
    master: { ...newActor(mStart, yawToward(mStart, poleAt(course, 0))), target: 7 },
    novice: newActor(nStart, yawToward(nStart, poleAt(course, 0))),
    elapsed: 0,
    cycle: 0, // 한 바퀴(복귀)마다 +1 — 짝수 바퀴: 범인 승종(8번), 홀수 바퀴: 하늘 나선(20번 월광)
  };
}

/**
 * 매화장 실연 한 틱(순수). course = M.plumClimbCourse, playerClimbing = S.plumClimb.active.
 * 반환 { state, events, master, novice } — events: { actor, type, ... }.
 * 플레이어의 등반 런(S.plumClimb)은 건드리지 않는다: playerClimbing 이 참이면
 * 두 사람 모두 시발점에서 얌전히 기다린다(사범은 바닥에 서서 지켜본다).
 */
export function stepPlumDemo(state, dt, { course, playerClimbing = false } = {}) {
  if (!course || !Array.isArray(course.poles) || course.poles.length < 2) {
    return { state, events: [], master: state?.master, novice: state?.novice };
  }
  const st = state && state.master && state.novice ? {
    master: { ...state.master, pos: { ...state.master.pos }, from: { ...state.master.from }, to: { ...state.master.to } },
    novice: { ...state.novice, pos: { ...state.novice.pos }, from: { ...state.novice.from }, to: { ...state.novice.to } },
    elapsed: state.elapsed || 0,
    cycle: state.cycle || 0,
  } : createPlumDemoState(course);
  const d = Math.max(0, Number(dt) || 0);
  st.elapsed += d;
  const events = [];
  const start = plumDemoStart(course);
  const N = course.poles.length;
  const T = PLUM_DEMO_TIMING;
  const skyTop = Math.min(N - 2, PLUM_DEMO_SKY_TOP_INDEX);
  const tierBellIdx = Math.max(0, course.tierBellIndex ?? 7);

  // ── 사범: 바닥 대기 → 8기둥(범인 승종) 또는 하늘 나선(20번 월광 기둥) → 복귀 ──
  const m = st.master;
  if (m.target == null) m.target = tierBellIdx;
  // 플레이어가 등반을 시작하면(이미 오르던 중이어도) 사범은 하던 도약을 접고
  // 바로 바닥으로 내려와 지켜본다 — 플레이어 등반을 방해하지 않는다.
  if (playerClimbing && (m.phase === "hop" || m.phase === "summit")) {
    m.phase = "return"; m.t = 0;
    m.from = { ...m.pos }; m.to = { ...start };
    m.yaw = yawToward(m.from, m.to);
    m.retDur = T.vaultTime + Math.max(0, (m.from.y - 4.45)) * 0.07;
    events.push({ actor: "master", type: "yield" });
  }
  if (m.phase === "wait") {
    m.pos = { ...m.from };
    // 플레이어가 등반 중이면 바닥에서 지켜만 본다 (타이머를 흘려보내지 않고 붙잡아 둔다)
    if (!playerClimbing) {
      m.t += d;
      if (m.t >= T.masterWait) {
        m.target = (st.cycle % 2 === 1) ? skyTop : tierBellIdx;
        m.phase = "hop"; m.t = 0; m.hop = 0;
        m.from = { ...start }; m.to = poleAt(course, 0);
        m.yaw = yawToward(m.from, m.to);
        events.push({ actor: "master", type: "hopStart", hop: 0, target: m.target });
      }
    } else {
      m.t = Math.min(m.t, T.masterWait - 0.25);
    }
  } else if (m.phase === "hop") {
    const isStart = m.hop === 0;
    const dur = isStart ? T.startHopTime : T.hopTime;
    m.t += d;
    const u = Math.min(1, m.t / dur);
    const arc = T.hopArc * 4 * u * (1 - u);
    m.pos = {
      x: lerp(m.from.x, m.to.x, u),
      y: lerp(m.from.y, m.to.y, u) + arc,
      z: lerp(m.from.z, m.to.z, u),
    };
    m.yaw = yawToward(m.from, m.to);
    if (u >= 1) {
      const landedIdx = m.hop;
      m.pos = { ...m.to };
      events.push({ actor: "master", type: "landed", pole: landedIdx });
      if (landedIdx === m.target) {
        m.phase = "summit"; m.t = 0; m.bellRung = false;
        events.push({ actor: "master", type: "summit", pole: landedIdx, x: m.pos.x, y: m.pos.y, z: m.pos.z, sky: !!course.poles[landedIdx]?.sky });
      } else {
        m.hop += 1; m.t = 0;
        m.from = { ...m.to }; m.to = poleAt(course, m.hop);
      }
    }
  } else if (m.phase === "summit") {
    m.pos = { ...m.to };
    const isSky = !!course.poles[m.target]?.sky;
    if (!m.bellRung) {
      m.bellRung = true;
      if (isSky) {
        events.push({ actor: "master", type: "perch", pole: m.target, x: m.pos.x, y: m.pos.y, z: m.pos.z, line: MASTER_SKY_LINE });
      } else {
        events.push({ actor: "master", type: "bell", pole: m.target, x: course.tierBell?.x ?? m.pos.x, y: course.tierBell?.y ?? m.pos.y + 1.28, z: course.tierBell?.z ?? m.pos.z });
      }
    }
    m.t += d;
    if (m.t >= (isSky ? T.skyPause : T.summitPause)) {
      m.phase = "return"; m.t = 0;
      m.from = { ...m.to }; m.to = { ...start };
      m.yaw = yawToward(m.from, m.to);
      m.retDur = T.vaultTime + Math.max(0, (m.from.y - 4.45)) * 0.07;
    }
  } else if (m.phase === "return") {
    m.t += d;
    const dur = m.retDur || T.vaultTime;
    const u = Math.min(1, m.t / dur);
    const arc = T.vaultArc * 4 * u * (1 - u);
    m.pos = {
      x: lerp(m.from.x, m.to.x, u),
      y: lerp(m.from.y, m.to.y, u) + arc,
      z: lerp(m.from.z, m.to.z, u),
    };
    if (u >= 1) {
      m.phase = "wait"; m.t = 0; m.hop = -1; m.pos = { ...start }; m.from = { ...start }; m.to = { ...start };
      m.yaw = yawToward(start, poleAt(course, 0));
      m.retDur = 0;
      st.cycle += 1;
      events.push({ actor: "master", type: "returned" });
    }
  }

  // ── 수련승: 1번 → 2번 기둥까지는 밟고, 3번(인덱스 2)으로 가다 미끄러진다 ──
  const n = st.novice;
  if (n.phase === "wait") {
    n.pos = { ...n.from };
    if (!playerClimbing) {
      n.t += d;
      if (n.t >= T.noviceWait) {
        n.phase = "hop"; n.t = 0; n.hop = 0;
        n.from = { x: start.x + 0.75, y: start.y, z: start.z - 0.35 };
        n.to = poleAt(course, 0);
        events.push({ actor: "novice", type: "hopStart", hop: 0 });
      }
    } else {
      n.t = Math.min(n.t, T.noviceWait - 0.25);
    }
  } else if (n.phase === "hop") {
    const isStart = n.hop === 0;
    const dur = isStart ? T.startHopTime : T.hopTime;
    n.t += d;
    const u = Math.min(1, n.t / dur);
    const arc = T.hopArc * 4 * u * (1 - u);
    n.pos = {
      x: lerp(n.from.x, n.to.x, u),
      y: lerp(n.from.y, n.to.y, u) + arc,
      z: lerp(n.from.z, n.to.z, u),
    };
    n.yaw = yawToward(n.from, n.to);
    if (u >= 1) {
      const landed = n.hop;
      n.pos = { ...n.to };
      events.push({ actor: "novice", type: "landed", pole: landed });
      if (landed >= 1) {
        // 다음 기둥(3번, 인덱스 2)으로 넘어가다 미끄러진다
        n.phase = "try"; n.t = 0; n.hop = landed + 1;
        n.from = { ...n.to }; n.to = poleAt(course, Math.min(N - 1, n.hop));
        n.yaw = yawToward(n.from, n.to);
      } else {
        n.hop += 1; n.t = 0;
        n.from = { ...n.to }; n.to = poleAt(course, n.hop);
      }
    }
  } else if (n.phase === "try") {
    const dur = T.hopTime;
    n.t += d;
    const u = Math.min(1, n.t / dur);
    const arc = (T.hopArc * 0.85) * 4 * u * (1 - u);
    n.pos = {
      x: lerp(n.from.x, n.to.x, u),
      y: lerp(n.from.y, n.to.y, u) + arc,
      z: lerp(n.from.z, n.to.z, u),
    };
    if (u >= T.slipAt) {
      n.phase = "slip"; n.t = 0;
      n.from = { ...n.pos };
      const landing = { x: n.pos.x + (n.to.x - n.from.x) * 0.15, y: course.baseY || 0, z: n.pos.z + (n.to.z - n.from.z) * 0.15 };
      n.to = landing;
      events.push({ actor: "novice", type: "slip", pole: n.hop, x: n.pos.x, y: n.pos.y, z: n.pos.z });
    }
  } else if (n.phase === "slip") {
    n.t += d;
    const u = Math.min(1, n.t / T.slipFallTime);
    const e = u * u; // 떨어지는 낙하
    n.pos = {
      x: lerp(n.from.x, n.to.x, u),
      y: lerp(n.from.y, n.to.y, e),
      z: lerp(n.from.z, n.to.z, u),
    };
    if (u >= 1) {
      n.phase = "recover"; n.t = 0; n.pos = { ...n.to };
      events.push({ actor: "novice", type: "slipLanded", x: n.pos.x, y: n.pos.y, z: n.pos.z, line: NOVICE_SLIP_LINE });
    }
  } else if (n.phase === "recover") {
    n.t += d;
    if (n.t >= T.recoverTime) {
      n.phase = "return"; n.t = 0;
      n.from = { ...n.pos };
      n.to = { x: start.x + 0.75, y: start.y, z: start.z - 0.35 };
      n.yaw = yawToward(n.from, n.to);
    }
  } else if (n.phase === "return") {
    n.t += d;
    const u = Math.min(1, n.t / T.noviceReturnTime);
    const arc = 0.35 * 4 * u * (1 - u);
    n.pos = {
      x: lerp(n.from.x, n.to.x, u),
      y: lerp(n.from.y, n.to.y, u) + arc,
      z: lerp(n.from.z, n.to.z, u),
    };
    if (u >= 1) {
      n.phase = "wait"; n.t = 0; n.hop = -1; n.from = { ...n.to }; n.pos = { ...n.to };
      n.yaw = yawToward(n.pos, poleAt(course, 0));
    }
  }

  return { state: st, events, master: m, novice: n };
}

/** ?test=1 검수용: 사범을 특정 기둥 위에 세운 상태를 만든다(정상이면 승종까지). */
export function debugPlacePlumMaster(course, poleIdx) {
  const st = createPlumDemoState(course);
  const N = course.poles.length;
  const i = Math.max(0, Math.min(N - 1, Math.floor(Number(poleIdx) || 0)));
  const p = poleAt(course, i);
  const m = st.master;
  if (i === N - 1 || course.poles[i]?.sky || i === 7) {
    m.phase = "summit"; m.t = 0; m.hop = i; m.to = { ...p }; m.from = { ...p }; m.pos = { ...p };
    m.target = i;
    m.bellRung = true;
  } else {
    m.phase = "hop"; m.t = 0.01; m.hop = i; m.from = { ...p }; m.to = { ...p }; m.pos = { ...p };
    m.target = i;
  }
  return st;
}
