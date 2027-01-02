// world-reactions.js — 로드맵 17절 「살아 있는 강호 반응 AI · 현상금 소문 추리」 런타임
// 순수 규칙·대사 풀·치환은 world-reactions-core.js (node --test 검증), 여기는 S·NPC·토스트 연동.
//
// 1) 구경꾼 원형 집결(fight_crowd / spar_watch) + 실전 사망 시 murder_flee 도주
// 2) 무공 목격 경악(martial_awe) — 문파·무공명 치환, 쿨다운
// 3) 정파·일반인 실전 에스컬레이션(jeongpa_warn → jeongpa_intervene)
// 4) 사파 몰림(sapa_swarm) → 잔당 도주(sapa_flee) → 우두머리 보복 증원(sapa_boss_return, 12~18초)
// 5) 현상금 이름표 배지 숨김(npc-profiles.js nameplateSub) + 객잔 소문 추리(bounty_rumor)
import { M, S } from "./state.js";
import { toast } from "./ui.js";
import { hubLayoutOf, sectDefs } from "./data.js";
import { locationById } from "./map.js";
import { WANTED_SLOTS, npcLifeState, wantedIdentityForSlot } from "./npc-life.js";
import { makeNpc } from "./characters.js";
import { groundHeight, safeSpawnNear } from "./physics.js";
import { npcFaction } from "./behavior.js";
import { isVillain } from "./rules.js";
import {
  AWE, BOUNTY_RUMOR, CROWD, JEONGPA, MURDER_FLEE, SAPA,
  bountyRumorLine, chooseRumorTarget, crowdCategoryKey, crowdSlots,
  createCooldownGate, escalationStage, gateReady, gateUse, hash01,
  isProtectedVictim, isSapaMember, martialAweInfo, martialAweLine, pickReaction,
  sapaBossDelaySec, sapaFleeTriggered, wantedBountyReward, wantedTrait, withJosa,
} from "./world-reactions-core.js";

// ---------- 런타임 상태 (세이브 제외 — 거점을 떠나면 정리) ----------
function emptyRuntime() {
  return {
    clock: 0, hubId: null,
    combat: null, combatIdleT: 0, crowd: [], crowdRefreshT: 0,
    crowdGate: createCooldownGate(),
    jeongpa: null, warners: [],
    sapa: null, sapaSeq: 0,
    awe: createCooldownGate(),
    murderGate: createCooldownGate(),
    rumorCursor: 0, rumorNotes: [],
    pendingToasts: [], lastLines: [], hold: null,
  };
}
let rt = emptyRuntime();

/** 테스트·검수용 상태 초기화 (런타임 전용). */
export function resetWorldReactions() {
  if (rt.crowd) for (const n of rt.crowd) if (n) delete n.wrGather;
  if (rt.warners) for (const n of rt.warners) if (n) delete n.wrApproach;
  rt = emptyRuntime();
}

function queueToast(text, ms = 3800) {
  const msg = String(text ?? "").trim();
  if (!msg) return;
  rt.pendingToasts.push({ text: msg, ms });
  if (rt.pendingToasts.length > 8) rt.pendingToasts.shift();
  rt.lastLines.push({ clock: Math.round(rt.clock * 100) / 100, text: msg });
  if (rt.lastLines.length > 24) rt.lastLines.shift();
}
function flushToasts() {
  if (!rt.pendingToasts.length) return;
  const list = rt.pendingToasts;
  rt.pendingToasts = [];
  let last = null;
  for (const item of list) { toast(item.text, item.ms); last = item; }
  // 방금 띄운 반응 대사가 같은 틱의 다른 토스트(격분·항복·범죄 안내…)에 곧바로 덮이지 않게 잠시 지킨다.
  if (last) rt.hold = { text: last.text, ms: last.ms, until: rt.clock + 1.6 };
}
/** 지킴 시간 동안 다른 토스트가 끼어들면 맨 위로 다시 올린다 (연속 같은 문구는 로그에서 합쳐진다). */
function assertToastHold() {
  const h = rt.hold;
  if (!h) return;
  if (rt.clock >= h.until) { rt.hold = null; return; }
  if (typeof document === "undefined") return;
  const el = document.getElementById("toastText");
  if (!el || el.textContent === h.text) return;
  toast(h.text, h.ms);
}

// ---------- 거점 전환 정리 ----------
function releaseCrowd() {
  for (const n of rt.crowd) if (n && n.wrGather) delete n.wrGather;
  rt.crowd = [];
  rt.combat = null;
  rt.combatIdleT = 0;
}
function stopWarners() {
  for (const n of rt.warners) if (n && n.wrApproach) delete n.wrApproach;
  rt.warners = [];
}
function resetForLocation() {
  releaseCrowd();
  stopWarners();
  rt.jeongpa = null;
  rt.sapa = null; // 새 거점 NPC 참조·보복 타이머·중복 스폰 예약까지 정리
  rt.combatIdleT = 0; rt.crowdRefreshT = 0;
  rt.hubId = S.wilderness ? null : S.locationId;
}

