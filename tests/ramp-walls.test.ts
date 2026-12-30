// 경사로 옆면·밑면 옹벽/차단 회귀 테스트 (2026-12-31 사용자 제보, 무당산 wudang)
// "그라고 이렇게 경사면만든것들 옆을 막아야할것같아 저 밑으로 들어가는건 좀 이상한것같아."
//
// 검증 범위 (src/game/ramp-walls.js 순수 기하 + collision-core.js 실제 이동 판정):
//  1) 전 29거점 중 10거점·35개 ramp 전부: 외곽 노출 옆면 54 · 다른 비탈에 묻힌 옆면 16 · 뜬 끝단 옹벽 2 = 옹벽 조각 56.
//     노출 옆면마다 옹벽 메시 조각(사다리꼴/삼각 단면 × 0.35m 두께, 지면 y=0까지)과 계단식 차단 콜라이더가 생기고,
//     콜라이더는 옹벽 몸통(가장자리에서 0.37m 안쪽)에만 있어 경사로 한가운데 보행로를 건드리지 않는다.
//  2) wudang/shaolin/magyo_hq 의 넓은 rough 위에 얹힌 path: 안쪽 옆면은 묻힘 → 옹벽·콜라이더 0
//     (거친 비탈을 가로질러 걷다가 보이지 않는 벽에 막히지 않는다).
//  3) wudang 지면에서 경사로 옆(x=±50.4, z≈65~108)으로 밀고 들어가면 막힌다 · 정면(z 112→61.6) 오르내리기는 통과 ·
//     rough 위(x=30→-25, z=80)를 가로질러 path를 넘나들어도 통과 · 경사로 가장자리(x=50.0) 위 보행도 통과.
//  4) wudang 양쪽 axis:"x" 경사로(10.55→6.41 · 6.41→12.61): 옆 차단 + 경사로 위 보행(옛 테라스 경계까지).
//  5) magyo_hq 다단 경사로(12.61→8.47→4.33→0) 정면 하강 통과 · wing 테라스에서 옆 차단 ·
//     공중에 뜬 slope 끝단(2.95m) 수직 옹벽 + 지면 차단.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, spawnSurfaceHeightFrom, rampHeightAt as coreRampHeightAt,
} from "../src/game/collision-core.js";
import {
  rampFootprint, rampHeightAt, isBuriedInside, endGap, rampWallPlan, rampWallPlans, hasUnderGap,
  wallPieceGeometry, RAMP_WALL_THICK, RAMP_WALL_INSET, RAMP_WALL_TOP_LIP, RAMP_UNDER_GAP_MIN,
  sideNames, sideCoord,
} from "../src/game/ramp-walls.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const layoutOf = (id: string) => layouts.find((l) => l.id === id);
const rampsOf = (l: any) => (l.elements || []).filter((e: any) => e.kind === "ramp");

