// courtyard-kits-spec.js — 거점 생활키트(약초원·다관·저잣거리·매화장·석비림) 순수 기하 (THREE·DOM 없음 → 노드 테스트)
// 2026-12-29 거점 생활키트 1차+2차(소림·항주): `courtyard` 레이아웃 요소의 `kit` 값에 따라
// 마당 포장·충돌체·플랫폼·물 구역·상호작용 지점·소품 좌표를 계산한다. 메시 생성은
// courtyard-kits.js, 규칙은 courtyard-rules.js, 상호작용은 courtyard-pilot.js.
//
// 걷기 규칙 (collision-core.js):
//   · 정자 마루(0.26m)·연못 테두리(0.28m)처럼 STEP_UP(0.42) 아래 단차는 platform.step=true +
//     collider.step=true → 점프 없이 그냥 올라선다 (경사 판정에서도 빠진다).
//   · 연못 물은 collider.water=true(top 0.55) → 걸어서 못 들어가고, 경공 대시로만 건넌다.
//   · 화단·연단로·수레·노점·기둥은 step 없는 충돌체 → 막힌다.
//
// 좌표: 각 키트는 요소 중심 (cx, cz) 기준 로컬 좌표(x 동, z 남)로 배치를 정의하고
// 여기서 월드 좌표로 옮긴다. 입구는 남쪽(+z).
import {
  PLUM_CLIMB_POLES, PLUM_CLIMB_BELL, PLUM_CLIMB_SKY_BELL, PLUM_CLIMB_FINISH_MARKER, PLUM_CLIMB_SUMMIT_INDEX,
  PLUM_CLIMB_TIER_BELL_INDEX,
} from "./plum-climb.js";
import { herbSproutSlots, HERB_GRAND_SLOT_OFFSETS } from "./herb-gathering.js";
import { roofPlatformStrips } from "./roof-platforms.js";

export const COURTYARD_STEP_UP = 0.42; // collision-core.STEP_UP 미러
export const COURTYARD_KINDS = ["herb_garden", "tea_pavilion", "market_plaza", "plum_archery", "stele_shrine"];
export const COURTYARD_DEFAULT = { w: 16, d: 14, pavingPad: 4 };

