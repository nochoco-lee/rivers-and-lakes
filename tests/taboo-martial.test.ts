// 금기 무공 대가 심화 검증 (docs/taboo-martial.md).
// 마공·독공·혈공은 정당하게 배워도 몸 흔적·목격 대가·소문이 남고,
// 훔쳐 배운 금기 무공은 발각 대가가 더 무겁다. 자기 본거지 안에서는 정당하다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateMartialArts, tabooSeverity, tabooTraceGain,
  tabooTraceStage, tabooWitnessRange, deviationRisk,
  tabooWitnessConsequence, exposureConsequence, gainMartialXp,
  emptyMartial, sanitizeMartial } from "../src/core/martial.ts";

const data = JSON.parse(readFileSync(
  new URL("../data/martial-arts.json", import.meta.url), "utf8"));
const arts = data.arts;
const byId = (id: string) => arts.find((a: any) => a.id === id);

test("금기 무공 데이터: 마공·독공·혈공 분류와 무게", () => {
  assert.deepEqual(validateMartialArts(data), []);
  const taboo = arts.filter((a: any) => a.taboo);
  // 2027-01-02 Batch A 만독문 독공 3종 추가: 15 → 18 (독공 9 → 12)
  assert.equal(taboo.length, 18, "금기 무공 18종 (남만 고독 3종 + 만독문 3종 포함)");
  assert.equal(taboo.filter((a: any) => a.taboo === "demon").length, 5);
  assert.equal(taboo.filter((a: any) => a.taboo === "poison").length, 12);
  assert.equal(taboo.filter((a: any) => a.taboo === "blood").length, 1);
  // 무게: 입문 1 < 중급·강호 2 < 상승·기연 3, 금기 아니면 0
  assert.equal(tabooSeverity(byId("magyo_blood_step")), 1);
  assert.equal(tabooSeverity(byId("hyeolma_art")), 2);
  assert.equal(tabooSeverity(byId("cheonma_qigong")), 3);
  assert.equal(tabooSeverity(byId("fortune_absorb_art")), 3);
  assert.equal(tabooSeverity(byId("heukdo_blood_palm")), 3);
  assert.equal(tabooSeverity(byId("huashan_plum_sword")), 0);
  // 당가 입문 암기술은 독이 아니라 금기가 아니다 (암기≠독공)
  assert.equal(byId("dangga_needle").taboo, undefined);
  assert.equal(byId("dangga_hidden_art").taboo, "poison");
  // 깨진 taboo 값은 검증이 잡는다
  const broken = JSON.parse(JSON.stringify(data));
  broken.arts.find((a: any) => a.id === "hyeolma_art").taboo = "curse";
  assert.ok(validateMartialArts(broken).length > 0, "모르는 taboo 검출");
});

test("금기 흔적: 습득·사용으로 쌓이고 단계·인식 범위가 갈린다", () => {
  const king = byId("poison_master_king");
  assert.ok(tabooTraceGain(king, "manual", true) > 0, "습득 때 흔적이 남는다");
  assert.ok(tabooTraceGain(king, "combat") >
    tabooTraceGain(king, "meditation"), "실전이 운기보다 흔적이 진하다");
  assert.equal(tabooTraceGain(byId("huashan_plum_sword"), "combat"), 0);
  assert.equal(tabooTraceStage(0), "없음");
  assert.equal(tabooTraceStage(10), "옅음");
  assert.equal(tabooTraceStage(30), "선명");
  assert.equal(tabooTraceStage(60), "깊음");
  assert.equal(tabooTraceStage(90), "골수");
  assert.ok(tabooWitnessRange(90) > tabooWitnessRange(0),
    "흔적이 깊으면 멀리서도 알아본다");
  // 흔적은 숙련 상승·세이브 왕복에도 남고, 이상한 값은 정리된다
  let st = gainMartialXp(emptyMartial(), king.id, 0, "manual").state;
  st.learned[king.id].tabooTrace = 62;
  st.learned[king.id].tabooKind = "poison";
  st.learned[king.id].tabooSeen = 2;
  st.learned[king.id].tabooSeenAt = 5000;
  st = gainMartialXp(st, king.id, 100, "combat").state;
  assert.equal(st.learned[king.id].tabooTrace, 62, "숙련이 올라도 흔적 유지");
  const cleaned = sanitizeMartial(JSON.parse(JSON.stringify(st)),
    arts.map((a: any) => a.id));
  assert.equal(cleaned.learned[king.id].tabooTrace, 62);
  assert.equal(cleaned.learned[king.id].tabooKind, "poison");
  assert.equal(cleaned.learned[king.id].tabooSeen, 2);
  const dirty = sanitizeMartial({ learned: { [king.id]:
    { xp: 10, tabooTrace: 999, tabooKind: "curse", tabooSeen: -3 } },
    focus: king.id }, arts.map((a: any) => a.id));
  assert.equal(dirty.learned[king.id].tabooTrace, 100, "흔적 상한 100");
  assert.equal(dirty.learned[king.id].tabooKind, undefined);
  assert.equal(dirty.learned[king.id].tabooSeen, undefined);
  // 구버전 세이브(흔적 필드 없음) 호환
  assert.deepEqual(sanitizeMartial({ learned: {}, focus: null }).learned, {});
});

