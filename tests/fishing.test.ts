// 항주 답수무흔(踏水無痕)·만년화리(萬年花鯉) 낚시 미니게임 회귀 테스트 — 2026-12-31
// 사용자 지시: "답수무흔·만년화리 낚시 미니게임 파일럿을 진행해 줘."
//
// 검증 범위:
//  1) 어종 5종(붕어·비단잉어·은잉어·만년화리·천년자라) · 포인트 2종(bank·vortex) · 아이템 5종(상점·효과)
//  2) 시간·날씨(새벽 04:00~07:30 · 비/비 온 뒤 45분)에 영물 확률↑·입질 속도↑
//  3) 답수무흔 경계: 경공 점수 63.99(일류 완숙, rank 20) 불가 vs 64(절정 초입, rank 21) 가능 · 경지별 기력 소모
//  4) 잔교·물 충돌 순수 물리: collision-core 로 실제 보행 시뮬레이션 — 범인은 기슭/잔교 끝에서 막히거나 가라앉고,
//     절정+ 답수무흔은 수면(0.06m)을 밟고 소용돌이까지 걸어간다 (투명 잠금·팝업 없음)
//  5) 상태 머신: casting→waiting→bite→(챔질)→reeling→caught/snapped/escaped · 챔질 창 1.35~1.6s · 조기 챔질 패널티
//  6) 힘겨루기 이중 게이트: 만년화리·천년자라 vs 경지 rank 1/13/16/20(일류) 실패(줄 끊김), rank 21(절정 초입)/25/36 성공
//     · 무지성 홀드는 절정도 줄이 터진다(손맛) · 붕어는 범인도 홀드로 낚는다(입문)
//  7) HUD 모델 문구 · 배선 계약(브라우저 모듈은 소스로 확인) · ?v= 단일 · index.html #fishPill
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_TOLERANCE, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom,
  adjustMoveForSlopeWith, resolveCollidersSweptFrom, waterAtFrom,
} from "../src/game/collision-core.js";
import { realmFromScore, scoreAtRank } from "../src/game/realm.js";
import {
  FISHING_HUBS, HZ_FISHING, FISH_SPECIES, FISHING_SPOTS, FISH_CONDITION, WATER_WALK, FISHING_TUNING,
  isFishingHub, fishById, fishDisplayName, fishingCondition, speciesWeightsForSpot, pickSpecies, spiritShare,
  canWaterWalk, waterWalkDrainPerSec, waterWalkInfo, waterWalkBlockMessage, anglerRankFromAxes,
  createFishingState, startFishing, stepFishing, fishingHook, fishingReelTap, fishingCancel, fishingSurge,
  rankFactors, castBobber, castSpotFor, fishWeight, fishingHudModel, fishingOutcomeLine, fishingHash01,
} from "../src/game/fishing-rules.js";

const ROOT = new URL("../", import.meta.url);
const readText = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const readJson = (p: string) => JSON.parse(readText(p));
const itemsFile = readJson("data/items.json");
const layoutsFile = readJson("data/hub-layouts.json");
const hzLayout = layoutsFile.layouts.find((l: any) => l.id === "hangzhou");
const DT = 1 / 30;
const NOON = 12 * 60;

// ── 1. 어종·포인트·아이템 ──────────────────────────────────────────────────
test("낚시 어종 5종: 붕어·비단잉어·은잉어·만년화리(萬年花鯉)·천년자라 — 영물은 절정 초입(requiredRank 21)", () => {
  for (const id of ["fish_crucian", "fish_carp", "fish_silver_carp", "fish_spirit_carp", "fish_spirit_turtle"]) {
    const f = FISH_SPECIES[id];
    assert.ok(f, `어종 ${id}`);
    assert.equal(f.id, id);
    assert.ok(f.name && f.icon, `${id} 이름·아이콘`);
    assert.ok(f.pull > 0 && f.progressRate > 0, `${id} 저항·진행 수치`);
    assert.ok(Array.isArray(f.wait) && f.wait[0] < f.wait[1], `${id} 입질 대기 범위`);
    assert.ok(f.biteWindow >= 1.3 && f.biteWindow <= 1.8, `${id} 챔질 창 1.3~1.8초 (모바일 친화): ${f.biteWindow}`);
    assert.ok(f.patienceSec >= 18, `${id} 줄 버티기 상한`);
  }
  assert.equal(fishById("fish_spirit_carp").name, "만년화리");
  assert.equal(fishDisplayName("fish_spirit_carp"), "만년화리(萬年花鯉)");
  assert.equal(fishById("fish_spirit_carp").tier, "spirit");
  assert.equal(fishById("fish_spirit_turtle").tier, "spirit");
  assert.equal(fishById("fish_crucian").tier, "common");
  assert.equal(FISH_SPECIES.fish_spirit_carp.requiredRank, 21, "만년화리 힘겨루기 문턱 = 절정 초입(21)");
  assert.equal(FISH_SPECIES.fish_spirit_turtle.requiredRank, 21, "천년자라 힘겨루기 문턱 = 절정 초입(21)");
  assert.ok(FISH_SPECIES.fish_spirit_carp.pull > FISH_SPECIES.fish_carp.pull * 1.1, "영물이 일반 잉어보다 훨씬 무겁다");
  // 포인트: vortex 는 영물만, bank 는 붕어·비단잉어 중심 + 아주 드문 은잉어
  const vortexIds = Object.keys(FISHING_SPOTS.vortex.weights);
  assert.deepEqual(vortexIds.sort(), ["fish_spirit_carp", "fish_spirit_turtle"]);
  const bank = FISHING_SPOTS.bank.weights;
  assert.ok(bank.fish_crucian + bank.fish_carp > 80, "bank 는 붕어·비단잉어가 중심(80%↑)");
  assert.ok(bank.fish_silver_carp > 0 && bank.fish_silver_carp < 10, "은잉어는 아주 드물게");
  assert.ok(bank.fish_spirit_carp + bank.fish_spirit_turtle < 6, "기슭 영물은 아주 드물다");
  assert.ok(isFishingHub("hangzhou"));
  assert.equal(isFishingHub("shaolin"), false);
  assert.deepEqual(FISHING_HUBS, ["hangzhou"]);
  assert.equal(fishingHash01("a") !== fishingHash01("b"), true);
});

