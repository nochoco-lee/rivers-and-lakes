// 황학루 층별 반투명 규칙 검증 (2027-01-01 버그 회귀).
//  · 건물 통째 반투명 금지: 주인공 층과 그 아래는 바닥까지 불투명
//  · 위층 외피·실내·계단·등롱과 지붕(6층 표시)만 반투명, 간판은 제외
//  · 층 경계·계단 중간에서 히스테리시스로 깜빡임 방지, 건물 밖은 기존 방식
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  tagOccluderMesh, ghostableOccluderMeshes, multifloorGhostState,
} from "../src/game/occluder.js";
import { YELLOW_CRANE, YELLOW_CRANE_FLOORS, YELLOW_CRANE_DRAW_PLAN }
  from "../src/game/multifloor-core.js";

const spec = {
  halfW: YELLOW_CRANE.w / 2, halfD: YELLOW_CRANE.d / 2,
  firstFloorY: YELLOW_CRANE_FLOORS[0].y,
  floorRise: YELLOW_CRANE_FLOORS[1].y - YELLOW_CRANE_FLOORS[0].y,
  floorCount: YELLOW_CRANE_FLOORS.length,
};
const at = (floor: number, x = 0, z = 4) =>
  ({ x, y: YELLOW_CRANE_FLOORS[floor - 1].y, z });

test("층별 반투명: 주인공 층 이하는 불투명, 위층과 지붕만 반투명", () => {
  assert.deepEqual(multifloorGhostState(at(1), spec).ghostFloors, [2, 3, 4, 5, 6]);
  assert.deepEqual(multifloorGhostState(at(3), spec).ghostFloors, [4, 5, 6],
    "3층에서는 1~3층 바닥까지 불투명");
  assert.deepEqual(multifloorGhostState(at(5), spec).ghostFloors, [6],
    "5층에서는 지붕만 반투명");
  // 발코니 끝(평면 경계)에서도 같은 규칙이다.
  const balcony = multifloorGhostState(
    at(4, 0, YELLOW_CRANE_FLOORS[3].balconyD / 2 - 0.75), spec);
  assert.deepEqual([balcony.inside, balcony.playerFloor, balcony.ghostFloors],
    [true, 4, [5, 6]]);
  // 건물 밖에서는 층 규칙을 적용하지 않는다(기존 가림 방식 유지).
  const outside = multifloorGhostState({ x: 0, y: -0.19, z: 30 }, spec);
  assert.deepEqual([outside.inside, outside.ghostFloors], [false, null]);
  const farAbove = multifloorGhostState({ x: 0, y: 60, z: 0 }, spec);
  assert.equal(farAbove.inside, false, "지붕 훨씬 위(경공 통과)는 건물 안으로 치지 않는다");
});

test("층 경계 히스테리시스: 계단 중간에서 상태가 깜빡이지 않는다", () => {
  const y2 = YELLOW_CRANE_FLOORS[1].y, y3 = YELLOW_CRANE_FLOORS[2].y;
  const mid = (y2 + y3) / 2;
  const stair = { x: 9.4, z: -5 };
  // 2층에서 올라오다 중간점을 조금 넘은 정도에서는 2층으로 유지된다.
  assert.equal(multifloorGhostState({ ...stair, y: mid + 0.3 }, spec, 2).playerFloor, 2);
  assert.equal(multifloorGhostState({ ...stair, y: mid + 0.7 }, spec, 2).playerFloor, 3);
  // 3층에서 내려오다 중간점을 조금 지난 정도에서는 3층으로 유지된다.
  assert.equal(multifloorGhostState({ ...stair, y: mid - 0.3 }, spec, 3).playerFloor, 3);
  assert.equal(multifloorGhostState({ ...stair, y: mid - 0.7 }, spec, 3).playerFloor, 2);
  // 낙하처럼 두 층 이상 건너뛰면 즉시 새 층으로 판정한다.
  assert.equal(multifloorGhostState(at(1), spec, 5).playerFloor, 1);
});

