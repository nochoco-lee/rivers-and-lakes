// road-events.js — 거점 간 야외 길 위 사건 (표행·녹림·행상인·부상자·기연)
// 설계: docs/road-events.md, 코어 미러 src/core/road-events.ts
//
// 핵심 원칙 (사용자 지시 2026-12-27):
// - 사건은 메뉴 선택으로 끝나지 않는다. NPC가 실제로 길 위를 이동·행동한다.
// - 시야에 나타난 NPC는 시야에서 사라지지 않는 이상 계속 표행을 지속한다.
//   메시를 치우는 거리(140m)는 시야(안개/라벨)보다 멀리 잡아, 눈앞에서
//   갑자기 사라지는 일이 없게 한다. 상태 자체는 월드 좌표로 계속 진행된다.
// - 시야 밖에서는 추상으로 진행한다 (위치만 갱신, 메시 없음).
//   거점 안에 들어가 있어도 표행은 길을 계속 간다.
// - 산적이 도망가면 실제로 산채 지점으로 달아나고, 따라가면 산채가 드러난다.
import { GEOGRAPHY, WORLD_ROUTES, hubGeo, hubWorldPos, sectDefs, terrainAtWorld } from "./data.js";
import { patrolRouteCandidates } from "./road-rumors.js";
import { GAME_KM_PER_METER, formatGameMeters, formatLi, haversineKm, kmToLi, travelTimePhrase, worldHubKm } from "./distance.js";
import { M, S, checkTitleChange } from "./state.js";
import { box, cyl, label } from "./scene.js";
import { makeNpc } from "./characters.js";
import { toast } from "./ui.js";
import { addLedger } from "./systems.js";
import { clampStanding } from "./rules.js";
import { locationById } from "./map.js";
import { applyNpcDecision, currentPlayerPower, decideGroupBehavior, ensurePersonality, npcPower, personalityFor, powerOf } from "./behavior.js";
import { reactWitnessesToDown } from "./witness-reaction.js";
import { applyMartialGain, grantFortuneManual, learnFromFortuneMaster, martialState } from "./martial.js";
import { insideRoadsideInn, nearestRoadsideInn } from "./roadside-inn.js";
import { ROAD_AMBUSH_INN_CLEARANCE, ambushLateralFromRoll, bushAmbushAllowed, hubEdgeDistanceAt, imperialRoadGeometry, imperialRoadPointAt, imperialRoadTAtArc, isOnImperialRoad, nearestImperialRoad, roadsideAmbushPoint } from "./imperial-road.js";
import { GUANDO_CARRIAGE_SPEED, blockedCarriageSpeed, boardingCheck, carriageBlockGeometry, guandoFare, guandoSpawnAllowed, nextBlockState } from "./guando-carriage.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { recoverGraceActive } from "./down-recovery.js";
import { BANDIT_MAX_MEMBERS, HIDEOUT_ALERT_RESET, HIDEOUT_REINFORCE_COOLDOWN_MIN, banditCountFromRoll, banditFleeDecision, banditTemperament, hideoutAlertDecision } from "./bandit-behavior.js";
import { groundHeight } from "./physics.js";
import { wildTerrainHeight } from "./wild-terrain.js";

export const ROAD_EVENT_SIGHT = 115;   // 이 거리 안에 들어오면 NPC 메시를 세운다
export const ROAD_EVENT_DROP = 145;    // 이 거리 밖으로 나가야 메시를 치운다 (시야 밖)
const MAX_ACTIVE = 4;

// ---------- 표행 동승·역참 마차 / NPC끼리 사건·세력 동향 ----------
// spec-review 11번(NPC끼리 사건)과 이동 수단 후속(표행 동승·역참 마차).
// 플레이어가 없어도 표행과 녹림은 길에서 맞붙고, 결과는 소식이 돼
// 거점까지 거리만큼 늦게 닿는다. 세력 동향은 그 누적이다.

export const RIDE_SPEED = {
  caravan: 8,    // 승객이 타면 표행이 속보로 간다 (도보보다 빠름)
  carriage: 16,  // 역참 마차: 기마급, 대신 운임과 길 위 사건 위험
};
/** 운임: 거리 비례 + 기본료. 표행은 호위 중이면 무료, 마차는 정파 동향이 좋으면 할인. */
export function rideFare(kind, distanceMeters, opts = {}) {
  if (kind === "caravan" && opts.escorting) return 0;
  const d = Math.max(0, distanceMeters);
  const base = kind === "carriage" ? 18 + d * (0.055 / 2.8) : 8 + d * (0.03 / 2.8); // 1008m/도 환산
  const trendDiscount = kind === "carriage"
    ? Math.max(0, Math.min(0.25, (opts.jeongpaTrend || 0) / 200)) : 0;
  const creditDiscount = Math.max(0, Math.min(0.2, ((opts.credit || 0) - 30) / 350));
  return Math.max(5, Math.round(base * (1 - trendDiscount - creditDiscount)));
}
export function rideGameMinutes(kind, distanceMeters) {
  // 여정 게임 시간은 거리·수단 속도 비례 (걷기 2.5/2.8분/m 기준 환산)
  return Math.round(Math.max(0, distanceMeters) * (kind === "carriage" ? 0.55 / 2.8 : 1.1 / 2.8));
}

/** 표행/마차와 녹림의 NPC끼리 대결 판정. 전력비와 운으로 갈리고 양쪽에 피해가 남는다. */
export function resolveNpcClash(input) {
  const rand = input.rand ?? Math.random;
  const escort = Math.max(1, input.escortPower + (input.playerHelpPower || 0));
  const bandit = Math.max(1, input.banditPower);
  const ratio = escort / bandit;
  const roll = rand();
  if (ratio >= 1.25 || (ratio >= 0.9 && roll < 0.45)) {
    return { outcome: "caravan_repels",
      escortDown: roll < 0.3 ? 1 : 0, banditDown: 1 + (roll < 0.5 ? 1 : 0),
      lootGold: 0, trendDelta: { jeongpa: 4, sapa: -3 },
      headline: "표사들이 녹림을 물리치고 길을 열었다" };
  }
  if (ratio <= 0.72 || (ratio < 0.95 && roll > 0.72)) {
    return { outcome: "bandits_loot",
      escortDown: 1 + (roll > 0.85 ? 1 : 0), banditDown: roll < 0.25 ? 1 : 0,
      lootGold: 60 + Math.round(rand() * 70),
      trendDelta: { jeongpa: -3, sapa: 5 },
      headline: "녹림이 표행을 털어 산채로 달아났다" };
  }
  return { outcome: "standoff", escortDown: 0, banditDown: 0, lootGold: 0,
    trendDelta: { jeongpa: 1, sapa: 1 },
    headline: "표행과 녹림이 길목에서 대치하다 물러났다" };
}

/** 소식이 거점까지 닿는 시간: 개방/하오문 망을 타도 거리만큼 늦는다. */
export function newsArrivalGameMin(createdGameMin, distanceMeters, severity = 1) {
  const speed = severity >= 3 ? 14 : severity === 2 ? 10 : 7; // m/게임분
  return Math.round(createdGameMin + Math.max(20, distanceMeters / speed));
}
export function createWorldNews(id, text, createdGameMin, distanceMeters, hubId, severity = 1) {
  return { id, text, severity: Math.max(1, Math.min(3, Math.round(severity))),
    createdGameMin, arriveGameMin: newsArrivalGameMin(createdGameMin, distanceMeters, severity),
    hubId, read: false };
}
export function sanitizeWorldNews(raw, gameMin = 0) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const n of raw) {
    if (!n || typeof n !== "object") continue;
    const o = n;
    if (typeof o.id !== "string" || typeof o.text !== "string") continue;
    const created = typeof o.createdGameMin === "number" ? o.createdGameMin : gameMin;
    const arrive = typeof o.arriveGameMin === "number" ? o.arriveGameMin : created;
    if (gameMin - arrive > 7 * 1440) continue; // 일주일 지난 소식은 버린다
    out.push({ id: o.id, text: o.text.slice(0, 160),
      severity: Math.max(1, Math.min(3, Math.round(
        typeof o.severity === "number" ? o.severity : 1))),
      createdGameMin: created, arriveGameMin: arrive,
      hubId: typeof o.hubId === "string" ? o.hubId : null,
      read: o.read === true });
  }
  return out.slice(-24);
}
export const emptyFactionTrends = () =>
  ({ jeongpa: 0, sapa: 0, magyo: 0 });
export function applyTrendDelta(trends, delta) {
  const out = { ...trends };
  for (const k of ["jeongpa", "sapa", "magyo"])
    if (typeof delta[k] === "number")
      out[k] = Math.max(-100, Math.min(100, Math.round((out[k] + delta[k]) * 10) / 10));
  return out;
}
/** 동향은 하루에 조금씩 0으로 식는다 (세계는 한 사건으로 영원히 기울지 않는다). */
export function decayFactionTrends(trends, days) {
  const f = Math.pow(0.92, Math.max(0, days));
  return { jeongpa: Math.round(trends.jeongpa * f * 10) / 10,
    sapa: Math.round(trends.sapa * f * 10) / 10,
    magyo: Math.round(trends.magyo * f * 10) / 10 };
}
export function sanitizeFactionTrends(raw) {
  const out = emptyFactionTrends();
  if (!raw || typeof raw !== "object") return out;
  const o = raw;
  for (const k of ["jeongpa", "sapa", "magyo"])
    if (typeof o[k] === "number" && Number.isFinite(o[k]))
      out[k] = Math.max(-100, Math.min(100, o[k]));
  return out;
}
export function factionTrendLine(trends) {
  const label = (v) => v >= 25 ? "세짐" : v >= 8 ? "조금 세짐"
    : v <= -25 ? "약해짐" : v <= -8 ? "조금 약해짐" : "보통";
  return `세력 동향 — 정파 ${label(trends.jeongpa)} · 사파 ${label(trends.sapa)} · 마교 ${label(trends.magyo)}`;
}


const hubName = (id) => (locationById(id) || {}).name || id;
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// ---------- 생성 ----------
// 문파 순찰대 구성: 본거지에서 이웃 거점으로 가는 길을 돈다.
// 마교 순찰은 접경 노선만 (road-rumors.js patrolRouteCandidates 규칙).
export const PATROL_SECTS = [
  { id: "shaolin", patrolLabel: "소림 무승들", memberName: "소림 무승", color: 0xb8a888 },
  { id: "wudang", patrolLabel: "무당 도사들", memberName: "무당 도사", color: 0x8aa8b8 },
  { id: "huashan", patrolLabel: "화산 제자들", memberName: "화산 제자", color: 0xa8b8d8 },
  { id: "emei", patrolLabel: "아미 제자들", memberName: "아미 제자", color: 0xd8b8c8 },
  { id: "kunlun", patrolLabel: "곤륜 제자들", memberName: "곤륜 제자", color: 0xb8c8d8 },
  { id: "kongtong", patrolLabel: "공동 제자들", memberName: "공동 제자", color: 0x98a888 },
  { id: "qingcheng", patrolLabel: "청성 제자들", memberName: "청성 제자", color: 0x88b898 },
  { id: "diancang", patrolLabel: "점창 제자들", memberName: "점창 제자", color: 0xa898b8 },
  { id: "gaebang", patrolLabel: "개방 거지들", memberName: "개방 거지", color: 0x9a8a6a },
  { id: "magyo", patrolLabel: "마교 교도들", memberName: "마교 교도", color: 0x6a3a4a },
];

