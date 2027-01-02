// map.js — 월드맵·지도 UI
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { GAME_MIN_PER_DAY } from "./rules.js";
import { GEOGRAPHY, WORLD_LOCATIONS, WORLD_ROUTES, hubGeo, hubWorldPos, lonLatFromWorld, portAtHub, terrainAt } from "./data.js";
import { elevationText, formatLi, haversineKm, kmToLi, travelTimePhrase } from "./distance.js";
import { M, S } from "./state.js";
import { $ } from "./dom.js";
import { toast } from "./ui.js";
import { updateTraces } from "./systems.js";
import { effectiveFactionOf, frontline as frontlineState, frontStatusLine, isFrontHub, updateFrontline } from "./frontline.js";
import { MAP_LABEL_HEIGHT, MAP_LABEL_TOP, mapLabelCandidateOffsets, mapNearestNodeHit } from "./map-label-core.js";
import { safeAdvanceAmount } from "./time-scale.js";

// ---------- 월드맵·빠른 이동 (Phase 3 1차, 코어 worldmap.ts 미러) ----------
export const locationById = (id) => WORLD_LOCATIONS.find((l) => l.id === id);
export function routesFrom(id) {
  const out = [];
  for (const r of WORLD_ROUTES) {
    if (r.from === id) out.push({ to: r.to, hours: r.hours });
    else if (r.to === id) out.push({ to: r.from, hours: r.hours });
  }
  return out;
}
export function findRoute(fromId, toId) { // 다익스트라 (코어 미러)
  if (!locationById(fromId) || !locationById(toId)) return null;
  if (fromId === toId) return { path: [fromId], hours: 0 };
  const dist = new Map([[fromId, 0]]), prev = new Map(), done = new Set();
  for (;;) {
    let cur = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; cur = id; }
    if (cur === null) return null;
    if (cur === toId) break;
    done.add(cur);
    for (const e of routesFrom(cur)) {
      const nd = best + e.hours;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, cur); }
    }
  }
  const path = [toId];
  while (path[0] !== fromId) path.unshift(prev.get(path[0]));
  return { path, hours: dist.get(toId) };
}
export const travelEventChance = (hours) => Math.min(0.75, 0.18 + hours / 240); // 코어 동일
export function rollTravelEvent(hours) {
  const rand = Math.random();
  if (rand >= travelEventChance(hours)) return null;
  const t = rand / travelEventChance(hours);
  return t < 0.4 ? "ambush" : t < 0.75 ? "toll" : "injured";
}
export const fmtHours = (h) => h < 24 ? `${h}시간` : `${Math.floor(h / 24)}일 ${h % 24}시간`;
export const FACTION_NAME = { jeongpa: "정파", sapa: "사파", magyo: "마교", blood: "혈교", neutral: "중립", seoe: "세외" };
export const KIND_NAME = { village: "마을", sect: "문파", magyo: "마교 본산", sapa: "사파 지역", city: "도시", seoe: "세외", border: "접경 거점" };
export let mapSelectedId = null;
let lastMapNodeHits = []; // 마지막 렌더의 노드·라벨 위치 (탭 판정용)
/** 지도 탭 지점(px)에서 가장 가까운 노드를 선택한다. 선택했으면 true. */
export function selectMapNodeAt(px, py) {
  const hit = mapNearestNodeHit(lastMapNodeHits, px, py);
  if (!hit) return false;
  selectMapLocation(hit.id);
  return true;
}
export function nearTravelPoint() {
  const loc = locationById(S.locationId);
  if (!loc) return false;
  const tp = loc.travelPoint, p = S.player;
  return Math.hypot(tp.x - p.pos.x, tp.z - p.pos.z) <= 7.5;
}
export function playerWorldPos() { // 현재 월드 좌표 (야외면 실좌표, 거점이면 거점 좌표)
  if (S.wilderness) return { x: S.wilderness.worldX, z: S.wilderness.worldZ };
  return hubWorldPos(S.locationId) || { x: 0, z: 0 };
}
// ---------- 지도 (2026-12-27 가독성 개선: 확대/이동·라벨 단계·겹침 회피) ----------
// 코어 geography.ts mapLabelTier/mapLabelVisible 미러.
export const mapLabelTier = (kind) =>
  (kind === "city" || kind === "magyo" || kind === "seoe" || kind === "village" ||
   kind === "border") ? 0
  : kind === "sect" ? 1 : 2;
