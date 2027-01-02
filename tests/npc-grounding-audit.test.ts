// tests/npc-grounding-audit.test.ts — 전 29거점 NPC 발 접지 전수조사 회귀 방지
// 2027-01-02: 항주 어부 고직달(hz_fisher) 제보 → 전 29거점 1,946명(런타임 1,961명) 전수조사.
// 실게임 Playwright 조사에서 나온 결함 클래스(파묻힘·공중부양·물속 스폰·물/단차 배회)를
// 런타임에서 막는 규칙(npc-grounding-rules.js)과 배선(characters.js·sim.js·pathfinding.js)을 고정한다.
//
// 실측 요약 (수정 전 → 수정 후, 29거점 · 3개 시각 05:00/10:00/21:00):
//   파묻힘(|dy|<-0.05)  133 → 0   (10거점: 화산·소림·무당·아미·곤륜·공동·점창·마교본산·무한·중경)
//   공중부양(|dy|>+0.05)   8 → 0   (소림·아미·점창)
//   물속 스폰             6 → 0   (항주 hz_wander27 · 점창 문지기 2 · 양주 방문제자 · 제남 주민 2)
//   배회 목표(40회 추첨)  물·0.6m 단차·충돌체 속 0건
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  NPC_SUPPORT_SNAP_MAX, NPC_WANDER_STEP_MAX, NPC_WATER_DRY_MARGIN,
  npcFeetInWater, npcSnapYSample, npcWanderCandidateOk,
} from "../src/game/npc-grounding-rules.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("npc-grounding-rules: 물속 판정은 물 구역 안에서 발이 수면 아래일 때만이다", () => {
  assert.equal(npcFeetInWater(null, 0), false, "물 구역 밖은 마름");
  const canal = { surfaceY: 1.36, depth: 1.4 }; // 항주 운하 현실 수치(절대 고도)
  assert.equal(npcFeetInWater(canal, 1.30), true, "수면 6cm 아래 = 물속 (hz_wander27 류)");
  assert.equal(npcFeetInWater(canal, 1.36), true, "수면과 같은 높이도 물속");
  assert.equal(npcFeetInWater(canal, 1.36 + 0.02), true, "수면 위 2cm(관용)까지는 물속");
  assert.equal(npcFeetInWater(canal, 1.36 + 0.03), false, "수면 위 3cm 부터는 마름");
  // 잔교 상판(0.5m)·운하 다리(0.77m) 위는 수면보다 확실히 높아 마름
  assert.equal(npcFeetInWater(canal, 1.36 + 0.5), false);
  // 성도·개봉 전각 마루(+0.24m, 수면 +0.06m)처럼 수면 위 0.18m 인 발은 물속이 아니다
  assert.equal(npcFeetInWater(canal, 1.36 + 0.18), false, "운하 위로 지은 전각 마루는 잠기지 않는다");
  assert.equal(NPC_WATER_DRY_MARGIN, 0.02);
});

test("npc-grounding-rules: 스폰 y 는 0.6m 안의 실제 지지면에 맞춘다 (파묻힘·공중부양 수정)", () => {
  assert.equal(NPC_SUPPORT_SNAP_MAX, 0.6);
  // 화산·무당·소림 등 전각 실내: 데이터 y = baseY(6.41) 인데 마루는 baseY+0.24(6.65) → 0.24m 파묻힘
  assert.equal(npcSnapYSample(6.65, 6.41), 6.65);
  // 아미·점창 문지기: 데이터 y 5.03 인데 테라스 윗면 4.96 → 0.07m 공중부양
  assert.equal(npcSnapYSample(4.96, 5.03), 4.96);
  // 테라스 위 데이터 y 6.41 vs 테라스 윗면 6.36
  assert.equal(npcSnapYSample(6.36, 6.41), 6.36);
  // 같은 높이면 그대로
  assert.equal(npcSnapYSample(1.54, 1.54), 1.54);
  // 0.6m 밖의 지지면은 다른 층(지붕·테라스 아래)으로 보고 무시한다
  assert.equal(npcSnapYSample(0, 6.41), 6.41);
  assert.equal(npcSnapYSample(1.59, 1.0), 1.59, "0.6m 안이면 스냅");
  assert.equal(npcSnapYSample(1.61, 1.0), 1.0, "0.6m 밖이면 무시");
});

