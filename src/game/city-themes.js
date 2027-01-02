// city-themes.js — 대도시 대로 생활화 공용 테마 (2027-01-01 1차 → 2027-01-02 2차: 소주·성도·양주·금릉 → 3차: 무한·중경·제남, 순수·THREE 비의존)
//
// 낙양 파일럿(2026-12-31)을 1픽셀도 바꾸지 않으면서 개봉·서안·항주까지 같은 공용 빌더
// (luoyang-street.js / luoyang-buildings.js / luoyang-pilot.js)에 도시별 팔레트·설정을 주입한다.
//  · LUOYANG_THEME 은 기존 낙양 파일럿의 모든 수치·색·배열을 그대로 옮겨 적은 것 —
//    공용 빌더에 이 테마를 넘기면 예전 결과와 완전히 동일해야 한다(tests/cities-avenue-batch1.test.ts 가
//    레거시 다이제스트와 대조).
//  · 새 도시 3곳은 각자 뚜렷한 지역색을 가진다:
//      - 개봉(kaifeng): 황하 도읍·송나라 번화 장터 — 황금·남청·벽돌, 오색 비단 차양, 국화·모란, 상업 활기
//      - 서안(xian): 장안 고도·당풍 성곽 — 주홍·청회·황토, 주칠 회랑·겹처마 강조, 청회 기와·석등·석비
//      - 항주(hangzhou): 강남 수향·운하 — 청옥·백벽·먹기와, 옥빛·연분홍·상아 차양, 연꽃·대나무·매화, 물가 석등
//  · 2차 4도시(2027-01-02)는 CITY_AVENUE_BATCH2_THEMES + avenueThemeFor 로 더한다(themeFor 의 1차 계약 불변):
//      - 소주(suzhou): 강남 원림·자수·단아한 수향 — 백벽·먹기와·연청, 대나무·매화·연꽃 화분, 주칠 없는 목조·청석
//      - 성도(chengdu): 촉중 비단·대나무·차관 — 취록·적갈·금황, 촉금 차양, 대나무·모란·국화, 다관 탁자 넉넉
//      - 양주(yangzhou): 대운하 염상 부호·화려한 풍류 밤거리 — 연금·청회·진주백, 호박·금빛·남청 차양, 두 대로(±128.8)
//      - 금릉(nanjing): 육조 고도·장엄한 강남 도읍 — 진홍·청자·현석, 겹처마 강조, 단풍·매화·대나무, 남문 전정 보호
//  · 3차 3도시(2027-01-02)는 CITY_AVENUE_BATCH3_THEMES + avenueThemeFor 로 더한다(themeFor 의 1차 계약 불변):
//      - 무한(wuhan): 강성·삼진의 항구 — 청회·호박금·짙은 주홍, 황학루를 마주 보는 장강 나루 대로, 다관·상업 활기
//      - 중경(chongqing): 파촉 산성·안개 협곡 도시 — 주홍·등갈색·묵철·황토, 붉은 등롱, 산성 포목점·찻집 거리
//      - 제남(jinan): 샘의 도시·대명호 수변 — 옥청·석회백·연하늘·유광 기와, 맑은 샘·버들 청아한 북방 수변
//  · 테마는 데이터만 담는다(함수 없음). 모든 좌표는 레이아웃 + 시드로 결정론적이다.
import { HZ_FISHING } from "./fishing-rules.js";

// 대도시 대로 생활화 옵트인 거점 — 낙양(파일럿) + 1차 3도시
export const CITY_AVENUE_HUBS = ["luoyang", "kaifeng", "xian", "hangzhou"];
// 1차 배치(이번 작업에서 새로 옵트인한 3곳). 낙양은 기존 buildLuoyangPilot 경로를 그대로 탄다.
export const AVENUE_BATCH1_HUBS = ["kaifeng", "xian", "hangzhou"];
// 2차 배치(2027-01-02): 소주·성도·양주·금릉 — 같은 공용 빌더에 도시 테마를 주입해 옵트인.
// (기존 1차 테스트 계약을 깨지 않도록 CITY_AVENUE_HUBS 는 1차 4곳 그대로 두고, 2차 테마는
//  CITY_AVENUE_BATCH2_THEMES + avenueThemeFor 로 조회한다. themeFor 는 1차 계약 그대로.)
export const AVENUE_BATCH2_HUBS = ["suzhou", "chengdu", "yangzhou", "nanjing"];
// 3차 배치(2027-01-02): 무한·중경·제남 — 11도시 완성. 마지막 3곳도 같은 공용 빌더에 도시 테마를 주입해 옵트인.
// (1·2차 테스트 계약을 깨지 않도록 1·2차 목록은 그대로 두고, 3차 테마는
//  CITY_AVENUE_BATCH3_THEMES + avenueThemeFor 로 조회한다. themeFor 는 1차 4곳 계약 그대로.)
export const AVENUE_BATCH3_HUBS = ["wuhan", "chongqing", "jinan"];
// 공용 빌더에 옵트인한 1·2·3차 10곳(낙양 제외)과 전체 11곳.
export const CITY_AVENUE_EXTRA_HUBS = [...AVENUE_BATCH1_HUBS, ...AVENUE_BATCH2_HUBS, ...AVENUE_BATCH3_HUBS];
export const CITY_AVENUE_ALL_HUBS = ["luoyang", ...CITY_AVENUE_EXTRA_HUBS];
export function isCityAvenueHub(id) {
  return CITY_AVENUE_ALL_HUBS.includes(id);
}

// 낙양 파일럿 원본 색 상수(luoyang-street.js 의 LY 와 같은 값)
export const LY_COLORS = {
  wood: 0x5a3f28, woodDark: 0x3a2a1c, woodLight: 0x8a6a48, bamboo: 0xc9b06a,
  vermilion: 0xa83a2a, vermilionDark: 0x8a2c20, gold: 0xd9b13d,
  stone: 0x9a958c, stoneDark: 0x7c786f, stoneLight: 0xb8b2a4,
  tileDark: 0x3a3f46, tileGrey: 0x555a62,
  clothWhite: 0xf2f2f2,
};

// 낙양 건물 변주 색조(원본 그대로)
export const LUOYANG_BUILDING_PALETTES = [
  { id: "ochre-vermilion", wall: 0xd9b47a, trim: 0x6a4526, pillar: 0xa83a2a, cloth: [0xb8322a, 0xd9a13d], beam: 0x5a3f28 },
  { id: "slate-vermilion", wall: 0x9aa4aa, trim: 0x3f4650, pillar: 0x9a2f26, cloth: [0x35588a, 0xd9a13d], beam: 0x465060 },
  { id: "charcoal-ochre", wall: 0x8a7a66, trim: 0x2e2620, pillar: 0xb03a2a, cloth: [0xd9a13d, 0x3f7a5a], beam: 0x4a3a2c },
];

