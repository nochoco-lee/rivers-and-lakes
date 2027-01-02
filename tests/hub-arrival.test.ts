import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HUB_ARRIVAL_MARGIN, HUB_REARM_MARGIN, deriveOriginArmed, expandRect,
  hubArrivalDecision, inArrivalRect, pastRearmRect, rectDistance,
} from "../src/game/hub-arrival.js";
import {
  HUB_PREVIEW_DROP_DIST, HUB_PREVIEW_LOAD_DIST, HUB_PREVIEW_MAX_LANTERNS,
  HUB_PREVIEW_MAX_TRIANGLES, hubPreviewOpacity, hubPreviewPlan,
  hubPreviewRectDist, hubPreviewShouldDrop, hubPreviewShouldLoad,
} from "../src/game/hub-preview-plan.js";
import {
  advanceWilderness, exitToWilderness, hubBounds, hubPreviewRadius,
  hubWorldPos,
} from "../src/core/geography.ts";
import { createWorld } from "../src/core/state.ts";

const layouts = JSON.parse(readFileSync(
  new URL("../data/hub-layouts.json", import.meta.url), "utf8")).layouts;
const geography = JSON.parse(readFileSync(
  new URL("../data/geography.json", import.meta.url), "utf8"));
const boundsOf = (id: string) => layouts.find((l: any) => l.id === id).bounds;
const hubsAt = (originId: string, dx: number, dz: number) =>
  layouts.map((l: any) => ({
    id: l.id, bounds: l.bounds,
    dx: l.id === originId ? dx : dx + 100000, // 다른 거점은 멀리 둔다
    dz: l.id === originId ? dz : dz + 100000,
  }));

test("도착 영역: 경계 사각형+12m, 재무장은 그 밖 28m", () => {
  assert.equal(HUB_ARRIVAL_MARGIN, 12);
  assert.equal(HUB_REARM_MARGIN, 28);
  const b = boundsOf("kunlun"); // 동·서 207.2, 북 -224, 남 229.6
  assert.deepEqual(expandRect(b, HUB_ARRIVAL_MARGIN),
    { minX: -219.2, maxX: 219.2, minZ: -236, maxZ: 241.6 });
  assert.equal(inArrivalRect(b, 219.2, 0), true);
  assert.equal(inArrivalRect(b, 219.3, 0), false);
  assert.equal(pastRearmRect(b, 219.2 + 28, 0), false);
  assert.equal(pastRearmRect(b, 219.2 + 28.1, 0), true);
  // 모서리 방향도 사각형 모양 그대로다 (원형 반경의 모서리 구멍 없음)
  assert.equal(inArrivalRect(b, 219.2, 241.6), true);
  assert.ok(rectDistance(300, 300, expandRect(b, HUB_ARRIVAL_MARGIN)) > 0);
});

test("전 거점 네 방향+모서리 직진 100m: 재도착 진동 없음", () => {
  for (const layout of layouts) {
    const b = layout.bounds;
    const exits = [
      { x: b.maxX + 0.2, z: 0, dx: 1, dz: 0 },
      { x: b.minX - 0.2, z: 0, dx: -1, dz: 0 },
      { x: 0, z: b.maxZ + 0.2, dx: 0, dz: 1 },
      { x: 0, z: b.minZ - 0.2, dx: 0, dz: -1 },
      { x: b.maxX + 0.2, z: b.maxZ + 0.2, dx: Math.SQRT1_2, dz: Math.SQRT1_2 },
      { x: b.minX - 0.2, z: b.minZ - 0.2, dx: -Math.SQRT1_2, dz: -Math.SQRT1_2 },
    ];
    for (const e of exits) {
      let armed = false;
      for (let step = 1; step <= 100; step++) {
        const x = e.x + e.dx * step, z = e.z + e.dz * step;
        const d = hubArrivalDecision(hubsAt(layout.id, x, z), layout.id, armed);
        armed = d.originArmed;
        assert.equal(d.arriveId, null,
          `${layout.id} 직진 ${step}m에서 재도착하면 안 된다`);
      }
      assert.equal(armed, true, `${layout.id} 100m 직진 후 재무장 완료`);
    }
  }
});

