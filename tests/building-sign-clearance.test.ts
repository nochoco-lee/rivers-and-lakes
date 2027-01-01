// 열린 건물 문기둥·가로 현판 관통 수정 검증 (2026-12-31, 사용자 지적 #5605 "간판을 아직 가리는거 안보여?")
//
//  · 문기둥 상단은 가로 현판 아랫변 아래에서 끝난다 (붉은 문기둥 2개가 현판 글자를 세로로 꿰뚫지 않는다).
//  · 현판(받침 널·글씨 면) 앞면 z 는 벽·인방 앞면(d/2)과 문기둥 앞면(d/2+0.27)보다 앞에 선다.
//  · 문 앞 등롱·매단 기둥, 세로 간판도 현판과 겹치지 않는다.
//  · 여러 치수(w=6,8,10,18,28 · h=3.2,3.4,4.0,5.0,5.52 · pagoda)와 전 29거점 열린 건물 999채 전수.
//  · 낙양 건물 변주(gable-shop 등롱 팔 등)도 열린 건물 현판 앞을 가리지 않는다.
//  · hub-templates.js 가 sign-clearance.js 수치를 실제로 쓰고, 소스에 ?v= 하드코딩이 없다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  openHallWallHeight, openHallSignLayout, SIGN_BACKING_D, SIGN_BACKING_H, SIGN_PLANE_H, SIGN_BACKING_OFF, SIGN_PLANE_OFF,
  PILLAR_R, PILLAR_OFF_Z, PILLAR_TOP_CLEAR, LAMP_CLEAR, VBOARD_W,
} from "../src/game/sign-clearance.js";
import { luoyangBuildingPlan, luoyangBuildingPart, gableLanternX, DOUBLE_EAVE_SIGN_DROP, luoyangSignDrop, luoyangVariantOf } from "../src/game/luoyang-buildings.js";

const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const layouts: any[] = data.layouts;
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const EPS = 1e-9;

function checkLayout(L: any, label: string) {
  // 1) 문기둥 상단 < 현판 아랫변 (최소 여유 PILLAR_TOP_CLEAR)
  assert.ok(L.pillarTopY < L.signBottom - EPS, `${label}: 문기둥 상단 ${L.pillarTopY} < 현판 아랫변 ${L.signBottom}`);
  assert.ok(L.signBottom - L.pillarTopY >= PILLAR_TOP_CLEAR - EPS,
    `${label}: 문기둥·현판 여유 ${(L.signBottom - L.pillarTopY).toFixed(3)} ≥ ${PILLAR_TOP_CLEAR}`);
  // 2) 현판 앞면 z > 벽·인방 앞면 z, 문기둥 앞면 z (받침 널·글씨 면 둘 다)
  assert.ok(L.signPlaneZ > L.pillarFrontZ + EPS, `${label}: 글씨 면 z ${L.signPlaneZ} > 문기둥 앞면 ${L.pillarFrontZ}`);
  assert.ok(L.signBackFrontZ > L.pillarFrontZ + EPS, `${label}: 받침 앞면 z ${L.signBackFrontZ} > 문기둥 앞면 ${L.pillarFrontZ}`);
  assert.ok(L.signPlaneZ > L.wallFrontZ + EPS && L.signPlaneZ > L.lintelFrontZ + EPS, `${label}: 현판 > 벽·인방 앞면`);
  assert.ok(L.signBackFrontZ > L.wallFrontZ + EPS, `${label}: 받침 > 벽 앞면`);
  // 3) 등롱·매단 기둥도 현판 아랫변 아래
  assert.ok(L.lampTopY <= L.signBottom - LAMP_CLEAR + EPS, `${label}: 등롱 윗변 ${L.lampTopY} ≤ 현판 아랫변 ${L.signBottom} - ${LAMP_CLEAR}`);
  assert.ok(L.lampPostTopY <= L.signBottom - LAMP_CLEAR + EPS, `${label}: 매단 기둥 꼭대기 ${L.lampPostTopY} ≤ 현판 아랫변 - ${LAMP_CLEAR}`);
  assert.ok(L.lampPostH >= 0.08 - EPS, `${label}: 매단 기둥 길이 ${L.lampPostH}`);
  // 4) 현판은 뒤집히지 않았고(윗변 > 아랫변) 세로 간판은 현판 오른쪽 바깥
  assert.ok(L.signTop > L.signBottom + EPS, `${label}: 현판 높이`);
  assert.ok(L.vboardLeftX >= L.signW / 2 + EPS, `${label}: 세로 간판 왼변 ${L.vboardLeftX} ≥ 현판 반폭 ${L.signW / 2}`);
}

