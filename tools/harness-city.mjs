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
  constructor() { this.shadowMap = {}; }
  setPixelRatio() {} setSize() {} render() {}
};

// --- DOM 스텁 ---
class El {
  constructor(tag = "div") {
    this.tagName = tag; this.children = []; this.style = {}; this.dataset = {};
    this._listeners = {}; this._text = ""; this.className = "";
    this.width = 300; this.height = 150;
    this.classList = { add() {}, toggle() {}, contains: () => false };
  }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  set innerHTML(v) { if (!v) this.children = []; this._html = v; }
  get innerHTML() { return this._html || ""; }
  appendChild(c) { this.children.push(c); c.parent = this; return c; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  click() { for (const fn of this._listeners.click || []) fn({ preventDefault() {} }); }
  getContext() {
    return { font: "", textAlign: "", fillStyle: "", fillRect() {}, fillText() {},
      clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
      moveTo() {}, lineTo() {}, save() {}, restore() {}, translate() {}, scale() {},
      quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, roundRect() {},
      strokeRect() {}, measureText(t) { return { width: String(t).length * 40 }; },
      quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, roundRect() {},
      strokeRect() {}, measureText(t) { return { width: String(t).length * 40 }; },
      createRadialGradient() { return { addColorStop() {} }; },
      createLinearGradient() { return { addColorStop() {} }; } };
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  setPointerCapture() {}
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
// 게임 모듈은 캐시 무효화 쿼리(?v=...)로 서로를 import한다. 하네스가 쿼리 없이
// import하면 같은 모듈이 두 번 로드돼 상태(S)가 갈라지므로, main.js에서 버전을
// 읽어 모든 import에 같은 쿼리를 붙인다.
const mainSrc = readFileSync(new URL("src/game/main.js", root), "utf8");
const version = (mainSrc.match(/\?v=([0-9]+)/) || [])[1] || "";
const q = version ? `?v=${version}` : "";
await import(`../src/game/main.js${q}`);
await tick(); await tick(); // 에셋/레이아웃 fetch 반영 대기

const { S, M } = await import(`../src/game/state.js${q}`);
const { loadLocation, updateHubLod, updateOccluders } = await import(`../src/game/hub-chunk.js${q}`);
const { step } = await import(`../src/game/sim.js${q}`);
const { tryInteract, tryAttack, tryDash, tryLeap } = await import(`../src/game/actions.js${q}`);
const quests = await import(`../src/game/quests.js${q}`);
const { resolveColliders, colliders, addRamp, terrainAt, groundHeight } =
  await import(`../src/game/physics.js${q}`);
const { keys } = await import(`../src/game/input.js${q}`);
const { WORLD_LOCATIONS, hubArrivalRadius, hubLayoutOf, hubPreviewRadius, questTemplates } =
  await import(`../src/game/data.js${q}`);
const { buildHubPreview, enterWilderness, surroundInfo } =
  await import(`../src/game/wilderness.js${q}`);
const { locationById } = await import(`../src/game/map.js${q}`);
const { inAlley, zoneKindAt, zoneRule } = await import(`../src/game/rules.js${q}`);
const sceneMod = await import(`../src/game/scene.js${q}`);
const charMod = await import(`../src/game/characters.js${q}`);
const directionsMod = await import(`../src/game/directions.js${q}`);
const uiMod = await import(`../src/game/ui.js${q}`);
const hostilityMod = await import(`../src/game/hostility.js${q}`);
const roadMod = await import(`../src/game/road-events.js${q}`);
const behaviorMod = await import(`../src/game/behavior.js${q}`);
const coreBehavior = await import("../src/core/behavior.ts");
const saveMod = await import(`../src/game/save.js${q}`);
const coreSave = await import("../src/core/save.ts");

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("  ok -", name); };
const npc = (id) => S.npcs.find((n) => n.id === id);
function clickMenuOption(substr) {
  const box = elements.get("menuBtns");
  const btn = box.children.find((b) => b.textContent.includes(substr));
  assert.ok(btn, `메뉴 옵션 없음: ${substr} (있는 것: ${box.children.map((b) => b.textContent).join(" | ")})`);
  btn.click();
}
function talkTo(id, optionSubstr) {
  const n = npc(id);
  S.player.pos.set(n.pos.x + 1.2, 0, n.pos.z);
  tryInteract();
  clickMenuOption(optionSubstr);
}

console.log(`[harness-city] fetch=${noFetch ? "disabled(폴백)" : "local"}`);
loadLocation("hangzhou", "travel");
S.started = true;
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
  assert.ok(quests.questDefsHere().length <= 8, "가용 의뢰는 풀 전체가 아니다");
  assert.equal(layout.quests, undefined); // 퀘스트는 레이아웃이 아니라 풀 파일
  assert.ok(layout.zones.every((z) => !/정파구역|사파구역|접경구역/.test(z.name)),
    "HUD 구역명은 장소명만");
  assert.ok(layout.elements.filter((e) => e.kind === "gate" && (e.z === -58 || e.x === -62))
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
  assert.equal(zoneKindAt(0, -96), "orthodox");
  assert.equal(zoneKindAt(-97, 18), "alley");
  assert.equal(zoneKindAt(0, 18), "border");
  assert.equal(zoneKindAt(92, 18), "canal");
  assert.equal(zoneKindAt(0, 90), "residential");
  assert.equal(zoneKindAt(118, -20), "residential");
  assert.equal(zoneKindAt(0, 118), "gate");
  assert.ok(inAlley(-97, 18) && !inAlley(0, 18) && !inAlley(0, -96));
  // 관아 거리 개입 확실·주목도 큼, 홍등가 약함, 시전은 소문이 빠르게 번짐
  assert.equal(zoneRule("orthodox").heroInterventionChance, 1);
  assert.ok(zoneRule("alley").heroInterventionChance < zoneRule("border").heroInterventionChance);
  assert.ok(zoneRule("orthodox").heatMultiplier > zoneRule("border").heatMultiplier);
  assert.ok(zoneRule("border").rumorSpread > zoneRule("orthodox").rumorSpread);
  // 큰 거점 도착/프리뷰 반경 (성벽 밖에서 걸어 들어올 수 있게 외곽에서 전환)
  assert.equal(hubArrivalRadius("hangzhou"), 148);
  assert.ok(hubPreviewRadius("hangzhou") > hubArrivalRadius("hangzhou") + 80);
});

check("거리 LOD: 남문에서는 반대편(북쪽) 건물 그룹이 숨는다", () => {
  S.player.pos.set(0, 0, 132);
  updateHubLod(true);
  const visible = S.lodGroups.filter((e) => e.group.visible).length;
  assert.ok(S.lodGroups.length > 200, `lodGroups=${S.lodGroups.length}`);
  assert.ok(visible < S.lodGroups.length * 0.75,
    `visible=${visible}/${S.lodGroups.length}`);
  console.log(`    LOD visible=${visible}/${S.lodGroups.length} (남문 기준)`);
});

check("이름 붙은 건물 진입: 서호객잔 문으로 걸어 들어간다", () => {
  const p = S.player;
  p.pos.set(-8, 0, -30); // 대로에서 서호객잔 문(동쪽, x=-11) 앞
  for (let i = 0; i < 80; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -11.5, `문 통과 실패 x=${p.pos.x}`);
  for (let i = 0; i < 40; i++) { p.pos.z += 0.06; resolveColliders(p.pos, 0.42, 0); } // 탁자 비켜
  for (let i = 0; i < 60; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -13, `실내 진입 실패 x=${p.pos.x}`);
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
    assert.ok(offers.length <= 8);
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
  S.player.pos.set(0, 0, 138);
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
  S.player.pos.set(0, 0, 138);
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
  S.player.hp = 40; S.player.gold = 100;
  talkTo("hz_pharmacist", "치료받기");
  assert.ok(S.player.hp >= 95, `hp=${S.player.hp}`);
  talkTo("hz_smith", "검 벼리기");
  assert.ok(S.player.weaponBuffUntil > S.gameMin);
});

check("항주 프리뷰: 레이아웃 실루엣(성벽·건물 다수)", () => {
  const g = buildHubPreview(locationById("hangzhou"));
  let meshes = 0;
  g.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes > 300, `preview meshes=${meshes}`);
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
  S.player.pos.set(0, 0, 138);
  enterWilderness(0, 1);
  assert.ok(S.wilderness, "야외 전환 실패");
  assert.ok(Math.abs(S.wilderness.worldZ) > 0, "월드 좌표 기록");
  loadLocation("hangzhou", "travel"); // 정리: 다시 항주
  S.wilderness = null;
  // 도착 반경(148m) 오프셋이 bounds 밖이어도 즉시 야외로 되돌아가지 않는다
  loadLocation("hangzhou", "travel", { x: 0, z: 148 });
  assert.ok(S.player.pos.z <= 140, `도착 스폰 z=${S.player.pos.z}`);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.wilderness, null);
});

