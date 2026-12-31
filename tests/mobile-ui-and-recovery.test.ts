// tests/mobile-ui-and-recovery.test.ts — 2026-12-31 모바일 UI 개편 + CanvasTexture 복구
//
// 1) isCanvasSampleBlank 순수 판정: 정상 픽셀 vs 전영역 0 vs 투명(alpha 0) vs 어두운 불투명 정상.
// 2) 원형 나침반 계산: 북쪽 바늘 회전각(compassDialRotationDeg)·목표 금색 점 방위각/좌표(compassObjectiveMarker).
// 3) 우측 버튼 컴팩트 라벨: shortArtName / compactTechniqueLabel ("초식 · 면장").
// 4) 절차 텍스처 복구(checkAndRestoreProceduralTextures): evicted 캔버스만 새 <canvas> 로 재그리기,
//    건강한 캔버스는 !force 때 재그리기·재업로드 0, force 때 전부 새 캔버스 + 노멀맵 재업로드.
// 5) index.html DOM 계약(#compass 원형 SVG·#toast 상단 슬림·#hud 3줄·#questTracker 1줄 접힘·왼쪽 지도 버튼 유지·
//    필 미니게임 3종)과 배선 import↔사용 심볼, ?v= 단일 토큰.
// 6) 중복 메시지 제거 계약: NPC 인사말·목인/생활키트 설명·인물 살펴보기·말 상태 중복 토스트 제거 → 메뉴 안 카드.
// 7) 텍스처 복구 배선: refreshRenderState({force})·visibilitychange force:false·rAF×2 + ~300ms 재점검·검수 훅.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------- three.min.js (UMD) → globalThis.THREE (textures.js 가 THREE.Color/CanvasTexture/DataTexture 사용) ----------
function loadThree(): any {
  if ((globalThis as any).THREE) return (globalThis as any).THREE;
  const code = readFileSync(new URL("../src/game/vendor/three.min.js", import.meta.url), "utf8");
  const fn = new Function("exports", "module", "define", code);
  fn.call(globalThis, undefined, undefined, undefined);
  return (globalThis as any).THREE;
}
const THREE: any = loadThree();

// ---------- 가짜 2D 캔버스 (eviction 재현: _setBlank(true) → 모든 getImageData 가 0) ----------
function makeFakeCanvas(): any {
  const canvas: any = {
    width: 0, height: 0, _blank: false, _paints: 0,
    _setBlank(v: boolean) { this._blank = !!v; },
    getContext(kind: string) {
      if (kind !== "2d") return null;
      return ctx;
    },
  };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({}, {
    get(_t, prop) {
      if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        if (!canvas._blank) {
          for (let i = 0; i < data.length; i += 4) {
            data[i] = 132; data[i + 1] = 96 + ((i / 4) % 120); data[i + 2] = 64; data[i + 3] = 255;
          }
        }
        return { data, width: w, height: h };
      };
      if (prop === "createRadialGradient" || prop === "createLinearGradient") return gradient;
      if (prop === "measureText") return (text: string) => ({ width: String(text || "").length * 20 });
      return (..._args: any[]) => { canvas._paints++; return undefined; };
    },
    set() { return true; },
  });
  return canvas;
}
const fakeCanvases: any[] = [];
(globalThis as any).document = {
  createElement(tag: string) {
    if (tag === "canvas") { const c = makeFakeCanvas(); fakeCanvases.push(c); return c; }
    return {};
  },
};
const textures = await import(new URL("../src/game/textures.js", import.meta.url).href);
const compassUi = await import(new URL("../src/game/ui-compass.js", import.meta.url).href);

// ---------- 1. isCanvasSampleBlank 순수 판정 ----------
test("isCanvasSampleBlank: 전영역 0 / 투명 alpha 0 은 빈 캔버스, 정상·어두운 불투명 픽셀은 살아 있음", () => {
  const { isCanvasSampleBlank } = textures;
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray(64)), true, "전영역 0 → 빈 캔버스");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray([200, 100, 50, 0, 12, 8, 4, 0])), true, "alpha 0(투명) → 빈 캔버스");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray([0, 0, 0, 0])), true, "단일 투명 픽셀");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray([8, 8, 8, 255])), false, "어두운 불투명 정상 → 살아 있음");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 0, 190, 180, 170, 255])), false,
    "한 픽셀이라도 살아 있으면 정상");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray([12, 10, 8, 255, 0, 0, 0, 0])), false, "어두운 불투명+투명 혼합도 정상");
  assert.equal(isCanvasSampleBlank(new Uint8ClampedArray(0)), true, "빈 데이터 → 빈 캔버스");
});