function membersFor(kind, opts = {}) {
  switch (kind) {
    case "patrol": {
      const sect = PATROL_SECTS.find((s) => s.id === opts.sectId) ||
        PATROL_SECTS[0];
      return [
        { role: "martial", name: `${sect.memberName} 대장`, job: "patrol", off: [0, 2.6], color: sect.color },
        { role: "martial", name: sect.memberName, job: "patrol", off: [-1.7, -0.4], color: sect.color },
        { role: "martial", name: sect.memberName, job: "patrol", off: [1.7, -0.4], color: sect.color },
      ];
    }
    case "caravan": return [
      { role: "escort", name: "표두", job: "escort", off: [0, 3.2], color: 0x4a5a7a },
      { role: "escort", name: "표사", job: "escort", off: [-1.8, -0.5], color: 0x5a6a8a },
      { role: "escort", name: "표사", job: "escort", off: [1.8, -0.5], color: 0x5a6a8a },
      { role: "commoner", name: "상단 행수", job: "merchant", off: [0, -3.4], color: 0x8a6a3a },
      { role: "commoner", name: "짐꾼", job: "porter", off: [-1.4, -5.2], color: 0x7a7a6a },
    ];
    case "carriage": return [
      { role: "commoner", name: opts.guando ? "관도 마차 마부" : "역참 마부", job: "porter", off: [0, 2.6], color: 0x6a5a3a },
      { role: "escort", name: "마차 호위", job: "escort", off: [1.8, -0.5], color: 0x4a5a7a },
      { role: "escort", name: "마차 호위", job: "escort", off: [-1.8, -0.5], color: 0x54627e },
    ];
    case "merchant": return [
      { role: "commoner", name: "행상인", job: "merchant", off: [0, 1.6], color: 0x9a7a4a },
      { role: "commoner", name: "짐꾼", job: "porter", off: [0.8, -1.8], color: 0x7a7a6a },
    ];
    case "bandits": {
      // 등장 수는 2~6명 랜덤 (bandit-behavior.js). 길목을 막는 대열로 세운다.
      const count = opts.banditCount ?? banditCountFromRoll(opts.rand ?? Math.random());
      const colors = [0x3a3a3a, 0x44403a, 0x3d3833, 0x40382e, 0x383a34, 0x463c30];
      return Array.from({ length: count }, (_, i) => {
        const row = Math.floor(i / 3), col = (i % 3) - 1;
        return { role: "bandit", name: "녹림 산적", job: "bandit",
          off: [col * 2.6 + (row ? 1.3 : 0), -row * 2.2], color: colors[i % colors.length] };
      });
    }
    case "injured": return [
      { role: "commoner", name: "부상당한 행인", job: "traveler", off: [0, 0], color: 0x9a7a4a },
    ];
    case "fortune_master": return [
      { role: "martial", name: "은거 고수", job: "master", off: [0, 0], color: 0xd8d8e0 },
    ];
    default: return []; // fortune_cave / fortune_herb 는 지점 오브젝트
  }
}

export function createRoadEvent(kind, opts = {}) {
  const ev = {
    id: `road_${++S.roadEventSeq}`,
    kind,
    state: kind === "bandits" ? "demand" : kind.startsWith("fortune") || kind === "injured" ? "waiting" : "traveling",
    worldX: opts.worldX ?? 0, worldZ: opts.worldZ ?? 0,
    heading: opts.heading ?? 0,
    destHubId: opts.destHubId || null,
    originHubId: opts.originHubId || null,
    destX: opts.destX ?? null, destZ: opts.destZ ?? null,
    hideoutX: opts.hideoutX ?? null, hideoutZ: opts.hideoutZ ?? null,
    speed: kind === "caravan" ? 3.2 : kind === "merchant" ? 4.0 : kind === "patrol" ? 4.2 : kind === "carriage" ? RIDE_SPEED.carriage : 0, // 코어 ROAD_EVENT_SPEED 미러
    sectId: opts.sectId || null, sectName: opts.sectName || null,
    faction: opts.faction || null, patrolLabel: opts.patrolLabel || null,
    members: membersFor(kind, opts).map((m) => ({ ...m, down: false, hp: null })),
    createdGameMin: S.gameMin,
    expiresGameMin: S.gameMin + (kind.startsWith("fortune") ? 60 * 30 : 60 * 20),
    revealed: false, resolved: false, announced: false,
    escorting: false, legs: 0, pauseT: 0, passenger: false, clashAtGameMin: null, clashOutcome: null,
    // 관도 마차(guando): 곡선 관도를 따라 거점↔거점을 오가는 배경 교통.
    // routeArc는 정규 노선(정렬된 from→to) 기준 누적 호길이, routeDir는 진행 방향.
    guando: !!opts.guando, routeArc: opts.routeArc ?? null, routeDir: opts.routeDir ?? 1,
    blockStage: 0, blockSec: 0, blockGraceT: 0,
    blockAnchorX: null, blockAnchorZ: null,
    _npcs: null, _group: null,
  };
  if (kind === "bandits") {
    // 무리 성향은 우두머리 성격에서 도출해 고정한다 (도주 문턱).
    ev.temperament = banditTemperament(
      personalityFor(`${ev.id}_0`, "bandit", {}, "sapa"));
    ev.provoked = false; ev.lastShock = 0;
    ev.hideoutAlerted = false; ev.reinforceReadyAt = 0;
  }
  S.roadEvents.push(ev);
  return ev;
}

/** 플레이어 앞쪽 길 위 지점: 가장 가까운 거점 간 길에 투영해 앞뒤로 배치 */
function roadPointAhead(aheadMeters) {
  const w = S.wilderness;
  if (!w) return null;
  let best = null;
  for (const r of WORLD_ROUTES) {
    const a = hubWorldPos(r.from), b = hubWorldPos(r.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0, Math.min(1, ((w.worldX - a.x) * dx + (w.worldZ - a.z) * dz) / (len * len)));
    const px = a.x + dx * t, pz = a.z + dz * t;
    const d = dist2(w.worldX, w.worldZ, px, pz);
    if (!best || d < best.d) best = { r, a, b, t, px, pz, d, len, ux: dx / len, uz: dz / len };
  }
  if (!best) return null;
  // 플레이어가 향한 쪽(또는 목적지 쪽)으로 aheadMeters 만큼 앞선 지점
  const towardB = best.t < 0.92;
  const sign = towardB ? 1 : -1;
  const x = best.px + best.ux * aheadMeters * sign;
  const z = best.pz + best.uz * aheadMeters * sign;
  return {
    worldX: x, worldZ: z,
    originHubId: towardB ? best.r.from : best.r.to,
    destHubId: towardB ? best.r.to : best.r.from,
    heading: Math.atan2(best.ux * sign, best.uz * sign),
  };
}

const KIND_WEIGHTS = [
  ["caravan", 34], ["merchant", 20], ["bandits", 24],
  ["injured", 12], ["fortune_cave", 4], ["fortune_master", 3], ["fortune_herb", 3],
];
export function rollRoadEventKind(rand = Math.random()) {
  const total = KIND_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = rand * total;
  for (const [kind, w] of KIND_WEIGHTS) { x -= w; if (x <= 0) return kind; }
  return "caravan";
}

/** 야외 이동 중 가끔 사건을 만든다 (wilderness updateWilderness에서 호출) */
export function maybeSpawnRoadEvent() {
  const w = S.wilderness;
  if (!w) return null;
  if (insideRoadsideInn()) return null; // 객잔 안전 반경에서는 새 사건이 생기지 않는다
  // 배경 교통(표행·순찰·관도 마차)은 플레이어 길 위 사건 상한과 따로 센다
  if (S.roadEvents.filter((e) => !e.resolved && !e.ambient).length >= MAX_ACTIVE) return null;
  const kind = rollRoadEventKind();
  const ahead = 58 + Math.random() * 30; // 시야 끝자락에서 나타나 다가오게
  const pt = roadPointAhead(ahead);
  if (!pt) return null;
  const ev = createRoadEvent(kind, pt);
  if (kind === "bandits") {
    // 산채는 길에서 벗어난 산기슭 어딘가. 도망가면 그쪽으로 달아난다.
    const side = Math.random() < 0.5 ? -1 : 1;
    const px = -Math.cos(pt.heading) * side, pz = Math.sin(pt.heading) * side;
    ev.hideoutX = pt.worldX + px * (140 + Math.random() * 110);
    ev.hideoutZ = pt.worldZ + pz * (140 + Math.random() * 110);
    ev.speed = 0;
  }
  if (kind.startsWith("fortune")) {
    // 기연은 길에서 조금 벗어난 곳에 (탐색 보상)
    const side = Math.random() < 0.5 ? -1 : 1;
    ev.worldX += -Math.cos(pt.heading) * side * (16 + Math.random() * 22);
    ev.worldZ += Math.sin(pt.heading) * side * (16 + Math.random() * 22);
    ev.destHubId = null;
  }
  return ev;
}

/** 세계가 살아 있게: 표행 1~2개는 플레이어와 무관하게 길을 오간다 */
export function ensureAmbientCaravans() {
  const caravans = S.roadEvents.filter((e) => e.kind === "caravan" && !e.resolved);
  if (caravans.length >= 2) return;
  const routes = WORLD_ROUTES.filter((r) => r.hours >= 12);
  const r = routes[Math.floor(Math.random() * routes.length)];
  const a = hubWorldPos(r.from), b = hubWorldPos(r.to);
  if (!a || !b) return;
  const t = 0.15 + Math.random() * 0.7;
  const ev = createRoadEvent("caravan", {
    worldX: a.x + (b.x - a.x) * t, worldZ: a.z + (b.z - a.z) * t,
    originHubId: r.from, destHubId: r.to,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
  });
  ev.ambient = true; // 세계 배경 교통 — 플레이어 길 위 사건 상한(MAX_ACTIVE)과 따로 센다
}

/**
 * 문파 순찰대 2개조가 본거지-이웃 거점 길을 오간다 (소문·조우의 실제 근거).
 * 마교 순찰은 접경 노선(본산-혈운관-황사진)만 돈다. 플레이어가 야외에
 * 있으면 근처 노선을 우선해 객잔 소문이 실제로 닿게 한다.
 */
export function ensureAmbientPatrols() {
  const patrols = S.roadEvents.filter((e) => e.kind === "patrol" && !e.resolved);
  if (patrols.length >= 2) return;
  const sects = PATROL_SECTS.map((p) => {
    const def = sectDefs().find((s) => s.id === p.id);
    return def ? { ...def, patrolLabel: p.patrolLabel } : null;
  }).filter(Boolean);
  let candidates = patrolRouteCandidates(sects, WORLD_ROUTES);
  if (!candidates.length) return;
  const pw = playerWorld();
  if (pw) {
    const near = candidates.filter((c) => {
      const a = hubWorldPos(c.fromHubId), b = hubWorldPos(c.toHubId);
      if (!a || !b) return false;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      return dist2(mx, mz, pw.x, pw.z) < 1600;
    });
    if (near.length) candidates = near;
  }
  const c = candidates[Math.floor(Math.random() * candidates.length)];
  const a = hubWorldPos(c.fromHubId), b = hubWorldPos(c.toHubId);
  if (!a || !b) return;
  // 플레이어 근처 노선이면 플레이어 투영 지점 부근에서 시작해 소문이 닿는다.
  let t = 0.2 + Math.random() * 0.6;
  if (pw) {
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    const proj = ((pw.x - a.x) * dx + (pw.z - a.z) * dz) / len2;
    if (proj > -0.2 && proj < 1.2)
      t = Math.max(0.08, Math.min(0.92, proj + (Math.random() - 0.5) * 0.35));
  }
  const ev = createRoadEvent("patrol", {
    worldX: a.x + (b.x - a.x) * t, worldZ: a.z + (b.z - a.z) * t,
    originHubId: c.fromHubId, destHubId: c.toHubId,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
    sectId: c.sect.id, sectName: c.sect.name, faction: c.sect.faction,
    patrolLabel: c.sect.patrolLabel,
  });
  ev.ambient = true; // 세계 배경 순찰 — 플레이어 길 위 사건 상한과 따로 센다
}