check("그래픽 연출: ACES 톤매핑·지수안개·하늘·등롱 광원·파티클", () => {
  const { renderer, scene, skyUniforms, lightPool: lanternPool, lanternRegistry,
    updateLanterns, updateEffects, petals: petalPoints, embers: emberPoints, mists: mistSprites } = sceneMod;
  assert.equal(renderer.toneMapping, globalThis.THREE.ACESFilmicToneMapping);
  assert.ok(scene.fog.isFogExp2, "FogExp2");
  assert.ok(skyUniforms.topColor.value && skyUniforms.sunDir.value, "하늘 셰이더 유니폼");
  assert.ok(lanternRegistry.length > 20, `등록 등롱 ${lanternRegistry.length}`);
  S.player.pos.set(0, 0, 18);
  updateLanterns(S.player.pos, 1, 1000); // 밤: 풀 광원 켜짐
  const lit = lanternPool.filter((l) => l.intensity > 0).length;
  assert.ok(lit > 0 && lit <= lanternPool.length, `밤 점광원 ${lit}/${lanternPool.length}`);
  updateLanterns(S.player.pos, 0, 1010); // 낮: 꺼짐
  assert.ok(lanternPool.every((l) => l.intensity === 0), "낮에는 점광원 꺼짐");
  updateEffects(0.016, S.player.pos, 1, 0);
  assert.ok(petalPoints.geometry.drawRange.count > 0, "꽃잎 파티클");
  assert.ok(emberPoints.material.opacity > 0, "밤 불티");
  assert.ok(mistSprites.length > 0, "안개 스프라이트");
  console.log(`    lanterns=${lanternRegistry.length} lit=${lit}/${lanternPool.length} ` +
    `petals=${petalPoints.geometry.drawRange.count}`);
});