// ============================================================
// 1) 구경꾼 원형 집결 & 실전 사망 시 도주
// ============================================================
/** 비전투 일반 NPC(구경꾼 후보)인가. */
function isBystander(n) {
  if (!n || !n.active || n.dead || n.downed || n.surrendered) return false;
  if (n.role !== "commoner") return false;
  if (n.job === "wanted" || n.job === "bounty_hunter" || n.job === "story_foe") return false;
  if (n.hostileT > 0 || n.fleeT > 0) return false;
  if (n.roadEventId || n.onBoat || n.demoLock || n.arenaRole) return false;
  if (n === M.hero || n === M.bandit || n === M.brother) return false;
  return true;
}

/** 지금 벌어지는 비무(spar) 또는 실전(fight)의 종류와 중심. 없으면 null. */
function currentCombat() {
  const p = S.player;
  if (S.duel && S.duel.opponent) {
    const o = S.duel.opponent;
    if (o.active && !o.dead && !o.downed &&
        Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 18) {
      return { kind: "spar", cx: (p.pos.x + o.pos.x) / 2, cz: (p.pos.z + o.pos.z) / 2 };
    }
  }
  let foe = null, best = 18;
  for (const n of S.npcs) {
    if (!n || !n.active || n.dead || n.downed) continue;
    if (!(n.hostileT > 0 || n.wrCommitT > 0)) continue;
    const d = Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z);
    if (d < best) { best = d; foe = n; }
  }
  if (!foe) return null;
  return { kind: "fight", cx: (p.pos.x + foe.pos.x) / 2, cz: (p.pos.z + foe.pos.z) / 2 };
}

function crowdSlotsFor(center) {
  const seed = `${S.locationId}|${Math.round(center.cx)}|${Math.round(center.cz)}`;
  const raw = crowdSlots({ x: center.cx, z: center.cz }, { count: CROWD.maxSize, seed });
  // 무대·단상처럼 허브 바닥보다 높은 자리는 구경꾼이 올라가기 어렵다 → 같은 반지름에서 각도만 비틀어 바닥 자리를 찾는다.
  const baseY = Number.isFinite(S.hubBaseY) ? S.hubBaseY : 0;
  const flat = (p) => groundHeight(p.x, p.z, baseY + 1.2) - baseY <= 0.3;
  return raw.map((s) => {
    if (flat(s)) return s;
    for (let k = 1; k <= 10; k++) {
      const ang = s.angle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2;
      const p = { angle: ang, radius: s.radius,
        x: center.cx + Math.cos(ang) * s.radius, z: center.cz + Math.sin(ang) * s.radius };
      if (flat(p)) return p;
    }
    return s;
  });
}

/** 이미 잡은 슬롯 번호는 그대로 두고, 중심이 움직였을 때만 좌표를 새로 계산한다. */
function moveCrowdSlots(center) {
  if (!rt.crowd.length) return;
  const slots = crowdSlotsFor(center);
  for (const n of rt.crowd) {
    const g = n.wrGather;
    if (!g) continue;
    const s = slots[Number.isInteger(g.slot) ? g.slot : 0];
    if (!s) continue;
    g.cx = center.cx; g.cz = center.cz;
    g.x = s.x; g.z = s.z; g.speed = CROWD.speed;
  }
}

function recruitCrowd(center, kind) {
  const have = new Set(rt.crowd);
  const cands = [];
  for (const n of S.npcs) {
    if (have.has(n) || !isBystander(n)) continue;
    const d = Math.hypot(n.pos.x - center.cx, n.pos.z - center.cz);
    if (d > CROWD.noticeRadius) continue;
    cands.push({ n, d });
  }
  cands.sort((a, b) => a.d - b.d);
  const slots = crowdSlotsFor(center); // 8개 슬롯을 고정 해 두고 빈 자리부터 채운다 (기존 구경꾼은 흔들지 않는다)
  const used = new Set(rt.crowd.map((n) => n.wrGather?.slot).filter((v) => Number.isInteger(v)));
  let added = 0, speaker = null;
  for (const { n } of cands) {
    if (rt.crowd.length >= CROWD.maxSize) break;
    // 남은 빈 슬롯 중 지금 서 있는 곳에서 가장 가까운 자리
    let bestIdx = -1, bestD = Infinity;
    for (let i = 0; i < slots.length; i++) {
      if (used.has(i)) continue;
      const dd = Math.hypot(slots[i].x - n.pos.x, slots[i].z - n.pos.z);
      if (dd < bestD) { bestD = dd; bestIdx = i; }
    }
    if (bestIdx < 0) break;
    used.add(bestIdx);
    const s = slots[bestIdx];
    n.wrGather = { cx: center.cx, cz: center.cz, x: s.x, z: s.z, slot: bestIdx, speed: CROWD.speed };
    n.target = null; n.path = null; n.scheduleCommute = false; n.wanderT = 3;
    rt.crowd.push(n);
    if (!speaker) speaker = n;
    added++;
  }
  return { added, speaker: speaker || rt.crowd[0] || null };
}

