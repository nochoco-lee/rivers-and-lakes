// 연무대·초반 콘텐츠 파일럿(소림·항주) 회귀 테스트 — 2026-12-29 승인 [#1364]
// "연무대 콘텐츠 파일럿 먼저 진행하고, 그리고 자주 등장하는 하북팽가 이런것도 많이 조사해서 나중에 추가되면좋겠어"
//
// 검증 범위:
//  1) 소림(소림 연무대)·항주(항주 비무장) 레이아웃에 stage 연무대·목인항·의뢰 게시판·심판·소문꾼이 있다
//  2) 계단을 걸어서(점프 없이) 상판까지 오르고, 계단 없는 측면은 막히며, 반대쪽 계단으로 내려온다
//     (collision-core.js 실제 판정 함수로 시뮬레이션)
//  3) 무대 부품이 마당 안에 있고 서로 겹치지 않는다
//  4) 목인항 수련·친선 비무 규칙: 하루 상한·내공 소모·체감 이득·결정성·NaN/음수 없음
//  5) 거점 안 의뢰(게시판)가 소림·항주 모두 결정적으로 생성되고 전부 거점 안에서 끝난다
//  6) 신규 NPC 전원 벽 여유·무대 부품 비겹침, 동선이 무대 마당을 관통하지 않는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STEP_UP, groundHeightFrom, surfaceHeightAtFrom, terrainAtFrom, adjustMoveForSlopeWith,
  resolveCollidersSweptFrom, spawnSurfaceHeightFrom, platformContains,
} from "../src/game/collision-core.js";
import {
  ARENA_STYLES, arenaStageSpec, arenaCollision,
} from "../src/game/arena-kit-spec.js";
import {
  ARENA_DUMMY_CAP, ARENA_DUMMY_COST, ARENA_DUMMY_XP, ARENA_SPAR_REWARD, arenaDay, dummyDayInfo, dummyTrainingPlan,
  emptyArenaState, recordDummyRound, recordSpar, rumorLine, rumorTier, sanitizeArenaState,
  sparMasterGreeting, sparRecord, sparReward, sparScoreText,
} from "../src/game/arena-rules.js";
import { generateQuestOffers } from "../src/core/quests.ts";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
const questPool = JSON.parse(readFileSync(new URL("../data/quests.json", import.meta.url), "utf8"));
const layoutOf = (id: string) => data.layouts.find((l: any) => l.id === id);
const arenaElOf = (id: string) => layoutOf(id).elements.find((e: any) => e.kind === "arena" && e.stage);

const NEW_NPC_IDS = [
  "shaolin_arena_master", "shaolin_arena_attendant", "shaolin_arena_rumor_monk", "shaolin_arena_watcher",
  "shaolin_arena_trainee1", "shaolin_arena_trainee2", "shaolin_arena_spectator1", "shaolin_arena_spectator2",
  "shaolin_inn_rumor",
  "hz_arena_master", "hz_arena_herald", "hz_arena_guard_a", "hz_arena_guard_b", "hz_arena_vendor",
  "hz_arena_tea_aunt", "hz_arena_spectator_a", "hz_arena_spectator_b", "hz_arena_spectator_c",
  "hz_arena_spectator_d", "hz_arena_swordsman_a", "hz_arena_swordsman_b", "hz_arena_disciple_a",
  "hz_arena_disciple_b", "hz_arena_rumor", "hz_arena_beggar", "hz_daru_host", "hz_daru_rumor", "hz_daru_guest",
  "hz_hallim_principal", "hz_hallim_student", "hz_hallim_scholar", "hz_wuguan_master", "hz_wuguan_clerk",
  "hz_baekryun_waiter", "hz_baekryun_guest",
];

