// 소림사 115명 인물 프로필 레이어 회귀 테스트 — 2026-12-30
// 검증 범위:
//  1) data/hub-layouts.json shaolin NPC 115명 전원과 data/npc-profiles/shaolin.json 이 1:1 매칭 (2026-12-31 디렉터리 통합)
//  2) 개인 이름·법명 115개 중복 0 · 직함은 원래 name 보존 · 별호 20+ · 배경 115개 고유
//  3) 능력치 0..100 정수 · 역할별 현실적 범위(방장·장로 85+, 매화장 사범 경공 75~90, 하수 5~30)
//  4) relations targetId 실재 · 자기 자신 참조 없음 · 15~20곳 이상 의미 있는 인연
//  5) 무협 금지어 0건 (프로필 데이터·모듈)
//  6) 순수 로직: 정성 등급(숫자 노출 금지) · 인물 카드 · 성격·배경·시간·날씨 섞인 대사
//  7) 구 data/npc-profiles.json 삭제 · data.js 내장 폴백(NPC_PROFILES_EMBEDDED) 제거 · shaolin.json 115명 전원 gender m|f
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  qualitativeTier, overallTier, strengthSummary, profileMap, findProfile, profileName,
  profileTitleLine, nameplateText, buildProfileGreeting, relationLines, profileInfoLines,
  profileInfoText,
} from "../src/game/npc-profiles.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const layouts = JSON.parse(read("../data/hub-layouts.json"));
const shaolin = layouts.layouts.find((l: any) => l.id === "shaolin");
const NPC_IDS: string[] = shaolin.npcs.map((n: any) => n.id);
const npcById = new Map<string, any>(shaolin.npcs.map((n: any) => [n.id, n]));
const file = JSON.parse(read("../data/npc-profiles/shaolin.json"));
const profiles: any[] = file.profiles;
const byId = profileMap(profiles) as Map<string, any>;

const BANNED: Array<[string, RegExp]> = [
  ["떡집", /떡집/], ["호떡", /호떡/], ["떡 노점", /떡\s?노점/], ["쌀떡", /쌀떡/],
  ["식당", /식당/], ["서당", /서당/], ["훈장", /훈장/], ["찻집", /찻집/],
  ["어물전", /어물전/], ["국밥", /국밥/], ["다방", /다방(?!면)/], ["술집", /술집/],
  ["포졸", /포졸/], ["편의점", /편의점/], ["슈퍼", /슈퍼/], ["카페", /카페(?!인)/],
  ["빵집", /빵집/], ["분식", /분식/], ["김치", /김치/], ["된장", /된장/], ["막걸리", /막걸리/],
];

test("소림 인물 프로필: 115명 전원이 hub-layouts.json id와 1:1 매칭된다", () => {
  assert.equal(NPC_IDS.length, 115, "소림 NPC 115명");
  assert.equal(file.schemaVersion, 1);
  assert.equal(file.hubId, "shaolin");
  assert.equal(profiles.length, 115, "프로필 115개");
  assert.deepEqual(new Set(profiles.map((p) => p.id)), new Set(NPC_IDS), "id 집합 일치");
  for (const p of profiles) {
    const def = npcById.get(p.id);
    assert.ok(def, `${p.id} 실재`);
    assert.equal(p.title, def.name, `${p.id} 직함 = 원래 이름(보존)`);
  }
  // 허브 데이터는 그대로다 (레이어만 얹는다)
  assert.equal(npcById.get("shaolin_waiter").name, "점소이");
  assert.equal(npcById.get("shaolin_abbot").name, "방장 스님");
});

