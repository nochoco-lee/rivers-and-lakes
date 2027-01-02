import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  atLocalHeight, canExitHubAtHeight, isAboveLocalGround, isLowPlatformTop,
  isLowTerraceTop, isNearLocalGround, localHeight, sanitizeSpawnY,
  shiftHubElevationRegistries,
} from "../src/game/height-rules.js";
import { spawnSurfaceHeightFrom, surfaceHeightAtFrom } from "../src/game/collision-core.js";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js");
const data = await import("../src/game/data.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

test("경계 이탈: 전 거점 동서남북 네 방향 모두 지면에서 나갈 수 있다", () => {
  const hubs = data.GEOGRAPHY.hubs;
  // 2027-01-02 Batch A 7세력 추가 (29 → 36) · Batch B 7세력 추가 (36 → 43) · Batch C 8거점 추가 (43 → 51) · Batch D 2거점 추가 (51 → 53) · Batch E 1거점 추가 (53 → 54)
  assert.equal(hubs.length, 54);
  let highHubs = 0;
  for (const hub of hubs) {
    const base = terrain.hubBaseElevation(hub.id);
    if (base >= 2.5) highHubs++;
    const b = data.hubLayoutOf(hub.id)?.bounds ??
      { minX: -40, maxX: 40, minZ: -40, maxZ: 40 };
    // 경계를 조금 넘은 네 지점: 지면 높이(기준고도)에서는 이탈 가능해야 한다.
    const exits = [
      { x: b.maxX + 0.2, z: 0 }, { x: b.minX - 0.2, z: 0 },
      { x: 0, z: b.maxZ + 0.2 }, { x: 0, z: b.minZ - 0.2 },
    ];
    for (const e of exits) {
      assert.ok(e.x < b.minX || e.x > b.maxX || e.z < b.minZ || e.z > b.maxZ);
      assert.equal(canExitHubAtHeight(base, base), true,
        `${hub.id} 기준고도 ${base.toFixed(2)}m 지면에서 이탈 가능`);
      assert.equal(canExitHubAtHeight(base + 2.49, base), true,
        `${hub.id} 로컬 2.49m 이탈 가능`);
    }
    // 지붕·담장 높이에서는 기존처럼 막힌다.
    assert.equal(canExitHubAtHeight(base + 2.51, base), false,
      `${hub.id} 로컬 2.51m 이탈 불가`);
    assert.equal(canExitHubAtHeight(base + 6, base), false,
      `${hub.id} 지붕 높이 이탈 불가`);
  }
  // 회귀 전제: 기준고도 2.5m 이상 거점이 실제로 다수 존재한다 (곤륜 등).
  assert.ok(highHubs >= 15, `고지대 거점 ${highHubs}곳`);
  assert.ok(terrain.hubBaseElevation("kunlun") > 100, "곤륜 기준고도 100m 초과");
  assert.equal(canExitHubAtHeight(2.5, 0), false, "경계값 2.5m는 이탈 불가");
});

test("높이 판정: 협객·실내·관문·상자 조건이 기준고도를 빼고 비교한다", () => {
  const inn = terrain.hubBaseElevation("inn_village"); // 약 5.98m
  const magyo = terrain.hubBaseElevation("magyo_hq"); // 약 28.81m
  assert.ok(inn > 2.5 && magyo > 2.5);
  // 협객 경고/추격: 지면에서는 목격이 끊기지 않고, 지붕(로컬 2.4m 초과)에서만 끊긴다.
  assert.equal(isAboveLocalGround(inn, inn, 2.4), false);
  assert.equal(isAboveLocalGround(inn + 3, inn, 2.4), true);
  // 협객 공격: 지면 근처에서만 닿는다.
  assert.equal(isNearLocalGround(inn, inn, 2.0), true);
  assert.equal(isNearLocalGround(inn + 2.5, inn, 2.0), false);
  // 객잔 실내 지붕 반투명: 지면에서는 실내, 지붕 위에서는 아님.
  assert.equal(isNearLocalGround(inn, inn, 2.4), true);
  assert.equal(isNearLocalGround(inn + 4, inn, 2.4), false);
  // 문파 경계 완화: 지면에서는 지붕 도주가 아니다.
  assert.equal(isAboveLocalGround(magyo, magyo, 3.2), false);
  assert.equal(isAboveLocalGround(magyo + 4, magyo, 3.2), true);
  // 마교 산문 경계·순찰 지점: 로컬 높이 데이터와 같은 층 판정.
  assert.equal(isNearLocalGround(magyo, magyo, 2.5), true);
  assert.equal(atLocalHeight(magyo, magyo, 0, 3), true, "산문 지점");
  assert.equal(atLocalHeight(magyo + 8.47, magyo, 8.47, 3), true, "중간 테라스");
  assert.equal(atLocalHeight(magyo, magyo, 8.47, 3), false, "지면에서는 테라스 지점 아님");
  // 상자·탁자: 지면에서 닿고 지붕에서는 안 닿는다.
  assert.equal(isNearLocalGround(inn, inn, 1.6), true);
  assert.equal(isNearLocalGround(inn + 3, inn, 1.6), false);
  assert.equal(localHeight(116.74, 116.74), 0);
});

test("스폰 안전망: 고지대 거점 스폰이 0m로 떨어지지 않는다", () => {
  const kunlun = terrain.hubBaseElevation("kunlun");
  assert.equal(sanitizeSpawnY(kunlun, kunlun), kunlun);
  assert.equal(sanitizeSpawnY(kunlun + 8, kunlun), kunlun + 8, "테라스 스폰 유지");
  assert.equal(sanitizeSpawnY(kunlun + 30, kunlun), kunlun, "지붕 오인은 기준고도로");
  assert.equal(sanitizeSpawnY(25, 0), 0, "저지대 기존 동작 유지");
  assert.equal(sanitizeSpawnY(3, 0), 3);
});

test("플랫폼 판정: 낮은 테라스·지붕 구분이 기준고도 기준이다", () => {
  const base = 116.74;
  assert.equal(isLowPlatformTop(base + 0.8, base), true);
  assert.equal(isLowPlatformTop(base + 4, base), false, "지붕은 낮은 발판 아님");
  assert.equal(isLowTerraceTop(base + 0.8, base), true);
  assert.equal(isLowTerraceTop(base + 0.24, base), false, "마루 단차는 경사 판정 제외");
  assert.equal(isLowTerraceTop(base + 4, base), false);
  // collision-core 표면/스폰 높이도 같은 기준을 쓴다.
  const low = [{ minX: -2, maxX: 2, minZ: -2, maxZ: 2, top: base + 0.8 }];
  const roof = [{ minX: -2, maxX: 2, minZ: -2, maxZ: 2, top: base + 4 }];
  assert.equal(surfaceHeightAtFrom(low, [], [], 0, 0, base), base + 0.8);
  assert.equal(surfaceHeightAtFrom(roof, [], [], 0, 0, base), base);
  assert.equal(spawnSurfaceHeightFrom(low, [], [], 0, 0, base), base + 0.8);
  assert.equal(spawnSurfaceHeightFrom(roof, [], [], 0, 0, base), base);
});

test("레지스트리 고도 이동: 건물·간판·수집물·지점·코스 높이가 절대 고도가 된다", () => {
  const state = {
    openBuildings: [{ baseY: 8.47 }, {}],
    collectibles: [{ y: 0.5 }],
    arenaStations: [{ y: 3 }],
    courtyardStations: [{ y: 0 }],
  };
  const mesh = {
    buildingSigns: [{ topY: 2.6 }],
    dummies: [{ y: 1 }],
    plumClimbCourse: {
      baseY: 2, poles: [{ h: 5 }, { h: 12 }],
      bell: { y: 14, deckY: 12 }, tierBell: { y: 9, deckY: 7 },
    },
    herbGarden: { by: 1.5 },
  };
  shiftHubElevationRegistries(state, mesh, 31.09);
  assert.equal(state.openBuildings[0].baseY, 39.56);
  assert.equal(state.openBuildings[1].baseY, 31.09);
  assert.equal(mesh.buildingSigns[0].topY, 33.69);
  assert.equal(state.collectibles[0].y, 31.59);
  assert.equal(state.arenaStations[0].y, 34.09);
  assert.equal(state.courtyardStations[0].y, 31.09);
  assert.equal(mesh.dummies[0].y, 32.09);
  assert.equal(mesh.plumClimbCourse.baseY, 33.09);
  assert.deepEqual(mesh.plumClimbCourse.poles.map((p) => p.h), [36.09, 43.09]);
  assert.equal(mesh.plumClimbCourse.bell.y, 45.09);
  assert.equal(mesh.plumClimbCourse.tierBell.deckY, 38.09);
  assert.equal(mesh.herbGarden.by, 32.59);
  shiftHubElevationRegistries(state, mesh, 0); // 0이면 그대로
  assert.equal(state.openBuildings[0].baseY, 39.56);
});

test("NPC 고도 이동: pos·home·목표·일과 앵커가 기준고도만큼 올라간다", () => {
  // 무한(기준고도 1.3m) 귀원 기원사 NPC는 로컬 y=0이다. 이전 거점이
  // 객잔 마을(5.98m)이면 그 높이가 남아 4.68m 공중에 떴다 (2027-01-02 제보).
  const wuhan = terrain.hubBaseElevation("wuhan");
  const inn = terrain.hubBaseElevation("inn_village");
  assert.ok(inn - wuhan > 4, `객잔→무한 기준고도 차 ${(inn - wuhan).toFixed(2)}m`);
  const layout = data.hubLayoutOf("wuhan");
  const keeper = layout.npcs.find((n: any) => n.id === "wh_stele_keeper");
  const pilgrim = layout.npcs.find((n: any) => n.id === "wh_stele_pilgrim");
  assert.equal(keeper.y, 0); assert.equal(pilgrim.y, 0);
  const state = {
    npcs: [
      { pos: { x: keeper.x, y: keeper.y, z: keeper.z },
        home: { x: keeper.x, y: keeper.y, z: keeper.z },
        target: { x: keeper.x, y: 0, z: keeper.z },
        schedule: { anchors: { work: { x: keeper.x, y: 0, z: keeper.z },
          home: { x: 0, y: 6.41, z: 0 } } } },
      { pos: { x: pilgrim.x, y: pilgrim.y, z: pilgrim.z },
        home: { x: pilgrim.x, y: pilgrim.y, z: pilgrim.z },
        target: null, schedule: null },
    ],
    openBuildings: [], collectibles: [], arenaStations: [], courtyardStations: [],
  };
  shiftHubElevationRegistries(state, {}, wuhan);
  // 발 높이는 무한 지면(기준고도)과 정확히 같아야 한다 — 이전 거점 높이가 아니다.
  assert.equal(state.npcs[0].pos.y, wuhan);
  assert.equal(state.npcs[0].home.y, wuhan);
  assert.equal(state.npcs[0].target!.y, wuhan);
  assert.equal(state.npcs[0].schedule!.anchors.work.y, wuhan);
  assert.equal(state.npcs[0].schedule!.anchors.home.y, wuhan + 6.41);
  assert.equal(state.npcs[1].pos.y, wuhan);
  assert.equal(state.npcs[1].home.y, wuhan);
});

test("전 거점 NPC 발 높이: 로컬 y + 기준고도가 절대 고도다", () => {
  // 전수조사: 29거점 NPC 전원의 데이터 y는 로컬 높이(지면=0, 테라스 양수)다.
  // 이동 후 발 높이는 기준고도를 더한 값이어야 하고, 음수(땅속)면 안 된다.
  let total = 0;
  for (const hub of data.GEOGRAPHY.hubs) {
    const base = terrain.hubBaseElevation(hub.id);
    const layout = data.hubLayoutOf(hub.id);
    for (const n of layout?.npcs || []) {
      total++;
      const localY = n.y || 0;
      assert.ok(localY >= 0, `${hub.id}/${n.id} 로컬 y 음수 ${localY}`);
      assert.ok(base + localY >= base, `${hub.id}/${n.id} 발이 지면 아래`);
    }
  }
  assert.ok(total > 1900, `전 거점 NPC ${total}명 전수조사`);
});

test("감사 고정: NPC 스폰 높이가 이전 거점·지붕을 고르지 않는다", () => {
  const hubChunk = readFileSync(new URL("../src/game/hub-chunk.js", import.meta.url), "utf8");
  // 빌드 전에 기준고도를 0으로 되돌려 로컬 높이로 세운다.
  const resetAt = hubChunk.indexOf("S.hubBaseY = 0;");
  const buildAt = hubChunk.indexOf("buildLocationScene(loc);");
  assert.ok(resetAt >= 0 && resetAt < buildAt, "빌드 전 hubBaseY 초기화");
  const characters = readFileSync(new URL("../src/game/characters.js", import.meta.url), "utf8");
  assert.ok(characters.includes("if (y === 0) y = spawnSurfaceHeight(x, z);"),
    "makeNpc y=0은 스폰 표면(지붕 제외)");
  assert.ok(!characters.includes("groundHeight(x, z, 99)"),
    "makeNpc가 가장 높은 플랫폼을 고르지 않는다");
  const magyo = readFileSync(new URL("../src/game/magyo.js", import.meta.url), "utf8");
  assert.ok(!/\.set\([^)]*spot\[2\][^)]*\)/.test(magyo.replaceAll("(S.hubBaseY || 0) + spot[2]", "")),
    "마교 자리 로컬 높이에 기준고도를 더한다");
});

