// 카메라 하늘 올려다보기 해금 회귀 테스트 — 2026-12-30
// 사용자 제보: "매화장 위에를 보고싶은데 각도가 막혀서 위로 안되네"
//  · 기존 input.js 는 camPitch 를 [0.05, 1.25] 로 막아 위쪽(+각) 시점이 수학적으로 불가능했다.
//  · 이제 camPitch ∈ [CAM_PITCH_MIN(-0.82 ≈ -47°), CAM_PITCH_MAX(1.25)] 이고,
//    pitch<0 이면 카메라는 지면 위 CAM_FLOOR_CLEARANCE(0.72m) 이상에 머물며 시선만 위로 꺾인다.
//
// 검증 범위:
//  1) 상수·클램프 — CAM_PITCH_MIN=-0.82 / MAX=1.25 / 기본 0.42 유지
//  2) pitch ≥ 0 구간은 예전 궤도 공식과 소수점까지 동일 (회귀 0)
//  3) pitch=0 경계에서 위치·주시점·기울기까지 매끄러운 연속 (스냅·팝 없음)
//  4) pitch 0 → -0.82 로 갈 때 실제 시선 앙각이 단조 증가 · 최대 ~42° 하늘 · 화면 위끝 > 65°
//  5) 카메라 y >= 지면 + 0.70 (평지·5.38m 테라스·공중 점프 모두) — 땅 속 클리핑 0
//  6) 배선 계약 — input.js(setCamPitch·포인터 드래그) 가 clampCamPitch 를 쓰고 드래그 극성 유지,
//     main.js 가 computeOrbitCamera 로 카메라를 배치, ?v= 캐시 버스터 단일
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAM_PITCH_MIN, CAM_PITCH_MAX, CAM_DEFAULT_PITCH, CAM_TARGET_HEIGHT,
  CAM_FLOOR_CLEARANCE, CAM_LOOKUP_COMPRESS, clampCamPitch, computeOrbitCamera,
} from "../src/game/camera-orbit.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const flat = { x: 10, y: 0, z: -23, yaw: 0.7, dist: 9.5, groundAt: () => 0 };
const DEG = 180 / Math.PI;

/** 카메라 → 주시점 실제 시선의 수평선 위 앙각(rad). */
function viewElevation(c: any) {
  const dx = c.lookX - c.camX, dy = c.lookY - c.camY, dz = c.lookZ - c.camZ;
  return Math.atan2(dy, Math.hypot(dx, dz));
}

// ── 1. 상수·클램프 ────────────────────────────────────────────────
test("카메라 한계 상수: CAM_PITCH_MIN=-0.82(≈-47° 하늘) · CAM_PITCH_MAX=1.25(≈+71.6° 유지) · 기본 0.42 유지", () => {
  assert.equal(CAM_PITCH_MIN, -0.82);
  assert.equal(CAM_PITCH_MAX, 1.25);
  assert.equal(CAM_DEFAULT_PITCH, 0.42);
  assert.equal(CAM_TARGET_HEIGHT, 1.7);
  assert.ok(CAM_FLOOR_CLEARANCE >= 0.70, "최저 카메라 높이 >= 지면+0.70");
  assert.equal(CAM_FLOOR_CLEARANCE, 0.72);
  assert.ok(CAM_LOOKUP_COMPRESS >= 0 && CAM_LOOKUP_COMPRESS < 0.2);
  // -0.82 rad ≈ -47°, 1.25 rad ≈ +71.6°
  assert.ok(Math.abs(-0.82 * DEG - -46.98) < 0.1);
  assert.ok(Math.abs(1.25 * DEG - 71.62) < 0.1);
  // 클램프
  assert.equal(clampCamPitch(-5), CAM_PITCH_MIN);
  assert.equal(clampCamPitch(9), CAM_PITCH_MAX);
  assert.equal(clampCamPitch(-0.34), -0.34);
  assert.equal(clampCamPitch(0.42), 0.42);
  assert.equal(clampCamPitch(NaN), CAM_DEFAULT_PITCH);
});

