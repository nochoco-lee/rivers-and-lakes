// city-themes.js — 대도시 대로 생활화 공용 테마 (2027-01-01, 순수·THREE 비의존)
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
//  · 테마는 데이터만 담는다(함수 없음). 모든 좌표는 레이아웃 + 시드로 결정론적이다.
import { HZ_FISHING } from "./fishing-rules.js";

// 대도시 대로 생활화 옵트인 거점 — 낙양(파일럿) + 1차 3도시
export const CITY_AVENUE_HUBS = ["luoyang", "kaifeng", "xian", "hangzhou"];
// 1차 배치(이번 작업에서 새로 옵트인한 3곳). 낙양은 기존 buildLuoyangPilot 경로를 그대로 탄다.
export const AVENUE_BATCH1_HUBS = ["kaifeng", "xian", "hangzhou"];
export function isCityAvenueHub(id) {
  return CITY_AVENUE_HUBS.includes(id);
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

export const CITY_THEMES = {
  luoyang: LUOYANG_THEME,
  kaifeng: KAIFENG_THEME,
  xian: XIAN_THEME,
  hangzhou: HANGZHOU_THEME,
};

export function themeFor(layoutOrId) {
  const id = typeof layoutOrId === "string" ? layoutOrId : layoutOrId && layoutOrId.id;
  return id ? (CITY_THEMES[id] || null) : null;
}