test("열린 건물 현판·문기둥 여유: 다양한 치수(w=6,8,10,18,28 · h=3.2~5.52 · pagoda)에서 관통 0", () => {
  const dims = [6, 8, 10, 18, 28];
  const heights = [3.2, 3.4, 4.0, 5.0, 5.52];
  const depths = [6, 7, 8, 12, 22.4];
  let n = 0;
  for (const w of dims) for (const h of heights) for (const d of depths) {
    const L = openHallSignLayout(w, d, openHallWallHeight(h, false));
    checkLayout(L, `w=${w} h=${h} d=${d}`);
    // 문기둥은 현판 폭 안에 있다 — 가로로 비켜서 가림을 피하는 게 아니라 세로로 끝나서 피해야 한다
    assert.ok(L.pillarX + L.pillarR < L.signW / 2, `w=${w}: 문기둥 x ${L.pillarX} 가 현판 반폭 ${L.signW / 2} 안`);
    n++;
  }
  assert.ok(n >= 100, `치수 조합 ${n}`);
  // 랜드마크 탑(pagoda): 1층 외벽 높이 hWall 로 계산 — 높은 탑에서도 문기둥은 현판 아래에서 끝난다
  for (const [w, d, h] of [[26, 20, 22], [18, 18, 28], [30, 24, 26]] as const) {
    const hWall = openHallWallHeight(h, true);
    assert.ok(hWall >= 4.6 && hWall <= 6.2, `탑 1층 외벽 ${hWall}`);
    checkLayout(openHallSignLayout(w, d, hWall), `pagoda w=${w} h=${h}`);
  }
  // 치수 상수 계약: 현판 받침은 문기둥 앞면(d/2+0.14+0.13=0.27)보다 앞, 글씨 면은 그보다 더 앞
  assert.equal(PILLAR_OFF_Z + PILLAR_R, 0.27);
  assert.ok(SIGN_BACKING_OFF + SIGN_BACKING_D / 2 > PILLAR_OFF_Z + PILLAR_R);
  assert.ok(SIGN_PLANE_OFF > PILLAR_OFF_Z + PILLAR_R);
  assert.ok(SIGN_PLANE_OFF > SIGN_BACKING_OFF + SIGN_BACKING_D / 2, "글씨 면은 받침 앞면보다 앞");
  assert.ok(SIGN_BACKING_H > SIGN_PLANE_H, "글씨 면은 받침 널 안에 든다");
  assert.equal(VBOARD_W, 0.46);
});

test("전 29거점 열린 건물 전수: 문기둥 상단 < 현판 아랫변 · 현판 앞면 > 문기둥/벽/인방 앞면", () => {
  assert.equal(layouts.length, 29);
  let open = 0, minGap = Infinity, maxPillar = 0, minZMargin = Infinity;
  for (const layout of layouts) {
    for (const el of layout.elements || []) {
      if (el.kind !== "hall") continue;
      const isOpen = el.open ?? !!el.sign;
      if (!isOpen) continue;
      const w = el.w || 8, d = el.d || 6, h = el.h || 3.4;
      const hWall = openHallWallHeight(h, !!el.landmark);
      const L = openHallSignLayout(w, d, hWall);
      checkLayout(L, `${layout.id}/${el.sign || "?"}(${w}x${d}x${h})`);
      open++;
      minGap = Math.min(minGap, L.signBottom - L.pillarTopY);
      maxPillar = Math.max(maxPillar, L.pillarTopY);
      minZMargin = Math.min(minZMargin, L.signPlaneZ - L.pillarFrontZ);
    }
  }
  assert.ok(open >= 900, `열린 건물 ${open}채`);
  assert.ok(minGap >= PILLAR_TOP_CLEAR - EPS, `최소 여유 ${minGap.toFixed(3)}m`);
  assert.ok(maxPillar <= 2.42 + EPS, `문기둥 최대 높이 ${maxPillar.toFixed(3)}m`);
  assert.ok(minZMargin >= 0.09 - EPS, `현판-문기둥 앞면 z 여유 ${minZMargin.toFixed(3)}m`);
});

