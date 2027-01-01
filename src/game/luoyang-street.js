// luoyang-street.js — 대도시 대로 생활화 공용 빌더 (낙양 파일럿 2026-12-31 → 1차 개봉·서안·항주 2027-01-01)
// 원래 낙양(luoyang) 전용 파일럿이었고, 도시 테마(city-themes.js)를 주입받는 공용 빌더로 확장했다.
// luoyangStreetPlan / luoyangHeroPart / streetPartGeometry() 는 인자 없이 부르면 예전과 똑같이
// 낙양 테마로 계산하고, 낙양이 아닌 레이아웃에는 null 을 돌려준다(기존 계약 유지).
// 도시별 계획·지오메트리는 avenueStreetPlan(layout, theme) / avenueHeroPart(plan, theme) /
// streetPartGeometry(theme) 으로 만든다. 이 파일은 순수(THREE 비의존) 계산만 둔다.
//
// 원칙
//  · 도로 표면(특히 대로 가운데 9~10m 통행로)은 절대 침범하지 않는다 — 모든 소품은 도로 가장자리 밖
//    1.9~3.4m 잔디 띠(생활 벨트)에만 둔다. 공중 등롱 줄·패루 들보는 충돌 0.
//  · 기존 city-dress 계획(나무·화분·깃발 등)·건물 문 앞 여유·NPC 자리/동선·travelPoint·스폰·출구는
//    city-dress.js 의 점유 계산을 그대로 재사용해 비운다.
//  · 모든 좌표·변주는 낙양 레이아웃만으로 결정론적으로 나온다(같은 입력 → 같은 출력).
//  · 메시 생성(hub-layout.js → luoyang-pilot.js)은 이 계획을 InstancedMesh 묶음 + 병합 Part 1장으로 굽는다.
//    새 텍스처·VRAM 추가 없음(기존 mat(정점색) 재질 계열만 사용).
import { cityDressPlan, cityDressOccupancy, DRESS_RADIUS } from "./city-dress.js";
import { Part } from "./geom.js";
import { LUOYANG_THEME } from "./city-themes.js";

export const LUOYANG_STREET_VERSION = "luoyang-street-v1";
// 등롱 줄 밧줄 현수선 분할 수 — 8토막 직선 인스턴스의 계단식 꺾임을 없앤 매끈한 곡선(Part.tube)
export const ROPE_SEGMENTS = 24;
// 정면 3인칭 시야 중앙 비움 반폭(m) — 이 안(|x| < 3.5m)의 머리 위 매단 등롱은 두지 않는다
export const CENTER_CLEAR_HALF = 3.5;