export const LUOYANG_THEME = {
  id: "luoyang", name: "낙양",
  version: "luoyang-street-v1",
  buildingVersion: "luoyang-buildings-v1",
  seed: "luoyang-street-v1",
  colors: LY_COLORS,
  // 대로 통행로 보호: |x| - 반지름 >= centerClear (대로 중심에서 안쪽 가장자리)
  avenueMinW: 24, centerClear: 10.9, plazaClear: 11.5,
  // 골목 장식 범위(낙양 파일럿의 좌표 한계 그대로) — null 이면 도로·경계에서 계산
  streetWidth: [14, 22], streetAlong: [-148, 148], streetVert: [-224, 198],
  skipOwnRoad: false, // 낙양 파일럿은 골목 자기 도로를 비우지 않는다(레거시 동작 유지 → 픽셀 동일)
  crossClear: false,
  // 머리 위 등롱 줄 간격(m) · 생활 벨트 슬롯 간격(m) · z 흔들림
  stringGap: 20.6, stringJitter: 1.5,
  slotGap: 3.9, slotJitter: 0.9, zJitter: 1.2,
  archZ: [204, -222],
  avenueLanternZ: { neg: [-176, -96, 52, 132], pos: [-158, -64, 76, 168] },
  maxCarts: 7, maxStoneLanterns: 12, maxLights: Infinity, maxStringLights: Infinity,
  cycle: ["stall", "peony", "goods", "bench", "peony", "stall", "goods", "potted",
    "peony", "goods", "table", "cart"],
  stallColors: [0xb83a2a, 0x3f5f8a, 0xd9a13d, 0x3f8a6a],
  woodColors: [0xc9b596, 0xb89f7c, 0xd6c3a2],
  barrelColors: [0xb97d4c, 0xa66a3c, 0x8a6a4a],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0x8fb0a8, 0xe8e2d2, 0x6a7f9a, 0xc7b28a],
  leafColors: [0x3f7a3c, 0x4a8a44, 0x347034],
  bloomColors: [0xe05a96, 0xf08ab4, 0xf4e6ee, 0xc63a7a, 0xf2c14e],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0b877, 0xc2a96a],
  // 식물 변주(장식 배열 이름은 peonies/blooms 그대로 — 변주가 1종이면 레거시와 동일)
  plantVariants: [{ kind: "peony", blooms: true }],
  plumWoodColors: [0x6a4a3a, 0x5a3f30],
  // 등롱 발광 색: 줄 교대 2색 + 창호 야광
  bulb: { amber: 0xffb24a, red: 0xff5a36 },
  glowPane: { color: 0xffd9a0, intensity: 0.68 },
  // 건물 변주
  buildingPalettes: LUOYANG_BUILDING_PALETTES,
  buildingCycle: ["gable-shop", "two-story", "double-eave", "lean-to"],
  tileLift: 0.14,
  accent: null,
  protect: [],
};

// ---------- 개봉: 황하 도읍·송나라 번화 장터 ----------
// 황금·남청·벽돌 3색조 · 오색 비단 차양 · 국화·모란 · 상업 활기(좌판·수레 많고 촘촘)
export const KAIFENG_THEME = {
  id: "kaifeng", name: "개봉",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "kaifeng-avenue-batch1",
  colors: {
    ...LY_COLORS,
    wood: 0x5f4128, woodDark: 0x3d2a1a, woodLight: 0x8a6a48, bamboo: 0xc9a85a,
    vermilion: 0xb23a2a, vermilionDark: 0x8a2a1e, gold: 0xe0a93a,
    stone: 0xa89a84, stoneDark: 0x7c7060, stoneLight: 0xc0b294,
    tileDark: 0x3f3a34, tileGrey: 0x5e553f,
  },
  avenueMinW: 20, centerClear: 8.1, plazaClear: 8.7, // 대로 폭 25.2 → 중심 16.2m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.25, streetBudget: 110, streetGap: [22, 6],
  postOffsets: [-0.55, 0.55, 1.2],
  stringGap: 19.2, stringJitter: 1.1,
  slotGap: 3.5, slotJitter: 0.7, zJitter: 1.0,
  archZ: null, avenueLanternZ: null,
  maxCarts: 10, maxStoneLanterns: 16, maxLights: 20, maxStringLights: 9,
  cycle: ["stall", "goods", "peony", "stall", "bench", "goods", "stall", "potted",
    "peony", "goods", "table", "stall", "cart", "potted"],
  // 오색 비단 차양(황금·남청·주홍·쪽빛 초록·상아)
  stallColors: [0xd9a13d, 0x2f4f8a, 0xb23a2a, 0x3f7a5a, 0xe8d9b0],
  woodColors: [0xc9b596, 0xb89f7c, 0xd6c3a2],
  barrelColors: [0xb97d4c, 0xa66a3c, 0x8a6a4a],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0x8fb0a8, 0xe8e2d2, 0x3f5f8a, 0xc7b28a],
  leafColors: [0x3f7a3c, 0x4a8a44, 0x347034],
  bloomColors: [0xf2c14e, 0xd9a13d, 0xe8e2d2, 0xc63a7a, 0xe07a2a], // 황국·백국·자홍·주황
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0b877, 0xc2a96a],
  plantVariants: [{ kind: "chrysanthemum", blooms: true }],
  plumWoodColors: [0x6a4a3a, 0x5a3f30],
  bulb: { amber: 0xffbf55, red: 0xff6a3a },
  glowPane: { color: 0xffdc9a, intensity: 0.68 },
  buildingPalettes: [
    { id: "brick-gold", wall: 0xc79a5e, trim: 0x5a3f28, pillar: 0xa83a2a, cloth: [0xd9a13d, 0x2f4f8a], beam: 0x4a3626 },
    { id: "navy-gold", wall: 0xcdb489, trim: 0x2f3f5a, pillar: 0xb23a2a, cloth: [0x2f4f8a, 0xd9a13d], beam: 0x334058 },
    { id: "brick-red", wall: 0xb9865a, trim: 0x4a3324, pillar: 0xb03a2a, cloth: [0xd9a13d, 0xb23a2a], beam: 0x46362a },
  ],
  buildingCycle: ["gable-shop", "two-story", "lean-to", "gable-shop", "double-eave", "two-story"],
  tileLift: 0.16,
  accent: "market",
  protect: [],
};

