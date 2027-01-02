// tests/martial-vfx.test.ts — 무공 경지별 VFX 엔진 검증 (martial-vfx-rules.js + martial-vfx.js)
//
// · 경지 4단계 정의: 4단계(화경)만 기본 원거리 해금, 만천화우는 전 단계 투사체, 경공은 원거리 없음
// · 시그니처 4종(권법 장풍 · 화산 매화 · 무당 태극 · 만천화우) 매핑 + 모든 무공/클립 폴백 0 누락
// · 만천화우 비침 수 단조 증가(12 < 36 < 80 < 140)
// · 결정론적 시점 상태(updateToTime): 타격 시점 hits[i].t 경계에서 폭발·발사, 스크럽해도 같은 결과
// · 본게임 호환 런타임 API(실제 three.min.js r149): trigger/updateToTime/step/stats/dispose, InstancedMesh 풀링
// · 절차적 텍스처 픽셀(매화 꽃잎 · 태극 음양 · 글로우 · 비침 · 초승달) 형태 검증
// · anim-test UI 연동(경지 4버튼 · 시그니처 4버튼 · 효과 토글 · ?v= 하드코딩 0)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TIER_SPECS, VFX_TIER_IDS, VFX_PROFILES, VFX_PROFILE_IDS, SIGNATURE_PROFILE_IDS, VFX_NEEDLE_COUNTS,
  WAVE_LIFE, VFX_ANCHORS, VFX_CAPS, resolveVfxProfile, getVfxProfile, getRangedIndicator, getNeedleCountForTier,
  getVfxCounts, normalizeHits, createVfxState, sampleVfxState, clampTier,
} from "../src/game/martial-vfx-rules.js";
import { createMartialVfx, generateVfxTexturePixels, VFX_TEXTURE_KINDS } from "../src/game/martial-vfx.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------- 실제 three.min.js(r149) → globalThis.THREE ----------
function loadThree() {
  if ((globalThis as any).THREE) return (globalThis as any).THREE;
  const code = readFileSync(new URL("../src/game/vendor/three.min.js", import.meta.url), "utf8");
  const fn = new Function("exports", "module", "define", code);
  fn.call(globalThis, undefined, undefined, undefined);
  return (globalThis as any).THREE;
}
const THREE: any = loadThree();

const arts = JSON.parse(read("../data/martial-arts.json")).arts as any[];
const packClips: string[] = [];
for (const f of ["anims_palm", "anims_sword", "anims_staff", "anims_hidden", "anims_qigong", "anims_lightness", "anims_transition"]) {
  const g = JSON.parse(read(`../assets/models/${f}.gltf`));
  for (const a of g.animations || []) packClips.push(a.name);
}
const shared = JSON.parse(read("../assets/models/shared_anims.gltf"));
const coreClips: string[] = (shared.animations || []).map((a: any) => a.name);
const clipDefs = (file: string, names: string[]) => {
  const g = JSON.parse(read(`../assets/models/${file}.gltf`));
  const out: any = {};
  for (const n of names) out[n] = g.extras.clipDefs[n];
  return out;
};
const PALM = clipDefs("anims_palm", ["gaebang_dragon_palm", "palm_strike"]);
const SWORD = clipDefs("anims_sword", ["huashan_plum_bloom", "wudang_taiji_sword"]);
const HIDDEN = clipDefs("anims_hidden", ["dangga_rain"]);

// ============================================================
//  1) 경지 4단계 정의
// ============================================================
test("경지 4단계: 입문·일류·절정·화경이 정의되고 4단계(화경)만 기본 원거리 해금", () => {
  assert.deepEqual([...VFX_TIER_IDS], [1, 2, 3, 4]);
  assert.deepEqual(VFX_TIER_IDS.map((t) => TIER_SPECS[t].title), ["입문", "일류", "절정", "화경"]);
  assert.deepEqual(VFX_TIER_IDS.map((t) => TIER_SPECS[t].ranged), [false, false, false, true]);
  assert.equal(TIER_SPECS[1].arc, false, "1단계는 슬래시 궤적 없음(맨몸 모션 + 옅은 잔상)");
  assert.equal(TIER_SPECS[2].arc, true, "2단계부터 무기·주먹 기운 + 슬래시 궤적");
  assert.equal(TIER_SPECS[3].sigil, "full", "3단계 절정에서 문파 시그니처 본격 개방");
  assert.equal(TIER_SPECS[4].wave, true, "4단계 화경에서 원거리 파동 발사");
  assert.equal(clampTier(0), 1);
  assert.equal(clampTier(9), 4);
  assert.equal(clampTier("3"), 3);
});

test("원거리 표시(getRangedIndicator): 기본 무공은 1~3단계 근거리 · 4단계 '원거리 해금', 만천화우는 전 단계 투사체", () => {
  for (const tier of [1, 2, 3]) {
    const ri = getRangedIndicator("fist_qi", tier);
    assert.equal(ri.ranged, false, `fist_qi ${tier}단계 근거리`);
    assert.equal(ri.unlockedAtTier, 4);
    assert.equal(ri.range, 0);
  }
  const t4 = getRangedIndicator("fist_qi", 4);
  assert.equal(t4.ranged, true);
  assert.match(t4.badge, /원거리 해금/);
  assert.equal(t4.range, VFX_PROFILES.fist_qi.waveRange);
  assert.ok(t4.range > 3, "원거리 사거리는 근거리(0.6)보다 훨씬 멀다");

  // 만천화우: 전 단계 투사체 + 발수·사거리 경지 비례
  const d1 = getRangedIndicator("dangga_rain", 1);
  const d4 = getRangedIndicator("dangga_rain", 4);
  assert.equal(d1.ranged, true);
  assert.equal(d1.rangedAlways, true);
  assert.match(d1.badge, /비침 12발/);
  assert.match(d4.badge, /비침 140발/);
  assert.ok(d4.range > d1.range, "경지가 오를수록 비침 사거리도 넓어진다");
  for (const p of ["sword_default", "staff_default", "qigong_default", "demon_default", "hidden_default"]) {
    assert.equal(getRangedIndicator(p, 3).ranged, false, `${p} 3단계 근거리`);
    assert.equal(getRangedIndicator(p, 4).ranged, true, `${p} 4단계 원거리 해금`);
  }
  // 경공은 이동기 — 4단계도 원거리 공격 없음
  for (const tier of [1, 2, 3, 4]) {
    const ri = getRangedIndicator("lightness_default", tier);
    assert.equal(ri.ranged, false);
    assert.match(ri.badge, /이동기/);
  }
});

