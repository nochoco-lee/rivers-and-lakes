// 항주 도시 레이아웃 생성기 (2026-12-27, 도시 레퍼런스 거점).
// data/hub-layouts.json의 hangzhou 항목만 다시 쓴다. 다른 거점은 건드리지 않는다.
// 패턴 설명: docs/hub-reference-city.md
// 사용법: node tools/gen-hangzhou.mjs && node tools/embed-hub-layouts.mjs
import { readFileSync, writeFileSync } from "node:fs";

const PI = Math.PI;
const E = Math.PI / 2;   // 문이 동쪽(+x)을 향함
const W = -Math.PI / 2;  // 문이 서쪽(-x)을 향함
const N = Math.PI;       // 문이 북쪽(-z)을 향함
// 문 방향: 로컬 +z가 회전 후 향하는 쪽. rotationY 0=남, PI/2=동, -PI/2=서, PI=북.

const elements = [];
const hall = (sign, facility, x, z, w, d, h, rotationY, zone, wallColor, roofColor) =>
  elements.push({ kind: "hall", sign, facility, x, z, w, d, h,
    ...(rotationY ? { rotationY } : {}), zone, wallColor, roofColor });
const closed = (x, z, w, d, h, zone, wallColor = 0xd8c8a8, roofColor = 0x5a5a66) =>
  elements.push({ kind: "hall", x, z, w, d, h, zone, wallColor, roofColor });
const wall = (x, z, w, d) =>
  elements.push({ kind: "wall", x, z, w, d, h: 4.5, color: 0x9a8a76 });

// ----- 성벽·성문·망루 -----
wall(0, -36, 82, 1.6); wall(-40, 0, 1.6, 73.6); wall(40, 0, 1.6, 73.6);
wall(-21.5, 36, 37, 1.6); wall(21.5, 36, 37, 1.6); // 남문 틈 x -3..3
elements.push({ kind: "gate", x: 0, z: 36, sign: "항주 남문", color: 0xa03a2a });
for (const [x, z] of [[-40, -36], [40, -36], [-40, 36], [40, 36]])
  closed(x, z, 4, 4, 6, "gate", 0xa89880, 0x4a4a55); // 망루 (이름 없음=닫힌 문)

// ----- 운하 (다리 3곳에서만 건넌다) -----
elements.push({ kind: "canal", x: 30, z: 0, w: 6, d: 72, bridges: [-18, 2, 22] });

// ----- 관아 거리 (북쪽) -----
hall("항주 관아", "office", 0, -31, 14, 7, 4.6, 0, "office", 0xe4d8bc, 0x6a4a3a);
hall("무림맹 지부", "office", -16, -31, 10, 6, 4.0, 0, "office", 0xdce4da, 0x4a6a5a);
hall("청운서점", "book", 16, -31, 9, 6, 3.6, 0, "office", 0xe8dcc0, 0x5a6a7a);
hall("성황사당", "shrine", -16, -25, 7, 5, 3.4, 0, "office", 0xd8c8b0, 0x7a4a3a);
closed(-28, -31, 8, 6, 3.4, "office"); closed(-36, -31, 6, 6, 3.2, "office");
closed(23.5, -31, 6, 6, 3.4, "office");
closed(-28, -20, 7, 6, 3.2, "office"); closed(24, -21.5, 6, 6, 3.2, "market");

