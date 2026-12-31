// tests/npc-lod.test.ts — NPC v2 모바일 최적화 LOD (src/game/npc-lod.js)
//  거리·안개·품질별 visible/castShadow/animStride, 히스테리시스, 전투·대화·장문인 예외,
//  누적 dt 애니메이션 속도 무손실, 그리고 npc-v2.js·main.js 적용 계약(소스 검사)을 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import {
  NPC_LOD_PRESETS, NPC_LOD_SPHERE_RADIUS, NPC_LOD_SPHERE_Y, NPC_LOD_MAX_ANIM_DT, NPC_LOD_MIN_VISIBILITY,
  npcLodPreset, effectiveVisibleDist, createNpcLodState, updateNpcLod, advanceNpcLodAnim, resetNpcLodAnim,
} from "../src/game/npc-lod.js";

const ROOT = new URL("..", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, ROOT), "utf8");

/** 거리 하나로 판정 한 번 (새 상태) */
function at(dist: number, over: any = {}) {
  const st = (over.state ||= createNpcLodState(0));
  return updateNpcLod(st, { dist, inFrustum: true, quality: "high", visibility: 1, flags: {}, ...over });
}
/** 상태를 특정 거리에서 안정시킨다 (히스테리시스 없이 기준 상태 만들기) */
function settled(dist: number, over: any = {}) {
  const st = createNpcLodState(0);
  updateNpcLod(st, { dist: dist + 999, inFrustum: true, quality: over.quality || "high", visibility: 1, flags: {} });
  updateNpcLod(st, { dist, inFrustum: true, quality: over.quality || "high", visibility: 1, flags: {}, ...over });
  return st;
}

test("프리셋: 품질별 가시 거리(high 95 / medium 72 / low 55)와 그림자 거리(26 / 18 / 12)", () => {
  assert.equal(NPC_LOD_PRESETS.high.visibleDist, 95);
  assert.equal(NPC_LOD_PRESETS.medium.visibleDist, 72);
  assert.equal(NPC_LOD_PRESETS.low.visibleDist, 55);
  assert.equal(NPC_LOD_PRESETS.high.shadowDist, 26);
  assert.equal(NPC_LOD_PRESETS.medium.shadowDist, 18);
  assert.equal(NPC_LOD_PRESETS.low.shadowDist, 12);
  // 모르는 등급은 high 로 폴백
  assert.equal(npcLodPreset("unknown"), NPC_LOD_PRESETS.high);
  assert.equal(npcLodPreset("low"), NPC_LOD_PRESETS.low);
});

test("visible: 품질별 거리 끝에서 꺼지고, 경계 안으로 들어오면 켜진다", () => {
  for (const [q, lim] of [["high", 95], ["medium", 72], ["low", 55]] as const) {
    const inside = settled(lim - 3, { quality: q });
    assert.equal(updateNpcLod(inside, { dist: lim - 1, inFrustum: true, quality: q, visibility: 1, flags: {} }).visible, true, `${q} 안쪽`);
    const r = updateNpcLod(inside, { dist: lim * 1.07 + 0.5, inFrustum: true, quality: q, visibility: 1, flags: {} });
    assert.equal(r.visible, false, `${q} 너머 컬링`);
    // 다시 경계 안으로: 켜진다
    assert.equal(updateNpcLod(inside, { dist: lim - 0.5, inFrustum: true, quality: q, visibility: 1, flags: {} }).visible, true, `${q} 복귀`);
  }
});

