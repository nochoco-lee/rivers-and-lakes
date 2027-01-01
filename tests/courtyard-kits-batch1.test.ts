// 거점 생활키트 1차(소림·항주: 약초원·다관·저잣거리) 회귀 테스트 — 2026-12-29 승인 [#1482]
// "좋아, 1~5번 키트를 소림·항주에 두 차례로 나눠 다 넣어 줘! 먼저 1·2·3번부터 만들고
//  배포·스크린샷 검증한 뒤 4·5번까지 이어서 진행해 줘!"
//
// 검증 범위:
//  1) 소림·항주에 herb_garden·tea_pavilion·market_plaza 세 키트가 빈 터에 겹침 없이 놓이고,
//     기존 건물·벽·길·소품·NPC·동선·역참·출구와 부딪히지 않는다 + 돌길 연결 포장
//  2) 정자 마루(0.26m)·연못 테두리(0.28m)는 점프 없이 오르고, 연못 물은 걸어서 못 들어가며,
//     모든 상호작용 지점(약초밭·연단로·다탁·바둑판·만두·골동품)에 걸어서 닿는다
//  3) 생활 규칙: 하루 상한·비용·범위·결정성, NaN/음수 없음, 세이브 왕복(구버전 세이브 포함)
//  4) 새 NPC 전원 벽 여유·부품 비겹침·역할, 소문 문구(하북팽가·남궁세가·제갈세가·황보세가·하오문)
//  5) 약초(herb) 아이템 정의와 상점 취급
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
  CURIO_CAP, CURIO_COST, CURIO_MEDICINES, CURIO_OUTCOMES, GO_MATCH_CAP, GO_MATCH_COST, GO_MATCH_REWARD,
  HERB_BREW_CAP, HERB_BREW_RECIPES, HERB_GATHER_CAP, HERB_GATHER_COST, TEA_REST_CAP, TEA_REST_COST,
  TEA_REST_GAIN, MARKET_BUN, courtyardHash01, courtyardRumorLine, courtyardRumorTier, curioDrawOutcome,
  curioDrawPlan, dayCount, emptyCourtyardState, goMatchOutcome, goMatchPlan, herbBrewPlan, herbGatherPlan,
  marketFoodPlan, recordCourtyardUse, sanitizeCourtyardState, teaRestPlan,
} from "../src/game/courtyard-rules.js";
import { validateGameSave, SAVE_SCHEMA_VERSION } from "../src/core/save.ts";
import { validateItems } from "../src/core/economy.ts";
import { cityDressPlan } from "../src/game/city-dress.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const itemsFile = JSON.parse(readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const courtyardsOf = (id: string) => layoutOf(id).elements.filter((e: any) => e.kind === "courtyard");
const specOf = (id: string, kit: string) => courtyardSpec(courtyardsOf(id).find((e: any) => e.kit === kit));

// 이번 배치에서 새로 넣은 NPC (courtyardRole 보유)
const NEW_NPC_IDS = [
  "shaolin_herbgarden_monk", "shaolin_teapav_master", "shaolin_teapav_gomaster",
  "shaolin_market_bun", "shaolin_market_incense", "shaolin_market_sandals", "shaolin_market_talisman",
  "shaolin_market_pilgrim", "shaolin_market_pilgrim2",
  "hz_herbgarden_keeper", "hz_teapav_master", "hz_teapav_gomaster",
  "hz_market_bun", "hz_market_cloth", "hz_market_curio", "hz_market_herbal", "hz_market_fruit",
  "hz_market_tea", "hz_market_caller", "hz_market_kid", "hz_market_walker",
];
const ROLES = new Set(["herb_keeper", "tea_master", "go_master", "food_vendor", "curio_vendor", "gossip", "rumor"]);
const RUMOR_ROLES = new Set(["tea_master", "go_master", "gossip", "rumor", "herb_keeper", "food_vendor", "curio_vendor"]);
const CLAN_WORDS = ["하북팽가", "남궁세가", "제갈세가", "황보세가", "하오문"];

// 소품 충돌 반경 (gen-shaolin.py / doorway_clear.py 와 같은 근사)
const PROP_R: Record<string, number> = {
  tree: 0.4, pine: 0.35, bamboo: 0.35, rock: 0.6, lantern: 0.0, crate: 0.475, jar: 0.4, cart: 0.9,
  well: 0.8, herb: 0.0, boat: 1.0, banner: 0.175, pagoda: 0.75, dummy: 0.35, incense: 0.55,
};
const SOLID_KINDS = new Set(["hall", "inn_building", "den_building", "gate", "wall", "fence",
  "arena", "canal", "terrace", "ramp", "stall"]);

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
/** 걷는 길 위 어느 시점에라도 지점 반경 안에 들었는지 (벽에 부딪히면 옆으로 미끌려도 OK) */
function reached(r: { path: Array<{ x: number; y: number; z: number }> }, st: any, floorY: number | null = null) {
  return r.path.some((p) => Math.hypot(p.x - st.x, p.z - st.z) <= st.radius &&
    (floorY === null || Math.abs(p.y - floorY) <= 0.02));
}