/**
 * 관도 마차 (2027-01-01 사용자 지시): 거점에서 거점으로 주기적으로 마차가
 * 굽은 관도 곡선을 따라 다닌다. 역참에서 부르는 일회성 마차와 달리
 * 플레이어와 무관하게 상한(GUANDO_CARRIAGE_MAX) 안에서 유지되고, 도착하면
 * 짐을 부리고 반대 방향으로 돌아간다. 줄면 주기 간격을 두고 다시 채운다.
 * 중간에서 마부에게 말을 걸어 남은 거리 요금으로 탈 수 있고, 관도 위에
 * 서서 길을 막으면 경고 끝에 마부·호위가 공격한다 (advanceGuandoCarriage).
 */
let lastGuandoSpawnGameMin = null;
export function ensureAmbientGuandoCarriages() {
  const active = S.roadEvents.filter((e) => e.guando && !e.resolved);
  if (!guandoSpawnAllowed({ activeGuando: active.length,
      lastSpawnGameMin: lastGuandoSpawnGameMin, nowGameMin: S.gameMin }))
    return;
  // 이미 같은 노선을 같은 방향으로 달리는 마차와 겹치지 않게 고른다.
  const taken = new Set(active.map((e) =>
    `${[e.originHubId, e.destHubId].sort().join("|")}:${e.routeDir}`));
  let routes = WORLD_ROUTES.filter((r) => r.hours >= 8);
  const pw = playerWorld();
  if (pw) {
    const near = routes.filter((r) => {
      const a = hubWorldPos(r.from), b = hubWorldPos(r.to);
      if (!a || !b) return false;
      return dist2((a.x + b.x) / 2, (a.z + b.z) / 2, pw.x, pw.z) < 1600;
    });
    if (near.length) routes = near;
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    const r = routes[Math.floor(Math.random() * routes.length)];
    const g = imperialRoadGeometry(r.from, r.to);
    if (!g || g.totalArc < 240) continue;
    const dir = Math.random() < 0.5 ? 1 : -1;
    if (taken.has(`${g.key}:${dir}`)) continue;
    // 시작 위치: 노선 중간 어딘가. 플레이어 근처 노선이면 시야 밖(160m+)에서
    // 시작해 곧 마주치게 하고, 눈앞에서 갑자기 나타나지 않게 한다.
    let arc = g.totalArc * (0.15 + Math.random() * 0.7);
    if (pw) {
      const nearRoad = nearestImperialRoad(pw.x, pw.z, 60);
      if (nearRoad && nearRoad.routeKey === g.key) {
        const playerArc = imperialRoadPointAt(g, nearRoad.t).arcLen;
        const offset = (170 + Math.random() * 160) * (Math.random() < 0.5 ? 1 : -1);
        arc = Math.max(60, Math.min(g.totalArc - 60, playerArc + offset));
      }
    }
    const pt = imperialRoadPointAt(g, imperialRoadTAtArc(g, arc));
    if (pw && dist2(pt.x, pt.z, pw.x, pw.z) < 160) continue;
    const originHubId = dir > 0 ? g.from : g.to;
    const destHubId = dir > 0 ? g.to : g.from;
    const ev = createRoadEvent("carriage", {
      worldX: pt.x, worldZ: pt.z, originHubId, destHubId,
      heading: Math.atan2(dir * pt.tx, dir * pt.tz),
      guando: true, routeArc: arc, routeDir: dir,
    });
    ev.ambient = true; // 배경 교통 — 길 위 사건 상한과 따로 센다
    ev.speed = GUANDO_CARRIAGE_SPEED;
    lastGuandoSpawnGameMin = S.gameMin;
    return;
  }
  // 마땅한 노선을 못 찾으면 다음 주기에 다시 본다 (매 틱 재시도 방지)
  lastGuandoSpawnGameMin = S.gameMin;
}

// ---------- 관도 옆 수풀 산적 매복 (2027-01-01 사용자 지시) ----------
// 관도를 따라가다 보면 길 옆 12~22m 수풀·바위 그늘에서 녹림이 튀어나와 달려든다.
// 거점·객잔 안전 구역, 회복 유예, 활성 사건 상한을 지키고 명확한 쿨다운을 둔다.
export const BUSH_AMBUSH_INTERVAL_M = 160; // 이만큼 걸을 때마다 한 번씩 조건을 본다
export const BUSH_AMBUSH_TRIGGER_DIST = 32; // 이 거리 안에 들면 수풀에서 튀어나온다
export function trySpawnBushAmbush() {
  const w = S.wilderness;
  if (!w) return null;
  const pw = { x: w.worldX, z: w.worldZ };
  const road = nearestImperialRoad(pw.x, pw.z, 14);
  const onRoad = isOnImperialRoad(road, 6);
  const inn = nearestRoadsideInn(ROAD_AMBUSH_INN_CLEARANCE);
  // MAX_ACTIVE 는 플레이어 길 위 사건 기준(배경 표행·순찰은 제외 — 그래야 매복이 영영 안 막힌다)
  const active = S.roadEvents.filter((e) => !e.resolved && !e.ambient).length;
  const allowed = bushAmbushAllowed({
    blocked: !!S.duel || !!S.ride ||
      !!(S.boatVoyage && S.boatVoyage.state !== "anchored") ||
      recoverGraceActive(S.player),
    recoverGrace: false,
    onRoad,
    hubEdgeDist: hubEdgeDistanceAt(pw.x, pw.z),
    innDist: inn ? inn.dist : Infinity,
    activeCount: active, maxActive: MAX_ACTIVE,
    lastGameMin: S.roadAmbush ? S.roadAmbush.lastGameMin : null,
    nowGameMin: S.gameMin,
  });
  if (!allowed) return null;
  const side = Math.random() < 0.5 ? -1 : 1;
  const lateral = ambushLateralFromRoll(Math.random());
  const pt = roadsideAmbushPoint(road, side, lateral);
  const heading = Math.atan2(pw.x - pt.x, pw.z - pt.z); // 수풀에서 길·플레이어 쪽을 본다
  const ev = createRoadEvent("bandits", {
    worldX: pt.x, worldZ: pt.z, originHubId: road.from, destHubId: road.to, heading,
  });
  ev.bushAmbush = true;
  ev.lateralOffset = lateral;
  ev.ambushSide = side;
  ev.sprung = false;
  ev.toll = 18;
  ev.announced = true; // 기본 "길목 산적" 토스트 대신 수풀에서 튀어나오는 순간 전용 토스트
  // 도망가면 수풀 뒤 야산으로 사라진다
  ev.hideoutX = pt.x + (pt.x - road.centerX) * 4;
  ev.hideoutZ = pt.z + (pt.z - road.centerZ) * 4;
  S.roadAmbush = { lastGameMin: S.gameMin, routeKey: road.routeKey };
  return ev;
}

// 길 위 사건 메시·NPC 의 지면 높이. 예전 groundHeight(x, z, 99) 는 발끝 높이 제한이 없어
// 가장 높은 플랫폼을 골랐다 — 객잔 지붕 플랫폼 위로 사건 NPC 가 올라가는 사고 (2027-01-01).
// 지형 높이 + 걸음 단차(0.55m) 안의 플랫폼(문턱·다리·마루)만 밟게 한다.
function roadSurfaceY(x, z) {
  const w = S.wilderness;
  const base = w && Number.isFinite(w.worldX0) && Number.isFinite(w.worldZ0)
    ? wildTerrainHeight(x + w.worldX0, z + w.worldZ0) : 0;
  return groundHeight(x, z, base + 0.55);
}

// ---------- 메시 동기화 ----------
function localOf(ev) {
  const w = S.wilderness;
  return { x: ev.worldX - w.worldX0, z: ev.worldZ - w.worldZ0 };
}
function memberLocal(ev, m) {
  const c = localOf(ev);
  const sin = Math.sin(ev.heading), cos = Math.cos(ev.heading);
  // off = [좌우, 전후] (전후 +가 진행 방향)
  return { x: c.x + m.off[0] * cos + m.off[1] * sin, z: c.z - m.off[0] * sin + m.off[1] * cos };
}

function buildCart(ev) {
  const g = new THREE.Group();
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(1.7, 0.75, 2.6, 0x8a6a44, 0, 0.85, 0, g, "wood");
  box(1.5, 0.55, 2.2, 0xc2a878, 0, 1.45, 0, g, "cloth"); // 짐 보따리
  box(0.08, 1.5, 0.08, 0x6a4a2a, 0, 2.1, 1.1, g);          // 표기 깃대
  box(0.75, 0.5, 0.05, 0xa03a2a, 0.4, 2.6, 1.1, g);       // 표국 깃발
  for (const [x, z] of [[-0.95, 0.85], [0.95, 0.85], [-0.95, -0.85], [0.95, -0.85]]) {
    const wheel = cyl(0.42, 0.42, 0.12, 0x5a4632, x, 0.42, z, g, 12, "wood");
    wheel.rotation.z = Math.PI / 2;
  }
  M.chunkGroup = saved;
  const lb = label(ev.kind === "caravan" ? "표행" : ev.kind === "carriage" ? (ev.guando ? "관도 마차" : "역참 마차") : "행상 수레", "#ffe9b8");
  lb.position.y = 3.4; lb.scale.set(1.9, 0.48, 1); g.add(lb);
  tagOccluder(g, "never"); // 수레·짐·깃발·이름표는 불투명
  M.chunkGroup.add(g);
  return g;
}

function buildFortuneSite(ev) {
  const g = new THREE.Group();
  const saved = M.chunkGroup; M.chunkGroup = g;
  if (ev.kind === "fortune_cave") {
    // 바위 동굴 입구
    const rock = new THREE.Mesh(new THREE.ConeGeometry(3.4, 5.2, 8),
      new THREE.MeshLambertMaterial({ color: 0x7a7a82 }));
    rock.position.y = 2.2; rock.castShadow = true; g.add(rock);
    box(1.5, 2.1, 0.4, 0x14100c, 0, 1.05, 2.35, g); // 어두운 입구
    const lb = label("동굴", "#cfd8ff"); lb.position.y = 4.6; lb.scale.set(1.7, 0.42, 1); g.add(lb);
    tagOccluder(g, "shell");
  } else { // fortune_herb
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      cyl(0.05, 0.09, 0.9, 0x3e8a4e, Math.cos(a) * 0.7, 0.45, Math.sin(a) * 0.7, g, 6);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0xe8f4ff }));
      bud.position.set(Math.cos(a) * 0.7, 1.0, Math.sin(a) * 0.7); g.add(bud);
    }
    const lb = label("영약초", "#b8ffb8"); lb.position.y = 2.1; lb.scale.set(1.9, 0.48, 1); g.add(lb);
    tagOccluder(g, "never");
  }
  M.chunkGroup = saved;
  const c = localOf(ev);
  g.position.set(c.x, roadSurfaceY(c.x, c.z), c.z);
  M.chunkGroup.add(g);
  return g;
}

function buildHideout(ev) {
  // 산채: 목책·망루·천막·장물 상자. 드러나기 전에는 만들지 않는다.
  const g = new THREE.Group();
  const saved = M.chunkGroup; M.chunkGroup = g;
  for (let i = 0; i < 14; i++) { // 목책 울타리 (입구 한쪽 비움)
    const a = (i / 14) * Math.PI * 2;
    if (Math.abs(a - Math.PI * 0.5) < 0.3) continue;
    cyl(0.09, 0.11, 2.6, 0x6a5138, Math.cos(a) * 9, 1.3, Math.sin(a) * 9, g, 7, "wood");
  }
  box(2.2, 0.18, 2.2, 0x8a6a44, -5, 3.4, -5, g, "wood"); // 망루 지붕
  for (const [x, z] of [[-5.9, -5.9], [-4.1, -5.9], [-5.9, -4.1], [-4.1, -4.1]])
    cyl(0.09, 0.11, 3.4, 0x6a5138, x, 1.7, z, g, 7, "wood");
  box(3.6, 1.9, 3.0, 0x9a8a6a, 3.5, 0.95, -3.5, g, "cloth"); // 천막
  box(3.0, 1.6, 2.6, 0x8a7a5e, -3.5, 0.8, 3.5, g, "cloth");
  const crate = box(1.1, 0.8, 0.9, 0x7a5230, 0, 0.4, 0, g, "wood"); // 장물 상자
  const sack = box(0.9, 0.6, 0.8, 0xc2a878, 1.3, 0.3, 0.6, g, "cloth");
  const lb = label("녹림 산채", "#ffb8a8"); lb.position.y = 5.2; lb.scale.set(2.6, 0.65, 1); g.add(lb);
  g.userData.occluderGroup = true;
  tagOccluder(g, "shell"); // 목책·망루·천막만
  tagOccluderMesh(crate, "never");
  tagOccluderMesh(sack, "never");
  M.chunkGroup = saved;
  const w = S.wilderness;
  const hx = ev.hideoutX - w.worldX0, hz = ev.hideoutZ - w.worldZ0;
  g.position.set(hx, roadSurfaceY(hx, hz), hz);
  M.chunkGroup.add(g);
  return g;
}