// ---------- 2. 원형 나침반 회전각·목표 금색 점 ----------
test("원형 나침반: 북쪽 바늘 회전각은 북=0°, 동을 보면 -90°, 남=180°, 서=+90°", () => {
  const { compassDialRotationDeg, compassHeading } = compassUi;
  assert.ok(Math.abs(compassDialRotationDeg(0) - 0) < 1e-9, "북을 보면 바늘 0°");
  assert.ok(Math.abs(compassDialRotationDeg(-Math.PI / 2) - (-90)) < 1e-9, "동을 보면(yaw=-90°) 북쪽 바늘은 왼쪽(-90°)");
  assert.ok(Math.abs(Math.abs(compassDialRotationDeg(Math.PI)) - 180) < 1e-9, "남을 보면 ±180°");
  assert.ok(Math.abs(compassDialRotationDeg(Math.PI / 2) - 90) < 1e-9, "서를 보면(yaw=+90°) 북쪽 바늘은 오른쪽(+90°)");
  // heading 과의 관계: dial 회전 = -heading
  for (const yaw of [0, 0.3, -1.1, 2.2, -2.9]) {
    const h = compassHeading(yaw) * 180 / Math.PI;
    const expect = ((-h + 180) % 360 + 360) % 360 - 180;
    const got = compassDialRotationDeg(yaw);
    const diff = Math.abs(((got - expect + 540) % 360) - 180);
    assert.ok(diff < 1e-6, `yaw=${yaw}: dial ${got} vs 기대 ${expect}`);
  }
});

test("원형 나침반 목표 금색 점: 정면 목표는 위쪽(50,10), 오른쪽 목표는 오른쪽(90,50), 뒤쪽 목표는 아래(50,90)", () => {
  const { compassObjectiveMarker } = compassUi;
  // bearing=atan2(dx,dz): 북(0,-1)=π, 동(+1,0)=π/2, 남(0,+1)=0
  const ahead = compassObjectiveMarker(Math.PI, 0);
  assert.ok(Math.abs(ahead.x - 50) < 1e-9 && Math.abs(ahead.y - 10) < 1e-9, "북쪽 목표·북쪽 시선 → 정면(위)");
  assert.ok(Math.abs(ahead.relDeg) < 1e-9);
  const right = compassObjectiveMarker(Math.PI / 2, 0);
  assert.ok(Math.abs(right.x - 90) < 1e-9 && Math.abs(right.y - 50) < 1e-9, "동쪽 목표·북쪽 시선 → 오른쪽");
  assert.ok(Math.abs(right.relDeg - 90) < 1e-9);
  const behind = compassObjectiveMarker(0, 0);
  assert.ok(Math.abs(behind.x - 50) < 1e-9 && Math.abs(behind.y - 90) < 1e-9, "남쪽 목표·북쪽 시선 → 뒤(아래)");
  // 카메라가 동을 보면(yaw=-90°) 북쪽 목표는 왼쪽(10,50)
  const northLeft = compassObjectiveMarker(Math.PI, -Math.PI / 2);
  assert.ok(Math.abs(northLeft.x - 10) < 1e-9 && Math.abs(northLeft.y - 50) < 1e-9, "동쪽 시선에서 북쪽 목표는 왼쪽");
  // 반지름 인자
  const small = compassObjectiveMarker(Math.PI, 0, 20);
  assert.ok(Math.abs(small.y - 30) < 1e-9, "반지름 20 이면 정면 점은 y=30");
});

