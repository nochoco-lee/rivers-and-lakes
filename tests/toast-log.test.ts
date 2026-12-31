// tests/toast-log.test.ts — 2026-12-31 토스트 3줄 반잘림 픽스 + ▾ 탭 펼치기 + ☰ 최근 소문·알림 로그
//
// 1) toast-log.js 순수 헬퍼: 25건 링버퍼 · 직전 연속 중복 병합(×N) · 게임 시각 라벨 · 잘림 판정.
// 2) index.html DOM/CSS 계약: #toast(패딩 컨테이너)와 #toastText(2줄 클램프) 분리로 3번째 줄 삐져나옴 0,
//    .trunc(pointer-events:auto + ▾ 힌트) · .expanded(클램프 해제·45dvh 스크롤·타이머 정지) · 가로 모드 안전 폭/높이,
//    ☰ 드로어 안 #toastLogPanel/#toastLogList.
// 3) ui.js 배선: toast() 가 로그 기록·잘림 측정·.trunc 토글, 탭 펼침/닫힘·다른 화면 터치 닫힘, 새 토스트 시 초기화.
// 4) 모든 소스에 ?v= 하드코딩 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TOAST_LOG_LIMIT, createToastLog, pushToastLog, toastClockLabel, toastLogNewestFirst, toastLogSummary, isToastTruncated,
} from "../src/game/toast-log.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const html = read("../index.html");
const ui = read("../src/game/ui.js");
const logSrc = read("../src/game/toast-log.js");

test("toast-log: 최근 25건 링버퍼 — 25건을 넘으면 가장 오래된 항목부터 밀려난다", () => {
  assert.equal(TOAST_LOG_LIMIT, 25);
  const log = createToastLog();
  assert.equal(log.limit, 25);
  assert.deepEqual(log.entries, []);
  for (let i = 1; i <= 30; i++) pushToastLog(log, `소문 ${i}`, `1일차 0${i % 10}:00`);
  assert.equal(log.entries.length, 25, "25건만 유지");
  assert.equal(log.entries[0].text, "소문 6", "가장 오래된 5건 밀려남");
  assert.equal(log.entries[24].text, "소문 30", "마지막 항목이 최신");
  // 최신 우선 목록
  const newest = toastLogNewestFirst(log);
  assert.equal(newest[0].text, "소문 30");
  assert.equal(newest[24].text, "소문 6");
  // 원본을 뒤집지 않는다
  assert.equal(log.entries[0].text, "소문 6");
  const s = toastLogSummary(log);
  assert.equal(s.shown, 25);
  assert.equal(s.total, 25);
  // limit 인자와 빈 문구
  const tiny = createToastLog(3);
  for (const t of ["a", "b", "c", "d"]) pushToastLog(tiny, t, "");
  assert.deepEqual(tiny.entries.map((e: any) => e.text), ["b", "c", "d"]);
  assert.equal(pushToastLog(tiny, "   ", "1일차 00:00"), null, "빈 문구 무시");
});

test("toast-log: 직전 연속 중복 토스트는 1건으로 병합(×N) — 사이에 다른 문구가 끼면 새 항목", () => {
  const log = createToastLog();
  pushToastLog(log, "🗞 길 소문: 녹림이 통행료를 걷는다", "1일차 09:00");
  pushToastLog(log, "🗞 길 소문: 녹림이 통행료를 걷는다", "1일차 09:05");
  pushToastLog(log, "🗞 길 소문: 녹림이 통행료를 걷는다", "1일차 09:10");
  assert.equal(log.entries.length, 1, "연속 중복 3회 → 1건");
  assert.equal(log.entries[0].count, 3);
  assert.equal(log.entries[0].time, "1일차 09:10", "최신 시각으로 갱신");
  assert.deepEqual(toastLogSummary(log), { shown: 1, total: 3 });
  // 다른 문구가 끼면 새 항목, 그 뒤 같은 문구는 다시 새 항목
  pushToastLog(log, "⚔ 악당 토벌! 평판 +4", "1일차 09:12");
  pushToastLog(log, "🗞 길 소문: 녹림이 통행료를 걷는다", "1일차 09:20");
  assert.equal(log.entries.length, 3);
  assert.equal(log.entries[2].text, "🗞 길 소문: 녹림이 통행료를 걷는다");
  assert.equal(log.entries[2].count, 1);
  assert.deepEqual(toastLogSummary(log), { shown: 3, total: 5 });
  // 앞뒤 공백은 같은 문구로 본다
  pushToastLog(log, "  🗞 길 소문: 녹림이 통행료를 걷는다  ", "1일차 09:25");
  assert.equal(log.entries.length, 3);
  assert.equal(log.entries[2].count, 2);
});

