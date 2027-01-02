// tests/guando-gate-approach.test.ts — 관도 성문 접근 + 문·성벽 접합 전수조사
// 2027-01-01 사용자 보고: "여기도 관도가 벽으로 이어지네" (무한 동쪽)
// 2027-01-02 사용자 보고: "무한 동문이 이상해 문이 쌩뚱맞은데있어.
// 이것도마찬가지고 앞에서 얘기한것들도 한군데만 고치는게아니라
// 전수조사해서 동일이슈는 다 고쳐"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const data = await import("../src/game/data.js");
const ir = await import("../src/game/imperial-road.js");
const gj = await import("../src/game/gate-join-plan.js");
const cc = await import("../src/game/collision-core.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

function wallRectsWorld() {
  const out: any[] = [];
  for (const h of data.GEOGRAPHY.hubs) {
    const layout = data.hubLayoutOf(h.id);
    const plan = gj.gateJoinPlan(layout?.elements || []);
    const c = data.hubWorldPos(h.id);
    for (const w of plan.walls)
      out.push({ hubId: h.id, minX: c.x + w.minX, maxX: c.x + w.maxX,
        minZ: c.z + w.minZ, maxZ: c.z + w.maxZ });
    for (const f of plan.fills.filter((f: any) => f.kind === "wall"))
      out.push({ hubId: h.id, minX: c.x + f.x - f.w / 2, maxX: c.x + f.x + f.w / 2,
        minZ: c.z + f.z - f.d / 2, maxZ: c.z + f.z + f.d / 2 });
  }
  return out;
}

test("관도 전 노선: 중심선이 어느 거점 성벽에도 닿지 않는다 (전수)", () => {
  const rects = wallRectsWorld();
  assert.ok(rects.length > 100, `성벽 구간 ${rects.length}개`);
  const hits: string[] = [];
  let gateEnds = 0;
  for (const g of ir.imperialRoadGeometries()) {
    if (g.gateEnds?.from) gateEnds++;
    if (g.gateEnds?.to) gateEnds++;
    for (let i = 0; i + 1 < g.points.length; i++) {
      const a = g.points[i], b = g.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(len / 2));
      for (let k = 0; k <= steps; k++) {
        const x = a.x + (b.x - a.x) * k / steps;
        const z = a.z + (b.z - a.z) * k / steps;
        for (const r of rects) {
          if (x > r.minX + 0.01 && x < r.maxX - 0.01 &&
              z > r.minZ + 0.01 && z < r.maxZ - 0.01)
            hits.push(`${g.key} ${r.hubId} @${Math.round(x)},${Math.round(z)}`);
        }
      }
    }
  }
  // 기존 57곳 + 2027-01-02 Batch A 신규 관도 14개 중 기존 성문 거점에 닿는 9곳 = 66
  // + Batch B 신규 관도 14개 중 기존 성문 거점에 닿는 9곳 = 75
  // + Batch C 신규 관도 16개 중 기존 성문 거점에 닿는 11곳 = 86 (식객 장원·흑점은 성벽 없는 템플릿 거점이지만
  //   루양·개봉·서안·항주·소주·남경·성도·중경·곤륜 등 기존 성문 거점과의 새 노선 끝이 성문으로 이어진다)
  // + Batch D 신규 관도 4개 중 기존 성문 거점(항주)에 닿는 2곳 = 88 (해남파↔항주·보타문↔항주, 신규 2거점은 성벽 없는 템플릿)
  assert.equal(gateEnds, 88, `성문 접근 노선 끝 ${gateEnds}곳`);
  assert.deepEqual(hits.slice(0, 10), [], `성벽에 닿는 관도 표본 ${hits.length}개`);
});

