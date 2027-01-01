// tests/bridge-and-port-elevation.test.ts — 야외 다리 20개·나루터 부두 13개 높이 (2027-01-01)
// 문제: 야외 다리(bridgePoints 20)·나루터 부두(GEOGRAPHY.ports 13)가 절대 gy=0 기준으로
// 세워져 상승 하천·지형에서 최대 70.2m(장강 -1685,3684)·53.8m(아미산) 아래 파묻혀 있었다.
// 수정: wild-terrain.js 의 bridgePlan/portPlan 이 riverElevationAt 실제 수면과 양안 지형으로
// 상판·경사로·난간·교각·라벨·부두·기둥·등롱 높이를 정하고, wilderness.js 가 그대로 그린다.
//  · 다리 상판 = max(구간 최고 수면 + 0.9m, 양안 지형 + 0.1m) — 물에 잠기지 않고 지형에 묻히지 않는다.
//  · 양끝 경사로(시각·물리) = 실제 (상판, 양안 지형) 두 끝 — 높이 차가 크면 길이를 늘려 기울기 ≤ 0.4rad.
//  · 비스듬한 교차는 교량 길이 = 강 폭/sin(교차각) + 18 (최대 2.5배), 교각은 물가 안쪽·항로 밖.
//  · 부두 상판 = 수면 + 0.73m, 기둥은 하상·지면까지, 등롱은 부두 상판 위.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
} from "../src/game/collision-core.js";

const originalDocument = (globalThis as any).document;
const originalFetch = globalThis.fetch;
(globalThis as any).document = { baseURI: "http://localhost/" };
globalThis.fetch = (async () => ({ ok: false })) as any;
const terrain = await import("../src/game/wild-terrain.js") as any;
const data = await import("../src/game/data.js") as any;
if (originalDocument === undefined) delete (globalThis as any).document;
else (globalThis as any).document = originalDocument;
globalThis.fetch = originalFetch;

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// wilderness.js inHubArea 와 같은 판정 (±4m 여유)
function inHubArea(wx: number, wz: number): boolean {
  return data.GEOGRAPHY.hubs.some((h: any) => {
    const hw = data.hubWorldPos(h.id);
    const layout = data.hubLayoutOf(h.id);
    if (layout && layout.bounds) {
      const b = layout.bounds;
      return wx > hw.x + b.minX - 4 && wx < hw.x + b.maxX + 4 &&
        wz > hw.z + b.minZ - 4 && wz < hw.z + b.maxZ + 4;
    }
    return Math.hypot(hw.x - wx, hw.z - wz) < 40;
  });
}

// wilderness.js 다리 블록과 같은 물리 (상판 경사로·양끝 경사로·난간 콜라이더)
function physicsOf(P: any) {
  const { bp, len, sinH, cosH } = P;
  const ramps: any[] = [{ // 상판: 양끝 (수면+0.9m)을 잇는 완만한 경사로
    minX: bp.x - len, maxX: bp.x + len, minZ: bp.z - len, maxZ: bp.z + len,
    h0: P.deckNeg, h1: P.deckPos, kind: "path",
    rot: { cx: bp.x, cz: bp.z, halfW: 2.3, halfL: len / 2, sin: sinH, cos: cosH } }];
  for (const r of P.ramps) {
    const rad = Math.hypot(2.3, r.L / 2);
    ramps.push({ minX: r.cx - rad, maxX: r.cx + rad, minZ: r.cz - rad, maxZ: r.cz + rad,
      h0: r.end > 0 ? r.deckY : r.groundY, h1: r.end > 0 ? r.groundY : r.deckY, kind: "path",
      rot: { cx: r.cx, cz: r.cz, halfW: 2.3, halfL: r.L / 2, sin: sinH, cos: cosH } });
  }
  const colliders: any[] = [];
  for (const side of [-1, 1]) {
    const rx = bp.x + cosH * side * 2.15, rz = bp.z - sinH * side * 2.15;
    for (let d = -len / 2 + 3; d < len / 2 - 2; d += 4)
      colliders.push({ minX: rx + sinH * d - 0.275, maxX: rx + sinH * d + 0.275,
        minZ: rz + cosH * d - 0.275, maxZ: rz + cosH * d + 0.275, top: P.deckAt(d) + 0.6 });
  }
  return { platforms: [], ramps, colliders };
}

