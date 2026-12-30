// 거점 생활키트 2차(소림·항주: 매화장·궁도 사대 + 석비림·기원 사당) 회귀 테스트 — 2026-12-29 승인 [#1482]
// "좋아, 1~5번 키트를 소림·항주에 두 차례로 나눠 다 넣어 줘! 먼저 1·2·3번부터 만들고
//  배포·스크린샷 검증한 뒤 4·5번까지 이어서 진행해 줘!"
//
// 검증 범위:
//  1) 소림·항주에 5개 키트(herb_garden·tea_pavilion·market_plaza·plum_archery·stele_shrine)가
//     빈 터에 겹침 없이 놓이고, 기존 건물·길·소품·NPC·동선·역참·출구와 부딪히지 않는다 + 돌길 연결
//     + 도시 장식(city-dress)이 새 마당·돌길을 비운다
//  2) 매화장 기둥은 걸어서는 못 올라가고(blocked) 도약하면 8기둥을 차례로 건넌다 · 궁도 과녁 3기 · 받침벽
//     석비림은 향로를 피해 주석비 앞까지 걸어가고, 모든 상호작용 지점(시발점·사대·주석비·향로)에 걸어서 닿는다
//  3) 생활 규칙(2차): 매화장 완주 · 궁도 사격 · 석비 참오 · 향 피우고 기원(+당일 기원 버프)
//     하루 상한·비용·범위·결정성·비문 진화·단서 마일스톤·버프 효과 · NaN/음수 없음 · 세이브 왕복(구버전 포함)
//  4) 새 NPC 10명: 벽 여유·부품 비겹침·역할·소문 3단계(하북팽가·남궁세가·제갈세가·황보세가·하오문)
//  5) 5개 키트 모두 서예 글씨+아이콘 표지판(sign)을 갖는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, spawnSurfaceHeightFrom,
} from "../src/game/collision-core.js";
import {
  COURTYARD_KINDS, COURTYARD_STYLES, PLUM_POLES, PLUM_POLE_R, ARCHERY_TARGETS, STELE_SIDES,
  courtyardSpec, courtyardCollision,
} from "../src/game/courtyard-kits-spec.js";
import { PLUM_CLIMB_POLES, PLUM_CLIMB_HEIGHT } from "../src/game/plum-climb.js";
import {
  ARCHERY_ARROWS, ARCHERY_GOLD, ARCHERY_RING, ARCHERY_SHOT_CAP, ARCHERY_SHOT_COST,
  BLESSINGS, COURTYARD_RUMOR_ROLES, FORTUNE_INSIGHT_BONUS, PLUM_RUN_CAP, PLUM_RUN_COST, PLUM_RUN_TIME,
  PLUM_RUN_XP, PRAY_CAP, PRAY_COST, STELE_CLUES, STELE_COMPREHEND_CAP, STELE_COMPREHEND_COST,
  STELE_COMPREHEND_XP, STELE_PASSAGES,
  activeBlessing, archeryShotOutcome, archeryShotPlan, blessingEffect, courtyardRumorLine,
  emptyCourtyardState, plumRunOutcome, plumRunPlan, prayPlan, recordArcheryShot, recordCourtyardUse,
  recordPlumRun, recordPray, recordSteleComprehend, sanitizeCourtyardState, steleComprehendOutcome,
  steleComprehendPlan, teaRestPlan,
} from "../src/game/courtyard-rules.js";
import { validateGameSave, SAVE_SCHEMA_VERSION } from "../src/core/save.ts";
import { cityDressPlan } from "../src/game/city-dress.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const courtyardsOf = (id: string) => layoutOf(id).elements.filter((e: any) => e.kind === "courtyard");
const specOf = (id: string, kit: string) => courtyardSpec(courtyardsOf(id).find((e: any) => e.kit === kit));

const NEW_NPC_IDS = [
  "shaolin_plum_master", "shaolin_plum_disciple", "shaolin_plum_archer",
  "shaolin_stele_keeper", "shaolin_stele_pilgrim",
  "hz_plum_master", "hz_plum_disciple", "hz_plum_idler",
  "hz_stele_keeper", "hz_stele_pilgrim",
];
const ROLES = new Set(["plum_master", "archery_master", "archery_disciple", "stele_keeper", "pilgrim", "gossip"]);
const CLAN_WORDS = ["하북팽가", "남궁세가", "제갈세가", "황보세가", "하오문"];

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
function reached(r: { path: Array<{ x: number; y: number; z: number }> }, st: any, floorY: number | null = null) {
  return r.path.some((p) => Math.hypot(p.x - st.x, p.z - st.z) <= st.radius &&
    (floorY === null || Math.abs(p.y - floorY) <= 0.02));
}
const unit = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] as [number, number]; };

// ── 매화장 기둥 도약 시뮬레이션: 지면/기둥에서 도약(vy=9.5)해 다음 기둥에 내려앉는다 ──
function leapTo(col: any, from: { x: number; y: number; z: number }, target: { x: number; z: number }, maxTicks = 240) {
  const { platforms, colliders, ramps } = col;
  const pos = { x: from.x, y: from.y, z: from.z, vy: 9.5 };
  const surfaceAt = (x: number, z: number) => surfaceHeightAtFrom(platforms, colliders, ramps, x, z);
  const terrainAt = (x: number, z: number, fy: number) => terrainAtFrom(platforms, colliders, ramps, [], x, z, fy);
  const DT = 1 / 30, SPEED = 5.5, GRAVITY = 18;
  for (let t = 0; t < maxTicks; t++) {
    const dx = target.x - pos.x, dz = target.z - pos.z, dist = Math.hypot(dx, dz);
    const sp = dist > 0.02 ? Math.min(SPEED * DT, dist) : 0;
    const mx = dist > 0.02 ? dx / dist * sp : 0, mz = dist > 0.02 ? dz / dist * sp : 0;
    const adj = adjustMoveForSlopeWith(surfaceAt, terrainAt, pos, mx, mz, pos.vy > 0);
    const fx = pos.x, fz = pos.z;
    pos.x += adj.dx; pos.z += adj.dz;
    resolveCollidersSweptFrom(colliders, ramps, pos, 0.42, pos.y, fx, fz);
    const prevY = pos.y;
    pos.vy -= GRAVITY * DT; pos.y += pos.vy * DT;
    const g2 = groundHeightFrom(platforms, ramps, pos.x, pos.z, prevY);
    if (pos.vy <= 0 && prevY >= g2 - 0.55 && pos.y <= g2)
      return { landed: true, x: pos.x, y: g2, z: pos.z, ticks: t };
    if (pos.y < 0) return { landed: false, x: pos.x, y: 0, z: pos.z, ticks: t };
  }
  return { landed: false, x: pos.x, y: pos.y, z: pos.z, ticks: maxTicks };
}

