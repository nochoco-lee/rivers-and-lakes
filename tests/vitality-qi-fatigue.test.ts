// tests/vitality-qi-fatigue.test.ts — 로드맵 24절: HP 회복 축소 · 기력/내공 분리 · 경공 내공 소량 소모 · 피로도 상한
// 사용자 확정 [#9043]·[#9085]·[#9098] (2027-01-02):
//   "hp 가 빨리회복되는것같은데 회복속도를 낮추거나, 먹거나 쉬는 행위로만 회복이 되게하면 어떨까? …
//    경공은 내공이랑 분리할까? … 피로도 시스템을 따로 도입해서 객잔 휴식 같은걸 좀 활용하게할까?"
//   "경공은 기력 외에 내공도 아주 조금은 소모하게하자 아예 안쓰는건 좀 이상하네"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as V from "../src/game/vitality-rules.js";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

// ---------- 1. HP 자연 회복 대폭 축소 ----------
test("HP 자연 회복: 배부름 0.8→0.05/초 · 피난처 0.35→0.08/초 · 운기조식은 3.0/초로 유지", () => {
  assert.equal(V.HP_REGEN.satiated, 0.05);
  assert.equal(V.HP_REGEN.shelter, 0.08);
  assert.ok(V.HP_REGEN.meditate >= 2.5 && V.HP_REGEN.meditate <= 3.5, "운기조식 2.5~3.5/초");
  assert.ok(V.HP_REGEN.satiated <= 0.8 / 10, "배부름 자연 회복 10배 이상 하향");
  assert.ok(V.HP_REGEN.shelter <= 0.35 / 4, "피난처 온기 4배 이상 하향");
  // 가만히 서서 만피가 되지 않는다: 100 HP 를 배부름 자연 회복만으로 채우면 2000초(33분) 이상
  assert.ok(100 / V.HP_REGEN.satiated >= 2000, "자연 회복만으로 만피까지 2000초 이상");
  // 한편 운기조식은 100 HP 를 30초 안팎에 채운다 (의미 있는 회복)
  assert.ok(100 / V.HP_REGEN.meditate <= 40, "운기조식은 40초 안에 만피");
});

test("hpRegenPerSec: 상태 조합별 초당 체력 회복", () => {
  assert.equal(V.hpRegenPerSec({ satiated: true }), 0.05);
  assert.equal(V.hpRegenPerSec({ satiated: false }), 0, "배고프면 자연 회복 없음");
  assert.ok(Math.abs(V.hpRegenPerSec({ satiated: true, sheltering: true }) - 0.13) < 1e-9, "배부름+피난처 0.13/초");
  assert.equal(V.hpRegenPerSec({ sheltering: true }), 0.08);
  assert.equal(V.hpRegenPerSec({ meditating: true }), 3.0);
  assert.ok(Math.abs(V.hpRegenPerSec({ meditating: true, sheltering: true }) - 3.08) < 1e-9);
  assert.equal(V.hpRegenPerSec({ meditating: true, exposed: true }), 0, "빗속 노출이면 운기조식 회복 정지");
  assert.equal(V.hpRegenPerSec({ satiated: true, downed: true }), 0);
  // 60초 배부름 자연 회복 = 3 HP (예전 0.8/초면 48 HP)
  assert.ok(V.hpRegenPerSec({ satiated: true }) * 60 <= 5, "60초 자연 회복 5 HP 이하");
});

