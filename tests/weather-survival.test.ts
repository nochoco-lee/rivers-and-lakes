// 짙은 안개 벽 · 날씨 야외 노출(체력/기력 손실·피난·내공 내성) · 야생동물 시야 연동 · 승냥이 표시명 검증
// 2026-12-31 사용자 승인(#5009·#5037). 코어 src/core/weather.ts·wildlife.ts 순수 함수와
// 게임 미러(src/game/weather.js·wildlife.js·main.js·sim.js)의 연결을 함께 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  weatherEffects, fogDensityForWeather, fogOpacityAt, weatherExposureDrain,
  exposureResistance, EXPOSURE_RESIST_MAX, EXPOSURE_COLD_BONUS,
  FOG_WALL_GAIN, FOG_WALL_MAX, INDOOR_FOG_FACTOR,
  HORIZON_FOG_FADE_FACTOR, horizonFogVeil,
} from "../src/core/weather.ts";
import * as Wl from "../src/core/wildlife.ts";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

test("짙은 안개 벽: fog 1.0 → FogExp2 밀도 0.042~0.056, 30m 불투명도 ≥ 0.70, 근거리 선명", () => {
  const fogFull = weatherEffects("fog", 1);
  const rho = fogDensityForWeather(190, fogFull, false);
  assert.ok(rho >= 0.05 && rho <= 0.056, `fog 1.0 density=${rho}`);
  assert.ok(fogOpacityAt(30, rho) >= 0.70, `30m opacity=${fogOpacityAt(30, rho)}`);
  assert.ok(fogOpacityAt(60, rho) >= 0.95, `60m opacity=${fogOpacityAt(60, rho)}`);
  assert.ok(fogOpacityAt(8, rho) <= 0.25, `0~8m 근거리는 선명(8m opacity=${fogOpacityAt(8, rho)})`);
  assert.ok(fogOpacityAt(18, rho) >= 0.45, "18m부터 뚜렷하게 흐려진다");
  assert.ok(fogOpacityAt(35, rho) >= 0.95, "35m 밖은 백색 장막");

  const fog85 = weatherEffects("fog", 0.85);
  const rho85 = fogDensityForWeather(190, fog85, false);
  assert.ok(rho85 >= 0.042 && rho85 <= 0.056, `fog 0.85 density=${rho85}`);
  assert.ok(fogOpacityAt(30, rho85) >= 0.70, `fog 0.85 30m opacity=${fogOpacityAt(30, rho85)}`);
  assert.ok(fogOpacityAt(60, rho85) >= 0.98);
  assert.ok(rho85 < rho, "세기가 오를수록 짙어진다");

  // 가장 짙은 안개 상한과 far 변화(야외 원거리 364 → 밀도 유지, 30m 불투명도 ≥ 0.70)
  const rhoFar = fogDensityForWeather(364, fogFull, false);
  assert.ok(rhoFar <= FOG_WALL_MAX + 1e-9 && rhoFar >= 0.042, `far=364 density=${rhoFar}`);
  assert.ok(fogOpacityAt(30, rhoFar) >= 0.70);
  assert.ok(fogDensityForWeather(87, fogFull, false) <= FOG_WALL_MAX + 1e-9, "아주 먼 far도 상한 유지");

  // fogOpacityAt 기본 성질
  assert.equal(fogOpacityAt(0, 0.05), 0);
  assert.ok(fogOpacityAt(100, 0.05) > fogOpacityAt(30, 0.05));
  assert.ok(fogOpacityAt(1000, 0.05) <= 1);
});

