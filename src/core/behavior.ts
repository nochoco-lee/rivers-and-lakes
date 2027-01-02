// NPC 행동 결정 구조 (엔진 독립 코어, docs/npc-behavior.md).
//
// 기존에는 "한 명이 쓰러지면 도망간다", "무림인은 반격하고 평민은 도망친다"처럼
// 행동이 각 시스템에 하드코딩돼 있었다. 이 모듈은 그 판정을 한곳으로 모은다:
//
//   상황 인식(Perception) → 특징 벡터(Features) → 선언적 규칙(BEHAVIOR_RULES)
//   → 유틸리티 점수 → 행동 선택(BehaviorDecision, 점수·이유 포함)
//
// 유틸리티 AI를 고른 이유: 행동 트리는 분기가 늘어날수록 조건이 코드에 박히지만,
// 유틸리티는 "행동 = 가중치 표 한 줄"이라 새 행동/성격/상황을 데이터로 추가할 수
// 있고, 전력·체력·동료·성격이 연속값으로 섞여 같은 상황에서도 NPC마다 다르게
// 행동한다. 규칙은 전부 아래 표에 선언돼 있으며, 호출자는 opts.rules로 규칙을
// 더하거나 바꿔 끼울 수 있다 (확장 방법: docs/npc-behavior.md).
//
// 결정은 순수 함수다. 난수는 주입받지 않으면 쓰지 않으며(결정적), 같은 입력이면
// 같은 행동이 나온다. 흔들림이 필요하면 opts.jitterSeed로 결정적 지터를 준다.

// ---------- 성격 ----------

/** 성격 파라미터. 전부 0~1. 판단 가중치와 곱해진다. */
export interface Personality {
  bravery: number;      // 용맹 — 불리해도 맞선다
  timidity: number;     // 겁 — 위험하면 물러난다
  loyalty: number;      // 의리/충성 — 동료·문파를 버리지 않는다
  greed: number;        // 탐욕 — 돈이 걸리면 협상·요구에 기운다
  honor: number;        // 협기/명예 — 악행을 보면 개입하고, 항복을 수치로 여긴다
  vengefulness: number; // 원한을 품는 정도 — 복수를 준비한다
  caution: number;      // 신중함 — 경고·감시·도움 요청을 먼저 한다
}

export const PERSONALITY_TRAITS = [
  "bravery", "timidity", "loyalty", "greed", "honor", "vengefulness", "caution",
] as const;
export type PersonalityTrait = (typeof PERSONALITY_TRAITS)[number];

/**
 * 역할/직업별 기본 성격. 개인차는 personalityFor의 해시 지터로 얹는다.
 * 새 역할은 여기에 한 줄 추가하면 된다. 없는 역할은 평민 기본값을 쓴다.
 */