// ---------- 2. 기력(energy) ↔ 내공(qi) 2통 분리 ----------
test("내공 회복: 평상시 0.35~0.55/초로 더디고 운기조식 중에는 ~11/초로 빠르다", () => {
  const natural = V.qiRegenPerSec({});
  assert.ok(natural >= 0.35 && natural <= 0.55, `평상시 내공 회복 ${natural} (0.35~0.55)`);
  const meditating = V.qiRegenPerSec({ meditating: true });
  assert.ok(meditating >= 10 && meditating <= 12, `운기조식 내공 회복 ${meditating} (10~12)`);
  assert.ok(meditating / natural >= 20, "운기조식이 평상시보다 20배 이상 빠르다");
  // 운기조식 중 실내 보너스 소폭
  const indoor = V.qiRegenPerSec({ meditating: true, sheltered: true });
  assert.ok(indoor > meditating && indoor <= meditating * 1.12, "실내 운기조식 소폭 보너스");
  // 100 내공을 채우는 시간: 평상시 200초 이상, 운기조식은 10초 안팎
  assert.ok(100 / natural >= 180, "평상시 100 내공은 180초 이상");
  assert.ok(100 / meditating <= 11, "운기조식은 11초 안에 가득");
  // 노출·행동불능·답수무흔 보행·정지(배속 0) 중에는 회복 정지
  assert.equal(V.qiRegenPerSec({ exposed: true }), 0);
  assert.equal(V.qiRegenPerSec({ downed: true }), 0);
  assert.equal(V.qiRegenPerSec({ waterWalking: true }), 0);
  assert.equal(V.qiRegenPerSec({ frozen: true }), 0);
  // 내공 무공 보너스: 평상시 0.35배·운기조식 1.0배로 완만히 적용
  const bonus = V.qiRegenPerSec({ qiRegenBonus: 2 });
  assert.ok(bonus > natural && bonus < natural + 2, "보너스는 평상시 완만");
  assert.ok(Math.abs(V.qiRegenPerSec({ meditating: true, qiRegenBonus: 2 }) - (meditating + 2)) < 1e-9);
  // 숙면 버프: 내공 자연 회복 +25%
  assert.ok(Math.abs(V.qiRegenPerSec({ restBuffed: true }) - natural * 1.25) < 1e-9);
  assert.equal(V.qiRegenPerSec({ meditating: true, restBuffed: true }), meditating, "운기조식 자체는 버프와 무관");
});

test("최대 내공은 내공 계열 무공(energyRegen 보너스)과 런타임으로 연동된다 (데이터 스키마 불변)", () => {
  assert.equal(V.QI_MAX_BASE, 100);
  assert.equal(V.qiMaxFromRegen(0), 100);
  assert.equal(V.qiMaxFromRegen(0.8), 104);
  assert.equal(V.qiMaxFromRegen(2.4), 112);
  assert.equal(V.qiMaxFromRegen(undefined), 100);
  assert.equal(V.qiMaxFromRegen(-3), 100);
  const martial = read("src/game/martial.js");
  assert.match(martial, /p\.maxQi = qiMaxFromRegen\(b\.energyRegen\);/);
  assert.match(martial, /p\.qiRegenBonus = b\.energyRegen;/);
  // 무공 데이터 파일은 손대지 않는다 (스키마 그대로)
  const data = JSON.parse(read("data/martial-arts.json"));
  assert.ok(Object.keys(data.arts[0].bonusPerStage).every((k) => ["attack", "maxHp", "maxEnergy", "energyRegen"].includes(k)),
    "무공 데이터 보너스 키는 기존 4종 그대로");
});

test("기력·내공·피로도 상태 필드와 유효 상한 헬퍼가 state.js 에 있다", () => {
  const state = read("src/game/state.js");
  assert.match(state, /qi: QI_MAX_BASE, maxQi: QI_MAX_BASE, qiRegenBonus: 0/);
  assert.match(state, /fatigue: 0, restBuffUntil: 0/);
  assert.match(state, /export const effMaxHp = \(\) => effMaxHpFor\(\{ maxHp: S\.player\.maxHp, satiated: isSatiated\(\), fatigue: S\.player\.fatigue \}\);/);
  assert.match(state, /export const effMaxQi = \(\) => effMaxQiFor\(\{ maxQi: S\.player\.maxQi \|\| QI_MAX_BASE, fatigue: S\.player\.fatigue \}\);/);
});

