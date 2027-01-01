// 무한 황학루 랜드마크 + 다층 온디맨드 파일럿 검증.
//  · wuhan 외 28거점 레이아웃 무변경(정규화 해시), 무한의 황학루 외 요소 무변경
//  · 문·현판 관통 0, 기둥 |lx| >= max(현판 반폭+0.5, 3.5)m
//  · 계단 1→5층 연속성(경사 ≤35°, 디딤 높이, 동선 전 구간 발판/경사로 지지)
//  · 밖→안→발코니→퇴장 온디맨드 상태 전이(현재 층 ±1만 활성)
//  · 5층 발코니 조망 통로와 점프·경공 탈출 여지, ?v= 하드코딩 0
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  YELLOW_CRANE, YELLOW_CRANE_FLOORS, YELLOW_CRANE_STAIRS, YELLOW_CRANE_PLATFORMS,
  YELLOW_CRANE_COLLIDERS, YELLOW_CRANE_LANDINGS, YELLOW_CRANE_SIGN, YELLOW_CRANE_DRAW_PLAN,
  MAX_STAIR_SLOPE_DEG, multifloorStateAt, yellowCraneRoute, signPenetrationCount,
  localToWorld, worldToLocal, localRectToWorld, STAIR_BAY,
  YELLOW_CRANE_STAIRWELL_OPENINGS, yellowCraneFloorSlabRects,
  yellowCraneFloorPlankRects, yellowCraneCeilingBeamRects, YELLOW_CRANE_ENTRY_RAMP,
} from "../src/game/multifloor-core.js";
import { groundHeightFrom, resolveCollidersSweptFrom, adjustMoveForSlopeWith,
  surfaceHeightAtFrom, terrainAtFrom } from "../src/game/collision-core.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const canon = (v: any): any => Array.isArray(v) ? v.map(canon)
  : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
const hash = (v: any) => createHash("sha256").update(JSON.stringify(canon(v))).digest("hex");

test("wuhan 외 28거점 무변경 + 무한 황학루 1채만 대상", () => {
  assert.equal(layouts.length, 29);
  assert.equal(hash(layouts.filter((l) => l.id !== "wuhan")),
    "15f195cff228ca2d1b5eaff36e5ae43aad44e396d2ec730f80d33bd4d8afc770",
    "wuhan 외 28거점 레이아웃 해시 (2027-01-01 개방 방주 직함 정리 반영)");
  const wuhan = layouts.find((l) => l.id === "wuhan");
  assert.equal(hash({ ...wuhan, elements: wuhan.elements.filter((e: any) => e.sign !== "황학루") }),
    "9f0db4781b8cf40f53d72334b38da8bc513ec5f7798f7070b08128dae474f654",
    "무한의 황학루 외 요소 무변경");
  const towers = wuhan.elements.filter((e: any) => e.sign === "황학루");
  assert.equal(towers.length, 1);
  const t = towers[0];
  assert.deepEqual([t.x, t.z, t.w, t.d, t.h], [179.2, -156.8, 44.8, 28, 26]);
  for (const id of ["luoyang", "kaifeng", "xian", "hangzhou"])
    assert.ok(layouts.some((l) => l.id === id), `${id} 존재`);
  // hub-layout 분기는 wuhan 황학루 한 곳뿐이다.
  const hub = src("hub-layout.js");
  assert.equal((hub.match(/buildWuhanYellowCrane\(el, loc\)/g) || []).length, 1);
  assert.match(hub, /loc\.id === "wuhan" && el\.sign === "황학루"/);
});

