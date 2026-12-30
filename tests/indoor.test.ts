// 거점 실내 활동 검증: 탁자 자리·침상 파생, 손님 자리 배정, 취침 판정.
// 가구 배치는 src/game/hub-templates.js openBuilding과 같은 로컬 좌표다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indoorSeats, indoorBed, nearestIndoorSeat, nearestIndoorBed,
  guestSeatFor, guestSeatFacilities, sleepDecision, INDOOR_PRICES, INDOOR_FLOOR_LIFT }
  from "../src/core/indoor.ts";

const inn = { sign: "설원객잔", facility: "inn", x: -22.4, z: 64.4,
  w: 18.2, d: 11.2, rotationY: 0 };
const restaurant = { sign: "설원주루", facility: "restaurant", x: 22.4,
  z: 64.4, w: 16.8, d: 9.8, rotationY: Math.PI };
const shop = { sign: "잡화점", facility: "shop", x: 0, z: 0, w: 14, d: 9.8 };

test("실내 자리: 탁자·의자·침상이 가구 배치에서 파생된다", () => {
  const seats = indoorSeats(inn);
  assert.equal(seats.length, 6, "넓은 객잔은 탁자 3개 × 의자 2개");
  for (const s of seats) {
    assert.ok(Math.abs(s.x - inn.x) < inn.w / 2, "자리는 건물 안");
    assert.ok(Math.abs(s.z - inn.z) < inn.d / 2, "자리는 건물 안");
    // 의자는 탁자를 바라본다 (전방 sin/cos yaw)
    const dx = Math.sin(s.yaw), dz = Math.cos(s.yaw);
    const tx = s.tableX - s.x, tz = s.tableZ - s.z;
    assert.ok(dx * tx + dz * tz > 0.9, "탁자 방향을 본다");
  }
  const bed = indoorBed(inn)!;
  assert.ok(bed, "객잔에는 침상");
  assert.ok(Math.abs(bed.bedX - inn.x) < inn.w / 2);
  assert.equal(indoorSeats(shop).length, 0, "상점에는 앉을 자리 없음");
  assert.equal(indoorBed(shop), null, "상점에는 침상 없음");
  // 회전 건물(문 북쪽)도 자리가 건물 안에 있다
  for (const s of indoorSeats(restaurant)) {
    assert.ok(Math.abs(s.x - restaurant.x) < restaurant.w / 2);
    assert.ok(Math.abs(s.z - restaurant.z) < restaurant.d / 2);
  }
  // house는 탁자 1개 + 침상
  const house = { sign: "제자 숙소", facility: "house", x: 0, z: 0, w: 12.6, d: 8.4 };
  assert.equal(indoorSeats(house).length, 2);
  assert.ok(indoorBed(house));
});

test("실내 자리: 가까운 자리 탐색 반경", () => {
  const seat = indoorSeats(inn)[0];
  const hit = nearestIndoorSeat([inn, shop], seat.x + 0.5, seat.z);
  assert.ok(hit && hit.building.sign === "설원객잔");
  assert.equal(nearestIndoorSeat([inn], inn.x + 40, inn.z), null, "멀면 없음");
  const bed = indoorBed(inn)!;
  assert.ok(nearestIndoorBed([inn], bed.x, bed.z + 0.5));
  assert.equal(nearestIndoorBed([shop], 0, 0), null);
});

test("주루 손님 자리: 활동별 시설 우선순위와 결정적 배정", () => {
  assert.deepEqual(guestSeatFacilities("nightlife"),
    ["gisaeng", "restaurant", "inn"]);
  assert.deepEqual(guestSeatFacilities("work"), []);
  const buildings = [inn, restaurant,
    { sign: "홍등기루", facility: "gisaeng", x: 60, z: 0, w: 16.8, d: 9.8 }];
  const a = guestSeatFor(buildings, "npc_1", "nightlife", 0, 60);
  const b = guestSeatFor(buildings, "npc_1", "nightlife", 0, 60);
  assert.deepEqual(a, b, "같은 NPC는 항상 같은 단골 자리");
  assert.ok(a && a.facility === "gisaeng", "밤놀이는 기루 우선");
  const rest = guestSeatFor(buildings, "npc_2", "rest", 0, 60);
  assert.ok(rest && rest.facility === "inn", "여행객 휴식은 객잔");
  assert.equal(guestSeatFor([shop], "npc_3", "leisure", 0, 0), null,
    "앉을 건물 없으면 손님 자리 없음");
  assert.equal(guestSeatFor(buildings, "npc_4", "work", 0, 60), null);
});

test("침상 취침: 객실·숙소 자격과 접수 시간", () => {
  const evening = 20 * 60;
  assert.equal(sleepDecision(evening,
    { facility: "inn", roomActive: true }).allowed, true);
  assert.equal(sleepDecision(evening,
    { facility: "inn", roomActive: false }).allowed, false,
    "객실 없이 객잔 침상 불가");
  assert.equal(sleepDecision(evening,
    { facility: "house", memberLodging: true }).allowed, true);
  assert.equal(sleepDecision(evening,
    { facility: "house", memberLodging: false }).allowed, false,
    "남의 숙소 침상 불가");
  const noon = sleepDecision(12 * 60, { facility: "inn", roomActive: true });
  assert.equal(noon.allowed, false, "낮에는 숙박 접수 안 함");
  const night = sleepDecision(evening, { facility: "inn", roomActive: true });
  assert.equal(night.plan.wakeGameMin, 1440 + 7 * 60, "아침 7시 기상");
  assert.ok(INDOOR_PRICES.meal > INDOOR_PRICES.tea);
});