// ----- 시전 대로 서쪽 (문이 동쪽 대로를 향함) -----
hall("서호객잔", "inn", -9, -13, 10, 6, 3.8, E, "market", 0xe8dcc0, 0x8a4a3a);
hall("취선루", "restaurant", -9, -4.5, 7, 6, 4.0, E, "market", 0xe4d0b8, 0xa03a2a);
hall("인화약방", "pharmacy", -9, 9, 8, 6, 3.5, E, "market", 0xdce8d0, 0x4a7a4a);
hall("백련대장간", "smithy", -9, 17, 6, 6, 3.4, E, "market", 0xc8b8a8, 0x4a3a34);
// ----- 시전 대로 동쪽 (문이 서쪽 대로를 향함) -----
hall("청풍다루", "tea", 9, -13, 8, 6, 3.6, W, "market", 0xd8e4d4, 0x4a7a5a);
hall("포목점", "cloth", 9, -5, 7, 6, 3.4, W, "market", 0xe8dcc8, 0x6a5a7a);
hall("항주비단상", "silk", 9, 9, 8, 6, 3.7, W, "market", 0xe4d4e0, 0x7a4a6a);
hall("전당포", "pawn", 9, 17, 6, 6, 3.3, W, "market", 0xd0c4a8, 0x5a4a3a);
// ----- 시전 2열 서쪽 -----
hall("위풍표국", "bureau", -19, -13, 11, 7, 3.8, E, "market", 0xdcc8a8, 0x5a4632);
hall("잡화상", "shop", -19, -4, 7, 6, 3.3, E, "market", 0xe0d0b0, 0x6a5a44);
hall("미곡상", "shop", -19, 9, 8, 6, 3.4, E, "market", 0xe4d8b8, 0x7a6a3a);
closed(-19, 17, 6, 7, 3.2, "market");
// ----- 시전 2열 동쪽 -----
hall("항주잡화", "shop", 19, -13, 9, 6, 3.5, W, "market", 0xe8dcc0, 0x5a6a5a);
hall("어물전", "shop", 19, -4, 7, 6, 3.3, W, "market", 0xd4e0e4, 0x4a6a7a);
hall("떡집", "shop", 19, 9, 7, 6, 3.2, W, "market", 0xf0e4cc, 0xb07a4a);
closed(19, 17, 6, 7, 3.2, "market");

// ----- 할렘가 (서쪽 뒷골목, 사파 구역) -----
hall("홍련기루", "gisaeng", -35, 10, 9, 6, 4.0, E, "alley", 0x6a4a52, 0x8a2a3a);
hall("흑호도박장", "gambling", -35, 20, 8, 6, 3.6, E, "alley", 0x5e4a52, 0x3d2f3a);
hall("암시장", "blackmarket", -25, 10, 8, 6, 3.4, W, "alley", 0x655040, 0x3a2f3a);
closed(-25, 20, 6, 7, 3.1, "alley", 0x8a7a68, 0x4a4048);
closed(-35, 29, 7, 6, 3.1, "alley", 0x8a7a68, 0x4a4048);
closed(-25, 29, 6, 6, 3.0, "alley", 0x94826c, 0x4a4048);

// ----- 남문·역참 -----
hall("역참", "station", 10, 30, 8, 6, 3.6, W, "gate", 0xdcc8a8, 0x6a4a3a);
hall("마방", "station", -10, 30, 8, 6, 3.4, E, "gate", 0xd0bc98, 0x5a4632);
closed(-19, 30, 6, 6, 3.2, "gate");

// ----- 주거 골목 (남동쪽) -----
hall("김씨네", "house", 17, 29, 7, 5, 3.2, N, "residential", 0xe8dcc0, 0x6a5a44);
closed(24, 29, 6, 5, 3.1, "residential");
closed(16, 34, 6, 4, 3.0, "residential"); closed(24, 34, 6, 4, 3.0, "residential");

// ----- 운하 동쪽 기슭 (나루터) -----
hall("운하창고", "warehouse", 36.5, -24, 9, 6, 3.8, W, "canal", 0xcbb894, 0x5a4632);
closed(36.5, -12, 6, 8, 3.3, "canal");
hall("나루터주막", "inn", 36.5, 10, 8, 6, 3.4, W, "canal", 0xe0d0b0, 0x7a4a3a);
closed(36.5, 26, 6, 8, 3.2, "canal");

// ----- 노점 (시전 거리) -----
const stall = (sign, x, z, color) =>
  elements.push({ kind: "stall", sign, x, z, w: 2.4, d: 1.4, h: 0.9, color });
stall("과일노점", -5.2, -17.5, 0xb05a3a); stall("꽃노점", 5.2, -17.5, 0xc26a8a);
stall("만두노점", -5.2, 6.5, 0xd9a44e); stall("차노점", 5.2, 6.5, 0x6a9a5a);
stall("부채노점", -5.2, 13.5, 0x7a8ab8); stall("당과노점", 5.2, 13.5, 0xd94f6a);
stall("약재노점", -14, -22.5, 0x5a8a4a); stall("생선노점", 14, 4.8, 0x5a8ab0);

