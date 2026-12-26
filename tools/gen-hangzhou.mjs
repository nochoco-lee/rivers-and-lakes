// 항주 도시 레이아웃 생성기 (2026-12-27 10배 확장판).
// data/hub-layouts.json의 hangzhou 항목만 다시 쓴다. 다른 거점은 건드리지 않는다.
// 패턴 설명: docs/hub-reference-city.md
// 사용법: node tools/gen-hangzhou.mjs && node tools/embed-hub-layouts.mjs
//
// 규모: bounds 280x275m (기존 88x84m의 면적 약 10.4배). 성벽 안 264x250m.
// 구역: 북쪽 정파구역(관아·무림맹·표국) / 서쪽 사파구역(할렘가) /
//       중앙 접경구역(시전·객잔, 양쪽이 섞임) / 동쪽 운하·나루터 /
//       남쪽·동쪽 주거구역 / 남문·역참.
// 구역 경계는 내부 담장(정파-접경, 사파-접경)과 운하, 성벽으로 읽히게 했다.
// 담장에는 대로가 지나는 문틈이 있어 오갈 수 있지만 경계는 분명하다.
import { readFileSync, writeFileSync } from "node:fs";

const E = Math.PI / 2;   // 문이 동쪽(+x)
const W = -Math.PI / 2;  // 문이 서쪽(-x)
const N = Math.PI;       // 문이 북쪽(-z)
// rotationY 0=남, PI/2=동, -PI/2=서, PI=북 (로컬 +z가 문 방향)

// 결정적 난수 (생성 결과가 매번 같아야 레이아웃 diff가 안정적이다)
let seed = 20261227;
const rand = () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const elements = [];
const reserved = []; // 랜드마크·광장 자리 (블록 채우기가 침범하지 않게)
const reserve = (x, z, w, d) => reserved.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
const hall = (sign, facility, x, z, w, d, h, rotationY, zone, wallColor, roofColor) => {
  elements.push({ kind: "hall", sign, facility, x, z, w, d, h,
    ...(rotationY ? { rotationY } : {}), zone, wallColor, roofColor });
  reserve(x, z, w + 3, d + 3);
};
const closedAt = (x, z, w, d, h, zone, wallColor = 0xd8c8a8, roofColor = 0x5a5a66) =>
  elements.push({ kind: "hall", x, z, w, d, h, zone, wallColor, roofColor });
const wall = (x, z, w, d, h = 4.5, color = 0x9a8a76) =>
  elements.push({ kind: "wall", x, z, w, d, h, color });
const fence = (x, z, w, d, color = 0x8a7a68) =>
  elements.push({ kind: "fence", x, z, w, d, h: 1.6, color });

// ----- 성벽 (x±132, z-126..124) · 성문 4곳 · 망루 -----
// 남문 x0, 북문 x0, 서문 z34(사파구역 쪽), 동문 z34(운하 다리 건너)
wall(-67.5, -126, 129, 1.6); wall(67.5, -126, 129, 1.6);          // 북벽 (북문 틈)
wall(-67.5, 124, 129, 1.6); wall(67.5, 124, 129, 1.6);            // 남벽 (남문 틈)
wall(-132, -47.5, 1.6, 157); wall(-132, 81.5, 1.6, 85);           // 서벽 (서문 틈 z31..37)
wall(132, -47.5, 1.6, 157); wall(132, 81.5, 1.6, 85);             // 동벽 (동문 틈)
elements.push({ kind: "gate", x: 0, z: 124, sign: "항주 남문", color: 0xa03a2a });
elements.push({ kind: "gate", x: 0, z: -126, sign: "항주 북문", color: 0xa03a2a });
elements.push({ kind: "gate", x: -132, z: 34, sign: "항주 서문", color: 0x6a4a52, rotationY: E });
elements.push({ kind: "gate", x: 132, z: 34, sign: "항주 동문", color: 0xa03a2a, rotationY: E });
for (const [x, z] of [[-132, -126], [132, -126], [-132, 124], [132, 124],
  [-66, -126], [66, -126], [-66, 124], [66, 124], [-132, -30], [132, -30]])
  closedAt(x, z, 4.5, 4.5, 6.5, "gate", 0xa89880, 0x4a4a55); // 망루 (이름 없음=닫힌 문)

// ----- 운하 (x92, 다리 7곳에서만 건넌다) -----
const BRIDGES = [-100, -64, -28, 8, 34, 68, 104];
elements.push({ kind: "canal", x: 92, z: -1, w: 8, d: 248, bridges: BRIDGES });

// ----- 구역 경계 담장 -----
// 정파-접경 경계 z=-58: 대로(x-96,-56,-28,0,28,56)가 지나는 문틈만 열어 둔다.
{
  const gaps = [-96, -56, -28, 0, 28, 56];
  let start = -132;
  for (const gx of [...gaps, 86]) {
    const end = gx === 86 ? 86 : gx - 3.5;
    if (end - start > 2) fence((start + end) / 2, -58, end - start, 0.5, 0x9aa48a);
    start = gx + 3.5;
  }
  for (const gx of gaps) // 경계 문 기둥 + 붉은 등 (경계가 읽히게)
    elements.push({ kind: "gate", x: gx, z: -58, sign: "정파구역", color: 0x4a6a5a });
}
// 사파-접경 경계 x=-62 (z-58..66), 사파-주거 경계 x=-62 (z66..124):
// 동서 대로(z-30,2,34,96)가 지나는 문틈만 연다.
{
  const gaps = [-30, 2, 34, 96];
  let start = -58;
  for (const gz of [...gaps, 124]) {
    const end = gz === 124 ? 124 : gz - 3;
    if (end - start > 2) fence(-62, (start + end) / 2, 0.5, end - start, 0x6a5548);
    start = gz + 3;
  }
  for (const gz of gaps)
    elements.push({ kind: "gate", x: -62, z: gz, sign: "사파구역", color: 0x8a2a3a, rotationY: E });
}

