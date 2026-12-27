// 남만 레이아웃 생성기 (자율 개선 트랙 A: 세외 거점 전환).
// 템플릿 폴백(밀림 건물 몇 채, NPC 3명: 남만 전사·고독 술사·길잡이)을
// 데이터 레이아웃 거점으로 확장한다. 패턴은 tools/gen-heukdo.mjs를 따르되
// 밀림답게 목책·덩굴·짙은 잎색·청록 등롱으로 구역을 읽는다: 밀림 장터
// (공개 상가·역참) → 덩굴 길목(공개, 문지기 허락 창구) → 고상가옥 마당
// (허락 손님까지: 손님 고상가옥·고독약방·독침 대장간·연무장) → 제단 안쪽
// (소속원만: 제단·고독방·주술방·족장 거처). 구역 이름표로 등급을 써붙이지
// 않고 목책·등롱 색·NPC 구성·간판으로 구분한다. 출입 판정은 기존
// sect-access 패턴(sect_village/sect_path 공개, sect_outer 허락, sect_core
// 소속원만)을 그대로 쓴다: 남만은 소속 문파가 없어 제단 안쪽은 누구에게도
// 열리지 않는 금역이고, 고상가옥 마당은 낭인은 평판, 진영 소속자는 신용
// 35 이상일 때만 손님으로 들인다 (세외는 외지인을 경계한다).
// 기존 템플릿 NPC 3명(남만 전사·고독 술사·길잡이)은 이름 그대로 스폰한다.
// 역참은 옛 템플릿 (0,33.6)에서 밀림 장터 (0,86.8)로 옮기고
// data/worldmap.json·코어/게임 미러 travelPoint를 함께 동기화한다.
// 좌표는 옛 스케일(1.0)로 적고 scaleLayout(1.4, 1.15)으로 키워 저장한다
// (2026-12-28 거점·건물 확대와 같은 배율).
// 사용: node tools/gen-nanman.mjs && node tools/embed-hub-layouts.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { scaleLayout } from "./scale-hub-layouts.mjs";

// 구역별 팔레트: 장터는 밝은 죽벽, 안쪽으로 갈수록 짙은 나무벽·이끼 지붕.
const PAL = {
  village: [0xbfae7e, 0x4e6a3a],
  path: [0xa89468, 0x446034],
  outer: [0x967c54, 0x3a5630],
  core: [0x82684a, 0x2e4a2c],
};
const LEAF = 0x2e7a3e;
const WALL = 0x5a4630; // 목책 나무색

