// 테라스 구출 회귀 테스트 (2026-12-30 사용자 지시)
// "무한·중경 언덕 테라스 안에 파묻힌 전각 11채씩이랑 소품·NPC들을 테라스 위(baseY 6.41)로
//  올리고 경계에 걸친 건물도 깔끔하게 재배치해 줘!"
//
// 무한·중경의 언덕 테라스(h 6.22 → 윗면 6.36m) 안에 baseY 0으로 파묻혀 있던 전각 12채씩과
// 소품·NPC가 테라스 윗면 위(baseY 6.41)로 올라갔다. 경계에 걸친 전각은 테라스 안으로
// 재배치(true) 또는 지면으로 밀어냈다. 다시 파묻히지 않도록 29개 거점 전체를 검사한다.
//
// 규칙:
//   · 테라스 윗면 = h + 0.14 (hub-layout.js terrace 빌더)
//   · 전각(hall)이 테라스와 면적이 겹치면: baseY가 테라스 윗면과 ±0.35m 이내여야 하고
//     (파묻힘 금지 — 바닥이 테라스 윗면보다 1m 넘게 낮은 건물 0),
//     발자국이 테라스 안에 완전히 들어와야 한다(가장자리 여유 ≥ 1.0m — 경계에 걸친 건물 0).
//   · 열린 건물의 문 앞 경사로 바깥 끝(로컬 +z, d/2+1.4)이 테라스 위 전각이면 지지 테라스
//     안(여유 ≥ 1.0m)이어야 한다 — 문이 절벽 위로 열리지 않는다.
//     지면 건물(baseY ≈ 0)이면 문·문 앞 접근점이 테라스 안(절벽 벽)에 들어가면 안 된다.
//   · 테라스 안 소품·NPC는 테라스 윗면 높이에 있어야 하고, 배회 반경 5m 이상인 거리
//     배회자가 테라스 위에 서면 가장자리로 걸어 떨어지므로 금지한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rawJson = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const data = JSON.parse(rawJson);
const layouts: any[] = data.layouts;

const EPS = 1e-6;
const TOP_TOL = 0.35;       // 건물 baseY ↔ 테라스 윗면(h+0.14) 허용 차 (m)
const EDGE_MARGIN = 1.0;    // 테라스 가장자리에서 건물 벽까지 최소 여유 (m)
const DOOR_APPROACH = 1.4;  // 문 앞 경사로 바깥 끝 거리 (hub-templates.js addDoorRamp d/2+1.4)
const DOOR_MARGIN = 1.0;    // 문 앞 접근점 ↔ 테라스 가장자리 최소 여유 (m)
const STREET_WANDER = 5.0;  // 이 이상 wanderRadius 는 거리 배회자 (tools/fix-npc-wall-clearance.py)

type Terrace = { x: number; z: number; w: number; d: number; top: number };
type Rect = { x0: number; x1: number; z0: number; z1: number };

function terracesOf(layout: any): Terrace[] {
  return (layout.elements || []).filter((e: any) => e.kind === "terrace").map((e: any) => ({
    x: e.x, z: e.z, w: e.w, d: e.d, top: (e.h || 0) + 0.14,
  }));
}
function hallRect(e: any): Rect {
  const rot = e.rotationY || 0;
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  const ew = e.w * c + e.d * s, ed = e.w * s + e.d * c;
  return { x0: e.x - ew / 2, x1: e.x + ew / 2, z0: e.z - ed / 2, z1: e.z + ed / 2 };
}
function terraceRect(t: Terrace): Rect {
  return { x0: t.x - t.w / 2, x1: t.x + t.w / 2, z0: t.z - t.d / 2, z1: t.z + t.d / 2 };
}
function overlapArea(a: Rect, b: Rect) {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const iz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return Math.max(0, ix) * Math.max(0, iz);
}
function inside(t: Terrace, x: number, z: number) {
  return Math.abs(x - t.x) <= t.w / 2 + EPS && Math.abs(z - t.z) <= t.d / 2 + EPS;
}
function marginAt(t: Terrace, x: number, z: number) {
  return Math.min(t.w / 2 - Math.abs(x - t.x), t.d / 2 - Math.abs(z - t.z));
}
function doorPoints(e: any) {
  const rot = e.rotationY || 0;
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  return {
    door: { x: e.x + s * e.d / 2, z: e.z + c * e.d / 2 },
    app: { x: e.x + s * (e.d / 2 + DOOR_APPROACH), z: e.z + c * (e.d / 2 + DOOR_APPROACH) },
  };
}
const isOpenHall = (e: any) => e.kind === "hall" && (e.open ?? !!e.sign);

