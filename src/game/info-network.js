// info-network.js — 개방 정보망 혜택 (코어 src/core/info-network.ts 미러 + 런타임)
// 설계 docs/info-network.md. 개방 소속/지위·공헌과 신용에 따라 거지·개방
// 제자에게서 더 싸거나 무료로, 더 먼 거점·전선·현상금/토벌/복수·의뢰·길
// 소식을 듣는다. 소식은 실제 게임 상태(현상금 장부·은원·길 소식·전선·
// 의뢰 제안·길 위 사건)에서만 파생한다. 비소속자는 정보상/거지에게
// 정가로 기본 소식을 사고, 점소이 정보 거래(actions.buyInfo)는 그대로다.
import { S } from "./state.js?v=202612311700";
import { toast } from "./ui.js?v=202612311700";
import { WORLD_LOCATIONS, hubLayoutOf, hubWorldPos } from "./data.js?v=202612311700";
import { CRIME_NAME } from "./rules.js?v=202612311700";
import { affiliation, gaebangRank, rankForContribution } from "./sects.js?v=202612311700";
import { bountyPosterLine, bountyState, bountyTier } from "./crime.js?v=202612311700";
import { frontIsNoteworthy, frontStatusLine, frontline } from "./frontline.js?v=202612311700";
import { factionTrendLine, factionTrends } from "./road-events.js?v=202612311700";
import { activeCityQuests, currentStageOf, generateQuestOffers, questContext } from "./quests.js?v=202612311700";
import { storyObjectiveHubId, storyObjectiveText, storyState } from "./story.js?v=202612311700";
import { investigationStage } from "./systems.js?v=202612311700";
import { pursuitState } from "./taboo-aftermath.js?v=202612311700";
import { bearingName } from "./directions.js?v=202612311700";
import { formatGameMeters } from "./distance.js?v=202612311700";

// ---------- 코어 미러 (src/core/info-network.ts와 같은 규칙) ----------
export const GAEBANG_SECT_ID = "gaebang";
export const INFO_TOPICS = ["danger", "world", "work", "roads"];
export const INFO_TOPIC_LABEL = {
  danger: "내 뒤를 쫓는 소식",
  world: "먼 거점·전선 소식",
  work: "일거리 소식",
  roads: "길·사람 소식",
};
export function infoProviderKind(npc) {
  if (npc.role === "beggar" || npc.job === "beggar") return "gaebang";
  if (npc.job === "informant") return "informant";
  return null;
}
export function infoAccess(ctx, provider) {
  const member = ctx.sectId === GAEBANG_SECT_ID;
  const rank = member ? rankForContribution(ctx.contribution) : -1;
  const trusted = !member && ctx.credit >= 40;
  const lowCredit = !member && ctx.credit < 5;
  const refusedByGaebang = provider === "gaebang" && !member &&
    !!ctx.expelledFromGaebang;
  let price, reachMeters, maxLines, earlyNewsMin, cooldownMin, label;
  if (member && provider === "gaebang") {
    price = [4, 2, 0, 0][rank];
    reachMeters = [2500, 4500, 9000, 99999][rank];
    maxLines = [3, 4, 5, 6][rank];
    earlyNewsMin = [360, 1440, 2880, 4320][rank];
    cooldownMin = [480, 360, 240, 180][rank];
    label = ["개방 외문제자 우대", "개방 정식제자 우대",
      "개방 핵심제자 우대", "개방 장로후보 우대"][rank];
  } else if (member) {
    price = [8, 6, 5, 5][rank];
    reachMeters = 2500; maxLines = 3; earlyNewsMin = 0; cooldownMin = 480;
    label = "개방 제자 (정보상 정가 할인)";
  } else if (trusted) {
    price = provider === "gaebang" ? 9 : 8;
    reachMeters = 1800; maxLines = 3; earlyNewsMin = 0; cooldownMin = 600;
    label = "신용 단골 우대";
  } else {
    price = provider === "gaebang" ? 12 : 10;
    reachMeters = provider === "gaebang" ? 1200 : 900;
    maxLines = 2; earlyNewsMin = 0; cooldownMin = 720;
    label = "외인 정가";
  }
  if (lowCredit) {
    price += 4;
    maxLines = Math.max(1, maxLines - 1);
    label = "신용이 낮아 선불 웃돈";
  }
  return { gaebangRank: rank, member, trusted, lowCredit, refusedByGaebang,
    label, price, reachMeters, maxLines, earlyNewsMin, cooldownMin };
}
export function bountyBackdealFeeRate(rank) {
  return rank >= 1 ? 0 : rank === 0 ? 0.05 : 0.1;
}
export const emptyInfoNetwork = () => ({ lastByTopic: {}, heardCount: 0 });
export function sanitizeInfoNetwork(raw) {
  const out = emptyInfoNetwork();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  if (raw.lastByTopic && typeof raw.lastByTopic === "object" &&
      !Array.isArray(raw.lastByTopic))
    for (const topic of INFO_TOPICS) {
      const v = raw.lastByTopic[topic];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0)
        out.lastByTopic[topic] = v;
    }
  if (typeof raw.heardCount === "number" && Number.isFinite(raw.heardCount))
    out.heardCount = Math.max(0, Math.floor(raw.heardCount));
  return out;
}
export function infoCooldownLeftMin(state, topic, gameMin, access) {
  const last = state.lastByTopic[topic];
  if (last === undefined) return 0;
  return Math.max(0, Math.ceil(last + access.cooldownMin - gameMin));
}
export function recordInfoHeard(state, topic, gameMin) {
  return { lastByTopic: { ...state.lastByTopic, [topic]: gameMin },
    heardCount: state.heardCount + 1 };
}
export function duePhrase(gameMin, dueGameMin) {
  const left = dueGameMin - gameMin;
  if (left <= 0) return "오늘 안에";
  if (left <= 720) return "반나절 안에";
  if (left <= 2160) return "내일쯤";
  return `약 ${Math.round(left / 1440)}일 뒤`;
}
// 소식 속 거리도 미터가 아니라 실제 중국 거리 리(里)로 (코어 미러).
const distText = (m) => formatGameMeters(m);

