// 흑도 뒷골목 레이아웃 생성기 (자율 개선 트랙 A: 사파 거점 전환).
// 템플릿 폴백(기루·도박장·암시장 골목, NPC 3명)을 데이터 레이아웃
// 거점으로 확장한다. 패턴은 tools/gen-nokrim.mjs를 따르되 도시 뒷골목답게
// 담장·붉은 등롱·검은 깃발로 구역을 읽는다: 홍등 골목(공개 상가·역참)
// → 뒷골목 어귀(공개, 골목지기 허락 창구) → 조직 마당(허락/신용 손님까지:
// 손님사랑·도박장·장물전당포·대장간·연무장) → 안쪽 골목(소속원만:
// 본당·암시장·비급방·금고·징벌방). 구역 이름표로 등급을 써붙이지 않고
// 담장·등롱 색·NPC 구성·간판으로 구분한다. 출입 판정은 기존 sect-access
// 패턴(sect_village/sect_path 공개, sect_outer 허락, sect_core 소속원만)을
// 그대로 쓴다: 흑도 소속은 자유, 같은 사파는 어귀에서 허락, 정파·마교 등
// 긴장 진영은 신용 35 이상일 때만 손님으로 들인다.
// 기존 시스템 좌표: legacy 출신(origin_heukdo)·사파 시작 자리 (-18,0)와
// 흑도 거두 마삼도 자리 (-16,0, SAPA_MASTER_TEACHERS)는 조직 마당 서쪽에
// 그대로 유지한다. 역참은 옛 템플릿 (-22,0, 마당 안)에서 홍등 골목
// (0,62)으로 옮기고 data/worldmap.json·코어/게임 미러 travelPoint를 함께
// 동기화한다. 지정 스승 3인(흑도 왈패=입문도 마당 연무장, 도박장
// 문지기=야행보 도박장 앞, 암시장 상인=혈수장 안쪽 암시장)은 무공 데이터
// teacherNpcId와 같은 id·이름으로 스폰한다.
// 사용: node tools/gen-heukdo.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

// 구역별 팔레트: 홍등 골목은 사람 사는 회벽, 안쪽으로 갈수록 어두운 벽돌.
const PAL = {
  village: [0xb8a488, 0x5a4638],
  path: [0xa08a6e, 0x4c3a30],
  outer: [0x8f7a5e, 0x42322a],
  core: [0x7d6a52, 0x362a24],
};
const LEAF = 0x4a5a3e;
const WALL = 0x5c4a3c; // 골목 담장 벽돌색

