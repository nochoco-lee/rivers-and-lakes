// 마교 본산 레이아웃 생성기 (2026-12-27, spec-review A8).
// 천마신교 본산(magyo_hq)을 작은 템플릿 거점에서 데이터 레이아웃 거점으로
// 확장한다. 패턴은 tools/gen-sects.mjs(산악 정파 문파)를 따르되, 기존 마교
// 시스템 좌표를 그대로 유지한다:
//   - 서열전 연무장 (0,-19.6,y9.14), 서열 사다리 8인 자리, 감독 (5,-20.5)
//   - 교내 의뢰 순찰 지점(산문 0,18.8 / 중간 테라스 0,-6.5 / 연무장)과
//     산문 경계 지점, 산문 (0,20.5), 시작 스폰 (0,-19)
// 그래서 기존 세이브의 서열·의뢰 상태와 NPC id가 그대로 이어진다.
// 공간 구조: 흑석촌(산 아래 보급촌, 공개) → 천마로(산길·산문, 공개) →
//   교내 마당(하위·중위 테라스 날개, 허락받은 손님까지: 객전·교도 식당·숙소·
//   약방·대장간·하위 서열) → 내문 → 천마전 일대(정상 테라스, 소속원만:
//   서열전 연무장·천마전·장서각·당주/호법 거처). 구역 구분은 이름표가
//   아니라 등롱·깃발 색(마을 따뜻한 주황 → 산길 붉은색 → 핵심 짙은 적색),
//   건물 팔레트, NPC 구성으로 읽힌다. 출입 판정은 src/core/sect-access.ts.
// 사용: node tools/gen-magyo.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

const LOW_Y = 3.14, MID_Y = 6.14, CORE_Y = 9.14;
const ROCK = 0x55505c, TOP = 0x4e5a4c; // 테라스 윗면: 어두운 이끼빛 (녹색 아님)
// 구역별 팔레트: 마을은 사람 사는 따뜻한 벽, 안쪽일수록 어둡고 차갑다.
const PAL = {
  village: [0x6a5a4e, 0x3a2c30],
  path: [0x554a4c, 0x2e262e],
  outer: [0x4a4048, 0x2a222c],
  core: [0x3e3644, 0x1f1a24],
};
const LEAF = 0x3a4a3e;