export const PERSONALITY_ARCHETYPES: Record<string, Personality> = {
  commoner:  { bravery: 0.25, timidity: 0.65, loyalty: 0.40, greed: 0.35, honor: 0.35, vengefulness: 0.30, caution: 0.60 },
  merchant:  { bravery: 0.30, timidity: 0.60, loyalty: 0.35, greed: 0.75, honor: 0.30, vengefulness: 0.35, caution: 0.65 },
  porter:    { bravery: 0.35, timidity: 0.55, loyalty: 0.45, greed: 0.40, honor: 0.30, vengefulness: 0.30, caution: 0.55 },
  beggar:    { bravery: 0.30, timidity: 0.55, loyalty: 0.55, greed: 0.45, honor: 0.40, vengefulness: 0.35, caution: 0.70 },
  martial:   { bravery: 0.65, timidity: 0.30, loyalty: 0.75, greed: 0.25, honor: 0.70, vengefulness: 0.45, caution: 0.45 },
  hero:      { bravery: 0.85, timidity: 0.15, loyalty: 0.70, greed: 0.10, honor: 0.95, vengefulness: 0.35, caution: 0.40 },
  patrol:    { bravery: 0.65, timidity: 0.30, loyalty: 0.80, greed: 0.20, honor: 0.75, vengefulness: 0.40, caution: 0.55 },
  officer:   { bravery: 0.60, timidity: 0.35, loyalty: 0.85, greed: 0.30, honor: 0.65, vengefulness: 0.40, caution: 0.60 },
  elder:     { bravery: 0.80, timidity: 0.15, loyalty: 0.90, greed: 0.10, honor: 0.85, vengefulness: 0.50, caution: 0.50 },
  sapa:      { bravery: 0.55, timidity: 0.40, loyalty: 0.45, greed: 0.70, honor: 0.25, vengefulness: 0.60, caution: 0.50 },
  bandit:    { bravery: 0.45, timidity: 0.55, loyalty: 0.35, greed: 0.85, honor: 0.10, vengefulness: 0.55, caution: 0.45 },
  bandit_chief: { bravery: 0.70, timidity: 0.30, loyalty: 0.55, greed: 0.80, honor: 0.20, vengefulness: 0.70, caution: 0.40 },
  escort:    { bravery: 0.70, timidity: 0.25, loyalty: 0.85, greed: 0.35, honor: 0.65, vengefulness: 0.40, caution: 0.55 },
  revenge:   { bravery: 0.75, timidity: 0.20, loyalty: 0.85, greed: 0.15, honor: 0.60, vengefulness: 0.95, caution: 0.35 },
  master:    { bravery: 0.80, timidity: 0.10, loyalty: 0.50, greed: 0.10, honor: 0.80, vengefulness: 0.30, caution: 0.60 },
  bounty_hunter: { bravery: 0.70, timidity: 0.25, loyalty: 0.30, greed: 0.90, honor: 0.35, vengefulness: 0.30, caution: 0.55 },
};