test("ghostable 선택: 위층 외피·실내·계단만 고르고 간판·아래층은 제외", () => {
  const group: any = { children: [], traverse(cb: any) { this.children.forEach(cb); } };
  const add = (kind: string, floor: number | null, name: string) => {
    const mesh: any = { isMesh: true, visible: true, parent: group, name, userData: {} };
    tagOccluderMesh(mesh, kind, floor);
    group.children.push(mesh);
    return mesh;
  };
  for (let floor = 1; floor <= 6; floor++) add("shell", floor, `shell-${floor}`);
  // 천장 들보는 그 층 천장이라 층+1 표시를 단다(꼭대기층 들보=지붕 6).
  for (let floor = 1; floor <= 5; floor++) add("shell", floor + 1, `beams-${floor}`);
  // 실내 가구·계단·난간과 등롱은 그 층 표시를 단다. 위층이면 함께 옅어지고
  // 주인공 층·아래층이면 불투명하게 남는다(2027-01-02 위층 계단 제보).
  for (let floor = 1; floor <= 5; floor++) {
    add("shell", floor, `interior-${floor}`);
    add("shell", floor, `lanterns-${floor}`);
  }
  add("never", null, "sign");
  const names = (list: any[]) => list.map((m) => m.name).sort();
  assert.deepEqual(names(ghostableOccluderMeshes(group, [4, 5, 6])),
    ["beams-3", "beams-4", "beams-5", "interior-4", "interior-5",
      "lanterns-4", "lanterns-5", "shell-4", "shell-5", "shell-6"],
    "3층 주인공: 3층 천장 들보와 4·5층 외피·실내·계단·등롱만, 3층 이하는 불투명");
  assert.deepEqual(names(ghostableOccluderMeshes(group, [6])),
    ["beams-5", "shell-6"],
    "5층 주인공: 지붕과 5층 천장 들보만, 5층 실내·계단은 불투명");
  assert.deepEqual(names(ghostableOccluderMeshes(group, [2, 3, 4, 5, 6])),
    ["beams-1", "beams-2", "beams-3", "beams-4", "beams-5",
      "interior-2", "interior-3", "interior-4", "interior-5",
      "lanterns-2", "lanterns-3", "lanterns-4", "lanterns-5",
      "shell-2", "shell-3", "shell-4", "shell-5", "shell-6"],
    "1층 주인공: 1층 실내·계단은 불투명, 위층 실내·계단은 반투명");
});

