// levy.js — 사파 거점 징수 (코어 levy.ts 미러 + 게임 연동)
// 녹림 통행료·흑도 자릿세·수로채 강세. 징수꾼에게 값을 내면 하루짜리
// 통행 패와 함께 외곽 출입 허락(sectVisits)이 열린다. 설계 docs/levy.md.
import { M, S } from "./state.js?v=202612300830";
import { hubLayoutOf } from "./data.js?v=202612300830";
import { makeNpc } from "./characters.js?v=202612300830";
import { moveNpcToward } from "./pathfinding.js?v=202612300830";
import { groundHeight } from "./physics.js?v=202612300830";
import { box, cyl, label } from "./scene.js?v=202612300830";
import { clampStanding } from "./rules.js?v=202612300830";
import { addLedger } from "./systems.js?v=202612300830";
import { toast } from "./ui.js?v=202612300830";
import { affiliation } from "./sects.js?v=202612300830";
import { makePermit } from "./sect-access.js?v=202612300830";
import {
  applyOrgStrengthLevyQuote, applyOrgStrengthNegotiation,
  applyOrgStrengthRefusal, markOrgNpcLevyPeriod, orgNpcLevyPeriodSeen,
  orgStrengthForHub, recordLevyIncome, recordNpcLevyIncome,
} from "./org-vault.js?v=202612300830";
import { tagOccluder } from "./occluder.js?v=202612300830";

// ---------- 코어 미러 규칙 ----------
export const LEVIES = [
  { hubId: "nokrim", sectId: "nokrim", kind: "toll", name: "통행료",
    collectorNpcId: "nokrim_toll", collectorName: "통행료 징수꾼",
    baseGold: 18, passLabel: "산길 통행 패" },
  { hubId: "heukdo", sectId: "heukdo", kind: "rent", name: "자릿세",
    collectorNpcId: "heukdo_toll", collectorName: "자릿세 징수꾼",
    baseGold: 15, passLabel: "골목 자릿세 패" },
  { hubId: "surochae", sectId: "surochae", kind: "river_tax", name: "강세",
    collectorNpcId: "surochae_toll", collectorName: "강세 징수꾼",
    baseGold: 20, passLabel: "강세 통행 패" },
];
export const levyByHub = (hubId) => LEVIES.find((l) => l.hubId === hubId) || null;
export const levyByCollector = (npcId) =>
  LEVIES.find((l) => l.collectorNpcId === npcId) || null;
