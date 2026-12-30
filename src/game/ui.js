// ui.js — 토스트/HUD/나침반
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { FACTION_START, fmtClock, inAlley, titleFor } from "./rules.js?v=202612310800";
import { $ } from "./dom.js?v=202612310800";
import { GAME_MIN_PER_METER, hubLayoutOf, nearestHubs, terrainAtWorld } from "./data.js?v=202612310800";
import { M, S, effMaxHp, isDrunk, isSatiated } from "./state.js?v=202612310800";
import { HUB_COLOR, fmtHours, locationById, playerWorldPos } from "./map.js?v=202612310800";
import { camYaw } from "./input.js?v=202612310800";
import { toggleQuestPanel, updateQuestPanel, useInventoryItem } from "./actions.js?v=202612310800";
import { inventoryEntries } from "./economy.js?v=202612310800";
import { DIRECTION_EFFECT_TEXT, DIRECTION_NAMES, MAX_ACTIVE_ARTS, SECT_STAGE_NAMES, TABOO_NAMES, activeArtIds, bonusText, currentBonuses, currentTechniquePlan, isActiveArt, martialArtDefs, martialState, replaceActive, setFocus, stageName, stageOf, tabooTraceStage, toggleActive, xpToNextStage } from "./martial.js?v=202612310800";
import { TERRAIN_NAME } from "./wilderness.js?v=202612310800";
import { cityQuestHudLine } from "./quests.js?v=202612310800";
import { affiliationLine, currentSect, rankName } from "./sects.js?v=202612310800";
import { getAudioSettings, setVolume, toggleMute, unlockAudio } from "./audio.js?v=202612310800";
import { weatherHudLine } from "./weather.js?v=202612310800";
import { magyoLine } from "./magyo.js?v=202612310800";
import { bountyPosterLine, bountyState, bountyTier } from "./crime.js?v=202612310800";
import { horseHudLine } from "./horse.js?v=202612310800";
import { storyHudLine } from "./story.js?v=202612310800";
import { toggleArmed } from "./armed.js?v=202612310800";
import { getDisplaySettings, nearbyHubGuideVisible, toggleNearbyHubGuide } from "./display.js?v=202612310800";
import { activeBlessing } from "./courtyard-rules.js?v=202612310800";
import { AXIS_KEYS, AXIS_LABELS, computePlayerFiveAxes, lightnessJumpProfile, overallScoreFromAxes, realmFromScore } from "./realm.js?v=202612310800";

// ---------- 토스트/HUD ----------
export let toastTimer = 0;
// 트래커를 누르면 포기/보따리 버튼 열이 열린다 (상시 패널 제거)
$("questLine").addEventListener("click", () => toggleQuestPanel());
export function toast(msg, ms = 2600) {
  const el = $("toast"); el.textContent = msg; el.style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.opacity = 0, ms);
}
// 코어 geography.ts compassRelativeAngle/compassBarRatio/edgeMarkerRatio 미러
export const normalizeAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a <= -Math.PI) a += Math.PI * 2; return a; };
export const compassRelativeAngle = (bearing, yaw) => normalizeAngle((Math.PI - bearing) - (-yaw)); // 0=전방, +=오른쪽
// 나침반 반시야각 ±108°: 정북을 봐도 동·서가 바 양쪽에 보인다 (코어 COMPASS_HALF_FOV 미러)
export const COMPASS_HALF_FOV = Math.PI * 0.6;
export const COMPASS_TICKS = [
  ["북", 0, true], ["북동", Math.PI / 4, false], ["동", Math.PI / 2, true],
  ["동남", Math.PI * 3 / 4, false], ["남", Math.PI, true],
  ["남서", -Math.PI * 3 / 4, false], ["서", -Math.PI / 2, true],
  ["서북", -Math.PI / 4, false],
];
export const compassHeading = (yaw) => { const h = (-yaw) % (Math.PI * 2); return h < 0 ? h + Math.PI * 2 : h; };
export const compassPointName = (heading) =>
  COMPASS_TICKS[Math.round(compassHeading(-heading) / (Math.PI / 4)) % 8][0];
