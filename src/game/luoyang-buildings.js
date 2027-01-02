// luoyang-buildings.js — 대도시 건물 실루엣 다양화 공용 빌더 (낙양 파일럿 2026-12-31 → 개봉·서안·항주 1차 2027-01-01)
//
// 도시 테마(city-themes.js)의 팔레트·변주 리듬을 주입받는다. luoyangBuildingPlan / luoyangBuildingPart
// / luoyangVariantOf / luoyangSignDrop 은 인자를 줄이지 예전처럼 낙양 테마로만 동작한다(낙양 픽셀 동일).
// 일반 hall 건물(문 있는 열린 상가 + 닫힌 민가)에만 결정적 해시(id/좌표·간판)로
// 4종 외관 변주 + 도시별 3색조를 덧입힌다. 건물 본체(벽·문·충돌·열림 판정·내부·지붕 컷어웨이)는
// 전혀 건드리지 않고, 기존 처마·용마루 위/앞에 덧대는 장식만 Part 1장으로 굽는다(정점색 공유 재질).
//  · gable-shop  : 단층 맞배지붕 상가 — 처마 위 맞배 박공 + 앞 처마 문틀 + 문 옆 등롱 2 + 현판
//  · two-story   : 2층 주루 발코니형 — 옥상 위 2층 누각 + 난간 회랑 + 창호 + 맞배 지붕
//  · double-eave : 겹처마 팔작지붕 관아/고택 — 아래 겹처마 띠 + 두툼한 용마루·치미 + 앞 주랑 기둥 4
//    (현판 앞을 가로지르지 않도록 들보는 현판 좌우 바깥만 잇고, 현판은 DOUBLE_EAVE_SIGN_DROP 만큼 내려 단다)
//  · lean-to     : 약방·대장간·찻집형 — 앞쪽 긴 줄무늬 차양 + 측면 격자창 + 세로 깃발
//  · palette 0~2 : 도시 테마 3색조 × 주홍 기둥 × 먹회 기와(정점색)
// 결정론: 같은 레이아웃 → 같은 변주·같은 지오메트리. 문 앞 통행로(|lx|<1.9, 0~3.2m, y<2.4)와
// 문·간판 보호 구역(|lx| < 3.4m, 문 앞 0~3.2m, 전 높이 0~h)에 기둥·수직 부재가 닿지 않는다
// (tests/luoyang-pilot.test.ts · tests/cities-avenue-batch1.test.ts 가 생성 정점으로 검사).
import { Part } from "./geom.js";
import { addGableRoof, addSkirtRoof } from "./luoyang-street.js";
import { SIGN_W_FRAC, SIGN_W_MAX } from "./sign-clearance.js";
import { LUOYANG_THEME, LUOYANG_BUILDING_PALETTES, avenueThemeFor } from "./city-themes.js";

// 겹처마(관아·고택) 열린 건물의 가로 현판 내림값(m).
// 아래 겹처마 띠 끝단(아랫면 h-0.182)과 주랑 들보(h-0.42~h-0.22)가 현판 글씨 윗획(h-0.28)보다
// 낮은 높이에서 앞을 지나가 낮은 카메라에서 글씨 윗획을 덮었다(2027-01-01 명당주루 제보).
// 현판을 이만큼 내려 글씨 윗획을 h-0.68 으로 내리면 기본·측면·근접·위 45° 카메라 어디서도 가리지 않는다.
export const DOUBLE_EAVE_SIGN_DROP = 0.4;

// 2층 주루(two-story) 상층 누각 몸체: 옥상 위로 y0 = h + TWO_STORY_UPPER_LIFT 에서 솟아
// TWO_STORY_UPPER_H 높이의 몸체 + 맞배 지붕(TWO_STORY_ROOF_TOP)으로 끝난다.
// 상층 콜라이더는 이 높이 구간에만 있어야 한다 — bottom 이 없으면 1층 실내 전체가 막혀
// 안에 있던 NPC·플레이어가 갇힌다 (2027-01-02 전 29거점 전수조사: 8도시 two-story 1층 실내).
export const TWO_STORY_UPPER_LIFT = 0.95;
export const TWO_STORY_UPPER_H = 2.4;
export const TWO_STORY_ROOF_TOP = 1.0;

// 문·간판 보호 구역: 정문 앞 |lx| < 3.4m 는 전 높이(0~h)에서 기둥·수직 부재 금지.
export const DOOR_GUARD_HALF = 3.4;
// 앞 주랑·차양 기둥의 실제 최소 |lx| (보호 구역 + 0.1m 여유)
export const PILLAR_MIN_X = 3.5;
/**
 * double-eave 앞 주랑 기둥 x 목록 — 문·간판 보호 구역(|lx| < 3.4m)을 전 높이에서 지킨다.
 * 바깥 기둥은 처마 끝 안쪽(±(w/2-1.15)), 안쪽 기둥은 |x| ≥ max(3.5, w*0.32) 로 벌리고
 * 바깥 기둥과 간격(1.6m)이 남을 때만 둔다. 좁은 건물은 안쪽 기둥을 생략해 외곽 2기둥만 선다.
 */
