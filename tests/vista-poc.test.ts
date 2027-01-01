// tests/vista-poc.test.ts — 16절 천하 주유·절경 조망 PoC (무한 황학루 5층 발코니)
//  · vista-core 순수 로직: 영역/고도/시선 판정(1~4층 오작동 0), 1.5초 정지 트리거,
//    이동·전투·다운 즉시 부드러운 해제, 날씨별 안개 배율(맑음 vs 폭우·짙은 안개 70%),
//    강호 명승 화첩(vistaBook) 중복 방지·직렬화, 기력 회복 속도·상한
//  · 배선 계약: main·ui·save·index.html 최소 변경, 보호 파일 무수정, ?v= 하드코딩 0
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  YELLOW_CRANE, YELLOW_CRANE_FLOORS, localToWorld,
} from "../src/game/multifloor-core.js";
import {
  VISTA_POINTS, VISTA_DWELL_SEC, VISTA_BLEND_IN_SEC, VISTA_BLEND_OUT_SEC,
  VISTA_FOG_OPEN, VISTA_BAD_WEATHER_OPEN, VISTA_QI_RECOVER_RATE,
  vistaPointById, vistaPhaseOf, vistaBannerFor, matchVistaPoint,
  createVistaState, stepVistaState, computeVistaFogFactor,
  recordVistaDiscovery, sanitizeVistaBook, serializeVistaBook, vistaDiscovered,
  computeVistaRecovery,
} from "../src/game/vista-core.js";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const TOP = YELLOW_CRANE_FLOORS[YELLOW_CRANE_FLOORS.length - 1];
const POINT = VISTA_POINTS[0];
const VIEW_YAW = Math.PI / 2; // 시선 전방 -(sin,cos) = (-1, 0) = 월드 -x
const FLOOR_WORLD_Y = (floor: number) => YELLOW_CRANE.baseY + YELLOW_CRANE_FLOORS[floor - 1].y;
/** 건물 로컬 (lx, lz) → 거점 월드 xz */
const atLocal = (lx: number, lz: number, y = FLOOR_WORLD_Y(5), yaw = VIEW_YAW, hubId = "wuhan") => {
  const w = localToWorld(lx, lz, YELLOW_CRANE);
  return { hubId, x: w.x, y, z: w.z, yaw };
};

// ---------- 1. 데이터·좌표 ----------
test("첫 절경 항목은 무한 황학루 · 장강 조망 — 시구·시간대 부제·좌표를 multifloor-core에서 계산", () => {
  assert.equal(POINT.id, "wuhan_yellow_crane");
  assert.equal(POINT.hubId, YELLOW_CRANE.hubId);
  assert.equal(POINT.name, "황학루 · 장강 조망");
  assert.equal(POINT.poem, "황학이 한 번 떠난 뒤 돌아오지 않으니, 천 년 흰 구름만 유유히 흐르네.");
  assert.deepEqual({ ...POINT.phases }, {
    dawn: "새벽 운해", noon: "정오 청명", sunset: "노을 적강", night: "밤 등불",
  });
  // 5층 발코니 정면 중앙: local (0, 11.625) → world [167.575, 24.25, -156.8]
  const center = localToWorld(0, (TOP.coreD / 2 + TOP.balconyD / 2) / 2, YELLOW_CRANE);
  assert.ok(near(POINT.anchor.x, 167.575) && near(POINT.anchor.x, center.x), "anchor x = 167.575");
  assert.ok(near(POINT.anchor.z, -156.8) && near(POINT.anchor.z, center.z), "anchor z = -156.8");
  assert.ok(near(POINT.anchor.y, 24.25) && near(POINT.anchor.y, 6.41 + TOP.y), "anchor y = 24.25");
  assert.deepEqual({ ...POINT.facing }, { x: -1, z: 0 }, "바라보는 시선은 월드 -x");
  assert.equal(POINT.floor, 5);
  assert.ok(POINT.cloud.layers.length >= 1 && POINT.cloud.layers.length <= 2, "운해 띠 1~2장");
  // 다른 절경(화산 관일대·무당 금정 등)을 한 항목만 더하면 확장되는 배열 형태
  assert.equal(POINT.id, vistaPointById("wuhan_yellow_crane")?.id);
  assert.equal(vistaPointById("nope"), null);
});