// ── hub-layout.js buildLayoutElement / buildLayoutProp 의 충돌·플랫폼을 그대로 재현하고
//    ramp 에는 ramp-walls.js 계획의 옹벽 차단 콜라이더를 추가한다 (navigation-clearance.test.ts 와 같은 방식).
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
  const addRoofPlatforms = (x: number, z: number, w: number, d: number, baseY: number, h: number, rot90: boolean, roofRect: any) => {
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
      const w = e.w || 8, d = e.d || 6, h = e.h || 3.4;
      if (!open) {
        const cw = Math.abs(c) * w + Math.abs(s) * d, cd = Math.abs(s) * w + Math.abs(c) * d;
        addC(e.x, e.z, cw, cd, baseY + h); continue;
      }
      const colLocal = colLocalFactory(e, baseY, c, s);
      const t = 0.35, doorW = w >= 9 ? 2.2 : 1.8;
      colLocal(0, -d / 2 + t / 2, w, t, h);
      colLocal(-w / 2 + t / 2, 0, t, d, h);
      colLocal(w / 2 - t / 2, 0, t, d, h);
      const segW = (w - doorW) / 2;
      colLocal(-(doorW / 2 + segW / 2), d / 2 - t / 2, segW, t, h);
      colLocal(doorW / 2 + segW / 2, d / 2 - t / 2, segW, t, h);
      for (const side of [-1, 1]) colLocal(side * (doorW / 2 + 0.18), d / 2 + 0.14, 0.3, 0.3, h);
      const roofRect = { minX: e.x - (swap ? d : w) / 2, maxX: e.x + (swap ? d : w) / 2,
        minZ: e.z - (swap ? w : d) / 2, maxZ: e.z + (swap ? w : d) / 2, wallTopY: baseY + h };
      addRoofPlatforms(e.x, e.z, w, d, baseY, h, swap, roofRect);
      addP(e.x, e.z, swap ? d - 0.1 : w - 0.1, swap ? w - 0.1 : d - 0.1, baseY + 0.24, { step: true });
      const rampW = doorW + 1.1;
      const addDoorRamp = (distA: number, distB: number, hA: number, hB: number) => {
        const ax = e.x + s * distA, az = e.z + c * distA;
        const bx = e.x + s * distB, bz = e.z + c * distB;
        if (Math.abs(s) === 1) addR(Math.min(ax, bx), Math.max(ax, bx), e.z - rampW / 2, e.z + rampW / 2, "x",
          ax < bx ? hA : hB, ax < bx ? hB : hA, "path", { step: true });
        else addR(e.x - rampW / 2, e.x + rampW / 2, Math.min(az, bz), Math.max(az, bz), "z",
          az < bz ? hA : hB, az < bz ? hB : hA, "path", { step: true });
      };
      addDoorRamp(d / 2 + 1.4, d / 2 + 0.68, baseY - 0.12, baseY + 0.16);
      addDoorRamp(d / 2 + 0.68, d / 2 - 0.05, baseY + 0.16, baseY + 0.24);
      continue;
    }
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
      if (e.style === "yard_gate") addP(e.x, e.z, 5.2, 1.4, baseY + 2.9);
      else for (const lx of [-3.65, -2.6, 2.6, 3.65]) addC(e.x + lx * c, e.z - lx * s, 0.62, 0.62, baseY + 4.2);
    } else if (e.kind === "ramp") {
      const w = e.w || 4.4, d = e.d || 5, axis = e.axis || "z";
      addR(e.x - w / 2, e.x + w / 2, e.z - d / 2, e.z + d / 2, axis, e.h0, e.h1, e.surface || "path");
      // ★ 이번 수정: 옹벽 차단 콜라이더 (hub-layout.js case "ramp" 와 같은 배선)
      for (const col of rampWallPlan(e, layout.elements).colliders) addC(col.x, col.z, col.w, col.d, col.top);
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
  }
  return { colliders, platforms, ramps, waterZones };
}

// sim.js 플레이어 한 틱과 같은 순서: 경사 조정 → 충돌(스웹) → 중력/지면 → 충돌.
const DT = 1 / 30, SPEED = 5.5, GRAVITY = 18, RADIUS = 0.42;
function walk(world: any, sx: number, sz: number, dirx: number, dirz: number, ticks = 300, opts: any = {}) {
  const { colliders, platforms, ramps } = world;
  const len = Math.hypot(dirx, dirz) || 1; dirx /= len; dirz /= len;
  const pos: any = { x: sx, y: opts.startY ?? spawnSurfaceHeightFrom(platforms, colliders, ramps, sx, sz), z: sz };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainFn = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  let vy = 0, blockedTicks = 0;
  const path: Array<{ x: number; y: number; z: number }> = [{ ...pos }];
  for (let t = 0; t < ticks; t++) {
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainFn, pos, dirx * SPEED * DT, dirz * SPEED * DT, false);
    if (adj.blocked) blockedTicks++;
    const fx = pos.x, fz = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, RADIUS, pos.y, fx, fz, {});
    const prevY = pos.y;
    const g = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
    if (pos.y > g || vy > 0) {
      vy -= GRAVITY * DT; pos.y += vy * DT;
      const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
      if (vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2) { pos.y = g2; vy = 0; }
      else if (pos.y < 0) { pos.y = 0; vy = 0; }
    } else { pos.y = g; vy = 0; }
    resolveCollidersSweptFrom(colliders, [], pos, RADIUS, pos.y, pos.x, pos.z, {});
    path.push({ x: pos.x, y: pos.y, z: pos.z });
  }
  return { x: pos.x, y: pos.y, z: pos.z, blockedTicks, path };
}
// 경로의 어느 순간이든 경사로 슬래브 밑(속이 빈 틈)에 들어갔는가
function dippedUnderRamp(path: Array<{ x: number; y: number; z: number }>, layout: any) {
  for (const p of path) {
    for (const r of rampsOf(layout)) {
      const fp = rampFootprint(r);
      if (p.x <= fp.minX + 0.05 || p.x >= fp.maxX - 0.05 || p.z <= fp.minZ + 0.05 || p.z >= fp.maxZ - 0.05) continue;
      if (rampHeightAt(r, p.x, p.z) > p.y + 0.6) return { at: p, r };
    }
  }
  return null;
}

