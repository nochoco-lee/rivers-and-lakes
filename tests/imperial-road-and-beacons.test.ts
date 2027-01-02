// tests/imperial-road-and-beacons.test.ts — 굽은·희미해지는 관도 + 수풀 산적 매복
// + 객잔 4방향 8등롱 유도선 + 폐사찰 등롱 끄기 + 야생 무작위 등롱 제거 (2027-01-01)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const data = await import("../src/game/data.js");
const ir = await import("../src/game/imperial-road.js");
const terrain = await import("../src/game/wild-terrain.js");
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const FOG_DENSITY = 0.04233; // 짙은 안개벽 최대 밀도 (main.js)
const INN_W = 11, INN_D = 8; // ROADSIDE_INN_SIZE (roadside-inn.js)
const fogTransmit = (d: number) => Math.exp(-Math.pow(d * FOG_DENSITY, 2));

test("관도 곡선: 결정적이고 거점 경계·다리에서 0, 중간은 완만하게 휜다", () => {
  const geoms = ir.imperialRoadGeometries();
  assert.ok(geoms.length >= 50, `노선 ${geoms.length}개`);
  let curved = 0, maxAmp = 0;
  for (const g of geoms) {
    // 양 끝(거점 경계 안)에서 옆 오프셋이 0 — 문/성문과 어긋나지 않는다
    assert.ok(Math.abs(ir.imperialRoadOffset(g, 0)) < 1e-9, `${g.key} 시작 0`);
    assert.ok(Math.abs(ir.imperialRoadOffset(g, 1)) < 1e-9, `${g.key} 끝 0`);
    // 거점 깊숙한 안쪽에서는 0. 경계 안 120m부터는 물 회피가 서서히 켜져
    // 강가 거점을 나가는 관도가 경계 밖에서 이미 둑에 붙는다(기본 곡선은
    // 경계 안 전체에서 0이다).
    if (g.dEdgeA > 130 && !g.gateEnds?.from) {
      const tIn = (g.dEdgeA - 130) / g.len;
      assert.ok(Math.abs(ir.imperialRoadOffset(g, tIn)) < 1e-7, `${g.key} 거점 깊숙한 안쪽 0`);
    }
    assert.ok(Math.abs(ir.imperialRoadBaseOffset(g, (g.dEdgeA * 0.9) / g.len)) < 1e-7,
      `${g.key} 기본 곡선 거점 안 0`);
    // 다리 지점에서 곡선이 정확히 0 — 다리 상판과 이어진다
    for (const b of g.bridges) {
      const inGate = (g.gateEnds?.from && b.t <= g.gateEnds.from.t1) ||
        (g.gateEnds?.to && b.t >= g.gateEnds.to.t0);
      if (!inGate)
        assert.ok(Math.abs(ir.imperialRoadOffset(g, b.t)) < 1e-9, `${g.key} 다리 t=${b.t} 0`);
    }
    // 노선 방향(from/to 순서)이 달라도 같은 정규 곡선을 쓴다
    assert.equal(ir.imperialRoadGeometry(g.to, g.from), g, `${g.key} 방향 대칭`);
    assert.equal(ir.imperialRoadGeometry(g.from, g.to).key, g.key);
    // 기본 곡선 굽이는 45m 한계 그대로다. 물 회피가 더해지는 구간은
    // 둑까지 비켜 가느라 그보다 크게 벗어날 수 있다(상한은 회피 상한+기본).
    let maxO = 0, maxTotal = 0;
    for (let i = 0; i <= 200; i++) {
      maxO = Math.max(maxO, Math.abs(ir.imperialRoadBaseOffset(g, i / 200)));
      maxTotal = Math.max(maxTotal, Math.abs(ir.imperialRoadOffset(g, i / 200)));
    }
    if (maxO > 1) curved++;
    maxAmp = Math.max(maxAmp, maxO);
    assert.ok(maxO <= 45.5, `${g.key} 기본 곡선 완만한 한계 ${maxO.toFixed(1)}m`);
    // 성문 접근·제3 거점 성문 경유 노선은 대로까지 꺾이느라 직선 축에서
    // 크게 벗어날 수 있다(항주 등 최대 342m). 그 외 노선은 기존 한계 그대로.
    const gateBound = (g.gateEnds?.from || g.gateEnds?.to || g.detours?.length)
      ? 360 : 45.5 + ir.ROAD_WATER_AVOID_MAX;
    assert.ok(maxTotal <= gateBound,
      `${g.key} 물 회피·성문 접근 포함 한계 ${maxTotal.toFixed(1)}m`);
  }
  assert.ok(curved >= 30, `굽은 노선 ${curved}개`);
  assert.ok(maxAmp >= 20 && maxAmp <= 45.5, `최대 굽이 ${maxAmp.toFixed(1)}m`);
  // 결정적: 같은 호출은 같은 좌표(비트 동일)
  const gx = ir.imperialRoadGeometry("luoyang", "xian");
  assert.deepEqual(ir.imperialRoadPointAt(gx, 0.42), ir.imperialRoadPointAt(gx, 0.42));
  assert.ok(Math.abs(ir.imperialRoadOffset(gx, 0.5)) > 5, "중간 굽이 비어 있지 않다");
});