test("소림 인물 프로필: 개인 이름·법명 115개 중복 0 · 공백 없음 · 별호 20개 이상", () => {
  const names = profiles.map((p) => p.name);
  assert.equal(new Set(names).size, 115, "중복 이름 0");
  for (const p of profiles) {
    assert.ok(p.name && p.name.length >= 2 && p.name.length <= 4, `${p.id} 이름 길이 "${p.name}"`);
    assert.ok(!/\s/.test(p.name), `${p.id} 이름 공백 없음`);
    assert.ok(p.name !== p.title, `${p.id} 실명이 직함과 다르다`);
    assert.ok(Number.isInteger(p.age) && p.age >= 8 && p.age <= 100, `${p.id} 나이 ${p.age}`);
    assert.ok(p.origin && p.origin.length >= 2, `${p.id} 출신`);
    assert.ok(p.personality && p.personality.length >= 2, `${p.id} 성격`);
    assert.ok(typeof p.background === "string" && p.background.length >= 20, `${p.id} 배경`);
    assert.ok(/[.。]$/.test(p.background) || p.background.split(/[.。]/).filter(Boolean).length >= 1);
  }
  const epithets = profiles.filter((p) => p.epithet);
  assert.ok(epithets.length >= 20, `별호 ${epithets.length}개 ≥ 20`);
  for (const p of epithets) assert.match(p.epithet, /\(.+\)$/, `${p.id} 별호 한자 병기`);
  // 0 중복 배경 (복붙 금지)
  assert.equal(new Set(profiles.map((p) => p.background)).size, 115, "배경 115개 고유");
  // 이름 예시 — 방장 혜공, 매화장 사범 청운, 점소이 진소이
  assert.equal(byId.get("shaolin_abbot").name, "혜공");
  assert.equal(byId.get("shaolin_plum_master").name, "청운");
  assert.equal(byId.get("shaolin_waiter").name, "진소이");
});

test("소림 인물 프로필: 능력치 0..100 정수 · 역할별 현실적 범위", () => {
  const keys = ["martial", "innerQi", "lightness", "medicine", "grit"];
  for (const p of profiles) {
    assert.deepEqual(Object.keys(p.stats).sort(), [...keys].sort(), `${p.id} stat keys`);
    for (const k of keys) {
      const v = p.stats[k];
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `${p.id}.${k} = ${v}`);
    }
  }
  const st = (id: string) => byId.get(id).stats;
  // 방장·장로·면벽 고수는 85+
  for (const id of ["shaolin_abbot", "shaolin_elder", "shaolin_elder_core", "shaolin_zen_master", "shaolin_dharma_meditator"]) {
    assert.ok(st(id).martial >= 85 && st(id).innerQi >= 85, `${id} 절정급 (${JSON.stringify(st(id))})`);
  }
  // 매화장 사범 경공 75~90 (75–85 권장) · 수련승 경공 28~38
  const pm = st("shaolin_plum_master");
  assert.ok(pm.lightness >= 75 && pm.lightness <= 90, `매화장 사범 경공 ${pm.lightness}`);
  assert.ok(pm.lightness > 70, "다른 축보다 경공이 두드러진다");
  const pd = st("shaolin_plum_disciple");
  assert.ok(pd.lightness >= 28 && pd.lightness <= 38, `매화장 수련승 경공 ${pd.lightness}`);
  // 하수 제자 20~55 · 마을 사람·점소이 5~30
  for (const id of ["shaolin_disciple2", "shaolin_novice", "shaolin_arena_trainee1", "shaolin_train_disciple"]) {
    const s = st(id);
    assert.ok(s.martial >= 10 && s.martial <= 55 && s.innerQi <= 55, `${id} 제자 범위`);
  }
  for (const id of ["shaolin_waiter", "shaolin_innkeeper", "shaolin_resident1", "shaolin_stall_tteok"]) {
    const s = st(id);
    assert.ok(s.martial <= 25 && s.innerQi <= 25, `${id} 평민 범위`);
  }
  // 약방 승려 의술 80+ / 약초승 60+
  assert.ok(st("shaolin_sect_pharmacist").medicine >= 80);
  assert.ok(st("shaolin_herbgarden_monk").medicine >= 60);
});

