// 거점 생활키트 5종 도시 확장(배치 4: 낙양·개봉·소주) 회귀 테스트 — 2026-12-29 승인 [#1482]
// "소림·항주에 검증된 5종 생활·수련 키트를 신도시 5곳이나 낙양·개봉·소주에도 확장해 줘!"
//
// 검증 범위:
//  1) 낙양·개봉·소주에 5키트(약초원·다관·저잣거리·매화장·궁도 사대·석비림·기원 사당)가
//     도시별 팔레트로 빈 터에 겹침 없이 놓이고, 기존 건물·벽·길·소품·NPC·동선·역참·출구·스폰과
//     부딪히지 않는다 + 돌길이 도로 가장자리에 0m 간격으로 닿는다 + 도시 장식이 마당·돌길을 비운다
//  2) 모든 지점(약초밭·연단로·다탁·바둑판·만두·골동품·매화장 시발점·궁도 사대·주석비·향로)에
//     걸어서 닿는다 (같은 키트 기하는 소림·항주와 동일)
//  3) 생활 NPC 12명×3도시: courtyardRole·자기 마당 안·부품 0.85m/벽 0.95m 여유·역할별 지점 곁
//  4) 도시별 설정: 표지판 이름·석비 비문 6기(steleInk)·주석비 글씨·도시별 석비 참오 비문 9편·
//     3단계 소문(하북팽가·남궁세가·제갈세가·황보세가·하오문)·차값/기원값·팔레트
//  5) hub-layouts.json ↔ src/game/data.js 내장 사본 동기화
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, spawnSurfaceHeightFrom,
} from "../src/game/collision-core.js";
import {
  COURTYARD_KINDS, COURTYARD_STYLES, MARKET_STALLS, courtyardSpec, courtyardCollision,
} from "../src/game/courtyard-kits-spec.js";
import {
  COURTYARD_RUMOR_ROLES, PRAY_COST, STELE_PASSAGES_BY_HUB, TEA_REST_COST,
  courtyardRumorLine, emptyCourtyardState, steleComprehendOutcome, stelePassagesFor,
} from "../src/game/courtyard-rules.js";
import { cityDressPlan } from "../src/game/city-dress.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const courtyardsOf = (id: string) => layoutOf(id).elements.filter((e: any) => e.kind === "courtyard");
const specOf = (id: string, kit: string) => courtyardSpec(courtyardsOf(id).find((e: any) => e.kit === kit));

const BATCH4 = ["luoyang", "kaifeng", "suzhou"] as const;
const BATCH5 = ["yangzhou", "nanjing", "wuhan", "chongqing", "jinan"] as const;
const ALL_CITIES = [...BATCH4, ...BATCH5] as const;
const STYLE_OF: Record<string, string> = {
  luoyang: "luoyang", kaifeng: "kaifeng", suzhou: "suzhou",
  yangzhou: "yangzhou", nanjing: "nanjing", wuhan: "wuhan", chongqing: "chongqing", jinan: "jinan",
};
const PREFIX_OF: Record<string, string> = {
  luoyang: "ly", kaifeng: "kf", suzhou: "sz",
  yangzhou: "yz", nanjing: "nj", wuhan: "wh", chongqing: "cq", jinan: "jn",
};
const CLAN_WORDS = ["하북팽가", "남궁세가", "제갈세가", "황보세가", "하오문"];
const ROLES = new Set([
  "herb_keeper", "tea_master", "go_master", "food_vendor", "curio_vendor", "gossip", "rumor",
  "plum_master", "archery_master", "archery_disciple", "stele_keeper", "pilgrim",
]);
const KIT_OF_ROLE: Record<string, string> = {
  herb_keeper: "herb_garden", tea_master: "tea_pavilion", go_master: "tea_pavilion",
  food_vendor: "market_plaza", curio_vendor: "market_plaza", gossip: "market_plaza", rumor: "market_plaza",
  plum_master: "plum_archery", archery_master: "plum_archery", archery_disciple: "plum_archery",
  stele_keeper: "stele_shrine", pilgrim: "stele_shrine",
};

// 소품 충돌 반경 (courtyard-kits-batch1.test.ts · apply-courtyard-kits-cities.py 와 같은 근사)
const PROP_R: Record<string, number> = {
  tree: 0.4, pine: 0.35, bamboo: 0.35, rock: 0.6, lantern: 0.0, crate: 0.475, jar: 0.4, cart: 0.9,
  well: 0.8, herb: 0.0, boat: 1.0, banner: 0.175, pagoda: 0.75, dummy: 0.35, incense: 0.55,
};

function rectOfElement(e: any) {
  let w = e.w ?? 8, d = e.d ?? 6;
  const c = Math.round(Math.cos(e.rotationY || 0)), s = Math.round(Math.sin(e.rotationY || 0));
  if (Math.abs(s) === 1) [w, d] = [d, w];
  return { x0: e.x - w / 2, x1: e.x + w / 2, z0: e.z - d / 2, z1: e.z + d / 2 };
}
const overlaps = (a: any, b: any) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.001 &&
  Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.001;
const rectOfBox = (b: any) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 });
function segHitsRect(x1: number, z1: number, x2: number, z2: number, r: any) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.2));
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true;
  }
  return false;
}