function spawnMeshes(ev) {
  if (ev._npcs || !S.wilderness || !M.chunkGroup) return;
  ev._npcs = [];
  ev.members.forEach((m, i) => {
    if (m.down) return;
    const at = memberLocal(ev, m);
    const npc = makeNpc(`${ev.id}_${i}`, m.name, at.x, at.z, m.color,
      lineFor(ev, m), m.role === "escort" ? "martial" : m.role, 1);
    // makeNpc 의 y===0 자동 지면(99)이 지붕을 고를 수 있어 지형 높이로 바로 맞춘다
    npc.pos.y = npc.home.y = roadSurfaceY(at.x, at.z);
    npc.mesh.group.position.y = npc.pos.y;
    npc.job = m.job;
    npc.roadEventId = ev.id;
    npc.roadMemberIdx = i;
    npc.wanderRadius = 0;
    npc.route = null;
    if (m.hp != null) { npc.hp = m.hp; }
    if (m.role === "bandit") { npc.maxHp = 60; npc.hp = m.hp ?? 60; npc.aggressor = true; }
    if (m.job === "master") { npc.maxHp = 220; npc.hp = m.hp ?? 220; }
    if (ev.kind === "injured") { npc.mesh.group.rotation.z = Math.PI / 2; npc.mesh.group.position.y = npc.pos.y + 0.3; }
    ev._npcs.push(npc);
  });
  if (["caravan","merchant","carriage"].includes(ev.kind)) ev._group = buildCart(ev);
  if (ev.kind === "fortune_cave" || ev.kind === "fortune_herb") ev._group = buildFortuneSite(ev);
  if (ev.kind === "bandits" && ev.revealed && !ev._hideoutGroup) ev._hideoutGroup = buildHideout(ev);
  if (!ev.announced) {
    ev.announced = true;
    const msg = {
      patrol: `⚔ 길 앞에 ${ev.patrolLabel || "문파 사람들"}이 순찰 중이다. ${hubName(ev.destHubId)} 쪽으로 간다.`,
      caravan: `🐎 길 앞에 ${hubName(ev.destHubId)}로 가는 표행이 보인다. 표두에게 말을 걸 수 있다.`,
      merchant: "🧺 행상인이 수레를 끌고 길을 간다.",
      bandits: "⚔ 길목을 막은 녹림 산적들이 보인다!",
      injured: "🩹 길가에 부상당한 행인이 쓰러져 있다.",
      fortune_cave: "🕳 길에서 벗어난 바위 아래 동굴 입구가 보인다… 기연일까?",
      fortune_master: "🧘 길가 바위에 은거 고수가 앉아 있다. 범상치 않은 기운이다.",
      fortune_herb: "🌿 은은한 향과 함께 영약초 군락이 보인다!",
    }[ev.kind];
    if (ev.kind === "carriage" && ev.guando)
      toast(`🛒 관도를 달리는 마차가 보인다. ${hubName(ev.destHubId)}행 — 마부에게 말을 걸면 요금을 내고 탈 수 있다.`, 4200);
    else if (msg) toast(msg, 4200);
  }
}

function detachMeshes(ev) {
  if (ev._npcs) {
    for (const npc of ev._npcs) {
      const m = ev.members[npc.roadMemberIdx];
      if (m) { m.hp = npc.hp; if (npc.downed || npc.dead) m.down = true; }
      npc.mesh.group.visible = false;
      const idx = S.npcs.indexOf(npc);
      if (idx >= 0) S.npcs.splice(idx, 1);
    }
    ev._npcs = null;
  }
  if (ev._group) { ev._group.visible = false; ev._group = null; }
  if (ev._hideoutGroup) { ev._hideoutGroup.visible = false; ev._hideoutGroup = null; }
}

/** 거점 진입 등 씬 전환 시 전부 분리 (상태는 유지, 추상 진행) */
export function detachAllRoadEventMeshes() {
  for (const ev of S.roadEvents) detachMeshes(ev);
}

function lineFor(ev, m) {
  if (ev.kind === "patrol")
    return `${ev.sectName || "문파"} 순찰 중이오. ${hubName(ev.destHubId)} 쪽으로 가는 길이오.`;
  if (ev.kind === "carriage") return m.job === "escort"
    ? `${hubName(ev.destHubId)}행 마차를 호위 중이오.`
    : ev.guando
      ? `${hubName(ev.originHubId)}에서 ${hubName(ev.destHubId)}로 가는 관도 마차요. 중간에서 타려면 말을 거시오.`
      : "역참 마차요. 타려면 말을 거시오.";
  if (ev.kind === "caravan") return m.job === "merchant"
    ? `${hubName(ev.destHubId)}까지 표물을 실어 가는 길이오.`
    : `표행 호위 중이오. ${hubName(ev.destHubId)}까지 무사히 가야 하오.`;
  if (ev.kind === "merchant") return "물건 보시오. 길에서 파는 물건이 싸오.";
  if (ev.kind === "bandits") return ev.state === "fleeing" ? "젠장, 산채로 돌아가자!"
    : "이 길은 녹림의 땅이다. 통행료를 내놔!";
  if (ev.kind === "injured") return "도와주시오… 다리를 다쳤소…";
  if (ev.kind === "fortune_master") return "젊은이가 여기까지 왔는가. 한 수 가르쳐 줄까?";
  return "어서 오시오.";
}

// ---------- 무리 행동 판단 (behavior.js) ----------
// 녹림/표행 무리는 "한 명 쓰러지면 도망" 같은 고정 규칙이 아니라, 남은 전력·
// 우두머리 성격·도망칠 곳·상대 악명·협상 재료를 보고 주기적으로 재판단한다.
function groupMembers(ev) {
  return ev.members.map((m, i) => {
    const npc = ev._npcs && ev._npcs.find((n) => n.roadMemberIdx === i);
    // 녹림은 사파(흩어짐), 표사는 정파(결속) 성향으로 판단한다
    const faction = ["bandit", "bandit_chief"].includes(m.job) ? "sapa"
      : m.job === "escort" ? "jeongpa" : "neutral";
    return {
      faction,
      personality: npc ? ensurePersonality(npc)
        : personalityFor(`${ev.id}_${i}`, m.job, {}, faction),
      power: npc ? npcPower(npc) : powerOf({
        maxHp: m.job === "bandit_chief" ? 80 : m.job === "escort" ? 80 : 60,
        hp: m.hp ?? undefined, damage: m.job === "bandit_chief" ? 8 : 6, martial: true }),
      down: m.down || !!(npc && (npc.downed || npc.dead)),
    };
  });
}
function banditGroupDecision(ev, context, overrides = {}) {
  const pw = playerWorld();
  const decision = decideGroupBehavior(groupMembers(ev), {
    context,
    threatPower: currentPlayerPower(),
    distance: pw ? dist2(ev.worldX, ev.worldZ, pw.x, pw.z) : 10,
    duty: 0.3, escapeChance: 0.95, // 산채가 있다
    homeGround: ev.state === "hideout",
    playerStanding: S.player.standing, playerCredit: S.player.credit,
    negotiationValue: 0.25, // 실제 제안이 있을 때만 호출자가 높여 준다
    witnessed: false,
    ...overrides,
  }, { currentAction: ev.behaviorAction ?? null });
  ev.behaviorAction = decision.action;
  ev.behaviorScores = decision.scores.slice(0, 3);
  return decision;
}
/** 도주 게이트: 한 명 쓰러졌다고 무조건 도망가지 않는다 (성향·전력 차·충격). */
function banditFleeWorthy(ev) {
  const members = groupMembers(ev);
  const alive = members.filter((m) => !m.down);
  return banditFleeDecision({
    groupPower: alive.reduce((s, m) => s + m.power, 0),
    threatPower: currentPlayerPower(),
    alive: alive.length, total: members.length,
    temperament: ev.temperament || banditTemperament({}),
    homeGround: ev.state === "hideout",
    shock: ev.lastShock || 0,
  });
}
function banditsFlee(ev, distP, msg) {
  ev.state = "fleeing";
  if (ev._npcs) for (const n of ev._npcs) { n.hostileT = 0; n.fleeT = 0; n.surrendered = false; }
  if (distP < 120) toast(msg ||
    "🏃 산적들이 산채 쪽으로 달아난다! 따라가면 산채가 드러날 것이다.", 4200);
}
function banditsSurrender(ev, distP) {
  ev.state = "surrendered";
  if (ev._npcs) for (const n of ev._npcs) { n.hostileT = 0; n.fleeT = 0; n.surrendered = true; }
  if (distP < 120) toast("🙏 산적들이 무기를 버리고 항복한다! (산적에게 상호작용)", 4200);
}

// ---------- 진행 ----------
function moveToward(ev, tx, tz, speed, dt) {
  const dx = tx - ev.worldX, dz = tz - ev.worldZ;
  const d = Math.hypot(dx, dz);
  if (d < 0.01) return 0;
  ev.heading = Math.atan2(dx, dz);
  const step = Math.min(d, speed * dt);
  ev.worldX += (dx / d) * step;
  ev.worldZ += (dz / d) * step;
  return d - step;
}

function playerWorld() {
  return S.wilderness ? { x: S.wilderness.worldX, z: S.wilderness.worldZ } : null;
}

