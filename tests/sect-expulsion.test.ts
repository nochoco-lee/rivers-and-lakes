// 악행 누적 강제 파문 (docs/sects-and-affiliation.md 규율 경고).
// 경고 → 최후통첩(유예) → 기한 뒤에도 압력 임계 이상이면 강제 파문.
// 한 번의 실수로 즉시 파문하지 않고, 속죄·만회로 단계가 풀린다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  emptyAffiliation, emptyDiscipline, disciplinePressure, evaluateDiscipline,
  atonementQuote, applyAtonement, leaveSect, joinSect, joinEligibility,
  sanitizeAffiliation, DISCIPLINE_WARN_PRESSURE, DISCIPLINE_FINAL_PRESSURE,
  DISCIPLINE_GRACE_MIN,
} from "../src/core/sects.ts";

const data = JSON.parse(readFileSync(
  new URL("../data/sects.json", import.meta.url), "utf8"));
const sect = (id: string) => data.sects.find((s: any) => s.id === id);
const member = (sectId: string, contribution = 10) =>
  ({ ...emptyAffiliation(), sectId, contribution });
const ctx = (over: any = {}) => ({
  standing: 15, credit: 40, sectGrudge: 0, ...over,
});
// 정파 제자가 크게 어긋난 상태 (압력 임계 한참 위)
const badJeongpa = ctx({ standing: -50, sectGrudge: 40, factionGrudge: 20,
  tabooTrace: 60, tabooSeen: 3, heat: 50 });

test("압력: 진영 규율대로 파생되고 한 번의 실수는 경고에도 못 닿는다", () => {
  const huashan = sect("huashan");
  // 평판 하락 + 원한 + 금기 흔적이 조금씩이면 아직 정상이다
  const slip = disciplinePressure(member("huashan"), huashan,
    ctx({ standing: -25, sectGrudge: 10, tabooTrace: 30 }));
  assert.ok(slip.pressure < DISCIPLINE_WARN_PRESSURE, `압력 ${slip.pressure}`);
  assert.equal(evaluateDiscipline(member("huashan"), huashan,
    ctx({ standing: -25, sectGrudge: 10, tabooTrace: 30 }), 0).event, "none");
  // 누적되면 임계를 넘고 사유가 큰 순으로 붙는다
  const bad = disciplinePressure(member("huashan"), huashan, badJeongpa);
  assert.ok(bad.pressure >= DISCIPLINE_FINAL_PRESSURE);
  assert.ok(bad.reasons[0].points >= bad.reasons[1].points);
  assert.ok(bad.reasons.some((r) => r.id === "tabooTrace"));
  // 공헌은 감면 사유다 (문파 의뢰로 만회 가능)
  const veteran = disciplinePressure(member("huashan", 200), huashan,
    badJeongpa);
  assert.ok(bad.pressure - veteran.pressure >= 14,
    `공헌 감면 ${bad.pressure} -> ${veteran.pressure}`);
});

test("단계: 경고 → 최후통첩 → 유예 기한 뒤에야 강제 파문", () => {
  const huashan = sect("huashan");
  // 경고 구간
  const warned = evaluateDiscipline(member("huashan"), huashan,
    ctx({ standing: -35, sectGrudge: 20 }), 1000);
  assert.equal(warned.event, "warned");
  assert.equal(warned.state.discipline.stage, 1);
  assert.equal(warned.state.discipline.deadlineGameMin, null);
  // 압력이 아무리 높아도 첫 점검에서 바로 파문하지 않는다
  const final = evaluateDiscipline(member("huashan"), huashan,
    badJeongpa, 2000);
  assert.equal(final.event, "final");
  assert.equal(final.state.discipline.stage, 2);
  assert.equal(final.state.discipline.deadlineGameMin,
    2000 + DISCIPLINE_GRACE_MIN);
  // 유예 안에서는 파문하지 않는다
  const during = evaluateDiscipline(final.state, huashan, badJeongpa,
    2000 + DISCIPLINE_GRACE_MIN - 1);
  assert.equal(during.event, "none");
  assert.equal(during.state.sectId, "huashan");
  // 기한이 지나도 압력이 임계 이상이면 강제 파문 선고
  const expelled = evaluateDiscipline(during.state, huashan, badJeongpa,
    2000 + DISCIPLINE_GRACE_MIN);
  assert.equal(expelled.event, "expelled");
  // 선고 적용: 기존 leaveSect(expelled) 대가·낭인 전환·재입문 거부
  const left = leaveSect(expelled.state, huashan,
    { expelled: true, gameMin: 2000 + DISCIPLINE_GRACE_MIN });
  assert.equal(left.faction, "nangin");
  assert.equal(left.state.sectId, null);
  assert.equal(left.state.former.at(-1)?.reason, "expel");
  assert.ok(left.grudgeGain >= 40 && left.standingLoss > 0);
  assert.equal(joinEligibility(left.state, huashan,
    { faction: "nangin", standing: 30, credit: 40, sectGrudge: 0 }).ok,
    false, "파문당한 문파는 다시 받아주지 않는다");
});

