// 수로채 나루터 레이아웃 생성기 (자율 개선: 사파 거점 전환).
// 템플릿 폴백(강변 건물 3채·부두·NPC 3명, 54x48m)을 데이터 레이아웃
// 거점으로 확장한다. 패턴은 tools/gen-nokrim.mjs를 따르되 나루터답게
// 동쪽 강(canal+부두 다리)과 목책·망루·푸른 깃발로 구역을 읽는다:
// 나루 마을(공개: 객잔·상점·역참·공개 부두 뱃사공) → 수채 관문
// (공개, 관문지기 허락 창구·강세 징수) → 수채 마당(허락/신용 손님까지:
// 손님막사·장물전당포·수채 대장간·졸개 반당·연무장·수채 부두) →
// 안채(소속원만: 두목 막사·장물 창고·비급 막사·형당). 구역 이름표로
// 등급을 써붙이지 않고 목책·망루·등롱 색·NPC 구성·간판으로 구분한다.
// 출입 판정은 기존 sect-access 패턴(sect_village/sect_path 공개,
// sect_outer 허락, sect_core 소속원만)을 그대로 쓴다.
// 기존 시스템 좌표: legacy 출신(origin_surochae) 시작 자리 (-8,0)는
// 수채 마당 연무장 그대로 spawnPoints.start에 유지한다. 역참은 옛
// 템플릿 (-22,0, 마당 안)에서 나루 마을 (-8,62)으로 옮기고
// data/worldmap.json·코어/게임 미러 travelPoint를 함께 동기화한다.
// 배편은 공개 구역 나루터 뱃사공(job boatman)이 팔아 허락 없이도
// 승선할 수 있고, 마당 부두의 뱃사공 스승도 같은 메뉴를 연다.
// 지정 스승 4인(짐꾼=입문도, 수적 두목 강표=낭도법, 뱃사공=답랑보,
// 수로채 두목=격랑장)은 무공 데이터 teacherNpcId와 같은 id·이름으로
// 스폰한다. 입문·중급은 마당(손님), 상승은 안채(소속원만).
// 병합 주의: 이 생성기는 hub-layouts.json에서 자기 id만 교체/추가하므로
// 흑도 등 다른 레이아웃 생성기와 순서 무관하게 양쪽이 남는다. 병합 후
// 두 생성기와 embed를 다시 돌리면 된다.
// 사용: node tools/gen-surochae.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

// 구역별 팔레트: 마을은 밝은 흙벽·청회색 지붕, 안쪽으로 갈수록 어둡다.
const PAL = {
  village: [0xc8b088, 0x5a6a72],
  path: [0xb09a72, 0x4c5a62],
  outer: [0x9a8560, 0x42525a],
  core: [0x877454, 0x36444c],
};
const LEAF = 0x4a7a52;
const STOCKADE = 0x5a4632; // 목책 목재색

