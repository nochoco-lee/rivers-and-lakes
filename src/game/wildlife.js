// wildlife.js — 야외 산짐승 사냥 (spec-review 우선순위 26번)
// 규칙(종·위험도·스폰 계획·행동 판정·전리품·사냥 기록)은 코어
// src/core/wildlife.ts 미러다. 설계는 docs/wildlife-hunting.md.
// 거점 밖 야외에서만 지형별 짐승이 돌아다니고, 공격으로 사냥해
// 사체에서 고기·가죽을 얻어 식사·상점 경제와 연결된다.
// 종별 절차 glTF(animal_*.gltf)를 불러오고, 로드 전·실패 시에는
// scene의 box/cyl/label 헬퍼로 만든 단순 도형 폴백을 쓴다.
import { M, S } from "./state.js";
import { nearestHubs, riverAtWorld, terrainAtWorld } from "./data.js";
import { box, cyl, label } from "./scene.js";
import { spawnSurfaceHeight, waterAt } from "./physics.js";
import { grantItem, itemDefById } from "./economy.js";
import { toast } from "./ui.js";
import { playSfx } from "./audio.js";
import { trainByAction } from "./martial.js";
import { activeCityQuests, currentStageOf, questEvent } from "./quests.js";
import { tagOccluder } from "./occluder.js";
import { AssetManager } from "./assets.js";
import { DISPERSE_FLEE_SEC, recoverGraceActive } from "./down-recovery.js";
import { currentWeatherEffects } from "./weather.js";
import { objectJosa, subjectJosa } from "./josa.js";
import {
  BEAST_REFUGE_CALM_SEC, BEAST_REFUGE_TOAST_CD, beastRefugeRepels, beastRepelLine,
  nearestBeastRefuge,
} from "./roadside-inn.js";