test("시간대 부제: 새벽/정오/노을/밤 경계", () => {
  assert.equal(vistaPhaseOf(6), "dawn");
  assert.equal(vistaPhaseOf(12), "noon");
  assert.equal(vistaPhaseOf(18), "sunset");
  assert.equal(vistaPhaseOf(21), "night");
  assert.equal(vistaPhaseOf(2), "night");
  assert.equal(vistaBannerFor(POINT, 18 * 60).phaseLabel, "노을 적강");
  assert.equal(vistaBannerFor("wuhan_yellow_crane", 21 * 60).phaseLabel, "밤 등불");
  assert.equal(vistaBannerFor("wuhan_yellow_crane", 6 * 60 + 30).phaseLabel, "새벽 운해");
  assert.equal(vistaBannerFor("wuhan_yellow_crane", 12 * 60).phaseLabel, "정오 청명");
  assert.equal(vistaBannerFor("nope", 0), null);
});

// ---------- 2. 영역·고도·시선 판정 ----------
test("5층 발코니 정면·측면에서만 일치, 1~4층·실내·지면·다른 거점은 불일치", () => {
  // 정면 발코니 중앙 · 난간 앞쪽
  assert.equal(matchVistaPoint({ hubId: "wuhan", x: 167.575, y: 24.25, z: -156.8, yaw: VIEW_YAW })?.id, POINT.id);
  assert.equal(matchVistaPoint(atLocal(0, 12.4))?.id, POINT.id, "난간 바로 앞");
  assert.equal(matchVistaPoint(atLocal(-18.5, 11.5))?.id, POINT.id, "정면 왼쪽 끝 여유");
  // 측면 발코니 앞쪽
  assert.equal(matchVistaPoint(atLocal(19.2, 8))?.id, POINT.id, "오른쪽 측면 발코니");
  assert.equal(matchVistaPoint(atLocal(-19.2, 5))?.id, POINT.id, "왼쪽 측면 발코니");
  // 1~4층은 같은 발코니 위치라도 고도가 달라 오작동하지 않는다
  for (let floor = 1; floor <= 4; floor++)
    assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(floor))), null, `${floor}층 비활성`);
  // 5층 실내(몸통 안)·계단실·뒤편 발코니·측면 뒤쪽은 제외
  assert.equal(matchVistaPoint(atLocal(0, 5)), null, "5층 실내");
  assert.equal(matchVistaPoint(atLocal(0, 10.2)), null, "벽 안쪽");
  assert.equal(matchVistaPoint(atLocal(0, -11.5)), null, "뒤편 발코니");
  assert.equal(matchVistaPoint(atLocal(19.2, -6)), null, "측면 발코니 뒤쪽");
  assert.equal(matchVistaPoint(atLocal(19.2, 1.0)), null, "측면 여유 밖");
  // 지면·지붕 위(경공)·허공
  assert.equal(matchVistaPoint(atLocal(0, 15.2, -0.19)), null, "1층 마당");
  assert.equal(matchVistaPoint(atLocal(0, 11.6, 60)), null, "지붕 위 하늘");
  assert.equal(matchVistaPoint({ hubId: "wuhan", x: 0, y: 24.25, z: 0, yaw: VIEW_YAW }), null, "멀리");
  // 다른 거점·야외(hubId 없음)·비유한 좌표
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), VIEW_YAW, "luoyang")), null, "비-조망 거점");
  assert.equal(matchVistaPoint({ hubId: null, x: 167.575, y: 24.25, z: -156.8, yaw: VIEW_YAW }), null);
  assert.equal(matchVistaPoint({ hubId: "wuhan", x: NaN, y: 24.25, z: -156.8, yaw: VIEW_YAW }), null);
  assert.equal(matchVistaPoint(null as any), null);
});

test("시선 판정: -x를 등지면 해제, ±75° 안쪽만", () => {
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), -VIEW_YAW)), null, "정반대(+x)");
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), 0)), null, "남쪽(+z)");
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), VIEW_YAW - 1.0))?.id, POINT.id, "왼쪽 57°");
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), VIEW_YAW + 1.2))?.id, POINT.id, "오른쪽 69°");
  assert.equal(matchVistaPoint(atLocal(0, 11.625, FLOOR_WORLD_Y(5), VIEW_YAW + 1.45)), null, "오른쪽 83° 밖");
});

// ---------- 3. 정지 감상 상태 기계 ----------
test("1.5초 무이동 정지 뒤 활성 — blend는 1.2초에 걸쳐 완만히 1", () => {
  let st: any = createVistaState();
  assert.equal(VISTA_DWELL_SEC, 1.5);
  st = stepVistaState(st, { point: POINT }, 1.0);
  assert.equal(st.active, false); assert.equal(st.dwell, 1.0); assert.ok(st.blend === 0);
  st = stepVistaState(st, { point: POINT }, 0.49);
  assert.equal(st.active, false); assert.ok(near(st.dwell, 1.49));
  st = stepVistaState(st, { point: POINT }, 0.02);
  assert.equal(st.active, true, "1.5초 경과 → 활성");
  assert.equal(st.justActivated, true);
  assert.ok(near(st.blend, 0.02 / VISTA_BLEND_IN_SEC), "활성 프레임부터 blend 상승");
  // 1.2초 더 → blend 1 (상한)
  st = stepVistaState(st, { point: POINT }, 1.3);
  assert.ok(near(st.blend, 1) && st.active);
  assert.equal(st.justActivated, false);
  assert.equal(st.id, POINT.id);
});