// ── 걷기 시뮬레이션 (sim.js와 같은 순서: 경사 조정 → 충돌 → 중력/지면) ──
function walk(col: any, sx: number, sz: number, dx: number, dz: number, ticks = 200) {
  const { platforms, colliders, ramps } = col;
  const pos = { x: sx, y: spawnSurfaceHeightFrom(platforms, colliders, ramps, sx, sz), z: sz, vy: 0 };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  const DT = 1 / 30, SPEED = 5.5, GRAVITY = 22;
  let maxY = pos.y;
  const path: Array<{ x: number; y: number; z: number }> = [{ ...pos }];
  for (let t = 0; t < ticks; t++) {
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, dx * SPEED * DT, dz * SPEED * DT, false);
    const fx = pos.x, fz = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fx, fz);
    const g = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y);
    if (pos.y > g || pos.vy > 0) {
      pos.vy -= GRAVITY * DT; pos.y += pos.vy * DT;
      const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, pos.y);
      if (pos.vy <= 0 && pos.y <= g2) { pos.y = g2; pos.vy = 0; }
    } else { pos.y = g; pos.vy = 0; }
    maxY = Math.max(maxY, pos.y);
    path.push({ x: pos.x, y: pos.y, z: pos.z });
  }
  return { ...pos, maxY, path };
}
function reached(r: { path: Array<{ x: number; y: number; z: number }> }, st: any, floorY: number | null = null) {
  return r.path.some((p) => Math.hypot(p.x - st.x, p.z - st.z) <= st.radius &&
    (floorY === null || Math.abs(p.y - floorY) <= 0.02));
}
const unit = (dx: number, dz: number): [number, number] => {
  const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
};

