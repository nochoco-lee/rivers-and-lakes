// duel-rules.js — 비무대 전용 비무 규칙 (순수 함수, THREE·S 없음 → 노드 테스트)
// 2026-12-29 사용자 확정 [#1605]·[#1629]:
//   "비무는 비무대·연무대 안에서 만난 NPC 하고만, 둘 다 비무대 안에 있을 때만."
//   "NPC 도 비무대 안에 있는 NPC 가 가끔 비무를 걸게 — 둘 다 비무대 안에 있을 때."
// 2026-12-29 사용자 확정 [#1648]:
//   "비무 중에는 비무 상대 외에는 타격을 입지 않는 걸로 하자 (구경꾼 무피해)."
//
// 이 모듈이 담는 것:
//  · 비무대(arena) 레이아웃 요소 → 영역(이름·중심·크기) — 모든 거점의 `kind:"arena"` 요소 공용
//  · 안/밖 판정(isInsideArena·bothInsideSameArena)과 안내 문구(arenaDuelGate)
//  · 비무 중 타격 대상 필터(duelStrikeTargets)와 방어 초식 밀치기 대상(defensePushTargets)
//  · NPC 선제 친선 비무 도전: 조건(arenaChallengeEligible)·쿨다운·결정적 확률·보상

import { ARENA_DAY_MIN, arenaDay, sanitizeArenaState } from "./arena-rules.js?v=202612302310";

export const ARENA_PAD = 1.0; // 비무대 가장자리·계단 여유 (m). 이 안이면 같은 무대로 본다.

// 무대 키트(arena-kit-spec.js ARENA_STYLES)의 이름을 그대로 쓴다 — 순환 import 없이 표만 둔다.
const STAGE_ARENA_NAMES = { shaolin: "소림 연무대", jiangnan: "항주 비무장" };
const BEARING_NAMES = ["북쪽", "북동쪽", "동쪽", "남동쪽", "남쪽", "남서쪽", "서쪽", "북서쪽"];

/** dx,dz 방향의 8방위 이름 (북 = -z). */
export function arenaBearingName(dx, dz) {
  const ang = Math.atan2(dx, -dz);
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return BEARING_NAMES[idx];
}

/**
 * 레이아웃의 `kind:"arena"` 요소를 비무대 영역으로 해석한다.
 * stage가 있으면 높인 돌 연무대(무대 이름: 소림 연무대·항주 비무장), 없으면 평평한 연무장.
 */
export function arenaZonesFromLayout(layout, hubName = "") {
  const els = (layout?.elements || []).filter((e) => e && e.kind === "arena");
  const zones = layout?.zones || [];
  const hub = hubName || "거점";
  const short = String(hub).split(/\s+/)[0] || "거점";
  const b = layout?.bounds;
  const cx = b ? (b.minX + b.maxX) / 2 : 0;
  const cz = b ? (b.minZ + b.maxZ) / 2 : 0;
  const list = els.map((el) => {
    let name;
    if (el.stage) name = STAGE_ARENA_NAMES[el.stage.style] || `${short} 연무대`;
    else if (els.length === 1) name = `${short} 연무장`;
    else {
      const z = zones.find((zn) => el.x >= zn.minX && el.x <= zn.maxX &&
        el.z >= zn.minZ && el.z <= zn.maxZ);
      name = z?.name ? `${z.name} 연무장` : `${short} 연무장`;
    }
    return {
      x: el.x, z: el.z, w: el.w, d: el.d, baseY: el.baseY || 0,
      name, staged: !!el.stage, hubId: layout?.id || null,
    };
  });
  // 같은 이름이 겹치면(한 구역에 연무장이 여럿) 거점 중심 기준 방위로 구분한다 (동쪽 연무장·서쪽 연무장…).
  const counts = new Map();
  for (const z of list) counts.set(z.name, (counts.get(z.name) || 0) + 1);
  for (const z of list) {
    if (counts.get(z.name) > 1)
      z.name = `${short} ${arenaBearingName(z.x - cx, z.z - cz)} 연무장`;
  }
  return list;
}

/** 점 (x,z)가 비무대 영역 안인가 (가장자리 pad 포함). */
export function arenaRectContains(zone, x, z, pad = ARENA_PAD) {
  return !!zone && Math.abs(x - zone.x) <= zone.w / 2 + pad &&
    Math.abs(z - zone.z) <= zone.d / 2 + pad;
}