// ---------- 3. 우측 버튼 컴팩트 라벨 ----------
test("컴팩트 라벨: 초식 · 면장 / 쿨다운·무장·내공 상태 / 무공 없음", () => {
  const { shortArtName, compactTechniqueLabel } = compassUi;
  assert.equal(shortArtName("무당 면장"), "면장");
  assert.equal(shortArtName("소림 나한권"), "나한권");
  assert.equal(shortArtName("백보신권"), "백보신권");
  assert.equal(shortArtName("  "), "");
  assert.equal(compactTechniqueLabel(), "초식 · 없음");
  assert.equal(compactTechniqueLabel({ plan: null }), "초식 · 없음");
  const plan = { artName: "무당 면장", cost: 12, requiresWeapon: false };
  assert.equal(compactTechniqueLabel({ plan, cd: 0, armed: false, energy: 50 }), "초식 · 면장");
  assert.equal(compactTechniqueLabel({ plan, cd: 3.25, armed: false, energy: 50 }), "초식 · 3.3초");
  assert.equal(compactTechniqueLabel({ plan: { ...plan, requiresWeapon: true }, cd: 0, armed: false, energy: 50 }),
    "초식 · 무장 필요");
  assert.equal(compactTechniqueLabel({ plan: { ...plan, requiresWeapon: true }, cd: 0, armed: true, energy: 50 }),
    "초식 · 면장");
  assert.equal(compactTechniqueLabel({ plan, cd: 0, armed: false, energy: 5 }), "초식 · 내공 부족");
  // 라벨은 항상 한 줄 (줄바꿈 없음)
  for (const label of ["초식 · 없음", compactTechniqueLabel({ plan, energy: 50 }), "초식 · 3.3초", "초식 · 무장 필요"])
    assert.ok(!label.includes("\n"), "초식 라벨 한 줄");
});

// ---------- 4. 절차 텍스처 복구 (checkAndRestoreProceduralTextures) ----------
test("절차 텍스처 복구: evicted 캔버스만 새 <canvas> 로 재그리기 · 건강한 캔버스는 !force 때 재업로드 0", () => {
  const { textureFor, normalTextureFor, checkAndRestoreProceduralTextures, isCanvasBlank, proceduralCanvasHealth } = textures;
  const ground = textureFor("ground", 2, 2);
  const paving = textureFor("paving", 1.5, 1.5);
  const normalGround = normalTextureFor("ground");
  assert.ok(ground && paving && normalGround, "절차 텍스처 생성");
  const oldGroundCanvas = ground.image, oldPavingCanvas = paving.image;
  assert.equal(isCanvasBlank(oldGroundCanvas), false, "처음 캔버스는 건강함");
  const health0 = proceduralCanvasHealth();
  assert.equal(health0.ground.blank, false);

  // 건강한 상태에서 !force → 아무것도 다시 그리지·재업로드하지 않는다 (모바일 GPU 스파이크 방지)
  const vGround = ground.version, vNormal = normalGround.version;
  const noop = checkAndRestoreProceduralTextures({ force: false });
  assert.equal(noop.repainted.length, 0, "건강한 캔버스 재그리기 0");
  assert.equal(noop.texturesUpdated, 0, "건강한 텍스처 재업로드 0");
  assert.equal(noop.normalUpdated, 0, "노멀맵 재업로드 0");
  assert.equal(ground.image, oldGroundCanvas, "canvas 교체 없음");
  assert.equal(ground.version, vGround, "tex.version 변화 없음(needsUpdate 안 함)");

  // 백그라운드 eviction 재현: ground 캔버스 픽셀을 비운다
  oldGroundCanvas._setBlank(true);
  assert.equal(isCanvasBlank(oldGroundCanvas), true, "비워진 캔버스 판정");
  const beforePaints = fakeCanvases.length;
  const rec = checkAndRestoreProceduralTextures({ force: false });
  assert.deepEqual(rec.evicted, ["ground"], "evicted 로 확인된 종류만");
  assert.deepEqual(rec.repainted, ["ground"], "ground 만 재그리기");
  assert.ok(fakeCanvases.length > beforePaints, "새 <canvas> 요소를 만들어 다시 그린다 (기존 evicted 캔버스 재사용 금지)");
  assert.notEqual(ground.image, oldGroundCanvas, "ground 텍스처가 새 캔버스로 교체");
  assert.equal(paving.image, oldPavingCanvas, "건강한 paving 텍스처는 그대로");
  assert.equal(isCanvasBlank(ground.image), false, "새 캔버스는 살아 있음");
  assert.equal(ground.version, vGround + 1, "needsUpdate로 version 증가");
  assert.equal(paving.version, 1, "paving 재업로드 없음");
  assert.equal(normalGround.version, vNormal, "!force 에서 노멀맵 재업로드 없음");
  assert.equal(rec.normalUpdated, 0);
  assert.ok(rec.texturesUpdated >= 1, "해당 kind 의 모든 CanvasTexture 갱신");

  // force=true: 건강해도 전부 새 캔버스로 + 노멀맵(DataTexture)도 재업로드
  const freshGround = ground.image, freshPaving = paving.image, freshNormalV = normalGround.version;
  const forced = checkAndRestoreProceduralTextures({ force: true });
  assert.equal(forced.forced, true);
  assert.ok(forced.repainted.includes("ground") && forced.repainted.includes("paving"), "force 는 전 종류 재그리기");
  assert.notEqual(ground.image, freshGround, "force 에서도 새 캔버스");
  assert.notEqual(paving.image, freshPaving, "force 에서도 새 캔버스");
  assert.ok(forced.normalUpdated >= 1, "force 일 때만 노멀맵 needsUpdate");
  assert.equal(normalGround.version, freshNormalV + 1, "노멀맵 DataTexture 재업로드");
  assert.deepEqual(forced.evicted, [], "건강한 캔버스는 evicted 아님");
});

