// quests.js — 퀘스트 풀 엔진 (docs/quests.md)
// 퀘스트 종류는 data/quests.json 템플릿에 있고, 시점(6게임시간 구간)·조건·
// 확률·쿨다운으로 가용 의뢰가 결정적 시드 랜덤으로 생성된다. 규칙은
// src/core/quests.ts(generateQuestOffers 등)와 같은 알고리즘의 미러다.
// 수락한 인스턴스는 정의 스냅샷을 들고 있어 거점을 떠나도(야외·장거리)
// 단계가 유지된다. 기존 객잔 의뢰 2종은 actions.js에 그대로 있다.
import { WORLD_LOCATIONS, hubLayoutOf, hubWorldPos, questTemplates } from "./data.js";
import { M, S, checkTitleChange } from "./state.js";
import { clampStanding, inferNpcJob } from "./rules.js";
import { addLedger } from "./systems.js";
import { toast } from "./ui.js";
import { makeNpc } from "./characters.js";
import { grantItem, itemDefById } from "./economy.js";
import { questGiverAvailable } from "./schedule.js";
import { affiliation, contributionForCompletedQuest, currentSect } from "./sects.js";
import { playerSectQuestText } from "./player-sect.js";
import { box, label } from "./scene.js";
import { playSfx } from "./audio.js";
import { effectiveHubFaction, frontQuestCompleted, frontQuestGoldFactor, frontline } from "./frontline.js";
import { npcLifeState, wantedIdentityForSlot } from "./npc-life.js";
import { orgQuestHubId, refundOrgQuestRewardFor, reserveOrgQuestRewardFor, settleOrgQuestRewardFor } from "./org-vault.js";
import { tagOccluder } from "./occluder.js";
import { accessibleFlatSpotNear, spawnSurfaceHeight } from "./physics.js";

export const QUEST_REFRESH_GAME_MIN = 360;
export const questPeriodOf = (gameMin) =>
  Math.floor(Math.max(0, gameMin) / QUEST_REFRESH_GAME_MIN);
export const questCooldownKey = (templateId, hubId) => `${templateId}@${hubId}`;

// 결정적 시드 RNG (코어 questRng 미러)
export function questRng(key) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let seed = h >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
const rangeInt = (rng, [lo, hi]) => lo + Math.floor(rng() * (hi - lo + 1));
export function phaseOfGameMin(gameMin) {
  const hour = Math.floor((Math.max(0, gameMin) % 1440) / 60);
  return hour >= 5 && hour < 7 ? "새벽" : hour >= 7 && hour < 11 ? "아침" :
    hour >= 11 && hour < 17 ? "낮" : hour >= 17 && hour < 19 ? "황혼" : "밤";
}
export function npcMatches(npc, m) {
  if (!m) return true;
  if (m.npcIds && !m.npcIds.includes(npc.id)) return false;
  if (m.jobs && !(npc.job && m.jobs.includes(npc.job)) &&
      !(m.roles && npc.role && m.roles.includes(npc.role))) return false;
  if (!m.jobs && m.roles && !(npc.role && m.roles.includes(npc.role))) return false;
  if (m.zoneKinds && !(npc.zoneKind && m.zoneKinds.includes(npc.zoneKind))) return false;
  return true;
}