test("낙양 건물 변주: gable-shop 등롱 팔·닫힌 현판이 열린 현판을 가리지 않는다", () => {
  const ly: any = layouts.find((l) => l.id === "luoyang");
  const bp = luoyangBuildingPlan(ly);
  // gable-shop 등롱은 가로 현판 반폭 바깥(±(signHalf+0.5)) — 팔 두께 0.08/2 이내도 현판 밖
  for (const b of bp.buildings) {
    const signHalf = Math.min(b.w * 0.72, 4.6) / 2;
    const lampX = gableLanternX(b.w);
    assert.ok(lampX - 0.04 > signHalf, `gable-shop ${b.sign || b.key}: 등롱 x ${lampX} > 현판 반폭 ${signHalf}`);
    assert.ok(lampX < b.w / 2 - 0.2, `gable-shop ${b.sign || b.key}: 등롱이 건물 폭 안`);
  }
  // 생성 정점 전수: 열린 건물의 가로 현판 앞 부피(±현판 반폭, 현판 높이, 벽 앞 d/2~d/2+0.6)에 장식 정점 0
  const g = luoyangBuildingPart(bp);
  const pos = g.part.pos;
  const hits: string[] = [];
  for (const b of bp.buildings) {
    if (!b.open || !b.sign) continue;
    const signHalf = Math.min(b.w * 0.72, 4.6) / 2;
    const signBottom = b.h - 0.98, signTop = b.h - 0.06;
    const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
    for (let i = 0; i < pos.length; i += 3) {
      const dx = pos[i] - b.x, dz = pos[i + 2] - b.z;
      const lx = dx * co - dz * si, lz = dx * si + dz * co, y = pos[i + 1] - b.baseY;
      if (Math.abs(lx) <= signHalf && y > signBottom + 0.005 && y < signTop - 0.005 && lz >= b.d / 2 + 0.02 && lz <= b.d / 2 + 0.6)
        hits.push(`${b.sign}(${b.variant}) lx=${lx.toFixed(2)} y=${y.toFixed(2)} lz=${lz.toFixed(2)}`);
    }
  }
  assert.deepEqual(hits.slice(0, 5), [], `열린 현판 앞 장식 정점 ${hits.length}건`);
});

test("hub-templates.js 가 sign-clearance.js 수치를 쓰고 소스에 ?v= 하드코딩 0건", () => {
  const tpl = src("hub-templates.js");
  assert.match(tpl, /import \{[^}]*openHallSignLayout[^}]*\} from "\.\/sign-clearance\.js";/);
  assert.match(tpl, /const L = openHallSignLayout\(w, d, hWall, \{ signDrop: opts\.signDrop \|\| 0 \}\);/);
  assert.match(tpl, /const hWall = openHallWallHeight\(h, pagoda\);/);
  assert.match(tpl, /const doorPillarH = L\.pillarH;/);
  assert.match(tpl, /board\.position\.set\(0, L\.signY, L\.signPlaneZ\)/);
  assert.match(tpl, /box\(L\.signW \+ 0\.16, SIGN_BACKING_H, SIGN_BACKING_D, DARK, 0, L\.signY, L\.signBackZ, signGroup\)/);
  // 예전 관통 수식·뒤묻힘 z 가 남아 있지 않다
  assert.equal(/Math\.max\(1\.6, hWall - 0\.5\)/.test(tpl), false, "옛 문기둥 높이 수식 제거");
  assert.equal(/board\.position\.set\(0, hWall - 0\.52, d \/ 2 \+ 0\.22\)/.test(tpl), false, "옛 현판 z 제거");
  // 문기둥 충돌체는 그대로 (기둥 충돌 안전)
  assert.match(tpl, /colLocal\(side \* L\.pillarX, L\.pillarZ, 0\.3, 0\.3, hWall\);/);
  // 실내 진입 시 간판 묶음 통째 숨김 유지
  assert.match(tpl, /signGroup\.userData\.buildingSign = true/);
  for (const name of ["hub-templates.js", "sign-clearance.js", "luoyang-buildings.js"]) {
    assert.equal(/\?v=/.test(src(name)), false, `${name}: ?v= 하드코딩 0`);
  }
});

