// 36단계 무협 경지 코어 회귀 테스트 — 2026-12-30
// 사용자 확정 정전: 9대 경지(범인·입문·삼류·이류·일류·절정·초절정·화경·현경) × 4소경지(초입·중기·후기·완숙) = 36단계.
// 검증 범위:
//  1) 36단계 정전 — 모든 rank 1..36 도달 · 단조 증가 · 경계·진행도·다음 보상
//  2) 용어 가드 — 경지 이름·안내문에 "원만"·"극기"·"대성" 0건 (개별 무공 전용어)
//  3) 소림 인물 보정표 (진소이·각명·무경·청운·각웅·혜공)
//  4) 코어(src/core/realm.ts) ↔ 브라우저 미러(src/game/realm.js) 전 구간 일치
//  5) 플레이어 5축 자동 유도 — 새 캐릭터 범인, 무공·내공·경공 학습·숙련으로 단조 상승
//  6) 경공 도약 프로필 — 범인 1.0 고정 · 현경까지 단조 증가 · 9색 등급 0..8 · 실제 중력 물리
//  7) 소림 인물 카드 36단계 표기 · 배선 계약 · 단일 ?v=
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Core from "../src/core/realm.ts";
import * as Game from "../src/game/realm.js";
import {
  qualitativeTier, overallTier, strengthSummary, profileInfoText, profileMap, nameplateText,
} from "../src/game/npc-profiles.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const artsFile = JSON.parse(read("../data/martial-arts.json"));
const ARTS: any[] = artsFile.arts;
const profilesFile = JSON.parse(read("../data/npc-profiles/shaolin.json"));
const PROFILES: any[] = profilesFile.profiles;
const byName: Record<string, any> = Object.fromEntries(PROFILES.map((p) => [p.name, p]));

const CANON_MAJOR = ["범인", "입문", "삼류", "이류", "일류", "절정", "초절정", "화경", "현경"];
const CANON_MAJOR_HANJA = ["凡人", "入門", "三流", "二流", "一流", "絶頂", "超絶頂", "化境", "玄境"];
const CANON_SUB = ["초입", "중기", "후기", "완숙"];

// ── 1. 정전 ──────────────────────────────────────────────────────────
test("36단계 정전: 9대 경지 × 4소경지 = 36단계, 이름·한자가 정확하다", () => {
  assert.equal(Core.MAJOR_REALMS.length, 9);
  assert.equal(Core.SUB_REALMS.length, 4);
  assert.equal(Core.TOTAL_RANKS, 36);
  assert.deepEqual(Core.MAJOR_REALMS.map((m: any) => m.name), CANON_MAJOR);
  assert.deepEqual(Core.MAJOR_REALMS.map((m: any) => m.hanja), CANON_MAJOR_HANJA);
  assert.deepEqual([...Core.SUB_REALMS], CANON_SUB);
  assert.equal(Core.MAJOR_REALMS[0].hanja, "凡人");
  assert.equal(Core.MAJOR_REALMS[8].hanja, "玄境");
  for (let r = 1; r <= 36; r++) {
    const major = CANON_MAJOR[Math.floor((r - 1) / 4)];
    const sub = CANON_SUB[(r - 1) % 4];
    assert.equal(Core.titleForRank(r), `${major} ${sub}`, `rank ${r}`);
  }
});