// 양방향 보행: 한쪽 진입부에서 상판·경사로를 따라 반대편 진입부까지 점프 없이 건넌다.
function walkAcross(P: any, dir: number) {
  const { platforms, ramps, colliders } = physicsOf(P);
  const { bp, sinH, cosH, len } = P;
  const baseAt = (x: number, z: number) => terrain.wildTerrainSample(x, z);
  const surf = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z, baseAt(x, z).height);
  const terr = (x: number, z: number, feetY: number) =>
    terrainAtFrom(platforms, colliders, ramps, [], x, z, feetY, baseAt(x, z));
  const startS = dir * -(len / 2 + 12);
  const sx = bp.x + sinH * startS, sz = bp.z + cosH * startS;
  const pos = { x: sx, y: terrain.wildTerrainHeight(sx, sz), z: sz };
  const DT = 1 / 30, speed = 1.6;
  let blocked = 0, minClear = Infinity, maxClear = -Infinity;
  const steps = Math.ceil((len + 30) / (speed * DT));
  for (let i = 0; i < steps; i++) {
    const adj = adjustMoveForSlopeWith(surf, terr, pos, sinH * dir * speed * DT, cosH * dir * speed * DT, false);
    if (adj.blocked) blocked++;
    pos.x += adj.dx; pos.z += adj.dz;
    pos.y = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y + 0.55, baseAt(pos.x, pos.z).height);
    const s = (pos.x - bp.x) * sinH + (pos.z - bp.z) * cosH;
    if (Math.abs(s) <= len / 2 - 0.5) { // 상판 위 구간: 수면보다 0.55m 이상 위
      const c = pos.y - P.waterAt(s);
      minClear = Math.min(minClear, c); maxClear = Math.max(maxClear, c);
    }
    if (s * dir > len / 2 + 8) break;
  }
  const endS = (pos.x - bp.x) * sinH + (pos.z - bp.z) * cosH;
  return { endS, blocked, minClear, maxClear };
}

test("야외 다리 20개: 상판이 구간 전체에서 실제 수면 +0.9m 위, 지형에 묻히지 않고 양끝 경사로가 이어진다", () => {
  const bps = data.bridgePoints();
  assert.equal(bps.length, 20, "다리 20개");
  let elevated = 0;
  for (const bp of bps) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName} (${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    // 상판이 구간 어디서도 물에 잠기지 않는다 (양끝 수면+0.9m 를 잇는 직선, 솟는 곳은 올림)
    for (let i = 0; i <= 20; i++) {
      const d = -P.len / 2 + P.len * i / 20;
      assert.ok(P.deckAt(d) >= P.waterAt(d) + 0.9 - 1e-6, `${tag} d=${d.toFixed(1)} 상판 ${P.deckAt(d).toFixed(2)} < 수면 ${P.waterAt(d).toFixed(2)} + 0.9`);
    }
    // 지형 아래 파묻힘 없음 (상판이 다리 중심 지형보다 위)
    const centerTerrain = terrain.wildTerrainHeight(bp.x, bp.z);
    assert.ok(P.deckCenter >= centerTerrain + 0.3, `${tag} 상판이 지형에 묻힘 ${P.deckCenter.toFixed(2)} vs ${centerTerrain.toFixed(2)}`);
    // 양끝 경사로가 실제 두 끝(상판 끝·지면)을 잇는다 — 걸어 오를 수 있는 기울기(≤ 0.4rad ≈ 22°)
    for (const r of P.ramps) {
      assert.ok(Math.abs(r.slope) <= 0.4, `${tag} 경사로${r.end > 0 ? "+" : "-"} 기울기 ${r.slope.toFixed(3)}rad (상판끝 ${r.deckY.toFixed(2)} 지면 ${r.groundY.toFixed(2)} L ${r.L.toFixed(1)})`);
      assert.ok(r.L >= 2.4 - 1e-6 && r.L <= 6 + 1e-6, `${tag} 경사로 길이 ${r.L.toFixed(2)}`);
    }
    // 양끝 지면은 제 끝의 둑(수면 + 0.5m) 높이다 — 강을 따라 놓인 비스듬한 교차는 양끝 수면이
    // 달라 둑 높이도 다르고(아미 장강 5m), 양끝이 아직 물 위면 하상(수면 - 0.55m)까지 내려간다.
    for (const r of P.ramps) {
      const wEnd = P.waterAt(r.end * (P.len / 2 + 2.4));
      assert.ok(r.groundY >= wEnd - 1.2 && r.groundY <= wEnd + 0.9,
        `${tag} 경사로${r.end > 0 ? "+" : "-"} 바닥 ${r.groundY.toFixed(2)} 가 제 끝 수면 ${wEnd.toFixed(2)} 둑/하상 범위 밖`);
    }
    // 교각: 상판 아래에서 수면/하상까지 닿고, 배 항로(중심선) 밖이다
    for (const pier of P.piers) {
      assert.ok(pier.perp >= 5.5, `${tag} 교각이 배 항로 안 perp=${pier.perp.toFixed(1)}m`);
      assert.ok(pier.top <= P.deckAt(pier.d) + 1e-6 && pier.top >= P.deckAt(pier.d) - 0.4, `${tag} 교각 윗면 ${pier.top}`);
      assert.ok(pier.foot <= P.waterAt(pier.d) + 1e-6, `${tag} 교각이 수면에 뜸 foot ${pier.foot} water ${P.waterAt(pier.d)}`);
      assert.ok(pier.top - pier.foot >= 0.5, `${tag} 교각 높이 ${(pier.top - pier.foot).toFixed(2)}`);
    }
    if (P.waterMax >= 2) elevated++;
  }
  assert.ok(elevated >= 7, `고지대 다리 ${elevated}개`);
  // 최악 사례: 장강 (-1685,3684) — 수면 48m, 상판 49m 이상 (예전 0.90m)
  const worst = bps.find((b: any) => Math.abs(b.x + 1685) < 2 && Math.abs(b.z - 3684) < 2);
  assert.ok(worst, "장강 (-1685,3684) 다리 존재");
  assert.ok(terrain.bridgePlan(worst).deckCenter > 47.5, "장강 최악 다리 상판");
  // 두 번째 고지대: 위수 4925 · 황하 8351
  const wei = terrain.bridgePlan(bps.find((b: any) => Math.abs(b.x - 4925) < 2));
  assert.ok(wei.deckCenter > 45 && wei.deckCenter < 47.5, `위수 다리 상판 ${wei.deckCenter.toFixed(2)}m`);
});

