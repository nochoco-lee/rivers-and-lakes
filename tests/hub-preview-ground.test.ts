// tests/hub-preview-ground.test.ts — 실루엣 지면판이 물 위로 뻗는 문제 (2027-01-02)
// 보고: 무한 서쪽 314m(x=9060.0, z=2429.9) 물가에 연두색 거대한 판.
// 원인: 실루엣 지면이 경계+24m 단색 상자 한 장이라, 경계 12m 밖 하천
// 수면 0.8m 위로 기준고도 1.3m 지면판이 그대로 뻗었다. 주인공 기울어짐은
// 하천 안 수영·첨벙 자세로, 지면판에는 충돌체가 없어 별개다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  hubPreviewPlan, hubPreviewGroundOpacity, hubPreviewOpacity,
  HUB_PREVIEW_MAX_TRIANGLES,
} from "../src/game/hub-preview-plan.js";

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
const planOf = (id: string) => {
  const w = data.hubWorldPos(id), base = terrain.hubBaseElevation(id);
  return hubPreviewPlan(data.hubLayoutOf(id), {
    skirtDepth: terrain.hubPreviewSkirtDepth(id),
    groundSampleAt: (x: number, z: number) =>
      terrain.wildTerrainHeight(w.x + x, w.z + z) - base,
  });
};

test("무한 서쪽 보고 좌표: 지면 셀은 비어 있고 가까이에서는 지면만 사라진다", () => {
  const plan = planOf("wuhan");
  const g = plan.ground;
  assert.ok(g, "지면 격자 존재");
  // 보고 좌표의 거점 로컬 위치는 경계 서쪽 12m 밖, 지면 격자 가장자리다.
  const w = data.hubWorldPos("wuhan");
  const px = 9060.0 - w.x, pz = 2429.9 - w.z;
  const i = Math.floor((px - g.minX) / (g.maxX - g.minX) * g.cols);
  const j = Math.floor((pz - g.minZ) / (g.maxZ - g.minZ) * g.rows);
  assert.equal(g.omit[j * g.cols + i], true,
    "하천 바닥 셀은 비워져 지면판이 수면 위로 뻗지 않음");
  // 경계 12m에서는 지면만 투명하고 건물 실루엣은 그대로 보인다.
  assert.equal(hubPreviewGroundOpacity(12), 0, "근거리 지면 투명");
  assert.equal(hubPreviewOpacity(12), 1, "근거리 건물 실루엣 유지");
  assert.equal(hubPreviewGroundOpacity(180), 1, "원거리 지면 표시");
  assert.ok(hubPreviewGroundOpacity(120) > 0 && hubPreviewGroundOpacity(120) < 1,
    "중간 거리에서는 옅어지는 중");
});

test("전 거점 전수: 지면 셀은 저지·물가를 덮지 않고 삼각형 예산 안", () => {
  for (const h of data.GEOGRAPHY.hubs) {
    if (!data.hubLayoutOf(h.id)) continue; // Batch A 템플릿 선배치 7거점은 레이아웃 프리뷰 계획 전
    const plan = planOf(h.id);
    assert.ok(plan.triangles <= HUB_PREVIEW_MAX_TRIANGLES,
      `${h.id} 삼각형 예산 ${plan.triangles}`);
    if (terrain.hubPreviewSkirtDepth(h.id) > 0) {
      assert.equal(plan.ground, null, `${h.id} 벽 연장 거점은 지면 격자 없음`);
      continue;
    }
    const g = plan.ground;
    assert.ok(g, `${h.id} 지면 격자 존재`);
    for (let j = 0; j < g.rows; j++)
      for (let i = 0; i < g.cols; i++) {
        if (g.omit[j * g.cols + i]) continue;
        const corners = [j * (g.cols + 1) + i, j * (g.cols + 1) + i + 1,
          (j + 1) * (g.cols + 1) + i, (j + 1) * (g.cols + 1) + i + 1];
        for (const k of corners)
          assert.ok(g.heights[k] >= -0.75,
            `${h.id} 지면 셀이 기준고도보다 ${(-g.heights[k]).toFixed(2)}m 낮은 곳을 덮음`);
      }
  }
});

test("배선: 지형 표본으로 지면 격자 생성, 지면만 근거리 페이드", () => {
  const wild = read("../src/game/wilderness.js");
  assert.ok(wild.includes("groundSampleAt"), "실제 지형 표본 전달");
  assert.ok(wild.includes("hubPreviewGroundOpacity(rectDist, aboard)"),
    "지면 근거리 페이드 적용");
  assert.ok(!wild.includes("w: 96, h: 0.5, d: 96"),
    "폴백 단색 지면 상자 없음");
});
