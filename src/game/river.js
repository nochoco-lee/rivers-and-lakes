// river.js — 강 확장·배 운항·수적 (spec-review 18번)
// 설계: docs/river-travel.md, 규칙 코어 미러 src/core/river.ts
//
// 나루터 뱃사공에게 배편을 사면 큰 배에 올라 강 중심선을 따라 실제로 항해한다.
// 갑판 위를 걸어 다니고, 운기하고, 승객·선원과 말하고, 수적이 붙으면 갑판에서
// 싸울 수 있다. 수적은 유틸리티 AI로 통행료 요구/공격/도망을 정하고, 도망가면
// 수채가 드러나 쫓아가 소탕할 수 있다 (녹림 산채 패턴의 수로 버전).
import { GEOGRAPHY, hubLayoutOf, portAtHub, portById, portWorldPos,
  riverAtWorld, riverById, terrainAtWorld, worldFromLonLat } from "./data.js";
import { M, S, checkTitleChange } from "./state.js";
import { clampStanding } from "./rules.js";
import { box, cyl, label } from "./scene.js";
import { makeNpc } from "./characters.js";
import { toast, updateHud } from "./ui.js";
import { addLedger } from "./systems.js";
import { currentPlayerPower, npcPower, personalityFor, powerOf } from "./behavior.js";
import { affiliation } from "./sects.js";
import { enterWilderness, setWildernessFog, updateHubPreviews, updateWildChunks } from "./wilderness.js";
import { collectOccluders, loadLocation } from "./hub-chunk.js";
import { locationById, advanceGameTime } from "./map.js";
import { horsePresent, ownedHorse, setHorseMode } from "./horse.js";
import { showMenu } from "./actions.js";
import { dropLootFromNpc } from "./loot.js";
import { reactWitnessesToDown } from "./witness-reaction.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { riverElevationAt } from "./wild-terrain.js";
import { recoverGraceActive } from "./down-recovery.js";
import { preloadNpcProfiles } from "./npc-profiles.js";
import { formatGameMeters, gameMetersToLi, travelTimePhrase } from "./distance.js";

// ---------- 코어 미러: 수로 그래프·운임·항해·갑판·수적 판단 ----------
const W = (lon, lat) => worldFromLonLat(lon, lat);
const portW = (id) => portWorldPos(portById(id));
const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

function subPolyline(river, a, b) {
  const pts = river.points.map(([lon, lat]) => worldFromLonLat(lon, lat));
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const project = (p) => {
    let best = { s: 0, x: pts[0].x, z: pts[0].z, d: Infinity };
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z;
      const len2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((p.x - pts[i].x) * dx + (p.z - pts[i].z) * dz) / len2));
      const x = pts[i].x + dx * t, z = pts[i].z + dz * t;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best.d) best = { s: cum[i] + Math.sqrt(len2) * t, x, z, d };
    }
    return best;
  };
  const pa = project(a), pb = project(b);
  const [lo, hi] = pa.s <= pb.s ? [pa, pb] : [pb, pa];
  const out = [{ x: lo.x, z: lo.z }];
  for (let i = 0; i < pts.length; i++)
    if (cum[i] > lo.s + 0.01 && cum[i] < hi.s - 0.01) out.push({ ...pts[i] });
  out.push({ x: hi.x, z: hi.z });
  return pa.s <= pb.s ? out : out.reverse();
}

function routeEdges() {
  const janggangHanshu = W(114.3, 30.6), minjiangMouth = W(104.0, 29.3);
  const weiMouth = W(110.2, 34.6), zhenjiangCanal = W(119.45, 31.985);
  return [
    { a: "chengdu", b: "emei", legs: [
      { riverId: "minjiang", from: portW("chengdu"), to: minjiangMouth },
      { riverId: "janggang", from: minjiangMouth, to: portW("emei") } ] },
    { a: "chengdu", b: "chongqing", legs: [
      { riverId: "minjiang", from: portW("chengdu"), to: minjiangMouth },
      { riverId: "janggang", from: minjiangMouth, to: portW("chongqing") } ] },
    { a: "emei", b: "chongqing", legs: [
      { riverId: "janggang", from: portW("emei"), to: portW("chongqing") } ] },
    { a: "chongqing", b: "wuhan", legs: [
      { riverId: "janggang", from: portW("chongqing"), to: portW("wuhan") } ] },
    { a: "wuhan", b: "surochae", legs: [
      { riverId: "janggang", from: portW("wuhan"), to: portW("surochae") } ] },
    { a: "wudang", b: "wuhan", legs: [
      { riverId: "hanshu", from: portW("wudang"), to: janggangHanshu } ] },
    { a: "wudang", b: "surochae", legs: [
      { riverId: "hanshu", from: portW("wudang"), to: janggangHanshu },
      { riverId: "janggang", from: janggangHanshu, to: portW("surochae") } ] },
    { a: "surochae", b: "nanjing", legs: [
      { riverId: "janggang", from: portW("surochae"), to: portW("nanjing") } ] },
    { a: "nanjing", b: "yangzhou", legs: [
      { riverId: "janggang", from: portW("nanjing"), to: zhenjiangCanal },
      { riverId: "grand_canal", from: zhenjiangCanal, to: portW("yangzhou") } ] },
    { a: "nanjing", b: "suzhou", legs: [
      { riverId: "janggang", from: portW("nanjing"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("suzhou") } ] },
    { a: "yangzhou", b: "suzhou", legs: [
      { riverId: "grand_canal", from: portW("yangzhou"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("suzhou") } ] },
    { a: "yangzhou", b: "hangzhou", legs: [
      { riverId: "grand_canal", from: portW("yangzhou"), to: zhenjiangCanal },
      { riverId: "canal", from: zhenjiangCanal, to: portW("hangzhou") } ] },
    { a: "suzhou", b: "hangzhou", legs: [
      { riverId: "canal", from: portW("suzhou"), to: portW("hangzhou") } ] },
    { a: "suzhou", b: "surochae", legs: [
      { riverId: "canal", from: portW("suzhou"), to: zhenjiangCanal },
      { riverId: "janggang", from: zhenjiangCanal, to: portW("surochae") } ] },
    { a: "kaifeng", b: "yangzhou", legs: [
      { riverId: "grand_canal", from: portW("kaifeng"), to: portW("yangzhou") } ] },
    { a: "kaifeng", b: "surochae", legs: [
      { riverId: "grand_canal", from: portW("kaifeng"), to: zhenjiangCanal },
      { riverId: "janggang", from: zhenjiangCanal, to: portW("surochae") } ] },
    { a: "luoyang", b: "kaifeng", legs: [
      { riverId: "huanghe", from: portW("luoyang"), to: portW("kaifeng") } ] },
    { a: "xian", b: "luoyang", legs: [
      { riverId: "wei", from: portW("xian"), to: weiMouth },
      { riverId: "huanghe", from: weiMouth, to: portW("luoyang") } ] },
  ];
}
function edgePath(edge, forward) {
  const legs = forward ? edge.legs : [...edge.legs].reverse();
  const waypoints = [], riverIds = [];
  for (const leg of legs) {
    const river = riverById(leg.riverId);
    const pts = subPolyline(river, forward ? leg.from : leg.to, forward ? leg.to : leg.from);
    for (const p of pts) {
      const last = waypoints[waypoints.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.5) waypoints.push(p);
    }
    if (!riverIds.includes(leg.riverId)) riverIds.push(leg.riverId);
  }
  return { waypoints, riverIds };
}
const pathDistance = (pts) => pts.reduce((d, p, i) =>
  i ? d + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0, 0);
function downstreamRatio(pts) {
  let down = 0, total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const at = riverAtWorld((pts[i].x + pts[i - 1].x) / 2, (pts[i].z + pts[i - 1].z) / 2);
    total += len;
    if ((dx / len) * at.headingX + (dz / len) * at.headingZ > 0) down += len;
  }
  return total > 0 ? down / total : 0.5;
}
export function riverRoutesFrom(fromPortId) {
  const edges = routeEdges();
  const dist = new Map([[fromPortId, 0]]), prev = new Map(), queue = [fromPortId];
  while (queue.length) {
    queue.sort((x, y) => (dist.get(x) ?? Infinity) - (dist.get(y) ?? Infinity));
    const cur = queue.shift();
    for (const e of edges) {
      const forward = e.a === cur;
      if (!forward && e.b !== cur) continue;
      const next = forward ? e.b : e.a;
      const nd = (dist.get(cur) ?? Infinity) + pathDistance(edgePath(e, forward).waypoints);
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd); prev.set(next, { via: cur, edge: e, forward }); queue.push(next);
      }
    }
  }
  const out = [];
  for (const port of GEOGRAPHY.ports) {
    if (port.id === fromPortId || !dist.has(port.id)) continue;
    const chain = [];
    let cur = port.id;
    while (cur !== fromPortId) {
      const p = prev.get(cur);
      if (!p) break;
      chain.unshift({ edge: p.edge, forward: p.forward });
      cur = p.via;
    }
    const waypoints = [], riverIds = [];
    for (const { edge, forward } of chain) {
      const part = edgePath(edge, forward);
      for (const p of part.waypoints) {
        const last = waypoints[waypoints.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.5) waypoints.push(p);
      }
      for (const id of part.riverIds) if (!riverIds.includes(id)) riverIds.push(id);
    }
    out.push({ fromPortId, toPortId: port.id, waypoints,
      distanceMeters: pathDistance(waypoints), riverIds,
      downstreamRatio: downstreamRatio(waypoints) });
  }
  return out.sort((a, b) => a.distanceMeters - b.distanceMeters);
}
export const riverRoute = (from, to) =>
  riverRoutesFrom(from).find((r) => r.toPortId === to) || null;