for (const hubId of ["shaolin", "hangzhou"]) {
  test(`거점 생활키트 배치(${hubId}): 세 키트가 빈 터에 겹침 없이 놓이고 기존 요소·길·소품·NPC와 부딪히지 않는다`, () => {
    const lay = layoutOf(hubId);
    const els = courtyardsOf(hubId);
    assert.deepEqual(els.map((e: any) => e.kit).sort(), [...COURTYARD_KINDS].sort(), "세 키트 전부");
    const styleName = hubId === "shaolin" ? "shaolin" : "jiangnan";
    for (const el of els) {
      assert.equal(el.style, styleName, `${el.kit} 팔레트`);
      assert.ok(el.name && el.name.length >= 3, `${el.kit} 이름표`);
      assert.ok(COURTYARD_STYLES[el.style], "스타일 정의");
    }
    // 다른 거점에도 같은 kit 이 섞여 들어오지 않는다 (소림·항주 + 2026-12-29 배치 4 낙양·개봉·소주까지)
    const BATCH4_HUBS = new Set(["luoyang", "kaifeng", "suzhou", "yangzhou", "nanjing", "wuhan", "chongqing", "jinan"]);
    for (const l of data.layouts) {
      if (l.id === "shaolin" || l.id === "hangzhou" || BATCH4_HUBS.has(l.id)) continue;
      assert.equal(l.elements.filter((e: any) => e.kind === "courtyard").length, 0, `${l.id}에는 아직 없음`);
    }

    const specs = els.map((e: any) => courtyardSpec(e));
    const pads = specs.map((s: any) => ({ x0: s.cx - s.chw, x1: s.cx + s.chw, z0: s.cz - s.chd, z1: s.cz + s.chd }));
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++)
      assert.ok(!overlaps(pads[i], pads[j]), `키트 포장 ${specs[i].kit}·${specs[j].kit} 겹침`);
    // 도시 장식(city-dress)이 생활키트 마당·돌길에 소품을 얹지 않는다 (항주 등 도시)
    const dress = cityDressPlan(lay, hubId);
    if (dress) {
      const dressItems = [dress.trees, dress.bamboo, dress.lanterns, dress.pennants,
        dress.planters, dress.shrubs, dress.barrels, dress.blossoms].flat();
      for (const o of dressItems) for (const s of specs) {
        assert.ok(!(o.x > s.cx - s.chw - 0.8 && o.x < s.cx + s.chw + 0.8 &&
          o.z > s.cz - s.chd - 0.8 && o.z < s.cz + s.chd + 0.8), `도시 장식 ${o.kind}가 ${s.kit} 마당 안에`);
        for (const pa of s.paths)
          assert.ok(!(o.x > pa.x - pa.w / 2 - 0.5 && o.x < pa.x + pa.w / 2 + 0.5 &&
            o.z > pa.z - pa.d / 2 - 0.5 && o.z < pa.z + pa.d / 2 + 0.5), `도시 장식 ${o.kind}가 ${s.kit} 돌길 위에`);
      }
    }

    const other = lay.elements.filter((e: any) => e.kind !== "courtyard" && SOLID_KINDS.has(e.kind));
    const ownNpcs = new Set(lay.npcs.filter((n: any) => n.courtyardRole).map((n: any) => n.id));

    for (const s of specs) {
      const p0 = specs.indexOf(s);
      const pad = pads[p0];
      const b = lay.bounds;
      assert.ok(pad.x0 >= b.minX && pad.x1 <= b.maxX && pad.z0 >= b.minZ && pad.z1 <= b.maxZ, `${s.kit} bounds 안`);
      // 기존 구조물·길과 겹치지 않는다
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
      // 돌길 연결 포장: bounds 안, 구조물·길·소품과 겹치지 않음
      for (const pa of s.paths) {
        const pr = rectOfBox(pa);
        assert.ok(pr.x0 >= b.minX && pr.x1 <= b.maxX && pr.z0 >= b.minZ && pr.z1 <= b.maxZ, `${s.kit} 길 bounds 안`);
        for (const e of other) {
          const o = overlaps(pr, rectOfElement(e));
          if (!o) continue;
          // 길 끝은 구조물 경계에 맞닿을 수는 있지만 0.05m 넘게 파고들면 안 된다
          const r = rectOfElement(e);
          const ox = Math.min(pr.x1, r.x1) - Math.max(pr.x0, r.x0), oz = Math.min(pr.z1, r.z1) - Math.max(pr.z0, r.z0);
          assert.ok(ox <= 0.05 || oz <= 0.05, `${s.kit} 길이 ${e.kind}(${e.sign || ""})와 ${ox.toFixed(2)}x${oz.toFixed(2)} 겹침`);
        }
        for (const rd of lay.roads) {
          const r = { x0: rd.x - rd.w / 2, x1: rd.x + rd.w / 2, z0: rd.z - rd.d / 2, z1: rd.z + rd.d / 2 };
          const ox = Math.min(pr.x1, r.x1) - Math.max(pr.x0, r.x0), oz = Math.min(pr.z1, r.z1) - Math.max(pr.z0, r.z0);
          assert.ok(!(ox > 0.05 && oz > 0.05), `${s.kit} 길이 도로와 겹침`);
        }
        for (const p of lay.props) {
          const rad = PROP_R[p.kind] ?? 0.4;
          assert.ok(!(p.x > pr.x0 - rad && p.x < pr.x1 + rad && p.z > pr.z0 - rad && p.z < pr.z1 + rad),
            `${s.kit} 길 위 소품 ${p.kind}(${p.x},${p.z})`);
        }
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

      // 부품: 포장 안, 값 정상, 겹침 없음(마루 위 소품은 허용), 단차 < STEP_UP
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
      // 상호작용 지점: 키트별 구성, 유한값, 반경, 마당 안
      const kinds = s.stations.map((t: any) => t.kind).sort();
      if (s.kit === "herb_garden") assert.deepEqual(kinds, ["furnace", "herb_bed"]);
      if (s.kit === "tea_pavilion") assert.deepEqual(kinds, ["go_board", "tea_table"]);
      if (s.kit === "market_plaza") assert.deepEqual(kinds, ["market_curio", "market_food"]);
      for (const t of s.stations) {
        for (const f of ["x", "z", "y", "radius"]) assert.ok(Number.isFinite((t as any)[f]), `${t.kind} ${f}`);
        assert.ok(t.radius >= 2.0 && t.radius <= 3.0, `${t.kind} 반경`);
        assert.ok(t.title && t.title.length >= 2, `${t.kind} 이름`);
        assert.ok(Math.abs(t.x - s.cx) <= s.hw && Math.abs(t.z - s.cz) <= s.hd, `${t.kind} 마당 안`);
        // 지점 높이는 서 있는 면(지면 0 또는 마루 0.26)과 맞는다
        assert.ok(t.y - s.by >= -0.01 && t.y - s.by <= 0.4, `${t.kind} 높이`);
      }
      if (s.kit === "market_plaza") {
        const east = s.stalls.filter((x: any) => x.side === "east");
        const west = s.stalls.filter((x: any) => x.side === "west");
        assert.ok(east.length >= 2 && west.length >= 2, "양쪽 노점 줄");
        assert.equal(east.length + west.length, (MARKET_STALLS as any)[s.style].length);
        const gap = Math.min(...east.map((x: any) => x.x - x.w / 2)) - Math.max(...west.map((x: any) => x.x + x.w / 2));
        assert.ok(gap >= 5.0, `가운데 통로 ${gap.toFixed(2)}m ≥ 5m`);
        assert.equal(s.stalls.filter((x: any) => x.stallKind === "bun").length, 1, "만두 좌판 1");
        assert.equal(s.stalls.filter((x: any) => x.stallKind === "curio").length, 1, "골동품 좌판 1");
      }
      if (s.kit === "tea_pavilion") {
        assert.ok(s.water.length === 1, "연못 하나");
        const w = s.water[0];
        assert.ok(w.w >= 4 && w.d >= 3, "연못 크기");
        assert.ok(w.surfaceY > 0.05 && w.surfaceY < 0.25, "수면 높이");
        assert.ok(s.lilies.length >= 6, "연잎·연꽃");
        // 수면은 물 충돌체 안에 있고, 테두리는 걷기 단차
        assert.ok(s.colliders.some((c: any) => c.kind === "water" && c.water === true && c.step !== true), "물 충돌체");
        assert.equal(s.colliders.filter((c: any) => c.kind === "rim").length, 4, "연못 테두리 네 변");
      }
      if (s.kit === "herb_garden") {
        if (s.isGrandFarm) {
          // 2026-12-30 소림 본초원 대형 확장(32×24m · 동·서 12밭 · 중앙 석정)
          assert.equal(s.colliders.filter((c: any) => c.kind === "bed").length, 12, "화단 열두 밭");
          assert.equal(s.bedHerbs.length, 60, "약초 군락 12×5");
          assert.ok(s.colliders.some((c: any) => c.kind === "furnace"), "연단로");
          assert.ok(s.colliders.some((c: any) => c.kind === "well"), "중앙 석정");
          assert.ok(s.colliders.filter((c: any) => c.kind === "rack").length === 4, "건조대 넷");
        } else {
          assert.equal(s.colliders.filter((c: any) => c.kind === "bed").length, 4, "화단 네 밭");
          assert.equal(s.bedHerbs.length, 20, "약초 군락");
          assert.ok(s.colliders.some((c: any) => c.kind === "furnace"), "연단로");
          assert.ok(s.colliders.filter((c: any) => c.kind === "rack").length === 2, "건조대 둘");
        }
      }
    }
  });

  test(`거점 생활키트 걷기(${hubId}): 정자 마루는 점프 없이 오르고, 연못 물은 못 들어가며, 모든 지점에 걸어서 닿는다`, () => {
    // ── 허브 가든: 약초밭·연단로로 걸어가면 반경 안에 선다 ──
    {
      const s = specOf(hubId, "herb_garden");
      const col = courtyardCollision(s);
      const bed = s.stations.find((t: any) => t.kind === "herb_bed");
      const beds = s.colliders.filter((c: any) => c.kind === "bed");
      const r1 = walk(col, bed.x, s.cz + s.hd + 1.0, 0, -1, 70);
      assert.ok(reached(r1, bed), `약초밭 접근 ${r1.x.toFixed(2)},${r1.z.toFixed(2)}`);
      assert.ok(r1.maxY < 0.12, "화단에 올라서지 않는다 (점프 없음)");
      for (const p of r1.path) for (const b of beds)
        assert.ok(!(p.x > b.x - b.w / 2 + 0.3 && p.x < b.x + b.w / 2 - 0.3 &&
          p.z > b.z - b.d / 2 + 0.3 && p.z < b.z + b.d / 2 - 0.3), "화단 위를 지나간다");
      const fur = s.stations.find((t: any) => t.kind === "furnace");
      const r2 = walk(col, fur.x, s.cz + s.hd + 1.0, 0, -1, 70);
      assert.ok(reached(r2, fur), `연단로 접근 ${r2.x.toFixed(2)},${r2.z.toFixed(2)}`);
      assert.ok(r2.maxY < 0.12, "연단로에 올라서지 않는다");
    }
    // ── 다관: 정자 마루(y=0.26)에 걸어 올라가 다탁·바둑판 앞에 선다. 연못은 막힌다 ──
    {
      const s = specOf(hubId, "tea_pavilion");
      const col = courtyardCollision(s);
      for (const kind of ["tea_table", "go_board"]) {
        const st = s.stations.find((t: any) => t.kind === kind);
        const r = walk(col, st.x, s.cz + s.hd + 1.0, 0, -1, 110);
        assert.ok(reached(r, st, 0.26), `${kind}: 마루 위(y=0.26)에서 반경 안에 서야 한다 (끝 ${r.x.toFixed(2)},${r.y.toFixed(3)},${r.z.toFixed(2)})`);
        assert.ok(r.maxY <= 0.26 + 0.02, "점프 없이 마루 높이까지만");
        assert.ok(r.path.some((p: any) => Math.abs(p.y - 0.26) < 0.012), "마루 위를 걸었다");
      }
      // 연못: 네 방향에서 걸어 들어가려 해도 물 안으로 못 들어간다
      const w = s.water[0];
      const starts: Array<[number, number, number, number]> = [
        [s.cx - 1.6, s.cz + 2.6, -1, 0], [s.cx - 8.6, s.cz + 2.6, 1, 0],
        [s.cx - 5.2, s.cz - 1.4, 0, 1], [s.cx - 5.2, s.cz + 6.6, 0, -1],
      ];
      for (const [sx, sz, dx, dz] of starts) {
        const r = walk(col, sx, sz, dx, dz, 80);
        const inside = r.x > w.x - w.w / 2 + 0.45 && r.x < w.x + w.w / 2 - 0.45 &&
          r.z > w.z - w.d / 2 + 0.45 && r.z < w.z + w.d / 2 - 0.45;
        assert.ok(!inside, `연못 물에 들어갔다 (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`);
        assert.ok(r.maxY < 0.30, "물 위로 넘어가지 않는다");
      }
    }
    // ── 저잣거리: 가운데 통로 5m 이상이 뚫려 있고, 만두·골동품 좌판 앞에 선다 ──
    {
      const s = specOf(hubId, "market_plaza");
      const col = courtyardCollision(s);
      const mid = walk(col, s.cx, s.cz + s.hd + 1.5, 0, -1, 220);
      assert.ok(mid.z < s.cz - s.hd + 0.8, `가운데 통로 끝까지 걸어간다 (z=${mid.z.toFixed(2)}, cz=${s.cz})`);
      assert.ok(Math.abs(mid.x - s.cx) < 0.35, "가운데 통로가 곧다");
      assert.ok(mid.maxY < 0.12, "통로는 평평하다");
      for (const st of s.stations) {
        const dir = st.x > s.cx ? -1 : 1; // 좌판 앞에서 통로 쪽으로 향한다
        // 좌판 중심 z와 같은 높이에서 옆(통로)에서 걸어 들어온다
        const r = walk(col, s.cx + dir * 0.6, st.z, -dir, 0, 70);
        assert.ok(reached(r, st), `${st.kind} 접근 ${r.x.toFixed(2)},${r.z.toFixed(2)}`);
        assert.ok(r.maxY < 0.12, "좌판에 올라가지 않는다");
      }
    }
  });
}