// ── 2. pitch ≥ 0 회귀 0 (예전 공식과 완전히 동일) ─────────────────
test("pitch ≥ 0 구간은 예전 궤도 공식과 소수점까지 동일하다 (내려다보기 동작 불변)", () => {
  const yaws = [0, 0.7, Math.PI / 2, Math.PI, -2.1];
  const pitches = [0, 0.05, 0.2, 0.42, 0.8, 1.1, 1.25];
  for (const yaw of yaws) for (const pitch of pitches) for (const dist of [4, 9.5, 16]) {
    const x = 10, y = 0, z = -23, targetY = y + 1.7;
    const c = computeOrbitCamera({ x, y, z, yaw, pitch, dist, groundAt: () => 99 });
    assert.ok(Math.abs(c.camX - (x + Math.sin(yaw) * Math.cos(pitch) * dist)) < 1e-12);
    assert.ok(Math.abs(c.camY - (targetY + Math.sin(pitch) * dist)) < 1e-12);
    assert.ok(Math.abs(c.camZ - (z + Math.cos(yaw) * Math.cos(pitch) * dist)) < 1e-12);
    assert.equal(c.lookX, x);
    assert.equal(c.lookY, targetY);
    assert.equal(c.lookZ, z);
    assert.equal(c.gaze, -pitch);
  }
  // groundAt 은 pitch ≥ 0 에서 호출되지 않는다 (불필요한 groundHeight 조회 없음)
  let calls = 0;
  computeOrbitCamera({ ...flat, pitch: 0, groundAt: () => { calls++; return 0; } });
  computeOrbitCamera({ ...flat, pitch: 0.42, groundAt: () => { calls++; return 0; } });
  assert.equal(calls, 0);
});

// ── 3. pitch=0 경계 연속 (스냅·팝 없음) ───────────────────────────
test("pitch=0 경계: 위치·주시점·1차 기울기가 좌우 연속 — 스냅 없음", () => {
  const eps = 1e-6;
  const right = computeOrbitCamera({ ...flat, pitch: eps });
  const left = computeOrbitCamera({ ...flat, pitch: -eps });
  const zero = computeOrbitCamera({ ...flat, pitch: 0 });
  for (const k of ["camX", "camY", "camZ", "lookX", "lookY", "lookZ", "gaze"]) {
    assert.ok(Math.abs((left as any)[k] - (zero as any)[k]) < 1e-4, `${k} 좌극한 ${(left as any)[k]}`);
    assert.ok(Math.abs((right as any)[k] - (zero as any)[k]) < 1e-4, `${k} 우극한 ${(right as any)[k]}`);
  }
  // 1차 기울기: pitch=0 에서 camY 변화율은 양쪽 모두 +dist (예전 궤도와 같은 속도로 내려온다)
  const h = 1e-4;
  const camYr = (computeOrbitCamera({ ...flat, pitch: h }).camY - zero.camY) / h;
  const camYl = (zero.camY - computeOrbitCamera({ ...flat, pitch: -h }).camY) / h;
  assert.ok(Math.abs(camYr - flat.dist) < 0.01, `우미분 ${camYr}`);
  assert.ok(Math.abs(camYl - flat.dist) < 0.01, `좌미분 ${camYl}`);
  // lookY 기울기도 양쪽 0 (가상 궤도가 지면에 닿기 전까지는 look 이 target 에 머문다)
  const lookYr = (computeOrbitCamera({ ...flat, pitch: h }).lookY - zero.lookY) / h;
  const lookYl = (zero.lookY - computeOrbitCamera({ ...flat, pitch: -h }).lookY) / h;
  assert.ok(Math.abs(lookYr) < 0.01, `우미분 ${lookYr}`);
  assert.ok(Math.abs(lookYl) < 0.01, `좌미분 ${lookYl}`);
  // 작은 음수 pitch(θ<0.10)에서는 아직 카메라가 가상 궤도(지면 위)에 있어 look ≈ target
  const small = computeOrbitCamera({ ...flat, pitch: -0.05 });
  assert.ok(Math.abs(small.lookY - (flat.y + CAM_TARGET_HEIGHT)) < 0.01, `lookY ${small.lookY}`);
  assert.ok(small.camY < flat.y + CAM_TARGET_HEIGHT, "카메라가 target 쪽으로 내려온다");
});