test("관도 품질·폭: 거점 근처 넓고 또렷, 중간 흙길, 깊은 야생 희미한 오솔길", () => {
  assert.equal(ir.roadQualityFromEdge(0), 1);
  assert.equal(ir.roadQualityFromEdge(60), 1);
  assert.equal(ir.roadQualityFromEdge(120), 1);
  assert.equal(ir.roadQualityFromEdge(450), 0);
  assert.equal(ir.roadQualityFromEdge(2000), 0);
  const qNear = ir.roadQualityFromEdge(60), qMid = ir.roadQualityFromEdge(285),
    qFar = ir.roadQualityFromEdge(500);
  assert.ok(qNear > qMid && qMid > qFar && qMid > 0.2 && qMid < 0.8, "near > mid > far");
  const wNear = ir.roadWidthForQuality(qNear), wMid = ir.roadWidthForQuality(qMid),
    wFar = ir.roadWidthForQuality(qFar);
  assert.ok(wNear >= 6.8 && wNear <= 7.6, `near 폭 ${wNear.toFixed(2)}`);
  assert.ok(wMid >= 5.0 && wMid <= 6.0, `mid 폭 ${wMid.toFixed(2)}`);
  assert.ok(wFar >= 3.4 && wFar <= 4.2, `far 폭 ${wFar.toFixed(2)}`);
  assert.ok(wNear > wMid && wMid > wFar);
  // 실제 긴 야생 노선 위에도 near·mid·far 구간이 모두 있다
  const g = ir.imperialRoadGeometry("kongtong", "kunlun");
  const near: any[] = [], mid: any[] = [], far: any[] = [];
  for (let i = 0; i <= 200; i++) {
    const p = ir.imperialRoadPointAt(g, i / 200);
    const e = ir.hubEdgeDistanceAt(p.x, p.z);
    const rec = { p, e };
    if (e <= 120) near.push(rec);
    else if (e < 450) mid.push(rec);
    else far.push(rec);
  }
  assert.ok(near.length && mid.length && far.length, "세 구간 표본");
  const avg = (arr: any[], f: (r: any) => number) => arr.reduce((s, r) => s + f(r), 0) / arr.length;
  assert.ok(avg(near, (r) => r.p.quality) > avg(mid, (r) => r.p.quality));
  assert.ok(avg(mid, (r) => r.p.quality) > avg(far, (r) => r.p.quality));
  assert.ok(avg(near, (r) => r.p.halfWidth) > avg(far, (r) => r.p.halfWidth));
  assert.ok(far.some((r) => r.p.quality === 0), "깊은 야생은 quality 0");
});

