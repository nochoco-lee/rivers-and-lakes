// frontline.js — 접경 전선 동적 세력도 (코어 frontline.ts 미러 + 런타임)
// 곤륜-마교 접경(혈운관·황사진)은 고정 지도가 아니라 밀고 밀리는 전선이다.
// 세력도는 시간·NPC 사건·플레이어 행동(의뢰·서열·전투·보급)으로 움직이고,
// 극단에서는 거점 장악이 바뀐다. 소식은 길 소식(worldNews)과 객잔 정보로 닿는다.
import { S } from "./state.js?v=202612292300";
import { toast } from "./ui.js?v=202612292300";
import { hubWorldPos } from "./data.js?v=202612292300";
import { makeNpc } from "./characters.js?v=202612292300";

// ---------- 코어 미러 규칙 (src/core/frontline.ts와 같은 수치) ----------
export const FRONT_HUB_IDS = ["magyo_outpost", "border_market"];
export const FRONT_HUB_NAME = {
  magyo_outpost: "혈운관 접경 전초", border_market: "황사진 접경 시장",
};
export const FRONT_DEFAULT_CONTROL = {
  magyo_outpost: "magyo", border_market: "neutral",
};
export const FRONT_CAPTURE = {
  marketCapture: 65, marketRelease: 35,
  outpostCapture: 85, outpostRelease: 55, warnAt: 50, warnReset: 40,
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;

export function emptyFrontline(gameMin = 540) {
  return {
    balance: -10, supply: 50,
    control: { ...FRONT_DEFAULT_CONTROL },
    lastTickGameMin: gameMin, warnedFor: null, log: [],
  };
}
export function sanitizeFrontline(raw, gameMin = 540) {
  const out = emptyFrontline(gameMin);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  if (typeof raw.balance === "number" && Number.isFinite(raw.balance))
    out.balance = round1(clamp(raw.balance, -100, 100));
  if (typeof raw.supply === "number" && Number.isFinite(raw.supply))
    out.supply = round1(clamp(raw.supply, 0, 100));
  if (raw.control && typeof raw.control === "object")
    for (const id of FRONT_HUB_IDS)
      if (["jeongpa", "magyo", "neutral"].includes(raw.control[id]))
        out.control[id] = raw.control[id];
  if (out.control.magyo_outpost === "neutral")
    out.control.magyo_outpost = out.balance >= 55 ? "jeongpa" : "magyo";
  if (typeof raw.lastTickGameMin === "number" &&
      Number.isFinite(raw.lastTickGameMin))
    out.lastTickGameMin = Math.max(0, raw.lastTickGameMin);
  if (raw.warnedFor === "jeongpa" || raw.warnedFor === "magyo")
    out.warnedFor = raw.warnedFor;
  if (Array.isArray(raw.log))
    out.log = raw.log.filter((e) => e && typeof e === "object" &&
      typeof e.text === "string" && typeof e.gameMin === "number")
      .map((e) => ({ gameMin: e.gameMin, kind: String(e.kind || "event"),
        text: e.text.slice(0, 160) })).slice(-12);
  return out;
}
export function frontPhase(balance) {
  if (balance <= -60) return "magyo_dominant";
  if (balance <= -25) return "magyo_advantage";
  if (balance >= 60) return "jeongpa_dominant";
  if (balance >= 25) return "jeongpa_advantage";
  return "contested";
}
export const FRONT_PHASE_NAME = {
  magyo_dominant: "마교가 접경을 장악했다",
  magyo_advantage: "마교가 우세하다",
  contested: "팽팽하게 맞서고 있다",
  jeongpa_advantage: "정파가 우세하다",
  jeongpa_dominant: "정파가 접경을 장악했다",
};
export const isFrontHub = (hubId) => FRONT_HUB_IDS.includes(hubId);
export function effectiveHubFaction(hubId, staticFaction, front) {
  return isFrontHub(hubId) ? front.control[hubId] : staticFaction;
}
const CONTROL_NAME = { jeongpa: "정파", magyo: "마교", neutral: "중립 상인들" };

export function applyFrontDelta(front, delta, supplyDelta, gameMin, reason = "") {
  const state = {
    ...front, control: { ...front.control }, log: [...front.log],
    balance: round1(clamp(front.balance + delta, -100, 100)),
    supply: round1(clamp(front.supply + supplyDelta, 0, 100)),
  };
  const events = [];
  const b = state.balance;
  const setControl = (hubId, next, kind, text) => {
    if (state.control[hubId] === next) return;
    state.control[hubId] = next;
    events.push({ kind, hubId, text, severity: 3 });
  };
  if (b >= FRONT_CAPTURE.marketCapture)
    setControl("border_market", "jeongpa", "capture",
      "곤륜 순찰과 무림맹 무인들이 황사진을 장악했다. 시장 초소에 정파 깃발이 올랐다.");
  else if (b <= -FRONT_CAPTURE.marketCapture)
    setControl("border_market", "magyo", "capture",
      "마교 교도들이 황사진을 장악했다. 곤륜 순찰은 시장 밖으로 물러났다.");
  else if (state.control.border_market === "jeongpa" && b <= FRONT_CAPTURE.marketRelease)
    setControl("border_market", "neutral", "release",
      "정파 수비대가 황사진에서 물러나 시장은 다시 중립 장터가 됐다.");
  else if (state.control.border_market === "magyo" && b >= -FRONT_CAPTURE.marketRelease)
    setControl("border_market", "neutral", "release",
      "마교 교도들이 황사진에서 물러나 시장은 다시 중립 장터가 됐다.");
  if (b >= FRONT_CAPTURE.outpostCapture)
    setControl("magyo_outpost", "jeongpa", "capture",
      "정파 연합이 혈운관 전초를 함락했다! 천마신교 분타 깃발이 떨어졌다.");
  else if (state.control.magyo_outpost === "jeongpa" && b <= FRONT_CAPTURE.outpostRelease)
    setControl("magyo_outpost", "magyo", "release",
      "마교가 혈운관 전초를 탈환했다. 분타에 다시 교의 깃발이 올랐다.");
  const warnDir = b >= FRONT_CAPTURE.warnAt ? "jeongpa"
    : b <= -FRONT_CAPTURE.warnAt ? "magyo" : null;
  if (warnDir && state.warnedFor !== warnDir &&
      !events.some((e) => e.kind === "capture")) {
    state.warnedFor = warnDir;
    events.push({ kind: "warning", severity: 2, text: warnDir === "jeongpa"
      ? "접경 전선이 정파 쪽으로 크게 기울었다. 황사진 함락이 임박했다는 소문이다."
      : "접경 전선이 마교 쪽으로 크게 기울었다. 황사진이 넘어갈지 모른다는 소문이다." });
  }
  if (Math.abs(b) < FRONT_CAPTURE.warnReset) state.warnedFor = null;
  for (const e of events)
    state.log.push({ gameMin, kind: e.kind, text: e.text });
  if (reason && (Math.abs(delta) >= 4 || Math.abs(supplyDelta) >= 6) &&
      !events.length)
    state.log.push({ gameMin, kind: "shift", text: reason });
  state.log = state.log.slice(-12);
  return { state, events };
}

export function advanceFrontDay(front, gameMin, rng) {
  let balance = front.balance;
  balance += -balance * 0.03;
  if (front.supply < 30) balance += -balance * 0.05;
  if (front.supply > 70 && Math.abs(balance) > 20)
    balance += Math.sign(balance) * 1.5;
  const supply = front.supply + (50 - front.supply) * 0.08;
  const events = [];
  const roll = rng();
  let delta = balance - front.balance;
  let supplyDelta = supply - front.supply;
  if (roll < 0.30) {
    const jeongpaWin = rng() < 0.5 + front.balance / 400;
    const swing = 3 + Math.floor(rng() * 5);
    delta += jeongpaWin ? swing : -swing;
    events.push({ kind: "clash", severity: 2, text: jeongpaWin
      ? "황사진 밖 길목에서 곤륜 순찰이 마교 정찰대를 물리쳤다."
      : "황사진 밖 길목에서 마교 정찰대가 곤륜 순찰을 몰아냈다." });
  } else if (roll < 0.50) {
    if (rng() < 0.6) {
      supplyDelta += 10 + Math.floor(rng() * 8);
      events.push({ kind: "supply", severity: 1,
        text: "접경 보급 행렬이 무사히 닿아 장터 물가가 가라앉았다." });
    } else {
      supplyDelta -= 12 + Math.floor(rng() * 8);
      events.push({ kind: "supply", severity: 2,
        text: "접경 보급 행렬이 습격당해 길이 끊겼다. 장터 물가가 뛴다." });
    }
  } else if (roll < 0.62) {
    const swing = 4 + Math.floor(rng() * 4);
    delta += front.balance >= 0 ? -swing : swing;
    events.push({ kind: "clash", severity: 1, text: front.balance >= 0
      ? "천마신교 본산에서 접경으로 증원이 닿았다는 소식이다."
      : "곤륜과 무림맹에서 접경 순찰 증원이 닿았다는 소식이다." });
  }
  const applied = applyFrontDelta(
    { ...front, lastTickGameMin: gameMin }, delta, supplyDelta, gameMin);
  const state = applied.state;
  for (const e of events) state.log.push({ gameMin, kind: e.kind, text: e.text });
  state.log = state.log.slice(-12);
  return { state, events: [...events, ...applied.events] };
}
export function advanceFrontline(front, gameMin, rng) {
  let state = front;
  const events = [];
  let days = Math.floor((gameMin - front.lastTickGameMin) / 1440);
  if (days <= 0) return { state, events };
  days = Math.min(days, 30);
  for (let i = 0; i < days; i++) {
    const at = front.lastTickGameMin + (i + 1) * 1440;
    const r = advanceFrontDay(state, at, rng);
    state = r.state;
    events.push(...r.events);
  }
  state = { ...state, lastTickGameMin: gameMin };
  return { state, events };
}

export function frontQuestDelta(templateId, playerFaction) {
  switch (templateId) {
    case "border_magyo_order":
      return { delta: -6, supplyDelta: 0, reason: "마교 연락망이 접경에서 굳어졌다." };
    case "border_jeongpa_patrol":
      return { delta: 6, supplyDelta: 0, reason: "정파 순찰이 접경 동향을 꿰뚫었다." };
    case "border_caravan":
      return { delta: playerFaction === "magyo" ? -2 : 2, supplyDelta: 8,
        reason: "접경 보급이 확인돼 장터가 숨을 돌렸다." };
    case "front_jeongpa_defense":
      return { delta: 10, supplyDelta: 2, reason: "접경 방어선이 지켜졌다." };
    case "front_magyo_raid":
      return { delta: -10, supplyDelta: -4, reason: "마교 습격이 접경 보급로를 끊었다." };
    case "front_smuggle":
      return { delta: -6, supplyDelta: 6, reason: "밀수 보급이 마교 쪽으로 흘러들었다." };
    case "front_broker":
      return { delta: 0, supplyDelta: 8, reason: "양쪽 거래가 접경 장터를 살렸다." };
    default:
      return null;
  }
}
export function frontQuestGoldFactor(balance) {
  return 1 + Math.min(0.5, Math.abs(balance) / 200);
}
export function frontRankDelta(rankBefore, rankAfter) {
  if (rankAfter < rankBefore) return -3;
  if (rankAfter > rankBefore) return 2;
  return 0;
}
export function frontVictimFaction(npc, hubId) {
  if (npc.faction === "jeongpa" || npc.faction === "magyo") return npc.faction;
  const name = npc.name || "";
  if (/교도|혈운관|마교|서역 상회 행수/.test(name)) return "magyo";
  if (/곤륜|정파|무림맹/.test(name) || npc.role === "hero") return "jeongpa";
  if (hubId === "magyo_outpost" && npc.role === "martial") return "magyo";
  if (hubId === "border_market" && (npc.job === "patrol" || npc.job === "officer"))
    return "jeongpa";
  return null;
}
export function frontCombatDelta(victimFaction, killed) {
  if (!victimFaction) return 0;
  const swing = killed ? 6 : 3;
  return victimFaction === "magyo" ? swing : -swing;
}
export function frontPriceFactor(front, hubId, playerFaction) {
  if (!isFrontHub(hubId)) return 1;
  let f = 1;
  if (Math.abs(front.balance) >= 60) f += 0.15;
  else if (Math.abs(front.balance) >= 35) f += 0.07;
  if (front.supply < 30) f += 0.2;
  else if (front.supply < 40) f += 0.08;
  else if (front.supply > 70) f -= 0.05;
  const control = front.control[hubId];
  if (control !== "neutral" && playerFaction === control) f -= 0.1;
  else if ((control === "magyo" && playerFaction === "jeongpa") ||
           (control === "jeongpa" && playerFaction === "magyo")) f += 0.1;
  if (playerFaction === "sapa" || playerFaction === "nangin") f -= 0.04;
  return Math.round(clamp(f, 0.8, 1.45) * 100) / 100;
}
export function frontSellFactor(front, hubId) {
  if (!isFrontHub(hubId)) return 1;
  return front.supply < 30 ? 1.25 : front.supply < 40 ? 1.1 : 1;
}
export function frontPatrolPlan(front, hubId) {
  if (!isFrontHub(hubId)) return [];
  const control = front.control[hubId];
  const tense = Math.abs(front.balance) >= FRONT_CAPTURE.warnAt;
  if (control === "neutral")
    return tense
      ? [{ faction: "jeongpa", count: 2, label: "곤륜 순찰 증원" },
         { faction: "magyo", count: 1, label: "마교 감시 교도" }]
      : [{ faction: "jeongpa", count: 1, label: "곤륜 순찰" },
         { faction: "magyo", count: 1, label: "마교 감시 교도" }];
  const label = control === "magyo" ? "전초 순찰 교도" : "접경 수비 순찰";
  return [{ faction: control, count: tense ? 4 : 3, label }];
}
export function frontStatusLine(front) {
  const phase = FRONT_PHASE_NAME[frontPhase(front.balance)];
  const market = front.control.border_market;
  const outpost = front.control.magyo_outpost;
  const parts = [`접경 전선은 ${phase}`];
  if (market !== "neutral")
    parts.push(`황사진은 ${CONTROL_NAME[market]} 장악`);
  if (outpost === "jeongpa") parts.push("혈운관은 정파가 함락한 상태");
  if (front.supply < 30) parts.push("보급이 끊겨 물가가 뛰었다");
  else if (front.supply > 70) parts.push("보급은 풍족하다");
  if (front.warnedFor)
    parts.push(front.warnedFor === "jeongpa"
      ? "황사진 함락이 임박했다는 소문" : "황사진이 넘어갈지 모른다는 소문");
  return parts.join(" · ") + ".";
}
export function frontIsNoteworthy(front) {
  return Math.abs(front.balance) >= 25 || front.supply < 35 ||
    front.control.border_market !== "neutral" ||
    front.control.magyo_outpost !== "magyo" || !!front.warnedFor;
}

// ---------- 런타임 (S.frontline) ----------
export const frontline = () =>
  (S.frontline ||= emptyFrontline(S.gameMin));
/** 현재 거점의 실효 진영 (접경 장악 반영). loc가 없으면 null. */
export const effectiveFactionOf = (loc) =>
  loc ? effectiveHubFaction(loc.id, loc.faction, frontline()) : null;

/** 전선 소식을 길 소식으로 발행한다 (거리만큼 늦게 닿는다, road-events 규칙). */
function publishFrontNews(text, severity = 2) {
  const market = hubWorldPos("border_market") || { x: 0, z: 0 };
  let dist = 600;
  if (S.wilderness)
    dist = Math.hypot(market.x - S.wilderness.worldX,
      market.z - S.wilderness.worldZ);
  else if (isFrontHub(S.locationId)) dist = 0;
  else {
    const here = hubWorldPos(S.locationId);
    if (here) dist = Math.hypot(market.x - here.x, market.z - here.z);
  }
  const speed = severity >= 3 ? 14 : severity === 2 ? 10 : 7;
  const news = {
    id: `news_${++S.eventSeq}`, text, severity,
    createdGameMin: S.gameMin,
    arriveGameMin: Math.round(S.gameMin + Math.max(20, dist / speed)),
    hubId: S.wilderness ? null : S.locationId, read: false,
  };
  S.worldNews = [...(S.worldNews || []), news].slice(-24);
  return news;
}
function announceFrontEvents(events, nearFront) {
  for (const e of events) {
    if (e.severity >= 2) publishFrontNews(e.text, e.severity);
    if (nearFront && e.severity >= 2)
      toast(`⚔ ${e.text}`, 5200);
  }
}
/**
 * 플레이어 행동으로 전선을 민다 (의뢰·서열·전투·보급).
 * 반환: 토스트에 붙일 한 줄 또는 null.
 */
export function shiftFrontline(delta, supplyDelta, reason = "") {
  if (!delta && !supplyDelta) return null;
  const before = frontline();
  const { state, events } = applyFrontDelta(
    before, delta, supplyDelta, S.gameMin, reason);
  S.frontline = state;
  const nearFront = !S.wilderness && isFrontHub(S.locationId);
  announceFrontEvents(events, nearFront);
  if (events.some((e) => e.kind === "capture" || e.kind === "release"))
    return events.find((e) => e.kind === "capture" || e.kind === "release").text;
  return reason || null;
}
/** 의뢰 완료의 전선 영향 (quests.js applyReward에서 호출). */
export function frontQuestCompleted(templateId) {
  const d = frontQuestDelta(templateId, S.faction);
  if (!d) return null;
  return shiftFrontline(d.delta, d.supplyDelta, d.reason);
}
/** 접경 전투(제압/확인 사살)의 전선 영향 (actions.js에서 호출). */
export function frontCombatResolved(npc, killed) {
  if (S.wilderness || !isFrontHub(S.locationId)) return null;
  if (S.duel && S.duel.opponent === npc) return null; // 공식 대결은 전선 무관
  const victim = frontVictimFaction(npc, S.locationId);
  const delta = frontCombatDelta(victim, killed);
  if (!delta) return null;
  return shiftFrontline(delta, 0,
    victim === "magyo" ? "마교 전력이 접경에서 꺾였다." : "정파 순찰 전력이 접경에서 꺾였다.");
}
/** 하루 단위 전선 진행 (sim 틱·시간 점프에서 호출, 하루 안이면 no-op). */
export function updateFrontline() {
  if (!S.started) return [];
  const front = frontline();
  if (S.gameMin - front.lastTickGameMin < 1440) return [];
  const { state, events } = advanceFrontline(front, S.gameMin, Math.random);
  S.frontline = state;
  const nearFront = !S.wilderness && isFrontHub(S.locationId);
  announceFrontEvents(events, nearFront);
  // 접경에 서 있으면 순찰 구성이 바로 바뀐다 (장악 전환 시)
  if (nearFront && events.some((e) => e.kind === "capture" || e.kind === "release"))
    spawnFrontPatrols(S.locationId);
  return events;
}

/**
 * 전선 순찰 NPC를 현재 거점에 세운다 (hub-chunk loadLocation에서 호출).
 * 장악 진영·긴장에 따라 구성과 수가 달라져 거점 분위기가 전선을 말한다.
 */
export function spawnFrontPatrols(hubId) {
  if (!isFrontHub(hubId) || S.wilderness) return [];
  // 기존 전선 순찰은 걷어내고 다시 세운다 (장악 전환 반영)
  for (const n of S.npcs.filter((x) => x.frontPatrol)) {
    n.active = false; n.dead = true;
    if (n.mesh?.group) n.mesh.group.visible = false;
  }
  S.npcs = S.npcs.filter((x) => !x.frontPatrol);
  const plan = frontPatrolPlan(frontline(), hubId);
  const spots = [[-19.6, 25.2], [19.6, 25.2], [0, -8.4], [-33.6, -19.6], [33.6, -19.6]]; // 거점 1.4배 확대 좌표
  const spawned = [];
  let idx = 0;
  for (const group of plan) {
    for (let i = 0; i < group.count; i++, idx++) {
      const [x, z] = spots[idx % spots.length];
      const magyo = group.faction === "magyo";
      // 전선 순찰은 교대 근무다: 지난번에 쓰러졌어도 새 순찰이 선다
      delete S.npcPersist[`front_patrol_${hubId}_${idx}`];
      const n = makeNpc(`front_patrol_${hubId}_${idx}`, group.label, x, z,
        magyo ? 0x5a1a1a : 0xe8e0cc,
        magyo ? "접경은 교의 것이다. 함부로 다니지 마라."
          : "접경 순찰 중이다. 이상한 움직임이 보이면 알리시오.",
        "martial", 0);
      n.job = "patrol";
      n.faction = group.faction;
      n.frontPatrol = true;
      n.dmg = 7; n.combatSpeed = 4.8;
      n.route = [[x, z], [-x, z], [-x, -z * 0.4], [x, -z * 0.4]];
      n.routeIdx = 0; n.routePauseT = 0; n.speed = 1.7;
      spawned.push(n);
    }
  }
  return spawned;
}
/** 접경 거점 입장 안내: 전선이 평소와 다르면 분위기를 한 줄로 알린다. */
export function announceFrontOnEnter(hubId) {
  if (!isFrontHub(hubId)) return;
  const front = frontline();
  if (frontIsNoteworthy(front))
    toast(`🏮 ${FRONT_HUB_NAME[hubId]} — ${frontStatusLine(front)}`, 4800);
}
/** 객잔 정보·길 소문용 전선 한 줄 (평소면 null). */
export function frontInfoLine() {
  const front = frontline();
  if (!frontIsNoteworthy(front)) return null;
  const last = front.log[front.log.length - 1];
  return last && S.gameMin - last.gameMin < 3 * 1440
    ? `${frontStatusLine(front)} 최근 소식: ${last.text}`
    : frontStatusLine(front);
}
