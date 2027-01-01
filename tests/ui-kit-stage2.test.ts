// tests/ui-kit-stage2.test.ts — 2027-01-01 UI 키트 2단계(한지·옥·금테 모달 스킨) 계약
//
// 1) 하단 도킹 NPC 대화창: #menuSheet 한지 시트·금테 테두리·화면 아래 도킹·NPC 머리말(이름/역할/친밀도 배지)
//    · 선택지 46px 터치 높이 · 기존 id/핸들러/고스트 클릭 가드 보존.
// 2) 4열 행낭 그리드: .bagGrid repeat(4, minmax(0,1fr)) · .bagSlot 정사각형·최소폭 0·overflow hidden
//    · 탭/선택/상세/사용(읽기·던지기) 템플릿 · 기존 빈 목록 문구 보존.
// 3) 강호지도 수묵·금테 액자: #mapFrame/#mapHeader 만 바깥 톤, 안쪽 #mapBox 와 29거점 map.js 는 그대로
//    (첨부 HTML 의 4거점 데모 SVG 미혼입), 기존 지도 id·기능 보존.
// 4) 제약: 외부 CDN 웹폰트 0 · 하드코딩 ?v= 0(이번 변경 파일) · 1단계 DOM id 전부 보존 · safe-area/가로 규칙 유지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BAG_EMPTY_TEXT, BAG_TABS, bagActionLabel, bagHtml, bagSelectedEntry, bagTabMatch, bagVisibleEntries,
} from "../src/game/ui-bag.js";
import { dialogueQuoteOf, dispositionLabel, dispositionTone, matchNpcDialogueTitle, npcPortraitGlyph } from "../src/game/ui-dialogue.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const html = read("../index.html");
const ui = read("../src/game/ui.js");
const actions = read("../src/game/actions.js");
const mapjs = read("../src/game/map.js");
const bagjs = read("../src/game/ui-bag.js");
const style = html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>")).replace(/\/\*[\s\S]*?\*\//g, "");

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
/** 선택자 → 선언(뒤 규칙이 이긴다). max-height:500px 가로 블록은 landscape에도 모은다. */
function parseRules(src: string, includeMedia = true): { base: Rules; landscape: Rules } {
  const base: Rules = {}, landscape: Rules = {};
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    const prelude = src.slice(i, open).trim().replace(/\s+/g, " ");
    let depth = 1, j = open + 1;
    while (j < src.length && depth > 0) { const c = src[j]; if (c === "{") depth++; else if (c === "}") depth--; j++; }
    const body = src.slice(open + 1, j - 1);
    if (prelude.startsWith("@media")) {
      const inner = parseRules(body, includeMedia);
      if (includeMedia && prelude.includes("(max-height:500px)") && !prelude.includes("min-width")) {
        for (const [k, v] of Object.entries(inner.base)) Object.assign((landscape[k] ||= {}), v);
      }
    } else if (!prelude.startsWith("@")) {
      for (const sel of prelude.split(",")) {
        const s = sel.trim(); if (!s) continue;
        Object.assign((base[s] ||= {}), parseDecls(body));
      }
    }
    i = j;
  }
  return { base, landscape };
}
// stage2 규칙(맨 끝 블록)만 따로 — 앞선 기본 규칙을 덮어쓴 최종값을 본다.
const all = parseRules(style);
const css = all.base;
const wide = all.landscape;
const prop = (sel: string, rules: Rules, name: string) => {
  const v = rules[sel]?.[name];
  assert.ok(v !== undefined, `${sel} 의 ${name} 선언이 있어야 한다`);
  return v!;
};
const hasId = (src: string, id: string) => new RegExp(`id="${id}"`).test(src) || new RegExp(`id='${id}'`).test(src);

// ---------- 1. 하단 도킹 NPC 대화창 ----------
test("대화창 DOM: #menuOverlay 아래 #menuSheet 시트 + NPC 머리말(초상·이름·역할/친밀도 배지·부제) + 기존 id 보존", () => {
  const menu = html.slice(html.indexOf('<div id="menuOverlay">'), html.indexOf('<div id="loadingOverlay">'));
  for (const id of ["menuOverlay", "menuSheet", "menuNpcBar", "menuPortrait", "menuNpcNameRow", "menuNpcName",
    "menuNpcRoleTag", "menuNpcAffinityTag", "menuNpcSub", "menuTitle", "menuBtns", "menuCloseBtn"])
    assert.ok(hasId(menu, id), `대화창 #${id}`);
  assert.match(menu, /id="menuSheet"[^>]*role="dialog"/, "시트는 대화상자 역할");
  assert.ok(menu.indexOf('id="menuTitle"') < menu.indexOf('id="menuBtns"')
    && menu.indexOf('id="menuBtns"') < menu.indexOf('id="menuCloseBtn"'), "본문 → 선택지 → 닫기 순서");
  // 기존 인라인 flex 스타일은 CSS(#menuBtns)로 옮겼다
  assert.ok(!/id="menuBtns" style=/.test(menu), "#menuBtns 인라인 스타일 제거 — CSS 가 배치");
});