// ---------- 코어 미러 ----------
export const SPECIES = [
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
export const speciesById = (id) =>
  SPECIES.find((s) => s.id === id) ?? null;
export const HUNTING_ITEM_IDS = ["raw_meat", "animal_hide", "deer_antler",
  "wolf_fang", "bear_pelt", "tiger_pelt"];

// ---------- 날씨 시야 연동 (코어 src/core/wildlife.ts 미러) ----------
export const WILDLIFE_LABEL_BASE = 36;
export const WILDLIFE_GROWL_BASE = 60;
export const WILDLIFE_GROWL_VISIBILITY_MAX = 0.8;
const clampWildVis = (visibility) =>
  Math.max(0.2, Math.min(1, Number.isFinite(Number(visibility)) ? Number(visibility) : 1));
export function wildlifeLabelRange(visibility, base = WILDLIFE_LABEL_BASE) {
  return Math.round(Math.max(7, base * clampWildVis(visibility)) * 100) / 100;
}
export function wildlifeGrowlRange(visibility, base = WILDLIFE_GROWL_BASE) {
  return Math.round(Math.max(14, base * clampWildVis(visibility)) * 100) / 100;
}
export function wildlifeWeatherHides(visibility) {
  return clampWildVis(visibility) < WILDLIFE_GROWL_VISIBILITY_MAX ||
    Number(visibility) < WILDLIFE_GROWL_VISIBILITY_MAX;
}
// 짙은 안개 으르렁 토스트 조건 (코어 shouldEmitWildlifeGrowl 미러): 쫓아오기 시작 OR 이름표 보임.
export function shouldEmitWildlifeGrowl(s) {
  if (!s) return false;
  if (!wildlifeWeatherHides(s.visibility)) return false;
  if (s.behavior === "flee") return false;
  const d = Number(s.dist), lr = Number(s.labelRange);
  const chase = s.decision === "chase";
  const labelVisible = Number.isFinite(d) && Number.isFinite(lr) && d <= lr;
  return chase || labelVisible;
}
export function wildlifeGrowlLine(kind) {
  switch (kind) {
    case "fog": return "🌫 안개 속에서 짐승의 으르렁거림이 들린다…";
    case "rain": return "🌧 빗소리 사이로 짐승의 으르렁거림이 들린다…";
    case "storm": return "⛈ 폭우 소리 사이로 짐승의 으르렁거림이 들린다…";
    case "snow": return "🌨 눈보라 속에서 짐승의 으르렁거림이 들린다…";
    case "dust": return "🌪 황사 속에서 짐승의 으르렁거림이 들린다…";
    default: return "짐승의 으르렁거림이 들린다…";
  }
}
const TERRAIN_DANGER = {
  plain: 0, water: 0, desert: 1, mountain: 1, jungle: 2, snow: 2,
};
export function dangerTier(terrain, distToHub, elevation = 0) {
  let tier = TERRAIN_DANGER[terrain] ?? 0;
  if (distToHub > 420) tier += 1;
  if (distToHub > 850) tier += 1;
  if (elevation > 2600) tier += 1;
  if (distToHub < 170) tier = Math.min(tier, 0);
  else if (distToHub < 300) tier = Math.min(tier, 1);
  return Math.max(0, Math.min(3, tier));
}
export const DANGER_NAME = ["한적한 들", "짐승이 다니는 길", "위험한 산야",
  "맹수의 땅"];
export const wildlifeTarget = (tier) => 6 + Math.max(0, Math.min(3, tier)) * 2;
export const dangerHpFactor = (tier) => 1 + tier * 0.22;
export const dangerDmgFactor = (tier) => 1 + tier * 0.18;
export function planSpawn(terrain, tier, rand) {
  const t = Math.max(0, Math.min(3, tier));
  const pool = [];
  for (const def of SPECIES) {
    const base = def.terrains[terrain];
    if (!base) continue;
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
  if (def.behavior === "pack") count = Math.min(6, count + t);
  if (def.id === "boar" && t >= 2 && rand() < 0.4) count = 2;
  return {
    speciesId: def.id, count, tier: t,
    hp: Math.round(def.hp * dangerHpFactor(t)),
    dmg: Math.round(def.dmg * dangerDmgFactor(t)),
  };
}
export function animalDecision(s) {
  const hurt = s.hpFrac < 0.25;
  if (s.behavior === "flee")
    return (s.provoked || s.dist < s.detect) ? "flee" : "wander";
  if (s.behavior === "counter") {
    if (s.speciesId === "boar" && s.hpFrac < 0.18) return "flee";
    return (s.provoked || s.dist < s.aggro) ? "chase" : "wander";
  }
  if (hurt) return "flee";
  if (s.provoked) return s.packAlive >= 2 ? "chase" : "flee";
  if (s.packAlive >= 3 && s.dist < s.detect) return "chase";
  if (s.packAlive <= 1 && s.dist < s.detect) return "flee";
  return "wander";
}
// ---------- 물가 추격 (코어 src/core/wildlife.ts 미러) ----------
// 플레이어가 물로 도망치면 맹수는 얕은 물까지 느려지며 따라 들어와
// 물어뜯고, 감당 못 할 깊이·거리면 물 밖으로 나가 물가에서 기다리다
// 플레이어가 뭍 근처로 오면 다시 들어온다. 추정 수심은 지형 깊이에
// 물가에서 멀어질수록 깊어지는 기울기를 더한다 (강바닥·선언 수심이
// 일정해 실제 깊이만으로는 멈출 구간이 생기지 않기 때문).
export const WADE_DEPTH_GRADIENT = 0.16;
export function animalWadeProfile(def) {
  if (!def || def.behavior === "flee")
    return { reach: 0, depth: 0, speed: 0.45 };
  return {
    reach: def.wadeReach ?? 0,
    depth: def.wadeDepth ?? 0,
    speed: def.wadeSpeed ?? 0.5,
  };
}
export function estimateWaterDepth(w) {
  const terrain = Math.max(0, Number(w.terrainDepth) || 0);
  const shore = Math.max(0, Number(w.shoreDist) || 0);
  const est = terrain + shore * WADE_DEPTH_GRADIENT;
  const declared = Number(w.declaredDepth);
  return Number.isFinite(declared) && declared > 0
    ? Math.min(declared, est) : est;
}
export function canWadeTo(def, shoreDist, depth) {
  const p = animalWadeProfile(def);
  return p.reach > 0 && shoreDist <= p.reach && depth <= p.depth;
}
export function wadeSpeedFactor(def, depth) {
  const p = animalWadeProfile(def);
  const ratio = p.depth > 0
    ? Math.max(0, Math.min(1, (Number(depth) || 0) / p.depth)) : 1;
  return Math.max(0.3, p.speed * (1 - 0.35 * ratio));
}
export function wadeLimitShoreDist(def, baseTerrainDepth) {
  const p = animalWadeProfile(def);
  if (p.reach <= 0) return 0;
  const byDepth = (p.depth - Math.max(0, Number(baseTerrainDepth) || 0)) /
    WADE_DEPTH_GRADIENT;
  return Math.max(0, Math.min(p.reach, byDepth));
}
// 물가 대기 해제(히스테리시스): 물러날 때보다 플레이어가 확실히
// 뭍에 가까워져야 다시 들어간다. 반대편 뭍 플레이어는 실제 거리로 거른다.
export function shouldReenterWater(def, s) {
  const base = s.playerInWater
    ? Math.min(Math.max(0, s.playerTerrainDepth || 0), 0.55) : 0.55;
  const limit = wadeLimitShoreDist(def, base);
  const threshold = limit + s.attackRange * 0.75;
  return s.playerShoreDist <= threshold && s.dist <= threshold;
}
// 물가 추격 상태 전이 (기하는 아래 waterInfoAt·이동 적용부가 계산).
// 추격이 아니면 물속에서는 빠져나오기만 한다 (갇힘·익사 없음).
export function planAnimalWaterMove(s) {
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
export function animalLoot(speciesId, rands) {
  const def = speciesById(speciesId);
  if (!def) return [];
  const r = (i) => {
    const v = rands[i];
    return typeof v === "number" && Number.isFinite(v)
      ? Math.min(0.999, Math.max(0, v)) : 0.5;
  };
  const out = [];
  const meat = def.meat[0] +
    Math.floor(r(0) * (def.meat[1] - def.meat[0] + 1));
  if (meat > 0) out.push({ itemId: "raw_meat", count: meat });
  if (def.hideChance > 0 && r(1) < def.hideChance)
    out.push({ itemId: "animal_hide", count: 1 });
  if (def.special && r(2) < def.special.chance)
    out.push({ itemId: def.special.itemId, count: 1 });
  return out;
}
export const emptyHunting = () => ({ kills: {}, harvested: 0, depleted: {} });
export const DEPLETED_CELL = 72;
export const DEPLETE_MIN = 1440;
export const depletedKey = (worldX, worldZ) =>
  `${Math.floor(worldX / DEPLETED_CELL)},${Math.floor(worldZ / DEPLETED_CELL)}`;
export function sanitizeHunting(raw, gameMin) {
  const out = emptyHunting();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const d = raw;
  if (typeof d.kills === "object" && d.kills !== null && !Array.isArray(d.kills))
    for (const [id, n] of Object.entries(d.kills))
      if (speciesById(id) && typeof n === "number" && Number.isFinite(n) && n > 0)
        out.kills[id] = Math.floor(n);
  if (typeof d.harvested === "number" && Number.isFinite(d.harvested) &&
      d.harvested > 0)
    out.harvested = Math.floor(d.harvested);
  if (typeof d.depleted === "object" && d.depleted !== null &&
      !Array.isArray(d.depleted)) {
    const entries = Object.entries(d.depleted)
      .filter(([k, v]) => /^-?\d+,-?\d+$/.test(k) &&
        typeof v === "number" && Number.isFinite(v) && v > gameMin)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60);
    for (const [k, v] of entries) out.depleted[k] = v;
  }
  return out;
}
export const isDepleted = (h, worldX, worldZ, gameMin) =>
  (h.depleted[depletedKey(worldX, worldZ)] ?? 0) > gameMin;
export const hunting = () => (S.hunting ||= emptyHunting());

// ---------- 런타임: 야외 개체 ----------
// 개체는 거점 밖 야외에서만 산다. 좌표는 현재 씬 로컬 좌표(NPC와 같은
// 체계)이고, 지형·위험도·고갈 판정만 월드 좌표로 환산한다. 거점에
// 들어가거나 야외를 다시 시작하면 전부 치운다 (세이브에는 기록만 남음).
export const animals = [];
let animalSeq = 0, packSeq = 0, spawnTimer = 0, dangerToastTier = -1, growlT = 0, refugeToastT = 0;

const worldOf = (x, z) => S.wilderness
  ? { x: S.wilderness.worldX0 + x, z: S.wilderness.worldZ0 + z } : null;
/** 현재 위치(로컬) 기준 지형·위험도. 야외가 아니면 null. */
export function dangerHere(x, z) {
  const w = worldOf(x, z);
  if (!w) return null;
  const info = terrainAtWorld(w.x, w.z);
  const near = nearestHubs(w.x, w.z, 1)[0];
  const tier = dangerTier(info.terrain, near ? near.dist : 9999, info.elevation);
  return { ...info, tier, distToHub: near ? near.dist : 9999, worldX: w.x, worldZ: w.z };
}

function buildAnimalMesh(def) {
  const g = new THREE.Group();
  const s = def.size;
  const saved = M.chunkGroup; M.chunkGroup = g;
  const bodyY = 0.62 * s;
  box(0.62 * s, 0.55 * s, 1.15 * s, def.color, 0, bodyY, 0); // 몸통
  box(0.42 * s, 0.42 * s, 0.5 * s, def.color, 0, bodyY + 0.28 * s, 0.78 * s); // 머리
  box(0.24 * s, 0.2 * s, 0.34 * s, def.color, 0, bodyY + 0.14 * s, 1.12 * s); // 주둥이
  for (const sx of [-1, 1]) { // 귀
    box(0.1 * s, 0.26 * s, 0.08 * s, def.color,
      sx * 0.16 * s, bodyY + 0.58 * s, 0.68 * s);
    for (const sz of [-1, 1]) // 다리
      cyl(0.07 * s, 0.06 * s, 0.55 * s, def.color,
        sx * 0.2 * s, 0.28 * s, sz * 0.42 * s);
  }
  if (def.id === "deer" || def.id === "reindeer" || def.id === "goat")
    for (const sx of [-1, 1]) // 뿔
      cyl(0.03 * s, 0.045 * s, 0.62 * s, 0xd8c8a8,
        sx * 0.2 * s, bodyY + 0.85 * s, 0.62 * s);
  if (def.id === "boar")
    for (const sx of [-1, 1]) // 엄니
      box(0.06 * s, 0.18 * s, 0.06 * s, 0xe8e0cc,
        sx * 0.16 * s, bodyY + 0.02 * s, 1.24 * s);
  if (def.id === "tiger") // 줄무늬
    for (let i = -1; i <= 1; i++)
      box(0.66 * s, 0.58 * s, 0.12 * s, 0x3a2a1a, 0, bodyY, i * 0.34 * s);
  cyl(0.05 * s, 0.03 * s, 0.7 * s, def.color, 0, bodyY + 0.1 * s, -0.72 * s); // 꼬리
  M.chunkGroup = saved;
  const lb = label(`${def.icon} ${def.name}`,
    def.behavior === "flee" ? "#cfe8c0" : "#ffb0a0");
  lb.position.set(0, 1.55 * s + 0.35, 0);
  lb.scale.set(1.7, 0.42, 1);
  lb.userData.keepWithAsset = true;
  g.userData.label = lb; // 날씨 시야에 따른 이름표 거리 제한(updateWildlife)
  g.add(lb);
  g.userData.person = true; // 짐승도 카메라 가림 대상이 아니다
  tagOccluder(g, "never");
  if (M.chunkGroup) M.chunkGroup.add(g);
  AssetManager.place("animal_" + def.id, g, {
    scale: [s, s, s],
    onLoad(root) {
      const legs = ["fl", "fr", "bl", "br"].map((n) => root.getObjectByName("leg_" + n));
      if (legs.every(Boolean)) g.userData.animalRig = { legs };
    },
  });
  return g;
}

function spawnAnimal(def, plan, packId, x, z) {
  const y = spawnSurfaceHeight(x, z);
  const a = {
    id: `animal_${++animalSeq}`, speciesId: def.id, def, packId,
    pos: new THREE.Vector3(x, y, z), yaw: Math.random() * Math.PI * 2,
    hp: plan.hp, maxHp: plan.hp, dmg: plan.dmg, tier: plan.tier,
    mode: "wander", provoked: false, dead: false, harvested: false, disperseT: 0,
    shoreWait: false, shoreDirX: 0, shoreDirZ: 1, // 물가 대기 래치·뭍 방향
    wanderT: Math.random() * 3, targetX: x, targetZ: z,
    attackCd: 0, carcassT: 0, bobPhase: Math.random() * 6,
    group: buildAnimalMesh(def),
  };
  a.group.position.set(x, y, z);
  a.group.rotation.y = a.yaw;
  animals.push(a);
  return a;
}

/** 무리 하나를 플레이어 주변 링에 스폰한다 (하네스·디버그용 강제 스폰 포함). */
export function spawnPackAt(x, z, speciesId = null) {
  if (!S.wilderness || !M.chunkGroup) return [];
  const here = dangerHere(x, z);
  if (!here) return [];
  let plan;
  if (speciesId) {
    const def = speciesById(speciesId);
    if (!def) return [];
    plan = { speciesId, count: def.herd ? def.herd[0] : 1, tier: here.tier,
      hp: Math.round(def.hp * dangerHpFactor(here.tier)),
      dmg: Math.round(def.dmg * dangerDmgFactor(here.tier)) };
  } else {
    plan = planSpawn(here.terrain, here.tier, Math.random);
    if (!plan) return [];
  }
  const def = speciesById(plan.speciesId);
  const packId = ++packSeq;
  const out = [];
  for (let i = 0; i < plan.count; i++) {
    const ang = (i / Math.max(1, plan.count)) * Math.PI * 2 + Math.random();
    const r = i === 0 ? 0 : 2 + Math.random() * 3.5;
    out.push(spawnAnimal(def, plan, packId,
      x + Math.sin(ang) * r, z + Math.cos(ang) * r));
  }
  return out;
}

function removeAnimal(a) {
  if (a.group && a.group.parent) a.group.parent.remove(a.group);
  const i = animals.indexOf(a);
  if (i >= 0) animals.splice(i, 1);
}
/** 거점 진입·야외 재시작 시 개체를 전부 치운다. */
export function clearAnimals() {
  for (const a of [...animals]) removeAnimal(a);
  spawnTimer = 0; dangerToastTier = -1;
}

/**
 * 플레이어가 쓰러진 순간: 늑대 무리든 맹수든 표적을 풀고 흩어진다
 * (down-recovery.js). 시체를 향해 달려들지 않으며, 회복 유예가 끝나도
 * provoked가 풀려 있어 다시 자극받기 전에는 덤비지 않는다.
 */
export function disperseAnimals() {
  const p = S.player;
  let dispersed = 0;
  for (const a of animals) {
    if (a.dead) continue;
    if (a.provoked || a.mode === "chase") dispersed++;
    a.provoked = false;
    a.shoreWait = false;
    a.disperseT = Math.max(a.disperseT || 0, DISPERSE_FLEE_SEC + 2);
    a.mode = "flee";
    const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    a.targetX = a.pos.x + dx / d * 26;
    a.targetZ = a.pos.z + dz / d * 26;
  }
  return dispersed;
}

function trySpawnAround() {
  const p = S.player;
  const here = dangerHere(p.pos.x, p.pos.z);
  if (!here) return;
  // 위험 지역 진입 알림 (티어가 오를 때만, 같은 티어 반복 없음)
  if (here.tier >= 2 && here.tier > dangerToastTier) {
    dangerToastTier = here.tier;
    toast(`🐺 ${DANGER_NAME[here.tier]}에 들어섰다. 맹수가 다니니 조심하자`, 4200);
  } else if (here.tier < dangerToastTier) dangerToastTier = here.tier;
  const alive = animals.filter((a) => !a.dead).length;
  if (alive >= wildlifeTarget(here.tier)) return;
  for (let tries = 0; tries < 6; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 48 + Math.random() * 30;
    const x = p.pos.x + Math.sin(ang) * dist;
    const z = p.pos.z + Math.cos(ang) * dist;
    const spot = dangerHere(x, z);
    if (!spot) continue;
    if (riverAtWorld(spot.worldX, spot.worldZ).inWater) continue; // 강 한복판 제외
    if (waterAt(x, z)) continue; // 호수·강물 제외
    if (isDepleted(hunting(), spot.worldX, spot.worldZ, S.gameMin)) continue;
    spawnPackAt(x, z);
    return;
  }
}

const packAlive = (a) =>
  animals.filter((b) => b.packId === a.packId && !b.dead).length;

function killAnimal(a) {
  a.dead = true; a.carcassT = 180; // 사체는 3분 남는다
  const rig = a.group.userData.animalRig;
  if (rig) for (const leg of rig.legs) leg.rotation.x = 0;
  const h = hunting();
  h.kills[a.speciesId] = (h.kills[a.speciesId] || 0) + 1;
  const w = worldOf(a.pos.x, a.pos.z);
  if (w) h.depleted[depletedKey(w.x, w.z)] = S.gameMin + DEPLETE_MIN;
  a.group.rotation.z = Math.PI / 2;
  a.group.position.y = a.pos.y + 0.25 * a.def.size;
  playSfx("hit", 0.7);
  toast(`${a.def.icon} ${a.def.name}${objectJosa(a.def.name)} 사냥했다! 사체 곁에서 상호작용(E)으로 고기·가죽을 얻자`, 3800);
  // 들짐승 소탕 의뢰(field_beast)는 실제 맹수 사냥으로도 진행된다
  if (a.def.behavior !== "flee")
    for (const { def, prog } of activeCityQuests()) {
      if (def.templateId !== "field_beast") continue;
      const st = currentStageOf(def, prog);
      if (st && st.type === "defeat") questEvent("defeat", `${st.target}_animal`);
    }
}

/**
 * 플레이어 공격이 짐승에게 닿았는가 (actions.tryAttack에서 NPC 다음).
 * inArc는 actions의 부채꼴 판정을 그대로 받는다.
 */
function damageAnimal(best, dmg, fx, fz) {
  best.hp -= dmg;
  best.provoked = true;
  // 회복 유예 중 먼저 짐승을 치면 유예는 끝난다 (명백한 재도발)
  S.player.recoverGraceT = 0;
  best.pos.x += fx * 0.6; best.pos.z += fz * 0.6;
  for (const b of animals)
    if (b.packId === best.packId && !b.dead) { b.provoked = true; b.disperseT = 0; b.shoreWait = false; }
  playSfx("hit", Math.min(1.2, 0.6 + dmg / 50));
  trainByAction("combat");
  if (best.hp <= 0) killAnimal(best);
  else toast(`${best.def.icon} ${best.def.name}에게 ${dmg} 피해 (체력 ${Math.max(0, Math.ceil(best.hp))}/${best.maxHp})`, 1600);
  return true;
}
export function tryHitAnimal(fx, fz, inArc, dmg) {
  if (!S.wilderness) return false;
  const p = S.player;
  let best = null, bestD = Infinity;
  for (const a of animals) {
    if (a.dead) continue;
    const d = Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z);
    if (Math.abs(a.pos.y - p.pos.y) > 2.4) continue;
    if (!inArc(a.pos.x, a.pos.z, 2.5 + a.def.size * 0.4)) continue;
    if (d < bestD) { best = a; bestD = d; }
  }
  if (!best) return false;
  return damageAnimal(best, dmg, fx, fz);
}
/** 암기(비수·독침)로 짐승 사냥: 14m 안 바라보는 쪽 가장 가까운 개체. */
export function tryThrowAtAnimal(fx, fz, dmg) {
  if (!S.wilderness) return false;
  const p = S.player;
  let best = null, bestD = Infinity;
  for (const a of animals) {
    if (a.dead) continue;
    const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 14 || Math.abs(a.pos.y - p.pos.y) > 2.5) continue;
    if (d >= 1.2 && (dx * fx + dz * fz) / (d || 1) <= 0.2) continue;
    if (d < bestD) { best = a; bestD = d; }
  }
  if (!best) return false;
  return damageAnimal(best, dmg, fx, fz);
}