function emitCrowdLine(kind, now, speaker) {
  if (!speaker) return;
  if (!gateReady(rt.crowdGate, kind, now)) return;
  const line = pickReaction(crowdCategoryKey(kind),
    `${S.locationId}|${Math.round(now * 10)}|${rt.crowd.length}`);
  if (!line) return;
  gateUse(rt.crowdGate, kind, now, CROWD.lineCooldownSec, 4);
  queueToast(`${kind === "spar" ? "👏" : "😨"} ${speaker.name}: “${line}”`, 3600);
}

function updateCombatCrowd(dt) {
  const now = rt.clock;
  const c = currentCombat();
  if (!c) {
    rt.combatIdleT = (rt.combatIdleT || 0) + dt;
    if (rt.combat && rt.combatIdleT > CROWD.endIdleSec) releaseCrowd();
    return;
  }
  rt.combatIdleT = 0;
  const prev = rt.combat;
  const changedKind = !prev || prev.kind !== c.kind;
  const moved = !!prev && !changedKind && Math.hypot(prev.cx - c.cx, prev.cz - c.cz) > 2.5;
  if (changedKind) {
    releaseCrowd();
    rt.combat = { kind: c.kind, cx: c.cx, cz: c.cz };
    rt.crowdRefreshT = 0;
  } else if (moved) {
    prev.cx = c.cx; prev.cz = c.cz;
    moveCrowdSlots(c);
  }
  // 자격을 잃은 구경꾼 정리 (맞았거나 도망쳤거나 전투에 끼어들었거나 멀어짐)
  let pruned = 0;
  for (const n of [...rt.crowd]) {
    const bad = !n || !n.active || n.dead || n.downed || n.surrendered ||
      n.hostileT > 0 || n.fleeT > 0 || !S.npcs.includes(n) ||
      Math.hypot(n.pos.x - c.cx, n.pos.z - c.cz) > CROWD.leaveRadius;
    if (bad) {
      if (n && n.wrGather) delete n.wrGather;
      const i = rt.crowd.indexOf(n);
      if (i >= 0) rt.crowd.splice(i, 1);
      pruned++;
    }
  }
  rt.crowdRefreshT -= dt;
  if (rt.crowdRefreshT <= 0) {
    rt.crowdRefreshT = 1.0;
    const { added, speaker } = recruitCrowd(c, rt.combat.kind);
    if (added) emitCrowdLine(rt.combat.kind, now, speaker);
  }
}

/** 실전에서 사망(행동불능)이 나면 겁먹은 일반인이 murder_flee 비명과 함께 반대 방향으로 도주. */
function triggerMurderFlee(victim) {
  const now = rt.clock;
  const vx = victim.pos.x, vz = victim.pos.z;
  const people = S.npcs
    .filter((m) => m !== victim && isBystander(m))
    .map((m) => ({ m, d: Math.hypot(m.pos.x - vx, m.pos.z - vz) }))
    .filter((x) => x.d <= MURDER_FLEE.radius)
    .sort((a, b) => a.d - b.d);
  if (!people.length) return 0;
  for (const { m } of people) {
    delete m.wrGather;
    const i = rt.crowd.indexOf(m);
    if (i >= 0) rt.crowd.splice(i, 1);
    m.fleeT = Math.max(m.fleeT || 0, MURDER_FLEE.fleeSec);
    m.witnessFleeFrom = { x: vx, z: vz };
    m.witnessReactionT = Math.max(m.witnessReactionT || 0, 12);
    m.hostileT = 0;
  }
  if (!gateReady(rt.murderGate, "murder", now)) return people.length;
  gateUse(rt.murderGate, "murder", now, MURDER_FLEE.cooldownSec, 0);
  const speaker = people[0].m;
  const line = pickReaction("murder_flee", `${victim.id}|${Math.floor(now * 10)}`);
  if (line) queueToast(`😱 ${speaker.name}: “${line}”`, 4000);
  return people.length;
}