// ── 1. 배치·설정 ──
for (const hubId of ALL_CITIES) {
  test(`생활키트 도시 배치(${hubId}): 5키트가 빈 터에 0겹침·도시 팔레트로 놓이고 돌길이 도로에 0m 간격으로 닿는다`, () => {
    const lay = layoutOf(hubId);
    const els = courtyardsOf(hubId);
    assert.deepEqual(els.map((e: any) => e.kit).sort(), [...COURTYARD_KINDS].sort(), "다섯 키트 전부");
    const styleName = STYLE_OF[hubId];
    for (const el of els) {
      assert.equal(el.style, styleName, `${el.kit} 팔레트`);
      assert.ok(el.name && el.name.length >= 3, `${el.kit} 이름표`);
      assert.ok(COURTYARD_STYLES[el.style], "스타일 정의");
    }
    // 다른 거점(소림·항주·도시 8곳 제외)에는 아직 생활키트가 없다
    for (const l of data.layouts) {
      if (l.id === "shaolin" || l.id === "hangzhou" || (ALL_CITIES as readonly string[]).includes(l.id)) continue;
      assert.equal(l.elements.filter((e: any) => e.kind === "courtyard").length, 0, `${l.id}에는 아직 없음`);
    }

    const specs = els.map((e: any) => courtyardSpec(e));
    const pads = specs.map((s: any) => ({ x0: s.cx - s.chw, x1: s.cx + s.chw, z0: s.cz - s.chd, z1: s.cz + s.chd }));
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++)
      assert.ok(!overlaps(pads[i], pads[j]), `키트 포장 ${specs[i].kit}·${specs[j].kit} 겹침`);

    // 도시 장식(city-dress)이 생활키트 마당·돌길에 소품을 얹지 않는다 (점유 여유 반경 안)
    const dress = cityDressPlan(lay, hubId);
    assert.ok(dress, `${hubId} 도시 장식 계획`);
    const dressGroups = ["trees", "bamboo", "lanterns", "pennants", "planters", "shrubs", "barrels", "blossoms"]
      .map((k) => [k, (dress as any)[k]] as [string, any[]]);
    for (const [kind, arr] of dressGroups) for (const o of arr) for (const s of specs) {
      assert.ok(!(o.x > s.cx - s.chw - 0.5 && o.x < s.cx + s.chw + 0.5 &&
        o.z > s.cz - s.chd - 0.5 && o.z < s.cz + s.chd + 0.5), `도시 장식 ${kind}가 ${s.kit} 마당 안에`);
      for (const pa of s.paths)
        assert.ok(!(o.x > pa.x - pa.w / 2 - 0.5 && o.x < pa.x + pa.w / 2 + 0.5 &&
          o.z > pa.z - pa.d / 2 - 0.5 && o.z < pa.z + pa.d / 2 + 0.5), `도시 장식 ${kind}가 ${s.kit} 돌길 위에`);
    }

    const other = lay.elements.filter((e: any) => e.kind !== "courtyard");
    const ownNpcs = new Set(lay.npcs.filter((n: any) => n.courtyardRole).map((n: any) => n.id));
    const b = lay.bounds;

    for (const s of specs) {
      const p0 = specs.indexOf(s);
      const pad = pads[p0];
      // bounds 안 + 편안한 여유(3m 이상)
      assert.ok(pad.x0 >= b.minX + 3 && pad.x1 <= b.maxX - 3 && pad.z0 >= b.minZ + 3 && pad.z1 <= b.maxZ - 3,
        `${s.kit} bounds 여유`);
      // 기존 구조물·길과 겹치지 않는다 (모든 비-courtyard 요소)
      for (const e of other) assert.ok(!overlaps(pad, rectOfElement(e)), `${s.kit} 포장이 ${e.kind}(${e.sign || ""})와 겹침`);
      for (const rd of lay.roads) {
        const r = { x0: rd.x - rd.w / 2, x1: rd.x + rd.w / 2, z0: rd.z - rd.d / 2, z1: rd.z + rd.d / 2 };
        assert.ok(!overlaps(pad, r), `${s.kit} 포장이 길과 겹침`);
      }
      for (const p of lay.props) {
        const rad = PROP_R[p.kind] ?? 0.4;
        assert.ok(!(p.x > pad.x0 - rad && p.x < pad.x1 + rad && p.z > pad.z0 - rad && p.z < pad.z1 + rad),
          `${s.kit} 포장 안 소품 ${p.kind}(${p.x},${p.z})`);
      }
      // 기존 NPC(생활키트 NPC 제외)·동선·역참·출구·스폰과 안 겹침
      for (const n of lay.npcs) {
        if (ownNpcs.has(n.id)) continue;
        const wr = n.wanderRadius ?? 1;
        assert.ok(!(n.x > pad.x0 - wr - 0.9 && n.x < pad.x1 + wr + 0.9 && n.z > pad.z0 - wr - 0.9 && n.z < pad.z1 + wr + 0.9),
          `${s.kit} 터에 기존 NPC ${n.id}`);
        if (n.route) for (let i = 0; i < n.route.length; i++) {
          const a = n.route[i], c = n.route[(i + 1) % n.route.length];
          assert.ok(!segHitsRect(a[0], a[1], c[0], c[1], pad), `${s.kit} 터를 지나는 동선 ${n.id}`);
        }
      }
      const tp = lay.travelPoint;
      assert.ok(!(tp.x > pad.x0 - 2 && tp.x < pad.x1 + 2 && tp.z > pad.z0 - 2 && tp.z < pad.z1 + 2), "역참과 안 겹침");
      for (const ex of lay.exits || [])
        assert.ok(!(ex.x > pad.x0 - 2 && ex.x < pad.x1 + 2 && ex.z > pad.z0 - 2 && ex.z < pad.z1 + 2), "출구와 안 겹침");
      for (const sp of Object.values(lay.spawnPoints || {}) as any[])
        assert.ok(!(sp.x > pad.x0 - 1 && sp.x < pad.x1 + 1 && sp.z > pad.z0 - 1 && sp.z < pad.z1 + 1), "스폰과 안 겹침");

      // 돌길: bounds 안, 다른 구조물·소품과 안 겹침, 도로에 0m 간격으로 닿음
      assert.ok(s.paths.length >= 1, `${s.kit} 돌길 하나`);
      let touchesRoad = false;
      for (const pa of s.paths) {
        const pr = rectOfBox(pa);
        assert.ok(pr.x0 >= b.minX && pr.x1 <= b.maxX && pr.z0 >= b.minZ && pr.z1 <= b.maxZ, `${s.kit} 길 bounds 안`);
        for (const e of other) {
          const r = rectOfElement(e);
          if (!overlaps(pr, r)) continue;
          const ox = Math.min(pr.x1, r.x1) - Math.max(pr.x0, r.x0), oz = Math.min(pr.z1, r.z1) - Math.max(pr.z0, r.z0);
          assert.ok(ox <= 0.05 || oz <= 0.05, `${s.kit} 길이 ${e.kind}(${e.sign || ""})와 ${ox.toFixed(2)}x${oz.toFixed(2)} 겹침`);
        }
        for (const rd of lay.roads) {
          const r = { x0: rd.x - rd.w / 2, x1: rd.x + rd.w / 2, z0: rd.z - rd.d / 2, z1: rd.z + rd.d / 2 };
          const ox = Math.min(pr.x1, r.x1) - Math.max(pr.x0, r.x0), oz = Math.min(pr.z1, r.z1) - Math.max(pr.z0, r.z0);
          assert.ok(!(ox > 0.05 && oz > 0.05), `${s.kit} 길이 도로와 겹침`);
          const dx = Math.max(r.x0 - pr.x1, 0, pr.x0 - r.x1);
          const dz = Math.max(r.z0 - pr.z1, 0, pr.z0 - r.z1);
          if (Math.hypot(dx, dz) <= 0.05) touchesRoad = true;
        }
        for (const p of lay.props) {
          const rad = PROP_R[p.kind] ?? 0.4;
          assert.ok(!(p.x > pr.x0 - rad && p.x < pr.x1 + rad && p.z > pr.z0 - rad && p.z < pr.z1 + rad),
            `${s.kit} 길 위 소품 ${p.kind}(${p.x},${p.z})`);
        }
      }
      assert.ok(touchesRoad, `${s.kit} 돌길이 도로에 0m 간격으로 닿는다`);

      // 부품: 포장 안, 값 정상, 겹침 없음(마루 위 소품 허용), 단차 < STEP_UP
      for (const c of s.colliders) {
        for (const f of ["x", "z", "w", "d", "top"]) assert.ok(Number.isFinite((c as any)[f]), `${s.kit} ${c.kind} ${f}`);
        assert.ok(c.w > 0 && c.d > 0 && c.top > 0.1 && c.top < 5.5, `${s.kit} ${c.kind} 크기`);
        const r = rectOfBox(c);
        assert.ok(r.x0 >= pad.x0 - 0.01 && r.x1 <= pad.x1 + 0.01 && r.z0 >= pad.z0 - 0.01 && r.z1 <= pad.z1 + 0.01,
          `${s.kit} ${c.kind}가 포장 밖으로 나감`);
        if (c.step) assert.ok(c.top - 0 < STEP_UP, `${s.kit} 단차 ${c.kind} ${c.top} ≥ STEP_UP`);
      }
      for (let i = 0; i < s.colliders.length; i++) for (let j = i + 1; j < s.colliders.length; j++) {
        const a = s.colliders[i], c = s.colliders[j];
        if (!overlaps(rectOfBox(a), rectOfBox(c))) continue;
        const onFloor = a.kind === "floor" || c.kind === "floor";
        assert.ok(onFloor, `${s.kit} 부품 겹침: ${a.kind}(${a.x},${a.z}) × ${c.kind}(${c.x},${c.z})`);
      }
      for (const p of s.platforms) {
        if (p.kind === "roof") { // 정자 지붕 플랫폼: 걷기 단차가 아니라 지붕 높이
          assert.equal(p.step, false, `${s.kit} roof 플랫폼은 step 아님`);
          assert.ok(p.top > 2, `${s.kit} roof 플랫폼 높이`);
          continue;
        }
        assert.equal(p.step, true, `${s.kit} ${p.kind} 플랫폼은 걷기 단차`);
        assert.ok(p.top < STEP_UP, `${s.kit} 플랫폼 ${p.kind} 높이`);
      }
      // 상호작용 지점: 키트별 구성·유한값·마당 안
      const kinds = s.stations.map((t: any) => t.kind).sort();
      if (s.kit === "herb_garden") assert.deepEqual(kinds, ["furnace", "herb_bed"]);
      if (s.kit === "tea_pavilion") assert.deepEqual(kinds, ["go_board", "tea_table"]);
      if (s.kit === "market_plaza") assert.deepEqual(kinds, ["market_curio", "market_food"]);
      if (s.kit === "plum_archery") assert.deepEqual(kinds, ["archery_line", "plum_start"]);
      if (s.kit === "stele_shrine") assert.deepEqual(kinds, ["shrine_pray", "stele_grand"]);
      for (const t of s.stations) {
        for (const f of ["x", "z", "y", "radius"]) assert.ok(Number.isFinite((t as any)[f]), `${t.kind} ${f}`);
        assert.ok(t.radius >= 2.0 && t.radius <= 3.0, `${t.kind} 반경`);
        assert.ok(t.title && t.title.length >= 2, `${t.kind} 이름`);
        assert.ok(Math.abs(t.x - s.cx) <= s.hw && Math.abs(t.z - s.cz) <= s.hd, `${t.kind} 마당 안`);
        assert.ok(t.y - s.by >= -0.01 && t.y - s.by <= 0.4, `${t.kind} 높이`);
      }
      if (s.kit === "market_plaza") {
        // 도시별 노점 6개(동·서 3개씩) + 도시 이름표, 가운데 통로 5m 이상
        assert.equal(s.stalls.length, 6, "노점 6개");
        assert.equal(s.stalls.length, (MARKET_STALLS as any)[s.style].length, "도시별 노점 설정");
        const east = s.stalls.filter((x: any) => x.side === "east");
        const west = s.stalls.filter((x: any) => x.side === "west");
        const gap = Math.min(...east.map((x: any) => x.x - x.w / 2)) - Math.max(...west.map((x: any) => x.x + x.w / 2));
        assert.ok(gap >= 5.0, `가운데 통로 ${gap.toFixed(2)}m ≥ 5m`);
        assert.equal(s.stalls.filter((x: any) => x.stallKind === "bun").length, 1, "만두 좌판 1");
        assert.equal(s.stalls.filter((x: any) => x.stallKind === "curio").length, 1, "골동품 좌판 1");
        assert.ok(s.stalls.every((x: any) => x.name && x.name.length >= 2), "노점 이름표");
      }
      if (s.kit === "stele_shrine") {
        // 도시별 곁 석비 6기·주석비·수목 2종이 팔레트 설정대로
        const styleDef = (COURTYARD_STYLES as any)[s.style];
        assert.deepEqual(s.trees.map((t: any) => t.kind).sort(), [...styleDef.treeKinds].sort(), "도시별 수목 2종");
      }
    }
  });

  test(`생활키트 도시 걷기(${hubId}): 다섯 키트의 모든 상호작용 지점에 걸어서 닿는다`, () => {
    // 약초원: 약초밭·연단로 (남쪽에서 곧장)
    {
      const s = specOf(hubId, "herb_garden");
      const col = courtyardCollision(s);
      for (const kind of ["herb_bed", "furnace"]) {
        const st = s.stations.find((t: any) => t.kind === kind);
        const r = walk(col, st.x, s.cz + s.hd + 1.0, 0, -1, 80);
        assert.ok(reached(r, st), `${kind} 접근 ${r.x.toFixed(2)},${r.z.toFixed(2)}`);
        assert.ok(r.maxY < 0.12, `${kind} 걸어서 (점프 없음)`);
      }
    }
    // 다관: 정자 마루(y=0.26) 위 다탁·바둑판, 연못 물은 막힌다
    {
      const s = specOf(hubId, "tea_pavilion");
      const col = courtyardCollision(s);
      for (const kind of ["tea_table", "go_board"]) {
        const st = s.stations.find((t: any) => t.kind === kind);
        const r = walk(col, st.x, s.cz + s.hd + 1.0, 0, -1, 120);
        assert.ok(reached(r, st, 0.26), `${kind}: 마루 위(y=0.26)에서 반경 안 (끝 ${r.x.toFixed(2)},${r.y.toFixed(3)},${r.z.toFixed(2)})`);
        assert.ok(r.maxY <= 0.26 + 0.02, "점프 없이 마루 높이까지만");
      }
      const w = s.water[0];
      for (const [sx, sz, dx, dz] of [
        [s.cx - 1.6, s.cz + 2.6, -1, 0], [s.cx - 8.6, s.cz + 2.6, 1, 0],
        [s.cx - 5.2, s.cz - 1.4, 0, 1], [s.cx - 5.2, s.cz + 6.6, 0, -1],
      ] as Array<[number, number, number, number]>) {
        const r = walk(col, sx, sz, dx, dz, 80);
        const inside = r.x > w.x - w.w / 2 + 0.45 && r.x < w.x + w.w / 2 - 0.45 &&
          r.z > w.z - w.d / 2 + 0.45 && r.z < w.z + w.d / 2 - 0.45;
        assert.ok(!inside, `연못 물에 들어갔다 (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`);
      }
    }
    // 저잣거리: 가운데 통로를 끝까지 걷고 만두·골동품 좌판 앞에 선다
    {
      const s = specOf(hubId, "market_plaza");
      const col = courtyardCollision(s);
      const mid = walk(col, s.cx, s.cz + s.hd + 1.5, 0, -1, 220);
      assert.ok(mid.z < s.cz - s.hd + 0.8, `가운데 통로 끝까지 (z=${mid.z.toFixed(2)}, cz=${s.cz})`);
      assert.ok(Math.abs(mid.x - s.cx) < 0.35, "가운데 통로가 곧다");
      for (const st of s.stations) {
        const dir = st.x > s.cx ? -1 : 1;
        const r = walk(col, s.cx + dir * 0.6, st.z, -dir, 0, 80);
        assert.ok(reached(r, st), `${st.kind} 접근 ${r.x.toFixed(2)},${r.z.toFixed(2)}`);
        assert.ok(r.maxY < 0.12, "좌판에 올라가지 않는다");
      }
    }
    // 매화장·궁도 사대: 남쪽에서 시발점·사대에 걸어서 선다 (기둥 도약 코스는 batch2 테스트에서 검증)
    {
      const s = specOf(hubId, "plum_archery");
      const col = courtyardCollision(s);
      for (const st of s.stations) {
        const [dx, dz] = unit(st.x - s.cx, st.z - (s.cz + s.chd - 0.5));
        const r = walk(col, s.cx, s.cz + s.chd - 0.5, dx, dz, 130);
        assert.ok(reached(r, st, 0), `${st.kind} 접근 (${(r.x - s.cx).toFixed(2)},${(r.z - s.cz).toFixed(2)})`);
        assert.ok(r.maxY < 0.12, `${st.kind} 걸어서 (점프 없음)`);
      }
    }
    // 석비림·기원 사당: 향로 앞까지 걷고, 향로를 옆으로 돌아 주석비 앞에 선다
    {
      const s = specOf(hubId, "stele_shrine");
      const col = courtyardCollision(s);
      const pray = s.stations.find((t: any) => t.kind === "shrine_pray");
      const grand = s.stations.find((t: any) => t.kind === "stele_grand");
      const r1 = walk(col, s.cx, s.cz + s.chd - 0.5, 0, -1, 30);
      assert.ok(reached(r1, pray, 0), `향로 앞 도달 (${(r1.x - s.cx).toFixed(2)},${(r1.z - s.cz).toFixed(2)})`);
      let cur = { x: 0, z: 8.5 }, last: any = null;
      for (const [tx, tz] of [[1.2, 4.6], [1.2, 0.0], [0, -1.8]]) {
        const [dx, dz] = unit(tx - cur.x, tz - cur.z);
        last = walk(col, s.cx + cur.x, s.cz + cur.z, dx, dz, 80);
        cur = { x: last.x - s.cx, z: last.z - s.cz };
      }
      assert.ok(reached(last, grand, 0), `주석비 앞 도달 (${(last.x - s.cx).toFixed(2)},${(last.z - s.cz).toFixed(2)})`);
      assert.ok(last.maxY < 0.12, "석비림은 평평하다");
    }
  });
}