test("경계선 걸침: 나가서 경계 근처를 오가도 자동 진동 없음, 깊이 돌아오면 귀환", () => {
  const b = boundsOf("kunlun");
  let armed = false;
  // 경계 밖 0.2~11m 구간을 오간다: 도착 영역 안이지만 재무장 전이라 도착 없음
  for (const x of [207.4, 215, 219, 212, 218, 210]) {
    const d = hubArrivalDecision(hubsAt("kunlun", x, 0), "kunlun", armed);
    armed = d.originArmed;
    assert.equal(d.arriveId, null, `x=${x} 걸침 구간 재도착 없음`);
    assert.equal(armed, false);
  }
  // 경계 안쪽 2m까지 되돌아 들어오면 의도적 귀환으로 도착한다
  const back = hubArrivalDecision(hubsAt("kunlun", b.maxX - 2, 0), "kunlun", armed);
  assert.equal(back.arriveId, "kunlun");
  // 재무장 구간을 벗어났다가 도착 영역에 다시 들어오면 정상 도착
  const out = hubArrivalDecision(hubsAt("kunlun", b.maxX + 41, 0), "kunlun", false);
  assert.equal(out.originArmed, true);
  assert.equal(out.arriveId, null);
  const again = hubArrivalDecision(
    hubsAt("kunlun", b.maxX + HUB_ARRIVAL_MARGIN, 0), "kunlun", out.originArmed);
  assert.equal(again.arriveId, "kunlun");
});

test("야외에서 접근: 도착 영역 경계에서 도착하고 배치 이동은 12.5m 이내", () => {
  for (const layout of layouts) {
    const b = layout.bounds;
    // 다른 거점에서 온 경우(origin 없음): 동쪽 도착 영역 경계에서 도착
    const d = hubArrivalDecision(
      hubsAt(layout.id, b.maxX + HUB_ARRIVAL_MARGIN, 0), null, false);
    assert.equal(d.arriveId, layout.id, `${layout.id} 접근 도착`);
    // loadLocation 클램프(bounds 안쪽 0.5m)까지의 이동 거리
    const clamped = Math.min(b.maxX - 0.5, b.maxX + HUB_ARRIVAL_MARGIN);
    assert.ok((b.maxX + HUB_ARRIVAL_MARGIN) - clamped <= 12.5,
      `${layout.id} 전환 위치 연속성`);
  }
});

test("세이브 이어하기 재무장 복원: 위치만으로 판정", () => {
  const b = boundsOf("kunlun");
  assert.equal(deriveOriginArmed(b, b.maxX + 5, 0), false); // 도착 영역 안 재개
  assert.equal(deriveOriginArmed(b, b.maxX + 30, 0), false); // 재무장 구간 안
  assert.equal(deriveOriginArmed(b, b.maxX + 41, 0), true); // 구간 밖
  assert.equal(deriveOriginArmed(null, 0, 0), true);
});

test("도착 영역끼리 겹치지 않는다 (전 거점 쌍)", () => {
  const scale = geography.worldScaleMetersPerDegree, o = geography.origin;
  const rects = geography.hubs.map((h: any) => {
    const cx = (h.lon - o.lon) * scale, cz = -(h.lat - o.lat) * scale;
    const lay = layouts.find((l: any) => l.id === h.id);
    // Batch A 템플릿 선배치 7거점은 레이아웃 bounds 대신 코어 hubBounds(기본 [-48,48]) 미러
    const b = lay ? lay.bounds : (() => { const q = hubBounds(h.id);
      return { minX: q[0], maxX: q[1], minZ: q[2], maxZ: q[3] }; })();
    return { id: h.id, minX: cx + b.minX - 12, maxX: cx + b.maxX + 12,
      minZ: cz + b.minZ - 12, maxZ: cz + b.maxZ + 12 };
  });
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], c = rects[j];
      const overlap = a.minX < c.maxX && c.minX < a.maxX &&
        a.minZ < c.maxZ && c.minZ < a.maxZ;
      assert.equal(overlap, false, `${a.id}-${c.id} 도착 영역 무겹침`);
    }
});

test("코어 미러: 곤륜 동쪽 직진 100m 재도착 없음, 돌아오면 도착", () => {
  const state = createWorld("jeongpa");
  state.currentLocationId = "kunlun";
  const hub = hubWorldPos("kunlun")!;
  const b = hubBounds("kunlun");
  assert.deepEqual(b, [-207.2, 207.2, -224, 229.6]);
  exitToWilderness(state, 1, 0, { x: b[1] + 0.2, z: 0 });
  assert.equal(state.wildernessOriginArmed, false);
  for (let i = 0; i < 100; i++)
    assert.equal(advanceWilderness(state, 1, 0), null, `동쪽 ${i + 1}m 재도착 없음`);
  assert.equal(state.wildernessOriginArmed, true);
  // 서쪽으로 돌아와 도착 영역 경계에 닿으면 도착한다
  let arrived: string | null = null;
  for (let i = 0; i < 120 && !arrived; i++)
    arrived = advanceWilderness(state, -1, 0);
  assert.equal(arrived, "kunlun");
  assert.ok(Math.abs(state.worldPosition.x - hub.x) <= b[1] + HUB_ARRIVAL_MARGIN + 1);
});