export const BOAT_BASE_FARE = 8, BOAT_FARE_PER_METER = 0.01375 / 2.8, BOAT_SPEED = 14; // 코어 미러 (1008m/도)
export const BOAT_GAME_MIN_PER_METER = { downstream: 1 / 2.8, upstream: 1.75 / 2.8 };
export function boatFare(route, ctx = {}) {
  let fare = BOAT_BASE_FARE + route.distanceMeters * BOAT_FARE_PER_METER;
  if (ctx.surochaeMember) fare *= 0.5;
  else if ((ctx.credit ?? 0) >= 50) fare *= 0.85;
  return Math.max(5, Math.round(fare));
}
export const boatSpeed = (route) => BOAT_SPEED * (0.82 + 0.36 * route.downstreamRatio);
export function boatGameMinutes(route) {
  const per = BOAT_GAME_MIN_PER_METER.upstream +
    (BOAT_GAME_MIN_PER_METER.downstream - BOAT_GAME_MIN_PER_METER.upstream) *
    route.downstreamRatio;
  return route.distanceMeters * per;
}
export function createVoyage(route, farePaid, startedGameMin, id = "voyage") {
  const start = route.waypoints[0], next = route.waypoints[1] || start;
  return { id, fromPortId: route.fromPortId, toPortId: route.toPortId,
    waypoints: route.waypoints.map((p) => ({ ...p })), riverIds: [...route.riverIds],
    distanceMeters: route.distanceMeters, downstreamRatio: route.downstreamRatio,
    farePaid, worldX: start.x, worldZ: start.z,
    heading: Math.atan2(next.x - start.x, next.z - start.z),
    segIndex: 1, traveledMeters: 0, state: "sailing", startedGameMin,
    nextPirateAtMeters: 130, pirate: null, resume: null,
    anchoredAtHideout: false, pendingChoice: null };
}
export function advanceVoyage(v, dtSec) {
  const out = { movedMeters: 0, dx: 0, dz: 0, arrived: false, gameMinutes: 0 };
  if (v.state !== "sailing" || dtSec <= 0) return out;
  let budget = boatSpeed(v) * dtSec;
  while (budget > 0 && v.segIndex < v.waypoints.length) {
    const target = v.waypoints[v.segIndex];
    const dx = target.x - v.worldX, dz = target.z - v.worldZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) { v.segIndex++; continue; }
    v.heading = Math.atan2(dx, dz);
    const step = Math.min(dist, budget);
    v.worldX += (dx / dist) * step; v.worldZ += (dz / dist) * step;
    out.dx += (dx / dist) * step; out.dz += (dz / dist) * step;
    out.movedMeters += step; v.traveledMeters += step; budget -= step;
    if (step >= dist - 1e-9) v.segIndex++;
  }
  if (v.segIndex >= v.waypoints.length) { v.state = "arrived"; out.arrived = true; }
  const per = BOAT_GAME_MIN_PER_METER.upstream +
    (BOAT_GAME_MIN_PER_METER.downstream - BOAT_GAME_MIN_PER_METER.upstream) *
    v.downstreamRatio;
  out.gameMinutes = out.movedMeters * per;
  return out;
}
export function voyageRemainingMeters(v) {
  let d = 0, px = v.worldX, pz = v.worldZ;
  for (let i = v.segIndex; i < v.waypoints.length; i++) {
    d += Math.hypot(v.waypoints[i].x - px, v.waypoints[i].z - pz);
    px = v.waypoints[i].x; pz = v.waypoints[i].z;
  }
  return d;
}
export const BOAT_DECK = { length: 26, width: 8.4, deckY: 1.25 };
export function deckToWorld(v, side, forward) {
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  return { x: v.worldX + side * cos + forward * sin,
           z: v.worldZ - side * sin + forward * cos };
}
export function worldToDeck(v, x, z) {
  const dx = x - v.worldX, dz = z - v.worldZ;
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  return { side: dx * cos - dz * sin, forward: dx * sin + dz * cos };
}
export function clampToDeck(side, forward) {
  const hw = BOAT_DECK.width / 2 - 0.5, hl = BOAT_DECK.length / 2 - 0.7;
  return { side: Math.max(-hw, Math.min(hw, side)),
           forward: Math.max(-hl, Math.min(hl, forward)) };
}
export function decidePirateAction(p) { // 코어 decidePirateAction 미러
  const advantage = Math.max(-1, Math.min(1,
    Math.log2(Math.max(0.1, p.piratePower) / Math.max(0.1, p.targetPower)) / 2));
  const feared = clamp01(-p.playerStanding / 100);
  const respected = clamp01(p.playerStanding / 100);
  const credit = clamp01(p.playerCredit / 100);
  const down = clamp01(p.membersDownRatio ?? 0);
  const wounded = 1 - clamp01(p.hpRatio ?? 1);
  const escape = clamp01(p.escapeChance ?? 0.8);
  const kin = p.surochaeMember ? 1 : 0;
  const sapaKin = p.sapaFaction ? 0.5 : 0;
  const scores = [
    { action: "demand_toll", score:
      0.55 + p.greed * 0.9 + clamp01(p.cargoValue) * 0.55 +
      advantage * 0.45 + (p.night ? 0.12 : 0) +
      credit * 0.25 + sapaKin * 0.3 -
      feared * 0.55 - down * 0.8 - wounded * 0.4 - kin * 3 },
    { action: "attack", score:
      0.1 + p.bravery * 0.75 + advantage * 1.15 +
      clamp01(p.cargoValue) * 0.35 + (p.night ? 0.18 : 0) -
      p.caution * 0.35 - feared * 0.7 - respected * 0.25 -
      credit * 0.45 - sapaKin * 0.5 - down * 0.9 - wounded * 0.6 - kin * 3 },
    { action: "flee", score:
      0.05 + p.timidity * 0.7 - advantage * 1.05 +
      feared * 0.75 + down * 1.0 + wounded * 0.65 +
      escape * 0.3 - p.greed * 0.25 },
    { action: "ignore", score:
      0.0 + kin * 3 + credit * 0.35 + sapaKin * 0.45 +
      feared * 0.3 - clamp01(p.cargoValue) * 0.3 - p.greed * 0.35 },
  ];
  scores.sort((a, b) => b.score - a.score);
  return { action: scores[0].action, scores,
    tollGold: Math.round(18 + clamp01(p.cargoValue) * 42 + p.greed * 15) };
}
export function pirateEncounterChance(opts) {
  if (opts.surochaeMember) return 0;
  let chance = 0.16 + opts.riverDanger * 0.34 +
    (opts.night ? 0.1 : 0) + clamp01(opts.cargoValue ?? 0.4) * 0.12;
  if ((opts.credit ?? 0) >= 50) chance *= 0.55;
  return Math.max(0, Math.min(0.75, chance));
}
export function pirateHideoutPoint(x, z, rand = Math.random) {
  const at = riverAtWorld(x, z);
  const side = rand() < 0.5 ? -1 : 1;
  const px = at.headingZ * side, pz = -at.headingX * side;
  const out = at.widthMeters / 2 + 38 + rand() * 42;
  const along = (rand() - 0.5) * 90;
  return { x: at.centerX + px * out + at.headingX * along,
           z: at.centerZ + pz * out + at.headingZ * along };
}
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export function sanitizeVoyage(raw) { // 코어 sanitizeVoyage 미러
  if (!isObj(raw)) return null;
  const from = typeof raw.fromPortId === "string" ? portById(raw.fromPortId) : undefined;
  const to = typeof raw.toPortId === "string" ? portById(raw.toPortId) : undefined;
  if (!from || !to) return null;
  if (!Array.isArray(raw.waypoints) || raw.waypoints.length < 2) return null;
  const waypoints = [];
  for (const p of raw.waypoints) {
    if (!isObj(p) || !isNum(p.x) || !isNum(p.z)) return null;
    waypoints.push({ x: p.x, z: p.z });
  }
  if (!isNum(raw.worldX) || !isNum(raw.worldZ) || !isNum(raw.heading)) return null;
  const state = ["sailing", "halted", "anchored", "arrived"].includes(String(raw.state))
    ? raw.state : "sailing";
  if (state === "arrived") return null;
  const segIndex = isNum(raw.segIndex)
    ? Math.max(1, Math.min(waypoints.length - 1, Math.floor(raw.segIndex))) : 1;
  let pirate = null;
  if (isObj(raw.pirate) && isNum(raw.pirate.hideoutX) && isNum(raw.pirate.hideoutZ) &&
      Array.isArray(raw.pirate.members)) {
    const members = [];
    for (const m of raw.pirate.members) {
      if (!isObj(m) || !isNum(m.hp) || !isNum(m.maxHp)) continue;
      members.push({ hp: m.hp, maxHp: m.maxHp, down: !!m.down, chief: !!m.chief });
    }
    if (members.length) pirate = {
      state: ["approaching", "demanding", "fighting", "fleeing", "surrendered", "resolved"]
        .includes(String(raw.pirate.state)) ? raw.pirate.state : "demanding",
      tollGold: isNum(raw.pirate.tollGold) ? raw.pirate.tollGold : 25,
      members, hideoutX: raw.pirate.hideoutX, hideoutZ: raw.pirate.hideoutZ,
      hideoutRevealed: !!raw.pirate.hideoutRevealed,
      decision: typeof raw.pirate.decision === "string" ? raw.pirate.decision : null,
      outcome: typeof raw.pirate.outcome === "string" ? raw.pirate.outcome : null,
    };
  }
  let resume = null;
  if (isObj(raw.resume) && Array.isArray(raw.resume.waypoints) &&
      typeof raw.resume.toPortId === "string" && portById(raw.resume.toPortId)) {
    const pts = [];
    let ok = true;
    for (const p of raw.resume.waypoints) {
      if (!isObj(p) || !isNum(p.x) || !isNum(p.z)) { ok = false; break; }
      pts.push({ x: p.x, z: p.z });
    }
    if (ok && pts.length >= 2) resume = { waypoints: pts,
      segIndex: isNum(raw.resume.segIndex)
        ? Math.max(1, Math.min(pts.length - 1, Math.floor(raw.resume.segIndex))) : 1,
      toPortId: raw.resume.toPortId };
  }
  return { id: typeof raw.id === "string" ? raw.id : "voyage",
    fromPortId: from.id, toPortId: to.id, waypoints,
    riverIds: Array.isArray(raw.riverIds)
      ? raw.riverIds.filter((x) => typeof x === "string") : [],
    distanceMeters: isNum(raw.distanceMeters) ? raw.distanceMeters : pathDistance(waypoints),
    downstreamRatio: isNum(raw.downstreamRatio)
      ? Math.max(0, Math.min(1, raw.downstreamRatio)) : 0.5,
    farePaid: isNum(raw.farePaid) ? raw.farePaid : 0,
    worldX: raw.worldX, worldZ: raw.worldZ, heading: raw.heading, segIndex,
    traveledMeters: isNum(raw.traveledMeters) ? raw.traveledMeters : 0,
    state: state === "halted" && !pirate ? "sailing" : state,
    startedGameMin: isNum(raw.startedGameMin) ? raw.startedGameMin : 0,
    nextPirateAtMeters: isNum(raw.nextPirateAtMeters) ? raw.nextPirateAtMeters : 200,
    pirate, resume, anchoredAtHideout: !!raw.anchoredAtHideout,
    pendingChoice: typeof raw.pendingChoice === "string" ? raw.pendingChoice
      : pirate && (pirate.state === "resolved" || pirate.state === "fleeing")
        ? "chase_hideout" : null };
}
export function sanitizeRiverHideouts(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw))
    if (isObj(v) && isNum(v.x) && isNum(v.z))
      out[k] = { x: v.x, z: v.z, revealed: !!v.revealed, looted: !!v.looted };
  return out;
}