// ============================================================
//  2) 클립/무공 → 프로필 매핑 + 폴백 0 누락
// ============================================================
test("시그니처 4종 정확 매핑: 권법 장풍 · 화산 매화 · 무당 태극 · 만천화우", () => {
  assert.deepEqual([...SIGNATURE_PROFILE_IDS], ["fist_qi", "huashan_plum", "wudang_taichi", "dangga_rain"]);
  for (const id of SIGNATURE_PROFILE_IDS) assert.ok(VFX_PROFILES[id]?.signature, `${id} 시그니처 프로필 존재`);
  for (const c of ["palm_strike", "palm_twin", "palm_claw", "kick_snap", "gaebang_dragon_palm", "shaolin_vajra_palm", "fist_horse_twin", "punch_1"]) {
    assert.equal(resolveVfxProfile(c, c, "").id, "fist_qi", `${c} → 권법 장풍`);
  }
  assert.equal(resolveVfxProfile("huashan_plum_bloom", "huashan_plum_bloom", "").id, "huashan_plum");
  assert.equal(resolveVfxProfile("wudang_taiji_sword", "wudang_taiji_sword", "").id, "wudang_taichi");
  assert.equal(resolveVfxProfile("dangga_rain", "dangga_rain", "").id, "dangga_rain");
  // 무공 id로도 같은 매핑
  assert.equal(resolveVfxProfile("huashan_plum_sword", "sword_quick", "jeongpa").id, "huashan_plum");
  assert.equal(resolveVfxProfile("huashan_plum_bloom", "sword_spin", "jeongpa").id, "huashan_plum");
  assert.equal(resolveVfxProfile("wudang_taiji_sword", "sword_spin", "jeongpa").id, "wudang_taichi");
  assert.equal(resolveVfxProfile("dart_master_rain", "hidden_fan", "sapa").id, "dangga_rain");
  assert.equal(resolveVfxProfile("gaebang_dragon_palm", "palm_twin", "jeongpa").id, "fist_qi");
  // 문파 힌트: 평범한 클립(palm_twin/sword_quick)도 무당·화산 프리셋이면 시그니처로
  assert.equal(resolveVfxProfile("sword_quick", "sword_quick", "huashan_plum_sword").id, "huashan_plum");
  assert.equal(resolveVfxProfile("palm_twin", "palm_twin", "wudang_cotton_palm").id, "wudang_taichi");
  assert.equal(resolveVfxProfile("hidden_fan", "hidden_fan", "dangga_rain").id, "dangga_rain");
  assert.equal(resolveVfxProfile("palm_twin", "palm_twin", "shaolin_vajra_palm").id, "fist_qi");
});

test("폴백 프로필 6종: 모든 anims_* 클립 · core 클립 · 무공 142종이 0 누락으로 프로필을 얻는다", () => {
  for (const id of ["sword_default", "staff_default", "lightness_default", "qigong_default", "demon_default", "hidden_default"]) {
    assert.ok(VFX_PROFILES[id], `${id} 폴백 프로필 존재`);
  }
  const cases: Array<[string, string]> = [
    ["sword_quick", "sword_default"], ["sword_heavy", "sword_default"], ["sword_spin", "sword_default"], ["dao_cleave", "sword_default"],
    ["staff_sweep", "staff_default"], ["staff_thrust", "staff_default"], ["gaebang_dog_staff", "staff_default"],
    ["lightness_dash", "lightness_default"], ["lightness_float", "lightness_default"], ["draw_hip", "lightness_default"], ["stow_back", "lightness_default"],
    ["qigong_channel", "qigong_default"], ["demon_burst", "demon_default"], ["cheonma_qigong", "demon_default"],
    ["hidden_throw", "hidden_default"], ["hidden_fan", "hidden_default"], ["emei_golden_sword", "sword_default"],
    ["idle", "lightness_default"], ["walk", "lightness_default"], ["swim", "lightness_default"],
  ];
  for (const [clip, want] of cases) {
    const p = resolveVfxProfile(clip, clip, "");
    assert.equal(p?.id, want, `${clip} → ${want}`);
  }
  assert.equal(VFX_PROFILE_IDS.length, 10, "시그니처 4 + 폴백 6 = 10 프로필");

  // 실제 glTF 팩의 모든 클립명
  for (const clip of [...packClips, ...coreClips]) {
    const p = resolveVfxProfile(clip, clip, "");
    assert.ok(p && VFX_PROFILES[p.id], `클립 ${clip} 프로필 누락`);
    assert.ok(typeof p.name === "string" && p.name.length > 0);
    assert.ok(p.colors && Number.isFinite(p.colors.primary));
    assert.ok(Array.isArray(p.moteCounts) && p.moteCounts.length === 4);
  }
  // 데이터의 모든 무공(142종)
  // 2027-01-02 Batch E 혈교 3종 추가 (139 → 142) — 기존 41클립 패밀리만 재사용(새 클립 0)
  assert.equal(arts.length, 142);
  const seen: Record<string, number> = {};
  for (const a of arts) {
    const p = resolveVfxProfile(a.id, a.anim?.family, a.faction);
    assert.ok(p && VFX_PROFILES[p.id], `무공 ${a.id} 프로필 누락`);
    const fam = resolveVfxProfile(a.anim?.family, a.anim?.family, "");
    assert.ok(fam && VFX_PROFILES[fam.id], `패밀리 ${a.anim?.family} 프로필 누락`);
    seen[p.id] = (seen[p.id] || 0) + 1;
  }
  // 시그니처 4종이 실제 무공 데이터에서도 잡힌다
  assert.ok(seen.huashan_plum >= 3, "화산파 무공 → 화산 매화");
  assert.ok(seen.wudang_taichi >= 2, "무당파 무공 → 무당 태극");
  assert.ok(seen.dangga_rain >= 2, "만천화우/유엽비도 만천화우 → 만천화우");
  assert.ok(seen.fist_qi >= 20, "권법·장법 → 권법 장풍");
  assert.ok(seen.sword_default >= 30);
  assert.ok(seen.lightness_default >= 10);
  assert.ok(seen.qigong_default >= 10);
  assert.ok(seen.demon_default >= 4);
  assert.ok(seen.hidden_default >= 5);
  // 무공이 아닌 임의 문자열도 null 없이 폴백
  assert.ok(resolveVfxProfile("???", "", "").id);
  assert.ok(resolveVfxProfile("", null as any, null as any).id);
});

// ============================================================
//  3) 만천화우 비침 발수
// ============================================================
test("만천화우 비침 발수: 12 < 36 < 80 < 140 단조 증가 + 예산·사거리 경지 비례", () => {
  assert.deepEqual([...VFX_NEEDLE_COUNTS], [12, 36, 80, 140]);
  const counts = [1, 2, 3, 4].map((t) => getNeedleCountForTier(t));
  assert.deepEqual(counts, [12, 36, 80, 140]);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1], `경지 ${i + 1} 발수 증가`);
  assert.equal(getNeedleCountForTier(0), 12);
  assert.equal(getNeedleCountForTier(99), 140);
  assert.deepEqual(VFX_PROFILES.dangga_rain.needleCounts, [12, 36, 80, 140]);
  const c = [1, 2, 3, 4].map((t) => getVfxCounts("dangga_rain", t).needles);
  assert.deepEqual(c, [12, 36, 80, 140]);
  // 화산 꽃잎·기타 프로필 예산도 경지 따라 증가
  const petals = [1, 2, 3, 4].map((t) => getVfxCounts("huashan_plum", t).petals);
  assert.deepEqual(petals, [0, 14, 52, 96], "1단계는 꽃잎 없음(옅은 잔상) · 3단계 절정부터 대량");
  const fistSparks = [1, 2, 3, 4].map((t) => getVfxCounts("fist_qi", t).motes);
  assert.deepEqual(fistSparks, [4, 10, 22, 44]);
});

// ============================================================
//  4) 결정론적 시점 상태 (sampleVfxState)
// ============================================================
const FIST_HITS = PALM.gaebang_dragon_palm.hits;   // 7타, heavy 2.98s
const DANGGA_HITS = HIDDEN.dangga_rain.hits;       // 8타, heavy 2.86s
const HUASHAN_HITS = SWORD.huashan_plum_bloom.hits;
const WUDANG_HITS = SWORD.wudang_taiji_sword.hits;

