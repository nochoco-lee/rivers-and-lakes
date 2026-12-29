// 8대 정파 문파 거점 레이아웃 생성기 (2026-12-29 전면 재설계).
// 모든 문파가 똑같은 3단 수직 테라스 구조를 쓰지 않도록 8가지 완전히 다른 건축 원형을 적용:
//   - shaolin:   평지 대칭 가람(1단 대사찰 + 낮은 후면 달마언덕)
//   - wudang:    중앙에서 동/서로 뻗는 십자형 도관 (x축 횡단 경사로!)
//   - huashan:   초협곡 수직 3단 절벽 등반 (0→5→10→14m)
//   - emei:      중앙 연못(canal)을 감싸는 U자형 정원 사찰
//   - kunlun:    외성벽·내성벽이 있는 설산 분지 요새(빙성)
//   - kongtong:  서→동 90도 회전 계단식 권법 산채 (x축 등반!)
//   - qingcheng: 거대 테라스 없는 평지 숲속 은둔 도관
//   - diancang:  남쪽 이해(호수) + 계곡을 사이에 둔 쌍봉(동봉 검각 / 서봉 서각)
// 사용: node tools/gen-sects.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-29 Phase 3): 소림사는 최종 미터 좌표의 전면 재설계판을 tools/gen-shaolin.py 가
// 따로 만든다. 이 스크립트를 다시 돌린 뒤에는 python3 tools/gen-shaolin.py 를 이어서 실행할 것.
// 주의(2026-12-29 Phase 3-2): 나머지 정파 7곳(huashan·wudang·emei·kunlun·kongtong·qingcheng·diancang)
// 도 최종 미터 좌표의 전면 재설계판을 tools/gen-orthodox-sects.py 가 따로 만든다.
// 이 스크립트를 다시 돌리면 그 7곳이 옛 좌표가 되므로, 뒤이어
// python3 tools/gen-shaolin.py && python3 tools/gen-orthodox-sects.py && node tools/embed-hub-layouts.mjs
// 를 실행할 것.
import { readFileSync, writeFileSync } from "node:fs";

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));

function mk(id, bounds, ground, palette, zoneNames) {
  const elements = [], props = [], npcs = [], roads = [];
  const [wallC, roofC, leafC, rockC] = palette;
  const hall = (x, z, w, d, h, baseY, sign, facility, zone, rot = 0) => {
    const el = { kind: "hall", x, z, w, d, h, baseY, wallColor: wallC, roofColor: roofC, zone };
    if (sign) { el.sign = sign; el.facility = facility; }
    if (rot) el.rotationY = rot;
    elements.push(el);
    return el;
  };
  const npc = (suffix, name, x, z, y, role, job, zone, line, extra = {}) => {
    npcs.push({
      id: `${id}_${suffix}`, name, x, z, y, role, job, zone, line,
      color: role === "martial" ? 0xd8d2c4 : role === "beggar" ? 0x6a6a6a : 0x9a7a4a,
      ...extra,
    });
  };
  const owner = (suffix, name, bx, bz, bd, baseY, role, job, zone, line, rot = 0) => {
    const off = Math.max(1.2, bd / 2 - 0.9);
    npc(suffix, name, bx, bz + (rot === Math.PI ? off : -off), baseY, role, job, zone, line, { wanderRadius: 0.4 });
  };
  const villageAt = (cx, cz, N, villageName, shortName, rotSouth = false) => {
    const V = "village";
    const s = rotSouth ? -1 : 1;
    hall(cx - 16, cz - 7 * s, 13, 8, 4, 0, N.inn, "inn", V);
    owner("innkeeper", `${N.inn} 주인`, cx - 16, cz - 7 * s, 8, 0, "commoner", "innkeeper", V,
      `어서 오시오. ${villageName}에서 ${shortName}으로 가는 길이오.`);
    npc("waiter", "점소이", cx - 13, cz - 5 * s, 0, "commoner", "waiter", V, "무엇을 드시겠습니까?", { wanderRadius: 1.2 });
    hall(cx + 16, cz - 7 * s, 10, 7, 3.6, 0, N.pharm, "pharmacy", V);
    owner("pharmacist", `${N.pharm} 주인`, cx + 16, cz - 7 * s, 7, 0, "commoner", "pharmacist", V, "약재가 늘 부족하오.");
    hall(cx - 34, cz - 7 * s, 10, 7, 3.6, 0, N.book, "book", V);
    owner("bookseller", `${N.book} 주인`, cx - 34, cz - 7 * s, 7, 0, "commoner", "merchant", V, "무학 서적과 소설이 있소.");
    hall(cx + 34, cz - 7 * s, 10, 7, 3.6, 0, N.cloth, "cloth", V);
    owner("clothier", `${N.cloth} 주인`, cx + 34, cz - 7 * s, 7, 0, "commoner", "merchant", V, "도포도 맞춰 가오.");
    hall(cx - 16, cz + 9 * s, 11, 7, 3.8, 0, N.shop, "shop", V, Math.PI);
    owner("grocer", `${N.shop} 주인`, cx - 16, cz + 9 * s, 7, 0, "commoner", "merchant", V, "건량이며 금창약이며 다 있소.", Math.PI);
    hall(cx + 16, cz + 9 * s, 10, 7, 3.8, 0, N.smith, "smithy", V, Math.PI);
    owner("smith", "대장장이", cx + 16, cz + 9 * s, 7, 0, "commoner", "smith", V, `${shortName} 병기도 내가 벼리오.`, Math.PI);
    hall(cx - 34, cz + 9 * s, 11, 7, 3.8, 0, N.rest, "restaurant", V, Math.PI);
    owner("restaurant", `${N.rest} 주인`, cx - 34, cz + 9 * s, 7, 0, "commoner", "restaurant_host", V, "하산한 제자들이 즐겨 찾소.", Math.PI);
    hall(cx + 34, cz + 9 * s, 10, 7, 3.6, 0, N.tea, "tea", V, Math.PI);
    owner("tea", `${N.tea} 주인`, cx + 34, cz + 9 * s, 7, 0, "commoner", "tea_host", V, "따뜻한 차 한 잔 하시오.", Math.PI);
    hall(cx + 48, cz - 7 * s, 9, 6, 3.4, 0, N.station, "station", V);
    owner("station", `${N.station}지기`, cx + 48, cz - 7 * s, 6, 0, "commoner", "station_keeper", V, "말은 역참 표지에서 빌리시오.");
    for (const [dx, dz] of [[-48, -7], [-48, 9], [48, 9]])
      hall(cx + dx, cz + dz * s, 8, 6, 3.2, 0, null, null, V);
    for (const [dx, dz, sign] of [[-7, 0, "떡 노점"], [7, 0, "과일 노점"], [-7, 4, "약초 노점"]])
      elements.push({ kind: "stall", x: cx + dx, z: cz + dz, w: 2.6, d: 1.5, h: 0.9, sign, zone: V });
    elements.push({ kind: "table", x: cx - 12, z: cz - 2 * s }, { kind: "chest", x: cx - 21, z: cz - 9 * s });
    npc("beggar", "개방 거지", cx - 5, cz + 1, 0, "beggar", "beggar", V, `${shortName} 소문은 개방이 다 압니다.`, { wanderRadius: 2.5 });
    for (let i = 0; i < 5; i++)
      npc(`resident${i + 1}`, `${villageName} 주민`, cx + [-24, 24, -40, 40, 10][i], cz + (i % 2 ? 3 : -2), 0,
        "commoner", "resident", V, `${shortName} 덕에 이 마을이 번창하오.`, { wanderRadius: 3 });
    npc("traveler1", "강호 여행객", cx + 4, cz + 5, 0, "commoner", "traveler", V, `${shortName} 구경을 왔소.`, { wanderRadius: 3 });
    npc("porter1", "짐꾼", cx + 2, cz - 2, 0, "commoner", "porter", V, "짐을 나르는 길이오.", { wanderRadius: 3 });
  };
  const finalize = (zones, travelPoint, exits, startSpawn) => {
    const halls = elements.filter((e) => e.kind === "hall");
    for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
      const a = halls[i], b = halls[j];
      if (Math.abs((a.baseY || 0) - (b.baseY || 0)) > 1.2) continue;
      const aw = (a.rotationY && Math.abs(Math.sin(a.rotationY)) > 0.5 ? a.d : a.w) / 2;
      const ad = (a.rotationY && Math.abs(Math.sin(a.rotationY)) > 0.5 ? a.w : a.d) / 2;
      const bw = (b.rotationY && Math.abs(Math.sin(b.rotationY)) > 0.5 ? b.d : b.w) / 2;
      const bd = (b.rotationY && Math.abs(Math.sin(b.rotationY)) > 0.5 ? b.w : b.d) / 2;
      if (Math.abs(a.x - b.x) < aw + bw - 0.1 && Math.abs(a.z - b.z) < ad + bd - 0.1)
        throw new Error(`${id}: 건물 겹침 ${a.sign || "?"}(${a.x},${a.z}) / ${b.sign || "?"}(${b.x},${b.z})`);
    }
    const ids = new Set();
    for (const n of npcs) {
      if (ids.has(n.id)) throw new Error(`${id}: npc id 중복 ${n.id}`);
      ids.add(n.id);
    }
    return {
      id, bounds, ground, palette: { wall: wallC, roof: roofC, leaf: leafC, rock: rockC },
      zones, roads, elements, props, npcs, travelPoint, exits,
      spawnPoints: { start: startSpawn },
    };
  };
  return { elements, props, npcs, roads, hall, npc, owner, villageAt, finalize, wallC, roofC, leafC, rockC };
}