for (const hubId of ["shaolin", "hangzhou"]) {
  test(`생활키트 2차 배치(${hubId}): 다섯 키트가 빈 터에 겹침 없이 놓이고 기존 요소·길·소품·NPC와 부딪히지 않는다`, () => {
    const lay = layoutOf(hubId);
    const els = courtyardsOf(hubId);
    assert.deepEqual(els.map((e: any) => e.kit).sort(), [...COURTYARD_KINDS].sort(), "다섯 키트 전부");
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
    // 2차 키트별 구성 확인 (신규 2종)
    for (const kit of ["plum_archery", "stele_shrine"]) {
      const s = specOf(hubId, kit);
      assert.ok(s, `${kit} spec`);
      // 모든 5개 키트에 서예 글씨+아이콘 표지판
      for (const k of COURTYARD_KINDS) {
        const sp = specOf(hubId, k);
        assert.ok(sp.colliders.some((c: any) => c.kind === "sign"), `${k} 표지판`);
      }
      if (kit === "plum_archery") {
        const poles = s.colliders.filter((c: any) => c.kind === "plum_pole");
        assert.equal(poles.length, 8, "매화장 기둥 8개");
        if (hubId === "shaolin") {
          // 소림: 실제 경공 등반 코스(plum-climb.js) — 지면 나무 기둥 8개(범인) + 구름 하늘 기둥 16개(경지 색·잠금) = 24기둥 나선 (2026-12-30 Stage 2)
          assert.equal(s.climb, true, "소림 매화장은 등반 코스 옵트인");
          assert.deepEqual(poles.map((c: any) => +c.poleH.toFixed(2)), PLUM_CLIMB_POLES.slice(0, 8).map((p) => p.h), "지면 나무 기둥 높이 순서 (Stage 1 그대로)");
          assert.equal(poles[0].poleH, 0.50, "첫 기둥 0.50m");
          assert.equal(Math.max(...poles.map((c: any) => c.poleH)), 4.45, "지면 기둥 최고 8번 4.45m");
          assert.ok(poles.every((c: any) => !c.step), "기둥은 step 없는 충돌체 (걸어서 못 올라감)");
          for (let i = 0; i < poles.length; i++) {
            const r = PLUM_CLIMB_POLES[i].r;
            assert.ok(Math.abs(poles[i].w - r * 2) < 1e-6 && Math.abs(poles[i].d - r * 2) < 1e-6, `${i + 1}번 발판 반경 ${r}m`);
            const prevH = i ? poles[i - 1].poleH : 0;
            assert.ok(poles[i].poleH - prevH > STEP_UP, `${i + 1}번 높이 단차 ${(poles[i].poleH - prevH).toFixed(2)} > STEP_UP`);
          }
          assert.equal(s.plumPoles.length, 24, "24기둥 하늘 나선");
          assert.equal(s.plumPoles[23].h, PLUM_CLIMB_HEIGHT, "24번 천상 정상 = PLUM_CLIMB_HEIGHT");
          assert.ok(PLUM_CLIMB_HEIGHT >= 54 && PLUM_CLIMB_HEIGHT <= 62, `정상 높이 ${PLUM_CLIMB_HEIGHT}m (54~62m)`);
          assert.equal(poles.filter((c: any) => c.sky).length, 0, "하늘 기둥은 지면 충돌체가 없다");
          assert.ok(s.summitBell && Number.isFinite(s.summitBell.x) && Number.isFinite(s.summitBell.y), "천상 승종 좌표");
          const topDeck = s.polePlatforms.find((p: any) => p.summit && p.kind === "sky_pole");
          assert.ok(topDeck && topDeck.top === PLUM_CLIMB_HEIGHT && !("minMajor" in topDeck), "24번 하늘 발판 (61.58m · 잠금 없음)");
          assert.ok(Math.abs(s.summitBell.x - topDeck.x) <= topDeck.w / 2 && Math.abs(s.summitBell.z - topDeck.z) <= topDeck.d / 2,
            "승종 바로 아래 발판을 밟고 설 수 있다 (착지 방해 없음)");
          assert.ok(s.tierBell && Number.isFinite(s.tierBell.y), "8번 범인 승종 좌표");
        } else {
          // 다른 거점은 기존 낮은 발판 그대로 (소림 파일럿 범위 밖 — 변경 없음)
          assert.equal(s.climb, false, "다른 거점은 기존 키트 유지");
          assert.deepEqual(poles.map((c: any) => +c.poleH.toFixed(2)), PLUM_POLES.map((p) => p.h), "기둥 높이 순서");
          assert.equal(poles[0].poleH, 0.30, "첫 기둥 0.30m");
          assert.equal(Math.max(...poles.map((c: any) => c.poleH)), 0.65, "가장 높은 기둥 0.65m");
          assert.ok(poles.every((c: any) => !c.step), "기둥은 step 없는 충돌체 (걸어서 못 올라감)");
          assert.ok(poles.every((c: any) => Math.abs(c.w - PLUM_POLE_R * 2) < 1e-6 && Math.abs(c.d - PLUM_POLE_R * 2) < 1e-6), "기둥 굵기 반경 0.6m");
          for (let i = 1; i < poles.length; i++) {
            const gap = Math.hypot(poles[i].x - poles[i - 1].x, poles[i].z - poles[i - 1].z);
            assert.ok(gap >= 1.5 && gap <= 2.0, `기둥 간격 ${gap.toFixed(2)}m (1.5~2.0)`);
            assert.ok(Math.abs(poles[i].poleH - poles[i - 1].poleH) <= 0.16, "높이 단차 완만");
          }
        }
        // 도약 발판(polePlatforms)이 기둥마다 같은 높이로 있다 (소림은 하늘 기둥 16개 포함 24개)
        assert.equal(s.polePlatforms.length, hubId === "shaolin" ? 24 : 8, "기둥 발판");
        for (const pl of s.polePlatforms) {
          assert.equal(pl.step, true, "발판 step");
          if (pl.kind === "sky_pole") {
            assert.equal(pl.sky, true, "하늘 발판은 sky 플래그(스폰 높이 제외용)");
            assert.ok(!("minMajor" in pl), "하늘 발판에 경지 잠금(minMajor) 없음 — 순수 물리");
            assert.ok(pl.top >= 7.70 && pl.top <= PLUM_CLIMB_HEIGHT, "하늘 발판 높이 7.70~61.58m");
            continue;
          }
          const pole = poles.find((c: any) => c.x === pl.x && c.z === pl.z);
          assert.ok(pole && Math.abs(pole.top - pl.top) < 1e-6, "발판 높이 = 기둥 높이");
        }
        assert.equal(s.colliders.filter((c: any) => c.kind === "target").length, 3, "과녁 3기");
        assert.equal(s.colliders.filter((c: any) => c.kind === "backstop").length, 1, "짚 받침벽");
        assert.equal(s.colliders.filter((c: any) => c.kind === "shoot_rail").length, 1, "사선 난간");
        assert.equal(s.colliders.filter((c: any) => c.kind === "quiver").length, 1, "화살통");
        assert.equal(s.colliders.filter((c: any) => c.kind === "bow_table").length, 1, "활·화살 탁자");
        assert.equal(s.colliders.filter((c: any) => c.kind === "plum_marker").length, 2, "시발·도착 표석");
        assert.equal(s.colliders.filter((c: any) => c.kind === "banner_pole").length, 2, "기원 깃발 2");
        assert.equal(s.colliders.filter((c: any) => c.kind === "lantern").length, 4, "석등 4");
        assert.deepEqual(s.stations.map((t: any) => t.kind).sort(), ["archery_line", "plum_start"]);
        // 받침벽이 과녁 뒤(z 더 북쪽)에 있어 화살이 뒤로 날아가지 않는다
        const backZ = s.colliders.find((c: any) => c.kind === "backstop").z;
        for (const t of s.colliders.filter((c: any) => c.kind === "target"))
          assert.ok(backZ < t.z, "받침벽은 과녁보다 북쪽");
      } else {
        assert.equal(s.colliders.filter((c: any) => c.kind === "grand_stele").length, 1, "주석비");
        const steles = s.colliders.filter((c: any) => c.kind === "stele");
        assert.equal(steles.length, 6, "곁 석비 6기");
        assert.equal(steles.length, STELE_SIDES.length);
        assert.ok(new Set(steles.map((c: any) => +c.top.toFixed(2))).size >= 4, "석비 높이 제각각");
        assert.equal(s.colliders.filter((c: any) => c.kind === "incense_burner").length, 1, "놋 향로");
        assert.equal(s.colliders.filter((c: any) => c.kind === "wish_rack").length, 2, "기원 패말 걸이 2");
        assert.equal(s.colliders.filter((c: any) => c.kind === "pillar").length, 4, "기원 정자 기둥 4");
        assert.equal(s.colliders.filter((c: any) => c.kind === "lantern").length, 4, "석등 4");
        assert.deepEqual(s.stations.map((t: any) => t.kind).sort(), ["shrine_pray", "stele_grand"]);
        const treeKinds = s.colliders.filter((c: any) => ["pine", "bamboo", "plum", "willow"].includes(c.kind)).map((c: any) => c.kind);
        assert.deepEqual(treeKinds.sort(), hubId === "shaolin" ? ["bamboo", "pine"] : ["plum", "willow"], "수목 2");
      }
    }

    const specs = els.map((e: any) => courtyardSpec(e));
    const pads = specs.map((s: any) => ({ x0: s.cx - s.chw, x1: s.cx + s.chw, z0: s.cz - s.chd, z1: s.cz + s.chd }));
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++)
      assert.ok(!overlaps(pads[i], pads[j]), `키트 포장 ${specs[i].kit}·${specs[j].kit} 겹침`);
    // 도시 장식(city-dress)이 새 마당·돌길에도 소품을 얹지 않는다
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
      for (const pa of s.paths) {
        const pr = rectOfBox(pa);
        assert.ok(pr.x0 >= b.minX && pr.x1 <= b.maxX && pr.z0 >= b.minZ && pr.z1 <= b.maxZ, `${s.kit} 길 bounds 안`);
        for (const e of other) {
          if (!overlaps(pr, rectOfElement(e))) continue;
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
        // 2차 키트 돌길은 실제 도로에 닿아 있다 (끝이 도로 가장자리와 0.3m 안)
        if (s.kit === "plum_archery" || s.kit === "stele_shrine") {
          const touch = lay.roads.some((rd: any) => {
            const r = { x0: rd.x - rd.w / 2, x1: rd.x + rd.w / 2, z0: rd.z - rd.d / 2, z1: rd.z + rd.d / 2 };
            const dx = Math.max(r.x0 - pr.x1, 0, pr.x0 - r.x1);
            const dz = Math.max(r.z0 - pr.z1, 0, pr.z0 - r.z1);
            return Math.hypot(dx, dz) <= 0.3;
          });
          assert.ok(touch, `${s.kit} 돌길이 도로에 닿음`);
        }
      }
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
      for (const t of s.stations) {
        for (const f of ["x", "z", "y", "radius"]) assert.ok(Number.isFinite((t as any)[f]), `${t.kind} ${f}`);
        assert.ok(t.radius >= 2.0 && t.radius <= 3.0, `${t.kind} 반경`);
        assert.ok(t.title && t.title.length >= 2, `${t.kind} 이름`);
        assert.ok(Math.abs(t.x - s.cx) <= s.hw && Math.abs(t.z - s.cz) <= s.hd, `${t.kind} 마당 안`);
        assert.ok(t.y - s.by >= -0.01 && t.y - s.by <= 0.4, `${t.kind} 높이`);
      }
    }
  });

  test(`생활키트 2차 걷기·도약(${hubId}): 매화장 기둥은 도약으로만 건너고, 궁도·석비림 지점에 걸어서 닿는다`, () => {
    // ── 매화장: 걸어서는 못 올라가고, 도약하면 8기둥을 차례로 밟고 건넌다 ──
    {
      const s = specOf(hubId, "plum_archery");
      const col = courtyardCollision(s);
      const first = s.plumPoles[0];
      const startX = s.cx + (hubId === "shaolin" ? -5.8 : -6.5);
      const startZ = s.cz + (hubId === "shaolin" ? 4.7 : 4.6);
      const [dx1, dz1] = unit(first.x - startX, first.z - startZ);
      const blocked = walk(col, startX, startZ, dx1, dz1, 100);
      assert.ok(blocked.maxY < 0.12, "걸어서는 기둥에 못 올라간다");
      const firstR = hubId === "shaolin" ? first.r : PLUM_POLE_R;
      assert.ok(Math.hypot(blocked.x - first.x, blocked.z - first.z) > firstR + 0.2, "기둥 충돌체에 막힌다");
      let cur = { x: startX, y: 0, z: startZ };
      const leapCount = hubId === "shaolin" ? 8 : s.plumPoles.length; // 소림 하늘 기둥 16개는 plum-climb.test.ts 에서 경지별로 검증
      for (let i = 0; i < leapCount; i++) {
        const p = s.plumPoles[i];
        const r = leapTo(col, cur, p);
        assert.ok(r.landed, `${i + 1}번째 기둥(${p.h.toFixed(2)}m)에 내려앉음`);
        assert.ok(Math.abs(r.y - p.h) < 0.02, `${i + 1}번째 기둥 높이 ${r.y.toFixed(2)} ≈ ${p.h.toFixed(2)}`);
        assert.ok(Math.hypot(r.x - p.x, r.z - p.z) < 0.2, `${i + 1}번째 기둥 위에 섬`);
        cur = { x: r.x, y: r.y, z: r.z };
      }
      // 시발점·궁도 사대 지점: 남쪽에서 걸어서 반경 안에 선다
      for (const st of s.stations) {
        const [dx, dz] = unit(st.x - s.cx, st.z - (s.cz + s.chd - 0.5));
        const r = walk(col, s.cx, s.cz + s.chd - 0.5, dx, dz, 110);
        assert.ok(reached(r, st, 0), `${st.kind} 접근 (${(r.x - s.cx).toFixed(2)},${(r.z - s.cz).toFixed(2)})`);
        assert.ok(r.maxY < 0.12, `${st.kind} 걸어서 (점프 없음)`);
        assert.ok(r.path.some((p: any) => Math.hypot(p.x - st.x, p.z - st.z) <= st.radius), `${st.kind} 반경 안`);
      }
      // 사선 난간은 지점과 과녁 사이에 서서 과녁을 향한다 (난간이 남->북 통행을 막는다)
      const rail = s.colliders.find((c: any) => c.kind === "shoot_rail");
      const lineSt = s.stations.find((t: any) => t.kind === "archery_line");
      assert.ok(rail.z < lineSt.z && rail.z > s.targets[0].z, "사선 난간은 사대와 과녁 사이");
      const back = s.colliders.find((c: any) => c.kind === "backstop");
      assert.ok(back.z < s.targets[0].z, "받침벽은 과녁 뒤");
    }
    // ── 석비림: 남쪽에서 향로 앞까지 걷고, 향로를 옆으로 돌아 주석비 앞에 선다 ──
    {
      const s = specOf(hubId, "stele_shrine");
      const col = courtyardCollision(s);
      const pray = s.stations.find((t: any) => t.kind === "shrine_pray");
      const grand = s.stations.find((t: any) => t.kind === "stele_grand");
      const r1 = walk(col, s.cx, s.cz + s.chd - 0.5, 0, -1, 30);
      assert.ok(reached(r1, pray, 0), `향로 앞 도달 (${(r1.x - s.cx).toFixed(2)},${(r1.z - s.cz).toFixed(2)})`);
      assert.ok(r1.maxY < 0.12, "석비림은 평평하다");
      // 향로 바로 정면(x=0)은 향로 충돌체에 막힌다 (바로 통과 불가 — 옆으로 돌아야 한다)
      assert.ok(r1.z - s.cz > 2.6, `향로가 가운데를 막는다 (z=${(r1.z - s.cz).toFixed(2)})`);
      // 옆으로 돌아 주석비 앞에 선다: (0, 8.5) -> (1.2, 4.6) -> (1.2, 0.2) -> (0, -1.8)
      let cur = { x: 0, z: 8.5 }, last: any = null;
      for (const [tx, tz] of [[1.2, 4.6], [1.2, 0.0], [0, -1.8]]) {
        const [dx, dz] = unit(s.cx + tx - (s.cx + cur.x), s.cz + tz - (s.cz + cur.z));
        last = walk(col, s.cx + cur.x, s.cz + cur.z, dx, dz, 80);
        cur = { x: last.x - s.cx, z: last.z - s.cz };
      }
      assert.ok(reached(last, grand, 0), `주석비 앞 도달 (${(last.x - s.cx).toFixed(2)},${(last.z - s.cz).toFixed(2)})`);
      assert.ok(last.maxY < 0.12, "정자 아래도 평평한 지면");
      // 정자 기둥 4와 향로가 지붕 아래에 있다
      const pv = s.pavilion;
      for (const c of s.colliders.filter((c: any) => c.kind === "pillar"))
        assert.ok(Math.abs(c.x - pv.x) < pv.w / 2 && Math.abs(c.z - pv.z) < pv.d / 2, "기둥은 정자 안");
      assert.ok(Math.abs(s.burner.x - pv.x) < 0.01 && Math.abs(s.burner.z - pv.z) < 0.01, "향로는 정자 아래");
    }
  });
}

