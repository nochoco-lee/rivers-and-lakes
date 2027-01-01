// 길 묻기 스크롤 목록 (2027-01-02 사용자 지시): 황학루 같은 명소가
// 9곳 제한에 잘리지 않고, 전 거점 이름 있는 장소가 그룹 목록에 오른다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  answerHubDirections, groupAskablePlaces,
} from "../src/core/directions.ts";

test("길 묻기 목록: 명소는 맨 앞 그룹, 제한 없이 전부 실린다", () => {
  const places = [
    { id: "a", name: "황학루", x: 179.2, z: -156.8, facility: "shrine" },
    { id: "b", name: "삼진객잔", x: -11.2, z: -33.6, facility: "inn" },
    { id: "c", name: "무한역참", x: -67.2, z: 201.6, facility: "station" },
    { id: "d", name: "무한 동문", x: 274.4, z: 0, facility: "gate" },
    { id: "e", name: "열간면", x: -44.8, z: 72.8, facility: "stall" },
    // 같은 이름 중복은 가장 가까운 하나만
    { id: "f", name: "삼진객잔", x: 200, z: 200, facility: "inn" },
    ...Array.from({ length: 60 }, (_, i) => ({
      id: `x${i}`, name: `상점${i}`, x: i * 3, z: 40, facility: "shop",
    })),
  ];
  const groups = groupAskablePlaces(places, { x: 0, z: 0 });
  assert.equal(groups[0].id, "landmark");
  assert.deepEqual(groups[0].places.map((p) => p.name), ["황학루"]);
  const all = groups.flatMap((g) => g.places.map((p) => p.name));
  assert.equal(all.length, 65, "9곳 제한 없이 전부");
  assert.equal(all.filter((n) => n === "삼진객잔").length, 1);
  assert.ok(all.includes("열간면"), "노점도 목록에");
  assert.equal(groups.at(-1)?.id, "gate");
  const facility = groups.find((g) => g.id === "facility");
  assert.equal(facility?.places[0].name, "무한역참", "주요 시설은 역참 먼저");
});

test("길 묻기 목록: 전 거점 간판 장소가 빠짐없이 그룹에 오른다", () => {
  const data = JSON.parse(
    readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
  assert.ok(data.layouts.length >= 29);
  for (const layout of data.layouts) {
    const signed = (layout.elements || []).filter((el: any) => el.sign);
    const places = signed.map((el: any) => ({
      id: `place:${el.sign}:${el.x},${el.z}`, name: el.sign,
      x: el.x, z: el.z,
      facility: el.facility ||
        (el.kind === "gate" ? "gate"
          : el.kind === "stall" ? "stall"
          : el.kind === "inn_building" ? "inn"
          : el.kind === "den_building" ? "gambling" : null),
    }));
    // 역참·길목은 게임 쪽에서 항상 덧붙는다
    places.push({ id: "place:station", name: "역참·길목",
      x: layout.travelPoint?.x ?? 0, z: layout.travelPoint?.z ?? 0,
      facility: "station" });
    const listed = new Set(groupAskablePlaces(places, { x: 0, z: 0 })
      .flatMap((g) => g.places.map((p) => p.name)));
    for (const el of signed)
      assert.ok(listed.has(el.sign), `${layout.id} ${el.sign} 목록 누락`);
    assert.ok(listed.has("역참·길목"), `${layout.id} 역참·길목 누락`);
  }
  const wuhan = data.layouts.find((l: any) => l.id === "wuhan");
  const wuhanPlaces = wuhan.elements.filter((el: any) => el.sign)
    .map((el: any) => ({ id: el.sign, name: el.sign, x: el.x, z: el.z,
      facility: el.facility || (el.kind === "gate" ? "gate" : null) }));
  const landmark = groupAskablePlaces(wuhanPlaces, { x: 0, z: 0 })
    .find((g) => g.id === "landmark");
  assert.ok(landmark?.places.some((p) => p.name === "황학루"),
    "무한 황학루는 명소 그룹");
});

test("가까운 거점 길 묻기: 지식 범위대로 답하고 모르면 모른다", () => {
  const hub = { id: "nanjing", name: "남경", dx: 300, dz: -400,
    distText: "약 220리", travelText: "사흘" };
  const waiter = answerHubDirections(
    { id: "w1", name: "점소이", job: "waiter", role: "commoner", x: 0, z: 0 }, hub);
  assert.equal(waiter.knows, true);
  assert.ok(waiter.text.includes("북동쪽") && waiter.text.includes("약 220리"));
  assert.equal(waiter.cost, 0);
  const traveler = answerHubDirections(
    { id: "t1", name: "여행객", job: "traveler", role: "commoner", x: 0, z: 0 }, hub);
  assert.equal(traveler.style, "unknown");
  assert.equal(traveler.knows, false);
  assert.equal(traveler.cost, 0);
  const informant = answerHubDirections(
    { id: "i1", name: "하오문 정보원", job: "informant", role: "commoner", x: 0, z: 0 }, hub);
  assert.equal(informant.knows, true);
  assert.equal(informant.cost, 3, "정보상 길값은 거점 안과 같다");
});

test("길 묻기 배선: 스크롤 그룹 목록·가까운 거점·취소 유지", () => {
  const actions = readFileSync(
    new URL("../src/game/actions.js", import.meta.url), "utf8");
  assert.match(actions, /groupAskablePlaces\(askablePlacesHere\(\)/);
  assert.match(actions, /nearbyHubPlacesHere\(6\)/);
  assert.match(actions, /header: true, label: group\.title/);
  assert.doesNotMatch(actions, /sortAskablePlaces\(askablePlacesHere\(\), S\.player\.pos, 9\)/);
  const directions = readFileSync(
    new URL("../src/game/directions.js", import.meta.url), "utf8");
  assert.match(directions, /간판 있는 요소는 전부 길 묻기 목록/);
  assert.match(directions, /export function askHubDirections/);
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(index, /\.menuHeader \{ position:sticky/);
  assert.match(index, /#menuBtns \{[^}]*overflow-y:auto/);
});
