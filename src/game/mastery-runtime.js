// mastery-runtime.js — 실연(實演) 런타임 배선: 매화장 사범 등반 + 목각인형 강도 차등 타격
// 순수 규칙·물리·상태 기계는 mastery-demo.js (노드 테스트 대상). 여기서는
// NPC 메시·목인 pivot·파편/충격 링·소리·토스트에 연결만 한다.
//
// 불변: 플레이어의 매화장 등반 런(S.plumClimb)·기록(PB)은 절대 건드리지 않는다.
// 플레이어가 등반 중이면 매화장 실연은 바닥에서 기다린다.
import { scene } from "./scene.js";
import { M, S } from "./state.js";
import { spawnHit } from "./combat-fx.js";
import { playSfx } from "./audio.js";
import { toast } from "./ui.js";
import {
  createDummyState, strikeDummy, stepDummySpring, createPlumDemoState, stepPlumDemo,
  debugPlacePlumMaster, NOVICE_SLIP_LINE, npcStrikePower,
  playerStrikePower,
} from "./mastery-demo.js";

// ── 소림 연무장 목인 실연 배치: 서로 가까운 두 목인(4.6m 간격) ─────────
// 마스터(연무장 사형 법오) → (-16, 36) 목인 / 하수(소림 무승 각명) → (-19, 39.5) 목인
export const DUMMY_DEMO_SPOTS = {
  master: { npcId: "shaolin_npc1", dummy: { x: -16, z: 36 } },
  novice: { npcId: "shaolin_disciple2", dummy: { x: -19, z: 39.5 } },
};
export const DUMMY_DEMO_PERIOD = { master: 4.3, novice: 3.5 };

let _fxPools = null;
function fxPools() {
  if (_fxPools) return _fxPools;
  const rings = [];
  const ringGeo = new THREE.TorusGeometry(0.62, 0.065, 6, 30);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0, depthWrite: false });
    const m = new THREE.Mesh(ringGeo, mat);
    m.rotation.x = Math.PI / 2; m.visible = false;
    scene.add(m);
    rings.push({ mesh: m, mat, t: 0, life: 0.55, active: false });
  }
  const chips = [];
  const chipGeo = new THREE.BoxGeometry(0.1, 0.055, 0.15);
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xc9a25a });
    const m = new THREE.Mesh(chipGeo, mat);
    m.visible = false; m.castShadow = false;
    scene.add(m);
    chips.push({ mesh: m, mat, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, t: 0, life: 1.0, active: false });
  }
  _fxPools = { rings, chips, ringNext: 0, chipNext: 0 };
  return _fxPools;
}

function spawnRing(x, y, z, color) {
  const pool = fxPools(), r = pool.rings[pool.ringNext++ % pool.rings.length];
  r.active = true; r.t = 0; r.mesh.visible = true;
  r.mesh.position.set(x, y, z);
  r.mesh.scale.setScalar(1);
  r.mat.color.setHex(color); r.mat.opacity = 0.85;
}

function spawnChips(x, y, z, color, count) {
  const pool = fxPools();
  for (let i = 0; i < count; i++) {
    const c = pool.chips[pool.chipNext++ % pool.chips.length];
    c.active = true; c.t = 0; c.mesh.visible = true;
    const a = Math.random() * Math.PI * 2, sp = 1.8 + Math.random() * 3.2;
    c.mesh.position.set(x + (Math.random() - 0.5) * 0.35, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.35);
    c.vx = Math.cos(a) * sp; c.vz = Math.sin(a) * sp; c.vy = 2.4 + Math.random() * 2.6;
    c.rx = (Math.random() - 0.5) * 18; c.ry = (Math.random() - 0.5) * 18;
    c.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    c.mesh.scale.setScalar(0.75 + Math.random() * 0.7);
    c.mat.color.setHex(color);
    c.life = 0.9 + Math.random() * 0.5;
  }
}

function updateFxPools(dt) {
  if (!_fxPools) return;
  for (const r of _fxPools.rings) {
    if (!r.active) continue;
    r.t += dt;
    const k = r.t / r.life;
    if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
    r.mesh.scale.setScalar(1 + k * 3.0);
    r.mat.opacity = Math.max(0, 0.85 * (1 - k));
  }
  for (const c of _fxPools.chips) {
    if (!c.active) continue;
    c.t += dt;
    if (c.t >= c.life) { c.active = false; c.mesh.visible = false; continue; }
    c.vy -= 9.8 * dt;
    c.mesh.position.x += c.vx * dt; c.mesh.position.y += c.vy * dt; c.mesh.position.z += c.vz * dt;
    c.mesh.rotation.x += c.rx * dt; c.mesh.rotation.y += c.ry * dt;
    if (c.mesh.position.y < 0.06) { c.mesh.position.y = 0.06; c.vy = 0; c.vx *= 0.6; c.vz *= 0.6; }
  }
}