// ── 규칙: 약초 채집 ──
test("약초 채집: 하루 4회·내공 6·10분·약초 +1, 날이 바뀌면 초기화, 거점별 독립", () => {
  let st: any = emptyCourtyardState();
  const day0 = 3 * 1440 + 600;
  const p = herbGatherPlan(st, "shaolin", day0, 100);
  assert.equal(p.ok, true);
  assert.equal(p.count, 0); assert.equal(p.left, HERB_GATHER_CAP); assert.equal(p.cap, 4);
  assert.deepEqual(p.cost, { energy: HERB_GATHER_COST.energy, gameMin: HERB_GATHER_COST.gameMin });
  assert.equal(p.yield, 1);
  assert.equal(herbGatherPlan(st, "shaolin", day0, 5).ok, false, "내공 부족");
  assert.match(herbGatherPlan(st, "shaolin", day0, 5).reason, /내공/);
  for (let i = 0; i < 4; i++) {
    assert.equal(herbGatherPlan(st, "shaolin", day0, 100).ok, true, `${i + 1}회차`);
    st = recordCourtyardUse(st, "herb", "shaolin", day0);
  }
  const full = herbGatherPlan(st, "shaolin", day0, 100);
  assert.equal(full.ok, false, "하루 상한");
  assert.match(full.reason, /4\/4/);
  assert.equal(st.herb.shaolin.count, 4);
  assert.equal(dayCount(st, "herb", "shaolin", day0).left, 0);
  assert.equal(herbGatherPlan(st, "hangzhou", day0, 100).ok, true, "다른 거점은 따로");
  assert.equal(herbGatherPlan(st, "shaolin", day0 + 1440, 100).ok, true, "다음 날 초기화");
  assert.equal(dayCount(st, "herb", "shaolin", day0 + 1440).count, 0);
  // 원본 불변
  const before = JSON.stringify(st);
  recordCourtyardUse(st, "herb", "hangzhou", day0);
  assert.equal(JSON.stringify(st), before, "기록 함수는 원본을 바꾸지 않는다");
});

