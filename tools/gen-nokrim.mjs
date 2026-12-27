// 녹림 산채 레이아웃 생성기 (자율 개선 트랙 A: 사파 거점 전환).
// 템플릿 폴백(테라스 위 채주 막사·졸개 막사·창고 54x54m, NPC 3명)을
// 데이터 레이아웃 거점으로 확장한다. 패턴은 tools/gen-gaebang.mjs를
// 따르되 산채답게 목책·망루·녹색 깃발로 구역을 읽는다: 태행산 길목
// (공개 주막거리·역참) → 통행료 관문(공개, 관문지기 허락 창구) →
// 산채 마당(허락/신용 손님까지: 손님막사·장물전당포·산채 대장간·
// 졸개 식당·연무장) → 후채(소속원만: 채주 막사·장물 창고·비급 막사·
// 형당). 구역 이름표로 등급을 써붙이지 않고 목책·망루·등롱 색·NPC
// 구성·간판으로 구분한다. 출입 판정은 기존 sect-access 패턴
// (sect_village/sect_path 공개, sect_outer 허락, sect_core 소속원만)을
// 그대로 쓴다: 사파 소속은 자유, 같은 사파는 관문에서 허락, 정파·
// 마교 등 긴장 진영은 신용 35 이상일 때만 손님으로 들인다.
// 기존 시스템 좌표: legacy 출신(origin_nokrim) 시작 자리 (0,-8)는
// 산채 마당 연무장 남쪽 그대로 spawnPoints.start에 유지한다. 역참은
// 옛 템플릿 (0,24, 관문 앞)에서 길목 (0,62)으로 옮기고
// data/worldmap.json·코어/게임 미러 travelPoint를 함께 동기화한다.
// 지정 스승 3인(산채 졸개=막도법 마당 연무장, 망보기=철신공 마당
// 망루 아래, 녹림 채주=개산대도 후채 채주 막사 앞)은 무공 데이터
// teacherNpcId와 같은 id·이름으로 스폰한다.
// 사용: node tools/gen-nokrim.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

// 구역별 팔레트: 길목은 사람 사는 흙벽, 안쪽으로 갈수록 어두운 목재·올리브.
const PAL = {
  village: [0xc4a878, 0x6a5138],
  path: [0xa89068, 0x57452e],
  outer: [0x9a7f56, 0x4c3d28],
  core: [0x87704c, 0x3e3222],
};
const LEAF = 0x4a7a3e;
const STOCKADE = 0x5a4632; // 목책 목재색