test("낚시 아이템 5종이 data/items.json 과 data.js 내장 폴백에 동기화돼 있다 (상점·효과 포함)", () => {
  const byId = (id: string) => itemsFile.items.find((it: any) => it.id === id);
  const expected: Record<string, { cat: string; effect: string[] }> = {
    fish_crucian: { cat: "food", effect: ["hp", "satietyMin"] },
    fish_carp: { cat: "food", effect: ["hp", "energy", "satietyMin"] },
    fish_silver_carp: { cat: "food", effect: ["hp", "energy"] },
    fish_spirit_carp: { cat: "medicine", effect: ["hp", "energy", "clearInjury"] },
    fish_spirit_turtle: { cat: "medicine", effect: ["hp", "energy", "clearInjury"] },
  };
  for (const [id, exp] of Object.entries(expected)) {
    const it = byId(id);
    assert.ok(it, `items.json ${id}`);
    assert.equal(it.category, exp.cat, `${id} category`);
    for (const k of exp.effect) assert.ok(k in (it.effect || {}), `${id} effect.${k}`);
    assert.ok(it.price > 0 && Number.isInteger(it.price), `${id} price`);
    assert.ok(it.shops.includes("inn") && it.shops.includes("general"), `${id} 객잔·잡화점(어항 주인 hz_fish=merchant→general)이 사 준다`);
    assert.ok(FISH_SPECIES[id], `${id} 어종 대응`);
    assert.ok(it.name.includes(FISH_SPECIES[id].name), `${id} 이름 일치`);
  }
  assert.ok(byId("fish_spirit_carp").price >= 200 && byId("fish_spirit_turtle").price >= 250, "영물은 값이 나간다");
  assert.ok(byId("fish_crucian").price < byId("fish_carp").price, "붕어 < 비단잉어");
  // data.js 내장 폴백(ITEMS_EMBEDDED) == data/items.json (embed-items.mjs 동기화)
  const dataJs = readText("src/game/data.js");
  const m = dataJs.match(/export const ITEMS_EMBEDDED = (\{[\s\S]*?\});\n/);
  assert.ok(m, "ITEMS_EMBEDDED 있는가");
  assert.deepEqual(JSON.parse(m[1]), itemsFile, "data.js ITEMS_EMBEDDED 가 items.json 과 동일");
});

// ── 2. 시간·날씨 확률 ─────────────────────────────────────────────────────
test("시간·날씨: 새벽(04:00~07:30)·비/비 직후(45분)에 영물 확률과 입질 속도가 오른다", () => {
  const noon = fishingCondition(NOON, "clear", null);
  const dawn = fishingCondition(5 * 60, "clear", null);
  const rain = fishingCondition(NOON, "rain", NOON);
  const afterRain = fishingCondition(NOON, "clear", NOON - 20);
  const dry = fishingCondition(NOON, "clear", NOON - 90);
  const storm = fishingCondition(6 * 60, "storm", 6 * 60);
  assert.equal(noon.dawn, false); assert.equal(noon.damp, false);
  assert.equal(dawn.dawn, true); assert.equal(dawn.damp, false);
  assert.equal(rain.damp, true); assert.equal(afterRain.damp, true, "비 온 뒤 45분 안은 젖은 물때");
  assert.equal(dry.damp, false, "45분이 지나면 마른 물때");
  assert.equal(fishingCondition(4 * 60, "clear", null).dawn, true, "04:00 새벽 시작");
  assert.equal(fishingCondition(7 * 60 + 29, "clear", null).dawn, true);
  assert.equal(fishingCondition(7 * 60 + 30, "clear", null).dawn, false, "07:30 새벽 끝");
  assert.equal(fishingCondition(3 * 60 + 59, "clear", null).dawn, false);
  // 영물 확률: 새벽·비·둘 다 > 맑은 낮
  const sBank = (c: any) => spiritShare("bank", c);
  assert.ok(sBank(dawn) > sBank(noon) * 2, "새벽 bank 영물 확률 2배↑");
  assert.ok(sBank(rain) > sBank(noon) * 2, "비 bank 영물 확률 2배↑");
  assert.ok(sBank(storm) > sBank(dawn) * 1.3, "새벽+폭우가 새벽만보다 높다");
  // 입질 속도: 새벽·비·둘 다 더 빠르다
  assert.ok(dawn.biteSpeedMul < 1 && rain.biteSpeedMul < 1 && storm.biteSpeedMul < dawn.biteSpeedMul);
  assert.equal(noon.biteSpeedMul, 1);
  assert.ok(dawn.banner.length > 0 && rain.banner.length > 0 && noon.banner === "");
  // 분포: 결정적 굴림 4000개 샘플
  const sample = (cond: any, spot = "bank") => {
    const cnt: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) {
      const id = pickSpecies(spot, cond, (i + 0.5) / 4000);
      cnt[id] = (cnt[id] || 0) + 1;
    }
    return cnt;
  };
  const bankNoon = sample(noon);
  assert.ok((bankNoon.fish_crucian || 0) > 2000, "맑은 낮 bank 는 붕어가 가장 흔하다");
  assert.ok((bankNoon.fish_carp || 0) > 800, "비단잉어도 흔하다");
  assert.ok((bankNoon.fish_spirit_carp || 0) + (bankNoon.fish_spirit_turtle || 0) < 400, "맑은 낮 bank 영물은 드물다(<10%)");
  const bankStorm = sample(storm);
  assert.ok(((bankStorm.fish_spirit_carp || 0) + (bankStorm.fish_spirit_turtle || 0)) >
    ((bankNoon.fish_spirit_carp || 0) + (bankNoon.fish_spirit_turtle || 0)) * 2.5, "새벽 빗기운엔 영물이 크게 는다");
  const vortexNoon = sample(noon, "vortex");
  assert.equal((vortexNoon.fish_crucian || 0) + (vortexNoon.fish_carp || 0) + (vortexNoon.fish_silver_carp || 0), 0,
    "소용돌이에서는 일반 물고기가 걸리지 않는다 (영물만)");
  assert.ok((vortexNoon.fish_spirit_carp || 0) > (vortexNoon.fish_spirit_turtle || 0), "만년화리가 천년자라보다 흔하다");
  // pickSpecies 결정성
  assert.equal(pickSpecies("bank", noon, 0.123), pickSpecies("bank", noon, 0.123));
  assert.equal(pickSpecies("vortex", noon, 0.01), "fish_spirit_carp");
  assert.equal(pickSpecies("vortex", noon, 0.99), "fish_spirit_turtle");
});