// ---------- 런타임: 배·선원·승객·수적·수채 ----------
let boatGroup = null, pirateBoatGroup = null, hideoutGroup = null;
let pirateApproachT = 0, pirateDecideT = 0, kinGreeted = false;
// 격퇴 뒤 선택 메뉴가 닫혔거나 세이브 복원으로 메뉴가 사라져도 배가
// 영원히 멈춰 있지 않게 하는 재개 타이머 (updateBoatVoyage). 메뉴가 열려
// 있는 동안은 sim이 멈춰 타이머도 흐르지 않는다.
let haltedChoiceT = 0, surrenderT = 0, demandMenuT = 0;
const hideoutKey = (x, z) => `${Math.round(x)},${Math.round(z)}`;
export const isAboard = () => !!S.boatVoyage && S.boatVoyage.state !== "anchored";
export const surochaeMember = () => {
  const a = affiliation();
  return a.sectId === "surochae" || a.originId === "origin_surochae";
};
const fareCtx = () => ({ surochaeMember: surochaeMember(), credit: S.player.credit });
const portName = (id) => (portById(id) || {}).name || id;
const hubName = (id) => (locationById(id) || {}).name || id;
const nightNow = () => { const h = (S.gameMin % 1440) / 60; return h >= 19 || h < 5; };

/** 나루터 거점에 뱃사공이 없으면 세운다 (항주·개봉·소주·수로채는 기존 뱃사공). */
export function spawnPortBoatman(locId) {
  const port = portAtHub(locId);
  if (!port || S.wilderness) return null;
  if (S.npcs.some((n) => n.job === "boatman" && n.active)) return null;
  const loc = locationById(locId);
  const layout = hubLayoutOf(locId);
  const tp = (layout && layout.travelPoint) || (loc && loc.travelPoint) || { x: 0, z: 20 };
  const npc = makeNpc(`port_boatman_${port.id}`, "나루터 뱃사공", tp.x + 3.5, tp.z,
    0x4a6a7a, `${port.name}에서 큰 배를 띄우오. 강 따라 가면 길보다 빠르지요.`, "commoner", 0);
  npc.job = "boatman";
  npc.wanderRadius = 1.2;
  return npc;
}

/** 뱃사공 메뉴: 목적지·운임·소요 시간을 보여주고 승선한다. */
export function portBoatmanMenuOptions(npc) {
  if (S.wilderness || isAboard()) return [];
  const port = portAtHub(S.locationId);
  if (!port || npc.job !== "boatman") return [];
  const routes = riverRoutesFrom(port.id);
  return [{
    label: `⛵ 배편 타기 (${port.name} · 목적지 ${routes.length}곳)`,
    fn: () => {
      const opts = routes.map((route) => {
        const dest = portById(route.toPortId);
        const fare = boatFare(route, fareCtx());
        const hours = Math.round(boatGameMinutes(route) / 60);
        const rivers = route.riverIds.map((id) => riverById(id).name).join("→");
        return { label: `⛵ ${dest.name} (${hubName(dest.hubId)}) · ${fare}냥 · 약 ${hours}시간 · ${rivers}`,
          fn: () => showMenu(
            `${npc.name}: “${dest.name}까지 ${fare}냥이오. 강 따라 약 ${hours}시간, ` +
            `갑판에서 쉬어도 되고 수적이 붙을 수도 있소.${surochaeMember() ? " 수로채 식구라 반값이오." : ""}”`,
            [{ label: `운임 ${fare}냥 내고 승선한다`,
               fn: () => startVoyage(port.id, route.toPortId) }]) };
      });
      showMenu(`${npc.name}: “어디로 가시오? 큰 배라 갑판에서 걸어 다닐 수 있소.”`, opts);
    },
  }];
}

function buildBoatMesh(small = false) {
  const g = new THREE.Group();
  g.userData.occluderGroup = true;
  const saved = M.chunkGroup; M.chunkGroup = g;
  // 객선은 갑판 26×8.4m, 선체 약 29×9.3m의 큰 배다 (2026-12-28 확대:
  // 17m 갑판은 선원·승객·수적이 몰리면 사람 키에 비해 너무 작아 보였다).
  // 수적 배도 그보다 작을 뿐 16.5m급으로 함께 키웠다.
  const L = small ? 16.5 : BOAT_DECK.length + 3, Wd = small ? 5.8 : BOAT_DECK.width + 0.9;
  const hull = box(Wd, 1.5, L, small ? 0x4a3a3a : 0x7a5230, 0, 0.72, 0, g, "wood");
  hull.userData.boatHull = true;
  const bow = box(Wd * 0.7, 1.35, 3.8, small ? 0x4a3a3a : 0x8a6238, 0, 0.95, L / 2 + 1.3, g, "wood");
  bow.rotation.x = -0.3;
  const stern = box(Wd * 0.82, 1.2, 2.6, small ? 0x4a3a3a : 0x8a6238, 0, 0.9, -L / 2 - 0.7, g, "wood");
  stern.rotation.x = 0.22;
  box(Wd - 0.8, 0.2, L - 2.2, 0xa8825a, 0, BOAT_DECK.deckY - 0.1, 0, g, "wood"); // 갑판
  for (const side of [-1, 1]) { // 난간 + 기둥
    box(0.18, 0.55, L - 2.0, 0x6a4f30, side * (Wd / 2 - 0.28), BOAT_DECK.deckY + 0.5, 0, g, "wood");
    for (let i = -3; i <= 3; i++)
      box(0.16, 0.85, 0.16, 0x5f4630, side * (Wd / 2 - 0.28),
        BOAT_DECK.deckY + 0.42, i * (L / 7.5), g, "wood");
  }
  if (!small) { // 선실(객실) + 돛대·돛 + 짐짝
    tagOccluderMesh(box(5.4, 2.4, 7.6, 0x9a8266, 0,
      BOAT_DECK.deckY + 1.2, -5.6, g, "wood"), "shell"); // 선실 벽
    const roof = box(6.1, 0.26, 8.5, 0x4a4a55, 0, BOAT_DECK.deckY + 2.55, -5.6, g, "roof");
    tagOccluderMesh(roof, "shell");
    roof.rotation.x = 0.07;
    cyl(0.13, 0.17, 9.2, 0x5f4630, 0, BOAT_DECK.deckY + 4.6, 4.2, g, 8, "wood");
    const sail = box(0.08, 4.8, 4.4, 0xe8dcc0, 0, BOAT_DECK.deckY + 5.4, 4.2, g, "cloth");
    sail.rotation.y = 0.12;
    cyl(0.1, 0.13, 7.0, 0x5f4630, 0, BOAT_DECK.deckY + 3.5, -11.2, g, 8, "wood");
    const sail2 = box(0.08, 3.4, 3.2, 0xdccfb2, 0, BOAT_DECK.deckY + 4.2, -11.2, g, "cloth");
    sail2.rotation.y = -0.08;
    box(1.5, 1.1, 1.2, 0xa8885e, -2.7, BOAT_DECK.deckY + 0.55, 8.6, g, "wood"); // 짐짝
    box(1.2, 0.9, 1.1, 0xc2a878, 2.8, BOAT_DECK.deckY + 0.45, 7.2, g, "cloth");
    box(1.3, 0.95, 1.1, 0xa8885e, 2.9, BOAT_DECK.deckY + 0.48, -0.6, g, "wood");
    const lb = label("강호행 객선", "#ffe9b8");
    lb.position.set(0, BOAT_DECK.deckY + 8.2, 0); lb.scale.set(4.6, 1.15, 1);
    g.add(lb);
  } else {
    cyl(0.1, 0.14, 6.6, 0x3a2e26, 0, BOAT_DECK.deckY + 3.3, 1.2, g, 8, "wood");
    const sail = box(0.08, 3.4, 3.0, 0x6a5a4a, 0, BOAT_DECK.deckY + 4.0, 1.2, g, "cloth");
    sail.rotation.y = -0.2;
    const lb = label("수적 배", "#ffb8a8");
    lb.position.set(0, BOAT_DECK.deckY + 6.2, 0); lb.scale.set(3.2, 0.8, 1);
    g.add(lb);
  }
  // 선체·갑판·난간·돛·짐·이름표는 불투명, 선실 벽·지붕만 가림 대상
  g.traverse((o) => {
    if (o.isMesh && !o.userData.occluderShell) tagOccluderMesh(o, "never");
  });
  M.chunkGroup = saved;
  return g;
}