// ---------- 5. index.html DOM 계약 ----------
test("index.html DOM 계약: 원형 나침반 · 상단 슬림 토스트 · 3줄 HUD · 1줄 접힘 퀘스트 · 왼쪽 지도 버튼 유지 · 미니게임 필", () => {
  const html = read("../index.html");
  // 원형 나침반: #compass 안 SVG + 회전 다이얼 + 목표 금색 점. 옛 가로 띠 DOM 은 폐기.
  const compassHtml = html.slice(html.indexOf('<div id="compass"'), html.indexOf('<div id="edgeMarkers">'));
  assert.ok(compassHtml.includes("<svg"), "#compass 안 원형 SVG");
  for (const id of ["compassDial", "compassTicks", "compassCenterDot", "compassQuestDot"])
    assert.ok(compassHtml.includes(`id="${id}"`), `#compass 안 #${id}`);
  assert.ok(compassHtml.includes("needleNorth"), "붉은 북쪽 바늘");
  assert.ok(!html.includes("compassHeading") && !html.includes("compassBar") && !html.includes("compassCenter\""),
    "옛 가로 띠 나침반 DOM 폐기");
  assert.match(html, /#compass \{[^}]*width:52px; height:52px; border-radius:50%/, "#compass 원형 ~52px");
  assert.match(html, /#compass \{ position:fixed; right:8px; top:calc\(84px \+ env\(safe-area-inset-top\)\);/, "#compass 상단 여백(칩 테두리와 12px 간격)");
  // 가로(높이≤500·폭≥700)에서는 ☰ 아래에 원형 나침반을 상시 표시 (미니게임 중에도 숨기지 않는다)
  assert.match(html, /@media \(max-height:500px\) and \(min-width:700px\) \{\s*#compass \{ top:calc\(48px \+ env\(safe-area-inset-top\)\); \}\s*body\.climb-active #compass, body\.herb-active #compass, body\.fish-active #compass \{ display:block; \}/, "가로 모드 원형 나침반 상시 표시");
  // 토스트: bottom:32% 중앙 박스 폐기 → 상단 슬림 칩 (2줄 말줄임)
  assert.ok(!html.includes("bottom:32%"), "가운데 토스트 폐기");
  assert.match(html, /#toast \{ position:fixed; left:50%; top:calc\(142px \+ env\(safe-area-inset-top\)\)/, "#toast 상단 위치");
  assert.match(html, /#toast \{[^}]*-webkit-line-clamp:2;/s, "#toast 최대 2줄 말줄임");
  assert.match(html, /#toast \{[^}]*pointer-events:none;/s, "#toast pointer-events none");
  // HUD 3줄: hp·en 바 2줄 + 경지 1줄. clockLine/titleLine 은 ☰ 상세 패널 안으로 이동.
  const hudHtml = html.slice(html.indexOf('<div id="hud">'), html.indexOf('<div id="chips">'));
  assert.ok(hudHtml.includes('id="hpFill"') && hudHtml.includes('id="enFill"') && hudHtml.includes('id="realmLine"'),
    "HUD = HP·기력·경지 3줄");
  assert.ok(!hudHtml.includes('id="clockLine"') && !hudHtml.includes('id="titleLine"'), "날짜·직위는 HUD 밖으로");
  const detailHtml = html.slice(html.indexOf('<div id="detailPanel">'), html.indexOf('<div id="questTracker">'));
  assert.ok(detailHtml.includes('id="clockLine"') && detailHtml.includes('id="titleLine"'),
    "☰ 상세 패널 안에 날짜·배속·직위 보존 (정보 손실 0)");
  assert.ok(detailHtml.includes('id="compassInfo"'), "지역 안내 문구도 상세 패널에 보존");
  // 퀘스트 1줄 접힘 칩 + 펼침 토글
  const qHtml = html.slice(html.indexOf('<div id="questTracker">'), html.indexOf('<div id="compass"'));
  assert.ok(qHtml.includes('id="questText"') && qHtml.includes('id="questChevron"'), "퀘스트 칩 내부 텍스트/셰브론");
  assert.match(html, /#questText \{[^}]*white-space:nowrap; overflow:hidden; text-overflow:ellipsis;/s, "접힘 1줄 유지");
  assert.match(html, /#questTracker\.expanded #questText \{ white-space:pre-line; overflow:visible;/, "펼침 토글");
  // 왼쪽 지도 버튼 유지 + 미니게임 필 + 나침반 숨김 규칙(기존 테스트 계약 유지)
  assert.ok(html.includes('id="btnMap">지도</div>'), "왼쪽 지도 버튼 유지");
  for (const id of ["herbPill", "climbPill", "fishPill", "toast", "chips"])
    assert.ok(html.includes(`id="${id}"`), `index.html #${id}`);
  assert.match(html, /body\.fish-active #compass \{ display:none; \}/);
  assert.match(html, /body\.herb-active #compass \{ display:none; \}/);
  assert.match(html, /body\.climb-active #compass \{ display:none; \}/);
  // 우측 버튼 라벨: 한 줄 컴팩트 (두 줄 라벨 폐기), 터치 영역 ≥44px
  assert.ok(html.includes('id="btnArmed" title="무장/해제 (T)">🕊 비무장</button>'), "무장 버튼 한 줄 초기 라벨");
  assert.ok(!html.includes("눌러 무장</button>"), "2줄 라벨 폐기");
  assert.match(html, /#btnTech \{[^}]*height:46px;[^}]*white-space:nowrap;/s, "초식 버튼 한 줄·터치 ≥44px");
  assert.match(html, /#btnArmed \{[^}]*height:46px;[^}]*white-space:nowrap;/s, "무장 버튼 한 줄·터치 ≥44px");
});

// ---------- 5b. 배선 import↔사용 심볼 · ?v= 단일 토큰 ----------
test("배선 계약: ui.js↔ui-compass.js·textures.js·main.js·actions/arena/courtyard/horse 의 import 심볼이 실제로 존재·사용된다", () => {
  const ui = read("../src/game/ui.js");
  const uiCompass = read("../src/game/ui-compass.js");
  const textures = read("../src/game/textures.js");
  const main = read("../src/game/main.js");
  const actions = read("../src/game/actions.js");
  const arena = read("../src/game/arena-pilot.js");
  const courtyard = read("../src/game/courtyard-pilot.js");
  const horse = read("../src/game/horse.js");
  const html = read("../index.html");

  // ui.js: ui-compass 재수출 + 원형 나침반 갱신에 실제 사용
  const ci = ui.match(/import \{([\s\S]*?)\} from "\.\/ui-compass\.js\?v=\d+"/);
  assert.ok(ci, "ui.js 가 ui-compass.js import");
  for (const sym of ["compassDialRotationDeg", "compassObjectiveMarker", "compassHeading", "compassRelativeAngle",
    "compassPointName", "compactTechniqueLabel", "edgeMarkerRatio"])
    assert.ok(ci![1].includes(sym), `ui.js import 에 ${sym}`);
  for (const sym of ["compassDialRotationDeg", "compassObjectiveMarker", "compactTechniqueLabel"])
    assert.match(ui, new RegExp(`\\b${sym}\\(`), `ui.js 가 ${sym} 사용`);
  for (const sym of ["compassDialRotationDeg", "compassObjectiveMarker", "compactTechniqueLabel", "shortArtName"])
    assert.match(uiCompass, new RegExp(`export (?:const|function) ${sym}\\b`), `ui-compass export ${sym}`);
  // 나침반 탭 → 지도 열기 (openMap/closeMap), 왼쪽 btnMap 과 같은 동작
  const mapImport = ui.match(/import \{([^}]*)\} from "\.\/map\.js\?v=\d+"/);
  assert.ok(mapImport && /\bopenMap\b/.test(mapImport[1]) && /\bcloseMap\b/.test(mapImport[1]), "ui.js 가 map.js 의 openMap·closeMap import");
  assert.match(ui, /compassBtn\.addEventListener\("click",[\s\S]*?toggleMap\(\)/);
  assert.match(ui, /if \(S\.mapOpen\) closeMap\(\); else openMap\(\);/);
  // 퀘스트 칩 펼침 토글
  assert.match(ui, /\$\("questLine"\)\.addEventListener\("click",[\s\S]*?toggleQuestPanel\(\);[\s\S]*?classList\.toggle\("expanded"\)/);
  assert.match(ui, /questText\.textContent = shown\.join\("\\n"\)/);
  // 무장/초식 라벨
  assert.match(ui, /p\.armed \? "⚔ 무장" : "🕊 비무장"/);
  assert.match(ui, /compactTechniqueLabel\(\{ plan, cd: p\.techniqueCd \|\| 0, armed: p\.armed, energy: p\.energy \}\)/);
  // 목표 방향 거점 계산: storyObjectiveHubId + hubWorldPos
  assert.match(ui, /import \{[^}]*\bstoryObjectiveHubId\b[^}]*\} from "\.\/story\.js\?v=\d+"/);
  assert.match(ui, /import \{[^}]*\bhubWorldPos\b[^}]*\} from "\.\/data\.js\?v=\d+"/);
  assert.match(ui, /export function compassObjectiveTarget\(pw\)/);

  // showInfoCard: ui.js export ↔ actions/arena/courtyard/horse import·사용
  assert.match(ui, /export function showInfoCard\(showMenu, title, text\)/);
  for (const [name, src] of [["actions.js", actions], ["arena-pilot.js", arena], ["courtyard-pilot.js", courtyard], ["horse.js", horse]] as const) {
    assert.match(src, /import \{[^}]*\bshowInfoCard\b[^}]*\} from "\.\/ui\.js\?v=\d+"/, `${name} showInfoCard import`);
    assert.match(src, /\bshowInfoCard\(showMenu,/, `${name} showInfoCard 사용`);
  }

  // textures.js export ↔ main.js import·사용
  for (const sym of ["checkAndRestoreProceduralTextures", "debugEvictProceduralCanvases", "isCanvasBlank",
    "proceduralCanvasHealth", "textureStats"]) {
    assert.match(textures, new RegExp(`export (?:function|const) ${sym}\\b`), `textures.js export ${sym}`);
  }
  const ti = main.match(/import \{([\s\S]*?)\} from "\.\/textures\.js\?v=\d+"/);
  assert.ok(ti, "main.js textures.js import");
  for (const sym of ["checkAndRestoreProceduralTextures", "debugEvictProceduralCanvases", "isCanvasBlank",
    "proceduralCanvasHealth", "textureStats"])
    assert.ok(ti![1].includes(sym), `main.js import 에 ${sym}`);
  for (const sym of ["checkAndRestoreProceduralTextures(", "debugEvictProceduralCanvases(", "isCanvasBlank(", "proceduralCanvasHealth(", "textureStats("])
    assert.ok(main.includes(sym), `main.js 사용 ${sym}`);

  // ?v= 단일 토큰: index.html = main.js = 새 토큰(>202612310830)이고 ui-compass 도 같은 값
  const idxVers = new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  const mainVers = new Set((main.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.equal(idxVers.size, 1, "index.html ?v= 단일");
  assert.equal(mainVers.size, 1, "main.js ?v= 단일");
  assert.deepEqual([...idxVers], [...mainVers], "index.html 과 main.js ?v= 같다");
  const v = [...mainVers][0];
  assert.ok(Number(v) > 202612310830, `?v=${v} 는 202612310830 보다 커야 한다`);
  const uiVers = new Set((ui.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...uiVers], [v], "ui.js ?v= 도 같다");
});

// ---------- 6. 중복 메시지 제거 계약 ----------
test("중복 메시지 제거: NPC 인사말·목인/생활키트 설명·인물 살펴보기·말 상태 토스트 중복 0 (메뉴 안 카드로)", () => {
  const actions = read("../src/game/actions.js");
  const arena = read("../src/game/arena-pilot.js");
  const courtyard = read("../src/game/courtyard-pilot.js");
  const horse = read("../src/game/horse.js");
  // NPC 메뉴 머리말에 인사말이 이미 보이므로 "말을 건다" 토스트 옵션 제거
  assert.ok(!/label: "말을 건다", fn: \(\) => toast\(/.test(actions), "NPC '말을 건다' 중복 토스트 제거");
  assert.ok(!/label: `💬 \$\{n\.profile\.name\}에게 말을 건다`, fn: \(\) => toast\(/.test(actions),
    "인물 살펴보기 '말을 건다' 토스트 제거");
  assert.match(actions, /showMenu\(`\$\{npcCallName\(n\)\}\$\{growthLabel\}: “\$\{greeting\}”`, opts\);/,
    "NPC 메뉴 머리말 인사말 유지 (대화는 메뉴 안에서)");
  assert.match(actions, /if \(opts\.length === 0\) \{\s*showMenu\(`\$\{npcCallName\(n\)\}: “\$\{greeting\}”`, \[\{ label: "✓ 알겠다"/,
    "할 말이 없는 NPC 도 메뉴 안 대화 카드");
  // 목인·생활키트 설명: 토스트 대신 메뉴 안 카드
  assert.match(arena, /\{ label: "💬 목인에 대해", fn: \(\) => showInfoCard\(showMenu,/);
  assert.ok(!/\{ label: "💬 목인에 대해", fn: \(\) => toast\(/.test(arena), "목인 설명 토스트 제거");
  assert.ok(courtyard.includes("showInfoCard(showMenu,"), "생활키트 설명은 메뉴 안 카드");
  assert.ok(!/label: "(?:💬 [^"]+에 대해)?"[^"]*에 대해", fn: \(\) => toast\(/.test(courtyard));
  assert.ok(!/💬 (?:약초밭|연단로|다탁|바둑판|좌판|골동품 좌판|매화장|궁도 사대|주석비)에 대해", fn: \(\) => toast\(/.test(courtyard),
    "생활키트 '~에 대해' 토스트 제거");
  assert.match(courtyard, /💬 기원 패말에 대해[\s\S]{0,120}showInfoCard\(showMenu, "💬 기원 패말에 대해"/);
  // 말 상태: 메뉴 머리말/라벨에 이미 보이므로 같은 줄 토스트 제거
  assert.ok(!/fn: \(\) => toast\(horseStatusLine\(h\)/.test(horse), "말 상태 중복 토스트 제거");
  assert.match(horse, /showInfoCard\(showMenu, `🐎 \$\{h\.name\} 상태`, horseStatusLine\(h\) \+/);
  assert.match(horse, /showMenu\(`\$\{horseStatusLine\(h\)\} · 누적 기승 \$\{rideDistanceText\(h\.distanceMeters\)\} · 속도 \$\{speedRatioText\(horseSpeed\(h\)\)\}/);
  // 짧은 결과 피드백은 유지 (예: 목인 항수 결과·문파 입문 완료)
  assert.match(arena, /toast\(`🥋 \$\{flavor\} \$\{tail\}/, "목인 수련 결과 피드백 유지");
  assert.match(read("../src/game/sects.js"), /toast\(`🏯 \$\{sect\.name\}에 입문했다\./, "문파 입문 완료 피드백 유지");
});

// ---------- 7. 텍스처 복구 배선 계약 ----------
test("텍스처 복구 배선: refreshRenderState({force}) · visibilitychange force:false · rAF×2+300ms 재점검 · webglcontextrestored/pageshow force · 검수 훅", () => {
  const main = read("../src/game/main.js");
  const textures = read("../src/game/textures.js");
  // refreshRenderState 시그니처 + 무조건 전 텍스처 needsUpdate 하던 옛 루프 제거
  assert.match(main, /export function refreshRenderState\(\{ reason = "resume", force = false \} = \{\}\)/);
  assert.ok(!/for \(const tex of textures\) tex\.needsUpdate = true;/.test(main), "옛 무조건 needsUpdate 루프 제거");
  assert.match(main, /\} else \(force\) \{|if \(force\) \{/, "force 일 때만 씬 재질·텍스처 순회");
  // force 경로: resetPostTargets/resize/checkAndRestore(force)/shadow map dispose/updateSky
  assert.match(main, /resetPostTargets\(\);/);
  assert.match(main, /resize\(\);/);
  assert.match(main, /const recovery = checkAndRestoreProceduralTextures\(\{ force \}\);/);
  assert.match(main, /if \(sun\.shadow\.map\) \{ sun\.shadow\.map\.dispose\(\); sun\.shadow\.map = null; \}/);
  assert.match(main, /if \(isCanvasImage\(tex\.image\)\) \{[\s\S]*?isCanvasBlank\(tex\.image\)[\s\S]*?repaintCanvas/,
    "빈 캔버스 텍스처는 재그리기 훅/스킵으로 보호");
  assert.match(main, /updateSky\(\);/);
  // 이벤트: contextrestored/pageshow(force:true) · visibilitychange(force:false)+scheduleResumeRecheck
  assert.match(main, /canvas\.addEventListener\("webglcontextrestored", \(\) => \{\s*glContextLost = false;\s*refreshRenderState\(\{ reason: "webglcontextrestored", force: true \}\);/);
  assert.match(main, /addEventListener\("pageshow", \(e\) => \{\s*if \(e\.persisted\) refreshRenderState\(\{ reason: "pageshow", force: true \}\);/);
  assert.match(main, /refreshRenderState\(\{ reason: "visible", force: false \}\);\s*scheduleResumeRecheck\(\);/);
  assert.match(main, /export function scheduleResumeRecheck\(\)/);
  assert.match(main, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => \{[\s\S]*?checkAndRestoreProceduralTextures\(\{ force: false \}\);/,
    "rAF ×2 안전 재점검");
  assert.match(main, /if \(resumeRecheckTimer\) clearTimeout\(resumeRecheckTimer\);[\s\S]*?setTimeout\(\(\) => \{[\s\S]*?checkAndRestoreProceduralTextures\(\{ force: false \}\);[\s\S]*?\}, 300\);/,
    "~300ms 1회 재점검 + 타이머 중복 방지");
  // 검수 훅
  assert.match(main, /window\.__testTextureRecovery = \{/);
  for (const k of ["evict:", "simulateOldReupload:", "check:", "refresh:", "health:", "stats:"])
    assert.ok(main.includes(k), `__testTextureRecovery.${k}`);
  // textures.js: 새 캔버스 생성·교체·needsUpdate, 건강한 캔버스는 스킵, force 때만 노멀맵 재업로드
  assert.match(textures, /export function checkAndRestoreProceduralTextures\(\{ force = false \} = \{\}\)/);
  assert.match(textures, /if \(!force && !blank\) continue;/);
  assert.match(textures, /const fresh = paintProceduralCanvas\(kind\);/);
  assert.match(textures, /tex\.image = fresh;\s*tex\.needsUpdate = true;/);
  assert.match(textures, /if \(force\) \{\s*for \(const tex of normalTexCache\.values\(\)\) \{ tex\.needsUpdate = true;/);
  // 다른 절차 CanvasTexture 들의 재그리기 훅 (빈 캔버스를 GPU에 덮어쓰지 않게)
  for (const [name, rel] of [["scene.js", "../src/game/scene.js"], ["contact-shadow.js", "../src/game/contact-shadow.js"],
    ["building-ao.js", "../src/game/building-ao.js"], ["courtyard-kits.js", "../src/game/courtyard-kits.js"],
    ["hero-mesh.js", "../src/game/hero-mesh.js"]] as const) {
    assert.match(read(rel), /repaintCanvas\s*=/, `${name} repaintCanvas 훅`);
  }
  assert.match(read("../src/game/scene.js"), /function canvasTextureWithRepaint\(w, h, paint\)/);
});
