// NPC 벽 여유 회귀 테스트 (2026-12-29 사용자 지시 [#732])
// "이렇게 벽 뚫고나오는경우가있다 이런일 더 없는지 확인하고 재발방지해줘"
//
// data/hub-layouts.json 전 거점(29곳)의 NPC 스폰·wanderRadius·route waypoint 가 건물 벽 띠에
// 들어가지 않는지 검사하고, 런타임 가드레일(src/game/wall-clearance.js)이 실제로 벽 안쪽으로
// 클램프하는지 · 문틈(NPC_DOOR_RADIUS)으로 드나들 수 있는지 검증한다.
// 규칙 수치는 tools/fix-npc-wall-clearance.py · src/game/wall-clearance.js 와 같다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WALL_T, INNER_SPAWN, INNER_KEEP, INNER_MARGIN, OUTER_MARGIN,
  NPC_WALL_RADIUS, NPC_DOOR_RADIUS,
  buildingLocal, buildingWorld, openBuildingAt, innerClearance, clampToBuildingInterior,
  clampInsideBuilding, buildingClearance, safeNpcSpot, npcCollideRadius, doorZoneOf,
} from "../src/game/wall-clearance.js";

const rawJson = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const data = JSON.parse(rawJson);
const layouts: any[] = data.layouts;

// 테스트 판정선 (정리 규칙 1.25/1.0/1.0 보다 조금 느슨한 안전 여유)
const T_SPAWN = 1.15; // 실내 스폰: 벽 안쪽 면 여유
const T_KEEP = 0.85; // 실내: (벽 여유 - wanderRadius)
const T_OUTER = 0.95; // 야외: 건물 외벽 여유
const T_ROUTE = 0.9; // route waypoint: 건물 벽 띠 밖
const INN_T = 0.2; // inn_building / den_building 벽 안쪽면
const EPS = 1e-6;

type B = { x: number; z: number; w: number; d: number; rot: number; c: number; s: number; t: number; open: boolean; baseY: number; sign?: string | null };

function buildingsOf(layout: any): B[] {
  const out: B[] = [];
  for (const e of layout.elements || []) {
    if (!["hall", "inn_building", "den_building"].includes(e.kind)) continue;
    const rot = e.rotationY || 0;
    const open = e.kind === "hall" ? (e.open ?? !!e.sign) : true;
    out.push({ x: e.x, z: e.z, w: e.w, d: e.d, rot, c: Math.round(Math.cos(rot)), s: Math.round(Math.sin(rot)),
      t: e.kind === "hall" ? WALL_T : INN_T, open, baseY: e.baseY || 0, sign: e.sign });
  }
  return out;
}
function local(b: B, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z;
  return { lx: dx * b.c - dz * b.s, lz: dx * b.s + dz * b.c };
}
function inside(b: B, x: number, z: number) {
  const { lx, lz } = local(b, x, z);
  return Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2;
}
function outerDist(b: B, x: number, z: number) {
  const { lx, lz } = local(b, x, z);
  const ex = Math.max(Math.abs(lx) - b.w / 2, 0), ez = Math.max(Math.abs(lz) - b.d / 2, 0);
  if (ex === 0 && ez === 0) return -Math.min(b.w / 2 - Math.abs(lx), b.d / 2 - Math.abs(lz));
  return Math.hypot(ex, ez);
}
function innerClear(b: B, x: number, z: number) {
  const { lx, lz } = local(b, x, z);
  return Math.min(b.w / 2 - b.t - Math.abs(lx), b.d / 2 - b.t - Math.abs(lz));
}
// 런타임 S.openBuildings / S.closedHalls 와 같은 모양 (열린 hall 은 벽 두께 0.35, 닫힌 hall 은 회전 AABB)
function runtimeBuildings(layout: any) {
  const openBuildings: any[] = [];
  const closedHalls: any[] = [];
  for (const e of layout.elements || []) {
    if (e.kind !== "hall") continue;
    const rot = e.rotationY || 0;
    const isOpen = e.open ?? !!e.sign;
    if (isOpen) {
      const swap = Math.abs(Math.round(Math.sin(rot))) === 1;
      const hw = (swap ? e.d : e.w) / 2, hd = (swap ? e.w : e.d) / 2;
      openBuildings.push({ sign: e.sign, facility: e.facility, x: e.x, z: e.z, w: e.w, d: e.d,
        rotationY: rot, baseY: e.baseY || 0,
        minX: e.x - hw, maxX: e.x + hw, minZ: e.z - hd, maxZ: e.z + hd });
    } else {
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const cw = e.w * c + e.d * s, cd = e.w * s + e.d * c;
      closedHalls.push({ minX: e.x - cw / 2, maxX: e.x + cw / 2, minZ: e.z - cd / 2, maxZ: e.z + cd / 2 });
    }
  }
  return { openBuildings, closedHalls };
}