test("소림 인물 프로필: 인연 relations — 대상 실재·자기 참조 없음·15곳 이상 유의미한 연결", () => {
  let total = 0;
  const linked = new Set<string>();
  const types = new Set<string>();
  for (const p of profiles) {
    assert.ok(Array.isArray(p.relations), `${p.id} relations 배열`);
    for (const r of p.relations) {
      assert.ok(byId.has(r.targetId), `${p.id} → ${r.targetId} 실재하는 소림 NPC`);
      assert.notEqual(r.targetId, p.id, `${p.id} 자기 참조 금지`);
      assert.ok(r.type && r.type.length >= 1, `${p.id} 인연 유형`);
      assert.ok(r.note && r.note.length >= 4, `${p.id} 인연 설명`);
      total++; linked.add(p.id); types.add(r.type);
    }
  }
  assert.ok(total >= 40, `인연 항목 ${total} ≥ 40`);
  assert.ok(linked.size >= 20, `인연을 가진 NPC ${linked.size}명 ≥ 20`);
  // 핵심 인연: 방장↔수제자, 사범↔제자, 주인↔점소이, 약방↔동자, 대장장이↔조수
  const relIds = (id: string) => byId.get(id).relations.map((r: any) => r.targetId);
  assert.ok(relIds("shaolin_abbot").includes("shaolin_chief_disciple"));
  assert.ok(relIds("shaolin_plum_master").includes("shaolin_plum_disciple"));
  assert.ok(relIds("shaolin_innkeeper").includes("shaolin_waiter"));
  assert.ok(relIds("shaolin_sect_pharmacist").includes("shaolin_med_helper"));
  assert.ok(relIds("shaolin_smith_helper").includes("shaolin_sect_smith"));
  // 양방향 모두 존재
  for (const p of profiles) for (const r of p.relations) {
    const back = byId.get(r.targetId).relations.some((x: any) => x.targetId === p.id);
    assert.ok(back, `인연 양방향 ${p.id} ↔ ${r.targetId}`);
  }
});

test("소림 인물 프로필: 무협 금지어 0건 (데이터·모듈)", () => {
  const texts = [read("../data/npc-profiles/shaolin.json"), read("../src/game/npc-profiles.js"), read("../src/game/mastery-demo.js")];
  for (const [word, re] of BANNED) {
    for (const t of texts) assert.ok(!re.test(t), `금지어 [${word}]`);
  }
});

test("인물 프로필 순수 로직: 36단계 경지 등급 — 숫자 능력치를 노출하지 않는다", () => {
  // 2026-12-30: 옛 6단계(범인/초입/삼류/이류/일류/절정)에서 정전 36단계(9대 경지 × 4소경지, realm.js)로 통일
  assert.equal(qualitativeTier(95).name, "화경(化境)");
  assert.equal(qualitativeTier(95).title, "화경 완숙");
  assert.equal(qualitativeTier(78).name, "절정(絶頂)");
  assert.equal(qualitativeTier(78).title, "절정 완숙");
  assert.equal(qualitativeTier(60).name, "일류(一流)");
  assert.equal(qualitativeTier(45).name, "이류(二流)");
  assert.equal(qualitativeTier(25).name, "삼류(三流)");
  assert.equal(qualitativeTier(8).name, "범인(凡人)");
  assert.equal(qualitativeTier(90).title, "초절정 완숙");
  assert.equal(qualitativeTier(100).title, "현경 완숙");
  assert.deepEqual(qualitativeTier(-5), qualitativeTier(0), "하한 경계");
  assert.equal(overallTier(byId.get("shaolin_abbot").stats).key, "hyeongyeong");
  assert.equal(overallTier(byId.get("shaolin_abbot").stats).title, "현경 초입");
  assert.equal(overallTier(byId.get("shaolin_waiter").stats).key, "beomin");

  const abbot = byId.get("shaolin_abbot");
  const summary = strengthSummary(abbot.stats);
  assert.ok(summary.includes("무공 현경 초입"));
  assert.ok(summary.includes("내공 현경 초입"));
  assert.ok(!/\d/.test(summary), "등급 요약에 숫자 없음");
  const waiter = strengthSummary(byId.get("shaolin_waiter").stats);
  assert.ok(waiter.includes("무공 범인 후기"));
  // 경지 이름에 '원만'·'극기'·'대성' 금지
  for (const w of ["원만", "극기", "대성"]) assert.ok(!summary.includes(w));

  assert.equal(profileName(abbot), "혜공");
  assert.equal(nameplateText(abbot), "혜공", "머리 위 이름표는 개인 이름");
  assert.ok(!/\d/.test(nameplateText(abbot)), "이름표에 숫자/레벨 없음");
  assert.equal(profileTitleLine(abbot), "혜공 (방장 스님) · 숭산 노수(嵩山老叟)");
  assert.equal(profileTitleLine(byId.get("shaolin_waiter")), "진소이 (점소이)");
  assert.equal(findProfile("shaolin_abbot", profiles), abbot);
  assert.equal(findProfile("nope", profiles), null);
});