test("외관 치수: 5층 발코니·처마가 발자국 안에 들고 층간 발자국이 정렬된다", () => {
  assert.equal(YELLOW_CRANE_FLOORS.length, 5);
  for (const f of YELLOW_CRANE_FLOORS) {
    assert.ok(f.balconyW <= YELLOW_CRANE.w && f.balconyD <= YELLOW_CRANE.d,
      `${f.floor}층 발코니 ${f.balconyW}×${f.balconyD}`);
    assert.ok(f.eaveW <= YELLOW_CRANE.w && f.eaveD <= YELLOW_CRANE.d,
      `${f.floor}층 처마 ${f.eaveW}×${f.eaveD}`);
    assert.ok(f.coreW < f.balconyW && f.coreD < f.balconyD);
  }
  for (let i = 1; i < 5; i++) {
    assert.equal(YELLOW_CRANE_FLOORS[i].coreW, YELLOW_CRANE_FLOORS[i - 1].coreW, "층간 벽 충돌체 정렬");
    assert.equal(YELLOW_CRANE_FLOORS[i].balconyD, YELLOW_CRANE_FLOORS[i - 1].balconyD, "층간 난간 충돌체 정렬");
    assert.ok(Math.abs(YELLOW_CRANE_FLOORS[i].y - YELLOW_CRANE_FLOORS[i - 1].y - 4.4) < 1e-9);
  }
  // 플랫폼 띠 면적 상한(경사 판정이 위층 바닥을 절벽으로 오인하지 않게).
  for (const r of YELLOW_CRANE_PLATFORMS)
    assert.ok((r.maxX - r.minX) * (r.maxZ - r.minZ) <= 280.01,
      `플랫폼 면적 ${(r.maxX - r.minX) * (r.maxZ - r.minZ)}`);
});

test("문·현판 관통 0 + 기둥 여유 규칙", () => {
  const s = YELLOW_CRANE_SIGN;
  assert.equal(signPenetrationCount(), 0, "현판과 기둥·등롱·처마·들보 교차 0");
  assert.ok(s.pillarX >= Math.max(s.signW / 2 + 0.5, 3.5),
    `기둥 |lx| ${s.pillarX} >= max(현판 반폭+0.5, 3.5)`);
  assert.ok(s.signPlaneZ > s.wallFrontZ, "현판 글씨 면이 벽 앞면보다 앞");
  assert.ok(s.eaveBottomY > s.signTopY, "처마 아랫면이 현판 윗변보다 위");
  assert.ok(s.lampTopY < s.signBottomY, "등롱 윗변이 현판 아랫변 아래");
  assert.equal(s.doorW, 2.2);
  // 정문 통로(|x|<1.1, 정면 벽 z 구간)에 벽 충돌체가 없다(인방은 문 높이 위).
  const doorBlockers = YELLOW_CRANE_COLLIDERS.filter((c) =>
    (c.kind === "wall" || c.kind === "lintel") && c.minX < 1.1 && c.maxX > -1.1 &&
    c.maxZ > YELLOW_CRANE_FLOORS[0].coreD / 2 - 0.4);
  assert.deepEqual(doorBlockers, []);
});