// ----- 랜드마크: 정파구역 (북쪽) -----
hall("항주 관아", "office", 0, -112, 16, 8, 4.8, 0, "orthodox", 0xe4d8bc, 0x6a4a3a);
hall("무림맹 항주 지부", "office", -38, -112, 13, 7, 4.2, 0, "orthodox", 0xdce4da, 0x4a6a5a);
hall("청운서점", "book", 38, -112, 10, 7, 3.8, 0, "orthodox", 0xe8dcc0, 0x5a6a7a);
hall("성황사당", "shrine", -66, -110, 9, 7, 3.6, 0, "orthodox", 0xd8c8b0, 0x7a4a3a);
hall("위풍표국", "bureau", 66, -110, 13, 8, 4.0, 0, "orthodox", 0xdcc8a8, 0x5a4632);
hall("무림맹 계율당", "office", -66, -86, 11, 7, 3.9, 0, "orthodox", 0xd8e0d4, 0x3e5a4a);
hall("항주무관", "martial", 38, -86, 12, 8, 4.0, 0, "orthodox", 0xe0d4bc, 0x6a4a3a);
hall("한림서원", "book", -38, -86, 11, 7, 3.7, 0, "orthodox", 0xe8e0cc, 0x4a5a6a);
hall("정기약방", "pharmacy", 66, -86, 9, 7, 3.6, 0, "orthodox", 0xdce8d0, 0x4a7a4a);
reserve(0, -96, 30, 14);    // 관아 앞 광장
reserve(0, -74, 22, 18);    // 정파 연무장 자리 (아래 arena)
elements.push({ kind: "arena", x: 0, z: -74, w: 20, d: 14, ring: true, zone: "orthodox" });

// ----- 랜드마크: 접경구역 (중앙 시전) -----
hall("서호객잔", "inn", -15, -30, 12, 8, 4.0, E, "border", 0xe8dcc0, 0x8a4a3a);
hall("취선루", "restaurant", 15, -30, 10, 8, 4.2, W, "border", 0xe4d0b8, 0xa03a2a);
hall("청풍다루", "tea", -15, 2, 10, 7, 3.8, E, "border", 0xd8e4d4, 0x4a7a5a);
hall("인화약방", "pharmacy", 15, 2, 10, 7, 3.7, W, "border", 0xdce8d0, 0x4a7a4a);
hall("백련대장간", "smithy", -15, 34, 9, 7, 3.6, E, "border", 0xc8b8a8, 0x4a3a34);
hall("전당포", "pawn", 15, 34, 9, 7, 3.5, W, "border", 0xd0c4a8, 0x5a4a3a);
hall("항주포목점", "cloth", -15, 56, 9, 7, 3.5, E, "border", 0xe8dcc8, 0x6a5a7a);
hall("항주비단상", "silk", 15, 56, 10, 7, 3.8, W, "border", 0xe4d4e0, 0x7a4a6a);
hall("금호상회", "shop", -42, -30, 11, 8, 3.8, E, "border", 0xe0d0b0, 0x6a5a44);
hall("미곡상", "shop", 42, -30, 10, 7, 3.6, W, "border", 0xe4d8b8, 0x7a6a3a);
hall("어물전", "shop", 42, 2, 9, 7, 3.5, W, "border", 0xd4e0e4, 0x4a6a7a);
hall("떡집", "shop", 42, 34, 8, 7, 3.4, W, "border", 0xf0e4cc, 0xb07a4a);
hall("잡화상", "shop", -42, 2, 9, 7, 3.5, E, "border", 0xe8dcc0, 0x5a6a5a);
hall("월하주루", "restaurant", -42, 34, 10, 8, 4.0, E, "border", 0xe4d4c0, 0x7a3a4a);
reserve(0, 18, 26, 16);     // 시전 광장 (노점·사건 무대)

// ----- 랜드마크: 사파구역 (서쪽 할렘가) -----
hall("홍련기루", "gisaeng", -114, -30, 12, 8, 4.2, E, "alley", 0x6a4a52, 0x8a2a3a);
hall("흑호도박장", "gambling", -114, 2, 11, 8, 3.8, E, "alley", 0x5e4a52, 0x3d2f3a);
hall("암시장", "blackmarket", -80, -30, 11, 8, 3.6, W, "alley", 0x655040, 0x3a2f3a);
hall("하오문 연락처", "info", -80, 34, 9, 7, 3.5, W, "alley", 0x5a4a5e, 0x2f2a3a);
hall("흑도전당포", "pawn", -114, 34, 9, 7, 3.5, E, "alley", 0x65584a, 0x3a3230);
hall("야광주막", "inn", -80, 2, 10, 7, 3.6, W, "alley", 0x6a5548, 0x4a2f3a);
hall("독초약방", "pharmacy", -114, 66, 9, 7, 3.5, E, "alley", 0x4e5a4a, 0x2f3a2f);
hall("흑련기루", "gisaeng", -80, 66, 10, 7, 3.9, W, "alley", 0x5e3a4e, 0x6a2a4a);
reserve(-97, 18, 20, 18);   // 할렘가 골목 광장

// ----- 랜드마크: 운하·나루터 / 남문·역참 / 주거 -----
hall("운하창고", "warehouse", 118, -64, 11, 9, 4.0, W, "canal", 0xcbb894, 0x5a4632);
hall("나루터주막", "inn", 118, 8, 10, 8, 3.6, W, "canal", 0xe0d0b0, 0x7a4a3a);
hall("선착장창고", "warehouse", 118, 68, 11, 9, 3.9, W, "canal", 0xc4b088, 0x4a3a2a);
hall("역참", "station", 17, 112, 10, 7, 3.8, W, "gate", 0xdcc8a8, 0x6a4a3a);
hall("마방", "station", -17, 112, 10, 7, 3.6, E, "gate", 0xd0bc98, 0x5a4632);
hall("남문주막", "inn", 42, 112, 10, 7, 3.6, N, "residential", 0xe4d4b8, 0x7a4a3a);
hall("김씨네", "house", 42, 84, 8, 6, 3.3, N, "residential", 0xe8dcc0, 0x6a5a44);
hall("박씨네", "house", -42, 84, 8, 6, 3.3, N, "residential", 0xe4dcc4, 0x5a6a4a);
hall("우물가 서당", "book", 0, 84, 10, 7, 3.5, 0, "residential", 0xe8e0cc, 0x5a6a5a);
reserve(0, 110, 26, 22);    // 남문 안 광장

// ----- 블록 채우기: 대로 사이 구획을 건물로 채운다 -----
const NS_AVENUES = [-96, -56, -28, 0, 28, 56, 84];   // 남북 대로 x (84는 운하 서안길)
const EW_AVENUES = [-100, -74, -44, -14, 18, 48, 78, 104]; // 동서 대로 z
const zoneAt = (x, z) => {
  if (x >= -28 && x <= 28 && z >= 100) return "gate";
  if (z < -58 && x < 84) return "orthodox";
  if (x < -62 && z >= -58) return "alley";
  if (x >= 84 && x <= 104) return "canal";
  if (x > 104) return "residential_east";
  if (z >= 66) return "residential";
  return "border";
};
const SHOP_PREFIX = ["청운", "서호", "금릉", "월하", "청풍", "백련", "홍련", "금호", "옥수",
  "남산", "북문", "동문", "운하", "장강", "태평", "영풍", "한림", "송림", "죽림", "매화",
  "청수", "금강", "옥련", "풍월", "해동", "강남", "소주", "낙양", "개봉", "성도"];
