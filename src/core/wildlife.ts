// 야외 산짐승 사냥 (docs/wildlife-hunting.md, spec-review 우선순위 26번)
// 거점 밖 야외에서 지형별 짐승이 돌아다니고, 행동(도망/반격/무리)과
// 전리품(고기·가죽 등)이 경제·식사와 연결된다. 위험 지역일수록 강한
// 짐승이 나온다. 여기서는 종 정의·위험도·스폰 계획·행동 판정·전리품·
// 사냥 기록 정리의 순수 규칙만 둔다. 게임 미러: src/game/wildlife.js
// (하네스 패리티 검사). 메시·이동 적용은 게임 레이어 몫이다.

export type TerrainKind = "plain" | "mountain" | "water" | "jungle" |
  "snow" | "desert";
export type AnimalBehavior = "flee" | "counter" | "pack";

export interface SpeciesDef {
  id: string;
  name: string;
  icon: string;
  behavior: AnimalBehavior;
  /** 지형별 등장 가중치. 없는 지형에는 나오지 않는다. */
  terrains: Partial<Record<TerrainKind, number>>;
  hp: number;
  dmg: number;          // 반격/무리 짐승의 한 대 피해 (도망 짐승은 0)
  speed: number;        // m/s (도망·추격 속도)
  detect: number;       // 플레이어를 알아채는 거리 (m)
  aggro: number;        // 반격 짐승이 먼저 덤비는 거리 (m, 그 외 0)
  size: number;         // 메시 배율 (토끼 0.45 ~ 곰 1.5)
  color: number;
  meat: [number, number]; // 생고기 개수 범위
  hideChance: number;     // 짐승 가죽 확률
  special?: { itemId: string; chance: number }; // 뿔·이빨·귀한 가죽
  herd?: [number, number]; // 무리/떼 크기 범위 (기본 1)
  /** 물가 추격(맹수만): 물속으로 들어가는 최대 거리(m, 물가 기준). */
  wadeReach?: number;
  /** 물가 추격(맹수만): 감당하는 추정 수심 상한(m). */
  wadeDepth?: number;
  /** 물가 추격(맹수만): 얕은 물 이동 속도 배율(육지 속도 대비). */
  wadeSpeed?: number;
}