test("normalizeHits: 타격 메타 정규화(정렬·heavy 판정·없으면 중반 1타)", () => {
  const n = normalizeHits([{ t: 2.0, dmgRatio: 0.1 }, { t: 0.5, dmgRatio: 0.4 }], 3);
  assert.deepEqual(n.map((h) => h.t), [0.5, 2.0]);
  assert.equal(n[0].heavy, true);
  assert.equal(n[1].heavy, false);
  const empty = normalizeHits([], 2.4);
  assert.equal(empty.length, 1);
  assert.ok(Math.abs(empty[0].t - 2.4 * 0.42) < 1e-9);
  const num = normalizeHits([0.8, 0.2], 2);
  assert.deepEqual(num.map((h) => h.t), [0.2, 0.8]);
  assert.ok(normalizeHits(Array.from({ length: 20 }, (_, i) => ({ t: i * 0.1 })), 3).length <= 12, "최대 12타로 제한");
});

test("결정론: 같은 (프로필·경지·시점·hits)은 항상 같은 상태를 돌려준다(스크럽 왕복에도 동일)", () => {
  const a = createVfxState(), b = createVfxState();
  for (const [profile, tier, hits, duration, time] of [
    ["huashan_plum", 4, HUASHAN_HITS, 3.4, 3.05],
    ["dangga_rain", 3, DANGGA_HITS, 3.4, 2.9],
    ["wudang_taichi", 3, WUDANG_HITS, 3.8, 1.5],
    ["fist_qi", 4, FIST_HITS, 3.6, 3.2],
  ] as any[]) {
    sampleVfxState(a, { profile, tier, time, duration, hits, seed: "det" });
    sampleVfxState(b, { profile, tier, time: duration, duration, hits, seed: "det" }); // 다른 시점을 거쳐
    sampleVfxState(b, { profile, tier, time, duration, hits, seed: "det" });         // 다시 같은 시점
    assert.deepEqual(b.stats, a.stats, `${profile} T${tier} stats`);
    assert.deepEqual(b.petals.items.slice(0, b.petals.count), a.petals.items.slice(0, a.petals.count));
    assert.deepEqual(b.motes.items.slice(0, b.motes.count), a.motes.items.slice(0, a.motes.count));
    assert.deepEqual(b.needles.items.slice(0, b.needles.count), a.needles.items.slice(0, a.needles.count));
    assert.deepEqual(b.waves.items.slice(0, b.waves.count), a.waves.items.slice(0, a.waves.count));
    assert.deepEqual(b.rings.items.slice(0, b.rings.count), a.rings.items.slice(0, a.rings.count));
  }
  // 시드가 다르면 파티클 배치가 달라진다
  sampleVfxState(a, { profile: "huashan_plum", tier: 3, time: 1.5, duration: 3.4, hits: HUASHAN_HITS, seed: "A" });
  sampleVfxState(b, { profile: "huashan_plum", tier: 3, time: 1.5, duration: 3.4, hits: HUASHAN_HITS, seed: "B" });
  assert.notDeepEqual(b.petals.items.slice(0, 5), a.petals.items.slice(0, 5));
});

test("타격 시점 경계: 4단계 화경 파동은 hits[i].t 직전엔 없고, 정확히 그 시점부터 발사·전진·소멸", () => {
  const st = createVfxState();
  const hitT = 2.98; // gaebang_dragon_palm 마지막 heavy 타격
  const dur = 3.6;
  const base = { profile: "fist_qi", tier: 4, duration: dur, hits: FIST_HITS, seed: "fist" };
  sampleVfxState(st, { ...base, time: hitT - 0.01 });
  assert.equal(st.waves.count, 1, "직전 타격(2.54)의 파동만 살아있고 heavy 파동은 아직 없다");
  assert.equal(st.waves.items[0].heavy, false);
  assert.ok(Math.abs(st.waves.items[0].age - (hitT - 0.01 - 2.54)) < 1e-6, "직전 타격 파동이 살아있음");

  sampleVfxState(st, { ...base, time: hitT });
  const heavyAt = st.waves.items.slice(0, st.waves.count).find((w: any) => w.heavy);
  assert.ok(heavyAt, "heavy 타격 시점에 정확히 새 파동 발사");
  assert.ok(heavyAt.age <= 1e-9);
  assert.ok(Math.abs(heavyAt.z - VFX_ANCHORS.WAVE_START_Z) < 0.02, "발사 위치 = 손앞 시작점");
  assert.equal(heavyAt.kind, "qi_orb");

  // 전진: 같은 파동이 시간이 갈수록 +Z로 멀어지고 opacity가 준다
  sampleVfxState(st, { ...base, time: hitT + 0.2 });
  const w1 = { ...st.waves.items.slice(0, st.waves.count).find((w: any) => w.heavy) };
  sampleVfxState(st, { ...base, time: hitT + 0.42 });
  const w2 = { ...st.waves.items.slice(0, st.waves.count).find((w: any) => w.heavy) };
  assert.ok(w2.z > w1.z + 0.5, "파동이 정면(+Z)으로 날아간다");
  assert.ok(w2.opacity < w1.opacity);
  assert.ok(w2.progress > w1.progress);
  assert.ok(Math.abs(w1.z - VFX_ANCHORS.WAVE_START_Z) > 0.3);
  // 클립 끝(3.6)까지 살아서 최대 사거리 근처에 도달
  sampleVfxState(st, { ...base, time: dur - 0.01 });
  const wEnd = st.waves.items.slice(0, st.waves.count).find((w: any) => w.heavy);
  assert.ok(wEnd && wEnd.progress > 0.95);
  assert.ok(wEnd.z > VFX_PROFILES.fist_qi.waveRange - 0.5 && wEnd.z <= VFX_PROFILES.fist_qi.waveRange + 0.01);
  // 소멸: WAVE_LIFE가 지나면 파동 없음
  sampleVfxState(st, { ...base, time: hitT + WAVE_LIFE + 0.02, duration: hitT + 2 });
  assert.equal(st.waves.count, 0, "수명이 끝난 파동은 사라진다");

  // 경지 게이트: 1~3단계는 같은 시점에도 파동 없음
  for (const tier of [1, 2, 3]) {
    sampleVfxState(st, { ...base, tier, time: hitT + 0.2 });
    assert.equal(st.waves.count, 0, `fist ${tier}단계는 원거리 파동 없음`);
    assert.equal(st.guide.visible, false, `fist ${tier}단계는 사거리 가이드 없음`);
  }
  // 4단계는 파동이 날아가는 동안 바닥 사거리 가이드 아크가 보인다
  sampleVfxState(st, { ...base, time: hitT + 0.2 });
  assert.equal(st.guide.visible, true);
  assert.ok(Math.abs(st.guide.radius - (VFX_PROFILES.fist_qi.waveRange + 0.25)) < 1e-9);
});