test("계단 연속성: 경사 ≤35°, 디딤 높이, 1→5층 동선 전 구간 지지", () => {
  assert.equal(YELLOW_CRANE_STAIRS.length, 8, "층마다 flight 2개 × 4개 층간");
  for (const s of YELLOW_CRANE_STAIRS) {
    assert.ok(s.slopeDeg <= MAX_STAIR_SLOPE_DEG, `경사 ${s.slopeDeg.toFixed(1)}° ≤ 35°`);
    assert.ok(s.stepRise <= 0.2, `디딤 높이 ${s.stepRise.toFixed(3)}m`);
    assert.ok(s.maxX - s.minX >= 2.2, "계단 폭");
  }
  // 동선 폴리라인: 구간 경사와 발판/경사로 지지를 표본 검사한다.
  const platforms = YELLOW_CRANE_PLATFORMS.map((r) => ({ ...r, top: r.y }));
  const ramps = YELLOW_CRANE_STAIRS.map((s) => ({
    minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, axis: "z",
    h0: s.z0 === s.minZ ? s.y0 : s.y1, h1: s.z0 === s.minZ ? s.y1 : s.y0,
  }));
  const route = yellowCraneRoute();
  assert.equal(route[0].label, "yard");
  assert.equal(route.at(-1)?.label, "balcony-5");
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const horiz = Math.hypot(b.x - a.x, b.z - a.z);
    const rise = b.y - a.y;
    if (horiz > 0.01 && rise > 0.01) {
      const deg = Math.atan2(rise, horiz) * 180 / Math.PI;
      assert.ok(deg <= MAX_STAIR_SLOPE_DEG + 0.01,
        `${a.label}→${b.label} 경사 ${deg.toFixed(1)}°`);
    }
    const samples = Math.max(2, Math.ceil(horiz / 0.25));
    for (let k = 0; k <= samples; k++) {
      const t = k / samples;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const y = a.y + (b.y - a.y) * t;
      if (y < 0) continue; // 마당 지면
      const ground = groundHeightFrom(platforms, ramps, x, z, y + 0.1, -0.19);
      assert.ok(ground >= y - 0.56 && ground <= y + 0.56,
        `${a.label}→${b.label} 표본 ${k}/${samples} (${x.toFixed(1)},${z.toFixed(1)}) ` +
        `발높이 ${y.toFixed(2)} 지면 ${ground.toFixed(2)}`);
    }
  }
  // 층별 바닥 플랫폼이 1~5층 모두 등록돼 있다.
  for (const f of YELLOW_CRANE_FLOORS)
    assert.ok(YELLOW_CRANE_PLATFORMS.some((r) => r.kind === "floor" && Math.abs(r.y - f.y) < 1e-9),
      `${f.floor}층 바닥 플랫폼`);
});

test("온디맨드 상태 전이: 밖 OFF → 입장 ±1 → 발코니 → 퇴장 OFF", () => {
  const f = YELLOW_CRANE_FLOORS;
  const outside = multifloorStateAt({ x: 0, y: -0.19, z: 18 });
  assert.deepEqual([outside.zone, outside.interiorOn, outside.activeFloors],
    ["outside", false, []]);
  const far = multifloorStateAt({ x: -60, y: 0, z: 0 });
  assert.equal(far.upperInteriorOn, false, "멀리서 2~5층 실내 OFF");
  const inside1 = multifloorStateAt({ x: 0, y: f[0].y, z: 4 });
  assert.deepEqual([inside1.zone, inside1.floor, inside1.activeFloors],
    ["inside", 1, [1, 2]]);
  const stair = multifloorStateAt({ x: 9.4, y: f[0].y + 1.1, z: -5 });
  assert.equal(stair.zone, "stair");
  assert.ok(stair.activeFloors.includes(1) && stair.activeFloors.includes(2));
  const inside3 = multifloorStateAt({ x: -4, y: f[2].y, z: 2 });
  assert.deepEqual(inside3.activeFloors, [2, 3, 4], "현재 층 ±1만");
  const balcony5 = multifloorStateAt({ x: 0, y: f[4].y, z: f[4].balconyD / 2 - 0.75 });
  assert.deepEqual([balcony5.zone, balcony5.floor, balcony5.activeFloors],
    ["balcony", 5, [4, 5]]);
  const exit = multifloorStateAt({ x: 0, y: -0.19, z: 16 });
  assert.deepEqual([exit.zone, exit.interiorOn, exit.activeFloors], ["outside", false, []]);
  // 빌더는 지연 생성 + 활성 층만 visible로 켠다.
  const builder = src("wuhan-yellow-crane.js");
  assert.match(builder, /const ensureInterior = \(floor\) =>/);
  assert.match(builder, /g\.visible = state\.activeFloors\.includes\(floor\)/);
  assert.match(builder, /window\.__yellowCraneStats = stats/);
});

