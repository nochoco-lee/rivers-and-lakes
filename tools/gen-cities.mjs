// 낙양·개봉·서안·소주·성도 도시 레이아웃 생성기 (2026-12-27).
// data/hub-layouts.json의 luoyang·kaifeng·xian·suzhou·chengdu 항목만 다시 쓴다. 다른 거점은 건드리지 않는다.
// 패턴 설명: docs/hub-reference-city.md (항주 레퍼런스)
// 사용법: node tools/gen-cities.mjs && node tools/embed-hub-layouts.mjs
//
// 규모: 세 도시 모두 bounds 220x210m, 성벽 x±102·z-97..95, 성문 4곳, 역참은 남문 밖.
// 낙양: 북쪽 백마사 거리(관아·백마사·서원·표국) / 서쪽 개방 골목(분타·객당·하오문) /
//       중앙 모란 시전 / 동쪽 모란원 거리 / 남쪽 골목 / 남문·역참.
// 개봉: 북쪽 관아 거리(관아·무림맹·표국) / 동쪽 홍등가(기루·도박장·암시장·하오문) /
//       중앙 시전 거리 / 서쪽 골목(창고) / 남쪽 골목 / 남문·역참.
// 서안: 북쪽 관아 거리(관아·서원·표국·대안탑) / 서쪽 서시 뒷골목(서역상단 회관·
//       낙타 마방·암시장·하오문) / 중앙 주작대로 시전 / 동쪽 동시 거리 /
//       남쪽 골목 / 남문·역참. 옛 장안, 서역으로 가는 길목이라 서문에 상단이 모인다.
// 구역 이름표를 써 붙이지 않는다: HUD는 장소명만, 경계는 담장·문·등롱 색·깃발·
// 건물 팔레트·NPC 구성으로 분위기만으로 읽히게 한다. 경계 문에는 간판이 없다.
// 퀘스트는 이 레이아웃이 아니라 data/quests.json 풀에서 생성된다. 그래서 시설 주인
// job(객잔/약방/대장간/표국/관졸/정보상/거지 등)과 구역 NPC 구성을 갖추는 게 핵심이다.
// bounds 반경이 30m를 넘으므로 도착 반경 오버라이드가 필요하다
// (src/core/geography.ts HUB_RADIUS_OVERRIDES, src/game/data.js 미러: luoyang/kaifeng/xian/suzhou/chengdu 118).
// 소주: 북쪽 부학 거리 / 서쪽 산당가 뒷골목 / 중앙 관전가 시전 / 동쪽 운하·나루터
//       (x=65 운하, 동서 대로마다 다리 6곳) / 운하 너머 정원 거리(졸정원·사자림·
//       다루·비단상) / 남쪽 골목 / 남문·역참. 강남 수향이라 비단·차 시설 비중이 높다.
// 성도: 북쪽 무후사 거리(관아·무후사·두보초당·표국·청성파 연락당) / 서쪽 초당
//       뒷골목(기루·도박장·암기방·독초약방·하오문) / 중앙 춘희 시전(당가 약방) /
//       동쪽 금강 거리(촉금·자수·몽정차·나루터 뱃사공) / 남쪽 골목 / 남문·역참.
//       사천당가 접선 창구인 당가 약방을 시전 한복판에 두고(당가 약재상+접선책
//       상주), 독침 보급은 뒷골목 암기방(암시장)이 맡아 출신 설정과 이어진다.
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// node tools/scale-hub-layouts.mjs 1.4 1.15 를 해당 거점에만 적용하거나
// 좌표를 1.4배로 고쳐야 한다 (전체 재적용하면 다른 거점이 또 커진다).
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const E = Math.PI / 2;   // 문이 동쪽(+x)
const W = -Math.PI / 2;  // 문이 서쪽(-x)
const N = Math.PI;       // 문이 북쪽(-z)
// rotationY 0=남, PI/2=동, -PI/2=서, PI=북 (로컬 +z가 문 방향)

// 공통 도시 골격: 대로 격자 사이 구획을 생성기가 채운다 (항주 fillBlock 패턴).
const NS_AVENUES = [-78, -52, -26, 0, 26, 52, 78];       // 남북 대로 x
const EW_AVENUES = [-72, -44, -16, 12, 40, 68];          // 동서 대로 z
const X_BLOCKS = [[-98, -82], [-74, -56], [-48, -30], [-22, -4], [4, 22], [30, 48], [56, 74], [82, 98]];
const Z_BLOCKS = [[-93, -76], [-68, -48], [-40, -20], [-12, 8], [16, 36], [44, 64], [72, 91]];

const FAMILY = ["왕", "진", "장", "유", "조", "주", "황", "송", "양", "임", "당", "마", "고", "하", "정", "서", "방", "백", "섭", "노"];
const SHOP_KIND = [
  ["객잔", "inn"], ["주루", "restaurant"], ["다루", "tea"], ["약방", "pharmacy"],
  ["포목점", "cloth"], ["잡화상", "shop"], ["미곡상", "shop"], ["점심포", "shop"], ["계화고집", "shop"],
  ["서점", "book"], ["전당포", "pawn"], ["대장간", "smithy"], ["비단상", "silk"],
  ["주막", "inn"], ["객잔", "inn"], ["상회", "shop"],
];
const ORTHODOX_KIND = [
  ["서점", "book"], ["다루", "tea"], ["약방", "pharmacy"], ["포목점", "cloth"],
  ["상회", "shop"], ["전당포", "pawn"], ["무관", "martial"], ["서원", "book"],
];
const ALLEY_KIND = [
  ["기루", "gisaeng"], ["도박장", "gambling"], ["주막", "inn"], ["전당포", "pawn"],
  ["약방", "pharmacy"], ["객잔", "inn"], ["상회", "shop"], ["암시장", "blackmarket"],
];
const OWNER_LINE = {
  inn: "어서 오시오. 방도 있고 술도 있소.", restaurant: "맛은 보장하오. 앉으시오.",
  tea: "차 한 잔 하시겠소?", pharmacy: "약재는 신선한 것만 쓰오.",
  cloth: "천 구경하시오.", silk: "비단이 곱소. 만져 보시오.",
  pawn: "무엇을 맡기시겠소?", smithy: "검 벼리는 건 맡기시오.",
  book: "책 구경하시오.", shop: "구경하시오. 없는 게 없소.",
  gisaeng: "호호, 처음 오셨나요?", gambling: "판돈만 있으면 환영이오.",
  blackmarket: "없는 물건은 없소. 묻지 않는 게 규칙이지.",
  info: "소문은 돈으로 사는 거요.", warehouse: "짐은 여기 다 있소.",
  station: "말 빌리려면 성문 밖 표지로 가시오.", house: "무슨 일이시오?",
  martial: "수련생을 받고 있소.", shrine: "소원을 빌어 보시게.",
  bureau: "표물 맡길 일 있으면 찾아오시오.", office: "무슨 일로 오셨소?",
  caravan: "서역으로 가는 짐이면 맡기시오. 길은 우리가 제일 잘 아오.",
};
const OWNER_JOB = {
  inn: "innkeeper", restaurant: "restaurant_host", tea: "tea_host",
  pharmacy: "pharmacist", smithy: "smith", gisaeng: "gisaeng",
  gambling: "gambling_host", blackmarket: "informant", info: "informant",
  house: "resident", station: "station_keeper", bureau: "bureau_chief",
  office: "officer", warehouse: "merchant", martial: "ally_master",
  shrine: "shrine_keeper", caravan: "bureau_chief", silk: "merchant",
};