test("금기 주화입마: 독공·혈공도 위험하고 흔적이 깊을수록 커진다", () => {
  const king = byId("poison_master_king");
  const blood = byId("heukdo_blood_palm");
  assert.ok(deviationRisk("sapa", king, "combat") > 0, "독공 수련도 위험");
  assert.ok(deviationRisk("sapa", blood, "combat") >
    deviationRisk("sapa", king, "combat"), "혈공이 독공보다 위험");
  assert.ok(deviationRisk("sapa", king, "combat", 100) >
    deviationRisk("sapa", king, "combat", 0), "흔적이 깊으면 더 위험");
  assert.equal(deviationRisk("sapa", king, "manual", 100), 0,
    "비급 읽기는 여전히 안전");
  // 일반 무공은 흔적과 무관하게 안전 (정파·사파·낭인)
  assert.equal(deviationRisk("jeongpa", byId("cheongpung_sword"),
    "meditation", 100), 0);
});

test("금기 목격 대가: 평판·정파 원한·소문, 반복 목격 가중, 본거지 면제", () => {
  const absorb = byId("fortune_absorb_art"); // 기연 마공 무게 3
  const cons = tabooWitnessConsequence(absorb, {
    playerFaction: "nangin", hubFaction: "neutral" });
  assert.equal(cons.exempt, false);
  assert.ok(cons.standingLoss >= 12, `평판 하락 ${cons.standingLoss}`);
  assert.ok(cons.jeongpaGrudge > 0 && cons.heat > 0 &&
    cons.ledgerGrudge > 0 && cons.rumor && cons.traceGain > 0,
    "원한·주목도·은원·소문·흔적이 함께 남는다");
  // 반복 목격: 소문이 굳어 대가가 커진다
  const again = tabooWitnessConsequence(absorb, {
    playerFaction: "nangin", hubFaction: "neutral", seenCount: 2 });
  assert.ok(again.standingLoss > cons.standingLoss, "반복 목격 가중");
  assert.ok(again.jeongpaGrudge > cons.jeongpaGrudge);
  // 마교인이 교내에서 마공을 쓰는 것은 정당하다
  assert.equal(tabooWitnessConsequence(byId("hyeolma_art"), {
    playerFaction: "magyo", playerSectId: "magyo",
    hubFaction: "magyo", hubSectId: "magyo" }).exempt, true);
  // 같은 마공도 중원에서 쓰면 대가가 있다
  assert.equal(tabooWitnessConsequence(byId("hyeolma_art"), {
    playerFaction: "magyo", playerSectId: "magyo",
    hubFaction: "neutral" }).exempt, false);
  // 당가 소속원이 당가에서 독공을 쓰는 것은 정당, 밖에서는 눈총
  const needle = byId("dangga_hidden_art");
  assert.equal(tabooWitnessConsequence(needle, {
    playerFaction: "jeongpa", playerSectId: "dangga",
    hubFaction: "neutral", hubSectId: "dangga" }).exempt, true);
  assert.equal(tabooWitnessConsequence(needle, {
    playerFaction: "jeongpa", playerSectId: "dangga",
    hubFaction: "neutral", hubSectId: null }).exempt, false);
  // 사파 골목 안 독공은 눈총만 (평판 하락이 작고 신용은 안 깎인다)
  const alley = tabooWitnessConsequence(byId("sapa_poison_palm"), {
    playerFaction: "sapa", hubFaction: "sapa" });
  const open = tabooWitnessConsequence(byId("sapa_poison_palm"), {
    playerFaction: "sapa", hubFaction: "neutral" });
  assert.ok(alley.standingLoss < open.standingLoss);
  assert.equal(alley.creditLoss, 0);
  // 금기가 아니면 대가 없음
  assert.equal(tabooWitnessConsequence(byId("huashan_plum_sword"), {
    playerFaction: "nangin", hubFaction: "neutral" }).exempt, true);
});

test("훔친 금기 무공 발각: 일반 훔쳐 배우기보다 무겁고 소문이 남는다", () => {
  const plum = byId("huashan_plum_sword"); // 중급 일반
  const plain = exposureConsequence(plum, { playerSectId: null });
  assert.ok(plain.rumor && plain.heat > 0 && plain.ledgerGrudge > 0,
    "일반 발각도 소문·주목도·은원이 남는다");
  assert.equal(plain.traceGain, 0, "일반 무공은 몸 흔적 없음");
  const cheonma = byId("cheonma_qigong"); // 상승 마공
  const taboo = exposureConsequence(cheonma, { playerSectId: null });
  assert.ok(taboo.sectGrudge > 55, "금기 가중 원한");
  assert.ok(taboo.standingLoss >= 15, "금기 가중 평판");
  assert.ok(taboo.traceGain > 0, "발각으로 흔적이 선명해진다");
  assert.equal(taboo.pursuit, true);
  // 사파 금기(혈수장)를 훔쳐 배우면 신용에 더해 평판까지 깎인다
  const blood = exposureConsequence(byId("heukdo_blood_palm"),
    { playerSectId: null });
  assert.ok(blood.creditLoss > 0 && blood.standingLoss > 0);
});