function localOfWorld(wx, wz) {
  const w = S.wilderness;
  return { x: wx - w.worldX0, z: wz - w.worldZ0 };
}
function boatSurfaceY(wx, wz) {
  const s = riverElevationAt(wx, wz);
  return s ? s.elev + 0.06 : 0;
}
function currentDeckY() {
  const v = S.boatVoyage, w = S.wilderness;
  return v && w ? boatSurfaceY(v.worldX, v.worldZ) + BOAT_DECK.deckY : BOAT_DECK.deckY;
}
function syncBoatMesh() {
  const v = S.boatVoyage;
  if (!v || !boatGroup || !S.wilderness) return;
  const at = localOfWorld(v.worldX, v.worldZ);
  boatGroup.position.set(at.x, boatSurfaceY(v.worldX, v.worldZ), at.z);
  boatGroup.rotation.y = v.heading;
}
function spawnBoatNpcs() {
  const v = S.boatVoyage;
  if (!v || !S.wilderness) return;
  const defs = [
    { id: "boat_boatman", name: "뱃사공", job: "boatman", role: "commoner",
      color: 0x4a6a7a, side: 0, forward: 10.8,
      line: "물살이 좋소. 갑판에서 쉬시오, 수적이 붙으면 내가 소리치리다." },
    { id: "boat_sailor", name: "선원", job: "porter", role: "commoner",
      color: 0x7a7a6a, side: -2.8, forward: 6.8,
      line: "돛줄을 단단히 묶었소. 강바람이 시원하구려." },
    { id: "boat_merchant", name: "승객 상인", job: "merchant", role: "commoner",
      color: 0x8a6a3a, side: 2.5, forward: 1.2,
      line: "표물 실은 배보다 객선이 빠르지요. 요기나 하시겠소?" },
    { id: "boat_traveler", name: "승객 여행객", job: "traveler", role: "martial",
      color: 0xd8d2c4, side: -2.6, forward: 2.4,
      line: "강 위에서 운기하면 마음이 맑아지오. 한 수 겨뤄도 좋고." },
  ];
  for (const d of defs) {
    if (S.npcs.some((n) => n.id === d.id)) continue;
    const at = deckToWorld(v, d.side, d.forward);
    const local = localOfWorld(at.x, at.z);
    const npc = makeNpc(d.id, d.name, local.x, local.z, d.color, d.line, d.role,
      currentDeckY());
    npc.job = d.job;
    npc.onBoat = true;
    npc.deckSide = d.side; npc.deckForward = d.forward;
    npc.wanderRadius = 0; npc.route = null; npc.schedule = null;
    npc.home.copy(npc.pos);
  }
  collectOccluders();
}
function ensureBoatMeshes() {
  if (!M.chunkGroup) return;
  if (!boatGroup || !boatGroup.parent) {
    boatGroup = buildBoatMesh(false);
    M.chunkGroup.add(boatGroup);
  }
  syncBoatMesh();
  spawnBoatNpcs();
}

/** 승선: 운임을 내고 야외(강) 씬으로 전환해 갑판에 선다. */
export function startVoyage(fromPortId, toPortId) {
  const p = S.player;
  const route = riverRoute(fromPortId, toPortId);
  if (!route) { toast("그곳으로 가는 배편이 없소."); return false; }
  const fare = boatFare(route, fareCtx());
  if (p.gold < fare) {
    toast(`뱃사공: “운임 ${fare}냥이 없으면 배를 띄울 수 없소.” (금화 부족)`, 3600);
    return false;
  }
  p.gold -= fare;
  if (S.horse.mounted) S.horse.mounted = false;
  // 소유 말은 배에 못 오른다: 출발 거점 마구간에 맡기고, 도착지 역참에서
  // 탁송으로 불러온다 (horse.js). 대여 말도 나루터 마구간행.
  const ownHorse = ownedHorse();
  let horseNote = "";
  if (horsePresent(ownHorse)) {
    setHorseMode(ownHorse, "stabled", null, S.locationId);
    horseNote = ` ${ownHorse.name}은(는) 나루터 마구간에 맡겼다. 도착지 역참에서 탁송으로 부르자.`;
  } else if (S.horse.rented) horseNote = " 대여 말은 나루터 마구간에 맡겼다.";
  S.boatVoyage = createVoyage(route, fare, S.gameMin,
    `voyage_${Math.round(S.gameMin)}_${fromPortId}_${toPortId}`);
  { const destHub = portById(toPortId)?.hubId; if (destHub) preloadNpcProfiles(destHub); } // 도착 거점 프로필 선로딩
  kinGreeted = false;
  // 거점 경계를 나간 것과 같은 야외 전환을 쓰되, 위치는 나루터 강 위로 잡는다.
  enterWilderness(0, 1);
  const v = S.boatVoyage, w = S.wilderness;
  w.worldX = v.worldX; w.worldZ = v.worldZ;
  w.travelMeters = 100; // 출발 거점 즉시 재입장 방지 (항해 중 도착 판정은 river가 담당)
  w.chunkCx = null; w.chunkCz = null;
  const deck = deckToWorld(v, 0, 3.2);
  const local = localOfWorld(deck.x, deck.z);
  p.pos.set(local.x, currentDeckY(), local.z);
  p.vy = 0; p.meditating = false;
  updateWildChunks();
  updateHubPreviews();
  ensureBoatMeshes();
  const dest = portById(toPortId);
  toast(`⛵ ${portName(fromPortId)}에서 배에 올랐다. ${dest.name}(${hubName(dest.hubId)})까지 ` +
    `운임 ${fare}냥, 약 ${Math.round(boatGameMinutes(route) / 60)}시간 항해다.${horseNote} ` +
    `갑판을 걸어 다니며 쉬자. (뱃사공에게 항해 정보)`, 5600);
  updateHud();
  return true;
}

const PORT_ARRIVAL_LOCAL = { // 소주는 운하 서쪽 물가 다리 옆 나루터 (레이아웃 도시)
  hangzhou: { x: 140, z: 28 }, kaifeng: { x: -103.6, z: 56 },
  suzhou: { x: 82.6, z: 16.8 }, surochae: { x: 8.4, z: 2.8 },
};
function arriveAtPort() {
  const v = S.boatVoyage;
  const dest = portById(v.toPortId);
  const hours = Math.max(1, Math.round((S.gameMin - v.startedGameMin) / 60));
  S.boatVoyage = null;
  boatGroup = null; pirateBoatGroup = null; hideoutGroup = null;
  loadLocation(dest.hubId, "travel", PORT_ARRIVAL_LOCAL[dest.id] || null);
  toast(`🏮 ${dest.name}에 닿았다. ${hubName(dest.hubId)}이다. 항해 약 ${hours}시간, ` +
    `운임 ${v.farePaid}냥이었다.`, 5200);
  updateHud();
}