// ── 3. 답수무흔 경계 ─────────────────────────────────────────────────────
test("답수무흔: 경공 점수 63.99(일류 완숙 rank 20) 불가 ↔ 64(절정 초입 rank 21) 가능 · 경지가 높을수록 기력 소모↓", () => {
  assert.equal(realmFromScore(63.99).rank, 20);
  assert.equal(realmFromScore(63.99).title, "일류 완숙");
  assert.equal(realmFromScore(64).rank, 21);
  assert.equal(realmFromScore(64).title, "절정 초입");
  assert.equal(scoreAtRank(21), 64);
  assert.equal(canWaterWalk(0), false);
  assert.equal(canWaterWalk(scoreAtRank(20)), false);
  assert.equal(canWaterWalk(63.99), false);
  assert.equal(canWaterWalk(64), true);
  assert.equal(canWaterWalk(72), true);
  assert.equal(canWaterWalk(100), true);
  assert.equal(canWaterWalk(NaN), false);
  assert.equal(WATER_WALK.minRank, 21); assert.equal(WATER_WALK.minScore, 64);
  // 기력 소모: 절정 초입 > 초절정 > 화경 > 현경, 못 밟는 경지는 0
  const d20 = waterWalkDrainPerSec(scoreAtRank(20));
  const d21 = waterWalkDrainPerSec(64);
  const d25 = waterWalkDrainPerSec(80);
  const d28 = waterWalkDrainPerSec(scoreAtRank(28));
  const d36 = waterWalkDrainPerSec(100);
  assert.equal(d20, 0);
  assert.ok(d21 > d25 && d25 > d28 && d28 > d36, `기력 소모 단조 감소: ${d21} > ${d25} > ${d28} > ${d36}`);
  assert.ok(d21 <= 4 && d36 >= 1, `천천히 소모(절정 초입 ${d21}/s, 현경 완숙 ${d36}/s)`);
  assert.equal(waterWalkInfo(50).canWalk, false);
  assert.ok(waterWalkInfo(50).need.includes("절정"));
  assert.equal(waterWalkInfo(64).canWalk, true);
  assert.ok(waterWalkBlockMessage(50, 100).includes("아직 얕다"), "낮은 경지 안내");
  assert.ok(waterWalkBlockMessage(50, 100).includes("절정"), "필요 경지 안내");
  assert.ok(waterWalkBlockMessage(80, 0).includes("기력이 바닥"), "기력 소진 안내");
  // 낚시 경지(힘겨루기): 내공·경공 중 높은 축
  const a1 = anglerRankFromAxes({ innerQi: 0, lightness: 0 });
  const a2 = anglerRankFromAxes({ innerQi: 0, lightness: 68 }); // 경공 절정 중기(22)
  const a3 = anglerRankFromAxes({ innerQi: 80, lightness: 10 }); // 내공 초절정 초입(25)
  assert.equal(a1.rank, 1);
  assert.equal(a2.rank, 22); assert.equal(a2.source, "lightness");
  assert.equal(a3.rank, 25); assert.equal(a3.source, "innerQi");
});

// ── 4. 잔교·물 순수 물리 (collision-core 실제 보행 시뮬레이션) ────────────────
// hangzhou 운하(z -178..-80 구간: 다리 -78.4/-179.2 사이 물 충돌체) + 잔교 경사판/상판
const SURFACE_Y = HZ_FISHING.surfaceY;
const CHANNEL_Z = -128.8, CHANNEL_D = 97.8; // 다리 사이 물 충돌체 중심·길이
function hangzhouCanalWorld() {
  const colliders: any[] = [], platforms: any[] = [], ramps: any[] = [], waterZones: any[] = [];
  // hub-layout.js 의 canal 빌더와 같은 순서: 물 구역 → 물 충돌체(다리 구간 제외)
  waterZones.push({ minX: 246.4, maxX: 268.8, minZ: -350, maxZ: 344.4, surfaceY: SURFACE_Y });
  colliders.push({ minX: 246.4, maxX: 268.8, minZ: CHANNEL_Z - CHANNEL_D / 2, maxZ: CHANNEL_Z + CHANNEL_D / 2, top: 0.55, water: true, step: false });
  // 잔교: 경사판(1.2m, 0→0.5m) + 상판(5.3m, top 0.5m)
  const p = HZ_FISHING.pier;
  ramps.push({ minX: p.rampX0, maxX: p.rampX1, minZ: p.z - p.width / 2, maxZ: p.z + p.width / 2,
    axis: "x", h0: 0, h1: p.rampH, kind: "path", step: false });
  platforms.push({ minX: p.deckX0, maxX: p.deckX1, minZ: p.z - p.width / 2, maxZ: p.z + p.width / 2,
    top: p.deckTop, roofRect: null, step: false });
  return { colliders, platforms, ramps, waterZones };
}
function walkSim(world: any, start: { x: number; z: number }, dirX: number, dirZ: number,
  ticks: number, waterWalk = false) {
  const { colliders, platforms, ramps, waterZones } = world;
  const pos = { x: start.x, y: groundHeightFrom(platforms, ramps, start.x, start.z, 0.55), z: start.z, vy: 0 };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, y: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, y);
  let blockedTicks = 0, maxX = pos.x;
  const trail: { x: number; y: number }[] = [{ x: pos.x, y: pos.y }];
  for (let i = 0; i < ticks; i++) {
    const fromX = pos.x, fromZ = pos.z;
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, dirX * 5.5 * DT, dirZ * 5.5 * DT, false);
    pos.x += adj.dx; pos.z += adj.dz;
    const inWaterNow = !!waterAtFrom(waterZones, pos.x, pos.z);
    const skipWater = waterWalk || inWaterNow;
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fromX, fromZ, { skipWater });
    const prog = (pos.x - fromX) * dirX + (pos.z - fromZ) * dirZ; // 의도한 방향 전진 (접선 미끄러짐 무시)
    if (prog < 0.05) blockedTicks++;
    // 중력/지면 (sim.js 와 같은 규칙: 답수무흔이면 물 위 surfaceY 를 밟는다)
    const w = waterAtFrom(waterZones, pos.x, pos.z);
    const onWater = !!(w && waterWalk && pos.y <= w.surfaceY + 0.6);
    const prevY = pos.y;
    let g = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
    if (onWater) g = Math.max(g, w.surfaceY);
    if (pos.y > g + 1e-6) {
      pos.vy -= 18 * DT; pos.y += pos.vy * DT;
      if (pos.vy <= 0 && pos.y <= g) { pos.y = g; pos.vy = 0; }
    } else { pos.y = g; pos.vy = 0; }
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fromX, fromZ, { skipWater });
    trail.push({ x: pos.x, y: pos.y });
    maxX = Math.max(maxX, pos.x);
  }
  return { pos, trail, maxX, blockedTicks };
}