test("무한-남경 관도: 성벽이 아니라 성문을 정확히 지나 거점 중심까지 이어진다", () => {
  const g = ir.imperialRoadGeometry("nanjing", "wuhan");
  const end = g.gateEnds.to;
  assert.ok(end, "무한 쪽 성문 접근 구간");
  assert.match(end.gateSign, /^무한 [동서남북]문$/);
  // 보고 좌표(무한 동쪽 x=9673.7,z=2328.5) 근처에 관도가 벽으로 이어지지 않는다:
  // 중심선 표본이 동쪽 성벽 구간(x≈9649, z 2172..2686의 벽 몸통)에 닿지 않는다.
  const c = data.hubWorldPos("wuhan");
  let nearestGate = Infinity;
  for (const p of g.points) {
    nearestGate = Math.min(nearestGate,
      Math.hypot(p.x - end.gateWorldX, p.z - end.gateWorldZ));
    const lx = p.x - c.x, lz = p.z - c.z;
    assert.ok(!(lx > 271 && lx < 278 && Math.abs(lz) > 5.2 && Math.abs(lz) < 258),
      `동쪽 성벽 몸통에 닿은 표본 local ${lx.toFixed(1)},${lz.toFixed(1)}`);
  }
  assert.ok(nearestGate < 2, `성문 지점 통과 거리 ${nearestGate.toFixed(2)}m`);
  const start = ir.imperialRoadPosition(g, 1);
  assert.ok(Math.hypot(start.x - c.x, start.z - c.z) < 0.01, "거점 중심 도착");
});

test("제3 거점 경유: 객잔 마을 관도가 낙양 성벽을 뚫지 않고 성문으로 지난다", () => {
  for (const to of ["shaolin", "kaifeng"]) {
    const g = ir.imperialRoadGeometry("inn_village", to);
    assert.ok(g.detours?.length >= 1, `${g.key} 낙양 경유 구간`);
    const signs = g.detours.flatMap((d: any) => d.gateSigns || []);
    assert.ok(signs.includes("낙양 서문") && signs.includes("낙양 동문"),
      `${g.key} 낙양 서문→동문 경유 (${signs.join(",")})`);
  }
});

test("문·성벽 접합 전수: 구멍 양옆 채움·인방·막힌 담장 잘라내기", () => {
  let gates = 0, perimeter = 0, fills = 0, splits = 0;
  for (const h of data.GEOGRAPHY.hubs) {
    const layout = data.hubLayoutOf(h.id);
    const plan = gj.gateJoinPlan(layout?.elements || []);
    gates += plan.gates.length;
    perimeter += plan.gates.filter((g: any) => g.perimeter).length;
    fills += plan.fills.length;
    splits += plan.splits.size;
    for (const gate of plan.gates) {
      assert.equal(gate.openingHalf, gj.GATE_OPENING_HALF);
      if (gate.barrierKind === "wall")
        assert.ok(gate.lintel && gate.roof, `${h.id} ${gate.sign} 성문루 인방·지붕`);
      if (!gate.blocked && gate.gapWidth > gj.GATE_OPENING_HALF * 2 + 0.6)
        assert.equal(gate.fills.length, 2,
          `${h.id} ${gate.sign || "무명"} 구멍 ${gate.gapWidth.toFixed(1)}m 양옆 채움`);
    }
  }
  assert.equal(gates, 130, `벽·담장 선 위 문 ${gates}곳`);
  assert.equal(perimeter, 46, `외성문 ${perimeter}곳`);
  assert.equal(fills, 254, `채움 구간 ${fills}개`);
  assert.equal(splits, 3, `문을 막던 담장 잘라내기 ${splits}곳`);

  // 무한 동문: 구멍 44.8m → 양옆 17.2m씩 메워 구멍 10.4m, 인방이 잇는다.
  const wuhan = gj.gateJoinPlan(data.hubLayoutOf("wuhan").elements);
  const east = wuhan.gates.find((g: any) => g.sign === "무한 동문");
  assert.ok(east && east.perimeter);
  assert.ok(Math.abs(east.gapWidth - 44.8) < 0.01);
  assert.equal(east.fills.length, 2);
  for (const f of east.fills) assert.ok(Math.abs(f.d - 17.2) < 0.01);
  assert.ok(east.lintel.d >= gj.GATE_OPENING_HALF * 2);
});