// ---------- 1. 전 거점 옹벽·차단 계획 ----------
test("경사로 옹벽: 10거점 35개 ramp — 노출 옆면 54 · 묻힘 16 · 뜬 끝단 2 · 옹벽 56장 · 차단 띠 전부 유효", () => {
  const hubs: string[] = [];
  let ramps = 0, exposed = 0, buried = 0, endWalls = 0, pieces = 0, colliders = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const rs = rampsOf(layout);
    if (!rs.length) continue;
    hubs.push(layout.id);
    for (const el of rs) {
      ramps++;
      const plan = rampWallPlan(el, layout.elements);
      const fp = plan.footprint;
      const byCount: Record<string, number> = {};
      for (const s of plan.sides) {
        if (s.buried) {
          buried++;
          if (s.piece) bad.push(`${layout.id} ${fp.surface} ${s.side}: 묻힌 옆면에 옹벽 조각이 있다`);
        } else {
          exposed++;
          if (!s.piece) { bad.push(`${layout.id} ${fp.surface} ${s.side}: 노출 옆면에 옹벽 조각이 없다`); continue; }
          const pc = s.piece;
          // 바깥면은 가장자리에서 0.02m 안쪽, 안쪽면은 두께 0.35m → 콜라이더·옹벽 모두 슬래브 몸통 안
          const edge = sideCoord(fp, s.side);
          const out = Math.min(Math.abs(pc.cOut - edge), Math.abs(pc.cIn - edge));
          const inn = Math.max(Math.abs(pc.cOut - edge), Math.abs(pc.cIn - edge));
          if (Math.abs(out - RAMP_WALL_INSET) > 1e-6 || Math.abs(inn - (RAMP_WALL_INSET + RAMP_WALL_THICK)) > 1e-6)
            bad.push(`${layout.id} ${fp.surface} ${s.side}: 옹벽 두께·안쪽 거리 ${out.toFixed(3)}/${inn.toFixed(3)}`);
          if (pc.baseY !== 0) bad.push(`${layout.id} ${fp.surface} ${s.side}: 옹벽 바닥 ${pc.baseY} ≠ 0`);
          const aMin = fp.axis === "z" ? fp.minZ : fp.minX, aMax = fp.axis === "z" ? fp.maxZ : fp.maxX;
          if (pc.a0 < aMin || pc.a1 > aMax) bad.push(`${layout.id} ${fp.surface} ${s.side}: 옹벽이 진행 범위 밖`);
          // 윗선은 경사로 보행면 + LIP — 슬래브 속에 숨어 틈이 없다
          if (Math.abs(pc.top0 - (rampHeightAt(el, ...(fp.axis === "z" ? [pc.cOut, pc.a0] : [pc.a0, pc.cOut])) + RAMP_WALL_TOP_LIP)) > 1e-6)
            bad.push(`${layout.id} ${fp.surface} ${s.side}: 옹벽 윗선이 보행면과 틈`);
          if (s.maxHeight > RAMP_UNDER_GAP_MIN && pc.maxTop < s.maxHeight) bad.push(`${layout.id} ${fp.surface} ${s.side}: 옹벽이 높이를 못 채움`);
        }
      }
      for (const e of plan.ends) {
        if (e.needsWall) {
          endWalls++;
          if (!e.piece) bad.push(`${layout.id} ${fp.surface} end ${e.end}: 뜬 끝단인데 옹벽이 없다`);
          if (e.gap <= RAMP_UNDER_GAP_MIN) bad.push(`${layout.id} ${fp.surface} end ${e.end}: 틈 ${e.gap}인데 끝단 옹벽`);
        } else if (e.piece) bad.push(`${layout.id} ${fp.surface} end ${e.end}: 지지되는 끝단에 옹벽이 있다`);
      }
      pieces += plan.pieces.length; colliders += plan.colliders.length;
      if (plan.pieces.length !== plan.exposedSides + plan.endWalls)
        bad.push(`${layout.id} ${fp.surface} ${fp.axis}: 조각 수 ${plan.pieces.length} ≠ 노출 ${plan.exposedSides}+끝단 ${plan.endWalls}`);
      if (plan.underGap !== (plan.exposedSides > 0 || plan.endWalls > 0))
        bad.push(`${layout.id} ${fp.surface}: underGap 판정 불일치`);
      // 차단 띠: 모두 옹벽 몸통(가장자리 0.37m 안) 안에 있고, top 은 띠 최저 보행 높이 - 0.05
      for (const c of plan.colliders) {
        byCount[c.kind] = (byCount[c.kind] || 0) + 1;
        const minX = c.x - c.w / 2, maxX = c.x + c.w / 2, minZ = c.z - c.d / 2, maxZ = c.z + c.d / 2;
        if (minX < fp.minX - 1e-6 || maxX > fp.maxX + 1e-6 || minZ < fp.minZ - 1e-6 || maxZ > fp.maxZ + 1e-6)
          bad.push(`${layout.id} ${fp.surface}: 차단 띠가 발자국 밖 (${c.x},${c.z})`);
        if (c.top <= 0.55) bad.push(`${layout.id} ${fp.surface}: 걷기 단차 이하 띠 top=${c.top}`);
      }
      if (plan.exposedSides > 0 && plan.colliders.length === 0) bad.push(`${layout.id} ${fp.surface}: 노출 옆면인데 차단 띠 0`);
    }
  }
  assert.deepEqual(hubs.sort(), ["chongqing", "diancang", "emei", "huashan", "kongtong", "kunlun", "magyo_hq", "shaolin", "wudang", "wuhan"]);
  assert.equal(ramps, 35, "전 거점 ramp 35개");
  assert.equal(exposed, 54, "노출 옆면 54");
  assert.equal(buried, 16, "묻힌 옆면 16 (rough 위 path 8개 × 좌우)");
  assert.equal(endWalls, 2, "뜬 끝단 옹벽 2 (magyo_hq 바깥 slope 끝)");
  assert.equal(pieces, 56, "옹벽 조각 56장");
  assert.ok(colliders > 900, `차단 띠 ${colliders}개`);
  assert.deepEqual(bad, [], `옹벽 계획 이상 ${bad.length}건`);
});

