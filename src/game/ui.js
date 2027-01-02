// ui.js — 토스트/HUD/나침반
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { FACTION_START, fmtClock, inAlley, titleFor } from "./rules.js";
import { $ } from "./dom.js";
import { GEOGRAPHY, hubGeo, hubLayoutOf, hubWorldPos, lonLatFromWorld, nearestHubs, terrainAtWorld } from "./data.js";
import { M, S, effMaxHp, effMaxQi, fatigueCapPct, fatigueLockFraction, isDrunk, isPlayerFatigued, isRestBuffed, isSatiated } from "./state.js";
import { FATIGUE, SLEEP_BUFF } from "./vitality-rules.js";
import { HUB_COLOR, closeMap, locationById, openMap, playerWorldPos } from "./map.js";
import { camYaw } from "./input.js";
import { toggleQuestPanel, updateQuestPanel, useInventoryItem } from "./actions.js";
import { inventoryEntries } from "./economy.js";
import { DIRECTION_EFFECT_TEXT, DIRECTION_NAMES, MAX_ACTIVE_ARTS, SECT_STAGE_NAMES, TABOO_NAMES, activeArtIds, bonusText, currentBonuses, currentTechniquePlan, isActiveArt, martialArtDefs, martialState, replaceActive, setFocus, stageName, stageOf, tabooTraceStage, toggleActive, xpToNextStage } from "./martial.js";
import { TERRAIN_NAME } from "./wilderness.js";
import { cityQuestHudLine } from "./quests.js";
import { affiliationLine, currentSect, rankName } from "./sects.js";
import { getAudioSettings, setVolume, toggleMute, unlockAudio } from "./audio.js";
import { weatherHudLine } from "./weather.js";
import { magyoLine } from "./magyo.js";
import { bountyPosterLine, bountyState, bountyTier } from "./crime.js";
import { horseHudLine } from "./horse.js";
import { storyHudLine, storyObjectiveHubId } from "./story.js";
import { toggleArmed } from "./armed.js";
import { getDisplaySettings, nearbyHubGuideVisible, toggleNearbyHubGuide } from "./display.js";
import { LOCATION_OVERLAY_KEY, describeBlocker, formatLocationOverlayLines, formatLocationReport, headingOf, locationOverlayStoredOn, nearestHubAt } from "./location-report.js";
import { colliders, terrainAt as physicsTerrainAt } from "./physics.js";
import { elevationText, formatLi, heightText, kmToLi, shortDistanceText, travelTimePhrase, worldHubKm } from "./distance.js";
import { activeBlessing } from "./courtyard-rules.js";
import { AXIS_KEYS, AXIS_LABELS, computePlayerFiveAxes, lightnessJumpProfile, overallScoreFromAxes, realmFromScore } from "./realm.js";
import { COMPASS_HALF_FOV, COMPASS_TICKS, compassBarRatio, compassDialRotationDeg, compassHeading, compassObjectiveMarker, compassPointName, compassRelativeAngle, compactTechniqueLabel, edgeMarkerRatio, normalizeAngle, shortArtName } from "./ui-compass.js";
import { createToastLog, isToastTruncated, pushToastLog, toastClockLabel, toastLogNewestFirst, toastLogSummary } from "./toast-log.js";
import { bagHtml, bagSelectedEntry, bagVisibleEntries } from "./ui-bag.js";
import { dialogueQuoteOf, dispositionLabel, dispositionTone, matchNpcDialogueTitle, npcPortraitGlyph } from "./ui-dialogue.js";
// 원형 나침반·버튼 라벨 순수 헬퍼는 ui-compass.js (노드 테스트 대상)에 두고 여기서 재수출한다.
export { COMPASS_HALF_FOV, COMPASS_TICKS, compassBarRatio, compassDialRotationDeg, compassHeading, compassObjectiveMarker, compassPointName, compassRelativeAngle, compactTechniqueLabel, edgeMarkerRatio, normalizeAngle, shortArtName };

// ---------- 토스트/HUD ----------
// 2026-12-31 2차 개편: #toast 는 패딩·배경 컨테이너, 2줄 클램프는 안쪽 #toastText 가 맡는다.
// 잘린 토스트(.trunc)만 탭 가능 — 탭하면 .expanded 로 전체 문장을 펼치고 자동 닫힘을 멈춘다.
// 지나간 토스트는 최근 25건 링버퍼(toast-log.js)에 남겨 ☰ 드로어 '최근 소문·알림' 에서 다시 읽는다.
export let toastTimer = 0;
export const toastLog = createToastLog();
let toastHideAt = 0;        // 자동 닫힘 예정 시각(performance.now 기준)
let toastPausedLeft = 0;    // 펼침 중 멈춰 둔 남은 표시 시간(ms)
let toastExpanded = false;
let toastLogKey = "";
// 퀘스트 칩을 누르면 전체 문구가 펼쳐지고(2026-12-31) 포기/보따리 버튼 열도 함께 토글된다.
$("questLine").addEventListener("click", () => {
  toggleQuestPanel();
  const tr = $("questTracker");
  if (tr) tr.classList.toggle("expanded");
});
/** 토스트 자동 닫힘 예약(ms 뒤 opacity 0). 펼침 중이면 부르지 않는다. */
function scheduleToastHide(ms) {
  clearTimeout(toastTimer);
  toastHideAt = performance.now() + ms;
  toastTimer = setTimeout(hideToast, ms);
}
/** 토스트를 접고 숨긴다. 숨길 때 trunc 를 빼서 투명한 토스트가 터치를 가로채지 않게 한다. */
export function hideToast() {
  const el = $("toast");
  clearTimeout(toastTimer); toastTimer = 0;
  toastExpanded = false; toastPausedLeft = 0; toastHideAt = 0;
  if (!el) return;
  el.classList.remove("expanded", "trunc");
  el.classList.remove("on"); // .on 이 없으면 visibility:hidden — 빈 알약이 그려지지 않는다
  el.style.opacity = 0;
  const hint = $("toastHint"); if (hint) hint.textContent = "▾";
}
/** 현재 토스트의 실제 잘림 판정: 2줄 클램프 상자(#toastText) 내용 높이 > 보이는 높이 + 2px. */
export function toastIsTruncated(textEl) {
  return isToastTruncated(textEl);
}
export function toast(msg, ms = 2600) {
  const el = $("toast"), textEl = $("toastText"), hint = $("toastHint");
  if (!el || !textEl) return;
  const text = String(msg ?? "").trim();
  // 2027-01-01: 빈 문구(공백만)·undefined 는 토스트를 띄우지 않고 지운다.
  // 예전에는 " " 같은 공백 토스트가 22×10px 빈 어두운 알약으로 남았다 (검수 스크린샷에서 발견).
  if (!text) { hideToast(); textEl.textContent = ""; return; }
  // 지나간 소문·알림 기록 (직전 연속 중복은 1건으로 병합)
  pushToastLog(toastLog, text, toastClockLabel(S.gameMin));
  renderToastLog();
  clearTimeout(toastTimer); toastTimer = 0;
  toastExpanded = false; toastPausedLeft = 0;
  el.classList.remove("expanded");
  if (hint) hint.textContent = "▾";
  textEl.textContent = text;
  el.classList.add("on");
  el.style.opacity = 1;
  // 실제 잘림 여부를 측정해 잘린 경우만 탭 가능(.trunc + ▾ 힌트), 짧으면 pointer-events:none 유지
  el.classList.toggle("trunc", toastIsTruncated(textEl));
  scheduleToastHide(ms);
}
/** ☰ 드로어 '최근 소문·알림' 목록을 다시 그린다 (바뀐 게 없으면 건너뜀). */
export function renderToastLog(force = false) {
  const list = $("toastLogList");
  if (!list) return;
  const rows = toastLogNewestFirst(toastLog);
  const key = rows.map((r) => `${r.time}|${r.count}|${r.text}`).join("\n");
  if (!force && key === toastLogKey) return;
  toastLogKey = key;
  const sum = $("toastLogSummary");
  if (sum) { const s = toastLogSummary(toastLog); sum.textContent = s.total ? `(${s.shown}건${s.total > s.shown ? ` · 총 ${s.total}회` : ""})` : ""; }
  list.innerHTML = "";
  if (!rows.length) {
    const empty = document.createElement("div");
    empty.className = "toastLogEmpty";
    empty.textContent = "아직 지나간 소문·알림이 없다. 길 소문·사건·월척 소식이 여기에 남는다.";
    list.appendChild(empty);
    return;
  }
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "toastLogRow";
    const t = document.createElement("span"); t.className = "toastLogTime"; t.textContent = r.time;
    const m = document.createElement("span"); m.className = "toastLogMsg"; m.textContent = r.text;
    row.append(t, m);
    if (r.count > 1) {
      const c = document.createElement("span"); c.className = "toastLogTimes"; c.textContent = `×${r.count}`;
      row.appendChild(c);
    }
    list.appendChild(row);
  }
}
// 잘린 토스트 탭 → 펼침/닫기. 다른 화면 터치 → 펼친 토스트 닫기.
(function bindToastTap() {
  const el = typeof document !== "undefined" && document.getElementById ? $("toast") : null;
  if (!el || !el.addEventListener) return;
  el.addEventListener("click", (e) => {
    if (!el.classList.contains("trunc")) return; // 짧은 토스트는 터치를 받지 않는다
    if (e && e.preventDefault) e.preventDefault();
    if (toastExpanded) { hideToast(); return; }
    toastExpanded = true;
    el.classList.add("expanded");
    const hint = $("toastHint"); if (hint) hint.textContent = "▴";
    // 자동 닫힘 타이머 일시정지(남은 시간 기록)
    if (toastTimer) {
      clearTimeout(toastTimer); toastTimer = 0;
      toastPausedLeft = Math.max(0, toastHideAt - performance.now());
    }
  });
  if (document.addEventListener)
    document.addEventListener("pointerdown", (e) => {
      if (!toastExpanded) return;
      if (e && e.target && el.contains && el.contains(e.target)) return;
      hideToast();
    }, true);
})();
/**
 * 메뉴 안 정보 카드 (2026-12-31 UI 개편): 토스트 대신 메뉴 오버레이(#menuTitle.info)에
 * 대화·설명 문구를 보여 준다. 상호작용 메뉴를 고른 뒤 같은 내용이 메인 UI 토스트로
 * 중복 노출되던 경로를 없애기 위한 공용 헬퍼.
 */