check("캐릭터 애니메이션: 걷기 팔다리 스윙·운기·경공 자세", () => {
  const person = charMod.makePerson(0x4a6a8a, 0x2a3a5a, sceneMod.scene);
  let maxLeg = 0, maxArm = 0;
  for (let i = 0; i < 40; i++) {
    person.group.position.z += 0.09; // 걷는 속도 흉내
    charMod.animatePerson(person, 1 / 30, {});
    maxLeg = Math.max(maxLeg, Math.abs(person.legL.rotation.x));
    maxArm = Math.max(maxArm, Math.abs(person.armL.rotation.x));
  }
  assert.ok(maxLeg > 0.3, `다리 스윙 ${maxLeg.toFixed(2)}`);
  assert.ok(maxArm > 0.2, `팔 스윙 ${maxArm.toFixed(2)}`);
  assert.ok(person.legL.rotation.x * person.legR.rotation.x <= 0.01, "양다리 반대 위상");
  for (let i = 0; i < 30; i++) charMod.animatePerson(person, 1 / 30, { meditating: true });
  assert.ok(Math.abs(person.legL.rotation.x) > 1.2, `운기 가부좌 ${person.legL.rotation.x.toFixed(2)}`);
  for (let i = 0; i < 30; i++) charMod.animatePerson(person, 1 / 30, { airborne: true, speed: 8 });
  assert.ok(person.armL.rotation.z > 0.3, `경공 팔 벌림 ${person.armL.rotation.z.toFixed(2)}`);
  sceneMod.scene.remove(person.group);
});