test("npc-grounding-rules: 배회 목표는 물·0.6m 단차·충돌체 속을 거른다", () => {
  assert.equal(NPC_WANDER_STEP_MAX, 0.6);
  // 항주 어부(hz_fisher, y=1.30) 배회 반경: 둑 지면(마름)은 통과
  assert.equal(npcWanderCandidateOk({ support: 1.30, feetY: 1.30, waterZone: null, blocked: false }), true);
  // 잔교 상판(0.5m 위)은 단차 0.5m 이내라 통과 — 어부가 부두 위를 오갈 수 있다
  assert.equal(npcWanderCandidateOk({ support: 1.80, feetY: 1.30, waterZone: { surfaceY: 1.36 }, blocked: false }), true);
  // 운하 물(z=0 지면)은 거부 — 물로 걸어 들어가지 않는다
  assert.equal(npcWanderCandidateOk({ support: 1.30, feetY: 1.30, waterZone: { surfaceY: 1.36 }, blocked: false }), false);
  // 테라스 절벽(0.85m 단차)·지붕으로 향하는 목표는 거부
  assert.equal(npcWanderCandidateOk({ support: 1.30 + 0.85, feetY: 1.30, waterZone: null, blocked: false }), false);
  assert.equal(npcWanderCandidateOk({ support: 1.30 - 0.85, feetY: 1.30, waterZone: null, blocked: false }), false);
  // 가구·벽·상층 콜라이더 속(blocked)은 거부
  assert.equal(npcWanderCandidateOk({ support: 1.54, feetY: 1.54, waterZone: null, blocked: true }), false);
});

test("배선 계약: makeNpc 가 지지면 스냅·물속 스폰 구제를 쓰고, y=0 스폰 표면 규칙을 보존한다", () => {
  const ch = read("../src/game/characters.js");
  assert.ok(ch.includes("if (y === 0) y = spawnSurfaceHeight(x, z);"), "y=0 스폰 표면(지붕 제외) 보존");
  assert.ok(ch.includes("import { clearNpcSpawnSpot, dryNpcSpawnSpot, snapNpcSpawnY } from \"./npc-grounding.js\";"));
  assert.ok(ch.includes("else y = snapNpcSpawnY(x, z, y);"), "데이터 y → 실제 지지면 스냅");
  assert.ok(ch.includes("const dry = dryNpcSpawnSpot(x, z, y);"), "물속 스폰 → 가까운 마른 지지면");
  assert.ok(ch.includes("if (dry) { x = dry.x; y = dry.y; z = dry.z; }"));
  assert.ok(ch.includes("if (!S.wilderness) {"), "거점 안에서만 물속 스폰 구제(야외 하천·배 위는 별도 규칙)");
  assert.ok(ch.includes("const clear = clearNpcSpawnSpot(x, z, y, { openBuildings: S.openBuildings || [], salt: id });"),
    "가구·소품 충돌체 속 스폰 → 같은 층·같은 건물 안 빈 자리로 (2027-01-02)");
});

test("배선 계약: npc-grounding.js 가 지지면·물·충돌체 판정을 런타임 배열로 수행한다", () => {
  const ng = read("../src/game/npc-grounding.js");
  assert.ok(ng.includes("export function snapNpcSpawnY(x, z, y)"));
  assert.ok(ng.includes("return npcSnapYSample(groundHeight(x, z, y + 0.55), y);"), "발끝+0.55 관용으로 지지면을 찾는다");
  assert.ok(ng.includes("export function dryNpcSpawnSpot(x, z, y)"));
  assert.ok(ng.includes("for (let r = 1; r <= 22; r += 1)"), "22m 안의 마른 지지면 탐색(운하 폭 22.4m)");
  assert.ok(ng.includes("export function pickNpcWanderSpot(center, wr, feetY, rnd = Math.random, tries = 8)"));
  assert.ok(ng.includes("if (!colliderContains(c, x, z)) continue;"));
  assert.ok(ng.includes("if (feetY >= c.top - STEP_TOLERANCE) continue;"));
  assert.ok(ng.includes("if (c.step && c.top <= feetY + STEP_UP) continue;"));
  assert.ok(ng.includes("export function npcInWater(x, z, feetY)"), "pathfinding·sim 이 쓰는 물속 판정");
});