function buildNokrim() {
  const elements = [], props = [], npcs = [];
  const hall = (x, z, w, d, h, sign, facility, zone, rotationY = 0) => {
    const [wallC, roofC] = PAL[zone] || PAL.outer;
    const el = { kind: "hall", x, z, w, d, h, baseY: 0, wallColor: wallC,
      roofColor: roofC, zone };
    if (sign) { el.sign = sign; el.facility = facility; }
    if (rotationY) el.rotationY = rotationY;
    elements.push(el);
    return el;
  };
  const npc = (id, name, x, z, role, job, zone, line, extra = {}) => {
    npcs.push({ id, name, x, z, y: 0, role, job, zone, line,
      color: role === "sapa" ? 0x4a6a3a : role === "martial" ? 0x6a7a4a
        : 0x9a7a4a, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 목책: 산채 마당 관문(z=18)과 후채 내문(z=-18). 가운데 문만 열어
  // 두고, 목책을 넘으면 무단 진입 판정이 뜬다 (sect-access).
  elements.push(
    { kind: "fence", x: -29, z: 18, w: 54, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "outer" },
    { kind: "fence", x: 29, z: 18, w: 54, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "outer" },
    { kind: "fence", x: -29, z: -18, w: 54, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "core" },
    { kind: "fence", x: 29, z: -18, w: 54, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "core" },
    { kind: "gate", x: 0, z: 18, baseY: 0, sign: "녹림 산채",
      color: 0x3e5a2e, zone: "path" },
    { kind: "gate", x: 0, z: -18, baseY: 0, color: 0x33491f, zone: "path" },
    { kind: "arena", x: 0, z: -2, w: 18, d: 12, baseY: 0, ring: true,
      zone: "outer" },
    { kind: "signpost", x: 3, z: 62, zone: "village" },
  );

  // ---------- 태행산 길목 (공개): 표행·행상이 쉬는 주막거리 ----------
  const V = "village";
  hall(-16, 46, 13, 8, 4, "산길객잔", "inn", V);
  owner("nokrim_innkeeper", "객잔 주인", -16, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 태행산 길목이라 표행이 끊이지 않소. 산채 소식은 점소이 귀가 밝소.");
  npc("nokrim_waiter", "점소이", -13, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 통행료 흥정은 관문지기 앞에서 하시는 게 낫지요.",
    { wanderRadius: 1.2 });
  hall(16, 46, 10, 7, 3.6, "길목약방", "pharmacy", V);
  owner("nokrim_pharmacist", "약방 주인", 16, 46, 7, "commoner", "pharmacist", V,
    "산길에서 다친 표사와 졸개 상처약까지 대느라 약재가 늘 모자라오.");
  hall(-34, 46, 10, 7, 3.6, "길목건량점", "shop", V);
  owner("nokrim_grocer", "건량점 주인", -34, 46, 7, "commoner", "merchant", V,
    "건량이며 밧줄이며, 산 넘을 채비는 여기서 챙기시오.");
  hall(34, 46, 10, 7, 3.6, "안장점", "shop", V);
  owner("nokrim_saddler", "안장점 주인", 34, 46, 7, "commoner", "merchant", V,
    "안장 끈이 끊어지면 산길에서 낭패요. 말먹이도 두었소.");
  hall(47, 46, 9, 6, 3.4, "태행역참", "station", V);
  owner("nokrim_station", "역참지기", 47, 46, 6, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오. 산채 관문까지는 금방이오.");
  hall(-47, 46, 8, 6, 3.2, null, null, V);
  hall(-16, 60, 11, 7, 3.8, "길목잡화점", "shop", V, Math.PI);
  owner("nokrim_shopkeeper", "잡화점 주인", -16, 60, 7, "commoner", "merchant", V,
    "횃불이며 부싯돌이며, 밤산길 채비는 여기서 챙기시오.", Math.PI);
  hall(16, 60, 10, 7, 3.8, "길목주루", "restaurant", V, Math.PI);
  owner("nokrim_restaurant", "주루 주인", 16, 60, 7, "commoner",
    "restaurant_host", V, "표행 소식은 술잔 기울이는 자리에서 다 나오오.", Math.PI);
  hall(-34, 60, 11, 7, 3.8, "길목전당포", "pawn", V, Math.PI);
  owner("nokrim_pawn", "전당포 주인", -34, 60, 7, "commoner", "merchant", V,
    "맡길 물건이 있으면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(34, 60, 10, 7, 3.6, "길목서점", "book", V, Math.PI);
  owner("nokrim_bookseller", "서점 주인", 34, 60, 7, "commoner", "merchant", V,
    "기초 비급과 태행산 지리서를 두었소. 녹림 비급은 산채 안에서만 다루오.",
    Math.PI);
  hall(-47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  hall(47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-7, 52, "술 노점"], [7, 52, "건량 노점"],
      [-24, 52, "약초 노점"], [24, 52, "말먹이 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x6a7a3a });
  elements.push({ kind: "table", x: -12, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V });
  npc("nokrim_informant", "길목 정보상", -5, 53, "sapa", "informant", V,
    "산채 코앞에서 정보를 사다니, 값은 제대로 치러야 하오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "태행산 길목이라 표행이 늘 오가오. 산채 마당은 우리도 함부로 못 가오.",
    "새벽이면 연무장에서 막도 휘두르는 소리가 여기까지 들리오.",
    "산채에 용무가 있으면 관문지기에게 밝히고 허락부터 받으시오. 신용이 서면 정파도 들인다오.",
    "약초는 길목 뒤 산자락에서 캐오. 객잔에서 의뢰도 받는다오.",
    "통행료를 내면 산길은 안전하오. 안 내고 버티면 그게 더 비싸지오.",
    "밤이면 망루 횃불이 산길 끝까지 보이오. 망보기가 표행을 세는 거요.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 56 : 53;
    npc(`nokrim_resident${i + 1}`, "길목 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > 0 ? 8 : -8, 53], [x > 0 ? 8 : -8, 56], [x, 56]]
          : undefined });
  });
  npc("nokrim_traveler", "행상인", 4, 58, "commoner", "merchant", V,
    "산 너머 장에 물건 대러 가는 길이오. 통행료부터 흥정해야겠소.",
    { route: [[4, 58], [4, 52], [-24, 52], [-24, 58]], speed: 1.5 });
  npc("nokrim_porter", "짐꾼", 3, 50, "commoner", "porter", V,
    "졸개 식당까지 쌀을 져 나르는 길이오. 관문에서 짐 검사를 받소.",
    { route: [[3, 52], [3, 22], [3, 8], [24, 8], [32, 8]], speed: 1.6 });

  // ---------- 통행료 관문 (공개): 망루·관문지기 허락 창구 ----------
  const P = "path";
  hall(-20, 26, 6, 6, 6.5, null, null, P); // 서망루 (이름 없는 건물)
  hall(20, 26, 6, 6, 6.5, null, null, P);  // 동망루
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x5a6a34 });
  npc("nokrim_guard1", "관문지기", -3.4, 20.5, "sapa", "guard", P,
    "멈추시오. 산길은 우리 땅이오. 통행료와 용무를 밝히시오. 마당은 허락 없이 못 들어가오.",
    { wanderRadius: 0.8 });
  npc("nokrim_guard2", "관문지기", 3.4, 20.5, "sapa", "guard", P,
    "같은 사파면 허락은 해 드리리다. 정파는 신용이 서야 손님으로 들이오.",
    { wanderRadius: 0.8 });
  npc("nokrim_toll", "통행료 징수꾼", 12, 29.5, "sapa", "merchant", P,
    "표행 한 대에 얼마, 행상 한 짐에 얼마. 값이 정해져 있으니 흥정은 짧게 하시오.",
    { wanderRadius: 0.6 });
  npc("nokrim_path_patrol", "순찰 졸개", 14, 26, "sapa", "patrol", P,
    "관문 앞길을 순찰 중이오. 목책은 넘지 마시오.",
    { route: [[14, 26], [14, 20], [-14, 20], [-14, 26]], speed: 1.7 });
  npc("nokrim_messenger", "전령 졸개", 0, 32, "sapa", "sapa", P,
    "길목과 산채를 오가는 전령이오. 표행 소식은 채주님께 먼저 가오.",
    { route: [[0, 32], [0, 21], [0, 8], [-24, 8], [-32, 8]], speed: 2.0 });

  // ---------- 산채 마당 (허락/신용 손님까지): 사파 생활 ----------
  const O = "outer";
  hall(-32, 8, 12, 7, 4, "손님막사", "house", O);
  owner("nokrim_host", "지객 졸개", -32, 8, 7, "sapa", "sapa", O,
    "손님은 손님막사에서 쉬시오. 후채는 소속 졸개만 들어가오.");
  hall(-46, 8, 8, 6, 3.4, null, null, O);
  hall(32, 8, 11, 7, 4, "졸개 식당", "restaurant", O);
  owner("nokrim_cook", "식당지기", 32, 8, 7, "commoner", "waiter", O,
    "졸개 밥은 여기서 하오. 허락받은 손님도 드시오. 술은 따로 값을 받소.");
  hall(46, 8, 9, 6, 3.6, "졸개 숙소", "house", O);
  hall(-32, -10, 11, 7, 3.8, "장물전당포", "pawn", O);
  owner("nokrim_fence", "장물전당포 주인", -32, -10, 7, "sapa", "merchant", O,
    "장물은 여기서 처분하시오. 신용이 서면 값을 후하게 쳐 드리리다. 출처는 묻지 않소.");
  hall(-46, -10, 8, 6, 3.4, null, null, O);
  hall(32, -10, 11, 7, 3.8, "산채 대장간", "smithy", O);
  owner("nokrim_smith", "산채 대장장이", 32, -10, 7, "commoner", "smith", O,
    "막도 벼리기와 갑옷 수선은 내가 하오. 값은 신용 따라 다르오.");
  hall(46, -10, 9, 6, 3.6, "무기 창고", "warehouse", O);
  hall(-16, 12, 8, 6, 3.4, null, null, O);
  hall(16, 12, 8, 6, 3.4, null, null, O);
  elements.push({ kind: "chest", x: -24, z: -10, zone: O });
  // 지정 스승 (입문·중급): 산채 졸개=막도법, 망보기=철신공
  npc("nokrim_npc2", "산채 졸개", 8, -2, "sapa", "sapa", O,
    "채주님 심기를 거스르지 마시오. 막도법은 내가 가르치오. 신용부터 쌓으시오.",
    { wanderRadius: 1.2 });
  npc("nokrim_npc3", "망보기", 10.5, 14.5, "sapa", "sapa", O,
    "표행이 오는지 망보는 중이오. 철신공은 내가 가르치오. 몸이 버텨야 산길에서 사오.",
    { wanderRadius: 0.8 });
  npc("nokrim_arena_bandit", "연무장 졸개", -8, -2, "sapa", "sapa", O,
    "수련이라면 마당 연무장부터요. 개산대도는 채주님께 배우오.",
    { wanderRadius: 2.5 });
  npc("nokrim_outer_patrol", "순찰 졸개", 18, 4, "sapa", "patrol", O,
    "산채 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 4], [18, -14], [-18, -14], [-18, 4]], speed: 1.7 });
  npc("nokrim_bandit1", "산채 졸개", -24, 14, "sapa", "sapa", O,
    "신입은 길목 의뢰와 산채 의뢰로 신용부터 쌓으시오.", { wanderRadius: 3 });
  npc("nokrim_bandit2", "산채 졸개", 24, -14, "sapa", "sapa", O,
    "장물은 장물전당포에서, 무기는 산채 대장간에서 다루오.", { wanderRadius: 3 });
  npc("nokrim_drinker1", "술꾼 졸개", -14, 16.5, "sapa", "sapa", O,
    "헤헤, 통행료 받은 날은 술이 도오. 한 잔 하시겠소?", { wanderRadius: 2 });
  npc("nokrim_drinker2", "술꾼 졸개", -8, 16.5, "sapa", "sapa", O,
    "어젯밤 표행이 산을 넘었지요. 더는 공짜 소식이 아니오.", { wanderRadius: 2 });

  // ---------- 후채 (소속원만): 채주·장물 창고·비급·형당 ----------
  const C = "core";
  npc("nokrim_inner_guard", "내문지기", 3.4, -15.5, "sapa", "guard", P,
    "내문 안쪽은 소속 졸개만 들어가오. 손님은 손님막사로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -34, 15, 8, 4.6, "채주 막사", "office", C);
  owner("nokrim_steward", "막사지기", 0, -34, 8, "sapa", "clerk", C,
    "막사에서는 산채의 큰일을 논하오. 채주님은 막사 앞에 계시오.");
  hall(-28, -34, 11, 7, 4, "장물 창고", "warehouse", C);
  owner("nokrim_warehouse", "장물 창고지기", -28, -34, 7, "sapa", "clerk", C,
    "장물 장부는 여기서만 열람하오. 소속과 신용이 서야 하오.");
  hall(28, -34, 11, 7, 4, "비급 막사", "book", C);
  owner("nokrim_librarian", "비급지기", 28, -34, 7, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(-14, -34, 8, 6, 3.6, "은전 창고", "warehouse", C);
  hall(14, -34, 8, 6, 3.6, "부채주 거처", "house", C);
  hall(-44, -34, 8, 6, 3.4, null, null, C);
  hall(44, -34, 8, 6, 3.4, null, null, C);
  hall(-20, -52, 11, 7, 4, "형당", "office", C);
  owner("nokrim_discipline", "형당지기", -20, -52, 7, "sapa", "sapa", C,
    "산채 규율을 어기면 형당에서 값을 치르오. 의형제라도 예외는 없소.");
  hall(20, -52, 11, 7, 4, "채주 거처", "house", C);
  hall(0, -52, 12, 7, 4.2, "의형제 사당", "shrine", C);
  owner("nokrim_shrine", "사당지기", 0, -52, 7, "sapa", "clerk", C,
    "의형제 결의는 이 사당에서 맺소. 배신하면 강호가 기억하오.");
  hall(-40, -52, 8, 6, 3.4, null, null, C);
  hall(40, -52, 8, 6, 3.4, null, null, C);
  // 지정 스승 (상승): 녹림 채주=개산대도 (채주 막사 앞)
  npc("nokrim_npc1", "녹림 채주", 0, -26, "sapa", "chief", C,
    "산길은 우리 땅이오. 통행료는 섭섭지 않게. 개산대도는 내가 전수하오.",
    { wanderRadius: 0.8 });
  npc("nokrim_deputy", "부채주", -20, -26, "sapa", "sapa", C,
    "채주님 다음은 나요. 산채 일은 신용으로 굴러가오.", { wanderRadius: 0.8 });
  npc("nokrim_elder", "원로 졸개", 20, -26, "sapa", "sapa", C,
    "젊은 졸개는 귀를 열고 입을 닫는 법부터 익히게.", { wanderRadius: 0.8 });
  npc("nokrim_core_bandit1", "산채 졸개", -12, -44, "sapa", "sapa", C,
    "후채는 조용히 장물을 정리하는 곳이오.", { wanderRadius: 2.5 });
  npc("nokrim_core_bandit2", "산채 졸개", 12, -44, "sapa", "sapa", C,
    "개산대도는 채주님만 전수하오. 지위와 신용이 서야 하오.", { wanderRadius: 2.5 });

  // ---------- 소품: 소나무·나무·등롱·깃발·약초 ----------
  for (const [x, z] of [[-52, 40], [52, 56], [-24, 40], [24, 40],
      [-52, 12], [52, 12], [-52, -28], [52, -28], [-36, -60], [36, -60]])
    props.push({ kind: "tree", x, z, color: LEAF });
  for (const [x, z] of [[-52, 24], [52, 24], [-38, -16], [38, -16],
      [-52, 62], [52, 40]])
    props.push({ kind: "pine", x, z, color: LEAF });
  // 등롱 색으로 구역을 읽는다: 길목 따뜻한 주황 → 관문 붉은 횃불빛 →
  // 마당 호박색 → 후채 짙은 붉은빛
  for (const [x, z, color] of [
      [-8, 52, 0xffb36a], [8, 52, 0xffb36a],
      [-5, 20, 0xff5a3a], [5, 20, 0xff5a3a],
      [-14, 4, 0xe89a3a], [14, 4, 0xe89a3a],
      [-14, -14, 0xe89a3a], [14, -14, 0xe89a3a],
      [-10, -26, 0xb83a2a], [10, -26, 0xb83a2a],
      [-10, -44, 0xb83a2a], [10, -44, 0xb83a2a]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  // 녹림 깃발: 관문과 후채 입구의 녹색 기
  for (const [x, z, color] of [[-7, 19, 0x3e6a2e], [7, 19, 0x3e6a2e],
      [-10, -31, 0x2e5222], [10, -31, 0x2e5222]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  for (const [x, z, s] of [[-18, 30, 1.1], [18, 32, 1], [-24, 2, 0.9],
      [24, -6, 1], [-36, -44, 0.9]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0x7a7a6e });
  props.push(
    { kind: "well", x: -26, z: 55 },
    { kind: "cart", x: 10, z: 64 },
    { kind: "jar", x: -10, z: 44 },
    { kind: "jar", x: 12, z: 44 },
    { kind: "crate", x: 40, z: 2 },
    { kind: "crate", x: -40, z: -16 },
    { kind: "crate", x: -21, z: -28 },
    { kind: "herb", x: -16, z: 30, tag: "herb", label: "산길 약초" },
    { kind: "herb", x: 18, z: 28, tag: "herb", label: "산길 약초" },
    { kind: "herb", x: -24, z: 24, tag: "herb", label: "산길 약초" },
  );

  const layout = {
    id: "nokrim",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0x6f8a4e, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF,
      rock: 0x7a7a6e },
    zones: [
      { id: "path", name: "통행료 관문", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "망루와 목책 관문. 관문지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "후채", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "채주 막사·장물 창고·비급 막사·형당. 소속 졸개만 들어간다." },
      { id: "outer", name: "산채 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "손님막사·장물전당포·산채 대장간·졸개 식당·연무장. 허락받은 손님까지." },
      { id: "village", name: "태행산 길목", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "표행이 쉬는 주막거리. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 53, w: 100, d: 7, color: 0xb89a6e },
      { x: 0, z: 26, w: 7, d: 80, color: 0xa89068 },
      { x: 0, z: 4, w: 84, d: 6, color: 0xa0825c },
      { x: 0, z: -26, w: 84, d: 6, color: 0x947650 },
      { x: 0, z: -44, w: 84, d: 6, color: 0x947650 },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 62 },
    exits: [{ x: 0, z: 66, label: "태행산 길" }],
    spawnPoints: { start: { x: 0, z: -8 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`nokrim: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`nokrim: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`nokrim: 닫힌 건물에 facility ${h.x},${h.z}`);
    // 구역 등급 이름표 금지: 간판은 시설 이름으로만 읽혀야 한다
    if (h.sign && /구역|사파|정파/.test(h.sign))
      throw new Error(`nokrim: 간판에 구역 이름표 ${h.sign}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`nokrim: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`nokrim: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`nokrim: element ${e.kind} 구역 없음 ${e.zone}`);
  // 지정 스승 3인은 무공 데이터 teacherNpcId와 id·이름이 같아야 한다
  for (const [id, name] of [["nokrim_npc1", "녹림 채주"],
      ["nokrim_npc2", "산채 졸개"], ["nokrim_npc3", "망보기"]]) {
    const n = npcs.find((m) => m.id === id);
    if (!n || n.name !== name)
      throw new Error(`nokrim: 지정 스승 ${id} ${name} 없음`);
  }
  if (npcs.filter((n) => n.job === "guard").length < 3)
    throw new Error("nokrim: 관문지기(guard)가 부족하다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`nokrim: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  // 기존 좌표 보존: 출신 시작 자리(0,-8)는 마당 안, 역참은 길목 안
  if (layout.spawnPoints.start.x !== 0 || layout.spawnPoints.start.z !== -8)
    throw new Error("nokrim: 출신 시작 자리 (0,-8) 유지 실패");
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildNokrim();
const idx = data.layouts.findIndex((l) => l.id === "nokrim");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`nokrim: bounds 112x132, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