// ── 걷기 시뮬레이션 (sim.js와 같은 순서: 경사 조정 → 충돌 → 중력/지면) ──
function walk(col: any, sx: number, sz: number, dx: number, dz: number, ticks = 300) {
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

for (const hubId of ["shaolin", "hangzhou"]) {
  test(`연무대 파일럿(${hubId}): stage 연무대·목인항·게시판·심판·소문꾼·군중이 배치돼 있다`, () => {
    const lay = layoutOf(hubId);
    const el = arenaElOf(hubId);
    assert.ok(el, "stage 설정이 있는 arena 요소");
    assert.ok(["shaolin", "jiangnan"].includes(el.stage.style), "팔레트");
    assert.ok(ARENA_STYLES[el.stage.style].name, "연무대 이름");
    assert.ok(el.stage.h >= 0.34 && el.stage.h <= 0.6, "상판 높이 0.34~0.6m");
    assert.ok(el.stage.steps.length >= 2, "계단은 최소 두 면");

    const spec = arenaStageSpec(el)!;
    assert.ok(spec, "spec 계산");
    const kinds = new Set(spec.colliders.map((c: any) => c.kind));
    for (const k of ["stage", "step", "rail", "pillar", "board", "dummy", "rack", "awning", "bench", "drum", "gong", "banner"])
      assert.ok(kinds.has(k), `부품 ${k}`);
    assert.equal(spec.dummies.length, 4, "목인항 목인 4기");
    assert.equal(spec.racks.length, 3, "병기 거치대 3좌");
    const stKinds = spec.stations.map((s: any) => s.kind).sort();
    assert.deepEqual(stKinds, ["board", "dummies"], "상호작용 지점: 목인항·의뢰 게시판");
    assert.equal(spec.stations.find((s: any) => s.kind === "dummies").points.length, 4);

    // NPC: 심판 1명 + 소문꾼 2명 이상 + 연무대 마당 안 군중
    const npcs = lay.npcs;
    const spar = npcs.filter((n: any) => n.arenaRole === "spar_master");
    assert.equal(spar.length, 1, "연무대 심판 1명");
    assert.equal(spar[0].role, "martial");
    const rumors = npcs.filter((n: any) => n.arenaRole === "rumor");
    assert.ok(rumors.length >= 3, `소문꾼 ${rumors.length}명 (연무대 + 객잔/다루)`);
    const inCourt = npcs.filter((n: any) =>
      n.x >= spec.cx - spec.chw && n.x <= spec.cx + spec.chw &&
      n.z >= spec.cz - spec.chd && n.z <= spec.cz + spec.chd);
    assert.ok(inCourt.length >= (hubId === "shaolin" ? 8 : 12), `연무대 마당 NPC ${inCourt.length}명`);
    // 게시판 상호작용 반경(2.9m) 안에 NPC가 서 있지 않다 (NPC 대화가 게시판을 가로채지 않게)
    const board = spec.stations.find((s: any) => s.kind === "board");
    const nearBoard = npcs.filter((n: any) => Math.hypot(n.x - board.x, n.z - board.z) < 3.6);
    assert.deepEqual(nearBoard.map((n: any) => n.id), [], "게시판 반경 안 NPC 없음");
  });

  test(`연무대 걷기(${hubId}): 계단으로 점프 없이 오르내리고, 계단 없는 측면은 막힌다`, () => {
    const el = arenaElOf(hubId);
    const spec = arenaStageSpec(el)!;
    const col = arenaCollision(spec);
    const { cx, cz, hw, hd, h } = spec;
    const h2 = el.stage.h;
    // 상판 높이는 STEP_UP보다 높아 지면에서 바로 못 오른다
    assert.ok(h2 > STEP_UP, "상판은 STEP_UP보다 높다 (계단 필수)");
    // 두 단의 높이 차가 STEP_UP 안 → 걸어서 오른다
    assert.ok(spec.stepTops[0] - 0 < STEP_UP);
    assert.ok(spec.stepTops[1] - spec.stepTops[0] < STEP_UP);
    assert.ok(h - spec.stepTops[1] < STEP_UP);

    const dirs: Record<string, [number, number]> = { south: [0, -1], north: [0, 1], east: [-1, 0], west: [1, 0] };
    const startOf: Record<string, [number, number]> = {
      south: [cx, cz + hd + 5], north: [cx, cz - hd - 5], east: [cx + hw + 5, cz], west: [cx - hw - 5, cz],
    };
    for (const side of spec.steps) {
      const [dx, dz] = dirs[side];
      const [sx, sz] = startOf[side];
      const r = walk(col, sx, sz, dx, dz);
      assert.ok(r.maxY >= h - 1e-6 && r.maxY <= h + 0.02, `${side} 계단으로 상판 높이 ${h} 도달 (maxY ${r.maxY})`);
      const onStage = r.path.some((p: any) => platformContains({
        minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, top: h,
      }, p.x, p.z) && Math.abs(p.y - h) < 0.01);
      assert.ok(onStage, `${side} 계단으로 상판 위를 걸었다`);
      // 끝까지 걸으면 반대편 계단으로 내려와 지면(0)을 다시 밟는다
      assert.ok(Math.abs(r.y) < 0.05, `${side} → 반대편으로 내려와 지면 (endY ${r.y})`);
    }
    for (const side of ["east", "west", "south", "north"].filter((s) => !spec.steps.includes(s))) {
      const [dx, dz] = dirs[side];
      const [sx, sz] = startOf[side];
      const r = walk(col, sx, sz, dx, dz, 200);
      assert.ok(r.maxY < 0.05, `${side} 측면(난간·상판)은 못 오른다 (maxY ${r.maxY})`);
    }
  });

  test(`연무대 배치(${hubId}): 부품이 마당 안에 있고 서로 겹치지 않는다`, () => {
    const el = arenaElOf(hubId);
    const spec = arenaStageSpec(el)!;
    const x0 = spec.cx - spec.chw, x1 = spec.cx + spec.chw, z0 = spec.cz - spec.chd, z1 = spec.cz + spec.chd;
    for (const c of spec.colliders) {
      assert.ok(c.x - c.w / 2 >= x0 - 0.01 && c.x + c.w / 2 <= x1 + 0.01 &&
        c.z - c.d / 2 >= z0 - 0.01 && c.z + c.d / 2 <= z1 + 0.01, `${c.kind} 마당 안`);
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.top), "수치 유효");
    }
    for (let i = 0; i < spec.colliders.length; i++) for (let j = i + 1; j < spec.colliders.length; j++) {
      const a = spec.colliders[i], b = spec.colliders[j];
      const okPair = (a.kind === "stage" && (b.kind === "rail" || b.kind === "step")) ||
        (b.kind === "stage" && (a.kind === "rail" || a.kind === "step"));
      if (okPair) continue;
      const ox = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
      const oz = Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2);
      assert.ok(!(ox > 0.01 && oz > 0.01), `${a.kind} ↔ ${b.kind} 겹침 (${ox.toFixed(2)}×${oz.toFixed(2)})`);
    }
    // 계단 앞 통행로(상판 앞 5m, 폭 ±3.2m)에 부품이 없다
    for (const f of spec.stepFlights) {
      const ux = f.dx, uz = f.dz;
      for (const c of spec.colliders) {
        if (["stage", "step"].includes(c.kind)) continue;
        const rx = c.x - f.x, rz = c.z - f.z;
        const along = rx * ux + rz * uz;      // 계단 바깥 방향 거리
        const across = Math.abs(rx * -uz + rz * ux);
        const block = along > 0 && along < 5.2 && across < 3.4 + Math.max(c.w, c.d) / 2;
        assert.ok(!block, `${f.side} 계단 통행로에 ${c.kind}가 있다`);
      }
    }
  });

  test(`게시판 의뢰(${hubId}): 거점 안에서 끝나는 의뢰가 결정적으로 생성된다`, () => {
    const lay = layoutOf(hubId);
    const loc = worldmap.locations.find((l: any) => l.id === hubId);
    const zoneKind: Record<string, string> = {};
    for (const z of lay.zones) zoneKind[z.id] = z.kind;
    const npcs = lay.npcs.filter((n: any) => !n.inactive).map((n: any) => ({
      id: n.id, name: n.name, job: n.job || "resident", role: n.role, zoneKind: zoneKind[n.zone] || null,
    }));
    const hub = { id: hubId, name: loc.name, kind: loc.kind, template: loc.template, faction: loc.faction,
      worldX: 0, worldZ: 0, npcs };
    const offersAt = (period: number) => generateQuestOffers(questPool.templates, {
      seed: 20261227, gameMin: period * 360 + 540, faction: "nangin", standing: 15, credit: 20,
      hub, locations: [hub], cooldownUntil: {}, activeTemplateIds: [],
    });
    for (const period of [3, 14, 32, 48]) {
      const a = offersAt(period), b = offersAt(period);
      assert.deepEqual(a.map((q: any) => q.id), b.map((q: any) => q.id), "같은 시점 = 같은 목록");
      const hubOffers = a.filter((q: any) => q.scope === "hub");
      assert.ok(hubOffers.length >= 3, `시점 ${period}: 거점 안 의뢰 ${hubOffers.length}건`);
      for (const q of hubOffers) {
        for (const st of q.stages) {
          assert.equal(st.worldX, undefined, "거점 안 의뢰에 야외 좌표 없음");
          if (st.type === "collect") assert.equal(st.spawn?.where, "hub");
          if (st.type === "talk" || st.type === "defeat") assert.equal(st.hubId, hubId);
          assert.ok(st.text && st.text.length > 0, "단계 설명");
        }
        assert.ok(q.reward.gold > 0, "보상 금화");
      }
    }
  });
}