export const emptyLevyRecord = () => ({
  paidUntilGameMin: 0, lastPaidDay: -1, quoteGold: 0,
  quoteUntilGameMin: 0, refusedAtGameMin: -99999,
});
export const LEVY_PASS_MIN = 1440;
export function levyQuote(def, ctx) {
  const rec = ctx.record || emptyLevyRecord();
  const passActive = rec.paidUntilGameMin > ctx.gameMin;
  if (ctx.sectId === def.sectId)
    return { exempt: true, reason: "소속원은 징수 면제다", gold: 0,
      passActive, canNegotiate: false };
  if (passActive)
    return { exempt: false, reason: "이미 통행 패가 살아 있다", gold: 0,
      passActive, canNegotiate: false };
  if (ctx.faction === "sapa" && ctx.credit >= 50)
    return { exempt: true, reason: "신용이 선 사파는 징수 면제다", gold: 0,
      passActive, canNegotiate: false };
  if (rec.quoteGold > 0 && rec.quoteUntilGameMin > ctx.gameMin)
    return { exempt: false, reason: "흥정으로 정한 값이다",
      gold: rec.quoteGold, passActive, canNegotiate: false };
  let gold = def.baseGold;
  gold += Math.min(12, Math.floor(Math.max(0, ctx.gold) / 100) * 2);
  if (ctx.faction === "jeongpa") gold = Math.round(gold * 1.4);
  else if (ctx.faction === "magyo") gold = Math.round(gold * 1.15);
  else if (ctx.faction === "sapa") gold = Math.round(gold * 0.75);
  if (ctx.credit >= 35) gold = Math.round(gold * 0.8);
  else if (ctx.credit < 10) gold = Math.round(gold * 1.2);
  if (ctx.sectGrudge >= 10) gold = Math.round(gold * 1.25);
  return { exempt: false, reason: "", gold: Math.max(5, gold),
    passActive, canNegotiate: true };
}
export function levyNegotiation(def, ctx) {
  const q = levyQuote(def, ctx);
  if (q.exempt || q.passActive || !q.canNegotiate)
    return { ok: false, gold: q.gold, reason: q.reason || "흥정할 값이 없다" };
  const score = ctx.credit + Math.max(0, ctx.standing) / 2 - ctx.sectGrudge;
  if (score >= 35)
    return { ok: true, gold: Math.max(5, Math.round(q.gold * 0.7)),
      reason: "신용을 보고 깎아 주겠소" };
  if (score >= 20)
    return { ok: true, gold: Math.max(5, Math.round(q.gold * 0.85)),
      reason: "조금은 깎아 주겠소" };
  return { ok: false, gold: q.gold,
    reason: "신용이 서지 않은 자와는 흥정하지 않소" };
}
export function levyRefusal(ctx) {
  const rec = ctx.record || emptyLevyRecord();
  const repeated = ctx.gameMin - rec.refusedAtGameMin < LEVY_PASS_MIN;
  return repeated
    ? { sectGrudge: 0, creditLoss: 0, repeated: true }
    : { sectGrudge: 2, creditLoss: 1, repeated: false };
}
export function sanitizeLevies(raw) {
  const out = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const def of LEVIES) {
    const v = raw[def.hubId];
    if (typeof v !== "object" || v === null) continue;
    const num = (x, d) =>
      typeof x === "number" && Number.isFinite(x) ? x : d;
    out[def.hubId] = {
      paidUntilGameMin: Math.max(0, num(v.paidUntilGameMin, 0)),
      lastPaidDay: Math.floor(num(v.lastPaidDay, -1)),
      quoteGold: Math.max(0, Math.floor(num(v.quoteGold, 0))),
      quoteUntilGameMin: Math.max(0, num(v.quoteUntilGameMin, 0)),
      refusedAtGameMin: num(v.refusedAtGameMin, -99999),
    };
  }
  return out;
}

// ---------- 게임 상태 연동 ----------
export const levies = () => (S.levies ||= {});
export const levyRecord = (hubId) =>
  (levies()[hubId] ||= emptyLevyRecord());