// ── 2. 생활 NPC: 역할·마당 안·벽 여유·부품 여유 ──
const WALL_T = 0.35, INN_T = 0.2, T_OUTER = 0.95, T_KEEP = 0.85;
function bldsOf(layout: any) {
  const out: any[] = [];
  for (const e of layout.elements || []) {
    if (!["hall", "inn_building", "den_building"].includes(e.kind)) continue;
    const rot = e.rotationY || 0;
    out.push({ x: e.x, z: e.z, w: e.w, d: e.d, c: Math.round(Math.cos(rot)), s: Math.round(Math.sin(rot)),
      t: e.kind === "hall" ? WALL_T : INN_T, open: e.kind === "hall" ? (e.open ?? !!e.sign) : true, baseY: e.baseY || 0 });
  }
  return out;
}
const outerDist = (b: any, x: number, z: number) => {
  const dx = x - b.x, dz = z - b.z;
  const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
  const ex = Math.max(Math.abs(lx) - b.w / 2, 0), ez = Math.max(Math.abs(lz) - b.d / 2, 0);
  return ex === 0 && ez === 0 ? -Math.min(b.w / 2 - Math.abs(lx), b.d / 2 - Math.abs(lz)) : Math.hypot(ex, ez);
};

test("생활키트 도시 NPC: 8도시 × 12명 — courtyardRole·자기 마당 안·부품 0.85m·벽 0.95m 여유·지점 곁", () => {
  for (const hubId of ALL_CITIES) {
    const lay = layoutOf(hubId);
    const mine = lay.npcs.filter((n: any) => n.courtyardRole);
    assert.equal(mine.length, 12, `${hubId} 생활 NPC 12명`);
    const specs = courtyardsOf(hubId).map((e: any) => courtyardSpec(e));
    const blds = bldsOf(lay);
    const seenIds = new Set<string>();
    for (const n of mine) {
      assert.ok(!seenIds.has(n.id), `${n.id} 중복 id`); seenIds.add(n.id);
      assert.ok(n.id.startsWith(`${PREFIX_OF[hubId]}_`), `${n.id}: 도시 접두사`);
      assert.ok(ROLES.has(n.courtyardRole), `${n.id}: 역할 ${n.courtyardRole}`);
      assert.ok(n.name && n.name.length >= 2 && n.line && n.line.length >= 8, `${n.id}: 이름·대사`);
      assert.ok(n.wanderRadius >= 0.4 && n.wanderRadius <= 1.0, `${n.id}: 배회 반경 ${n.wanderRadius}`);
      assert.ok(n.y === 0 || n.y === undefined, `${n.id}: 지면 높이`);
      assert.ok(n.x >= lay.bounds.minX && n.x <= lay.bounds.maxX && n.z >= lay.bounds.minZ && n.z <= lay.bounds.maxZ, `${n.id}: bounds`);
      const dmin = Math.min(...blds.filter((bl: any) => Math.abs(bl.baseY - (n.y || 0)) <= 2.5)
        .map((bl: any) => outerDist(bl, n.x, n.z)), 99);
      assert.ok(dmin >= T_OUTER - 1e-6, `${n.id}: 외벽 ${dmin.toFixed(2)}m < ${T_OUTER}`);
      const own = specs.find((s: any) => Math.abs(n.x - s.cx) <= s.hw && Math.abs(n.z - s.cz) <= s.hd);
      assert.ok(own, `${n.id}: 생활키트 마당 안`);
      assert.equal(own.kit, KIT_OF_ROLE[n.courtyardRole], `${n.id}: 역할 ${n.courtyardRole} ↔ ${KIT_OF_ROLE[n.courtyardRole]} 마당`);
      for (const c of own.colliders) {
        if (c.kind === "floor") continue;
        const dx = Math.max(c.x - c.w / 2 - n.x, 0, n.x - (c.x + c.w / 2));
        const dz = Math.max(c.z - c.d / 2 - n.z, 0, n.z - (c.z + c.d / 2));
        const d = Math.hypot(dx, dz);
        assert.ok(d >= 0.85, `${n.id}: ${c.kind}와 ${d.toFixed(2)}m`);
        assert.ok(d - (n.wanderRadius || 0) >= T_KEEP - 0.01, `${n.id}: ${c.kind} 여유 ${(d - n.wanderRadius).toFixed(2)}`);
      }
    }
    // 역할 구성
    const count = (role: string) => mine.filter((n: any) => n.courtyardRole === role).length;
    for (const role of ["herb_keeper", "tea_master", "go_master", "food_vendor", "curio_vendor", "archery_master", "archery_disciple", "stele_keeper", "pilgrim"])
      assert.equal(count(role), 1, `${hubId} ${role} 1명`);
    assert.ok(mine.filter((n: any) => ["gossip", "rumor"].includes(n.courtyardRole)).length >= 2, `${hubId} 소문꾼 2명 이상`);
    assert.ok(mine.filter((n: any) => COURTYARD_RUMOR_ROLES.has(n.courtyardRole)).length === 12, `${hubId} 전원 소문 메뉴`);
    // 좌판·사범·지기는 자기 지점 곁에 선다
    const market = specOf(hubId, "market_plaza");
    const food = market.stations.find((t: any) => t.kind === "market_food");
    const curio = market.stations.find((t: any) => t.kind === "market_curio");
    const fv = mine.find((n: any) => n.courtyardRole === "food_vendor");
    const cv = mine.find((n: any) => n.courtyardRole === "curio_vendor");
    assert.ok(Math.hypot(fv.x - food.x, fv.z - food.z) <= 2.4, `${hubId}: 만두 장수는 만두 좌판 지점 곁에`);
    assert.ok(Math.hypot(cv.x - curio.x, cv.z - curio.z) <= 2.4, `${hubId}: 골동품 노인은 골동품 지점 곁에`);
    const plum = specOf(hubId, "plum_archery");
    const shrine = specOf(hubId, "stele_shrine");
    const master = mine.find((n: any) => n.courtyardRole === "archery_master");
    const keeper = mine.find((n: any) => n.courtyardRole === "stele_keeper");
    const start = plum.stations.find((t: any) => t.kind === "plum_start");
    const grand = shrine.stations.find((t: any) => t.kind === "stele_grand");
    assert.ok(Math.hypot(master.x - start.x, master.z - start.z) <= 5, `${hubId}: 사범은 매화장 시발점 곁에`);
    assert.ok(Math.hypot(keeper.x - grand.x, keeper.z - grand.z) <= 5, `${hubId}: 지기는 주석비 곁에`);
  }
});

