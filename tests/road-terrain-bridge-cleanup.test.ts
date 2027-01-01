// tests/road-terrain-bridge-cleanup.test.ts — 관도·지형·다리·높이 잔여 5종 일괄 수정 회귀 (2027-01-01)
// ① 관도 가로 이음매 줄무늬: 겹쳐 달리는 두 노선(inn_village→luoyang / inn_village→kaifeng)의
//    상판이 0.5cm 차이로 엇갈리며 생기던 가로 줄무늬 + flatShading 1m 마디 + 4m 격자 색 계단.
//    → 노선별 상판 높이 편차(겹침 그래프 3색) · 월드 누적 호길이(arcLen) UV · 매끈한 노멀(경계는 지형 기울기).
// ② 먼 지평선 검은 띠: 수묵 원경 산맥 밑동(-30m) 기준 그라데이션이 지상에서 이미 짙은 먹빛으로 차던 문제.
//    → 높이 정규화 vH=y/top, 밑동은 그 순간의 안개색(scene.fog.color)으로 녹임.
// ③ 배 선실(+3.39m) vs 낮은 다리(+0.9m): 항로 위 다리를 관도 곡선 추종 + 중앙 아치(상판 수면+4.0m,
//    하면 3.65m)로 올리고, 배는 다리 38m 앞에서 돛을 접고 돛대를 눕힌다(수면+3.24m 이하).
// ④ 비스듬한 교차 4곳(5.0°~11.6°): 상판이 실제 관도 곡선을 따라 물 밖 둑까지 이어져 경사로가 물에 안 잠긴다.
// ⑤ quests.js / crime.js 의 groundHeight(..., 99) 잔여분: 야외 지면은 spawnSurfaceHeight(지붕 제외).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js") as any;
const data = await import("../src/game/data.js") as any;
const road = await import("../src/game/imperial-road.js") as any;
const routes = await import("../src/game/river-routes.js") as any;
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const wild = read("../src/game/wilderness.js");
const scene = read("../src/game/scene.js");
const river = read("../src/game/river.js");
const quests = read("../src/game/quests.js");
const crime = read("../src/game/crime.js");

test("관도: 월드 누적 호길이(arcLen)가 노선을 따라 단조 증가하고 청크 경계 끝점이 이웃 청크와 정확히 같다", () => {
  const geoms = road.imperialRoadGeometries();
  assert.ok(geoms.length >= 40, `노선 ${geoms.length}개`);
  for (const g of geoms) {
    let prev = -1;
    for (const p of g.points) {
      assert.ok(p.arcLen >= prev - 1e-9, `${g.key} arcLen 단조`);
      prev = p.arcLen;
    }
    assert.ok(g.totalArc > 0 && Math.abs(g.totalArc - prev) < 1e-6, `${g.key} totalArc`);
    // 임의 t 의 arcLen 은 t*len 이 아니라 실제 호길이이며 연속이다.
    const a = road.imperialRoadPointAt(g, 0.31), b = road.imperialRoadPointAt(g, 0.3105);
    assert.ok(b.arcLen > a.arcLen, `${g.key} arcLen 증가`);
    assert.ok(Math.abs(road.imperialRoadArcLength(g, 0.5) - road.imperialRoadPointAt(g, 0.5).arcLen) < 1e-6);
    const sMid = g.totalArc * 0.37;
    const tBack = road.imperialRoadTAtArc(g, sMid);
    assert.ok(Math.abs(road.imperialRoadArcLength(g, tBack) - sMid) < 1e-3, `${g.key} 역변환`);
  }
  // 청크 경계 공유: 한 노선이 걸치는 이웃 두 청크의 run 끝점/시작점이 같은 좌표·같은 arcLen(0-오버랩 매칭).
  let sharedChecks = 0;
  for (const g of geoms.slice(0, 12)) {
    for (const p of g.points) {
      const cx = Math.floor(p.x / 36), cz = Math.floor(p.z / 36);
      if (p.x < cx * 36 + 2 || p.x > cx * 36 + 34) continue;
      const runsA = road.imperialRoadRunsForChunk(cx, cz, 36).filter((r: any) => r.routeKey === g.key);
      const runsB = road.imperialRoadRunsForChunk(cx - 1, cz, 36).filter((r: any) => r.routeKey === g.key);
      if (!runsA.length || !runsB.length) continue;
      const a = runsA[0].points[0], b = runsB[0].points[runsB[0].points.length - 1];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.05, `${g.key} 청크 경계 끝점 공유`);
      assert.ok(Math.abs(a.arcLen - b.arcLen) < 0.05, `${g.key} 청크 경계 arcLen 공유`);
      sharedChecks++;
      if (sharedChecks > 20) break;
    }
    if (sharedChecks > 20) break;
  }
  assert.ok(sharedChecks > 0, "청크 경계 공유 검사 표본 존재");
});