test("무공 초식·절기·장풍은 기력이 아니라 내공(p.qi)을 쓰고, 부족 문구는 운기조식을 안내한다", () => {
  const actions = read("src/game/actions.js");
  // 초식 비용 검사·차감 4곳 모두 p.qi
  assert.equal((actions.match(/p\.qi < plan\.cost/g) || []).length, 2, "tryTechnique·runPendingTechnique 내공 검사");
  assert.equal((actions.match(/p\.qi -= plan\.cost/g) || []).length, 3, "방어·경공·공격 초식 내공 차감");
  assert.doesNotMatch(actions, /p\.energy -= plan\.cost/, "초식이 기력을 쓰지 않는다");
  assert.doesNotMatch(actions, /p\.energy < plan\.cost/, "초식 부족 검사가 기력을 보지 않는다");
  assert.match(actions, /내공이 부족하다\. \$\{plan\.artName\} 초식에는 내공 \$\{plan\.cost\}이 필요하다/, "부족 안내");
  assert.match(actions, /운기조식으로 내공을 채우자/, "운기조식 안내");
  // 초식 버튼 라벨·준비 판정도 p.qi
  const ui = read("src/game/ui.js");
  assert.match(ui, /&& p\.qi >= plan\.cost;/);
  assert.match(ui, /energy: p\.qi \}\);/);
});

// ---------- 3. 경공: 기력 주 소모 + 내공 아주 조금 (내공 0 안전망 포함) ----------
test("경공 내공 소량: 풀 대시 1.8 · 벽차기 1.0 · 답수무흔 1.0/초 (기력 주 소모는 그대로)", () => {
  assert.ok(V.LIGHTNESS_QI.dash >= 1.5 && V.LIGHTNESS_QI.dash <= 2, "풀 경공 대시 내공 1.5~2");
  assert.equal(V.LIGHTNESS_QI.wallKick, 1.0);
  assert.equal(V.LIGHTNESS_QI.waterWalkPerSec, 1.0);
  // 한 틱씩 0.45초 풀 대시를 쌓으면 정확히 LIGHTNESS_QI.dash 만큼 (쓴 만큼만)
  let qi = 50, spent = 0;
  const dt = 0.015; // 30틱 = 0.45초
  for (let i = 0; i < 30; i++) {
    const c = V.dashQiTickCost(dt, 0.45);
    const after = V.spendQi(qi, c);
    spent += qi - after; qi = after;
  }
  assert.ok(Math.abs(spent - V.LIGHTNESS_QI.dash) < 0.02, `풀 대시 내공 ${spent.toFixed(3)} ≈ 1.8`);
  // 짧게 떼면(최소 스텝 0.08초) 적게 쓴다
  const tap = V.dashQiTickCost(0.08, 0.45);
  assert.ok(tap > 0 && tap < V.LIGHTNESS_QI.dash / 3, `톡 경공 내공 ${tap.toFixed(3)}`);
  // 내공이 0이면 더 줄지 않는다 (음수 없음)
  assert.equal(V.spendQi(0.5, 1.8), 0);
  assert.equal(V.spendQi(0, V.LIGHTNESS_QI.waterWalkPerSec), 0);
});

test("내공 0 안전망: 걷기·경공은 계속되고(88% 속도) 답수무흔만 풀린다", () => {
  // 속도 배율: 내공이 있으면 1, 0이면 0.88 — 0이 아니므로 경공이 막히지 않는다
  assert.equal(V.dashSpeedFactorForQi(30), 1);
  assert.equal(V.dashSpeedFactorForQi(0.01), 1);
  assert.equal(V.dashSpeedFactorForQi(0), 0.88);
  assert.ok(V.dashSpeedFactorForQi(0) > 0.5, "경공이 평보 수준으로 떨어지지도 않는다");
  // 16 m/s × 0.88 = 14.08 m/s — 여전히 수면 달리기 기준(9 m/s)보다 빠르다
  assert.ok(16 * V.dashSpeedFactorForQi(0) > 9, "내공 0이어도 대시 수면 달리기 속도 유지");
  // 답수무흔(수면 밟기)만 내공 0에서 풀린다
  assert.equal(V.canHoldWaterWalk(5), true);
  assert.equal(V.canHoldWaterWalk(0), false);
  // 근거리 시뮬레이션: 내공 100을 풀 대시(0.45초·1.8)로 계속 쓰면 55회 만에 0, 그 뒤로도 경공은 계속 가능
  let qi = 100, dashes = 0;
  while (qi > 0 && dashes < 1000) { qi = V.spendQi(qi, V.dashQiTickCost(0.45, 0.45)); dashes++; }
  assert.ok(dashes >= 50 && dashes <= 60, `내공 100 풀 대시 ${dashes}회`);
  assert.equal(V.dashSpeedFactorForQi(qi), 0.88, "내공이 바닥나도 경공은 88% 속도로 계속");
});