// 문파·지역 팔레트: 소림 = 따뜻한 황토·주홍·회색 돌 / 강남 = 백벽·청기와·붉은 기둥
// 2026-12-29 배치 4(낙양·개봉·소주): 도시별 팔레트 + 표지판 서예 아이콘 배경(iconBg)·석비 바탕(steleBg)·
//   주석비 글씨(grandSteleText)·곁 석비 비문 6기(steleInk)·석비림 수목(treeKinds)·등롱빛(lampColor)을
//   같은 스타일 정의에 담는다 (courtyard-kits.js 가 그대로 읽는다).
export const COURTYARD_STYLES = {
  shaolin: {
    key: "shaolin", paving: 0xcbb994, pavingEdge: 0x9a8a76, stone: 0xcfc2a6, stoneDark: 0x9a8a70,
    wood: 0x6a4a2e, woodDark: 0x4a3320, roof: 0x8f4e2a, accent: 0xb5372a, gold: 0xd9b13d,
    wall: 0xe8dcc0, soil: 0x5a4030, water: 0x3f7f8c, leaf: 0x4f8a44, leaf2: 0x6fa84e,
    flowerA: 0xe07aa8, flowerB: 0xf2d05a, amber: 0xc98a2a,
    cloth: [0xb5372a, 0xd9b13d, 0x3e7a52, 0xe8dcc0],
    iconBg: "#7d2f22", steleBg: "#cfc4a8", lampColor: 0xffb04a, plaqueShift: 1,
    grandSteleText: "소림석비림",
    steleInk: ["소림 천년의 길", "달마의 벽", "나한의 권", "선무일여", "마음의 등불", "숭산의 바람"],
    treeKinds: ["pine", "bamboo"],
  },
  jiangnan: {
    key: "jiangnan", paving: 0xc9c2b4, pavingEdge: 0x9a9690, stone: 0xd8d2c2, stoneDark: 0x9a9690,
    wood: 0x7a4a30, woodDark: 0x553322, roof: 0x4a5a66, accent: 0xa03a2a, gold: 0xd9b13d,
    wall: 0xece6d8, soil: 0x4f3a2c, water: 0x3f7f9c, leaf: 0x4a8a5a, leaf2: 0x6aa86a,
    flowerA: 0xe88ab0, flowerB: 0xf4e0a0, amber: 0xc98a2a,
    cloth: [0x2f6a78, 0xa03a2a, 0xd9b13d, 0xece6d8],
    iconBg: "#22434c", steleBg: "#cfcac0", lampColor: 0xd94f3d, plaqueShift: 0,
    grandSteleText: "서호기원사",
    steleInk: ["서호의 기원", "맑은 물결", "한 송이 향", "평안한 날", "봄 매화", "기원의 글"],
    treeKinds: ["plum", "willow"],
  },
  // 낙양: 중원 제왕지 — 황금빛 기와·따뜻한 주홍·모란 분홍
  luoyang: {
    key: "luoyang", paving: 0xd6c6a0, pavingEdge: 0xa58f66, stone: 0xded0ae, stoneDark: 0xa08c66,
    wood: 0x7c4726, woodDark: 0x522e18, roof: 0xa64a2a, accent: 0xc23a2a, gold: 0xe3b94a,
    wall: 0xf0e2c4, soil: 0x5a4030, water: 0x3f7f8c, leaf: 0x4f8a44, leaf2: 0x77aa4e,
    flowerA: 0xe679a4, flowerB: 0xf6d86a, amber: 0xc98a2a,
    cloth: [0xc23a2a, 0xe3b94a, 0x3e7a52, 0xf0e2c4],
    iconBg: "#7c2f22", steleBg: "#d5c9a8", lampColor: 0xffb04a, plaqueShift: 1,
    grandSteleText: "백마기원사",
    steleInk: ["낙양 모란", "용문 석굴", "낙수 물결", "동도 옛길", "백마의 종", "모란의 향"],
    treeKinds: ["peony", "pine"],
  },
  // 개봉: 북송 수도 변량 — 호박빛·쇠회색 기와·황토
  kaifeng: {
    key: "kaifeng", paving: 0xc9b693, pavingEdge: 0x93826a, stone: 0xd4c5a4, stoneDark: 0x8c7f65,
    wood: 0x6f4a2b, woodDark: 0x472f1a, roof: 0x5c5a52, accent: 0xb5482a, gold: 0xd9a63a,
    wall: 0xe8d8b8, soil: 0x56402e, water: 0x4a7d86, leaf: 0x4c8844, leaf2: 0x71a54c,
    flowerA: 0xe58a9e, flowerB: 0xf2cc62, amber: 0xc48a2c,
    cloth: [0xc98a2a, 0x8a3a2a, 0x5c5a52, 0xe8d8b8],
    iconBg: "#5a4a2e", steleBg: "#c8bfa8", lampColor: 0xd9723a, plaqueShift: 1,
    grandSteleText: "변량석비림",
    steleInk: ["변량 옛도", "철탑 구름", "청명 물결", "대상국사", "포청천의 길", "황하의 바람"],
    treeKinds: ["pine", "plum"],
  },
  // 소주: 강남 수향 — 백벽·쪽빛 기와·버들·매화
  suzhou: {
    key: "suzhou", paving: 0xcbc7bc, pavingEdge: 0x9a978f, stone: 0xdad6cb, stoneDark: 0x9a978f,
    wood: 0x6c4630, woodDark: 0x4a2f1e, roof: 0x3f5a62, accent: 0x9a3a2e, gold: 0xd9b13d,
    wall: 0xf3eee3, soil: 0x4f3a2c, water: 0x467f96, leaf: 0x4d8f60, leaf2: 0x74ad74,
    flowerA: 0xe98cb4, flowerB: 0xf4e0a0, amber: 0xc98a2a,
    cloth: [0x2f6a78, 0x9a3a2e, 0xd9b13d, 0xf3eee3],
    iconBg: "#264a52", steleBg: "#d0ccc2", lampColor: 0xd94f3d, plaqueShift: 0,
    grandSteleText: "한산기원사",
    steleInk: ["고소의 종", "한산의 달", "태호 물결", "오월 옛길", "수향의 배", "평안의 글"],
    treeKinds: ["plum", "willow"],
  },
  // ── 배치 5: 신도시 5곳 (양주·남경·무한·중경·제남) — 2026-12-29 ──
  // 양주: 강남 염상·수향 — 옥빛 청록·따뜻한 금빛·버들·매화
  yangzhou: {
    key: "yangzhou", paving: 0xc7ccbc, pavingEdge: 0x96a08e, stone: 0xd5d9c8, stoneDark: 0x919b8a,
    wood: 0x6d4a2e, woodDark: 0x49301d, roof: 0x3f6f6a, accent: 0xb2452e, gold: 0xe0b64a,
    wall: 0xf0ebdc, soil: 0x554132, water: 0x3d8a8c, leaf: 0x4d9162, leaf2: 0x77b07a,
    flowerA: 0xe88fae, flowerB: 0xf4dc86, amber: 0xc9922e,
    cloth: [0x3f7a78, 0xd0a83c, 0xa9482e, 0xf0ebdc],
    iconBg: "#285a52", steleBg: "#d2cebc", lampColor: 0xffc15a, plaqueShift: 0,
    grandSteleText: "대명기원사",
    steleInk: ["수서호 버들", "이십사교 달", "대명사의 종", "염상 옛길", "양주 옥빛", "운하의 바람"],
    treeKinds: ["willow", "plum"],
  },
  // 남경: 육조고도 금릉 — 깊은 주홍·쇠빛 금·소나무·매화
  nanjing: {
    key: "nanjing", paving: 0xc9bfae, pavingEdge: 0x94897a, stone: 0xd6ccb8, stoneDark: 0x8e8374,
    wood: 0x6c402c, woodDark: 0x46291a, roof: 0x7a3226, accent: 0xbf3b2c, gold: 0xcfa84a,
    wall: 0xefe3cc, soil: 0x543c2e, water: 0x40788c, leaf: 0x3f7a52, leaf2: 0x6aa066,
    flowerA: 0xe08a9a, flowerB: 0xf2d27a, amber: 0xc48a2c,
    cloth: [0x8f2f24, 0xcfa84a, 0x3e6a50, 0xefe3cc],
    iconBg: "#5a2620", steleBg: "#cfc6b2", lampColor: 0xff9e4a, plaqueShift: 1,
    grandSteleText: "금릉석비림",
    steleInk: ["금릉 황성", "진회하 달", "자금산 구름", "보은사 유리탑", "육조 옛길", "오동나무 향"],
    treeKinds: ["pine", "plum"],
  },
  // 무한: 구주통구 장강 — 강빛 쪽빛·따뜻한 황토·버들·소나무
  wuhan: {
    key: "wuhan", paving: 0xc6c2b3, pavingEdge: 0x929184, stone: 0xd4d0c0, stoneDark: 0x8d8c80,
    wood: 0x6a4830, woodDark: 0x46301e, roof: 0x3c5a74, accent: 0xb0502e, gold: 0xd9a848,
    wall: 0xeee7d6, soil: 0x534030, water: 0x3a7896, leaf: 0x4a8a5c, leaf2: 0x72a870,
    flowerA: 0xe58ea8, flowerB: 0xf0d478, amber: 0xc68e2c,
    cloth: [0x355e7a, 0xd9a848, 0xa6482e, 0xeee7d6],
    iconBg: "#284862", steleBg: "#cecab8", lampColor: 0xffb24c, plaqueShift: 0,
    grandSteleText: "귀원기원사",
    steleInk: ["황학루 달", "장강 물결", "한수 합류", "무창 옛길", "귀원의 종", "무한 나루"],
    treeKinds: ["willow", "pine"],
  },
  // 중경: 파촉 산성 — 주사홍·검은 쇠빛·대나무·소나무
  chongqing: {
    key: "chongqing", paving: 0xc5bcac, pavingEdge: 0x8f857a, stone: 0xd2c8b4, stoneDark: 0x877c70,
    wood: 0x5e3a28, woodDark: 0x3e2418, roof: 0x7a2e24, accent: 0xc03e2c, gold: 0xcf9a3e,
    wall: 0xeadfc8, soil: 0x4e3a2c, water: 0x467a80, leaf: 0x3f7a4a, leaf2: 0x68a060,
    flowerA: 0xe07a90, flowerB: 0xecc262, amber: 0xbd8228,
    cloth: [0x8a2e22, 0x3f3a38, 0xcf9a3e, 0xeadfc8],
    iconBg: "#56241c", steleBg: "#cac0aa", lampColor: 0xff9a42, plaqueShift: 1,
    grandSteleText: "조천기원사",
    steleInk: ["파촉 산성", "조천문 안개", "가릉강 협곡", "홍애동 불빛", "산성의 계단", "중경의 안개"],
    treeKinds: ["bamboo", "pine"],
  },
  // 제남: 천하제일천·대명호 — 샘빛 하늘·따뜻한 호박·버들·소나무
  jinan: {
    key: "jinan", paving: 0xc9caba, pavingEdge: 0x96998a, stone: 0xd8d8c6, stoneDark: 0x919486,
    wood: 0x6e4a2e, woodDark: 0x48301d, roof: 0x3d6470, accent: 0xb24a2c, gold: 0xdfb44a,
    wall: 0xf0ead8, soil: 0x564232, water: 0x3f8496, leaf: 0x4a8c5a, leaf2: 0x76ae6e,
    flowerA: 0xe68ca4, flowerB: 0xf3d878, amber: 0xc8922c,
    cloth: [0x3a6e78, 0xdfb44a, 0xa8462c, 0xf0ead8],
    iconBg: "#2a505a", steleBg: "#d2ceba", lampColor: 0xffb654, plaqueShift: 0,
    grandSteleText: "천불기원사",
    steleInk: ["표돌천 물결", "대명호 달", "천불산 종", "제남 호걸", "산동 옛길", "천하제일천"],
    treeKinds: ["willow", "pine"],
  },
};

const num = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/**
 * `courtyard` 요소 하나를 해석해 키트 전체 배치를 계산한다.
 * 알 수 없는 kit이면 null.
 */
