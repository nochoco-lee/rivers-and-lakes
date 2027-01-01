// npc-dna.js — 일반 NPC 외형 DNA (순수·결정적, DOM/THREE 없음)
//   data/npc-profiles/{hubId}.json(전 29거점 1,946명 — 소림은 data/npc-profiles/shaolin.json)의 실제 필드와
//   hub-layouts 의 role·job·roleTitle 로부터 같은 입력 → 같은 외형(얼굴 파라미터·키/체격·머리·옷 색)을 만든다.
//
//   · 소림 승려 고증(필수): 승려는 반드시 bald(민머리). 속인·향객·상인·노부·산문 손님·속가 인물은
//     나이·성별·직함에 맞게 topknot(상투) / loose(묶은 긴머리) / bun(쪽머리) 중 하나.
//   · 키는 0.94~1.05 (y=0 기준 스케일 — 발이 바닥에 뜨거나 파묻히지 않는다). 체격은 어깨·몸통 폭 배수.
//   · 얼굴 파라미터는 hero-face.js paintFace 의 DNA 옵션(눈 위치/크기/각도, 눈썹 각도/두께/간격, 코 폭/길이,
//     입 폭/두께/표정, 주름/수염 강도, 따뜻한 피부 톤 팔레트)으로 그대로 들어간다.