test("NPC 벽 여유: 29개 거점 전부 — 실내 스폰 여유 ≥1.15m · (여유-wanderRadius) ≥0.85m", () => {
  assert.equal(layouts.length, 29, "거점 29곳");
  let indoor = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const blds = buildingsOf(layout);
    for (const n of layout.npcs || []) {
      const y = n.y || 0;
      const contain = blds.filter((b) => Math.abs(b.baseY - y) <= 2.5 && inside(b, n.x, n.z));
      if (!contain.length) continue;
      const b = contain.reduce((a, c) => (a.w * a.d >= c.w * c.d ? a : c));
      assert.ok(b.open, `${layout.id}/${n.id}: 닫힌 건물 안 (${b.sign ?? "무명"})`);
      indoor++;
      const wr = n.wanderRadius ?? 2;
      const c = innerClear(b, n.x, n.z);
      if (c < T_SPAWN - EPS) bad.push(`${layout.id}/${n.id}: 벽 여유 ${c.toFixed(2)}m < ${T_SPAWN} (${b.sign})`);
      if (c - wr < T_KEEP - EPS) bad.push(`${layout.id}/${n.id}: 여유 ${c.toFixed(2)} - wr ${wr} = ${(c - wr).toFixed(2)} < ${T_KEEP} (${b.sign})`);
    }
  }
  assert.ok(indoor > 900, `실내 NPC ${indoor}명`);
  assert.deepEqual(bad, [], `실내 NPC 벽 여유 위반 ${bad.length}건`);
});

test("NPC 벽 여유: 실내 NPC 없음(닫힌 건물·거리 배회자) · 야외 NPC ≥0.95m 외벽 여유", () => {
  let outdoor = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const blds = buildingsOf(layout);
    for (const n of layout.npcs || []) {
      const y = n.y || 0;
      const contain = blds.filter((b) => Math.abs(b.baseY - y) <= 2.5 && inside(b, n.x, n.z));
      if (contain.length) {
        const b = contain.reduce((a, c) => (a.w * a.d >= c.w * c.d ? a : c));
        if (!b.open) bad.push(`${layout.id}/${n.id}: 닫힌 건물 안`);
        else if ((n.wanderRadius ?? 2) >= 5) bad.push(`${layout.id}/${n.id}: 거리 배회자(wr ${n.wanderRadius})가 실내 ${b.sign}`);
        continue;
      }
      outdoor++;
      const dmin = Math.min(...blds.filter((b) => Math.abs(b.baseY - y) <= 2.5).map((b) => outerDist(b, n.x, n.z)), 99);
      if (dmin < T_OUTER - EPS) bad.push(`${layout.id}/${n.id}: 외벽 ${dmin.toFixed(2)}m < ${T_OUTER}`);
    }
  }
  assert.ok(outdoor > 800, `야외 NPC ${outdoor}명`);
  assert.deepEqual(bad, [], `야외 NPC 벽 여유 위반 ${bad.length}건`);
});

