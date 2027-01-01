// ui-bag.js — UI 키트 2단계 행낭(소지품) 4열 그리드 · 분류 탭 · 선택 상세 템플릿
// DOM 에 의존하지 않는 순수 문자열 템플릿이라 노드 테스트(tests/ui-kit-stage2.test.ts)에서
// 그대로 그려진 HTML 을 검증한다. 게임 상태·경제 규칙은 바꾸지 않고 목록 표시만 맡는다.
export const BAG_TABS = [
  { id: "all", label: "전체" },
  { id: "consume", label: "약·음식" },
  { id: "weapon", label: "무기" },
  { id: "misc", label: "잡화" },
  { id: "manual", label: "비급" },
];
export const BAG_EMPTY_TEXT = "비어 있다. 상점·약방·잡화점에서 물건을 사거나 의뢰 보상으로 얻자.";
export const BAG_TAB_EMPTY_TEXT = "이 분류에 든 물건이 없다.";
/** 탭 → 아이템 분류 매칭. consume = food + medicine. */
export function bagTabMatch(def, tab) {
  if (!def) return false;
  if (!tab || tab === "all") return true;
  if (tab === "consume") return def.category === "food" || def.category === "medicine";
  return def.category === tab;
}
/** 지금 탭에서 보이는 항목만. */
export function bagVisibleEntries(entries, tab = "all") {
  return (entries || []).filter((e) => bagTabMatch(e.def, tab));
}
/** 선택 항목: 고른 id 가 지금 탭에 있으면 그것, 없으면 첫 항목. 비면 null. */
export function bagSelectedEntry(visible, selectedId) {
  const list = visible || [];
  if (!list.length) return null;
  return list.find((e) => e.def && e.def.id === selectedId) || list[0];
}
/** 기존 소지품 버튼과 같은 동작 이름(사용/읽기/던지기). 효과가 없으면 빈 문자열. */
export function bagActionLabel(def) {
  if (!def || !def.effect) return "";
  return def.effect.throwDamage ? "던지기" : def.effect.manual ? "읽기" : "사용";
}
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function bagEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
}
/**
 * 행낭 본문 HTML: 분류 탭 + 4열 그리드(마지막 줄은 빈 칸으로 채워 격자 유지) + 선택 상세.
 * entries: inventoryEntries() 결과 [{ def:{id,icon,name,desc,category,effect}, count }]
 */
export function bagHtml(entries, { tab = "all", selectedId = null } = {}) {
  const all = entries || [];
  const visible = bagVisibleEntries(all, tab);
  const selected = bagSelectedEntry(visible, selectedId);
  const tabs = BAG_TABS.map((t) =>
    `<button type="button" class="bagTab${t.id === tab ? " active" : ""}" data-bag-tab="${t.id}" aria-pressed="${t.id === tab ? "true" : "false"}">${t.label}</button>`
  ).join("");
  let grid = "";
  if (!all.length) {
    grid = `<div class="bagEmpty">${BAG_EMPTY_TEXT}</div>`;
  } else if (!visible.length) {
    grid = `<div class="bagEmpty">${BAG_TAB_EMPTY_TEXT}</div>`;
  } else {
    const slots = visible.map(({ def, count }) => {
      const sel = !!selected && selected.def.id === def.id;
      const tip = `${def.name}${def.desc ? ` — ${def.desc}` : ""}`;
      return `<button type="button" class="bagSlot${sel ? " selected" : ""}" data-bag-id="${bagEsc(def.id)}"` +
        ` aria-pressed="${sel ? "true" : "false"}" title="${bagEsc(tip)}">` +
        `<span class="bagIcon" aria-hidden="true">${bagEsc(def.icon || "●")}</span>` +
        `<span class="bagName">${bagEsc(def.name)}</span>` +
        `<span class="bagQty">${Number(count) || 0}</span></button>`;
    }).join("");
    // 4열 격자의 마지막 줄을 빈 칸으로 채워 리듬을 맞춘다 (최대 3칸).
    const pad = (4 - (visible.length % 4)) % 4;
    const empties = Array.from({ length: pad }, () => `<span class="bagSlot empty" aria-hidden="true"></span>`).join("");
    grid = slots + empties;
  }
  let detail = "";
  if (selected) {
    const def = selected.def;
    const label = bagActionLabel(def);
    detail = `<div class="bagDetail">` +
      `<div class="bagDetailInfo">` +
      `<div class="bagDetailTitle">${bagEsc(def.icon)} ${bagEsc(def.name)} <span class="bagDetailQty">×${Number(selected.count) || 0}</span></div>` +
      `<div class="bagDetailDesc">${bagEsc(def.desc || "")}</div>` +
      `</div>` +
      (label ? `<button type="button" class="invUseBtn bagUseBtn" data-bag-use="${bagEsc(def.id)}">${label}</button>` : "") +
      `</div>`;
  }
  return `<div class="bagTabs" role="tablist" aria-label="행낭 분류">${tabs}</div>` +
    `<div class="bagGrid" role="list">${grid}</div>` + detail;
}
