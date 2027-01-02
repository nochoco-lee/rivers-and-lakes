// tests/hub-approach.test.ts — 거점 접근 팝인·멈춤·건물 안 도착 (2027-01-01)
// 보고: 거점 밖에서 접근하면 화면이 잠시 멈추다 갑자기 건물 안에 들어가 있고,
// 진입 전에는 건물이 보이지 않는다.
// 원인: ① 떠 보이는 거점 4곳(화산·아미산·공동산·낙양)은 실루엣을 통째로
// 생략 ② 도착 시 서라운드·가림 수집을 한 프레임에 동기 실행 ③ 안전 지점
// 탐색 반경 8.5m 실패 시 막힌 자리 반환.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hubPreviewPlan, hubPreviewOpacity, HUB_PREVIEW_MAX_TRIANGLES } from "../src/game/hub-preview-plan.js";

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

test("실루엣 생략 거점 실측: 29곳 중 4곳, 전부 벽 연장 깊이 보유", () => {
  const floating = data.GEOGRAPHY.hubs
    .filter((h: any) => terrain.hubPreviewWouldFloat(h.id))
    .map((h: any) => h.id);
  assert.deepEqual(floating.sort(), ["emei", "huashan", "kongtong", "luoyang"]);
  for (const h of data.GEOGRAPHY.hubs) {
    const skirt = terrain.hubPreviewSkirtDepth(h.id);
    if (floating.includes(h.id)) assert.ok(skirt >= 6, `${h.id} 연장 깊이 ${skirt}`);
    else assert.equal(skirt, 0, `${h.id}는 기존 원반 실루엣`);
  }
});

test("전 거점 실루엣이 선다: 떠 보이는 거점은 원반 없이 벽이 지형까지 연장", () => {
  for (const h of data.GEOGRAPHY.hubs) {
    const layout = data.hubLayoutOf(h.id);
    if (!layout) continue; // Batch A 템플릿 선배치 7거점은 레이아웃 실루엣 데이터가 아직 없다
    const skirt = terrain.hubPreviewSkirtDepth(h.id);
    const plan = hubPreviewPlan(layout, { skirtDepth: skirt });
    assert.ok(plan.boxes.length > 10, `${h.id} 실루엣 건물 덩어리`);
    assert.ok(plan.triangles <= HUB_PREVIEW_MAX_TRIANGLES, `${h.id} 삼각형 예산`);
    assert.ok(plan.lanterns.length > 0, `${h.id} 밤 등롱 단서`);
    const minY = Math.min(...plan.boxes.map((b: any) => b.y - b.h / 2));
    if (skirt > 0) {
      assert.equal(plan.grounded, true, `${h.id} grounded`);
      assert.ok(minY <= -skirt + 0.01, `${h.id} 벽이 ${skirt}m 아래까지 연장 (minY ${minY})`);
      // 평평한 지면 원반(경계+24m)이 없어야 떠 보이지 않는다
      const b = layout.bounds;
      assert.ok(!plan.boxes.some((x: any) =>
        x.w === b.maxX - b.minX + 24 && x.d === b.maxZ - b.minZ + 24),
        `${h.id} 지면 원반 없음`);
    } else {
      assert.ok(minY >= -0.6, `${h.id} 기존 실루엣 밑동 유지`);
    }
  }
});

test("배선: 실루엣 생략 없음, 도착 생성은 프레임 분할", () => {
  const wild = read("../src/game/wilderness.js");
  assert.ok(!wild.includes("hubPreviewWouldFloat(h.id)) continue"),
    "떠 보이는 거점 실루엣 생략 금지");
  assert.ok(wild.includes("hubPreviewSkirtDepth(loc.id)"), "벽 연장 실루엣 사용");
  assert.ok(wild.includes("performance.now() - t0 < 8"), "서라운드 프레임 시간 예산");
  assert.ok(wild.includes("surroundJobToken"), "거점 전환 시 분할 작업 취소");
  const hub = read("../src/game/hub-chunk.js");
  assert.ok(hub.includes("buildHubSurroundings(loc, { defer: true })"),
    "도착 시 서라운드 분할 생성");
  assert.ok(hub.includes("requestAnimationFrame(deferLoadWork)"),
    "가림 수집·서라운드를 도착 프레임에서 분리");
  assert.ok(!hub.includes("\n  buildHubSurroundings(loc);"), "동기 서라운드 생성 없음");
});