test("toast-log: 게임 시각 라벨(일차 HH:MM)과 잘림 판정(scrollHeight > clientHeight + 2)", () => {
  assert.equal(toastClockLabel(0), "1일차 00:00");
  assert.equal(toastClockLabel(9 * 60 + 5), "1일차 09:05");
  assert.equal(toastClockLabel(1440 + 13 * 60 + 7), "2일차 13:07");
  assert.equal(toastClockLabel(-5), "1일차 00:00");
  // 잘림: 내용 높이가 보이는 높이보다 2px 넘게 크면 true
  assert.equal(isToastTruncated({ scrollHeight: 51, clientHeight: 34 }), true, "3줄 → 잘림");
  assert.equal(isToastTruncated({ scrollHeight: 36, clientHeight: 34 }), false, "2px 이내 오차는 안 잘림");
  assert.equal(isToastTruncated({ scrollHeight: 34, clientHeight: 34 }), false, "딱 맞음");
  assert.equal(isToastTruncated(null), false);
  // 실제 식: scrollHeight > clientHeight + 2
  assert.match(logSrc, /textEl\.scrollHeight > textEl\.clientHeight \+ slack/);
});

test("index.html: #toast 패딩 컨테이너 ↔ #toastText 2줄 클램프 분리 (3번째 줄 반잘림 0px)", () => {
  // DOM: 내부 래퍼 분리 + ▾ 힌트
  assert.match(html, /<div id="toast" role="status"><span id="toastText"><\/span><span id="toastHint" aria-hidden="true">▾<\/span><\/div>/);
  const rule = (sel: string) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = html.match(new RegExp(`(?:^|\\n)\\s*${esc} \\{([^}]*)\\}`, "s"));
    assert.ok(m, `${sel} 규칙 존재`);
    return m![1];
  };
  const toast = rule("#toast");
  const text = rule("#toastText");
  // #toast 컨테이너는 패딩·배경·테두리·터치 차단만 — 클램프/overflow 숨김 없음(3번째 줄이 패딩 밖으로 삐져나올 요소 자체가 없다)
  assert.match(toast, /padding:5px 12px;/);
  assert.match(toast, /pointer-events:none;/);
  assert.match(toast, /width:max-content; max-width:min\(88vw,420px\);/);
  assert.equal(/-webkit-line-clamp/.test(toast), false, "#toast 자체에는 line-clamp 없음");
  assert.equal(/-webkit-box/.test(toast), false, "#toast 자체에는 -webkit-box 없음");
  assert.equal(/overflow:hidden/.test(toast), false, "#toast 자체에는 overflow:hidden 없음(패딩 잘림 방지)");
  // 안쪽 #toastText 가 2줄 클램프 + padding 0 + overflow hidden
  assert.match(text, /-webkit-line-clamp:2;/);
  assert.match(text, /-webkit-box-orient:vertical;/);
  assert.match(text, /display:-webkit-box;/);
  assert.match(text, /padding:0;/);
  assert.match(text, /overflow:hidden;/);
});