// ── 2027-01-01 사용자 제보: 명당주루 현판이 '명낭수두' 로 읽힘 ──────────────────────────
// 원인은 캔버스 글자(전부 정상)가 아니라 겹처마(double-eave) 장식이었다.
//  · 앞 주랑 들보(h-0.42~h-0.22, z=d/2+1.12)가 현판 글씨 잉크(h-0.725~h-0.28) 윗부분을 정면으로 가로지르고,
//  · 아래 겹처마 띠 끝 아랫면(h-0.36)이 글씨 윗획(h-0.28)보다 낮아 낮은 카메라에서 윗획을 덮었다.
// 수정: 들보는 현판 좌우 바깥(|lx| ≥ max(현판 반폭+0.5, PILLAR_MIN_X))만 잇고, 겹처마 띠는 끝 아랫면
// h-0.212 로 올리고, 열린 겹처마 건물의 현판은 signDrop 0.35 만큼 내린다(글씨 윗획 h-0.63).
type V3 = [number, number, number];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function segBox(p: V3, q: V3, lo: V3, hi: V3): boolean { // 축 정렬 상자 vs 선분 (슬랩)
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-12) { if (p[k] < lo[k] || p[k] > hi[k]) return false; continue; }
    let a = (lo[k] - p[k]) / d, b = (hi[k] - p[k]) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}
function triHitsBox(t: [V3, V3, V3], lo: V3, hi: V3): boolean {
  const c: V3 = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3, (t[0][2] + t[1][2] + t[2][2]) / 3];
  if (c[0] >= lo[0] && c[0] <= hi[0] && c[1] >= lo[1] && c[1] <= hi[1] && c[2] >= lo[2] && c[2] <= hi[2]) return true;
  for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3];
    if (segBox(a, b, lo, hi)) return true;
    const m: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    if (segBox(m, c, lo, hi)) return true;
  }
  return false;
}
function rayTri(o: V3, d: V3, a: V3, b: V3, c: V3): number { // Möller–Trumbore, 없으면 -1
  const e1 = sub3(b, a), e2 = sub3(c, a), pv = cross3(d, e2), det = dot3(e1, pv);
  if (Math.abs(det) < 1e-10) return -1;
  const inv = 1 / det, tv = sub3(o, a), u = dot3(tv, pv) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return -1;
  const qv = cross3(tv, e1), v = dot3(d, qv) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return -1;
  const t = dot3(e2, qv) * inv;
  return t > 1e-4 ? t : -1;
}