test("맑은 날(clear·cloudy)은 기존 공기 그대로, 폭우·황사·눈·비는 확실히 좁아진다", () => {
  const base = 0.52 / 190;
  const clear = fogDensityForWeather(190, weatherEffects("clear", 1), false);
  assert.ok(Math.abs(clear - base) < 1e-9, `clear=${clear} 가 기존 0.52/far 그대로`);
  assert.ok(fogOpacityAt(30, clear) < 0.02, "맑은 날 30m는 거의 맑다");
  const cloudy = fogDensityForWeather(190, weatherEffects("cloudy", 1), false);
  assert.ok(cloudy < 0.006 && cloudy >= clear, `cloudy=${cloudy}는 옅은 연무만`);

  const r = (k: string, t: number) => fogDensityForWeather(190, weatherEffects(k as any, t), false);
  const rain = r("rain", 1), storm = r("storm", 1), snow = r("snow", 1), dust = r("dust", 1), fog = r("fog", 1);
  assert.ok(clear < cloudy && cloudy < rain && rain < snow && snow < storm && storm < dust && dust < fog,
    `밀도 순서 clear ${clear} < cloudy ${cloudy} < rain ${rain} < snow ${snow} < storm ${storm} < dust ${dust} < fog ${fog}`);
  assert.ok(fogOpacityAt(30, storm) > 0.25, `폭우 30m 불투명도 ${fogOpacityAt(30, storm)}`);
  assert.ok(fogOpacityAt(30, dust) > 0.30, `황사 30m 불투명도 ${fogOpacityAt(30, dust)}`);
  assert.ok(fogOpacityAt(30, snow) > 0.10, `눈 30m 불투명도 ${fogOpacityAt(30, snow)}`);
  assert.ok(fogOpacityAt(30, rain) > fogOpacityAt(30, clear), "비도 맑음보다 흐리다");

  // 실내 완화: 방을 과하게 덮지 않는다
  const indoor = fogDensityForWeather(190, weatherEffects("fog", 1), true);
  assert.ok(indoor <= fog * 0.3 + 1e-9, `indoor=${indoor} ≤ outdoor×0.3`);
  assert.ok(indoor < 0.02 && fogOpacityAt(12, indoor) < 0.1, "실내 12m는 거의 선명");
  assert.ok(indoor > clear, "실내에도 옅은 안개 기운은 남는다");

  // 게임 미러 상수·연결
  const gw = read("src/game/weather.js");
  assert.match(gw, new RegExp(`FOG_WALL_GAIN = ${FOG_WALL_GAIN}`));
  assert.match(gw, new RegExp(`FOG_WALL_MAX = ${FOG_WALL_MAX}`));
  assert.match(gw, new RegExp(`INDOOR_FOG_FACTOR = ${INDOOR_FOG_FACTOR}`));
  assert.match(gw, /export function fogDensityForWeather\(far, wx, indoor = false\)/);
  assert.match(gw, /export function fogOpacityAt\(distance, density\)/);
  const main = read("src/game/main.js");
  assert.match(main, /scene\.fog\.density = fogDensityForWeather\(scene\.fog\.far \|\| 190, wx, indoorNow\)/);
  assert.match(main, /import \{[^}]*fogDensityForWeather[^}]*\} from "\.\/weather\.js"/);
});