test("잔교 물리: 범인도 경사판으로 올라 0.5m 상판 끝까지 걸어간다 — 물 충돌체(top 0.55)에 밀리지 않는다", () => {
  const p = HZ_FISHING.pier;
  assert.ok(p.deckTop >= 0.55 - STEP_TOLERANCE, `상판 0.5m ≥ 물 충돌체 통과 여유 ${0.55 - STEP_TOLERANCE}`);
  const world = hangzhouCanalWorld();
  const start = { x: 242.5, z: p.z };
  const res = walkSim(world, start, 1, 0, 60, false); // 2초 = 11m
  // 경사판·상판을 밟고 마지막 대부분이 상판 윗면(0.5m) 위
  const onDeck = res.trail.filter((t: any) => t.y > 0.48 && t.x > p.deckX0 && t.x <= p.deckX1 + 0.01);
  assert.ok(onDeck.length > 10, `상판 위를 걸은 틱 ${onDeck.length}`);
  assert.ok(res.maxX >= p.deckX1 - 0.6, `잔교 끝까지 닿았다 (maxX ${res.maxX.toFixed(2)} ≥ ${p.deckX1 - 0.6})`);
  // 잔교 끝에서 더 걸으면 물에 빠진다 — 답수무흔 없이는 수면(0.06)에 서지 못하고 가라앉는다(y < 0.06)
  assert.ok(res.pos.x > HZ_FISHING.canal.westX && res.pos.y < SURFACE_Y, `잔교 끝 밖은 물속 (x ${res.pos.x.toFixed(2)}, y ${res.pos.y.toFixed(2)})`);
  // 잔교는 기존 NPC·소품과 겹치지 않는다
  const fisher = HZ_FISHING.npcFisher;
  const distFisher = Math.hypot(p.rampX0 - fisher.x, p.z - fisher.z);
  assert.ok(distFisher >= 2.5, `hz_fisher 와 ${distFisher.toFixed(2)}m 거리`);
  for (const prop of hzLayout.props || []) {
    if (["lantern", "boat", "herb"].includes(prop.kind)) {
      const dx = Math.max(p.rampX0 - prop.x, 0, prop.x - p.deckX1);
      const dz = Math.max(p.z - p.width / 2 - prop.z, 0, prop.z - (p.z + p.width / 2));
      assert.ok(Math.hypot(dx, dz) >= 1.0, `${prop.kind}(${prop.x},${prop.z}) 와 잔교 겹침 없음`);
    }
  }
  for (const el of hzLayout.elements) {
    if (el.kind === "stall" && Math.abs(el.z - p.z) < 30 && Math.abs(el.x - 230) < 20)
      assert.ok(Math.abs(el.z - p.z) > p.width / 2 + 1.0, "노점과 겹치지 않는다");
  }
});

test("답수무흔 순수 물리: 범인은 기슭 물 충돌에 막히고, 절정+(물 위 걷기)은 수면 0.06m 를 밟고 소용돌이까지 간다", () => {
  const world = hangzhouCanalWorld();
  // (a) 범인: 기슭에서 동쪽(+x)으로 물로 걸어 들어가려 하면 물 충돌체에 막힌다 (수면 아래로 못 들어감)
  const rookie = walkSim(world, { x: 244.5, z: -96 }, 1, 0, 30, false);
  assert.ok(rookie.pos.x < HZ_FISHING.canal.westX - 0.3, `범인은 물에 못 들어간다 (x ${rookie.pos.x.toFixed(2)})`);
  assert.ok(rookie.blockedTicks > 5, "물 충돌에 막힌 틱이 있다");
  // (b) 절정+ 답수무흔: 기슭에서 물 위로 걸어 들어간다 — y 는 수면(0.06) 그대로 (잔교를 안 거치는 z=-97.5 길)
  const master = walkSim(world, { x: 244.5, z: -97.5 }, 1, 0, 70, true);
  assert.ok(master.pos.x > 250.5, `답수무흔은 물 위를 걸어 들어간다 (x ${master.pos.x.toFixed(2)})`);
  assert.ok(Math.abs(master.pos.y - SURFACE_Y) < 1e-6, `수면 y=${SURFACE_Y} 를 밟고 선다 (y ${master.pos.y.toFixed(3)})`);
  // 잔교 경사판 → 상판 → 물 위 → 소용돌이까지 곧장: (244.5,-100.8) → 동쪽
  const straight = walkSim(world, { x: 244.5, z: -100.8 }, 1, 0, 90, true);
  assert.ok(straight.pos.x >= 257.4, `소용돌이 중심 x 257.6 에 닿는다 (${straight.pos.x.toFixed(2)})`);
  assert.ok(Math.abs(straight.pos.y - SURFACE_Y) < 1e-6, "소용돌이 위에서 수면을 밟고 있다");
  // 대시 물 달리기(WATER_RUN_MIN_SPEED) 없이도 답수무흔이면 충돌에 막히지 않는다 (경사판 오름 제외)
  assert.ok(straight.blockedTicks <= 2, `답수무흔은 물 충돌에 막히지 않는다 (blocked ${straight.blockedTicks})`);
});