test("이동·전투·다운·메뉴는 즉시 활성 해제, blend는 0.3초에 걸쳐 부드럽게 0", () => {
  const grown = stepVistaState(createVistaState(), { point: POINT }, 5);
  assert.equal(grown.active, true); assert.ok(near(grown.blend, 1));
  for (const flag of ["moving", "combat", "downed", "blocked"]) {
    const off = stepVistaState(grown, { point: POINT, [flag]: true }, 0.05);
    assert.equal(off.active, false, `${flag}: 즉시 비활성`);
    assert.equal(off.dwell, 0, `${flag}: 정지 시간 초기화`);
    assert.ok(off.blend > 0 && off.blend < 1, `${flag}: blend는 부드럽게 감소`);
    assert.ok(near(off.blend, 1 - 0.05 / VISTA_BLEND_OUT_SEC));
    const done = stepVistaState(off, { point: POINT, [flag]: true }, 5);
    assert.equal(done.blend, 0); assert.equal(done.id, null);
  }
  // 이동 1프레임으로도 1.5초를 새로 세야 한다
  let st = stepVistaState(createVistaState(), { point: POINT }, 1.4);
  st = stepVistaState(st, { point: POINT, moving: true }, 0.02);
  st = stepVistaState(st, { point: POINT }, 0.2);
  assert.equal(st.active, false, "이동 후 정지 시간 재적립");
  // 영역 이탈(point=null)도 즉시 해제
  const out = stepVistaState(grown, { point: null }, 0.02);
  assert.equal(out.active, false);
});

// ---------- 4. 날씨별 안개 개방 ----------
test("안개 배율: 맑음은 0.22까지 크게, 폭우·눈·짙은 안개는 개방량의 70%만", () => {
  assert.equal(computeVistaFogFactor(0, "clear"), 1, "조망 전에는 날씨 안개 그대로");
  assert.ok(near(computeVistaFogFactor(1, "clear"), 1 - VISTA_FOG_OPEN), "맑음 = 밀도 22%");
  assert.ok(near(computeVistaFogFactor(1, "clear"), 0.22));
  const clearOpen = 1 - computeVistaFogFactor(1, "clear");
  for (const kind of ["rain", "storm", "snow", "fog"]) {
    const bad = computeVistaFogFactor(1, kind);
    const badOpen = 1 - bad;
    assert.ok(near(badOpen / clearOpen, VISTA_BAD_WEATHER_OPEN, 1e-9), `${kind}: 개방량 70%`);
    assert.ok(near(bad, 1 - VISTA_FOG_OPEN * 0.7, 1e-9), `${kind}: 배율 0.454`);
    // 같은 날씨라도 조망은 아무것도 안 한 것보다는 열려 있어야 한다
    assert.ok(bad < 1 && bad > computeVistaFogFactor(1, "clear"));
  }
  // 흐림·황사는 사이값
  assert.ok(computeVistaFogFactor(1, "cloudy") > computeVistaFogFactor(1, "clear"));
  assert.ok(computeVistaFogFactor(1, "cloudy") < computeVistaFogFactor(1, "rain"));
  // blend 부분 진행은 선형, 효과 객체 입력도 허용
  assert.ok(near(computeVistaFogFactor(0.5, "clear"), 1 - VISTA_FOG_OPEN * 0.5));
  assert.ok(near(computeVistaFogFactor(1, { kind: "rain" }), computeVistaFogFactor(1, "rain")));
  assert.ok(near(computeVistaFogFactor(1, { weatherKind: "fog" }), computeVistaFogFactor(1, "fog")));
  assert.equal(computeVistaFogFactor(-1, "clear"), 1);
  assert.equal(computeVistaFogFactor(2, "clear"), computeVistaFogFactor(1, "clear"), "blend 상한 1");
  assert.equal(computeVistaFogFactor(1, "unknown"), computeVistaFogFactor(1, "clear"));
});