test("index.html: .trunc(탭 가능 + ▾ 힌트) · .expanded(클램프 해제·45dvh 스크롤·▾→▴) · 가로 모드 안전 처리", () => {
  const rule = (sel: string) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = html.match(new RegExp(`(?:^|\\n)\\s*${esc} \\{([^}]*)\\}`, "s"));
    assert.ok(m, `${sel} 규칙 존재`);
    return m![1];
  };
  // 잘린 토스트만 터치 가능 + 우측 ▾ 힌트 표시
  const trunc = rule("#toast.trunc");
  assert.match(trunc, /pointer-events:auto;/);
  assert.match(trunc, /cursor:pointer;/);
  assert.match(trunc, /padding-right:24px;/);
  assert.match(rule("#toast.trunc #toastHint"), /display:block;/);
  const hint = rule("#toastHint");
  assert.match(hint, /display:none;/);
  assert.match(hint, /position:absolute;/);
  // 펼침: 클램프 해제 + 스크롤(max-height 45dvh) + 자동 닫힘은 JS 타이머 정지
  const expText = rule("#toast.expanded #toastText");
  assert.match(expText, /display:block;/);
  assert.match(expText, /-webkit-line-clamp:unset;/);
  assert.match(expText, /overflow-y:auto;/);
  assert.match(expText, /max-height:min\(45dvh,/);
  assert.match(expText, /touch-action:pan-y;/);
  assert.match(rule("#toast.expanded"), /cursor:pointer;/);
  // 가로 모드(높이 ≤500·폭 ≥700): 펼침이 화면 안에 들어오게 max-width / max-height 안전 처리
  const land = html.match(/@media \(max-height:500px\) and \(min-width:700px\) \{([\s\S]*?)\n  \}\n/);
  assert.ok(land, "가로 모드 미디어 쿼리");
  assert.match(land![1], /#toast\.expanded \{[^}]*max-width:min\(60vw,520px\);[^}]*max-height:calc\(100dvh - 16px - env\(safe-area-inset-top\)\);[^}]*overflow-y:auto;/s);
  assert.match(land![1], /#toast\.expanded #toastText \{[^}]*max-height:calc\(100dvh - 40px - env\(safe-area-inset-top\)\);/s);
});

test("index.html: ☰ 드로어 안 '최근 소문·알림' 섹션 (본화면 버튼 추가 0)", () => {
  const detail = html.slice(html.indexOf('<div id="detailPanel">'), html.indexOf('<div id="questTracker">'));
  assert.ok(detail.includes('id="toastLogPanel"'), "드로어 안 최근 소문·알림 패널");
  assert.ok(detail.includes('id="toastLogList"'), "로그 목록");
  assert.ok(detail.includes("📜 최근 소문·알림"), "섹션 제목");
  assert.ok(detail.indexOf('id="toastLogPanel"') < detail.indexOf('id="toastLogList"'));
  // 본화면(드로어 밖)에 별도 토스트 로그 버튼을 만들지 않는다
  const body = html.slice(html.indexOf("<body"));
  const outside = body.slice(0, body.indexOf('<div id="detailPanel">')) + body.slice(body.indexOf('<div id="questTracker">'));
  assert.equal(/toastLog(Panel|List|Btn|Open)/.test(outside), false, "본화면 토스트 로그 버튼 0");
  // 목록 스크롤·시각·문구·중복 횟수 CSS
  assert.match(html, /#toastLogList \{[^}]*max-height:min\(34dvh,240px\);[^}]*overflow-y:auto;/s);
  assert.match(html, /\.toastLogRow \{/);
  assert.match(html, /\.toastLogTime \{/);
  assert.match(html, /\.toastLogMsg \{/);
  assert.match(html, /\.toastLogTimes \{/);
});

test("ui.js 배선: toast() 잘림 측정·.trunc/.expanded 토글·타이머 정지·다른 화면 터치 닫힘·새 토스트 초기화", () => {
  // toast-log.js import·사용
  assert.match(ui, /import \{[^}]*\bcreateToastLog\b[^}]*\bpushToastLog\b[^}]*\btoastLogNewestFirst\b[^}]*\} from "\.\/toast-log\.js"/);
  assert.match(ui, /import \{[^}]*\bisToastTruncated\b[^}]*\} from "\.\/toast-log\.js"/);
  assert.match(ui, /export const toastLog = createToastLog\(\);/);
  assert.match(ui, /pushToastLog\(toastLog, text, toastClockLabel\(S\.gameMin\)\)/);
  assert.match(ui, /export function renderToastLog\(/);
  assert.match(ui, /toastLogNewestFirst\(toastLog\)/);
  // toast(): 잘림 측정 후 .trunc 토글, 로그 기록, 자동 닫힘 예약
  const fn = ui.slice(ui.indexOf("export function toast("), ui.indexOf("/** ☰ 드로어 '최근 소문·알림'"));
  assert.match(fn, /textEl\.textContent = text;/);
  assert.match(fn, /el\.style\.opacity = 1;/);
  assert.match(fn, /el\.classList\.toggle\("trunc", toastIsTruncated\(textEl\)\)/);
  assert.match(fn, /el\.classList\.remove\("expanded"\)/);
  assert.match(fn, /scheduleToastHide\(ms\)/);
  assert.match(fn, /renderToastLog\(\)/);
  // 탭 → .expanded + 힌트 ▾→▴ + 타이머 일시정지, 다시 탭/다른 화면 터치 → hideToast
  assert.match(ui, /if \(toastExpanded\) \{ hideToast\(\); return; \}/);
  assert.match(ui, /el\.classList\.add\("expanded"\)/);
  assert.match(ui, /hint\.textContent = "▴"/);
  assert.match(ui, /toastPausedLeft = Math\.max\(0, toastHideAt - performance\.now\(\)\)/);
  assert.match(ui, /if \(toastTimer\) \{\s*clearTimeout\(toastTimer\); toastTimer = 0;/);
  assert.match(ui, /document\.addEventListener\("pointerdown", \(e\) => \{[\s\S]*?if \(!toastExpanded\) return;[\s\S]*?hideToast\(\);[\s\S]*?\}, true\)/);
  // 숨길 때 trunc 제거(투명 토스트가 터치를 가로채지 않게)
  const hide = ui.slice(ui.indexOf("export function hideToast()"), ui.indexOf("export function toastIsTruncated"));
  assert.match(hide, /el\.classList\.remove\("expanded", "trunc"\)/);
  assert.match(hide, /el\.style\.opacity = 0;/);
  assert.match(hide, /hint\.textContent = "▾"/);
  // ☰ 패널을 열 때 로그를 최신으로 렌더
  assert.match(ui, /if \(open\) \{ detailOpenedAt = performance\.now\(\); renderToastLog\(true\); \}/);
  // 잘림 판정은 toast-log.js 의 isToastTruncated 로 위임
  assert.match(ui, /export function toastIsTruncated\(textEl\) \{\s*return isToastTruncated\(textEl\);/);
});

test("토스트 개편 소스: ?v= 하드코딩 0 (배포 시 Actions 가 SHA 주입)", () => {
  for (const [name, s] of [["index.html", html], ["ui.js", ui], ["toast-log.js", logSrc]] as const)
    assert.equal(/\?v=/.test(s), false, `${name} ?v= 하드코딩 0`);
});