const rtOf = () => {
  if (!M.masteryDemo) M.masteryDemo = { hubId: null, plum: null, course: null, dummiesRef: null, strikeT: { master: 0, novice: 0 }, npcRefs: {} };
  return M.masteryDemo;
};

function nearestDummy(x, z) {
  let best = null, bd = Infinity;
  for (const d of M.dummies || []) {
    const dist = Math.hypot(d.x - x, d.z - z);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

/** 플레이어의 실제 무공 상태 → 타격 세기. */
export function playerPowerNow() {
  const st = S.martial || {};
  return playerStrikePower({ learned: st.learned || {}, active: st.active || [], attackBonus: S.player.attackBonus || 0 });
}

/** 목인 하나에 실제로 타격을 가하고 버스트(섬광·링·파편·소리)를 낸다. */
export function strikeDummyRuntime(dummy, power, dirX = 0, dirZ = 1, opts = {}) {
  if (!dummy) return null;
  if (!dummy.state) dummy.state = createDummyState();
  const { state, burst } = strikeDummy(dummy.state, power, { dirX, dirZ });
  dummy.state = state;
  dummy.lastBurst = burst;
  const s = dummy.scale || 1;
  const hitY = dummy.y + 1.45 * s;
  const color = burst.tier === "master" ? 0xffd75e : burst.tier === "adept" ? 0xffe2a8 : 0xcdbfa0;
  spawnHit({ x: dummy.x, y: hitY - 1.25 + 0.25, z: dummy.z }, color);
  if (burst.ring) spawnRing(dummy.x, dummy.y + 0.18, dummy.z, burst.ringColor ?? 0xd9c9a8);
  if (burst.chipCount) spawnChips(dummy.x, hitY, dummy.z, burst.chipColor ?? 0x8a6a3a, burst.chipCount);
  if (burst.tier === "master") { playSfx("hit", 1.25); playSfx("tableBreak", 0.55); }
  else if (burst.tier === "adept") playSfx("hit", 0.8);
  else playSfx("land", 0.42);
  return burst;
}

/** 플레이어 공격이 근처 목인에 닿았을 때 호출 (actions.tryAttack). */
export function tryPlayerStrikeDummy(p, fx, fz, range = 2.3, arcDot = 0.35) {
  const dummies = M.dummies || [];
  if (!dummies.length) return false;
  let best = null, bd = Infinity;
  for (const d of dummies) {
    const dx = d.x - p.pos.x, dz = d.z - p.pos.z, dist = Math.hypot(dx, dz);
    if (dist > range + 0.35) continue;
    if (Math.abs((p.pos.y || 0) - (d.y || 0)) > 2.2) continue;
    if (dist > 0.85 && (dx * fx + dz * fz) / dist < Math.max(-0.2, arcDot - 0.35)) continue;
    if (dist < bd) { bd = dist; best = d; }
  }
  if (!best) return false;
  const burst = strikeDummyRuntime(best, playerPowerNow(), best.x - p.pos.x, best.z - p.pos.z);
  if (burst) {
    const game = S.dummyTraining;
    if (game?.active && game.hubId === S.locationId) {
      game.hits = Math.min(game.needed, game.hits + 1);
      toast(`🥋 목인항 수련 ${game.hits}/${game.needed}타 — ${burst.feedback}`, 2200);
    } else {
      toast(`👊 목인 — ${burst.feedback}${burst.tier === "novice" ? " (내공이 깊어지면 크게 휘몰아친다)" : ""}`, 2200);
    }
  }
  return true;
}

/** 목인항 수련 메뉴 등에서: 특정 좌표 근처 목인을 플레이어 세기로 치게 한다. */
export function strikeDummyNear(x, z, power = playerPowerNow()) {
  const d = nearestDummy(x, z);
  if (!d) return null;
  return strikeDummyRuntime(d, power, d.x - S.player.pos.x || 0, d.z - S.player.pos.z || 1);
}

// ── 매화장 실연 ─────────────────────────────────────────────────────
function courseKey(course) {
  return course ? `${course.hubId}|${course.cx.toFixed(2)}|${course.cz.toFixed(2)}|${(course.baseY || 0).toFixed(2)}` : "";
}

function findNpc(id) {
  return (S.npcs || []).find((n) => n.id === id) || null;
}

function applyPlumPose(npc, actor) {
  if (!npc || !actor) return;
  if (npc.downed || npc.dead || !npc.active) { npc.demoLock = false; return; }
  npc.demoLock = true;
  npc.pos.set(actor.pos.x, actor.pos.y, actor.pos.z);
  npc.demoYaw = actor.yaw;
  npc.mesh.plumPhase = actor.phase || null; // NPC v2: 경공 도약(hop)·미끄러짐(slip) 자세를 클립 위에 얹는다
}

function movePlumEventFx(ev, course, rt) {
  const p = S.player.pos;
  if (ev.actor === "master") {
    if (ev.type === "landed") {
      const pole = course.poles[ev.pole];
      if (pole) spawnHit({ x: pole.x, y: pole.h + 0.1, z: pole.z }, pole.summit ? 0xfff3c4 : (pole.sky ? 0xa8d8ff : 0xf3a6c0));
    } else if (ev.type === "bell") {
      if (M.plumClimbFx) M.plumClimbFx.tierChimeT = 1; // 8번 기둥 범인 승종(동종) 금빛 충격 링
      spawnHit({ x: ev.x, y: ev.y - 1.25, z: ev.z }, 0xffd75e);
      spawnHit({ x: ev.x, y: ev.y - 1.0, z: ev.z }, 0xfff3b0);
      const d = Math.hypot(p.x - ev.x, p.z - ev.z);
      if (d < 30) playSfx("sectBell", 0.6);
      if (d < 24) toast("🔔 매화장 사범 청운 — 여덟 기둥을 한 호흡에 넘어 범인 승종을 울렸다", S.testMode ? 900000 : 3000);
    } else if (ev.type === "perch") {
      const pole = course.poles[ev.pole];
      if (pole) spawnHit({ x: pole.x, y: pole.h + 0.15, z: pole.z }, 0xcfe6ff);
      const d = Math.hypot(p.x - ev.x, p.z - ev.z);
      if (d < 40) playSfx("leap", 0.45);
      if (d < 34) toast(`🔔 매화장 사범 청운 — ${ev.line || "하늘 나선도 바람이 좋군."}`, S.testMode ? 900000 : 3400);
    }
  } else if (ev.actor === "novice") {
    if (ev.type === "landed") {
      const pole = course.poles[ev.pole];
      if (pole) spawnHit({ x: pole.x, y: pole.h + 0.05, z: pole.z }, 0xf3c6d0);
    } else if (ev.type === "slip") {
      spawnHit({ x: ev.x, y: ev.y - 1.15, z: ev.z }, 0xe8dcc0);
    } else if (ev.type === "slipLanded") {
      // 가벼운 먼지 폭 (작은 회백색 섬광) + 가까우면 수련승의 말
      spawnHit({ x: ev.x, y: ev.y - 1.0, z: ev.z }, 0xd9c9a8);
      const d = Math.hypot(p.x - ev.x, p.z - ev.z);
      if (d < 18) {
        playSfx("land", 0.35);
        toast(`🌱 매화장 수련승: “${NOVICE_SLIP_LINE}”`, S.testMode ? 900000 : 2600);
      }
    }
  }
}

/** sim.step(dt)가 매 틱 호출. 목인 스프링·실연 NPC 위치·파편 연출을 갱신한다. */
export function updateMasteryRuntime(dt) {
  updateFxPools(dt);
  if (S.wilderness || S.locationId !== "shaolin") {
    // 다른 거점으로 떠나면 실연 잠금만 풀어 둔다 (다른 거점 데이터 무변경)
    const rt0 = M.masteryDemo;
    if (rt0 && rt0.hubId && rt0.hubId !== S.locationId) {
      for (const id of ["shaolin_plum_master", "shaolin_plum_disciple", "shaolin_npc1", "shaolin_disciple2"]) {
        const n = findNpc(id); if (n) n.demoLock = false;
      }
      M.masteryDemo = null;
    }
    return;
  }
  const rt = rtOf();
  const course = M.plumClimbCourse;
  const dummies = M.dummies || [];
  // 거점 새로 로드되면 런타임 초기화
  if (rt.hubId !== S.locationId || rt.dummiesRef !== dummies || rt.course !== course) {
    rt.hubId = S.locationId;
    rt.dummiesRef = dummies;
    rt.course = course;
    rt.plum = course ? { state: createPlumDemoState(course) } : null;
    rt.strikeT = { master: 1.4, novice: 2.4 };
    rt.plumNpcRefs = null;
  }
  for (const d of dummies) if (!d.state) d.state = createDummyState();

  // ── 1) 매화장 경공 실연 ──
  if (course && rt.plum) {
    const master = findNpc("shaolin_plum_master");
    const novice = findNpc("shaolin_plum_disciple");
    if (master && novice) {
      const playerClimbing = !!(S.plumClimb && S.plumClimb.active);
      if (rt.plumFrozen) {
        // 검수 캡처용: 사범·수련승 자세를 고정하고 승종 금빛 링만 유지한다
        if (rt.plumFrozenChime && M.plumClimbFx) M.plumClimbFx.chimeT = Math.max(M.plumClimbFx.chimeT, 0.5);
        applyPlumPose(master, rt.plum.state.master);
        applyPlumPose(novice, rt.plum.state.novice);
        return;
      }
      const res = stepPlumDemo(rt.plum.state, dt, { course, playerClimbing });
      rt.plum.state = res.state;
      for (const ev of res.events) movePlumEventFx(ev, course, rt);
      applyPlumPose(master, res.master);
      applyPlumPose(novice, res.novice);
    }
  }

  // ── 2) 목각인형 강도 차등 실연 ──
  // 스프링 적분 + pivot 기울기 적용
  for (const d of dummies) {
    if (d.debugHoldT > 0) {
      // 검수 캡처용: 최대 기울기 자세를 잠시 유지하고 파편·링을 계속 새로 낸다
      d.debugHoldT -= dt;
      d.debugBurstT -= dt;
      if (d.debugBurstT <= 0) {
        d.debugBurstT = 0.5;
        const lb = d.lastBurst || { tier: "novice", ringColor: 0xd9c9a8, chipCount: 0, chipColor: 0x8a6a3a };
        const s = d.scale || 1, hitY = d.y + 1.45 * s;
        const color = lb.tier === "master" ? 0xffd75e : lb.tier === "adept" ? 0xffe2a8 : 0xcdbfa0;
        spawnHit({ x: d.x, y: hitY - 1.0, z: d.z }, color);
        if (lb.ring) spawnRing(d.x, d.y + 0.18, d.z, lb.ringColor ?? 0xd9c9a8);
        if (lb.chipCount) spawnChips(d.x, hitY, d.z, lb.chipColor ?? 0x8a6a3a, lb.chipCount);
      }
      if (d.pivot) {
        d.pivot.rotation.z = -d.state.ax;
        d.pivot.rotation.x = d.state.az;
      }
      continue;
    }
    const r = stepDummySpring(d.state, dt);
    d.state = r.state;
    if (d.pivot) {
      d.pivot.rotation.z = -r.state.ax; // +x 쪽 기울기 = z축 음회전
      d.pivot.rotation.x = r.state.az;  // +z 쪽 기울기 = x축 양회전
    }
  }
  // 실연 NPC: 연무장 사형(고수)과 소림 무승(하수) — 가까운 두 목인 앞에서 번갈아 친다
  for (const role of ["master", "novice"]) {
    const spot = DUMMY_DEMO_SPOTS[role];
    const npc = findNpc(spot.npcId);
    const d = nearestDummy(spot.dummy.x, spot.dummy.z);
    if (!npc || !d) continue;
    if (npc.downed || npc.dead || !npc.active) { npc.demoLock = false; continue; }
    // 목인 앞 1.15m 에 서서 목인을 마주 본다
    const side = role === "master" ? 1.28 : 1.18;
    const sx = d.x + side, sz = d.z + (role === "master" ? 0.18 : 0.55);
    npc.demoLock = true;
    npc.pos.set(sx, d.y || 0, sz);
    npc.demoYaw = Math.atan2(d.x - sx, d.z - sz);
    rt.strikeT[role] -= dt;
    if (rt.strikeT[role] <= 0) {
      rt.strikeT[role] = DUMMY_DEMO_PERIOD[role];
      const stats = npc.profile?.stats;
      const power = stats ? npcStrikePower(stats) : (role === "master" ? 76 : 25);
      strikeDummyRuntime(d, power, d.x - sx, d.z - sz);
      npc.swingT = 0.3; // 팔을 뻗는 타격 자세 (sim NPC 루프의 armR 회전)
    }
  }
}

// ── 검수(?test=1) 훅 — 원격 브라우저 캡처용 ──────────────────────────
/** 사범을 지정 기둥(index 0..7) 위에 세운다. 7이면 정상 승종 자세. */
export function debugPlumMaster(poleIdx, opts = {}) {
  const course = M.plumClimbCourse;
  if (!course || S.locationId !== "shaolin") return null;
  const rt = rtOf();
  rt.hubId = S.locationId; rt.course = course; rt.dummiesRef = M.dummies;
  if (!rt.plum || rt.course !== course) rt.plum = { state: createPlumDemoState(course) };
  const N = course.poles.length;
  const i = Math.max(0, Math.min(N - 1, Math.floor(Number(poleIdx) || 0)));
  const st = debugPlacePlumMaster(course, i);
  rt.plum.state = st;
  rt.plumFrozen = !!opts.freeze; // 캡처용 자세 고정
  rt.plumFrozenChime = !!opts.freeze && i === N - 1;
  const master = findNpc("shaolin_plum_master");
  if (master) {
    if (master.profile) { /* 이름표는 이미 실명 */ }
    applyPlumPose(master, st.master);
    master.mesh.group.position.copy(master.pos);
    master.mesh.group.rotation.y = st.master.yaw;
  }
  const heroPole = course.poles[i];
  if (i === N - 1) {
    if (M.plumClimbFx) M.plumClimbFx.chimeT = 1;
    spawnHit({ x: course.bell.x, y: course.bell.y - 1.25, z: course.bell.z }, 0xffd75e);
    spawnHit({ x: course.bell.x, y: course.bell.y - 1.0, z: course.bell.z }, 0xfff3b0);
    playSfx("sectBell", 0.6);
    toast("🔔 매화장 사범 청운 — 천상 현경 승종을 울렸다", S.testMode ? 900000 : 2800);
  } else if (heroPole && heroPole.sky) {
    // 하늘 기둥 위의 청운 — 발밑에 월광/경지 빛 고리를 띄운다
    spawnHit({ x: heroPole.x, y: heroPole.h + 0.15, z: heroPole.z }, 0xcfe6ff);
    toast(`🔔 매화장 사범 청운 — ${heroPole.majorName || "하늘"} ${i + 1}번 ${heroPole.colorName} 기둥 위에 올랐다`, S.testMode ? 900000 : 2800);
  }
  const pole = course.poles[i];
  return { pole: i, x: master ? master.pos.x : pole.x, y: master ? master.pos.y : pole.h, z: master ? master.pos.z : pole.z };
}

/** 목인 하나(등록 순 index)에 원하는 세기로 타격. opts.repeat=초 동안 연속으로 휘몰아친다. */
export function debugDummyStrike(dummyIdx, power, opts = {}) {
  const dummies = M.dummies || [];
  if (!dummies.length) return null;
  const i = Math.max(0, Math.min(dummies.length - 1, Math.floor(Number(dummyIdx) || 0)));
  const d = dummies[i];
  const dirX = Number.isFinite(opts.dirX) ? opts.dirX : 1;
  const dirZ = Number.isFinite(opts.dirZ) ? opts.dirZ : 0.25;
  const burst = strikeDummyRuntime(d, power, dirX, dirZ);
  if (opts.hold > 0) {
    // 최대 기울기 순간까지 적분한 뒤 그 자세를 hold 초 동안 잡아 둔다 (원격 캡처용)
    let st = d.state, bestDeg = 0, prevDeg = 0, best = st;
    for (let k = 0; k < 240; k++) {
      const r = stepDummySpring(st, 1 / 120);
      st = r.state;
      if (r.deg > bestDeg) { bestDeg = r.deg; best = st; }
      // 첫 최대점을 지나며 되돌아오기 시작하면 중단
      if (k > 6 && r.deg < prevDeg - 0.02) break;
      prevDeg = r.deg;
    }
    d.state = best;
    d.debugHoldT = opts.hold;
    d.debugBurstT = 0.4;
    d.lastBurst = burst;
    if (d.pivot) { d.pivot.rotation.z = -best.ax; d.pivot.rotation.x = best.az; }
  }
  return { index: i, x: d.x, z: d.z, tier: burst.tier, maxTiltDeg: burst.maxTiltDeg, feedback: burst.feedback };
}

/** 플레이어 공격 경로 대신 검수용: 플레이어 실제 세기로 근처 목인을 친다. */
export function debugPlayerTapDummy(dummyIdx) {
  const dummies = M.dummies || [];
  if (!dummies.length) return null;
  const i = Math.max(0, Math.min(dummies.length - 1, Math.floor(Number(dummyIdx) || 0)));
  const d = dummies[i];
  const power = playerPowerNow();
  const dirX = d.x - S.player.pos.x || 1, dirZ = d.z - S.player.pos.z || 0.2;
  const burst = strikeDummyRuntime(d, power, dirX, dirZ);
  toast(`👊 목인 — ${burst.feedback}${burst.tier === "novice" ? " (내공이 깊어지면 크게 휘몰아친다)" : ""}`, S.testMode ? 900000 : 2400);
  return { index: i, power, tier: burst.tier, maxTiltDeg: burst.maxTiltDeg };
}