// ============================================================
// 2) 무공 목격 경악 (martial_awe)
// ============================================================
/** 플레이어(또는 고수)가 문파 무공·절기를 시전했을 때 주변 관전자가 경악한다. */
export function announceMartialAwe(art) {
  if (!art || !S.started || S.wilderness) return null;
  const now = rt.clock;
  const info = martialAweInfo(art, sectDefs());
  if (!info.ok) return null; // 기초 무공 등은 제외
  if (!gateReady(rt.awe, info.camp, now)) return null; // 쿨다운 (무공 계열별 10초 · 전체 8초)
  const p = S.player;
  const listeners = S.npcs.filter((n) => n && n.active && !n.dead && !n.downed && !n.surrendered &&
    !(n.hostileT > 0) && n.role !== "bandit" && n.role !== "sapa" && n.role !== "revenge" &&
    n.job !== "wanted" && n.job !== "bounty_hunter" && !n.roadEventId &&
    Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) <= AWE.radius);
  if (!listeners.length) return null;
  const rank = (n) => (n.role === "commoner" ? 0 : 1);
  listeners.sort((a, b) => rank(a) - rank(b) ||
    Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z));
  const speaker = listeners[0];
  const res = martialAweLine(art, sectDefs(), `${art.id}|${S.locationId}|${Math.floor(now * 10)}`);
  if (!res.ok) return null;
  gateUse(rt.awe, info.camp, now, AWE.cooldownSec, AWE.globalCooldownSec);
  queueToast(`😲 ${speaker.name}: “${res.line}”`, 4200);
  return { line: res.line, speaker: speaker.name, camp: res.camp };
}

// ============================================================
// 3) 정파·일반인 실전 에스컬레이션 (jeongpa_warn → jeongpa_intervene)
// ============================================================
/** 시야 안의 다른 정파인(경고·참전 후보)인가. 협객(M.hero)은 전용 흐름이라 제외. */
function isJeongpaDefender(n) {
  if (!n || !n.active || n.dead || n.downed || n.surrendered) return false;
  if (n === M.hero || n === M.bandit || n === M.brother) return false;
  if (n.hostileT > 0 || n.fleeT > 0) return false;
  if (n.roadEventId || n.onBoat || n.demoLock) return false;
  if (["sapa", "bandit", "revenge", "hero"].includes(n.role)) return false;
  if (["wanted", "sapa", "bandit", "bandit_chief", "bounty_hunter", "story_foe"].includes(n.job))
    return false;
  const f = npcFaction(n);
  if (f === "sapa" || f === "magyo" || f === "blood") return false;
  if (n.role === "martial") return true;
  return ["patrol", "officer", "ally_master", "escort", "guard"].includes(n.job);
}

function warnJeongpa(enc) {
  const v = enc.victim;
  const vx = v?.pos?.x ?? S.player.pos.x, vz = v?.pos?.z ?? S.player.pos.z;
  const defs = S.npcs
    .filter((n) => n !== v && isJeongpaDefender(n) && !enc.warned.has(n.id))
    .map((n) => ({ n, d: Math.hypot(n.pos.x - vx, n.pos.z - vz) }))
    .filter((x) => x.d <= JEONGPA.warnRadius)
    .sort((a, b) => a.d - b.d)
    .slice(0, JEONGPA.maxWarners);
  if (!defs.length) return;
  const chosen = [];
  for (const { n } of defs) {
    enc.warned.add(n.id);
    n.wrApproach = { keep: JEONGPA.keepDist, speed: JEONGPA.approachSpeed };
    n.guardDuty = false;
    if (!rt.warners.includes(n)) rt.warners.push(n);
    chosen.push(n);
  }
  const speaker = chosen[0];
  const line = pickReaction("jeongpa_warn", `${enc.victimId}|${enc.hits}|${Math.floor(rt.clock * 10)}`);
  if (line) queueToast(`⚠ ${speaker.name}: “${line}”`, 4000);
}

function interveneJeongpa(enc) {
  const v = enc.victim;
  const vx = v?.pos?.x ?? S.player.pos.x, vz = v?.pos?.z ?? S.player.pos.z;
  const joined = [];
  const pick = (n) => {
    if (enc.intervened.has(n.id)) return;
    n.wrApproach = null; n.guardDuty = false; n.fleeT = 0; n.surrendered = false;
    n.hostileT = Math.max(n.hostileT || 0, JEONGPA.interveneHostileSec);
    n.wrCommitT = Math.max(n.wrCommitT || 0, JEONGPA.commitSec);
    enc.intervened.add(n.id);
    joined.push(n);
  };
  // 1) 경고하던 정파인이 먼저 검을 뽑는다
  for (const n of rt.warners) {
    if (!n || !n.active || n.dead || n.downed) continue;
    if (enc.warned.has(n.id)) pick(n);
  }
  // 2) 가까운 다른 정파인도 참전 합류 (상한)
  if (enc.intervened.size < JEONGPA.maxInterveners) {
    const extras = S.npcs
      .filter((n) => n !== v && !enc.intervened.has(n.id) && isJeongpaDefender(n))
      .map((n) => ({ n, d: Math.hypot(n.pos.x - vx, n.pos.z - vz) }))
      .filter((x) => x.d <= JEONGPA.joinRadius)
      .sort((a, b) => a.d - b.d);
    for (const { n } of extras) {
      if (enc.intervened.size >= JEONGPA.maxInterveners) break;
      pick(n);
    }
  }
  if (!joined.length) return;
  const speaker = joined[0];
  const line = pickReaction("jeongpa_intervene", `${enc.victimId}|${enc.hits}|${Math.floor(rt.clock * 10)}`);
  if (line) queueToast(`⚔ ${speaker.name}: “${line}”`, 4200);
}