test("야외 노출: rain/storm/snow 수치 범위 · shelter/downed/frozen 0 · 황사는 미세 기력만", () => {
  const at = (kind: string, intensity: number, opts: any = {}) =>
    weatherExposureDrain(weatherEffects(kind as any, intensity), opts);
  const calm = { neigongRankOrScore: 0, terrain: "plain", lat: 34 };

  for (const k of ["clear", "cloudy", "fog"] as const) {
    const d = at(k, 1, calm);
    assert.equal(d.hpPerSec, 0, `${k} 체력 손실 0`);
    assert.equal(d.energyPerSec, 0, `${k} 기력 손실 0`);
    assert.equal(d.label, "");
  }
  const dust = at("dust", 1, calm);
  assert.equal(dust.hpPerSec, 0, "황사 체력 손실 0");
  assert.ok(dust.energyPerSec > 0 && dust.energyPerSec <= 0.15, `황사 기력 ${dust.energyPerSec} ≤ 0.15`);

  const ranges: Record<string, { hp: [number, number]; en: [number, number] }> = {
    rain: { hp: [0.12, 0.25], en: [0.45, 0.9] },
    storm: { hp: [0.45, 0.85], en: [0.9, 1.6] },
    snow: { hp: [0.35, 0.75], en: [0.7, 1.3] },
  };
  for (const [k, rg] of Object.entries(ranges)) {
    const hi = at(k, 1, calm), lo = at(k, 0.25, calm);
    assert.ok(hi.hpPerSec >= rg.hp[0] - 1e-6 && hi.hpPerSec <= rg.hp[1] + 1e-6, `${k} 체력 상한 ${hi.hpPerSec}`);
    assert.ok(hi.energyPerSec >= rg.en[0] - 1e-6 && hi.energyPerSec <= rg.en[1] + 1e-6, `${k} 기력 상한 ${hi.energyPerSec}`);
    assert.ok(Math.abs(lo.hpPerSec - rg.hp[0]) < 1e-6, `${k} 체력 하한 ${lo.hpPerSec}`);
    assert.ok(Math.abs(lo.energyPerSec - rg.en[0]) < 1e-6, `${k} 기력 하한 ${lo.energyPerSec}`);
    assert.ok(hi.hpPerSec > lo.hpPerSec && hi.energyPerSec > lo.energyPerSec, `${k} 세기 비례`);
    assert.ok(hi.label.length > 0, `${k} 노출 안내 문구`);
    // 지붕 아래·쓰러짐·시간 정지는 즉시 0
    for (const guard of [{ sheltered: true }, { downed: true }, { frozen: true }]) {
      const d = at(k, 1, { ...calm, ...guard });
      assert.deepEqual(d, { hpPerSec: 0, energyPerSec: 0, label: "" }, `${k} ${JSON.stringify(guard)}`);
    }
    const mid = at(k, 0.7, calm);
    assert.ok(mid.hpPerSec > 0 && mid.hpPerSec < hi.hpPerSec);
  }
  // 체감 시간: 비(0.9) 50초 서 있으면 체력 10 이상 빠진다
  const rain50 = at("rain", 0.9, calm).hpPerSec * 50;
  assert.ok(rain50 >= 8 && rain50 <= 14, `비 0.9 50초 체력 손실 ${rain50}`);
  // 폭우(0.85) 10초면 체력 7~8, 기력 13~15 (명확한 피난 유도)
  const storm = at("storm", 0.85, calm);
  assert.ok(storm.hpPerSec * 10 >= 6 && storm.hpPerSec * 10 <= 9, `폭우 10초 체력 ${storm.hpPerSec * 10}`);
  assert.ok(storm.energyPerSec * 10 >= 12 && storm.energyPerSec * 10 <= 16, `폭우 10초 기력 ${storm.energyPerSec * 10}`);
  // null/빈 입력 안전
  assert.deepEqual(weatherExposureDrain(null as any), { hpPerSec: 0, energyPerSec: 0, label: "" });
  assert.deepEqual(weatherExposureDrain({ kind: "rain" } as any, calm).label,
    "🌧 찬 비에 옷이 젖는다 — 처마 밑으로 피하자");
});

