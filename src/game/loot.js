// loot.js — 전리품 드롭/줍기 (2026-12-27 피드백 전환)
// 소매치기·진열품 훔치기 메뉴 동사를 제거하고, NPC가 쓰러지면 재화·물건이
// 바닥에 떨어져 상호작용(E)으로 줍는다. 규칙은 코어 src/core/crime.ts
// lootDropFor/lootPickupCrime/sanitizeLootDrops 미러다.
// 악당 전리품은 토벌 보상으로 정당하고, 무고한 사람의 물건을 주우면
// 절도(THEFT) 목격/흔적/현상금 파이프라인을 탄다.
import { M, S } from "./state.js";
import { isVillain } from "./rules.js";
import { toast } from "./ui.js";
import { box, label } from "./scene.js";
import { grantItem, itemDefById } from "./economy.js";
import { commitCrime } from "./systems.js";
import { playSfx } from "./audio.js";
import { tagOccluder } from "./occluder.js";
import { claimLootDrop, npcLifeState } from "./npc-life.js";
import { objectJosa, subjectJosa } from "./josa.js";

// ---------- 코어 미러 ----------
const clamp01 = (v) =>
  Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const LOOT_ITEMS_VILLAIN = ["wound_powder", "throwing_knife", "smoke_bomb",
  "jerky", "whetstone"];
const LOOT_ITEMS_COMMON = ["dried_ration", "jerky", "wine_bottle", "rope",
  "writing_kit"];
const LOOT_ITEMS_MERCHANT = ["silk_bolt", "jade_token", "book", "wound_powder"];
export function lootDropFor(npc, randGold, randItem) {
  const job = npc.job ?? null;
  let base = npc.villain ? 22
    : job === "merchant" || job === "innkeeper" ? 30
    : npc.role === "martial" || npc.role === "hero" ? 16
    : job === "officer" || job === "patrol" ? 14
    : job === "beggar" || npc.role === "beggar" ? 1
    : job === "porter" || job === "resident" ? 6 : 10;
  if ((npc.maxHp ?? 0) >= 150) base = Math.round(base * 1.8);
  const gold = Math.max(0, Math.round(base * (0.6 + clamp01(randGold) * 0.9)));
  const pool = npc.villain ? LOOT_ITEMS_VILLAIN
    : job === "merchant" || job === "innkeeper" ? LOOT_ITEMS_MERCHANT
    : LOOT_ITEMS_COMMON;
  const itemChance = npc.villain ? 0.45
    : job === "merchant" || job === "innkeeper" ? 0.35 : 0.18;
  const itemId = randItem < itemChance
    ? pool[Math.min(pool.length - 1,
        Math.floor((randItem / itemChance) * pool.length))]
    : null;
  return { gold, itemId };
}
export const lootPickupCrime = (villain) => villain ? null : "THEFT";
/** 코어 isVillainLootSource 미러: 플래그가 빠진 구 드롭도 살수 출처면 정당. */
export function isVillainLootSource(drop) {
  return !!drop && (drop.villain === true || drop.sourceJob === "story_foe" ||
    /살수|도적|산적|수적|현상수배범/.test(drop.sourceName ?? ""));
}
export const LOOT_DROP_TTL_MIN = 2 * 1440;
export const LOOT_DROP_CAP = 40;
export function sanitizeLootDrops(raw, gameMin) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const d of raw) {
    if (!d || typeof d !== "object") continue;
    const num = (k) =>
      typeof d[k] === "number" && Number.isFinite(d[k]) ? d[k] : null;
    const gold = num("gold"), expires = num("expiresGameMin");
    if (gold === null || gold < 0 || expires === null || expires <= gameMin)
      continue;
    out.push({
      id: typeof d.id === "string" ? d.id : `loot_${out.length}`,
      hubId: typeof d.hubId === "string" ? d.hubId : null,
      x: num("x") ?? 0, z: num("z") ?? 0, y: num("y") ?? 0,
      worldX: num("worldX") ?? 0, worldZ: num("worldZ") ?? 0,
      gold: Math.round(gold),
      itemId: typeof d.itemId === "string" ? d.itemId : null,
      sourceName: typeof d.sourceName === "string" ? d.sourceName : "누군가",
      sourceJob: typeof d.sourceJob === "string" ? d.sourceJob : null,
      villain: isVillainLootSource(d),
      expiresGameMin: expires,
    });
    if (out.length >= LOOT_DROP_CAP) break;
  }
  return out;
}

// ---------- 런타임 ----------
export const lootDrops = () => (S.lootDrops ||= []);
let lootSeq = 0;