export function showInfoCard(showMenu, title, text) {
  showMenu(`${title}\n${text}`, [{ label: "✓ 확인", fn: () => {} }]);
}

// ---------- UI 키트 2단계: NPC 대화창 머리말 (보호 파일 actions.js 무변경) ----------
// showMenu() 는 actions.js 에 있고 제목 문자열만 바꿔 넣는다. ui.js 는 #menuTitle 변화를 지켜
// `이름: “대사”` 꼴의 NPC 대화를 찾아 머리말(초상·이름·역할·친밀도 배지)과 대사 상자로 나눠 그린다.
// 다른 메뉴(상점·설명·정보 카드)는 예전처럼 제목을 그대로 쓴다.
let dialogueShownFor = null; // 우리가 #menuTitle 에 써 넣은 대사(재진입 무한루프 방지)
function applyDialogueHeader() {
  const overlay = $("menuOverlay"), titleEl = $("menuTitle");
  if (!overlay || !titleEl) return;
  const raw = titleEl.textContent || "";
  if (overlay.classList.contains("dialogue") && raw === dialogueShownFor) return; // 이미 머리말로 나눈 대사
  const loc = locationById(S.locationId);
  const hit = matchNpcDialogueTitle(raw, S.npcs || [], { locationName: loc ? loc.name : "" });
  const roleEl = $("menuNpcRoleTag"), affEl = $("menuNpcAffinityTag");
  if (!hit) {
    dialogueShownFor = null;
    if (overlay.classList.contains("dialogue")) {
      overlay.classList.remove("dialogue");
      if (roleEl) roleEl.hidden = true;
      if (affEl) affEl.hidden = true;
    }
    return;
  }
  overlay.classList.add("dialogue");
  titleEl.classList.remove("info");
  dialogueShownFor = hit.quote;
  titleEl.textContent = dialogueQuoteOf(hit.quote); // “대사” 그대로
  const portrait = $("menuPortrait"), nameEl = $("menuNpcName"), subEl = $("menuNpcSub");
  if (portrait) portrait.textContent = npcPortraitGlyph(hit.name);
  if (nameEl) nameEl.textContent = hit.name || "";
  if (roleEl) { roleEl.textContent = hit.role || ""; roleEl.hidden = !hit.role; }
  if (affEl) {
    const label = dispositionLabel(hit.disposition), tone = dispositionTone(hit.disposition);
    affEl.textContent = label;
    affEl.hidden = !label;
    affEl.className = "menuTag" + (tone ? ` ${tone}` : "");
  }
  if (subEl) subEl.textContent = hit.sub || "";
}
(function bindDialogueHeader() {
  if (typeof document === "undefined" || !document.getElementById || typeof MutationObserver === "undefined") return;
  const overlay = document.getElementById("menuOverlay"), titleEl = document.getElementById("menuTitle");
  if (!overlay || !titleEl) return;
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type !== "attributes") continue;
      if (overlay.style.display === "none") return; // hideMenu — 그대로 둔다
      if (r.oldValue !== overlay.style.display) dialogueShownFor = null; // 새 메뉴가 열렸다
    }
    applyDialogueHeader();
  });
  obs.observe(overlay, { attributes: true, attributeFilter: ["style"], attributeOldValue: true });
  obs.observe(titleEl, { childList: true, characterData: true, subtree: true });
})();
// 도약 버튼 원형 차지 게이지 (#5068): 누르는 동안 테두리가 0→100% 차오르고 만충이면 금빛으로 반짝인다.
let leapChargeBtnEl = null;
export function updateJumpChargeHud(progress) {
  const btn = leapChargeBtnEl || (leapChargeBtnEl = $("btnLeap"));
  if (!btn || !btn.classList) return;
  if (progress < 0) {
    if (btn.classList.contains("charging")) {
      btn.classList.remove("charging", "full");
      if (btn.style && btn.style.removeProperty) btn.style.removeProperty("--charge");
    }
    return;
  }
  const k = Math.max(0, Math.min(1, progress));
  btn.classList.add("charging");
  btn.classList.toggle("full", k >= 0.999);
  if (btn.style && btn.style.setProperty) btn.style.setProperty("--charge", String(Math.round(k * 100)));
}
/** 현재 목표(주이야기 → 도시 의뢰) 방향의 거점 좌표. 같은 거점이거나 목표가 없으면 null. */
export function compassObjectiveTarget(pw) {
  let hubId = null;
  try { if (S.story) hubId = storyObjectiveHubId(S.story); } catch { hubId = null; }
  if (!hubId || hubId === S.locationId) {
    hubId = null;
    for (const prog of Object.values(S.cityQuests || {})) {
      if (!prog || prog.state !== "active" || !prog.def) continue;
      const st = prog.def.stages && prog.def.stages[prog.stage];
      const th = (st && st.hubId) || prog.def.destHubId || null;
      if (th && th !== S.locationId) { hubId = th; break; }
    }
  }
  if (!hubId) return null;
  const hw = hubWorldPos(hubId);
  if (!hw) return null;
  return { hubId, x: hw.x, z: hw.z };
}
/** 플레이어 월드 좌표에서 거점까지의 실제 중국 거리(위경도 하버사인 → 리). */
function hubRealDist(pw, hubId, fallbackMeters = 0) {
  const g = hubGeo(hubId);
  const km = g ? worldHubKm(pw.x, pw.z, g, GEOGRAPHY) : fallbackMeters * 0.1012;
  return { km, li: kmToLi(km) };
}
export function updateCompass(force = false) { // 방향 안내: 가까운 거점 5곳은 야외에서만
  const now = performance.now();
  if (!force && now - M.compassLastAt < 50) return; // HUD 매 프레임 갱신과 분리해 DOM 부담을 줄인다
  M.compassLastAt = now;
  const pw = playerWorldPos();
  const inHub = !S.wilderness;
  // 가까운 거점 방향·거리는 거점 밖(야외)에서만 보여준다 (사용자 피드백).
  // 거점 안에서는 상시 방향 표시가 없다 — 역참이든 퀘스트 대상이든
  // NPC에게 길 묻기로 알아낸다. 답변 직후 10초만 가리키는 힌트가 뜬다.
  // ☰ 패널에서 인근 거점 안내를 끄면 야외에서도 마커·가장자리 지시자·
  // 거리 목록을 모두 숨긴다 (나침반 방위·지역명은 그대로, display.js).
  const near = nearbyHubGuideVisible(!!S.wilderness, getDisplaySettings())
    ? nearestHubs(pw.x, pw.z, 5)
        .map((h) => ({ ...h, ...hubRealDist(pw, h.id, h.dist), loc: locationById(h.id), rel: compassRelativeAngle(h.bearing, camYaw) }))
    : [];
  // 원형 나침반(2026-12-31 개편): 붉은 북쪽 바늘(#compassDial)이 카메라 yaw에 따라 회전하고,
  // 현재 목표(주이야기·도시 의뢰) 방향이 가장자리 금색 점(#compassQuestDot)으로 표시된다.
  const heading = compassHeading(camYaw); // 카메라 전방 방위 (북=0, 시계방향)
  const dial = $("compassDial");
  if (dial) dial.setAttribute("transform", `rotate(${compassDialRotationDeg(camYaw).toFixed(1)} 50 50)`);
  const questDot = $("compassQuestDot");
  if (questDot) {
    const target = compassObjectiveTarget(pw);
    if (target) {
      const bearing = Math.atan2(target.x - pw.x, target.z - pw.z);
      const m = compassObjectiveMarker(bearing, camYaw);
      questDot.setAttribute("cx", m.x.toFixed(2));
      questDot.setAttribute("cy", m.y.toFixed(2));
      questDot.style.display = "";
    } else questDot.style.display = "none";
  }
  const compassEl = $("compass");
  if (compassEl && compassEl.setAttribute)
    compassEl.setAttribute("aria-label", `나침반 ${compassPointName(heading)} ${Math.round(heading * 180 / Math.PI)}° — 눌러서 강호지도 열기`);
  // 화면 가장자리 방향 지시자: 야외에서는 가까운 거점 5곳, 거점 안에서는 길 묻기 힌트만 잠시
  const edge = $("edgeMarkers");
  const W = innerWidth, H = innerHeight, mx = 82, my = 104;
  let edgeHtml = "";
  const placedEdge = [];
  const putEdge = (rel, html, color) => {
    const r = edgeMarkerRatio(rel);
    let x = W / 2 + r.x * (W / 2 - mx), y = H / 2 + r.y * (H / 2 - my);
    // 마커끼리 겹치면 아래로 밀어 전부 읽히게 한다
    for (let guard = 0; guard < 8 && placedEdge.some((q) =>
      Math.abs(q.x - x) < 150 && Math.abs(q.y - y) < 36); guard++)
      y += 38;
    y = Math.min(y, H - 56);
    placedEdge.push({ x, y });
    const deg = Math.round(rel * 180 / Math.PI) - 90; // ➤ 기본 방향(오른쪽) 보정: 전방=위
    edgeHtml += `<div class="edgeMarker" style="left:${x}px;top:${y}px;border-color:${color}">` +
      `<span class="arrow" style="transform:rotate(${deg}deg);color:${color}">➤</span> ${html}</div>`;
  };
  if (inHub) {
    // 길 묻기 답변 직후 잠시만: NPC가 가리킨 방향 힌트 (10초, 상시 마커 아님)
    const hint = M.directionHint;
    if (hint && now < hint.until) {
      const dx = hint.x - S.player.pos.x, dz = hint.z - S.player.pos.z;
      if (Math.hypot(dx, dz) > 4)
        putEdge(compassRelativeAngle(Math.atan2(dx, dz), camYaw),
          `👉 ${hint.name} ${shortDistanceText(Math.hypot(dx, dz))}`, "#ffd75e");
    } else if (hint) M.directionHint = null;
  } else {
    near.forEach((h, i) => {
      const label = i === 0 ? `${h.name} ${formatLi(h.km)} · 걸어서 ${travelTimePhrase(h.li)}`
        : `${h.name} ${formatLi(h.km)}`;
      putEdge(h.rel, label, HUB_COLOR[h.loc ? h.loc.faction : "neutral"]);
    });
  }
  edge.innerHTML = edgeHtml;
  const info = terrainAtWorld(pw.x, pw.z);
  // 거점 안에서는 한 줄만 (구역명은 ☰ 상세 패널). 야외에서만 가까운 거점 안내.
  $("compassInfo").textContent = inHub
    ? `🧭 ${info.regionName}`
    : `🧭 ${info.regionName} ${TERRAIN_NAME[info.terrain]}${S.horse.mounted ? " · 🐎" : ""}` +
      (near.length ? `\n${near.slice(0, 3).map((h) => `${h.name} ${formatLi(h.km)}`).join(" · ")}` : "");
}
let detailBound = false;
let inventoryKey = "";
let bagTab = "all";        // 행낭 분류 탭 (all | consume | weapon | misc | manual)
let bagSelectedId = null;  // 행낭에서 고른 물건 id — 없으면 지금 탭 첫 항목
let bagBound = false;
/** 행낭(소지품) 그리기를 다시 그린다 — 현재 탭·선택 유지, 사라진 선택은 첫 항목으로. */
function renderInventoryPanel() {
  const list = $("inventoryList");
  if (!list) return;
  const entries = inventoryEntries();
  const visible = bagVisibleEntries(entries, bagTab);
  if (bagSelectedId && !visible.some((e) => e.def.id === bagSelectedId)) bagSelectedId = null;
  list.innerHTML = bagHtml(entries, { tab: bagTab, selectedId: bagSelectedId });
}
/** 행낭 클릭 위임: 탭 전환 · 칸 선택 · 사용/읽기/던지기. 목록을 innerHTML 로 다시 그리므로 한 번만 건다. */
function bindInventoryPanel() {
  const list = $("inventoryList");
  if (bagBound || !list || !list.addEventListener) return;
  bagBound = true;
  list.addEventListener("click", (e) => {
    const el = e && e.target;
    const t = el && el.closest ? el.closest("[data-bag-tab],[data-bag-id],[data-bag-use]") : null;
    if (!t || !list.contains(t)) return;
    const tab = t.getAttribute("data-bag-tab");
    if (tab) { bagTab = tab; bagSelectedId = null; renderInventoryPanel(); return; }
    const useId = t.getAttribute("data-bag-use");
    if (useId) { useInventoryItem(useId); inventoryKey = ""; updateInventoryPanel(); return; }
    const id = t.getAttribute("data-bag-id");
    if (id) { bagSelectedId = id; renderInventoryPanel(); }
  });
}
/** 소지 목록 렌더 (바뀔 때만 다시 그림). 2027-01-01 UI 키트 2단계: 4열 행낭 그리드 + 탭 + 선택 상세. */
export function updateInventoryPanel() {
  const list = $("inventoryList");
  if (!list) return;
  bindInventoryPanel();
  const entries = inventoryEntries();
  const key = entries.map((e) => `${e.def.id}:${e.count}`).join(",");
  if (key === inventoryKey) return;
  inventoryKey = key;
  renderInventoryPanel();
}
let martialKey = "";
let pendingReplaceId = null; // 슬롯 가득 참: 이 무공과 바꿀 대상을 고르는 중
let martialRenderedAt = 0;
/**
 * 패널 버튼 고스트 클릭 방지 (메뉴 overlay와 같은 규칙): 버튼이 그려진 뒤
 * 그 버튼에서 새로 시작된 눌림(pointerdown)이 있어야 click을 받는다.
 * 키보드 Enter/Space(click detail 0)는 그대로 받는다.
 */