test("5층 발코니 조망 통로 + 점프·경공 탈출 여지", () => {
  const f5 = YELLOW_CRANE_FLOORS[4];
  // 정면 조망 통로(문→발코니 끝, |x|<1.5)에는 난간 외 충돌체가 없다.
  const blockers = YELLOW_CRANE_COLLIDERS.filter((c) =>
    c.kind !== "rail" && c.minX < 1.5 && c.maxX > -1.5 &&
    c.maxZ > f5.coreD / 2 && c.minZ < f5.balconyD / 2 &&
    c.top > f5.y + 0.1 && c.top < f5.y + 4.4);
  assert.deepEqual(blockers, [], "조망 통로 장애물 0");
  // 난간은 바닥+1.05m: 걸어서는 못 넘고 점프하면 발이 윗면-0.12 위로 올라 통과한다.
  const rails = YELLOW_CRANE_COLLIDERS.filter((c) => c.kind === "rail" &&
    Math.abs(c.top - f5.railTopY) < 1e-9);
  assert.ok(rails.length >= 4, "5층 난간 네 면");
  assert.ok(Math.abs(f5.railTopY - f5.y - 1.05) < 1e-9);
  // 아래층 발코니·처마가 낙하를 받아 안전한 착지가 가능하다.
  assert.equal(YELLOW_CRANE_FLOORS[3].balconyD, f5.balconyD, "4층 발코니가 같은 자리에서 받는다");
  assert.ok(YELLOW_CRANE_PLATFORMS.some((r) => r.kind === "eave" &&
    Math.abs(r.y - (YELLOW_CRANE_FLOORS[3].eaveY + 0.42)) < 1e-9), "4층 처마 발판");
  // 정면은 월드 서쪽(무한 시가지·운하 방향)을 향한다.
  const front = localToWorld(0, 20);
  assert.ok(front.x < YELLOW_CRANE.x, `정면 월드 x ${front.x} < 중심 ${YELLOW_CRANE.x} (서향)`);
  const back = worldToLocal(front.x, front.z);
  assert.ok(Math.abs(back.x) < 1e-9 && Math.abs(back.z - 20) < 1e-9, "좌표 왕복");
});

test("드로우콜 계획 + ?v= 하드코딩 0", () => {
  const d = YELLOW_CRANE_DRAW_PLAN;
  assert.equal(d.outside, d.exteriorMeshes + d.signMeshes);
  assert.equal(d.insideTwoFloors, d.exteriorMeshes + 2 * d.interiorMeshesPerFloor);
  assert.equal(d.insideThreeFloors, d.exteriorMeshes + 3 * d.interiorMeshesPerFloor);
  for (const name of ["multifloor-core.js", "wuhan-yellow-crane.js", "hub-layout.js"])
    assert.equal(/\?v=/.test(src(name)), false, `${name}: ?v= 하드코딩 0`);
});

