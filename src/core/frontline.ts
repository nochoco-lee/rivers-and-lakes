// 접경 전선 동적 세력도 (엔진 독립 코어, docs/frontline.md).
// 곤륜-마교 접경(혈운관 전초·황사진 시장)은 고정된 지도가 아니라
// 밀고 밀리는 전선이다: 세력도(balance)가 시간·NPC 사건·플레이어
// 행동(의뢰·서열·전투·보급)으로 움직이고, 극단에서는 거점 장악이
// 바뀐다(함락/탈환). 게임 미러: src/game/frontline.js (하네스 패리티).
//
// balance: -100(마교 압도) ~ +100(정파 압도), 0은 팽팽한 접경.
// supply: 0(보급 끊김) ~ 100(풍족), 50이 보통. 보급이 끊기면 장악한
// 쪽이 버티지 못하고 전선이 가운데로 무너지고, 물가가 뛴다.

export type FrontControl = "jeongpa" | "magyo" | "neutral";
export const FRONT_HUB_IDS = ["magyo_outpost", "border_market"] as const;
export type FrontHubId = typeof FRONT_HUB_IDS[number];
export const FRONT_HUB_NAME: Record<FrontHubId, string> = {
  magyo_outpost: "혈운관 접경 전초", border_market: "황사진 접경 시장",
};
/** 거점 기본 장악 (전선이 보통일 때). 혈운관은 마교 분타, 황사진은 중립 장터. */
export const FRONT_DEFAULT_CONTROL: Record<FrontHubId, FrontControl> = {
  magyo_outpost: "magyo", border_market: "neutral",
};

export interface FrontLogEntry { gameMin: number; kind: string; text: string }
export interface FrontState {
  balance: number;
  supply: number;
  control: Record<FrontHubId, FrontControl>;
  /** 마지막으로 일일 전선 진행을 적용한 게임 분 (하루 단위 처리) */
  lastTickGameMin: number;
  /** 예고 소문을 이미 낸 방향 ("jeongpa"|"magyo"|null) — 중복 예고 방지 */
  warnedFor: "jeongpa" | "magyo" | null;
  /** 최근 전선 사건 기록 (객잔 정보·길 소식 재료, 최대 12건) */
  log: FrontLogEntry[];
}
export function emptyFrontline(gameMin = 540): FrontState {
  return {
    balance: -10, // 시작은 마교가 조금 앞선 접경 (분타가 길목에 있다)
    supply: 50,
    control: { ...FRONT_DEFAULT_CONTROL },
    lastTickGameMin: gameMin,
    warnedFor: null,
    log: [],
  };
}
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** 세이브/외부 입력 정리: 깨진 값은 기본 전선으로 (구버전 호환). */
export function sanitizeFrontline(raw: unknown, gameMin = 540): FrontState {
  const out = emptyFrontline(gameMin);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  if (typeof o.balance === "number" && Number.isFinite(o.balance))
    out.balance = round1(clamp(o.balance, -100, 100));
  if (typeof o.supply === "number" && Number.isFinite(o.supply))
    out.supply = round1(clamp(o.supply, 0, 100));
  if (o.control && typeof o.control === "object") {
    const c = o.control as Record<string, unknown>;
    for (const id of FRONT_HUB_IDS)
      if (c[id] === "jeongpa" || c[id] === "magyo" || c[id] === "neutral")
        out.control[id] = c[id] as FrontControl;
  }
  // 혈운관은 중립 장터가 되지 않는다 (요새는 어느 쪽 손에든 있다)
  if (out.control.magyo_outpost === "neutral")
    out.control.magyo_outpost = out.balance >= 55 ? "jeongpa" : "magyo";
  if (typeof o.lastTickGameMin === "number" && Number.isFinite(o.lastTickGameMin))
    out.lastTickGameMin = Math.max(0, o.lastTickGameMin);
  if (o.warnedFor === "jeongpa" || o.warnedFor === "magyo")
    out.warnedFor = o.warnedFor;
  if (Array.isArray(o.log))
    out.log = o.log.filter((e): e is FrontLogEntry =>
      !!e && typeof e === "object" &&
      typeof (e as FrontLogEntry).text === "string" &&
      typeof (e as FrontLogEntry).gameMin === "number")
      .map((e) => ({ gameMin: e.gameMin, kind: String(e.kind || "event"),
        text: e.text.slice(0, 160) })).slice(-12);
  return out;
}