/** 사체 채집 (actions.tryInteract에서 전리품 다음). */
export function tryHarvestCarcass() {
  if (!S.wilderness) return false;
  const p = S.player;
  const a = animals.find((b) => b.dead && !b.harvested &&
    Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 2.6);
  if (!a) return false;
  a.harvested = true;
  hunting().harvested += 1;
  const loot = animalLoot(a.speciesId,
    [Math.random(), Math.random(), Math.random()]);
  const parts = [];
  for (const e of loot) {
    grantItem(e.itemId, e.count);
    const def = itemDefById(e.itemId);
    parts.push(`${def ? def.icon + def.name : e.itemId} ${e.count}개`);
  }
  playSfx("coin", 0.7);
  // '개'로 끝나 목적격 조사는 언제나 '를' (생고기 2개 · 짐승 가죽 1개를 얻었다)
  toast(`🥩 ${a.def.name} 사체에서 ${parts.join(" · ")}를 얻었다. ` +
    `생고기는 먹을 수 있고, 가죽·뿔은 객잔·포목점·약방에서 팔린다`, 4400);
  removeAnimal(a);
  return true;
}

/**
 * 이 지점의 물 정보. 물 밖이거나 다리 상판처럼 수면보다 확실히 위에
 * 있으면 null. shoreDist는 물가에서 물 안쪽으로 들어간 거리,
 * shoreDir은 가장 가까운 물가(뭍) 쪽 방향이다. 물 구역 도형
 * (호수 원·강 회전 직사각형·운하 직사각형)에서 바로 구한다.
 */