test("입구 동선 실걸음: 마당→문→계단→5층 발코니, 옆 밀림 없음 (2027-01-01 버그 회귀)", () => {
  // registerPhysics와 같은 월드 변환으로 충돌체를 등록한다(bottom 포함).
  const base = { ...YELLOW_CRANE };
  const cols = YELLOW_CRANE_COLLIDERS.map((c: any) => {
    const w = localRectToWorld(c, base);
    return { minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ,
      top: base.baseY + c.top, bottom: base.baseY + c.bottom };
  });
  assert.ok(cols.every((c: any) => Number.isFinite(c.bottom)), "전 충돌체 bottom 보유");
  // 위층(2~5층) 정면 난간은 1층 입구 틈 위에 있지만 bottom이 머리 위라 막지 않는다.
  const upperRails = YELLOW_CRANE_COLLIDERS.filter((c: any) => c.kind === "rail" &&
    c.minX < 0 && c.maxX > 0 && c.maxZ > 12);
  assert.ok(upperRails.length >= 4 && upperRails.every((c: any) => c.bottom > 1.8),
    "위층 정면 난간 bottom이 1층 머리 위");

  const route = yellowCraneRoute();
  const start = localToWorld(route[0].x, route[0].z, base);
  const pos = { x: start.x, z: start.z };
  let maxEntranceSide = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const target = localToWorld(b.x, b.z, base);
    const segLen = Math.hypot(target.x - pos.x, target.z - pos.z);
    const steps = Math.max(1, Math.ceil(segLen / 0.08)) * 4; // 기둥·난간을 돌아가는 여유
    for (let k = 0; k < steps; k++) {
      const dx = target.x - pos.x, dz = target.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const step = Math.min(0.08, d);
      const fx = pos.x, fz = pos.z;
      pos.x += dx / d * step; pos.z += dz / d * step;
      const feetY = base.baseY + a.y + (b.y - a.y) * Math.min(1, k / Math.max(1, steps / 4));
      resolveCollidersSweptFrom(cols, [], pos, 0.42, feetY, fx, fz);
      if (i <= 3) { // yard→entry-ramp→door→floor-1 구간 옆 밀림 감시
        const local = worldToLocal(pos.x, pos.z, base);
        maxEntranceSide = Math.max(maxEntranceSide, Math.abs(local.x));
      }
    }
    const remain = Math.hypot(target.x - pos.x, target.z - pos.z);
    assert.ok(remain < 0.6, `${a.label}→${b.label} 도달 (잔여 ${remain.toFixed(2)}m)`);
  }
  assert.ok(maxEntranceSide < 1.0, `입구 구간 옆 밀림 최대 ${maxEntranceSide.toFixed(2)}m < 1m`);
  const endLocal = worldToLocal(pos.x, pos.z, base);
  assert.ok(Math.abs(endLocal.x) < 0.6 && endLocal.z > 11,
    `5층 발코니 도착 local (${endLocal.x.toFixed(2)}, ${endLocal.z.toFixed(2)})`);

  // 같은 난간이 자기 층에서는 여전히 막는다: 5층 발코니에서 밖으로 걸으면 난간에서 멈춘다.
  const f5 = YELLOW_CRANE_FLOORS[4];
  const p5w = localToWorld(0, f5.balconyD / 2 - 0.75, base);
  const p5 = { x: p5w.x, z: p5w.z };
  for (let k = 0; k < 60; k++) {
    const fx = p5.x, fz = p5.z;
    p5.x -= 0.08; // 로컬 +z(밖) = 월드 -x
    resolveCollidersSweptFrom(cols, [], p5, 0.42, base.baseY + f5.y, fx, fz);
  }
  const p5Local = worldToLocal(p5.x, p5.z, base);
  assert.ok(p5Local.z <= f5.balconyD / 2 - 0.2,
    `5층 난간이 낙하를 막는다 (local z ${p5Local.z.toFixed(2)} <= ${(f5.balconyD / 2 - 0.2).toFixed(2)})`);
});

test("층간 구멍: 상판·마루·들보가 계단 구멍과 머리 공간을 덮지 않는다 (2027-01-01 5층 제보)", () => {
  const overlap = (a: any, b: any) => a.minX < b.maxX && a.maxX > b.minX &&
    a.minZ < b.maxZ && a.maxZ > b.minZ;
  const covers = (rects: any[], x: number, z: number) =>
    rects.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ);
  for (const f of YELLOW_CRANE_FLOORS.slice(1)) {
    const slabs = yellowCraneFloorSlabRects(f);
    const planks = yellowCraneFloorPlankRects(f);
    for (const opening of YELLOW_CRANE_STAIRWELL_OPENINGS) {
      assert.deepEqual(slabs.filter((r: any) => overlap(r, opening)), [],
        `${f.floor}층 상판이 계단 구멍을 덮지 않음`);
      assert.deepEqual(planks.filter((r: any) => overlap(r, opening)), [],
        `${f.floor}층 마루가 계단 구멍을 덮지 않음`);
    }
    // 도착참·앞마당과 발코니 모서리는 상판이 받친다.
    assert.ok(covers(slabs, 12, -5.8), `${f.floor}층 도착참 상판`);
    assert.ok(covers(slabs, 9.4, -7.7), `${f.floor}층 앞마당 상판`);
    assert.ok(covers(slabs, -20, 12), `${f.floor}층 발코니 상판`);
    assert.ok(covers(slabs, 20, -12), `${f.floor}층 발코니 상판`);
    // 아래층에서 올려다보는 머리 공간: 위층 상판 아랫면까지 4.1m.
    const below = YELLOW_CRANE_FLOORS[f.floor - 2];
    assert.ok(Math.abs((f.y - 0.3) - below.y - 4.1) < 1e-9,
      `${below.floor}층 머리 공간 4.1m`);
  }
  for (const f of YELLOW_CRANE_FLOORS.slice(0, -1)) {
    const beams = yellowCraneCeilingBeamRects(f);
    assert.deepEqual(beams.filter((r: any) => overlap(r, STAIR_BAY)), [],
      `${f.floor}층 들보가 계단실 머리 공간을 침범하지 않음`);
  }
  // 빌더가 통짜 상판으로 되돌아가지 않게 한다.
  const builder = src("wuhan-yellow-crane.js");
  assert.match(builder, /yellowCraneFloorSlabRects\(f\)/);
  assert.match(builder, /yellowCraneFloorPlankRects\(f\)/);
  assert.match(builder, /yellowCraneCeilingBeamRects\(f\)/);
  assert.equal(builder.includes("p.box(f.balconyW, 0.3, f.balconyD"), false,
    "통짜 바닥 상판 없음");
});