/** (x,z)를 품는 비무대. 겹치면 작은 무대(높은 연무대) 우선. */
export function arenaAt(x, z, zones, pad = ARENA_PAD) {
  let best = null;
  for (const zn of zones || []) {
    if (!arenaRectContains(zn, x, z, pad)) continue;
    if (!best || zn.w * zn.d < best.w * best.d) best = zn;
  }
  return best;
}

export function isInsideArena(x, z, zones, pad = ARENA_PAD) {
  return !!arenaAt(x, z, zones, pad);
}

/**
 * 플레이어와 NPC가 같은 비무대 안에 있으면 그 비무대를, 아니면 null.
 * (플레이어 밖 / NPC 밖 / 서로 다른 비무대 모두 null — 서로 같은 객체일 때만 통과)
 */
export function bothInsideSameArena(playerPos, npcPos, zones, pad = ARENA_PAD) {
  const a = arenaAt(playerPos.x, playerPos.z, zones, pad);
  if (!a) return null;
  return arenaRectContains(a, npcPos.x, npcPos.z, pad) ? a : null;
}

/** 플레이어에서 가장 가까운 비무대 (이름·방위·거리). 비무대가 없으면 null. */
export function nearestArenaInfo(zones, x, z) {
  let best = null;
  for (const zn of zones || []) {
    const dx = zn.x - x, dz = zn.z - z;
    const dist = Math.hypot(dx, dz);
    if (!best || dist < best.dist)
      best = { zone: zn, name: zn.name, dir: arenaBearingName(dx, dz), dist };
  }
  return best;
}

/**
 * 비무 신청 게이트. 둘 다 같은 비무대 안일 때만 ok.
 * 밖이면 자연스러운 안내 문구(message)를 함께 돌려준다.
 */
export function arenaDuelGate(playerPos, npcPos, zones, pad = ARENA_PAD) {
  const pz = arenaAt(playerPos.x, playerPos.z, zones, pad);
  if (pz && arenaRectContains(pz, npcPos.x, npcPos.z, pad))
    return { ok: true, zone: pz, reason: "", message: "" };
  if (pz) return {
    ok: false, zone: pz, reason: "other_outside",
    message: `비무는 같은 비무대(연무대) 안에 서로 있을 때만 할 수 있소. (${pz.name})`,
  };
  const near = nearestArenaInfo(zones, playerPos.x, playerPos.z);
  if (near) return {
    ok: false, zone: null, reason: "player_outside",
    message: `비무는 비무대(연무대) 안에서만 할 수 있소. (가까운 곳: ${near.name} · ${near.dir})`,
  };
  return {
    ok: false, zone: null, reason: "no_arena",
    message: "비무는 비무대(연무대) 안에서만 할 수 있소. (이 거점에는 비무대가 없다)",
  };
}

/**
 * 비무 신청(startDuel)의 순수 판정 — 무장·S 갱신은 actions.js가 한다.
 * 이미 비무 중이면 거절, 아니면 비무대 게이트를 그대로 적용한다.
 * (공식 대결 arena_spar·magyo_rank는 startDuel을 거치지 않고 각자 S.duel을 만든다 — 영향 없음)
 */
export function startDuelPlan({ duel = null, playerPos, npcPos, zones, pad = ARENA_PAD }) {
  if (duel) return { ok: false, reason: "already_dueling", zone: null, message: "이미 비무 중이다", errorSeconds: 2400 };
  const gate = arenaDuelGate(playerPos, npcPos, zones, pad);
  if (!gate.ok)
    return { ok: false, reason: gate.reason, zone: gate.zone, message: gate.message, errorSeconds: 4600 };
  return { ok: true, reason: "", zone: gate.zone, message: "", errorSeconds: 0 };
}

// ---------- 비무 중 구경꾼 무피해 ----------
/** 비무(S.duel) 중에는 비무 상대만 타격 대상이다. 구경꾼은 호 안에 있어도 제외. */
export function duelTargetAllowed(n, duelOpponent) {
  return !duelOpponent || n === duelOpponent;
}