check("길 묻기: NPC 대화에서 장소·퀘스트 대상 위치를 묻고, 상시 역참 마커는 없다", () => {
  const dirs = directionsMod;
  const ui = uiMod;
  assert.equal(S.locationId, "hangzhou"); // 앞 체크에서 항주로 재입장한 상태
  // 장소 목록: 역참·객잔·떡집 등 이름 있는 장소가 물어볼 수 있게 나온다
  const places = dirs.askablePlacesHere();
  assert.ok(places.some((p) => p.name === "역참·길목"), "역참 물어보기 가능");
  assert.ok(places.some((p) => p.name === "떡집"), "떡집 물어보기 가능");
  assert.ok(places.length > 50, `장소 ${places.length}곳`);
  // 거점 안 상시 방향 표시 없음 (역참 마커 제거)
  S.player.pos.set(0, 0, 18);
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
      places.find((p) => p.name === "떡집"), places);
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
  S.player.pos.set(0, 0.35, 18.8); // 산문 근처
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, `발견 즉시 적대여야 함 (stage=${S.sectAlert.stage})`);
  assert.ok(S.npcs.some((n) => n.hostileT > 0), "제자가 공격 태세");
  // 위장하면 경계까지만 가라앉고, 위장을 풀면 그 자리에서 다시 적대
  S.player.disguised = true;
  for (let i = 0; i < 30 * 7; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 1, `위장 시 경계 (stage=${S.sectAlert.stage})`);
  S.player.disguised = false;
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 3, "위장 풀리면 즉시 적대");
});

check("문파 적대: 자기 문파는 환영(평온), 정파인이 마교 본산은 즉시 적대", () => {
  S.faction = "jeongpa"; S.player.standing = 30;
  loadLocation("huashan", "travel");
  S.player.pos.set(0, 9.14, -19.6);
  for (let i = 0; i < 30; i++) step(1 / 30);
  assert.equal(S.sectAlert.stage, 0, "자기 문파 평온");
  loadLocation("magyo_hq", "travel");
  S.player.pos.set(0, 0.35, 18.8);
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
  S.player.pos.set(0, 0.35, 18.8);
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
  for (const n of S.npcs) if (n !== victim) n.pos.set(25, 0, 25); // 목격자 없음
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
  S.player.pos.set(0, 0, 18);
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
  S.player.pos.set(0, 0, 18);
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
  S.player.pos.set(0, 0.35, 18.8);
  for (let i = 0; i < 30; i++) step(1 / 30);
  uiMod.updateHud();
  assert.notEqual(elements.get("alertChip").style.display, "none", "적대 칩 표시");
  assert.ok(elements.get("alertChip").textContent.includes("적대"));
});

check("산 지형: 산길로 걸어 정상까지, 길 밖은 느리다", () => {
  S.faction = "jeongpa"; S.player.standing = 30; S.player.hp = 100;
  S.sectGrudges = {}; S.factionGrudges = {}; S.npcPersist = {};
  loadLocation("huashan", "travel");
  const walk = (key, until, maxTicks = 900) => {
    keys[key] = true;
    for (let i = 0; i < maxTicks && !until(); i++) step(1 / 30);
    keys[key] = false;
  };
  // 산 아래 산길(x=10)에서 지그재그로 정상까지 걸어 오른다 (계단 절벽 없음)
  S.player.pos.set(10, 0, 19); S.player.vy = 0;
  walk("KeyW", () => S.player.pos.z <= 7.6);            // 1단 산길 → 테라스
  assert.ok(S.player.pos.y > 2.8, `1단 도착 y=${S.player.pos.y}`);
  walk("KeyA", () => S.player.pos.x <= -10);            // 테라스 횡단
  walk("KeyW", () => S.player.pos.z <= -6.4);           // 2단 산길
  assert.ok(S.player.pos.y > 5.8, `2단 도착 y=${S.player.pos.y} pos=${S.player.pos.x},${S.player.pos.z}`);
  walk("KeyD", () => S.player.pos.x >= 10);
  walk("KeyW", () => S.player.pos.z <= -19);            // 3단 산길 → 정상
  assert.ok(S.player.pos.y > 8.8, `정상 도착 y=${S.player.pos.y}`);
  // 길 밖 거친 비탈은 산길보다 느리다
  const measure = (x) => {
    S.player.pos.set(x, groundHeight(x, 14.5, 99), 14.5); S.player.vy = 0;
    keys.KeyW = true;
    for (let i = 0; i < 60; i++) step(1 / 30);
    keys.KeyW = false;
    return 14.5 - S.player.pos.z;
  };
  const pathDist = measure(10), roughDist = measure(0);
  assert.ok(roughDist < pathDist * 0.75,
    `거친 비탈이 느려야 함 path=${pathDist.toFixed(1)} rough=${roughDist.toFixed(1)}`);
  assert.equal(terrainAt(10, 14.5, 99).kind, "path");
  assert.equal(terrainAt(0, 14.5, 99).kind, "rough");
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
  S.player.pos.set(0, 12, 14.5); S.player.vy = 0; S.player.airPeakY = null; // 거친 비탈 위 10m 낙하
  for (let i = 0; i < 90 && S.player.pos.y > groundHeight(0, 14.5, 99) + 0.1; i++) step(1 / 30);
  assert.ok(!S.player.downed && S.player.hp >= 90,
    `비탈 착지 경감 hp=${S.player.hp} downed=${S.player.downed}`);
  // 도약은 별도, 대시 중 도약이 더 높다
  loadLocation("inn_village", "travel");
  S.player.pos.set(0, 0, 15); S.player.vy = 0; S.player.energy = 100;
  tryLeap();
  let peak = 0;
  for (let i = 0; i < 40; i++) { step(1 / 30); peak = Math.max(peak, S.player.pos.y); }
  assert.ok(peak > 2 && peak < 3.2, `일반 도약 정점 ${peak.toFixed(2)}m`);
  S.player.pos.set(0, 0, 15); S.player.vy = 0; S.player.energy = 100; S.player.dashCooldownT = 0;
  assert.ok(tryDash(0, -1));
  tryLeap();
  peak = 0;
  for (let i = 0; i < 40; i++) { step(1 / 30); peak = Math.max(peak, S.player.pos.y); }
  assert.ok(peak > 3.2, `대시+도약 정점 ${peak.toFixed(2)}m (지붕 오르기 가능)`);
  // 물 위 달리기: 항주 운하를 경공 대시로 건넌다
  S.faction = "nangin"; S.player.standing = 15;
  loadLocation("hangzhou", "travel");
  S.player.pos.set(84, 0, 20); S.player.vy = 0; S.player.energy = 100; S.player.dashCooldownT = 0;
  assert.ok(tryDash(1, 0), "운하 쪽 대시");
  for (let i = 0; i < 16; i++) step(1 / 30);
  assert.ok(S.player.pos.x > 90, `수면 위를 달려 운하 진입 x=${S.player.pos.x}`);
  assert.ok(S.player.pos.y < 0.6 && !S.player.downed, `수면 유지 y=${S.player.pos.y}`);
});