const SHOP_KIND = [
  ["객잔", "inn"], ["주루", "restaurant"], ["다루", "tea"], ["약방", "pharmacy"],
  ["포목점", "cloth"], ["잡화상", "shop"], ["미곡상", "shop"], ["어물전", "shop"],
  ["떡집", "shop"], ["서점", "book"], ["전당포", "pawn"], ["대장간", "smithy"],
  ["비단상", "silk"], ["주막", "inn"], ["여관", "inn"], ["상회", "shop"],
];
const ALLEY_KIND = [
  ["기루", "gisaeng"], ["도박장", "gambling"], ["주막", "inn"], ["전당포", "pawn"],
  ["약방", "pharmacy"], ["객잔", "inn"], ["상회", "shop"],
];
const FAMILY = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권"];
const PALETTE = {
  orthodox: { wall: [0xe8e0cc, 0xdce4da, 0xe4d8bc, 0xd8e0d4], roof: [0x4a6a5a, 0x5a6a7a, 0x6a4a3a], named: 0.45 },
  border: { wall: [0xe8dcc0, 0xe4d0b8, 0xd8e4d4, 0xf0e4cc], roof: [0x8a4a3a, 0x4a7a5a, 0x6a5a7a, 0xa03a2a], named: 0.6 },
  alley: { wall: [0x6a5548, 0x5e4a52, 0x655040, 0x8a7a68], roof: [0x3d2f3a, 0x8a2a3a, 0x2f2a3a], named: 0.45 },
  residential: { wall: [0xe8dcc0, 0xe4dcc4, 0xdccfb4], roof: [0x6a5a44, 0x5a6a4a, 0x7a6a52], named: 0.2 },
  residential_east: { wall: [0xe8dcc0, 0xdce4da, 0xe4dcc4], roof: [0x5a6a5a, 0x6a5a44], named: 0.22 },
  canal: { wall: [0xcbb894, 0xe0d0b0, 0xc4b088], roof: [0x5a4632, 0x4a3a2a], named: 0.3 },
  gate: { wall: [0xdcc8a8, 0xe4d4b8], roof: [0x6a4a3a, 0x7a4a3a], named: 0.3 },
};
const overlapsReserved = (x, z, w, d) => reserved.some((r) =>
  x + w / 2 > r.minX && x - w / 2 < r.maxX && z + d / 2 > r.minZ && z - d / 2 < r.maxZ);

const generatedOwners = []; // 이름 붙은 생성 건물의 주인 NPC 후보
function fillBlock(x0, x1, z0, z1) {
  // 구획 안에 2열/2행까지 건물을 앉힌다. 대로 쪽으로 문을 낸다.
  const cols = Math.max(1, Math.round((x1 - x0) / 10));
  const rows = Math.max(1, Math.round((z1 - z0) / 10));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (rand() < 0.12) continue; // 빈터·마당
    const cx = x0 + ((i + 0.5) * (x1 - x0)) / cols + (rand() - 0.5) * 1.6;
    const cz = z0 + ((j + 0.5) * (z1 - z0)) / rows + (rand() - 0.5) * 1.6;
    const w = 6.5 + rand() * 2.5, d = 5.5 + rand() * 2, h = 3 + rand() * 1.1;
    if (overlapsReserved(cx, cz, w + 1, d + 1)) continue;
    const zone = zoneAt(cx, cz);
    const pal = PALETTE[zone] || PALETTE.border;
    // 문 방향: 구획 중심에서 가까운 대로 쪽
    const dxEdge = Math.min(cx - x0, x1 - cx), dzEdge = Math.min(cz - z0, z1 - cz);
    const rotationY = dxEdge < dzEdge ? (cx - x0 < x1 - cx ? W : E) : (cz - z0 < z1 - cz ? N : 0);
    if (rand() < pal.named) {
      let sign, facility;
      if (zone.startsWith("residential") && rand() < 0.7) {
        sign = pick(FAMILY) + "씨네"; facility = "house";
      } else {
        const [suffix, fac] = pick(zone === "alley" ? ALLEY_KIND : SHOP_KIND);
        sign = pick(SHOP_PREFIX) + suffix; facility = fac;
      }
      elements.push({ kind: "hall", sign, facility, x: +cx.toFixed(1), z: +cz.toFixed(1),
        w: +w.toFixed(1), d: +d.toFixed(1), h: +h.toFixed(1),
        ...(rotationY ? { rotationY } : {}), zone,
        wallColor: pick(pal.wall), roofColor: pick(pal.roof) });
      if (rand() < 0.55) generatedOwners.push({ sign, facility, x: cx, z: cz, d, rotationY, zone });
    } else {
      closedAt(+cx.toFixed(1), +cz.toFixed(1), +w.toFixed(1), +d.toFixed(1),
        +h.toFixed(1), zone, pick(pal.wall), pick(pal.roof));
    }
  }
}
// 대로 사이 구획 (성벽 안쪽 -128..128 / -122..120, 운하 x88..96 제외)
const X_BLOCKS = [[-128, -100], [-92, -60], [-52, -32], [-24, -4], [4, 24], [32, 52], [60, 80], [106, 128]];
const Z_BLOCKS = [[-122, -104], [-96, -78], [-70, -48], [-40, -18], [-10, 14], [22, 44], [52, 74], [82, 100], [108, 120]];
for (const [x0, x1] of X_BLOCKS)
  for (const [z0, z1] of Z_BLOCKS)
    fillBlock(x0, x1, z0, z1);

// ----- 노점: 접경 대로·광장·운하 서안 -----
const stall = (sign, x, z, color) =>
  elements.push({ kind: "stall", sign, x, z, w: 2.4, d: 1.4, h: 0.9, color });
const STALL_SIGNS = ["과일노점", "꽃노점", "만두노점", "차노점", "부채노점", "당과노점",
  "약재노점", "생선노점", "떡노점", "우산노점", "서책노점", "장신구노점"];
let stallIdx = 0;
for (const z of [-50, -38, -22, -6, 26, 42, 62, 90])
  for (const x of [-5.4, 5.4])
    stall(STALL_SIGNS[stallIdx++ % STALL_SIGNS.length], x, z, pick([0xb05a3a, 0xc26a8a, 0xd9a44e, 0x6a9a5a, 0x7a8ab8]));
for (const x of [-18, -9, 9, 18]) stall(STALL_SIGNS[stallIdx++ % STALL_SIGNS.length], x, 12, 0xb05a3a);
for (const z of [-44, -14, 18, 48, 78]) stall(STALL_SIGNS[stallIdx++ % STALL_SIGNS.length], 81.5, z, 0x5a8ab0);
for (const z of [-14, 18, 48]) stall(STALL_SIGNS[stallIdx++ % STALL_SIGNS.length], -58.5, z, 0x8a2a3a);