// 거점 NPC 정보 (레이아웃 NPC는 job/zone, 템플릿 NPC는 이름에서 직업 추정)
function hubNpcInfos(loc) {
  const layout = hubLayoutOf(loc.id);
  if (layout) {
    const zoneKind = {};
    for (const z of layout.zones || []) zoneKind[z.id] = z.kind;
    // 수배범은 명부 기준: 은퇴한 슬롯은 의뢰 대상에서 빠지고,
    // 재배치된 새 수배범은 새 이름으로 안내된다 (npc-life.js).
    return layout.npcs.filter((n) => !n.inactive).flatMap((n) => {
      const job = n.job || inferNpcJob(n.name, n.role);
      const wanted = job === "wanted"
        ? wantedIdentityForSlot(npcLifeState(S), n.id, S.gameMin) : null;
      if (job === "wanted" && !wanted) return [];
      return [{
        id: n.id, name: wanted?.display || n.name, job,
        role: n.role, zoneKind: zoneKind[n.zone] || n.zone || null,
      }];
    });
  }
  return (loc.npcs || []).map((n, i) => ({
    id: `${loc.id}_npc${i + 1}`, name: n.name,
    job: inferNpcJob(n.name, n.role), role: n.role, zoneKind: null,
  }));
}
function hubInfo(loc) {
  const w = hubWorldPos(loc.id) || { x: 0, z: 0 };
  return { id: loc.id, name: loc.name, kind: loc.kind, template: loc.template,
    faction: effectiveHubFaction(loc.id, loc.faction, frontline()),
    worldX: w.x, worldZ: w.z, npcs: hubNpcInfos(loc) };
}
export function questContext(gameMin = S.gameMin) {
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId) || WORLD_LOCATIONS[0];
  return {
    seed: S.questSeed, gameMin, faction: S.faction,
    standing: S.player.standing, credit: S.player.credit,
    hub: hubInfo(loc), locations: WORLD_LOCATIONS.map(hubInfo),
    cooldownUntil: S.questCooldowns,
    frontBalance: frontline().balance, frontSupply: frontline().supply,
    activeTemplateIds: Object.values(S.cityQuests)
      .filter((p) => p.state === "active" && p.def).map((p) => p.def.templateId),
  };
}
function templateConditionsOk(t, ctx) {
  const c = t.conditions || {};
  if (c.playerFactions && !c.playerFactions.includes(ctx.faction)) return false;
  if (c.minStanding !== undefined && ctx.standing < c.minStanding) return false;
  if (c.maxStanding !== undefined && ctx.standing > c.maxStanding) return false;
  if (c.minCredit !== undefined && ctx.credit < c.minCredit) return false;
  if (c.hubKinds && !c.hubKinds.includes(ctx.hub.kind)) return false;
  if (c.hubTemplates && !c.hubTemplates.includes(ctx.hub.template)) return false;
  if (c.hubFactions && !c.hubFactions.includes(ctx.hub.faction)) return false;
  if (c.hubIds && !c.hubIds.includes(ctx.hub.id)) return false;
  if (c.excludeHubIds && c.excludeHubIds.includes(ctx.hub.id)) return false;
  if (c.phases && !c.phases.includes(phaseOfGameMin(ctx.gameMin))) return false;
  if (c.frontMin !== undefined && (ctx.frontBalance ?? 0) < c.frontMin) return false;
  if (c.frontMax !== undefined && (ctx.frontBalance ?? 0) > c.frontMax) return false;
  if (c.supplyMax !== undefined && (ctx.frontSupply ?? 50) > c.supplyMax) return false;
  if ((ctx.cooldownUntil[questCooldownKey(t.id, ctx.hub.id)] || 0) > ctx.gameMin)
    return false;
  if (ctx.activeTemplateIds.includes(t.id)) return false;
  return true;
}
function destCandidates(st, ctx) {
  const [lo, hi] = st.distance || [100, 100000];
  return ctx.locations.filter((loc) => {
    if (loc.id === ctx.hub.id) return false;
    const d = Math.hypot(loc.worldX - ctx.hub.worldX, loc.worldZ - ctx.hub.worldZ);
    if (d < lo || d > hi) return false;
    const dest = st.dest || {};
    if (dest.kinds && !dest.kinds.includes(loc.kind)) return false;
    if (dest.templates && !dest.templates.includes(loc.template)) return false;
    if (dest.factions && !dest.factions.includes(loc.faction)) return false;
    return loc.npcs.some((n) => npcMatches(n, st.target));
  });
}
function stageFeasible(t, ctx, giver) {
  for (const st of t.stages) {
    if (st.kind === "talk_target" || st.kind === "defeat_target") {
      if (!ctx.hub.npcs.some((n) => n.id !== giver.id && npcMatches(n, st.target)))
        return false;
    } else if (st.kind === "deliver_dest") {
      if (!destCandidates(st, ctx).length) return false;
    }
  }
  return true;
}
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

export function instantiateQuest(t, ctx, giver, period) {
  const rng = questRng(`${ctx.seed}|${t.id}|${ctx.hub.id}|${giver.id}|${period}|variant`);
  const instanceId = `q_${t.id}_${ctx.hub.id}_${giver.id}_${period}`;
  const item = t.items?.length ? pick(rng, t.items) : "물건";
  const place = t.places?.length ? pick(rng, t.places) : "거점 밖 길목";
  const gold = Math.round(rangeInt(rng, t.reward.goldRange) *
    (ctx.hub.kind === "border" ? frontQuestGoldFactor(ctx.frontBalance ?? 0) : 1)); // 접경 위험 수당
  const rewardItems = (t.reward.rewardItems || [])
    .filter((ri) => rng() < ri.chance)
    .map((ri) => ({ item: ri.item, count: ri.count }));
  let dest = null, destNpc = null;
  const deliverSpec = t.stages.find((s) => s.kind === "deliver_dest");
  if (deliverSpec) {
    dest = pick(rng, destCandidates(deliverSpec, ctx));
    destNpc = pick(rng, dest.npcs.filter((n) => npcMatches(n, deliverSpec.target)));
  }
  const vars = { giver: giver.name, item, place, hub: ctx.hub.name,
    dest: dest ? dest.name : "", target: destNpc ? destNpc.name : "" };
  const stages = t.stages.map((st, i) => {
    const count = st.count ? rangeInt(rng, st.count) : 1;
    const fieldPoint = () => {
      const [lo, hi] = st.distance || [90, 170];
      const dist = lo + rng() * (hi - lo), ang = rng() * Math.PI * 2;
      return { worldX: ctx.hub.worldX + Math.cos(ang) * dist,
               worldZ: ctx.hub.worldZ + Math.sin(ang) * dist };
    };
    switch (st.kind) {
      case "talk_giver":
        return { type: "talk", target: giver.id, hubId: ctx.hub.id,
          text: fill(st.text, vars), doneText: st.doneText && fill(st.doneText, vars) };
      case "talk_target": case "defeat_target": {
        const cands = ctx.hub.npcs.filter(
          (n) => n.id !== giver.id && npcMatches(n, st.target));
        // 의뢰는 기본적으로 한 구역 안에서완결된다 (crossZone 템플릿만 경계 횡단)
        const sameZone = (!t.crossZone && giver.zoneKind)
          ? cands.filter((n) => n.zoneKind === giver.zoneKind) : [];
        const target = pick(rng, sameZone.length ? sameZone : cands);
        const v = { ...vars, target: target.name };
        return { type: st.kind === "talk_target" ? "talk" : "defeat",
          target: target.id, hubId: ctx.hub.id, text: fill(st.text, v),
          doneText: st.doneText && fill(st.doneText, v) };
      }
      case "collect_hub":
        return { type: "collect", target: `${instanceId}_item${i}`, count,
          hubId: ctx.hub.id, label: item, text: fill(st.text, vars),
          spawn: { kind: "collect", where: "hub", name: item, count } };
      case "collect_field":
        return { type: "collect", target: `${instanceId}_item${i}`, count,
          ...fieldPoint(), radius: 8, label: item, text: fill(st.text, vars),
          spawn: { kind: "collect", where: "field", name: item, count } };
      case "reach_field":
        return { type: "reach", target: `${instanceId}_point${i}`,
          ...fieldPoint(), radius: 7, label: place, text: fill(st.text, vars) };
      case "defeat_spawn_hub": case "defeat_spawn_field": {
        const foe = st.foeNames?.length ? pick(rng, st.foeNames) : "도적";
        const v = { ...vars, foe };
        const where = st.kind === "defeat_spawn_hub" ? "hub" : "field";
        return { type: "defeat", target: `${instanceId}_foe${i}`, count,
          ...(where === "field" ? fieldPoint() : { hubId: ctx.hub.id }),
          radius: 8, label: foe, text: fill(st.text, v),
          spawn: { kind: "foe", where, name: foe, count,
            ...(st.foeLines?.length ? { line: pick(rng, st.foeLines) } : {}) } };
      }
      case "deliver_dest": {
        const v = { ...vars, target: destNpc.name, dest: dest.name };
        return { type: "talk", target: destNpc.id, hubId: dest.id,
          text: fill(st.text, v), doneText: st.doneText && fill(st.doneText, v) };
      }
      default: throw new Error(`모르는 퀘스트 단계 kind: ${st.kind}`);
    }
  });
  return {
    id: instanceId, templateId: t.id, scope: t.scope, source: t.source,
    title: fill(pick(rng, t.titles), vars), desc: fill(pick(rng, t.descs), vars),
    giver: giver.id, giverName: giver.name, stages,
    reward: { gold, standing: t.reward.standing, credit: t.reward.credit,
      gratitude: t.reward.gratitude, grudge: t.reward.grudge, reason: t.reward.reason,
      ...(rewardItems.length ? { items: rewardItems } : {}) },
    openable: t.openable ? { gold: Math.round(gold * 0.6), creditLoss: 8,
      rewardGold: Math.round(gold * 0.3) } : undefined,
    originHubId: ctx.hub.id, destHubId: dest?.id, cooldownDays: t.cooldownDays,
    orgHubId: orgQuestHubId({ originHubId: ctx.hub.id, source: t.source,
      giver: giver.id, giverRole: giver.role }),
  };
}