const R2 = (v) => Math.round(v * 100) / 100;
const r2p = (v) => Math.round(v * 100) / 100;
function seedOf(text) {
  let h = 2166136261 >>> 0;
  for (const ch of String(text || "ly")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function rngOf(seed) {
  let s = (seed || 1) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ---------- 공용 색 (낙양 원본 팔레트 — 테마는 city-themes.js) ----------
export const LY = LUOYANG_THEME.colors;

// ---------- 소품 지오메트리 (원점 = 밑동, 인스턴스 1개분) ----------
// 정점색은 흰색/옅은 회색 위주로 두고 최종 색은 재질(vertexColors) × instanceColor 가 만든다.
export function streetPartGeometry(theme = LUOYANG_THEME) {
  const C = theme.colors;
  const parts = {};

  // 1) 가로등 기둥: 나무 기둥 + 돌 주춧돌 + 대로 쪽으로 뻗은 팔 + 붉은 띠 + 꼭지
  {
    const p = new Part();
    p.cyl(0.11, 0.15, 6.9, C.woodDark, 0, 3.45, 0, 7);
    p.rbox(0.5, 0.24, 0.5, 0.06, C.stone, 0, 0.12, 0);
    p.box(0.24, 0.22, 0.24, C.vermilion, 0, 6.62, 0);
    p.box(1.0, 0.085, 0.085, C.woodDark, 0.46, 6.42, 0); // 팔(+x) — 인스턴스 회전으로 도로 쪽
    p.box(0.07, 0.3, 0.07, C.woodDark, 0.9, 6.28, 0);
    p.blob([0, 7.02, 0], 0.12, 0.2, 0.12, C.gold, 6, 3);
    parts.post = p;
  }
  // 2) 등롱 줄 밧줄은 streetPartGeometry 인스턴스가 아니라 luoyangHeroPart 의 Part.tube 현수선으로 굽는다.
  // 3) 등롱 발광체 (호박/붉은 두 재질로 각각 인스턴싱)
  {
    const p = new Part();
    p.blob([0, 0, 0], 0.2, 0.25, 0.2, 0xffffff, 8, 5);
    parts.bulb = p;
  }
  // 4) 등롱 상하 캡 (나무 테)
  {
    const p = new Part();
    p.box(0.26, 0.05, 0.26, C.woodDark, 0, 0.25, 0);
    p.box(0.2, 0.05, 0.2, C.woodDark, 0, -0.25, 0);
    p.cyl(0.02, 0.02, 0.2, C.woodDark, 0, 0.37, 0, 4);
    parts.cap = p;
  }
  // 5) 시장 좌판 차양 천 (흰 계열 — instanceColor 로 비단·천 4색)
  {
    const p = new Part();
    p.box(3.4, 0.06, 1.9, C.clothWhite, 0, 2.32, 0, [-0.14, 0, 0]); // 앞(+z)이 살짝 높게
    p.box(3.4, 0.2, 0.04, 0xe6e6e6, 0, 2.12, 0.94, [0, 0, 0]); // 앞 처마 천
    p.box(0.06, 0.34, 0.7, 0xd8d8d8, -1.68, 2.2, 0.58); // 옆 처마
    p.box(0.06, 0.34, 0.7, 0xd8d8d8, 1.68, 2.2, 0.58);
    parts.stallCloth = p;
  }
  // 6) 시장 좌판 목조: 기둥 4 + 판대 + 선반
  {
    const p = new Part();
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      p.box(0.09, 2.3, 0.09, 0xd8cfc0, sx * 1.5, 1.15, sz * 0.74);
    p.box(3.1, 0.1, 0.86, 0xe6dccb, 0, 0.82, 0.32);
    p.box(2.9, 0.72, 0.07, 0xd2c6b2, 0, 0.44, -0.02);
    p.box(3.0, 0.07, 0.1, 0xd8cfc0, 0, 2.24, 0.74);
    p.box(3.0, 0.07, 0.1, 0xd8cfc0, 0, 2.24, -0.74);
    parts.stallWood = p;
  }
  // 7) 술독/나무통
  {
    const p = new Part();
    p.lathe([[0.29, 0], [0.36, 0.06], [0.39, 0.3], [0.39, 0.56], [0.33, 0.8], [0.26, 0.86], [0.2, 0.86]],
      0xffffff, { x: 0, y: 0, z: 0, seg: 9 });
    p.cyl(0.395, 0.395, 0.05, 0xcfcfcf, 0, 0.3, 0, 9);
    p.cyl(0.39, 0.39, 0.05, 0xcfcfcf, 0, 0.6, 0, 9);
    parts.barrel = p;
  }
  // 8) 곡물 포대
  {
    const p = new Part();
    p.rbox(0.66, 0.46, 0.48, 0.12, 0xffffff, 0, 0.23, 0);
    p.box(0.2, 0.1, 0.12, 0xdddddd, 0, 0.48, 0); // 묶은 입
    parts.sack = p;
  }
  // 9) 나무 상자
  {
    const p = new Part();
    p.box(0.64, 0.52, 0.64, 0xffffff, 0, 0.26, 0);
    for (const sy of [0.05, 0.47]) {
      p.box(0.68, 0.06, 0.68, 0xcfcfcf, 0, sy, 0);
    }
    parts.crate = p;
  }
  // 10) 도자기 항아리/화분
  {
    const p = new Part();
    p.lathe([[0.16, 0], [0.27, 0.1], [0.31, 0.32], [0.24, 0.52], [0.19, 0.58], [0.23, 0.64]], 0xffffff, { x: 0, y: 0, z: 0, seg: 9 });
    parts.jar = p;
  }
  // 11-12) 테마 식물 변주: 잎(줄기) 파트 + 꽃 파트 — 낙양·서안 모란, 개봉 국화, 항주 연꽃·대나무·매화
  const plantLeaf = (kind) => {
    const p = new Part();
    if (kind === "chrysanthemum") {
      p.blob([0, 0.36, 0], 0.56, 0.34, 0.52, 0xffffff, 7, 4);
      p.blob([0.32, 0.28, 0.18], 0.32, 0.24, 0.3, 0xf2f2f2, 6, 3);
      p.blob([-0.3, 0.26, -0.2], 0.3, 0.22, 0.3, 0xf0f0f0, 6, 3);
    } else if (kind === "lotus") {
      p.blob([0, 0.24, 0], 0.72, 0.14, 0.66, 0xffffff, 7, 2);
      p.blob([0.36, 0.2, 0.18], 0.36, 0.11, 0.32, 0xf0f0f0, 6, 2);
      p.blob([-0.3, 0.2, -0.24], 0.32, 0.11, 0.3, 0xf2f2f2, 6, 2);
    } else if (kind === "bamboo") {
      p.cyl(0.04, 0.055, 1.7, 0xffffff, 0, 0.85, 0, 6);
      p.cyl(0.035, 0.045, 1.35, 0xf2f2f2, 0.16, 0.67, 0.08, 5);
      p.cyl(0.03, 0.04, 1.5, 0xf0f0f0, -0.14, 0.75, -0.06, 5);
      p.blob([0.12, 1.62, 0.04], 0.34, 0.1, 0.24, 0xffffff, 5, 2);
      p.blob([-0.16, 1.42, -0.06], 0.3, 0.09, 0.22, 0xf6f6f6, 5, 2);
      p.blob([0.02, 1.05, 0.1], 0.26, 0.08, 0.18, 0xf0f0f0, 4, 2);
    } else if (kind === "plum") {
      p.cyl(0.055, 0.085, 0.52, 0xffffff, 0, 0.26, 0, 6);
      p.cyl(0.03, 0.045, 0.42, 0xf0f0f0, 0.16, 0.52, 0.04, 5, [0, 0, -0.95]);
      p.cyl(0.026, 0.04, 0.38, 0xf2f2f2, -0.15, 0.5, -0.03, 5, [0, 0, 0.9]);
    } else { // peony (낙양·서안) — 레거시 그대로
      p.blob([0, 0.44, 0], 0.62, 0.42, 0.58, 0xffffff, 7, 4);
      p.blob([0.36, 0.34, 0.2], 0.36, 0.28, 0.34, 0xf2f2f2, 6, 3);
      p.blob([-0.34, 0.32, -0.22], 0.34, 0.26, 0.34, 0xf0f0f0, 6, 3);
    }
    return p;
  };
  const plantBloom = (kind) => {
    const p = new Part();
    if (kind === "chrysanthemum") {
      p.blob([0, 0, 0], 0.19, 0.15, 0.19, 0xffffff, 5, 3);
      p.blob([0.14, -0.03, 0.02], 0.1, 0.09, 0.1, 0xf2f2f2, 4, 2);
      p.blob([-0.12, -0.03, 0.08], 0.1, 0.09, 0.1, 0xf2f2f2, 4, 2);
      p.blob([0.02, -0.03, -0.14], 0.1, 0.09, 0.1, 0xf2f2f2, 4, 2);
      p.blob([0, 0.08, 0], 0.09, 0.08, 0.09, 0xfafafa, 4, 2);
    } else if (kind === "lotus") {
      p.blob([0, 0.05, 0], 0.1, 0.11, 0.1, 0xf6f6f6, 5, 2);
      for (let k = 0; k < 5; k++) {
        const a = k * (Math.PI * 2 / 5);
        p.blob([Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14], 0.1, 0.12, 0.07, 0xffffff, 4, 2);
      }
    } else if (kind === "plum") {
      p.blob([0.22, 0.02, 0.04], 0.12, 0.1, 0.12, 0xffffff, 4, 2);
      p.blob([0.34, -0.08, 0.05], 0.09, 0.08, 0.09, 0xf6f6f6, 4, 2);
      p.blob([-0.2, -0.1, -0.02], 0.11, 0.09, 0.11, 0xffffff, 4, 2);
      p.blob([0.02, 0.08, 0.06], 0.09, 0.08, 0.09, 0xf2f2f2, 4, 2);
      p.blob([-0.08, -0.2, -0.03], 0.08, 0.07, 0.08, 0xffffff, 4, 2);
    } else { // peony — 레거시 그대로
      p.blob([0, 0, 0], 0.21, 0.17, 0.21, 0xffffff, 6, 3);
      p.blob([0, 0.07, 0], 0.12, 0.1, 0.12, 0xffffff, 5, 2);
    }
    return p;
  };
  (theme.plantVariants || [{ kind: "peony", blooms: true }]).forEach((pv, v) => {
    const suffix = v === 0 ? "" : `_${v}`;
    parts[`peonyLeaf${suffix}`] = plantLeaf(pv.kind);
    if (pv.blooms) parts[`peonyBloom${suffix}`] = plantBloom(pv.kind);
  });
  // 13) 대나무 의자
  {
    const p = new Part();
    p.box(0.5, 0.055, 0.48, 0xffffff, 0, 0.45, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      p.cyl(0.03, 0.035, 0.45, 0xf0f0f0, sx * 0.21, 0.225, sz * 0.2, 5);
    p.box(0.05, 0.52, 0.05, 0xf0f0f0, -0.21, 0.72, -0.21);
    p.box(0.05, 0.52, 0.05, 0xf0f0f0, 0.21, 0.72, -0.21);
    p.box(0.5, 0.08, 0.04, 0xffffff, 0, 0.94, -0.21);
    p.box(0.5, 0.06, 0.04, 0xf0f0f0, 0, 0.74, -0.21);
    parts.chair = p;
  }
  // 14) 대나무 탁자
  {
    const p = new Part();
    p.box(0.92, 0.06, 0.62, 0xffffff, 0, 0.52, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      p.cyl(0.035, 0.04, 0.5, 0xf0f0f0, sx * 0.4, 0.25, sz * 0.25, 5);
    p.box(0.8, 0.05, 0.05, 0xf0f0f0, 0, 0.3, 0.25);
    p.box(0.8, 0.05, 0.05, 0xf0f0f0, 0, 0.3, -0.25);
    parts.table = p;
  }
  // 15) 손수레 (긴 축 = z, 바퀴 포함)
  {
    const p = new Part();
    p.box(0.98, 0.12, 1.85, 0xffffff, 0, 0.62, 0);
    p.box(0.06, 0.34, 1.85, 0xe6e6e6, -0.49, 0.82, 0);
    p.box(0.06, 0.34, 1.85, 0xe6e6e6, 0.49, 0.82, 0);
    p.box(0.06, 0.07, 0.95, 0xf0f0f0, -0.34, 0.72, 1.36);
    p.box(0.06, 0.07, 0.95, 0xf0f0f0, 0.34, 0.72, 1.36);
    p.box(0.08, 0.42, 0.08, 0xf0f0f0, -0.36, 0.21, -0.76);
    p.box(0.08, 0.42, 0.08, 0xf0f0f0, 0.36, 0.21, -0.76);
    for (const sx of [-1, 1]) {
      p.cyl(0.44, 0.44, 0.1, 0x4a4038, sx * 0.56, 0.44, 0.1, 10, [0, 0, Math.PI / 2]);
      p.cyl(0.12, 0.12, 0.16, 0x8a7a66, sx * 0.56, 0.44, 0.1, 7, [0, 0, Math.PI / 2]);
    }
    parts.cart = p;
  }
  return parts;
}

// ---------- 병합(단일 메시) 지오메트리 헬퍼 ----------
// gable(맞배) 지붕: 용마루가 z축 방향으로 달리고 gable 판이 ±z 를 본다.
export function addGableRoof(part, cx, cy, cz, w, depth, rise, tile, trim = null) {
  const half = w / 2;
  const len = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    part.box(len, 0.13, depth, tile, cx + s * half / 2, cy + rise / 2, cz, [0, 0, -s * ang]);
    if (trim != null)
      part.box(len, 0.07, depth + 0.04, trim, cx + s * half / 2, cy + rise / 2 - 0.11, cz, [0, 0, -s * ang]);
  }
  part.box(0.22, 0.18, depth + 0.12, tile, cx, cy + rise + 0.08, cz);
}

// 사방으로 처마를 내는 지붕 띠(겹처마/스커트). w×d 벽면에서 ext 만큼 내려앉으며 drop.
export function addSkirtRoof(part, cx, cy, cz, w, d, ext, drop, tile) {
  const slant = Math.hypot(ext, drop);
  const angX = Math.atan2(drop, ext);
  // 앞(+z)·뒤(-z)
  for (const s of [-1, 1])
    part.box(w + 2 * ext, 0.13, slant, tile, cx, cy - drop / 2, cz + s * (d / 2 + ext / 2), [s * angX, 0, 0]);
  // 좌·우
  for (const s of [-1, 1])
    part.box(slant, 0.13, d + 2 * ext * 0.84, tile, cx + s * (w / 2 + ext / 2), cy - drop / 2, cz, [0, 0, -s * angX]);
}

// ---------- 대도시 대로 생활 계획 (도시 테마 공용) ----------
export function avenueStreetPlan(layout, theme) {
  if (!layout || !theme || layout.id !== theme.id) return null;
  const T = theme;
  const occ = cityDressOccupancy(layout);
  const generic = cityDressPlan(layout, theme.id) || {};
  const genericCircles = [];
  for (const k of Object.keys(generic)) for (const it of generic[k])
    genericCircles.push([it.x, it.z, DRESS_RADIUS[k] ?? 0.8]);
  const B = layout.bounds;
  const rng = rngOf(seedOf(theme.seed));
  const rnd = (a = 0, b = 1) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];

  const placed = []; // [x, z, r]
  const rectHit = (q, x, z, r) => x > q[0] - r && x < q[1] + r && z > q[2] - r && z < q[3] + r;
  const circleHit = (q, x, z, r) => { const dx = x - q[0], dz = z - q[1], rr = q[2] + r; return dx * dx + dz * dz < rr * rr; };
  // 광장 포장(짧고 넓은 도로)은 소품을 허용하되, 대로·골목 도로 사각형은 옵션으로 지정한 도로만
  // 예외로 뺀다(생활 벨트가 그 도로 가장자리 포장 위에 서기 때문). 가운데 통행로는 호출부에서 보장한다.
  const isPlaza = (rd) => Math.min(rd.w, rd.d) >= 26 && Math.max(rd.w, rd.d) <= 140;
  const pad = 0.55;
  const rectOfRoad = (rd) => [rd.x - rd.w / 2 - pad, rd.x + rd.w / 2 + pad, rd.z - rd.d / 2 - pad, rd.z + rd.d / 2 + pad];
  const skipRects = new Set();
  for (const rd of layout.roads || []) if (isPlaza(rd)) skipRects.add(rectOfRoad(rd).join(","));
  const roadKey = (rd) => rectOfRoad(rd).join(",");
  const free = (x, z, r, opts = {}) => {
    if (x < B.minX + 4 || x > B.maxX - 4 || z < B.minZ + 4 || z > B.maxZ - 4) return false;
    for (const q of T.protect || []) // 도시별 보호 구역(항주 낚시터·잔교): 소품·충돌체 통째로 비움
      if (rectHit([q.minX, q.maxX, q.minZ, q.maxZ], x, z, r)) return false;
    const extraSkip = opts.skipRoad ? roadKey(opts.skipRoad) : null;
    for (const q of occ.rects) {
      const k = q.join(",");
      if (skipRects.has(k)) continue;           // 광장 포장은 허용
      if (extraSkip && k === extraSkip) continue; // 이 소품이 서는 도로 가장자리
      if (rectHit(q, x, z, r)) return false;
    }
    // NPC 동선 회랑(반지름 정확히 2.2)만 routeSlack 만큼 덜어낸다 — 충돌 없는 얕은 장식·가는 기둥이
    // NPC 걷는 줄에서 1m 안팎만 비키면 되도록(도시 장식 전체 기준 2.2m 는 나무·화분 등 통짜 소품 기준).
    // 새 도시는 테마 routeSlack 을 하한으로 함께 쓴다(좁은 대로 가장자리 NPC 줄 사이에 생활 벨트를 앉히려고).
    const slack = Math.max(opts.routeSlack || 0, T.routeSlack || 0);
    for (const q of occ.circles) {
      if (slack && q[2] === 2.2) {
        const dx = x - q[0], dz = z - q[1], rr = Math.max(0.2, q[2] - slack + r);
        if (dx * dx + dz * dz < rr * rr) return false;
      } else if (circleHit(q, x, z, r)) return false;
    }
    for (const q of genericCircles) if (circleHit(q, x, z, r)) return false;
    for (const q of placed) if (circleHit(q, x, z, r)) return false;
    return true;
  };

  const plan = {
    version: theme.version,
    strings: [], posts: [], ropes: [], bulbs: [], lights: [],
    arches: [], stalls: [], barrels: [], sacks: [], crates: [], jars: [],
    peonies: [], blooms: [], chairs: [], tables: [], carts: [],
    benches: [], stoneLanterns: [], wells: [], boards: [], colliders: [],
  };
  const addColliderCircle = (x, z, r, top) =>
    plan.colliders.push({ type: "circle", x: R2(x), z: R2(z), r: r2p(r), top: r2p(top) });
  const addColliderBox = (x, z, w, d, top, rot = 0) => {
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    plan.colliders.push({ type: "box", x: R2(x), z: R2(z), w: r2p(c * w + s * d), d: r2p(s * w + c * d), top: r2p(top) });
  };

  const roads = layout.roads || [];
  // 대로 축: 긴 남북 대로(폭 avenueMinW 이상·길이 400m 이상). 양주처럼 대운하 양쪽에 두 줄인 도시는 둘 다 생활화한다.
  const axes = roads.filter((r) => r.w >= T.avenueMinW && r.w <= 40 && r.d >= 400)
    .sort((a, b) => Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
  const avenue = axes[0] || null;
  const AVE_FALLBACK = { x: 0, z: -2.8, w: 30.8, d: 532 };
  const avenueList = axes.length ? axes : [AVE_FALLBACK];
  const aveXs = avenueList.map((a) => a.x);
  // 대로 중심선까지의 거리(한 줄이면 |x| 그대로 — 1차 도시 픽셀 동일)
  const distCenter = (x) => { let m = Infinity; for (const ax of aveXs) { const d = Math.abs(x - ax); if (d < m) m = d; } return m; };
  // 대로를 가로지르는 횡단길(진입로·광장 아님) — 새 도시는 교차로에 기둥·등롱 줄이 서지 않게 비운다
  const crossingOf = (ax) => roads.filter((r) => Math.abs(r.x - ax) < 1 && r.w >= 40 && r.d <= 30);
  // 안쪽 도성문(횡단 성벽) 위치 — 등롱 줄이 문루를 가로지르지 않게 비운다.
  // 교차로를 비우는 새 도시는 이름 있는 궁성문(금릉 황성문 등)도 포함한다.
  const wallGatesOf = (ax) => (layout.elements || []).filter((e) => e.kind === "gate" &&
    (T.crossClear ? Math.abs(e.x - ax) < 1 : (!e.sign && Math.abs(e.x) < 1))).map((e) => e.z);
  let AVE = avenueList[0];

  // ---- 1) 머리 위 등롱 줄 (대로 양옆 기둥 → 밧줄 → 등롱) — 대로 축마다 ----
  // 기둥은 대로 가장자리 포장 안쪽(연석에서 0.55m 안)에 세운다 — 통행로(가운데 22m+)·NPC 동선과 겹치지 않게.
  const postOffsets = T.postOffsets || [-0.55];
  const archDz = T.archZ ? [0, 3, -3, 6, -6, 9, -9, 12, -12]
    : (() => { const a = []; for (let d = 0; d <= 48; d += 2) { a.push(d); if (d) a.push(-d); } return a; })();
  for (const AV of avenueList) {
    const aveHalf = AV.w / 2, aveZ0 = AV.z - AV.d / 2, aveZ1 = AV.z + AV.d / 2, aveX = AV.x;
    const stringZ = []; // 대로 축마다 따로 — 두 대로 도시(양주)도 양쪽에 등롱 줄이 고루 걸린다
    const postXs = postOffsets.map((d) => aveHalf + d);
    const crossingRoads = crossingOf(aveX);
    const wallGates = wallGatesOf(aveX);
    // 낙양 파일럿과 같은 식으로 경계에서 줄 범위를 잡는다(낙양 -226~196 그대로).
    const strLo = Math.max(aveZ0 + 34, B.minZ + 68);
    const strHi = Math.min(aveZ1 - 40, B.maxZ - 98);
    const crossOk = (v) => !T.crossClear || crossingRoads.every((cr) => Math.abs(v - cr.z) >= cr.d / 2 + 1.2);
    {
      let z = strLo;
      while (z < strHi) {
        const zz = z + rnd(-1.8, 1.8);
        let ok = Math.abs(zz) >= 27 && crossOk(zz) && wallGates.every((gz) => Math.abs(zz - gz) >= 9) &&
          stringZ.every((s) => Math.abs(s - zz) >= 15);
        let zTry = zz;
        if (!ok && Math.abs(zz) < 27) { zTry = zz < 0 ? -27.5 : 27.5; ok = stringZ.every((s) => Math.abs(s - zTry) >= 15) && wallGates.every((gz) => Math.abs(zTry - gz) >= 9) && crossOk(zTry); }
        if (ok) {
          let zz2 = zTry, found = false, chosenX = postXs[0];
          for (const dz of [0, 2.2, -2.2, 4.4, -4.4, 6.6, -6.6]) {
            const zc = zTry + dz;
            for (const px of postXs) {
              if (free(aveX - px, zc, 0.55, { skipRoad: AV, routeSlack: 1.35 }) && free(aveX + px, zc, 0.55, { skipRoad: AV, routeSlack: 1.35 }) &&
                  wallGates.every((gz) => Math.abs(zc - gz) >= 9) && Math.abs(zc) >= 26 && crossOk(zc)) { zz2 = zc; chosenX = px; found = true; break; }
            }
            if (found) break;
          }
          if (found) {
            stringZ.push(zz2);
            const idx = plan.strings.length;
            const red = idx % 2 === 1;
            plan.posts.push({ x: R2(aveX - chosenX), z: R2(zz2), rot: 0 }, { x: R2(aveX + chosenX), z: R2(zz2), rot: Math.PI });
            placed.push([aveX - chosenX, zz2, 1.15], [aveX + chosenX, zz2, 1.15]);
            addColliderCircle(aveX - chosenX, zz2, 0.2, 6.9); addColliderCircle(aveX + chosenX, zz2, 0.2, 6.9);
            // 밧줄: 팔 끝 → 처짐 있는 매끈한 현수선(24분할 곡선 점) — 8토막 직선 봉의 계단 현상 제거
            const x0 = aveX - (chosenX - 0.9), x1 = aveX + (chosenX - 0.9), y0 = 6.44, sag = 0.95, N = ROPE_SEGMENTS;
            const ropeY = (t) => y0 - sag * (1 - (2 * t - 1) ** 2);
            const pts = [];
            for (let k = 0; k <= N; k++) {
              const t = k / N;
              pts.push([R2(x0 + (x1 - x0) * t), R2(ropeY(t)), R2(zz2)]);
            }
            plan.ropes.push({ z: R2(zz2), x0: R2(x0), x1: R2(x1), y0, sag, seg: N, points: pts, red });
            // 등롱은 양옆으로 벌린다: 정면 3인칭 시야 중앙(|x| < 3.5m)을 비워 주인공 머리·천당을 가리지 않게
            const nL = 8;
            let bulbCount = 0;
            for (let k = 0; k < nL; k++) {
              const t = (k + 0.5) / nL;
              const lx = x0 + (x1 - x0) * t, ly = ropeY(t) - 0.46;
              if (Math.abs(lx - aveX) < CENTER_CLEAR_HALF) continue;
              plan.bulbs.push({ x: R2(lx), y: R2(ly), z: R2(zz2), red, s: 0.92, cap: true });
              bulbCount++;
            }
            plan.strings.push({ z: R2(zz2), x0: R2(x0), x1: R2(x1), y0, sag, red, bulbs: bulbCount });
            if (idx % 2 === 0 && plan.lights.length < T.maxStringLights) // 점광원 풀 앵커(글로우 점): 줄마다 하나씩, 두 줄 걸러
              plan.lights.push({ x: R2(aveX), y: 5.55, z: R2(zz2), color: red ? T.bulb.red : 0xffa64a, strength: 1.35, dist: 15 });
          }
        }
        z += T.stringGap + rnd(-T.stringJitter, T.stringJitter);
      }
    }
    // 아치가 설 자리: 남쪽 대로 입구(광장 앞)와 북쪽 관아 앞
    const archX = aveHalf + 1.35; // 도로 가장자리 밖 잔디(연석 1.35m 밖) — 차로 침범 0
    const archSpots = [];
    for (const zBase of (T.archZ || [B.maxZ - 90, B.minZ + 72])) {
      for (const dz of archDz) {
        const zc = zBase + dz;
        if (Math.abs(zc) < 26 || stringZ.some((s) => Math.abs(s - zc) < (T.archZ ? 5.5 : 2.5)) || wallGates.some((g) => Math.abs(g - zc) < 10)) continue;
        if (free(aveX - archX, zc, 0.72, { routeSlack: 1.0 }) && free(aveX + archX, zc, 0.72, { routeSlack: 1.0 })) { archSpots.push(zc); break; }
      }
    }
    for (const zc of archSpots) {
      plan.arches.push({ x: R2(aveX), z: R2(zc), rot: 0, span: R2(archX * 2), pillarX: R2(archX) });
      placed.push([aveX - archX, zc, 2.4], [aveX + archX, zc, 2.4]);
      addColliderCircle(aveX - archX, zc, 0.45, 7.2); addColliderCircle(aveX + archX, zc, 0.45, 7.2);
      // 패루 문루 아래 매다는 등롱 2개(들보 중앙 좌우) — 중앙 시야(|x| < 3.5m)는 비운다
      for (const bx of [-4.4, 4.4]) {
        plan.bulbs.push({ x: R2(aveX + bx), y: 5.85, z: R2(zc), red: false, s: 1.25, cap: true });
        plan.bulbs.push({ x: R2(aveX + bx * 2.1), y: 5.85, z: R2(zc), red: true, s: 1.1, cap: true });
      }
      if (plan.lights.length < T.maxLights) plan.lights.push({ x: R2(aveX), y: 5.6, z: R2(zc), color: 0xffa64a, strength: 1.6, dist: 17 });
    }
  }
  const nearArch = (z, ax = null) => plan.arches.some((a) => Math.abs(a.z - z) < 3.6 && (ax == null || Math.abs((a.x || 0) - ax) < 0.01));

  // ---- 2) 대로 양옆 생활 벨트 (가장자리 3.0m 띠, 가운데 21m+ 통행로는 비움) ----
  const STALL_COLORS = T.stallColors; // 도시 테마: 낙양 주홍·쪽빛·황금·쪽빛 초록 / 개봉 오색 비단 / 서안 주홍·청회·황토 / 항주 옥빛·연분홍·상아
  const WOOD_COLORS = T.woodColors;
  const BARREL_COLORS = T.barrelColors;
  const SACK_COLORS = T.sackColors;
  const CRATE_COLORS = T.crateColors;
  const JAR_COLORS = T.jarColors;
  const LEAF_COLORS = T.leafColors;
  const BLOOM_COLORS = T.bloomColors;
  const CART_COLORS = T.cartColors;
  const CHAIR_COLORS = T.chairColors;
  const PV = T.plantVariants || [{ kind: "peony", blooms: true }];
  const pickPlantVariant = () => (PV.length > 1 ? Math.floor(rng() * PV.length) : 0);
  const plantLeafList = (kind) => (kind === "plum" ? (T.plumWoodColors || LEAF_COLORS)
    : kind === "maple" ? (T.mapleColors || [0xb8402a, 0xc8542a, 0xd07a38]) : LEAF_COLORS);

  const putGoods = (gx, gz, kind) => {
    const r = kind === "barrel" ? 0.42 : kind === "sack" ? 0.36 : kind === "crate" ? 0.36 : 0.34;
    if (!free(gx, gz, r)) return false;
    placed.push([gx, gz, r]);
    if (kind === "barrel") plan.barrels.push({ x: R2(gx), z: R2(gz), color: pick(BARREL_COLORS), s: R2(rnd(0.85, 1.1)), rot: R2(rnd(0, 6.28)) });
    else if (kind === "sack") plan.sacks.push({ x: R2(gx), z: R2(gz), color: pick(SACK_COLORS), rot: Math.round(pick([0, 1, 2, 3]) * Math.PI / 2 * 100) / 100 });
    else if (kind === "crate") plan.crates.push({ x: R2(gx), z: R2(gz), color: pick(CRATE_COLORS), rot: Math.round(pick([0, 1, 2, 3]) * Math.PI / 2 * 100) / 100, s: R2(rnd(0.85, 1.15)), stack: rng() < 0.3 });
    else plan.jars.push({ x: R2(gx), z: R2(gz), color: pick(JAR_COLORS), s: R2(rnd(0.9, 1.3)) });
    return true;
  };
  const putGoodsCluster = (cx, cz, kinds, spread = 0.85, opt = {}) => {
    let n = 0;
    for (const k of kinds) {
      for (let t = 0; t < 5; t++) {
        const a = rnd(0, Math.PI * 2), d = rnd(0.1, spread);
        const gx = cx + Math.cos(a) * d * 0.75, gz = cz + Math.sin(a) * d * 1.5;
        if (opt.skipRoad) {
          if (distCenter(gx) - 0.45 < T.centerClear) continue;
          const r = k === "barrel" ? 0.42 : k === "sack" ? 0.36 : k === "crate" ? 0.36 : 0.34;
          if (!free(gx, gz, r, { ...opt, routeSlack: 0.9 })) continue;
          placed.push([gx, gz, r]);
          if (k === "barrel") plan.barrels.push({ x: R2(gx), z: R2(gz), color: pick(BARREL_COLORS), s: R2(rnd(0.85, 1.1)), rot: R2(rnd(0, 6.28)) });
          else if (k === "sack") plan.sacks.push({ x: R2(gx), z: R2(gz), color: pick(SACK_COLORS), rot: Math.round(pick([0, 1, 2, 3]) * Math.PI / 2 * 100) / 100 });
          else if (k === "crate") plan.crates.push({ x: R2(gx), z: R2(gz), color: pick(CRATE_COLORS), rot: Math.round(pick([0, 1, 2, 3]) * Math.PI / 2 * 100) / 100, s: R2(rnd(0.85, 1.15)), stack: rng() < 0.3 });
          else plan.jars.push({ x: R2(gx), z: R2(gz), color: pick(JAR_COLORS), s: R2(rnd(0.9, 1.3)) });
          n++; break;
        }
        if (putGoods(gx, gz, k)) { n++; break; }
      }
    }
    return n;
  };
  const putPeonyBed = (cx, cz, big = true, opt = { skipRoad: AVE, routeSlack: 0.9 }) => {
    const r = big ? 1.55 : 1.15;
    if (distCenter(cx) - r < T.centerClear) return false;
    if (!free(cx, cz, r, opt)) return false;
    placed.push([cx, cz, r]);
    const nb = big ? 5 + Math.floor(rng() * 3) : 3;
    const multi = PV.length > 1;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + rnd(-0.3, 0.3);
      const rr = rnd(0.25, big ? 0.8 : 0.5);
      const px = cx + Math.cos(a) * rr * 0.85, pz = cz + Math.sin(a) * rr * 1.5;
      const sc = R2(rnd(0.82, 1.18));
      const v = pickPlantVariant();
      const kind = PV[v].kind;
      const leaf = { x: R2(px), z: R2(pz), s: sc, color: pick(plantLeafList(kind)), rot: R2(rnd(0, 6.28)) };
      if (multi) leaf.v = v;
      plan.peonies.push(leaf);
      if (!PV[v].blooms) continue;
      const fcount = 2 + Math.floor(rng() * 2);
      for (let f = 0; f < fcount; f++) {
        const fa = rnd(0, 6.28), fr = rnd(0.1, 0.4);
        const bl = { x: R2(px + Math.cos(fa) * fr), y: R2(0.66 * sc + rnd(0.02, 0.2)), z: R2(pz + Math.sin(fa) * fr),
          color: pick(BLOOM_COLORS), s: R2(rnd(0.85, 1.3) * sc) };
        if (multi) bl.v = v;
        plan.blooms.push(bl);
      }
    }
    return true;
  };
  const putPottedPeony = (cx, cz, opt = { skipRoad: AVE, routeSlack: 0.9 }) => {
    if (distCenter(cx) - 0.6 < T.centerClear) return false;
    if (!free(cx, cz, 0.6, opt)) return false;
    placed.push([cx, cz, 0.6]);
    plan.jars.push({ x: R2(cx), z: R2(cz), color: pick([0xe8e2d2, 0x8fb0a8]), s: 1.45 });
    const multi = PV.length > 1;
    const v = pickPlantVariant();
    const kind = PV[v].kind;
    const leaf = { x: R2(cx), z: R2(cz), y: 0.62, s: 0.72, color: pick(plantLeafList(kind)), rot: R2(rnd(0, 6.28)) };
    if (multi) leaf.v = v;
    plan.peonies.push(leaf);
    if (!PV[v].blooms) return true;
    for (let f = 0; f < 3; f++) {
      const fa = rnd(0, 6.28), fr = rnd(0.08, 0.3);
      const bl = { x: R2(cx + Math.cos(fa) * fr), y: R2(1.24 + rnd(0, 0.12)), z: R2(cz + Math.sin(fa) * fr),
        color: pick(BLOOM_COLORS), s: R2(rnd(0.75, 1.0)) };
      if (multi) bl.v = v;
      plan.blooms.push(bl);
    }
    return true;
  };
  const putStallAt = (x, cz, sx) => {
    const rot = sx > 0 ? -Math.PI / 2 : Math.PI / 2; // 손님 쪽(+z)이 도로 가운데
    if (distCenter(x) - 1.75 < T.centerClear) return false;
    if (!free(x, cz, 1.75, { skipRoad: AVE })) return false;
    placed.push([x, cz, 1.75]);
    plan.stalls.push({ x: R2(x), z: R2(cz), rot: Math.round(rot * 1000) / 1000, color: pick(STALL_COLORS), wood: pick(WOOD_COLORS), variant: Math.floor(rng() * 4) });
    addColliderBox(x, cz, 1.9, 3.4, 2.4, rot);
    // 좌판 옆 상품 (도로 쪽/뒤쪽)
    const kinds = [["sack", "crate"], ["barrel", "jar"], ["crate", "jar", "sack"], ["barrel", "sack"]][Math.floor(rng() * 4)];
    for (let k = 0; k < kinds.length; k++) {
      const gz = cz + (k === 0 ? 2.25 : -2.25) + rnd(-0.25, 0.25);
      const gx = x + sx * rnd(-0.45, 0.2);
      putGoods(gx, gz, kinds[k]);
    }
    return true;
  };
  const putBench = (x, z, rot, opt = { skipRoad: AVE }) => {
    if (distCenter(x) - 1.0 < T.centerClear) return false;
    if (!free(x, z, 1.05, opt)) return false;
    placed.push([x, z, 1.05]);
    plan.benches.push({ x: R2(x), z: R2(z), rot: R2(rot) });
    addColliderBox(x, z, 1.8, 0.5, 0.55, rot);
    return true;
  };
  const putTableSet = (x, z, rot, opt = { skipRoad: AVE }) => {
    if (distCenter(x) - 1.2 < T.centerClear) return false;
    if (!free(x, z, 1.25, opt)) return false;
    placed.push([x, z, 1.25]);
    plan.tables.push({ x: R2(x), z: R2(z), rot: R2(rot), color: pick(CHAIR_COLORS) });
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const off of [-0.86, 0.86]) {
      const cx = x + s * off, cz = z + c * off;
      plan.chairs.push({ x: R2(cx), z: R2(cz), rot: R2(off < 0 ? rot + Math.PI / 2 : rot - Math.PI / 2), color: pick(CHAIR_COLORS) });
    }
    addColliderCircle(x, z, 0.62, 0.6);
    return true;
  };
  const putCart = (x, cz, opt = { skipRoad: AVE }) => {
    if (distCenter(x) - 1.25 < T.centerClear) return false;
    if (!free(x, cz, 1.3, opt)) return false;
    placed.push([x, cz, 1.3]);
    plan.carts.push({ x: R2(x), z: R2(cz), rot: Math.round((rnd(-0.25, 0.25) + (rng() < 0.5 ? 0 : Math.PI)) * 100) / 100, color: pick(CART_COLORS) });
    return true;
  };
  // 돌석등 한 기(생활 벨트·광장 공용) — 발광체는 인스턴스 둥근 등롱(stone)이 맡는다
  const putAvenueLantern = (x, z, opt = { skipRoad: AVE, routeSlack: 0.9 }) => {
    if ((T.maxStoneLanterns ?? Infinity) <= plan.stoneLanterns.length) return false;
    if (distCenter(x) - 0.8 < T.centerClear) return false;
    if (!free(x, z, 0.8, opt)) return false;
    placed.push([x, z, 0.8]);
    plan.stoneLanterns.push({ x: R2(x), z: R2(z) });
    addColliderCircle(x, z, 0.45, 2.0);
    plan.bulbs.push({ x: R2(x), y: 1.58, z: R2(z), red: false, s: 0.95, cap: false, stone: true });
    if (plan.stoneLanterns.length <= 4 && plan.lights.length < T.maxLights)
      plan.lights.push({ x: R2(x), y: 1.7, z: R2(z), color: 0xffb060, strength: 1.15, dist: 11 });
    return true;
  };

  // 광장 판정(연무장 광장 제외) — 4b 대로변 석정·게시판 대체 배치와 4) 광장 포인트가 함께 쓴다.
  const arenas = (layout.elements || []).filter((e) => e.kind === "arena");
  const isArenaPlaza = (r) => arenas.some((a) =>
    Math.abs(r.x - a.x) < (r.w + (a.w || 0)) / 2 + 2 && Math.abs(r.z - a.z) < (r.d + (a.d || 0)) / 2 + 2);
  const plazas = roads.filter((r) => isPlaza(r) && !isArenaPlaza(r));

  // ---- 4b) 광장 도로가 없는 도시(양주·금릉): 대로 가장자리 생활 벨트에 석정·게시판을 띄엄띄엄 놓는다 ----
  // (결정론적 스캔·rng 미사용 — 광장이 있는 1차 도시는 이 가지에 닿지 않아 계획이 그대로다)
  if (!plazas.length && T.skipOwnRoad) {
    const targets = [["well", [0.24, 0.72]], ["board", [0.14, 0.46, 0.82]]];
    for (const AV of avenueList) {
      const aveHalf = AV.w / 2, aveZ0 = AV.z - AV.d / 2, aveZ1 = AV.z + AV.d / 2, aveX = AV.x;
      const z0 = Math.max(aveZ0 + 52, B.minZ + 78), z1 = Math.min(aveZ1 - 56, B.maxZ - 104);
      const wallGates = wallGatesOf(aveX);
      for (const [what, fr] of targets) {
        for (let ti = 0; ti < fr.length; ti++) {
          if (what === "well" && plan.wells.length >= 3) break;
          if (what === "board" && plan.boards.length >= 4) break;
          const zt = z0 + (z1 - z0) * fr[ti];
          const sideOrder = (ti % 2 === 0) ? [1, -1] : [-1, 1];
          let done = false;
          for (const dz of [0, 3, -3, 6, -6, 9, -9, 12, -12, 16, -16, 20, -20]) {
            const z = zt + dz;
            if (z < z0 || z > z1) continue;
            if (nearArch(z, aveX) || wallGates.some((gz) => Math.abs(z - gz) < 10)) continue;
            for (const s of sideOrder) {
              const x = aveX + s * (aveHalf - 2.4);
              const r = what === "well" ? 1.15 : 1.3;
              if (distCenter(x) - r < T.centerClear) continue;
              if (!free(x, z, r + 0.35, { skipRoad: AV, routeSlack: 0.9 })) continue;
              if (what === "well") {
                plan.wells.push({ x: R2(x), z: R2(z) });
                placed.push([x, z, 2.1]);
                addColliderCircle(x, z, 1.15, 1.75);
                if (plan.lights.length < T.maxLights) plan.lights.push({ x: R2(x), y: 2.4, z: R2(z), color: 0xffb060, strength: 1.1, dist: 11 });
              } else {
                const rot = Math.round(Math.atan2(aveX - x, 0) * 20) / 20; // 도로 쪽(대로 중심)을 향해 선다
                plan.boards.push({ x: R2(x), z: R2(z), rot });
                placed.push([x, z, 1.5]);
                addColliderBox(x, z, 2.6, 0.5, 2.6, rot);
              }
              done = true;
              break;
            }
            if (done) break;
          }
        }
      }
    }
  }

  // 슬롯 하나를 여러 (가로 위치 × z 여유) 후보로 시도한다 — NPC 동선·기존 소품·기둥과 겹치면 비켜 선다.
  const XOS = T.xos || [2.0, 2.45, 1.55, 2.85, 1.2];
  const ZDS = [0, 1.9, -1.9];
  let slotGlobal = 0;
  // 12칸 리듬(도시 테마별): 좌판·화단·상품 더미·돌벤치·화분·탁자·손수레·(서안·항주는 석등)
  const CYCLE = T.cycle;
  for (const AV of avenueList) {
    AVE = AV;
    const aveHalf = AV.w / 2, aveZ0 = AV.z - AV.d / 2, aveZ1 = AV.z + AV.d / 2, aveX = AV.x;
    for (const sx of [-1, 1]) {
    let z = Math.max(aveZ0 + 40, B.minZ + 68) + rnd(0, 2.5);
    let slot = sx > 0 ? 5 : 0;
    while (z < Math.min(aveZ1 - 44, B.maxZ - 97)) {
      const cz = z + rnd(-T.zJitter, T.zJitter);
      const kind = CYCLE[slot % CYCLE.length];
      slot++; slotGlobal++;
      if (nearArch(cz, aveX)) { z += 5.2; continue; }
      const eachSpot = (r, fn) => {
        for (const xo of XOS) {
          const x = aveX + sx * (aveHalf - xo);
          if (distCenter(x) - r < T.centerClear) continue;
          for (const dz of ZDS) if (fn(x, cz + dz)) return true;
        }
        return false;
      };
      if (kind === "stall") {
        const ok = eachSpot(1.75, (x, zz) => putStallAt(x, zz, sx)) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false)) ||
          eachSpot(1.05, (x, zz) => putBench(x, zz, Math.PI / 2));
        if (ok && slotGlobal % 4 === 0) eachSpot(1.3, (x, zz) => putCart(x, zz + 3.0));
      } else if (kind === "peony") {
        eachSpot(1.55, (x, zz) => putPeonyBed(x, zz, true)) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false)) ||
          eachSpot(0.6, (x, zz) => putPottedPeony(x, zz)) ||
          eachSpot(0.85, (x, zz) => putGoodsCluster(x, zz, ["barrel", "jar", "crate"], 0.8, { skipRoad: AVE }) > 0);
      } else if (kind === "goods") {
        eachSpot(0.85, (x, zz) => putGoodsCluster(x, zz, rng() < 0.5 ? ["barrel", "barrel", "jar"] : ["sack", "crate", "sack"], 0.85, { skipRoad: AVE }) > 0) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false));
      } else if (kind === "bench") {
        eachSpot(1.05, (x, zz) => putBench(x, zz, Math.PI / 2)) ||
          eachSpot(0.6, (x, zz) => putPottedPeony(x, zz));
      } else if (kind === "potted") {
        eachSpot(0.6, (x, zz) => putPottedPeony(x, zz)) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false));
      } else if (kind === "lantern") {
        eachSpot(0.8, (x, zz) => putAvenueLantern(x, zz));
      } else if (kind === "table") {
        eachSpot(1.25, (x, zz) => putTableSet(x, zz, sx > 0 ? Math.PI / 2 : -Math.PI / 2)) ||
          eachSpot(1.55, (x, zz) => putPeonyBed(x, zz, true)) ||
          eachSpot(0.85, (x, zz) => putGoodsCluster(x, zz, ["jar", "crate"], 0.7, { skipRoad: AVE }) > 0);
      } else { // cart
        (plan.carts.length < T.maxCarts && eachSpot(1.3, (x, zz) => putCart(x, zz))) ||
          eachSpot(1.55, (x, zz) => putPeonyBed(x, zz, true)) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false)) ||
          eachSpot(1.05, (x, zz) => putBench(x, zz, Math.PI / 2));
      }
      z += T.slotGap + rnd(0, T.slotJitter);
    }
    }
  }

  // ---- 3) 골목 대로변 (15~20m 도로) — 가볍게 띄엄띄엄 ----
  let streets = roads.filter((r) => {
    const mn = Math.min(r.w, r.d), mx = Math.max(r.w, r.d);
    return mn >= T.streetWidth[0] && mn <= T.streetWidth[1] && mx >= 300 && !axes.includes(r);
  });
  if (T.skipOwnRoad) // 새 도시: 대로에서 가까운 골목부터 고르게
    streets = streets.slice().sort((a, b) =>
      (a.w >= a.d ? Math.abs(a.x) : Math.abs(a.z)) - (b.w >= b.d ? Math.abs(b.x) : Math.abs(b.z)));
  const streetGap = T.streetGap || [15, 5];
  const streetInset = T.streetInset ?? 1.55; // 골목 포장 가장자리에서 안쪽으로 물러설 거리(좁은 골목 도시 테마가 조정)
  const streetSpread = T.streetSpread ?? 0.85; // 골목 상품 더미 흩뿌림 반경(기본 0.85 — 1차 도시 그대로)
  let streetCount = 0;
  for (const rd of streets) {
    const alongX = rd.w >= rd.d; // 긴 축이 x
    const half = rd.w >= rd.d ? rd.d / 2 : rd.w / 2;
    const c0 = alongX ? (T.streetAlong ? T.streetAlong[0] : Math.max(rd.x - rd.w / 2 + 12, B.minX + 14))
      : Math.max(rd.z - rd.d / 2 + 12, T.streetVert ? T.streetVert[0] : B.minZ + 14);
    const c1 = alongX ? (T.streetAlong ? T.streetAlong[1] : Math.min(rd.x + rd.w / 2 - 12, B.maxX - 14))
      : Math.min(rd.z + rd.d / 2 - 12, T.streetVert ? T.streetVert[1] : B.maxZ - 14);
    const sOpt = T.skipOwnRoad ? { skipRoad: rd, routeSlack: 0.9 } : undefined;
    for (const side of [-1, 1]) {
      let t = c0 + rnd(0, 6);
      while (t < c1 && streetCount < (T.streetBudget ?? Infinity)) {
        const tc = t + rnd(-1.5, 1.5);
        const off = half - streetInset - rnd(0, 0.35); // 골목 포장 가장자리 안쪽 띠
        const x = alongX ? tc : rd.x + side * off;
        const z = alongX ? rd.z + side * off : tc;
        const r = rng();
        let okPlaced = false;
        if (r < 0.30) okPlaced = putPeonyBed(x, z, T.skipOwnRoad ? false : rng() < 0.6, sOpt);
        else if (r < 0.44) okPlaced = putPottedPeony(x, z, sOpt);
        else if (r < 0.60) okPlaced = putGoodsCluster(x, z, rng() < 0.5 ? ["barrel", "jar"] : ["sack", "crate"], streetSpread, sOpt) > 0;
        else if (r < 0.70) okPlaced = putBench(x, z, alongX ? Math.PI / 2 : 0, sOpt);
        else if (r < 0.76) okPlaced = putTableSet(x, z, alongX ? 0 : Math.PI / 2, sOpt);
        if (okPlaced) streetCount++;
        t += streetGap[0] + rnd(0, streetGap[1]);
      }
    }
  }
  // ---- 3b) 항주: 운하 기슭 길가에 석등 연출 (물가로 이어지는 수향 정취) ----
  if (T.canalLanterns) {
    const canal = (layout.elements || []).find((e) => e.kind === "canal");
    if (canal) {
      const bankW = canal.x - canal.w / 2; // 서쪽 기슭
      for (const rd of streets) {
        if (rd.d <= rd.w) continue; // 긴 축이 z인 길만
        const eastEdge = rd.x + rd.w / 2;
        if (Math.abs(eastEdge - bankW) > 6) continue; // 운하 서쪽 기슭에 붙은 길만
        const lx = rd.x + rd.w / 2 - 0.95;
        let lz = rd.z - rd.d / 2 + 16;
        while (lz < rd.z + rd.d / 2 - 16) {
          const zc = lz + rnd(-1.2, 1.2);
          if (nearArch(zc)) { lz += 15; continue; }
          putAvenueLantern(lx, zc, { skipRoad: rd, routeSlack: 0.6 });
          lz += 15 + rnd(0, 3);
        }
      }
    }
  }

  // ---- 4) 광장·교차로 포인트: 석정·게시판·석등·돌벤치 ----
  // 연무장 광장은 소품을 두지 않는다(경기장 바닥 보호) — 낙양 파일럿과 같은 결과가 나오는
  // 아레나 요소 겹침 판정으로 통일한다(개봉·서안·항주도 각자 연무장 광장을 비운다).
  const spotFree = (x, z, r) => free(x, z, r) && distCenter(x) >= T.plazaClear; // 대로 중앙 통행로 비움
  const plazaCandidates = (plaza) => {
    const out = [];
    const step = 4.2, x0 = plaza.x - plaza.w / 2 + 6, x1 = plaza.x + plaza.w / 2 - 6;
    const z0 = plaza.z - plaza.d / 2 + 5.6, z1 = plaza.z + plaza.d / 2 - 5.6;
    for (let z = z0; z <= z1 + 0.01; z += step)
      for (let x = x0; x <= x1 + 0.01; x += step) {
        const cx = x + ((Math.round(z * 10) % 3) - 1) * 0.9, cz = z + ((Math.round(x * 10) % 3) - 1) * 0.7;
        if (Math.abs(cx - plaza.x) <= plaza.w / 2 - 4.5 && Math.abs(cz - plaza.z) <= plaza.d / 2 - 4.5) out.push([cx, cz]);
      }
    return out;
  };
  const plazaPlan = [["well", 1], ["board", 1], ["lantern", 3], ["bench", 3]];
  for (const plaza of plazas) {
    const cands = plazaCandidates(plaza);
    for (const [what, cap] of plazaPlan) {
      let n = 0;
      for (let ci = 0; ci < cands.length && n < cap; ci++) {
        const [x, z] = cands[ci];
        if (what === "well") {
          if (plan.wells.length >= 3 || !spotFree(x, z, 2.1)) continue;
          plan.wells.push({ x: R2(x), z: R2(z) });
          placed.push([x, z, 2.1]);
          addColliderCircle(x, z, 1.15, 1.75);
          if (plan.lights.length < T.maxLights) plan.lights.push({ x: R2(x), y: 2.4, z: R2(z), color: 0xffb060, strength: 1.1, dist: 11 });
          n++;
        } else if (what === "board") {
          if (plan.boards.length >= 4 || !spotFree(x, z, 1.5)) continue;
          const rot = Math.round(Math.atan2(plaza.x - x, plaza.z - z) * 20) / 20;
          plan.boards.push({ x: R2(x), z: R2(z), rot });
          placed.push([x, z, 1.5]);
          addColliderBox(x, z, 2.6, 0.5, 2.6, rot);
          n++;
        } else if (what === "lantern") {
          if (plan.stoneLanterns.length >= (T.plazaLanternCap ?? 12) || !spotFree(x, z, 0.8)) continue;
          plan.stoneLanterns.push({ x: R2(x), z: R2(z) });
          placed.push([x, z, 0.8]);
          addColliderCircle(x, z, 0.45, 2.0);
          plan.bulbs.push({ x: R2(x), y: 1.58, z: R2(z), red: false, s: 0.95, cap: false, stone: true });
          if (plan.stoneLanterns.length <= 4 && plan.lights.length < T.maxLights)
            plan.lights.push({ x: R2(x), y: 1.7, z: R2(z), color: 0xffb060, strength: 1.15, dist: 11 });
          n++;
        } else if (what === "bench") {
          if (plan.benches.length >= (T.benchCap ?? 18) || !spotFree(x, z, 1.05)) continue;
          const rot = Math.round((Math.atan2(plaza.x - x, plaza.z - z) + Math.PI / 2) * 20) / 20;
          plan.benches.push({ x: R2(x), z: R2(z), rot });
          placed.push([x, z, 1.05]);
          addColliderBox(x, z, 1.8, 0.5, 0.55, rot);
          n++;
        }
      }
    }
  }

  // ---- 5) 대로변 석등 몇 기 (생활 벨트 사이, 도로 밖) — 대로 축마다 ----
  for (const AV of avenueList) {
    const aveHalf = AV.w / 2, aveZ0 = AV.z - AV.d / 2, aveZ1 = AV.z + AV.d / 2, aveX = AV.x;
    let avenueLanternZ = T.avenueLanternZ;
    if (!avenueLanternZ) { // 새 도시: 대로범위 안에서 84m 간격으로 양옆 엇갈리게
      const lo = Math.max(aveZ0 + 40, B.minZ + 72), hi = Math.min(aveZ1 - 44, B.maxZ - 94);
      const mk = (phase) => { const out = []; for (let z = lo + phase; z < hi; z += 84) out.push(Math.round(z)); return out; };
      avenueLanternZ = { neg: mk(18), pos: mk(36) };
    }
    for (const sx of [-1, 1]) {
      for (const z of sx < 0 ? avenueLanternZ.neg : avenueLanternZ.pos) {
        const x = aveX + sx * (aveHalf + 2.6);
        if (Math.abs(z) < 28 || nearArch(z, aveX)) continue;
        if (!free(x, z, 0.8)) continue;
        plan.stoneLanterns.push({ x: R2(x), z: R2(z) });
        placed.push([x, z, 0.8]);
        addColliderCircle(x, z, 0.45, 2.0);
        plan.bulbs.push({ x: R2(x), y: 1.58, z: R2(z), red: false, s: 0.95, cap: false, stone: true });
        if (plan.stoneLanterns.length <= 4 && plan.lights.length < T.maxLights)
          plan.lights.push({ x: R2(x), y: 1.7, z: R2(z), color: 0xffb060, strength: 1.15, dist: 11 });
      }
    }
  }

  plan.counts = {
    strings: plan.strings.length, posts: plan.posts.length, ropes: plan.ropes.length,
    bulbs: plan.bulbs.length, lights: plan.lights.length, arches: plan.arches.length,
    stalls: plan.stalls.length, barrels: plan.barrels.length, sacks: plan.sacks.length,
    crates: plan.crates.length, jars: plan.jars.length, peonies: plan.peonies.length,
    blooms: plan.blooms.length, chairs: plan.chairs.length, tables: plan.tables.length,
    carts: plan.carts.length, benches: plan.benches.length, stoneLanterns: plan.stoneLanterns.length,
    wells: plan.wells.length, boards: plan.boards.length, colliders: plan.colliders.length,
  };
  return plan;
}