elements.push({ kind: "signpost", x: 4, z: 130 }); // 남문 밖 역참 표지 (말 대여)

// ----- 길 -----
const roads = [];
for (const x of NS_AVENUES)
  roads.push({ x, z: -1, w: x === 0 ? 8 : 6, d: 252, color: 0xcbb98a });
roads.push({ x: -114, z: 33, w: 5, d: 182, color: 0x9a8a76 });  // 할렘가 남북 골목
roads.push({ x: 100, z: -1, w: 4, d: 248, color: 0xb8a888 });   // 운하 동쪽 기슭길
roads.push({ x: 114, z: -1, w: 5, d: 248, color: 0xc4b184 });   // 동쪽 주거 대로
for (const z of EW_AVENUES)
  roads.push({ x: -23, z, w: 218, d: z === 18 ? 7 : 6, color: 0xc4b184 }); // 운하 서쪽까지
for (const z of [-100, -64, -28, 8, 34, 68, 104]) // 다리 연결 동서길 (동쪽까지)
  roads.push({ x: 110, z, w: 44, d: 5, color: 0xcbb98a });
roads.push({ x: 0, z: -96, w: 34, d: 12, color: 0xd4c49a });    // 관아 앞 광장
roads.push({ x: 0, z: 18, w: 30, d: 14, color: 0xd4c49a });     // 시전 광장
roads.push({ x: -97, z: 18, w: 20, d: 16, color: 0x8a7a68 });   // 할렘가 광장
roads.push({ x: 0, z: 110, w: 28, d: 24, color: 0xd4c49a });    // 남문 광장
roads.push({ x: 0, z: 132, w: 7, d: 18, color: 0xcbb98a });     // 남문 밖 길
roads.push({ x: 0, z: -132, w: 7, d: 14, color: 0xcbb98a });    // 북문 밖 길
roads.push({ x: -138, z: 34, w: 14, d: 6, color: 0x9a8a76 });   // 서문 밖 길
roads.push({ x: 138, z: 34, w: 14, d: 6, color: 0xcbb98a });    // 동문 밖 길

// ----- 소품 -----
const props = [];
const prop = (kind, x, z, extra = {}) => props.push({ kind, x, z, ...extra });
for (const z of [-110, -86, -62, -38, -14, 10, 34, 58, 82, 106]) {
  prop("lantern", -4.6, z); prop("lantern", 4.6, z);
}
for (const z of [-44, -14, 18, 48, 78, 104]) prop("lantern", -97, z, { color: 0xd94f3d }); // 할렘가 붉은 등
for (const z of [-64, -28, 8, 68]) { prop("lantern", 85, z - 3); prop("lantern", 99, z + 3); }
for (const [x, z] of [[-14, -96], [14, -96], [-10, -74], [10, -74], [-24, 12], [24, 24],
  [-110, 12], [-84, 24], [-6, 106], [6, 106], [-42, 78], [42, 78], [0, 76],
  [108, -40], [108, 40], [122, -100], [122, 100], [-122, -100], [-122, 100],
  [-70, -110], [70, -110], [-70, 110], [70, 110], [24, -44], [-24, 62]])
  prop("tree", x, z, { color: 0x4e8a44 });
for (let i = 0; i < 26; i++) { // 주거·운하 쪽 나무 흩뿌리기
  const x = pick([-46, -18, 18, 46, 70, 108, 122]) + (rand() - 0.5) * 6;
  const z = -110 + rand() * 220;
  if (!overlapsReserved(x, z, 2, 2)) prop("tree", +x.toFixed(1), +z.toFixed(1), { color: pick([0x4e8a44, 0x5a9a4e, 0x3e7a44]) });
}
for (const [x, z] of [[110, -56], [110, -72], [110, 60], [110, 76], [-8, -36], [8, -24],
  [-106, -22], [-88, -38], [24, 104], [-24, 104], [52, -36], [-52, 40]])
  prop("crate", x, z);
for (const [x, z] of [[-20, -24], [20, 8], [-108, 10], [108, 16], [36, 78], [-36, 90]])
  prop("jar", x, z);
prop("cart", -6, 100); prop("cart", 82, 14); prop("cart", -100, 96, { rotationY: 0.6 });
prop("cart", 24, -64); prop("cart", -24, 48);
prop("well", 8, 78); prop("well", -97, 12); prop("well", 114, 84); prop("well", -42, -74);
prop("boat", 92, -44); prop("boat", 92, 20); prop("boat", 92, 84); prop("boat", 92, -84);
prop("banner", -5, 120); prop("banner", 5, 120, { color: 0x3a5a8a });
prop("banner", -10, -100, { color: 0x3a5a8a }); prop("banner", 10, -100);
prop("banner", -65, 14, { color: 0x8a2a3a }); prop("banner", -65, -22, { color: 0x8a2a3a });
// 수집물: 운하 약초 / 철광석 / 나루터 짐
for (const z of [-92, -56, -20, 16, 52, 88, 112]) prop("herb", 86.4, z, { tag: "hangzhou_herb", label: "운하 약초" });
for (const z of [-36, 44, 96]) prop("herb", 97.6, z, { tag: "hangzhou_herb", label: "운하 약초" });
for (const [x, z] of [[110, -58], [110, -70], [-20, 40], [108, 74]])
  prop("crate", x, z, { tag: "hangzhou_iron", label: "철광석 상자" });
for (const [x, z] of [[104, 2], [104, 14], [108, 54], [108, 82]])
  prop("crate", x, z, { tag: "hangzhou_cargo", label: "나루터 짐" });

// ----- NPC -----
const npcs = [];
const npc = (id, name, x, z, role, job, zone, line, extra = {}) =>
  npcs.push({ id, name, x, z, role, job, zone, line, ...extra });
const IN = { wanderRadius: 0.6 };
// 랜드마크 실내 (기존 퀘스트 giver/target id 유지)
npc("hz_officer", "관졸 장두", 3, -114.5, "martial", "officer", "orthodox",
  "항주 관아다. 현상수배범 흑삼이 사파구역에 숨어 있다더군. 잡아 오면 현상금을 주지.", IN);
npc("hz_clerk", "관아 서리", -4, -114.5, "commoner", "clerk", "orthodox",
  "호적이며 세금이며, 서류가 산더미요…", IN);
npc("hz_ally_master", "무림맹 지부장", -38, -114.6, "martial", "ally_master", "orthodox",
  "무림맹 항주 지부요. 정파구역에서는 질서를 지키시오.", IN);
npc("hz_ally_clerk", "무림맹 집사", -33, -114.6, "martial", "ally_master", "orthodox",
  "접경구역 시전 광장에서 사파 왈패가 소란을 피운다오. 정파의 이름으로 제압해 주겠소?", IN);
