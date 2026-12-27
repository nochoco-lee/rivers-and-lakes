// 문파 거점 레이아웃 생성기 (2026-12-27, spec-review 19번).
// 사용자 지시: 낙양·개봉처럼 화산파·무당파 같은 문파 거점도 커져야 하고,
// 화산파 아래 마을도 있어 초보 시절에는 거점 안에서만 퀘스트·성장할 수
// 있어야 한다. 다른 문파 내부에는 같은 정파라도 허락 없이 못 들어간다.
//
// 패턴 (8개 산악 정파 문파 공통, 문파별 이름·팔레트·특색만 다름):
//   산 아래 마을(sect_village, 공개: 객잔·약방·잡화·대장간·서점·포목·주루·
//   찻집·역참·주민) → 산길(sect_path, 공개) → 산문(문지기 허락) →
//   외곽(sect_outer, 허락받은 손님까지: 객전·연무장·외문 숙소·식당·사문
//   약방·대장간) → 내문 → 핵심(sect_core, 소속원만: 본전·장서각·계율당·
//   제자 숙소·장로 거처).
// 출입 판정은 src/core/sect-access.ts, 설계 docs/sect-hub-access.md.
// 사용: node tools/gen-sects.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";

const SECTS = [
  { id: "shaolin", name: "소림사", short: "소림", village: "등봉촌", disciple: "무승",
    mainHall: "소림사 대웅보전", library: "장경각", sideHall: "달마당",
    inn: "숭산객잔", palette: [0xb8a888, 0x8a6a3a, 0x6a8a4a], rock: 0x8a8578,
    ground: 0x74985a, line: "아미타불. 산문에서는 예를 갖추시오." },
  { id: "wudang", name: "무당파", short: "무당", village: "균현촌", disciple: "도사",
    mainHall: "무당파 자소궁", library: "장서각", sideHall: "태극전",
    inn: "무당객잔", palette: [0xd8dcc8, 0x4a6a6a, 0x4e7a5a], rock: 0x7d8a86,
    ground: 0x6f9a5e, line: "도는 물과 같아 다투지 않으나, 검은 막을 줄 알아야 하오." },
  { id: "huashan", name: "화산파", short: "화산", village: "화음촌", disciple: "제자",
    mainHall: "화산파 본전", library: "장서각", sideHall: "매화당",
    inn: "화음객잔", palette: [0xe0d8c8, 0x5a6a7a, 0x5a7a4a], rock: 0x8a8a90,
    ground: 0x6f9a52, line: "화산의 검은 험한 산길처럼 곧고 날카롭소." },
  { id: "emei", name: "아미파", short: "아미", village: "아미촌", disciple: "제자",
    mainHall: "아미파 보현전", library: "장경각", sideHall: "약왕당",
    inn: "아미객잔", palette: [0xdcc8d8, 0x6a5a7a, 0x4e8a6a], rock: 0x8d8496,
    ground: 0x5f9a5c, line: "아미의 검은 구름을 가릅니다." },
  { id: "kunlun", name: "곤륜파", short: "곤륜", village: "곤륜촌", disciple: "제자",
    mainHall: "곤륜파 본전", library: "장서각", sideHall: "설산당",
    inn: "곤륜객잔", palette: [0xe8ecf0, 0x5a7a9a, 0x9ab8c8], rock: 0x9aa4ae,
    ground: 0xaebfae, snow: true, line: "서쪽 바람은 차고, 마교의 그림자는 가깝소." },
  { id: "kongtong", name: "공동파", short: "공동", village: "공동촌", disciple: "도사",
    mainHall: "공동파 본전", library: "장서각", sideHall: "양생당",
    inn: "공동객잔", palette: [0xd8c8a8, 0x7a6a4a, 0x6a7a4a], rock: 0x8f8474,
    ground: 0x7a9a58, line: "공동의 권법은 산의 기운을 빌리오." },
  { id: "qingcheng", name: "청성파", short: "청성", village: "청성촌", disciple: "제자",
    mainHall: "청성파 본전", library: "장서각", sideHall: "송풍당",
    inn: "청성객잔", palette: [0xcfe0c8, 0x4a7a5a, 0x3e7a44], rock: 0x7e8f80,
    ground: 0x5e9a52, line: "청성의 검은 소나무처럼 푸르오." },
  { id: "diancang", name: "점창파", short: "점창", village: "점창촌", disciple: "제자",
    mainHall: "점창파 본전", library: "장서각", sideHall: "어검당",
    inn: "점창객잔", palette: [0xd8d0c0, 0x6a7a8a, 0x5a8a6a], rock: 0x868e94,
    ground: 0x6a9a5a, line: "점창의 검은 구름을 찌릅니다." },
];