test("안전 지점: 탐색 반경 확대와 전체 격자 폴백, 막힌 자리 반환 금지", () => {
  const phys = read("../src/game/physics.js");
  const fn = phys.slice(phys.indexOf("export function safeSpawnNear"));
  assert.ok(fn.includes("42, 60"), "탐색 반경 60m까지 확대");
  assert.ok(fn.includes("grid.sort"), "실패 시 거점 전체 격자 탐색");
  assert.ok(fn.includes("c.bottom != null"), "위층 충돌체 아래는 막힌 것으로 치지 않음");
});

// 2027-01-01 정정 보고: 문제를 발견한 곳은 무한·수로채(수적 나루채)였다.
// 두 곳 다 장강 나루터 거점이라 배로 접근하는데, 항해 중에는 실루엣을
// 통째로 지우고 있어 도착 순간에야 건물이 나타났다. 도착 지점도 무한은
// 남문 travelPoint, 수로채는 거점 중심이라 갑자기 건물 속이었다.
test("무한·수로채: 걸어 접근하면 실루엣이 서고, 배에서도 경계 밖은 보인다", () => {
  for (const id of ["wuhan", "surochae"]) {
    const layout = data.hubLayoutOf(id);
    assert.equal(terrain.hubPreviewWouldFloat(id), false, `${id} 실루엣 생략 거점 아님`);
    const plan = hubPreviewPlan(layout, { skirtDepth: terrain.hubPreviewSkirtDepth(id) });
    assert.ok(plan.boxes.length > 100, `${id} 실루엣 건물 덩어리 ${plan.boxes.length}`);
    assert.ok(plan.lanterns.length > 0, `${id} 밤 등롱 단서`);
  }
  // 배 위: 경계 380m 밖에서는 완전히, 90m 밖에서는 그대로, 경계에서는 사라진다
  assert.equal(hubPreviewOpacity(380, true), 1, "배에서 380m 실루엣 완전 표시");
  assert.equal(hubPreviewOpacity(90, true), 1, "배에서 경계 90m 실루엣 표시");
  assert.ok(hubPreviewOpacity(45, true) > 0 && hubPreviewOpacity(45, true) < 1,
    "경계 45m에서는 옅어지는 중");
  assert.equal(hubPreviewOpacity(0, true), 0, "경계 안에서는 배가 건물을 뚫지 않게 숨김");
  assert.equal(hubPreviewOpacity(0, false), 1, "걸어 접근하면 경계에서도 표시");
});

test("배선: 항해 중 실루엣 유지·갱신, 무한·수로채 도착은 물가", () => {
  const wild = read("../src/game/wilderness.js");
  assert.ok(!wild.includes("배 위에서는 거점 실루엣을 세우지 않는다"),
    "항해 중 실루엣 통째 삭제 금지");
  assert.ok(wild.includes("hubPreviewOpacity(rectDist, aboard)"),
    "배에서는 경계 안쪽 페이드 적용");
  const river = read("../src/game/river.js");
  assert.ok(river.includes("updateHubPreviews(); // 배에서도 목적지 실루엣"),
    "항해 중 실루엣 갱신");
  assert.ok(river.includes("wuhan: { x: -98, z: 89.6 }"), "무한 도착은 운하 물가");
  assert.ok(river.includes("surochae: { x: 82, z: 0 }"), "수로채 도착은 운하 물가");
  // 도착 지점이 건물 덩어리 안이 아닌지 레이아웃으로 확인
  for (const [id, x, z] of [["wuhan", -98, 89.6], ["surochae", 82, 0]] as const) {
    const layout = data.hubLayoutOf(id);
    const hit = (layout.elements || []).filter((e: any) =>
      ["hall", "inn_building", "den_building"].includes(e.kind) &&
      Math.abs(x - e.x) <= (e.w || 8) / 2 && Math.abs(z - e.z) <= (e.d || 6) / 2);
    assert.deepEqual(hit, [], `${id} 도착 지점이 건물 안이 아님`);
  }
});