function buildHeukdo() {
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
      color: role === "sapa" ? 0x4a2a3a : role === "martial" ? 0x5a4a5a
        : 0x9a7a5a, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 담장: 조직 마당 어귀(z=18)와 안쪽 골목 내문(z=-18). 가운데 문만 열어
  // 두고, 담장을 넘으면 무단 진입 판정이 뜬다 (sect-access).
  elements.push(
    { kind: "fence", x: -29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: 29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: -29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "fence", x: 29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "gate", x: 0, z: 18, baseY: 0, sign: "흑도 뒷골목",
      color: 0x3a2a30, zone: "path" },
    { kind: "gate", x: 0, z: -18, baseY: 0, color: 0x2e2228, zone: "path" },
    { kind: "arena", x: 0, z: -2, w: 18, d: 12, baseY: 0, ring: true,
      zone: "outer" },
    { kind: "signpost", x: 3, z: 62, zone: "village" },
  );

  // ---------- 홍등 골목 (공개): 개봉 시전과 맞붙은 상가 ----------
  const V = "village";
  hall(-16, 46, 13, 8, 4.2, "홍등객잔", "inn", V);
  owner("heukdo_innkeeper", "객잔 주인", -16, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 개봉 시전에서 한 골목만 들어오면 여기요. 조직 소식은 점소이 귀가 밝소.");
  npc("heukdo_waiter", "점소이", -13, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 안쪽에 용무가 있으면 골목지기에게 허락부터 받으시지요.",
    { wanderRadius: 1.2 });
  hall(16, 46, 10, 7, 3.6, "뒷골목약방", "pharmacy", V);
  owner("heukdo_pharmacist", "약방 주인", 16, 46, 7, "commoner", "pharmacist", V,
    "칼 맞은 왈패 상처약부터 숙취약까지 대느라 약재가 늘 모자라오.");
  hall(-34, 46, 10, 7, 3.6, "골목잡화점", "shop", V);
  owner("heukdo_grocer", "잡화점 주인", -34, 46, 7, "commoner", "merchant", V,
    "횃불이며 밧줄이며, 밤골목 채비는 여기서 챙기시오.");
  hall(34, 46, 10, 7, 3.6, "골목포목점", "cloth", V);
  owner("heukdo_clothier", "포목점 주인", 34, 46, 7, "commoner", "merchant", V,
    "검은 옷감은 잘 나가오. 누가 사 가는지는 묻지 않소.");
  hall(47, 46, 9, 6, 3.4, "뒷골목역참", "station", V);
  owner("heukdo_station", "역참지기", 47, 46, 6, "commoner", "station_keeper", V,
    "말은 남쪽 골목 표지에서 빌리시오. 개봉 시전까지는 금방이오.");
  hall(-47, 46, 8, 6, 3.2, null, null, V);
  hall(-16, 60, 12, 7, 4.4, "홍련기루", "gisaeng", V, Math.PI);
  owner("heukdo_gisaeng", "기루 주인", -16, 60, 7, "commoner", "gisaeng", V,
    "술과 노래는 여기요. 조직 이야기는 술잔 기울이는 자리에서 다 나오오.", Math.PI);
  hall(16, 60, 10, 7, 3.8, "골목주루", "restaurant", V, Math.PI);
  owner("heukdo_restaurant", "주루 주인", 16, 60, 7, "commoner",
    "restaurant_host", V, "개봉 소문은 주루 탁자에서 다 나오오.", Math.PI);
  hall(-34, 60, 11, 7, 3.8, "골목전당포", "pawn", V, Math.PI);
  owner("heukdo_pawn", "전당포 주인", -34, 60, 7, "commoner", "merchant", V,
    "맡길 물건이 있으면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(34, 60, 10, 7, 3.6, "골목서점", "book", V, Math.PI);
  owner("heukdo_bookseller", "서점 주인", 34, 60, 7, "commoner", "merchant", V,
    "기초 비급과 개봉 지리서를 두었소. 흑도 비급은 조직 안에서만 다루오.",
    Math.PI);
  hall(-47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  hall(47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-7, 52, "술 노점"], [7, 52, "안주 노점"],
      [-24, 52, "약초 노점"], [24, 52, "잡화 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x7a3a3a });
  elements.push({ kind: "table", x: -12, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V });
  npc("heukdo_informant", "골목 정보상", -5, 53, "sapa", "informant", V,
    "조직 코앞에서 정보를 사다니, 값은 제대로 치러야 하오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "개봉 시전에서 한 골목 들어오면 여기요. 조직 마당은 우리도 함부로 못 가오.",
    "밤이면 홍등이 골목 끝까지 붉소. 관졸은 이 골목에 잘 안 들어오오.",
    "조직에 용무가 있으면 골목지기에게 밝히고 허락부터 받으시오. 신용이 서면 정파도 들인다오.",
    "기루에서 의뢰도 받는다오. 객잔 점소이 귀가 제일 밝소.",
    "자릿세를 내면 장사는 안전하오. 안 내고 버티면 그게 더 비싸지오.",
    "마삼도 거두는 조직 마당 서쪽에 계시오. 조직원이 아니라도 제자는 받는다오.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 56 : 53;
    npc(`heukdo_resident${i + 1}`, "골목 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > 0 ? 8 : -8, 53], [x > 0 ? 8 : -8, 56], [x, 56]]
          : undefined });
  });
  npc("heukdo_traveler", "행상인", 4, 58, "commoner", "merchant", V,
    "개봉 장에 물건 대러 가는 길이오. 자릿세부터 흥정해야겠소.",
    { route: [[4, 58], [4, 52], [-24, 52], [-24, 58]], speed: 1.5 });
  npc("heukdo_porter", "짐꾼", 3, 50, "commoner", "porter", V,
    "조직 마당까지 술을 져 나르는 길이오. 어귀에서 짐 검사를 받소.",
    { route: [[3, 52], [3, 22], [3, 8], [24, 8], [28, 8]], speed: 1.6 });

  // ---------- 뒷골목 어귀 (공개): 담장·골목지기 허락 창구 ----------
  const P = "path";
  hall(-20, 26, 6, 6, 6.5, null, null, P); // 서쪽 높은 집 (이름 없는 건물)
  hall(20, 26, 6, 6, 6.5, null, null, P);  // 동쪽 높은 집
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x6a3434 });
  npc("heukdo_guard1", "골목지기", -3.4, 20.5, "sapa", "guard", P,
    "멈추시오. 이 골목은 우리 땅이오. 용무를 밝히시오. 마당은 허락 없이 못 들어가오.",
    { wanderRadius: 0.8 });
  npc("heukdo_guard2", "골목지기", 3.4, 20.5, "sapa", "guard", P,
    "같은 사파면 허락은 해 드리리다. 정파는 신용이 서야 손님으로 들이오.",
    { wanderRadius: 0.8 });
  npc("heukdo_toll", "자릿세 징수꾼", 12, 29.5, "sapa", "merchant", P,
    "노점 한 자리에 얼마, 행상 한 짐에 얼마. 값이 정해져 있으니 흥정은 짧게 하시오.",
    { wanderRadius: 0.6 });
  npc("heukdo_path_patrol", "순찰 왈패", 14, 26, "sapa", "patrol", P,
    "골목 어귀를 순찰 중이오. 담장은 넘지 마시오.",
    { route: [[14, 26], [14, 20], [-14, 20], [-14, 26]], speed: 1.7 });
  npc("heukdo_messenger", "전령 왈패", 0, 32, "sapa", "sapa", P,
    "시전과 조직을 오가는 전령이오. 개봉 소식은 두목님께 먼저 가오.",
    { route: [[0, 32], [0, 21], [0, 8], [-24, 8], [-28, 8]], speed: 2.0 });

  // ---------- 조직 마당 (허락/신용 손님까지): 사파 생활 ----------
  const O = "outer";
  hall(-32, 8, 12, 7, 4, "손님사랑", "house", O);
  owner("heukdo_host", "지객 왈패", -32, 8, 7, "sapa", "sapa", O,
    "손님은 손님사랑에서 쉬시오. 안쪽 골목은 조직원만 들어가오.");
  hall(-46, 8, 8, 6, 3.4, null, null, O);
  hall(32, 8, 11, 7, 4, "도박장", "gambling", O);
  owner("heukdo_gambling", "도박장 주인", 32, 8, 7, "sapa", "gambling_host", O,
    "한 판 하시겠소? 빚은 몸으로 갚는 거요. 신용이 서면 판돈도 커지오.");
  hall(46, 8, 9, 6, 3.6, "왈패 숙소", "house", O);
  hall(-32, -10, 11, 7, 3.8, "장물전당포", "pawn", O);
  owner("heukdo_fence", "장물전당포 주인", -32, -10, 7, "sapa", "merchant", O,
    "장물은 여기서 처분하시오. 신용이 서면 값을 후하게 쳐 드리리다. 출처는 묻지 않소.");
  hall(-46, -10, 8, 6, 3.4, null, null, O);
  hall(32, -10, 11, 7, 3.8, "뒷골목 대장간", "smithy", O);
  owner("heukdo_smith", "뒷골목 대장장이", 32, -10, 7, "commoner", "smith", O,
    "단도 벼리기와 갑옷 수선은 내가 하오. 값은 신용 따라 다르오.");
  hall(46, -10, 9, 6, 3.6, "무기 창고", "warehouse", O);
  hall(-16, 12, 8, 6, 3.4, null, null, O);
  hall(16, 12, 8, 6, 3.4, null, null, O);
  elements.push({ kind: "chest", x: -24, z: -10, zone: O });
  // 지정 스승 (입문·중급): 흑도 왈패=입문도, 도박장 문지기=야행보
  npc("heukdo_npc1", "흑도 왈패", 8, -2, "sapa", "sapa", O,
    "여긴 우리 골목이오. 신용만 지키면 거래는 환영이오. 입문도는 내가 가르치오.",
    { wanderRadius: 1.2 });
  npc("heukdo_npc2", "도박장 문지기", 25, 4, "sapa", "sapa", O,
    "한 판 하시겠소? 야행보는 내가 가르치오. 빚쟁이 쫓는 걸음이오.",
    { wanderRadius: 0.8 });
  npc("heukdo_arena_thug", "연무장 왈패", -8, -2, "sapa", "sapa", O,
    "수련이라면 마당 연무장부터요. 혈수장은 암시장 상인에게 배우오.",
    { wanderRadius: 2.5 });
  npc("heukdo_outer_patrol", "순찰 왈패", 18, 4, "sapa", "patrol", O,
    "조직 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 4], [18, -14], [-18, -14], [-18, 4]], speed: 1.7 });
  npc("heukdo_thug1", "흑도 왈패", -24, 14, "sapa", "sapa", O,
    "신입은 골목 의뢰와 조직 의뢰로 신용부터 쌓으시오.", { wanderRadius: 3 });
  npc("heukdo_thug2", "흑도 왈패", 24, -14, "sapa", "sapa", O,
    "장물은 장물전당포에서, 무기는 뒷골목 대장간에서 다루오.", { wanderRadius: 3 });
  npc("heukdo_drinker1", "술꾼 왈패", -14, 16.5, "sapa", "sapa", O,
    "헤헤, 자릿세 받은 날은 술이 도오. 한 잔 하시겠소?", { wanderRadius: 2 });
  npc("heukdo_drinker2", "술꾼 왈패", -8, 16.5, "sapa", "sapa", O,
    "어젯밤 개봉 경매가 열렸지요. 더는 공짜 소식이 아니오.", { wanderRadius: 2 });

  // ---------- 안쪽 골목 (소속원만): 본당·암시장·비급방·징벌방 ----------
  const C = "core";
  npc("heukdo_inner_guard", "내문지기", 3.4, -15.5, "sapa", "guard", P,
    "내문 안쪽은 조직원만 들어가오. 손님은 손님사랑으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -34, 15, 8, 4.6, "흑도 본당", "office", C);
  owner("heukdo_steward", "본당 서기", 0, -34, 8, "sapa", "clerk", C,
    "본당에서는 조직의 큰일을 논하오. 두목님은 본당 앞에 계시오.");
  hall(-28, -34, 11, 7, 4, "암시장", "blackmarket", C);
  // 지정 스승 (상승): 암시장 상인=혈수장 (암시장 안)
  owner("heukdo_npc3", "암시장 상인", -28, -34, 7, "sapa", "merchant", C,
    "묻지 말고, 값만 치르시오. 혈수장은 내가 전수하오. 신용과 대가가 서야 하오.");
  hall(28, -34, 11, 7, 4, "비급방", "book", C);
  owner("heukdo_librarian", "비급지기", 28, -34, 7, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(-14, -34, 8, 6, 3.6, "조직 금고", "warehouse", C);
  hall(14, -34, 8, 6, 3.6, "두목 거처", "house", C);
  hall(-44, -34, 8, 6, 3.4, null, null, C);
  hall(44, -34, 8, 6, 3.4, null, null, C);
  hall(-20, -52, 11, 7, 4, "징벌방", "office", C);
  owner("heukdo_discipline", "징벌방지기", -20, -52, 7, "sapa", "sapa", C,
    "조직 규율을 어기면 징벌방에서 값을 치르오. 의형제라도 예외는 없소.");
  hall(20, -52, 11, 7, 4, "부두목 거처", "house", C);
  hall(0, -52, 12, 7, 4.2, "의형제 사당", "shrine", C);
  owner("heukdo_shrine", "사당지기", 0, -52, 7, "sapa", "clerk", C,
    "의형제 결의는 이 사당에서 맺소. 배신하면 강호가 기억하오.");
  hall(-40, -52, 8, 6, 3.4, null, null, C);
  hall(40, -52, 8, 6, 3.4, null, null, C);
  npc("heukdo_chief", "흑도 두목", 0, -26, "sapa", "chief", C,
    "개봉 뒷골목은 우리 땅이오. 신용은 목숨보다 무겁소.",
    { wanderRadius: 0.8 });
  npc("heukdo_deputy", "부두목", -20, -26, "sapa", "sapa", C,
    "두목님 다음은 나요. 조직 일은 신용으로 굴러가오.", { wanderRadius: 0.8 });
  npc("heukdo_elder", "원로 왈패", 20, -26, "sapa", "sapa", C,
    "젊은 왈패는 귀를 열고 입을 닫는 법부터 익히게.", { wanderRadius: 0.8 });
  npc("heukdo_core_thug1", "흑도 왈패", -12, -44, "sapa", "sapa", C,
    "안쪽 골목은 조용히 장물을 정리하는 곳이오.", { wanderRadius: 2.5 });
  npc("heukdo_core_thug2", "흑도 왈패", 12, -44, "sapa", "sapa", C,
    "혈수장은 암시장 상인만 전수하오. 지위와 신용이 서야 하오.", { wanderRadius: 2.5 });

  // ---------- 소품: 나무·등롱·깃발·상자 ----------
  for (const [x, z] of [[-52, 40], [52, 56], [-52, 12], [52, 12],
      [-52, -28], [52, -28], [-36, -60], [36, -60]])
    props.push({ kind: "tree", x, z, color: LEAF });
  // 등롱 색으로 구역을 읽는다: 홍등 골목 붉은 홍등 → 어귀 짙은 붉은빛 →
  // 마당 호박빛 홍등 → 안쪽 보랏빛 암시장 등
  for (const [x, z, color] of [
      [-8, 52, 0xd94f3d], [8, 52, 0xd94f3d],
      [-8, 44, 0xd94f3d], [8, 44, 0xd94f3d],
      [-5, 20, 0xb83a2a], [5, 20, 0xb83a2a],
      [-14, 4, 0xe86a3a], [14, 4, 0xe86a3a],
      [-14, -14, 0xe86a3a], [14, -14, 0xe86a3a],
      [-10, -26, 0xb46ae8], [10, -26, 0xb46ae8],
      [-10, -44, 0xb46ae8], [10, -44, 0xb46ae8]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  // 검은 깃발: 어귀와 본당 앞의 조직 기
  for (const [x, z, color] of [[-7, 19, 0x2a2a30], [7, 19, 0x2a2a30],
      [-10, -31, 0x1e1e24], [10, -31, 0x1e1e24]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  for (const [x, z, s] of [[-18, 30, 1], [18, 32, 0.9], [-24, 2, 0.9],
      [24, -6, 1], [-36, -44, 0.9]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0x6e6a62 });
  props.push(
    { kind: "well", x: -26, z: 55 },
    { kind: "cart", x: 10, z: 64 },
    { kind: "jar", x: -10, z: 44 },
    { kind: "jar", x: 12, z: 44 },
    { kind: "crate", x: 40, z: 2 },
    { kind: "crate", x: -40, z: -16 },
    { kind: "crate", x: -21, z: -28 },
    { kind: "crate", x: 21, z: -28 },
  );

  const layout = {
    id: "heukdo",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0x6a6250, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF,
      rock: 0x6e6a62 },
    zones: [
      { id: "path", name: "뒷골목 어귀", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "담장과 골목 어귀. 골목지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "안쪽 골목", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "본당·암시장·비급방·금고·징벌방. 조직원만 들어간다." },
      { id: "outer", name: "조직 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "손님사랑·도박장·장물전당포·대장간·연무장. 허락받은 손님까지." },
      { id: "village", name: "홍등 골목", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "개봉 시전과 맞붙은 상가. 객잔·기루·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 53, w: 100, d: 7, color: 0xa89070 },
      { x: 0, z: 26, w: 7, d: 80, color: 0x9a7f60 },
      { x: 0, z: 4, w: 84, d: 6, color: 0x8f7454 },
      { x: 0, z: -26, w: 84, d: 6, color: 0x84684c },
      { x: 0, z: -44, w: 84, d: 6, color: 0x84684c },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 62 },
    exits: [{ x: 0, z: 66, label: "개봉 시전 길" }],
    spawnPoints: { start: { x: -18, z: 0 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`heukdo: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`heukdo: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`heukdo: 닫힌 건물에 facility ${h.x},${h.z}`);
    // 구역 등급 이름표 금지: 간판은 시설 이름으로만 읽혀야 한다
    if (h.sign && /구역|사파|정파/.test(h.sign))
      throw new Error(`heukdo: 간판에 구역 이름표 ${h.sign}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`heukdo: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`heukdo: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`heukdo: element ${e.kind} 구역 없음 ${e.zone}`);
  // 지정 스승 3인은 무공 데이터 teacherNpcId와 id·이름이 같아야 한다
  for (const [id, name] of [["heukdo_npc1", "흑도 왈패"],
      ["heukdo_npc2", "도박장 문지기"], ["heukdo_npc3", "암시장 상인"]]) {
    const n = npcs.find((m) => m.id === id);
    if (!n || n.name !== name)
      throw new Error(`heukdo: 지정 스승 ${id} ${name} 없음`);
  }
  if (npcs.filter((n) => n.job === "guard").length < 3)
    throw new Error("heukdo: 골목지기(guard)가 부족하다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`heukdo: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  // 기존 좌표 보존: 시작 자리(-18,0)와 마삼도 자리(-16,0)는 마당 안,
  // 닫힌 건물과 겹치지 않는다
  if (layout.spawnPoints.start.x !== -18 || layout.spawnPoints.start.z !== 0)
    throw new Error("heukdo: 시작 자리 (-18,0) 유지 실패");
  for (const [x, z] of [[-18, 0], [-16, 0]]) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2)
      throw new Error(`heukdo: 기존 자리 (${x},${z})가 닫힌 건물 안`);
  }
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildHeukdo();
const idx = data.layouts.findIndex((l) => l.id === "heukdo");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`heukdo: bounds 112x132, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
