// quests.js — 퀘스트 풀 엔진 (docs/quests.md)
// 퀘스트 종류는 data/quests.json 템플릿에 있고, 시점(6게임시간 구간)·조건·
// 확률·쿨다운으로 가용 의뢰가 결정적 시드 랜덤으로 생성된다. 규칙은
// src/core/quests.ts(generateQuestOffers 등)와 같은 알고리즘의 미러다.
// 수락한 인스턴스는 정의 스냅샷을 들고 있어 거점을 떠나도(야외·장거리)
// 단계가 유지된다. 기존 객잔 의뢰 2종은 actions.js에 그대로 있다.
import { WORLD_LOCATIONS, hubLayoutOf, hubWorldPos, questTemplates } from "./data.js?v=202612281038";
import { M, S, checkTitleChange } from "./state.js?v=202612281038";
import { clampStanding, inferNpcJob } from "./rules.js?v=202612281038";
import { addLedger } from "./systems.js?v=202612281038";
import { toast } from "./ui.js?v=202612281038";
import { makeNpc } from "./characters.js?v=202612281038";
import { grantItem, itemDefById } from "./economy.js?v=202612281038";
import { questGiverAvailable } from "./schedule.js?v=202612281038";
import { affiliation, contributionForCompletedQuest, currentSect } from "./sects.js?v=202612281038";
import { playerSectQuestText } from "./player-sect.js?v=202612281038";
import { box, label } from "./scene.js?v=202612281038";
import { playSfx } from "./audio.js?v=202612281038";
import { effectiveHubFaction, frontQuestCompleted, frontQuestGoldFactor, frontline } from "./frontline.js?v=202612281038";
import { orgQuestHubId, refundOrgQuestRewardFor, reserveOrgQuestRewardFor, settleOrgQuestRewardFor } from "./org-vault.js?v=202612281038";
import { tagOccluder } from "./occluder.js?v=202612281038";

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
    return layout.npcs.filter((n) => !n.inactive).map((n) => ({
      id: n.id, name: n.name, job: n.job || inferNpcJob(n.name, n.role),
      role: n.role, zoneKind: zoneKind[n.zone] || n.zone || null,
    }));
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

/** 지금 이 거점에서 받을 수 있는 의뢰 목록 (시점마다 달라진다). */
export function questDefsHere(gameMin = S.gameMin) {
  if (S.wilderness) return [];
  return generateQuestOffers(questContext(gameMin))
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
  const reserved = reserveOrgQuestRewardFor(def);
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
  const orgSettled = settleOrgQuestRewardFor(def, prog, gold);
  if (orgSettled) gold = orgSettled.paidGold;
  p.gold += gold;
  if (r.standing) p.standing = clampStanding(p.standing + r.standing);
  if (r.credit) p.credit = Math.max(0, Math.min(100, p.credit + r.credit));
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
  const orgRefund = refundOrgQuestRewardFor(def, prog);
  prog.state = "abandoned";
  setCooldown(def);
  // 문파 의뢰를 저버리면 공헌이 깎인다 (소속 의무의 대가)
  if (currentSect() && ["sect", "magyo", "sapa", "ally"].includes(def.source) &&
      (def.originHubId === currentSect().homeHubId || (currentSect().branchHubIds || []).includes(def.originHubId)))
    affiliation().contribution = Math.max(0, affiliation().contribution - 5);
  const loss = def.abandonCreditLoss ?? 5;
  S.player.credit = Math.max(0, S.player.credit - loss);
  addLedger(def.giver, "player", "grudge", 5, "의뢰를 저버림");
  toast(`의뢰를 포기했다: ${def.title} (신용 -${loss}` +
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
  toast(`보따리를 열었다… 금화 ${def.openable.gold}냥이 들어 있다. (신용 -${def.openable.creditLoss})`, 3400);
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
function spawnCollectible(tag, name, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(0.7, 0.5, 0.7, 0x8a6a44, 0, 0.25, 0);
  box(0.5, 0.35, 0.5, 0xc2a878, 0, 0.65, 0);
  M.chunkGroup = saved;
  const lb = label(name, "#b8ffb8");
  lb.position.set(0, 1.35, 0); lb.scale.set(1.7, 0.42, 1); g.add(lb);
  tagOccluder(g, "never");
  S.collectibles.push({ tag, label: name, x, z, group: g, taken: false, quest: true });
}
function spawnFoe(id, name, x, z, line) {
  if (S.npcs.some((n) => n.id === id)) return;
  const foe = makeNpc(id, name, x, z, 0x5a3a3a, line || "뭘 봐! 돈 내놔!", "bandit", 0);
  foe.aggressor = true;
  foe.maxHp = 55; foe.hp = 55;
  foe.questFoe = true;
}
function spawnReachMarker(st, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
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
      if (st.spawn.kind === "collect") {
        // 기존 수집물 자리를 재활용 (없으면 의뢰인 근처)
        const spots = S.collectibles.filter((c) => !c.quest);
        const giver = S.npcs.find((n) => n.id === def.giver);
        for (let i = 0; i < st.spawn.count; i++) {
          const spot = spots.length ? spots[(i * 3 + def.id.length) % spots.length] : null;
          const x = spot ? spot.x + 1.2 : (giver ? giver.pos.x + 3 + i * 2 : i * 2);
          const z = spot ? spot.z + 0.8 : (giver ? giver.pos.z + 3 : 3);
          spawnCollectible(st.target, st.spawn.name, x, z);
        }
      } else {
        const giver = S.npcs.find((n) => n.id === def.giver);
        for (let i = 0; i < st.spawn.count; i++)
          spawnFoe(`${st.target}_${i}`, st.spawn.name,
            (giver ? giver.pos.x : 0) + 10 + i * 3, (giver ? giver.pos.z : 0) + 6,
            st.spawn.line);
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