test("경사로 옹벽 메시: 56장 전부 유한한 정점·바깥면 노멀·CCW 와인딩·지면(y=0)까지 닫힘", () => {
  let checked = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    for (const item of rampWallPlans(layout.elements)) {
      const { el, plan } = item as any;
      for (const pc of plan.pieces) {
        checked++;
        const g = wallPieceGeometry(pc);
        if (g.positions.length !== 24 * 3 || g.indices.length !== 12 * 3) bad.push(`${layout.id}: 정점 ${g.positions.length} 삼각형 ${g.indices.length}`);
        if (![...g.positions, ...g.normals, ...g.uvs].every((v) => Number.isFinite(v))) bad.push(`${layout.id}: NaN`);
        // 첫 면(바깥면)의 노멀은 경사로 안쪽(cIn) 반대 방향, 즉 바깥(cOut)을 향한다
        const n0 = g.normals.slice(0, 3);
        const alongAxis = pc.alongAxis;
        const crossComp = alongAxis === "z" ? n0[0] : n0[2];
        const expectSign = pc.cOut > pc.cIn ? 1 : -1;
        if (Math.sign(crossComp) !== expectSign || Math.abs(Math.abs(crossComp) - 1) > 1e-6)
          bad.push(`${layout.id} ${pc.kind} ${pc.side}: 바깥면 노멀 ${n0}`);
        // 와인딩: 첫 삼각형 (i0,i1,i2) 의 기하 노멀이 정점 노멀과 같은 방향
        const P = (i: number) => [g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]];
        const [a, b, c] = [P(g.indices[0]), P(g.indices[1]), P(g.indices[2])];
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const gn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        if (gn[0] * n0[0] + gn[1] * n0[1] + gn[2] * n0[2] <= 0) bad.push(`${layout.id} ${pc.kind} ${pc.side}: 와인딩 반대`);
        // 높이: 정점 y 최솟값 = 옹벽 바닥 0, 최댓값 = 윗선
        const ys = []; for (let i = 0; i < g.positions.length; i += 3) ys.push(g.positions[i + 1]);
        if (Math.abs(Math.min(...ys) - pc.baseY) > 1e-6) bad.push(`${layout.id}: 바닥 ${Math.min(...ys)}`);
        if (Math.abs(Math.max(...ys) - Math.max(pc.top0, pc.top1)) > 1e-5) bad.push(`${layout.id}: 윗선 ${Math.max(...ys)}`);
        // 두께 0.35 · 옹벽 윗선은 항상 경사로 보행면 위 +0.02 (LIP) — 슬래브 속에 숨는다
        const fp = rampFootprint(el);
        const edge = sideCoord(fp, pc.side);
        if (Math.abs(Math.abs(pc.cOut - pc.cIn) - RAMP_WALL_THICK) > 1e-6) bad.push(`${layout.id}: 두께`);
        if (Math.min(Math.abs(pc.cOut - edge), Math.abs(pc.cIn - edge)) < RAMP_WALL_INSET - 1e-6) bad.push(`${layout.id}: 옹벽이 슬래브 밖`);
      }
    }
  }
  assert.equal(checked, 56);
  assert.deepEqual(bad, [], `메시 이상 ${bad.length}건`);
});

