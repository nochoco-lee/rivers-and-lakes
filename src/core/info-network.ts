// 개방 정보망 혜택 (엔진 독립 코어, docs/info-network.md).
// 개방 소속/지위·공헌과 신용에 따라 거지·개방 제자에게서 더 싸거나
// 무료로, 더 먼 거점·전선·현상금/토벌/복수·의뢰·길 소식을 듣는다.
// 정보는 지어내지 않는다: 호출자가 실제 게임 상태(현상금 장부, 은원,
// 길 소식, 전선, 의뢰 제안, 길 위 사건)를 스냅샷으로 넘기고, 여기서는
// 접근 등급으로 가격·도달 거리·줄 수·조기 열람을 갈라 쉬운 말로 바꾼다.
// 비소속자도 정보상/거지에게 정가로 기본 소식을 살 수 있다.
// 게임 미러: src/game/info-network.js (하네스 패리티 검사).

import { rankForContribution } from "./sects.ts";
import { formatGameMeters } from "./distance.ts";

export const GAEBANG_SECT_ID = "gaebang";

export type InfoTopic = "danger" | "world" | "work" | "roads";
export const INFO_TOPICS: InfoTopic[] = ["danger", "world", "work", "roads"];
export const INFO_TOPIC_LABEL: Record<InfoTopic, string> = {
  danger: "내 뒤를 쫓는 소식",
  world: "먼 거점·전선 소식",
  work: "일거리 소식",
  roads: "길·사람 소식",
};

/** 소식을 파는 쪽. gaebang=거지/개방 제자, informant=하오문 등 정보상. */
export type InfoProvider = "gaebang" | "informant";
export function infoProviderKind(
  npc: { role?: string; job?: string | null },
): InfoProvider | null {
  if (npc.role === "beggar" || npc.job === "beggar") return "gaebang";
  if (npc.job === "informant") return "informant";
  return null;
}

export interface InfoAccessContext {
  sectId: string | null;
  contribution: number;
  credit: number;
  /** 개방에서 파문당한 적이 있는가 (affiliation.former) */
  expelledFromGaebang?: boolean;
}

export interface InfoAccess {
  /** 개방 소속 지위 0~3, 비소속이면 -1 */
  gaebangRank: number;
  member: boolean;
  /** 신용 40+ 비소속 단골 */
  trusted: boolean;
  /** 신용 5 미만: 선불 웃돈 + 소식 줄 수 감소 */
  lowCredit: boolean;
  /** 개방 거지가 소식을 거부하는가 (파문) */
  refusedByGaebang: boolean;
  label: string;
  /** 주제 1건 가격(냥) */
  price: number;
  /** 소식이 닿는 거리(m). 이보다 먼 거점 의뢰·길 사건은 모른다 */
  reachMeters: number;
  /** 한 번에 들려주는 소식 줄 수 상한 */
  maxLines: number;
  /** 길 소식이 객잔에 닿기 몇 분 전부터 미리 아는가 */
  earlyNewsMin: number;
  /** 같은 주제를 다시 들을 수 있을 때까지(게임 분) */
  cooldownMin: number;
}

/**
 * 접근 등급. 개방 소속은 거지에게서 지위 따라 싸지고 멀리·일찍 안다.
 * 하오문 정보상(informant)은 남의 망이라 소속 우대가 작고 도달이 묶인다.
 * 비소속 정가는 정보상 10냥(기존 정보 거래 값)·거지 12냥이다.
 */