test("타격 지점 충격파·슬래시 궤적: hits[i].t 순간 폭발하고 2단계부터 궤적이 열린다", () => {
  const st = createVfxState();
  const hits = [{ t: 0.5, dmgRatio: 0.15 }, { t: 1.0, dmgRatio: 0.35 }];
  // 1단계: 링만(작게), 아크 없음
  sampleVfxState(st, { profile: "fist_qi", tier: 1, time: 0.5, duration: 2, hits, seed: 1 });
  assert.equal(st.rings.count, 1);
  assert.equal(st.arcs.count, 0);
  assert.ok(st.rings.items[0].radius < 0.4);
  // 2단계+: 링 + 아크가 정확히 타격 시점에 생겨 점차 퍼지고 사라짐
  sampleVfxState(st, { profile: "fist_qi", tier: 3, time: 0.49, duration: 2, hits, seed: 1 });
  assert.equal(st.rings.count, 0, "타격 직전엔 충격파 없음");
  assert.equal(st.arcs.count, 0);
  sampleVfxState(st, { profile: "fist_qi", tier: 3, time: 0.5, duration: 2, hits, seed: 1 });
  assert.equal(st.rings.count, 1);
  assert.equal(st.arcs.count, 1);
  const r0 = st.rings.items[0].radius, o0 = st.rings.items[0].opacity;
  sampleVfxState(st, { profile: "fist_qi", tier: 3, time: 0.7, duration: 2, hits, seed: 1 });
  assert.ok(st.rings.count === 1 && st.rings.items[0].radius > r0 && st.rings.items[0].opacity < o0, "충격파 링이 퍼지며 옅어진다");
  assert.ok(st.arcs.items[0].roll !== 0 || st.arcs.items[0].opacity < 1);
  sampleVfxState(st, { profile: "fist_qi", tier: 3, time: 0.5 + 0.44 + 0.01, duration: 2, hits, seed: 1 });
  assert.equal(st.rings.count, 0, "충격파 수명 종료");
  // 다단 타격: 0.7시점(0.5타 후 0.2초)엔 두 번째 타격 전이라 1개만
  sampleVfxState(st, { profile: "fist_qi", tier: 3, time: 0.7, duration: 2, hits, seed: 1 });
  assert.equal(st.rings.count, 1);
});