// ---------- 2. rough 위 path — 안쪽 옆면에는 벽이 안 생긴다 ----------
test("rough 위 path: wudang·shaolin·magyo_hq 안쪽 옆면은 묻힘 → 옹벽·차단 0, 바깥 rough 옆면은 막힘", () => {
  const wudang = layoutOf("wudang"), shaolin = layoutOf("shaolin"), magyo = layoutOf("magyo_hq");
  // wudang 남쪽: path(w=19.6) ⊂ rough(w=100.8), 같은 위치·높이
  const wdPath = wudang.elements.find((e: any) => e.kind === "ramp" && e.surface === "path" && e.axis === "z");
  const wdRough = wudang.elements.find((e: any) => e.kind === "ramp" && e.surface === "rough" && e.z === wdPath.z);
  const pPlan = rampWallPlan(wdPath, wudang.elements), rPlan = rampWallPlan(wdRough, wudang.elements);
  assert.equal(pPlan.exposedSides, 0, "wudang path 옆면은 모두 묻힘");
  assert.equal(pPlan.pieces.length, 0, "wudang path 옹벽 0장");
  assert.equal(pPlan.colliders.length, 0, "wudang path 차단 콜라이더 0");
  assert.equal(hasUnderGap(wdPath, wudang.elements), false, "path 밑 틈 없음(rough가 채움)");
  for (const s of pPlan.sides) { assert.ok(s.buried); assert.equal(s.buriedBy, wdRough); }
  assert.equal(rPlan.exposedSides, 2, "wudang rough 좌우 옆면은 노출");
  assert.equal(rPlan.pieces.length, 2);
  assert.equal(hasUnderGap(wdRough, wudang.elements), true);
  assert.equal(isBuriedInside(wdRough, "minX", wudang.elements), null);

  // shaolin: path(w=22.4) ⊂ rough(w=190.4)
  const sl = rampsOf(shaolin);
  const slPath = sl.find((e: any) => e.surface === "path");
  assert.equal(rampWallPlan(slPath, shaolin.elements).pieces.length, 0, "shaolin path 옹벽 0");
  assert.equal(rampWallPlan(slPath, shaolin.elements).colliders.length, 0, "shaolin path 차단 0");
  assert.ok(rampWallPlan(sl.find((e: any) => e.surface === "rough"), shaolin.elements).exposedSides === 2);

  // magyo_hq: path 3개가 모두 rough 안(같은 중심 또는 x=±28 치우침) — 높이까지 같다
  const mg = rampsOf(magyo);
  const mgPaths = mg.filter((e: any) => e.surface === "path");
  assert.equal(mgPaths.length, 3);
  for (const p of mgPaths) {
    const plan = rampWallPlan(p, magyo.elements);
    assert.equal(plan.exposedSides, 0, `magyo path (${p.x},${p.z}) 옆면 묻힘`);
    assert.equal(plan.pieces.length, 0);
    assert.equal(plan.colliders.length, 0);
    assert.equal(hasUnderGap(p, magyo.elements), false);
    assert.ok(plan.sides.every((s: any) => s.buriedBy && s.buriedBy.surface === "rough"));
  }
  const mgRoughs = mg.filter((e: any) => e.surface === "rough");
  for (const r of mgRoughs) {
    const plan = rampWallPlan(r, magyo.elements);
    assert.equal(plan.exposedSides, 2, `magyo rough (${r.x},${r.z}) 좌우 노출`);
    assert.ok(plan.pieces.length >= 2);
    assert.ok(plan.colliders.length > 0);
  }
});

// ---------- 3. wudang 남쪽 경사로: 옆 차단 · 정면 보행 · rough 위 path 가로지르기 ----------
const wudang = layoutOf("wudang");
const wudangWorld = buildWorld(wudang);

test("wudang 옆면 차단: 지면(x=±56)에서 경사로 옆(x=±50.4)으로 밀고 들어가면 슬래브 밑으로 못 들어간다", () => {
  for (const z of [66, 72, 80, 90, 100]) {
    for (const side of [-1, 1]) {
      const r = walk(wudangWorld, side * 56, z, -side, 0, 220);
      const edge = side * 50.4;
      // 가장자리 + 플레이어 반경 밖에서 멈춘다 (밑으로 파고든 순간 0)
      assert.ok(side * r.x >= 50.4 + 0.42 - 0.03, `z=${z} side=${side}: x=${r.x.toFixed(2)} (edge ${edge})`);
      assert.ok(Math.abs(r.y) < 0.05, `z=${z}: 지면에 남아야 y=0 (y=${r.y.toFixed(2)})`);
      assert.equal(dippedUnderRamp(r.path, wudang), null, `z=${z} side=${side}: 경사로 밑 진입!`);
    }
  }
  // 낮은 끝 근처(z=104~110, 경사로 높이 0.25~1.0m): 급경사 판정·차단 띠에 막혀 발자국 밖에서 멈춘다
  for (const z of [104, 106, 108, 110]) {
    for (const side of [-1, 1]) {
      const r = walk(wudangWorld, side * 56, z, -side, 0, 220);
      assert.ok(side * r.x >= 50.4 - 0.02, `z=${z} side=${side}: 발자국 안으로 침범 x=${r.x.toFixed(2)}`);
      assert.equal(dippedUnderRamp(r.path, wudang), null, `z=${z} side=${side}: 경사로 밑 진입!`);
    }
  }
});