// 1. 소림사: 평지 대칭 대사찰 가람 (거대 성벽+회랑+낮은 후면 달마언덕 3.8m)
function buildShaolin() {
  const s = mk("shaolin", { minX: -72, maxX: 72, minZ: -86, maxZ: 84 },
    { w: 196, d: 218, color: 0x749456, x: 0, z: -1 },
    [0xc8b292, 0x8f4e2a, 0x5c7f42, 0x8a8274]);
  const N = {
    inn: "숭산객잔", pharm: "보리약방", book: "천축서점", cloth: "가사포목",
    shop: "등봉잡화", smith: "금강대장간", rest: "산채주루", tea: "청죽찻집", station: "등봉역참",
  };
  s.villageAt(0, 62, N, "등봉촌", "소림");
  // 사찰 외곽 담장(평지!)
  s.elements.push(
    { kind: "wall", x: -30, z: 30, w: 50, d: 1.4, h: 4, color: 0x9b8970 },
    { kind: "wall", x: 30, z: 30, w: 50, d: 1.4, h: 4, color: 0x9b8970 },
    { kind: "wall", x: -55, z: -14, w: 1.4, d: 88, h: 4, color: 0x9b8970 },
    { kind: "wall", x: 55, z: -14, w: 1.4, d: 88, h: 4, color: 0x9b8970 },
    { kind: "gate", x: 0, z: 30, sign: "소림사 산문" },
    { kind: "gate", x: 0, z: -34, sign: "소림 내문" },
    { kind: "fence", x: -28, z: -34, w: 48, d: 0.4, h: 1.2 },
    { kind: "fence", x: 28, z: -34, w: 48, d: 0.4, h: 1.2 },
    // 낮은 후면 달마언덕 (1단만!)
    { kind: "terrace", x: 0, z: -60, w: 96, d: 34, h: 3.8, color: 0x8a8274 },
    { kind: "ramp", surface: "path", x: 0, z: -39, w: 8, d: 14, axis: "z", h0: 3.94, h1: 0 },
    { kind: "ramp", surface: "rough", x: 0, z: -39, w: 68, d: 14, axis: "z", h0: 3.94, h1: 0, color: 0x8a8274 },
    // 중앙 대칭 대형 연무장 3개 (평지!)
    { kind: "arena", x: 0, z: 0, w: 30, d: 16 },
    { kind: "arena", x: -32, z: 0, w: 16, d: 12 },
    { kind: "arena", x: 32, z: 0, w: 16, d: 12 },
    { kind: "signpost", x: 3, z: 76 },
  );
  // 외곽 회랑 전각 (평지 baseY=0!)
  s.hall(-42, 18, 12, 8, 4.2, 0, "운수객당", "house", "outer");
  s.owner("host", "지객 승려", -42, 18, 8, 0, "martial", "martial", "outer", "손님은 운수객당에서 쉬시오.");
  s.hall(42, 18, 12, 8, 4.2, 0, "공양간", "restaurant", "outer");
  s.owner("cook", "공양간지기", 42, 18, 8, 0, "commoner", "waiter", "outer", "소찬을 드시오.");
  s.hall(-42, -18, 12, 8, 4.0, 0, "행자승방", "house", "outer");
  s.hall(42, -18, 12, 8, 4.0, 0, "약사전", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 승려", 42, -18, 8, 0, "commoner", "pharmacist", "outer", "다친 무승을 돌보오.");
  s.hall(-22, -22, 10, 7, 3.8, 0, "병기방", "smithy", "outer");
  s.owner("sect_smith", "병기방 승려", -22, -22, 7, 0, "commoner", "smith", "outer", "곤봉과 선장을 다루오.");
  s.hall(22, -22, 10, 7, 3.8, 0, "탑림창고", "warehouse", "outer");
  s.hall(0, -18, 14, 7, 4.5, 0, "천왕전", "office", "outer");
  s.hall(20, 18, 10, 6, 3.9, 0, "나한당", "house", "outer");
  // 후면 달마언덕 (핵심 구역 baseY=3.94)
  const CY = 3.94;
  s.hall(0, -68, 20, 10, 5.6, CY, "소림사 대웅보전", "office", "core");
  s.owner("chief_disciple", "수제자", 0, -68, 10, CY, "martial", "martial", "core", "대웅보전에서 불법을 논하오.");
  s.hall(-32, -62, 12, 8, 4.6, CY, "장경각", "book", "core");
  s.owner("librarian", "장서각지기", -32, -62, 8, CY, "commoner", "clerk", "core", "비급은 지위가 서야 보오.");
  s.hall(32, -62, 12, 8, 4.6, CY, "계율선당", "office", "core");
  s.owner("discipline", "계율원 승려", 32, -62, 8, CY, "martial", "martial", "core", "계율을 어기지 마시오.");
  s.hall(-32, -49, 12, 7, 4.0, CY, "소림승방", "house", "core");
  s.hall(32, -49, 12, 7, 4.3, CY, "방장실", "house", "core");
  s.owner("elder", "소림 장로", 32, -49, 7, CY, "martial", "martial", "core", "기초를 다지거라.");
  s.hall(0, -50, 10, 6, 4.0, CY, "달마동", "warehouse", "core");
  // 핵심 NPC
  s.npc("guard1", "산문지기", -3.4, 33, 0, "martial", "guard", "path", "아미타불. 용무를 밝히시오.", { wanderRadius: 0.8 });
  s.npc("guard2", "산문지기", 3.4, 33, 0, "martial", "guard", "path", "산문 안은 허락이 필요하오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 3.4, -31, 0, "martial", "guard", "path", "본문 승려만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -4, 0, 0, "martial", "martial", "outer", "아미타불. 산문에서는 예를 갖추시오.", { wanderRadius: 2.5 });
  s.npc("disciple2", "소림 무승", 5, -2, 0, "martial", "martial", "outer", "비무를 받아주겠소.", { wanderRadius: 3 });
  s.npc("patrol1", "순찰 무승", 14, 10, 0, "martial", "patrol", "outer", "외곽을 순찰 중이오.", { route: [[14, 10], [14, -10], [-14, -10], [-14, 10]], speed: 1.6 });
  s.roads.push(
    { x: 0, z: 62, w: 112, d: 8, color: 0xcbb98a },
    { x: 0, z: 4, w: 8, d: 132, color: 0xd4c39a },
    { x: 0, z: 0, w: 96, d: 8, color: 0xcbb98a },
    { x: 0, z: -58, w: 88, d: 7, color: 0xcbb98a, y: CY },
  );
  for (const [x, z, sc] of [[-62, -74, 12], [62, -72, 12], [0, -82, 11]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  for (const [x, z] of [[-48, 42], [48, 42], [-22, 22], [22, 22], [-48, -4], [48, -4], [-22, -60], [22, -60]])
    s.props.push({ kind: "tree", x, z, baseY: z < -43 ? CY : 0, color: s.leafC });
  return s.finalize([
    { id: "core", name: "대웅보전·달마언덕", kind: "sect_core", minX: -48, maxX: 48, minZ: -77, maxZ: -43, desc: "대웅보전·장경각·방장실." },
    { id: "outer", name: "천왕전 평지 가람", kind: "sect_outer", minX: -55, maxX: 55, minZ: -34, maxZ: 30, desc: "거대한 평지 대사찰 경내와 연무장." },
    { id: "path", name: "숭산 산문길", kind: "sect_path", minX: -20, maxX: 20, minZ: 30, maxZ: 48, desc: "등봉촌에서 산문으로 들어가는 길." },
    { id: "village", name: "등봉촌", kind: "sect_village", minX: -72, maxX: 72, minZ: 48, maxZ: 84, desc: "소림 아래 마을." },
  ], { x: 0, z: 76 }, [{ x: 0, z: 84, label: "산 아래 길" }], { x: 0, z: 12 });
}

// 2. 무당파: 중앙에서 동/서로 뻗는 십자형 도관 (x축 횡단 경사로!)
function buildWudang() {
  const s = mk("wudang", { minX: -78, maxX: 78, minZ: -78, maxZ: 78 },
    { w: 204, d: 204, color: 0x6a955c, x: 0, z: 0 },
    [0xdce2d4, 0x3b686a, 0x457458, 0x768582]);
  const N = {
    inn: "무당객잔", pharm: "양생약방", book: "도덕서점", cloth: "청포점",
    shop: "균현잡화", smith: "현철대장간", rest: "선학주루", tea: "태청다루", station: "균현역참",
  };
  s.villageAt(0, 56, N, "균현촌", "무당");
  // 십자형 3봉우리 (서: 오룡객당, 중앙: 태극전, 동: 자소궁 정상!)
  s.elements.push(
    { kind: "terrace", x: 0, z: 0, w: 46, d: 44, h: 4.5, color: 0x768582 },      // 중앙 태극단
    { kind: "terrace", x: -50, z: 0, w: 38, d: 44, h: 7.5, color: 0x768582 },    // 서쪽 오룡봉
    { kind: "terrace", x: 50, z: 0, w: 40, d: 48, h: 9.0, color: 0x768582 },     // 동쪽 자소궁 정상!
    { kind: "ramp", surface: "path", x: 0, z: 31, w: 7, d: 18, axis: "z", h0: 4.64, h1: 0 },
    { kind: "ramp", surface: "rough", x: 0, z: 31, w: 36, d: 18, axis: "z", h0: 4.64, h1: 0, color: 0x768582 },
    // X축 동서 횡단 산길!
    { kind: "ramp", surface: "path", x: -27, z: 0, w: 12, d: 7, axis: "x", h0: 7.64, h1: 4.64 },
    { kind: "ramp", surface: "path", x: 26.5, z: 0, w: 14, d: 7, axis: "x", h0: 4.64, h1: 9.14 },
    { kind: "gate", x: 0, z: 22, baseY: 4.5, sign: "무당파 현천문" },
    { kind: "gate", x: 30, z: 0, baseY: 8.9, sign: "자소궁 내문", rotationY: Math.PI / 2 },
    { kind: "arena", x: 0, z: -2, w: 24, d: 16, baseY: 4.64 },
    { kind: "signpost", x: 3, z: 70 },
  );
  // 중앙 태극단 (outer)
  const OY = 4.64;
  s.hall(0, -14, 14, 8, 4.4, OY, "태극전", "house", "outer");
  s.hall(-14, 12, 10, 7, 3.8, OY, "복진관", "restaurant", "outer");
  s.owner("cook", "도장식당지기", -14, 12, 7, OY, "commoner", "waiter", "outer", "맑은 채식을 드시오.");
  s.hall(14, 12, 10, 7, 3.8, OY, "칠성단조방", "smithy", "outer");
  s.owner("sect_smith", "대장간 도사", 14, 12, 7, OY, "commoner", "smith", "outer", "태극검을 벼리오.");
  // 서쪽 오룡봉 (outer-west)
  const WY = 7.64;
  s.hall(-50, -10, 13, 8, 4.2, WY, "오룡객당", "house", "outer");
  s.owner("host", "지객 도사", -50, -10, 8, WY, "martial", "martial", "outer", "오룡객당에서 쉬시오.");
  s.hall(-50, 10, 11, 7, 3.9, WY, "선약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 도사", -50, 10, 7, WY, "commoner", "pharmacist", "outer", "선단을 짓소.");
  s.hall(-62, 0, 9, 6, 3.6, WY, "영부창고", "warehouse", "outer");
  // 동쪽 자소궁 정상 (core!)
  const CY = 9.14;
  s.hall(52, -12, 16, 9, 5.2, CY, "무당파 자소궁", "office", "core");
  s.owner("chief_disciple", "수제자", 52, -12, 9, CY, "martial", "martial", "core", "자소궁에서는 무당의 큰일을 논하오.");
  s.hall(44, 12, 11, 7, 4.2, CY, "태화서각", "book", "core");
  s.owner("librarian", "장서각지기", 44, 12, 7, CY, "commoner", "clerk", "core", "태극 심법 비급이 보관돼 있소.");
  s.hall(60, 12, 11, 7, 4.2, CY, "옥허궁", "house", "core");
  s.owner("elder", "무당 장로", 60, 12, 7, CY, "martial", "martial", "core", "유능제강의 이치를 잊지 마라.");
  s.hall(38, -14, 9, 6, 3.9, CY, "현천당", "office", "core");
  s.hall(62, -1, 9, 6, 3.8, CY, "진무각", "warehouse", "core");
  // NPC
  s.npc("guard1", "산문지기", -3.4, 24, OY, "martial", "guard", "path", "무당에 오신 용무를 밝히시오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 32, 3.4, CY, "martial", "guard", "outer", "자소궁은 본문 도사만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -4, -2, OY, "martial", "martial", "outer", "도는 물과 같아 다투지 않으나, 검은 막을 줄 알아야 하오.", { wanderRadius: 2.5 });
  s.npc("disciple2", "무당 도사", 5, 0, OY, "martial", "martial", "outer", "비무라면 받아주겠소.", { wanderRadius: 3 });
  s.roads.push(
    { x: 0, z: 56, w: 108, d: 8, color: 0xcbb98a },
    { x: 0, z: 0, w: 144, d: 7, color: 0xcbb98a, y: OY },
  );
  for (const [x, z, sc] of [[-68, -32, 11], [68, -34, 12], [0, -40, 13], [-58, 34, 9], [58, 34, 10]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  for (const [x, z, y] of [[-18, -14, OY], [18, -14, OY], [-42, -18, WY], [42, -20, CY], [52, 22, CY]])
    s.props.push({ kind: "pine", x, z, baseY: y, color: s.leafC });
  return s.finalize([
    { id: "core", name: "동봉 자소궁", kind: "sect_core", minX: 30, maxX: 70, minZ: -24, maxZ: 24, desc: "동쪽 정상에 자리한 무당파 본산." },
    { id: "outer", name: "태극단·오룡봉", kind: "sect_outer", minX: -69, maxX: 23, minZ: -22, maxZ: 22, desc: "중앙 연무장과 서쪽 오룡객당." },
    { id: "path", name: "현천문 산길", kind: "sect_path", minX: -18, maxX: 18, minZ: 22, maxZ: 42, desc: "균현촌에서 중앙 태극단으로 오르는 길." },
    { id: "village", name: "균현촌", kind: "sect_village", minX: -78, maxX: 78, minZ: 42, maxZ: 78, desc: "무당 산 아래 마을." },
  ], { x: 0, z: 70 }, [{ x: 0, z: 78, label: "산 아래 길" }], { x: 0, z: 6 });
}

// 3. 화산파: 초협곡 수직 3단 절벽 등반 (0→5→10→14m!)
function buildHuashan() {
  const s = mk("huashan", { minX: -58, maxX: 58, minZ: -96, maxZ: 88 },
    { w: 164, d: 232, color: 0x6f9450, x: 0, z: -4 },
    [0xe6dcd0, 0x526476, 0x4f7848, 0x82848c]);
  const N = {
    inn: "화음객잔", pharm: "백매약방", book: "화산서점", cloth: "옥봉포목",
    shop: "화음잡화", smith: "낙안대장간", rest: "취선주루", tea: "조양다루", station: "화음역참",
  };
  s.villageAt(0, 62, N, "화음촌", "화산");
  // 극단적으로 좁고 가파른 3단 협곡 능선 (0 → 4.5 → 9.0 → 13.5m)
  s.elements.push(
    { kind: "terrace", x: 0, z: 10, w: 66, d: 28, h: 4.5, color: 0x82848c },     // 1단: 옥녀봉 관문
    { kind: "terrace", x: 0, z: -30, w: 58, d: 26, h: 9.0, color: 0x82848c },    // 2단: 매화당 검당
    { kind: "terrace", x: 0, z: -72, w: 62, d: 30, h: 13.5, color: 0x82848c },   // 3단: 연화봉 정상!
    { kind: "ramp", surface: "path", x: 0, z: 33, w: 6, d: 18, axis: "z", h0: 4.64, h1: 0 },
    { kind: "ramp", surface: "rough", x: 0, z: 33, w: 46, d: 18, axis: "z", h0: 4.64, h1: 0, color: 0x82848c },
    { kind: "ramp", surface: "path", x: 0, z: -10.5, w: 6, d: 13, axis: "z", h0: 9.14, h1: 4.64 },
    { kind: "ramp", surface: "rough", x: 0, z: -10.5, w: 44, d: 13, axis: "z", h0: 9.14, h1: 4.64, color: 0x82848c },
    { kind: "ramp", surface: "path", x: 0, z: -50, w: 6, d: 14, axis: "z", h0: 13.64, h1: 9.14 },
    { kind: "ramp", surface: "rough", x: 0, z: -50, w: 44, d: 14, axis: "z", h0: 13.64, h1: 9.14, color: 0x82848c },
    { kind: "gate", x: 0, z: 24, baseY: 4.5, sign: "화산파 장공잔도" },
    { kind: "gate", x: 0, z: -43, baseY: 9.0, sign: "연화봉 내문" },
    { kind: "arena", x: 0, z: -30, w: 20, d: 12, baseY: 9.14 },
    { kind: "signpost", x: 3, z: 80 },
  );
  // 1단 옥녀봉 (outer)
  s.hall(-20, 12, 11, 7, 4.0, 4.64, "화산객당", "house", "outer");
  s.owner("host", "지객 제자", -20, 12, 7, 4.64, "martial", "martial", "outer", "화산객당에서 쉬시오.");
  s.hall(20, 12, 10, 7, 3.8, 4.64, "수련식당", "restaurant", "outer");
  s.owner("cook", "식당지기", 20, 12, 7, 4.64, "commoner", "waiter", "outer", "식사하시오.");
  // 2단 매화당 (outer)
  s.hall(-19, -30, 10, 7, 3.9, 9.14, "매화당", "house", "outer");
  s.hall(19, -30, 10, 7, 3.9, 9.14, "명검방", "smithy", "outer");
  s.owner("sect_smith", "대장간 제자", 19, -30, 7, 9.14, "commoner", "smith", "outer", "화산 명검을 벼리오.");
  s.hall(-19, -20, 9, 6, 3.6, 9.14, "영약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 제자", -19, -20, 6, 9.14, "commoner", "pharmacist", "outer", "상처를 치료해 드리리다.");
  // 3단 연화봉 정상 (core)
  const CY = 13.64;
  s.hall(0, -78, 16, 8, 5.2, CY, "화산파 연화전", "office", "core");
  s.owner("chief_disciple", "수제자", 0, -78, 8, CY, "martial", "martial", "core", "자하의 검기를 잊지 마라.");
  s.hall(-21, -70, 10, 7, 4.2, CY, "옥녀각", "book", "core");
  s.owner("librarian", "장서각지기", -21, -70, 7, CY, "commoner", "clerk", "core", "화산 비급은 함부로 못 보오.");
  s.hall(21, -70, 10, 7, 4.2, CY, "사과애", "office", "core");
  s.owner("discipline", "계율원 제자", 21, -70, 7, CY, "martial", "martial", "core", "잘못을 반성하는 곳이오.");
  s.hall(-21, -60, 10, 6, 3.8, CY, "청송원", "house", "core");
  s.hall(21, -60, 10, 6, 4.0, CY, "낙안당", "house", "core");
  s.owner("elder", "화산 장로", 21, -60, 6, CY, "martial", "martial", "core", "검은 곧고 날카로워야 한다.");
  s.hall(0, -61, 9, 6, 3.8, CY, "자하각", "warehouse", "core");
  s.npc("guard1", "산문지기", -3.4, 26, 4.64, "martial", "guard", "path", "화산에 오신 용무를 밝히시오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 3.4, -45, 9.14, "martial", "guard", "outer", "연화봉은 본문 제자만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -4, -30, 9.14, "martial", "martial", "outer", "화산의 검은 험한 산길처럼 곧고 날카롭소.", { wanderRadius: 2.5 });
  s.npc("disciple2", "화산 제자", 5, -32, 9.14, "martial", "martial", "outer", "매화검법을 겨뤄 보시겠소?", { wanderRadius: 2.5 });
  s.roads.push(
    { x: 0, z: 62, w: 102, d: 7, color: 0xcbb98a },
    { x: 0, z: -72, w: 54, d: 6, color: 0xcbb98a, y: CY },
  );
  // 협곡을 양쪽에서 꽉 조이는 거대 암봉!
  for (const [x, z, sc] of [[-46, 12, 13], [46, 10, 13], [-42, -30, 14], [42, -28, 14], [-44, -74, 15], [44, -72, 15], [0, -92, 14]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  return s.finalize([
    { id: "core", name: "연화봉 정상", kind: "sect_core", minX: -31, maxX: 31, minZ: -87, maxZ: -57, desc: "깎아지른 절벽 위의 연화전." },
    { id: "outer", name: "옥녀봉·매화당 협곡", kind: "sect_outer", minX: -33, maxX: 33, minZ: -43, maxZ: 24, desc: "2단 절벽 능선 위 검당과 객당." },
    { id: "path", name: "장공잔도", kind: "sect_path", minX: -20, maxX: 20, minZ: 24, maxZ: 44, desc: "아찔한 수직 산길." },
    { id: "village", name: "화음촌", kind: "sect_village", minX: -58, maxX: 58, minZ: 44, maxZ: 88, desc: "화산 아래 마을." },
  ], { x: 0, z: 80 }, [{ x: 0, z: 88, label: "산 아래 길" }], { x: 0, z: -24 });
}

// 4. 아미파: 중앙 연못(canal)을 감싸는 U자형 정원 사찰!
function buildEmei() {
  const s = mk("emei", { minX: -72, maxX: 72, minZ: -78, maxZ: 82 },
    { w: 192, d: 208, color: 0x5c9658, x: 0, z: 2 },
    [0xe4d4de, 0x6b5276, 0x458468, 0x8b8294]);
  const N = {
    inn: "운무객잔", pharm: "금정약방", book: "불서각", cloth: "아미포목",
    shop: "청련잡화", smith: "은침대장간", rest: "연화주루", tea: "죽엽다루", station: "아미역참",
  };
  s.villageAt(0, 60, N, "아미촌", "아미");
  s.elements.push(
    // 중앙 연꽃 연못 (canal) + 나무 다리 2개!
    { kind: "canal", x: 0, z: -4, w: 18, d: 44, bridges: [-12, 6] },
    { kind: "terrace", x: 0, z: -50, w: 94, d: 34, h: 3.5, color: 0x8b8294 },
    { kind: "ramp", surface: "path", x: -24, z: -27, w: 7, d: 14, axis: "z", h0: 3.64, h1: 0 },
    { kind: "ramp", surface: "path", x: 24, z: -27, w: 7, d: 14, axis: "z", h0: 3.64, h1: 0 },
    { kind: "gate", x: -24, z: 14, sign: "아미 운무문" },
    { kind: "gate", x: 0, z: -34, baseY: 3.5, sign: "금정 내문" },
    { kind: "arena", x: -34, z: -4, w: 18, d: 14 },
    { kind: "signpost", x: 3, z: 74 },
  );
  // 연못 서쪽·동쪽 정원 전각 (outer)
  s.hall(-34, 14, 12, 8, 4.0, 0, "아미객당", "house", "outer");
  s.owner("host", "지객 제자", -34, 14, 8, 0, "martial", "martial", "outer", "연못가에서 쉬시오.");
  s.hall(34, 14, 11, 7, 3.8, 0, "소찬당", "restaurant", "outer");
  s.owner("cook", "소찬당지기", 34, 14, 7, 0, "commoner", "waiter", "outer", "맑은 차와 소찬이오.");
  s.hall(34, -4, 12, 8, 4.0, 0, "약왕당", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 제자", 34, -4, 8, 0, "commoner", "pharmacist", "outer", "아미의 선단이오.");
  s.hall(34, -20, 10, 7, 3.8, 0, "은침방", "smithy", "outer");
  s.owner("sect_smith", "은침방 제자", 34, -20, 7, 0, "commoner", "smith", "outer", "아미의 세검을 벼리오.");
  s.hall(-34, -20, 11, 7, 3.8, 0, "복호방", "house", "outer");
  // 북쪽 금정 언덕 (core)
  const CY = 3.64;
  s.hall(0, -56, 17, 8, 5.2, CY, "아미파 보현전", "office", "core");
  s.owner("chief_disciple", "수제자", 0, -56, 8, CY, "martial", "martial", "core", "보현전에서 예를 갖추시오.");
  s.hall(-30, -52, 12, 7, 4.3, CY, "만년장경각", "book", "core");
  s.owner("librarian", "장서각지기", -30, -52, 7, CY, "commoner", "clerk", "core", "귀한 비급이오.");
  s.hall(30, -52, 12, 7, 4.3, CY, "자비당", "office", "core");
  s.owner("discipline", "계율원 제자", 30, -52, 7, CY, "martial", "martial", "core", "규율을 지키시오.");
  s.hall(-30, -40, 11, 6, 3.8, CY, "제자암자", "house", "core");
  s.hall(30, -40, 11, 6, 4.0, CY, "화엄원", "house", "core");
  s.owner("elder", "아미 장로", 30, -40, 6, CY, "martial", "martial", "core", "마음이 맑아야 검도 맑다.");
  s.hall(0, -41, 10, 6, 3.8, CY, "금정각", "warehouse", "core");
  s.npc("guard1", "산문지기", -20, 17, 0, "martial", "guard", "path", "용무를 밝히시오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 3.4, -36, CY, "martial", "guard", "outer", "본문 제자만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -36, -4, 0, "martial", "martial", "outer", "아미의 검은 구름을 가릅니다.", { wanderRadius: 2.5 });
  s.props.push({ kind: "boat", x: 0, z: -2 }, { kind: "lantern", x: -16, z: -12, color: 0xf4c8d8 }, { kind: "lantern", x: 16, z: -12, color: 0xf4c8d8 });
  s.roads.push({ x: 0, z: 60, w: 108, d: 8, color: 0xcbb98a }, { x: 0, z: -50, w: 86, d: 6, color: 0xcbb98a, y: CY });
  for (const [x, z, sc] of [[-58, -62, 10], [58, -60, 10], [0, -72, 11]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  return s.finalize([
    { id: "core", name: "금정 보현전", kind: "sect_core", minX: -47, maxX: 47, minZ: -67, maxZ: -33, desc: "연못 북쪽의 보현전과 암자." },
    { id: "outer", name: "연꽃 연못 정원", kind: "sect_outer", minX: -54, maxX: 54, minZ: -33, maxZ: 22, desc: "중앙 연못을 감싸는 U자형 정원." },
    { id: "path", name: "아미 운무길", kind: "sect_path", minX: -34, maxX: 34, minZ: 22, maxZ: 44, desc: "산 아래 마을과 연결되는 길." },
    { id: "village", name: "아미촌", kind: "sect_village", minX: -72, maxX: 72, minZ: 44, maxZ: 82, desc: "아미 아래 마을." },
  ], { x: 0, z: 74 }, [{ x: 0, z: 82, label: "산 아래 길" }], { x: -24, z: 4 });
}

// 5. 곤륜파: 이중 성벽이 있는 설산 분지 요새(빙성)!
function buildKunlun() {
  const s = mk("kunlun", { minX: -74, maxX: 74, minZ: -80, maxZ: 82 },
    { w: 196, d: 210, color: 0xb2c0b6, x: 0, z: 1 },
    [0xecf0f4, 0x4e7094, 0x90b2c4, 0x94a0aa]);
  const N = {
    inn: "설산객잔", pharm: "천산약방", book: "서역서점", cloth: "모피포목",
    shop: "설원잡화", smith: "빙철대장간", rest: "설화주루", tea: "곤륜다루", station: "곤륜역참",
  };
  s.villageAt(0, 60, N, "곤륜촌", "곤륜");
  s.elements.push(
    // 두꺼운 설산 외성벽 (평지 요새!)
    { kind: "wall", x: -32, z: 32, w: 56, d: 2.2, h: 5.5, color: 0x7b8994 },
    { kind: "wall", x: 32, z: 32, w: 56, d: 2.2, h: 5.5, color: 0x7b8994 },
    { kind: "wall", x: -60, z: -12, w: 2.2, d: 90, h: 5.5, color: 0x7b8994 },
    { kind: "wall", x: 60, z: -12, w: 2.2, d: 90, h: 5.5, color: 0x7b8994 },
    { kind: "gate", x: 0, z: 32, sign: "곤륜 빙성문" },
    // 내성벽 안쪽 북쪽 요새(옥허전)만 4m 높은 석단
    { kind: "terrace", x: 0, z: -48, w: 88, d: 34, h: 4.0, color: 0x94a0aa },
    { kind: "ramp", surface: "path", x: 0, z: -24, w: 8, d: 14, axis: "z", h0: 4.14, h1: 0 },
    { kind: "gate", x: 0, z: -31, baseY: 4.0, sign: "옥허전 내성문" },
    { kind: "arena", x: -24, z: 4, w: 22, d: 16 },
    { kind: "arena", x: 24, z: 4, w: 22, d: 16 },
    { kind: "signpost", x: 3, z: 74 },
  );
  s.hall(-42, 18, 12, 8, 4.2, 0, "설객당", "house", "outer");
  s.owner("host", "지객 제자", -42, 18, 8, 0, "martial", "martial", "outer", "눈바람을 피하시오.");
  s.hall(42, 18, 12, 8, 4.2, 0, "화로식당", "restaurant", "outer");
  s.owner("cook", "식당지기", 42, 18, 8, 0, "commoner", "waiter", "outer", "뜨거운 국이 있소.");
  s.hall(-42, -14, 11, 7, 3.9, 0, "설삼약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 제자", -42, -14, 7, 0, "commoner", "pharmacist", "outer", "동상약이 있소.");
  s.hall(42, -14, 11, 7, 3.9, 0, "한철대장간", "smithy", "outer");
  s.owner("sect_smith", "대장간 제자", 42, -14, 7, 0, "commoner", "smith", "outer", "한철검을 다루오.");
  s.hall(0, -10, 12, 7, 4.0, 0, "군량창고", "warehouse", "outer");
  const CY = 4.14;
  s.hall(0, -56, 18, 9, 5.4, CY, "곤륜 옥허전", "office", "core");
  s.owner("chief_disciple", "수제자", 0, -56, 9, CY, "martial", "martial", "core", "서쪽 바람을 경계하시오.");
  s.hall(-28, -50, 12, 7, 4.2, CY, "빙심서각", "book", "core");
  s.owner("librarian", "장서각지기", -28, -50, 7, CY, "commoner", "clerk", "core", "빙심 비급이 있소.");
  s.hall(28, -50, 12, 7, 4.2, CY, "설원계율당", "office", "core");
  s.owner("discipline", "계율원 제자", 28, -50, 7, CY, "martial", "martial", "core", "군령을 어기지 마시오.");
  s.hall(-28, -38, 11, 6, 3.9, CY, "한옥거처", "house", "core");
  s.hall(28, -38, 11, 6, 4.0, CY, "옥경당", "house", "core");
  s.owner("elder", "곤륜 장로", 28, -38, 6, CY, "martial", "martial", "core", "차가움을 견뎌라.");
  s.hall(0, -39, 10, 6, 3.8, CY, "천지당", "warehouse", "core");
  s.npc("guard1", "성문지기", -3.4, 35, 0, "martial", "guard", "path", "곤륜 빙성문이오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내성문지기", 3.4, -33, CY, "martial", "guard", "outer", "본문 제자만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -24, 4, 0, "martial", "martial", "outer", "서쪽 바람은 차고, 마교의 그림자는 가깝소.", { wanderRadius: 2.5 });
  for (const [x, z, sc] of [[-66, -64, 14], [66, -64, 14], [0, -76, 15], [-66, 12, 11], [66, 12, 11]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: 0xaab6c0, snow: true });
  for (const [x, z] of [[-48, 44], [48, 44], [-14, 18], [14, 18], [-16, -56], [16, -56]])
    s.props.push({ kind: "pine", x, z, baseY: z < -32 ? CY : 0, color: s.leafC, snow: true });
  s.roads.push({ x: 0, z: 60, w: 108, d: 8, color: 0xd0d6d4 }, { x: 0, z: 6, w: 106, d: 8, color: 0xd0d6d4 });
  return s.finalize([
    { id: "core", name: "옥허전 내성", kind: "sect_core", minX: -44, maxX: 44, minZ: -65, maxZ: -31, desc: "이중 성벽 안쪽 본전 구역." },
    { id: "outer", name: "곤륜 빙성 마당", kind: "sect_outer", minX: -60, maxX: 60, minZ: -31, maxZ: 32, desc: "설산 요새 내 병영과 쌍둥이 연무장." },
    { id: "path", name: "빙성 어귀", kind: "sect_path", minX: -20, maxX: 20, minZ: 32, maxZ: 46, desc: "곤륜촌과 성문 사이." },
    { id: "village", name: "곤륜촌", kind: "sect_village", minX: -74, maxX: 74, minZ: 46, maxZ: 82, desc: "요새 밖 설원 마을." },
  ], { x: 0, z: 74 }, [{ x: 0, z: 82, label: "산 아래 길" }], { x: 0, z: 12 });
}

// 6. 공동파: 서→동 90도 회전 계단식 권법 산채! (x축 등반!)
function buildKongtong() {
  const s = mk("kongtong", { minX: -94, maxX: 90, minZ: -56, maxZ: 56 },
    { w: 232, d: 160, color: 0x7b9856, x: -2, z: 0 },
    [0xdcc7a4, 0x7c603e, 0x6a7846, 0x8f826f]);
  // 서쪽 공동촌 → 중앙 연무 산채 → 동쪽 복마전 언덕!
  const N = {
    inn: "농산객잔", pharm: "칠상약방", book: "도학서점", cloth: "삼베포목",
    shop: "농산잡화", smith: "황토대장간", rest: "호걸주루", tea: "송하찻집", station: "공동역참",
  };
  s.villageAt(-58, 0, N, "공동촌", "공동");
  // 기존 x축 간섭 방지: 외곽·핵심은 x > 0 에 횡방향 전개
  s.elements.push(
    { kind: "terrace", x: 14, z: 0, w: 46, d: 72, h: 4.0, color: 0x8f826f },    // 중앙 권법 연무장
    { kind: "terrace", x: 64, z: 0, w: 42, d: 68, h: 8.2, color: 0x8f826f },    // 동쪽 복마전 능선!
    { kind: "ramp", surface: "path", x: -16, z: 0, w: 14, d: 8, axis: "x", h0: 0, h1: 4.14 },
    { kind: "ramp", surface: "path", x: 40, z: 0, w: 6, d: 8, axis: "x", h0: 4.14, h1: 8.34 },
    { kind: "gate", x: -9, z: 0, baseY: 4.0, sign: "공동 산채문", rotationY: Math.PI / 2 },
    { kind: "gate", x: 43, z: 0, baseY: 8.2, sign: "복마전 내문", rotationY: Math.PI / 2 },
    { kind: "arena", x: 14, z: -12, w: 28, d: 18, baseY: 4.14 },
    { kind: "arena", x: 14, z: 14, w: 28, d: 18, baseY: 4.14 },
    { kind: "signpost", x: -86, z: 0 },
  );
  const OY = 4.14;
  s.hall(4, -26, 12, 8, 4.0, OY, "공동객관", "house", "outer");
  s.owner("host", "지객 도사", 4, -26, 8, OY, "martial", "martial", "outer", "공동객관에서 쉬시오.");
  s.hall(22, -26, 12, 8, 4.0, OY, "공동식당", "restaurant", "outer");
  s.owner("cook", "식당지기", 22, -26, 8, OY, "commoner", "waiter", "outer", "밥 많이 드시오.");
  s.hall(4, 28, 11, 7, 3.8, OY, "단약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 도사", 4, 28, 7, OY, "commoner", "pharmacist", "outer", "타박상엔 최고요.");
  s.hall(22, 28, 11, 7, 3.8, OY, "철권대장간", "smithy", "outer");
  s.owner("sect_smith", "대장간 도사", 22, 28, 7, OY, "commoner", "smith", "outer", "무거운 병기가 제맛이오.");
  const CY = 8.34;
  s.hall(68, 0, 14, 16, 5.2, CY, "공동 복마전", "office", "core", -Math.PI / 2);
  s.owner("chief_disciple", "수제자", 68, 0, 16, CY, "martial", "martial", "core", "복마전에서 큰일을 논하오.");
  s.hall(58, -22, 11, 7, 4.2, CY, "칠상서각", "book", "core");
  s.owner("librarian", "장서각지기", 58, -22, 7, CY, "commoner", "clerk", "core", "칠상권 비급이오.");
  s.hall(58, 22, 11, 7, 4.2, CY, "집법당", "office", "core");
  s.owner("discipline", "계율원 제자", 58, 22, 7, CY, "martial", "martial", "core", "규율을 어기지 마시오.");
  s.hall(74, -22, 10, 7, 3.9, CY, "수련방", "house", "core");
  s.hall(74, 22, 10, 7, 4.0, CY, "장로원", "house", "core");
  s.owner("elder", "공동 장로", 74, 22, 7, CY, "martial", "martial", "core", "주먹에 기운을 실어라.");
  s.npc("guard1", "산채문지기", -11, 3.4, OY, "martial", "guard", "path", "공동파 산채문이오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 45, 3.4, CY, "martial", "guard", "outer", "본문 도사만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", 14, -12, OY, "martial", "martial", "outer", "공동의 권법은 산의 기운을 빌리오.", { wanderRadius: 2.5 });
  for (const [x, z, sc] of [[82, -40, 12], [82, 40, 12], [86, 0, 14]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  s.roads.push({ x: -58, z: 0, w: 66, d: 8, color: 0xcbb98a }, { x: 14, z: 0, w: 42, d: 7, color: 0xcbb98a, y: OY });
  return s.finalize([
    { id: "core", name: "동쪽 복마전 능선", kind: "sect_core", minX: 43, maxX: 85, minZ: -34, maxZ: 34, desc: "동쪽 높은 언덕의 본산." },
    { id: "outer", name: "중앙 쌍연무장", kind: "sect_outer", minX: -9, maxX: 43, minZ: -36, maxZ: 36, desc: "대형 연무장 2개가 자리한 산채 마당." },
    { id: "path", name: "산채 돌길", kind: "sect_path", minX: -24, maxX: -9, minZ: -12, maxZ: 12, desc: "공동촌에서 올라가는 길." },
    { id: "village", name: "공동촌", kind: "sect_village", minX: -94, maxX: -24, minZ: -56, maxZ: 56, desc: "서쪽에 자리한 마을." },
  ], { x: -86, z: 0 }, [{ x: -94, z: 0, label: "산 아래 길" }], { x: 0, z: 0 });
}

// 7. 청성파: 거대 테라스 없는 평지 숲속 은둔 도관!
function buildQingcheng() {
  const s = mk("qingcheng", { minX: -66, maxX: 66, minZ: -74, maxZ: 78 },
    { w: 180, d: 200, color: 0x56914c, x: 0, z: 2 },
    [0xcbe0c4, 0x3b6e4e, 0x2f6e3d, 0x768978]);
  const N = {
    inn: "청성객잔", pharm: "청풍약방", book: "유현서점", cloth: "청포점",
    shop: "청성잡화", smith: "송백대장간", rest: "죽림주루", tea: "청성다루", station: "청성역참",
  };
  s.villageAt(0, 56, N, "청성촌", "청성");
  // NO terraces! Pure lush pine-forest compound with winding stone paths
  s.elements.push(
    { kind: "fence", x: -24, z: 22, w: 38, d: 0.4, h: 1.2 },
    { kind: "fence", x: 24, z: 22, w: 38, d: 0.4, h: 1.2 },
    { kind: "gate", x: 0, z: 22, sign: "청성 송림문" },
    { kind: "gate", x: 0, z: -22, sign: "상청궁 유림문" },
    { kind: "arena", x: 0, z: 0, w: 20, d: 14 },
    { kind: "signpost", x: 3, z: 70 },
  );
  s.hall(-26, 8, 11, 7, 3.8, 0, "청성객당", "house", "outer");
  s.owner("host", "지객 제자", -26, 8, 7, 0, "martial", "martial", "outer", "소나무 그늘에서 쉬시오.");
  s.hall(26, 8, 10, 7, 3.7, 0, "송림식당", "restaurant", "outer");
  s.owner("cook", "식당지기", 26, 8, 7, 0, "commoner", "waiter", "outer", "산나물이 신선하오.");
  s.hall(-26, -10, 10, 7, 3.6, 0, "청초약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 제자", -26, -10, 7, 0, "commoner", "pharmacist", "outer", "약초가 풍부하오.");
  s.hall(26, -10, 10, 7, 3.6, 0, "청강대장간", "smithy", "outer");
  s.owner("sect_smith", "대장간 제자", 26, -10, 7, 0, "commoner", "smith", "outer", "청성검을 다루오.");
  s.hall(0, -48, 15, 8, 4.8, 0, "청성 상청궁", "office", "core");
  s.owner("chief_disciple", "수제자", 0, -48, 8, 0, "martial", "martial", "core", "상청궁은 고요해야 하오.");
  s.hall(-24, -42, 11, 7, 4.1, 0, "도장서각", "book", "core");
  s.owner("librarian", "장서각지기", -24, -42, 7, 0, "commoner", "clerk", "core", "도교 경전과 비급이 있소.");
  s.hall(24, -42, 11, 7, 4.1, 0, "청규당", "office", "core");
  s.owner("discipline", "계율원 제자", 24, -42, 7, 0, "martial", "martial", "core", "규율을 지키시오.");
  s.hall(-24, -30, 10, 6, 3.6, 0, "청죽방", "house", "core");
  s.hall(24, -30, 10, 6, 3.8, 0, "송운거처", "house", "core");
  s.owner("elder", "청성 장로", 24, -30, 6, 0, "martial", "martial", "core", "소나무처럼 흔들리지 마라.");
  s.npc("guard1", "산문지기", -3.4, 24, 0, "martial", "guard", "path", "청성파 송림문이오.", { wanderRadius: 0.8 });
  s.npc("inner_guard", "내문지기", 3.4, -20, 0, "martial", "guard", "outer", "상청궁은 본문 제자만 드시오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -4, 0, 0, "martial", "martial", "outer", "청성의 검은 소나무처럼 푸르오.", { wanderRadius: 2.5 });
  // 빽빽한 소나무 숲으로 둘러싸인 은둔 분위기!
  for (let x = -54; x <= 54; x += 12) {
    s.props.push({ kind: "pine", x, z: -64, baseY: 0, color: s.leafC });
    if (Math.abs(x) > 36) {
      s.props.push({ kind: "pine", x, z: -36, baseY: 0, color: s.leafC });
      s.props.push({ kind: "pine", x, z: -6, baseY: 0, color: s.leafC });
      s.props.push({ kind: "pine", x, z: 24, baseY: 0, color: s.leafC });
    }
  }
  s.roads.push({ x: 0, z: 56, w: 104, d: 7, color: 0xcbb98a }, { x: 0, z: -4, w: 6, d: 104, color: 0xbfb290 });
  return s.finalize([
    { id: "core", name: "상청궁 유림", kind: "sect_core", minX: -40, maxX: 40, minZ: -60, maxZ: -22, desc: "소나무 숲 안쪽 은밀한 본전." },
    { id: "outer", name: "송풍당 도관", kind: "sect_outer", minX: -44, maxX: 44, minZ: -22, maxZ: 22, desc: "평지 숲속에 자리한 도관과 연무장." },
    { id: "path", name: "청성 송림길", kind: "sect_path", minX: -16, maxX: 16, minZ: 22, maxZ: 40, desc: "숲속으로 이어지는 좁은 길." },
    { id: "village", name: "청성촌", kind: "sect_village", minX: -66, maxX: 66, minZ: 40, maxZ: 78, desc: "청성 아래 마을." },
  ], { x: 0, z: 70 }, [{ x: 0, z: 78, label: "산 아래 길" }], { x: 0, z: 6 });
}

// 8. 점창파: 남쪽 호수(이해) + 계곡을 사이에 둔 쌍봉(서봉 서각 / 동봉 검각)!
function buildDiancang() {
  const s = mk("diancang", { minX: -76, maxX: 76, minZ: -74, maxZ: 82 },
    { w: 200, d: 204, color: 0x679a58, x: 0, z: 4 },
    [0xddd5c4, 0x5d7084, 0x508462, 0x828c92]);
  const N = {
    inn: "이해객잔", pharm: "옥국약방", book: "남조서점", cloth: "운남포목",
    shop: "점창잡화", smith: "창해대장간", rest: "운해주루", tea: "보이다루", station: "점창역참",
  };
  s.villageAt(0, 56, N, "점창촌", "점창");
  s.elements.push(
    // 남쪽 이해(洱海) 물가 호수!
    { kind: "canal", x: 0, z: -12, w: 10, d: 72, bridges: [-26, 16] },
    // 계곡을 사이에 둔 2개의 독립 쌍봉 테라스!
    { kind: "terrace", x: -34, z: -26, w: 46, d: 46, h: 6.2, color: 0x828c92 }, // 서봉: 서각/거처
    { kind: "terrace", x: 34, z: -26, w: 46, d: 46, h: 6.8, color: 0x828c92 },  // 동봉: 창해전/검각
    // 각각 올라가는 산길 + 두 봉우리 사이 다리 경사로!
    { kind: "ramp", surface: "path", x: -34, z: 7, w: 6, d: 20, axis: "z", h0: 6.34, h1: 0 },
    { kind: "ramp", surface: "path", x: 34, z: 7, w: 6, d: 20, axis: "z", h0: 6.94, h1: 0 },
    { kind: "ramp", surface: "path", x: 0, z: -26, w: 22, d: 6, axis: "x", h0: 6.34, h1: 6.94 },
    { kind: "gate", x: 0, z: 22, sign: "점창 운해문" },
    { kind: "arena", x: -18, z: 10, w: 18, d: 12 },
    { kind: "signpost", x: 3, z: 72 },
  );
  // 서봉 (outer)
  const WY = 6.34;
  s.hall(-36, -16, 12, 8, 4.0, WY, "점창객관", "house", "outer");
  s.owner("host", "지객 제자", -36, -16, 8, WY, "martial", "martial", "outer", "창산 바람이 시원하오.");
  s.hall(-36, -34, 11, 7, 4.2, WY, "운무서각", "book", "outer");
  s.owner("librarian", "장서각지기", -36, -34, 7, WY, "commoner", "clerk", "outer", "검보가 많소.");
  s.hall(-20, -40, 10, 6, 3.8, WY, "운남약방", "pharmacy", "outer");
  s.owner("sect_pharmacist", "약방 제자", -20, -40, 6, WY, "commoner", "pharmacist", "outer", "운남 약재요.");
  // 동봉 (core)
  const EY = 6.94;
  s.hall(34, -36, 16, 8, 5.2, EY, "점창 창해전", "office", "core");
  s.owner("chief_disciple", "수제자", 34, -36, 8, EY, "martial", "martial", "core", "창해전에서 구름을 굽어보오.");
  s.hall(24, -14, 10, 7, 4.1, EY, "검율당", "office", "core");
  s.owner("discipline", "계율원 제자", 24, -14, 7, EY, "martial", "martial", "core", "검율을 지키시오.");
  s.hall(44, -14, 10, 7, 4.0, EY, "창산거처", "house", "core");
  s.owner("elder", "점창 장로", 44, -14, 7, EY, "martial", "martial", "core", "점창검은 구름을 찌른다.");
  s.hall(46, -36, 8, 6, 3.8, EY, "한광대장간", "smithy", "core");
  s.owner("sect_smith", "대장간 제자", 46, -36, 6, EY, "commoner", "smith", "core", "검을 벼리오.");
  s.npc("guard1", "산문지기", -3.4, 24, 0, "martial", "guard", "path", "점창파 운해문이오.", { wanderRadius: 0.8 });
  s.npc("npc1", "연무장 사형", -18, 10, 0, "martial", "martial", "outer", "점창의 검은 구름을 찌릅니다.", { wanderRadius: 2.5 });
  for (const [x, z, sc] of [[-62, -56, 13], [62, -56, 13], [0, -64, 14]])
    s.elements.push({ kind: "peak", x, z, scale: sc, color: s.rockC });
  s.props.push({ kind: "boat", x: 0, z: -4 }, { kind: "boat", x: 0, z: -40 });
  s.roads.push({ x: 0, z: 56, w: 108, d: 8, color: 0xcbb98a }, { x: 0, z: 8, w: 68, d: 6, color: 0xcbb98a });
  return s.finalize([
    { id: "core", name: "동봉 창해전", kind: "sect_core", minX: 11, maxX: 57, minZ: -49, maxZ: -3, desc: "동쪽 봉우리의 본전과 검율당." },
    { id: "outer", name: "서봉·계곡 연무장", kind: "sect_outer", minX: -57, maxX: 11, minZ: -49, maxZ: 22, desc: "서봉 객관·서각과 아래 계곡 연무장." },
    { id: "path", name: "이해 다리길", kind: "sect_path", minX: -18, maxX: 18, minZ: 22, maxZ: 40, desc: "호수를 건너 산문으로 드는 길." },
    { id: "village", name: "점창촌", kind: "sect_village", minX: -76, maxX: 76, minZ: 40, maxZ: 82, desc: "이해 물가의 남방 마을." },
  ], { x: 0, z: 72 }, [{ x: 0, z: 82, label: "산 아래 길" }], { x: 0, z: 6 });
}

const builders = [
  buildShaolin, buildWudang, buildHuashan, buildEmei,
  buildKunlun, buildKongtong, buildQingcheng, buildDiancang,
];

for (const fn of builders) {
  const layout = fn();
  const idx = data.layouts.findIndex((l) => l.id === layout.id);
  if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
  const halls = layout.elements.filter((e) => e.kind === "hall");
  console.log(`${layout.id}: bounds=${layout.bounds.maxX - layout.bounds.minX}x${layout.bounds.maxZ - layout.bounds.minZ}, terraces=${layout.elements.filter((e) => e.kind === "terrace").length}, canals=${layout.elements.filter((e) => e.kind === "canal").length}, halls=${halls.length}(named=${halls.filter((e) => e.sign).length}), npcs=${layout.npcs.length}`);
}
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