/** 갑판 밖으로 나가지 않게 플레이어를 난간 안에 붙잡는다 (sim에서 호출). */
export function clampPlayerToDeck() {
  const v = S.boatVoyage, p = S.player;
  if (!v || !isAboard() || !S.wilderness) return;
  const wx = p.pos.x + S.wilderness.worldX0, wz = p.pos.z + S.wilderness.worldZ0;
  const d = worldToDeck(v, wx, wz);
  const c = clampToDeck(d.side, d.forward);
  if (c.side !== d.side || c.forward !== d.forward) {
    const at = deckToWorld(v, c.side, c.forward);
    const local = localOfWorld(at.x, at.z);
    p.pos.x = local.x; p.pos.z = local.z;
  }
  const deckY = currentDeckY();
  if (p.vy <= 0 && p.pos.y < deckY) {
    p.pos.y = deckY; p.vy = 0; p.airPeakY = null;
  }
}

/** 갑판 위 NPC가 전투 이동으로 갑판 아래로 꺼지지 않게 붙잡는다 (sim에서 호출). */
export function keepNpcOnDeck(n) {
  if (!n.onBoat || n.downed || n.dead) return;
  n.pos.y = currentDeckY();
  n.mesh.group.position.copy(n.pos);
}
function carryDeckNpcs(dx, dz) {
  for (const n of S.npcs) {
    if (!n.onBoat || n.dead) continue;
    n.pos.x += dx; n.pos.z += dz;
    if (!n.downed) n.pos.y = currentDeckY();
    n.home.copy(n.pos);
    n.mesh.group.position.copy(n.pos);
  }
}

// ---------- 수적 ----------
function piratePerception(extra = {}) {
  const v = S.boatVoyage, pirate = v.pirate;
  const alive = pirate.members.filter((m) => !m.down);
  const piratePower = alive.reduce((sum, m) => sum + powerOf({
    maxHp: m.maxHp, hp: m.hp, damage: m.chief ? 8 : 6, martial: true }), 0);
  const crewPower = S.npcs.filter((n) => n.onBoat && !n.dead && !n.downed &&
      (n.id === "boat_boatman" || n.id === "boat_sailor"))
    .reduce((sum, n) => sum + npcPower(n), 0);
  const chief = personalityFor(`${v.id}_pirate_chief`, "bandit_chief", {}, "sapa");
  return {
    piratePower, targetPower: currentPlayerPower() + crewPower,
    greed: chief.greed, bravery: chief.bravery, timidity: chief.timidity,
    caution: chief.caution,
    cargoValue: clamp01(v.farePaid / 80),
    playerStanding: S.player.standing, playerCredit: S.player.credit,
    surochaeMember: surochaeMember(), sapaFaction: S.faction === "sapa",
    night: nightNow(), escapeChance: 0.9,
    membersDownRatio: pirate.members.filter((m) => m.down).length /
      Math.max(1, pirate.members.length),
    hpRatio: alive.length
      ? alive.reduce((s, m) => s + m.hp / m.maxHp, 0) / alive.length : 0,
    ...extra,
  };
}