test("지형 평탄화가 굽은 관도 중심선을 따라간다 (직선 노선 기준이 아니다)", () => {
  const g = ir.imperialRoadGeometry("luoyang", "xian");
  const p = ir.imperialRoadPointAt(g, 0.5);
  assert.ok(Math.abs(p.offset) > 20, `굽이 ${p.offset.toFixed(1)}m`);
  const straightX = g.ax + (g.bx - g.ax) * 0.5, straightZ = g.az + (g.bz - g.az) * 0.5;
  const hCurved = terrain.wildTerrainHeight(p.x, p.z);
  const hStraight = terrain.wildTerrainHeight(straightX, straightZ);
  assert.ok(Number.isFinite(hCurved) && Number.isFinite(hStraight));
  assert.ok(Math.abs(hCurved - hStraight) > 0.3,
    `곡선 중심(${hCurved.toFixed(2)})과 옛 직선(${hStraight.toFixed(2)})이 다르게 평탄화`);
  // 도로 좌우 가장자리(중심 ±2m)가 중심과 같은 지면 띠 위에 있다
  const hL = terrain.wildTerrainHeight(p.x + p.tz * 2, p.z - p.tx * 2);
  const hR = terrain.wildTerrainHeight(p.x - p.tz * 2, p.z + p.tx * 2);
  assert.ok(Math.abs(hL - hCurved) < 0.9 && Math.abs(hR - hCurved) < 0.9);
});