test("36단계 매핑: 0..100에서 모든 rank 1..36이 단조롭게 도달한다", () => {
  const seen = new Set<number>();
  let prevRank = 0, prevCont = -1;
  for (let s = 0; s <= 100; s += 0.05) {
    const r = Core.realmFromScore(s);
    const cont = Core.continuousRank(s);
    assert.ok(r.rank >= 1 && r.rank <= 36, `rank 범위 ${s} → ${r.rank}`);
    assert.ok(r.rank >= prevRank, `rank 단조 ${s}: ${prevRank} → ${r.rank}`);
    assert.ok(cont >= prevCont - 1e-12, `연속단계 단조 ${s}`);
    assert.ok(Number.isInteger(r.progressPct) && r.progressPct >= 0 && r.progressPct <= 100, `progressPct ${s}`);
    assert.ok(r.rank === 36 || r.progressPct <= 99, `36단계 전에는 100%가 없다 (${s})`);
    seen.add(r.rank);
    prevRank = r.rank; prevCont = cont;
  }
  // 각 단계의 문턱 점수에서 정확히 그 단계가 시작된다
  for (let rank = 1; rank <= 36; rank++) {
    const s = Core.scoreAtRank(rank);
    const r = Core.realmFromScore(s);
    assert.equal(r.rank, rank, `scoreAtRank(${rank})=${s} → rank ${r.rank}`);
    assert.equal(r.title, Core.titleForRank(rank));
    assert.ok(seen.has(rank), `rank ${rank} 도달 가능`);
  }
  assert.equal(seen.size, 36, "모든 rank 1..36 도달");
  assert.equal(Core.realmFromScore(0).title, "범인 초입");
  assert.equal(Core.realmFromScore(100).title, "현경 완숙");
  assert.equal(Core.realmFromScore(100).rank, 36);
  assert.equal(Core.realmFromScore(100).nextTitle, null);
  assert.equal(Core.realmFromScore(100).progressPct, 100);
  // 하한·상한·NaN 안전
  assert.equal(Core.realmFromScore(-50).rank, 1);
  assert.equal(Core.realmFromScore(999).rank, 36);
  assert.equal(Core.realmFromScore(NaN).rank, 1);
  assert.equal(Core.realmFromScore(undefined as any).rank, 1);
  // 다음 단계 이름과 진행도: 0 → 범인 초입 0%, 절반쯤 → 진행도 증가
  const r0 = Core.realmFromScore(0);
  assert.equal(r0.nextTitle, "범인 중기");
  assert.equal(r0.progressPct, 0);
  assert.ok(Core.realmFromScore(5.625).progressPct > r0.progressPct, "점수가 오르면 진행도가 오른다");
  assert.equal(Core.realmFromScore(5.625).progressPct, 50, "범인 중기 50%");
  // 대경지 경계: 15 → 입문 초입, 96 → 현경 초입
  assert.equal(Core.realmFromScore(15).title, "입문 초입");
  assert.equal(Core.realmFromScore(25).title, "삼류 초입");
  assert.equal(Core.realmFromScore(35).title, "이류 초입");
  assert.equal(Core.realmFromScore(48).title, "일류 초입");
  assert.equal(Core.realmFromScore(64).title, "절정 초입");
  assert.equal(Core.realmFromScore(80).title, "초절정 초입");
  assert.equal(Core.realmFromScore(96).title, "현경 초입");
});

// ── 2. 용어 가드 ─────────────────────────────────────────────────────
test("무협 용어 가드: 36단계 경지 이름·설명·다음 보상 안내에 '원만'·'극기'·'대성'이 0건이다", () => {
  const forbidden = ["원만", "극기", "대성"];
  const texts: string[] = [];
  for (let r = 1; r <= 36; r++) {
    const step = Core.realmFromScore(Core.scoreAtRank(r));
    texts.push(step.title, step.titleHanja, step.note, step.nextHint, step.major, step.majorHanja, step.sub, step.colorName);
  }
  for (const t of [...Core.MAJOR_UNLOCK_HINTS, ...Core.SUB_STEP_HINTS, Core.PEAK_HINT]) texts.push(t);
  for (const t of texts) for (const w of forbidden) assert.ok(!t.includes(w), `금지어 "${w}" in "${t}"`);
  // 1성~N성 표기도 경지에 없다
  for (const t of texts) assert.ok(!/성/.test(t.replace("성광", "")), `'성' 등급 표기 경지에 없음: "${t}"`);
  // 개별 무공 등급(martial.js)에는 '대성'이 그대로 남아 있다 (경지와 무공의 용어 분리)
  const martialSrc = read("../src/game/martial.js");
  assert.match(martialSrc, /STAGE_NAMES = \["입문", "소성", "대성", "극의"\]/);
  assert.ok(Core.FORBIDDEN_REALM_WORDS.includes("대성"));
});

