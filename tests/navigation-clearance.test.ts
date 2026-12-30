// 문 앞 통행로·계단 진입·야외 산 충돌 회귀 테스트 (2026-12-29 사용자 지시 [#867])
// "거점외 지역에서 산을 막 뚫고 지나가는게 있고, 건물 문 바로앞에 장애물이있거나
//  작은 계단때문에 못올라가서 점프해야 문으로 들어갈수있는곳이 많은것같아"
//
// 1) 전 거점(29곳) 열린 건물 문 앞 통행로(로컬 |dx|<1.9, 문턱 0~3.0m)에 고체 소품·구조물 0.
// 2) 문 앞 4m에서 정면으로 걸어 들어가면 점프 없이 문 안(1.2m)에 닿는다 (회전 0/90/180/270 전부).
//    — hub-templates.js openBuilding / hub-layout.js 가 만드는 충돌·플랫폼·경사로를 그대로 재현해
//      collision-core.js 의 실제 이동/경사/충돌 규칙으로 한 틱씩(1/30초, 5.5m/s) 걷는다.
// 3) 야외 산봉우리 충돌 반경이 눈에 보이는 산자락(변형 6종·곁봉·산록 최대 반지름)을 덮고,
//    관도(월드 길)·다리 통행로를 막는 봉우리는 배치하지 않는다.
//    + hub-layout 'peak' 충돌 반경은 건물·길·담장을 침범하지 않는다.
//    + 청크 스트리밍 시 활성 청크 충돌만 남기는 replaceWorldFromChunks 동작.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, replaceWorldFromChunks, spawnSurfaceHeightFrom, waterAtFrom,
} from "../src/game/collision-core.js";
import {
  mountainPeakFootprint, peakBaseRadiusMax, peakVariantBaseRadius, peakClearOfRoutes,
  hubPeakColliderRadius, elementObstacleRect, rectGap, rectOf, WILD_ROAD_HALF,
} from "../src/game/landform-shape.js";

const rawJson = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const data = JSON.parse(rawJson);
const layouts: any[] = data.layouts;

const SOLID_PROP_KINDS = ["incense", "jar", "banner", "herb", "rock", "tree", "pine", "bamboo",
  "lantern", "pagoda", "dummy", "crate", "cart", "well"];
const OBSTACLE_KINDS = new Set(["hall", "inn_building", "den_building", "wall", "fence", "gate",
  "stall", "table", "chest", "canal", "arena"]);

function isOpenHall(e: any) {
  return e.kind === "hall" && (e.open ?? !!e.sign);
}
function hallLocal(hall: any, x: number, z: number) {
  const rot = hall.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const dx = x - hall.x, dz = z - hall.z;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c, c, s };
}

// ---------- 1. 문 앞 통행로 ----------
test("문 앞 통행로: 29개 거점 모든 열린 건물 문 앞(|dx|<1.9, 0~3.0m)에 고체 소품 0개", () => {
  assert.equal(layouts.length, 29, "거점 29곳");
  let openHalls = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    for (const h of layout.elements || []) {
      if (!isOpenHall(h)) continue;
      openHalls++;
      const by = h.baseY || 0;
      for (const p of layout.props || []) {
        if (!SOLID_PROP_KINDS.includes(p.kind)) continue;
        if (Math.abs((p.baseY || 0) - by) > 1.2) continue;
        const { lx, lz } = hallLocal(h, p.x, p.z);
        const dz = lz - h.d / 2;
        if (Math.abs(lx) < 1.9 && dz >= 0 && dz <= 3.0)
          bad.push(`${layout.id}/${h.sign}: ${p.kind} (${p.x},${p.z}) local dx=${lx.toFixed(2)} dz=${dz.toFixed(2)}`);
      }
    }
  }
  assert.ok(openHalls >= 900, `열린 건물 ${openHalls}채`);
  assert.deepEqual(bad, [], `문 앞 통행로 소품 ${bad.length}건`);
});