export type FrontPhase = "magyo_dominant" | "magyo_advantage" | "contested" |
  "jeongpa_advantage" | "jeongpa_dominant";
export function frontPhase(balance: number): FrontPhase {
  if (balance <= -60) return "magyo_dominant";
  if (balance <= -25) return "magyo_advantage";
  if (balance >= 60) return "jeongpa_dominant";
  if (balance >= 25) return "jeongpa_advantage";
  return "contested";
}
export const FRONT_PHASE_NAME: Record<FrontPhase, string> = {
  magyo_dominant: "마교가 접경을 장악했다",
  magyo_advantage: "마교가 우세하다",
  contested: "팽팽하게 맞서고 있다",
  jeongpa_advantage: "정파가 우세하다",
  jeongpa_dominant: "정파가 접경을 장악했다",
};
export const isFrontHub = (hubId: string): hubId is FrontHubId =>
  (FRONT_HUB_IDS as readonly string[]).includes(hubId);

/** 전선 장악을 반영한 거점 실효 진영. 접경 거점이 아니면 정적 진영 그대로. */
export function effectiveHubFaction(
  hubId: string, staticFaction: string, front: FrontState,
): string {
  return isFrontHub(hubId) ? front.control[hubId] : staticFaction;
}

// ---------- 장악 전환 (함락/탈환) ----------
// 히스테리시스: 함락 문턱보다 탈환 문턱이 낮아, 경계에서 매일 뒤집히지 않는다.
export const FRONT_CAPTURE = {
  marketCapture: 65,   // |balance| 이상이면 황사진 장악
  marketRelease: 35,   // 이 아래로 식으면 수비대가 물러나 중립 장터로
  outpostCapture: 85,  // 정파가 혈운관 요새까지 함락
  outpostRelease: 55,  // 이 아래면 마교가 혈운관 탈환
  warnAt: 50,          // 예고 소문 문턱
  warnReset: 40,
};
export interface FrontEvent {
  kind: "capture" | "release" | "warning" | "clash" | "supply" | "shift";
  hubId?: FrontHubId;
  text: string;
  severity: 1 | 2 | 3; // 길 소식 도착 속도 (road-events WorldNews)
}
const CONTROL_NAME: Record<FrontControl, string> = {
  jeongpa: "정파", magyo: "마교", neutral: "중립 상인들",
};

/**
 * 세력도/보급 변화를 적용하고 장악 전환·예고 소문을 판정한다 (순수: 새 상태 반환).
 * delta 양수 = 정파 쪽으로, 음수 = 마교 쪽으로 전선이 밀린다.
 */