// ── 3. 소림 인물 보정표 ──────────────────────────────────────────────
test("소림 인물 보정: 진소이 범인 · 각명 삼류 · 무경 경공 이류 · 청운 경공 초절정 · 혜공 현경 초입", () => {
  const t = (score: number) => Core.realmFromScore(score);
  // 진소이 점소이: 무공 11 → 범인 후기 (1~4 범인)
  assert.equal(byName["진소이"].stats.martial, 11);
  assert.ok(t(byName["진소이"].stats.martial).majorIndex === 0, "진소이 → 범인");
  assert.equal(t(11).title, "범인 후기");
  // 각명 소림 무승: 무공 28 → 삼류 중기
  assert.equal(byName["각명"].stats.martial, 28);
  assert.equal(t(28).title, "삼류 중기");
  assert.equal(t(28).majorIndex, 2);
  // 무경 매화장 수련승: 경공 36 → 이류
  assert.equal(byName["무경"].stats.lightness, 36);
  assert.equal(t(36).title, "이류 초입");
  assert.equal(t(36).majorIndex, 3);
  // 청운 매화장 사범: 경공 86 → 초절정 (절정~초절정)
  assert.equal(byName["청운"].stats.lightness, 86);
  assert.equal(t(86).title, "초절정 중기");
  assert.ok([5, 6].includes(t(86).majorIndex), "청운 경공 → 절정/초절정");
  // 각웅 연무대 사범: 무공 84 → 초절정 중기
  assert.equal(byName["각웅"].stats.martial, 84);
  assert.equal(t(84).title, "초절정 중기");
  // 혜공 방장: 무공 96 · 내공 97 → 현경 초입 (28~35, 플레이어의 현경 완숙은 비워 둔다)
  assert.equal(byName["혜공"].stats.martial, 96);
  assert.equal(byName["혜공"].stats.innerQi, 97);
  assert.equal(t(96).title, "현경 초입");
  assert.equal(t(97).title, "현경 초입");
  const hb = t(97);
  assert.ok(hb.rank >= 28 && hb.rank <= 35, `혜공 rank ${hb.rank} ∈ 28..35`);
  assert.ok(hb.rank < 36, "현경 완숙(36)은 플레이어의 몫으로 남는다");
});

// ── 4. 코어 ↔ 미러 ───────────────────────────────────────────────────
test("코어 src/core/realm.ts ↔ 브라우저 미러 src/game/realm.js: 0..100 전 구간 같은 결과", () => {
  const scores: number[] = [];
  for (let s = 0; s <= 100; s += 0.25) scores.push(s);
  scores.push(-1, 101, NaN, 14.99, 15.01, 96.01, 88.5);
  for (const s of scores) {
    const a = Core.realmFromScore(s), b = Game.realmFromScore(s);
    for (const k of ["rank", "majorIndex", "major", "majorHanja", "majorId", "subIndex", "sub", "title",
      "titleHanja", "note", "colorTier", "colorName", "hex", "progressPct", "nextRank", "nextTitle", "nextHint"]) {
      assert.deepEqual((b as any)[k], (a as any)[k], `realmFromScore(${s}).${k}`);
    }
    const ja = Core.lightnessJumpProfile(s), jb = Game.lightnessJumpProfile(s);
    for (const k of ["jumpVelScale", "moveSpeedScale", "leapVel", "dashLeapVel", "moveSpeed",
      "maxReachableHeight", "maxReachableGap", "dashLeapHeight", "dashLeapGap", "airTime", "colorTier"]) {
      assert.deepEqual((jb as any)[k], (ja as any)[k], `lightnessJumpProfile(${s}).${k}`);
    }
  }
  assert.deepEqual(Game.MAJOR_REALMS, Core.MAJOR_REALMS);
  assert.deepEqual(Game.SUB_REALMS, [...Core.SUB_REALMS]);
  assert.deepEqual(Game.REALM_SCORE_ANCHORS, Core.REALM_SCORE_ANCHORS);
  assert.deepEqual(Game.MAJOR_UNLOCK_HINTS, Core.MAJOR_UNLOCK_HINTS);
  assert.deepEqual(Game.SUB_STEP_HINTS, [...Core.SUB_STEP_HINTS]);
  // 브라우저 미러는 THREE·DOM·다른 모듈 import 없이 순수하다
  const js = read("../src/game/realm.js");
  assert.ok(!/^\s*import\s/m.test(js), "realm.js 는 의존성 없는 순수 모듈");
});