// ── 4. 시선 앙각 단조 증가 · 하늘 올려다보기 ──────────────────────
test("camPitch 0 → -0.82: 실제 시선 앙각이 단조 증가하고 최대 ~42° 하늘을 향한다", () => {
  const steps = 60;
  let prev = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const pitch = CAM_PITCH_MIN * (i / steps);
    const c = computeOrbitCamera({ ...flat, pitch });
    const el = viewElevation(c);
    assert.ok(el > prev - 1e-9, `pitch ${pitch}: 앙각 ${el * DEG}° > 이전 ${prev * DEG}°`);
    if (i > 0) assert.ok(el > prev, `pitch ${pitch} 에서 앙각이 증가하지 않음`);
    prev = el;
  }
  const maxC = computeOrbitCamera({ ...flat, pitch: CAM_PITCH_MIN });
  const maxEl = viewElevation(maxC);
  assert.ok(Math.abs(maxEl - maxC.gaze) < 1e-9, "실제 시선 앙각 = gaze(θ)");
  assert.ok(maxEl * DEG > 40 && maxEl * DEG < 47, `최대 앙각 ${maxEl * DEG}° (~42°)`);
  // 화면 위끝 = 앙각 + 수직 FOV/2(29°) > 65° → 61.58m 하늘 나선 매화장·현경 승종을 발밑에서 올려다본다
  assert.ok(maxEl * DEG + 29 > 65);
  // 단조 미분: gaze'(θ) = 1 - 2·k·θ > 0
  for (let i = 0; i <= 20; i++) {
    const th = 0.82 * (i / 20);
    assert.ok(1 - 2 * CAM_LOOKUP_COMPRESS * th > 0.7);
  }
  // 주시점은 항상 카메라보다 위 (하늘) — θ>0 이면 lookY > camY
  for (const pitch of [-0.02, -0.2, -0.34, -0.6, -0.82]) {
    const c = computeOrbitCamera({ ...flat, pitch });
    assert.ok(c.lookY > c.camY, `pitch ${pitch}: lookY ${c.lookY} > camY ${c.camY}`);
  }
});

// ── 5. 카메라 지면 클리핑 0 (평지·테라스·공중) ────────────────────
test("카메라 y >= 지면 + 0.70: 평지 0m · 5.38m 테라스 · 공중 점프 모두", () => {
  const cases = [
    { name: "평지", y: 0, ground: 0 },
    { name: "5.38m 테라스", y: 5.38, ground: 5.38 },
    { name: "공중 점프", y: 2.2, ground: 0 },
    { name: "하늘 기둥 위", y: 61.58, ground: 61.58 },
  ];
  for (const cs of cases) {
    for (let i = 0; i <= 40; i++) {
      const pitch = CAM_PITCH_MIN * (i / 40);
      const c = computeOrbitCamera({
        x: 0, y: cs.y, z: 0, yaw: 0.3, pitch, dist: 9.5, groundAt: () => cs.ground,
      });
      assert.ok(c.camY >= cs.ground + 0.70,
        `${cs.name} pitch ${pitch}: camY ${c.camY} < ${cs.ground + 0.70}`);
    }
  }
  const low = computeOrbitCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: CAM_PITCH_MIN, dist: 9.5, groundAt: () => 0 });
  assert.ok(Math.abs(low.camY - (0 + 0.72)) < 1e-12, "한계 pitch 에서 카메라가 최저 높이에 딱 내려앉는다");
  // 지면이 높으면(테라스) 그 높이 위로 올라간다
  const terrace = computeOrbitCamera({ x: 0, y: 5.38, z: 0, yaw: 0, pitch: CAM_PITCH_MIN, dist: 9.5, groundAt: () => 5.38 });
  assert.ok(Math.abs(terrace.camY - (5.38 + 0.72)) < 1e-12);
  // 카메라가 지면 위(가상 궤도가 아직 높을 때)에는 지면 제한이 끼어들지 않는다
  const high = computeOrbitCamera({ x: 0, y: 0, z: 0, yaw: 0, pitch: -0.05, dist: 9.5, groundAt: () => 0 });
  assert.ok(Math.abs(high.camY - (1.7 - Math.sin(0.05) * 9.5)) < 1e-12);
});