test("sim.js 배선: 경공 내공 소모·내공 0 안전망·속도 배율·답수무흔 게이트", () => {
  const sim = read("src/game/sim.js");
  assert.match(sim, /p\.qi = spendQi\(p\.qi, dashQiTickCost\(dt, DASH_DURATION\)\);/, "경공 홀드 틱 내공 소모");
  assert.match(sim, /dashSpeedFactorForQi\(p\.qi\)/, "내공 0 경공 속도 배율");
  assert.match(sim, /canHoldWaterWalk\(p\.qi\)/, "답수무흔 내공 게이트");
  assert.match(sim, /p\.qi = spendQi\(p\.qi, LIGHTNESS_QI\.waterWalkPerSec \* dt\);/, "답수무흔 내공 소모");
  assert.match(sim, /내공이 바닥났다 — 경공은 기력만으로 이어 가고 수면 밟기\(답수무흔\)는 풀린다/, "스팸 없는 1회 안내");
  assert.match(sim, /p\.qiEmptyToastT = 25;/, "안내 쿨다운");
  assert.match(sim, /if \(qiRegen > 0 && p\.qi < effMaxQi\(\)\) p\.qi = Math\.min\(effMaxQi\(\), \(p\.qi \|\| 0\) \+ qiRegen \* dt\);/);
  // 경공 시작(tryDash)은 기력만 본다 — 내공 때문에 경공이 막히지 않는다
  const actions = read("src/game/actions.js");
  const tryDash = actions.slice(actions.indexOf("export function tryDash"), actions.indexOf("export function tryLeap"));
  assert.match(tryDash, /if \(p\.energy < minCost\)/);
  assert.doesNotMatch(tryDash, /p\.qi/, "tryDash 는 내공을 이유로 막지 않는다");
  // 벽차기는 기력 + 내공 1 (기력이 있으면 내공 0이어도 실행)
  assert.match(actions, /p\.qi = spendQi\(p\.qi, LIGHTNESS_QI\.wallKick\);/);
  // 일반 도약·달리기는 기력도 내공도 쓰지 않는다
  const tryLeap = actions.slice(actions.indexOf("export function tryLeap"), actions.indexOf("function protectedWantedSlotIds"));
  assert.doesNotMatch(tryLeap, /p\.qi -=|p\.energy -= WALL_KICK_COST;[\s\S]{0,40}p\.qi <|p\.energy < WALL_KICK_COST[\s\S]{0,30}p\.qi/);
});

// ---------- 4. 피로도: 단계별 유효 상한 + 누적·회복 ----------
test("피로 단계별 유효 상한: 0~29 100% · 30~59 90% · 60~84 80% · 85~100 70%", () => {
  const cases: [number, number][] = [[0, 1], [29, 1], [30, 0.9], [59, 0.9], [60, 0.8], [84, 0.8], [85, 0.7], [100, 0.7]];
  for (const [f, scale] of cases) {
    assert.equal(V.fatigueScale(f), scale, `fatigue ${f}`);
    assert.equal(V.fatigueCapPercent(f), Math.round(scale * 100));
  }
  assert.equal(V.fatigueScale(undefined as any), 1, "값 없으면 100%");
  assert.equal(V.fatigueScale(-50), 1);
  assert.equal(V.fatigueScale(999), 0.7, "100 클램프");
  // 최대 체력: 기본 100(배부름 +20) × 배율 — 반올림
  assert.equal(V.effMaxHpFor({ maxHp: 100, satiated: false, fatigue: 0 }), 100);
  assert.equal(V.effMaxHpFor({ maxHp: 100, satiated: true, fatigue: 0 }), 120);
  assert.equal(V.effMaxHpFor({ maxHp: 100, satiated: true, fatigue: 30 }), 108);
  assert.equal(V.effMaxHpFor({ maxHp: 100, satiated: true, fatigue: 60 }), 96);
  assert.equal(V.effMaxHpFor({ maxHp: 100, satiated: false, fatigue: 85 }), 70);
  // 최대 내공: maxQi 100 × 배율, 내공 무공으로 늘어난 maxQi 110 도 함께
  assert.equal(V.effMaxQiFor({ maxQi: 100, fatigue: 0 }), 100);
  assert.equal(V.effMaxQiFor({ maxQi: 100, fatigue: 30 }), 90);
  assert.equal(V.effMaxQiFor({ maxQi: 110, fatigue: 60 }), 88);
  assert.equal(V.effMaxQiFor({ maxQi: 110, fatigue: 85 }), 77);
  assert.ok(V.effMaxHpFor({ maxHp: 100, fatigue: 85 }) >= 1, "상한은 최소 1");
  assert.equal(V.isFatigued(29), false);
  assert.equal(V.isFatigued(30), true);
});

