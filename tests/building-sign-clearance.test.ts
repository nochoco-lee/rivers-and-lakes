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
import { luoyangBuildingPlan, luoyangBuildingPart, gableLanternX } from "../src/game/luoyang-buildings.js";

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
  assert.match(tpl, /const L = openHallSignLayout\(w, d, hWall\);/);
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