export function courtyardSpec(el) {
  if (!el || el.kind !== "courtyard" || !COURTYARD_KINDS.includes(el.kit)) return null;
  const styleKey = COURTYARD_STYLES[el.style] ? el.style : "jiangnan";
  const style = COURTYARD_STYLES[styleKey];
  const cx = num(el.x, 0), cz = num(el.z, 0), by = num(el.baseY, 0);
  const w = Math.max(12, num(el.w, COURTYARD_DEFAULT.w));
  const d = Math.max(12, num(el.d, COURTYARD_DEFAULT.d));
  const pad = COURTYARD_DEFAULT.pavingPad;
  const cw = w + pad, cd = d + pad;

  const spec = {
    kit: el.kit, style: styleKey, name: el.name || "",
    cx, cz, by, w, d, hw: w / 2, hd: d / 2, cw, cd, chw: cw / 2, chd: cd / 2,
    paving: { x: cx, z: cz, w: cw, d: cd, top: by + 0.07 },
    paths: (Array.isArray(el.paths) ? el.paths : [])
      .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z))
      .map((p) => ({ x: p.x, z: p.z, w: Math.max(1, num(p.w, 3)), d: Math.max(1, num(p.d, 3)), top: by + 0.06 })),
    platforms: [], polePlatforms: [], colliders: [], water: [], stations: [], lamps: [],
    climb: false, climbPoles: [], summitBell: null,
    label: { x: cx, y: by + 3.4, z: cz, scale: [3.0, 0.75] },
  };

  // 로컬 좌표 → 월드 충돌체/플랫폼
  const addC = (lx, lz, ww, dd, top, kind, extra = {}) => {
    const c = { x: cx + lx, z: cz + lz, w: ww, d: dd, top: by + top, kind, ...extra };
    spec.colliders.push(c);
    return c;
  };
  const addP = (lx, lz, ww, dd, top, kind, extra = {}) => {
    const p = { x: cx + lx, z: cz + lz, w: ww, d: dd, top: by + top, step: true, kind, ...extra };
    spec.platforms.push(p);
    return p;
  };
  const addStation = (kind, lx, lz, radius, title, yOff = 0) => {
    spec.stations.push({ kind, x: cx + lx, z: cz + lz, y: by + yOff, title, radius });
  };
  // 정자 지붕 밟기 플랫폼: 시각 지붕 처마 끝까지 덮는다 (없으면 지붕을 뚫고 떨어짐).
  // w/d는 처마 over를 뺀 값 — roofPlatformStrips가 ROOF_EAVE_OVER를 더한다.
  const addRoof = (lx, lz, w, d, h) => {
    for (const p of roofPlatformStrips(cx + lx, cz + lz, w, d, by, h))
      spec.platforms.push({ x: p.x, z: p.z, w: p.w, d: p.d, top: p.top, step: false, kind: "roof" });
  };

  if (el.kit === "herb_garden") buildHerbGardenSpec(spec, addC, addP, addStation, el);
  else if (el.kit === "tea_pavilion") buildTeaPavilionSpec(spec, addC, addP, addStation, addRoof);
  else if (el.kit === "market_plaza") buildMarketPlazaSpec(spec, addC, addP, addStation, styleKey);
  else if (el.kit === "plum_archery") buildPlumArcherySpec(spec, addC, addP, addStation, el);
  else buildSteleShrineSpec(spec, addC, addP, addStation, styleKey, addRoof);
  return spec;
}

// ── Kit 1: 약초원 · 연단 마당 (16×14) ─────────────────────────────
// 화단 4밭(서쪽) · 연단로(동북) · 약초 건조대 2 · 약초 궤짝 2 · 절구 · 물동이 · 표지 · 석등 4
// 2026-12-30 소림 약초밭 솟음·채집 파일럿: 화단을 3.2×2.2로 조금 줄이고 십자 통로를 1.4m로 넓혔다
//   (예전 3.8×2.6 · 통로 0.4~0.5m는 사람이 못 지나가 뒤쪽 약초가 손이 닿지 않았다).
//   이제 네 밭 사이 십자 통로(1.4m)와 둘레 통로(1.0m 이상)를 걸어 다니며 사방에서 약초를 뽑는다.
//   화단 전체 외곽은 예전 범위 안에 그대로 들어가므로 다른 소품·NPC와 새로 부딪히지 않는다.
function buildHerbGardenSpec(spec, addC, addP, addStation, el) {
  spec.herbGame = !!(el && el.herbGame === true); // 소림 파일럿: 약초 솟음·채집 미니게임 옵트인
  // 2026-12-30 소림 본초원 대형 약초농장(32×24m · 동·서 12밭 · 중앙 석정) 옵트인.
  // kitVariant:"grand_herb_farm" 인 마당만 이 배치를 쓰고, 다른 9개 거점의 16×14 4밭 약초원은 그대로다.
  const grand = !!(el && (el.kitVariant === "grand_herb_farm" || el.herbFarm === true));
  spec.isGrandFarm = grand;
  if (grand) { buildGrandHerbFarmSpec(spec, addC, addStation); return; }
  // 화단 4밭: 3.2×2.2, 두 줄 두 칸 — 십자 통로 1.4m · 서/북 둘레 1.1m · 남쪽 마당 열림
  for (const [bx, bz] of [[-5.3, -4.8], [-0.7, -4.8], [-5.3, -1.2], [-0.7, -1.2]])
    addC(bx, bz, 3.2, 2.2, 0.36, "bed");
  addC(4.6, -4.2, 1.9, 1.9, 1.65, "furnace");        // 연단로
  addC(4.3, -0.4, 0.5, 2.4, 1.75, "rack");           // 약초 건조대
  addC(6.3, -0.4, 0.5, 2.4, 1.75, "rack");
  addC(1.9, -6.0, 0.9, 0.9, 0.85, "crate");          // 약초 궤짝
  addC(2.1, -4.7, 0.9, 0.9, 0.85, "crate");
  addC(2.5, 0.9, 0.8, 0.8, 0.72, "mortar");          // 돌 절구
  addC(-6.1, 1.7, 1.1, 1.1, 0.62, "basin");          // 물동이/세수대야
  addC(-0.8, 6.3, 0.4, 0.35, 2.3, "sign");           // 나무 표지
  for (const [lx, lz] of [[-7.4, -6.4], [7.4, -6.4], [-7.4, 6.4], [7.4, 6.4]]) {
    addC(lx, lz, 0.42, 0.42, 1.75, "lantern");
    spec.lamps.push({ x: spec.cx + lx, z: spec.cz + lz, y: spec.by + 1.45 });
  }
  // 상호작용: 약초밭(화단 앞 통로) · 연단로
  addStation("herb_bed", -3.1, 0.6, 2.4, "약초밭");
  addStation("furnace", 4.6, -4.2, 2.4, "연단로");
  // 키트별 시각 데이터
  spec.label = { x: spec.cx, y: spec.by + 3.3, z: spec.cz - 3.0, scale: [3.0, 0.75] };
  spec.bedHerbs = [
    // 화단별 약초 군락 씨앗(3D 배치용): [bedIndex, offsetX, offsetZ, 종류]
    [0, -1.2, -0.6, "leaf"], [0, 0.0, -0.5, "flower"], [0, 1.2, 0.4, "leaf"], [0, -0.6, 0.7, "amber"], [0, 0.9, -0.2, "flower"],
    [1, -1.3, 0.3, "flower"], [1, -0.2, -0.6, "leaf"], [1, 1.1, -0.3, "amber"], [1, 0.2, 0.6, "leaf"], [1, 1.2, 0.8, "flower"],
    [2, -1.2, 0.5, "leaf"], [2, 0.1, -0.4, "amber"], [2, 1.2, 0.2, "flower"], [2, -0.4, 0.7, "leaf"], [2, 0.8, -0.7, "leaf"],
    [3, -1.2, -0.4, "flower"], [3, 0.0, 0.5, "leaf"], [3, 1.1, 0.3, "amber"], [3, -0.5, 0.8, "leaf"], [3, 0.9, -0.6, "flower"],
  ];
  spec.beds = spec.colliders.filter((c) => c.kind === "bed").map((c) => ({ x: c.x, z: c.z, w: c.w, d: c.d }));
  // 약초가 돋는 자리(밭마다 5칸 = 20칸) — herb-gathering.js 가 단일 원천
  spec.sproutSlots = herbSproutSlots(spec.beds);
}