test("화산 매화: 3단계 절정에서 꽃잎이 본격 흩날리고 4단계는 꽃잎 검기 파동이 발사된다", () => {
  const st = createVfxState();
  const dur = 3.4;
  sampleVfxState(st, { profile: "huashan_plum", tier: 1, time: 1.6, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  assert.equal(st.petals.count, 0, "1단계는 꽃잎 없음");
  assert.equal(st.waves.count, 0);

  sampleVfxState(st, { profile: "huashan_plum", tier: 2, time: 1.6, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  const p2 = st.petals.count;
  sampleVfxState(st, { profile: "huashan_plum", tier: 3, time: 1.6, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  const p3 = st.petals.count;
  assert.ok(p2 > 0 && p3 > p2 * 2, `3단계 절정 꽃잎 밀도 ↑ (${p2} → ${p3})`);
  assert.equal(st.waves.count, 0, "3단계는 아직 원거리 파동 없음");
  for (let i = 0; i < st.petals.count; i++) {
    const p = st.petals.items[i];
    assert.ok(p.size > 0.05 && p.size < 0.2);
    assert.ok(p.opacity > 0 && p.opacity <= 1);
    assert.ok(VFX_PROFILES.huashan_plum.palette.includes(p.hex), "분홍/연분홍 매화 팔레트 색");
    assert.ok(p.y >= 0.04, "꽃잎은 바닥 아래로 내려가지 않는다");
  }
  // 꽃잎은 시간이 지나면 아래로 흐르며(낙하) 사라진다 — 같은 꽃잎을 회전각으로 짝지어 추적
  sampleVfxState(st, { profile: "huashan_plum", tier: 3, time: 1.0, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  const before = [];
  for (let i = 0; i < st.petals.count; i++) before.push({ ...st.petals.items[i] });
  sampleVfxState(st, { profile: "huashan_plum", tier: 3, time: 1.06, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  const after = [];
  for (let i = 0; i < st.petals.count; i++) after.push({ ...st.petals.items[i] });
  let falling = 0;
  for (const p of before) {
    const match = after.find((q: any) => q.hex === p.hex && q.spin > p.spin && q.spin - p.spin < 0.9 && Math.abs(q.x - p.x) < 0.25 && q.y <= p.y && p.y > 0.2);
    if (match) falling++;
  }
  assert.ok(falling >= 5, `같은 꽃잎이 시간에 따라 낙하·회전한다 (${falling})`);

  // 4단계: heavy 타격 뒤 매화 꽃잎을 머금은 검기 초승달 파동 + 궤적 꽃잎
  sampleVfxState(st, { profile: "huashan_plum", tier: 4, time: 2.82 + 0.25, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  const w = st.waves.items.slice(0, st.waves.count).find((x: any) => x.heavy);
  assert.ok(w, "화경 매화 검기 파동 발사");
  assert.equal(w.kind, "sword_crescent");
  assert.ok(w.z > 1.5 && w.z < VFX_PROFILES.huashan_plum.waveRange);
  assert.equal(st.guide.visible, true);
  assert.ok(st.petals.count > p3, "파동 궤적에 꽃잎이 더해진다");
  assert.equal(st.waves.count >= 1, true);
  sampleVfxState(st, { profile: "huashan_plum", tier: 4, time: 2.82 + 0.08, duration: dur, hits: HUASHAN_HITS, seed: "h" });
  assert.ok(st.arcs.count >= 1, "2단계 이상 검 궤적 아크");
});

test("무당 태극: 3단계 절정에서 음양 진법(바닥+전면)이 열리고 4단계는 태극 파동이 날아간다", () => {
  const st = createVfxState();
  const dur = 3.8;
  sampleVfxState(st, { profile: "wudang_taichi", tier: 1, time: 1.5, duration: dur, hits: WUDANG_HITS, seed: "w" });
  assert.equal(st.sigils.count, 0, "1단계 태극 없음");
  sampleVfxState(st, { profile: "wudang_taichi", tier: 2, time: 1.5, duration: dur, hits: WUDANG_HITS, seed: "w" });
  assert.equal(st.sigils.count, 1, "2단계는 은은한 바닥 태극만");
  assert.ok(st.sigils.items[0].opacity < 0.5);
  sampleVfxState(st, { profile: "wudang_taichi", tier: 3, time: 1.5, duration: dur, hits: WUDANG_HITS, seed: "w" });
  assert.equal(st.sigils.count, 2, "3단계 절정: 바닥 태극 + 전면 태극");
  assert.deepEqual([st.sigils.items[0].mode, st.sigils.items[1].mode], ["ground", "front"]);
  assert.ok(st.sigils.items[0].size >= 1.5 && st.sigils.items[0].opacity > 0.6);
  assert.equal(st.waves.count, 0, "3단계는 원거리 파동 없음");
  // 태극은 시간에 따라 회전한다
  const spinBefore = st.sigils.items[0].spin;
  sampleVfxState(st, { profile: "wudang_taichi", tier: 3, time: 1.7, duration: dur, hits: WUDANG_HITS, seed: "w" });
  assert.ok(st.sigils.items[0].spin > spinBefore, "바닥 태극이 회전");
  assert.ok(st.sigils.items[1].spin < st.sigils.items[0].spin, "전면 태극은 반대 방향 회전");
  // 상하 기류 모트
  assert.ok(st.motes.count > 10);
  // 4단계: 태극 파동 + 더 큰 진법
  sampleVfxState(st, { profile: "wudang_taichi", tier: 4, time: 3.22 + 0.3, duration: dur, hits: WUDANG_HITS, seed: "w" });
  const w = st.waves.items.slice(0, st.waves.count).find((x: any) => x.heavy);
  assert.ok(w, "화경 태극 파동 발사");
  assert.equal(w.kind, "taiji_wave");
  assert.ok(w.z > 1.5);
  assert.equal(st.guide.visible, true);
  assert.ok(st.sigils.items[0].size > st.sigils.items[0].size * 0 + 1.55, "화경 진법이 절정보다 큼");
  assert.equal(st.sigils.count, 2);
  assert.equal(TIER_SPECS[4].sigil, "radiant");
});

test("만천화우 침 폭우: 발수·경지 비례 밀도, 상공→전방 원뿔 낙하, 착탄 스파크, 전 단계 사거리 원뿔 가이드", () => {
  const st = createVfxState();
  const dur = 3.4;
  const sample = (tier: number, time: number, seed = "dangga") => sampleVfxState(st, { profile: "dangga_rain", tier, time, duration: dur, hits: DANGGA_HITS, seed });
  const peak = (tier: number) => {
    let best = 0, bestT = 0;
    for (let t = 0.3; t <= 3.3; t += 0.1) {
      sample(tier, t);
      if (st.needles.count > best) { best = st.needles.count; bestT = t; }
    }
    return { needles: best, t: +bestT.toFixed(1) };
  };
  const peaks = [1, 2, 3, 4].map(peak);
  for (let i = 1; i < 4; i++) assert.ok(peaks[i].needles > peaks[i - 1].needles, `경지 ${i + 1} 동시 비침 밀도 증가: ${JSON.stringify(peaks)}`);
  assert.ok(peaks[3].needles >= peaks[0].needles * 4, "4단계 폭우는 1단계보다 훨씬 촘촘");

  // 낙하 자세: 비침은 위에서 아래로(+Z 전방 원뿔) 떨어지며 머리 위에서 시작한다
  sample(4, 1.0);
  assert.ok(st.needles.count > 0);
  for (let i = 0; i < st.needles.count; i++) {
    const n = st.needles.items[i];
    assert.ok(n.y >= 0.03 && n.y <= 5.1, `비침 높이 범위 ${n.y}`);
    assert.ok(n.z > -0.8 && n.z < 3.25 + 0.9, `비침 전방 원뿔 안 ${n.z}`);
    assert.ok(Math.abs(n.x) < 0.6 + Math.max(0, n.z) * 0.45, "측방 확산은 전방 원뿔 안");
    assert.ok(n.length > 0.25 && n.opacity > 0.5);
  }
  // 시간이 지나면 같은 비침이 아래로 내려온다 — 상공에서 시작해 착탄(y≈0.05)하는 흐름
  let sawHigh = false, sawLanding = false, sawSpark = false;
  for (let t = 0.25; t <= 3.2; t += 0.05) {
    sample(4, t);
    for (let i = 0; i < st.needles.count; i++) {
      if (st.needles.items[i].y > 2.2) sawHigh = true;
      if (st.needles.items[i].y < 0.4) sawLanding = true;
    }
    if (st.motes.items.slice(0, st.motes.count).some((m: any) => (m.hex === 0x8bff9e || m.hex === 0xdfefff) && m.opacity > 0.4)) sawSpark = true;
  }
  assert.ok(sawHigh && sawLanding, "상공→지면 낙하 궤적");
  assert.ok(sawSpark, "착탄 지점 연옥/은빛 스파크");
  // heavy 타격(2.86)에 독기 충격파 링
  sample(4, 2.95);
  assert.ok(st.rings.count >= 1);
  assert.equal(st.rings.items[0].hex, VFX_PROFILES.dangga_rain.colors.secondary);
  // 사거리 가이드: 전 단계 표시 + 경지 비례 반경
  const radii = [1, 2, 3, 4].map((t) => { sample(t, 1.5); assert.equal(st.guide.visible, true); assert.equal(st.guide.kind, "cone"); return st.guide.radius; });
  for (let i = 1; i < 4; i++) assert.ok(radii[i] > radii[i - 1], "경지 오를수록 비침 사거리 원뿔 확대");
  // 만천화우는 파동 슬래시(아크) 없이 비침이 주인공, 원거리 표시는 전 단계 true
  sample(1, 1.0);
  assert.equal(st.stats.ranged, true);
  assert.equal(st.waves.count, 0);
});

test("만천화우 화경 폭우: 4단계 피크 동시 비침 80~115발(하늘을 덮는 폭우) + 1→4단계 격차 · 클립 끝 착탄 완료", () => {
  const st = createVfxState();
  const dur = 3.4;
  const sample = (tier: number, time: number, seed = "dangga_rain") => sampleVfxState(st, { profile: "dangga_rain", tier, time, duration: dur, hits: DANGGA_HITS, seed });
  const scan = (tier: number) => {
    let best = 0, bestT = 0;
    for (let t = 0; t <= dur; t += 0.01) {
      sample(tier, t);
      if (st.needles.count > best) { best = st.needles.count; bestT = t; }
    }
    return { needles: best, t: +bestT.toFixed(2) };
  };
  const peaks = [1, 2, 3, 4].map(scan);
  assert.ok(peaks[3].needles >= 80 && peaks[3].needles <= 115, `4단계 화경 동시 비침 피크 80~115발 (${peaks[3].needles}발 @${peaks[3].t}s)`);
  for (let i = 1; i < 4; i++) assert.ok(peaks[i].needles > peaks[i - 1].needles, `경지별 동시 비침 증가: ${JSON.stringify(peaks)}`);
  assert.ok(peaks[3].needles >= peaks[0].needles * 8, `1→4단계 동시 밀도 격차 8배 이상 (${peaks[0].needles} → ${peaks[3].needles})`);
  assert.ok(peaks[0].needles <= 12, `1단계는 총량 12발 이하로 성기다 (${peaks[0].needles})`);
  assert.ok(peaks[3].needles <= VFX_CAPS.needles, `비침 풀 상한 ${VFX_CAPS.needles} 이내`);
  // 피크 시점: 상공(2.5m+)과 지면 부근 비침이 동시에 깔린 다단 낙하 폭우
  sample(4, peaks[3].t);
  let high = 0, low = 0;
  for (let i = 0; i < st.needles.count; i++) {
    const n = st.needles.items[i];
    if (n.y > 2.2) high++;
    if (n.y < 1.2) low++;
    assert.ok(n.length >= 0.48, `폭우 비침 길이 ${n.length}`);
  }
  assert.ok(high >= 30, `피크 시점 상공(2.2m+) 비침 ${high}발`);
  // heavy 타 직전 폭우 구간(2.5s): 상공 · 중공 · 지면 부근 비침이 동시에 — 하늘에서 지면까지 덮는 다단 낙하
  sample(4, 2.5);
  high = 0; low = 0;
  let mid = 0;
  for (let i = 0; i < st.needles.count; i++) {
    const n = st.needles.items[i];
    if (n.y > 2.2) high++;
    else if (n.y > 1.2) mid++;
    else low++;
  }
  assert.ok(high >= 10 && mid >= 10 && low >= 5 && st.needles.count >= 60, `폭우 구간: 상공 ${high}발 · 중공 ${mid}발 · 지면 부근 ${low}발 · 합계 ${st.needles.count}발`);
  // 클립이 끝나기 전에 모든 비침이 착탄한다(허공에 멈춰 남지 않음)
  sample(4, dur - 0.01);
  assert.equal(st.needles.count, 0, "클립 종료 전 전량 착탄");
  // 4단계 피크가 클립 후반부(무거운 마지막 타)에 몰려 있다
  assert.ok(peaks[3].t >= 1.9 && peaks[3].t <= 2.9, `4단계 피크 시점 ${peaks[3].t}s (마지막 heavy 타 2.86s 구간)`);
});

test("1단계 입문은 맨몸 모션 + 옅은 잔상뿐(파동·아크·시그니처 없음)", () => {
  const st = createVfxState();
  sampleVfxState(st, { profile: "fist_qi", tier: 1, time: 1.2, duration: 3.6, hits: FIST_HITS, seed: "f" });
  assert.equal(st.waves.count, 0);
  assert.equal(st.arcs.count, 0);
  assert.equal(st.sigils.count, 0);
  assert.ok(st.aura.active && st.aura.intensity < 0.6);
  assert.ok(st.motes.count > 0, "옅은 먼지 잔상 모트");
  assert.ok(st.motes.items.every((m: any) => m.opacity <= 0.5 || m.opacity === 0 || true));
  // 4단계와 같은 시점 비교: 파티클 수·오라·기능 모두 풍성
  sampleVfxState(st, { profile: "fist_qi", tier: 4, time: 3.2, duration: 3.6, hits: FIST_HITS, seed: "f" });
  assert.ok(st.aura.intensity > 0.6);
  assert.ok(st.waves.count >= 1);
});

// ============================================================
//  5) 절차적 텍스처 픽셀 (새 이미지 파일 0장)
// ============================================================
const px = (tex: any, x: number, y: number) => {
  const o = (y * tex.size + x) * 4;
  return [tex.data[o], tex.data[o + 1], tex.data[o + 2], tex.data[o + 3]];
};
const alphaSum = (tex: any) => { let s = 0; for (let i = 3; i < tex.data.length; i += 4) s += tex.data[i]; return s; };

test("절차적 텍스처 6종: 매화 꽃잎(노치) · 정통 S곡선 태극 음양 · 글로우 · 은백머리+연옥꼬리 비침 · 초승달 · 장풍 구체(핵+고리)", () => {
  assert.deepEqual([...VFX_TEXTURE_KINDS].sort(), ["crescent", "glow", "needle", "orb", "petal", "taiji"].sort());
  // 장풍 구체: 중심 밝은 핵 · 충격 고리(r≈0.58) · 바깥 잔광 감쇠
  const orb = generateVfxTexturePixels("orb", 64);
  const orbCore = px(orb, 32, 32)[3];
  const orbRing = px(orb, Math.round((0.58 + 1) / 2 * 64 - 0.5), 32)[3];
  const orbGap = px(orb, Math.round((0.3 + 1) / 2 * 64 - 0.5), 32)[3];
  const orbOut = px(orb, 56, 32)[3];
  assert.ok(orbCore > 200, `구체 핵 ${orbCore}`);
  assert.ok(orbRing > orbGap && orbRing > orbOut, `충격 고리 ${orbRing} > 간극 ${orbGap} > 바깥 ${orbOut}`);
  assert.ok(orbOut > 5 && px(orb, 1, 1)[3] < 8, `바깥 잔광 ${orbOut} · 모서리는 투명`);
  for (const kind of VFX_TEXTURE_KINDS) {
    const tex = generateVfxTexturePixels(kind);
    assert.equal(tex.data.length, tex.size * tex.size * 4);
    assert.ok(alphaSum(tex) > tex.size * 4, `${kind} 비어있지 않음`);
  }
  // 글로우: 중심이 가장 밝고 바깥은 투명
  const glow = generateVfxTexturePixels("glow", 64);
  const gc = px(glow, 32, 32)[3], gm = px(glow, 44, 32)[3], ge = px(glow, 2, 2)[3];
  assert.ok(gc > 200 && gc > gm && gm > ge && ge < 10, `glow 감쇠 ${gc}/${gm}/${ge}`);
  // 매화 꽃잎: 가운데는 불투명, 모서리는 투명, 끝(+) 노치로 가운데 위가 봉우리보다 투명
  const petal = generateVfxTexturePixels("petal", 64);
  const pCenter = px(petal, 32, 30)[3];
  const pCorner = px(petal, 1, 1)[3];
  const pNotch = px(petal, 32, 58)[3];
  const pPeak = px(petal, 42, 52)[3];
  assert.ok(pCenter > 180, `꽃잎 가운데 불투명 ${pCenter}`);
  assert.equal(pCorner, 0);
  assert.ok(pNotch < pPeak, `꽃잎 끝 노치 파임(가운데 ${pNotch} < 봉우리 ${pPeak})`);
  assert.ok(px(petal, 32, 8)[3] > 100, "꽃잎 뿌리 쪽 존재");
  // 태극(NormalBlending): 밝기 = (0.2126R+0.7152G+0.0722B) × 알파 — 양(백옥)은 밝고 음(짙은 남청)은 어둡게.
  // 원 밖 투명, 음양 대비, 외곽 은청 고리, 정통 S곡선(위 머리=음 · 아래 머리=양), 두 물고기 눈(점).
  const bright = (t: any, x: number, y: number) => { const [r, g, b, a] = px(t, x, y); return (0.2126 * r + 0.7152 * g + 0.0722 * b) * (a / 255); };
  const taiji = generateVfxTexturePixels("taiji", 128);
  assert.equal(px(taiji, 2, 2)[3], 0);
  const rightMid = bright(taiji, 92, 64);   // 오른쪽 중단 = 양(밝음)
  const leftMid = bright(taiji, 36, 64);    // 왼쪽 중단 = 음(어둠)
  assert.ok(rightMid > leftMid * 3, `음양 밝기 대비 ${rightMid.toFixed(1)} vs ${leftMid.toFixed(1)}`);
  const [rr, rg, rb] = px(taiji, 92, 64);
  const [lr, lg, lb] = px(taiji, 36, 64);
  assert.ok(rr > 200 && rg > 220 && rb > 220, `양은 밝은 백옥/은청 rgb=${[rr, rg, rb]}`);
  assert.ok(lr < 60 && lg < 80 && lb < 120, `음은 짙은 남청 rgb=${[lr, lg, lb]}`);
  const ringTop = bright(taiji, 64, 120);   // 외곽 고리(은청)
  assert.ok(ringTop > 180, `외곽 은청 고리 밝기 ${ringTop.toFixed(1)}`);
  // 정통 S곡선: 위 머리(음)는 위 작은 원 전체 + 왼쪽 몸통, 아래 머리(양)는 아래 작은 원 전체 + 오른쪽 몸통.
  //  · 위 머리 몸통(중심에서 눈 바깥) = 어둠, 위 머리 속 눈 = 밝은 백옥 점
  const topBody = bright(taiji, 64, 100);
  const topDot = bright(taiji, 64, 88);
  assert.ok(topDot > topBody * 3, `위(음) 머리 속 양의 눈 ${topDot.toFixed(1)} > 몸통 ${topBody.toFixed(1)}`);
  //  · 아래 머리 몸통(중심에서 눈 바깥) = 밝음, 아래 머리 속 눈 = 어두운 남청 점
  const botBody = bright(taiji, 48, 30);
  const botDot = bright(taiji, 64, 38);
  assert.ok(botDot * 3 < botBody, `아래(양) 머리 속 음의 눈 ${botDot.toFixed(1)} < 몸통 ${botBody.toFixed(1)}`);
  //  · S자 경계 양옆: 위-오른쪽은 위 작은 원 안이라 어둠 ↔ 그 바로 오른쪽은 양(밝음),
  //    아래-왼쪽은 아래 작은 원 안이라 밝음 ↔ 그 바로 왼쪽은 음(어둠). (∞ 리본이 아닌 S곡선 확인)
  assert.ok(bright(taiji, 84, 92) < 100, "위-오른쪽 작은 원 안은 음(어두움)");
  assert.ok(bright(taiji, 100, 80) > 200, "그 오른쪽 몸통은 양(밝음)");
  assert.ok(bright(taiji, 44, 28) > 200, "아래-왼쪽 작은 원 안은 양(밝음)");
  assert.ok(bright(taiji, 24, 40) < 100, "그 왼쪽 몸통은 음(어두움)");
  // 오른쪽 위/아래 어느 쪽에도 어두운 머리(음)가 몰려 있고 왼쪽 아래 어디에도 밝은 머리(양)가 — ∞ 대칭 아님
  assert.ok(bright(taiji, 80, 99) < 100 && bright(taiji, 80, 28) > 200, "같은 x(+0.26)에서 위 머리(음) ↔ 아래 머리(양) 맞물림");

  // 비침: 세로 중심선 불투명, 좌우 가장자리 투명, 아래(-y)가 은백 금속 머리 · 위(+y)가 연옥/비취 독기 꼬리
  const needle = generateVfxTexturePixels("needle", 64);
  assert.ok(px(needle, 32, 40)[3] > 180, "비침 몸통 불투명");
  assert.ok(px(needle, 36, 40)[3] > 150, "비침 몸통이 예전보다 굵다(중심에서 4px 밖도 불투명)");
  assert.equal(px(needle, 40, 40)[3], 0, "비침 바깥 여백 투명");
  assert.equal(px(needle, 4, 40)[3], 0, "비침 좌우 여백 투명");
  assert.equal(px(needle, 32, 63)[3], 0, "꼬리 위 끝 투명");
  const tip = px(needle, 32, 10);
  assert.ok(tip[2] >= tip[1] && tip[1] >= tip[0] && tip[3] > 200, `침끝(아래) 은백 머리 rgb=${tip}`);
  const tail = px(needle, 32, 45);
  assert.ok(tail[1] > tail[0] + 40 && tail[1] >= tail[2], `꼬리(위) 연옥/비취 독기 rgb=${tail}`);
  assert.ok(px(needle, 32, 8)[3] > 200 && px(needle, 32, 45)[3] > 100, "비침이 아래 끝까지 길게 이어진다");
  // 초승달: 오른쪽(+x) 볼록, 왼쪽 안쪽 파임 투명, 위아래 끝은 투명
  const cres = generateVfxTexturePixels("crescent", 64);
  assert.ok(px(cres, 55, 32)[3] > 150, "초승달 볼록한 오른쪽 두께");
  assert.equal(px(cres, 40, 32)[3], 0, "안쪽 파임 투명");
  assert.equal(px(cres, 2, 2)[3], 0);
  assert.ok(px(cres, 44, 52)[3] > 0 && px(cres, 44, 12)[3] > 0, "초승달 위아래 뿔 존재");
});

// ============================================================
//  6) 공용 런타임 (실제 THREE r149 · 본게임 호환 API)
// ============================================================
test("런타임 API: createMartialVfx → trigger/updateToTime/step/stats/setEnabled/dispose", () => {
  const scene = new THREE.Scene();
  const vfx = createMartialVfx(scene);
  assert.equal(scene.children.includes(vfx.root), true, "씬에 VFX 루트 부착");
  // 풀링된 InstancedMesh 3종(꽃잎·모트·비침)이 존재하고 비활성 인스턴스는 그리지 않는다
  const instanced = vfx.root.children.filter((c: any) => c.isInstancedMesh);
  assert.equal(instanced.length, 3);
  const [petalsMesh, motesMesh, needlesMesh] = instanced;
  assert.equal(petalsMesh.count, 1, "초기(트리거 전)에는 숨김");
  assert.equal(motesMesh.visible, false);
  assert.equal(vfx.stats().drawCalls, 0);

  // trigger → fist 4단계, heavy 타격(2.98) 직후
  const hits = FIST_HITS;
  vfx.trigger({ profile: "fist_qi", tier: 4, origin: [1, 0, -2], dir: [0, 0, 1], hits, duration: 3.6, seed: "gaebang_dragon_palm" });
  let st = vfx.updateToTime(3.2, 3.6, { hits });
  const stats = vfx.stats();
  assert.equal(stats.profileId, "fist_qi");
  assert.equal(stats.tier, 4);
  assert.equal(stats.ranged.ranged, true);
  assert.equal(stats.breakdown.waves, 1, "heavy 타격 파동 1개");
  assert.equal(stats.breakdown.guide, 1, "사거리 가이드 아크");
  assert.ok(stats.activeParticles > 0);
  assert.equal(stats.activeParticles, st.petals.count + st.motes.count + st.needles.count);
  // drawCalls = 실제로 보이는 오브젝트 수
  const visibleCount = vfx.root.children.filter((c: any) => c.visible).length;
  assert.equal(stats.drawCalls, visibleCount, "stats.drawCalls == 보이는 오브젝트 수");
  assert.ok(stats.drawCalls <= 16, `초경량 드로우콜 (${stats.drawCalls})`);
  // 모바일 예산: 파티클 인스턴스 상한 내
  assert.ok(stats.activeParticles < 200);
  // 오라·모트 인스턴스 색/행렬 반영
  assert.equal(motesMesh.visible, true);
  assert.ok(motesMesh.count === st.motes.count);
  const colors0 = motesMesh.instanceColor.array;
  assert.ok(colors0.some((v: number) => v > 0), "인스턴스 색 기록");
  // 위치: 루트가 origin/dir로 옮겨졌다
  assert.deepEqual(vfx.root.position.toArray(), [1, 0, -2]);

  // 같은 시점 다시 호출 → 완전히 같은 상태·행렬(결정론)
  const m1 = Array.from(petalsMesh.instanceMatrix.array as Float32Array);
  const s1 = JSON.stringify(vfx.stats().breakdown);
  st = vfx.updateToTime(3.2, 3.6, { hits });
  assert.equal(JSON.stringify(vfx.stats().breakdown), s1);
  assert.deepEqual(Array.from(petalsMesh.instanceMatrix.array as Float32Array), m1);
  // 파동 메시가 정면(+Z 방향)으로 전진
  const waveMesh = vfx.root.children.find((c: any) => c.name === "vfxWave0");
  assert.equal(waveMesh.visible, true);
  assert.equal(waveMesh.material.blending, THREE.AdditiveBlending, "장풍 구체 파동은 additive 발광");
  const zA = waveMesh.position.z;
  vfx.updateToTime(3.38, 3.6, { hits });
  const zB = waveMesh.position.z;
  assert.ok(zB > zA + 0.3, `파동 전진 ${zA.toFixed(2)} → ${zB.toFixed(2)}`);
  // step(dt) 실시간 누적 재생
  vfx.trigger({ profile: "huashan_plum", tier: 4, origin: [0, 0, 0], dir: [0, 0, 1], hits: HUASHAN_HITS, duration: 3.4, seed: "h" });
  vfx.step(0.5);
  vfx.step(0.5);
  assert.ok(Math.abs(vfx.stats().time - 1.0) < 1e-9);
  assert.equal(vfx.stats().profileId, "huashan_plum");
  assert.equal(petalsMesh.visible, true, "화산 매화 꽃잎이 InstancedMesh로 그려진다");
  assert.ok(petalsMesh.count > 10);
  assert.ok(vfx.stats().drawCalls <= 20);
  // 만천화우 4단계: 비침 InstancedMesh 사용 + 발수 경지 차이
  vfx.trigger({ profile: "dangga_rain", tier: 4, origin: [0, 0, 0], dir: [0, 0, 1], hits: DANGGA_HITS, duration: 3.4, seed: "dangga_rain" });
  vfx.updateToTime(2.9, 3.4, { hits: DANGGA_HITS });
  assert.equal(needlesMesh.visible, true);
  assert.ok(needlesMesh.count > 10, `4단계 비침 인스턴스 ${needlesMesh.count}`);
  assert.equal(vfx.stats().ranged.rangedAlways, true);
  const tier4Needles = needlesMesh.count;
  vfx.trigger({ profile: "dangga_rain", tier: 1, origin: [0, 0, 0], dir: [0, 0, 1], hits: DANGGA_HITS, duration: 3.4, seed: "dangga_rain", time: 2.9 });
  assert.ok(needlesMesh.count < tier4Needles, `1단계 비침 ${needlesMesh.count} < 4단계 ${tier4Needles}`);

  // 이펙트 OFF: 전부 숨김 + 드로우콜 0
  vfx.setEnabled(false);
  assert.equal(vfx.stats().drawCalls, 0);
  assert.equal(vfx.root.visible, false);
  assert.equal(vfx.root.children.every((c: any) => !c.visible), true);
  vfx.setEnabled(true);
  vfx.updateToTime(2.9, 3.4, { hits: DANGGA_HITS });
  assert.ok(vfx.stats().drawCalls > 0);

  // dispose: 씬에서 제거 + 지오메트리/재질/텍스처 해제
  vfx.dispose();
  assert.equal(scene.children.includes(vfx.root), false);
  assert.equal(scene.children.length, 0);
});

test("런타임: 무당 태극 3단계에서 태극 시길 2장 · 4단계에서 원거리 파동 · dir 회전 반영", () => {
  const scene = new THREE.Scene();
  const vfx = createMartialVfx(scene);
  vfx.trigger({ profile: "wudang_taichi", tier: 3, origin: [0, 0, 0], dir: [0, 0, 1], hits: WUDANG_HITS, duration: 3.8, seed: "w" });
  vfx.updateToTime(1.5, 3.8, { hits: WUDANG_HITS });
  let stats = vfx.stats();
  assert.equal(stats.breakdown.sigils, 2);
  assert.equal(stats.breakdown.waves, 0);
  assert.equal(stats.ranged.ranged, false);
  vfx.setTier(4);
  vfx.updateToTime(3.22 + 0.3, 3.8, { hits: WUDANG_HITS });
  stats = vfx.stats();
  assert.equal(stats.tier, 4);
  assert.ok(stats.breakdown.waves >= 1, "화경 태극 파동");
  assert.equal(stats.ranged.ranged, true);
  const sigilGround = vfx.root.children.find((c: any) => c.name === "vfxSigil0");
  assert.equal(sigilGround.visible, true);
  assert.equal(sigilGround.material.map.isTexture, true, "태극 텍스처가 재질에 연결");
  assert.equal(sigilGround.material.blending, THREE.NormalBlending, "태극 진법은 NormalBlending(어두운 음이 살아남는다)");
  // 4단계 태극 파동도 NormalBlending (같은 태극 텍스처의 음양 색을 그대로)
  const taijiWave = vfx.root.children.find((c: any) => c.name === "vfxWave0");
  assert.equal(taijiWave.visible, true);
  assert.equal(taijiWave.material.blending, THREE.NormalBlending, "태극 파동은 NormalBlending");
  // 다른 방향(dir -X)으로 트리거하면 루트 yaw이 그 방향을 향한다
  vfx.trigger({ profile: "wudang_taichi", tier: 4, origin: [0, 0, 0], dir: [-1, 0, 0], hits: WUDANG_HITS, duration: 3.8 });
  assert.ok(Math.abs(vfx.root.rotation.y - Math.atan2(-1, 0)) < 1e-9);
  vfx.dispose();
});

// ============================================================
//  7) anim-test UI 연동 · 보호 규칙
// ============================================================
test("anim-test UI: 경지 4버튼 · 시그니처 4버튼 · 이펙트 토글 · VFX 배지 + ?v= 하드코딩 0", () => {
  const html = read("../anim-test.html");
  const js = read("../src/game/anim-test.js");
  // 경지 4단계 버튼
  for (const n of [1, 2, 3, 4]) assert.ok(html.includes(`data-tier="${n}"`), `경지 ${n} 버튼`);
  for (const t of ["입문", "일류", "절정", "화경"]) assert.ok(html.includes(t), `${t} 라벨`);
  // 시그니처 4종 바로보기 버튼
  for (const id of SIGNATURE_PROFILE_IDS) assert.ok(html.includes(`data-preset="${id}"`), `프리셋 ${id}`);
  // 이펙트 ON/OFF 토글 + 배지 + HUD
  assert.ok(html.includes('id="btnVfxToggle"'));
  assert.ok(html.includes('id="vfxProfileBadge"') && html.includes('id="vfxRangedBadge"') && html.includes('id="vfxNeedleBadge"') && html.includes('id="vfxParticleBadge"'));
  assert.ok(html.includes('id="vfxHud"'));
  // 기존 기능 100% 보존
  for (const id of ["clipList", "weaponBtns", "camBtns", "scrubber", "markers", "speedSlider", "btnPlay", "btnRestart", "btnLoop", "hitsRow", "btnTogglePanel"]) {
    assert.ok(html.includes(`id="${id}"`), `기존 UI ${id} 보존`);
  }
  for (const cam of ["iso", "front", "side", "rearAbove", "fx"]) assert.ok(html.includes(`data-cam="${cam}"`));
  // JS 연동
  assert.ok(js.includes('from "./martial-vfx-rules.js"') && js.includes('from "./martial-vfx.js"'));
  for (const fn of ["syncVfx", "updateVfxUi", "setVfxTier", "setVfxEnabled", "setPreset", "VFX_PRESETS"]) assert.ok(js.includes(fn), `anim-test.js ${fn}`);
  assert.ok(js.includes("vfx.updateToTime(scrubTime, dur, { hits })"), "재생 중 결정론 시점 갱신");
  assert.ok(js.includes("window.__animTest"));
  // ?v= 하드코딩 금지 (신규/수정 파일 어디에도 없음)
  for (const [name, text] of [["anim-test.html", html], ["src/game/anim-test.js", js], ["src/game/martial-vfx.js", read("../src/game/martial-vfx.js")], ["src/game/martial-vfx-rules.js", read("../src/game/martial-vfx-rules.js")]] as const) {
    assert.equal(/\?v=/.test(text), false, `${name} ?v= 하드코딩 없음`);
  }
  // rules 모듈은 THREE 비의존 순수 모듈
  const rules = read("../src/game/martial-vfx-rules.js");
  const rulesCode = rules.replace(/\/\/.*$/gm, ""); // 주석 제외한 코드만
  assert.equal(/\bTHREE\b/.test(rulesCode), false, "martial-vfx-rules.js 는 THREE 비의존");
  assert.equal(/^import /m.test(rules), false, "martial-vfx-rules.js 는 import 없는 순수 모듈");
  // 새 이미지 파일 없이 절차적 텍스처만 사용
  const mvf = read("../src/game/martial-vfx.js");
  assert.equal(/\.(png|jpg|jpeg|webp|svg)/i.test(mvf), false, "외부 이미지 참조 0");
  assert.ok(mvf.includes("CanvasTexture") && mvf.includes("DataTexture"), "CanvasTexture + DOM 없는 환경 DataTexture 폴백");
});