test("만회: 압력이 내리면 최후통첩이 물러나고 경고가 풀린다", () => {
  const huashan = sect("huashan");
  const final = evaluateDiscipline(member("huashan"), huashan,
    badJeongpa, 0);
  // 부분 만회: 경고 구간으로 내려오면 기한이 해제된다
  const reprieved = evaluateDiscipline(final.state, huashan,
    ctx({ standing: -35, sectGrudge: 20 }), 1000);
  assert.equal(reprieved.event, "reprieved");
  assert.equal(reprieved.state.discipline.stage, 1);
  assert.equal(reprieved.state.discipline.deadlineGameMin, null);
  // 기한이 한참 지나도 이미 물러난 상태에서는 파문하지 않는다
  const later = evaluateDiscipline(reprieved.state, huashan,
    ctx({ standing: -35, sectGrudge: 20 }), DISCIPLINE_GRACE_MIN * 3);
  assert.notEqual(later.event, "expelled");
  // 완전 만회: 경고 해제
  const cleared = evaluateDiscipline(later.state, huashan, ctx(), 99999);
  assert.equal(cleared.event, "cleared");
  assert.equal(cleared.state.discipline.stage, 0);
});

test("속죄: 진영에 맞는 회복으로 압력이 내리고 하루 한 번만 받는다", () => {
  const huashan = sect("huashan");
  const warnedCtx = ctx({ standing: -20, sectGrudge: 40 });
  const warned = evaluateDiscipline(member("huashan"), huashan,
    warnedCtx, 0);
  assert.equal(warned.event, "warned");
  const quote = atonementQuote(warned.state, huashan, warnedCtx, 100);
  assert.equal(quote.ok, true);
  assert.ok(quote.goldCost > 0);
  assert.equal(quote.standingDelta, 4, "정파 속죄는 평판 회복");
  assert.equal(quote.sectGrudgeDelta, -15);
  const atoned = applyAtonement(warned.state, huashan, warnedCtx, 100);
  assert.ok(atoned.pressureAfter < atoned.pressureBefore);
  assert.equal(atoned.event, "cleared", "속죄로 경고가 풀릴 수 있다");
  assert.equal(atoned.state.discipline.atonements, 1);
  // 같은 날 재속죄는 쿨다운에 걸린다 (경고가 다시 걸린 상태로 확인)
  const again = evaluateDiscipline(atoned.state, huashan, warnedCtx, 200);
  assert.equal(atonementQuote(again.state, huashan, warnedCtx, 200).ok,
    false);
  assert.equal(atonementQuote(again.state, huashan, warnedCtx,
    100 + 1440).ok, true);
  // 경고가 없으면 속죄할 것도 없다
  assert.equal(atonementQuote(member("huashan"), huashan, ctx(), 0).ok,
    false);
  // 기한 지난 뒤의 부족한 속죄는 그 자리에서 파문하지 않지만,
  // 다음 점검에서는 선고가 난다 (접선 창구는 마지막 기회)
  const final = evaluateDiscipline(member("huashan"), huashan,
    badJeongpa, 0);
  const late = applyAtonement(final.state, huashan, badJeongpa,
    DISCIPLINE_GRACE_MIN + 10);
  assert.equal(late.event, "final");
  assert.equal(evaluateDiscipline(late.state, huashan, badJeongpa,
    DISCIPLINE_GRACE_MIN + 20).event, "expelled");
});