test("visible: 짙은 안개 시야(visibility)는 가시 거리를 줄이되 최소 45% 는 남긴다", () => {
  assert.equal(effectiveVisibleDist(95, 1), 95);
  assert.ok(Math.abs(effectiveVisibleDist(95, 0.34) - 95 * NPC_LOD_MIN_VISIBILITY) < 1e-9); // 맑음 95m → 안개 42.75m
  assert.ok(Math.abs(effectiveVisibleDist(95, 0.68) - 95 * 0.68) < 1e-9); // 비 68%
  const st = settled(40, { visibility: 0.34 });
  assert.equal(updateNpcLod(st, { dist: 40, inFrustum: true, quality: "high", visibility: 0.34, flags: {} }).visible, true);
  // 맑음이면 보이는 60m 가 안개(42.75m)에서는 꺼진다
  const fog = createNpcLodState(0);
  updateNpcLod(fog, { dist: 999, inFrustum: true, quality: "high", visibility: 1, flags: {} });
  assert.equal(updateNpcLod(fog, { dist: 60, inFrustum: true, quality: "high", visibility: 1, flags: {} }).visible, true);
  const fog2 = createNpcLodState(0);
  assert.equal(updateNpcLod(fog2, { dist: 60, inFrustum: true, quality: "high", visibility: 0.34, flags: {} }).visible, false);
});

test("castShadow: 근거리만(high 26 / medium 18 / low 12), 원거리는 contact-shadow 에 맡긴다", () => {
  for (const [q, lim] of [["high", 26], ["medium", 18], ["low", 12]] as const) {
    const near = settled(lim - 2, { quality: q });
    assert.equal(updateNpcLod(near, { dist: lim - 0.5, inFrustum: true, quality: q, visibility: 1, flags: {} }).castShadow, true, `${q} 근거리`);
    assert.equal(updateNpcLod(near, { dist: lim * 1.2, inFrustum: true, quality: q, visibility: 1, flags: {} }).castShadow, false, `${q} 원거리`);
    const far = settled(lim * 2, { quality: q });
    assert.equal(updateNpcLod(far, { dist: lim * 2, inFrustum: true, quality: q, visibility: 1, flags: {} }).castShadow, false);
    assert.equal(updateNpcLod(far, { dist: lim - 1, inFrustum: true, quality: q, visibility: 1, flags: {} }).castShadow, true, `${q} 가까워지면 다시`);
  }
});