export const SPECIES: SpeciesDef[] = [
  { id: "rabbit", name: "토끼", icon: "🐇", behavior: "flee",
    terrains: { plain: 5, water: 3, mountain: 1 },
    hp: 18, dmg: 0, speed: 5.4, detect: 9, aggro: 0, size: 0.45,
    color: 0xb8a88e, meat: [1, 1], hideChance: 0.3 },
  { id: "deer", name: "사슴", icon: "🦌", behavior: "flee",
    terrains: { plain: 4, water: 4, mountain: 2 },
    hp: 55, dmg: 0, speed: 6.2, detect: 15, aggro: 0, size: 1.0,
    color: 0x9a6b42, meat: [2, 3], hideChance: 0.8,
    special: { itemId: "deer_antler", chance: 0.35 }, herd: [1, 3] },
  { id: "goat", name: "산양", icon: "🐐", behavior: "flee",
    terrains: { mountain: 5 },
    hp: 45, dmg: 0, speed: 5.8, detect: 13, aggro: 0, size: 0.8,
    color: 0xcbbfa8, meat: [2, 2], hideChance: 0.7, herd: [1, 3] },
  { id: "monkey", name: "원숭이", icon: "🐒", behavior: "flee",
    terrains: { jungle: 5 },
    hp: 35, dmg: 0, speed: 6.4, detect: 14, aggro: 0, size: 0.6,
    color: 0x7a5a3c, meat: [1, 1], hideChance: 0.3, herd: [2, 4] },
  { id: "fox", name: "사막여우", icon: "🦊", behavior: "flee",
    terrains: { desert: 5 },
    hp: 25, dmg: 0, speed: 6.2, detect: 13, aggro: 0, size: 0.55,
    color: 0xd8a860, meat: [1, 1], hideChance: 0.65 },
  { id: "reindeer", name: "순록", icon: "🦌", behavior: "flee",
    terrains: { snow: 5 },
    hp: 70, dmg: 0, speed: 6.0, detect: 15, aggro: 0, size: 1.1,
    color: 0x8a7a68, meat: [3, 3], hideChance: 0.9,
    special: { itemId: "deer_antler", chance: 0.5 }, herd: [1, 3] },
  { id: "boar", name: "멧돼지", icon: "🐗", behavior: "counter",
    terrains: { plain: 2, mountain: 3, water: 2, jungle: 3 },
    hp: 95, dmg: 9, speed: 5.2, detect: 11, aggro: 7, size: 0.9,
    color: 0x5c4632,
    wadeReach: 3.6, wadeDepth: 0.9, wadeSpeed: 0.5, meat: [3, 3], hideChance: 0.8 },
  { id: "wolf", name: "늑대", icon: "🐺", behavior: "pack",
    terrains: { mountain: 3, snow: 3, plain: 1 },
    hp: 65, dmg: 8, speed: 6.6, detect: 17, aggro: 0, size: 0.85,
    color: 0x6a6e78,
    wadeReach: 3.2, wadeDepth: 0.85, wadeSpeed: 0.55, meat: [2, 2], hideChance: 0.7,
    special: { itemId: "wolf_fang", chance: 0.4 }, herd: [2, 5] },
  { id: "jackal", name: "승냥이", icon: "🐺", behavior: "pack",
    terrains: { desert: 3 },
    hp: 45, dmg: 6, speed: 6.4, detect: 16, aggro: 0, size: 0.7,
    color: 0xb08c52,
    wadeReach: 2.6, wadeDepth: 0.75, wadeSpeed: 0.5, meat: [1, 2], hideChance: 0.5,
    special: { itemId: "wolf_fang", chance: 0.25 }, herd: [2, 5] },
  { id: "bear", name: "곰", icon: "🐻", behavior: "counter",
    terrains: { mountain: 2, jungle: 1 },
    hp: 230, dmg: 16, speed: 5.4, detect: 13, aggro: 13, size: 1.5,
    color: 0x4c3826,
    wadeReach: 5.2, wadeDepth: 1.2, wadeSpeed: 0.62, meat: [4, 5], hideChance: 0,
    special: { itemId: "bear_pelt", chance: 0.9 } },
  { id: "tiger", name: "호랑이", icon: "🐯", behavior: "counter",
    terrains: { jungle: 2, mountain: 1 },
    hp: 195, dmg: 18, speed: 7.2, detect: 19, aggro: 16, size: 1.25,
    color: 0xd88a34,
    wadeReach: 4.6, wadeDepth: 1.05, wadeSpeed: 0.6, meat: [3, 3], hideChance: 0,
    special: { itemId: "tiger_pelt", chance: 0.9 } },
  { id: "snow_bear", name: "백곰", icon: "🐻‍❄️", behavior: "counter",
    terrains: { snow: 2 },
    hp: 270, dmg: 19, speed: 5.6, detect: 15, aggro: 15, size: 1.6,
    color: 0xe4e8ea,
    wadeReach: 5.6, wadeDepth: 1.3, wadeSpeed: 0.65, meat: [5, 5], hideChance: 0,
    special: { itemId: "bear_pelt", chance: 0.95 } },
];
export const speciesById = (id: string) =>
  SPECIES.find((s) => s.id === id) ?? null;

/** 전리품 아이템 id (data/items.json에 정의가 있어야 한다). */
export const HUNTING_ITEM_IDS = ["raw_meat", "animal_hide", "deer_antler",
  "wolf_fang", "bear_pelt", "tiger_pelt"];

