// 천하 주유·절경 조망(Vista) PoC 검증 (무한 황학루 5층 발코니).
//  · 확정 좌표·조망 방향, 서쪽 발코니 한정 영역 진입/이탈
//  · 날씨별 안개 배율·원복, 1.5초 정지·시선 조건·이동/차단 해제
//  · 화첩 중복 방지·직렬화·구 세이브 마이그레이션, 회복 상한·쿨다운
//  · 비조망 거점 무변경, ?v= 하드코딩 0, 보호 파일 무변경(소스 검사)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  VISTAS, createVistaState, stepVista, vistaContains, vistaGazeOk,
  vistaFogFactor, vistaFogScale, vistaCamScale, vistaCaption,
  sanitizeVistaBook, recordVistaDiscovery,
} from "../src/game/vista-core.js";
import { localToWorld, YELLOW_CRANE } from "../src/game/multifloor-core.js";

const def = VISTAS[0];
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const atLocal = (x: number, y: number, z: number) => {
  const w = localToWorld(x, z);
  return { x: w.x, y: YELLOW_CRANE.baseY + y, z: w.z };
};
const idle = { inZone: true, moving: false, blocked: false, gazeOk: true, nowSec: 0 };
function run(st: any, input: any, seconds: number, dt = 0.1) {
  const events: any[] = [];
  for (let t = 0; t < seconds - 1e-9; t += dt)
    events.push(stepVista(st, { ...input, nowSec: (input.nowSec || 0) + t }, dt));
  return events;
}

test("확정 좌표와 조망 방향, 전망대 정의 1곳", () => {
  assert.equal(VISTAS.length, 1);
  assert.equal(def.id, "wuhan_yellow_crane");
  assert.deepEqual(
    [def.anchor.x, def.anchor.y, def.anchor.z].map((v: number) => Math.round(v * 100) / 100),
    [167.2, 24.25, -156.8]);
  assert.deepEqual([def.viewDir.x, def.viewDir.z], [-1, 0]); // 서쪽
  // 좌표는 multifloor-core에서 계산한다 (하드코딩 금지)
  assert.match(src("vista-core.js"), /from "\.\/multifloor-core\.js"/);
  assert.doesNotMatch(src("vista-core.js"), /167\.2|24\.25/);
});

test("영역은 서쪽 발코니 구간만, 다른 거점·층에서는 발동하지 않는다", () => {
  assert.ok(vistaContains(def, "wuhan", atLocal(0, 17.84, 12)));
  assert.ok(vistaContains(def, "wuhan", atLocal(-14, 17.84, 10.5)));
  assert.ok(vistaContains(def, "wuhan", atLocal(14, 19.4, 12.75)));
  assert.ok(!vistaContains(def, "wuhan", atLocal(0, 17.84, -12)), "동쪽 발코니 제외");
  assert.ok(!vistaContains(def, "wuhan", atLocal(19, 17.84, 0)), "남북 발코니 제외");
  assert.ok(!vistaContains(def, "wuhan", atLocal(0, 13.44, 12)), "4층 제외");
  assert.ok(!vistaContains(def, "wuhan", atLocal(0, 17.84, 9)), "실내 제외");
  for (const hub of ["luoyang", "kaifeng", "xian", "hangzhou", "inn_village"])
    assert.ok(!vistaContains(def, hub, atLocal(0, 17.84, 12)), `${hub} 무변경`);
});

test("날씨별 안개 배율과 진입·이탈 원복", () => {
  assert.equal(vistaFogFactor("clear"), 0.35);
  assert.equal(vistaFogFactor("cloudy"), 0.35);
  assert.equal(vistaFogFactor("rain"), 0.55);
  assert.equal(vistaFogFactor("snow"), 0.55);
  assert.equal(vistaFogFactor("storm"), 0.55);
  assert.equal(vistaFogFactor("fog"), 0.70);
  assert.equal(vistaFogScale(0, "clear"), 1);
  assert.equal(vistaFogScale(1, "clear"), 0.35);
  const st = createVistaState();
  run(st, idle, 1.25);
  assert.ok(Math.abs(st.fogBlend - 0.5) < 0.02, "2.5초 보간의 중간");
  run(st, idle, 1.5);
  assert.equal(st.fogBlend, 1);
  run(st, { ...idle, inZone: false }, 1.8);
  assert.ok(st.fogBlend <= 0.01, "1.8초 원복");
  assert.equal(vistaFogScale(st.fogBlend, "fog"), 1 - 0.3 * st.fogBlend);
});