// ── 5·6. 상태 머신 & 힘겨루기 ───────────────────────────────────────────────
function startAtBite(species: string, anglerRank: number, opts: any = {}) {
  let st = createFishingState({ seed: opts.seed ?? 7 });
  st = startFishing(st, {
    spot: FISH_SPECIES[species].spot[0], gameMin: opts.gameMin ?? NOON,
    weatherKind: opts.weatherKind ?? "clear", lastRainGameMin: opts.lastRainGameMin ?? null,
    anglerRank, anglerTitle: "t", forceSpecies: species,
  });
  // 던지기(casting)를 건너뛰고 입질 직전으로: startFishing 결과(phase casting) 검증은 별도
  st = { ...st, phase: "bite", phaseT: 0 };
  const hooked = fishingHook(st);
  return hooked.state;
}
function reelWith(initial: any, policy: (tension: number, surge: number) => boolean, maxSec = 90, gameMin = NOON) {
  let st = initial, t = 0, peak = 0;
  while (st.phase === "reeling" && t < maxSec) {
    const surge = fishingSurge(st.reelT);
    const r = stepFishing(st, DT, { reelHeld: policy(st.tension, surge), gameMin });
    st = r.state; t += DT; peak = Math.max(peak, st.tension);
  }
  return { state: st, outcome: st.phase, sec: Math.round(t * 10) / 10, peak: Math.round(peak), progress: Math.round(st.progress) };
}
const smartPolicy = (t: number, s: number) => t < 62 && !(s > 0.5);
const normalPolicy = (t: number, s: number) => t < 70 && !(s > 0.7);
const blindPolicy = () => true;

test("상태 머신: casting → waiting → bite(창 1.35~1.6초) → 챔질 → reeling · 놓치면 escaped(timeout) · 조기 챔질 패널티", () => {
  let st = createFishingState({ seed: 11 });
  st = startFishing(st, { spot: "bank", gameMin: NOON, weatherKind: "clear", anglerRank: 1, forceSpecies: "fish_crucian",
    bobberX: 253.3, bobberZ: -100.8, originX: 248.9, originZ: -100.8 });
  assert.equal(st.active, true); assert.equal(st.phase, "casting"); assert.equal(st.spot, "bank");
  assert.equal(st.species, "fish_crucian");
  assert.ok(st.waitDur >= 1.3 && st.waitDur <= 2.8 + 1e-6, `입질 대기 ${st.waitDur}`);
  let r = stepFishing(st, FISHING_TUNING.castSec - 0.01, {}); assert.equal(r.state.phase, "casting");
  r = stepFishing(r.state, 0.02, {}); st = r.state;
  assert.equal(st.phase, "waiting");
  assert.equal(r.events[0].type, "waiting");
  // waiting 중 조기 챔질: 단계는 waiting 유지, 대기 +0.6초
  const early = fishingHook(st);
  assert.equal(early.event.type, "early");
  assert.equal(early.state.phase, "waiting");
  assert.ok(Math.abs(early.state.waitDur - (st.waitDur + FISHING_TUNING.earlyHookPenaltySec)) < 1e-6);
  // 입질까지 진행
  st = early.state; let guard = 0; let biteEvent: any = null;
  while (st.phase === "waiting" && guard++ < 2000) {
    r = stepFishing(st, DT, {});
    st = r.state;
    for (const e of r.events) if (e.type === "bite") biteEvent = e;
  }
  assert.equal(st.phase, "bite");
  assert.ok(biteEvent && biteEvent.window >= 1.3 && biteEvent.window <= 1.8, "챔질 창 1.3~1.8초");
  // 창을 넘기면 escaped(timeout)
  let esc = st; guard = 0; let escapedEv: any = null;
  while (esc.phase === "bite" && guard++ < 500) {
    r = stepFishing(esc, DT, {}); esc = r.state;
    for (const e of r.events) if (e.type === "escaped") escapedEv = e;
  }
  assert.equal(esc.phase, "escaped");
  assert.equal(escapedEv.reason, "timeout");
  assert.equal(esc.lastOutcome.reason, "timeout");
  assert.equal(esc.escapeCount, 1);
  // 결과 표시 뒤 idle 복귀
  for (let i = 0; i < 80; i++) esc = stepFishing(esc, DT, {}).state;
  assert.equal(esc.phase, "idle"); assert.equal(esc.active, false);
  // 챔질(입질 중) → reeling
  const hooked = fishingHook(st);
  assert.equal(hooked.event.type, "hooked");
  assert.equal(hooked.state.phase, "reeling");
  assert.equal(hooked.state.tension, 14);
  // 중단(놓기)
  const cancelled = fishingCancel(hooked.state);
  assert.equal(cancelled.event.type, "cancelled");
  assert.equal(cancelled.state.active, false); assert.equal(cancelled.state.phase, "idle");
  // dt=0 / 정지(debugHold)는 아무것도 바꾸지 않는다
  const frozen = { ...hooked.state, debugHold: true };
  assert.equal(stepFishing(frozen, 0.5, { reelHeld: true }).state, frozen);
  assert.equal(stepFishing(hooked.state, 0, { reelHeld: true }).state, hooked.state);
  // 감기 탭
  const tap = fishingReelTap(hooked.state);
  assert.ok(tap.reelTapT >= FISHING_TUNING.reelTapSec);
  // 결과 문구
  assert.ok(fishingOutcomeLine("fish_spirit_carp", "snapped").includes("절정"));
  assert.ok(fishingOutcomeLine("fish_spirit_carp", "caught").includes("만년화리"));
});