// ---------- 5. 강호 명승 화첩 ----------
test("vistaBook: 최초 발견만 added, 중복 방문은 visits만 — 입력 불변·직렬화 안전", () => {
  const first = recordVistaDiscovery({ faction: "nangin" }, POINT.id, 360);
  assert.equal(first.added, true);
  assert.deepEqual(first.vistaBook[POINT.id], { discoveredAtGameMin: 360, visits: 1 });
  assert.equal((first.save as any).faction, "nangin");
  assert.equal((first.save as any).vistaBook[POINT.id].discoveredAtGameMin, 360);
  assert.equal(({} as any).vistaBook, undefined, "입력 객체는 변형하지 않는다");
  // 두 번째 발견: added=false, 시각 유지, visits +1
  const second = recordVistaDiscovery(first.save, POINT.id, 900);
  assert.equal(second.added, false, "중복 기록 방지");
  assert.deepEqual(second.vistaBook[POINT.id], { discoveredAtGameMin: 360, visits: 2 });
  assert.equal(recordVistaDiscovery(first.save, "unknown_vista", 1).added, false);
  assert.ok(vistaDiscovered(first.vistaBook, POINT.id));
  assert.equal(vistaDiscovered(first.vistaBook, "unknown_vista"), false);
  // 직렬화: 평범한 JSON 객체, 모르는 키·깨진 값 제거, 왕복 동일
  const dirty = {
    [POINT.id]: { discoveredAtGameMin: 360.4, visits: 2, junk: "x" },
    bogus: { discoveredAtGameMin: 1, visits: 1 },
    broken: "not-an-object",
  };
  const clean = serializeVistaBook(dirty);
  assert.deepEqual(Object.keys(clean), [POINT.id]);
  assert.deepEqual(clean[POINT.id], { discoveredAtGameMin: 360, visits: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(clean)), clean, "JSON 직렬화 왕복");
  assert.deepEqual(sanitizeVistaBook(null), {});
  assert.deepEqual(sanitizeVistaBook([1, 2, 3]), {});
  assert.deepEqual(sanitizeVistaBook({ [POINT.id]: { discoveredAtGameMin: "x", visits: -5 } }),
    { [POINT.id]: { discoveredAtGameMin: 0, visits: 1 } });
});

// ---------- 6. 조용한 감상 회복 ----------
test("기력 회복: 초당 1.2 소량, maxQi 상한, 음수 dt·비정상값 안전", () => {
  assert.equal(VISTA_QI_RECOVER_RATE, 1.2);
  const a = computeVistaRecovery(1, 50, 100);
  assert.ok(near(a.qi, 51.2) && near(a.gained, 1.2) && a.capped === false);
  const long = computeVistaRecovery(10, 50, 100);
  assert.ok(near(long.qi, 62), "속도 제한(10초 = 12)");
  const full = computeVistaRecovery(10, 99.5, 100);
  assert.equal(full.qi, 100, "상한 초과 없음");
  assert.ok(near(full.gained, 0.5) && full.capped === true);
  assert.deepEqual(computeVistaRecovery(5, 100, 100), { qi: 100, gained: 0, capped: false });
  assert.deepEqual(computeVistaRecovery(-3, 50, 100), { qi: 50, gained: 0, capped: false });
  assert.deepEqual(computeVistaRecovery(NaN, 50, 100), { qi: 50, gained: 0, capped: false });
  assert.equal(computeVistaRecovery(1, 50, 0).qi, 0);
});