test("목인항 수련 규칙: 하루 상한·내공·체감 이득·날 초기화·음수 없음", () => {
  let st = emptyArenaState();
  const DAY1 = 2 * 1440 + 600; // 2일차 10시
  let energy = 100;
  const gains: number[] = [];
  for (let i = 0; i < ARENA_DUMMY_CAP; i++) {
    const plan = dummyTrainingPlan(st, "shaolin", DAY1 + i * 15, energy);
    assert.ok(plan.ok, `${i + 1}회차 가능`);
    assert.equal(plan.count, i);
    assert.equal(plan.left, ARENA_DUMMY_CAP - i);
    assert.equal(plan.cost.energy, ARENA_DUMMY_COST.energy);
    assert.equal(plan.cost.gameMin, ARENA_DUMMY_COST.gameMin);
    gains.push(plan.xp);
    energy -= plan.cost.energy;
    st = recordDummyRound(st, "shaolin", DAY1 + i * 15);
  }
  assert.deepEqual(gains, [5, 5, 5, 2, 2, 2], "3회까지 5·이후 2 (체감)");
  assert.ok(gains.every((g) => g > 0 && Number.isFinite(g)));
  // 상한 도달 → 불가
  const over = dummyTrainingPlan(st, "shaolin", DAY1 + 200, 100);
  assert.equal(over.ok, false);
  assert.ok(/여기까지/.test(over.reason));
  assert.equal(dummyDayInfo(st, "shaolin", DAY1 + 200).count, ARENA_DUMMY_CAP);
  // 다른 거점은 별도로 센다
  assert.equal(dummyTrainingPlan(st, "hangzhou", DAY1 + 200, 100).ok, true);
  // 날이 바뀌면 초기화
  const nextDay = dummyDayInfo(st, "shaolin", DAY1 + 1440 - 10);
  assert.equal(nextDay.count, 0);
  assert.equal(dummyTrainingPlan(st, "shaolin", DAY1 + 1440 - 10, 100).ok, true);
  // 내공 부족 → 불가
  const tired = dummyTrainingPlan(emptyArenaState(), "hangzhou", DAY1, ARENA_DUMMY_COST.energy - 1);
  assert.equal(tired.ok, false);
  assert.ok(/내공이 부족/.test(tired.reason));
  // 원본 상태 불변 (record는 새 상태 반환)
  assert.deepEqual(st.dummy.hangzhou, undefined);
  assert.ok(ARENA_DUMMY_XP.full > ARENA_DUMMY_XP.late);
});