test("wudang 정면 보행: z 112→61.6 위로 올라가 테라스(무당송)에 닿고, 다시 z 56→112 아래로 내려온다", () => {
  const up = walk(wudangWorld, 0, 116, 0, -1, 420);
  assert.ok(up.z <= 55, `정면 오르기 끝 z=${up.z.toFixed(2)}`);
  assert.ok(Math.abs(up.y - 6.36) <= 0.08, `테라스 위 y=${up.y.toFixed(3)}`);
  assert.equal(dippedUnderRamp(up.path, wudang), null);
  // 걷는 내내 경사로 표면을 따라 올랐는가 (중간 z=90, 80, 70 에서 경사로 높이와 ±0.15m)
  for (const zq of [100, 90, 80, 70]) {
    const near = up.path.find((p: any) => Math.abs(p.z - zq) < 0.12);
    assert.ok(near, `z=${zq} 통과`);
    const h = rampHeightAt(wudang.elements.find((e: any) => e.kind === "ramp" && e.surface === "rough"), 0, zq);
    assert.ok(Math.abs(near.y - h) <= 0.15, `z=${zq}: y=${near.y.toFixed(2)} vs 경사로 ${h.toFixed(2)}`);
  }
  const down = walk(wudangWorld, 0, 56, 0, 1, 420);
  assert.ok(down.z >= 112.5, `정면 내려오기 끝 z=${down.z.toFixed(2)}`);
  assert.ok(down.y <= 0.05, `아래쪽 지면 y=${down.y.toFixed(3)}`);
  assert.equal(dippedUnderRamp(down.path, wudang), null);
  // 하부 입구는 지면 그대로: z=112 쪽 지면에서 정면으로 걸어 올라가기
  const fromBottom = walk(wudangWorld, 0, 115, 0, -1, 300);
  assert.ok(fromBottom.z < 70 && fromBottom.y > 5.5, `하부 입구 진입 z=${fromBottom.z.toFixed(1)} y=${fromBottom.y.toFixed(2)}`);
});

test("wudang rough 위 보행: x 30→-25 (z=80)로 path(±9.8)를 가로질러도 보이지 않는 벽에 막히지 않는다", () => {
  const r = walk(wudangWorld, 30, 80, -1, 0, 320);
  assert.ok(r.x <= -25, `가로지르기 끝 x=${r.x.toFixed(2)}`);
  const h = 6.41 * (1 - (80 - 61.6) / 50.4); // z=80 rough 높이 ≈ 2.34
  assert.ok(Math.abs(r.y - h) <= 0.12, `비탈 위 y=${r.y.toFixed(2)} (기대 ${h.toFixed(2)})`);
  // path 옆 경계(±9.8)를 지나는 동안에도 높이·전진이 끊기지 않는다
  for (const xq of [10.2, 9.4, -9.4, -10.2]) {
    const near = r.path.find((p: any) => Math.abs(p.x - xq) < 0.13);
    assert.ok(near, `x=${xq} 통과`);
    assert.ok(Math.abs(near.y - h) <= 0.15, `x=${xq}: y=${near.y.toFixed(2)}`);
  }
  // 경사로 가장자리(x=50.0, 옹벽 콜라이더 바로 옆) 위를 걸어도 안 걸린다
  const edgeWalk = walk(wudangWorld, 50.0, 110, 0, -1, 260);
  assert.ok(edgeWalk.z < 65, `가장자리 보행 z=${edgeWalk.z.toFixed(2)}`);
  assert.ok(edgeWalk.y > 5.5, `가장자리 보행 y=${edgeWalk.y.toFixed(2)}`);
  assert.equal(dippedUnderRamp(edgeWalk.path, wudang), null);
});