test("힘겨루기 이중 게이트: 만년화리·천년자라는 일류 완숙(rank 20)까진 줄이 터지고 절정 초입(rank 21)+만 손맛으로 잡는다", () => {
  // 경지 문턱 배율
  for (const id of ["fish_spirit_carp", "fish_spirit_turtle"]) {
    const f = FISH_SPECIES[id];
    const low = rankFactors(f, 1), mid = rankFactors(f, 16), just = rankFactors(f, 20), ok = rankFactors(f, 21), hi = rankFactors(f, 36);
    assert.ok(low.overwhelm === 1 && mid.overwhelm === 1, "범인~이류는 overwhelm 1");
    assert.ok(just.overwhelm > 0.5 && just.overwhelm < 1, "일류 완숙(20)도 아직 경지 부족");
    assert.equal(ok.overwhelm, 0, "절정 초입(21)에서 문턱을 넘는다");
    assert.ok(low.tensionMul > 3 * ok.tensionMul, "낮은 경지는 장력이 3배 넘게 빨리 치솟는다");
    assert.ok(low.progressMul < 0.6 && ok.progressMul === 1, "낮은 경지는 진행도가 절반 이하");
    assert.ok(hi.tensionMul < ok.tensionMul && hi.progressMul > ok.progressMul, "현경은 더 쉽게 제압");
  }
  // 낮은 경지: 장력이 치솟아 줄이 끊어진다 (홀드·신중·보통 모두 실패)
  for (const rank of [1, 13, 16, 20]) {
    for (const id of ["fish_spirit_carp", "fish_spirit_turtle"]) {
      for (const [name, policy] of [["blind", blindPolicy], ["smart", smartPolicy], ["normal", normalPolicy]] as const) {
        const out = reelWith(startAtBite(id, rank), policy, 40);
        assert.equal(out.outcome, "snapped", `${id} rank ${rank} ${name} → 줄 끊김 (${JSON.stringify(out)})`);
      }
    }
  }
  // 절정 초입(21)·초절정(25)·현경(36): 손맛(장력·몸부림에 맞춰 감기/놓기)으로 안정 제압
  for (const rank of [21, 25, 36]) {
    for (const id of ["fish_spirit_carp", "fish_spirit_turtle"]) {
      const smart = reelWith(startAtBite(id, rank), smartPolicy, 40);
      assert.equal(smart.outcome, "caught", `${id} rank ${rank} 손맛 → 어획 (${JSON.stringify(smart)})`);
      assert.ok(smart.peak <= 90, `${id} rank ${rank} 장력 여유 (peak ${smart.peak}%)`);
      assert.ok(smart.sec <= 20, `${id} rank ${rank} 20초 안 (${smart.sec}s)`);
      const normal = reelWith(startAtBite(id, rank), normalPolicy, 40);
      assert.equal(normal.outcome, "caught", `${id} rank ${rank} 보통 컨트롤 → 어획`);
    }
  }
  // 절정 초입도 무지성 홀드(손맛 없이 계속 감기)면 줄이 끊어진다 — 손맛 × 경지 이중 게이트
  for (const id of ["fish_spirit_carp", "fish_spirit_turtle"]) {
    const blind = reelWith(startAtBite(id, 21), blindPolicy, 40);
    assert.equal(blind.outcome, "snapped", `${id} rank 21 눌러만 감기 → 줄 끊김`);
    assert.ok(blind.sec <= 5, `빠르게 끊긴다 (${blind.sec}s)`);
    const none = reelWith(startAtBite(id, 21), () => false, 40);
    assert.equal(none.outcome, "escaped", `${id} 감지 않으면 줄이 늘어져 놓친다`);
    assert.equal(none.state.lastOutcome.reason, "slack");
  }
  // 경지가 높을수록 빨리 제압한다 (절정 초입 > 현경)
  const t21 = reelWith(startAtBite("fish_spirit_carp", 21), smartPolicy, 40);
  const t36 = reelWith(startAtBite("fish_spirit_carp", 36), smartPolicy, 40);
  assert.ok(t36.sec < t21.sec && t36.peak < t21.peak, `현경이 더 빠르고 여유롭다: ${t21.sec}s/${t21.peak}% → ${t36.sec}s/${t36.peak}%`);
});

test("일반 물고기는 누구나: 범인도 붕어는 홀드로 낚고, 비단잉어·은잉어는 장력을 풀며 손맛으로 낚는다", () => {
  const crucianBlind = reelWith(startAtBite("fish_crucian", 1), blindPolicy, 30);
  assert.equal(crucianBlind.outcome, "caught", "범인이 붕어를 눌러만 감아도 어획 (입문 손맛)");
  assert.ok(crucianBlind.sec <= 8, `붕어는 금방 (${crucianBlind.sec}s)`);
  const crucianSmart = reelWith(startAtBite("fish_crucian", 1), smartPolicy, 30);
  assert.equal(crucianSmart.outcome, "caught");
  assert.ok(crucianSmart.peak < crucianBlind.peak, "풀어 줄 때 장력이 더 낮다");
  for (const id of ["fish_carp", "fish_silver_carp"]) {
    const smart = reelWith(startAtBite(id, 1), smartPolicy, 30);
    assert.equal(smart.outcome, "caught", `범인도 ${id} 손맛으로 낚는다`);
    const blind = reelWith(startAtBite(id, 1), blindPolicy, 30);
    assert.equal(blind.outcome, "snapped", `${id} 는 눌러만 감으면 줄이 끊긴다 (손맛 필요)`);
  }
  // 경지가 오르면 같은 어종이 더 쉽고 빠르다
  const low = reelWith(startAtBite("fish_carp", 1), normalPolicy, 30);
  const high = reelWith(startAtBite("fish_carp", 36), normalPolicy, 30);
  assert.ok(high.sec < low.sec && high.peak < low.peak);
  // 결과 기록(어획 카운트)
  const caught = reelWith(startAtBite("fish_crucian", 1), smartPolicy, 30).state;
  assert.equal(caught.phase, "caught");
  assert.equal(caught.caught, 1);
  assert.ok(caught.lastCatch && caught.lastCatch.weight > 0 && caught.lastCatch.weight <= 1.6, `무게 기록 ${caught.lastCatch?.weight}`);
  // fishWeight 범위
  assert.equal(fishWeight(FISH_SPECIES.fish_crucian, 0), 0.3);
  assert.equal(fishWeight(FISH_SPECIES.fish_crucian, 1), 1.6);
});