function buildMagyoHq() {
  const elements = [], props = [], npcs = [];
  const hall = (x, z, w, d, h, baseY, sign, facility, zone, rotationY = 0) => {
    const [wallC, roofC] = PAL[zone === "path_south" ? "path" : zone] || PAL.outer;
    const el = { kind: "hall", x, z, w, d, h, baseY, wallColor: wallC,
      roofColor: roofC, zone };
    if (sign) { el.sign = sign; el.facility = facility; }
    if (rotationY) el.rotationY = rotationY;
    elements.push(el);
    return el;
  };
  const npc = (id, name, x, z, y, role, job, zone, line, extra = {}) => {
    npcs.push({ id, name, x, z, y, role, job, zone, line,
      color: role === "martial" ? 0x4a3a4a : role === "sapa" ? 0x5a3a5e : 0x9a7a4a,
      ...extra });
  };
  // 실내 주인: 카운터 뒤 (문 반대쪽 벽에서 약 0.9m 안쪽)
  const owner = (id, name, bx, bz, bd, baseY, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), baseY, role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // ---------- 지형: 세 단 테라스(중앙 산등성이 + 좌우 날개) ----------
  // 중앙 산등성이의 테라스 깊이와 비탈 구간은 기존 템플릿과 같다.
  // 날개를 좌우로 넓혀 건물·생활 공간을 얹는다 (서열이 높을수록 높은 단).
  elements.push(
    { kind: "terrace", x: 0, z: -38, w: 104, d: 40, h: 9, color: ROCK, topColor: TOP },
    { kind: "terrace", x: 0, z: -6.5, w: 44, d: 5, h: 6, color: ROCK, topColor: TOP },
    { kind: "terrace", x: -37, z: -6.5, w: 30, d: 23, h: 6, color: ROCK, topColor: TOP },
    { kind: "terrace", x: 37, z: -6.5, w: 30, d: 23, h: 6, color: ROCK, topColor: TOP },
    { kind: "terrace", x: 0, z: 7.5, w: 44, d: 5, h: 3, color: ROCK, topColor: TOP },
    { kind: "terrace", x: -37, z: 12, w: 30, d: 14, h: 3, color: ROCK, topColor: TOP },
    { kind: "terrace", x: 37, z: 12, w: 30, d: 14, h: 3, color: ROCK, topColor: TOP },
  );
  // 비탈 3구간: 거친 비탈 + 지그재그 산길 (기존 pathX 10/-10/10 유지)
  for (const [cz, h0, h1, pathX] of [[-13.5, CORE_Y, MID_Y, 10],
      [0.5, MID_Y, LOW_Y, -10], [14.5, LOW_Y, 0, 10]]) {
    elements.push(
      { kind: "ramp", surface: "rough", x: 0, z: cz, w: 44, d: 9, axis: "z",
        h0, h1, color: ROCK },
      { kind: "ramp", surface: "path", x: pathX, z: cz, w: 6, d: 9, axis: "z",
        h0, h1 },
    );
  }
  // 테라스 옆면 완충 비탈 + 정상 뒤 북쪽 비탈 (떨어져도 미끄러져 내려온다)
  for (const [cz, d, h] of [[-38, 40, 9], [-6.5, 23, 6], [12, 14, 3]]) {
    for (const side of [-1, 1]) {
      const hLow = Math.max(0, h - 7) + 0.14;
      elements.push({ kind: "ramp", surface: "slope",
        x: side * 58, z: cz, w: 12, d, axis: "x",
        h0: side < 0 ? hLow : h + 0.14, h1: side < 0 ? h + 0.14 : hLow,
        color: ROCK });
    }
  }
  elements.push({ kind: "ramp", surface: "rough", x: 0, z: -64, w: 104, d: 12,
    axis: "z", h0: 0.14, h1: CORE_Y, color: ROCK });
  // 경계 담장: 내문 양옆(정상 테라스 남쪽)과 하위 날개 남쪽 끝.
  // 산길(x 4..16)만 열어 두고, 담장을 뛰어넘으면 무단 진입 판정이 뜬다.
  elements.push(
    { kind: "fence", x: -24, z: -18, w: 56, d: 0.35, h: 1.1, baseY: CORE_Y, zone: "core" },
    { kind: "fence", x: 34, z: -18, w: 36, d: 0.35, h: 1.1, baseY: CORE_Y, zone: "core" },
    { kind: "fence", x: -37, z: 19, w: 30, d: 0.35, h: 1.1, baseY: LOW_Y, zone: "outer" },
    { kind: "fence", x: 37, z: 19, w: 30, d: 0.35, h: 1.1, baseY: LOW_Y, zone: "outer" },
    { kind: "fence", x: -30, z: 38, w: 52, d: 0.35, h: 1.1, baseY: 0, zone: "village" },
    { kind: "fence", x: 30, z: 38, w: 52, d: 0.35, h: 1.1, baseY: 0, zone: "village" },
    { kind: "gate", x: 0, z: 20.5, baseY: 0, sign: "천마신교", color: 0x8a2a2a, zone: "path" },
    { kind: "gate", x: 10, z: -18, baseY: CORE_Y, color: 0x6a1f24, zone: "path" },
    // 서열전 연무장(정상) + 하위·중위 수련 마당
    // 서열전 연무장: 정상 테라스 남쪽 가장자리(z=-18)를 넘지 않게 깊이를 3.1로 줄임 (스케일 2.8 → d=8.68, 중심 z=-54.88 유지)
    { kind: "arena", x: 0, z: -19.6, w: 30, d: 3.1, baseY: CORE_Y, ring: true, zone: "core" },
    { kind: "arena", x: 0, z: -6.5, w: 20, d: 4.6, baseY: MID_Y, zone: "outer" },
    { kind: "arena", x: 0, z: 7.5, w: 20, d: 4.6, baseY: LOW_Y, zone: "outer" },
    { kind: "signpost", x: 3, z: 80, zone: "village" },
  );

  // ---------- 흑석촌 (산 아래 보급촌, 공개): 초보 성장·거래 ----------
  const V = "village";
  hall(-16, 58, 13, 8, 4, 0, "흑석객잔", "inn", V);
  owner("magyo_hq_innkeeper", "객잔 주인", -16, 58, 8, 0, "commoner", "innkeeper", V,
    "어서 오시오. 본산 산문까지는 천마로 한참이오. 정파 놈이면 여기서 돌아가시오.");
  npc("magyo_hq_waiter", "점소이", -13, 60, 0, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 산 위 서열 소식도 들려드리지요.", { wanderRadius: 1.2 });
  hall(16, 58, 10, 7, 3.6, 0, "흑석약방", "pharmacy", V);
  owner("magyo_hq_pharmacist", "약방 주인", 16, 58, 7, 0, "commoner", "pharmacist", V,
    "서열전에서 실려 내려오는 교도가 많아 약이 늘 부족하오.");
  hall(-34, 58, 10, 7, 3.6, 0, "흑석서점", "book", V);
  owner("magyo_hq_bookseller", "서점 주인", -34, 58, 7, 0, "commoner", "merchant", V,
    "기초 비급부터 서역 지리서까지 있소. 마공 비급은 본산에서만 다루오.");
  hall(34, 58, 10, 7, 3.6, 0, "서역포목점", "cloth", V);
  owner("magyo_hq_clothier", "포목점 주인", 34, 58, 7, 0, "commoner", "merchant", V,
    "교도 도포도 여기서 맞춰 가오. 검은 천이 제일 잘 나가오.");
  hall(-16, 76, 11, 7, 3.8, 0, "흑석잡화점", "shop", V, Math.PI);
  owner("magyo_hq_grocer", "잡화점 주인", -16, 76, 7, 0, "commoner", "merchant", V,
    "건량이며 금창약이며, 산 오르기 전에 챙기시오.", Math.PI);
  hall(16, 76, 10, 7, 3.8, 0, "흑석대장간", "smithy", V, Math.PI);
  owner("magyo_hq_smith", "대장장이", 16, 76, 7, 0, "commoner", "smith", V,
    "교도들 검도 내가 벼리오. 서열전 전날은 줄이 길소.", Math.PI);
  hall(-34, 76, 11, 7, 3.8, 0, "흑석주루", "restaurant", V, Math.PI);
  owner("magyo_hq_restaurant", "주루 주인", -34, 76, 7, 0, "commoner", "restaurant_host", V,
    "하산한 교도들이 한잔하는 곳이오. 서열 얘기는 여기서 다 나오오.", Math.PI);
  hall(34, 76, 10, 7, 3.6, 0, "서역상회", "warehouse", V, Math.PI);
  owner("magyo_hq_caravan", "서역상회 행수", 34, 76, 7, 0, "sapa", "merchant", V,
    "서역 물건은 여기서, 중원 소식도 여기서 사 가시오.", Math.PI);
  hall(48, 58, 9, 6, 3.4, 0, "흑석역참", "station", V);
  owner("magyo_hq_station", "역참지기", 48, 58, 6, 0, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오. 혈운관까지는 먼 길이오.");
  for (const [x, z] of [[-48, 58], [-48, 76], [48, 76], [-52, 67], [54, 67]])
    hall(x, z, 8, 6, 3.2, 0, null, null, V);
  for (const [x, z, sign] of [[-7, 63, "약초 노점"], [7, 63, "건량 노점"],
      [-7, 70, "철물 노점"], [24, 70, "말먹이 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x7a3a3a });
  elements.push({ kind: "table", x: -12, z: 63, zone: V },
    { kind: "table", x: -20, z: 63, zone: V },
    { kind: "chest", x: -21, z: 56, zone: V });
  npc("magyo_hq_informant", "흑석촌 정보상", -5, 64, 0, "sapa", "informant", V,
    "본산 서열이 어떻게 바뀌었는지, 값만 치르면 알려주지.", { wanderRadius: 2.5 });
  const residentLines = [
    "천마신교 덕에 이 마을이 먹고사오. 산문 안은 우리도 함부로 못 가오.",
    "천마로는 비 오면 미끄러우니 조심하시오.",
    "밤이면 정상 연무장에서 검 부딪는 소리가 여기까지 들리오.",
    "손님이면 산문지기에게 용무를 밝히고 허락을 받으시오.",
    "약초는 산자락에서 캐오. 객잔에서 의뢰도 받는다오.",
    "신입 교도들은 마을에서 의뢰하며 크는 게 순서요.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 69 : 64;
    npc(`magyo_hq_resident${i + 1}`, "흑석촌 주민", x, z, 0, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 64], [x > 0 ? 8 : -8, 64], [x > 0 ? 8 : -8, 69], [x, 69]]
          : undefined });
  });
  npc("magyo_hq_traveler", "사파 행상인", 4, 72, 0, "sapa", "merchant", V,
    "본산에 물건 대러 왔는데 산문 허락부터 받아야 한다더군.",
    { route: [[4, 72], [4, 64], [-24, 64], [-24, 72]], speed: 1.5 });
  npc("magyo_hq_porter", "짐꾼", 3, 60, 0, "commoner", "porter", V,
    "산 위 교도 식당까지 쌀을 져 나르는 길이오.",
    { route: [[3, 62], [3, 28], [10, 16], [10, 8], [24, 12], [34, 12]], speed: 1.6 });

  // ---------- 천마로 (산길·산문, 공개) ----------
  const P = "path_main", PS = "path_south";
  hall(-20, 26, 6, 6, 6, 0, null, null, PS);
  hall(20, 26, 6, 6, 6, 0, null, null, PS);
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 32, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x7a3a3a });
  npc("magyo_hq_guard1", "산문지기", -3.4, 23, 0, "martial", "guard", P,
    "멈추시오. 산문 안은 허락 없이 들어갈 수 없소. 용무를 밝히시오.",
    { wanderRadius: 0.8 });
  npc("magyo_hq_guard2", "산문지기", 3.4, 23, 0, "martial", "guard", P,
    "정파 놈은 허락 대상이 아니오. 사파와 낭인은 신용과 용무를 보오.",
    { wanderRadius: 0.8 });
  npc("magyo_hq_path_patrol", "순찰 교도", 14, 30, 0, "martial", "patrol", P,
    "천마로를 순찰 중이오. 산문 앞에서는 예를 갖추시오.",
    { route: [[14, 30], [14, 22], [-14, 22], [-14, 30]], speed: 1.7 });
  npc("magyo_hq_messenger", "전령 교도", 0, 36, 0, "martial", "martial", P,
    "흑석촌과 본산을 오가는 전령이오. 서열 소식은 감독에게 물으시오.",
    { route: [[0, 36], [0, 24], [10, 16], [10, 8], [0, 7.5]], speed: 2.0 });

  // ---------- 교내 마당 (허락받은 손님까지): 생활·하위 서열 ----------
  const O = "outer";
  hall(-40, 12, 12, 7, 4, LOW_Y, "객전", "house", O);
  owner("magyo_hq_host", "지객 교도", -40, 12, 7, LOW_Y, "martial", "martial", O,
    "손님은 객전에서 쉬시오. 정상 테라스는 소속 교도만 오르오.");
  hall(-27, 12, 8, 6, 3.4, LOW_Y, null, null, O);
  hall(32, 12, 11, 7, 4, LOW_Y, "교도 식당", "restaurant", O);
  owner("magyo_hq_cook", "교도 식당지기", 32, 12, 7, LOW_Y, "commoner", "waiter", O,
    "교도 식사는 여기서 하오. 손님도 허락이 있으면 드시오.");
  hall(45, 12, 10, 7, 3.8, LOW_Y, "교도 숙소", "house", O);
  hall(-40, -12, 11, 7, 3.8, MID_Y, "교내 약방", "pharmacy", O);
  owner("magyo_hq_sect_pharmacist", "약방 교도", -40, -12, 7, MID_Y, "commoner",
    "pharmacist", O, "서열전에서 다친 교도들이 오는 곳이오.");
  hall(-40, -1, 11, 7, 3.8, MID_Y, "철사장 거처", "house", O);
  owner("magyo_hq_iron_disciple", "철사장 제자", -40, -1, 7, MID_Y, "martial",
    "martial", O, "스승님은 중간 테라스에서 서열을 지키고 계시오.");
  hall(-27, -12, 8, 6, 3.4, MID_Y, null, null, O);
  hall(-27, -1, 8, 6, 3.4, MID_Y, null, null, O);
  hall(40, -12, 11, 7, 3.8, MID_Y, "교내 대장간", "smithy", O);
  owner("magyo_hq_sect_smith", "대장간 교도", 40, -12, 7, MID_Y, "commoner", "smith", O,
    "본산 검을 벼리는 곳이오. 서열전 전날은 맡기지 마시오.");
  hall(40, -1, 11, 7, 3.8, MID_Y, "음풍당", "house", O);
  owner("magyo_hq_yinpung_disciple", "음풍당 교도", 40, -1, 7, MID_Y, "martial",
    "martial", O, "당주님은 중간 테라스에서 바람 소리를 듣고 계시오.");
  hall(27, -12, 8, 6, 3.6, MID_Y, "보급창고", "warehouse", O);
  owner("magyo_hq_supply", "보급지기", 27, -12, 6, MID_Y, "commoner", "clerk", O,
    "식량과 약재는 여기서 나눠 주오. 배급은 감독에게도 받을 수 있소.");
  hall(27, -1, 8, 6, 3.4, MID_Y, null, null, O);
  npc("magyo_hq_arena_disciple", "연무장 교도", 14, 7.5, LOW_Y, "martial", "martial", O,
    "수련이라면 하위 마당부터요. 서열전은 정상 연무장에서 감독이 주관하오.",
    { wanderRadius: 2.5 });
  npc("magyo_hq_outer_patrol", "순찰 교도", 18, 7.5, LOW_Y, "martial", "patrol", O,
    "교내 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 7.5], [18, -6.5], [-18, -6.5], [-18, 7.5]], speed: 1.7 });
  npc("magyo_hq_outer_disciple1", "교도", -24, 16, LOW_Y, "martial", "martial", O,
    "신입은 마을 의뢰와 교내 의뢰로 공헌부터 쌓으시오.", { wanderRadius: 3 });
  npc("magyo_hq_outer_disciple2", "교도", 24, -16, MID_Y, "martial", "martial", O,
    "혈영보는 하위 테라스의 교도에게, 혈마공은 혈마당주에게 배우오.",
    { wanderRadius: 3 });

  // ---------- 천마전 일대 (소속원만): 서열전·전수·교율 ----------
  const C = "core";
  npc("magyo_hq_inner_guard", "내문지기", 13.5, -16.5, 8.64, "martial", "guard", "path",
    "내문 안쪽은 소속 교도만 오르오. 손님은 객전으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -50, 17, 8, 5, CORE_Y, "천마전", "office", C);
  owner("magyo_hq_steward", "천마전 집사", 0, -50, 8, CORE_Y, "martial", "clerk", C,
    "천마전에서는 교의 큰일을 논하오. 교주님은 모습을 드러내지 않으시오.");
  hall(-30, -50, 11, 7, 4.2, CORE_Y, "호법당", "house", C);
  owner("magyo_hq_guardian_disciple", "호법당 교도", -30, -50, 7, CORE_Y, "martial",
    "martial", C, "좌호법님은 연무장 곁에서 서열을 지키고 계시오.");
  hall(30, -50, 11, 7, 4.2, CORE_Y, "천마장서각", "book", C);
  owner("magyo_hq_librarian", "장서각지기", 30, -50, 7, CORE_Y, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(-14, -50, 8, 6, 3.8, CORE_Y, "비급각", "warehouse", C);
  hall(14, -50, 8, 6, 3.8, CORE_Y, "첩보각", "office", C);
  owner("magyo_hq_spy", "첩보 교도", 14, -50, 6, CORE_Y, "martial", "informant", C,
    "정파 순찰 동향은 값어치가 있지. 교도라면 싸게 알려주지.");
  hall(-45, -50, 8, 6, 3.4, CORE_Y, null, null, C);
  hall(45, -50, 8, 6, 3.4, CORE_Y, null, null, C);
  hall(-30, -34, 11, 7, 4, CORE_Y, "혈마당", "house", C);
  owner("magyo_hq_blood_disciple", "혈마당 교도", -30, -34, 7, CORE_Y, "martial",
    "martial", C, "당주님은 연무장 서쪽에서 서열을 지키고 계시오.");
  hall(30, -34, 11, 7, 4, CORE_Y, "사자당", "house", C);
  owner("magyo_hq_envoy_disciple", "사자당 교도", 30, -34, 7, CORE_Y, "martial",
    "martial", C, "좌사자님은 연무장 동쪽에서 서열을 지키고 계시오.");
  hall(0, -34, 12, 7, 4.2, CORE_Y, "교율당", "office", C);
  owner("magyo_hq_discipline", "교율 교도", 0, -34, 7, CORE_Y, "martial", "martial", C,
    "서열 없이 마공을 훔쳐 배우면 교율이 가만두지 않소.");
  hall(-45, -34, 8, 6, 3.4, CORE_Y, null, null, C);
  hall(45, -34, 8, 6, 3.4, CORE_Y, null, null, C);
  npc("magyo_hq_core_guard", "천마전 수위", 0, -44, CORE_Y, "martial", "guard", C,
    "천마전 앞에서는 무기를 거두시오.", { wanderRadius: 0.8 });
  npc("magyo_hq_core_disciple1", "교도", -18, -28, CORE_Y, "martial", "martial", C,
    "정상 테라스는 조용히 수련하는 곳이오.", { wanderRadius: 2.5 });
  npc("magyo_hq_core_disciple2", "교도", 18, -28, CORE_Y, "martial", "martial", C,
    "천마신공은 좌호법님만 전수하오. 서열과 공헌이 서야 하오.",
    { wanderRadius: 2.5 });

  // ---------- 서열 사다리 8인 + 감독 (기존 좌표·id·대사 유지) ----------
  // src/core/magyo.ts MAGYO_LADDER와 같은 자리다. spawnMagyoNpcs가 로드 시
  // 자기 자리로 되돌리므로, 레이아웃 자리와 어긋나면 생성 시점에 실패시킨다.
  const LADDER = [
    ["magyo_hq_npc3", "교도", -6, 7.5, LOW_Y, 0x4a3a4a, O,
      "중원 놈들은 우리를 마두라 부르지. 서열전? 덤벼 봐라."],
    ["magyo_rank_bloodhand", "혈수객", 6, 7.5, LOW_Y, 0x6a2a3a, O,
      "내 자리가 탐나면 피로 값을 치러라."],
    ["magyo_rank_ironpalm", "철사장", -6, -6.5, MID_Y, 0x3a3a4a, O,
      "장법 한 번에 뼈가 울릴 것이다. 각오했나?"],
    ["magyo_rank_yinpung", "음풍당주", 6, -6.5, MID_Y, 0x2a3a4a, O,
      "바람 소리가 들리면 이미 늦은 것이다."],
    ["magyo_rank_bloodhall", "혈마당주", -15.5, -19.6, CORE_Y, 0x7a1f2a, C,
      "혈마공의 맛을 보여 주마. 살아서 내려가면 인정하지."],
    ["magyo_rank_leftenvoy", "좌사자", 15.5, -19.6, CORE_Y, 0x4a2a5a, C,
      "교주님의 그림자 아래, 내 서열은 함부로 노리는 게 아니다."],
    ["magyo_rank_rightguardian", "우호법", -6.8, -19.6, CORE_Y, 0x5a1f3a, C,
      "호법의 자리는 빼앗는 자의 것이다. 그럴 만한 그릇인가?"],
    ["magyo_hq_npc1", "마교 호법", -4, -19.6, CORE_Y, 0x2a222c, C,
      "교에 들어온 이상, 서열로 말하라. 나를 꺾으면 교주 다음이다."],
  ];
  for (const [id, name, x, z, y, color, zone, line] of LADDER)
    npc(id, name, x, z, y, "martial", "martial", zone, line,
      { color, wanderRadius: 0.8 });
  npc("magyo_hq_npc2", "서열전 감독", 5, -20.5, CORE_Y, "martial", "martial", C,
    "연무장에서 이기면 자리가 오른다. 도전·교내 의뢰·배급은 내게 말하라.",
    { color: 0x3a2a3a, wanderRadius: 0.8 });

  // ---------- 소품: 봉우리·소나무·등롱·깃발·약초 ----------
  for (const [x, z, s] of [[-44, -76, 10], [0, -80, 11], [44, -76, 10],
      [-60, -44, 9], [60, -40, 9], [-60, 30, 7], [60, 34, 6]])
    elements.push({ kind: "peak", x, z, scale: s, color: ROCK });
  for (const [x, z, y] of [[-56, 52, 0], [56, 72, 0], [-24, 52, 0], [24, 52, 0],
      [-28, 32, 0], [28, 34, 0], [-49, 17, LOW_Y], [49, 17, LOW_Y],
      [-49, -16, MID_Y], [49, -16, MID_Y], [-49, -56, CORE_Y], [49, -56, CORE_Y],
      [-20, -56, CORE_Y], [20, -56, CORE_Y]])
    props.push({ kind: "pine", x, z, baseY: y, color: LEAF });
  // 등롱 색으로 구역을 읽는다: 마을 주황 → 산길 붉은색 → 마당 적갈색 → 정상 짙은 적색
  for (const [x, z, y, color] of [
      [-8, 64, 0, 0xffb36a], [8, 64, 0, 0xffb36a],
      [-5, 24, 0, 0xc23a2a], [5, 24, 0, 0xc23a2a],
      [-5, 32, 0, 0xc23a2a], [5, 32, 0, 0xc23a2a],
      [-14, 7.5, LOW_Y, 0xa02a3a], [14, 7.5, LOW_Y, 0xa02a3a],
      [-14, -6.5, MID_Y, 0xa02a3a], [14, -6.5, MID_Y, 0xa02a3a],
      [-18, -19.6, CORE_Y, 0x7a1f2a], [18, -19.6, CORE_Y, 0x7a1f2a],
      [-10, -42, CORE_Y, 0x7a1f2a], [10, -42, CORE_Y, 0x7a1f2a]])
    props.push({ kind: "lantern", x, z, baseY: y, color });
  for (const [x, z, y, color] of [[-7, 22, 0, 0xc23a2a], [7, 22, 0, 0xc23a2a],
      [-10, -45, CORE_Y, 0x7a1f2a], [10, -45, CORE_Y, 0x7a1f2a]])
    props.push({ kind: "banner", x, z, baseY: y, color });
  for (const [x, z, y, s] of [[-18, 30, 0, 1.2], [18, 34, 0, 1],
      [-24, 12, LOW_Y, 0.9], [24, -4, MID_Y, 1.1], [-36, -28, CORE_Y, 1]])
    props.push({ kind: "rock", x, z, baseY: y, scale: s, color: ROCK });
  props.push(
    { kind: "well", x: -26, z: 67 },
    { kind: "cart", x: 10, z: 74 },
    { kind: "jar", x: -10, z: 56 },
    { kind: "jar", x: 12, z: 56 },
    { kind: "crate", x: 42, z: 8, baseY: LOW_Y },
    { kind: "crate", x: -42, z: -16, baseY: MID_Y },
    { kind: "herb", x: -16, z: 30, tag: "herb", label: "산약초" },
    { kind: "herb", x: 18, z: 28, tag: "herb", label: "산약초" },
    { kind: "herb", x: -24, z: 24, tag: "herb", label: "산약초" },
  );

  const layout = {
    id: "magyo_hq",
    bounds: { minX: -64, maxX: 64, minZ: -82, maxZ: 84 },
    ground: { w: 176, d: 214, color: 0x5e6a58, x: 0, z: 1 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF, rock: ROCK },
    zones: [
      // 산길 동쪽 구간(내문으로 오르는 길)은 공개로 먼저 선언한다.
      { id: "path", name: "천마로", kind: "sect_path",
        minX: 4, maxX: 16, minZ: -18, maxZ: -9,
        desc: "내문으로 오르는 산길. 누구나 오가되 내문 안쪽은 소속 교도만." },
      { id: "core", name: "천마전 일대", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -82, maxZ: -18,
        desc: "서열전 연무장·천마전·장서각. 소속 교도만 들어간다." },
      { id: "path_main", name: "천마로", kind: "sect_path",
        minX: -16, maxX: 16, minZ: 14, maxZ: 38,
        desc: "흑석촌에서 산문으로 오르는 길. 누구나 오간다." },
      { id: "outer", name: "교내 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 19,
        desc: "객전·교도 식당·숙소·하위 서열 테라스. 산문 허락을 받은 손님까지." },
      { id: "path_south", name: "천마로", kind: "sect_path",
        minX: -64, maxX: 64, minZ: 19, maxZ: 38,
        desc: "산문 앞 길목. 누구나 오간다." },
      { id: "village", name: "흑석촌", kind: "sect_village",
        minX: -64, maxX: 64, minZ: 38, maxZ: 84,
        desc: "산 아래 보급촌. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 67, w: 112, d: 7, color: 0xb8a888 },
      { x: 0, z: 61, w: 7, d: 46, color: 0xb0a080 },
      { x: 0, z: 28.5, w: 7, d: 19, color: 0xa89878 },
      { x: 0, z: 7.5, w: 44, d: 5, color: 0xa89878, y: LOW_Y },
      { x: 0, z: -6.5, w: 44, d: 5, color: 0xa89878, y: MID_Y },
      { x: 0, z: -42, w: 84, d: 6, color: 0x9a8a72, y: CORE_Y },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 80 },
    exits: [{ x: 0, z: 84, label: "산 아래 길" }],
    spawnPoints: { start: { x: 0, z: -19 } },
  };

  // ---------- 생성 시점 정합 검사 (명시적으로 실패시킨다) ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.baseY - b.baseY) > 0.5) continue;
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`magyo_hq: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`magyo_hq: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`magyo_hq: 닫힌 건물에 facility ${h.x},${h.z}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`magyo_hq: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`magyo_hq: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`magyo_hq: element ${e.kind} 구역 없음 ${e.zone}`);
  // 서열 사다리·감독·연무장·산문 좌표는 코어 상수와 같아야 한다
  const EXPECT = {
    magyo_hq_npc3: [-6, 7.5, LOW_Y], magyo_rank_bloodhand: [6, 7.5, LOW_Y],
    magyo_rank_ironpalm: [-6, -6.5, MID_Y], magyo_rank_yinpung: [6, -6.5, MID_Y],
    magyo_rank_bloodhall: [-15.5, -19.6, CORE_Y],
    magyo_rank_leftenvoy: [15.5, -19.6, CORE_Y],
    magyo_rank_rightguardian: [-6.8, -19.6, CORE_Y],
    magyo_hq_npc1: [-4, -19.6, CORE_Y], magyo_hq_npc2: [5, -20.5, CORE_Y],
  };
  for (const [id, [x, z, y]] of Object.entries(EXPECT)) {
    const n = npcs.find((m) => m.id === id);
    if (!n || n.x !== x || n.z !== z || n.y !== y)
      throw new Error(`magyo_hq: ${id} 자리가 코어 상수와 다르다`);
  }
  const arena = elements.find((e) => e.kind === "arena" && e.ring);
  if (!arena || arena.x !== 0 || arena.z !== -19.6 || arena.baseY !== CORE_Y)
    throw new Error("magyo_hq: 서열전 연무장이 MAGYO_ARENA와 다르다");
  if (!npcs.some((n) => n.job === "guard"))
    throw new Error("magyo_hq: 산문지기(guard)가 없다");
  // 닫힌 건물 안에 NPC가 서 있지 않다
  for (const n of npcs) for (const h of halls) {
    if (h.sign || Math.abs((n.y || 0) - h.baseY) > 0.5) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`magyo_hq: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildMagyoHq();
const idx = data.layouts.findIndex((l) => l.id === "magyo_hq");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`magyo_hq: bounds 128x166, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