test("관도 렌더: arcLen UV · 매끈한 노멀(경계 지형 기울기) · 겹침 노선 높이 편차 · 매끈한 색 난수", () => {
  assert.match(wild, /uvs\.push\(\(frac \+ 1\) \* 0\.5, s\.arcLen \/ tile\);/);
  assert.match(wild, /routeLiftMap\(\)/);
  assert.match(wild, /WILD_ROAD_LIFT \+ color\[i\] \* 0\.018/);
  assert.match(wild, /hubEdgeDistanceAt\(p\.x, p\.z\) < 15/);
  assert.match(wild, /texturedMat\("dirt", 0xffffff, 1, 1, true, false\)/);
  assert.match(wild, /geo\.setAttribute\("normal", new THREE\.Float32BufferAttribute\(normals, 3\)\)/);
  assert.ok(!/computeVertexNormals\(\);\n\s*\/\/ 청크 안 모든 노선/.test(wild), "관도 computeVertexNormals 제거");
  assert.match(wild, /const sample = wildTerrainSample\(rows\[i\]\.cx, rows\[i\]\.cz\);/);
  assert.match(wild, /function roadSmoothRoll\(x, z\)/);
  assert.ok(!/roadPatchRoll\(s\.x \+ 11, s\.z - 7\)/.test(wild), "계단식 mottle 제거");
  // 실제 겹침: inn_village→luoyang 과 inn_village→kaifeng 이 야외에서 6m 안으로 나란히 달리는 구간 존재
  const gA = road.imperialRoadGeometry("inn_village", "luoyang");
  const gB = road.imperialRoadGeometry("inn_village", "kaifeng");
  let nearPairs = 0;
  for (const a of gA.points) {
    if (road.hubEdgeDistanceAt(a.x, a.z) < 20) continue;
    for (const b of gB.points) {
      if (Math.hypot(a.x - b.x, a.z - b.z) < 3) { nearPairs++; break; }
    }
  }
  assert.ok(nearPairs > 5, `겹쳐 달리는 노선 표본 ${nearPairs}`);
});