// ---------- 7. 배선·보호 계약 ----------
test("배선: main이 vista-core/vista-scene를 연결하고 다른 거점·야외에서는 blend 0으로 원복", () => {
  const main = read("src/game/main.js");
  assert.match(main, /from "\.\/vista-core\.js"/);
  assert.match(main, /from "\.\/vista-scene\.js"/);
  assert.match(main, /updateSky\(\);\n  stepVistaFrame\(dt\);/, "updateSky 뒤 조망 판정");
  assert.match(main, /applyVistaCamera\(dt, camera, \{ camYaw, camPitch, blend: vistaState\.blend \}\)/, "조망 FOV 보간");
  assert.match(main, /S\.locationId !== "wuhan"/, "무한이 아니면 조망 비활성");
  assert.match(main, /blend: 0, active: false, point: null/, "비-조망 거점에서 안개 원복");
  assert.match(main, /recordVistaDiscovery\(S, vistaPoint\.id, S\.gameMin\)/);
  assert.match(main, /명승 기록 —/, "최초 발견 토스트");
  assert.match(main, /computeVistaRecovery\(dt, p\.energy, p\.maxEnergy \|\| 100\)/);
  assert.match(main, /window\.__testVistaState/, "검수 훅");
  assert.match(main, /if \(q\.get\("vista"\) === "0"\) out\.vistaOff = true;/, "A/B 캡처 파라미터");
  const ui = read("src/game/ui.js");
  assert.match(ui, /export function updateVistaHud\(v\)/);
  assert.match(ui, /vistaBannerName/);
  assert.match(ui, /vistaPhotoBtn/);
  assert.match(ui, /classList\.toggle\("vista-photo", pm\)/);
  const scene = read("src/game/vista-scene.js");
  assert.match(scene, /computeVistaFogFactor/, "날씨 안개 배율");
  assert.match(scene, /scene\.fog\.density \*= factor/, "안개 밀도 개방");
  assert.match(scene, /skyUniforms\.fogVeil\.value \*= factor/, "원경 휘장 개방");
  assert.match(scene, /new THREE\.ShaderMaterial/, "절차적 운해 셰이더");
  assert.doesNotMatch(scene, /new THREE\.CanvasTexture|TextureLoader/, "새 텍스처 0장");
  assert.ok(scene.includes("cloudGroup.visible = visible"), "해제 시 운해 숨김");
  assert.match(scene, /VISTA_CAM_YIELD_SEC/);
  assert.match(scene, /if \(photoMode && \(!photoAllowed/, "전투·피해·이동 안전 복귀");
});

test("저장: save.js가 vistaBook을 검증·복구·기록·복원하고 구버전 세이브는 빈 화첩", () => {
  const save = read("src/game/save.js");
  assert.match(save, /import \{ sanitizeVistaBook, serializeVistaBook \} from "\.\/vista-core\.js"/);
  assert.match(save, /vistaBook: serializeVistaBook\(S\.vistaBook\)/);
  assert.match(save, /S\.vistaBook = sanitizeVistaBook\(data\.vistaBook\)/);
  assert.match(save, /data\.vistaBook !== undefined/);
  assert.match(save, /dropIf\("vistaBook"/);
  assert.match(read("src/game/state.js"), /vistaBook: \{\}/);
  assert.match(read("src/game/main.js"), /S\.vistaBook = \{\};/);
});

test("index.html: 배너·카메라 버튼·스크린샷 모드 DOM/CSS — HUD 숨김·탭 복귀·모바일 겹침 0 설계", () => {
  const html = read("index.html");
  for (const id of ["vistaBanner", "vistaBannerName", "vistaBannerPhase", "vistaBannerPoem",
    "vistaPhotoBtn", "vistaPhotoCatcher", "vistaPhotoHint"])
    assert.ok(html.includes(`id="${id}"`), `#${id} 요소`);
  assert.match(html, /#vistaBanner \{[^}]*bottom:calc\(356px \+ env\(safe-area-inset-bottom\)\)/s,
    "390×844에서 무장 버튼(상단 502px) 위 자리 — 겹침 0");
  assert.match(html, /body\.vista-photo #touch/, "스크린샷 모드에서 조이스틱·터치 버튼 숨김");
  assert.match(html, /body\.vista-photo #compass/);
  assert.match(html, /body\.vista-photo #vistaBanner/);
  assert.match(html, /body\.vista-photo #vistaPhotoBtn/);
  assert.match(html, /body\.vista-photo #vistaPhotoCatcher \{ display:block; \}/, "화면 아무 곳이나 탭 캐처");
  assert.match(html, /#vistaPhotoHint[^}]*animation:vistaHintFade/s, "복귀 힌트 자동 페이드");
  // 기존 1인칭·버튼·나침반 CSS는 그대로 유지
  assert.match(html, /body\.first-person #joyBase \{ opacity:\.45; \}/);
  assert.ok(html.includes('id="compass"') && html.includes('id="joyBase"') && html.includes('id="btnAtk"'));
});

test("보호 파일 무수정·?v= 하드코딩 0 — 새 모듈은 THREE·DOM 의존 없음(vista-core)", () => {
  const core = read("src/game/vista-core.js");
  assert.ok(!/from "three|document\.|window\.|new THREE/.test(core), "vista-core는 순수 로직");
  for (const rel of ["index.html", "src/game/vista-core.js", "src/game/vista-scene.js",
    "src/game/main.js", "src/game/ui.js", "src/game/save.js", "src/game/state.js"])
    assert.ok(!/\?v=/.test(read(rel)), `${rel}: ?v= 하드코딩 0`);
  // 병렬 작업 보호 파일은 이 PoC가 손대지 않는다(내용 해시 대신 존재·무참조 계약)
  const scene = read("src/game/vista-scene.js");
  assert.ok(!/city-themes|city-avenue-pilot|luoyang-|hub-layout/.test(scene + core), "보호 모듈 무참조");
});