// ── 3. 도시별 글씨·석비·소문·요금 설정 ──
test("도시별 표지판·석비 글씨: 8도시 팔레트에 주석비 글씨·곁 석비 비문 6기·수목·등롱빛이 있다", () => {
  const expectWords: Record<string, string[]> = {
    luoyang: ["모란", "용문", "낙수"],
    kaifeng: ["변량", "철탑", "청명", "포청천"],
    suzhou: ["고소", "한산", "태호", "오월"],
    yangzhou: ["양주", "수서호", "이십사교", "대명"],
    nanjing: ["금릉", "진회", "자금", "보은"],
    wuhan: ["무한", "황학", "장강", "무창", "귀원"],
    chongqing: ["중경", "파촉", "조천", "가릉", "홍애"],
    jinan: ["제남", "표돌", "대명", "천불", "산동"],
  };
  for (const hubId of ALL_CITIES) {
    const styleDef: any = (COURTYARD_STYLES as any)[STYLE_OF[hubId]];
    assert.ok(styleDef, `${hubId} 스타일`);
    assert.equal(styleDef.key, STYLE_OF[hubId]);
    assert.ok(styleDef.grandSteleText && styleDef.grandSteleText.length >= 4, `${hubId} 주석비 글씨`);
    const shrineName = courtyardsOf(hubId).find((e: any) => e.kit === "stele_shrine").name;
    assert.equal(styleDef.grandSteleText, shrineName.replace(/\s+/g, ""), `${hubId} 주석비 글씨 = 기원사 이름`);
    assert.ok(Array.isArray(styleDef.steleInk) && styleDef.steleInk.length === 6, `${hubId} 곁 석비 비문 6기`);
    assert.equal(new Set(styleDef.steleInk).size, 6, `${hubId} 비문 6기 서로 다름`);
    assert.ok(styleDef.steleInk.every((t: string) => t.length >= 3), `${hubId} 비문 길이`);
    const joined = styleDef.steleInk.join(" ");
    for (const w of expectWords[hubId]) assert.ok(joined.includes(w), `${hubId} 비문에 ${w}`);
    assert.ok(styleDef.treeKinds.length === 2, `${hubId} 수목 2종`);
    assert.ok(styleDef.iconBg && styleDef.steleBg && Number.isFinite(styleDef.lampColor), `${hubId} 표지판·석비 바탕·등롱빛`);
    // 표지판 텍스처 키에 마당 이름이 들어간다 (drawCourtyardSign → courtyardSignTex)
    const name = courtyardsOf(hubId).map((e: any) => e.name).join("|");
    assert.ok(expectWords[hubId].some((w) => name.includes(w)) || hubId === "luoyang", `${hubId} 마당 이름`);
  }
  // 3D 키트가 스타일 설정을 읽는다 (하드코딩된 소림/강남 분기만 남지 않았는지)
  const src = readFileSync(new URL("../src/game/courtyard-kits.js", import.meta.url), "utf8");
  assert.ok(src.includes("style.steleInk") && src.includes("style.grandSteleText"), "석비 비문·주석비 글씨는 스타일 설정");
  assert.ok(src.includes("styleDef.iconBg") && src.includes("styleDef.steleBg"), "표지판 아이콘·석비 바탕 설정");
  assert.ok(src.includes("peonyTree") && src.includes('"peony"'), "낙양 모란나무");
  assert.ok(!/\bc\.h\b/.test(src), "충돌체 c 에는 h 가 없다 — c.top 을 써야 한다");
});