test("테라스 구출: 어떤 거점에서도 테라스와 맞물리는 전각이 파묻히거나 경계에 걸치지 않는다", () => {
  let elevatedHalls = 0, terraces = 0;
  const buried: string[] = [], straddle: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    if (!ts.length) continue;
    terraces += ts.length;
    for (const e of layout.elements || []) {
      if (e.kind !== "hall") continue;
      const by = e.baseY || 0;
      if (by > 0.1) elevatedHalls++;
      const hr = hallRect(e);
      for (const t of ts) {
        if (overlapArea(hr, terraceRect(t)) <= 0.01) continue;
        if (Math.abs(by - t.top) > TOP_TOL + EPS)
          buried.push(`${layout.id} ${e.sign || "(무명)"} (${e.x},${e.z}) baseY=${by} 테라스 윗면=${t.top.toFixed(2)}`);
        const m = Math.min(hr.x0 - (t.x - t.w / 2), (t.x + t.w / 2) - hr.x1,
          hr.z0 - (t.z - t.d / 2), (t.z + t.d / 2) - hr.z1);
        if (m < EDGE_MARGIN - EPS)
          straddle.push(`${layout.id} ${e.sign || "(무명)"} (${e.x},${e.z}) 가장자리 여유 ${m.toFixed(2)}m`);
      }
    }
  }
  assert.ok(terraces >= 20, `테라스 ${terraces}개`);
  assert.ok(elevatedHalls >= 170, `테라스 위 전각 ${elevatedHalls}채`);
  assert.deepEqual(buried, [], `테라스에 파묻힌/높이 어긋난 전각 ${buried.length}채`);
  assert.deepEqual(straddle, [], `테라스 경계에 걸친 전각 ${straddle.length}채`);
});

test("테라스 문: 열린 건물의 문 앞이 절벽 위로 열리거나 절벽 벽을 향하지 않는다", () => {
  let testedElevated = 0, testedGround = 0;
  const cliffDoor: string[] = [], groundIntoCliff: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    if (!ts.length) continue;
    for (const e of layout.elements || []) {
      if (!isOpenHall(e)) continue;
      const by = e.baseY || 0;
      const { door, app } = doorPoints(e);
      if (by > 0.1) {
        testedElevated++;
        const sup = ts.filter((t) => Math.abs(t.top - by) <= TOP_TOL + EPS);
        const ok = sup.some((t) => inside(t, app.x, app.z) && marginAt(t, app.x, app.z) >= DOOR_MARGIN - EPS);
        if (!ok)
          cliffDoor.push(`${layout.id} ${e.sign} (${e.x},${e.z}) baseY=${by} 문 앞 (${app.x.toFixed(1)},${app.z.toFixed(1)})`);
      } else {
        testedGround++;
        for (const t of ts)
          if (inside(t, door.x, door.z) || inside(t, app.x, app.z))
            groundIntoCliff.push(`${layout.id} ${e.sign} (${e.x},${e.z}) 문/문 앞 (${app.x.toFixed(1)},${app.z.toFixed(1)}) 이 테라스 안`);
      }
    }
  }
  assert.ok(testedElevated >= 150, `테라스 위 열린 전각 ${testedElevated}채`);
  assert.ok(testedGround >= 190, `지면 열린 전각 ${testedGround}채`);
  assert.deepEqual(cliffDoor, [], `문이 절벽 가장자리로 열리는 전각 ${cliffDoor.length}채`);
  assert.deepEqual(groundIntoCliff, [], `문이 테라스 절벽을 향하는 지면 전각 ${groundIntoCliff.length}채`);
});