export function applyFrontDelta(
  front: FrontState, delta: number, supplyDelta: number,
  gameMin: number, reason = "",
): { state: FrontState; events: FrontEvent[] } {
  const state: FrontState = {
    ...front, control: { ...front.control }, log: [...front.log],
    balance: round1(clamp(front.balance + delta, -100, 100)),
    supply: round1(clamp(front.supply + supplyDelta, 0, 100)),
  };
  const events: FrontEvent[] = [];
  const b = state.balance;
  const setControl = (hubId: FrontHubId, next: FrontControl,
    kind: "capture" | "release", text: string) => {
    if (state.control[hubId] === next) return;
    state.control[hubId] = next;
    events.push({ kind, hubId, text, severity: 3 });
  };
  // 황사진: 중립 장터 ↔ 한쪽 장악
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
  // 혈운관: 마교 분타 요새 ↔ 정파 함락 (중립은 없다)
  if (b >= FRONT_CAPTURE.outpostCapture)
    setControl("magyo_outpost", "jeongpa", "capture",
      "정파 연합이 혈운관 전초를 함락했다! 천마신교 분타 깃발이 떨어졌다.");
  else if (state.control.magyo_outpost === "jeongpa" && b <= FRONT_CAPTURE.outpostRelease)
    setControl("magyo_outpost", "magyo", "release",
      "마교가 혈운관 전초를 탈환했다. 분타에 다시 교의 깃발이 올랐다.");
  // 예고 소문: 함락 전에 전선이 한쪽으로 기우는 것을 먼저 알린다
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

// ---------- 시간·NPC 사건 (일일 전선 진행) ----------
export interface FrontDayResult { state: FrontState; events: FrontEvent[] }
/**
 * 하루치 전선 진행: 평형 회귀 + 보급 회귀 + NPC 사건 1건(확률).
 * 사건은 순찰 충돌·보급 행렬·습격·증원 — 플레이어가 없어도 전선은 산다.
 * rng는 0..1 (결정적 테스트 가능). 극단은 오래 못 간다: 회귀가 가운데로
 * 당기고, 보급이 끊기면 장악한 쪽이 더 빨리 무너진다.
 */
export function advanceFrontDay(
  front: FrontState, gameMin: number, rng: () => number,
): FrontDayResult {
  let balance = front.balance;
  // 평형 회귀: 기울수록 되돌리려는 힘이 세다 (양쪽 다 본산이 멀다)
  balance += -balance * 0.03;
  // 보급 차단: 보급이 끊기면 앞선 쪽이 버티지 못해 전선이 무너진다
  if (front.supply < 30) balance += -balance * 0.05;
  // 보급 풍족: 앞선 쪽이 굳힌다
  if (front.supply > 70 && Math.abs(balance) > 20)
    balance += Math.sign(balance) * 1.5;
  let supply = front.supply + (50 - front.supply) * 0.08;
  const events: FrontEvent[] = [];
  const roll = rng();
  let delta = balance - front.balance;
  let supplyDelta = supply - front.supply;
  if (roll < 0.30) { // 순찰 충돌: 승자는 그날의 운 + 현재 우세
    const jeongpaWin = rng() < 0.5 + front.balance / 400;
    const swing = 3 + Math.floor(rng() * 5); // 3~7
    delta += jeongpaWin ? swing : -swing;
    events.push({ kind: "clash", severity: 2, text: jeongpaWin
      ? "황사진 밖 길목에서 곤륜 순찰이 마교 정찰대를 물리쳤다."
      : "황사진 밖 길목에서 마교 정찰대가 곤륜 순찰을 몰아냈다." });
  } else if (roll < 0.50) { // 보급 행렬 도착/차단
    if (rng() < 0.6) {
      supplyDelta += 10 + Math.floor(rng() * 8);
      events.push({ kind: "supply", severity: 1,
        text: "접경 보급 행렬이 무사히 닿아 장터 물가가 가라앉았다." });
    } else {
      supplyDelta -= 12 + Math.floor(rng() * 8);
      events.push({ kind: "supply", severity: 2,
        text: "접경 보급 행렬이 습격당해 길이 끊겼다. 장터 물가가 뛴다." });
    }
  } else if (roll < 0.62) { // 증원: 뒤진 쪽이 본산에서 사람을 보낸다 (되돌림)
    const swing = 4 + Math.floor(rng() * 4);
    delta += front.balance >= 0 ? -swing : swing;
    events.push({ kind: "clash", severity: 1, text: front.balance >= 0
      ? "천마신교 본산에서 접경으로 증원이 닿았다는 소식이다."
      : "곤륜과 무림맹에서 접경 순찰 증원이 닿았다는 소식이다." });
  }
  const applied = applyFrontDelta(
    { ...front, lastTickGameMin: gameMin }, delta, supplyDelta, gameMin);
  // 사건 문구는 로그에 남긴다 (객잔 정보 재료). 함락/예고는 applyFrontDelta가 기록.
  const state = applied.state;
  for (const e of events) state.log.push({ gameMin, kind: e.kind, text: e.text });
  state.log = state.log.slice(-12);
  return { state, events: [...events, ...applied.events] };
}

/** 경과한 날수만큼 전선을 진행한다 (긴 수면/이동 점프도 따라잡되 최대 30일). */
export function advanceFrontline(
  front: FrontState, gameMin: number, rng: () => number,
): FrontDayResult {
  let state = front;
  const events: FrontEvent[] = [];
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

// ---------- 플레이어 행동의 전선 영향 ----------
/** 접경 의뢰 완료가 전선을 얼마나 미는가. 템플릿별 고정값 + 보급. */
export function frontQuestDelta(
  templateId: string, playerFaction: string,
): { delta: number; supplyDelta: number; reason: string } | null {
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
/** 전선 의뢰 보상은 긴장할수록 후하다 (위험 수당). 접경 거점 의뢰만. */
export function frontQuestGoldFactor(balance: number): number {
  return 1 + Math.min(0.5, Math.abs(balance) / 200); // |100|에서 1.5배
}
/** 마교 서열 변동: 교내 강자가 오르면 접경 사기가 오른다. */
export function frontRankDelta(rankBefore: number, rankAfter: number): number {
  if (rankAfter < rankBefore) return -3; // 서열 상승 → 마교 우세
  if (rankAfter > rankBefore) return 2;  // 강등 → 정파 쪽으로
  return 0;
}
export interface FrontVictimInfo {
  name?: string; role?: string; job?: string | null; faction?: string;
}
/** 접경에서 쓰러진 NPC가 어느 쪽 전력인가 (아니면 null — 전선 무관). */
export function frontVictimFaction(
  npc: FrontVictimInfo, hubId: string,
): "jeongpa" | "magyo" | null {
  if (npc.faction === "jeongpa" || npc.faction === "magyo") return npc.faction;
  const name = npc.name || "";
  if (/교도|혈운관|마교|서역 상회 행수/.test(name)) return "magyo";
  if (/곤륜|정파|무림맹/.test(name) || npc.role === "hero") return "jeongpa";
  if (hubId === "magyo_outpost" && npc.role === "martial") return "magyo";
  if (hubId === "border_market" && (npc.job === "patrol" || npc.job === "officer"))
    return "jeongpa";
  return null;
}
/** 접경 전투 결과의 전선 영향. 제압은 절반, 확인 사살은 전력 손실이 크다. */
export function frontCombatDelta(
  victimFaction: "jeongpa" | "magyo" | null, killed: boolean,
): number {
  if (!victimFaction) return 0;
  const swing = killed ? 6 : 3;
  return victimFaction === "magyo" ? swing : -swing;
}

// ---------- 물가·순찰·분위기 ----------
/**
 * 접경 물가 계수 (buyPrice ctx.frontFactor로 곱한다).
 * 긴장·보급 차단이면 비싸지고, 장악한 쪽 일원은 싸게, 원수는 웃돈을 낸다.
 * 사파·낭인은 양쪽 거래가 가능해 긴장 속에서도 덜 비싸다.
 */
export function frontPriceFactor(
  front: FrontState, hubId: string, playerFaction: string,
): number {
  if (!isFrontHub(hubId)) return 1;
  let f = 1;
  if (Math.abs(front.balance) >= 60) f += 0.15;      // 전선 긴장
  else if (Math.abs(front.balance) >= 35) f += 0.07;
  if (front.supply < 30) f += 0.2;                   // 보급 차단
  else if (front.supply < 40) f += 0.08;
  else if (front.supply > 70) f -= 0.05;             // 보급 풍족
  const control = front.control[hubId];
  if (control !== "neutral" && playerFaction === control) f -= 0.1;
  else if ((control === "magyo" && playerFaction === "jeongpa") ||
           (control === "jeongpa" && playerFaction === "magyo")) f += 0.1;
  if (playerFaction === "sapa" || playerFaction === "nangin") f -= 0.04;
  return Math.round(clamp(f, 0.8, 1.45) * 100) / 100;
}
/** 보급이 끊길수록 암시장 매입가가 후해진다 (밀수꾼의 이득). */
export function frontSellFactor(front: FrontState, hubId: string): number {
  if (!isFrontHub(hubId)) return 1;
  return front.supply < 30 ? 1.25 : front.supply < 40 ? 1.1 : 1;
}
export interface FrontPatrolPlan { faction: FrontControl; count: number; label: string }
/**
 * 거점에 추가로 서는 전선 순찰 구성. 장악한 쪽이 순찰을 늘리고,
 * 예고 단계(함락 임박)에는 수비 증원이 붙는다. 중립 시장은 양쪽 감시.
 */
export function frontPatrolPlan(front: FrontState, hubId: string): FrontPatrolPlan[] {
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
/** 객잔 정보·지도·입장 안내용 전선 한 줄. */
export function frontStatusLine(front: FrontState): string {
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
/** 전선이 평소와 달라 객잔에서 들려줄 만한가. */
export function frontIsNoteworthy(front: FrontState): boolean {
  return Math.abs(front.balance) >= 25 || front.supply < 35 ||
    front.control.border_market !== "neutral" ||
    front.control.magyo_outpost !== "magyo" || !!front.warnedFor;
}