test("문 앞 통행로: 담장·성벽·노점·탁자·상자·문 같은 구조물도 문 앞(|dx|<1.9, 0~3.0m)을 막지 않는다", () => {
  const bad: string[] = [];
  for (const layout of layouts) {
    const els = layout.elements || [];
    for (const h of els) {
      if (!isOpenHall(h)) continue;
      const by = h.baseY || 0;
      for (const o of els) {
        if (o === h || !["fence", "wall", "stall", "table", "chest", "gate", "hall"].includes(o.kind)) continue;
        if (Math.abs((o.baseY || 0) - by) > 1.2) continue;
        const { lx, lz } = hallLocal(h, o.x, o.z);
        const dz = lz - h.d / 2;
        const rot = o.rotationY || 0;
        const rel = rot - (h.rotationY || 0);
        const c2 = Math.round(Math.cos(rel)), s2 = Math.round(Math.sin(rel));
        let hw = 0.5, hd = 0.5; // 문(문틀) 근사
        if (o.kind === "table") { hw = 0.75; hd = 0.5; }
        else if (o.kind === "chest") { hw = 0.55; hd = 0.375; }
        else if (o.kind === "gate") { hw = 4.2; hd = 0.8; if (Math.abs(Math.round(Math.sin(rot))) === 1) { hw = 0.8; hd = 4.2; } }
        else if (o.kind === "hall") { hw = (o.w || 8) / 2; hd = (o.d || 6) / 2; }
        else { hw = (o.w || 4) / 2; hd = (o.d || 0.35) / 2; }
        const ex = Math.abs(c2) * hw + Math.abs(s2) * hd;
        const ez = Math.abs(s2) * hw + Math.abs(c2) * hd;
        if (lx + ex > -1.9 && lx - ex < 1.9 && dz + ez > 0 && dz - ez < 3.0)
          bad.push(`${layout.id}/${h.sign}: ${o.kind} (${o.x},${o.z}) local dx=${lx.toFixed(2)} dz=${dz.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(bad, [], `문 앞 구조물 ${bad.length}건`);
});

// ---------- 2. 문 앞 걷기 시뮬레이션 (점프 없이 들어가기) ----------
// hub-layout.js / hub-templates.js / hub-interiors.js 의 충돌·플랫폼·경사로 생성 규칙을 재현한다.
function buildWorld(layout: any) {
  const colliders: any[] = [], platforms: any[] = [], ramps: any[] = [], waterZones: any[] = [];
  const addC = (x: number, z: number, w: number, d: number, top: number, opts: any = {}) =>
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top,
      water: !!opts.water, step: !!opts.step && !opts.water });
  const addCircle = (x: number, z: number, r: number, top: number) =>
    colliders.push({ circle: true, cx: x, cz: z, r, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, top });
  const addP = (x: number, z: number, w: number, d: number, top: number, opts: any = {}) =>
    platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top,
      roofRect: opts.roofRect || null, step: !!opts.step });
  const addR = (minX: number, maxX: number, minZ: number, maxZ: number, axis: string, h0: number, h1: number, kind = "path", opts: any = {}) =>
    ramps.push({ minX, maxX, minZ, maxZ, axis, h0, h1, kind, step: !!opts.step });
  const addRoofPlatforms = (x: number, z: number, w: number, d: number, baseY: number, h: number,
    rot90: boolean, roofRect: any) => {
    const strips = [[-0.42, 0.34], [-0.21, 0.72], [0, 1.02], [0.21, 0.72], [0.42, 0.34]];
    for (const [t, lift] of strips) {
      const off = t * (d + 1.1), depth = (d + 1.1) / 5 + 0.06;
      if (rot90) addP(x + off, z, depth, w + 0.7, baseY + h + lift, { roofRect });
      else addP(x, z + off, w + 0.7, depth, baseY + h + lift, { roofRect });
    }
  };
  const colLocalFactory = (e: any, baseY: number, c: number, s: number) => {
    const swap = Math.abs(s) === 1;
    return (lx: number, lz: number, lw: number, ld: number, top: number) => {
      const wx = e.x + lx * c + lz * s, wz = e.z - lx * s + lz * c;
      addC(wx, wz, swap ? ld : lw, swap ? lw : ld, baseY + top);
    };
  };

  for (const e of layout.elements || []) {
    const baseY = e.baseY || 0;
    const rot = e.rotationY || 0;
    const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
    const swap = Math.abs(s) === 1;
    if (e.kind === "hall") {
      const open = e.open ?? !!e.sign;
      if (!open) {
        const w = e.w || 8, d = e.d || 6, h = e.h || 3.4;
        const cw = Math.abs(c) * w + Math.abs(s) * d, cd = Math.abs(s) * w + Math.abs(c) * d;
        addC(e.x, e.z, cw, cd, baseY + h);
        continue;
      }
      const w = e.w || 8, d = e.d || 6, h = e.h || 3.4;
      const colLocal = colLocalFactory(e, baseY, c, s);
      const t = 0.35, doorW = w >= 9 ? 2.2 : 1.8, doorH = Math.min(2.3, h - 0.5);
      // 벽
      colLocal(0, -d / 2 + t / 2, w, t, h);
      colLocal(-w / 2 + t / 2, 0, t, d, h);
      colLocal(w / 2 - t / 2, 0, t, d, h);
      const segW = (w - doorW) / 2;
      colLocal(-(doorW / 2 + segW / 2), d / 2 - t / 2, segW, t, h);
      colLocal(doorW / 2 + segW / 2, d / 2 - t / 2, segW, t, h);
      for (const side of [-1, 1]) colLocal(side * (doorW / 2 + 0.18), d / 2 + 0.14, 0.3, 0.3, h);
      // 지붕 플랫폼
      const roofRect = { minX: e.x - (swap ? d : w) / 2, maxX: e.x + (swap ? d : w) / 2,
        minZ: e.z - (swap ? w : d) / 2, maxZ: e.z + (swap ? w : d) / 2, wallTopY: baseY + h };
      addRoofPlatforms(e.x, e.z, w, d, baseY, h, swap, roofRect);
      // 실내 마루(걷기 단차) + 문 앞 2단 걷기 경사로
      addP(e.x, e.z, swap ? d - 0.1 : w - 0.1, swap ? w - 0.1 : d - 0.1, baseY + 0.24, { step: true });
      const rampW = doorW + 1.1;
      // 두 문 앞 경사로 모두 걷기 단차 경사로(step) — 실내 마루(step 플랫폼)와 같은 경사 판정 제외.
      // 바깥으로 나갈 때 경사로만 경사 판정에 남으면 0.24m 문턱이 급경사로 막혀 점프해야 나갔다.
      const doorRampOpts = { step: true };
      const addDoorRamp = (distA: number, distB: number, hA: number, hB: number) => {
        const ax = e.x + s * distA, az = e.z + c * distA;
        const bx = e.x + s * distB, bz = e.z + c * distB;
        if (Math.abs(s) === 1) {
          addR(Math.min(ax, bx), Math.max(ax, bx), e.z - rampW / 2, e.z + rampW / 2, "x",
            ax < bx ? hA : hB, ax < bx ? hB : hA, "path", doorRampOpts);
        } else {
          addR(e.x - rampW / 2, e.x + rampW / 2, Math.min(az, bz), Math.max(az, bz), "z",
            az < bz ? hA : hB, az < bz ? hB : hA, "path", doorRampOpts);
        }
      };
      addDoorRamp(d / 2 + 1.4, d / 2 + 0.68, baseY - 0.12, baseY + 0.16);
      addDoorRamp(d / 2 + 0.68, d / 2 - 0.05, baseY + 0.16, baseY + 0.24);
      continue;
    }
    // 이하 hub-layout.js buildLayoutElement / buildLayoutProp 의 충돌·플랫폼
    if (e.kind === "terrace") {
      const h = e.h || 3;
      addP(e.x, e.z, e.w || 34, e.d || 6, h + 0.14);
      addC(e.x, e.z, e.w || 34, e.d || 6, h + 0.14);
    } else if (e.kind === "wall") {
      const h = e.h || 4.5, w = e.w || 10, d = e.d || 1.2;
      const cw = Math.abs(c) * w + Math.abs(s) * d, cd = Math.abs(s) * w + Math.abs(c) * d;
      addC(e.x, e.z, cw, cd, baseY + h); addP(e.x, e.z, cw, cd, baseY + h);
    } else if (e.kind === "fence") {
      const h = e.h || 1.1, w = e.w || 4, d = e.d || 0.35;
      const cw = Math.abs(c) * w + Math.abs(s) * d, cd = Math.abs(s) * w + Math.abs(c) * d;
      addC(e.x, e.z, cw, cd, baseY + h); addP(e.x, e.z, cw, cd, baseY + h);
    } else if (e.kind === "table") {
      addC(e.x, e.z, 1.5, 1.0, baseY + 0.85); addP(e.x, e.z, 1.5, 1.0, baseY + 0.85);
    } else if (e.kind === "chest") {
      addC(e.x, e.z, 1.1, 0.75, baseY + 0.85);
    } else if (e.kind === "stall") {
      const w = e.w || 2.4, d = e.d || 1.4;
      const cw = Math.abs(c) * w + Math.abs(s) * d, cd = Math.abs(s) * w + Math.abs(c) * d;
      addC(e.x, e.z, cw, cd, baseY + (e.h || 0.9) + 0.05);
    } else if (e.kind === "gate") {
      if (e.style === "yard_gate") { addP(e.x, e.z, 5.2, 1.4, baseY + 2.9); }
      else for (const lx of [-3.65, -2.6, 2.6, 3.65]) addC(e.x + lx * c, e.z - lx * s, 0.62, 0.62, baseY + 4.2);
    } else if (e.kind === "ramp") {
      const w = e.w || 4.4, d = e.d || 5, axis = e.axis || "z";
      addR(e.x - w / 2, e.x + w / 2, e.z - d / 2, e.z + d / 2, axis, e.h0, e.h1, e.surface || "path");
    } else if (e.kind === "canal") {
      const cw = e.w || 7, cd = e.d || 60;
      waterZones.push({ minX: e.x - cw / 2, maxX: e.x + cw / 2, minZ: e.z - cd / 2, maxZ: e.z + cd / 2, surfaceY: 0.06 });
      const bridges = e.bridges && e.bridges.length ? e.bridges : [e.z - 2];
      const sorted = [...bridges].sort((a: number, b: number) => a - b);
      let segStart = e.z - cd / 2;
      for (const bz of sorted) {
        const segEnd = bz - 1.5;
        if (segEnd > segStart) addC(e.x, (segStart + segEnd) / 2, cw, segEnd - segStart, 0.55, { water: true });
        segStart = bz + 1.5;
      }
      if (e.z + cd / 2 > segStart) addC(e.x, (segStart + e.z + cd / 2) / 2, cw, e.z + cd / 2 - segStart, 0.55, { water: true });
      for (const bz of bridges) {
        addP(e.x, bz, cw + 1.2, 3.0, 0.77);
        for (const sz of [-1, 1]) addC(e.x, bz + sz * 1.4, cw + 1.2, 0.18, 1.3);
        for (const sx of [-1, 1]) {
          const inner = e.x + sx * (cw / 2 + 0.4), outer = e.x + sx * (cw / 2 + 2.0);
          addR(Math.min(inner, outer), Math.max(inner, outer), bz - 1.5, bz + 1.5, "x",
            sx < 0 ? 0.05 : 0.77, sx < 0 ? 0.77 : 0.05, "path");
        }
      }
    } else if (e.kind === "peak") {
      const rad = hubPeakColliderRadius(e, layout.elements, layout.roads || []);
      if (rad > 0.5) addCircle(e.x, e.z, rad, baseY + (e.scale || 8) * 1.76);
    }
  }
  for (const p of layout.props || []) {
    const y = p.baseY || 0, s = p.scale || 1;
    if (p.kind === "crate") addC(p.x, p.z, 0.95, 0.95, y + 0.95);
    else if (p.kind === "jar") addC(p.x, p.z, 0.8, 0.8, y + 1.0);
    else if (p.kind === "cart") addC(p.x, p.z, 1.8, 1.2, y + 1.0);
    else if (p.kind === "well") addC(p.x, p.z, 1.6, 1.6, y + 0.9);
    else if (p.kind === "banner") addC(p.x, p.z, 0.35, 0.35, y + 3.6);
    else if (p.kind === "dummy") addC(p.x, p.z, 0.7 * s, 0.7 * s, y + 2.2 * s);
    else if (p.kind === "incense") addC(p.x, p.z, 1.1 * s, 1.1 * s, y + 1.0 * s);
    else if (p.kind === "tree") addC(p.x, p.z, 0.7, 0.7, y + 5);
    else if (p.kind === "pine") addC(p.x, p.z, 0.7, 0.7, y + 5);
    else if (p.kind === "bamboo") addC(p.x, p.z, 0.8, 0.8, y + 5);
    else if (p.kind === "rock") addC(p.x, p.z, 1.2 * s, 1.2 * s, y + 1.4 * s);
    else if (p.kind === "pagoda") {
      const tiers = Math.max(3, Math.min(6, Math.round(3 + s)));
      let ty = 0.54 * s;
      for (let i = 0; i < tiers; i++) { ty += 0.42 * s; ty += 0.22 * s; }
      addC(p.x, p.z, 1.5 * s, 1.5 * s, y + ty + 0.5 * s);
    }
  }
  return { colliders, platforms, ramps, waterZones };
}

const DT = 1 / 30, SPEED = 5.5, GRAVITY = 18;

// sim.js 의 플레이어 한 틱 이동을 순서 그대로 재현한다:
// adjustMoveForSlope(걷기, 경공 아님) → resolveCollidersSwept(skipWater) → 중력/지면(groundHeight, 낙하 착지).
// depth > 0 이면 문 바깥(로컬 +z), < 0 이면 문 안쪽. 점프는 없다.
function simulateDoorWalk(world: any, hall: any, opts: any = {}) {
  const { colliders, platforms, ramps, waterZones } = world;
  const dir = opts.dir ?? -1;                       // -1: 밖 → 안, +1: 안 → 밖
  const lateral = opts.lateral ?? 0;                // 문 중심선에서 옆으로 띄운 거리 (m)
  const stepDist = opts.stepDist ?? SPEED * DT;     // 한 틱 이동 거리 (m)
  const startDepth = opts.startDepth ?? (dir < 0 ? 4.0 : -2.0);
  const goalDepth = opts.goalDepth ?? (dir < 0 ? -1.2 : 2.6);
  const dt = stepDist / SPEED;                      // 같은 걷기 속도 기준 틱 시간
  const rot = hall.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const doorX = hall.x + s * (hall.d / 2), doorZ = hall.z + c * (hall.d / 2);
  const outX = s, outZ = c, sideX = c, sideZ = -s;  // 문 바깥 방향(로컬 +z), 옆 방향(로컬 +x)
  const startX = doorX + outX * startDepth + sideX * lateral;
  const startZ = doorZ + outZ * startDepth + sideZ * lateral;
  const startY = spawnSurfaceHeightFrom(platforms, colliders, ramps, startX, startZ);
  const pos: any = { x: startX, y: startY, z: startZ };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainFn = (x: number, z: number, feetY: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, feetY);
  let blockedTicks = 0, maxGrade = 0, maxYStep = 0, vy = 0, ticks = 0;
  for (; ticks < 400; ticks++) {
    const dx = dir * outX * stepDist, dz = dir * outZ * stepDist;
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainFn, pos, dx, dz, false);
    if (adj.blocked) blockedTicks++;
    maxGrade = Math.max(maxGrade, adj.grade);
    const fromX = pos.x, fromZ = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    // sim.js 와 같은 규칙: 물 구역 안이면 물 충돌을 건너뛴다
    // (카날이 깔린 도시 가장자리 전각의 문 앞 물길도 실제 게임처럼 걸어 다닐 수 있게)
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fromX, fromZ,
      { skipWater: !!waterAtFrom(waterZones, pos.x, pos.z) });
    const prevY = pos.y;
    const ground = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
    if (pos.y > ground || vy > 0) {
      vy -= GRAVITY * dt; pos.y += vy * dt;
      const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
      if (vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2) { pos.y = g2; vy = 0; }
      else if (pos.y < 0) { pos.y = 0; vy = 0; }
    } else { pos.y = ground; vy = 0; }
    maxYStep = Math.max(maxYStep, Math.abs(pos.y - prevY));
    const depth = (pos.x - doorX) * outX + (pos.z - doorZ) * outZ;
    if (dir < 0 ? depth <= goalDepth : depth >= goalDepth) break;
  }
  const depth = (pos.x - doorX) * outX + (pos.z - doorZ) * outZ;
  return { ok: dir < 0 ? depth <= goalDepth : depth >= goalDepth, depth, ticks, blockedTicks,
    maxGrade, maxYStep, startY, y: pos.y, baseY: hall.baseY || 0 };
}

function simulateWalkIn(world: any, hall: any) {
  const r = simulateDoorWalk(world, hall, { dir: -1 });
  return { ok: r.ok, depth: -r.depth, ticks: r.ticks, startY: r.startY, baseY: r.baseY, adjBlocked: r.blockedTicks > 0 };
}

test("문 앞 걷기: 4m 밖에서 점프 없이 걸어 들어가면 모든 열린 건물 문 안(1.2m)에 닿는다", () => {
  let tested = 0, rot0 = 0, rot90 = 0, rot180 = 0, rot270 = 0;
  const fails: string[] = [];
  for (const layout of layouts) {
    const world = buildWorld(layout);
    for (const h of layout.elements || []) {
      if (!isOpenHall(h)) continue;
      const r = simulateWalkIn(world, h);
      tested++;
      const deg = ((Math.round(((h.rotationY || 0) * 180) / Math.PI) % 360) + 360) % 360;
      if (deg === 0) rot0++; else if (deg === 90) rot90++; else if (deg === 180) rot180++; else rot270++;
      if (!r.ok) fails.push(`${layout.id}/${h.sign} rot${deg}: depth=${r.depth.toFixed(2)} startY=${r.startY.toFixed(2)} baseY=${r.baseY.toFixed(2)}`);
    }
  }
  assert.ok(tested >= 900, `열린 건물 ${tested}채`);
  assert.ok(rot0 > 300 && rot90 > 50 && rot180 > 50 && rot270 > 50,
    `회전 분포 0:${rot0} 90:${rot90} 180:${rot180} 270:${rot270}`);
  assert.deepEqual(fails.slice(0, 20), [], `문 앞 진입 실패 ${fails.length}건`);
  assert.equal(fails.length, 0, `문 앞 진입 실패 총 ${fails.length}건`);
});

// ---------- 2b. 문 앞 걷기 시뮬레이션 (점프 없이 나가기 + 옆/속도 변화) ----------
test("문 앞 걷기(나가기): 문 안 2m에서 4m 밖까지 점프 없이 걸어 나가면 모든 열린 건물의 문턱을 넘는다", () => {
  let tested = 0;
  const fails: string[] = [];
  let blockedHalls = 0;
  for (const layout of layouts) {
    const world = buildWorld(layout);
    for (const h of layout.elements || []) {
      if (!isOpenHall(h)) continue;
      const r = simulateDoorWalk(world, h, { dir: 1 });
      tested++;
      if (r.blockedTicks > 0) blockedHalls++;
      const deg = ((Math.round(((h.rotationY || 0) * 180) / Math.PI) % 360) + 360) % 360;
      if (!r.ok || r.blockedTicks > 0 || r.maxYStep > STEP_UP + 1e-6)
        fails.push(`${layout.id}/${h.sign} rot${deg}: depth=${r.depth.toFixed(2)} blocked=${r.blockedTicks} maxGrade=${r.maxGrade.toFixed(2)} maxYStep=${r.maxYStep.toFixed(2)} y=${r.y.toFixed(2)}`);
    }
  }
  assert.ok(tested >= 900, `열린 건물 ${tested}채`);
  assert.equal(blockedHalls, 0, `문턱(경사)에 막힌 채 ${blockedHalls}채`);
  assert.deepEqual(fails.slice(0, 20), [], `문 앞 진출 실패 ${fails.length}건`);
  assert.equal(fails.length, 0, `문 앞 진출 실패 총 ${fails.length}건`);
});

test("문 앞 걷기: 문 중심선에서 좌우로 0.3m 벗어나도 들어가고 나가기 모두 막히지 않는다", () => {
  let tested = 0;
  const fails: string[] = [];
  for (const layout of layouts) {
    const world = buildWorld(layout);
    for (const h of layout.elements || []) {
      if (!isOpenHall(h)) continue;
      for (const lateral of [-0.3, 0.3]) for (const dir of [-1, 1]) {
        const r = simulateDoorWalk(world, h, { dir, lateral });
        tested++;
        if (!r.ok || r.blockedTicks > 0 || r.maxYStep > STEP_UP + 1e-6)
          fails.push(`${layout.id}/${h.sign} dir=${dir} lat=${lateral}: depth=${r.depth.toFixed(2)} blocked=${r.blockedTicks} maxGrade=${r.maxGrade.toFixed(2)}`);
      }
    }
  }
  assert.ok(tested >= 1800, `시뮬레이션 ${tested}회`);
  assert.deepEqual(fails.slice(0, 20), [], `문 앞 진출입 실패 ${fails.length}건`);
  assert.equal(fails.length, 0, `문 앞 진출입 실패 총 ${fails.length}건`);
});

test("문 앞 걷기: 한 틱 이동 거리(0.15·0.2·0.3·경공 대시 0.53m)가 달라도 문턱이 막히지 않는다", () => {
  // 거점마다 회전이 다른 열린 건물을 최대 4채씩 골라 대표 표본으로 검사한다 (전수는 위 두 테스트).
  let tested = 0;
  const fails: string[] = [];
  for (const layout of layouts) {
    const world = buildWorld(layout);
    const byRot = new Map<number, any>();
    for (const h of layout.elements || []) {
      if (!isOpenHall(h)) continue;
      const deg = ((Math.round(((h.rotationY || 0) * 180) / Math.PI) % 360) + 360) % 360;
      if (!byRot.has(deg)) byRot.set(deg, h);
    }
    const sample = [...byRot.values()];
    for (const h of sample) for (const stepDist of [0.15, 0.2, 0.3, 16 * DT]) for (const dir of [-1, 1]) {
      const r = simulateDoorWalk(world, h, { dir, stepDist });
      tested++;
      if (!r.ok || r.blockedTicks > 0 || r.maxYStep > STEP_UP * 1.5)
        fails.push(`${layout.id}/${h.sign} dir=${dir} step=${stepDist.toFixed(2)}: depth=${r.depth.toFixed(2)} blocked=${r.blockedTicks} maxGrade=${r.maxGrade.toFixed(2)} maxYStep=${r.maxYStep.toFixed(2)}`);
    }
  }
  assert.ok(tested >= 200, `시뮬레이션 ${tested}회`);
  assert.deepEqual(fails.slice(0, 20), [], `문턱 통과 실패 ${fails.length}건`);
  assert.equal(fails.length, 0, `문턱 통과 실패 총 ${fails.length}건`);
});

test("문 앞 단차: 실내 마루(0.24m)는 걷기 단차(step)이고 낮은 단차 충돌은 STEP_UP 안에서 통과한다", () => {
  assert.ok(STEP_UP >= 0.24, "STEP_UP >= 실내 마루 0.24m");
  // 최소 회전 예제: openBuilding 실내 마루와 같은 낮은 마루 1개만으로도 막히지 않아야 한다
  const platforms = [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 0.24, step: true }];
  const colliders = [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 0.24, step: true }]; // 낮은 걷기 단차 충돌
  const ramps: any[] = [];
  const pos = { x: 0, y: 0, z: 6 };
  const surf = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terr = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  for (let i = 0; i < 60; i++) {
    const adj = adjustMoveForSlopeWith(surf, terr, pos, 0, -SPEED * DT, false);
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, pos.x, pos.z + SPEED * DT);
    pos.y = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y);
    if (pos.z < 0.1) break; // 실내에 들어섰을 때의 높이를 본다
  }
  assert.ok(pos.z < 0, `0.24m 단차를 통과해 실내로 (z=${pos.z.toFixed(2)})`);
  assert.ok(Math.abs(pos.y - 0.24) < 1e-6, `마루 높이에 섬 (y=${pos.y})`);
  // 반면 낮은 울타리(1.1m)·물(water)은 여전히 막는다
  const fence = [{ minX: -5, maxX: 5, minZ: -5, maxZ: -4.6, top: 1.1 }];
  const p2 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 40; i++) { p2.z -= SPEED * DT * 0.5; resolveCollidersSweptFrom(fence, [], p2, 0.42, 0, p2.x, p2.z + SPEED * DT * 0.5); }
  assert.ok(p2.z > -4.6, `1.1m 울타리는 막아야 한다 (z=${p2.z.toFixed(2)})`);
  const water = [{ minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 0.55, water: true }];
  const p3 = { x: 0, y: 0, z: 0 };
  resolveCollidersSweptFrom(water, [], p3, 0.42, 0, 0, 0);
  assert.ok(p3.x < -5.3, `물 충돌은 step이 아니고 그대로 막는다 (x=${p3.x.toFixed(2)})`);
});

// ---------- 2c. 합성 openBuilding 문 시뮬레이션 (4회전 × 지상/테라스 위 baseY × 크기) ----------
// 2026-12-30 사용자 제보: "건물에서 밖으로 나갈때 문에 턱이 있는지 자꾸 걸려서 점프해서 나가야하네"
// 원인: 안쪽은 실내 마루(step)라 표면 0m인데 문 앞 경사로 2단은 경사 판정에 남아 표면 0.16~0.24m —
// 나갈 때 한 틱에 0.24m가 솟아 급경사(grade 1.17~1.33 > 0.70)로 막혔다.
function syntheticHallWorld(rotY: number, baseY: number, d: number) {
  const world: any = { colliders: [], platforms: [], ramps: [], waterZones: [] };
  if (baseY > 0) { // 테라스(산악 문파·산채처럼 baseY 높이의 넓은 플랫폼) 위의 전각
    world.platforms.push({ minX: -30, maxX: 30, minZ: -30, maxZ: 30, top: baseY, roofRect: null, step: false });
    world.colliders.push({ minX: -30, maxX: 30, minZ: -30, maxZ: 30, top: baseY, water: false, step: false });
  }
  const hall: any = { kind: "hall", x: 0, z: 0, w: 10, d, h: 4, baseY, rotationY: rotY, sign: "시험 전각" };
  const w2 = buildWorld({ elements: [hall] });
  world.colliders.push(...w2.colliders); world.platforms.push(...w2.platforms);
  world.ramps.push(...w2.ramps); world.waterZones.push(...w2.waterZones);
  return { world, hall };
}

test("문 앞 걷기(합성): 4방향 회전 × 지상/6m 테라스 위 × d=8·12 전각을 점프 없이 들어가고 나간다", () => {
  const fails: string[] = [];
  let tested = 0;
  for (const rotY of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
    for (const baseY of [0, 6])
      for (const d of [8, 12]) {
        const { world, hall } = syntheticHallWorld(rotY, baseY, d);
        for (const dir of [-1, 1]) {
          const r = simulateDoorWalk(world, hall, { dir });
          tested++;
          const deg = Math.round(rotY * 180 / Math.PI);
          if (!r.ok || r.blockedTicks > 0 || r.maxGrade > 0.7 || r.maxYStep > STEP_UP + 1e-6)
            fails.push(`rot${deg} baseY=${baseY} d=${d} dir=${dir}: ok=${r.ok} depth=${r.depth.toFixed(2)} blocked=${r.blockedTicks} maxGrade=${r.maxGrade.toFixed(2)} maxYStep=${r.maxYStep.toFixed(2)}`);
          // 문 안(1.2m)에 들었을 때 발끝은 마루 높이(baseY+0.24), 밖(2.6m)에서는 지면·테라스 높이(baseY)
          if (dir < 0 && Math.abs(r.y - (baseY + 0.24)) > 1e-6)
            fails.push(`rot${deg} baseY=${baseY} d=${d} 문 안 발끝 높이 불일치 y=${r.y.toFixed(3)} (기대 ${(baseY + 0.24).toFixed(2)})`);
          if (dir > 0 && Math.abs(r.y - baseY) > 1e-6)
            fails.push(`rot${deg} baseY=${baseY} d=${d} 문 밖 발끝 높이 불일치 y=${r.y.toFixed(3)} (기대 ${baseY.toFixed(2)})`);
        }
      }
  assert.equal(tested, 32);
  assert.deepEqual(fails, [], `합성 전각 문턱 실패 ${fails.length}건`);
  assert.equal(fails.length, 0, `합성 전각 문턱 실패 총 ${fails.length}건`);
});

test("문 앞 문턱 경사로(step): 경사 판정·지형에서는 빠지고 지면·스폰 높이에는 남는다", () => {
  const { world } = syntheticHallWorld(0, 0, 8);
  const { colliders, platforms, ramps } = world;
  assert.equal(ramps.length, 2, "문 앞 경사로 2단");
  assert.ok(ramps.every((r: any) => r.step === true), "두 경사로 모두 step");
  // 경사 판정 표면 높이는 문 앞 어디서든 0 — 실내 마루 0.24m·경사로가 표면으로 솟지 않는다
  for (const depth of [-2, -1, -0.5, 0, 0.3, 0.68, 1.0, 1.4, 2.0])
    assert.equal(surfaceHeightAtFrom(platforms, colliders, ramps, 0, 4 + depth), 0, `표면 높이 depth=${depth}`);
  // 지면(발끝) 높이는 0 → 0.16 → 0.24m 로 이어진다
  const g = (depth: number, feetY: number) => groundHeightFrom(platforms, ramps, 0, 4 + depth, feetY);
  assert.ok(Math.abs(g(-1, 0.24) - 0.24) < 1e-9, `실내 마루 0.24m (${g(-1, 0.24)})`);
  assert.ok(Math.abs(g(0.68, 0.16) - 0.16) < 1e-9, `경사로 이음매 0.16m (${g(0.68, 0.16)})`);
  assert.ok(Math.abs(g(1.4, 0) - 0) < 1e-9, `경사로 바깥 끝 0m (${g(1.4, 0)})`);
  let prev = Infinity;
  for (let depth = -2; depth <= 2.001; depth += 0.05) {
    const h = g(depth, 0.24);
    assert.ok(h <= prev + 1e-9, `발끝 지면 높이가 밖으로 갈수록 낮아진다 depth=${depth.toFixed(2)} ${h} > ${prev}`);
    prev = h;
  }
  // 지형(경사도·미끄러짐)으로는 보지 않는다: 문 앞 경사·거친 노면 없음
  const t = terrainAtFrom(platforms, colliders, ramps, [], 0, 4.3, 0.24);
  assert.equal(t.grade, 0, "문 앞 지형 경사 0");
  assert.equal(t.rough, false, "문 앞 거친 노면 아님");
  // 스폰 높이는 경사로·마루를 그대로 반영한다
  assert.ok(Math.abs(spawnSurfaceHeightFrom(platforms, colliders, ramps, 0, 4.0) - 0.24) < 0.03,
    `문턱 스폰 높이 (${spawnSurfaceHeightFrom(platforms, colliders, ramps, 0, 4.0)})`);
});

test("급경사 보호: 폭 3m에 3m 솟는 진짜 비탈(경사도 1.0)은 여전히 막고 미끄러뜨린다", () => {
  const platforms: any[] = [], colliders: any[] = [];
  const ramps = [{ minX: -3, maxX: 3, minZ: -10, maxZ: -7, axis: "z", h0: 3, h1: 0, kind: "rough", step: false }];
  const pos = { x: 0, y: 0, z: -6 };
  const surf = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terr = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  let blocked = 0;
  for (let i = 0; i < 20; i++) {
    const adj = adjustMoveForSlopeWith(surf, terr, pos, 0, -SPEED * DT, false);
    if (adj.blocked) blocked++;
    pos.x += adj.dx; pos.z += adj.dz;
  }
  assert.ok(blocked > 0, "경사도 1.0 비탈은 막혀야 한다");
  assert.ok(pos.z > -7.35 && surf(pos.x, pos.z) < 0.35,
    `비탈 발치에서 멈춘다 (z=${pos.z.toFixed(2)}, 표면 ${surf(pos.x, pos.z).toFixed(2)}m)`);
  // 절벽처럼 표면이 한 틱에 솟아도(테라스: 플랫폼+측면 충돌체, 경사로 없음) 막힌다
  const plat = [{ minX: -3, maxX: 3, minZ: -20, maxZ: -7, top: 2.0, roofRect: null, step: false }];
  const pcol = [{ minX: -3, maxX: 3, minZ: -20, maxZ: -7, top: 2.0, water: false, step: false }];
  const p2 = { x: 0, y: 0, z: -6 };
  for (let i = 0; i < 20; i++) {
    const adj = adjustMoveForSlopeWith((x, z) => surfaceHeightAtFrom(plat, pcol, [], x, z),
      (x, z, fy) => terrainAtFrom(plat, pcol, [], [], x, z, fy), p2, 0, -SPEED * DT, false);
    p2.x += adj.dx; p2.z += adj.dz;
  }
  assert.ok(p2.z > -7.01 && surfaceHeightAtFrom(plat, pcol, [], p2.x, p2.z) === 0,
    `2m 절벽 앞에서 멈춘다 (z=${p2.z.toFixed(2)})`);
});

test("문턱 경사로 배선: openBuilding 문 앞 두 경사로만 step으로 등록되고 산길·비탈 경사로는 그대로다", () => {
  const hubTpl = readFileSync(new URL("../src/game/hub-templates.js", import.meta.url), "utf8");
  const core = readFileSync(new URL("../src/game/collision-core.js", import.meta.url), "utf8");
  const phys = readFileSync(new URL("../src/game/physics.js", import.meta.url), "utf8");
  const doorBlock = hubTpl.slice(hubTpl.indexOf("const addDoorRamp"), hubTpl.indexOf("addDoorRamp(d / 2 + 1.4"));
  assert.equal((doorBlock.match(/addRamp\(/g) || []).length, 2, "문 앞 경사로 2단 호출");
  assert.equal((doorBlock.match(/\{ step: true \}/g) || []).length, 2, "문 앞 두 경사로 모두 { step: true }");
  assert.ok(!/addRamp\([^;]*"rough"[^;]*step/.test(hubTpl), "거친 비탈 경사로는 step이 아니다");
  assert.match(phys, /step: !!opts\.step/);
  assert.equal((core.match(/if \(r\.step\) continue;/g) || []).length, 2,
    "collision-core 의 surfaceHeightAtFrom·terrainAtFrom 둘 다 step 경사로를 건너뛴다");
  // 레이아웃을 그대로 재현했을 때 step 경사로는 열린 건물당 문 앞 2단뿐 (산길·비탈·다리 경사로는 그대로)
  for (const layout of layouts) {
    const world = buildWorld(layout);
    const nDoor = (layout.elements || []).filter(isOpenHall).length * 2;
    assert.equal(world.ramps.filter((r: any) => r.step).length, nDoor, `${layout.id}: step 경사로는 문 앞 ${nDoor}개뿐`);
  }
});

// ---------- 3. 야외 산봉우리 충돌 ----------
test("야외 산: 충돌 반경이 산 지오메트리(본봉·곁봉·산록)의 실제 최대 밑면 반지름을 덮는다", () => {
  const baseMax = peakBaseRadiusMax();
  assert.ok(baseMax > 1.0 && baseMax < 1.35, `변형 6종 밑면 최대 반지름 ${baseMax.toFixed(4)}`);
  for (let v = 0; v < 6; v++) assert.ok(peakVariantBaseRadius(v) <= baseMax + 1e-12);
  for (const size of [4, 6, 8, 10, 15.84, 21.6]) {
    const fp = mountainPeakFootprint(size, { ridges: 2, skirt: true });
    assert.ok(fp >= size * baseMax, "본봉 밑면을 덮는다");
    assert.ok(fp >= size * 0.64 + size * 0.62 * baseMax, "곁봉 최대 도달을 덮는다");
    assert.ok(fp >= size * 1.22 * baseMax, "산록 최대 도달을 덮는다");
    // 예전 wilderness 충돌체(s2*0.9 정사각형, 반폭 0.45*s2)와 비교 — 3.2배 이상 커져야 한다
    assert.ok(fp > size * 0.45 * 3.0, `예전 반폭 ${size * 0.45} 대비 충분히 큼 (${fp.toFixed(2)})`);
    const noSkirt = mountainPeakFootprint(size, { ridges: 2, skirt: false });
    assert.ok(noSkirt >= size * 0.64 + size * 0.62 * baseMax && noSkirt > size * baseMax);
  }
});

test("야외 산: 관도·다리 중심선 통행로(반폭 2.75m+여유)를 막는 봉우리 자리는 건너뛴다", () => {
  const seg = [{ ax: 0, az: 0, bx: 100, bz: 0 }];
  const r = mountainPeakFootprint(8, { ridges: 2, skirt: true });
  const limit = r + WILD_ROAD_HALF + 0.5;
  assert.equal(peakClearOfRoutes(50, limit - 0.1, r, seg), false, "길 가장자리 안쪽은 막힘");
  assert.equal(peakClearOfRoutes(50, limit + 0.1, r, seg), true, "길 가장자리 밖은 통행 가능");
  assert.equal(peakClearOfRoutes(50, 0, r, seg), false, "길 한가운데는 막힘");
  // 길이 없는 곳, 길 끝 너머
  assert.equal(peakClearOfRoutes(50, 60, r, seg), true);
  assert.equal(peakClearOfRoutes(200, 0, r, seg), true);
  // wilderness.js 가 실제로 이 두 함수(반경·길 검사)로 충돌체를 세우는지 소스 배선 확인
  const src = readFileSync(new URL("../src/game/wilderness.js", import.meta.url), "utf8");
  assert.match(src, /mountainPeakFootprint\(s2, \{ ridges: 2, skirt: true \}\)/);
  assert.match(src, /peakClearOfRoutes\(wxP, wzP, footprint, segs\)/);
  assert.match(src, /addCircleCollider\(x, z, footprint,/);
  assert.match(src, /replaceTerrainFromChunks\(wildChunks\.values\(\)\)/);
});

test("거점 산(peak): 모든 거점 봉우리에 건물·길을 막지 않는 원형 충돌체가 붙는다", () => {
  let peaks = 0;
  for (const layout of layouts) {
    const roads = layout.roads || [];
    for (const p of (layout.elements || []).filter((e: any) => e.kind === "peak")) {
      peaks++;
      const r = hubPeakColliderRadius(p, layout.elements, roads);
      assert.ok(r > 0.5, `${layout.id} peak (${p.x},${p.z}) 반경 ${r}`);
      assert.ok(r <= mountainPeakFootprint(p.scale || 8, { ridges: 2, skirt: !!p.skirtColor }) + 1e-9);
      // 어떤 건물·담장·문·노점·탁자·상자·운하·연무장·길도 침범하지 않는다
      for (const e of layout.elements || []) {
        if (e === p || !OBSTACLE_KINDS.has(e.kind)) continue;
        const gap = rectGap(p.x, p.z, elementObstacleRect(e));
        assert.ok(gap >= r + 0.49, `${layout.id} peak(${p.x},${p.z}) r=${r.toFixed(1)} 가 ${e.kind}${e.sign ? " " + e.sign : ""} gap ${gap.toFixed(1)} 침범`);
      }
      for (const rd of roads) {
        const gap = rectGap(p.x, p.z, rectOf(rd, rd.w, rd.d));
        assert.ok(gap >= r + 0.49, `${layout.id} peak(${p.x},${p.z}) 가 길 (${rd.x},${rd.z}) 침범`);
      }
    }
  }
  assert.equal(peaks, 39, "거점 산 39개");
});

test("야외 청크 스트리밍: 활성 청크 충돌만 남기고 인덱스·캐시를 버린다 (낡은 충돌 금지)", () => {
  const colliders: any[] = [], platforms: any[] = [], waterZones: any[] = [];
  const A = { colliders: [{ minX: -1, maxX: 1, minZ: -1, maxZ: 1, top: 5 }], platforms: [{ minX: 0, maxX: 1, minZ: 0, maxZ: 1, top: 1 }], waterZones: [] };
  const B = { colliders: [{ minX: 9, maxX: 11, minZ: -1, maxZ: 1, top: 5 }], platforms: [], waterZones: [{ minX: 0, maxX: 0, minZ: 0, maxZ: 0, surfaceY: 0.06 }] };
  const C = { colliders: [{ minX: -11, maxX: -9, minZ: -1, maxZ: 1, top: 5 }], platforms: [], waterZones: [] };
  const firstA = A.colliders[0];
  replaceWorldFromChunks(colliders, platforms, waterZones, [A, B]);
  assert.equal(colliders.length, 2);
  // A 자리(0,0)는 막히고, B 자리(10,0)도 막힌다
  let p = { x: 0, y: 0, z: 0 };
  resolveCollidersSweptFrom(colliders, [], p, 0.42, 0, 0.9, 0);
  assert.ok(Math.abs(p.x) >= 1.42 - 1e-6, "A 충돌체가 밀어낸다");
  // 청크 교체: 첫 원소(A)와 길이가 같은 C(1개)만 남긴다 — 길이·첫 원소가 같아도 내용이 바뀐다
  replaceWorldFromChunks(colliders, platforms, waterZones, [C]);
  assert.equal(colliders.length, 1);
  assert.equal(colliders[0], C.colliders[0]);
  assert.equal(platforms.length, 0, "이전 청크 플랫폼 제거");
  assert.equal(waterZones.length, 0, "이전 청크 물 구역 제거");
  // A 자리는 이제 통과, C 자리는 막힌다
  p = { x: 0, y: 0, z: 0 };
  resolveCollidersSweptFrom(colliders, [], p, 0.42, 0, 0.9, 0);
  assert.ok(Math.abs(p.x) < 1e-9, "사라진 청크 A 충돌체는 더 이상 막지 않는다");
  p = { x: -10, y: 0, z: 0 };
  resolveCollidersSweptFrom(colliders, [], p, 0.42, 0, -8.9, 0);
  assert.ok(p.x >= -8.58 - 1e-6, "새 청크 C 충돌체가 막는다");
  assert.notEqual(firstA, colliders[0]);
});
