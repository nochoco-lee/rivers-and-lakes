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

// wilderness.js 다리 블록과 같은 물리 — 곡선 상판 2~4m 구간마다 회전 경사로 + 양끝 경사로 + 난간 콜라이더
function physicsOf(P: any) {
  const ramps: any[] = [];
  const S = P.samples;
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const heading = Math.atan2(dx, dz);
    ramps.push({ minX: Math.min(a.x, b.x) - 5, maxX: Math.max(a.x, b.x) + 5,
      minZ: Math.min(a.z, b.z) - 5, maxZ: Math.max(a.z, b.z) + 5,
      h0: a.top, h1: b.top, kind: "path",
      rot: { cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, halfW: 2.3,
        halfL: Math.hypot(dx, dz) / 2, sin: Math.sin(heading), cos: Math.cos(heading) } });
  }
  for (const r of P.ramps) {
    const rad = Math.hypot(2.3, r.L / 2);
    ramps.push({ minX: r.cx - rad, maxX: r.cx + rad, minZ: r.cz - rad, maxZ: r.cz + rad,
      h0: r.deckY, h1: r.groundY, kind: "path",
      rot: { cx: r.cx, cz: r.cz, halfW: 2.3, halfL: r.L / 2,
        sin: Math.sin(r.heading), cos: Math.cos(r.heading) } });
  }
  const colliders: any[] = [];
  for (let i = 0; i < S.length; i += 2) {
    const sm = S[i], px = sm.tz, pz = -sm.tx;
    for (const side of [-1, 1]) {
      const ox = side * (2.3 - 0.15);
      const rx = sm.x + px * ox, rz = sm.z + pz * ox;
      colliders.push({ minX: rx - 0.275, maxX: rx + 0.275,
        minZ: rz - 0.275, maxZ: rz + 0.275, top: sm.top + 0.6 });
    }
  }
  return { platforms: [], ramps, colliders };
}

// 곡선 상판·양끝 경사로를 따라 시작 지면에서 끝 지면까지 실제 걸음(1.6m/s, 30틱/초)으로 건넌다.
function walkAcross(P: any) {
  const { platforms, ramps, colliders } = physicsOf(P);
  const baseAt = (x: number, z: number) => terrain.wildTerrainSample(x, z);
  const surf = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z, baseAt(x, z).height);
  const terr = (x: number, z: number, feetY: number) =>
    terrainAtFrom(platforms, colliders, ramps, [], x, z, feetY, baseAt(x, z));
  // 경로: 시작 경사로 바닥 → 상판 표본 → 끝 경사로 바닥
  const r0 = P.ramps[0], r1 = P.ramps[1];
  const path: any[] = [{ x: r0.groundX, z: r0.groundZ, deck: false, water: null }];
  for (const sm of P.samples) path.push({ x: sm.x, z: sm.z, deck: true, water: sm.w });
  path.push({ x: r1.groundX, z: r1.groundZ, deck: false, water: null });
  const start = path[0];
  const pos = { x: start.x, y: terrain.wildTerrainHeight(start.x, start.z), z: start.z };
  const DT = 1 / 30, speed = 1.6;
  let blocked = 0, minDeckClear = Infinity, idx = 1, steps = 0;
  const totalLen = (() => { let d = 0; for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i-1].x, path[i].z - path[i-1].z); return d; })();
  const maxSteps = Math.ceil(totalLen / (speed * DT)) + path.length * 8 + 400;
  while (idx < path.length && steps++ < maxSteps) {
    const tgt = path[idx];
    let dx = tgt.x - pos.x, dz = tgt.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.12) { idx++; continue; }
    dx /= dist; dz /= dist;
    const adj = adjustMoveForSlopeWith(surf, terr, pos, dx * speed * DT, dz * speed * DT, false);
    if (adj.blocked) blocked++;
    pos.x += adj.dx; pos.z += adj.dz;
    pos.y = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y + 0.55, baseAt(pos.x, pos.z).height);
    if (tgt.deck && tgt.water != null && idx >= 2) {
      // 상판 위에서는 그 자리의 실제 수면 +0.9m 이상 (첫 표본에 오르는 경사로 구간은 제외)
      const wl = terrain.riverElevationAt(pos.x, pos.z);
      if (wl) minDeckClear = Math.min(minDeckClear, pos.y - wl.elev);
    }
  }
  return { reached: idx >= path.length, blocked, minDeckClear, steps };
}