test("피로 누적: 이동 0.05/초 · 경공 +0.9/초 · 야간 +0.05/초 · 기마 0 · 피격 1.2 · 타격 0.25 · 초식 1.0", () => {
  assert.equal(V.FATIGUE.movePerSec, 0.05);
  assert.equal(V.FATIGUE.dashPerSec, 0.9);
  assert.equal(V.FATIGUE.nightPerSec, 0.05);
  assert.equal(V.FATIGUE.hitTaken, 1.2);
  assert.equal(V.FATIGUE.strike, 0.25);
  assert.equal(V.FATIGUE.technique, 1.0);
  assert.equal(V.fatiguePerSec({ moving: true }), 0.05);
  assert.ok(Math.abs(V.fatiguePerSec({ moving: true, dashing: true }) - 0.95) < 1e-9);
  assert.ok(Math.abs(V.fatiguePerSec({ moving: true, dashing: true, night: true }) - 1.0) < 1e-9);
  assert.equal(V.fatiguePerSec({ moving: true, mounted: true }), 0, "기마 중에는 쌓이지 않는다");
  assert.equal(V.fatiguePerSec({}), 0);
  // 10분(600초) 쉬지 않고 걸으면 30 → 90% 상한 단계 진입
  let p = { maxHp: 100, maxQi: 100, hp: 100, qi: 100, fatigue: 0, restBuffUntil: 0, satietyUntil: 0 };
  for (let i = 0; i < 600; i++) p.fatigue = V.addFatigue(p.fatigue, V.fatiguePerSec({ moving: true }) * 1);
  assert.ok(Math.abs(p.fatigue - 30) < 1e-9, `600초 도보 피로 ${p.fatigue}`);
  const clamped = V.clampPlayerVitals(p, 0)!;
  assert.equal(clamped.effMaxHp, 90);
  assert.equal(clamped.effMaxQi, 90);
  assert.equal(p.hp, 90, "상한이 줄면 현재 체력도 상한 안으로");
  assert.equal(p.qi, 90, "상한이 줄면 현재 내공도 상한 안으로");
  // 전투로도 쌓인다: 피격 5회 + 타격 20회 + 초식 3회 = 6+5+3 = 14
  let f = 0;
  f = V.addFatigue(f, 5 * V.FATIGUE.hitTaken);
  f = V.addFatigue(f, 20 * V.FATIGUE.strike);
  f = V.addFatigue(f, 3 * V.FATIGUE.technique);
  assert.ok(Math.abs(f - 14) < 1e-9, `전투 피로 ${f}`);
  assert.equal(V.addFatigue(95, 30), 100, "100 클램프");
});

test("야간(22:00~05:00) 판정과 숙면 버프: 피로 누적 절반 · 6게임시간", () => {
  assert.equal(V.isNightHour(21 * 60 + 59), false);
  assert.equal(V.isNightHour(22 * 60), true);
  assert.equal(V.isNightHour(23 * 60 + 59), true);
  assert.equal(V.isNightHour(5 * 60 - 1), true, "04:59 는 밤");
  assert.equal(V.isNightHour(5 * 60), false, "05:00 은 아침");
  assert.equal(V.isNightHour(12 * 60), false);
  assert.equal(V.isNightHour(24 * 60 + 22 * 60), true, "다음 날 22:00");
  // 숙면 버프 중에는 같은 활동의 피로 누적이 절반
  assert.equal(V.addFatigue(10, 10, { restBuffed: true }), 15);
  assert.equal(V.addFatigue(10, 10, { restBuffed: false }), 20);
  assert.equal(V.isRestBuffActive(1000, 999), true);
  assert.equal(V.isRestBuffActive(1000, 1000), false, "만료 시각엔 꺼진다");
  assert.equal(V.restBuffRemainingMin(1000, 700), 300);
  assert.equal(V.SLEEP_BUFF.minutes, 360, "숙면 버프는 게임 시간 6시간");
  assert.equal(V.SLEEP_BUFF.fatigueScale, 0.5);
});

