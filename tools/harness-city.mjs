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
      moveTo() {}, lineTo() {}, save() {}, restore() {}, translate() {}, scale() {} };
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
await import("../src/game/main.js");
await tick(); await tick(); // 에셋/레이아웃 fetch 반영 대기

const { S, M } = await import("../src/game/state.js");
const { loadLocation, updateOccluders } = await import("../src/game/hub-chunk.js");
const { step } = await import("../src/game/sim.js");
const { tryInteract, tryAttack } = await import("../src/game/actions.js");
const quests = await import("../src/game/quests.js");
const { resolveColliders, colliders } = await import("../src/game/physics.js");
const { WORLD_LOCATIONS } = await import("../src/game/data.js");
const { buildHubPreview } = await import("../src/game/wilderness.js");
const { locationById } = await import("../src/game/map.js");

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

check("항주 로딩: NPC 40+ / 열린 건물 20+ / 수집물 / 퀘스트 6", () => {
  assert.ok(S.npcs.length >= 40, `npcs=${S.npcs.length}`);
  assert.ok(S.openBuildings.length >= 20, `open=${S.openBuildings.length}`);
  assert.equal(S.collectibles.length, 8);
  assert.equal(quests.questDefsHere().length, 6);
  assert.ok(colliders.length > 200, `colliders=${colliders.length}`);
});

check("이름 붙은 건물 진입: 서호객잔 문으로 걸어 들어간다", () => {
  const p = S.player;
  p.pos.set(-4.6, 0, -13); // 대로에서 객잔 문(동쪽) 앞
  for (let i = 0; i < 60; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -6.5, `문 통과 실패 x=${p.pos.x}`);
  for (let i = 0; i < 40; i++) { p.pos.z += 0.06; resolveColliders(p.pos, 0.42, 0); } // 탁자 비켜
  for (let i = 0; i < 80; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); }
  assert.ok(p.pos.x < -7.8, `실내 진입 실패 x=${p.pos.x}`); // 문(-6)에서 1.8m 이상 안쪽
  // 실내 지붕 반투명
  updateOccluders(new THREE.Vector3(p.pos.x, 1.7, p.pos.z));
  const inn = S.openBuildings.find((b) => b.sign === "서호객잔");
  assert.ok(inn.roofMeshes.every((m) => m.material.transparent && m.material.opacity < 0.2),
    "실내 지붕이 반투명해야 한다");
});

check("이름 없는 건물은 닫힌 문: 벽에 막힌다", () => {
  const p = S.player;
  p.pos.set(-13.5, 0, 17); // 닫힌 건물(-19,17) 동쪽에서 접근
  for (let i = 0; i < 70; i++) { p.pos.x -= 0.06; resolveColliders(p.pos, 0.42, 0); } // 벽에 닿은 뒤에도 계속 민다
  assert.ok(p.pos.x > -16.6, `닫힌 건물을 뚫음 x=${p.pos.x}`);
});

check("NPC 동선: 순찰 관졸이 A*로 이동한다", () => {
  const patrol = npc("hz_patrol1");
  const start = patrol.pos.clone();
  for (let i = 0; i < 30 * 12; i++) step(1 / 30);
  assert.ok(patrol.pos.distanceTo(start) > 5,
    `순찰 이동 거리 ${patrol.pos.distanceTo(start)}`);
});

check("퀘스트: 약방 약초 수집 → 보고 → 완료 보상", () => {
  const gold0 = S.player.gold;
  assert.ok(quests.acceptCityQuest("hz_pharmacy_herb"));
  for (const c of S.collectibles.filter((c) => !c.taken).slice(0, 3)) {
    S.player.pos.set(c.x + 0.8, 0, c.z);
    tryInteract();
    assert.ok(c.taken, "약초 수집 실패");
  }
  assert.equal(quests.questProgress("hz_pharmacy_herb").stage, 1);
  talkTo("hz_pharmacist", "약방 약초 캐기");
  assert.equal(quests.questProgress("hz_pharmacy_herb").state, "done");
  assert.equal(S.player.gold, gold0 + 45);
  assert.ok(S.ledger.some((e) => e.subject === "hz_pharmacist" && e.kind === "gratitude"));
});

check("퀘스트: 표국 표물 열기 → 전달 → 보상 감소", () => {
  assert.ok(quests.acceptCityQuest("hz_bureau_delivery"));
  const gold0 = S.player.gold, credit0 = S.player.credit;
  assert.ok(quests.openCityQuestParcel("hz_bureau_delivery"));
  assert.equal(S.player.gold, gold0 + 35);
  assert.equal(S.player.credit, credit0 - 8);
  talkTo("hz_boatman", "표국 표물 전달");
  talkTo("hz_bureau_chief", "표국 표물 전달");
  assert.equal(quests.questProgress("hz_bureau_delivery").state, "done");
  assert.equal(S.player.gold, gold0 + 35 + 15); // 열린 보따리 보상 감소
});

check("퀘스트: 관아 현상금 제압 → 보고 → 완료", () => {
  assert.ok(quests.acceptCityQuest("hz_office_bounty"));
  const thief = npc("hz_thief");
  thief.hp = 20;
  S.player.pos.set(thief.pos.x - 1.4, 0, thief.pos.z);
  S.player.yaw = Math.PI / 2; // 동쪽을 본다
  S.player.attackCd = 0;
  tryAttack();
  assert.ok(thief.downed, "흑삼 제압 실패");
  assert.equal(quests.questProgress("hz_office_bounty").stage, 1);
  const gold0 = S.player.gold;
  talkTo("hz_officer", "관아 현상금");
  assert.equal(quests.questProgress("hz_office_bounty").state, "done");
  assert.equal(S.player.gold, gold0 + 70);
});

check("퀘스트 수주 메뉴: 객잔 주인에게 의뢰 받기", () => {
  const n = npc("hz_innkeeper");
  S.player.pos.set(n.pos.x + 1.4, 0, n.pos.z);
  tryInteract();
  clickMenuOption("의뢰 받기: 객잔 주인의 옥패");
  clickMenuOption("수락한다");
  assert.equal(quests.questProgress("hz_inn_jade").state, "active");
  talkTo("hz_gisaeng", "객잔 주인의 옥패");
  talkTo("hz_innkeeper", "객잔 주인의 옥패");
  assert.equal(quests.questProgress("hz_inn_jade").state, "done");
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
  assert.ok(meshes > 80, `preview meshes=${meshes}`);
});

check("전 거점 로딩 + 몇 틱 진행", () => {
  for (const loc of WORLD_LOCATIONS) {
    assert.ok(loadLocation(loc.id, "travel"), `${loc.id} 로딩`);
    for (let i = 0; i < 10; i++) step(1 / 30);
  }
  loadLocation("hangzhou", "travel");
  assert.ok(S.npcs.length >= 40);
});

{ // 틱 성능 참고치 (실기기 프레임 보장은 아님)
  loadLocation("hangzhou", "travel");
  const t0 = performance.now();
  for (let i = 0; i < 300; i++) step(1 / 30);
  console.log(`  perf - 항주 300틱 ${(performance.now() - t0).toFixed(0)}ms ` +
    `(${(performance.now() - t0) / 300}ms/틱, NPC ${S.npcs.length}명)`);
}
console.log(`[harness-city] ${passed} checks passed (fetch=${noFetch ? "disabled" : "local"})`);