// ---------- 서안: 장안 고도·장엄한 당풍 성곽 ----------
// 주홍·청회·황토 3색조 · 당풍 주칠 회랑/겹처마 강조 · 청회 기와·석등·석비 · 넓고 위엄 있는 리듬
export const XIAN_THEME = {
  id: "xian", name: "서안",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "xian-avenue-batch1",
  colors: {
    ...LY_COLORS,
    wood: 0x5a4334, woodDark: 0x382a20, woodLight: 0x8a6a48, bamboo: 0xc9b06a,
    vermilion: 0xb2362a, vermilionDark: 0x8a2a20, gold: 0xd9b13d,
    stone: 0x9aa2aa, stoneDark: 0x6f7880, stoneLight: 0xb8c0c4,
    tileDark: 0x4a5560, tileGrey: 0x5c6874,
    boardWood: 0x6f7a82, boardPaper: 0xc9d0cc, // 청회 석비
  },
  avenueMinW: 20, centerClear: 6.7, plazaClear: 7.3, // 대로 폭 22.4 → 중심 13.4m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.4, streetBudget: 75, streetGap: [28, 8],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.1, -1.8],
  stringGap: 22.4, stringJitter: 1.4, // 넓고 위엄 있는 리듬
  slotGap: 4.6, slotJitter: 0.8, zJitter: 0.8,
  archZ: null, avenueLanternZ: null,
  maxCarts: 6, maxStoneLanterns: 34, maxLights: 22, maxStringLights: 10,
  cycle: ["stall", "peony", "goods", "lantern", "bench", "stall", "peony", "goods",
    "table", "lantern", "potted", "cart"],
  stallColors: [0xa83a2a, 0x5a6a78, 0xc9a45a, 0x8a4a32],
  woodColors: [0xc9b596, 0xb89f7c, 0xd6c3a2],
  barrelColors: [0xb97d4c, 0xa66a3c, 0x8a6a4a],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0x8fa0aa, 0xe8e2d2, 0x5a6a78, 0xc7b28a],
  leafColors: [0x3f7a3c, 0x4a8a44, 0x347034],
  bloomColors: [0xc23a2a, 0xd9a13d, 0xf0e4d0, 0xb23a5a],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0b877, 0xc2a96a],
  plantVariants: [{ kind: "peony", blooms: true }],
  plumWoodColors: [0x6a4a3a, 0x5a3f30],
  bulb: { amber: 0xff9e42, red: 0xff4a30 },
  glowPane: { color: 0xffd9a0, intensity: 0.68 },
  buildingPalettes: [
    { id: "tang-vermilion-slate", wall: 0xbf9468, trim: 0x3f4854, pillar: 0xb2362a, cloth: [0xa83a2a, 0xc9a45a], beam: 0x46505c },
    { id: "tang-slate-vermilion", wall: 0x9aa4aa, trim: 0x333c48, pillar: 0xa8302a, cloth: [0x5a6a78, 0xc9a45a], beam: 0x3f4854 },
    { id: "tang-ochre-vermilion", wall: 0xc9a273, trim: 0x4a3a30, pillar: 0xb2362a, cloth: [0xc9a45a, 0xa83a2a], beam: 0x4a3a30 },
  ],
  buildingCycle: ["double-eave", "gable-shop", "two-story", "double-eave", "lean-to", "gable-shop", "double-eave", "two-story"],
  tileLift: 0.12,
  accent: "tang-corridor",
  protect: [],
};

// ---------- 항주: 강남 수향·운하·비단 ----------
// 청옥·백벽·먹기와 3색조 · 옥빛/연분홍/상아 차양 · 연꽃·대나무·매화 · 운하 물가 석등
// 항주 낚시터·잔교(서쪽 기슭 242.6~246.3, z -112~-90 · 잔교 243.7~250.2, z≈-100.8)는
// 보호 구역으로 통째 비운다 — 낚시 동선·물가·잔교에 소품·충돌체 0.
const HZ_BANK = HZ_FISHING.bankZone, HZ_PIER = HZ_FISHING.pier, HZ_ST = HZ_FISHING.station;
export const HANGZHOU_PIER_PROTECT = {
  minX: Math.min(HZ_BANK.xMin - 4, HZ_PIER.rampX0 - 5),
  maxX: Math.max(HZ_BANK.xMax + 7.2, HZ_ST.x + HZ_ST.r + 1.2),
  minZ: Math.min(HZ_BANK.zMin - 4, HZ_PIER.z - 15),
  maxZ: Math.max(HZ_BANK.zMax + 4, HZ_PIER.z + 15),
};
export const HANGZHOU_THEME = {
  id: "hangzhou", name: "항주",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "hangzhou-avenue-batch1",
  colors: {
    ...LY_COLORS,
    wood: 0x4a3f38, woodDark: 0x2f2824, woodLight: 0x8a6a48, bamboo: 0x9ec48a,
    vermilion: 0x3f7a6a, vermilionDark: 0x2f5f54, gold: 0xd9c06a,
    stone: 0xcfd2ca, stoneDark: 0x8a948c, stoneLight: 0xe4e6de,
    tileDark: 0x30343a, tileGrey: 0x42474e,
    boardWood: 0x3a3230, boardPaper: 0xf2ead8,
  },
  avenueMinW: 20, centerClear: 6.7, plazaClear: 7.3, // 대로 폭 22.4 → 중심 13.4m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.6, streetBudget: 80, streetGap: [28, 6],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.45, 2.0, 1.55, 2.85, 1.2, -1.1, -1.9, -2.6],
  stringGap: 21.4, stringJitter: 1.3,
  slotGap: 4.1, slotJitter: 0.9, zJitter: 1.2,
  archZ: null, avenueLanternZ: null,
  maxCarts: 7, maxStoneLanterns: 42, maxLights: 24, maxStringLights: 12,
  cycle: ["stall", "potted", "peony", "goods", "bench", "stall", "potted", "peony",
    "table", "goods", "peony", "cart"],
  // 옥빛·연분홍·상아 비단 차양
  stallColors: [0x8fb8a8, 0xf0b8c8, 0xf2e8d2, 0x7aa89a, 0xe8a0b8],
  woodColors: [0xd2c0a0, 0xc2ad8a, 0xdccfb4],
  barrelColors: [0xb08a62, 0x9a7650, 0xc29a70],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0x9fcfc0, 0xf0ece0, 0x8fb8a8, 0xd8c8b0],
  leafColors: [0x3f7a4c, 0x4a8a56, 0x2f6a44],
  bloomColors: [0xf08ab4, 0xf4e6ee, 0xf2c14e, 0xe05a96, 0xf4b0c8],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0c090, 0xc2b07a],
  // 연꽃·대나무·매화 화분 변주
  plantVariants: [
    { kind: "lotus", blooms: true },
    { kind: "bamboo", blooms: false },
    { kind: "plum", blooms: true },
  ],
  plumWoodColors: [0x6a4a3a, 0x55402f],
  bulb: { amber: 0xffd49a, red: 0x9fe0c4 }, // 따뜻한 상아빛 ↔ 청옥빛 교대
  glowPane: { color: 0xffe2c0, intensity: 0.68 },
  buildingPalettes: [
    { id: "white-ink", wall: 0xece8dc, trim: 0x2f3338, pillar: 0x7a3a2e, cloth: [0x8fb8a8, 0xf0b8c8], beam: 0x33383c },
    { id: "jade-white", wall: 0xdce6de, trim: 0x2c3236, pillar: 0x3f6a5c, cloth: [0x8fb8a8, 0xf2e8d2], beam: 0x374046 },
    { id: "ivory-ink", wall: 0xf2ecda, trim: 0x2e3236, pillar: 0x7a3a2e, cloth: [0xf0b8c8, 0x8fb8a8], beam: 0x353a3e },
  ],
  buildingCycle: ["gable-shop", "lean-to", "two-story", "gable-shop", "lean-to", "double-eave"],
  tileLift: 0.10,
  accent: "watertown",
  canalLanterns: true, // 운하 기슭 길가 석등 연출
  protect: [HANGZHOU_PIER_PROTECT],
};