test("야외 다리 20개: 곡선 상판이 수면 +0.9m 위·형하 아치(+4.0m)로 배 선실을 비우고 양끝 경사로가 마른 둑에 닿는다", () => {
  const bps = data.bridgePoints();
  assert.equal(bps.length, 20, "다리 20개");
  let elevated = 0;
  for (const bp of bps) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName} (${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    assert.ok(P, `${tag} 계획`);
    // 상판이 구간 어디서도 물에 잠기지 않는다 (각 표본: 실제 수면 +0.9m 이상)
    for (const sm of P.samples) {
      assert.ok(sm.top >= sm.w + 0.9 - 1e-6,
        `${tag} s=${sm.s.toFixed(1)} 상판 ${sm.top.toFixed(2)} < 수면 ${sm.w.toFixed(2)} + 0.9`);
    }
    // 형하 아치: 지점 중심 상판 윗면 수면 +4.0m, 하면(3.65m)이 배 선실 지붕(3.39m)보다 0.2m 이상 위
    assert.ok(P.clearanceTop >= 4.0 - 1e-6, `${tag} 아치 정점 ${P.clearanceTop.toFixed(2)}m`);
    assert.ok(P.clearanceUnder >= terrain.BOAT_CABIN_TOP_ABOVE_WATER + 0.2,
      `${tag} 하면 ${P.clearanceUnder.toFixed(2)}m vs 선실 ${terrain.BOAT_CABIN_TOP_ABOVE_WATER}m`);
    const centerSm = P.sampleAtArc(P.sB);
    assert.ok(P.deckCenter >= terrain.wildTerrainHeight(centerSm.x, centerSm.z) + 0.3,
      `${tag} 상판이 지형에 묻힘`);
    // 경사로: 양끝 모두 마른 둑 위(물속 아님), 기울기 ≤ 20°, 길이 2.4~9m
    for (const r of P.ramps) {
      assert.ok(Math.abs(r.slope) <= 0.35, `${tag} 경사로${r.end > 0 ? "+" : "-"} 기울기 ${r.slope.toFixed(3)}rad`);
      assert.ok(r.L >= 2.4 - 1e-6 && r.L <= 9 + 1e-6, `${tag} 경사로 길이 ${r.L.toFixed(2)}`);
      assert.equal(data.riverAtWorld(r.groundX, r.groundZ).inWater, false, `${tag} 경사로 끝이 물속`);
      const wAt = terrain.riverElevationAt(r.groundX, r.groundZ);
      if (wAt) assert.ok(r.groundY >= wAt.elev + 0.1,
        `${tag} 경사로 바닥 ${r.groundY.toFixed(2)} 가 수면 ${wAt.elev.toFixed(2)} 위로 0.2m 미만`);
    }
    // 상판 걷기 기울기 ≤ 20°
    assert.ok(P.maxDeckSlope <= 0.35, `${tag} 상판 최대 기울기 ${P.maxDeckSlope.toFixed(3)}rad`);
    // 교각: 수면/하상까지 닿고 배 항로(중심선) 밖(perp ≥ 5.5m)
    for (const pier of P.piers) {
      assert.ok(pier.perp >= 5.5, `${tag} 교각이 배 항로 안 perp=${pier.perp.toFixed(1)}m`);
      assert.ok(pier.top <= pier.deckY + 1e-6 && pier.top >= pier.deckY - 0.4, `${tag} 교각 윗면 ${pier.top}`);
      assert.ok(pier.foot <= pier.waterY + 1e-6, `${tag} 교각이 수면에 뜸 foot ${pier.foot} water ${pier.waterY}`);
      assert.ok(pier.top - pier.foot >= 0.5, `${tag} 교각 높이 ${(pier.top - pier.foot).toFixed(2)}`);
    }
    if (P.wB >= 2) elevated++;
  }
  assert.ok(elevated >= 7, `고지대 다리 ${elevated}개`);
  // 최악 사례: 장강 (-1685,3684) — 수면 47.4m, 상판 51.4m 이상 (예전 0.90m)
  const worst = bps.find((b: any) => Math.abs(b.x + 1685) < 2 && Math.abs(b.z - 3684) < 2);
  assert.ok(worst, "장강 (-1685,3684) 다리 존재");
  assert.ok(terrain.bridgePlan(worst).deckCenter > 47.5, "장강 최악 다리 상판");
  // 두 번째 고지대: 위수 4925 · 황하 8351
  const wei = terrain.bridgePlan(bps.find((b: any) => Math.abs(b.x - 4925) < 2));
  assert.ok(wei.deckCenter > 46 && wei.deckCenter < 51, `위수 다리 상판 ${wei.deckCenter.toFixed(2)}m`);
});