function dangerLines(snap) {
  const lines = [], now = snap.gameMin;
  if (snap.tabooPursuit?.dueGameMin !== null &&
      snap.tabooPursuit?.dueGameMin !== undefined)
    lines.push(`정파 토벌대가 모이고 있다. ${duePhrase(now, snap.tabooPursuit.dueGameMin)} ` +
      `찾아올 수 있으니, 무림맹 창구에서 속죄하거나 몸을 숨기는 게 좋다.`);
  if (snap.bounty.tier > 0) {
    const due = snap.bounty.hunterDueGameMin !== null
      ? ` 현상금 추격자는 ${duePhrase(now, snap.bounty.hunterDueGameMin)} 닿는다는 소문이다.`
      : "";
    lines.push(`게시문이 붙었다: ${snap.bounty.posterLine}.${due} ` +
      `관아에서 변제·자수하거나, 개방 거지에게 뒷거래로 내릴 수 있다.`);
  } else if (snap.bounty.amount > 0)
    lines.push(`아직 게시문은 없지만, 네 이름으로 소문이 ${Math.round(snap.bounty.amount)}냥어치 ` +
      `쌓였다. 더 쌓이면 현상금이 붙는다.`);
  if (snap.revenge)
    lines.push(`원한 맺힌 집안의 복수자가 ${duePhrase(now, snap.revenge.dueGameMin)} ` +
      `찾아온다는 소문이다. 그때는 싸우거나, 먼저 찾아가 풀어야 한다.`);
  if (snap.accusation)
    lines.push("네가 범인으로 지목된 사건이 있다. 객잔 주인이나 협객에게 " +
      "소명하면 평판을 일부 되찾을 수 있다.");
  for (const tr of [...snap.traces].sort((a, b) => a.daysLeft - b.daysLeft))
    lines.push(`${tr.crimeName} 사건을 조사 중이다 (${tr.stage}). ` +
      `결론까지 약 ${Math.max(0, Math.ceil(tr.daysLeft))}일 남았다.`);
  for (const g of [...snap.grudges].sort((a, b) => b.amount - a.amount))
    if (g.amount >= 10)
      lines.push(`${g.name}이(가) 네게 원한을 품고 있다 (${g.reason}). ` +
        (g.amount >= 25 ? "복수하러 올 만큼 깊으니 조심해라."
          : "더 건드리면 복수로 번질 수 있다."));
  for (const s of [...snap.sectGrudges].sort((a, b) => b.amount - a.amount))
    if (s.amount >= 15)
      lines.push(`${s.hubName} 쪽 문파가 네게 원한을 품고 있다. ` +
        `그 본거지에 가면 경계부터 받을 것이다.`);
  for (const f of [...snap.factionGrudges].sort((a, b) => b.amount - a.amount))
    if (f.amount >= 15)
      lines.push(`${f.factionName} 쪽에 네 악소문이 퍼졌다. 그 진영 사람을 만나면 조심해라.`);
  if (snap.rumorCount > 0)
    lines.push(`이 거점에서는 이미 ${snap.rumorCount}명이 네 소문을 안다. ` +
      `개방 거지 귀에 들어가면 더 빨리 퍼진다.`);
  if (!lines.length)
    lines.push("지금 당장 뒤를 쫓는 소식은 없다. 현상금 게시문도, " +
      "복수 예고도, 토벌 소집도 닿지 않았다.");
  return lines;
}
function worldLines(snap, access) {
  const now = snap.gameMin;
  const eligible = snap.worldNews
    .filter((n) => !n.read && n.arriveGameMin <= now + access.earlyNewsMin)
    .sort((a, b) => b.severity - a.severity ||
      b.createdGameMin - a.createdGameMin);
  const lines = [], newsIds = [];
  for (const n of eligible) {
    if (lines.length >= access.maxLines) break;
    const early = n.arriveGameMin > now
      ? " (아직 객잔에는 안 퍼진 소식이다)" : "";
    lines.push(`${n.hubName ? `${n.hubName} 쪽 소식: ` : ""}${n.text}${early}`);
    newsIds.push(n.id);
  }
  if (snap.front && lines.length < access.maxLines &&
      (snap.front.noteworthy || access.member || access.trusted)) {
    lines.push(snap.front.statusLine);
    const last = snap.front.log[snap.front.log.length - 1];
    if (last && now - last.gameMin < 3 * 1440 &&
        lines.length < access.maxLines && !lines.some((l) => l.includes(last.text)))
      lines.push(`접경 최근 소식: ${last.text}`);
  }
  if (snap.trendsLine && lines.length < access.maxLines)
    lines.push(snap.trendsLine);
  if (!lines.length)
    lines.push(access.earlyNewsMin > 0
      ? "거지들 귀에도 새로 닿은 먼 소식이 없다. 전선도 평소와 같다."
      : "아직 이 거점까지 닿은 먼 소식이 없다. 개방 제자면 더 일찍 안다.");
  return { lines, newsIds };
}
function workLines(snap, access) {
  const lines = [];
  for (const q of snap.activeQuests)
    lines.push(`맡은 일 「${q.title}」: ${q.stageText}`);
  const leads = snap.questLeads
    .filter((l) => l.distMeters <= access.reachMeters)
    .sort((a, b) => b.rewardGold - a.rewardGold || a.distMeters - b.distMeters);
  const seen = new Set();
  for (const l of leads) {
    const key = `${l.hubName}|${l.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(l.distMeters < 60
      ? `이 거점 ${l.giverName}에게 「${l.title}」 일거리가 있다. 보수는 약 ${l.rewardGold}냥, 가서 말을 걸면 된다.`
      : `${l.hubName}(${distText(l.distMeters)} 거리)의 ${l.giverName}이(가) ` +
        `지금 「${l.title}」 맡을 사람을 찾는다는 소식이다. 보수는 약 ${l.rewardGold}냥이다.`);
  }
  if (!lines.length)
    lines.push("지금 닿는 범위에서는 새로 맡을 일거리 소식이 없다. " +
      "객잔·표국·관아를 직접 돌아보는 게 빠르다.");
  return lines;
}
function roadLines(snap, access) {
  const lines = [];
  const events = [...snap.roadEvents]
    .filter((e) => !["arrived", "expired", "resolved"].includes(e.state))
    .sort((a, b) => a.distMeters - b.distMeters);
  for (const e of events) {
    const where = `여기서 ${distText(e.distMeters)} ${e.bearingName} 길`;
    if (e.kind === "caravan" && e.distMeters <= access.reachMeters)
      lines.push(`${e.originName ?? "어느 거점"}에서 ${e.destName ?? "다음 거점"}로 가는 ` +
        `표행이 ${where}에 있다. 따라가면 호위 일이나 동승을 청할 수 있다.`);
    else if (e.kind === "merchant" && e.distMeters <= access.reachMeters)
      lines.push(`${e.destName ?? "다음 거점"} 쪽으로 가는 행상인이 ${where}에 있다.`);
    else if (e.kind === "bandit_ambush") {
      if (e.state === "demanding_toll" && e.distMeters <= access.reachMeters)
        lines.push(`녹림 무리가 ${where}목을 막고 통행료 ${e.tollGold}냥을 ` +
          `요구한다는 소식이다. 그 길로 가면 마주친다.`);
      else if ((e.revealed || access.gaebangRank >= 2) &&
          e.hideoutDistMeters !== null &&
          e.hideoutDistMeters <= access.reachMeters)
        lines.push(`녹림 산채는 여기서 ${distText(e.hideoutDistMeters)} ` +
          `${e.hideoutBearingName ?? ""} 쪽에 있다는 소식이다. 토벌하러 갈 거면 채비를 해라.`);
    } else if (e.kind === "injured" && e.distMeters <= access.reachMeters)
      lines.push(`다친 사람이 ${where}가에 쓰러져 있다는 소식이다. 도와주면 은혜를 입을 것이다.`);
    else if (e.kind === "fortune" && access.gaebangRank >= 2 &&
        e.distMeters <= access.reachMeters)
      lines.push(`${where} 쪽에 기연이 있다는 소문이 돈다. 정확한 자리는 거지들도 모른다.`);
  }
  if (snap.storyObjective)
    lines.push(`찾는 사람 소식: ${snap.storyObjective}`);
  if (!lines.length)
    lines.push("길 위에서 새로 닿은 소식이 없다. 표행도, 녹림 길목도 " +
      "지금 닿는 범위에서는 조용하다.");
  return lines;
}
export function buildInfoLines(topic, snap, access) {
  if (topic === "world") return worldLines(snap, access);
  const all = topic === "danger" ? dangerLines(snap)
    : topic === "work" ? workLines(snap, access)
    : roadLines(snap, access);
  return { lines: all.slice(0, access.maxLines), newsIds: [] };
}

// ---------- 런타임: 실제 상태 스냅샷 수집 ----------

export const infoNetworkState = () =>
  (S.infoNetwork = sanitizeInfoNetwork(S.infoNetwork));

/** 지금 플레이어 기준 접근 등급 (provider는 상대 NPC 종류). */
export function playerInfoAccess(provider) {
  const aff = affiliation();
  return infoAccess({
    sectId: aff.sectId, contribution: aff.contribution,
    credit: S.player.credit,
    expelledFromGaebang: (aff.former || []).some(
      (f) => f.sectId === GAEBANG_SECT_ID && f.reason === "expel"),
  }, provider);
}

const hubName = (id) =>
  WORLD_LOCATIONS.find((l) => l.id === id)?.name ?? null;
const playerWorld = () => S.wilderness
  ? { x: S.wilderness.worldX, z: S.wilderness.worldZ }
  : hubWorldPos(S.locationId) || { x: 0, z: 0 };

/** 은원 장부 상대 id를 실제 인물 이름으로 푼다 (현재 거점→전 거점 레이아웃). */
function npcNameById(id) {
  const here = S.npcs.find((n) => n.id === id);
  if (here) return here.name;
  for (const loc of WORLD_LOCATIONS) {
    const layout = hubLayoutOf(loc.id);
    const found = layout?.npcs.find((n) => n.id === id);
    if (found) return found.name;
    const idx = (loc.npcs || []).findIndex(
      (_, i) => `${loc.id}_npc${i + 1}` === id);
    if (idx >= 0) return loc.npcs[idx].name;
  }
  return null;
}

/** 먼 거점 의뢰 제안: 도달 거리 안 거점들을 가까운 순으로 제한해 훑는다. */
function questLeads(access) {
  const ctx = questContext();
  const pw = playerWorld();
  const scanCap = access.member ? 10 : access.trusted ? 6 : 4;
  const hubs = ctx.locations
    .map((hub) => ({ hub,
      dist: Math.hypot(hub.worldX - pw.x, hub.worldZ - pw.z) }))
    .filter(({ dist }) => dist <= access.reachMeters)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, scanCap);
  const leads = [];
  for (const { hub, dist } of hubs)
    for (const def of generateQuestOffers({ ...ctx, hub }))
      if (!S.cityQuests[def.id])
        leads.push({ title: def.title, giverName: def.giverName,
          hubName: hub.name, distMeters: Math.round(dist),
          rewardGold: def.reward?.gold || 0 });
  return leads;
}

export function infoSnapshot(access) {
  const pw = playerWorld();
  const bounty = bountyState();
  const front = frontline();
  const trends = factionTrends();
  const story = storyState();
  const factionName = { jeongpa: "정파", sapa: "사파", magyo: "마교",
    seoe: "세외" };
  return {
    gameMin: S.gameMin,
    bounty: { amount: bounty.amount, tier: bountyTier(bounty.amount),
      posterLine: bountyPosterLine(bounty),
      hunterDueGameMin: bounty.hunterDueGameMin },
    revenge: S.revenge && S.revenge.state === "coming"
      ? { dueGameMin: S.revenge.dueGameMin, warned: !!S.revenge.warned }
      : null,
    tabooPursuit: { dueGameMin: pursuitState().dueGameMin,
      peakTier: pursuitState().peakTier },
    accusation: !!S.accusation,
    traces: S.traces.filter((t) => !t.resolved).map((t) => ({
      crimeName: CRIME_NAME[t.crime] || t.crime,
      stage: investigationStage(t),
      daysLeft: (t.resolveGameMin - S.gameMin) / 1440,
    })),
    grudges: S.ledger
      .filter((e) => e.kind === "grudge" && e.target === "player" && !e.settled)
      .map((e) => ({ name: npcNameById(e.subject), amount: e.amount,
        reason: e.reason }))
      .filter((g) => g.name),
    sectGrudges: Object.entries(S.sectGrudges || {})
      .map(([id, amount]) => ({ hubName: hubName(id) || id, amount })),
    factionGrudges: Object.entries(S.factionGrudges || {})
      .map(([id, amount]) => ({ factionName: factionName[id] || id, amount })),
    rumorCount: S.npcs.filter((n) => n.memories?.length).length,
    worldNews: (S.worldNews || []).map((n) => ({ ...n,
      hubName: n.hubId ? hubName(n.hubId) : null })),
    front: { statusLine: frontStatusLine(front),
      noteworthy: frontIsNoteworthy(front), log: front.log },
    trendsLine: [trends.jeongpa, trends.sapa, trends.magyo]
      .some((v) => Math.abs(v) >= 8) ? factionTrendLine(trends) : null,
    activeQuests: activeCityQuests().map(({ def, prog }) => ({
      title: def.title,
      stageText: currentStageOf(def, prog)?.text || "보고하러 가라",
    })),
    questLeads: questLeads(access),
    roadEvents: (S.roadEvents || []).map((e) => ({
      kind: e.kind, state: e.state,
      originName: e.originHubId ? hubName(e.originHubId) : null,
      destName: e.destHubId ? hubName(e.destHubId) : null,
      distMeters: Math.hypot(e.worldX - pw.x, e.worldZ - pw.z),
      bearingName: bearingName(e.worldX - pw.x, e.worldZ - pw.z),
      tollGold: e.tollGold || 0, revealed: !!e.revealed,
      hideoutDistMeters: e.hideoutX !== null && e.hideoutX !== undefined
        ? Math.hypot(e.hideoutX - pw.x, e.hideoutZ - pw.z) : null,
      hideoutBearingName: e.hideoutX !== null && e.hideoutX !== undefined
        ? bearingName(e.hideoutX - pw.x, e.hideoutZ - pw.z) : null,
    })),
    storyObjective: storyObjectiveHubId(story)
      ? storyObjectiveText(story) : null,
  };
}

/**
 * 소식 1주제 듣기 실행. 쿨다운·금화 부족이면 돈도 쿨다운도 소모하지
 * 않는다. 성공하면 가격을 내고 쿨다운을 기록하며, 들은 길 소식은
 * 읽음 처리한다. 반환 {ok, lines?, reason?}.
 */
export function hearInfo(npc, topic) {
  const provider = infoProviderKind(npc);
  if (!provider) return { ok: false, reason: "소식을 파는 사람이 아니다" };
  const access = playerInfoAccess(provider);
  if (access.refusedByGaebang) {
    toast(`${npc.name}: “파문당한 자에게 개방 소식은 없소. 정보상에게나 가 보시오.”`, 4200);
    return { ok: false, reason: "파문으로 개방 소식 거부" };
  }
  const state = infoNetworkState();
  const left = infoCooldownLeftMin(state, topic, S.gameMin, access);
  if (left > 0) {
    toast(`${npc.name}: “${INFO_TOPIC_LABEL[topic]}은(는) 아직 새 소식이 없소. ` +
      `약 ${Math.ceil(left / 60)}시간 뒤에 다시 물어보시오.”`, 4200);
    return { ok: false, reason: "쿨다운", cooldownLeftMin: left };
  }
  if (S.player.gold < access.price) {
    toast(`${npc.name}: “소식값 ${access.price}냥은 주셔야 하오.” (금화 부족)`, 3600);
    return { ok: false, reason: "금화 부족" };
  }
  const { lines, newsIds } = buildInfoLines(topic, infoSnapshot(access), access);
  S.player.gold -= access.price;
  S.infoNetwork = recordInfoHeard(state, topic, S.gameMin);
  for (const n of S.worldNews || [])
    if (newsIds.includes(n.id)) n.read = true;
  return { ok: true, lines, access };
}

/**
 * NPC 메뉴 옵션 1건 (actions가 붙인다). 누르면 주제 목록이 열리고,
 * 주제를 고르면 소식 줄들이 메뉴 목록으로 뜬다. 취소는 showMenu의
 * 고정 취소 버튼이 항상 담당한다.
 */
export function infoMenuOptions(npc, showMenu) {
  const provider = infoProviderKind(npc);
  if (!provider) return [];
  const access = playerInfoAccess(provider);
  const priceText = access.price === 0 ? "사문 우대 무료"
    : `${access.label} ${access.price}냥`;
  const label = provider === "gaebang"
    ? `🗞 개방 정보망 소식 묻기 (${priceText})`
    : `🗞 정보상에게 강호 소식 묻기 (${priceText})`;
  const openTopics = () => {
    const state = infoNetworkState();
    showMenu(`${npc.name}: “어떤 소식이 궁금하시오? (${access.label})”`,
      INFO_TOPICS.map((topic) => {
        const left = infoCooldownLeftMin(state, topic, S.gameMin, access);
        return {
          label: left > 0
            ? `${INFO_TOPIC_LABEL[topic]} (새 소식 없음 · 약 ${Math.ceil(left / 60)}시간 뒤)`
            : `${INFO_TOPIC_LABEL[topic]}${access.price ? ` (${access.price}냥)` : " (무료)"}`,
          fn: () => {
            const res = hearInfo(npc, topic);
            if (!res.ok) return;
            showMenu(`${npc.name}의 ${INFO_TOPIC_LABEL[topic]}`,
              [...res.lines.map((line) => ({ label: line,
                  fn: () => openTopics() })),
               { label: "다른 소식 묻기", fn: () => openTopics() }]);
          },
        };
      }));
  };
  return [{ label, fn: openTopics }];
}