export function doubleEavePillarXs(w) {
  const outer = w / 2 - 1.15;
  if (outer < PILLAR_MIN_X) return []; // 좁은 건물: 기둥 없이 문·현판 프레임이 그대로 보인다
  const xs = [-outer, outer];
  const inner = Math.max(PILLAR_MIN_X, w * 0.32);
  if (inner <= outer - 1.6) xs.push(-inner, inner);
  xs.sort((a, b) => a - b);
  return xs;
}
/** lean-to 차양 기둥 x 목록 — 안쪽 기둥을 |x| ≥ 3.5m 로 벌린다(좁으면 생략). */
export function leanToPillarXs(awW) {
  const outer = awW / 2 - 0.3;
  if (outer < PILLAR_MIN_X) return [];
  const xs = [-outer, outer];
  const inner = outer - 2.6; // 바깥 기둥에서 2.6m 안쪽으로 당기되 보호 구역 밖으로만
  if (inner >= PILLAR_MIN_X + 0.1) xs.push(-inner, inner);
  xs.sort((a, b) => a - b);
  return xs;
}

/** gable-shop 문 옆 매다는 등롱 x — 열린 건물 가로 현판(반폭 min(w*0.72,4.6)/2) 바깥으로 비킨다. */
export function gableLanternX(w) {
  return Math.min(w * 0.36, 2.3) + 0.5;
}

export const LUOYANG_BUILDING_VERSION = "luoyang-buildings-v1";
export const CITY_AVENUE_BUILDING_VERSION = "city-avenue-buildings-v1";
export const BUILDING_VARIANTS = ["gable-shop", "two-story", "double-eave", "lean-to"];
export const BUILDING_VARIANT_KO = {
  "gable-shop": "단층 맞배지붕 상가",
  "two-story": "2층 주루 발코니형",
  "double-eave": "겹처마 팔작지붕 관아/고택",
  "lean-to": "약방·대장간·찻집형",
};
export const BUILDING_PALETTES = LUOYANG_BUILDING_PALETTES;