// ── Kit 1-G: 대형 약초농장 (32×24m · 동·서 12밭 · 중앙 석정) ────────
// 서날개 6밭(2열×3행) + 동날개 6밭(2열×3행) — 중앙 석정(石井)과 7.2m 십자 대로,
// 행 사이 4.8m · 열 사이 1.9m · 둘레 1.2~3.0m 통로. 모든 밭 3.6×2.8m · 솟음 자리 밭당 4칸 = 48칸.
// 북쪽 가장자리 건조대 4 · 남쪽 가장자리 궤짝 4·절구 2·물동이 2·연단로 · 표지 · 석등 8(네 모서리+석정 네 모퉁이).
export const GRAND_HERB_FARM = {
  bed: { w: 3.6, d: 2.8, top: 0.36 },
  cols: [-11.9, -6.4, 6.4, 11.9],   // 서 2열(−11.9·−6.4) 동 2열(6.4·11.9)
  rows: [-7.6, 0, 7.6],             // 북·중앙·남 3행
  well: { w: 2.4, d: 2.4, top: 0.86 },
  centerAvenueHalf: 3.6,            // 중앙 남북 대로 반폭 (동·서 날개 경계)
  lanterns: [[-15.5, -11.5], [15.5, -11.5], [-15.5, 11.5], [15.5, 11.5],
    [2.9, 2.9], [-2.9, 2.9], [2.9, -2.9], [-2.9, -2.9]],
};

function buildGrandHerbFarmSpec(spec, addC, addStation) {
  const G = GRAND_HERB_FARM;
  // 화단 12밭: 서날개 6밭(밭 0~5) → 동날개 6밭(밭 6~11)
  for (const bx of G.cols) for (const bz of G.rows) addC(bx, bz, G.bed.w, G.bed.d, G.bed.top, "bed");
  // 중앙 석정(石井 · 우물)
  addC(0, 0, G.well.w, G.well.d, G.well.top, "well");
  spec.well = { x: spec.cx, z: spec.cz, r: 1.2, top: spec.by + G.well.top };
  // 연단로 (남동 가장자리)
  addC(11.5, 10.4, 1.9, 1.9, 1.65, "furnace");
  // 약초 건조대 4 (북쪽 가장자리)
  for (const lx of [-13.0, -10.8, 10.8, 13.0]) addC(lx, -10.35, 0.5, 2.4, 1.75, "rack");
  // 약초 궤짝 4 (남쪽 가장자리)
  for (const lx of [-14.5, -13.4, -12.3, 13.5]) addC(lx, 10.55, 0.9, 0.9, 0.85, "crate");
  // 돌 절구 2
  for (const lx of [-11.1, -10.0]) addC(lx, 10.6, 0.8, 0.8, 0.72, "mortar");
  // 물동이 2 (연단로 곁·서쪽 가장자리)
  for (const lx of [-8.6, 8.6]) addC(lx, 10.6, 1.1, 1.1, 0.62, "basin");
  // 소림 본초원 현판/표지 (서쪽 입구 곁)
  addC(-15.35, 5.2, 0.4, 0.35, 2.3, "sign");
  // 석등 8: 네 모서리 + 석정 네 모퉁이
  for (const [lx, lz] of G.lanterns) {
    addC(lx, lz, 0.42, 0.42, 1.75, "lantern");
    spec.lamps.push({ x: spec.cx + lx, z: spec.cz + lz, y: spec.by + 1.45 });
  }
  // 상호작용: 약초밭(석정 남쪽 대로) · 연단로
  addStation("herb_bed", 0, 3.2, 2.4, "약초밭");
  addStation("furnace", 11.5, 10.4, 2.4, "연단로");
  // 이름표는 석정 지붕 위
  spec.label = { x: spec.cx, y: spec.by + 4.9, z: spec.cz, scale: [3.4, 0.85] };
  // 화단별 장식 약초 군락 5개씩 (12 × 5 = 60)
  spec.bedHerbs = [];
  const decor = [[-1.25, -0.78, "leaf"], [-0.2, -0.9, "flower"], [1.05, -0.75, "leaf"], [-0.95, 0.72, "amber"], [0.85, 0.78, "flower"]];
  for (let bi = 0; bi < 12; bi++) {
    decor.forEach(([ox, oz, k], i) => {
      const kind = i % 3 === 1 ? (bi % 2 ? "flower" : "amber") : k;
      spec.bedHerbs.push([bi, ox, oz, kind]);
    });
  }
  spec.beds = spec.colliders.filter((c) => c.kind === "bed").map((c) => ({ x: c.x, z: c.z, w: c.w, d: c.d }));
  // 약초가 돋는 자리: 밭마다 4칸 = 48칸, 자리마다 동·서 날개(side) 표기
  spec.sproutSlots = herbSproutSlots(spec.beds, HERB_GRAND_SLOT_OFFSETS, spec.cx);
}