// ── 규칙: 탕약·환약 조제 ──
test("조제: 약초 2개로 금창약(무료·15분)·회기단(+8냥·20분), 하루 2회, 부족 사유", () => {
  let st: any = emptyCourtyardState();
  const t = 5 * 1440 + 100;
  assert.equal(herbBrewPlan(st, "shaolin", t, 1, 100, "wound_powder").ok, false, "약초 1개 부족");
  assert.match(herbBrewPlan(st, "shaolin", t, 1, 100, "wound_powder").reason, /약초/);
  assert.equal(herbBrewPlan(st, "shaolin", t, 2, 0, "wound_powder").ok, true, "금창약 무료");
  assert.equal(herbBrewPlan(st, "shaolin", t, 2, 0, "qi_pill").ok, false, "회기단 8냥 부족");
  assert.equal(herbBrewPlan(st, "shaolin", t, 2, 8, "qi_pill").ok, true);
  assert.equal(herbBrewPlan(st, "shaolin", t, 2, 100, "nope").ok, false, "없는 레시피");
  const [w, q] = HERB_BREW_RECIPES;
  assert.equal(w.id, "wound_powder"); assert.equal(w.herbCost, 2); assert.equal(w.gold, 0); assert.equal(w.gameMin, 15);
  assert.equal(q.id, "qi_pill"); assert.equal(q.gold, 8); assert.equal(q.gameMin, 20);
  st = recordCourtyardUse(st, "brew", "shaolin", t);
  st = recordCourtyardUse(st, "brew", "shaolin", t);
  const capped = herbBrewPlan(st, "shaolin", t, 10, 100, "wound_powder");
  assert.equal(capped.ok, false); assert.match(capped.reason, /2\/2/);
  assert.equal(herbBrewPlan(st, "shaolin", t + 1440, 2, 0, "wound_powder").ok, true, "다음 날");
});