test("층간 실걸음: 마당→5층 발코니 상행 + 1층까지 하행, 점프 없이 통과", () => {
  // 실제 이동 파이프라인(sim.js)과 같은 순서로 검증한다: 경사 조정 →
  // 충돌 해소(경사로 포함) → 지면 높이. 계단 경사로는 step 등록이라
  // 경사 판정에서 빠지고, 위층 경사로가 아래층 진입을 밀어내지 않는다.
  const baseY = YELLOW_CRANE.baseY;
  const platforms = YELLOW_CRANE_PLATFORMS.map((r: any) => ({ ...r, top: baseY + r.y }));
  const colliders = YELLOW_CRANE_COLLIDERS.map((c: any) => ({
    ...c, top: baseY + c.top, bottom: baseY + c.bottom }));
  const ramps = [
    ...YELLOW_CRANE_STAIRS.map((s: any) => ({
      minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, axis: "z",
      h0: baseY + (s.z0 === s.minZ ? s.y0 : s.y1),
      h1: baseY + (s.z0 === s.minZ ? s.y1 : s.y0), kind: "path", step: true,
    })),
    { minX: YELLOW_CRANE_ENTRY_RAMP.minX, maxX: YELLOW_CRANE_ENTRY_RAMP.maxX,
      minZ: YELLOW_CRANE_ENTRY_RAMP.minZ, maxZ: YELLOW_CRANE_ENTRY_RAMP.maxZ, axis: "z",
      h0: baseY + YELLOW_CRANE_ENTRY_RAMP.y1, h1: baseY + YELLOW_CRANE_ENTRY_RAMP.y0,
      kind: "path", step: true },
  ];
  const surf = (x: number, z: number) =>
    surfaceHeightAtFrom(platforms, colliders, ramps, x, z, baseY);
  const terr = (x: number, z: number, y: number) =>
    terrainAtFrom(platforms, colliders, ramps, [], x, z, y, baseY);
  const slabs = YELLOW_CRANE_FLOORS.flatMap((f: any) => yellowCraneFloorSlabRects(f));
  const walk = (route: any[], label: string) => {
    const pos = { x: route[0].x, z: route[0].z, y: baseY + route[0].y };
    for (let i = 1; i < route.length; i++) {
      const b = route[i];
      let guard = 0, blocked = 0;
      while (Math.hypot(b.x - pos.x, b.z - pos.z) > 0.05 && guard++ < 2000) {
        const fx = pos.x, fz = pos.z;
        const dx = b.x - pos.x, dz = b.z - pos.z, d = Math.hypot(dx, dz);
        const step = Math.min(0.16, d);
        const adj = adjustMoveForSlopeWith(surf, terr, pos, dx / d * step, dz / d * step, false);
        if (adj.blocked) blocked++;
        pos.x += adj.dx; pos.z += adj.dz;
        resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fx, fz);
        const ground = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y, baseY - 0.19);
        assert.ok(Math.abs(ground - pos.y) <= 0.56,
          `${label} ${route[i - 1].label}→${b.label} 단차 ${(ground - pos.y).toFixed(2)}m`);
        pos.y = ground;
        // 머리 위 상판이 몸을 가로지르지 않는다(서 있는 상판 자체는 제외).
        for (const r of slabs) {
          if (pos.x < r.minX || pos.x > r.maxX || pos.z < r.minZ || pos.z > r.maxZ) continue;
          assert.ok(!(baseY + r.y - 0.3 < pos.y + 1.8 && baseY + r.y > pos.y + 0.56),
            `${label} ${route[i - 1].label}→${b.label} 머리 위 상판 y=${r.y.toFixed(2)}`);
        }
      }
      assert.equal(blocked, 0,
        `${label} ${route[i - 1].label}→${b.label} 경사 판정에 막힌 틱 0 (점프 불필요)`);
      assert.ok(Math.hypot(b.x - pos.x, b.z - pos.z) < 0.6,
        `${label} ${route[i - 1].label}→${b.label} 도달`);
      assert.ok(Math.abs(pos.y - (baseY + b.y)) < 0.12,
        `${label} ${b.label} 발 높이 ${(pos.y - baseY).toFixed(2)} ≈ ${b.y.toFixed(2)}`);
    }
    return pos;
  };
  const route = yellowCraneRoute();
  const up = walk(route, "상행");
  assert.ok(Math.abs(up.y - (baseY + YELLOW_CRANE_FLOORS[4].y)) < 0.12, "5층 도착");
  const down = walk([...route].reverse(), "하행");
  assert.ok(Math.abs(down.y - (baseY - 0.19)) < 0.12, "마당 복귀");
  // 빌더가 계단 경사로를 step으로 등록한다(쌓인 경사로 표면 오인 방지).
  assert.match(src("wuhan-yellow-crane.js"), /"path", \{ step: true \}\);/);
});