/**
 * 공격·대인 초식·광역 초식이 맞출 수 있는 NPC (가까운 순).
 * duelOpponent가 있으면 그 상대 외의 NPC는 호 안에 있어도 절대 포함되지 않는다.
 *  - range: 초식/무기 사거리
 *  - arcDot: 전방 호의 cos 문턱 (0.6m 이내는 방향 무관)
 *  - sameLevelY: 높이차 허용
 *  - mustSee(n): 은밀 초식의 시야 판정 (숨은 초식만)
 */
export function duelStrikeTargets(npcs, {
  px, py, pz, yaw, range, arcDot, duelOpponent = null, sameLevelY = 2.2, mustSee = null,
}) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return (npcs || []).filter((n) => {
    if (!n || !n.active || n.dead || n.downed) return false;
    if (!duelTargetAllowed(n, duelOpponent)) return false;
    const dx = n.pos.x - px, dz = n.pos.z - pz;
    const d = Math.hypot(dx, dz);
    if (Math.abs(n.pos.y - py) > sameLevelY) return false;
    if (d > range) return false;
    if (!(d < 0.6 || (dx * fx + dz * fz) / d > arcDot)) return false;
    if (mustSee && !mustSee(n)) return false;
    return true;
  }).sort((a, b) =>
    Math.hypot(a.pos.x - px, a.pos.z - pz) - Math.hypot(b.pos.x - px, b.pos.z - pz));
}

/**
 * 방어 초식이 밀어낼 수 있는 대상과 밀쳐낼 변위.
 * 비무(S.duel) 중에는 오직 비무 상대만 — 이전에 적대(hostileT > 0)였던 구경꾼도
 * 밀리지 않고 자극(hitT·provokedByPlayer)되지 않는다.
 * 비무 밖에서는 기존 규칙 그대로: 적대자·토벌대·도적 사건의 도적만.
 */
export function defensePushTargets(npcs, {
  px, py, pz, yaw, range, arcDot, push,
  duelOpponent = null, bandit = null, banditActive = false, sameLevelY = 2.2,
}) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const out = [];
  for (const n of npcs || []) {
    if (!n || !n.active || n.dead || n.downed) continue;
    if (duelOpponent) {
      if (n !== duelOpponent) continue; // 비무 중 구경꾼 무피해
    } else {
      const threatening = (n.hostileT || 0) > 0 || !!n.isTabooPursuit ||
        (!!bandit && n === bandit && banditActive);
      if (!threatening) continue;
    }
    const dx = n.pos.x - px, dz = n.pos.z - pz;
    const d = Math.hypot(dx, dz);
    if (d > range || Math.abs(n.pos.y - py) > sameLevelY) continue;
    if (d >= 0.6 && (dx * fx + dz * fz) / d <= arcDot) continue;
    const len = d || 1;
    out.push({ n, dx: (dx / len) * push, dz: (dz / len) * push });
  }
  return out;
}

// ---------- NPC 선제 친선 비무 도전 ----------
export const ARENA_CHALLENGE = {
  hpMinPct: 0.45,        // 플레이어 체력이 최대치의 45% 초과일 때만
  cooldownGameMin: 360,  // 한 번 제안하면 6게임시간은 조용히
  dailyCap: 1,           // 같은 거점에서 게임 하루 1번
  chance: 0.05,          // 검사 1회(약 2초)마다 굴리는 확률 — 서 있으면 1분 안팎
  calmRadius: 24,        // 주변에 적대자·토벌대가 있으면 싸움 중으로 본다
  maxNpcDist: 26,        // 같은 비무대 안이라도 너무 먼 상대는 제외
  minNpcDist: 1.2,
};

export const ARENA_CHALLENGE_REWARD = {
  win: { gold: 6, standing: 2, xp: 4 },
  loss: { gold: 0, standing: 0, xp: 1 },
};

/** 선제 도전 보상 (승리: 은화 6·평판 +2·통찰 4 / 패배: 통찰 1). */
export function arenaChallengeReward(won) {
  const r = won ? ARENA_CHALLENGE_REWARD.win : ARENA_CHALLENGE_REWARD.loss;
  return { ...r };
}

/** 같은 거점에서 다음 선제 도전까지 남은 게임 분 (0이면 가능). */
export function arenaChallengeCooldownLeft(arena, hubId, gameMin) {
  const rec = arena?.challenge?.[hubId];
  if (!rec) return 0;
  const day = arenaDay(gameMin);
  if (rec.day === day && rec.count >= ARENA_CHALLENGE.dailyCap)
    return Math.max(0, (day + 1) * ARENA_DAY_MIN - gameMin); // 오늘 몫 소진 → 내일까지
  return Math.max(0, (rec.lastMin || 0) + ARENA_CHALLENGE.cooldownGameMin - gameMin);
}