// ── 5. 플레이어 5축 ──────────────────────────────────────────────────
const freshState = () => ({
  player: { standing: 15, maxHp: 100, maxEnergy: 100, energyRegenBonus: 0 },
  martial: { learned: {}, active: [], focus: null },
  inventory: { dried_ration: 2, wound_powder: 1 },
  arena: { dummy: {}, spar: {}, challenge: {} },
  courtyard: { herb: {}, brew: {}, tea: {}, go: {}, curio: {}, food: {}, plum: {}, archery: {}, stele: {}, pray: {}, blessing: {} },
  cityQuests: {}, story: { stage: 0 }, quests: { bandit_hunt: null, delivery: null },
});
const pickArt = (pred: (a: any) => boolean) => ARTS.find(pred)!;

test("플레이어 5축: 새 캐릭터는 범인 초입~중기이고, 모든 축이 0..100 범위다", () => {
  const axes = Core.computePlayerFiveAxes(freshState(), ARTS);
  for (const k of Core.AXIS_KEYS) {
    assert.ok(Number.isFinite((axes as any)[k]) && (axes as any)[k] >= 0 && (axes as any)[k] <= 100, `${k}=${(axes as any)[k]}`);
    assert.equal(Core.realmFromScore((axes as any)[k]).major, "범인", `${k} 새 캐릭터 → 범인`);
  }
  assert.equal(axes.martial, 0);
  assert.equal(axes.innerQi, 0);
  assert.equal(axes.lightness, 0);
  const overallScore = Core.overallScoreFromAxes(axes);
  assert.equal(overallScore, 0, "전투 3축 0 → 종합 0");
  const overall = Core.realmFromScore(overallScore);
  assert.ok(["범인 초입", "범인 중기"].includes(overall.title), `새 캐릭터 종합 ${overall.title}`);
  // 종합은 무공 0.40 + 내공 0.35 + 경공 0.25
  const o = Core.overallScoreFromAxes({ martial: 50, innerQi: 40, lightness: 20, medicine: 99, grit: 99 });
  assert.equal(o, Math.round((50 * 0.40 + 40 * 0.35 + 20 * 0.25) * 100) / 100);
  assert.equal(o, 39);
  // 의술·담력은 종합 경지에 끼지 않는다
  assert.equal(Core.overallScoreFromAxes({ martial: 0, innerQi: 0, lightness: 0, medicine: 100, grit: 100 }), 0);
});