export function forcePirateEncounter() { // 하네스/디버그: 수적 조우를 지금 일으킨다
  const v = S.boatVoyage;
  if (!v || v.pirate || v.state !== "sailing") return false;
  spawnPirateEncounter();
  return true;
}
function spawnPirateEncounter() {
  const v = S.boatVoyage;
  const hideout = pirateHideoutPoint(v.worldX, v.worldZ);
  v.pirate = {
    state: "approaching", tollGold: 25,
    members: [
      { hp: 80, maxHp: 80, down: false, chief: true },
      { hp: 60, maxHp: 60, down: false, chief: false },
      { hp: 60, maxHp: 60, down: false, chief: false },
    ],
    hideoutX: hideout.x, hideoutZ: hideout.z,
    hideoutRevealed: false, decision: null, outcome: null,
  };
  v.state = "halted";
  pirateApproachT = 3.2;
  if (!pirateBoatGroup || !pirateBoatGroup.parent) {
    pirateBoatGroup = buildBoatMesh(true);
    M.chunkGroup.add(pirateBoatGroup);
  }
  toast("⚔ 강 건너에서 작은 배가 빠르게 붙어 온다… 수적이다! 뱃사공이 돛을 내린다.", 4600);
}
function syncPirateBoat(sideOffset, forwardOffset) {
  const v = S.boatVoyage;
  if (!v || !pirateBoatGroup || !S.wilderness) return;
  const at = deckToWorld(v, sideOffset, forwardOffset);
  const local = localOfWorld(at.x, at.z);
  pirateBoatGroup.position.set(local.x, boatSurfaceY(v.worldX, v.worldZ), local.z);
  pirateBoatGroup.rotation.y = v.heading;
}
function pirateDecisionNow() {
  const v = S.boatVoyage, pirate = v.pirate;
  const decision = decidePirateAction(piratePerception());
  pirate.decision = decision.action;
  pirate.tollGold = decision.tollGold;
  if (decision.action === "flee" || decision.action === "ignore") {
    pirate.state = "fleeing";
    pirate.hideoutRevealed = true;
    revealHideout();
    toast(decision.action === "ignore"
      ? "🏴 수적 배가 깃발을 보고는 슬그머니 물러간다. 수채 쪽으로 사라진다."
      : "🏃 수적들이 상대가 만만치 않음을 알고 수채 쪽으로 달아난다! 수채 위치가 드러났다.", 5000);
    offerChaseOrContinue();
  } else if (decision.action === "attack") {
    toast("⚔ 수적 두목: “말은 필요 없다! 배를 대고 짐을 내놔라!” 수적들이 갑판으로 뛰어든다!", 4600);
    startPirateFight();
  } else {
    pirate.state = "demanding";
    v.pendingChoice = "pirate_demand";
    showPirateDemandMenu();
  }
}
function showPirateDemandMenu() {
  const v = S.boatVoyage, pirate = v.pirate, p = S.player;
  const toll = pirate.tollGold;
  const opts = [
    { label: `💰 통행료 ${toll}냥을 낸다`, fn: () => offerPirateToll(toll, 0.9) },
  ];
  if (surochaeMember() || S.faction === "sapa" || p.credit >= 50)
    opts.push({ label: "🤝 수로의 법을 아는 사이요 (신용으로 통과)",
      fn: () => offerPirateToll(0, 0.7 + p.credit / 300, true) });
  opts.push({ label: "⚔ 거부하고 갑판에서 싸운다", fn: () => {
    toast("⚔ 수적들이 갑판으로 뛰어든다!", 3200);
    startPirateFight();
  } });
  opts.push({ label: "⛵ 돛을 올리고 달아난다 (물살 승부)", fn: () => fleeByBoat() });
  showMenu(`🏴 수적 두목: “이 물길은 우리 수채 땅이다. 통행료 ${toll}냥을 내놔라!”`, opts,
    { label: "✕ 취소하고 달아난다", fn: () => fleeByBoat() });
}
function offerPirateToll(amount, negotiationValue, creditOffer = false) {
  const v = S.boatVoyage, pirate = v.pirate, p = S.player;
  if (!creditOffer && p.gold < amount) {
    toast("수적 두목: “돈이 없으면 몸으로 때워라!”", 3200);
    startPirateFight();
    return;
  }
  // 흥정 결과도 유틸리티 판단으로 정한다 (탐욕·우세하면 더 요구, 원한 깊으면 습격)
  const decision = decidePirateAction(piratePerception({
    cargoValue: clamp01(negotiationValue),
  }));
  if (decision.action === "demand_toll" && !pirate.tollRaised && !creditOffer) {
    pirate.tollRaised = true;
    pirate.tollGold = amount + 15;
    toast(`수적 두목: “그걸로는 모자라오. ${pirate.tollGold}냥은 내놔야 지나가오!”`, 4200);
    showPirateDemandMenu();
    return;
  }
  if (decision.action === "attack" && negotiationValue < 0.8) {
    toast("수적 두목: “돈으로 때울 생각 마라!”", 3200);
    startPirateFight();
    return;
  }
  if (!creditOffer) p.gold -= amount;
  pirate.state = "resolved";
  pirate.outcome = creditOffer ? "credit" : "paid";
  pirate.hideoutRevealed = true;
  revealHideout();
  v.pendingChoice = null;
  toast(creditOffer
    ? "수적 두목: “신용 있는 분이셨군. 지나가시오.” 수적 배가 물러간다."
    : `수로의 법대로 통행료 ${amount}냥을 냈다. 수적 배가 수채 쪽으로 물러간다.`, 4600);
  offerChaseOrContinue();
}
function fleeByBoat() {
  const v = S.boatVoyage, pirate = v.pirate;
  const chance = 0.45 + v.downstreamRatio * 0.25;
  if (Math.random() < chance) {
    pirate.state = "fleeing";
    pirate.outcome = "outran";
    pirate.hideoutRevealed = true;
    revealHideout();
    toast("⛵ 물살을 타고 수적 배를 따돌렸다! 수채 쪽으로 사라지는 게 보인다.", 4600);
    offerChaseOrContinue();
  } else {
    S.player.hp = Math.max(1, S.player.hp - 5);
    toast("🏹 수적의 화살이 갑판에 박힌다! 체력 -5. 배가 붙잡혔다!", 4200);
    startPirateFight();
  }
}
function startPirateFight() {
  const v = S.boatVoyage, pirate = v.pirate;
  pirate.state = "fighting";
  v.pendingChoice = null;
  pirateDecideT = 2.5;
  const spots = [[2.7, 8.2], [-2.7, 5.4], [2.4, 2.2]];
  pirate.members.forEach((m, i) => {
    if (m.down) return;
    const id = `pirate_${i}`;
    let npc = S.npcs.find((n) => n.id === id);
    const at = deckToWorld(v, spots[i][0], spots[i][1]);
    const local = localOfWorld(at.x, at.z);
    if (!npc) {
      npc = makeNpc(id, m.chief ? "수적 두목" : "수적", local.x, local.z,
        m.chief ? 0x5a2a2a : 0x3d3833,
        m.chief ? "이 물길에서는 우리 법이 통한다!" : "짐을 내놔라!", "bandit",
        currentDeckY());
      npc.job = m.chief ? "bandit_chief" : "bandit";
      npc.maxHp = m.maxHp; npc.hp = m.hp;
      npc.dmg = m.chief ? 8 : 6;
      npc.aggressor = true;
      npc.wanderRadius = 0; npc.route = null; npc.schedule = null;
    }
    npc.onBoat = true;
    npc.pirateIdx = i;
    npc.pos.set(local.x, currentDeckY(), local.z);
    npc.home.copy(npc.pos);
    npc.mesh.group.position.copy(npc.pos);
    npc.hostileT = 30;
    npc.active = true;
  });
  collectOccluders();
}
function revealHideout() {
  const pirate = S.boatVoyage.pirate;
  S.riverHideouts = S.riverHideouts || {};
  const key = hideoutKey(pirate.hideoutX, pirate.hideoutZ);
  if (!S.riverHideouts[key])
    S.riverHideouts[key] = { x: pirate.hideoutX, z: pirate.hideoutZ,
      revealed: true, looted: false };
  else S.riverHideouts[key].revealed = true;
}
function offerChaseOrContinue() {
  const v = S.boatVoyage;
  v.pendingChoice = "chase_hideout";
  showMenu("뱃사공: “수채가 어디인지 봤소. 쫓아가 소탕하시겠소, 그냥 항해를 계속하시겠소?”", [
    { label: "🏴 수채를 쫓아가 소탕한다", fn: () => chaseHideout() },
    { label: "⛵ 항해를 계속한다", fn: () => resumeSailing("배가 다시 물살을 탄다.") },
  ], { label: "✕ 취소하고 항해 계속", fn: () => resumeSailing("배가 다시 물살을 탄다.") });
}
function resumeSailing(msg) {
  const v = S.boatVoyage;
  if (pirateBoatGroup) { pirateBoatGroup.visible = false; }
  // 갑판에 남은 수적(쓰러진 자 포함)은 배에서 내린 것으로 정리한다.
  // 그대로 두면 항해 내내 갑판에 실려 가다 정신을 차리고 다시 덤빈다.
  for (const n of S.npcs) if (n.pirateIdx !== undefined) {
    n.onBoat = false; n.hostileT = 0; n.surrendered = false;
    if (!n.downed && !n.dead) n.fleeT = Math.max(n.fleeT || 0, 6);
  }
  v.pirate = null;
  v.pendingChoice = null;
  v.state = "sailing";
  haltedChoiceT = 0; surrenderT = 0; demandMenuT = 0;
  if (msg) toast(msg, 3600);
}
/** 항복 수락 (메뉴/자동 공통): 장물 회수 후 추격 선택으로. */
function acceptPirateSurrender() {
  const v = S.boatVoyage, p = S.player;
  if (!v || !v.pirate || v.pirate.state !== "surrendered") return;
  p.gold += 35;
  p.standing = clampStanding(p.standing + 6);
  for (const n of S.npcs) if (n.pirateIdx !== undefined) {
    n.surrendered = false; n.hostileT = 0; n.fleeT = 6; n.onBoat = false;
  }
  v.pirate.state = "resolved";
  v.pirate.outcome = "surrendered";
  v.pirate.hideoutRevealed = true;
  revealHideout();
  surrenderT = 0;
  toast("수적들의 항복을 받고 장물 35냥을 회수했다. 평판 +6. 수채 위치도 불었다.", 5000);
  checkTitleChange();
  offerChaseOrContinue();
}
function chaseHideout() {
  const v = S.boatVoyage, pirate = v.pirate;
  if (!v.resume)
    v.resume = { waypoints: v.waypoints, segIndex: v.segIndex, toPortId: v.toPortId };
  // 수채 앞 물가까지 짧게 항해해 정박한다
  const at = riverAtWorld(pirate.hideoutX, pirate.hideoutZ);
  const dock = { x: at.centerX, z: at.centerZ };
  v.waypoints = [{ x: v.worldX, z: v.worldZ }, dock];
  v.segIndex = 1;
  v.state = "sailing";
  v.pendingChoice = null;
  if (pirateBoatGroup) pirateBoatGroup.visible = false;
  toast("⛵ 뱃사공이 수채 앞 물가로 배를 댄다. 내려서 소탕하자.", 4600);
}
function anchorAtHideout() {
  const v = S.boatVoyage, pirate = v.pirate;
  v.state = "anchored";
  v.anchoredAtHideout = true;
  // 플레이어는 물가로 내린다. 이후 야외 이동은 평소대로다.
  const bank = { x: (v.worldX + pirate.hideoutX) / 2, z: (v.worldZ + pirate.hideoutZ) / 2 };
  const local = localOfWorld(bank.x, bank.z);
  S.player.pos.set(local.x, 0, local.z);
  S.player.vy = 0;
  if (S.wilderness) {
    S.wilderness.worldX = bank.x; S.wilderness.worldZ = bank.z;
    S.wilderness.travelMeters = Math.max(S.wilderness.travelMeters, 100);
    S.wilderness.chunkCx = null; S.wilderness.chunkCz = null;
  }
  updateWildChunks();
  spawnHideoutCamp();
  toast("🏴 수채 앞에 정박했다. 목책과 장물 상자가 보인다. 소탕하고 뱃사공에게 돌아오자.", 5200);
}
function spawnHideoutCamp() {
  const v = S.boatVoyage;
  if (!v || !v.pirate || !S.wilderness) return;
  const pirate = v.pirate;
  const key = hideoutKey(pirate.hideoutX, pirate.hideoutZ);
  const record = (S.riverHideouts || {})[key];
  if (!hideoutGroup || !hideoutGroup.parent) {
    hideoutGroup = new THREE.Group();
    hideoutGroup.userData.occluderGroup = true;
    const saved = M.chunkGroup; M.chunkGroup = hideoutGroup;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      if (Math.abs(a - Math.PI * 0.5) < 0.3) continue;
      tagOccluderMesh(cyl(0.09, 0.11, 2.6, 0x6a5138,
        Math.cos(a) * 9, 1.3, Math.sin(a) * 9, hideoutGroup, 7, "wood"), "shell");
    }
    tagOccluderMesh(box(3.6, 1.9, 3.0, 0x9a8a6a, 3.5, 0.95, -3.5,
      hideoutGroup, "cloth"), "shell");
    tagOccluderMesh(box(3.0, 1.6, 2.6, 0x8a7a5e, -3.5, 0.8, 3.5,
      hideoutGroup, "cloth"), "shell");
    tagOccluderMesh(box(1.1, 0.8, 0.9, 0x7a5230, 0, 0.4, 0,
      hideoutGroup, "wood"), "never"); // 장물 상자
    tagOccluderMesh(box(0.9, 0.6, 0.8, 0xc2a878, 1.3, 0.3, 0.6,
      hideoutGroup, "cloth"), "never");
    const lb = label("수로채 수채", "#ffb8a8");
    lb.position.y = 5.2; lb.scale.set(3.0, 0.75, 1);
    tagOccluder(lb, "never"); hideoutGroup.add(lb);
    M.chunkGroup = saved;
    M.chunkGroup.add(hideoutGroup);
  }
  const local = localOfWorld(pirate.hideoutX, pirate.hideoutZ);
  hideoutGroup.position.set(local.x, riverElevationAt(pirate.hideoutX, pirate.hideoutZ)?.elev ?? 0, local.z);
  if (record && record.looted) return;
  const guards = [
    { id: "hideout_chief", name: "수채 두목", job: "bandit_chief", dx: 0, dz: 2.5, hp: 80, dmg: 8 },
    { id: "hideout_guard1", name: "수채 졸개", job: "bandit", dx: -3.4, dz: -1, hp: 60, dmg: 6 },
    { id: "hideout_guard2", name: "수채 졸개", job: "bandit", dx: 3.4, dz: -1, hp: 60, dmg: 6 },
  ];
  for (const g of guards) {
    if (S.npcs.some((n) => n.id === g.id && !n.dead)) continue;
    const npc = makeNpc(g.id, g.name, local.x + g.dx, local.z + g.dz, 0x3d3833,
      "수채에 함부로 들어오다니!", "bandit", 0);
    npc.job = g.job;
    npc.maxHp = g.hp; npc.hp = g.hp; npc.dmg = g.dmg;
    npc.aggressor = true;
    npc.hideoutGuard = true;
    npc.wanderRadius = 2; npc.route = null; npc.schedule = null;
    npc.home.copy(npc.pos);
  }
  collectOccluders();
}
/** 수채 장물 상자 상호작용. 처리했으면 true. */
export function tryBoatObjectInteract() {
  const v = S.boatVoyage;
  if (!v || v.state !== "anchored" || !v.pirate || !S.wilderness) return false;
  const pirate = v.pirate;
  const key = hideoutKey(pirate.hideoutX, pirate.hideoutZ);
  const record = (S.riverHideouts || {})[key];
  if (!record || record.looted) return false;
  const pw = { x: S.player.pos.x + S.wilderness.worldX0,
               z: S.player.pos.z + S.wilderness.worldZ0 };
  if (Math.hypot(pw.x - pirate.hideoutX, pw.z - pirate.hideoutZ) > 4.2) return false;
  record.looted = true;
  S.player.gold += 90;
  S.player.standing = clampStanding(S.player.standing + 8);
  toast("🏴 수채 장물 상자를 회수했다! 90냥, 평판 +8. 뱃사공에게 돌아가 항해를 잇자.", 5200);
  checkTitleChange();
  return true;
}
function resumeFromAnchored() {
  const v = S.boatVoyage;
  if (v.resume) {
    v.waypoints = v.resume.waypoints;
    v.segIndex = v.resume.segIndex;
    v.toPortId = v.resume.toPortId;
    v.resume = null;
  }
  v.pirate = null;
  v.anchoredAtHideout = false;
  v.state = "sailing";
  v.pendingChoice = null;
  // 갑판으로 다시 오른다
  const deck = deckToWorld(v, 0, 3.2);
  const local = localOfWorld(deck.x, deck.z);
  S.player.pos.set(local.x, currentDeckY(), local.z);
  S.player.vy = 0;
  if (S.wilderness) {
    S.wilderness.worldX = v.worldX; S.wilderness.worldZ = v.worldZ;
    S.wilderness.chunkCx = null; S.wilderness.chunkCz = null;
  }
  updateWildChunks();
  updateHubPreviews();
  ensureBoatMeshes();
  toast(`⛵ 다시 배에 올랐다. ${portName(v.toPortId)}로 항해를 잇는다.`, 4200);
}