/** 선제 도전을 기록한 새 S.arena (원본 불변). */
export function recordArenaChallenge(arena, hubId, gameMin) {
  const base = sanitizeArenaState(arena);
  const day = arenaDay(gameMin);
  const prev = base.challenge[hubId];
  const count = prev && prev.day === day ? prev.count + 1 : 1;
  base.challenge[hubId] = { day, count, lastMin: Math.max(0, gameMin) };
  return base;
}

/**
 * NPC 선제 도전이 가능한가 (순수 판정).
 * 조건: 야외 아님 · 비무 아님 · 플레이어 체력 45% 초과 · 플레이어가 비무대 안 ·
 *       주변에 적대자 없음 · 쿨다운 아님 · 같은 비무대 안에 비적대 무인 NPC·
 *       (심판·소문꾼·마교 서열전 인물은 각자의 메뉴·규칙에 맡긴다)
 * 반환: { ok, reason, zone, npc }
 */
export function arenaChallengeEligible({
  arena = null, hubId = "", gameMin = 0, player = null, npcs = [],
  zones = [], wilderness = false, duelActive = false, extraCalm = true,
}) {
  const no = { ok: false, reason: "", zone: null, npc: null };
  if (wilderness) return { ...no, reason: "wilderness" };
  if (duelActive) return { ...no, reason: "duel" };
  if (!player || player.downed) return { ...no, reason: "downed" };
  const maxHp = Number.isFinite(player.maxHp) && player.maxHp > 0 ? player.maxHp : 100;
  const hp = Number.isFinite(player.hp) ? Math.max(0, player.hp) : 0;
  if (hp / maxHp <= ARENA_CHALLENGE.hpMinPct) return { ...no, reason: "hp" };
  const zone = arenaAt(player.x, player.z, zones);
  if (!zone) return { ...no, reason: "outside" };
  if (!extraCalm) return { ...no, reason: "combat" };
  if (arenaChallengeCooldownLeft(arena, hubId, gameMin) > 0)
    return { ...no, reason: "cooldown", zone };
  for (const m of npcs || []) {
    if (!m || !m.active || m.dead || m.downed) continue;
    if ((m.hostileT || 0) > 0 || m.isTabooPursuit) {
      const d = Math.hypot(m.pos.x - player.x, m.pos.z - player.z);
      if (d <= ARENA_CHALLENGE.calmRadius) return { ...no, reason: "combat", zone };
    }
  }
  let best = null, bestD = Infinity;
  for (const n of npcs || []) {
    if (!n || !n.active || n.dead || n.downed) continue;
    if (n.role !== "martial") continue;                       // 무인·제자·검객만
    if (n.arenaRole) continue;                                 // 심판·소문꾼은 각자 메뉴
    if (n.magyoRung || n.magyoLeader || n.id === "magyo_hq_npc2") continue; // 마교 서열전 인물
    if ((n.hostileT || 0) > 0 || n.isTabooPursuit || n.provokedByPlayer) continue;
    if (!arenaRectContains(zone, n.pos.x, n.pos.z)) continue;  // 같은 비무대 안
    const d = Math.hypot(n.pos.x - player.x, n.pos.z - player.z);
    if (d < ARENA_CHALLENGE.minNpcDist || d > ARENA_CHALLENGE.maxNpcDist) continue;
    if (d < bestD) { bestD = d; best = n; }
  }
  if (!best) return { ...no, reason: "no_challenger", zone };
  return { ok: true, reason: "", zone, npc: best };
}

/** 결정적 굴림 (0 이상 1 미만) — 같은 거점·상대·게임분·틱이면 같은 값. */
export function arenaChallengeRoll(hubId, npcId, gameMin, tick = 0) {
  const text = `${hubId}|${npcId}|${Math.floor(gameMin)}|${tick}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 8) / 0x1000000;
}

/** 도전 인사말 (메뉴 제목용). */
export function arenaChallengeIntro(npcName, zoneName) {
  return `${npcName || "무인"}: “${zoneName || "연무대"}에서 마주친 것도 인연이오. 죽이지 않는 비무 한 판 어떻소?”`;
}