// ---------- 소주: 강남 원림·자수·단아한 수향 ----------
// 백벽·먹기와·연청(회청) 3색조 · 연청·상아·은빛 자수 차양 · 대나무·매화·연꽃 화분(단정한 원림) ·
// 은은한 주칠 없는 목조·청석 석등 리듬. 대로 폭 19.6 → 중심 10.2m 통행로.
export const SUZHOU_THEME = {
  id: "suzhou", name: "소주",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "suzhou-avenue-batch2",
  colors: {
    ...LY_COLORS,
    wood: 0x4a4038, woodDark: 0x2c2824, woodLight: 0x8a7a68, bamboo: 0x8fb87a,
    vermilion: 0x46606a, vermilionDark: 0x33484f, gold: 0xc8b87a,
    stone: 0xc4ccc8, stoneDark: 0x8a9694, stoneLight: 0xe0e4e0,
    tileDark: 0x2c3036, tileGrey: 0x3d444c,
    boardWood: 0x3a3530, boardPaper: 0xf0ece0,
  },
  avenueMinW: 18, centerClear: 5.1, plazaClear: 5.7, // 대로 폭 19.6 → 중심 10.2m 통행로
  streetWidth: [13, 16], streetAlong: null, streetVert: null, streetInset: 0.8, streetSpread: 0.55, // 14m 골목도 중앙 9m 확보
  skipOwnRoad: true, crossClear: true, routeSlack: 1.35, streetBudget: 70, streetGap: [21, 6],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.0],
  stringGap: 20.2, stringJitter: 1.2,
  slotGap: 3.8, slotJitter: 0.8, zJitter: 1.0,
  archZ: null, avenueLanternZ: null,
  maxCarts: 6, maxStoneLanterns: 40, maxLights: 22, maxStringLights: 10,
  cycle: ["stall", "potted", "peony", "goods", "bench", "potted", "stall", "peony",
    "goods", "table", "potted", "lantern", "cart"],
  // 연청·상아·은빛 자수 차양
  stallColors: [0x8fb0b8, 0xf0e8d4, 0xd8dde0, 0x6f98a4, 0xe4dcc8],
  woodColors: [0xd2c8b4, 0xc2b49c, 0xddd4c0],
  barrelColors: [0xb08a62, 0x9a7650, 0xc29a70],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0x9fc4c0, 0xf0ece0, 0x8fb0b8, 0xd8d0c0],
  leafColors: [0x3f7a4c, 0x4a8a56, 0x2f6a44],
  bloomColors: [0xf0b8c8, 0xf6f0f2, 0xe88aa8, 0xf2d4e0, 0xf2c14e],
  cartColors: [0x9a8a70, 0x84765e],
  chairColors: [0xd0c090, 0xc2b07a],
  // 대나무·매화·연꽃 화분 변주
  plantVariants: [
    { kind: "bamboo", blooms: false },
    { kind: "plum", blooms: true },
    { kind: "lotus", blooms: true },
  ],
  plumWoodColors: [0x6a4a3a, 0x55402f],
  bulb: { amber: 0xffd8a0, red: 0x9fd4cc }, // 상아빛 ↔ 연청빛 은은한 교대
  glowPane: { color: 0xffe6c8, intensity: 0.68 },
  buildingPalettes: [
    { id: "suzhou-white-slate", wall: 0xece8dc, trim: 0x2f3338, pillar: 0x46606a, cloth: [0x8fb0b8, 0xf0e8d4], beam: 0x343a40 },
    { id: "suzhou-slate-white", wall: 0xdce4e2, trim: 0x2a3236, pillar: 0x4a6a74, cloth: [0xd8dde0, 0x8fb0b8], beam: 0x333a40 },
    { id: "suzhou-ivory-slate", wall: 0xf2eee2, trim: 0x30363a, pillar: 0x3f5a64, cloth: [0xf0e8d4, 0xd8dde0], beam: 0x363c42 },
  ],
  buildingCycle: ["gable-shop", "lean-to", "two-story", "gable-shop", "lean-to", "double-eave"],
  tileLift: 0.10,
  accent: "garden-lattice",
  protect: [],
};

