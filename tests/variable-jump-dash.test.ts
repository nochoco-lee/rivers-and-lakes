// 모으기(차지) 도약 · 누르는 동안 경공 · 짙은 안개 으르렁 토스트 조건 검증
// 2026-12-31 사용자 승인(#5068 · #5201). 코어 src/core/movement.ts·wildlife.ts 순수 함수와
// 게임 미러(src/game/movement.js·actions.js·sim.js·input.js·main.js·index.html) 연결을 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Core from "../src/core/movement.ts";
import * as Game from "../src/game/movement.js";
import * as Wl from "../src/core/wildlife.ts";
import {
  LEAP_VEL, DASH_LEAP_VEL, DASH_DURATION, DASH_COST, DASH_COOLDOWN,
} from "../src/core/lightness.ts";
import { lightnessJumpProfile, JUMP_PHYSICS } from "../src/core/realm.ts";
import { PLUM_CLIMB_HEIGHT } from "../src/game/plum-climb.js";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

// ── 1. 모으기 도약 곡선 ────────────────────────────────────────────
test("모으기 도약 곡선: 톡(≤0.12s)은 가볍게 낮은 도약(0.48~0.55) · 0.12~0.55 easeOut 상승 · 0.55s 이상 1.00 캡", () => {
  const tap = Core.jumpChargeFactor(0.1);
  assert.ok(tap >= 0.48 && tap <= 0.55, `톡 계수 0.48~0.55 (실제 ${tap})`);
  assert.equal(Core.jumpChargeFactor(0), tap, "0초 누름도 톡과 같다");
  assert.equal(Core.jumpChargeFactor(0.12), tap, "0.12s 경계까지는 톡");
  assert.equal(tap, 0.5);
  // 상승 구간: 0.12 ~ 0.55 사이는 톡보다 높고 1.00 미만
  const mid = Core.jumpChargeFactor(0.3);
  assert.ok(mid > 0.55 && mid < 1, `중간 계수 ${mid}`);
  const early = Core.jumpChargeFactor(0.16);
  assert.ok(early > tap && early < mid, "초반에 빠르게 차오른다 (easeOut)");
  // 0.55s 이상은 정확히 1.00 캡 — 절대 초과하지 않는다
  assert.equal(Core.jumpChargeFactor(0.55), 1);
  assert.equal(Core.jumpChargeFactor(0.56), 1);
  assert.equal(Core.jumpChargeFactor(5), 1);
  assert.equal(Core.jumpChargeFactor(999), 1);
  // 단조 비감소 + [0.5, 1] 범위 (비정상 입력 포함)
  let prev = 0;
  for (let t = 0; t <= 1.2; t += 0.01) {
    const f = Core.jumpChargeFactor(t);
    assert.ok(f >= prev - 1e-12, `단조 증가 t=${t.toFixed(2)} f=${f}`);
    assert.ok(f >= 0.48 && f <= 1, `범위 t=${t.toFixed(2)} f=${f}`);
    prev = f;
  }
  for (const bad of [-1, -0.5, NaN, Infinity, undefined as any, "x" as any]) {
    const f = Core.jumpChargeFactor(bad);
    assert.ok(f >= 0.48 && f <= 1, `비정상 입력 ${String(bad)} → ${f}`);
  }
  // 게이지 진행률·만충 판정
  assert.equal(Core.jumpChargeProgress(0), 0);
  assert.ok(Math.abs(Core.jumpChargeProgress(0.275) - 0.5) < 1e-9);
  assert.equal(Core.jumpChargeProgress(0.55), 1);
  assert.equal(Core.jumpChargeProgress(2), 1);
  assert.equal(Core.isJumpChargeFull(0.54), false);
  assert.equal(Core.isJumpChargeFull(0.55), true);
});