test("빌더가 층별 외피와 층 판정 수치를 등록한다", () => {
  const builder = readFileSync(
    new URL("../src/game/wuhan-yellow-crane.js", import.meta.url), "utf8");
  assert.match(builder, /yellow-crane-exterior-\$\{f\.floor\}/, "층별 외피 메시");
  assert.match(builder, /"shell", f\.floor\)/, "외피에 층 표시");
  assert.match(builder, /floor: f\.floor \}\)/, "창호 인스턴스에 층 표시");
  assert.match(builder, /root\.userData\.multifloorOccluder = \{/, "층 판정 수치 등록");
  const hubChunk = readFileSync(
    new URL("../src/game/hub-chunk.js", import.meta.url), "utf8");
  assert.match(hubChunk, /multifloorGhostState\(local, spec, group\.userData\._occFloor\)/,
    "가림 판정이 층 규칙과 히스테리시스를 쓴다");
  // 지붕 부재(꼭대기층 처마·기둥·공포·풍경)도 지붕 메시(6층)에 함께 담긴다.
  assert.match(builder,
    /const roofP = f\.floor === YELLOW_CRANE_FLOORS\.length \? roofPart : p;/,
    "꼭대기층 지붕 부재는 roofPart로");
  assert.match(builder, /eaveTier\(roofP, f, 15, 5\.5, 2\.3\)/, "꼭대기 처마가 지붕 그룹");
  assert.match(builder, /roofP\.cyl\(0\.19, 0\.23, 3\.7, VERMILION/, "꼭대기 기둥이 지붕 그룹");
  assert.match(builder, /roofP\.box\(0\.62, 0\.24, 0\.62, TEAL_DARK/, "꼭대기 공포가 지붕 그룹");
  assert.match(builder, /eaveP\.lathe\(\[\[0\.02, 0\.16\]/,
    "풍경이 처마 그룹(꼭대기층은 eaveP=지붕)");
  // 천장 들보·도리·기둥머리 공포는 실내 가구가 아니라 층+1 외피로 분리된다.
  assert.match(builder, /beamPart\.box\(r\.maxX - r\.minX, 0\.4/, "들보가 beamPart로");
  assert.match(builder, /beamPart\.box\(f\.coreW - 0\.6, 0\.34, 0\.4, TEAL_DARK/,
    "도리가 beamPart로");
  assert.match(builder, /beamPart\.box\(0\.6, 0\.22, 0\.6, TEAL_DARK/,
    "기둥머리 공포가 beamPart로");
  assert.match(builder, /meshOf\(beamPart, mat\(0xffffff, true\), "shell", f\.floor \+ 1\)/,
    "들보 메시에 층+1 표시");
  assert.match(builder, /yellow-crane-beams-\$\{f\.floor\}/, "층별 들보 메시 이름");
  // 마루 널·융단은 실내 가구가 아니라 그 층 바닥 상판이라 층 표시 외피다.
  // 실내로 두면 4층에서 5층 마루가 불투명하게 남아 주인공을 가린다.
  assert.match(builder, /plankPart\.box\(r\.maxX - r\.minX, 0\.05/, "마루가 plankPart로");
  assert.match(builder, /meshOf\(plankPart, mat\(0xffffff, true\), "shell", f\.floor\)/,
    "마루 메시에 층 표시");
  assert.match(builder, /yellow-crane-planks-\$\{f\.floor\}/, "층별 마루 메시 이름");
  // 실내 가구·계단·난간과 등롱도 그 층 표시를 단다. "interior"로 두면
  // 위층 바닥이 반투명해져도 위층 계단·소품이 불투명하게 남는다.
  assert.match(builder, /meshOf\(p, mat\(0xffffff, true\), "shell", f\.floor\)/,
    "실내·계단 메시에 층 표시");
  assert.match(builder, /yellow-crane-interior-mesh-\$\{f\.floor\}/, "층별 실내 메시 이름");
  assert.match(builder, /lanterns, "shell",\s*\{ castShadow: false, floor: f\.floor \}\)/,
    "등롱 인스턴스에 층 표시");
  assert.match(builder, /yellow-crane-lanterns-\$\{f\.floor\}/, "층별 등롱 메시 이름");
  assert.doesNotMatch(builder, /, "interior"[,)]/, "황학루 실내에 층 없는 interior 분류 없음");
  // 처마 한 단은 이 층 천장이라 위층 메시로 담는다. 이 층 메시로 두면
  // 문을 나가 발코니에 설 때 처마 판이 불투명하게 화면을 가로지른다.
  assert.match(builder, /const eaveP = next \? parts\[f\.floor\] : roofPart;/,
    "처마는 위층 메시로");
  assert.match(builder, /eaveTier\(eaveP, f, next\.coreW \+ 1\.2/, "처마 단이 위층 그룹");
  assert.match(builder, /eaveP\.lathe\(/, "풍경도 처마와 같은 그룹");
  // 드로우콜 계획이 층별 외피 분할을 반영한다.
  const d = YELLOW_CRANE_DRAW_PLAN;
  assert.equal(d.exteriorMeshes, 11);
  assert.equal(d.outside, d.exteriorMeshes + d.signMeshes);
});