// ---------- 성도: 촉중(蜀中) 비단·대나무·차관·풍요 ----------
// 취록(비취)·적갈·금황 3색조 · 촉금(蜀錦) 붉은·금빛·비취 차양 · 풍성한 대나무 + 모란/국화 ·
// 다관·탁자·의자·술독이 넉넉한 활기찬 저잣거리. 대로 폭 22.4 → 중심 13.0m 통행로.
export const CHENGDU_THEME = {
  id: "chengdu", name: "성도",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "chengdu-avenue-batch2",
  colors: {
    ...LY_COLORS,
    wood: 0x5a3826, woodDark: 0x32201a, woodLight: 0x8a6040, bamboo: 0x4f9a6a,
    vermilion: 0xa83a2c, vermilionDark: 0x7c2a20, gold: 0xd9a83a,
    stone: 0xa8a090, stoneDark: 0x7a7264, stoneLight: 0xc4bca8,
    tileDark: 0x36383a, tileGrey: 0x4a4e4a,
    boardWood: 0x5a3a26, boardPaper: 0xf0e6cc,
  },
  avenueMinW: 20, centerClear: 6.5, plazaClear: 7.1, // 대로 폭 22.4 → 중심 13.0m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null, streetInset: 1.2, streetSpread: 0.6, // 15.4m 골목 중앙 9m 확보
  skipOwnRoad: true, crossClear: true, routeSlack: 1.3, streetBudget: 85, streetGap: [24, 7],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.1],
  stringGap: 21.8, stringJitter: 1.3,
  slotGap: 4.2, slotJitter: 0.9, zJitter: 1.1,
  archZ: null, avenueLanternZ: null,
  maxCarts: 9, maxStoneLanterns: 30, maxLights: 24, maxStringLights: 11,
  // 다관·탁자·의자·술독 비중이 높은 저잣거리 리듬
  cycle: ["table", "stall", "goods", "table", "peony", "potted", "table", "stall",
    "goods", "table", "peony", "goods", "cart", "potted"],
  // 촉금(蜀錦) 붉은·금빛·비취 차양
  stallColors: [0xb23a2c, 0xd9a83a, 0x3f8a6a, 0xc8502a, 0xe8c25a],
  woodColors: [0xc9b08a, 0xb8966a, 0xd6c09a],
  barrelColors: [0xa86a3c, 0x96582e, 0x8a5a3a],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xa87a4a, 0x926a3c, 0xb88a5a],
  jarColors: [0x8fb8a8, 0xf0e8d8, 0x4f8a6a, 0xc7b28a],
  leafColors: [0x2f8a5a, 0x3f9a66, 0x267a4e],
  bloomColors: [0xc84a6a, 0xe8a0b8, 0xf2c14e, 0xd9a83a, 0xe87a3a],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0b877, 0xc2a96a],
  plantVariants: [
    { kind: "bamboo", blooms: false },
    { kind: "peony", blooms: true },
    { kind: "chrysanthemum", blooms: true },
  ],
  plumWoodColors: [0x6a4a3a, 0x5a3f30],
  bulb: { amber: 0xffb84a, red: 0xff6a3a },
  glowPane: { color: 0xffdc9a, intensity: 0.68 },
  buildingPalettes: [
    { id: "shu-jade-ochre", wall: 0xc9a46a, trim: 0x4a2e20, pillar: 0xa83a2c, cloth: [0x3f8a6a, 0xd9a83a], beam: 0x3a2a20 },
    { id: "shu-russet-jade", wall: 0xb8805a, trim: 0x3a2a22, pillar: 0x9a3a2a, cloth: [0xb23a2c, 0x3f8a6a], beam: 0x40302a },
    { id: "shu-gold-jade", wall: 0xd2b678, trim: 0x4a3a22, pillar: 0x8a4a2a, cloth: [0xd9a83a, 0xb23a2c], beam: 0x3f3424 },
  ],
  buildingCycle: ["gable-shop", "two-story", "lean-to", "gable-shop", "two-story", "double-eave", "gable-shop", "lean-to"],
  tileLift: 0.14,
  accent: "shu-brocade",
  protect: [],
};

// ---------- 양주: 대운하 염상 부호·화려한 풍류 밤거리 ----------
// 연금(꿀색)·청회·진주백 3색조 · 호박·금빛·남청 화려한 차양 · 모란·연꽃·대나무 ·
// 풍부한 호박/붉은 제등·석등으로 야경이 유독 찬란한 상단 도시.
// 대운하(x=0)를 사이에 두고 대로가 두 줄(x=±128.8, 폭 19.6) — 두 대로 모두 생활화한다.
export const YANGZHOU_THEME = {
  id: "yangzhou", name: "양주",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "yangzhou-avenue-batch2",
  colors: {
    ...LY_COLORS,
    wood: 0x5a4230, woodDark: 0x33261c, woodLight: 0x9a7a4a, bamboo: 0xc9b06a,
    vermilion: 0xb0362a, vermilionDark: 0x86261e, gold: 0xe8b84a,
    stone: 0xc8ccd0, stoneDark: 0x8a929c, stoneLight: 0xe4e6e8,
    tileDark: 0x3a4048, tileGrey: 0x505864,
    boardWood: 0x4a3a2a, boardPaper: 0xf4ecd8,
  },
  avenueMinW: 18, centerClear: 5.1, plazaClear: 5.7, // 두 대로 각 폭 19.6 → 중심 10.2m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.4, streetBudget: 40, streetGap: [26, 8],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.0],
  stringGap: 20.6, stringJitter: 1.2,
  slotGap: 4.8, slotJitter: 0.9, zJitter: 1.1,
  archZ: null, avenueLanternZ: null,
  maxCarts: 8, maxStoneLanterns: 46, maxLights: 28, maxStringLights: 14,
  cycle: ["stall", "lantern", "potted", "peony", "goods", "lantern", "bench", "stall", "table",
    "peony", "lantern", "potted", "goods", "bench", "cart"],
  // 호박·금빛·남청 화려한 차양
  stallColors: [0xe8a53a, 0xd9b84a, 0x2f4f8a, 0xf0c860, 0x3a5f9a],
  woodColors: [0xd2b888, 0xc2a46a, 0xdcc494],
  barrelColors: [0xb07a44, 0x9a6634, 0xc28a52],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xb08a5a, 0x9a7448, 0xc09a6a],
  jarColors: [0xe8c45a, 0xf0ece0, 0x3f5f9a, 0xd8b060],
  leafColors: [0x3f7a4c, 0x4a8a56, 0x2f6a44],
  bloomColors: [0xe86a8a, 0xf2b0c4, 0xf6eef0, 0xf2c14e, 0xe8a53a],
  cartColors: [0xb08a52, 0x9a743e],
  chairColors: [0xd9b84a, 0xc8a63a],
  plantVariants: [
    { kind: "peony", blooms: true },
    { kind: "lotus", blooms: true },
    { kind: "bamboo", blooms: false },
  ],
  plumWoodColors: [0x6a4a3a, 0x55402f],
  bulb: { amber: 0xffb040, red: 0xff4a2e }, // 밝은 호박 ↔ 붉은 제등
  glowPane: { color: 0xffd28a, intensity: 0.72 },
  buildingPalettes: [
    { id: "yangzhou-honey-slate", wall: 0xd9b877, trim: 0x3f4854, pillar: 0xa8442e, cloth: [0xd9a83a, 0x2f4f7a], beam: 0x444c58 },
    { id: "yangzhou-slate-pearl", wall: 0xd8dde2, trim: 0x2f3a48, pillar: 0x8a3a2a, cloth: [0x2f4f7a, 0xe8c25a], beam: 0x343e4c },
    { id: "yangzhou-pearl-gold", wall: 0xf0e8d8, trim: 0x3a4048, pillar: 0x9a4a2a, cloth: [0xe8c25a, 0xe8e2d2], beam: 0x3c424a },
  ],
  buildingCycle: ["double-eave", "two-story", "gable-shop", "double-eave", "lean-to", "two-story"],
  tileLift: 0.12,
  accent: "salt-gold",
  protect: [],
};