// ---------- 4. wudang 양쪽 axis:"x" 경사로 ----------
test("wudang axis:x 경사로(10.55→6.41 · 6.41→12.61): 옆 차단·경사로 위 보행 모두 유효", () => {
  const xs = rampsOf(wudang).filter((e: any) => e.axis === "x");
  assert.equal(xs.length, 2);
  const [left, right] = xs.sort((a: any, b: any) => a.x - b.x);
  for (const el of xs) {
    const plan = rampWallPlan(el, wudang.elements);
    assert.equal(plan.exposedSides, 2, `x경사로 x=${el.x} 좌우 옆면 노출`);
    assert.equal(plan.pieces.length, 2);
    assert.ok(plan.colliders.length >= 30, `x경사로 x=${el.x} 차단 띠 ${plan.colliders.length}`);
    assert.equal(plan.endWalls, 0, "양 끝이 테라스에 닿아 끝단 옹벽 없음");
    // 옆(z=±9.8) 지면에서 파고들기
    const xm = el.x;
    for (const side of [-1, 1]) {
      // z=±16 지면(테라스 밖)에서 경사로 옆으로
      const sz = side * 16;
      const y0 = spawnSurfaceHeightFrom(wudangWorld.platforms, wudangWorld.colliders, wudangWorld.ramps, xm, sz);
      if (y0 > 0.05) continue; // 테라스 위 지점은 건너뜀 (아래 테라스 진입 테스트에서 다룸)
      const r = walk(wudangWorld, xm, sz, 0, -side, 200);
      assert.ok(side * r.z >= 9.8 + 0.42 - 0.03, `x=${xm} side=${side}: z=${r.z.toFixed(2)}`);
      assert.ok(Math.abs(r.y) < 0.05);
    }
  }
  // 왼쪽 경사로(x -92.4..-58.8, z±9.8) 위를 가장자리 z=9.0 으로 올라간다: 테라스 경계(기존 정지점 x≈-86.4)까지 오른다
  const upLeft = walk(wudangWorld, -62, 9.0, -1, 0, 220);
  const reachLeft = upLeft.path.filter((p: any) => p.x <= -85);
  assert.ok(reachLeft.length > 0, `왼쪽 경사로 가장자리 보행이 x=-85 에 닿음 (max x=${Math.min(...upLeft.path.map((p: any) => p.x)).toFixed(2)})`);
  const midLeft = upLeft.path.find((p: any) => p.x <= -80);
  const hLeft80 = 10.55 - 4.14 * ((-80 + 92.4) / 33.6); // ≈ 9.02
  assert.ok(midLeft && Math.abs(midLeft.y - hLeft80) <= 0.2, `왼쪽 경사로 x=-80 위 y=${midLeft?.y?.toFixed(2)} (기대 ${hLeft80.toFixed(2)})`);
  assert.ok(Math.max(...upLeft.path.map((p: any) => p.y)) >= 9.4, `왼쪽 경사로 위 최고 y=${Math.max(...upLeft.path.map((p: any) => p.y)).toFixed(2)}`);
  // 오른쪽 경사로(x 54.6..93.8) 위를 z=0 정면으로: 중심 테라스에서 이어 올라간다 (기존 정지점 x≈83.6)
  const upRight = walk(wudangWorld, 52, 0, 1, 0, 260);
  assert.ok(upRight.x >= 82, `오른쪽 경사로 오르기 x=${upRight.x.toFixed(2)}`);
  assert.ok(Math.max(...upRight.path.map((p: any) => p.y)) >= 10.8, `오른쪽 경사로 위 최고 y=${Math.max(...upRight.path.map((p: any) => p.y)).toFixed(2)}`);
  const midRight = upRight.path.find((p: any) => p.x >= 70);
  const hRight70 = 6.41 + 6.2 * ((70 - 54.6) / 39.2); // ≈ 8.85
  assert.ok(midRight && Math.abs(midRight.y - hRight70) <= 0.2, `오른쪽 경사로 x=70 위 y=${midRight?.y?.toFixed(2)} (기대 ${hRight70.toFixed(2)})`);
});

// ---------- 5. magyo_hq 다단 경사로 ----------
const magyo = layoutOf("magyo_hq");
const magyoWorld = buildWorld(magyo);