test("관도 위 도보 보너스는 quality > 0.3 에서만 최대 +10%, 길 밖은 그대로", () => {
  assert.equal(ir.roadSpeedFactor(0), 1);
  assert.equal(ir.roadSpeedFactor(0.3), 1);
  const f1 = ir.roadSpeedFactor(1);
  assert.ok(f1 > 1.08 && f1 <= 1.1000001, `quality 1 배율 ${f1}`);
  assert.ok(ir.roadSpeedFactor(0.8) > ir.roadSpeedFactor(0.5));
  const g = ir.imperialRoadGeometry("luoyang", "xian");
  const pFar = ir.imperialRoadPointAt(g, 0.5);
  const roadFar = ir.nearestImperialRoad(pFar.x, pFar.z, 5);
  assert.ok(roadFar && roadFar.distance < 0.05, "곡선 중심 위에서 찾는다");
  assert.ok(roadFar.quality < 0.3);
  assert.equal(ir.roadSpeedFactor(roadFar.quality), 1, "희미한 흙길은 보너스 없음");
  assert.ok(ir.isOnImperialRoad(roadFar));
  // 번화한 관도(quality 1) 위에서는 +10% 보너스
  const pNear = ir.imperialRoadPointAt(g, 0.02);
  const roadNear = ir.nearestImperialRoad(pNear.x, pNear.z, 5);
  assert.ok(roadNear && roadNear.quality > 0.95, "거점 근처 quality 1");
  assert.ok(ir.roadSpeedFactor(roadNear.quality) > 1.09);
  // 길 밖 한참 떨어진 곳은 관도가 아니다
  const off = ir.nearestImperialRoad(pFar.x + pFar.tz * 90, pFar.z - pFar.tx * 90, 20);
  assert.ok(!off || !ir.isOnImperialRoad(off));
  const sim = read("../src/game/sim.js");
  assert.match(sim, /nearestImperialRoad\(/);
  assert.match(sim, /roadSpeedFactor\(road\.quality\)/);
  assert.match(sim, /\* roadFactor;/);
});

test("수풀 산적 매복: 옆 오프셋 12~22m·쿨다운·안전 구역 가드", () => {
  assert.equal(ir.ambushLateralFromRoll(0), ir.ROAD_AMBUSH_LATERAL_MIN);
  assert.equal(ir.ambushLateralFromRoll(1), ir.ROAD_AMBUSH_LATERAL_MAX);
  assert.equal(ir.ROAD_AMBUSH_LATERAL_MIN, 12);
  assert.equal(ir.ROAD_AMBUSH_LATERAL_MAX, 22);
  const midLat = ir.ambushLateralFromRoll(0.5);
  assert.ok(midLat >= 16 && midLat <= 18);
  const g = ir.imperialRoadGeometry("luoyang", "xian");
  const p = ir.imperialRoadPointAt(g, 0.5);
  const road = ir.nearestImperialRoad(p.x, p.z, 3);
  assert.ok(road);
  for (const side of [-1, 1]) for (const roll of [0, 0.25, 0.5, 0.75, 1]) {
    const lat = ir.ambushLateralFromRoll(roll);
    const pt = ir.roadsideAmbushPoint(road, side, lat);
    const dx = pt.x - road.centerX, dz = pt.z - road.centerZ;
    const d = Math.hypot(dx, dz);
    assert.ok(d >= 12 - 1e-6 && d <= 22 + 1e-6, `옆 거리 ${d.toFixed(2)}`);
    assert.ok(pt.lateral >= 12 && pt.lateral <= 22);
    // 진행 방향 성분 없이 정확히 옆으로만 벗어난다
    assert.ok(Math.abs(dx * road.tx + dz * road.tz) < 1e-6, "수풀은 길 옆");
    assert.ok(dx * road.tz - dz * road.tx !== 0);
    assert.equal(Math.sign(dx * road.tz - dz * road.tx), side);
  }
  assert.equal(ir.roadsideAmbushPoint(road, 1, 99).lateral, 22, "옆 거리 상한");
  assert.equal(ir.roadsideAmbushPoint(road, -1, 1).lateral, 12, "옆 거리 하한");
  // 쿨다운
  assert.equal(ir.ambushReady(null, 0), true);
  assert.equal(ir.ambushReady(1000, 1000 + 539), false);
  assert.equal(ir.ambushReady(1000, 1000 + 540), true);
  const base = { hubEdgeDist: 300, innDist: 200, recoverGrace: false,
    activeCount: 0, maxActive: 4, onRoad: true, lastGameMin: null,
    nowGameMin: 5000, blocked: false };
  assert.equal(ir.bushAmbushAllowed(base), true);
  assert.equal(ir.bushAmbushAllowed({ ...base, blocked: true }), false);
  assert.equal(ir.bushAmbushAllowed({ ...base, recoverGrace: true }), false);
  assert.equal(ir.bushAmbushAllowed({ ...base, onRoad: false }), false);
  assert.equal(ir.bushAmbushAllowed({ ...base, hubEdgeDist: 50 }), false, "거점 안전 구역");
  assert.equal(ir.bushAmbushAllowed({ ...base, innDist: 20 }), false, "객잔 안전 구역");
  assert.equal(ir.bushAmbushAllowed({ ...base, activeCount: 4 }), false, "MAX_ACTIVE");
  assert.equal(ir.bushAmbushAllowed({ ...base, lastGameMin: 4900, nowGameMin: 5000 }), false, "쿨다운");
  assert.equal(ir.bushAmbushAllowed({ ...base, lastGameMin: 4000, nowGameMin: 5000 }), true);
  // 배선: road-events 가 순수 가드와 리(里) 문구를 쓴다
  const roadSrc = read("../src/game/road-events.js");
  assert.match(roadSrc, /export function trySpawnBushAmbush\(\)/);
  assert.match(roadSrc, /roadsideAmbushPoint\(road, side, lateral\)/);
  assert.match(roadSrc, /bushAmbushAllowed\(\{/);
  assert.match(roadSrc, /recoverGraceActive\(S\.player\)/);
  assert.match(roadSrc, /BUSH_AMBUSH_TRIGGER_DIST/);
  assert.match(roadSrc, /formatGameMeters\(distP\)/);
  assert.match(roadSrc, /S\.roadAmbush/);
  // 배경 표행·순찰(ambient)은 MAX_ACTIVE 를 채우지 않는다 — 매복이 영영 막히지 않게
  assert.match(roadSrc, /!e\.resolved && !e\.ambient/);
  assert.match(roadSrc, /ev\.ambient = true/);
});

test("객잔 4방향 8등롱 유도선: inner 13m·outer 26m, 한 칸 13m(<=14m)로 안개 속 사슬", () => {
  const siteX = 120, siteZ = -40;
  const plan = ir.roadsideInnBeaconPlan(siteX, siteZ);
  assert.equal(plan.length, 8);
  const inner = plan.filter((b: any) => b.ring === "inner");
  const outer = plan.filter((b: any) => b.ring === "outer");
  assert.equal(inner.length, 4);
  assert.equal(outer.length, 4);
  assert.deepEqual([...new Set(inner.map((b: any) => b.radius))], [13]);
  assert.deepEqual([...new Set(outer.map((b: any) => b.radius))], [26]);
  assert.deepEqual(inner.map((b: any) => b.dir).sort(), ["+X", "+Z", "-X", "-Z"], "4방향");
  assert.deepEqual(outer.map((b: any) => b.dir).sort(), ["+X", "+Z", "-X", "-Z"], "4방향");
  for (const b of plan) {
    const dx = b.x - siteX, dz = b.z - siteZ;
    assert.ok(Math.abs(Math.hypot(dx, dz) - b.radius) < 1e-9);
    assert.ok(Math.abs(dx) < 1e-9 || Math.abs(dz) < 1e-9, "정확히 동서남북");
  }
  // inner 등롱은 11x8m 객잔 벽 바깥 7.5~9m
  for (const b of inner) {
    const ox = Math.max(Math.abs(b.x - siteX) - INN_W / 2, 0);
    const oz = Math.max(Math.abs(b.z - siteZ) - INN_D / 2, 0);
    const wall = Math.hypot(ox, oz);
    assert.ok(wall >= 7.5 - 1e-6 && wall <= 9 + 1e-6, `벽 바깥 ${wall}`);
  }
  // outer 하나를 발견하면 가장 가까운 inner 가 13m(<=14m) 안에 있다
  for (const o of outer) {
    const d = Math.min(...inner.map((i: any) => Math.hypot(o.x - i.x, o.z - i.z)));
    assert.ok(Math.abs(d - 13) < 1e-9 && d <= 14, `outer→inner ${d}`);
  }
  // 짙은 안개벽(0.04233)에서도 한 칸 13m는 74% 이상 보이고(점광원·글로우 가산),
  // inner 는 벽 7.5m 앞이라 거의 또렷하다
  assert.ok(fogTransmit(13) >= 0.72, `13m 투과율 ${fogTransmit(13).toFixed(2)}`);
  assert.ok(fogTransmit(7.5) >= 0.89, `7.5m 투과율 ${fogTransmit(7.5).toFixed(2)}`);
  // 배선: 길가 객잔은 비콘 등롱 8개를 세우고, 폐사찰은 등롱을 끈다
  const wild = read("../src/game/wilderness.js");
  assert.match(wild, /roadsideInnBeaconPlan\(siteX, siteZ\)/);
  assert.match(wild, /lanternAt\(bx, bz, groundAt\(bx, bz\)\)/);
  assert.match(wild, /"폐사찰", \{ ao: false, lamps: false \}/);
  assert.match(wild, /"길가 객잔", \{ ao: false \}/);
  assert.ok(!/"길가 객잔", \{ ao: false, lamps: false \}/.test(wild), "객잔 등롱은 켜 둔다");
  // openBuilding lamps 옵션: 기본 true, false 면 문 앞 등롱·실내 점광원·창호 불빛을 끈다
  const tpl = read("../src/game/hub-templates.js");
  assert.match(tpl, /const lit = opts\.lamps !== false;/);
  // 기본 등롱은 문 양옆 2개, 민가(singleDoorLamp)만 1개 — loop 는 lampSides 를 돈다
  assert.match(tpl, /const lampSides = lit \? \(opts\.singleDoorLamp \? \[-1\] : \[-1, 1\]\) : \[\];\s*\n\s*for \(const side of lampSides\)/);
  assert.match(tpl, /if \(lit\) \{\s*\n\s*const inner = new THREE\.Object3D\(\);/);
  assert.match(tpl, /registerLantern\(inner, 0xffb060, 1\.25, 13\)/);
  assert.match(tpl, /const winColor = lit \? 0xffd9a0 : 0x2f343c;/);
});

test("야생 무작위 등롱 제거·부두 등롱 유지·굽은 관도 리본 배선, ?v= 하드코딩 없음", () => {
  const wild = read("../src/game/wilderness.js");
  // 일반 소품 루프의 무작위 등롱(else lanternAt(x, z, y0))이 사라지고 바위/나무로 대체
  assert.ok(!/else lanternAt\(x, z, y0\)/.test(wild), "야생 무작위 등롱 제거");
  assert.match(wild, /else if \(r < 0\.94\) rockAt\(x, z, y0/);
  // 사람 사는 부두의 등롱은 그대로 (2027-01-01: 등롱을 부두 상판 위 dockTop 에 세운다)
  assert.match(wild, /lanternAt\(P\.lantern\.x - originX, P\.lantern\.z - originZ, gy \+ P\.lantern\.y\)/);
  // 굽은 관도 리본: 청크당 1 draw call, 그림자 없음, 가림 태그
  assert.match(wild, /buildWildRoadMesh\(cx, cz, originX, originZ, gy, pal, group\)/);
  assert.match(wild, /imperialRoadRunsForChunk\(cx, cz, CHUNK\)/);
  assert.match(wild, /mesh\.userData\.wildRoad = true/);
  assert.match(wild, /mesh\.castShadow = false/);
  assert.match(wild, /tagOccluderMesh\(mesh, "never"\)/);
  assert.match(wild, /texturedMat\("dirt", 0xffffff, 1, 1, true(?:, false)?\)/);
  // 위를 향하는 감김(노멀 +Y) — 뒤집히면 FrontSide 컬링으로 길이 사라진다
  assert.match(wild, /indices\.push\(iL, iLn, iR, iLn, iRn, iR\);\n\s*}/);
  assert.match(wild, /beaconPlan\.some\(\(b\) => Math\.hypot\(x - b\.x, z - b\.z\) < 2\.6\)/);
  // 평탄 패드(siteAtWorldChunk)가 보장된 부지에만 건물·등롱을 세운다 — 경사 밴드에이드 제거
  assert.match(wild, /for \(const b of roadsideInnBeaconPlan\(siteX, siteZ\)\) \{/);
  assert.ok(!/Math\.abs\(siteGround - gy\) < 5/.test(wild), "산 경사 밴드에이드 가드 제거");
  assert.match(wild, /siteAtWorldChunk\(cx, cz\)/);
  assert.match(wild, /ROADSIDE_INN_SIZE\.h, siteGround, 0xe8dcc0/);
  assert.match(wild, /ROADSIDE_SHRINE_SIZE\.h, siteGround, 0xd8c8b0/);
  assert.match(wild, /imperialRoadTerrainSegments\(24\)/);
  // 지형 평탄화도 굽은 중심선을 쓴다
  const wt = read("../src/game/wild-terrain.js");
  assert.match(wt, /imperialRoadTerrainSegments\(96\)/);
  // 1m 표본으로 물 위 관도를 끊는 규칙 유지
  assert.match(wild, /const wetAt = \(s\) => \{/);
  assert.match(wild, /for \(const off of \[-hw, 0, hw\]\)/);
  // ?v= 하드코딩 없음 (배포 워크플로가 ?v=<SHA> 주입)
  for (const f of ["imperial-road.js", "wilderness.js", "wild-terrain.js",
    "road-events.js", "hub-templates.js", "roadside-inn.js", "sim.js"]) {
    assert.equal(/\?v=/.test(read(`../src/game/${f}`)), false, `${f}: ?v= 0`);
  }
  // 산봉우리 클리어런스는 곡선 조각을 쓴다
  assert.match(wild, /imperialRoadTerrainSegments\(24\)\.map/);
  // 관도 위·가장자리에는 소품을 심지 않는다
  assert.match(wild, /nearestImperialRoad\(x \+ originX, z \+ originZ, 14\)/);
  assert.ok(data.WORLD_ROUTES.length >= 50);
});