elements.push({ kind: "signpost", x: 3.5, z: 40 });

const roads = [
  { x: 0, z: 0, w: 7, d: 74, color: 0xcbb98a },        // 남북 대로
  { x: 0, z: 2, w: 82, d: 6, color: 0xc4b184 },        // 동서 대로 (운하 다리)
  { x: 0, z: -20, w: 82, d: 5, color: 0xcbb98a },      // 북쪽 거리
  { x: 8, z: 22, w: 64, d: 5, color: 0xcbb98a },       // 남쪽 거리 (운하 다리)
  { x: -30, z: 17, w: 4, d: 34, color: 0x9a8a76 },     // 할렘가 골목
  { x: 25, z: 0, w: 3.5, d: 70, color: 0xb8a888 },     // 운하 서쪽 기슭길
  { x: 34.8, z: 0, w: 3, d: 70, color: 0xb8a888 },     // 운하 동쪽 기슭길
  { x: 0, z: -25.5, w: 24, d: 4, color: 0xd4c49a },    // 관아 앞 광장
  { x: 0, z: 31, w: 15, d: 9, color: 0xd4c49a },       // 남문 안 광장
  { x: 0, z: 40, w: 6, d: 9, color: 0xcbb98a },        // 성문 밖 길
  { x: 14, z: 27, w: 3.5, d: 14, color: 0xbfae8c },    // 주거 골목
  { x: -14, z: 2, w: 3.5, d: 44, color: 0xbfae8c },    // 시전 서쪽 이면길
  { x: 14, z: 2, w: 3.5, d: 44, color: 0xbfae8c },     // 시전 동쪽 이면길
];

const props = [];
const prop = (kind, x, z, extra = {}) => props.push({ kind, x, z, ...extra });
for (const z of [-28, -18, -8, 8, 18, 28]) { prop("lantern", -4.2, z); prop("lantern", 4.2, z); }
for (const z of [8, 16, 24]) prop("lantern", -30, z, { color: 0xd94f3d }); // 할렘가 붉은 등
for (const [x, z] of [[-13, -27], [13, -27], [-24, -24], [22, -25], [-5, 33], [5, 33],
  [20, 33], [25, -30], [25, 30], [-38, -14], [38, 18]])
  prop("tree", x, z, { color: 0x4e8a44 });
for (const [x, z] of [[-14.5, -17], [-14.5, -9], [33.8, -19], [33.8, -29], [-6.5, 24], [6.5, 25]])
  prop("crate", x, z);
for (const [x, z] of [[-13.8, -15], [34.2, -16], [-27.5, 15], [12.5, 25.5]])
  prop("jar", x, z);
prop("cart", -4.5, 26); prop("cart", 24.5, -2); prop("cart", -28, 33.5, { rotationY: 0.6 });
prop("well", 20.5, 25.5); prop("well", -30, 3);
prop("boat", 30, -10); prop("boat", 30, 14);
prop("banner", -4.5, 34.5); prop("banner", 4.5, 34.5, { color: 0x3a5a8a });
prop("banner", -8, -26.5, { color: 0x3a5a8a }); prop("banner", 8, -26.5);
// 약방 의뢰 수집물: 운하 기슭 약초
for (const [x, z] of [[25.2, -27], [25.2, -13], [25.2, -6], [25.2, 12], [25.2, 27],
  [25.2, 32], [34.6, -4], [34.6, 17]])
  prop("herb", x, z, { tag: "hangzhou_herb", label: "운하 약초" });

// NPC: 실내 주인은 카운터 뒤(wanderRadius 작게), 거리의 사람은 동선(route)/배회
const npcs = [];
const npc = (id, name, x, z, role, job, zone, line, extra = {}) =>
  npcs.push({ id, name, x, z, role, job, zone, line, ...extra });
const IN = { wanderRadius: 0.6 };
// 실내
npc("hz_officer", "관졸 장두", 2, -33.5, "martial", "officer", "office",
  "항주 관아다. 현상수배범 흑삼이 할렘가에 숨어 있다더군. 잡아 오면 현상금을 주지.", IN);