// ---------- 금릉: 육조(六朝) 고도·장엄한 강남 도읍 ----------
// 진홍·청자(옥회)·현석(먹회) 3색조 · 겹처마 비중 높은 장엄한 주칠·청동 톤 · 단풍(홍엽)/매화/대나무 ·
// 석등·석정·게시판의 묵직한 제국 대로(폭 33.6 → 중심 23.0m).
// 남문 도착지 travelPoint(0, 294) 주변 전정 정원은 보호 구역으로 통째 비운다.
export const NANJING_FORECOURT_PROTECT = { minX: -30, maxX: 30, minZ: 264, maxZ: 308 };
export const NANJING_THEME = {
  id: "nanjing", name: "금릉",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "nanjing-avenue-batch2",
  colors: {
    ...LY_COLORS,
    wood: 0x4a3428, woodDark: 0x2a1e18, woodLight: 0x8a6a48, bamboo: 0x7aa06a,
    vermilion: 0xb8302a, vermilionDark: 0x86201c, gold: 0xb08a4a,
    stone: 0xa8a49c, stoneDark: 0x6a6c70, stoneLight: 0xd0ccc0,
    tileDark: 0x2a2c30, tileGrey: 0x3a3e44,
    boardWood: 0x3a2c22, boardPaper: 0xf0e6d0,
  },
  avenueMinW: 30, centerClear: 11.5, plazaClear: 12.0, // 대로 폭 33.6 → 중심 23.0m 제국 대로
  streetWidth: [15, 23], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.5, streetBudget: 55, streetGap: [26, 8],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.1, -1.8],
  stringGap: 23.0, stringJitter: 1.4,
  slotGap: 4.8, slotJitter: 0.9, zJitter: 1.2,
  archZ: null, avenueLanternZ: null,
  maxCarts: 8, maxStoneLanterns: 60, maxLights: 26, maxStringLights: 11,
  cycle: ["lantern", "peony", "stall", "goods", "lantern", "bench", "peony", "potted",
    "lantern", "stall", "goods", "table", "lantern", "cart"],
  stallColors: [0xa8302a, 0x3f8a80, 0x2f3f48, 0xc8a84a, 0x7a2a26],
  woodColors: [0xc9b08a, 0xb8966a, 0xd6c09a],
  barrelColors: [0xa86a3c, 0x96582e, 0x8a5a3a],
  sackColors: [0xd9c9a4, 0xc9b489, 0xe0d3b0],
  crateColors: [0xa87a4a, 0x926a3c, 0xb88a5a],
  jarColors: [0x7aa89a, 0xf0ece0, 0x2f4f48, 0xc7b28a],
  leafColors: [0x3f6a4a, 0x4a7a52, 0x2f5a40],
  mapleColors: [0xb8402a, 0xc8542a, 0xd07a38], // 단풍(홍엽)
  bloomColors: [0xe8c8d4, 0xf6eef0, 0xe08aa8, 0xc84a6a],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xc8b06a, 0xb89e58],
  plantVariants: [
    { kind: "maple", blooms: false },
    { kind: "plum", blooms: true },
    { kind: "bamboo", blooms: false },
  ],
  plumWoodColors: [0x6a4a3a, 0x55402f],
  bulb: { amber: 0xffb04a, red: 0xff5232 },
  glowPane: { color: 0xffdca8, intensity: 0.7 },
  buildingPalettes: [
    { id: "nanjing-crimson-celadon", wall: 0xb85a44, trim: 0x2e2a2c, pillar: 0xa8302a, cloth: [0x3f8a80, 0x2f3f48], beam: 0x33302e },
    { id: "nanjing-celadon-ink", wall: 0x8aa69a, trim: 0x24262a, pillar: 0x9a2f2a, cloth: [0x4f9a8a, 0xc8a84a], beam: 0x2a2e30 },
    { id: "nanjing-ink-crimson", wall: 0x5a5a60, trim: 0x1e2024, pillar: 0xb8362c, cloth: [0xa8302a, 0x3f8a80], beam: 0x26282c },
  ],
  buildingCycle: ["double-eave", "gable-shop", "double-eave", "two-story", "double-eave", "lean-to", "double-eave", "gable-shop"],
  tileLift: 0.12,
  accent: "imperial-bronze",
  protect: [NANJING_FORECOURT_PROTECT],
};