export const mapLabelMaxTier = (zoom) => zoom < 1.35 ? 0 : zoom < 2.3 ? 1 : 2;
export const mapLabelVisible = (kind, zoom, isCurrent = false, isSelected = false) =>
  isCurrent || isSelected || mapLabelTier(kind) <= mapLabelMaxTier(zoom);
export const HUB_ICON = { city: "城", sect: "派", sapa: "邪", magyo: "魔", seoe: "外", village: "村", border: "境" };
export const HUB_COLOR = { jeongpa: "#7ab5d6", sapa: "#c07ac0", magyo: "#e05a44", blood: "#d01c3c", seoe: "#6ad6a8", neutral: "#e8c86a" };
// 혈교 노드 색: index.html 보호 파일을 건드리지 않고 노드 점 인라인 스타일로 진홍색을 쓴다.
export const BLOOD_DOT = { icon: "血", bg: "#d01c3c", color: "#fff" };
// 지도 평면 좌표: 경도/위도를 그대로 쓴다 (x=lon, y=-lat). 거점 실제 위치 관계 유지.
export const mapCoordOf = (loc) => { const g = hubGeo(loc.id); return { x: g.lon, y: -g.lat }; };
export const mapView = { cx: 105, cy: -34, zoom: 1 }; // 중심(경도, -위도), 줌 배율
export function mapScale() { // px per degree at zoom 1 = 전체(경도 78~124, 위도 19~50)가 들어가는 크기
  const box = $("mapBox");
  const w = box.clientWidth || 800, h = box.clientHeight || 420;
  return Math.min(w / 48, h / 33) * mapView.zoom;
}
export function mapProject(x, y) {
  const box = $("mapBox"), sc = mapScale();
  return { px: (box.clientWidth || 800) / 2 + (x - mapView.cx) * sc,
           py: (box.clientHeight || 420) / 2 + (y - mapView.cy) * sc };
}
export function mapUnproject(px, py) {
  const box = $("mapBox"), sc = mapScale();
  return { x: mapView.cx + (px - (box.clientWidth || 800) / 2) / sc,
           y: mapView.cy + (py - (box.clientHeight || 420) / 2) / sc };
}
export function clampMapView() {
  mapView.zoom = Math.max(0.8, Math.min(7, mapView.zoom));
  mapView.cx = Math.max(76, Math.min(126, mapView.cx));
  mapView.cy = Math.max(-52, Math.min(-17, mapView.cy));
}