export const questOfferCap = (hubKind) =>
  hubKind === "city" ? 12 : hubKind === "border" ? 9 : 7;
export const questHubQuota = (hubKind) => Math.ceil(questOfferCap(hubKind) * 0.7);

/** 현재 시점·거점에서 의뢰인들이 내는 가용 의뢰 (코어 generateQuestOffers 미러).
 *  거점 내 의뢰가 상한의 70%까지 먼저 채워진다 (초반 거점 내 콘텐츠 보장). */
export function generateQuestOffers(ctx = questContext()) {
  const period = questPeriodOf(ctx.gameMin);
  const candidates = [];
  for (const t of questTemplates()) {
    if (!templateConditionsOk(t, ctx)) continue;
    for (const giver of ctx.hub.npcs) {
      if (!npcMatches(giver, t.giver)) continue;
      if (!questGiverAvailable(giver, ctx.gameMin)) continue; // 일과 연동
      if (!stageFeasible(t, ctx, giver)) continue;
      const roll = questRng(`${ctx.seed}|${t.id}|${ctx.hub.id}|${giver.id}|${period}`)();
      if (roll < t.chance) candidates.push({ t, giver, score: roll / t.chance });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const perGiver = new Map(), seen = new Set(), offers = [];
  const cap = questOfferCap(ctx.hub.kind);
  const take = (hubOnly, limit) => {
    for (const c of candidates) {
      if (offers.length >= limit) break;
      if (hubOnly && c.t.scope !== "hub") continue;
      const key = `${c.t.id}|${c.giver.id}`;
      if (seen.has(key) || (perGiver.get(c.giver.id) || 0) >= 2) continue;
      seen.add(key);
      perGiver.set(c.giver.id, (perGiver.get(c.giver.id) || 0) + 1);
      offers.push(instantiateQuest(c.t, ctx, c.giver, period));
    }
  };
  take(true, questHubQuota(ctx.hub.kind));
  take(false, cap);
  return offers;
}

// ---------- 은원 연쇄 의뢰 (수주 경로 3, 코어 generateLedgerQuestOffers 미러) ----------
// 풀 템플릿이 아니라 미정산 은원 장부에서 의뢰가 발생한다. 현재 거점에
// 실제로 있는 NPC(S.npcs)와 연결된 항목만 제안하고, 완료하면 원본 장부가
// 실제로 정산되므로 같은 장부로 반복 파밍할 수 없다.
export const LEDGER_QUEST_MIN_AMOUNT = 10;
export const LEDGER_SETTLE_CAP = {
  gratitude_call: 20, gratitude_repay: 20, grudge_duel: 15, grudge_reconcile: 25,
};
export const LEDGER_COOLDOWN_DAYS = {
  gratitude_call: 4, gratitude_repay: 4, grudge_duel: 6, grudge_reconcile: 6,
};
export const LEDGER_REPAY_ABANDON_SETTLE = 5;
export const ledgerQuestTemplateId = (kind, npcId) => `ledger_${kind}_${npcId}`;
export const ledgerQuestActiveKey = (npcId, entryKind) => `${npcId}|${entryKind}`;

/** 주이야기 인물·조직·적대 NPC는 은원 의뢰 상대가 되지 않는다. */
export function ledgerQuestNpcEligible(npc) {
  if (!npc.id || npc.active === false || npc.dead || npc.downed || npc.aggressor)
    return false;
  if (npc.id.startsWith("story_") || npc.id.startsWith("sect_")) return false;
  if (npc.role === "bandit" || npc.role === "revenge") return false;
  if (npc.job === "story_foe") return false;
  return true;
}
const LEDGER_FOE_NAMES = ["도전 상대", "객잔 무뢰배", "길목 왈패", "떠돌이 검객"];
const LEDGER_FOE_LINES = [
  "은원은 칼로 갚는 법이지. 덤벼라!",
  "체면이 걸린 승부다. 물러서지 마라!",
  "말로 풀 일은 지났다. 손을 보자!",
];

/**
 * 미정산 장부에서 은원 의뢰 생성 (코어 미러).
 * 내가 진 은혜=상대의 부탁, 상대가 진 은혜=보은 사례,
 * 상대의 원한=도전장/화해 두 갈래. 원한이 있으면 은혜보다 먼저 푼다.
 */
export function generateLedgerQuestOffers(ctx) {
  const present = new Map();
  for (const npc of ctx.npcs)
    if (ledgerQuestNpcEligible(npc) && !present.has(npc.id)) present.set(npc.id, npc);
  const offers = [];
  for (const npc of present.values()) {
    const unsettled = ctx.ledger.filter((e) => !e.settled &&
      e.amount >= LEDGER_QUEST_MIN_AMOUNT &&
      ((e.subjectId === npc.id && e.targetId === ctx.playerId) ||
       (e.subjectId === ctx.playerId && e.targetId === npc.id && e.kind === "gratitude")));
    const grudge = unsettled.find((e) => e.kind === "grudge");
    const entries = grudge
      ? [{ entry: grudge, kinds: ["grudge_duel", "grudge_reconcile"] }]
      : unsettled.filter((e) => e.kind === "gratitude").map((entry) => ({
          entry,
          kinds: [entry.subjectId === ctx.playerId ? "gratitude_call" : "gratitude_repay"],
        }));
    for (const { entry, kinds } of entries) {
      if (ctx.activeLedgerKeys.includes(ledgerQuestActiveKey(npc.id, entry.kind)))
        continue;
      const generation = ctx.ledger.filter((e) => e.settled &&
        e.subjectId === entry.subjectId && e.targetId === entry.targetId &&
        e.kind === entry.kind).length;
      for (const kind of kinds) {
        const templateId = ledgerQuestTemplateId(kind, npc.id);
        if ((ctx.cooldownUntil[questCooldownKey(templateId, ctx.hubId)] || 0) > ctx.gameMin)
          continue;
        offers.push(instantiateLedgerQuest(ctx, npc, entry, kind, generation,
          [...present.values()]));
      }
    }
  }
  return offers;
}
function instantiateLedgerQuest(ctx, npc, entry, kind, generation, present) {
  const settle = Math.min(entry.amount, LEDGER_SETTLE_CAP[kind]);
  const instanceId =
    `q_ledger_${kind}_${ctx.hubId}_${npc.id}_g${generation}_a${Math.round(entry.amount)}`;
  const rng = questRng(`${ctx.seed}|ledger|${kind}|${ctx.hubId}|${npc.id}|g${generation}`);
  const meta = { kind, subjectId: entry.subjectId, targetId: entry.targetId,
    entryKind: entry.kind, settleAmount: settle, reason: entry.reason };
  const base = { id: instanceId, templateId: ledgerQuestTemplateId(kind, npc.id),
    scope: "hub", source: "ledger", giver: npc.id, giverName: npc.name,
    originHubId: ctx.hubId, cooldownDays: LEDGER_COOLDOWN_DAYS[kind],
    orgHubId: null, ledger: meta };
  const talkGiver = (text, doneText) =>
    ({ type: "talk", target: npc.id, hubId: ctx.hubId, text, doneText });
  switch (kind) {
    case "gratitude_call": {
      const others = present.filter((n) => n.id !== npc.id);
      const sameZone = npc.zoneKind
        ? others.filter((n) => n.zoneKind === npc.zoneKind) : [];
      const pool = sameZone.length ? sameZone : others;
      const target = pool.length ? pick(rng, pool) : null;
      return { ...base,
        title: `은혜 갚기: ${npc.name}의 부탁`,
        desc: `${npc.name}: “지난 일(${entry.reason})로 신세를 졌으니, 이 부탁 하나로 ` +
          `은혜를 없던 걸로 합시다. 이 보따리를 ${target ? target.name : "내게"}에게 ` +
          `전해 주시오.” (은혜 ${Math.round(entry.amount)} 중 ${settle} 정산)`,
        stages: [
          { type: "collect", target: `${instanceId}_item0`, count: 1, hubId: ctx.hubId,
            label: "맡긴 보따리", text: `${npc.name}이(가) 맡긴 보따리 챙기기`,
            spawn: { kind: "collect", where: "hub", name: "맡긴 보따리", count: 1 } },
          target
            ? { type: "talk", target: target.id, hubId: ctx.hubId,
                text: `${target.name}에게 보따리 전하기`,
                doneText: `${target.name}이(가) 보따리를 받았다. ${npc.name}과의 은혜가 정리됐다.` }
            : talkGiver(`${npc.name}에게 보따리 건네기`,
                `${npc.name}: “고맙소. 은혜는 이걸로 갚은 셈 치겠소.”`),
        ],
        reward: { standing: 2, credit: 3, reason: "은혜를 갚음" },
        openable: { gold: 15 + settle, creditLoss: 8, rewardGold: 0 },
        abandonCreditLoss: 8 };
    }
    case "gratitude_repay": {
      const foe = pick(rng, LEDGER_FOE_NAMES);
      return { ...base,
        title: `보은: ${npc.name}의 사례`,
        desc: `${npc.name}: “지난 일(${entry.reason})의 은혜를 갚고 싶소. 다만 요즘 ` +
          `행패 부리는 자가 있어 사례를 준비하기 어렵소. 그자를 물리쳐 주면 ` +
          `제대로 갚겠소.” (은혜 ${Math.round(entry.amount)} 중 ${settle} 정산)`,
        stages: [
          { type: "defeat", target: `${instanceId}_foe0`, count: 1, hubId: ctx.hubId,
            label: foe, text: `${npc.name}을(를) 괴롭히는 ${foe} 물리치기`,
            spawn: { kind: "foe", where: "hub", name: foe, count: 1,
              line: "남의 일에 끼어들지 마라!" } },
          talkGiver(`${npc.name}에게 돌아가 사례 받기`,
            `${npc.name}: “은혜를 조금이나마 갚았소. 잊지 않겠소.”`),
        ],
        reward: { gold: 10 + settle * 2, standing: 2, reason: "보은을 받음",
          items: [{ item: "wound_powder", count: 1 }] },
        abandonCreditLoss: 2 };
    }
    case "grudge_duel": {
      const foe = pick(rng, LEDGER_FOE_NAMES);
      return { ...base,
        title: `도전장: ${npc.name}의 원한`,
        desc: `${npc.name}: “지난 일(${entry.reason})을 잊지 않았소. 말로 풀 생각은 ` +
          `없으니, 내세운 상대와 승부를 보시오. 지면 원한은 더 깊어질 것이오.” ` +
          `(이기면 원한 ${Math.round(entry.amount)} 중 ${settle} 정산)`,
        stages: [
          { type: "defeat", target: `${instanceId}_foe0`, count: 1, hubId: ctx.hubId,
            label: foe, text: `${npc.name}이(가) 내세운 ${foe}와 승부하기`,
            spawn: { kind: "foe", where: "hub", name: foe, count: 1,
              line: pick(rng, LEDGER_FOE_LINES) } },
          talkGiver(`${npc.name}에게 승부 결과 알리기`,
            `${npc.name}: “…졌소. 원한은 이걸로 접겠소.”`),
        ],
        reward: { gold: 8 + settle, standing: 4, reason: "도전장에서 승부를 봄" },
        abandonCreditLoss: 5 };
    }
    case "grudge_reconcile": {
      return { ...base,
        title: `화해: ${npc.name}에게 배상하기`,
        desc: `${npc.name}: “지난 일(${entry.reason})의 원한을 풀고 싶다면, 배상 ` +
          `보따리를 마련해 직접 건네시오. 진심이 보이면 원한을 접겠소.” ` +
          `(원한 ${Math.round(entry.amount)} 중 ${settle} 정산)`,
        stages: [
          { type: "collect", target: `${instanceId}_item0`, count: 1, hubId: ctx.hubId,
            label: "배상 보따리", text: "배상 보따리 마련하기",
            spawn: { kind: "collect", where: "hub", name: "배상 보따리", count: 1 } },
          talkGiver(`${npc.name}에게 배상 보따리 건네기`,
            `${npc.name}: “이 정도면… 원한을 접겠소.”`),
        ],
        reward: { standing: 3, credit: 4, reason: "화해함" },
        openable: { gold: 20 + settle, creditLoss: 8, rewardGold: 0 },
        abandonCreditLoss: 5 };
    }
    default: throw new Error(`모르는 은원 의뢰 kind: ${kind}`);
  }
}
/** 지금 거점에 실제로 있는 NPC(S.npcs)와 연결된 은원 의뢰. */
export function ledgerQuestOffersHere(gameMin = S.gameMin) {
  if (S.wilderness) return [];
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  if (!loc) return [];
  const info = new Map(hubNpcInfos(loc).map((n) => [n.id, n]));
  const npcs = S.npcs.map((n) => ({ id: n.id, name: n.name, role: n.role,
    job: n.job || info.get(n.id)?.job, zoneKind: info.get(n.id)?.zoneKind || null,
    active: n.active, dead: n.dead, downed: n.downed,
    aggressor: n.aggressor || n.questFoe }));
  return generateLedgerQuestOffers({
    seed: S.questSeed, gameMin, playerId: "player",
    hubId: S.locationId, hubName: loc.name, npcs,
    ledger: S.ledger.map((e) => ({ subjectId: e.subject,
      targetId: e.target || (e.subject === "player" ? null : "player"),
      kind: e.kind, amount: e.amount, reason: e.reason, settled: e.settled })),
    cooldownUntil: S.questCooldowns,
    activeLedgerKeys: activeCityQuests().filter(({ def }) => def.ledger)
      .map(({ def }) => ledgerQuestActiveKey(def.giver, def.ledger.entryKind)),
  });
}
/** 장부 항목 정산. 원한이 복수 임계(25) 아래로 내려가면 복수 예고를 거둔다. */
function settleLedgerEntryGame(meta, amount) {
  const entry = S.ledger.find((e) => e.subject === meta.subjectId &&
    (e.target || "player") === meta.targetId && e.kind === meta.entryKind && !e.settled);
  if (!entry) return null;
  const settledAmount = Math.min(amount, entry.amount);
  entry.amount -= settledAmount;
  if (entry.amount <= 0) { entry.amount = 0; entry.settled = true; }
  let revengeOff = false;
  if (entry.kind === "grudge" && entry.amount < 25 && S.revenge?.forId === entry.subject) {
    S.revenge = null; revengeOff = true;
  }
  return { settledAmount, fullySettled: entry.settled, revengeOff };
}

/** 지금 이 거점에서 받을 수 있는 의뢰 목록 (시점마다 달라진다). */
export function questDefsHere(gameMin = S.gameMin) {
  if (S.wilderness) return [];
  // 풀 의뢰 + 은원 연쇄 의뢰. 은원은 관계에서 발생해 풀 상한과 별도로 붙는다.
  return [...generateQuestOffers(questContext(gameMin)),
    ...ledgerQuestOffersHere(gameMin)]
    .filter((q) => !S.cityQuests[q.id]);
}
export function questDefById(id) {
  const prog = S.cityQuests[id];
  if (prog?.def) return prog.def;
  return questDefsHere().find((q) => q.id === id) || null;
}
export function questProgress(id) { return S.cityQuests[id] || null; }
export function currentStageOf(def, prog) {
  if (!def || !prog || prog.state !== "active") return null;
  return def.stages[prog.stage] || null;
}
/** 이 NPC가 지금 주는 의뢰 (없을 수도 있고, 시점이 바뀌면 달라진다). */
export function questsOfferedBy(npcId) {
  return questDefsHere().filter((q) => q.giver === npcId);
}
/** 진행 중인 의뢰 목록 (거점을 떠나도 유지, HUD/패널용). */
export function activeCityQuests() {
  return Object.values(S.cityQuests)
    .filter((prog) => prog.state === "active" && prog.def)
    .map((prog) => ({ def: prog.def, prog }));
}

export function acceptCityQuest(id) {
  const def = questDefById(id);
  if (!def || S.cityQuests[id]) return false;
  const prog = { questId: id, state: "active", stage: 0, count: 0,
    opened: false, acceptedGameMin: S.gameMin, def, spawned: {} };
  S.cityQuests[id] = prog;
  const reserved = def.ledger ? null : reserveOrgQuestRewardFor(def); // 은원은 개인 관계
  let orgText = "";
  if (reserved) {
    prog.orgReservedGold = reserved.reservedGold;
    prog.orgReservedItems = reserved.reservedItems;
    prog.orgMissingItems = reserved.missingItems;
    orgText = ` · ${reserved.def.orgName} 금고 보상 ${reserved.reservedGold}냥 예약` +
      (reserved.shortfallGold ? ` (부족 ${reserved.shortfallGold}냥은 완료 때 정산)` : "");
  }
  toast(`📜 의뢰 수락: ${def.title}${orgText}`, reserved ? 4200 : 2600); // 목표는 퀘스트 트래커 한 곳에만 표시
  spawnQuestEntities();
  return true;
}
function setCooldown(def) {
  if (!def.templateId || !def.originHubId) return;
  S.questCooldowns[questCooldownKey(def.templateId, def.originHubId)] =
    S.gameMin + (def.cooldownDays || 0) * 1440;
}
function applyReward(def, prog) {
  const p = S.player, r = def.reward || {};
  let gold = r.gold || 0;
  if (prog.opened && def.openable) gold = def.openable.rewardGold;
  const orgReservedItems = [...(prog.orgReservedItems || [])];
  const orgSettled = def.ledger ? null : settleOrgQuestRewardFor(def, prog, gold);
  if (orgSettled) gold = orgSettled.paidGold;
  p.gold += gold;
  if (r.standing) p.standing = clampStanding(p.standing + r.standing);
  if (r.credit) p.credit = Math.max(0, Math.min(100, p.credit + r.credit));
  const ledgerSettled = def.ledger && !(prog.opened && def.openable)
    ? settleLedgerEntryGame(def.ledger, def.ledger.settleAmount) : null;
  const reason = r.reason || def.title;
  if (r.gratitude) addLedger(def.giver, "player", "gratitude", r.gratitude, reason);
  if (r.grudge) addLedger(def.giver, "player", "grudge", r.grudge, reason);
  if (prog.opened && def.openable)
    addLedger(def.giver, "player", "grudge", 10, "맡긴 물건이 열려 있었다");
  const parts = [];
  if (gold) parts.push(orgSettled ? `${orgSettled.def.orgName} 금고 ${gold}냥` : `${gold}냥`);
  if (orgSettled?.debtGold)
    parts.push(`미지급 빚 ${orgSettled.debtGold}냥 (장물전당포·창고지기에게 청구)`);
  const grantItems = orgSettled
    ? [...orgReservedItems, ...orgSettled.grantedItems]
    : (r.items || []);
  for (const ri of grantItems) {
    if (!grantItem(ri.item, ri.count)) continue;
    const def = itemDefById(ri.item);
    parts.push(`${def.icon} ${def.name} ${ri.count}개`);
  }
  if (ledgerSettled)
    parts.push(`${def.ledger.entryKind === "gratitude" ? "은혜" : "원한"} 정산 ` +
      `${ledgerSettled.settledAmount}${ledgerSettled.fullySettled ? " (종결)" : ""}`);
  if (ledgerSettled?.revengeOff) parts.push("복수 예고 해제");
  if (def.ledger && prog.opened && def.openable) parts.push("보따리를 열어 정산 무산");
  if (r.standing) parts.push(`평판 ${r.standing > 0 ? "+" : ""}${r.standing}`);
  if (r.credit) parts.push(`신용 ${r.credit > 0 ? "+" : ""}${r.credit}`);
  const contribText = contributionForCompletedQuest(def); // 문파 의뢰면 공헌도 오른다
  if (contribText) parts.push(contribText.replace(/^ · /, ""));
  const ownSectText = playerSectQuestText(def); // 자기 문파면 문파 공헌·평판 (player-sect.js)
  if (ownSectText) parts.push(ownSectText);
  const frontText = frontQuestCompleted(def.templateId); // 접경 의뢰는 전선을 민다
  if (frontText) parts.push(`⚔ ${frontText}`);
  playSfx("questComplete");
  toast(`✅ 의뢰 완료: ${def.title}${parts.length ? ` (${parts.join(" · ")})` : ""}`, 3800);
  checkTitleChange();
}

/**
 * 단계 이벤트 판정. talk/collect/defeat/reach가 현재 단계와 맞으면 진행한다.
 * talk/defeat는 단계가 지정한 거점(hubId)에서만, 스폰 적은 id 접두사로 센다.
 */
export function questEvent(type, target) {
  const advanced = [];
  for (const { def, prog } of activeCityQuests()) {
    const st = currentStageOf(def, prog);
    if (!st || st.type !== type) continue;
    const targetOk = st.spawn?.kind === "foe"
      ? typeof target === "string" && target.startsWith(st.target)
      : st.target === target;
    if (!targetOk) continue;
    if ((type === "talk" || type === "defeat") && st.hubId && !st.spawn &&
        (S.wilderness || S.locationId !== st.hubId)) continue;
    if (st.type === "collect" || (st.type === "defeat" && (st.count || 1) > 1)) {
      prog.count++;
      if (prog.count < (st.count || 1)) {
        toast(`📜 ${st.text} (${prog.count}/${st.count})`, 2200);
        advanced.push(def);
        continue;
      }
    }
    prog.stage++;
    prog.count = 0;
    if (st.doneText) toast(st.doneText, 3200);
    if (prog.stage >= def.stages.length) {
      prog.state = "done";
      setCooldown(def);
      applyReward(def, prog);
    } else {
      toast(`📜 ${def.title}: ${def.stages[prog.stage].text}`, 3200);
      spawnQuestEntities();
    }
    advanced.push(def);
  }
  return advanced;
}

export function abandonCityQuest(id) {
  const prog = S.cityQuests[id], def = prog?.def;
  if (!def || prog.state !== "active") return false;
  const orgRefund = def.ledger ? null : refundOrgQuestRewardFor(def, prog);
  prog.state = "abandoned";
  setCooldown(def);
  // 문파 의뢰를 저버리면 공헌이 깎인다 (소속 의무의 대가)
  if (currentSect() && ["sect", "magyo", "sapa", "ally"].includes(def.source) &&
      (def.originHubId === currentSect().homeHubId || (currentSect().branchHubIds || []).includes(def.originHubId)))
    affiliation().contribution = Math.max(0, affiliation().contribution - 5);
  const loss = def.abandonCreditLoss ?? 5;
  S.player.credit = Math.max(0, S.player.credit - loss);
  let ledgerText = "";
  if (def.ledger?.kind === "gratitude_repay") {
    const r = settleLedgerEntryGame(def.ledger, LEDGER_REPAY_ABANDON_SETTLE);
    if (r) ledgerText = ` · 은혜 ${r.settledAmount} 가벼워짐`;
  } else {
    addLedger(def.giver, "player", "grudge", 5, "의뢰를 저버림");
  }
  toast(`의뢰를 포기했다: ${def.title} (신용 -${loss}${ledgerText}` +
    `${orgRefund?.refunded ? ` · ${orgRefund.def.orgName} 금고 예약 ${orgRefund.refunded}냥 반환` : ""})`, 3400);
  return true;
}

/** 보따리 열기: 사파식 해법. 내용물 획득·신용 하락·완료 보상 감소. */
export function openCityQuestParcel(id) {
  const prog = S.cityQuests[id], def = prog?.def;
  if (!def || !def.openable || prog.opened || prog.state !== "active") return false;
  prog.opened = true;
  S.player.gold += def.openable.gold;
  S.player.credit = Math.max(0, S.player.credit - def.openable.creditLoss);
  toast(`보따리를 열었다… 금화 ${def.openable.gold}냥이 들어 있다. (신용 -${def.openable.creditLoss}` +
    `${def.ledger ? " · 은원 정산은 무산된다" : ""})`, 3400);
  return true;
}

/** 수주 거점·의뢰인 표기 (어디서 누구에게 받았는지). */
export function questOriginLabel(def) {
  const hub = WORLD_LOCATIONS.find((l) => l.id === def.originHubId);
  const parts = [hub ? hub.name : def.originHubId, def.giverName].filter(Boolean);
  return parts.length ? parts.join(" · ") : "";
}

/** HUD 한 줄 요약: 진행 중 의뢰의 현재 단계. */
export function cityQuestHudLine() {
  const act = activeCityQuests();
  if (!act.length) return "";
  const { def, prog } = act[0];
  const st = currentStageOf(def, prog);
  const count = st && st.count > 1 ? ` (${prog.count}/${st.count})` : "";
  const more = act.length > 1 ? ` 외 ${act.length - 1}건` : "";
  const origin = questOriginLabel(def);
  return `📜 ${def.title}${origin ? ` (${origin})` : ""}: ${st ? st.text : ""}${count}${more}`;
}

// ---------- 퀘스트 대상 스폰 (수집물·적·조사 지점) ----------
// 거점 안 수집물은 기존 수집물 자리(운하 약초 등)를 재활용해 눈에 띄는 곳에,
// 야외 대상은 인스턴스에 고정된 월드 지점 근처에 스폰한다. 청크가 바뀌면
// spawnQuestEntities가 다시 불려 현재 씬 기준으로 재배치한다.
function spawnCollectible(tag, name, x, z, y = 0) {
  // 야외 지면은 지붕·성벽 플랫폼을 제외하는 spawnSurfaceHeight — 예전 groundHeight(...,99)는
  // 발끝 제한이 없어 가장 높은 플랫폼(객잔 지붕) 위에 보물·표식을 띄웠다.
  const py = S.wilderness && y === 0 ? spawnSurfaceHeight(x, z) : y;
  const g = new THREE.Group(); g.position.set(x, py, z);
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(0.7, 0.5, 0.7, 0x8a6a44, 0, 0.25, 0);
  box(0.5, 0.35, 0.5, 0xc2a878, 0, 0.65, 0);
  M.chunkGroup = saved;
  const lb = label(name, "#b8ffb8");
  lb.position.set(0, 1.35, 0); lb.scale.set(1.7, 0.42, 1); g.add(lb);
  tagOccluder(g, "never");
  S.collectibles.push({ tag, label: name, x, y: py, z, group: g, taken: false, quest: true });
}
function spawnFoe(id, name, x, z, line, y = 0) {
  if (S.npcs.some((n) => n.id === id)) return;
  // makeNpc(y=0)는 groundHeight(...,99)로 지붕 위를 고른다 — 야외 적은 실제 지면에 세운다.
  const fy = S.wilderness && y === 0 ? spawnSurfaceHeight(x, z) : y;
  const foe = makeNpc(id, name, x, z, 0x5a3a3a, line || "뭘 봐! 돈 내놔!", "bandit", fy);
  foe.aggressor = true;
  foe.maxHp = 55; foe.hp = 55;
  foe.questFoe = true;
}
function spawnReachMarker(st, x, z, y = 0) {
  const py = S.wilderness && y === 0 ? spawnSurfaceHeight(x, z) : y;
  const g = new THREE.Group(); g.position.set(x, py, z);
  M.chunkGroup.add(g);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.3 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
  tagOccluder(g, "never");
  const lb = label(st.label || "조사 지점", "#ffd75e");
  lb.position.y = 2.2; lb.scale.set(2.2, 0.55, 1); g.add(lb);
}
export function spawnQuestEntities(reset = false) {
  if (!M.chunkGroup) return;
  for (const { def, prog } of activeCityQuests()) {
    if (reset) prog.spawned = {};
    const st = currentStageOf(def, prog);
    if (!st) continue;
    const key = `${prog.stage}:${S.wilderness ? "wild" : S.locationId}`;
    if (prog.spawned?.[key]) continue;
    const inField = !!S.wilderness;
    if (st.spawn?.where === "hub" && !inField && S.locationId === (st.hubId || def.originHubId)) {
      // 건물 안·경사로 아래/위·물에 생기지 않게 접근 가능한 평지를 찾는다.
      // (예전에는 y=0 고정이라 테라스 거점에서는 경사로 밑 땅에 묻혔다)
      const giver = S.npcs.find((n) => n.id === def.giver);
      const avoidRects = [...(S.openBuildings || []), ...(S.closedHalls || [])];
      const placed = S.collectibles.filter((c) => c.quest)
        .map((c) => ({ x: c.x, z: c.z }));
      const flatNear = (ax, az) => accessibleFlatSpotNear(ax, az,
        { avoidRects, avoidPoints: placed });
      if (st.spawn.kind === "collect") {
        const spots = S.collectibles.filter((c) => !c.quest);
        for (let i = 0; i < st.spawn.count; i++) {
          const spot = spots.length ? spots[(i * 3 + def.id.length) % spots.length] : null;
          const anchor = spot || (giver ? giver.pos : { x: 0, z: 3 });
          const flat = flatNear(anchor.x, anchor.z) ||
            (giver ? flatNear(giver.pos.x, giver.pos.z) : null);
          if (!flat) continue; // 평지를 못 찾으면 묻힌 아이템을 만들지 않는다
          placed.push(flat);
          spawnCollectible(st.target, st.spawn.name, flat.x, flat.z, flat.y);
        }
      } else {
        for (let i = 0; i < st.spawn.count; i++) {
          const flat = flatNear((giver ? giver.pos.x : 0) + 10 + i * 3,
            (giver ? giver.pos.z : 0) + 6);
          if (!flat) continue;
          placed.push(flat);
          spawnFoe(`${st.target}_${i}`, st.spawn.name,
            flat.x, flat.z, st.spawn.line, flat.y);
        }
      }
      (prog.spawned ||= {})[key] = true;
    } else if (inField && st.worldX !== undefined) {
      const lx = st.worldX - S.wilderness.worldX0;
      const lz = st.worldZ - S.wilderness.worldZ0;
      if (st.spawn?.kind === "collect") {
        for (let i = 0; i < st.spawn.count; i++)
          spawnCollectible(st.target, st.spawn.name,
            lx + Math.cos(i * 2.1) * 2.5, lz + Math.sin(i * 2.1) * 2.5);
      } else if (st.spawn?.kind === "foe") {
        for (let i = 0; i < st.spawn.count; i++)
          spawnFoe(`${st.target}_${i}`, st.spawn.name, lx + (i - 0.5) * 3, lz - 2, st.spawn.line);
      } else if (st.type === "reach") {
        spawnReachMarker(st, lx, lz);
      }
      (prog.spawned ||= {})[key] = true;
    }
  }
}
/** 야외 조사 지점 도달 판정 (sim 틱에서 호출). */
export function updateQuestReach() {
  if (!S.wilderness) return;
  const w = S.wilderness;
  for (const { def, prog } of activeCityQuests()) {
    const st = currentStageOf(def, prog);
    if (!st || st.type !== "reach" || st.worldX === undefined) continue;
    if (Math.hypot(w.worldX - st.worldX, w.worldZ - st.worldZ) <= (st.radius || 7))
      questEvent("reach", st.target);
  }
}