test("magyo_hq 다단 경사로(12.61→8.47→4.33→0): 정면 하강은 그대로 통과, wing 테라스(8.42)에서 옆 차단", () => {
  // 정면: 북쪽 상단 테라스(z=-56, 상단 울타리 문 x=28)에서 남쪽 지면(z=56)까지 세 단을 이어 내려온다
  const down = walk(magyoWorld, 28, -56, 0, 1, 640);
  assert.ok(down.z >= 53, `다단 하강 끝 z=${down.z.toFixed(2)}`);
  assert.ok(down.y <= 0.3, `아래쪽 y=${down.y.toFixed(2)}`);
  // 각 단 중간 높이 확인 (z=-37.8: 10.54, z=1.4: 6.40, z=40.6: 2.17)
  for (const [zq, hq] of [[-37.8, 10.54], [1.4, 6.40], [40.6, 2.17]] as any) {
    const near = down.path.find((p: any) => Math.abs(p.z - zq) < 0.12);
    assert.ok(near, `z=${zq} 통과`);
    assert.ok(Math.abs(near.y - hq) <= 0.2, `z=${zq}: y=${near.y.toFixed(2)} vs 기대 ${hq}`);
  }
  // 반대(오르기): 남쪽 지면 z=56 → z=-56 상단 테라스
  const up = walk(magyoWorld, 28, 56, 0, -1, 640);
  assert.ok(up.z <= -52 && up.y > 12.3, `다단 오르기 z=${up.z.toFixed(2)} y=${up.y.toFixed(2)}`);
  assert.equal(dippedUnderRamp(down.path, magyo), null);
  assert.equal(dippedUnderRamp(up.path, magyo), null);

  // 첫 rough(z -50.4..-25.2, 12.61→8.47) 옆: wing 테라스(top 8.42) 위 (x=70, z=-37.8)에서 서쪽으로 밀고 들어가기
  const sideOnTerrace = walk(magyoWorld, 70, -37.8, -1, 0, 220);
  assert.ok(sideOnTerrace.x >= 61.6 + 0.42 - 0.03, `wing 테라스에서 옆 차단 x=${sideOnTerrace.x.toFixed(2)}`);
  assert.ok(sideOnTerrace.y > 8.3, `테라스 위 유지 y=${sideOnTerrace.y.toFixed(2)}`);
  // 반대쪽(-x) wing 테라스에서도
  const sideOnTerraceW = walk(magyoWorld, -70, -37.8, 1, 0, 220);
  assert.ok(sideOnTerraceW.x <= -61.6 - 0.42 + 0.03, `서쪽 wing 테라스 차단 x=${sideOnTerraceW.x.toFixed(2)}`);

  // 옹벽 높이: z=-37.8 의 rough 높이 10.54 는 테라스 8.42 위로 2.1m 솟는다 → 노출 옆면 옹벽이 테라스 위까지 채운다
  const roughTop = magyo.elements.find((e: any) => e.kind === "ramp" && e.surface === "rough" && e.z === -37.8);
  const planTop = rampWallPlan(roughTop, magyo.elements);
  assert.equal(planTop.endWalls, 0, "다단 rough 양 끝은 테라스에 닿음");
  assert.ok(planTop.sides.every((s: any) => !s.buried && Math.abs(s.maxHeight - 12.61) < 0.01));
});

test("magyo_hq 공중에 뜬 slope 끝단(h=2.95): 수직 옹벽 + 지면 차단, 경사로 위 보행은 통과", () => {
  const slopes = rampsOf(magyo).filter((e: any) => e.surface === "slope");
  assert.equal(slopes.length, 6);
  const floating = slopes.filter((e: any) => e.axis === "x" && e.d === 112);
  assert.equal(floating.length, 2, "z[-162.4,-50.4] 바깥 slope 2개");
  for (const el of floating) {
    const fp = rampFootprint(el);
    const lowEnd = el.h0 < el.h1 ? "min" : "max";
    const plan = rampWallPlan(el, magyo.elements);
    const e = plan.ends.find((x: any) => x.end === lowEnd);
    assert.ok(e.needsWall, `x=${el.x} 낮은 끝(2.95)은 공중에 떠 끝단 옹벽 필요 (gap=${e.gap.toFixed(2)})`);
    assert.ok(Math.abs(e.gap - 2.95) < 0.01);
    const piece = e.piece;
    assert.ok(piece, "끝단 옹벽 조각");
    // 끝단 옹벽은 경사로 폭 전체를 덮는다
    const a0 = fp.minZ, a1 = fp.maxZ;
    assert.ok(piece.a0 > a0 && piece.a0 < a0 + 0.05 && piece.a1 < a1 && piece.a1 > a1 - 0.05);
    const endCol = plan.colliders.find((c: any) => c.kind === "rampEnd");
    assert.ok(endCol, "끝단 차단 콜라이더");
    assert.ok(endCol.top <= 2.95 && endCol.top > 2.5, `끝단 콜라이더 top=${endCol.top}`);
    // 지면에서 그 끝(x=-179.2 또는 179.2)으로 밀고 들어가기 → 막힌다
    const sx = lowEnd === "min" ? fp.minX - 4 : fp.maxX + 4;
    const dir = lowEnd === "min" ? 1 : -1;
    const r = walk(magyoWorld, sx, -100, dir, 0, 220);
    assert.ok(lowEnd === "min" ? r.x <= fp.minX - 0.42 + 0.03 : r.x >= fp.maxX + 0.42 - 0.03,
      `뜬 끝단 차단 x=${r.x.toFixed(2)} (끝 ${lowEnd === "min" ? fp.minX : fp.maxX})`);
    assert.ok(Math.abs(r.y) < 0.05);
  }
  // 나머지 4개 slope 끝(0.19m 틈)은 걷기 단차 이하 → 끝단 옹벽 없음
  for (const el of slopes.filter((e: any) => e.d !== 112)) {
    const plan = rampWallPlan(el, magyo.elements);
    assert.equal(plan.endWalls, 0, `slope x=${el.x} z=${el.z}: 끝단 옹벽 0`);
  }
});