// 진행 중 의뢰의 수주 거점/목적 거점 (S.cityQuests 직접 읽기 — 순환 import 회피)
export function questHubMarks() {
  const marks = new Map(); // hubId -> [{title, giverName, kind}]
  const push = (hubId, m) => { if (!hubId) return;
    if (!marks.has(hubId)) marks.set(hubId, []); marks.get(hubId).push(m); };
  for (const prog of Object.values(S.cityQuests || {})) {
    if (prog.state !== "active" || !prog.def) continue;
    const def = prog.def;
    push(def.originHubId, { title: def.title, giverName: def.giverName, kind: "origin" });
    const st = def.stages && def.stages[prog.stage];
    if (st && st.hubId && st.hubId !== def.originHubId)
      push(st.hubId, { title: def.title, giverName: def.giverName, kind: "target" });
    else if (def.destHubId && def.destHubId !== def.originHubId)
      push(def.destHubId, { title: def.title, giverName: def.giverName, kind: "target" });
  }
  // ★ 주이야기 목적지 (절차 의뢰 📜와 구분). 1막 단계와 2막 갈래 거점은 story.js 미러.
  const storyHubByStage = ["inn_village", "luoyang", "kaifeng", "kaifeng", "kaifeng", "kaifeng"];
  const storyStage = S.story && typeof S.story.stage === "number" ? S.story.stage : 0;
  if (storyStage < storyHubByStage.length)
    push(storyHubByStage[storyStage],
      { title: "주이야기 1막 「청운패」", giverName: "설연화·구무진·적소천", kind: "story" });
  else if (S.story && (S.story.act2Stage || 0) >= 4 &&
      (S.story.act3Stage || 0) < 5) {
    // 3막: 소집자는 2막 시작 인물(홈 거점), 시작 뒤에는 개봉 집결
    const home3 = { seol: "inn_village", gu: "luoyang", jeok: "kaifeng" };
    const ally3 = { orthodox: "seol", sapa: "gu", magyo: "jeok", independent: null }[S.story.branch];
    const route3 = S.story.disposition === "betray" ? "pursuit" : S.story.branch;
    const start3 = route3 === "pursuit" ? (ally3 || "seol")
      : { orthodox: "seol", sapa: "gu", magyo: "jeok", independent: "seol" }[route3];
    const hub3 = (S.story.act3Stage || 0) === 0 ? home3[start3] : "kaifeng";
    if (hub3) push(hub3,
      { title: "주이야기 3막 「강호의 판」", giverName: "설연화·구무진·적소천", kind: "story" });
  }
  else if (S.story && (S.story.act2Stage || 0) < 4) {
    const home = { seol: "inn_village", gu: "luoyang", jeok: "kaifeng" };
    const ally = { orthodox: "seol", sapa: "gu", magyo: "jeok", independent: null }[S.story.branch];
    const route = S.story.disposition === "betray" ? "pursuit" : S.story.branch;
    const startChar = route === "pursuit" ? (ally || "seol")
      : { orthodox: "seol", sapa: "gu", magyo: "jeok", independent: "seol" }[route];
    const clueChar = route === "sapa" ? "seol"
      : route === "pursuit" && startChar === "gu" ? "seol" : "gu";
    const act2Stage = S.story.act2Stage || 0;
    const hub = act2Stage === 0 ? home[startChar]
      : act2Stage === 1 ? home[clueChar] : "kaifeng";
    const title = { orthodox: "맹주령 공개", sapa: "암시장 장부", magyo: "서열 회복",
      independent: "패의 주인", pursuit: "추적" }[route];
    if (hub && title) push(hub,
      { title: `주이야기 2막 「${title}」`, giverName: "설연화·구무진·적소천", kind: "story" });
  }
  if (S.quests.bandit_hunt) push("inn_village", { title: "도적 토벌", giverName: "점소이", kind: "origin" });
  if (S.quests.delivery) push("inn_village", { title: "보따리 배달", giverName: "상인", kind: "origin" });
  return marks;
}
export function renderMap() {
  if (!S.mapOpen) return;
  clampMapView();
  const box = $("mapBox"), svg = $("mapSvg");
  const W = box.clientWidth || 800, H = box.clientHeight || 420;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const line = (pts, stroke, width, dash) => `<polyline fill="none" stroke="${stroke}" stroke-width="${width}"` +
    (dash ? ` stroke-dasharray="${dash}"` : "") + ` points="` +
    pts.map(([lon, lat]) => { const p = mapProject(lon, -lat); return `${p.px.toFixed(1)},${p.py.toFixed(1)}`; }).join(" ") + `"/>`;
  // 2026-12-29 지도 시각 개선: 수묵 담채 강호지도 — 지역 음영은 가장자리를
  // 흐리게 번지게 하고, 강은 번짐(글로우)+본줄 2겹 둥근 선, 산맥은 점묵
  // (둥근 점선), 관도는 가는 먹선으로 그린다.
  let svgHtml = `<defs>` +
    `<filter id="mapInkWash" x="-12%" y="-12%" width="124%" height="124%">` +
    `<feGaussianBlur stdDeviation="7"/></filter>` +
    `<filter id="mapInkGlow" x="-15%" y="-15%" width="130%" height="130%">` +
    `<feGaussianBlur stdDeviation="2.4"/></filter></defs>`;
  let wash = "", roads = "", riversGlow = "", riversCore = "", boatWays = "", ranges = "";
  for (const r of GEOGRAPHY.regions) { // 지역 음영 (수묵 담채)
    const pts = r.polygon.map(([lon, lat]) => { const p = mapProject(lon, -lat); return `${p.px.toFixed(1)},${p.py.toFixed(1)}`; }).join(" ");
    const fill = { water: "rgba(86,150,190,.34)", desert: "rgba(214,188,134,.30)", snow: "rgba(228,240,250,.32)",
      jungle: "rgba(54,124,74,.34)", mountain: "rgba(156,136,104,.26)", plain: "rgba(190,200,130,.16)" }[r.terrain] || "rgba(170,170,140,.2)";
    wash += `<polygon points="${pts}" fill="${fill}"/>`;
  }
  // 강: 실제 폭 데이터에 비례한 번짐 줄 + 본줄 (둥근 끝·이음). 항행 가능한 강에는
  // 점선 뱃길 표시를 얹어 육로(관도)와 물길을 한눈에 구분한다 (2026-12-29 Phase 2).
  for (const river of GEOGRAPHY.rivers) {
    riversGlow += line(river.points, "rgba(120,186,230,.34)", Math.max(5, river.widthMeters / 9));
    riversCore += line(river.points, "rgba(206,236,252,.86)", Math.max(1.5, river.widthMeters / 34));
    if (river.navigable) boatWays += line(river.points, "rgba(186,232,255,.95)", 2.6, "1 7");
  }
  for (const range of GEOGRAPHY.mountainRanges)
    ranges += line(range.points, "rgba(226,208,178,.42)", 2.6, "0.5 6.5");
  for (const r of WORLD_ROUTES) {
    const a = locationById(r.from), b = locationById(r.to);
    if (!a || !b) continue;
    const ca = mapCoordOf(a), cb = mapCoordOf(b);
    const pa = mapProject(ca.x, ca.y), pb = mapProject(cb.x, cb.y);
    roads += `<line x1="${pa.px.toFixed(1)}" y1="${pa.py.toFixed(1)}" x2="${pb.px.toFixed(1)}" y2="${pb.py.toFixed(1)}" ` +
      `stroke="rgba(245,234,210,.24)" stroke-width="1" stroke-linecap="round"/>`;
  }
  svgHtml += `<g filter="url(#mapInkWash)">${wash}</g>` +
    `<g stroke-linecap="round" stroke-linejoin="round">${roads}</g>` +
    `<g filter="url(#mapInkGlow)" stroke-linecap="round" stroke-linejoin="round">${riversGlow}</g>` +
    `<g stroke-linecap="round" stroke-linejoin="round">${riversCore}${ranges}</g>` +
    `<g stroke-linecap="round" stroke-linejoin="round">${boatWays}</g>`;
  svg.innerHTML = svgHtml;
  // 거점 노드 + 라벨 단계/겹침 회피 (2026-12-29 Phase 2 · Unit 6 개정)
  // 1) 모든 노드의 아이콘(점 22px + 나루터 배지)과 퀘스트 표식을 먼저 점유 상자로 잡고,
  // 2) 우선순위(현재 위치 → 선택 → 주이야기/의뢰 목적지 → 도시/마교/세외/접경/마을 → 문파 → 사파)
  //    순으로 라벨 자리를 찾는다. 자리가 없으면 라벨을 숨기고(줌인하면 다시 보임),
  //    z-index도 우선순위대로 줘서 다른 노드의 아이콘이 라벨 글자 위에 얹히지 않게 한다.
  const nodes = $("mapNodes");
  const qMarks = questHubMarks();
  const KIND_RANK = { city: 0, magyo: 1, seoe: 2, border: 3, village: 4, sect: 5, sapa: 6 };
  const items = WORLD_LOCATIONS.map((loc) => {
    const c = mapCoordOf(loc), p = mapProject(c.x, c.y);
    const isCurrent = !S.wilderness && loc.id === S.locationId;
    const isSelected = loc.id === mapSelectedId;
    const qm = qMarks.get(loc.id) || [];
    const storyMark = qm.some((m) => m.kind === "story");
    const questMark = qm.filter((m) => m.kind !== "story");
    const priority = isCurrent ? 0 : isSelected ? 1
      : storyMark ? 2 : questMark.length ? 3 : 10 + (KIND_RANK[loc.kind] ?? 7);
    return { loc, px: p.px, py: p.py, isCurrent, isSelected, qm, storyMark, questMark, priority,
      port: portAtHub(loc.id) || null,
      wantLabel: mapLabelVisible(loc.kind, mapView.zoom, isCurrent, isSelected) };
  }).sort((a, b) => a.priority - b.priority || a.loc.id.localeCompare(b.loc.id));
  const placed = []; // 점유 박스 {x1,y1,x2,y2}
  const hits = (q) => placed.some((r) => q.x1 < r.x2 && q.x2 > r.x1 && q.y1 < r.y2 && q.y2 > r.y1);
  const visible = items.filter((it) => !(it.px < -70 || it.px > W + 70 || it.py < -50 || it.py > H + 50));
  for (const it of visible) { // 아이콘·목적지 표식은 라벨보다 먼저 자리를 차지한다
    placed.push({ x1: it.px - 14, y1: it.py - 14, x2: it.px + 14, y2: it.py + 14 });
    if (it.qm.length) placed.push({ x1: it.px + 8, y1: it.py - 24, x2: it.px + 42 + (it.questMark.length > 1 || (it.storyMark && it.questMark.length) ? 16 : 0), y2: it.py + 2 });
    if (it.port) placed.push({ x1: it.px - 24, y1: it.py + 2, x2: it.px - 4, y2: it.py + 20 });
  }
  // 라벨 후보는 노드 가까이(상자 가장자리 28px 이내)만 허용한다
  // (map-label-core.js). 먼 자리로 떼어 놓으면 다른 거점처럼 읽혀
  // 방향을 오해하므로, 가까운 자리가 없으면 라벨을 숨긴다.
  for (const it of visible) {
    it.labelOffset = null; it.labelBox = null;
    if (!it.wantLabel) continue;
    // 점이 지도 상자 밖으로 나간 노드의 라벨은 안쪽으로 끌어오지 않는다
    if (it.px < 4 || it.px > W - 4 || it.py < 4 || it.py > H - 4) continue;
    const lw = it.loc.name.length * 14 + 18, half = lw / 2;
    for (const [ox, oy] of mapLabelCandidateOffsets(lw)) {
      const cx = it.px + ox, cy = it.py + MAP_LABEL_TOP + oy;
      const q = { x1: cx - half, y1: cy - MAP_LABEL_HEIGHT / 2, x2: cx + half, y2: cy + MAP_LABEL_HEIGHT / 2 };
      if (q.x1 < 2 || q.x2 > W - 2 || q.y1 < 2 || q.y2 > H - 2) continue; // 지도 밖으로 잘리지 않게
      if (hits(q)) continue;
      placed.push(q); it.labelOffset = [ox, oy]; it.labelBox = q; break;
    }
  }
  lastMapNodeHits = visible.map((it) => ({ id: it.loc.id, px: it.px, py: it.py, labelBox: it.labelBox }));
  nodes.innerHTML = "";
  for (const it of visible) {
    const b = document.createElement("button");
    b.className = `mapNode ${effectiveFactionOf(it.loc)} ${it.loc.kind}` + // 접경은 장악 진영 색
      (it.isCurrent ? " current" : "") + (it.isSelected ? " selected" : "") +
      (it.labelOffset ? "" : " labelHidden");
    b.dataset.id = it.loc.id;
    b.style.left = it.px + "px"; b.style.top = it.py + "px";
    // 높은 우선순위 노드의 라벨이 낮은 우선순위 노드의 점 위에 그려지게
    b.style.zIndex = String(it.isSelected ? 60 : it.isCurrent ? 65 : it.storyMark ? 55 :
      it.qm.length ? 52 : 40 - Math.min(it.priority, 25));
    const [ox, oy] = it.labelOffset || [0, 0];
    // 혈교(blood)는 index.html 에 전용 CSS 규칙이 없어(보호 파일·무수정) 점에 진홍색을 직접 입힌다.
    const isBloodNode = effectiveFactionOf(it.loc) === "blood";
    b.innerHTML = `<span class="dot"${isBloodNode ? ` style="background:${BLOOD_DOT.bg};color:${BLOOD_DOT.color}"` : ""}>${isBloodNode ? BLOOD_DOT.icon : (HUB_ICON[it.loc.kind] || "●")}</span>` +
      (it.storyMark ? `<span class="mapQuest" title="주이야기 1막 「청운패」 목적지">★</span>` : "") +
      (it.questMark.length ? `<span class="mapQuest" style="left:${it.storyMark ? 46 : 30}px" title="${it.questMark.map((m) => `${m.title} (${m.giverName})`).join(", ")}">📜${it.questMark.length > 1 ? it.questMark.length : ""}</span>` : "") +
      (it.port ? `<span class="mapPort" title="${it.port.name} — 뱃길 나루터">⛵</span>` : "") +
      `<span class="mapLabel" style="transform:translate(calc(-50% + ${ox}px), ${oy}px)">${it.loc.name}</span>`;
    let nodeDown = false;
    b.addEventListener("pointerdown", () => { nodeDown = true; });
    b.addEventListener("click", (e) => {
      if ((nodeDown || !e.detail) && !M.mapDragMoved)
        selectMapLocation(it.loc.id);
    });
    nodes.appendChild(b);
  }
  const pw = playerWorldPos(), pll = lonLatFromWorld(pw.x, pw.z);
  const pp = mapProject(pll.lon, -pll.lat);
  const pm = $("mapPlayer");
  pm.style.left = pp.px + "px"; pm.style.top = (pp.py - 8) + "px";
  pm.style.display = (pp.px < 0 || pp.px > W || pp.py < 0 || pp.py > H) ? "none" : "";
}
export function mapZoomAt(factor, px, py) { // 커서/핀치 중심 기준 줌
  const box = $("mapBox");
  const cx = px ?? (box.clientWidth || 800) / 2, cy = py ?? (box.clientHeight || 420) / 2;
  const before = mapUnproject(cx, cy);
  mapView.zoom *= factor; clampMapView();
  const after = mapUnproject(cx, cy);
  mapView.cx += before.x - after.x; mapView.cy += before.y - after.y;
  clampMapView(); renderMap();
}
// 전체 보기: 29개 거점의 실제 경도·위도 범위를 여유(2.2도)와 함께 박스에 꼭 맞춘다.
// 예전엔 고정 중심(102, -34.5)·줌 1이라 지도가 한쪽으로 치우치고, 좁은 화면에서는
// 일부 거점이 가장자리에 걸렸다. (2026-12-29 실제 브라우저 지도 점검)
export function mapFitAll() {
  const box = $("mapBox"), W = box.clientWidth || 800, H = box.clientHeight || 420;
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const h of GEOGRAPHY.hubs) {
    minLon = Math.min(minLon, h.lon); maxLon = Math.max(maxLon, h.lon);
    minLat = Math.min(minLat, h.lat); maxLat = Math.max(maxLat, h.lat);
  }
  const pad = 2.2;
  const dLon = (maxLon - minLon) + pad * 2, dLat = (maxLat - minLat) + pad * 2;
  const sc0 = Math.min(W / 48, H / 33); // 줌 1 기준 px/도 (mapScale와 같은 식)
  mapView.cx = (minLon + maxLon) / 2;
  mapView.cy = -(minLat + maxLat) / 2;
  mapView.zoom = Math.min(W / (dLon * sc0), H / (dLat * sc0));
  clampMapView();
  renderMap();
}
export function mapCenterPlayer(zoom) {
  const pw = playerWorldPos(), pll = lonLatFromWorld(pw.x, pw.z);
  mapView.cx = pll.lon; mapView.cy = -pll.lat;
  if (zoom) mapView.zoom = zoom;
  renderMap();
}
export function openMap() { // 지도는 위치 확인용. 이동은 그 방향으로 직접 걸어서 한다.
  if (!S.started) return;
  S.mapOpen = true;
  mapSelectedId = S.locationId;
  $("mapOverlay").style.display = "flex";
  mapCenterPlayer(4.2); // 내 주변부터 읽히게 크게 확대해서 연다 (폰에서 거점 간격 확보)
  selectMapLocation(mapSelectedId);
}
export function closeMap() { S.mapOpen = false; $("mapOverlay").style.display = "none"; }
export function selectMapLocation(id) { // 정보만 보여준다. 이동 버튼은 없다.
  mapSelectedId = id;
  const loc = locationById(id);
  document.querySelectorAll(".mapNode").forEach((n) =>
    n.classList.toggle("selected", n.dataset.id === id));
  const pw = playerWorldPos(), hw = hubWorldPos(id);
  const bearing = Math.atan2(hw.x - pw.x, hw.z - pw.z);
  const dirs = ["남", "남동", "동", "북동", "북", "북서", "서", "남서"]; // bearing atan2(dx,dz): 남=0, 동=90도
  const dirName = dirs[Math.round(((bearing * 180 / Math.PI) + 360) % 360 / 45) % 8];
  const geo = hubGeo(id), ter = terrainAt(geo.lon, geo.lat);
  let html = `<b style="color:#ffd75e">${loc.name}</b> · ${loc.region} · ${FACTION_NAME[effectiveFactionOf(loc)]} ${KIND_NAME[loc.kind]}` +
    (isFrontHub(id) ? `<br>⚔ ${frontStatusLine(frontlineState())}` : "") +
    (S.visited.includes(id) ? " · 방문함" : "") + `<br>${loc.desc}` +
    `<br>지형: ${ter.regionName} · 고도 ${elevationText(ter.elevation)} · 실제 좌표 동경 ${geo.lon}° 북위 ${geo.lat}°`;
  const qmHere = questHubMarks().get(id) || [];
  for (const m of qmHere)
    html += m.kind === "story"
      ? `<br>★ 주이야기 목적지: <b>${m.title}</b> (${m.giverName})`
      : `<br>📜 ${m.kind === "origin" ? "여기서 받은 의뢰" : "의뢰 목적지"}: <b>${m.title}</b> (의뢰인 ${m.giverName})`;
  if (!S.wilderness && id === S.locationId) html += `<br>지금 이곳에 있다. 경계를 걸어 나가면 야외 길이 이어진다.`;
  else {
    // 실제 중국 위경도(하버사인) 기반 거리 — 리(里)와 여정 시간(걸어서/말로).
    const km = haversineKm(lonLatFromWorld(pw.x, pw.z, GEOGRAPHY), geo);
    const li = kmToLi(km);
    html += `<br>여기서 <b>${dirName}쪽</b>으로 <b>${formatLi(km)}</b> — ` +
      `걸어서 ${travelTimePhrase(li)}, 말로 ${travelTimePhrase(li, "horse")}. ` +
      `그 방향으로 직접 걸어가면 닿는다. 역참에서 말을 빌리면 빠르다.`;
  }
  const port = portAtHub(id);
  if (port) {
    const riverName = (GEOGRAPHY.rivers.find((r) => r.id === port.riverId) || {}).name || "물길";
    html += `<br>⛵ <b>나루터</b>: ${port.name} (${riverName} 물가) — 뱃사공에게 말을 걸면 장강·대운하·운하 뱃길로 다른 나루터까지 배를 타고 갈 수 있다.`;
  }
  $("mapInfo").innerHTML = html;
  renderMap();
}
export function advanceGameTime(rawGameMin) { // 이동 중에도 세계는 흐른다
  const gameMin = safeAdvanceAmount(rawGameMin); // NaN 전진은 평판까지 오염시킨다
  S.gameMin += gameMin;
  updateFrontline(); // 시간 점프만큼 접경 전선도 진행한다 (frontline.js)
  updateTraces();
  if (S.revenge && S.revenge.state === "coming" && !S.revenge.warned &&
      S.gameMin >= S.revenge.warnGameMin) {
    S.revenge.warned = true;
    toast("🗞 소문: 원한 맺힌 집안의 형제가 내일쯤 닿는다고 한다…", 4200);
  }
  const p = S.player;
  p.heat = Math.max(0, p.heat - 20 * gameMin / GAME_MIN_PER_DAY);
  const weeks = gameMin / (GAME_MIN_PER_DAY * 7);
  if (p.standing < 0) p.standing = Math.min(0, p.standing + 3 * (p.disguised ? 2 : 1) * weeks);
  else if (p.standing > 0) p.standing = Math.max(0, p.standing - 1 * weeks);
}