function bindPanelButton(btn, fn) {
  let downAt = 0;
  btn.addEventListener("pointerdown", () => { downAt = performance.now(); });
  btn.addEventListener("click", (e) => {
    if (downAt > martialRenderedAt || !e || !e.detail) fn();
  });
}
/** 무공 목록 렌더 (상세 패널). 운용 슬롯 3개 교체 + 수련 지정. */
export function updateMartialPanel() {
  const list = $("martialList");
  if (!list) return;
  const st = martialState();
  const active = activeArtIds();
  if (pendingReplaceId && (!st.learned[pendingReplaceId] ||
      active.includes(pendingReplaceId) || active.length < MAX_ACTIVE_ARTS))
    pendingReplaceId = null;
  const entries = martialArtDefs().filter((a) => st.learned[a.id]);
  const key = entries.map((a) => `${a.id}:${Math.floor(st.learned[a.id].xp)}:${st.learned[a.id].stolen ? "s" : ""}${st.learned[a.id].exposed ? "x" : ""}:${Math.floor(st.learned[a.id].tabooTrace || 0)}`).join(",") +
    `|${st.focus || ""}|${active.join(",")}|${pendingReplaceId || ""}|${S.player.armed ? "armed" : "unarmed"}`;
  if (key === martialKey) return;
  martialKey = key;
  martialRenderedAt = performance.now();
  list.innerHTML = "";
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.textContent = "아직 익힌 무공이 없다. 비급을 읽거나, 스승에게 전수받거나, 기연을 만나자.";
    list.appendChild(empty);
    return;
  }
  const byId = new Map(entries.map((a) => [a.id, a]));
  const guide = document.createElement("div");
  guide.className = "martialGuide";
  if (pendingReplaceId) {
    const inn = byId.get(pendingReplaceId);
    guide.textContent = `${inn.icon} ${inn.name}을(를) 운용하려면, 뺄 무공을 고르자. ` +
      `(${DIRECTION_NAMES[inn.direction]}: ${DIRECTION_EFFECT_TEXT[inn.direction]})`;
    list.appendChild(guide);
    const cancel = document.createElement("button");
    cancel.className = "invUseBtn";
    cancel.textContent = "✕ 교체 취소";
    bindPanelButton(cancel, () => {
      pendingReplaceId = null; martialKey = ""; updateMartialPanel();
    });
    list.appendChild(cancel);
  } else {
    const names = active.map((id) => byId.get(id)
      ? `${byId.get(id).name}(${DIRECTION_NAMES[byId.get(id).direction]})` : id);
    const plan = currentTechniquePlan(S.player.armed);
    guide.textContent = `지금 운용 중 ${active.length}/${MAX_ACTIVE_ARTS}` +
      (names.length ? `: ${names.join(" · ")}` : " — 운용하기를 눌러 고르자") +
      `. 슬롯 밖 무공은 효과가 나지 않는다.` +
      (plan
        ? ` 초식(G): ${plan.artName} (${DIRECTION_NAMES[plan.direction]}, 내공 ${plan.cost}, 쿨다운 ${plan.cooldown.toFixed(1)}초${plan.requiresWeapon && !S.player.armed ? ", 무장 필요" : ""}).`
        : " 초식(G)은 운용 무공이 있어야 쓸 수 있다.");
    list.appendChild(guide);
  }
  // 운용 중 먼저(슬롯 순서), 그다음 배운 무공. 좁은 화면에서 찾기 쉽게.
  const ordered = [...active.map((id) => byId.get(id)).filter(Boolean),
    ...entries.filter((a) => !active.includes(a.id))];
  for (const art of ordered) {
    const entry = st.learned[art.id];
    const on = isActiveArt(st, art.id);
    const row = document.createElement("div");
    row.className = "invRow martialRow" + (on ? " activeArt" : "");
    const name = document.createElement("span");
    name.className = "invName";
    const remain = xpToNextStage(entry.xp);
    name.textContent = `${on ? "● 운용 중" : "○ 슬롯 밖"} ${art.icon} ${art.name} ${stageName(entry.xp)}` +
      ` [${DIRECTION_NAMES[art.direction] || art.direction}` +
      `${art.sectStage ? ` · 문파 ${SECT_STAGE_NAMES[art.sectStage]}` : art.origin === "fortune" ? " · 기연" : " · 강호"}]` +
      ` — ${DIRECTION_EFFECT_TEXT[art.direction] || ""}` +
      `${entry.stolen ? (entry.exposed ? " ⚠훔쳐 배움(발각)" : " ⚠훔쳐 배움") : entry.permission ? " · 전수 허락" : ""}` +
      `${art.taboo ? ` · ☠금기 ${TABOO_NAMES[art.taboo]} 흔적 ${tabooTraceStage(entry.tabooTrace || 0)}${entry.tabooSeen ? ` 목격 ${entry.tabooSeen}회` : ""}` : ""}` +
      ` (숙련 ${Math.floor(entry.xp)}${remain === null ? " · 극의" : ` · 다음 경지까지 ${remain}`})` +
      ` — ${bonusText(art.bonusPerStage, stageOf(entry.xp))}${on ? "" : " (운용할 때만)"}`;
    name.title = art.desc;
    row.appendChild(name);
    const btns = document.createElement("span");
    btns.className = "martialBtns";
    const slotBtn = document.createElement("button");
    slotBtn.className = "invUseBtn";
    if (pendingReplaceId && on) {
      slotBtn.textContent = "이것과 교체";
      bindPanelButton(slotBtn, () => {
        replaceActive(art.id, pendingReplaceId);
        pendingReplaceId = null; martialKey = ""; updateMartialPanel();
      });
      btns.appendChild(slotBtn);
    } else if (!pendingReplaceId) {
      slotBtn.textContent = on ? "운용 빼기" : "운용하기";
      bindPanelButton(slotBtn, () => {
        const res = toggleActive(art.id);
        if (!res.ok && res.needsReplace) pendingReplaceId = art.id;
        martialKey = ""; updateMartialPanel();
      });
      btns.appendChild(slotBtn);
    }
    if (st.focus === art.id) {
      const mark = document.createElement("span");
      mark.textContent = "🧘 수련 중";
      btns.appendChild(mark);
    } else {
      const btn = document.createElement("button");
      btn.className = "invUseBtn";
      btn.textContent = "수련 지정";
      bindPanelButton(btn, () => { setFocus(art.id); martialKey = ""; updateMartialPanel(); });
      btns.appendChild(btn);
    }
    row.appendChild(btns);
    list.appendChild(row);
  }
  const b = currentBonuses();
  const sum = document.createElement("div");
  sum.textContent = `운용 중인 무공 합계: ${bonusText(b) || "없음"}` +
    ` · 공격력 ${30 + b.attack} · 경공 기력 상한 ${100 + b.maxEnergy}` +
    ` · 내공 상한 ${S.player.maxQi || 100}` +
    ` · 최대 체력 ${100 + b.maxHp}`;
  list.appendChild(sum);
}
// ---------- 36단계 무협 경지 (realm.js) — 플레이어 상태창·HUD 경지 줄 ----------
// 수동 스탯 분배 없음: 배운 무공·비무 전적·약초/조제·평판/주이야기에서 5축을 자동 유도한다.
// M.realmPreview 는 ?test=1 미리보기 전용(세이브에 남지 않는다).
let realmPanelKey = "";
let realmUpdatedAt = -1e9;
/** 현재 플레이어 경지 요약: 5축 + 종합 + 경공 도약 프로필. 테스트 훅도 이 함수를 본다. */
export function currentRealmSummary() {
  const pv = M.realmPreview || null;
  const opts = pv && pv.axesOverride ? { axesOverride: pv.axesOverride } : {};
  const axes = computePlayerFiveAxes(S, martialArtDefs(), opts);
  const overallScore = overallScoreFromAxes(axes);
  const overall = realmFromScore(overallScore);
  const axisRealms = {};
  for (const k of AXIS_KEYS) axisRealms[k] = realmFromScore(axes[k]);
  const lightnessProfile = lightnessJumpProfile(axes.lightness);
  return { axes, axisRealms, overallScore, overall, lightnessProfile };
}
/** HUD 경지 줄 + ☰ 상세 패널 경지 카드(진행 바·5축·다음 보상·도약 미리보기). */
export function updateRealmPanel(view) {
  const v = view || currentRealmSummary();
  const ov = v.overall, jump = v.lightnessProfile;
  const key = [ov.rank, ov.progressPct, ov.title, ov.nextTitle || "", ov.nextHint,
    jump.jumpVelScale, jump.moveSpeedScale, jump.colorTier,
    ...AXIS_KEYS.map((k) => `${k}:${v.axes[k]}:${v.axisRealms[k].title}:${v.axisRealms[k].progressPct}`)].join("|");
  if (key === realmPanelKey) return;
  realmPanelKey = key;
  const hudTitle = $("realmHudTitle"), hudStep = $("realmHudStep");
  if (hudTitle) { hudTitle.textContent = ov.title; hudTitle.style.color = ov.hex; }
  if (hudStep) hudStep.textContent = `${ov.rank}/36`;
  const titleEl = $("realmTitle");
  if (!titleEl) return;
  titleEl.textContent = ov.title;
  titleEl.style.color = ov.hex;
  titleEl.style.textShadow = `0 1px 6px rgba(0,0,0,.55), 0 0 14px ${ov.hex}88`;
  const stepEl = $("realmStep");
  if (stepEl) stepEl.textContent = `${ov.rank} / 36 · ${ov.colorName}`;
  const nextText = $("realmNextText");
  if (nextText) nextText.textContent = ov.nextTitle ? `다음 ${ov.nextTitle}까지` : "현경 완숙 — 무리의 극";
  const pctEl = $("realmPct");
  if (pctEl) pctEl.textContent = `${ov.progressPct}%`;
  const fill = $("realmBarFill");
  if (fill) {
    fill.style.width = `${ov.progressPct}%`;
    fill.style.background = `linear-gradient(90deg, ${ov.hex}cc, ${ov.hex})`;
    fill.style.boxShadow = `0 0 8px ${ov.hex}88`;
  }
  const hintEl = $("realmHintLine");
  if (hintEl) hintEl.textContent = ov.nextTitle ? `다음 보상: ${ov.nextHint}` : ov.nextHint;
  const jumpEl = $("realmJumpLine");
  if (jumpEl)
    jumpEl.textContent = `경공 도약: 정점 ${heightText(jump.maxReachableHeight)} · 수평 ${heightText(jump.maxReachableGap)}` +
      ` · 이동 ×${jump.moveSpeedScale.toFixed(2)} · ${jump.colorName} 기둥 ${jump.colorTier + 1}/9`;
  const box = $("realmAxes");
  if (!box) return;
  box.innerHTML = "";
  for (const k of AXIS_KEYS) {
    const r = v.axisRealms[k];
    const row = document.createElement("div");
    row.className = "realmAxisRow";
    const label = document.createElement("span");
    label.className = "realmAxisLabel";
    label.textContent = AXIS_LABELS[k];
    const t = document.createElement("span");
    t.className = "realmAxisTitle";
    t.textContent = r.title;
    t.style.color = r.hex;
    const bar = document.createElement("div");
    bar.className = "realmAxisBar";
    const inner = document.createElement("div");
    inner.style.width = `${r.progressPct}%`;
    inner.style.background = r.hex;
    bar.appendChild(inner);
    const pct = document.createElement("span");
    pct.className = "realmAxisPct";
    pct.textContent = `${r.progressPct}%`;
    row.append(label, t, bar, pct);
    box.appendChild(row);
  }
}