test("톡 도약은 낮고 잦은 계단·발목 담장용 · 풀차지 1.00은 매화장 61.58m 순수 물리 상한을 그대로 보존한다", () => {
  // 톡 = 수직 속도 0.50 → 정점 높이 25%
  const fullApex = Core.jumpApexHeight(LEAP_VEL, 0.55, JUMP_PHYSICS.gravity);
  const tapApex = Core.jumpApexHeight(LEAP_VEL, 0.1, JUMP_PHYSICS.gravity);
  assert.ok(Math.abs(tapApex - fullApex * 0.25) < 1e-9, `톡 정점 ${tapApex}m = 풀의 25%`);
  assert.ok(tapApex > 0.3 && tapApex < 0.9, `톡 도약 ${tapApex.toFixed(2)}m — 계단·발목 담장을 가볍게`);
  assert.ok(tapApex < fullApex * 0.3);

  // 풀차지(1.00): 범인·현경 모두 예전 최대 도약과 수치가 정확히 같다
  const top = lightnessJumpProfile(100);
  assert.equal(top.jumpVelScale, 2.55);
  assert.ok(Math.abs(top.leapVel - LEAP_VEL * top.jumpVelScale) < 1e-9, "round4 기존 공식 그대로");
  assert.ok(Math.abs(LEAP_VEL * top.jumpVelScale * Core.jumpChargeFactor(0.55) - top.leapVel) < 1e-9, "풀차지 일반 도약 = 기존 최대");
  assert.ok(Math.abs(DASH_LEAP_VEL * top.jumpVelScale * Core.jumpChargeFactor(0.55) - top.dashLeapVel) < 1e-9, "풀차지 대시 도약 = 기존 최대");
  assert.ok(Math.abs(LEAP_VEL * 2.55 * Core.jumpChargeFactor(0.55) - 24.225) < 1e-9, "round4 이전 정확값 보존");
  assert.equal(PLUM_CLIMB_HEIGHT, 61.58, "매화장 천상 정상 61.58m 그대로");
  // 풀차지 정점 높이(현경)도 기존 공식과 동일
  const fullTop = (top.leapVel ** 2) / (2 * JUMP_PHYSICS.gravity);
  assert.ok(Math.abs(Core.jumpApexHeight(top.leapVel, 0.55, JUMP_PHYSICS.gravity) - fullTop) < 1e-9);

  // 게임 배선: actions.tryLeap 이 chargeFactor를 곱하고 jumpVelScale 배선은 그대로다
  const actions = read("src/game/actions.js");
  assert.match(actions, /p\.vy = \(p\.dashT > 0 \? DASH_LEAP_VEL : LEAP_VEL\) \* jumpScale \* chargeFactor/);
  assert.match(actions, /const chargeFactor = jumpChargeFactor\(chargeHoldSec\)/);
  assert.match(actions, /currentLightnessProfile\(\)\.jumpVelScale/);
  assert.match(actions, /export function tryLeap\(chargeHoldSec = 0\)/);
  // sim.js: 누르면 모으기 시작 → 떼면 tryLeap(holdSec) · 조건 이탈 시 취소
  const sim = read("src/game/sim.js");
  assert.match(sim, /p\.leapCharging = true; p\.leapChargeT = 0/);
  assert.match(sim, /if \(!input\.leapHeld\) \{ \/\/ 떼면 발사/);
  assert.match(sim, /if \(canChargeHere\) tryLeap\(holdSec\)/);
  assert.match(sim, /p\.leapChargeT = Math\.min\(JUMP_CHARGE_MAX_SEC, p\.leapChargeT \+ dt\)/);
  assert.match(sim, /uiInputFocused\(\)/);
  assert.match(sim, /swimmingNow/);
  assert.match(sim, /aboardNow/);
  assert.match(sim, /cancelCharge\(\)/);
});

test("모으기 도약 안전장치: 공중/말/쓰러짐/수영/배/UI 포커스 취소 · blur·pointercancel·visibilitychange 해제", () => {
  // UI 입력 포커스 판정 (순수 함수)
  assert.equal(Core.uiInputFocused({ activeElement: { tagName: "INPUT" } }), true);
  assert.equal(Core.uiInputFocused({ activeElement: { tagName: "textarea" } }), true);
  assert.equal(Core.uiInputFocused({ activeElement: { tagName: "SELECT" } }), true);
  assert.equal(Core.uiInputFocused({ activeElement: { tagName: "DIV", isContentEditable: true } }), true);
  assert.equal(Core.uiInputFocused({ activeElement: { tagName: "BODY" } }), false);
  assert.equal(Core.uiInputFocused({ activeElement: null }), false);
  assert.equal(Core.uiInputFocused(null), false);

  // input.js: 누르고 있음 상태 + 해제 안전장치
  const inp = read("src/game/input.js");
  assert.match(inp, /dashHeld: false, leapHeld: false/);
  assert.match(inp, /if \(e\.code === "Space"\) \{ input\.dash = true; input\.dashHeld = true;/);
  assert.match(inp, /input\.leap = true; input\.leapHeld = true;/);
  assert.match(inp, /if \(e\.code === "Space"\) input\.dashHeld = false;/);
  assert.match(inp, /input\.leapHeld = false;/);
  assert.match(inp, /addEventListener\("pointercancel", releaseHoldPointer\)/);
  assert.match(inp, /addEventListener\("pointerup", releaseHoldPointer\)/);
  assert.match(inp, /addEventListener\("lostpointercapture", release\)/);
  assert.match(inp, /addEventListener\("blur", releaseAllHeld\)/);
  assert.match(inp, /visibilitychange", \(\) => \{ if \(document\.hidden\) releaseAllHeld\(\); \}/);
  assert.match(inp, /bindHold\("btnDash", "dash"\); bindHold\("btnLeap", "leap"\)/);
  // 메뉴·지도 정지 중에는 모으기 취소
  assert.match(inp, /e\.code === "Escape"/);
});

// ── 2. 누르는 동안 이어지는 경공 ──────────────────────────────────
test("경공 홀드: 최대 지속은 기존 DASH_DURATION(0.45s) 그대로 · 톡=최소 스텝(0.08s) · 짧게 쓰면 기력도 적게", () => {
  assert.equal(Core.DASH_HOLD_MAX_SEC, DASH_DURATION, "최대 지속 = 기존 0.45s (더 길어지지 않는다)");
  assert.equal(Core.DASH_HOLD_MAX_SEC, 0.45);
  assert.equal(Core.DASH_MIN_STEP_SEC, 0.08);
  assert.equal(Core.DASH_ENERGY_BASE, DASH_COST);
  assert.equal(Core.DASH_ENERGY_BASE, 18);
  // 홀드 시간 → 지속은 [0.08, 0.45] 로 잘린다
  assert.equal(Core.dashDurationForHold(0), 0.08);
  assert.equal(Core.dashDurationForHold(0.03), 0.08);
  assert.equal(Core.dashDurationForHold(0.2), 0.2);
  assert.equal(Core.dashDurationForHold(0.45), 0.45);
  assert.equal(Core.dashDurationForHold(2), 0.45, "기력이 남아도 0.45s 이상은 못 간다");

  // 기력: 풀홀드 총 소모 = 기존 18 · 톡 스텝은 훨씬 적게
  assert.equal(Core.dashEnergyUsed(0.45), 18, "풀홀드 = 기존 총량 18");
  assert.equal(Core.dashEnergyUsed(2), 18, "최대 한계 캡");
  const tapCost = Core.dashEnergyUsed(0.1);
  assert.ok(tapCost > 2 && tapCost < 6, `0.1s 톡 스텝 기력 ${tapCost}`);
  assert.ok(tapCost < DASH_COST * 0.3, "톡 스텝은 기존 대시의 30% 미만");
  assert.equal(Core.dashMinCost(), 3, "최소 스텝 비용 = round(18×0.08/0.45)");
  assert.equal(Core.dashMinCost(15), 3);
  // 틱 비례 소모 합 = 풀홀드 18 (13.5틱 × 1/30s)
  const ticks = Math.round(0.45 / 0.45 * 13.5);
  const dt = 0.45 / ticks;
  let sum = 0;
  for (let i = 0; i < ticks; i++) sum += Core.dashEnergyTickCost(DASH_COST, dt);
  assert.ok(Math.abs(sum - DASH_COST) < 1e-9, `틱 합 ${sum}`);
  assert.ok(Math.abs(Core.dashEnergyTickCost(DASH_COST, 1 / 30) * 30 - 40) < 1e-9, "초당 40 = 18/0.45");

  // 이어가기 판정: 누르고 있으면 최대 지속까지, 떼면 최소 스텝을 채운 뒤 종료, 기력 0/쓰러짐/탑승 즉시 종료
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.2, energy: 10 }), true);
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.44, energy: 1 }), true);
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.45, energy: 5 }), false, "최대 지속 도달 → 자연 종료");
  assert.equal(Core.dashShouldContinue({ held: false, usedSec: 0.03, energy: 50 }), true, "최소 스텝 전에는 안 멈춘다");
  assert.equal(Core.dashShouldContinue({ held: false, usedSec: 0.08, energy: 50 }), false, "최소 스텝 채우면 즉시 종료");
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.1, energy: 0 }), false, "기력 바닥 → 종료");
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.1, energy: 5, downed: true }), false);
  assert.equal(Core.dashShouldContinue({ held: true, usedSec: 0.1, energy: 5, mounted: true }), false);

  // 게임 배선: actions.tryDash 즉시 시작 · sim 비례 소모 · 종료 시 DASH_COOLDOWN
  const actions = read("src/game/actions.js");
  assert.match(actions, /p\.dashT = DASH_DURATION; \/\/ 최대 한계 = 기존 고정 대시 그대로/);
  assert.match(actions, /p\.dashHold = true;/);
  assert.match(actions, /p\.dashCooldownT = 0;/);
  assert.match(actions, /dashMinCost\(dashCost\)/);
  const sim = read("src/game/sim.js");
  assert.match(sim, /if \(input\.dash\) \{ tryDash\(moveWx, moveWz\); input\.dash = false; \}/, "누르는 순간 즉시 돌진");
  assert.match(sim, /if \(p\.dashHold\) \{/);
  assert.match(sim, /dashEnergyTickCost\(holdDashCost, dt\)/);
  assert.match(sim, /dashShouldContinue\(\{/);
  assert.match(sim, /held: !!input\.dashHeld, usedSec, energy: p\.energy/);
  assert.match(sim, /p\.dashCooldownT = Math\.max\(p\.dashCooldownT, DASH_COOLDOWN\)/);
  assert.equal(DASH_COOLDOWN, 0.25);
  // 경공 무공(lightness) 초식 대시는 홀드와 무관하게 기존 지속·비용 그대로
  assert.match(actions, /p\.dashHold = false; \/\/ 경공 초식 대시는 홀드와 무관하게/);
  assert.match(actions, /p\.dashT = Math\.max\(p\.dashT \|\| 0, plan\.dashDuration\)/);
  // 로드맵 24절: 초식·절기의 소모는 기력(p.energy)이 아니라 내공(p.qi)이다 — 경공 대시의 기력 비례 소모는 위 sim 단언 그대로
  assert.match(actions, /p\.qi -= plan\.cost;/);
  // 하지 않은 대시: 기술 대시 중에는 비례 소모를 하지 않는다 (dashHold=false)
  assert.match(sim, /if \(p\.dashHold\) \{/);
});

// ── 3. 코어 ↔ 게임 미러 패리티 ───────────────────────────────────
test("movement 코어 ↔ 게임 미러 패리티: 상수·곡선·판정이 모든 표본에서 같다", () => {
  for (const k of ["JUMP_CHARGE_TAP_SEC", "JUMP_CHARGE_MAX_SEC", "JUMP_CHARGE_TAP_FACTOR",
    "JUMP_CHARGE_MIN_FACTOR", "JUMP_CHARGE_MAX_FACTOR", "DASH_HOLD_MAX_SEC", "DASH_MIN_STEP_SEC",
    "DASH_ENERGY_BASE"] as const) {
    assert.equal((Game as any)[k], (Core as any)[k], `상수 ${k}`);
  }
  for (let t = 0; t <= 1.0; t += 0.013) {
    assert.equal(Game.jumpChargeFactor(t), Core.jumpChargeFactor(t), `factor(${t})`);
    assert.equal(Game.jumpChargeProgress(t), Core.jumpChargeProgress(t), `progress(${t})`);
    assert.equal(Game.dashDurationForHold(t), Core.dashDurationForHold(t), `duration(${t})`);
    assert.equal(Game.dashEnergyUsed(t), Core.dashEnergyUsed(t), `energy(${t})`);
  }
  for (const t of [0, 0.08, 0.12, 0.3, 0.45, 0.55, 1, NaN]) {
    assert.equal(Game.isJumpChargeFull(t), Core.isJumpChargeFull(t));
    assert.equal(Game.dashEnergyUsed(t, 15), Core.dashEnergyUsed(t, 15));
  }
  for (const s of [
    { held: true, usedSec: 0.2, energy: 10 }, { held: false, usedSec: 0.03, energy: 10 },
    { held: false, usedSec: 0.2, energy: 10 }, { held: true, usedSec: 0.46, energy: 10 },
    { held: true, usedSec: 0.2, energy: 0 }, { held: true, usedSec: 0.2, energy: 10, downed: true },
  ]) assert.equal(Game.dashShouldContinue(s), Core.dashShouldContinue(s), JSON.stringify(s));
  assert.equal(Game.uiInputFocused({ activeElement: { tagName: "INPUT" } }), true);
  assert.equal(Game.uiInputFocused({ activeElement: { tagName: "CANVAS" } }), false);
});

// ── 4. 시각 피드백 배선 ───────────────────────────────────────────
test("모으기 시각 피드백: 발밑 기운 링(만충 금빛) · btnLeap 원형 게이지 · 살짝 웅크림 (hero-player.js 무수정)", () => {
  const main = read("src/game/main.js");
  assert.match(main, /import \{ updateJumpChargeFx \} from "\.\/charge-fx\.js"/);
  assert.match(main, /import \{ jumpChargeProgress \} from "\.\/movement\.js"/);
  assert.match(main, /const chargeK = p\.leapCharging \? jumpChargeProgress\(p\.leapChargeT\) : 0;/);
  assert.match(main, /playerMesh\.group\.scale\.set\(1 \+ 0\.05 \* chargeK, crouchY, 1 \+ 0\.05 \* chargeK\)/);
  assert.match(main, /updateJumpChargeFx\(dt, p, chargeK, !!p\.leapCharging\)/);
  assert.match(main, /updateJumpChargeHud\(p\.leapCharging \? chargeK : -1\)/);
  const fx = read("src/game/charge-fx.js");
  assert.match(fx, /export function updateJumpChargeFx/);
  assert.match(fx, /export function jumpChargeFxState/);
  assert.match(fx, /0xffd75e/); // 만충 금빛
  assert.match(fx, /halo/);     // 만충 반짝임
  assert.match(fx, /RingGeometry/);
  const ui = read("src/game/ui.js");
  assert.match(ui, /export function updateJumpChargeHud\(progress\)/);
  assert.match(ui, /btn\.classList\.add\("charging"\)/);
  assert.match(ui, /btn\.style\.setProperty\("--charge"/);
  const html = read("index.html");
  assert.match(html, /#btnLeap\.charging::after \{ content:""; position:absolute;/);
  assert.match(html, /conic-gradient\(#ffd75e calc\(var\(--charge\) \* 1%\)/);
  assert.match(html, /#btnLeap\.charging\.full::after/);
  // 보호 파일 무변경: hero-player.js 가 웅크림을 직접 건드리지 않는다
  const hp = read("src/game/hero-player.js");
  assert.ok(!hp.includes("leapCharging"), "보호 파일 hero-player.js 무수정");
  assert.ok(!hp.includes("chargeK"));
});

// ── 5. 짙은 안개 으르렁 토스트 조건 (전수) ─────────────────────────
test("shouldEmitWildlifeGrowl: 시야<0.8 · 맹수 · (chase OR dist<=labelRange) 의 AND — 그 외 전부 false", () => {
  const vis = [1, 0.95, 0.8, 0.79, 0.68, 0.58, 0.5, 0.45, 0.34, 0.2];
  const behaviors = ["flee", "counter", "pack"];
  const decisions = ["wander", "flee", "chase"];
  const labelRanges = [12, 20];
  for (const v of vis) {
    for (const behavior of behaviors) {
      for (const decision of decisions) {
        for (const labelRange of labelRanges) {
          for (const dist of [0, 5, 11.9, 12, 13, 20, 25, 60, 100]) {
            const expected = v < 0.8 && behavior !== "flee" && (decision === "chase" || dist <= labelRange);
            const got = Wl.shouldEmitWildlifeGrowl({ visibility: v, behavior, decision, dist, labelRange });
            assert.equal(got, expected,
              `vis=${v} ${behavior} ${decision} dist=${dist} label=${labelRange} → ${got}`);
          }
        }
      }
    }
  }
  // 맑은 날(visibility >= 0.8)은 어떤 경우에도 안 울린다
  for (const behavior of behaviors)
    for (const decision of decisions)
      assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: 0.8, behavior, decision, dist: 0, labelRange: 30 }), false);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: 1, behavior: "counter", decision: "chase", dist: 0.5, labelRange: 36 }), false);
  // 안개(0.85): 쫓아오기 시작(chase)만으로 이름표 거리 밖에서도 true, 이름표 보임만으로도 true
  const fog85Vis = 1 - (1 - 0.34) * 0.85;
  const fogLabel = Wl.wildlifeLabelRange(fog85Vis);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fog85Vis, behavior: "counter", decision: "chase", dist: 40, labelRange: fogLabel }), true);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fog85Vis, behavior: "pack", decision: "wander", dist: fogLabel, labelRange: fogLabel }), true);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fog85Vis, behavior: "flee", decision: "flee", dist: 1, labelRange: fogLabel }), false);
  // 비정상 입력
  assert.equal(Wl.shouldEmitWildlifeGrowl(null as any), false);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: 0.34, behavior: "counter", decision: "wander", dist: NaN, labelRange: 12 }), false);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: 0.34, behavior: "counter", decision: "chase", dist: NaN, labelRange: 12 }), true);
  // 소스: wildlife.js 가 새 조건을 쓰고 기척 반경 원격 트리거(growlRangeNow)를 더 이상 쓰지 않는다
  const gw = read("src/game/wildlife.js");
  assert.match(gw, /export function shouldEmitWildlifeGrowl\(s\)/);
  assert.ok(!gw.includes("growlRangeNow"), "조기 레이더 반경 제거");
  assert.match(gw, /growlT = 7;/);
});