test("가벼운 휴식은 피로를 일부만 덜어 낸다: 차 -20 · 운기조식 방 -25", () => {
  assert.ok(V.FATIGUE_RELIEF.tea >= 15 && V.FATIGUE_RELIEF.tea <= 25);
  assert.ok(V.FATIGUE_RELIEF.meditationRoom >= 15 && V.FATIGUE_RELIEF.meditationRoom <= 30);
  assert.equal(V.relieveFatigue(50, V.FATIGUE_RELIEF.tea), 30);
  assert.equal(V.relieveFatigue(10, V.FATIGUE_RELIEF.tea), 0, "0 아래로 내려가지 않는다");
  assert.equal(V.relieveFatigue(80, V.FATIGUE_RELIEF.meditationRoom), 55);
  assert.ok(V.FATIGUE_RELIEF.meditationRoom < 100 - 30, "가벼운 휴식만으로는 상한 70% 구간을 벗어나기 어렵다");
  const pilot = read("src/game/courtyard-pilot.js");
  assert.match(pilot, /relievePlayerFatigue\(p, FATIGUE_RELIEF\.tea\);/);
  const inn = read("src/game/roadside-inn.js");
  assert.match(inn, /relievePlayerFatigue\(p, FATIGUE_RELIEF\.meditationRoom\);/);
});

// ---------- 5. 숙면: 피로 0 · 상한 100% 복구 · 체력·내공 가득 · 숙면 버프 ----------
test("sleepRestorePlayer: 피로 0 · 상한 복구 · 체력·내공·기력 가득 · 내상/취기 해소 · 숙면 버프 6시간", () => {
  const gameMin = 1300; // 21:40
  const p: any = {
    maxHp: 100, hp: 25, maxQi: 112, qi: 8, maxEnergy: 100, energy: 12,
    fatigue: 92, restBuffUntil: 0, satietyUntil: 0, injuryT: 30, drunkUntil: 1400,
  };
  const out = V.sleepRestorePlayer(p, gameMin)!;
  assert.equal(p.fatigue, 0);
  assert.equal(p.restBuffUntil, gameMin + V.SLEEP_BUFF.minutes);
  assert.equal(p.hp, 120, "숙면 후 배부름(+20) 포함 유효 최대 체력 가득");
  assert.equal(p.qi, 112, "내공 가득 (최대 내공 그대로)");
  assert.equal(p.energy, 100, "기력 가득");
  assert.equal(p.injuryT, 0);
  assert.equal(p.drunkUntil, 0);
  assert.ok(p.satietyUntil >= gameMin + 180, "숙면 후 배부름 3시간");
  assert.equal(out.fatigue, 0);
  // 숙면 직후 상한은 100% — fatigueScale(0)=1
  assert.equal(V.effMaxHpFor({ maxHp: p.maxHp, satiated: true, fatigue: p.fatigue }), 120);
  assert.equal(V.effMaxQiFor({ maxQi: p.maxQi, fatigue: p.fatigue }), 112);
  // 버프 중 피로 누적은 절반: 숙면 직후 10분 걸어도 0.05×600×0.5 = 15 (원래 30)
  let f = 0;
  for (let i = 0; i < 600; i++) f = V.addFatigue(f, 0.05, { restBuffed: V.isRestBuffActive(p.restBuffUntil, gameMin) });
  assert.ok(Math.abs(f - 15) < 1e-9, `숙면 버프 중 10분 도보 피로 ${f}`);
  // 6게임시간이 지나면 버프 종료
  assert.equal(V.isRestBuffActive(p.restBuffUntil, p.restBuffUntil), false);
});

