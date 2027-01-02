// tests/roadside-inn-grounding.test.ts — 길가 객잔·폐사찰 지면 접지 + 상주 NPC 지면 높이
// 2027-01-01 사용자 제보(04-mobile-390x844-road-and-ambush.png): 야외 지형이 2~15m 인데
// 건물을 gy(0m)에 세워 지붕만 땅에 반쯤 묻혔고, 상주 NPC 는 지붕 위에 서 있었다.
// 원인: ① wilderness.js 가 siteGround 대신 gy 로 building()/registerRoadsideInn()
//       ② wilderness.js 가 siteForChunk 의 경사·평탄 패드 판정 없이 따로 siteKind 결정
//       ③ roadside-inn.js 가 NPC·앵커·착석 높이를 0 으로 둠 (makeNpc y===0 자동 99 가 지붕을 고름)
//       ④ road-events.js 가 groundHeight(..., 99) 로 가장 높은 플랫폼(지붕)을 고름
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { groundHeightFrom } from "../src/game/collision-core.js";
// @ts-ignore — 순수 규칙 미러 (THREE/DOM 없음)
import { roadsideStaffPlan } from "../src/core/roadside-inn.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js");
const data = await import("../src/game/data.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

test("wilderness.js: 건물·등롱·부지 등록이 siteGround(siteAtWorldChunk 평탄 패드)를 쓴다", () => {
  const wild = read("../src/game/wilderness.js");
  // siteForChunk 와 같은 판정(기울기<0.8·평탄 패드·물가 제외)으로만 부지를 세운다
  assert.match(wild, /const chunkSite = siteAtWorldChunk\(cx, cz\);/);
  assert.match(wild, /let siteKind = chunkSite \? chunkSite\.kind : null;/);
  assert.match(wild, /const siteX = chunkSite \? chunkSite\.x - originX : lx - 10;/);
  assert.match(wild, /const siteGround = siteKind \? groundAt\(siteX, siteZ\) : 0;/);
  assert.ok(!/roadsideSiteKind\(/.test(wild), "따로 판정하던 roadsideSiteKind 호출 제거 — siteAtWorldChunk 단일 기준");
  // 길가 객잔·폐사찰 모두 gy(0) 가 아니라 siteGround 로 세운다
  assert.match(wild, /building\(siteX, siteZ, ROADSIDE_INN_SIZE\.w, ROADSIDE_INN_SIZE\.d,\s*ROADSIDE_INN_SIZE\.h, siteGround, 0xe8dcc0, 0x4a4a55, "길가 객잔"/);
  assert.match(wild, /building\(siteX, siteZ, ROADSIDE_SHRINE_SIZE\.w, ROADSIDE_SHRINE_SIZE\.d,\s*ROADSIDE_SHRINE_SIZE\.h, siteGround, 0xd8c8b0, 0x7a4a3a, "폐사찰"/);
  assert.ok(!/ROADSIDE_INN_SIZE\.h, gy,/.test(wild), "길가 객잔 gy(0) 제거");
  assert.ok(!/ROADSIDE_SHRINE_SIZE\.h, gy,/.test(wild), "폐사찰 gy(0) 제거");
  // 부지 등록에 지면 높이(siteGround)와 종류(kind)를 넘긴다 (2027-01-02: 민가·폐사찰까지 부지 등록)
  assert.match(wild, /registerRoadsideInn\(cx, cz, siteX, siteZ,\s*siteX \+ originX, siteZ \+ originZ, siteGround, "inn"\)/);
  assert.match(wild, /registerRoadsideInn\(cx, cz, siteX, siteZ,\s*siteX \+ originX, siteZ \+ originZ, siteGround, "shrine"\)/);
  assert.match(wild, /registerRoadsideInn\(cx, cz, siteX, siteZ,\s*siteX \+ originX, siteZ \+ originZ, siteGround, "cottage"\)/);
  // 시골 민가: 초가/기와 민가 + 문가 등불 1개 + 마당(울타리·장독·나무더미·연기)
  assert.match(wild, /building\(siteX, siteZ, ROADSIDE_COTTAGE_SIZE\.w, ROADSIDE_COTTAGE_SIZE\.d,\s*ROADSIDE_COTTAGE_SIZE\.h, siteGround, wallC, roofC, "민가", \{ ao: false, singleDoorLamp: true \}\)/);
  assert.match(wild, /buildCottageYard\(siteX, siteZ, siteGround, ROADSIDE_COTTAGE_SIZE\.w, ROADSIDE_COTTAGE_SIZE\.d,/);
  // 경사 밴드에이드 제거 — 모든 유효 부지에 4방향 8등롱, 각 등롱은 제 지면(groundAt)에 선다
  assert.ok(!/Math\.abs\(siteGround - gy\) < 5/.test(wild), "밴드에이드 경사 가드 제거");
  assert.match(wild, /for \(const b of roadsideInnBeaconPlan\(siteX, siteZ\)\) \{/);
  assert.match(wild, /lanternAt\(bx, bz, groundAt\(bx, bz\)\)/);
});

test("roadside-inn.js: 상주 NPC·앵커·착석·숙박이 site.y 를 쓰고, site.y=5.5 면 모두 5.5 (0 아님)", () => {
  const inn = read("../src/game/roadside-inn.js");
  assert.match(inn, /export function registerRoadsideInn\(cx, cz, x, z, worldX, worldZ, y = 0, kind = "inn"\)/);
  assert.match(inn, /const site = \{ id, kind, cx, cz, x, z, worldX, worldZ, y, name, staffSpawned: false \};\s*\n\s*S\.roadsideSites\.push\(site\);/);
  assert.match(inn, /const siteY = site\.y \?\? 0;/);
  // makeNpc 의 y===0 자동 지면(99)을 피해 siteY 를 직접 넘기고 pos/home/mesh 를 siteY 로 맞춘다
  assert.match(inn, /makeNpc\(`\$\{site\.id\}_\$\{def\.suffix\}`, def\.name, def\.pos\.x, def\.pos\.z,\s*def\.color, def\.line, "commoner", siteY > 0 \? siteY : 0\.001\)/);
  assert.match(inn, /npc\.pos\.y = siteY; npc\.home\.y = siteY; npc\.mesh\.group\.position\.y = siteY;/);
  assert.match(inn, /npc\.pos\.set\(rest\.x, siteY, rest\.z\)/);
  // 착석·숙박·운기조식 자리도 site.y (예전 0 → 땅속)
  assert.match(inn, /p\.pos\.set\(s\.x, site\.y \?\? 0, s\.z\)/);
  assert.match(inn, /p\.pos\.set\(site\.x \+ spot\.x, site\.y \?\? 0, site\.z \+ spot\.z\)/);

  // 상승 지면(5.5m) 부지: 상주 3명의 스폰 자리와 모든 일과 앵커가 5.5 여야 한다
  const plan = roadsideStaffPlan({ id: "roadside_inn_178_-45", name: "청풍객잔", x: -20, z: 12, y: 5.5 });
  assert.equal(plan.length, 3);
  const keys = ["work", "rest", "home", "leisure", "nightlife", "patrol"];
  for (const def of plan) {
    assert.equal(def.pos.y, 5.5, `${def.suffix} 스폰 y`);
    assert.ok(def.pos.y !== 0, "0(지붕·땅속) 아님");
    for (const key of keys) {
      assert.equal(def.anchors[key].y, 5.5, `${def.suffix}.anchors.${key}.y`);
      assert.ok(def.anchors[key].y !== 0);
    }
  }
  // 하위 호환: y 생략 시 0
  const legacy = roadsideStaffPlan({ id: "roadside_inn_1_2", x: 0, z: 0 });
  assert.ok(legacy.every((d: any) => d.pos.y === 0 && d.anchors.work.y === 0));
});

test("야외 부지 실측: 모든 길가 객잔·폐사찰이 평탄 패드 위 지형 높이와 일치 (틀린 높이 0)", () => {
  const siteKeys = new Set<string>();
  const sampled: any[] = [];
  const scanArea = (cx0: number, cx1: number, cz0: number, cz1: number, step = 1) => {
    for (let cx = cx0; cx <= cx1; cx += step)
      for (let cz = cz0; cz <= cz1; cz += step) {
        const site = terrain.siteAtWorldChunk(cx, cz);
        if (!site) continue;
        const key = `${cx},${cz}`;
        if (siteKeys.has(key)) continue;
        siteKeys.add(key);
        sampled.push({ cx, cz, ...site });
      }
  };
  // 중원·소림·낙양·성도·무당·서안·항주 주변(고도 2~30m)을 촘촘히, 전 중국을 성기게 훑는다
  for (const hubId of ["luoyang", "shaolin", "chengdu", "wudang", "xian", "hangzhou"]) {
    const hw = data.hubWorldPos(hubId);
    if (!hw) continue;
    scanArea(Math.floor((hw.x - 720) / 36), Math.floor((hw.x + 720) / 36),
      Math.floor((hw.z - 720) / 36), Math.floor((hw.z + 720) / 36), 1);
  }
  scanArea(-180, 320, -150, 150, 3); // 중원·산동·강남 광역
  assert.ok(sampled.length >= 100, `표본 부지 ${sampled.length}곳`);
  const inns = sampled.filter((s) => s.kind === "inn");
  const shrines = sampled.filter((s) => s.kind === "shrine");
  assert.ok(inns.length >= 40 && shrines.length >= 40, `객잔 ${inns.length}·폐사찰 ${shrines.length}`);

  let elevated = 0;
  for (const s of sampled) {
    const ground = terrain.wildTerrainHeight(s.x, s.z);
    // 1) 패드 중심: 건물 baseY = 지형 높이와 0.1m 이내로 정확히 일치
    assert.ok(Math.abs(ground - s.base) <= 0.1, `부지 중심 지형-패드 ${s.kind} (${s.x},${s.z})`);
    assert.ok(s.base >= 0.59, `부지 지면 ${s.base} — 야외 지형 바닥(0.6m) 아래인 0 은 없다`);
    if (ground > 2) elevated++;
    if (s.kind === "inn" && s.cx === 178 && s.cz === -45) {
      // 사용자 제보 04 왼쪽(낙양 관도 옆) 바로 그 객잔 — 예전 gy=0 에 묻혔던 자리
      assert.ok(Math.abs(s.base - 4.91) < 0.2, `제보 자리 지면 ${s.base}`);
    }
    // 2) 발자국(객잔 11x8·폐사찰 8.5x6)과 문 앞 계단까지 평탄 — 발자국 어디서나 base 와 0.1m 이내
    const hw = s.hw, hd = s.hd;
    for (const [dx, dz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, hd + 1.4], [0, -hd], [-hw, 0], [hw, 0]]) {
      const h = terrain.wildTerrainHeight(s.x + dx, s.z + dz);
      assert.ok(Math.abs(h - s.base) <= 0.1,
        `평탄 패드 ${s.kind} (${s.x},${s.z}) offset ${dx},${dz}: ${h.toFixed(2)} vs ${s.base.toFixed(2)}`);
    }
    // 3) 주변 30m 지형 기울기 < 0.8 (siteForChunk 의 경사 판정)
    const cb = terrain.corridorBaseHeight(s.x, s.z);
    let tilt = 0;
    for (let a = 0; a < 8; a++) {
      const ang = a * Math.PI / 4;
      tilt = Math.max(tilt, Math.abs(terrain.corridorBaseHeight(s.x + Math.cos(ang) * 30,
        s.z + Math.sin(ang) * 30) - cb));
    }
    assert.ok(tilt < 0.8, `부지 경사 ${s.kind} (${s.x},${s.z}) tilt ${tilt.toFixed(2)}`);
  }
  assert.ok(elevated >= 300, `지면 2m 초과 부지 ${elevated}/${sampled.length} (0m 아님)`);
  assert.equal(sampled.filter((s) => s.base <= 0).length, 0, "지면 0 이하 부지 0")

  // 4) 상승 지면 객잔에서 건물 플랫폼(마루 0.24·지붕 3.8+0.34~1.02)을 세웠을 때 상주 NPC 발끝 높이
  //    (siteY+0.55)는 지붕이 아니라 마루(siteY+0.24)를 고른다 — 지붕 위 금지
  for (const s of inns.slice(0, 60)) {
    const siteY = s.base, w = 11, d = 8, h = 3.8;
    const floor = { minX: s.x - w / 2, maxX: s.x + w / 2, minZ: s.z - d / 2, maxZ: s.z + d / 2,
      top: siteY + 0.24, step: true };
    const roof = { minX: s.x - (w + 0.7) / 2, maxX: s.x + (w + 0.7) / 2,
      minZ: s.z - (d + 1.1) / 2, maxZ: s.z + (d + 1.1) / 2, top: siteY + h + 0.34 };
    for (const [ox, oz] of [[-2.4, -3.35], [1.8, 0.9], [2.2, 0.4]]) {
      const x = s.x + ox, z = s.z + oz;
      const feet = groundHeightFrom([floor, roof], [], x, z, siteY + 0.55, siteY);
      assert.ok(Math.abs(feet - (siteY + 0.24)) < 1e-6, `상주 NPC 발높이 ${feet} (마루 ${siteY + 0.24}, 지붕 ${siteY + h + 0.34})`);
      assert.ok(Math.abs(feet - (siteY + h + 0.34)) > 1, "지붕 높이 아님");
    }
    // 예전처럼 99(발끝 제한 없음)를 주면 지붕을 골랐음을 확인 — 위험 조건의 재현
    const roofPick = groundHeightFrom([floor, roof], [], s.x, s.z, 99, siteY);
    assert.ok(Math.abs(roofPick - (siteY + h + 0.34)) < 1e-6, "99 는 지붕 플랫폼을 고른다");
  }
});

test("road-events.js: groundHeight(..., 99) 제거 — 도로 사건 NPC 가 객잔 지붕에 올라가지 않는다", () => {
  const rev = read("../src/game/road-events.js");
  const code = rev.replace(/\/\/[^\n]*/g, ""); // 주석 제외한 실제 코드만
  assert.equal(/groundHeight\([^)]*,\s*99\s*\)/.test(code), false, "groundHeight(...,99) 0건");
  assert.ok(!/makeNpc\([^)]*,\s*0\)/.test(code.slice(code.indexOf("function spawnMeshes"), code.indexOf("function detachMeshes"))),
    "길 위 사건 makeNpc 에 y=0 자동(99) 지면을 맡기지 않는다");
  assert.match(rev, /function roadSurfaceY\(x, z\) \{/);
  assert.match(rev, /const base = w && Number\.isFinite\(w\.worldX0\) && Number\.isFinite\(w\.worldZ0\)\s*\n?\s*\? wildTerrainHeight\(x \+ w\.worldX0, z \+ w\.worldZ0\) : 0;/);
  assert.match(rev, /return groundHeight\(x, z, base \+ 0\.55\);/);
  assert.match(rev, /npc\.pos\.y = npc\.home\.y = roadSurfaceY\(at\.x, at\.z\);/);
  assert.match(rev, /npc\.pos\.y = roadSurfaceY\(at\.x, at\.z\);/);
  assert.match(rev, /g\.position\.set\(c\.x, roadSurfaceY\(c\.x, c\.z\), c\.z\)/);
  // 같은 자리 지붕 플랫폼: 지형+0.55 발끝은 지붕을 밟지 않고, 99 는 밟는다
  const terrainY = 5.5;
  const roof = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, top: terrainY + 3.8 + 0.34 };
  assert.equal(groundHeightFrom([roof], [], 0, 0, terrainY + 0.55, terrainY), terrainY);
  assert.equal(groundHeightFrom([roof], [], 0, 0, 99, terrainY), terrainY + 3.8 + 0.34);
  // 단, 지형 바로 위 낮은 문턱·마루(0.24m)는 그대로 밟는다
  const floor = { minX: -5, maxX: 5, minZ: -4, maxZ: 4, top: terrainY + 0.24, step: true };
  assert.equal(groundHeightFrom([roof, floor], [], 0, 0, terrainY + 0.55, terrainY), terrainY + 0.24);
});