/** 선원·승객·수적·정박 중 뱃사공 메뉴 (actions 메뉴에 붙인다). */
export function boatMenuOptions(npc) {
  const v = S.boatVoyage, p = S.player, opts = [];
  if (!v) return opts;
  if (npc.pirateIdx !== undefined && v.pirate && v.pirate.state === "surrendered") {
    opts.push({ label: "🙏 항복을 받아준다 (장물 회수·풀어주기)",
      fn: () => acceptPirateSurrender() });
    return opts;
  }
  if (v.state === "anchored" && npc.id === "boat_boatman") {
    opts.push({ label: `⛵ 배에 다시 올라 ${portName(v.toPortId)}로 항해 재개`,
      fn: () => resumeFromAnchored() });
    return opts;
  }
  if (!isAboard() || !npc.onBoat) return opts;
  if (npc.id === "boat_boatman") {
    if (v.pendingChoice === "pirate_demand")
      opts.push({ label: "🏴 수적과 흥정한다", fn: () => showPirateDemandMenu() });
    if (v.pendingChoice === "chase_hideout") {
      opts.push({ label: "🏴 수채를 쫓아가 소탕한다", fn: () => chaseHideout() });
      opts.push({ label: "⛵ 항해를 계속한다", fn: () => resumeSailing("배가 다시 물살을 탄다.") });
    }
    opts.push({ label: "🧭 항해 정보 묻기", fn: () => {
      const at = riverAtWorld(v.worldX, v.worldZ);
      const remainM = voyageRemainingMeters(v);
      toast(`뱃사공: “지금 ${at.riverName} 위요. ${portName(v.toPortId)}까지 ${formatGameMeters(remainM)}, ` +
        `${travelTimePhrase(gameMetersToLi(remainM), "horse")} 남았소.”`, 5200);
    } });
    opts.push({ label: "🍚 선상에서 요기하기 (10냥, 체력+30)", fn: () => {
      if (p.gold < 10) { toast("뱃사공: “10냥도 없으면 곤란하오.”"); return; }
      p.gold -= 10; p.hp = Math.min(p.maxHp, p.hp + 30);
      toast("갑판에서 뜨끈한 우육면을 먹었다. 체력 +30", 3400);
    } });
    if (v.state === "sailing")
      opts.push({ label: `↩ ${portName(v.fromPortId)}로 뱃머리를 돌린다`, fn: () => {
        const back = riverRoute(v.toPortId, v.fromPortId);
        if (!back) return;
        // 현재 위치에서 출발 나루터까지의 항로로 교체 (운임은 이미 냈다)
        const route = riverRoute(v.fromPortId, v.toPortId);
        const remain = route.waypoints.slice(0, v.segIndex).reverse();
        v.waypoints = [{ x: v.worldX, z: v.worldZ }, ...remain];
        v.segIndex = 1;
        const tmp = v.fromPortId; v.fromPortId = v.toPortId; v.toPortId = tmp;
        toast(`뱃머리를 돌렸다. ${portName(v.toPortId)}로 돌아간다.`, 4200);
      } });
  } else if (npc.id === "boat_merchant") {
    opts.push({ label: "🗞 강 위 소문 듣기 (5냥)", fn: () => {
      if (p.gold < 5) { toast("상인: “5냥도 없소?”"); return; }
      p.gold -= 5;
      toast(surochaeMember()
        ? "상인: “수로채 식구시군요. 이 물길에서는 아무도 안 건드리지요.”"
        : "상인: “요즘 수적이 부쩍 늘었소. 통행료를 내든 검을 뽑든 각오는 하시오.”", 4600);
    } });
  } else if (npc.id === "boat_traveler") {
    opts.push({ label: "🧘 함께 운기하며 강바람 쐬기 (체력·내공 회복)", fn: () => {
      p.hp = Math.min(p.maxHp, p.hp + 20);
      p.energy = p.maxEnergy || 100;
      toast("갑판에 앉아 운기했다. 체력 +20, 내공이 가득 찼다.", 4000);
    } });
  }
  return opts;
}

let crewFightT = 0;
function updatePirateFight(dt) {
  const v = S.boatVoyage, pirate = v.pirate;
  // 플레이어가 쓰러지면 수적은 갑판에서 물러나고 항해가 재개된다
  // (down-recovery.js). 일어나자마자 다시 덤비는 반복을 끊는다.
  if (recoverGraceActive(S.player)) {
    pirate.state = "fleeing";
    pirate.outcome = "player_downed";
    pirate.hideoutRevealed = true;
    revealHideout();
    resumeSailing("🏃 수적들이 쓰러진 상대를 두고 강으로 뛰어들어 물러난다. 뱃사공이 항해를 재개한다.");
    return;
  }
  // 선원도 갑판에서 함께 싸운다 (가까운 수적을 노로 친다)
  crewFightT -= dt;
  if (crewFightT <= 0) {
    crewFightT = 1.2;
    for (const crew of S.npcs) {
      if (crew.id !== "boat_sailor" && crew.id !== "boat_boatman") continue;
      if (crew.dead || crew.downed) continue;
      const target = S.npcs.find((n) => n.pirateIdx !== undefined &&
        !n.dead && !n.downed && n.pos.distanceTo(crew.pos) < 7);
      if (!target) continue;
      const d = target.pos.clone().sub(crew.pos); d.y = 0;
      if (d.length() > 1.5) {
        d.normalize();
        crew.pos.x += d.x * 1.1; crew.pos.z += d.z * 1.1;
      } else {
        target.hp -= 4; target.swingT = 0;
        crew.swingT = 0.3;
        if (target.hp <= 0 && !target.downed) {
          target.downed = true; target.downT = 60; target.hostileT = 0;
          target.mesh.group.rotation.z = Math.PI / 2;
          dropLootFromNpc(target); // 수적 전리품은 생애 한 번만 (loot.js)
          reactWitnessesToDown(target, { killer: crew, legitimate: true,
            severity: 0.8, silent: true });
          toast(`${target.name}이(가) 선원의 노에 맞아 쓰러졌다!`, 3000);
        }
      }
      keepNpcOnDeck(crew);
    }
  }
  // NPC 상태 → 멤버 상태 동기화. 전투가 길어져 적대 타이머(30초)가
  // 먼저 끝나면 수적이 멍하니 서 있고 배만 멈춰 있는 교착이 된다:
  // 갑판 위 살아 있는 수적은 전투가 끝날 때까지 적대를 유지한다.
  // 도망쳤거나 갑판을 벗어나 멀어진 수적은 전투에서 빠진 것으로 센다.
  for (const n of S.npcs) {
    if (n.pirateIdx === undefined) continue;
    const m = pirate.members[n.pirateIdx];
    if (!m) continue;
    m.hp = Math.max(0, n.hp);
    if (n.downed || n.dead || n.fleeT > 0 || !n.active ||
        (!n.onBoat && n.pos.distanceTo(S.player.pos) > 30)) m.down = true;
    else if (!m.down) n.hostileT = Math.max(n.hostileT || 0, 5);
  }
  const alive = pirate.members.filter((m) => !m.down);
  if (!alive.length) {
    pirate.state = "resolved";
    pirate.outcome = "fought";
    pirate.hideoutRevealed = true;
    revealHideout();
    const loot = 45 + pirate.members.length * 10;
    S.player.gold += loot;
    S.player.standing = clampStanding(S.player.standing + 5);
    S.player.credit = Math.min(100, S.player.credit + 2);
    addLedger("boat_boatman", "player", "gratitude", 15, "수적 격퇴");
    toast(`⚔ 수적을 갑판에서 격퇴했다! 장물 ${loot}냥 회수, 평판 +5. ` +
      `붙잡힌 수적이 수채 위치를 불었다.`, 5600);
    checkTitleChange();
    offerChaseOrContinue();
    return;
  }
  pirateDecideT -= dt;
  if (pirateDecideT > 0) return;
  pirateDecideT = 2.5;
  const decision = decidePirateAction(piratePerception());
  if (decision.action === "flee") {
    pirate.state = "fleeing";
    pirate.outcome = "fled_fight";
    pirate.hideoutRevealed = true;
    revealHideout();
    for (const n of S.npcs) if (n.pirateIdx !== undefined && !n.downed && !n.dead) {
      n.hostileT = 0; n.fleeT = 6; n.onBoat = false;
    }
    toast("🏃 수적들이 강으로 뛰어들어 수채 쪽으로 달아난다! 수채가 드러났다.", 5000);
    offerChaseOrContinue();
  } else if (decision.action === "ignore" || decision.action === "demand_toll") {
    pirate.state = "surrendered";
    for (const n of S.npcs) if (n.pirateIdx !== undefined && !n.downed && !n.dead) {
      n.hostileT = 0; n.surrendered = true;
    }
    toast("🙏 수적들이 무기를 버리고 항복한다! (수적에게 상호작용)", 4600);
  }
}