// ---------- 위험도 ----------
// 지형 기본 위험 + 거점에서 멀수록 + 고지대일수록 오른다 (0~3).
// 거점 코앞(distToHub 작음)은 치안이 닿아 위험이 눌린다.
const TERRAIN_DANGER: Record<TerrainKind, number> = {
  plain: 0, water: 0, desert: 1, mountain: 1, jungle: 2, snow: 2,
};
export function dangerTier(terrain: TerrainKind, distToHub: number,
    elevation = 0): number {
  let tier = TERRAIN_DANGER[terrain] ?? 0;
  if (distToHub > 420) tier += 1;
  if (distToHub > 850) tier += 1;
  if (elevation > 2600) tier += 1;
  if (distToHub < 170) tier = Math.min(tier, 0); // 거점 코앞은 안전하다
  else if (distToHub < 300) tier = Math.min(tier, 1);
  return Math.max(0, Math.min(3, tier));
}
export const DANGER_NAME = ["한적한 들", "짐승이 다니는 길", "위험한 산야",
  "맹수의 땅"];
/** 위험도별 동시 개체 목표 수 (무리 포함). */
export const wildlifeTarget = (tier: number) => 6 + Math.max(0, Math.min(3, tier)) * 2;
/** 위험도별 체력·피해 배율. */
export const dangerHpFactor = (tier: number) => 1 + tier * 0.22;
export const dangerDmgFactor = (tier: number) => 1 + tier * 0.18;

// ---------- 스폰 계획 ----------
// rand는 0~1 난수 함수 (결정성 테스트용으로 주입한다).
export interface SpawnPlan {
  speciesId: string;
  count: number;   // 무리 크기
  tier: number;
  hp: number;      // 개체 체력 (위험도 반영)
  dmg: number;
}
/** 지형·위험도에서 종 하나와 무리 크기를 고른다. 나올 종이 없으면 null. */
export function planSpawn(terrain: TerrainKind, tier: number,
    rand: () => number): SpawnPlan | null {
  const t = Math.max(0, Math.min(3, tier));
  const pool: { def: SpeciesDef; w: number }[] = [];
  for (const def of SPECIES) {
    const base = def.terrains[terrain];
    if (!base) continue;
    // 위험할수록 맹수(반격/무리) 비중이 오르고, 안전한 들에서는 사냥감이 많다
    const w = def.behavior === "flee"
      ? base * (1.2 - 0.18 * t)
      : base * (0.3 + 0.6 * t);
    if (w > 0) pool.push({ def, w });
  }
  if (!pool.length) return null;
  const total = pool.reduce((a, p) => a + p.w, 0);
  let roll = rand() * total;
  let def = pool[pool.length - 1].def;
  for (const p of pool) { roll -= p.w; if (roll <= 0) { def = p.def; break; } }
  const [lo, hi] = def.herd ?? [1, 1];
  let count = lo + Math.floor(rand() * (hi - lo + 1));
  if (def.behavior === "pack") count = Math.min(6, count + t); // 위험하면 무리가 크다
  if (def.id === "boar" && t >= 2 && rand() < 0.4) count = 2;
  return {
    speciesId: def.id, count, tier: t,
    hp: Math.round(def.hp * dangerHpFactor(t)),
    dmg: Math.round(def.dmg * dangerDmgFactor(t)),
  };
}

// ---------- 행동 판정 ----------
export type AnimalMode = "wander" | "flee" | "chase";
export interface AnimalSense {
  behavior: AnimalBehavior;
  speciesId: string;
  hpFrac: number;     // 0~1
  dist: number;       // 플레이어까지 거리 (m)
  detect: number;
  aggro: number;
  provoked: boolean;  // 맞았거나 무리가 당했다
  packAlive: number;  // 같은 무리 생존 수 (자기 포함)
}
/**
 * 짐승 행동: 도망 짐승은 알아채면 달아나고, 반격 짐승은 가까이 오면
 * 덤비며(멧돼지는 빈사면 달아나고 곰·호랑이는 끝까지), 무리 짐승은
 * 셋 이상이면 덤비고 혼자 남거나 빈사면 달아난다.
 */