// ── Kit 2: 노천 다관 · 바둑 정자 (16×14) ───────────────────────────
// 정자(5.6×5.6, 마루 0.26m) · 다탁/바둑판 탁자 2 + 평상 4 · 연꽃 연못(테두리 0.28m) ·
// 석등 2 · 대나무 2 · 야외 평상 · 표지
function buildTeaPavilionSpec(spec, addC, addP, addStation, addRoof) {
  // 정자 마루: 걷기 단차 0.26 < STEP_UP → 계단 없이 올라선다
  const floorTop = 0.26, pz = -3.6, pw = 5.6, pd = 5.6, px = 0;
  addP(px, pz, pw, pd, floorTop, "floor");
  addC(px, pz, pw, pd, floorTop, "floor", { step: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    addC(px + sx * 2.45, pz + sz * 2.45, 0.32, 0.32, 2.95, "pillar");
  // 탁자 (다탁 · 바둑판) + 그 앞뒤 평상
  addC(-1.7, -3.9, 1.15, 0.95, 0.62, "table", { use: "tea" });
  addC(1.7, -3.9, 1.15, 0.95, 0.62, "table", { use: "go" });
  for (const tx of [-1.7, 1.7]) for (const bz of [-4.72, -3.08])
    addC(tx, bz, 1.0, 0.36, 0.52, "bench");
  // 연못: 바깥 테두리 5.0×4.2 (안쪽 물 4.4×3.6)
  const pondX = -5.2, pondZ = 2.6;
  addP(pondX, 0.65, 5.0, 0.3, 0.28, "rim"); addC(pondX, 0.65, 5.0, 0.3, 0.28, "rim", { step: true });
  addP(pondX, 4.55, 5.0, 0.3, 0.28, "rim"); addC(pondX, 4.55, 5.0, 0.3, 0.28, "rim", { step: true });
  addP(-7.55, pondZ, 0.3, 3.6, 0.28, "rim"); addC(-7.55, pondZ, 0.3, 3.6, 0.28, "rim", { step: true });
  addP(-2.85, pondZ, 0.3, 3.6, 0.28, "rim"); addC(-2.85, pondZ, 0.3, 3.6, 0.28, "rim", { step: true });
  addC(pondX, pondZ, 4.4, 3.6, 0.55, "water", { water: true });
  spec.water.push({ x: spec.cx + pondX, z: spec.cz + pondZ, w: 4.4, d: 3.6, surfaceY: spec.by + 0.16 });
  // 소품
  for (const [lx, lz] of [[3.3, 5.3], [-2.4, 5.9]]) {
    addC(lx, lz, 0.42, 0.42, 1.85, "lantern");
    spec.lamps.push({ x: spec.cx + lx, z: spec.cz + lz, y: spec.by + 1.5 });
  }
  addC(6.7, 5.6, 0.7, 0.7, 5.0, "bamboo");
  addC(7.0, -2.8, 0.7, 0.7, 5.0, "bamboo");
  addC(5.0, -5.2, 1.9, 0.5, 0.46, "bench");
  addC(0.8, 6.4, 0.4, 0.35, 2.2, "sign");
  // 상호작용: 다탁 · 바둑판 (정자 마루 위)
  addStation("tea_table", -1.7, -3.9, 2.3, "다탁", floorTop);
  addStation("go_board", 1.7, -3.9, 2.3, "바둑판", floorTop);
  addRoof(px, pz, pw + 0.54, pd + 0.54, 2.95 - 0.32); // 정자 지붕 (시각 처마 끝까지)
  spec.pavilion = { x: spec.cx, z: spec.cz + pz, w: pw, d: pd, floorTop, pillarH: 2.95 };
  spec.pond = { x: spec.cx + pondX, z: spec.cz + pondZ, w: 4.4, d: 3.6, rimTop: 0.28 };
  // 수련 연잎·연꽃 자리 (연못 안 로컬 좌표)
  spec.lilies = [
    [-6.4, 1.7, "pad"], [-4.6, 3.3, "pink"], [-3.8, 1.6, "pad"], [-5.6, 4.0, "white"],
    [-6.6, 3.5, "pad"], [-4.3, 2.2, "pink"], [-5.0, 1.4, "pad"], [-3.6, 3.2, "pad"],
  ];
  spec.label = { x: spec.cx, y: spec.by + 5.1, z: spec.cz + pz, scale: [3.2, 0.8] };
}

// ── Kit 3: 저잣거리 노점 광장 (16×14) ──────────────────────────────
// 좌우 마주보는 노점 줄(동쪽·서쪽), 가운데 통로 8m 이상.
// 천막 노점은 통짜 충돌체(카운터+기둥) — 안으로 못 들어간다.
// 입구·북쪽 등롱 차양 줄(pole 4 + garland 2), 손수레, 평상 2, 궤짝·단지.
export const MARKET_STALLS = {
  shaolin: [
    { lx: 4.9, lz: -3.6, side: "east", kind: "bun", name: "공양 만두" },
    { lx: 4.9, lz: 0.2, side: "east", kind: "incense", name: "향·염주" },
    { lx: -4.9, lz: -3.6, side: "west", kind: "sandals", name: "짚신·순례 물품" },
    { lx: -4.9, lz: 0.2, side: "west", kind: "curio", name: "부적·잔편" },
  ],
  jiangnan: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "만두 좌판" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "과일 좌판" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "비단 좌판" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "약초 좌판" },
  ],
  luoyang: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "동도 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "모란 복숭아" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "낙수 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "동도 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "본초 약초" },
  ],
  kaifeng: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "변량 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "청명 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "대송 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "변수 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "변하 약초" },
  ],
  suzhou: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "산당 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "태호 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "수향 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "오월 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "소주 약초" },
  ],
  yangzhou: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "염상 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "수서호 복숭아" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "녹양 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "양주 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "양주 약초" },
  ],
  nanjing: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "금릉 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "진회하 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "육조 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "금릉 운금" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "자금산 약초" },
  ],
  wuhan: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "무창 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "장강 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "한수 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "삼진 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "황학루 약초" },
  ],
  chongqing: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "산성 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "파촉 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "협곡 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "홍애 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "파촉 약초" },
  ],
  jinan: [
    { lx: 4.9, lz: -4.4, side: "east", kind: "bun", name: "제남 만두" },
    { lx: 4.9, lz: -1.0, side: "east", kind: "fruit", name: "대명호 과일" },
    { lx: 4.9, lz: 2.4, side: "east", kind: "tea", name: "표돌천 차 좌판" },
    { lx: -4.9, lz: -4.4, side: "west", kind: "silk", name: "산동 비단" },
    { lx: -4.9, lz: -1.0, side: "west", kind: "curio", name: "골동품·잔편" },
    { lx: -4.9, lz: 2.4, side: "west", kind: "herb", name: "대명호 약초" },
  ],
};
export const MARKET_STALL_SIZE = { w: 1.8, d: 3.0, top: 2.55 };