function updateJeongpaEscalation() {
  const enc = rt.jeongpa;
  if (!enc) return;
  if (!enc.victim || (!S.npcs.includes(enc.victim) && !enc.victim.wrBoss)) {
    stopWarners(); rt.jeongpa = null; return;
  }
  // 경고 중인데 다른 이유로 이미 적대가 됐으면 접근 표시 정리
  for (const n of rt.warners)
    if (n && n.hostileT > 0 && n.wrApproach) delete n.wrApproach;
  if (rt.clock - enc.lastHit > JEONGPA.resetSec) {
    stopWarners(); rt.jeongpa = null;
  }
}

// ============================================================
// 4) 사파 패거리 몰림 → 잔당 도주 → 우두머리 보복 증원
// ============================================================
function triggerSapaSwarm(victim) {
  if (!victim || !victim.active || victim.dead || victim.downed) return;
  if (!isSapaMember(victim)) return;
  if (victim.wrBoss || victim.wrMinion) return;
  const now = rt.clock;
  let sw = rt.sapa && rt.sapa.hubId === S.locationId ? rt.sapa : null;
  if (sw && sw.fled) {
    // 이미 잔당이 도주한 사건 — 따로 맞은 자만 맞서고 보복 타이머는 그대로 둔다
    victim.hostileT = Math.max(victim.hostileT || 0, 15);
    return;
  }
  if (!sw) {
    const id = `sapa_${S.locationId}_${++rt.sapaSeq}`;
    const mates = S.npcs
      .filter((n) => n !== victim && !n.wrBoss && !n.wrMinion && isSapaMember(n))
      .map((n) => ({ n, d: Math.hypot(n.pos.x - victim.pos.x, n.pos.z - victim.pos.z) }))
      .filter((x) => x.d <= SAPA.swarmRadius)
      .sort((a, b) => a.d - b.d)
      .slice(0, Math.max(0, SAPA.swarmMax - 1));
    const members = [victim, ...mates.map((x) => x.n)];
    sw = rt.sapa = {
      id, hubId: S.locationId, members, total: members.length, defeated: 0,
      fled: false, swarmed: false, bossDueClock: null, bossSpawned: false, bossRefs: [],
      lastActive: now, lineAt: -1e9,
    };
  } else if (!sw.members.includes(victim)) {
    sw.members.push(victim);
    sw.total = sw.members.length;
  }
  sw.lastActive = now;
  if (!sw.swarmed) {
    sw.swarmed = true;
    for (const m of sw.members) {
      if (!m || !m.active || m.dead || m.downed) continue;
      m.hostileT = Math.max(m.hostileT || 0, 20);
      m.wrCommitT = Math.max(m.wrCommitT || 0, 12);
      m.fleeT = 0; m.surrendered = false;
    }
    sw.lineAt = now;
    const speaker = sw.members.find((m) => m && m !== victim && m.active && !m.dead && !m.downed) || victim;
    const line = pickReaction("sapa_swarm", `${sw.id}|${sw.total}|${Math.floor(now * 10)}`);
    if (line) queueToast(`⚔ ${speaker.name}: “${line}”`, 3800);
  } else {
    victim.hostileT = Math.max(victim.hostileT || 0, 15);
  }
}