test("사파·마교: 신용 붕괴와 협객화가 각자 규율 위반이다", () => {
  const nokrim = sect("nokrim"), magyo = sect("magyo");
  // 사파: 신용 0 + 조직 원한이면 최후통첩, 신용이 멀쩡하면 정상
  const sapaBad = evaluateDiscipline(member("nokrim", 0), nokrim,
    ctx({ credit: 0, sectGrudge: 30 }), 0);
  assert.equal(sapaBad.event, "final");
  assert.equal(evaluateDiscipline(member("nokrim", 0), nokrim,
    ctx({ credit: 60, standing: -40 }), 0).event, "none",
    "사파는 악명 자체를 문제 삼지 않는다");
  const sapaQuote = atonementQuote(sapaBad.state, nokrim,
    ctx({ credit: 0, sectGrudge: 30 }), 0);
  assert.equal(sapaQuote.creditDelta, 6, "사파 속죄는 신용 회복");
  // 마교: 협객 이름이 높으면 교율 위반, 악명은 오히려 정상
  const magyoBad = evaluateDiscipline(member("magyo", 0), magyo,
    ctx({ standing: 60, sectGrudge: 20 }), 0);
  assert.equal(magyoBad.event, "final");
  assert.equal(evaluateDiscipline(member("magyo", 0), magyo,
    ctx({ standing: -40, credit: 0 }), 0).event, "none");
  const magyoQuote = atonementQuote(magyoBad.state, magyo,
    ctx({ standing: 60, sectGrudge: 20 }), 0);
  assert.equal(magyoQuote.standingDelta, -6,
    "마교 속죄는 협객 이름을 버리는 것");
  // 서열이 높으면 감면받아 경고에 그친다
  const guardian = evaluateDiscipline(member("magyo", 0), magyo,
    ctx({ standing: 60, sectGrudge: 20, magyoRank: 3 }), 0);
  assert.equal(guardian.event, "warned");
});

test("예외: 낭인·자기 문파 문주·천마교주는 파문 대상이 아니다", () => {
  const huashan = sect("huashan"), magyo = sect("magyo");
  assert.equal(evaluateDiscipline(emptyAffiliation(), huashan,
    badJeongpa, 0).event, "none");
  assert.equal(disciplinePressure(member("huashan"), huashan,
    { ...badJeongpa, hasPlayerSect: true }).exempt, true);
  assert.equal(evaluateDiscipline(member("magyo", 0), magyo,
    ctx({ standing: 90, sectGrudge: 80, isMagyoLeader: true }), 0).event,
    "none");
  // 다른 문파에서 걸린 경고는 새 소속으로 따라오지 않는다
  const warned = evaluateDiscipline(member("huashan"), huashan,
    ctx({ standing: -35, sectGrudge: 20 }), 0);
  const moved = { ...warned.state, sectId: "shaolin" };
  assert.equal(evaluateDiscipline(moved, sect("shaolin"), ctx(), 10).event,
    "none");
  // 입문·이탈 시 경고는 초기화되고 속죄 기록만 남는다
  const joined = joinSect(warned.state, sect("shaolin"), 10);
  assert.deepEqual(joined.state.discipline, emptyDiscipline());
});

test("세이브: 경고 상태가 소속 안에 남고 깨진 값은 걸러진다", () => {
  const huashan = sect("huashan");
  const final = evaluateDiscipline(member("huashan"), huashan,
    badJeongpa, 5000);
  const opts = { sectIds: data.sects.map((s: any) => s.id),
    originIds: data.origins.map((o: any) => o.id) };
  const round = sanitizeAffiliation(
    JSON.parse(JSON.stringify(final.state)), opts);
  assert.deepEqual(round.discipline, final.state.discipline);
  // 구 세이브(경고 없음)는 정상 상태로
  const old = sanitizeAffiliation(
    { sectId: "huashan", contribution: 10, former: [] }, opts);
  assert.deepEqual(old.discipline, emptyDiscipline());
  // 소속과 다른 문파의 경고, 무소속 경고, 깨진 단계는 버린다
  const mismatched = sanitizeAffiliation({ sectId: "huashan", former: [],
    discipline: { stage: 2, sectId: "shaolin", deadlineGameMin: 1 } }, opts);
  assert.equal(mismatched.discipline.stage, 0);
  const homeless = sanitizeAffiliation({ sectId: null, former: [],
    discipline: { stage: 2, sectId: "huashan", deadlineGameMin: 1 } }, opts);
  assert.equal(homeless.discipline.stage, 0);
  const garbage = sanitizeAffiliation({ sectId: "huashan", former: [],
    discipline: { stage: 9, sectId: "huashan", lastPressure: "x",
      atonements: -3 } }, opts);
  assert.equal(garbage.discipline.stage, 0);
  assert.equal(garbage.discipline.atonements, 0);
});