function makeCity(cfg) {
  // 결정적 난수 (도시마다 시드 고정: 생성 결과가 매번 같아야 레이아웃 diff가 안정적이다)
  let seed = cfg.seed;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const r1 = (v) => +v.toFixed(1);

  const elements = [], props = [], roads = [], npcs = [];
  const reserved = []; // 랜드마크·광장 자리 (블록 채우기가 침범하지 않게)
  const reserve = (x, z, w, d) =>
    reserved.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  const overlapsReserved = (x, z, w, d) => reserved.some((r) =>
    x + w / 2 > r.minX && x - w / 2 < r.maxX && z + d / 2 > r.minZ && z - d / 2 < r.maxZ);
  const zoneAt = (x, z) => { // 먼저 선언된 구역이 우선 (코어 zoneAt와 동일)
    for (const zn of cfg.zones)
      if (x >= zn.minX && x <= zn.maxX && z >= zn.minZ && z <= zn.maxZ) return zn.id;
    return cfg.zones[cfg.zones.length - 1].id;
  };
  const zoneKind = Object.fromEntries(cfg.zones.map((z) => [z.id, z.kind]));
  const palOf = (zone) => cfg.palettes[zone] || cfg.palettes.border;

  const npc = (suffix, name, x, z, role, job, zone, line, extra = {}) =>
    npcs.push({ id: `${cfg.prefix}_${suffix}`, name, x: r1(x), z: r1(z), role, job, zone, line, ...extra });
  const IN = { wanderRadius: 0.6 };

  // ----- 성벽 (x±102, z-97..95) · 성문 4곳 · 망루 -----
  const wall = (x, z, w, d, h = 4.5, color = cfg.wallColor) =>
    elements.push({ kind: "wall", x, z, w, d, h, color });
  wall(-52.5, -97, 99, 1.6); wall(52.5, -97, 99, 1.6);        // 북벽 (북문 틈)
  wall(-52.5, 95, 99, 1.6); wall(52.5, 95, 99, 1.6);          // 남벽 (남문 틈)
  wall(-102, -44, 1.6, 106); wall(-102, 55, 1.6, 80);         // 서벽 (서문 틈 z9..15)
  wall(102, -44, 1.6, 106); wall(102, 55, 1.6, 80);           // 동벽 (동문 틈)
  elements.push({ kind: "gate", x: 0, z: 95, sign: `${cfg.ko} 남문`, color: cfg.gateColor });
  elements.push({ kind: "gate", x: 0, z: -97, sign: `${cfg.ko} 북문`, color: cfg.gateColor });
  elements.push({ kind: "gate", x: -102, z: 12, sign: `${cfg.ko} 서문`, color: cfg.gateColor, rotationY: E });
  elements.push({ kind: "gate", x: 102, z: 12, sign: `${cfg.ko} 동문`, color: cfg.gateColor, rotationY: E });
  for (const [x, z] of [[-102, -97], [102, -97], [-102, 95], [102, 95],
    [-52, -97], [52, -97], [-52, 95], [52, 95], [-102, -44], [102, -44], [-102, 68], [102, 68]])
    elements.push({ kind: "hall", x, z, w: 4.5, d: 4.5, h: 6.5, zone: "gate",
      wallColor: 0xa89880, roofColor: 0x4a4a55 }); // 망루 (이름 없음=닫힌 문)

  // ----- 구역 경계 담장 (이름표 없이 등롱·깃발 색으로만 읽힌다) -----
  const fence = (x, z, w, d, color) =>
    elements.push({ kind: "fence", x: r1(x), z: r1(z), w: r1(w), d: r1(d), h: 1.6, color });
  for (const f of cfg.fences) {
    let start = f.from;
    for (const g of [...f.gaps, f.to]) {
      const end = g === f.to ? f.to : g - 3.5;
      if (end - start > 2) {
        if (f.axis === "z") fence((start + end) / 2, f.at, end - start, 0.5, f.color);
        else fence(f.at, (start + end) / 2, 0.5, end - start, f.color);
      }
      start = g + 3.5;
    }
    for (const g of f.gaps) { // 이름표 없는 경계 문 + 분위기 등·깃발
      if (f.axis === "z") {
        elements.push({ kind: "gate", x: g, z: f.at, color: f.gateColor });
        props.push({ kind: "lantern", x: g - 3.4, z: f.at - 2.5, color: f.lanternColor });
        props.push({ kind: "lantern", x: g + 3.4, z: f.at - 2.5, color: f.lanternColor });
        props.push({ kind: "banner", x: g + 4.6, z: f.at + 2.5, color: f.bannerColor });
      } else {
        elements.push({ kind: "gate", x: f.at, z: g, color: f.gateColor, rotationY: E });
        props.push({ kind: "lantern", x: f.at + f.lanternSide * 2.5, z: g - 3.4, color: f.lanternColor });
        props.push({ kind: "lantern", x: f.at + f.lanternSide * 2.5, z: g + 3.4, color: f.lanternColor });
        props.push({ kind: "banner", x: f.at - f.lanternSide * 2.5, z: g + 4.6, color: f.bannerColor });
      }
    }
  }

  // ----- 광장 (노점·사건 무대) -----
  for (const p of cfg.plazas) {
    reserve(p.x, p.z, p.w + 2, p.d + 2);
    roads.push({ x: p.x, z: p.z, w: p.w, d: p.d, color: p.color });
    if (p.arena) elements.push({ kind: "arena", x: p.x, z: p.z, w: p.w - 4, d: p.d - 3, ring: true, zone: p.zone });
  }

  // ----- 운하 (소주): 물길이 구역 경계다. 다리에서만 건넌다 -----
  if (cfg.canal) {
    reserve(cfg.canal.x, -1, cfg.canal.w + 2, 194); // 양쪽 물가 산책로까지 비운다
    elements.push({ kind: "canal", x: cfg.canal.x, z: -1, w: cfg.canal.w, d: 192,
      bridges: cfg.canal.bridges });
    for (const bz of cfg.canal.bridges) // 다리 양끝 물가 등 (이름표 없이 분위기로)
      for (const sx of [-1, 1])
        props.push({ kind: "lantern", x: cfg.canal.x + sx * (cfg.canal.w / 2 + 1.6),
          z: bz - 2.6, color: 0xf2d8a0 });
    for (const bz of cfg.canal.boats || [])
      props.push({ kind: "boat", x: cfg.canal.x, z: bz });
  }

  // ----- 랜드마크: 이름 붙은 열린 건물 + 실내 주인 -----
  const usedSigns = new Set();
  for (const [sign, facility, x, z, w, d, rotationY, zone, owners] of cfg.landmarks) {
    const pal = palOf(zone);
    elements.push({ kind: "hall", sign, facility, x, z, w, d, h: r1(3.5 + rand() * 1.1),
      ...(rotationY ? { rotationY } : {}), zone,
      wallColor: pick(pal.wall), roofColor: pick(pal.roof) });
    reserve(x, z, w + 3, d + 3);
    usedSigns.add(sign);
    const door = rotationY === E ? [1, 0] : rotationY === W ? [-1, 0]
      : rotationY === N ? [0, -1] : [0, 1];
    for (const [suffix, name, role, job, line, along, side] of owners || []) {
      const a = along ?? (d / 2 - 0.7), s = side ?? 0; // 카운터 뒤 (문 반대쪽)
      npc(suffix, name, x - door[0] * a - door[1] * s, z - door[1] * a + door[0] * s,
        role, job, zone, line, IN);
    }
  }

  // ----- 노점: 시전 광장·골목 광장·남문 광장 -----
  let stallIdx = 0;
  const stall = (x, z, color) => {
    elements.push({ kind: "stall", sign: cfg.stallSigns[stallIdx++ % cfg.stallSigns.length],
      x, z, w: 2.4, d: 1.4, h: 0.9, color });
    reserve(x, z, 3, 2.4);
  };
  for (const x of [-12, -6, 6, 12]) { stall(x, 6, pick(cfg.stallColors)); stall(x, 18, pick(cfg.stallColors)); }
  for (const dx of [-6, 6]) { stall(cfg.alleySide * 63 + dx, 6, 0x8a2a3a); stall(cfg.alleySide * 63 + dx, 18, 0x8a2a3a); }
  for (const x of [-8, 8]) { stall(x, 76, pick(cfg.stallColors)); stall(x, 86, pick(cfg.stallColors)); }

  for (const [sx, sz, color] of cfg.extraStalls || []) stall(sx, sz, color);

  elements.push({ kind: "signpost", x: 4, z: 100 }); // 남문 밖 역참 표지 (말 대여)

  // ----- 블록 채우기: 도시별 밀도·구획 분할을 달리해 인상을 구분한다 -----
  const generatedOwners = [];
  const xBlocks = cfg.xBlocks || X_BLOCKS;
  const zBlocks = cfg.zBlocks || Z_BLOCKS;
  const cellDiv = cfg.blockCellSize || 10;
  for (const [x0, x1] of xBlocks) for (const [z0, z1] of zBlocks) {
    const cols = Math.max(1, Math.round((x1 - x0) / cellDiv));
    const rows = Math.max(1, Math.round((z1 - z0) / cellDiv));
    const cellW = (x1 - x0) / cols, cellD = (z1 - z0) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const preZone = zoneAt(x0 + (i + 0.5) * cellW, z0 + (j + 0.5) * cellD);
      const emptyRate = cfg.zoneFillEmpty?.[preZone] ?? cfg.fillEmpty ?? 0.2;
      if (rand() < emptyRate) continue; // 구역별 빈터·마당 밀도
      const cx = x0 + (i + 0.5) * cellW + (rand() - 0.5) * 0.8;
      const cz = z0 + (j + 0.5) * cellD + (rand() - 0.5) * 0.8;
      // 셀 안에 가둬 이웃 건물·경계 담장과 겹치지 않게 한다
      const w = Math.min(6.5 + rand() * 2.5, cellW - 1.6);
      const d = Math.min(5.5 + rand() * 2, cellD - 1.6);
      const h = 3 + rand() * 1.1;
      if (overlapsReserved(cx, cz, w + 1, d + 1)) continue;
      const zone = zoneAt(cx, cz), kind = zoneKind[zone], pal = palOf(zone);
      const dxEdge = Math.min(cx - x0, x1 - cx), dzEdge = Math.min(cz - z0, z1 - cz);
      const rotationY = dxEdge < dzEdge ? (cx - x0 < x1 - cx ? W : E)
        : (cz - z0 < z1 - cz ? N : 0);
      if (rand() < pal.named) {
        let sign = null, facility = null;
        for (let t = 0; t < 10 && !sign; t++) {
          let s, f;
          if (((kind === "residential" && zone !== "garden") ||
              (zone === "garden" && !cfg.pools?.garden)) && rand() < 0.7) {
            s = pick(FAMILY) + "가댁"; f = "house";
          } else {
            const pool = cfg.pools?.[zone] || cfg.pools?.[kind] ||
              (kind === "alley" ? ALLEY_KIND
              : kind === "orthodox" ? ORTHODOX_KIND : SHOP_KIND);
            const [suffix, fac] = pick(pool);
            s = pick(kind === "alley" ? cfg.alleyPrefixes : cfg.prefixes) + suffix; f = fac;
          }
          if (!usedSigns.has(s)) { sign = s; facility = f; }
        }
        if (!sign) continue;
        usedSigns.add(sign);
        elements.push({ kind: "hall", sign, facility, x: r1(cx), z: r1(cz),
          w: r1(w), d: r1(d), h: r1(h), ...(rotationY ? { rotationY } : {}), zone,
          wallColor: pick(pal.wall), roofColor: pick(pal.roof) });
        if (rand() < 0.45) generatedOwners.push({ sign, facility, x: cx, z: cz, d, rotationY, zone });
      } else {
        elements.push({ kind: "hall", x: r1(cx), z: r1(cz), w: r1(w), d: r1(d), h: r1(h),
          zone, wallColor: pick(pal.wall), roofColor: pick(pal.roof) });
      }
    }
  }
  let ownerIdx = 0;
  for (const o of generatedOwners) {
    const door = o.rotationY === E ? [1, 0] : o.rotationY === W ? [-1, 0]
      : o.rotationY === N ? [0, -1] : [0, 1];
    const along = Math.max(1.3, o.d / 2 - 1.1);
    npc(`owner${ownerIdx++}`, `${o.sign} 주인`, o.x - door[0] * along, o.z - door[1] * along,
      zoneKind[o.zone] === "alley" ? "sapa" : "commoner",
      OWNER_JOB[o.facility] || "merchant", o.zone,
      OWNER_LINE[o.facility] || "어서 오시오.", IN);
  }

  // ----- 길 (도시별 주도로 폭/색/구성 차별화) -----
  const nsAves = cfg.nsAvenues || NS_AVENUES;
  const ewAves = cfg.ewAvenues || EW_AVENUES;
  const mainAveW = cfg.mainAveW || 8;
  const subAveW = cfg.subAveW || 6;
  const ewMainW = cfg.ewMainW || 7;
  for (const x of nsAves)
    roads.push({ x, z: -1, w: x === 0 ? mainAveW : subAveW, d: 190, color: x === 0 && cfg.mainRoadColor ? cfg.mainRoadColor : cfg.roadColor });
  for (const z of ewAves)
    roads.push({ x: 0, z, w: 202, d: z === 12 ? ewMainW : subAveW, color: cfg.roadColor });
  roads.push({ x: 0, z: 101, w: 7, d: 14, color: cfg.roadColor });    // 남문 밖 역참 길
  roads.push({ x: 0, z: -101, w: 7, d: 10, color: cfg.roadColor });   // 북문 밖 길
  roads.push({ x: -106, z: 12, w: 10, d: 6, color: cfg.roadColor });  // 서문 밖 길
  roads.push({ x: 106, z: 12, w: 10, d: 6, color: cfg.roadColor });   // 동문 밖 길

  // ----- 소품 -----
  const prop = (kind, x, z, extra = {}) => props.push({ kind, x: r1(x), z: r1(z), ...extra });
  for (const z of [-84, -58, -30, -2, 26, 54, 82]) { prop("lantern", -4.6, z); prop("lantern", 4.6, z); }
  for (const z of [-58, -30, -2, 26, 54, 82]) // 골목 붉은 등 행렬
    prop("lantern", cfg.alleySide * 75.4, z, { color: 0xd94f3d });
  for (const x of [-52, -26, 26, 52]) // 관아 쪽 옅은 등 행렬
    prop("lantern", x + 3.4, -75.4, { color: 0xdfe8f0 });
  for (const [x, z] of [[-14, 6], [14, 18], [-8, 76], [8, 86], [-38, -75], [38, -75],
    [-75, 68], [75, 68], [-26, 44], [26, -16]])
    prop("tree", x, z, { color: pick(cfg.treeColors) });
  for (const z of [-58, -30, -2, 26, 54]) // 테마 거리 나무 (낙양 모란빛 / 개봉 버드나무빛)
    prop("tree", cfg.themeSide * 75.4, z, { color: pick(cfg.themeTreeColors) });
  for (const [x, z] of [[10, 88], [-10, 88], [24, 6], [-24, 18], [cfg.alleySide * 70, 6],
    [cfg.alleySide * 56, 18], [-70, -75], [70, -75]])
    prop("crate", x, z);
  for (const [x, z] of [[-18, 12], [18, 12], [cfg.alleySide * 63, 20], [0, 88]]) prop("jar", x, z);
  prop("cart", -6, 88); prop("cart", 24, 40, { rotationY: 0.6 }); prop("cart", -24, -44);
  prop("well", 12, 12); prop("well", cfg.alleySide * 63, 4); prop("well", -26, 82);
  prop("banner", -5, 92); prop("banner", 5, 92, { color: cfg.bannerColor });
  prop("banner", -10, -78, { color: cfg.bannerColor }); prop("banner", 10, -78);
  for (const p of cfg.collectibles) prop(p.kind, p.x, p.z, { tag: p.tag, label: p.label });
  for (const p of cfg.extraProps || []) prop(p.kind, p.x, p.z, p.color ? { color: p.color } : {});

  // ----- 동선 NPC: 순찰·표사·짐꾼·거지·왈패 (대로 위 웨이포인트) -----
  for (const [suffix, name, role, job, zone, line, route, speed] of cfg.routes)
    npc(suffix, name, route[0][0], route[0][1], role, job, zone, line,
      { route, speed: speed ?? 1.4 });

  // ----- 배회 NPC: 대로·광장 위에서 구역 밀도를 만든다 -----
  let wanderIdx = 0;
  for (const [zone, role, job, name, line, cx, cz, count, axis] of cfg.wander)
    for (let i = 0; i < count; i++) {
      const along = (rand() - 0.5) * 16, side = (rand() - 0.5) * 3;
      npc(`wander${wanderIdx++}`, name,
        axis === "z" ? cx + side : cx + along, axis === "z" ? cz + along : cz + side,
        role, job, zone, line, { wanderRadius: r1(3 + rand() * 3) });
    }
  for (const [suffix, name, x, z, role, job, zone, line, extra] of cfg.extras)
    npc(suffix, name, x, z, role, job, zone, line, extra || { wanderRadius: 2.5 });

  const layout = {
    id: cfg.id,
    bounds: { minX: -110, maxX: 110, minZ: -105, maxZ: 105 },
    ground: { w: 244, d: 234, color: cfg.groundColor, x: 0, z: 0 },
    zones: cfg.zones, roads, elements, props, npcs,
    travelPoint: { x: 0, z: 100 },
    exits: [{ dir: "south", x: 0, z: 103 }, { dir: "north", x: 0, z: -103 },
      { dir: "west", x: -108, z: 12 }, { dir: "east", x: 108, z: 12 }],
    spawnPoints: { start: { x: 0, z: 100 } },
    palette: cfg.palette,
  };

  // ----- 생성 검증: 건물 겹침·간판/NPC id 중복·동선/배회 지점 건물 안 -----
  const halls = elements.filter((e) => e.kind === "hall");
  const aabb = (e) => {
    const swap = e.rotationY && Math.abs(Math.sin(e.rotationY)) > 0.5;
    return { hw: (swap ? e.d : e.w) / 2, hd: (swap ? e.w : e.d) / 2 };
  };
  let overlaps = 0;
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j], A = aabb(a), B = aabb(b);
    if (Math.abs(a.x - b.x) < A.hw + B.hw - 0.2 && Math.abs(a.z - b.z) < A.hd + B.hd - 0.2) {
      overlaps++;
      console.warn(`[${cfg.id}] 건물 겹침: ${a.sign || "무명"}(${a.x},${a.z}) vs ${b.sign || "무명"}(${b.x},${b.z})`);
    }
  }
  const npcIds = new Set();
  for (const n of npcs) {
    if (npcIds.has(n.id)) console.warn(`[${cfg.id}] npc id 중복: ${n.id}`);
    npcIds.add(n.id);
    const points = n.route || ((n.wanderRadius ?? 2) > 0.6 ? [[n.x, n.z]] : []);
    for (const [px, pz] of points) {
      if (cfg.canal && Math.abs(px - cfg.canal.x) < cfg.canal.w / 2 &&
          !cfg.canal.bridges.some((bz) => Math.abs(pz - bz) < 1.5))
        console.warn(`[${cfg.id}] ${n.id} 지점(${px},${pz})이 운하 물 안 (다리 아님)`);
      for (const hld of halls) {
        const { hw, hd } = aabb(hld);
        if (Math.abs(px - hld.x) < hw && Math.abs(pz - hld.z) < hd)
          console.warn(`[${cfg.id}] ${n.id} 지점(${px},${pz})이 건물 ${hld.sign || "무명"}(${hld.x},${hld.z}) 안`);
      }
    }
  }
  const named = halls.filter((e) => e.sign).length;
  const indoor = npcs.filter((n) => (n.wanderRadius ?? 2) <= 0.6).length;
  const routed = npcs.filter((n) => n.route).length;
  const jobs = [...new Set(npcs.map((n) => n.job))].sort();
  console.log(`${cfg.id}: bounds 220x210 zones=${cfg.zones.length} ` +
    `buildings=${halls.length} named-open=${named} closed=${halls.length - named} ` +
    `stalls=${elements.filter((e) => e.kind === "stall").length} ` +
    `npcs=${npcs.length} indoor=${indoor} routes=${routed} ` +
    `props=${props.length} roads=${roads.length} overlaps=${overlaps}`);
  console.log(`  jobs(${jobs.length}): ${jobs.join(",")}`);
  return layout;
}