// ── 규칙: 매화장 완주 ──
test("매화장 완주: 하루 4회·내공 10·10분, 결정적 완주 시간(11.8~20.4초), 최고 기록 갱신, 통찰 +4(첫 2회)/+2", () => {
  let st: any = emptyCourtyardState();
  const day0 = 3 * 1440 + 600;
  const p = plumRunPlan(st, "shaolin", day0, 100);
  assert.equal(p.ok, true);
  assert.equal(p.count, 0); assert.equal(p.cap, PLUM_RUN_CAP); assert.equal(p.cap, 4);
  assert.deepEqual(p.cost, { energy: PLUM_RUN_COST.energy, gameMin: PLUM_RUN_COST.gameMin });
  assert.equal(p.cost.energy, 10); assert.equal(p.cost.gameMin, 10);
  assert.equal(p.xp, PLUM_RUN_XP.full); assert.equal(p.best, 0);
  assert.equal(plumRunPlan(st, "shaolin", day0, 9).ok, false, "내공 9 < 10");
  assert.match(plumRunPlan(st, "shaolin", day0, 9).reason, /내공/);

  const o1 = plumRunOutcome(st, "shaolin", day0);
  assert.deepEqual(o1, plumRunOutcome(st, "shaolin", day0), "결정적");
  assert.ok(o1.ms >= PLUM_RUN_TIME.minMs && o1.ms <= PLUM_RUN_TIME.minMs + PLUM_RUN_TIME.spanMs, `시간 ${o1.ms}ms`);
  assert.equal(o1.ms % 10, 0, "10ms 단위");
  assert.equal(o1.xp, 4); assert.equal(o1.newBest, true); assert.equal(o1.best, o1.ms); assert.equal(o1.round, 1);
  assert.ok(o1.lineIndex >= 0 && o1.lineIndex < 4);
  st = recordPlumRun(st, "shaolin", day0, o1);
  assert.equal(st.plum.shaolin.count, 1); assert.equal(st.plum.shaolin.best, o1.ms);

  // 2회차: 통찰 +4, 최고 기록은 더 빠를 때만 바뀐다
  const o2 = plumRunOutcome(st, "shaolin", day0);
  assert.equal(o2.round, 2); assert.equal(o2.xp, 4);
  assert.equal(o2.newBest, o2.ms < o1.ms);
  assert.equal(o2.best, Math.min(o1.ms, o2.ms));
  st = recordPlumRun(st, "shaolin", day0, o2);
  assert.equal(st.plum.shaolin.best, Math.min(o1.ms, o2.ms));

  // 3회차부터 통찰 +2
  const o3 = plumRunOutcome(st, "shaolin", day0);
  assert.equal(o3.round, 3); assert.equal(o3.xp, 2);
  st = recordPlumRun(st, "shaolin", day0, o3);
  st = recordPlumRun(st, "shaolin", day0, plumRunOutcome(st, "shaolin", day0));
  const cap = plumRunPlan(st, "shaolin", day0, 100);
  assert.equal(cap.ok, false, "하루 4회 상한"); assert.match(cap.reason, /4\/4/);
  // 다른 거점은 따로 · 다음 날 횟수 초기화 + 최고 기록 유지
  assert.equal(plumRunPlan(st, "hangzhou", day0, 100).ok, true);
  const nextDay = day0 + 1440;
  assert.equal(plumRunPlan(st, "shaolin", nextDay, 100).ok, true, "다음 날 초기화");
  assert.equal(plumRunPlan(st, "shaolin", nextDay, 100).best, st.plum.shaolin.best, "최고 기록 유지");
  // 원본 불변 + NaN/음수 안전
  const before = JSON.stringify(st);
  recordPlumRun(st, "hangzhou", day0, { ms: 15000 });
  assert.equal(JSON.stringify(st), before, "기록 함수는 원본을 바꾸지 않는다");
  const weird = plumRunOutcome(emptyCourtyardState(), "shaolin", NaN);
  assert.ok(Number.isFinite(weird.ms) && weird.ms > 0);
  for (let i = 0; i < 60; i++) {
    const o = plumRunOutcome(emptyCourtyardState(), i % 2 ? "hangzhou" : "shaolin", i * 1440 + 30);
    assert.ok(Number.isFinite(o.ms) && o.ms >= PLUM_RUN_TIME.minMs && o.ms <= PLUM_RUN_TIME.minMs + PLUM_RUN_TIME.spanMs);
  }
});