test("무한·중경 테라스: 소품·NPC가 모두 테라스 윗면 높이에 있고 가장자리 배회자가 없다", () => {
  const expectProps: Record<string, number> = { wuhan: 12, chongqing: 10 };
  const expectNpcs: Record<string, number> = { wuhan: 2, chongqing: 4 };
  const bad: string[] = [];
  for (const lid of ["wuhan", "chongqing"]) {
    const layout = layouts.find((l) => l.id === lid);
    assert.ok(layout, `${lid} 레이아웃`);
    const ts = terracesOf(layout);
    assert.equal(ts.length, 1, `${lid} 테라스 1개`);
    const t = ts[0];
    let props = 0, npcs = 0;
    for (const p of layout.props || []) {
      if (!inside(t, p.x, p.z)) continue;
      props++;
      if (Math.abs((p.baseY || 0) - t.top) > TOP_TOL + EPS)
        bad.push(`${lid} prop ${p.kind} (${p.x},${p.z}) baseY=${p.baseY || 0} 윗면=${t.top.toFixed(2)}`);
    }
    for (const n of layout.npcs || []) {
      if (!inside(t, n.x, n.z)) continue;
      npcs++;
      if (Math.abs((n.y || 0) - t.top) > TOP_TOL + EPS)
        bad.push(`${lid} npc ${n.id} (${n.x},${n.z}) y=${n.y || 0} 윗면=${t.top.toFixed(2)}`);
      if ((n.wanderRadius || 0) >= STREET_WANDER)
        bad.push(`${lid} npc ${n.id} 거리 배회자(wanderRadius=${n.wanderRadius})가 테라스 위`);
    }
    assert.equal(props, expectProps[lid], `${lid} 테라스 위 소품 수`);
    assert.equal(npcs, expectNpcs[lid], `${lid} 테라스 위 NPC 수`);
  }
  assert.deepEqual(bad, [], `테라스 위 소품·NPC 높이/배회 문제 ${bad.length}건`);
});

test("무한·중경 구출 결과: 전각 12·11채가 baseY 6.41로 올라가고 문 앞이 확보됐다", () => {
  const wuhan = layouts.find((l) => l.id === "wuhan");
  const chongqing = layouts.find((l) => l.id === "chongqing");
  const wuhanTop = terracesOf(wuhan)[0].top;        // 6.36
  const chongqingTop = terracesOf(chongqing)[0].top;
  const baseY = 6.41;                                // 윗면 + 0.05 (기존 테라스 거점 관례)
  assert.ok(Math.abs(wuhanTop - chongqingTop) < EPS, "두 테라스 윗면 6.36m");
  assert.ok(Math.abs(wuhanTop + 0.05 - baseY) < EPS);
  const elevated = (layout: any) => (layout.elements || []).filter((e: any) => e.kind === "hall" && e.baseY === baseY);
  assert.equal(elevated(wuhan).length, 12, "무한 테라스 위 전각 12채");
  assert.equal(elevated(chongqing).length, 11, "중경 테라스 위 전각 11채");
  for (const sign of ["황학루", "무창부 관아", "나루약방", "백가댁"])
    assert.ok(elevated(wuhan).some((e: any) => e.sign === sign), `무한 ${sign} 구출`);
  for (const sign of ["중경부 관아", "파촉표국", "산성전당포", "절벽약방", "조천문 망루"])
    assert.ok(elevated(chongqing).some((e: any) => e.sign === sign), `중경 ${sign} 구출`);
  // 같은 층 전각끼리 겹치지 않는다
  const overlaps: string[] = [];
  for (const layout of [wuhan, chongqing]) {
    const halls = (layout.elements || []).filter((e: any) => e.kind === "hall");
    for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
      const a = halls[i], b = halls[j];
      if (Math.abs((a.baseY || 0) - (b.baseY || 0)) > TOP_TOL) continue;
      if (overlapArea(hallRect(a), hallRect(b)) > 0.05)
        overlaps.push(`${layout.id} ${a.sign || a.x} ↔ ${b.sign || b.x}`);
    }
  }
  assert.deepEqual(overlaps, [], `같은 층 전각 겹침 ${overlaps.length}건`);
  // 지면 전각은 테라스와 겹치지 않는다 (경계에 걸친 채 지면에 남은 건물 0)
  for (const layout of [wuhan, chongqing]) {
    const tr = terraceRect(terracesOf(layout)[0]);
    for (const e of (layout.elements || []).filter((x: any) => x.kind === "hall" && (x.baseY || 0) <= 0.1))
      assert.ok(overlapArea(hallRect(e), tr) === 0,
        `${layout.id} 지면 전각 (${e.x},${e.z}) 가 테라스에 걸침`);
  }
});
