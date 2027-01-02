// behavior.js — NPC 행동 결정 (코어 behavior.ts 미러 + 게임 어댑터)
// 설계: docs/npc-behavior.md. 상황 인식 → 특징 벡터 → 선언적 규칙(BEHAVIOR_RULES)
// → 유틸리티 점수 → 행동. "한 명 쓰러지면 도망" 같은 하드코딩을 여기로 모았다.
// 규칙 표/성격 원형은 코어와 같아야 하며, 하네스가 코어와 결정 패리티를 검사한다.
import { S } from "./state.js";
import { WORLD_LOCATIONS } from "./data.js";

export const PERSONALITY_TRAITS = [
  "bravery", "timidity", "loyalty", "greed", "honor", "vengefulness", "caution",
];
export const PERSONALITY_ARCHETYPES = {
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

export const BEHAVIOR_ACTION_NAME = {
  attack: "공격", flee: "도망", surrender: "항복", negotiate: "협상",
  demand: "요구", warn: "경고", watch: "감시", call_help: "도움 요청",
  prepare_revenge: "복수 준비", ignore: "무시",
};

// 진영 성향 (코어 FACTION_PERSONALITY_MODIFIERS 미러)
export const FACTION_PERSONALITY_MODIFIERS = {
  jeongpa: { bravery: 0.08, timidity: -0.12, loyalty: 0.18, honor: 0.10, greed: -0.05 },
  sapa: { bravery: -0.04, timidity: 0.10, loyalty: -0.18, greed: 0.10, honor: -0.12, vengefulness: 0.08 },
  magyo: { bravery: 0.12, timidity: -0.06, loyalty: -0.10, honor: -0.08, vengefulness: 0.14, caution: -0.08 },
  blood: { bravery: 0.16, timidity: -0.10, loyalty: -0.04, honor: -0.16, vengefulness: 0.18, caution: -0.12 },
  neutral: {},
};
const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

export function hash01(key, salt = 0) {
  let h = 2166136261 ^ (salt * 16777619);
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export function personalityFor(seedKey, roleOrJob, overrides = {}, faction = "neutral") {
  const base = PERSONALITY_ARCHETYPES[roleOrJob] || PERSONALITY_ARCHETYPES.commoner;
  const mod = FACTION_PERSONALITY_MODIFIERS[faction] || {};
  const out = {};
  PERSONALITY_TRAITS.forEach((trait, i) => {
    const jitter = (hash01(`${seedKey}:${roleOrJob}`, i + 1) - 0.5) * 0.36;
    out[trait] = clamp01(overrides[trait] ?? base[trait] + (mod[trait] ?? 0) + jitter);
  });
  return out;
}

export function powerOf({ maxHp, hp, damage = 5, martial = false }) {
  const hpRatio = hp === undefined ? 1 : clamp01(hp / Math.max(1, maxHp));
  return (maxHp / 20 + damage) * (0.35 + 0.65 * hpRatio) * (martial ? 1.15 : 1);
}
export function playerPowerOf({ maxHp, hp, attackDamage, weaponBuff = false }) {
  const hpRatio = clamp01(hp / Math.max(1, maxHp));
  return (maxHp / 20 + attackDamage / 3 + (weaponBuff ? 2 : 0)) * (0.35 + 0.65 * hpRatio);
}

export function behaviorFeatures(p) {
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

// 행동 규칙 표: 행동 하나 = 한 줄. 새 행동은 여기에 줄을 추가하고
// 실행 쪽(각 시스템)에서 그 행동을 해석하면 된다. (docs/npc-behavior.md)
export const BEHAVIOR_RULES = [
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

function ruleApplies(rule, p, f) {
  if (rule.contexts !== "*" && !rule.contexts.includes(p.context)) return false;
  for (const g of rule.gates || []) {
    const v = f[g.feature];
    if (g.min !== undefined && v < g.min) return false;
    if (g.max !== undefined && v > g.max) return false;
  }
  return true;
}

export function scoreBehavior(rule, f, personality) {
  let score = rule.base;
  const reasons = [{ key: "base", contribution: rule.base }];
  for (const [key, w] of Object.entries(rule.weights || {})) {
    const c = (w || 0) * f[key];
    if (c !== 0) { score += c; reasons.push({ key, contribution: c }); }
  }
  for (const [key, w] of Object.entries(rule.traitWeights || {})) {
    const c = (w || 0) * personality[key];
    if (c !== 0) { score += c; reasons.push({ key: `trait:${key}`, contribution: c }); }
  }
  reasons.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  return { action: rule.action, score, reasons: reasons.slice(0, 4) };
}

export function decideBehavior(perception, personality, opts = {}) {
  const features = behaviorFeatures(perception);
  const rules = opts.rules || BEHAVIOR_RULES;
  const scores = [];
  for (const rule of rules) {
    if (!ruleApplies(rule, perception, features)) continue;
    const s = scoreBehavior(rule, features, personality);
    if (opts.currentAction === rule.action) s.score += opts.inertia ?? 0.35;
    if (opts.jitterSeed)
      s.score += (hash01(opts.jitterSeed, rule.action.length * 31 + rule.action.charCodeAt(0)) - 0.5) * 0.16;
    scores.push(s);
  }
  scores.sort((a, b) => b.score - a.score);
  if (!scores.length) scores.push({ action: "ignore", score: 0, reasons: [] });
  return { action: scores[0].action, scores, features };
}

export function decideGroupBehavior(members, perception, opts = {}) {
  const alive = members.filter((m) => !m.down);
  const leaderIndex = opts.leaderIndex ?? 0;
  const personality = {};
  for (const trait of PERSONALITY_TRAITS) {
    let sum = 0, weight = 0;
    members.forEach((m, i) => {
      const w = i === leaderIndex ? 2 : 1;
      sum += m.personality[trait] * w; weight += w;
    });
    personality[trait] = weight ? sum / weight : 0.5;
  }
  if (members[leaderIndex] && alive.length === 0)
    return { action: "ignore", scores: [], features: behaviorFeatures(perception) };
  const selfPower = alive.reduce((s, m) => s + m.power, 0);
  const hpRatio = perception.hpRatio ?? (members.length ? alive.length / members.length : 1);
  return decideBehavior({
    ...perception,
    faction: perception.faction ??
      members[leaderIndex]?.faction ??
      members.find((m) => m.faction)?.faction,
    selfPower: perception.selfPower ?? selfPower,
    allyCount: perception.allyCount ?? Math.max(0, alive.length - 1),
    allyDownCount: perception.allyDownCount ?? (members.length - alive.length),
    allyTotalCount: perception.allyTotalCount ?? members.length,
    hpRatio,
  }, personality, opts);
}

// ---------- 게임 어댑터: 월드 상태 → 상황 인식 ----------

const MARTIAL_ROLES = new Set(["martial", "sapa", "bandit", "hero", "revenge"]);
const DUTY_BY_JOB = {
  patrol: 0.9, officer: 0.9, ally_master: 0.85, escort: 0.95,
  bandit_chief: 0.6, master: 0.3,
};
const DUTY_BY_ROLE = { hero: 0.75, martial: 0.7, sapa: 0.4, bandit: 0.3, revenge: 0.6 };

/**
 * NPC 진영 성향 판정: 역할·직업이 먼저, 그다음 현재 거점 진영.
 * 도시 순찰·무림맹은 정파, 홍등가 정보상·도박장은 사파, 마교 본산은 마교.
 */
export function npcFaction(npc) {
  if (npc.faction) return npc.faction;
  if (npc.role === "sapa" || npc.role === "bandit" ||
      ["informant", "gambling_host", "gisaeng", "wanted", "sapa", "chief",
       "bandit", "bandit_chief"].includes(npc.job)) return "sapa";
  if (npc.role === "hero" ||
      ["patrol", "officer", "ally_master", "escort", "bureau_chief",
       "shrine_keeper"].includes(npc.job)) return "jeongpa";
  const loc = WORLD_LOCATIONS.find((l) => l.id === S.locationId);
  if (loc && ["jeongpa", "sapa", "magyo", "blood"].includes(loc.faction) &&
      (npc.role === "martial" || npc.role === "commoner" || npc.role === "beggar"))
    return loc.faction;
  return "neutral";
}

/** NPC 성격은 처음 필요할 때 결정적으로 정해 붙인다 (id+역할 해시라 재현 가능). */
export function ensurePersonality(npc) {
  if (npc.personality) return npc.personality;
  const key = npc.isElder ? "elder"
    : PERSONALITY_ARCHETYPES[npc.job] ? npc.job : npc.role;
  npc.personality = personalityFor(npc.id || npc.name, key, {}, npcFaction(npc));
  return npc.personality;
}

export function npcPower(npc) {
  return powerOf({
    maxHp: npc.maxHp || 55, hp: npc.hp,
    // 성장 보너스는 martial.js가 npc.martialGrowth에 둔다 (순환 import 방지)
    damage: (npc.dmg || (MARTIAL_ROLES.has(npc.role) ? 6 : 2)) +
      (npc.martialGrowth?.damageBonus || 0),
    martial: MARTIAL_ROLES.has(npc.role),
  });
}

export function currentPlayerPower() {
  const p = S.player;
  return playerPowerOf({
    maxHp: p.maxHp, hp: p.hp,
    attackDamage: (p.injuryT > 0 ? 15 : 30) + (p.attackBonus || 0), // 무공 영구 보너스 포함
    weaponBuff: S.gameMin < (p.weaponBuffUntil || 0),
  });
}

const sameSide = (a, b) =>
  (a.roadEventId && a.roadEventId === b.roadEventId) ||
  (MARTIAL_ROLES.has(a.role) && MARTIAL_ROLES.has(b.role) &&
    (a.role === b.role || a.role === "hero" || b.role === "hero"));

/**
 * NPC 한 명의 상황 인식을 월드에서 만든다. overrides가 자동 계산보다 우선한다.
 * 동료는 32m 안 같은 편, 원한/은혜는 은원 장부, 평판/신용은 플레이어 상태.
 */
export function perceptionFor(npc, context, overrides = {}) {
  const p = S.player;
  let allyPower = 0, allyCount = 0, allyDownCount = 0;
  for (const n of S.npcs) {
    if (n === npc || !n.active || n.dead || !sameSide(npc, n)) continue;
    if (n.pos.distanceTo(npc.pos) > 32) continue;
    if (n.downed) allyDownCount++;
    else { allyPower += npcPower(n); allyCount++; }
  }
  const ledger = (kind) => S.ledger
    .filter((e) => e.subject === npc.id && e.target === "player" && e.kind === kind && !e.settled)
    .reduce((s, e) => s + e.amount, 0);
  return {
    context,
    selfPower: npcPower(npc),
    allyPower, allyCount, allyDownCount,
    allyTotalCount: allyCount + allyDownCount,
    threatPower: currentPlayerPower(),
    hpRatio: clamp01(npc.hp / Math.max(1, npc.maxHp || 55)),
    distance: npc.pos.distanceTo(p.pos),
    duty: DUTY_BY_JOB[npc.job] ?? DUTY_BY_ROLE[npc.role] ?? 0.05,
    grudge: ledger("grudge"), gratitude: ledger("gratitude"),
    playerStanding: p.standing, playerCredit: p.credit,
    escapeChance: npc.role === "bandit" ? 0.9 : npc.role === "commoner" ? 0.7 : 0.6,
    noncombatant: npc.role === "commoner" || npc.role === "beggar",
    disguised: p.disguised,
    faction: npcFaction(npc),
    ...overrides,
  };
}

/** NPC 행동 결정 + npc.behavior에 기록 (디버그/대사/관성용). */
export function decideForNpc(npc, context, overrides = {}, opts = {}) {
  const decision = decideBehavior(
    perceptionFor(npc, context, overrides), ensurePersonality(npc),
    { currentAction: npc.behavior?.action ?? null, ...opts });
  npc.behavior = { action: decision.action, context, tick: S.tick,
    scores: decision.scores.slice(0, 3) };
  return decision;
}

/**
 * 결정의 기본 실행. 시스템별 특수 실행(산채 도망, 장로 소환 등)은 호출자가
 * action을 보고 따로 처리하고, 여기서는 공통 상태만 바꾼다.
 */
export function applyNpcDecision(npc, decision, opts = {}) {
  const action = decision.action;
  if (action === "attack") {
    npc.hostileT = Math.max(npc.hostileT || 0, opts.hostileSeconds ?? 12);
    npc.fleeT = 0; npc.surrendered = false;
  } else if (action === "flee" || action === "prepare_revenge") {
    npc.fleeT = Math.max(npc.fleeT || 0, opts.fleeSeconds ?? 5);
    npc.hostileT = 0;
  } else if (action === "surrender") {
    npc.surrendered = true; npc.hostileT = 0; npc.fleeT = 0;
  } else if (action === "warn" || action === "watch" || action === "call_help") {
    npc.guardDuty = true;
    if (action !== "call_help") npc.hostileT = 0;
  } else if (action === "negotiate" || action === "ignore") {
    npc.hostileT = 0; npc.fleeT = 0;
  }
  return action;
}

/**
 * 복수자 도래 판단. 원한이 깊어도 상대가 압도적으로 강하면 지금 덤비지 않고
 * 더 준비해 온다(prepare_revenge). 호출자가 연기·강화를 적용한다.
 */
export function revengeDueDecision() {
  const grudge = S.ledger
    .filter((e) => e.kind === "grudge" && e.target === "player" && !e.settled)
    .reduce((s, e) => Math.max(s, e.amount), 40);
  const prepared = (S.revenge && S.revenge.prepared) || 0;
  return decideBehavior({
    context: "revenge_due",
    selfPower: 12.5 + prepared * 4,
    allyPower: prepared >= 2 ? 9 : 0, allyCount: prepared >= 2 ? 1 : 0,
    threatPower: currentPlayerPower(), grudge,
    distance: 12, escapeChance: 0.75,
    playerStanding: S.player.standing, playerCredit: S.player.credit,
    negotiationValue: Math.min(1, S.player.gold / 100),
  }, personalityFor("brother", "revenge"));
}