test("플레이어 5축: 무공·내공·경공 무공을 배우고 숙련하면 축과 종합 경지·진행도가 오른다", () => {
  const sword = pickArt((a) => a.kind === "sword" && a.tier === "sect");
  const qigong = pickArt((a) => a.kind === "qigong" && a.tier === "sect");
  const light = pickArt((a) => a.kind === "lightness" && a.tier === "sect");
  assert.ok(sword && qigong && light, "문파 검법·심법·경공 표본");

  const st = freshState();
  const before = Core.playerRealmSummary(st, ARTS);
  // 검법 습득(숙련 0) → 무공 축이 오른다
  st.martial.learned[sword.id] = { xp: 0 };
  st.martial.active = [sword.id];
  const a1 = Core.computePlayerFiveAxes(st, ARTS);
  assert.ok(a1.martial > before.axes.martial, "검법 습득 → 무공 상승");
  assert.equal(a1.innerQi, 0);
  assert.equal(a1.lightness, 0);
  // 숙련 극의(350)까지 올리면 더 오른다
  st.martial.learned[sword.id].xp = 350;
  const a2 = Core.computePlayerFiveAxes(st, ARTS);
  assert.ok(a2.martial > a1.martial, "검법 극의 → 무공 더 상승");
  // 운용을 빼면(대기) 효과가 줄어든다
  st.martial.active = [];
  const a2b = Core.computePlayerFiveAxes(st, ARTS);
  assert.ok(a2b.martial < a2.martial, "운용 밖 무공은 0.4배");
  assert.ok(a2b.martial > a1.martial - 1, "배웠으면 0은 아니다");
  // 심법·경공도 각 축을 올린다
  st.martial.active = [sword.id, qigong.id, light.id];
  st.martial.learned[qigong.id] = { xp: 150 };
  st.martial.learned[light.id] = { xp: 150 };
  const a3 = Core.computePlayerFiveAxes(st, ARTS);
  assert.ok(a3.innerQi > 0, "심법 → 내공");
  assert.ok(a3.lightness > 0, "경공 → 경공");
  const s3 = Core.playerRealmSummary(st, ARTS);
  assert.ok(s3.overallScore > before.overallScore, "종합 점수 상승");
  assert.ok(s3.overall.rank > before.overall.rank || s3.overall.progressPct > before.overall.progressPct,
    "종합 경지 또는 진행도 상승");
  assert.notEqual(s3.overall.title, before.overall.title, "새 캐릭터 범인에서 벗어난다");

  // 숙련을 한 단계씩 올릴 때마다 축 점수가 단조 증가한다 (염료 없이 실제 데이터로)
  let prev = -1;
  for (const xp of [0, 25, 50, 100, 150, 225, 350]) {
    const s = freshState();
    s.martial.learned[light.id] = { xp };
    s.martial.active = [light.id];
    const v = Core.computePlayerFiveAxes(s, ARTS).lightness;
    assert.ok(v > prev, `경공 숙련 ${xp} → ${v} > ${prev}`);
    prev = v;
  }
  // 경공 숙련 350(문파 경공 하나 극의)으로 범인을 넘어 입문 이상이 된다
  const lightMax = freshState();
  lightMax.martial.learned[light.id] = { xp: 350 };
  lightMax.martial.active = [light.id];
  assert.ok(Core.realmFromScore(Core.computePlayerFiveAxes(lightMax, ARTS).lightness).rank >= 5,
    "문파 경공 극의 → 입문 이상");
});

test("플레이어 5축: 의술(약초·조제·환약)·담력(평판·비무 승·주이야기)·경공(매화장 기록)이 오른다", () => {
  const base = Core.computePlayerFiveAxes(freshState(), ARTS);
  // 약초·조제 → 의술
  const st = freshState();
  st.inventory.herb = 5;
  st.courtyard.brew = { shaolin: { day: 0, count: 2 } };
  st.courtyard.herb = { shaolin: { day: 0, count: 3 } };
  const med = Core.computePlayerFiveAxes(st, ARTS).medicine;
  assert.ok(med > base.medicine, "약초·조제 → 의술 상승");
  // 담력: 평판·친선 비무 승리·주이야기 진행
  const st2 = freshState();
  st2.player.standing = 60;
  st2.arena.spar = { shaolin: { wins: 4, losses: 1, lastDay: 0 } };
  st2.story.stage = 4;
  st2.cityQuests = { q1: { state: "done" }, q2: { state: "done" }, q3: { state: "active" } };
  const g2 = Core.computePlayerFiveAxes(st2, ARTS).grit;
  assert.ok(g2 > base.grit, "평판·비무·주이야기 → 담력 상승");
  assert.ok(Core.computePlayerFiveAxes(st2, ARTS).martial > 0, "비무 전적 → 무공에도 소량");
  // 경공: 매화장 완주 기록
  const st3 = freshState();
  st3.courtyard.plum = { shaolin: { day: 0, count: 1, best: 21400 } };
  assert.ok(Core.computePlayerFiveAxes(st3, ARTS).lightness > 0, "매화장 완주 → 경공 축");
  // 미리보기 덮어쓰기(테스트 전용)는 opts 로만
  const ov = Core.computePlayerFiveAxes(freshState(), ARTS, { axesOverride: { lightness: 80 } });
  assert.equal(ov.lightness, 80);
  assert.equal(ov.martial, 0);
});