test("도시별 석비 참오 비문: 8도시가 각각 도시 땅이름을 담은 9편을 쓰고 도시별로 순환한다", () => {
  const expectWords: Record<string, string[]> = {
    luoyang: ["낙양", "모란", "용문", "낙수", "백마사"],
    kaifeng: ["개봉", "변량", "철탑", "청명", "포청천"],
    suzhou: ["소주", "고소", "한산", "태호", "오월"],
    yangzhou: ["양주", "수서호", "이십사교", "대명"],
    nanjing: ["남경", "금릉", "진회", "보은", "육조", "자금"],
    wuhan: ["무한", "황학", "장강", "귀원", "무창"],
    chongqing: ["중경", "파촉", "조천", "가릉", "홍애"],
    jinan: ["제남", "표돌", "대명", "천불", "산동"],
  };
  for (const hubId of ALL_CITIES) {
    const list = STELE_PASSAGES_BY_HUB[hubId];
    assert.ok(Array.isArray(list) && list.length === 9, `${hubId} 비문 9편`);
    assert.equal(stelePassagesFor(hubId), list);
    assert.equal(new Set(list.map((p: any) => p.text)).size, 9, `${hubId} 비문 9편 모두 다름`);
    assert.ok(new Set(list.map((p: any) => p.source)).size >= 7, `${hubId} 비문 출처 다양`);
    const all = list.map((p: any) => `${p.source} ${p.text}`).join(" ");
    for (const w of expectWords[hubId]) assert.ok(all.includes(w), `${hubId} 비문에 ${w}`);
    let st: any = emptyCourtyardState();
    for (let i = 0; i < 9; i++) {
      const out = steleComprehendOutcome(st, hubId, i * 1440 + 300);
      assert.equal(out.passageIndex, i);
      assert.equal(out.passage, list[i], `${hubId} ${i + 1}번째 비문`);
      assert.deepEqual(out, steleComprehendOutcome(st, hubId, i * 1440 + 300), "결정적");
      st = { ...st, stele: { ...st.stele, [hubId]: { day: i, count: 1, total: i + 1, clues: 0 } } };
    }
    const wrap = steleComprehendOutcome(st, hubId, 10 * 1440 + 100);
    assert.equal(wrap.passageIndex, 0, `${hubId} 10번째는 첫 비문으로 순환`);
    assert.equal(wrap.passage, list[0]);
  }
  // 소림·항주는 기존 9편 그대로
  assert.equal(stelePassagesFor("shaolin").length, 9);
  assert.equal(stelePassagesFor("hangzhou"), stelePassagesFor("shaolin"));
});