export function animalDecision(s: AnimalSense): AnimalMode {
  const hurt = s.hpFrac < 0.25;
  if (s.behavior === "flee")
    return (s.provoked || s.dist < s.detect) ? "flee" : "wander";
  if (s.behavior === "counter") {
    if (s.speciesId === "boar" && s.hpFrac < 0.18) return "flee";
    return (s.provoked || s.dist < s.aggro) ? "chase" : "wander";
  }
  // pack
  if (hurt) return "flee";
  if (s.provoked) return s.packAlive >= 2 ? "chase" : "flee";
  if (s.packAlive >= 3 && s.dist < s.detect) return "chase";
  if (s.packAlive <= 1 && s.dist < s.detect) return "flee";
  return "wander";
}

// ---------- 물가 추격 (2027-01-01 사용자 설계) ----------
// 플레이어가 물로 도망치면 맹수가 물가에서 가만히 서 있지 않는다.
// 얕은 물까지는 느려지며 따라 들어와 물어뜯고, 감당 못 할 깊이·거리면
// 물 밖으로 나가 물가에서 기다리다 플레이어가 뭍 근처로 오면 다시 들어온다.
// 강바닥은 물가부터 일정 깊이로 파여 있어(선언 수심도 일정) 실제 지형
// 깊이만으로는 "조금 들어갔다가 멈추는" 구간이 생기지 않으므로, 추정 수심은
// 지형 깊이에 물가에서 멀어질수록 깊어지는 기울기를 더해 구한다.
export const WADE_DEPTH_GRADIENT = 0.16; // 물가에서 1m 멀어질 때 추정 수심 증가(m)
export interface WadeProfile { reach: number; depth: number; speed: number }
/** 종의 물가 추격 수치. 도망 짐승은 물에 들어가지 않는다(reach 0). */
export function animalWadeProfile(def: SpeciesDef | null | undefined): WadeProfile {
  if (!def || def.behavior === "flee")
    return { reach: 0, depth: 0, speed: 0.45 };
  return {
    reach: def.wadeReach ?? 0,
    depth: def.wadeDepth ?? 0,
    speed: def.wadeSpeed ?? 0.5,
  };
}
export interface WaterDepthInput {
  declaredDepth?: number | null; // 물 구역 선언 수심 (강 1.4, 호수 최대 수심)
  terrainDepth?: number | null;  // 수면 - 지형 높이
  shoreDist?: number | null;     // 물가에서 물 안쪽으로 들어간 거리(m)
}
/** 추정 수심(m). 선언 수심을 넘지 않고, 물가에서 멀수록 깊어진다. */
export function estimateWaterDepth(w: WaterDepthInput): number {
  const terrain = Math.max(0, Number(w.terrainDepth) || 0);
  const shore = Math.max(0, Number(w.shoreDist) || 0);
  const est = terrain + shore * WADE_DEPTH_GRADIENT;
  const declared = Number(w.declaredDepth);
  return Number.isFinite(declared) && declared > 0
    ? Math.min(declared, est) : est;
}
/** 이 지점(물가 거리·추정 수심)까지 맹수가 들어갈 수 있는가. */
export function canWadeTo(def: SpeciesDef | null | undefined,
    shoreDist: number, depth: number): boolean {
  const p = animalWadeProfile(def);
  return p.reach > 0 && shoreDist <= p.reach && depth <= p.depth;
}
/** 물속 이동 속도 배율: 종별 기본 배율에서 깊어질수록 더 느려진다. */
export function wadeSpeedFactor(def: SpeciesDef | null | undefined,
    depth: number): number {
  const p = animalWadeProfile(def);
  const ratio = p.depth > 0
    ? Math.max(0, Math.min(1, (Number(depth) || 0) / p.depth)) : 1;
  return Math.max(0.3, p.speed * (1 - 0.35 * ratio));
}
/**
 * 물가 기준 실제로 들어갈 수 있는 거리(m). 지형 깊이가 이미 깊으면
 * wadeReach보다 짧아진다 (강: 지형 깊이 0.55m에서 시작).
 */
