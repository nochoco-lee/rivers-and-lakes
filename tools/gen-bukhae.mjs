// 북해빙궁 레이아웃 생성기 (자율 개선 트랙 A: 마지막 템플릿 거점 전환).
// 템플릿 폴백(얼음 건물 몇 채, NPC 3명: 빙궁 제자·빙궁 문지기·설원
// 사냥꾼)을 데이터 레이아웃 거점으로 확장한다. 패턴은
// tools/gen-nanman.mjs를 따르되 설원답게 얼음벽·눈 덮인 소나무·청백
// 등롱으로 구역을 읽는다: 설원 장터(공개 상가·역참) → 빙문 길목(공개,
// 문지기 허락 창구) → 빙궁 마당(허락 손님까지: 손님 빙옥·한빙약방·
// 빙검 대장간·연무장) → 빙궁 안쪽(소속원만: 빙궁 대전·빙공 비급각·
// 궁주 거처). 구역 이름표로 등급을 써붙이지 않고 얼음벽·등롱 색·NPC
// 구성·간판으로 구분한다. 출입 판정은 기존 sect-access 패턴
// (sect_village/sect_path 공개, sect_outer 허락, sect_core 소속원만)을
// 그대로 쓴다: 빙궁은 소속 문파 데이터가 없어 안쪽은 누구에게도 열리지
// 않는 금역이고, 마당은 낭인은 평판, 진영 소속자는 신용 35 이상일 때만
// 손님으로 들인다 (세외는 외지인을 경계한다).
// 기존 템플릿 NPC 3명(빙궁 제자·빙궁 문지기·설원 사냥꾼)은 이름 그대로
// 스폰한다. 역참은 옛 템플릿 (0,33.6)에서 설원 장터 (0,86.8)로 옮기고
// data/worldmap.json·코어/게임 미러 travelPoint를 함께 동기화한다.
// 좌표는 옛 스케일(1.0)로 적고 scaleLayout(1.4, 1.15)으로 키워 저장한다
// (2026-12-28 거점·건물 확대와 같은 배율).
// 사용: node tools/gen-bukhae.mjs && node tools/embed-hub-layouts.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { scaleLayout } from "./scale-hub-layouts.mjs";

// 구역별 팔레트: 장터는 밝은 회벽, 안쪽으로 갈수록 청백 빙벽·짙은 청기와.
const PAL = {
  village: [0xd8d2c2, 0x4a5a72],
  path: [0xc4d2dc, 0x3e526e],
  outer: [0xb4c8d8, 0x34486a],
  core: [0xa8c4dc, 0x2a3e62],
};
const LEAF = 0xdce8e4; // 눈 덮인 잎색
const WALL = 0x9fc0d4; // 얼음벽