function hashOf(text) {
  let h = 2166136261 >>> 0;
  for (const ch of String(text || "ly")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return h >>> 0;
}
// 기와 색은 어두운 팔레트가 많아 골이 읽히도록 조금 밝힌다 (hub-templates.tileColor 와 같은 식).
// lift 는 도시 테마별 기와 톤(낙양 0.14 그대로 · 항주 먹기와는 조금 어둡게 0.10).
export function tileOf(hex, liftAmt = 0.14) {
  const lift = (shift) => {
    const v = (hex >> shift) & 255;
    return Math.round(v + (255 - v) * liftAmt) << shift;
  };
  return lift(16) | lift(8) | lift(0);
}
function rotY(p, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}

export function isVariantHall(el) {
  if (!el || el.kind !== "hall") return false;
  if (el.landmark) return false;                 // 응천문 천당(탑)은 그대로
  if (el.zone === "gate" && !el.sign) return false; // 성문 망루 12.6×12.6×9는 그대로
  return true;
}

export function avenueBuildingPlan(layout, theme) {
  if (!layout || !theme || layout.id !== theme.id) return null;
  const palettesDef = theme.buildingPalettes;
  const variantCycle = theme.buildingCycle || BUILDING_VARIANTS;
  const halls = (layout.elements || []).filter(isVariantHall);
  // 해시 순위로 변주를 고르게 배분한다 — 결정적이면서 도시별 리듬(테마 buildingCycle)을 따른다.
  const keyed = halls.map((el, i) => ({
    el, i,
    key: el.sign ? `s:${el.sign}` : `p:${el.x.toFixed(1)}:${el.z.toFixed(1)}`,
  }));
  keyed.forEach((k) => { k.hash = hashOf(k.key); });
  const order = keyed.slice().sort((a, b) => (a.hash - b.hash) || (a.i - b.i));
  order.forEach((k, rank) => { k.rank = rank; });
  const buildings = keyed.map((k) => {
    const el = k.el;
    const variant = variantCycle[k.rank % variantCycle.length];
    const palette = (k.hash >>> 5) % palettesDef.length;
    return {
      x: el.x, z: el.z, w: el.w || 8, d: el.d || 6, h: el.h || 3.4,
      rot: el.rotationY || 0, baseY: el.baseY || 0,
      open: !el.sign ? false : (el.open !== false),
      sign: el.sign || null, zone: el.zone || null,
      wallColor: el.wallColor ?? 0xe8dcc0, roofColor: el.roofColor ?? 0x4a4a55,
      variant, palette, key: k.key, hash: k.hash,
    };
  });
  const counts = {}, palettes = {};
  for (const b of buildings) {
    counts[b.variant] = (counts[b.variant] || 0) + 1;
    palettes[palettesDef[b.palette].id] = (palettes[palettesDef[b.palette].id] || 0) + 1;
  }
  return { version: theme.buildingVersion, buildings, counts, palettes };
}

// 낙양 파일럿 호환 래퍼 — 낙양 레이아웃에만 적용하고 다른 거점은 null(기존 계약 유지).
export function luoyangBuildingPlan(layout) {
  if (!layout || layout.id !== "luoyang") return null;
  return avenueBuildingPlan(layout, LUOYANG_THEME);
}

// ---------- 변주별 장식 지오메트리 (건물 로컬 좌표: 원점 = 건물 중심 지면, +z = 정문) ----------
// lp: 불투명 Part(정점색) / lg: 야광 Part(창호지) / bulbs: 매다는 등롱 발광체 / colliders: 실체 충돌
// 도시 테마 장식 가산(문·현판 보호 구역 |lx|≥3.4m 바깥 · 현판 앞 부피 0 · 수직 부재 금지 구역 밖):
//  · market(개봉)        : 처마 아래 오색 비단 발란스·금테, 벽 상단 금테 띠
//  · tang-corridor(서안) : 겹처마 주랑 주칠 난간(기둥 사이 |lx|≥3.5m)
//  · watertown(항주)     : 백벽 하단 화이트 플라스터 띠 + 먹선, 처마 끝 매화
//  · garden-lattice(소주) : 백벽 하단 청석 부조 띠 + 격자 살, 처마 끝 매화 문양
//  · shu-brocade(성도)   : 촉금(蜀錦) 세로 비단 폭·금테(문 양옆 |lx|≥3.5m) + 처마 금테
//  · salt-gold(양주)     : 연금 띠 + 남청 테 + 처마 끝 호박 등롱 2 (염상 저택의 밤 밝힘)
//  · imperial-bronze(금릉): 청동 부조 띠 + 청동 못 장식 + 처마 끝 청동 두공 (제국 황도의 장엄)
//  · harbor-amber(무한)   : 청회 벽 하단 띠 + 호박금 금테 + 처마 밑 호박금 물결 구슬 (장강 나루 항구)
//  · cliff-lantern(중경)  : 황토 띠 + 묵철 테 + 주홍 처마 띠 + 처마 끝 붉은 등롱 2 (산성 붉은 제등)
//  · spring-mist(제남)   : 석회백 벽 하단 띠 + 연하늘·옥청 테 + 물방울 자수 + 처마 끝 옥청 방울 (샘·수변)
function decorateAccent(g, lp, theme, P, addBulb = null) {
  const { w, d, h, variant } = g;
  const zf = g.d / 2;
  const half = w / 2;
  if (theme.accent === "market") {
    const sx = Math.max(3.6, half - 1.15);
    if (sx < half - 0.25) {
      for (const s of [-1, 1]) {
        const x = s * sx;
        lp.box(1.15, 0.5, 0.045, P.cloth[0], x, h - 0.42, zf + 1.02);
        lp.box(1.15, 0.06, 0.07, 0xd9b13d, x, h - 0.15, zf + 1.02);
        lp.box(0.06, 0.5, 0.06, P.trim, x - s * 0.56, h - 0.42, zf + 1.02);
      }
    }
    lp.box(w + 0.02, 0.12, 0.08, P.cloth[0], 0, h + 0.04, zf + 0.03);
  } else if (theme.accent === "tang-corridor") {
    if (variant === "double-eave") {
      const outer = half - 1.15;
      const pz = zf + 1.12;
      if (outer > PILLAR_MIN_X + 0.4) {
        for (const s of [-1, 1]) {
          const a = PILLAR_MIN_X, b = outer, mid = s * (a + b) / 2, len = b - a;
          lp.box(len, 0.09, 0.09, P.pillar, mid, 1.12, pz);
          lp.box(len, 0.07, 0.07, P.pillar, mid, 0.72, pz);
          lp.box(0.08, 0.46, 0.08, P.pillar, s * a, 0.92, pz);
          lp.box(0.07, 0.46, 0.07, P.trim, mid, 0.92, pz);
        }
      }
    }
  } else if (theme.accent === "watertown") {
    const a = PILLAR_MIN_X; // 문·간판 보호 구역(|lx|<3.4m) 바깥부터
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.34, 0.06, 0xf2efe6, x, 0.78, zf + 0.03);
        lp.box(len, 0.06, 0.08, P.trim, x, 1.0, zf + 0.04);
        lp.box(len, 0.06, 0.08, P.trim, x, 0.6, zf + 0.04);
      }
    }
    for (const s of [-1, 1]) {
      const x = s * (half - 0.9);
      lp.blob([x, h - 0.12, zf + 0.95], 0.15, 0.12, 0.15, 0xf2b6cc, 5, 2);
      lp.blob([x + s * 0.14, h - 0.24, zf + 0.9], 0.11, 0.09, 0.11, 0xf6e6ee, 4, 2);
      lp.blob([x - s * 0.12, h - 0.02, zf + 1.02], 0.1, 0.08, 0.1, 0x4a8a56, 4, 2);
    }
  } else if (theme.accent === "garden-lattice") {
    // 백벽 하단 청석 부조 띠 + 격자 살(높이 0.3m — 수직 부재 1m 미만) + 처마 끝 매화 문양
    const a = PILLAR_MIN_X; // 문·간판 보호 구역(|lx|<3.4m) 바깥부터
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.3, 0.05, 0xe6e8e2, x, 0.74, zf + 0.03);
        lp.box(len, 0.06, 0.07, P.trim, x, 0.93, zf + 0.04);
        lp.box(len, 0.06, 0.07, P.trim, x, 0.55, zf + 0.04);
        for (const k of [-0.28, 0, 0.28]) lp.box(0.05, 0.3, 0.06, P.beam, x + len * k, 0.74, zf + 0.045);
      }
    }
    for (const s of [-1, 1]) {
      const x = s * (half - 0.85);
      lp.blob([x, h - 0.14, zf + 0.95], 0.13, 0.1, 0.13, 0xe8a8c0, 5, 2);
      lp.blob([x + s * 0.12, h - 0.26, zf + 0.9], 0.1, 0.08, 0.1, 0xf4e0e8, 4, 2);
      lp.blob([x - s * 0.1, h - 0.04, zf + 1.0], 0.09, 0.07, 0.09, 0x4a8a56, 4, 2);
    }
  } else if (theme.accent === "shu-brocade") {
    // 촉금(蜀錦) 세로 비단 폭 — 문 양옆(|lx|≥3.5m)에 붉은·금빛·비취 자수 띠 (겹처마는 주랑 기둥을 피해 생략)
    const bx = PILLAR_MIN_X + 0.45;
    if (variant !== "double-eave" && half - bx > 0.5) {
      for (const s of [-1, 1]) {
        const x = s * bx;
        lp.box(0.46, 1.5, 0.05, P.cloth[0], x, h - 1.15, zf + 0.94);
        lp.box(0.5, 0.09, 0.07, 0xd9b13d, x, h - 0.42, zf + 0.95);
        lp.box(0.5, 0.09, 0.07, 0xd9b13d, x, h - 1.88, zf + 0.95);
        lp.box(0.18, 0.18, 0.07, P.cloth[1], x, h - 1.15, zf + 0.97);
        lp.box(0.46, 0.07, 0.06, 0xd9b13d, x, h - 0.78, zf + 0.96);
        lp.box(0.46, 0.07, 0.06, 0xd9b13d, x, h - 1.52, zf + 0.96);
      }
    }
    // 벽 하단 촉금 띠(문 좌우 |lx|≥3.5m) + 처마 위 금빛 테두리(현판 위)
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.24, 0.06, P.cloth[0], x, 0.8, zf + 0.03);
        lp.box(len, 0.05, 0.08, P.cloth[1], x, 0.95, zf + 0.04);
        lp.box(len, 0.05, 0.08, 0xd9b13d, x, 0.65, zf + 0.04);
      }
    }
    lp.box(w + 0.02, 0.1, 0.08, 0xd9b13d, 0, h + 0.06, zf + 0.03);
  } else if (theme.accent === "salt-gold") {
    // 연금 띠 + 남청 테 (벽 하단 |lx|≥3.5m) + 처마 끝 호박 등롱 2 (현판 바깥·문 보호 구역 밖)
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.22, 0.06, 0xd9a83a, x, 0.84, zf + 0.03);
        lp.box(len, 0.05, 0.08, 0x2f4f8a, x, 1.0, zf + 0.04);
        lp.box(len, 0.05, 0.08, 0x2f4f8a, x, 0.68, zf + 0.04);
      }
    }
    if (addBulb) {
      const lampX = Math.max(Math.min(w * 0.36, 2.3) + 0.5, PILLAR_MIN_X + 0.3);
      if (lampX < half - 0.15) for (const s of [-1, 1]) {
        lp.box(0.07, 0.07, 0.85, P.beam, s * lampX, h - 0.62, zf + 0.42);
        lp.box(0.05, 0.28, 0.05, P.beam, s * lampX, h - 0.78, zf + 0.82);
        addBulb(s * lampX, h - 1.06, zf + 0.82, s > 0, 0.95);
      }
    }
  } else if (theme.accent === "imperial-bronze") {
    // 청동 부조 띠 + 청동 못 장식(벽 하단 |lx|≥3.5m) + 처마 끝 청동 두공
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.26, 0.07, 0x8a7a4a, x, 0.92, zf + 0.035);
        lp.box(len, 0.05, 0.09, 0x2a2622, x, 1.07, zf + 0.045);
        lp.box(len, 0.05, 0.09, 0x2a2622, x, 0.77, zf + 0.045);
        for (const k of [-0.32, 0, 0.32]) lp.blob([x + len * k, 0.92, zf + 0.075], 0.07, 0.09, 0.05, 0xc8a85a, 5, 2);
      }
    }
    for (const s of [-1, 1]) {
      const x = s * (half - 0.88);
      lp.box(0.24, 0.24, 0.24, 0x8a7a4a, x, h - 0.12, zf + 0.92);
      lp.box(0.3, 0.08, 0.3, 0xc8a85a, x, h - 0.26, zf + 0.92);
    }
  } else if (theme.accent === "harbor-amber") {
    // 무한: 청회 벽 하단 띠 + 호박금 금테(문·간판 보호 구역 |lx|≥3.5m) + 처마 밑 호박금 물결 구슬
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.28, 0.06, 0x3f5f7a, x, 0.82, zf + 0.03);
        lp.box(len, 0.05, 0.08, 0xe0a83a, x, 0.99, zf + 0.04);
        lp.box(len, 0.05, 0.08, 0xe0a83a, x, 0.65, zf + 0.04);
        for (const k of [-0.3, 0, 0.3]) lp.blob([x + len * k, h - 0.16, zf + 1.0], 0.1, 0.12, 0.1, 0xe0a83a, 5, 2);
      }
    }
    lp.box(w + 0.02, 0.08, 0.08, 0xe0a83a, 0, h + 0.05, zf + 0.03); // 처마 위 호박 금테(현판 위)
  } else if (theme.accent === "cliff-lantern") {
    // 중경: 황토 띠 + 묵철 테 + 주홍 처마 띠 조각(|lx|≥3.5m) + 처마 끝 붉은 등롱 2
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.24, 0.06, 0xc98a3a, x, 0.84, zf + 0.03);
        lp.box(len, 0.05, 0.08, 0x3a3632, x, 1.0, zf + 0.04);
        lp.box(len, 0.05, 0.08, 0x3a3632, x, 0.68, zf + 0.04);
        lp.box(len * 0.36, 0.16, 0.07, 0xb23a22, x, h - 0.2, zf + 0.98);
      }
    }
    if (addBulb) {
      const lampX = Math.max(Math.min(w * 0.36, 2.3) + 0.5, PILLAR_MIN_X + 0.3);
      if (lampX < half - 0.15) for (const s of [-1, 1]) {
        lp.box(0.07, 0.07, 0.85, P.beam, s * lampX, h - 0.62, zf + 0.42);
        lp.box(0.05, 0.28, 0.05, P.beam, s * lampX, h - 0.78, zf + 0.82);
        addBulb(s * lampX, h - 1.06, zf + 0.82, true, 0.9);
      }
    }
  } else if (theme.accent === "spring-mist") {
    // 제남: 석회백 벽 하단 띠 + 연하늘·옥청 테 + 물방울 자수(|lx|≥3.5m) + 처마 끝 옥청 방울
    const a = PILLAR_MIN_X;
    if (half - a > 0.5) {
      for (const s of [-1, 1]) {
        const len = half - a - 0.15, x = s * (a + len / 2);
        lp.box(len, 0.32, 0.05, 0xeff1ea, x, 0.74, zf + 0.03);
        lp.box(len, 0.05, 0.07, 0x9cb8d0, x, 0.93, zf + 0.04);
        lp.box(len, 0.05, 0.07, 0x8fc4bc, x, 0.55, zf + 0.04);
        for (const k of [-0.3, 0, 0.3]) lp.blob([x + len * k, 0.74, zf + 0.075], 0.07, 0.1, 0.05, 0xbfd8e4, 5, 2);
      }
    }
    for (const s of [-1, 1]) {
      const x = s * (half - 0.88);
      lp.blob([x, h - 0.12, zf + 0.95], 0.15, 0.1, 0.15, 0xa8dcd4, 5, 2);
      lp.blob([x + s * 0.14, h - 0.24, zf + 0.9], 0.1, 0.08, 0.1, 0xe4f0f4, 4, 2);
      lp.blob([x - s * 0.12, h - 0.02, zf + 1.0], 0.09, 0.07, 0.09, 0x6fa8a0, 4, 2);
    }
  }
  return lp;
}