function spawnSapaBoss(sw) {
  if (!sw || sw.hubId !== S.locationId || S.wilderness) return null;
  if (S.npcs.some((n) => n.wrBoss && n.active && !n.dead && !n.downed)) {
    sw.bossSpawned = true; sw.bossDueClock = null; return null; // 중복 스폰 방지
  }
  const p = S.player;
  const a = hash01(`${sw.id}|bossang`, 51) * Math.PI * 2;
  const spot = safeSpawnNear(p.pos.x + Math.cos(a) * SAPA.spawnRadius,
    p.pos.z + Math.sin(a) * SAPA.spawnRadius);
  const loc = locationById(S.locationId);
  const short = loc ? String(loc.name).split(" ")[0] : "사파";
  const tag = Math.floor(rt.clock * 10);
  const bossId = `${sw.id}_boss_${tag}`;
  const line = pickReaction("sapa_boss_return", `${sw.id}|${tag}`);
  const boss = makeNpc(bossId, `${short} 보복대장`, spot.x, spot.z, 0x5a1a2a,
    "내 형제들을 건드린 놈이 네놈이냐!", "sapa", spot.y);
  boss.job = "sapa"; boss.faction = "sapa"; boss.role = "sapa";
  boss.maxHp = SAPA.bossHp; boss.hp = SAPA.bossHp; boss.dmg = SAPA.bossDmg;
  boss.combatSpeed = SAPA.bossSpeed; boss.aggressor = true; boss.provokedByPlayer = false;
  boss.hostileT = SAPA.hostileSec; boss.wrCommitT = SAPA.commitSec; boss.wrBoss = true;
  const refs = [boss];
  for (let i = 0; i < SAPA.bossMinions; i++) {
    const ang = a + (i === 0 ? 0.55 : -0.55);
    const ms = safeSpawnNear(p.pos.x + Math.cos(ang) * (SAPA.spawnRadius + 1.5),
      p.pos.z + Math.sin(ang) * (SAPA.spawnRadius + 1.5));
    const m = makeNpc(`${bossId}_m${i}`, "사파 보복대원", ms.x, ms.z, 0x4a2230,
      "두목님을 모시라!", "sapa", ms.y);
    m.job = "sapa"; m.faction = "sapa"; m.role = "sapa";
    m.maxHp = SAPA.minionHp; m.hp = SAPA.minionHp; m.dmg = SAPA.minionDmg;
    m.combatSpeed = SAPA.minionSpeed; m.aggressor = true; m.provokedByPlayer = false;
    m.hostileT = SAPA.hostileSec; m.wrCommitT = Math.max(0, SAPA.commitSec - 8); m.wrMinion = true;
    refs.push(m);
  }
  sw.bossSpawned = true; sw.bossDueClock = null; sw.bossRefs = refs;
  sw.lastActive = rt.clock;
  queueToast(`⚔ ${withJosa(boss.name, "이/가")} 부하 ${SAPA.bossMinions}명과 함께 나타났다! “${line}”`, 5200);
  return boss;
}

function updateSapaSwarm() {
  const sw = rt.sapa;
  if (!sw) return;
  if (sw.hubId !== S.locationId || S.wilderness) { rt.sapa = null; return; }
  if (sw.bossDueClock != null && !sw.bossSpawned && rt.clock >= sw.bossDueClock)
    spawnSapaBoss(sw);
  else if (sw.bossDueClock == null && !sw.bossSpawned && !sw.fled &&
      rt.clock - sw.lastActive > SAPA.expireSec)
    rt.sapa = null; // 오래 조용하면 사건 정리
}

// ---------- 전투 훅 (actions.js) ----------
/**
 * 플레이어가 비무가 아닌 실전에서 NPC를 때렸을 때 (applyStrikeHit).
 * 사파면 패거리 몰림, 정파인·일반인이면 경고→참전 누적.
 */
export function onWorldReactionStrike(victim, dmg = 0, opts = {}) {
  if (!S.started || S.wilderness || !victim) return;
  if (S.duel) return; // 친선 비무·공식 대결은 실전이 아니다
  if (isSapaMember(victim)) { triggerSapaSwarm(victim); return; }
  if (!isProtectedVictim(victim)) return;
  const now = rt.clock;
  let enc = rt.jeongpa;
  if (!enc || enc.victimId !== victim.id || now - enc.lastHit > JEONGPA.resetSec) {
    if (enc) stopWarners();
    enc = rt.jeongpa = {
      victimId: victim.id, victim, damage: 0, hits: 0,
      warned: new Set(), intervened: new Set(), lastHit: now,
    };
  }
  enc.victim = victim;
  enc.damage += Math.max(0, Number(dmg) || 0);
  enc.hits += 1;
  enc.lastHit = now;
  const victimDown = !!opts.victimDown || victim.downed || victim.hp <= 0;
  const stage = escalationStage({ damage: enc.damage, hits: enc.hits, victimDown });
  if (stage >= 2) interveneJeongpa(enc); // 2단계: 경고하던 정파인 + 주변 정파인이 바로 참전
  else if (stage >= 1) warnJeongpa(enc);
}

/**
 * NPC가 쓰러졌을 때 (downNpc): 사파 제압 누적 → 잔당 도주·우두머리 타이머,
 * 실전 사망이면 일반인 murder_flee 도주. duel/officialDuel 은 제외.
 */