// ── 6. 경공 도약 프로필 ──────────────────────────────────────────────
test("경공 도약 프로필: 범인(0..12)은 배율 1.0 고정 — 1일차 이동·기존 1~8번 기둥이 그대로다", () => {
  for (let s = 0; s <= 12; s += 0.5) {
    const j = Core.lightnessJumpProfile(s);
    assert.equal(j.jumpVelScale, 1, `score ${s} 도약 배율 1.0`);
    assert.equal(j.moveSpeedScale, 1, `score ${s} 이동 배율 1.0`);
    assert.equal(j.realm.major, "범인");
    assert.equal(j.colorTier, 0);
    assert.equal(j.colorName, "나무");
  }
  const j0 = Core.lightnessJumpProfile(0);
  // 실제 게임 물리: 중력 18 · 도약 9.5 · 이동 5.5
  assert.equal(Core.JUMP_PHYSICS.gravity, 18);
  assert.equal(Core.JUMP_PHYSICS.leapVel, 9.5);
  assert.equal(Core.JUMP_PHYSICS.moveSpeed, 5.5);
  assert.ok(Math.abs(j0.maxReachableHeight - (9.5 * 9.5) / 36) < 0.001, "정점 = v²/2g");
  assert.ok(Math.abs(j0.maxReachableGap - 5.5 * (2 * 9.5) / 18) < 0.002, "수평 = 이동속도 × 체공");
  assert.ok(Math.abs(j0.maxReachableHeight - 2.5069) < 0.01, "기존 도약 정점 2.51m");
  assert.ok(Math.abs(j0.maxReachableGap - 5.8056) < 0.01, "기존 도약 수평 5.81m");
  const rulesSrc = read("../src/game/rules.js");
  assert.match(rulesSrc, /\bGRAVITY = 18\b/);
  assert.match(rulesSrc, /\bLEAP_VEL = 9\.5\b/);
  assert.match(rulesSrc, /\bMOVE_SPEED = 5\.5\b/);
});

