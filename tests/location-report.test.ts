// 위치 표시(디버그 오버레이) 순수 헬퍼 검증: 좌표 변환·방위·가장 가까운 거점·복사 문구.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  worldFromLonLat, lonLatFromWorld, directionOf, headingOf,
  nearestHubAt, formatLocationReport, locationOverlayStoredOn,
} from "../src/game/location-report.js";
// data.js는 브라우저 전용(fetch)이라 노드 테스트에서 못 읽는다. 지리 상수는
// data/geography.json 값(원점 105,33 · 1도=1008m)을 그대로 박아 규칙만 고정한다.
const ORIGIN = { lon: 105, lat: 33 }, SCALE = 1008;

test("좌표 변환: 월드↔위경도 왕복, data.js와 같은 규칙", () => {
  for (const [lon, lat] of [[92.0, 36.5], [110.08, 34.48], [120.15, 30.27], [105, 33]]) {
    const w = worldFromLonLat(lon, lat, ORIGIN, SCALE);
    const back = lonLatFromWorld(w.x, w.z, ORIGIN, SCALE);
    assert.ok(Math.abs(back.lon - lon) < 1e-9 && Math.abs(back.lat - lat) < 1e-9);
  }
  // 북쪽(위도 +)은 z 음수, 동쪽(경도 +)은 x 양수
  assert.ok(worldFromLonLat(105, 34, ORIGIN, SCALE).z < 0);
  assert.ok(worldFromLonLat(106, 33, ORIGIN, SCALE).x > 0);
});

test("방위: 거점에서 본 방향과 주인공 heading", () => {
  assert.equal(directionOf(0, -10).code, "N");
  assert.equal(directionOf(10, -10).code, "NE");
  assert.equal(directionOf(10, 0).code, "E");
  assert.equal(directionOf(0, 10).code, "S");
  assert.equal(directionOf(-10, 10).code, "SW");
  assert.equal(directionOf(0, 0), null);
  // yaw π = 북쪽(전방 z 음수), yaw π/2 = 동쪽
  assert.equal(headingOf(Math.PI).dir.code, "N");
  assert.equal(Math.round(headingOf(Math.PI).deg), 0);
  assert.equal(headingOf(Math.PI / 2).dir.code, "E");
  assert.equal(Math.round(headingOf(Math.PI / 2).deg), 90);
  assert.equal(headingOf(0).dir.code, "S");
});

test("가장 가까운 거점: 거리·방향", () => {
  const hubs = [
    { id: "kunlun", name: "곤륜산 곤륜파", ...worldFromLonLat(92.0, 36.5, ORIGIN, SCALE) },
    { id: "huashan", name: "화산 화산파", ...worldFromLonLat(110.08, 34.48, ORIGIN, SCALE) },
    { id: "hangzhou", name: "항주", ...worldFromLonLat(120.15, 30.27, ORIGIN, SCALE) },
  ];
  const kunlun = hubs.find((h) => h.id === "kunlun");
  // 곤륜에서 북동쪽으로 123m 지점
  const near = nearestHubAt(kunlun.x + 87, kunlun.z - 87, hubs);
  assert.equal(near.id, "kunlun");
  assert.ok(Math.abs(near.dist - 123) < 1);
  assert.equal(near.dir.code, "NE");
  assert.equal(nearestHubAt(0, 0, []), null);
});

test("복사 문구: 한 줄 형식 고정", () => {
  const text = formatLocationReport({
    x: -13004.26, z: -3528.04, lon: 92.0863, lat: 36.5,
    hub: { name: "곤륜산 곤륜파", dist: 123.4, dir: directionOf(87, -87) },
    height: 8.44, grade: 0.42, regionName: "곤륜산맥", terrainName: "산길",
    heading: headingOf(Math.PI / 2), version: "abc123def456",
    blocker: "원형 충돌체 r=10.9m top=12.3m",
  });
  assert.equal(text,
    "곤륜산 곤륜파 북동쪽 123m, x=-13004.3, z=-3528.0, 위도=36.5000, 경도=92.0863, " +
    "높이 8.4m, 경사 42%, 곤륜산맥 산길, 방향 E(90°), " +
    "차단 원형 충돌체 r=10.9m top=12.3m, 버전 abc123def456");
  // 차단 없음·버전 없음 폴백
  const plain = formatLocationReport({
    x: 0, z: 0, lon: 105, lat: 33, hub: null, height: 0, grade: 0,
    heading: headingOf(0),
  });
  assert.match(plain, /차단 없음, 버전 dev$/);
});

test("저장값: 기본 꺼짐, \"1\"만 켜짐", () => {
  assert.equal(locationOverlayStoredOn(null), false);
  assert.equal(locationOverlayStoredOn("0"), false);
  assert.equal(locationOverlayStoredOn("1"), true);
  assert.equal(locationOverlayStoredOn("true"), false);
});