function waterInfoAt(x, z, feetY = null) {
  const zone = waterAt(x, z);
  if (!zone) return null;
  const surfaceY = zone.surfaceY ?? 0.05;
  const groundY = spawnSurfaceHeight(x, z);
  if (groundY > surfaceY + 0.3) return null; // 다리·둑 위는 물속이 아니다
  if (feetY !== null && feetY > surfaceY + 0.3) return null;
  let shoreDist = 0, shoreDirX = 0, shoreDirZ = 1;
  if (zone.circle) {
    const dx = x - zone.circle.cx, dz = z - zone.circle.cz;
    const d = Math.hypot(dx, dz) || 0.001;
    shoreDist = Math.max(0, zone.circle.r - d);
    shoreDirX = dx / d; shoreDirZ = dz / d;
  } else if (zone.rot) {
    const dx = x - zone.rot.cx, dz = z - zone.rot.cz;
    const side = dx * zone.rot.cos - dz * zone.rot.sin;
    shoreDist = Math.max(0, zone.rot.halfW - Math.abs(side));
    const sign = side >= 0 ? 1 : -1; // 강을 가로지르는 방향 (뭍 쪽)
    shoreDirX = sign * zone.rot.cos; shoreDirZ = -sign * zone.rot.sin;
  } else {
    const edges = [
      { d: x - zone.minX, x: -1, z: 0 }, { d: zone.maxX - x, x: 1, z: 0 },
      { d: z - zone.minZ, x: 0, z: -1 }, { d: zone.maxZ - z, x: 0, z: 1 },
    ].sort((u, v) => u.d - v.d)[0];
    shoreDist = Math.max(0, edges.d);
    shoreDirX = edges.x; shoreDirZ = edges.z;
  }
  const terrainDepth = surfaceY - groundY;
  return {
    surfaceY, groundY, terrainDepth, shoreDist, shoreDirX, shoreDirZ,
    depth: estimateWaterDepth({ declaredDepth: zone.depth, terrainDepth, shoreDist }),
  };
}