function decorate(g, lp, lg, bulbs, theme = LUOYANG_THEME) {
  const { w, d, h, variant, palette, open, sign } = g;
  const P = theme.buildingPalettes[palette];
  const tile = tileOf(g.roofColor, theme.tileLift ?? 0.14);
  const zf = d / 2;             // 정면 벽면
  const eave = 0.7;             // 기존 곡선 지붕 처마 내밀기
  const ridgeHalf = Math.max(0.3, w / 2 - d * 0.34); // hub-templates roofGeometry 와 같은 용마루 반폭
  const addBulb = (lx, ly, lz, red = false, s = 1.0) => {
    const p = rotY([lx, ly, lz], g.rot);
    bulbs.push({ x: Math.round((g.x + p[0]) * 100) / 100, y: Math.round((g.baseY + p[1]) * 100) / 100,
      z: Math.round((g.z + p[2]) * 100) / 100, red, s, cap: true });
  };

  if (variant === "gable-shop") {
    // 1) 처마 위 맞배 박공 + 앞으로 내민 작은 맞배 지붕
    const gw = Math.min(w * 0.52, 11);
    const rise = Math.min(2.1, gw * 0.34);
    const baseY = h + 0.5;   // 기존 처마(h+0.2) 위로 살짝 올려 상가 이름표·현판이 박공에 가리지 않게
    const zc = zf + eave + 0.55;   // 지붕 띠 중심 (앞으로 1.25m 내밈)
    const depth = 2.5;
    addGableRoof(lp, 0, baseY, zc, gw, depth, rise, tile, P.trim);
    // 박공 삼각 벽 (앞·뒤 양면)
    const zfFace = zc - depth / 2 - 0.02;
    const tri = (z, col) => {
      const a = [-gw / 2, baseY, z], b = [gw / 2, baseY, z], c = [0, baseY + rise, z];
      lp.poly(col === 0 ? [a, b, c] : [b, a, c], P.wall);
      lp.poly(col === 0 ? [b, a, c] : [a, b, c], P.wall); // 뒷면(양면)
    };
    tri(zfFace, 0); tri(zfFace, 1);
    // 박공 아래 수평 들보 + 꼭지 금장
    lp.box(gw + 0.5, 0.2, 0.16, P.trim, 0, baseY - 0.02, zc - depth / 2 + 0.02);
    lp.blob([0, baseY + rise + 0.16, zc + depth / 2 - 0.12], 0.14, 0.24, 0.14, 0xd9b13d, 6, 3);
    // 2) 문 옆 매다는 등롱 2개 + 나무 팔 — 가로 현판 바깥(±(signHalf+0.5))에 달아 글씨를 가리지 않는다
    const lampX = gableLanternX(w);
    for (const s of [-1, 1]) {
      lp.box(0.08, 0.08, 1.0, P.beam, s * lampX, h - 0.7, zf + 0.5);
      lp.box(0.06, 0.34, 0.06, P.beam, s * lampX, h - 0.9, zf + 0.96);
      addBulb(s * lampX, h - 1.22, zf + 0.96, false, 0.95);
    }
    // 3) 닫힌 건물엔 현판(금테) — 열린 건물은 이미 간판이 있다. 처마에 가리지 않게 살짝 앞·아래로
    if (!open || !sign) {
      lp.box(2.5, 0.72, 0.09, 0x2a1e14, 0, h - 0.58, zf + 0.36);
      lp.box(2.62, 0.07, 0.11, 0xd9b13d, 0, h - 0.22, zf + 0.37);
      lp.box(2.62, 0.07, 0.11, 0xd9b13d, 0, h - 0.94, zf + 0.37);
    }
    // 4) 북방 색조의 벽 하단 목판 띠 (얇은 장식선)
    lp.box(w + 0.06, 0.34, 0.06, P.trim, 0, 0.72, zf + 0.02);
    lp.box(0.06, 0.34, d + 0.06, P.trim, -(w / 2 + 0.02), 0.72, 0);
    lp.box(0.06, 0.34, d + 0.06, P.trim, w / 2 + 0.02, 0.72, 0);
  } else if (variant === "two-story") {
    // 2층 누각: 옥상 위로 솟는 상층 몸체 + 발코니 회랑 + 창호 + 맞배 지붕
    const ufW = Math.min(w * 0.56, 16), ufD = Math.min(d * 0.44, 9), ufH = TWO_STORY_UPPER_H;
    const zc = -d * 0.03;
    const y0 = h + TWO_STORY_UPPER_LIFT;
    lp.box(ufW, ufH, ufD, P.wall, 0, y0 + ufH / 2, zc);
    lp.box(ufW + 0.18, 0.24, ufD + 0.18, P.trim, 0, y0 + 0.12, zc);
    lp.box(ufW + 0.18, 0.2, ufD + 0.18, P.trim, 0, y0 + ufH - 0.1, zc);
    // 앞면 창호 3개 (격자 + 야광 창호지)
    const ww = Math.min(1.15, ufW / 6.5), wh = 1.0, wy = y0 + 1.32, wz = zc + ufD / 2;
    const xs = ufW >= 9 ? [-ufW * 0.3, 0, ufW * 0.3] : [-ufW * 0.24, ufW * 0.24];
    for (const wx of xs) {
      lg.box(ww, wh, 0.06, 0xffd9a0, wx, wy, wz + 0.035);
      lp.box(ww + 0.14, 0.09, 0.1, P.trim, wx, wy + wh / 2 + 0.03, wz + 0.05);
      lp.box(ww + 0.14, 0.09, 0.1, P.trim, wx, wy - wh / 2 - 0.03, wz + 0.05);
      for (const ox of [-ww / 2 - 0.03, 0, ww / 2 + 0.03])
        lp.box(0.06, wh + 0.08, 0.1, P.trim, wx + ox, wy, wz + 0.05);
      lp.box(ww, 0.05, 0.1, P.trim, wx, wy, wz + 0.05);
    }
    // 발코니 바닥 + 까치발 + 난간
    const slabY = y0 + 0.44, slabZ = zc + ufD / 2 + 0.5;
    lp.box(ufW + 0.7, 0.16, 1.05, P.beam, 0, slabY, slabZ);
    lp.box(ufW + 0.7, 0.1, 0.1, P.trim, 0, slabY - 0.13, slabZ + 0.46);
    for (const cx of [-ufW * 0.42, -ufW * 0.14, ufW * 0.14, ufW * 0.42])
      lp.box(0.12, 0.5, 0.12, P.trim, cx, slabY - 0.34, slabZ - 0.25, [0.55, 0, 0]);
    const zRail = slabZ + 0.48, railTop = slabY + 0.95;
    lp.box(ufW + 0.7, 0.09, 0.1, P.pillar, 0, railTop, zRail);
    lp.box(ufW + 0.7, 0.06, 0.07, P.trim, 0, slabY + 0.52, zRail);
    const nPost = Math.max(6, Math.round((ufW + 0.5) / 0.62));
    for (let i = 0; i <= nPost; i++) {
      const px = -(ufW + 0.6) / 2 + ((ufW + 0.6) * i) / nPost;
      lp.box(0.06, 0.9, 0.06, P.trim, px, slabY + 0.48, zRail);
    }
    for (const s of [-1, 1]) { // 옆 난간
      lp.box(0.09, 0.09, 1.05, P.pillar, s * (ufW + 0.66) / 2, railTop, slabZ);
      lp.box(0.07, 0.86, 0.07, P.pillar, s * (ufW + 0.66) / 2, slabY + 0.5, slabZ + 0.46);
    }
    // 상층 맞배 지붕
    addGableRoof(lp, 0, y0 + ufH + 0.02, zc, ufW + 1.3, ufD + 1.3, 1.05, tile, P.trim);
    // 상층 처마 밑 등롱 2
    for (const s of [-1, 1]) addBulb(s * (ufW / 2 + 0.15), y0 + ufH - 0.3, zc + ufD / 2 + 0.55, false, 0.95);
  } else if (variant === "double-eave") {
    // 1) 아래 겹처마 띠 (기존 처마 바로 아래에서 1.05m 더 내민 두 번째 처마선)
    //    처마 안쪽 끝은 기존 처마면(h+0.207)에 맞춰 숨고, 바깥 끝 아랫면은 h-0.182 로 올린다
    //    (예전 h+0.12·drop 0.42·ext 1.35 는 끝 아랫면이 h-0.36 이라 현판 글씨 윗획 h-0.28 을 덮었다).
    addSkirtRoof(lp, 0, h + 0.16, 0, w, d, 1.05, 0.28, tile);
    // 2) 두툼한 용마루 + 치미
    const ry = h + 1.25;
    lp.box(ridgeHalf * 2 + 0.36, 0.3, 0.44, tile, 0, ry + 0.34, 0);
    lp.box(ridgeHalf * 2 + 0.16, 0.1, 0.5, 0xe8e0c8, 0, ry + 0.52, 0);
    for (const s of [-1, 1]) {
      const horn = [[s * ridgeHalf, ry + 0.32, 0], [s * (ridgeHalf + 0.22), ry + 0.72, 0],
        [s * (ridgeHalf + 0.12), ry + 1.12, 0], [s * (ridgeHalf - 0.18), ry + 1.34, 0]];
      lp.tube(horn, [0.16, 0.14, 0.09, 0.03], P.trim, { seg: 6, side: [0, 0, 1] });
      lp.blob([s * (ridgeHalf - 0.18), ry + 1.36, 0], 0.08, 0.11, 0.08, 0xd9b13d, 6, 3);
      lp.box(0.5, 0.42, 0.56, tile, s * (ridgeHalf - 0.25), ry + 0.34, 0);
    }
    // 3) 앞 주랑(기둥 4 + 주춧돌 + 공포) — 문·간판 보호 구역(|lx| < 3.4m) 밖에만 세운다
    const pz = zf + 1.12;
    for (const px of doubleEavePillarXs(w)) {
      const ph = h - 0.34;
      lp.rbox(0.5, 0.32, 0.5, 0.05, 0x9a958c, px, 0.16, pz);
      lp.cyl(0.15, 0.17, ph, P.pillar, px, 0.32 + ph / 2, pz, 8);
      lp.box(0.46, 0.2, 0.46, P.trim, px, h - 0.26, pz);
      lp.box(0.62, 0.12, 0.62, P.trim, px, h - 0.1, pz);
      // 기둥 머리와 벽을 잇는 들보
      lp.box(0.14, 0.16, 1.15, P.beam, px, h - 0.24, zf + 0.55);
    }
    // 주랑 들보: 현판 앞을 가로지르지 않도록 현판 좌우 바깥(|lx| ≥ max(현판 반폭+0.5, PILLAR_MIN_X))만 잇는다
    const beamInner = Math.max(Math.min(w * SIGN_W_FRAC, SIGN_W_MAX) / 2 + 0.5, PILLAR_MIN_X);
    const beamOuter = w / 2 - 1.0;
    if (beamOuter - beamInner > 0.3) for (const s of [-1, 1])
      lp.box(beamOuter - beamInner, 0.2, 0.16, P.beam, s * (beamInner + beamOuter) / 2, h - 0.32, pz);
  } else { // lean-to
    // 1) 앞쪽 긴 줄무늬 차양 (기둥 4개)
    const awW = Math.min(w * 0.8, 20);
    const z0 = zf + 0.22, z1 = zf + 2.7;
    const yTop = Math.min(3.2, h - 1.04), yBot = yTop - 0.46; // 윗단(두께 0.055)이 열린 건물 현판 아랫변(h-0.98) 아래로 3cm 이상 내려앉는다
    const len = Math.hypot(z1 - z0, yTop - yBot);
    const ang = Math.atan2(yTop - yBot, z1 - z0);
    const stripes = 5, sw = awW / stripes;
    for (let i = 0; i < stripes; i++) {
      lp.box(sw - 0.03, 0.055, len, P.cloth[i % 2], -awW / 2 + sw * (i + 0.5), (yTop + yBot) / 2, (z0 + z1) / 2, [ang, 0, 0]);
    }
    // 앞 처마 천(발란스)
    lp.box(awW, 0.24, 0.045, P.cloth[0], 0, yBot - 0.09, z1 + 0.02);
    // 받침 기둥 (가는 대나무 기둥 — 충돌 없음) — 문·간판 보호 구역(|lx| < 3.4m) 밖에만 세운다
    const poleXs = leanToPillarXs(awW);
    for (const px of poleXs) {
      lp.cyl(0.055, 0.07, yBot + 0.05, P.beam, px, (yBot + 0.05) / 2, z1 - 0.12, 6);
      lp.box(0.2, 0.08, 0.2, P.beam, px, yBot - 0.02, z1 - 0.12);
    }
    // 2) 좌·우 측면 격자 창호 2개씩 (야광 창호지 + 어두운 살)
    for (const s of [-1, 1]) {
      for (const wz of [-d * 0.2, d * 0.2]) {
        const wy = 2.05, wx = s * (w / 2 + 0.03);
        lg.box(0.06, 1.05, 1.05, 0xffd9a0, wx, wy, wz);
        lp.box(0.1, 0.1, 1.2, P.trim, wx + s * 0.01, wy + 0.56, wz);
        lp.box(0.1, 0.1, 1.2, P.trim, wx + s * 0.01, wy - 0.56, wz);
        for (const oz of [-0.56, 0, 0.56]) lp.box(0.1, 1.16, 0.07, P.trim, wx + s * 0.01, wy, wz + oz);
        lp.box(0.1, 0.06, 1.06, P.trim, wx + s * 0.01, wy, wz);
      }
    }
    // 3) 문 옆 세로 천 깃발
    const bx = w / 2 - 1.4;
    lp.box(0.7, 0.07, 0.07, P.beam, bx, h - 0.42, zf + 0.95);
    lp.box(0.5, 1.65, 0.045, P.cloth[1], bx, h - 1.28, zf + 0.95);
    lp.box(0.5, 0.08, 0.05, P.trim, bx, h - 0.48, zf + 0.95);
  }
  if (theme.accent) decorateAccent(g, lp, theme, P, addBulb);
  return lp;
}