npc("hz_bookseller", "서점 주인", 38, -114.6, "commoner", "merchant", "orthodox",
  "무공 비급은 없소. 시집과 지리지는 많지요.", IN);
npc("hz_shrine_keeper", "사당지기", -66, -112.6, "commoner", "shrine_keeper", "orthodox",
  "성황님께 소원을 빌어 보시게.", IN);
npc("hz_bureau_chief", "위풍표국주", 66, -112.6, "martial", "bureau_chief", "orthodox",
  "표물 맡길 일 있으면 위풍표국이오. 운하 나루터로 보낼 짐이 있는데…", IN);
npc("hz_escort1", "표사", 61, -108, "martial", "escort", "orthodox",
  "표행 길은 험하오. 검을 갈고 있어야지.", { wanderRadius: 1.2 });
npc("hz_innkeeper", "서호객잔 주인", -18.4, -30, "commoner", "innkeeper", "border",
  "어서 오시오. 접경구역이라 정파도 사파도 드나들지요. 한데 내 옥패를 기루에 맡긴 뒤로…", IN);
npc("hz_waiter", "점소이", -12.5, -26.5, "commoner", "waiter", "border",
  "주문하시겠어요? 항주 소문이라면 제가 다 압니다!", { wanderRadius: 1.4 });
npc("hz_restaurant", "취선루 주인", 18.4, -30, "commoner", "restaurant_host", "border",
  "취선루의 동파육은 항주 제일이오.", IN);
npc("hz_pharmacist", "인화약방 주인", 18.4, 2, "commoner", "pharmacist", "border",
  "운하 기슭 약초가 떨어졌소. 캐다 주면 값을 치르리다.", IN);
npc("hz_smith", "대장장이", -18.4, 34, "commoner", "smith", "border",
  "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지.", IN);
npc("hz_tea", "청풍다루 주인", -18.4, 2, "commoner", "tea_host", "border",
  "용정차 한 잔 하시겠소? 서호 물로 우렸소.", IN);
npc("hz_cloth", "포목점 주인", -18.4, 56, "commoner", "merchant", "border",
  "비단이며 무명이며, 없는 천이 없소.", IN);
npc("hz_silk", "비단상 주인", 18.4, 56, "commoner", "merchant", "border",
  "항주 비단은 천하제일이오. 만져 보시오.", IN);
npc("hz_pawn", "전당포 주인", 18.4, 34, "commoner", "merchant", "border",
  "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다.", IN);
npc("hz_merchant_chief", "금호상회 행수", -45.4, -30, "commoner", "merchant", "border",
  "남문 역참까지 짐을 옮길 호위가 필요하오. 접경구역은 소란이 잦아서…", IN);
npc("hz_grocer", "잡화상 주인", -45.4, 2, "commoner", "merchant", "border",
  "잡화는 다 있소. 구경하시오.", IN);
npc("hz_rice", "미곡상 주인", 45.4, -30, "commoner", "merchant", "border",
  "올해 쌀값이 올랐소. 미리 사 두시오.", IN);
npc("hz_fish", "어물전 주인", 45.4, 2, "commoner", "merchant", "border",
  "서호에서 갓 잡은 생선이오!", IN);
npc("hz_cake", "떡집 주인", 45.4, 34, "commoner", "merchant", "border",
  "따끈한 떡 사 가시오.", IN);