test("야외 다리 20개: 상판·경사로 물리를 따라 양방향 점프 없이 건너고 상판 구간은 수면 위다", () => {
  for (const bp of data.bridgePoints()) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName} (${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    for (const dir of [1, -1]) {
      const r = walkAcross(P, dir);
      assert.ok(r.endS * dir > P.len / 2 + 5, `${tag} dir ${dir} 건너지 못함 endS=${r.endS.toFixed(1)} (len/2 ${(P.len / 2).toFixed(1)})`);
      assert.ok(r.minClear >= 0.88, `${tag} dir ${dir} 상판이 수면에 너무 낮음 ${r.minClear.toFixed(2)}`);
      assert.ok(r.maxClear <= 2.2, `${tag} dir ${dir} 상판이 수면 위로 뜸 ${r.maxClear.toFixed(2)}`);
      assert.equal(r.blocked, 0, `${tag} dir ${dir} 막힘 ${r.blocked}틱`);
    }
  }
});

test("나루터 13개: 부두 상판이 실제 수면 +0.73m 위, 지형에 묻히지 않고 기둥·등롱이 부두에 붙는다", () => {
  const ports = data.GEOGRAPHY.ports;
  assert.equal(ports.length, 13, "나루터 13개");
  for (const port of ports) {
    const P = terrain.portPlan(port);
    const tag = `${port.id}(${port.name})`;
    assert.ok(P.dockTop >= P.baseY + 0.5, `${tag} 부두 상판이 수면에 잠김 ${P.dockTop.toFixed(2)} vs ${P.baseY.toFixed(2)}`);
    // 지형 아래 파묻힘 없음 — 부두 상판이 나루터 지형보다 위 (예전엔 상승 하천에서 53m 아래)
    const tAt = terrain.wildTerrainHeight(P.x, P.z);
    assert.ok(P.dockTop >= tAt + 0.2, `${tag} 부두가 지형에 묻힘 ${P.dockTop.toFixed(2)} vs ${tAt.toFixed(2)}`);
    assert.ok(P.dockTop - tAt <= 2.0, `${tag} 부두가 지형 위로 공중 부양 ${(P.dockTop - tAt).toFixed(2)}m`);
    // 기둥: 부두 상판 위 0.22m(난간 기둥)부터 하상·지면까지 닿는다
    for (const pil of P.pillars) {
      const g = terrain.wildTerrainHeight(pil.x, pil.z);
      assert.ok(pil.bottom <= Math.min(g, P.baseY + 0.55) - 0.1, `${tag} 기둥이 바닥에 안 닿음 ${pil.bottom.toFixed(2)}`);
      assert.ok(pil.top >= P.dockTop - 0.05, `${tag} 기둥이 상판보다 낮음 ${pil.top.toFixed(2)}`);
    }
    // 양끝 경사로: 부두 상판 → 실제 바닥(수면 위로 클램프) — 걸어 오르내릴 수 있는 기울기
    for (const r of P.ramps) {
      assert.ok(r.groundY >= P.baseY, `${tag} 경사로 바닥이 수면 아래 ${r.groundY.toFixed(2)}`);
      assert.ok(Math.abs(r.slope) <= 0.4, `${tag} 경사로 기울기 ${r.slope.toFixed(3)}rad`);
    }
    // 등롱은 부두 상판 위(안쪽 가장자리)
    assert.ok(Math.abs(P.lantern.y - P.dockTop) < 1e-6, `${tag} 등롱 높이 ${P.lantern.y}`);
  }
  // 최악 사례: 아미산(수면 52.6m)·무당산 한수(48.0m)·낙양 황하(11.5m)
  const emeiP = terrain.portPlan(ports.find((p: any) => p.id === "emei"));
  assert.ok(emeiP.baseY > 50, `아미산 나루터 수면 ${emeiP.baseY.toFixed(1)}m`);
  assert.ok(emeiP.dockTop > 53, `아미산 부두 상판 ${emeiP.dockTop.toFixed(1)}m (예전 0.73m)`);
});