function buildBukhae() {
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
      color: role === "martial" ? 0x4a6a9a : 0x9a8a72, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 얼음벽: 빙궁 마당 어귀(z=18)와 빙궁 안쪽 내문(z=-18). 가운데 문만
  // 열어 두고, 벽을 넘으면 무단 진입 판정이 뜬다 (sect-access).
  elements.push(
    { kind: "fence", x: -29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: 29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: -29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "fence", x: 29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "gate", x: 0, z: 18, baseY: 0, sign: "북해빙궁",
      color: 0x3a4e72, zone: "path" },
    { kind: "gate", x: 0, z: -18, baseY: 0, color: 0x2e4062, zone: "path" },
    { kind: "arena", x: 0, z: -2, w: 18, d: 12, baseY: 0, ring: true,
      zone: "outer" },
    { kind: "signpost", x: 3, z: 62, zone: "village" },
  );

  // ---------- 설원 장터 (공개): 중원 상단과 맞닿은 교역 장터 ----------
  const V = "village";
  hall(-16, 46, 13, 8, 4.2, "설원객잔", "inn", V);
  owner("bukhae_innkeeper", "객잔 주인", -16, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 북해 바람은 뼈까지 시리오. 안쪽 소식은 점소이 귀가 밝소.");
  npc("bukhae_waiter", "점소이", -13, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 빙궁 마당에 용무가 있으면 문지기에게 허락부터 받으시지요.",
    { wanderRadius: 1.2 });
  hall(16, 46, 10, 7, 3.6, "빙설약방", "pharmacy", V);
  owner("bukhae_pharmacist", "약방 주인", 16, 46, 7, "commoner", "pharmacist", V,
    "동상에 걸리면 손부터 녹이지 마시오. 약부터 바르고 천천히 녹여야 하오.");
  hall(-34, 46, 10, 7, 3.6, "모피잡화점", "shop", V);
  owner("bukhae_grocer", "잡화점 주인", -34, 46, 7, "commoner", "merchant", V,
    "방한 모피며 설피며, 설원 채비는 여기서 챙기시오.");
  hall(34, 46, 10, 7, 3.6, "모피포목점", "cloth", V);
  owner("bukhae_clothier", "포목점 주인", 34, 46, 7, "commoner", "merchant", V,
    "북해 모피는 중원 상단도 여기까지 와서 사 가오. 값은 신용 따라 다르오.");
  hall(47, 46, 9, 6, 3.4, "북해역참", "station", V);
  owner("bukhae_station", "역참지기", 47, 46, 6, "commoner", "station_keeper", V,
    "말은 장터 남쪽 표지에서 빌리시오. 눈보라가 오기 전에 길을 나서시오.");
  hall(-47, 46, 8, 6, 3.2, null, null, V);
  hall(-16, 60, 12, 7, 4.4, "설원주루", "restaurant", V, Math.PI);
  owner("bukhae_restaurant", "주루 주인", -16, 60, 7, "commoner",
    "restaurant_host", V, "뜨거운 술 한 잔이면 얼었던 속이 풀리오. 소식은 술잔 자리에서 다 나오오.",
    Math.PI);
  hall(16, 60, 10, 7, 3.8, "모피전당포", "pawn", V, Math.PI);
  owner("bukhae_pawn", "전당포 주인", 16, 60, 7, "commoner", "merchant", V,
    "희귀 모피면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(-34, 60, 11, 7, 3.8, "빙공서점", "book", V, Math.PI);
  owner("bukhae_bookseller", "서점 주인", -34, 60, 7, "commoner", "merchant", V,
    "설원 지리서와 빙공 입문서를 두었소. 비급은 빙궁 안쪽에서만 다루오.", Math.PI);
  hall(34, 60, 10, 7, 3.6, "가죽공방", "shop", V, Math.PI);
  owner("bukhae_leather", "가죽 장인", 34, 60, 7, "commoner", "merchant", V,
    "가죽 갑옷이며 설피며, 설원 살림은 가죽공이오.", Math.PI);
  hall(-47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  hall(47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-7, 52, "모피 노점"], [7, 52, "건어 노점"],
      [-24, 52, "약재 노점"], [24, 52, "가죽 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x6a7e96 });
  elements.push({ kind: "table", x: -12, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V });
  // 기존 템플릿 NPC: 설원 사냥꾼 (정보상)
  npc("bukhae_hunter", "설원 사냥꾼", -5, 53, "commoner", "informant", V,
    "북해 바람은 뼈까지 시리오. 빙궁 마당은 문지기 허락이 있어야 드오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "장터까지는 중원 상단도 오가오. 빙궁 마당은 우리도 함부로 못 가오.",
    "밤이면 오로라가 장터 끝까지 떠오르오. 중원의 법은 여기까지 닿지 않소.",
    "마당에 용무가 있으면 문지기에게 밝히고 허락부터 받으시오. 신용이 서면 진영이 달라도 들인다오.",
    "객잔에서 의뢰도 받는다오. 점소이 귀가 제일 밝소.",
    "눈보라가 치면 얼음벽 안쪽으로 피하시오. 설원에서는 방향을 잃으면 끝이오.",
    "한빙약방은 빙궁 마당에 있소. 손님으로 들면 귀한 약을 구할 수 있소.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 56 : 53;
    npc(`bukhae_resident${i + 1}`, "장터 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > 0 ? 8 : -8, 53], [x > 0 ? 8 : -8, 56], [x, 56]]
          : undefined });
  });
  npc("bukhae_traveler", "상단 행상", 4, 58, "commoner", "merchant", V,
    "중원에서 모피 사러 온 길이오. 값부터 흥정해야겠소.",
    { route: [[4, 58], [4, 52], [-24, 52], [-24, 58]], speed: 1.5 });
  npc("bukhae_porter", "짐꾼", 3, 50, "commoner", "porter", V,
    "빙궁 마당까지 약재를 져 나르는 길이오. 길목에서 짐 검사를 받소.",
    { route: [[3, 52], [3, 22], [3, 8], [24, 8], [28, 8]], speed: 1.6 });

  // ---------- 빙문 길목 (공개): 얼음벽·문지기 허락 창구 ----------
  const P = "path";
  hall(-20, 26, 6, 6, 6.5, null, null, P); // 서쪽 높은 빙탑
  hall(20, 26, 6, 6, 6.5, null, null, P);  // 동쪽 높은 빙탑
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x5a6e8a });
  // 기존 템플릿 NPC: 빙궁 문지기 (허락 창구)
  npc("bukhae_guard1", "빙궁 문지기", -3.4, 20.5, "martial", "guard", P,
    "중원인은 용건을 말하라. 빙궁의 문은 쉽게 열리지 않는다.",
    { wanderRadius: 0.8 });
  npc("bukhae_guard2", "빙궁 문지기", 3.4, 20.5, "martial", "guard", P,
    "외지인은 경계하는 법이오. 신용이 서면 손님으로 들이오.",
    { wanderRadius: 0.8 });
  npc("bukhae_inspector", "짐 검사꾼", 12, 29.5, "commoner", "merchant", P,
    "들여오는 짐은 여기서 검사하오. 무기를 숨기면 마당 문이 닫히오.",
    { wanderRadius: 0.6 });
  npc("bukhae_path_patrol", "순찰 제자", 14, 26, "martial", "patrol", P,
    "빙문 길목을 순찰 중이오. 얼음벽은 넘지 마시오.",
    { route: [[14, 26], [14, 20], [-14, 20], [-14, 26]], speed: 1.7 });
  npc("bukhae_messenger", "전령", 0, 32, "martial", "martial", P,
    "장터와 마당을 오가는 전령이오. 중원 소식은 궁주님께 먼저 가오.",
    { route: [[0, 32], [0, 21], [0, 8], [-24, 8], [-28, 8]], speed: 2.0 });

  // ---------- 빙궁 마당 (허락 손님까지): 빙궁 생활 ----------
  const O = "outer";
  hall(-32, 8, 12, 7, 4, "손님 빙옥", "house", O);
  owner("bukhae_host", "지객 제자", -32, 8, 7, "martial", "martial", O,
    "손님은 빙옥에서 쉬시오. 빙궁 안쪽은 우리 사람만 들어가오.");
  hall(-46, 8, 8, 6, 3.4, null, null, O);
  hall(32, 8, 11, 7, 4, "한빙약방", "pharmacy", O);
  owner("bukhae_cold_pharmacist", "한빙약방 주인", 32, 8, 7, "martial", "pharmacist", O,
    "한빙단은 빙공 수련의 열을 식히오. 손님에게는 값만 받고 파오.");
  hall(46, 8, 9, 6, 3.6, "제자 숙소", "house", O);
  hall(-32, -10, 11, 7, 3.8, "빙어 건조장", "warehouse", O);
  owner("bukhae_fishmonger", "건어상", -32, -10, 7, "commoner", "merchant", O,
    "말린 빙어는 여기서 처분하시오. 신용이 서면 값을 후하게 쳐 드리리다.");
  hall(-46, -10, 8, 6, 3.4, null, null, O);
  hall(32, -10, 11, 7, 3.8, "빙검 대장간", "smithy", O);
  owner("bukhae_smith", "빙궁 대장장이", 32, -10, 7, "commoner", "smith", O,
    "빙검 벼리기와 갑옷 수선은 내가 하오. 값은 신용 따라 다르오.");
  hall(46, -10, 9, 6, 3.6, "얼음 창고", "warehouse", O);
  hall(-16, 12, 8, 6, 3.4, null, null, O);
  hall(16, 12, 8, 6, 3.4, null, null, O);
  elements.push({ kind: "chest", x: -24, z: -10, zone: O });
  // 기존 템플릿 NPC: 빙궁 제자 (연무장)
  npc("bukhae_disciple", "빙궁 제자", 8, -2, "martial", "martial", O,
    "빙궁의 문은 쉽게 열리지 않는다. 신용만 지키면 거래는 환영이오.",
    { wanderRadius: 1.2 });
  npc("bukhae_arena_disciple", "연무장 제자", -8, -2, "martial", "martial", O,
    "수련이라면 마당 연무장부터요. 빙공 비급은 안쪽에서만 다루오.",
    { wanderRadius: 2.5 });
  npc("bukhae_outer_patrol", "순찰 제자", 18, 4, "martial", "patrol", O,
    "빙궁 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 4], [18, -14], [-18, -14], [-18, 4]], speed: 1.7 });
  npc("bukhae_disciple1", "빙궁 제자", -24, 14, "martial", "martial", O,
    "신입 손님은 장터 의뢰와 마당 의뢰로 신용부터 쌓으시오.",
    { wanderRadius: 3 });
  npc("bukhae_disciple2", "빙궁 제자", 24, -14, "martial", "martial", O,
    "건어는 건조장에서, 빙검은 대장간에서 다루오.",
    { wanderRadius: 3 });
  npc("bukhae_drinker1", "술꾼 제자", -14, 16.5, "martial", "martial", O,
    "헤헤, 설원주가 도오. 한 잔 하시겠소?", { wanderRadius: 2 });
  npc("bukhae_drinker2", "술꾼 제자", -8, 16.5, "martial", "martial", O,
    "어젯밤 빙궁 대전에서 종소리가 났지요. 더는 공짜 소식이 아니오.",
    { wanderRadius: 2 });

  // ---------- 빙궁 안쪽 (소속원만): 대전·비급각·궁주 거처 ----------
  const C = "core";
  npc("bukhae_inner_guard", "내문지기", 3.4, -15.5, "martial", "guard", P,
    "내문 안쪽은 우리 사람만 들어가오. 손님은 빙옥으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -34, 15, 8, 4.6, "빙궁 대전", "shrine", C);
  owner("bukhae_hall_keeper", "대전지기", 0, -34, 8, "martial", "shrine_keeper", C,
    "대전에서는 궁주님께 예를 올리오. 외지인은 내문 밖에서 기다리시오.");
  hall(-28, -34, 11, 7, 4, "빙공 비급각", "book", C);
  owner("bukhae_library", "비급각지기", -28, -34, 7, "martial", "clerk", C,
    "빙공 비급은 빙궁 사람만 열람할 수 있소.");
  hall(28, -34, 11, 7, 4, "한빙고", "warehouse", C);
  owner("bukhae_cold_store", "한빙고지기", 28, -34, 7, "martial", "merchant", C,
    "묻지 말고, 값만 치르시오. 한빙고 물건은 우리 사람에게만 다루오.");
  hall(-14, -34, 8, 6, 3.6, "빙기 창고", "warehouse", C);
  hall(14, -34, 8, 6, 3.6, "궁주 거처", "house", C);
  hall(-44, -34, 8, 6, 3.4, null, null, C);
  hall(44, -34, 8, 6, 3.4, null, null, C);
  hall(-20, -52, 11, 7, 4, "장로 거처", "house", C);
  owner("bukhae_elder_house", "장로 시종", -20, -52, 7, "commoner", "clerk", C,
    "장로님은 빙궁 안쪽 일을 논하시오. 손님은 마당까지요.");
  hall(20, -52, 11, 7, 4, "제자 빙옥", "house", C);
  hall(0, -52, 12, 7, 4.2, "빙조 사당", "shrine", C);
  owner("bukhae_ancestor", "사당지기", 0, -52, 7, "martial", "shrine_keeper", C,
    "빙조께 올리는 제사는 이 사당에서 지내오. 배신하면 설원이 기억하오.");
  hall(-40, -52, 8, 6, 3.4, null, null, C);
  hall(40, -52, 8, 6, 3.4, null, null, C);
  npc("bukhae_lord", "빙궁 궁주", 0, -26, "martial", "chief", C,
    "북해는 우리 땅이오. 신용은 목숨보다 무겁소.",
    { wanderRadius: 0.8 });
  npc("bukhae_elder", "빙궁 장로", -20, -26, "martial", "martial", C,
    "젊은 제자는 귀를 열고 입을 닫는 법부터 익히게.",
    { wanderRadius: 0.8 });
  npc("bukhae_heir", "궁주 후계자", 20, -26, "martial", "martial", C,
    "중원 상단과의 거래는 장터에서 끝내오. 안쪽은 열지 않소.",
    { wanderRadius: 0.8 });
  npc("bukhae_core_disciple1", "빙궁 제자", -12, -44, "martial", "martial", C,
    "빙궁 안쪽은 조용히 빙공을 정리하는 곳이오.",
    { wanderRadius: 2.5 });
  npc("bukhae_core_disciple2", "빙궁 제자", 12, -44, "martial", "martial", C,
    "빙공 비급은 비급각지기만 다루오. 손님은 마당 약방까지요.",
    { wanderRadius: 2.5 });

  // ---------- 소품: 눈 소나무·등롱·깃발·바위 ----------
  for (const [x, z] of [[-52, 40], [52, 56], [-52, 12], [52, 12],
      [-52, -28], [52, -28], [-36, -60], [36, -60]])
    props.push({ kind: "pine", x, z, color: LEAF, snow: true });
  for (const [x, z] of [[-50, 30], [50, 30], [-50, -8], [50, -8],
      [-30, 64], [30, 64]])
    props.push({ kind: "pine", x, z, color: LEAF, snow: true, scale: 0.8 });
  // 등롱 색으로 구역을 읽는다: 장터 따뜻한 등 → 길목 청등 →
  // 마당 백청 등 → 안쪽 자청 등
  for (const [x, z, color] of [
      [-8, 52, 0xe8a83d], [8, 52, 0xe8a83d],
      [-8, 44, 0xe8a83d], [8, 44, 0xe8a83d],
      [-5, 20, 0x6ab8e8], [5, 20, 0x6ab8e8],
      [-14, 4, 0xbfe0f2], [14, 4, 0xbfe0f2],
      [-14, -14, 0xbfe0f2], [14, -14, 0xbfe0f2],
      [-10, -26, 0x8a9ae8], [10, -26, 0x8a9ae8],
      [-10, -44, 0x8a9ae8], [10, -44, 0x8a9ae8]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  // 짙은 청색 깃발: 길목과 대전 앞의 빙궁 기
  for (const [x, z, color] of [[-7, 19, 0x2a3e62], [7, 19, 0x2a3e62],
      [-10, -31, 0x1e2e4e], [10, -31, 0x1e2e4e]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  for (const [x, z, s] of [[-18, 38, 1], [18, 40, 0.9], [36, -44, 0.9],
      [-18, 30, 0.8], [18, 32, 0.8], [-24, 2, 0.8], [24, -6, 0.8]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0xc8d8e2 });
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
    id: "bukhae",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0xdfe8ee, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF,
      rock: 0xc8d8e2 },
    zones: [
      { id: "path", name: "빙문 길목", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "얼음벽과 빙문 길목. 문지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "빙궁 안쪽", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "빙궁 대전·빙공 비급각·한빙고·궁주 거처. 빙궁 사람만 들어간다." },
      { id: "outer", name: "빙궁 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "손님 빙옥·한빙약방·빙검 대장간·연무장. 허락받은 손님까지." },
      { id: "village", name: "설원 장터", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "중원 상단과 맞닿은 교역 장터. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 53, w: 100, d: 7, color: 0xb8c4cc },
      { x: 0, z: 26, w: 7, d: 80, color: 0xaebfcc },
      { x: 0, z: 4, w: 84, d: 6, color: 0xa4b6c4 },
      { x: 0, z: -26, w: 84, d: 6, color: 0x9cb0c0 },
      { x: 0, z: -44, w: 84, d: 6, color: 0x9cb0c0 },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 62 },
    exits: [{ x: 0, z: 66, label: "설원 길" }],
    spawnPoints: { start: { x: 0, z: 62 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`bukhae: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`bukhae: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`bukhae: 닫힌 건물에 facility ${h.x},${h.z}`);
    // 구역 등급 이름표 금지: 간판은 시설 이름으로만 읽혀야 한다
    if (h.sign && /구역|세외|정파|사파/.test(h.sign))
      throw new Error(`bukhae: 간판에 구역 이름표 ${h.sign}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`bukhae: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`bukhae: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`bukhae: element ${e.kind} 구역 없음 ${e.zone}`);
  // 기존 템플릿 NPC 3명은 이름 그대로 스폰한다
  for (const name of ["빙궁 제자", "빙궁 문지기", "설원 사냥꾼"])
    if (!npcs.some((n) => n.name === name))
      throw new Error(`bukhae: 기존 NPC ${name} 없음`);
  if (npcs.filter((n) => n.job === "guard").length < 3)
    throw new Error("bukhae: 문지기(guard)가 부족하다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`bukhae: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  return scaleLayout(layout, 1.4, 1.15);
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildBukhae();
const idx = data.layouts.findIndex((l) => l.id === "bukhae");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`bukhae: bounds 156.8x184.8, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