function buildMarketPlazaSpec(spec, addC, addP, addStation, styleKey) {
  const stalls = (MARKET_STALLS[styleKey] || MARKET_STALLS.jiangnan).map((s) => ({ ...s }));
  spec.stalls = [];
  for (const s of stalls) {
    const c = addC(s.lx, s.lz, MARKET_STALL_SIZE.w, MARKET_STALL_SIZE.d, MARKET_STALL_SIZE.top, "stall", { side: s.side, stallKind: s.kind, name: s.name });
    spec.stalls.push({ ...s, stallKind: s.kind, x: c.x, z: c.z, w: c.w, d: c.d, top: c.top });
  }
  // 등롱 가랜드 기둥: 입구(남) 2 + 북쪽 2
  spec.poles = [];
  for (const [lx, lz] of [[-3.4, 5.9], [3.4, 5.9], [-3.4, -6.3], [3.4, -6.3]]) {
    addC(lx, lz, 0.24, 0.24, 3.7, "pole");
    spec.poles.push({ x: spec.cx + lx, z: spec.cz + lz, top: spec.by + 3.7 });
  }
  spec.garlands = [
    { x1: spec.cx - 3.4, z1: spec.cz + 5.9, x2: spec.cx + 3.4, z2: spec.cz + 5.9, y: spec.by + 3.45 },
    { x1: spec.cx - 3.4, z1: spec.cz - 6.3, x2: spec.cx + 3.4, z2: spec.cz - 6.3, y: spec.by + 3.55 },
  ];
  addC(-1.6, 5.4, 1.8, 1.2, 1.05, "cart");          // 손수레
  addC(1.6, 6.3, 1.6, 0.5, 0.46, "bench");          // 평상
  addC(1.8, 4.6, 1.6, 0.5, 0.46, "bench");
  addC(-1.0, 6.5, 0.4, 0.35, 2.3, "sign");          // 마당 표지판
  // 궤짝·단지 (노점 뒤 가장자리) — 노점이 4개(소림)면 4개, 6개면 8개
  const crates = stalls.length <= 4
    ? [[6.9, -4.4, "crate"], [6.9, 0.8, "jar"], [-6.9, -4.4, "jar"], [-6.9, 0.9, "crate"]]
    : [[6.9, -5.6, "crate"], [6.9, -3.3, "jar"], [6.9, 0.2, "crate"], [6.9, 3.4, "jar"],
       [-6.9, -5.5, "jar"], [-6.9, -2.1, "crate"], [-6.9, 1.1, "jar"], [-6.9, 3.7, "crate"]];
  for (const [lx, lz, kind] of crates)
    addC(lx, lz, kind === "crate" ? 0.9 : 0.7, kind === "crate" ? 0.9 : 0.7, kind === "crate" ? 0.85 : 0.95, kind);
  // 상호작용: 만두/먹거리 노점 · 골동품·잔편 노점
  const food = stalls.find((s) => s.kind === "bun");
  const curio = stalls.find((s) => s.kind === "curio");
  addStation("market_food", food.lx - Math.sign(food.lx) * 1.0, food.lz, 2.3, food.name);
  if (curio) {
    addStation("market_curio", curio.lx - Math.sign(curio.lx) * 1.0, curio.lz, 2.3, curio.name);
    spec.curioStall = spec.stalls.find((s) => s.kind === "curio");
  }
  spec.foodStall = spec.stalls.find((s) => s.stallKind === "bun");
  spec.label = { x: spec.cx, y: spec.by + 4.6, z: spec.cz + 5.9, scale: [3.4, 0.85] };
  // 가랜드 등롱 자리 (기둥 사이 5개씩)
  spec.garlandLanterns = [];
  for (const gr of spec.garlands) {
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      spec.garlandLanterns.push({
        x: gr.x1 + (gr.x2 - gr.x1) * t, z: gr.z1 + (gr.z2 - gr.z1) * t,
        y: gr.y - 0.28 * Math.sin(Math.PI * t),
      });
    }
  }
}

// ── Kit 4: 경공 매화장(梅花樁) · 궁도 사대 (16×14) ─────────────────────
// 기본(다른 9개 거점): 서쪽 매화장 기둥 8개 — 낮고 평평한 발판(0.30~0.65m).
// 소림 옵트인(climb: true): 서쪽을 **실제 경공 등반 코스**로 교체 — 나선으로 감아 오르는 8개 기둥
//   (0.50→1.00→1.55→2.15→2.75→3.35→3.90→4.45m, 발판 반경 0.7m · 정상 0.95m)와 정상 승종(銅鐘).
//   좌표·높이·사거리는 plum-climb.js(courtyardSpec이 그대로 읽는다)가 단일 원천이다.
// 서쪽: 매화장 기둥 8개 — 걸어서는 못 올라가고(step 없는 충돌체) 도약해 밟는 발판(step 플랫폼).
//   기둥 반경 0.6m(상자 1.2×1.2) · 이웃 기둥 중심 간격 1.6~1.9m · 높이 0.30→0.65→0.35m.
//   도약(vy 9.5m/s · 포물선 약 2.5m) 한 번이면 다음 기둥에 발이 닿는다. 시발·도착 표석.
// 동쪽: 궁도 사대 — 과녁 3기(A자 목틀 + 동심원 짚과녁) · 짚 받침벽(뒤로 화살이 날아가지 않게) ·
//   사선 낮은 목난간 · 화살통 거치 · 활·화살 탁자 · 기원 깃발 2 · 석등 4 · 표지.
export const PLUM_POLE_R = 0.6;
export const PLUM_POLES = [
  { lx: -5.4, lz: 3.8, h: 0.30 },
  { lx: -3.9, lz: 2.7, h: 0.45 },
  { lx: -2.5, lz: 3.7, h: 0.55 },
  { lx: -1.0, lz: 2.6, h: 0.65 },
  { lx: 0.4, lz: 1.5, h: 0.58 },
  { lx: -0.7, lz: 0.1, h: 0.50 },
  { lx: -2.2, lz: -0.9, h: 0.42 },
  { lx: -3.8, lz: -1.2, h: 0.35 },
];
export const PLUM_START = { lx: -6.8, lz: 5.4 };
export const PLUM_FINISH = { lx: -5.6, lz: -2.6 };
export const ARCHERY_TARGETS = [
  { lx: 2.8, lz: -4.3, h: 2.3 },
  { lx: 5.4, lz: -4.3, h: 2.3 },
  { lx: 8.0, lz: -4.3, h: 2.3 },
];
export const ARCHERY_BACKSTOP = { lx: 5.4, lz: -5.7, w: 8.4, d: 0.7, h: 2.6 };
export const ARCHERY_RAIL = { lx: 5.4, lz: 1.6, w: 7.6, d: 0.34, h: 0.5 };
export const ARCHERY_QUIVER = { lx: 1.9, lz: -0.2, w: 0.6, d: 1.7, h: 1.45 };
export const ARCHERY_BOW_TABLE = { lx: 8.0, lz: 2.9, w: 1.5, d: 0.8, h: 0.78 };
export const PLUM_BANNERS = [[-7.9, -6.2], [9.1, 6.3]];
export const PLUM_LANTERNS = [[-7.4, 6.6], [6.8, 6.5], [-6.2, -6.8], [7.4, -6.8]];
export const PLUM_SIGN = { lx: 1.4, lz: 6.3 };