const OUTER_Y = 5.14, CORE_Y = 10.14;

function buildSect(cfg) {
  const [wallC, roofC, leafC] = cfg.palette;
  const elements = [], props = [], npcs = [];
  const hall = (x, z, w, d, h, baseY, sign, facility, zone, rotationY = 0) => {
    const el = { kind: "hall", x, z, w, d, h, baseY, wallColor: wallC,
      roofColor: roofC, zone };
    if (sign) { el.sign = sign; el.facility = facility; }
    if (rotationY) el.rotationY = rotationY;
    elements.push(el);
    return el;
  };
  const npc = (id, name, x, z, y, role, job, zone, line, extra = {}) => {
    npcs.push({ id: `${cfg.id}_${id}`, name, x, z, y, role, job, zone, line,
      color: role === "martial" ? 0xd8d2c4 : role === "beggar" ? 0x6a6a6a : 0x9a7a4a,
      ...extra });
  };
  // 실내 주인: 카운터 뒤 (문 반대쪽 벽에서 약 0.6m 안쪽)
  const owner = (id, name, bx, bz, bd, baseY, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), baseY, role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // ---------- 지형: 테라스 2단 + 산길/비탈 ----------
  elements.push(
    { kind: "terrace", x: 0, z: -12, w: 104, d: 40, h: 5, color: cfg.rock },
    { kind: "terrace", x: 0, z: -61, w: 96, d: 26, h: 10, color: cfg.rock },
    // 마을→외곽 산길 (z 8..50, 높이 5.14→0) + 거친 비탈
    { kind: "ramp", surface: "rough", x: 0, z: 29, w: 72, d: 42, axis: "z",
      h0: OUTER_Y, h1: 0, color: cfg.rock },
    { kind: "ramp", surface: "path", x: 0, z: 29, w: 6, d: 42, axis: "z",
      h0: OUTER_Y, h1: 0 },
    // 외곽→핵심 산길 (z -48..-32, 높이 10.14→5.14)
    { kind: "ramp", surface: "rough", x: 0, z: -40, w: 80, d: 16, axis: "z",
      h0: CORE_Y, h1: OUTER_Y, color: cfg.rock },
    { kind: "ramp", surface: "path", x: 0, z: -40, w: 6, d: 16, axis: "z",
      h0: CORE_Y, h1: OUTER_Y },
  );
  // 테라스 옆면 완충 비탈 (떨어져도 미끄러져 내려온다)
  for (const [cz, d, h, halfW] of [[-12, 40, 5, 52], [-61, 26, 10, 48]]) {
    for (const side of [-1, 1]) {
      const hLow = Math.max(0, h - 7) + 0.14;
      elements.push({ kind: "ramp", surface: "slope",
        x: side * (halfW + 6), z: cz, w: 12, d, axis: "x",
        h0: side < 0 ? hLow : h + 0.14, h1: side < 0 ? h + 0.14 : hLow,
        color: cfg.rock });
    }
  }
  // 경계 담장: 산문 양옆(외곽 남쪽)과 내문 양옆. 뛰어넘으면 무단 진입 판정.
  for (const [x, w] of [[-28, 48], [28, 48]])
    elements.push({ kind: "fence", x, z: 8, w, d: 0.35, h: 1.1, baseY: OUTER_Y });
  for (const [x, w] of [[-24, 40], [24, 40]])
    elements.push({ kind: "fence", x, z: -32, w, d: 0.35, h: 1.1, baseY: OUTER_Y });
  elements.push(
    { kind: "gate", x: 0, z: 10, baseY: 4.9, sign: cfg.name },
    { kind: "gate", x: 0, z: -34, baseY: 5.77, sign: "내문" },
    { kind: "arena", x: 0, z: -18, w: 26, d: 11, baseY: OUTER_Y },
    { kind: "arena", x: 34, z: 1, w: 14, d: 8, baseY: OUTER_Y },
    { kind: "signpost", x: 3, z: 80 },
  );

  // ---------- 산 아래 마을 (공개): 초보 성장 거점 ----------
  const V = "village";
  hall(-16, 58, 13, 8, 4, 0, cfg.inn, "inn", V);
  owner("innkeeper", "객잔 주인", -16, 58, 8, 0, "commoner", "innkeeper", V,
    `어서 오시오. ${cfg.village}에서 ${cfg.short} 산문까지는 산길 한참이오.`);
  npc("waiter", "점소이", -13, 60, 0, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 산 위 소식도 들려드리지요.", { wanderRadius: 1.2 });
  hall(16, 58, 10, 7, 3.6, 0, `${cfg.village} 약방`, "pharmacy", V);
  owner("pharmacist", "약방 주인", 16, 58, 7, 0, "commoner", "pharmacist", V,
    "산에서 다쳐 내려오는 제자들이 많아 약이 늘 부족하오.");
  hall(-34, 58, 10, 7, 3.6, 0, `${cfg.village} 서점`, "book", V);
  owner("bookseller", "서점 주인", -34, 58, 7, 0, "commoner", "merchant", V,
    "기초 무학 비급부터 강호 소설까지 있소.");
  hall(34, 58, 10, 7, 3.6, 0, `${cfg.village} 포목점`, "cloth", V);
  owner("clothier", "포목점 주인", 34, 58, 7, 0, "commoner", "merchant", V,
    "제자 도포도 여기서 맞춰 가오.");
  hall(-16, 76, 11, 7, 3.8, 0, `${cfg.village} 잡화점`, "shop", V, Math.PI);
  owner("grocer", "잡화점 주인", -16, 76, 7, 0, "commoner", "merchant", V,
    "건량이며 금창약이며, 산 오르기 전에 챙기시오.", Math.PI);
  hall(16, 76, 10, 7, 3.8, 0, `${cfg.village} 대장간`, "smithy", V, Math.PI);
  owner("smith", "대장장이", 16, 76, 7, 0, "commoner", "smith", V,
    `${cfg.short} 제자들 검도 내가 벼리오.`, Math.PI);
  hall(-34, 76, 11, 7, 3.8, 0, `${cfg.village} 주루`, "restaurant", V, Math.PI);
  owner("restaurant", "주루 주인", -34, 76, 7, 0, "commoner", "restaurant_host", V,
    "하산한 제자들이 한잔하는 곳이오.", Math.PI);
  hall(34, 76, 10, 7, 3.6, 0, `${cfg.village} 찻집`, "tea", V, Math.PI);
  owner("tea", "찻집 주인", 34, 76, 7, 0, "commoner", "tea_host", V,
    "산바람 맞고 내려오면 따뜻한 차가 제일이오.", Math.PI);
  hall(48, 58, 9, 6, 3.4, 0, `${cfg.village} 역참`, "station", V);
  owner("station", "역참지기", 48, 58, 6, 0, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오.");
  // 이름 없는 민가·창고 (닫힌 문)
  for (const [x, z] of [[-48, 58], [-48, 76], [48, 76], [-52, 67], [54, 67]])
    hall(x, z, 8, 6, 3.2, 0, null, null, V);
  for (const [x, z, sign] of [[-7, 63, "떡 노점"], [7, 63, "과일 노점"],
      [-7, 70, "약초 노점"], [24, 70, "잡화 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V });
  elements.push({ kind: "table", x: -12, z: 63 }, { kind: "table", x: -20, z: 63 },
    { kind: "chest", x: -21, z: 56 });
  npc("beggar", "개방 거지", -5, 64, 0, "beggar", "beggar", V,
    `한 푼만 주시오… ${cfg.short} 산문 소식은 개방이 다 압니다.`,
    { wanderRadius: 2.5 });
  const residentLines = [
    `${cfg.name} 덕에 이 마을이 먹고사오.`, "산길은 비 오면 미끄러우니 조심하시오.",
    "제자들이 아침마다 연무장에서 검을 휘두르는 소리가 들리오.",
    "손님이면 산문지기에게 용무를 밝히고 허락을 받으시오.",
    "약초는 산자락에서 캐오. 객잔에서 의뢰도 받는다오.",
    "초보 무인들은 마을에서 의뢰하며 크는 게 순서요.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 69 : 64;
    npc(`resident${i + 1}`, `${cfg.village} 주민`, x, z, 0, "commoner", "resident",
      V, line, { wanderRadius: 3,
        route: i < 2 ? [[x, 64], [x > 0 ? 8 : -8, 64], [x > 0 ? 8 : -8, 69], [x, 69]]
          : undefined });
  });
  npc("traveler1", "강호 여행객", 4, 72, 0, "commoner", "traveler", V,
    `${cfg.name}에 구경 가려는데 산문 허락을 받아야 한다더군.`,
    { wanderRadius: 3 });
  npc("porter1", "짐꾼", 3, 60, 0, "commoner", "porter", V,
    "산 위 제자 식당까지 쌀을 져 나르는 길이오.",
    { route: [[3, 62], [3, 30], [3, 12], [3, -2], [3, 30]], speed: 1.6 });

  // ---------- 외곽·객전 (허락받은 손님까지) ----------
  const O = "outer";
  // 산문지기 2명: 허락 절차의 창구. npc1은 기존 접선 창구 호환 id를 쓴다.
  npc("guard1", "산문지기", -3.4, 12.5, 4.65, "martial", "guard", "path",
    "멈추시오. 산문 안은 허락 없이 들어갈 수 없소. 용무를 밝히시오.",
    { wanderRadius: 0.8 });
  npc("guard2", "산문지기", 3.4, 12.5, 4.65, "martial", "guard", "path",
    "같은 정파라도 절차는 같소. 허락을 받으면 객전까지 드시오.",
    { wanderRadius: 0.8 });
  hall(-32, -24, 12, 8, 4.2, OUTER_Y, "객전", "house", O);
  owner("host", "지객 제자", -32, -24, 8, OUTER_Y, "martial", "martial", O,
    "손님은 객전에서 쉬시오. 핵심 구역은 본문 제자만 들어가오.");
  hall(32, -24, 11, 8, 4, OUTER_Y, "제자 식당", "restaurant", O);
  owner("cook", "제자 식당지기", 32, -24, 8, OUTER_Y, "commoner", "waiter", O,
    "제자 식사는 여기서 하오. 손님도 허락이 있으면 드시오.");
  hall(-32, -6, 12, 7, 3.8, OUTER_Y, "외문제자 숙소", "house", O);
  hall(32, -8, 10, 7, 3.8, OUTER_Y, "사문 약방", "pharmacy", O);
  owner("sect_pharmacist", "약방 제자", 32, -8, 7, OUTER_Y, "commoner",
    "pharmacist", O, "수련하다 다친 제자들이 오는 곳이오.");
  hall(-44, -14, 9, 6, 3.5, OUTER_Y, "사문 대장간", "smithy", O);
  owner("sect_smith", "대장간 제자", -44, -14, 6, OUTER_Y, "commoner", "smith", O,
    "본문 검을 벼리는 곳이오.");
  hall(44, -14, 9, 6, 3.5, OUTER_Y, "창고", "warehouse", O);
  hall(-44, 2, 9, 6, 3.4, OUTER_Y, null, null, O);
  hall(16, -28, 10, 6, 3.6, OUTER_Y, cfg.sideHall, "house", O);
  // 연무장 제자들 (비무·전수·의뢰 접선). npc1 = 기존 접선 창구 id 호환.
  npcs.push({ id: `${cfg.id}_npc1`, name: `연무장 사형`, x: -4, z: -18,
    y: OUTER_Y, role: "martial", job: "martial", zone: O,
    line: cfg.line, color: 0xd8d2c4, wanderRadius: 2.5 });
  npc("disciple2", `${cfg.short} ${cfg.disciple}`, 5, -20, OUTER_Y, "martial",
    "martial", O, "비무라면 받아주겠소. 연무장에서는 예를 갖추시오.",
    { wanderRadius: 3 });
  npc("disciple3", `${cfg.short} ${cfg.disciple}`, 8, -15, OUTER_Y, "martial",
    "martial", O, "외문제자는 여기서 수련하고 의뢰로 공헌을 쌓소.",
    { route: [[8, -15], [8, -24], [-8, -24], [-8, -15]], speed: 1.4 });
  npc("disciple4", `${cfg.short} ${cfg.disciple}`, -14, -4, OUTER_Y, "martial",
    "martial", O, "산 아래 마을 의뢰부터 차근차근 하시오.",
    { wanderRadius: 3 });
  npc("patrol1", "순찰 제자", 14, 4, OUTER_Y, "martial", "patrol", O,
    "외곽을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[14, 4], [14, -28], [-14, -28], [-14, 4]], speed: 1.7 });
  npc("porter2", "행자", -20, -12, OUTER_Y, "commoner", "porter", O,
    "물을 길어 오르는 길입니다.", { wanderRadius: 3 });

  // ---------- 핵심 구역 (소속원만) ----------
  const C = "core";
  npc("inner_guard", "내문지기", 3.4, -36, 6.4, "martial", "guard", "path",
    "내문 안쪽은 본문 제자만 들어가오. 손님은 객전으로 돌아가시오.",
    { wanderRadius: 0.8 });
  hall(0, -68, 17, 8, 5, CORE_Y, cfg.mainHall, "office", C);
  owner("chief_disciple", "수제자", 0, -68, 8, CORE_Y, "martial", "martial", C,
    "본전에서는 문파의 큰일을 논하오.");
  hall(-30, -64, 11, 7, 4.2, CORE_Y, cfg.library, "book", C);
  owner("librarian", "장서각지기", -30, -64, 7, CORE_Y, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hall(30, -64, 11, 7, 4.2, CORE_Y, "계율당", "office", C);
  owner("discipline", "계율원 제자", 30, -64, 7, CORE_Y, "martial", "martial", C,
    "문파 규율을 어기면 파문까지 각오하시오.");
  hall(-30, -53, 12, 7, 3.8, CORE_Y, "제자 숙소", "house", C);
  hall(30, -53, 11, 7, 4, CORE_Y, "장로 거처", "house", C);
  owner("elder", `${cfg.short} 장로`, 30, -53, 7, CORE_Y, "martial", "martial", C,
    "젊은 무인은 기초를 다지는 데 시간을 아끼지 마라.");
  hall(0, -54, 10, 6, 3.8, CORE_Y, "비급각", "warehouse", C);
  hall(-14, -54, 8, 6, 3.4, CORE_Y, null, null, C);
  hall(14, -54, 8, 6, 3.4, CORE_Y, null, null, C);
  npc("core_disciple1", `${cfg.short} ${cfg.disciple}`, -8, -58, CORE_Y, "martial",
    "martial", C, "핵심 구역은 조용히 수련하는 곳이오.", { wanderRadius: 2.5 });
  npc("core_disciple2", `${cfg.short} ${cfg.disciple}`, 9, -59, CORE_Y, "martial",
    "martial", C, "장서각 비급은 지위가 올라야 볼 수 있소.", { wanderRadius: 2.5 });

  // ---------- 소품: 봉우리·나무·등롱·약초 ----------
  for (const [x, z, s] of [[-58, -70, 10], [58, -66, 11], [-60, -30, 8],
      [60, -24, 9], [-58, 18, 7], [58, 24, 6], [0, -80, 9]])
    elements.push({ kind: "peak", x, z, scale: s, color: cfg.rock });
  const treeKind = cfg.snow ? "pine" : "tree";
  const treeSpots = [
    [-56, 56, 0], [56, 62, 0], [-24, 52, 0], [24, 52, 0], [-12, 34, 2.2],
    [12, 26, 3.2], [-14, 16, 4.2], [14, 18, 3.9], [-46, -28, OUTER_Y],
    [46, -28, OUTER_Y], [-20, -30, OUTER_Y], [20, -30, OUTER_Y],
    [-42, -70, CORE_Y], [42, -70, CORE_Y], [-18, -70, CORE_Y], [18, -70, CORE_Y],
    [-56, -52, 2], [56, -48, 2],
  ];
  for (const [x, z, y] of treeSpots)
    props.push({ kind: treeKind, x, z, baseY: y, color: leafC, snow: !!cfg.snow });
  for (const [x, z, y] of [[-5, 12, 4.9], [5, 12, 4.9], [-5, -34, 5.77],
      [5, -34, 5.77], [-8, 64, 0], [8, 64, 0], [-14, -12, OUTER_Y],
      [14, -12, OUTER_Y], [0, -60, CORE_Y]])
    props.push({ kind: "lantern", x, z, baseY: y });
  for (const [x, z, y, s] of [[-18, 40, 1.2, 1.2], [18, 36, 1.7, 1],
      [-24, -2, OUTER_Y, 0.9], [24, -18, OUTER_Y, 1.1], [-36, -58, CORE_Y, 1]])
    props.push({ kind: "rock", x, z, baseY: y, scale: s, color: cfg.rock });
  props.push(
    { kind: "well", x: -26, z: 67 }, { kind: "cart", x: 10, z: 74 },
    { kind: "jar", x: -10, z: 56 }, { kind: "jar", x: 12, z: 56 },
    { kind: "crate", x: 42, z: -10, baseY: OUTER_Y },
    { kind: "banner", x: -6, z: 8, baseY: OUTER_Y, color: roofC },
    { kind: "banner", x: 6, z: 8, baseY: OUTER_Y, color: roofC },
    { kind: "herb", x: -16, z: 44, tag: "herb", label: "산약초" },
    { kind: "herb", x: 18, z: 48, tag: "herb", label: "산약초" },
    { kind: "herb", x: -22, z: 22, baseY: 3.4, tag: "herb", label: "산약초" },
  );

  const layout = {
    id: cfg.id,
    bounds: { minX: -64, maxX: 64, minZ: -82, maxZ: 84 },
    ground: { w: 176, d: 214, color: cfg.ground, x: 0, z: 1 },
    palette: { wall: wallC, roof: roofC, leaf: leafC, rock: cfg.rock },
    zones: [
      { id: "core", name: "핵심 전각", kind: "sect_core",
        minX: -48, maxX: 48, minZ: -74, maxZ: -48,
        desc: "본전·장서각·제자 숙소. 소속 문파원만 들어간다." },
      { id: "outer", name: "외곽·객전", kind: "sect_outer",
        minX: -52, maxX: 52, minZ: -32, maxZ: 8,
        desc: "객전·연무장·외문 숙소. 산문 허락을 받은 손님까지." },
      { id: "path", name: "산길·산문", kind: "sect_path",
        minX: -24, maxX: 24, minZ: 8, maxZ: 50,
        desc: "산 아래 마을에서 산문으로 오르는 길. 누구나 오간다." },
      { id: "village", name: cfg.village, kind: "sect_village",
        minX: -64, maxX: 64, minZ: 50, maxZ: 84,
        desc: "산 아래 마을. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 66, w: 112, d: 7, color: 0xcbb98a },
      { x: 0, z: 67, w: 7, d: 34, color: 0xc4b088 },
      { x: 0, z: -12, w: 92, d: 8, color: 0xcbb98a, y: OUTER_Y },
      { x: 0, z: -58, w: 84, d: 7, color: 0xcbb98a, y: CORE_Y },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 80 },
    exits: [{ x: 0, z: 84, label: "산 아래 길" }],
    spawnPoints: { start: { x: 0, z: 2 } },
  };

  // 건물 겹침 검사 (생성 시점에 명시적으로 실패시킨다)
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.baseY - b.baseY) > 0.5) continue;
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`${cfg.id}: 건물 겹침 ${a.sign || "?"} / ${b.sign || "?"}`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`${cfg.id}: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
for (const cfg of SECTS) {
  const layout = buildSect(cfg);
  const idx = data.layouts.findIndex((l) => l.id === cfg.id);
  if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
  const halls = layout.elements.filter((e) => e.kind === "hall");
  console.log(`${cfg.id}: bounds 128x166, 건물 ${halls.length}채` +
    `(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명, ` +
    `구역 ${layout.zones.length}`);
}
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