// ---------- 동승·마차 / 소식·동향 런타임 ----------
export const factionTrends = () => (S.factionTrends ||= emptyFactionTrends());
export const worldNews = () => (S.worldNews ||= []);
export function arrivedWorldNews() {
  return worldNews().filter((n) => !n.read && S.gameMin >= n.arriveGameMin);
}
export function latestWorldNewsLine(consume = true) {
  const arrived = arrivedWorldNews();
  if (!arrived.length) return null;
  const n = arrived[arrived.length - 1];
  if (consume) n.read = true;
  return `길 소식: ${n.text} (${factionTrendLine(factionTrends())})`;
}
export function publishWorldNews(text, worldX, worldZ, severity = 2) {
  const pw = playerWorld();
  const dist = pw ? dist2(worldX, worldZ, pw.x, pw.z) : 600;
  const news = createWorldNews(`news_${++S.eventSeq}`, text, S.gameMin,
    dist, S.wilderness ? null : S.locationId, severity);
  S.worldNews = sanitizeWorldNews([...worldNews(), news], S.gameMin);
  return news;
}
export function alightRide(reason = "내렸다") {
  const ev = S.roadEvents.find((e) => e.passenger && !e.resolved);
  S.ride = null;
  if (!ev) return false;
  ev.passenger = false;
  if (ev.kind === "carriage" && ev.guando) {
    // 관도 마차는 승객이 내려도 제 갈 길을 계속 간다. 내린 자리에서
    // 곧바로 길막힘 경고가 오지 않게 잠시 여유를 준다.
    ev.pauseT = Math.max(ev.pauseT || 0, 2);
    ev.blockGraceT = 8;
    ev.blockStage = 0; ev.blockSec = 0;
  } else if (ev.kind === "carriage") { ev.resolved = true; detachMeshes(ev); }
  toast(`🐎 ${reason}. 길 위에 섰다.`, 3200);
  return true;
}
function boardRide(ev, fare) {
  if (S.player.gold < fare) { toast(`운임 ${fare}냥이 부족하다.`); return false; }
  S.player.gold -= fare;
  S.player.meditating = false;
  S.horse.mounted = false;
  ev.passenger = true;
  S.ride = { kind: ev.kind, eventId: ev.id, destHubId: ev.destHubId,
    fare, startedGameMin: S.gameMin };
  toast(ev.kind === "carriage"
    ? `🛒 ${ev.guando ? "관도" : "역참"} 마차에 올랐다. ${hubName(ev.destHubId)}까지 운임 ${fare}냥. 움직이면 내린다.`
    : `🐎 표행 수레에 올랐다. ${hubName(ev.destHubId)}까지${fare ? ` 운임 ${fare}냥` : " 호위라 무료"}. 쉬면서 갈 수 있다.`, 4600);
  return true;
}
/** 역참 마차 메뉴: actions.js가 역참 표지·역참지기 메뉴에 붙인다. */
export function stationCarriageOptions(showMenu, enterWildernessCb) {
  if (S.wilderness || S.ride) return [];
  const from = hubWorldPos(S.locationId);
  if (!from) return [];
  const routes = WORLD_ROUTES.filter((r) =>
    r.from === S.locationId || r.to === S.locationId);
  if (!routes.length) return [];
  return [{ label: "🛒 역참 마차 타기 (이웃 거점까지 빠르게)", fn: () => {
    const opts = routes.map((r) => {
      const destId = r.from === S.locationId ? r.to : r.from;
      const dest = hubWorldPos(destId);
      const dist = dest ? dist2(from.x, from.z, dest.x, dest.z) : 0;
      const fare = rideFare("carriage", dist,
        { jeongpaTrend: factionTrends().jeongpa, credit: S.player.credit });
      // 실제 위경도 기반 리(里) — 마차는 말길과 같은 속도감.
      const ga = hubGeo(S.locationId), gb = hubGeo(destId);
      const km = ga && gb ? haversineKm(ga, gb) : dist * GAME_KM_PER_METER;
      return { label: `🛒 ${hubName(destId)}행 마차 (${formatLi(km)} · 운임 ${fare}냥 · 말로 ${travelTimePhrase(kmToLi(km), "horse")})`,
        fn: () => {
          const own = S.horse.owned;
          if (own && !own.lost && own.mode !== "stabled") {
            own.mode = "stabled"; own.stabledAt = S.locationId; own.anchor = null;
          }
          if (S.horse.rented) { S.horse.rented = false; S.horse.mounted = false; }
          const ev = createRoadEvent("carriage", {
            worldX: from.x + S.player.pos.x, worldZ: from.z + S.player.pos.z,
            originHubId: S.locationId, destHubId: destId,
            heading: Math.atan2(dest.x - from.x, dest.z - from.z),
          });
          ev.legs = 2; // 도착하면 한 번으로 끝난다
          ev.announced = true;
          if (!boardRide(ev, fare)) { ev.resolved = true; return; }
          enterWildernessCb(destId);
        } };
    });
    showMenu("🛒 역참 마차 — 이웃 거점까지, 길 위 사건은 있을 수 있다", opts);
  } }];
}
function resolveClash(ev, bandits, distP) {
  ev.clashAtGameMin = S.gameMin;
  bandits.clashAtGameMin = S.gameMin;
  const members = groupMembers(ev);
  const escortPower = members.filter((m, i) =>
    !ev.members[i].down && ev.members[i].job === "escort")
    .reduce((sum, m) => sum + m.power, 0) || 60;
  const banditPower = groupMembers(bandits)
    .filter((m, i) => !bandits.members[i].down)
    .reduce((sum, m) => sum + m.power, 0) || 70;
  const playerHelp = distP < 55 && (ev.escorting || ev.passenger)
    ? currentPlayerPower() : 0;
  const result = resolveNpcClash({ escortPower, banditPower,
    playerHelpPower: playerHelp });
  ev.clashOutcome = result.outcome;
  bandits.clashOutcome = result.outcome;
  const downSome = (event, count, jobs) => {
    let left = count;
    for (const m of event.members) {
      if (!left) break;
      if (!m.down && jobs.includes(m.job)) { m.down = true; left--; }
    }
    if (event._npcs) for (const n of event._npcs) {
      if (event.members[n.roadMemberIdx]?.down) {
        n.downed = true; n.hostileT = 0;
      }
    }
  };
  downSome(ev, result.escortDown, ["escort"]);
  downSome(bandits, result.banditDown, ["bandit", "bandit_chief"]);
  // 충돌로 쓰러진 사람을 본 주변 사람도 성격대로 반응한다 (가해자 불명).
  if (distP < 90) for (const event of [ev, bandits])
    for (const n of event._npcs || [])
      if (n.downed && !n._witnessReacted) {
        n._witnessReacted = true;
        reactWitnessesToDown(n, { killer: null,
          legitimate: n.role === "bandit", severity: 0.8, silent: true });
      }
  S.factionTrends = applyTrendDelta(factionTrends(), result.trendDelta);
  publishWorldNews(`${hubName(ev.originHubId)}-${hubName(ev.destHubId)} 길에서 ${result.headline}.`,
    ev.worldX, ev.worldZ, result.outcome === "standoff" ? 1 : 3);
  if (result.outcome === "caravan_repels") {
    banditsFlee(bandits, distP,
      distP < 120 ? "🏃 표사들이 검을 뽑자 산적들이 산채 쪽으로 물러간다!" : null);
    if (distP < 120) toast("🐎 표두: “표행을 건드리는 자는 용서 않소!”", 3800);
    if (ev.escorting && distP < 90) {
      S.player.standing = clampStanding(S.player.standing + 3);
      toast("⚔ 표행을 지켜냈다. 평판 +3", 3400); checkTitleChange();
    }
  } else if (result.outcome === "bandits_loot") {
    ev.pauseT = Math.max(ev.pauseT || 0, 18);
    banditsFlee(bandits, distP, distP < 120
      ? `🏃 녹림이 장물 ${result.lootGold}냥어치를 챙겨 산채로 달아난다! 따라가면 산채가 드러난다.` : null);
    if (ev.passenger) {
      const lost = Math.min(S.player.gold, 15);
      S.player.gold -= lost;
      S.player.hp = Math.max(1, S.player.hp - 8);
      toast(`⚔ 수레가 털렸다! 소지품 ${lost}냥을 빼앗기고 다쳤다. 산채를 쫓을 수 있다.`, 5200);
    }
  } else {
    ev.pauseT = Math.max(ev.pauseT || 0, 12);
    banditsFlee(bandits, distP,
      distP < 120 ? "🤝 표행과 녹림이 대치하다 서로 물러났다." : null);
  }
  return result;
}
let nextAmbientClashAt = 0, lastTrendDecayGameMin = null;
function maybeAmbientClash() {
  if (S.gameMin < nextAmbientClashAt) return;
  nextAmbientClashAt = S.gameMin + 900 + Math.random() * 900;
  const caravan = S.roadEvents.find((e) => e.kind === "caravan" &&
    !e.resolved && !e.passenger && e.state === "traveling");
  if (!caravan) return;
  const pw = playerWorld();
  if (pw && dist2(caravan.worldX, caravan.worldZ, pw.x, pw.z) < 180) return;
  if (S.roadEvents.filter((e) => !e.resolved).length >= MAX_ACTIVE + 2) return;
  const bandits = createRoadEvent("bandits", {
    worldX: caravan.worldX + 24, worldZ: caravan.worldZ + 10,
    originHubId: caravan.originHubId, destHubId: caravan.destHubId,
    heading: caravan.heading,
  });
  bandits.hideoutX = bandits.worldX + 180;
  bandits.hideoutZ = bandits.worldZ + 90;
  bandits.toll = 25;
  bandits.announced = true;
}

/**
 * 관도 마차 진행: 굽은 관도 곡선(imperial-road)을 호길이로 따라간다.
 * - 플레이어가 앞 회랑에 서서 길을 막으면 감속해 멈추고, 1차·2차 경고를
 *   거쳐도 안 비키면 마부·호위가 공격한다 (guando-carriage.js 단계 판정).
 *   길 위를 걸어 이동 중이면 경고가 오르지 않고 마차가 뒤에서 속도를 맞춘다.
 * - 비키면 다시 출발하고, 공격 단계에서는 멀리 물러나거나 쓰러져야 풀린다.
 * - 도착하면 승객을 내리고 짐을 부린 뒤 반대 방향으로 돌아간다 (사라지지 않음).
 * - 마부가 쓰러지면 마차는 서고, 시야 밖에서 정리돼 새 마차로 교체된다.
 */
function advanceGuandoCarriage(ev, dt, distP) {
  const g = imperialRoadGeometry(ev.originHubId, ev.destHubId);
  if (!g) { ev.resolved = true; return; }
  if (ev.routeArc === null || ev.routeArc === undefined) {
    // 구 세이브 등 호길이가 없으면 현재 위치를 곡선에 투영해 잇는다.
    const road = nearestImperialRoad(ev.worldX, ev.worldZ, 400);
    ev.routeArc = road && road.routeKey === g.key
      ? imperialRoadPointAt(g, road.t).arcLen : g.totalArc / 2;
    ev.routeDir = ev.originHubId === g.from ? 1 : -1;
  }
  const driverDown = ev.members[0]?.down ||
    (ev._npcs || []).some((n) => n.roadMemberIdx === 0 && (n.downed || n.dead));
  if (driverDown) {
    if (distP > ROAD_EVENT_DROP) ev.resolved = true; // 새 마차로 교체된다
    return;
  }
  if (ev.blockGraceT > 0) ev.blockGraceT -= dt;

  const pw = playerWorld();
  let speed = ev.passenger ? RIDE_SPEED.carriage : GUANDO_CARRIAGE_SPEED;
  if (pw && !ev.passenger && !S.ride) {
    const geo = carriageBlockGeometry({
      carriageX: ev.worldX, carriageZ: ev.worldZ, heading: ev.heading,
      playerX: pw.x, playerZ: pw.z,
    });
    // 서 있는가: 막기 시작한 자리에서 1.5m 안에 머물면 서 있는 것으로 본다.
    let standing = false;
    if (geo.blocking) {
      if (ev.blockAnchorX === null ||
          dist2(ev.blockAnchorX, ev.blockAnchorZ, pw.x, pw.z) > 1.5) {
        ev.blockAnchorX = pw.x; ev.blockAnchorZ = pw.z;
      } else standing = true;
    } else { ev.blockAnchorX = null; ev.blockAnchorZ = null; }
    const { state, action } = nextBlockState(
      { stage: ev.blockStage || 0, blockedSec: ev.blockSec || 0 },
      { blocking: geo.blocking && !(ev.blockGraceT > 0), standing,
        dtSec: dt, distToPlayer: distP,
        playerDowned: !!S.player.downed || recoverGraceActive(S.player) });
    ev.blockStage = state.stage; ev.blockSec = state.blockedSec;
    if (action === "warn1")
      toast(`🛒 마부: “이보시오, 관도 한복판이오! 마차가 지나가게 비켜 주시오!”`, 4200);
    else if (action === "warn2")
      toast(`⚔ 마차 호위: “두 번 말했소. 계속 길을 막으면 검으로 치우겠소!”`, 4200);
    else if (action === "attack") {
      if (ev._npcs) for (const n of ev._npcs)
        if (!n.downed && !n.dead) n.hostileT = 30;
      toast("⚔ 마부와 호위가 길을 막은 자를 치우려 덤벼든다!", 3600);
    } else if (action === "resume" && ev._npcs) {
      for (const n of ev._npcs) n.hostileT = 0;
      if (distP < 60) toast("🛒 마부: “흥, 진작 비킬 것이지.” 마차가 다시 출발한다.", 3400);
    }
    if (ev.blockStage >= 1 || geo.blocking)
      speed = Math.min(speed, blockedCarriageSpeed(speed, geo.ahead));
    if (ev.blockStage === 3) speed = 0; // 싸우는 동안 마차는 서 있다
    // 옆에서 말을 거는 중이면 잠시 멈춘다 (기존 표행·마차와 같은 규칙)
    if (distP < 4.5 && !geo.blocking) speed = 0;
  }

  ev.routeArc += ev.routeDir * speed * dt;
  const remainArc = ev.routeDir > 0
    ? g.totalArc - ev.routeArc : ev.routeArc;
  const pt = imperialRoadPointAt(g,
    imperialRoadTAtArc(g, Math.max(0, Math.min(g.totalArc, ev.routeArc))));
  ev.worldX = pt.x; ev.worldZ = pt.z;
  ev.heading = Math.atan2(ev.routeDir * pt.tx, ev.routeDir * pt.tz);

  if (remainArc <= 34) { // 거점 외곽 도착
    if (ev.passenger) {
      ev.passenger = false; S.ride = null;
      S.player.hp = Math.min(S.player.maxHp, S.player.hp + 12);
      S.player.energy = Math.min(S.player.maxEnergy || 100,
        S.player.energy + 25);
      toast(`🛒 ${hubName(ev.destHubId)}에 닿아 내렸다. 쉬며 온 덕에 체력·내공이 회복됐다.`, 4600);
    } else if (distP < 90) {
      toast(`🛒 관도 마차가 ${hubName(ev.destHubId)} 성문 안으로 들어갔다.`, 3400);
    }
    // 짐을 부리고 반대 방향 마차를 꾸려 다시 관도를 나선다
    const tmp = ev.originHubId; ev.originHubId = ev.destHubId; ev.destHubId = tmp;
    ev.routeDir = -ev.routeDir;
    ev.routeArc = Math.max(0, Math.min(g.totalArc, ev.routeArc));
    ev.legs++;
    ev.pauseT = 25;
    ev.blockStage = 0; ev.blockSec = 0; ev.blockAnchorX = null; ev.blockAnchorZ = null;
    ev.clashAtGameMin = null; ev.clashOutcome = null; // 새 구간은 새 대결 판정
    ev.expiresGameMin = S.gameMin + 60 * 20;
    ev.announced = distP < ROAD_EVENT_DROP;
  }
}

