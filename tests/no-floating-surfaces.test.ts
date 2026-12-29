// 공중 부유 바닥 회귀 테스트 (2026-12-29 사용자 지시 [#836])
// "무당파 연무광장 위에 돌판이 공중에 떠 있다" — 고가 도로·건물·연무장·소품·풀 포기가
// 지지 테라스 없이 허공에 뜨는 일이 다시 없도록 29개 거점 레이아웃 데이터를 전수 검사한다.
//
// 규칙:
//   · 테라스 윗면 높이 = h + 0.14 (hub-layout.js 의 terrace 빌더: 받침 h + 윗판 0.14)
//   · 고가 도로(y > 0.1)는 네 변을 0.05m 안쪽으로 들인 네 모서리·중심·네 변 중점이 모두
//     도로 높이와 ±0.35m 안의 테라스 윗면 위에 있어야 한다 (테라스 밖으로 넘침 금지).
//   · 같은 높이(baseY > 0.1)의 건물·연무장은 중심과 네 모서리(회전 반영), 문·담장·소품은
//     중심이 지지 테라스 위에 있어야 한다.
//   · 경사로(ramp)는 slope(완충 비탈)를 빼고 양 끝 높이(h0=min 쪽, h1=max 쪽)가 인접
//     지면(0)·테라스 윗면·다른 경사로 높이와 ±0.35m 로 맞물려야 한다.
//   · 길 가장자리 풀 포기(ground-detail.js roadDetailPoints)도 고가 도로 높이 그대로 놓이므로
//     지지 테라스 안에 드는 것만 남아야 한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roadDetailPoints } from "../src/game/ground-detail.js";

const rawJson = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const data = JSON.parse(rawJson);
const layouts: any[] = data.layouts;

const TOP_TOL = 0.35; // 도로 y·건물 baseY 와 테라스 윗면(h+0.14) 허용 오차 (m)
const INSET = 0.05;   // 도로 모서리·변 중점 표본을 안쪽으로 들이는 거리 (m)
const EPS = 1e-6;

type Terrace = { x: number; z: number; w: number; d: number; top: number };

function terracesOf(layout: any): Terrace[] {
  return (layout.elements || []).filter((e: any) => e.kind === "terrace").map((e: any) => ({
    x: e.x, z: e.z, w: e.w, d: e.d, top: (e.h || 0) + 0.14,
  }));
}
function onTerrace(ts: Terrace[], x: number, z: number, y: number) {
  return ts.some((t) => Math.abs(t.top - y) <= TOP_TOL + EPS &&
    Math.abs(x - t.x) <= t.w / 2 + EPS && Math.abs(z - t.z) <= t.d / 2 + EPS);
}

test("공중 부유 바닥 없음: 29개 거점의 모든 고가 도로가 지지 테라스 위에 있다", () => {
  assert.equal(layouts.length, 29, "거점 29곳");
  let roads = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    const all = layout.roads || [];
    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      const y = r.y ?? 0;
      if (y <= 0.1) continue; // 평지 길은 지면 위
      roads++;
      const x0 = r.x - r.w / 2 + INSET, x1 = r.x + r.w / 2 - INSET;
      const z0 = r.z - r.d / 2 + INSET, z1 = r.z + r.d / 2 - INSET;
      const pts: [string, number, number][] = [
        ["NW", x0, z0], ["NE", x1, z0], ["SW", x0, z1], ["SE", x1, z1],
        ["C", r.x, r.z], ["N", r.x, z0], ["S", r.x, z1], ["W", x0, r.z], ["E", x1, r.z],
      ];
      for (const [name, x, z] of pts)
        if (!onTerrace(ts, x, z, y))
          bad.push(`${layout.id} road[${i}] (${r.x},${r.z},${r.w}x${r.d},y=${y}) ${name} (${x.toFixed(2)},${z.toFixed(2)}) 지지 테라스 없음`);
    }
  }
  assert.ok(roads >= 50, `고가 도로 ${roads}개`);
  assert.deepEqual(bad, [], `고가 도로 공중 부유·테라스 넘침 ${bad.length}건`);
});