test("도시별 소문 3단계: 8도시 생활 NPC 12명 전원이 하북팽가·남궁세가·제갈세가·황보세가·하오문을 언급하며 진화한다", () => {
  for (const hubId of ALL_CITIES) {
    const lay = layoutOf(hubId);
    const rumorNpcs = lay.npcs.filter((n: any) => COURTYARD_RUMOR_ROLES.has(n.courtyardRole));
    assert.equal(rumorNpcs.length, 12, `${hubId} 소문 NPC 12명`);
    const seenWords = new Set<string>();
    for (const n of rumorNpcs) {
      const lines = [0, 1, 2].map((tier) => courtyardRumorLine(hubId, n.id, tier));
      for (const line of lines) {
        assert.ok(line.length >= 20, `${n.id} 소문 길이 ${line.length}`);
        assert.ok(!/undefined|null/.test(line), `${n.id} 자리표시자`);
        assert.ok(CLAN_WORDS.some((w) => line.includes(w)), `${n.id} 소문에 강호 명문 언급: ${line}`);
      }
      assert.notEqual(lines[0], lines[2], `${n.id} 3단계 진화`);
      assert.notEqual(lines[0], lines[1], `${n.id} 1↔2단계 진화`);
      for (const w of CLAN_WORDS) if (lines.some((l) => l.includes(w))) seenWords.add(w);
    }
    assert.deepEqual([...seenWords].sort(), [...CLAN_WORDS].sort(), `${hubId} 소문이 다섯 세력 전부 언급`);
  }
  // 도시마다 소문이 다르다 (같은 문자열 복사가 아님)
  for (const npcRole of ["herbgarden_keeper", "stele_keeper"]) {
    const lines = ALL_CITIES.map((h) => courtyardRumorLine(h, `${PREFIX_OF[h]}_${npcRole}`, 0));
    assert.equal(new Set(lines).size, ALL_CITIES.length, `${npcRole} 도시별 소문 구분`);
  }
});