test("친선 비무 규칙: 첫 승 후함·추가 승 소액·패배는 통찰만·전적과 소문 단계", () => {
  const DAY = 3 * 1440 + 540;
  let st = emptyArenaState();
  const r0 = sparRecord(st, "hangzhou");
  assert.deepEqual(r0, { wins: 0, losses: 0, lastDay: -1 });
  // 0일차 첫 승도 "오늘 첫 승"으로 후하게 (lastDay -1 센티널)
  assert.equal(sparReward(true, r0, 600).full, true);
  assert.equal(sparReward(true, r0, 600).gold, ARENA_SPAR_REWARD.firstWin.gold);
  assert.equal(sparScoreText(r0), "전적 없음");
  assert.equal(rumorTier(st, "hangzhou"), 0);

  const w1 = sparReward(true, r0, DAY);
  assert.ok(w1.full && w1.gold > 0 && w1.standing > 0 && w1.xp > 0, "첫 승 보상");
  st = recordSpar(st, "hangzhou", true, DAY);
  assert.equal(rumorTier(st, "hangzhou"), 1);
  // 같은 날 추가 승은 소액
  const rec1 = sparRecord(st, "hangzhou");
  const w2 = sparReward(true, rec1, DAY + 60);
  assert.equal(w2.full, false);
  assert.ok(w2.gold < w1.gold && w2.standing < w1.standing && w2.xp > 0 && w2.xp < w1.xp);
  st = recordSpar(st, "hangzhou", true, DAY + 60);
  st = recordSpar(st, "hangzhou", true, DAY + 120);
  assert.equal(sparRecord(st, "hangzhou").wins, 3);
  assert.equal(rumorTier(st, "hangzhou"), 2, "3승 → 소문 2단계");
  // 패배: 은화·평판 0, 통찰 소액, 패수 증가
  const l1 = sparReward(false, sparRecord(st, "hangzhou"), DAY + 180);
  assert.equal(l1.gold, 0);
  assert.equal(l1.standing, 0);
  assert.ok(l1.xp > 0 && l1.xp <= 3);
  st = recordSpar(st, "hangzhou", false, DAY + 180);
  assert.deepEqual(sparRecord(st, "hangzhou"), { wins: 3, losses: 1, lastDay: arenaDay(DAY) });
  // 다음 날 첫 승은 다시 후하게
  assert.equal(sparReward(true, sparRecord(st, "hangzhou"), DAY + 1440).full, true);
  st = recordSpar(st, "hangzhou", true, DAY + 1440);
  // 심판 인사는 전적에 따라 바뀐다
  const hello0 = sparMasterGreeting(emptyArenaState(), "shaolin");
  const hello2 = sparMasterGreeting(st, "hangzhou");
  assert.ok(hello0 !== hello2, "전적에 따라 인사가 바뀐다");
  assert.ok(/승/.test(hello2), "인사에 전적 표시");
  // 다른 거점 전적은 분리
  assert.equal(sparRecord(st, "shaolin").wins, 0);
});