/** 진영 성향. 정파는 뭉치고, 사파는 흩어지고, 마교는 강자지존, 혈교는 광기다. */
export type NpcFaction = "jeongpa" | "sapa" | "magyo" | "blood" | "neutral";
export const FACTION_PERSONALITY_MODIFIERS: Record<NpcFaction, Partial<Personality>> = {
  // 정파: 질 것 같아도 의리로 뭉쳐 끝까지 싸운다
  jeongpa: { bravery: 0.08, timidity: -0.12, loyalty: 0.18, honor: 0.10, greed: -0.05 },
  // 사파: 의리가 얕아 몇 명 당하면 흩어진다 (개인차 지터가 독한 녀석을 남긴다)
  sapa: { bravery: -0.04, timidity: 0.10, loyalty: -0.18, greed: 0.10, honor: -0.12, vengefulness: 0.08 },
  // 마교: 강자지존. 용맹하지만 충성은 약하고 원한은 깊다.
  // 강하면 끝까지, 약하면 도망/항복은 magyoDominance 특징이 만든다.
  magyo: { bravery: 0.12, timidity: -0.06, loyalty: -0.10, honor: -0.08, vengefulness: 0.14, caution: -0.08 },
  // 혈교: 피의 제사와 광기. 함부로 물러서지 않고 원한을 오래 품는다(삼파전 Batch E).
  blood: { bravery: 0.16, timidity: -0.10, loyalty: -0.04, honor: -0.16, vengefulness: 0.18, caution: -0.12 },
  neutral: {},
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

/** 문자열 해시 → [0,1). 같은 NPC는 언제나 같은 성격이 되게 하는 결정적 지터용. */
export function hash01(key: string, salt = 0): number {
  let h = 2166136261 ^ (salt * 16777619);
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * NPC 성격 결정. 역할/직업 원형에 id 해시로 ±0.18 개인차를 얹는다.
 * overrides로 특정 NPC(장로·채주 등)의 성격을 고정할 수도 있다.
 */
export function personalityFor(
  seedKey: string,
  roleOrJob: string,
  overrides: Partial<Personality> = {},
  faction: NpcFaction = "neutral",
): Personality {
  const base = PERSONALITY_ARCHETYPES[roleOrJob] ?? PERSONALITY_ARCHETYPES.commoner;
  const mod = FACTION_PERSONALITY_MODIFIERS[faction] ?? {};
  const out = {} as Personality;
  PERSONALITY_TRAITS.forEach((trait, i) => {
    const jitter = (hash01(`${seedKey}:${roleOrJob}`, i + 1) - 0.5) * 0.36;
    out[trait] = clamp01(overrides[trait] ?? base[trait] + (mod[trait] ?? 0) + jitter);
  });
  return out;
}

// ---------- 상황 인식 ----------

/** 행동을 촉발한 상황 종류. 규칙은 맥락별로 켜지고 꺼진다. */
export type BehaviorContext =
  | "attacked"        // 내가 맞았다
  | "combat"          // 전투 중 재평가 (무리 단위 포함)
  | "witnessed_crime" // 범죄를 목격했다
  | "intrusion"       // 본거지/구역에 침입자가 있다
  | "encounter"       // 길/도시에서 마주쳤다 (원수·마두 등)
  | "toll_demand"     // 통행료를 요구하는 쪽 / 요구받는 쪽의 흥정
  | "escort_threat"   // 표행·호위 대상이 위협받는다
  | "revenge_due";    // 원한을 갚을 때가 됐다

export type BehaviorAction =
  | "attack"          // 공격/반격/추격
  | "flee"            // 도망 (산채·집 등 갈 곳이 있으면 그쪽으로)
  | "surrender"       // 항복 — 무기 놓고 살려달라 한다
  | "negotiate"       // 협상 — 돈/신용으로 무마하거나 흥정한다
  | "demand"          // 요구 — 통행료 등을 요구하며 버틴다
  | "warn"            // 경고 — 멈추라 하고 기회를 준다
  | "watch"           // 감시 — 거리 두고 지켜본다
  | "call_help"       // 도움 요청 — 동료·장로·관아를 부른다
  | "prepare_revenge" // 복수 준비 — 지금은 물러나고 원한을 기록한다
  | "ignore";         // 무시/일상 유지

export const BEHAVIOR_ACTION_NAME: Record<BehaviorAction, string> = {
  attack: "공격", flee: "도망", surrender: "항복", negotiate: "협상",
  demand: "요구", warn: "경고", watch: "감시", call_help: "도움 요청",
  prepare_revenge: "복수 준비", ignore: "무시",
};

/**
 * 상황 인식 입력. 게임 레이어가 월드 상태에서 채워 넣는다.
 * 모르는 값은 기본값(중립)으로 둬도 된다 — 전부 선택 필드다.
 */
export interface Perception {
  context: BehaviorContext;
  /** 내 전력 (체력·공격력·무공을 합친 추상 수치). powerOf 헬퍼 참고. */
  selfPower?: number;
  /** 곁에서 함께 싸울 동료 전력 합. */
  allyPower?: number;
  allyCount?: number;
  /** 쓰러진 동료 수 / 원래 동료 수. */
  allyDownCount?: number;
  allyTotalCount?: number;
  /** 상대(플레이어 등 위협) 전력. */
  threatPower?: number;
  enemyCount?: number;
  hpRatio?: number;           // 내 체력 비율 0~1
  distance?: number;          // 상대까지 거리(m)
  duty?: number;              // 직무 의무 0~1 (문지기·순찰·표사는 높다)
  bloodEnemy?: boolean;       // 정·마 원수 관계인가
  homeGround?: boolean;       // 내 본거지/구역인가
  crimeSeverity?: number;     // 목격한 범죄의 심각도 0~1 (살인=1)
  grudge?: number;            // 상대에게 품은 원한 0~100 (은원 장부)
  gratitude?: number;         // 상대에게 진 은혜 0~100
  playerStanding?: number;    // 플레이어 평판 -100~100
  playerCredit?: number;      // 플레이어 신용 0~100
  /** 협상 재료의 가치 0~1 (낸 통행료/신용/거래 제안이 얼마나 매력적인가). */
  negotiationValue?: number;
  escapeChance?: number;      // 도망칠 수 있는 정도 0~1 (산채·골목·말 등)
  terrainAdvantage?: number;  // 지형 우위 -1~1 (높은 곳·본거지 시설 등)
  noncombatant?: boolean;     // 싸울 줄 모르는 평민인가
  disguised?: boolean;        // 상대가 위장 중이라 정체를 모르는가
  witnessed?: boolean;        // 보는 눈이 있는가 (소문이 퍼지는 상황)
  faction?: NpcFaction;       // 내 진영 성향 (정파 결속/사파 흩어짐/마교 강자지존)
}

/** 전력 추상 수치: 체력 풀과 한 방 위력을 섞는다. 게임/코어 공용. */
export function powerOf(opts: {
  maxHp: number; hp?: number; damage?: number; martial?: boolean;
}): number {
  const hpRatio = opts.hp === undefined ? 1 : clamp01(opts.hp / Math.max(1, opts.maxHp));
  return (opts.maxHp / 20 + (opts.damage ?? 5)) * (0.35 + 0.65 * hpRatio) *
    (opts.martial ? 1.15 : 1);
}

/** 플레이어 전력. 공격 한 방이 세므로 damage를 눌러서 반영한다. */
export function playerPowerOf(opts: {
  maxHp: number; hp: number; attackDamage: number; weaponBuff?: boolean;
}): number {
  const hpRatio = clamp01(opts.hp / Math.max(1, opts.maxHp));
  return (opts.maxHp / 20 + opts.attackDamage / 3 + (opts.weaponBuff ? 2 : 0)) *
    (0.35 + 0.65 * hpRatio);
}

// ---------- 특징 벡터 ----------

/**
 * 규칙 가중치가 곱해지는 특징들. 대부분 0~1, 부호 있는 것만 -1~1.
 * 새 특징이 필요하면 여기 계산을 추가하고 규칙 표에서 참조하면 된다.
 */
export interface BehaviorFeatures {
  powerAdvantage: number;  // -1(압도당함)~1(압도함). 전력비의 로그
  outnumbered: number;     // 수적 열세 0~1
  wounded: number;         // 내 부상 정도 0~1
  allyDown: number;        // 동료가 쓰러진 비율 0~1
  duty: number;
  bloodEnemy: number;
  homeGround: number;
  crimeSeverity: number;
  grudge: number;          // 0~1로 정규화
  gratitude: number;
  feared: number;          // 플레이어 악명 0~1 (평판이 낮을수록 큼)
  respected: number;       // 플레이어 명성 0~1
  credit: number;          // 플레이어 신용 0~1
  negotiationValue: number;
  escapeChance: number;
  terrainAdvantage: number;
  noncombatant: number;
  disguised: number;
  witnessed: number;
  close: number;           // 상대가 가까울수록 1
  minorOffense: number;    // 경미한 범죄/침입 0~1 (경고가 먼저인 상황)
  activeThreat: number;    // 이미 공격이 오가는 상황인가 0/1
  factionResolve: number;  // 정파 결속: 질수록·동료가 쓰러질수록 뭉친다 0~1
  factionScatter: number;  // 사파 흩어짐: 동료가 당하면 도망 쪽으로 기운다 0~1
  magyoDominance: number;  // 마교 강자지존: 내가 강하면 +, 약하면 - (-1~1)
}

export function behaviorFeatures(p: Perception): BehaviorFeatures {
  const self = Math.max(0.1, p.selfPower ?? 8);
  const ally = Math.max(0, p.allyPower ?? 0);
  const threat = Math.max(0.1, p.threatPower ?? 10);
  const allyCount = Math.max(0, p.allyCount ?? 0);
  const enemyCount = Math.max(1, p.enemyCount ?? 1);
  const allyTotal = Math.max(0, p.allyTotalCount ?? allyCount);
  const powerAdvantage = clamp(Math.log2((self + ally) / threat) / 2, -1, 1);
  const allyDown = allyTotal > 0 ? clamp01((p.allyDownCount ?? 0) / allyTotal) : 0;
  const losing = Math.max(0, -powerAdvantage);
  return {
    powerAdvantage,
    outnumbered: clamp((enemyCount - allyCount - 1) / 3, 0, 1),
    wounded: 1 - clamp01(p.hpRatio ?? 1),
    allyDown,
    duty: clamp01(p.duty ?? 0),
    bloodEnemy: p.bloodEnemy ? 1 : 0,
    homeGround: p.homeGround ? 1 : 0,
    crimeSeverity: clamp01(p.crimeSeverity ?? 0),
    grudge: clamp01((p.grudge ?? 0) / 100),
    gratitude: clamp01((p.gratitude ?? 0) / 100),
    feared: clamp01(-(p.playerStanding ?? 0) / 100),
    respected: clamp01((p.playerStanding ?? 0) / 100),
    credit: clamp01((p.playerCredit ?? 0) / 100),
    negotiationValue: clamp01(p.negotiationValue ?? 0),
    escapeChance: clamp01(p.escapeChance ?? 0.5),
    terrainAdvantage: clamp(p.terrainAdvantage ?? 0, -1, 1),
    noncombatant: p.noncombatant ? 1 : 0,
    disguised: p.disguised ? 1 : 0,
    witnessed: p.witnessed ? 1 : 0,
    close: clamp01(1 - (p.distance ?? 10) / 30),
    minorOffense: !p.bloodEnemy && (p.context === "witnessed_crime" || p.context === "intrusion")
      ? 1 - clamp01(p.crimeSeverity ?? 0) : 0,
    activeThreat: ["attacked", "combat", "escort_threat", "revenge_due"]
      .includes(p.context) ? 1 : 0,
    factionResolve: p.faction === "jeongpa"
      ? clamp01(allyDown * 0.7 + losing * 0.6) : 0,
    // 사파 흩어짐은 열세일 때 폭발한다. 이기고 있으면 동료가 쓰러져도 버틴다.
    factionScatter: p.faction === "sapa"
      ? clamp01(allyDown * (0.1 + 0.8 * losing) + losing * 0.5) : 0,
    magyoDominance: p.faction === "magyo" ? powerAdvantage : 0,
  };
}

// ---------- 선언적 규칙 ----------

export interface BehaviorGate {
  feature: keyof BehaviorFeatures;
  min?: number;
  max?: number;
}

/**
 * 행동 규칙 한 줄. 점수 = base + Σ weights[특징]×특징값 + Σ traitWeights[성격]×성격값.
 * gates를 하나라도 못 넘으면 그 행동은 후보에서 빠진다 (예: 협상 재료가 없으면 협상 불가).
 * 새 행동 추가 = 이 표에 줄 추가 (+ 게임 레이어에서 그 행동의 실행 방법 연결).
 */
export interface BehaviorRule {
  action: BehaviorAction;
  contexts: BehaviorContext[] | "*";
  base: number;
  weights?: Partial<Record<keyof BehaviorFeatures, number>>;
  traitWeights?: Partial<Record<PersonalityTrait, number>>;
  gates?: BehaviorGate[];
}

export const BEHAVIOR_RULES: readonly BehaviorRule[] = [
  {
    action: "attack",
    contexts: ["attacked", "combat", "witnessed_crime", "intrusion", "encounter", "escort_threat", "revenge_due"],
    base: -0.3,
    weights: {
      powerAdvantage: 1.5, outnumbered: -0.9, wounded: -1.1, allyDown: -0.7,
      duty: 0.8, bloodEnemy: 2.2, homeGround: 0.7, crimeSeverity: 1.9,
      grudge: 1.2, gratitude: -1.4, feared: -0.5, respected: -0.4,
      terrainAdvantage: 0.5, noncombatant: -2.4, disguised: -2.4, close: 0.3,
      minorOffense: -1.7, activeThreat: 0.6,
      factionResolve: 1.1, factionScatter: -0.85, magyoDominance: 0.9,
    },
    traitWeights: { bravery: 1.3, timidity: -1.2, loyalty: 0.8, honor: 0.7, vengefulness: 0.6, caution: -0.4 },
  },
  {
    action: "flee",
    contexts: ["attacked", "combat", "encounter", "escort_threat", "toll_demand"],
    base: -1.1,
    weights: {
      powerAdvantage: -1.7, outnumbered: 0.8, wounded: 1.2, allyDown: 1.1,
      duty: -1.3, bloodEnemy: -0.6, homeGround: -0.5, grudge: -0.5,
      feared: 0.9, escapeChance: 2.3, terrainAdvantage: -0.4,
      noncombatant: 1.6, close: 0.2,
      factionResolve: -1.2, factionScatter: 1.15, magyoDominance: -1.0,
    },
    traitWeights: { bravery: -1.0, timidity: 1.5, loyalty: -1.1, honor: -0.7, caution: 0.4 },
  },
  {
    action: "surrender",
    contexts: ["attacked", "combat"],
    base: -1.6,
    weights: {
      powerAdvantage: -1.6, outnumbered: 0.7, wounded: 2.2, allyDown: 1.5,
      duty: -0.9, bloodEnemy: -1.2, escapeChance: -2.1, feared: -0.6,
      respected: 0.7, noncombatant: 0.6,
      factionResolve: -0.9, factionScatter: 0.7, magyoDominance: -0.9,
    },
    traitWeights: { bravery: -0.9, timidity: 1.1, loyalty: -0.6, honor: -1.0, caution: 0.5 },
    // 멀쩡하고 유리한데 항복하지는 않는다. 다쳤거나 동료가 쓰러졌거나 크게 밀릴 때만.
    gates: [{ feature: "powerAdvantage", max: 0.15 }],
  },
  {
    action: "negotiate",
    contexts: ["combat", "toll_demand", "encounter", "attacked"],
    base: -0.9,
    weights: {
      powerAdvantage: -0.5, wounded: 0.5, allyDown: 0.5, bloodEnemy: -1.8,
      negotiationValue: 2.2, credit: 0.9, gratitude: 0.8, grudge: -0.9,
      feared: -0.3, respected: 0.4, factionScatter: 0.4,
    },
    traitWeights: { greed: 1.4, bravery: -0.3, timidity: 0.4, honor: -0.4, caution: 0.5 },
    gates: [{ feature: "negotiationValue", min: 0.35 }],
  },
  {
    action: "demand",
    contexts: ["toll_demand"],
    base: 0.2,
    weights: {
      powerAdvantage: 1.2, wounded: -1.0, allyDown: -0.9, feared: -0.8,
      negotiationValue: -0.8, credit: -1.0, terrainAdvantage: 0.4,
      magyoDominance: 0.6, factionScatter: -0.5,
    },
    traitWeights: { greed: 1.2, bravery: 0.6, timidity: -0.8, honor: -0.5 },
  },
  {
    action: "warn",
    contexts: ["witnessed_crime", "intrusion", "encounter", "escort_threat"],
    base: 0.5,
    weights: {
      powerAdvantage: 0.5, wounded: -0.6, duty: 1.2, bloodEnemy: -1.6,
      homeGround: 0.6, crimeSeverity: -1.7, feared: -0.3, disguised: 0.8,
      minorOffense: 1.1, activeThreat: -1.3,
      noncombatant: -1.2,
    },
    traitWeights: { honor: 0.8, caution: 0.9, bravery: 0.4, timidity: -0.4 },
  },
  {
    action: "watch",
    contexts: ["intrusion", "encounter", "witnessed_crime", "combat"],
    base: -0.4,
    weights: {
      powerAdvantage: -0.4, duty: 0.9, bloodEnemy: -1.4, homeGround: 0.5,
      crimeSeverity: -0.7, feared: 0.3, disguised: 0.9,
      noncombatant: 0.2,
    },
    traitWeights: { caution: 1.1, timidity: 0.5, bravery: -0.3, loyalty: 0.4 },
  },
  {
    action: "call_help",
    contexts: ["witnessed_crime", "intrusion", "combat", "attacked", "escort_threat"],
    base: -1.0,
    weights: {
      powerAdvantage: -0.9, outnumbered: 0.8, wounded: 0.5, allyDown: 0.6,
      duty: 0.9, homeGround: 1.0, crimeSeverity: 1.0, noncombatant: 0.8,
      witnessed: 0.5, factionResolve: 0.6,
    },
    traitWeights: { caution: 0.8, timidity: 0.6, loyalty: 0.5, bravery: -0.5 },
    // 부를 곳(본거지·동료·보는 눈)이 있어야 한다.
    gates: [{ feature: "homeGround", min: 0.5 }],
  },
  {
    action: "prepare_revenge",
    contexts: ["attacked", "combat", "revenge_due", "encounter"],
    base: -1.2,
    weights: {
      powerAdvantage: -0.8, wounded: 0.7, allyDown: 0.8, grudge: 2.0,
      gratitude: -1.2, escapeChance: 0.5,
    },
    traitWeights: { vengefulness: 1.6, loyalty: 0.7, caution: 0.6, bravery: -0.2 },
    gates: [{ feature: "grudge", min: 0.2 }],
  },
  {
    action: "ignore",
    contexts: "*",
    base: -0.8,
    weights: {
      duty: -1.2, bloodEnemy: -2.0, crimeSeverity: -1.5, grudge: -1.0,
      gratitude: 0.6, respected: 0.5, disguised: 0.8, close: -0.4,
    },
    traitWeights: { timidity: 0.3, caution: -0.2, honor: -0.5 },
  },
];

// ---------- 결정 ----------

export interface BehaviorScore {
  action: BehaviorAction;
  score: number;
  /** 점수에 가장 크게 기여한 항목들 (디버그/대사/보고용). */
  reasons: { key: string; contribution: number }[];
}

export interface BehaviorDecision {
  action: BehaviorAction;
  scores: BehaviorScore[]; // 점수 내림차순. 게이트에서 탈락한 행동은 없다
  features: BehaviorFeatures;
}

export interface DecideOptions {
  /** 지금 하고 있는 행동. 관성 보너스를 받아 매 틱 뒤집히지 않는다. */
  currentAction?: BehaviorAction | null;
  /** 관성 보너스 크기 (기본 0.35). */
  inertia?: number;
  /** 규칙 표 교체/확장. 기본 BEHAVIOR_RULES. */
  rules?: readonly BehaviorRule[];
  /** 결정적 지터 시드. 주면 행동마다 ±0.08 흔들림이 붙는다 (같은 시드=같은 결과). */
  jitterSeed?: string;
}

function ruleApplies(rule: BehaviorRule, p: Perception, f: BehaviorFeatures): boolean {
  if (rule.contexts !== "*" && !rule.contexts.includes(p.context)) return false;
  for (const g of rule.gates ?? []) {
    const v = f[g.feature];
    if (g.min !== undefined && v < g.min) return false;
    if (g.max !== undefined && v > g.max) return false;
  }
  return true;
}

export function scoreBehavior(
  rule: BehaviorRule, f: BehaviorFeatures, personality: Personality,
): BehaviorScore {
  let score = rule.base;
  const reasons: { key: string; contribution: number }[] = [
    { key: "base", contribution: rule.base },
  ];
  for (const [key, w] of Object.entries(rule.weights ?? {})) {
    const c = (w ?? 0) * f[key as keyof BehaviorFeatures];
    if (c !== 0) { score += c; reasons.push({ key, contribution: c }); }
  }
  for (const [key, w] of Object.entries(rule.traitWeights ?? {})) {
    const c = (w ?? 0) * personality[key as PersonalityTrait];
    if (c !== 0) { score += c; reasons.push({ key: `trait:${key}`, contribution: c }); }
  }
  reasons.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  return { action: rule.action, score, reasons: reasons.slice(0, 4) };
}

/** 상황+성격 → 행동. 후보가 하나도 없으면 ignore. */
export function decideBehavior(
  perception: Perception,
  personality: Personality,
  opts: DecideOptions = {},
): BehaviorDecision {
  const features = behaviorFeatures(perception);
  const rules = opts.rules ?? BEHAVIOR_RULES;
  const scores: BehaviorScore[] = [];
  for (const rule of rules) {
    if (!ruleApplies(rule, perception, features)) continue;
    const s = scoreBehavior(rule, features, personality);
    if (opts.currentAction === rule.action)
      s.score += opts.inertia ?? 0.35;
    if (opts.jitterSeed)
      s.score += (hash01(opts.jitterSeed, rule.action.length * 31 + rule.action.charCodeAt(0)) - 0.5) * 0.16;
    scores.push(s);
  }
  scores.sort((a, b) => b.score - a.score);
  if (!scores.length) scores.push({ action: "ignore", score: 0, reasons: [] });
  return { action: scores[0].action, scores, features };
}

/**
 * 무리(녹림·문파 제자·표행 호위) 단위 결정.
 * 성격은 구성원 평균에 우두머리(첫 번째 또는 leaderIndex)를 두 배로 반영하고,
 * 전력은 합산한다. 한 명이 쓰러졌다고 무조건 도망가지 않는다 — 남은 전력,
 * 우두머리 성격, 도망칠 곳, 상대 악명이 함께 정한다.
 */
export function decideGroupBehavior(
  members: { personality: Personality; power: number; down?: boolean;
    faction?: NpcFaction }[],
  perception: Perception,
  opts: DecideOptions & { leaderIndex?: number } = {},
): BehaviorDecision {
  const alive = members.filter((m) => !m.down);
  const leader = members[opts.leaderIndex ?? 0];
  const personality = {} as Personality;
  for (const trait of PERSONALITY_TRAITS) {
    let sum = 0, weight = 0;
    members.forEach((m, i) => {
      const w = i === (opts.leaderIndex ?? 0) ? 2 : 1;
      sum += m.personality[trait] * w; weight += w;
    });
    personality[trait] = weight ? sum / weight : 0.5;
  }
  if (leader && alive.length === 0) {
    // 전원 쓰러짐: 결정할 무리가 없다.
    return { action: "ignore", scores: [], features: behaviorFeatures(perception) };
  }
  const selfPower = alive.reduce((s, m) => s + m.power, 0);
  const hpRatio = perception.hpRatio ??
    (members.length ? alive.length / members.length : 1);
  return decideBehavior({
    ...perception,
    faction: perception.faction ??
      members[opts.leaderIndex ?? 0]?.faction ??
      members.find((m) => m.faction)?.faction,
    selfPower: perception.selfPower ?? selfPower,
    allyCount: perception.allyCount ?? Math.max(0, alive.length - 1),
    allyDownCount: perception.allyDownCount ?? (members.length - alive.length),
    allyTotalCount: perception.allyTotalCount ?? members.length,
    hpRatio,
  }, personality, opts);
}

/** 규칙 표 검증: 중복 행동, 모르는 특징/성격 참조를 잡는다 (확장 시 실수 방지). */
export function validateBehaviorRules(rules: readonly BehaviorRule[] = BEHAVIOR_RULES): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const featureKeys = new Set(Object.keys(behaviorFeatures({ context: "combat" })));
  for (const rule of rules) {
    if (seen.has(rule.action)) errors.push(`중복 행동 규칙: ${rule.action}`);
    seen.add(rule.action);
    for (const key of Object.keys(rule.weights ?? {}))
      if (!featureKeys.has(key)) errors.push(`${rule.action}: 모르는 특징 ${key}`);
    for (const key of Object.keys(rule.traitWeights ?? {}))
      if (!(PERSONALITY_TRAITS as readonly string[]).includes(key))
        errors.push(`${rule.action}: 모르는 성격 ${key}`);
    for (const g of rule.gates ?? [])
      if (!featureKeys.has(g.feature)) errors.push(`${rule.action}: 모르는 게이트 특징 ${g.feature}`);
  }
  return errors;
}