test("NPC 벽 여유: 일과 동선(route) waypoint 가 건물 벽 띠 밖이고, 선분도 건물을 지나지 않는다", () => {
  let wps = 0, segs = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const blds = buildingsOf(layout);
    for (const n of layout.npcs || []) {
      const rt = n.route || [];
      const y = n.y || 0;
      const floor = blds.filter((b) => Math.abs(b.baseY - y) <= 2.5);
      for (const wp of rt) {
        wps++;
        const wy = wp[2] ?? y;
        for (const b of blds) {
          if (Math.abs(b.baseY - wy) > 2.5) continue;
          const dc = outerDist(b, wp[0], wp[1]);
          if (dc <= T_ROUTE + EPS) {
            bad.push(`${layout.id}/${n.id} waypoint (${wp[0]},${wp[1]}) → ${b.sign ?? "무명"} 벽 ${dc.toFixed(2)}m`);
            break;
          }
        }
      }
      // 선분: 플레이어에게서 먼 NPC는 A* 없이 직선으로 걷는다 → 선분이 건물 발자국을 지나면
      // 한 걸음(0.72m)이 0.35m 벽을 통과해 건물 안으로 들어간다 (우회 경유점으로 막는다)
      if (rt.length >= 2) {
        for (let i = 0; i < rt.length; i++) {
          const a = rt[i], b = rt[(i + 1) % rt.length];
          segs++;
          for (const h of floor) {
            const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const steps = Math.max(1, Math.ceil(L / 0.2));
            let hit = false;
            for (let k = 0; k <= steps && !hit; k++) {
              const t = k / steps;
              const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
              const { lx, lz } = local(h, x, z);
              if (Math.abs(lx) <= h.w / 2 && Math.abs(lz) <= h.d / 2) hit = true;
            }
            if (hit) { bad.push(`${layout.id}/${n.id} 선분 (${a[0]},${a[1]})→(${b[0]},${b[1]}) 이 ${h.sign ?? "무명"} 발자국을 지남`); break; }
          }
        }
      }
    }
  }
  assert.ok(wps > 80, `route waypoint ${wps}개`);
  assert.ok(segs > 800, `route 선분 ${segs}개`);
  assert.deepEqual(bad, [], `route 벽 띠·건물 관통 위반 ${bad.length}건`);
});

test("런타임 가드레일: 실내 배회 목표 클램프가 벽 안쪽 1m 상자 안에 머문다", () => {
  for (const layout of layouts) {
    const { openBuildings } = runtimeBuildings(layout);
    for (const n of layout.npcs || []) {
      const y = n.y || 0;
      const b = openBuildingAt(openBuildings, n.x, n.z, y);
      if (!b) continue;
      // 스폰 자체가 이미 안쪽 상자 안 → 클램프가 자리를 바꾸지 않는다
      const at = clampInsideBuilding(openBuildings, n.x, n.z, y, INNER_MARGIN);
      assert.ok(at && at.clamped === false, `${layout.id}/${n.id}: 스폰이 벽 안쪽 1m 밖 (${b.sign})`);
      // 배회 목표(±wanderRadius) 를 아무리 밀어도 클램프 후 여유 ≥ INNER_MARGIN
      const wr = n.wanderRadius ?? 2;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8 + (layout.id.length + n.id.length) * 0.37;
        const tx = n.x + Math.cos(a) * wr, tz = n.z + Math.sin(a) * wr * 0.75;
        const cl = clampToBuildingInterior(b, tx, tz, INNER_MARGIN);
        assert.ok(innerClearance(b, cl.x, cl.z) >= INNER_MARGIN - 1e-6,
          `${layout.id}/${n.id}: 클램프 뒤 여유 ${innerClearance(b, cl.x, cl.z).toFixed(2)}`);
      }
    }
  }
});