test("소문: 소림·항주 소문꾼이 3단계로 진화하고 강호 명문·비밀을 언급한다", () => {
  const byHub: Record<string, string[]> = {
    shaolin: ["shaolin_arena_rumor_monk", "shaolin_arena_watcher", "shaolin_inn_rumor"],
    hangzhou: ["hz_arena_rumor", "hz_arena_herald", "hz_arena_beggar", "hz_daru_rumor"],
  };
  const wider: Record<string, RegExp> = {
    shaolin: /화산|무당|아미|곤륜|마교|개방|녹림|북해빙궁/,
    hangzhou: /화산|무당|아미|곤륜|마교|개방|녹림|수로채|남경|무한/,
  };
  for (const [hubId, ids] of Object.entries(byHub)) {
    const lines = new Set<string>();
    for (const id of ids) {
      for (const tier of [0, 1, 2]) {
        const line = rumorLine(hubId, id, tier);
        assert.ok(line.length > 20, "소문 문장");
        assert.ok(!/[{}]/.test(line), "치환되지 않은 자리표시자 없음");
        lines.add(line);
      }
      if (hubId === "hangzhou" || id !== "shaolin_arena_watcher")
        assert.ok(wider[hubId].test(rumorLine(hubId, id, 0) + rumorLine(hubId, id, 1) + rumorLine(hubId, id, 2)),
          `${id}: 바깥 강호 소식 언급`);
    }
    assert.equal(lines.size, ids.length * 3, `${hubId}: 소문 3단계 모두 다르다`);
    // 미지의 거점·NPC도 안전한 기본 문장
    assert.ok(rumorLine("nowhere", "nobody", 2).length > 5);
  }
  assert.match(rumorLine("shaolin", "shaolin_arena_rumor_monk", 0), /연무대|목인항|탑림/);
  assert.match(rumorLine("hangzhou", "hz_arena_rumor", 0), /비무장|서호다루/);
});