export function wadeLimitShoreDist(def: SpeciesDef | null | undefined,
    baseTerrainDepth: number): number {
  const p = animalWadeProfile(def);
  if (p.reach <= 0) return 0;
  const byDepth = (p.depth - Math.max(0, Number(baseTerrainDepth) || 0)) /
    WADE_DEPTH_GRADIENT;
  return Math.max(0, Math.min(p.reach, byDepth));
}
export interface ReenterInput {
  playerInWater: boolean;
  playerShoreDist: number;     // 플레이어가 물가에서 들어간 거리(m)
  playerTerrainDepth: number;  // 플레이어 지점 지형 깊이(m)
  dist: number;                // 맹수-플레이어 거리(m)
  attackRange: number;
}
/**
 * 물가에서 기다리던 맹수가 다시 물에 들어가는 조건 (히스테리시스).
 * 물러나는 조건(들어갈 수 있는 한계 + 공격 거리보다 멀어짐)보다
 * 플레이어가 확실히 뭍에 가까워져야 다시 들어가므로, 경계에서
 * 들어갔다 나왔다를 반복하지 않는다. 반대편 뭍에 붙은 플레이어는
 * 물가 거리만으로는 가깝게 보여도 실제 거리가 멀면 다시 들어가지 않는다.
 */
export function shouldReenterWater(def: SpeciesDef | null | undefined,
    s: ReenterInput): boolean {
  // 뭍으로 나와도 반대편 뭍이면 곧장 다시 들어가지 않는다.
  // 같은 뭍이라 뭍길로 닿는 경우는 게임 레이어가 reenter를 따로 켠다.
  const base = s.playerInWater
    ? Math.min(Math.max(0, s.playerTerrainDepth || 0), 0.55) : 0.55;
  const limit = wadeLimitShoreDist(def, base);
  const threshold = limit + s.attackRange * 0.75;
  return s.playerShoreDist <= threshold && s.dist <= threshold;
}
export type AnimalWaterAction =
  "land" | "chase" | "wade" | "hold" | "retreat" | "wait" | "exit";
export interface AnimalWaterSense {
  behavior: AnimalBehavior;
  mode: AnimalMode;
  shoreWait: boolean;       // 물가 대기 래치 (깊은 물이라 물러난 상태)
  animalInWater: boolean;
  candidateInWater: boolean;
  candidateAllowed: boolean; // 원하는 방향 한 걸음이 허용되는가 (옆걸음 포함)
  playerInWater: boolean;
  reenter: boolean;          // shouldReenterWater 결과
  dist: number;
  attackRange: number;
}
export interface AnimalWaterPlan {
  action: AnimalWaterAction;
  shoreWait: boolean; // 다음 틱 래치
}
/**
 * 물가 추격 상태 전이. 기하(물가 방향·옆걸음 후보)는 게임 레이어가
 * 계산하고, 여기서는 행동과 대기 래치만 정한다.
 * - 추격이 아니면 물속에서는 빠져나오기만 한다 (갇힘·익사 없음).
 * - 대기 래치가 걸리면 물속에서는 물 밖으로, 뭍에서는 물가에서 기다린다.
 * - 한계에서 막혔어도 공격 거리 안이면 그 자리에서 덤빈다 (일방 공격 방지).
 */
export function planAnimalWaterMove(s: AnimalWaterSense): AnimalWaterPlan {
  if (s.mode !== "chase" || s.behavior === "flee")
    return { action: s.animalInWater ? "exit" : "land", shoreWait: false };
  if (s.shoreWait) {
    if (s.reenter)
      return { action: s.animalInWater || s.candidateInWater ? "wade" : "chase",
        shoreWait: false };
    return { action: s.animalInWater ? "retreat" : "wait", shoreWait: true };
  }
  if (s.candidateAllowed)
    return { action: s.animalInWater || s.candidateInWater ? "wade" : "chase",
      shoreWait: false };
  if (s.dist <= s.attackRange + 0.35)
    return { action: "hold", shoreWait: false };
  return { action: s.animalInWater ? "retreat" : "wait", shoreWait: true };
}