test("1.5초 정지 + 시선 ±60도에서만 감상, 이동·차단 시 즉시 해제", () => {
  assert.ok(vistaGazeOk(def, { x: -1, z: 0 }));
  assert.ok(vistaGazeOk(def, { x: -0.5, z: 0.866 }), "60도 경계");
  assert.ok(!vistaGazeOk(def, { x: 0, z: 1 }), "90도 제외");
  assert.ok(!vistaGazeOk(def, { x: 1, z: 0 }), "반대 방향 제외");
  const st = createVistaState();
  let evs = run(st, idle, 1.4);
  assert.ok(!st.contemplating, "1.5초 전에는 감상 아님");
  evs = run(st, idle, 0.2);
  assert.ok(st.contemplating && evs.some((e: any) => e.contemplationStarted));
  assert.ok(evs.some((e: any) => e.showCaption), "시구 표시 1회");
  run(st, idle, 2);
  assert.ok(vistaCamScale(st) > 1.3, "카메라 1.35배 줌아웃");
  evs = run(st, { ...idle, moving: true }, 0.1);
  assert.ok(!st.contemplating && evs.some((e: any) => e.contemplationEnded), "이동 즉시 해제");
  // 같은 방문에서는 시구를 다시 띄우지 않는다
  evs = run(st, idle, 1.6);
  assert.ok(st.contemplating && !evs.some((e: any) => e.showCaption));
  // 전투·메뉴 차단
  evs = run(st, { ...idle, blocked: true }, 0.1);
  assert.ok(!st.contemplating, "차단 상태 해제");
  const st2 = createVistaState();
  run(st2, { ...idle, blocked: true }, 3);
  assert.ok(!st2.contemplating && st2.fogBlend === 0, "차단 중 시작 금지");
  const st3 = createVistaState();
  run(st3, { ...idle, gazeOk: false }, 3);
  assert.ok(!st3.contemplating, "시선 밖이면 감상 없음");
});

test("시간대별 부제와 시구", () => {
  assert.match(vistaCaption(def, 6).subtitle, /운해/);
  assert.match(vistaCaption(def, 12).subtitle, /은빛/);
  assert.match(vistaCaption(def, 18.5).subtitle, /낙조/);
  assert.match(vistaCaption(def, 23).subtitle, /등불/);
  assert.match(vistaCaption(def, 12).line, /황학루 · 장강 조망/);
});

test("화첩 중복 방지·직렬화·구 세이브 마이그레이션", () => {
  assert.deepEqual(sanitizeVistaBook(undefined), { discovered: {} });
  assert.deepEqual(sanitizeVistaBook(null), { discovered: {} });
  assert.deepEqual(sanitizeVistaBook("깨진값"), { discovered: {} });
  const first = recordVistaDiscovery(null, "wuhan_yellow_crane", "3일차 18:20 황혼");
  assert.ok(first.recorded);
  const again = recordVistaDiscovery(first.book, "wuhan_yellow_crane", "9일차 09:00 아침");
  assert.ok(!again.recorded, "중복 기록 방지");
  assert.equal(again.book.discovered.wuhan_yellow_crane.firstAt, "3일차 18:20 황혼");
  const round = sanitizeVistaBook(JSON.parse(JSON.stringify(first.book)));
  assert.deepEqual(round, first.book);
  // save.js 훅: 수집·적용·구버전 마이그레이션
  const save = src("save.js");
  assert.match(save, /vistaBook: clone\(sanitizeVistaBook\(S\.vistaBook\)\)/);
  assert.match(save, /S\.vistaBook = sanitizeVistaBook\(data\.vistaBook\)/);
});

test("회복 상한 10%와 이탈 후 10분 쿨다운", () => {
  const st = createVistaState();
  let heal = 0;
  for (const e of run(st, idle, 80)) heal += e.healPct;
  assert.ok(st.contemplating);
  assert.equal(heal, 10, "한 번의 감상 총 10% 상한");
  // 감상을 끊었다 다시 시작해도 같은 방문 상한은 리셋되지 않는다
  run(st, { ...idle, moving: true }, 0.1);
  heal = 0;
  for (const e of run(st, { ...idle, nowSec: 100 }, 30)) heal += e.healPct;
  assert.equal(heal, 0);
  // 영역 이탈 후 10분 안에는 다시 회복할 수 없다
  run(st, { ...idle, inZone: false, nowSec: 200 }, 0.1);
  heal = 0;
  for (const e of run(st, { ...idle, nowSec: 300 }, 30)) heal += e.healPct;
  assert.equal(heal, 0, "쿨다운 중 회복 없음");
  run(st, { ...idle, inZone: false, nowSec: 400 }, 0.1);
  heal = 0;
  for (const e of run(st, { ...idle, nowSec: 200 + 601 }, 30)) heal += e.healPct;
  assert.ok(heal > 0, "10분 지나면 다시 회복");
});

test("훅 최소 연결, 보호 파일·황학루 파일 무변경, ?v= 0", () => {
  const main = src("main.js");
  assert.equal((main.match(/updateVista\(dt\)/g) || []).length, 1);
  assert.match(main, /vistaCameraScale\(\)/);
  const scene = src("vista-scene.js");
  assert.match(scene, /VISTA_CLOUD_BANDS/);
  assert.doesNotMatch(scene, /TextureLoader|\.png|\.jpg/);
  for (const name of ["vista-core.js", "vista-scene.js"])
    assert.doesNotMatch(src(name), /\?v=/, `${name} ?v= 하드코딩 0`);
  // 황학루 파일럿 파일은 읽기 전용 — vista 모듈이 그 파일을 수정하지 않는다
  assert.doesNotMatch(scene, /multifloor-core|wuhan-yellow-crane/);
});