// ---------- 위치 표시(디버그 오버레이) ----------
// 기본 꺼짐. ☰ 표시 설정 토글로 켜고, 켠 상태는 localStorage에 남아 새로고침해도 유지된다.
// 꺼져 있으면 아무 계산도 하지 않고, 켜져 있어도 5Hz로만 갱신한다.
let locOverlayOn = null; // null = 아직 저장값을 안 읽음
let locOverlayLastAt = -1e9;
let locOverlayText = "";
function locOverlayEnabled() {
  if (locOverlayOn === null) {
    try { locOverlayOn = locationOverlayStoredOn(localStorage.getItem(LOCATION_OVERLAY_KEY)); }
    catch { locOverlayOn = false; }
  }
  return locOverlayOn;
}
function setLocOverlay(on) {
  locOverlayOn = on === true;
  try { localStorage.setItem(LOCATION_OVERLAY_KEY, locOverlayOn ? "1" : "0"); } catch { /* 저장 불가 환경은 세션만 유지 */ }
  locOverlayLastAt = -1e9; // 다음 HUD 갱신에서 바로 반영
  return locOverlayOn;
}
/** 정확한 월드 좌표: 야외는 원점+로컬, 거점은 거점 중심+로컬 (playerWorldPos의 거점 중심 근사와 다름). */
function exactPlayerWorldPos() {
  const p = S.player;
  if (S.wilderness) return { x: S.wilderness.worldX0 + p.pos.x, z: S.wilderness.worldZ0 + p.pos.z };
  const hub = hubWorldPos(S.locationId) || { x: 0, z: 0 };
  return { x: hub.x + p.pos.x, z: hub.z + p.pos.z };
}
/** 지금 발을 막을 수 있는 가장 가까운 충돌체 설명. 없으면 null. (이동 코드 무변경, 읽기만) */
function currentBlocker() {
  const p = S.player;
  let best = null;
  for (const c of colliders) {
    if (!(c.top > p.pos.y + 0.55)) continue;
    // 머리 위 충돌체(성문 인방 등)는 아래를 지나갈 수 있어 차단이 아니다.
    if (c.bottom != null && p.pos.y + 1.8 <= c.bottom) continue;
    if (c.step && c.top <= p.pos.y + 0.42) continue; // 낮은 걷기 단차
    let gap;
    if (c.circle) {
      gap = Math.hypot(p.pos.x - c.cx, p.pos.z - c.cz) - c.r;
    } else {
      const dx = Math.max(c.minX - p.pos.x, 0, p.pos.x - c.maxX);
      const dz = Math.max(c.minZ - p.pos.z, 0, p.pos.z - c.maxZ);
      gap = Math.hypot(dx, dz);
    }
    const label = describeBlocker(c);
    if (gap <= 1.0 && (!best || gap < best.gap)) best = { gap, label };
  }
  return best ? best.label : null;
}
function buildLocationInfo() {
  const p = S.player;
  const w = exactPlayerWorldPos();
  const ll = lonLatFromWorld(w.x, w.z);
  const hubs = GEOGRAPHY.hubs.map((h) => ({ id: h.id, name: h.name, ...hubWorldPos(h.id) }));
  const ground = physicsTerrainAt(p.pos.x, p.pos.z, p.pos.y);
  const info = terrainAtWorld(w.x, w.z);
  const version = (() => {
    try { return new URL(import.meta.url).searchParams.get("v") || "dev"; }
    catch { return "dev"; }
  })();
  const blocker = currentBlocker() ||
    (ground.grade > 0.7 ? `급경사 ${Math.round(ground.grade * 100)}%` : null);
  return {
    x: w.x, z: w.z, lon: ll.lon, lat: ll.lat,
    hub: nearestHubAt(w.x, w.z, hubs),
    height: ground.height, grade: ground.grade,
    regionName: info.regionName, terrainName: TERRAIN_NAME[info.terrain],
    heading: headingOf(p.yaw), version, blocker,
  };
}
export function updateLocationOverlay() {
  const box = $("locOverlay");
  if (!box) return;
  const on = locOverlayEnabled();
  if (box.classList.contains("on") !== on) box.classList.toggle("on", on);
  const btn = $("btnLocOverlay");
  if (btn) {
    const label = on ? "📍 위치 표시 켜짐" : "📍 위치 표시 꺼짐";
    if (btn.textContent !== label) btn.textContent = label;
    btn.classList.toggle("on", on);
    if (btn.setAttribute) btn.setAttribute("aria-pressed", String(on));
  }
  if (!on) return; // 꺼져 있으면 비용 없음
  const now = performance.now();
  if (now - locOverlayLastAt < 200) return; // 5Hz
  locOverlayLastAt = now;
  const info = buildLocationInfo();
  locOverlayText = formatLocationReport(info);
  const el = $("locOverlayText");
  if (el) el.textContent = formatLocationOverlayLines(info);
}
async function copyLocationReport() {
  const state = $("locCopyState"), fallback = $("locCopyFallback");
  const text = formatLocationReport(buildLocationInfo());
  locOverlayText = text;
  try {
    await navigator.clipboard.writeText(text);
    if (state) state.textContent = "복사됨";
    if (fallback) fallback.classList.remove("on");
    toast("📍 위치를 복사했다", 1600);
  } catch {
    // 클립보드 API가 막힌 환경: 선택 가능한 텍스트로 보여 준다
    if (fallback) {
      fallback.value = text;
      fallback.classList.add("on");
      fallback.focus(); fallback.select();
      try { document.execCommand("copy"); } catch { /* 수동 복사 안내로 충분 */ }
    }
    if (state) state.textContent = "아래 텍스트를 복사하세요";
  }
}
// ---------- 절경 조망 HUD (16절 · vista-core/vista-scene) ----------
// 시구/지명 배너(#vistaBanner) · 절경 스크린샷 모드 버튼(#vistaPhotoBtn) ·
// body.vista-photo(HUD 전부 숨김, index.html CSS와 짝). 값이 바뀔 때만 DOM을 만진다.
export function updateVistaHud(v) {
  const show = !!(v && v.showBanner);
  const banner = $("vistaBanner");
  if (banner) {
    if (show) {
      const nameEl = $("vistaBannerName"), poemEl = $("vistaBannerPoem"), phaseEl = $("vistaBannerPhase");
      if (nameEl && nameEl.textContent !== v.name) nameEl.textContent = v.name;
      if (poemEl && poemEl.textContent !== v.poem) poemEl.textContent = v.poem;
      if (phaseEl && phaseEl.textContent !== v.phaseLabel) phaseEl.textContent = v.phaseLabel;
      if (banner.setAttribute) banner.setAttribute("aria-hidden", "false");
    } else if (banner.setAttribute) {
      banner.setAttribute("aria-hidden", "true");
    }
    if (banner.classList && banner.classList.contains("on") !== show) banner.classList.toggle("on", show);
  }
  const photoBtn = $("vistaPhotoBtn");
  if (photoBtn) {
    const showBtn = !!(v && v.showPhotoBtn);
    if (photoBtn.classList && photoBtn.classList.contains("on") !== showBtn) photoBtn.classList.toggle("on", showBtn);
    if (showBtn && photoBtn.setAttribute)
      photoBtn.setAttribute("aria-pressed", v && v.photoMode ? "true" : "false");
  }
  if (typeof document !== "undefined" && document.body && document.body.classList) {
    const pm = !!(v && v.photoMode);
    if (document.body.classList.contains("vista-photo") !== pm)
      document.body.classList.toggle("vista-photo", pm);
  }
}