// ---------- 전리품 ----------
export interface LootEntry { itemId: string; count: number }
/** 사체에서 얻는 것. rands는 0~1 값 배열 (고기 수·가죽·특수 순). */
export function animalLoot(speciesId: string, rands: number[]): LootEntry[] {
  const def = speciesById(speciesId);
  if (!def) return [];
  const r = (i: number) => {
    const v = rands[i];
    return typeof v === "number" && Number.isFinite(v)
      ? Math.min(0.999, Math.max(0, v)) : 0.5;
  };
  const out: LootEntry[] = [];
  const meat = def.meat[0] +
    Math.floor(r(0) * (def.meat[1] - def.meat[0] + 1));
  if (meat > 0) out.push({ itemId: "raw_meat", count: meat });
  if (def.hideChance > 0 && r(1) < def.hideChance)
    out.push({ itemId: "animal_hide", count: 1 });
  if (def.special && r(2) < def.special.chance)
    out.push({ itemId: def.special.itemId, count: 1 });
  return out;
}

// ---------- 사냥 기록 (세이브) ----------
// 개체 자체는 저장하지 않는다 (야외에 다시 들어가면 새로 돌아다닌다).
// 대신 종별 사냥 수와, 사냥한 일대의 고갈(하루 동안 그 셀에 짐승이
// 안 나옴 — 한 자리 무한 파밍 방지)을 저장한다.
export interface HuntingState {
  kills: Record<string, number>;
  harvested: number;
  depleted: Record<string, number>; // "cx,cz" 셀 -> 다시 나올 gameMin
}
export const emptyHunting = (): HuntingState =>
  ({ kills: {}, harvested: 0, depleted: {} });
export const DEPLETED_CELL = 72; // m
export const DEPLETE_MIN = 1440; // 하루
export const depletedKey = (worldX: number, worldZ: number) =>
  `${Math.floor(worldX / DEPLETED_CELL)},${Math.floor(worldZ / DEPLETED_CELL)}`;
export function sanitizeHunting(raw: unknown, gameMin: number): HuntingState {
  const out = emptyHunting();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const d = raw as Record<string, unknown>;
  if (typeof d.kills === "object" && d.kills !== null && !Array.isArray(d.kills))
    for (const [id, n] of Object.entries(d.kills as Record<string, unknown>))
      if (speciesById(id) && typeof n === "number" && Number.isFinite(n) && n > 0)
        out.kills[id] = Math.floor(n);
  if (typeof d.harvested === "number" && Number.isFinite(d.harvested) &&
      d.harvested > 0)
    out.harvested = Math.floor(d.harvested);
  if (typeof d.depleted === "object" && d.depleted !== null &&
      !Array.isArray(d.depleted)) {
    const entries = Object.entries(d.depleted as Record<string, unknown>)
      .filter(([k, v]) => /^-?\d+,-?\d+$/.test(k) &&
        typeof v === "number" && Number.isFinite(v) && v > gameMin)
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .slice(0, 60);
    for (const [k, v] of entries) out.depleted[k] = v as number;
  }
  return out;
}
/** 이 월드 좌표 일대가 사냥으로 고갈됐는가. */
export const isDepleted = (h: HuntingState, worldX: number, worldZ: number,
    gameMin: number) =>
  (h.depleted[depletedKey(worldX, worldZ)] ?? 0) > gameMin;