// 낙양 파일럿 호환 래퍼 — 낙양 레이아웃에만 적용되고 다른 거점은 null(기존 계약 그대로).
export function luoyangStreetPlan(layout) {
  if (!layout || layout.id !== "luoyang") return null;
  return avenueStreetPlan(layout, LUOYANG_THEME);
}

// ---------- 병합 단일 메시: 패루 · 석정 · 게시판 · 돌벤치 · 석등 몸체 ----------
export function avenueHeroPart(plan, theme = LUOYANG_THEME) {
  const C = theme.colors;
  const boardWood = C.boardWood ?? C.wood;
  const boardPaper = C.boardPaper ?? 0xe9e1cc;
  const p = new Part();
  const tile = C.tileDark;
  // 등롱 줄 밧줄: 24분할 현수선을 따라가는 매끈한 관(Part.tube) — 8토막 직선 인스턴스의 계단 현상 제거
  for (const rope of plan.ropes || []) {
    if (!rope.points || rope.points.length < 2) continue;
    p.tube(rope.points, 0.016, 0x3a2c20, { seg: 4, caps: false, side: [0, 0, 1] });
  }
  // 패루(아치문)
  for (const a of plan.arches) {
    const span = a.span, px = a.pillarX, ax = a.x || 0;
    for (const s of [-1, 1]) {
      p.rbox(1.0, 0.55, 1.0, 0.08, C.stone, ax + s * px, 0.27, a.z);
      p.box(0.62, 0.5, 0.62, C.stoneDark, ax + s * px, 0.72, a.z);
      p.box(0.5, 5.6, 0.5, C.vermilion, ax + s * px, 3.7, a.z);
      p.box(0.6, 0.22, 0.6, C.woodDark, ax + s * px, 2.4, a.z);
      p.box(0.78, 0.3, 0.78, 0x4a3826, ax + s * px, 6.5, a.z);
      p.box(1.1, 0.22, 1.1, C.woodDark, ax + s * px, 6.78, a.z);
      p.blob([ax + s * px, 7.55, a.z], 0.2, 0.38, 0.2, C.gold, 6, 3);
    }
    // 들보 2단 + 목조 장식
    p.box(span + 1.6, 0.44, 0.4, C.woodDark, a.x, 7.02, a.z);
    p.box(span + 1.0, 0.12, 0.52, C.vermilion, a.x, 6.74, a.z);
    p.box(span * 0.66, 0.32, 0.34, C.wood, a.x, 7.56, a.z);
    p.box(span * 0.14, 0.5, 0.46, C.vermilion, a.x, 7.3, a.z);
    // 현판(금테)
    p.box(2.9, 1.05, 0.16, 0x241a12, a.x, 7.05, a.z + 0.24);
    p.box(3.06, 0.09, 0.2, C.gold, a.x, 7.6, a.z + 0.25);
    p.box(3.06, 0.09, 0.2, C.gold, a.x, 6.5, a.z + 0.25);
    // 중앙 지붕(맞배) + 들린 처마 끝
    addGableRoof(p, a.x, 7.95, a.z, span * 0.6, 2.1, 0.95, C.tileGrey, C.vermilionDark);
    for (const s of [-1, 1]) {
      p.box(1.1, 0.16, 2.2, tile, a.x + s * span * 0.31, 8.42, a.z, [0, 0, -s * 0.5]);
    }
  }
  // 팔각 석정
  for (const w of plan.wells) {
    p.lathe([[1.02, 0], [1.06, 0.12], [1.0, 0.78], [0.86, 0.92], [0.72, 0.92], [0.72, 0.2]], C.stone, { x: w.x, y: 0, z: w.z, seg: 8 });
    p.cyl(0.71, 0.71, 0.06, 0x2a4a5a, w.x, 0.72, w.z, 8); // 물면
    for (const s of [-1, 1]) p.box(0.16, 2.1, 0.16, C.woodDark, w.x + s * 0.9, 1.05, w.z);
    p.box(2.3, 0.16, 0.18, C.woodDark, w.x, 2.06, w.z);
    p.cyl(0.12, 0.12, 1.3, C.wood, w.x, 1.86, w.z, 7, [0, 0, Math.PI / 2]);
    addGableRoof(p, w.x, 2.5, w.z, 2.5, 1.3, 0.55, tile, C.vermilionDark);
    // 두레박
    p.cyl(0.14, 0.11, 0.24, C.wood, w.x, 1.5, w.z + 0.0, 7);
  }
  // 현상수배·방 게시판
  for (const b of plan.boards) {
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const at = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    for (const sx of [-1.15, 1.15]) {
      const [wx, wz] = at(sx, 0);
      p.box(0.14, 2.5, 0.14, C.woodDark, wx, 1.25, wz, [0, b.rot, 0]);
    }
    const [bx, bz] = at(0, 0);
    p.box(2.5, 1.35, 0.12, boardWood, bx, 1.6, bz, [0, b.rot, 0]);
    for (const [ox, oy, w, h] of [[-0.8, 0.0, 0.36, 0.46], [-0.3, 0.06, 0.34, 0.42], [0.28, -0.04, 0.38, 0.48], [0.82, 0.05, 0.3, 0.4]]) {
      const [px2, pz2] = at(ox, 0.07);
      p.box(w, h, 0.03, boardPaper, px2, 1.62 + oy, pz2, [0, b.rot, 0]);
    }
    const [rx, rz] = at(0, 0);
    const rp = new Part(); addGableRoof(rp, 0, 0, 0, 2.9, 0.9, 0.34, tile, C.vermilionDark);
    p.merge(rp, { t: [rx, 2.42, rz], r: [0, b.rot, 0] });
  }
  // 돌벤치
  for (const b of plan.benches) {
    p.box(1.8, 0.14, 0.52, C.stoneLight, b.x, 0.47, b.z, [0, b.rot, 0]);
    for (const s of [-0.62, 0.62]) {
      const c = Math.cos(b.rot), sn = Math.sin(b.rot);
      p.box(0.24, 0.4, 0.44, C.stone, b.x + s * c, 0.2, b.z - s * sn, [0, b.rot, 0]);
    }
  }
  // 석등 몸체(발광체는 인스턴스 등롱이 맡는다)
  for (const l of plan.stoneLanterns) {
    p.rbox(0.66, 0.24, 0.66, 0.05, C.stoneDark, l.x, 0.12, l.z);
    p.cyl(0.13, 0.18, 1.0, C.stone, l.x, 0.72, l.z, 6);
    p.box(0.68, 0.13, 0.68, C.stone, l.x, 1.28, l.z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      p.box(0.08, 0.44, 0.08, C.stoneDark, l.x + sx * 0.22, 1.57, l.z + sz * 0.22);
    p.box(0.82, 0.12, 0.82, C.stoneDark, l.x, 1.84, l.z);
    p.box(0.5, 0.14, 0.5, C.stone, l.x, 1.97, l.z);
    p.blob([l.x, 2.1, l.z], 0.12, 0.16, 0.12, C.stoneDark, 6, 3);
  }
  return p;
}

// 낙양 파일럿 호환 래퍼 — 예전과 같은 낙양 테마 지오메트리.
export function luoyangHeroPart(plan) {
  return avenueHeroPart(plan, LUOYANG_THEME);
}