test("히스테리시스: 그림자·거리·애니메이션 경계를 왕복해도 깜빡이지 않는다", () => {
  // 그림자 경계 26m: 켜진 상태는 26*1.12=29.12m 까지 유지, 꺼진 상태는 26m 안쪽에서만 켜짐
  const st = settled(20);
  assert.equal(updateNpcLod(st, { dist: 27, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, true, "27m 유지");
  assert.equal(updateNpcLod(st, { dist: 28.5, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, true, "28.5m 유지");
  assert.equal(updateNpcLod(st, { dist: 30, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, false, "30m 끔");
  assert.equal(updateNpcLod(st, { dist: 27, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, false, "27m 아직 끔(깜빡임 방지)");
  assert.equal(updateNpcLod(st, { dist: 25.5, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, true, "25.5m 다시 켬");
  // 26↔29.5 사이를 여러 번 왕복해도 상태가 그대로 (깜빡임 0)
  const before = st.castShadow;
  for (const d of [28, 25, 28.5, 25.2, 27.9]) updateNpcLod(st, { dist: d, inFrustum: true, quality: "high", visibility: 1, flags: {} });
  assert.equal(st.castShadow, true);
  assert.equal(before, true);

  // 가시 거리 경계 95m: 켜진 상태는 95*1.06=100.7m 까지 유지
  const vis = settled(90);
  assert.equal(updateNpcLod(vis, { dist: 100, inFrustum: true, quality: "high", visibility: 1, flags: {} }).visible, true, "100m 유지");
  assert.equal(updateNpcLod(vis, { dist: 101.5, inFrustum: true, quality: "high", visibility: 1, flags: {} }).visible, false, "101.5m 컬링");
  assert.equal(updateNpcLod(vis, { dist: 96, inFrustum: true, quality: "high", visibility: 1, flags: {} }).visible, false, "96m 아직 컬링(깜빡임 방지)");
  assert.equal(updateNpcLod(vis, { dist: 94, inFrustum: true, quality: "high", visibility: 1, flags: {} }).visible, true, "94m 복귀");

  // 애니메이션 밴드 경계 18m: near→mid 는 20m 초과, mid→near 는 18m 미만
  const band = settled(10);
  assert.equal(band.band, "near");
  assert.equal(updateNpcLod(band, { dist: 19, inFrustum: true, quality: "high", visibility: 1, flags: {} }).animPeriod, 1, "19m near 유지");
  assert.equal(updateNpcLod(band, { dist: 21, inFrustum: true, quality: "high", visibility: 1, flags: {} }).band, "mid", "21m mid 전환");
  assert.equal(updateNpcLod(band, { dist: 19, inFrustum: true, quality: "high", visibility: 1, flags: {} }).band, "mid", "19m mid 유지");
  assert.equal(updateNpcLod(band, { dist: 17.5, inFrustum: true, quality: "high", visibility: 1, flags: {} }).band, "near", "17.5m near 복귀");
});

test("animStride: 0~18m 매 프레임 · 18~36m 2~3 · 36~60m 5~6 · 60m 밖 스킵", () => {
  const exp = { high: [1, 3, 6, 0], medium: [1, 3, 6, 0], low: [1, 2, 5, 0] } as const;
  for (const q of ["high", "medium", "low"] as const) {
    const [near, mid, far, none] = exp[q];
    assert.equal(settled(10, { quality: q }).animPeriod, near, `${q} near`);
    assert.equal(settled(25, { quality: q }).animPeriod, mid, `${q} mid`);
    assert.ok(mid >= 2 && mid <= 3, `${q} mid 2~3프레임`);
    assert.equal(settled(48, { quality: q }).animPeriod, far, `${q} far`);
    assert.ok(far >= 5 && far <= 6, `${q} far 5~6프레임`);
    assert.equal(settled(75, { quality: q }).animPeriod, none, `${q} >60m 스킵`);
  }
});

test("예외: 전투·적대·도주·대화·퀘스트·장문인은 더 멀리까지 보존한다", () => {
  // 전투/적대 중에는 60m 밖에서도 매 프레임 애니메이션
  const far = settled(80);
  assert.equal(far.animPeriod, 0);
  assert.equal(updateNpcLod(far, { dist: 80, inFrustum: true, quality: "high", visibility: 1, flags: { combat: true } }).animPeriod, 1);
  assert.equal(updateNpcLod(far, { dist: 80, inFrustum: true, quality: "high", visibility: 1, flags: { hostile: true } }).animPeriod, 1);
  assert.equal(updateNpcLod(far, { dist: 80, inFrustum: true, quality: "high", visibility: 1, flags: { chasing: true } }).animPeriod, 1);

  // 품질 가시 거리(medium 72m) 밖이라도 대화·적대·추격·퀘스트·장문인은 유지
  for (const flag of ["talk", "hostile", "chasing", "quest", "hero"]) {
    const st = settled(75, { quality: "medium" });
    assert.equal(updateNpcLod(st, { dist: 75, inFrustum: true, quality: "medium", visibility: 1, flags: {} }).visible, false, `${flag} 없으면 컬링`);
    const st2 = createNpcLodState(0);
    const r = updateNpcLod(st2, { dist: 75, inFrustum: true, quality: "medium", visibility: 1, flags: { [flag]: true } });
    assert.equal(r.visible, true, `${flag} 예외 유지`);
    assert.equal(r.limit, 135, `${flag} 보존 거리 135m`);
    // 등 뒤(프러스텀 밖)여도 예외 대상은 남긴다
    const r2 = updateNpcLod(st2, { dist: 75, inFrustum: false, quality: "medium", visibility: 1, flags: { [flag]: true } });
    assert.equal(r2.visible, true, `${flag} 등 뒤에도 보존`);
  }
  // 장문인 그림자: shadowExtent(high 34m) 안쪽은 그림자 유지 — 일반 NPC 는 26m 밖이면 끔
  const hero = settled(29, { flags: { hero: true } });
  assert.equal(updateNpcLod(hero, { dist: 31, inFrustum: true, quality: "high", visibility: 1, flags: { hero: true } }).castShadow, true, "장문인 31m 그림자");
  const plain = settled(29);
  assert.equal(updateNpcLod(plain, { dist: 31, inFrustum: true, quality: "high", visibility: 1, flags: {} }).castShadow, false, "일반 31m 그림자 끔");
  // 다만 예외라도 안개가 짙으면 보존 거리도 시야 비율로 줄어든다(135 * 0.45 = 60.75m)
  const fogHero = createNpcLodState(0);
  assert.equal(updateNpcLod(fogHero, { dist: 80, inFrustum: true, quality: "high", visibility: 0.34, flags: { hero: true } }).visible, false);
});

test("프러스텀 컬링: 카메라 등 뒤는 숨기되 12m 안의 그림자 투사자는 남긴다", () => {
  const behindNear = settled(8);
  const r = updateNpcLod(behindNear, { dist: 8, inFrustum: false, quality: "high", visibility: 1, flags: {} });
  assert.equal(r.visible, true, "등 바로 뒤 8m 그림자 투사자 유지");
  assert.equal(r.castShadow, true, "그림자 유지");
  // 12m 밖 등 뒤는 숨긴다
  const behindMid = settled(20);
  const r2 = updateNpcLod(behindMid, { dist: 20, inFrustum: false, quality: "high", visibility: 1, flags: {} });
  assert.equal(r2.visible, false, "등 뒤 20m 컬링");
  assert.equal(r2.castShadow, false, "숨긴 NPC 그림자 끔");
  assert.equal(r2.inRange, true, "거리 게이트는 통과(프러스텀 컬링)");
  // 프러스텀 안 20m 는 그림자 유지
  const inView = settled(20);
  const r3 = updateNpcLod(inView, { dist: 20, inFrustum: true, quality: "high", visibility: 1, flags: {} });
  assert.equal(r3.visible, true);
  assert.equal(r3.castShadow, true);
  // 판정 구는 넉넉한 반경(1.8m) · 몸통 중앙(발밑 +1m)
  assert.ok(NPC_LOD_SPHERE_RADIUS >= 1.8 && NPC_LOD_SPHERE_RADIUS <= 2.2);
  assert.ok(NPC_LOD_SPHERE_Y > 0.5 && NPC_LOD_SPHERE_Y < 1.5);
});

test("누적 dt: 건너뛴 프레임의 시간을 모아 넘겨 애니메이션 속도가 100% 유지된다 (슬로모션 0)", () => {
  const dt = 1 / 60;
  for (const [dist, q, expectPeriod] of [[10, "high", 1], [25, "high", 3], [48, "high", 6], [25, "low", 2], [48, "low", 5]] as const) {
    const st = createNpcLodState(0);
    const d = updateNpcLod(st, { dist, inFrustum: true, quality: q, visibility: 1, flags: {} });
    assert.equal(d.animPeriod, expectPeriod);
    let runs = 0, animTime = 0, maxStep = 0;
    const N = 600; // 10초
    for (let i = 0; i < N; i++) {
      const step = advanceNpcLodAnim(st, d.animPeriod, dt);
      if (step.run) { runs++; animTime += step.dt; maxStep = Math.max(maxStep, step.dt); }
    }
    assert.ok(Math.abs(animTime - N * dt) < 1e-6, `${dist}m/${q}: 애니메이션 시간 ${animTime} == 실제 10s`);
    assert.equal(runs, Math.ceil(N / expectPeriod), `${dist}m/${q}: 갱신 횟수`);
    assert.ok(maxStep <= expectPeriod * dt + 1e-9, `${dist}m/${q}: 한 번에 넘기는 dt <= 주기×프레임`);
  }
  // 60m 밖(period 0)은 스킵 — 누적도 상한에서 멈춘다
  const st = createNpcLodState(0);
  const d = updateNpcLod(st, { dist: 75, inFrustum: true, quality: "high", visibility: 1, flags: {} });
  assert.equal(d.animPeriod, 0);
  let any = false;
  for (let i = 0; i < 120; i++) if (advanceNpcLodAnim(st, 0, dt).run) any = true;
  assert.equal(any, false, ">60m 스킵");
  assert.ok(st.accDt <= NPC_LOD_MAX_ANIM_DT + 1e-9, "누적 dt 상한");
  // 숨김 중 누적을 버리면 다시 보일 때 묵은 시간이 한꺼번에 들어오지 않는다
  resetNpcLodAnim(st);
  assert.equal(st.accDt, 0);
  const step = advanceNpcLodAnim(st, 1, dt);
  assert.equal(step.run, true);
  assert.ok(Math.abs(step.dt - dt) < 1e-12);
  // 위상(seed)이 다르면 같은 주기의 NPC 들이 한 프레임에 몰리지 않는다
  const seeds = [0, 1, 2, 3, 4, 5].map((s) => createNpcLodState(s));
  const st2 = seeds.map((s) => { updateNpcLod(s, { dist: 48, inFrustum: true, quality: "high", visibility: 1, flags: {} }); return s; });
  const runFrame: number[][] = st2.map(() => []);
  for (let f = 0; f < 6; f++) st2.forEach((s, i) => { if (advanceNpcLodAnim(s, 6, dt).run) runFrame[i].push(f); });
  const framesUsed = new Set(runFrame.flat());
  assert.ok(framesUsed.size >= 4, `갱신 프레임 분산: ${[...framesUsed]}`);
});

test("적용 계약: npc-v2.js · main.js 가 보호 파일을 건드리지 않고 LOD 를 반영한다 · ?v= 하드코딩 0", () => {
  const v2 = read("src/game/npc-v2.js");
  const main = read("src/game/main.js");
  const lod = read("src/game/npc-lod.js");
  // npc-v2: 템플릿 원본 그림자 값 보관 + LOD 적용 함수 + rig.group.visible 로만 숨김
  assert.ok(v2.includes("mesh.userData.baseCastShadow = !!src.castShadow"), "baseCastShadow 보관");
  assert.ok(/export function applyNpcV2Lod\(/.test(v2), "applyNpcV2Lod export");
  const fn = v2.slice(v2.indexOf("export function applyNpcV2Lod"));
  const endIdx = fn.indexOf("\n}\n");
  const fnBody = endIdx >= 0 ? fn.slice(0, endIdx + 3) : fn;
  assert.ok(fnBody.length > 50 && fnBody.includes("return true"), "applyNpcV2Lod 본문 추출");
  assert.ok(fnBody.includes("v2.rig.group") && /rg\.visible\s*=\s*!hidden/.test(fnBody), "그룹 숨김은 rig.group.visible 로");
  assert.ok(fnBody.includes("mesh.castShadow") && fnBody.includes("baseCastShadow"), "그림자는 baseCastShadow × LOD");
  assert.ok(!/mesh\.visible\s*=/.test(fnBody), "개별 mesh.visible 는 건드리지 않는다 (헤어 토글 보호)");
  assert.ok(!/group\.visible\s*=/.test(fnBody.replace(/rig\.group\.visible/g, "")), "person.group.visible 의미 보존");
  assert.ok(!/frustumCulled\s*=\s*true/.test(v2), "SkinnedMesh.frustumCulled 를 켜지 않는다 (바인드 포즈 AABB 오판 방지)");
  // main: LOD 판정·적용 호출, 캐릭터/rig 보호 파일 무관
  assert.ok(main.includes("updateNpcLod(v2.lod"), "main 이 updateNpcLod 호출");
  assert.ok(main.includes("applyNpcV2Lod(n.mesh"), "main 이 applyNpcV2Lod 호출");
  assert.ok(main.includes("advanceNpcLodAnim(v2.lod"), "main 이 누적 dt 애니메이션 갱신");
  // 순수 모듈: THREE 비의존
  assert.ok(!/from\s+["']\.\/scene\.js["']/.test(lod) && !/new THREE\./.test(lod), "npc-lod.js 는 THREE 비의존 순수 모듈");
  // ?v= 하드코딩 금지 (Actions 가 자동 주입)
  for (const [name, src] of [["npc-lod.js", lod], ["npc-v2.js", v2], ["main.js", main], ["npc-lod.test.ts", read("tests/npc-lod.test.ts")]] as const) {
    assert.ok(!/[?&]v=[0-9A-Za-z]/.test(src), `${name} 에 ?v= 하드코딩 없음`);
  }
});
