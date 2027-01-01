// tests/ui-kit-stage1.test.ts — 2027-01-01 UI 키트 1단계(한지·옥·금테 메인 HUD 스킨) 계약
//
// 1) :root 팔레트(금·옥·먹·한지·체력·기력)와 시스템 한글 폰트 폴백 — 외부 CDN 웹폰트 0.
// 2) HUD/칩/두루마리/팔괘 조이스틱/부채꼴 버튼의 DOM 구조 — 기존 id 전부 보존, 인라인 SVG 아이콘 + .lbl 라벨.
// 3) 버튼 비겹침 실측(정적): 세로(390×844·320×568)와 가로(844×390) CSS 수치로 중심거리 ≥ 반지름합 + 8px,
//    공격이 가장 크다, 왼쪽 운기·지도·조이스틱 비겹침, 초식·무장 알약이 위 버튼과 겹치지 않는다.
// 4) 빈 토스트 가드: 공백만/빈 문구는 띄우지 않고 지운다 · visibility:hidden(지연 없음) + #toast.on 만 표시 · .on 토글.
// 5) 무장/초식/소리 상태는 인라인 색·글자가 아니라 .armed / .ready / .muted 클래스로.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const html = read("../index.html");
const ui = read("../src/game/ui.js");
const style = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>")).replace(/\/\*[\s\S]*?\*\//g, "");

// 아주 단순한 CSS 파서: 선택자 → { 속성: 값 } (뒤 선언이 이긴다). "@media (max-height:500px)" 안 규칙은 따로 모은다.
type Decls = Record<string, string>;
type Rules = Record<string, Decls>;
function parseDecls(body: string): Decls {
  const d: Decls = {};
  for (const part of body.split(";")) {
    const k = part.indexOf(":");
    if (k < 0) continue;
    const prop = part.slice(0, k).trim(), val = part.slice(k + 1).trim();
    if (prop && val) d[prop] = val;
  }
  return d;
}
function parseRules(src: string, includeMedia = true): Rules {
  const out: Rules = {};
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    const prelude = src.slice(i, open).trim().replace(/\s+/g, " ");
    let depth = 1, j = open + 1;
    while (j < src.length && depth > 0) { const c = src[j]; if (c === "{") depth++; else if (c === "}") depth--; j++; }
    const body = src.slice(open + 1, j - 1);
    if (prelude.startsWith("@media")) {
      if (includeMedia && prelude.includes("(max-height:500px)") && !prelude.includes("min-width")) {
        for (const [k, v] of Object.entries(parseRules(body))) Object.assign((out[k] ||= {}), v);
      }
    } else if (!prelude.startsWith("@")) {
      for (const sel of prelude.split(",")) {
        const s = sel.trim(); if (!s) continue;
        Object.assign((out[s] ||= {}), parseDecls(body));
      }
    }
    i = j;
  }
  return out;
}
const portrait = parseRules(style, false); // 세로(높이>500) 기본 규칙만