test("배선 계약: sim.js 배회 목표는 pickNpcWanderSpot 으로만 뽑는다 (물·단차·충돌체 속 제외)", () => {
  const sim = read("../src/game/sim.js");
  assert.ok(sim.includes("import { npcInWater, pickNpcWanderSpot } from \"./npc-grounding.js\";"));
  assert.ok(sim.includes("const spot = pickNpcWanderSpot(center, wr, n.pos.y);"));
  assert.ok(!sim.includes("center.x + (Math.random() - .5) * 2 * wr"), "예전 무검증 사각형 랜덤 목표 제거");
  // 통근 직선 이동(먼 거리)도 물에 들어가지 않는다
  assert.ok(sim.includes("if (npcInWater(n.pos.x, n.pos.z, n.pos.y)) {"), "통근 직선 이동 물 진입 차단");
  // 물·단차로 닿을 수 없는 route 웨이포인트는 다음 웨이포인트로 넘긴다
  assert.ok(sim.includes("n._routeWp = [rx, rz];"));
  assert.ok(sim.includes("n.routeIdx = (n.routeIdx + 1) % n.route.length;"));
});

test("배선 계약: moveNpcToward 가 물로 들어가려는 한 걸음을 되돌리고 목표를 포기한다", () => {
  const pf = read("../src/game/pathfinding.js");
  assert.ok(pf.includes("import { npcInWater } from \"./npc-grounding.js\";"));
  const fn = pf.slice(pf.indexOf("export function moveNpcToward("));
  assert.ok(fn.includes("const prevX = n.pos.x, prevZ = n.pos.z;"), "직전 자리 보관");
  assert.ok(fn.includes("if (!(n.jumpT > 0) && npcInWater(n.pos.x, n.pos.z, gy)) {"));
  assert.ok(fn.includes("n.pos.x = prevX; n.pos.z = prevZ; n.pos.y = groundHeight(prevX, prevZ, n.pos.y + 0.55);"));
  assert.ok(fn.includes("n._blockedTarget = { x: tx, z: tz, untilTick: S.tick + 150 };"), "막힌 목표 5초 포기");
});

test("데이터 불변식: 전 29거점 레이아웃 NPC 1,946명 · y 음수 0 · 운하 물구역 스폰은 조사 목록 그대로", () => {
  const layouts = JSON.parse(read("../data/hub-layouts.json")) as any;
  assert.equal(layouts.layouts.length, 29, "29거점");
  let total = 0, negative = 0;
  // 레이아웃 데이터상 운하 물구역 안에 y=0 스폰인 12명. 이 중 실제로 물에 잠기는 6명
  // (점창 문지기 2·항주 hz_wander27·양주 방문제자·제남 주민 2)은 런타임 dryNpcSpawnSpot 이
  // 기슭으로 옮기고, 나머지 6명은 운하 위로 지은 전각 마루(+0.24)·다리 상판·축대 위라 잠기지 않는다.
  const CANAL_SPAWN: string[] = [
    "cd_ally_master", "cd_silk_merchant_n", "diancang_guard1", "diancang_guard2",
    "hz_wander27", "jinan_res_2", "jinan_res_7", "jn_stable", "kf_bookseller",
    "kf_resident_kim", "yangzhou_res_2", "yangzhou_visit_emei_1",
  ];
  const foundCanal: string[] = [];
  for (const l of layouts.layouts) {
    const canals = (l.elements || []).filter((e: any) => e.kind === "canal").map((e: any) => ({
      minX: e.x - (e.w || 7) / 2, maxX: e.x + (e.w || 7) / 2,
      minZ: e.z - (e.d || 60) / 2, maxZ: e.z + (e.d || 60) / 2,
    }));
    for (const n of l.npcs || []) {
      total++;
      const y = n.y || 0;
      if (y < 0) negative++;
      // 스폰(y=0 → 스폰 표면)이 운하 물구역 안: 이들은 런타임 dryNpcSpawnSpot 이 기슭으로 옮긴다.
      // 새 NPC 가 운하 안에 스폰하면 이 목록이 달라져 테스트가 깨진다 (데이터로 다시 넣지 않게).
      if (y === 0 && canals.some((c: any) => n.x > c.minX + 0.01 && n.x < c.maxX - 0.01 && n.z > c.minZ + 0.01 && n.z < c.maxZ - 0.01))
        foundCanal.push(n.id);
    }
  }
  assert.equal(total, 1946, "레이아웃 NPC 1,946명 (런타임 동적 스폰 15명 별도)");
  assert.equal(negative, 0, "로컬 y 음수 없음");
  assert.deepEqual(foundCanal.sort(), [...CANAL_SPAWN].sort(), "운하 물구역 스폰 데이터 = 전수조사 목록 그대로");
});