test("낙양 겹처마 열린 건물 13채: 현판을 내려 달고 처마·들보가 글씨를 가리지 않는다 (명당주루)", () => {
  const ly: any = layouts.find((l) => l.id === "luoyang");
  const bp = luoyangBuildingPlan(ly);
  const deOpen = bp.buildings.filter((b: any) => b.variant === "double-eave" && b.open && b.sign);
  assert.equal(deOpen.length, 13, "열린 겹처마 건물 13채");
  assert.ok(deOpen.some((b: any) => b.sign === "명당주루"), "명당주루 포함");
  // 1) 건설 시점 조회: 겹처마 열린 hall 원소에만 signDrop 이 붙고 나머지는 0
  let dropped = 0;
  for (const el of ly.elements || []) {
    if (el.kind !== "hall") continue;
    const v = luoyangVariantOf(ly, el);
    const open = el.open ?? !!el.sign;
    const d = luoyangSignDrop(ly, el);
    if (v === "double-eave" && open && el.sign) { assert.equal(d, DOUBLE_EAVE_SIGN_DROP, `${el.sign}: 겹처마 현판 내림`); dropped++; }
    else assert.equal(d, 0, `${el.sign || el.x + "," + el.z}(${v}): 현판 내림 0`);
  }
  assert.equal(dropped, 13);
  assert.equal(luoyangSignDrop({ id: "shaolin", elements: [] }, { kind: "hall", sign: "명당주루" }), 0, "다른 거점 0");
  assert.equal(luoyangVariantOf({ id: "shaolin", elements: [] }, { kind: "hall" }), null);
  // 2) signDrop 이 문기둥·등롱 여유(기존 checkLayout)를 깨지 않는다 — 현판 아랫변은 여전히 등롱·문기둥 위
  for (const b of deOpen) {
    const L = openHallSignLayout(b.w, b.d, b.h, { signDrop: DOUBLE_EAVE_SIGN_DROP });
    checkLayout(L, `겹처마 ${b.sign}(${b.w}x${b.d}x${b.h})`);
    assert.ok(L.signBottom >= 2.9, `${b.sign}: 현판 아랫변 ${L.signBottom.toFixed(2)} ≥ 2.9 (문·등롱 위)`);
    assert.equal(L.signDrop, DOUBLE_EAVE_SIGN_DROP);
  }
  // 3) 장식 지오메트리(삼각형) — 글씨 잉크 앞 부피 교차 0, 대표 카메라 시선 뚫림
  const g = luoyangBuildingPart(bp);
  const pos = g.part.pos, idx = g.part.idx;
  // 현판 글씨 잉크 세로 범위(캔버스 640×176·104px 굵은 글씨 middle 실측: asc 56.8px, desc 41.2px / 176px = 0.8m)
  const INK_TOP_OFF = 0.16, INK_BOTTOM_OFF = 0.605; // 글씨 면 윗변에서 아래로 잰 거리(m)
  const SIGN_PLANE_H = 0.8;
  // 대표 카메라: [이름, pitchDeg, dist, 현판 면에서 플레이어까지 수평 거리, 좌우 오프셋]
  // pitch 50° 이상으로 내려다보는 것은 기본 지붕 처마도 같은 방식으로 벽을 덮는 각도라 범위 밖(게임 기본 24°·최대 71°는 지붕 위 내려다보기).
  const cams: [string, number, number, number, number][] = [
    ["기본 24°·9.5", 24, 9.5, 3.44, 0], ["멀리 24°·9.5", 24, 9.5, 12, 0], ["근접 22°·7", 22, 7, 3.44, 0],
    ["정면 10°·11", 10, 11, 3.44, 0], ["수평 0°·9.5", 0, 9.5, 1.0, 0], ["비스듬 24°·9.5", 24, 9.5, 3.44, 2.3],
    ["위 40°·9.5", 40, 9.5, 3.44, 0], ["위 45°·9.5", 45, 9.5, 2.0, 0], ["올려다보기 -25°·9.5", -25, 9.5, 3.44, 0],
  ];
  const boxHits: string[] = [], rayHits: string[] = [];
  let checked = 0;
  for (const b of deOpen) {
    const drop = DOUBLE_EAVE_SIGN_DROP;
    const signHalf = Math.min(b.w * 0.72, 4.6) / 2;
    const signPlaneZ = b.d / 2 + 0.36;
    const signTopPlaneY = b.h - 0.52 - drop + SIGN_PLANE_H / 2; // 글씨 면 윗변
    const inkTop = signTopPlaneY - INK_TOP_OFF, inkBot = signTopPlaneY - INK_BOTTOM_OFF;
    const co = Math.round(Math.cos(b.rot)), si = Math.round(Math.sin(b.rot));
    // 건물 로컬 좌표로 옮긴 장식 삼각형 전부
    const tris: [V3, V3, V3][] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const t = [0, 1, 2].map((k) => {
        const v = idx[i + k] * 3;
        const dx = pos[v] - b.x, dz = pos[v + 2] - b.z, y = pos[v + 1] - b.baseY;
        return [(dx * co - dz * si), y, (dx * si + dz * co)] as V3;
      }) as [V3, V3, V3];
      const maxZ = Math.max(t[0][2], t[1][2], t[2][2]);
      if (maxZ < b.d / 2 - 0.01) continue; // 건물 뒤·옆·실내 장식 제외
      const maxX = Math.max(Math.abs(t[0][0]), Math.abs(t[1][0]), Math.abs(t[2][0]));
      if (maxX > b.w / 2 + 2) continue;
      tris.push(t);
    }
    assert.ok(tris.length > 100, `${b.sign}: 앞쪽 장식 삼각형 ${tris.length}`);
    // (a) 글씨 잉크 앞 부피(|lx|≤반폭, 잉크 높이, 현판 면~2.2m 앞) 교차 0
    const lo: V3 = [-signHalf - 0.05, inkBot, signPlaneZ - 0.001];
    const hi: V3 = [signHalf + 0.05, inkTop, b.d / 2 + 2.2];
    for (const t of tris) {
      if (triHitsBox(t, lo, hi)) boxHits.push(`${b.sign} lx=${t[0][0].toFixed(2)} y=${t[0][1].toFixed(2)} lz=${t[0][2].toFixed(2)}`);
    }
    // (b) 카메라 시선: 글씨 잉크 상·중·하단 × 좌·중·우 에 장식 삼각형이 닿지 않는다
    for (const [cname, pitchDeg, dist, gap, offX] of cams) {
      const pr = pitchDeg * Math.PI / 180;
      const camY = pr >= 0 ? 1.7 + Math.sin(pr) * dist : Math.max(0.72, 1.7 - Math.sin(-pr) * dist);
      const D = Math.cos(pr) * dist + gap + 0.36; // 현판 면(z=d/2+0.36)에서 카메라까지 수평 거리
      const o: V3 = [offX, camY, signPlaneZ + D];
      for (const tx of [-signHalf + 0.05, 0, signHalf - 0.05]) {
        for (const ty of [inkTop - 0.005, (inkTop + inkBot) / 2, inkBot + 0.005]) {
          const target: V3 = [tx, ty, signPlaneZ];
          const dv = sub3(target, o), len = Math.hypot(dv[0], dv[1], dv[2]);
          const d: V3 = [dv[0] / len, dv[1] / len, dv[2] / len];
          checked++;
          for (const t of tris) {
            // 앞쪽(lz ≥ 현판 면) 장식만 의미 있다
            if (Math.max(t[0][2], t[1][2], t[2][2]) < signPlaneZ - 0.02) continue;
            const h = rayTri(o, d, t[0], t[1], t[2]);
            if (h > 0 && h < len - 0.01) {
              rayHits.push(`${b.sign} ${cname} tx=${tx.toFixed(1)} ty=${ty.toFixed(2)} → y=${(o[1] + d[1] * h).toFixed(2)} z=${(o[2] + d[2] * h).toFixed(2)} lx=${(o[0] + d[0] * h).toFixed(2)}`);
              break;
            }
          }
        }
      }
    }
  }
  assert.deepEqual(boxHits.slice(0, 5), [], `현판 글씨 앞 장식 삼각형 ${boxHits.length}건`);
  assert.deepEqual([...new Set(rayHits)].slice(0, 8), [], `현판 글씨 시선 가림 ${rayHits.length}건 / ${checked}광선`);
  assert.ok(checked >= 13 * 9 * 9, `검사한 시선 ${checked}개`);
  // 4) 소스 계약: 겹처마 띠 끝 아랫면(h-0.182) ≥ 글씨 잉크 윗획(h-0.28) + 0.05, 들보는 현판 폭 밖
  const bldSrc = src("luoyang-buildings.js");
  assert.match(bldSrc, /export const DOUBLE_EAVE_SIGN_DROP = 0\.4;/);
  assert.match(bldSrc, /addSkirtRoof\(lp, 0, h \+ 0\.16, 0, w, d, 1\.05, 0\.28, tile\);/);
  assert.equal(/lp\.box\(w - 2\.0, 0\.2, 0\.16, P\.beam, 0, h - 0\.32, pz\)/.test(bldSrc), false, "현판 앞을 가로지르던 들보 제거");
  assert.match(bldSrc, /const beamInner = Math\.max\(Math\.min\(w \* SIGN_W_FRAC, SIGN_W_MAX\) \/ 2 \+ 0\.5, PILLAR_MIN_X\);/);
  const skirtLipUnder = 0.16 - 0.28 - 0.065; // h 기준(스커트 끝 아랫면)
  const inkTopNoDrop = -0.52 + 0.4 - INK_TOP_OFF; // h 기준 글씨 잉크 윗획
  assert.ok(skirtLipUnder >= inkTopNoDrop + 0.05, `겹처마 띠 끝 아랫면 ${skirtLipUnder.toFixed(3)} ≥ 글씨 윗획 ${inkTopNoDrop.toFixed(3)}+0.05`);
});