// ---------- 무한: 강성·삼진의 항구 — 장강 나루 대로·황학루를 마주 보는 상업·다관 거리 ----------
// 청회( slate-blue )·호박금·짙은 주홍 3색조 · 장강 물결을 닮은 청회 차양 + 호박금 금테 ·
// 연꽃·국화·대나무 화분, 다관 탁자·의자와 좌판이 활기찬 나루터 거리.
// 대로 폭 22.4 → 중심 13.0m 통행로. 황학루(179.2,-156.8) 건물 발자국(회전 -90° → x±14·z±22.4)에
// 4m 여유를 더한 절대 보호 구역을 통째 비운다 — 황학루 외관·5층 발코니·계단·조망은 이 테마와 무관하다.
// (기단 테라스·진입 경사로는 cityDressOccupancy 가 이미 통째로 비우고, wuhan-yellow-crane.js 등은 무변경.)
export const WUHAN_YELLOW_CRANE_PROTECT = { minX: 161, maxX: 198, minZ: -184, maxZ: -130 };
export const WUHAN_THEME = {
  id: "wuhan", name: "무한",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "wuhan-avenue-batch3",
  colors: {
    ...LY_COLORS,
    wood: 0x4e3c2e, woodDark: 0x2e2218, woodLight: 0x8a6a45, bamboo: 0xc2a24e,
    vermilion: 0xa63224, vermilionDark: 0x7a2218, gold: 0xe0a83a,
    stone: 0x9aa4ac, stoneDark: 0x6b7680, stoneLight: 0xc2cbd0,
    tileDark: 0x3d4854, tileGrey: 0x4e5c68,
    boardWood: 0x3a4a58, boardPaper: 0xf0e6cf,
  },
  avenueMinW: 20, centerClear: 6.5, plazaClear: 7.1, // 대로 폭 22.4 → 중심 13.0m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.3, streetBudget: 75, streetGap: [24, 7],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.1],
  stringGap: 21.6, stringJitter: 1.3,
  slotGap: 4.0, slotJitter: 0.85, zJitter: 1.0,
  archZ: null, avenueLanternZ: null,
  maxCarts: 9, maxStoneLanterns: 36, maxLights: 24, maxStringLights: 11,
  // 다관·탁자·의자와 좌판이 번갈아 서는 항구 저잣거리
  cycle: ["stall", "table", "goods", "bench", "peony", "potted", "table", "stall",
    "peony", "goods", "lantern", "table", "bench", "cart", "potted"],
  // 청회·호박금·짙은 주홍 비단 차양
  stallColors: [0x3f5f7a, 0xe0a83a, 0xa63224, 0x5a7a94, 0xd9b24a],
  woodColors: [0xcbb48e, 0xba9a70, 0xd8c4a0],
  barrelColors: [0xb57b4e, 0xa2683e, 0x8a6446],
  sackColors: [0xdacba8, 0xc9b58a, 0xe1d4b2],
  crateColors: [0xac8458, 0x967046, 0xbc9668],
  jarColors: [0x8aa6b4, 0xf0ece0, 0x3f5f7a, 0xd0bc98],
  leafColors: [0x3c7a4a, 0x4a8c58, 0x2e6a42],
  bloomColors: [0xf2c14e, 0xf6e8c8, 0xe0a83a, 0xc23a5a, 0xe87a3a],
  cartColors: [0xa9855a, 0x8f6c44],
  chairColors: [0xd0b877, 0xc2a96a],
  plantVariants: [
    { kind: "lotus", blooms: true },
    { kind: "chrysanthemum", blooms: true },
    { kind: "bamboo", blooms: false },
  ],
  plumWoodColors: [0x6a4a3a, 0x5a3f30],
  bulb: { amber: 0xffb246, red: 0xff5630 },
  glowPane: { color: 0xffdca0, intensity: 0.70 },
  buildingPalettes: [
    { id: "wuhan-slate-amber", wall: 0xb9c2c8, trim: 0x33414e, pillar: 0xa63224, cloth: [0xe0a83a, 0x3f5f7a], beam: 0x3a4a58 },
    { id: "wuhan-amber-vermilion", wall: 0xd2a45c, trim: 0x4a2f22, pillar: 0x9c2e22, cloth: [0x3f5f7a, 0xe0a83a], beam: 0x40342a },
    { id: "wuhan-vermilion-slate", wall: 0xb26a52, trim: 0x2f2a28, pillar: 0x8e2a20, cloth: [0xa63224, 0xe0a83a], beam: 0x34302e },
  ],
  buildingCycle: ["gable-shop", "two-story", "lean-to", "double-eave", "gable-shop", "two-story"],
  tileLift: 0.14,
  accent: "harbor-amber",
  protect: [WUHAN_YELLOW_CRANE_PROTECT], // 황학루 건물 발자국 + 4m
};

// ---------- 중경: 파촉 산성·안개 협곡 도시 — 붉은 등롱과 포목점·찻집 거리 ----------
// 주홍·등갈색·묵철·황토 3색조 · 겹처마 주홍 띠 + 처마 끝 붉은 등롱 2 · 매화·모란·대나무 화분 ·
// 산성 포목점·찻집의 다관 탁자와 붉은 제등이 안개 속 비탈 거리를 밝힌다.
// 대로 폭 22.4 → 중심 13.0m 통행로.
export const CHONGQING_THEME = {
  id: "chongqing", name: "중경",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "chongqing-avenue-batch3",
  colors: {
    ...LY_COLORS,
    wood: 0x5c3a24, woodDark: 0x2f1f17, woodLight: 0x8f5f3a, bamboo: 0xb08a4a,
    vermilion: 0xb23a22, vermilionDark: 0x82261a, gold: 0xd6a844,
    stone: 0xa08a6a, stoneDark: 0x5a4a3c, stoneLight: 0xc8b594,
    tileDark: 0x33302e, tileGrey: 0x47423e,
    boardWood: 0x4a3324, boardPaper: 0xe9dcc0,
  },
  avenueMinW: 20, centerClear: 6.5, plazaClear: 7.1, // 대로 폭 22.4 → 중심 13.0m 통행로
  streetWidth: [15, 22], streetAlong: null, streetVert: null,
  skipOwnRoad: true, crossClear: true, routeSlack: 1.3, streetBudget: 70, streetGap: [23, 7],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.1, -1.8],
  stringGap: 20.8, stringJitter: 1.3,
  slotGap: 3.9, slotJitter: 0.85, zJitter: 1.1,
  archZ: null, avenueLanternZ: null,
  maxCarts: 7, maxStoneLanterns: 38, maxLights: 24, maxStringLights: 11,
  // 산성 포목점(좌판·상품)·찻집(탁자)·붉은 제등이 이어지는 거리
  cycle: ["stall", "goods", "potted", "peony", "stall", "table", "lantern", "bench",
    "goods", "stall", "peony", "goods", "table", "bench", "cart"],
  // 주홍·등갈색·묵철·황토 비단 차양
  stallColors: [0xb23a22, 0x8a4a2a, 0x3a3632, 0xc98a3a, 0x6a2e20],
  woodColors: [0xc2a074, 0xb08a5c, 0xd0b48a],
  barrelColors: [0xa66a3e, 0x945830, 0x7e5234],
  sackColors: [0xd6c5a0, 0xc5ae84, 0xdccdac],
  crateColors: [0xa47648, 0x8e663a, 0xb48456],
  jarColors: [0x8f9a8a, 0xf0e8d8, 0x6a5a4a, 0xc7b28a],
  leafColors: [0x3f6f44, 0x4c7c4e, 0x335f3a],
  bloomColors: [0xe04a3a, 0xf2a04a, 0xf6ecd8, 0xc23a5a, 0xe8b84a],
  cartColors: [0x9a7a52, 0x846640],
  chairColors: [0xc8a668, 0xb89454],
  plantVariants: [
    { kind: "plum", blooms: true },
    { kind: "peony", blooms: true },
    { kind: "bamboo", blooms: false },
  ],
  plumWoodColors: [0x5f4132, 0x4e3528],
  bulb: { amber: 0xffa63e, red: 0xff3a24 },
  glowPane: { color: 0xffd090, intensity: 0.72 },
  buildingPalettes: [
    { id: "chongqing-ochre-vermilion", wall: 0xc79a5a, trim: 0x3a2a20, pillar: 0xb23a22, cloth: [0x8a4a2a, 0xd6a844], beam: 0x33302c },
    { id: "chongqing-russet-ochre", wall: 0xa66a44, trim: 0x2c2420, pillar: 0x9c3220, cloth: [0xd6a844, 0x3a3632], beam: 0x3a2e26 },
    { id: "chongqing-ink-ochre", wall: 0x6f665e, trim: 0x24201e, pillar: 0xb23a22, cloth: [0xb23a22, 0xc98a3a], beam: 0x2c2826 },
  ],
  buildingCycle: ["gable-shop", "two-story", "double-eave", "lean-to", "gable-shop", "two-story", "double-eave", "gable-shop"],
  tileLift: 0.13,
  accent: "cliff-lantern",
  protect: [],
};