const prop = (sel: string, rules: Rules, name: string) => {
  const v = rules[sel]?.[name];
  assert.ok(v !== undefined, `${sel} 의 ${name} 선언이 있어야 한다`);
  return v;
};
const num = (sel: string, rules: Rules, name: string) => {
  const v = prop(sel, rules, name);
  const m = v.match(/^(?:calc\()?(\d+)px/);
  assert.ok(m, `${sel} ${name}: ${v} 에서 px 수치`);
  return Number(m![1]);
};
const box = (sel: string, rules: Rules, W: number, H: number) => {
  const wv = prop(sel, rules, "width");
  const w = wv === "auto" ? 0 : num(sel, rules, "width"); // 알약은 폭 auto — 오른쪽 끝(right) 기준으로만 견준다
  const h = num(sel, rules, "height");
  const left = rules[sel]?.right !== undefined ? W - num(sel, rules, "right") - w : num(sel, rules, "left");
  const top = H - num(sel, rules, "bottom") - h;
  return { left, top, w, h, cx: left + w / 2, cy: top + h / 2, r: Math.min(w, h) / 2 };
};
const gapOf = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
  Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - b.r;

// 가로 규칙 = 세로 기본 + @media (max-height:500px) 블록(안에 든 min-width 전용 블록 제외).
function landscapeRules(): Rules {
  const out: Rules = {};
  for (const [k, v] of Object.entries(portrait)) Object.assign((out[k] ||= {}), v);
  // 블록 단위로 훑어 "(max-height:500px)" 이고 "min-width" 가 없는 @media 안 규칙만 덮는다
  let i = 0;
  while (i < style.length) {
    const open = style.indexOf("{", i);
    if (open < 0) break;
    const prelude = style.slice(i, open).trim().replace(/\s+/g, " ");
    let depth = 1, j = open + 1;
    while (j < style.length && depth > 0) { const c = style[j]; if (c === "{") depth++; else if (c === "}") depth--; j++; }
    if (prelude.startsWith("@media") && prelude.includes("(max-height:500px)") && !prelude.includes("min-width")) {
      for (const [k, v] of Object.entries(parseRules(style.slice(open + 1, j - 1)))) Object.assign((out[k] ||= {}), v);
    }
    i = j;
  }
  return out;
}
const wide = landscapeRules();

// ---------- 1. 팔레트 · 폰트 ----------
test("UI 키트 1단계 :root 팔레트(금·옥·먹·한지·체력·기력)와 시스템 한글 폰트 폴백 — 외부 CDN 웹폰트 0", () => {
  const root = portrait[":root"];
  assert.ok(root, ":root 변수 블록");
  for (const v of ["--gold-hi", "--gold-mid", "--gold-lo", "--jade-hi", "--jade-mid", "--jade-lo", "--ink-dark",
    "--paper-hi", "--paper-mid", "--paper-lo", "--hp-hi", "--hp-lo", "--mp-hi", "--mp-lo", "--font-serif", "--font-sans"])
    assert.ok(v in root, `:root ${v}`);
  assert.equal(root["--gold-hi"], "#f2d593", "금테 밝은 톤");
  assert.equal(root["--jade-mid"], "#4e8070", "옥 중간 톤");
  assert.match(root["--font-sans"], /"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",/, "시스템 한글 폰트 폴백");
  assert.ok(!/fonts\.googleapis|fonts\.gstatic|@import\s+url\(http/i.test(html), "외부 CDN 웹폰트 의존 0");
  assert.equal(portrait["body"]["font-family"], "var(--font-sans)", "본문 폰트는 var(--font-sans)");
});

// ---------- 2. DOM 구조 · 아이콘 ----------
test("HUD 스킨 DOM: 옥패 인장 俠 · 인라인 SVG 아이콘 · 두루마리 봉 · 팔괘 조이스틱 · 부채꼴 버튼 라벨 (기존 id 전부 보존)", () => {
  const hud = html.slice(html.indexOf('<div id="hud">'), html.indexOf('<div id="chips">'));
  assert.ok(hud.includes('class="seal"') && hud.includes(">俠</text>"), "옥빛 인장 배지 俠 (기본 SVG 얼굴 아님)");
  for (const id of ["hpFill", "enFill", "hpNum", "realmLine", "realmHudTitle", "realmHudStep"])
    assert.ok(hud.includes(`id="${id}"`), `HUD 안 #${id}`);
  assert.match(prop(".barRow", portrait, "border"), /1\.5px solid var\(--gold-mid\)/, "금테 체력·기력 바");
  assert.match(prop("#hpFill", portrait, "background"), /linear-gradient\(180deg, var\(--hp-hi\) 0%, var\(--hp-mid\) 45%, var\(--hp-lo\) 100%\)/, "체력 바 그라데이션");
  assert.match(prop("#enFill", portrait, "background"), /linear-gradient\(180deg, var\(--mp-hi\) 0%, var\(--mp-mid\) 45%, var\(--mp-lo\) 100%\)/, "기력 바 그라데이션");
  assert.match(prop("#realmLine", portrait, "border"), /1px solid var\(--jade-mid\)/, "경지 알약 옥빛 테두리");
  // 재화 캡슐: 세 항목이 각자 인라인 SVG 아이콘 + 숫자 span(id 유지)으로 한 캡슐에
  const chips = html.slice(html.indexOf('<div id="chips">'), html.indexOf('<div id="climbPill"'));
  assert.ok(chips.includes('class="resPill"'), "금테 재화 캡슐");
  for (const id of ["gold", "standing", "credit"]) assert.ok(chips.includes(`id="${id}"`), `#${id}`);
  assert.equal((chips.match(/class="resItem"/g) || []).length, 3, "재화 3종");
  assert.equal((chips.match(/<svg /g) || []).length, 6, "재화 3 + 소리·가방·메뉴 3 = 인라인 SVG 6개");
  assert.ok(chips.includes('class="miniBtns"') && chips.includes('id="btnMute"') && chips.includes('id="btnBag"') && chips.includes('id="btnDetail"'),
    "상단 미니 버튼 세 봉(한 줄)");
  assert.ok(chips.includes('id="alertChip"'), "경고 칩 유지");
  // 두루마리 퀘스트 배너: 한지 그라데이션 + 양끝 나무 봉 ::before/::after, ★ 는 questText 안에 이미 있다
  assert.match(prop("#questLine", portrait, "background"), /linear-gradient\(180deg, var\(--paper-hi\) 0%, var\(--paper-mid\) 68%, var\(--paper-lo\) 100%\)/, "한지 그라데이션");
  assert.equal(prop("#questLine", portrait, "color"), "#2f2414", "한지 위 먹색 글자");
  assert.match(prop("#questLine::before", portrait, "background"), /linear-gradient\(90deg, #5e4120, #b38849 48%, #4d3418\)/, "나무 봉 그라데이션");
  assert.equal(prop("#questLine::before", portrait, "left"), "-3px", "왼쪽 나무 봉");
  assert.equal(prop("#questLine::after", portrait, "right"), "-3px", "오른쪽 나무 봉");
  assert.ok(!html.includes('id="questStar"'), "★ 중복 별 제거 (questText 가 이미 ★ 를 포함)");
  // 팔괘 조이스틱: 8방위 괘선 SVG + 금테 노브 (pointer-events none)
  const touch = html.slice(html.indexOf('<div id="touch">'));
  const joy = touch.slice(touch.indexOf('<div id="joyBase"'), touch.indexOf('id="btnAtk"'));
  assert.equal((joy.match(/<g transform="rotate\(/g) || []).length, 8, "팔괘 8방위 괘선");
  assert.equal(prop("#joyBase svg", portrait, "pointer-events"), "none", "괘선 SVG 는 터치를 가로채지 않는다");
  assert.ok(joy.includes('id="joyKnob"'), "조이스틱 노브");
  // 부채꼴 버튼: 원형 7개(공격·경공·도약·상호작용·위장·운기·지도)는 SVG 아이콘 + 흰 .lbl 라벨
  for (const [id, label] of [["btnAtk", "공격"], ["btnDash", "경공"], ["btnLeap", "도약"], ["btnAct", "상호작용"],
    ["btnDis", "위장"], ["btnMed", "운기"], ["btnMap", "지도"]] as const) {
    const m = touch.match(new RegExp(`id="${id}"[\\s\\S]*?</div>`));
    assert.ok(m, `#${id}`);
    assert.ok(m![0].includes("<svg ") && m![0].includes(`<span class="lbl">${label}</span>`), `#${id} 아이콘 + 라벨 ${label}`);
  }
  // 초식·무장은 한 줄 컴팩트 라벨 유지 (JS 가 textContent 를 갱신하므로 버튼 자체가 라벨)
  assert.match(touch, /id="btnTech" title="초식 \(G\)">초식 · 없음<\/div>/, "#btnTech 라벨");
  assert.match(touch, /id="btnArmed" title="무장\/해제 \(T\)">🕊 비무장<\/button>/, "#btnArmed 라벨");
  // 금테·먹색 방사형 스킨
  assert.match(prop(".tbtn", portrait, "background"), /radial-gradient\(circle at 35% 28%/, "먹색 방사형 버튼 배경");
  assert.equal(prop(".tbtn", portrait, "border"), "2px solid var(--gold-mid)", "금테 테두리");
  assert.equal(prop("#btnArmed.armed", portrait, "border-color"), "#d96b59", "무장 시 붉은 금테 강조");
  // 모으기 도약 게이지 규칙 보존
  assert.match(prop("#btnLeap.charging::after", portrait, "background"), /conic-gradient\(#ffd75e calc\(var\(--charge\) \* 1%\)/, "도약 게이지");
  assert.equal(prop("#btnLeap.charging::after", portrait, "content"), '""', "게이지 의사요소");
});

// ---------- 3. 비겹침 실측 (정적 기하) ----------
test("버튼 비겹침(세로 390×844·320×568): 중심거리 ≥ 반지름합 + 8px · 공격이 가장 큼 · 왼쪽 운기·지도·조이스틱 비겹침", () => {
  for (const [W, H] of [[390, 844], [320, 568]]) {
    const ids = ["#btnAtk", "#btnLeap", "#btnDash", "#btnDis", "#btnAct"];
    const B = Object.fromEntries(ids.map((id) => [id, box(id, portrait, W, H)]));
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const g = gapOf(B[ids[i]], B[ids[j]]);
      assert.ok(g >= 8 - 1e-9, `${W}×${H} ${ids[i]}↔${ids[j]} 간격 ${g.toFixed(1)}px ≥ 8px`);
    }
    // 시안에서 겹쳤던 경공↔도약: 중심거리 ≥ 반지름합 + 8px
    const leapDashDist = Math.hypot(B["#btnLeap"].cx - B["#btnDash"].cx, B["#btnLeap"].cy - B["#btnDash"].cy);
    assert.ok(leapDashDist >= B["#btnLeap"].r + B["#btnDash"].r + 8, `${W}×${H} 경공↔도약 중심거리 ${leapDashDist.toFixed(1)}`);
    assert.ok(B["#btnAtk"].r > Math.max(B["#btnLeap"].r, B["#btnDash"].r, B["#btnAct"].r, B["#btnDis"].r), "공격 최우선 크게");
    // 초식·무장 알약은 세로로만 쌓여 겹치지 않는다 (오른쪽 정렬, 높이 46 ≥ 44 터치)
    const act = B["#btnAct"];
    const tech = box("#btnTech", portrait, W, H), armed = box("#btnArmed", portrait, W, H);
    assert.equal(tech.h, 46); assert.equal(armed.h, 46);
    assert.ok(tech.top + tech.h <= act.top - 4, `초식 알약은 상호작용 위 (간격 ${act.top - (tech.top + tech.h)}px ≥ 4)`);
    assert.ok(armed.top + armed.h <= tech.top - 4, `무장 알약은 초식 위 (간격 ${tech.top - (armed.top + armed.h)}px ≥ 4)`);
    // 알약은 오른쪽 정렬 — 오른쪽 끝이 공격·상호작용과 같은 영역 안
    assert.ok(tech.left + tech.w >= act.left + act.w - 1 && armed.left + armed.w >= act.left + act.w - 1, "알약 오른쪽 정렬");
    // 왼쪽: 운기·지도·조이스틱
    const joy = box("#joyBase", portrait, W, H), med = box("#btnMed", portrait, W, H), map = box("#btnMap", portrait, W, H);
    assert.ok(gapOf(med, joy) >= 8 && gapOf(map, joy) >= 8, "운기·지도와 조이스틱 간격 ≥ 8px");
    const medMapDist = Math.hypot(med.cx - map.cx, med.cy - map.cy);
    assert.ok(medMapDist >= med.r + map.r + 8, `운기↔지도 중심거리 ${medMapDist.toFixed(1)} ≥ 반지름합 + 8`);
    assert.ok(med.top + med.h <= joy.top - 8 && map.top + map.h <= joy.top - 8, "운기·지도는 조이스틱 윗변과 8px 이상");
    // 좌우 클러스터 비충돌: 왼쪽 최대 x < 오른쪽 최소 x (320px 폭에서도)
    const leftRight = Math.max(joy.left + joy.w, med.left + med.w, map.left + map.w);
    const rightLeft = Math.min(...ids.map((id) => B[id].left));
    assert.ok(leftRight + 8 <= rightLeft, `${W}×${H} 좌우 클러스터 사이 ≥ 8px (${leftRight} < ${rightLeft})`);
  }
});

test("버튼 비겹침(가로 844×390): 짧은 높이 미디어 규칙에서도 중심거리 ≥ 반지름합 + 8px · 운기·지도는 조이스틱 오른쪽", () => {
  const W = 844, H = 390;
  const ids = ["#btnAtk", "#btnLeap", "#btnDash", "#btnDis", "#btnAct"];
  const B = Object.fromEntries(ids.map((id) => [id, box(id, wide, W, H)]));
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const g = gapOf(B[ids[i]], B[ids[j]]);
    assert.ok(g >= 8 - 1e-9, `가로 ${ids[i]}↔${ids[j]} 간격 ${g.toFixed(1)}px ≥ 8px`);
  }
  const leapDashDist = Math.hypot(B["#btnLeap"].cx - B["#btnDash"].cx, B["#btnLeap"].cy - B["#btnDash"].cy);
  assert.ok(leapDashDist >= B["#btnLeap"].r + B["#btnDash"].r + 8, `가로 경공↔도약 중심거리 ${leapDashDist.toFixed(1)}`);
  assert.ok(B["#btnAtk"].r > Math.max(B["#btnLeap"].r, B["#btnDash"].r, B["#btnAct"].r, B["#btnDis"].r), "가로에서도 공격이 가장 큼");
  for (const id of ids) { const b = box(id, wide, W, H); assert.ok(b.w >= 44 && b.h >= 44, `가로 ${id} ≥ 44px`); }
  const tech = box("#btnTech", wide, W, H), armed = box("#btnArmed", wide, W, H);
  assert.equal(tech.h, 44); assert.equal(armed.h, 44);
  const act = B["#btnAct"];
  assert.ok(tech.top + tech.h <= act.top - 4, `가로: 초식 알약이 상호작용 위 (간격 ${act.top - (tech.top + tech.h)}px ≥ 4)`);
  assert.ok(armed.top + armed.h <= tech.top - 4, `가로: 무장 알약이 초식 위 (간격 ${tech.top - (armed.top + armed.h)}px ≥ 4)`);
  // 나침반(top 48px, 52px — 가로 미디어 규칙)은 우상단: 무장 알약이 그 아래로 내려와 겹치지 않는다
  const compassBottom = 48 + 52;
  assert.ok(armed.top >= compassBottom + 8, `가로: 무장 알약이 나침반 아래 (armed.top ${armed.top} ≥ ${compassBottom + 8})`);
  // 가로: 운기·지도는 조이스틱 오른쪽 아래 줄 — 세로 겹침은 x 로 분리
  const joy = box("#joyBase", wide, W, H), med = box("#btnMed", wide, W, H), map = box("#btnMap", wide, W, H);
  assert.ok(med.left >= joy.left + joy.w + 8, "가로: 운기 버튼이 조이스틱 오른쪽과 8px 이상");
  assert.ok(map.left >= med.left + med.w + 8, "가로: 지도 버튼이 운기 오른쪽과 8px 이상");
  assert.ok(med.left + med.w <= W && med.top + med.h <= H, "가로: 운기 버튼이 화면 안");
});

// ---------- 4. 빈 토스트 가드 ----------
test("빈 #toast 알약 수정: 공백만/빈 문구는 띄우지 않고 지운다 · #toast 는 visibility:hidden 이고 .on 일 때만 보인다", () => {
  const t = portrait["#toast"];
  assert.equal(t["visibility"], "hidden", "#toast 기본 숨김");
  assert.ok(!/visibility/.test(t["transition"] || ""), "숨김에 지연 없음 (느린 프레임에서도 빈 알약이 남지 않게)");
  assert.equal(portrait["#toast.on"]["visibility"], "visible", ".on 이면 표시");
  assert.match(ui, /const text = String\(msg \?\? ""\)\.trim\(\);/, "toast() 공백 정규화");
  assert.match(ui, /if \(!text\) \{ hideToast\(\); textEl\.textContent = ""; return; \}/, "빈 문구는 숨기고 텍스트 비움");
  // 빈 문구는 소문 로그에도 남기지 않는다 (guard 가 pushToastLog 앞)
  assert.ok(ui.indexOf("if (!text) { hideToast();") < ui.indexOf("pushToastLog(toastLog, text, toastClockLabel(S.gameMin))"),
    "빈 문구는 pushToastLog 전에 반환");
  assert.match(ui, /el\.classList\.add\("on"\);/, "toast() 가 .on 추가");
  const hide = ui.slice(ui.indexOf("export function hideToast()"), ui.indexOf("export function toastIsTruncated"));
  assert.match(hide, /el\.classList\.remove\("on"\);/, "hideToast 가 .on 제거");
  // 2줄 클램프·trunc·expanded 계약은 그대로 (회귀 방지)
  assert.equal(prop("#toastText", portrait, "-webkit-line-clamp"), "2", "2줄 클램프");
  assert.equal(prop("#toast.trunc", portrait, "pointer-events"), "auto");
  assert.equal(prop("#toast.expanded #toastText", portrait, "-webkit-line-clamp"), "unset");
});

// ---------- 5. 상태 클래스 ----------
test("무장/초식/소리 상태 표시는 인라인 색·글자가 아니라 클래스(.armed / .ready / .muted) — 스킨은 CSS 가 맡는다", () => {
  assert.match(ui, /armedBtn\.classList\.toggle\("armed", !!p\.armed\)/);
  assert.match(ui, /techBtn\.classList\.toggle\("ready", ready\)/);
  assert.ok(!/armedBtn\.style\.background/.test(ui), "무장 버튼 인라인 배경 제거");
  assert.ok(!/techBtn\.style\.background/.test(ui), "초식 버튼 인라인 배경 제거");
  assert.equal(prop("#btnTech.ready", portrait, "border-color"), "#ffd75e");
  assert.equal(prop("#btnTech:not(.ready)", portrait, "opacity"), ".8");
  // 소리 버튼도 글자 대신 SVG 음파/엑스
  assert.match(ui, /muteBtn\.classList\.toggle\("muted", !!getAudioSettings\(\)\.muted\)/);
  assert.equal(prop("#btnMute.muted .wave", portrait, "display"), "none");
  assert.equal(prop("#btnMute.muted .muteX", portrait, "display"), "block");
});