// ── 6. 수평 반경·거리 보존 (카메라가 플레이어에 붙거나 멀어지지 않는다) ──
test("올려다보기에서도 수평 반경 = cos(θ)·dist — 카메라는 플레이어 뒤 같은 반경을 돈다", () => {
  for (const pitch of [-0.05, -0.2, -0.34, -0.5, -0.82]) {
    for (const dist of [5, 9.5, 14]) {
      const c = computeOrbitCamera({ ...flat, pitch, dist });
      const r = Math.hypot(c.camX - flat.x, c.camZ - flat.z);
      assert.ok(Math.abs(r - Math.cos(-pitch) * dist) < 1e-9, `r ${r}`);
      // 카메라→주시점 수평 거리도 같은 r (look 이 플레이어 발치 기둥 위)
      assert.ok(Math.abs(Math.hypot(c.lookX - c.camX, c.lookZ - c.camZ) - r) < 1e-9);
      // 방위는 yaw 그대로
      assert.ok(Math.abs(Math.sin(flat.yaw) * r - (c.camX - flat.x)) < 1e-9);
    }
  }
});

// ── 7. 배선 계약 (input.js · main.js · ?v=) ──────────────────────
test("배선 계약: input.js 가 clampCamPitch 로 양쪽 진입을 막고 드래그 극성 유지 · main.js 가 computeOrbitCamera 사용", () => {
  const input = read("../src/game/input.js");
  const main = read("../src/game/main.js");
  const html = read("../index.html");
  // input.js: camera-orbit.js import · 기본값 상수 · 옛 [0.05,1.25] 클램프 제거
  assert.match(input, /import \{[^}]*\bclampCamPitch\b[^}]*\} from "\.\/camera-orbit\.js\?v=\d+"/);
  assert.match(input, /import \{[^}]*\bCAM_DEFAULT_PITCH\b[^}]*\} from "\.\/camera-orbit\.js\?v=\d+"/);
  assert.match(input, /export let camYaw = 0, camPitch = CAM_DEFAULT_PITCH;/);
  assert.ok(!/Math\.max\(0\.05/.test(input), "옛 하한 0.05 클램프가 남아 있으면 안 된다");
  assert.match(input, /export function setCamPitch\(v\) \{ camPitch = clampCamPitch\(v\); \}/);
  // 포인터 드래그: 위로 끌면(dy<0) pitch 가 음수로 → 하늘 올려다보기 · 극성 유지 (camPitch + dy * 0.004)
  assert.match(input, /camPitch = clampCamPitch\(camPitch \+ dy \* 0\.004\);/);
  // main.js: 헬퍼로 카메라 배치 · 지면 높이 조회 groundHeight(cx, cz, p.pos.y + 2) · 옛 인라인 공식 제거
  assert.match(main, /import \{[^}]*\bcomputeOrbitCamera\b[^}]*\} from "\.\/camera-orbit\.js\?v=\d+"/);
  assert.match(main, /const orbit = computeOrbitCamera\(\{/);
  assert.match(main, /groundAt: \(cx, cz\) => Math\.max\(p\.pos\.y, groundHeight\(cx, cz, p\.pos\.y \+ 2\)\)/);
  assert.match(main, /camera\.position\.set\(orbit\.camX, orbit\.camY, orbit\.camZ\);/);
  assert.match(main, /camera\.lookAt\(orbit\.lookX, orbit\.lookY, orbit\.lookZ\);/);
  assert.ok(!/target\.y \+ Math\.sin\(camPitch\) \* dist/.test(main), "옛 인라인 궤도 공식 제거");
  // 하네스 campitch 파라미터가 그대로 setCamPitch 로 (음수 각 허용)
  assert.match(main, /if \(params\.camPitchDeg != null\) setCamPitch\(params\.camPitchDeg \* Math\.PI \/ 180\);/);
  // ?v= 캐시 버스터 단일
  const vers = new Set((main.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.equal(vers.size, 1, `main.js ?v= 하나여야 한다: ${[...vers].join(",")}`);
  const idxVers = new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...idxVers], [...vers], "index.html 과 모듈 ?v= 가 같다");
  const orbitVers = new Set((read("../src/game/input.js").match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...orbitVers], [...vers], "input.js ?v= 도 같다");
});