test("경공 도약 프로필: 범인 → 현경까지 도약·이동 배율이 단조 증가하고 9색 등급(0..8)이 맞다", () => {
  const COLORS = ["나무", "쪽빛", "비취", "호박", "홍옥", "자수정", "월광", "황금", "성광"];
  const majorEntry: any[] = [];
  for (let m = 0; m < 9; m++) {
    const step = Core.realmFromScore(Core.scoreAtRank(m * 4 + 1));
    assert.equal(step.majorIndex, m, `대경지 ${m}`);
    const j = Core.lightnessJumpProfile(Core.scoreAtRank(m * 4 + 1));
    assert.equal(j.colorTier, m);
    assert.equal(j.colorName, COLORS[m]);
    assert.equal(j.majorIndex, m);
    majorEntry.push(j);
  }
  for (let m = 1; m < 9; m++) {
    assert.ok(majorEntry[m].jumpVelScale > majorEntry[m - 1].jumpVelScale, `도약 배율 ${m - 1}→${m}`);
    assert.ok(majorEntry[m].moveSpeedScale > majorEntry[m - 1].moveSpeedScale, `이동 배율 ${m - 1}→${m}`);
    assert.ok(majorEntry[m].maxReachableHeight > majorEntry[m - 1].maxReachableHeight, `정점 ${m - 1}→${m}`);
    assert.ok(majorEntry[m].maxReachableGap > majorEntry[m - 1].maxReachableGap, `수평 ${m - 1}→${m}`);
  }
  // 전 구간 단조 (배율이 오르기 시작하는 12 이후)
  let prevVel = 0, prevSpd = 0, prevH = 0, prevGap = 0;
  for (let s = 12; s <= 100; s += 0.5) {
    const j = Core.lightnessJumpProfile(s);
    assert.ok(j.jumpVelScale > prevVel, `도약 배율 단조 ${s}`);
    assert.ok(j.moveSpeedScale > prevSpd, `이동 배율 단조 ${s}`);
    assert.ok(j.maxReachableHeight > prevH, `정점 단조 ${s}`);
    assert.ok(j.maxReachableGap > prevGap, `수평 단조 ${s}`);
    assert.ok(Math.abs(j.maxReachableHeight - (j.leapVel * j.leapVel) / 36) < 0.001, `정점 공식 ${s}`);
    assert.ok(Math.abs(j.maxReachableGap - j.moveSpeed * (2 * j.leapVel / 18)) < 0.001, `수평 공식 ${s}`);
    assert.ok(Math.abs(j.leapVel - 9.5 * j.jumpVelScale) < 0.001, `도약 초속 = 9.5 × 배율 ${s}`);
    prevVel = j.jumpVelScale; prevSpd = j.moveSpeedScale; prevH = j.maxReachableHeight; prevGap = j.maxReachableGap;
  }
  const top = Core.lightnessJumpProfile(100);
  assert.equal(top.realm.title, "현경 완숙");
  assert.ok(top.jumpVelScale >= 2.45 && top.jumpVelScale <= 2.65, `현경 도약 배율 ${top.jumpVelScale} ∈ 2.45..2.65`);
  assert.equal(top.jumpVelScale, 2.55);
  assert.ok(top.moveSpeedScale >= 1.7 && top.moveSpeedScale <= 1.8, `현경 이동 배율 ${top.moveSpeedScale}`);
  assert.equal(top.moveSpeedScale, 1.75);
  assert.equal(top.colorTier, 8);
  assert.ok(top.maxReachableHeight > 16, `현경 완숙 정점 ${top.maxReachableHeight}m`);
  assert.ok(top.dashLeapHeight > top.maxReachableHeight, "대시 도약이 일반 도약보다 높다");
  // 24기둥 나선: 범인(1~8번 기둥, 최고 4.45m)까지는 배율 1.0이라 기존 8기둥 체감이 그대로다
  assert.equal(Core.lightnessJumpProfile(12).maxReachableHeight, jHeight(1));
  function jHeight(scale: number) { return Math.round(((9.5 * scale) * (9.5 * scale)) / 36 * 10000) / 10000; }
});

// ── 7. 인물 카드 · 배선 ──────────────────────────────────────────────
test("소림 인물 카드: 36단계 경지 표기 · 금지어 0건 · 숫자/Lv 없음 · 이름표는 개인 이름만", () => {
  const abbot = byName["혜공"], chungun = byName["청운"], waiter = byName["진소이"];
  const byId = profileMap(PROFILES) as Map<string, any>;
  const ab = strengthSummary(abbot.stats);
  assert.ok(ab.includes("무공 현경 초입"), `혜공 무공: ${ab}`);
  assert.ok(ab.includes("내공 현경 초입"), "혜공 내공");
  assert.ok(ab.includes("경공 초절정 후기"), "혜공 경공");
  assert.ok(ab.includes("의술 절정 중기"), "혜공 의술");
  assert.ok(!/\d/.test(ab), "등급 요약에 숫자 없음");
  for (const w of ["원만", "극기", "대성"]) assert.ok(!ab.includes(w), `금지어 ${w}`);
  assert.equal(qualitativeTier(96).title, "현경 초입");
  assert.equal(qualitativeTier(86).title, "초절정 중기");
  assert.equal(qualitativeTier(11).title, "범인 후기");
  assert.equal(qualitativeTier(95).name, "화경(化境)");
  assert.equal(qualitativeTier(25).name, "삼류(三流)");
  assert.equal(qualitativeTier(0).name, "범인(凡人)");
  assert.deepEqual(qualitativeTier(-5), qualitativeTier(0));
  assert.deepEqual(qualitativeTier(150), qualitativeTier(100));
  assert.equal(overallTier(abbot.stats).key, "hyeongyeong");
  assert.equal(overallTier(waiter.stats).key, "beomin");
  assert.equal(overallTier(chungun.stats).title, "절정 완숙");

  const info = profileInfoText(abbot, byId);
  assert.ok(info.includes("혜공 (방장 스님)"));
  assert.ok(info.includes("무공 현경 초입"));
  assert.ok(!/Lv\.?\s*\d/.test(info), "Lv.99 수치 없음");
  const cInfo = profileInfoText(chungun, byId);
  assert.ok(cInfo.includes("경공 초절정 중기"), `청운 카드: ${cInfo}`);
  assert.ok(cInfo.includes("무공 절정 후기"));
  const wInfo = profileInfoText(waiter, byId);
  assert.ok(wInfo.includes("무공 범인 후기"));
  // 머리 위 이름표는 깨끗한 개인 이름만
  for (const p of PROFILES) {
    assert.equal(nameplateText(p), p.name);
    assert.ok(!/\d|Lv/.test(nameplateText(p)), `${p.id} 이름표`);
  }
  // 모든 인물의 strengthSummary 에 금지어 0건
  for (const p of PROFILES) {
    const s = strengthSummary(p.stats);
    for (const w of ["원만", "극기", "대성"]) assert.ok(!s.includes(w), `${p.name} ${w}`);
    assert.ok(!/\d/.test(s), `${p.name} 숫자 없음`);
  }
});