function advanceEvent(ev, dt) {
  const pw = playerWorld();
  const distP = pw ? dist2(ev.worldX, ev.worldZ, pw.x, pw.z) : Infinity;
  if (ev.pauseT > 0) { ev.pauseT -= dt; return; }

  if (["caravan", "merchant", "carriage", "patrol"].includes(ev.kind)) {
    // 순찰 조우 반응: 적대 진영·마두 플레이어에게는 경고 후 덤빈다.
    // 소문으로 미리 알고 피할 수 있어야 하므로 경고 거리를 둔다.
    if (ev.kind === "patrol" && pw && distP < 18 && !ev.patrolWarned) {
      const hostile = (ev.faction === "jeongpa" &&
          (S.faction === "magyo" || S.player.standing <= -30)) ||
        (ev.faction === "magyo" &&
          (S.faction === "jeongpa" || S.player.standing >= 30));
      if (hostile) {
        ev.patrolWarned = true;
        toast(`⚔ ${ev.patrolLabel || "순찰대"}: “거기 서라! 네놈 얼굴은 소문으로 들었다!”`, 4200);
      }
    }
    if (ev.kind === "patrol" && ev.patrolWarned && pw && distP < 9 &&
        ev._npcs && !ev.patrolAttacked) {
      ev.patrolAttacked = true;
      for (const n of ev._npcs) if (!n.downed && !n.dead) n.hostileT = 30;
      toast(`⚔ ${ev.patrolLabel || "순찰대"}이 덤벼든다!`, 3200);
    }
    // NPC끼리 사건: 표행/마차와 녹림이 맞붙으면 플레이어가 없어도 결과가 난다.
    if (["caravan", "carriage"].includes(ev.kind) && ev.clashAtGameMin == null) {
      const bandits = S.roadEvents.find((e) => e !== ev &&
        e.kind === "bandits" && !e.resolved && e.clashAtGameMin == null &&
        (e.state === "demand" || e.state === "fighting") &&
        dist2(e.worldX, e.worldZ, ev.worldX, ev.worldZ) < 52 &&
        // 플레이어가 직접 붙은 싸움은 빼앗지 않는다 (호위/동승 중일 때만 합류)
        (ev.escorting || ev.passenger || !pw ||
          dist2(e.worldX, e.worldZ, pw.x, pw.z) >= 40));
      if (bandits) resolveClash(ev, bandits, distP);
    }
    const dest = hubWorldPos(ev.destHubId);
    if (!dest) { ev.resolved = true; return; }
    if (ev.guando && ev.kind === "carriage") {
      advanceGuandoCarriage(ev, dt, distP); // 곡선 관도 + 길막힘 경고·공격
    } else {
    // 플레이어가 말을 거는 중(가까이)에는 잠시 멈춘다
    const talking = distP < 4.5 && !ev.passenger;
    if (!talking) {
      const speed = ev.passenger && ev.kind === "caravan"
          ? RIDE_SPEED.caravan : ev.speed;
        const remain = moveToward(ev, dest.x, dest.z, speed, dt);
      if (remain <= 34) { // 거점 외곽 도착
        if (ev.escorting && distP < 90) {
          S.player.gold += 45;
          S.player.standing = clampStanding(S.player.standing + 6);
          S.player.credit = Math.min(100, S.player.credit + 4);
          addLedger(ev.id, "player", "gratitude", 20, "표행 호위");
          toast(`🐎 표행이 ${hubName(ev.destHubId)}에 무사히 닿았다! 호위 사례 45냥, 평판 +6, 신용 +4`, 4600);
          checkTitleChange();
        } else if (distP < 90) {
          toast(ev.kind === "patrol"
            ? `⚔ ${ev.patrolLabel || "순찰대"}이 ${hubName(ev.destHubId)} 쪽으로 들어갔다.`
            : `🐎 ${ev.kind === "carriage" ? "마차" : "표행"}이 ${hubName(ev.destHubId)} 성문 안으로 들어갔다.`, 3400);
        }
        if (ev.passenger) {
          ev.passenger = false; S.ride = null;
          S.player.hp = Math.min(S.player.maxHp, S.player.hp + 12);
          S.player.energy = Math.min(S.player.maxEnergy || 100,
            S.player.energy + 25);
          toast(`🛒 ${hubName(ev.destHubId)}에 닿아 내렸다. 쉬며 온 덕에 체력·내공이 회복됐다.`, 4600);
        }
        ev.escorting = false;
        ev.legs++;
        if (ev.legs >= 3) { ev.resolved = true; return; }
        // 짐을 부리고 반대 방향 표행을 꾸려 다시 길을 나선다 (사라지지 않는다)
        const tmp = ev.originHubId; ev.originHubId = ev.destHubId; ev.destHubId = tmp;
        ev.pauseT = 20;
        ev.announced = distP < ROAD_EVENT_DROP;
      }
    }
    }
  } else if (ev.kind === "bandits") {
    // 플레이어가 쓰러졌거나 회복 유예 중이면 산적은 표적을 풀고 흩어진다
    // (down-recovery.js). 시체를 향해 달려들지 않는다.
    if (recoverGraceActive(S.player) && distP < 130 &&
        ["demand", "fighting", "hideout"].includes(ev.state)) {
      if (ev.state === "hideout") {
        ev.state = "abandoned";
        if (ev._npcs) for (const n of ev._npcs) { n.hostileT = 0; n.fleeT = 8; }
        toast("🏃 산적들이 쓰러진 상대를 두고 산채를 버리고 흩어진다!", 4200);
      } else {
        banditsFlee(ev, distP,
          "🏃 산적들이 쓰러진 상대를 두고 산채 쪽으로 흩어져 달아난다!");
      }
      return;
    }
    // 무리 재판단: 요구/전투/산채에서 주기적으로 상황+성격으로 행동을 정한다.
    // 한 명 쓰러졌다고 무조건 도망가지 않는다 — 남은 전력과 상대가 약하면
    // 계속 싸우고, 밀리면 도망/항복/협상/도움 요청으로 갈린다.
    ev.decideT = (ev.decideT || 0) - dt;
    if (ev.decideT <= 0 && ["demand", "fighting", "hideout"].includes(ev.state) &&
        distP < 130) {
      ev.decideT = 1.2;
      const context = ev.state === "demand" ? "toll_demand" : "combat";
      // 절박할 때(절반 이상 쓰러짐)만 먼저 협상을 청한다. 평소에는 실제
      // 제안(통행료/신용)이 있을 때만 협상 후보가 열린다 (게이트).
      const downRatio = ev.members.filter((m) => m.down).length /
        Math.max(1, ev.members.length);
      const decision = banditGroupDecision(ev, context, {
        negotiationValue: downRatio >= 0.5 ? 0.55 : 0.25,
      });
      // 도주·항복은 성향·전력 게이트를 통과해야 한다. 전력이 비슷하면
      // 한 명 쓰러져도 도망가지 않고 맞서 싸운다 (2027-01-01 피드백).
      const fleeWorthy = banditFleeWorthy(ev).flee;
      if ((decision.action === "flee" || decision.action === "prepare_revenge") &&
          fleeWorthy) {
        if (decision.action === "prepare_revenge")
          addLedger(ev.id, "player", "grudge", 30, "녹림을 건드림");
        if (ev.state === "hideout") {
          ev.state = "abandoned";
          if (ev._npcs) for (const n of ev._npcs) { n.hostileT = 0; n.fleeT = 8; }
          if (distP < 120) toast("🏃 산적들이 산채를 버리고 흩어져 달아난다! 장물은 남아 있다.", 4200);
        } else banditsFlee(ev, distP);
      } else if (decision.action === "surrender" && fleeWorthy) {
        banditsSurrender(ev, distP);
      } else if (decision.action === "negotiate" && !ev.provoked) {
        ev.state = "negotiating";
        if (ev._npcs) for (const n of ev._npcs) n.hostileT = 0;
        if (distP < 120) toast("🤝 산적: “잠깐, 말로 하자! 통행료만 내면 지나가게 해주겠소.” (산적에게 상호작용)", 4400);
      } else if (decision.action === "attack" || ev.provoked) {
        // 요구 중이든 산채든, 공격 결정·피격 도발이면 전원 적대를 유지한다.
        if (ev.state === "demand" && (distP < 14 || ev.provoked)) startBanditFight(ev);
        else if (["fighting", "hideout"].includes(ev.state) && ev._npcs)
          for (const n of ev._npcs)
            if (!n.downed && !n.dead) { n.hostileT = Math.max(n.hostileT || 0, 20); n.fleeT = 0; }
      } else if (decision.action === "call_help" && !ev.helpCalled &&
          ev.members.length < BANDIT_MAX_MEMBERS) {
        ev.helpCalled = true;
        ev.members.push({ role: "bandit", name: "산채 졸개", job: "bandit",
          off: [4.2, -2.5], color: 0x3d3833, down: false, hp: null });
        detachMeshes(ev);
        if (distP < 120) toast("📣 산적이 휘파람을 불자 산채 졸개가 달려온다!", 3800);
      }
    }
    if (ev.state === "demand") {
      // 수풀 매복: 가까이 오기 전엔 수풀에 숨어 있다가, 반경 안에 들면 튀어나와 달려든다
      if (ev.bushAmbush && !ev.sprung) {
        if (pw && distP < BUSH_AMBUSH_TRIGGER_DIST) {
          ev.sprung = true;
          ev.sprungAtGameMin = S.gameMin;
          toast(`🌿 길옆 수풀에서 녹림 산적들이 튀어나온다! (${formatGameMeters(distP)} 앞)`, 3200);
        }
      }
      if (pw && distP < 42 && distP > 6.5) {
        if (!ev.bushAmbush || ev.sprung)
          moveToward(ev, pw.x, pw.z, ev.bushAmbush ? 4.4 : 2.6, dt); // 길목을 막으러·덮치러 다가온다
      } else if (pw && distP <= 6.5 && !ev.demanded) {
        ev.demanded = true;
        toast(`⚔ 녹림 산적: “통행료 ${ev.toll ?? 20}냥을 내놔! 아니면 검으로 말하자.” (산적에게 상호작용)`, 4600);
      }
    } else if (ev.state === "fighting") {
      // 전투 자체는 sim의 hostile AI가 굴리고, 위 재판단이 도망/항복을 정한다.
    } else if (ev.state === "fleeing") {
      const remain = moveToward(ev, ev.hideoutX, ev.hideoutZ, 6.0, dt);
      if (pw && dist2(ev.hideoutX, ev.hideoutZ, pw.x, pw.z) < 70 && !ev.revealed) {
        ev.revealed = true;
        toast("🏕 산적들이 달아난 곳에 녹림 산채가 드러났다! 목책과 장물 상자가 보인다.", 4600);
        if (S.wilderness && ev._npcs && !ev._hideoutGroup) ev._hideoutGroup = buildHideout(ev);
      }
      if (remain <= 3) {
        ev.state = "hideout";
        // 산채에 닿으면 두목과 졸개가 합류한다
        if (!ev.members.some((m) => m.job === "bandit_chief")) {
          ev.members.push(
            { role: "bandit", name: "녹림 채주", job: "bandit_chief", off: [0, 2.5], color: 0x5a2a2a, down: false, hp: null },
            { role: "bandit", name: "산채 졸개", job: "bandit", off: [-3.4, -1], color: 0x44403a, down: false, hp: null },
            { role: "bandit", name: "산채 졸개", job: "bandit", off: [3.4, -1], color: 0x3d3833, down: false, hp: null },
          );
          detachMeshes(ev); // 다음 동기화에서 두목 포함해 다시 세운다
        }
      }
    } else if (ev.state === "abandoned") {
      // 산채를 버리고 달아났으면 장물을 회수할 수 있다.
      if (pw && dist2(ev.hideoutX, ev.hideoutZ, pw.x, pw.z) < 12 && !ev.looted) {
        ev.looted = true; ev.resolved = true;
        S.player.gold += 80;
        S.player.standing = clampStanding(S.player.standing + 8);
        toast("🏕 빈 산채에서 장물 상자를 회수했다! 80냥, 평판 +8", 4600);
        checkTitleChange();
      }
    } else if (ev.state === "hideout") {
      if (pw && dist2(ev.hideoutX, ev.hideoutZ, pw.x, pw.z) < 70 && !ev.revealed) {
        ev.revealed = true;
        toast("🏕 녹림 산채가 드러났다! 목책과 장물 상자가 보인다.", 4600);
        if (S.wilderness && ev._npcs && !ev._hideoutGroup) ev._hideoutGroup = buildHideout(ev);
      }
      ev.worldX = ev.hideoutX; ev.worldZ = ev.hideoutZ;
      // 산채 근처에 오면 산적들이 모두 나와 잡으러 온다 (상한·쿨다운 증원).
      if (pw) {
        const hideoutDist = dist2(ev.hideoutX, ev.hideoutZ, pw.x, pw.z);
        if (hideoutDist > HIDEOUT_ALERT_RESET) ev.hideoutAlerted = false;
        const alert = hideoutAlertDecision({
          distance: hideoutDist,
          alive: ev.members.filter((m) => !m.down).length,
          total: ev.members.length,
          alerted: !!ev.hideoutAlerted,
          gameMin: S.gameMin, reinforceReadyAt: ev.reinforceReadyAt || 0,
        });
        if (alert.alert && !recoverGraceActive(S.player)) {
          ev.hideoutAlerted = true;
          ev.provoked = true;
          if (alert.reinforcements > 0) {
            ev.reinforceReadyAt = S.gameMin + HIDEOUT_REINFORCE_COOLDOWN_MIN;
            for (let i = 0; i < alert.reinforcements; i++)
              ev.members.push({ role: "bandit", name: "산채 졸개", job: "bandit",
                off: [i ? 4.6 : -4.6, 1.5], color: 0x44403a, down: false, hp: null });
            detachMeshes(ev); // 다음 동기화에서 증원 포함해 다시 세운다
          }
          if (ev._npcs) for (const n of ev._npcs)
            if (!n.downed && !n.dead) { n.hostileT = 30; n.fleeT = 0; n.surrendered = false; }
          toast("🏕 산채 산적들이 모두 뛰쳐나와 잡으러 온다!", 3800);
        }
      }
      const guardsDown = ev.members.filter((m) => !m.down).length === 0;
      if (guardsDown && !ev.looted) {
        ev.looted = true;
        S.player.gold += 80;
        S.player.standing = clampStanding(S.player.standing + 8);
        toast("🏕 산채를 소탕하고 장물 상자에서 80냥을 회수했다! 평판 +8", 4600);
        checkTitleChange();
        ev.resolved = true;
      }
    }
  }
  // 만료: 시야 안에서는 절대 사라지지 않는다. 멀리 있을 때만 조용히 정리.
  if (!ev.resolved && S.gameMin > ev.expiresGameMin && distP > ROAD_EVENT_DROP &&
      ev.kind !== "caravan" && !ev.guando) {
    ev.resolved = true;
  }
}