// ── 규칙: 궁도 사격 ──
test("궁도 사격: 하루 4회·내공 8·10분, 화살 3대 결정적 링(0~10), 명중 수에 따른 은화 5~15냥·통찰 3~5, 최고 점수", () => {
  let st: any = emptyCourtyardState();
  const t = 4 * 1440 + 200;
  assert.equal(ARCHERY_SHOT_CAP, 4); assert.equal(ARCHERY_ARROWS, 3);
  assert.deepEqual(ARCHERY_SHOT_COST, { energy: 8, gameMin: 10 });
  assert.deepEqual(ARCHERY_GOLD, [0, 5, 10, 15]);
  assert.equal(archeryShotPlan(st, "hangzhou", t, 7).ok, false, "내공 7 < 8");
  assert.match(archeryShotPlan(st, "hangzhou", t, 7).reason, /내공/);
  const plan = archeryShotPlan(st, "hangzhou", t, 100);
  assert.equal(plan.ok, true); assert.equal(plan.best, 0);

  const o1 = archeryShotOutcome(st, "hangzhou", t);
  assert.deepEqual(o1, archeryShotOutcome(st, "hangzhou", t), "결정적");
  assert.equal(o1.arrows.length, 3);
  for (const v of o1.arrows) assert.ok(Number.isInteger(v) && v >= 0 && v <= ARCHERY_RING.max, `링 ${v}`);
  assert.equal(o1.hits, o1.arrows.filter((v: number) => v >= ARCHERY_RING.hitAt).length, "명중 수 = 7링 이상");
  assert.equal(o1.score, o1.arrows.reduce((a: number, b: number) => a + b, 0), "합계 점수");
  assert.equal(o1.gold, ARCHERY_GOLD[o1.hits], "명중 수 → 은화");
  assert.ok(o1.xp >= 3 && o1.xp <= 5, "통찰 +3~5");
  assert.equal(o1.xp, 3 + Math.min(2, o1.hits));
  assert.equal(o1.newBest, true); assert.equal(o1.best, o1.score); assert.equal(o1.dayBest, o1.score);
  st = recordArcheryShot(st, "hangzhou", t, o1);
  assert.equal(st.archery.hangzhou.count, 1); assert.equal(st.archery.hangzhou.best, o1.score);

  // 두 번째 사격: 점수가 더 높을 때만 최고/오늘 최고 갱신
  const o2 = archeryShotOutcome(st, "hangzhou", t);
  assert.equal(o2.round, 2);
  assert.equal(o2.dayBest, Math.max(o1.score, o2.score));
  assert.equal(o2.best, Math.max(o1.score, o2.score));
  st = recordArcheryShot(st, "hangzhou", t, o2);
  assert.equal(st.archery.hangzhou.best, Math.max(o1.score, o2.score));
  assert.equal(st.archery.hangzhou.dayBest, Math.max(o1.score, o2.score));

  st = recordArcheryShot(st, "hangzhou", t, archeryShotOutcome(st, "hangzhou", t));
  st = recordArcheryShot(st, "hangzhou", t, archeryShotOutcome(st, "hangzhou", t));
  const capped = archeryShotPlan(st, "hangzhou", t, 100);
  assert.equal(capped.ok, false, "하루 4회"); assert.match(capped.reason, /4\/4/);
  // 다음 날: 횟수 0 · 어제 최고 점수(dayBest)는 새 날 1회차에 새로 매긴다 · 역대 최고(best)는 유지
  const next = archeryShotPlan(st, "hangzhou", t + 1440, 100);
  assert.equal(next.ok, true); assert.equal(next.count, 0); assert.equal(next.best, st.archery.hangzhou.best);
  const oNext = archeryShotOutcome(st, "hangzhou", t + 1440);
  assert.equal(oNext.dayBest, oNext.score, "새 날 1회차 = 오늘 최고");
  // 다른 거점 독립
  assert.equal(archeryShotPlan(st, "shaolin", t, 100).ok, true);
  // 여러 날 분포: 링·명중·은화·통찰 범위와 NaN 없음
  const hitCounts = new Set<number>();
  let gold15 = 0, gold0 = 0;
  for (let d = 0; d < 80; d++) {
    const o = archeryShotOutcome(emptyCourtyardState(), d % 2 ? "hangzhou" : "shaolin", d * 1440 + 40);
    hitCounts.add(o.hits);
    assert.ok(o.gold === 0 || (o.gold >= 5 && o.gold <= 15), `은화 ${o.gold}`);
    if (o.gold === 0) gold0++; if (o.gold === 15) gold15++;
    assert.ok(o.score >= 0 && o.score <= 30);
    for (const v of o.arrows) assert.ok(Number.isFinite(v) && v >= 0);
    assert.ok(o.xp >= 3 && o.xp <= 5);
  }
  assert.ok(hitCounts.size >= 3, `명중 수 분포 ${[...hitCounts].sort()}`);
  assert.ok(gold0 >= 3 && gold15 >= 3, `은화 분포 0냥 ${gold0} · 15냥 ${gold15}`);
  const weird = archeryShotOutcome(emptyCourtyardState(), "hangzhou", NaN);
  assert.ok(Number.isFinite(weird.score) && weird.score >= 0 && Number.isFinite(weird.gold));
});