test("36단계 경지 배선: ui.js·main.js·npc-profiles.js 가 realm.js 를 실제로 import 하고 single ?v= 다", () => {
  const ui = read("../src/game/ui.js");
  const main = read("../src/game/main.js");
  const npc = read("../src/game/npc-profiles.js");
  const html = read("../index.html");
  assert.match(ui, /import \{[^}]*\} from "\.\/realm\.js\?v=\d+"/, "ui.js 가 realm.js 를 import");
  assert.match(npc, /import \{ realmFromScore \} from "\.\/realm\.js\?v=\d+"/);
  assert.match(main, /import \{[^}]*\bcurrentRealmSummary\b[^}]*\} from "\.\/ui\.js\?v=\d+"/);
  // 훅·함수 정의
  assert.match(ui, /export function currentRealmSummary\(\)/);
  assert.match(ui, /export function updateRealmPanel\(/);
  assert.match(ui, /updateRealmPanel\(\);/, "updateHud 가 경지 패널을 갱신한다");
  assert.match(main, /window\.__testRealmState = \(\) =>/);
  assert.match(main, /params\.realmScore != null \|\| params\.testLightness != null/);
  assert.match(main, /M\.realmPreview = \{ axesOverride \}/);
  // ui.js 가 쓰는 심볼이 실제 import 에 있는지 (ReferenceError 방지)
  const realmImport = ui.match(/import \{([\s\S]*?)\} from "\.\/realm\.js\?v=\d+"/);
  assert.ok(realmImport, "ui.js realm import");
  for (const sym of ["AXIS_KEYS", "AXIS_LABELS", "computePlayerFiveAxes", "lightnessJumpProfile", "overallScoreFromAxes", "realmFromScore"]) {
    assert.ok(realmImport![1].includes(sym), `ui.js realm import 에 ${sym}`);
  }
  // index.html 경지 패널 요소
  for (const id of ["realmLine", "realmHudTitle", "realmHudStep", "realmPanel", "realmTitle", "realmStep",
    "realmNextText", "realmPct", "realmBarFill", "realmHintLine", "realmAxes", "realmJumpLine"]) {
    assert.ok(html.includes(`id="${id}"`), `index.html #${id}`);
  }
  // 모든 ?v= 캐시 버스터가 한 값
  const vers = new Set((main.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.equal(vers.size, 1, `main.js ?v= 하나: ${[...vers].join(",")}`);
  const idxVers = new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...idxVers], [...vers], "index.html 과 모듈 ?v= 가 같다");
  // 미리보기는 테스트 모드에서만 — 일반 플레이에서는 M.realmPreview 가 비어 있다
  const stateSrc = read("../src/game/state.js");
  assert.match(stateSrc, /realmPreview: null/);
});