test("런타임 가드레일: safeNpcSpot(배치·앵커)은 정리된 스폰을 그대로 두고, 벽 띠 점은 밖으로 민다", () => {
  let checked = 0;
  for (const layout of layouts) {
    const { openBuildings, closedHalls } = runtimeBuildings(layout);
    for (const n of layout.npcs || []) {
      const y = n.y || 0;
      checked++;
      const spot = safeNpcSpot(openBuildings, closedHalls, n.x, n.z, y);
      assert.ok(Math.abs(spot.x - n.x) < 1e-6 && Math.abs(spot.z - n.z) < 1e-6,
        `${layout.id}/${n.id}: 안전한 스폰이 옮겨짐 (${n.x},${n.z}) → (${spot.x.toFixed(2)},${spot.z.toFixed(2)})`);
    }
    // 차선 품질: 모든 열린 건물의 벽 안쪽 0.3m 띠 지점을 넣으면 안쪽 1m 상자 또는 외벽 1m 밖으로 정리된다
    for (const b of openBuildings) {
      for (const [lx, lz] of [[0, b.d / 2 - WALL_T - 0.2], [b.w / 2 - 0.5, 0], [0, -b.d / 2 + 0.3]]) {
        const w = buildingWorld(b, lx, lz);
        const spot = safeNpcSpot(openBuildings, closedHalls, w.x, w.z, b.baseY || 0, { innerMargin: INNER_MARGIN, outerMargin: OUTER_MARGIN });
        const b2 = openBuildingAt(openBuildings, spot.x, spot.z, b.baseY || 0);
        if (b2) assert.ok(innerClearance(b2, spot.x, spot.z) >= INNER_MARGIN - 1e-6, `${layout.id}/${b.sign}: 벽 띠 클램프 실패`);
        else assert.ok(buildingClearance(openBuildings, closedHalls, spot.x, spot.z, b.baseY || 0) >= OUTER_MARGIN - 1e-6,
          `${layout.id}/${b.sign}: 야외 밀어내기 실패`);
      }
    }
  }
  assert.ok(checked > 1700, `NPC ${checked}명`);
});

test("런타임 가드레일: NPC 충돌 반경 0.68m · 문틈(0.42m)으로 모든 열린 건물 문을 지난다", () => {
  assert.ok(NPC_WALL_RADIUS >= 0.65, "치맛자락 0.6m + 여유");
  assert.ok(NPC_WALL_RADIUS < 0.75, "문틈 통과 여유");
  assert.ok(NPC_DOOR_RADIUS < NPC_WALL_RADIUS);
  // resolveColliders 와 같은 AABB 밀어내기 (테스트용 최소 구현)
  const pushOut = (pos: { x: number; z: number }, boxes: any[], radius: number) => {
    for (let pass = 0; pass < 2; pass++) for (const c of boxes) {
      const nx = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const nz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius; }
        else {
          const l = pos.x - c.minX, r = c.maxX - pos.x, bb = pos.z - c.minZ, f = c.maxZ - pos.z;
          const m = Math.min(l, r, bb, f);
          if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
          else if (m === bb) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
        }
      }
    }
  };
  let doors = 0;
  for (const layout of layouts) {
    const { openBuildings } = runtimeBuildings(layout);
    const doorZones = openBuildings.map((b) => doorZoneOf(b));
    for (const b of openBuildings) {
      doors++;
      const rot = b.rotationY || 0;
      const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
      const doorW = b.w >= 9 ? 2.2 : 1.8;
      assert.ok(doorW / 2 - NPC_DOOR_RADIUS >= 0.4, `${layout.id}/${b.sign}: 문틈 여유 부족`);
      // 벽 충돌체 (openBuilding 의 colLocal 과 같은 식): 뒷벽·옆벽 2·앞벽은 문 좌우 2조각
      const toW = (lx: number, lz: number) => ({ x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c });
      const segW = (b.w - doorW) / 2;
      const parts: [number, number, number, number][] = [
        [0, -b.d / 2 + WALL_T / 2, b.w, WALL_T],
        [-b.w / 2 + WALL_T / 2, 0, WALL_T, b.d], [b.w / 2 - WALL_T / 2, 0, WALL_T, b.d],
        [-(doorW / 2 + segW / 2), b.d / 2 - WALL_T / 2, segW, WALL_T],
        [doorW / 2 + segW / 2, b.d / 2 - WALL_T / 2, segW, WALL_T],
      ];
      const boxes = parts.map(([lx, lz, ww, dd]) => {
        const w = toW(lx, lz), swap = Math.abs(s) === 1;
        const hw = (swap ? dd : ww) / 2, hd = (swap ? ww : dd) / 2;
        return { minX: w.x - hw, maxX: w.x + hw, minZ: w.z - hd, maxZ: w.z + hd };
      });
      // 문 정중앙선을 안→밖으로 걸어간다
      const pos = toW(0, b.d / 2 - 2.5);
      for (let i = 0; i < 40; i++) {
        const nxt = toW(0, b.d / 2 - 2.5 + (i + 1) * 0.1);
        pos.x = nxt.x; pos.z = nxt.z;
        pushOut(pos, boxes, npcCollideRadius(doorZones, pos.x, pos.z));
        const back = { x: pos.x - b.x, z: pos.z - b.z };
        const lx = back.x * c - back.z * s;
        assert.ok(Math.abs(lx) < 0.6, `${layout.id}/${b.sign}: 문 통과 중 옆으로 밀림 (lx ${lx.toFixed(2)})`);
      }
      const end = { x: pos.x - b.x, z: pos.z - b.z };
      const lzEnd = end.x * s + end.z * c;
      assert.ok(lzEnd > b.d / 2 + 0.5, `${layout.id}/${b.sign}: 문 밖으로 나오지 못함 (lz ${lzEnd.toFixed(2)})`);
      // 문틈 중심에서는 좁은 반경, 문틈 밖 먼 곳은 0.68m
      const mid = toW(0, b.d / 2 - WALL_T / 2);
      assert.equal(npcCollideRadius(doorZones, mid.x, mid.z), NPC_DOOR_RADIUS, `${layout.id}/${b.sign}: 문틈 반경`);
      let fx = b.x + 25, fz = b.z + 25;
      while (doorZones.some((d) => fx >= d.minX && fx <= d.maxX && fz >= d.minZ && fz <= d.maxZ)) { fx += 1.7; fz += 1.3; }
      assert.equal(npcCollideRadius(doorZones, fx, fz), NPC_WALL_RADIUS, `${layout.id}/${b.sign}: 일반 반경`);
    }
  }
  assert.ok(doors > 800, `열린 건물 문 ${doors}개`);
});