test("내공 내성: 범인 초입 0% → 현경 완숙 65%, 단조 감소 · 북부/산악 눈 한기 +30%", () => {
  assert.equal(exposureResistance(0), 0, "범인 초입(내공 0) 내성 0%");
  assert.equal(exposureResistance(100), EXPOSURE_RESIST_MAX, "현경 완숙(내공 100) 65%");
  assert.equal(EXPOSURE_RESIST_MAX, 0.65);
  let prev = -1;
  for (const s of [0, 10, 15, 25, 40, 48, 64, 80, 88, 96, 100]) {
    const r = exposureResistance(s);
    assert.ok(r >= prev, `내성 단조 증가 score=${s} r=${r}`);
    assert.ok(r >= 0 && r <= 0.65);
    prev = r;
  }
  assert.ok(exposureResistance(15) < exposureResistance(64), "범인 < 절정");
  assert.ok(exposureResistance(64) < exposureResistance(96), "절정 < 현경 초입");

  const storm = (n: any) => weatherExposureDrain(weatherEffects("storm", 1), {
    neigongRankOrScore: n, terrain: "plain", lat: 34,
  });
  const low = storm(0), mid = storm(50), high = storm(100);
  assert.ok(high.hpPerSec < mid.hpPerSec && mid.hpPerSec < low.hpPerSec, "현경 < 중간 < 범인");
  assert.ok(high.energyPerSec < mid.energyPerSec && mid.energyPerSec < low.energyPerSec);
  assert.ok(Math.abs(high.hpPerSec - low.hpPerSec * (1 - 0.65)) < 1e-3, "최대 경감 = 35%만 남는다");
  // {score}·{rank} 형태도 같은 규칙
  assert.ok(Math.abs(storm({ score: 100 }).hpPerSec - high.hpPerSec) < 1e-9);
  assert.ok(Math.abs(storm({ rank: 36 }).hpPerSec - high.hpPerSec) < 1e-9);
  assert.ok(Math.abs(storm({ rank: 1 }).hpPerSec - low.hpPerSec) < 1e-9);

  // 눈 한기: 북부(lat>=38)·산악·설원 지형 +30%, 그 외엔 그대로
  const snow = (o: any) => weatherExposureDrain(weatherEffects("snow", 0.9), { neigongRankOrScore: 0, ...o });
  const plain = snow({ terrain: "plain", lat: 34 });
  const north = snow({ terrain: "plain", lat: 38 });
  const mtn = snow({ terrain: "mountain", lat: 34 });
  const snowT = snow({ terrain: "snow", lat: 30 });
  assert.ok(Math.abs(north.hpPerSec - plain.hpPerSec * EXPOSURE_COLD_BONUS) < 1e-3, "북부 +30%");
  assert.ok(Math.abs(mtn.energyPerSec - plain.energyPerSec * EXPOSURE_COLD_BONUS) < 1e-3, "산악 +30%");
  assert.ok(Math.abs(snowT.hpPerSec - plain.hpPerSec * EXPOSURE_COLD_BONUS) < 1e-3, "설원 +30%");
  const rainNorth = weatherExposureDrain(weatherEffects("rain", 0.9), { neigongRankOrScore: 0, terrain: "mountain", lat: 42 });
  const rainPlain = weatherExposureDrain(weatherEffects("rain", 0.9), { neigongRankOrScore: 0, terrain: "plain", lat: 34 });
  assert.ok(Math.abs(rainNorth.hpPerSec - rainPlain.hpPerSec) < 1e-9, "비는 한기 보정 없음");

  // 게임 미러 상수·호출 연결
  const gw = read("src/game/weather.js");
  assert.match(gw, /export function weatherExposureDrain\(wx, opts = \{\}\)/);
  assert.match(gw, /export function exposureResistance\(neigongScore\)/);
  assert.match(gw, /EXPOSURE_RESIST_MAX = 0\.65/);
  assert.match(gw, /EXPOSURE_COLD_BONUS = 1\.3/);
  const sim = read("src/game/sim.js");
  assert.match(sim, /weatherExposureDrain\(wx, \{/);
  assert.match(sim, /neigongRankOrScore: currentPlayerAxes\(\)\.innerQi/);
  assert.match(sim, /shelteredNow = S\.wilderness \? shelteredAtRoadside\(\)/);
  assert.match(sim, /EXPOSURE_HP_FLOOR/);
  assert.match(sim, /처마 아래로 들어왔다\. 비바람이 그치고 몸이 녹는다/);
  assert.match(sim, /한기와 피로로 몸이 떨린다 — 지붕 아래로 피하십시오/);
  // 로드맵 24절(2027-01-02): 회복 수치는 vitality-rules.js 로 옮겼고, 노출(exposedHp)이면 운기조식·평시 체력 회복과 내공 회복이 모두 멈춘다
  assert.match(sim, /const hpRegen = hpRegenPerSec\(\{\s*meditating: p\.meditating, satiated: isSatiated\(\), sheltering,\s*exposed: exposedHp, downed: p\.downed,/, "노출 중 운기조식·평시 체력 회복 정지");
  assert.match(sim, /const qiRegen = qiRegenPerSec\(\{\s*meditating: p\.meditating, exposed: exposedHp, downed: p\.downed,/, "노출 중 내공 회복 정지");
  assert.match(sim, /if \(exposure\.energyPerSec > 0\)/, "노출 중 기력 회복 정지·손실 적용");
});

test("야생동물 이름표·기척 거리가 wx.visibility에 비례해 줄어든다", () => {
  assert.equal(Wl.wildlifeLabelRange(1), Wl.WILDLIFE_LABEL_BASE);
  assert.equal(Wl.wildlifeGrowlRange(1), Wl.WILDLIFE_GROWL_BASE);
  let prevLabel = 0, prevGrowl = 0;
  for (const v of [0.2, 0.34, 0.439, 0.5, 0.58, 0.68, 0.9, 1]) {
    const l = Wl.wildlifeLabelRange(v), g = Wl.wildlifeGrowlRange(v);
    assert.ok(l >= 7 && l <= 36, `label range v=${v} → ${l}`);
    assert.ok(g >= 14 && g <= 60, `growl range v=${v} → ${g}`);
    assert.ok(l > prevLabel && g > prevGrowl, `visibility 비례 증가 v=${v}`);
    prevLabel = l; prevGrowl = g;
  }
  // 실제 날씨 영향값과 연결: 안개 < 폭우 < 눈 < 비 < 맑음
  const vis = (k: string, t: number) => weatherEffects(k as any, t).visibility;
  const fogL = Wl.wildlifeLabelRange(vis("fog", 1));
  const stormL = Wl.wildlifeLabelRange(vis("storm", 1));
  const snowL = Wl.wildlifeLabelRange(vis("snow", 0.9));
  const rainL = Wl.wildlifeLabelRange(vis("rain", 0.9));
  const clearL = Wl.wildlifeLabelRange(vis("clear", 1));
  assert.ok(fogL < stormL && stormL < snowL && snowL < rainL && rainL < clearL,
    `안개 ${fogL} < 폭우 ${stormL} < 눈 ${snowL} < 비 ${rainL} < 맑음 ${clearL}`);
  assert.ok(fogL <= 13 && clearL === 36, `짙은 안개 이름표 ${fogL}m · 맑음 ${clearL}m`);
  assert.ok(Wl.wildlifeGrowlRange(vis("fog", 1)) > fogL, "기척 반경이 이름표 거리보다 넓다(먼저 소리로 안다)");

  assert.equal(Wl.wildlifeWeatherHides(vis("fog", 0.85)), true);
  assert.equal(Wl.wildlifeWeatherHides(vis("clear", 1)), false);
  assert.match(Wl.wildlifeGrowlLine("fog"), /안개 속에서 짐승의 으르렁거림이 들린다…/);
  assert.match(Wl.wildlifeGrowlLine("snow"), /눈보라/);
  assert.ok(Wl.wildlifeGrowlLine("dust").length > 0);

  // 짙은 안개 으르렁 토스트는 "쫓아오기 시작 OR 이름표 보임"일 때만 (#5201) — 멀리서 조기 레이더 X
  const fogVis = vis("fog", 0.85);
  const fogLabel = Wl.wildlifeLabelRange(fogVis);
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fogVis, behavior: "counter", decision: "chase", dist: 26, labelRange: fogLabel }), true,
    "쫓아오기 시작하면 이름표 거리 밖이어도 으르렁");
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fogVis, behavior: "pack", decision: "wander", dist: fogLabel - 0.1, labelRange: fogLabel }), true,
    "이름표가 보이기 시작하면 #5201 토스트");
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fogVis, behavior: "counter", decision: "wander", dist: fogLabel + 0.1, labelRange: fogLabel }), false,
    "둘 다 아니면(멀리서 어슬렁) 예전처럼 미리 울리지 않는다");
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: vis("clear", 1), behavior: "counter", decision: "chase", dist: 1, labelRange: 36 }), false,
    "맑은 날에는 안개 기첕 토스트 없음");
  assert.equal(Wl.shouldEmitWildlifeGrowl({ visibility: fogVis, behavior: "flee", decision: "flee", dist: 1, labelRange: fogLabel }), false,
    "도망 짐승은 맹수가 아니다");

  // 게임 미러: wildlife.js가 이름표 표시를 labelRangeNow로 제한하고 기척 토스트를 낸다
  const gw = read("src/game/wildlife.js");
  for (const name of ["WILDLIFE_LABEL_BASE = 36", "WILDLIFE_GROWL_BASE = 60", "WILDLIFE_GROWL_VISIBILITY_MAX = 0.8",
    "export function wildlifeLabelRange(visibility, base = WILDLIFE_LABEL_BASE)",
    "export function wildlifeGrowlRange(visibility, base = WILDLIFE_GROWL_BASE)",
    "export function shouldEmitWildlifeGrowl(s)",
    "export function wildlifeGrowlLine(kind)"]) {
    assert.ok(gw.includes(name), `game/wildlife.js 미러: ${name}`);
  }
  assert.match(gw, /import \{ currentWeatherEffects \} from "\.\/weather\.js"/);
  assert.match(gw, /const labelRangeNow = wildlifeLabelRange\(visNow\)/);
  assert.match(gw, /nameLabel\.visible = dist <= labelRangeNow/);
  assert.match(gw, /shouldEmitWildlifeGrowl\(\{\s*visibility: visNow, behavior: a\.def\.behavior, decision: mode,\s*dist, labelRange: labelRangeNow/);
  assert.match(gw, /growlT = 7;/);
  assert.match(gw, /toast\(wildlifeGrowlLine\(wxNow\.kind\)/);
});

test("승냥이 표시명: id는 jackal 유지, 구 표기 잔존 0건", () => {
  const OLD_NAME = "\uc790\uce7c"; // 구 표기 — 이 파일 자체에 리터럴을 남기지 않는다
  const jackal = Wl.speciesById("jackal");
  assert.ok(jackal, "jackal 종이 남아 있다 (id 유지)");
  assert.equal(jackal!.name, "승냥이");
  assert.equal(jackal!.id, "jackal");
  assert.equal(jackal!.behavior, "pack");
  assert.ok(jackal!.terrains.desert, "사막 서식 유지");
  assert.ok(!Wl.SPECIES.some((s) => s.name === OLD_NAME), "구 표기 표시명 없음");

  const items = JSON.parse(read("data/items.json"));
  const fang = items.items.find((i: any) => i.id === "wolf_fang");
  assert.ok(fang.desc.includes("승냥이") && !fang.desc.includes(OLD_NAME), `wolf_fang desc: ${fang.desc}`);
  assert.ok(read("src/game/data.js").includes("늑대·승냥이의 이빨"), "내장 폴백 ITEMS_EMBEDDED도 동기화");
  assert.ok(read("src/game/wildlife.js").includes('id: "jackal", name: "승냥이"'));
  assert.ok(read("src/core/wildlife.ts").includes('id: "jackal", name: "승냥이"'));

  // 저장소 코드·데이터·문서·테스트 전체에 구 표기 잔존 0건 (.git·node_modules 제외)
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === ".git" || name === "node_modules" || name === "assets") continue;
      const p = join(dir, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.size < 6_000_000) {
        const txt = readFileSync(p, "utf8");
        if (txt.includes(OLD_NAME)) hits.push(p);
      }
    }
  };
  walk(new URL(".", root).pathname);
  assert.deepEqual(hits, [], `구 표기 잔존: ${hits.join(", ")}`);
});