export function onWorldReactionDown(n, opts = {}) {
  if (!S.started || !n) return;
  if (opts.killer && opts.killer !== "player") return;
  const now = rt.clock;
  // 우두머리 제압 → 보복 타이머·중복 스폰 예약 정리
  if (n.wrBoss) {
    if (rt.sapa && rt.sapa.hubId === S.locationId) rt.sapa = null;
    return;
  }
  if (n.wrMinion) return;
  const sw = rt.sapa;
  if (!S.wilderness && sw && sw.hubId === S.locationId && sw.members.includes(n)) {
    sw.defeated += 1;
    sw.lastActive = now;
    if (!sw.fled && sapaFleeTriggered({ defeated: sw.defeated, total: sw.total })) {
      sw.fled = true;
      const remain = sw.members.filter((m) => m && m !== n && m.active && !m.dead && !m.downed);
      let speaker = null;
      for (const m of remain) {
        m.hostileT = 0; m.wrCommitT = 0; m.surrendered = false;
        if (m.wrApproach) delete m.wrApproach;
        m.fleeT = Math.max(m.fleeT || 0, 10);
        m.witnessFleeFrom = { x: S.player.pos.x, z: S.player.pos.z };
        m.witnessReactionT = Math.max(m.witnessReactionT || 0, 12);
        if (!speaker) speaker = m;
      }
      const line = pickReaction("sapa_flee", `${sw.id}|${sw.defeated}|${sw.total}`);
      queueToast(speaker ? `😱 ${speaker.name}: “${line}”` : `😱 ${line}`, 3800);
      sw.bossDueClock = now + sapaBossDelaySec(`${sw.id}|${sw.defeated}|${sw.total}`);
      sw.bossSpawned = false;
    }
    return;
  }
  // 1) 실전 사망 → murder_flee
  if (opts.officialDuel || S.duel || S.wilderness) return;
  if (isVillain(n) || n.job === "wanted") return; // 악당·현상범 토벌은 비명 도주 대상이 아니다
  if (n.role === "sapa" || n.role === "bandit" || n.role === "revenge") return;
  triggerMurderFlee(n);
}

// ============================================================
// 5) 현상금 소문 추리 (bounty_rumor) — 객잔 점소이·주인·길손
// ============================================================
export function isInnRumorNpc(n) {
  if (!n) return false;
  const text = `${n.name || ""} ${n.roleTitle || ""} ${n.title || ""}`;
  if (n.job === "innkeeper" || n.job === "waiter") return true;
  if (n.job === "traveler" && n.role === "commoner") return true;
  return /점소이|객잔 주인|주막 주인|나그네|길손/.test(text);
}

/** 지금 활성 수배 대상(거점별 수배범 명부) + 목격 구역·특징·현상금. */
export function activeWantedTargets() {
  const life = npcLifeState(S);
  const out = [];
  for (const slot of WANTED_SLOTS) {
    const identity = wantedIdentityForSlot(life, slot.slotId, S.gameMin);
    if (!identity) continue;
    const layout = hubLayoutOf(slot.hubId);
    const zone = (layout?.zones || []).find((z) => z.kind === "alley");
    out.push({
      slotId: slot.slotId, hubId: slot.hubId, hubName: slot.hubName,
      name: identity.name, epithet: identity.epithet, display: identity.display,
      zone: zone?.name || "뒷골목",
      trait: wantedTrait(identity.name),
      reward: wantedBountyReward(identity.name),
    });
  }
  return out;
}

export function heardBountyRumors() { return rt.rumorNotes.slice(); }

export function showRumorNotes(npc, showMenu) {
  const notes = rt.rumorNotes;
  const opts = [{ header: true, label: `📝 들은 수배 소문 단서 ${notes.length}건` }];
  if (!notes.length)
    opts.push({ header: true, label: "아직 들은 소문이 없다. 객잔 점소이·주인·길손에게 물어보자." });
  for (const n of notes.slice(0, BOUNTY_RUMOR.maxNotes))
    opts.push({ header: true, label: `🎯 ${n.target} — ${n.hubName} · ${n.zone} · ${n.trait} · 현상금 ${n.reward}냥` });
  opts.push({ label: "🗞 다른 소문 묻기", fn: () => hearBountyRumor(npc, showMenu) });
  opts.push({ label: "✓ 알겠다", fn: () => {} });
  if (typeof showMenu === "function") showMenu(`📝 ${npc.name}에게 들은 수배 단서`, opts);
}

/** 소문을 물으면 현재 활성 수배 대상 하나를 bounty_rumor 템플릿으로 들려준다. */
export function hearBountyRumor(npc, showMenu = null) {
  const targets = activeWantedTargets();
  if (!targets.length) {
    toast(`${npc.name}: “요즘 붙은 수배 전단은 없소이다.”`, 3200);
    return null;
  }
  const pick = chooseRumorTarget(targets, { hubId: S.locationId, cursor: rt.rumorCursor });
  rt.rumorCursor += 1;
  const seed = `${pick.slotId}|${pick.name}|${rt.rumorCursor}`;
  const res = bountyRumorLine({ targetName: pick.name, hubName: pick.hubName,
    zoneName: pick.zone, trait: pick.trait, seed });
  toast(`🗞 ${npc.name}: “${res.line}” (현상금 ${res.reward}냥 · ${pick.hubName} 관아)`, 6400);
  rt.rumorNotes.unshift({ npcName: npc.name, target: pick.name, hubName: pick.hubName,
    zone: pick.zone, trait: pick.trait, reward: res.reward, line: res.line, atGameMin: S.gameMin });
  if (rt.rumorNotes.length > BOUNTY_RUMOR.maxNotes) rt.rumorNotes.length = BOUNTY_RUMOR.maxNotes;
  if (typeof showMenu === "function") {
    showMenu(`🗞 ${npc.name}의 수배 소문`, [
      { header: true, label: `“${res.line}”` },
      { header: true, label: `🎯 ${pick.name} (${pick.epithet}) — 목격 거점 ${pick.hubName} · 출몰 구역 ${pick.zone}` },
      { header: true, label: `🧥 특징: ${pick.trait}` },
      { header: true, label: `💰 현상금 ${res.reward}냥 (${pick.hubName} 관아 게시)` },
      { label: "🗞 다른 소문 묻기", fn: () => hearBountyRumor(npc, showMenu) },
      { label: "📝 들은 수배 단서 보기", fn: () => showRumorNotes(npc, showMenu) },
      { label: "✓ 알겠다", fn: () => {} },
    ]);
  }
  return { ...res, target: pick };
}