test("도시별 생활요금: 8도시 팔레트의 차값(4냥)·기원값(평안 5냥/무운 5냥)이 정의돼 있다", () => {
  for (const hubId of ALL_CITIES) {
    const style = STYLE_OF[hubId];
    assert.deepEqual(TEA_REST_COST[style], { gold: 4, gameMin: 15 }, `${hubId} 차값`);
    assert.deepEqual(PRAY_COST[style], { peace: 5, fortune: 5 }, `${hubId} 기원값`);
    assert.deepEqual((TEA_REST_COST as any)[style], TEA_REST_COST.jiangnan);
    assert.deepEqual((PRAY_COST as any)[style], PRAY_COST.jiangnan);
  }
});

// ── 4. hub-layouts.json ↔ src/game/data.js 내장 사본 동기화 ──
test("hub-layouts.json ↔ src/game/data.js 내장 사본이 동기화돼 있다", () => {
  const src = readFileSync(new URL("../src/game/data.js", import.meta.url), "utf8");
  const m = src.match(/HUB_LAYOUTS_EMBEDDED = (.*);\n\/\/ HUB_LAYOUTS_EMBEDDED_END/);
  assert.ok(m, "data.js 내장 레이아웃 블록");
  const embedded = JSON.parse(m![1]);
  assert.deepEqual(embedded, data, "내장 사본 = data/hub-layouts.json (node tools/embed-hub-layouts.mjs)");
  for (const hubId of ALL_CITIES) {
    const emb = embedded.layouts.find((l: any) => l.id === hubId);
    assert.equal(emb.elements.filter((e: any) => e.kind === "courtyard").length, 5, `${hubId} 내장 사본 키트 5개`);
    assert.equal(emb.npcs.filter((n: any) => n.courtyardRole).length, 12, `${hubId} 내장 사본 NPC 12명`);
  }
});