test("계단 출구 틈과 앞마당 깊이: 몸이 편하게 지나는 폭 (2027-01-01 출구 막힘 제보)", () => {
  // 앞마당 깊이 2.6m, 출구 틈은 앞마당 깊이만큼만 비운다. 더 넓히면
  // 앞마당 북쪽 구간이 서쪽 바닥과 구멍 사이 무난간 틈이 돼 옆으로 떨어진다.
  // 도는 부분이 좁다는 제보(2027-01-02)로 중간참 깊이와 flight 너비도 넓혔고,
  // 정정 제보로 북쪽 난간~첫 디딤판 평지 띠를 0.6m에서 1.8m로 넓혔다.
  assert.equal(STAIR_BAY.minZ, -9.4);
  const apronDepth = -6.8 - STAIR_BAY.minZ;
  assert.ok(apronDepth >= 2.59, `앞마당 깊이 ${apronDepth.toFixed(1)}m`);
  const mids = YELLOW_CRANE_LANDINGS.filter((l: any) => l.part === "mid");
  assert.equal(mids.length, 4, "층간마다 중간참");
  for (const m of mids) {
    assert.ok(m.maxZ - m.minZ >= 4.39, `중간참 깊이 ${(m.maxZ - m.minZ).toFixed(1)}m`);
    assert.ok(m.maxX - m.minX >= 6.59, `중간참 너비 ${(m.maxX - m.minX).toFixed(1)}m`);
  }
  for (const f of YELLOW_CRANE_STAIRS)
    assert.ok(f.maxX - f.minX >= 3.19, `flight 너비 ${(f.maxX - f.minX).toFixed(1)}m`);
  const westRails = YELLOW_CRANE_COLLIDERS.filter((c: any) => c.kind === "stair-rail" &&
    Math.abs(c.minX - (STAIR_BAY.minX - 0.07)) < 1e-9 && c.maxZ === STAIR_BAY.maxZ);
  assert.equal(westRails.length, 4, "층간마다 서쪽 구멍 난간");
  for (const rail of westRails) {
    const gap = rail.minZ - STAIR_BAY.minZ;
    assert.ok(Math.abs(gap - apronDepth) < 1e-9,
      `출구 틈 ${gap.toFixed(1)}m = 앞마당 깊이 (옆 추락 틈 없음)`);
    assert.ok(gap - 0.42 * 2 >= 0.9, "반경 0.42m 몸 중심 이동 범위 0.9m 이상");
  }
  // 앞마당 북쪽 가장자리와 중간참 동쪽 가장자리에도 추락 난간이 있다.
  const apronRails = YELLOW_CRANE_COLLIDERS.filter((c: any) => c.kind === "stair-rail" &&
    Math.abs(c.minZ + 6.87) < 1e-9 && Math.abs(c.maxX - 10.6) < 1e-9);
  assert.equal(apronRails.length, 1, "5층 앞마당 북쪽만 난간(2~4층은 계단 입구)");
  const midEastRails = YELLOW_CRANE_COLLIDERS.filter((c: any) => c.kind === "stair-rail" &&
    Math.abs(c.minX - 13.93) < 1e-9 && c.minZ === -3.2 && c.maxZ === STAIR_BAY.maxZ);
  assert.equal(midEastRails.length, 4, "층간마다 중간참 동쪽 난간");
  // 난간 충돌체와 같은 자리에 보이는 난간도 있다(보이지 않는 벽 금지).
  const builder = src("wuhan-yellow-crane.js");
  assert.match(builder, /0\.13, 0\.12, 8, VERMILION_DARK, 7\.2, y \+ 1\.02, -2\.8/,
    "서쪽 난간 시각이 z=-6.8까지");
  assert.match(builder, /3\.4, 0\.12, 0\.13, VERMILION_DARK, 8\.9, y \+ 1\.02, -6\.8/,
    "앞마당 북쪽 난간 시각");
  assert.match(builder, /0\.13, 0\.12, 4\.4, VERMILION_DARK, 14\.0, y \+ 3\.22, -1\.0/,
    "중간참 동쪽 난간 시각");
  // 실제 병목은 참·flight 크기가 아니라 중간참 북쪽 빨간 난간과
  // 위 flight 첫 디딤판 사이 평지 띠였다(0.6m → 1.8m, 2027-01-02 정정 제보).
  // 전 층간 위 flight가 같은 간격을 유지해야 한다.
  const uppers = YELLOW_CRANE_STAIRS.filter((f: any) => f.part === "upper");
  assert.equal(uppers.length, 4, "층간마다 위 flight");
  for (const f of uppers) {
    const railToFirstStep = STAIR_BAY.maxZ - f.z0;
    assert.ok(railToFirstStep >= 1.79,
      `${f.floor}층 북쪽 난간~첫 디딤판 ${railToFirstStep.toFixed(1)}m`);
    assert.ok(railToFirstStep - 0.42 * 2 >= 0.9,
      `${f.floor}층 반경 0.42m 몸 중심 이동 범위 0.9m 이상`);
  }
  // 칸막이 난간은 첫 디딤판보다 1.3m 남쪽에서 끊겨 꺾어 들어가는 띠를 막지 않는다.
  const dividers = YELLOW_CRANE_COLLIDERS.filter((c: any) => c.kind === "stair-rail" &&
    Math.abs(c.minX - 10.63) < 1e-9 && c.maxZ > -2.5 && c.maxZ < 0);
  assert.ok(dividers.length >= 4, "칸막이 난간 토막");
  assert.ok(Math.max(...dividers.map((c: any) => c.maxZ)) <= -1.9 + 1e-9,
    "칸막이 난간이 z=-1.9에서 끊겨 첫 디딤판 앞 띠 확보");
});