/** NPC 메뉴에 붙는 소문 항목 (actions.tryInteract). */
export function worldRumorMenuOptions(npc, showMenu) {
  if (!isInnRumorNpc(npc)) return [];
  return [{
    label: "🗞 현상수배 소문 묻기 (이름·거점·특징·현상금)",
    fn: () => {
      if (rt.rumorNotes.length > 0 && typeof showMenu === "function") {
        showMenu(`🗞 ${npc.name}에게 무엇을 물을까요?`, [
          { label: "🗞 수배범 소문 캐기", fn: () => hearBountyRumor(npc, showMenu) },
          { label: `📝 들은 수배 단서 보기 (${rt.rumorNotes.length}건)`, fn: () => showRumorNotes(npc, showMenu) },
          { label: "✓ 그만두기", fn: () => {} },
        ]);
      } else hearBountyRumor(npc, showMenu);
    },
  }];
}

// ============================================================
// 매 틱 갱신 (sim.js step 에서 호출)
// ============================================================
export function updateWorldReactions(dt) {
  if (!S.started) return;
  rt.clock += dt;
  if (rt.hubId !== S.locationId || (S.wilderness && rt.hubId !== null)) resetForLocation();
  flushToasts();
  if (S.wilderness) return;
  updateCombatCrowd(dt);
  updateJeongpaEscalation();
  updateSapaSwarm();
  assertToastHold();
}

/** 검수·테스트용 스냅숏 (읽기 전용). */
export function worldReactionDebug() {
  const comb = rt.combat;
  return {
    clock: Math.round(rt.clock * 100) / 100,
    hubId: rt.hubId,
    combat: comb ? { kind: comb.kind, cx: Math.round(comb.cx * 10) / 10, cz: Math.round(comb.cz * 10) / 10 } : null,
    crowd: rt.crowd.map((n) => ({
      id: n.id, name: n.name,
      x: Math.round(n.pos.x * 10) / 10, z: Math.round(n.pos.z * 10) / 10,
      dist: comb ? Math.round(Math.hypot(n.pos.x - comb.cx, n.pos.z - comb.cz) * 10) / 10 : null,
      slotDist: n.wrGather ? Math.round(Math.hypot(n.wrGather.x - comb.cx, n.wrGather.z - comb.cz) * 10) / 10 : null,
      atSlot: n.wrGather ? Math.hypot(n.wrGather.x - n.pos.x, n.wrGather.z - n.pos.z) <= 0.9 : false,
      facing: Math.atan2(comb.cx - n.pos.x, comb.cz - n.pos.z),
    })),
    jeongpa: rt.jeongpa ? {
      victimId: rt.jeongpa.victimId, damage: rt.jeongpa.damage, hits: rt.jeongpa.hits,
      warned: [...rt.jeongpa.warned], intervened: [...rt.jeongpa.intervened],
      stage: escalationStage({ damage: rt.jeongpa.damage, hits: rt.jeongpa.hits,
        victimDown: !!(rt.jeongpa.victim?.downed || rt.jeongpa.victim?.hp <= 0) }),
    } : null,
    warners: rt.warners.map((n) => ({ id: n.id, name: n.name, approaching: !!n.wrApproach, hostile: (n.hostileT || 0) > 0 })),
    sapa: rt.sapa ? {
      id: rt.sapa.id, hubId: rt.sapa.hubId, total: rt.sapa.total, defeated: rt.sapa.defeated,
      fled: rt.sapa.fled, members: rt.sapa.members.map((m) => m && m.id),
      bossDueIn: rt.sapa.bossDueClock != null ? Math.round((rt.sapa.bossDueClock - rt.clock) * 100) / 100 : null,
      bossSpawned: rt.sapa.bossSpawned,
      bossRefs: rt.sapa.bossRefs.map((m) => ({ id: m.id, name: m.name, downed: !!m.downed, dead: !!m.dead })),
    } : null,
    rumorCursor: rt.rumorCursor,
    rumorNotes: rt.rumorNotes.slice(0, 3),
    lastLines: rt.lastLines.slice(-6),
  };
}