// ---------- 제남: 샘의 도시·대명호 수변 — 옥청·석회백·연하늘의 청아한 북방 수변 거리 ----------
// 옥청·석회백·연하늘 3색조 · 유광 기와(밝은 유리빛 기와 톤) · 물방울 자수와 연꽃·대나무·국화 화분 ·
// 두 대로(x=-117.6 폭 25.2 · x=190.4 폭 22.4)를 모두 생활화한다.
// 운하 위 전각(산동마방 등)의 실내 dry 보행은 PR #103 의 물구역 도려내기(carveWaterZonesByRects)를 그대로 상속한다.
export const JINAN_THEME = {
  id: "jinan", name: "제남",
  version: "city-avenue-street-v1",
  buildingVersion: "city-avenue-buildings-v1",
  seed: "jinan-avenue-batch3",
  colors: {
    ...LY_COLORS,
    wood: 0x4a4640, woodDark: 0x2c2a26, woodLight: 0x8a8478, bamboo: 0x7fb47a,
    vermilion: 0x2f7a7a, vermilionDark: 0x22595a, gold: 0xd8c888,
    stone: 0xd6dad6, stoneDark: 0x9aa4a0, stoneLight: 0xeceee8,
    tileDark: 0x4f6a80, tileGrey: 0x627e94,
    boardWood: 0x33484e, boardPaper: 0xf4f2e8,
  },
  avenueMinW: 20, centerClear: 6.5, plazaClear: 7.1, // 두 대로(25.2·22.4) 각각 중심 12m+ 통행로
  streetWidth: [15, 23], streetAlong: null, streetVert: null, // 가로 중심 대로(폭 22.4)도 골목 생활화 대상
  skipOwnRoad: true, crossClear: true, routeSlack: 1.35, streetBudget: 55, streetGap: [26, 8],
  postOffsets: [-0.55, 0.55, 1.2],
  xos: [2.0, 2.45, 1.55, 2.85, 1.2, -1.0],
  stringGap: 21.8, stringJitter: 1.25,
  slotGap: 4.8, slotJitter: 0.85, zJitter: 1.0,
  archZ: null, avenueLanternZ: null,
  maxCarts: 7, maxStoneLanterns: 42, maxLights: 26, maxStringLights: 12,
  // 샘·연못가 화분과 다관·좌판이 단아하게 이어지는 수변 거리
  cycle: ["stall", "potted", "peony", "goods", "bench", "stall", "potted", "peony",
    "table", "goods", "lantern", "potted", "cart"],
  // 옥청·석회백·연하늘 비단 차양
  stallColors: [0x8fc4bc, 0xf0f0e8, 0x9cb8d0, 0x6fa8a0, 0xd8e4ec],
  woodColors: [0xd6d0c0, 0xc6c0ae, 0xe0dccf],
  barrelColors: [0xb28e68, 0x9c7a54, 0xc4a078],
  sackColors: [0xdad0b8, 0xcabf9e, 0xe2dac2],
  crateColors: [0xb08e62, 0x9a7a50, 0xc0a070],
  jarColors: [0xa8d4cc, 0xf2f2ea, 0x9cb8d0, 0xd8dcd8],
  leafColors: [0x4a8a5c, 0x56a06a, 0x3a7650],
  bloomColors: [0xf2b8cc, 0xf8f0f2, 0xf2d46a, 0xe88aa8, 0xd8ecd8],
  cartColors: [0xa08a68, 0x887456],
  chairColors: [0xd2c8a8, 0xc2b690],
  plantVariants: [
    { kind: "lotus", blooms: true },
    { kind: "bamboo", blooms: false },
    { kind: "chrysanthemum", blooms: true },
  ],
  plumWoodColors: [0x6a5040, 0x55402f],
  bulb: { amber: 0xffe0a8, red: 0xa8e0d8 },
  glowPane: { color: 0xfff0d4, intensity: 0.66 },
  buildingPalettes: [
    { id: "jinan-jade-limestone", wall: 0xeef0e8, trim: 0x3a4e58, pillar: 0x2f7a7a, cloth: [0x8fc4bc, 0xf0f0e8], beam: 0x3c5560 },
    { id: "jinan-sky-white", wall: 0xe2eef4, trim: 0x2f4450, pillar: 0x3a7f8c, cloth: [0x9cb8d0, 0xf0f0e8], beam: 0x36505c },
    { id: "jinan-limestone-sky", wall: 0xf4f2ea, trim: 0x34464e, pillar: 0x2f6f78, cloth: [0xf0f0e8, 0x9cb8d0], beam: 0x3a4e58 },
  ],
  buildingCycle: ["gable-shop", "two-story", "lean-to", "gable-shop", "double-eave", "lean-to", "two-story", "gable-shop"],
  tileLift: 0.16,
  accent: "spring-mist",
  protect: [],
};

export const CITY_THEMES = {
  luoyang: LUOYANG_THEME,
  kaifeng: KAIFENG_THEME,
  xian: XIAN_THEME,
  hangzhou: HANGZHOU_THEME,
};
// 2차 4도시 테마(2027-01-02). 1차까지의 themeFor 계약(나머지 거점은 null)을 지키기 위해 별도 표로 둔다.
export const CITY_AVENUE_BATCH2_THEMES = {
  suzhou: SUZHOU_THEME,
  chengdu: CHENGDU_THEME,
  yangzhou: YANGZHOU_THEME,
  nanjing: NANJING_THEME,
};
// 3차 3도시 테마(2027-01-02) — 11도시 완성. 1·2차 계약(themeFor·CITY_AVENUE_HUBS 등)은 그대로 둔다.
export const CITY_AVENUE_BATCH3_THEMES = {
  wuhan: WUHAN_THEME,
  chongqing: CHONGQING_THEME,
  jinan: JINAN_THEME,
};

/** 1차까지의 공개 조회(기존 계약 유지 — 2·3차 7도시에는 null). */
export function themeFor(layoutOrId) {
  const id = typeof layoutOrId === "string" ? layoutOrId : layoutOrId && layoutOrId.id;
  return id ? (CITY_THEMES[id] || null) : null;
}

/** 1·2·3차 전체(11도시) 대로 테마 조회 — 공용 빌더·현판 내림이 쓴다. */
export function avenueThemeFor(layoutOrId) {
  const id = typeof layoutOrId === "string" ? layoutOrId : layoutOrId && layoutOrId.id;
  return id ? (CITY_THEMES[id] || CITY_AVENUE_BATCH2_THEMES[id] || CITY_AVENUE_BATCH3_THEMES[id] || null) : null;
}