// ================= 낙양: 개방·모란·고도 =================
const luoyang = {
  id: "luoyang", ko: "낙양", prefix: "ly", seed: 20261228,
  groundColor: 0x8aa862, roadColor: 0xcbb98a, wallColor: 0x9a8a76,
  gateColor: 0xa03a2a, bannerColor: 0x3a5a8a, alleySide: -1, themeSide: 1,
  treeColors: [0x4e8a44, 0x5a9a4e, 0x6a9a52],
  themeTreeColors: [0xe88ab0, 0xd96a9a, 0xf0a8c0, 0x7ab86a], // 모란빛
  stallColors: [0xc26a8a, 0xd9a44e, 0xb05a3a, 0xe88ab0],
  stallSigns: ["모란화분", "수석만두", "천향차", "낙양부채", "모란당과", "용문약재",
    "기름떡", "고도서책", "옥비녀", "과일좌판", "비단우산", "붓·먹좌판"],
  prefixes: ["모란", "백마", "낙수", "고도", "신도", "명당", "용문", "동도", "이수", "하남",
    "천당", "국화", "금곡", "천향", "화청", "숭산", "옥천", "영락", "만경", "태화",
    "상춘", "자미", "백화", "낙양"],
  alleyPrefixes: ["야인", "서각", "유랑", "흑석", "적로", "암영", "파진", "야행"],
  mainAveW: 11, subAveW: 5.5, mainRoadColor: 0xd8cab0,
  zoneFillEmpty: { garden: 0.42, alley: 0.08, border: 0.14, orthodox: 0.24, residential: 0.22 },
  palette: { wall: 0xe8dcc0, roof: 0x5a5a66, leaf: 0x4e8a44, rock: 0x8a8a90 },
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -26, maxX: 26, minZ: 72, maxZ: 105,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "alley", name: "개방 골목", kind: "alley", minX: -102, maxX: -52, minZ: -44, maxZ: 95,
      desc: "개방 분타와 객당, 거지들이 모이는 골목. 하오문 연락당도 숨어 있고 관졸의 눈이 적다." },
    { id: "orthodox", name: "백마사 거리", kind: "orthodox", minX: -102, maxX: 102, minZ: -97, maxZ: -44,
      desc: "관아·백마사·서원·표국. 고도의 위엄이 남은 거리라 범죄를 저지르면 관졸이 바로 개입한다." },
    { id: "garden", name: "모란원 거리", kind: "residential", minX: 52, maxX: 102, minZ: -44, maxZ: 72,
      desc: "모란원과 화훼상, 다루가 늘어선 동쪽 거리. 모란 필 때면 천하가 모인다." },
    { id: "border", name: "모란 시전", kind: "border", minX: -52, maxX: 52, minZ: -44, maxZ: 72,
      desc: "시전·객잔·주루. 온갖 강호인이 섞이는 거리라 소문이 양쪽으로 번진다." },
    { id: "residential", name: "남쪽 골목", kind: "residential", minX: -52, maxX: 102, minZ: 72, maxZ: 95,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
  ],
  palettes: {
    orthodox: { wall: [0xe8e0cc, 0xdce4da, 0xe4d8bc, 0xd8e0d4], roof: [0x4a6a5a, 0x5a6a7a, 0x6a4a3a], named: 0.38 },
    border: { wall: [0xe8dcc0, 0xe4d0b8, 0xf0e4cc, 0xf4e0e4], roof: [0x8a4a3a, 0xa03a2a, 0xc26a8a, 0x6a5a7a], named: 0.5 },
    alley: { wall: [0x8a7a68, 0x7a6a58, 0x6a5548, 0x9a8a76], roof: [0x5a4a3a, 0x6a5548, 0x4a3a34], named: 0.36 },
    garden: { wall: [0xf4e8e4, 0xe8dcc0, 0xdce8d0, 0xf0e4cc], roof: [0xc26a8a, 0x7a4a6a, 0x5a7a4a], named: 0.28 },
    residential: { wall: [0xe8dcc0, 0xe4dcc4, 0xdccfb4], roof: [0x6a5a44, 0x5a6a4a, 0x7a6a52], named: 0.2 },
    gate: { wall: [0xdcc8a8, 0xe4d4b8], roof: [0x6a4a3a, 0x7a4a3a], named: 0.3 },
  },
  fences: [
    { axis: "z", at: -48, from: -102, to: 102, gaps: [0, -52, 52], color: 0xa03a2a,
      gateColor: 0x4a6a5a, lanternColor: 0xdfe8f0, bannerColor: 0x3a5a8a },
    { axis: "x", at: -56, from: -44, to: 95, gaps: [-16, 12, 40, 68], color: 0x7a6a52,
      gateColor: 0x6a5a3a, lanternColor: 0xf2c14e, bannerColor: 0x8a7a3a, lanternSide: -1 },
    { axis: "x", at: 56, from: -44, to: 72, gaps: [-16, 12, 40, 68], color: 0xa88a94,
      gateColor: 0xc26a8a, lanternColor: 0xf4c8d8, bannerColor: 0xc26a8a, lanternSide: 1 },
  ],
  plazas: [
    { x: 0, z: 12, w: 32, d: 18, color: 0xd4c49a },
    { x: -63, z: 12, w: 20, d: 16, color: 0xb8a888, arena: true, zone: "alley" },
    { x: 78, z: 12, w: 34, d: 44, color: 0xe4d4d0 }, // 거대 모란원 정원 광장
    { x: 0, z: 80, w: 28, d: 20, color: 0xd4c49a },
    { x: 0, z: -72, w: 40, d: 14, color: 0xd8cab0 },
  ],
  landmarks: [
    // [간판, facility, x, z, w, d, rotationY, zone, [[suffix, 이름, role, job, 대사, along?, side?]]]
    ["낙양부 관아", "office", 0, -86, 16, 8, 0, "orthodox", [
      ["officer", "관졸 두목", "martial", "officer", "낙양 관아다. 개방 골목에 수배범이 숨어 있다더군. 잡아 오면 현상금을 주지.", 3.3, 3],
      ["clerk", "관아 서리", "commoner", "clerk", "고도라 호적이 천 년치요… 서류가 산더미요.", 3.3, -4]]],
    ["백마사", "shrine", -38, -86, 11, 7, 0, "orthodox", [
      ["monk_keeper", "백마사 승려", "martial", "shrine_keeper", "아미타불. 백마사에 오신 것을 환영하오."]]],
    ["무림맹 낙양 지부", "office", 38, -86, 12, 7, 0, "orthodox", [
      ["ally_master", "무림맹 지부장", "martial", "ally_master", "무림맹 낙양 지부요. 소림이 지척이라 강호인이 많이 드나드오."]]],
    ["고도서원", "book", -63, -86, 10, 7, 0, "orthodox", [
      ["bookseller", "서원 주인", "commoner", "merchant", "낙양은 천 년 고도요. 지리지를 보면 역사가 보이오."]]],
    ["용문표국", "bureau", 63, -86, 12, 8, 0, "orthodox", [
      ["bureau_chief", "모란표국주", "martial", "bureau_chief", "표물 맡길 일 있으면 모란표국이오. 남문 역참으로 보낼 짐이 있는데…", 3.3, 2],
      ["escort1", "표사", "martial", "escort", "표행 길은 험하오. 검을 갈고 있어야지.", 1.5, -3]]],
    ["개방 낙양 분타", "house", -88, -86, 10, 7, 0, "orthodox", [
      ["beggar_elder", "개방 분타주", "beggar", "beggar", "헤헤, 개방 낙양 분타요. 천하 소문은 거지 귀가 제일 빠르지요."]]],
    ["낙양무관", "martial", 88, -86, 10, 7, 0, "orthodox", [
      ["martial_master", "무관 교관", "martial", "ally_master", "소림 제자들도 가끔 들르오. 한 수 배우겠소?"]]],
    ["낙양약방", "pharmacy", 38, -58, 9, 7, N, "orthodox", [
      ["pharmacist_n", "낙양약방 주인", "commoner", "pharmacist", "모란 뿌리는 약재로도 쓰이오. 좋은 것만 골랐소."]]],
    ["오중서점", "book", -38, -58, 9, 7, N, "orthodox", [
      ["bookseller2", "서점 주인", "commoner", "merchant", "무공 비급은 없소. 시집과 지리지는 많지요."]]],
    ["천향객잔", "inn", -15, -30, 12, 8, E, "border", [
      ["innkeeper", "모란객잔 주인", "commoner", "innkeeper", "어서 오시오. 모란 필 때면 방이 동나오. 한데 내 옥패를 기루에 맡긴 뒤로…", 3.3, 2],
      ["waiter", "점소이", "commoner", "waiter", "주문하시겠어요? 낙양 소문이라면 제가 다 압니다!", 0.5, -2.5]]],
    ["명당주루", "restaurant", 15, -30, 10, 8, W, "border", [
      ["restaurant", "낙양주루 주인", "commoner", "restaurant_host", "낙양 수석(水席)은 천하제일이오. 앉으시오."]]],
    ["수석다루", "tea", -15, -2, 10, 7, E, "border", [
      ["tea", "모란다루 주인", "commoner", "tea_host", "모란차 한 잔 하시겠소? 향이 그윽하오."]]],
    ["회춘약방", "pharmacy", 15, -2, 10, 7, W, "border", [
      ["pharmacist", "백초약방 주인", "commoner", "pharmacist", "약초가 떨어졌소. 캐다 주면 값을 치르리다."]]],
    ["동도대장간", "smithy", -15, 26, 9, 7, E, "border", [
      ["smith", "대장장이", "commoner", "smith", "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지."]]],
    ["낙수전당포", "pawn", 15, 26, 9, 7, W, "border", [
      ["pawn", "전당포 주인", "commoner", "merchant", "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다."]]],
    ["모란포목점", "cloth", -15, 54, 9, 7, E, "border", [
      ["cloth", "포목점 주인", "commoner", "merchant", "모란 무늬 비단이며 무명이며, 없는 천이 없소."]]],
    ["모란상회", "shop", 15, 54, 10, 7, W, "border", [
      ["merchant_chief", "모란상회 행수", "commoner", "merchant", "남문 역참까지 짐을 옮길 호위가 필요하오. 시전은 소란이 잦아서…"]]],
    ["금곡상회", "shop", -38, -30, 10, 7, E, "border", [
      ["grocer", "금호상회 주인", "commoner", "merchant", "잡화는 다 있소. 구경하시오."]]],
    ["풍년미곡상", "shop", 38, -30, 10, 7, W, "border", [
      ["rice", "미곡상 주인", "commoner", "merchant", "올해 쌀값이 올랐소. 미리 사 두시오."]]],
    ["개방 객당", "house", -88, -30, 10, 7, E, "alley", [
      ["beggar_host", "개방 객당지기", "beggar", "beggar", "거지들 객당이오. 소문 하나 사 가시겠소?"]]],
    ["낙수연락당", "info", -63, -30, 9, 7, W, "alley", [
      ["informant", "하오문 정보상", "sapa", "informant", "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지."]]],
    ["취화루", "gisaeng", -88, -2, 11, 8, E, "alley", [
      ["gisaeng", "기녀 모란", "commoner", "gisaeng", "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호."]]],
    ["천금방", "gambling", -63, 26, 10, 7, W, "alley", [
      ["gambling_host", "도박장 주인", "sapa", "gambling_host", "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?"]]],
    ["서문야시장", "blackmarket", -88, 26, 10, 7, E, "alley", [
      ["blackmarket", "암시장 상인", "sapa", "informant", "없는 물건은 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?"]]],
    ["낙수주막", "inn", -63, 54, 10, 7, W, "alley", [
      ["alley_innkeeper", "야광주막 주인", "commoner", "innkeeper", "밤손님 전용이오. 조용히 쉬다 가시오."]]],
    ["만독당", "pharmacy", -88, 54, 9, 7, E, "alley", [
      ["alley_pharmacist", "독초약방 주인", "sapa", "pharmacist", "독도 약도 종이 한 장 차이요. 뭘 찾으시오?"]]],
    ["모란원", "house", 88, -30, 11, 8, W, "garden", [
      ["garden_keeper", "모란원지기", "commoner", "resident", "모란은 꽃 중의 왕이오. 함부로 꺾지 마시오."]]],
    ["화훼상", "shop", 63, -30, 9, 7, E, "garden", [
      ["flower_merchant", "화훼상 주인", "commoner", "merchant", "모란 묘목이며 씨앗이며, 다 있소."]]],
    ["백모란다루", "tea", 88, -2, 10, 7, W, "garden", [
      ["garden_tea", "백모란다루 주인", "commoner", "tea_host", "모란원 보며 차 한 잔, 낙양의 풍류요."]]],
    ["낙양서점", "book", 63, 26, 9, 7, E, "garden", [
      ["garden_bookseller", "서점 주인", "commoner", "merchant", "모란 시집이 잘 팔리오."]]],
    ["백화객잔", "inn", 63, 54, 10, 7, E, "garden", [
      ["garden_innkeeper", "모란객잔 주인", "commoner", "innkeeper", "모란 구경 오셨소? 방이 있소."]]],
    ["낙양역참", "station", 17, 82, 10, 7, W, "gate", [
      ["station", "역참지기", "commoner", "station_keeper", "역참이오. 말 빌리려면 성문 밖 표지로 가시오."]]],
    ["적토마방", "station", -17, 82, 10, 7, E, "gate", [
      ["stable", "마방 주인", "commoner", "merchant", "좋은 말이 많소. 여물도 팝니다."]]],
    ["길손주막", "inn", 38, 82, 10, 7, N, "residential", [
      ["south_innkeeper", "남문주막 주인", "commoner", "innkeeper", "길손들 주막이오. 한 잔 하시겠소?"]]],
    ["왕가댁", "house", -38, 82, 8, 6, N, "residential", [
      ["resident_kim", "김씨", "commoner", "resident", "이웃집이랑 담장 때문에 다투는 중이오…"]]],
  ],
  collectibles: [
    { kind: "herb", x: 54.5, z: -30, tag: "luoyang_herb", label: "모란원 약초" },
    { kind: "herb", x: 54.5, z: 26, tag: "luoyang_herb", label: "모란원 약초" },
    { kind: "herb", x: 80.5, z: -2, tag: "luoyang_herb", label: "모란원 약초" },
    { kind: "herb", x: 80.5, z: 54, tag: "luoyang_herb", label: "모란원 약초" },
    { kind: "crate", x: -24, z: 20, tag: "luoyang_iron", label: "철광석 상자" },
    { kind: "crate", x: -24, z: 34, tag: "luoyang_iron", label: "철광석 상자" },
    { kind: "crate", x: 10, z: 72, tag: "luoyang_cargo", label: "역참 짐" },
    { kind: "crate", x: -10, z: 72, tag: "luoyang_cargo", label: "역참 짐" },
    { kind: "crate", x: 54.5, z: -72, tag: "luoyang_cargo", label: "표국 짐" },
  ],
  routes: [
    ["patrol1", "순찰 관졸", "martial", "patrol", "orthodox", "백마사 거리 순찰 중이오. 소란 피우면 바로 잡아가오.",
      [[-52, -72], [52, -72], [52, -75], [-52, -75]], 1.5],
    ["patrol2", "순찰 관졸", "martial", "patrol", "border", "모란 시전을 돌고 있소. 왈패들 조심하시오.",
      [[-52, 12], [52, 12], [52, 9], [-52, 9]], 1.5],
    ["patrol3", "순찰 관졸", "martial", "patrol", "gate", "남문 일대를 지키고 있소.",
      [[-26, 68], [26, 68], [26, 88], [-26, 88]], 1.4],
    ["ally_disciple", "무림맹 제자", "martial", "patrol", "border", "무림맹에서 시전을 살피라 보내셨소.",
      [[0, -68], [0, 64], [3, 64], [3, -68]], 1.6],
    ["escort2", "표사", "martial", "escort", "border", "표물을 역참까지 호위하는 길이오.",
      [[63, -72], [52, -72], [52, 68], [26, 68], [26, 82]], 1.6],
    ["porter1", "짐꾼", "commoner", "porter", "border", "짐이 무겁소… 역참까지만 가면 되오.",
      [[-26, -44], [0, -44], [0, 72]], 1.3],
    ["porter2", "짐꾼", "commoner", "porter", "garden", "모란 묘목을 시전까지 나르는 중이오.",
      [[78, -16], [52, -16], [26, -16]], 1.3],
    ["merchant_route", "행상인", "commoner", "merchant", "gate", "낙양 모란이 필 때면 천하가 모이오.",
      [[0, 88], [0, -44], [-26, -44], [-26, 12], [0, 12]], 1.2],
    ["beggar_route", "개방 거지", "beggar", "beggar", "alley", "헤헤, 낙양 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
      [[-78, -30], [-78, 54]], 1.2],
    ["beggar_route2", "거지", "beggar", "beggar", "border", "시전 광장이 목이 좋소… 한 푼만 주시오.",
      [[26, 40], [26, -16], [-26, -16], [-26, 40]], 1.1],
    ["sapa1", "사파 왈패", "sapa", "sapa", "alley", "여긴 우리 골목이오. 조용히 지나가시오.",
      [[-52, -16], [-52, 40]], 1.2],
    ["sapa2", "사파 왈패", "sapa", "sapa", "border", "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
      [[-12, 9], [12, 9], [12, 15], [-12, 15]], 1.3],
    ["traveler1", "여행객", "commoner", "traveler", "gate", "모란 구경 왔소. 낙양이 과연 고도요.",
      [[0, 88], [0, -68]], 1.4],
    ["kid", "아이", "commoner", "resident", "border", "모란 사 주세요!",
      [[-26, -16], [26, -16], [26, 40], [-26, 40]], 1.8],
    ["scholar", "서생", "commoner", "traveler", "orthodox", "과거 보러 가는 길이오. 백마사부터 들렀다 가오.",
      [[26, -72], [26, -16], [26, 40]], 1.1],
    ["flower_seller", "모란 행상", "commoner", "merchant", "garden", "모란 사시오, 모란! 오늘 핀 꽃이오.",
      [[78, -30], [78, 54]], 1.2],
  ],
  wander: [
    ["orthodox", "commoner", "resident", "주민", "백마사 앞은 늘 조용하오.", -26, -72, 4, "x"],
    ["orthodox", "martial", "traveler", "무림인", "소림에서 내려오는 길이오.", 26, -72, 3, "x"],
    ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -26, 40, 5, "x"],
    ["border", "commoner", "merchant", "행상인", "물건 보시오, 물건!", 26, 40, 4, "x"],
    ["alley", "beggar", "beggar", "거지", "개방 골목에서는 서로 돕고 사오.", -78, 12, 5, "z"],
    ["alley", "commoner", "resident", "주민", "밤에는 시끄럽소…", -78, 68, 3, "z"],
    ["garden", "commoner", "resident", "주민", "모란 향이 온 거리에 가득하오.", 78, 12, 5, "z"],
    ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", 52, 82, 4, "z"],
    ["gate", "commoner", "traveler", "여행객", "낙양에 막 도착했소.", 0, 88, 3, "x"],
  ],
  extras: [
    ["thief", "현상수배범 흑삼", -63, 20, "sapa", "wanted", "alley",
      "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a }],
    ["debtor", "빚쟁이 상인", -38, 12, "commoner", "merchant", "border",
      "도박장 빚이… 도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 }],
    ["elder", "동네 노인", 52, 82, "commoner", "resident", "residential",
      "고도서원에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 }],
  ],
};

// ================= 개봉: 무림맹/관아 vs 흑도 홍등가 =================
const kaifeng = {
  id: "kaifeng", ko: "개봉", prefix: "kf", seed: 20261229,
  groundColor: 0x84a45e, roadColor: 0xc4b184, wallColor: 0x8a7a68,
  gateColor: 0x8a3a2a, bannerColor: 0x3a4a6a, alleySide: 1, themeSide: -1,
  treeColors: [0x4e8a44, 0x5a9a4e, 0x3e7a44],
  themeTreeColors: [0x6ab86a, 0x5a9a5e, 0x7ac47a], // 변하 버드나무빛
  stallColors: [0xb05a3a, 0xd9a44e, 0x6a9a5a, 0x7a8ab8],
  stallSigns: ["변하잉어", "개봉만두", "청명차", "황하부채", "사탕호리병", "대량약재",
    "호병수레", "종이등", "번루서책", "은장신구", "국화꽃", "국수좌판"],
  prefixes: ["변하", "철탑", "대량", "변량", "청명", "번루", "상국", "황하", "동경", "용정",
    "포공", "주교", "오루", "금명", "개봉", "관량", "복창", "덕승", "광화", "인화",
    "만승", "흥국", "만복", "통제"],
  alleyPrefixes: ["홍수", "연화", "철혈", "만화", "취홍", "야화", "흑사", "단혼"],
  mainAveW: 9, subAveW: 5, ewMainW: 8, blockCellSize: 8.5,
  zoneFillEmpty: { alley: 0.05, border: 0.08, orthodox: 0.18, residential_west: 0.28, residential: 0.18 },
  palette: { wall: 0xe4d4b8, roof: 0x4a4a55, leaf: 0x4e8a44, rock: 0x8a8a90 },
  canal: { x: -65, w: 9, bridges: EW_AVENUES, boats: [-58, -2, 26, 54] },
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -26, maxX: 26, minZ: 72, maxZ: 105,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "alley", name: "홍등가", kind: "alley", minX: 52, maxX: 102, minZ: -97, maxZ: 95,
      desc: "기루·도박장·암시장·하오문. 붉은 등이 줄지어 있고 관졸의 눈이 적다." },
    { id: "orthodox", name: "관아 거리", kind: "orthodox", minX: -102, maxX: 52, minZ: -97, maxZ: -44,
      desc: "관아·무림맹·표국·서원. 범죄를 저지르면 관졸과 무림맹 사람이 바로 개입한다." },
    { id: "border", name: "시전 거리", kind: "border", minX: -52, maxX: 52, minZ: -44, maxZ: 72,
      desc: "시전·객잔·주루. 번화한 시전과 뒷골목이 맞붙어 소문이 양쪽으로 번진다." },
    { id: "residential_west", name: "서쪽 골목", kind: "residential", minX: -102, maxX: -52, minZ: -44, maxZ: 72,
      desc: "변하 창고와 민가. 짐꾼들이 오가는 조용한 서쪽 골목." },
    { id: "residential", name: "남쪽 골목", kind: "residential", minX: -102, maxX: 52, minZ: 72, maxZ: 95,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
  ],
  palettes: {
    orthodox: { wall: [0xe8e0cc, 0xdce4da, 0xe4d8bc, 0xd8e0d4], roof: [0x3e5a4a, 0x4a6a5a, 0x5a6a7a], named: 0.38 },
    border: { wall: [0xe8dcc0, 0xe4d0b8, 0xd8e4d4, 0xf0e4cc], roof: [0x8a4a3a, 0x4a7a5a, 0xa03a2a, 0x6a5a7a], named: 0.5 },
    alley: { wall: [0x6a4a52, 0x5e4a52, 0x655040, 0x8a7a68], roof: [0x3d2f3a, 0x8a2a3a, 0x2f2a3a], named: 0.38 },
    residential_west: { wall: [0xdcc8a8, 0xe8dcc0, 0xcbb894], roof: [0x5a4632, 0x6a5a44, 0x5a6a4a], named: 0.22 },
    residential: { wall: [0xe8dcc0, 0xe4dcc4, 0xdccfb4], roof: [0x6a5a44, 0x5a6a4a, 0x7a6a52], named: 0.2 },
    gate: { wall: [0xdcc8a8, 0xe4d4b8], roof: [0x6a4a3a, 0x7a4a3a], named: 0.3 },
  },
  fences: [
    { axis: "z", at: -48, from: -102, to: 52, gaps: [-78, -52, -26, 0, 26, 52], color: 0x9aa48a,
      gateColor: 0x4a6a5a, lanternColor: 0xdfe8f0, bannerColor: 0x3a5a8a },
    { axis: "x", at: 56, from: -97, to: 95, gaps: EW_AVENUES, color: 0x6a5548,
      gateColor: 0x8a2a3a, lanternColor: 0xd94f3d, bannerColor: 0x8a2a3a, lanternSide: 1 },
  ],
  plazas: [
    { x: 0, z: 12, w: 46, d: 30, color: 0xd4be92 }, // 청명상하도 대시전 광장
    { x: 78, z: 12, w: 18, d: 48, color: 0x7c5a5a }, // 길게 뻗은 홍등가 야시장 거리
    { x: 0, z: 80, w: 28, d: 20, color: 0xd4c49a },
    { x: -26, z: -72, w: 44, d: 16, color: 0xd4c49a, arena: true, zone: "orthodox" },
  ],
  landmarks: [
    ["개봉부 관아", "office", 0, -86, 16, 8, 0, "orthodox", [
      ["officer", "관졸 두목", "martial", "officer", "개봉 관아다. 홍등가에 수배범이 숨어 있다더군. 잡아 오면 현상금을 주지.", 3.3, 3],
      ["clerk", "관아 서리", "commoner", "clerk", "호적이며 세금이며, 서류가 산더미요…", 3.3, -4]]],
    ["무림맹 개봉 지부", "office", -38, -86, 13, 7, 0, "orthodox", [
      ["ally_master", "무림맹 지부장", "martial", "ally_master", "무림맹 개봉 지부요. 관아 거리에서는 질서를 지키시오."]]],
    ["황하표국", "bureau", 38, -86, 12, 8, 0, "orthodox", [
      ["bureau_chief", "철탑표국주", "martial", "bureau_chief", "표물 맡길 일 있으면 철탑표국이오. 항주까지 표행이 잦소.", 3.3, 2],
      ["escort1", "표사", "martial", "escort", "표행 길은 험하오. 검을 갈고 있어야지.", 1.5, -3]]],
    ["개봉서원", "book", -63, -86, 10, 7, 0, "orthodox", [
      ["bookseller", "서원 주인", "commoner", "merchant", "개봉은 옛 도읍이오. 지리지를 보면 역사가 보이오."]]],
    ["무림맹 계율당", "office", -88, -86, 11, 7, 0, "orthodox", [
      ["ally_elder", "계율당 장로", "martial", "ally_master", "시전 광장에서 왈패가 소란을 피운다오. 정파의 이름으로 제압해 주겠소?"]]],
    ["홍수루", "gisaeng", 63, -86, 12, 8, 0, "alley", [
      ["gisaeng", "기녀 홍련", "commoner", "gisaeng", "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호."]]],
    ["흑도 객당", "house", 88, -86, 10, 7, 0, "alley", [
      ["heukdo_boss", "흑도 두목", "sapa", "informant", "홍등가 일은 내가 다 아오. 소문 값은 비싸오."]]],
    ["개봉약방", "pharmacy", 38, -58, 9, 7, N, "orthodox", [
      ["pharmacist_n", "개봉약방 주인", "commoner", "pharmacist", "약재는 신선한 것만 쓰오."]]],
    ["개봉무관", "martial", -38, -58, 11, 7, N, "orthodox", [
      ["martial_master", "무관 교관", "martial", "ally_master", "수련생을 받고 있소. 한 수 배우겠소?"]]],
    ["변량도박장", "gambling", 63, -58, 11, 8, N, "alley", [
      ["gambling_host", "흑호도박장 주인", "sapa", "gambling_host", "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?"]]],
    ["철탑야시장", "blackmarket", 88, -58, 10, 7, N, "alley", [
      ["blackmarket", "암시장 상인", "sapa", "informant", "없는 물건은 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?"]]],
    ["번루객잔", "inn", -15, -30, 12, 8, E, "border", [
      ["innkeeper", "개봉객잔 주인", "commoner", "innkeeper", "어서 오시오. 시전은 번화하고 뒷골목은 조심하시오. 한데 내 옥패를 기루에 맡긴 뒤로…", 3.3, 2],
      ["waiter", "점소이", "commoner", "waiter", "주문하시겠어요? 개봉 소문이라면 제가 다 압니다!", 0.5, -2.5]]],
    ["청명주루", "restaurant", 15, -30, 10, 8, W, "border", [
      ["restaurant", "변하주루 주인", "commoner", "restaurant_host", "변하 물고기 요리는 개봉 제일이오."]]],
    ["대량다루", "tea", -15, -2, 10, 7, E, "border", [
      ["tea", "청풍다루 주인", "commoner", "tea_host", "차 한 잔 하시겠소?"]]],
    ["회춘약방", "pharmacy", 15, -2, 10, 7, W, "border", [
      ["pharmacist", "백초약방 주인", "commoner", "pharmacist", "약초가 떨어졌소. 캐다 주면 값을 치르리다."]]],
    ["변량대장간", "smithy", -15, 26, 9, 7, E, "border", [
      ["smith", "대장장이", "commoner", "smith", "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지."]]],
    ["개봉전당포", "pawn", 15, 26, 9, 7, W, "border", [
      ["pawn", "전당포 주인", "commoner", "merchant", "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다."]]],
    ["개봉포목점", "cloth", -15, 54, 9, 7, E, "border", [
      ["cloth", "포목점 주인", "commoner", "merchant", "비단이며 무명이며, 없는 천이 없소."]]],
    ["개봉상회", "shop", 15, 54, 10, 7, W, "border", [
      ["merchant_chief", "개봉상회 행수", "commoner", "merchant", "남문 역참까지 짐을 옮길 호위가 필요하오. 시전은 소란이 잦아서…"]]],
    ["만물잡화상", "shop", -38, -30, 9, 7, E, "border", [
      ["grocer", "잡화상 주인", "commoner", "merchant", "잡화는 다 있소. 구경하시오."]]],
    ["풍년미곡상", "shop", 38, -30, 10, 7, W, "border", [
      ["rice", "미곡상 주인", "commoner", "merchant", "올해 쌀값이 올랐소. 미리 사 두시오."]]],
    ["흑련기루", "gisaeng", 88, -30, 11, 8, W, "alley", [
      ["gisaeng2", "기녀 흑련", "commoner", "gisaeng", "호호, 처음 오셨나요? 홍등가 밤은 길어요."]]],
    ["어화연락당", "info", 63, -30, 9, 7, E, "alley", [
      ["informant", "하오문 정보상", "sapa", "informant", "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지."]]],
    ["번루주막", "inn", 88, -2, 10, 7, W, "alley", [
      ["alley_innkeeper", "야광주막 주인", "commoner", "innkeeper", "밤손님 전용이오. 조용히 쉬다 가시오."]]],
    ["개봉독초방", "pharmacy", 63, 26, 9, 7, E, "alley", [
      ["alley_pharmacist", "독초약방 주인", "sapa", "pharmacist", "독도 약도 종이 한 장 차이요. 뭘 찾으시오?"]]],
    ["흑도전당포", "pawn", 88, 26, 9, 7, W, "alley", [
      ["alley_pawn", "흑도전당포 주인", "sapa", "merchant", "출처는 묻지 않소. 맡기시겠소?"]]],
    ["개봉도박장", "gambling", 88, 54, 10, 7, W, "alley", [
      ["gambling_host2", "도박장 주인", "sapa", "gambling_host", "한 판만 더 하면 딸 수 있소. 앉으시오."]]],
    ["변하창고", "warehouse", -88, -30, 11, 8, E, "residential_west", [
      ["warehouse", "변하창고지기", "commoner", "merchant", "곡물이며 비단이며, 변하로 들어온 짐이 다 여기 있소."]]],
    ["곡물창고", "warehouse", -63, -2, 10, 7, W, "residential_west", [
      ["warehouse_porter", "창고 짐꾼", "commoner", "porter", "창고 짐 두 개만 시전까지 실어다 주면 값을 치르리다."]]],
    ["서쪽주막", "inn", -88, 26, 10, 7, E, "residential_west", [
      ["west_innkeeper", "서쪽주막 주인", "commoner", "innkeeper", "뱃사람들 주점이오. 한 잔 하시겠소?"]]],
    ["진가댁", "house", -63, 26, 8, 6, W, "residential_west", [
      ["resident_kim", "김씨", "commoner", "resident", "이웃집이랑 담장 때문에 다투는 중이오…"]]],
    ["우물가 학당", "book", -88, 54, 10, 7, E, "residential_west", [
      ["west_bookseller", "학당 선생", "commoner", "merchant", "아이들 글 가르치는 학당이오."]]],
    ["낙양역참", "station", 17, 82, 10, 7, W, "gate", [
      ["station", "역참지기", "commoner", "station_keeper", "역참이오. 말 빌리려면 성문 밖 표지로 가시오."]]],
    ["적토마방", "station", -17, 82, 10, 7, E, "gate", [
      ["stable", "마방 주인", "commoner", "merchant", "좋은 말이 많소. 여물도 팝니다."]]],
    ["길손주막", "inn", 38, 82, 10, 7, N, "residential", [
      ["south_innkeeper", "남문주막 주인", "commoner", "innkeeper", "길손들 주막이오. 한 잔 하시겠소?"]]],
    ["박씨네", "house", -38, 82, 8, 6, N, "residential", [
      ["resident_park", "박씨", "commoner", "resident", "서쪽 골목은 조용해서 살기 좋소."]]],
  ],
  collectibles: [
    { kind: "herb", x: -54.5, z: -30, tag: "kaifeng_herb", label: "변하 약초" },
    { kind: "herb", x: -54.5, z: 26, tag: "kaifeng_herb", label: "변하 약초" },
    { kind: "herb", x: -80.5, z: -2, tag: "kaifeng_herb", label: "변하 약초" },
    { kind: "herb", x: -80.5, z: 54, tag: "kaifeng_herb", label: "변하 약초" },
    { kind: "crate", x: -24, z: 20, tag: "kaifeng_iron", label: "철광석 상자" },
    { kind: "crate", x: -24, z: 34, tag: "kaifeng_iron", label: "철광석 상자" },
    { kind: "crate", x: -80.5, z: -44, tag: "kaifeng_cargo", label: "창고 짐" },
    { kind: "crate", x: -54.5, z: 12, tag: "kaifeng_cargo", label: "창고 짐" },
    { kind: "crate", x: 10, z: 72, tag: "kaifeng_cargo", label: "역참 짐" },
  ],
  routes: [
    ["patrol1", "순찰 관졸", "martial", "patrol", "orthodox", "관아 거리 순찰 중이오. 소란 피우면 바로 잡아가오.",
      [[-52, -72], [26, -72], [26, -75], [-52, -75]], 1.5],
    ["patrol2", "순찰 관졸", "martial", "patrol", "border", "시전 거리를 돌고 있소. 왈패들 조심하시오.",
      [[-52, 12], [52, 12], [52, 9], [-52, 9]], 1.5],
    ["patrol3", "순찰 관졸", "martial", "patrol", "gate", "남문 일대를 지키고 있소.",
      [[-26, 68], [26, 68], [26, 88], [-26, 88]], 1.4],
    ["ally_disciple", "무림맹 제자", "martial", "patrol", "border", "무림맹에서 시전 거리를 살피라 보내셨소.",
      [[0, -68], [0, 64], [3, 64], [3, -68]], 1.6],
    ["escort2", "표사", "martial", "escort", "border", "표물을 역참까지 호위하는 길이오.",
      [[38, -72], [26, -72], [26, 68], [26, 82]], 1.6],
    ["porter1", "짐꾼", "commoner", "porter", "residential_west", "창고에서 시전까지 짐을 나르는 중이오.",
      [[-78, -16], [-52, -16], [-26, -16]], 1.3],
    ["porter2", "짐꾼", "commoner", "porter", "border", "짐이 무겁소… 역참까지만 가면 되오.",
      [[-26, -44], [0, -44], [0, 72]], 1.3],
    ["merchant_route", "행상인", "commoner", "merchant", "gate", "개봉 시전은 물건이 좋아서 멀리서도 온다오.",
      [[0, 88], [0, -44], [-26, -44], [-26, 12], [0, 12]], 1.2],
    ["beggar_route", "개방 거지", "beggar", "beggar", "border", "헤헤, 개봉 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
      [[26, 40], [26, -16], [-26, -16], [-26, 40]], 1.2],
    ["sapa1", "사파 왈패", "sapa", "sapa", "alley", "여긴 우리 구역이오. 조용히 지나가시오.",
      [[78, -44], [78, 54]], 1.2],
    ["sapa2", "사파 왈패", "sapa", "sapa", "border", "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
      [[-12, 9], [12, 9], [12, 15], [-12, 15]], 1.3],
    ["traveler1", "여행객", "commoner", "traveler", "gate", "개봉 구경 왔소. 시전이 과연 번화하오.",
      [[0, 88], [0, -68]], 1.4],
    ["kid", "아이", "commoner", "resident", "border", "당과 사 주세요!",
      [[-26, -16], [26, -16], [26, 40], [-26, 40]], 1.8],
    ["scholar", "서생", "commoner", "traveler", "orthodox", "과거 보러 가는 길이오. 청풍다루 차가 좋다더군.",
      [[-26, -72], [-26, -16], [-26, 40]], 1.1],
    ["boatman_route", "변하 뱃사공", "commoner", "boatman", "residential_west", "변하 배는 내가 맡소. 창고 짐 두 개만 실어다 주면 값을 치르리다.",
      [[-78, 40], [-78, -44]], 1.1],
  ],
  wander: [
    ["orthodox", "commoner", "resident", "주민", "관아 앞은 늘 조용하오.", -26, -72, 4, "x"],
    ["orthodox", "martial", "traveler", "무림인", "무림맹 지부에 볼일이 있소.", 26, -72, 3, "x"],
    ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -26, 40, 5, "x"],
    ["border", "commoner", "merchant", "행상인", "물건 보시오, 물건!", 26, 40, 4, "x"],
    ["alley", "sapa", "sapa", "사파 왈패", "홍등가 밤은 길소.", 78, 12, 5, "z"],
    ["alley", "commoner", "resident", "주민", "밤에는 시끄럽소…", 78, 68, 3, "z"],
    ["residential_west", "commoner", "porter", "짐꾼", "짐이 끝이 없소.", -78, 12, 4, "z"],
    ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", -52, 82, 4, "z"],
    ["gate", "commoner", "traveler", "여행객", "개봉에 막 도착했소.", 0, 88, 3, "x"],
  ],
  extras: [
    ["thief", "현상수배범 흑삼", 63, 20, "sapa", "wanted", "alley",
      "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a }],
    ["debtor", "빚쟁이 상인", 38, 12, "commoner", "merchant", "border",
      "도박장 빚이… 흑호도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 }],
    ["elder", "동네 노인", -52, 82, "commoner", "resident", "residential",
      "개봉서원에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 }],
  ],
};

// ================= 서안: 옛 장안, 서역 길목의 관아·표국·상단 =================
const xian = {
  id: "xian", ko: "서안", prefix: "xa", seed: 20261230,
  groundColor: 0x9aa05e, roadColor: 0xcbb98a, wallColor: 0xa08a6a,
  gateColor: 0x9a3a2a, bannerColor: 0x8a6a2a, alleySide: -1, themeSide: 1,
  treeColors: [0x5a8a44, 0x6a9a4e, 0x7a9a52],
  themeTreeColors: [0xc24a3a, 0xd96a4a, 0x7ab86a], // 동시 석류빛
  stallColors: [0xc26a3a, 0xd9a44e, 0x8a5a7a, 0xb05a3a],
  stallSigns: ["향신료노점", "건포도노점", "양탄자노점", "만두노점", "차노점",
    "부채노점", "약재노점", "증병노점", "서책노점", "장신구노점", "석류노점", "우산노점"],
  prefixes: ["장안", "관중", "주작", "대안", "위수", "청운", "월하", "청풍", "백련",
    "금호", "옥수", "남산", "북문", "동문", "태평", "영풍", "한림", "송림",
    "죽림", "매화", "청수", "금강", "옥련", "풍월"],
  alleyPrefixes: ["호월", "서역", "흑호", "야광", "홍련", "취선", "월하", "금호"],
  palette: { wall: 0xe8d8b8, roof: 0x5a5a66, leaf: 0x5a8a44, rock: 0x9a8a76 },
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -26, maxX: 26, minZ: 72, maxZ: 105,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "alley", name: "서시 뒷골목", kind: "alley", minX: -102, maxX: -52, minZ: -97, maxZ: 95,
      desc: "서문 안쪽 서시와 뒷골목. 서역 상단과 낙타 마방, 암시장·하오문이 섞여 있고 관졸의 눈이 적다." },
    { id: "orthodox", name: "관아 거리", kind: "orthodox", minX: -52, maxX: 102, minZ: -97, maxZ: -44,
      desc: "관아·서원·표국·대안탑. 옛 장안의 위엄이 남은 거리라 범죄를 저지르면 관졸이 바로 개입한다." },
    { id: "border", name: "주작대로 시전", kind: "border", minX: -52, maxX: 52, minZ: -44, maxZ: 72,
      desc: "시전·객잔·주루. 동서로 오가는 강호인과 상인이 섞이는 거리라 소문이 양쪽으로 번진다." },
    { id: "east_market", name: "동시 거리", kind: "market", minX: 52, maxX: 102, minZ: -44, maxZ: 72,
      desc: "비단·포목·서점·다루가 늘어선 동쪽 시장 거리. 석류나무 그늘이 짙다." },
    { id: "residential", name: "남쪽 골목", kind: "residential", minX: -52, maxX: 102, minZ: 72, maxZ: 95,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
  ],
  palettes: {
    orthodox: { wall: [0xe8e0cc, 0xdce0d8, 0xe4d8bc, 0xd8dcd4], roof: [0x4a5a6a, 0x5a6a5a, 0x6a4a3a], named: 0.34 },
    border: { wall: [0xe8dcc0, 0xe4d0b8, 0xf0e4cc, 0xe8d8b8], roof: [0x8a4a3a, 0xa03a2a, 0xb05a3a, 0x6a5a44], named: 0.45 },
    alley: { wall: [0x9a8266, 0x8a7256, 0x7a6248, 0xa89276], roof: [0x5a4632, 0x8a2a3a, 0x4a3a34], named: 0.34 },
    east_market: { wall: [0xf0e4d4, 0xe8dcc0, 0xdce8d0, 0xf4e0e4], roof: [0xb05a7a, 0x7a4a6a, 0x5a7a4a], named: 0.3 },
    residential: { wall: [0xe8dcc0, 0xe4dcc4, 0xdccfb4], roof: [0x6a5a44, 0x5a6a4a, 0x7a6a52], named: 0.2 },
    gate: { wall: [0xdcc8a8, 0xe4d4b8], roof: [0x6a4a3a, 0x7a4a3a], named: 0.3 },
  },
  fences: [
    { axis: "z", at: -48, from: -52, to: 102, gaps: [-52, -26, 0, 26, 52, 78], color: 0x9aa48a,
      gateColor: 0x4a5a6a, lanternColor: 0xdfe8f0, bannerColor: 0x3a5a8a },
    { axis: "x", at: -56, from: -97, to: 95, gaps: EW_AVENUES, color: 0x7a6248,
      gateColor: 0x8a2a3a, lanternColor: 0xd94f3d, bannerColor: 0x8a2a3a, lanternSide: -1 },
    { axis: "x", at: 56, from: -44, to: 72, gaps: [-16, 12, 40, 68], color: 0xa88a94,
      gateColor: 0xb05a7a, lanternColor: 0xf2d8a0, bannerColor: 0xb05a7a, lanternSide: 1 },
  ],
  plazas: [
    { x: 0, z: 12, w: 26, d: 24, color: 0xd9c7a2 },
    { x: -78, z: 12, w: 30, d: 30, color: 0xbca886, arena: true, zone: "alley" }, // 서시 대상단 광장
    { x: 78, z: 12, w: 30, d: 30, color: 0xd8c6a0 }, // 동시 대칭 방리 광장
    { x: 0, z: 80, w: 34, d: 22, color: 0xd4c49a },
    { x: 0, z: -72, w: 42, d: 14, color: 0xd4c49a },
  ],
  landmarks: [
    ["장안부 관아", "office", 0, -86, 16, 8, 0, "orthodox", [
      ["officer", "관졸 두목", "martial", "officer", "서안 관아다. 서시 뒷골목에 수배범이 숨어 있다더군. 잡아 오면 현상금을 주지.", 3.3, 3],
      ["clerk", "관아 서리", "commoner", "clerk", "옛 장안이라 호적이 산더미요… 서역 상인 명부까지 있소.", 3.3, -4]]],
    ["장안서원", "book", -38, -86, 10, 7, 0, "orthodox", [
      ["bookseller", "서원 주인", "commoner", "merchant", "장안은 천 년 도읍이오. 지리지를 보면 서역 가는 길이 보이오."]]],
    ["관중표국", "bureau", 38, -86, 12, 8, 0, "orthodox", [
      ["bureau_chief", "관중표국주", "martial", "bureau_chief", "표물 맡길 일 있으면 관중표국이오. 곤륜 쪽 표행은 험하니 호위가 필요하오.", 3.3, 2],
      ["escort1", "표사", "martial", "escort", "표행 길은 험하오. 검을 갈고 있어야지.", 1.5, -3]]],
    ["대안탑", "shrine", 63, -86, 11, 8, 0, "orthodox", [
      ["monk_keeper", "대안탑 승려", "martial", "shrine_keeper", "아미타불. 서역에서 온 경전이 이 탑에 있소."]]],
    ["서안무관", "martial", 88, -86, 10, 7, 0, "orthodox", [
      ["martial_master", "무관 교관", "martial", "ally_master", "화산 제자들도 하산하면 들르오. 한 수 배우겠소?"]]],
    ["화산파 연락당", "info", -38, -58, 9, 7, N, "orthodox", [
      ["huashan_contact", "화산파 연락책", "martial", "ally_master", "화산에서 내려온 제자들이 머무는 곳이오. 시전 소란을 제압해 주겠소?"]]],
    ["서안약방", "pharmacy", 38, -58, 9, 7, N, "orthodox", [
      ["pharmacist_n", "서안약방 주인", "commoner", "pharmacist", "서역 약재도 들어오오. 좋은 것만 골랐소."]]],
    ["호월기루", "gisaeng", -88, -86, 11, 8, E, "alley", [
      ["gisaeng", "기녀 호월", "commoner", "gisaeng", "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호."]]],
    ["오진연락당", "info", -63, -86, 9, 7, W, "alley", [
      ["informant_n", "하오문 정보상", "sapa", "informant", "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지."]]],
    ["서시만물상", "blackmarket", -88, -58, 10, 7, E, "alley", [
      ["blackmarket", "암시장 상인", "sapa", "informant", "서역 물건도, 출처 모를 물건도 있소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?"]]],
    ["서역물산상회", "shop", -63, -58, 10, 7, W, "alley", [
      ["west_merchant", "서역 상인", "commoner", "merchant", "서역 물건도, 중원 물건도 다 있소. 향신료 구경하시오."]]],
    ["서시 객당", "house", -88, -30, 10, 7, E, "alley", [
      ["alley_host", "서시 객당지기", "sapa", "informant", "서시 일은 내가 다 아오. 소문 값은 비싸오."]]],
    ["서시도박장", "gambling", -63, -30, 10, 7, W, "alley", [
      ["gambling_host", "서시도박장 주인", "sapa", "gambling_host", "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?"]]],
    // 서안 고유 시설: 서역상단 회관 (facility caravan). 서문 안쪽에 상단주·통역이 상주해
    // 표국 의뢰(bureau_chief)와 정보전(informant) 수주 경로가 한 건물에서 열린다.
    ["서역상단 회관", "caravan", -88, -2, 13, 8, E, "alley", [
      ["caravan_chief", "서역 상단주", "commoner", "bureau_chief", "서역으로 가는 짐이면 맡기시오. 곤륜 너머 길은 우리가 제일 잘 아오. 호위도 구하고 있소.", 3.3, 3],
      ["interpreter", "상단 통역", "commoner", "informant", "서역 말도, 강호 소문도 통역해 드리리다. 값은 소문으로 받소.", 3.3, -3]]],
    ["서역독초방", "pharmacy", -88, 26, 9, 7, E, "alley", [
      ["alley_pharmacist", "독초약방 주인", "sapa", "pharmacist", "독도 약도 종이 한 장 차이요. 서역 독초도 있소."]]],
    ["낙타 마방", "station", -63, 26, 10, 7, W, "alley", [
      ["camel_keeper", "낙타 마방 주인", "commoner", "station_keeper", "낙타는 서역 길에 강하오. 말 빌리려면 남문 밖 표지로 가시오."]]],
    ["낙수주막", "inn", -63, 54, 10, 7, W, "alley", [
      ["alley_innkeeper", "야광주막 주인", "commoner", "innkeeper", "밤손님 전용이오. 상단 사람들 주점이오."]]],
    ["서시전당포", "pawn", -88, 54, 9, 7, E, "alley", [
      ["alley_pawn", "서시전당포 주인", "sapa", "merchant", "서역 보석도 맡소. 출처는 묻지 않소."]]],
    ["장안객잔", "inn", -15, -30, 12, 8, E, "border", [
      ["innkeeper", "장안객잔 주인", "commoner", "innkeeper", "어서 오시오. 서역 가는 길손이 많이 묵소. 한데 내 옥패를 기루에 맡긴 뒤로…", 3.3, 2],
      ["waiter", "점소이", "commoner", "waiter", "주문하시겠어요? 서안 소문이라면 제가 다 압니다!", 0.5, -2.5]]],
    ["주작주루", "restaurant", 15, -30, 10, 8, W, "border", [
      ["restaurant", "주작주루 주인", "commoner", "restaurant_host", "관중 음식은 면이 제일이오. 앉으시오."]]],
    ["관중다루", "tea", -15, -2, 10, 7, E, "border", [
      ["tea", "관중다루 주인", "commoner", "tea_host", "차 한 잔 하시겠소? 서역 차도 있소."]]],
    ["회춘약방", "pharmacy", 15, -2, 10, 7, W, "border", [
      ["pharmacist", "백초약방 주인", "commoner", "pharmacist", "약초가 떨어졌소. 캐다 주면 값을 치르리다."]]],
    ["장안대장간", "smithy", -15, 26, 9, 7, E, "border", [
      ["smith", "대장장이", "commoner", "smith", "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지."]]],
    ["장안전당포", "pawn", 15, 26, 9, 7, W, "border", [
      ["pawn", "전당포 주인", "commoner", "merchant", "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다."]]],
    ["장안포목점", "cloth", -15, 54, 9, 7, E, "border", [
      ["cloth", "포목점 주인", "commoner", "merchant", "비단이며 무명이며, 없는 천이 없소."]]],
    ["장안상회", "shop", 15, 54, 10, 7, W, "border", [
      ["merchant_chief", "장안상회 행수", "commoner", "merchant", "남문 역참까지 짐을 옮길 호위가 필요하오. 시전은 소란이 잦아서…"]]],
    ["만물잡화상", "shop", -38, -30, 9, 7, E, "border", [
      ["grocer", "잡화상 주인", "commoner", "merchant", "잡화는 다 있소. 구경하시오."]]],
    ["풍년미곡상", "shop", 38, -30, 10, 7, W, "border", [
      ["rice", "미곡상 주인", "commoner", "merchant", "관중 쌀은 풍년이오. 미리 사 두시오."]]],
    ["동시비단상", "silk", 63, -30, 9, 7, E, "east_market", [
      ["silk_merchant", "동시비단상 주인", "commoner", "merchant", "서역으로 가는 비단은 동시에서 나소. 만져 보시오."]]],
    ["동시다루", "tea", 88, -30, 10, 7, W, "east_market", [
      ["east_tea", "동시다루 주인", "commoner", "tea_host", "석류나무 그늘에서 차 한 잔, 서안의 풍류요."]]],
    ["동시서점", "book", 63, -2, 9, 7, E, "east_market", [
      ["east_bookseller", "동시서점 주인", "commoner", "merchant", "서역 여행기가 잘 팔리오."]]],
    ["동시포목점", "cloth", 88, -2, 9, 7, W, "east_market", [
      ["east_cloth", "동시포목점 주인", "commoner", "merchant", "천 구경하시오."]]],
    ["동시객잔", "inn", 63, 26, 10, 7, E, "east_market", [
      ["east_innkeeper", "동시객잔 주인", "commoner", "innkeeper", "동시 구경 오셨소? 방이 있소."]]],
    ["석류상회", "shop", 88, 26, 10, 7, W, "east_market", [
      ["pomegranate", "석류상회 주인", "commoner", "merchant", "석류며 건과일이며, 다 있소."]]],
    ["동시주루", "restaurant", 63, 54, 10, 7, E, "east_market", [
      ["east_restaurant", "동시주루 주인", "commoner", "restaurant_host", "맛은 보장하오. 앉으시오."]]],
    ["낙양역참", "station", 17, 82, 10, 7, W, "gate", [
      ["station", "역참지기", "commoner", "station_keeper", "역참이오. 말 빌리려면 성문 밖 표지로 가시오."]]],
    ["적토마방", "station", -17, 82, 10, 7, E, "gate", [
      ["stable", "마방 주인", "commoner", "merchant", "좋은 말이 많소. 여물도 팝니다."]]],
    ["길손주막", "inn", 38, 82, 10, 7, N, "residential", [
      ["south_innkeeper", "남문주막 주인", "commoner", "innkeeper", "길손들 주막이오. 한 잔 하시겠소?"]]],
    ["왕가댁", "house", -38, 82, 8, 6, N, "residential", [
      ["resident_kim", "김씨", "commoner", "resident", "이웃집이랑 담장 때문에 다투는 중이오…"]]],
  ],
  collectibles: [
    { kind: "herb", x: 54.5, z: -30, tag: "xian_herb", label: "동시 약초" },
    { kind: "herb", x: 54.5, z: 26, tag: "xian_herb", label: "동시 약초" },
    { kind: "herb", x: 80.5, z: -2, tag: "xian_herb", label: "동시 약초" },
    { kind: "herb", x: 80.5, z: 54, tag: "xian_herb", label: "동시 약초" },
    { kind: "crate", x: -24, z: 20, tag: "xian_iron", label: "철광석 상자" },
    { kind: "crate", x: -24, z: 34, tag: "xian_iron", label: "철광석 상자" },
    { kind: "crate", x: -80.5, z: 12, tag: "xian_cargo", label: "상단 짐" },
    { kind: "crate", x: -54.5, z: 12, tag: "xian_cargo", label: "상단 짐" },
    { kind: "crate", x: 10, z: 72, tag: "xian_cargo", label: "역참 짐" },
  ],
  routes: [
    ["patrol1", "순찰 관졸", "martial", "patrol", "orthodox", "관아 거리 순찰 중이오. 소란 피우면 바로 잡아가오.",
      [[-26, -72], [52, -72], [52, -75], [-26, -75]], 1.5],
    ["patrol2", "순찰 관졸", "martial", "patrol", "border", "주작대로 시전을 돌고 있소. 왈패들 조심하시오.",
      [[-52, 12], [52, 12], [52, 9], [-52, 9]], 1.5],
    ["patrol3", "순찰 관졸", "martial", "patrol", "gate", "남문 일대를 지키고 있소.",
      [[-26, 68], [26, 68], [26, 88], [-26, 88]], 1.4],
    ["huashan_disciple", "화산파 제자", "martial", "patrol", "border", "화산에서 내려와 시전을 살피는 중이오.",
      [[0, -68], [0, 64], [3, 64], [3, -68]], 1.6],
    ["escort2", "표사", "martial", "escort", "border", "표물을 역참까지 호위하는 길이오.",
      [[38, -72], [26, -72], [26, 68], [26, 82]], 1.6],
    ["caravan_escort", "상단 호위", "martial", "escort", "alley", "서역 상단 짐을 서문까지 호위하는 길이오.",
      [[-78, 12], [-52, 12], [-26, 12], [-26, 68], [0, 82]], 1.5],
    ["porter1", "짐꾼", "commoner", "porter", "alley", "상단 짐을 시전까지 나르는 중이오.",
      [[-78, -16], [-52, -16], [-26, -16]], 1.3],
    ["porter2", "짐꾼", "commoner", "porter", "border", "짐이 무겁소… 역참까지만 가면 되오.",
      [[-26, -44], [0, -44], [0, 72]], 1.3],
    ["merchant_route", "행상인", "commoner", "merchant", "gate", "서안은 서역 물건이 모이는 곳이라 멀리서도 온다오.",
      [[0, 88], [0, -44], [-26, -44], [-26, 12], [0, 12]], 1.2],
    ["west_trader", "서역 행상", "commoner", "merchant", "alley", "비단 사러 동시까지 가는 길이오. 서역에서는 금값이오.",
      [[-78, 40], [-52, 40], [52, 40], [78, 40]], 1.2],
    ["beggar_route", "개방 거지", "beggar", "beggar", "border", "헤헤, 서안 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
      [[26, 40], [26, -16], [-26, -16], [-26, 40]], 1.2],
    ["sapa1", "사파 왈패", "sapa", "sapa", "alley", "여긴 서시 뒷골목이오. 조용히 지나가시오.",
      [[-78, -44], [-78, 54]], 1.2],
    ["sapa2", "사파 왈패", "sapa", "sapa", "border", "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
      [[-12, 9], [12, 9], [12, 15], [-12, 15]], 1.3],
    ["traveler1", "여행객", "commoner", "traveler", "gate", "옛 장안 구경 왔소. 대안탑부터 가 보오.",
      [[0, 88], [0, -68]], 1.4],
    ["kid", "아이", "commoner", "resident", "border", "석류 사 주세요!",
      [[-26, -16], [26, -16], [26, 40], [-26, 40]], 1.8],
    ["scholar", "서생", "commoner", "traveler", "orthodox", "과거 보러 가는 길이오. 장안서원부터 들렀다 가오.",
      [[26, -72], [26, -16], [26, 40]], 1.1],
  ],
  wander: [
    ["orthodox", "commoner", "resident", "주민", "관아 앞은 늘 조용하오.", 0, -72, 4, "x"],
    ["orthodox", "martial", "traveler", "무림인", "화산에서 내려오는 길이오.", 52, -72, 3, "x"],
    ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -26, 40, 5, "x"],
    ["border", "commoner", "merchant", "행상인", "물건 보시오, 물건!", 26, 40, 4, "x"],
    ["alley", "sapa", "sapa", "사파 왈패", "서시 밤은 길소.", -78, 12, 5, "z"],
    ["alley", "commoner", "merchant", "서역 상인", "향신료 사시오, 향신료!", -78, 68, 3, "z"],
    ["east_market", "commoner", "resident", "주민", "석류 향이 온 거리에 가득하오.", 78, 12, 5, "z"],
    ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", 52, 82, 4, "z"],
    ["gate", "commoner", "traveler", "여행객", "서안에 막 도착했소.", 0, 88, 3, "x"],
  ],
  extras: [
    ["thief", "현상수배범 흑삼", -63, 20, "sapa", "wanted", "alley",
      "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a }],
    ["debtor", "빚쟁이 상인", -38, 12, "commoner", "merchant", "border",
      "도박장 빚이… 서시도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 }],
    ["elder", "동네 노인", 52, 82, "commoner", "resident", "residential",
      "장안서원에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 }],
  ],
};

// ================= 소주: 강남 수향, 운하·다리·비단·차·정원 =================
const suzhou = {
  id: "suzhou", ko: "소주", prefix: "sz", seed: 20261231,
  groundColor: 0x7fae62, roadColor: 0xd8cdb2, wallColor: 0x9a9484,
  gateColor: 0x5a6a5a, bannerColor: 0x3a6a5a, alleySide: -1, themeSide: 1,
  treeColors: [0x5a9a52, 0x6ab86a, 0x4e8a5a],
  themeTreeColors: [0x8ac47a, 0x7ab86a, 0x9ad48a], // 운하 버드나무빛
  stallColors: [0xd9a44e, 0x7ab5a8, 0xc26a8a, 0x8a9a5a],
  stallSigns: ["소주비단", "벽라춘차", "단향부채", "연근당과", "태호백어", "난초화분",
    "송편떡", "기름우산", "정원도록", "옥패좌판", "양매과일", "수향약재"],
  prefixes: ["수향", "운하", "관전", "산당", "한산", "졸정", "창랑", "사자",
    "벽라", "동정", "태호", "평강", "오중", "고소", "호구", "유원",
    "백로", "양류", "연지", "강성", "어미", "오월", "풍교", "청계"],
  alleyPrefixes: ["산당", "안개", "수령", "야수", "연안", "흑조", "유운", "은어"],
  mainAveW: 7, subAveW: 5, ewMainW: 6.5,
  zoneFillEmpty: { garden: 0.34, border: 0.08, alley: 0.08, orthodox: 0.2, residential: 0.14 },
  palette: { wall: 0xf0ead8, roof: 0x4a4a52, leaf: 0x5a9a52, rock: 0x8a8a90 },
  // 운하가 동쪽 구역 경계다: x=65 물길, 동서 대로마다 다리, 물가 산책로 양쪽
  canal: { x: 65, w: 8, bridges: EW_AVENUES, boats: [-30, 26, 54] },
  fillEmpty: 0.06, // 운하 자리만큼 건물 밀도를 보상한다
  pools: { // 비단·차 비중이 높은 강남 수향 시설 구성
    border: [["객잔", "inn"], ["주루", "restaurant"], ["다루", "tea"], ["다루", "tea"],
      ["약방", "pharmacy"], ["포목점", "cloth"], ["관전잡화상", "shop"], ["서점", "book"],
      ["전당포", "pawn"], ["대장간", "smithy"], ["비단상", "silk"], ["비단상", "silk"],
      ["주막", "inn"], ["객잔", "inn"], ["상회", "shop"]],
    orthodox: [["서점", "book"], ["다루", "tea"], ["약방", "pharmacy"], ["포목점", "cloth"],
      ["상회", "shop"], ["전당포", "pawn"], ["무관", "martial"], ["서원", "book"],
      ["비단상", "silk"]],
    alley: [["기루", "gisaeng"], ["도박장", "gambling"], ["주막", "inn"], ["전당포", "pawn"],
      ["약방", "pharmacy"], ["객잔", "inn"], ["상회", "shop"], ["암시장", "blackmarket"]],
    garden: [["다루", "tea"], ["비단상", "silk"], ["서점", "book"], ["포목점", "cloth"],
      ["상회", "shop"], ["객잔", "inn"], ["다루", "tea"], ["비단상", "silk"]],
  },
  extraStalls: [[59, 6, 0x7ab5a8], [59, 18, 0xd9a44e], [71, 6, 0xc26a8a], [71, 18, 0x8a9a5a]],
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -26, maxX: 26, minZ: 72, maxZ: 105,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "alley", name: "산당가 뒷골목", kind: "alley", minX: -102, maxX: -52, minZ: -44, maxZ: 95,
      desc: "기루·도박장·암시장·하오문. 붉은 등이 줄지어 있고 관졸의 눈이 적다." },
    { id: "orthodox", name: "부학 거리", kind: "orthodox", minX: -102, maxX: 56, minZ: -97, maxZ: -44,
      desc: "관아·부학·표국·한산사. 범죄를 저지르면 관졸이 바로 개입한다." },
    { id: "canal", name: "운하·나루터", kind: "canal", minX: 56, maxX: 74, minZ: -97, maxZ: 95,
      desc: "운하와 나루터, 뱃사공. 다리 여섯 곳에서만 건넌다." },
    { id: "garden", name: "정원 거리", kind: "residential", minX: 74, maxX: 102, minZ: -97, maxZ: 72,
      desc: "졸정원·창랑정·사자림과 다루·비단상. 흰 담과 버드나무가 늘어선 운하 너머 거리." },
    { id: "border", name: "관전가 시전", kind: "border", minX: -52, maxX: 56, minZ: -44, maxZ: 72,
      desc: "시전·객잔·비단상·다루. 온갖 강호인이 섞이는 거리라 소문이 양쪽으로 번진다." },
    { id: "residential", name: "남쪽 골목", kind: "residential", minX: -52, maxX: 102, minZ: 72, maxZ: 95,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
  ],
  palettes: {
    orthodox: { wall: [0xf0ead8, 0xe4e8dc, 0xe8e0cc, 0xdce4da], roof: [0x4a5a5a, 0x3e4a52, 0x5a6a5a], named: 0.42 },
    border: { wall: [0xf0e8d4, 0xe8dcc0, 0xf4ecd8, 0xe4d8c4], roof: [0x4a4a52, 0x6a4a3a, 0x3e5a4a, 0x8a5a6a], named: 0.56 },
    alley: { wall: [0x8a7a68, 0x7a6a58, 0x6a5548, 0x9a8a76], roof: [0x3d2f3a, 0x8a2a3a, 0x4a3a34], named: 0.36 },
    garden: { wall: [0xf4f0e4, 0xeef0e0, 0xe8ecd8, 0xf0ead8], roof: [0x3e4a42, 0x4a5a4a, 0x5a6a52], named: 0.55 },
    canal: { wall: [0xf0ead8], roof: [0x4a4a52], named: 0.3 },
    residential: { wall: [0xf0ead8, 0xe8e0cc, 0xe4dcc4], roof: [0x4a4a52, 0x5a5a52, 0x6a6a5a], named: 0.2 },
    gate: { wall: [0xe8dcc0, 0xf0e4cc], roof: [0x5a5a52, 0x6a5a4a], named: 0.3 },
  },
  fences: [
    { axis: "z", at: -48, from: -102, to: 56, gaps: [-78, -52, -26, 0, 26, 52], color: 0xa8b09a,
      gateColor: 0x4a6a5a, lanternColor: 0xdfe8f0, bannerColor: 0x3a6a5a },
    { axis: "x", at: -56, from: -44, to: 95, gaps: [-16, 12, 40, 68], color: 0x7a6a52,
      gateColor: 0x8a2a3a, lanternColor: 0xd94f3d, bannerColor: 0x8a2a3a, lanternSide: -1 },
    // 동쪽 경계는 담장이 아니라 운하 자체다 (다리 여섯 곳 + 물가 등)
  ],
  plazas: [
    { x: 0, z: 12, w: 28, d: 16, color: 0xe0d4b4 },
    { x: 53, z: 12, w: 12, d: 52, color: 0xdad2be }, // 운하 서안 산책 광장
    { x: 78, z: -2, w: 22, d: 36, color: 0xdbe2ce }, // 동쪽 정원 연못 광장
    { x: -63, z: 12, w: 20, d: 16, color: 0xb8a888, arena: true, zone: "alley" },
    { x: 0, z: 80, w: 28, d: 20, color: 0xe0d4b4 },
    { x: 0, z: -72, w: 34, d: 12, color: 0xe0d4b4 },
  ],
  landmarks: [
    ["고소부 관아", "office", 0, -86, 16, 8, 0, "orthodox", [
      ["officer", "관졸 두목", "martial", "officer", "소주 관아다. 산당가 뒷골목에 수배범이 숨어 있다더군. 잡아 오면 현상금을 주지.", 3.3, 3],
      ["clerk", "관아 서리", "commoner", "clerk", "비단 세금이며 운하 통행세며, 서류가 산더미요…", 3.3, -4]]],
    ["한산사", "shrine", -88, -86, 11, 7, 0, "orthodox", [
      ["monk_keeper", "한산사 승려", "martial", "shrine_keeper", "아미타불. 한산 종소리를 듣고 오셨소?"]]],
    ["무림맹 소주 지부", "office", -63, -86, 12, 7, 0, "orthodox", [
      ["ally_master", "무림맹 지부장", "martial", "ally_master", "무림맹 소주 지부요. 운하를 오가는 강호인이 많으니 질서를 지키시오."]]],
    ["소주부학", "book", -38, -86, 10, 7, 0, "orthodox", [
      ["bookseller", "부학 주인", "commoner", "merchant", "소주는 문풍이 깊은 곳이오. 지리지를 보면 운하 물길이 보이오."]]],
    ["강남표국", "bureau", 38, -86, 12, 8, 0, "orthodox", [
      ["bureau_chief", "강남표국주", "martial", "bureau_chief", "비단 표물은 강남표국이오. 항주까지 배로도, 길로도 보내오. 호위가 필요하오.", 3.3, 2],
      ["escort1", "표사", "martial", "escort", "표행 길은 험하오. 검을 갈고 있어야지.", 1.5, -3]]],
    ["소주무관", "martial", -63, -58, 11, 7, N, "orthodox", [
      ["martial_master", "무관 교관", "martial", "ally_master", "수련생을 받고 있소. 한 수 배우겠소?"]]],
    ["오중서점", "book", -38, -58, 9, 7, N, "orthodox", [
      ["bookseller2", "서점 주인", "commoner", "merchant", "무공 비급은 없소. 시집과 정원 도록은 많지요."]]],
    ["소주약방", "pharmacy", 38, -58, 9, 7, N, "orthodox", [
      ["pharmacist_n", "소주약방 주인", "commoner", "pharmacist", "약재는 신선한 것만 쓰오."]]],
    ["창랑정", "house", 88, -86, 11, 8, W, "garden", [
      ["garden_keeper_n", "창랑정지기", "commoner", "resident", "창랑정은 물가에 지은 정원이오. 함부로 꺾지 마시오."]]],
    ["졸정원", "house", 88, -58, 12, 8, W, "garden", [
      ["garden_keeper", "졸정원지기", "commoner", "resident", "졸정원은 소주 정원 중 제일이오. 연못이며 가산이며, 천천히 보시오."]]],
    ["수향객잔", "inn", -15, -30, 12, 8, E, "border", [
      ["innkeeper", "수향객잔 주인", "commoner", "innkeeper", "어서 오시오. 운하 물소리가 자장가인 객잔이오. 한데 내 옥패를 기루에 맡긴 뒤로…", 3.3, 2],
      ["waiter", "점소이", "commoner", "waiter", "주문하시겠어요? 소주 소문이라면 제가 다 압니다!", 0.5, -2.5]]],
    ["관전주루", "restaurant", 15, -30, 10, 8, W, "border", [
      ["restaurant", "관전주루 주인", "commoner", "restaurant_host", "소주 음식은 달고 곱소. 앉으시오."]]],
    ["벽라다루", "tea", -15, -2, 10, 7, E, "border", [
      ["tea", "벽라다루 주인", "commoner", "tea_host", "동정 벽라춘 한 잔 하시겠소? 소주 차는 이게 제일이오."]]],
    ["회춘약방", "pharmacy", 15, -2, 10, 7, W, "border", [
      ["pharmacist", "백초약방 주인", "commoner", "pharmacist", "약초가 떨어졌소. 캐다 주면 값을 치르리다."]]],
    ["소주대장간", "smithy", -15, 26, 9, 7, E, "border", [
      ["smith", "대장장이", "commoner", "smith", "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지."]]],
    ["관전전당포", "pawn", 15, 26, 9, 7, W, "border", [
      ["pawn", "전당포 주인", "commoner", "merchant", "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다."]]],
    ["관전비단상", "silk", -15, 54, 10, 7, E, "border", [
      ["silk_merchant", "관전비단상 주인", "commoner", "merchant", "소주 비단은 천하제일이오. 만져 보시오, 결이 다르오."]]],
    ["소주상회", "shop", 15, 54, 10, 7, W, "border", [
      ["merchant_chief", "소주상회 행수", "commoner", "merchant", "나루터까지 비단 짐을 옮길 호위가 필요하오. 시전은 소란이 잦아서…"]]],
    ["만물잡화상", "shop", -38, -30, 9, 7, E, "border", [
      ["grocer", "잡화상 주인", "commoner", "merchant", "잡화는 다 있소. 구경하시오."]]],
    ["풍년미곡상", "shop", 38, -30, 10, 7, W, "border", [
      ["rice", "미곡상 주인", "commoner", "merchant", "강남 쌀은 풍년이오. 미리 사 두시오."]]],
    // 소주 고유 시설: 강남직조국 (facility silk). 직조국 행수와 비단 장인이 상주해
    // 상인 의뢰(merchant)와 비단 거래가 한 건물에서 열린다. 전용 가구는 기본 상점 가구.
    ["강남직조국", "silk", 38, 26, 12, 8, W, "border", [
      ["silk_chief", "직조국 행수", "commoner", "merchant", "강남 비단은 여기서 짜오. 운하로 항주까지 실어 보낼 짐이 있는데, 호위를 구하고 있소.", 3.3, 3],
      ["silk_artisan", "비단 장인", "commoner", "merchant", "비단 한 필에 장인 손이 백 번 가오. 결을 보시오.", 3.3, -3]]],
    ["나루터창고", "warehouse", 38, 54, 10, 7, W, "border", [
      ["warehouse", "나루터창고지기", "commoner", "merchant", "비단이며 차며, 운하로 오가는 짐이 다 여기 있소."]]],
    ["산당객당", "house", -88, -30, 10, 7, E, "alley", [
      ["alley_host", "산당객당지기", "sapa", "informant", "산당가 일은 내가 다 아오. 소문 값은 비싸오."]]],
    ["낙수연락당", "info", -63, -30, 9, 7, W, "alley", [
      ["informant", "하오문 정보상", "sapa", "informant", "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지."]]],
    ["산당기루", "gisaeng", -88, -2, 11, 8, E, "alley", [
      ["gisaeng", "기녀 산당", "commoner", "gisaeng", "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호."]]],
    ["소주도박장", "gambling", -63, 26, 10, 7, W, "alley", [
      ["gambling_host", "도박장 주인", "sapa", "gambling_host", "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?"]]],
    ["서문야시장", "blackmarket", -88, 26, 10, 7, E, "alley", [
      ["blackmarket", "암시장 상인", "sapa", "informant", "없는 물건은 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?"]]],
    ["낙수주막", "inn", -63, 54, 10, 7, W, "alley", [
      ["alley_innkeeper", "야광주막 주인", "commoner", "innkeeper", "밤손님 전용이오. 조용히 쉬다 가시오."]]],
    ["만독당", "pharmacy", -88, 54, 9, 7, E, "alley", [
      ["alley_pharmacist", "독초약방 주인", "sapa", "pharmacist", "독도 약도 종이 한 장 차이요. 뭘 찾으시오?"]]],
    ["사자림", "house", 88, -30, 11, 8, W, "garden", [
      ["garden_keeper_s", "사자림지기", "commoner", "resident", "사자림 가산은 미로 같소. 길 잃지 마시오."]]],
    ["졸정다루", "tea", 88, -2, 10, 7, W, "garden", [
      ["garden_tea", "졸정다루 주인", "commoner", "tea_host", "정원 보며 벽라춘 한 잔, 소주의 풍류요."]]],
    ["소주비단상", "silk", 88, 26, 10, 7, W, "garden", [
      ["garden_silk", "소주비단상 주인", "commoner", "merchant", "정원 거리 비단은 곱기로 이름났소."]]],
    ["정원서점", "book", 88, 54, 9, 7, W, "garden", [
      ["garden_bookseller", "정원서점 주인", "commoner", "merchant", "정원 도록과 시집이 잘 팔리오."]]],
    ["낙양역참", "station", 17, 82, 10, 7, W, "gate", [
      ["station", "역참지기", "commoner", "station_keeper", "역참이오. 말 빌리려면 성문 밖 표지로 가시오."]]],
    ["적토마방", "station", -17, 82, 10, 7, E, "gate", [
      ["stable", "마방 주인", "commoner", "merchant", "좋은 말이 많소. 여물도 팝니다."]]],
    ["길손주막", "inn", 38, 82, 10, 7, N, "residential", [
      ["south_innkeeper", "남문주막 주인", "commoner", "innkeeper", "길손들 주막이오. 한 잔 하시겠소?"]]],
    ["왕가댁", "house", -38, 82, 8, 6, N, "residential", [
      ["resident_kim", "김씨", "commoner", "resident", "이웃집이랑 담장 때문에 다투는 중이오…"]]],
  ],
  collectibles: [
    { kind: "herb", x: 70.5, z: -30, tag: "suzhou_herb", label: "운하 약초" },
    { kind: "herb", x: 70.5, z: 26, tag: "suzhou_herb", label: "운하 약초" },
    { kind: "herb", x: 59.5, z: -2, tag: "suzhou_herb", label: "운하 약초" },
    { kind: "herb", x: 59.5, z: 54, tag: "suzhou_herb", label: "운하 약초" },
    { kind: "crate", x: -24, z: 20, tag: "suzhou_iron", label: "철광석 상자" },
    { kind: "crate", x: -24, z: 34, tag: "suzhou_iron", label: "철광석 상자" },
    { kind: "crate", x: 59.5, z: 6, tag: "suzhou_cargo", label: "나루터 짐" },
    { kind: "crate", x: 70.5, z: 18, tag: "suzhou_cargo", label: "나루터 짐" },
    { kind: "crate", x: 10, z: 72, tag: "suzhou_cargo", label: "역참 짐" },
  ],
  routes: [
    ["patrol1", "순찰 관졸", "martial", "patrol", "orthodox", "부학 거리 순찰 중이오. 소란 피우면 바로 잡아가오.",
      [[-52, -72], [52, -72], [52, -75], [-52, -75]], 1.5],
    ["patrol2", "순찰 관졸", "martial", "patrol", "border", "관전가 시전을 돌고 있소. 왈패들 조심하시오.",
      [[-52, 12], [52, 12], [52, 9], [-52, 9]], 1.5],
    ["patrol3", "순찰 관졸", "martial", "patrol", "gate", "남문 일대를 지키고 있소.",
      [[-26, 68], [26, 68], [26, 88], [-26, 88]], 1.4],
    ["ally_disciple", "무림맹 제자", "martial", "patrol", "border", "무림맹에서 시전을 살피라 보내셨소.",
      [[0, -68], [0, 64], [3, 64], [3, -68]], 1.6],
    ["escort2", "표사", "martial", "escort", "border", "비단 표물을 역참까지 호위하는 길이오.",
      [[38, -72], [26, -72], [26, 68], [26, 82]], 1.6],
    ["porter1", "짐꾼", "commoner", "porter", "canal", "나루터 짐을 시전까지 나르는 중이오.",
      [[59, 12], [52, 12], [26, 12], [26, 68]], 1.3],
    ["porter2", "비단 짐꾼", "commoner", "porter", "garden", "비단 짐을 다리 건너 직조국까지 나르는 중이오.",
      [[78, 40], [65, 40], [52, 40], [38, 40]], 1.3],
    ["merchant_route", "행상인", "commoner", "merchant", "gate", "소주 비단은 운하를 타고 천하로 가오.",
      [[0, 88], [0, -44], [-26, -44], [-26, 12], [0, 12]], 1.2],
    ["beggar_route", "개방 거지", "beggar", "beggar", "border", "헤헤, 소주 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
      [[26, 40], [26, -16], [-26, -16], [-26, 40]], 1.2],
    ["sapa1", "사파 왈패", "sapa", "sapa", "alley", "여긴 산당가 뒷골목이오. 조용히 지나가시오.",
      [[-78, -30], [-78, 54]], 1.2],
    ["sapa2", "사파 왈패", "sapa", "sapa", "border", "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
      [[-12, 9], [12, 9], [12, 15], [-12, 15]], 1.3],
    ["boatman", "뱃사공", "commoner", "boatman", "canal", "운하 배는 내가 맡소. 나루터 짐 두 개만 실어다 주면 값을 치르리다.",
      [[59, 40], [59, -16]], 1.1],
    ["boatman2", "뱃사공", "commoner", "boatman", "canal", "항주까지 운하로 가면 길보다 빠르오.",
      [[71, -44], [71, 40]], 1.1],
    ["traveler1", "여행객", "commoner", "traveler", "gate", "정원 구경 왔소. 소주가 과연 수향이오.",
      [[0, 88], [0, -68]], 1.4],
    ["kid", "아이", "commoner", "resident", "border", "당과 사 주세요!",
      [[-26, -16], [26, -16], [26, 40], [-26, 40]], 1.8],
    ["scholar", "서생", "commoner", "traveler", "orthodox", "과거 보러 가는 길이오. 부학부터 들렀다 가오.",
      [[26, -72], [26, -16], [26, 40]], 1.1],
    ["tea_seller", "차 행상", "commoner", "merchant", "garden", "벽라춘 사시오, 벽라춘! 올해 딴 차요.",
      [[78, -30], [78, 54]], 1.2],
  ],
  wander: [
    ["orthodox", "commoner", "resident", "주민", "부학 앞은 늘 조용하오.", -26, -72, 4, "x"],
    ["orthodox", "martial", "traveler", "무림인", "운하를 따라 온 길이오.", 26, -72, 3, "x"],
    ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -26, 40, 5, "x"],
    ["border", "commoner", "merchant", "행상인", "비단 보시오, 비단!", 26, 40, 4, "x"],
    ["alley", "sapa", "sapa", "사파 왈패", "산당가 밤은 길소.", -78, 12, 5, "z"],
    ["alley", "beggar", "beggar", "거지", "뒷골목에서는 서로 돕고 사오.", -78, 68, 3, "z"],
    ["garden", "commoner", "resident", "주민", "정원 담 너머로 꽃향이 넘어오오.", 78, 12, 5, "z"],
    ["canal", "commoner", "boatman", "뱃사람", "운하 물살이 잔잔하오.", 59, 12, 3, "z"],
    ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", 52, 82, 4, "z"],
    ["gate", "commoner", "traveler", "여행객", "소주에 막 도착했소.", 0, 88, 3, "x"],
  ],
  extras: [
    ["thief", "현상수배범 흑삼", -63, 20, "sapa", "wanted", "alley",
      "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a }],
    ["debtor", "빚쟁이 상인", -38, 12, "commoner", "merchant", "border",
      "도박장 빚이… 도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 }],
    ["elder", "동네 노인", 52, 82, "commoner", "resident", "residential",
      "소주부학에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 }],
    ["fisher", "어부", 59, -30, "commoner", "boatman", "canal",
      "운하 고기는 새벽에 잡아야 맛있소.", { wanderRadius: 2.5 }],
  ],
};

// ================= 성도: 촉·차·촉금, 사천당가 접선지 =================
const chengdu = {
  id: "chengdu", ko: "성도", prefix: "cd", seed: 20261232,
  groundColor: 0x7fa05c, roadColor: 0xd0bd92, wallColor: 0x9a8a76,
  gateColor: 0x8a4a3a, bannerColor: 0x2a6a5a, alleySide: -1, themeSide: 1,
  treeColors: [0x4e8a44, 0x5a9a4e, 0x6a9a52],
  themeTreeColors: [0x5a9a4a, 0x6ab86a, 0x4e8a44], // 금강 대나무·차밭빛
  stallColors: [0xc23a2a, 0x2a8a7a, 0xd9a44e, 0x7a9a4a],
  stallSigns: ["몽정차", "촉금좌판", "자수손수건", "마파두부", "단단면", "천부약재",
    "대나무부채", "엿과자", "매화가지", "쌀고수레", "유지우산", "감귤좌판"],
  prefixes: ["촉한", "금강", "부강", "무후", "두보", "춘희", "몽정", "관착",
    "금리", "천부", "익주", "파촉", "완화", "청양", "망강", "설도",
    "초당", "촉금", "감로", "비홍", "취죽", "홍매", "만리", "청류"],
  alleyPrefixes: ["독무", "비수", "촉야", "은침", "만독", "흑죽", "야묘", "암류"],
  mainAveW: 8, subAveW: 5.5, ewMainW: 7.5, blockCellSize: 9.5,
  zoneFillEmpty: { east_market: 0.22, border: 0.14, alley: 0.1, orthodox: 0.22, residential: 0.2 },
  palette: { wall: 0xece0c4, roof: 0x4a5a52, leaf: 0x4e8a44, rock: 0x8a8a90 },
  canal: { x: 65, w: 8, bridges: EW_AVENUES, boats: [-30, 26, 54] },
  pools: { // 차·촉금(비단/자수)·약재 비중이 높은 촉의 시설 구성
    border: [["객잔", "inn"], ["주루", "restaurant"], ["다루", "tea"], ["다루", "tea"],
      ["약방", "pharmacy"], ["포목점", "cloth"], ["춘희잡화상", "shop"], ["서점", "book"],
      ["전당포", "pawn"], ["대장간", "smithy"], ["비단상", "silk"], ["다루", "tea"],
      ["주막", "inn"], ["객잔", "inn"], ["상회", "shop"]],
    orthodox: [["서점", "book"], ["다루", "tea"], ["약방", "pharmacy"], ["포목점", "cloth"],
      ["상회", "shop"], ["전당포", "pawn"], ["무관", "martial"], ["서원", "book"],
      ["비단상", "silk"]],
    alley: [["기루", "gisaeng"], ["도박장", "gambling"], ["주막", "inn"], ["전당포", "pawn"],
      ["약방", "pharmacy"], ["객잔", "inn"], ["상회", "shop"], ["암시장", "blackmarket"],
      ["약방", "pharmacy"]],
    east_market: [["비단상", "silk"], ["비단상", "silk"], ["포목점", "cloth"],
      ["다루", "tea"], ["다루", "tea"], ["서점", "book"], ["상회", "shop"],
      ["객잔", "inn"], ["포목점", "cloth"]],
  },
  zones: [
    { id: "gate", name: "남문·역참", kind: "gate", minX: -26, maxX: 26, minZ: 72, maxZ: 105,
      desc: "성문과 역참·마방. 도시의 입구." },
    { id: "alley", name: "초당 뒷골목", kind: "alley", minX: -102, maxX: -52, minZ: -44, maxZ: 95,
      desc: "기루·도박장·암기방·독초약방·하오문. 붉은 등이 줄지어 있고 관졸의 눈이 적다." },
    { id: "orthodox", name: "무후사 거리", kind: "orthodox", minX: -102, maxX: 102, minZ: -97, maxZ: -44,
      desc: "관아·무후사·두보초당·서원·표국. 범죄를 저지르면 관졸이 바로 개입한다." },
    { id: "east_market", name: "금강 거리", kind: "market", minX: 52, maxX: 102, minZ: -44, maxZ: 72,
      desc: "촉금·자수·몽정차 상점과 나루터 뱃사공이 있는 동쪽 거리. 대나무 그늘이 짙다." },
    { id: "border", name: "춘희 시전", kind: "border", minX: -52, maxX: 52, minZ: -44, maxZ: 72,
      desc: "시전·객잔·다루·당가 약방. 온갖 강호인이 섞이는 거리라 소문이 양쪽으로 번진다." },
    { id: "residential", name: "남쪽 골목", kind: "residential", minX: -52, maxX: 102, minZ: 72, maxZ: 95,
      desc: "민가와 우물. 이름 없는 집은 문이 닫혀 있다." },
  ],
  palettes: {
    orthodox: { wall: [0xece4d0, 0xdce4da, 0xe4dcc4, 0xd8e0d4], roof: [0x2a6a5a, 0x4a6a5a, 0x5a6a7a], named: 0.38 },
    border: { wall: [0xece0c4, 0xe8d0b0, 0xf0e4cc, 0xf4e0d0], roof: [0xa03a2a, 0xc26a3a, 0x8a4a3a, 0x6a5a44], named: 0.5 },
    alley: { wall: [0x8a7a68, 0x7a6a58, 0x655040, 0x9a8a76], roof: [0x3d2f3a, 0x8a2a3a, 0x4a3a34], named: 0.36 },
    east_market: { wall: [0xf0ecd8, 0xe8e4cc, 0xdce8d0, 0xf4ecd8], roof: [0x2a8a7a, 0xc9a227, 0x5a7a4a], named: 0.34 },
    residential: { wall: [0xece0c4, 0xe4dcc4, 0xdccfb4], roof: [0x6a5a44, 0x5a6a4a, 0x7a6a52], named: 0.2 },
    gate: { wall: [0xdcc8a8, 0xe4d4b8], roof: [0x6a4a3a, 0x7a4a3a], named: 0.3 },
  },
  fences: [
    { axis: "z", at: -48, from: -102, to: 102, gaps: NS_AVENUES, color: 0x9aa48a,
      gateColor: 0x2a6a5a, lanternColor: 0xdfe8f0, bannerColor: 0x2a6a5a },
    { axis: "x", at: -56, from: -44, to: 95, gaps: [-16, 12, 40, 68], color: 0x7a6a52,
      gateColor: 0x8a2a3a, lanternColor: 0xd94f3d, bannerColor: 0x8a2a3a, lanternSide: -1 },
    { axis: "x", at: 56, from: -44, to: 72, gaps: [-16, 12, 40, 68], color: 0xa8b09a,
      gateColor: 0x2a8a7a, lanternColor: 0x7ab5a8, bannerColor: 0xc9a227, lanternSide: 1 },
  ],
  plazas: [
    { x: 0, z: 12, w: 38, d: 24, color: 0xd8c49c }, // 춘희 차관·장터 광장
    { x: -63, z: 12, w: 22, d: 18, color: 0xb8a888, arena: true, zone: "alley" },
    { x: 84, z: -2, w: 20, d: 38, color: 0xc8d8be }, // 금강 동쪽 대나무 쉼터
    { x: 0, z: 80, w: 28, d: 20, color: 0xd8c49c },
    { x: 0, z: -72, w: 34, d: 12, color: 0xd8c49c },
  ],
  landmarks: [
    ["두보초당", "house", -88, -86, 11, 7, 0, "orthodox", [
      ["cottage_keeper", "초당지기", "commoner", "resident", "두보 선생이 머물던 초당이오. 대나무 그늘이 시원하오."]]],
    ["성도서원", "book", -63, -86, 10, 7, 0, "orthodox", [
      ["bookseller", "서원 주인", "commoner", "merchant", "성도는 촉한의 옛 도읍이오. 지리지를 보면 사천 길이 보이오."]]],
    ["무후사", "shrine", -38, -86, 11, 7, 0, "orthodox", [
      ["monk_keeper", "무후사 승려", "martial", "shrine_keeper", "제갈무후를 모신 사당이오. 소원을 빌어 보시게."]]],
    ["익주부 관아", "office", 0, -86, 16, 8, 0, "orthodox", [
      ["officer", "관졸 두목", "martial", "officer", "성도 관아다. 초당 뒷골목에 수배범이 숨어 있다더군. 잡아 오면 현상금을 주지.", 3.3, 3],
      ["clerk", "관아 서리", "commoner", "clerk", "차 세금이며 비단 세금이며, 서류가 산더미요…", 3.3, -4]]],
    ["촉한표국", "bureau", 38, -86, 12, 8, 0, "orthodox", [
      ["bureau_chief", "촉한표국주", "martial", "bureau_chief", "표물 맡길 일 있으면 촉한표국이오. 산길 표행은 호위가 필요하오.", 3.3, 2],
      ["escort1", "표사", "martial", "escort", "촉도 산길은 험하오. 검을 갈고 있어야지.", 1.5, -3]]],
    ["무림맹 성도 지부", "office", 63, -86, 12, 7, 0, "orthodox", [
      ["ally_master", "무림맹 지부장", "martial", "ally_master", "무림맹 성도 지부요. 당가와 청성·아미가 지척이라 강호인이 많이 드나드오."]]],
    ["성도무관", "martial", 88, -86, 10, 7, 0, "orthodox", [
      ["martial_master", "무관 교관", "martial", "ally_master", "청성 제자들도 하산하면 들르오. 한 수 배우겠소?"]]],
    ["청성파 연락당", "info", -38, -58, 9, 7, N, "orthodox", [
      ["qingcheng_contact", "청성파 연락책", "martial", "ally_master", "청성에서 내려온 제자들이 머무는 곳이오. 시전 소란을 제압해 주겠소?"]]],
    ["학명약방", "pharmacy", 38, -58, 9, 7, N, "orthodox", [
      ["pharmacist_n", "백초당 주인", "commoner", "pharmacist", "사천 약재는 산이 깊어 약효가 좋소. 좋은 것만 골랐소."]]],
    ["촉금상회", "silk", 63, -58, 10, 7, N, "orthodox", [
      ["silk_merchant_n", "촉금상회 행수", "commoner", "merchant", "촉금은 천하에 이름났소. 만져 보시오, 결이 다르오."]]],
    ["몽정다루", "tea", 88, -58, 10, 7, N, "orthodox", [
      ["tea_n", "몽정다루 주인", "commoner", "tea_host", "몽정감로 한 잔 하시겠소? 사천 차는 이게 제일이오."]]],
    ["초당 객당", "house", -88, -30, 10, 7, E, "alley", [
      ["alley_host", "초당 객당지기", "sapa", "informant", "초당 뒷골목 일은 내가 다 아오. 소문 값은 비싸오."]]],
    ["낙수연락당", "info", -63, -30, 9, 7, W, "alley", [
      ["informant", "하오문 정보상", "sapa", "informant", "개방 거지가 우리 구역 소문을 캐고 다닌다오. 역으로 개방 쪽 소문을 사 오면 값을 치르지."]]],
    ["촉월기루", "gisaeng", -88, -2, 11, 8, E, "alley", [
      ["gisaeng", "기녀 촉월", "commoner", "gisaeng", "객잔 주인 옥패요? 맡아 둔 게 있지요. 주인이 직접 오라 하세요, 호호."]]],
    // 암기방: 뒷골목 암시장. 독침·연막탄 같은 암기 보급은 여기서 이뤄진다
    // (당가 약방은 해독·치료와 접선, 암기는 뒷거래라는 분리).
    ["암기방", "blackmarket", -88, 26, 10, 7, E, "alley", [
      ["hidden_weapons", "암기방 주인", "sapa", "informant", "독침이며 비수며, 없는 암기가 없소. 묻지 않는 게 규칙이지. 심부름 하나 해 주겠소?"]]],
    ["성도도박장", "gambling", -63, 26, 10, 7, W, "alley", [
      ["gambling_host", "도박장 주인", "sapa", "gambling_host", "판돈만 있으면 누구든 환영이오. 빚쟁이 상인이 돈 갚을 생각이 있는지 알아봐 주겠소?"]]],
    ["만독당", "pharmacy", -88, 54, 9, 7, E, "alley", [
      ["alley_pharmacist", "독초약방 주인", "sapa", "pharmacist", "독도 약도 종이 한 장 차이요. 사천 독초는 특히 세오."]]],
    ["낙수주막", "inn", -63, 54, 10, 7, W, "alley", [
      ["alley_innkeeper", "야광주막 주인", "commoner", "innkeeper", "밤손님 전용이오. 조용히 쉬다 가시오."]]],
    ["촉풍객잔", "inn", -15, -30, 12, 8, E, "border", [
      ["innkeeper", "촉풍객잔 주인", "commoner", "innkeeper", "어서 오시오. 사천 음식은 맵지만 객잔 방은 편하오. 한데 내 옥패를 기루에 맡긴 뒤로…", 3.3, 2],
      ["waiter", "점소이", "commoner", "waiter", "주문하시겠어요? 성도 소문이라면 제가 다 압니다!", 0.5, -2.5]]],
    ["마파주루", "restaurant", 15, -30, 10, 8, W, "border", [
      ["restaurant", "마파주루 주인", "commoner", "restaurant_host", "마파두부는 성도 제일이오. 맵다고 울지 마시오."]]],
    ["춘희다루", "tea", -15, -2, 10, 7, E, "border", [
      ["tea", "춘희다루 주인", "commoner", "tea_host", "차 한 잔 하시겠소? 성도 사람들은 차관에서 하루를 보내오."]]],
    // 성도 고유 시설: 당가 약방 (facility pharmacy). 사천당가 접선 창구
    // (data/sects.json dangga: contactJobs pharmacist + 이름 '약재상/약방').
    // 낮에는 당가 약재상이 치료·해독단을, 밤에는 당가 접선책(job informant)이
    // 정보 거래를 맡아 입문·공헌·정보 수주 경로가 한 건물에서 열린다.
    ["당가 약방", "pharmacy", 15, -2, 12, 8, W, "border", [
      ["dangga_pharmacist", "당가 약재상", "commoner", "pharmacist", "당가 약방이오. 해독단이며 상처약이며, 독을 아는 집안이라 약도 확실하오. 약초가 떨어졌으니 캐다 주면 값을 치르리다.", 3.3, 3],
      ["dangga_contact", "당가 접선책", "martial", "informant", "당가에 볼일이 있으면 나를 찾으시오. 입문이든 공헌이든, 소문 값은 따로 받소.", 3.3, -3]]],
    ["성도대장간", "smithy", -15, 26, 9, 7, E, "border", [
      ["smith", "대장장이", "commoner", "smith", "검 벼리는 건 맡기시오. 철광석만 있으면 새 검도 만들지."]]],
    ["성도전당포", "pawn", 15, 26, 9, 7, W, "border", [
      ["pawn", "전당포 주인", "commoner", "merchant", "무엇을 맡기시겠소? 이자는 후하게 쳐 드리리다."]]],
    ["촉금포목점", "cloth", -15, 54, 9, 7, E, "border", [
      ["cloth", "포목점 주인", "commoner", "merchant", "촉금이며 무명이며, 없는 천이 없소."]]],
    ["성도상회", "shop", 15, 54, 10, 7, W, "border", [
      ["merchant_chief", "성도상회 행수", "commoner", "merchant", "남문 역참까지 차 짐을 옮길 호위가 필요하오. 시전은 소란이 잦아서…"]]],
    ["만물잡화상", "shop", -38, -30, 9, 7, E, "border", [
      ["grocer", "잡화상 주인", "commoner", "merchant", "잡화는 다 있소. 구경하시오."]]],
    ["풍년미곡상", "shop", 38, -30, 10, 7, W, "border", [
      ["rice", "미곡상 주인", "commoner", "merchant", "사천 쌀은 풍년이오. 미리 사 두시오."]]],
    ["촉금상", "silk", 63, -30, 9, 7, E, "east_market", [
      ["silk_merchant", "촉금상 주인", "commoner", "merchant", "촉금은 금강 거리에서 나소. 만져 보시오."]]],
    ["금강다루", "tea", 88, -30, 10, 7, W, "east_market", [
      ["east_tea", "금강다루 주인", "commoner", "tea_host", "대나무 그늘에서 차 한 잔, 성도의 풍류요."]]],
    ["자수방", "cloth", 63, -2, 9, 7, E, "east_market", [
      ["embroidery_artisan", "자수 장인", "commoner", "merchant", "촉 자수는 손이 백 번 가오. 무늬를 보시오."]]],
    ["금강서점", "book", 88, -2, 9, 7, W, "east_market", [
      ["east_bookseller", "금강서점 주인", "commoner", "merchant", "두보 시집이 잘 팔리오."]]],
    ["금강객잔", "inn", 63, 26, 10, 7, E, "east_market", [
      ["east_innkeeper", "금강객잔 주인", "commoner", "innkeeper", "금강 구경 오셨소? 방이 있소."]]],
    ["차상회", "shop", 88, 26, 10, 7, W, "east_market", [
      ["tea_merchant", "차상회 행수", "commoner", "merchant", "몽정차며 아미차며, 사천 차는 다 여기 있소."]]],
    ["금강주루", "restaurant", 63, 54, 10, 7, E, "east_market", [
      ["east_restaurant", "금강주루 주인", "commoner", "restaurant_host", "맛은 보장하오. 앉으시오."]]],
    ["비단창고", "warehouse", 88, 54, 10, 7, W, "east_market", [
      ["warehouse", "비단창고지기", "commoner", "merchant", "촉금이며 차며, 강으로 오가는 짐이 다 여기 있소."]]],
    ["낙양역참", "station", 17, 82, 10, 7, W, "gate", [
      ["station", "역참지기", "commoner", "station_keeper", "역참이오. 말 빌리려면 성문 밖 표지로 가시오."]]],
    ["적토마방", "station", -17, 82, 10, 7, E, "gate", [
      ["stable", "마방 주인", "commoner", "merchant", "좋은 말이 많소. 여물도 팝니다."]]],
    ["길손주막", "inn", 38, 82, 10, 7, N, "residential", [
      ["south_innkeeper", "남문주막 주인", "commoner", "innkeeper", "길손들 주막이오. 한 잔 하시겠소?"]]],
    ["왕가댁", "house", -38, 82, 8, 6, N, "residential", [
      ["resident_kim", "김씨", "commoner", "resident", "이웃집이랑 담장 때문에 다투는 중이오…"]]],
  ],
  collectibles: [
    { kind: "herb", x: 54.5, z: -30, tag: "chengdu_herb", label: "금강 약초" },
    { kind: "herb", x: 54.5, z: 26, tag: "chengdu_herb", label: "금강 약초" },
    { kind: "herb", x: 80.5, z: -2, tag: "chengdu_herb", label: "금강 약초" },
    { kind: "herb", x: 80.5, z: 54, tag: "chengdu_herb", label: "금강 약초" },
    { kind: "crate", x: -24, z: 20, tag: "chengdu_iron", label: "철광석 상자" },
    { kind: "crate", x: -24, z: 34, tag: "chengdu_iron", label: "철광석 상자" },
    { kind: "crate", x: -80.5, z: 12, tag: "chengdu_cargo", label: "약재 짐" },
    { kind: "crate", x: 80.5, z: 18, tag: "chengdu_cargo", label: "나루터 짐" },
    { kind: "crate", x: 10, z: 72, tag: "chengdu_cargo", label: "역참 짐" },
  ],
  extraProps: [ // 대나무 숲: 무후사·두보초당 앞과 금강 거리 물가
    { kind: "bamboo", x: -30, z: -78 }, { kind: "bamboo", x: -80, z: -78 },
    { kind: "bamboo", x: 24, z: -78 }, { kind: "bamboo", x: 80.5, z: -44 },
    { kind: "bamboo", x: 80.5, z: 12 }, { kind: "bamboo", x: 80.5, z: 68 },
  ],
  routes: [
    ["patrol1", "순찰 관졸", "martial", "patrol", "orthodox", "무후사 거리 순찰 중이오. 소란 피우면 바로 잡아가오.",
      [[-52, -72], [52, -72], [52, -75], [-52, -75]], 1.5],
    ["patrol2", "순찰 관졸", "martial", "patrol", "border", "춘희 시전을 돌고 있소. 왈패들 조심하시오.",
      [[-52, 12], [52, 12], [52, 9], [-52, 9]], 1.5],
    ["patrol3", "순찰 관졸", "martial", "patrol", "gate", "남문 일대를 지키고 있소.",
      [[-26, 68], [26, 68], [26, 88], [-26, 88]], 1.4],
    ["qingcheng_disciple", "청성파 제자", "martial", "patrol", "border", "청성에서 내려와 시전을 살피는 중이오.",
      [[0, -68], [0, 64], [3, 64], [3, -68]], 1.6],
    ["escort2", "표사", "martial", "escort", "border", "표물을 역참까지 호위하는 길이오.",
      [[38, -72], [26, -72], [26, 68], [26, 82]], 1.6],
    ["dangga_errand", "당가 심부름꾼", "commoner", "porter", "border", "당가 약방 심부름이오. 약재는 조심히 다뤄야 하오.",
      [[6, -2], [-26, -16], [-78, -16], [-78, 12]], 1.4],
    ["porter1", "약재 짐꾼", "commoner", "porter", "alley", "약재 짐을 시전까지 나르는 중이오.",
      [[-78, -16], [-52, -16], [-26, -16]], 1.3],
    ["porter2", "촉금 짐꾼", "commoner", "porter", "east_market", "촉금 짐을 시전까지 나르는 중이오.",
      [[78, 40], [52, 40], [26, 40]], 1.3],
    ["merchant_route", "행상인", "commoner", "merchant", "gate", "성도 차와 촉금은 강을 타고 천하로 가오.",
      [[0, 88], [0, -44], [-26, -44], [-26, 12], [0, 12]], 1.2],
    ["beggar_route", "개방 거지", "beggar", "beggar", "border", "헤헤, 성도 소문은 개방이 제일 빠르지요. 하오문이 우리를 캐고 다닌다던데…",
      [[26, 40], [26, -16], [-26, -16], [-26, 40]], 1.2],
    ["sapa1", "사파 왈패", "sapa", "sapa", "alley", "여긴 초당 뒷골목이오. 조용히 지나가시오.",
      [[-78, -30], [-78, 54]], 1.2],
    ["sapa2", "사파 왈패", "sapa", "sapa", "border", "시전 광장은 우리도 드나드는 곳이오. 뭘 봐?",
      [[-12, 9], [12, 9], [12, 15], [-12, 15]], 1.3],
    ["boatman", "금강 뱃사공", "commoner", "boatman", "east_market", "금강 배는 내가 맡소. 나루터 짐 두 개만 실어다 주면 값을 치르리다.",
      [[78, 54], [78, -16]], 1.1],
    ["tea_seller", "차 행상", "commoner", "merchant", "east_market", "몽정차 사시오, 몽정차! 올해 딴 차요.",
      [[78, -44], [78, 12]], 1.2],
    ["traveler1", "여행객", "commoner", "traveler", "gate", "무후사와 두보초당 구경 왔소. 성도가 과연 천부지국이오.",
      [[0, 88], [0, -68]], 1.4],
    ["kid", "아이", "commoner", "resident", "border", "당과 사 주세요!",
      [[-26, -16], [26, -16], [26, 40], [-26, 40]], 1.8],
    ["scholar", "서생", "commoner", "traveler", "orthodox", "과거 보러 가는 길이오. 두보초당부터 들렀다 가오.",
      [[26, -72], [26, -16], [26, 40]], 1.1],
  ],
  wander: [
    ["orthodox", "commoner", "resident", "주민", "무후사 앞은 늘 조용하오.", -26, -72, 4, "x"],
    ["orthodox", "martial", "traveler", "무림인", "청성에서 내려오는 길이오.", 26, -72, 3, "x"],
    ["border", "commoner", "resident", "주민", "시전은 늘 북적이오.", -26, 40, 5, "x"],
    ["border", "commoner", "merchant", "행상인", "차 보시오, 차!", 26, 40, 4, "x"],
    ["alley", "sapa", "sapa", "사파 왈패", "초당 뒷골목 밤은 길소.", -78, 12, 5, "z"],
    ["alley", "commoner", "merchant", "약재상", "사천 약재 사시오!", -78, 68, 3, "z"],
    ["east_market", "commoner", "resident", "주민", "대나무 그늘이 시원하오.", 78, 12, 5, "z"],
    ["residential", "commoner", "resident", "주민", "우물물이 시원하오.", 52, 82, 4, "z"],
    ["gate", "commoner", "traveler", "여행객", "성도에 막 도착했소.", 0, 88, 3, "x"],
  ],
  extras: [
    ["thief", "현상수배범 흑삼", -63, 20, "sapa", "wanted", "alley",
      "뭘 봐? 관졸한테 일렀다간 가만 안 둔다.", { wanderRadius: 2, color: 0x3a2a3a }],
    ["debtor", "빚쟁이 상인", -38, 12, "commoner", "merchant", "border",
      "도박장 빚이… 도박장 주인한테 조금만 기다려 달라 전해 주시오.", { wanderRadius: 1.5 }],
    ["elder", "동네 노인", 52, 82, "commoner", "resident", "residential",
      "성도서원에서 책 한 권 받아다 주겠나? 다리가 시원찮아서…", { wanderRadius: 1.2 }],
    ["dangga_youth", "당가 자제", 8, -8, "martial", "ally_master", "border",
      "당가 약방 앞이오. 독과 암기는 당가의 자랑이자 짐이지요.", { wanderRadius: 1.5 }],
  ],
};

const path = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(path, "utf8"));
for (const cfg of [luoyang, kaifeng, xian, suzhou, chengdu]) {
  const layout = makeCity(cfg);
  const idx = data.layouts.findIndex((l) => l.id === cfg.id);
  if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
}
writeFileSync(path, JSON.stringify(data, null, 1) + "\n");
console.log(`hub-layouts: ${data.layouts.map((l) => l.id).join(", ")}`);

// 2026-12-29 거점 생활키트 5종 도시 확장(배치 4: 낙양·개봉·소주): 생성 뒤 멱등 패치를 다시 얹는다.
// (이 생성기는 다섯 도시를 통째로 다시 쓰므로 생활키트를 다시 적용하지 않으면 사라진다.)
try {
  execFileSync("python3", [new URL("./apply-courtyard-kits-cities.py", import.meta.url).pathname], { stdio: "inherit" });
} catch (e) {
  console.warn("courtyard cities 패치 실패:", e.message);
}