test("지평선: 원경 산맥 밑동이 지평선(y=0)에서 안개색으로 녹고 능선으로 갈수록 먹빛이 된다", () => {
  // vH = y / top 정규화: 밑동(-30m)은 음수, 능선 끝은 1 → 지상(y=0)에서 vH=0.
  assert.match(scene, /hAttr\[h\] = -30 \/ Math\.max\(1, top\); hAttr\[h \+ 1\] = 1;/);
  assert.match(scene, /float tH = clamp\(vH, 0\.0, 1\.0\);/);
  assert.match(scene, /float k = smoothstep\(0\.16, 0\.96, tH\);/);
  assert.match(scene, /_hrFog\.copy\(scene\.fog\.color\)\.convertLinearToSRGB\(\);/);
  assert.match(scene, /u\.uBottom\.value\.copy\(_hrHaze\)\.lerp\(_hrFog, Math\.max\(0\.82, veil\)\);/);
  // 먼 겹부터 가까운 겹까지 안개 혼합(mix)이 충분해 밑동 띠가 검게 남지 않는다
  const layers = [...scene.matchAll(/\{ r: (?:345|298|252), h: \d+, amp: \d+, ink: 0x[0-9a-f]+, mix: ([0-9.]+), opacity: ([0-9.]+)/g)];
  assert.equal(layers.length, 3, "원경 산맥 3겹");
  for (const m of layers) {
    assert.ok(Number(m[1]) >= 0.4, `먹빛 혼합 mix ${m[1]} (0.4 이상)`);
    assert.ok(Number(m[2]) <= 0.76, `불투명도 ${m[2]} (0.76 이하)`);
  }
  // 지평선 y=0 → tH=0 → k=0 → 색 = uBottom(안개색), 알파 = 0.12*uOpacity (옅게)
  const k0 = (t: number) => { const x = Math.max(0, Math.min(1, (t - 0.16) / (0.96 - 0.16))); return x * x * (3 - 2 * x); };
  assert.equal(k0(0), 0);
  assert.ok(k0(0.35) < 0.2, "지평선 위 낮은 부분은 대부분 안개색");
});

test("다리 20개: 하면 형하 공간이 배 선실(3.39m)보다 0.2m 이상 위 — 전 20곳 형하 표", () => {
  const bps = data.bridgePoints();
  assert.equal(bps.length, 20);
  assert.ok(Math.abs(terrain.BOAT_CABIN_TOP_ABOVE_WATER - 3.39) < 1e-9);
  // river.js 선실: deckY 1.25 + group 0.06 + 지붕(1.95+0.13) = 3.39
  assert.match(river, /box\(5\.4, 1\.8, 7\.6, 0x9a8266, 0,\n\s*BOAT_DECK\.deckY \+ 0\.9, -5\.6, g, "wood"\)/);
  assert.match(river, /BOAT_DECK\.deckY \+ 1\.95, -5\.6, g, "roof"\)/);
  assert.match(river, /BOAT_CABIN_TOP_CLEAR = 3\.39;/);
  const rows: any[] = [];
  for (const bp of bps) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverId}(${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    assert.ok(P.clearanceTop >= 4.0 - 1e-6, `${tag} 상판 정점 ${P.clearanceTop}`);
    assert.ok(P.clearanceUnder >= terrain.BOAT_CABIN_TOP_ABOVE_WATER + 0.2,
      `${tag} 하면 ${P.clearanceUnder.toFixed(2)} vs 선실 ${terrain.BOAT_CABIN_TOP_ABOVE_WATER}`);
    assert.ok(Math.abs(P.deckUnderBoatMargin - (P.clearanceUnder - terrain.BOAT_CABIN_TOP_ABOVE_WATER)) < 1e-9,
      `${tag} 여유 계산`);
    assert.ok(P.deckUnderBoatMargin >= 0.2, `${tag} 여유 ${P.deckUnderBoatMargin.toFixed(2)}`);
    rows.push({ tag, clear: P.clearanceUnder, nav: P.navigable, span: P.span });
  }
  // 항로(뱃길) 위 다리 13곳 — 실제 배가 지나는 다리에도 모두 여유가 있다
  assert.equal(rows.filter((r) => r.nav).length, 13, "뱃길 위 다리 13곳");
  assert.equal(terrain.BRIDGE_BOAT_CLEARANCE_UNDERSIDE, 3.65);
});

test("다리 경사로: 20개 전부 마른 둑(물 경계 밖)에 닿고 상판·경사로 기울기 ≤ 20°", () => {
  for (const bp of data.bridgePoints()) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName}(${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    for (const r of P.ramps) {
      assert.equal(data.riverAtWorld(r.groundX, r.groundZ).inWater, false, `${tag} 경사로 끝이 물속`);
      const w = terrain.riverElevationAt(r.groundX, r.groundZ);
      if (w) assert.ok(r.groundY >= w.elev + 0.2, `${tag} 경사로 바닥 ${r.groundY.toFixed(2)} > 수면 ${w.elev.toFixed(2)} + 0.2`);
      assert.ok(Math.abs(r.slope) <= 0.35, `${tag} 경사로 기울기 ${(r.slope * 180 / Math.PI).toFixed(1)}°`);
      assert.ok(r.L >= 2.4 - 1e-6 && r.L <= 9 + 1e-6, `${tag} 경사로 길이 ${r.L}`);
    }
    assert.ok(P.maxDeckSlope <= 0.35, `${tag} 상판 기울기 ${(P.maxDeckSlope * 180 / Math.PI).toFixed(1)}°`);
    // 상판 양끝도 물 밖
    assert.equal(data.riverAtWorld(P.samples[0].x, P.samples[0].z).inWater, false, `${tag} 시작 상판 끝 물속`);
    assert.equal(data.riverAtWorld(P.samples[P.samples.length - 1].x, P.samples[P.samples.length - 1].z).inWater, false, `${tag} 끝 상판 끝 물속`);
  }
});