function buildPlumArcherySpec(spec, addC, addP, addStation, el) {
  const climb = !!(el && el.climb === true);
  spec.climb = climb;
  spec.plumPoles = [];
  if (climb) {
    // 소림: 24기둥 순수 물리 하늘 나선 등반 코스 (plum-climb.js 단일 원천, 61.58m).
    //  · 1~8번(범인): 지면 나무 기둥 — 충돌체(막힘) + 발판 그대로.
    //  · 9~24번(하늘 기둥): 구름 위에 떠 있는 발판 — **충돌체 없음**(마당 바닥·궁도 사대를 막지 않는다),
    //    경지 잠금(minMajor) 없이 24개 전부가 진짜 발판이다(sky 플래그는 스폰·회복 높이에서만 제외한다).
    for (let i = 0; i < PLUM_CLIMB_POLES.length; i++) {
      const p = PLUM_CLIMB_POLES[i];
      const w = p.r * 2;
      const extra = { climb: true, index: i, summit: !!p.summit, tierBell: !!p.tierBell,
        sky: !!p.sky, tier: p.tier || 0, hex: p.hex, colorName: p.colorName };
      if (!p.sky) {
        addC(p.lx, p.lz, w, w, p.h, "plum_pole",
          { poleH: p.h, poleR: p.r, ...extra }); // step 없음 → 걸어서는 못 올라간다
      }
      // 도약해서 내려앉는 발판 (top > STEP_UP 인 전용 발판 → spec.polePlatforms)
      spec.polePlatforms.push({ x: spec.cx + p.lx, z: spec.cz + p.lz, w, d: w, top: spec.by + p.h, step: true,
        kind: p.sky ? "sky_pole" : "plum_pole", poleH: p.h, poleR: p.r,
        sky: !!p.sky, ...extra });
      spec.plumPoles.push({ x: spec.cx + p.lx, z: spec.cz + p.lz, h: spec.by + p.h, r: p.r,
        ...extra });
    }
    spec.climbPoles = spec.plumPoles.slice();
    // 시발 표석은 그대로, 도착 표석은 8번 기둥(범인 승종) 아래로
    addC(PLUM_START.lx, PLUM_START.lz, 0.7, 0.42, 0.95, "plum_marker", { which: "start" });
    addC(PLUM_CLIMB_FINISH_MARKER.lx, PLUM_CLIMB_FINISH_MARKER.lz, 0.7, 0.42, 0.95,
      "plum_marker", { which: "finish" });
    spec.startMarker = { x: spec.cx + PLUM_START.lx, z: spec.cz + PLUM_START.lz };
    spec.finishMarker = { x: spec.cx + PLUM_CLIMB_FINISH_MARKER.lx, z: spec.cz + PLUM_CLIMB_FINISH_MARKER.lz };
    // 1차 범인 승종(동종): 충돌체 아님 — 착지를 막지 않는다. 시각은 courtyard-kits.js, 판정은 plum-climb.js.
    const bm = PLUM_CLIMB_POLES[PLUM_CLIMB_TIER_BELL_INDEX];
    spec.tierBell = {
      lx: bm.lx + PLUM_CLIMB_BELL.dlx, lz: bm.lz + PLUM_CLIMB_BELL.dlz,
      x: spec.cx + bm.lx + PLUM_CLIMB_BELL.dlx, z: spec.cz + bm.lz + PLUM_CLIMB_BELL.dlz,
      y: spec.by + bm.h + PLUM_CLIMB_BELL.heightAboveDeck,
      deckY: spec.by + bm.h, hitRadius: PLUM_CLIMB_BELL.hitRadius,
      banner: { lx: bm.lx + 1.12, lz: bm.lz },
    };
    // 2차 천상 현경 승종(성광 종): 24번 기둥(61.58m) 위 — 구름 고리 한가운데.
    const sm = PLUM_CLIMB_POLES[PLUM_CLIMB_SUMMIT_INDEX];
    spec.summitBell = {
      lx: sm.lx + PLUM_CLIMB_SKY_BELL.dlx, lz: sm.lz + PLUM_CLIMB_SKY_BELL.dlz,
      x: spec.cx + sm.lx + PLUM_CLIMB_SKY_BELL.dlx, z: spec.cz + sm.lz + PLUM_CLIMB_SKY_BELL.dlz,
      y: spec.by + sm.h + PLUM_CLIMB_SKY_BELL.heightAboveDeck,
      deckY: spec.by + sm.h, hitRadius: PLUM_CLIMB_SKY_BELL.hitRadius,
      banner: { lx: sm.lx + 1.45, lz: sm.lz },
      sky: true, tier: 8, hex: sm.hex,
    };
  } else {
    for (const p of PLUM_POLES) {
      const w = PLUM_POLE_R * 2;
      addC(p.lx, p.lz, w, w, p.h, "plum_pole", { poleH: p.h }); // step 없음 → 걸어서는 못 올라간다
      // 도약해서 내려앉는 발판 (top > STEP_UP 인 2차 전용 발판 → spec.polePlatforms)
      spec.polePlatforms.push({ x: spec.cx + p.lx, z: spec.cz + p.lz, w, d: w, top: spec.by + p.h, step: true, kind: "plum_pole" });
      spec.plumPoles.push({ x: spec.cx + p.lx, z: spec.cz + p.lz, h: spec.by + p.h, r: PLUM_POLE_R });
    }
    addC(PLUM_START.lx, PLUM_START.lz, 0.7, 0.42, 0.95, "plum_marker", { which: "start" });
    addC(PLUM_FINISH.lx, PLUM_FINISH.lz, 0.7, 0.42, 0.95, "plum_marker", { which: "finish" });
    spec.startMarker = { x: spec.cx + PLUM_START.lx, z: spec.cz + PLUM_START.lz };
    spec.finishMarker = { x: spec.cx + PLUM_FINISH.lx, z: spec.cz + PLUM_FINISH.lz };
  }
  // 궁도 사대: 받침벽 → 과녁 3기 → 사선 난간 → 화살통 → 활·화살 탁자
  addC(ARCHERY_BACKSTOP.lx, ARCHERY_BACKSTOP.lz, ARCHERY_BACKSTOP.w, ARCHERY_BACKSTOP.d, ARCHERY_BACKSTOP.h, "backstop");
  spec.backstop = { x: spec.cx + ARCHERY_BACKSTOP.lx, z: spec.cz + ARCHERY_BACKSTOP.lz, w: ARCHERY_BACKSTOP.w, d: ARCHERY_BACKSTOP.d, h: ARCHERY_BACKSTOP.h };
  spec.targets = [];
  for (const t of ARCHERY_TARGETS) {
    addC(t.lx, t.lz, 1.4, 0.5, t.h, "target");
    spec.targets.push({ x: spec.cx + t.lx, z: spec.cz + t.lz, h: spec.by + t.h });
  }
  addC(ARCHERY_RAIL.lx, ARCHERY_RAIL.lz, ARCHERY_RAIL.w, ARCHERY_RAIL.d, ARCHERY_RAIL.h, "shoot_rail");
  addC(ARCHERY_QUIVER.lx, ARCHERY_QUIVER.lz, ARCHERY_QUIVER.w, ARCHERY_QUIVER.d, ARCHERY_QUIVER.h, "quiver");
  addC(ARCHERY_BOW_TABLE.lx, ARCHERY_BOW_TABLE.lz, ARCHERY_BOW_TABLE.w, ARCHERY_BOW_TABLE.d, ARCHERY_BOW_TABLE.h, "bow_table");
  spec.shootRail = { x: spec.cx + ARCHERY_RAIL.lx, z: spec.cz + ARCHERY_RAIL.lz, w: ARCHERY_RAIL.w, d: ARCHERY_RAIL.d, top: spec.by + ARCHERY_RAIL.h };
  spec.banners = PLUM_BANNERS.map(([lx, lz]) => ({ x: spec.cx + lx, z: spec.cz + lz, top: spec.by + 3.8 }));
  for (const [lx, lz] of PLUM_BANNERS) addC(lx, lz, 0.26, 0.26, 3.8, "banner_pole");
  for (const [lx, lz] of PLUM_LANTERNS) {
    addC(lx, lz, 0.42, 0.42, 1.75, "lantern");
    spec.lamps.push({ x: spec.cx + lx, z: spec.cz + lz, y: spec.by + 1.45 });
  }
  addC(PLUM_SIGN.lx, PLUM_SIGN.lz, 0.4, 0.35, 2.3, "sign");
  // 상호작용: 매화장 시발점 · 궁도 사대(사선)
  addStation("plum_start", -5.8, 4.7, 2.4, "매화장 시발점");
  addStation("archery_line", 5.4, 3.2, 2.6, "궁도 사대");
  spec.label = { x: spec.cx, y: spec.by + 4.6, z: spec.cz + 1.0, scale: [3.2, 0.8] };
  if (climb) {
    // 소림 매화장(24기둥 하늘 나선): 이름표를 궁도 사대 남쪽(+x·+z) 입구 위로 비켜 둔다.
    //  · 1~8번 기둥(서쪽)·8번 승종(4.45m)·하늘 나선(반지름 3.4~8m)과 겹치지 않고 마당 바닥에서 바로 읽힌다.
    spec.label = { x: spec.cx + 5.8, y: spec.by + 6.4, z: spec.cz + 5.8, scale: [3.2, 0.8] };
  }
}