test("성문 실걸음 진입 전수: 인방 아래를 점프 없이 걸어 들어간다", () => {
  // 2027-01-02 무한 남문 제보: 바깥에서 들어갈 때 걸려 점프해야 했다.
  // 인방 플랫폼 top=인방 충돌체 top이라 지형 표면이 인방 높이(6.77m)로
  // 읽혀 경사 판정이 진입을 막은 것이 원인이다.
  let checked = 0;
  for (const h of data.GEOGRAPHY.hubs) {
    const plan = gj.gateJoinPlan(data.hubLayoutOf(h.id)?.elements || []);
    for (const gate of plan.gates) {
      if (!gate.lintel) continue;
      checked++;
      const L = gate.lintel, R = gate.roof;
      // hub-layout 등록과 같은 형태 (인방·지붕 플랫폼은 overhead)
      const platforms = [
        { minX: L.x - L.w / 2, maxX: L.x + L.w / 2,
          minZ: L.z - L.d / 2, maxZ: L.z + L.d / 2, top: L.y1, kind: "overhead" },
        { minX: R.x - R.w / 2, maxX: R.x + R.w / 2,
          minZ: R.z - R.d / 2, maxZ: R.z + R.d / 2, top: R.y1, kind: "overhead" },
      ];
      const colliders = [{ minX: L.x - L.w / 2, maxX: L.x + L.w / 2,
        minZ: L.z - L.d / 2, maxZ: L.z + L.d / 2, top: L.y1, bottom: L.y0 }];
      const surface = (x: number, z: number) =>
        cc.surfaceHeightAtFrom(platforms, colliders, [], x, z, 0);
      assert.equal(surface(gate.x, gate.z), 0,
        `${h.id} ${gate.sign} 문 아래 표면이 인방 높이가 아니다`);
      assert.equal(cc.spawnSurfaceHeightFrom(platforms, colliders, [], gate.x, gate.z, 0), 0,
        `${h.id} ${gate.sign} 스폰 높이가 인방 위가 아니다`);
      // 바깥 8m에서 문 중심을 지나 안쪽 8m까지 실걸음 (경사 조정+충돌 해소)
      const out = gate.outward;
      const pos = { x: gate.x + out.x * 8, z: gate.z + out.z * 8, y: 0 };
      for (let i = 0; i < 200; i++) {
        const adj = cc.adjustMoveForSlopeWith(surface,
          (x: number, z: number, y: number) =>
            cc.terrainAtFrom(platforms, colliders, [], [], x, z, y, 0),
          pos, -out.x * 0.12, -out.z * 0.12, false);
        assert.equal(adj.blocked, false,
          `${h.id} ${gate.sign} 진입 경사 차단 grade=${adj.grade}`);
        pos.x += adj.dx; pos.z += adj.dz;
        cc.resolveCollidersFrom(colliders, [], pos, 0.35, 0);
      }
      const travelled = (gate.x - pos.x) * out.x + (gate.z - pos.z) * out.z;
      assert.ok(travelled > 7.9,
        `${h.id} ${gate.sign} 안쪽 도달 ${travelled.toFixed(2)}m`);
    }
  }
  assert.equal(checked, 47, `인방 있는 성문 ${checked}곳 전수`);
});

test("배선: 실제 거점·실루엣이 같은 문 접합 계획을 쓴다", () => {
  assert.match(read("../src/game/hub-layout.js"), /gateJoinPlan\(layout\.elements/);
  assert.match(read("../src/game/hub-layout.js"), /gatePlan\.fills/);
  assert.match(read("../src/game/hub-layout.js"), /kind: "overhead"/);
  assert.match(read("../src/game/hub-preview-plan.js"), /gateJoinPlan\(layout\.elements/);
  assert.match(read("../src/game/hub-preview-plan.js"), /gatePlan\.fills/);
});