// ---------- 변주 조회 (건설 시점: 겹처마 열린 건물의 현판 내림값) ----------
const _planCache = new WeakMap();
/** hall 원소 하나의 변주 이름("double-eave" 등). 해당 도시 테마가 없거나 변주 대상이 아니면 null. */
export function avenueVariantOf(layout, el, theme) {
  if (!layout || !theme || layout.id !== theme.id || !isVariantHall(el)) return null;
  let plan = _planCache.get(layout);
  if (!plan) { plan = avenueBuildingPlan(layout, theme); _planCache.set(layout, plan); }
  const i = (layout.elements || []).filter(isVariantHall).indexOf(el);
  return i >= 0 ? plan.buildings[i].variant : null;
}
/** 열린 건물에 넘기는 현판 내림값(m). 겹처마 열린 건물만 DOUBLE_EAVE_SIGN_DROP, 나머지 0. */
export function avenueSignDrop(layout, el, theme) {
  if (avenueVariantOf(layout, el, theme) !== "double-eave") return 0;
  const open = el.open ?? !!el.sign;
  return open && el.sign ? DOUBLE_EAVE_SIGN_DROP : 0;
}
/** hub-layout.js 건설 시점용: 테마가 있는 도시(낙양·1차 3곳·2차 4곳)만 현판 내림값을 돌려준다. */
export function cityAvenueSignDrop(layout, el) {
  const theme = avenueThemeFor(layout && layout.id);
  return theme ? avenueSignDrop(layout, el, theme) : 0;
}
/** 낙양 파일럿 호환 래퍼. */
export function luoyangVariantOf(layout, el) {
  if (!layout || layout.id !== "luoyang") return null;
  return avenueVariantOf(layout, el, LUOYANG_THEME);
}
/** 낙양 파일럿 호환 래퍼. */
export function luoyangSignDrop(layout, el) {
  if (!layout || layout.id !== "luoyang") return 0;
  return avenueSignDrop(layout, el, LUOYANG_THEME);
}