test("런타임 가드레일 코드가 유지된다 (sim·schedule·pathfinding 이 벽 여유 모듈을 쓴다)", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const sim = read("../src/game/sim.js");
  const sched = read("../src/game/schedule.js");
  const path = read("../src/game/pathfinding.js");
  const tmpl = read("../src/game/hub-templates.js");
  const layout = read("../src/game/hub-layout.js");
  assert.ok(sim.includes("clampToBuildingInterior") && sim.includes("openBuildingAt(S.openBuildings"),
    "sim.js 실내 배회 목표 클램프");
  assert.ok(sim.includes("resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), n.pos.y);"),
    "sim.js 원거리 통근도 매번 충돌 해소 + NPC 반경 (2027-01-02)");
  assert.ok(sched.includes("safeNpcSpot"), "schedule.js 앵커·배치 정리");
  assert.ok(path.includes("npcCollideRadius(S.doorZones"), "pathfinding.js NPC 충돌 반경");
  assert.ok(tmpl.includes("doorZoneOf") && layout.includes("S.doorZones"), "문틈 통과 구역 등록");
});

test("data.js HUB_LAYOUTS_EMBEDDED 가 data/hub-layouts.json 과 동기화돼 있다", () => {
  const js = readFileSync(new URL("../src/game/data.js", import.meta.url), "utf8");
  const m = js.match(/export const HUB_LAYOUTS_EMBEDDED = (\{.*?\});\n\/\/ HUB_LAYOUTS_EMBEDDED_END/s);
  assert.ok(m, "HUB_LAYOUTS_EMBEDDED 블록");
  assert.deepEqual(JSON.parse(m![1]!), data, "내장 레이아웃 동기화 (node tools/embed-hub-layouts.mjs)");
});