check("낙양·개봉 확장: 데이터 레이아웃 도시 로딩 (구역·열린 건물·NPC)", () => {
  for (const id of ["luoyang", "kaifeng"]) {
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

check("길 위 표행: 시야 안에서 계속 이동하고, 시야 밖에서도 추상으로 목적지까지 간다", () => {
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 132);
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
  S.roadEvents = S.roadEvents.filter((e) => e.kind !== "bandits");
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

  // 상황 의존성: 한 명 쓰러져도 플레이어가 약하면 녹림은 도망가지 않는다
  const w = S.wilderness;
  assert.ok(w, "야외 상태 유지");
  S.roadEvents = S.roadEvents.filter((e) => e.kind !== "bandits");
  const ev = roadMod.createRoadEvent("bandits", {
    worldX: w.worldX + 18, worldZ: w.worldZ, heading: 0,
  });
  ev.hideoutX = w.worldX + 120; ev.hideoutZ = w.worldZ;
  ev.state = "fighting";
  ev.members[0].down = true;
  const hp0 = S.player.hp;
  S.player.hp = 18; // 약해진 플레이어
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
  S.player.pos.set(3, 0, 18);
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
  assert.ok(Math.abs(S.player.pos.x - 3) < 1e-9);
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

{ // 틱 성능 참고치 (실기기 프레임 보장은 아님). 접경 광장(가장 붐비는 곳) 기준.
  loadLocation("hangzhou", "travel");
  S.player.pos.set(0, 0, 18);
  updateHubLod(true);
  for (let i = 0; i < 60; i++) step(1 / 30); // 워밍업 (인덱스·내비 그리드 생성)
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) step(1 / 30);
  const ms = performance.now() - t0;
  const visible = S.lodGroups.filter((e) => e.group.visible).length;
  console.log(`  perf - 항주 600틱 ${ms.toFixed(0)}ms (${(ms / 600).toFixed(2)}ms/틱, ` +
    `NPC ${S.npcs.length}명, LOD visible ${visible}/${S.lodGroups.length}, ` +
    `colliders ${colliders.length})`);
}
console.log(`[harness-city] ${passed} checks passed (fetch=${noFetch ? "disabled" : "local"})`);