// ── Kit 5: 석비림(石碑林) · 기원 사당 (16×14) ───────────────────────
// 북중앙: 주석비(높이 4.6m · 연꽃·구름 머리) / 동·서: 석비 6기(받침·머리 모양 제각각, 높이 1.9~2.7m)
// 중앙: 기와 지붕 기원 정자(4.6×3.4m · 기둥 4) 아래 놋 향로(불씨·연기)
// 입구 좌우: 기원 패말 걸이 2 · 석등 4 · 소나무/대나무(강남은 매화나무·버들) 2 · 표지.
export const STELE_GRAND = { lx: 0, lz: -4.4, w: 2.4, d: 1.6, h: 4.6 };
export const STELE_SIDES = [
  { lx: -6.2, lz: -3.4, h: 2.3, shape: 0 },
  { lx: -6.2, lz: -0.7, h: 1.9, shape: 1 },
  { lx: -6.2, lz: 2.0, h: 2.5, shape: 2 },
  { lx: 6.2, lz: -3.4, h: 2.1, shape: 1 },
  { lx: 6.2, lz: -0.7, h: 2.7, shape: 2 },
  { lx: 6.2, lz: 2.0, h: 2.0, shape: 0 },
];
export const SHRINE_PAVILION = { lx: 0, lz: 2.2, w: 4.6, d: 3.4, pillarH: 2.7, ridgeH: 3.8 };
export const SHRINE_BURNER = { lx: 0, lz: 2.2, w: 1.15, d: 1.15, h: 1.55 };
export const SHRINE_WISH_RACKS = [
  { lx: -6.2, lz: 5.3, w: 3.0, d: 0.5, h: 2.5 },
  { lx: 6.2, lz: 5.3, w: 3.0, d: 0.5, h: 2.5 },
];
export const SHRINE_LANTERNS = [[-7.4, -6.4], [7.4, -6.4], [-7.4, 6.6], [7.4, 6.6]];
export const SHRINE_TREES = [[8.4, -5.2], [-8.4, -5.2]];
export const SHRINE_SIGN = { lx: 2.2, lz: 6.4 };

function buildSteleShrineSpec(spec, addC, addP, addStation, styleKey, addRoof) {
  addC(STELE_GRAND.lx, STELE_GRAND.lz, STELE_GRAND.w, STELE_GRAND.d, STELE_GRAND.h, "grand_stele");
  spec.grandStele = { x: spec.cx + STELE_GRAND.lx, z: spec.cz + STELE_GRAND.lz, w: STELE_GRAND.w, d: STELE_GRAND.d, h: STELE_GRAND.h };
  spec.steles = [];
  STELE_SIDES.forEach((s, i) => {
    addC(s.lx, s.lz, 1.3, 0.8, 0.5 + s.h, "stele", { shape: s.shape, index: i });
    spec.steles.push({ x: spec.cx + s.lx, z: spec.cz + s.lz, h: 0.5 + s.h, shape: s.shape, index: i });
  });
  const pv = SHRINE_PAVILION;
  const px = pv.w / 2 - 0.25, pz = pv.d / 2 - 0.15;
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    addC(pv.lx + sx * px, pv.lz + sz * pz, 0.3, 0.3, pv.pillarH, "pillar");
  addRoof(pv.lx, pv.lz, pv.w + 0.3, pv.d + 0.3, pv.pillarH - 0.3); // 기원 정자 지붕
  spec.pavilion = { x: spec.cx + pv.lx, z: spec.cz + pv.lz, w: pv.w, d: pv.d, floorTop: 0, pillarH: pv.pillarH, ridgeH: pv.ridgeH };
  addC(SHRINE_BURNER.lx, SHRINE_BURNER.lz, SHRINE_BURNER.w, SHRINE_BURNER.d, SHRINE_BURNER.h, "incense_burner");
  spec.burner = { x: spec.cx + SHRINE_BURNER.lx, z: spec.cz + SHRINE_BURNER.lz, w: SHRINE_BURNER.w, d: SHRINE_BURNER.d, h: SHRINE_BURNER.h };
  spec.wishRacks = [];
  for (const r of SHRINE_WISH_RACKS) {
    addC(r.lx, r.lz, r.w, r.d, r.h, "wish_rack");
    spec.wishRacks.push({ x: spec.cx + r.lx, z: spec.cz + r.lz, w: r.w, d: r.d, h: r.h });
  }
  for (const [lx, lz] of SHRINE_LANTERNS) {
    addC(lx, lz, 0.42, 0.42, 1.75, "lantern");
    spec.lamps.push({ x: spec.cx + lx, z: spec.cz + lz, y: spec.by + 1.45 });
  }
  const styleDef = COURTYARD_STYLES[styleKey] || COURTYARD_STYLES.jiangnan;
  const treeKinds = styleDef.treeKinds || (styleKey === "shaolin" ? ["pine", "bamboo"] : ["plum", "willow"]);
  spec.trees = [];
  SHRINE_TREES.forEach(([lx, lz], i) => {
    const kind = treeKinds[i % treeKinds.length];
    addC(lx, lz, 0.5, 0.5, kind === "peony" ? 1.6 : (i === 0 ? 4.6 : 4.8), kind);
    spec.trees.push({ x: spec.cx + lx, z: spec.cz + lz, kind });
  });
  addC(SHRINE_SIGN.lx, SHRINE_SIGN.lz, 0.4, 0.35, 2.3, "sign");
  addStation("stele_grand", 0, -1.8, 2.6, "주석비");
  addStation("shrine_pray", 0, 2.2, 2.6, "향로·기원 패말");
  spec.label = { x: spec.cx, y: spec.by + 5.4, z: spec.cz - 2.2, scale: [3.2, 0.8] };
}

/**
 * collision-core.js 가 읽는 모양(minX/maxX/minZ/maxZ)으로 변환한다.
 * 런타임은 physics.addPlatform/addCollider/addWaterZone 으로 같은 값을 등록하고,
 * 노드 테스트는 이 배열로 실제 걷기 시뮬레이션을 돌린다.
 */
export function courtyardCollision(spec) {
  if (!spec) return { platforms: [], colliders: [], ramps: [], water: [] };
  const box = (b) => ({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
    minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, top: b.top });
  return {
    platforms: [...spec.platforms, ...(spec.polePlatforms || [])].map((p) => ({ ...box(p), step: p.kind !== "roof", roofRect: null,
      sky: !!p.sky, tier: p.tier || 0, kind: p.kind || null })),
    colliders: spec.colliders.map((c) => ({ ...box(c), step: !!c.step, water: !!c.water })),
    ramps: [],
    water: spec.water.map((w) => ({ ...box(w), surfaceY: w.surfaceY })),
  };
}