test("숙면 배선: 객잔 객실 · 사문 숙소 · 길가 객잔 숙박 · 민가 · 침상이 모두 같은 숙면을 쓴다", () => {
  const actions = read("src/game/actions.js");
  assert.match(actions, /export function restPlayer\(kind = "innRoom"\) \{/);
  assert.match(actions, /sleepRestorePlayer\(p, S\.gameMin\);/);
  assert.match(actions, /if \(roomActive\)\s*opts\.push\(\{ label: "😴 푹 자고 피로 풀기 \(객실 · 무료 · 아침 7시 기상 · 숙면 버프\)", fn: \(\) => restPlayer\("innRoom"\) \}\);/);
  assert.match(actions, /restPlayer\("sectDorm"\)/);
  assert.match(actions, /label: "😴 사문 숙소에서 푹 자고 피로 풀기/);
  assert.match(actions, /const plan = lodgingPlan\(S\.gameMin\);\s*if \(!plan\.ok\) \{ toast\(`🛏 \$\{plan\.reason\}`/);
  const indoor = read("src/game/indoor.js");
  assert.match(indoor, /sleepRestorePlayer\(p, S\.gameMin\);/);
  assert.match(indoor, /피로 해소·체력·내공 가득/);
  const inn = read("src/game/roadside-inn.js");
  assert.equal((inn.match(/sleepRestorePlayer\(p, S\.gameMin/g) || []).length, 3, "숙박·민가 단잠·민가 지불 휴식 3곳");
  assert.match(inn, /p\.qi = effMaxQi\(\); \/\/ 운기조식 방 2시간 — 내공이 가득 찬다/);
});

// ---------- 6. 구버전 세이브 호환 ----------
test("구버전 세이브 마이그레이션: qi·maxQi·fatigue·restBuffUntil 없으면 qi=maxQi·fatigue 0·restBuffUntil 0", () => {
  const old = { hp: 80, maxHp: 100, energy: 40 }; // 로드맵 24절 이전 세이브의 player
  const v = V.sanitizeVitality(old);
  assert.deepEqual(v, { qi: 100, maxQi: 100, fatigue: 0, restBuffUntil: 0 });
  assert.deepEqual(V.sanitizeVitality(null), { qi: 100, maxQi: 100, fatigue: 0, restBuffUntil: 0 });
  // maxQi 만 있고 qi 가 없으면 qi = maxQi
  assert.deepEqual(V.sanitizeVitality({ maxQi: 120 }), { qi: 120, maxQi: 120, fatigue: 0, restBuffUntil: 0 });
  // 정상 값은 그대로
  assert.deepEqual(V.sanitizeVitality({ qi: 40, maxQi: 120, fatigue: 55, restBuffUntil: 900 }),
    { qi: 40, maxQi: 120, fatigue: 55, restBuffUntil: 900 });
  // 망가진 값 정리: 음수·상한 초과·NaN
  assert.deepEqual(V.sanitizeVitality({ qi: 999, maxQi: 120, fatigue: 500, restBuffUntil: -10 }),
    { qi: 120, maxQi: 120, fatigue: 100, restBuffUntil: 0 });
  assert.deepEqual(V.sanitizeVitality({ qi: "x", maxQi: 0, fatigue: "y", restBuffUntil: NaN }),
    { qi: 100, maxQi: 100, fatigue: 0, restBuffUntil: 0 });
  assert.deepEqual(V.sanitizeVitality({ qi: -5, maxQi: 100 }), { qi: 0, maxQi: 100, fatigue: 0, restBuffUntil: 0 });

  const save = read("src/game/save.js");
  assert.match(save, /import \{ sanitizeVitality \} from "\.\/vitality-rules\.js";/);
  assert.match(save, /const vit = sanitizeVitality\(data\.player\);/);
  assert.match(save, /p\.qi = vit\.qi; p\.maxQi = vit\.maxQi; p\.fatigue = vit\.fatigue; p\.restBuffUntil = vit\.restBuffUntil;/);
  assert.match(save, /qi: p\.qi, maxQi: p\.maxQi \|\| 100, fatigue: p\.fatigue \|\| 0, restBuffUntil: p\.restBuffUntil \|\| 0,/);
  assert.match(save, /for \(const k of \["qi", "maxQi", "fatigue", "restBuffUntil"\]\)/);
  assert.match(save, /if \(!isNum\(p\.qi\)\) fix\("player\.qi", \(\) => \{ p\.qi = isNum\(p\.maxQi\) && p\.maxQi > 0 \? p\.maxQi : vit\.qi; \}\);/);
});

// ---------- 7. HUD: HP · 기력 · 내공 3막대 + 피로 상한 잠금 영역 + 배지 ----------
test("모바일 HUD: HP·기력·내공 3막대(별도 피로도 바 없음) · 상한 잠금 영역 · 피로/숙면 배지", () => {
  const html = read("index.html");
  const hud = html.slice(html.indexOf('<div id="hud">'), html.indexOf('<div id="chips">'));
  for (const id of ["hpFill", "hpLock", "enFill", "qiFill", "qiLock", "hpNum", "realmLine", "vitalBadge"])
    assert.ok(hud.includes(`id="${id}"`), `HUD 안 #${id}`);
  assert.equal((hud.match(/class="barRow /g) || []).length, 3, "막대 3개 (HP·기력·내공)");
  assert.ok(!/fatigueFill|fatigueBar|피로도 바/.test(hud), "별도 4번째 피로도 바 없음");
  assert.match(html, /\.barRow\.qiRow \{ height:17px; width:94%;/);
  assert.match(html, /\.barRow\.qiRow \.bar \{ height:10px; \}/);
  assert.match(html, /\.capLock \{ position:absolute; top:0; right:0; bottom:0; width:0%;/, "상한 잠금 영역");
  assert.match(html, /\.vitalBadge\.on \{ display:inline-flex; \}/);
  assert.match(html, /\.vitalBadge\.tired \{[^}]*#e59a3c/, "피로 배지");
  assert.match(html, /\.vitalBadge\.sleep \{[^}]*#5fbfa2/, "숙면 배지");
  // 내공 바 색 대비 (어두운 패널 #2b2318 대비 mid ≥ 4.5 · hi ≥ 10)
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const cssVar = (name: string) => html.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`))![1];
  assert.ok(contrast(cssVar("--qi-hi"), "#2b2318") >= 10);
  assert.ok(contrast(cssVar("--qi-mid"), "#2b2318") >= 4.5);
  assert.ok(contrast(cssVar("--qi-lo"), "#2b2318") >= 4.5);
  // 내공(옥빛 초록)은 기력(푸른색 --mp)과 색 정체성이 다르다
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [qr, qg] = rgb(cssVar("--qi-mid"));
  assert.ok(qg > qr, "내공 바는 초록 계열");
  const [mr, mqg, mb] = rgb(cssVar("--mp-mid"));
  assert.ok(mb > mr && mb >= mqg, "기력 바는 푸른 계열 유지");

  // ui.js 배선: 채움·잠금 폭·배지
  const ui = read("src/game/ui.js");
  assert.match(ui, /qiFill\.style\.width = Math\.max\(0, Math\.min\(100, \(p\.qi \|\| 0\) \/ _effQi \* 100\)\) \+ "%";/);
  assert.match(ui, /const lockPct = Math\.round\(fatigueLockFraction\(\) \* 1000\) \/ 10;/);
  assert.match(ui, /for \(const id of \["hpLock", "qiLock"\]\) \{/);
  assert.match(ui, /const text = buffed \? `숙면` : tired \? `피로` : "";/);
  assert.match(ui, /"hpNum"\)\.textContent = `\$\{Math\.ceil\(p\.hp\)\}\/\$\{_effHp\}`;/);
});

test("HUD 세로 배치: 새 내공 막대가 퀘스트 배너를 가리지 않는다 (퀘스트 배너 아래로 내려감)", () => {
  const html = read("index.html");
  const qTop = Number(html.match(/#questTracker \{ position:fixed; left:8px; top:calc\((\d+)px \+ env\(safe-area-inset-top\)\)/)![1]);
  // HUD 위 8 + hp 20 + gap 3 + 기력 17 + gap 3 + 내공 17 + gap 3 + 경지 줄 ~19 = 90
  assert.ok(qTop >= 92, `퀘스트 배너 top ${qTop}px ≥ 92px (HUD 3막대+경지 줄 아래)`);
});
