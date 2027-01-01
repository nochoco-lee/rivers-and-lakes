// 개방 낙양 분타 레이아웃 생성기 (자율 개선 A9).
// 템플릿 폴백(허물어진 사당+움막 54x51m)을 데이터 레이아웃 거점으로
// 확장한다. 패턴은 tools/gen-magyo.mjs를 따르되 산 테라스가 없는 평지
// 분타다: 낙양 길목(공개 장터·객잔·상점·역참) → 분타 앞길(공개,
// 문지기 허락 창구) → 분타 마당(허락받은 손님까지: 객전·제자 반당·
// 숙소·연무장·정보 교환소) → 사당 안쪽(소속원만: 분타 사당·정보각·
// 장서각·방주 거처). 개방은 정보가 생업이라 공개 구역이 넓고,
// 지정 스승 3인(개방 거지=죽봉법 마당, 방주 심도익=타구봉법 사당 앞,
// 정보원 거지=항룡장 정보각 앞)은 무공 데이터 teacherNpcId와 같은
// id·이름으로 스폰한다. 출신 시작 자리 (0,-4)는 마당 안 그대로다.
// 사용: node tools/gen-gaebang.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

// 구역별 팔레트: 길목은 사람 사는 따뜻한 벽, 안쪽은 허름한 황토·회색.
const PAL = {
  village: [0xcbb894, 0x6a5a44],
  path: [0xb8a888, 0x62584a],
  outer: [0xb0a07e, 0x5a5244],
  core: [0xa29474, 0x4e463c],
};
const LEAF = 0x5a7a44;