function buildNanman() {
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
      color: role === "martial" ? 0x3a6a4a : 0xa88a5a, ...extra });
  };
  const owner = (id, name, bx, bz, bd, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // 목책: 고상가옥 마당 어귀(z=18)와 제단 안쪽 내문(z=-18). 가운데 문만
  // 열어 두고, 목책을 넘으면 무단 진입 판정이 뜬다 (sect-access).
  elements.push(
    { kind: "fence", x: -29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: 29, z: 18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "outer" },
    { kind: "fence", x: -29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "fence", x: 29, z: -18, w: 54, d: 0.4, h: 2.6, baseY: 0,
      color: WALL, zone: "core" },
    { kind: "gate", x: 0, z: 18, baseY: 0, sign: "남만",
      color: 0x3e5630, zone: "path" },
    { kind: "gate", x: 0, z: -18, baseY: 0, color: 0x33482a, zone: "path" },
    { kind: "arena", x: 0, z: -2, w: 18, d: 12, baseY: 0, ring: true,
      zone: "outer" },
    { kind: "signpost", x: 3, z: 62, zone: "village" },
  );

  // ---------- 밀림 장터 (공개): 중원 상단과 맞닿은 교역 장터 ----------
  const V = "village";
  hall(-16, 46, 13, 8, 4.2, "죽루객잔", "inn", V);
  owner("nanman_innkeeper", "객잔 주인", -16, 46, 8, "commoner", "innkeeper", V,
    "어서 오시오. 밀림 장터까지 오느라 고생했소. 안쪽 소식은 점소이 귀가 밝소.");
  npc("nanman_waiter", "점소이", -13, 48, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 고상가옥 마당에 용무가 있으면 문지기에게 허락부터 받으시지요.",
    { wanderRadius: 1.2 });
  hall(16, 46, 10, 7, 3.6, "독초약방", "pharmacy", V);
  owner("nanman_pharmacist", "약방 주인", 16, 46, 7, "commoner", "pharmacist", V,
    "밀림 독에 물리면 해독약부터 찾으시오. 독초와 해독초는 한 자리에서 자라오.");
  hall(-34, 46, 10, 7, 3.6, "밀림잡화점", "shop", V);
  owner("nanman_grocer", "잡화점 주인", -34, 46, 7, "commoner", "merchant", V,
    "횃불이며 모기향이며, 밀림 채비는 여기서 챙기시오.");
  hall(34, 46, 10, 7, 3.6, "염색포목점", "cloth", V);
  owner("nanman_clothier", "포목점 주인", 34, 46, 7, "commoner", "merchant", V,
    "쪽빛 염색천은 남만 것이 제일이오. 중원 상단도 여기까지 와서 사 가오.");
  hall(47, 46, 9, 6, 3.4, "남만역참", "station", V);
  owner("nanman_station", "역참지기", 47, 46, 6, "commoner", "station_keeper", V,
    "말은 장터 남쪽 표지에서 빌리시오. 밀림 길은 길잡이 없이 깊이 들지 마시오.");
  hall(-47, 46, 8, 6, 3.2, null, null, V);
  hall(-16, 60, 12, 7, 4.4, "밀림주루", "restaurant", V, Math.PI);
  owner("nanman_restaurant", "주루 주인", -16, 60, 7, "commoner",
    "restaurant_host", V, "밀림 과실주는 독하오. 소식은 술잔 기울이는 자리에서 다 나오오.",
    Math.PI);
  hall(16, 60, 10, 7, 3.8, "약재전당포", "pawn", V, Math.PI);
  owner("nanman_pawn", "전당포 주인", 16, 60, 7, "commoner", "merchant", V,
    "희귀 약재면 값을 쳐 드리리다. 출처는 묻지 않소.", Math.PI);
  hall(-34, 60, 11, 7, 3.8, "초목서점", "book", V, Math.PI);
  owner("nanman_bookseller", "서점 주인", -34, 60, 7, "commoner", "merchant", V,
    "독초 도감과 밀림 지리서를 두었소. 고독 비술은 안쪽에서만 다루오.", Math.PI);
  hall(34, 60, 10, 7, 3.6, "죽세공방", "shop", V, Math.PI);
  owner("nanman_bamboo", "죽세공 장인", 34, 60, 7, "commoner", "merchant", V,
    "대나무 통이며 바구니며, 밀림 살림은 죽세공이오.", Math.PI);
  hall(-47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  hall(47, 60, 8, 6, 3.2, null, null, V, Math.PI);
  for (const [x, z, sign] of [[-7, 52, "독초 노점"], [7, 52, "과일 노점"],
      [-24, 52, "약재 노점"], [24, 52, "죽세공 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V,
      color: 0x4a7a44 });
  elements.push({ kind: "table", x: -12, z: 51, zone: V },
    { kind: "table", x: 12, z: 51, zone: V });
  // 기존 템플릿 NPC: 길잡이 (정보상)
  npc("nanman_guide", "길잡이", -5, 53, "commoner", "informant", V,
    "밀림 길은 내가 안내하겠소. 안쪽 마당은 문지기 허락이 있어야 드오.",
    { wanderRadius: 2.5 });
  const residentLines = [
    "장터까지는 중원 상단도 오가오. 고상가옥 마당은 우리도 함부로 못 가오.",
    "밤이면 반딧불이 장터 끝까지 떠다니오. 중원의 법은 여기까지 닿지 않소.",
    "마당에 용무가 있으면 문지기에게 밝히고 허락부터 받으시오. 신용이 서면 진영이 달라도 들인다오.",
    "객잔에서 의뢰도 받는다오. 점소이 귀가 제일 밝소.",
    "독초는 해독초 옆에서 자라오. 모르고 밟으면 그게 더 비싸지오.",
    "고독 술사는 고상가옥 마당 약방에 계시오. 손님으로 들면 약을 구할 수 있소.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 56 : 53;
    npc(`nanman_resident${i + 1}`, "장터 주민", x, z, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 53], [x > 0 ? 8 : -8, 53], [x > 0 ? 8 : -8, 56], [x, 56]]
          : undefined });
  });
  npc("nanman_traveler", "상단 행상", 4, 58, "commoner", "merchant", V,
    "중원에서 약재 사러 온 길이오. 값부터 흥정해야겠소.",
    { route: [[4, 58], [4, 52], [-24, 52], [-24, 58]], speed: 1.5 });
  npc("nanman_porter", "짐꾼", 3, 50, "commoner", "porter", V,
    "고상가옥 마당까지 약재를 져 나르는 길이오. 길목에서 짐 검사를 받소.",
    { route: [[3, 52], [3, 22], [3, 8], [24, 8], [28, 8]], speed: 1.6 });

  // ---------- 덩굴 길목 (공개): 목책·문지기 허락 창구 ----------
  const P = "path";
  hall(-20, 26, 6, 6, 6.5, null, null, P); // 서쪽 높은 고상가옥
  hall(20, 26, 6, 6, 6.5, null, null, P);  // 동쪽 높은 고상가옥
  for (const x of [-12, 12])
    elements.push({ kind: "stall", x, z: 28, w: 2.6, d: 1.5, h: 0.9,
      sign: "보급 노점", zone: P, color: 0x3e6a3a });
  npc("nanman_guard1", "남만 문지기", -3.4, 20.5, "martial", "guard", P,
    "멈추시오. 이 안쪽은 우리 땅이오. 용무를 밝히시오. 마당은 허락 없이 못 들어가오.",
    { wanderRadius: 0.8 });
  npc("nanman_guard2", "남만 문지기", 3.4, 20.5, "martial", "guard", P,
    "외지인은 경계하는 법이오. 신용이 서면 손님으로 들이오.",
    { wanderRadius: 0.8 });
  npc("nanman_inspector", "독초 검사꾼", 12, 29.5, "commoner", "merchant", P,
    "들여오는 약재는 여기서 검사하오. 독초를 숨기면 마당 문이 닫히오.",
    { wanderRadius: 0.6 });
  npc("nanman_path_patrol", "순찰 전사", 14, 26, "martial", "patrol", P,
    "덩굴 길목을 순찰 중이오. 목책은 넘지 마시오.",
    { route: [[14, 26], [14, 20], [-14, 20], [-14, 26]], speed: 1.7 });
  npc("nanman_messenger", "전령", 0, 32, "martial", "martial", P,
    "장터와 마당을 오가는 전령이오. 중원 소식은 족장님께 먼저 가오.",
    { route: [[0, 32], [0, 21], [0, 8], [-24, 8], [-28, 8]], speed: 2.0 });

  // ---------- 고상가옥 마당 (허락 손님까지): 남만 생활 ----------
  const O = "outer";
  hall(-32, 8, 12, 7, 4, "손님 고상가옥", "house", O);
  owner("nanman_host", "지객 전사", -32, 8, 7, "martial", "martial", O,
    "손님은 고상가옥에서 쉬시오. 제단 안쪽은 우리 사람만 들어가오.");
  hall(-46, 8, 8, 6, 3.4, null, null, O);
  hall(32, 8, 11, 7, 4, "고독약방", "pharmacy", O);
  // 기존 템플릿 NPC: 고독 술사 (마당 약방 주인)
  owner("nanman_poisoner", "고독 술사", 32, 8, 7, "martial", "pharmacist", O,
    "중원인의 피는… 농담이오. 약을 사겠소? 해독약부터 고독약까지 다루오.");
  hall(46, 8, 9, 6, 3.6, "전사 숙소", "house", O);
  hall(-32, -10, 11, 7, 3.8, "약초 건조장", "warehouse", O);
  owner("nanman_herbalist", "약초꾼", -32, -10, 7, "commoner", "merchant", O,
    "말린 약초는 여기서 처분하시오. 신용이 서면 값을 후하게 쳐 드리리다.");
  hall(-46, -10, 8, 6, 3.4, null, null, O);
  hall(32, -10, 11, 7, 3.8, "독침 대장간", "smithy", O);
  owner("nanman_smith", "남만 대장장이", 32, -10, 7, "commoner", "smith", O,
    "독침 벼리기와 갑옷 수선은 내가 하오. 값은 신용 따라 다르오.");
  hall(46, -10, 9, 6, 3.6, "독초 창고", "warehouse", O);
  hall(-16, 12, 8, 6, 3.4, null, null, O);
  hall(16, 12, 8, 6, 3.4, null, null, O);
  elements.push({ kind: "chest", x: -24, z: -10, zone: O });
  // 기존 템플릿 NPC: 남만 전사 (연무장)
  npc("nanman_warrior", "남만 전사", 8, -2, "martial", "martial", O,
    "밀림에서는 독을 조심하라. 신용만 지키면 거래는 환영이오.",
    { wanderRadius: 1.2 });
  npc("nanman_arena_warrior", "연무장 전사", -8, -2, "martial", "martial", O,
    "수련이라면 마당 연무장부터요. 고독 비술은 제단 안쪽에서만 다루오.",
    { wanderRadius: 2.5 });
  npc("nanman_outer_patrol", "순찰 전사", 18, 4, "martial", "patrol", O,
    "고상가옥 마당을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[18, 4], [18, -14], [-18, -14], [-18, 4]], speed: 1.7 });
  npc("nanman_warrior1", "남만 전사", -24, 14, "martial", "martial", O,
    "신입 손님은 장터 의뢰와 마당 의뢰로 신용부터 쌓으시오.",
    { wanderRadius: 3 });
  npc("nanman_warrior2", "남만 전사", 24, -14, "martial", "martial", O,
    "약초는 건조장에서, 독침은 대장간에서 다루오.",
    { wanderRadius: 3 });
  npc("nanman_drinker1", "술꾼 전사", -14, 16.5, "martial", "martial", O,
    "헤헤, 과실주가 도오. 한 잔 하시겠소?", { wanderRadius: 2 });
  npc("nanman_drinker2", "술꾼 전사", -8, 16.5, "martial", "martial", O,
    "어젯밤 제단에서 북소리가 났지요. 더는 공짜 소식이 아니오.",
    { wanderRadius: 2 });

  // ---------- 제단 안쪽 (소속원만): 제단·고독방·주술방 ----------
  const C = "core";
  npc("nanman_inner_guard", "내문지기", 3.4, -15.5, "martial", "guard", P,
    "내문 안쪽은 우리 사람만 들어가오. 손님은 고상가옥으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -34, 15, 8, 4.6, "남만 제단", "shrine", C);
  owner("nanman_shrine", "사당지기", 0, -34, 8, "martial", "shrine_keeper", C,
    "제단에서는 조상께 예를 올리오. 외지인은 내문 밖에서 기다리시오.");
  hall(-28, -34, 11, 7, 4, "고독방", "blackmarket", C);
  owner("nanman_godok", "고독방지기", -28, -34, 7, "martial", "merchant", C,
    "묻지 말고, 값만 치르시오. 고독은 우리 사람에게만 다루오.");
  hall(28, -34, 11, 7, 4, "주술방", "book", C);
  owner("nanman_shaman", "주술사", 28, -34, 7, "martial", "clerk", C,
    "주술 비전은 제단 안쪽 사람만 열람할 수 있소.");
  hall(-14, -34, 8, 6, 3.6, "종독 창고", "warehouse", C);
  hall(14, -34, 8, 6, 3.6, "족장 거처", "house", C);
  hall(-44, -34, 8, 6, 3.4, null, null, C);
  hall(44, -34, 8, 6, 3.4, null, null, C);
  hall(-20, -52, 11, 7, 4, "장로 거처", "house", C);
  owner("nanman_elder_house", "장로 시종", -20, -52, 7, "commoner", "clerk", C,
    "장로님은 제단 안쪽 일을 논하시오. 손님은 마당까지요.");
  hall(20, -52, 11, 7, 4, "전사 고상가옥", "house", C);
  hall(0, -52, 12, 7, 4.2, "조상 사당", "shrine", C);
  owner("nanman_ancestor", "사당지기", 0, -52, 7, "martial", "shrine_keeper", C,
    "조상께 올리는 제사는 이 사당에서 지내오. 배신하면 밀림이 기억하오.");
  hall(-40, -52, 8, 6, 3.4, null, null, C);
  hall(40, -52, 8, 6, 3.4, null, null, C);
  npc("nanman_chief", "남만 족장", 0, -26, "martial", "chief", C,
    "밀림은 우리 땅이오. 신용은 목숨보다 무겁소.",
    { wanderRadius: 0.8 });
  npc("nanman_elder", "남만 장로", -20, -26, "martial", "martial", C,
    "젊은 전사는 귀를 열고 입을 닫는 법부터 익히게.",
    { wanderRadius: 0.8 });
  npc("nanman_heir", "족장 후계자", 20, -26, "martial", "martial", C,
    "중원 상단과의 거래는 장터에서 끝내오. 안쪽은 열지 않소.",
    { wanderRadius: 0.8 });
  npc("nanman_core_warrior1", "남만 전사", -12, -44, "martial", "martial", C,
    "제단 안쪽은 조용히 독초를 정리하는 곳이오.",
    { wanderRadius: 2.5 });
  npc("nanman_core_warrior2", "남만 전사", 12, -44, "martial", "martial", C,
    "고독 비술은 고독방지기만 다루오. 손님은 마당 약방까지요.",
    { wanderRadius: 2.5 });

  // ---------- 소품: 나무·대나무·등롱·깃발·약초 ----------
  for (const [x, z] of [[-52, 40], [52, 56], [-52, 12], [52, 12],
      [-52, -28], [52, -28], [-36, -60], [36, -60]])
    props.push({ kind: "tree", x, z, color: LEAF });
  for (const [x, z] of [[-50, 30], [50, 30], [-50, -8], [50, -8],
      [-30, 64], [30, 64]])
    props.push({ kind: "bamboo", x, z, color: 0x4a9a4a });
  // 등롱 색으로 구역을 읽는다: 장터 따뜻한 등 → 길목 청록 등 →
  // 마당 호박빛 등 → 안쪽 보랏빛 고독 등
  for (const [x, z, color] of [
      [-8, 52, 0xe8a83d], [8, 52, 0xe8a83d],
      [-8, 44, 0xe8a83d], [8, 44, 0xe8a83d],
      [-5, 20, 0x3dd9a8], [5, 20, 0x3dd9a8],
      [-14, 4, 0xe86a3a], [14, 4, 0xe86a3a],
      [-14, -14, 0xe86a3a], [14, -14, 0xe86a3a],
      [-10, -26, 0xb46ae8], [10, -26, 0xb46ae8],
      [-10, -44, 0xb46ae8], [10, -44, 0xb46ae8]])
    props.push({ kind: "lantern", x, z, baseY: 0, color });
  // 짙은 초록 깃발: 길목과 제단 앞의 남만 기
  for (const [x, z, color] of [[-7, 19, 0x2a4a30], [7, 19, 0x2a4a30],
      [-10, -31, 0x1e3a24], [10, -31, 0x1e3a24]])
    props.push({ kind: "banner", x, z, baseY: 0, color });
  for (const [x, z] of [[-18, 30], [18, 32], [-24, 2], [24, -6], [-36, -44]])
    props.push({ kind: "herb", x, z, baseY: 0, color: 0x3a8a4a });
  for (const [x, z, s] of [[-18, 38, 1], [18, 40, 0.9], [36, -44, 0.9]])
    props.push({ kind: "rock", x, z, baseY: 0, scale: s, color: 0x5e6a5a });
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
    id: "nanman",
    bounds: { minX: -56, maxX: 56, minZ: -66, maxZ: 66 },
    ground: { w: 160, d: 180, color: 0x3e6a3a, x: 0, z: 0 },
    palette: { wall: PAL.outer[0], roof: PAL.outer[1], leaf: LEAF,
      rock: 0x5e6a5a },
    zones: [
      { id: "path", name: "덩굴 길목", kind: "sect_path",
        minX: -56, maxX: 56, minZ: 18, maxZ: 34,
        desc: "목책과 덩굴 길목. 문지기에게 용무를 밝히고 허락을 받는 길목. 누구나 오간다." },
      { id: "core", name: "제단 안쪽", kind: "sect_core",
        minX: -56, maxX: 56, minZ: -66, maxZ: -18,
        desc: "제단·고독방·주술방·족장 거처. 남만 사람만 들어간다." },
      { id: "outer", name: "고상가옥 마당", kind: "sect_outer",
        minX: -56, maxX: 56, minZ: -18, maxZ: 18,
        desc: "손님 고상가옥·고독약방·독침 대장간·연무장. 허락받은 손님까지." },
      { id: "village", name: "밀림 장터", kind: "sect_village",
        minX: -56, maxX: 56, minZ: 34, maxZ: 66,
        desc: "중원 상단과 맞닿은 교역 장터. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 53, w: 100, d: 7, color: 0x8a7a5a },
      { x: 0, z: 26, w: 7, d: 80, color: 0x7e6e50 },
      { x: 0, z: 4, w: 84, d: 6, color: 0x74644a },
      { x: 0, z: -26, w: 84, d: 6, color: 0x6a5c44 },
      { x: 0, z: -44, w: 84, d: 6, color: 0x6a5c44 },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 62 },
    exits: [{ x: 0, z: 66, label: "밀림 길" }],
    spawnPoints: { start: { x: 0, z: 62 } },
  };

  // ---------- 생성 시점 정합 검사 ----------
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`nanman: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  for (const h of halls) {
    if (h.sign && !h.facility) throw new Error(`nanman: 열린 건물 facility 없음 ${h.sign}`);
    if (!h.sign && h.facility) throw new Error(`nanman: 닫힌 건물에 facility ${h.x},${h.z}`);
    // 구역 등급 이름표 금지: 간판은 시설 이름으로만 읽혀야 한다
    if (h.sign && /구역|세외|정파|사파/.test(h.sign))
      throw new Error(`nanman: 간판에 구역 이름표 ${h.sign}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`nanman: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  for (const n of npcs)
    if (n.zone && !zoneIds.has(n.zone))
      throw new Error(`nanman: npc ${n.id} 구역 없음 ${n.zone}`);
  for (const e of elements)
    if (e.zone && !zoneIds.has(e.zone))
      throw new Error(`nanman: element ${e.kind} 구역 없음 ${e.zone}`);
  // 기존 템플릿 NPC 3명은 이름 그대로 스폰한다
  for (const name of ["남만 전사", "고독 술사", "길잡이"])
    if (!npcs.some((n) => n.name === name))
      throw new Error(`nanman: 기존 NPC ${name} 없음`);
  if (npcs.filter((n) => n.job === "guard").length < 3)
    throw new Error("nanman: 문지기(guard)가 부족하다");
  for (const n of npcs) for (const h of halls) {
    if (h.sign) continue;
    if (Math.abs(n.x - h.x) < h.w / 2 && Math.abs(n.z - h.z) < h.d / 2)
      throw new Error(`nanman: npc ${n.id}가 닫힌 건물 안에 있다`);
  }
  return scaleLayout(layout, 1.4, 1.15);
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
const layout = buildNanman();
const idx = data.layouts.findIndex((l) => l.id === "nanman");
if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
const halls = layout.elements.filter((e) => e.kind === "hall");
console.log(`nanman: bounds 156.8x184.8, 건물 ${halls.length}채` +
  `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
  `구역 ${layout.zones.length}`);
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