// ---------- 작은 수학 유틸 ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** FNV-1a 32bit 문자열 해시 — 어디서나 같은 값 */
export function dnaHash(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
/** 시드 결정적 난수 (mulberry32) → () => [0,1) */
export function dnaRandom(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 따뜻한 동양 피부 톤 팔레트 ----------
export const NPC_SKIN_TONES = ["#c58c69", "#c99470", "#be8360", "#b77a58", "#d09a77", "#c68a62", "#b98062", "#cf9877"];

// ---------- 의복 팔레트 (절제된 저채도) ----------
// 승려 = 승복 톤(회색·먹색·황갈·누런 가사·청회·남회·황토·회갈). 속인 = 한복·포 톤.
export const MONK_PALETTES = [
  { key: "m0", name: "회색 승복", robe: 0x77726a, robeDark: 0x4a453d, inner: 0xcdc6b4, sash: 0x4a3a2c, trousers: 0x3a3a3c },
  { key: "m1", name: "먹색 승복", robe: 0x34322f, robeDark: 0x1f1d1b, inner: 0xc4bca8, sash: 0x40342a, trousers: 0x2a2a2e },
  { key: "m2", name: "황갈 승복", robe: 0x8a6a3c, robeDark: 0x5c4424, inner: 0xd6c8aa, sash: 0x5a3e22, trousers: 0x3e3a32 },
  { key: "m3", name: "누런 가사", robe: 0xa4813f, robeDark: 0x6e5426, inner: 0xded2b8, sash: 0x7a3a22, trousers: 0x45403a },
  { key: "m4", name: "청회 승복", robe: 0x5c6668, robeDark: 0x39444a, inner: 0xcac8ba, sash: 0x3c3a34, trousers: 0x30363a },
  { key: "m5", name: "남회 승복", robe: 0x404a58, robeDark: 0x262e3a, inner: 0xc8c4b6, sash: 0x3a2e26, trousers: 0x2c2e36 },
  { key: "m6", name: "황토 승복", robe: 0x7a6338, robeDark: 0x4e3f22, inner: 0xd2c6ac, sash: 0x4a3422, trousers: 0x38342c },
  { key: "m7", name: "회갈 승복", robe: 0x6a6052, robeDark: 0x453c30, inner: 0xc8beaa, sash: 0x5a2e22, trousers: 0x34302a },
];
export const LAY_PALETTES = [
  { key: "l0", name: "무명 베이지", robe: 0xb8a888, robeDark: 0x7d725a, inner: 0xe4dcc6, sash: 0x5a4a36, trousers: 0x55504a },
  { key: "l1", name: "쪽빛 무명", robe: 0x3e5e7e, robeDark: 0x263c54, inner: 0xdcd8c8, sash: 0x8a6a3a, trousers: 0x3a3c44 },
  { key: "l2", name: "다갈 포", robe: 0x7c5c3e, robeDark: 0x503a26, inner: 0xd8cfb8, sash: 0x3a2e22, trousers: 0x4a443a },
  { key: "l3", name: "숯색 포", robe: 0x43423e, robeDark: 0x2a2926, inner: 0xcfc8b6, sash: 0x6a4e32, trousers: 0x3a3834 },
  { key: "l4", name: "자주빛", robe: 0x7a4050, robeDark: 0x4e2834, inner: 0xe0d4c2, sash: 0x8a6a3a, trousers: 0x40343a },
  { key: "l5", name: "옥색", robe: 0x4e7a6a, robeDark: 0x305044, inner: 0xdad8c4, sash: 0x7a5a34, trousers: 0x3c443e },
  { key: "l6", name: "황토", robe: 0x9a7a4a, robeDark: 0x66502e, inner: 0xe0d6be, sash: 0x5a3a26, trousers: 0x4c453a },
  { key: "l7", name: "연회", robe: 0x9a9a94, robeDark: 0x66665e, inner: 0xe6e0d2, sash: 0x4a4a52, trousers: 0x44464c },
  { key: "l8", name: "쪽물", robe: 0x2e4a6a, robeDark: 0x1c3048, inner: 0xd4d4c6, sash: 0xa8843c, trousers: 0x2e323c },
  { key: "l9", name: "아청", robe: 0x384858, robeDark: 0x222e3a, inner: 0xd0ccbc, sash: 0x6a4a2e, trousers: 0x30323a },
  { key: "l10", name: "살구빛", robe: 0xb88a7a, robeDark: 0x805c50, inner: 0xeee2d0, sash: 0x6a4a3a, trousers: 0x5a4a44 },
  { key: "l11", name: "초록빛", robe: 0x6a8a70, robeDark: 0x46604a, inner: 0xe8e2d0, sash: 0x8a5a44, trousers: 0x4a4e46 },
  { key: "l12", name: "보라빛", robe: 0x6e5a7a, robeDark: 0x463a50, inner: 0xe4dccc, sash: 0x9a7a44, trousers: 0x40384a },
  { key: "l13", name: "노란 베", robe: 0xc0a86a, robeDark: 0x86703e, inner: 0xf0e8d2, sash: 0x7a4a30, trousers: 0x5a5040 },
];
const FEMALE_LAY_PALETTES = [10, 11, 12, 13, 7, 1, 8];
const MALE_LAY_PALETTES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 6, 0];

// ---------- 소림사 115명 승려/속인 분류 (data/npc-profiles/shaolin.json · hub-layouts.json 전수 확인) ----------
// 법명 접두(혜·각·도·법·청·심·무·정·원·연·성·고·수·문·차·기·묵 등)와 승려 직함(승려·무승·노승·행자승·시자·사범·제자·
// 좌주·법사·장로·주사·지갑·향도승…) 및 배경·인연 문구("방장 시자" "스님의 수제자" "노승끼리")로 확정한 목록이다.
// 방장 스님(shaolin_abbot)은 전용 hero_abbot 모델이라 여기 포함되지만 v2 파일럿에서는 교체하지 않는다.
export const SHAOLIN_MONK_IDS = new Set([
  "shaolin_abbot",
  "shaolin_guard1", "shaolin_guard2", "shaolin_inner_guard", "shaolin_pavilion_monk", "shaolin_sweeper", "shaolin_path_monk2",
  "shaolin_host", "shaolin_cook", "shaolin_sect_pharmacist", "shaolin_sect_smith", "shaolin_npc1", "shaolin_disciple2",
  "shaolin_patrol1", "shaolin_bell_monk", "shaolin_drum_monk", "shaolin_kitchen_diner", "shaolin_kitchen_helper",
  "shaolin_dining_cook", "shaolin_dining_six", "shaolin_tea_monk", "shaolin_tea_drinker", "shaolin_assembly_clerk",
  "shaolin_train_master", "shaolin_train_disciple", "shaolin_nahan_master", "shaolin_nahan_disciple", "shaolin_chant_elder",
  "shaolin_chant_monk", "shaolin_zen_master", "shaolin_zen_monk", "shaolin_sermon_master", "shaolin_sermon_monk",
  "shaolin_west_dorm_monk", "shaolin_east_dorm_monk", "shaolin_novice", "shaolin_herb_monk", "shaolin_pagoda_keeper",
  "shaolin_pagoda_storekeeper", "shaolin_med_helper", "shaolin_king_guard", "shaolin_king_monk", "shaolin_outer_walker",
  "shaolin_chief_disciple", "shaolin_librarian", "shaolin_discipline", "shaolin_elder", "shaolin_sutra_copy",
  "shaolin_vinaya_disciple", "shaolin_ancestor_keeper", "shaolin_sermon_core", "shaolin_dharma_meditator",
  "shaolin_elder_core", "shaolin_zen_dorm_monk", "shaolin_monk_dorm1", "shaolin_monk_dorm2", "shaolin_abbot_attendant",
  "shaolin_garden_keeper", "shaolin_core_walker", "shaolin_arena_master", "shaolin_arena_attendant", "shaolin_arena_rumor_monk",
  "shaolin_arena_watcher", "shaolin_arena_trainee1", "shaolin_arena_trainee2", "shaolin_arena_spectator1",
  "shaolin_herbgarden_monk", "shaolin_teapav_master", "shaolin_teapav_gomaster", "shaolin_plum_master", "shaolin_plum_disciple",
  "shaolin_plum_archer", "shaolin_stele_keeper", "shaolin_stele_pilgrim",
]);
// 속인 여성(이름·배경의 '그녀'·직함으로 확인) — 쪽머리/묶은머리 배정
export const SHAOLIN_FEMALE_IDS = new Set([
  "shaolin_clothier", "shaolin_restaurant", "shaolin_tea", "shaolin_resident2", "shaolin_resident5", "shaolin_traveler1",
  "shaolin_school_student", "shaolin_rest_guest", "shaolin_stall_tteok", "shaolin_stall_herb", "shaolin_stall_tea",
  "shaolin_pilgrim1", "shaolin_pilgrim2", "shaolin_pilgrim3", "shaolin_inn_rumor", "shaolin_market_incense",
]);
// ---------- 정파 7개 거점 문파 고증 (2026-12-31 Batch 1: 무당·화산·아미·곤륜·청성·공동·점창) ----------
//   · 무당파 도사 = 상투(topknot) + 청·백·현 태극 도포.
//   · 화산파 검객 = topknot/loose + 청·백·매화연홍 검객복.
//   · 아미파 비구니(사태·여승·스님·노수·법사·사범·장로·수제자·문지기…) = 민머리(bald) + 절제된 회청·황갈 승복,
//     속가 여제자·여신도 = 쪽머리/묶은머리(bun/loose) + 소박한 아미 복색. 아미파 문중은 전원 여성.
//   · 곤륜파 = 백·옥청·빙백 도포 / 청성파 = 송록·청회·심청 도포 / 공동파 = 황갈·먹회·암록 무복 / 점창파 = 남백·청옥·연회 검객복.
//   · 속인(마을 상인·주민·노점 등)은 기존 속인 팔레트·머리 규칙 그대로.
export const SECT_HUB_IDS = ["wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang"];
const SECT_HUB_SET = new Set(SECT_HUB_IDS);
export const SECT_PALETTES = {
  wudang: [
    { key: "wd0", name: "태극 백도포", robe: 0xd9d5c8, robeDark: 0x2f4661, inner: 0xece8dc, sash: 0x30507a, trousers: 0x2f3846 },
    { key: "wd1", name: "청백 도포", robe: 0x42607e, robeDark: 0x27394c, inner: 0xe2dfd2, sash: 0xd7d2c4, trousers: 0x2c3440 },
    { key: "wd2", name: "현청 도포", robe: 0x2b3a4d, robeDark: 0x17202c, inner: 0xccd1d6, sash: 0xc7c0ae, trousers: 0x1f2630 },
    { key: "wd3", name: "청회 도포", robe: 0x55697a, robeDark: 0x33414e, inner: 0xe4e0d4, sash: 0xb49a62, trousers: 0x343c46 },
    { key: "wd4", name: "백현 도포", robe: 0xc6cacd, robeDark: 0x39424c, inner: 0xf0ece2, sash: 0x2c3f56, trousers: 0x3a4149 },
    { key: "wd5", name: "태청 도포", robe: 0x36546f, robeDark: 0x1f3347, inner: 0xdcd8c8, sash: 0xd8d3c4, trousers: 0x28303a },
  ],
  huashan: [
    { key: "hs0", name: "청백 검객복", robe: 0xd3d0c8, robeDark: 0x5e2147, inner: 0xeeeae0, sash: 0x9a3a52, trousers: 0x2c3440 },
    { key: "hs1", name: "매화연홍 검객복", robe: 0x3d5c7a, robeDark: 0x26394f, inner: 0xe6e2d6, sash: 0xc85a7a, trousers: 0x2c3240 },
    { key: "hs2", name: "청운 검객복", robe: 0x4a6a86, robeDark: 0x2c4058, inner: 0xdcd8ca, sash: 0xb04a62, trousers: 0x2a303c },
    { key: "hs3", name: "백매 검객복", robe: 0xe0dcd2, robeDark: 0x4c6a84, inner: 0xf2eee4, sash: 0xc85a7a, trousers: 0x343c4a },
    { key: "hs4", name: "월백 검객복", robe: 0xc8ccd0, robeDark: 0x5a3048, inner: 0xeeeadf, sash: 0x8a2e44, trousers: 0x30343e },
    { key: "hs5", name: "심청 검객복", robe: 0x2f4a64, robeDark: 0x1c2e42, inner: 0xd6d6ca, sash: 0xd06a84, trousers: 0x262c38 },
  ],
  emei: [], // 아미파 문중은 비구니=승복(MONK_PALETTES) · 속가 여제자=EMEI_LAY_PALETTES
  kunlun: [
    { key: "kl0", name: "빙백 도포", robe: 0xe4e8ea, robeDark: 0x7f97ab, inner: 0xf4f6f6, sash: 0x5f7f9a, trousers: 0x8aa0b2 },
    { key: "kl1", name: "옥청 도포", robe: 0x7fa3b8, robeDark: 0x4c6b82, inner: 0xeef2f2, sash: 0xd6e0e4, trousers: 0x566f82 },
    { key: "kl2", name: "설산 도포", robe: 0xc4d2da, robeDark: 0x64819a, inner: 0xf2f4f4, sash: 0x45627a, trousers: 0x7890a2 },
    { key: "kl3", name: "빙심 도포", robe: 0x3f5f7c, robeDark: 0x243a50, inner: 0xe2eaee, sash: 0xb8c8d2, trousers: 0x2c3c4c },
    { key: "kl4", name: "옥빙 도포", robe: 0xa8c4d2, robeDark: 0x5a7a92, inner: 0xf0f4f4, sash: 0x2f4e68, trousers: 0x5c7386 },
    { key: "kl5", name: "한설 도포", robe: 0xd6dfe4, robeDark: 0x48647e, inner: 0xf6f7f7, sash: 0x7f97ab, trousers: 0x6a8296 },
  ],
  qingcheng: [
    { key: "qc0", name: "송록 도포", robe: 0x3f6a58, robeDark: 0x254238, inner: 0xdfe4d6, sash: 0x9a8a56, trousers: 0x2e3a34 },
    { key: "qc1", name: "청회 도포", robe: 0x4f666e, robeDark: 0x2e4048, inner: 0xd8dcd4, sash: 0x6a7a52, trousers: 0x303a3e },
    { key: "qc2", name: "심청 도포", robe: 0x2c4a56, robeDark: 0x182e38, inner: 0xd2d8d2, sash: 0x8a7a48, trousers: 0x222e34 },
    { key: "qc3", name: "송청 도포", robe: 0x35605a, robeDark: 0x1f3c38, inner: 0xe0e4d8, sash: 0xa89258, trousers: 0x2a3632 },
    { key: "qc4", name: "죽청 도포", robe: 0x46785c, robeDark: 0x2a4a3a, inner: 0xdee4d4, sash: 0x4a6a6a, trousers: 0x2e3c32 },
    { key: "qc5", name: "청록 도포", robe: 0x3a5e6a, robeDark: 0x203a44, inner: 0xd6dcd4, sash: 0x7a8a4e, trousers: 0x28343a },
  ],
  kongtong: [
    { key: "kt0", name: "황갈 무복", robe: 0x8a6a3c, robeDark: 0x5c4424, inner: 0xd8caac, sash: 0x4a3a26, trousers: 0x3e362c },
    { key: "kt1", name: "먹회 무복", robe: 0x4a4741, robeDark: 0x2c2a26, inner: 0xcfc6b2, sash: 0x6a5234, trousers: 0x32302c },
    { key: "kt2", name: "암록 무복", robe: 0x3a4a3a, robeDark: 0x222e22, inner: 0xccc6b0, sash: 0x7a5e38, trousers: 0x2a302a },
    { key: "kt3", name: "황토 무복", robe: 0x7a5e36, robeDark: 0x4e3c20, inner: 0xd4c6a8, sash: 0x3a3024, trousers: 0x38322a },
    { key: "kt4", name: "회갈 무복", robe: 0x625a4a, robeDark: 0x3e382c, inner: 0xcabfa8, sash: 0x5c4630, trousers: 0x322e28 },
    { key: "kt5", name: "농회 무복", robe: 0x504c3c, robeDark: 0x302d24, inner: 0xcfc8b4, sash: 0x806440, trousers: 0x34302a },
  ],
  diancang: [
    { key: "dc0", name: "남백 검객복", robe: 0xdcd8ce, robeDark: 0x4a7a72, inner: 0xf0ece2, sash: 0xb86a5a, trousers: 0x3a4a48 },
    { key: "dc1", name: "청옥 검객복", robe: 0x4a8a7e, robeDark: 0x2c5a52, inner: 0xe2e6dc, sash: 0xc8b078, trousers: 0x2e3e3c },
    { key: "dc2", name: "연회 검객복", robe: 0x8a7a82, robeDark: 0x5a4a54, inner: 0xe6e0d6, sash: 0xc46a72, trousers: 0x3a3238 },
    { key: "dc3", name: "옥청 검객복", robe: 0x5a8a8a, robeDark: 0x356060, inner: 0xdee4dc, sash: 0xa8a070, trousers: 0x324444 },
    { key: "dc4", name: "남백청 검객복", robe: 0xc8d0ca, robeDark: 0x3f6e68, inner: 0xeeeae0, sash: 0x9a5a52, trousers: 0x3c4c4a },
    { key: "dc5", name: "창산 검객복", robe: 0x3e6a68, robeDark: 0x244444, inner: 0xd8ded6, sash: 0xc0906a, trousers: 0x2a3636 },
  ],
};
// 아미파 속가 여제자·여신도 — 절제되고 소박한 아미 복색 (화려한 강남 색은 쓰지 않는다)
export const EMEI_LAY_PALETTES = [
  { key: "em0", name: "아미 회백 무명", robe: 0xcfd2cc, robeDark: 0x87948e, inner: 0xeeece4, sash: 0x6a7a72, trousers: 0x6a706c },
  { key: "em1", name: "아미 담청 무명", robe: 0x6e8a8e, robeDark: 0x466066, inner: 0xe4e8e2, sash: 0xb0a888, trousers: 0x4c5a5c },
  { key: "em2", name: "아미 연갈 무명", robe: 0xa89878, robeDark: 0x746848, inner: 0xeee8d8, sash: 0x7a6a4c, trousers: 0x605a48 },
  { key: "em3", name: "아미 옥회 무명", robe: 0x7c9484, robeDark: 0x50685a, inner: 0xe6e8dc, sash: 0x948a68, trousers: 0x50594e },
  { key: "em4", name: "아미 소청 무명", robe: 0x8ea2a6, robeDark: 0x5c7076, inner: 0xe8ece8, sash: 0xa09474, trousers: 0x586466 },
];
// ---------- 도시·강호 마을 12곳 (2026-12-31 Batch 2) ----------
//   항주·소주·낙양·개봉·성도·장안·양주·금릉·중경·제남·무창·객잔 마을.
//   문파 도포가 아니라 도시 직업·신분의 복색: 도시 서민(c0~), 관군·포쾌 제복(gv0~), 상인 비단(mr0~),
//   기생(gsl0~), 뱃사공(bt0~), 사파·수배범(sp0~), 사천 당가(dg0~). 문파 방문객(무당·화산·아미·곤륜·청성·공동·점창)은
//   그 문파의 팔레트를 그대로 입고, 사찰 승려(한산사·백마사·철탑·무후사·대안탑·유리탑·소림 무승…)는 민머리+승복이다.
export const CITY_HUB_IDS = ["hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village"];
const CITY_HUB_SET = new Set(CITY_HUB_IDS);
export const CITY_PALETTES = {
  // 도시 서민 — 소박한 무명·베·작업복
  commoner: [
    { key: "c0", name: "해묵은 무명 베", robe: 0xa89878, robeDark: 0x746848, inner: 0xe2dac4, sash: 0x5a4a36, trousers: 0x4e4a42 },
    { key: "c1", name: "쪽빛 작업복", robe: 0x3b5878, robeDark: 0x243a52, inner: 0xd8d6c6, sash: 0x8a6a3a, trousers: 0x363a44 },
    { key: "c2", name: "회갈 베옷", robe: 0x7a6a54, robeDark: 0x504434, inner: 0xd8cfb8, sash: 0x3a2e22, trousers: 0x464038 },
    { key: "c3", name: "먹회 포", robe: 0x47443c, robeDark: 0x2b2a26, inner: 0xcfc8b6, sash: 0x6a4e32, trousers: 0x38362f },
    { key: "c4", name: "황토 베", robe: 0x96784a, robeDark: 0x64502e, inner: 0xe0d6be, sash: 0x5a3a26, trousers: 0x4a433a },
    { key: "c5", name: "옥색 포", robe: 0x4c7668, robeDark: 0x2e4c42, inner: 0xd8d6c2, sash: 0x7a5a34, trousers: 0x3a423c },
    { key: "c6", name: "살구빛 포", robe: 0xb08676, robeDark: 0x7c5a4e, inner: 0xeee2d0, sash: 0x6a4a3a, trousers: 0x584842 },
    { key: "c7", name: "초록 무명", robe: 0x66806a, robeDark: 0x445846, inner: 0xe6e0ce, sash: 0x84584a, trousers: 0x484c44 },
    { key: "c8", name: "보랏빛 포", robe: 0x68567a, robeDark: 0x42364e, inner: 0xe2dad0, sash: 0x9a7a44, trousers: 0x3e3648 },
    { key: "c9", name: "자주빛 포", robe: 0x7a404e, robeDark: 0x4e2832, inner: 0xe0d4c2, sash: 0x8a6a3a, trousers: 0x40343a },
    { key: "c10", name: "노란 베", robe: 0xbca466, robeDark: 0x826e3c, inner: 0xf0e8d2, sash: 0x7a4a30, trousers: 0x584e3e },
  ],
  // 관군·포쾌 제복 — 감청·먹청·쪽청 + 붉은 띠
  official: [
    { key: "gv0", name: "감청 관군 제복", robe: 0x2e4460, robeDark: 0x1a2a3e, inner: 0xd2d4cc, sash: 0xa8382e, trousers: 0x262c34 },
    { key: "gv1", name: "먹청 포쾌 제복", robe: 0x26303c, robeDark: 0x141a22, inner: 0xcac8bc, sash: 0xa8382e, trousers: 0x20242a },
    { key: "gv2", name: "쪽청 관군 제복", robe: 0x38526e, robeDark: 0x20304a, inner: 0xd8d6ca, sash: 0xb88a3a, trousers: 0x2a323c },
  ],
  // 상인 비단 — 진홍·옥록·자주·청금·황금·연보라
  merchant: [
    { key: "mr0", name: "진홍 비단", robe: 0x8a3440, robeDark: 0x5a1e28, inner: 0xf0e4d0, sash: 0xc8a04a, trousers: 0x3e3038 },
    { key: "mr1", name: "옥록 비단", robe: 0x3e6e5a, robeDark: 0x224438, inner: 0xeee8d4, sash: 0xd0a850, trousers: 0x2e3a34 },
    { key: "mr2", name: "자주 비단", robe: 0x5e3e6a, robeDark: 0x3a2444, inner: 0xeee2d4, sash: 0xd2ae58, trousers: 0x3a3040 },
    { key: "mr3", name: "청금 비단", robe: 0x2e4a6a, robeDark: 0x1a2e44, inner: 0xe8e2d0, sash: 0xd4b056, trousers: 0x2a303a },
    { key: "mr4", name: "황금 비단", robe: 0xa88a44, robeDark: 0x6e5828, inner: 0xf2ead0, sash: 0x8a2e2a, trousers: 0x4c4030 },
    { key: "mr5", name: "연보라 비단", robe: 0x7e6a8e, robeDark: 0x4e4058, inner: 0xf0e8dc, sash: 0xc0a058, trousers: 0x443a4c },
  ],
  // 기생 — 연분홍·자줏빛·쪽빛·노란 비단
  gisaeng: [
    { key: "gsl0", name: "연분홍 기생복", robe: 0xc88a94, robeDark: 0x8a5660, inner: 0xf6ece4, sash: 0x9a3a52, trousers: 0x6a4a52 },
    { key: "gsl1", name: "자줏빛 기생복", robe: 0x7e4a7e, robeDark: 0x4c2a4c, inner: 0xf4e8e0, sash: 0xd0a850, trousers: 0x4a3450 },
    { key: "gsl2", name: "쪽빛 기생복", robe: 0x3e5e8a, robeDark: 0x223a5a, inner: 0xf2eee4, sash: 0xd46a84, trousers: 0x2e3a52 },
    { key: "gsl3", name: "노란 기생복", robe: 0xc8a85a, robeDark: 0x866c34, inner: 0xfaf0dc, sash: 0x9a3a44, trousers: 0x5e4c3a },
  ],
  // 뱃사공·어부 — 강물 쪽빛·짚색 베
  boat: [
    { key: "bt0", name: "뱃일 쪽빛", robe: 0x34506a, robeDark: 0x1e3246, inner: 0xd0cbb8, sash: 0x7a5c38, trousers: 0x2a323c },
    { key: "bt1", name: "짚색 베", robe: 0xa2926c, robeDark: 0x6c6044, inner: 0xded6c0, sash: 0x5a4630, trousers: 0x4c4638 },
  ],
  // 사파·수배범 — 먹자색·암록·자갈
  sapa: [
    { key: "sp0", name: "먹자색 왈패복", robe: 0x3a2c34, robeDark: 0x201820, inner: 0xb8b0a0, sash: 0x7a2e2e, trousers: 0x26222a },
    { key: "sp1", name: "암록 왈패복", robe: 0x2c3a30, robeDark: 0x18221c, inner: 0xb0aa9a, sash: 0x6a5a34, trousers: 0x222822 },
    { key: "sp2", name: "자갈색 왈패복", robe: 0x4a4038, robeDark: 0x2a2420, inner: 0xc0b8a4, sash: 0x8a3a2e, trousers: 0x2e2a26 },
  ],
  // 사천 당가 — 자흑·먹보라
  dangga: [
    { key: "dg0", name: "자흑 당가 무복", robe: 0x3a2a48, robeDark: 0x1e1428, inner: 0xc8c0c8, sash: 0x8a4a7a, trousers: 0x241c2c },
    { key: "dg1", name: "먹보라 당가 무복", robe: 0x4a3658, robeDark: 0x281c32, inner: 0xccc4cc, sash: 0xa85a8a, trousers: 0x2c2234 },
  ],
};
// 문파 방문객(도시에 내려온 각 문파 문인) — 문파 팔레트 재사용
const CITY_VISITOR_SECT = [
  [/무당파/, "wudang"], [/화산파/, "huashan"], [/아미파/, "emei"], [/곤륜파/, "kunlun"],
  [/청성파/, "qingcheng"], [/공동파/, "kongtong"], [/점창파/, "diancang"],
];
const CITY_OFFICIAL_RE = /관졸|포두|총포두|포쾌|무관$|경비|관군/;
const CITY_MERCHANT_TITLE_RE = /서점|서원|부학|상인|상회|상단|비단|포목|전당포|잡화|미곡|어항|점심포|화훼|약재상|약방|객잔|주막|주루|다루|마방|창고|염상|서역|직조|자수|행수|회주|장인/;

/** 도시·마을 12곳 의복·머리 계열. 대상이 아니면 null. input.hub 를 반드시 넘긴다(hub-layout 이 넘김). */
export function cityLookFor(input = {}) {
  const p = input.profile || input;
  const hub = String(input.hub || p.hub || "");
  if (!CITY_HUB_SET.has(hub)) return null;
  const title = String(input.roleTitle || p.title || input.title || "");
  const job = String(input.job || p.job || "");
  if (/당가/.test(title)) return { hub, group: "dangga", visitorSect: null };
  for (const [re, sect] of CITY_VISITOR_SECT) if (re.test(title)) return { hub, group: "visitor", visitorSect: sect };
  if (/개방/.test(title) && /제자|순찰|거지|분타|소식/.test(title)) return { hub, group: "commoner", visitorSect: null }; // 개방은 문파 도포 대신 서민 복색
  if ((job === "officer" || job === "patrol" || job === "guard") && CITY_OFFICIAL_RE.test(title)) return { hub, group: "official", visitorSect: null };
  if (job === "gisaeng" || /기녀|기루/.test(title)) return { hub, group: "gisaeng", visitorSect: null };
  if (job === "gambling_host" || job === "informant" || job === "sapa" || job === "wanted" || (!job && /왈패|도박꾼|도적|수배범|복수자/.test(title))) return { hub, group: "sapa", visitorSect: null };
  if (job === "boatman" || /뱃사공|뱃사람|어부/.test(title)) return { hub, group: "boat", visitorSect: null };
  // job 이 merchant 로 놓였어도 구경꾼·아낙·학동·주민·짐꾼 같은 직함은 서민 복색
  if (/아낙|구경|여행객|주민|짐꾼|선생|학동|서생|행상|좌판/.test(title)) return { hub, group: "commoner", visitorSect: null };
  if (job === "innkeeper" || job === "restaurant_host" || job === "tea_host") return { hub, group: "merchant", visitorSect: null }; // 객잔·주루·다루 주인
  if ((job === "merchant" || !job) && CITY_MERCHANT_TITLE_RE.test(title)) return { hub, group: "merchant", visitorSect: null };
  return { hub, group: "commoner", visitorSect: null };
}


// ---------- 사파·마교·개방·새외·접경 9곳 (2026-12-31 Batch 3) ----------
//   · magyo_hq / magyo_outpost — 마교 교도: 흑·암적·자흑 무복(mg0~), 마을 상인·주민은 도시 서민·상인 복색.
//   · surochae — 수로채 수적: 청회·갈색 무복(sc0~), 머리 loose/topknot(두건 메시는 모델에 없음).
//   · nokrim — 녹림 산적: 황갈·쑥녹 거친 무복(nk0~), 머리 loose 중심.
//   · heukdo — 흑도: 먹회·흑갈 무복(hd0~).
//   · nanman — 남만: 짙은 청·적·토황(nm0~).
//   · bukhae — 북해빙궁: 설백·빙청·남청(bk0~).
//   · gaebang — 개방 거지: 낡은 회갈·누더기(gb0~), 머리 loose/topknot.
//   · border_market — 접경 시장: 곤륜 순찰 제자(kunlun)·정파 협객·관졸(gv)·표국(escort)·사역 상회(caravan)·암시장(sp)·개방 거지(gb)·일반 상인·주민.
export const B3_HUB_IDS = ["magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market"];
const B3_HUB_SET = new Set(B3_HUB_IDS);
export const B3_PALETTES = {
  magyo: [
    { key: "mg0", name: "흑마 무복", robe: 0x1f1b22, robeDark: 0x0f0c12, inner: 0x9a8f86, sash: 0x8a1f24, trousers: 0x16141a },
    { key: "mg1", name: "암적 무복", robe: 0x3a1b20, robeDark: 0x1f0d11, inner: 0xa89a8e, sash: 0xa82a2a, trousers: 0x1e1618 },
    { key: "mg2", name: "자흑 무복", robe: 0x2a1d38, robeDark: 0x150e1e, inner: 0x9c90a0, sash: 0x7a2444, trousers: 0x18131f },
    { key: "mg3", name: "흑철 무복", robe: 0x28262c, robeDark: 0x141318, inner: 0x9a9690, sash: 0x8e2a22, trousers: 0x191a1f },
    { key: "mg4", name: "혈흑 무복", robe: 0x2e1318, robeDark: 0x180a0c, inner: 0xa08882, sash: 0x9c2c2c, trousers: 0x1b1113 },
    { key: "mg5", name: "먹자 무복", robe: 0x342230, robeDark: 0x1c111a, inner: 0x9e9098, sash: 0x6a3a2a, trousers: 0x1d151c },
  ],
  surochae: [
    { key: "sc0", name: "물빛 청회 무복", robe: 0x3a4c5c, robeDark: 0x20303c, inner: 0xc6c4b6, sash: 0x6a4a2c, trousers: 0x2a323c },
    { key: "sc1", name: "강변 갈색 무복", robe: 0x6a4e34, robeDark: 0x3e2e1e, inner: 0xd2c8b0, sash: 0x3a2e24, trousers: 0x342e26 },
    { key: "sc2", name: "짙은 청회 무복", robe: 0x2e424e, robeDark: 0x18262e, inner: 0xbcc0b6, sash: 0x7a3a28, trousers: 0x222a30 },
    { key: "sc3", name: "흙갈 수적복", robe: 0x5c4632, robeDark: 0x34281c, inner: 0xc8bea8, sash: 0x4c5a6a, trousers: 0x2e2820 },
    { key: "sc4", name: "회청 수적복", robe: 0x46525c, robeDark: 0x28323a, inner: 0xc4c2b4, sash: 0x6a4a2c, trousers: 0x262e34 },
  ],
  nokrim: [
    { key: "nk0", name: "황갈 산적복", robe: 0x7a5c34, robeDark: 0x4a371e, inner: 0xd2c4a4, sash: 0x3e2e1c, trousers: 0x3a3124 },
    { key: "nk1", name: "쑥녹 산적복", robe: 0x56603a, robeDark: 0x343c22, inner: 0xc8c6a8, sash: 0x5c4026, trousers: 0x2e3222 },
    { key: "nk2", name: "거친 갈색 무복", robe: 0x684c30, robeDark: 0x3c2b1a, inner: 0xccc0a4, sash: 0x4a4428, trousers: 0x322a1e },
    { key: "nk3", name: "모녹 무복", robe: 0x465238, robeDark: 0x283020, inner: 0xc2c0a2, sash: 0x6a4a2a, trousers: 0x2a2e20 },
    { key: "nk4", name: "황토 무복", robe: 0x8a6c3c, robeDark: 0x564222, inner: 0xd8caaa, sash: 0x4e3420, trousers: 0x3e3426 },
    { key: "nk5", name: "짙은 쑥색 무복", robe: 0x3e4832, robeDark: 0x242c1c, inner: 0xbebc9e, sash: 0x5a4026, trousers: 0x252a1e },
  ],
  heukdo: [
    { key: "hd0", name: "먹회 왈패복", robe: 0x32323a, robeDark: 0x1a1a20, inner: 0xb4b0a6, sash: 0x7a2e2c, trousers: 0x202026 },
    { key: "hd1", name: "흑갈 왈패복", robe: 0x3a3028, robeDark: 0x201a14, inner: 0xb0a898, sash: 0x8a3a2a, trousers: 0x26201a },
    { key: "hd2", name: "어두운 회자 왈패복", robe: 0x382e34, robeDark: 0x1e181c, inner: 0xb2aaac, sash: 0x7a2440, trousers: 0x221c20 },
    { key: "hd3", name: "숯갈 무복", robe: 0x2c2822, robeDark: 0x161410, inner: 0xaaa290, sash: 0x6e3a26, trousers: 0x1c1a16 },
    { key: "hd4", name: "잿빛 왈패복", robe: 0x44444c, robeDark: 0x26262c, inner: 0xbcb8ae, sash: 0x82322e, trousers: 0x2a2a30 },
  ],
  nanman: [
    { key: "nm0", name: "쪽빛 남만 무복", robe: 0x1e3a5a, robeDark: 0x102238, inner: 0xd0c8b0, sash: 0xb8442e, trousers: 0x16283e },
    { key: "nm1", name: "짙은 적 남만복", robe: 0x7a2a26, robeDark: 0x471614, inner: 0xd8ccb2, sash: 0xc8903c, trousers: 0x3a1c1a },
    { key: "nm2", name: "토황 남만복", robe: 0x9a7238, robeDark: 0x5e4520, inner: 0xe0d4b6, sash: 0x2e4e6e, trousers: 0x4a3a22 },
    { key: "nm3", name: "남청 남만복", robe: 0x24465e, robeDark: 0x132838, inner: 0xccc6b0, sash: 0xc05a30, trousers: 0x182c3a },
    { key: "nm4", name: "주홍 남만복", robe: 0x8a3228, robeDark: 0x501a14, inner: 0xdcd0b4, sash: 0xd0a040, trousers: 0x42201a },
    { key: "nm5", name: "황토 남만복", robe: 0x7e6232, robeDark: 0x4a3a1c, inner: 0xd8ccae, sash: 0x2c4c66, trousers: 0x3c301e },
  ],
  bukhae: [
    { key: "bk0", name: "설백 빙궁복", robe: 0xdce6ec, robeDark: 0x8aa4b8, inner: 0xf4f8fa, sash: 0x4a7aa0, trousers: 0x90a8ba },
    { key: "bk1", name: "빙청 빙궁복", robe: 0x7fb2cc, robeDark: 0x467490, inner: 0xeef4f8, sash: 0x2e4e76, trousers: 0x4e7a96 },
    { key: "bk2", name: "남청 빙궁복", robe: 0x2e4e7a, robeDark: 0x182b48, inner: 0xd6e2ea, sash: 0xa8c8dc, trousers: 0x1e3454 },
    { key: "bk3", name: "은청 빙궁복", robe: 0xa8c4d6, robeDark: 0x64849a, inner: 0xf0f6f8, sash: 0x35587a, trousers: 0x6e8ea4 },
    { key: "bk4", name: "빙람 빙궁복", robe: 0x4a7aa0, robeDark: 0x284c6c, inner: 0xe2eef4, sash: 0xc8dce8, trousers: 0x30567a },
    { key: "bk5", name: "한백 빙궁복", robe: 0xc4d4e0, robeDark: 0x7692a8, inner: 0xf6fafc, sash: 0x2c4c74, trousers: 0x7e9ab0 },
  ],
  gaebang: [
    { key: "gb0", name: "낡은 회갈 누더기", robe: 0x6a6050, robeDark: 0x3e372c, inner: 0xc4bca8, sash: 0x5a4a34, trousers: 0x3a352c },
    { key: "gb1", name: "바랜 베옷", robe: 0x8a7c62, robeDark: 0x584e3a, inner: 0xd4ccb8, sash: 0x4e402e, trousers: 0x4a4438 },
    { key: "gb2", name: "먹갈 누더기", robe: 0x4e4638, robeDark: 0x2c271e, inner: 0xb8b09c, sash: 0x6a4c32, trousers: 0x2e2a22 },
    { key: "gb3", name: "흙빛 거지옷", robe: 0x745e42, robeDark: 0x443624, inner: 0xc8bea6, sash: 0x54402a, trousers: 0x3c3326 },
    { key: "gb4", name: "잿빛 누더기", robe: 0x5a564e, robeDark: 0x33302a, inner: 0xbcb6a6, sash: 0x624a34, trousers: 0x35322c },
  ],
};
// 접경 시장의 이질 복색 — 정파 협객 · 표국 · 사역 상회
export const B3_MISC_PALETTES = {
  hero: [
    { key: "bh0", name: "청백 협객복", robe: 0x4a6a88, robeDark: 0x2a4258, inner: 0xe8e6da, sash: 0xc8b070, trousers: 0x2c3644 },
    { key: "bh1", name: "소백 협객복", robe: 0xc8ced2, robeDark: 0x4a6480, inner: 0xf2f2ec, sash: 0x3a5a80, trousers: 0x3a4656 },
  ],
  escort: [
    { key: "be0", name: "표국 감청 제복", robe: 0x2f4258, robeDark: 0x1a2836, inner: 0xd2ccb8, sash: 0xb8863a, trousers: 0x242c36 },
    { key: "be1", name: "표국 흑청 제복", robe: 0x243244, robeDark: 0x141e2a, inner: 0xc8c2b0, sash: 0xa83a2e, trousers: 0x1e242c },
  ],
  caravan: [
    { key: "cv0", name: "사역 토황 포", robe: 0x9a7a44, robeDark: 0x5e4a24, inner: 0xeee2c8, sash: 0x7a2e2a, trousers: 0x4a3e2c },
    { key: "cv1", name: "사역 짙은 청포", robe: 0x2e4a68, robeDark: 0x1a2e44, inner: 0xe4dcc8, sash: 0xc89a44, trousers: 0x28303c },
  ],
};

/** 사파·마교·개방·새외·접경 9곳 복색 분류. 대상이 아니면 null. */
export function b3LookFor(input = {}) {
  const p = input.profile || input;
  const hub = String(input.hub || p.hub || "");
  if (!B3_HUB_SET.has(hub)) return null;
  const title = String(input.roleTitle || p.title || input.title || "");
  const job = String(input.job || p.job || "");
  const zone = String(input.zone || p.zone || "");
  const role = String(input.role || p.role || "");
  if (hub === "border_market") {
    if (/곤륜/.test(title)) return { hub, group: "visitor", visitorSect: "kunlun", palHub: null };
    if (/협객/.test(title)) return { hub, group: "hero", palHub: null };
    if (job === "officer" || /관졸/.test(title)) return { hub, group: "official", palHub: null };
    if (job === "bureau_chief" || job === "escort" || /표사|표국/.test(title)) return { hub, group: "escort", palHub: null };
    if (job === "beggar" || /개방 거지/.test(title)) return { hub, group: "gaebang", palHub: null };
    if (/서역 상회/.test(title)) return { hub, group: "caravan", palHub: null };
    if (job === "gambling_host" || job === "informant" || role === "sapa" || /암시장|행상/.test(title)) return { hub, group: "sapa", palHub: null };
    if (job === "innkeeper" || job === "restaurant_host" || /포목|전당포|잡화/.test(title)) return { hub, group: "merchant", palHub: null };
    return { hub, group: "commoner", palHub: null };
  }
  let faction;
  if (hub === "magyo_outpost") faction = /혈운관 대장|순찰 교도|남문지기|연무장 교도/.test(title);
  else faction = !!zone && zone !== "village";
  if (!faction) {
    if (job === "gisaeng" || /기루/.test(title)) return { hub, group: "gisaeng", palHub: null };
    if (job === "gambling_host" || job === "informant" || /암시장|전당포/.test(title) || role === "sapa") return { hub, group: "sapa", palHub: null };
    if (job === "boatman" || /뱃사공/.test(title)) return { hub, group: "boat", palHub: null };
    if (job === "beggar" || /개방 거지/.test(title)) return { hub, group: "gaebang", palHub: null };
    if (job === "innkeeper" || job === "restaurant_host") return { hub, group: "merchant", palHub: null };
    if (job === "merchant" && /서점|포목|전당포|잡화|약|행상|건량|선구|안장|죽세공|가죽|건어|서역/.test(title)) return { hub, group: "merchant", palHub: null };
    return { hub, group: "commoner", palHub: null };
  }
  return { hub, group: "faction", palHub: (hub === "magyo_hq" || hub === "magyo_outpost") ? "magyo" : hub, visitorSect: null };
}

const SECT_NON_MEMBER_RE = /손님|나그네|여행객|노인$|주인$|객$/;
const EMEI_NUN_RE = /사태|여승|스님|노수|노승|법사|사범|장로|장문인|계율원|수제자|사형|승방|문지기|암자/;

/** NPC id 접두(무당_… 처럼 hub_ 접두)로 거점 id 를 얻는다. */
export function hubOfNpcId(id) {
  const s = String(id || "");
  const i = s.indexOf("_");
  return i > 0 ? s.slice(0, i) : "";
}

/**
 * 정파 7개 거점 문파 고증 분류. 대상이 아니면 null.
 * 반환: { hub, member, nun, gender: 'm'|'f'|null }
 *  · member: 문파 사람(도사·제자·장로·사범·문지기·지기·향도 등). zone 이 village 거나 손님·노인·주인·차객 이면 속인.
 *  · 아미파는 문중 전원 여성 — 사태·여승·스님·노수·노승·법사·사범·장로·장문인·계율원·수제자·사형·승방·문지기·암자 는 비구니(nun, bald).
 */
export function sectClassFor(input = {}) {
  const p = input.profile || input;
  const id = String(p.id || input.id || "");
  const hub = String(input.hub || p.hub || hubOfNpcId(id));
  if (!SECT_HUB_SET.has(hub)) return null;
  const title = String(p.title || p.roleTitle || input.title || input.roleTitle || "");
  const zone = String(input.zone || p.zone || "");
  let member;
  if (zone) member = zone !== "village" && !SECT_NON_MEMBER_RE.test(title);
  else member = !SECT_NON_MEMBER_RE.test(title) && /도사|도동|법사|제자|사형|사범|장로|장문인|수제자|수련생|스님|노수|노승|사태|향도|필사|강사|집사|지기|약동|조수|문지기|순찰|수호|산책|약초꾼|대장장이|검수련생|수문|계율원/.test(title);
  if (!member) return { hub, member: false, nun: false, gender: null };
  const g = p.gender === "f" ? "f" : (p.gender === "m" ? "m" : null);
  if (hub === "emei") {
    const nun = EMEI_NUN_RE.test(title);
    return { hub, member: true, nun, gender: "f" };
  }
  return { hub, member: true, nun: false, gender: g };
}

const MONK_TITLE_RE = /승려|스님|무승|노승|행자승|행자|대사|주지|방장|좌주|법사|장로|사형|사범|제자|시자|주사|면벽\s*고수|향도승|수문승|차승|약초승|순례승|소문승|연습승|수련승|구경승|참배\s*승리|승$/;
const DHARMA_PREFIX = /^(혜|각|도|법|청|심|무|정|원|연|성|고|수|문|차|기|묵|선|여)/;

/** 프로필/레이아웃 입력에서 승려 여부. 소림 115명은 확정 목록, 그 밖은 직함·법명 규칙으로 판정. */
export function isMonkProfile(input = {}) {
  const id = String(input.id || "");
  if (SHAOLIN_MONK_IDS.has(id)) return true;
  if (B3_HUB_SET.has(hubOfNpcId(id)) || B3_HUB_SET.has(String(input.hub || ""))) return false; // 사파·마교·새외·개방·접경은 승려 없음 (제자·거지 직함 오탐 방지)
  if (SECT_HUB_SET.has(hubOfNpcId(id))) return false; // 7개 정파 거점은 sectClassFor 가 판정(아미 비구니는 monk 로 따로 처리)
  const title = `${input.title || ""} ${input.roleTitle || ""}`.trim();
  if (CITY_HUB_SET.has(String(input.hub || ""))) return /승려|무승|순례승|행각승|비구|노승|도승/.test(title); // 도시·마을: 사찰 승려·소림 방문승만
  if (title && MONK_TITLE_RE.test(title)) return true;
  const name = String(input.name || "");
  if (/^(shaolin_|sobor_)/.test(id)) return false; // 소림 확정 목록에 없는 id 는 속인
  return name.length === 2 && DHARMA_PREFIX.test(name) && /승|사|자|주|법/.test(title);
}
/** 속인 여성 여부 (소림 확정 목록 + 이름 끝 글자 휴리스틱). 승려는 항상 남성. */
export function isFemaleProfile(input = {}) {
  const p = input.profile || input;
  const id = String(p.id || input.id || "");
  if (SHAOLIN_MONK_IDS.has(id)) return false;
  if (p.gender === "f") return true;
  if (p.gender === "m") return false;
  if (B3_HUB_SET.has(hubOfNpcId(id)) || B3_HUB_SET.has(String(input.hub || ""))) return false; // 프로필 도착 전에는 남성 기본값
  if (SECT_HUB_SET.has(hubOfNpcId(id))) {
    const sc = sectClassFor(input);
    if (sc && sc.member) return sc.gender === "f";
    if (SHAOLIN_FEMALE_IDS.has(id)) return true;
    return false;
  }
  if (isMonkProfile(input)) return false;
  if (SHAOLIN_FEMALE_IDS.has(id)) return true;
  if (/^shaolin_|^sobor_/.test(id)) return false;
  return /[아연령분하선심옥롱정숙]$/.test(String(input.name || "")) && !/노인|영감|장인|선생/.test(`${input.title || ""}${input.job || ""}`);
}

// ---------- 성격 → 표정·눈썹 기울기 ----------
const BROW_TILT = { 엄격함: 0.11, 냉철함: 0.09, 호승심: 0.1, 의협심: 0.06, 과묵함: 0.04, 신중함: 0.02, 무뚝뚝함: 0.02 };
const MOUTH_CURVE = { 쾌활함: 0.0024, 익살스러움: 0.0022, 낙천적: 0.002, 다정함: 0.0014, 온화함: 0.0012, 자애로움: 0.0012, 겸손함: 0.0006, 호기심: 0.0008, 무뚝뚝함: -0.0012, 엄격함: -0.0014, 냉철함: -0.001, 과묵함: -0.0008, 인내심: 0 };

const hex2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");

/**
 * 나이별 머리색 — 45세 미만은 반드시 흑갈~암갈(백발 0), 45~59세는 소금후추·짙은 회흑,
 * 60세 이상만 은회·은백/백발. (Batch 2: 청성 연매 27세 백발 점검에서 경계값을 45/60 으로 바로잡음)
 */
export function hairColorFor(age, seed = 0) {
  const r = dnaRandom(seed ^ 0x9e3779b9)();
  if (age < 45) return [0x1a1410, 0x1c1612, 0x231a13, 0x241b15, 0x2c2118, 0x32261c][Math.floor(r * 6) % 6]; // 흑갈~암갈
  if (age < 60) return [0x3b3630, 0x4a443c, 0x5a534a, 0x6a6258][Math.floor(r * 4) % 4];                    // 소금후추·짙은 회흑
  if (age < 70) return [0x8a857c, 0x9a958c, 0xa8a49c][Math.floor(r * 3) % 3];                           // 은회
  return [0xd2cec6, 0xe0dcd4, 0xc6c2ba][Math.floor(r * 3) % 3];                                          // 은백/백발
}
/** 머리색 밝기(0..765) — 백발 판정용 */
export function hairLuminance(hex) { return ((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255); }

/**
 * 3축 체격 분류 — "heavy"(거한) · "slim"(호리호리) · "std"(표준).
 * rnd 는 결정적 난수(배 나온 객잔 주인 60% 등 확률 판정용). 같은 입력·같은 시드 → 같은 결과.
 */
export function buildBulkFor(input = {}, rnd = () => 0.5) {
  const p = input.profile || input;
  const id = String(p.id || input.id || "");
  const title = String(p.title || p.roleTitle || input.title || input.roleTitle || "");
  const job = String(input.job || p.job || "");
  const role = String(input.role || p.role || "");
  const hub = String(input.hub || p.hub || hubOfNpcId(id));
  const age = Number(p.age ?? input.age ?? 36);
  const gender = input.gender || (p.gender === "f" ? "f" : "m");
  const lightness = Number(p.stats?.lightness ?? input.lightness ?? 0);
  const martial = Number(p.stats?.martial ?? input.martial ?? 0);
  // 호리호리 — 아이·점소이·서생·학동
  if (age < 16 || job === "kid") return "slim";
  if (job === "waiter" && !/반당/.test(title)) return "slim";
  if (/서생|선비|학동|약동|서기|선생|동자/.test(title) || job === "scholar") return "slim";
  // 거한 — 대장장이·포쾌 두목·표국주·표사·관졸·산적·마교 간부·남만 전사·무인 장사·배 나온 객잔 주인
  if (job === "smith" && !/조수/.test(title)) return "heavy";
  if (/총포두|포두|장두|표국주|표두/.test(title) || job === "bureau_chief") return "heavy";
  if ((role === "martial" || role === "hero") && (job === "escort" || /표사|협객|무인/.test(title))) return "heavy";
  if (role === "officer" || job === "officer") return "heavy";
  if (job === "innkeeper" && rnd() < 0.6) return "heavy";
  if ((role === "martial" || role === "sapa" || role === "hero") && (job === "merchant" || /상회|행수|상인/.test(title))) return "heavy";
  const muscle = role === "martial" || role === "sapa" || role === "chief" || role === "guard" || role === "patrol" || role === "hero";
  if (muscle && /대장$|두목|채주|부채주|부두목|호법|좌사자|우호법|혈수객|철사장|당주|족장|궁주|방주|분타주|전사|왈패|졸개|산적|장로$|원로|호객|교도/.test(title)) {
    if (hub === "gaebang" && !/방주|분타주|정보원 거지/.test(title)) return "std"; // 개방 거지·장로는 마른 몸
    if (hub === "bukhae" && /제자/.test(title)) return "std";
    if (hub === "nanman" && /술꾼/.test(title)) return "std";
    return "heavy";
  }
  // 호리호리 — 소녀·경공 고수
  if (gender === "f" && age < 23) return "slim";
  if (lightness >= 68 && lightness >= martial + 2) return "slim";
  return "std";
}

/**
 * NPC 외형 DNA. input = 프로필(data/npc-profiles/{hubId}.json 항목) 또는 { id, name, roleTitle, role, job, age, grit, martial, personality, origin }
 * 또는 { profile, role, job, roleTitle, id } — 필드는 있는 쪽에서 읽는다. 결정적(같은 입력 → 같은 출력).
 */
export function npcDna(input = {}) {
  const p = input.profile || input;
  const id = String(p.id || input.id || "");
  const name = String(p.name || input.name || "");
  const title = String(p.title || p.roleTitle || input.title || input.roleTitle || "");
  const role = String(input.role || p.role || "");
  const job = String(input.job || p.job || "");
  const hub = String(input.hub || p.hub || hubOfNpcId(id));
  const age = clamp(Number(p.age ?? input.age ?? 36), 8, 96);
  const stats = p.stats || {};
  const grit = clamp(Number(p.grit ?? stats.grit ?? input.grit ?? 45), 0, 100);
  const martial = clamp(Number(p.martial ?? stats.martial ?? input.martial ?? 10), 0, 100);
  const personality = String(p.personality || input.personality || "");
  const origin = String(p.origin || input.origin || "");
  const seed = dnaHash([id, name, title, role, job, age, grit, martial, personality, origin].join("|"));
  const rnd = dnaRandom(seed);
  const R = () => rnd();
  const sect = sectClassFor(input);
  const city = cityLookFor({ profile: p, id, name, title, role, job, hub });
  const b3 = b3LookFor({ profile: p, id, name, title, role, job, hub, zone: input.zone || p.zone || null });
  const b3RndF = dnaRandom(seed ^ 0x3c9a71e5);
  const B3R = () => b3RndF();
  const monk = sect && sect.member ? !!sect.nun : isMonkProfile({ id, name, title, role, job, hub });
  const gender = sect && sect.member
    ? (sect.gender || (sect.nun ? "f" : "m"))
    : (isFemaleProfile({ id, name, title, role, job, profile: p }) ? "f" : "m");

  // ── 머리 ──
  // 7개 정파 거점 문파원: 무당 도사=상투 고정, 곤륜·청성·공동 도사/제자=상투 중심(젊은 제자는 묶은머리),
  // 화산·점창 검객=상투/묶은머리, 아미 비구니=민머리(monk), 아미 속가 여제자=쪽머리/묶은머리.
  const sectRnd = dnaRandom(seed ^ 0x2f6b3c1d)();
  let hair;
  if (monk) hair = "bald";
  else if (sect && sect.member) {
    if (gender === "f") hair = sectRnd < 0.62 ? "bun" : "loose";
    else if (sect.hub === "wudang") hair = "topknot";
    else if (/장로|장문인|법사|사범|강사|도사|도동|도정|수제자|사형|집사/.test(title)) hair = "topknot";
    else if (sect.hub === "huashan" || sect.hub === "diancang") hair = sectRnd < 0.5 ? "topknot" : "loose";
    else hair = sectRnd < 0.6 ? "topknot" : "loose";
  }
  else if (b3) {
    if (b3.visitorSect) {
      if (gender === "f") hair = B3R() < 0.62 ? "bun" : "loose";
      else if (/장로|검객|순찰/.test(title)) hair = "topknot";
      else hair = B3R() < 0.5 ? "topknot" : "loose";
    } else if (b3.group === "faction") {
      if (gender === "f") hair = B3R() < 0.65 ? "bun" : "loose";
      else if (/대장$|두목|채주|부채주|부두목|족장|궁주|방주|분타주|장로$|원로|호법|사자|당주|교율|집법|서기/.test(title)) hair = "topknot";
      else hair = B3R() < (b3.palHub === "gaebang" || b3.palHub === "surochae" || b3.palHub === "nokrim" ? 0.64 : 0.55) ? "loose" : "topknot";
    } else if (gender === "f") hair = b3.group === "gisaeng" ? "bun" : (age < 17 ? "loose" : "bun");
    else if (b3.group === "official") hair = "topknot";
    else if (age >= 60) hair = B3R() < 0.5 ? "loose" : "topknot";
    else {
      const looseBias = /거지|행상|표사|왈패|뱃사|어부|사공|무인|협객|순찰|제자|여행|길손|사냥|짐꾼|전사/.test(title) ? 0.55 : 0.18;
      hair = B3R() < looseBias ? "loose" : "topknot";
    }
  }
  else if (city) {
    if (city.visitorSect) {
      // 도시에 내려온 문파 문인 — 그 문파의 머리 규칙
      if (gender === "f") hair = sectRnd < 0.62 ? "bun" : "loose";
      else if (city.visitorSect === "wudang" || /장로|도사|도인|호법|검객/.test(title)) hair = "topknot";
      else hair = sectRnd < 0.5 ? "topknot" : "loose";
    } else if (gender === "f") hair = city.group === "gisaeng" ? "bun" : (age < 17 ? "loose" : "bun");
    else if (city.group === "official") hair = "topknot";
    else if (age >= 60) hair = R() < 0.5 ? "loose" : "topknot";
    else {
      const looseBias = /검객|무인|수련생|제자|서생|선비|학동|여행|구경|거지|소식|비무|행상|짐꾼|뱃사|어부|사공|왈패|도적|수배|복수/.test(title) ? 0.55 : 0.16;
      hair = R() < looseBias ? "loose" : "topknot";
    }
  }
  else if (gender === "f") hair = age < 17 ? "loose" : "bun";
  else if (age < 16) hair = R() < 0.5 ? "loose" : "topknot";
  else {
    const looseBias = role === "martial" ? 0.55
      : /선생|학동|서생|여행|순례|거지|소문객|장꾼|손님|참배|학동|노인/.test(`${title} ${job}`) ? 0.5 : 0.14;
    hair = R() < looseBias ? "loose" : "topknot";
    if (age >= 62 && R() < 0.5) hair = "loose";
  }
  const hairR = dnaRandom(seed ^ 0x51ed270b)();
  const hairColor = hair === "bald" ? 0x1c1612 : hairColorFor(age, Math.floor(hairR * 1e9));

  // ── 키·체격 (키 0.94~1.05 고정 범위, y=0 기준 스케일) ──
  let height = 0.99 + (R() - 0.5) * 0.075 + (martial - 30) / 100 * 0.018 + (grit - 50) / 100 * 0.014;
  if (age > 66) height -= (age - 66) * 0.0009;              // 노쇠로 조금 작아진다
  if (age < 18) height = 0.94 + R() * 0.02;                 // 아직 자라는 아이·소년
  height = clamp(height, 0.94, 1.05);
  let build = 0.985 + (R() - 0.5) * 0.07 + (grit - 50) / 100 * 0.05 + (martial > 55 ? 0.02 : 0);
  if (gender === "f") build -= 0.035;
  if (age < 18) build -= 0.03;
  build = clamp(build, 0.92, 1.06);

  // ── 얼굴 ──
  const ageW = clamp((age - 26) / 56, 0, 1);                 // 26세 0 → 82세 1 (주름 강도)
  const skin = NPC_SKIN_TONES[Math.floor(R() * NPC_SKIN_TONES.length) % NPC_SKIN_TONES.length];
  // 눈썹색: 나이 들면 회백 → 백발. 장문인 기본값("44,24,16" / "30,16,10") 계열에서 출발
  let browRgb, browStrokeRgb;
  if (age < 45) {
    const pal = [["44,24,16", "30,16,10"], ["52,30,18", "36,20,10"], ["38,22,14", "26,14,8"], ["48,32,22", "32,20,12"]];
    [browRgb, browStrokeRgb] = pal[Math.floor(R() * pal.length) % pal.length];
  } else if (age < 60) {
    [browRgb, browStrokeRgb] = [["96,90,80", "72,66,58"], ["112,106,96", "84,78,70"]][Math.floor(R() * 2) % 2];
  } else if (age < 70) {
    [browRgb, browStrokeRgb] = [["150,144,132", "118,112,102"], ["168,162,150", "130,124,112"]][Math.floor(R() * 2) % 2];
  } else {
    [browRgb, browStrokeRgb] = [["214,208,196", "170,164,150"], ["196,190,178", "150,144,132"], ["228,222,210", "186,180,166"]][Math.floor(R() * 3) % 3];
  }
  const browTilt = (BROW_TILT[personality] ?? 0.02) * (age > 60 ? 0.6 : 1);
  // v2 폴리시(여성 눈썹 완화): 여성은 화난 검미(안쪽 내림·바깥 치솟음) 대신 완만한 수평~옅은 아치의 온화한 눈썹.
  //   · 성격 기울기(BROW_TILT)를 20%만 반영하고 −0.05 기준선으로 낮춰 바깥 꼬리가 살짝 내려앉는다(범위 −0.12..0).
  //   · 두께는 0.55~0.75 로 섬세하게, 눈썹 사이는 +0.8mm 살짝 넓게, 길이는 조금 짧게.
  //   · gender === "m" (남성·승려·장문인)과 hero-face.js 기본값은 종전 그대로 — 무변경.
  const browAngle = gender === "f"
    ? clamp(browTilt * 0.2 - 0.05 + (R() - 0.5) * 0.07, -0.12, 0)
    : clamp(browTilt + (R() - 0.5) * 0.16, -0.14, 0.3);
  const browThick = clamp((gender === "f" ? 0.55 + R() * 0.2 : 0.8 + R() * 0.55) * (age > 55 ? 1.08 : 1), 0.55, 1.45);
  const browGap = (R() - 0.5) * 0.004 + (personality === "엄격함" || personality === "냉철함" ? -0.001 : 0) + (gender === "f" ? 0.0008 : 0);
  const browLen = gender === "f" ? 0.86 + R() * 0.16 : 0.9 + R() * 0.2;
  // v3 아치 눈썹: 여성만 hero-face.js 의 browArch(초승달/수양버들 곡선)를 켠다. 남성·승려·장문인·주인공은 0(기본값) → 무변경.
  //   R() 를 추가로 쓰지 않으므로 기존 난수 순서(=다른 DNA 값들)는 그대로다.
  const browArch = gender === "f" ? 1 : 0;
  const eyeY = 1.728 + (R() - 0.5) * 0.004;
  const eyeScale = gender === "f" ? 0.92 + R() * 0.2 : 0.88 + R() * 0.26;
  const eyeAngle = (R() - 0.5) * (gender === "f" ? 0.14 : 0.24) + (personality === "엄격함" ? (gender === "f" ? 0.02 : 0.04) : 0);
  const lidLine = clamp(0.16 + R() * 0.26 - (age > 60 ? 0.05 : 0), 0.08, 0.48);
  const noseWidth = 0.86 + R() * 0.32;
  const noseLen = (R() - 0.5) * 0.004;
  const mouthWidth = (gender === "f" ? 0.86 : 0.92) + R() * (gender === "f" ? 0.18 : 0.2);
  const mouthThick = (gender === "f" ? 1.02 : 0.86) + R() * (gender === "f" ? 0.22 : 0.26);
  const mouthCurve = clamp((MOUTH_CURVE[personality] ?? 0) + (R() - 0.5) * 0.0016, -0.0026, 0.003);
  const flush = 0.78 + R() * 0.5;
  const lipPals = gender === "f"
    ? [["166,92,88", "186,108,100", "100,48,44"], ["154,86,80", "176,102,94", "92,44,40"], ["170,100,90", "190,114,104", "104,52,46"]]
    : [["150,84,72", "172,98,88", "84,40,34"], ["140,78,68", "160,92,82", "78,36,30"], ["158,90,80", "178,104,94", "88,42,36"]];
  const lp = lipPals[Math.floor(R() * lipPals.length) % lipPals.length];
  const stubble = monk ? (age >= 68 ? 0.16 : 0)
    : gender === "m" ? clamp((age < 20 ? 0.18 : 0.32 + R() * 0.55 + (age >= 30 ? 0.15 : 0)) * (age > 62 ? 0.55 : 1), 0, 1) : 0;
  const mole = R() < 0.26 ? [Math.round((R() - 0.5) * 0.08 * 1000) / 1000, Math.round((1.63 + R() * 0.13) * 1000) / 1000] : null;

  // ── 옷 팔레트 ──
  let pal;
  if (monk) {
    // 사범·장로·노승은 누런 가사/황갈 계열, 잡역·수행승은 회색·먹색·청회 계열로 편향
    const senior = /장로|방장|법사|좌주|사범|노승|주사|대사|수제자|사형|고수|승려|차승|약초승|시자/.test(title) || martial >= 60;
    const pool = senior ? [3, 2, 6, 7, 1, 0] : [0, 1, 4, 5, 7, 2, 6, 3];
    pal = MONK_PALETTES[pool[Math.floor(R() * pool.length) % pool.length]];
  } else if (sect && sect.member) {
    if (sect.hub === "emei") {
      pal = EMEI_LAY_PALETTES[Math.floor(R() * EMEI_LAY_PALETTES.length) % EMEI_LAY_PALETTES.length];
    } else {
      const list = SECT_PALETTES[sect.hub];
      pal = list[Math.floor(R() * list.length) % list.length];
    }
  } else if (b3) {
    const pickFrom = (list) => list[Math.floor(B3R() * list.length) % list.length];
    if (b3.visitorSect === "emei") pal = EMEI_LAY_PALETTES[Math.floor(B3R() * EMEI_LAY_PALETTES.length) % EMEI_LAY_PALETTES.length];
    else if (b3.visitorSect) { const list = SECT_PALETTES[b3.visitorSect] || []; pal = list.length ? pickFrom(list) : CITY_PALETTES.commoner[0]; }
    else if (b3.group === "faction" || b3.group === "gaebang") pal = pickFrom(B3_PALETTES[b3.group === "gaebang" ? "gaebang" : b3.palHub]);
    else if (b3.group === "hero" || b3.group === "escort" || b3.group === "caravan") pal = pickFrom(B3_MISC_PALETTES[b3.group]);
    else { const list = CITY_PALETTES[b3.group] || CITY_PALETTES.commoner; pal = pickFrom(list); }
  } else if (city) {
    if (city.visitorSect) {
      if (city.visitorSect === "emei") pal = EMEI_LAY_PALETTES[Math.floor(R() * EMEI_LAY_PALETTES.length) % EMEI_LAY_PALETTES.length];
      else { const list = SECT_PALETTES[city.visitorSect]; pal = list[Math.floor(R() * list.length) % list.length]; }
    } else {
      const list = CITY_PALETTES[city.group] || CITY_PALETTES.commoner;
      pal = list[Math.floor(R() * list.length) % list.length];
    }
  } else if (gender === "f") {
    pal = LAY_PALETTES[FEMALE_LAY_PALETTES[Math.floor(R() * FEMALE_LAY_PALETTES.length) % FEMALE_LAY_PALETTES.length]];
  } else {
    pal = LAY_PALETTES[MALE_LAY_PALETTES[Math.floor(R() * MALE_LAY_PALETTES.length) % MALE_LAY_PALETTES.length]];
  }

  // ── 3축 체격 (sx·sy·sz) — 추가 용량 0B / 0 tris / 0 draw calls ──
  //   height(키, sy)는 기존 0.94~1.05 그대로 두고, 가로폭 buildX(어깨)·앞뒤 두께 buildZ 만 따로 낸다.
  //   거한: 대장장이·포쾌 두목·표국주·표사·산적·마교 간부·남만 전사·배 나온 객잔 주인 → buildX 1.08~1.18 · buildZ 1.08~1.20
  //   호리호리: 점소이·서생·학동·경공 고수·소녀·아이 → buildX/buildZ 0.88~0.94 · 표준 0.95~1.05
  const axisRnd = dnaRandom(seed ^ 0x6b1f2a3d);
  const bulk = buildBulkFor({ profile: p, id, name, title, role, job, hub, zone: input.zone || p.zone || null, age, gender, lightness: Number(p.stats?.lightness ?? input.lightness ?? 0), martial: Number(p.stats?.martial ?? input.martial ?? 0) }, axisRnd);
  let buildX, buildZ;
  if (bulk === "heavy") { buildX = 1.08 + axisRnd() * 0.10; buildZ = 1.08 + axisRnd() * 0.12; }
  else if (bulk === "slim") { buildX = 0.88 + axisRnd() * 0.06; buildZ = 0.88 + axisRnd() * 0.06; }
  else { buildX = 0.95 + axisRnd() * 0.10; buildZ = 0.95 + axisRnd() * 0.10; }
  buildX = Math.round(clamp(buildX, 0.88, 1.18) * 1000) / 1000;
  buildZ = Math.round(clamp(buildZ, 0.88, 1.2) * 1000) / 1000;
  const buildAvg = Math.round(((buildX + buildZ) / 2) * 1000) / 1000;
  void build;

  return {
    id, name, monk, gender,
    hair, hairColor,
    height: Math.round(height * 1000) / 1000,
    build: buildAvg, buildX, buildZ, bulk,
    skin, browRgb, browStrokeRgb, age,
    ageW: Math.round(ageW * 1000) / 1000,
    stubble: Math.round(stubble * 100) / 100,
    faceSeed: 100 + (seed % 9000),
    eyeY: Math.round(eyeY * 100000) / 100000, eyeScale: Math.round(eyeScale * 1000) / 1000, eyeAngle: Math.round(eyeAngle * 1000) / 1000, lidLine: Math.round(lidLine * 100) / 100,
    browAngle: Math.round(browAngle * 1000) / 1000, browThick: Math.round(browThick * 1000) / 1000,
    browGap: Math.round(browGap * 100000) / 100000, browLen: Math.round(browLen * 1000) / 1000, browArch,
    noseWidth: Math.round(noseWidth * 1000) / 1000, noseLen: Math.round(noseLen * 100000) / 100000,
    mouthWidth: Math.round(mouthWidth * 1000) / 1000, mouthThick: Math.round(mouthThick * 1000) / 1000,
    mouthCurve: Math.round(mouthCurve * 100000) / 100000, flush: Math.round(flush * 1000) / 1000,
    lipTone: lp[0], lipTone2: lp[1], lipLine: lp[2], mole,
    paletteKey: pal.key, paletteName: pal.name,
    palette: { robe: pal.robe, robeDark: pal.robeDark, inner: pal.inner, sash: pal.sash, trousers: pal.trousers },
  };
}

/** DNA → hero-face.js paintFace 옵션 (256px 캔버스에 그대로 전달) */
export function facePaintOptions(dna) {
  if (!dna) return {};
  return {
    skin: dna.skin, brow: dna.browRgb, browStroke: dna.browStrokeRgb,
    age: dna.ageW, stubble: dna.stubble, seed: dna.faceSeed,
    eyeY: dna.eyeY, eyeScale: dna.eyeScale, eyeAngle: dna.eyeAngle, lidLine: dna.lidLine,
    browAngle: dna.browAngle, browThick: dna.browThick, browGap: dna.browGap, browLen: dna.browLen, browArch: dna.browArch || 0,
    noseWidth: dna.noseWidth, noseLen: dna.noseLen,
    mouthWidth: dna.mouthWidth, mouthThick: dna.mouthThick, mouthCurve: dna.mouthCurve,
    lipTone: dna.lipTone, lipTone2: dna.lipTone2, lipLine: dna.lipLine,
    flush: dna.flush, mole: dna.mole,
  };
}

/** 디버그·검수 훅용 요약 (~80바이트 수준의 짧은 레코드) */
export function dnaSummary(dna) {
  if (!dna) return null;
  return {
    id: dna.id, name: dna.name, monk: dna.monk, gender: dna.gender, hair: dna.hair,
    hairColor: "#" + hex2((dna.hairColor >> 16) & 255) + hex2((dna.hairColor >> 8) & 255) + hex2(dna.hairColor & 255),
    height: dna.height, build: dna.build, buildX: dna.buildX, buildZ: dna.buildZ, bulk: dna.bulk, skin: dna.skin, palette: dna.paletteKey, age: dna.age,
    browAngle: dna.browAngle, browArch: dna.browArch || 0, mouthCurve: dna.mouthCurve, eyeScale: dna.eyeScale,
  };
}