// ---------- 날씨 시야 연동 (안개·폭우·폭설·황사) ----------
// 날씨 영향값 visibility(1 맑음 → 0.34 짙은 안개)에 비례해 이름표가 보이는 거리와
// 맹수의 기척(으르렁거림)이 들리는 거리를 줄인다. 맑으면 36m/60m, 짙은 안개(0.34)면
// 이름표 12.2m·기척 20.4m — 시야 축소와 소리 경고를 함께 써서 "안 보이는데 즉사"를 막는다.
export const WILDLIFE_LABEL_BASE = 36;          // 맑은 날 이름표 표시 거리(m)
export const WILDLIFE_GROWL_BASE = 60;          // 맑은 날 기준 기척 반경(m)
export const WILDLIFE_GROWL_VISIBILITY_MAX = 0.8; // 이보다 시야가 나쁠 때만 기척 경고
const clampVis = (visibility: unknown): number =>
  Math.max(0.2, Math.min(1, Number.isFinite(Number(visibility)) ? Number(visibility) : 1));
/** 야생동물 이름표(표식) 표시 거리(m) — visibility 비례, 최소 7m. */
export function wildlifeLabelRange(visibility: number, base = WILDLIFE_LABEL_BASE): number {
  return Math.round(Math.max(7, base * clampVis(visibility)) * 100) / 100;
}
/** 맹수 기척(으르렁거림) 경고 반경(m) — visibility 비례, 최소 14m. */
export function wildlifeGrowlRange(visibility: number, base = WILDLIFE_GROWL_BASE): number {
  return Math.round(Math.max(14, base * clampVis(visibility)) * 100) / 100;
}
/** 시야가 나빠 기척 경고가 필요한 날씨인가. */
export function wildlifeWeatherHides(visibility: number): boolean {
  return clampVis(visibility) < WILDLIFE_GROWL_VISIBILITY_MAX ||
    Number(visibility) < WILDLIFE_GROWL_VISIBILITY_MAX;
}
/**
 * 짙은 안개 으르렁 토스트 조건 (2026-12-31 사용자 승인 #5201).
 * 예전에는 20~26m 기척 반경 안에 들면 너무 일찍 떠서 "앞으로 가던 길 그냥 안 가면 되지" 싶었다.
 * 이제는 멀리서 미리 알리지 않고, 실제로 위협이 닿은 순간에만 알린다:
 *   - 시야가 나쁜 날씨(visibility < 0.8)이고, 맹수(behavior !== "flee")이며,
 *   - 이미 쫓아오기 시작했거나(decision === "chase") OR 안개 속에서 이름표가 보이는 거리
 *     (dist <= labelRange) 안에 들었을 때 — 둘 중 하나 이상이면 참.
 * 맑은 날(visibility >= 0.8)에는 안개 기척 토스트를 띄우지 않는다.
 */
export interface WildlifeGrowlContext {
  visibility: number;
  behavior: string;
  decision: string;
  dist: number;
  labelRange: number;
}
export function shouldEmitWildlifeGrowl(s: WildlifeGrowlContext): boolean {
  if (!s) return false;
  if (!wildlifeWeatherHides(s.visibility)) return false;
  if (s.behavior === "flee") return false; // 도망 짐승(토끼·사슴 등)은 으르렁대지 않는다
  const d = Number(s.dist), lr = Number(s.labelRange);
  const chase = s.decision === "chase";
  const labelVisible = Number.isFinite(d) && Number.isFinite(lr) && d <= lr;
  return chase || labelVisible;
}
/** 짐승 기척 토스트 문구 (날씨 종류별). */
export function wildlifeGrowlLine(kind: string): string {
  switch (kind) {
    case "fog": return "🌫 안개 속에서 짐승의 으르렁거림이 들린다…";
    case "rain": return "🌧 빗소리 사이로 짐승의 으르렁거림이 들린다…";
    case "storm": return "⛈ 폭우 소리 사이로 짐승의 으르렁거림이 들린다…";
    case "snow": return "🌨 눈보라 속에서 짐승의 으르렁거림이 들린다…";
    case "dust": return "🌪 황사 속에서 짐승의 으르렁거림이 들린다…";
    default: return "짐승의 으르렁거림이 들린다…";
  }
}