// ── 규칙: 석비 참오 ──
test("석비 참오: 하루 1회·내공 10·15분·통찰 +10, 비문이 9편으로 진화(소림·화산·무당·남궁세가·하북팽가·제갈세가·기연), 2회마다 단서", () => {
  let st: any = emptyCourtyardState();
  assert.equal(STELE_COMPREHEND_CAP, 1);
  assert.deepEqual(STELE_COMPREHEND_COST, { energy: 10, gameMin: 15 });
  assert.equal(STELE_COMPREHEND_XP, 10);
  assert.equal(STELE_PASSAGES.length, 9);
  const allText = STELE_PASSAGES.map((p: any) => `${p.source} ${p.text}`).join(" ");
  for (const word of ["소림", "화산", "무당", "남궁세가", "하북팽가", "제갈세가", "강호 기연"])
    assert.ok(allText.includes(word), `비문에 ${word}`);
  assert.ok(new Set(STELE_PASSAGES.map((p: any) => p.source)).size >= 7, "비문 출처 다양");
  // 처음 보는 비문 9편이 서로 다르다
  assert.equal(new Set(STELE_PASSAGES.map((p: any) => p.text)).size, 9, "비문 9편 모두 다름");
  for (let i = 0; i < STELE_PASSAGES.length; i++) {
    const day = i * 1440 + 300;
    const plan = steleComprehendPlan(st, "shaolin", day, 100);
    assert.equal(plan.ok, true, `${i + 1}번째 참오`); assert.equal(plan.xp, 10); assert.equal(plan.total, i);
    assert.equal(plan.nextTotal, i + 1);
    const out = steleComprehendOutcome(st, "shaolin", day);
    assert.deepEqual(out, steleComprehendOutcome(st, "shaolin", day), "결정적");
    assert.equal(out.passageIndex, i); assert.equal(out.passage, STELE_PASSAGES[i], `${i + 1}번째 비문 편`);
    assert.equal(out.total, i + 1); assert.equal(out.xp, 10);
    assert.equal(out.clue, (i + 1) % 2 === 0, "2·4·6·8번째 참오 = 단서/메모");
    if (out.clue) assert.ok(out.clueIndex >= 0 && out.clueIndex < STELE_CLUES.length, "단서 번호");
    st = recordSteleComprehend(st, "shaolin", day, out);
    assert.equal(st.stele.shaolin.total, i + 1);
    assert.equal(st.stele.shaolin.clues, Math.floor((i + 1) / 2));
    // 같은 날 두 번째는 막힌다
    const again = steleComprehendPlan(st, "shaolin", day, 100);
    assert.equal(again.ok, false); assert.match(again.reason, /하루 1회/);
  }
  // 10번째는 첫 비문으로 순환
  const wrap = steleComprehendOutcome(st, "shaolin", 10 * 1440 + 100);
  assert.equal(wrap.passageIndex, 9 % 9); assert.equal(wrap.total, 10);
  // 내공 부족 · 다른 거점 독립
  assert.equal(steleComprehendPlan(emptyCourtyardState(), "hangzhou", 100, 9).ok, false);
  assert.equal(steleComprehendPlan(emptyCourtyardState(), "hangzhou", 100, 10).ok, true);
  // 원본 불변 · NaN 안전
  const before = JSON.stringify(st);
  recordSteleComprehend(st, "hangzhou", 100, wrap);
  assert.equal(JSON.stringify(st), before);
  const weird = steleComprehendOutcome(emptyCourtyardState(), "hangzhou", NaN);
  assert.equal(weird.passage, STELE_PASSAGES[0]); assert.ok(Number.isFinite(weird.total));
});