/**
 * 야외 짐승 틱 (sim.step에서 호출). hurtPlayer는 actions의 피격 중앙
 * 처리를 주입받는다 (순환 import 방지).
 */
export function updateWildlife(dt, hurtPlayer) {
  if (!S.wilderness || !M.chunkGroup) {
    if (animals.length) clearAnimals();
    return;
  }
  if (S.boatVoyage && S.boatVoyage.state !== "anchored") return; // 항해 중 제외
  const p = S.player;
  const grace = recoverGraceActive(p); // 쓰러짐·회복 유예 중에는 덤비지 않는다
  // 날씨 시야: 안개·폭우·폭설·황사에서는 이름표가 가까이서야 보이고,
  // 맹수는 이름표보다 먼저 기척(으르렁거림) 토스트로 다가옴을 알린다.
  const wxNow = currentWeatherEffects();
  const visNow = wxNow.visibility;
  const labelRangeNow = wildlifeLabelRange(visNow);
  if (growlT > 0) growlT -= dt;
  if (refugeToastT > 0) refugeToastT -= dt;
  spawnTimer -= dt;
  if (spawnTimer <= 0) { spawnTimer = 1.2; if (!grace) trySpawnAround(); }
  const pInfo = waterInfoAt(p.pos.x, p.pos.z, p.pos.y); // 플레이어 물 정보 (물가 추격)
  // 맹수 피난처 회피 (roadmap 22절, 2027-01-02): 플레이어가 민가·객잔 외곽 안전 반경
  // 또는 폐사찰 지붕 아래(실내)에 있으면 맹수는 추격을 포기하고 물러난다.
  // 폐사찰은 외곽(발자국 밖)만으로는 물러나지 않는다 — nearestBeastRefuge 참고.
  const refuge = nearestBeastRefuge(p.pos.x, p.pos.z);
  for (const a of [...animals]) {
    const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z;
    const dist = Math.hypot(dx, dz);
    const nameLabel = a.group.userData.label;
    if (nameLabel) nameLabel.visible = dist <= labelRangeNow && !a.harvested;
    if (a.dead) {
      a.carcassT -= dt;
      if (a.carcassT <= 0 || dist > 130) removeAnimal(a);
      continue;
    }
    if (dist > 125) { removeAnimal(a); continue; } // 시야 밖 개체는 정리
    if ((a.disperseT || 0) > 0) a.disperseT -= dt;
    if ((a.refugeCalmT || 0) > 0) a.refugeCalmT -= dt;
    // 쓰러진 플레이어·회복 유예·흩어지는 중에는 추격 판정을 덮어쓴다:
    // 가까우면 반대쪽으로 물러나고, 멀어지면 어슬렁거림으로 돌아간다.
    if (grace || (a.disperseT || 0) > 0) {
      a.provoked = false;
      a.mode = dist < a.def.detect * 1.8 ? "flee" : "wander";
    }
    let mode = (grace || (a.disperseT || 0) > 0) ? a.mode : animalDecision({
      behavior: a.def.behavior, speciesId: a.speciesId,
      hpFrac: a.hp / a.maxHp, dist,
      detect: a.def.detect * (S.horse.mounted ? 1.25 : 1), // 말은 더 멀리서 알아챈다
      aggro: a.def.aggro, provoked: a.provoked, packAlive: packAlive(a),
    });
    // 피난처 불빛·기척 회피: 추격·도발 중이거나 알아채는 거리 안이면 추격을 풀고
    // 플레이어 반대쪽으로 물러난다(기존 flee 이동 재사용). 새로 쫓던 맹수를
    // 물러나게 한 순간에만 토스트 1줄(쿨다운 12초로 도배 방지).
    if (refuge && !grace && !((a.disperseT || 0) > 0) &&
        beastRefugeRepels(refuge.kind, refuge.dist, refuge.inside, a.def.behavior)) {
      const wasChasing = a.provoked || mode === "chase";
      if (wasChasing || dist < a.def.detect * 1.4) {
        if (wasChasing && !((a.refugeCalmT || 0) > 0) && refugeToastT <= 0) {
          const line = beastRepelLine(refuge.kind, a.def.name);
          if (line) { toast(line, S.testMode ? 900000 : 3400); refugeToastT = BEAST_REFUGE_TOAST_CD; }
        }
        a.provoked = false;
        a.refugeCalmT = BEAST_REFUGE_CALM_SEC;
      }
    }
    if ((a.refugeCalmT || 0) > 0 && !grace && !((a.disperseT || 0) > 0)) {
      a.provoked = false;
      mode = dist < a.def.detect * 1.8 ? "flee" : "wander";
    }
    a.mode = mode;
    // 짙은 안개 으르렁 경고(#5201): 멀리서 미리 울리지 않고, 쫓아오기 시작하거나
    // 안개 속 이름표가 보이는 순간에만 1회(7초 쿨다운) 알린다.
    if (!p.downed && growlT <= 0 && shouldEmitWildlifeGrowl({
      visibility: visNow, behavior: a.def.behavior, decision: mode,
      dist, labelRange: labelRangeNow,
    })) {
      growlT = 7;
      toast(wildlifeGrowlLine(wxNow.kind), S.testMode ? 900000 : 3000);
    }
    let moveX = 0, moveZ = 0, speed = 0;
    const attackRange = 1.7 + a.def.size * 0.5;
    if (mode === "flee" && dist > 0.01) {
      moveX = -dx / dist; moveZ = -dz / dist; speed = a.def.speed;
      if (dist > a.def.detect * 2.2) a.provoked = false; // 멀어지면 진정
    } else if (mode === "chase" && dist > 0.01) {
      moveX = dx / dist; moveZ = dz / dist;
      speed = a.def.speed * (a.hp / a.maxHp < 0.3 && a.def.behavior === "counter"
        ? 1.12 : 1); // 빈사 맹수는 더 사납게 덤빈다
      a.attackCd -= dt;
      if (dist < attackRange && a.attackCd <= 0 && !p.downed) {
        a.attackCd = 1.1;
        toast(`${a.def.icon} ${a.def.name}${subjectJosa(a.def.name)} 덤벼든다!`, 1800);
        if (hurtPlayer) hurtPlayer(a.dmg);
        if (S.horse.mounted) { /* 말 위에서도 물린다 — 내려서 싸우는 게 낫다 */ }
      }
    } else { // wander: 제자리 근처를 어슬렁거린다
      a.wanderT -= dt;
      if (a.wanderT <= 0) {
        a.wanderT = 2.5 + Math.random() * 4;
        const ang = Math.random() * Math.PI * 2, r = 4 + Math.random() * 10;
        a.targetX = a.pos.x + Math.sin(ang) * r;
        a.targetZ = a.pos.z + Math.cos(ang) * r;
      }
      const tx = a.targetX - a.pos.x, tz = a.targetZ - a.pos.z;
      const td = Math.hypot(tx, tz);
      if (td > 0.6) { moveX = tx / td; moveZ = tz / td; speed = a.def.speed * 0.22; }
    }
    // 물가 추격 (2027-01-01): 맹수는 얕은 물까지 느려지며 따라 들어오고,
    // 감당 못 할 깊이면 물 밖으로 나가 물가에서 기다렸다가 플레이어가
    // 뭍 근처로 오면 다시 들어온다. 상태 전이는 planAnimalWaterMove,
    // 기하(물가 방향·옆걸음)는 여기서 계산한다.
    const aInfo = waterInfoAt(a.pos.x, a.pos.z);
    let movedSpeed = 0, facePlayer = false, afterInfo = aInfo;
    const stepTo = (dirX, dirZ, baseSpeed) => {
      if (baseSpeed <= 0 || (dirX === 0 && dirZ === 0)) return null;
      let nx = a.pos.x + dirX * baseSpeed * dt;
      let nz = a.pos.z + dirZ * baseSpeed * dt;
      let info = waterInfoAt(nx, nz);
      let effSpeed = baseSpeed;
      if (info) { // 물속에서는 종별 배율로 느려진다 (깊을수록 더)
        effSpeed = baseSpeed * Math.max(0.38, wadeSpeedFactor(a.def, info.depth));
        nx = a.pos.x + dirX * effSpeed * dt;
        nz = a.pos.z + dirZ * effSpeed * dt;
        info = waterInfoAt(nx, nz);
      }
      return { x: nx, z: nz, info, dirX, dirZ, speed: effSpeed };
    };
    const rotated = (dirX, dirZ, deg) => {
      const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
      return [dirX * c - dirZ * s, dirX * s + dirZ * c];
    };
    const applyStep = (step) => {
      if (!step) return;
      a.pos.x = step.x; a.pos.z = step.z;
      a.yaw = Math.atan2(step.dirX, step.dirZ);
      movedSpeed = step.speed;
      afterInfo = step.info;
      a.bobPhase += dt * step.speed * 1.6;
    };
    if (mode === "chase" && a.def.behavior !== "flee" && dist > 0.01) {
      const probe = stepTo(moveX, moveZ, speed);
      // 플레이어가 뭍에 있어도 반대편 뭍이면 물가에서 기다리며 따라간다.
      // 뭍길로 바로 닿거나(후보가 뭍) 가까이 왔을 때만 다시 들어간다.
      const reenter = shouldReenterWater(a.def, {
        playerInWater: !!pInfo,
        playerShoreDist: pInfo ? pInfo.shoreDist : 0,
        playerTerrainDepth: pInfo ? pInfo.terrainDepth : 0,
        dist, attackRange,
      }) || (!pInfo && !!probe && !probe.info);
      let chosen = null;
      if (!a.shoreWait || reenter) {
        const direct = probe;
        if (direct && (!direct.info ||
            canWadeTo(a.def, direct.info.shoreDist, direct.info.depth) ||
            (aInfo && direct.info.shoreDist < aInfo.shoreDist - 0.01)))
          chosen = direct; // 뭍·얕은 물·물가로 빠져나가는 방향은 허용
        if (!chosen && aInfo) {
          // 깊이 한계에 닿았으면 물가와 나란히 옆걸음해 플레이어를 따라간다.
          // 옆걸음으로도 가까워지지 않으면 그때 물러나 물가에서 기다린다.
          for (const sign of [1, -1]) {
            const tx = -aInfo.shoreDirZ * sign, tz = aInfo.shoreDirX * sign;
            const slide = stepTo(tx, tz, speed);
            if (slide && slide.info &&
                canWadeTo(a.def, slide.info.shoreDist, slide.info.depth) &&
                slide.info.shoreDist <= aInfo.shoreDist + 0.06 &&
                Math.hypot(p.pos.x - slide.x, p.pos.z - slide.z) < dist - 0.015) {
              chosen = slide; break;
            }
          }
        }
      }
      const plan = planAnimalWaterMove({
        behavior: a.def.behavior, mode, shoreWait: !!a.shoreWait,
        animalInWater: !!aInfo, candidateInWater: !!(chosen && chosen.info),
        candidateAllowed: !!chosen, playerInWater: !!pInfo, reenter,
        dist, attackRange,
      });
      a.shoreWait = plan.shoreWait;
      const shoreSrc = aInfo || (probe && probe.info) || pInfo;
      if (shoreSrc) { a.shoreDirX = shoreSrc.shoreDirX; a.shoreDirZ = shoreSrc.shoreDirZ; }
      let action = plan.action;
      if ((action === "chase" || action === "wade") && !chosen) {
        action = aInfo ? "retreat" : "wait"; // 재진입 조건이어도 길이 막히면 대기 유지
        a.shoreWait = true;
      }
      if (action === "chase" || action === "wade") applyStep(chosen);
      else if (action === "hold") facePlayer = true; // 한계에서 덤빌 거리면 그 자리에서
      else if (action === "retreat" && aInfo) {
        // 가장 가까운 뭍 쪽으로 빠져나간다. 도형 겹침으로 곧장 못 나가면
        // 각도를 틀어 물가 거리가 가장 줄어드는 쪽을 고른다 (갇힘 방지).
        let best = null;
        for (const deg of [0, 35, -35, 70, -70]) {
          const [rx, rz] = rotated(aInfo.shoreDirX, aInfo.shoreDirZ, deg);
          const step = stepTo(rx, rz, Math.max(speed, a.def.speed * 0.6));
          if (!step) continue;
          const score = step.info ? step.info.shoreDist : -1;
          if (!best || score < best.score) best = { step, score };
          if (score < 0) break;
        }
        applyStep(best && best.step);
      } else if (action === "wait") {
        facePlayer = true;
        // 물가에서 플레이어를 마주 보고, 물가와 나란히 따라 움직이며 기다린다.
        if (dist > 0.01) {
          const waitShoreX = pInfo ? pInfo.shoreDirX : a.shoreDirX;
          const waitShoreZ = pInfo ? pInfo.shoreDirZ : a.shoreDirZ;
          const tx = -waitShoreZ, tz = waitShoreX;
          const along = (dx / dist) * tx + (dz / dist) * tz;
          if (Math.abs(along) > 0.18) {
            const sign = along > 0 ? 1 : -1;
            for (const [px, pz] of [[tx * sign, tz * sign],
                [tx * sign + waitShoreX * 0.7, tz * sign + waitShoreZ * 0.7],
                [tx * sign - waitShoreX * 0.7, tz * sign - waitShoreZ * 0.7]]) {
              const len = Math.hypot(px, pz) || 1;
              const step = stepTo(px / len, pz / len, a.def.speed * 0.42);
              if (step && !step.info) { applyStep(step); break; } // 뭍에서만 서성인다
            }
            facePlayer = movedSpeed === 0;
          }
        }
      }
    } else {
      // 추격이 아니면 물에 새로 들어가지 않고, 이미 물속이면 빠져나온다.
      const plan = planAnimalWaterMove({
        behavior: a.def.behavior, mode, shoreWait: !!a.shoreWait,
        animalInWater: !!aInfo, candidateInWater: false,
        candidateAllowed: false, playerInWater: !!pInfo, reenter: false,
        dist, attackRange,
      });
      a.shoreWait = plan.shoreWait;
      if (plan.action === "exit" && aInfo) {
        const base = Math.max(speed, a.def.speed * 0.55);
        let best = null;
        const dirs = [[moveX, moveZ], [aInfo.shoreDirX, aInfo.shoreDirZ]];
        for (const deg of [40, -40, 80, -80])
          dirs.push(rotated(aInfo.shoreDirX, aInfo.shoreDirZ, deg));
        for (const [ex, ez] of dirs) {
          if (ex === 0 && ez === 0) continue;
          const step = stepTo(ex, ez, base);
          if (!step) continue;
          if (!step.info) { best = step; break; } // 뭍으로 나가는 쪽 우선
          if (step.info.shoreDist < aInfo.shoreDist - 0.005 &&
              (!best || step.info.shoreDist < best.info.shoreDist)) best = step;
        }
        applyStep(best);
      } else if (speed > 0) {
        // 뭍 이동: 물에 닿으면 물가와 나란히 비켜 간다 (물가에 붙어 멈추지 않음).
        for (const deg of [0, 40, -40, 80, -80]) {
          const [lx, lz] = rotated(moveX, moveZ, deg);
          const step = stepTo(lx, lz, speed);
          if (step && !step.info) { applyStep(step); break; }
        }
      }
    }
    if (facePlayer && dist > 0.01) a.yaw = Math.atan2(dx, dz);
    speed = movedSpeed;
    a.pos.y = spawnSurfaceHeight(a.pos.x, a.pos.z);
    // 물속에서는 몸이 수면에 걸치게 띄운다 (바닥에 완전히 가라앉지 않음).
    const visualY = afterInfo
      ? Math.max(a.pos.y, afterInfo.surfaceY - 0.55 * a.def.size) : a.pos.y;
    a.group.position.set(a.pos.x,
      visualY + (speed > 0 ? Math.abs(Math.sin(a.bobPhase)) * 0.07 * a.def.size : 0),
      a.pos.z);
    a.group.rotation.y = a.yaw;
    const rig = a.group.userData.animalRig;
    if (rig) {
      const amp = speed > 0 ? Math.min(0.62, speed * 0.13) : 0;
      const sw = Math.sin(a.bobPhase * 2.15) * amp;
      rig.legs[0].rotation.x = sw;
      rig.legs[1].rotation.x = -sw;
      rig.legs[2].rotation.x = -sw;
      rig.legs[3].rotation.x = sw;
    }
  }
}