test("캐시 버스터: 소스에 하드코딩 ?v= 0 · NPC_PROFILE_VERSION 기본값 dev (배포 시 커밋 SHA 주입)", () => {
  const html = read("index.html");
  assert.ok(!/\?v=\d/.test(html), "index.html 하드코딩 ?v= 0");
  assert.ok(html.includes('src="src/game/main.js"'), "index.html main.js (쿼리 없음)");
  assert.ok(html.includes('src="src/game/vendor/three.min.js"'), "index.html three (쿼리 없음)");
  assert.ok(!html.includes("202612311700"), "이전 토큰 잔존 없음");
  assert.match(read("src/game/npc-profiles.js"), /NPC_PROFILE_VERSION = "dev"/);
  assert.match(read("src/game/npc-profiles.js"), /data\/npc-profiles\/\$\{hubId\}\.json\?v=\$\{NPC_PROFILE_VERSION\}/);
  assert.match(read("src/game/weather.js"), /"\.\/state\.js"/);
  assert.match(read("src/game/sim.js"), /"\.\/wildlife\.js"/);
  assert.match(read("src/game/main.js"), /"\.\/weather\.js"/);
});

test("수묵 원경 산맥 안개 휘장(#5230): 짙은 안개·폭우·눈·황사에서 inkHorizon 링이 안개색으로 녹고 사라진다 · 맑은 날은 그대로", () => {
  // 맑음·흐림은 휘장이 거의 없다 → 기존 수묵 산수 풍경 보존
  assert.equal(horizonFogVeil(weatherEffects("clear", 1).fogDensityFactor), 0);
  assert.ok(horizonFogVeil(weatherEffects("cloudy", 1).fogDensityFactor) <= 0.2);
  // 짙은 안개 0.85 → 완전히 사라짐(불투명도 0)
  const fog85 = weatherEffects("fog", 0.85);
  assert.ok(horizonFogVeil(fog85.fogDensityFactor) >= 0.99, `fog 0.85 veil=${horizonFogVeil(fog85.fogDensityFactor)}`);
  assert.equal(horizonFogVeil(weatherEffects("fog", 1).fogDensityFactor), 1);
  // 폭우·황사·눈·비도 안개에 녹는다
  for (const k of ["storm", "dust", "snow", "rain"]) {
    const v = horizonFogVeil(weatherEffects(k as any, 0.9).fogDensityFactor);
    assert.ok(v > 0.3 && v <= 1, `${k} veil=${v}`);
  }
  assert.equal(HORIZON_FOG_FADE_FACTOR, 1.5);
  // 단조 증가·0..1 경계
  let prev = -1;
  for (const f of [0.5, 1, 1.2, 1.5, 2, 2.5, 3.21, 3.6, 99, NaN]) {
    const v = horizonFogVeil(f);
    assert.ok(v >= 0 && v <= 1, `veil(${f})=${v}`);
    if (Number.isFinite(f) && f <= 10) { assert.ok(v >= prev); prev = v; }
  }
  // 게임 미러·배선: weather.js horizonFogVeil → main.updateSky → skyUniforms.fogVeil → scene.updateEffects inkHorizon
  const gw = read("src/game/weather.js");
  assert.match(gw, /export function horizonFogVeil\(fogDensityFactor\)/);
  assert.match(gw, /HORIZON_FOG_FADE_FACTOR = 1\.5/);
  const main = read("src/game/main.js");
  assert.match(main, /skyUniforms\.fogVeil\.value = horizonFogVeil\(wx\.fogDensityFactor\)/);
  const scene = read("src/game/scene.js");
  assert.match(scene, /fogVeil: \{ value: 0 \}/);
  assert.match(scene, /skyUniforms\.fogVeil\.value/);
  assert.match(scene, /u\.uOpacity\.value = r\.def\.opacity \* \(1 - nightF \* 0\.12\) \* \(1 - veil\)/);
  assert.match(scene, /_hrColor\.lerp\(_hrFog, veil\)/);
});