function levyContext(def) {
  const p = S.player;
  return { faction: S.faction, sectId: affiliation().sectId,
    credit: p.credit || 0, standing: p.standing || 0, gold: p.gold || 0,
    sectGrudge: S.sectGrudges[def.hubId] || 0, gameMin: S.gameMin,
    record: levyRecord(def.hubId) };
}
/** 징수꾼 상호작용 메뉴 (actions.js가 붙인다). 징수꾼 본인에게만. */
export function levyMenuOptions(npc) {
  const def = levyByCollector(npc?.id);
  if (!def || S.locationId !== def.hubId || S.wilderness) return [];
  const p = S.player, rec = levyRecord(def.hubId);
  const strength = orgStrengthForHub(def.hubId);
  const baseQuote = levyQuote(def, levyContext(def));
  const q = applyOrgStrengthLevyQuote(baseQuote, strength);
  if (q.exempt || q.passActive) {
    const leftH = q.passActive
      ? Math.max(1, Math.round((rec.paidUntilGameMin - S.gameMin) / 60)) : 0;
    return [{ label: `🧾 ${def.name} 확인 (${q.exempt ? "면제" : `${def.passLabel} ${leftH}시간 남음`})`,
      fn: () => toast(`${npc.name}: “${q.reason}. 마당까지는 드시오. ` +
        `안쪽 핵심 구역은 소속원만 들어가오.”`, 4600) }];
  }
  const opts = [{ label: `🧾 ${def.name} ${q.gold}냥을 내고 ${def.passLabel}를 받는다 (하루·조직 전력 ${strength.label})`,
    fn: () => {
      const now = applyOrgStrengthLevyQuote(
        levyQuote(def, levyContext(def)), orgStrengthForHub(def.hubId));
      if (now.exempt || now.passActive) {
        toast(`${npc.name}: “${now.reason}.”`, 3600); return;
      }
      if (p.gold < now.gold) {
        toast(`${npc.name}: “${def.name} ${now.gold}냥이 없으면 패는 없소.” (금화 부족)`, 3800);
        return;
      }
      p.gold -= now.gold;
      recordLevyIncome(def.hubId, now.gold, `${def.name} 징수`); // 조직 금고로 쌓인다
      rec.paidUntilGameMin = S.gameMin + LEVY_PASS_MIN;
      rec.quoteGold = 0; rec.quoteUntilGameMin = 0;
      // 패는 외곽 출입 허락과 같은 효력이다. 더 긴 기존 허락은 줄이지 않는다.
      S.sectVisits = S.sectVisits || {};
      const old = S.sectVisits[def.hubId];
      if (!old || old.expiresAtGameMin < rec.paidUntilGameMin)
        S.sectVisits[def.hubId] = makePermit(def.hubId, "quest", S.gameMin);
      const day = Math.floor(S.gameMin / LEVY_PASS_MIN);
      const creditGain = rec.lastPaidDay === day ? 0 : 1;
      rec.lastPaidDay = day;
      if (creditGain) p.credit = Math.min(100, (p.credit || 0) + 1);
      toast(`🧾 ${def.name} ${now.gold}냥을 냈다. ${def.passLabel}를 받았다 ` +
        `(하루 · 마당까지 출입${creditGain ? " · 신용 +1" : ""})`, 5000);
    } }];
  if (q.canNegotiate)
    opts.push({ label: `🧾 ${def.name} 흥정하기 (신용·평판·조직 전력 ${strength.label})`,
      fn: () => {
        const nowStrength = orgStrengthForHub(def.hubId);
        const nowBase = levyQuote(def, levyContext(def));
        const nowQuote = applyOrgStrengthLevyQuote(nowBase, nowStrength);
        const deal = applyOrgStrengthNegotiation(
          levyNegotiation(def, levyContext(def)),
          nowBase.gold, nowQuote.gold, nowStrength);
        if (!deal.ok) {
          toast(`${npc.name}: “${deal.reason}. ${deal.gold}냥은 내시오.”`, 4200);
          return;
        }
        rec.quoteGold = deal.gold;
        rec.quoteUntilGameMin = S.gameMin + LEVY_PASS_MIN;
        toast(`${npc.name}: “${deal.reason}. ${deal.gold}냥에 패를 내주겠소.”`, 4600);
      } });
  opts.push({ label: `🧾 ${def.name} 내기를 거부한다`,
    fn: () => {
      const cost = applyOrgStrengthRefusal(
        levyRefusal(levyContext(def)), orgStrengthForHub(def.hubId));
      rec.refusedAtGameMin = S.gameMin;
      if (!cost.repeated) {
        S.sectGrudges[def.hubId] =
          (S.sectGrudges[def.hubId] || 0) + cost.sectGrudge;
        p.credit = Math.max(0, (p.credit || 0) - cost.creditLoss);
      }
      toast(`${npc.name}: “패 없이 마당에 들 생각은 마시오.”` +
        (cost.repeated ? ""
          : ` (원한 +${cost.sectGrudge}${cost.creditLoss ? ` · 신용 -${cost.creditLoss}` : ""})`), 4400);
    } });
  return opts;
}