export function infoAccess(
  ctx: InfoAccessContext, provider: InfoProvider,
): InfoAccess {
  const member = ctx.sectId === GAEBANG_SECT_ID;
  const rank = member ? rankForContribution(ctx.contribution) : -1;
  const trusted = !member && ctx.credit >= 40;
  const lowCredit = !member && ctx.credit < 5;
  const refusedByGaebang = provider === "gaebang" && !member &&
    !!ctx.expelledFromGaebang;
  let price: number, reachMeters: number, maxLines: number,
    earlyNewsMin: number, cooldownMin: number, label: string;
  if (member && provider === "gaebang") {
    price = [4, 2, 0, 0][rank];
    reachMeters = [2500, 4500, 9000, 99999][rank];
    maxLines = [3, 4, 5, 6][rank];
    earlyNewsMin = [360, 1440, 2880, 4320][rank];
    cooldownMin = [480, 360, 240, 180][rank];
    label = ["개방 외문제자 우대", "개방 정식제자 우대",
      "개방 핵심제자 우대", "개방 장로후보 우대"][rank];
  } else if (member) { // 하오문 정보상: 개방 제자라도 남의 망 값은 낸다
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

/** 개방 뒷거래(현상금 게시문 내리기) 수수료율. 소속 지위 따라 면제된다. */
export function bountyBackdealFeeRate(gaebangRank: number): number {
  return gaebangRank >= 1 ? 0 : gaebangRank === 0 ? 0.05 : 0.1;
}

// ---------- 쿨다운 상태 (세이브 포함) ----------

export interface InfoNetworkState {
  lastByTopic: Partial<Record<InfoTopic, number>>;
  heardCount: number;
}
export const emptyInfoNetwork = (): InfoNetworkState =>
  ({ lastByTopic: {}, heardCount: 0 });

/** 구버전/깨진 세이브 정리. 모르는 주제·깨진 시각은 버린다. */
export function sanitizeInfoNetwork(raw: unknown): InfoNetworkState {
  const out = emptyInfoNetwork();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  if (o.lastByTopic && typeof o.lastByTopic === "object" &&
      !Array.isArray(o.lastByTopic)) {
    const rec = o.lastByTopic as Record<string, unknown>;
    for (const topic of INFO_TOPICS) {
      const v = rec[topic];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0)
        out.lastByTopic[topic] = v;
    }
  }
  if (typeof o.heardCount === "number" && Number.isFinite(o.heardCount))
    out.heardCount = Math.max(0, Math.floor(o.heardCount));
  return out;
}

/** 같은 주제 쿨다운이 몇 분 남았는가 (0이면 지금 들을 수 있다). */
export function infoCooldownLeftMin(
  state: InfoNetworkState, topic: InfoTopic, gameMin: number,
  access: InfoAccess,
): number {
  const last = state.lastByTopic[topic];
  if (last === undefined) return 0;
  return Math.max(0, Math.ceil(last + access.cooldownMin - gameMin));
}

/** 소식을 들은 기록 (불변). 쿨다운은 NPC가 아니라 주제 기준이라
 *  거지를 바꿔 가며 같은 소식을 반복해 듣는 남용이 막힌다. */
export function recordInfoHeard(
  state: InfoNetworkState, topic: InfoTopic, gameMin: number,
): InfoNetworkState {
  return { lastByTopic: { ...state.lastByTopic, [topic]: gameMin },
    heardCount: state.heardCount + 1 };
}

// ---------- 실제 상태에서 파생하는 소식 문구 ----------

export interface InfoSnapshot {
  gameMin: number;
  bounty: { amount: number; tier: number; posterLine: string;
    hunterDueGameMin: number | null };
  revenge: { dueGameMin: number; warned: boolean } | null;
  tabooPursuit: { dueGameMin: number | null; peakTier: number } | null;
  accusation: boolean;
  /** 미해결 흔적 조사 (crimeName·단계·결론까지 남은 일수) */
  traces: { crimeName: string; stage: string; daysLeft: number }[];
  /** 나를 향한 미해결 원한 (이름은 호출자가 실제 NPC로 풀어 넘긴다) */
  grudges: { name: string; amount: number; reason: string }[];
  sectGrudges: { hubName: string; amount: number }[];
  factionGrudges: { factionName: string; amount: number }[];
  /** 지금 거점에서 내 소문을 아는 사람 수 */
  rumorCount: number;
  worldNews: { id: string; text: string; severity: number;
    createdGameMin: number; arriveGameMin: number;
    hubName: string | null; read: boolean }[];
  front: { statusLine: string; noteworthy: boolean;
    log: { gameMin: number; text: string }[] } | null;
  /** 세력 동향 한 줄 (움직임이 없으면 null) */
  trendsLine: string | null;
  activeQuests: { title: string; stageText: string }[];
  questLeads: { title: string; giverName: string; hubName: string;
    distMeters: number; rewardGold: number }[];
  roadEvents: { kind: string; state: string;
    originName: string | null; destName: string | null;
    distMeters: number; bearingName: string; tollGold: number;
    revealed: boolean; hideoutDistMeters: number | null;
    hideoutBearingName: string | null }[];
  storyObjective: string | null;
}

export const emptyInfoSnapshot = (gameMin = 0): InfoSnapshot => ({
  gameMin,
  bounty: { amount: 0, tier: 0, posterLine: "", hunterDueGameMin: null },
  revenge: null, tabooPursuit: null, accusation: false, traces: [],
  grudges: [], sectGrudges: [], factionGrudges: [], rumorCount: 0,
  worldNews: [], front: null, trendsLine: null, activeQuests: [],
  questLeads: [], roadEvents: [], storyObjective: null,
});

/** 도래 시각을 쉬운 말로. 지난 시각은 "오늘 안에"로 말한다. */
export function duePhrase(gameMin: number, dueGameMin: number): string {
  const left = dueGameMin - gameMin;
  if (left <= 0) return "오늘 안에";
  if (left <= 720) return "반나절 안에";
  if (left <= 2160) return "내일쯤";
  return `약 ${Math.round(left / 1440)}일 뒤`;
}

// 소식 속 거리도 미터가 아니라 실제 중국 거리 리(里)로 — 월드 m를 위경도 환산 계수로 옮긴다.
const distText = (m: number) => formatGameMeters(m);

function dangerLines(snap: InfoSnapshot): string[] {
  const lines: string[] = [];
  const now = snap.gameMin;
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

function worldLines(snap: InfoSnapshot, access: InfoAccess):
    { lines: string[]; newsIds: string[] } {
  const now = snap.gameMin;
  const eligible = snap.worldNews
    .filter((n) => !n.read && n.arriveGameMin <= now + access.earlyNewsMin)
    .sort((a, b) => b.severity - a.severity ||
      b.createdGameMin - a.createdGameMin);
  const lines: string[] = [], newsIds: string[] = [];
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

function workLines(snap: InfoSnapshot, access: InfoAccess): string[] {
  const lines: string[] = [];
  for (const q of snap.activeQuests)
    lines.push(`맡은 일 「${q.title}」: ${q.stageText}`);
  const leads = snap.questLeads
    .filter((l) => l.distMeters <= access.reachMeters)
    .sort((a, b) => b.rewardGold - a.rewardGold || a.distMeters - b.distMeters);
  const seen = new Set<string>();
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

function roadLines(snap: InfoSnapshot, access: InfoAccess): string[] {
  const lines: string[] = [];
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

export interface InfoResult { lines: string[]; newsIds: string[] }

/**
 * 주제별 소식. 줄 수는 접근 등급(maxLines)으로 자르고, 세계 소식은
 * 들은 길 소식 id를 함께 돌려줘 호출자가 읽음 처리하게 한다
 * (같은 소식을 점소이에게 다시 사지 않게).
 */
export function buildInfoLines(
  topic: InfoTopic, snap: InfoSnapshot, access: InfoAccess,
): InfoResult {
  if (topic === "world") return worldLines(snap, access);
  const all = topic === "danger" ? dangerLines(snap)
    : topic === "work" ? workLines(snap, access)
    : roadLines(snap, access);
  return { lines: all.slice(0, access.maxLines), newsIds: [] };
}