test("sanitizeArenaState: 깨진 값·음수·NaN·과다 값을 버린다", () => {
  assert.deepEqual(sanitizeArenaState(null), emptyArenaState());
  assert.deepEqual(sanitizeArenaState("broke"), emptyArenaState());
  assert.deepEqual(sanitizeArenaState([1, 2]), emptyArenaState());
  const dirty = sanitizeArenaState({
    dummy: {
      shaolin: { day: 5, count: 99 },      // 상한 초과 → 상한으로
      hangzhou: { day: -3, count: NaN },   // 음수/NaN → 0
      bogus: null,
    },
    spar: {
      shaolin: { wins: -4, losses: 2.7, lastDay: Infinity },
      hangzhou: { wins: "많이", losses: 1, lastDay: 3 },
    },
    junk: 123,
  });
  assert.deepEqual(dirty.dummy.shaolin, { day: 5, count: ARENA_DUMMY_CAP });
  assert.deepEqual(dirty.dummy.hangzhou, { day: 0, count: 0 });
  assert.equal(dirty.dummy.bogus, undefined);
  assert.equal(dirty.spar.shaolin.wins, 0);
  assert.equal(dirty.spar.shaolin.losses, 2);
  assert.equal(dirty.spar.shaolin.lastDay, 0);
  assert.equal(dirty.spar.hangzhou.wins, 0);
  assert.equal(dirty.spar.hangzhou.losses, 1);
  assert.equal((dirty as any).junk, undefined);
  for (const rec of [...Object.values(dirty.dummy), ...Object.values(dirty.spar)] as any[])
    for (const v of Object.values(rec)) assert.ok(Number.isFinite(v as number) && (v as number) >= 0);
  // 상한을 넘긴 기록으로도 수련 불가
  const plan = dummyTrainingPlan(dirty, "shaolin", 5 * 1440 + 10, 100);
  assert.equal(plan.ok, false);
});

// ── NPC 벽 여유 (tests/npc-wall-clearance.test.ts 와 같은 기준, 신규 NPC만) ──
const WALL_T = 0.35, INN_T = 0.2, T_SPAWN = 1.15, T_KEEP = 0.85, T_OUTER = 0.95, EPS = 1e-6;
function bldsOf(layout: any) {
  const out: any[] = [];
  for (const e of layout.elements || []) {
    if (!["hall", "inn_building", "den_building"].includes(e.kind)) continue;
    const rot = e.rotationY || 0;
    out.push({ x: e.x, z: e.z, w: e.w, d: e.d, rot, c: Math.round(Math.cos(rot)), s: Math.round(Math.sin(rot)),
      t: e.kind === "hall" ? WALL_T : INN_T, open: e.kind === "hall" ? (e.open ?? !!e.sign) : true, baseY: e.baseY || 0,
      sign: e.sign });
  }
  return out;
}
const localOf = (b: any, x: number, z: number) => {
  const dx = x - b.x, dz = z - b.z;
  return { lx: dx * b.c - dz * b.s, lz: dx * b.s + dz * b.c };
};
const insideOf = (b: any, x: number, z: number) => {
  const { lx, lz } = localOf(b, x, z);
  return Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2;
};
const outerDist = (b: any, x: number, z: number) => {
  const { lx, lz } = localOf(b, x, z);
  const ex = Math.max(Math.abs(lx) - b.w / 2, 0), ez = Math.max(Math.abs(lz) - b.d / 2, 0);
  return ex === 0 && ez === 0 ? -Math.min(b.w / 2 - Math.abs(lx), b.d / 2 - Math.abs(lz)) : Math.hypot(ex, ez);
};
const innerClear = (b: any, x: number, z: number) => {
  const { lx, lz } = localOf(b, x, z);
  return Math.min(b.w / 2 - b.t - Math.abs(lx), b.d / 2 - b.t - Math.abs(lz));
};