npc("hz_clerk", "관아 서리", -3, -33.5, "commoner", "clerk", "office",
  "호적이며 세금이며, 서류가 산더미요…", IN);
npc("hz_ally_master", "무림맹 지부장", -16, -33.4, "martial", "ally_master", "office",
  "무림맹 항주 지부요. 정파의 일이라면 돕겠소.", IN);
npc("hz_bookseller", "서점 주인", 16, -33.4, "commoner", "merchant", "office",
  "무공 비급은 없소. 시집과 지리지는 많지요.", IN);
npc("hz_shrine_keeper", "사당지기", -16, -26.6, "commoner", "shrine_keeper", "office",
  "성황님께 소원을 빌어 보시게.", IN);
npc("hz_innkeeper", "서호객잔 주인", -11.4, -13, "commoner", "innkeeper", "market",
  "어서 오시오. 방도 있고 술도 있소. 한데 내 옥패를 기루에 맡긴 뒤로…", IN);
npc("hz_waiter", "점소이", -8, -10.5, "commoner", "waiter", "market",
  "주문하시겠어요? 항주 소문이라면 제가 다 압니다!", { wanderRadius: 1.4 });
npc("hz_restaurant", "취선루 주인", -11.4, -4.5, "commoner", "restaurant_host", "market",
  "취선루의 동파육은 항주 제일이오.", IN);
npc("hz_pharmacist", "인화약방 주인", -11.4, 9, "commoner", "pharmacist", "market",
  "운하 기슭 약초가 떨어졌소. 캐다 주면 값을 치르리다.", IN);
npc("hz_smith", "대장장이", -11.4, 17, "commoner", "smith", "market",
  "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지.", IN);
npc("hz_tea", "청풍다루 주인", 11.4, -13, "commoner", "tea_host", "market",
  "용정차 한 잔 하시겠소? 서호 물로 우렸소.", IN);
npc("hz_cloth", "포목점 주인", 11.4, -5, "commoner", "merchant", "market",
  "비단이며 무명이며, 없는 천이 없소.", IN);
npc("hz_silk", "비단상 주인", 11.4, 9, "commoner", "merchant", "market",
  "항주 비단은 천하제일이오. 만져 보시오.", IN);
npc("hz_pawn", "전당포 주인", 11.4, 17, "commoner", "merchant", "market",
  "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다.", IN);
npc("hz_bureau_chief", "위풍표국주", -21.8, -13, "martial", "bureau_chief", "market",
  "표물 맡길 일 있으면 위풍표국이오. 운하 나루터로 보낼 짐이 있는데…", IN);
npc("hz_escort1", "표사", -17, -10, "martial", "escort", "market",
  "표행 길은 험하오. 검을 갈고 있어야지.", { wanderRadius: 1.2 });
npc("hz_grocer", "잡화상 주인", -21.4, -4, "commoner", "merchant", "market",
  "잡화는 다 있소. 구경하시오.", IN);
npc("hz_rice", "미곡상 주인", -21.4, 9, "commoner", "merchant", "market",
  "올해 쌀값이 올랐소. 미리 사 두시오.", IN);
npc("hz_shop", "항주잡화 주인", 21.4, -13, "commoner", "merchant", "market",
  "우산이며 부채며, 항주 특산품이오.", IN);
npc("hz_fish", "어물전 주인", 21.4, -4, "commoner", "merchant", "market",
  "서호에서 갓 잡은 생선이오!", IN);
npc("hz_cake", "떡집 주인", 21.4, 9, "commoner", "merchant", "market",
  "따끈한 떡 사 가시오.", IN);
npc("hz_gisaeng", "기녀 홍련", -37.4, 10, "commoner", "gisaeng", "alley",
  "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호.", IN);
npc("hz_gambling_host", "흑호도박장 주인", -37.4, 20, "sapa", "gambling_host", "alley",
  "판돈만 있으면 누구든 환영이오. 밀서 같은 건 모르는 일이오.", IN);
npc("hz_blackmarket", "암시장 상인", -22.6, 10, "sapa", "informant", "alley",
  "없는 물건은 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?", IN);
npc("hz_station", "역참지기", 12.4, 30, "commoner", "station_keeper", "gate",
  "역참이오. 말 빌리려면 성문 밖 표지로 가시오.", IN);
