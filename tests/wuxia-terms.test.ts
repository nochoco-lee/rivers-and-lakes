// 무협 세계관 용어 회귀 테스트 — 2026-12-29 승인 [#1682]
// "전 거점 무협 세계관 용어 일괄 정리 + 금지어 회귀 테스트"
//
// 검증 범위:
//  1) 플레이어가 보는 거점 데이터(hub-layouts.json: sign·name·line·desc·zone·NPC job)에
//     한국 현대/토속 어감의 금지어가 0건이다 (떡집·호떡·떡 노점·식당·서당·훈장·찻집·어물전·국밥·다방…).
//  2) worldmap.json·quests.json 과 플레이어 문구를 담은 UI 모듈에도 금지어가 없다.
//     ※ src/game/characters.js 는 로직 무변경 경계(다른 작업과 병행) 때문에 제외한다 —
//        남아 있는 `훈장`은 직업 추정 정규식 한 곳뿐이고, 새 이름 `학당 선생`은 `선생`으로 계속 잡힌다.
//  3) 정통 한자어/무협 용어(전당포·객잔·주막·서원·사당·무관·약방)는 그대로 남아 있고,
//     `무한약방`·`한복판`·`다방면` 같은 부분 문자열은 오탐하지 않는다.
//  4) 바뀐 새 이름(점심포·계화고집·어항·학당·다관·차정·반당·증병 노점…)이 실제로 배치돼 있다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const hubLayouts = JSON.parse(read("../data/hub-layouts.json"));
const worldmap = JSON.parse(read("../data/worldmap.json"));
const quests = JSON.parse(read("../data/quests.json"));

// 금지어: 한국 현대/토속 어감. 정규식은 부분 문자열 오탐을 피한다.
//  - `다방`은 `다방면` 같은 일반어를 오탐하지 않게 뒤에 `면`이 오면 제외.
//  - `카페`는 `카페인`을 오탐하지 않게 제외.
//  - `식당`·`서당`·`찻집` 등은 무협 문맥에서 다른 낱말의 일부로 쓰이지 않는다.
const BANNED: Array<[string, RegExp]> = [
  ["떡집", /떡집/],
  ["호떡", /호떡/],
  ["떡 노점", /떡\s?노점/],
  ["쌀떡", /쌀떡/],
  ["식당", /식당/],
  ["서당", /서당/],
  ["훈장", /훈장/],
  ["찻집", /찻집/],
  ["어물전", /어물전/],
  ["국밥", /국밥/],
  ["다방", /다방(?!면)/],
  ["술집", /술집/],
  ["포졸", /포졸/],
  ["편의점", /편의점/],
  ["슈퍼", /슈퍼/],
  ["카페", /카페(?!인)/],
  ["빵집", /빵집/],
  ["분식", /분식/],
  ["김치", /김치/],
  ["된장", /된장/],
  ["막걸리", /막걸리/],
];

type Hit = { path: string; word: string; text: string };
function scanStrings(value: unknown, path: string, out: Hit[]): void {
  if (typeof value === "string") {
    for (const [word, re] of BANNED) {
      if (re.test(value)) out.push({ path, word, text: value });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => scanStrings(v, `${path}[${i}]`, out));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      // 속성 이름(job 값 포함)까지 함께 검사한다 — 값이 문자열이면 위에서 걸린다.
      scanStrings(v, `${path}.${k}`, out);
    }
  }
}

test("무협 용어: 거점 레이아웃(hub-layouts.json)에 금지어가 0건이다", () => {
  const hits: Hit[] = [];
  for (const layout of hubLayouts.layouts) scanStrings(layout, layout.id, hits);
  assert.equal(hits.length, 0,
    `금지어 발견: ${hits.slice(0, 12).map((h) => `[${h.word}] ${h.path} "${h.text.slice(0, 44)}"`).join(" / ")}`);
});

test("무협 용어: worldmap.json·quests.json 에 금지어가 0건이다", () => {
  const hits: Hit[] = [];
  scanStrings(worldmap, "worldmap", hits);
  scanStrings(quests, "quests", hits);
  assert.equal(hits.length, 0,
    `금지어 발견: ${hits.slice(0, 12).map((h) => `[${h.word}] ${h.path} "${h.text.slice(0, 44)}"`).join(" / ")}`);
});

test("무협 용어: 플레이어 문구 UI 모듈에 금지어가 0건이다", () => {
  // 플레이어 토스트·메뉴·시설 이름을 담는 모듈들 (characters.js 는 로직 무변경 경계로 제외)
  const modules = [
    "../src/game/actions.js", "../src/game/courtyard-pilot.js", "../src/game/courtyard-rules.js",
    "../src/game/indoor.js", "../src/game/river.js", "../src/game/roadside-inn.js",
    "../src/game/arena-rules.js", "../src/game/arena-pilot.js", "../src/game/player-sect.js",
    "../src/game/hub-templates.js", "../src/game/rules.js", "../src/game/economy.js",
    "../src/core/player-sect.ts", "../src/core/economy.ts",
  ];
  const hits: Hit[] = [];
  for (const m of modules) {
    const text = read(m);
    for (const [word, re] of BANNED) if (re.test(text)) hits.push({ path: m, word, text: word });
  }
  assert.equal(hits.length, 0,
    `금지어 발견: ${hits.map((h) => `[${h.word}] ${h.path}`).join(" / ")}`);
});