function buildSurochae() {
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
      color: role === "sapa" ? 0x3a5a6a : role === "martial" ? 0x5a7a7a
        : 0x9a7a4a, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 강: 동쪽 x 32..56. 부두 다리 3곳(마을·마당·안채)이 물 위로 뻗고
  // 배 소품이 닿는다. 목책은 강변(x=32)까지 이어져 부두길도 관문을
  // 거친다. 마당 관문(z=18)과 안채 내문(z=-18), 가운데 문(x=-8)만 연다.
  elements.push(
    { kind: "canal", x: 44, z: 0, w: 24, d: 132, bridges: [53, 0, -44] },
    { kind: "fence", x: -33.75, z: 18, w: 44.5, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "outer" },
    { kind: "fence", x: 13.75, z: 18, w: 36.5, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "outer" },
    { kind: "fence", x: -33.75, z: -18, w: 44.5, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "core" },
    { kind: "fence", x: 13.75, z: -18, w: 36.5, d: 0.4, h: 2.4, baseY: 0,
      color: STOCKADE, zone: "core" },
    { kind: "gate", x: -8, z: 18, baseY: 0, sign: "수로채",
      color: 0x2a5a7a, zone: "path" },
    { kind: "gate", x: -8, z: -18, baseY: 0, color: 0x224a66, zone: "path" },
    { kind: "arena", x: -8, z: -2, w: 18, d: 12, baseY: 0, ring: true,
      zone: "outer" },
    { kind: "signpost", x: -5, z: 62, zone: "village" },
  );

  // ---------- 나루 마을 (공개): 배와 짐이 오가는 나루 거리 ----------
  const V = "village";
  hall(-40, 46, 13, 8, 4, "나루객잔", "inn", V);
  owner("surochae_innkeeper", "객잔 주인", -40, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 장강 나루라 배 손님과 표행이 끊이지 않소. 수채 소식은 점소이 귀가 밝소.");
  npc("surochae_waiter", "점소이", -37, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 배편은 부두 뱃사공에게, 수채 용무는 관문지기에게 밝히시지요.",
    { wanderRadius: 1.2 });
  hall(-22, 46, 10, 7, 3.6, "나루약방", "pharmacy", V);
  owner("surochae_pharmacist", "약방 주인", -22, 46, 7, "commoner", "pharmacist", V,
    "물에 빠진 뱃사람이며 칼 맞은 수적이며, 상처약이 늘 모자라오.");
  hall(6, 46, 10, 7, 3.6, "건량점", "shop", V);
  owner("surochae_grocer", "건량점 주인", 6, 46, 7, "commoner", "merchant", V,
    "배에서 먹을 건량이며 밧줄이며, 강 건널 채비는 여기서 챙기시오.");
  hall(22, 46, 9, 6, 3.4, "나루역참", "station", V);
  owner("surochae_station", "역참지기", 22, 46, 6, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오. 배편은 부두 뱃사공이 파오.");
  hall(-52, 46, 8, 6, 3.2, null, null, V);
  hall(-40, 60, 11, 7, 3.8, "나루잡화점", "shop", V, Math.PI);
  owner("surochae_shopkeeper", "잡화점 주인", -40, 60, 7, "commoner", "merchant", V,
    "횃불이며 부싯돌이며, 밤배 채비는 여기서 챙기시오.", Math.PI);
  hall(-22, 60, 10, 7, 3.8, "나루주루", "restaurant", V, Math.PI);
  owner("surochae_restaurant", "주루 주인", -22, 60, 7, "commoner",
    "restaurant_host", V, "강 위 소식은 술잔 기울이는 자리에서 다 나오오.", Math.PI);
  hall(6, 60, 11, 7, 3.8, "나루전당포", "pawn", V, Math.PI);
  owner("surochae_pawn", "전당포 주인", 6, 60, 7, "commoner", "merchant", V,
    "맡길 물건이 있으면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(22, 60, 10, 7, 3.6, "선구점", "shop", V, Math.PI);
  owner("surochae_chandler", "선구점 주인", 22, 60, 7, "commoner", "merchant", V,
    "돛이며 밧줄이며 노며, 배 고칠 것은 다 두었소. 수채 배도 여기서 고치오.",
    Math.PI);
  hall(-52, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-31, 52, "술 노점"], [-15, 52, "건량 노점"],
      [-1, 52, "어물 노점"], [15, 52, "밧줄 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x3a6a7a });
  elements.push({ kind: "table", x: -35, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V });
  // 공개 부두 뱃사공: 허락 없이도 배편을 산다 (river.js 배편 메뉴)
  npc("surochae_ferryman", "나루터 뱃사공", 28, 50, "commoner", "boatman", V,
    "큰 배를 띄우오. 강 따라 가면 길보다 빠르지요. 수로채 식구는 반값이오.",
    { wanderRadius: 0.6 });
  npc("surochae_informant", "나루 정보상", -12, 55, "sapa", "informant", V,
    "수채 코앞에서 정보를 사다니, 값은 제대로 치러야 하오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "장강 나루라 배가 늘 오가오. 수채 마당은 우리도 함부로 못 가오.",
    "새벽이면 연무장에서 도 휘두르는 소리가 강물 소리에 섞여 들리오.",
    "수채에 용무가 있으면 관문지기에게 밝히고 허락부터 받으시오. 신용이 서면 정파도 들인다오.",
    "어물은 새벽 배에서 바로 받아 오오. 객잔에서 의뢰도 받는다오.",
    "강세를 내면 배는 안전하오. 안 내고 버티면 그게 더 비싸지오.",
    "밤이면 망루 등롱이 강 위까지 보이오. 망보기가 배를 세는 거요.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-34, 2, -48, 18, -18, 24][i], z = i % 2 ? 56 : 53;
    npc(`surochae_resident${i + 1}`, "나루 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > -8 ? -14 : -2, 53],
          [x > -8 ? -14 : -2, 56], [x, 56]] : undefined });
  });
  npc("surochae_traveler", "행상인", -4, 58, "commoner", "merchant", V,
    "강 건너 장에 물건 대러 가는 길이오. 배편부터 끊어야겠소.",
    { route: [[-4, 58], [-4, 52], [24, 52], [24, 58]], speed: 1.5 });
  npc("surochae_porter", "짐꾼", -5, 50, "commoner", "porter", V,
    "졸개 반당까지 쌀을 져 나르는 길이오. 관문에서 짐 검사를 받소.",
    { route: [[-5, 52], [-5, 22], [-5, 8], [0, 8]], speed: 1.6 });

  // ---------- 수채 관문 (공개): 망루·관문지기 허락 창구·강세 ----------
  const P = "path";
  hall(-24, 26, 6, 6, 6.5, null, null, P); // 서망루 (이름 없는 건물)
  hall(8, 26, 6, 6, 6.5, null, null, P);   // 동망루
  for (const x of [-16, 0])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x2e5a6a });
  npc("surochae_guard1", "관문지기", -11.4, 20.5, "sapa", "guard", P,
    "멈추시오. 강 위는 우리 법이 통하오. 용무를 밝히시오. 마당은 허락 없이 못 들어가오.",
    { wanderRadius: 0.8 });
  npc("surochae_guard2", "관문지기", -4.6, 20.5, "sapa", "guard", P,
    "같은 사파면 허락은 해 드리리다. 정파는 신용이 서야 손님으로 들이오.",
    { wanderRadius: 0.8 });
  npc("surochae_toll", "강세 징수꾼", 2, 29.5, "sapa", "merchant", P,
    "배 한 척에 얼마, 짐 한 수레에 얼마. 값이 정해져 있으니 흥정은 짧게 하시오.",
    { wanderRadius: 0.6 });
  npc("surochae_path_patrol", "순찰 졸개", 14, 26, "sapa", "patrol", P,
    "관문 앞길을 순찰 중이오. 목책은 넘지 마시오.",
    { route: [[14, 26], [14, 20], [-20, 20], [-20, 26]], speed: 1.7 });
  npc("surochae_bank_patrol", "강변 순찰 졸개", 28, 26, "sapa", "patrol", P,
    "부두길을 순찰 중이오. 허락 없는 배는 못 대오.",
    { route: [[28, 32], [28, 20]], speed: 1.6 });
  npc("surochae_messenger", "전령 졸개", -8, 32, "sapa", "sapa", P,
    "나루 마을과 수채를 오가는 전령이오. 배 소식은 두목님께 먼저 가오.",
    { route: [[-8, 32], [-8, 21], [-8, 8], [-24, 8], [-32, 8]], speed: 2.0 });

  // ---------- 수채 마당 (허락/신용 손님까지): 수적 생활 ----------
  const O = "outer";
  hall(-40, 8, 12, 7, 4, "손님막사", "house", O);
  owner("surochae_host", "지객 졸개", -40, 8, 7, "sapa", "sapa", O,
    "손님은 손님막사에서 쉬시오. 안채는 소속 졸개만 들어가오.");
  hall(-52, 8, 8, 6, 3.4, null, null, O);
  hall(6, 8, 11, 7, 4, "졸개 반당", "restaurant", O);
  owner("surochae_cook", "반당지기", 6, 8, 7, "commoner", "waiter", O,
    "졸개 밥은 여기서 하오. 허락받은 손님도 드시오. 술은 따로 값을 받소.");
  hall(20, 8, 9, 6, 3.6, "졸개 숙소", "house", O);
  hall(-40, -10, 11, 7, 3.8, "장물전당포", "pawn", O);
  owner("surochae_fence", "장물전당포 주인", -40, -10, 7, "sapa", "merchant", O,
    "장물은 여기서 처분하시오. 신용이 서면 값을 후하게 쳐 드리리다. 출처는 묻지 않소.");
  hall(-52, -10, 8, 6, 3.4, null, null, O);
  hall(6, -10, 11, 7, 3.8, "수채 대장간", "smithy", O);
  owner("surochae_smith", "수채 대장장이", 6, -10, 7, "commoner", "smith", O,
    "도 벼리기와 닻 수선은 내가 하오. 값은 신용 따라 다르오.");
  hall(20, -10, 9, 6, 3.6, "선구 창고", "warehouse", O);
  hall(-22, 12, 8, 6, 3.4, null, null, O);
  hall(-22, -14, 8, 6, 3.4, null, null, O);
  elements.push({ kind: "chest", x: -31, z: -10, zone: O });
  // 지정 스승 (입문·중급): 짐꾼=입문도, 강표=낭도법, 뱃사공=답랑보
  npc("surochae_npc3", "짐꾼", -2, -4, "sapa", "porter", O,
    "짐 나르는 법부터 익히시오. 입문도는 내가 가르치오. 신용부터 쌓으시오.",
    { wanderRadius: 1.2 });
  npc("river_master_npc", "수적 두목 강표", 27, -4, "sapa", "sapa", O,
    "부두 끝에서는 내 말이 법이오. 낭도법은 내가 가르치오. 파도처럼 밀려드는 도세요.",
    { wanderRadius: 0.8 });
  npc("surochae_npc2", "뱃사공", 27, 4, "sapa", "boatman", O,
    "물살이 거세니 짐을 단단히 묶으시오. 답랑보는 내가 가르치오. 배편도 여기서 끊소.",
    { wanderRadius: 0.8 });
  npc("surochae_arena_bandit", "연무장 졸개", -14, -2, "sapa", "sapa", O,
    "수련이라면 마당 연무장부터요. 격랑장은 두목님께 배우오.",
    { wanderRadius: 2.5 });
  npc("surochae_outer_patrol", "순찰 졸개", 14, 4, "sapa", "patrol", O,
    "수채 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[14, 4], [14, -14], [-26, -14], [-26, 4]], speed: 1.7 });
  npc("surochae_bandit1", "수채 졸개", -28, 14, "sapa", "sapa", O,
    "신입은 나루 의뢰와 수채 의뢰로 신용부터 쌓으시오.", { wanderRadius: 3 });
  npc("surochae_bandit2", "수채 졸개", 14, -14, "sapa", "sapa", O,
    "장물은 장물전당포에서, 무기는 수채 대장간에서 다루오.", { wanderRadius: 3 });
  npc("surochae_drinker1", "술꾼 졸개", -20, 16.5, "sapa", "sapa", O,
    "헤헤, 강세 받은 날은 술이 도오. 한 잔 하시겠소?", { wanderRadius: 2 });
  npc("surochae_drinker2", "술꾼 졸개", -14, 16.5, "sapa", "sapa", O,
    "어젯밤 큰 배가 강을 건넜지요. 더는 공짜 소식이 아니오.", { wanderRadius: 2 });

  // ---------- 안채 (소속원만): 두목·장물 창고·비급·형당 ----------
  const C = "core";
  npc("surochae_inner_guard", "내문지기", -4.6, -15.5, "sapa", "guard", P,
    "내문 안쪽은 소속 졸개만 들어가오. 손님은 손님막사로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(-8, -34, 15, 8, 4.6, "두목 막사", "office", C);
  owner("surochae_steward", "막사지기", -8, -34, 8, "sapa", "clerk", C,
    "막사에서는 수채의 큰일을 논하오. 두목님은 막사 앞에 계시오.");
  hall(-32, -34, 11, 7, 4, "장물 창고", "warehouse", C);
  owner("surochae_warehouse", "장물 창고지기", -32, -34, 7, "sapa", "clerk", C,
    "장물 장부는 여기서만 열람하오. 소속과 신용이 서야 하오.");
  hall(16, -34, 11, 7, 4, "비급 막사", "book", C);
  owner("surochae_librarian", "비급지기", 16, -34, 7, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(-20, -34, 8, 6, 3.6, "은전 창고", "warehouse", C);
  hall(4, -34, 8, 6, 3.6, "부채주 거처", "house", C);
  hall(-48, -34, 8, 6, 3.4, null, null, C);
  hall(28, -34, 8, 6, 3.4, null, null, C);
  hall(-24, -52, 11, 7, 4, "형당", "office", C);
  owner("surochae_discipline", "형당지기", -24, -52, 7, "sapa", "sapa", C,
    "수채 규율을 어기면 형당에서 값을 치르오. 의형제라도 예외는 없소.");
  hall(12, -52, 11, 7, 4, "두목 거처", "house", C);
  hall(-6, -52, 12, 7, 4.2, "강신 사당", "shrine", C);
  owner("surochae_shrine", "사당지기", -6, -52, 7, "sapa", "clerk", C,
    "의형제 결의는 이 사당에서 맺소. 강신이 배신을 기억하오.");
  hall(-44, -52, 8, 6, 3.4, null, null, C);
  hall(26, -52, 8, 6, 3.4, null, null, C);
  // 지정 스승 (상승): 수로채 두목=격랑장 (두목 막사 앞)
  npc("surochae_npc1", "수로채 두목", -8, -26, "sapa", "chief", C,
    "강 위에서는 우리 법이 통하오. 강세는 섭섭지 않게. 격랑장은 내가 전수하오.",
    { wanderRadius: 0.8 });
  npc("surochae_deputy", "부채주", -24, -26, "sapa", "sapa", C,
    "두목님 다음은 나요. 수채 일은 신용으로 굴러가오.", { wanderRadius: 0.8 });
  npc("surochae_elder", "원로 졸개", 8, -26, "sapa", "sapa", C,
    "젊은 졸개는 물살 읽는 법부터 익히게.", { wanderRadius: 0.8 });
  npc("surochae_core_bandit1", "수채 졸개", -18, -44, "sapa", "sapa", C,
    "안채는 조용히 장물을 정리하는 곳이오.", { wanderRadius: 2.5 });
  npc("surochae_core_bandit2", "수채 졸개", 6, -44, "sapa", "sapa", C,
    "격랑장은 두목님만 전수하오. 지위와 신용이 서야 하오.", { wanderRadius: 2.5 });

  // ---------- 소품: 대나무·나무·등롱·깃발·배·약초 ----------
  for (const [x, z] of [[-52, 40], [-30, 40], [14, 40], [-52, 14],
      [-52, -26], [-36, -62], [20, -62]])
    props.push({ kind: "tree", x, z, color: LEAF });
  for (const [x, z] of [[-54, 24], [28, 38], [28, 12], [28, -26],
      [-54, 62], [28, -58]])
    props.push({ kind: "bamboo", x, z, color: LEAF });
  // 등롱 색으로 구역을 읽는다: 마을 따뜻한 주황 → 관문 붉은빛 →
  // 마당 호박색 → 안채 짙은 붉은빛, 부두는 청록
  for (const [x, z, color] of [
      [-16, 52, 0xffb36a], [0, 52, 0xffb36a],
      [-13, 20, 0xff5a3a], [-3, 20, 0xff5a3a],
      [-20, 4, 0xe89a3a], [4, 4, 0xe89a3a],
      [-20, -14, 0xe89a3a], [4, -14, 0xe89a3a],
      [-18, -26, 0xb83a2a], [2, -26, 0xb83a2a],
      [-18, -44, 0xb83a2a], [2, -44, 0xb83a2a],
      [30, 50, 0x6ac8c8], [30, 3, 0x6ac8c8], [30, -41, 0x6ac8c8]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  // 수로채 깃발: 관문과 안채 입구의 푸른 기
  for (const [x, z, color] of [[-15, 19, 0x2a5a7a], [-1, 19, 0x2a5a7a],
      [-18, -31, 0x1e4460], [2, -31, 0x1e4460]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  // 강 위 배: 마을·마당·안채 부두에 닿은 배
  for (const [x, z] of [[48, 47], [48, -7], [48, -51], [52, 24]])
    props.push({ kind: "boat", x, z, baseY: 0 });
  for (const [x, z, s] of [[30, 44, 1], [30, 24, 0.9], [30, -10, 1],
      [30, -32, 0.9], [-36, -44, 0.9]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0x7a7a6e });
  props.push(
    { kind: "well", x: -32, z: 56 },
    { kind: "cart", x: 2, z: 64 },
    { kind: "jar", x: -18, z: 44 },
    { kind: "jar", x: 14, z: 44 },
    { kind: "crate", x: 26, z: 2 },
    { kind: "crate", x: -46, z: -16 },
    { kind: "crate", x: -27, z: -28 },
    { kind: "herb", x: 28, z: 40, tag: "herb", label: "강변 약초" },
    { kind: "herb", x: -24, z: 24, tag: "herb", label: "강변 약초" },
    { kind: "herb", x: 28, z: -24, tag: "herb", label: "강변 약초" },
  );

  const layout = {
    id: "surochae",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0x6a8a5e, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF,
      rock: 0x7a7a6e },
    zones: [
      { id: "path", name: "수채 관문", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "망루와 목책 관문. 관문지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "안채", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "두목 막사·장물 창고·비급 막사·형당. 소속 졸개만 들어간다." },
      { id: "outer", name: "수채 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "손님막사·장물전당포·수채 대장간·졸개 반당·연무장·수채 부두. 허락받은 손님까지." },
      { id: "village", name: "나루 마을", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "배와 짐이 오가는 나루 거리. 객잔·상점·역참·공개 부두가 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: -12, z: 53, w: 88, d: 7, color: 0xb89a6e },
      { x: -8, z: 24, w: 7, d: 84, color: 0xa89068 },
      { x: 28, z: 0, w: 4, d: 132, color: 0x9a7a52 },
      { x: -12, z: 4, w: 88, d: 6, color: 0xa0825c },
      { x: -12, z: -26, w: 88, d: 6, color: 0x947650 },
      { x: -12, z: -44, w: 88, d: 6, color: 0x947650 },
    ],
    elements, props, npcs,
    travelPoint: { x: -8, z: 62 },
    exits: [{ x: -8, z: 66, label: "장강 나루터 길" }],
    spawnPoints: { start: { x: -8, z: 0 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`surochae: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
    // 강(x>=32) 위에는 건물을 세우지 않는다
    if (a.x + a.w / 2 > 32) throw new Error(`surochae: 강 위 건물 ${a.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`surochae: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`surochae: 닫힌 건물에 facility ${h.x},${h.z}`);
    // 구역 등급 이름표 금지: 간판은 시설 이름으로만 읽혀야 한다
    if (h.sign && /구역|사파|정파/.test(h.sign))
      throw new Error(`surochae: 간판에 구역 이름표 ${h.sign}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`surochae: npc id 중복 ${n.id}`);
    ids.add(n.id);
    if (n.x > 32) throw new Error(`surochae: npc ${n.id}가 강 위에 있다`);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`surochae: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`surochae: element ${e.kind} 구역 없음 ${e.zone}`);
  // 지정 스승 4인은 무공 데이터 teacherNpcId와 id·이름이 같아야 한다
  for (const [id, name] of [["surochae_npc1", "수로채 두목"],
      ["surochae_npc2", "뱃사공"], ["surochae_npc3", "짐꾼"],
      ["river_master_npc", "수적 두목 강표"]]) {
    const n = npcs.find((m) => m.id === id);
    if (!n || n.name !== name)
      throw new Error(`surochae: 지정 스승 ${id} ${name} 없음`);
  }
  if (npcs.filter((n) => n.job === "guard").length < 3)
    throw new Error("surochae: 관문지기(guard)가 부족하다");
  // 배편은 공개 구역에서 팔아야 한다 (허락 없이 승선)
  const ferry = npcs.find((n) => n.id === "surochae_ferryman");
  if (!ferry || ferry.job !== "boatman" || ferry.zone !== "village")
    throw new Error("surochae: 공개 부두 뱃사공(boatman)이 마을에 없다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`surochae: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  // 기존 좌표 보존: 출신 시작 자리(-8,0)는 마당 안, 역참은 마을 안
  if (layout.spawnPoints.start.x !== -8 || layout.spawnPoints.start.z !== 0)
    throw new Error("surochae: 출신 시작 자리 (-8,0) 유지 실패");
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildSurochae();
const idx = data.layouts.findIndex((l) => l.id === "surochae");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`surochae: bounds 112x132, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