function syncMeshes(ev) {
  const pw = playerWorld();
  if (!pw || !M.chunkGroup) { detachMeshes(ev); return; }
  const anchorX = ev.kind === "bandits" && ev.state === "hideout" ? ev.hideoutX : ev.worldX;
  const anchorZ = ev.kind === "bandits" && ev.state === "hideout" ? ev.hideoutZ : ev.worldZ;
  const distP = dist2(anchorX, anchorZ, pw.x, pw.z);
  if (distP <= ROAD_EVENT_SIGHT) spawnMeshes(ev);
  else if (distP > ROAD_EVENT_DROP) detachMeshes(ev);
  if (!ev._npcs) return;
  // 멤버 위치를 사건 위치에 붙인다 (표행 대열 유지)
  for (const npc of ev._npcs) {
    const m = ev.members[npc.roadMemberIdx];
    if (!m) continue;
    if (npc.downed || npc.dead) { m.down = true; continue; }
    if (npc.hostileT > 0) continue; // 전투 중에는 전투 AI가 움직인다
    const at = memberLocal(ev, m);
    npc.pos.x = at.x; npc.pos.z = at.z; npc.pos.y = roadSurfaceY(at.x, at.z);
    npc.home.copy(npc.pos);
    npc.mesh.group.position.copy(npc.pos);
    npc.mesh.group.rotation.y = ev.heading;
  }
  if (ev._group && ["caravan","merchant","carriage"].includes(ev.kind)) {
    const c = localOf(ev);
    ev._group.position.set(c.x, roadSurfaceY(c.x, c.z), c.z);
    ev._group.rotation.y = ev.heading;
  }
}

/** sim 틱에서 호출. 거점 안에서도 추상 진행한다. */
export function updateRoadEvents(dt) {
  if (!S.started) return null;
  // 관도 옆 수풀 매복: 일정 거리를 걸을 때마다 조건(관도 위·거점/객잔 밖·쿨다운)을 본다
  if (S.wilderness) {
    const w = S.wilderness;
    if (w.bushAmbushAtMeters === undefined) w.bushAmbushAtMeters = w.travelMeters + 220;
    if (w.travelMeters >= w.bushAmbushAtMeters) {
      w.bushAmbushAtMeters = w.travelMeters + BUSH_AMBUSH_INTERVAL_M + Math.random() * 140;
      trySpawnBushAmbush();
    }
  }
  const scale = S.wilderness ? 1 : Math.min(10, Math.max(1, S.timeScale / 6));
  ensureAmbientCaravans();
  ensureAmbientPatrols();
  ensureAmbientGuandoCarriages();
  maybeAmbientClash();
  if (lastTrendDecayGameMin === null) lastTrendDecayGameMin = S.gameMin;
  const decayDays = (S.gameMin - lastTrendDecayGameMin) / 1440;
  if (decayDays >= 0.25) {
    S.factionTrends = decayFactionTrends(factionTrends(), decayDays);
    lastTrendDecayGameMin = S.gameMin;
  }
  const arrived = arrivedWorldNews();
  if (arrived.length && !S.wilderness) {
    const n = arrived[arrived.length - 1];
    n.read = true;
    toast(`🗞 길 소식: ${n.text}`, 5200);
  }
  const rideBefore = S.roadEvents.find((e) => e.passenger && !e.resolved);
  const beforeX = rideBefore?.worldX, beforeZ = rideBefore?.worldZ;
  for (const ev of [...S.roadEvents]) {
    if (ev.resolved) { detachMeshes(ev); continue; }
    advanceEvent(ev, dt * scale);
    syncMeshes(ev);
  }
  S.roadEvents = S.roadEvents.filter((e) => !e.resolved);
  const ride = S.roadEvents.find((e) => e.passenger && !e.resolved);
  if (ride && S.wilderness && beforeX !== undefined) {
    const dx = ride.worldX - beforeX, dz = ride.worldZ - beforeZ;
    if (dx || dz) {
      S.player.pos.x += dx; S.player.pos.z += dz;
      S.player.yaw = ride.heading;
      S.player.hp = Math.min(S.player.maxHp, S.player.hp + dt * 0.35);
      S.player.energy = Math.min(S.player.maxEnergy || 100,
        S.player.energy + dt * 1.2);
      return { dx, dz, ride: true };
    }
  }
  if (!ride && S.ride && !S.wilderness) S.ride = null;
  return null;
}