// ── 규칙: 차 마시며 휴식 ──
test("차 휴식: 소림 무료·강남 4냥, 15분, 체력 +25·내공 +30, 상한·범위, 하루 3회", () => {
  let st: any = emptyCourtyardState();
  const t = 1440 + 300;
  assert.deepEqual(TEA_REST_COST.shaolin, { gold: 0, gameMin: 15 });
  assert.deepEqual(TEA_REST_COST.jiangnan, { gold: 4, gameMin: 15 });
  assert.deepEqual(TEA_REST_GAIN, { hp: 25, energy: 30 });
  const free = teaRestPlan(st, "shaolin", "shaolin", t, 0, 50, 40, 100, 100);
  assert.equal(free.ok, true, "소림은 무료");
  assert.equal(free.hpAfter, 75); assert.equal(free.energyAfter, 70);
  assert.equal(free.hpGain, 25); assert.equal(free.energyGain, 30);
  assert.equal(teaRestPlan(st, "hangzhou", "jiangnan", t, 3, 50, 40, 100, 100).ok, false, "강남 4냥 부족");
  assert.equal(teaRestPlan(st, "hangzhou", "jiangnan", t, 4, 50, 40, 100, 100).ok, true);
  const partial = teaRestPlan(st, "shaolin", "shaolin", t, 0, 95, 90, 100, 100);
  assert.equal(partial.hpAfter, 100); assert.equal(partial.hpGain, 5); assert.equal(partial.energyAfter, 100); assert.equal(partial.energyGain, 10);
  const full = teaRestPlan(st, "shaolin", "shaolin", t, 100, 100, 100, 100, 100);
  assert.equal(full.ok, false, "이미 가득하면 안 마신다"); assert.match(full.reason, /가득/);
  for (let i = 0; i < 3; i++) st = recordCourtyardUse(st, "tea", "shaolin", t);
  assert.equal(teaRestPlan(st, "shaolin", "shaolin", t, 0, 50, 40, 100, 100).ok, false, "하루 3회");
  assert.equal(teaRestPlan(st, "shaolin", "shaolin", t + 1440, 0, 50, 40, 100, 100).ok, true);
  // 결과가 NaN/음수로 새지 않는다
  const weird = teaRestPlan(st, "shaolin", "shaolin", t, NaN, -50, NaN, 0, 0);
  for (const v of [weird.hpAfter, weird.energyAfter, weird.hpGain, weird.energyGain]) assert.ok(Number.isFinite(v) && v >= 0);
});

// ── 규칙: 바둑 한 수 ──
test("바둑: 15분·하루 2판, 결정적 결과(승리 은화 5~12냥·통찰 3 / 패배 통찰 1), 총 대국 수 누적", () => {
  let st: any = emptyCourtyardState();
  const t = 2 * 1440 + 10;
  assert.equal(GO_MATCH_COST.gameMin, 15);
  assert.equal(goMatchPlan(st, "shaolin", t).ok, true);
  const o1 = goMatchOutcome(st, "shaolin", t);
  const o1b = goMatchOutcome(st, "shaolin", t);
  assert.deepEqual(o1, o1b, "같은 상태·날이면 같은 결과 (결정적)");
  assert.ok(o1.gold === 0 || (o1.gold >= 5 && o1.gold <= 12), "승리 은화 5~12냥");
  assert.equal(o1.win ? o1.xp : o1.xp, o1.win ? GO_MATCH_REWARD.winXp : GO_MATCH_REWARD.lossXp);
  assert.ok(o1.round === 1 && o1.total === 1);
  assert.ok(o1.lineIndex >= 0 && o1.lineIndex < 4);
  st = recordCourtyardUse(st, "go", "shaolin", t);
  const o2 = goMatchOutcome(st, "shaolin", t);
  assert.equal(o2.round, 2); assert.equal(o2.total, 2);
  st = recordCourtyardUse(st, "go", "shaolin", t);
  const cap = goMatchPlan(st, "shaolin", t);
  assert.equal(cap.ok, false); assert.match(cap.reason, /2\/2/);
  assert.equal(goMatchPlan(st, "shaolin", t + 1440).ok, true);
  assert.equal(courtyardRumorTier(st, "shaolin"), 1, "2판 → 소문 1단계");
  assert.equal(goMatchPlan(emptyCourtyardState(), "hangzhou", t).ok, true, "다른 거점 독립");
  // 여러 날 표본: 승률 ~60%, 은화 범위, NaN 없음
  let wins = 0, n = 0;
  for (let d = 0; d < 40; d++) {
    for (let r = 0; r < GO_MATCH_CAP; r++) {
      const out = goMatchOutcome(emptyCourtyardState(), d % 2 ? "hangzhou" : "shaolin", d * 1440 + 50);
      n++;
      if (out.win) { wins++; assert.ok(out.gold >= 5 && out.gold <= 12); assert.equal(out.xp, 3); }
      else { assert.equal(out.gold, 0); assert.equal(out.xp, 1); }
    }
  }
  assert.ok(wins >= n * 0.35 && wins <= n * 0.85, `승률 ${wins}/${n}`);
});