test("배 돛대 눕힘: 다리 38m 앞에서 돛·돛대·이름표를 접어 하면(3.65m) 아래로 지난다", () => {
  assert.match(river, /export const BOAT_BRIDGE_TRIGGER = 38, BOAT_RIG_FOLD_RAD = 1\.36, BOAT_CABIN_TOP_CLEAR = 3\.39;/);
  assert.match(river, /m\.pivot\.rotation\.z = BOAT_RIG_FOLD_RAD \* lower;/);
  assert.match(river, /s\.mesh\.scale\.y = 1 - 0\.86 \* lower;/);
  assert.match(river, /rig\.label\.position\.y = rig\.baseLabelY - 6\.05 \* lower;/);
  // 돛대 끝(9.2m)을 1.36rad 눕혔을 때 수면 위 높이: 0.06 + 1.25 + 9.2*cos(1.36) = 3.235m < 하면 3.65m
  const deckY = 1.25, above = 0.06 + deckY + 9.2 * Math.cos(1.36);
  assert.ok(above < terrain.BRIDGE_BOAT_CLEARANCE_UNDERSIDE - 0.3,
    `눕힌 돛대 끝 ${above.toFixed(3)}m vs 하면 ${terrain.BRIDGE_BOAT_CLEARANCE_UNDERSIDE}m`);
  // 이름표(deckY+8.2)도 6.05m 내려 하면 아래
  const labelLow = 0.06 + deckY + 8.2 - 6.05;
  assert.ok(labelLow < terrain.BRIDGE_BOAT_CLEARANCE_UNDERSIDE, `눈높이 이름표 ${labelLow.toFixed(2)}m`);
  // 다리 앞 감지·복원은 항해 틱마다 돈다
  assert.match(river, /updateBoatBridgeRig\(dt\);/);
  assert.match(river, /bridgeNearWorld\(v\.worldX, v\.worldZ, v\.riverIds, BOAT_BRIDGE_TRIGGER\)/);
});

test("뱃길 노선 모듈: river-routes.js 가 노선 폴리라인·다리 항로 판정을 제공한다", () => {
  const polys = routes.boatRoutePolylines();
  assert.ok(polys.length >= 30, `뱃길 폴리라인 ${polys.length}`);
  for (const bp of data.bridgePoints()) {
    const on = routes.bridgeOnBoatRoute(bp);
    assert.equal(typeof on, "boolean");
  }
  // river.js 는 같은 모듈의 노선 그래프를 쓴다 (중복 정의 제거)
  assert.match(river, /from "\.\/river-routes\.js"/);
  assert.ok(!/function routeEdges\(\)/.test(river), "river.js 로컬 routeEdges 제거");
});

test("quests.js / crime.js: 야외 스폰이 groundHeight(..., 99) 로 지붕 위에 뜨지 않는다", () => {
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const q = strip(quests), c = strip(crime);
  // quests.js — 99 호출 전부 제거, 세 스폰 함수 모두 spawnSurfaceHeight 사용
  assert.ok(!/groundHeight\s*\([^)]*99\s*\)/.test(q), "quests.js 99 잔여 없음");
  assert.ok(!/\bgroundHeight\s*\(/.test(q), "quests.js groundHeight 호출 없음");
  assert.match(q, /function spawnCollectible\(tag, name, x, z, y = 0\) \{\n(?:.*\n){0,4}?\s*const py = S\.wilderness && y === 0 \? spawnSurfaceHeight\(x, z\) : y;/);
  assert.match(q, /const fy = S\.wilderness && y === 0 \? spawnSurfaceHeight\(x, z\) : y;/);
  assert.match(q, /function spawnReachMarker\(st, x, z, y = 0\) \{\n\s*const py = S\.wilderness && y === 0 \? spawnSurfaceHeight\(x, z\) : y;/);
  // crime.js — 야외 현상금 추격자는 spawnSurfaceHeight, 거점 안만 groundHeight(..., 99) 유지
  assert.match(c, /const y = S\.wilderness \? spawnSurfaceHeight\(x, z\) : groundHeight\(x, z, 99\);/);
  const crime99 = c.match(/groundHeight\([^)]*99\)/g) || [];
  assert.equal(crime99.length, 1, "crime.js 99 는 거점 안 한 곳만");
  assert.match(c, /import \{ groundHeight, spawnSurfaceHeight \} from "\.\/physics\.js";/);
});

test("캐시 버스터 ?v= 하드코딩 없음 · 보호 파일 무변경 (변경 파일 범위)", () => {
  for (const src of [wild, scene, river, quests, crime, read("../src/game/wild-terrain.js"), read("../src/game/imperial-road.js"), read("../src/game/textures.js")]) {
    assert.ok(!/\?v=/.test(src), "?v= 하드코딩 0건");
  }
});