test("무협 용어: 정통 한자어(전당포·객잔·주막·서원·사당·무관·약방)는 유지되고 오탐이 없다", () => {
  const text = JSON.stringify(hubLayouts);
  for (const keep of ["전당포", "객잔", "주막", "서원", "사당", "무관", "약방"]) {
    assert.ok(text.includes(keep), `정통 용어 유지: ${keep}`);
  }
  // 금지 정규식은 이런 정상 낱말을 오탐하지 않는다
  const okWords = ["무한약방", "한복판", "다방면", "카페인", "객잔", "전당포"];
  for (const w of okWords) {
    for (const [word, re] of BANNED) assert.ok(!re.test(w), `오탐 ${word} ← ${w}`);
  }
  // 실제 데이터에는 `무한약방` 같은 이름이 있어도 `한약방`으로 오탐되지 않는다 (금지어에 없음)
  assert.ok(text.includes("무한약방"), "무한약방 유지(부분 문자열 오탐 방지 확인용)");
});

test("무협 용어: 바뀐 새 이름들이 실제 거점에 배치돼 있다", () => {
  const byId: Record<string, any> = Object.fromEntries(hubLayouts.layouts.map((l: any) => [l.id, l]));
  const signs = (id: string) => byId[id].elements.filter((e: any) => e.sign).map((e: any) => e.sign);
  const npcs = (id: string) => byId[id].npcs.map((n: any) => n.name);

  // 항주: 어항·점심포·계화고집·다관·학당
  for (const s of ["어항", "청수어항", "장강어항", "점심포", "옥수계화고집", "남산점심포", "증병노점", "우물가 학당"])
    assert.ok(signs("hangzhou").includes(s), `항주 간판 ${s}`);
  for (const n of ["어항 주인", "청수어항 주인", "장강어항 주인", "점심포 주인", "옥수계화고집 주인", "남산점심포 주인"])
    assert.ok(npcs("hangzhou").includes(n), `항주 NPC ${n}`);

  // 소림: 등봉학당·청죽다관·증병 노점
  for (const s of ["등봉학당", "청죽다관", "증병 노점"]) assert.ok(signs("shaolin").includes(s), `소림 간판 ${s}`);
  for (const n of ["등봉학당 선생", "등봉학당 학동", "청죽다관 주인", "증병 노점 상인"])
    assert.ok(npcs("shaolin").includes(n), `소림 NPC ${n}`);

  // 문파 식당 → 반당/재당 계열
  for (const [id, sign] of [
    ["huashan", "수련반당"], ["kunlun", "화로반당"], ["kongtong", "공동반당"],
    ["qingcheng", "송림반당"], ["magyo_hq", "교도 반당"], ["gaebang", "제자 반당"],
    ["nokrim", "졸개 반당"], ["surochae", "졸개 반당"],
  ] as Array<[string, string]>) {
    assert.ok(signs(id).includes(sign), `${id} 간판 ${sign}`);
    assert.ok(npcs(id).some((n: string) => /반당지기/.test(n)), `${id} 반당지기 NPC`);
  }
  assert.ok(npcs("wudang").includes("복진관지기"), "무당 복진관지기");
  assert.ok(signs("emei").includes("금정다관") && signs("kongtong").includes("송하차정"), "아미 다관·공동 차정");

  // 서안·개봉·성도·낙양: 떡집 계열·호떡·쌀떡·서당 정리
  assert.ok(signs("xian").includes("동문점심포") && signs("xian").includes("증병노점"), "서안 간판");
  assert.ok(signs("luoyang").includes("동도점심포"), "낙양 간판");
  assert.ok(signs("kaifeng").includes("호병수레") && signs("kaifeng").includes("우물가 학당"), "개봉 간판");
  assert.ok(npcs("kaifeng").includes("학당 선생"), "개봉 학당 선생");
  assert.ok(signs("chengdu").includes("쌀고수레"), "성도 간판");
  assert.ok(signs("kongtong").includes("농산학당") && npcs("kongtong").includes("농산학당 선생"), "공동 학당");

  // 월드맵: 순찰 관졸 (포졸 정리)
  const worldText = JSON.stringify(worldmap);
  assert.ok(worldText.includes("순찰 관졸"), "월드맵 순찰 관졸");
  assert.ok(!worldText.includes("순찰 포졸"), "월드맵 순찰 포졸 없음");
});