// ── 규칙: 골동품·잔편 뽑기 ──
test("골동품 뽑기: 18냥·하루 1회, 결정적 결과가 공정하게 분포(은화 12~22·약초 2·약 1·통찰 4)", () => {
  let st: any = emptyCourtyardState();
  const t = 4 * 1440 + 200;
  assert.equal(curioDrawPlan(st, "hangzhou", t, CURIO_COST - 1).ok, false, "은화 부족");
  assert.equal(curioDrawPlan(st, "hangzhou", t, CURIO_COST).ok, true);
  st = recordCourtyardUse(st, "curio", "hangzhou", t);
  const again = curioDrawPlan(st, "hangzhou", t, 100);
  assert.equal(again.ok, false); assert.match(again.reason, /이미/);
  assert.equal(curioDrawPlan(st, "hangzhou", t + 1440, 18).ok, true, "다음 날");
  const kinds = new Set<string>();
  let silverN = 0, herbN = 0, medN = 0, insN = 0;
  for (let d = 0; d < 80; d++) {
    const a = curioDrawOutcome("hangzhou", d * 1440 + 10);
    assert.deepEqual(a, curioDrawOutcome("hangzhou", d * 1440 + 10), "결정적");
    kinds.add(a.kind);
    if (a.kind === "silver") { silverN++; assert.ok(a.gold >= 12 && a.gold <= 22); }
    else if (a.kind === "herb") { herbN++; assert.equal(a.item, "herb"); assert.equal(a.count, 2); }
    else if (a.kind === "medicine") { medN++; assert.ok(CURIO_MEDICINES.includes(a.item)); assert.equal(a.count, 1); }
    else { insN++; assert.equal(a.kind, "insight"); assert.equal(a.xp, 4); assert.ok(a.clueIndex >= 0 && a.clueIndex < 4); }
  }
  assert.deepEqual([...kinds].sort(), [...CURIO_OUTCOMES].sort(), "네 결과 모두 나온다");
  for (const v of [silverN, herbN, medN, insN]) assert.ok(v >= 5, `분포 치우침 ${[silverN, herbN, medN, insN]}`);
  // 같은 날이라도 거점이 다르면 다른 뽑기
  let differs = false;
  for (let d = 0; d < 10; d++) if (curioDrawOutcome("shaolin", d * 1440).kind !== curioDrawOutcome("hangzhou", d * 1440).kind) differs = true;
  assert.ok(differs, "거점별로 다른 결과");
});

// ── 규칙: 만두 ──
test("만두: 6냥·체력 +20·포만감 3시간·하루 4접시, 든든한 한 끼 15냥", () => {
  let st: any = emptyCourtyardState();
  const t = 1440 + 60;
  assert.equal(MARKET_BUN.cost, 6); assert.equal(MARKET_BUN.hp, 20); assert.equal(MARKET_BUN.satietyMin, 180); assert.equal(MARKET_BUN.cap, 4);
  assert.equal(marketFoodPlan(st, "hangzhou", t, 5, "bun").ok, false, "5냥 부족");
  const ok = marketFoodPlan(st, "hangzhou", t, 6, "bun");
  assert.equal(ok.ok, true); assert.equal(ok.cost, 6); assert.equal(ok.hpGain, 20); assert.equal(ok.satietyMin, 180);
  for (let i = 0; i < 4; i++) st = recordCourtyardUse(st, "food", "hangzhou", t);
  assert.equal(marketFoodPlan(st, "hangzhou", t, 100, "bun").ok, false, "하루 4접시");
  assert.equal(marketFoodPlan(st, "hangzhou", t + 1440, 6, "bun").ok, true);
  assert.equal(marketFoodPlan(st, "hangzhou", t, 14, "meal").ok, false, "든든한 한 끼 15냥");
  assert.equal(marketFoodPlan(st, "hangzhou", t, 15, "meal").ok, true);
});