npc("hz_stable", "마방 주인", -12.4, 30, "commoner", "merchant", "gate",
  "좋은 말이 많소. 여물도 팝니다.", IN);
npc("hz_warehouse", "운하창고지기", 38.7, -24, "commoner", "merchant", "canal",
  "철광석이며 비단이며, 운하로 들어온 짐이 다 여기 있소.", IN);
npc("hz_tavern", "나루터주막 주인", 38.7, 10, "commoner", "innkeeper", "canal",
  "뱃사람들 술집이오. 한 잔 하시겠소?", IN);
npc("hz_resident_kim", "김씨", 17, 30, "commoner", "resident", "residential",
  "이웃집이랑 담장 때문에 다투는 중이오…", { wanderRadius: 0.8 });
// 거리 동선·배회
npc("hz_patrol1", "순찰 관졸", 2, -26, "martial", "patrol", "market",
  "순찰 중이오. 시전에서는 소란 피우지 마시오.",
  { route: [[2, -26], [2, 32], [-2, 32], [-2, -26]], speed: 1.5 });
npc("hz_patrol2", "순찰 관졸", -20, 1, "martial", "patrol", "market",
  "동서 대로를 돌고 있소.",
  { route: [[-20, 1], [25, 1], [25, 3], [-20, 3]], speed: 1.5 });
npc("hz_escort2", "표사", -14, -13, "martial", "escort", "market",
  "표물을 나루터까지 호위하는 길이오.",
  { route: [[-14, -13], [0, -13], [0, 22], [25, 22], [25, 14]], speed: 1.6 });
npc("hz_porter1", "짐꾼", -14, -16, "commoner", "porter", "market",
  "짐이 무겁소… 역참까지만 가면 되오.",
  { route: [[-14, -16], [0, -16], [0, 30], [6, 30]], speed: 1.3 });
npc("hz_porter2", "짐꾼", 34.5, -17, "commoner", "porter", "canal",
  "창고에서 시전까지 짐을 나르는 중이오.",
  { route: [[34.5, -17], [34.5, -18], [20, -18], [0, -20], [-14, -17]], speed: 1.3 });
npc("hz_merchant_route", "행상인", 0, 34, "commoner", "merchant", "gate",
  "항주 시전은 물건이 좋아서 멀리서도 온다오.",
  { route: [[0, 34], [0, -24], [-14, -20], [-14, 2], [0, 2]], speed: 1.2 });
npc("hz_boatman", "뱃사공", 25, 16, "commoner", "boatman", "canal",
  "표물 실은 배는 내가 맡소. 표국에서 보낸 짐이 있으면 가져오시오.",
  { route: [[25, 16], [25, 6], [25, -6]], speed: 1.1 });
npc("hz_fisher", "어부", 25, -8, "commoner", "boatman", "canal",
  "운하 고기는 새벽에 잡아야 맛있소.", { wanderRadius: 2.5 });
npc("hz_beggar", "개방 거지", 4.5, 33, "beggar", "beggar", "gate",
  "헤헤, 항주 소문은 개방이 제일 빠르지요. 한 푼만 주시오.", { wanderRadius: 2.5 });
npc("hz_beggar2", "거지", -5, -23, "beggar", "beggar", "office",
  "관아 앞이 목이 좋소…", { wanderRadius: 3 });
npc("hz_sapa1", "사파 왈패", -30, 8, "sapa", "sapa", "alley",
  "여긴 우리 골목이오. 조용히 지나가시오.",
  { route: [[-30, 6], [-30, 28]], speed: 1.2 });
npc("hz_sapa2", "사파 왈패", -30, 16, "sapa", "sapa", "alley",
  "기루에 가려거든 돈부터 챙기시오.", { wanderRadius: 2 });
npc("hz_thief", "현상수배범 흑삼", -30, 24, "sapa", "wanted", "alley",
  "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.",
  { wanderRadius: 1.5, color: 0x3a2a3a });
npc("hz_traveler1", "여행객", 0, 38, "commoner", "traveler", "gate",
  "서호 구경 왔소. 항주가 과연 천하의 낙원이오.",
  { route: [[0, 38], [0, -25]], speed: 1.4 });
