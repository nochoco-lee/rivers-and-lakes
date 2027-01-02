// 항주 도시 레퍼런스 스텁 하네스 (실브라우저 없이 실제 게임 모듈 실행).
// 사용법: node tools/harness-city.mjs
//         HARNESS_NO_FETCH=1 node tools/harness-city.mjs   (에셋/레이아웃 fetch 실패 폴백)
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);

// --- THREE (벤더 UMD) + WebGLRenderer만 스텁 ---
const threeSrc = readFileSync(new URL("src/game/vendor/three.min.js", root), "utf8");
vm.runInThisContext(threeSrc);
globalThis.THREE.WebGLRenderer = class {
  constructor() {
    this.shadowMap = {};
    this.info = { render: { calls: 0, triangles: 0, points: 0, lines: 0 } };
    this.autoClear = true;
    this._pixelRatio = 1;
    this._width = 800; this._height = 600;
    this._renderTarget = null;
    this.renderCalls = 0; this.targetRenders = 0; this.targetSwitches = 0;
    this.targets = new Set();
  }
  setPixelRatio(r) { this._pixelRatio = r; }
  getPixelRatio() { return this._pixelRatio; }
  setSize(w, h) { this._width = w; this._height = h; }
  getSize(target) {
    if (target && typeof target.set === "function") target.set(this._width, this._height);
    return target || { x: this._width, y: this._height };
  }
  setRenderTarget(target) {
    this._renderTarget = target || null;
    this.targetSwitches++;
    if (target) this.targets.add(target);
  }
  getRenderTarget() { return this._renderTarget; }
  clear() {}
  render(scene) {
    this.renderCalls++;
    if (this._renderTarget) { this.targetRenders++; return; }
    let calls = 0, tris = 0;
    scene.traverseVisible((o) => {
      if (o.isMesh) {
        calls++;
        const n = o.isInstancedMesh ? o.count : 1, g = o.geometry;
        const verts = g ? (g.index ? g.index.count
          : (g.attributes && g.attributes.position ? g.attributes.position.count : 0)) : 0;
        tris += Math.floor(verts / 3) * n;
      } else if (o.isPoints || o.isSprite || o.isLine) calls++;
    });
    this.info.render.calls = calls; this.info.render.triangles = tris;
  }
};

// --- DOM 스텁 ---
class El {
  constructor(tag = "div") {
    this.tagName = tag; this.children = []; this.style = {}; this.dataset = {};
    this._listeners = {}; this._text = ""; this.className = "";
    this.width = 300; this.height = 150;
    const classes = new Set();
    this.classList = { add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => { const on = force ?? !classes.has(c);
        if (on) classes.add(c); else classes.delete(c); return on; },
      contains: (c) => classes.has(c) };
  }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  set innerHTML(v) { if (!v) this.children = []; this._html = v; }
  get innerHTML() { return this._html || ""; }
  appendChild(c) { this.children.push(c); c.parent = this; return c; }
  append(...nodes) { for (const n of nodes) this.appendChild(n); }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  dispatch(type) { const e = { preventDefault() {}, target: this, detail: 1 };
    for (const fn of this._listeners[type] || []) fn(e);
    const handler = this[`on${type}`];
    if (handler) handler(e); }
  click() { const e = { preventDefault() {}, target: this, detail: 1 };
    for (const fn of this._listeners.click || []) fn(e);
    if (this.onclick) this.onclick(e); }
  getContext() {
    return { font: "", textAlign: "", fillStyle: "", fillRect() {}, fillText() {},
      clearRect() {}, beginPath() {}, closePath() {}, arc() {}, fill() {}, stroke() {},
      moveTo() {}, lineTo() {}, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      rect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, roundRect() {},
      strokeRect() {}, measureText(t) { return { width: String(t).length * 40 }; },
      quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, roundRect() {},
      strokeRect() {}, measureText(t) { return { width: String(t).length * 40 }; },
      createRadialGradient() { return { addColorStop() {} }; },
      createLinearGradient() { return { addColorStop() {} }; } };
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  setPointerCapture() {}
  setAttribute(k, v) { (this._attrs ||= {})[k] = String(v); }
  getAttribute(k) { return this._attrs?.[k] ?? null; }
  removeAttribute(k) { if (this._attrs) delete this._attrs[k]; }
  closest() { return null; }
  querySelectorAll() { return []; }
}
const elements = new Map();
globalThis.document = {
  baseURI: root.href,
  body: new El("body"),
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, new El(id === "game" ? "canvas" : "div"));
    return elements.get(id);
  },
  createElement(tag) { return new El(tag); },
  querySelectorAll() { return []; },
  addEventListener() {},
};
globalThis.window = globalThis;

// --- WebAudio 스텁: 노드 생성/시작 횟수만 기록한다 (실제 소리는 없음) ---
const audioStub = { contexts: 0, oscillators: 0, sources: 0, gains: 0, started: 0 };
globalThis.__audioStub = audioStub;
class FakeParam {
  constructor(v = 0) { this.value = v; }
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { this.value = v; }
  setTargetAtTime(v) { this.value = v; }
}
class FakeNode { connect() {} }
globalThis.AudioContext = class {
  constructor() {
    audioStub.contexts++;
    this.sampleRate = 44100; this.currentTime = 0; this.state = "running";
    this.destination = new FakeNode();
  }
  createGain() { audioStub.gains++; const n = new FakeNode(); n.gain = new FakeParam(1); return n; }
  createOscillator() {
    audioStub.oscillators++;
    const n = new FakeNode();
    n.type = "sine"; n.frequency = new FakeParam(440); n.onended = null;
    n.start = () => { audioStub.started++; }; n.stop = () => {};
    return n;
  }
  createBufferSource() {
    audioStub.sources++;
    const n = new FakeNode();
    n.buffer = null; n.loop = false; n.playbackRate = new FakeParam(1); n.onended = null;
    n.start = () => { audioStub.started++; }; n.stop = () => {};
    return n;
  }
  createBiquadFilter() {
    const n = new FakeNode();
    n.type = "lowpass"; n.frequency = new FakeParam(350); n.Q = new FakeParam(1);
    return n;
  }
  createDynamicsCompressor() {
    const n = new FakeNode();
    n.threshold = new FakeParam(0); n.ratio = new FakeParam(1);
    n.attack = new FakeParam(0); n.release = new FakeParam(0);
    return n;
  }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  async resume() { this.state = "running"; }
  async suspend() { this.state = "suspended"; }
};
globalThis.innerWidth = 800; globalThis.innerHeight = 600;
globalThis.devicePixelRatio = 1;
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = () => 0;

// --- fetch: 로컬 파일 서빙 (또는 전부 실패) ---
const noFetch = process.env.HARNESS_NO_FETCH === "1";
globalThis.fetch = async (url) => {
  if (noFetch) throw new Error("harness: fetch disabled");
  const path = decodeURIComponent(new URL(url).pathname);
  const rel = path.slice(new URL(root).pathname.length);
  const file = new URL(rel, root);
  if (!existsSync(file)) return { ok: false, status: 404 };
  const buf = readFileSync(file);
  return { ok: true, status: 200,
    json: async () => JSON.parse(buf.toString("utf8")),
    text: async () => buf.toString("utf8"),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
};

const tick = () => new Promise((r) => setTimeout(r, 30));
// 게임 모듈은 소스에 캐시 쿼리(?v=)를 두지 않는다. 배포(_site)에서만 GitHub Pages 워크플로우가
// tools/inject-cache-bust.mjs 로 ?v=<커밋 SHA> 를 주입하므로, 로컬 하네스는 쿼리 없이 import한다.
const q = "";
await import(`../src/game/main.js${q}`);
await tick(); await tick(); // 에셋/레이아웃 fetch 반영 대기

const { S, M } = await import(`../src/game/state.js${q}`);
const { loadLocation, updateHubLod, updateOccluders, ghostOccluderGroup,
  restoreOccluders } = await import(`../src/game/hub-chunk.js${q}`);
const { step } = await import(`../src/game/sim.js${q}`);
const { tryInteract, tryAttack, tryDash, tryLeap, useInventoryItem, buyMeal, completeQuest } = await import(`../src/game/actions.js${q}`);
const quests = await import(`../src/game/quests.js${q}`);
const { resolveColliders, resolveCollidersSwept, colliders, platforms, addRamp, terrainAt, groundHeight } =
  await import(`../src/game/physics.js${q}`);
const { keys } = await import(`../src/game/input.js${q}`);
const inputMod = await import(`../src/game/input.js${q}`);
const { WORLD_LOCATIONS, hubArrivalRadius, hubLayoutOf, hubPreviewRadius, questTemplates,
  GEOGRAPHY, terrainAtWorld, worldFromLonLat } =
  await import(`../src/game/data.js${q}`);
const { buildHubPreview, enterWilderness, surroundInfo, updateWildChunks, hashRand, CHUNK } =
  await import(`../src/game/wilderness.js${q}`);
const { locationById, questHubMarks } = await import(`../src/game/map.js${q}`);
const data = await import(`../src/game/data.js${q}`);
const { inAlley, zoneKindAt, zoneRule } = await import(`../src/game/rules.js${q}`);
const sceneMod = await import(`../src/game/scene.js${q}`);
const postMod = await import(`../src/game/post.js${q}`);
const contactMod = await import(`../src/game/contact-shadow.js${q}`);
const aoMod = await import(`../src/game/building-ao.js${q}`);
const batchMod = await import(`../src/game/static-batch.js${q}`);
const waterMod = await import(`../src/game/water.js${q}`);
const landformMod = await import(`../src/game/landforms.js${q}`);
const windMod = await import(`../src/game/wind.js${q}`);
const texturesMod = await import(`../src/game/textures.js${q}`);
const charMod = await import(`../src/game/characters.js${q}`);
const assetsMod = await import(`../src/game/assets.js${q}`);
if (!noFetch) await Promise.all(["tree", "tree_far", "rock", "rock_far", "shrub", "shrub_far"]
  .map((id) => assetsMod.AssetManager.load(id)));
const directionsMod = await import(`../src/game/directions.js${q}`);
const uiMod = await import(`../src/game/ui.js${q}`);
const hostilityMod = await import(`../src/game/hostility.js${q}`);
const coreHostility = await import("../src/core/hostility.ts");
const roadMod = await import(`../src/game/road-events.js${q}`);
const behaviorMod = await import(`../src/game/behavior.js${q}`);
const coreBehavior = await import("../src/core/behavior.ts");
const saveMod = await import(`../src/game/save.js${q}`);
const coreSave = await import("../src/core/save.ts");
const economyMod = await import(`../src/game/economy.js${q}`);
const coreEconomy = await import("../src/core/economy.ts");
const martialMod = await import(`../src/game/martial.js${q}`);
const coreMartial = await import("../src/core/martial.ts");
const scheduleMod = await import(`../src/game/schedule.js${q}`);
const coreSchedule = await import("../src/core/schedule.ts");
const systemsMod = await import(`../src/game/systems.js${q}`);
const sectsMod = await import(`../src/game/sects.js${q}`);
const coreSects = await import("../src/core/sects.ts");
const mainMod = await import(`../src/game/main.js${q}`);
const roadsideMod = await import(`../src/game/roadside-inn.js${q}`);
const coreRoadside = await import("../src/core/roadside-inn.ts");
const audioMod = await import(`../src/game/audio.js${q}`);
const coreAudio = await import("../src/core/audio.ts");
const sectAccessMod = await import(`../src/game/sect-access.js${q}`);
const coreSectAccess = await import("../src/core/sect-access.ts");
const weatherMod = await import(`../src/game/weather.js${q}`);
const coreWeather = await import("../src/core/weather.ts");
const weatherFxMod = await import(`../src/game/weather-fx.js${q}`);
const magyoMod = await import(`../src/game/magyo.js${q}`);
const coreMagyo = await import("../src/core/magyo.ts");
const crimeMod = await import(`../src/game/crime.js${q}`);
const riverMod = await import(`../src/game/river.js${q}`);
const coreRiver = await import("../src/core/river.ts");
const { restoreWilderness } = await import(`../src/game/wilderness.js${q}`);
const { bridgePoints, portAtHub, riverAtWorld, hubWorldPos, WORLD_SCALE } = await import(`../src/game/data.js${q}`);
const wildTerrainMod = await import(`../src/game/wild-terrain.js${q}`);
const { waterAt } = await import(`../src/game/physics.js${q}`);
const coreCrime = await import("../src/core/crime.ts");
const horseMod = await import(`../src/game/horse.js${q}`);
const coreHorse = await import("../src/core/horse.ts");
const lootMod = await import(`../src/game/loot.js${q}`);
const armedMod = await import(`../src/game/armed.js${q}`);
const coreArmed = await import("../src/core/armed.ts");
const frontlineMod = await import(`../src/game/frontline.js${q}`);
const coreFrontline = await import("../src/core/frontline.ts");
const actionsMod = await import(`../src/game/actions.js${q}`);
const storyMod = await import(`../src/game/story.js${q}`);
const coreStory = await import("../src/core/story.ts");
const coreRoad = await import("../src/core/road-events.ts");
const playerSectMod = await import(`../src/game/player-sect.js${q}`);
const meditationMod = await import(`../src/game/meditation.js${q}`);
const coreMeditation = await import("../src/core/meditation.ts");
const corePlayerSect = await import("../src/core/player-sect.ts");
const wildlifeMod = await import(`../src/game/wildlife.js${q}`);
const coreWildlife = await import("../src/core/wildlife.ts");
const npcMenusMod = await import(`../src/game/npc-menus.js${q}`);
const coreNpcMenus = await import("../src/core/npc-menus.ts");
const indoorMod = await import(`../src/game/indoor.js${q}`);
const coreIndoor = await import("../src/core/indoor.ts");
const levyMod = await import(`../src/game/levy.js${q}`);
const coreLevy = await import("../src/core/levy.ts");
const tabooMod = await import(`../src/game/taboo-aftermath.js${q}`);
const coreTaboo = await import("../src/core/taboo-aftermath.ts");
const orgVaultMod = await import(`../src/game/org-vault.js${q}`);
const coreQuests = await import("../src/core/quests.ts");
const coreOrgVault = await import("../src/core/org-vault.ts");
const infoMod = await import(`../src/game/info-network.js${q}`);
const coreInfo = await import("../src/core/info-network.ts");
const coreDirections = await import("../src/core/directions.ts");
const occluderMod = await import(`../src/game/occluder.js${q}`);
const physicsMod = await import(`../src/game/physics.js${q}`);
const hubLayoutMod = await import(`../src/game/hub-layout.js${q}`);

let passed = 0;
const check = (name, fn) => {
  if (process.env.HARNESS_ONLY && !process.env.HARNESS_ONLY.split(",").some((k) => name.includes(k))) return;
  fn(); passed++; console.log("  ok -", name);
  if (process.env.HARNESS_MEM)
    console.log(`    mem rss=${Math.round(process.memoryUsage().rss / 1048576)}MB heap=${Math.round(process.memoryUsage().heapUsed / 1048576)}MB`);
  if (global.gc) global.gc(); }; // --expose-gc 시 체크 사이 메모리 회수
const npc = (id) => S.npcs.find((n) => n.id === id);
function clickMenuOption(substr) {
  const box = elements.get("menuBtns");
  const closeBtn = elements.get("menuCloseBtn");
  const btn = box.children.find((b) => b.textContent.includes(substr)) ||
    (closeBtn && closeBtn.textContent.includes(substr) ? closeBtn : null);
  assert.ok(btn, `메뉴 옵션 없음: ${substr} (있는 것: ${box.children.map((b) => b.textContent).join(" | ")} / 취소: ${closeBtn?.textContent})`);
  btn.dispatch("pointerdown"); // 메뉴가 열린 뒤의 새 눌림 (고스트 클릭 방지)
  btn.click();
}
function talkTo(id, optionSubstr) {
  const n = npc(id);
  S.player.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
  tryInteract();
  clickMenuOption(optionSubstr);
}

console.log(`[harness-city] fetch=${noFetch ? "disabled(폴백)" : "local"}`);
loadLocation("hangzhou", "travel");
S.started = true;
S.player.armed = true; // 기존 전투 체크 전제 (비무장 차단은 무장 체크에서 따로 검증)
// 날씨 전이가 기존 체크(인구·이동·소문)를 흔들지 않게 맑음으로 고정한다.
// 날씨 자체의 전이·영향은 마지막 날씨 체크에서 강제 날씨로 검증한다.
weatherMod.forceWeather("clear", 0.5, 100000);
await tick();

check("항주 10배 로딩: bounds 280x275 / NPC 110+ / 열린 건물 75+ / 퀘스트 풀", () => {
  const layout = hubLayoutOf("hangzhou");
  const area = (layout.bounds.maxX - layout.bounds.minX) *
    (layout.bounds.maxZ - layout.bounds.minZ);
  assert.ok(area >= 10 * 88 * 84, `area=${area} (기존 88x84의 ${(area / (88 * 84)).toFixed(1)}배)`);
  assert.equal(layout.zones.length, 7);
  assert.ok(S.npcs.length >= 110, `npcs=${S.npcs.length}`);
  assert.ok(S.openBuildings.length >= 75, `open=${S.openBuildings.length}`);
  assert.equal(S.collectibles.length, 18); // 약초 10 + 철광석 4 + 나루터 짐 4
  assert.ok(questTemplates().length >= 30, `퀘스트 풀 ${questTemplates().length}종`);
  assert.ok(quests.questDefsHere().length <= 12, "가용 의뢰는 풀 전체가 아니다");
  assert.equal(layout.quests, undefined); // 퀘스트는 레이아웃이 아니라 풀 파일
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|접경구역/.test(z.name)),
    "HUD 구역명은 장소명만");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" && (e.z === -81.2 || e.x === -86.8))
    .every((e) => !e.sign), "경계 문 간판 없음 (분위기로 읽힌다)");
  assert.ok(colliders.length > 800, `colliders=${colliders.length}`);
  assert.ok(surroundInfo && surroundInfo.chunks > 0, "서라운드 청크");
  console.log(`    buildings open=${S.openBuildings.length} npcs=${S.npcs.length} ` +
    `colliders=${colliders.length} surroundChunks=${surroundInfo.chunks}`);
});

check("절차 텍스처(B1): 기와·벽·지면·흙길·돌·나무 적용, 공유 텍스처/가림 안전", () => {
  const kinds = {};
  let shared = 0, textured = 0;
  M.chunkGroup.traverse((o) => {
    const m = o.material;
    if (m && m.userData && m.userData.textureKind) {
      kinds[m.userData.textureKind] = (kinds[m.userData.textureKind] || 0) + 1;
      textured++;
      if (m.userData.sharedMap && m.map) shared++;
      assert.ok(m.map.repeat.x > 0 && m.map.repeat.y > 0, "반복 수 양수");
    }
  });
  for (const k of ["roof", "wall", "ground", "paving", "stone", "wood", "cloth"])
    assert.ok(kinds[k] > 0, `텍스처 종류 ${k} 적용됨 (${JSON.stringify(kinds)})`);
  assert.equal(shared, textured, "절차 텍스처는 전부 공유 표시 (dispose 보호)");
  // 같은 종류·반복이면 텍스처 객체를 공유하고, 재질은 메시마다 달라
  // 가림 반투명이 다른 건물로 번지지 않는다.
  const roofs = [];
  M.chunkGroup.traverse((o) => {
    if (o.material && o.material.userData && o.material.userData.textureKind === "roof")
      roofs.push(o);
  });
  assert.ok(roofs.length > 10, `기와 지붕 ${roofs.length}개`);
  assert.ok(new Set(roofs.map((o) => o.material)).size < roofs.length,
    "재질 공유 (가림 반투명은 ghostOccluder가 복제)");
  console.log(`    textured=${textured} kinds=${JSON.stringify(kinds)}`);
});

check("구역 분리: 관아 거리/홍등가/시전/운하/골목/성문 판정과 규칙", () => {
  assert.equal(zoneKindAt(0, -134.4), "orthodox");
  assert.equal(zoneKindAt(-135.8, 25.2), "alley");
  assert.equal(zoneKindAt(0, 25.2), "border");
  assert.equal(zoneKindAt(128.8, 25.2), "canal");
  assert.equal(zoneKindAt(0, 126), "residential");
  assert.equal(zoneKindAt(165.2, -28), "residential");
  assert.equal(zoneKindAt(0, 165.2), "gate");
  assert.ok(inAlley(-135.8, 25.2) && !inAlley(0, 25.2) && !inAlley(0, -134.4));
  // 관아 거리 개입 확실·주목도 큼, 홍등가 약함, 시전은 소문이 빠르게 번짐
  assert.equal(zoneRule("orthodox").heroInterventionChance, 1);
  assert.ok(zoneRule("alley").heroInterventionChance < zoneRule("border").heroInterventionChance);
  assert.ok(zoneRule("orthodox").heatMultiplier > zoneRule("border").heatMultiplier);
  assert.ok(zoneRule("border").rumorSpread > zoneRule("orthodox").rumorSpread);
  // 큰 거점 도착/프리뷰 반경 (성벽 밖에서 걸어 들어올 수 있게 외곽에서 전환)
  assert.equal(hubArrivalRadius("hangzhou"), 207);
  assert.ok(hubPreviewRadius("hangzhou") > hubArrivalRadius("hangzhou") + 80);
});

check("거리 LOD: 남문에서는 반대편(북쪽) 건물 그룹이 숨는다", () => {
  S.player.pos.set(0, 0, 184.8);
  updateHubLod(true);
  const visible = S.lodGroups.filter((e) => e.group.visible).length;
  assert.ok(S.lodGroups.length > 200, `lodGroups=${S.lodGroups.length}`);
  assert.ok(visible < S.lodGroups.length * 0.75,
    `visible=${visible}/${S.lodGroups.length}`);
  console.log(`    LOD visible=${visible}/${S.lodGroups.length} (남문 기준)`);
});

check("렌더 예산: 등롱 글로우 배치·원거리 소품 그림자 LOD·드로우콜 계측", () => {
  loadLocation("hangzhou", "travel");
  sceneMod.updateLanterns(S.player.pos, 1, 41);
  const glowCount = sceneMod.lanternGlow.geometry.drawRange.count;
  assert.ok(sceneMod.lanternGlow.isPoints && glowCount > 20,
    `등롱 글로우 배치 ${glowCount}`);
  let lanternSprites = 0;
  for (const e of sceneMod.lanternRegistry)
    e.obj.traverse((o) => { if (o.isSprite) lanternSprites++; });
  assert.equal(lanternSprites, 0, "등롱별 스프라이트 제거");
  S.player.pos.set(0, 0, 184.8); // 남문 (거점 1.4배 확대 기준)
  updateHubLod(true);
  const far = S.lodGroups.filter((e) => e.shadowOff && e.shadowMeshes && e.shadowMeshes.length);
  assert.ok(far.length > 0, "원거리 소품 그림자 LOD 대상");
  assert.ok(far.every((e) => e.shadowMeshes.every((m) => !m.castShadow)),
    "원거리 소품 castShadow 꺼짐");
  const target = far[0];
  S.player.pos.set(target.x, 0, target.z);
  updateHubLod(true);
  assert.equal(target.shadowOff, false, "가까워지면 그림자 복원");
  assert.ok(target.shadowMeshes.every((m) => m.castShadow), "가까운 소품 castShadow 켜짐");
  S.player.pos.set(0, 0, 25.2);
  updateHubLod(true);
  contactMod.updateContactShadows(S.player, S.npcs, charMod.horseMesh.group);
  sceneMod.renderer.render(sceneMod.scene, sceneMod.camera);
  const st = sceneMod.updateRenderStats(true);
  assert.ok(st.drawCalls > 0 && st.triangles > 0, "드로우콜/삼각형 계측");
  assert.ok(st.rendererCalls != null && st.rendererTriangles != null, "renderer.info 기준선");
  assert.ok(st.instancedMeshes >= 1 && st.instances > 100, "인스턴싱 계측");
  console.log(`    drawCalls=${st.drawCalls} tris=${st.triangles} shadow=${st.shadowCasters} ` +
    `inst=${st.instancedMeshes}/${st.instances} glow=${glowCount} ` +
    `renderer=${st.rendererCalls}/${st.rendererTriangles}`);
});

check("이름 붙은 건물 진입: 서호객잔 문으로 걸어 들어간다", () => {
  const p = S.player;
  p.pos.set(-10.6, 0, -42); // 대로에서 서호객잔 문(동쪽, x=-15.4) 앞 (거점 1.4배 확대)
  for (let i = 0; i < 110; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -16.1, `문 통과 실패 x=${p.pos.x}`);
  for (let i = 0; i < 40; i++) { p.pos.z += 0.06; resolveColliders(p.pos, 0.42, 0); } // 탁자 비켜
  for (let i = 0; i < 60; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -18, `실내 진입 실패 x=${p.pos.x}`);
  // 실내 지붕 반투명
  updateOccluders(new THREE.Vector3(p.pos.x, 1.7, p.pos.z));
  const inn = S.openBuildings.find((b) => b.sign === "서호객잔");
  assert.ok(inn.roofMeshes.every((m) => m.material.transparent && m.material.opacity < 0.2),
    "실내 지붕이 반투명해야 한다");
});

check("이름 없는 건물은 닫힌 문: 벽에 막힌다", () => {
  const p = S.player;
  const layout = hubLayoutOf("hangzhou");
  const closedB = layout.elements.find((e) => e.kind === "hall" && !e.sign && e.zone === "border");
  const halfX = ((closedB.rotationY && Math.abs(Math.sin(closedB.rotationY)) > 0.5)
    ? closedB.d : closedB.w) / 2;
  p.pos.set(closedB.x + halfX + 3, 0, closedB.z);
  for (let i = 0; i < 80; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x > closedB.x + halfX - 0.5,
    `닫힌 건물을 뚫음 x=${p.pos.x} building=(${closedB.x},${closedB.z})`);
});

check("NPC 동선: 순찰 관졸이 A*로 이동한다", () => {
  const patrol = npc("hz_patrol1");
  const start = patrol.pos.clone();
  for (let i = 0; i < 30 * 12; i++) step(1 / 30);
  assert.ok(patrol.pos.distanceTo(start) > 5,
    `순찰 이동 거리 ${patrol.pos.distanceTo(start)}`);
});

// 퀘스트 풀 헬퍼: 시점 구간을 돌리며 원하는 템플릿/범위 의뢰가 뜨는 시점을 찾는다
function findOffer(pred, maxPeriods = 160) {
  for (let period = 0; period < maxPeriods; period++) {
    S.gameMin = period * quests.QUEST_REFRESH_GAME_MIN + 540;
    const offer = quests.questDefsHere().find(pred);
    if (offer) return offer;
  }
  return null;
}
check("퀘스트 풀: 시점마다 가용 의뢰가 달라진다", () => {
  loadLocation("hangzhou", "travel");
  const sets = new Set();
  for (let period = 0; period < 24; period++) {
    S.gameMin = period * quests.QUEST_REFRESH_GAME_MIN + 540;
    const offers = quests.questDefsHere();
    assert.ok(offers.length <= 12);
    sets.add(offers.map((q) => q.templateId).sort().join(","));
  }
  assert.ok(sets.size >= 8, `시점별 목록 ${sets.size}종`);
  // 같은 시점은 결정적으로 같은 목록
  S.gameMin = 3 * quests.QUEST_REFRESH_GAME_MIN + 540;
  assert.deepEqual(quests.questDefsHere().map((q) => q.id),
    quests.questDefsHere().map((q) => q.id));
  console.log(`    quest offers vary: ${sets.size} distinct lists / 24 periods`);
});

check("퀘스트: 거점 내 수집 의뢰 수락→수집→보고→완료", () => {
  loadLocation("hangzhou", "travel");
  const offer = findOffer((q) => q.scope === "hub" &&
    q.stages[0].type === "collect" && q.stages[0].spawn?.where === "hub");
  assert.ok(offer, "거점 내 수집 의뢰 등장");
  const gold0 = S.player.gold;
  assert.ok(quests.acceptCityQuest(offer.id));
  const tag = offer.stages[0].target;
  const items = S.collectibles.filter((c) => c.tag === tag && !c.taken);
  assert.ok(items.length >= offer.stages[0].count, `수집물 스폰 ${items.length}개`);
  for (const c of items.slice(0, offer.stages[0].count)) {
    S.player.pos.set(c.x + 0.8, 0, c.z);
    tryInteract();
    assert.ok(c.taken, "수집 실패");
  }
  talkTo(offer.giver, offer.title);
  assert.equal(quests.questProgress(offer.id).state, "done");
  assert.equal(S.player.gold, gold0 + offer.reward.gold);
  assert.ok(S.ledger.some((e) => e.subject === offer.giver && e.kind === "gratitude"));
  // 쿨다운: 같은 템플릿은 당분간 다시 제안되지 않는다
  assert.ok(!quests.questDefsHere().some((q) => q.templateId === offer.templateId));
});

check("퀘스트: 야외 도적 토벌 수락→야외 스폰→제압→귀환 보고", () => {
  loadLocation("hangzhou", "travel");
  const offer = findOffer((q) => q.templateId === "field_bandits");
  assert.ok(offer, "야외 토벌 의뢰 등장");
  assert.ok(offer.stages[0].worldX !== undefined, "야외 지점 좌표");
  assert.ok(quests.acceptCityQuest(offer.id));
  S.player.pos.set(0, 0, 193.2);
  enterWilderness(0, 1);
  assert.ok(S.wilderness);
  const foes = S.npcs.filter((n) => n.id.startsWith(offer.stages[0].target));
  assert.ok(foes.length >= 1, `야외 도적 스폰 ${foes.length}명`);
  for (const foe of foes) {
    foe.hp = 10;
    S.player.pos.set(foe.pos.x - 1.4, 0, foe.pos.z);
    S.player.yaw = Math.PI / 2;
    S.player.attackCd = 0;
    tryAttack();
    assert.ok(foe.downed, "도적 제압 실패");
  }
  assert.equal(quests.questProgress(offer.id).stage, 1);
  loadLocation("hangzhou", "travel");
  S.wilderness = null;
  talkTo(offer.giver, offer.title);
  assert.equal(quests.questProgress(offer.id).state, "done");
});

check("퀘스트: 야외 조사 지점 도달→귀환 보고", () => {
  loadLocation("hangzhou", "travel");
  const offer = findOffer((q) => q.templateId === "field_investigate" ||
    q.templateId === "field_road_check");
  assert.ok(offer, "야외 조사 의뢰 등장");
  assert.ok(quests.acceptCityQuest(offer.id));
  S.player.pos.set(0, 0, 193.2);
  enterWilderness(0, 1);
  const st = offer.stages[0];
  S.wilderness.worldX = st.worldX; S.wilderness.worldZ = st.worldZ;
  quests.updateQuestReach();
  assert.equal(quests.questProgress(offer.id).stage, 1);
  loadLocation("hangzhou", "travel");
  S.wilderness = null;
  talkTo(offer.giver, offer.title);
  assert.equal(quests.questProgress(offer.id).state, "done");
});

check("퀘스트: 장거리 전달 수락→목적지 거점→전달 완료", () => {
  loadLocation("hangzhou", "travel");
  const offer = findOffer((q) => q.scope === "long", 240);
  assert.ok(offer, "장거리 의뢰 등장 (레어)");
  assert.ok(offer.destHubId && offer.destHubId !== "hangzhou");
  const gold0 = S.player.gold;
  assert.ok(quests.acceptCityQuest(offer.id));
  // 거점을 떠나도 진행 중 의뢰가 유지된다
  loadLocation(offer.destHubId, "travel");
  assert.ok(quests.activeCityQuests().some(({ def }) => def.id === offer.id));
  talkTo(offer.stages[0].target, offer.title);
  assert.equal(quests.questProgress(offer.id).state, "done");
  assert.equal(S.player.gold, gold0 + offer.reward.gold);
  loadLocation("hangzhou", "travel");
});

check("퀘스트: 다른 거점에서도 풀 의뢰가 나온다", () => {
  for (const hubId of ["luoyang", "huashan", "heukdo"]) {
    loadLocation(hubId, "travel");
    let total = 0;
    for (let period = 0; period < 24; period++) {
      S.gameMin = period * quests.QUEST_REFRESH_GAME_MIN + 540;
      total += quests.questDefsHere().length;
    }
    assert.ok(total > 0, `${hubId} 가용 의뢰 ${total}건`);
  }
  loadLocation("hangzhou", "travel");
});

check("시설 서비스: 약방 치료 / 대장간 벼리기", () => {
  S.gameMin = 600; // 낮 10시: 약방·대장간 영업 중 (일과 연동)
  loadLocation("hangzhou", "travel");
  S.player.hp = 40; S.player.gold = 100;
  talkTo("hz_pharmacist", "치료받기");
  assert.ok(S.player.hp >= 95, `hp=${S.player.hp}`);
  talkTo("hz_smith", "검 벼리기");
  assert.ok(S.player.weaponBuffUntil > S.gameMin);
});

check("항주 프리뷰: 병합 실루엣(메시 예산·삼각형 예산)", () => {
  const g = buildHubPreview(locationById("hangzhou"));
  let meshes = 0;
  g.traverse((o) => { if (o.isMesh || o.isPoints) meshes++; });
  assert.ok(meshes <= 3, `preview meshes=${meshes}`);
  assert.ok(g.userData.previewTriangles <= 12000,
    `preview triangles=${g.userData.previewTriangles}`);
  console.log(`    preview meshes=${meshes}`);
});

check("전 거점 로딩 + 몇 틱 진행", () => {
  for (const loc of WORLD_LOCATIONS) {
    assert.ok(loadLocation(loc.id, "travel"), `${loc.id} 로딩`);
    for (let i = 0; i < 10; i++) step(1 / 30);
  }
  loadLocation("hangzhou", "travel");
  assert.ok(S.npcs.length >= 110);
});

check("경계 이탈 연속성: 남문 밖에서 야외로 나가고 위치가 이어진다", () => {
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 193.2);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "야외 전환 실패");
  assert.ok(Math.abs(S.wilderness.worldZ) > 0, "월드 좌표 기록");
  loadLocation("hangzhou", "travel"); // 정리: 다시 항주
  S.wilderness = null;
  // 도착 반경(207m) 오프셋이 bounds 밖이어도 즉시 야외로 되돌아가지 않는다
  loadLocation("hangzhou", "travel", { x: 0, z: 207 });
  assert.ok(S.player.pos.z <= 196, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null);
});

check("그래픽 연출: ACES 톤매핑·지수안개·하늘·등롱 광원·파티클", () => {
  const { renderer, scene, skyUniforms, lightPool: lanternPool, lanternRegistry,
    lanternGlow, updateLanterns, updateEffects, petals: petalPoints, embers: emberPoints,
    mists: mistSprites } = sceneMod;
  assert.equal(renderer.toneMapping, globalThis.THREE.ACESFilmicToneMapping);
  assert.ok(scene.fog.isFogExp2, "FogExp2");
  assert.ok(skyUniforms.topColor.value && skyUniforms.sunDir.value, "하늘 셰이더 유니폼");
  assert.ok(lanternRegistry.length > 20, `등록 등롱 ${lanternRegistry.length}`);
  S.player.pos.set(0, 0, 25.2);
  updateLanterns(S.player.pos, 1, 1000); // 밤: 풀 광원 켜짐
  const lit = lanternPool.filter((l) => l.intensity > 0).length;
  assert.ok(lit > 0 && lit <= lanternPool.length, `밤 점광원 ${lit}/${lanternPool.length}`);
  assert.ok(lanternGlow.isPoints && lanternGlow.geometry.drawRange.count > 20,
    "등롱 글로우 단일 배치");
  assert.ok(lanternGlow.material.opacity > 0.5, "밤 글로우 불투명도");
  updateLanterns(S.player.pos, 0, 1010); // 낮: 꺼짐
  assert.ok(lanternPool.every((l) => l.intensity === 0), "낮에는 점광원 꺼짐");
  assert.equal(lanternGlow.visible, false, "낮에는 글로우 꺼짐");
  updateEffects(0.016, S.player.pos, 1, 0);
  assert.ok(petalPoints.geometry.drawRange.count > 0, "꽃잎 파티클");
  assert.ok(emberPoints.material.opacity > 0, "밤 불티");
  assert.ok(mistSprites.length > 0, "안개 스프라이트");
  console.log(`    lanterns=${lanternRegistry.length} lit=${lit}/${lanternPool.length} ` +
    `petals=${petalPoints.geometry.drawRange.count}`);
});

check("밤하늘 달·별: 달 궤도·위상 주기·별 반짝임 유니폼", () => {
  const { skyUniforms } = sceneMod;
  const oldMin = S.gameMin;
  const at = (hour) => {
    S.gameMin = hour * 60;
    mainMod.updateSky();
    return { dir: skyUniforms.moonDir.value.clone(), phase: skyUniforms.moonPhase.value,
      glow: skyUniforms.sunGlow.value, night: skyUniforms.night.value };
  };
  const dusk = at(18.5), midnight = at(0), dawn = at(5.5), deep = at(4);
  assert.ok(skyUniforms.moonDir.value && skyUniforms.moonPhase.value !== undefined,
    "달 유니폼");
  assert.ok(dusk.dir.x > 0.6 && midnight.dir.y > 0.6 && dawn.dir.x < -0.6,
    "달 동→남중→서 궤도");
  assert.ok(midnight.dir.y > dusk.dir.y && midnight.dir.y > dawn.dir.y, "자정 달 고도");
  assert.ok(midnight.glow < 0.2 && deep.glow < 0.2, "밤 태양 글로우 감소");
  assert.ok(midnight.phase >= 0 && midnight.phase <= 1, "달 위상 범위");
  S.gameMin = 0; mainMod.updateSky();
  const p0 = skyUniforms.moonPhase.value;
  S.gameMin = 14.765 * 1440; mainMod.updateSky();
  const p1 = skyUniforms.moonPhase.value;
  assert.ok(Math.abs(p0 - p1) > 0.8, `달 위상 반주기 변화 ${p0.toFixed(2)}->${p1.toFixed(2)}`);
  S.gameMin = oldMin; mainMod.updateSky();
  console.log(`    moon dusk.x=${dusk.dir.x.toFixed(2)} midnight.y=${midnight.dir.y.toFixed(2)} ` +
    `dawn.x=${dawn.dir.x.toFixed(2)} phase=${p0.toFixed(2)}->${p1.toFixed(2)}`);
});

check("야간 반딧불: 품질별 수·밤 전용·지면 높이·활동 억제", () => {
  const { fireflies, updateEffects, QUALITY } = sceneMod;
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 18);
  updateEffects(0.016, S.player.pos, 1, 0, 1);
  assert.ok(fireflies.isPoints, "반딧불 포인트");
  assert.ok(fireflies.visible && fireflies.geometry.drawRange.count > 0, "밤 반딧불 표시");
  assert.equal(fireflies.material.blending, globalThis.THREE.AdditiveBlending, "가산 혼합");
  assert.ok(fireflies.material.opacity > 0.5, "밤 반딧불 불투명도");
  const pos = fireflies.geometry.attributes.position;
  let active = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < fireflies.geometry.drawRange.count; i++) {
    const y = pos.getY(i);
    if (y < -10) continue;
    active++; minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    assert.ok(Number.isFinite(y), `반딧불 y 유한 ${y}`);
  }
  assert.ok(active > 10 && minY > 0.05 && maxY < 4, `반딧불 지면 높이 ${active}개 ${minY.toFixed(2)}..${maxY.toFixed(2)}`);
  updateEffects(0.016, S.player.pos, 0, 0, 1);
  assert.equal(fireflies.visible, false, "낮에는 꺼짐");
  const saved = QUALITY.fireflies;
  QUALITY.fireflies = 0;
  updateEffects(0.016, S.player.pos, 1, 0, 1);
  assert.equal(fireflies.geometry.drawRange.count, 0, "저품질 0개");
  assert.equal(fireflies.visible, false, "0개면 숨김");
  QUALITY.fireflies = saved;
  updateEffects(0.016, S.player.pos, 1, 0, 0);
  assert.equal(fireflies.visible, false, "비·안개 등 활동 억제");
  updateEffects(0.016, S.player.pos, 1, 0, 1);
  console.log(`    fireflies=${fireflies.geometry.drawRange.count} active=${active} ` +
    `y=${minY.toFixed(2)}..${maxY.toFixed(2)}`);
});

check("등롱 바닥 광원: 야간 인스턴싱 풀·낮 비활성·점광원 수 유지", () => {
  const { updateLanterns, lightPool, lanternLightPools, lanternLightPoolState, QUALITY } = sceneMod;
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 18);
  updateLanterns(S.player.pos, 1, 2000);
  const st = lanternLightPoolState();
  assert.ok(lanternLightPools.isInstancedMesh, "바닥 광원 인스턴싱 메시");
  assert.ok(st.instances > 0 && st.instances <= st.max, `바닥 광원 ${st.instances}/${st.max}`);
  assert.equal(st.instances, st.entries, "엔트리와 인스턴스 수 일치");
  assert.ok(st.opacity > 0.2 && st.opacity <= 0.4, `야간 광원 불투명도 ${st.opacity}`);
  assert.ok(st.radius >= 2 && st.radius <= 4.8, `광원 반경 ${st.radius}`);
  const lit = lightPool.filter((l) => l.intensity > 0).length;
  assert.ok(lit > 0 && lit <= QUALITY.pointLights, `점광원 ${lit}/${QUALITY.pointLights}`);
  updateLanterns(S.player.pos, 1, 2005);
  assert.equal(lanternLightPoolState().instances, st.instances, "틱 사이 광원 수 유지");
  updateLanterns(S.player.pos, 0, 2010);
  const off = lanternLightPoolState();
  assert.equal(off.visible, false, "낮에는 바닥 광원 꺼짐");
  assert.equal(off.instances, 0, "낮에는 인스턴스 0");
  assert.equal(off.opacity, 0, "낮에는 불투명도 0");
  console.log(`    pools=${st.instances}/${st.max} radius=${st.radius.toFixed(2)} lit=${lit}`);
});

check("포스트프로세스: high 저해상도 블룸·비네트/컬러 그레이드, medium/low 직접 렌더", () => {
  const { renderer, scene, camera, QUALITY, skyUniforms } = sceneMod;
  sceneMod.applyQuality("high");
  assert.equal(QUALITY.level, "high");
  assert.equal(postMod.isPostEnabled(), true);
  assert.equal(skyUniforms.linearOut.value, 1);
  const beforeSwitches = renderer.targetSwitches;
  assert.equal(postMod.tryPostRender(renderer, scene, camera), true);
  const st = postMod.postState();
  assert.equal(st.enabled, true);
  assert.ok(st.sceneWidth > 0 && st.sceneWidth < 800 && st.sceneHeight < 600,
    `장면 타깃 축소 ${st.sceneWidth}x${st.sceneHeight}`);
  assert.ok(st.bloomWidth > 0 && st.bloomWidth < st.sceneWidth,
    `블룸 타깃 저해상도 ${st.bloomWidth}x${st.bloomHeight}`);
  assert.equal(st.bloomWidth, Math.max(1, Math.floor(800 * st.bloomScale)),
    "블룸 타깃 비율");
  assert.ok(st.passes >= 4, `포스트 패스 ${st.passes}`);
  assert.ok(renderer.targetRenders >= 4, `타깃 렌더 ${renderer.targetRenders}`);
  assert.ok(renderer.targetSwitches - beforeSwitches >= 5, "타깃 전환");
  assert.equal(renderer.getRenderTarget(), null, "화면 타깃 복원");
  // 컨텍스트 복원 경로: 타깃·쿼드를 버리면 다음 프레임에 같은 크기로 재생성된다.
  postMod.resetPostTargets();
  assert.equal(postMod.postState().sceneWidth, 0, "복원 시 타깃 해제");
  assert.equal(postMod.tryPostRender(renderer, scene, camera), true);
  assert.equal(postMod.postState().sceneWidth, st.sceneWidth, "복원 후 타깃 재생성");
  // 타깃 전환 실패 시 후처리를 끄고 직접 렌더 폴백 신호를 돌려준다.
  const realSetTarget = renderer.setRenderTarget;
  renderer.setRenderTarget = () => { throw new Error("target fail"); };
  assert.equal(postMod.tryPostRender(renderer, scene, camera), false, "실패 시 폴백");
  renderer.setRenderTarget = realSetTarget;
  assert.equal(postMod.isPostEnabled(), false, "실패 후 후처리 비활성");
  sceneMod.applyQuality("high");
  assert.equal(postMod.tryPostRender(renderer, scene, camera), true, "품질 재적용 후 복구");
  const oldW = st.sceneWidth, oldH = st.sceneHeight;
  const oldInnerW = globalThis.innerWidth, oldInnerH = globalThis.innerHeight;
  globalThis.innerWidth = 1200; globalThis.innerHeight = 800;
  sceneMod.resize();
  assert.equal(postMod.tryPostRender(renderer, scene, camera), true);
  const rs = postMod.postState();
  assert.ok(rs.sceneWidth > oldW && rs.sceneHeight > oldH,
    `리사이즈 타깃 갱신 ${rs.sceneWidth}x${rs.sceneHeight}`);
  globalThis.innerWidth = oldInnerW; globalThis.innerHeight = oldInnerH;
  sceneMod.resize();
  sceneMod.applyQuality("medium");
  assert.equal(postMod.isPostEnabled(), false);
  assert.equal(skyUniforms.linearOut.value, 0);
  assert.equal(postMod.tryPostRender(renderer, scene, camera), false, "medium 직접 렌더");
  sceneMod.applyQuality("low");
  assert.equal(postMod.isPostEnabled(), false);
  assert.equal(skyUniforms.linearOut.value, 0);
  assert.equal(postMod.tryPostRender(renderer, scene, camera), false, "low 직접 렌더");
  renderer.render(scene, camera);
  assert.ok(renderer.info.render.calls > 0, "직접 렌더 경로 유지");
  sceneMod.applyQuality("high");
  assert.equal(postMod.isPostEnabled(), true);
  assert.equal(skyUniforms.linearOut.value, 1);
  console.log(`    post ${st.sceneWidth}x${st.sceneHeight} bloom=${st.bloomWidth}x${st.bloomHeight} ` +
    `passes=${st.passes}`);
});

check("창호 불빛: 낮에는 은은하고 밤에는 따뜻하게 밝아진다", () => {
  sceneMod.updateGlowMaterials(0);
  const day = sceneMod.glowMaterialState();
  assert.ok(day.count > 0, `글로우 재질 ${day.count}`);
  sceneMod.updateGlowMaterials(1);
  const night = sceneMod.glowMaterialState();
  assert.ok(night.intensity > day.intensity * 2.5,
    `밤 발광 ${night.intensity.toFixed(2)} vs 낮 ${day.intensity.toFixed(2)}`);
  assert.notEqual(night.emissive, day.emissive, "밤에는 색온도가 따뜻해짐");
  sceneMod.updateGlowMaterials(0);
  const back = sceneMod.glowMaterialState();
  assert.ok(Math.abs(back.intensity - day.intensity) < 0.001, "낮 발광 복원");
  console.log(`    glow mats=${day.count} day=${day.intensity.toFixed(2)} night=${night.intensity.toFixed(2)}`);
});

check("건물 기저·처마 AO: 사방 인스턴싱 밴드·재로딩 정리", () => {
  loadLocation("hangzhou", "travel");
  const st = aoMod.buildingAOState();
  assert.equal(st.built, true, "AO 인스턴싱 메시 생성");
  assert.equal(st.visible, true, "AO 밴드 표시");
  assert.ok(st.base > 100 && st.base <= st.max, `기저 밴드 ${st.base}/${st.max}`);
  assert.equal(st.eave, st.base, "처마 밴드 수 일치");
  assert.equal(st.ground, st.base, "바닥 밴드 수 일치");
  assert.equal(st.base, st.baseTotal, "기저 엔트리 전량 반영");
  assert.equal(st.baseTotal % 4, 0, "건물당 4면 엔트리");
  loadLocation("hangzhou", "travel");
  const again = aoMod.buildingAOState();
  assert.equal(again.baseTotal, st.baseTotal, "재로딩 시 AO 누적 없음");
  assert.equal(again.base, st.base, "재로딩 후 인스턴스 수 유지");
  S.player.pos.set(0, 0, 138);
  enterWilderness(0, 1);
  const wild = aoMod.buildingAOState();
  assert.equal(wild.baseTotal, 0, "야외 전환 시 AO 엔트리 정리");
  assert.equal(wild.visible, false, "야외 전환 시 AO 숨김");
  loadLocation("hangzhou", "travel");
  assert.equal(aoMod.buildingAOState().base, st.base, "거점 복귀 시 AO 복원");
  console.log(`    ao base=${st.base} eave=${st.eave} ground=${st.ground} max=${st.max}`);
});

check("정적 메시 병합: 열린 건물·소품 재질별 배치·드로우콜 절감", () => {
  loadLocation("hangzhou", "travel");
  const st = batchMod.staticBatchState();
  assert.ok(st.groups > 10, `병합 대상 그룹 ${st.groups}`);
  assert.ok(st.merged > 10, `병합 메시 ${st.merged}`);
  assert.ok(st.saved > 100, `절감 메시 ${st.saved}`);
  assert.ok(st.after < st.before, `메시 ${st.before}->${st.after}`);
  const roofs = (S.openBuildings || []).flatMap((b) => b.roofMeshes || []);
  assert.ok(roofs.length > 0 && roofs.every((m) => m.parent), "열린 건물 지붕 참조 유지");
  assert.ok(sceneMod.lanternRegistry.length > 0 &&
    sceneMod.lanternRegistry.every((e) => e.obj.parent), "등롱 참조 유지");
  loadLocation("hangzhou", "travel");
  const again = batchMod.staticBatchState();
  assert.equal(again.before, st.before, "재로딩 시 병합 대상 수 동일");
  assert.equal(again.after, st.after, "재로딩 시 병합 결과 동일");
  console.log(`    groups=${st.groups} meshes=${st.before}->${st.after} ` +
    `buckets=${st.merged} saved=${st.saved}`);
});

check("접지 그림자: 정적 소품·동적 캐릭터 인스턴싱 블롭과 거점 전환 정리", () => {
  loadLocation("hangzhou", "travel");
  const total0 = contactMod.contactShadowState().staticTotal;
  assert.ok(total0 > 20, `정적 소품 그림자 ${total0}`);
  loadLocation("hangzhou", "travel");
  assert.equal(contactMod.contactShadowState().staticTotal, total0, "재로딩 시 누적 없음");
  S.player.pos.set(0, 0, 18);
  const n = contactMod.updateContactShadows(S.player, S.npcs, charMod.horseMesh.group);
  const st = contactMod.contactShadowState();
  assert.equal(st.built, true, "블롭 인스턴스 메시 생성");
  assert.ok(n > st.staticCount, `동적 그림자 포함 ${n} > 정적 ${st.staticCount}`);
  assert.ok(n <= st.max, `인스턴스 상한 ${n}/${st.max}`);
  assert.equal(st.visible, true, "블롭 표시");
  assert.ok(n <= st.staticCount + 1 + S.npcs.length, "NPC 수만큼만 추가");
  console.log(`    blobs=${n}/${st.max} static=${st.staticTotal} dynamic=${n - st.staticCount}`);
});


check("물·산 지형 연출: 공용 파동 물 재질·UV 미터 타일·절차 산 설선/산록·구름 유니폼", () => {
  const wm = waterMod.waterMat(0x3e6a8a);
  const scale0 = wm.normalScale.x;
  const foam = waterMod.foamMat();
  waterMod.updateWater(0.5, { night: 0.7, rain: 0.5, skyColor: new THREE.Color(0x446688) });
  const ws = waterMod.waterState();
  assert.ok(wm.isMeshPhongMaterial && wm.normalMap?.isDataTexture && wm.map?.isDataTexture, "물 노멀맵/UV 구동 재질");
  assert.ok(wm.userData.sharedMat, "공용 물 재질 표시");
  assert.ok(ws.time > 0 && (ws.offset[0] !== 0 || ws.offset[1] !== 0), "물결 오프셋 진행");
  assert.ok(foam.map?.isDataTexture && ws.foam, "강둑 거품 재질/텍스처");
  assert.ok(ws.foamOffset[0] !== 0 || ws.foamOffset[1] !== 0, "거품 오프셋 진행");
  assert.ok(wm.normalScale.x > scale0, "비 올 때 물결 노멀 강화");
  const plane = new THREE.PlaneGeometry(14, 28);
  const uv = plane.attributes.uv;
  const u0 = uv.getX(1), v0 = uv.getY(1);
  waterMod.scaleWaterUV(plane, 14, 28);
  assert.ok(Math.abs(uv.getX(1) - u0 * 14 / waterMod.WATER_TILE_METERS) < 1e-6, "물 UV 가로 타일");
  assert.ok(Math.abs(uv.getY(1) - v0 * 28 / waterMod.WATER_TILE_METERS) < 1e-6, "물 UV 세로 타일");
  const peak = landformMod.mountainPeak({ x: 1, z: 2, size: 5, snow: true, skirtColor: 0x6f9a52 });
  const meshes = peak.children.filter((c) => c.isMesh);
  assert.ok(meshes.length >= 4, `산 구성 메시 ${meshes.length}`);
  assert.ok(meshes.some((m) => m.geometry.userData.shared), "산 지오메트리 공유 캐시");
  assert.ok(meshes.some((m) => m.geometry.attributes.color), "산 면 명암 버텍스 컬러");
  const st = landformMod.landformStats();
  assert.ok(st.variants > 0 && st.rockTriangles > 0 && st.snowTriangles > 0, "산 변형 통계");
  assert.ok(sceneMod.skyUniforms.cloudCover.value > 0 && sceneMod.skyUniforms.cloudColor.value, "구름 유니폼");
  console.log(`    waterMats=${ws.materials} offsets=${ws.offset.map((v) => v.toFixed(2)).join(",")} ` +
    `peaks=${st.variants} rockTris=${st.rockTriangles} snowTris=${st.snowTriangles}`);
});

check("야외 지형 연출: 완만한 언덕·호수 수면·물 판정·지면 메시 높이", () => {
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 184.8);
  enterWilderness(0, 1);
  const w = S.wilderness;
  S.roadEvents = []; S.npcs = []; S.revenge = null; S.duel = null;
  S.boatVoyage = null; S.ride = null; S.horse.mounted = false;
  S.wilderness.eventAtMeters = 1e9; S.menuOpen = false;
  let hill = null;
  for (let r = 80; r <= 2400 && !hill; r += 200)
    for (let a = 0; a < 16 && !hill; a += 2) {
      const x = w.worldX + Math.cos(a * Math.PI / 8) * r;
      const z = w.worldZ + Math.sin(a * Math.PI / 8) * r;
      const s = wildTerrainMod.wildTerrainSample(x, z);
      if (s.height > 0.5 && s.grade < 0.5 && !wildTerrainMod.lakeAtWorld(x, z)) hill = { x, z, h: s.height };
    }
  assert.ok(hill, "언덕 지점");
  w.worldX = hill.x; w.worldZ = hill.z;
  S.player.pos.set(hill.x - w.worldX0, 0, hill.z - w.worldZ0);
  updateWildChunks();
  assert.ok(Math.abs(physicsMod.groundHeight(S.player.pos.x, S.player.pos.z, 0) - hill.h) < 0.08,
    `언덕 충돌 높이 ${physicsMod.groundHeight(S.player.pos.x, S.player.pos.z, 0)} vs ${hill.h}`);
  let maxGround = -Infinity, minGround = Infinity, wildGrounds = 0;
  for (const c of M.chunkGroup.children) c.traverse((m) => {
    if (!m.isMesh || !m.userData.wildGround) return;
    wildGrounds++;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getZ(i);
      maxGround = Math.max(maxGround, h); minGround = Math.min(minGround, h);
    }
  });
  assert.ok(wildGrounds >= 9, `야외 지면 메시 ${wildGrounds}`);
  assert.ok(maxGround > 0.5, `지면 메시 언덕 ${maxGround.toFixed(2)}`);
  assert.ok(minGround > -1.4, `호수 분지 바닥 ${minGround.toFixed(2)}`);
  const lakes = wildTerrainMod.lakesInRect(w.worldX - 2000, w.worldX + 2000,
    w.worldZ - 2000, w.worldZ + 2000);
  assert.ok(lakes.length > 0, "주변 호수");
  const lake = lakes[0];
  w.worldX = lake.x; w.worldZ = lake.z;
  S.player.pos.set(lake.x - w.worldX0, 0, lake.z - w.worldZ0);
  updateWildChunks();
  const waterZone = waterAt(S.player.pos.x, S.player.pos.z);
  assert.ok(waterZone && Math.abs(waterZone.surfaceY - lake.waterY) < 1e-6,
    `호수 물 판정 ${waterZone?.surfaceY}`);
  assert.ok(physicsMod.groundHeight(S.player.pos.x, S.player.pos.z, 0) < lake.waterY,
    "호수 바닥은 수면 아래");
  let lakeMeshes = 0, lakeShared = 0;
  M.chunkGroup.traverse((m) => {
    if (m.isMesh && m.userData.lake === lake.id) {
      lakeMeshes++;
      if (m.material.userData?.sharedMat) lakeShared++;
    }
  });
  assert.ok(lakeMeshes > 0, "호수 수면 메시");
  assert.equal(lakeShared, lakeMeshes, "호수 공용 물 재질");
  const outside = waterAt(S.player.pos.x + lake.r * 1.3, S.player.pos.z);
  assert.equal(outside, null, "호수 밖은 마른 땅");
  loadLocation("hangzhou", "travel");
});

check("야외 지형 도보: 소림 길→길 밖·평지/산지 거점에서 언덕이 보이고 걸린다", () => {
  const resetTravel = (hubId, lx, lz, dx, dz) => {
    loadLocation(hubId, "travel");
    S.player.pos.set(lx, 0, lz);
    enterWilderness(dx, dz);
    S.wilderness.originId = null;
    S.roadEvents = []; S.npcs = []; S.revenge = null; S.duel = null;
    S.boatVoyage = null; S.ride = null; S.horse.mounted = false;
    S.wilderness.eventAtMeters = 1e9; S.menuOpen = false;
    S.hunting = wildlifeMod.emptyHunting(); wildlifeMod.clearAnimals();
    S.player.hp = 100; S.player.downed = false; S.player.injuryT = 0;
    S.player.drunkUntil = 0; S.player.armed = true; S.player.attackCd = 0;
  };
  const teleport = (wx, wz) => {
    const w = S.wilderness;
    w.worldX = wx; w.worldZ = wz; w.travelMeters = 0;
    S.player.pos.set(wx - w.worldX0, 0, wz - w.worldZ0);
    updateWildChunks();
  };
  const walk = (dx, dz, meters) => {
    inputMod.setCamYaw(Math.atan2(-dx, -dz));
    keys.KeyW = true;
    const w = S.wilderness, sx = w.worldX, sz = w.worldZ;
    let prevX = sx, prevZ = sz, traveled = 0, stuckT = 0;
    let maxH = -Infinity, minH = Infinity, maxGrade = 0;
    for (let i = 0; i < 1200; i++) {
      if (S.wilderness) S.wilderness.travelMeters = 0;
      wildlifeMod.clearAnimals(); S.player.hp = 100; S.player.downed = false;
      S.player.pos.y = physicsMod.groundHeight(S.player.pos.x, S.player.pos.z, 99);
      S.player.vy = 0; S.player.airPeakY = null;
      step(1 / 30);
      const stepLen = Math.hypot(w.worldX - prevX, w.worldZ - prevZ);
      traveled += stepLen; prevX = w.worldX; prevZ = w.worldZ;
      const h = physicsMod.groundHeight(S.player.pos.x, S.player.pos.z, 99);
      const t = physicsMod.terrainAt(S.player.pos.x, S.player.pos.z, S.player.pos.y);
      maxH = Math.max(maxH, h); minH = Math.min(minH, h);
      maxGrade = Math.max(maxGrade, t.grade);
      assert.ok(Math.abs(S.player.pos.y - h) < 1.2,
        `발끝/지면 불일치 ${S.player.pos.y.toFixed(2)} vs ${h.toFixed(2)}`);
      assert.ok(!S.player.downed, "이동 중 쓰러짐");
      if (traveled >= meters) break;
      if (stepLen < 0.02) { if (++stuckT > 25) break; } else stuckT = 0;
    }
    keys.KeyW = false;
    assert.ok(maxGrade < 0.7, `걸어 오를 수 없는 경사 ${maxGrade.toFixed(3)}`);
    return { maxH, minH, maxGrade, traveled };
  };
  const bestDirs = (hubId) => {
    const hub = hubWorldPos(hubId), b = hubLayoutOf(hubId).bounds;
    const out = [];
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos(a * Math.PI / 8), dz = Math.sin(a * Math.PI / 8);
      const tx = dx > 0 ? b.maxX / dx : dx < 0 ? b.minX / dx : Infinity;
      const tz = dz > 0 ? b.maxZ / dz : dz < 0 ? b.minZ / dz : Infinity;
      const t = Math.min(tx, tz);
      const sx = hub.x + dx * (t + 4), sz = hub.z + dz * (t + 4);
      let maxH = -Infinity, maxG = 0;
      for (let d = 10; d <= 120; d += 10) {
        const s = wildTerrainMod.wildTerrainSample(sx + dx * d, sz + dz * d);
        maxH = Math.max(maxH, s.height); maxG = Math.max(maxG, s.grade);
      }
      if (maxG < 0.5) out.push({ dx, dz, t, maxH, maxG });
    }
    return out.sort((p, q) => q.maxH - p.maxH);
  };
  const shaolin = hubWorldPos("shaolin");
  resetTravel("shaolin", 0, 235.0, 0, 1);
  const south = walk(0, 1, 120);
  assert.ok(south.traveled >= 96, `소림 남문 도보 전진 ${south.traveled.toFixed(1)}m`);
  assert.ok(south.maxH >= 2, `소림 남문 언덕 ${south.maxH.toFixed(2)}m`);
  assert.ok(south.maxH - south.minH >= 2, `소림 남문 높이 변화 ${(south.maxH - south.minH).toFixed(2)}m`);
  const route = data.WORLD_ROUTES.find((r) => r.from === "shaolin" && r.to === "nokrim");
  const a = hubWorldPos(route.from), b = hubWorldPos(route.to);
  const rlen = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / rlen, uz = (b.z - a.z) / rlen;
  teleport(shaolin.x + 19, shaolin.z - 240.4);
  const road = walk(ux, uz, 70);
  assert.ok(road.traveled >= 56, `소림 관도 도보 전진 ${road.traveled.toFixed(1)}m`);
  assert.ok(road.maxH - road.minH < 12, `소림 관도 완만한 고도 변화 ${(road.maxH - road.minH).toFixed(2)}m`);
  const offRoad = walk(-0.92, -0.38, 100);
  assert.ok(offRoad.traveled >= 80, `소림 길 밖 도보 전진 ${offRoad.traveled.toFixed(1)}m`);
  assert.ok(offRoad.maxH >= 2, `소림 길 밖 언덕 ${offRoad.maxH.toFixed(2)}m`);
  for (const hubId of ["inn_village", "huashan"]) {
    const dirs = bestDirs(hubId);
    assert.ok(dirs.length && dirs[0].maxH >= 2, `${hubId} 출구 언덕 존재`);
    const hub = hubWorldPos(hubId);
    resetTravel(hubId, dirs[0].dx * (dirs[0].t - 0.2), dirs[0].dz * (dirs[0].t - 0.2), dirs[0].dx, dirs[0].dz);
    let r = null;
    for (const dir of dirs.slice(0, 8)) {
      teleport(hub.x + dir.dx * (dir.t - 0.2), hub.z + dir.dz * (dir.t - 0.2));
      const attempt = walk(dir.dx, dir.dz, 240);
      if (attempt.traveled >= 190 && attempt.maxH - attempt.minH >= 3.5) { r = attempt; break; }
      if (!r || attempt.maxH > r.maxH) r = attempt;
    }
    assert.ok(r.traveled >= 190, `${hubId} 도보 전진 ${r.traveled.toFixed(1)}m`);
    assert.ok(r.maxH - r.minH >= 3.5, `${hubId} 도보 높이 변화 ${(r.maxH - r.minH).toFixed(2)}m`);
    console.log(`    ${hubId} walk range=${(r.maxH - r.minH).toFixed(2)}m maxH=${r.maxH.toFixed(2)}m grade=${r.maxGrade.toFixed(3)}`);
  }
  console.log(`    shaolin south=${south.maxH.toFixed(2)}m road=${road.maxH.toFixed(2)}m offRoad=${offRoad.maxH.toFixed(2)}m`);
  inputMod.setCamYaw(0);
  loadLocation("hangzhou", "travel");
});

check("말 걸음: 서 있으면 다리가 멈추고 달리면 움직인다", () => {
  const horse = charMod.horseMesh;
  horse.anim = null;
  for (let i = 0; i < 20; i++) charMod.animateHorse(horse, 1 / 30);
  assert.ok(horse.legs.every((l) => Math.abs(l.rotation.x) < 1e-6), "정지");
  let max = 0;
  for (let i = 0; i < 30; i++) {
    horse.group.position.z += 0.3;
    charMod.animateHorse(horse, 1 / 30);
    max = Math.max(max, Math.abs(horse.legs[0].rotation.x));
  }
  assert.ok(max > 0.3, `달리기 다리 ${max.toFixed(2)}`);
});

check("야외 소품: 활엽수·바위·관목 에셋과 잎 바람", () => {
  if (noFetch) return;
  for (const id of ["tree", "tree_far", "rock", "rock_far", "shrub", "shrub_far"]) {
    assert.ok(assetsMod.AssetManager.manifest.assets[id], `${id} 매니페스트`);
    const holder = new THREE.Group();
    sceneMod.scene.add(holder);
    const tint = id.startsWith("tree") || id.startsWith("shrub")
      ? { leaf: 0x4e8a44 } : { rock: 0x8a8a90, moss: 0x5a8a4a };
    assetsMod.AssetManager.place(id, holder, { tint, shareTint: true });
    const root = holder.userData.assetRoot;
    assert.ok(root, `${id} 템플릿 부착`);
    let meshes = 0, wind = false, leaves = false;
    root.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      if (o.material.name === "leaf") {
        leaves = true;
        wind = !!(o.material.userData.wind && o.material.onBeforeCompile);
      }
    });
    assert.ok(meshes >= 2, `${id} 메시 구성 ${meshes}`);
    if (id.startsWith("tree") || id.startsWith("shrub"))
      assert.ok(leaves && wind, `${id} 잎 바람 재질`);
    sceneMod.scene.remove(holder);
  }
});

check("바람·젖은 표면·그림자 스냅·절차 노멀맵", () => {
  const wm = windMod.windMat(0x4e8a44, { amplitude: 0.1 });
  assert.ok(wm.userData.wind && wm.userData.sharedMat, "바람 재질 메타/공유");
  const shader = { uniforms: {}, vertexShader: "#include <common>\nvoid main() {\n#include <begin_vertex>\n}" };
  wm.onBeforeCompile(shader);
  assert.ok(shader.uniforms.uWindTime && shader.vertexShader.includes("windGust"), "바람 버텍스 주입");
  const t0 = windMod.windState().time;
  windMod.updateWind(0.25, 1.5);
  const wst = windMod.windState();
  assert.ok(wst.time > t0 && Math.abs(wst.strength - 1.5) < 1e-6, "바람 유니폼 갱신");

  texturesMod.setNormalMapping(true);
  const tm = texturesMod.texturedMat("roof", 0x334455, 2.5, 2.5);
  const dryShine = tm.shininess, dryColor = tm.color.getHex();
  assert.ok(tm.normalMap?.isDataTexture, "절차 노멀맵 부착");
  const ts = texturesMod.textureStats();
  assert.ok(ts.normalMaps > 0, "노멀맵 통계");
  texturesMod.updateSurfaceMaterials({ wet: 1 });
  const wetShine = tm.shininess;
  assert.ok(wetShine > dryShine, "젖은 지붕 광택 상승");
  assert.ok(tm.color.getHex() !== dryColor, "젖은 지붕 색 어두워짐");
  texturesMod.setNormalMapping(false);
  assert.equal(tm.normalMap, null, "low 품질 노멀맵 해제");
  texturesMod.setNormalMapping(true);
  assert.ok(tm.normalMap?.isDataTexture, "노멀맵 재부착");
  texturesMod.updateSurfaceMaterials({ wet: 0 });
  assert.equal(tm.shininess, dryShine, "건조 시 광택 복원");
  texturesMod.updateSurfaceMaterials({ wet: 0 });

  const dir = new THREE.Vector3(0.5, 0.6, 0.3).normalize();
  const f1 = sceneMod.snapShadowFocus(new THREE.Vector3(), 0, 0, 0, dir);
  const f2 = sceneMod.snapShadowFocus(new THREE.Vector3(), 0.001, 0, 0.001, dir);
  const f3 = sceneMod.snapShadowFocus(new THREE.Vector3(), 2, 0, 2, dir);
  assert.ok(f1.distanceTo(f2) < 1e-6, "미세 이동 그림자 초점 고정");
  assert.ok(f1.distanceTo(f3) > 0.1, "큰 이동 그림자 초점 추적");
  console.log(`    windT=${wst.time.toFixed(2)} wetShine=${dryShine}->${wetShine} ` +
    `normalMaps=${ts.normalMaps} shadowSnap=${f1.distanceTo(f2).toFixed(4)}`);
});

check("캐릭터 애니메이션: 걷기 팔다리 스윙·운기·경공 자세", () => {
  const person = charMod.makePerson(0x4a6a8a, 0x2a3a5a, sceneMod.scene);
  let maxLeg = 0, maxArm = 0;
  for (let i = 0; i < 40; i++) {
    person.group.position.z += 0.09; // 걷는 속도 흉내
    charMod.animatePerson(person, 1 / 30, {});
    maxLeg = Math.max(maxLeg, Math.abs(person.legL.rotation.x));
    maxArm = Math.max(maxArm, Math.abs(person.armL.rotation.x));
    if (person.shinL) assert.ok(person.shinL.rotation.x >= 0 && (!person.foreL || person.foreL.rotation.x <= 0), "관절은 한 방향으로만 굽음");
  }
  assert.ok(maxLeg > 0.3, `다리 스윙 ${maxLeg.toFixed(2)}`);
  assert.ok(maxArm > 0.2, `팔 스윙 ${maxArm.toFixed(2)}`);
  assert.ok(person.legL.rotation.x * person.legR.rotation.x <= 0.01, "양다리 반대 위상");
  for (let i = 0; i < 30; i++) charMod.animatePerson(person, 1 / 30, {});
  charMod.animatePerson(person, 1 / 30, { swinging: true, attack: 0.2 });
  assert.ok(person.armR.rotation.x < -2, `공격 준비 자세 ${person.armR.rotation.x.toFixed(2)}`);
  const first = person.anim.combo;
  charMod.animatePerson(person, 1 / 30, {});
  charMod.animatePerson(person, 1 / 30, { swinging: true, attack: 0.2 });
  assert.notEqual(person.anim.combo, first, "연속 공격은 다른 베기");
  charMod.animatePerson(person, 1 / 30, {});
  const straight = person.upper ? person.upper.rotation.x : 0;
  charMod.animatePerson(person, 1 / 30, { hit: 0.25 });
  if (person.upper) assert.ok(person.upper.rotation.x < straight - 0.2, "맞으면 상체가 젖혀짐");
  for (let i = 0; i < 300; i++) charMod.animatePerson(person, 1 / 30, { idle: true });
  assert.ok(person.idle, "가만히 선 NPC는 대기 동작");
  person.group.position.z += 1; charMod.animatePerson(person, 1 / 30, { idle: true });
  assert.equal(person.idle.kind, null, "걸으면 대기 동작 해제");
  for (let i = 0; i < 30; i++) charMod.animatePerson(person, 1 / 30, { meditating: true });
  assert.ok(Math.abs(person.legL.rotation.x) > 1.2, `운기 가부좌 ${person.legL.rotation.x.toFixed(2)}`);
  for (let i = 0; i < 30; i++) charMod.animatePerson(person, 1 / 30, { airborne: true, speed: 8 });
  // 왼팔은 -x쪽이라 z 회전이 음수라야 몸 바깥으로 벌어진다 (오른팔은 반대)
  assert.ok(person.armL.rotation.z < -0.3, `경공 왼팔 벌림 ${person.armL.rotation.z.toFixed(2)}`);
  assert.ok(person.armR.rotation.z > 0.3, `경공 오른팔 벌림 ${person.armR.rotation.z.toFixed(2)}`);
  sceneMod.scene.remove(person.group);
  // 배 위에서 가만히 선 사람: 배 이동량을 빼면 뛰지 않는다
  const rider = charMod.makePerson(0x4a6a8a, 0x2a3a5a, sceneMod.scene);
  for (let i = 0; i < 60; i++) {
    rider.group.position.z += 14 / 30; // 배 속도만큼 실려 간다
    charMod.animatePerson(rider, 1 / 30, { idle: true, carrierDz: 14 / 30 });
  }
  assert.ok(rider.anim.speed < 0.5, `갑판 위 상대 속도 ${rider.anim.speed.toFixed(2)}`);
  assert.ok(rider.anim.blend < 0.2, "서 있는 선원은 달리기 자세가 아니다");
  sceneMod.scene.remove(rider.group);
});

check("나침반: 거점 안팎 항상 동서남북이 보이고 카메라 방향을 따라간다", () => {
  // 거점 안 (항주): 정북을 보면 북 중앙 + 동 오른쪽 끝 + 서 왼쪽 끝
  loadLocation("hangzhou", "travel");
  inputMod.setCamYaw(0);
  uiMod.updateCompass(true);
  let bar = elements.get("compassMarkers").innerHTML;
  for (const label of ["북", "동", "서", "북동", "서북"])
    assert.ok(bar.includes(`>${label}<`), `정북 눈금 ${label}: ${bar}`);
  assert.ok(bar.includes("cardinal") && bar.includes("north"), "4방위 굵게·북 붉게");
  assert.equal(elements.get("compassHeading").textContent, "🧭 북 0°");
  // 카메라를 동쪽으로 돌리면 동 중앙 + 남·북 양끝, 방위 표시도 동 90°
  inputMod.setCamYaw(-Math.PI / 2);
  uiMod.updateCompass(true);
  bar = elements.get("compassMarkers").innerHTML;
  for (const label of ["동", "남", "북"])
    assert.ok(bar.includes(`>${label}<`), `정동 눈금 ${label}: ${bar}`);
  assert.equal(elements.get("compassHeading").textContent, "🧭 동 90°");
  // 야외에서도 같은 나침반이 유지된다
  S.player.pos.set(0, 0, 184.8);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "야외 전환");
  inputMod.setCamYaw(Math.PI); // 남쪽을 본다
  uiMod.updateCompass(true);
  bar = elements.get("compassMarkers").innerHTML;
  for (const label of ["남", "동", "서"])
    assert.ok(bar.includes(`>${label}<`), `야외 정남 눈금 ${label}: ${bar}`);
  assert.equal(elements.get("compassHeading").textContent, "🧭 남 180°");
  inputMod.setCamYaw(0);
  loadLocation("hangzhou", "travel"); // 다음 체크를 위해 항주로 복귀
});

check("길 묻기: NPC 대화에서 장소·퀘스트 대상 위치를 묻고, 상시 역참 마커는 없다", () => {
  const dirs = directionsMod;
  const ui = uiMod;
  assert.equal(S.locationId, "hangzhou"); // 앞 체크에서 항주로 재입장한 상태
  // 장소 목록: 역참·객잔·점심포 등 이름 있는 장소가 물어볼 수 있게 나온다
  const places = dirs.askablePlacesHere();
  assert.ok(places.some((p) => p.name === "역참·길목"), "역참 물어보기 가능");
  assert.ok(places.some((p) => p.name === "점심포"), "점심포 물어보기 가능");
  assert.ok(places.length > 50, `장소 ${places.length}곳`);
  // 거점 안 상시 방향 표시 없음 (역참 마커 제거)
  S.player.pos.set(0, 0, 25.2);
  M.directionHint = null;
  ui.updateCompass(true);
  assert.ok(!elements.get("edgeMarkers").innerHTML.includes("역참"),
    "거점 내 상시 역참 마커 없음");
  // 점소이에게 길 묻기: 메뉴 → 장소 선택 → 답변 + 잠시 힌트
  const waiter = S.npcs.find((n) => n.job === "waiter") ||
    S.npcs.find((n) => n.name.includes("점소이"));
  assert.ok(waiter, "점소이 존재");
  S.player.pos.set(waiter.pos.x + 1.2, 0, waiter.pos.z);
  tryInteract();
  clickMenuOption("길 묻기");
  const askLabels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(askLabels.some((t) => t.includes("역참·길목")), `길 묻기 목록: ${askLabels.join("|")}`);
  clickMenuOption("역참·길목 어디요?");
  assert.ok(elements.get("toast").textContent.includes("역참"),
    `답변 토스트: ${elements.get("toast").textContent}`);
  assert.ok(M.directionHint && M.directionHint.name === "역참·길목", "답변 후 잠시 힌트");
  ui.updateCompass(true);
  assert.ok(elements.get("edgeMarkers").innerHTML.includes("역참·길목"),
    "힌트 표시 중에는 방향 지시자");
  M.directionHint.until = 0; // 만료되면 사라진다 (상시 아님)
  ui.updateCompass(true);
  assert.ok(!elements.get("edgeMarkers").innerHTML.includes("역참"),
    "힌트 만료 후 마커 없음");
  // 정보상은 길값을 받는다
  const informant = S.npcs.find((n) => n.job === "informant");
  if (informant) {
    const gold0 = S.player.gold = 50;
    const ans = dirs.askDirections(informant,
      places.find((p) => p.name === "점심포"), places);
    if (ans.knows) assert.ok(S.player.gold < gold0, "정보상 길값 지불");
  }
  // 퀘스트 대상 위치 묻기: 진행 중 의뢰 단계 대상이 목록 맨 앞에
  const offer = quests.questDefsHere().find((d) =>
    d.stages[0].type === "talk" && d.stages[0].hubId === "hangzhou");
  if (offer) {
    quests.acceptCityQuest(offer.id);
    const qp = dirs.questTargetPlace();
    assert.ok(qp && qp.quest, "퀘스트 대상 장소 변환");
    quests.abandonCityQuest(offer.id);
  }
});

check("선명도·모델링 극한 다듬기: 옅은 안개·바닥 산포·캐릭터 스타일", () => {
  const { scene } = sceneMod;
  // 안개는 먼 거리 분위기용만: 60m에서 가시율 95% 이상
  const density = 0.52 / Math.max(40, scene.fog.far || 190);
  const vis60 = Math.exp(-((60 * density) ** 2));
  assert.ok(vis60 > 0.95, `60m 가시율 ${(vis60 * 100).toFixed(1)}%`);
  // 바닥 산포 인스턴싱 존재 (풀 포기/낙엽/물웅덩이)
  let instanced = 0, instances = 0;
  M.chunkGroup.traverse((o) => {
    if (o.isInstancedMesh) { instanced++; instances += o.count; }
  });
  assert.ok(instanced >= 2 && instances > 200,
    `인스턴싱 ${instanced}종 ${instances}개`);
  // NPC 스타일 다양성: 전원이 같은 모습이 아니다
  const styles = new Set(S.npcs.map((n) => n.mesh.style));
  assert.ok(styles.size >= 4, `NPC 스타일 ${[...styles].join(",")}`);
  assert.equal(charMod.styleForNpc("개방 거지", "beggar"), "beggar");
  assert.equal(charMod.styleForNpc("서생", "commoner"), "scholar");
  assert.equal(charMod.styleForNpc("기녀", "commoner"), "female");
  assert.equal(charMod.styleForNpc("관졸", "commoner"), "guard");
  console.log(`    fog vis60=${(vis60 * 100).toFixed(1)}% instanced=${instanced}/${instances} styles=${[...styles].join(",")}`);
});


check("문파 적대: 마교인이 정파 문파(화산)에 들어가면 발견 즉시 적대 (경고 없음)", () => {
  S.faction = "magyo"; S.player.standing = -20; S.player.disguised = false;
  S.sectGrudges = {}; S.factionGrudges = {};
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 5.91, -25.2); // 산문 안 외곽(연무장)
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, `발견 즉시 적대여야 함 (stage=${S.sectAlert.stage})`);
  assert.ok(S.npcs.some((n) => n.hostileT > 0), "제자가 공격 태세");
  // 위장하면 낭인 취급이라 무단 진입 경고까지만, 위장을 풀면 즉시 적대
  S.player.disguised = true;
  for (let i = 0; i < 30 * 7; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, `위장 시 무단 진입 경고 (stage=${S.sectAlert.stage})`);
  S.player.disguised = false;
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, "위장 풀리면 즉시 적대");
});

check("문파 적대: 자기 문파는 환영(평온), 정파인이 마교 본산은 즉시 적대", () => {
  S.faction = "jeongpa"; S.player.standing = 30;
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 11.66, -81.2); // 핵심 구역도 소속원은 자유 출입
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "자기 문파 평온");
  loadLocation("magyo_hq", "travel");
  S.player.pos.set(0, 0.4, 26.32);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, "정파인 마교 본산 즉시 적대");
});

check("문파 적대: 문파 내 목격 살인 → 전체 적대 + 장로 등장 + 원한 기록", () => {
  S.faction = "nangin"; S.player.standing = 15; S.player.hp = 100;
  S.sectGrudges = {}; S.factionGrudges = {};
  loadLocation("huashan", "travel");
  const victim = S.npcs.find((n) => n.role === "martial");
  const witness = S.npcs.find((n) => n !== victim && n.active);
  victim.downed = true; victim.hp = 1;
  S.player.pos.set(victim.pos.x + 1, victim.pos.y, victim.pos.z);
  witness.pos.set(victim.pos.x + 3, victim.pos.y, victim.pos.z); // 목격자 배치
  tryInteract(); // 확인 사살
  assert.equal(victim.dead, true);
  assert.equal(S.sectAlert.stage, 3, "문파 전체 적대");
  assert.ok(S.npcs.some((n) => n.isElder && n.hostileT > 0), "장로 등장·공격 태세");
  assert.ok((S.sectGrudges.huashan || 0) >= 60, `원한 기록 ${S.sectGrudges.huashan}`);
  assert.ok((S.factionGrudges.jeongpa || 0) > 0, "정파 전체로 소문 원한");
  // 다른 정파 문파에서도 경계가 오른다
  loadLocation("wudang", "travel");
  S.player.pos.set(0, 0, 92.4); // 산 아래 마을에서도 소문 경계는 오른다
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(S.sectAlert.stage >= 1, `타 문파 경계 (stage=${S.sectAlert.stage})`);
  S.sectGrudges = {}; S.factionGrudges = {};
});

check("문파 적대: 아무도 못 본 살인은 즉시 적대가 아니다 (흔적만)", () => {
  S.faction = "nangin"; S.player.standing = 15;
  S.npcPersist = {}; // 앞 체크의 사망 기록 초기화
  loadLocation("huashan", "travel");
  const victim = S.npcs.find((n) => n.role === "martial" && !n.dead);
  victim.downed = true; victim.hp = 1; victim.active = true;
  for (const n of S.npcs) if (n !== victim) n.pos.set(35, 0, 35); // 목격자 없음
  S.player.pos.set(victim.pos.x + 1, victim.pos.y, victim.pos.z);
  const traces0 = S.traces.length;
  tryInteract();
  assert.equal(victim.dead, true);
  assert.ok(S.sectAlert.stage < 3, `즉시 적대 아님 (stage=${S.sectAlert.stage})`);
  assert.ok(S.traces.length > traces0, "흔적은 남는다");
});

check("문파 적대: 도시 마교인은 순찰 공격 + 일반인 도망, 사파 본거지는 막기만", () => {
  S.faction = "magyo"; S.player.standing = -20; S.player.disguised = false;
  S.sectGrudges = {}; S.factionGrudges = {}; S.npcPersist = {};
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 25.2);
  // 순찰/무림인을 가까이, 일반인도 가까이 배치
  const patrol = S.npcs.find((n) => n.job === "patrol" || n.role === "martial");
  const commoner = S.npcs.find((n) => n.role === "commoner" && n.active);
  if (patrol) patrol.pos.set(3, patrol.pos.y, 18);
  if (commoner) commoner.pos.set(-3, commoner.pos.y, 18);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, `도시 마교인 적대 (stage=${S.sectAlert.stage})`);
  assert.ok(S.npcs.some((n) => n.hostileT > 0), "순찰/협객이 공격 태세");
  assert.ok(!commoner || commoner.fleeT > 0 || commoner.pos.distanceTo(S.player.pos) > 3,
    "일반인은 도망");
  // 사파 본거지: 마교인도 신용 낮으면 경계로 막기만 (즉시 공격 아님)
  S.player.credit = 5;
  loadLocation("nokrim", "travel");
  S.player.pos.set(0, 0, 25.2);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 1, `사파 본거지 경계 (stage=${S.sectAlert.stage})`);
  S.faction = "nangin"; S.player.standing = 15;
});

check("HUD 정리: 압축 칩·접이식 상세·경계 칩", () => {
  const html = readFileSync(new URL("index.html", root), "utf8");
  for (const id of ["chips", "alertChip", "btnDetail", "detailPanel"])
    assert.ok(html.includes(`id="${id}"`), `${id} 존재`);
  // 배속/조작법은 상세 패널 안에 있다 (상단 상시 노출 아님)
  const panel = html.slice(html.indexOf('id="detailPanel"'), html.indexOf('id="questLine"'));
  assert.ok(panel.includes('id="speedPanel"') && panel.includes('id="help"'));
  S.faction = "magyo"; loadLocation("huashan", "travel");
  S.player.pos.set(0, 5.91, -25.2);
  for (let i = 0; i < 30; i++) step(1 / 30);
  uiMod.updateHud();
  assert.notEqual(elements.get("alertChip").style.display, "none", "적대 칩 표시");
  assert.ok(elements.get("alertChip").textContent.includes("적대"));
});

check("문파 거점 확장+산문 허락: 마을 공개·외곽 허락·핵심 소속원만·만료·세이브", () => {
  // 코어/게임 패리티
  const accessInput = { playerFaction: "jeongpa", hubFaction: "jeongpa",
    isMember: false, tier: "guest", hasPermit: false, disguised: false, sectGrudge: 0 };
  assert.deepEqual(sectAccessMod.sectAccessDecision(accessInput),
    coreSectAccess.sectAccessDecision(accessInput));
  const permitInput = { ...accessInput, purpose: "quest", standing: 15, credit: 20,
    knownCriminal: false, alliedGrudge: 0 };
  assert.deepEqual(sectAccessMod.permitDecision(permitInput),
    coreSectAccess.permitDecision(permitInput));
  assert.deepEqual(sectAccessMod.sanitizeSectVisits({ huashan: { purpose: "quest",
    grantedAtGameMin: 0, expiresAtGameMin: 1440 }, x: 1 }, ["huashan"]),
    coreSectAccess.sanitizeSectVisits({ huashan: { purpose: "quest",
      grantedAtGameMin: 0, expiresAtGameMin: 1440 }, x: 1 }, ["huashan"]));

  // 8개 산악 문파 규모·구성 (화산·무당·소림 대표 확인 + 전 문파 로딩)
  for (const id of ["shaolin", "wudang", "huashan", "emei", "kunlun",
      "kongtong", "qingcheng", "diancang"]) {
    const layout = hubLayoutOf(id);
    assert.ok(layout && layout.bounds.maxX - layout.bounds.minX >= 120 &&
      layout.bounds.maxZ - layout.bounds.minZ >= 160, `${id} 규모`);
    assert.equal(hubArrivalRadius(id), 123);
    loadLocation(id, "travel");
    assert.ok(S.npcs.length >= 36, `${id} NPC ${S.npcs.length}`);
    assert.ok(S.openBuildings.length >= 20, `${id} 열린 건물 ${S.openBuildings.length}`);
    assert.ok(S.npcs.some((n) => n.job === "guard"), `${id} 산문지기`);
    assert.ok(S.npcs.some((n) => n.job === "innkeeper" && n.zone === "village"),
      `${id} 마을 객잔`);
  }
  console.log(`    sect hubs=8 npcs=${S.npcs.length} open=${S.openBuildings.length}`);

  // 낭인: 마을은 평온, 허락 없이 외곽 진입하면 경고, 물러나면 가라앉는다
  S.faction = "nangin"; S.player.standing = 15; S.player.credit = 20;
  S.player.disguised = false; S.player.hp = 100; S.player.gold = 200;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.sectGrudges = {}; S.factionGrudges = {}; S.sectVisits = {}; S.npcPersist = {};
  S.gameMin = 600;
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 0, 92.4); // 화음촌
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "마을은 공개·평온");
  assert.equal(zoneKindAt(0, 92.4), "sect_village");
  // 마을 상점·식사·의뢰로 초보 성장 가능
  const innkeeper = npc("huashan_innkeeper");
  assert.ok(economyMod.shopContextForNpc(innkeeper), "마을 객잔 상점");
  let questOffers = 0;
  for (let period = 0; period < 24; period++) {
    S.gameMin = period * quests.QUEST_REFRESH_GAME_MIN + 540;
    questOffers += quests.questDefsHere().length;
  }
  assert.ok(questOffers > 0, `거점 내 의뢰 풀 ${questOffers}건`);
  S.gameMin = 600;
  S.player.pos.set(0, 5.91, -25.2); // 허락 없이 연무장(외곽) 진입
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, `무단 진입 경고 stage=${S.sectAlert.stage}`);
  S.player.pos.set(0, 0, 92.4); // 마을로 물러남
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(S.sectAlert.stage <= 1, `물러나면 가라앉음 stage=${S.sectAlert.stage}`);

  // 산문지기에게 목적별 허락을 받으면 외곽은 평온, 핵심은 여전히 제한
  const guard = npc("huashan_guard1");
  S.player.pos.set(guard.pos.x + 1.2, guard.pos.y, guard.pos.z);
  tryInteract();
  clickMenuOption("산문 출입 허락 청하기 — 의뢰·용무");
  assert.ok(S.sectVisits.huashan, "허락 기록");
  assert.equal(S.sectVisits.huashan.purpose, "quest");
  S.player.pos.set(0, 5.91, -25.2);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "허락받은 손님 외곽 평온");
  S.player.pos.set(0, 11.66, -81.2); // 핵심 구역
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "손님 핵심 구역 제한 경고");
  S.player.pos.set(0, 5.91, -25.2);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(S.sectAlert.stage <= 1, "외곽으로 물러나면 가라앉음");
  // 허락 만료 후 외곽에 남아 있으면 다시 경고
  S.gameMin = S.sectVisits.huashan.expiresAtGameMin + 1;
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "허락 만료 경고");

  // 같은 정파 다른 문파(무당 소속)가 화산 산문에서 허락받는 것도 된다
  S.faction = "jeongpa"; S.gameMin = 600; S.sectVisits = {};
  S.affiliation = { originId: "origin_wudang", sectId: "wudang",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  loadLocation("huashan", "travel");
  const guard2 = npc("huashan_guard1");
  S.player.pos.set(guard2.pos.x + 1.2, guard2.pos.y, guard2.pos.z);
  tryInteract();
  clickMenuOption("산문 출입 허락 청하기 — 구경·참배");
  assert.ok(S.sectVisits.huashan, "같은 정파 허락");
  // 사파는 신용이 낮으면 거부, 높으면 손님 허락
  S.faction = "sapa"; S.player.credit = 10; S.sectVisits = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.equal(sectAccessMod.requestSectPermit(locationById("huashan"),
    "quest", "산문지기").granted, false, "사파 신용 부족 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("huashan"),
    "quest", "산문지기").granted, true, "사파 신용 손님 허락");
  // 소속원은 핵심까지 자유, 허락 메뉴 없음
  S.faction = "jeongpa"; S.sectVisits = {};
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 11.66, -81.2);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "소속원 핵심 평온");
  assert.equal(sectAccessMod.gateMenuOptions(npc("huashan_guard1"),
    locationById("huashan")).length, 0, "소속원은 허락 메뉴 없음");

  // 세이브 왕복: 허락 유지, 구버전은 빈 허락
  S.sectVisits = { huashan: sectAccessMod.makePermit("huashan", "teaching", 600) };
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.sectVisits.huashan.purpose, "teaching");
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  S.sectVisits = {};
  saveMod.applySaveData(saved);
  assert.equal(S.sectVisits.huashan.purpose, "teaching", "허락 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.sectVisits;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.sectVisits, {}, "구버전은 허락 없음");
  S.faction = "nangin"; S.player.standing = 15; S.sectVisits = {};
  S.horse = { rented: false, mounted: false }; S.player.dashT = 0;
  S.revenge = null; S.accusation = null; S.gameMin = 600;
  S.player.hp = 100; S.player.downed = false; S.player.disguised = false;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
});

check("문파 생활 분기: 소속원 일상·손님 객전 범위·외인 막힘 대사", () => {
  for (const input of [
    { relation: "member", tier: "core", hasPermit: false },
    { relation: "same_faction", tier: "guest", hasPermit: true, purpose: "teaching" },
    { relation: "outsider", tier: "guest", hasPermit: false },
    { relation: "blood_enemy", tier: "guest", hasPermit: true },
  ]) assert.deepEqual(sectAccessMod.sectLifeAccess(input),
    coreSectAccess.sectLifeAccess(input));
  const menuLabels = () => elements.get("menuBtns").children.map((b) => b.textContent);
  const talk = (id) => { const n = npc(id);
    S.player.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z); tryInteract();
    return menuLabels(); };
  // 외인(낭인, 허락 없음): 사문 안쪽 NPC 메뉴에 막힌 이유가 보이고 일상은 없다
  S.faction = "nangin"; S.gameMin = 600; S.sectVisits = {}; S.sectAlert = null;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  loadLocation("huashan", "travel");
  S.sectAlert = { stage: 0, hubId: "huashan", reason: "", intrusionT: 0 };
  for (const n of S.npcs) n.memories = [];
  let labels = talk("huashan_npc1"); // 연무장 사형
  assert.ok(labels.some((l) => l.includes("무공 전수 청하기 — 외인은 불가")), labels.join("|"));
  assert.ok(!labels.some((l) => l.includes("연무장 수련")), "외인 연무장 수련 없음");
  assert.ok(systemsMod.npcLine(npc("huashan_npc1")).includes("산문지기"), "외인 대사");
  labels = talk("huashan_librarian");
  assert.ok(labels.some((l) => l.includes("장서각 열람 — 외인은 불가")), labels.join("|"));
  // 허락받은 같은 정파 손님: 전수·대련·식사는 열리고 숙소·장서각은 막힌다
  S.faction = "jeongpa";
  S.affiliation = { originId: "origin_wudang", sectId: "wudang",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  S.sectVisits = { huashan: sectAccessMod.makePermit("huashan", "teaching", S.gameMin) };
  loadLocation("huashan", "travel");
  labels = talk("huashan_npc1");
  assert.ok(labels.some((l) => l.includes("🙏 무공 전수 청하기") &&
    !l.includes("불가")), labels.join("|"));
  assert.ok(labels.some((l) => l.includes("⚔ 비무 신청") && !l.includes("불가")));
  assert.ok(systemsMod.npcLine(npc("huashan_npc1")).includes("같은 진영의 손님"));
  labels = talk("huashan_librarian");
  assert.ok(labels.some((l) => l.includes("장서각 열람 — 외인은 불가")), "손님도 장서각 불가");
  labels = talk("huashan_host");
  assert.ok(labels.some((l) => l.includes("사문 숙소 이용하기 — 외인은 불가")), labels.join("|"));
  // 소속원: 연무장 수련·장서각·숙소 운기가 열리고 실제로 숙련이 오른다
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 40, joinedAtGameMin: 0, former: [] };
  S.sectVisits = {};
  martialMod.sanitizeMartial({ learned: { huashan_wildgoose_sword: { xp: 0, stage: 1 } },
    focus: "huashan_wildgoose_sword", teacherCd: {}, permissions: [] },
    martialMod.martialArtDefs().map((a) => a.id));
  S.martial = martialMod.sanitizeMartial({ learned: { huashan_wildgoose_sword: { xp: 0, stage: 1 } },
    focus: "huashan_wildgoose_sword", teacherCd: {}, permissions: [] },
    martialMod.martialArtDefs().map((a) => a.id));
  loadLocation("huashan", "travel");
  labels = talk("huashan_npc1");
  assert.ok(labels.some((l) => l.includes("연무장 수련")), labels.join("|"));
  clickMenuOption("연무장 수련");
  assert.ok(S.martial.learned.huashan_wildgoose_sword.xp > 0, "연무장 수련 숙련 상승");
  labels = talk("huashan_librarian");
  assert.ok(labels.some((l) => l.includes("📚 서가 열람") && !l.includes("불가")));
  const xpBefore = S.martial.learned.huashan_wildgoose_sword.xp;
  clickMenuOption("서가 열람");
  assert.ok(S.martial.learned.huashan_wildgoose_sword.xp > xpBefore, "장서각 숙련 상승");
  labels = talk("huashan_host");
  assert.ok(labels.some((l) => l.includes("사문 숙소에서 운기조식")), labels.join("|"));
  S.faction = "nangin"; S.sectVisits = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
});

check("운기조식 장소 제한: 길 위 차단·객실·문파 숙소·사부 거주·세이브", () => {
  for (const places of [{}, { innRoom: true }, { sectDormitory: true },
      { masterResidence: true }, { magyoDormitory: true }])
    assert.deepEqual(meditationMod.meditationDecision(places),
      coreMeditation.meditationDecision(places));
  // 항주 길 위: 운기 차단 + 안내
  S.faction = "nangin"; S.gameMin = 600; S.innRoom = null; S.playerSect = null;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  loadLocation("hangzhou", "travel");
  S.player.meditating = false; S.horse.mounted = false;
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, false, "길 위 운기 차단");
  // 객실 빌리면 운기 가능, 만료되면 다시 차단
  S.player.gold = 100;
  const innkeeper = S.npcs.find((n) => n.job === "innkeeper" && n.active) ||
    S.npcs.find((n) => n.job === "innkeeper");
  assert.ok(innkeeper, "항주 객잔 주인");
  S.player.pos.set(innkeeper.pos.x + 1.2, innkeeper.pos.y, innkeeper.pos.z);
  tryInteract();
  clickMenuOption("객실 빌리기");
  assert.ok(S.innRoom && S.innRoom.hubId === "hangzhou", "객실 기록");
  assert.equal(S.player.gold, 100 - meditationMod.INN_ROOM_COST);
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, true, "객잔 방 운기 가능");
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, false);
  const savedRoom = { ...S.innRoom };
  S.gameMin = S.innRoom.untilGameMin + 1;
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, false, "객실 만료 후 차단");
  // 화산 소속원: 산 아래 마을에서는 불가, 산문 안쪽 숙소에서는 가능
  S.faction = "jeongpa"; S.gameMin = 600; S.innRoom = null;
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 40, joinedAtGameMin: 0, former: [] };
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 0, 92.4);
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, false, "산 아래 마을 운기 불가");
  S.player.pos.set(0, 5.91, -25.2);
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, true, "문파 숙소 운기 가능");
  actionsMod.toggleMeditation();
  // 사파 사부 거주 공간: 독왕 본거지(성도) 소속원이면 가능
  S.faction = "sapa";
  S.affiliation = { originId: "origin_poison_master", sectId: "poison_master",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  loadLocation("chengdu", "travel");
  actionsMod.toggleMeditation();
  assert.equal(S.player.meditating, true, "사부 거주 공간 운기 가능");
  actionsMod.toggleMeditation();
  // 세이브 왕복: 객실 유지, 구버전은 없음
  S.innRoom = savedRoom;
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.deepEqual(saved.innRoom, savedRoom);
  S.innRoom = null;
  saveMod.applySaveData(saved);
  assert.deepEqual(S.innRoom, savedRoom, "객실 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.innRoom;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(S.innRoom, null, "구버전은 객실 없음");
  S.faction = "nangin"; S.gameMin = 600;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
});

check("산 지형: 마을에서 산길로 외곽·핵심까지, 길 밖은 느리다", () => {
  S.faction = "jeongpa"; S.player.standing = 30; S.player.hp = 100;
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  S.sectGrudges = {}; S.factionGrudges = {}; S.npcPersist = {};
  loadLocation("huashan", "travel");
  const walk = (key, until, maxTicks = 1400) => {
    keys[key] = true;
    for (let i = 0; i < maxTicks && !until(); i++) step(1 / 30);
    keys[key] = false;
  };
  // 산 아래 마을에서 산문·외곽을 지나 핵심 구역까지 걸어 오른다 (계단 절벽 없음)
  S.player.pos.set(0, 0, 86.8); S.player.vy = 0;
  walk("KeyW", () => S.player.pos.z <= 0);
  assert.ok(S.player.pos.y > 4.8, `외곽 도착 y=${S.player.pos.y} z=${S.player.pos.z}`);
  walk("KeyW", () => S.player.pos.z <= -75.6);
  assert.ok(S.player.pos.y > 11.2, `핵심 도착 y=${S.player.pos.y} z=${S.player.pos.z}`);
  // 길 밖 거친 비탈은 산길보다 느리다
  const measure = (x) => {
    S.player.pos.set(x, groundHeight(x, 40.6, 99), 40.6); S.player.vy = 0;
    keys.KeyW = true;
    for (let i = 0; i < 60; i++) step(1 / 30);
    keys.KeyW = false;
    return 40.6 - S.player.pos.z;
  };
  const pathDist = measure(0), roughDist = measure(16.8);
  assert.ok(roughDist < pathDist * 0.75,
    `거친 비탈이 느려야 함 path=${pathDist.toFixed(1)} rough=${roughDist.toFixed(1)}`);
  assert.equal(terrainAt(0, 40.6, 99).kind, "path");
  assert.equal(terrainAt(16.8, 40.6, 99).kind, "rough");
});

check("산 지형: 급경사는 못 오르고 미끄러지며, 경공 대시로 오른다", () => {
  S.faction = "jeongpa"; S.player.hp = 100; S.player.energy = 100;
  loadLocation("huashan", "travel");
  // 검증용 급비탈 (경사도 1.0, 약 45°)
  addRamp(-24, -16, 14, 19, "z", 5, 0, "rough");
  S.player.pos.set(-20, 2.5, 16.5); S.player.vy = 0; S.player.dashT = 0;
  keys.KeyW = true; // 북쪽 오르막 시도
  for (let i = 0; i < 60; i++) step(1 / 30);
  keys.KeyW = false;
  assert.ok(S.player.pos.z > 16.5, `급경사에서 미끄러져 내려감 z=${S.player.pos.z}`);
  assert.ok(S.player.pos.y < 2.5, `오르지 못함 y=${S.player.pos.y}`);
  // 경공 대시로는 급경사를 오른다
  S.player.pos.set(-20, 0.5, 18.5); S.player.vy = 0; S.player.energy = 100;
  S.player.dashCooldownT = 0;
  assert.ok(tryDash(0, -1), "대시 시작");
  for (let i = 0; i < 20; i++) step(1 / 30);
  assert.ok(S.player.pos.z < 16, `대시로 급경사 오름 z=${S.player.pos.z}`);
  assert.ok(S.player.pos.y > 1.5, `대시로 높이 오름 y=${S.player.pos.y}`);
});

check("낙하: 비탈 착지는 미끄러지며 무사하고, 경공 대시+도약·물 위 달리기", () => {
  S.faction = "jeongpa"; S.player.hp = 100; S.player.downed = false;
  loadLocation("huashan", "travel");
  S.player.pos.set(16.8, 12.5, 40.6); S.player.vy = 0; S.player.airPeakY = null; // 거친 비탈 위 10m 낙하
  for (let i = 0; i < 180 && S.player.airPeakY != null; i++) step(1 / 30);
  assert.ok(!S.player.downed && S.player.hp >= 90,
    `비탈 착지 경감 hp=${S.player.hp} downed=${S.player.downed}`);
  // 도약은 별도, 대시 중 도약이 더 높다
  loadLocation("inn_village", "travel");
  S.player.pos.set(0, 0, 21); S.player.vy = 0; S.player.energy = 100;
  tryLeap();
  let peak = 0;
  for (let i = 0; i < 40; i++) { step(1 / 30); peak = Math.max(peak, S.player.pos.y); }
  assert.ok(peak > 2 && peak < 3.2, `일반 도약 정점 ${peak.toFixed(2)}m`);
  S.player.pos.set(0, 0, 21); S.player.vy = 0; S.player.energy = 100; S.player.dashCooldownT = 0;
  assert.ok(tryDash(0, -1));
  tryLeap();
  peak = 0;
  for (let i = 0; i < 40; i++) { step(1 / 30); peak = Math.max(peak, S.player.pos.y); }
  assert.ok(peak > 3.2, `대시+도약 정점 ${peak.toFixed(2)}m (지붕 오르기 가능)`);
  // 물 위 달리기: 항주 운하를 경공 대시로 건넌다
  S.faction = "nangin"; S.player.standing = 15;
  loadLocation("hangzhou", "travel");
  S.player.pos.set(117.6, 0, 28); S.player.vy = 0; S.player.energy = 100; S.player.dashCooldownT = 0;
  assert.ok(tryDash(1, 0), "운하 쪽 대시");
  for (let i = 0; i < 16; i++) step(1 / 30);
  assert.ok(S.player.pos.x > 122, `수면 위를 달려 운하 진입 x=${S.player.pos.x}`);
  assert.ok(S.player.pos.y < 0.6 && !S.player.downed, `수면 유지 y=${S.player.pos.y}`);
});


check("낙양·개봉·서안·소주·성도 확장: 데이터 레이아웃 도시 로딩 (구역·열린 건물·NPC)", () => {
  for (const id of ["luoyang", "kaifeng", "xian", "suzhou", "chengdu"]) {
    const layout = hubLayoutOf(id);
    assert.ok(layout, `${id} 레이아웃 없음`);
    assert.ok(layout.zones.length >= 5, `${id} zones=${layout.zones.length}`);
    loadLocation(id, "travel");
    assert.equal(S.locationId, id);
    assert.ok(S.npcs.length >= 70, `${id} npcs=${S.npcs.length}`);
    assert.ok(S.openBuildings.length >= 35, `${id} open=${S.openBuildings.length}`);
    assert.ok(hubArrivalRadius(id) > 90, `${id} 도착 반경 ${hubArrivalRadius(id)}`);
  }
});

check("서안 확장: 서역상단 회관·구역 분위기·시설 서비스·의뢰 풀·프리뷰·경계", () => {
  S.gameMin = 600; // 낮 10시: 약방 영업 + 상단주 근무 (일과 연동)
  const layout = hubLayoutOf("xian");
  assert.ok(layout, "서안 레이아웃 없음 (템플릿 폴백 아님)");
  assert.equal(layout.bounds.maxX - layout.bounds.minX, 308);
  assert.equal(layout.bounds.maxZ - layout.bounds.minZ, 294);
  assert.equal(layout.zones.length, 6);
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|접경구역/.test(z.name)),
    "HUD 구역명은 장소명만");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" &&
    (e.z === -67.2 || e.x === -78.4 || e.x === 78.4)).every((e) => !e.sign),
    "경계 문 간판 없음 (등롱·깃발 분위기로 읽힌다)");
  loadLocation("xian", "travel");
  assert.equal(S.locationId, "xian");
  assert.ok(S.npcs.length >= 95, `npcs=${S.npcs.length}`);
  assert.ok(S.openBuildings.length >= 50, `open=${S.openBuildings.length}`);
  assert.equal(hubArrivalRadius("xian"), 165);
  assert.ok(hubPreviewRadius("xian") > hubArrivalRadius("xian") + 80);
  // 구역 판정: 관아 거리/서시 뒷골목/주작대로 시전/동시 거리/남문
  assert.equal(zoneKindAt(0, -120.4), "orthodox");
  assert.equal(zoneKindAt(-123.2, -2.8), "alley");
  assert.equal(zoneKindAt(0, 16.8), "border");
  assert.equal(zoneKindAt(109.2, 16.8), "market");
  assert.equal(zoneKindAt(0, 140), "gate");
  assert.ok(inAlley(-123.2, -2.8) && !inAlley(0, 16.8));
  // 고유 시설: 서역상단 회관 열린 문으로 걸어 들어가고 상단주·통역이 상주한다
  const caravan = S.openBuildings.find((b) => b.sign === "서역상단 회관");
  assert.ok(caravan && caravan.facility === "caravan", "서역상단 회관 열린 건물");
  const chief = npc("xa_caravan_chief"), interpreter = npc("xa_interpreter");
  assert.equal(chief.job, "bureau_chief");
  assert.equal(interpreter.job, "informant");
  assert.equal(scheduleMod.scheduleAt(chief, 600).activity, "work", "상단주 낮 근무");
  assert.equal(scheduleMod.scheduleAt(interpreter, 22 * 60).activity, "work", "통역 밤 근무");
  const p = S.player;
  p.pos.set(-112, 0, -2.8); // 서시 광장에서 회관 문(동쪽, x=-84) 앞
  for (let i = 0; i < 140; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -119, `회관 문 통과 실패 x=${p.pos.x}`);
  updateOccluders(new THREE.Vector3(p.pos.x, 1.7, p.pos.z));
  assert.ok(caravan.roofMeshes.every((m) => m.material.transparent && m.material.opacity < 0.2),
    "회관 실내 지붕이 반투명해야 한다");
  // 시설 서비스: 서안약방 치료
  S.player.hp = 40; S.player.gold = 100;
  talkTo("xa_pharmacist_n", "치료받기");
  assert.ok(S.player.hp >= 95, `hp=${S.player.hp}`);
  // 퀘스트 풀 연동: 여러 시점에서 서안 NPC가 의뢰인이 되는 가용 의뢰가 생긴다
  const givers = new Set(); let offers = 0;
  for (let i = 0; i < 24; i++) {
    const defs = quests.questDefsHere(600 + i * 360);
    offers += defs.length;
    for (const d of defs) givers.add(d.giver);
  }
  assert.ok(offers > 0, `서안 가용 의뢰 ${offers}건`);
  assert.ok([...givers].some((g) => String(g).startsWith("xa_")),
    `서안 의뢰인 ${[...givers].join(",")}`);
  S.gameMin = 600;
  // 프리뷰 실루엣이 레이아웃에서 생성된다
  const g = buildHubPreview(locationById("xian"));
  let meshes = 0;
  g.traverse((o) => { if (o.isMesh || o.isPoints) meshes++; });
  assert.ok(meshes <= 3, `preview meshes=${meshes}`);
  // 경계 이탈: 남문 밖에서 야외로 나가고, 도착 반경 오프셋은 bounds 안으로 클램프
  loadLocation("xian", "travel");
  S.player.pos.set(0, 0, 144.2);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "서안 남문 밖 야외 전환 실패");
  loadLocation("xian", "travel", { x: 0, z: 165 });
  assert.ok(S.player.pos.z <= 147, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null);
  console.log(`    xian npcs=${S.npcs.length} open=${S.openBuildings.length} ` +
    `previewMeshes=${meshes} questOffers24=${offers} givers=${givers.size}`);
});

check("소주 확장: 운하 다리·직조국·뱃사공·의뢰 풀·프리뷰·경계", () => {
  S.gameMin = 600; // 낮 10시: 약방 영업 + 직조국 행수 근무 (일과 연동)
  const layout = hubLayoutOf("suzhou");
  assert.ok(layout, "소주 레이아웃 없음 (템플릿 폴백 아님)");
  assert.equal(layout.bounds.maxX - layout.bounds.minX, 308);
  assert.equal(layout.bounds.maxZ - layout.bounds.minZ, 294);
  assert.equal(layout.zones.length, 7);
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|접경구역/.test(z.name)),
    "HUD 구역명은 장소명만");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" &&
    (e.z === -67.2 || e.x === -78.4)).every((e) => !e.sign),
    "경계 문 간판 없음 (등롱·깃발·운하로 읽힌다)");
  const canal = layout.elements.find((e) => e.kind === "canal");
  assert.ok(canal && canal.bridges.length === 6, "운하 다리 6곳");
  loadLocation("suzhou", "travel");
  assert.equal(S.locationId, "suzhou");
  assert.ok(S.npcs.length >= 100, `npcs=${S.npcs.length}`);
  assert.ok(S.openBuildings.length >= 45, `open=${S.openBuildings.length}`);
  assert.equal(hubArrivalRadius("suzhou"), 165);
  assert.ok(hubPreviewRadius("suzhou") > hubArrivalRadius("suzhou") + 80);
  // 구역 판정: 부학 거리/산당가 뒷골목/관전가 시전/운하/정원 거리/남문
  assert.equal(zoneKindAt(0, -120.4), "orthodox");
  assert.equal(zoneKindAt(-123.2, -2.8), "alley");
  assert.equal(zoneKindAt(0, 16.8), "border");
  assert.equal(zoneKindAt(91, 16.8), "canal");
  assert.equal(zoneKindAt(123.2, -2.8), "residential");
  assert.equal(zoneKindAt(0, 140), "gate");
  assert.ok(inAlley(-123.2, -2.8) && !inAlley(0, 16.8));
  // 운하 물 충돌은 다리 구간만 비어 있다 (다리로 건너고, 물로는 못 건넌다)
  const waterAtPoint = (x, z) => colliders.some((c) => c.water &&
    x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ);
  assert.ok(waterAtPoint(91, 0), "다리 아닌 운하 물 충돌");
  assert.ok(!waterAtPoint(91, 16.8), "다리 위는 물 충돌 없음");
  assert.ok(waterAt(91, 16.8), "운하 물 구역 판정");
  const p = S.player;
  p.pos.set(82.6, 0.8, 16.8); // 서쪽 물가에서 다리를 건너 동쪽 물가로
  for (let i = 0; i < 320; i++) { p.pos.x += 0.06; resolveColliders(p.pos, 0.42, 0.8); }
  assert.ok(p.pos.x > 100, `다리 건너기 실패 x=${p.pos.x}`);
  // 고유 시설: 강남직조국 열린 문으로 걸어 들어가고 행수·장인이 상주한다
  const silkWorks = S.openBuildings.find((b) => b.sign === "강남직조국");
  assert.ok(silkWorks && silkWorks.facility === "silk", "강남직조국 열린 건물");
  const chief = npc("sz_silk_chief"), artisan = npc("sz_silk_artisan");
  assert.equal(chief.job, "merchant");
  assert.equal(artisan.job, "merchant");
  assert.equal(scheduleMod.scheduleAt(chief, 600).activity, "work", "직조국 행수 낮 근무");
  p.pos.set(42, 0, 36.4); // 직조국 문(서쪽, x=34) 앞
  for (let i = 0; i < 140; i++) { p.pos.x += 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x > 49, `직조국 문 통과 실패 x=${p.pos.x}`);
  updateOccluders(new THREE.Vector3(p.pos.x, 1.7, p.pos.z));
  assert.ok(silkWorks.roofMeshes.every((m) => m.material.transparent && m.material.opacity < 0.2),
    "직조국 실내 지붕이 반투명해야 한다");
  // 뱃사공이 운하 물가에 있고 배편 메뉴가 열린다 (소주 운하 나루터)
  const boatmen = S.npcs.filter((n) => n.job === "boatman" && n.active);
  assert.ok(boatmen.length >= 2, `뱃사공 ${boatmen.length}명`);
  assert.ok(portAtHub("suzhou"), "소주 나루터");
  assert.ok(riverMod.portBoatmanMenuOptions(boatmen[0]).length > 0, "배편 메뉴");
  // 시설 서비스: 소주약방 치료
  S.player.hp = 40; S.player.gold = 100;
  talkTo("sz_pharmacist_n", "치료받기");
  assert.ok(S.player.hp >= 95, `hp=${S.player.hp}`);
  // 퀘스트 풀 연동: 여러 시점에서 소주 NPC가 의뢰인이 되는 가용 의뢰가 생긴다
  const givers = new Set(); let offers = 0;
  for (let i = 0; i < 24; i++) {
    const defs = quests.questDefsHere(600 + i * 360);
    offers += defs.length;
    for (const d of defs) givers.add(d.giver);
  }
  assert.ok(offers > 0, `소주 가용 의뢰 ${offers}건`);
  assert.ok([...givers].some((g) => String(g).startsWith("sz_")),
    `소주 의뢰인 ${[...givers].join(",")}`);
  S.gameMin = 600;
  // 프리뷰 실루엣이 레이아웃에서 생성된다 (운하·다리 포함)
  const g = buildHubPreview(locationById("suzhou"));
  let meshes = 0;
  g.traverse((o) => { if (o.isMesh || o.isPoints) meshes++; });
  assert.ok(meshes <= 3, `preview meshes=${meshes}`);
  // 경계 이탈: 남문 밖에서 야외로 나가고, 도착 반경 오프셋은 bounds 안으로 클램프
  loadLocation("suzhou", "travel");
  S.player.pos.set(0, 0, 144.2);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "소주 남문 밖 야외 전환 실패");
  loadLocation("suzhou", "travel", { x: 0, z: 165 });
  assert.ok(S.player.pos.z <= 147, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null);
  console.log(`    suzhou npcs=${S.npcs.length} open=${S.openBuildings.length} ` +
    `previewMeshes=${meshes} questOffers24=${offers} givers=${givers.size}`);
});

check("성도 확장: 당가 약방 접선·암기방·구역 분위기·의뢰 풀·프리뷰·경계", () => {
  S.gameMin = 600; // 낮 10시: 약방 영업 + 당가 약재상 근무 (일과 연동)
  const layout = hubLayoutOf("chengdu");
  assert.ok(layout, "성도 레이아웃 없음 (템플릿 폴백 아님)");
  assert.equal(layout.bounds.maxX - layout.bounds.minX, 308);
  assert.equal(layout.bounds.maxZ - layout.bounds.minZ, 294);
  assert.equal(layout.zones.length, 6);
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|접경구역/.test(z.name)),
    "HUD 구역명은 장소명만");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" &&
    (e.z === -67.2 || e.x === -78.4 || e.x === 78.4)).every((e) => !e.sign),
    "경계 문 간판 없음 (등롱·깃발 분위기로 읽힌다)");
  loadLocation("chengdu", "travel");
  assert.equal(S.locationId, "chengdu");
  assert.ok(S.npcs.length >= 100, `npcs=${S.npcs.length}`);
  assert.ok(S.openBuildings.length >= 50, `open=${S.openBuildings.length}`);
  assert.equal(hubArrivalRadius("chengdu"), 165);
  assert.ok(hubPreviewRadius("chengdu") > hubArrivalRadius("chengdu") + 80);
  // 구역 판정: 무후사 거리/초당 뒷골목/춘희 시전/금강 거리/남문
  assert.equal(zoneKindAt(0, -120.4), "orthodox");
  assert.equal(zoneKindAt(-123.2, 36.4), "alley");
  assert.equal(zoneKindAt(21, -2.8), "border");
  assert.equal(zoneKindAt(109.2, 16.8), "market");
  assert.equal(zoneKindAt(0, 140), "gate");
  assert.ok(inAlley(-123.2, 36.4) && !inAlley(21, -2.8));
  // 고유 시설: 당가 약방 열린 문으로 걸어 들어가고 약재상·접선책이 상주한다
  const danggaShop = S.openBuildings.find((b) => b.sign === "당가 약방");
  assert.ok(danggaShop && danggaShop.facility === "pharmacy", "당가 약방 열린 건물");
  const pharmacist = npc("cd_dangga_pharmacist"), contact = npc("cd_dangga_contact");
  assert.equal(pharmacist.name, "당가 약재상");
  assert.equal(pharmacist.job, "pharmacist");
  assert.equal(contact.job, "informant");
  assert.equal(scheduleMod.scheduleAt(pharmacist, 600).activity, "work", "약재상 낮 근무");
  assert.equal(scheduleMod.scheduleAt(contact, 22 * 60).activity, "work", "접선책 밤 근무");
  const p = S.player;
  p.pos.set(5.6, 0, -2.8); // 시전 대로에서 약방 문(서쪽, x=11) 앞 — 당가 출신 시작 위치
  for (let i = 0; i < 220; i++) { p.pos.x += 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x > 17, `당가 약방 문 통과 실패 x=${p.pos.x}`);
  updateOccluders(new THREE.Vector3(p.pos.x, 1.7, p.pos.z));
  assert.ok(danggaShop.roofMeshes.every((m) => m.material.transparent && m.material.opacity < 0.2),
    "당가 약방 실내 지붕이 반투명해야 한다");
  // 시설 서비스: 당가 약재상 치료 + 해독단 재고 (독을 아는 집안의 약방)
  S.player.hp = 40; S.player.gold = 100;
  talkTo("cd_dangga_pharmacist", "치료받기");
  assert.ok(S.player.hp >= 95, `hp=${S.player.hp}`);
  assert.equal(economyMod.shopContextForNpc(pharmacist).shop, "pharmacy");
  assert.ok(economyMod.shopStock(economyMod.itemDefs(), "pharmacy")
    .some((it) => it.id === "antidote"), "약방 해독단 재고");
  // 암기 보급: 뒷골목 암기방(암시장)에서 독침을 판다
  const hiddenShop = S.openBuildings.find((b) => b.sign === "암기방");
  assert.ok(hiddenShop && hiddenShop.facility === "blackmarket", "암기방 열린 건물");
  const hiddenOwner = npc("cd_hidden_weapons");
  assert.equal(economyMod.shopContextForNpc(hiddenOwner).shop, "blackmarket");
  assert.ok(economyMod.shopStock(economyMod.itemDefs(), "blackmarket")
    .some((it) => it.id === "poison_needle"), "암기방 독침 재고");
  // 금강 뱃사공이 있어 배편 메뉴가 열린다 (성도 나루터)
  const boatmen = S.npcs.filter((n) => n.job === "boatman" && n.active);
  assert.ok(boatmen.length >= 1, `뱃사공 ${boatmen.length}명`);
  assert.ok(portAtHub("chengdu"), "성도 나루터");
  assert.ok(riverMod.portBoatmanMenuOptions(boatmen[0]).length > 0, "배편 메뉴");
  // 퀘스트 풀 연동: 여러 시점에서 성도 NPC가 의뢰인이 되는 가용 의뢰가 생긴다
  const givers = new Set(); let offers = 0;
  for (let i = 0; i < 24; i++) {
    const defs = quests.questDefsHere(600 + i * 360);
    offers += defs.length;
    for (const d of defs) givers.add(d.giver);
  }
  assert.ok(offers > 0, `성도 가용 의뢰 ${offers}건`);
  assert.ok([...givers].some((g) => String(g).startsWith("cd_")),
    `성도 의뢰인 ${[...givers].join(",")}`);
  S.gameMin = 600;
  // 프리뷰 실루엣이 레이아웃에서 생성된다
  const g = buildHubPreview(locationById("chengdu"));
  let meshes = 0;
  g.traverse((o) => { if (o.isMesh || o.isPoints) meshes++; });
  assert.ok(meshes <= 3, `preview meshes=${meshes}`);
  // 경계 이탈: 남문 밖에서 야외로 나가고, 도착 반경 오프셋은 bounds 안으로 클램프
  loadLocation("chengdu", "travel");
  S.player.pos.set(0, 0, 144.2);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "성도 남문 밖 야외 전환 실패");
  loadLocation("chengdu", "travel", { x: 0, z: 165 });
  assert.ok(S.player.pos.z <= 147, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null);
  console.log(`    chengdu npcs=${S.npcs.length} open=${S.openBuildings.length} ` +
    `previewMeshes=${meshes} questOffers24=${offers} givers=${givers.size}`);
});

check("길 위 표행: 시야 안에서 계속 이동하고, 시야 밖에서도 추상으로 목적지까지 간다", () => {
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 184.8);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "야외 전환");
  S.roadEvents = [];
  const w = S.wilderness;
  const ev = roadMod.createRoadEvent("caravan", {
    worldX: w.worldX + 30, worldZ: w.worldZ,
    originHubId: "hangzhou", destHubId: "kaifeng", heading: -Math.PI / 2,
  });
  const x0 = ev.worldX;
  for (let i = 0; i < 90; i++) step(1 / 30); // 3초: 표행이 실제로 이동 + 메시 스폰
  assert.ok(Math.abs(ev.worldX - x0) + Math.abs(ev.worldZ - w.worldZ) > 4, `표행 이동 ${x0} -> ${ev.worldX},${ev.worldZ}`);
  assert.ok(ev._npcs && ev._npcs.length >= 5, `표행 NPC 메시 ${ev._npcs && ev._npcs.length}`);
  assert.ok(S.npcs.some((n) => n.roadEventId === ev.id), "표행 NPC가 씬에 있음");
  // 플레이어가 멀리 떨어지면 메시는 치워지지만 표행은 계속 간다
  w.worldX -= 400; w.worldZ -= 400;
  const x1 = ev.worldX;
  for (let i = 0; i < 90; i++) step(1 / 30);
  assert.ok(!ev._npcs, "시야 밖 메시 분리");
  assert.ok(Math.abs(ev.worldX - x1) > 2, `추상 진행 ${x1} -> ${ev.worldX}`);
  assert.ok(!ev.resolved, "표행이 사라지지 않음");
});

check("녹림 도망→산채 드러남: 쫓아가면 산채가 나타나고 채주가 합류한다", () => {
  const w = S.wilderness;
  assert.ok(w, "야외 상태 유지");
  S.roadEvents = []; // 표행 도착 보상 등 외부 상태와 분리해 판단만 본다
  S.player.credit = 0; S.player.standing = 0;
  const ev = roadMod.createRoadEvent("bandits", {
    worldX: w.worldX + 20, worldZ: w.worldZ, heading: 0,
  });
  ev.hideoutX = w.worldX + 90; ev.hideoutZ = w.worldZ;
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(ev._npcs && ev._npcs.length === 3, "산적 메시 스폰");
  ev.members[0].down = true; // 한 명 제압 → 도망
  if (ev._npcs[0]) ev._npcs[0].downed = true;
  // 플레이어가 뒤쫓는 상황을 흉내: 산채 근처로 이동하며 틱 진행
  for (let i = 0; i < 900 && ev.state !== "hideout"; i++) {
    w.worldX = ev.worldX - 25; w.worldZ = ev.worldZ;
    S.player.pos.x = ev.worldX - 25 - w.worldX0;
    S.player.pos.z = ev.worldZ - w.worldZ0;
    step(1 / 30);
  }
  assert.equal(ev.state, "hideout", `산채 도달 state=${ev.state}`);
  assert.ok(ev.revealed, "산채 드러남");
  assert.ok(ev.members.some((m) => m.job === "bandit_chief"), "채주 합류");
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(ev._hideoutGroup, "산채 구조물 스폰");
});

check("NPC 행동: 코어/게임 결정 패리티 + 녹림은 상대가 약하면 도망가지 않는다", () => {
  // 규칙 표 미러가 코어와 같은 결정을 내리는지 상황별로 대조
  const scenarios = [
    [{ context: "combat", selfPower: 4, threatPower: 15, hpRatio: 0.25,
       allyDownCount: 2, allyTotalCount: 3, escapeChance: 0.9, distance: 2 },
     { bravery: 0.1, timidity: 0.95, loyalty: 0.1, greed: 0.3, honor: 0.1, vengefulness: 0.2, caution: 0.8 }],
    [{ context: "toll_demand", selfPower: 18, threatPower: 15,
       negotiationValue: 0.9, playerCredit: 80, distance: 5 },
     { bravery: 0.4, timidity: 0.5, loyalty: 0.3, greed: 0.95, honor: 0.1, vengefulness: 0.3, caution: 0.5 }],
    [{ context: "witnessed_crime", selfPower: 10, allyPower: 10, allyCount: 1,
       threatPower: 15, crimeSeverity: 0.2, duty: 0.9, homeGround: true, witnessed: true, distance: 8 },
     coreBehavior.personalityFor("patrol1", "patrol")],
    [{ context: "intrusion", selfPower: 10, allyPower: 30, allyCount: 3,
       threatPower: 15, bloodEnemy: true, homeGround: true, duty: 0.8, distance: 10 },
     coreBehavior.personalityFor("d1", "martial")],
  ];
  for (const [perception, personality] of scenarios) {
    const core = coreBehavior.decideBehavior(perception, personality);
    const game = behaviorMod.decideBehavior(perception, personality);
    assert.equal(game.action, core.action,
      `패리티 ${perception.context}: game=${game.action} core=${core.action}`);
    assert.ok(Math.abs(game.scores[0].score - core.scores[0].score) < 1e-9, "점수 패리티");
  }
  assert.deepEqual(
    behaviorMod.personalityFor("npc_42", "bandit"),
    coreBehavior.personalityFor("npc_42", "bandit"), "성격 패리티");
  // 진영 성향 패리티: 정파 결속/사파 흩어짐/마교 강자지존
  for (const faction of ["jeongpa", "sapa", "magyo"]) {
    assert.deepEqual(
      behaviorMod.personalityFor("npc_7", "martial", {}, faction),
      coreBehavior.personalityFor("npc_7", "martial", {}, faction),
      `진영 성격 패리티 ${faction}`);
    const perception = { context: "combat", selfPower: 8, allyPower: 8,
      allyCount: 2, allyDownCount: 2, allyTotalCount: 4, threatPower: 30,
      hpRatio: 0.7, duty: 0.5, escapeChance: 0.8, distance: 3, faction };
    const personality = coreBehavior.personalityFor("npc1", "martial", {}, faction);
    assert.equal(behaviorMod.decideBehavior(perception, personality).action,
      coreBehavior.decideBehavior(perception, personality).action,
      `진영 결정 패리티 ${faction}`);
  }
  const losing = { context: "combat", selfPower: 8, allyPower: 8, allyCount: 2,
    allyDownCount: 2, allyTotalCount: 4, threatPower: 30, hpRatio: 0.7,
    duty: 0.5, escapeChance: 0.8, distance: 3 };
  assert.equal(behaviorMod.decideBehavior({ ...losing, faction: "jeongpa" },
    behaviorMod.personalityFor("npc1", "martial", {}, "jeongpa")).action, "attack",
    "정파는 열세에서도 뭉쳐 싸운다");
  assert.equal(behaviorMod.decideBehavior({ ...losing, faction: "sapa" },
    behaviorMod.personalityFor("npc1", "martial", {}, "sapa")).action, "flee",
    "사파는 동료가 당하면 흩어진다");

  // 상황 의존성: 한 명 쓰러져도 플레이어가 약하면 녹림은 도망가지 않는다
  const w = S.wilderness;
  assert.ok(w, "야외 상태 유지");
  S.roadEvents = []; // 표행 도착 보상 등 외부 상태와 분리해 판단만 본다
  S.player.credit = 0; S.player.standing = 0;
  const ev = roadMod.createRoadEvent("bandits", {
    worldX: w.worldX + 18, worldZ: w.worldZ, heading: 0,
  });
  ev.hideoutX = w.worldX + 120; ev.hideoutZ = w.worldZ;
  ev.state = "fighting";
  ev.members[0].down = true;
  const hp0 = S.player.hp;
  S.player.hp = 5; // 약해진 플레이어 (폴백 데이터에서도 확실히 약하게)
  S.player.attackBonus = 0; S.player.weaponBuffUntil = 0;
  for (let i = 0; i < 90; i++) step(1 / 30);
  assert.notEqual(ev.state, "fleeing",
    `약한 상대 앞에서는 도망가지 않음 state=${ev.state} behavior=${ev.behaviorAction}`);
  // 플레이어가 멀쩡하면 같은 상황에서 산채로 도망간다
  S.player.hp = S.player.maxHp;
  ev.decideT = 0;
  for (let i = 0; i < 90 && ev.state !== "fleeing"; i++) step(1 / 30);
  assert.equal(ev.state, "fleeing",
    `강한 상대 앞에서는 도망 state=${ev.state} behavior=${ev.behaviorAction}`);
  S.player.hp = hp0;
  S.roadEvents = S.roadEvents.filter((e) => e !== ev);
});

check("경제: 인벤토리·상점 매매·소모품 사용·의뢰 아이템 보상·세이브 포함", () => {
  S.gameMin = 600; // 낮: 상점 영업 중
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  economyMod.resetInventory();
  assert.ok(economyMod.itemDefs().length >= 8,
    `아이템 ${economyMod.itemDefs().length}종 (fetch ${noFetch ? "폴백 내장" : "정상"})`);
  assert.equal(S.inventory.dried_ration, 2);
  assert.equal(S.inventory.wound_powder, 1);
  // 코어/게임 패리티: 가격·상점 매칭·사용 효과
  for (const item of economyMod.itemDefs())
    for (const shop of economyMod.SHOP_KINDS)
      for (const hubKind of ["village", "city", "sect", "seoe"]) {
        assert.equal(economyMod.buyPrice(item, { shop, hubKind }),
          coreEconomy.buyPrice(item, { shop, hubKind }), `매입가 패리티 ${item.id}`);
        assert.equal(economyMod.sellPrice(item, { shop, hubKind }),
          coreEconomy.sellPrice(item, { shop, hubKind }), `판매가 패리티 ${item.id}`);
        assert.ok(economyMod.sellPrice(item, { shop, hubKind }) <
          economyMod.buyPrice(item, { shop, hubKind }), "판매가<매입가");
      }
  assert.deepEqual(
    economyMod.applyItemEffect(economyMod.itemDefById("jerky"),
      { hp: 50, maxHp: 100, energy: 10, injuryT: 0, satietyUntil: 0,
        drunkUntil: 0, weaponBuffUntil: 0, gameMin: 1000 }),
    coreEconomy.applyItemEffect(economyMod.itemDefById("jerky"),
      { hp: 50, maxHp: 100, energy: 10, injuryT: 0, satietyUntil: 0,
        drunkUntil: 0, weaponBuffUntil: 0, gameMin: 1000 }));
  // 약방에서 구매 → 판매 (메뉴 경유, 거래 후 메뉴가 다시 열린다)
  S.player.gold = 500;
  const powder = economyMod.itemDefById("wound_powder");
  const pharmCtx = economyMod.shopContextForNpc(npc("hz_pharmacist"));
  assert.equal(pharmCtx.shop, "pharmacy");
  talkTo("hz_pharmacist", "물건 사고팔기");
  clickMenuOption("사기: 🌿 금창약");
  assert.equal(S.inventory.wound_powder, 2, "구매 후 소지 2개");
  assert.equal(S.player.gold, 500 - economyMod.buyPrice(powder, pharmCtx));
  clickMenuOption("팔기: 🌿 금창약");
  assert.equal(S.inventory.wound_powder, 1, "판매 후 소지 1개");
  assert.ok(S.player.gold < 500, "사고팔면 판매가가 낮아 손해");
  clickMenuOption("취소하고 나가기");
  // 잡화점(잡화상 주인)에서도 사고팔 수 있다
  const grocer = npc("hz_grocer");
  assert.equal(economyMod.shopContextForNpc(grocer).shop, "general");
  talkTo("hz_grocer", "물건 사고팔기");
  clickMenuOption("사기: 🪢 밧줄");
  assert.equal(S.inventory.rope, 1);
  clickMenuOption("팔기: 🪢 밧줄");
  assert.equal(S.inventory.rope, undefined);
  clickMenuOption("취소하고 나가기");
  // 전당포는 옥패를 후하게 사 주고, 약방은 서책을 사지 않는다
  economyMod.grantItem("jade_token", 1);
  const pawn = S.npcs.find((n) => economyMod.shopContextForNpc(n)?.shop === "pawn");
  assert.ok(pawn, "전당포 주인 존재");
  const goldBeforePawn = S.player.gold;
  assert.equal(economyMod.sellToShop(pawn, "jade_token"), true);
  assert.equal(S.player.gold - goldBeforePawn,
    economyMod.sellPrice(economyMod.itemDefById("jade_token"),
      economyMod.shopContextForNpc(pawn)));
  economyMod.grantItem("book", 1);
  assert.equal(economyMod.sellToShop(npc("hz_pharmacist"), "book"), false);
  // 소모품 사용: 금창약이 체력·내상과 연결되고, 없으면 못 쓴다
  S.player.hp = 40; S.player.injuryT = 10;
  assert.equal(useInventoryItem("wound_powder"), true);
  assert.equal(S.player.hp, 90);
  assert.equal(S.player.injuryT, 0);
  assert.equal(useInventoryItem("wound_powder"), false, "소지품에 없으면 사용 불가");
  // 소지 목록 UI: 건량 행의 사용 버튼을 누르면 실제로 먹는다
  S.player.hp = 50; S.player.satietyUntil = 0;
  uiMod.updateInventoryPanel();
  const rows = elements.get("inventoryList").children;
  const rationRow = rows.find((r) => r.children[0].textContent.includes("건량"));
  assert.ok(rationRow, `소지 목록에 건량 (행 ${rows.length}개)`);
  rationRow.children[1].click();
  assert.equal(S.inventory.dried_ration, 1);
  assert.ok(S.player.hp > 50 && S.player.satietyUntil > S.gameMin, "건량 효과");
  // 암기: 비수를 던져 현상수배범을 제압한다
  economyMod.grantItem("throwing_knife", 1);
  const wanted = S.npcs.find((n) => n.job === "wanted");
  wanted.pos.set(-140, 0, 168); wanted.hp = 20; wanted.downed = false;
  S.player.pos.set(-140, 0, 176.4); S.player.yaw = Math.PI;
  assert.equal(useInventoryItem("throwing_knife"), true);
  assert.equal(S.inventory.throwing_knife, undefined, "비수 소모");
  assert.equal(wanted.downed, true, "비수 피해로 행동불능");
  // 연막탄: 쫓아오는 자의 적대를 끊고, 쫓는 자가 없으면 아낀다
  economyMod.grantItem("smoke_bomb", 1);
  assert.equal(useInventoryItem("smoke_bomb"), false, "추격자 없으면 소모 안 함");
  const pursuer = S.npcs.find((n) => n.active && !n.dead && !n.downed && n !== wanted);
  pursuer.pos.set(S.player.pos.x + 3, 0, S.player.pos.z);
  pursuer.hostileT = 5;
  assert.equal(useInventoryItem("smoke_bomb"), true);
  assert.equal(pursuer.hostileT, 0);
  // 의뢰 보상 아이템: 완료하면 인벤토리로 들어온다
  const rationBefore = S.inventory.dried_ration || 0;
  S.cityQuests.harness_item_quest = {
    questId: "harness_item_quest", state: "active", stage: 0, count: 0,
    opened: false, acceptedGameMin: S.gameMin, spawned: {},
    def: { id: "harness_item_quest", title: "하네스 의뢰", giver: "hz_pharmacist",
      stages: [{ type: "talk", target: "hz_pharmacist", hubId: "hangzhou", text: "보고" }],
      reward: { gold: 5, items: [{ item: "dried_ration", count: 2 }] } },
  };
  quests.questEvent("talk", "hz_pharmacist");
  assert.equal(S.inventory.dried_ration, rationBefore + 2, "의뢰 아이템 보상");
  delete S.cityQuests.harness_item_quest;
  // 재고·시세·흥정: 코어 패리티 + 메뉴 표시 + 품절/보충
  for (const item of economyMod.itemDefs())
    for (const day of [0, 3, 7]) {
      const c = { shop: "pharmacy", hubKind: "city", hubId: "hangzhou",
        day, haggle: 0.05 };
      assert.equal(economyMod.marketFactor(item, c),
        coreEconomy.marketFactor(item, c), `시세 패리티 ${item.id}`);
      assert.equal(economyMod.marketLabel(item, c),
        coreEconomy.marketLabel(item, c), `시세 라벨 패리티 ${item.id}`);
      assert.equal(economyMod.buyPrice(item, c), coreEconomy.buyPrice(item, c),
        `시세·흥정 매입가 패리티 ${item.id}`);
      assert.equal(economyMod.sellPrice(item, c), coreEconomy.sellPrice(item, c),
        `시세·흥정 판매가 패리티 ${item.id}`);
    }
  const shopKey0 = economyMod.shopKey("hangzhou", "pharmacy", "hz_pharmacist");
  assert.deepEqual(
    economyMod.ensureShop({}, shopKey0, "pharmacy", economyMod.itemDefs(), 2),
    coreEconomy.ensureShop({}, shopKey0, "pharmacy", economyMod.itemDefs(), 2),
    "재고 보충 패리티");
  assert.deepEqual(
    economyMod.attemptHaggle({}, shopKey0, "pharmacy", economyMod.itemDefs(),
      { day: 2, gameMin: 3480, credit: 50, standing: 15, disposition: 20 }),
    coreEconomy.attemptHaggle({}, shopKey0, "pharmacy", economyMod.itemDefs(),
      { day: 2, gameMin: 3480, credit: 50, standing: 15, disposition: 20 }),
    "흥정 패리티");
  assert.deepEqual(
    economyMod.sanitizeShopState({ [shopKey0]: { day: 1,
      stock: { wound_powder: 0, ghost: 2 }, haggle: 0.5, haggleAttempts: 9 } },
      economyMod.itemDefs().map((it) => it.id)),
    coreEconomy.sanitizeShopState({ [shopKey0]: { day: 1,
      stock: { wound_powder: 0, ghost: 2 }, haggle: 0.5, haggleAttempts: 9 } },
      economyMod.itemDefs().map((it) => it.id)),
    "상점 상태 정리 패리티");
  economyMod.resetShops();
  S.player.gold = 5000;
  const credit0 = S.player.credit;
  const pharm = npc("hz_pharmacist");
  const stock0 = economyMod.stockForNpc(pharm, "wound_powder");
  assert.ok(stock0 >= 5, `약방 금창약 재고 ${stock0}`);
  talkTo("hz_pharmacist", "물건 사고팔기");
  let shopLabels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(shopLabels.some((l) => l.includes("흥정해 보기")), "메뉴에 흥정");
  assert.ok(shopLabels.some((l) => l.includes(`재고 ${stock0}개`)), "메뉴에 재고");
  assert.ok(shopLabels.some((l) => l.includes("시세")), "메뉴에 시세");
  clickMenuOption("흥정해 보기"); // 거래 메뉴가 다시 열린다
  assert.equal(economyMod.shopContextForNpc(pharm).haggleAttempts, 1,
    "흥정 시도 기록");
  shopLabels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(shopLabels.some((l) => l.includes("오늘 1번 남음")),
    "흥정 남은 횟수 표시");
  clickMenuOption("취소하고 나가기");
  let boughtCount = 0;
  while (economyMod.buyFromShop(pharm, "wound_powder")) boughtCount++;
  assert.equal(boughtCount, stock0, "재고만큼만 살 수 있다");
  assert.equal(economyMod.stockForNpc(pharm, "wound_powder"), 0, "품절");
  talkTo("hz_pharmacist", "물건 사고팔기");
  shopLabels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(shopLabels.some((l) => l.includes("품절: 🌿 금창약")), "품절 표시");
  clickMenuOption("취소하고 나가기");
  S.gameMin += 1440; // 다음 날: 절반 보충
  assert.equal(economyMod.stockForNpc(pharm, "wound_powder"),
    Math.ceil(stock0 / 2), "다음 날 재고 보충");
  S.gameMin -= 1440;
  S.player.credit = credit0;
  // 세이브에 인벤토리 포함 + 구버전(없음)은 빈 소지품
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const savedInv = { ...S.inventory };
  const savedShops = JSON.parse(JSON.stringify(S.shops));
  assert.ok(Object.keys(savedShops).length > 0, "상점 재고·흥정 기록 존재");
  S.inventory = {}; S.shops = {};
  saveMod.applySaveData(saveMod.loadSaveData(fakeStorage));
  assert.deepEqual(S.inventory, savedInv, "세이브 왕복 인벤토리 유지");
  assert.deepEqual(S.shops, savedShops, "세이브 왕복 상점 기록 유지");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.inventory;
  delete oldSave.shops;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  assert.deepEqual(saveMod.validateGameSave(oldSave),
    coreSave.validateGameSave(oldSave), "구버전 검증 패리티");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.inventory, {}, "구버전은 빈 인벤토리로 이어진다");
  assert.deepEqual(S.shops, {}, "구버전은 빈 상점 기록으로 이어진다");
  economyMod.resetInventory();
});

check("무공 성장: 비급·스승·기연 습득, 운기·실전·경공 수련, 경지·영구 수치·세이브", () => {
  S.gameMin = 600; // 낮: 서점 영업·스승 근무 중
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin"; S.wilderness = null;
  martialMod.resetMartial();
  economyMod.resetInventory();
  S.player.gold = 2000; S.player.hp = 100; S.player.injuryT = 0;
  S.player.drunkUntil = 0; S.player.weaponBuffUntil = 0;
  const arts = martialMod.martialArtDefs();
  assert.ok(arts.length >= 3, `무공 ${arts.length}종 (fetch ${noFetch ? "폴백 내장" : "정상"})`);
  // 코어/게임 패리티: 경지·보너스·배율·위험·스승·비용·습득·정리
  for (const xp of [0, 49, 50, 150, 350, 999])
    assert.equal(martialMod.stageOf(xp), coreMartial.stageOf(xp), `경지 패리티 ${xp}`);
  const sample = { cheongpung_sword: { xp: 80 }, biyeon_lightness: { xp: 160 } };
  assert.deepEqual(martialMod.martialBonuses(sample, arts),
    coreMartial.martialBonuses(sample, arts), "보너스 패리티");
  for (const art of arts)
    for (const faction of ["jeongpa", "sapa", "magyo", "nangin"])
      for (const method of ["meditation", "combat", "dash", "manual", "teacher"]) {
        assert.equal(martialMod.trainingMultiplier(faction, art, method),
          coreMartial.trainingMultiplier(faction, art, method), "배율 패리티");
        assert.equal(martialMod.deviationRisk(faction, art, method),
          coreMartial.deviationRisk(faction, art, method), "주화입마 패리티");
      }
  assert.deepEqual(
    martialMod.teacherArtsForNpc({ job: "ally_master", role: "martial" }, arts,
      { hubKind: "city" }).map((a) => a.id),
    coreMartial.teacherArtsForNpc({ job: "ally_master", role: "martial" }, arts,
      { hubKind: "city" }).map((a) => a.id), "스승 매칭 패리티");
  assert.equal(martialMod.teachCost(arts[0], "jeongpa", false),
    coreMartial.teachCost(arts[0], "jeongpa", false), "전수 비용 패리티");
  assert.deepEqual(martialMod.sanitizeMartial(
      { learned: { ghost: { xp: 9 } }, focus: "ghost" }, arts.map((a) => a.id)),
    coreMartial.sanitizeMartial(
      { learned: { ghost: { xp: 9 } }, focus: "ghost" }, arts.map((a) => a.id)),
    "세이브 정리 패리티");
  // 비급 구매(서점) → 읽기 → 습득, 공격력 영구 +5
  const bookshop = S.npcs.find((n) => economyMod.shopContextForNpc(n)?.shop === "book");
  assert.ok(bookshop, "서점 주인 존재");
  talkTo(bookshop.id, "물건 사고팔기");
  clickMenuOption("사기: 📕 청풍검법 비급");
  clickMenuOption("취소하고 나가기");
  assert.equal(S.inventory.manual_sword, 1, "비급 구매");
  assert.equal(useInventoryItem("manual_sword"), true, "비급 읽기");
  assert.equal(S.inventory.manual_sword, undefined, "비급 소모");
  assert.ok(martialMod.learnedEntry("cheongpung_sword"), "청풍검법 습득");
  assert.equal(S.player.attackBonus, 5, "입문 공격력 +5 영구");
  // 같은 비급을 또 읽으면 숙련이 오르고, 소성에 닿으면 보너스가 커진다
  economyMod.grantItem("manual_sword", 2);
  useInventoryItem("manual_sword");
  assert.equal(martialMod.learnedEntry("cheongpung_sword").xp, 40);
  useInventoryItem("manual_sword");
  assert.equal(martialMod.learnedEntry("cheongpung_sword").xp, 80);
  assert.equal(martialMod.stageName(80), "소성");
  assert.equal(S.player.attackBonus, 10, "소성 공격력 +10 영구");
  // 스승 전수: 무림맹 지부장에게 자하신공을 배우고 지도까지 받는다
  const goldBeforeTeach = S.player.gold;
  talkTo("hz_ally_master", "무공 전수 청하기");
  clickMenuOption("자하신공 전수받기");
  assert.ok(martialMod.learnedEntry("jaha_qigong"), "자하신공 전수");
  assert.equal(S.player.maxHp, 110, "내공 입문 최대 체력 +10");
  assert.ok(S.player.gold < goldBeforeTeach, "전수비 지불");
  talkTo("hz_ally_master", "무공 전수 청하기");
  clickMenuOption("자하신공 지도받기");
  assert.equal(martialMod.learnedEntry("jaha_qigong").xp, 30, "지도 숙련 +30");
  const cdLabels = martialMod.teacherMenuOptions(npc("hz_ally_master"))
    .map((o) => o.label).join(" ");
  assert.ok(cdLabels.includes("오늘은 이미 받았다"), "같은 스승 지도 쿨다운");
  // 운기 수련: 지정 무공(자하신공, 내공심법 배율) 숙련 상승
  martialMod.setFocus("jaha_qigong");
  S.player.meditating = true;
  martialMod.martialMeditationTick(5);
  S.player.meditating = false;
  assert.equal(martialMod.learnedEntry("jaha_qigong").xp, 37.5,
    "운기 5초 = 숙련 5×내공심법 1.5");
  // 실전 수련 + 영구 공격력이 실제 피해에 실린다 (기본 30 + 소성 10)
  const wanted = S.npcs.find((n) => n.job === "wanted");
  wanted.pos.set(-140, 0, 168); wanted.hp = 200; wanted.maxHp = 200;
  wanted.downed = false; wanted.dead = false; wanted.active = true;
  S.player.pos.set(-140, 0, 170.1); S.player.yaw = Math.PI;
  S.player.attackCd = 0;
  const swordXpBefore = martialMod.learnedEntry("cheongpung_sword").xp;
  tryAttack();
  // 대인 방향(청풍검법 소성) 1명 상대 피해 +8%: 40×1.08=43
  assert.equal(wanted.hp, 157, `피해 43 (실제 ${200 - wanted.hp})`);
  assert.equal(martialMod.learnedEntry("cheongpung_sword").xp, swordXpBefore + 3,
    "실전 적중 숙련 +3");
  // 경공 습득 → 에너지 상한 상승 + 대시 수련
  economyMod.grantItem("manual_lightness", 1);
  useInventoryItem("manual_lightness");
  assert.equal(S.player.maxEnergy, 115, "경공 입문 에너지 상한 +15");
  S.player.energy = 115; S.player.dashT = 0; S.player.dashCooldownT = 0;
  assert.equal(tryDash(0, -1), true, "경공 대시");
  assert.equal(martialMod.learnedEntry("biyeon_lightness").xp, 2, "대시 숙련 +2");
  S.player.dashT = 0;
  // 기연 동굴: 임시 버프가 아니라 비급 아이템 + 금화
  const goldBeforeCave = S.player.gold;
  S.wilderness = { originId: "hangzhou", worldX: 0, worldZ: 0,
    worldX0: 0, worldZ0: 0, travelMeters: 0, eventAtMeters: 300 };
  const cave = roadMod.createRoadEvent("fortune_cave", { worldX: 0, worldZ: 0 });
  assert.equal(roadMod.tryRoadEventObjectInteract(), true, "동굴 기연 상호작용");
  assert.equal(S.player.gold, goldBeforeCave + 70, "동굴 금화 +70");
  assert.equal(S.player.weaponBuffUntil, 0, "임시 공격력 버프 없음 (영구 성장으로 교체)");
  const manualsHeld = Object.keys(S.inventory).filter((id) => id.startsWith("manual_"));
  assert.ok(manualsHeld.length >= 1, `동굴 비급 소지: ${manualsHeld.join(",")}`);
  S.roadEvents = S.roadEvents.filter((e) => e !== cave);
  S.wilderness = null;
  // 기연 은거 고수: 못 익힌 무공을 직접 전수한다
  const learnedBefore = Object.keys(S.martial.learned).length;
  const fortuneArt = martialMod.learnFromFortuneMaster("harness_master");
  assert.ok(fortuneArt && martialMod.learnedEntry(fortuneArt.id), "고수 전수 습득");
  assert.ok(Object.keys(S.martial.learned).length > learnedBefore, "습득 무공 증가");
  // 상세 패널 무공 목록 렌더
  uiMod.updateMartialPanel();
  const martialRows = elements.get("martialList").children
    .map((r) => r.children[0]?.textContent || r.textContent).join(" ");
  assert.ok(martialRows.includes("청풍검법") && martialRows.includes("소성"),
    `무공 패널 표시: ${martialRows.slice(0, 80)}`);
  // 기본 무학·문파 대표 무공: 전수 제한과 밸런스 배율 패리티
  assert.ok(arts.length >= 12, `무공 ${arts.length}종 (기본+문파 포함)`);
  assert.deepEqual(
    martialMod.teacherArtsForNpc({ role: "martial" }, arts,
      { hubId: "huashan", hubKind: "sect", hubFaction: "jeongpa" }).map((a) => a.id),
    coreMartial.teacherArtsForNpc({ role: "martial" }, arts,
      { hubId: "huashan", hubKind: "sect", hubFaction: "jeongpa" }).map((a) => a.id),
    "문파 전수 패리티");
  const allyIds = martialMod.teacherArtsHere(npc("hz_ally_master")).map((a) => a.id);
  assert.ok(allyIds.includes("samjae_sword") && !allyIds.includes("huashan_plum_sword"),
    "기본 무학은 전수 가능, 매화검법은 화산에서만");
  const sample2 = { huashan_plum_sword: { xp: 350 }, biyeon_lightness: { xp: 350 } };
  assert.equal(martialMod.combatSpeedFactor(sample2, arts),
    coreMartial.combatSpeedFactor(sample2, arts), "공격 속도 패리티");
  assert.equal(martialMod.dashCostFactor(sample2, arts),
    coreMartial.dashCostFactor(sample2, arts), "경공 소모 패리티");
  // 기본 무학 비급을 읽으면 누구나 익히고, 경공 소모 배율이 실제로 적용된다
  economyMod.grantItem("manual_basic_step", 1);
  useInventoryItem("manual_basic_step");
  assert.ok(martialMod.learnedEntry("basic_step"), "기초 보법 습득");
  assert.ok(S.player.dashCostFactor < 1, `대시 소모 배율 ${S.player.dashCostFactor}`);
  S.player.energy = S.player.maxEnergy; S.player.dashT = 0;
  S.player.dashCooldownT = 0;
  const energyBeforeDash = S.player.energy;
  assert.equal(tryDash(0, -1), true);
  assert.ok(energyBeforeDash - S.player.energy < 18,
    `경공 소모 감소 (${energyBeforeDash - S.player.energy} < 18)`);
  S.player.dashT = 0;
  // 세이브 왕복: 무공·경지·영구 수치가 이어지고, 구버전은 빈 상태
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  S.player.weaponBuffUntil = S.gameMin + 600;
  const attackBonusBeforeSave = S.player.attackBonus;
  const maxEnergyBeforeSave = S.player.maxEnergy;
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const savedMartial = JSON.parse(JSON.stringify(S.martial));
  martialMod.resetMartial();
  assert.deepEqual(S.martial.learned, {}, "초기화 확인");
  saveMod.applySaveData(saveMod.loadSaveData(fakeStorage));
  assert.deepEqual(S.martial, savedMartial, "세이브 왕복 무공 유지");
  assert.equal(S.player.attackBonus, attackBonusBeforeSave, "로드 후 영구 공격력 복원");
  assert.equal(S.player.maxEnergy, maxEnergyBeforeSave, "로드 후 경공 상한 복원");
  assert.ok(S.player.weaponBuffUntil > S.gameMin, "임시 버프도 세이브 유지");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.martial;
  delete oldSave.player.weaponBuffUntil;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  assert.deepEqual(saveMod.validateGameSave(oldSave),
    coreSave.validateGameSave(oldSave), "구버전 검증 패리티");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.martial.learned, {}, "구버전은 무공 없이 이어진다");
  assert.equal(S.player.attackBonus, 0, "구버전 영구 수치 초기화");
  // --- 무공 대폭 확장: 체계·자격·훔쳐 배우기·허락·방향 패리티 ---
  assert.ok(arts.length >= 70, `무공 ${arts.length}종`);
  for (const dir of ["duel", "area", "lightness", "defense", "hidden"])
    assert.ok(arts.filter((a) => a.direction === dir).length >= 5, `방향 ${dir}`);
  const plum = arts.find((a) => a.id === "huashan_plum_sword");
  for (const ctx of [
    { sectId: "wudang", rank: 3, learned: {}, via: "teacher" },
    { sectId: "wudang", rank: 3, learned: {}, via: "manual" },
    { sectId: "huashan", rank: 1, learned: { huashan_wildgoose_sword: { xp: 0 } }, via: "teacher" },
    { sectId: null, rank: 0, learned: {}, via: "manual" },
  ]) {
    const g = martialMod.learnEligibility(plum, ctx);
    const c = coreMartial.learnEligibility(plum, ctx);
    assert.deepEqual(
      { ok: g.ok, stolen: g.stolen, permission: g.permission },
      { ok: c.ok, stolen: c.stolen, permission: c.permission },
      "습득 자격 패리티");
  }
  assert.deepEqual(martialMod.directionFactors(sample2, arts, 3),
    coreMartial.directionFactors(sample2, arts, 3), "방향 판정 패리티");
  assert.deepEqual(martialMod.exposureConsequence(plum, { playerSectId: "wudang" }),
    coreMartial.exposureConsequence(plum, { playerSectId: "wudang" }),
    "발각 대가 패리티");
  // 금기 무공 패리티: 분류·흔적·목격 대가·주화입마 가중
  for (const art of arts) {
    assert.equal(martialMod.tabooSeverity(art),
      coreMartial.tabooSeverity(art), `금기 무게 패리티 ${art.id}`);
    assert.equal(martialMod.deviationRisk("sapa", art, "combat", 80),
      coreMartial.deviationRisk("sapa", art, "combat", 80),
      `금기 주화입마 패리티 ${art.id}`);
    assert.deepEqual(martialMod.tabooWitnessConsequence(art,
      { playerFaction: "nangin", hubFaction: "neutral", seenCount: 1 }),
      coreMartial.tabooWitnessConsequence(art,
      { playerFaction: "nangin", hubFaction: "neutral", seenCount: 1 }),
      `금기 목격 패리티 ${art.id}`);
  }
  // 기연은 문파 무공을 주지 않는다
  for (const seed of ["cave1", "cave2", "cave3", "master9"]) {
    const fa = martialMod.grantFortuneManual(seed);
    assert.ok(fa && fa.tier !== "sect", `동굴 비급 ${fa?.id}는 강호/기연 무공`);
  }
  // 훔쳐 배우기: 낭인이 화산 매화검법 비급을 읽으면 stolen 기록
  martialMod.resetMartial();
  S.faction = "nangin";
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  economyMod.grantItem("manual_huashan", 1);
  assert.equal(useInventoryItem("manual_huashan"), true, "문파 비급 읽기");
  assert.equal(martialMod.learnedEntry("huashan_plum_sword").stolen, true,
    "훔쳐 배운 것으로 기록");
  // 발각: 무당 소속원이 화산 본거지에서 무인 목격자 앞에서 쓰면 파문+원한
  loadLocation("huashan", "travel");
  S.faction = "jeongpa";
  S.affiliation = { originId: "origin_wudang", sectId: "wudang",
    contribution: 100, joinedAtGameMin: 0, former: [] };
  S.sectGrudges = {}; S.factionGrudges = {};
  S.player.standing = 60; S.player.gold = 500;
  const witness = npc("huashan_npc1"); // 입문 지정 스승 (연무장 사형)
  assert.ok(witness, "화산 무인 목격자");
  S.player.pos.set(witness.pos.x + 2, witness.pos.y, witness.pos.z);
  assert.equal(martialMod.checkStolenExposure(), true, "훔쳐 배운 무공 발각");
  assert.equal(martialMod.learnedEntry("huashan_plum_sword").exposed, true);
  assert.ok((S.sectGrudges.huashan || 0) >= 35, `화산 원한 ${S.sectGrudges.huashan}`);
  assert.equal(S.affiliation.sectId, null, "타 문파 무공 훔쳐 배우면 파문");
  assert.equal(S.faction, "nangin", "파문 후 낭인");
  // 전수 허락: 평판 높은 낭인은 화산 입문 무공 허락을 청할 수 있다
  S.player.standing = 60; S.player.gold = 500; S.sectGrudges = {};
  const teacherOpts = martialMod.teacherMenuOptions(witness);
  const permOpt = teacherOpts.find((o) => o.label.includes("전수 허락 청하기"));
  assert.ok(permOpt, `허락 옵션: ${teacherOpts.map((o) => o.label).join(" | ")}`);
  permOpt.fn();
  assert.ok(S.martial.permissions.includes("huashan_wildgoose_sword"),
    "전수 허락 기록");
  const teachOpts2 = martialMod.teacherMenuOptions(witness);
  assert.ok(teachOpts2.some((o) => o.label.includes("화산 낙안검 전수받기")),
    "허락 후 입문 무공 전수 가능");
  assert.ok(!teachOpts2.some((o) => o.label.includes("화산 매화만발검 전수받기")),
    "상승 무공은 허락으로도 전수 불가");
  // --- 운용 슬롯 최대 3개 + 빌드 교체 UI ---
  {
    // 코어/게임 패리티: 슬롯 규칙·자동 선택·효과 on/off
    let g = martialMod.emptyMartial(), c = coreMartial.emptyMartial();
    for (const id of ["cheongpung_sword", "jianghu_bagua_palm",
        "biyeon_lightness", "jaha_qigong"]) {
      g = martialMod.gainMartialXp(g, id, 0, "manual").state;
      c = coreMartial.gainMartialXp(c, id, 0, "manual").state;
    }
    assert.deepEqual(g, c, "슬롯 습득 패리티");
    assert.deepEqual(g.active,
      ["cheongpung_sword", "jianghu_bagua_palm", "biyeon_lightness"]);
    assert.equal(martialMod.toggleActiveArt(g, "jaha_qigong").needsReplace,
      coreMartial.toggleActiveArt(c, "jaha_qigong").needsReplace);
    assert.deepEqual(
      martialMod.replaceActiveArt(g, "jianghu_bagua_palm", "jaha_qigong").state,
      coreMartial.replaceActiveArt(c, "jianghu_bagua_palm", "jaha_qigong").state,
      "교체 패리티");
    assert.deepEqual(martialMod.martialBonuses(g.learned, arts, g.active),
      coreMartial.martialBonuses(c.learned, arts, c.active), "슬롯 보너스 패리티");
    assert.deepEqual(martialMod.directionFactors(g.learned, arts, 3, g.active),
      coreMartial.directionFactors(c.learned, arts, 3, c.active),
      "슬롯 방향 패리티");
    const oldRaw = { learned: { basic_fist: { xp: 0 },
        cheongpung_sword: { xp: 350 }, biyeon_lightness: { xp: 350 },
        jaha_qigong: { xp: 350 }, jianghu_bagua_palm: { xp: 0 } },
      focus: "basic_fist" };
    assert.deepEqual(martialMod.sanitizeMartial(oldRaw, arts),
      coreMartial.sanitizeMartial(oldRaw, arts), "구세이브 자동 선택 패리티");
    assert.equal(martialMod.sanitizeMartial(oldRaw, arts).active.length, 3);
    // 게임 적용: 4번째 무공은 슬롯 밖이라 수치에 안 붙는다
    martialMod.resetMartial();
    S.faction = "nangin"; S.player.hp = 100; S.player.energy = 100;
    for (const id of ["cheongpung_sword", "jianghu_bagua_palm",
        "biyeon_lightness", "jaha_qigong"])
      martialMod.applyMartialGain(id, 0, "manual", "manual");
    assert.equal(S.player.attackBonus, 10, "운용 중 대인+광역 공격력만");
    assert.equal(S.player.maxHp, 100, "자하신공 슬롯 밖이라 체력 보너스 없음");
    assert.equal(S.player.maxEnergy, 120, "광역 5+경공 15");
    // 상세 패널: 닫기 버튼 상시 + 고스트 클릭 방지 + 교체 2단계
    const html = readFileSync(new URL("index.html", root), "utf8");
    assert.ok(html.includes('id="detailCloseBtn"'), "상세 패널 닫기 버튼");
    assert.ok(html.includes("무공 운용 (최대 3개)"), "슬롯 안내 문구");
    const findBtn = (label, rowText) => {
      const walk = (el) => [el, ...(el.children || []).flatMap(walk)];
      return walk(elements.get("martialList")).find((el) =>
        el.tagName === "button" && el.textContent === label &&
        (!rowText || (el.parent?.parent?.children?.[0]?.textContent || "")
          .includes(rowText)));
    };
    const guideText = () => elements.get("martialList").children
      .map((r) => r.textContent).join(" ");
    uiMod.updateMartialPanel();
    assert.ok(guideText().includes("지금 운용 중 3/3"), guideText().slice(0, 80));
    let btn = findBtn("운용하기", "자하신공");
    assert.ok(btn, "자하신공 운용하기 버튼");
    btn.click(); // pointerdown 없는 고스트 클릭은 무시
    assert.ok(guideText().includes("지금 운용 중 3/3"), "고스트 클릭 무시");
    btn.dispatch("pointerdown"); btn.click();
    assert.ok(guideText().includes("뺄 무공을 고르자"), "교체 대상 선택 단계");
    btn = findBtn("✕ 교체 취소");
    assert.ok(btn, "교체 취소 버튼 상시 표시");
    btn.dispatch("pointerdown"); btn.click();
    assert.ok(guideText().includes("지금 운용 중 3/3"), "교체 취소로 복귀");
    btn = findBtn("운용하기", "자하신공");
    btn.dispatch("pointerdown"); btn.click();
    btn = findBtn("이것과 교체", "팔괘장");
    assert.ok(btn, "팔괘장과 교체 버튼");
    btn.dispatch("pointerdown"); btn.click();
    assert.deepEqual(S.martial.active,
      ["cheongpung_sword", "jaha_qigong", "biyeon_lightness"]);
    assert.equal(S.player.attackBonus, 5, "광역을 빼면 공격력 감소");
    assert.equal(S.player.maxHp, 110, "방어·내공을 넣으면 체력 증가");
    // 실전 수련은 운용 중인 무공만 오른다
    martialMod.trainByAction("combat");
    assert.equal(martialMod.learnedEntry("cheongpung_sword").xp, 3);
    assert.equal(martialMod.learnedEntry("jianghu_bagua_palm").xp, 0,
      "슬롯 밖 무공은 실전 수련 없음");
    // 세이브 왕복 + 구세이브(active 삭제) 자동 선택
    const store2 = new Map();
    const storage2 = { getItem: (k) => store2.get(k) ?? null,
      setItem: (k, v) => store2.set(k, String(v)),
      removeItem: (k) => store2.delete(k) };
    assert.equal(saveMod.saveGame(storage2), true);
    const chosenActive = [...S.martial.active];
    martialMod.resetMartial();
    saveMod.applySaveData(saveMod.loadSaveData(storage2));
    assert.deepEqual(S.martial.active, chosenActive, "선택 세이브 왕복");
    assert.equal(S.player.maxHp, 110, "로드 후 슬롯 수치 복원");
    const legacy = saveMod.loadSaveData(storage2);
    delete legacy.martial.active; // 운용 제한 전 구세이브
    saveMod.applySaveData(legacy);
    assert.equal(S.martial.active.length, 3, "구세이브 강한 3개 자동 운용");
    assert.ok(S.martial.active.includes("cheongpung_sword"));
  }
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.sectGrudges = {}; S.factionGrudges = {};
  martialMod.resetMartial();
  economyMod.resetInventory();
});


check("NPC 일과: 시간대별 인구 구성·통근·영업/의뢰 연동·세이브 시간", () => {
  // 코어/게임 패리티: 프로필·활동·영업·대사
  assert.deepEqual(scheduleMod.validateSchedules(), coreSchedule.validateSchedules());
  for (const job of ["merchant", "clerk", "patrol", "officer", "waiter", "gisaeng",
      "informant", "sapa", "resident", "traveler", "pharmacist", "smith"])
    for (const hour of [0, 2, 6, 8, 10, 14, 18, 20, 22, 23]) {
      const info = { job, role: job === "sapa" || job === "informant" ? "sapa" : "commoner" };
      assert.deepEqual(scheduleMod.scheduleAt(info, hour * 60),
        coreSchedule.scheduleAt(info, hour * 60), `일과 패리티 ${job} ${hour}시`);
      assert.equal(scheduleMod.scheduleLine(info, hour * 60),
        coreSchedule.scheduleLine(info, hour * 60), `대사 패리티 ${job} ${hour}시`);
    }
  for (const shop of Object.keys(scheduleMod.SHOP_HOURS))
    for (const hour of [0, 6, 10, 18, 22, 23])
      assert.equal(scheduleMod.shopOpenAt(shop, hour * 60),
        coreSchedule.shopOpenAt(shop, hour * 60), `영업 패리티 ${shop} ${hour}시`);

  // 인구 구성: 낮(10시) vs 밤(22시) — 홍등가는 늘고 관아 거리는 한산해진다
  const layout = hubLayoutOf("hangzhou");
  S.faction = "nangin"; S.player.standing = 15; S.npcPersist = {};
  S.gameMin = 600; loadLocation("hangzhou", "travel");
  const dayPop = scheduleMod.schedulePopulationByZoneKind(S.npcs, layout);
  S.gameMin = 22 * 60; loadLocation("hangzhou", "travel");
  const nightPop = scheduleMod.schedulePopulationByZoneKind(S.npcs, layout);
  console.log(`    population day=${JSON.stringify(dayPop)} night=${JSON.stringify(nightPop)}`);
  assert.ok(nightPop.alley > dayPop.alley,
    `밤 홍등가 인구 ${nightPop.alley} > 낮 ${dayPop.alley}`);
  assert.ok(nightPop.orthodox < dayPop.orthodox,
    `밤 관아 거리 인구 ${nightPop.orthodox} < 낮 ${dayPop.orthodox}`);
  assert.ok(nightPop.residential > dayPop.residential,
    `밤 주거 골목 인구 ${nightPop.residential} > 낮 ${dayPop.residential}`);
  // 사라진 게 아니다: 전원 그대로 존재한다
  assert.equal(Object.values(nightPop).reduce((a, b) => a + b, 0), S.npcs.length);

  // 상점 영업: 밤에 약방은 닫혀 거래 불가, 암시장은 열린다. 객잔은 22시에도 영업
  const pharmacist = npc("hz_pharmacist");
  assert.equal(economyMod.shopContextForNpc(pharmacist).open, false, "밤 약방 영업 종료");
  const gold0 = S.player.gold = 500;
  assert.equal(economyMod.buyFromShop(pharmacist, "wound_powder"), false);
  assert.equal(S.player.gold, gold0, "닫힌 상점 거래로 돈이 나가지 않는다");
  pharmacist.memories = [];
  assert.match(systemsMod.npcLine(pharmacist), /닫았|밤늦/, "밤 대사");
  const informant = S.npcs.find((n) => n.job === "informant" &&
    economyMod.shopContextForNpc(n)?.shop === "blackmarket");
  assert.ok(informant && economyMod.shopContextForNpc(informant).open,
    "밤 암시장 영업 중");
  const waiter = S.npcs.find((n) => n.job === "waiter");
  assert.equal(scheduleMod.npcOnDuty(waiter), true, "점소이는 22시에도 근무");
  S.player.pos.set(waiter.pos.x + 1.2, 0, waiter.pos.z);
  tryInteract();
  assert.ok(elements.get("menuBtns").children
    .some((b) => b.textContent.includes("🍚 식사 (15냥")), "밤 객잔 식사 가능");
  clickMenuOption("취소하고 나가기");
  S.gameMin = 23 * 60 + 30;
  assert.equal(scheduleMod.npcOnDuty(waiter), false, "점소이 23시 반 휴식");

  // 의뢰 가용성: 밤 의뢰 의뢰인은 활동 중인 NPC뿐이다
  S.gameMin = 22 * 60;
  for (const q of quests.questDefsHere().filter((d) => !d.ledger)) {
    const giver = npc(q.giver);
    assert.ok(!giver || scheduleMod.npcAvailable(giver),
      `밤 의뢰 ${q.templateId} 의뢰인 ${q.giver} 활동 중`);
    assert.ok(!giver || !["merchant", "clerk", "pharmacist"].includes(giver.job),
      `밤 의뢰 의뢰인 직업 ${giver?.job}`);
  }
  assert.equal(scheduleMod.questGiverAvailable(
    { job: "merchant", role: "commoner" }, 22 * 60), false);
  assert.equal(scheduleMod.questGiverAvailable(
    { job: "informant", role: "sapa" }, 22 * 60), true);

  // 통근 이동: 낮에 가게에 있던 상인이 밤이 되면 집 앵커 쪽으로 실제로 걷는다
  S.gameMin = 600; loadLocation("hangzhou", "travel");
  const merchant = npc("hz_grocer");
  const homeAnchor = merchant.schedule.anchors.home;
  const distHome0 = Math.hypot(homeAnchor.x - merchant.pos.x, homeAnchor.z - merchant.pos.z);
  assert.ok(distHome0 > 20, `상인 집 앵커 거리 ${distHome0.toFixed(0)}m`);
  S.gameMin = 21 * 60 + 30; // 귀가 시간
  S.player.pos.set(0, 0, 184.8); // 멀리서 추상 처리로 진행되는지 본다
  const startPos = merchant.pos.clone();
  for (let i = 0; i < 30 * 20; i++) step(1 / 30);
  const moved = merchant.pos.distanceTo(startPos);
  const distHome1 = Math.hypot(homeAnchor.x - merchant.pos.x, homeAnchor.z - merchant.pos.z);
  assert.ok(moved > 10, `상인 통근 이동 ${moved.toFixed(1)}m`);
  assert.ok(distHome1 < distHome0, `집에 가까워진다 ${distHome0.toFixed(0)}→${distHome1.toFixed(0)}m`);
  // 순찰은 밤에도 동선을 돈다
  const patrol = npc("hz_patrol1");
  assert.equal(scheduleMod.npcScheduleState(patrol, 2 * 60).activity, "patrol");

  // 세이브: 게임 시간이 저장되므로 일과 상태가 자연히 이어진다 (별도 필드 없음)
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  S.gameMin = 22 * 60; loadLocation("hangzhou", "travel");
  assert.equal(saveMod.saveGame(fakeStorage), true);
  S.gameMin = 600; loadLocation("hangzhou", "travel");
  saveMod.applySaveData(saveMod.loadSaveData(fakeStorage));
  assert.equal(S.gameMin, 22 * 60, "세이브 게임 시간 복원");
  assert.equal(scheduleMod.npcScheduleState(npc("hz_grocer")).activity, "home",
    "로드 후에도 밤 일과 (귀가 상태)");
});


check("문파·출신: 시작 선택 세분화, 입문·공헌·승급·전수·이탈·세이브", () => {
  // 코어/게임 패리티: 지위·혜택·입문 자격·공헌 환산·이탈 대가·정리
  for (const c of [0, 10, 30, 90, 200, 999]) {
    assert.equal(sectsMod.rankForContribution(c), coreSects.rankForContribution(c));
    assert.deepEqual(sectsMod.sectPerks(sectsMod.rankForContribution(c)),
      coreSects.sectPerks(coreSects.rankForContribution(c)));
  }
  const sects = sectsMod.sectDefs(), origins = sectsMod.originDefs();
  assert.equal(sects.length, 19, `문파·문하 ${sects.length}곳`);
  assert.equal(origins.length, 24, `출신 ${origins.length}종 (legacy 4 포함)`);
  assert.deepEqual(
    sectsMod.originsForFaction(origins, "jeongpa").map((o) => o.id),
    coreSects.originsForFaction(origins, "jeongpa").map((o) => o.id));
  // 사파 시작은 고수 제자 4종, 구 조직 출신은 legacy로 숨겨진다
  assert.deepEqual(
    sectsMod.originsForFaction(origins, "sapa").map((o) => o.id).sort(),
    ["origin_black_disciple", "origin_dart_disciple",
     "origin_poison_disciple", "origin_river_disciple"]);
  assert.deepEqual(
    sectsMod.originsForFaction(origins, "sapa").map((o) => o.id),
    coreSects.originsForFaction(origins, "sapa").map((o) => o.id));
  const huashan = sects.find((x) => x.id === "huashan");
  const eligCtx = { faction: "nangin", standing: 15, credit: 20, sectGrudge: 0 };
  assert.deepEqual(
    sectsMod.joinEligibility(sectsMod.emptyAffiliation(), huashan, eligCtx),
    coreSects.joinEligibility(coreSects.emptyAffiliation(), huashan, eligCtx));
  assert.equal(sectsMod.contributionForQuest(
    { source: "sect", scope: "field", originHubId: "huashan" }, huashan),
    coreSects.contributionForQuest(
      { source: "sect", scope: "field", originHubId: "huashan" }, huashan));
  assert.deepEqual(sectsMod.sanitizeAffiliation({ sectId: "ghost", contribution: 5 },
    { sectIds: sects.map((x) => x.id) }),
    coreSects.sanitizeAffiliation({ sectId: "ghost", contribution: 5 },
      { sectIds: sects.map((x) => x.id) }));
  // 시작 화면 2단계: 진영 4 → 정파 출신 10 (구파일방+당가), 장단점 표시
  const factionBtns = elements.get("factionBtns");
  assert.equal(factionBtns.children.length, 4, "진영 선택지 4");
  factionBtns.children[0].click();
  const originBtns = elements.get("originBtns");
  assert.equal(originBtns.children.length, 11, "정파 출신 10 + 뒤로");
  const originLabels = originBtns.children
    .map((b) => b.children.map((c) => c.textContent).join(" ")).join(" | ");
  assert.ok(originLabels.includes("사천당가") && originLabels.includes("장점:") &&
    originLabels.includes("단점:"), `출신 장단점 표시: ${originLabels.slice(0, 80)}`);
  // 당가 출신 시작: 성도, 독침 소지, 당가 입문 무공, 소속 기록
  assert.equal(mainMod.startNewGame("origin_dangga"), true);
  assert.equal(S.faction, "jeongpa");
  assert.equal(S.locationId, "chengdu");
  assert.equal(S.affiliation.sectId, "dangga");
  assert.equal(S.affiliation.originId, "origin_dangga");
  assert.ok(S.inventory.poison_needle >= 2, "당가 시작 독침");
  assert.ok(martialMod.learnedEntry("dangga_needle"), "시작 무공(당가 입문)");
  // 시작 위치는 레이아웃 도시 성도의 당가 약방(21,-2.8) 문 앞이다
  assert.ok(Math.abs(S.player.pos.x - 8.4) < 1 && Math.abs(S.player.pos.z + 2.8) < 1,
    `당가 시작 위치 (${S.player.pos.x},${S.player.pos.z})`);
  assert.ok(S.openBuildings.some((b) => b.sign === "당가 약방"), "당가 약방 열린 건물");
  // 핵심제자(rank 2)면 본거지 상점 할인 + 치료 무료 혜택 수치
  S.affiliation.contribution = 90;
  const pharmacist = S.npcs.find((n) => n.name.includes("약재상"));
  assert.ok(pharmacist, "성도 약재상 (당가 접선 창구)");
  const shopCtx = economyMod.shopContextForNpc(pharmacist);
  assert.equal(shopCtx.discount, 0.2, "지위 상점 할인");
  assert.equal(sectsMod.perksHere().freeTreatment, true);
  // 낭인으로 다시 시작해 화산에 입문한다
  assert.equal(mainMod.startNewGame("origin_nangin_hangzhou"), true);
  assert.equal(S.faction, "nangin");
  assert.equal(S.affiliation.sectId, null);
  assert.ok(S.player.gold >= 60, "낭인 시작 자금");
  loadLocation("huashan", "travel");
  S.gameMin = 600; S.sectGrudges = {};
  const disciple = npc("huashan_npc1");
  const talkMountain = (substr) => {
    S.player.pos.set(disciple.pos.x + 1.2, disciple.pos.y, disciple.pos.z);
    tryInteract();
    clickMenuOption(substr);
  };
  // 입문 전에는 대표 무공 전수가 막힌다
  talkMountain("무공 전수 청하기");
  const gateLabels = elements.get("menuBtns").children
    .map((b) => b.textContent).join(" | ");
  assert.ok(gateLabels.includes("무공 전수 청하기 — 외인은 불가"),
    `외인 전수 차단: ${gateLabels.slice(0, 160)}`);
  clickMenuOption("취소하고 나가기");
  talkMountain("화산파에 입문한다");
  assert.equal(S.affiliation.sectId, "huashan", "입문");
  assert.equal(S.faction, "jeongpa", "입문으로 진영 전환");
  // 문파 의뢰 완료 → 공헌 + 승급 (기존 공헌 20 + 순찰 12 = 정식제자)
  S.affiliation.contribution = 20;
  S.player.gold = 1000;
  const def = { id: "harness_sect_quest", templateId: "sect_patrol",
    title: "문파 순찰 보고", source: "sect", scope: "hub",
    originHubId: "huashan", giver: disciple.id, cooldownDays: 1,
    reward: { gold: 40, standing: 6 },
    stages: [{ type: "talk", target: disciple.id, hubId: "huashan",
      text: "순찰 보고" }] };
  S.cityQuests[def.id] = { questId: def.id, state: "active", stage: 0,
    count: 0, opened: false, def, spawned: {} };
  quests.questEvent("talk", disciple.id);
  assert.equal(S.cityQuests[def.id].state, "done", "문파 의뢰 완료");
  assert.equal(S.affiliation.contribution, 32, "공헌 +12");
  assert.equal(sectsMod.currentRank(), 1, "정식제자 승급");
  // 승급 후에도 하위 단계(입문)를 먼저 익혀야 대표 무공이 열린다
  talkMountain("무공 전수 청하기");
  clickMenuOption("화산 낙안검 전수받기");
  assert.ok(martialMod.learnedEntry("huashan_wildgoose_sword"), "입문 무공 전수");
  // 중급은 지정 스승(수제자)에게만, 공헌만으로 돈 없이 전수 (24번)
  const goldBefore = S.player.gold;
  const chief = npc("huashan_chief_disciple");
  S.player.pos.set(chief.pos.x + 1.2, chief.pos.y, chief.pos.z);
  tryInteract();
  clickMenuOption("무공 전수 청하기");
  clickMenuOption("화산 매화검법 전수받기");
  assert.ok(martialMod.learnedEntry("huashan_plum_sword"), "매화검법 전수 해금");
  assert.equal(S.player.gold, goldBefore, "자기 문파 전수는 돈이 들지 않는다");
  // 지정 스승이 아닌 문파원 메뉴에는 누가 가르치는지 안내가 뜬다
  const guideLabels = martialMod.teacherMenuOptions(disciple).map((o) => o.label);
  assert.ok(guideLabels.some((l) => l.includes("매화검법") && l.includes("수제자")),
    guideLabels.join("|"));
  const goldBeforeMeal = S.player.gold;
  buyMeal("meal");
  assert.equal(S.player.gold, goldBeforeMeal, "사문 식사 무료");
  // 이탈: 확인 메뉴 → 낭인 + 원한 + 출신 기록 유지
  talkMountain("화산파 떠나기");
  clickMenuOption("떠난다");
  assert.equal(S.affiliation.sectId, null, "이탈");
  assert.equal(S.faction, "nangin");
  assert.ok(S.sectGrudges.huashan > 0, "이탈 원한 기록");
  assert.equal(S.affiliation.originId, "origin_nangin_hangzhou", "출신 기록 유지");
  assert.equal(S.affiliation.former.length, 1);
  // 세이브 왕복: 소속·출신·공헌 유지, 구버전은 무소속
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 45, joinedAtGameMin: 0, former: [],
    discipline: sectsMod.emptyDiscipline() };
  S.faction = "jeongpa";
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const savedAff = JSON.parse(JSON.stringify(S.affiliation));
  S.affiliation = sectsMod.emptyAffiliation();
  saveMod.applySaveData(saveMod.loadSaveData(fakeStorage));
  assert.deepEqual(S.affiliation, savedAff, "세이브 왕복 소속 유지");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.affiliation;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  assert.deepEqual(saveMod.validateGameSave(oldSave),
    coreSave.validateGameSave(oldSave), "구버전 검증 패리티");
  saveMod.applySaveData(oldSave);
  assert.equal(S.affiliation.sectId, null, "구버전은 무소속으로 이어진다");
  // 상세 패널 소속 줄
  uiMod.updateHud();
  assert.ok(elements.get("sectLine").textContent.includes("무소속"),
    `소속 표시: ${elements.get("sectLine").textContent}`);
});

check("세이브/이어하기: 자동 저장 왕복으로 세계가 세션을 넘어 기억된다", () => {
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  S.player.gold = 777; S.player.standing = 42; S.player.credit = 33;
  S.player.pos.set(4.2, 0, 25.2);
  S.gameMin = 1440 + 600; // 2일차 10:00
  S.ledger = [{ subject: "innkeeper", target: "player", kind: "gratitude",
    amount: 20, reason: "하네스", settled: false }];
  S.sectGrudges = { huashan: 55 };
  assert.equal(saveMod.saveGame(fakeStorage), true, "저장 성공");
  const data = saveMod.loadSaveData(fakeStorage);
  assert.ok(data, "세이브 읽기");
  // 코어/게임 검증 패리티
  assert.deepEqual(saveMod.validateGameSave(data), coreSave.validateGameSave(data));
  assert.deepEqual(saveMod.saveSummary(data), coreSave.saveSummary(data));
  assert.equal(saveMod.saveSummary(data).day, 2);
  // 상태를 흐트러뜨린 뒤 적용하면 저장 시점으로 돌아온다
  S.player.gold = 0; S.player.standing = -90; S.ledger = []; S.sectGrudges = {};
  S.gameMin = 540;
  const at = saveMod.applySaveData(data);
  assert.equal(at.locationId, "hangzhou");
  assert.equal(at.wilderness, null);
  assert.equal(S.player.gold, 777);
  assert.equal(S.player.standing, 42);
  assert.equal(S.ledger.length, 1);
  assert.equal(S.sectGrudges.huashan, 55);
  assert.equal(S.gameMin, 1440 + 600);
  assert.ok(Math.abs(S.player.pos.x - 4.2) < 1e-9);
  // 거점 확대(1.4배) 이전 세이브: hubScale이 없으면 로컬 좌표를 환산해 적용한다
  const oldSave = JSON.parse(JSON.stringify(data));
  delete oldSave.hubScale;
  oldSave.player.pos = { x: 3, y: 0, z: 18 };
  saveMod.applySaveData(oldSave);
  assert.ok(Math.abs(S.player.pos.x - 4.2) < 1e-9 &&
    Math.abs(S.player.pos.z - 25.2) < 1e-9,
    `구세이브 좌표 환산 (${S.player.pos.x},${S.player.pos.z})`);
  // 깨진 세이브는 읽지 않는다 (조용히 시작하지 않음)
  store.set(saveMod.SAVE_KEY, JSON.stringify({ schemaVersion: 99 }));
  assert.equal(saveMod.loadSaveData(fakeStorage), null);
  store.set(saveMod.SAVE_KEY, "not json");
  assert.equal(saveMod.loadSaveData(fakeStorage), null);
  // 삭제하면 세이브 없음
  saveMod.saveGame(fakeStorage);
  assert.ok(saveMod.loadSaveData(fakeStorage));
  saveMod.deleteSave(fakeStorage);
  assert.equal(saveMod.loadSaveData(fakeStorage), null);
});

check("세이브 파일: 내보내기/가져오기 왕복으로 다른 기기에서 이어진다", () => {
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  S.player.gold = 555; S.gameMin = 1440 * 2 + 60; // 3일차
  const out = saveMod.exportSaveFile(new Date(2026, 11, 27, 13, 21));
  assert.ok(out, "내보내기 내용");
  assert.equal(out.filename, "ganghohaeng-낭인-3일차-20261227-1321.json");
  // 코어/게임 파싱·파일명 패리티
  assert.deepEqual(saveMod.parseSaveFile(out.text), coreSave.parseSaveFile(out.text));
  assert.equal(saveMod.saveFileName(out.data, new Date(2026, 11, 27, 13, 21)),
    coreSave.saveFileName(out.data, new Date(2026, 11, 27, 13, 21)));
  // 다른 기기(빈 저장소)에 가져오면 그대로 이어진다
  const res = saveMod.importSaveText(out.text, fakeStorage);
  assert.equal(res.ok, true);
  assert.equal(saveMod.loadSaveData(fakeStorage).player.gold, 555);
  // 깨진 파일은 거부하고 기존 세이브를 건드리지 않는다
  assert.equal(saveMod.importSaveText("not json", fakeStorage).ok, false);
  assert.equal(saveMod.importSaveText(JSON.stringify({ schemaVersion: 99 }), fakeStorage).ok, false);
  assert.equal(saveMod.loadSaveData(fakeStorage).player.gold, 555);
});

check("세이브 복구: 깨진 필드 복구·백업 폴백·저장 버튼→패널 닫힘→재로드 이어하기", () => {
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  S.player.gold = 888; S.gameMin = 1440 + 600;
  // 최근 시스템 상태(문파 창설·주이야기 2막·전리품·무장)도 왕복한다
  S.playerSect = playerSectMod.createPlayerSect({ name: "하네스문",
    faction: "neutral", residence: { kind: "wild", hubId: null,
      buildingSign: null, facility: null, worldX: 10, worldZ: 20 },
    gameMin: S.gameMin, standing: 15, credit: 20 });
  S.story = { ...storyMod.emptyStoryState(), act: 2, stage: 6,
    act2Stage: 2, relations: { seol: 10, gu: 0, jeok: -5 } };
  S.lootDrops = [{ id: "loot_harness", itemId: "wine_bottle", count: 1,
    x: 1, z: 2, y: 0, hubId: "hangzhou", expiresAtGameMin: S.gameMin + 600,
    stolen: false }];
  S.player.armed = true;
  assert.equal(saveMod.saveGame(fakeStorage), true, "저장 성공");
  const good = saveMod.loadSaveData(fakeStorage);
  assert.equal(good.playerSect.name, "하네스문", "자기 문파 저장");
  assert.equal(good.story.act2Stage, 2, "주이야기 2막 저장");
  assert.equal(good.lootDrops.length, 1, "전리품 저장");
  assert.equal(good.player.armed, true, "무장 상태 저장");

  // 깨진 필드(NaN→null, 음수 공헌, 깨진 서브시스템)가 섞여도 복구해 이어진다
  const broken = JSON.parse(JSON.stringify(good));
  broken.player.gold = null; broken.player.hp = "많음";
  broken.affiliation = { originId: 42, sectId: null, contribution: -30, former: "x" };
  broken.weather = { kind: 7 }; broken.boatVoyage = { fromPortId: 1 };
  broken.inventory = { wine_bottle: -2, dried_ration: 3 };
  broken.playerSect.faction = "중립"; broken.playerSect.residence = null;
  assert.equal(saveMod.validateGameSave(broken).ok, false, "깨진 세이브는 검증 거부");
  const repaired = saveMod.repairGameSave(broken);
  assert.ok(repaired && repaired.repairs.length >= 5, "복구 항목 기록");
  assert.deepEqual(repaired, coreSave.repairGameSave(broken), "복구 코어/게임 패리티");
  assert.equal(saveMod.validateGameSave(repaired.data).ok, true, "복구 후 검증 통과");
  assert.equal(repaired.data.playerSect.name, "하네스문", "복구해도 자기 문파 유지");
  store.set(saveMod.SAVE_KEY, JSON.stringify(broken));
  const recovered = saveMod.loadSaveData(fakeStorage);
  assert.ok(recovered, "깨진 본 세이브 복구 로드 (이어하기 표시 가능)");
  assert.equal(recovered.player.gold, 0, "깨진 금화만 기본값");
  assert.equal(saveMod.saveSummary(recovered).day, 2, "이어하기 요약 재료");
  // 복구본으로 본 세이브가 정리됐다
  assert.equal(saveMod.validateGameSave(
    JSON.parse(store.get(saveMod.SAVE_KEY))).ok, true, "본 세이브 정리");

  // 본 세이브가 복구 불가(JSON 깨짐)면 직전 백업으로 되돌린다
  S.player.gold = 999;
  assert.equal(saveMod.saveGame(fakeStorage), true);
  assert.ok(store.get(saveMod.SAVE_BACKUP_KEY), "직전 정상 세이브 백업");
  store.set(saveMod.SAVE_KEY, "{깨진 json");
  const fromBackup = saveMod.loadSaveData(fakeStorage);
  assert.ok(fromBackup, "백업 폴백 로드");
  assert.equal(fromBackup.player.gold, 0, "백업은 직전 저장 시점");
  assert.equal(saveMod.rawSaveExists(fakeStorage), true, "원본 존재 확인");

  // 상태가 깨진 채(NaN) 저장해도 검증 가능한 세이브만 쓴다
  S.player.gold = NaN; S.player.hp = Infinity;
  assert.equal(saveMod.saveGame(fakeStorage), true, "깨진 상태 저장도 복구해 씀");
  const stored = JSON.parse(store.get(saveMod.SAVE_KEY));
  assert.equal(saveMod.validateGameSave(stored).ok, true, "저장본 검증 통과");
  S.player.gold = 888; S.player.hp = 100;

  // 저장 버튼: 패널이 닫혀 화면이 어둡게 남지 않고, 재로드 시 이어하기 재료가 있다
  globalThis.localStorage = fakeStorage;
  try {
    const panel = elements.get("detailPanel");
    panel.classList.add("open");
    elements.get("btnSaveNow").click();
    assert.equal(panel.classList.contains("open"), false, "저장 후 상세 패널 닫힘");
    assert.equal(elements.get("saveState").textContent, "저장됨", "저장 상태 표시");
    const reloaded = saveMod.loadSaveData(fakeStorage); // 새로고침 시뮬레이션
    assert.ok(reloaded && reloaded.player.gold === 888, "재로드 이어하기 데이터");
    assert.ok(saveMod.saveSummary(reloaded).locationId, "이어하기 요약 장소");
  } finally { delete globalThis.localStorage; }
  S.playerSect = null; S.story = null; S.lootDrops = [];
});

check("길가 객잔: 상주 NPC·앉아 식사·숙박 안전·정보/의뢰·건물 규모·세이브", () => {
  // 코어/게임 패리티: 상수·추첨·이름·숙박·의뢰·정보·정리·배율 계획
  assert.deepEqual(roadsideMod.ROADSIDE_INN_SIZE, { ...coreRoadside.ROADSIDE_INN_SIZE });
  assert.deepEqual(roadsideMod.ROADSIDE_INN_PRICES, { ...coreRoadside.ROADSIDE_INN_PRICES });
  assert.deepEqual(roadsideMod.BUILDING_SCALE_PLAN, coreRoadside.BUILDING_SCALE_PLAN);
  assert.deepEqual(roadsideMod.ROADSIDE_ERRANDS, coreRoadside.ROADSIDE_ERRANDS);
  for (const roll of [0.01, 0.045, 0.5])
    for (const terrain of ["plain", "mountain", "desert", "snow"])
      assert.equal(roadsideMod.roadsideSiteKind(roll, terrain, false),
        coreRoadside.roadsideSiteKind(roll, terrain, false));
  assert.deepEqual(roadsideMod.roadsideInnNames("roadside_inn_3_-4"),
    coreRoadside.roadsideInnNames("roadside_inn_3_-4"));
  for (const gm of [600, 20 * 60, 1440 + 120]) {
    assert.deepEqual(roadsideMod.lodgingPlan(gm), coreRoadside.lodgingPlan(gm));
    assert.deepEqual(roadsideMod.meditationRoomPlan(gm),
      coreRoadside.meditationRoomPlan(gm));
  }
  assert.equal(roadsideMod.deferredRevengeDue(100, 200),
    coreRoadside.deferredRevengeDue(100, 200));
  assert.equal(roadsideMod.roadsideErrandKind("roadside_inn_1_2", 3, false),
    coreRoadside.roadsideErrandKind("roadside_inn_1_2", 3, false));
  assert.deepEqual(roadsideMod.sanitizeRoadsideInns({ roadside_inn_1_2: { rumorDay: 2 } }),
    coreRoadside.sanitizeRoadsideInns({ roadside_inn_1_2: { rumorDay: 2 } }));
  assert.deepEqual(roadsideMod.scaledBuildingSize(8, 6, 1.25),
    coreRoadside.scaledBuildingSize(8, 6, 1.25));

  // 건물 규모: 이름 있는 건물 9m급 규모는 레이아웃 거점(흑도)이 이어받았다.
  // 북해빙궁까지 전 거점이 레이아웃이라 열린 건물이 있다.
  loadLocation("heukdo", "travel");
  assert.ok(S.openBuildings.some((b) => b.w >= 9),
    `흑도 열린 건물 규모 ${S.openBuildings.map((b) => `${b.w}x${b.d}`).join(",")}`);
  loadLocation("bukhae", "travel");
  assert.equal(S.locationId, "bukhae", "북해빙궁 레이아웃 로딩");
  assert.ok(S.openBuildings.length >= 20, "북해빙궁 열린 건물");
  assert.ok(S.npcs.length >= 40, "북해빙궁 NPC 스폰");

  // 객잔이 서는 청크를 결정적으로 찾는다 (거점 근처·사막·설원 제외)
  let found = null;
  for (let cx = -60; cx <= 60 && !found; cx++)
    for (let cz = -60; cz <= 60 && !found; cz++) {
      const wx = cx * CHUNK + CHUNK / 2, wz = cz * CHUNK + CHUNK / 2;
      const nearHub = GEOGRAPHY.hubs.some((h) => {
        const hw = worldFromLonLat(h.lon, h.lat);
        return Math.hypot(hw.x - wx, hw.z - wz) < 60;
      });
      if (roadsideMod.roadsideSiteKind(hashRand(cx, cz, 99)(),
          terrainAtWorld(wx, wz).terrain, nearHub) === "inn")
        found = { cx, cz, wx: wx - 10, wz };
    }
  assert.ok(found, "길가 객잔 청크를 찾았다");
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  S.player.pos.set(0, 0, 184.8);
  enterWilderness(0, 1);
  // 객잔 앞으로 이동 (월드 좌표 직접 배치 + 청크 갱신)
  S.wilderness.worldX = found.wx; S.wilderness.worldZ = found.wz + 9;
  S.wilderness.travelMeters = 500;
  S.player.pos.set(found.wx - S.wilderness.worldX0, 0,
    found.wz + 9 - S.wilderness.worldZ0);
  S.wilderness.chunkCx = null; S.wilderness.chunkCz = null;
  updateWildChunks();
  const summary = roadsideMod.roadsideInnSummary();
  const siteInfo = summary.find((s) => s.id === roadsideMod.roadsideInnId(found.cx, found.cz));
  assert.ok(siteInfo, `객잔 부지 등록 ${JSON.stringify(summary)}`);
  assert.equal(siteInfo.staffCount, 3, "주인·점소이·길손 상주");
  const site = S.roadsideSites.find((s) => s.id === siteInfo.id);
  const owner = S.npcs.find((n) => n.roadsideInnId === site.id && n.roadsideRole === "owner");
  const waiter = S.npcs.find((n) => n.roadsideInnId === site.id && n.roadsideRole === "waiter");
  assert.equal(owner.job, "innkeeper");
  assert.equal(waiter.job, "waiter");
  assert.ok(owner.schedule && waiter.schedule, "일과 연동 앵커");
  assert.equal(roadsideMod.insideRoadsideInn(), true, "안전 반경 안");
  assert.equal(roadMod.maybeSpawnRoadEvent(), null, "객잔 안에서는 새 사건 없음");

  // 낮: 앉아 식사 + 정보 거래 + 길 소문 + 간단 의뢰
  S.gameMin = 1440 + 600; // 2일차 10:00
  S.player.gold = 500; S.player.hp = 40; S.roadsideErrand = null;
  S.roadsideInns = {}; S.revenge = null; S.accusation = null; S.traces = [];
  const gold0 = S.player.gold, min0 = S.gameMin;
  S.player.pos.set(owner.pos.x + 1.2, 0, owner.pos.z);
  tryInteract();
  clickMenuOption("자리에 앉아 식사");
  assert.equal(S.player.gold, gold0 - 15, "식사값");
  assert.ok(S.player.hp > 40, "식사 체력 회복");
  assert.equal(S.gameMin, min0 + 30, "앉아 먹는 시간 경과");
  assert.ok(roadsideMod.nearestRoadsideSeat(0.6), "자리에 앉아 있다");
  S.player.pos.set(waiter.pos.x + 1.2, 0, waiter.pos.z);
  tryInteract();
  clickMenuOption("정보 거래");
  assert.equal(S.player.gold, gold0 - 25, "정보값 10냥");
  tryInteract();
  clickMenuOption("길 소문 듣기");
  assert.equal(S.roadsideInns[site.id].rumorDay, 2, "소문 하루 1회 기록");
  // 탁자 자리 상호작용
  const seat = roadsideMod.ROADSIDE_INN_SPOTS.seats[2];
  S.player.pos.set(site.x + seat.x, 0, site.z + seat.z);
  // 점소이가 가까우면 NPC 메뉴가 먼저이므로 점소이를 멀리 둔다
  for (const staff of S.npcs.filter((n) => n.roadsideInnId === site.id))
    staff.pos.set(site.x - 5, 0, site.z - 3);
  tryInteract();
  assert.ok(elements.get("menuBtns").children
    .some((b) => b.textContent.includes("이 자리에 앉아 식사")), "탁자 자리 메뉴");
  clickMenuOption("취소하고 나가기");
  // 간단 의뢰 수락 (종류는 결정적; 납품형이면 물건을 채워 완료까지)
  owner.pos.set(site.x + roadsideMod.ROADSIDE_INN_SPOTS.owner.x, 0,
    site.z + roadsideMod.ROADSIDE_INN_SPOTS.owner.z);
  S.player.pos.set(owner.pos.x + 1.2, 0, owner.pos.z);
  tryInteract();
  clickMenuOption("간단 의뢰:");
  assert.ok(S.roadsideErrand, "의뢰 수락");
  const errandDef = roadsideMod.ROADSIDE_ERRANDS[S.roadsideErrand.kind];
  if (errandDef.itemId) {
    S.inventory[errandDef.itemId] = errandDef.itemCount;
    const goldBefore = S.player.gold;
    tryInteract();
    clickMenuOption("납품하기");
    assert.equal(S.roadsideErrand, null, "납품 완료");
    assert.ok(S.player.gold > goldBefore, "의뢰 보상");
  }

  // 밤 숙박: 습격 없는 밤 (복수 도래가 밤에 걸려도 기상 후로 미뤄진다)
  S.gameMin = 1440 + 20 * 60; // 2일차 20:00
  S.player.hp = 25; S.player.injuryT = 20;
  S.revenge = { state: "coming", forId: "x", dueGameMin: 1440 + 26 * 60,
    warnGameMin: 1440 + 2 * 60, warned: true, prepared: 0 };
  const goldNight = S.player.gold;
  S.player.pos.set(owner.pos.x + 1.2, 0, owner.pos.z);
  tryInteract();
  clickMenuOption("숙박 (25냥");
  assert.equal(S.gameMin, 2880 + 7 * 60, "다음 날 아침 7시 기상");
  assert.equal(S.player.gold, goldNight - 25, "숙박료");
  assert.ok(S.player.hp >= S.player.maxHp, "체력 가득");
  assert.equal(S.player.injuryT, 0, "내상 해소");
  assert.ok(S.revenge.dueGameMin > S.gameMin, "복수 도래 연기 (습격 없는 밤)");
  assert.equal(S.revenge.state, "coming", "복수자가 밤에 습격하지 않았다");
  // 객잔 안에서 복수 도래 시각이 되어도 들어오지 못한다
  S.revenge.dueGameMin = S.gameMin;
  step(1 / 30);
  assert.ok(S.revenge.dueGameMin > S.gameMin, "객잔 안 복수 연기");
  assert.equal(S.revenge.state, "coming");
  S.revenge = null;

  // 운기조식 방: 낮에도 2시간
  S.gameMin = 2880 + 600;
  S.player.hp = 30;
  const minMed = S.gameMin;
  S.player.pos.set(owner.pos.x + 1.2, 0, owner.pos.z);
  tryInteract();
  clickMenuOption("운기조식 방");
  assert.equal(S.gameMin, minMed + 120, "운기 방 2시간");
  assert.ok(S.player.hp > 30, "운기 체력 회복");

  // 세이브 왕복: 객잔 기록·진행 의뢰 유지, 구버전은 빈 상태
  S.roadsideErrand = { siteId: site.id, kind: "parcel", day: 3,
    targetHubId: "luoyang", targetName: "낙양", banditEventId: null };
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  assert.equal(saved.roadsideErrand.targetHubId, "luoyang");
  S.roadsideInns = {}; S.roadsideErrand = null;
  saveMod.applySaveData(saved);
  assert.equal(S.roadsideErrand.kind, "parcel", "세이브 왕복 의뢰 유지");
  assert.ok(S.roadsideInns[site.id], "세이브 왕복 객잔 기록 유지");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.roadsideInns; delete oldSave.roadsideErrand;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.roadsideInns, {});
  assert.equal(S.roadsideErrand, null);
  console.log(`    roadside inn ${site.name} chunk=${found.cx},${found.cz} staff=3`);
});


check("소리: 절차 환경음·효과음·음소거·자동재생 정책·세이브 설정", () => {
  // 코어/게임 패리티: 믹스·설정·스펙·발걸음 간격
  const scenes = [
    { locationKind: "city", zoneKind: "border", hour: 10, npcNear: 18 },
    { locationKind: "city", zoneKind: "alley", hour: 22, npcNear: 14 },
    { locationKind: "city", facility: "inn", hour: 19, npcNear: 8 },
    { wilderness: true, terrain: "mountain", hour: 23, elevation: 18 },
    { wilderness: true, insideRoadsideInn: true, hour: 20 },
    { locationKind: "sect", hour: 6.2 },
  ];
  for (const scene of scenes)
    assert.deepEqual(audioMod.ambientMixFor(scene), coreAudio.ambientMixFor(scene));
  assert.deepEqual(audioMod.SFX_SPECS, coreAudio.SFX_SPECS);
  assert.deepEqual(audioMod.sanitizeAudioSettings({ muted: true, volume: 5 }),
    coreAudio.sanitizeAudioSettings({ muted: true, volume: 5 }));
  assert.equal(audioMod.effectiveMasterGain({ muted: false, volume: 1 }),
    coreAudio.effectiveMasterGain({ muted: false, volume: 1 }));
  assert.ok(audioMod.effectiveMasterGain({ muted: false, volume: 1 }) <=
    audioMod.MASTER_VOLUME_CAP, "볼륨 상한");
  assert.equal(audioMod.footstepIntervalSec(5.5), coreAudio.footstepIntervalSec(5.5));

  // 자동재생 정책: 첫 입력(unlock) 전에는 컨텍스트가 없고 무음이다
  assert.equal(audioMod.audioState().started, false, "입력 전 오디오 미시작");
  assert.equal(audioMod.playSfx("hit"), false, "입력 전 효과음 없음");
  const marketMix = audioMod.updateAudioScene(scenes[0]);
  assert.equal(audioMod.dominantLayer(marketMix), "market", "낮 시전은 시장 소리");
  assert.equal(audioMod.audioState().started, false, "믹스 계산만으로 시작하지 않는다");

  // 첫 입력 뒤 시작: 환경음 루프(노이즈 소스+LFO)가 실제로 구성된다
  assert.equal(audioMod.unlockAudio(), true);
  assert.equal(audioMod.audioState().started, true);
  assert.equal(globalThis.__audioStub.contexts, 1);
  assert.ok(globalThis.__audioStub.sources >= 5, "환경음 노이즈 레이어 5종");
  assert.ok(globalThis.__audioStub.started >= 10, "레이어+LFO 시작");

  // 장소·시간대 전환
  const innMix = audioMod.updateAudioScene(scenes[2]);
  assert.ok(innMix.inn > 0.7 && innMix.market === 0, "객잔 실내");
  const redMix = audioMod.updateAudioScene(scenes[1]);
  assert.ok(redMix.nightlife > 0.5, "홍등가 밤");
  const wildMix = audioMod.updateAudioScene(scenes[3]);
  assert.ok(wildMix.wind > 0.6 && wildMix.crickets > 0.3, "밤 산: 바람+풀벌레");

  // 효과음 + 쿨다운 + 발걸음
  assert.equal(audioMod.playSfx("hit"), true);
  assert.equal(audioMod.playSfx("hit"), false, "연타 쿨다운");
  assert.equal(audioMod.playSfx("없는소리"), false);
  assert.equal(audioMod.playSfx("questComplete"), true);
  audioMod.resetFootsteps();
  assert.equal(audioMod.updateFootsteps(0.5, 5.5, false, true), false, "한 걸음 미만");
  assert.equal(audioMod.updateFootsteps(1.6, 5.5, false, true), true, "발걸음");
  assert.equal(audioMod.updateFootsteps(3, 14, true, true), true, "말발굽");

  // 기존 시스템 훅: 경공 대시·공격 휘두름·객잔 의뢰 완료가 소리를 낸다
  loadLocation("hangzhou", "travel");
  S.started = true; S.player.energy = 100; S.player.dashT = 0;
  S.player.dashCooldownT = 0; S.player.attackCd = 0; S.player.downed = false;
  { const t0 = Date.now(); while (Date.now() - t0 < 850) {} } // 효과음 쿨다운(최대 800ms) 경과
  const startedBefore = globalThis.__audioStub.started;
  assert.equal(tryDash(0, 1), true);
  tryAttack();
  S.quests.delivery = { state: "active", opened: false };
  completeQuest("delivery");
  assert.ok(globalThis.__audioStub.started > startedBefore + 3,
    `훅 효과음 노드 ${globalThis.__audioStub.started - startedBefore}개`);

  // 음소거 토글(칩 버튼) + 볼륨 슬라이더
  uiMod.updateHud();
  const muteBtn = elements.get("btnMute");
  assert.ok(muteBtn && muteBtn._listeners.click?.length, "음소거 칩 바인딩");
  muteBtn.click();
  assert.equal(audioMod.getAudioSettings().muted, true);
  assert.equal(audioMod.audioState().masterGain, 0);
  assert.equal(audioMod.playSfx("dash"), false, "음소거 중 효과음 없음");
  muteBtn.click();
  assert.equal(audioMod.getAudioSettings().muted, false);
  const vol = elements.get("audioVolume");
  vol.value = "30";
  for (const fn of vol._listeners.input || []) fn();
  assert.equal(audioMod.getAudioSettings().volume, 0.3);

  // 세이브 포함 + 구버전 호환
  audioMod.setMuted(true);
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.deepEqual(saved.audio, { muted: true, volume: 0.3 });
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  audioMod.setAudioSettings({ muted: false, volume: 0.8 });
  saveMod.applySaveData(saved);
  assert.deepEqual(audioMod.getAudioSettings(), { muted: true, volume: 0.3 },
    "세이브의 음소거·볼륨 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.audio;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  audioMod.setAudioSettings({ muted: false, volume: 0.8 });
  saveMod.applySaveData(oldSave);
  assert.deepEqual(audioMod.getAudioSettings(), { muted: false, volume: 0.8 },
    "구버전 세이브는 지금 설정 유지");
  console.log(`    audio stub contexts=${globalThis.__audioStub.contexts} ` +
    `osc=${globalThis.__audioStub.oscillators} sources=${globalThis.__audioStub.sources}`);
});


check("모바일 무장 버튼 + 상단 HUD 겹침: 큰 버튼 터치 토글, 대표 뷰포트 사각형 무겹침", () => {
  const html = readFileSync(new URL("index.html", root), "utf8");
  const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
  // 무장 버튼은 상단 칩이 아니라 터치 클러스터에 있다 (나침반에 깔리지 않음)
  const chipsHtml = html.slice(html.indexOf('id="chips"'), html.indexOf('id="detailPanel"'));
  const touchHtml = html.slice(html.indexOf('id="touch"'));
  assert.ok(!chipsHtml.includes("btnArmed"), "무장 버튼이 상단 칩에 없음");
  assert.ok(touchHtml.includes('id="btnArmed"'), "무장 버튼이 터치 클러스터에 있음");
  assert.ok(css.includes("flex-wrap:wrap"), "칩 줄 줄바꿈");
  // 키 분리: R=운기 전용, T=무장 (예전엔 R이 둘 다 토글했다)
  const inputSrc = readFileSync(new URL("src/game/input.js", root), "utf8");
  assert.ok(!/KeyR[^\n]*toggleArmed/.test(inputSrc), "R은 무장을 토글하지 않음");
  assert.ok(/KeyT[^\n]*toggleArmed/.test(inputSrc), "T가 무장 토글");
  assert.ok(html.includes("T 무장/해제"), "도움말에 무장 키 안내");
  // 터치(pointerdown)로 실제 토글 + 라벨이 상태/행동을 함께 표시
  const btn = elements.get("btnArmed");
  const before = S.player.armed === true;
  uiMod.updateHud();
  assert.ok(btn.textContent.includes(before ? "무장중" : "비무장"), "버튼 상태 라벨");
  assert.ok(btn.textContent.includes(before ? "눌러 해제" : "눌러 무장"), "버튼 행동 라벨");
  btn.dispatch("pointerdown");
  assert.equal(S.player.armed, !before, "무장 버튼 터치 토글");
  btn.dispatch("pointerdown");
  assert.equal(S.player.armed, before, "무장 버튼 재터치 복원");
  // CSS에서 핵심 수치를 읽어 대표 뷰포트 사각형 겹침을 검사한다.
  // 높이 추정: HUD 86~90(시계 2줄 포함), 나침반 78(정보 1줄)/92(2줄),
  // 의뢰줄 44(2줄), 의뢰 버튼 열 152(4개), 칩 너비는 라벨 길이 추정.
  const num = (re, label) => { const m = css.match(re); assert.ok(m, label); return Number(m[1]); };
  const armedW = num(/#btnArmed \{[^}]*width:(\d+)px/, "무장 버튼 너비");
  const armedH = num(/#btnArmed \{[^}]*height:(\d+)px/, "무장 버튼 높이");
  const armedRight = num(/#btnArmed \{ right:(\d+)px/, "무장 버튼 right");
  const armedBottom = num(/#btnArmed \{[^}]*bottom:calc\((\d+)px/, "무장 버튼 bottom");
  assert.ok(armedW >= 64 && armedH >= 64, `무장 버튼 터치 크기 ${armedW}x${armedH}`);
  const compassTopStacked = num(/@media \(max-width:1100px\) \{\s*#compass \{ top:calc\((\d+)px/, "나침반 stacked top");
  const questTopStacked = num(/#questTracker \{ top:calc\((\d+)px[^}]*max-width:78vw/, "퀘스트 트래커 stacked top");
  const touchBtn = (id, defW = 66, defH = 66) => {
    const m = css.match(new RegExp(`#${id}\\s*\\{([^}]*)\\}`));
    assert.ok(m, id);
    const body = m[1];
    const get = (re) => { const x = body.match(re); return x ? Number(x[1]) : null; };
    return { right: get(/right:(\d+)px/), left: get(/left:(\d+)px/),
      bottom: get(/bottom:calc\((\d+)px/), w: get(/width:(\d+)px/) ?? defW,
      h: get(/height:(\d+)px/) ?? defH };
  };
  const viewports = [[360, 740], [390, 844], [430, 932], [800, 360], [1024, 768], [1280, 800]];
  for (const [W, H] of viewports) {
    const stacked = W <= 1100, small = W <= 480, short = H <= 500;
    const rects = {};
    const hudW = small ? 136 : 148;
    rects.hud = { x: 8, y: 8, w: hudW, h: small ? 86 : 90 };
    // 칩: 경계 칩까지 뜬 최악 경우 너비 추정으로 줄바꿈 시뮬레이션
    const chipWidths = [70, 62, 58, 58, 36, 36, 34], gap = small ? 4 : 5;
    const chipsMaxW = W - (small ? 160 : 176);
    let rows = 1, rowW = 0;
    for (const w of chipWidths) {
      const add = (rowW ? gap : 0) + w;
      if (rowW && rowW + add > chipsMaxW) { rows++; rowW = w; } else rowW += add;
    }
    const chipsW = Math.min(chipsMaxW, chipWidths.reduce((a, b) => a + b, 0) + gap * 6);
    rects.chips = { x: W - 8 - chipsW, y: 8, w: chipsW, h: rows * 30 + (rows - 1) * gap };
    const compassW = stacked ? Math.min(340, W * 0.92) : Math.min(320, W * 0.52);
    rects.compass = { x: (W - compassW) / 2, y: stacked ? compassTopStacked : 8,
      w: compassW, h: 58 };
    // 퀘스트 표시는 트래커 한 곳: 최대 3줄(≈56px). 버튼 열은 눌렀을 때만
    // 트래커 바로 아래에 열리므로 겹침 검사도 그 위치로 한다.
    rects.questLine = short
      ? { x: 154, y: questTopStacked, w: Math.min(W * 0.52, W - 340), h: 56 }
      : { x: 8, y: stacked ? questTopStacked : 102,
          w: stacked ? W * 0.78 : Math.min(W * 0.62, 340), h: 56 };
    rects.questPanel = { x: rects.questLine.x, y: rects.questLine.y + 61,
      w: Math.min(rects.questLine.w, 220), h: short ? 52 : 120 };
    rects.btnArmed = { x: W - armedRight - armedW, y: H - armedBottom - armedH, w: armedW, h: armedH };
    rects.joyBase = { x: 18, y: H - 24 - 124, w: 124, h: 124 };
    for (const id of ["btnAtk", "btnDash", "btnLeap", "btnAct", "btnDis", "btnMed", "btnMap"]) {
      const b = touchBtn(id);
      if (short && id === "btnMed") { b.left = 154; b.bottom = 24; }
      if (short && id === "btnMap") { b.left = 224; b.bottom = 24; }
      rects[id] = { x: b.left ?? (W - b.right - b.w), y: H - b.bottom - b.h, w: b.w, h: b.h };
    }
    const names = Object.keys(rects);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const a = rects[names[i]], b = rects[names[j]];
      const overlap = a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 &&
        a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
      assert.ok(!overlap, `${W}x${H} ${names[i]}↔${names[j]} 겹침 ` +
        `(${JSON.stringify(a)} vs ${JSON.stringify(b)})`);
    }
    for (const [name, r] of Object.entries(rects))
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H,
        `${W}x${H} ${name} 화면 밖 ${JSON.stringify(r)}`);
  }
  // 퀘스트 중복 제거: 패널은 버튼만(정보 줄 없음), 기본 숨김, 트래커 탭으로 연다
  const actionsSrc = readFileSync(new URL("src/game/actions.js", root), "utf8");
  assert.ok(!actionsSrc.includes("questInfo"), "의뢰 패널에 정보 줄 중복 없음");
  assert.ok(css.includes("#questPanel.open"), "버튼 열은 열렸을 때만 표시");
  assert.ok(html.indexOf('id="questPanel"') > html.indexOf('id="questTracker"') &&
    html.indexOf('id="questPanel"') < html.indexOf('id="compass"'), "버튼 열이 트래커 안에 있음");
  console.log(`    armedBtn=${armedW}x${armedH} viewports=${viewports.length} 무겹침`);
  // WebGL 컨텍스트 상실/복원: 복원 시 전 재질·텍스처 강제 갱신 + 그림자맵 폐기
  const canvasEl = elements.get("game");
  // needsUpdate는 쓰기 전용 세터라 version 증가로 갱신 여부를 본다
  const matVer = new Map(), texVer = new Map();
  sceneMod.scene.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { matVer.set(m, m.version);
      for (const v of Object.values(m)) if (v && v.isTexture) texVer.set(v, v.version); }
  });
  const matCount = matVer.size, texCount = texVer.size;
  sceneMod.sun.shadow.map = { dispose() { this.disposed = true; } };
  canvasEl.dispatch("webglcontextlost");
  mainMod.frame(performance.now() + 16); // 상실 중에는 그리지 않고 죽지 않는다
  canvasEl.dispatch("webglcontextrestored");
  let matUpdated = 0, texUpdated = 0;
  for (const [m, v] of matVer) if (m.version > v) matUpdated++;
  for (const [t, v] of texVer) if (t.version > v) texUpdated++;
  assert.ok(matCount > 0 && matUpdated === matCount, `복원 시 재질 갱신 ${matUpdated}/${matCount}`);
  assert.ok(texCount === 0 || texUpdated > 0, `복원 시 텍스처 재업로드 ${texUpdated}/${texCount}`);
  assert.equal(sceneMod.sun.shadow.map, null, "복원 시 그림자맵 폐기(검은 지면 방지)");
  console.log(`    glRestore mats=${matUpdated} tex=${texUpdated}`);
});

check("날씨: 기후·전이·영향(시야/이동/소문/NPC 동선)·연출·소리·세이브", () => {
  // 코어/게임 패리티: 가중치·영향·굴림·전이·정리·계절
  const climates = [
    { terrain: "water", lat: 30.3, hour: 10 }, { terrain: "jungle", lat: 22.5, hour: 15 },
    { terrain: "snow", lat: 47, hour: 6 }, { terrain: "desert", lat: 38.5, hour: 12 },
    { terrain: "mountain", lat: 34, hour: 6, elevation: 12 },
  ];
  for (const c of climates) {
    assert.deepEqual(weatherMod.weatherWeights(c, 540), coreWeather.weatherWeights(c, 540));
    assert.deepEqual(weatherMod.rollWeather("cloudy", c, 540, weatherMod.weatherRng(99)),
      coreWeather.rollWeather("cloudy", c, 540, coreWeather.weatherRng(99)));
  }
  for (const kind of coreWeather.WEATHER_KINDS)
    assert.deepEqual(weatherMod.weatherEffects(kind, 0.85),
      coreWeather.weatherEffects(kind, 0.85));
  assert.deepEqual(weatherMod.seasonOf(90 * 1440), coreWeather.seasonOf(90 * 1440));
  assert.deepEqual(weatherMod.sanitizeWeather({ kind: "hail" }), null);
  // 지역 기후가 실제로 갈린다: 항주(수향) 비 > 서역 사막 비
  assert.ok(weatherMod.weatherWeights(climates[0], 540).rain >
    weatherMod.weatherWeights(climates[3], 540).rain * 4, "강남 비 vs 서역");
  assert.ok(weatherMod.weatherWeights(climates[2], 540).snow >
    weatherMod.weatherWeights(climates[2], 540).clear, "북해 눈");

  // 이동 속도: 같은 길을 맑음/눈에서 걸어 거리 비교
  loadLocation("hangzhou", "travel");
  S.started = true; S.gameMin = 600; S.player.downed = false; S.horse.mounted = false;
  const measureWalk = () => {
    S.player.pos.set(0, 0, 133); S.player.vy = 0;
    keys.KeyW = true;
    for (let i = 0; i < 60; i++) step(1 / 30);
    keys.KeyW = false;
    return 133 - S.player.pos.z;
  };
  weatherMod.forceWeather("clear", 0.5, 100000);
  const clearDist = measureWalk();
  weatherMod.forceWeather("snow", 1, 100000);
  const snowDist = measureWalk();
  assert.ok(clearDist > 8 && snowDist < clearDist * 0.9,
    `눈길 이동 감속 clear=${clearDist.toFixed(1)} snow=${snowDist.toFixed(1)}`);

  // NPC 동선: 폭우 저녁에는 여가 NPC가 집/처마 밑으로 모인다
  S.gameMin = 19 * 60 + 30;
  weatherMod.forceWeather("storm", 1, 100000);
  loadLocation("hangzhou", "travel");
  const sheltered = S.npcs.filter((n) => n.weatherShelter).length;
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(sheltered >= 5, `폭우에 처마 밑으로 모인 NPC ${sheltered}명`);
  weatherMod.forceWeather("clear", 0.5, 100000);
  loadLocation("hangzhou", "travel");
  assert.equal(S.npcs.filter((n) => n.weatherShelter).length, 0, "맑으면 동선 그대로");

  // 소문 전파: 개방 거지 경유 8m 소문이 맑음에는 닿고 폭우에는 끊긴다
  const beggar = S.npcs.find((n) => n.role === "beggar" && n.active && !n.dead);
  const listener = S.npcs.find((n) => n !== beggar && n.active && !n.dead);
  for (const n of S.npcs) n.memories = [];
  beggar.pos.set(0, 0, 84); listener.pos.set(11.2, 0, 84);
  beggar.memories = ["evt_weather"];
  weatherMod.forceWeather("storm", 1, 100000);
  systemsMod.spreadRumors();
  assert.ok(!listener.memories.includes("evt_weather"), "폭우에는 소문이 끊긴다");
  weatherMod.forceWeather("clear", 0.5, 100000);
  systemsMod.spreadRumors();
  assert.ok(listener.memories.includes("evt_weather"), "맑으면 개방 소문이 닿는다");

  // 연출: 비 파티클·실내 차단·눈송이, 안개 밀도, 비 오는 밤 등롱 상향
  weatherMod.forceWeather("rain", 0.95, 100000);
  const rainFx = weatherMod.currentWeatherEffects();
  weatherFxMod.updateWeatherFx(0.016, S.player.pos, rainFx, 1, false);
  assert.equal(weatherFxMod.weatherFxState().rainVisible, true, "비 줄기 파티클");
  assert.ok(weatherFxMod.weatherFxState().rainOpacity > 0.4, "밤 빗줄기 반짝임");
  weatherFxMod.updateWeatherFx(0.016, S.player.pos, rainFx, 1, true);
  assert.equal(weatherFxMod.weatherFxState().rainVisible, false, "실내에서는 비 차단");
  weatherFxMod.updateWeatherFx(0.016, S.player.pos,
    weatherMod.weatherEffects("snow", 0.9), 0, false);
  assert.equal(weatherFxMod.weatherFxState().flakesVisible, true, "눈송이 파티클");
  S.gameMin = 23 * 60; // 밤
  weatherMod.forceWeather("clear", 0.5, 100000);
  mainMod.updateSky();
  const clearLantern = sceneMod.lanternLight.intensity;
  const clearFog = sceneMod.scene.fog.density;
  weatherMod.forceWeather("rain", 0.95, 100000);
  mainMod.updateSky();
  assert.ok(sceneMod.lanternLight.intensity > clearLantern * 1.2,
    `비 오는 밤 등롱 상향 ${clearLantern.toFixed(2)}->${sceneMod.lanternLight.intensity.toFixed(2)}`);
  weatherMod.forceWeather("fog", 0.95, 100000);
  mainMod.updateSky();
  assert.ok(sceneMod.scene.fog.density > clearFog * 2.5, "안개 시야 축소");
  uiMod.updateHud();
  assert.ok(elements.get("clockLine").textContent.includes("안개"), "HUD 날씨 표시");

  // 소리: 빗소리 레이어·지붕 빗소리·천둥 (코어 패리티 포함)
  const rainScene = { locationKind: "city", zoneKind: "border", hour: 10, npcNear: 18,
    weatherKind: "rain", weatherIntensity: 0.9 };
  assert.deepEqual(audioMod.ambientMixFor(rainScene), coreAudio.ambientMixFor(rainScene));
  const rainMix = audioMod.updateAudioScene(rainScene);
  assert.ok(rainMix.rain > 0.7, "빗소리 레이어");
  assert.equal(audioMod.playSfx("thunder"), true, "천둥 효과음");
  const roofMix = audioMod.updateAudioScene({ locationKind: "city", facility: "inn",
    hour: 21, weatherKind: "storm", weatherIntensity: 1 });
  assert.ok(roofMix.rain > 0.3 && roofMix.rain < rainMix.rain, "객잔 지붕 빗소리");

  // 전이: 만료되면 sim이 다시 굴린다 (배속을 올려 게임 시간 전진)
  weatherMod.forceWeather("clear", 0.5, 1);
  const seedBefore = S.weather.seed;
  S.timeScale = 600;
  for (let i = 0; i < 30; i++) step(1 / 30);
  S.timeScale = 6;
  assert.ok(S.weather.seed > seedBefore && S.weather.untilGameMin > S.gameMin,
    "만료 후 새 날씨 구간");

  // 세이브 포함 + 구버전 호환
  weatherMod.forceWeather("snow", 0.8, 100000);
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.weather.kind, "snow", "날씨 세이브 포함");
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  weatherMod.forceWeather("clear", 0.5, 100000);
  saveMod.applySaveData(saved);
  assert.equal(S.weather.kind, "snow", "날씨 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.weather;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(S.weather, null, "구버전은 비워 두고 새로 굴린다");
  assert.ok(["clear", "cloudy"].includes(weatherMod.ensureWeather().kind));
  weatherMod.forceWeather("clear", 0.5, 100000); // perf 체크 결정성
  S.gameMin = 600;
  console.log(`    weather sheltered=${sheltered} walk clear=${clearDist.toFixed(1)}m snow=${snowDist.toFixed(1)}m`);
});


check("마교 콘텐츠: 서열전 사다리·하극상·교내 의뢰·배급·세이브", () => {
  // 코어/게임 패리티
  assert.deepEqual(magyoMod.MAGYO_LADDER, coreMagyo.MAGYO_LADDER);
  const ctx = { isMember: true, atHub: true, gameMin: 600, duelActive: false, playerHp: 100 };
  assert.deepEqual(
    magyoMod.magyoChallengeEligibility(magyoMod.emptyMagyoState(), "magyo_hq_npc1", ctx),
    coreMagyo.magyoChallengeEligibility(coreMagyo.emptyMagyoState(), "magyo_hq_npc1", ctx));
  assert.deepEqual(
    magyoMod.resolveMagyoDuel(magyoMod.emptyMagyoState(), "magyo_hq_npc3", true, "challenge", 600),
    coreMagyo.resolveMagyoDuel(coreMagyo.emptyMagyoState(), "magyo_hq_npc3", true, "challenge", 600));
  assert.deepEqual(magyoMod.sanitizeMagyoState({ playerRank: 11, errand: { kind: "patrol", day: 0, done: ["gate"] } }),
    coreMagyo.sanitizeMagyoState({ playerRank: 11, errand: { kind: "patrol", day: 0, done: ["gate"] } }));

  // 마교 출신으로 본산 시작: 사다리 8인 + 감독이 테라스별로 선다
  weatherMod.forceWeather("clear", 0.5, 100000);
  sectsMod.applyOrigin("origin_magyo");
  S.magyo = null; S.ledger = []; S.gameMin = 9 * 60; // 1일차 아침 (순찰 의뢰)
  loadLocation("magyo_hq", "start");
  S.started = true;
  const ladderNpcs = S.npcs.filter((n) => n.magyoRung);
  assert.equal(ladderNpcs.length, 8, `서열 사다리 ${ladderNpcs.length}인`);
  assert.ok(npc("magyo_hq_npc2"), "서열전 감독 상주");
  assert.ok(npc("magyo_hq_npc1").pos.y > npc("magyo_hq_npc3").pos.y,
    "높은 서열일수록 높은 테라스");
  assert.ok(npc("magyo_hq_npc1").martialGrowth?.hpBonus > 0,
    "서열 NPC 무공 성장 체력 보너스");
  assert.equal(npc("magyo_hq_npc1").maxHp,
    280 + npc("magyo_hq_npc1").martialGrowth.hpBonus);
  assert.equal(magyoMod.magyoState().playerRank, 24, "신입 서열 24위");
  const talkAt = (id, substr) => {
    const n = npc(id);
    S.player.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    S.player.hp = Math.max(S.player.hp, 60);
    S.player.downed = false;
    tryInteract();
    clickMenuOption(substr);
  };
  const fightToWin = () => {
    for (let i = 0; i < 30 && S.duel; i++) {
      const n = S.duel.opponent;
      S.player.pos.set(magyoMod.MAGYO_ARENA.x - 1.2, magyoMod.MAGYO_ARENA.y, magyoMod.MAGYO_ARENA.z);
      S.player.yaw = Math.PI / 2;
      n.pos.set(magyoMod.MAGYO_ARENA.x + 0.6, magyoMod.MAGYO_ARENA.y, magyoMod.MAGYO_ARENA.z);
      S.player.attackCd = 0;
      tryAttack();
    }
    assert.equal(S.duel, null, "대결 종료");
  };

  // 교내 의뢰 1일차 순찰: 수주→지점 3곳→보고→공헌/금화
  const gold0 = S.player.gold, contrib0 = S.affiliation.contribution;
  talkAt("magyo_hq_npc2", "교내 의뢰 받기: 본산 순찰");
  assert.equal(magyoMod.magyoState().errand.kind, "patrol");
  for (const point of magyoMod.MAGYO_PATROL_POINTS) {
    S.player.pos.set(point.x, point.y, point.z);
    step(1 / 30);
  }
  assert.equal(magyoMod.magyoState().errand.ready, true, "순찰 완료 보고 가능");
  talkAt("magyo_hq_npc2", "교내 의뢰 보고: 본산 순찰");
  assert.equal(magyoMod.magyoState().errand, null);
  assert.ok(S.player.gold > gold0 && S.affiliation.contribution > contrib0,
    "의뢰 보상 공헌·금화");

  // 서열전 도전 승리: 교도(20위) 꺾고 자리 맞바꿈 + 원한 기록
  S.player.hp = 100;
  talkAt("magyo_hq_npc3", "서열전 도전");
  assert.equal(S.duel.kind, "magyo_rank");
  assert.ok(Math.abs(S.player.pos.y - magyoMod.MAGYO_ARENA.y) < 0.01, "연무장에서 대결");
  fightToWin();
  assert.equal(magyoMod.magyoState().playerRank, 20, "서열 20위로 상승");
  assert.equal(magyoMod.magyoOpponentRank(magyoMod.magyoState(), "magyo_hq_npc3"), 24);
  assert.ok(S.ledger.some((e) => e.subject === "magyo_hq_npc3" &&
    e.target === "player" && e.kind === "grudge"), "꺾인 상대의 원한이 남는다");

  // 다음 상대 혈수객에게 도전했다가 패배: 쿨다운 + 내 원한
  S.player.hp = 100;
  talkAt("magyo_rank_bloodhand", "서열전 도전");
  assert.equal(S.duel.kind, "magyo_rank");
  S.player.hp = 3;
  for (let i = 0; i < 180 && S.duel; i++) step(1 / 30);
  assert.equal(S.duel, null, "패배로 대결 종료");
  assert.equal(magyoMod.magyoState().playerRank, 20, "도전 패배는 서열 유지");
  assert.equal(magyoMod.magyoState().losses, 1);
  assert.ok(S.ledger.some((e) => e.subject === "player" &&
    e.target === "magyo_rank_bloodhand" && e.kind === "grudge"), "패배의 원한");
  assert.equal(magyoMod.startRankDuel(npc("magyo_rank_bloodhand"), "challenge"),
    false, "쿨다운 중 재도전 불가");

  // 하극상: 원한 깊은 혈수객이 유틸리티 AI 판단으로 도전장을 낸다
  S.player.hp = 100;
  S.ledger.push({ subject: "magyo_rank_bloodhand", target: "player",
    kind: "grudge", amount: 40, reason: "서열을 빼앗긴 굴욕", settled: false });
  magyoMod.magyoState().nextIncomingAt = S.gameMin;
  step(1 / 30);
  // 후보 중 누가 덤빌지는 성격·원한·전력 판단이라 특정 인물을 강제하지 않는다
  // (원한 깊은 혈수객이 물러서면 다음 후보가 도전할 수 있다).
  const challengerId = magyoMod.magyoState().pendingChallenge?.npcId;
  assert.ok(["magyo_rank_bloodhand", "magyo_hq_npc3"].includes(challengerId),
    `하극상 도전장 발급: ${challengerId}`);
  talkAt("magyo_hq_npc2", "하극상 도전에 응한다");
  assert.equal(S.duel.rankKind, "defense");
  fightToWin();
  assert.equal(magyoMod.magyoState().playerRank, 20, "방어 성공 서열 유지");
  assert.equal(magyoMod.magyoState().pendingChallenge, null);

  // 도전 거부 대가 → 강등 → 쿨다운 뒤 되갚기 (하극상 루프)
  S.magyo = magyoMod.issueMagyoChallenge(magyoMod.magyoState(), "magyo_hq_npc3", S.gameMin);
  assert.equal(magyoMod.refuseRankChallenge(), true);
  assert.equal(magyoMod.magyoState().playerRank, 24, "거부하면 서열을 내준다");
  S.gameMin += 12 * 60 + 1; // 재도전 쿨다운 경과
  S.player.hp = 100;
  talkAt("magyo_hq_npc3", "서열전 도전");
  fightToWin();
  assert.equal(magyoMod.magyoState().playerRank, 20, "하극상으로 자리 되찾기");

  // 링아웃 패배: 연무장을 벗어나면 패배 선언
  S.player.hp = 100;
  talkAt("magyo_rank_bloodhand", "서열전 도전");
  assert.equal(S.duel.kind, "magyo_rank");
  S.player.pos.set(magyoMod.MAGYO_ARENA.x + 12, magyoMod.MAGYO_ARENA.y, magyoMod.MAGYO_ARENA.z);
  step(1 / 30);
  assert.equal(S.duel, null, "링아웃으로 종료");
  assert.equal(magyoMod.magyoState().playerRank, 20);

  // 본산 배급: 감독에게 식사 (서열 20위는 정가)
  S.player.hp = 50;
  const goldBeforeMeal = S.player.gold;
  talkAt("magyo_hq_npc2", "교내 배급 식사");
  assert.equal(S.player.gold, goldBeforeMeal - 15);
  assert.ok(S.player.hp > 50, "배급 식사로 체력 회복");

  // 교내 의뢰 2일차 전언 / 3일차 산문 경계
  S.gameMin = 1440 + 9 * 60;
  talkAt("magyo_hq_npc2", "교내 의뢰 받기: 교내 전언");
  for (const targetId of [...magyoMod.magyoState().errand.targets])
    talkAt(targetId, "감독의 전언을 전한다");
  assert.equal(magyoMod.magyoState().errand.ready, true, "전언 완료");
  talkAt("magyo_hq_npc2", "교내 의뢰 보고: 교내 전언");
  S.gameMin = 2 * 1440 + 9 * 60;
  S.revenge = null; // 은원 복수자는 별도 체크에서 검증 — 경계 의뢰만 격리한다
  talkAt("magyo_hq_npc2", "교내 의뢰 받기: 산문 경계");
  S.player.pos.set(magyoMod.MAGYO_GATE_POINT.x, 0, magyoMod.MAGYO_GATE_POINT.z);
  for (let i = 0; i < 16 * 30 && !magyoMod.magyoState().errand.ready; i++)
    step(1 / 30);
  assert.equal(magyoMod.magyoState().errand.ready, true, "산문 경계 완료");
  talkAt("magyo_hq_npc2", "교내 의뢰 보고: 산문 경계");
  assert.equal(magyoMod.magyoState().errand, null);

  // 세이브 왕복 + 구버전 호환
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.magyo.playerRank, 20, "서열 세이브 포함");
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  magyoMod.magyoState().playerRank = 24;
  saveMod.applySaveData(saved);
  assert.equal(magyoMod.magyoState().playerRank, 20, "서열 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.magyo;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(magyoMod.magyoState().playerRank, 24, "구버전은 신입 서열부터");
  console.log(`    magyo rank=${saved.magyo.playerRank} wins=${saved.magyo.wins} ` +
    `losses=${saved.magyo.losses} ladder=${ladderNpcs.length}인`);
});


check("마교 본산 레이아웃: 흑석촌·산문 허락·교내 생활·프리뷰·경계·분타 구분", () => {
  const layout = hubLayoutOf("magyo_hq");
  assert.ok(layout, "본산 레이아웃 데이터");
  assert.ok(Math.abs(layout.bounds.maxX - layout.bounds.minX - 179.2) < 0.01);
  assert.ok(Math.abs(layout.bounds.maxZ - layout.bounds.minZ - 232.4) < 0.01);
  assert.equal(hubArrivalRadius("magyo_hq"), 123);
  assert.deepEqual(layout.travelPoint, { x: 0, z: 112 });
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|마교구역|핵심구역/.test(z.name)),
    "구역명은 장소명만 (이름표 없음)");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" && e.z === -25.2)
    .every((e) => !e.sign), "내문 간판 없음 (등롱 색으로 읽힌다)");

  // 소속 교도 시작: 정상 연무장, 핵심 구역 평온, 감독·사다리 자리 유지
  weatherMod.forceWeather("clear", 0.5, 100000);
  sectsMod.applyOrigin("origin_magyo");
  S.magyo = null; S.ledger = []; S.sectVisits = {}; S.npcPersist = {};
  S.sectGrudges = {}; S.factionGrudges = {}; S.gameMin = 9 * 60;
  loadLocation("magyo_hq", "start");
  S.started = true; S.player.downed = false; S.player.hp = 100;
  assert.ok(S.npcs.length >= 50, `본산 NPC ${S.npcs.length}명`);
  assert.ok(S.openBuildings.length >= 24, `열린 건물 ${S.openBuildings.length}채`);
  assert.ok(Math.abs(S.player.pos.y - magyoMod.MAGYO_ARENA.y) < 1.5,
    `시작 위치 정상 테라스 y=${S.player.pos.y}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "소속 교도 핵심 구역 평온");
  for (const rung of magyoMod.MAGYO_LADDER) {
    const n = npc(rung.npcId);
    assert.ok(n && n.zone, `사다리 ${rung.name} 상주·구역`);
    assert.ok(Math.abs(n.home.x - rung.spot[0]) < 0.01 &&
      Math.abs(n.home.z - rung.spot[1]) < 0.01, `${rung.name} 자리 유지`);
  }
  const menuLabels = () => elements.get("menuBtns").children.map((b) => b.textContent);
  const talk = (id) => { const n = npc(id);
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 2.4) m.pos.x += 25;
    S.player.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z); tryInteract();
    return menuLabels(); };
  let labels = talk("magyo_hq_npc2");
  assert.ok(labels.some((l) => l.includes("교내 의뢰 받기")), labels.join("|"));
  assert.ok(labels.some((l) => l.includes("교내 배급 식사")), labels.join("|"));
  labels = talk("magyo_hq_npc3");
  assert.ok(labels.some((l) => l.includes("서열전 도전")), labels.join("|"));
  assert.ok(martialMod.teacherArtsHere(npc("magyo_hq_npc3"))
    .some((a) => a.id === "magyo_blood_step"), "교도가 혈영보 지정 스승");
  assert.ok(martialMod.teacherArtsHere(npc("magyo_rank_bloodhall"))
    .some((a) => a.id === "hyeolma_art"), "혈마당주가 혈마공 지정 스승");
  // 교내 생활: 숙소 운기·반당·약방·장서각·연무장 수련이 본산 안에서 닿는다
  labels = talk("magyo_hq_host");
  assert.ok(labels.some((l) => l.includes("사문 숙소에서 운기조식")), labels.join("|"));
  assert.ok(economyMod.shopContextForNpc(npc("magyo_hq_cook")), "교도 반당 상점·식사");
  assert.ok(economyMod.shopContextForNpc(npc("magyo_hq_sect_pharmacist")),
    "교내 약방 치료·상점");
  assert.ok(economyMod.shopContextForNpc(npc("magyo_hq_innkeeper")), "흑석객잔 상점");
  assert.ok(economyMod.shopContextForNpc(npc("magyo_hq_pharmacist")), "흑석약방 상점");
  labels = talk("magyo_hq_librarian");
  assert.ok(labels.some((l) => l.includes("서가 열람") && !l.includes("불가")),
    labels.join("|"));
  labels = talk("magyo_hq_arena_disciple");
  assert.ok(labels.some((l) => l.includes("연무장 수련")), labels.join("|"));
  // 거점 내 의뢰 풀 (교내 의뢰와 별개로 마을·교내 의뢰인이 낸다)
  let questOffers = 0;
  for (let period = 0; period < 24; period++) {
    S.gameMin = period * quests.QUEST_REFRESH_GAME_MIN + 540;
    questOffers += quests.questDefsHere().length;
  }
  assert.ok(questOffers > 0, `본산 의뢰 풀 ${questOffers}건`);
  S.gameMin = 9 * 60;

  // 프리뷰 실루엣: 레이아웃 건물·테라스가 병합 메시로 선다
  const preview = buildHubPreview(locationById("magyo_hq"));
  let meshes = 0;
  preview.traverse((o) => { if (o.isMesh || o.isPoints) meshes++; });
  assert.ok(meshes <= 3, `본산 프리뷰 meshes=${meshes}`);
  assert.ok(preview.userData.previewTriangles > 1000,
    `본산 프리뷰 triangles=${preview.userData.previewTriangles}`);

  // 낭인 손님: 마을 평온 → 무단 외곽 경고 → 산문 허락 후 외곽 평온, 핵심 제한
  S.faction = "nangin"; S.player.standing = 15; S.player.credit = 20;
  S.player.disguised = false;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.sectVisits = {}; S.npcPersist = {};
  loadLocation("magyo_hq", "travel");
  assert.ok(Math.abs(S.player.pos.z - 112) <= 11, `도착은 흑석촌 역참 z=${S.player.pos.z}`);
  S.player.pos.set(0, 0, 93.8); // 흑석촌
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "흑석촌은 공개·평온");
  assert.equal(zoneKindAt(0, 93.8), "sect_village");
  S.player.pos.set(-8.4, 3.61, 10.5); // 허락 없이 하위 테라스(외곽)
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, `무단 진입 경고 stage=${S.sectAlert.stage}`);
  S.player.pos.set(0, 0, 93.8);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.ok(S.sectAlert.stage <= 1, "마을로 물러나면 가라앉음");
  const guard = npc("magyo_hq_guard1");
  S.player.pos.set(guard.pos.x + 1.2, guard.pos.y, guard.pos.z);
  tryInteract();
  clickMenuOption("산문 출입 허락 청하기 — 의뢰·용무");
  assert.ok(S.sectVisits.magyo_hq, "산문 허락 기록");
  S.player.pos.set(-8.4, 3.61, 10.5);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "허락받은 손님 외곽 평온");
  S.player.pos.set(0, 10.51, -27.44); // 서열전 연무장(핵심)
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "손님 핵심 구역 제한 경고");
  // 정파인은 허락 대상이 아니고 본산에서 즉시 적대다
  S.faction = "jeongpa"; S.player.standing = 30; S.sectVisits = {};
  assert.equal(sectAccessMod.requestSectPermit(locationById("magyo_hq"),
    "quest", "산문지기").granted, false, "정파 허락 거부");
  loadLocation("magyo_hq", "travel");
  S.player.pos.set(0, 0.4, 26.32);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, "정파인 본산 즉시 적대");

  // 경계 이탈: 남쪽 경계를 나가면 야외로 이어지고, 도착 오프셋은 bounds 안
  S.faction = "magyo"; S.player.standing = -20;
  S.affiliation = { originId: "origin_magyo", sectId: "magyo",
    contribution: 10, joinedAtGameMin: 0, former: [] };
  loadLocation("magyo_hq", "travel");
  S.player.pos.set(0, 0, 117.6);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "경계 이탈 야외 전환");
  loadLocation("magyo_hq", "travel", { x: 0, z: 123 });
  assert.ok(S.player.pos.z <= 117.6, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null, "도착 직후 야외로 되돌아가지 않음");

  // 분타 구분: 혈운관에는 감독·서열전 메뉴가 없다 (본산 전용 유지)
  loadLocation("magyo_outpost", "travel");
  assert.ok(!npc("magyo_hq_npc2"), "분타에 서열전 감독 없음");
  assert.equal(magyoMod.magyoMenuOptions(S.npcs.find((n) => n.active), () => {}).length,
    0, "분타 서열전 메뉴 없음");
  console.log(`    magyo_hq npcs=${layout.npcs.length} previewMeshes=${meshes} ` +
    `questOffers24=${questOffers}`);
  S.faction = "nangin"; S.player.standing = 15; S.sectVisits = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.revenge = null; S.accusation = null; S.gameMin = 600;
  S.player.hp = 100; S.player.downed = false; S.player.disguised = false;
  loadLocation("hangzhou", "travel");
});


check("범죄·현상금: 전리품 드롭/줍기/기물파손/무단침입, 게시→추격자→변제/자수·세이브", () => {
  // 코어/게임 패리티
  assert.deepEqual(crimeMod.CRIME_DEFS, coreCrime.CRIME_DEFS);
  const bq = coreCrime.emptyBounty();
  coreCrime.addCrimeToBounty(bq, "KILLING", { faction: "sapa", gameMin: 0 });
  assert.deepEqual(crimeMod.bountySettleQuote(bq, 500, "surrender", "sapa"),
    coreCrime.bountySettleQuote(bq, 500, "surrender", "sapa"));
  const pers = behaviorMod.personalityFor("m1", "merchant");
  assert.equal(crimeMod.pickpocketChance({ victim: pers, night: true }),
    coreCrime.pickpocketChance({ victim: pers, night: true }));
  assert.deepEqual(lootMod.lootDropFor({ role: "sapa", villain: true }, 0.5, 0.1),
    coreCrime.lootDropFor({ role: "sapa", villain: true }, 0.5, 0.1));
  assert.deepEqual(lootMod.sanitizeLootDrops(
    [{ id: "a", gold: 9, expiresGameMin: 9999 }], 0),
    coreCrime.sanitizeLootDrops([{ id: "a", gold: 9, expiresGameMin: 9999 }], 0));
  assert.deepEqual(crimeMod.sanitizeBounty({ amount: 180, crimes: { THEFT: 2, NOPE: 1 } }),
    coreCrime.sanitizeBounty({ amount: 180, crimes: { THEFT: 2, NOPE: 1 } }));
  assert.deepEqual(
    crimeMod.hunterDecision({ seedKey: "h1", tier: 2, amount: 180,
      selfPower: 20, playerPower: 12, playerStanding: -50,
      playerCredit: 10, playerGold: 200 }),
    coreCrime.hunterDecision({ seedKey: "h1", tier: 2, amount: 180,
      selfPower: 20, playerPower: 12, playerStanding: -50,
      playerCredit: 10, playerGold: 200 }));

  // 항주에서 범죄 동사 실행 (난수 고정으로 성공 경로 검증)
  weatherMod.forceWeather("clear", 0.5, 100000);
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  S.gameMin = 10 * 60; S.ledger = []; S.traces = []; S.revenge = null;
  crimeMod.resetBounty();
  const p = S.player;
  p.gold = 500; p.standing = 15; p.credit = 20; p.hp = 100; p.downed = false;
  p.disguised = false; p.heat = 0;
  const realRandom = Math.random;
  Math.random = () => 0; // 성공 판정 고정
  try {
    // 훔치기 메뉴 동사는 제거됐다: NPC 메뉴에 소매치기/진열품 훔치기 없음
    const merchant = S.npcs.find((n) => n.job === "merchant" && n.active);
    const witness = S.npcs.find((n) => n !== merchant && n.active && !n.dead);
    p.pos.set(merchant.pos.x + 1.2, merchant.pos.y, merchant.pos.z);
    tryInteract();
    const menuLabels = elements.get("menuBtns").children
      .map((b) => b.textContent).join(" | ");
    assert.ok(!/소매치기|진열품 훔치기|협박해/.test(menuLabels),
      `범죄 메뉴 동사 없음: ${menuLabels}`);
    assert.ok(elements.get("menuCloseBtn").textContent.includes("취소"),
      "고정 취소 버튼이 목록 밖에 있다");
    clickMenuOption("취소하고 나가기");
    assert.equal(S.menuOpen, false, "취소로 메뉴가 닫힌다");

    // 전리품: 무고한 상인을 쓰러뜨리면 떨어지고, 주우면 절도로 기록된다
    witness.pos.set(merchant.pos.x + 2.5, witness.pos.y, merchant.pos.z);
    S.lootDrops = [];
    actionsMod.downNpc(merchant);
    assert.equal(S.lootDrops.length, 1, "쓰러지면 전리품 드롭");
    assert.ok(S.lootDrops[0].gold > 0, "상인 전리품 금화");
    assert.equal(S.lootDrops[0].villain, false);
    const gold0 = p.gold;
    p.pos.set(S.lootDrops[0].x + 0.8, S.lootDrops[0].y, S.lootDrops[0].z);
    assert.equal(lootMod.tryPickupLoot(), true, "상호작용으로 줍기");
    assert.ok(p.gold > gold0, "전리품 금화 획득");
    assert.equal(S.lootDrops.length, 0, "주운 드롭은 사라진다");
    assert.ok(crimeMod.bountyState().amount > 0,
      "무고한 사람의 전리품은 절도로 현상금 장부에 쌓인다");
    merchant.downed = false; merchant.hp = merchant.maxHp;
    merchant.mesh.group.rotation.z = 0;

    // 협박 메뉴 동사는 제거됐다: 실제 행동(공격·전리품)만 범죄가 된다
    assert.equal(crimeMod.attemptExtortion, undefined, "협박 실행 함수 없음");

    // 기물파손: 이름 붙은 건물 앞에서 공격
    const building = S.openBuildings.find((b) => b.facility === "shop") ||
      S.openBuildings[0];
    for (const n of S.npcs)
      if (n.active && Math.hypot(n.pos.x - building.x, n.pos.z - building.z) < 6)
        n.pos.x += 30;
    p.pos.set(building.minX - 1.0, building.baseY || 0,
      (building.minZ + building.maxZ) / 2);
    p.yaw = Math.atan2(building.x - p.pos.x, building.z - p.pos.z);
    p.attackCd = 0;
    const bountyBeforeVandal = crimeMod.bountyState().amount;
    tryAttack();
    assert.ok(crimeMod.bountyState().crimes.VANDALISM >= 1 ||
      S.traces.some((t) => t.crime === "VANDALISM"), "기물파손 기록");
    assert.ok(crimeMod.bountyState().amount >= bountyBeforeVandal);
  } finally { Math.random = realRandom; }

  // 현상금 게시: 범죄 누적 → 게시문 + 추격자 일정
  const b = crimeMod.bountyState();
  crimeMod.addCrimeToBounty(b, "ASSAULT", { faction: "nangin", gameMin: S.gameMin });
  crimeMod.addCrimeToBounty(b, "THEFT", { faction: "nangin", gameMin: S.gameMin });
  assert.ok(crimeMod.bountyTier(b.amount) >= 1, `게시 단계 ${crimeMod.bountyTier(b.amount)}`);
  assert.ok(b.hunterDueGameMin !== null);
  assert.match(crimeMod.bountyPosterLine(b), /냥/);

  // 관아에서 확인 → 변제
  const officer = S.npcs.find((n) => ["officer", "patrol", "ally_master"].includes(n.job) && n.active);
  assert.ok(officer, "관아/순찰 NPC");
  const talkNear = (n, substr) => {
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 2.4) m.pos.x += 25;
    p.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    p.hp = Math.max(p.hp, 60); p.downed = false;
    tryInteract();
    clickMenuOption(substr);
  };
  talkNear(officer, "내 현상금 확인");
  const goldBeforePay = p.gold, amountBeforePay = b.amount;
  talkNear(officer, "현상금 변제하기");
  assert.equal(crimeMod.bountyTier(b.amount), 0, "변제 후 게시 해제");
  assert.ok(p.gold < goldBeforePay && amountBeforePay > 0, "변제금 지출");

  // 다시 게시 → 추격자 도래 → 뇌물로 돌려보내기
  crimeMod.addCrimeToBounty(b, "KILLING", { faction: "nangin", gameMin: S.gameMin });
  crimeMod.addCrimeToBounty(b, "ASSAULT", { faction: "nangin", gameMin: S.gameMin });
  assert.ok(crimeMod.bountyTier(b.amount) >= 2);
  b.hunterDueGameMin = S.gameMin; b.hunterWarned = true;
  p.pos.set(0, 0, 126); p.hp = 100; // 남문 근처 빈 자리
  for (let i = 0; i < 40; i++) step(1 / 30);
  const hunter = S.npcs.find((n) => n.isBountyHunter && n.active);
  assert.ok(hunter, "추격자가 찾아왔다");
  const goldBeforeBribe = p.gold;
  talkNear(hunter, "뇌물");
  assert.equal(hunter.hunterResolved, true, "뇌물로 돌려보냈다");
  assert.ok(p.gold < goldBeforeBribe);
  assert.ok(crimeMod.bountyTier(b.amount) >= 2, "현상금은 남는다");

  // 자수: 벌금 + 투옥 시간 점프 + 게시 해제
  const minBeforeSurrender = S.gameMin;
  talkNear(officer, "자수하기");
  assert.equal(crimeMod.bountyTier(b.amount), 0, "자수 후 게시 해제");
  assert.ok(S.gameMin > minBeforeSurrender + 300, "투옥 시간이 흘렀다");
  assert.equal(b.surrenderedCount, 1);

  // 무단침입: 밤에 닫힌 상점 안에 들어가면 기록된다
  S.gameMin = 23 * 60;
  const shopBuilding = S.openBuildings.find((bb) => bb.facility === "shop");
  assert.ok(shopBuilding, "상점 건물");
  p.pos.set(shopBuilding.x, shopBuilding.baseY || 0, shopBuilding.z);
  const tracesBefore = S.traces.length;
  for (let i = 0; i < 40; i++) step(1 / 30);
  assert.ok(S.traces.slice(tracesBefore).some((t) => t.crime === "TRESPASS") ||
    (b.crimes.TRESPASS || 0) >= 1, "밤 무단침입 기록");

  // 마교 본산 범죄는 현상금으로 이어지지 않는다
  loadLocation("magyo_hq", "travel");
  S.started = true;
  const amountAtMagyo = crimeMod.bountyState().amount;
  const anyNpc = S.npcs.find((n) => n.active && !n.dead);
  p.pos.set(anyNpc.pos.x + 1.2, anyNpc.pos.y, anyNpc.pos.z);
  systemsMod.commitCrime("THEFT");
  assert.equal(crimeMod.bountyState().amount, amountAtMagyo,
    "마교 본산에서는 게시문이 붙지 않는다");

  // 세이브 왕복 + 구버전 호환
  crimeMod.addCrimeToBounty(crimeMod.bountyState(), "KILLING",
    { faction: "nangin", gameMin: S.gameMin });
  const store = new Map();
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.ok(saved.bounty.amount > 0, "현상금 세이브 포함");
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved));
  const savedAmount = saved.bounty.amount;
  crimeMod.resetBounty();
  saveMod.applySaveData(saved);
  assert.equal(crimeMod.bountyState().amount, savedAmount, "현상금 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.bounty;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(crimeMod.bountyState().amount, 0, "구버전은 빈 장부");
  console.log(`    crime bounty=${savedAmount}냥 hunter=${hunter.name} ` +
    `surrendered=${b.surrenderedCount}`);
});


check("강 확장·배 운항·수적: 나루터 승선→항해→수적→수채 소탕→도착·세이브", () => {
  const p = S.player;
  // 코어/게임 미러 패리티: 항로·운임·수적 판단·정리
  for (const [from, to] of [["hangzhou", "suzhou"], ["kaifeng", "surochae"],
      ["xian", "chengdu"], ["chengdu", "hangzhou"]]) {
    const g = riverMod.riverRoute(from, to), c = coreRiver.riverRoute(from, to);
    assert.ok(g && c, `${from}→${to} 항로`);
    assert.ok(Math.abs(g.distanceMeters - c.distanceMeters) < 1e-6, "항로 거리 패리티");
    assert.equal(riverMod.boatFare(g), coreRiver.boatFare(c), "운임 패리티");
    assert.ok(Math.abs(g.downstreamRatio - c.downstreamRatio) < 1e-9);
  }
  const perception = { piratePower: 30, targetPower: 18, greed: 0.8, bravery: 0.5,
    timidity: 0.4, caution: 0.4, cargoValue: 0.6, playerStanding: 15,
    playerCredit: 20, surochaeMember: false, sapaFaction: false, night: false,
    escapeChance: 0.9, membersDownRatio: 0, hpRatio: 1 };
  assert.deepEqual(riverMod.decidePirateAction(perception),
    coreRiver.decidePirateAction(perception), "수적 판단 패리티");
  assert.ok(bridgePoints().length >= 4, `야외 다리 ${bridgePoints().length}곳`);
  assert.ok(GEOGRAPHY.rivers.find((r) => r.id === "janggang").widthMeters >= 60);

  // 항주 뱃사공에게 배편을 사서 소주로 항해
  loadLocation("hangzhou", "travel");
  S.started = true;
  S.gameMin = 10 * 60;
  p.gold = 600; p.hp = p.maxHp; p.standing = 15; p.credit = 20;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  const boatman = S.npcs.find((n) => n.job === "boatman" && n.active);
  assert.ok(boatman, "항주 뱃사공");
  p.pos.set(boatman.pos.x + 1.2, boatman.pos.y, boatman.pos.z);
  tryInteract();
  clickMenuOption("배편 타기");
  clickMenuOption("소주 운하 나루터");
  clickMenuOption("승선한다");
  assert.ok(S.boatVoyage && S.wilderness, "승선해 야외(강) 씬으로 전환");
  assert.equal(S.boatVoyage.toPortId, "suzhou");
  assert.ok(Math.abs(p.pos.y - riverMod.BOAT_DECK.deckY) < 0.01, "갑판 위에 선다");
  for (const id of ["boat_boatman", "boat_sailor", "boat_merchant", "boat_traveler"])
    assert.ok(npc(id), `선상 NPC ${id}`);
  assert.ok(waterAt(p.pos.x, p.pos.z), "강물 판정 구역이 청크에 등록됐다");
  const goldAfterFare = p.gold;
  assert.ok(goldAfterFare < 600, "운임을 냈다");

  // 항해 전진 + 갑판 클램프 (난간 밖으로 못 나간다)
  for (let i = 0; i < 90; i++) step(1 / 30);
  assert.ok(S.boatVoyage.traveledMeters > 15, `항해 전진 ${S.boatVoyage.traveledMeters}m`);
  p.pos.x += 30; p.pos.z += 30;
  step(1 / 30);
  const deck = riverMod.worldToDeck(S.boatVoyage,
    p.pos.x + S.wilderness.worldX0, p.pos.z + S.wilderness.worldZ0);
  assert.ok(Math.abs(deck.side) <= riverMod.BOAT_DECK.width / 2 &&
    Math.abs(deck.forward) <= riverMod.BOAT_DECK.length / 2, "갑판 난간 클램프");

  // 수적 강제 조우 → 판단(요구/공격/도망) → 어느 쪽이든 수채 추격 선택까지
  assert.equal(riverMod.forcePirateEncounter(), true);
  for (let i = 0; i < 200 && S.boatVoyage.pirate &&
       S.boatVoyage.pirate.state === "approaching"; i++) step(1 / 30);
  assert.ok(S.boatVoyage.pirate && S.boatVoyage.pirate.state !== "approaching",
    `수적 판단 ${S.boatVoyage.pirate?.decision}`);
  if (S.boatVoyage.pirate.state === "demanding") {
    for (let i = 0; i < 3 && S.boatVoyage.pirate?.state === "demanding"; i++)
      clickMenuOption("통행료");
  } else if (S.boatVoyage.pirate.state === "fighting") {
    for (const n of S.npcs) if (n.pirateIdx !== undefined) {
      n.hp = 0; n.downed = true; n.hostileT = 0;
    }
    for (let i = 0; i < 10 && S.boatVoyage.pirate?.state === "fighting"; i++)
      step(1 / 30);
  }
  assert.ok(S.boatVoyage.pirate.hideoutRevealed, "수채 위치가 드러났다");
  assert.equal(S.boatVoyage.pendingChoice, "chase_hideout");
  assert.ok(riverMod.BOAT_DECK.length >= 24 && riverMod.BOAT_DECK.width >= 8,
    `큰 객선 갑판 ${riverMod.BOAT_DECK.length}×${riverMod.BOAT_DECK.width}m`);

  // 항해 중 세이브 왕복 + 복원
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.ok(saved.boatVoyage && saved.boatVoyage.toPortId === "suzhou", "항해 세이브 포함");
  assert.deepEqual(saveMod.validateGameSave(saved), coreSave.validateGameSave(saved),
    "세이브 검증 패리티");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.boatVoyage; delete oldSave.riverHideouts;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 세이브 통과");
  saveMod.applySaveData(saved);
  assert.ok(S.boatVoyage, "항해 복원");
  restoreWilderness(saved.wilderness);
  assert.equal(riverMod.restoreBoatVoyage(), true);
  assert.ok(npc("boat_boatman"), "선원 복원");

  // 수채를 쫓아가 정박 → 장물 회수 → 재승선 → 소주 도착
  const crew = npc("boat_boatman");
  p.pos.set(crew.pos.x + 1.2, crew.pos.y, crew.pos.z);
  tryInteract();
  clickMenuOption("수채를 쫓아가");
  for (let i = 0; i < 3000 && S.boatVoyage.state !== "anchored"; i++) step(1 / 30);
  assert.equal(S.boatVoyage.state, "anchored", "수채 앞 정박");
  assert.ok(S.npcs.some((n) => n.hideoutGuard), "수채 경비 스폰");
  const pirate = S.boatVoyage.pirate;
  p.pos.set(pirate.hideoutX - S.wilderness.worldX0, 0,
    pirate.hideoutZ - S.wilderness.worldZ0);
  const goldBeforeLoot = p.gold;
  tryInteract();
  assert.ok(p.gold > goldBeforeLoot, "장물 상자 회수");
  const crew2 = npc("boat_boatman");
  p.pos.set(crew2.pos.x + 1.2, crew2.pos.y, crew2.pos.z);
  tryInteract();
  clickMenuOption("항해 재개");
  assert.equal(S.boatVoyage.state, "sailing");
  // 세계 스케일 4배로 항해 거리가 길어졌고, 재개 뒤 두 번째 수적이
  // 통행료를 요구하며 멈출 수 있다. 요구하면 내고 계속 간다.
  for (let i = 0; i < 42000 && S.boatVoyage; i++) {
    step(1 / 30);
    if (S.menuOpen) { // 요구 메뉴는 통행료, 추격 선택 메뉴는 항해 계속으로 닫는다
      const box = elements.get("menuBtns");
      const btn = box.children.find((b) => b.textContent.includes("통행료")) ||
        box.children.find((b) => b.textContent.includes("항해를 계속한다"));
      if (btn) { btn.dispatch("pointerdown"); btn.click(); } // 고스트 클릭 방지 통과
    }
  }
  assert.equal(S.boatVoyage, null, "항해 종료");
  assert.equal(S.locationId, "suzhou", "소주 도착");
  assert.equal(S.wilderness, null);
  assert.ok(portAtHub("suzhou"), "소주 나루터");
  assert.ok(S.npcs.some((n) => n.job === "boatman" && n.active), "소주 뱃사공");
  // 격퇴 뒤 선택 메뉴를 닫아 버려도 배가 멈춘 채 남지 않는다:
  // 다시 승선해 수적을 쓰러뜨리고 메뉴만 닫으면 잠시 뒤 자동 재개한다.
  const boatman2 = S.npcs.find((n) => n.job === "boatman" && n.active);
  p.gold = 600;
  S.gameMin = Math.floor(S.gameMin / 1440) * 1440 + 10 * 60; // 뱃사공 근무 시간
  for (const n of S.npcs) if (n !== boatman2) n.pos.x += 200; // 상호작용 대상 고정
  p.pos.set(boatman2.pos.x + 0.5, boatman2.pos.y, boatman2.pos.z);
  tryInteract();
  clickMenuOption("배편 타기");
  clickMenuOption("항주 운하 나루터");
  clickMenuOption("승선한다");
  assert.ok(S.boatVoyage, "재승선");
  for (let i = 0; i < 90; i++) step(1 / 30);
  assert.equal(riverMod.forcePirateEncounter(), true);
  for (let i = 0; i < 200 && S.boatVoyage.pirate?.state === "approaching"; i++)
    step(1 / 30);
  if (S.boatVoyage.pirate?.state === "demanding")
    clickMenuOption("거부하고 갑판에서 싸운다");
  if (S.boatVoyage.pirate?.state === "fighting") {
    for (const n of S.npcs) if (n.pirateIdx !== undefined) {
      n.hp = 0; n.downed = true; n.hostileT = 0;
    }
    for (let i = 0; i < 10 && S.boatVoyage.pirate?.state === "fighting"; i++)
      step(1 / 30);
  }
  assert.equal(S.boatVoyage.state, "halted", "격퇴 직후에는 선택 대기");
  S.menuOpen = false; // 선택 메뉴를 닫아 버린 상황
  const traveledBefore = S.boatVoyage.traveledMeters;
  for (let i = 0; i < 60 * 8 && S.boatVoyage.state !== "sailing"; i++)
    step(1 / 30);
  assert.equal(S.boatVoyage.state, "sailing", "선택 없이도 항해 자동 재개");
  assert.equal(S.boatVoyage.pirate, null, "수적 정리");
  for (let i = 0; i < 90; i++) step(1 / 30);
  assert.ok(S.boatVoyage.traveledMeters > traveledBefore, "재개 뒤 실제로 전진");
  S.boatVoyage = null;
  loadLocation("suzhou", "travel");
  console.log(`    river fare=${600 - goldAfterFare}냥 bridges=${bridgePoints().length} ` +
    `hideouts=${Object.keys(S.riverHideouts).length}`);
});


check("말 소유: 역참 구매·이름·기승 육성·대기/호출·마구간·도난 회수·세이브", () => {
  // 코어 패리티: 품종표·속도·기승/휴식·도난 확률·되팔기·정리
  assert.deepEqual(horseMod.HORSE_BREEDS, coreHorse.HORSE_BREEDS);
  const probe = horseMod.createOwnedHorse("dayuan", "천리", 0);
  const probeCore = coreHorse.createOwnedHorse("dayuan", "천리", 0);
  horseMod.recordRiding(probe, 3000); coreHorse.recordRiding(probeCore, 3000);
  assert.deepEqual(probe, probeCore, "기승 육성 패리티");
  assert.equal(horseMod.horseSpeed(probe), coreHorse.horseSpeed(probeCore));
  assert.equal(horseMod.horseSellPrice(probe), coreHorse.horseSellPrice(probeCore));
  assert.equal(horseMod.horseTheftChancePerHour(probe, true, 100),
    coreHorse.horseTheftChancePerHour(probeCore, true, 100));
  assert.deepEqual(horseMod.sanitizeOwnedHorse(probe),
    coreHorse.sanitizeOwnedHorse(probeCore), "세이브 정리 패리티");
  assert.equal(horseMod.horseStockForHubKind("city").length, 3);
  assert.equal(horseMod.horseStockForHubKind("village").length, 2);

  // 항주 역참지기에게 중원 준마를 사서 이름 붙인다
  loadLocation("hangzhou", "travel");
  S.started = true;
  S.gameMin = 10 * 60;
  S.horse = { rented: false, mounted: false, owned: null,
    pos: { x: 0, z: 0, yaw: 0, visible: false } };
  const p = S.player;
  p.gold = 1000; p.hp = p.maxHp; p.downed = false;
  const keeper = S.npcs.find((n) => n.job === "station_keeper" && n.active);
  assert.ok(keeper, "항주 역참지기");
  p.pos.set(keeper.pos.x + 1.2, keeper.pos.y, keeper.pos.z);
  tryInteract();
  clickMenuOption("중원 준마 사기");
  clickMenuOption("이름: 흑풍");
  assert.equal(S.horse.owned?.name, "흑풍", "이름 붙인 소유 말");
  assert.equal(S.horse.mounted, true, "사자마자 탑승");
  assert.equal(p.gold, 1000 - 340);
  assert.ok(horseMod.horseHudLine().includes("흑풍"), "HUD 말 상태");

  // 기승 이동: 거리·숙련 누적, 지구력 소모, 내린 말 메시 위치
  p.pos.set(0, 0, 168); // 남문 대로
  const dist0 = S.horse.owned.distanceMeters;
  const stam0 = S.horse.owned.stamina;
  keys.KeyW = true;
  for (let i = 0; i < 90; i++) step(1 / 30);
  keys.KeyW = false;
  assert.ok(S.horse.owned.distanceMeters > dist0 + 10,
    `기승 거리 누적 ${S.horse.owned.distanceMeters}m`);
  assert.ok(S.horse.owned.stamina < stam0, "지구력 소모");
  assert.ok(horseMod.currentMountSpeed() > 13, "소유 말 속도 적용");
  // 대상 없는 곳에서 상호작용: 내리기 → 기다리기 → 휘파람 호출 → 다시 타기
  p.pos.set(0, 0, 173.6);
  for (const n of S.npcs) if (n.pos.distanceTo(p.pos) < 3) n.pos.x += 30;
  tryInteract();
  assert.equal(S.horse.mounted, false, "상호작용으로 내리기");
  horseMod.updateHorsePos(1 / 30);
  assert.equal(S.horse.pos.visible, true, "내린 말이 곁에 보인다");
  mainMod.syncMeshes();
  assert.equal(charMod.horseMesh.group.visible, true, "말 메시 표시 (기존 모델)");
  tryInteract();
  clickMenuOption("기다리게 하기");
  assert.equal(S.horse.owned.mode, "wait");
  tryInteract();
  clickMenuOption("휘파람으로");
  assert.equal(S.horse.owned.mode, "follow", "호출로 따라오기 복귀");
  tryInteract();
  clickMenuOption("흑풍에 타기");
  assert.equal(S.horse.mounted, true);

  // 마구간 맡기기 → 지구력 회복 → 찾기 (역참지기 메뉴)
  S.horse.owned.stamina = 5;
  p.pos.set(keeper.pos.x + 1.2, keeper.pos.y, keeper.pos.z);
  tryInteract();
  clickMenuOption("마구간에 맡기기");
  assert.equal(S.horse.owned.mode, "stabled");
  assert.equal(S.horse.mounted, false);
  S.gameMin += 240; // 4시간 휴식
  horseMod.updateHorse(1 / 30, 0);
  assert.ok(S.horse.owned.stamina > 50,
    `마구간 휴식 회복 ${S.horse.owned.stamina}`);
  tryInteract();
  clickMenuOption("마구간에서 흑풍 찾기");
  assert.equal(S.horse.owned.mode, "follow");

  // 도난 → 은원 장부 → 수소문 → 몸값 회수 (역참 메뉴)
  const h = S.horse.owned;
  horseMod.setHorseMode(h, "wait", { scope: "hangzhou", x: -97, z: 18 });
  assert.equal(horseMod.rollHorseTheft(h, 0, true, 100, 60,
    S.gameMin, "hangzhou"), true);
  // updateHorse 경로의 장부 기록을 대신 확인: 직접 도난 상태 + 장부 수동 검증은
  // 코어 테스트가 맡고, 여기서는 메뉴 회수 루프를 본다.
  S.ledger.push({ subject: "player", target: "horse_thief",
    kind: "grudge", amount: 25, reason: "흑풍 도난", settled: false });
  p.pos.set(keeper.pos.x + 1.2, keeper.pos.y, keeper.pos.z);
  tryInteract();
  clickMenuOption("수소문하기");
  assert.equal(h.lost.known, true);
  tryInteract();
  clickMenuOption("몸값");
  assert.equal(h.lost, null, "몸값으로 되찾음");
  assert.equal(h.mode, "stabled");
  assert.ok(S.ledger.find((e) => e.target === "horse_thief").settled,
    "회수하면 원한이 풀린다");
  tryInteract();
  clickMenuOption("마구간에서 흑풍 찾기");
  assert.equal(h.mode, "follow");

  // 세이브 왕복 + 구버전(horse.owned 없음) 호환 + 검증 패리티
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.horse.owned?.name, "흑풍", "소유 말 세이브 포함");
  assert.deepEqual(saveMod.validateGameSave(saved),
    coreSave.validateGameSave(saved), "세이브 검증 패리티");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.horse.owned;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true,
    "구버전 세이브(소유 말 없음) 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(S.horse.owned, null, "구버전은 소유 말 없음으로 이어진다");
  saveMod.applySaveData(saved);
  assert.equal(S.horse.owned?.name, "흑풍", "소유 말 복원");
  // 거점·건물 확대 (2026-12-28 지시): 스케일 504m/도, 경계 겹침 해소
  assert.equal(WORLD_SCALE, 504);
  let minCenter = Infinity, minPair = "";
  for (let i = 0; i < WORLD_LOCATIONS.length; i++)
    for (let j = i + 1; j < WORLD_LOCATIONS.length; j++) {
      const a = hubWorldPos(WORLD_LOCATIONS[i].id);
      const b = hubWorldPos(WORLD_LOCATIONS[j].id);
      if (!a || !b) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minCenter) { minCenter = d;
        minPair = `${WORLD_LOCATIONS[i].id}-${WORLD_LOCATIONS[j].id}`; }
    }
  assert.ok(minCenter > 322, `가장 가까운 거점 ${minPair} ${Math.round(minCenter)}m`);
  const hzPos = hubWorldPos("hangzhou"), szPos = hubWorldPos("suzhou");
  assert.ok(Math.hypot(hzPos.x - szPos.x, hzPos.z - szPos.z) > 532,
    "항주-소주 중심 거리 확보");
  // 구 세이브(90m/도) 월드 좌표 환산: 야외 위치·사건 좌표가 5.6배로 이어진다
  const legacy = saveMod.loadSaveData(fakeStorage);
  delete legacy.worldScale;
  legacy.wilderness = { originId: "hangzhou", worldX: 100, worldZ: -50,
    worldX0: 90, worldZ0: -40, travelMeters: 30, eventAtMeters: 300 };
  legacy.roadEvents = [{ id: "legacy_ev", kind: "caravan", worldX: 10,
    worldZ: 20, hideoutX: 30, hideoutZ: 40, resolved: false }];
  saveMod.applySaveData(legacy);
  assert.equal(legacy.wilderness.worldX, 560, "구 세이브 야외 좌표 환산");
  assert.equal(legacy.roadEvents[0].hideoutX, 168, "구 세이브 사건 좌표 환산");
  saveMod.applySaveData(saved); // 원래 상태로 복귀
  console.log(`    hubSpacing min=${minPair} ${Math.round(minCenter)}m ` +
    `hangzhou-suzhou=${Math.round(Math.hypot(hzPos.x - szPos.x, hzPos.z - szPos.z))}m`);
  console.log(`    horse name=${S.horse.owned.name} ` +
    `dist=${Math.round(S.horse.owned.distanceMeters)}m ` +
    `speed=${horseMod.horseSpeed(S.horse.owned).toFixed(1)}m/s`);
});


check("모바일 버튼 배치: 조이스틱·도약 등 터치 버튼이 겹치지 않는다", () => {
  // index.html CSS에서 버튼 위치를 읽어 대표 뷰포트마다 사각형 겹침 검사.
  // 2026-12-27 피드백: 도약 버튼(right:196px)이 좁은 세로 화면에서
  // 왼쪽 조이스틱과 겹쳤다. 도약은 공격 바로 아래로 옮겼다.
  const html = readFileSync(new URL("index.html", root), "utf8");
  const rule = (id) => {
    const m = html.match(new RegExp(`#${id}\\s*\\{([^}]*)\\}`));
    assert.ok(m, `#${id} CSS 규칙`);
    const body = m[1];
    const px = (name) => {
      const mm = body.match(new RegExp(`${name}:(?:calc\\()?([0-9]+)px`));
      return mm ? Number(mm[1]) : null;
    };
    return { left: px("left"), right: px("right"), bottom: px("bottom"),
      width: px("width") ?? 66, height: px("height") ?? 66 };
  };
  const ids = ["joyBase", "btnMed", "btnMap", "btnAtk", "btnLeap",
    "btnDash", "btnAct", "btnDis"];
  const rules = Object.fromEntries(ids.map((id) => [id, rule(id)]));
  for (const [W, H] of [[320, 568], [360, 640], [390, 844], [430, 932],
      [740, 360], [844, 390]]) {
    const rects = ids.map((id) => {
      const r = rules[id];
      const x = r.left !== null ? r.left : W - r.right - r.width;
      const y = H - r.bottom - r.height;
      return { id, x0: x, y0: y, x1: x + r.width, y1: y + r.height };
    });
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1),
          `${W}x${H}에서 ${a.id}와 ${b.id} 겹침`);
      }
  }
  // 시작 화면(진영/출신 선택) 터치 스크롤 회귀 방지 (실기기에서 안 먹혔던 건):
  // ① 전역 touchmove preventDefault가 스크롤 영역을 막으면 안 된다
  // ② html/body에 touch-action:none이 있으면 안 된다 (캔버스에만)
  // ③ 오버레이는 safe center/flex-start + dvh, 자손까지 pan-y
  for (const sel of ["#startOverlay", "#originBtns", "#menuBtns", "#detailPanel"])
    assert.ok(new RegExp(sel.replace("#", "#") + "\\s*\\{[^}]*touch-action:pan-y")
      .test(html), `${sel} 터치 스크롤 허용`);
  assert.ok(/#startOverlay\s*\{[^}]*overflow-y:auto/.test(html),
    "시작 화면 전체 스크롤");
  assert.ok(/#startOverlay\s*\{[^}]*justify-content:flex-start; justify-content:safe center/
    .test(html), "시작 화면 넘칠 때 위쪽부터 스크롤 (safe center)");
  assert.ok(/#startOverlay\s*\{[^}]*height:100dvh/.test(html),
    "시작 화면 dvh 높이");
  assert.ok(/#startOverlay \* \{ touch-action:pan-y/.test(html),
    "시작 화면 버튼 위 스와이프도 스크롤");
  assert.ok(/#originBtns \{ max-height:52vh; max-height:52dvh; overflow-y:auto/
    .test(html), "출신 목록 자체 스크롤 (dvh 폴백)");
  assert.ok(!/html,body \{[^}]*touch-action:none/.test(html),
    "html/body touch-action:none 없음");
  assert.ok(/#game \{[^}]*touch-action:none/.test(html),
    "게임 캔버스만 touch-action:none");
  const inputSrc = readFileSync(new URL("src/game/input.js", root), "utf8");
  assert.ok(!/addEventListener\("touchmove", \(e\) => e\.preventDefault\(\)/
    .test(inputSrc), "전역 touchmove 무조건 차단 없음");
  assert.ok(/isScrollableTouchTarget\(e\.target\)/.test(inputSrc),
    "touchmove는 스크롤 영역 밖에서만 차단");
  // 스크롤 영역 판정: 버튼→출신 목록→시작 오버레이 체인은 허용, 캔버스는 차단
  const chain = (ids) => ids.reduceRight((parent, id) =>
    ({ id, parentElement: parent }), null);
  assert.equal(inputMod.isScrollableTouchTarget(
    chain(["", "originBtns", "startOverlay"])), true, "출신 버튼 스크롤 허용");
  assert.equal(inputMod.isScrollableTouchTarget(
    chain(["", "factionBtns", "startOverlay"])), true, "진영 버튼 스크롤 허용");
  assert.equal(inputMod.isScrollableTouchTarget(
    chain(["", "menuBtns", "menuOverlay"])), true, "메뉴 목록 스크롤 허용");
  assert.equal(inputMod.isScrollableTouchTarget(
    chain(["game"])), false, "게임 캔버스는 차단 유지");
  assert.equal(inputMod.isScrollableTouchTarget(null), false);
  // 도약은 공격 아래 같은 열에 있다
  assert.ok(rules.btnLeap.bottom < rules.btnAtk.bottom, "도약이 공격 아래");
  assert.ok(Math.abs(rules.btnLeap.right - rules.btnAtk.right) < 16,
    "도약과 공격이 같은 열");
});

check("거점 지도 무결성: 벽 관통·회전 대문·닫힌 건물 NPC·천장 착지·퀘스트 수주 표시", () => {
  loadLocation("hangzhou", "travel");
  // 닫힌 건물 안에 NPC가 스폰돼 벽을 뚫고 나오지 않는다
  for (const n of S.npcs)
    for (const r of S.closedHalls || [])
      assert.ok(!(n.pos.x > r.minX && n.pos.x < r.maxX && n.pos.z > r.minZ && n.pos.z < r.maxZ),
        `NPC ${n.id}가 닫힌 건물 안에 있음`);
  // 회전된 대문 기둥 위치에 충돌체가 있다 (그룹만 돌고 충돌체는 안 돌던 버그)
  const layout = hubLayoutOf("hangzhou");
  const gate = layout.elements.find((e) => e.kind === "gate" && e.rotationY);
  assert.ok(gate, "항주 회전 대문 존재");
  const gc = Math.cos(gate.rotationY), gs = Math.sin(gate.rotationY);
  for (const lx of [-2.6, 2.6]) {
    const px = gate.x + lx * gc, pz = gate.z - lx * gs;
    assert.ok(colliders.some((c) => px > c.minX - 0.1 && px < c.maxX + 0.1 &&
      pz > c.minZ - 0.1 && pz < c.maxZ + 0.1), `회전 대문 기둥 충돌체 (${lx})`);
  }
  // 빠른 이동(대시 한 틱 0.53m)이 얇은 벽(0.35m)을 관통하지 않는다
  const wall = colliders.find((c) => (c.maxX - c.minX) < 0.5 && (c.maxZ - c.minZ) > 3 && c.top > 2.5);
  assert.ok(wall, "얇은 벽 충돌체 존재");
  const wz = (wall.minZ + wall.maxZ) / 2;
  const pos = { x: wall.maxX + 0.42 - 0.53, z: wz }; // 벽 쪽으로 한 틱 대시 거리
  resolveCollidersSwept(pos, 0.42, 0, wall.maxX + 0.42, wz);
  assert.ok(pos.x >= wall.maxX + 0.4, `벽 관통 방지 (x=${pos.x.toFixed(2)})`);
  // 열린 건물 실내에서는 지붕 플랫폼이 천장으로 밟히지 않는다
  const ob = (S.openBuildings || [])[0];
  assert.ok(ob, "열린 건물 존재");
  const cx = (ob.minX + ob.maxX) / 2, cz = (ob.minZ + ob.maxZ) / 2;
  assert.ok(groundHeight(cx, cz, ob.baseY + 3.0) < ob.baseY + 1,
    "실내 지면이 지붕 높이가 아님");
  assert.ok(platforms.some((pl) => pl.roofRect), "지붕 플랫폼 roofRect 등록");
  // 퀘스트 수주 거점·의뢰인 표시 (HUD 라벨 + 지도 마크)
  const def = { title: "시험 의뢰", giverName: "시험 의뢰인", originHubId: "hangzhou",
    stages: [{ type: "talk", hubId: "suzhou", text: "소주로 가라" }] };
  assert.equal(quests.questOriginLabel(def), "항주 · 시험 의뢰인");
  S.cityQuests.__harness_q = { questId: "__harness_q", state: "active", stage: 0, def };
  const marks = questHubMarks();
  assert.ok((marks.get("hangzhou") || []).some((m) => m.kind === "origin" && m.giverName === "시험 의뢰인"),
    "지도 수주 거점 마크");
  assert.ok((marks.get("suzhou") || []).some((m) => m.kind === "target"), "지도 목적 거점 마크");
  delete S.cityQuests.__harness_q;
});


check("메뉴 취소·즉시 닫힘 방지: 고정 취소 버튼·Esc·배경·강제 메뉴 기본 해법·메뉴 중 정지", () => {
  S.gameMin = 10 * 60;
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  const p = S.player; p.downed = false; p.hp = 100;
  // 긴 상점 메뉴에서도 취소 버튼은 스크롤 목록 밖에 항상 있다
  const shopNpc = S.npcs.find((n) => n.active &&
    economyMod.shopContextForNpc(n)?.open);
  assert.ok(shopNpc, "영업 중 상점 주인");
  for (const m of S.npcs)
    if (m !== shopNpc && m.active && m.pos.distanceTo(shopNpc.pos) < 2.4) m.pos.x += 25;
  p.pos.set(shopNpc.pos.x + 1.2, shopNpc.pos.y, shopNpc.pos.z);
  tryInteract();
  clickMenuOption("물건 사고팔기");
  assert.equal(S.menuOpen, true);
  assert.ok(elements.get("menuBtns").children.length >= 3, "긴 구매 목록");
  assert.ok(elements.get("menuCloseBtn").textContent.includes("취소하고 나가기"),
    "취소가 목록 아래에 묻히지 않는다");
  // 메뉴가 열린 동안 세계는 멈추고 입력이 새지 않는다
  const tick0 = S.tick, pos0 = { x: p.pos.x, z: p.pos.z };
  inputMod.input.attack = true; inputMod.input.interact = true;
  step(1 / 30);
  assert.equal(S.tick, tick0, "메뉴 중 시뮬 정지");
  assert.equal(inputMod.input.attack, false, "쌓인 입력은 버린다");
  assert.deepEqual({ x: p.pos.x, z: p.pos.z }, pos0);
  // 취소 버튼으로 나간다
  clickMenuOption("취소하고 나가기");
  assert.equal(S.menuOpen, false);
  assert.equal(elements.get("menuOverlay").style.display, "none");
  // Esc 취소
  tryInteract();
  assert.equal(S.menuOpen, true);
  assert.equal(actionsMod.cancelMenu(), true, "Esc 경로(cancelMenu)");
  assert.equal(S.menuOpen, false);
  assert.equal(actionsMod.cancelMenu(), false, "닫힌 메뉴 취소는 무해");
  // 강제 선택 메뉴: 취소하면 기본 해법이 실행돼 상태가 멈추지 않는다
  let resolved = null;
  actionsMod.showMenu("강제 선택 시험",
    [{ label: "선택지", fn: () => { resolved = "choice"; } }],
    { label: "✕ 취소하고 기본 해법", fn: () => { resolved = "default"; } });
  clickMenuOption("취소하고 기본 해법");
  assert.equal(resolved, "default");
  assert.equal(S.menuOpen, false);
});

check("무장/비무장: 비무장 공격 불가·정파 구역 경고→공격·해제 시 중지·사파 영역 단속 없음", () => {
  // 코어/게임 패리티
  const ctx = { armed: true, inHub: true, hubFaction: "neutral",
    zoneKind: "orthodox", standing: 15 };
  assert.deepEqual(armedMod.armedAllowance(ctx), coreArmed.armedAllowance(ctx));
  assert.equal(armedMod.guardDensity("alley"), coreArmed.guardDensity("alley"));
  assert.equal(armedMod.isGuardNpc({ job: "patrol" }, false),
    coreArmed.isGuardNpc({ job: "patrol" }, false));
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin";
  const p = S.player;
  p.hp = 200; p.maxHp = 200; p.downed = false; p.standing = 15;
  p.credit = 20; S.affiliation = { originId: null, sectId: null,
    contribution: 0, joinedAtGameMin: null, former: [] };
  // 사파 영역(alley)에는 치안 담당이 배치되지 않는다
  const layout = hubLayoutOf("hangzhou");
  const alley = layout.zones.find((z) => z.kind === "alley");
  assert.ok(alley, "항주 홍등가 구역");
  const guardsInAlley = S.npcs.filter((n) =>
    armedMod.isGuardNpc(n, false) &&
    n.home.x >= alley.minX && n.home.x <= alley.maxX &&
    n.home.z >= alley.minZ && n.home.z <= alley.maxZ);
  assert.equal(guardsInAlley.length, 0, "사파 영역에 관졸·협객 없음");
  // 비무장이면 공격이 나가지 않는다
  armedMod.setArmed(false, true);
  assert.equal(armedMod.isArmed(), false);
  p.attackCd = 0; p.swingT = 0;
  tryAttack();
  assert.equal(p.swingT, 0, "비무장 공격 차단");
  // 정파 구역에서 무장하면 치안 담당이 경고하고, 유예가 지나면 공격한다
  const guard = S.npcs.find((n) => n.active && armedMod.isGuardNpc(n, false));
  assert.ok(guard, "치안 담당 존재");
  const orthodox = layout.zones.find((z) => z.kind === "orthodox");
  p.pos.set((orthodox.minX + orthodox.maxX) / 2, 0,
    (orthodox.minZ + orthodox.maxZ) / 2);
  guard.pos.set(p.pos.x + 3, p.pos.y, p.pos.z);
  guard.home.set(guard.pos.x, guard.pos.y, guard.pos.z);
  guard.dead = false; guard.downed = false; guard.hostileT = 0;
  armedMod.setArmed(true, true);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(armedMod.armedWarnState().warned, true, "무장해제 경고");
  for (let i = 0; i < 30 * 12 && !armedMod.armedWarnState().hostile; i++)
    step(1 / 30);
  assert.equal(armedMod.armedWarnState().hostile, true, "유예 초과 시 제압");
  assert.ok((guard.hostileT || 0) > 0, "치안 담당이 공격한다");
  // 무장을 거두면 멈춘다
  armedMod.setArmed(false, true);
  step(1 / 30);
  assert.equal(armedMod.armedWarnState().hostile, false, "해제하면 단속 종료");
  assert.equal(guard.hostileT || 0, 0, "치안 담당 공격 중지");
  // 사파 영역에서는 무장해도 경고가 없다
  p.pos.set((alley.minX + alley.maxX) / 2, 0, (alley.minZ + alley.maxZ) / 2);
  guard.pos.set(p.pos.x + 3, p.pos.y, p.pos.z);
  armedMod.setArmed(true, true);
  for (let i = 0; i < 30 * 3; i++) step(1 / 30);
  assert.equal(armedMod.armedWarnState().warned, false, "사파 영역 단속 없음");
  armedMod.setArmed(true, true); // 이후 체크 전제 복원
});


check("공식 대결 면제: 서열전 공격이 범죄·세력 적대로 번지지 않는다 (회귀)", () => {
  assert.equal(hostilityMod.isSanctionedDuelHit("a", "a"), true);
  assert.equal(hostilityMod.isSanctionedDuelHit("a", "b"), false);
  weatherMod.forceWeather("clear", 0.5, 100000);
  sectsMod.applyOrigin("origin_magyo");
  S.magyo = null; S.ledger = []; S.traces = []; S.gameMin = 9 * 60;
  loadLocation("magyo_hq", "start");
  S.started = true;
  const p = S.player;
  p.hp = 200; p.maxHp = 200; p.downed = false;
  const opp = npc("magyo_hq_npc3");
  const bystander = npc("magyo_hq_npc2"); // 감독: 구경꾼
  assert.ok(opp && bystander);
  assert.equal(magyoMod.startRankDuel(opp, "challenge"), true, "서열전 시작");
  assert.equal(p.armed, true, "서열전 진입 시 자동 무장");
  // 구경꾼을 상대 바로 옆 호 안에 세운다 (광역 스플래시·오타 상황)
  bystander.pos.set(opp.pos.x, opp.pos.y, opp.pos.z + 0.8);
  bystander.hostileT = 0; bystander.provokedByPlayer = false;
  const byHp = bystander.hp, oppHp = opp.hp;
  const heat0 = p.heat, traces0 = S.traces.length;
  const grudge0 = S.sectGrudges.magyo_hq || 0;
  for (let i = 0; i < 3 && S.duel; i++) {
    p.pos.set(opp.pos.x - 1.2, opp.pos.y, opp.pos.z);
    p.yaw = Math.PI / 2; p.attackCd = 0;
    bystander.pos.set(opp.pos.x, opp.pos.y, opp.pos.z + 0.8);
    tryAttack();
  }
  assert.ok(opp.hp < oppHp || !S.duel, "상대는 맞는다");
  assert.equal(bystander.hp, byHp, "구경꾼은 맞지 않는다 (스플래시 차단)");
  assert.equal(bystander.hostileT || 0, 0, "구경꾼이 적대하지 않는다");
  assert.equal(bystander.provokedByPlayer, false);
  assert.equal(p.heat, heat0, "서열전 공격은 수배 열기를 올리지 않는다");
  assert.equal(S.traces.length, traces0, "흔적이 남지 않는다");
  assert.equal(S.sectGrudges.magyo_hq || 0, grudge0, "마교 원한이 쌓이지 않는다");
  assert.ok(!S.sectAlert || S.sectAlert.stage < 3,
    `마교 적대 단계 아님 (stage=${S.sectAlert?.stage})`);
  assert.ok(!S.ledger.some((e) => e.target === "player" &&
    e.reason === "폭행"), "폭행 원한 기록 없음");
  // 대결을 끝내고 일반 공격은 여전히 범죄 경로를 탄다 (면제는 대결 한정)
  if (S.duel) { opp.hp = 1; p.pos.set(opp.pos.x - 1.2, opp.pos.y, opp.pos.z);
    p.yaw = Math.PI / 2; p.attackCd = 0; tryAttack(); }
  assert.equal(S.duel, null, "서열전 종료");
});

check("주이야기 1막 「청운패」: 인물 3명·분기·전투·처분·세이브·★ 표시", () => {
  // 코어/게임 패리티
  assert.deepEqual(storyMod.STORY_CHARACTERS, coreStory.STORY_CHARACTERS);
  assert.deepEqual(storyMod.STORY_BRANCHES, coreStory.STORY_BRANCHES);
  assert.deepEqual(storyMod.sanitizeStoryState({ stage: 99, branch: "nope" }),
    coreStory.sanitizeStoryState({ stage: 99, branch: "nope" }));
  S.story = null; S.faction = "nangin"; S.started = true;
  const p = S.player;
  p.gold = 500; p.hp = 300; p.maxHp = 300; p.downed = false;
  p.standing = 15; p.credit = 20; p.armed = false;
  const talkStory = (npcId, option) => {
    const n = npc(npcId);
    assert.ok(n, `주이야기 인물 ${npcId}`);
    assert.ok(n.name.startsWith("★"), `★ 표시 ${n.name}`);
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 4) m.pos.x += 25;
    p.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    tryInteract();
    clickMenuOption(option);
  };
  // 0단계: 객잔 마을 설연화
  loadLocation("inn_village", "travel");
  assert.match(storyMod.storyHudLine(), /★ 주이야기 1막/);
  talkStory("story_seol_yeonhwa", "사연을 듣고 돕는다");
  clickMenuOption("돕겠다");
  assert.equal(storyMod.storyState().stage, 1);
  // 1단계: 낙양 구무진 정보 구매
  loadLocation("luoyang", "travel");
  talkStory("story_gu_mujin", "청운패의 행방을 묻는다");
  const gold0 = p.gold;
  clickMenuOption("정보값 30냥을 낸다");
  assert.equal(storyMod.storyState().stage, 2);
  assert.ok(p.gold < gold0, "정보값 지불");
  assert.ok(storyMod.storyState().relations.gu > 0, "구무진 관계 상승");
  // 2단계: 개봉 적소천 제안 → 세 사람 집결
  loadLocation("kaifeng", "travel");
  // 적소천은 목표 문구의 랜드마크(흑련기루 123.2,-42) 앞 거리에 서 있어야 한다
  const jeokNpc = npc("story_jeok_socheon");
  assert.ok(jeokNpc, "개봉에 적소천 스폰");
  assert.ok(Math.hypot(jeokNpc.pos.x - 123.2, jeokNpc.pos.z + 42) < 21,
    `적소천이 흑련기루 앞 (${jeokNpc.pos.x},${jeokNpc.pos.z})`);
  assert.match(storyMod.storyHudLine(), /흑련기루/, "목표 문구에 랜드마크");
  const storyPlace = directionsMod.questTargetPlace();
  assert.ok(storyPlace && storyPlace.name.includes("적소천"),
    `길 묻기로 적소천 찾기: ${storyPlace && storyPlace.name}`);
  talkStory("story_jeok_socheon", "제안을 듣는다");
  clickMenuOption("모두 듣고 고르겠다");
  assert.equal(storyMod.storyState().stage, 3);
  assert.ok(npc("story_seol_yeonhwa") && npc("story_gu_mujin"),
    "개봉에 세 사람 집결");
  for (const id of ["story_seol_yeonhwa", "story_gu_mujin", "story_jeok_socheon"]) {
    const m = npc(id);
    assert.ok(Math.hypot(m.pos.x - 123.2, m.pos.z + 42) < 28,
      `집결 지점 흑련기루 앞 ${id} (${m.pos.x},${m.pos.z})`);
  }
  // 3단계: 정파식 선택 (낭인이라 신용 소폭 상승)
  const credit0 = p.credit;
  talkStory("story_seol_yeonhwa", "누구와 함께");
  clickMenuOption("정파식 공개 회수");
  assert.equal(storyMod.storyState().stage, 4);
  assert.equal(storyMod.storyState().branch, "orthodox");
  assert.ok(p.credit > credit0, "낭인이 한 편을 들면 신용 상승");
  // 4단계: 경매장 회수 전투 (자동 무장) → 살수 제압
  talkStory("story_seol_yeonhwa", "경매장으로 간다");
  assert.equal(p.armed, true, "전투 진입 시 자동 무장");
  const foes = S.npcs.filter((n) => n.job === "story_foe");
  assert.equal(foes.length, 2, "정파식 살수 2명");
  for (const f of foes) { f.hp = 0; actionsMod.downNpc(f); }
  step(1 / 30);
  assert.equal(storyMod.storyState().stage, 5, "전원 제압 시 회수 완료");
  // 5단계: 약속 이행 → 결말·관계·다음 막 조건
  const standing0 = p.standing;
  talkStory("story_seol_yeonhwa", "처분을 정한다");
  clickMenuOption("약속대로 한다");
  const st = storyMod.storyState();
  assert.equal(st.stage, 6);
  assert.equal(st.disposition, "honor");
  assert.ok(st.relations.seol >= 25, `설연화 관계 ${st.relations.seol}`);
  assert.ok(p.standing > standing0, "정파식 결말 평판 상승");
  assert.equal(st.act2Unlock.route, "맹주령 공개");
  assert.match(storyMod.storyHudLine(), /완료/);
  assert.match(storyMod.storyDetailLine(), /설연화/);
  // 세이브 왕복 + 구버전 호환 + 전리품/무장 포함
  S.lootDrops = [{ id: "harness_loot", hubId: "kaifeng", x: 1, z: 2, y: 0,
    worldX: 0, worldZ: 0, gold: 33, itemId: "jerky", sourceName: "시험",
    villain: true, expiresGameMin: S.gameMin + 2000 }];
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.story.branch, "orthodox", "선택이 세이브에 남는다");
  assert.equal(saved.player.armed, true, "무장 상태 세이브");
  assert.equal(saved.lootDrops.length, 1, "전리품 드롭 세이브");
  assert.deepEqual(saveMod.validateGameSave(saved),
    coreSave.validateGameSave(saved), "세이브 검증 패리티");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.story; delete oldSave.lootDrops; delete oldSave.player.armed;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(storyMod.storyState().stage, 0, "구버전은 새 1막");
  assert.deepEqual(S.lootDrops, [], "구버전 전리품 없음");
  assert.equal(p.armed, false, "구버전은 비무장");
  saveMod.applySaveData(saved);
  assert.equal(storyMod.storyState().stage, 6, "이야기 복원");
  assert.equal(S.lootDrops.length, 1, "전리품 복원");
  p.armed = true; // 이후 체크 전제
});

check("메뉴 고스트 클릭: 상호작용 탭이 비무 신청까지 누르지 않는다", () => {
  loadLocation("hangzhou", "travel");
  S.started = true; S.duel = null;
  const p = S.player;
  p.hp = 200; p.maxHp = 200; p.downed = false; p.armed = true;
  const target = S.npcs.find((n) => n.active && !n.dead && !n.downed &&
    n.role === "martial" && !n.roadEventId && !n.storyCharId);
  assert.ok(target, "비무 상대");
  for (const m of S.npcs)
    if (m !== target && m.active && m.pos.distanceTo(target.pos) < 4) m.pos.x += 25;
  p.pos.set(target.pos.x + 1.2, target.pos.y, target.pos.z);
  tryInteract();
  assert.equal(S.menuOpen, true, "메뉴 열림");
  const duelBtn = elements.get("menuBtns").children
    .find((b) => b.textContent.includes("비무"));
  assert.ok(duelBtn, `비무 항목: ${elements.get("menuBtns").children.map((b) => b.textContent).join(" | ")}`);
  duelBtn.click(); // 같은 탭의 고스트 클릭: 버튼에서 눌림이 시작된 적 없다
  assert.equal(S.duel, null, "고스트 클릭으로 비무가 시작되지 않는다");
  assert.equal(S.menuOpen, true, "메뉴는 그대로 열려 있다");
  const closeBtn = elements.get("menuCloseBtn");
  closeBtn.click();
  assert.equal(S.menuOpen, true, "취소도 고스트 클릭으로는 닫히지 않는다");
  clickMenuOption("취소하고 나가기"); // 새 눌림이면 정상 동작
  assert.equal(S.menuOpen, false, "새 눌림으로 취소");
});

check("주이야기 2막 「맹주령 공개」: 조건·단서·대결·결단·세이브", () => {
  assert.deepEqual(storyMod.STORY_ACT2_ROUTES, coreStory.STORY_ACT2_ROUTES);
  const p = S.player;
  p.gold = 600; p.hp = 300; p.maxHp = 300; p.downed = false;
  p.standing = 10; p.credit = 30; // 1막 정파식 완료 상태가 이어져 있다
  assert.equal(storyMod.storyState().act2Stage, 0);
  const talkStory = (npcId, option) => {
    const n = npc(npcId);
    assert.ok(n, `2막 인물 ${npcId}`);
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 4) m.pos.x += 25;
    p.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    tryInteract();
    clickMenuOption(option);
  };
  loadLocation("inn_village", "travel");
  talkStory("story_seol_yeonhwa", "조건을 확인한다"); // 평판 10 < 20
  assert.equal(storyMod.storyState().act2Stage, 0, "조건 미달이면 시작 안 됨");
  p.standing = 25;
  talkStory("story_seol_yeonhwa", "시작한다");
  clickMenuOption("2막을 시작한다");
  assert.equal(storyMod.storyState().act2Stage, 1);
  assert.match(storyMod.storyHudLine(), /2막 「맹주령 공개」/);
  loadLocation("luoyang", "travel");
  talkStory("story_gu_mujin", "2막 단서를 확인한다");
  const labels = elements.get("menuBtns").children.map((b) => b.textContent).join(" | ");
  assert.ok(!/협박해/.test(labels), `2막에도 협박 메뉴 없음: ${labels}`);
  clickMenuOption("단서를 받는다");
  assert.equal(storyMod.storyState().act2Stage, 2);
  loadLocation("kaifeng", "travel");
  talkStory("story_seol_yeonhwa", "대결에 나선다");
  const foes = S.npcs.filter((n) => n.job === "story_foe");
  assert.equal(foes.length, 3, "맹 내부 살수 3명");
  for (const f of foes) { f.hp = 0; actionsMod.downNpc(f); }
  step(1 / 30);
  assert.equal(storyMod.storyState().act2Stage, 3, "대결 완료");
  talkStory("story_seol_yeonhwa", "결단을 내린다");
  clickMenuOption("장부까지 공개");
  const st = storyMod.storyState();
  assert.equal(st.act2Stage, 4);
  assert.equal(st.act2Choice, "truth");
  assert.match(st.act3Condition, /3막/);
  assert.match(storyMod.storyHudLine(), /2막.*완료/);
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.story.act2Stage, 4, "2막 세이브");
  saveMod.applySaveData(saved);
  assert.equal(storyMod.storyState().act2Choice, "truth", "2막 복원");
  p.armed = true;
});


check("주이야기 3막 「강호의 판」: 소집·대표 청취·해법·대결·결말·세이브", () => {
  assert.deepEqual(storyMod.STORY_ACT3_CHOICES, coreStory.STORY_ACT3_CHOICES);
  const p = S.player;
  p.gold = 600; p.hp = 300; p.maxHp = 300; p.downed = false;
  // 2막 진실 결단 직후 상태가 이어진다 (평판은 시간 감쇠가 있어 명시 설정)
  assert.equal(storyMod.storyState().act2Stage, 4);
  p.standing = 45; // 진실 결단 3막 조건: 평판 절댓값 40+
  assert.match(storyMod.storyHudLine(), /3막.*조건 충족/);
  const talkStory = (npcId, option) => {
    const n = npc(npcId);
    assert.ok(n, `3막 인물 ${npcId}`);
    assert.ok(n.name.startsWith("★"), `★ 표시 ${n.name}`);
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 4) m.pos.x += 25;
    p.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    tryInteract();
    clickMenuOption(option);
  };
  loadLocation("inn_village", "travel");
  talkStory("story_seol_yeonhwa", "소집에 응한다");
  clickMenuOption("3막을 시작한다");
  assert.equal(storyMod.storyState().act3Stage, 1);
  assert.match(storyMod.storyHudLine(), /3막 「강호의 판」/);
  loadLocation("kaifeng", "travel");
  for (const id of ["story_seol_yeonhwa", "story_gu_mujin",
      "story_jeok_socheon"])
    talkStory(id, "대표 입장 듣기");
  assert.equal(storyMod.storyState().act3Stage, 2, "세 대표 청취 완료");
  talkStory("story_seol_yeonhwa", "해법 고르기");
  const labels = elements.get("menuBtns").children
    .map((b) => b.textContent).join(" | ");
  for (const name of ["정파의 판", "사파의 판", "마교의 판", "삼자 중재",
      "홀로 서는 판"])
    assert.ok(labels.includes(name), `해법 ${name}: ${labels}`);
  clickMenuOption("정파의 판");
  assert.equal(storyMod.storyState().act3Stage, 3);
  assert.equal(storyMod.storyState().act3Choice, "jeongpa");
  talkStory("story_seol_yeonhwa", "맞선다");
  const foes = S.npcs.filter((n) => n.job === "story_foe" && n.active &&
    !n.dead && !n.downed);
  assert.equal(foes.length, storyMod.act3FoeCount(storyMod.storyState()),
    "지지 반영 적 수");
  assert.ok(foes.every((f) => f.name.includes("마교 자객")), "정파 해법의 적");
  for (const f of foes) { f.hp = 0; actionsMod.downNpc(f); }
  step(1 / 30);
  assert.equal(storyMod.storyState().act3Stage, 4, "대결 완료");
  talkStory("story_seol_yeonhwa", "마지막 결단");
  clickMenuOption("판을 나눈다");
  const st = storyMod.storyState();
  assert.equal(st.act3Stage, 5);
  assert.equal(st.act3Ending, "무림맹의 판");
  assert.match(storyMod.storyHudLine(), /3막.*완료/);
  assert.match(storyMod.storyDetailLine(), /3막/);
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.story.act3Stage, 5, "3막 세이브");
  saveMod.applySaveData(saved);
  assert.equal(storyMod.storyState().act3Ending, "무림맹의 판", "3막 복원");
  assert.deepEqual(
    storyMod.sanitizeStoryState({ ...st, act3Final: null }),
    coreStory.sanitizeStoryState({ ...st, act3Final: null }),
    "깨진 3막 정리 패리티");
  p.armed = true;
});

check("표행 동승·역참 마차·NPC끼리 사건·소식·동향", () => {
  // 코어/게임 패리티
  assert.equal(roadMod.rideFare("carriage", 800, { jeongpaTrend: 40 }),
    coreRoad.rideFare("carriage", 800, { jeongpaTrend: 40 }));
  assert.deepEqual(
    roadMod.resolveNpcClash({ escortPower: 200, banditPower: 70, rand: () => 0.2 }),
    coreRoad.resolveNpcClash({ escortPower: 200, banditPower: 70, rand: () => 0.2 }));
  assert.deepEqual(roadMod.sanitizeWorldNews([{ bad: 1 }], 0),
    coreRoad.sanitizeWorldNews([{ bad: 1 }], 0));
  assert.deepEqual(roadMod.sanitizeFactionTrends({ jeongpa: 999 }),
    coreRoad.sanitizeFactionTrends({ jeongpa: 999 }));

  const p = S.player;
  p.gold = 500; p.hp = 120; p.maxHp = 200; p.energy = 20; p.downed = false;
  S.roadEvents = []; S.ride = null; S.worldNews = [];
  S.factionTrends = roadMod.emptyFactionTrends();
  // 역참 마차: 메뉴 → 운임 → 야외 진입 콜백 → 동승 이동
  loadLocation("hangzhou", "travel");
  S.wilderness = null;
  let menuTitle = "", menuOpts = [], entered = false;
  const carriageOpts = roadMod.stationCarriageOptions(
    (title, opts) => { menuTitle = title; menuOpts = opts; },
    () => { entered = true; });
  assert.equal(carriageOpts.length, 1, "역참 마차 메뉴");
  carriageOpts[0].fn();
  assert.match(menuTitle, /역참 마차/);
  assert.ok(menuOpts.length >= 1, "이웃 거점 행선지");
  const gold0 = p.gold;
  menuOpts[0].fn();
  assert.equal(entered, true, "마차 타면 야외로 나간다");
  assert.ok(p.gold < gold0, "운임 지불");
  assert.equal(S.ride.kind, "carriage");
  const carriage = S.roadEvents.find((e) => e.kind === "carriage");
  assert.ok(carriage?.passenger, "마차 동승 상태");
  // 야외에서 동승 이동: 플레이어가 수레와 함께 움직인다
  const hw = hubWorldPos("hangzhou");
  S.wilderness = { originId: "hangzhou", worldX: carriage.worldX,
    worldZ: carriage.worldZ, worldX0: hw.x, worldZ0: hw.z,
    travelMeters: 0, eventAtMeters: 99999, eventWaiting: false };
  p.pos.set(carriage.worldX - hw.x, 0, carriage.worldZ - hw.z);
  const before = { x: carriage.worldX, z: carriage.worldZ, px: p.pos.x };
  const move = roadMod.updateRoadEvents(1);
  assert.ok(move?.ride, "동승 이동 반환");
  assert.ok(Math.hypot(carriage.worldX - before.x,
    carriage.worldZ - before.z) > 5, "마차가 실제로 간다");
  assert.ok(p.pos.x !== before.px || move.dz !== 0, "플레이어가 함께 움직인다");
  assert.equal(roadMod.alightRide("시험 하차"), true);
  assert.equal(S.ride, null);

  // NPC끼리 사건: 표행과 녹림이 맞붙으면 결과·소식·동향이 남는다
  S.roadEvents = []; S.worldNews = [];
  S.factionTrends = roadMod.emptyFactionTrends();
  const caravan = roadMod.createRoadEvent("caravan", {
    worldX: hw.x + 500, worldZ: hw.z + 500,
    originHubId: "hangzhou", destHubId: "suzhou", heading: 0 });
  const bandits = roadMod.createRoadEvent("bandits", {
    worldX: hw.x + 524, worldZ: hw.z + 510,
    originHubId: "hangzhou", destHubId: "suzhou", heading: 0 });
  bandits.hideoutX = bandits.worldX + 180;
  bandits.hideoutZ = bandits.worldZ + 90;
  S.wilderness.worldX = hw.x; S.wilderness.worldZ = hw.z; // 플레이어는 멀리
  roadMod.updateRoadEvents(0.1);
  assert.ok(caravan.clashOutcome, `대결 결과 ${caravan.clashOutcome}`);
  assert.equal(S.worldNews.length, 1, "소식 생성");
  assert.ok(S.worldNews[0].arriveGameMin > S.gameMin, "소식은 늦게 닿는다");
  assert.ok(S.factionTrends.jeongpa !== 0 || S.factionTrends.sapa !== 0,
    "세력 동향 변화");
  // 소식이 닿으면 정보 거래로 들을 수 있다
  S.wilderness = null;
  S.gameMin = S.worldNews[0].arriveGameMin + 1;
  const line = roadMod.latestWorldNewsLine(true);
  assert.match(line, /길 소식/);
  assert.match(line, /세력 동향/);
  // 세이브 왕복
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.worldNews.length, 1, "소식 세이브");
  assert.ok(saved.factionTrends, "동향 세이브");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.ride; delete oldSave.worldNews; delete oldSave.factionTrends;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 통과");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.worldNews, [], "구버전 소식 없음");
  S.roadEvents = []; S.ride = null;
  loadLocation("hangzhou", "travel");
});


check("문파 창설+거처/재산: 개파 신고→제자 모집→보관함/식사/시설→유지비 퇴거→세이브", () => {
  // 코어/게임 패리티
  const eligCtx = { hasSect: false, hasPlayerSect: false, gold: 1000,
    standing: 20, credit: 30, name: "청운문", existingNames: ["화산파"],
    faction: "jeongpa", residenceKind: "rent" };
  assert.deepEqual(playerSectMod.foundingEligibility(eligCtx),
    corePlayerSect.foundingEligibility(eligCtx), "창설 자격 패리티");
  const probe = corePlayerSect.createPlayerSect({ name: "청운문",
    faction: "jeongpa", residence: { kind: "rent", hubId: "hangzhou",
      buildingSign: "민가", facility: "house", x: 0, z: 0,
      worldX: null, worldZ: null },
    gameMin: 0, standing: 20, credit: 30 });
  assert.deepEqual(playerSectMod.settleUpkeep(probe, 1440 * 3),
    corePlayerSect.settleUpkeep(probe, 1440 * 3), "유지비 정산 패리티");
  assert.deepEqual(playerSectMod.sanitizePlayerSect(probe, { hubIds: ["hangzhou"] }),
    corePlayerSect.sanitizePlayerSect(probe, { hubIds: ["hangzhou"] }),
    "세이브 정리 패리티");
  assert.equal(saveMod.validateGameSave({ ...saveMod.collectSaveData(),
    playerSect: { name: 3 } }).ok, false, "깨진 playerSect 세이브 거부");
  assert.equal(coreSave.validateGameSave({ ...saveMod.collectSaveData(),
    playerSect: { name: 3 } }).ok, false, "코어 세이브 검증 패리티");

  // 낭인으로 항주에서 개파 신고 (객잔 주인 메뉴 흐름)
  const nangin = sectsMod.originDefs().find((o) => o.faction === "nangin");
  sectsMod.applyOrigin(nangin.id);
  loadLocation("hangzhou", "travel");
  S.started = true; S.wilderness = null; S.gameMin = 600;
  S.player.gold = 1000; S.player.standing = 30; S.player.credit = 40;
  const founding = playerSectMod.playerSectFoundingOptions(
    { id: "innkeeper", name: "객잔 주인", job: "innkeeper" },
    actionsMod.showMenu);
  assert.equal(founding.length, 1, "개파 신고 메뉴");
  founding[0].fn();
  clickMenuOption("청운문");
  clickMenuOption("정파 (무림맹");
  clickMenuOption("건물 임대");
  clickMenuOption("개파한다");
  assert.equal(S.playerSect?.name, "청운문", "문파 창설");
  assert.equal(S.faction, "jeongpa", "창설 진영이 플레이어 진영이 된다");
  assert.equal(S.player.gold, 1000 - 110, "개파식+보증금 차감");
  assert.equal(S.playerSect.residence.kind, "rent");
  assert.ok(S.playerSect.residence.buildingSign, "기존 건물 임대 기록");
  assert.match(sectsMod.affiliationLine(), /청운문 문주/, "소속 표시");
  // 이미 문파가 있으면 창설 메뉴가 안 뜬다
  assert.equal(playerSectMod.playerSectFoundingOptions(
    { id: "innkeeper", name: "객잔 주인", job: "innkeeper" },
    actionsMod.showMenu).length, 0);

  // 제자 모집 (주민 NPC)
  const recruit = { id: "harness_disciple", name: "항주 주민", role: "commoner",
    job: "resident", disposition: 80, pos: S.player.pos };
  const recruitOpts = playerSectMod.playerSectRecruitOptions(recruit);
  assert.equal(recruitOpts.length, 1, "제자 모집 메뉴");
  recruitOpts[0].fn();
  assert.equal(S.playerSect.disciples.length, 1, "제자 모집");
  assert.equal(playerSectMod.recruitNpc(
    { id: "shopkeep", name: "약방 주인", role: "commoner", job: "pharmacist" }),
    false, "생업 있는 자 모집 불가");

  // 거처 상호작용: 보관함 맡기기 + 사문 식사 + 시설 확장
  S.inventory = { dried_ration: 3 };
  S.player.hp = 50;
  S.player.pos.set(S.playerSect.residence.x, 0, S.playerSect.residence.z);
  for (const n of S.npcs) n.pos.set(999, 0, 999); // NPC 메뉴가 먼저 열리지 않게
  assert.equal(playerSectMod.atResidence(), true, "거처 판정");
  tryInteract();
  clickMenuOption("보관함 맡기기");
  clickMenuOption("건량");
  assert.equal(S.playerSect.storage.dried_ration, 3, "보관함 맡기기");
  assert.equal(S.inventory.dried_ration || 0, 0);
  tryInteract();
  clickMenuOption("사문 식사");
  assert.ok(S.player.hp > 50, "사문 식사 체력 회복");
  assert.ok(S.player.satietyUntil > S.gameMin, "포만감");
  S.playerSect.treasury = 500;
  tryInteract();
  clickMenuOption("시설 확장");
  clickMenuOption("반당 1단계");
  assert.equal(S.playerSect.facilities.kitchen, 2, "시설 확장");
  assert.equal(S.playerSect.treasury, 500 - 160, "시설 비용은 문파 자금에서");

  // 의뢰 완료 공헌·평판
  const contrib0 = S.playerSect.contribution;
  const gainText = playerSectMod.playerSectQuestText(
    { scope: "field", originHubId: "hangzhou", reward: { standing: 10 } });
  assert.match(gainText, /청운문 공헌/);
  assert.ok(S.playerSect.contribution > contrib0, "문파 공헌 상승");

  // 유지비 연체 3일 → 임대 거처에서 쫓겨나 야외 거처로
  S.playerSect.treasury = 0;
  S.playerSect.lastUpkeepGameMin = S.gameMin - 1440 * 3;
  playerSectMod.updatePlayerSect();
  assert.equal(S.playerSect.residence.kind, "wild", "연체 퇴거");
  assert.equal(S.playerSect.residence.buildingSign, null);

  // 세이브 왕복 + 구버전(없음) 호환
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.playerSect.name, "청운문", "문파 세이브");
  assert.equal(saved.playerSect.disciples.length, 1, "제자 세이브");
  assert.equal(saved.playerSect.storage.dried_ration, 3, "보관함 세이브");
  saveMod.applySaveData(saved);
  assert.equal(S.playerSect?.name, "청운문", "이어하기 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.playerSect;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구버전 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(S.playerSect, null, "구버전은 자기 문파 없음");
  loadLocation("hangzhou", "travel");
});


check("마교 접경 거점: 혈운관 전초·황사진 시장 로딩·진영 반응·분타·의뢰·세이브", () => {
  // 코어/게임 경계 단계 패리티 (접경 행렬 전체)
  for (const pf of ["magyo", "jeongpa", "sapa", "nangin"])
    for (const [hf, kind] of [["magyo", "border"], ["neutral", "border"]])
      for (const disguised of [false, true])
        for (const standing of [-70, -20, 30])
          for (const credit of [5, 40]) {
            const input = { playerFaction: pf, hubFaction: hf, hubKind: kind,
              standing, credit, disguised, sectGrudge: 0, alliedGrudge: 0,
              knownCriminal: false };
            assert.equal(hostilityMod.baseAlertStage(input),
              coreHostility.baseAlertStage(input),
              `접경 경계 패리티 ${pf}/${hf}/위장${disguised}/${standing}/${credit}`);
          }
  assert.equal(hostilityMod.isBorderHub("border"), coreHostility.isBorderHub("border"));
  assert.deepEqual(hostilityMod.witnessedCrimeReaction("KILLING", "border", true),
    coreHostility.witnessedCrimeReaction("KILLING", "border", true));

  // 접경 교도 출신으로 혈운관 시작: 분타 혜택이 본거지처럼 통한다
  weatherMod.forceWeather("clear", 0.5, 100000);
  const origin = sectsMod.applyOrigin("origin_magyo_border");
  assert.ok(origin && origin.hubId === "magyo_outpost", "접경 교도 출신");
  S.gameMin = 10 * 60; S.sectGrudges = {}; S.factionGrudges = {};
  loadLocation("magyo_outpost", "start");
  S.started = true; S.player.armed = true; S.player.downed = false;
  assert.equal(S.locationId, "magyo_outpost");
  assert.ok(S.npcs.length >= 20, `혈운관 NPC ${S.npcs.length}명`);
  assert.ok(S.npcs.some((n) => /혈운관 대장/.test(n.name)), "분타 대장 상주");
  assert.ok(S.npcs.some((n) => /접경 정보상/.test(n.name)), "정보상 상주");
  assert.ok(S.openBuildings.length >= 8, `혈운관 열린 건물 ${S.openBuildings.length}`);
  assert.equal(sectsMod.sectHere()?.id, "magyo", "혈운관은 천마신교 분타");
  assert.equal(sectsMod.isMemberHere(), true, "분타에서도 사문 일원");
  assert.ok(sectsMod.perksHere(), "분타 사문 혜택");
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "교도는 분타에서 평온");
  // 접경 의뢰 후보가 실제로 뜬다 (시점 구간을 돌려 확인)
  const templatesHere = new Set();
  for (let period = 0; period < 40; period++)
    for (const q of quests.questDefsHere(period * 360 + 540))
      templatesHere.add(q.templateId);
  // (2027-01-02 빈 talk_target 정리로 border_caravan은 풀에서 삭제 — border_magyo_order만 확인)
  assert.ok(templatesHere.has("border_magyo_order"),
    `혈운관 접경 의뢰 후보: ${[...templatesHere].join(",")}`);

  // 황사진 시장: 마교인은 사냥당하지 않고 경계 감시만 받는다
  loadLocation("border_market", "travel");
  assert.ok(S.npcs.length >= 20, `황사진 NPC ${S.npcs.length}명`);
  assert.ok(S.npcs.some((n) => /곤륜 순찰/.test(n.name)), "곤륜 순찰 상주");
  assert.ok(S.npcs.some((n) => /서역 상회 행수/.test(n.name)), "마교 연락책 상주");
  assert.equal(sectsMod.sectHere(), null, "황사진은 분타가 아니다");
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 1, "마교인은 시장에서 경계 감시 (즉시 적대 아님)");
  assert.ok(S.npcs.every((n) => !(n.hostileT > 0)), "시장에서 먼저 공격받지 않는다");
  // 연락책은 마교 공통 무공을 전수한다
  const liaison = S.npcs.find((n) => /서역 상회 행수/.test(n.name));
  assert.ok(martialMod.teacherArtsHere(liaison)
    .some((a) => a.faction === "magyo" && a.tier === "common"), "연락책 전수");

  // 정파인은 혈운관에서 경고부터 (본산처럼 즉시 적대 아님)
  S.faction = "jeongpa"; S.player.standing = 30; S.player.disguised = false;
  loadLocation("magyo_outpost", "travel");
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "정파인은 전초에서 경고 단계");
  // 사파는 신용이 있으면 양쪽 다 거래할 수 있다 (평온)
  S.faction = "sapa"; S.player.credit = 40;
  loadLocation("magyo_outpost", "travel");
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "신용 있는 사파는 전초 평온");

  // 접경 거점 세이브/이어하기 + 구세이브(접경 없음) 호환
  S.faction = "magyo"; S.player.standing = -15;
  loadLocation("border_market", "travel");
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.locationId, "border_market", "접경 위치 세이브");
  saveMod.applySaveData(saved);
  assert.equal(S.locationId, "border_market", "접경 이어하기 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  oldSave.locationId = "magyo_hq"; // 접경 없던 시절 위치도 그대로 열린다
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구세이브 통과");
  loadLocation("hangzhou", "travel");
  S.faction = "nangin";
});


check("접경 전선: 세력도·함락/탈환·순찰·물가·의뢰·소식·세이브", () => {
  // 코어/게임 패리티: 같은 입력이면 같은 전선 결과
  const rngSeq = () => { let seed = 7; return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; };
  for (const delta of [-80, -55, 40, 65, 100]) {
    const a = frontlineMod.applyFrontDelta(frontlineMod.emptyFrontline(540), delta, -20, 1000);
    const b = coreFrontline.applyFrontDelta(coreFrontline.emptyFrontline(540), delta, -20, 1000);
    assert.deepEqual(a, b, `전선 변화 패리티 delta=${delta}`);
  }
  const advA = frontlineMod.advanceFrontline(frontlineMod.emptyFrontline(540), 540 + 10 * 1440, rngSeq());
  const advB = coreFrontline.advanceFrontline(coreFrontline.emptyFrontline(540), 540 + 10 * 1440, rngSeq());
  assert.deepEqual(advA, advB, "일일 전선 진행 패리티");
  for (const pf of ["jeongpa", "magyo", "sapa", "nangin"])
    for (const fb of [-70, -30, 0, 30, 70]) {
      const front = { ...frontlineMod.emptyFrontline(540), balance: fb, supply: 25 };
      assert.equal(frontlineMod.frontPriceFactor(front, "border_market", pf),
        coreFrontline.frontPriceFactor(front, "border_market", pf), "전선 물가 패리티");
      assert.deepEqual(frontlineMod.frontPatrolPlan(front, "border_market"),
        coreFrontline.frontPatrolPlan(front, "border_market"), "순찰 구성 패리티");
      const input = { playerFaction: pf, hubFaction: "neutral", hubKind: "border",
        standing: -20, credit: 40, disguised: false, sectGrudge: 0,
        alliedGrudge: 0, knownCriminal: false, frontBalance: fb };
      assert.equal(hostilityMod.baseAlertStage(input),
        coreHostility.baseAlertStage(input), "전선 경계 패리티");
    }
  assert.deepEqual(frontlineMod.frontQuestDelta("front_smuggle", "sapa"),
    coreFrontline.frontQuestDelta("front_smuggle", "sapa"));
  assert.equal(frontlineMod.frontCombatDelta("magyo", true),
    coreFrontline.frontCombatDelta("magyo", true));

  // 기본 전선: 중립 시장은 양쪽 감시 순찰, 마교인은 경계 감시
  weatherMod.forceWeather("clear", 0.5, 100000);
  S.frontline = frontlineMod.emptyFrontline(S.gameMin);
  S.faction = "magyo"; S.player.standing = -15; S.player.credit = 40;
  S.player.disguised = false; S.player.downed = false; S.sectGrudges = {};
  S.factionGrudges = {}; S.accusation = null; S.traces = []; S.revenge = null;
  loadLocation("border_market", "travel");
  const patrols0 = S.npcs.filter((n) => n.frontPatrol);
  assert.equal(patrols0.length, 2, "중립 시장 전선 순찰 2명");
  assert.deepEqual(patrols0.map((n) => n.faction).sort(), ["jeongpa", "magyo"]);
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 1, "기본 전선에서 마교인은 경계 감시");

  // 플레이어 행동(의뢰·전투)으로 전선을 밀어 황사진 함락
  const newsBefore = (S.worldNews || []).length;
  frontlineMod.shiftFrontline(-80, -25, "테스트 전선 이동");
  assert.equal(frontlineMod.frontline().control.border_market, "magyo", "황사진 마교 장악");
  assert.ok((S.worldNews || []).length > newsBefore, "함락 소식이 길 소식으로 발행");
  loadLocation("border_market", "travel");
  const patrols1 = S.npcs.filter((n) => n.frontPatrol);
  assert.ok(patrols1.length >= 3 && patrols1.every((n) => n.faction === "magyo"),
    `장악 후 마교 순찰만: ${patrols1.map((n) => n.faction)}`);
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "장악한 시장에서는 교도가 평온");
  // 물가: 긴장+보급 차단이라 비싸고, 원수(정파)가 사파보다 더 낸다
  const grocer = S.npcs.find((n) => /잡화점/.test(n.name));
  S.faction = "jeongpa";
  const priceJeongpa = economyMod.shopContextForNpc(grocer).frontFactor;
  S.faction = "sapa";
  const priceSapa = economyMod.shopContextForNpc(grocer).frontFactor;
  assert.ok(priceJeongpa > priceSapa && priceSapa > 1,
    `전선 물가 정파 ${priceJeongpa} > 사파 ${priceSapa} > 1`);
  // 정파인은 장악된 시장에서 경고부터
  S.faction = "jeongpa"; S.player.standing = 30;
  loadLocation("border_market", "travel");
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "마교 장악 시장에서 정파인 경고");

  // 객잔 정보로 전선 소식이 닿는다
  S.player.gold = Math.max(S.player.gold, 50);
  if (S.bounty) S.bounty.amount = 0;
  actionsMod.buyInfo();
  assert.ok(elements.get("toast").textContent.includes("접경"),
    `객잔 전선 정보: ${elements.get("toast").textContent}`);

  // 사파 밀수/중개 의뢰가 실제로 뜨고, 완료하면 보급이 오른다
  S.frontline = { ...frontlineMod.emptyFrontline(S.gameMin),
    balance: -30, supply: 30 };
  S.faction = "sapa"; S.player.credit = 40; S.player.standing = 5;
  loadLocation("border_market", "travel");
  let broker = null, brokerPeriod = 0; const templatesHere = new Set();
  for (let period = 0; period < 80; period++)
    for (const q of quests.questDefsHere(period * 360 + 540)) {
      templatesHere.add(q.templateId);
      if (q.templateId === "front_broker" && !broker) { broker = q; brokerPeriod = period; }
    }
  assert.ok(templatesHere.has("front_smuggle"), `밀수 의뢰 후보: ${[...templatesHere]}`);
  assert.ok(broker, "양쪽 거래 중개 의뢰 후보");
  S.gameMin = brokerPeriod * 360 + 540; // 의뢰가 뜬 구간으로 맞춰 수락한다
  frontlineMod.frontline().lastTickGameMin = S.gameMin;
  assert.equal(quests.acceptCityQuest(broker.id), true);
  const supplyBefore = frontlineMod.frontline().supply;
  quests.questEvent("talk", broker.stages[0].target);
  quests.questEvent("talk", broker.stages[1].target);
  assert.equal(S.cityQuests[broker.id].state, "done", "중개 의뢰 완료");
  assert.equal(frontlineMod.frontline().supply, supplyBefore + 8,
    "중개 완료로 접경 보급 상승");

  // 접경 전투(순찰 제압)는 전선을 민다
  S.frontline = { ...frontlineMod.emptyFrontline(S.gameMin),
    balance: -70, supply: 50,
    control: { magyo_outpost: "magyo", border_market: "magyo" } };
  loadLocation("border_market", "travel");
  const patrol = S.npcs.find((n) => n.frontPatrol && n.faction === "magyo");
  const balanceBefore = frontlineMod.frontline().balance;
  actionsMod.downNpc(patrol);
  assert.equal(frontlineMod.frontline().balance, balanceBefore + 3,
    "마교 순찰 제압으로 전선이 정파 쪽으로");

  // 일일 진행: 시간이 흐르면 NPC 사건으로 전선이 산다
  const front = frontlineMod.frontline();
  front.lastTickGameMin = S.gameMin - 3 * 1440;
  const events = frontlineMod.updateFrontline();
  assert.ok(Array.isArray(events), "일일 전선 진행 실행");
  assert.equal(frontlineMod.frontline().lastTickGameMin, S.gameMin);

  // 혈운관 함락: 분타 혜택이 끊기고 순찰·경계가 뒤집힌다
  frontlineMod.shiftFrontline(200, 0, "테스트 함락");
  assert.equal(frontlineMod.frontline().control.magyo_outpost, "jeongpa", "혈운관 함락");
  S.faction = "magyo"; S.player.standing = -15;
  loadLocation("magyo_outpost", "travel");
  assert.equal(sectsMod.sectHere(), null, "함락된 분타는 사문 혜택 없음");
  assert.ok(S.npcs.filter((n) => n.frontPatrol)
    .every((n) => n.faction === "jeongpa"), "함락 후 정파 수비 순찰");
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 2, "함락된 전초에서 마교인 경고");

  // 세이브 왕복 + 구세이브(전선 없음) + 깨진 전선 복구
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.frontline.control.magyo_outpost, "jeongpa", "전선 세이브 포함");
  saveMod.applySaveData(saved);
  assert.equal(frontlineMod.frontline().control.magyo_outpost, "jeongpa",
    "전선 이어하기 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.frontline;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.equal(frontlineMod.frontline().balance, -10, "구세이브는 기본 전선");
  const broken = saveMod.loadSaveData(fakeStorage);
  broken.frontline = { balance: "깨짐" };
  assert.equal(saveMod.validateGameSave(broken).ok, false);
  const repaired = saveMod.repairGameSave(broken);
  assert.ok(repaired && saveMod.validateGameSave(repaired.data).ok, "깨진 전선 복구");

  // 상태 복원 (뒤 perf 체크에 영향 없게)
  S.frontline = frontlineMod.emptyFrontline(S.gameMin);
  S.faction = "nangin"; S.player.standing = 15;
  loadLocation("hangzhou", "travel");
});

check("야외 산짐승 사냥: 지형별 스폰·도망/무리/반격·전리품 경제·세이브", () => {
  // 코어/게임 패리티: 종 표·위험도·스폰 계획·행동·전리품·기록 정리
  assert.deepEqual(wildlifeMod.SPECIES, coreWildlife.SPECIES, "종 표 패리티");
  const rngSeq = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const terrain of ["plain", "mountain", "water", "jungle", "snow", "desert"])
    for (const tier of [0, 1, 2, 3]) {
      assert.deepEqual(wildlifeMod.planSpawn(terrain, tier, rngSeq(99)),
        coreWildlife.planSpawn(terrain, tier, rngSeq(99)),
        `스폰 계획 패리티 ${terrain}/${tier}`);
      assert.equal(wildlifeMod.dangerTier(terrain, tier * 300, tier * 900),
        coreWildlife.dangerTier(terrain, tier * 300, tier * 900));
    }
  for (const sense of [
    { behavior: "flee", speciesId: "deer", hpFrac: 1, dist: 5, detect: 15, aggro: 0, provoked: false, packAlive: 2 },
    { behavior: "counter", speciesId: "bear", hpFrac: 0.1, dist: 5, detect: 13, aggro: 13, provoked: true, packAlive: 1 },
    { behavior: "pack", speciesId: "wolf", hpFrac: 1, dist: 10, detect: 17, aggro: 0, provoked: false, packAlive: 4 },
    { behavior: "pack", speciesId: "wolf", hpFrac: 1, dist: 10, detect: 17, aggro: 0, provoked: true, packAlive: 1 },
  ]) assert.equal(wildlifeMod.animalDecision(sense),
    coreWildlife.animalDecision(sense), "행동 판정 패리티");
  for (const id of ["rabbit", "deer", "wolf", "bear", "tiger", "snow_bear"])
    assert.deepEqual(wildlifeMod.animalLoot(id, [0.7, 0.1, 0.1]),
      coreWildlife.animalLoot(id, [0.7, 0.1, 0.1]), `전리품 패리티 ${id}`);
  assert.deepEqual(wildlifeMod.sanitizeHunting(
    { kills: { wolf: 2 }, harvested: 1, depleted: { "1,1": 99999 } }, 540),
    coreWildlife.sanitizeHunting(
      { kills: { wolf: 2 }, harvested: 1, depleted: { "1,1": 99999 } }, 540));

  // 야외 진입: 짐승이 실제로 돌아다니기 시작한다 (거점 안에서는 없음)
  loadLocation("hangzhou", "travel");
  assert.equal(wildlifeMod.animals.length, 0, "거점 안에는 짐승 없음");
  S.player.pos.set(0, 0, 184.8);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "야외 전환");
  S.roadEvents = []; S.npcs = []; S.revenge = null; S.duel = null;
  S.boatVoyage = null; S.ride = null; S.horse.mounted = false;
  S.wilderness.eventAtMeters = 1e9; S.menuOpen = false;
  S.hunting = wildlifeMod.emptyHunting();
  S.player.hp = 100; S.player.downed = false; S.player.drunkUntil = 0;
  S.player.injuryT = 0; S.player.armed = true; S.player.attackCd = 0;
  wildlifeMod.clearAnimals();
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.ok(wildlifeMod.animals.length > 0,
    `야외 짐승 스폰 ${wildlifeMod.animals.length}마리`);
  assert.ok(wildlifeMod.animals.every((a) => a.group.parent === M.chunkGroup),
    "짐승 메시가 야외 청크에 붙음");

  // 도망: 사슴은 알아채면 달아난다
  wildlifeMod.clearAnimals();
  const deer = wildlifeMod.spawnPackAt(S.player.pos.x + 8, S.player.pos.z, "deer")[0];
  assert.ok(deer, "사슴 스폰");
  const deerDist0 = Math.hypot(deer.pos.x - S.player.pos.x, deer.pos.z - S.player.pos.z);
  for (let i = 0; i < 60; i++) step(1 / 30);
  const deerDist1 = Math.hypot(deer.pos.x - S.player.pos.x, deer.pos.z - S.player.pos.z);
  assert.ok(deerDist1 > deerDist0 + 2, `사슴 도망 ${deerDist0.toFixed(1)} -> ${deerDist1.toFixed(1)}m`);

  // 무리: 늑대를 치면 무리가 함께 덤벼 플레이어가 다친다
  wildlifeMod.clearAnimals();
  const wolves = wildlifeMod.spawnPackAt(
    S.player.pos.x, S.player.pos.z + 6, "wolf");
  assert.ok(wolves.length >= 2, `늑대 무리 ${wolves.length}마리`);
  wolves[0].pos.set(S.player.pos.x, wolves[0].pos.y, S.player.pos.z + 1.6);
  S.player.yaw = 0; S.player.attackCd = 0; S.player.hp = 100;
  tryAttack();
  assert.ok(wolves[0].provoked, "맞은 늑대 자극");
  assert.ok(wolves.every((w) => w.provoked), "무리 전체 자극");
  for (let i = 0; i < 150 && S.player.hp >= 100; i++) step(1 / 30);
  assert.ok(S.player.hp < 100, `늑대 반격으로 피해 hp=${S.player.hp}`);
  assert.ok(wolves.some((w) => w.mode === "chase"), "늑대 추격 모드");

  // 반격 짐승 사냥 -> 사체 채집 -> 고기·가죽이 인벤토리/식사/판매로 연결
  wildlifeMod.clearAnimals();
  S.player.hp = 100; S.player.downed = false;
  const boar = wildlifeMod.spawnPackAt(
    S.player.pos.x, S.player.pos.z + 1.6, "boar")[0];
  boar.hp = 5;
  const meatBefore = economyMod.itemCount(S.inventory, "raw_meat");
  S.player.yaw = 0; S.player.attackCd = 0;
  tryAttack();
  assert.ok(boar.dead, "멧돼지 사냥 성공");
  assert.equal(wildlifeMod.hunting().kills.boar, 1, "사냥 기록");
  const w = S.wilderness;
  assert.ok(wildlifeMod.isDepleted(wildlifeMod.hunting(),
    w.worldX0 + boar.pos.x, w.worldZ0 + boar.pos.z, S.gameMin),
    "사냥한 일대 고갈 기록");
  tryInteract();
  assert.ok(economyMod.itemCount(S.inventory, "raw_meat") > meatBefore,
    "사체에서 생고기 획득");
  assert.equal(wildlifeMod.hunting().harvested, 1, "채집 기록");
  assert.ok(!wildlifeMod.animals.includes(boar), "채집한 사체 제거");
  // 생고기 식사: 체력·포만감
  S.player.hp = 50; S.player.satietyUntil = 0;
  assert.ok(economyMod.useConsumable("raw_meat"), "생고기 먹기");
  assert.ok(S.player.hp > 50 && S.player.satietyUntil > S.gameMin,
    "생고기 체력·포만감 효과");
  // 가죽 판매가: 전문 상점(포목점)에서 팔리고 차익은 없다
  const hide = economyMod.itemDefById("animal_hide");
  assert.ok(hide && economyMod.shopBuys(hide, "cloth"), "포목점이 가죽 매입");
  assert.ok(economyMod.sellPrice(hide, { shop: "cloth" }) <
    economyMod.buyPrice(hide, { shop: "cloth", hubKind: "village" }),
    "가죽 차익 없음");
  assert.ok(economyMod.itemDefById("bear_pelt").price >
    economyMod.itemDefById("animal_hide").price, "곰 가죽이 더 비싸다");

  // 위험 지역: 남만 밀림 멀리에서는 위험도가 오르고 밀림 종이 나온다
  const nanman = hubWorldPos("nanman");
  w.worldX = nanman.x + 520; w.worldZ = nanman.z + 300;
  w.worldX0 = w.worldX - S.player.pos.x; w.worldZ0 = w.worldZ - S.player.pos.z;
  const danger = wildlifeMod.dangerHere(S.player.pos.x, S.player.pos.z);
  assert.ok(danger.tier >= 2, `밀림 위험도 ${danger.tier} (${danger.terrain})`);
  wildlifeMod.clearAnimals();
  for (let i = 0; i < 10; i++) step(1 / 30);
  assert.ok(wildlifeMod.animals.length > 0, "위험 지역에도 짐승 스폰");
  assert.ok(wildlifeMod.animals.every((a) => a.def.terrains[danger.terrain]),
    "스폰 종이 지형과 맞음");

  // 세이브 왕복 + 구세이브(사냥 기록 없음) + 깨진 기록 복구
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  assert.equal(saveMod.saveGame(fakeStorage), true);
  const saved = saveMod.loadSaveData(fakeStorage);
  assert.equal(saved.hunting.kills.boar, 1, "사냥 기록 세이브 포함");
  saveMod.applySaveData(saved);
  assert.equal(wildlifeMod.hunting().kills.boar, 1, "사냥 기록 이어하기 복원");
  const oldSave = saveMod.loadSaveData(fakeStorage);
  delete oldSave.hunting;
  assert.equal(saveMod.validateGameSave(oldSave).ok, true, "구세이브 통과");
  saveMod.applySaveData(oldSave);
  assert.deepEqual(wildlifeMod.hunting(), wildlifeMod.emptyHunting(),
    "구세이브는 빈 사냥 기록");
  const broken = saveMod.loadSaveData(fakeStorage);
  broken.hunting = { kills: "깨짐" };
  assert.equal(saveMod.validateGameSave(broken).ok, false);
  const repaired = saveMod.repairGameSave(broken);
  assert.ok(repaired && saveMod.validateGameSave(repaired.data).ok,
    "깨진 사냥 기록 복구");

  // 상태 복원 (뒤 perf 체크에 영향 없게)
  wildlifeMod.clearAnimals();
  S.hunting = wildlifeMod.emptyHunting();
  S.player.hp = 100; S.faction = "nangin"; S.player.standing = 15;
  loadLocation("hangzhou", "travel");
  assert.equal(wildlifeMod.animals.length, 0, "거점 복귀 후 짐승 정리");
});


check("NPC 메뉴 세계관 감사: 마차는 역참만, 직업별 메뉴 게이트·이름", () => {
  const npcMenusData = JSON.parse(readFileSync(
    new URL("../data/npc-menus.json", import.meta.url), "utf8"));
  assert.deepEqual(coreNpcMenus.validateNpcMenus(npcMenusData), [],
    "npc-menus.json 검증");
  assert.deepEqual(npcMenusMod.menuGates(), npcMenusData.gates,
    "메뉴 게이트 데이터 패리티 (fetch/내장 폴백)");
  for (const [id, npcInfo] of [
    ["station_carriage", { name: "무림맹 제자", job: "martial", role: "martial" }],
    ["station_carriage", { name: "역참지기", job: "station_keeper", role: "commoner" }],
    ["treat", { name: "주민", job: "resident", role: "commoner" }],
    ["duel", { name: "주민", job: "resident", role: "commoner" }],
    ["sect_founding", { name: "정보상", job: "informant", role: "sapa" }],
  ]) assert.equal(npcMenusMod.menuAllowed(id, npcInfo),
    coreNpcMenus.menuAllowed(id, npcInfo, npcMenusData.gates),
    `게이트 패리티 ${id}`);
  loadLocation("kaifeng", "travel");
  S.started = true; S.menuOpen = false; S.duel = null; S.accusation = null;
  const menuLabelsFor = (n) => {
    for (const m of S.npcs)
      if (m !== n && m.active && m.pos.distanceTo(n.pos) < 4) m.pos.x += 25;
    S.player.pos.set(n.pos.x + 1.2, n.pos.y, n.pos.z);
    S.player.downed = false;
    tryInteract();
    const labels = elements.get("menuBtns").children.map((b) => b.textContent);
    S.menuOpen = false;
    const overlay = elements.get("menuOverlay");
    if (overlay) overlay.style.display = "none";
    return labels;
  };
  // 무림맹 제자(ally_master/무인)에게는 마차·말 메뉴가 없어야 한다
  const ally = S.npcs.find((n) => n.active && !n.dead &&
    (n.job === "ally_master" || /무림맹/.test(n.name)));
  assert.ok(ally, `개봉 무림맹 NPC ${ally && ally.name}`);
  const allyLabels = menuLabelsFor(ally);
  assert.ok(!allyLabels.some((l) => l.includes("마차")),
    `무림맹 제자 메뉴에 마차 없음: ${allyLabels.join(" | ")}`);
  assert.ok(!allyLabels.some((l) => l.includes("말 구매")),
    "무림맹 제자 메뉴에 말 구매 없음");
  // 역참지기에게는 마차 메뉴가 있어야 한다
  const keeper = S.npcs.find((n) => n.active && !n.dead &&
    n.job === "station_keeper");
  assert.ok(keeper, "개봉 역참지기");
  const keeperLabels = menuLabelsFor(keeper);
  assert.ok(keeperLabels.some((l) => l.includes("역참 마차")),
    `역참지기 메뉴에 마차: ${keeperLabels.join(" | ")}`);
  // 주민에게는 상점·비무·치료 메뉴가 없어야 한다
  const resident = S.npcs.find((n) => n.active && !n.dead &&
    n.job === "resident" && n.role === "commoner");
  assert.ok(resident, "개봉 주민");
  const resLabels = menuLabelsFor(resident);
  for (const banned of ["마차", "물건 사고팔기", "비무 신청", "치료받기", "검 벼리기"])
    assert.ok(!resLabels.some((l) => l.includes(banned)),
      `주민 메뉴에 ${banned} 없음: ${resLabels.join(" | ")}`);
  // 간판 이름: 현대어 연락처가 레이아웃에 없어야 한다
  const layout = hubLayoutOf("kaifeng");
  assert.ok(!layout.elements.some((e) => (e.sign || "").includes("연락처")),
    "연락처 간판 없음 (연락당으로 교체)");
  assert.ok(layout.elements.some((e) => e.sign === "하오문 연락당"),
    "하오문 연락당 간판");
  loadLocation("hangzhou", "travel");
});

check("사파·마교 지정 스승: 고수 본인 전수·신용/대가/원한·서열/공헌·안내", () => {
  // 코어/게임 패리티: 스승 표·자격·비용이 같은 규칙이다
  assert.deepEqual(martialMod.SAPA_MASTER_TEACHERS, coreMartial.SAPA_MASTER_TEACHERS,
    "사파 고수 스승 표 패리티");
  const arts = martialMod.martialArtDefs();
  const king = arts.find((a) => a.id === "poison_master_king");
  const cheonma = arts.find((a) => a.id === "cheonma_qigong");
  for (const [art, ctx] of [
    [king, { sectId: "poison_master", rank: 2, credit: 39,
      learned: { poison_master_bone: { xp: 0 } }, via: "teacher" }],
    [cheonma, { sectId: "magyo", rank: 2, contribution: 90, magyoRank: 24,
      learned: { hyeolma_art: { xp: 0 } }, via: "teacher" }],
  ]) assert.deepEqual(martialMod.learnEligibility(art, ctx),
    coreMartial.learnEligibility(art, ctx), `자격 패리티 ${art.id}`);
  assert.equal(martialMod.teachCost(king, "sapa", false, 1, { ownSect: true, credit: 60 }),
    coreMartial.teachCost(king, "sapa", false, 1, { ownSect: true, credit: 60 }),
    "사파 전수비 패리티");

  // 독왕 제자: 성도에 구양독 본인이 서 있고, 지부장은 문하 무공을 못 가르친다
  weatherMod.forceWeather("clear", 0.5, 100000);
  assert.equal(mainMod.startNewGame("origin_poison_disciple"), true);
  S.player.armed = true; S.player.downed = false; S.ledger = [];
  const guyangdok = npc("poison_master_npc");
  assert.ok(guyangdok && guyangdok.name === "독왕 구양독" && guyangdok.active,
    "구양독 본인 스폰");
  assert.ok(martialMod.teacherArtsHere(guyangdok)
    .some((a) => a.id === "poison_master_king"), "구양독이 상승 전수");
  const ally = npc("cd_ally_master");
  assert.ok(ally && !martialMod.teacherArtsHere(ally)
    .some((a) => a.id === "sapa_poison_palm"), "지부장은 독왕 문하 전수 불가");
  const guide = martialMod.teacherMenuOptions(ally).map((o) => o.label);
  assert.ok(guide.some((l) => l.includes("만독귀종") && l.includes("독왕 구양독")),
    `지정 스승 안내: ${guide.join("|")}`);
  // 신용 문턱: 39면 자격 없음, 40이면 전수 메뉴가 열린다
  S.affiliation.contribution = 90;
  S.martial.learned.poison_master_bone = { xp: 0, source: "teacher" };
  S.player.credit = 39; S.player.gold = 1000;
  delete S.inventory.spirit_herb;
  let labels = martialMod.teacherMenuOptions(guyangdok).map((o) => o.label);
  assert.ok(labels.some((l) => l.includes("만독귀종") && l.includes("자격 없음")),
    `신용 부족 자격 없음: ${labels.join("|")}`);
  S.player.credit = 40;
  let opt = martialMod.teacherMenuOptions(guyangdok)
    .find((o) => o.label.includes("만독귀종 전수받기"));
  assert.ok(opt && opt.label.includes("영약초×1"), `물건 대가 표시: ${opt?.label}`);
  opt.fn(); // 영약초가 없으면 전수되지 않는다
  assert.ok(!martialMod.learnedEntry("poison_master_king"), "대가 없이는 전수 불가");
  S.inventory.spirit_herb = 1;
  const goldBefore = S.player.gold;
  opt = martialMod.teacherMenuOptions(guyangdok)
    .find((o) => o.label.includes("만독귀종 전수받기"));
  opt.fn();
  assert.ok(martialMod.learnedEntry("poison_master_king"), "대가 치르고 전수");
  assert.equal(S.inventory.spirit_herb, undefined, "영약초 소모");
  assert.ok(S.player.gold < goldBefore, "사파 전수비는 돈이 든다");
  // 스승 원한 게이트: 원한이 있으면 중급 지도/전수 자격이 막힌다
  delete S.martial.learned.poison_master_king;
  S.ledger.push({ subject: "poison_master_npc", target: "player",
    kind: "grudge", amount: 15, reason: "하네스", settled: false });
  labels = martialMod.teacherMenuOptions(guyangdok).map((o) => o.label);
  assert.ok(labels.some((l) => l.includes("만독귀종") && l.includes("자격 없음")),
    "스승 원한이면 전수 거부");
  S.ledger = [];

  // 마교: 혈마공은 혈마당주만, 서열 17위 이상+공헌 30, 돈은 들지 않는다
  assert.equal(mainMod.startNewGame("origin_magyo"), true);
  S.player.armed = true; S.player.downed = false;
  const bloodhall = npc("magyo_rank_bloodhall");
  const supervisor = npc("magyo_hq_npc2");
  assert.ok(bloodhall && supervisor, "본산 서열 NPC");
  assert.ok(martialMod.teacherArtsHere(bloodhall)
    .some((a) => a.id === "hyeolma_art"), "혈마당주가 혈마공 전수");
  assert.ok(!martialMod.teacherArtsHere(supervisor)
    .some((a) => a.id === "hyeolma_art"), "감독은 혈마공 전수 불가");
  const magyoGuide = martialMod.teacherMenuOptions(supervisor).map((o) => o.label);
  assert.ok(magyoGuide.some((l) => l.includes("혈마공") && l.includes("혈마당주")),
    `마교 지정 스승 안내: ${magyoGuide.join("|")}`);
  S.affiliation.contribution = 30; S.player.gold = 500;
  magyoMod.magyoState().playerRank = 24;
  labels = martialMod.teacherMenuOptions(bloodhall).map((o) => o.label);
  assert.ok(labels.some((l) => l.includes("혈마공") && l.includes("자격 없음")),
    `서열 부족 자격 없음: ${labels.join("|")}`);
  magyoMod.magyoState().playerRank = 17;
  opt = martialMod.teacherMenuOptions(bloodhall)
    .find((o) => o.label.includes("혈마공 전수받기"));
  assert.ok(opt && opt.label.includes("돈 없음"), `마교 전수 표시: ${opt?.label}`);
  opt.fn();
  assert.ok(martialMod.learnedEntry("hyeolma_art"), "서열·공헌으로 혈마공 전수");
  assert.equal(S.player.gold, 500, "마교 자기 교 전수는 돈이 들지 않는다");
  // 분타에서는 대표 무공 전수 대신 본산 지정 스승 안내가 닿는다
  S.frontline = null;
  loadLocation("magyo_outpost", "travel");
  const outpostDisciple = npc("magyo_outpost_disciple");
  assert.ok(outpostDisciple && !martialMod.teacherArtsHere(outpostDisciple)
    .some((a) => a.id === "cheonma_qigong"), "분타 교도는 천마신공 전수 불가");
  const outpostGuide = martialMod.teacherMenuOptions(outpostDisciple)
    .map((o) => o.label);
  assert.ok(outpostGuide.some((l) => l.includes("천마신공") && l.includes("마교 호법")),
    `분타 안내: ${outpostGuide.join("|")}`);
  // 나머지 고수 본인도 각 거점에 서서 자기 문하 무공을 전수한다
  for (const [hub, npcId, artId] of [
    ["suzhou", "dart_master_npc", "dart_master_rain"],
    ["heukdo", "black_master_npc", "black_master_night"],
    ["surochae", "river_master_npc", "river_master_dragon"],
    ["inn_village", "sapa_master_npc", "master_nameless_art"],
  ]) {
    loadLocation(hub, "travel");
    const master = npc(npcId);
    assert.ok(master && master.active && !master.dead, `${hub} 스승 본인 스폰`);
    assert.ok(martialMod.teacherArtsHere(master).some((a) => a.id === artId),
      `${hub} 스승 상승 전수 목록`);
  }
  loadLocation("hangzhou", "travel");
});

check("테스트 진입: ?test=1 파라미터 파싱·기본 진입·세이브 보호", () => {
  assert.equal(mainMod.parseTestParams(""), null, "파라미터 없으면 일반 시작");
  assert.equal(mainMod.parseTestParams("?origin=origin_magyo"), null,
    "test=1 없으면 시작 화면 유지");
  const def = mainMod.parseTestParams("?test=1");
  assert.equal(def.origin, "origin_nangin_hangzhou", "기본 캐릭터는 항주 낭인");
  assert.equal(def.hub, null);
  const full = mainMod.parseTestParams(
    "?test=1&origin=origin_magyo&hub=magyo_hq&x=0&z=67&yaw=90&time=18:30&weather=rain&freeze=1");
  assert.deepEqual(full, { origin: "origin_magyo", hub: "magyo_hq", x: 0, z: 67,
    yawDeg: 90, gameMin: 18 * 60 + 30, weather: "rain", freeze: true });
  assert.equal(mainMod.parseTestParams("?test=1&weather=없는날씨").weather, null,
    "모르는 날씨는 자동 날씨로");
  assert.equal(mainMod.parseTestParams("?test=1&time=7.5").gameMin, 450);
  // 실제 진입: 시작 화면 없이 장면에 서고, 세이브는 쓰지 않는다
  const store = new Map();
  const fakeStorage = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k) };
  assert.equal(mainMod.startTestEntry(full), true);
  assert.equal(S.started, true);
  assert.equal(S.locationId, "magyo_hq");
  assert.equal(S.player.pos.z, 67);
  assert.equal(S.gameMin, 18 * 60 + 30);
  assert.equal(S.timeScale, 0, "freeze는 시간 정지");
  assert.equal(elements.get("startOverlay").style.display, "none",
    "시작 화면이 닫혀 있다");
  assert.equal(saveMod.saveGame(fakeStorage), false, "테스트 모드는 세이브를 쓰지 않는다");
  assert.equal(store.size, 0, "기존 세이브를 덮지 않는다");
  // 정리: 일반 상태로 되돌린다
  S.testMode = false; S.timeScale = 6;
  weatherMod.forceWeather("clear", 0.5, 100000);
  S.faction = "nangin"; S.player.standing = 15; S.gameMin = 600;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  loadLocation("hangzhou", "travel");
});



check("개방 분타 레이아웃: 길목·마당·사당 로딩·지정 스승·허락", () => {
  const layout = hubLayoutOf("gaebang");
  assert.ok(layout, "개방 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.equal(hubArrivalRadius("gaebang"), 106);
  loadLocation("gaebang", "travel");
  assert.equal(S.locationId, "gaebang");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const [id, name] of [["gaebang_npc1", "개방 방주"],
      ["gaebang_npc2", "개방 거지"], ["gaebang_npc3", "정보원 거지"]]) {
    const n = S.npcs.find((m) => m.id === id);
    assert.ok(n && n.name === name, `지정 스승 ${name} 스폰`);
  }
  assert.ok(S.npcs.some((n) => n.job === "guard"), "문지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  // 외인 낭인은 마당 허락을 문지기에게 받아야 한다
  S.faction = "nangin"; S.player.standing = 15; S.sectVisits = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  const guard = S.npcs.find((n) => n.id === "gaebang_guard1");
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("gaebang")).length > 0,
    "문지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("gaebang"),
    "quest", guard.name).granted, true, "낭인 손님 허락");
  loadLocation("hangzhou", "travel");
});

check("녹림 산채 레이아웃: 길목·관문·마당·후채 로딩·지정 스승·신용 허락", () => {
  const layout = hubLayoutOf("nokrim");
  assert.ok(layout, "녹림 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.deepEqual(layout.travelPoint, { x: 0, z: 86.8 });
  assert.deepEqual(layout.spawnPoints.start, { x: 0, z: -11.2 });
  assert.equal(hubArrivalRadius("nokrim"), 106);
  loadLocation("nokrim", "travel");
  assert.equal(S.locationId, "nokrim");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const [id, name] of [["nokrim_npc1", "녹림 채주"],
      ["nokrim_npc2", "산채 졸개"], ["nokrim_npc3", "망보기"]]) {
    const n = S.npcs.find((m) => m.id === id);
    assert.ok(n && n.name === name, `지정 스승 ${name} 스폰`);
  }
  assert.ok(S.npcs.some((n) => n.job === "guard"), "관문지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  const guard = S.npcs.find((n) => n.id === "nokrim_guard1");
  // 정파는 신용이 통행증: 낮으면 관문에서 막히고, 서면 손님으로 들인다
  S.faction = "jeongpa"; S.player.standing = 15; S.player.credit = 5;
  S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("nokrim")).length > 0,
    "관문지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("nokrim"),
    "quest", guard.name).granted, false, "정파 신용 부족은 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("nokrim"),
    "quest", guard.name).granted, true, "정파 신용이 서면 손님 허락");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});

check("흑도 뒷골목 레이아웃: 홍등 골목·어귀·마당·안쪽 로딩·지정 스승·신용 허락", () => {
  const layout = hubLayoutOf("heukdo");
  assert.ok(layout, "흑도 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.deepEqual(layout.travelPoint, { x: 0, z: 86.8 });
  assert.deepEqual(layout.spawnPoints.start, { x: -25.2, z: 0 });
  assert.equal(hubArrivalRadius("heukdo"), 106);
  loadLocation("heukdo", "travel");
  assert.equal(S.locationId, "heukdo");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const [id, name] of [["heukdo_npc1", "흑도 왈패"],
      ["heukdo_npc2", "도박장 문지기"], ["heukdo_npc3", "암시장 상인"],
      ["black_master_npc", "흑도 거두 마삼도"]]) {
    const n = S.npcs.find((m) => m.id === id);
    assert.ok(n && n.name === name, `지정 스승 ${name} 스폰`);
  }
  assert.ok(S.npcs.some((n) => n.job === "guard"), "골목지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "gambling_host"), "도박장 주인 스폰");
  const guard = S.npcs.find((n) => n.id === "heukdo_guard1");
  // 정파는 신용이 통행증: 낮으면 어귀에서 막히고, 서면 손님으로 들인다
  S.faction = "jeongpa"; S.player.standing = 15; S.player.credit = 5;
  S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("heukdo")).length > 0,
    "골목지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("heukdo"),
    "quest", guard.name).granted, false, "정파 신용 부족은 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("heukdo"),
    "quest", guard.name).granted, true, "정파 신용이 서면 손님 허락");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});

check("금기 무공 대가: 몸 흔적·목격 평판/원한/소문/은원·쿨다운·본거지 면제", () => {
  loadLocation("hangzhou", "travel");
  S.started = true; S.faction = "nangin"; S.wilderness = null;
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.sectGrudges = {}; S.factionGrudges = {}; S.ledger = []; S.revenge = null;
  S.player.standing = 50; S.player.credit = 40; S.player.heat = 0;
  S.player.disguised = false; S.player.downed = false;
  martialMod.resetMartial();
  // 흡정마공 습득: 몸 흔적이 남는다
  martialMod.applyMartialGain("fortune_absorb_art", 0, "fortune", "fortune");
  const entry = martialMod.learnedEntry("fortune_absorb_art");
  assert.ok(entry && entry.tabooTrace > 0, `습득 흔적 ${entry?.tabooTrace}`);
  assert.equal(entry.tabooKind, "demon");
  // 무인 목격자 앞에서 실전 사용: 평판·정파 원한·주목도·소문·은원
  const witness = S.npcs.find((n) => n.role === "martial" && n.active && !n.dead);
  assert.ok(witness, "무인 목격자");
  witness.memories = [];
  S.player.pos.set(witness.pos.x + 2, witness.pos.y, witness.pos.z);
  const standing0 = S.player.standing;
  assert.equal(martialMod.checkTabooExposure("combat"), true, "금기 목격");
  assert.ok(S.player.standing < standing0, "평판 하락");
  assert.ok((S.factionGrudges.jeongpa || 0) > 0, "정파 원한");
  assert.ok(S.player.heat > 0, "관아 주목도");
  assert.ok(witness.memories.length > 0, "목격자 소문 기억");
  assert.ok(S.ledger.some((e) => e.kind === "grudge" &&
    e.reason.includes("흡정마공")), "은원 장부 기록");
  assert.equal(entry.tabooSeen, 1);
  // 하루 쿨다운 안에서는 같은 무공 목격 대가를 다시 치르지 않는다
  assert.equal(martialMod.checkTabooExposure("combat"), false, "목격 쿨다운");
  // 흔적이 선명하면 무인 대사가 알아본다
  entry.tabooTrace = 80;
  const line = systemsMod.npcLine(witness);
  assert.ok(line.includes("마기"), `흔적 대사: ${line}`);
  // 세이브 왕복에도 흔적·목격 기록이 남는다
  const cleaned = martialMod.sanitizeMartial(
    JSON.parse(JSON.stringify(S.martial)),
    martialMod.martialArtDefs().map((a) => a.id));
  assert.equal(cleaned.learned.fortune_absorb_art.tabooTrace, 80);
  assert.equal(cleaned.learned.fortune_absorb_art.tabooSeen, 1);
  martialMod.resetMartial();
  S.ledger = []; S.factionGrudges = {}; S.player.heat = 0;
  loadLocation("hangzhou", "travel");
});

check("수로채 나루터 레이아웃: 마을·관문·마당·안채 로딩·지정 스승·배편·신용 허락", () => {
  const layout = hubLayoutOf("surochae");
  assert.ok(layout, "수로채 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.deepEqual(layout.travelPoint, { x: -11.2, z: 86.8 });
  assert.deepEqual(layout.spawnPoints.start, { x: -11.2, z: 0 });
  assert.equal(hubArrivalRadius("surochae"), 106);
  loadLocation("surochae", "travel");
  assert.equal(S.locationId, "surochae");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const [id, name] of [["surochae_npc1", "수로채 두목"],
      ["surochae_npc2", "뱃사공"], ["surochae_npc3", "짐꾼"],
      ["river_master_npc", "수적 두목 강표"]]) {
    const n = S.npcs.find((m) => m.id === id);
    assert.ok(n && n.name === name, `지정 스승 ${name} 스폰`);
  }
  assert.ok(S.npcs.some((n) => n.job === "guard"), "관문지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  // 배편: 공개 마을 부두 뱃사공에게 메뉴가 열린다 (허락 없이 승선)
  const ferry = S.npcs.find((n) => n.id === "surochae_ferryman");
  assert.ok(ferry && ferry.job === "boatman", "공개 부두 뱃사공 스폰");
  assert.ok(riverMod.portBoatmanMenuOptions(ferry).length > 0, "배편 메뉴");
  const guard = S.npcs.find((n) => n.id === "surochae_guard1");
  // 정파는 신용이 통행증: 낮으면 관문에서 막히고, 서면 손님으로 들인다
  S.faction = "jeongpa"; S.player.standing = 15; S.player.credit = 5;
  S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("surochae")).length > 0,
    "관문지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("surochae"),
    "quest", guard.name).granted, false, "정파 신용 부족은 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("surochae"),
    "quest", guard.name).granted, true, "정파 신용이 서면 손님 허락");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});


check("남만 레이아웃: 장터·길목·마당·제단 로딩·기존 NPC·신용 허락", () => {
  const layout = hubLayoutOf("nanman");
  assert.ok(layout, "남만 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.deepEqual(layout.travelPoint, { x: 0, z: 86.8 });
  assert.equal(hubArrivalRadius("nanman"), 106);
  loadLocation("nanman", "travel");
  assert.equal(S.locationId, "nanman");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const name of ["남만 전사", "고독 술사", "길잡이"])
    assert.ok(S.npcs.some((n) => n.name === name), `기존 NPC ${name} 스폰`);
  assert.ok(S.npcs.some((n) => n.job === "guard"), "문지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "pharmacist"), "약방 주인 스폰");
  const guard = S.npcs.find((n) => n.id === "nanman_guard1");
  // 진영 소속자는 신용이 통행증: 낮으면 길목에서 막히고, 서면 손님으로 들인다
  S.faction = "jeongpa"; S.player.standing = 15; S.player.credit = 5;
  S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("nanman")).length > 0,
    "문지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("nanman"),
    "quest", guard.name).granted, false, "정파 신용 부족은 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("nanman"),
    "quest", guard.name).granted, true, "정파 신용이 서면 손님 허락");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});

check("북해빙궁 레이아웃: 장터·길목·마당·안쪽 로딩·기존 NPC·신용 허락", () => {
  const layout = hubLayoutOf("bukhae");
  assert.ok(layout, "북해빙궁 레이아웃 (fetch/내장 폴백)");
  assert.deepEqual(layout.bounds, { minX: -78.4, maxX: 78.4, minZ: -92.4, maxZ: 92.4 });
  assert.deepEqual(layout.travelPoint, { x: 0, z: 86.8 });
  assert.equal(hubArrivalRadius("bukhae"), 106);
  loadLocation("bukhae", "travel");
  assert.equal(S.locationId, "bukhae");
  assert.ok(S.npcs.length >= 40, `NPC ${S.npcs.length}명`);
  for (const name of ["빙궁 제자", "빙궁 문지기", "설원 사냥꾼"])
    assert.ok(S.npcs.some((n) => n.name === name), `기존 NPC ${name} 스폰`);
  assert.ok(S.npcs.some((n) => n.job === "guard"), "문지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "station_keeper"), "역참지기 스폰");
  assert.ok(S.npcs.some((n) => n.job === "pharmacist"), "약방 주인 스폰");
  const guard = S.npcs.find((n) => n.id === "bukhae_guard1");
  S.faction = "jeongpa"; S.player.standing = 15; S.player.credit = 5;
  S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  assert.ok(sectAccessMod.gateMenuOptions(guard, locationById("bukhae")).length > 0,
    "문지기 허락 메뉴");
  assert.equal(sectAccessMod.requestSectPermit(locationById("bukhae"),
    "quest", guard.name).granted, false, "정파 신용 부족은 거부");
  S.player.credit = 40;
  assert.equal(sectAccessMod.requestSectPermit(locationById("bukhae"),
    "quest", guard.name).granted, true, "정파 신용이 서면 손님 허락");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});

check("실내 활동: 탁자 앉아 식사·침상 취침·주루 손님 자리", () => {
  // 코어/게임 패리티
  const probe = { sign: "설원객잔", facility: "inn", x: -22.4, z: 64.4,
    w: 18.2, d: 11.2, rotationY: 0 };
  assert.deepEqual(indoorMod.indoorSeats(probe), coreIndoor.indoorSeats(probe));
  assert.deepEqual(indoorMod.indoorBed(probe), coreIndoor.indoorBed(probe));
  assert.deepEqual(indoorMod.INDOOR_PRICES, { ...coreIndoor.INDOOR_PRICES });
  assert.deepEqual(
    indoorMod.sleepDecision(20 * 60, { facility: "inn", roomActive: true }),
    coreIndoor.sleepDecision(20 * 60, { facility: "inn", roomActive: true }));

  loadLocation("bukhae", "travel");
  S.faction = "nangin"; S.wilderness = null; S.duel = null; S.revenge = null;
  // 주루 손님: 여가/밤놀이/휴식 앵커 중 실내 탁자 자리가 있다
  const guestAnchors = S.npcs.flatMap((n) =>
    Object.values(n.schedule?.anchors || {}).filter((a) => a.seat));
  assert.ok(guestAnchors.length >= 5,
    `손님 자리 앵커 ${guestAnchors.length}개`);
  assert.ok(guestAnchors.every((a) =>
    ["inn", "restaurant", "tea", "gisaeng"].includes(a.seat.facility)),
    "손님 자리는 객잔·주루·다루·기루 탁자");

  // 탁자 앉아 식사: 낮, 주인 근무 중
  const inn = S.openBuildings.find((b) => b.facility === "inn");
  assert.ok(inn, "객잔 열린 건물");
  const seatHit = indoorMod.nearestIndoorSeat(S.openBuildings,
    indoorMod.indoorSeats(inn)[0].x, indoorMod.indoorSeats(inn)[0].z);
  assert.ok(seatHit, "객잔 탁자 자리");
  S.gameMin = 3 * 1440 + 12 * 60;
  S.player.gold = 100; S.player.hp = 50; S.player.downed = false;
  S.horse.mounted = false;
  S.player.pos.set(seatHit.spot.x, 0, seatHit.spot.z);
  tryInteract();
  clickMenuOption("앉아 식사 주문");
  assert.equal(S.player.gold, 85, "식사 15냥");
  assert.ok(S.player.hp > 50, "식사 체력 회복");
  assert.equal(S.gameMin, 3 * 1440 + 12 * 60 + 30, "앉아 먹는 30분 경과");
  assert.ok(Math.abs(S.player.pos.x - seatHit.spot.x) < 0.01, "자리에 앉음");

  // 침상 취침: 객실 없으면 거부, 빌리면 아침 7시 기상
  const bedHit = indoorMod.nearestIndoorBed(S.openBuildings,
    indoorMod.indoorBed(inn).x, indoorMod.indoorBed(inn).z);
  assert.ok(bedHit, "객잔 침상 자리");
  S.gameMin = 3 * 1440 + 20 * 60;
  S.innRoom = null; S.player.hp = 40;
  S.player.pos.set(bedHit.spot.x, 0, bedHit.spot.z);
  tryInteract();
  clickMenuOption("침상에서 잔다");
  assert.equal(S.gameMin, 3 * 1440 + 20 * 60, "객실 없으면 못 잔다");
  S.innRoom = { hubId: "bukhae", untilGameMin: S.gameMin + 720 };
  tryInteract();
  clickMenuOption("침상에서 잔다");
  assert.equal(S.gameMin, 4 * 1440 + 7 * 60, "아침 7시 기상");
  assert.ok(S.player.hp >= S.player.maxHp, "취침 후 체력 가득");
  S.innRoom = null;
  loadLocation("hangzhou", "travel");
});


check("징수·세외 객원 무공: 통행 패·흥정·빙공/고독 전수·세이브", () => {
  const def = levyMod.levyByHub("nokrim");
  const probeCtx = { faction: "jeongpa", sectId: null, credit: 60,
    standing: 40, gold: 500, sectGrudge: 0, gameMin: 10000,
    record: levyMod.emptyLevyRecord() };
  assert.deepEqual(levyMod.levyQuote(def, probeCtx),
    coreLevy.levyQuote(coreLevy.levyByHub("nokrim"), probeCtx));
  assert.deepEqual(levyMod.levyNegotiation(def, probeCtx),
    coreLevy.levyNegotiation(coreLevy.levyByHub("nokrim"), probeCtx));

  loadLocation("nokrim", "travel");
  S.faction = "jeongpa"; S.wilderness = null; S.duel = null; S.revenge = null;
  S.gameMin = 5 * 1440 + 12 * 60;
  S.player.gold = 500; S.player.credit = 60; S.player.standing = 40;
  S.player.downed = false; S.horse.mounted = false;
  S.levies = {}; S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  talkTo("nokrim_toll", "통행료 흥정하기");
  assert.ok(S.levies.nokrim.quoteGold > 0, "흥정값 확정");
  const goldBefore = S.player.gold, creditBefore = S.player.credit;
  talkTo("nokrim_toll", "산길 통행 패");
  assert.ok(S.player.gold < goldBefore, "통행료 납부");
  assert.equal(S.player.credit, creditBefore + 1, "납부 신용 +1");
  assert.ok(S.levies.nokrim.paidUntilGameMin > S.gameMin, "통행 패 기록");
  assert.ok(S.sectVisits.nokrim.expiresAtGameMin > S.gameMin, "외곽 출입 허락 연동");
  const saved = saveMod.collectSaveData();
  assert.deepEqual(saved.levies, S.levies, "징수 기록 세이브 포함");
  assert.equal(saveMod.validateGameSave(saved).ok, true);
  assert.equal(coreSave.validateGameSave(saved).ok, true);

  // 빙공: 허락받은 손님으로 마당 스승에게 객원 전수
  loadLocation("bukhae", "travel");
  S.player.gold = 1000; S.player.credit = 80;
  S.martial = { learned: {}, focus: null, teacherCd: {}, permissions: [] };
  S.sectVisits = { bukhae: sectAccessMod.makePermit("bukhae", "teaching", S.gameMin) };
  talkTo("bukhae_host", "무공 전수 청하기");
  clickMenuOption("한빙심법 전수 허락 청하기");
  assert.ok(S.martial.permissions.includes("bukhae_hanbing_qigong"));
  talkTo("bukhae_host", "무공 전수 청하기");
  clickMenuOption("한빙심법 전수받기");
  assert.ok(S.martial.learned.bukhae_hanbing_qigong, "빙공 습득");
  assert.equal(S.martial.learned.bukhae_hanbing_qigong.permission, true);

  // 고독: 같은 객원 경로, 독공 흔적이 남는다
  loadLocation("nanman", "travel");
  S.player.gold = 1000; S.player.credit = 80;
  S.sectVisits = { nanman: sectAccessMod.makePermit("nanman", "teaching", S.gameMin) };
  talkTo("nanman_poisoner", "무공 전수 청하기");
  clickMenuOption("고독길들이기 전수 허락 청하기");
  talkTo("nanman_poisoner", "무공 전수 청하기");
  clickMenuOption("고독길들이기 전수받기");
  assert.ok(S.martial.learned.nanman_godok_intro, "고독 습득");
  assert.ok(S.martial.learned.nanman_godok_intro.tabooTrace > 0, "독공 흔적");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});


check("금기 정화·토벌대·조직 금고: 메뉴·소집·장부·세이브", () => {
  // 코어/게임 패리티
  const entries = [{ artId: "x", kind: "poison", trace: 80, seen: 3,
    severity: 3, seenAgeDays: 0 }];
  const pctx = { faction: "nangin", credit: 20, standing: 15, gameMin: 10000 };
  assert.deepEqual(tabooMod.purificationQuote(entries, "pharmacist", pctx),
    coreTaboo.purificationQuote(entries, "pharmacist", pctx));
  const pursuitCtx = { jeongpaGrudge: 60, totalSeen: 3, maxTrace: 60,
    heat: 40, standing: 0 };
  assert.equal(tabooMod.tabooPursuitScore(pursuitCtx),
    coreTaboo.tabooPursuitScore(pursuitCtx));
  assert.deepEqual(tabooMod.pursuitProfile(3), coreTaboo.pursuitProfile(3));
  const orgDef = orgVaultMod.orgVaultByHub("nokrim");
  const accessCtx = { sectId: "nokrim", faction: "sapa", credit: 60,
    contribution: 100, sectGrudge: 0 };
  assert.deepEqual(orgVaultMod.orgAccess(orgDef, accessCtx),
    coreOrgVault.orgAccess(coreOrgVault.orgVaultByHub("nokrim"), accessCtx));
  const recA = orgVaultMod.emptyOrgVault(orgDef, 0);
  const recB = coreOrgVault.emptyOrgVault(coreOrgVault.orgVaultByHub("nokrim"), 0);
  assert.deepEqual(
    orgVaultMod.settleOrgVault(orgDef, recA, 3 * 1440, { silk_bolt: 60 }),
    coreOrgVault.settleOrgVault(coreOrgVault.orgVaultByHub("nokrim"), recB,
      3 * 1440, { silk_bolt: 60 }));
  assert.deepEqual(recA, recB, "조직 금고 정산 패리티");

  // 정화: 약방 메뉴에서 흔적만 줄고 목격 횟수는 남는다.
  loadLocation("hangzhou", "travel");
  S.faction = "nangin"; S.wilderness = null; S.duel = null; S.revenge = null;
  S.gameMin = 6 * 1440 + 12 * 60;
  S.player.gold = 1000; S.player.credit = 20; S.player.standing = 15;
  S.player.heat = 40; S.player.downed = false; S.horse.mounted = false;
  S.factionGrudges = { jeongpa: 60 }; S.sectGrudges = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.martial = { learned: { nanman_godok_intro: { xp: 100,
    tabooTrace: 80, tabooKind: "poison", tabooSeen: 3,
    tabooSeenAt: S.gameMin - 1440 } }, focus: "nanman_godok_intro",
    teacherCd: {}, permissions: [] };
  S.tabooPurification = tabooMod.emptyPurification();
  S.tabooPursuit = tabooMod.emptyTabooPursuit();
  tabooMod.noteTabooWitness();
  assert.ok(S.tabooPursuit.dueGameMin > S.gameMin + 1440, "토벌대 지연 소집");
  const pharmacist = S.npcs.find((n) => n.job === "pharmacist");
  assert.ok(pharmacist, "항주 약방 주인");
  const goldBeforePurify = S.player.gold, timeBeforePurify = S.gameMin;
  talkTo(pharmacist.id, "금기 흔적 정화");
  assert.ok(S.martial.learned.nanman_godok_intro.tabooTrace < 80, "흔적 정화");
  assert.equal(S.martial.learned.nanman_godok_intro.tabooSeen, 3, "목격 기록 유지");
  assert.ok(S.player.gold < goldBeforePurify, "정화 비용");
  assert.equal(S.gameMin, timeBeforePurify + 360, "해독 6시간");
  assert.ok(S.tabooPurification.cooldownUntilGameMin > S.gameMin, "정화 쿨다운");

  // 속죄: 무림맹 창구에서 원한과 소집을 푼다.
  const ally = S.npcs.find((n) => n.job === "ally_master");
  assert.ok(ally, "항주 무림맹 창구");
  const grudgeBefore = S.factionGrudges.jeongpa;
  talkTo(ally.id, "금기 사용 속죄하기");
  assert.ok(S.factionGrudges.jeongpa < grudgeBefore, "속죄로 원한 감소");
  assert.equal(S.tabooPursuit.dueGameMin, null, "속죄로 소집 해제");
  assert.ok(S.tabooPursuit.lastAtonedAtGameMin !== null);

  // 토벌대 도래와 격퇴 해결.
  S.factionGrudges = { jeongpa: 90 }; S.player.heat = 60;
  S.player.standing = -10;
  S.martial.learned.nanman_godok_intro.tabooTrace = 85;
  S.tabooPursuit = tabooMod.emptyTabooPursuit();
  S.tabooPursuit.dueGameMin = S.gameMin;
  S.player.pos.set(0, 0, 25.2);
  tabooMod.updateTabooAftermath(1);
  const pursuit = S.npcs.filter((n) => n.isTabooPursuit && n.active);
  assert.ok(pursuit.length >= 2, `토벌대 스폰 ${pursuit.length}명`);
  assert.ok(pursuit.every((n) => n.job === "orthodox_pursuit"));
  const grudgeBeforeRepel = S.factionGrudges.jeongpa;
  for (const n of pursuit) { n.downed = true; n.hostileT = 0; }
  tabooMod.updateTabooAftermath(1);
  assert.equal(S.tabooPursuit.repelledCount, 1, "격퇴 기록");
  assert.ok(S.factionGrudges.jeongpa > grudgeBeforeRepel, "격퇴하면 원한 상승");
  for (const n of pursuit) n.active = false;

  // 조직 금고: 징수금이 쌓이고, 장물 처분·입출금이 장부에 남는다.
  loadLocation("nokrim", "travel");
  S.faction = "jeongpa"; S.gameMin = 7 * 1440 + 12 * 60;
  S.player.gold = 800; S.player.credit = 60; S.player.standing = 40;
  S.player.downed = false; S.horse.mounted = false;
  S.levies = {}; S.sectVisits = {}; S.sectGrudges = {}; S.factionGrudges = {};
  S.orgVaults = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  const vaultBeforeLevy = orgVaultMod.orgRecord(orgDef).gold;
  talkTo("nokrim_toll", "산길 통행 패");
  assert.ok(orgVaultMod.orgRecord(orgDef).gold > vaultBeforeLevy,
    "통행료가 조직 금고로 들어간다");
  assert.ok(orgVaultMod.orgRecord(orgDef).totalLevy > 0);
  S.faction = "sapa";
  S.affiliation = { originId: null, sectId: "nokrim", contribution: 100,
    joinedAtGameMin: S.gameMin, former: [] };
  S.inventory = { silk_bolt: 1, dried_ration: 1 };
  const fence = npc("nokrim_fence");
  const stockBefore = orgVaultMod.orgRecord(orgDef).stock.silk_bolt || 0;
  assert.equal(economyMod.sellToShop(fence, "silk_bolt"), true, "장물 처분");
  assert.equal(orgVaultMod.orgRecord(orgDef).stock.silk_bolt, stockBefore + 1,
    "처분한 장물이 조직 재고로");
  assert.ok(orgVaultMod.orgRecord(orgDef).ledger
    .some((e) => e.kind === "fence_sell"), "장물 장부 기록");
  const vaultBeforeDeposit = orgVaultMod.orgRecord(orgDef).gold;
  talkTo("nokrim_warehouse", "조직 금고에 50냥 입금");
  assert.equal(orgVaultMod.orgRecord(orgDef).gold, vaultBeforeDeposit + 50);
  talkTo("nokrim_warehouse", "조직 금고에서 20냥 출금");
  assert.equal(orgVaultMod.orgRecord(orgDef).gold, vaultBeforeDeposit + 30);
  talkTo("nokrim_warehouse", "소지품을 장물 창고에 입고");
  clickMenuOption("건량 1점 입고");
  assert.ok(orgVaultMod.orgRecord(orgDef).stock.dried_ration >= 1, "장물 입고");
  talkTo("nokrim_warehouse", "장물 창고에서 출고");
  clickMenuOption("비단 한 필 1점 출고");
  assert.ok((S.inventory.silk_bolt || 0) >= 1, "장물 출고");

  // 조직 의뢰 보상: 수락 예약 → 포기 반환, 부족분은 빚으로 청구한다.
  assert.deepEqual(
    levyMod.npcLevyScenePlan(levyMod.levyByHub("nokrim"), S.gameMin, S.questSeed),
    coreLevy.npcLevyScenePlan(coreLevy.levyByHub("nokrim"), S.gameMin, S.questSeed),
    "NPC 징수 계획 패리티");
  const orgRec = orgVaultMod.orgRecord(orgDef);
  orgRec.gold = 500; orgRec.rewardDebt = 0;
  const orgOffers = quests.questDefsHere(S.gameMin)
    .filter((d) => d.orgHubId === "nokrim" && !S.cityQuests[d.id]);
  assert.ok(orgOffers.length > 0, "녹림 조직 의뢰 제안");
  const orgOffer = orgOffers[0];
  const vaultBeforeAccept = orgRec.gold;
  assert.equal(quests.acceptCityQuest(orgOffer.id), true);
  const orgProg = S.cityQuests[orgOffer.id];
  assert.equal(orgProg.orgReservedGold, Math.min(vaultBeforeAccept,
    orgOffer.reward.gold || 0), "수락 때 금고 보상 예약");
  assert.equal(orgRec.gold, vaultBeforeAccept - orgProg.orgReservedGold);
  assert.equal(quests.abandonCityQuest(orgOffer.id), true);
  assert.equal(orgRec.gold, vaultBeforeAccept, "포기하면 예약 반환");
  const debtSettle = orgVaultMod.settleOrgQuestRewardFor(
    { ...orgOffer, reward: { gold: orgRec.gold + 37 } },
    { orgReservedGold: 0, orgReservedItems: [], orgMissingItems: [] },
    orgRec.gold + 37);
  assert.equal(debtSettle.debtGold, 37, "금고 부족분은 조직 빚");
  orgRec.gold += 50;
  const playerGoldBeforeClaim = S.player.gold;
  talkTo("nokrim_warehouse", "의뢰 보상 빚");
  assert.equal(S.player.gold, playerGoldBeforeClaim + 37, "보상 빚 청구 지급");
  assert.equal(orgRec.rewardDebt, 0);

  // 표행·행상 징수 장면: 스폰 → 협상 → 금고 입금/기간 기록.
  loadLocation("hangzhou", "travel");
  levyMod.updateLevyScenes(0.1);
  loadLocation("nokrim", "travel");
  orgRec.lastNpcLevyPeriod = -1;
  let sceneMin = S.gameMin, scenePlan = null;
  for (let i = 0; i < 160 && !scenePlan; i++) {
    sceneMin = 8 * 1440 + 8 * 60 + i * 30;
    scenePlan = levyMod.npcLevyScenePlan(levyMod.levyByHub("nokrim"),
      sceneMin, S.questSeed);
  }
  assert.ok(scenePlan, "징수 장면 구간 존재");
  S.gameMin = sceneMin;
  const collector = npc("nokrim_toll");
  S.player.pos.set(collector.pos.x, collector.pos.y, collector.pos.z + 6);
  levyMod.updateLevyScenes(0.1);
  const scene = levyMod.levySceneState();
  assert.ok(scene && scene.members.length >= 2 && scene.cart, "징수 무리·수레 스폰");
  const vaultBeforeScene = orgRec.gold, npcLevyBefore = orgRec.npcLevyCount;
  scene.phase = "negotiating"; scene.timer = 0;
  levyMod.updateLevyScenes(0.1);
  assert.equal(orgRec.lastNpcLevyPeriod, scenePlan.period, "징수 구간 기록");
  if (scene.decision.paidGold > 0) {
    assert.equal(orgRec.gold, vaultBeforeScene + scene.decision.paidGold,
      "NPC 징수금이 조직 금고로");
    assert.equal(orgRec.npcLevyCount, npcLevyBefore + 1);
  }
  assert.ok(["proceeding", "leaving"].includes(scene.phase), "장면 결과 뒤 이동");

  const saved = saveMod.collectSaveData();
  assert.deepEqual(saved.orgVaults, S.orgVaults, "조직 금고 세이브 포함");
  assert.deepEqual(saved.tabooPursuit, S.tabooPursuit, "토벌대 세이브 포함");
  assert.equal(saveMod.validateGameSave(saved).ok, true);
  assert.equal(coreSave.validateGameSave(saved).ok, true);
  const oldSave = JSON.parse(JSON.stringify(saved));
  delete oldSave.orgVaults; delete oldSave.tabooPurification;
  delete oldSave.tabooPursuit;
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.orgVaults, {}, "구버전은 빈 조직 장부");
  assert.equal(S.tabooPursuit.count, 0, "구버전은 빈 토벌 기록");
  S.faction = "nangin"; S.player.credit = 20;
  loadLocation("hangzhou", "travel");
});

check("개방 정보망: 소속/지위 차등·조기 소식·쿨다운·의뢰 도달·세이브", () => {
  // 코어/게임 패리티: 접근 등급·문구 파생·쿨다운·정리·수수료·길값
  for (const [ctx, provider] of [
    [{ sectId: null, contribution: 0, credit: 20 }, "gaebang"],
    [{ sectId: null, contribution: 0, credit: 45 }, "informant"],
    [{ sectId: "gaebang", contribution: 10, credit: 18 }, "gaebang"],
    [{ sectId: "gaebang", contribution: 200, credit: 18 }, "gaebang"],
    [{ sectId: "gaebang", contribution: 200, credit: 18 }, "informant"],
  ]) assert.deepEqual(infoMod.infoAccess(ctx, provider),
    coreInfo.infoAccess(ctx, provider), `접근 패리티 ${provider}`);
  const snap = coreInfo.emptyInfoSnapshot(10000);
  snap.bounty = { amount: 180, tier: 2, posterLine: "현상수배 180냥",
    hunterDueGameMin: 11440 };
  snap.worldNews = [{ id: "hn1", text: "녹림이 표행을 털었다", severity: 2,
    createdGameMin: 9000, arriveGameMin: 11000, hubName: "태행산", read: false }];
  const memAccess = coreInfo.infoAccess(
    { sectId: "gaebang", contribution: 90, credit: 18 }, "gaebang");
  for (const topic of coreInfo.INFO_TOPICS)
    assert.deepEqual(infoMod.buildInfoLines(topic, snap, memAccess),
      coreInfo.buildInfoLines(topic, snap, memAccess), `문구 패리티 ${topic}`);
  assert.deepEqual(infoMod.sanitizeInfoNetwork({ lastByTopic: { world: 5 },
    heardCount: 2 }), coreInfo.sanitizeInfoNetwork(
    { lastByTopic: { world: 5 }, heardCount: 2 }), "정리 패리티");
  assert.equal(infoMod.bountyBackdealFeeRate(1),
    coreInfo.bountyBackdealFeeRate(1), "수수료 패리티");
  const beggarInfo = { id: "b", name: "개방 거지", job: "beggar",
    role: "beggar", x: 0, z: 0 };
  assert.equal(directionsMod.directionCost(beggarInfo, 1),
    coreDirections.directionCost(beggarInfo, 1), "길값 패리티");

  // 개방 출신 시작: 핵심제자면 거지 소식이 무료고 먼 의뢰까지 닿는다
  weatherMod.forceWeather("clear", 0.5, 100000);
  assert.equal(mainMod.startNewGame("origin_gaebang"), true);
  S.affiliation.contribution = 90; // 핵심제자
  S.infoNetwork = null;
  S.player.gold = 50;
  S.worldNews = [{ id: "early1", text: "녹림이 개봉행 표행을 털었다",
    severity: 2, createdGameMin: S.gameMin - 100,
    arriveGameMin: S.gameMin + 1000, hubName: "개봉", read: false }];
  const access = infoMod.playerInfoAccess("gaebang");
  assert.equal(access.price, 0, "핵심제자 무료");
  const leads = infoMod.infoSnapshot(access).questLeads;
  assert.ok(leads.length > 0, "의뢰 소식 재료 존재");
  assert.ok(leads.some((l) => l.distMeters > 900),
    `외인 도달 밖 거점 의뢰까지 닿음: ${leads.map((l) => `${l.hubName}${l.distMeters}m`).join(",")}`);
  assert.equal(directionsMod.directionCostForPlayer(beggarInfo), 0,
    "핵심제자 길값 무료");
  // 실제 메뉴: 거지 → 주제 → 소식 줄 목록 (취소 버튼 상시)
  const beggar = npc("gaebang_npc2");
  assert.ok(beggar, "개방 분타 거지 스폰");
  for (const m of S.npcs)
    if (m !== beggar && m.active && m.pos.distanceTo(beggar.pos) < 4) m.pos.x += 25;
  S.player.pos.set(beggar.pos.x + 1.2, beggar.pos.y, beggar.pos.z);
  S.player.downed = false;
  tryInteract();
  let labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes("개방 정보망 소식") &&
    l.includes("무료")), `정보망 메뉴: ${labels.join(" | ")}`);
  assert.ok(elements.get("menuCloseBtn").textContent.includes("취소"),
    "고정 취소 버튼");
  clickMenuOption("개방 정보망 소식");
  labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes("먼 거점·전선 소식")),
    `주제 목록: ${labels.join(" | ")}`);
  clickMenuOption("먼 거점·전선 소식");
  labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes("녹림이 개봉행 표행을 털었다") &&
    l.includes("아직 객잔에는 안 퍼진")), `조기 소식: ${labels.join(" | ")}`);
  assert.equal(S.player.gold, 50, "무료라 금화 불변");
  assert.equal(S.worldNews[0].read, true, "들은 길 소식 읽음 처리");
  assert.equal(infoMod.infoNetworkState().heardCount, 1);
  const again = infoMod.hearInfo(beggar, "world");
  assert.equal(again.ok, false, "같은 주제 쿨다운 차단");
  assert.ok(again.cooldownLeftMin > 0);
  // 현상금 뒷거래 수수료 면제 라벨
  S.bounty = { ...crimeMod.emptyBounty(), amount: 100,
    postedAtGameMin: S.gameMin, hunterDueGameMin: S.gameMin + 1440 };
  assert.equal(crimeMod.bountyBackdealFeeRate(), 0);
  assert.ok(crimeMod.crimeMenuOptions(beggar)
    .some((o) => o.label.includes("수수료 면제")), "뒷거래 면제 표시");
  // 비소속 정보상: 정가 10냥, 조기 소식 없음, 쿨다운 12시간
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  S.player.credit = 20; S.player.gold = 50; S.infoNetwork = null;
  S.worldNews = [{ id: "early2", text: "아직 안 닿은 소식", severity: 2,
    createdGameMin: S.gameMin - 100, arriveGameMin: S.gameMin + 1000,
    hubName: "개봉", read: false }];
  const informant = { name: "하오문 정보상", job: "informant", role: "sapa" };
  const heard = infoMod.hearInfo(informant, "world");
  assert.equal(heard.ok, true);
  assert.equal(S.player.gold, 40, "정보상 정가 10냥");
  assert.ok(!heard.lines.some((l) => l.includes("아직 안 닿은 소식")),
    "외인은 조기 소식 없음");
  assert.equal(S.worldNews[0].read, false);
  assert.equal(crimeMod.bountyBackdealFeeRate(), 0.1, "외인 수수료 10%");
  // 세이브 왕복 + 구버전(infoNetwork 없음) 호환
  const saved = saveMod.collectSaveData();
  assert.deepEqual(saved.infoNetwork, S.infoNetwork, "정보망 세이브 포함");
  assert.equal(saveMod.validateGameSave(saved).ok, true);
  assert.equal(coreSave.validateGameSave(saved).ok, true);
  const oldSave = JSON.parse(JSON.stringify(saved));
  delete oldSave.infoNetwork;
  saveMod.applySaveData(oldSave);
  assert.deepEqual(S.infoNetwork, { lastByTopic: {}, heardCount: 0 },
    "구버전은 빈 쿨다운");
  saveMod.applySaveData(saved);
  assert.deepEqual(S.infoNetwork, saved.infoNetwork, "세이브 왕복 복원");
  S.bounty = null; S.worldNews = []; S.infoNetwork = null;
  loadLocation("hangzhou", "travel");
});

check("건물 외피 반투명·장서각 절도·초식·NPC 무공 성장 실제 경로", () => {
  weatherMod.forceWeather("clear", 0.5, 100000);
  S.gameMin = 600; S.started = true; S.wilderness = null;
  S.faction = "nangin"; S.sectVisits = {};
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  martialMod.resetMartial(); economyMod.resetInventory();
  loadLocation("huashan", "travel");
  Object.assign(S.player, { gold: 100, standing: 15, credit: 20, heat: 0,
    disguised: false, downed: false, armed: true, injuryT: 0, drunkUntil: 0 });
  S.debt = 0; S.sectGrudges = {};

  // 건물 안: 벽·지붕·문·창문(shell)만 반투명, 가구·소품·NPC는 불투명 유지
  const library = S.openBuildings.find((b) => b.sign === "장서각");
  assert.ok(library?.group, "화산 장서각 열린 건물");
  library.group.visible = true;
  const buildingMeshes = [];
  library.group.traverse((o) => { if (o.isMesh) buildingMeshes.push(o); });
  const shell = buildingMeshes.filter((m) =>
    occluderMod.occluderKind(m) === "shell");
  const interior = buildingMeshes.filter((m) =>
    occluderMod.occluderKind(m) === "interior");
  const props = buildingMeshes.filter((m) =>
    occluderMod.occluderKind(m) === "never");
  assert.ok(shell.length > 5 && interior.length > 0 && props.length > 0,
    `외피/가구/소품 분류 ${shell.length}/${interior.length}/${props.length}`);
  const indoorNpc = S.npcs.find((n) => n.role === "commoner" && n.mesh?.group);
  assert.ok(indoorNpc, "실내 NPC 표본");
  indoorNpc.pos.set(library.x, library.baseY + 0.24, library.z);
  indoorNpc.mesh.group.position.copy(indoorNpc.pos);
  indoorNpc.mesh.group.visible = true;
  const npcMeshes = [];
  indoorNpc.mesh.group.traverse((o) => { if (o.isMesh) npcMeshes.push(o); });
  assert.ok(npcMeshes.length > 0, "NPC 메시 존재");
  const materialState = (m) => [m.material, m.material?.opacity,
    m.material?.transparent];
  const beforeGhost = new Map([...buildingMeshes, ...npcMeshes]
    .map((m) => [m, materialState(m)]));
  ghostOccluderGroup(shell[0]);
  assert.ok(shell.every((m) => m.material.transparent &&
    m.material.opacity < 0.2), "건물 외피만 반투명");
  for (const m of [...interior, ...props, ...npcMeshes])
    assert.deepEqual(materialState(m), beforeGhost.get(m),
      "실내 가구·소품·NPC 재질 불변");
  restoreOccluders();
  for (const m of shell)
    assert.deepEqual(materialState(m).slice(1),
      beforeGhost.get(m).slice(1), "외피 불투명도 복원");

  // 장서각 절도: 외인은 입문 비급을 훔치고, 중급은 하위 단계가 없어 막힌다
  const libraryArts = martialMod.libraryArts(
    martialMod.martialArtDefs(), "huashan", "archive");
  const [introArt, midArt] = libraryArts;
  assert.ok(introArt && midArt, "장서각 입문/중급 비급 목록");
  for (const n of S.npcs) {
    n.active = true; n.dead = false; n.downed = false;
    n.hostileT = 0; n.fleeT = 0; n.memories = [];
    n.pos.set(library.x + 300, library.baseY, library.z + 300);
  }
  const witnesses = S.npcs.filter((n) => n.role === "martial" &&
    !/장서각|장경각|비급각|서고/.test(n.name || "")).slice(0, 2);
  assert.equal(witnesses.length, 2, "절도 목격자 표본");
  witnesses.forEach((n, i) => {
    n.disposition = 20;
    n.pos.set(library.x + 8 + i * 2, library.baseY + 0.24, library.z);
  });
  S.player.pos.set(library.x, library.baseY + 0.24, library.z);
  const libraryInfo = martialMod.currentLibraryBuilding();
  assert.deepEqual([libraryInfo?.building.sign, libraryInfo?.kind,
    libraryInfo?.sectId], ["장서각", "archive", "huashan"]);
  tryInteract();
  let labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes(`${introArt.name} 비급 훔치기`)),
    `외인 절도 메뉴: ${labels.join(" | ")}`);
  assert.ok(labels.some((l) => l.includes(midArt.name) &&
    l.includes("하위 단계 먼저")), "중급 비급 하위 단계 차단");
  assert.ok(elements.get("menuCloseBtn").textContent.includes("취소"),
    "장서 메뉴 취소 버튼");
  const standingBeforeSteal = S.player.standing;
  clickMenuOption(`${introArt.name} 비급 훔치기`);
  assert.equal(S.inventory[introArt.manualItem], 1, "훔친 비급 소지");
  const libraryKey = martialMod.libraryCooldownKey("huashan", "장서각");
  assert.ok(S.martial.libraryCd[libraryKey] > S.gameMin + 6 * 1440,
    "서가 보충 쿨다운 기록");
  assert.ok(S.sectGrudges.huashan >= 14, "발각 시 문파 원한");
  assert.equal(S.debt, 50, "절도 빚 기록");
  assert.ok(S.player.standing < standingBeforeSteal, "발각 시 평판 하락");
  assert.equal(useInventoryItem(introArt.manualItem), true, "훔친 비급 읽기");
  assert.equal(martialMod.learnedEntry(introArt.id)?.stolen, true,
    "훔쳐 배운 무공 기록");
  tryInteract();
  labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes(introArt.name) &&
    l.includes("서가 보충 중")), "쿨다운 중 재절도 메뉴 표시");
  clickMenuOption("서가 보충 중");
  assert.equal(S.inventory[introArt.manualItem], undefined,
    "쿨다운 중 비급을 다시 얻지 못한다");

  // 정식 자격이 생기면 장서각에서 공짜로 배우지 않고 지정 스승으로 안내된다
  S.faction = "jeongpa";
  S.affiliation = { originId: "origin_huashan", sectId: "huashan",
    contribution: 999, joinedAtGameMin: 0, former: [] };
  martialMod.setFocus(introArt.id);
  const introXpBeforeRead = martialMod.learnedEntry(introArt.id).xp;
  tryInteract();
  labels = elements.get("menuBtns").children.map((b) => b.textContent);
  assert.ok(labels.some((l) => l.includes("정식 열람")), "소속원 정식 열람");
  assert.ok(labels.some((l) => l.includes(midArt.name) &&
    l.includes("지정 스승 전수 필요")), "정식 자격 중급은 스승 전수");
  clickMenuOption("정식 열람");
  assert.ok(martialMod.learnedEntry(introArt.id).xp > introXpBeforeRead,
    "정식 열람 숙련 상승");
  tryInteract();
  clickMenuOption("지정 스승 전수 필요");
  assert.ok(!martialMod.learnedEntry(midArt.id),
    "장서각에서 중급 무공을 공짜로 배우지 않는다");

  // 초식: 대인 적중·무대상 무소모·비무장 방어/경공·독암기·광역 스플래시
  S.faction = "nangin";
  S.affiliation = { originId: null, sectId: null, contribution: 0,
    joinedAtGameMin: null, former: [] };
  loadLocation("hangzhou", "travel");
  S.gameMin = 600;
  S.martial = martialMod.sanitizeMartial({
    learned: { cheongpung_sword: { xp: 80 }, jaha_qigong: { xp: 80 },
      biyeon_lightness: { xp: 80 } },
    active: ["cheongpung_sword", "jaha_qigong", "biyeon_lightness"],
    focus: "cheongpung_sword", teacherCd: {}, permissions: [], libraryCd: {},
  }, martialMod.martialArtDefs());
  martialMod.refreshMartialStats();
  Object.assign(S.player, { hp: S.player.maxHp, energy: 100, maxEnergy: 100,
    armed: true, attackCd: 0, techniqueCd: 0, guardT: 0, guardFactor: 1,
    dashT: 0, dashSpeedFactor: 1, downed: false, injuryT: 0, drunkUntil: 0,
    weaponBuffUntil: 0, yaw: 0 });
  S.player.pos.set(0, 0, 25.2);
  for (const n of S.npcs) {
    n.active = true; n.dead = false; n.downed = false;
    n.hostileT = 0; n.fleeT = 0; n.surrendered = false;
    n.pos.set(500, 0, 500);
  }
  const target = S.npcs.find((n) => n.job === "wanted") || S.npcs[0];
  martialMod.ensureNpcMartialGrowth(target);
  target.pos.set(0, 0, 27.2); target.hp = target.maxHp = 240;
  let plan = martialMod.currentTechniquePlan(true);
  assert.equal(plan.direction, "duel", "수련 지정 대인 초식 선택");
  const targetHpBefore = target.hp;
  const swordXpBefore = martialMod.learnedEntry("cheongpung_sword").xp;
  assert.equal(actionsMod.tryTechnique(0, 1), true, "대인 초식 실행");
  assert.equal(S.player.energy, 100 - plan.cost, "초식 내공 소모");
  assert.ok(S.player.techniqueCd > 0 && target.hp < targetHpBefore,
    "초식 쿨다운과 피해");
  assert.ok(martialMod.learnedEntry("cheongpung_sword").xp > swordXpBefore,
    "초식 사용 수련");
  Object.assign(S.player, { energy: 100, attackCd: 0, techniqueCd: 0 });
  target.pos.set(0, 0, 45);
  assert.equal(actionsMod.tryTechnique(0, 1), false, "대상 없는 공격형 초식");
  assert.equal(S.player.energy, 100, "무대상 초식은 내공 무소모");
  martialMod.setFocus("jaha_qigong");
  S.player.armed = false;
  plan = martialMod.currentTechniquePlan(false);
  assert.equal(plan.direction, "defense", "비무장 방어 초식 선택");
  assert.equal(actionsMod.tryTechnique(0, 1), true, "방어 초식 실행");
  assert.ok(S.player.guardT > 0 && S.player.guardFactor < 1,
    "방어 초식 가드");
  martialMod.setFocus("biyeon_lightness");
  Object.assign(S.player, { energy: 100, attackCd: 0, techniqueCd: 0,
    guardT: 0, guardFactor: 1, dashT: 0 });
  assert.equal(actionsMod.tryTechnique(1, 0), true, "경공 초식 실행");
  assert.ok(S.player.dashT > 0 && S.player.dashSpeedFactor > 1,
    "경공 초식 대시 강화");
  S.martial = martialMod.sanitizeMartial({
    learned: { jianghu_meteor_dart: { xp: 80 },
      jianghu_bagua_palm: { xp: 80 }, jaha_qigong: { xp: 80 } },
    active: ["jianghu_meteor_dart", "jianghu_bagua_palm", "jaha_qigong"],
    focus: "jianghu_meteor_dart", teacherCd: {}, permissions: [],
    libraryCd: {},
  }, martialMod.martialArtDefs());
  martialMod.refreshMartialStats();
  Object.assign(S.player, { hp: S.player.maxHp, energy: 100, armed: true,
    attackCd: 0, techniqueCd: 0, dashT: 0, dashSpeedFactor: 1, yaw: 0 });
  S.player.pos.set(0, 0, 25.2);
  target.pos.set(0, 0, 31.2); target.hp = target.maxHp = 240;
  target.poisonT = 0; target.poisonDps = 0; target.hostileT = 0;
  target.fleeT = 0;
  assert.equal(actionsMod.tryTechnique(0, 1), true, "독암기 초식 실행");
  assert.ok(target.poisonT > 0 && target.poisonDps > 0, "독암기 중독");
  const poisonTBefore = target.poisonT, poisonHpBefore = target.hp;
  step(0.5);
  assert.ok(target.poisonT < poisonTBefore && target.hp < poisonHpBefore,
    "중독 지속 피해 진행");
  martialMod.setFocus("jianghu_bagua_palm");
  Object.assign(S.player, { energy: 100, attackCd: 0, techniqueCd: 0, yaw: 0 });
  S.player.pos.set(0, 0, 25.2);
  const splashTarget = S.npcs.find((n) => n !== target && n.role === "martial");
  assert.ok(splashTarget, "광역 스플래시 표본");
  target.pos.set(0, 0, 27.2); target.hp = target.maxHp = 240;
  target.poisonT = 0; target.poisonDps = 0;
  splashTarget.pos.set(0.8, 0, 27.4);
  splashTarget.hp = splashTarget.maxHp = 240;
  splashTarget.active = true; splashTarget.dead = false;
  splashTarget.downed = false;
  assert.equal(actionsMod.tryTechnique(0, 1), true, "광역 초식 실행");
  assert.ok(target.hp < 240 && splashTarget.hp < 240 &&
    splashTarget.hp >= 1, "광역 주 대상과 스플래시 피해");

  // NPC 성장: 등급·시간 경과·전투 성장·전투 수치·세이브 왕복(중복 체력 없음)
  const masterNpc = npc("hz_ally_master");
  const martialNpc = S.npcs.find((n) => n.job === "patrol");
  const commonNpc = S.npcs.find((n) => n.job === "merchant" &&
    n.role === "commoner");
  assert.ok(masterNpc && martialNpc && commonNpc, "NPC 성장 등급 표본");
  const masterGrowth = martialMod.ensureNpcMartialGrowth(masterNpc);
  const martialGrowth = martialMod.ensureNpcMartialGrowth(martialNpc);
  const commonGrowth = martialMod.ensureNpcMartialGrowth(commonNpc);
  assert.deepEqual([masterGrowth.tier, martialGrowth.tier, commonGrowth.tier],
    ["master", "martial", "common"]);
  assert.ok(masterGrowth.label && martialGrowth.label && !commonGrowth.label,
    "무인·고수만 경지 표시");
  assert.equal(martialNpc.maxHp,
    martialGrowth.baseMaxHp + martialGrowth.hpBonus, "성장 체력 반영");
  const npcXpBefore = martialGrowth.xp;
  S.gameMin += 30 * 1440;
  const grown = martialMod.ensureNpcMartialGrowth(martialNpc);
  assert.ok(grown.xp > npcXpBefore && grown.xp <= grown.profile.capXp,
    "시간 경과 NPC 성장과 상한");
  const combatStats = martialMod.npcCombatStats(martialNpc, 3, 10);
  assert.ok(combatStats.speed > 3 && combatStats.damage > 10 &&
    combatStats.cooldownFactor < 1, "성장 전투 수치 반영");
  assert.ok(grown.xp < grown.profile.capXp, "전투 성장 여유");
  const combatXpBefore = grown.xp;
  assert.ok(martialMod.gainNpcCombatGrowth(martialNpc, 1).xp >
    combatXpBefore, "전투 경험 NPC 성장");
  const saved = saveMod.collectSaveData();
  assert.equal(saved.npcPersist[martialNpc.id].martial.xp,
    martialMod.ensureNpcMartialGrowth(martialNpc).xp, "NPC 성장 세이브 기록");
  assert.equal(saveMod.validateGameSave(saved).ok, true);
  assert.equal(coreSave.validateGameSave(saved).ok, true);
  const savedNpcXp = saved.npcPersist[martialNpc.id].martial.xp;
  saveMod.applySaveData(saved);
  loadLocation("hangzhou", "travel");
  const restoredNpc = npc(martialNpc.id);
  const restoredGrowth = martialMod.ensureNpcMartialGrowth(restoredNpc);
  assert.ok(restoredGrowth.xp >= savedNpcXp - 0.001,
    "세이브 후 NPC 성장 유지");
  assert.equal(restoredNpc.maxHp,
    restoredGrowth.baseMaxHp + restoredGrowth.hpBonus,
    "재로드 체력 보너스 중복 없음");
  S.gameMin = 600;
  loadLocation("hangzhou", "travel");
});


check("조직 전력·장물 출처·은원 의뢰·강제 파문 실제 경로", () => {
  weatherMod.forceWeather("clear", 0.5, 100000);
  // 코어/게임 패리티: 조직 전력·출처·규율·은원 의뢰 생성
  const orgDef = orgVaultMod.orgVaultByHub("nokrim");
  const prices = { silk_bolt: 60, animal_hide: 22, wine_bottle: 12, rope: 10 };
  const recA = orgVaultMod.emptyOrgVault(orgDef, 0);
  const recB = coreOrgVault.emptyOrgVault(coreOrgVault.orgVaultByHub("nokrim"), 0);
  assert.deepEqual(orgVaultMod.orgStrength(orgDef, recA, prices, 0),
    coreOrgVault.orgStrength(coreOrgVault.orgVaultByHub("nokrim"), recB, prices, 0),
    "조직 전력 패리티");
  assert.equal(orgVaultMod.orgStrength(orgDef, recA, prices, 0).tier, "sound");
  assert.deepEqual(orgVaultMod.orgProvenanceSummary(recA, 0),
    coreOrgVault.orgProvenanceSummary(recB, 0), "장물 출처 패리티");
  const brokenVault = { nokrim: { gold: 100, stock: { silk_bolt: 2 },
    stockLots: "깨짐", ledger: [] } };
  assert.deepEqual(orgVaultMod.sanitizeOrgVaults(brokenVault, ["silk_bolt"], 0),
    coreOrgVault.sanitizeOrgVaults(brokenVault, ["silk_bolt"], 0),
    "깨진 stockLots 복구 패리티");
  const huashan = sectsMod.sectDefById("huashan");
  const badCtx = { standing: -50, credit: 40, sectGrudge: 40,
    factionGrudge: 20, tabooTrace: 60, tabooSeen: 3, heat: 50 };
  const member = { ...sectsMod.emptyAffiliation(), sectId: "huashan",
    contribution: 10 };
  assert.deepEqual(sectsMod.disciplinePressure(member, huashan, badCtx),
    coreSects.disciplinePressure(
      { ...coreSects.emptyAffiliation(), sectId: "huashan", contribution: 10 },
      huashan, badCtx), "규율 압력 패리티");
  const ledgerCtx = { seed: 7, gameMin: 600, playerId: "player",
    hubId: "hangzhou", hubName: "항주",
    npcs: [{ id: "hz_grocer", name: "잡화점 주인", job: "merchant",
      role: "commoner", zoneKind: "market", active: true },
      { id: "hz_waiter", name: "점소이", job: "waiter",
        role: "commoner", zoneKind: "market", active: true }],
    ledger: [{ subjectId: "player", targetId: "hz_grocer",
      kind: "gratitude", amount: 15, reason: "빚을 갚아 줌", settled: false }],
    cooldownUntil: {}, activeLedgerKeys: [] };
  assert.deepEqual(quests.generateLedgerQuestOffers(ledgerCtx),
    coreQuests.generateLedgerQuestOffers(ledgerCtx), "은원 의뢰 생성 패리티");

  // 은원 의뢰 실제 메뉴: 수락 라벨 정산 표시 → 단계 진행 → 장부 종결·쿨다운
  loadLocation("hangzhou", "travel");
  S.started = true; S.wilderness = null; S.duel = null; S.revenge = null;
  S.gameMin = 12 * 60; S.faction = "nangin";
  S.affiliation = sectsMod.emptyAffiliation();
  S.cityQuests = {}; S.questCooldowns = {};
  S.ledger = [{ subject: "player", target: "hz_grocer", kind: "gratitude",
    amount: 15, reason: "빚을 갚아 줌", settled: false }];
  const ledgerOffer = quests.questsOfferedBy("hz_grocer")
    .find((d) => d.ledger?.kind === "gratitude_call");
  assert.ok(ledgerOffer, "은혜 갚기 의뢰 제안");
  talkTo("hz_grocer", "은혜 갚기");
  const acceptLabels = elements.get("menuBtns").children
    .map((b) => b.textContent);
  assert.ok(acceptLabels.some((l) => l.includes("은혜 정산 15")),
    `수락 라벨 정산 표시: ${acceptLabels.join(" | ")}`);
  clickMenuOption("수락한다");
  assert.ok(S.cityQuests[ledgerOffer.id], "은원 의뢰 수락");
  quests.questEvent("collect", ledgerOffer.stages[0].target);
  quests.questEvent("talk", ledgerOffer.stages[1].target);
  assert.equal(S.cityQuests[ledgerOffer.id].state, "done", "은원 의뢰 완료");
  assert.equal(S.ledger[0].settled, true, "원본 은혜 장부 종결");
  assert.ok(S.questCooldowns[`${ledgerOffer.templateId}@hangzhou`] > S.gameMin,
    "은원 의뢰 쿨다운");
  assert.ok(!quests.questsOfferedBy("hz_grocer")
    .some((d) => d.ledger), "종결 뒤 같은 장부 재제안 없음");

  // 조직 전력·출처 실제 거래: 장물 매각 lot와 장부 요약 표시
  loadLocation("nokrim", "travel");
  S.gameMin = 9 * 1440 + 12 * 60; S.faction = "sapa";
  S.affiliation = { ...sectsMod.emptyAffiliation(), sectId: "nokrim",
    contribution: 100, joinedAtGameMin: S.gameMin };
  S.orgVaults = {}; S.inventory = { jade_token: 1 };
  S.player.gold = 500; S.player.credit = 60; S.player.downed = false;
  const orgRec = orgVaultMod.orgRecord(orgDef);
  const strengthBefore = orgVaultMod.orgStrengthHere(orgDef);
  assert.equal(strengthBefore.tier, "sound", "개시 조직 전력 건실");
  assert.equal(economyMod.sellToShop(npc("nokrim_fence"), "jade_token"), true,
    "뜨거운 장물 매각");
  const prov = orgVaultMod.orgProvenanceSummary(orgRec, S.gameMin);
  assert.equal(prov.bySource.player_sell, 1, "매각 출처 lot 기록");
  assert.ok(prov.hot >= 1, "갓 판 장물은 뜨겁다");
  assert.equal(orgRec.stockLots.reduce((sum, l) => sum + l.count, 0),
    orgVaultMod.orgStockCount(orgRec), "lot 합계=재고 총량");
  talkTo("nokrim_warehouse", "장물 장부 열람");
  assert.ok(elements.get("toast").textContent.includes("조직 전력"),
    `장부 전력 표시: ${elements.get("toast").textContent}`);
  const savedOrg = saveMod.collectSaveData();
  assert.deepEqual(savedOrg.orgVaults, S.orgVaults, "출처 lot 세이브 포함");
  assert.equal(saveMod.validateGameSave(savedOrg).ok, true);
  assert.equal(coreSave.validateGameSave(savedOrg).ok, true);
  assert.deepEqual(saveMod.validateGameSave(savedOrg),
    coreSave.validateGameSave(savedOrg), "stockLots 검증 패리티");

  // 강제 파문 실제 경로: 최후통첩 → 유예 만료 → sim 점검에서 파문
  loadLocation("hangzhou", "travel");
  S.gameMin = 10 * 1440 + 12 * 60; S.faction = "jeongpa";
  S.affiliation = { ...sectsMod.emptyAffiliation(), sectId: "huashan",
    contribution: 10, joinedAtGameMin: 0 };
  S.player.standing = -50; S.player.credit = 40; S.player.heat = 50;
  S.player.downed = false; S.horse.mounted = false;
  S.sectGrudges = { huashan: 40 }; S.factionGrudges = { jeongpa: 20 };
  S.martial = { learned: { x: { xp: 100, tabooTrace: 60, tabooSeen: 3 } },
    focus: null, teacherCd: {}, permissions: [], active: [] };
  assert.equal(sectsMod.checkSectDiscipline({ force: true }), "final",
    "악행 누적 최후통첩");
  assert.equal(S.affiliation.sectId, "huashan", "첫 점검에서 바로 파문하지 않음");
  assert.ok(sectsMod.affiliationLine().includes("파문 심사 중"),
    `소속 줄 경고: ${sectsMod.affiliationLine()}`);
  S.gameMin += sectsMod.DISCIPLINE_GRACE_MIN + 120;
  step(1 / 30); // sim 주기 점검(updateSectDiscipline) 실제 호출
  assert.equal(S.affiliation.sectId, null, "유예 만료 강제 파문");
  assert.equal(S.faction, "nangin", "파문 뒤 낭인");
  assert.equal(S.affiliation.former.at(-1)?.reason, "expel");
  const savedDisc = saveMod.collectSaveData();
  assert.equal(saveMod.validateGameSave(savedDisc).ok, true);
  assert.equal(coreSave.validateGameSave(savedDisc).ok, true);
  S.ledger = []; S.cityQuests = {}; S.questCooldowns = {};
  S.sectGrudges = {}; S.factionGrudges = {}; S.player.heat = 0;
  S.player.standing = 15; S.faction = "nangin";
  S.affiliation = sectsMod.emptyAffiliation();
  S.gameMin = 600;
  loadLocation("hangzhou", "travel");
});


check("지면 깜빡임·퀘스트 스폰: 겹친 표면 분리, 경사로 아래 진입 차단, 평지 스폰", () => {
  // 깊이 정밀도: near가 너무 작으면 먼 겹침 표면이 번갈아 이긴다
  assert.ok(sceneMod.camera.near >= 0.3, `camera near ${sceneMod.camera.near}`);
  // 길 층 분리: 겹치는 길은 다른 층, 안 겹치는 길은 같은 층 재사용
  const layers = hubLayoutMod.roadSurfaceLayers([
    { x: 0, z: 0, w: 100, d: 10 }, { x: 0, z: 0, w: 10, d: 100 },
    { x: 80, z: 80, w: 10, d: 10 }]);
  assert.notEqual(layers[0], layers[1], "교차로는 층 분리");
  assert.equal(layers[2], 0, "안 겹치면 층 재사용");

  loadLocation("shaolin", "travel");
  S.started = true; S.wilderness = null; S.gameMin = 12 * 60;
  const meshes = [];
  M.chunkGroup.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const ground = meshes.find((m) => m.userData.groundPlane);
  assert.ok(ground?.material.polygonOffset, "지면 polygonOffset");
  // 산길 슬래브가 거친 비탈보다 확실히 위에 있다 (윗면 동일 = 깜빡임)
  const rough = meshes.find((m) => m.userData.rampSurface === "rough" &&
    Math.abs(m.position.z - 40.6) < 0.1);
  const path = meshes.find((m) => m.userData.rampSurface === "path" &&
    Math.abs(m.position.z - 40.6) < 0.1);
  assert.ok(rough && path, "소림사 경사로 표본");
  assert.ok(path.position.y - rough.position.y >= 0.06,
    `산길/비탈 윗면 분리 ${path.position.y - rough.position.y}`);
  // 교차하는 길 윗면 높이 분리
  const roadMeshes = meshes.filter((m) => m.userData.roadLayer !== undefined);
  assert.ok(roadMeshes.length >= 4, "소림사 길 메시");
  const tops = roadMeshes.map((m) => m.position.y + 0.035);
  assert.ok(Math.abs(tops[0] - tops[1]) >= hubLayoutMod.ROAD_LAYER_LIFT - 1e-9,
    `교차로 윗면 분리 ${tops[0]} vs ${tops[1]}`);

  // 경사로 아래 진입 차단: 옆에서 파고들어도 비탈 속으로 못 들어간다
  const under = { x: -52, y: 0, z: 40.6 };
  for (let i = 0; i < 40; i++) {
    under.x += 0.16;
    physicsMod.resolveColliders(under, 0.42, 0);
  }
  assert.equal(physicsMod.isUnderRamp(under.x, under.z, 0), false,
    `경사로 아래 진입 차단 x=${under.x.toFixed(2)}`);
  // 경사로 위에 선 상태는 밀려나지 않는다
  const onRamp = { x: 0, y: 2.96, z: 40.6 };
  physicsMod.resolveColliders(onRamp, 0.42, onRamp.y);
  assert.equal(onRamp.x, 0, "경사로 위에서는 그대로");

  // 퀘스트 수집물: 테라스 의뢰인이어도 경사로 밑 y=0에 묻히지 않고 평지에 뜬다
  const giver = S.npcs.find((n) => n.active && n.pos.y > 5) || S.npcs[0];
  S.cityQuests = { q_test_tiles: { questId: "q_test_tiles", state: "active",
    stage: 0, count: 0, opened: false, acceptedGameMin: S.gameMin, spawned: {},
    def: { id: "q_test_tiles", title: "지붕 기와 모으기", giver: giver.id,
      originHubId: "shaolin", reward: {},
      stages: [{ type: "collect", target: "q_test_tiles_item", hubId: "shaolin",
        text: "새 기와 모으기",
        spawn: { kind: "collect", where: "hub", name: "새 기와", count: 3 } }] } } };
  quests.spawnQuestEntities(true);
  const tiles = S.collectibles.filter((c) => c.quest && c.tag === "q_test_tiles_item");
  assert.equal(tiles.length, 3, "새 기와 3점 스폰");
  for (const c of tiles) {
    assert.equal(c.group.position.y, c.y, "수집물 높이 기록 일치");
    assert.equal(physicsMod.isUnderRamp(c.x, c.z, c.y), false,
      `경사로 아래 아님 (${c.x.toFixed(1)},${c.y.toFixed(1)},${c.z.toFixed(1)})`);
    assert.ok(Math.abs(physicsMod.surfaceHeightAt(c.x, c.z) - c.y) <= 0.4,
      "평지 표면 높이와 일치");
    assert.ok(!(S.openBuildings || []).some((r) =>
      c.x > r.minX && c.x < r.maxX && c.z > r.minZ && c.z < r.maxZ),
      "건물 안 아님");
  }
  // 테라스 높이에서도 실제로 캘 수 있다 (y 게이트)
  const tile = tiles[0];
  for (const n of S.npcs) if (n.active) n.pos.x += 60;
  S.player.pos.set(tile.x + 0.8, tile.y, tile.z);
  S.player.downed = false; S.horse.mounted = false; S.menuOpen = false;
  tryInteract();
  assert.equal(tile.taken, true, "평지 수집물 상호작용 수집");
  S.cityQuests = {};
  loadLocation("hangzhou", "travel");
});

if (!process.env.HARNESS_NO_PERF) { // 틱 성능 참고치 (실기기 프레임 보장은 아님). 접경 광장(가장 붐비는 곳) 기준.
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 25.2);
  updateHubLod(true);
  for (let i = 0; i < 60; i++) step(1 / 30); // 워밍업 (인덱스·내비 그리드 생성)
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) step(1 / 30);
  const ms = performance.now() - t0;
  const visible = S.lodGroups.filter((e) => e.group.visible).length;
  sceneMod.renderer.render(sceneMod.scene, sceneMod.camera);
  const rs = sceneMod.updateRenderStats(true);
  console.log(`  perf - 항주 600틱 ${ms.toFixed(0)}ms (${(ms / 600).toFixed(2)}ms/틱, ` +
    `NPC ${S.npcs.length}명, LOD visible ${visible}/${S.lodGroups.length}, ` +
    `colliders ${colliders.length}, drawCalls=${rs.drawCalls}, tris=${rs.triangles}, ` +
    `shadow=${rs.shadowCasters}, inst=${rs.instancedMeshes}/${rs.instances}, ` +
    `renderer=${rs.rendererCalls}/${rs.rendererTriangles})`);
}
console.log(`[harness-city] ${passed} checks passed (fetch=${noFetch ? "disabled" : "local"})`);