test("인물 프로필 순수 로직: 인물 카드(성격·출신·배경·정성 등급·인연) + 대사 섞기", () => {
  const abbot = byId.get("shaolin_abbot");
  const info = profileInfoText(abbot, byId);
  assert.ok(info.includes("혜공 (방장 스님) · 숭산 노수(嵩山老叟)"));
  assert.ok(info.includes("자애로움") && info.includes("78세") && info.includes("숭산 출신"));
  assert.ok(info.includes("현경 초입"));
  assert.ok(info.includes("인연") && info.includes("혜오(수제자)"));
  assert.ok(!/Lv\.?\s*\d/.test(info), "Lv.99 같은 수치 HUD 없음");
  // 원시 능력치 숫자가 카드에 새어 나오지 않는다
  const lines = profileInfoLines(abbot, byId);
  assert.ok(lines.length >= 5);
  assert.ok(lines.some((l) => l.includes("무공 현경 초입")));

  // 대사: 원래 line + 성격 + 배경 + 시간대 (+ 날씨) 섞임
  const def = npcById.get("shaolin_abbot");
  const g1 = buildProfileGreeting(abbot, { baseLine: def.line, hour: 9, weatherKind: "clear", variant: 0 });
  assert.ok(g1.startsWith(def.line), "원래 line 유지");
  assert.ok(g1.includes("자애로움") || g1.includes("어깨") || g1.includes("스승의 눈"), "성격 한 마디");
  assert.ok(g1.includes("소림사 방장으로 먼 길 온 이에게 합장부터 낸다."), "배경 첫 문장");
  assert.ok(g1.includes("아침 햇살"), "시간대 반영");
  const g2 = buildProfileGreeting(abbot, { baseLine: def.line, hour: 23, weatherKind: "rain", variant: 1 });
  assert.notEqual(g1, g2, "시간대가 바뀌면 대사도 달라진다");
  assert.ok(g2.includes("밤이 내려") && g2.includes("빗줄기"), "밤·비 반영");

  // 두 마을 주민의 대사가 서로 다르다
  const r1 = buildProfileGreeting(byId.get("shaolin_resident1"), { baseLine: npcById.get("shaolin_resident1").line, hour: 12 });
  const r2 = buildProfileGreeting(byId.get("shaolin_resident2"), { baseLine: npcById.get("shaolin_resident2").line, hour: 12 });
  assert.notEqual(r1, r2);
  assert.ok(r1.includes("등봉촌에서 대대로") && r2.includes("우물가에서 아이들을"), "주민마다 배경이 다르다");
  // 인연 줄
  const rel = relationLines(byId.get("shaolin_innkeeper"), byId);
  assert.ok(rel.some((x) => x.includes("진소이(점소이)")));
});

test("소림 프로필 디렉터리 통합: data/npc-profiles/shaolin.json · 115명 전원 gender m|f · 구 JSON·data.js 내장 폴백 제거", () => {
  assert.equal(file.hubId, "shaolin");
  assert.equal(profiles.length, 115);
  let f = 0, m = 0;
  for (const p of profiles) {
    assert.ok(p.gender === "m" || p.gender === "f", `${p.id} gender`);
    if (p.gender === "f") f++; else m++;
  }
  assert.equal(f, 16, "속인 여성 16명 (SHAOLIN_FEMALE_IDS)");
  assert.equal(m, 99, "승려 74 + 속인 남성 25 = 99명");
  // 구 data/npc-profiles.json 삭제 · data.js 내장 프로필 폴백 제거
  assert.throws(() => read("../data/npc-profiles.json"), "구 data/npc-profiles.json 삭제됨");
  const src = read("../src/game/data.js");
  assert.ok(!src.includes("NPC_PROFILES_EMBEDDED"), "data.js 내장 프로필 폴백 제거");
  assert.ok(!src.includes("npcProfileDefs"), "data.js npcProfileDefs 제거");
  assert.ok(!src.includes("data/npc-profiles.json"), "data.js 구 프로필 fetch 제거");
  // shaolin.json 은 다른 28거점과 같은 압축 1줄 JSON 형식
  assert.equal(read("../data/npc-profiles/shaolin.json").split("\n").length, 2, "1줄 JSON + 개행");
});