test("공중 부유 없음: 고가 건물·연무장·문·담장·소품이 지지 테라스 위에 있다", () => {
  let halls = 0, arenas = 0, gates = 0, props = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    for (const e of layout.elements || []) {
      const by = e.baseY || 0;
      if (by <= 0.1) continue;
      if (["terrace", "ramp", "peak"].includes(e.kind)) continue;
      if (e.kind === "hall" || e.kind === "arena") {
        if (e.kind === "hall") halls++; else arenas++;
        const rot = e.rotationY || 0;
        const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
        const ew = e.w * c + e.d * s, ed = e.w * s + e.d * c;
        const pts: [string, number, number][] = [
          ["중심", e.x, e.z],
          ["NW", e.x - ew / 2, e.z - ed / 2], ["NE", e.x + ew / 2, e.z - ed / 2],
          ["SW", e.x - ew / 2, e.z + ed / 2], ["SE", e.x + ew / 2, e.z + ed / 2],
        ];
        for (const [name, x, z] of pts)
          if (!onTerrace(ts, x, z, by))
            bad.push(`${layout.id} ${e.kind} ${e.sign ?? ""} (${e.x},${e.z},${e.w}x${e.d},${by}) ${name} (${x.toFixed(2)},${z.toFixed(2)}) 지지 테라스 없음`);
      } else {
        // gate·fence·wall 등 수직 구조물은 중심만 확인 (테라스 가장자리에 서는 문 포함)
        if (e.kind === "gate") gates++;
        if (!onTerrace(ts, e.x, e.z, by))
          bad.push(`${layout.id} ${e.kind} (${e.x},${e.z},baseY=${by}) 지지 테라스 없음`);
      }
    }
    for (const p of layout.props || []) {
      const by = p.baseY || 0;
      if (by <= 0.1) continue;
      props++;
      if (!onTerrace(ts, p.x, p.z, by))
        bad.push(`${layout.id} prop ${p.kind} (${p.x},${p.z},baseY=${by}) 지지 테라스 없음`);
    }
  }
  assert.ok(halls >= 140, `고가 건물 ${halls}채`);
  assert.ok(arenas >= 6, `고가 연무장 ${arenas}개`);
  assert.ok(gates >= 5, `고가 문 ${gates}개`);
  assert.ok(props >= 500, `고가 소품 ${props}개`);
  assert.deepEqual(bad, [], `고가 구조물·소품 공중 부유 ${bad.length}건`);
});

test("경사로 맞물림: 고체 경사로(slope 제외) 양 끝 높이가 인접 지면·테라스·경사로와 통한다", () => {
  let ramps = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    const rs = (layout.elements || []).filter((e: any) => e.kind === "ramp");
    const supportAt = (x: number, z: number, self: any) => {
      let g = 0; // 평지 지면 높이 0
      for (const t of ts)
        if (Math.abs(x - t.x) <= t.w / 2 + EPS && Math.abs(z - t.z) <= t.d / 2 + EPS) g = Math.max(g, t.top);
      for (const r of rs) {
        if (r === self) continue;
        const rx0 = r.x - r.w / 2, rx1 = r.x + r.w / 2, rz0 = r.z - r.d / 2, rz1 = r.z + r.d / 2;
        if (x < rx0 - EPS || x > rx1 + EPS || z < rz0 - EPS || z > rz1 + EPS) continue;
        const t = r.axis === "z" ? (z - rz0) / Math.max(0.001, rz1 - rz0) : (x - rx0) / Math.max(0.001, rx1 - rx0);
        g = Math.max(g, r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t)));
      }
      return g;
    };
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i];
      if (r.surface === "slope") continue; // 테라스 옆면 완충 비탈(마교 본산): 바깥 끝이 계단식으로 떨어짐
      ramps++;
      const axis = r.axis || "z";
      const ends: [string, number, number, number][] = axis === "z"
        ? [["minZ", r.x, r.z - r.d / 2, r.h0], ["maxZ", r.x, r.z + r.d / 2, r.h1]]
        : [["minX", r.x - r.w / 2, r.z, r.h0], ["maxX", r.x + r.w / 2, r.z, r.h1]];
      for (const [name, x, z, h] of ends) {
        const g = supportAt(x, z, r);
        if (Math.abs(g - h) > TOP_TOL + EPS)
          bad.push(`${layout.id} ramp[${i}] ${r.surface ?? "path"} ${axis} ${name} (${x.toFixed(1)},${z.toFixed(1)}) 높이 ${h} ≠ 인접 지형 ${g.toFixed(2)}`);
      }
    }
  }
  assert.ok(ramps >= 25, `고체 경사로 ${ramps}개`);
  assert.deepEqual(bad, [], `경사로 끝 높이 불일치 ${bad.length}건`);
});

test("공중 부유 풀 없음: 고가 도로 가장자리 풀 포기·낙엽·물웅덩이가 지지 테라스 위에만 놓인다", () => {
  let elevated = 0, wudangTufts = 0;
  const bad: string[] = [];
  for (const layout of layouts) {
    const ts = terracesOf(layout);
    const { tufts, leaves, puddles } = roadDetailPoints(layout);
    if (layout.id === "wudang") wudangTufts = tufts.filter((p: number[]) => (p[2] || 0) > 0.1).length;
    for (const [kind, arr] of [["tuft", tufts], ["leaf", leaves], ["puddle", puddles]] as [string, number[][]][]) {
      for (const [x, z, y] of arr) {
        if ((y || 0) <= 0.1) continue;
        elevated++;
        if (!onTerrace(ts, x, z, y))
          bad.push(`${layout.id} ${kind} (${x.toFixed(2)},${z.toFixed(2)},y=${y}) 지지 테라스 밖`);
      }
    }
  }
  assert.ok(elevated >= 1000, `고가 도로 바닥 디테일 ${elevated}개`);
  assert.ok(wudangTufts > 50, `무당 고가 도로 풀 포기 ${wudangTufts}개`);
  assert.deepEqual(bad, [], `공중 부유 풀·낙엽·물웅덩이 ${bad.length}건`);
});