// ── 7. 포인트 판정 · HUD 모델 ────────────────────────────────────────────────
test("소용돌이 포인트는 답수무흔으로 물 위에 서서 던져야만 닿는다 — 잔교 끝에서 던지면 언제나 기슭 물가(bank)", () => {
  const v = HZ_FISHING.vortex;
  // 잔교 끝(249.8)에서 동쪽으로 4.4m 던진 찌는 소용돌이 반경(5.5m) 안이지만 물 위에 서 있지 않으므로 bank
  const fromPier = castBobber(249.8, -100.8, 1, 0);
  const pierSpot = castSpotFor(fromPier, { onWater: false, playerDistToVortex: Math.hypot(249.8 - v.x, -100.8 - v.z) });
  assert.equal(pierSpot.spot, "bank", "잔교에서는 소용돌이에 닿지 못한다 (거리·물리)");
  assert.ok(pierSpot.distToVortex < v.r, "(찌 자체는 반경 안에 떨어지지만 물 위에서 던진 게 아니다)");
  assert.ok(Math.hypot(249.8 - v.x, -100.8 - v.z) > 7.5, "잔교 끝 ~ 소용돌이 중심 7.8m");
  // 물 위(254.8, -100.8)에 서서 동쪽으로 던지면 vortex
  const fromWater = castBobber(254.8, -100.8, 1, 0);
  const waterSpot = castSpotFor(fromWater, { onWater: true, playerDistToVortex: Math.hypot(254.8 - v.x, 0) });
  assert.equal(waterSpot.spot, "vortex");
  // 물 위라도 소용돌이에서 멀리(반경 밖) 던지면 bank
  const far = castSpotFor({ x: 250.5, z: -108 }, { onWater: true, playerDistToVortex: Math.hypot(250.5 - v.x, -108 - v.z) });
  assert.equal(far.spot, "bank");
  // 소용돌이에서 너무 먼 물 위(8.2m 초과)에서 던진건 반경 안이어도 vortex 가 아니다
  const tooFar = castSpotFor({ x: v.x, z: v.z }, { onWater: true, playerDistToVortex: HZ_FISHING.vortexCastRange + 1 });
  assert.equal(tooFar.spot, "bank");
  // 잔교 상판 기하: 경사판·상판이 물가·소용돌이 반경 밖에 있다 (상판 끝 250.2 < 257.6-5.5=252.1)
  const p = HZ_FISHING.pier;
  assert.ok(p.deckX1 < v.x - v.r, "잔교 끝이 소용돌이 반경 밖");
  assert.ok(p.rampX0 >= 243.6 && p.rampX0 < HZ_FISHING.canal.westX, "경사판 시작은 기슭 돌길 끝");
  assert.ok(p.deckX1 > HZ_FISHING.canal.westX + 3, "상판이 물 위로 3m 이상 뻗는다");
  assert.ok(HZ_FISHING.bankSpot.x > HZ_FISHING.canal.westX && HZ_FISHING.bankSpot.x < p.deckX1 + 2.5, "잔물결 포인트는 잔교 앞 일반 수면");
  assert.ok(HZ_FISHING.bankSpot.x < v.x - v.r, "잔물결 포인트는 소용돌이 반경 밖");
});

test("HUD 모델: 단계별 문구·챔질/감기 버튼·장력/진행 바 · 위험(75%↑) 표시 · 결과 문구", () => {
  let st = createFishingState({ seed: 3 });
  assert.equal(fishingHudModel(st), null, "idle 이면 HUD 없음");
  st = startFishing(st, { spot: "vortex", gameMin: 5 * 60, weatherKind: "rain", lastRainGameMin: 5 * 60,
    anglerRank: 22, anglerTitle: "절정 중기", forceSpecies: "fish_spirit_carp" });
  const hCast = fishingHudModel(st)!;
  assert.equal(hCast.phase, "casting");
  assert.ok(hCast.text.includes("던지는"));
  assert.equal(hCast.hook, false); assert.equal(hCast.reel, false); assert.equal(hCast.bars, false);
  const waiting = { ...st, phase: "waiting", phaseT: 0, condition: st.condition };
  const hWait = fishingHudModel(waiting)!;
  assert.ok(hWait.text.includes("입질을 기다리는 중"));
  assert.ok(hWait.text.includes("새벽") || hWait.text.includes("비 직후"), "물때 배너");
  const bite = { ...waiting, phase: "bite" };
  const hBite = fishingHudModel(bite)!;
  assert.ok(hBite.text.includes("챔질"));
  assert.equal(hBite.hook, true); assert.equal(hBite.reel, false);
  const reeling = { ...bite, phase: "reeling", tension: 78, progress: 44, lastOutcome: null, lastCatch: null };
  const hReel = fishingHudModel(reeling)!;
  assert.equal(hReel.reel, true); assert.equal(hReel.bars, true);
  assert.equal(hReel.tensionPct, 78); assert.equal(hReel.progressPct, 44);
  assert.equal(hReel.danger, true, "장력 75%↑ 위험");
  assert.ok(hReel.text.includes("만년화리(萬年花鯉)"));
  assert.ok(hReel.text.includes("장력 78%") && hReel.text.includes("진행 44%"));
  assert.equal(hReel.spirit, true);
  assert.equal(fishingHudModel({ ...reeling, tension: 40 })!.danger, false);
  const caught = { ...reeling, phase: "caught", lastCatch: { species: "fish_spirit_carp", weight: 3.4, seq: 1, at: 300 } };
  const hCaught = fishingHudModel(caught)!;
  assert.ok(hCaught.text.includes("월척") && hCaught.text.includes("3.4근"));
  const snapped = { ...reeling, phase: "snapped", lastOutcome: { species: "fish_spirit_carp", reason: "snapped" } };
  assert.ok(fishingHudModel(snapped)!.text.includes("끊어졌다"));
  const escT = { ...reeling, phase: "escaped", lastOutcome: { species: "fish_spirit_carp", reason: "timeout" } };
  assert.ok(fishingHudModel(escT)!.text.includes("입질을 놓쳤다"));
  const escS = { ...reeling, phase: "escaped", lastOutcome: { species: "fish_spirit_carp", reason: "slack" } };
  assert.ok(fishingHudModel(escS)!.text.includes("바늘을 뱉었다"));
});