function buildGaebang() {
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
      color: role === "martial" ? 0x6a7a4a : role === "beggar" ? 0x8a7a52
        : role === "sapa" ? 0x5a3a5e : 0x9a7a4a, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 경계 울타리: 분타 마당 입구(z=18)와 사당 안쪽 내문(z=-18).
  // 가운데 문만 열어 두고, 울타리를 넘으면 무단 진입 판정이 뜬다.
  elements.push(
    { kind: "fence", x: -29, z: 18, w: 54, d: 0.35, h: 1.1, baseY: 0, zone: "outer" },
    { kind: "fence", x: 29, z: 18, w: 54, d: 0.35, h: 1.1, baseY: 0, zone: "outer" },
    { kind: "fence", x: -29, z: -18, w: 54, d: 0.35, h: 1.1, baseY: 0, zone: "core" },
    { kind: "fence", x: 29, z: -18, w: 54, d: 0.35, h: 1.1, baseY: 0, zone: "core" },
    { kind: "gate", x: 0, z: 18, baseY: 0, sign: "개방 분타", color: 0x6a7a3a, zone: "path" },
    { kind: "gate", x: 0, z: -18, baseY: 0, color: 0x5a6a34, zone: "path" },
    { kind: "arena", x: 0, z: -2, w: 18, d: 12, baseY: 0, ring: true, zone: "outer" },
    { kind: "signpost", x: 3, z: 62, zone: "village" },
  );

  // ---------- 낙양 길목 (공개): 초보 성장·거래·정보 ----------
  const V = "village";
  hall(-16, 46, 13, 8, 4, "길목객잔", "inn", V);
  owner("gaebang_innkeeper", "객잔 주인", -16, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 낙양이 코앞이라 손님이 끊이지 않소. 개방 소식은 점소이 귀가 밝소.");
  npc("gaebang_waiter", "점소이", -13, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 분타 거지들 소식도 덤으로 들려드리지요.",
    { wanderRadius: 1.2 });
  hall(16, 46, 10, 7, 3.6, "길목약방", "pharmacy", V);
  owner("gaebang_pharmacist", "약방 주인", 16, 46, 7, "commoner", "pharmacist", V,
    "거지 제자들 상처약까지 대느라 약재가 늘 모자라오.");
  hall(-34, 46, 10, 7, 3.6, "길목서점", "book", V);
  owner("gaebang_bookseller", "서점 주인", -34, 46, 7, "commoner", "merchant", V,
    "기초 비급과 낙양 지리서를 두었소. 개방 비급은 분타 안에서만 다루오.");
  hall(34, 46, 10, 7, 3.6, "길목포목점", "cloth", V);
  owner("gaebang_clothier", "포목점 주인", 34, 46, 7, "commoner", "merchant", V,
    "누더기 기우는 천도, 새 도포 천도 있소.");
  hall(47, 46, 9, 6, 3.4, "낙양역참", "station", V);
  owner("gaebang_station", "역참지기", 47, 46, 6, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오. 낙양까지는 금방이오.");
  hall(-47, 46, 8, 6, 3.2, null, null, V);
  hall(-16, 60, 11, 7, 3.8, "길목잡화점", "shop", V, Math.PI);
  owner("gaebang_grocer", "잡화점 주인", -16, 60, 7, "commoner", "merchant", V,
    "건량이며 밧줄이며, 길 떠날 채비는 여기서 챙기시오.", Math.PI);
  hall(16, 60, 10, 7, 3.8, "길목대장간", "smithy", V, Math.PI);
  owner("gaebang_smith", "대장장이", 16, 60, 7, "commoner", "smith", V,
    "죽봉에 철심 박는 일도 내가 하오. 검 벼리기도 맡으시오.", Math.PI);
  hall(-34, 60, 11, 7, 3.8, "길목주루", "restaurant", V, Math.PI);
  owner("gaebang_restaurant", "주루 주인", -34, 60, 7, "commoner",
    "restaurant_host", V, "낙양 소식은 술잔 기울이는 자리에서 다 나오오.", Math.PI);
  hall(34, 60, 10, 7, 3.6, "길목전당포", "pawn", V, Math.PI);
  owner("gaebang_pawn", "전당포 주인", 34, 60, 7, "commoner", "merchant", V,
    "맡길 물건이 있으면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(-47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  hall(47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-7, 52, "만두 노점"], [7, 52, "건량 노점"],
      [-24, 52, "약초 노점"], [24, 52, "말먹이 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x7a6a3a });
  elements.push({ kind: "table", x: -12, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V },
    { kind: "chest", x: -21, z: 44, zone: V });
  npc("gaebang_informant", "길목 정보상", -5, 53, "sapa", "informant", V,
    "개방 분타 코앞에서 정보를 사다니, 값은 제대로 치러야 하오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "낙양이 코앞이라 장터가 늘 북적이오. 분타 안은 우리도 함부로 못 가오.",
    "거지 제자들이 새벽이면 연무장에서 봉술을 익히오.",
    "소식을 사려면 분타 문지기에게 용무를 밝히고 허락부터 받으시오.",
    "약초는 길목 뒤 언덕에서 캐오. 객잔에서 의뢰도 받는다오.",
    "신입 제자들은 길목 의뢰부터 하며 크는 게 순서요.",
    "밤이면 사당 쪽에서 타구봉 부딪는 소리가 여기까지 들리오.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 56 : 53;
    npc(`gaebang_resident${i + 1}`, "길목 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > 0 ? 8 : -8, 53], [x > 0 ? 8 : -8, 56], [x, 56]]
          : undefined });
  });
  npc("gaebang_traveler", "행상인", 4, 58, "commoner", "merchant", V,
    "낙양 장에 물건 대러 가는 길이오. 개방 소식 하나 사 갈까 하오.",
    { route: [[4, 58], [4, 52], [-24, 52], [-24, 58]], speed: 1.5 });
  npc("gaebang_porter", "짐꾼", 3, 50, "commoner", "porter", V,
    "분타 제자 반당까지 쌀을 져 나르는 길이오.",
    { route: [[3, 52], [3, 22], [3, 8], [24, 8], [32, 8]], speed: 1.6 });

  // ---------- 분타 앞길 (공개): 문지기 허락 창구 ----------
  const P = "path";
  hall(-20, 26, 6, 6, 5, null, null, P);
  hall(20, 26, 6, 6, 5, null, null, P);
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x7a6a3a });
  npc("gaebang_guard1", "분타 문지기", -3.4, 20.5, "martial", "guard", P,
    "멈추시오. 분타 마당은 허락 없이 들어갈 수 없소. 용무를 밝히시오.",
    { wanderRadius: 0.8 });
  npc("gaebang_guard2", "분타 문지기", 3.4, 20.5, "beggar", "guard", P,
    "헤헤, 같은 정파면 허락은 해 드리리다. 마교 놈은 예외요.",
    { wanderRadius: 0.8 });
  npc("gaebang_path_patrol", "순찰 제자", 14, 26, "martial", "patrol", P,
    "분타 앞길을 순찰 중이오. 문 앞에서는 예를 갖추시오.",
    { route: [[14, 26], [14, 20], [-14, 20], [-14, 26]], speed: 1.7 });
  npc("gaebang_messenger", "전령 거지", 0, 32, "beggar", "beggar", P,
    "낙양과 분타를 오가는 전령이오. 소식은 정보 교환소에서 사시오.",
    { route: [[0, 32], [0, 21], [0, 8], [-24, 8], [-32, 8]], speed: 2.0 });

  // ---------- 분타 마당 (허락받은 손님까지): 생활·전수 입문 ----------
  const O = "outer";
  hall(-32, 8, 12, 7, 4, "객전", "house", O);
  owner("gaebang_host", "지객 제자", -32, 8, 7, "martial", "martial", O,
    "손님은 객전에서 쉬시오. 사당 안쪽은 소속 제자만 들어가오.");
  hall(-46, 8, 8, 6, 3.4, null, null, O);
  hall(32, 8, 11, 7, 4, "제자 반당", "restaurant", O);
  owner("gaebang_cook", "제자 반당지기", 32, 8, 7, "commoner", "waiter", O,
    "제자 식사는 여기서 하오. 손님도 허락이 있으면 드시오.");
  hall(46, 8, 9, 6, 3.6, "제자 숙소", "house", O);
  hall(-32, -10, 11, 7, 3.8, "정보 교환소", "info", O);
  owner("gaebang_info_clerk", "정보 교환지기", -32, -10, 7, "beggar",
    "informant", O, "천하 소식은 여기서 사고파오. 값은 소식 무게대로요.");
  hall(-46, -10, 8, 6, 3.4, null, null, O);
  hall(32, -10, 11, 7, 3.8, "분타 약방", "pharmacy", O);
  owner("gaebang_sect_pharmacist", "약방 제자", 32, -10, 7, "commoner",
    "pharmacist", O, "봉술 수련하다 다친 제자들이 오는 곳이오.");
  hall(46, -10, 8, 6, 3.4, null, null, O);
  hall(-16, 12, 8, 6, 3.4, null, null, O);
  hall(16, 12, 8, 6, 3.4, null, null, O);
  // 지정 스승 (입문): 개방 거지 — 죽봉법 (martial-arts.json teacherNpcId)
  npc("gaebang_npc2", "개방 거지", 8, -2, "beggar", "beggar", O,
    "한 푼만 주시오… 죽봉법은 내가 가르치오. 소식은 덤이오.",
    { wanderRadius: 1.2 });
  npc("gaebang_arena_disciple", "연무장 제자", -8, -2, "martial", "martial", O,
    "수련이라면 마당 연무장부터요. 타구봉법은 방주님께 배우오.",
    { wanderRadius: 2.5 });
  npc("gaebang_outer_patrol", "순찰 제자", 18, 4, "martial", "patrol", O,
    "분타 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 4], [18, -14], [-18, -14], [-18, 4]], speed: 1.7 });
  npc("gaebang_outer_disciple1", "개방 제자", -24, 14, "beggar", "beggar", O,
    "신입은 길목 의뢰와 분타 의뢰로 공헌부터 쌓으시오.", { wanderRadius: 3 });
  npc("gaebang_outer_disciple2", "개방 제자", 24, -14, "beggar", "beggar", O,
    "죽봉법은 마당의 개방 거지에게, 항룡장은 정보원 거지에게 배우오.",
    { wanderRadius: 3 });
  npc("gaebang_beggar1", "동냥 거지", -14, 16.5, "beggar", "beggar", O,
    "헤헤, 밥 한 끼 값이면 낙양 소식 하나 들려드리리다.", { wanderRadius: 2 });
  npc("gaebang_beggar2", "동냥 거지", 14, 16.5, "beggar", "beggar", O,
    "어젯밤 표행이 낙양으로 들어갔지요. 더는 공짜가 아니오.",
    { wanderRadius: 2 });

  // ---------- 사당 안쪽 (소속원만): 방주·정보각·장서각 ----------
  const C = "core";
  npc("gaebang_inner_guard", "내문지기", 3.4, -15.5, "martial", "guard", P,
    "내문 안쪽은 소속 제자만 들어가오. 손님은 객전으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -34, 15, 8, 4.6, "분타 사당", "office", C);
  owner("gaebang_steward", "사당지기", 0, -34, 8, "beggar", "clerk", C,
    "사당에서는 개방의 큰일을 논하오. 방주님은 사당 앞에 계시오.");
  hall(-28, -34, 11, 7, 4, "정보각", "info", C);
  owner("gaebang_info_keeper", "정보각지기", -28, -34, 7, "beggar", "clerk", C,
    "천하 소식 장부는 여기서만 열람하오. 소속과 지위가 서야 하오.");
  hall(28, -34, 11, 7, 4, "장서각", "book", C);
  owner("gaebang_librarian", "장서각지기", 28, -34, 7, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(-14, -34, 8, 6, 3.6, "비급각", "warehouse", C);
  hall(14, -34, 8, 6, 3.6, "제자 숙소", "house", C);
  hall(-44, -34, 8, 6, 3.4, null, null, C);
  hall(44, -34, 8, 6, 3.4, null, null, C);
  hall(-20, -52, 11, 7, 4, "방주 거처", "house", C);
  hall(20, -52, 11, 7, 4, "장로 거처", "house", C);
  hall(0, -52, 12, 7, 4.2, "계율당", "office", C);
  owner("gaebang_discipline", "계율 제자", 0, -52, 7, "martial", "martial", C,
    "개방 규율을 어기면 파문까지 각오하시오.");
  hall(-40, -52, 8, 6, 3.4, null, null, C);
  hall(40, -52, 8, 6, 3.4, null, null, C);
  // 지정 스승 (중급·상승): 방주=타구봉법, 정보원 거지=항룡장(특수)
  npc("gaebang_npc1", "개방 방주", 0, -26, "martial", "martial", C,
    "개방 방주 심도익이오. 소문값은 비싸지만, 개방 정보는 정확하오. 타구봉법은 내가 전수하오.",
    { wanderRadius: 0.8 });
  npc("gaebang_npc3", "정보원 거지", -20, -26, "beggar", "beggar", C,
    "어젯밤 표행이 지나갔지요. 항룡장은 나만 가르치오. 공헌이 서야 하오.",
    { wanderRadius: 0.8 });
  npc("gaebang_elder", "개방 장로", 20, -26, "martial", "martial", C,
    "젊은 제자는 귀를 열고 입을 닫는 법부터 익히게.", { wanderRadius: 0.8 });
  npc("gaebang_core_disciple1", "개방 제자", -12, -44, "beggar", "beggar", C,
    "사당 안쪽은 조용히 소식을 정리하는 곳이오.", { wanderRadius: 2.5 });
  npc("gaebang_core_disciple2", "개방 제자", 12, -44, "beggar", "beggar", C,
    "항룡장은 정보원 거지님만 전수하오. 지위와 공헌이 서야 하오.",
    { wanderRadius: 2.5 });

  // ---------- 소품: 대나무·나무·등롱·깃발·약초 ----------
  for (const [x, z] of [[-52, 40], [52, 56], [-24, 40], [24, 40],
      [-52, 12], [52, 12], [-52, -28], [52, -28], [-36, -60], [36, -60]])
    props.push({ kind: "tree", x, z, color: LEAF });
  for (const [x, z] of [[-52, 24], [52, 24], [-38, -16], [38, -16]])
    props.push({ kind: "bamboo", x, z, color: LEAF });
  // 등롱 색으로 구역을 읽는다: 길목 따뜻한 주황 → 앞길 황록 → 마당 녹황 → 사당 짙은 녹
  for (const [x, z, color] of [
      [-8, 52, 0xffb36a], [8, 52, 0xffb36a],
      [-5, 20, 0xc8b84a], [5, 20, 0xc8b84a],
      [-14, 4, 0xa8a83a], [14, 4, 0xa8a83a],
      [-14, -14, 0xa8a83a], [14, -14, 0xa8a83a],
      [-10, -26, 0x6a7a2a], [10, -26, 0x6a7a2a],
      [-10, -44, 0x6a7a2a], [10, -44, 0x6a7a2a]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  for (const [x, z, color] of [[-7, 19, 0x6a7a3a], [7, 19, 0x6a7a3a],
      [-10, -31, 0x5a6a34], [10, -31, 0x5a6a34]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  for (const [x, z, s] of [[-18, 30, 1.1], [18, 32, 1], [-24, 2, 0.9],
      [24, -6, 1], [-36, -44, 0.9]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0x8a8a80 });
  props.push(
    { kind: "well", x: -26, z: 55 },
    { kind: "cart", x: 10, z: 64 },
    { kind: "jar", x: -10, z: 44 },
    { kind: "jar", x: 12, z: 44 },
    { kind: "crate", x: 40, z: 2 },
    { kind: "crate", x: -40, z: -16 },
    { kind: "herb", x: -16, z: 30, tag: "herb", label: "길목 약초" },
    { kind: "herb", x: 18, z: 28, tag: "herb", label: "길목 약초" },
    { kind: "herb", x: -24, z: 24, tag: "herb", label: "길목 약초" },
  );

  const layout = {
    id: "gaebang",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0x7d9a5c, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF, rock: 0x8a8a80 },
    zones: [
      { id: "path", name: "분타 앞길", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "문지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "사당 안쪽", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "분타 사당·정보각·장서각. 소속 제자만 들어간다." },
      { id: "outer", name: "분타 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "객전·제자 반당·연무장·정보 교환소. 허락받은 손님까지." },
      { id: "village", name: "낙양 길목", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "낙양 코앞 장터. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 53, w: 100, d: 7, color: 0xc4b088 },
      { x: 0, z: 26, w: 7, d: 80, color: 0xbcae86 },
      { x: 0, z: 4, w: 84, d: 6, color: 0xb8a888 },
      { x: 0, z: -26, w: 84, d: 6, color: 0xae9e7e },
      { x: 0, z: -44, w: 84, d: 6, color: 0xae9e7e },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 62 },
    exits: [{ x: 0, z: 66, label: "낙양 길" }],
    spawnPoints: { start: { x: 0, z: -4 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`gaebang: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`gaebang: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`gaebang: 닫힌 건물에 facility ${h.x},${h.z}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`gaebang: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`gaebang: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`gaebang: element ${e.kind} 구역 없음 ${e.zone}`);
  // 지정 스승 3인은 무공 데이터 teacherNpcId와 id·이름이 같아야 한다
  for (const [id, name] of [["gaebang_npc1", "개방 방주"],
      ["gaebang_npc2", "개방 거지"], ["gaebang_npc3", "정보원 거지"]]) {
    const n = npcs.find((m) => m.id === id);
    if (!n || n.name !== name)
      throw new Error(`gaebang: 지정 스승 ${id} ${name} 없음`);
  }
  if (!npcs.some((n) => n.job === "guard"))
    throw new Error("gaebang: 문지기(guard)가 없다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`gaebang: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildGaebang();
const idx = data.layouts.findIndex((l) => l.id === "gaebang");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`gaebang: bounds 112x132, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