// ── 상태 정리·세이브 왕복 ──
test("sanitizeCourtyardState: 깨진 값·음수·NaN·상한 초과·모르는 키를 버리고, 구버전 세이브는 빈 상태", () => {
  for (const bad of [undefined, null, 123, "x", [], true]) {
    assert.deepEqual(sanitizeCourtyardState(bad), emptyCourtyardState(), "빈 상태");
  }
  const dirty = sanitizeCourtyardState({
    herb: { shaolin: { day: 5.9, count: 99 }, hangzhou: { day: -3, count: NaN }, bogus: null },
    brew: { shaolin: { day: 1, count: 1.7 } },
    tea: { shaolin: { day: 0, count: -5 } },
    go: { shaolin: { day: 2, count: 9, total: -3 }, hangzhou: { day: 2, count: 1, total: 12.8 } },
    curio: { hangzhou: { day: 1, count: 3 } },
    food: { hangzhou: { day: 1, count: 7 } },
    junk: 123,
  });
  assert.deepEqual(dirty.herb.shaolin, { day: 5, count: HERB_GATHER_CAP });
  assert.deepEqual(dirty.herb.hangzhou, { day: 0, count: 0 });
  assert.equal(dirty.herb.bogus, undefined);
  assert.deepEqual(dirty.brew.shaolin, { day: 1, count: 1 });
  assert.deepEqual(dirty.tea.shaolin, { day: 0, count: 0 });
  assert.deepEqual(dirty.go.shaolin, { day: 2, count: GO_MATCH_CAP, total: 0 });
  assert.deepEqual(dirty.go.hangzhou, { day: 2, count: 1, total: 12 });
  assert.equal(dirty.curio.hangzhou.count, CURIO_CAP);
  assert.equal(dirty.food.hangzhou.count, 4);
  assert.equal((dirty as any).junk, undefined);
  for (const key of Object.keys(dirty) as (keyof typeof dirty)[])
    for (const rec of Object.values(dirty[key]) as any[])
      for (const v of Object.values(rec)) assert.ok(Number.isFinite(v) && (v as number) >= 0);
  // 상한을 넘긴 기록으로도 더는 못 한다
  assert.equal(herbGatherPlan(dirty, "shaolin", 5 * 1440 + 10, 100).ok, false);
  assert.equal(goMatchPlan(dirty, "shaolin", 2 * 1440 + 10).ok, false);

  // 세이브 왕복: JSON 직렬화 → 정리 → 같은 상태
  let st: any = emptyCourtyardState();
  st = recordCourtyardUse(st, "herb", "shaolin", 2000);
  st = recordCourtyardUse(st, "brew", "shaolin", 2000);
  st = recordCourtyardUse(st, "tea", "hangzhou", 2200);
  st = recordCourtyardUse(st, "go", "hangzhou", 2200);
  st = recordCourtyardUse(st, "curio", "hangzhou", 2200);
  st = recordCourtyardUse(st, "food", "hangzhou", 2200);
  const round = sanitizeCourtyardState(JSON.parse(JSON.stringify(st)));
  assert.deepEqual(round, sanitizeCourtyardState(st));
  assert.equal(round.go.hangzhou.total, 1);
  assert.equal(round.herb.shaolin.count, 1);

  // 세이브 검증기: courtyard 가 있는 세이브·없는(구버전) 세이브 모두 통과
  const good: any = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 2000, faction: "nangin",
    locationId: "hangzhou", gameMin: 2000, timeScale: 6, debt: 20,
    player: { pos: { x: 1, y: 0, z: 2 }, yaw: 0, hp: 80, maxHp: 100, energy: 90,
      gold: 123, standing: 42, credit: 33, heat: 0, disguised: false,
      accusationCount: 1, injuryT: 0, satietyUntil: 0, drunkUntil: 0 },
    wilderness: null, horse: { rented: true, mounted: false },
    ledger: [], traces: [], accusation: null, revenge: null,
    quests: {}, cityQuests: {}, questCooldowns: {}, questSeed: 1,
    visited: ["hangzhou"], npcPersist: {}, innPersist: null,
    roadEvents: [], roadEventSeq: 0, eventSeq: 0, sectGrudges: {}, factionGrudges: {},
  };
  assert.equal(validateGameSave(good).ok, true, "구버전 세이브 (courtyard 없음)");
  assert.equal(validateGameSave({ ...good, courtyard: round }).ok, true, "courtyard 포함 세이브");
  assert.equal(validateGameSave({ ...good, courtyard: null }).ok, true, "null 도 통과 (다음 로드에서 빈 상태)");
  assert.deepEqual(sanitizeCourtyardState(undefined), emptyCourtyardState());
});

// ── 해시·소문 ──
test("소문: 거점 소문꾼이 3단계로 진화하고 하북팽가·남궁세가·제갈세가·황보세가·하오문을 언급한다", () => {
  for (let i = 0; i < 200; i++) {
    const h = courtyardHash01(`seed-${i}`);
    assert.ok(h >= 0 && h < 1 && Number.isFinite(h));
  }
  assert.equal(courtyardHash01("same"), courtyardHash01("same"));
  assert.notEqual(courtyardHash01("a"), courtyardHash01("b"));

  let st: any = emptyCourtyardState();
  assert.equal(courtyardRumorTier(st, "shaolin"), 0);
  for (let i = 0; i < 2; i++) st = recordCourtyardUse(st, "go", "shaolin", 100);
  assert.equal(courtyardRumorTier(st, "shaolin"), 1);
  for (let i = 0; i < 4; i++) st = recordCourtyardUse(st, "go", "shaolin", 100);
  assert.equal(courtyardRumorTier(st, "shaolin"), 2);
  assert.equal(courtyardRumorTier(st, "hangzhou"), 0, "다른 거점은 따로");

  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const rumorNpcs = lay.npcs.filter((n: any) => RUMOR_ROLES.has(n.courtyardRole));
    assert.ok(rumorNpcs.length >= 5, `${hubId} 소문 NPC ${rumorNpcs.length}명`);
    const seenWords = new Set<string>();
    for (const n of rumorNpcs) {
      const lines = [0, 1, 2].map((tier) => courtyardRumorLine(hubId, n.id, tier));
      for (const line of lines) {
        assert.ok(line.length >= 20, `${n.id} 소문 길이`);
        assert.ok(!/undefined|null/.test(line), `${n.id} 자리표시자`);
        assert.ok(CLAN_WORDS.some((w) => line.includes(w)), `${n.id} 소문에 강호 명문 언급: ${line}`);
      }
      assert.notEqual(lines[0], lines[2], `${n.id} 3단계 진화`);
      for (const w of CLAN_WORDS) if (lines.some((l) => l.includes(w))) seenWords.add(w);
    }
    assert.deepEqual([...seenWords].sort(), [...CLAN_WORDS].sort(), `${hubId} 소문이 다섯 세력 전부 언급`);
  }
});

// ── 신규 NPC: 벽 여유·부품 비겹침·역할 ──
const WALL_T = 0.35, INN_T = 0.2, T_SPAWN = 1.15, T_KEEP = 0.85, T_OUTER = 0.95, EPS = 1e-6;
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