npc("hz_traveler2", "여행객", 24, 22, "commoner", "traveler", "canal",
  "운하 배를 타고 소주까지 갈 생각이오.",
  { route: [[24, 22], [0, 22], [0, 34]], speed: 1.3 });
npc("hz_kid", "아이", -4.2, -18, "commoner", "resident", "market",
  "당과 사 주세요!",
  { route: [[-4.2, -18], [4.2, -18], [4.2, 14], [-4.2, 14]], speed: 1.8 });
npc("hz_scholar", "서생", 4, -24, "commoner", "traveler", "office",
  "과거 보러 가는 길이오. 청풍다루 차가 좋다더군.",
  { route: [[4, -24], [4, -13], [4, 9], [4, 24]], speed: 1.1 });
npc("hz_monk", "승려", -16, -20, "martial", "traveler", "office",
  "아미타불. 사당에 들렀다 가는 길이오.",
  { route: [[-16, -20], [0, -20], [0, 10], [-5, 10]], speed: 1.1 });
npc("hz_resident1", "주민", 20, 27, "commoner", "resident", "residential",
  "우물물이 시원하오.", { wanderRadius: 3 });
npc("hz_resident2", "주민", -16, 27, "commoner", "resident", "alley",
  "할렘가 근처라 밤에는 시끄럽소…", { wanderRadius: 3 });

const quests = [
  { id: "hz_bureau_delivery", title: "표국 표물 전달", source: "bureau",
    giver: "hz_bureau_chief",
    desc: "운하 나루터 뱃사공에게 이 표물을 전해 주시오. 열어 보지 않는 게 신용이오.",
    stages: [
      { type: "talk", target: "hz_boatman", text: "운하 나루터 뱃사공에게 표물을 전달하라",
        doneText: "뱃사공: “위풍표국 표물이군. 배에 실어 두겠소.”" },
      { type: "talk", target: "hz_bureau_chief", text: "위풍표국주에게 돌아가 보고하라" },
    ],
    reward: { gold: 55, credit: 6, gratitude: 15, reason: "표물을 무사히 전달해 줌" },
    openable: { gold: 35, creditLoss: 8, rewardGold: 15 } },
  { id: "hz_pharmacy_herb", title: "약방 약초 캐기", source: "pharmacy",
    giver: "hz_pharmacist",
    desc: "운하 기슭에 자라는 약초 세 뿌리만 캐다 주시오. 다리 근처 기슭길에 많소.",
    stages: [
      { type: "collect", target: "hangzhou_herb", count: 3, text: "운하 기슭에서 약초를 캐라" },
      { type: "talk", target: "hz_pharmacist", text: "인화약방 주인에게 약초를 건네라" },
    ],
    reward: { gold: 45, standing: 4, gratitude: 12, reason: "약초를 캐다 줌" } },
  { id: "hz_office_bounty", title: "관아 현상금: 흑삼", source: "office",
    giver: "hz_officer",
    desc: "현상수배범 흑삼이 서쪽 할렘가에 숨어 있소. 제압해서 보고하면 현상금을 주지.",
    stages: [
      { type: "defeat", target: "hz_thief", text: "할렘가의 현상수배범 흑삼을 제압하라",
        doneText: "흑삼을 제압했다. 관아에 보고하자." },
      { type: "talk", target: "hz_officer", text: "관졸 장두에게 보고하라" },
    ],
    reward: { gold: 70, standing: 10, gratitude: 10, reason: "현상수배범을 잡아 줌" } },
  { id: "hz_inn_jade", title: "객잔 주인의 옥패", source: "inn",
    giver: "hz_innkeeper",
    desc: "술값 대신 홍련기루 기녀에게 옥패를 맡겼는데, 창피해서 못 찾으러 가겠소. 대신 받아다 주시오.",
    stages: [
      { type: "talk", target: "hz_gisaeng", text: "홍련기루 기녀에게 옥패를 받아 오라",
        doneText: "기녀 홍련: “옥패 여기 있어요. 주인께 술 좀 줄이라 전해 주세요, 호호.”" },
      { type: "talk", target: "hz_innkeeper", text: "서호객잔 주인에게 옥패를 돌려주라" },
    ],
    reward: { gold: 40, standing: 6, gratitude: 18, reason: "옥패를 찾아 줌" } },
  { id: "hz_alley_letter", title: "할렘가 밀서", source: "alley",
    giver: "hz_blackmarket",
    desc: "이 밀서를 흑호도박장 주인에게 전하시오. 열어 보면… 뭐, 신용 문제지.",
    stages: [
      { type: "talk", target: "hz_gambling_host", text: "흑호도박장 주인에게 밀서를 전하라",
        doneText: "도박장 주인: “…읽었소. 답은 없다고 전하시오.”" },
      { type: "talk", target: "hz_blackmarket", text: "암시장 상인에게 돌아가라" },
    ],
    reward: { gold: 60, standing: -3, credit: 5, gratitude: 8, reason: "밀서를 전해 줌" },
    openable: { gold: 40, creditLoss: 10, rewardGold: 10 } },
  { id: "hz_smith_ore", title: "대장간 철광석", source: "smithy",
    giver: "hz_smith",
    desc: "운하창고에 철광석이 들어왔다더군. 창고지기에게 받아다 주시오.",
    stages: [
      { type: "talk", target: "hz_warehouse", text: "운하창고지기에게 철광석을 받아 오라",
        doneText: "창고지기: “백련대장간 몫 철광석이오. 무거우니 조심하시오.”" },
      { type: "talk", target: "hz_smith", text: "대장장이에게 철광석을 건네라" },
    ],
    reward: { gold: 50, standing: 3, gratitude: 10, reason: "철광석을 받아다 줌" } },
];