// ---------- 테라스 위 전각(baseY > 0)의 실내 자리·손님 앵커 높이 (2026-12-30) ----------
// 예전에는 indoorSeats·indoorBed 가 y 없이 x/z 만 돌려주고 schedule.js 가 게스트 앵커를
// y: 0 으로 고정해, 테라스 위 주루·객잔 손님 NPC 가 건물 바닥 아래 지면에 서게 됐다.
test("실내 자리 높이: 테라스 위 건물(baseY>0)의 탁자·침상은 그 층 높이 y=baseY 를 싣는다", () => {
  const upperInn = { ...inn, baseY: 6.41 };
  const seats = indoorSeats(upperInn);
  assert.equal(seats.length, 6);
  assert.ok(seats.every((s: any) => s.y === 6.41), "탁자 자리 y = baseY");
  const bed = indoorBed(upperInn)!;
  assert.equal(bed.y, 6.41, "침상 자리 y = baseY");
  // 지면 건물은 y = 0 그대로
  assert.ok(indoorSeats(inn).every((s: any) => s.y === 0));
  assert.equal(indoorBed(inn)!.y, 0);
});

test("실내 자리 높이: 발끝 높이(feetY)가 다르면 다른 층 자리는 잡히지 않는다", () => {
  const upperInn = { ...inn, baseY: 6.41 };
  const seat = indoorSeats(upperInn)[0];
  // 테라스 위 건물 안(마루 6.41+0.24)에서 찾으면 잡힌다
  const onFloor = nearestIndoorSeat([upperInn], seat.x + 0.3, seat.z, 1.8, 6.41 + INDOOR_FLOOR_LIFT);
  assert.ok(onFloor && onFloor.building === upperInn);
  // 지면(발끝 0m)에서 같은 x/z 를 찾으면 다른 층이라 잡히지 않는다
  assert.equal(nearestIndoorSeat([upperInn], seat.x + 0.3, seat.z, 1.8, 0), null,
    "지면에서 테라스 위 자리가 잡히면 안 된다");
  const bed = indoorBed(upperInn)!;
  assert.ok(nearestIndoorBed([upperInn], bed.x, bed.z, 1.8, 6.41 + INDOOR_FLOOR_LIFT));
  assert.equal(nearestIndoorBed([upperInn], bed.x, bed.z, 1.8, 0), null);
  // feetY 를 주지 않으면 예전처럼 층을 가리지 않는다
  assert.ok(nearestIndoorSeat([upperInn], seat.x + 0.3, seat.z));
});

test("손님 자리 배정: 테라스 위 주루·객잔의 자리도 y=baseY 를 돌려준다 (y=0 아님)", () => {
  const upper = { sign: "테라스 주루", facility: "restaurant", x: 0, z: 0, w: 16.8, d: 9.8, rotationY: 0, baseY: 6.41 };
  const seat = guestSeatFor([upper], "npc_1", "leisure", 0, 0);
  assert.ok(seat, "손님 자리 배정");
  assert.equal(seat.y, 6.41, "손님 앵커 높이 = 건물 baseY");
});

test("손님 앵커 배선: schedule.js 가 건물 baseY 를 넘기고 seat.y 를 앵커 높이로 쓴다", () => {
  const sched = readFileSync(new URL("../src/game/schedule.js", import.meta.url), "utf8");
  assert.match(sched, /baseY: e\.baseY \|\| 0/, "레이아웃 건물 → baseY 전달");
  assert.match(sched, /y: seat\.y \?\? 0/, "게스트 앵커 y = seat.y");
  const indoor = readFileSync(new URL("../src/game/indoor.js", import.meta.url), "utf8");
  assert.match(indoor, /nearestIndoorSeat\(buildings, p\.pos\.x, p\.pos\.z, 1\.8, p\.pos\.y\)/, "플레이어 자리 탐색에 발끝 높이 전달");
  assert.match(indoor, /nearestIndoorBed\(buildings, p\.pos\.x, p\.pos\.z, 1\.8, p\.pos\.y\)/);
  assert.ok(!indoor.includes("p.pos.y > 1.6"), "테라스 위 전각 실내 상호작용을 막던 높이 게이트 제거");
});

test("레이아웃 전체: 테라스 위 열린 앉을 수 있는 전각의 자리·침상이 모두 baseY 높이를 싣는다", () => {
  const data = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  const SEATED = ["inn", "restaurant", "tea", "gisaeng", "house"];
  let elevated = 0;
  for (const layout of data.layouts) {
    for (const e of layout.elements || []) {
      if (e.kind !== "hall" || !e.sign || !(e.baseY > 0.1)) continue;
      if (!SEATED.includes(e.facility)) continue;
      elevated++;
      const b = { sign: e.sign, facility: e.facility, x: e.x, z: e.z, w: e.w, d: e.d, rotationY: e.rotationY || 0, baseY: e.baseY };
      for (const s of indoorSeats(b)) assert.equal(s.y, e.baseY, `${layout.id} ${e.sign} 탁자 자리 높이`);
      const bed = indoorBed(b);
      if (bed) assert.equal(bed.y, e.baseY, `${layout.id} ${e.sign} 침상 높이`);
    }
  }
  assert.ok(elevated >= 40, `테라스 위 앉을 수 있는 전각 ${elevated}채`);
});