// ── 규칙: 향 피우고 기원 + 당일 기원 버프 ──
test("기원: 하루 1회(소림 평안 무료·무운 5냥 / 강남 둘 다 5냥), 당일 버프(평안=차 회복 +10/+10, 무운=통찰 +2)가 적용되고 날이 바뀌면 사라진다", () => {
  let st: any = emptyCourtyardState();
  const t = 5 * 1440 + 500;
  assert.equal(PRAY_CAP, 1);
  assert.deepEqual(PRAY_COST.shaolin, { peace: 0, fortune: 5 });
  assert.deepEqual(PRAY_COST.jiangnan, { peace: 5, fortune: 5 });
  assert.equal(BLESSINGS.peace.name, "평안의 기원"); assert.equal(BLESSINGS.fortune.name, "무운의 기원");
  assert.equal(FORTUNE_INSIGHT_BONUS, 2);

  // 소림: 소박한 향(평안) 무료
  const freePlan = prayPlan(st, "shaolin", "shaolin", t, 0, "peace");
  assert.equal(freePlan.ok, true); assert.equal(freePlan.cost.gold, 0); assert.equal(freePlan.kind, "peace");
  // 소림: 고운 향(무운) 5냥 — 4냥이면 막힌다
  assert.equal(prayPlan(st, "shaolin", "shaolin", t, 4, "fortune").ok, false);
  assert.match(prayPlan(st, "shaolin", "shaolin", t, 4, "fortune").reason, /은화/);
  assert.equal(prayPlan(st, "shaolin", "shaolin", t, 5, "fortune").ok, true);
  // 강남: 둘 다 5냥
  assert.equal(prayPlan(st, "hangzhou", "jiangnan", t, 4, "peace").ok, false);
  assert.equal(prayPlan(st, "hangzhou", "jiangnan", t, 5, "peace").ok, true);
  assert.equal(prayPlan(st, "hangzhou", "jiangnan", t, 5, "fortune").ok, true);

  // 기원 전에는 버프 없음
  assert.equal(activeBlessing(st, t), null);
  assert.deepEqual(blessingEffect(st, t), { hp: 0, energy: 0, insight: 0 });
  // 기원 전 차 휴식: 기본 +25/+30
  const baseTea = teaRestPlan(st, "shaolin", "shaolin", t, 0, 50, 40, 100, 100);
  assert.equal(baseTea.hpAfter, 75); assert.equal(baseTea.energyAfter, 70); assert.equal(baseTea.blessed, false);

  // 평안의 기원 적용
  st = recordPray(st, "shaolin", "shaolin", t, "peace");
  assert.equal(st.pray.shaolin.count, 1);
  const blessP = activeBlessing(st, t);
  assert.ok(blessP); assert.equal(blessP.kind, "peace"); assert.equal(blessP.name, "평안의 기원");
  assert.equal(blessP.hp, 10); assert.equal(blessP.energy, 10); assert.equal(blessP.insight, 0);
  assert.equal(blessP.hub, "shaolin");
  assert.equal(activeBlessing(st, t + 1440), null, "날이 바뀌면 기원 끝");
  // 평안: 차 휴식 회복 +10/+10 → +35/+40
  const blessedTea = teaRestPlan(st, "shaolin", "shaolin", t, 0, 50, 40, 100, 100);
  assert.equal(blessedTea.blessed, true);
  assert.equal(blessedTea.hpAfter, 85); assert.equal(blessedTea.energyAfter, 80);
  assert.equal(blessedTea.hpGain, 35); assert.equal(blessedTea.energyGain, 40);
  assert.ok(teaRestPlan(st, "shaolin", "shaolin", t + 1440, 0, 50, 40, 100, 100).hpGain === 25, "다음 날은 기본으로");
  // 같은 날 두 번째 기원은 막힌다
  assert.equal(prayPlan(st, "shaolin", "shaolin", t, 100, "fortune").ok, false, "하루 1회");
  assert.match(prayPlan(st, "shaolin", "shaolin", t, 100, "fortune").reason, /이미/);
  // 다른 거점은 따로 (같은 날 항주에서도 한 번)
  assert.equal(prayPlan(st, "hangzhou", "jiangnan", t, 100, "fortune").ok, true, "거점별 독립");
  // 다음 날: 다시 기원 가능 + 무운으로 덮어쓰기
  const t2 = t + 1440;
  assert.equal(prayPlan(st, "shaolin", "shaolin", t2, 5, "fortune").ok, true);
  st = recordPray(st, "shaolin", "shaolin", t2, "fortune");
  assert.equal(st.pray.shaolin.count, 1, "새 날 1회차");
  const blessF = activeBlessing(st, t2);
  assert.equal(blessF.kind, "fortune"); assert.equal(blessF.name, "무운의 기원"); assert.equal(blessF.insight, 2);
  assert.deepEqual(blessingEffect(st, t2), { hp: 0, energy: 0, insight: 2 });
  // 무운은 차 회복을 더하지 않는다
  assert.equal(teaRestPlan(st, "shaolin", "shaolin", t2, 0, 50, 40, 100, 100).hpAfter, 75);
  // 원본 불변 · NaN/음수 안전
  const before = JSON.stringify(st);
  recordPray(st, "hangzhou", "jiangnan", t2, "peace");
  assert.equal(JSON.stringify(st), before);
  const weirdTea = teaRestPlan(st, "shaolin", "shaolin", t2, NaN, NaN, NaN, 0, 0);
  for (const v of [weirdTea.hpAfter, weirdTea.energyAfter, weirdTea.hpGain, weirdTea.energyGain])
    assert.ok(Number.isFinite(v) && v >= 0);
});