test("신규 NPC: 벽 여유(야외 ≥0.95m)·부품과 0.85m 이상·역할이 맞다", () => {
  let found = 0;
  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const specs = courtyardsOf(hubId).map((e: any) => courtyardSpec(e));
    const blds = bldsOf(lay);
    for (const n of lay.npcs) {
      if (!NEW_NPC_IDS.includes(n.id)) continue;
      found++;
      assert.ok(ROLES.has(n.courtyardRole), `${n.id}: 역할 ${n.courtyardRole}`);
      assert.ok(n.name && n.line && n.line.length >= 8, `${n.id}: 이름·대사`);
      assert.ok(n.wanderRadius >= 0.4 && n.wanderRadius <= 1.0, `${n.id}: 배회 반경 ${n.wanderRadius}`);
      const b = lay.bounds;
      assert.ok(n.x >= b.minX && n.x <= b.maxX && n.z >= b.minZ && n.z <= b.maxZ, `${n.id}: bounds`);
      const y = n.y || 0;
      const dmin = Math.min(...blds.filter((bl: any) => Math.abs(bl.baseY - y) <= 2.5)
        .map((bl: any) => outerDist(bl, n.x, n.z)), 99);
      assert.ok(dmin >= T_OUTER - EPS, `${n.id}: 외벽 ${dmin.toFixed(2)}m < ${T_OUTER}`);
      // 자기 키트 마당 안에 있다
      const own = specs.find((s: any) => Math.abs(n.x - s.cx) <= s.hw && Math.abs(n.z - s.cz) <= s.hd);
      assert.ok(own, `${n.id}: 생활키트 마당 안`);
      for (const c of own.colliders) {
        if (c.kind === "floor") continue;
        const dx = Math.max(c.x - c.w / 2 - n.x, 0, n.x - (c.x + c.w / 2));
        const dz = Math.max(c.z - c.d / 2 - n.z, 0, n.z - (c.z + c.d / 2));
        const d = Math.hypot(dx, dz);
        assert.ok(d >= 0.85, `${n.id}: ${c.kind}와 ${d.toFixed(2)}m`);
        assert.ok(d - (n.wanderRadius || 0) >= T_KEEP - 0.01, `${n.id}: ${c.kind} 여유 ${(d - n.wanderRadius).toFixed(2)}`);
      }
    }
  }
  assert.equal(found, NEW_NPC_IDS.length, "신규 NPC 전원 확인");
  // 역할 구성
  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const mine = lay.npcs.filter((n: any) => NEW_NPC_IDS.includes(n.id));
    for (const role of ["herb_keeper", "tea_master", "go_master", "food_vendor", "curio_vendor"])
      assert.equal(mine.filter((n: any) => n.courtyardRole === role).length, 1, `${hubId} ${role} 1명`);
    assert.ok(mine.filter((n: any) => RUMOR_ROLES.has(n.courtyardRole)).length >= 5, `${hubId} 소문꾼 5명 이상`);
    // 좌판 지점 반경 안에 그 좌판 주인이 서 있다 (food_vendor / curio_vendor)
    const market = courtyardSpec(courtyardsOf(hubId).find((e: any) => e.kit === "market_plaza"));
    const food = market.stations.find((t: any) => t.kind === "market_food");
    const curio = market.stations.find((t: any) => t.kind === "market_curio");
    const fv = mine.find((n: any) => n.courtyardRole === "food_vendor");
    const cv = mine.find((n: any) => n.courtyardRole === "curio_vendor");
    assert.ok(Math.hypot(fv.x - food.x, fv.z - food.z) <= 2.4, "만두 장수는 만두 좌판 지점 곁에");
    assert.ok(Math.hypot(cv.x - curio.x, cv.z - curio.z) <= 2.4, "골동품 노인은 골동품 지점 곁에");
  }
});

test("저잣거리 NPC 수: 항주 9명(호객꾼·꼬마·구경꾼 포함), 소림 6명의 온화한 장터", () => {
  const hz = layoutOf("hangzhou").npcs.filter((n: any) => n.courtyardRole && n.id.startsWith("hz_market_"));
  const sh = layoutOf("shaolin").npcs.filter((n: any) => n.courtyardRole && n.id.startsWith("shaolin_market_"));
  assert.ok(hz.length >= 6 && hz.length <= 10, `항주 저잣거리 NPC ${hz.length}명`);
  assert.ok(sh.length >= 4 && sh.length <= 6, `소림 장터 NPC ${sh.length}명`);
  assert.ok(hz.some((n: any) => n.name.includes("호객")) && hz.some((n: any) => n.name.includes("꼬마")), "호객꾼·꼬마");
});

// ── 약초 아이템 ──
test("약초(herb) 아이템: 정의가 유효하고 약방·잡화점이 취급한다", () => {
  assert.deepEqual(validateItems(itemsFile), [], "items.json 검증 통과");
  const herb = itemsFile.items.find((it: any) => it.id === "herb");
  assert.ok(herb, "약초 아이템 존재");
  assert.equal(herb.name, "약초");
  assert.equal(herb.category, "misc");
  assert.equal(herb.price, 12);
  assert.ok(herb.shops.includes("pharmacy") && herb.shops.includes("general"), "약방·잡화점 취급");
  assert.ok(herb.icon && herb.desc.length >= 10, "아이콘·설명");
  // 조제 결과물(금창약·회기단)도 실제 아이템으로 존재한다
  for (const r of HERB_BREW_RECIPES) {
    const it = itemsFile.items.find((x: any) => x.id === r.id);
    assert.ok(it && it.category === "medicine", `${r.id} 약 아이템`);
  }
  for (const id of CURIO_MEDICINES) assert.ok(itemsFile.items.some((x: any) => x.id === id), `뽑기 약 ${id}`);
});