export const compassBarRatio = (rel, halfFov = COMPASS_HALF_FOV) => Math.abs(rel) > halfFov ? null : rel / halfFov;
export const edgeMarkerRatio = (rel) => {
  const sx = Math.sin(rel), sy = -Math.cos(rel), m = Math.max(Math.abs(sx), Math.abs(sy)) || 1;
  return { x: sx / m, y: sy / m };
};
export const fmtDist = (m) => m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;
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
        .map((h) => ({ ...h, loc: locationById(h.id), rel: compassRelativeAngle(h.bearing, camYaw) }))
    : [];
  // 나침반 바: 8방위 눈금(동서남북 굵게, 북은 붉게) + 거점 마커.
  // 거점 안팎 모두 항상 보인다. ±108°라 어느 방향을 봐도 방위를 읽을 수 있다.
  const bar = $("compassMarkers");
  let barHtml = "";
  const heading = compassHeading(camYaw); // 카메라 전방 방위 (북=0, 시계방향)
  for (const [label, ang, cardinal] of COMPASS_TICKS) {
    const ratio = compassBarRatio(normalizeAngle(ang - heading));
    if (ratio !== null)
      barHtml += `<span class="compassTick${cardinal ? " cardinal" : ""}${label === "북" ? " north" : ""}" ` +
        `style="left:${50 + ratio * 48}%">${label}</span>`;
  }
  const headingEl = $("compassHeading");
  if (headingEl)
    headingEl.textContent = `🧭 ${compassPointName(heading)} ${Math.round(heading * 180 / Math.PI)}°`;
  near.forEach((h, i) => {
    const ratio = compassBarRatio(h.rel);
    if (ratio === null) return;
    const color = HUB_COLOR[h.loc ? h.loc.faction : "neutral"];
    barHtml += `<span class="compassMarker" style="left:${50 + ratio * 48}%;color:${color}">` +
      `${i === 0 ? "◆" : "●"}${i === 0 ? " " + h.name : ""}</span>`;
  });
  bar.innerHTML = barHtml;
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
          `👉 ${hint.name} ${Math.round(Math.hypot(dx, dz))}m`, "#ffd75e");
    } else if (hint) M.directionHint = null;
  } else {
    near.forEach((h, i) => {
      const walkH = Math.round(h.dist * GAME_MIN_PER_METER.walk / 60);
      const label = i === 0 ? `${h.name} ${fmtDist(h.dist)} · 도보 ${fmtHours(walkH)}`
        : `${h.name} ${fmtDist(h.dist)}`;
      putEdge(h.rel, label, HUB_COLOR[h.loc ? h.loc.faction : "neutral"]);
    });
  }
  edge.innerHTML = edgeHtml;
  const info = terrainAtWorld(pw.x, pw.z);
  // 거점 안에서는 한 줄만 (구역명은 ☰ 상세 패널). 야외에서만 가까운 거점 안내.
  $("compassInfo").textContent = inHub
    ? `🧭 ${info.regionName}`
    : `🧭 ${info.regionName} ${TERRAIN_NAME[info.terrain]}${S.horse.mounted ? " · 🐎" : ""}` +
      (near.length ? `\n${near.slice(0, 3).map((h) => `${h.name} ${fmtDist(h.dist)}`).join(" · ")}` : "");
}
let detailBound = false;
let inventoryKey = "";
/** 소지 목록 렌더 (바뀔 때만 다시 그림). 소모품은 사용 버튼이 붙는다. */
export function updateInventoryPanel() {
  const list = $("inventoryList");
  if (!list) return;
  const entries = inventoryEntries();
  const key = entries.map((e) => `${e.def.id}:${e.count}`).join(",");
  if (key === inventoryKey) return;
  inventoryKey = key;
  list.innerHTML = "";
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.textContent = "비어 있다. 상점·약방·잡화점에서 물건을 사거나 의뢰 보상으로 얻자.";
    list.appendChild(empty);
    return;
  }
  for (const { def, count } of entries) {
    const row = document.createElement("div");
    row.className = "invRow";
    const name = document.createElement("span");
    name.className = "invName";
    name.textContent = `${def.icon} ${def.name} ×${count}`;
    name.title = def.desc;
    row.appendChild(name);
    if (def.effect) {
      const btn = document.createElement("button");
      btn.className = "invUseBtn";
      btn.textContent = def.effect.throwDamage ? "던지기" : def.effect.manual ? "읽기" : "사용";
      btn.addEventListener("click", () => useInventoryItem(def.id));
      row.appendChild(btn);
    }
    list.appendChild(row);
  }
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
    ` · 공격력 ${30 + b.attack} · 경공 에너지 상한 ${100 + b.maxEnergy}` +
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
    fill.style.background = `linear-gradient(90deg, ${ov.hex}77, ${ov.hex})`;
    fill.style.boxShadow = `0 0 8px ${ov.hex}88`;
  }
  const hintEl = $("realmHintLine");
  if (hintEl) hintEl.textContent = ov.nextTitle ? `다음 보상: ${ov.nextHint}` : ov.nextHint;
  const jumpEl = $("realmJumpLine");
  if (jumpEl)
    jumpEl.textContent = `경공 도약: 정점 ${jump.maxReachableHeight.toFixed(2)}m · 수평 ${jump.maxReachableGap.toFixed(2)}m` +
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
          if (open) detailOpenedAt = performance.now();
          else { pendingReplaceId = null; martialKey = ""; }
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
    const muteBtn = $("btnMute");
    if (muteBtn && muteBtn.addEventListener)
      muteBtn.addEventListener("click", () => {
        unlockAudio();
        toast(toggleMute() ? "🔇 소리를 껐다 (N)" : "🔊 소리를 켰다 (N)", 1600);
      });
    const vol = $("audioVolume");
    if (vol && vol.addEventListener)
      vol.addEventListener("input", () => { unlockAudio(); setVolume(Number(vol.value) / 100); });
    const guideBtn = $("btnHubGuide"); // 인근 거점 안내 온오프 (세이브에 유지)
    if (guideBtn && guideBtn.addEventListener)
      guideBtn.addEventListener("click", () => {
        const on = toggleNearbyHubGuide();
        M.compassLastAt = -1e9; // 다음 HUD 갱신에서 바로 반영
        toast(on ? "🧭 인근 거점 안내를 켰다" : "🧭 인근 거점 안내를 껐다", 1600);
      });
  }
  updateInventoryPanel();
  updateMartialPanel();
  const muteBtn = $("btnMute"); // 음소거 상태 표시 동기화
  if (muteBtn) {
    const label = getAudioSettings().muted ? "🔇" : "🔊";
    if (muteBtn.textContent !== label) muteBtn.textContent = label;
  }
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
  const armedBtn = $("btnArmed"); // 무장 버튼: 현재 상태 + 누르면 할 일
  if (armedBtn) {
    const label = p.armed ? "⚔ 무장중\n눌러 해제" : "🕊 비무장\n눌러 무장";
    if (armedBtn.textContent !== label) armedBtn.textContent = label;
    armedBtn.style.background = p.armed ? "rgba(160,50,35,.9)" : "";
    armedBtn.style.borderColor = p.armed ? "rgba(255,180,150,.95)" : "";
  }
  const techBtn = $("btnTech"); // 초식 버튼: 무공·쿨다운·내공·무장 상태
  if (techBtn) {
    const plan = currentTechniquePlan(p.armed);
    let label, ready = false;
    if (!plan) label = "초식\n운용 없음";
    else if ((p.techniqueCd || 0) > 0)
      label = `초식\n${p.techniqueCd.toFixed(1)}초`;
    else if (plan.requiresWeapon && !p.armed) label = "초식\n무장 필요";
    else if (p.energy < plan.cost) label = "초식\n내공 부족";
    else {
      label = `초식\n${plan.artName.slice(0, 5)}`;
      ready = true;
    }
    if (techBtn.textContent !== label) techBtn.textContent = label;
    techBtn.title = plan
      ? `초식 (G): ${plan.artName} · ${DIRECTION_NAMES[plan.direction]} · 내공 ${plan.cost} · 쿨다운 ${plan.cooldown.toFixed(1)}초`
      : "초식 (G): 운용 중인 무공이 필요하다";
    techBtn.style.background = ready ? "rgba(120,85,20,.88)" : "";
    techBtn.style.opacity = ready ? "1" : "0.78";
  }
  const alertChip = $("alertChip"); // 문파 경계 단계는 상시 칩으로만 알린다
  if (alertChip) {
    const stage = (!S.wilderness && S.sectAlert) ? S.sectAlert.stage : 0;
    alertChip.style.display = stage > 0 ? "" : "none";
    alertChip.textContent = stage === 3 ? "⚔ 적대!" : stage === 2 ? "⚠ 경고" : "👁 경계";
  }
  $("clockLine").textContent = `${fmtClock(S.gameMin)} · ${weatherHudLine()} · ${S.timeScale}배속`;
  $("hpNum").textContent = `${Math.ceil(p.hp)}/${effMaxHp()}`;
  $("hpFill").style.width = Math.max(0, p.hp / effMaxHp() * 100) + "%";
  $("enFill").style.width = Math.max(0, Math.min(100, p.energy / (p.maxEnergy || 100) * 100)) + "%";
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
    $("zone").textContent = `🧭 야외 · ${info.regionName} ${TERRAIN_NAME[info.terrain]} (고도 ${info.elevation}m)` +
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
  if (p.meditating) status.push("🧘 운기조식 중 (체력 빠른 회복, 무방비)");
  if (isSatiated()) status.push("🍚 포만감 (최대 체력 +20)");
  if (isDrunk()) status.push("🍶 취기 (이동 흔들림·헛침)");
  const horseLine = horseHudLine(); // 소유 말 상태 (horse.js)
  if (horseLine) status.push(horseLine);
  if (S.gameMin < (p.weaponBuffUntil || 0))
    status.push(`⚒ 검 벼림 (공격력 +10, ${Math.ceil((p.weaponBuffUntil - S.gameMin) / 60)}시간 남음)`);
  const _bless = activeBlessing(S.courtyard, S.gameMin); // 거점 기원 사당의 당일 기원 버프
  if (_bless) status.push(`🕯 ${_bless.name} (${_bless.desc.replace("오늘 ", "")})`);
  $("statusLine").textContent = status.join(" · ");
  // 퀘스트 표시는 이 트래커 한 곳뿐: 주이야기 1줄 + 의뢰 최대 2줄, 나머지는 건수만.
  const q = [storyHudLine()];
  if (S.quests.bandit_hunt) q.push("📜 도적 토벌: 행패 도적 처치");
  if (S.quests.delivery) q.push(`📦 보따리 배달 → 도박장 사파 왈패${S.quests.delivery.opened ? " (열어봄!)" : ""}`);
  const cityLine = cityQuestHudLine();
  if (cityLine) q.push(cityLine);
  const shown = q.slice(0, 3);
  if (q.length > 3) shown.push(`…외 ${q.length - 3}건`);
  $("questLine").textContent = shown.join("\n") + " ▾";
  updateQuestPanel();
}