test("신규 NPC: 벽 여유(실내 ≥1.15m·여유-wr ≥0.85m, 야외 ≥0.95m)와 무대 부품 비겹침", () => {
  let found = 0;
  for (const hubId of ["shaolin", "hangzhou"]) {
    const lay = layoutOf(hubId);
    const el = arenaElOf(hubId);
    const spec = arenaStageSpec(el)!;
    const blds = bldsOf(lay);
    for (const n of lay.npcs) {
      if (!NEW_NPC_IDS.includes(n.id)) continue;
      found++;
      const y = n.y || 0;
      const contain = blds.filter((b: any) => Math.abs(b.baseY - y) <= 2.5 && insideOf(b, n.x, n.z));
      if (contain.length) {
        const b = contain.reduce((a: any, c: any) => (a.w * a.d >= c.w * c.d ? a : c));
        assert.ok(b.open, `${n.id}: 닫힌 건물 안`);
        const cl = innerClear(b, n.x, n.z);
        const wr = n.wanderRadius ?? 2;
        assert.ok(cl >= T_SPAWN - EPS, `${n.id}: 실내 벽 여유 ${cl.toFixed(2)} < ${T_SPAWN}`);
        assert.ok(cl - wr >= T_KEEP - EPS, `${n.id}: 여유 ${cl.toFixed(2)} - wr ${wr} < ${T_KEEP}`);
      } else {
        const dmin = Math.min(...blds.filter((b: any) => Math.abs(b.baseY - y) <= 2.5)
          .map((b: any) => outerDist(b, n.x, n.z)), 99);
        assert.ok(dmin >= T_OUTER - EPS, `${n.id}: 외벽 ${dmin.toFixed(2)}m < ${T_OUTER}`);
        // 마당 가운데 NPC는 무대 부품과 0.85m 이상 떨어져 있다
        if (Math.abs(n.x - spec.cx) <= spec.chw && Math.abs(n.z - spec.cz) <= spec.chd) {
          for (const c of spec.colliders) {
            const dx = Math.max(c.x - c.w / 2 - n.x, 0, n.x - (c.x + c.w / 2));
            const dz = Math.max(c.z - c.d / 2 - n.z, 0, n.z - (c.z + c.d / 2));
            assert.ok(Math.hypot(dx, dz) >= 0.85, `${n.id}: ${c.kind}와 ${Math.hypot(dx, dz).toFixed(2)}m`);
          }
        }
      }
    }
  }
  assert.equal(found, NEW_NPC_IDS.length, "신규 NPC 전원 확인");
});

test("동선: 새 연무대 마당을 관통하던 NPC 일과 길이 무대를 피해 돌아간다", () => {
  const patched: Array<[string, string]> = [
    ["shaolin", "shaolin_patrol1"], ["hangzhou", "hz_traveler1"], ["hangzhou", "hz_monk"],
  ];
  for (const [hubId, npcId] of patched) {
    const lay = layoutOf(hubId);
    const el = arenaElOf(hubId);
    const spec = arenaStageSpec(el)!;
    const n = lay.npcs.find((x: any) => x.id === npcId);
    assert.ok(n && Array.isArray(n.route) && n.route.length >= 2, `${npcId} 동선`);
    const x0 = spec.cx - spec.chw, x1 = spec.cx + spec.chw, z0 = spec.cz - spec.chd, z1 = spec.cz + spec.chd;
    for (let i = 0; i < n.route.length; i++) {
      const a = n.route[i], b = n.route[(i + 1) % n.route.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(L / 0.2));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t;
        assert.ok(!(px >= x0 && px <= x1 && pz >= z0 && pz <= z1),
          `${npcId} 동선이 연무대 마당을 지난다 (${px.toFixed(1)}, ${pz.toFixed(1)})`);
      }
    }
  }
});