// ---------- 상호작용 (actions.js 메뉴에 붙인다) ----------
export function roadEventMenuOptions(npc) {
  if (!npc.roadEventId) return [];
  const ev = S.roadEvents.find((e) => e.id === npc.roadEventId);
  if (!ev || ev.resolved) return [];
  const p = S.player, opts = [];
  if (ev.kind === "patrol") {
    opts.push({ label: "🧭 어디를 순찰 중이오?", fn: () =>
      toast(`${npc.name}: “${hubName(ev.originHubId)}에서 ${hubName(ev.destHubId)} 쪽 길을 도는 중이오. 도적 소식이 있으면 객잔에 전하시오.”`, 4200) });
  } else if (["caravan","merchant","carriage"].includes(ev.kind)) {
    opts.push({ label: `🧭 어디로 가는 길이오?`, fn: () =>
      toast(`${npc.name}: “${hubName(ev.destHubId)}까지 가오. 길은 험하지만 표행은 멈추지 않지.”`, 3600) });
    if (ev.kind === "caravan" && !ev.escorting)
      opts.push({ label: "🐎 표행 호위를 돕겠다 (도착 시 사례)", fn: () => {
        ev.escorting = true;
        toast("표두: “든든하오! 표행 곁에서 함께 갑시다. 녹림이 나타나면 검을 보태시오.”", 4200);
      } });
    if ((ev.kind === "caravan" || ev.kind === "carriage") && S.wilderness) {
      if (ev.passenger) {
        opts.push({ label: "🐎 여기서 내린다",
          fn: () => alightRide("수레에서 내렸다") });
      } else if (!S.ride) {
        // 남은 거리: 관도 마차는 곡선 호길이, 그 외는 직선 거리.
        // 목적지는 마차 진행 방향의 다음 거점(destHubId)이다.
        const remainingDist = () => {
          if (ev.guando) {
            const geom = imperialRoadGeometry(ev.originHubId, ev.destHubId);
            if (geom && ev.routeArc !== null && ev.routeArc !== undefined)
              return Math.max(0, ev.routeDir > 0
                ? geom.totalArc - ev.routeArc : ev.routeArc);
          }
          const dest = hubWorldPos(ev.destHubId);
          return dest ? dist2(ev.worldX, ev.worldZ, dest.x, dest.z) : 0;
        };
        const fareNow = () => ev.guando
          ? guandoFare(remainingDist(),
              { jeongpaTrend: factionTrends().jeongpa, credit: p.credit })
          : rideFare(ev.kind, remainingDist(),
              { escorting: ev.escorting,
                jeongpaTrend: factionTrends().jeongpa, credit: p.credit });
        const dist = remainingDist();
        const fare = fareNow();
        const g = hubGeo(ev.destHubId);
        const km = g ? worldHubKm(ev.worldX, ev.worldZ, g, GEOGRAPHY) : dist * GAME_KM_PER_METER;
        opts.push({ label: `🛒 ${hubName(ev.destHubId)}까지 ${ev.guando ? "관도 마차에 탄다" : "동승한다"} (${formatLi(km)} · ${fare ? `운임 ${fare}냥` : "호위라 무료"} · 쉬며 이동)`,
          fn: () => {
            // 누르는 순간의 남은 거리로 요금을 다시 매기고 예외를 본다
            const fareAtBoard = fareNow();
            const pw = playerWorld();
            const inCombat = !!S.duel || S.npcs.some((n) =>
              n.hostileT > 0 && !n.downed && !n.dead && pw &&
              dist2(n.pos.x + (S.wilderness?.worldX0 || 0),
                n.pos.z + (S.wilderness?.worldZ0 || 0), pw.x, pw.z) < 30);
            const check = boardingCheck({
              gold: p.gold, fare: fareAtBoard, inCombat,
              alreadyRiding: !!S.ride,
              carriageHostile: (ev.blockStage || 0) >= 3,
              driverDown: !!ev.members[0]?.down,
              occupied: !!ev.passenger,
            });
            if (!check.ok) {
              toast({
                insufficient_gold: `마부: “운임 ${fareAtBoard}냥이 없으면 태울 수 없소.”`,
                in_combat: "마부: “싸움이 붙은 자를 태울 수는 없소! 먼저 정리하고 오시오.”",
                already_riding: "이미 다른 수레에 타고 있다.",
                carriage_hostile: "마부와 호위가 노한 상태라 탈 수 없다. 물러나 노여움이 풀리길 기다리자.",
                driver_down: "마부가 쓰러져 마차가 움직이지 않는다.",
                occupied: "이미 승객이 타고 있다.",
              }[check.reason] || "지금은 탈 수 없다.", 3800);
              return;
            }
            if (boardRide(ev, fareAtBoard)) {
              ev.blockStage = 0; ev.blockSec = 0;
              ev.blockAnchorX = null; ev.blockAnchorZ = null;
            }
          } });
      }
    }
    opts.push({ label: "🍚 길에서 요기하기 (10냥, 체력+30)", fn: () => {
      if (p.gold < 10) { toast("행수: “10냥도 없으면 곤란하오.”"); return; }
      p.gold -= 10; p.hp = Math.min(p.maxHp, p.hp + 30);
      toast("표행과 함께 요기했다. 체력 +30", 3000);
    } });
  } else if (ev.kind === "bandits") {
    const toll = ev.toll ?? 20;
    // 흥정 결과도 무리 판단으로 정한다. 탐욕스럽고 우세하면 더 요구하고(demand),
    // 협상 재료가 좋으면 받아들이며(negotiate), 원한이 깊으면 돈도 소용없다(attack).
    const offerToll = (amount, negotiationValue, creditOffer = false) => {
      if (!creditOffer && p.gold < amount) {
        toast("산적: “돈이 없으면 몸으로 때워라!”"); startBanditFight(ev); return;
      }
      const decision = banditGroupDecision(ev, "toll_demand", { negotiationValue });
      if (decision.action === "negotiate" || decision.action === "flee" ||
          decision.action === "surrender") {
        if (!creditOffer) p.gold -= amount;
        ev.paid = true;
        banditsFlee(ev, 0, creditOffer
          ? "산적: “신용 있는 분이셨군. 지나가시오.” 산적들이 물러간다."
          : "녹림의 법대로 통행료를 냈다. 산적들이 산채 쪽으로 물러간다. (따라가면 산채가 드러난다)");
      } else if (decision.action === "demand" && !ev.tollRaised) {
        ev.tollRaised = true; ev.toll = toll + 15; ev.demanded = false;
        ev.state = "demand";
        toast(`산적: “그걸로는 모자라오. ${ev.toll}냥은 내놔야 지나가오!”`, 4200);
      } else if (decision.action === "attack") {
        toast("산적: “돈으로 때울 생각 마라!”", 3200);
        startBanditFight(ev);
      } else { // watch/ignore 등: 일단 물러난다
        if (!creditOffer) p.gold -= amount;
        ev.paid = true; banditsFlee(ev, 0);
      }
    };
    if (ev.state === "surrendered") {
      opts.push({ label: "🙏 항복을 받아준다 (장물 회수·풀어주기)", fn: () => {
        ev.resolved = true;
        p.gold += 30;
        p.standing = clampStanding(p.standing + 6);
        toast("산적들의 항복을 받고 장물 30냥을 회수했다. 평판 +6", 4200);
        checkTitleChange(); detachMeshes(ev);
      } });
    } else if (ev.state === "negotiating") {
      opts.push({ label: `💰 통행료 ${Math.max(10, toll - 10)}냥으로 무마한다`, fn: () =>
        offerToll(Math.max(10, toll - 10), 0.85) });
      opts.push({ label: "⚔ 흥정은 없다, 싸운다", fn: () => startBanditFight(ev) });
    } else if (ev.state === "demand" || ev.state === "fighting") {
      opts.push({ label: `💰 통행료 ${toll}냥을 낸다`, fn: () => offerToll(toll, 0.9) });
      if (S.faction === "sapa" || p.credit >= 50)
        opts.push({ label: "🤝 녹림의 법을 아는 사이요 (신용으로 통과)", fn: () =>
          offerToll(0, 0.65 + p.credit / 300, true) });
      opts.push({ label: "⚔ 거부하고 싸운다", fn: () => startBanditFight(ev) });
    } else if (ev.state === "hideout" && npc.job === "bandit_chief") {
      const price = ev.chiefPrice ?? 60;
      opts.push({ label: `💰 장물 값을 치르고 물러가라 (${price}냥, 신용+)`, fn: () => {
        if (p.gold < price) { toast(`채주: “${price}냥도 없이 흥정이라니!”`); return; }
        const decision = banditGroupDecision(ev, "toll_demand", {
          negotiationValue: 0.85, homeGround: true, escapeChance: 0.5,
        });
        if (decision.action === "negotiate" || decision.action === "flee" ||
            decision.action === "surrender") {
          p.gold -= price; p.credit = Math.min(100, p.credit + 6);
          ev.resolved = true; detachMeshes(ev);
          toast("채주와 거래가 성립됐다. 산채는 조용히 흩어졌다. 신용 +6", 4200);
        } else if (decision.action === "demand" && !ev.chiefPriceRaised) {
          ev.chiefPriceRaised = true; ev.chiefPrice = price + 30;
          toast(`채주: “장물 값이 그뿐이겠소? ${ev.chiefPrice}냥은 받아야겠소.”`, 4200);
        } else {
          toast("채주: “흥정은 끝났소. 검으로 말합시다!”", 3200);
          startBanditFight(ev);
        }
      } });
      opts.push({ label: "⚔ 산채를 소탕하겠다", fn: () => startBanditFight(ev) });
    }
  } else if (ev.kind === "injured") {
    opts.push({ label: "🩹 치료해 주고 일으켜 세운다", fn: () => {
      p.standing = clampStanding(p.standing + 5);
      addLedger(ev.id, "player", "gratitude", 15, "길에서 구해줌");
      ev.resolved = true; detachMeshes(ev);
      toast("행인을 구했다. 평판 +5, 은혜가 기록됐다.", 3800);
      checkTitleChange();
    } });
  } else if (ev.kind === "fortune_master") {
    opts.push({ label: "🙏 가르침을 청한다", fn: () => {
      if (ev.claimed) { toast("고수: “이미 한 수 전했네. 정진하게.”"); return; }
      ev.claimed = true;
      p.hp = Math.min(p.maxHp, p.hp + 40);
      p.standing = clampStanding(p.standing + 3);
      // 임시 버프가 아니라 영구 성장: 못 익힌 무공을 전수하거나 숙련을 올린다
      const art = learnFromFortuneMaster(ev.id);
      p.energy = p.maxEnergy || 100;
      toast(art
        ? `🧘 은거 고수의 가르침! ${art.name}의 이치를 깨달았다. 내공이 가득 찼다`
        : "🧘 고수의 한 수 가르침! 내공이 차오른다", 4600);
      checkTitleChange();
    } });
  }
  return opts;
}

function startBanditFight(ev) {
  if (ev.state !== "hideout") ev.state = "fighting";
  if (ev._npcs) for (const n of ev._npcs)
    if (!n.downed && !n.dead) { n.hostileT = 30; n.fleeT = 0; n.surrendered = false; }
  toast("⚔ 산적들이 덤벼든다!", 3000);
}

/**
 * 통행료 요구·협상·산채 대기 중 산적을 한 번이라도 공격하면 무리 전원이
 * 즉시 적대로 전환한다 (2027-01-01 피드백). actions.applyStrikeHit가 호출.
 * 도주는 그 뒤 무리 재판단에서 성향·전력 차로만 갈린다.
 */
export function onRoadBanditStruck(npc, dmg = 0) {
  if (!npc?.roadEventId) return false;
  const ev = S.roadEvents.find((e) => e.id === npc.roadEventId);
  if (!ev || ev.kind !== "bandits" || ev.resolved) return false;
  if (!["demand", "negotiating", "fighting", "hideout"].includes(ev.state))
    return false;
  ev.provoked = true;
  ev.lastShock = Math.max(ev.lastShock || 0, dmg / Math.max(1, npc.maxHp || 60));
  ev.decideT = Math.min(ev.decideT || 0, 0.4); // 곧 재판단하되, 먼저 전원 덤빈다
  startBanditFight(ev);
  return true;
}

/** 동굴·영약초 같은 지점 오브젝트 상호작용. 처리했으면 true. */
export function tryRoadEventObjectInteract() {
  if (!S.wilderness) return false;
  const pw = playerWorld(), p = S.player;
  for (const ev of S.roadEvents) {
    if (ev.resolved || ev.claimed) continue;
    if (ev.kind !== "fortune_cave" && ev.kind !== "fortune_herb") continue;
    if (dist2(ev.worldX, ev.worldZ, pw.x, pw.z) > 4.2) continue;
    ev.claimed = true;
    if (ev.kind === "fortune_cave") {
      p.gold += 70;
      p.standing = clampStanding(p.standing + 4);
      // 비급은 실물 아이템으로 받는다 (소지품에서 읽어 익힌다)
      const art = grantFortuneManual(ev.id);
      toast(art
        ? `🕳 동굴 안에서 ${art.name} 비급과 금화 70냥을 찾았다! 소지품에서 읽어 익히자. 평판 +4`
        : "🕳 동굴 안에서 금화 70냥을 찾았다! 평판 +4", 5200);
    } else {
      p.hp = p.maxHp; p.energy = p.maxEnergy || 100; p.injuryT = 0;
      const focus = martialState().focus;
      if (focus) applyMartialGain(focus, 20, "fortune", "fortune");
      toast("🌿 영약초를 달여 마셨다. 체력·내공이 가득 차고 내상이 가셨다!" +
        (focus ? " 수련 무공의 숙련도 올랐다" : ""), 4600);
    }
    ev.resolved = true;
    detachMeshes(ev);
    checkTitleChange();
    return true;
  }
  return false;
}

/** 하네스/디버그용 요약 */
export function roadEventSummary() {
  return S.roadEvents.map((e) => ({
    id: e.id, kind: e.kind, state: e.state,
    worldX: Math.round(e.worldX), worldZ: Math.round(e.worldZ),
    destHubId: e.destHubId, revealed: e.revealed, behavior: e.behaviorAction || null,
    guando: !!e.guando, blockStage: e.blockStage || 0, passenger: !!e.passenger,
    meshes: e._npcs ? e._npcs.length : 0,
  }));
}