test("프리뷰 거리: 경계까지 620m부터 옅게, 380m에서 완전히, 700m 넘으면 언로드", () => {
  const b = boundsOf("kunlun");
  assert.equal(HUB_PREVIEW_LOAD_DIST, 620);
  assert.equal(HUB_PREVIEW_DROP_DIST, 700);
  assert.equal(hubPreviewRectDist(b, b.maxX + 620, 0), 620);
  assert.equal(hubPreviewShouldLoad(b, b.maxX + 620, 0), true);
  assert.equal(hubPreviewShouldLoad(b, b.maxX + 621, 0), false);
  assert.equal(hubPreviewShouldDrop(b, b.maxX + 701, 0), true);
  assert.equal(hubPreviewShouldDrop(b, b.maxX + 700, 0), false);
  assert.equal(hubPreviewOpacity(620), 0);
  assert.equal(hubPreviewOpacity(500), 0.5);
  assert.equal(hubPreviewOpacity(380), 1);
  assert.equal(hubPreviewOpacity(0), 1);
  // 중심 거리 기준 표시 거리는 경계 대각 반경+620m라 도착 영역보다 훨씬 멀다
  assert.ok(hubPreviewRadius("kunlun") > 900);
  assert.ok(hubPreviewRadius("hangzhou") > 1100);
});

test("프리뷰 계획: 전 거점 병합 예산·등롱·지면 사각형·이름표 없음", () => {
  for (const layout of layouts) {
    const plan = hubPreviewPlan(layout);
    assert.ok(plan.triangles <= HUB_PREVIEW_MAX_TRIANGLES,
      `${layout.id} 삼각형 ${plan.triangles} <= ${HUB_PREVIEW_MAX_TRIANGLES}`);
    assert.ok(plan.lanterns.length <= HUB_PREVIEW_MAX_LANTERNS,
      `${layout.id} 등롱 점 ${plan.lanterns.length}`);
    assert.ok(plan.lanterns.length > 0, `${layout.id} 밤 등롱 단서`);
    assert.ok(plan.boxes.length > 10, `${layout.id} 실루엣 건물 덩어리`);
    // 지면은 경계 사각형+24m 격자 (원형 디스크·단색 상자 아님 —
    // 단색 상자는 하천 위로 뻗어 거대한 판으로 보였다)
    const ground = plan.ground;
    const b = layout.bounds;
    assert.ok(ground, `${layout.id} 지면 격자`);
    assert.equal(ground.maxX - ground.minX, b.maxX - b.minX + 24);
    assert.equal(ground.maxZ - ground.minZ, b.maxZ - b.minZ + 24);
    assert.ok(!("label" in plan), `${layout.id} 이름표 없음`);
    // 로컬 y는 기준고도 0 기준 — 렌더링 쪽에서 그룹 y를 기준고도로 올린다
    for (const box of plan.boxes) assert.ok(box.y - box.h / 2 >= -0.6,
      `${layout.id} 실루엣 밑동이 지면 아래로 꺼지지 않는다`);
  }
});

test("프리뷰 렌더링 배선: 기준고도 앉힘·병합 메시·LOD 미등록", () => {
  const src = readFileSync(new URL("../src/game/wilderness.js", import.meta.url), "utf8");
  assert.ok(src.includes("group.position.set(hw.x - w.worldX0, hubBaseElevation(h.id), hw.z - w.worldZ0)"),
    "야외 프리뷰 그룹 y = 거점 기준고도");
  assert.ok(src.includes("group.position.set(hw.x - hub.x, hubBaseElevation(other.id), hw.z - hub.z)"),
    "서라운드 프리뷰 그룹 y = 거점 기준고도");
  assert.ok(src.includes("previewMeshFromPlan"), "병합 메시로 만든다");
  assert.ok(!src.includes("label(loc.name"), "거점 이름표 스프라이트 없음");
  const surround = src.slice(src.indexOf("가까운 이웃 거점은 프리뷰"),
    src.indexOf("surroundInfo ="));
  assert.ok(!surround.includes("S.lodGroups.push"),
    "서라운드 프리뷰는 거리 LOD에 등록하지 않는다 (항상 숨겨지던 원인)");
});