test("비스듬한 교차 4곳(5°~11.6°): 상판이 관도 곡선을 따라 물 밖 둑까지 이어지고 경사로가 물에 잠기지 않는다", () => {
  const oblique = data.bridgePoints().filter((bp: any) => {
    const at = data.riverAtWorld(bp.x, bp.z);
    const raw = Math.abs(bp.roadHeadingX * at.headingZ - bp.roadHeadingZ * at.headingX);
    return raw < 0.25;
  });
  assert.equal(oblique.length, 4, "비스듬한 교차 4곳");
  for (const bp of oblique) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName} (${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    // 상판 끝(표본 양끝)은 물 밖이고, 경사로 끝도 물 밖이다.
    assert.equal(data.riverAtWorld(P.samples[0].x, P.samples[0].z).inWater, false, `${tag} 시작 상판 끝 물속`);
    assert.equal(data.riverAtWorld(P.samples[P.samples.length - 1].x, P.samples[P.samples.length - 1].z).inWater, false,
      `${tag} 끝 상판 끝 물속`);
    for (const r of P.ramps) {
      assert.equal(data.riverAtWorld(r.groundX, r.groundZ).inWater, false, `${tag} 경사로 끝 물속`);
      assert.ok(r.groundY >= (terrain.riverElevationAt(r.groundX, r.groundZ)?.elev ?? -99) + 0.1,
        `${tag} 경사로 바닥이 수면 아래`);
    }
    // 상판이 강을 가로지르는 물 구간 길이보다 길다(양끝 마른 땅 포함)
    let wetMin = Infinity, wetMax = -Infinity;
    for (const sm of P.samples) if (data.riverAtWorld(sm.x, sm.z).inWater) {
      wetMin = Math.min(wetMin, sm.s); wetMax = Math.max(wetMax, sm.s);
    }
    assert.ok(Number.isFinite(wetMin) && wetMin > P.s0 && wetMax < P.s1, `${tag} 물 구간이 상판 안`);
  }
});

test("야외 다리 20개: 곡선 상판·양끝 경사로를 따라 점프 없이 건너고 상판 구간은 수면 위다", () => {
  for (const bp of data.bridgePoints()) {
    const P = terrain.bridgePlan(bp);
    const tag = `${bp.riverName} (${bp.x.toFixed(0)},${bp.z.toFixed(0)})`;
    const r = walkAcross(P);
    assert.ok(r.reached, `${tag} 건너지 못함 (steps ${r.steps})`);
    assert.equal(r.blocked, 0, `${tag} 막힘 ${r.blocked}틱`);
    assert.ok(r.minDeckClear >= 0.88, `${tag} 상판이 수면에 너무 낮음 ${r.minDeckClear.toFixed(2)}`);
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
  const start = wild.indexOf("// 다리: 관도 곡선을 따라");
  const end = wild.indexOf("// 길가 객잔/폐사찰 자리 결정");
  assert.ok(start > 0 && end > start, "다리·나루터 블록 존재");
  const block = wild.slice(start, end).split("\n").filter((l: string) => !/^\s*\/\//.test(l)).join("\n");
  // gy 는 plan 의 절대 높이를 청크 로컬 프레임(서라운드 groundY 포함)으로 옮기는 데만 더한다.
  assert.match(block, /const P = bridgePlan\(bp\);/);
  assert.match(block, /const P = portPlan\(port\);/);
  assert.match(block, /const groundY = gy \+ r\.groundY, deckEnd = gy \+ r\.deckY;/);
  assert.match(block, /const baseY = gy \+ P\.baseY, dockTop = gy \+ P\.dockTop;/);
  assert.match(block, /bridgeDeckMeshForChunk\(P, originX, originZ, gy, chunkRect\)/);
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