export function updateHud() {
  const p = S.player;
  const nowMs = typeof performance !== "undefined" ? performance.now() : 0;
  if (nowMs - realmUpdatedAt > 150) { // 경지 계산은 0.15초마다 (HUD는 매 프레임)
    realmUpdatedAt = nowMs;
    updateRealmPanel();
  }
  if (!detailBound) { // ☰ 상세 패널 토글 (은원/구역/배속/조작법은 접어둔다)
    detailBound = true;
    const panel = $("detailPanel");
    let detailOpenedAt = 0;
    for (const id of ["btnDetail", "btnBag"]) {
      const btn = $(id);
      if (btn && panel && btn.addEventListener)
        btn.addEventListener("click", () => {
          const open = panel.classList.toggle("open");
          if (open) { detailOpenedAt = performance.now(); renderToastLog(true); }
          // 가방 버튼으로 열면 긴 상세 패널의 맨 위(날짜·경지)를 지나 행낭부터 보여 준다.
          // 맨 위에 붙는 닫기 버튼(#detailCloseBtn) 높이만큼 띄워 행낭 머리말이 가려지지 않게 한다.
          if (open && id === "btnBag") requestAnimationFrame(() => {
            const inv = $("inventoryPanel");
            if (!inv) return;
            const cb = $("detailCloseBtn");
            const gap = cb ? cb.offsetHeight + 8 : 0;
            panel.scrollTop = Math.max(0, panel.scrollTop + inv.getBoundingClientRect().top - panel.getBoundingClientRect().top - gap);
          });
          if (!open) { pendingReplaceId = null; martialKey = ""; }
        });
    }
    const closeBtn = $("detailCloseBtn"); // 패널 위쪽에 붙어 항상 보이는 닫기
    if (closeBtn && panel && closeBtn.addEventListener) {
      let closeDownAt = 0;
      closeBtn.addEventListener("pointerdown",
        () => { closeDownAt = performance.now(); });
      closeBtn.addEventListener("click", (e) => {
        // 여는 탭의 고스트 클릭으로 바로 닫히지 않게 한다
        if (closeDownAt > detailOpenedAt || !e || !e.detail) {
          panel.classList.remove("open");
          pendingReplaceId = null; martialKey = "";
        }
      });
    }
    const armedBtn = $("btnArmed"); // 오른쪽 큰 무장 버튼 (터치 pointerdown)
    if (armedBtn && armedBtn.addEventListener)
      armedBtn.addEventListener("pointerdown", (e) => {
        if (e && e.preventDefault) e.preventDefault();
        unlockAudio(); toggleArmed();
      });
    // 원형 나침반을 탭/클릭하면 지도가 열린다 (왼쪽 지도 버튼과 동일 동작, 2026-12-31 개편)
    const compassBtn = $("compass");
    if (compassBtn && compassBtn.addEventListener) {
      const toggleMap = () => { if (S.mapOpen) closeMap(); else openMap(); };
      compassBtn.addEventListener("click", (e) => { if (e && e.preventDefault) e.preventDefault(); toggleMap(); });
      compassBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleMap(); }
      });
    }
    const muteBtn = $("btnMute");
    if (muteBtn && muteBtn.addEventListener)
      muteBtn.addEventListener("click", () => {
        unlockAudio();
        toast(toggleMute() ? "🔇 소리를 껐다 (N)" : "🔊 소리를 켰다 (N)", 1600);
      });
    const vol = $("audioVolume");
    if (vol && vol.addEventListener)
      vol.addEventListener("input", () => { unlockAudio(); setVolume(Number(vol.value) / 100); });
    const locBtn = $("btnLocOverlay"); // 위치 표시 온오프 (localStorage에 유지)
    if (locBtn && locBtn.addEventListener)
      locBtn.addEventListener("click", () => {
        const on = setLocOverlay(!locOverlayEnabled());
        toast(on ? "📍 위치 표시를 켰다" : "📍 위치 표시를 껐다", 1600);
      });
    const locCopyBtn = $("btnLocCopy");
    if (locCopyBtn && locCopyBtn.addEventListener)
      locCopyBtn.addEventListener("click", () => { copyLocationReport(); });
    const guideBtn = $("btnHubGuide"); // 인근 거점 안내 온오프 (세이브에 유지)
    if (guideBtn && guideBtn.addEventListener)
      guideBtn.addEventListener("click", () => {
        const on = toggleNearbyHubGuide();
        M.compassLastAt = -1e9; // 다음 HUD 갱신에서 바로 반영
        toast(on ? "🧭 인근 거점 안내를 켰다" : "🧭 인근 거점 안내를 껐다", 1600);
      });
  }
  updateLocationOverlay();
  updateInventoryPanel();
  updateMartialPanel();
  const muteBtn = $("btnMute"); // 음소거 상태 표시 동기화 (2027-01-01: 글자 대신 .muted 클래스로 SVG 아이콘 음파/엑스 교체)
  if (muteBtn) muteBtn.classList.toggle("muted", !!getAudioSettings().muted);
  const vol = $("audioVolume");
  if (vol && document.activeElement !== vol)
    vol.value = String(Math.round(getAudioSettings().volume * 100));
  const guideBtn = $("btnHubGuide"); // 인근 거점 안내 토글 상태 표시 동기화
  if (guideBtn) {
    const on = getDisplaySettings().nearbyHubGuide;
    const label = on ? "🧭 인근 거점 안내 켜짐" : "🧭 인근 거점 안내 꺼짐";
    if (guideBtn.textContent !== label) guideBtn.textContent = label;
    guideBtn.classList.toggle("on", on);
    if (guideBtn.setAttribute) guideBtn.setAttribute("aria-pressed", String(on));
  }
  const armedBtn = $("btnArmed"); // 무장 버튼: 2026-12-31 컴팩트 한 줄 라벨 (🕊 비무장 / ⚔ 무장)
  if (armedBtn) {
    const label = p.armed ? "⚔ 무장" : "🕊 비무장";
    if (armedBtn.textContent !== label) armedBtn.textContent = label;
    const tip = p.armed ? "무장 중 — 눌러서 해제 (T)" : "비무장 — 눌러서 무장 (T)";
    if (armedBtn.title !== tip) armedBtn.title = tip;
    // 2027-01-01 UI 키트: 인라인 색 대신 .armed 클래스(붉은 금테 강조) — CSS 가 스킨을 맡는다
    if (armedBtn.classList) armedBtn.classList.toggle("armed", !!p.armed);
  }
  const techBtn = $("btnTech"); // 초식 버튼: 2026-12-31 한 줄 컴팩트 라벨 (초식 · 면장 / 쿨다운·무장·내공 상태)
  if (techBtn) {
    const plan = currentTechniquePlan(p.armed);
    // 로드맵 24절: 초식·절기는 내공(p.qi)을 쓴다 (기력 p.energy 가 아니다)
    const ready = !!plan && !((p.techniqueCd || 0) > 0) && !(plan.requiresWeapon && !p.armed) && p.qi >= plan.cost;
    const label = compactTechniqueLabel({ plan, cd: p.techniqueCd || 0, armed: p.armed, energy: p.qi });
    if (techBtn.textContent !== label) techBtn.textContent = label;
    techBtn.title = plan
      ? `초식 (G): ${plan.artName} · ${DIRECTION_NAMES[plan.direction]} · 내공 ${plan.cost} · 쿨다운 ${plan.cooldown.toFixed(1)}초`
      : "초식 (G): 운용 중인 무공이 필요하다";
    if (techBtn.classList) techBtn.classList.toggle("ready", ready);
  }
  const alertChip = $("alertChip"); // 문파 경계 단계는 상시 칩으로만 알린다
  if (alertChip) {
    const stage = (!S.wilderness && S.sectAlert) ? S.sectAlert.stage : 0;
    alertChip.style.display = stage > 0 ? "" : "none";
    alertChip.textContent = stage === 3 ? "⚔ 적대!" : stage === 2 ? "⚠ 경고" : "👁 경계";
  }
  $("clockLine").textContent = `${fmtClock(S.gameMin)} · ${weatherHudLine()} · ${S.timeScale}배속`;
  // ── HUD HP · 기력 · 내공 3막대 + 피로 상한 잠금 영역 + 배지 (로드맵 24절) ──
  const _effHp = effMaxHp(), _effQi = effMaxQi();
  $("hpNum").textContent = `${Math.ceil(p.hp)}/${_effHp}`;
  $("hpFill").style.width = Math.max(0, Math.min(100, p.hp / _effHp * 100)) + "%";
  $("enFill").style.width = Math.max(0, Math.min(100, p.energy / (p.maxEnergy || 100) * 100)) + "%";
  const qiFill = $("qiFill");
  if (qiFill) qiFill.style.width = Math.max(0, Math.min(100, (p.qi || 0) / _effQi * 100)) + "%";
  // 피로로 줄어든 유효 상한을 바 오른쪽 끝 어두운 잠금 영역으로 보여 준다 (100%면 폭 0)
  const lockPct = Math.round(fatigueLockFraction() * 1000) / 10;
  for (const id of ["hpLock", "qiLock"]) {
    const el = $(id);
    if (el) el.style.width = lockPct + "%";
  }
  const vitalBadge = $("vitalBadge");
  if (vitalBadge) {
    const buffed = isRestBuffed(), tired = isPlayerFatigued();
    const text = buffed ? `숙면` : tired ? `피로` : "";
    if (vitalBadge.textContent !== text) vitalBadge.textContent = text;
    vitalBadge.classList.toggle("on", !!text);
    vitalBadge.classList.toggle("sleep", buffed);
    vitalBadge.classList.toggle("tired", !buffed && tired);
    vitalBadge.title = buffed
      ? `숙면 버프 — 피로 누적 절반·내공 자연 회복 +25% (${Math.max(1, Math.ceil((p.restBuffUntil - S.gameMin) / 60))}시간 남음)`
      : tired ? `피로 ${Math.round(p.fatigue)} — 체력·내공 상한 ${fatigueCapPct()}%` : "";
  }
  const _sect = currentSect();
  $("titleLine").textContent = _sect
    ? `${_sect.name} ${rankName(_sect.faction, S.affiliation.contribution)} · ${titleFor(p.standing)}`
    : `${FACTION_START[S.faction].name} · ${titleFor(p.standing)}`;
  const sectLine = $("sectLine");
  if (sectLine) {
    const ml = magyoLine(); // 마교 소속이면 서열·도전장·교내 의뢰도 함께
    sectLine.textContent = `🏯 ${affiliationLine()}${ml ? ` · ⚔ ${ml}` : ""}`;
  }
  $("standing").textContent = Math.round(p.standing);
  $("credit").textContent = Math.round(p.credit);
  const gr = S.ledger.filter((e) => e.kind === "gratitude" && !e.settled).length;
  const gu = S.ledger.filter((e) => e.kind === "grudge" && !e.settled).length;
  $("ledgerLine").textContent = `은원 장부: 은혜 ${gr} · 원한 ${gu}` +
    (bountyTier(bountyState().amount) > 0
      ? ` · 📜 ${bountyPosterLine(bountyState())} (관아·개방에서 변제/자수)` : "") +
    (S.accusation ? " · ⚠ 지목됨 (객잔 주인/협객에게 소명)" : "") +
    (p.injuryT > 0 ? " · 내상" : "") + (S.duel ? " · ⚔ 비무 중" : "");
  const _loc = locationById(S.locationId);
  if (S.wilderness) {
    const info = terrainAtWorld(S.wilderness.worldX, S.wilderness.worldZ);
    $("zone").textContent = `🧭 야외 · ${info.regionName} ${TERRAIN_NAME[info.terrain]} (고도 ${elevationText(info.elevation)})` +
      (S.horse.mounted ? " · 🐎 기마" : S.horse.rented ? " · 말 보유" : " · 도보");
  } else {
    // 구역 표시: 레이아웃 zones에서 현재 구역명을 찾는다 (시전/홍등가/운하 등)
    const layout = hubLayoutOf(S.locationId);
    const zone = layout && (layout.zones || []).find((zn) =>
      p.pos.x >= zn.minX && p.pos.x <= zn.maxX && p.pos.z >= zn.minZ && p.pos.z <= zn.maxZ);
    S.currentZone = zone || null;
    $("zone").textContent = (_loc ? _loc.name : "") +
      (zone ? ` · ${zone.name}` : inAlley(p.pos.x, p.pos.z) ? " · 뒷골목" : "") + // 장소명만 표시 (구역 성격은 분위기로)
      (S.horse.mounted ? " · 🐎 기마" : "");
  }
  updateCompass();
  $("rumorCount").textContent = S.npcs.filter((n) => n.memories.length > 0).length;
  $("gold").textContent = p.gold;
  $("disguiseState").textContent = p.disguised ? "· 🥷 위장 중" : "";
  const status = [];
  if (p.meditating) status.push("🧘 운기조식 중 (체력·내공 빠른 회복, 무방비)");
  if (isSatiated()) status.push("🍚 포만감 (최대 체력 +20)");
  if (isDrunk()) status.push("🍶 취기 (이동 흔들림·헛침)");
  if (isRestBuffed())
    status.push(`😴 숙면 (피로 누적 -${Math.round((1 - SLEEP_BUFF.fatigueScale) * 100)}%·내공 회복 +${Math.round((SLEEP_BUFF.qiRegenMult - 1) * 100)}%, ${Math.max(1, Math.ceil((p.restBuffUntil - S.gameMin) / 60))}시간 남음)`);
  else if (isPlayerFatigued())
    status.push(`🥱 피로 ${Math.round(p.fatigue)}/${FATIGUE.max} (체력·내공 상한 ${fatigueCapPct()}% — 객잔·숙소에서 숙면)`);
  const horseLine = horseHudLine(); // 소유 말 상태 (horse.js)
  if (horseLine) status.push(horseLine);
  if (S.gameMin < (p.weaponBuffUntil || 0))
    status.push(`⚒ 검 벼림 (공격력 +10, ${Math.ceil((p.weaponBuffUntil - S.gameMin) / 60)}시간 남음)`);
  const _bless = activeBlessing(S.courtyard, S.gameMin); // 거점 기원 사당의 당일 기원 버프
  if (_bless) status.push(`🕯 ${_bless.name} (${_bless.desc.replace("오늘 ", "")})`);
  $("statusLine").textContent = status.join(" · ");
  // 퀘스트 표시는 이 트래커 한 곳뿐: 주이야기 1줄 + 의뢰 최대 2줄, 나머지는 건수만.
  // 2026-12-31 개편: 접힘 상태는 1줄 칩(#questText ellipsis), 누르면 전체 문구가 펼쳐진다.
  const q = [storyHudLine()].filter(Boolean);
  if (S.quests.bandit_hunt) q.push("📜 도적 토벌: 행패 도적 처치");
  if (S.quests.delivery) q.push(`📦 보따리 배달 → 도박장 사파 왈패${S.quests.delivery.opened ? " (열어봄!)" : ""}`);
  const cityLine = cityQuestHudLine();
  if (cityLine) q.push(cityLine);
  const shown = q.slice(0, 3);
  if (q.length > 3) shown.push(`…외 ${q.length - 3}건`);
  const questText = $("questText"), questLine = $("questLine");
  if (questText) questText.textContent = shown.join("\n");
  else if (questLine) questLine.textContent = shown.join("\n");
  if (questLine) questLine.style.display = shown.length ? "" : "none";
  updateQuestPanel();
}