/** sim 틱에서 호출. 항해 전진·수적 조우·도착을 굴린다. 도착하면 "arrived". */
export function updateBoatVoyage(dt) {
  const v = S.boatVoyage;
  if (!v || !S.wilderness) return null;
  ensureBoatMeshes();
  if (v.state === "anchored") {
    // 수채 경비: 가까이 가면 덤빈다
    for (const n of S.npcs)
      if (n.hideoutGuard && n.active && !n.dead && !n.downed &&
          !recoverGraceActive(S.player) &&
          n.pos.distanceTo(S.player.pos) < 14 && !(n.hostileT > 0))
        n.hostileT = 30;
    return null;
  }
  const pirate = v.pirate;
  if (pirate && pirate.state === "approaching") {
    pirateApproachT -= dt;
    const t = Math.max(0, pirateApproachT / 3.2);
    syncPirateBoat(16 - (1 - t) * 7, 16 * t + 1);
    if (pirateApproachT <= 0) pirateDecisionNow();
    return null;
  }
  if (pirate && pirate.state === "fighting") { updatePirateFight(dt); return null; }
  if (v.state === "halted" && pirate) {
    // 격퇴/도주 뒤 추격 선택 메뉴가 닫혔거나, 세이브 복원으로 메뉴 없이
    // 멈춰 있는 경우: 잠시 기다렸다 뱃사공이 알아서 항해를 재개한다.
    // (메뉴가 열려 있는 동안은 sim이 멈춰 이 타이머도 흐르지 않는다.
    //  기다리는 동안 뱃사공에게 말하면 수채 추격을 고를 수 있다.)
    if (pirate.state === "resolved" || pirate.state === "fleeing") {
      haltedChoiceT += dt;
      if (haltedChoiceT >= 6)
        resumeSailing("⛵ 뱃사공: “수적은 물러났소. 항해를 계속하겠소.” 배가 다시 물살을 탄다.");
      return null;
    }
    if (pirate.state === "surrendered") {
      // 항복한 수적에게 말을 걸지 않아도 배가 영원히 멈춰 있지 않게,
      // 잠시 뒤 항복을 받아준 것으로 정리하고 추격 선택으로 넘어간다.
      surrenderT += dt;
      if (surrenderT >= 12) acceptPirateSurrender();
      return null;
    }
    if (pirate.state === "demanding") {
      // 요구 메뉴가 어떤 이유로든 닫혔으면 다시 띄운다 (뱃사공 메뉴로도 가능).
      demandMenuT += dt;
      if (demandMenuT >= 2) { demandMenuT = 0; showPirateDemandMenu(); }
      return null;
    }
  }
  if (v.state !== "sailing") return null;

  const adv = advanceVoyage(v, dt);
  if (adv.movedMeters > 0) {
    // 갑판 위 사람들을 배와 함께 실어 나른다
    S.player.pos.x += adv.dx; S.player.pos.z += adv.dz;
    carryDeckNpcs(adv.dx, adv.dz);
    S.wilderness.worldX = v.worldX; S.wilderness.worldZ = v.worldZ;
    advanceGameTime(adv.gameMinutes);
    updateWildChunks();
    syncBoatMesh();
    const info = terrainAtWorld(v.worldX, v.worldZ);
    S.fogTint = null;
    setWildernessFog(info.terrain);
  }
  if (adv.arrived) {
    if (v.resume && v.pirate) { anchorAtHideout(); return null; }
    arriveAtPort();
    return "arrived";
  }
  // 수적 조우 굴림: 일정 거리마다, 나루터 코앞에서는 일어나지 않는다
  if (!v.pirate && v.traveledMeters >= v.nextPirateAtMeters &&
      voyageRemainingMeters(v) > 90 && v.traveledMeters > 70) {
    v.nextPirateAtMeters = v.traveledMeters + 150 + Math.random() * 160;
    const at = riverAtWorld(v.worldX, v.worldZ);
    const chance = pirateEncounterChance({
      riverDanger: (riverById(at.riverId) || {}).danger ?? 0.3,
      night: nightNow(), cargoValue: clamp01(v.farePaid / 80),
      surochaeMember: surochaeMember(), credit: S.player.credit,
    });
    if (surochaeMember() && !kinGreeted) {
      kinGreeted = true;
      toast("🏴 수로채 배가 깃발을 알아보고 길을 비킨다. 같은 물길 식구는 건드리지 않는다.", 4600);
    } else if (Math.random() < chance) {
      spawnPirateEncounter();
    }
  }
  return null;
}

/** 세이브 이어하기: 항해 상태를 씬에 복원한다 (restoreWilderness 뒤 호출). */
export function restoreBoatVoyage() {
  const v = S.boatVoyage;
  if (!v || !S.wilderness) return false;
  { const destHub = portById(v.toPortId)?.hubId; if (destHub) preloadNpcProfiles(destHub); } // 이어하기 항해 도착 거점 프로필 선로딩
  boatGroup = null; pirateBoatGroup = null; hideoutGroup = null;
  ensureBoatMeshes();
  if (v.state === "anchored") {
    spawnHideoutCamp();
  } else {
    const deck = deckToWorld(v, 0, 3.2);
    const local = localOfWorld(deck.x, deck.z);
    // 저장된 플레이어 위치가 갑판 위면 그대로, 아니면 갑판으로 올린다
    const pw = { x: S.player.pos.x + S.wilderness.worldX0,
                 z: S.player.pos.z + S.wilderness.worldZ0 };
    const d = worldToDeck(v, pw.x, pw.z);
    if (Math.abs(d.side) > BOAT_DECK.width / 2 || Math.abs(d.forward) > BOAT_DECK.length / 2)
      S.player.pos.set(local.x, currentDeckY(), local.z);
    haltedChoiceT = 0; surrenderT = 0; demandMenuT = 0;
    if (v.pirate && v.pirate.state === "fighting") startPirateFight();
    else if (v.pirate && v.pirate.state === "surrendered") {
      // 항복한 수적 NPC가 복원되지 않으면 상호작용할 상대가 없어 배가
      // 영원히 멈춘다: 갑판에 다시 세우고 항복 상태로 둔다.
      startPirateFight();
      v.pirate.state = "surrendered";
      for (const n of S.npcs) if (n.pirateIdx !== undefined && !n.downed && !n.dead) {
        n.hostileT = 0; n.surrendered = true;
      }
      if (pirateBoatGroup) pirateBoatGroup.visible = false;
    } else if (v.pirate && (v.pirate.state === "resolved" ||
        v.pirate.state === "fleeing")) {
      // 격퇴 뒤 선택 전에 저장된 항해: 뱃사공 메뉴로 추격/계속을 고를 수
      // 있고, 고르지 않으면 재개 타이머가 항해를 잇는다.
      v.pendingChoice = "chase_hideout";
      if (pirateBoatGroup) pirateBoatGroup.visible = false;
    }
    else if (v.pirate && (v.pirate.state === "demanding" || v.pirate.state === "approaching")) {
      v.pirate.state = "demanding";
      v.pendingChoice = "pirate_demand";
      if (!pirateBoatGroup || !pirateBoatGroup.parent) {
        pirateBoatGroup = buildBoatMesh(true);
        M.chunkGroup.add(pirateBoatGroup);
      }
      syncPirateBoat(9, 1);
    }
  }
  updateWildChunks();
  updateHud();
  return true;
}

export function voyageSummary() {
  const v = S.boatVoyage;
  if (!v) return null;
  return { fromPortId: v.fromPortId, toPortId: v.toPortId, state: v.state,
    traveledMeters: Math.round(v.traveledMeters),
    remainingMeters: Math.round(voyageRemainingMeters(v)),
    pirate: v.pirate ? v.pirate.state : null,
    hideoutRevealed: !!(v.pirate && v.pirate.hideoutRevealed) };
}