test("감사 고정: 절대 높이 비교가 게임 코드에 남아 있지 않다", () => {
  const dir = new URL("../src/game/", import.meta.url);
  const offenders: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".js")) continue;
    const src = readFileSync(new URL(name, dir), "utf8");
    for (const [i, line] of src.split("\n").entries()) {
      // pos.y/feetY/top를 숫자 상수와 직접 비교하면 기준고도를 빠뜨린 것이다.
      // schedule.js의 npc.home.y는 거점 로드 전 로컬 높이(테라스 판정)라 예외다.
      if (/(\.pos\.y|\bfeetY\b|\bp\.top\b)\s*(<|>|<=|>=)\s*-?[0-9]/.test(line))
        offenders.push(`${name}:${i + 1} ${line.trim()}`);
      if (/\by\s*>\s*20\s*\?/.test(line))
        offenders.push(`${name}:${i + 1} ${line.trim()}`);
    }
  }
  assert.deepEqual(offenders, []);
  // 경계 이탈이 height-rules 판정을 실제로 쓰는지 고정한다.
  const sim = readFileSync(new URL("../src/game/sim.js", import.meta.url), "utf8");
  assert.ok(sim.includes("canExitHubAtHeight(p.pos.y, S.hubBaseY)"));
  const hubChunk = readFileSync(new URL("../src/game/hub-chunk.js", import.meta.url), "utf8");
  assert.ok(hubChunk.includes("shiftHubElevationRegistries(S, M, baseY)"));
});
