// luoyang-street.js — 낙양 대로 생활화 파일럿 (2026-12-31)
// 낙양(luoyang) 한 곳에만 적용하는 결정적 생활 벨트 계획 + 소품 지오메트리(순수, THREE 비의존).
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

// ---------- 공용 색 ----------
export const LY = {
  wood: 0x5a3f28, woodDark: 0x3a2a1c, woodLight: 0x8a6a48, bamboo: 0xc9b06a,
  vermilion: 0xa83a2a, vermilionDark: 0x8a2c20, gold: 0xd9b13d,
  stone: 0x9a958c, stoneDark: 0x7c786f, stoneLight: 0xb8b2a4,
  tileDark: 0x3a3f46, tileGrey: 0x555a62,
  clothWhite: 0xf2f2f2,
};

// ---------- 소품 지오메트리 (원점 = 밑동, 인스턴스 1개분) ----------
// 정점색은 흰색/옅은 회색 위주로 두고 최종 색은 재질(vertexColors) × instanceColor 가 만든다.
export function streetPartGeometry() {
  const parts = {};

  // 1) 가로등 기둥: 나무 기둥 + 돌 주춧돌 + 대로 쪽으로 뻗은 팔 + 붉은 띠 + 꼭지
  {
    const p = new Part();
    p.cyl(0.11, 0.15, 6.9, LY.woodDark, 0, 3.45, 0, 7);
    p.rbox(0.5, 0.24, 0.5, 0.06, LY.stone, 0, 0.12, 0);
    p.box(0.24, 0.22, 0.24, LY.vermilion, 0, 6.62, 0);
    p.box(1.0, 0.085, 0.085, LY.woodDark, 0.46, 6.42, 0); // 팔(+x) — 인스턴스 회전으로 도로 쪽
    p.box(0.07, 0.3, 0.07, LY.woodDark, 0.9, 6.28, 0);
    p.blob([0, 7.02, 0], 0.12, 0.2, 0.12, LY.gold, 6, 3);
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
    p.box(0.26, 0.05, 0.26, LY.woodDark, 0, 0.25, 0);
    p.box(0.2, 0.05, 0.2, LY.woodDark, 0, -0.25, 0);
    p.cyl(0.02, 0.02, 0.2, LY.woodDark, 0, 0.37, 0, 4);
    parts.cap = p;
  }
  // 5) 시장 좌판 차양 천 (흰 계열 — instanceColor 로 비단·천 4색)
  {
    const p = new Part();
    p.box(3.4, 0.06, 1.9, LY.clothWhite, 0, 2.32, 0, [-0.14, 0, 0]); // 앞(+z)이 살짝 높게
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
  // 11) 모란 덤불 잎 (instanceColor 짙은 초록 3종)
  {
    const p = new Part();
    p.blob([0, 0.44, 0], 0.62, 0.42, 0.58, 0xffffff, 7, 4);
    p.blob([0.36, 0.34, 0.2], 0.36, 0.28, 0.34, 0xf2f2f2, 6, 3);
    p.blob([-0.34, 0.32, -0.22], 0.34, 0.26, 0.34, 0xf0f0f0, 6, 3);
    parts.peonyLeaf = p;
  }
  // 12) 모란 꽃송이 (instanceColor 분홍·자홍·흰·노랑)
  {
    const p = new Part();
    p.blob([0, 0, 0], 0.21, 0.17, 0.21, 0xffffff, 6, 3);
    p.blob([0, 0.07, 0], 0.12, 0.1, 0.12, 0xffffff, 5, 2);
    parts.peonyBloom = p;
  }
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

// ---------- 낙양 대로 생활 계획 ----------
export function luoyangStreetPlan(layout) {
  if (!layout || layout.id !== "luoyang") return null;
  const occ = cityDressOccupancy(layout);
  const generic = cityDressPlan(layout, "luoyang") || {};
  const genericCircles = [];
  for (const k of Object.keys(generic)) for (const it of generic[k])
    genericCircles.push([it.x, it.z, DRESS_RADIUS[k] ?? 0.8]);
  const B = layout.bounds;
  const rng = rngOf(seedOf(LUOYANG_STREET_VERSION));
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
    const extraSkip = opts.skipRoad ? roadKey(opts.skipRoad) : null;
    for (const q of occ.rects) {
      const k = q.join(",");
      if (skipRects.has(k)) continue;           // 광장 포장은 허용
      if (extraSkip && k === extraSkip) continue; // 이 소품이 서는 도로 가장자리
      if (rectHit(q, x, z, r)) return false;
    }
    // NPC 동선 회랑(반지름 정확히 2.2)만 routeSlack 만큼 덜어낸다 — 충돌 없는 얕은 장식·가는 기둥이
    // NPC 걷는 줄에서 1m 안팎만 비키면 되도록(도시 장식 전체 기준 2.2m 는 나무·화분 등 통짜 소품 기준).
    const slack = opts.routeSlack || 0;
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
    version: LUOYANG_STREET_VERSION,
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
  const avenue = roads.find((r) => Math.abs(r.x) < 0.01 && r.w >= 24 && r.d >= 400) ||
    roads.find((r) => r.w >= 24 && r.d >= 400);
  const aveHalf = avenue ? avenue.w / 2 : 15.4;
  const aveZ0 = avenue ? avenue.z - avenue.d / 2 : -268.8;
  const aveZ1 = avenue ? avenue.z + avenue.d / 2 : 263.2;
  // 안쪽 도성문(횡단 성벽) 위치 — 등롱 줄이 문루를 가로지르지 않게 비운다
  const wallGates = (layout.elements || []).filter((e) => e.kind === "gate" && !e.sign && Math.abs(e.x) < 1)
    .map((e) => e.z);

  // ---- 1) 머리 위 등롱 줄 (대로 양옆 기둥 → 밧줄 → 등롱) ----
  // 기둥은 대로 가장자리 포장 안쪽(연석에서 0.55m 안)에 세운다 — 통행로(가운데 22m+)·NPC 동선과 겹치지 않게.
  const AVE = avenue || { x: 0, z: -2.8, w: 30.8, d: 532 };
  const postX = aveHalf - 0.55;
  const stringZ = [];
  {
    let z = Math.max(aveZ0 + 34, -226);
    while (z < Math.min(aveZ1 - 40, 196)) {
      const zz = z + rnd(-1.8, 1.8);
      let ok = Math.abs(zz) >= 27 && wallGates.every((gz) => Math.abs(zz - gz) >= 9) &&
        stringZ.every((s) => Math.abs(s - zz) >= 15);
      let zTry = zz;
      if (!ok && Math.abs(zz) < 27) { zTry = zz < 0 ? -27.5 : 27.5; ok = stringZ.every((s) => Math.abs(s - zTry) >= 15) && wallGates.every((gz) => Math.abs(zTry - gz) >= 9); }
      if (ok) {
        let zz2 = zTry, found = false;
        for (const dz of [0, 2.2, -2.2, 4.4, -4.4, 6.6, -6.6]) {
          const zc = zTry + dz;
          if (free(-postX, zc, 0.55, { skipRoad: AVE, routeSlack: 1.35 }) && free(postX, zc, 0.55, { skipRoad: AVE, routeSlack: 1.35 }) &&
              wallGates.every((gz) => Math.abs(zc - gz) >= 9) && Math.abs(zc) >= 26) { zz2 = zc; found = true; break; }
        }
        if (found) {
          stringZ.push(zz2);
          const idx = plan.strings.length;
          const red = idx % 2 === 1;
          plan.posts.push({ x: R2(-postX), z: R2(zz2), rot: 0 }, { x: R2(postX), z: R2(zz2), rot: Math.PI });
          placed.push([-postX, zz2, 1.15], [postX, zz2, 1.15]);
          addColliderCircle(-postX, zz2, 0.2, 6.9); addColliderCircle(postX, zz2, 0.2, 6.9);
          // 밧줄: 팔 끝 → 처짐 있는 매끈한 현수선(24분할 곡선 점) — 8토막 직선 봉의 계단 현상 제거
          const x0 = -(postX - 0.9), x1 = postX - 0.9, y0 = 6.44, sag = 0.95, N = ROPE_SEGMENTS;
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
            if (Math.abs(lx) < CENTER_CLEAR_HALF) continue;
            plan.bulbs.push({ x: R2(lx), y: R2(ly), z: R2(zz2), red, s: 0.92, cap: true });
            bulbCount++;
          }
          plan.strings.push({ z: R2(zz2), x0: R2(x0), x1: R2(x1), y0, sag, red, bulbs: bulbCount });
          if (idx % 2 === 0) // 점광원 풀 앵커(글로우 점): 줄마다 하나씩, 두 줄 걸러
            plan.lights.push({ x: 0, y: 5.55, z: R2(zz2), color: red ? 0xff5a36 : 0xffa64a, strength: 1.35, dist: 15 });
        }
      }
      z += 20.6 + rnd(-1.5, 1.5);
    }
  }
  // 아치가 설 자리: 남쪽 대로 입구(광장 앞)와 북쪽 관아 앞
  const archX = aveHalf + 1.35; // 도로 가장자리 밖 잔디(연석 1.35m 밖) — 차로 침범 0
  const archSpots = [];
  for (const zBase of [204, -222]) {
    for (const dz of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
      const zc = zBase + dz;
      if (Math.abs(zc) < 26 || stringZ.some((s) => Math.abs(s - zc) < 5.5) || wallGates.some((g) => Math.abs(g - zc) < 10)) continue;
      if (free(-archX, zc, 0.72, { routeSlack: 1.0 }) && free(archX, zc, 0.72, { routeSlack: 1.0 })) { archSpots.push(zc); break; }
    }
  }
  for (const zc of archSpots) {
    plan.arches.push({ x: 0, z: R2(zc), rot: 0, span: R2(archX * 2), pillarX: R2(archX) });
    placed.push([-archX, zc, 2.4], [archX, zc, 2.4]);
    addColliderCircle(-archX, zc, 0.45, 7.2); addColliderCircle(archX, zc, 0.45, 7.2);
    // 패루 문루 아래 매다는 등롱 2개(들보 중앙 좌우) — 중앙 시야(|x|<3.5m)는 비운다
    for (const bx of [-4.4, 4.4]) {
      plan.bulbs.push({ x: bx, y: 5.85, z: R2(zc), red: false, s: 1.25, cap: true });
      plan.bulbs.push({ x: R2(bx * 2.1), y: 5.85, z: R2(zc), red: true, s: 1.1, cap: true });
    }
    plan.lights.push({ x: 0, y: 5.6, z: R2(zc), color: 0xffa64a, strength: 1.6, dist: 17 });
  }
  const nearArch = (z) => plan.arches.some((a) => Math.abs(a.z - z) < 3.6);

  // ---- 2) 대로 양옆 생활 벨트 (가장자리 3.0m 띠, 가운데 21m+ 통행로는 비움) ----
  const STALL_COLORS = [0xb83a2a, 0x3f5f8a, 0xd9a13d, 0x3f8a6a]; // 주홍·쪽빛·황금·쪽빛 초록
  const WOOD_COLORS = [0xc9b596, 0xb89f7c, 0xd6c3a2];
  const BARREL_COLORS = [0xb97d4c, 0xa66a3c, 0x8a6a4a];
  const SACK_COLORS = [0xd9c9a4, 0xc9b489, 0xe0d3b0];
  const CRATE_COLORS = [0xb08a5a, 0x9a7448, 0xc09a6a];
  const JAR_COLORS = [0x8fb0a8, 0xe8e2d2, 0x6a7f9a, 0xc7b28a];
  const LEAF_COLORS = [0x3f7a3c, 0x4a8a44, 0x347034];
  const BLOOM_COLORS = [0xe05a96, 0xf08ab4, 0xf4e6ee, 0xc63a7a, 0xf2c14e];
  const CART_COLORS = [0xa9855a, 0x8f6c44];
  const CHAIR_COLORS = [0xd0b877, 0xc2a96a];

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
          if (Math.abs(gx) - 0.45 < 10.9) continue;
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
    if (Math.abs(cx) - r < 10.9) return false;
    if (!free(cx, cz, r, opt)) return false;
    placed.push([cx, cz, r]);
    const nb = big ? 5 + Math.floor(rng() * 3) : 3;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + rnd(-0.3, 0.3);
      const rr = rnd(0.25, big ? 0.8 : 0.5);
      const px = cx + Math.cos(a) * rr * 0.85, pz = cz + Math.sin(a) * rr * 1.5;
      const sc = R2(rnd(0.82, 1.18));
      plan.peonies.push({ x: R2(px), z: R2(pz), s: sc, color: pick(LEAF_COLORS), rot: R2(rnd(0, 6.28)) });
      const fcount = 2 + Math.floor(rng() * 2);
      for (let f = 0; f < fcount; f++) {
        const fa = rnd(0, 6.28), fr = rnd(0.1, 0.4);
        plan.blooms.push({ x: R2(px + Math.cos(fa) * fr), y: R2(0.66 * sc + rnd(0.02, 0.2)), z: R2(pz + Math.sin(fa) * fr),
          color: pick(BLOOM_COLORS), s: R2(rnd(0.85, 1.3) * sc) });
      }
    }
    return true;
  };
  const putPottedPeony = (cx, cz, opt = { skipRoad: AVE, routeSlack: 0.9 }) => {
    if (Math.abs(cx) - 0.6 < 10.9) return false;
    if (!free(cx, cz, 0.6, opt)) return false;
    placed.push([cx, cz, 0.6]);
    plan.jars.push({ x: R2(cx), z: R2(cz), color: pick([0xe8e2d2, 0x8fb0a8]), s: 1.45 });
    plan.peonies.push({ x: R2(cx), z: R2(cz), y: 0.62, s: 0.72, color: pick(LEAF_COLORS), rot: R2(rnd(0, 6.28)) });
    for (let f = 0; f < 3; f++) {
      const fa = rnd(0, 6.28), fr = rnd(0.08, 0.3);
      plan.blooms.push({ x: R2(cx + Math.cos(fa) * fr), y: R2(1.24 + rnd(0, 0.12)), z: R2(cz + Math.sin(fa) * fr),
        color: pick(BLOOM_COLORS), s: R2(rnd(0.75, 1.0)) });
    }
    return true;
  };
  const putStallAt = (x, cz, sx) => {
    const rot = sx > 0 ? -Math.PI / 2 : Math.PI / 2; // 손님 쪽(+z)이 도로 가운데
    if (Math.abs(x) - 1.75 < 10.9) return false;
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
    if (Math.abs(x) - 1.0 < 10.9) return false;
    if (!free(x, z, 1.05, opt)) return false;
    placed.push([x, z, 1.05]);
    plan.benches.push({ x: R2(x), z: R2(z), rot: R2(rot) });
    addColliderBox(x, z, 1.8, 0.5, 0.55, rot);
    return true;
  };
  const putTableSet = (x, z, rot, opt = { skipRoad: AVE }) => {
    if (Math.abs(x) - 1.2 < 10.9) return false;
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
    if (Math.abs(x) - 1.25 < 10.9) return false;
    if (!free(x, cz, 1.3, opt)) return false;
    placed.push([x, cz, 1.3]);
    plan.carts.push({ x: R2(x), z: R2(cz), rot: Math.round((rnd(-0.25, 0.25) + (rng() < 0.5 ? 0 : Math.PI)) * 100) / 100, color: pick(CART_COLORS) });
    return true;
  };

  // 슬롯 하나를 여러 (가로 위치 × z 여유) 후보로 시도한다 — NPC 동선·기존 소품·기둥과 겹치면 비켜 선다.
  const XOS = [2.0, 2.45, 1.55, 2.85, 1.2];
  const ZDS = [0, 1.9, -1.9];
  let slotGlobal = 0;
  // 12칸 리듬: 좌판 2 · 모란 화단 3 · 상품 더미 3 · 돌벤치 1 · 화분 1 · 탁자 1 · 손수레(또는 화단) 1
  const CYCLE = ["stall", "peony", "goods", "bench", "peony", "stall", "goods", "potted",
    "peony", "goods", "table", "cart"];
  for (const sx of [-1, 1]) {
    let z = Math.max(aveZ0 + 40, -226) + rnd(0, 2.5);
    let slot = sx > 0 ? 5 : 0;
    while (z < Math.min(aveZ1 - 44, 197)) {
      const cz = z + rnd(-1.2, 1.2);
      const kind = CYCLE[slot % CYCLE.length];
      slot++; slotGlobal++;
      if (nearArch(cz)) { z += 5.2; continue; }
      const eachSpot = (r, fn) => {
        for (const xo of XOS) {
          const x = sx * (aveHalf - xo);
          if (Math.abs(x) - r < 10.9) continue;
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
      } else if (kind === "table") {
        eachSpot(1.25, (x, zz) => putTableSet(x, zz, sx > 0 ? Math.PI / 2 : -Math.PI / 2)) ||
          eachSpot(1.55, (x, zz) => putPeonyBed(x, zz, true)) ||
          eachSpot(0.85, (x, zz) => putGoodsCluster(x, zz, ["jar", "crate"], 0.7, { skipRoad: AVE }) > 0);
      } else { // cart
        (plan.carts.length < 7 && eachSpot(1.3, (x, zz) => putCart(x, zz))) ||
          eachSpot(1.55, (x, zz) => putPeonyBed(x, zz, true)) ||
          eachSpot(1.15, (x, zz) => putPeonyBed(x, zz, false)) ||
          eachSpot(1.05, (x, zz) => putBench(x, zz, Math.PI / 2));
      }
      z += 3.9 + rnd(0, 0.9);
    }
  }

  // ---- 3) 골목 대로변 (15~20m 도로) — 가볍게 띄엄띄엄 ----
  const streets = roads.filter((r) => {
    const mn = Math.min(r.w, r.d), mx = Math.max(r.w, r.d);
    return mn >= 14 && mn <= 22 && mx >= 300 && r !== avenue;
  });
  for (const rd of streets) {
    const alongX = rd.w >= rd.d; // 긴 축이 x
    const half = rd.w >= rd.d ? rd.d / 2 : rd.w / 2;
    const c0 = alongX ? -148 : Math.max(rd.z - rd.d / 2 + 12, -224);
    const c1 = alongX ? 148 : Math.min(rd.z + rd.d / 2 - 12, 198);
    for (const side of [-1, 1]) {
      let t = c0 + rnd(0, 6);
      while (t < c1) {
        const tc = t + rnd(-1.5, 1.5);
        const off = half - 1.55 - rnd(0, 0.35); // 골목 포장 가장자리 안쪽 띠
        const x = alongX ? tc : rd.x + side * off;
        const z = alongX ? rd.z + side * off : tc;
        const r = rng();
        if (r < 0.30) putPeonyBed(x, z, rng() < 0.6);
        else if (r < 0.44) putPottedPeony(x, z);
        else if (r < 0.60) putGoodsCluster(x, z, rng() < 0.5 ? ["barrel", "jar"] : ["sack", "crate"]);
        else if (r < 0.70) putBench(x, z, alongX ? Math.PI / 2 : 0);
        else if (r < 0.76) putTableSet(x, z, alongX ? 0 : Math.PI / 2);
        t += 15 + rnd(0, 5);
      }
    }
  }

  // ---- 4) 광장·교차로 포인트: 석정·게시판·석등·돌벤치 ----
  const plazas = roads.filter((r) => isPlaza(r) && !(r.x < 0 && r.x > -220 && r.w <= 60)); // 서쪽 연무장 광장 제외
  const spotFree = (x, z, r) => free(x, z, r) && Math.abs(x) >= 11.5; // 대로 중앙 9~10m 통행로 비움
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
          plan.lights.push({ x: R2(x), y: 2.4, z: R2(z), color: 0xffb060, strength: 1.1, dist: 11 });
          n++;
        } else if (what === "board") {
          if (plan.boards.length >= 4 || !spotFree(x, z, 1.5)) continue;
          const rot = Math.round(Math.atan2(plaza.x - x, plaza.z - z) * 20) / 20;
          plan.boards.push({ x: R2(x), z: R2(z), rot });
          placed.push([x, z, 1.5]);
          addColliderBox(x, z, 2.6, 0.5, 2.6, rot);
          n++;
        } else if (what === "lantern") {
          if (plan.stoneLanterns.length >= 12 || !spotFree(x, z, 0.8)) continue;
          plan.stoneLanterns.push({ x: R2(x), z: R2(z) });
          placed.push([x, z, 0.8]);
          addColliderCircle(x, z, 0.45, 2.0);
          plan.bulbs.push({ x: R2(x), y: 1.58, z: R2(z), red: false, s: 0.95, cap: false, stone: true });
          if (plan.stoneLanterns.length <= 4)
            plan.lights.push({ x: R2(x), y: 1.7, z: R2(z), color: 0xffb060, strength: 1.15, dist: 11 });
          n++;
        } else if (what === "bench") {
          if (plan.benches.length >= 18 || !spotFree(x, z, 1.05)) continue;
          const rot = Math.round((Math.atan2(plaza.x - x, plaza.z - z) + Math.PI / 2) * 20) / 20;
          plan.benches.push({ x: R2(x), z: R2(z), rot });
          placed.push([x, z, 1.05]);
          addColliderBox(x, z, 1.8, 0.5, 0.55, rot);
          n++;
        }
      }
    }
  }

  // ---- 5) 대로변 석등 몇 기 (생활 벨트 사이, 도로 밖) ----
  for (const sx of [-1, 1]) {
    for (const z of sx < 0 ? [-176, -96, 52, 132] : [-158, -64, 76, 168]) {
      const x = sx * (aveHalf + 2.6);
      if (Math.abs(z) < 28 || nearArch(z)) continue;
      if (!free(x, z, 0.8)) continue;
      plan.stoneLanterns.push({ x: R2(x), z: R2(z) });
      placed.push([x, z, 0.8]);
      addColliderCircle(x, z, 0.45, 2.0);
      plan.bulbs.push({ x: R2(x), y: 1.58, z: R2(z), red: false, s: 0.95, cap: false, stone: true });
      if (plan.stoneLanterns.length <= 4)
        plan.lights.push({ x: R2(x), y: 1.7, z: R2(z), color: 0xffb060, strength: 1.15, dist: 11 });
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

// ---------- 병합 단일 메시: 패루 · 석정 · 게시판 · 돌벤치 · 석등 몸체 ----------
export function luoyangHeroPart(plan) {
  const p = new Part();
  const tile = LY.tileDark;
  // 등롱 줄 밧줄: 24분할 현수선을 따라가는 매끈한 관(Part.tube) — 8토막 직선 인스턴스의 계단 현상 제거
  for (const rope of plan.ropes || []) {
    if (!rope.points || rope.points.length < 2) continue;
    p.tube(rope.points, 0.016, 0x3a2c20, { seg: 4, caps: false, side: [0, 0, 1] });
  }
  // 패루(아치문)
  for (const a of plan.arches) {
    const span = a.span, px = a.pillarX;
    for (const s of [-1, 1]) {
      p.rbox(1.0, 0.55, 1.0, 0.08, LY.stone, s * px, 0.27, a.z);
      p.box(0.62, 0.5, 0.62, LY.stoneDark, s * px, 0.72, a.z);
      p.box(0.5, 5.6, 0.5, LY.vermilion, s * px, 3.7, a.z);
      p.box(0.6, 0.22, 0.6, LY.woodDark, s * px, 2.4, a.z);
      p.box(0.78, 0.3, 0.78, 0x4a3826, s * px, 6.5, a.z);
      p.box(1.1, 0.22, 1.1, LY.woodDark, s * px, 6.78, a.z);
      p.blob([s * px, 7.55, a.z], 0.2, 0.38, 0.2, LY.gold, 6, 3);
    }
    // 들보 2단 + 목조 장식
    p.box(span + 1.6, 0.44, 0.4, LY.woodDark, a.x, 7.02, a.z);
    p.box(span + 1.0, 0.12, 0.52, LY.vermilion, a.x, 6.74, a.z);
    p.box(span * 0.66, 0.32, 0.34, LY.wood, a.x, 7.56, a.z);
    p.box(span * 0.14, 0.5, 0.46, LY.vermilion, a.x, 7.3, a.z);
    // 현판(금테)
    p.box(2.9, 1.05, 0.16, 0x241a12, a.x, 7.05, a.z + 0.24);
    p.box(3.06, 0.09, 0.2, LY.gold, a.x, 7.6, a.z + 0.25);
    p.box(3.06, 0.09, 0.2, LY.gold, a.x, 6.5, a.z + 0.25);
    // 중앙 지붕(맞배) + 들린 처마 끝
    addGableRoof(p, a.x, 7.95, a.z, span * 0.6, 2.1, 0.95, LY.tileGrey, LY.vermilionDark);
    for (const s of [-1, 1]) {
      p.box(1.1, 0.16, 2.2, tile, a.x + s * span * 0.31, 8.42, a.z, [0, 0, -s * 0.5]);
    }
  }
  // 팔각 석정
  for (const w of plan.wells) {
    p.lathe([[1.02, 0], [1.06, 0.12], [1.0, 0.78], [0.86, 0.92], [0.72, 0.92], [0.72, 0.2]], LY.stone, { x: w.x, y: 0, z: w.z, seg: 8 });
    p.cyl(0.71, 0.71, 0.06, 0x2a4a5a, w.x, 0.72, w.z, 8); // 물면
    for (const s of [-1, 1]) p.box(0.16, 2.1, 0.16, LY.woodDark, w.x + s * 0.9, 1.05, w.z);
    p.box(2.3, 0.16, 0.18, LY.woodDark, w.x, 2.06, w.z);
    p.cyl(0.12, 0.12, 1.3, LY.wood, w.x, 1.86, w.z, 7, [0, 0, Math.PI / 2]);
    addGableRoof(p, w.x, 2.5, w.z, 2.5, 1.3, 0.55, tile, LY.vermilionDark);
    // 두레박
    p.cyl(0.14, 0.11, 0.24, LY.wood, w.x, 1.5, w.z + 0.0, 7);
  }
  // 현상수배·방 게시판
  for (const b of plan.boards) {
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const at = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    for (const sx of [-1.15, 1.15]) {
      const [wx, wz] = at(sx, 0);
      p.box(0.14, 2.5, 0.14, LY.woodDark, wx, 1.25, wz, [0, b.rot, 0]);
    }
    const [bx, bz] = at(0, 0);
    p.box(2.5, 1.35, 0.12, LY.wood, bx, 1.6, bz, [0, b.rot, 0]);
    for (const [ox, oy, w, h] of [[-0.8, 0.0, 0.36, 0.46], [-0.3, 0.06, 0.34, 0.42], [0.28, -0.04, 0.38, 0.48], [0.82, 0.05, 0.3, 0.4]]) {
      const [px2, pz2] = at(ox, 0.07);
      p.box(w, h, 0.03, 0xe9e1cc, px2, 1.62 + oy, pz2, [0, b.rot, 0]);
    }
    const [rx, rz] = at(0, 0);
    const rp = new Part(); addGableRoof(rp, 0, 0, 0, 2.9, 0.9, 0.34, tile, LY.vermilionDark);
    p.merge(rp, { t: [rx, 2.42, rz], r: [0, b.rot, 0] });
  }
  // 돌벤치
  for (const b of plan.benches) {
    p.box(1.8, 0.14, 0.52, LY.stoneLight, b.x, 0.47, b.z, [0, b.rot, 0]);
    for (const s of [-0.62, 0.62]) {
      const c = Math.cos(b.rot), sn = Math.sin(b.rot);
      p.box(0.24, 0.4, 0.44, LY.stone, b.x + s * c, 0.2, b.z - s * sn, [0, b.rot, 0]);
    }
  }
  // 석등 몸체(발광체는 인스턴스 등롱이 맡는다)
  for (const l of plan.stoneLanterns) {
    p.rbox(0.66, 0.24, 0.66, 0.05, LY.stoneDark, l.x, 0.12, l.z);
    p.cyl(0.13, 0.18, 1.0, LY.stone, l.x, 0.72, l.z, 6);
    p.box(0.68, 0.13, 0.68, LY.stone, l.x, 1.28, l.z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      p.box(0.08, 0.44, 0.08, LY.stoneDark, l.x + sx * 0.22, 1.57, l.z + sz * 0.22);
    p.box(0.82, 0.12, 0.82, LY.stoneDark, l.x, 1.84, l.z);
    p.box(0.5, 0.14, 0.5, LY.stone, l.x, 1.97, l.z);
    p.blob([l.x, 2.1, l.z], 0.12, 0.16, 0.12, LY.stoneDark, 6, 3);
  }
  return p;
}
