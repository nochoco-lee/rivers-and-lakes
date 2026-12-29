// courtyard-kits-spec.js — 거점 생활키트(약초원·찻집·저잣거리) 순수 기하 (THREE·DOM 없음 → 노드 테스트)
// 2026-12-29 거점 생활키트 1차(소림·항주): `courtyard` 레이아웃 요소의 `kit` 값에 따라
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

export const COURTYARD_STEP_UP = 0.42; // collision-core.STEP_UP 미러
export const COURTYARD_KINDS = ["herb_garden", "tea_pavilion", "market_plaza"];
export const COURTYARD_DEFAULT = { w: 16, d: 14, pavingPad: 4 };

// 문파·지역 팔레트: 소림 = 따뜻한 황토·주홍·회색 돌 / 강남 = 백벽·청기와·붉은 기둥
export const COURTYARD_STYLES = {
  shaolin: {
    key: "shaolin", paving: 0xcbb994, pavingEdge: 0x9a8a76, stone: 0xcfc2a6, stoneDark: 0x9a8a70,
    wood: 0x6a4a2e, woodDark: 0x4a3320, roof: 0x8f4e2a, accent: 0xb5372a, gold: 0xd9b13d,
    wall: 0xe8dcc0, soil: 0x5a4030, water: 0x3f7f8c, leaf: 0x4f8a44, leaf2: 0x6fa84e,
    flowerA: 0xe07aa8, flowerB: 0xf2d05a, amber: 0xc98a2a,
    cloth: [0xb5372a, 0xd9b13d, 0x3e7a52, 0xe8dcc0],
  },
  jiangnan: {
    key: "jiangnan", paving: 0xc9c2b4, pavingEdge: 0x9a9690, stone: 0xd8d2c2, stoneDark: 0x9a9690,
    wood: 0x7a4a30, woodDark: 0x553322, roof: 0x4a5a66, accent: 0xa03a2a, gold: 0xd9b13d,
    wall: 0xece6d8, soil: 0x4f3a2c, water: 0x3f7f9c, leaf: 0x4a8a5a, leaf2: 0x6aa86a,
    flowerA: 0xe88ab0, flowerB: 0xf4e0a0, amber: 0xc98a2a,
    cloth: [0x2f6a78, 0xa03a2a, 0xd9b13d, 0xece6d8],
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
    platforms: [], colliders: [], water: [], stations: [], lamps: [],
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

  if (el.kit === "herb_garden") buildHerbGardenSpec(spec, addC, addP, addStation);
  else if (el.kit === "tea_pavilion") buildTeaPavilionSpec(spec, addC, addP, addStation);
  else buildMarketPlazaSpec(spec, addC, addP, addStation, styleKey);
  return spec;
}

// ── Kit 1: 약초원 · 연단 마당 (16×14) ─────────────────────────────
// 화단 4밭(서쪽) · 연단로(동북) · 약초 건조대 2 · 약초 궤짝 2 · 절구 · 물동이 · 표지 · 석등 4
function buildHerbGardenSpec(spec, addC, addP, addStation) {
  // 화단 4밭: 3.8×2.6, 두 줄 두 칸 (사이 통로 0.4~0.5m — 사람은 못 지나가게 좁게)
  for (const [bx, bz] of [[-5.2, -4.6], [-1.0, -4.6], [-5.2, -1.5], [-1.0, -1.5]])
    addC(bx, bz, 3.8, 2.6, 0.36, "bed");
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
}

// ── Kit 2: 노천 찻집 · 바둑 정자 (16×14) ───────────────────────────
// 정자(5.6×5.6, 마루 0.26m) · 다탁/바둑판 탁자 2 + 평상 4 · 연꽃 연못(테두리 0.28m) ·
// 석등 2 · 대나무 2 · 야외 평상 · 표지
function buildTeaPavilionSpec(spec, addC, addP, addStation) {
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
  // 궤짝·단지 (노점 뒤 가장자리)
  const crates = styleKey === "shaolin"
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
    platforms: spec.platforms.map((p) => ({ ...box(p), step: true, roofRect: null })),
    colliders: spec.colliders.map((c) => ({ ...box(c), step: !!c.step, water: !!c.water })),
    ramps: [],
    water: spec.water.map((w) => ({ ...box(w), surfaceY: w.surfaceY })),
  };
}