npc("hz_debtor", "빚쟁이 상인", -42, 30, "commoner", "merchant", "border",
  "도박장 빚이… 흑호도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 });
npc("hz_gisaeng", "기녀 홍련", -117.4, -30, "commoner", "gisaeng", "alley",
  "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호.", IN);
npc("hz_gambling_host", "흑호도박장 주인", -117.4, 2, "sapa", "gambling_host", "alley",
  "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?", IN);
npc("hz_blackmarket", "암시장 상인", -76.6, -30, "sapa", "informant", "alley",
  "없는 물건은 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?", IN);
npc("hz_haomen", "하오문 정보상", -76.6, 34, "sapa", "informant", "alley",
  "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지.", IN);
npc("hz_station", "역참지기", 20.4, 112, "commoner", "station_keeper", "gate",
  "역참이오. 말 빌리려면 성문 밖 표지로 가시오.", IN);
npc("hz_stable", "마방 주인", -20.4, 112, "commoner", "merchant", "gate",
  "좋은 말이 많소. 여물도 팝니다.", IN);
npc("hz_warehouse", "운하창고지기", 121.4, -64, "commoner", "merchant", "canal",
  "철광석이며 비단이며, 운하로 들어온 짐이 다 여기 있소.", IN);
npc("hz_tavern", "나루터주막 주인", 121.4, 8, "commoner", "innkeeper", "canal",
  "뱃사람들 술집이오. 한 잔 하시겠소?", IN);
npc("hz_resident_kim", "김씨", 42, 80.5, "commoner", "resident", "residential",
  "이웃집이랑 담장 때문에 다투는 중이오…", { wanderRadius: 0.8 });
npc("hz_elder", "동네 노인", 0, 80, "commoner", "resident", "residential",
  "청운서점에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 });
// 생성 건물 주인 (실내)
let ownerIdx = 0;
const OWNER_LINE = {
  inn: "어서 오시오. 방도 있고 술도 있소.", restaurant: "맛은 보장하오. 앉으시오.",
  tea: "차 한 잔 하시겠소?", pharmacy: "약재는 신선한 것만 쓰오.",
  cloth: "천 구경하시오.", silk: "항주 비단이오. 만져 보시오.",
  pawn: "무엇을 맡기시겠소?", smithy: "검 벼리는 건 맡기시오.",
  book: "책 구경하시오.", shop: "구경하시오. 없는 게 없소.",
  gisaeng: "호호, 처음 오셨나요?", gambling: "판돈만 있으면 환영이오.",
  house: "무슨 일이시오?",
};
for (const o of generatedOwners) {
  const doorDir = o.rotationY === E ? [1, 0] : o.rotationY === W ? [-1, 0]
    : o.rotationY === N ? [0, -1] : [0, 1];
  const role = o.zone === "alley" ? "sapa" : "commoner";
  const job = o.facility === "inn" ? "innkeeper" : o.facility === "pharmacy" ? "pharmacist"
    : o.facility === "smithy" ? "smith" : o.facility === "gisaeng" ? "gisaeng"
    : o.facility === "gambling" ? "gambling_host" : o.facility === "house" ? "resident" : "merchant";
  npc(`hz_owner${ownerIdx++}`, `${o.sign} 주인`,
    +(o.x - doorDir[0] * 1.6).toFixed(1), +(o.z - doorDir[1] * 1.6).toFixed(1),
    role, job, o.zone, OWNER_LINE[o.facility] || "어서 오시오.", IN);
}
// 거리 동선: 구역별 순찰·행상·짐꾼·왈패 (접경에서는 양쪽이 섞인다)
const routeNpc = (id, name, role, job, zone, line, route, speed = 1.4) =>
  npc(id, name, route[0][0], route[0][1], role, job, zone, line, { route, speed });
routeNpc("hz_patrol1", "순찰 관졸", "martial", "patrol", "orthodox",
  "정파구역 순찰 중이오. 소란 피우면 바로 잡아가오.",
  [[2, -100], [2, -62], [-2, -62], [-2, -100]], 1.5);
routeNpc("hz_patrol2", "순찰 관졸", "martial", "patrol", "border",
  "접경구역 시전을 돌고 있소. 사파 왈패들 조심하시오.",
  [[-56, 18], [56, 18], [56, 14], [-56, 14]], 1.5);
routeNpc("hz_patrol3", "순찰 관졸", "martial", "patrol", "orthodox",
  "북문에서 관아까지 도는 길이오.",
  [[-56, -100], [56, -100], [56, -104], [-56, -104]], 1.5);
routeNpc("hz_patrol4", "순찰 관졸", "martial", "patrol", "gate",
  "남문 일대를 지키고 있소.",
  [[-24, 104], [24, 104], [24, 118], [-24, 118]], 1.4);
routeNpc("hz_ally_disciple", "무림맹 제자", "martial", "patrol", "border",
  "무림맹에서 접경구역을 살피라 보내셨소.",
  [[0, -54], [0, 62], [4, 62], [4, -54]], 1.6);
routeNpc("hz_escort2", "표사", "martial", "escort", "border",
  "표물을 나루터까지 호위하는 길이오.",
  [[56, -100], [56, -28], [84, -28], [100, -28], [100, 8]], 1.6);
routeNpc("hz_porter1", "짐꾼", "commoner", "porter", "border",
  "짐이 무겁소… 역참까지만 가면 되오.",
  [[-28, -44], [0, -44], [0, 104], [8, 104]], 1.3);
routeNpc("hz_porter2", "짐꾼", "commoner", "porter", "canal",
  "창고에서 시전까지 짐을 나르는 중이오.",
  [[100, -64], [84, -64], [56, -64], [56, -44], [28, -44]], 1.3);
routeNpc("hz_porter3", "짐꾼", "commoner", "porter", "canal",
  "선착장 짐이 산더미요.",
  [[104, 68], [100, 34], [84, 34], [56, 34]], 1.3);
routeNpc("hz_merchant_route", "행상인", "commoner", "merchant", "gate",
  "항주 시전은 물건이 좋아서 멀리서도 온다오.",
  [[0, 118], [0, -44], [-28, -44], [-28, 18], [0, 18]], 1.2);
routeNpc("hz_boatman", "뱃사공", "commoner", "boatman", "canal",
  "표물 실은 배는 내가 맡소. 나루터 짐 두 개만 실어다 주면 값을 치르리다.",
  [[100, 16], [100, -20], [100, -56]], 1.1);
routeNpc("hz_beggar", "개방 거지", "beggar", "beggar", "border",
  "헤헤, 항주 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
  [[6, 24], [6, -40], [-6, -40], [-6, 24]], 1.2);
routeNpc("hz_sapa1", "사파 왈패", "sapa", "sapa", "alley",
  "여긴 우리 구역이오. 조용히 지나가시오.",
  [[-97, -44], [-97, 62]], 1.2);
routeNpc("hz_sapa2", "사파 왈패", "sapa", "sapa", "border",
  "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
  [[-24, 18], [24, 18], [24, 22], [-24, 22]], 1.3);
routeNpc("hz_border_thug", "소란꾼 왈패", "sapa", "sapa", "border",
  "시전 자리세는 내가 걷는다! 비켜!",
  [[-12, 14], [12, 14], [12, 24], [-12, 24]], 1.5);
routeNpc("hz_traveler1", "여행객", "commoner", "traveler", "gate",
  "서호 구경 왔소. 항주가 과연 천하의 낙원이오.",
  [[0, 120], [0, -96]], 1.4);
routeNpc("hz_traveler2", "여행객", "commoner", "traveler", "canal",
  "운하 배를 타고 소주까지 갈 생각이오.",
  [[100, 34], [56, 34], [0, 34], [0, 104]], 1.3);
routeNpc("hz_kid", "아이", "commoner", "resident", "border",
  "당과 사 주세요!",
  [[-6, -40], [6, -40], [6, 44], [-6, 44]], 1.8);
routeNpc("hz_scholar", "서생", "commoner", "traveler", "orthodox",
  "과거 보러 가는 길이오. 청풍다루 차가 좋다더군.",
  [[4, -104], [4, -44], [4, 18], [4, 78]], 1.1);
routeNpc("hz_monk", "승려", "martial", "traveler", "orthodox",
  "아미타불. 사당에 들렀다 가는 길이오.",
  [[-56, -104], [-56, -74], [0, -74], [0, -44]], 1.1);
// 배회 NPC: 구역마다 사람 밀도를 만든다
const WANDER = [
  // [zone, role, job, 이름, 대사, 중심x, 중심z, 수]
  ["orthodox", "commoner", "resident", "주민", "관아 앞은 늘 조용하오.", -42, -74, 4],
  ["orthodox", "martial", "traveler", "무림인", "무림맹 지부에 볼일이 있소.", 42, -74, 3],
  ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -42, 48, 5],
  ["border", "commoner", "merchant", "행상인", "물건 보시오, 물건!", 42, 48, 4],
  ["border", "sapa", "sapa", "사파 왈패", "접경구역에선 서로 건드리지 않는 게 규칙이오.", -42, -14, 2],
  ["alley", "sapa", "sapa", "사파 왈패", "할렘가 밤은 길소.", -97, 48, 4],
  ["alley", "commoner", "resident", "주민", "밤에는 시끄럽소…", -97, 90, 4],
  ["canal", "commoner", "boatman", "뱃사람", "운하 물살이 잔잔하오.", 100, -90, 3],
  ["canal", "commoner", "porter", "짐꾼", "짐이 끝이 없소.", 108, 90, 3],
  ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", -28, 90, 5],
  ["residential", "commoner", "resident", "주민", "이웃이랑 정답게 지내오.", 56, 90, 5],
  ["residential_east", "commoner", "resident", "주민", "운하 건너 동쪽은 조용하오.", 118, -20, 4],
  ["gate", "commoner", "traveler", "여행객", "항주에 막 도착했소.", 10, 118, 3],
];
let wanderIdx = 0;
for (const [zone, role, job, name, line, cx, cz, count] of WANDER)
  for (let i = 0; i < count; i++)
    npc(`hz_wander${wanderIdx++}`, name,
      +(cx + (rand() - 0.5) * 24).toFixed(1), +(cz + (rand() - 0.5) * 20).toFixed(1),
      role, job, zone, line, { wanderRadius: 4 + rand() * 3 });
npc("hz_thief", "현상수배범 흑삼", -97, 58, "sapa", "wanted", "alley",
  "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a });
npc("hz_beggar2", "거지", -10, -92, "beggar", "beggar", "orthodox",
  "관아 앞이 목이 좋소…", { wanderRadius: 3 });
npc("hz_fisher", "어부", 86, -36, "commoner", "boatman", "canal",
  "운하 고기는 새벽에 잡아야 맛있소.", { wanderRadius: 2.5 });

// ----- 의뢰 12종 (구역별: 정파 의무 / 사파 뒷거래 / 접경 충돌·정보전 / 운하·주거·역참) -----
const quests = [
  { id: "hz_office_bounty", title: "관아 현상금: 흑삼", source: "office", giver: "hz_officer",
    desc: "현상수배범 흑삼이 서쪽 사파구역에 숨어 있소. 제압해서 보고하면 현상금을 주지.",
    stages: [
      { type: "defeat", target: "hz_thief", text: "사파구역의 현상수배범 흑삼을 제압하라",
        doneText: "흑삼을 제압했다. 관아에 보고하자." },
      { type: "talk", target: "hz_officer", text: "관졸 장두에게 보고하라" }],
    reward: { gold: 80, standing: 10, gratitude: 10, reason: "현상수배범을 잡아 줌" } },
  { id: "hz_ally_patrol", title: "무림맹 순찰: 시전 소란꾼", source: "ally", giver: "hz_ally_clerk",
    desc: "접경구역 시전 광장에서 사파 왈패가 자리세를 걷으며 소란을 피운다오. 제압해 주시오.",
    stages: [
      { type: "defeat", target: "hz_border_thug", text: "시전 광장의 소란꾼 왈패를 제압하라",
        doneText: "소란꾼을 제압했다. 시전이 조용해졌다." },
      { type: "talk", target: "hz_ally_clerk", text: "무림맹 집사에게 보고하라" }],
    reward: { gold: 55, standing: 9, gratitude: 12, reason: "시전 소란을 잠재워 줌" } },
  { id: "hz_bureau_delivery", title: "표국 표물 전달", source: "bureau", giver: "hz_bureau_chief",
    desc: "운하 나루터 뱃사공에게 이 표물을 전해 주시오. 열어 보지 않는 게 신용이오.",
    stages: [
      { type: "talk", target: "hz_boatman", text: "운하 나루터 뱃사공에게 표물을 전달하라",
        doneText: "뱃사공: “위풍표국 표물이군. 배에 실어 두겠소.”" },
      { type: "talk", target: "hz_bureau_chief", text: "위풍표국주에게 돌아가 보고하라" }],
    reward: { gold: 60, credit: 6, gratitude: 15, reason: "표물을 무사히 전달해 줌" },
    openable: { gold: 35, creditLoss: 8, rewardGold: 15 } },
  { id: "hz_inn_jade", title: "객잔 주인의 옥패", source: "inn", giver: "hz_innkeeper",
    desc: "술값 대신 사파구역 홍련기루 기녀에게 옥패를 맡겼는데, 창피해서 못 찾으러 가겠소. 대신 받아다 주시오.",
    stages: [
      { type: "talk", target: "hz_gisaeng", text: "홍련기루 기녀에게 옥패를 받아 오라",
        doneText: "기녀 홍련: “옥패 여기 있어요. 주인께 술 좀 줄이라 전해 주세요, 호호.”" },
      { type: "talk", target: "hz_innkeeper", text: "서호객잔 주인에게 옥패를 돌려주라" }],
    reward: { gold: 45, standing: 6, gratitude: 18, reason: "옥패를 찾아 줌" } },
  { id: "hz_pharmacy_herb", title: "약방 약초 캐기", source: "pharmacy", giver: "hz_pharmacist",
    desc: "운하 기슭에 자라는 약초 세 뿌리만 캐다 주시오. 다리 근처 기슭길에 많소.",
    stages: [
      { type: "collect", target: "hangzhou_herb", count: 3, text: "운하 기슭에서 약초를 캐라" },
      { type: "talk", target: "hz_pharmacist", text: "인화약방 주인에게 약초를 건네라" }],
    reward: { gold: 50, standing: 4, gratitude: 12, reason: "약초를 캐다 줌" } },
  { id: "hz_smith_ore", title: "대장간 철광석", source: "smithy", giver: "hz_smith",
    desc: "운하창고에 철광석이 들어왔다더군. 창고지기에게 받아다 주시오.",
    stages: [
      { type: "talk", target: "hz_warehouse", text: "운하창고지기에게 철광석을 받아 오라",
        doneText: "창고지기: “백련대장간 몫 철광석이오. 무거우니 조심하시오.”" },
      { type: "talk", target: "hz_smith", text: "대장장이에게 철광석을 건네라" }],
    reward: { gold: 55, standing: 3, gratitude: 10, reason: "철광석을 받아다 줌" } },
  { id: "hz_alley_letter", title: "할렘가 밀서", source: "alley", giver: "hz_blackmarket",
    desc: "이 밀서를 흑호도박장 주인에게 전하시오. 열어 보면… 뭐, 신용 문제지.",
    stages: [
      { type: "talk", target: "hz_gambling_host", text: "흑호도박장 주인에게 밀서를 전하라",
        doneText: "도박장 주인: “…읽었소. 답은 없다고 전하시오.”" },
      { type: "talk", target: "hz_blackmarket", text: "암시장 상인에게 돌아가라" }],
    reward: { gold: 65, standing: -3, credit: 5, gratitude: 8, reason: "밀서를 전해 줌" },
    openable: { gold: 40, creditLoss: 10, rewardGold: 10 } },
  { id: "hz_alley_debt", title: "도박장 빚 독촉", source: "alley", giver: "hz_gambling_host",
    desc: "접경구역 빚쟁이 상인이 도박 빚을 안 갚고 있소. 갚을 생각이 있는지 알아보고 오시오.",
    stages: [
      { type: "talk", target: "hz_debtor", text: "빚쟁이 상인에게 빚 이야기를 꺼내라",
        doneText: "빚쟁이 상인: “조금만… 조금만 기다려 달라 전해 주시오.”" },
      { type: "talk", target: "hz_gambling_host", text: "흑호도박장 주인에게 전하라" }],
    reward: { gold: 50, standing: -2, credit: 4, gratitude: 6, reason: "빚 독촉을 전해 줌" } },
  { id: "hz_info_war", title: "정보전: 개방과 하오문", source: "alley", giver: "hz_haomen",
    desc: "개방 거지가 사파구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지.",
    stages: [
      { type: "talk", target: "hz_beggar", text: "개방 거지에게 소문을 사 오라",
        doneText: "개방 거지: “헤헤, 하오문이 궁금해하는 건 다 알아요. 이리 주시오.”" },
      { type: "talk", target: "hz_haomen", text: "하오문 정보상에게 소문을 전하라" }],
    reward: { gold: 55, credit: 5, gratitude: 8, reason: "개방 소문을 사다 줌" } },
  { id: "hz_canal_cargo", title: "나루터 짐 싣기", source: "canal", giver: "hz_boatman",
    desc: "나루터에 짐 두 개가 남아 있소. 실어다 주면 값을 치르리다.",
    stages: [
      { type: "collect", target: "hangzhou_cargo", count: 2, text: "나루터 짐을 모아 오라" },
      { type: "talk", target: "hz_boatman", text: "뱃사공에게 짐을 건네라" }],
    reward: { gold: 45, credit: 3, gratitude: 10, reason: "나루터 짐을 실어 줌" } },
  { id: "hz_resident_book", title: "노인의 책 심부름", source: "residential", giver: "hz_elder",
    desc: "정파구역 청운서점에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…",
    stages: [
      { type: "talk", target: "hz_bookseller", text: "청운서점 주인에게 책을 받아 오라",
        doneText: "서점 주인: “노인장 책이오. 조심히 들고 가시오.”" },
      { type: "talk", target: "hz_elder", text: "동네 노인에게 책을 건네라" }],
    reward: { gold: 25, standing: 5, gratitude: 14, reason: "책 심부름을 해 줌" } },
  { id: "hz_gate_escort", title: "상회 짐 호위", source: "border", giver: "hz_merchant_chief",
    desc: "남문 역참까지 짐이 무사히 닿았는지 확인해 주시오. 접경구역은 소란이 잦아서…",
    stages: [
      { type: "talk", target: "hz_station", text: "역참지기에게 짐 도착을 확인하라",
        doneText: "역참지기: “금호상회 짐, 무사히 도착했소.”" },
      { type: "talk", target: "hz_merchant_chief", text: "금호상회 행수에게 보고하라" }],
    reward: { gold: 50, credit: 5, gratitude: 10, reason: "짐 도착을 확인해 줌" } },
];

const hangzhou = {
  id: "hangzhou",
  bounds: { minX: -140, maxX: 140, minZ: -135, maxZ: 140 },
  ground: { w: 304, d: 299, color: 0x86a860, x: 0, z: 2 },
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -28, maxX: 28, minZ: 100, maxZ: 140,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "orthodox", name: "정파구역·관아 거리", kind: "orthodox", minX: -132, maxX: 84, minZ: -126, maxZ: -58,
      desc: "관아·무림맹 지부·표국·서점. 범죄를 저지르면 관졸이 바로 개입한다." },
    { id: "alley", name: "사파구역·할렘가", kind: "alley", minX: -132, maxX: -62, minZ: -58, maxZ: 124,
      desc: "기루·도박장·암시장·하오문. 정파의 눈이 적지만 사파의 규칙이 있다." },
    { id: "border", name: "접경구역·시전 거리", kind: "border", minX: -62, maxX: 84, minZ: -58, maxZ: 66,
      desc: "시전·객잔·주루. 정파와 사파가 섞이는 완충지대라 소문이 양쪽으로 번진다." },
    { id: "canal", name: "운하·나루터", kind: "canal", minX: 84, maxX: 104, minZ: -126, maxZ: 124,
      desc: "운하와 창고, 뱃사공. 다리 일곱 곳에서만 건넌다." },
    { id: "residential_east", name: "주거구역·운하 동쪽", kind: "residential", minX: 104, maxX: 132, minZ: -126, maxZ: 124,
      desc: "운하 건너 민가와 창고. 조용한 동쪽 골목." },
    { id: "residential", name: "주거구역·남쪽 골목", kind: "residential", minX: -62, maxX: 84, minZ: 66, maxZ: 124,
      desc: "민가와 우물·서당. 이름 없는 집은 문이 닫혀 있다." },
  ],
  roads, elements, props, npcs, quests,
  travelPoint: { x: 0, z: 132 },
  exits: [{ dir: "south", x: 0, z: 138 }, { dir: "north", x: 0, z: -133 },
    { dir: "west", x: -138, z: 34 }, { dir: "east", x: 138, z: 34 }],
  spawnPoints: { start: { x: 0, z: 132 } },
  palette: { wall: 0xe8dcc0, roof: 0x4a4a55, leaf: 0x4e8a44, rock: 0x8a8a90 },
};