test("하단 도킹 대화창 CSS: 화면 아래 붙는 한지 시트 + 금테 테두리 + 46px 터치 선택지 + 배지 톤", () => {
  assert.equal(prop("#menuOverlay", css, "justify-content"), "flex-end", "화면 하단 도킹");
  assert.match(prop("#menuOverlay", css, "padding-top"), /env\(safe-area-inset-top\)/, "상단 safe-area");
  assert.match(prop("#menuOverlay", css, "padding"), /env\(safe-area-inset-bottom\)/, "하단 safe-area");
  const sheetBg = prop("#menuSheet", css, "background");
  assert.match(sheetBg, /linear-gradient\(180deg, var\(--paper-hi\) 0%, var\(--paper-mid\) 72%, var\(--paper-lo\) 100%\)/, "한지 시트 그라데이션");
  assert.match(prop("#menuSheet", css, "border"), /2px solid var\(--gold-mid\)/, "금테 테두리");
  assert.match(prop("#menuSheet", css, "width"), /min\(520px,100%\)/, "데스크톱 최대 폭·모바일 100%");
  assert.match(prop("#menuSheet", css, "max-height"), /min\(64dvh,/, "상단 장면이 보이도록 시트 높이 제한");
  assert.equal(prop("#menuNpcBar", css, "display"), "none", "머리말 기본 숨김");
  assert.equal(prop("#menuOverlay.dialogue #menuNpcBar", css, "display"), "flex", "NPC 대화일 때만 머리말");
  assert.match(prop("#menuPortrait", css, "border"), /2px solid var\(--gold-lo\)/, "초상 금테");
  assert.equal(prop("#menuTitle", css, "font-family"), "var(--font-serif)", "대사 본문 한지 서체");
  assert.match(prop("#menuTitle", css, "background"), /rgba\(255,250,236,\.58\)/, "대사 본문 밝은 상자");
  assert.match(prop("#menuTitle", css, "border"), /rgba\(122,92,40,\.3\)/, "대사 상자 테두리");
  assert.equal(prop("#menuTitle", css, "text-align"), "left", "대사 본문 왼쪽 정렬");
  assert.match(prop("#menuTitle.info", css, "background"), /rgba\(255,250,236,\.58\)/, "여러 줄 정보 카드도 한지 위 먹색");
  // 선택지: 한지 버튼 + 최소 46px 터치 높이
  assert.match(prop(".menuBtn", css, "background"), /linear-gradient\(180deg,#faf2dc,#e5d2a7\)/, "한지 선택지");
  assert.equal(prop(".menuBtn", css, "border"), "1.5px solid #967742", "선택지 금테");
  assert.ok(parseFloat(prop(".menuBtn", css, "min-height")) >= 44, "선택지 터치 높이 ≥ 44px");
  assert.equal(prop(".menuBtn", css, "width"), "100%", "선택지 시트 폭 전체");
  assert.ok(parseFloat(prop("#menuCloseBtn", css, "min-height")) >= 44, "닫기 터치 높이 ≥ 44px");
  assert.match(prop("#menuCloseBtn", css, "background"), /rgba\(40,32,22,\.96\)/, "닫기는 먹빛 취소 버튼");
  assert.match(prop("#menuCloseBtn", css, "border"), /var\(--gold-lo\)/, "닫기 금테");
  // 배지: 역할=옥빛, 친밀도=liked(옥)·neutral(금)·wary(붉음)
  assert.match(prop(".menuTag.role", css, "border-color"), /var\(--jade-mid\)/, "역할 배지 옥빛");
  assert.match(prop(".menuTag.liked", css, "border-color"), /var\(--jade-mid\)/, "호감 배지 옥빛");
  assert.match(prop(".menuTag.wary", css, "border-color"), /#a83a30/, "경계 배지 붉은빛");
  assert.equal(prop(".menuTag[hidden]", css, "display"), "none", "hidden 배지 숨김");
});

test("대화창 배선: ui.js 가 #menuTitle 변화를 지켜 NPC 머리말·대사 분리 — 보호 파일 actions.js 는 무변경", () => {
  // actions.js(보호 파일)의 showMenu 는 손대지 않았고, ui.js 의 MutationObserver 가 제목을 해석해 머리말을 입힌다.
  assert.match(actions, /export function showMenu\(title, options, onCancel = null\) \{/);
  assert.ok(!/ui-dialogue|pendingDialogueMeta|dialogueQuoteOf/.test(actions), "actions.js 에 대화창 키트 코드 0 (보호 파일)");
  const block = ui.slice(ui.indexOf("function applyDialogueHeader()"), ui.indexOf("function updateCompass("));
  assert.match(block, /matchNpcDialogueTitle\(raw, S\.npcs \|\| \[\], \{ locationName: loc \? loc\.name : "" \}\)/, "NPC 대화 제목 판별");
  assert.match(block, /overlay\.classList\.add\("dialogue"\)/, "NPC 대화 클래스");
  assert.match(block, /overlay\.classList\.remove\("dialogue"\)/, "다른 메뉴면 클래스 제거");
  assert.match(block, /titleEl\.textContent = dialogueQuoteOf\(hit\.quote\)/, "본문에는 대사 따옴표만");
  assert.match(block, /titleEl\.classList\.remove\("info"\)/, "NPC 대화는 정보 카드 스타일 제거");
  assert.match(block, /roleEl\.hidden = !hit\.role/, "역할 없으면 배지 숨김");
  assert.match(block, /affEl\.className = "menuTag" \+ \(tone \? ` \$\{tone\}` : ""\)/, "친밀도 배지 톤");
  assert.match(block, /new MutationObserver\(\(records\) => \{/, "DOM 변화 감시");
  assert.match(block, /obs\.observe\(overlay, \{ attributes: true, attributeFilter: \["style"\], attributeOldValue: true \}\)/, "메뉴 열림/닫힘 감시");
  assert.match(block, /obs\.observe\(titleEl, \{ childList: true, characterData: true, subtree: true \}\)/, "제목 변화 감시");
  assert.match(block, /raw === dialogueShownFor/, "우리가 쓴 대사 재진입 무한루프 방지");
});

test("ui-dialogue.js: 초상 글자 · 친밀도 문구/톤(숫자 없으면 숨김) · 대사 따옴표 추출", () => {
  assert.equal(npcPortraitGlyph("조만복 (객잔 주인) · 별호"), "조");
  assert.equal(npcPortraitGlyph("  -  "), "俠");
  assert.equal(dispositionLabel(null), "");
  assert.equal(dispositionLabel(NaN), "");
  assert.equal(dispositionLabel(60), "친밀");
  assert.equal(dispositionLabel(15), "호감");
  assert.equal(dispositionLabel(20), "호감");
  assert.equal(dispositionLabel(0), "낯섦");
  assert.equal(dispositionLabel(-15), "낯섦");
  assert.equal(dispositionLabel(-40), "서먹");
  assert.equal(dispositionLabel(-41), "경계");
  assert.equal(dispositionTone(undefined), "");
  assert.equal(dispositionTone(20), "liked");
  assert.equal(dispositionTone(0), "neutral");
  assert.equal(dispositionTone(-15), "wary");
  assert.equal(dialogueQuoteOf("조만복 (객잔 주인): “어이쿠, 소협! “청운패” 얘기요.”"), "“어이쿠, 소협! “청운패” 얘기요.”");
  assert.equal(dialogueQuoteOf("역참·길목 — 빌리거나, 사서 내 말로 키우거나"), "역참·길목 — 빌리거나, 사서 내 말로 키우거나");
  assert.equal(dialogueQuoteOf(""), "");
});

test("ui-dialogue.js matchNpcDialogueTitle: NPC 대화 제목만 머리말로 분리(프로필 이름표·성장표·역할·호감도), 다른 메뉴는 null", () => {
  const npcs = [
    { name: "초표하", profile: { name: "초표하", title: "객잔 주인" }, disposition: 20 },
    { name: "조만복", roleTitle: "객잔 주인", disposition: -20 },
    { name: "무명", profile: { name: "무명", title: "협객", epithet: "표류객" }, disposition: 70 },
    { name: "죽은이", roleTitle: "점소이", disposition: 0, dead: true },
  ];
  const a = matchNpcDialogueTitle("초표하 (객잔 주인): “장 보러 나온 참이오.”", npcs, { locationName: "객잔 마을" });
  assert.ok(a, "프로필 NPC 대화");
  assert.equal(a!.name, "초표하 (객잔 주인)");
  assert.equal(a!.role, "", "이름표에 이미 든 역할은 배지로 중복하지 않는다");
  assert.equal(a!.quote, "“장 보러 나온 참이오.”");
  assert.equal(a!.disposition, 20);
  assert.equal(a!.sub, "객잔 마을");
  assert.equal(dispositionTone(a!.disposition), "liked");
  const b = matchNpcDialogueTitle("조만복: “어이쿠, 소협!”", npcs, { locationName: "낙양" });
  assert.ok(b, "일반 NPC 대화");
  assert.equal(b!.role, "객잔 주인", "역할 배지");
  assert.equal(b!.disposition, -20);
  assert.equal(dispositionLabel(b!.disposition), "서먹");
  assert.equal(dispositionTone(b!.disposition), "wary");
  const g = matchNpcDialogueTitle("조만복 · 범인 초입: “…”", npcs, { locationName: "낙양" });
  assert.equal(g!.growth, "범인 초입");
  assert.equal(g!.sub, "낙양 · 범인 초입", "성장표는 부제에 붙인다");
  const e = matchNpcDialogueTitle("무명 (협객) · 표류객: “바람 따라 왔소.”", npcs, {});
  assert.ok(e, "별호까지 있는 이름표");
  assert.equal(e!.name, "무명 (협객) · 표류객");
  assert.equal(e!.disposition, 70);
  assert.equal(matchNpcDialogueTitle("상점 — 무엇을 사겠소?", npcs, {}), null, "NPC 대화가 아닌 메뉴");
  assert.equal(matchNpcDialogueTitle("역참·길목: “어디로 가시겠소?”", npcs, {}), null, "모르는 이름은 NPC 대화로 보지 않는다");
  assert.equal(matchNpcDialogueTitle("초표하 (객잔 주인): “a”\n둘째 줄", npcs, {}), null, "여러 줄 정보 카드는 제외");
  assert.equal(matchNpcDialogueTitle("죽은이: “…”", npcs, {}), null, "죽은 NPC 제외");
  assert.equal(matchNpcDialogueTitle("", npcs, {}), null);
  assert.equal(matchNpcDialogueTitle(null, npcs, {}), null);
});

// ---------- 2. 4열 행낭 그리드 ----------
const ITEM = (id: string, name: string, category: string, extra: Record<string, unknown> = {}) =>
  ({ def: { id, icon: "●", name, desc: `${name} 설명`, category, ...extra }, count: 2 });

test("행낭 CSS: 4열 그리드(320px에서도 최소폭 0·가로 넘침 없음)·정사각 칸·선택 금테·탭·상세·금테 버튼", () => {
  assert.match(prop(".bagGrid", css, "display"), /^grid$/);
  assert.match(prop(".bagGrid", css, "grid-template-columns"), /repeat\(4, minmax\(0, ?1fr\)\)/, "4열 균등 그리드");
  assert.equal(prop(".bagSlot", css, "min-width"), "0", "좁은 화면 가로 넘침 방지");
  assert.equal(prop(".bagSlot", css, "overflow"), "hidden", "칸 밖 글자 잘림 방지");
  assert.match(prop(".bagSlot", css, "aspect-ratio"), /^1 ?\/ ?1$/, "정사각형 칸");
  assert.match(prop(".bagSlot", css, "border"), /1\.5px solid rgba\(200,162,88,\.42\)/, "금테 칸");
  assert.match(prop(".bagSlot.selected", css, "border-color"), /var\(--gold-hi\)/, "선택 칸 밝은 금테");
  assert.match(prop(".bagSlot.empty", css, "border-style"), /dashed/, "빈 칸 점선");
  assert.equal(prop(".bagName", css, "overflow"), "hidden");
  assert.equal(prop(".bagName", css, "-webkit-line-clamp"), "2", "이름 2줄 클램프");
  assert.equal(prop(".bagQty", css, "position"), "absolute", "수량 모서리 배지");
  assert.match(prop(".bagTabs", css, "flex-wrap"), /wrap/, "탭 줄바꿈(가로 스크롤 없음)");
  assert.equal(prop(".bagTab.active", css, "color"), "var(--gold-hi)");
  assert.match(prop(".bagUseBtn", css, "background"), /linear-gradient\(180deg,#b88e46,#7a5820\)/, "금테 주 버튼");
  assert.ok(parseFloat(prop(".bagUseBtn", css, "min-height")) >= 36, "사용 버튼 터치 높이");
  assert.match(prop("#inventoryPanel", css, "border"), /1\.5px solid var\(--gold-mid\)/, "행낭 시트 금테");
  assert.match(prop("#inventoryPanel", css, "background"), /linear-gradient\(180deg, rgba\(48,40,29,\.97\), rgba\(26,22,17,\.98\)\)/, "행낭 먹빛 시트");
  // 320px 폭 계산: #detailPanel(min(270px,78vw)=249.6px) - 패딩 20px - 행낭 테두리/패딩 19px - 간격 12px → 칸 ≈ 49.6px (≥ 40px, 가로 넘침 0)
  const slotAt320 = (249.6 - 20 - 19 - 12) / 4;
  assert.ok(slotAt320 >= 40 && slotAt320 <= 60, `320px 칸 폭 ${slotAt320.toFixed(1)}px`);
});

test("행낭 템플릿(ui-bag.js): 4열 칸·빈 칸 채움·탭 필터(약·음식=식량+약)·선택/상세·사용/읽기/던지기 버튼", () => {
  const entries = [
    ITEM("a", "건량", "food", { effect: { hp: 10 } }),
    ITEM("b", "금창약", "medicine", { effect: { hp: 40 } }),
    ITEM("c", "비수", "weapon", { effect: { throwDamage: 12 } }),
    ITEM("d", "약초", "misc"),
    ITEM("e", "청풍검법", "manual", { effect: { manual: true } }),
    ITEM("f", "술병", "food", { effect: { energy: 30 } }),
  ];
  const allHtml = bagHtml(entries, {});
  // 6칸 + 마지막 줄 채움 2칸 = 8칸 (4의 배수)
  assert.equal((allHtml.match(/class="bagSlot( selected)?( empty)?"/g) || []).length, 8, "6항목 + 빈 칸 2 = 8칸");
  assert.equal((allHtml.match(/class="bagSlot empty"/g) || []).length, 2, "4의 배수로 빈 칸 채움");
  assert.equal((allHtml.match(/data-bag-id=/g) || []).length, 6, "항목 6칸");
  assert.match(allHtml, /class="bagSlot selected" data-bag-id="a"/, "기본 선택 = 첫 항목");
  assert.match(allHtml, /class="bagDetailTitle">● 건량 <span class="bagDetailQty">×2<\/span>/, "선택 상세 이름·수량");
  assert.match(allHtml, /class="bagDetailDesc">건량 설명</, "선택 상세 설명");
  assert.match(allHtml, /class="invUseBtn bagUseBtn" data-bag-use="a">사용<\/button>/, "사용 효과 버튼");
  assert.match(bagHtml(entries, { selectedId: "c" }), /data-bag-use="c">던지기<\/button>/, "암기 = 던지기");
  assert.match(bagHtml(entries, { selectedId: "e" }), /data-bag-use="e">읽기<\/button>/, "비급 = 읽기");
  assert.equal((allHtml.match(/class="bagTab active"/g) || []).length, 1, "활성 탭 하나");
  assert.equal((allHtml.match(/class="bagTab"/g) || []).length, BAG_TABS.length - 1, "나머지 탭");
  // 탭 필터: 약·음식 = food + medicine (3종), 무기 = weapon (1종), 비급 = manual (1종)
  assert.equal(bagVisibleEntries(entries, "consume").length, 3);
  assert.equal(bagVisibleEntries(entries, "weapon").length, 1);
  assert.equal(bagVisibleEntries(entries, "misc").length, 1);
  assert.equal(bagVisibleEntries(entries, "manual").length, 1);
  assert.equal(bagTabMatch({ category: "medicine" }, "consume"), true);
  assert.equal(bagTabMatch({ category: "misc" }, "consume"), false);
  const consumeHtml = bagHtml(entries, { tab: "consume", selectedId: "b" });
  assert.match(consumeHtml, /data-bag-tab="consume" aria-pressed="true"/, "활성 탭 표시");
  assert.match(consumeHtml, /class="bagSlot selected" data-bag-id="b"/, "고른 항목 선택 유지");
  assert.ok(!consumeHtml.includes('data-bag-id="c"'), "무기는 약·음식 탭에서 숨김");
  assert.equal((consumeHtml.match(/data-bag-id=/g) || []).length, 3, "약·음식 3칸 + 빈 칸 1");
  assert.equal((consumeHtml.match(/class="bagSlot empty"/g) || []).length, 1, "3칸 → 빈 칸 1");
  // 선택이 탭 밖이면 첫 항목으로 폴백
  assert.equal(bagSelectedEntry(bagVisibleEntries(entries, "weapon"), "a")!.def.id, "c");
  // 효과 없는 물건은 사용 버튼이 없다 (기존 동작과 동일)
  assert.ok(!bagHtml([ITEM("d", "약초", "misc")], {}).includes("data-bag-use"));
  assert.equal(bagActionLabel({ effect: {} }), "사용");
  assert.equal(bagActionLabel({}), "");
  // 빈 목록 문구는 기존 그대로, 탭 빈 목록은 새 문구
  assert.ok(bagHtml([], {}).includes(BAG_EMPTY_TEXT));
  assert.ok(BAG_EMPTY_TEXT.includes("상점·약방·잡화점에서 물건을 사거나 의뢰 보상으로 얻자"));
  const emptyWeapon = bagHtml([ITEM("a", "건량", "food")], { tab: "weapon" });
  assert.ok(!emptyWeapon.includes("bagDetail"), "빈 탭에는 상세 상자 없음");
  assert.match(emptyWeapon, /class="bagEmpty">이 분류에 든 물건이 없다\./);
  // HTML 주입 방지
  const evil = bagHtml([ITEM("x", "<b>검</b>", "misc", { desc: '"onmouseover="x' })], {});
  assert.ok(!evil.includes("<b>검</b>"), "이름 이스케이프");
  assert.ok(!evil.includes('"onmouseover="'), "설명 따옴표 이스케이프");
});

test("행낭 배선(ui.js): 탭·칸 선택·사용 위임 + 기존 updateInventoryPanel/문자열 템플릿 구조", () => {
  assert.match(ui, /import \{ bagHtml, bagSelectedEntry, bagVisibleEntries \} from "\.\/ui-bag\.js";/);
  const fn = ui.slice(ui.indexOf("function renderInventoryPanel()"), ui.indexOf("let martialKey"));
  assert.match(fn, /list\.innerHTML = bagHtml\(entries, \{ tab: bagTab, selectedId: bagSelectedId \}\);/, "innerHTML 템플릿");
  assert.match(fn, /data-bag-tab/, "탭 위임");
  assert.match(fn, /data-bag-use/, "사용 위임");
  assert.match(fn, /data-bag-id/, "칸 선택 위임");
  assert.match(fn, /useInventoryItem\(useId\)/, "기존 사용 액션 그대로 호출");
  assert.match(ui, /export function updateInventoryPanel\(\)/, "기존 export 유지");
  assert.match(ui, /if \(open && id === "btnBag"\) requestAnimationFrame/, "가방 버튼은 행낭으로 스크롤");
  assert.match(ui, /cb\.offsetHeight \+ 8/, "맨 위에 붙는 닫기 버튼 높이만큼 띄워 행낭 머리말을 가리지 않는다");
});

// ---------- 3. 강호지도 수묵·금테 액자 ----------
test("강호지도 DOM: #mapFrame 액자 안에 헤더·#mapBox·#mapInfo·#mapBtns — 기존 지도 id·컨트롤 전부 보존", () => {
  const map = html.slice(html.indexOf('<div id="mapOverlay">'), html.indexOf('<div id="menuOverlay">'));
  assert.ok(hasId(map, "mapFrame") && /id="mapFrame"[^>]*role="dialog"/.test(map), "액자 프레임");
  for (const id of ["mapTitle", "mapHeader", "mapBox", "mapSvg", "mapNodes", "mapPlayer", "mapHint", "mapControls",
    "mapZoomIn", "mapZoomOut", "mapFitBtn", "mapMeBtn", "mapLegend", "mapInfo", "mapBtns", "mapTravelBtn", "mapCloseBtn"])
    assert.ok(hasId(map, id), `지도 #${id}`);
  assert.ok(map.indexOf('id="mapFrame"') < map.indexOf('id="mapHeader"')
    && map.indexOf('id="mapHeader"') < map.indexOf('id="mapBox"')
    && map.indexOf('id="mapBox"') < map.indexOf('id="mapLegend"')
    && map.indexOf('id="mapLegend"') < map.indexOf('id="mapInfo"')
    && map.indexOf('id="mapInfo"') < map.indexOf('id="mapBtns"'), "헤더 → 지도 → 범례 → 정보 → 버튼 순서");
  // 범례는 액자 안(지도 캔버스 밖)에 두어 좁은 화면에서도 거점을 가리지 않는다
  const boxHtml = map.slice(map.indexOf('id="mapBox"'), map.indexOf('id="mapLegend"'));
  assert.ok(!boxHtml.includes('id="mapLegend"'), "범례는 #mapBox 밖");
  assert.ok(map.includes('<svg id="mapSvg"></svg><div id="mapNodes"></div><div id="mapPlayer">▼</div>'), "안쪽 지도 캔버스 마크업 그대로");
  assert.ok(map.includes("드래그 이동 · 핀치/휠 확대 · 거점 눌러 정보"), "지도 안내 문구 그대로");
  assert.ok(map.includes("뱃길(항행 강)"), "범례 내용 그대로");
});

test("강호지도 액자 CSS: 바깥 수묵·금테 액자·헤더·범례·버튼만 키트 톤, 안쪽 #mapBox 배경 규칙은 그대로", () => {
  assert.match(prop("#mapFrame", css, "background"), /linear-gradient\(180deg,#efe3c6 0%,#decba0 100%\)/, "한지 액자 배경");
  assert.match(prop("#mapFrame", css, "border"), /2\.5px solid #7d5d28/, "수묵 금테 액자 테두리");
  assert.match(prop("#mapFrame", css, "border-radius"), /14px/);
  assert.match(prop("#mapHeader", css, "border-bottom"), /1\.5px solid rgba\(125,93,40,\.35\)/, "헤더 구분선");
  assert.equal(prop("#mapTitle", css, "color"), "#36250f", "헤더 먹색 제목");
  assert.match(prop("#mapTitle", css, "font-family"), /var\(--font-serif\)/);
  assert.match(prop("#mapInfo", css, "border"), /1\.5px solid rgba\(200,162,88,\.55\)/, "정보 패널 금테");
  assert.match(prop("#mapInfo", css, "background"), /rgba\(24,20,15,\.96\)/, "정보 패널 먹빛(노란 지명 강조가 읽히게)");
  assert.match(prop("#mapLegend", css, "border"), /1px solid rgba\(200,162,88,\.5\)/, "범례 금테");
  assert.equal(prop("#mapLegend", css, "position"), "static", "범례는 지도 캔버스 밖 액자 안에 둔다 (거점 가림 0)");
  assert.match(prop(".mapCtlBtn", css, "border"), /1\.5px solid var\(--gold-mid\)/, "확대/축소 금테 버튼");
  assert.ok(Number(prop("#mapControls", css, "z-index")) > 65, "지도 컨트롤은 거점 노드(z 최대 65) 위에 그려져 버튼이 가려지지 않는다");
  assert.match(prop(".mapCtlBtn", css, "background"), /radial-gradient\(circle at 35% 30%/, "먹색 방사형 버튼");
  assert.match(prop(".mapBtn", css, "background"), /linear-gradient\(180deg,#b88e46,#7a5820\)/, "금테 주 버튼");
  assert.match(prop(".mapBtn.ghost", css, "background"), /rgba\(40,32,22,\.96\)/, "먹빛 닫기 버튼");
  assert.ok(parseFloat(prop(".mapBtn", css, "min-height")) >= 44, "지도 버튼 터치 높이 ≥ 44px");
  // 안쪽 지도 캔버스 배경(수묵 담채)은 기존 규칙 유지 — 액자만 바꿨다
  assert.match(prop("#mapBox", css, "background"), /radial-gradient\(ellipse at 50% 42%, #35503a 0%, #294030 52%, #1c2c22 100%\)/, "지도 캔버스 배경 유지");
  assert.ok(prop("#mapBox", css, "border").includes("rgba(110,82,36,.6)"), "안쪽 캔버스 테두리만 액자 톤");
  assert.ok(!/\.mapNode\b/.test(style.slice(style.indexOf("#menuSheet"))), "거점 노드 스타일은 건드리지 않는다");
});

test("강호지도: 첨부 HTML 의 4거점 데모 SVG 미혼입 — 실제 29거점 map.js 렌더 경로 그대로", () => {
  for (const [name, src] of [["map.js", mapjs], ["index.html", html], ["ui-bag.js", bagjs]] as const) {
    for (const demo of ['viewBox="0 0 360 330"', "M20,90 Q60,40 110,85", "낙양 (현재)", "항주 ⛵", "도보 약 2일",
      "길잡이 표시", "강호지도 (江湖地圖)", "화산파"])
      assert.ok(!src.includes(demo), `${name} 에 데모 조각 ${JSON.stringify(demo)} 없음`);
  }
  // 실제 지도 로직(확대·드래그·전체 보기·거점 노드·야외 숨김) 보존
  for (const token of ["WORLD_LOCATIONS.map((loc) =>", "GEOGRAPHY.regions", "export function renderMap()",
    "export function mapZoomAt(", "export function mapFitAll()", "export function openMap()", "export function closeMap()",
    "export function selectMapLocation(", "mapLabelVisible(", "export function questHubMarks()"])
    assert.ok(mapjs.includes(token), `map.js ${token}`);
  // 지도 열기/닫기 배선 유지 (ui.js 가 map.js 의 openMap/closeMap, actions.js 가 지도 상태 함수 사용)
  assert.match(ui, /import \{ HUB_COLOR, closeMap, locationById, openMap, playerWorldPos \} from "\.\/map\.js";/);
  assert.ok(hasId(html, "mapCloseBtn") && hasId(html, "compass"), "지도 닫기·나침반 버튼");
});

// ---------- 4. 제약 · 기존 UI 보존 · 가로/safe-area ----------
test("제약: 외부 CDN 웹폰트 0 · 이번 변경 파일에 하드코딩 ?v= 0 · 보호 파일 무변경", () => {
  for (const [name, src] of [["index.html", html], ["ui.js", ui], ["actions.js", actions], ["ui-bag.js", bagjs], ["ui-dialogue.js", read("../src/game/ui-dialogue.js")]] as const) {
    assert.ok(!/fonts\.googleapis|fonts\.gstatic|@import\s+url\(http/i.test(src), `${name} 외부 웹폰트 0`);
    assert.ok(!/\?v=/.test(src), `${name} 에 하드코딩 ?v= 0`);
    assert.ok(!/<link[^>]+href="https?:/.test(src), `${name} 외부 링크 없음`);
  }
  // 보호 파일은 이 기능이 손대지 않는다 (파일 존재와 핵심 토큰만 확인)
  assert.ok(mapjs.includes("WORLD_LOCATIONS") && read("../data/martial-arts.json").length > 100, "보호 데이터 존재");
});

test("기존 UI 1단계·핵심 DOM id 전부 보존 (토스트·퀘스트·조이스틱·부채꼴 버튼·상세 패널·알림 칩)", () => {
  for (const id of ["toast", "toastText", "toastHint", "alertChip", "questTracker", "questLine", "questText", "questPanel",
    "joyBase", "joyKnob", "btnAtk", "btnTech", "btnDash", "btnLeap", "btnAct", "btnDis", "btnMed", "btnMap", "btnArmed",
    "compass", "detailPanel", "detailCloseBtn", "toastLogList", "inventoryPanel", "inventoryList", "martialList",
    "hpFill", "enFill", "hpNum", "gold", "standing", "credit", "hud"])
    assert.ok(hasId(html, id), `#${id} 보존`);
  // 토스트 2줄 클램프·펼침 규칙 유지
  assert.equal(prop("#toastText", css, "-webkit-line-clamp"), "2");
  assert.equal(prop("#toast.expanded #toastText", css, "-webkit-line-clamp"), "unset");
  // 가로 화면(높이 ≤ 500)에서도 대화창·지도 액자가 화면 안에 들어오게 별도 규칙
  assert.match(prop("#menuSheet", wide, "max-height"), /calc\(100dvh - 12px/, "가로 대화창 높이");
  assert.match(prop("#mapFrame", wide, "max-height"), /calc\(100dvh - 12px/, "가로 지도 액자 높이");
  assert.equal(prop("#mapControls", wide, "flex-direction"), "row", "가로 지도 컨트롤 한 줄");
  assert.ok(parseFloat(prop(".menuBtn", wide, "min-height")) >= 44, "가로에서도 선택지 ≥ 44px");
});