function lootLocalPos(d) {
  if (d.hubId) return { x: d.x, y: d.y, z: d.z };
  if (!S.wilderness) return null;
  return { x: d.worldX - S.wilderness.worldX0, y: d.y,
    z: d.worldZ - S.wilderness.worldZ0 };
}
function lootHere(d) {
  return d.hubId ? (!S.wilderness && S.locationId === d.hubId) : !!S.wilderness;
}
export function lootLabel(d) {
  const item = d.itemId ? itemDefById(d.itemId) : null;
  const parts = [];
  if (d.gold) parts.push(`💰${d.gold}냥`);
  if (item) parts.push(`${item.icon}${item.name}`);
  return `전리품 ${parts.join(" · ") || "빈 지갑"}`;
}
function spawnLootMesh(d) {
  if (!M.chunkGroup || d._group || !lootHere(d)) return;
  const pos = lootLocalPos(d);
  if (!pos) return;
  const g = new THREE.Group();
  g.position.set(pos.x, pos.y, pos.z);
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(0.55, 0.32, 0.55, d.villain ? 0x8a6a2a : 0x6a5a44, 0, 0.16, 0);
  box(0.4, 0.18, 0.4, 0xc2a878, 0, 0.4, 0);
  M.chunkGroup = saved;
  // 라벨은 고정 문구로 캐시를 공유한다 (금액별 라벨은 텍스처 캐시를 무한히 늘린다)
  const lb = label("💰 전리품", "#ffd75e");
  lb.position.set(0, 1.05, 0); lb.scale.set(1.9, 0.48, 1); g.add(lb);
  tagOccluder(g, "never");
  d._group = g;
}
/** 현재 씬에 있어야 하는 드롭 메시를 세운다 (거점/야외 로드에서 호출). */
export function spawnLootDrops() {
  S.lootDrops = sanitizeLootDrops(lootDrops(), S.gameMin);
  for (const d of S.lootDrops) { d._group = null; spawnLootMesh(d); }
}

/**
 * NPC가 쓰러질 때 전리품을 떨어뜨린다 (actions.downNpc, river 수적 제압).
 * 같은 캐릭터는 생애에 딱 한 번만 떨어뜨린다 (반복 학살 파밍 방지,
 * 2026-12-31 피드백). 기록은 S.npcLife에 남아 새로고침해도 유지된다.
 */
export function dropLootFromNpc(n) {
  if (!n || n.isElder) return null;
  const villain = isVillain(n);
  const roll = lootDropFor(
    { role: n.role, job: n.job, villain, maxHp: n.maxHp },
    Math.random(), Math.random());
  if (!roll.gold && !roll.itemId) return null;
  if (!claimLootDrop(npcLifeState(S), n, S.gameMin)) return null;
  const drops = lootDrops();
  while (drops.length >= LOOT_DROP_CAP) drops.shift();
  const d = {
    id: `loot_${++lootSeq}_${n.id}`,
    hubId: S.wilderness ? null : S.locationId,
    x: n.pos.x, z: n.pos.z, y: Math.max(0, n.pos.y),
    worldX: S.wilderness ? S.wilderness.worldX0 + n.pos.x : 0,
    worldZ: S.wilderness ? S.wilderness.worldZ0 + n.pos.z : 0,
    gold: roll.gold, itemId: roll.itemId,
    sourceName: n.name, sourceJob: n.job ?? null, villain,
    expiresGameMin: S.gameMin + LOOT_DROP_TTL_MIN,
  };
  drops.push(d);
  spawnLootMesh(d);
  const dropped = lootLabel(d).replace("전리품 ", "");
  toast(`💰 ${n.name}${subjectJosa(n.name)} ${dropped}${objectJosa(dropped)} 떨어뜨렸다 (상호작용으로 줍기)`, 3400);
  return d;
}

/** 근처 전리품 줍기 (actions.tryInteract에서 NPC 메뉴보다 먼저). */
export function tryPickupLoot() {
  const p = S.player;
  let best = null, bestDist = 2.4;
  for (const d of lootDrops()) {
    if (!lootHere(d)) continue;
    const pos = lootLocalPos(d);
    if (!pos) continue;
    const dist = Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z);
    if (dist < bestDist && Math.abs(pos.y - p.pos.y) < 2.2) {
      best = d; bestDist = dist;
    }
  }
  if (!best) return false;
  S.lootDrops = lootDrops().filter((d) => d !== best);
  if (best._group) best._group.visible = false;
  const parts = [];
  if (best.gold) { p.gold += best.gold; parts.push(`금화 ${best.gold}냥`); }
  if (best.itemId && grantItem(best.itemId, 1)) {
    const item = itemDefById(best.itemId);
    if (item) parts.push(`${item.icon} ${item.name}`);
  }
  playSfx("coin");
  const crime = lootPickupCrime(isVillainLootSource(best));
  if (crime) {
    const witnessed = commitCrime(crime, {});
    toast(witnessed
      ? `💰 ${best.sourceName}의 ${parts.join(" · ")}을(를) 주웠지만, 본 사람이 있다! (절도)`
      : `💰 ${best.sourceName}의 ${parts.join(" · ")}을(를) 슬쩍 주웠다. 흔적은 남았다`, 3800);
  } else {
    toast(`💰 전리품 획득: ${parts.join(" · ")} (${best.sourceName})`, 3400);
  }
  return true;
}