export function avenueBuildingPart(bplan, theme = LUOYANG_THEME) {
  const part = new Part();
  const glow = new Part();
  const bulbs = [];
  const colliders = [];
  for (const g of bplan.buildings) {
    const lp = new Part(), lg = new Part();
    decorate(g, lp, lg, bulbs, theme);
    part.merge(lp, { t: [g.x, g.baseY, g.z], r: [0, g.rot, 0] });
    if (lg.pos.length) glow.merge(lg, { t: [g.x, g.baseY, g.z], r: [0, g.rot, 0] });
    // 실체 콜라이더: 2층 누각 상층 몸체(옥상 위 구간만 — bottom 부터 top 까지) · 겹처마 주랑 기둥
    if (g.variant === "two-story") {
      const ufW = Math.min(g.w * 0.56, 16), ufD = Math.min(g.d * 0.44, 9);
      const c = Math.cos(g.rot), s = Math.sin(g.rot);
      const zc = -g.d * 0.03;
      const wx = g.x + zc * s, wz = g.z + zc * c;
      const swap = Math.abs(Math.round(Math.sin(g.rot))) === 1;
      const bottom = Math.round((g.baseY + g.h + TWO_STORY_UPPER_LIFT) * 100) / 100;
      colliders.push({ type: "box", x: Math.round(wx * 100) / 100, z: Math.round(wz * 100) / 100,
        w: Math.round((swap ? ufD : ufW) * 100) / 100, d: Math.round((swap ? ufW : ufD) * 100) / 100,
        bottom,
        top: Math.round((g.baseY + g.h + TWO_STORY_UPPER_LIFT + TWO_STORY_UPPER_H + TWO_STORY_ROOF_TOP) * 100) / 100 });
    } else if (g.variant === "double-eave") {
      const pz = g.d / 2 + 1.12;
      for (const lx of doubleEavePillarXs(g.w)) {
        const p = rotY([lx, 0, pz], g.rot);
        colliders.push({ type: "circle", x: Math.round((g.x + p[0]) * 100) / 100, z: Math.round((g.z + p[2]) * 100) / 100,
          r: 0.24, top: Math.round((g.baseY + g.h - 0.2) * 100) / 100 });
      }
    }
  }
  return { part, glow, bulbs, colliders };
}

/** 낙양 파일럿 호환 래퍼 — 예전과 같은 낙양 테마 지오메트리. */
export function luoyangBuildingPart(bplan) {
  return avenueBuildingPart(bplan, LUOYANG_THEME);
}