test("거점 담당 분류: 나루터 13곳 전부 거점 씬 담당(inHubArea), 다리는 6개가 거점 안·14개가 야외", () => {
  // wilderness.js 는 !aboard && inHubArea 인 나루터를 그리지 않는다(거점 씬이 배 승선을 담당).
  // 배를 탄 동안에는 항로 전체에 강·부두가 이어져야 하므로 거점 안 부두도 그려지고,
  // 그 부두 높이도 실제 수면(riverElevationAt) 기준이다.
  const portHubs = data.GEOGRAPHY.ports.filter((p: any) => {
    const w = data.portWorldPos(p);
    return inHubArea(w.x, w.z);
  });
  assert.equal(portHubs.length, 13, "나루터 13곳 모두 거점 영역 안");
  const inHubBridges = data.bridgePoints().filter((bp: any) => inHubArea(bp.x, bp.z));
  assert.equal(inHubBridges.length, 6, `거점 안 다리 ${inHubBridges.length}개 (개방·개봉·아미·남경×2·중경)`);
});

test("wilderness.js: 다리·나루터 높이가 절대 gy 고정 상수가 아니라 plan(수면 기준)에서 온다", () => {
  const wild = read("../src/game/wilderness.js");
  const start = wild.indexOf("// 다리: 길이 강을 건너는 지점");
  const end = wild.indexOf("// 길가 객잔/폐사찰 자리 결정");
  assert.ok(start > 0 && end > start, "다리·나루터 블록 존재");
  const block = wild.slice(start, end).split("\n").filter((l: string) => !/^\s*\/\//.test(l)).join("\n");
  // gy 는 plan 의 절대 높이를 청크 로컬 프레임(서라운드 groundY 포함)으로 옮기는 데만 더한다.
  assert.match(block, /const P = bridgePlan\(bp\);/);
  assert.match(block, /const P = portPlan\(port\);/);
  assert.match(block, /const dNeg = gy \+ P\.deckNeg, dPos = gy \+ P\.deckPos, midY = gy \+ P\.deckCenter;/);
  assert.match(block, /const baseY = gy \+ P\.baseY, dockTop = gy \+ P\.dockTop;/);
  // 그 밖에 gy + 숫자 고정 상수 금지 (예전 gy+0.72·gy+0.9·gy+0.55·gy+0.73·gy+3.4·gy+3.6 …)
  const bare = block.match(/gy\s*\+\s*(?!P\.)[0-9.]/g) || [];
  assert.deepEqual(bare, [], `gy 고정 상수 ${bare.length}개 남음`);
});

test("야외 거점 미리보기: 하천이 패드를 뚫은 아미산·낙양 등 원반이 뜨는 거점은 미리보기를 생략한다", () => {
  // 평평한 미리보기 원반(hubBase 높이)이 하천 골짜기 위에 떠 보이는 거점 — 아미산(27.3m)·낙양(16.6m)·
  // 화산(7.8m)·곤륜(5.8m). 이 밖의 거점은 미리보기를 그대로 세운다.
  assert.equal(terrain.hubPreviewWouldFloat("emei"), true);
  assert.equal(terrain.hubPreviewWouldFloat("luoyang"), true);
  assert.equal(terrain.hubPreviewWouldFloat("huashan"), true);
  assert.equal(terrain.hubPreviewWouldFloat("hangzhou"), false);
  assert.equal(terrain.hubPreviewWouldFloat("shaolin"), false);
  // 아미산·낙양은 하천이 거점 패드를 뚫는다(패드 71.1m vs 장강 52.6m · 20.0m vs 황하 11.45m)
  assert.equal(terrain.hubPadCarved("emei"), true);
  assert.equal(terrain.hubPadCarved("luoyang"), true);
  assert.equal(terrain.hubPadCarved("hangzhou"), false);
});