// ---------- 표행·행상 NPC 징수 장면 (코어 levy.ts 미러 + 런타임) ----------
export const NPC_LEVY_PERIOD_MIN = 180;
const levyHash = (text) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const levyRand = (key) => {
  let seed = levyHash(key) || 1;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export function npcLevyScenePlan(def, gameMin, seed = 0) {
  const hour = Math.floor((Math.max(0, gameMin) % 1440) / 60);
  if (hour < 7 || hour >= 19) return null;
  const period = Math.floor(Math.max(0, gameMin) / NPC_LEVY_PERIOD_MIN);
  const rng = levyRand(`${seed}|npc-levy|${def.hubId}|${period}`);
  if (rng() >= 0.68) return null;
  const caravan = rng() < 0.55;
  const factionRoll = rng();
  const visitor = caravan
    ? { kind: "caravan", label: "표행",
        cargoGold: 260 + Math.floor(rng() * 420),
        escortPower: 34 + Math.floor(rng() * 42),
        credit: 15 + Math.floor(rng() * 55),
        faction: factionRoll < 0.45 ? "jeongpa" : factionRoll < 0.65 ? "sapa" : "neutral" }
    : { kind: "merchant", label: "행상",
        cargoGold: 90 + Math.floor(rng() * 220),
        escortPower: 6 + Math.floor(rng() * 16),
        credit: 10 + Math.floor(rng() * 60),
        faction: factionRoll < 0.25 ? "jeongpa" : factionRoll < 0.55 ? "sapa" : "neutral" };
  return { period, visitor };
}
export function npcLevyDecision(def, visitor, opts = {}) {
  if (visitor.faction === "sapa" && visitor.credit >= 50)
    return { outcome: "exempt", quoteGold: 0, paidGold: 0,
      reason: "신용이 선 사파 상단이라 징수 면제다" };
  let quote = def.baseGold * (visitor.kind === "caravan" ? 2.4 : 1.15) +
    Math.min(34, visitor.cargoGold * 0.045);
  if (visitor.faction === "jeongpa") quote *= 1.25;
  else if (visitor.faction === "sapa") quote *= 0.68;
  if (visitor.credit >= 35) quote *= 0.82;
  else if (visitor.credit < 10) quote *= 1.15;
  const quoteGold = Math.max(8, Math.round(quote));
  const orgPower = Math.max(10, opts.orgPower || 46);
  const ratio = visitor.escortPower / orgPower;
  const roll = levyRand(opts.seedKey ||
    `${def.hubId}|${visitor.kind}|${visitor.cargoGold}`)();
  if (ratio >= 1.35 && quoteGold >= 42 && roll < 0.72)
    return { outcome: "refused_left", quoteGold, paidGold: 0,
      reason: "표사들이 길을 막고 서서 값을 거부하고 돌아선다" };
  if (ratio >= 0.92 && quoteGold >= 36) {
    const paidGold = Math.max(8, Math.round(quoteGold *
      (visitor.credit >= 30 ? 0.72 : 0.85)));
    return { outcome: visitor.credit >= 30 ? "negotiated" : "standoff_paid",
      quoteGold, paidGold,
      reason: visitor.credit >= 30
        ? "신용과 표사 위세를 보고 값을 깎아 준다"
        : "한참 대치한 끝에 조금 깎아 내고 지나간다" };
  }
  if (visitor.credit >= 38 && quoteGold >= 28)
    return { outcome: "negotiated", quoteGold,
      paidGold: Math.max(8, Math.round(quoteGold * 0.78)),
      reason: "단골 신용을 보고 값을 깎아 준다" };
  return { outcome: "paid", quoteGold, paidGold: quoteGold,
    reason: "정해진 값을 내고 패를 받는다" };
}

let levyScene = null;
export const levySceneState = () => levyScene;
const sceneNearPlayer = (scene, dist = 52) => {
  const leader = scene.members[0]?.npc;
  return !!leader && leader.pos.distanceTo(S.player.pos) < dist;
};
function buildLevyCart(kind) {
  const g = new THREE.Group();
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(1.7, 0.75, 2.6, 0x8a6a44, 0, 0.85, 0, g, "wood");
  box(1.5, 0.55, 2.2, 0xc2a878, 0, 1.45, 0, g, "cloth");
  if (kind === "caravan") {
    box(0.08, 1.5, 0.08, 0x6a4a2a, 0, 2.1, 1.1, g);
    box(0.75, 0.5, 0.05, 0xa03a2a, 0.4, 2.6, 1.1, g);
  }
  for (const [x, z] of [[-0.95, 0.85], [0.95, 0.85], [-0.95, -0.85], [0.95, -0.85]]) {
    const wheel = cyl(0.42, 0.42, 0.12, 0x5a4632, x, 0.42, z, g, 12, "wood");
    wheel.rotation.z = Math.PI / 2;
  }
  M.chunkGroup = saved;
  const lb = label(kind === "caravan" ? "표행" : "행상 수레", "#ffe9b8");
  lb.position.y = 3.35; lb.scale.set(1.9, 0.48, 1); g.add(lb);
  tagOccluder(g, "never");
  M.chunkGroup.add(g);
  return g;
}
function removeLevySceneActors(scene) {
  for (const member of scene.members) {
    const idx = S.npcs.indexOf(member.npc);
    if (idx >= 0) S.npcs.splice(idx, 1);
    member.npc.mesh.group.visible = false;
    delete S.npcPersist[member.npc.id];
  }
  if (scene.cart) scene.cart.visible = false;
  if (scene.collector) scene.collector.levySceneHold = false;
}
function spawnLevyScene(def, plan, collector) {
  const layout = hubLayoutOf(def.hubId);
  const exit = layout?.exits?.[0] || layout?.travelPoint || { x: 0, z: 88 };
  const spawn = { x: exit.x, z: Math.min((layout?.bounds?.maxZ || 92) - 3, exit.z - 2) };
  const visitor = plan.visitor;
  const memberDefs = visitor.kind === "caravan"
    ? [
        { suffix: "leader", name: "표두", job: "escort", role: "martial",
          color: 0x4a5a7a, off: [0, 0] },
        { suffix: "escort", name: "표사", job: "escort", role: "martial",
          color: 0x5a6a8a, off: [-2.2, -3.2] },
        { suffix: "merchant", name: "상단 행수", job: "merchant", role: "commoner",
          color: 0x8a6a3a, off: [1.8, -4.6] },
        { suffix: "porter", name: "짐꾼", job: "porter", role: "commoner",
          color: 0x7a6a55, off: [-1.4, -6.4] },
      ]
    : [
        { suffix: "leader", name: "행상인", job: "merchant", role: "commoner",
          color: 0x9a7a4a, off: [0, 0] },
        { suffix: "porter", name: "짐꾼", job: "porter", role: "commoner",
          color: 0x7a6a55, off: [-1.6, -3.4] },
      ];
  const members = memberDefs.map((md) => {
    const id = `levy_scene_${def.hubId}_${md.suffix}`;
    delete S.npcPersist[id];
    const x = spawn.x + md.off[0], z = spawn.z + md.off[1];
    const npc = makeNpc(id, md.name, x, z, md.color,
      `${def.name} 관문을 지나 장사를 하러 왔소.`, md.role,
      groundHeight(x, z, 99) > 20 ? 0 : groundHeight(x, z, 99));
    npc.job = md.job; npc.wanderRadius = 0; npc.schedule = null;
    npc.speed = visitor.kind === "caravan" ? 1.55 : 1.8;
    npc.hp = npc.maxHp; npc.dead = false; npc.downed = false; npc.active = true;
    npc.memories = []; npc.disposition = 20;
    npc.levySceneId = `${def.hubId}:${plan.period}`;
    return { npc, off: md.off };
  });
  const dx = spawn.x - collector.pos.x, dz = spawn.z - collector.pos.z;
  const len = Math.hypot(dx, dz) || 1;
  const gate = { x: collector.pos.x + dx / len * 3.4,
    z: collector.pos.z + dz / len * 3.4 };
  const strength = orgStrengthForHub(def.hubId);
  const rawDecision = npcLevyDecision(def, visitor, {
    // 조직 전력은 금고·재고·빚이 정한다. 원한이 쌓이면 경계만 조금 더 선다.
    orgPower: strength.guardPower +
      Math.min(14, Math.max(0, S.sectGrudges[def.hubId] || 0) / 3),
    seedKey: `${S.questSeed}|npc-levy-decision|${def.hubId}|${plan.period}`,
  });
  const decision = rawDecision.outcome === "exempt" ? rawDecision : {
    ...rawDecision,
    quoteGold: Math.max(8, Math.round(rawDecision.quoteGold * strength.levyFactor)),
    paidGold: rawDecision.paidGold
      ? Math.max(8, Math.round(rawDecision.paidGold * strength.levyFactor)) : 0,
  };
  levyScene = {
    def, plan, visitor, decision, collector, members,
    cart: buildLevyCart(visitor.kind), phase: "approaching",
    gate, exit: spawn, outer: { x: collector.pos.x * 0.35, z: 6 },
    timer: 55, announced: false, intervened: false,
    heading: { x: -dx / len, z: -dz / len },
  };
  collector.levySceneHold = true;
  if (sceneNearPlayer(levyScene, 62)) {
    levyScene.announced = true;
    toast(visitor.kind === "caravan"
      ? `🐎 표행이 ${def.name} 관문으로 들어온다. 징수꾼이 앞을 막아선다`
      : `🧺 행상이 ${def.name} 관문으로 들어온다. 징수꾼이 앞을 막아선다`, 4600);
  }
  return levyScene;
}
function resolveLevyScene(scene, outcome, paidGold, label, reason) {
  if (scene.phase !== "negotiating") return false;
  scene.decision = { ...scene.decision, outcome, paidGold, reason };
  if (paidGold > 0)
    recordNpcLevyIncome(scene.def.hubId, paidGold, label, scene.plan.period);
  else markOrgNpcLevyPeriod(scene.def.hubId, scene.plan.period);
  scene.collector.levySceneHold = false;
  scene.phase = outcome === "refused_left" ? "leaving" : "proceeding";
  scene.timer = 70;
  const leader = scene.members[0].npc;
  leader.line = outcome === "refused_left"
    ? "이 값으로는 못 지나가오. 다른 길로 가겠소."
    : outcome === "exempt" ? "면제 패를 받았소. 장터로 들어가겠소."
    : `${scene.def.name}을 내고 패를 받았소.`;
  if (sceneNearPlayer(scene, 58))
    toast(`🧾 ${scene.visitor.label} 징수: ${reason}` +
      (paidGold ? ` (${paidGold}냥이 ${scene.def.name === "자릿세" ? "흑도 조직" : scene.def.hubId === "nokrim" ? "녹림 산채" : "수로채"} 금고로)` : ""),
      5600);
  return true;
}
function cancelLevyScene(scene) {
  markOrgNpcLevyPeriod(scene.def.hubId, scene.plan.period);
  scene.collector.levySceneHold = false;
  for (const { npc } of scene.members) {
    npc.levySceneId = null;
    if (!npc.dead && !npc.downed) npc.fleeT = Math.max(npc.fleeT || 0, 5);
  }
  if (scene.cart) scene.cart.visible = false;
  levyScene = null;
}
function moveLevyScene(scene, dt) {
  const leader = scene.members[0].npc;
  const dest = scene.phase === "approaching" || scene.phase === "negotiating"
    ? scene.gate
    : scene.phase === "proceeding" ? scene.outer
    : scene.exit;
  const beforeX = leader.pos.x, beforeZ = leader.pos.z;
  if (scene.phase !== "negotiating" && scene.phase !== "lingering")
    moveNpcToward(leader, dest.x, dest.z, leader.speed, dt);
  const movedX = leader.pos.x - beforeX, movedZ = leader.pos.z - beforeZ;
  if (Math.hypot(movedX, movedZ) > 0.001) {
    const len = Math.hypot(movedX, movedZ);
    scene.heading = { x: movedX / len, z: movedZ / len };
  }
  const side = { x: scene.heading.z, z: -scene.heading.x };
  for (const member of scene.members.slice(1)) {
    const tx = leader.pos.x + side.x * member.off[0] - scene.heading.x * Math.abs(member.off[1]);
    const tz = leader.pos.z + side.z * member.off[0] - scene.heading.z * Math.abs(member.off[1]);
    moveNpcToward(member.npc, tx, tz, member.npc.speed + 0.25, dt);
  }
  for (const { npc } of scene.members) npc.mesh.group.position.copy(npc.pos);
  if (scene.cart) {
    scene.cart.position.set(
      leader.pos.x - scene.heading.x * 3.1,
      groundHeight(leader.pos.x, leader.pos.z, leader.pos.y + 0.55),
      leader.pos.z - scene.heading.z * 3.1);
    scene.cart.rotation.y = Math.atan2(scene.heading.x, scene.heading.z);
  }
  if (scene.phase === "negotiating") {
    leader.mesh.group.rotation.y = Math.atan2(
      scene.collector.pos.x - leader.pos.x, scene.collector.pos.z - leader.pos.z);
    scene.collector.mesh.group.rotation.y = Math.atan2(
      leader.pos.x - scene.collector.pos.x, leader.pos.z - scene.collector.pos.z);
  }
  return Math.hypot(dest.x - leader.pos.x, dest.z - leader.pos.z);
}
/** sim 틱에서 호출. 사파 거점 낮 시간대에 표행·행상 징수 장면을 굴린다. */
export function updateLevyScenes(dt) {
  if (S.wilderness || !levyByHub(S.locationId)) {
    if (levyScene) { levyScene.collector.levySceneHold = false; levyScene = null; }
    return;
  }
  const def = levyByHub(S.locationId);
  if (!levyScene) {
    const plan = npcLevyScenePlan(def, S.gameMin, S.questSeed);
    if (!plan || orgNpcLevyPeriodSeen(def.hubId, plan.period)) return;
    const collector = S.npcs.find((n) => n.id === def.collectorNpcId);
    if (!collector || !collector.active || collector.dead || collector.downed ||
        collector.hostileT > 0) {
      markOrgNpcLevyPeriod(def.hubId, plan.period);
      return;
    }
    spawnLevyScene(def, plan, collector);
  }
  const scene = levyScene;
  if (!scene || scene.def.hubId !== S.locationId) return;
  if (scene.members.some(({ npc }) => npc.dead || npc.downed || npc.hostileT > 0) ||
      scene.collector.dead || scene.collector.downed) {
    cancelLevyScene(scene);
    return;
  }
  scene.timer -= dt;
  const dist = moveLevyScene(scene, dt);
  if (scene.phase === "approaching" && (dist < 1.25 || scene.timer <= 0)) {
    scene.phase = "negotiating";
    scene.timer = 8;
    if (sceneNearPlayer(scene, 58))
      toast(`🧾 ${scene.collector.name}: “${scene.visitor.label} 짐이 크니 ${def.name} ${scene.decision.quoteGold}냥이오. 패 없이는 마당에 못 드오.”`, 5600);
  } else if (scene.phase === "negotiating" && scene.timer <= 0) {
    const d = scene.decision;
    resolveLevyScene(scene, d.outcome, d.paidGold,
      `${scene.visitor.label} ${def.name} 징수`, d.reason);
  } else if (scene.phase === "proceeding" && (dist < 1.6 || scene.timer <= 0)) {
    scene.phase = "lingering";
    scene.timer = 18;
  } else if (scene.phase === "lingering" && scene.timer <= 0) {
    scene.phase = "leaving";
    scene.timer = 80;
  } else if (scene.phase === "leaving" && (dist < 2.2 || scene.timer <= 0)) {
    removeLevySceneActors(scene);
    levyScene = null;
  }
}
/** 징수 장면 개입 메뉴. 협상 중 표두·행상인·징수꾼에게만 붙는다. */
export function levySceneMenuOptions(npc) {
  const scene = levyScene;
  if (!scene || scene.phase !== "negotiating" || scene.intervened) return [];
  const leader = scene.members[0].npc;
  if (npc !== leader && npc !== scene.collector) return [];
  const def = scene.def, quote = scene.decision.quoteGold, p = S.player;
  const opts = [];
  if (quote > 0)
    opts.push({ label: `🧾 ${scene.visitor.label} 대신 ${def.name} ${quote}냥을 내준다`,
      fn: () => {
        if (p.gold < quote) { toast(`금화가 부족하다 (${quote}냥 필요)`, 3600); return; }
        p.gold -= quote;
        scene.intervened = true;
        p.standing = clampStanding(p.standing + 3);
        p.credit = Math.min(100, (p.credit || 0) + 1);
        addLedger(leader.id, "player", "gratitude", 10,
          `${def.name}을 대신 내줌`);
        resolveLevyScene(scene, "paid", quote,
          `${scene.visitor.label} ${def.name} 대납`,
          "지나가던 협객이 대신 내 주어 패를 받았다");
      } });
  if (quote > 0 && (p.standing >= 15 || p.credit >= 30))
    opts.push({ label: `🧾 징수꾼을 말려 값을 깎게 한다 (평판·신용)`,
      fn: () => {
        scene.intervened = true;
        const paid = Math.max(8, Math.round(quote * 0.55));
        p.standing = clampStanding(p.standing + 2);
        S.sectGrudges[def.hubId] = (S.sectGrudges[def.hubId] || 0) + 2;
        addLedger(leader.id, "player", "gratitude", 8,
          `${def.name} 흥정을 도와줌`);
        resolveLevyScene(scene, "negotiated", paid,
          `${scene.visitor.label} ${def.name} 징수`,
          "협객이 말려 값을 크게 깎아 내고 지나간다");
      } });
  if (quote > 0)
    opts.push({ label: `🧾 조직 편을 들어 ${scene.visitor.label}을 압박한다`,
      fn: () => {
        scene.intervened = true;
        const paid = Math.ceil(quote * 1.1);
        p.standing = clampStanding(p.standing - 3);
        p.credit = Math.min(100, (p.credit || 0) + 2);
        S.sectGrudges[def.hubId] = Math.max(0,
          (S.sectGrudges[def.hubId] || 0) - 2);
        resolveLevyScene(scene, "paid", paid,
          `${scene.visitor.label} ${def.name} 징수`,
          "조직 편을 든 압박에 값을 더 얹어 내고 지나간다");
      } });
  return opts;
}