// ── 상태 정리·세이브 왕복 ──
test("sanitizeCourtyardState: 2차 기록·깨진 기원 버프를 정리하고, 구버전 세이브는 빈 상태로 안전하게 열린다", () => {
  for (const bad of [undefined, null, 123, "x", [], true]) {
    assert.deepEqual(sanitizeCourtyardState(bad), emptyCourtyardState(), "빈 상태");
  }
  const empty = emptyCourtyardState();
  assert.deepEqual(empty.plum, {}); assert.deepEqual(empty.archery, {});
  assert.deepEqual(empty.stele, {}); assert.deepEqual(empty.pray, {});
  assert.deepEqual(empty.blessing, {}, "기원 없음 = 빈 객체");

  const dirty = sanitizeCourtyardState({
    plum: { shaolin: { day: 3, count: 99, best: -50 }, hangzhou: { day: -2, count: NaN, best: 12345.7 } },
    archery: { hangzhou: { day: 2.8, count: 99, best: NaN, dayBest: 33.9 }, shaolin: { day: -1, count: -3, best: 0, dayBest: 0 } },
    stele: { shaolin: { day: 1, count: 7, total: 5.4, clues: -2 } },
    pray: { hangzhou: { day: 1, count: 4 }, bogus: null },
    blessing: { day: 2.7, kind: "fortune", hub: "hangzhou" },
    junk: 123,
  });
  assert.deepEqual(dirty.plum.shaolin, { day: 3, count: PLUM_RUN_CAP, best: 0 });
  assert.deepEqual(dirty.plum.hangzhou, { day: 0, count: 0, best: 12345 });
  assert.deepEqual(dirty.archery.hangzhou, { day: 2, count: ARCHERY_SHOT_CAP, best: 0, dayBest: 33 });
  assert.deepEqual(dirty.archery.shaolin, { day: 0, count: 0, best: 0, dayBest: 0 }, "음수·NaN → 0");
  assert.deepEqual(dirty.stele.shaolin, { day: 1, count: STELE_COMPREHEND_CAP, total: 5, clues: 0 });
  assert.deepEqual(dirty.pray.hangzhou, { day: 1, count: PRAY_CAP });
  assert.equal((dirty.pray as any).bogus, undefined);
  assert.deepEqual(dirty.blessing, { day: 2, kind: "fortune", hub: "hangzhou" });
  assert.equal((dirty as any).junk, undefined);
  // 상한을 넘긴 기록으로도 더는 못 한다
  assert.equal(plumRunPlan(dirty, "shaolin", 3 * 1440 + 10, 100).ok, false);
  assert.equal(archeryShotPlan(dirty, "hangzhou", 2 * 1440 + 10, 100).ok, false);
  assert.equal(steleComprehendPlan(dirty, "shaolin", 1 * 1440 + 10, 100).ok, false);
  assert.equal(prayPlan(dirty, "hangzhou", "jiangnan", 1 * 1440 + 10, 100, "peace").ok, false);
  // 깨진 기원 버프는 버린다
  for (const b of [null, 5, "peace", [], { day: 1, kind: "hack" }, { day: NaN, kind: "peace" }]) {
    const out = sanitizeCourtyardState({ blessing: b });
    assert.equal(out.blessing.kind, undefined, `잘못된 버프 ${JSON.stringify(b)}`);
  }
  assert.deepEqual(sanitizeCourtyardState({ blessing: { day: 1, kind: "peace", hub: 5 } }).blessing,
    { day: 1, kind: "peace", hub: "" });
  // 기원 유효 판정은 버프 day 와 게임 날짜로 한다
  const day0 = 2 * 1440 + 100;
  assert.equal(activeBlessing({ blessing: { day: 2, kind: "peace", hub: "shaolin" } }, day0).kind, "peace");

  // 세이브 왕복: 2차 기록 + 기원 버프가 JSON 직렬화 → 정리 → 같은 상태
  let st: any = emptyCourtyardState();
  st = recordCourtyardUse(st, "herb", "shaolin", 2000);
  st = recordPlumRun(st, "shaolin", 2000, plumRunOutcome(st, "shaolin", 2000));
  st = recordArcheryShot(st, "hangzhou", 2200, archeryShotOutcome(st, "hangzhou", 2200));
  st = recordSteleComprehend(st, "shaolin", 1440, steleComprehendOutcome(st, "shaolin", 1440));
  st = recordSteleComprehend(st, "shaolin", 2880, steleComprehendOutcome(st, "shaolin", 2880));
  st = recordPray(st, "hangzhou", "jiangnan", 2880, "fortune");
  const round = sanitizeCourtyardState(JSON.parse(JSON.stringify(st)));
  assert.deepEqual(round, sanitizeCourtyardState(st));
  assert.equal(round.plum.shaolin.best, st.plum.shaolin.best);
  assert.equal(round.archery.hangzhou.count, 1);
  assert.equal(round.stele.shaolin.total, 2); assert.equal(round.stele.shaolin.clues, 1);
  assert.equal(round.pray.hangzhou.count, 1);
  assert.deepEqual(round.blessing, { day: 2, kind: "fortune", hub: "hangzhou" });

  // 세이브 검증기: 2차 기록·기원 포함 세이브, 1차만 있던 세이브, 구버전(생활키트 없음) 모두 통과
  const good: any = {
    schemaVersion: SAVE_SCHEMA_VERSION, savedAtGameMin: 2880, faction: "nangin",
    locationId: "hangzhou", gameMin: 2880, timeScale: 6, debt: 20,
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
  assert.equal(validateGameSave({ ...good, courtyard: round }).ok, true, "2차 기록 포함 세이브");
  const batch1Only = sanitizeCourtyardState({ herb: { shaolin: { day: 1, count: 2 } }, go: { shaolin: { day: 1, count: 1, total: 3 } } });
  assert.equal(batch1Only.plum.shaolin, undefined, "1차만 있던 세이브는 2차 기록이 빈 상태");
  assert.equal(plumRunPlan(batch1Only, "shaolin", 1440 + 50, 100).ok, true, "2차도 바로 도전 가능");
  assert.equal(validateGameSave({ ...good, courtyard: batch1Only }).ok, true, "1차만 있던 세이브");
  assert.deepEqual(sanitizeCourtyardState(undefined), emptyCourtyardState());
});

// ── 소문: 새 NPC 10명 3단계 ──
test("2차 소문: 새 NPC 10명이 3단계로 진화하고 하북팽가·남궁세가·제갈세가·황보세가·하오문을 언급한다", () => {
  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const mine = lay.npcs.filter((n: any) => NEW_NPC_IDS.includes(n.id));
    assert.equal(mine.length, 5, `${hubId} 신규 NPC 5명`);
    const seenWords = new Set<string>();
    for (const n of mine) {
      assert.ok(COURTYARD_RUMOR_ROLES.has(n.courtyardRole), `${n.id}: 소문 메뉴 역할 ${n.courtyardRole}`);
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
const WALL_T = 0.35, INN_T = 0.2, T_OUTER = 0.95, T_KEEP = 0.85, EPS = 1e-6;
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

test("2차 신규 NPC 10명: 벽 여유(야외 ≥0.95m)·부품에서 0.85m+배회 반경·역할에 맞는 마당 안에 선다", () => {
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
      assert.ok(n.y === 0 || n.y === undefined, `${n.id}: 지면 높이`);
      const b = lay.bounds;
      assert.ok(n.x >= b.minX && n.x <= b.maxX && n.z >= b.minZ && n.z <= b.maxZ, `${n.id}: bounds`);
      const dmin = Math.min(...blds.filter((bl: any) => Math.abs(bl.baseY - (n.y || 0)) <= 2.5)
        .map((bl: any) => outerDist(bl, n.x, n.z)), 99);
      assert.ok(dmin >= T_OUTER - EPS, `${n.id}: 외벽 ${dmin.toFixed(2)}m < ${T_OUTER}`);
      const own = specs.find((s: any) => Math.abs(n.x - s.cx) <= s.hw && Math.abs(n.z - s.cz) <= s.hd);
      assert.ok(own, `${n.id}: 생활키트 마당 안`);
      const kitForRole = ["plum_master", "archery_master", "archery_disciple", "gossip"].includes(n.courtyardRole)
        ? "plum_archery" : "stele_shrine";
      assert.equal(own.kit, kitForRole, `${n.id}: 역할 ${n.courtyardRole} ↔ ${kitForRole} 마당`);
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
  // 역할 구성: 소림=매화장 사범 + 수련생 2 + 석비 지킴이·참배 / 항주=궁도 사범 + 제자·구경꾼 + 사당지기·기원객
  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const mine = lay.npcs.filter((n: any) => NEW_NPC_IDS.includes(n.id));
    assert.equal(mine.filter((n: any) => ["plum_master", "archery_master"].includes(n.courtyardRole)).length, 1, `${hubId} 사범 1`);
    assert.ok(mine.filter((n: any) => n.courtyardRole === "archery_disciple").length >= 1, `${hubId} 수련생`);
    assert.equal(mine.filter((n: any) => n.courtyardRole === "stele_keeper").length, 1, `${hubId} 석비/사당 지기 1`);
    assert.equal(mine.filter((n: any) => n.courtyardRole === "pilgrim").length, 1, `${hubId} 참배/기원객 1`);
    // 사범·지기는 자기 지점 반경 안에 서 있다
    const plum = specOf(hubId, "plum_archery");
    const shrine = specOf(hubId, "stele_shrine");
    const master = mine.find((n: any) => ["plum_master", "archery_master"].includes(n.courtyardRole));
    const keeper = mine.find((n: any) => n.courtyardRole === "stele_keeper");
    const start = plum.stations.find((t: any) => t.kind === "plum_start");
    const grand = shrine.stations.find((t: any) => t.kind === "stele_grand");
    assert.ok(Math.hypot(master.x - start.x, master.z - start.z) <= 5, "사범은 매화장 시발점 곁에");
    assert.ok(Math.hypot(keeper.x - grand.x, keeper.z - grand.z) <= 5, "지기는 주석비 곁에");
  }
});

// ── 3D 키트: 충돌체 높이는 top (없는 c.h 를 쓰면 지오메트리가 NaN 이 되어 안 보인다) ──
test("2차 3D 키트: 충돌체 필드(c.top/c.poleH)만 쓰고 없는 c.h 로 NaN 지오메트리를 만들지 않는다", () => {
  const src = readFileSync(new URL("../src/game/courtyard-kits.js", import.meta.url), "utf8");
  assert.ok(!/\bc\.h\b/.test(src), "충돌체 c 에는 h 가 없다 — c.top 을 써야 한다");
  assert.ok(src.includes("drawPlumArchery") && src.includes("drawSteleShrine"), "2차 키트 그리기 함수");
  assert.ok(src.includes("courtyardSignTex") && src.includes("steleTex"), "표지판·석비 캔버스 글씨 텍스처");
});