// 생성 검증: 건물 겹침·구역 밖 NPC·의뢰 대상 존재
const buildings = elements.filter((e) => e.kind === "hall");
for (let i = 0; i < buildings.length; i++) for (let j = i + 1; j < buildings.length; j++) {
  const a = buildings[i], b = buildings[j];
  const aw = (a.rotationY && Math.abs(Math.sin(a.rotationY)) > 0.5) ? a.d : a.w;
  const ad = (a.rotationY && Math.abs(Math.sin(a.rotationY)) > 0.5) ? a.w : a.d;
  const bw = (b.rotationY && Math.abs(Math.sin(b.rotationY)) > 0.5) ? b.d : b.w;
  const bd = (b.rotationY && Math.abs(Math.sin(b.rotationY)) > 0.5) ? b.w : b.d;
  if (Math.abs(a.x - b.x) < (aw + bw) / 2 - 0.2 && Math.abs(a.z - b.z) < (ad + bd) / 2 - 0.2)
    console.warn(`건물 겹침: ${a.sign || "무명"}(${a.x},${a.z}) vs ${b.sign || "무명"}(${b.x},${b.z})`);
}
const npcIds = new Set(npcs.map((n) => n.id));
for (const q of quests) {
  if (!npcIds.has(q.giver)) throw new Error(`의뢰 ${q.id}: giver ${q.giver} 없음`);
  for (const st of q.stages)
    if (st.type !== "collect" && !npcIds.has(st.target))
      throw new Error(`의뢰 ${q.id}: target ${st.target} 없음`);
}

const path = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(path, "utf8"));
const idx = data.layouts.findIndex((l) => l.id === "hangzhou");
if (idx >= 0) data.layouts[idx] = hangzhou; else data.layouts.push(hangzhou);
writeFileSync(path, JSON.stringify(data, null, 1) + "\n");
const named = buildings.filter((e) => e.sign).length;
console.log(`hangzhou: bounds 280x275 (면적 ${(280 * 275 / (88 * 84)).toFixed(1)}배) ` +
  `buildings named-open=${named} closed=${buildings.length - named} ` +
  `stalls=${elements.filter((e) => e.kind === "stall").length} npcs=${npcs.length} ` +
  `quests=${quests.length} zones=${hangzhou.zones.length} props=${props.length} roads=${roads.length}`);