const hangzhou = {
  id: "hangzhou",
  bounds: { minX: -44, maxX: 44, minZ: -40, maxZ: 44 },
  ground: { w: 112, d: 106, color: 0x86a860, x: 0, z: 2 },
  zones: [
    { id: "alley", name: "할렘가", kind: "alley", minX: -40, maxX: -21, minZ: 4, maxZ: 36,
      desc: "기루·도박장·암시장. 사파 구역이라 정파의 눈이 적다." },
    { id: "canal", name: "운하·나루터", kind: "canal", minX: 24, maxX: 40, minZ: -36, maxZ: 36,
      desc: "운하와 창고, 뱃사공. 다리 세 곳에서만 건넌다." },
    { id: "office", name: "관아 거리", kind: "office", minX: -40, maxX: 24, minZ: -36, maxZ: -20,
      desc: "관아·무림맹 지부·서점·사당. 질서의 구역." },
    { id: "gate", name: "남문·역참", kind: "gate", minX: -14, maxX: 14, minZ: 24, maxZ: 44,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "residential", name: "주거 골목", kind: "residential", minX: -21, maxX: 24, minZ: 24, maxZ: 36,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
    { id: "market", name: "시전 거리", kind: "market", minX: -24, maxX: 24, minZ: -20, maxZ: 24,
      desc: "객잔·주루·표국·약방·대장간과 노점. 이름 붙은 가게는 문이 열려 있다." },
  ],
  roads, elements, props, npcs, quests,
  travelPoint: { x: 0, z: 41.5 },
  exits: [{ dir: "south", x: 0, z: 43 }],
  spawnPoints: { start: { x: 0, z: 41.5 } },
  palette: { wall: 0xe8dcc0, roof: 0x4a4a55, leaf: 0x4e8a44, rock: 0x8a8a90 },
};

const path = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(path, "utf8"));
const idx = data.layouts.findIndex((l) => l.id === "hangzhou");
if (idx >= 0) data.layouts[idx] = hangzhou; else data.layouts.push(hangzhou);
writeFileSync(path, JSON.stringify(data, null, 1) + "\n");
const named = elements.filter((e) => e.kind === "hall" && e.sign).length;
const closedCount = elements.filter((e) => e.kind === "hall" && !e.sign).length;
console.log(`hangzhou: buildings named-open=${named} closed=${closedCount} ` +
  `stalls=${elements.filter((e) => e.kind === "stall").length} npcs=${npcs.length} ` +
  `quests=${quests.length} zones=${hangzhou.zones.length} props=${props.length}`);