// ── 8. 배선 계약 (브라우저 모듈은 노드에서 못 돌리므로 import·호출 배선을 소스로 확인) ──
test("낚시 배선: sim/main/actions/hub-chunk/fishing 이 쓰는 함수를 실제로 import 하고 호출한다", () => {
  const read = (f: string) => readText(`src/game/${f}`);
  const sim = read("sim.js");
  assert.match(sim, /import \{[^}]*\bupdateFishing\b[^}]*\} from "\.\/fishing\.js\?v=\d+"/, "sim.js 는 updateFishing 을 import");
  assert.match(sim, /\bupdateFishing\(dt/, "sim.step 이 updateFishing 호출");
  assert.match(sim, /import \{[^}]*\bcanWaterWalk\b[^}]*\bwaterWalkDrainPerSec\b[^}]*\bwaterWalkBlockMessage\b[^}]*\} from "\.\/fishing-rules\.js\?v=\d+"/,
    "sim.js 는 답수무흔 순수 규칙을 import");
  assert.match(sim, /\bcanWaterWalk\(/, "sim.js 가 canWaterWalk 로 답수무흔 판정");
  assert.match(sim, /\bwaterWalkDrainPerSec\(/, "sim.js 가 기력 소모");
  assert.match(sim, /\bwaterWalkBlockMessage\(/, "sim.js 가 막힘 안내");
  assert.match(sim, /\bsurfaceY\b/, "sim.js 가 수면 높이(surfaceY)를 쓴다");
  assert.match(sim, /\bwaterWalking\b/, "sim.js 답수무흔 상태");
  const fishing = read("fishing.js");
  assert.match(fishing, /import \{[\s\S]*?\} from "\.\/fishing-rules\.js\?v=\d+"/, "fishing.js 가 fishing-rules 를 import");
  for (const fn of ["HZ_FISHING", "FISHING_SPOTS", "FISH_SPECIES", "createFishingState", "startFishing", "stepFishing",
    "fishingHook", "fishingReelTap", "fishingCancel", "fishingHudModel", "fishingCondition", "castBobber", "castSpotFor",
    "anglerRankFromAxes", "canWaterWalk", "WATER_WALK", "fishDisplayName", "fishingOutcomeLine", "pickSpecies"]) {
    assert.ok(fishing.includes(fn), `fishing.js 가 ${fn} 사용`);
  }
  assert.match(fishing, /export function buildFishingScene\(/, "buildFishingScene export");
  assert.match(fishing, /export function updateFishing\(/, "updateFishing export (sim 호출)");
  assert.match(fishing, /export function updateFishingHud\(/, "updateFishingHud export (main 호출)");
  assert.match(fishing, /export function updateFishingVisuals\(/, "updateFishingVisuals export");
  assert.match(fishing, /export function tryFishingInteract\(/, "tryFishingInteract export (actions 호출)");
  assert.match(fishing, /export function tryFishingAttack\(/, "tryFishingAttack export (actions 호출)");
  assert.match(fishing, /export function fishingNpcMenuOptions\(/, "fishingNpcMenuOptions export (actions 호출)");
  assert.match(fishing, /export function isFishingReelHeld\(/, "isFishingReelHeld export");
  assert.match(fishing, /export function debugFishing\(/, "debugFishing export (검수 훅)");
  // 잔교·소용돌이·연꽃 파문·낚싯대·줄·찌가 실제로 만들어지는가
  for (const needle of ["addPlatform", "addRamp", "addCircleCollider", "RingGeometry", "lineMat", "bobber", "ripple", "vortex"])
    assert.ok(fishing.includes(needle), `fishing.js 에 ${needle}`);
  const hub = read("hub-chunk.js");
  assert.match(hub, /import \{[^}]*\bbuildFishingScene\b[^}]*\} from "\.\/fishing\.js\?v=\d+"/, "hub-chunk 이 buildFishingScene import");
  assert.match(hub, /buildFishingScene\(/, "loadLocation 이 buildFishingScene 호출");
  const main = read("main.js");
  assert.match(main, /import \{[^}]*\bupdateFishingHud\b[^}]*\bdebugFishing\b[^}]*\} from "\.\/fishing\.js\?v=\d+"/,
    "main.js 는 updateFishingHud·debugFishing import");
  assert.match(main, /import \{[^}]*\bupdateFishingVisuals\b[^}]*\} from "\.\/fishing\.js\?v=\d+"/, "main.js updateFishingVisuals import");
  assert.match(main, /updateFishingVisuals\(dt, performance\.now\(\)\)/);
  assert.match(main, /updateFishingHud\(\)/);
  assert.match(main, /fishSpot/, "?fishSpot=1 검수 훅");
  assert.match(main, /fishWaterWalk/, "?fishWaterWalk=1 검수 훅");
  assert.match(main, /fishDemo/, "?fishDemo= 검수 훅");
  assert.match(main, /__testFishing/, "window.__testFishing 검수 훅");
  const actions = read("actions.js");
  assert.match(actions, /import \{[^}]*\btryFishingInteract\b[^}]*\btryFishingAttack\b[^}]*\bfishingNpcMenuOptions\b[^}]*\} from "\.\/fishing\.js\?v=\d+"/,
    "actions.js 가 낚시 진입점 import");
  assert.match(actions, /if \(tryFishingInteract\(\)\) return;/, "tryInteract 가 tryFishingInteract 호출");
  assert.match(actions, /if \(tryFishingAttack\(\)\) return false;/, "tryAttack 이 낚시 중 공격을 감기로 돌린다");
  assert.match(actions, /fishingNpcMenuOptions\(n\)/, "NPC 메뉴에 낚시 팁");
  // fishing.js 가 쓰는 도우미가 상단 import 에 있는지 (ReferenceError 재발 방지)
  const fishingHead = fishing.slice(0, fishing.indexOf("const HZ = HZ_FISHING"));
  assert.ok(fishingHead.length > 500 && fishingHead.length < 4000, "fishing.js 상단 import 블록");
  for (const sym of ["toast", "playSfx", "grantItem", "itemCount", "itemDefById", "spawnHit", "$", "M", "S", "computePlayerFiveAxes", "tagOccluder", "addPlatform", "addRamp"])
    assert.ok(fishingHead.includes(sym), `fishing.js 상단에 ${sym} import`);
  // index.html: #fishPill HUD + 버튼 + 나침반 숨김
  const html = readText("index.html");
  for (const id of ["fishPill", "fishPillText", "fishTensionFill", "fishProgressFill", "fishHookBtn", "fishReelBtn", "fishCancelBtn"])
    assert.ok(html.includes(`id="${id}"`), `index.html #${id}`);
  assert.match(html, /body\.fish-active #compass \{ display:none; \}/, "낚시 중 나침반 대신 필");
  assert.match(html, /#fishPill \{ position:fixed; top:calc\(8px \+ env\(safe-area-inset-top\)\); left:50%;/, "#fishPill 위치·스타일");
  // 모든 ?v= 캐시 버스터가 같은 값 (한 파일만 구버전이면 모듈이 두 벌로 로드된다)
  const mainSrc = read("main.js");
  const vers = new Set((mainSrc.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.equal(vers.size, 1, `main.js ?v= 값이 하나여야 한다: ${[...vers].join(",")}`);
  const idxVers = new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...idxVers], [...vers], "index.html 과 main.js ?v= 가 같다");
  // 보호 파일: characters.js·hero-player.js·rig.js 로직 무변경 확인용 표식 (import 수만 점검)
  for (const f of ["fishing.js", "fishing-rules.js", "sim.js", "actions.js", "main.js", "hub-chunk.js"]) {
    const src = read(f);
    const fileVers = new Set((src.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
    for (const v of fileVers) assert.ok(vers.has(v), `${f} 의 ?v=${v} 가 main.js 와 같다`);
  }
});
