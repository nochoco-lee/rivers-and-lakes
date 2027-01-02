// hub-interiors.js — 열린 건물 실내 가구 생성기 (2026-12-29 Phase 3, 전 거점 밀도 개편)
// 예전에는 8×6m 오두막 기준의 고정 가구 3~5개만 놓아서, 28×15m·56×28m 전각도
// 99% 비어 보였다. 이제 (w, d, h)에 비례해 가구 수·줄 수·열 수를 정하고,
// 정문(0, +d/2)에서 제단·카운터(0, -d/2 쪽)까지 중앙 통로 |x| < 1.3은 항상 비운다.
// 좌표 규칙: 로컬 +z = 문, -z = 뒤(제단/카운터/약장). 실내 마루 윗면 y = 0.24.
// 탁자·침상 자리 규칙은 src/core/indoor.ts(및 게임 미러 indoor.js)와 같은 식이다.
// 2026-12-29 디테일 고도화: 사찰 융단·두툼한 방석·붉은 옻칠 기둥·연화대 금상,
// 객잔 깔개·상차림·보자기 카운터·등롱, 시설별 바닥 깔개·벽걸이·소품 보강.
// 깔개·융단은 바닥 위 2겹 박스(테두리 아래, 바탕 위, 윗면 간격 18~22mm)로 얹어
// z-fighting 없이 병합된다. 충돌은 두지 않는다(걸어 다니는 바닥 장식).
import { box, cyl, glowMat, mat } from "./scene.js";
import { M } from "./state.js";

// 사찰/도가 전각 느낌(제단·금상·방석·향로)을 쓸지 판정한다.
export function isTempleHall(signText, facility) {
  const s = signText || "";
  if (facility === "shrine") return true;
  if (/관아|지부|본부|무림맹|무관|표국|연락당|정보|첩보|징벌|형당|막사/.test(s)) return false;
  if (facility === "office" || facility === "martial" || facility === "info")
    return /대웅|천왕|나한|달마|계율|약사|법당|[전당각궁]$/.test(s);
  if (facility === "house")
    return /대웅|천왕|나한|달마|법당|[전궁]$/.test(s) && !/객|민가|댁|숙소|거처|방실/.test(s);
  if (facility === "warehouse")
    return /대웅|천왕|나한|달마|법당|[전당각]$/.test(s);
  return false;
}

// 반당·다관·객잔·기루·숙소의 둥근 탁자 자리 (로컬 좌표). src/core/indoor.ts 미러.
// 중앙 통로(|x| < 1.35)는 비우고 양옆 베이에만 놓는다. 객잔·기루는 오른쪽 맨 뒷줄
// 한 자리를 침상(bedSpots 첫 자리)에 내주고, 좁은 건물(w < 14)에서는 오른쪽 열을 뺀다.
export function diningTableSpots(w, d, facility) {
  if (facility === "house") {
    const spots = [[w / 4, 0.2]];
    if (w >= 20 && d >= 12) spots.push([-w / 4 - 0.2, 0.2]);
    return spots;
  }
  const aisle = 1.35;
  const bedSide = facility === "inn" || facility === "gisaeng";
  const cols = Math.max(1, Math.min(4, Math.floor((w / 2 - aisle - 1.15) / 3.4)));
  const rows = Math.max(1, Math.min(4, Math.floor((d - 3.2) / 3.6)));
  const xa = aisle + 1.15, xb = w / 2 - 1.15;
  const za = -d / 2 + 3.0, zb = d / 2 - 1.8;
  const xs = [];
  for (let k = 0; k < cols; k++) xs.push(cols === 1 ? (xa + xb) / 2 : xa + (k + 0.5) * (xb - xa) / cols);
  const zs = [];
  for (let r = 0; r < rows; r++) zs.push(rows === 1 ? (za + zb) / 2 : za + r * (zb - za) / (rows - 1));
  const spots = [];
  for (const z of zs) for (const x of xs) {
    spots.push([-x, z]);
    if (!(bedSide && w < 14)) spots.push([x, z]);
  }
  if (bedSide && rows > 1) { // 침상 자리(오른쪽 맨 뒤)와 겹치는 탁자 하나를 덜어 둔다
    const idx = spots.findIndex(([x, z]) => x > 0 && z === zs[0] && x === xs[xs.length - 1]);
    if (idx >= 0 && spots.length > 1) spots.splice(idx, 1);
  }
  return spots;
}

// 침상 자리 (로컬 좌표). 첫 침상은 indoorBed와 같은 자리다
// (house: 왼쪽 뒤, inn/gisaeng: 오른쪽 뒤).
export function bedSpots(w, d, facility) {
  const out = [];
  if (facility === "inn" || facility === "gisaeng") {
    const n = Math.max(1, Math.min(4, Math.floor((d - 2.2) / 4.6)));
    const z0 = -d / 2 + 1.6, z1 = d / 2 - 1.9;
    for (let i = 0; i < n; i++)
      out.push([w / 2 - 1.0, n === 1 ? z0 : z0 + (z1 - z0) * i / (n - 1)]);
    return out;
  }
  if (facility === "house") {
    const n = Math.max(1, Math.min(6, Math.floor((d - 3.2) / 2.45) + 1));
    const z0 = -d / 2 + 1.6, z1 = d / 2 - 1.55;
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? z0 : z0 + (z1 - z0) * i / (n - 1);
      out.push([-w / 2 + 1.0, z], [w / 2 - 1.0, z]);
    }
    return out;
  }
  return out;
}

export function buildInterior(ctx) {
  const { w, d, h, facility, signText, WOODC, DARK, accent, colLocal, platLocal, open } = ctx;
  const GOLD = 0xd9b13d, STONE = 0x9a8a76, LINEN = 0xe8dcc0, CY = 0.24;
  const CRIMSON = 0x8b261d, BRASS = 0xb8862e, TRIM = 0x5f3f24;
  const CUPS = [0xf4eee0, 0xd8c8a0, 0x9ab8c8, 0xd98a6a, 0x8aa86a, 0x8a6a9a];
  const QUILTS = [0x8b261d, 0x3f6a9a, 0x4a8a6a, 0x8a4a8a, 0xb8862e, 0x9a3a2a];
  const round2 = (v) => Math.round(v * 100) / 100;
  const hash = (lx, lz, m = 3) => ((Math.round(lx * 7 + lz * 11) % m) + m) % m;

  // --- 기본 조형 도우미 (밑면은 실내 마루 CY 위) ---
  const solid = (lx, lz, lw, ld, lh, color, y0 = CY, col = true) => {
    box(lw, lh, ld, color, lx, y0 + lh / 2, lz);
    if (col) colLocal(lx, lz, lw, ld, y0 + lh);
  };
  // 걷는 단상(대청·제단 대): 윗면을 step 발판 + step 충돌체로 등록해 플레이어·NPC 가 걸어 올라서서 그 위에 선다.
  // 예전에는 solid 충돌체만 있어서 단상 위에 서 있던 주인·고수(대청 0.22m·제단 0.34m)가 콜라이더 속에 파묻혔다 (2027-01-02 전 29거점).
  const dais = (lx, lz, lw, ld, lh, color) => {
    box(lw, lh, ld, color, lx, CY + lh / 2, lz);
    colLocal(lx, lz, lw, ld, CY + lh, { step: true });
    if (platLocal) platLocal(lx, lz, lw, ld, CY + lh);
  };
  const drum = (lx, lz, r, lh, color, y0 = CY, col = true) => {
    cyl(r, r, lh, color, lx, y0 + lh / 2, lz, M.chunkGroup, 12);
    if (col) colLocal(lx, lz, r * 2, r * 2, y0 + lh);
  };
  const orb = (lx, lz, r, color, y, glow = null, sy = 1) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), glow != null ? glowMat(glow, 0.9) : mat(color));
    m.position.set(lx, y, lz); m.scale.y = sy; m.castShadow = true; M.chunkGroup.add(m);
    return m;
  };
  const cushion = (lx, lz, color = 0xc9a15a) => {
    cyl(0.3, 0.34, 0.11, color, lx, CY + 0.055, lz, M.chunkGroup, 12);
    cyl(0.06, 0.06, 0.03, GOLD, lx, CY + 0.12, lz, M.chunkGroup, 8);
  };
  // 두툼한 사찰 방석 (~0.88×0.88, 금테 밑단 + 부푼 상판 + 금실 단추)
  const medCushion = (lx, lz, color, y0 = CY + 0.04) => {
    box(0.88, 0.035, 0.88, GOLD, lx, y0 + 0.0175, lz);
    box(0.82, 0.085, 0.82, color, lx, y0 + 0.0775, lz);
    const hi = color === 0x9a3a2a ? 0xb85a3a : color === 0xc9a15a ? 0xe8b84a : 0xd98a6a;
    box(0.62, 0.06, 0.62, hi, lx, y0 + 0.15, lz);
    cyl(0.065, 0.065, 0.03, GOLD, lx, y0 + 0.195, lz, M.chunkGroup, 8);
  };
  // 깔개·융단: 바닥 위 2겹 박스 (금테가 아래 깔리고 색 바탕이 위 → 윗면 간격 22mm)
  const rug = (lx, lz, lw, ld, color, border = GOLD, bw = 0.075) => {
    if (lw <= 0.25 || ld <= 0.25) return;
    box(lw + bw * 2, 0.016, ld + bw * 2, border, lx, CY + 0.008, lz).castShadow = false;
    box(lw, 0.016, ld, color, lx, CY + 0.03, lz).castShadow = false;
  };
  // 중앙 통로 융단 (입구 z=d/2 → zEnd). 금테 띠와 가로 무늬 밴드.
  const aisleRunner = (zEnd, rw = 1.7, color = CRIMSON, border = 0xb8862e) => {
    const z0 = d / 2 - 0.45, z1 = zEnd;
    const len = z0 - z1;
    if (len < 1.0 || rw <= 0.4) return;
    const cz = (z0 + z1) / 2;
    rug(0, cz, rw, len, color, border, 0.085);
    const bands = Math.max(0, Math.min(6, Math.floor(len / 2.4)));
    for (let i = 1; i <= bands; i++)
      box(rw - 0.08, 0.014, 0.11, border, 0, CY + 0.048, z0 - (len / (bands + 1)) * i).castShadow = false;
    box(rw, 0.014, 0.09, border, 0, CY + 0.048, z0 - 0.12).castShadow = false; // 입구 마감
    box(rw, 0.014, 0.09, border, 0, CY + 0.048, z1 + 0.12).castShadow = false; // 안쪽 마감
  };
  // 벽 하단 목재 걸레받이 (실내 둘레)
  const baseboards = () => {
    const t = 0.07, bh = 0.16;
    const zB = -d / 2 + 0.35 + t / 2, zF = d / 2 - 0.35 - t / 2;
    const xL = -(w / 2 - 0.35 - t / 2), xR = w / 2 - 0.35 - t / 2;
    const trim = (lx, lz, lw, ld) => box(lw, bh, ld, TRIM, lx, CY + bh / 2, lz).castShadow = false;
    trim(0, zB, w - 0.9, t);
    trim(xL, 0, t, d - 0.9);
    trim(xR, 0, t, d - 0.9);
    const doorW = w >= 9 ? 2.2 : 1.8;
    const fl = Math.max(0, (w - doorW) / 2 - 0.55);
    if (fl > 0.3) {
      trim(-(doorW / 2 + 0.2 + fl / 2), zF, fl, t);
      trim(doorW / 2 + 0.2 + fl / 2, zF, fl, t);
    }
  };
  // 옆벽에 세로로 걸어 둔 천/족자 (금막대 위아래)
  const wallBanner = (sx, lz, color = CRIMSON, bl = 0.95, bh = 1.15) => {
    const bx = sx * (w / 2 - 0.44), by = h - 0.35 - bh / 2;
    if (by - bh / 2 < CY + 2.1) return;
    box(0.05, bh, bl, color, bx, by, lz);
    box(0.08, 0.06, bl + 0.14, GOLD, bx, by + bh / 2 + 0.03, lz);
    box(0.08, 0.06, bl + 0.14, GOLD, bx, by - bh / 2 - 0.03, lz);
    orb(bx + sx * -0.04, lz, 0.09, GOLD, by, null, 0.7);
  };
  // 탁자상 다과 세트 (작은 쟁반 + 찻주전자 + 찻잔 2 + 접시)
  const teaSet = (lx, lz, y, v = 0) => {
    box(0.5, 0.025, 0.36, TRIM, lx, y + 0.012, lz).castShadow = false;
    const pot = CUPS[v % CUPS.length];
    orb(lx - 0.08, lz - 0.04, 0.1, pot, y + 0.12, null, 0.85);
    cyl(0.02, 0.03, 0.07, pot, lx - 0.08, y + 0.25, lz - 0.04, M.chunkGroup, 6);
    cyl(0.018, 0.024, 0.12, pot, lx + 0.04, y + 0.14, lz - 0.04, M.chunkGroup, 5).rotation.z = -0.95;
    cyl(0.05, 0.038, 0.065, 0xf4eee0, lx - 0.14, y + 0.055, lz + 0.1, M.chunkGroup, 8);
    cyl(0.05, 0.038, 0.065, 0xf4eee0, lx + 0.1, y + 0.055, lz + 0.1, M.chunkGroup, 8);
    cyl(0.085, 0.095, 0.02, 0xe8dcc0, lx + 0.14, y + 0.03, lz - 0.12, M.chunkGroup, 9);
    orb(lx + 0.14, lz - 0.12, 0.05, [0xd98a6a, 0xd94f3d, 0x9ab86a][v % 3], y + 0.05, null, 0.55);
  };
  const crate = (lx, lz, s = 0.9, lh = 0.85) => solid(lx, lz, s, s, lh, 0xa8885e);
  const barrel = (lx, lz, r = 0.36, lh = 0.82, color = 0x7a5a38) => {
    drum(lx, lz, r, lh, color);
    cyl(r + 0.03, r + 0.03, 0.07, TRIM, lx, CY + lh * 0.28, lz, M.chunkGroup, 12);
    cyl(r + 0.03, r + 0.03, 0.07, TRIM, lx, CY + lh * 0.78, lz, M.chunkGroup, 12);
  };
  const jar = (lx, lz, r = 0.24, color = 0x9a6a52) => {
    drum(lx, lz, r, 0.66, color);
    cyl(r * 0.55, r * 0.62, 0.14, 0x7a5238, lx, CY + 0.73, lz, M.chunkGroup, 9);
  };
  const hangLamp = (lx, lz, r = 0.15, color = 0xf2c14e) => {
    if (h < 3.4) return;
    const top = h - 0.12;
    cyl(0.018, 0.018, 0.42, DARK, lx, top - 0.21, lz, M.chunkGroup, 5);
    orb(lx, lz, r, color, top - 0.44 - r * 0.7, color, 0.86);
  };
  const standLamp = (lx, lz, glowColor = 0xffb050) => {
    cyl(0.26, 0.34, 0.16, STONE, lx, CY + 0.08, lz, M.chunkGroup, 10);
    cyl(0.06, 0.08, 1.25, DARK, lx, CY + 0.7, lz, M.chunkGroup, 8);
    const lamp = orb(lx, lz, 0.2, 0xf2c14e, CY + 1.5, glowColor, 0.85);
    cyl(0.23, 0.2, 0.07, GOLD, lx, CY + 1.73, lz, M.chunkGroup, 10);
    colLocal(lx, lz, 0.44, 0.44, CY + 1.7);
    return lamp;
  };
  const pillar = (lx, lz) => {
    cyl(0.16, 0.19, h, accent, lx, h / 2, lz, M.chunkGroup, 10);
    cyl(0.27, 0.32, 0.18, STONE, lx, 0.09, lz, M.chunkGroup, 10);
    colLocal(lx, lz, 0.42, 0.42, h);
  };
  const pillarX = Math.min(1.9, Math.max(1.6, w * 0.18));
  const pillarZs = d >= 15 ? [-d / 2 + 3.0, -d / 2 + 7.2, d / 2 - 7.2, d / 2 - 3.0]
    : d >= 9 ? [-(d / 2 - 2.9), d / 2 - 2.9] : [];
  const innerPillars = () => {
    if (open === false) return;
    for (const pz of pillarZs) { pillar(-pillarX, pz); pillar(pillarX, pz); }
  };
  const screen = (lx, lz, tw, th = 1.8, color = 0x5a6a8a, alongX = true) => {
    const panels = Math.max(2, Math.min(4, Math.round(tw / 0.62)));
    const pw = tw / panels;
    for (let i = 0; i < panels; i++) {
      const off = -tw / 2 + (i + 0.5) * pw;
      const c = i % 2 ? color : 0xd8d2c4;
      if (alongX) box(pw - 0.03, th, 0.08, c, lx + off, CY + th / 2, lz + (i % 2) * 0.06);
      else box(0.08, th, pw - 0.03, c, lx + (i % 2) * 0.06, CY + th / 2, lz + off);
    }
    if (alongX) box(tw, 0.08, 0.14, GOLD, lx, CY + th + 0.02, lz);
    else box(0.14, 0.08, tw, GOLD, lx, CY + th + 0.02, lz);
  };
  const roundTable = (lx, lz) => {
    // 식탁 아래 둥근 깔개 (3겹 원반: 바탕-금테-바탕)
    const rc = hash(lx, lz, 3);
    const pad = [0x8a3a2a, 0x9a6a52, 0x8a3a2a][rc];
    cyl(1.28, 1.32, 0.016, pad, lx, CY + 0.01, lz, M.chunkGroup, 16).castShadow = false;
    cyl(1.18, 1.22, 0.016, 0xb8862e, lx, CY + 0.026, lz, M.chunkGroup, 16).castShadow = false;
    cyl(1.1, 1.14, 0.016, pad, lx, CY + 0.042, lz, M.chunkGroup, 16).castShadow = false;
    // 탁자
    cyl(0.62, 0.62, 0.08, WOODC, lx, CY + 0.74, lz, M.chunkGroup, 14);
    cyl(0.1, 0.14, 0.72, DARK, lx, CY + 0.36, lz, M.chunkGroup, 10);
    cyl(0.3, 0.38, 0.08, DARK, lx, CY + 0.04, lz, M.chunkGroup, 10);
    colLocal(lx, lz, 1.34, 1.34, CY + 0.82);
    for (const s of [-1, 1]) {
      cyl(0.2, 0.24, 0.44, 0x6a4a30, lx + s * 0.95, CY + 0.22, lz, M.chunkGroup, 10);
      cyl(0.05, 0.07, 0.06, DARK, lx + s * 0.95, CY + 0.47, lz, M.chunkGroup, 8);
    }
    // 상차림: 탁자보 러너 + 찻주전자 + 찻잔·사발·접시·젓가락통
    const top = CY + 0.78, v = hash(lx, lz, 6);
    box(1.14, 0.02, 0.3, [CRIMSON, 0x3f6a9a, 0x4a8a6a][rc], lx, top + 0.012, lz).castShadow = false;
    const potC = CUPS[v % CUPS.length];
    orb(lx - 0.2, lz - 0.16, 0.14, potC, top + 0.15, null, 0.82);
    cyl(0.028, 0.042, 0.1, potC, lx - 0.2, top + 0.31, lz - 0.16, M.chunkGroup, 6); // 꼭지
    cyl(0.02, 0.028, 0.15, potC, lx - 0.05, top + 0.18, lz - 0.1, M.chunkGroup, 5).rotation.z = -0.95; // 주둥이
    for (const [dx, dz, ci] of [[0.22, 0.12, 0], [0.06, -0.2, 1], [-0.3, 0.14, 2]])
      cyl(0.06, 0.045, 0.075, CUPS[ci], lx + dx, top + 0.05, lz + dz, M.chunkGroup, 8);
    cyl(0.13, 0.09, 0.07, 0xd8c8a0, lx + 0.28, top + 0.045, lz - 0.18, M.chunkGroup, 9); // 밥사발
    cyl(0.15, 0.16, 0.02, 0xe8dcc0, lx - 0.02, top + 0.02, lz + 0.2, M.chunkGroup, 10); // 접시
    orb(lx - 0.02, lz + 0.2, 0.08, [0xd98a6a, 0xd94f3d, 0x9ab86a][v % 3], top + 0.05, null, 0.5); // 음식
    cyl(0.03, 0.03, 0.22, 0x6a4a30, lx + 0.38, top + 0.03, lz + 0.16, M.chunkGroup, 6).rotation.z = Math.PI / 2; // 젓가락통
  };
  const bed = (lx, lz, color = 0x7d8a9a, idx = 0) => {
    solid(lx, lz, 1.05, 2.1, 0.38, color);
    box(0.94, 0.16, 1.96, 0xe2d8c0, lx, CY + 0.46, lz);
    box(0.68, 0.16, 0.4, 0xf4eee0, lx, CY + 0.56, lz - 0.74);           // 베개
    box(0.32, 0.11, 0.34, 0xf4eee0, lx - 0.28, CY + 0.57, lz - 0.74);   // 작은 베개
    const qc = QUILTS[idx % QUILTS.length];
    box(0.96, 0.1, 1.02, qc, lx, CY + 0.52, lz + 0.42);                 // 색 이불
    box(0.98, 0.05, 0.13, GOLD, lx, CY + 0.585, lz + 0.02);             // 이불 금테
    box(0.7, 0.1, 0.34, 0xe2d8c0, lx, CY + 0.6, lz + 0.84);             // 발치 접은 이불
  };
  const weaponRack = (lx, lz, alongZ = true) => {
    if (alongZ) {
      solid(lx, lz, 0.42, 2.2, 1.55, DARK);
      box(0.5, 0.1, 2.3, DARK, lx, CY + 1.62, lz);
      for (let i = 0; i < 5; i++) {
        const zz = lz - 0.9 + i * 0.45;
        cyl(0.035, 0.035, 2.0, i % 2 ? 0x5a6a7a : 0x8a6a48, lx, CY + 1.05, zz, M.chunkGroup, 6);
        cyl(0.06, 0.02, 0.26, 0xc2c2c8, lx, CY + 2.12, zz, M.chunkGroup, 6);
      }
    } else {
      solid(lx, lz, 2.2, 0.42, 1.55, DARK);
      box(2.3, 0.1, 0.5, DARK, lx, CY + 1.62, lz);
      for (let i = 0; i < 5; i++) {
        const xx = lx - 0.9 + i * 0.45;
        cyl(0.035, 0.035, 2.0, i % 2 ? 0x5a6a7a : 0x8a6a48, xx, CY + 1.05, lz, M.chunkGroup, 6);
        cyl(0.06, 0.02, 0.26, 0xc2c2c8, xx, CY + 2.12, lz, M.chunkGroup, 6);
      }
    }
  };
  const counterBack = (cw, above = true) => {
    const cz = -d / 2 + 1.2;
    solid(0, cz, cw, 0.72, 0.98, WOODC);
    box(cw + 0.14, 0.09, 0.88, DARK, 0, CY + 1.03, cz);                 // 진한 목재 상판
    box(cw + 0.02, 0.035, 0.05, GOLD, 0, CY + 0.99, cz + 0.445);        // 황동 앞테
    box(cw * 0.78, 0.5, 0.035, CRIMSON, 0, CY + 0.58, cz + 0.38);       // 붉은 보자기 휘장
    box(cw * 0.78, 0.05, 0.05, GOLD, 0, CY + 0.85, cz + 0.38);          // 휘장 금테 (위)
    box(cw * 0.78, 0.05, 0.05, GOLD, 0, CY + 0.31, cz + 0.38);          // 휘장 금테 (아래)
    orb(0, cz + 0.41, 0.13, GOLD, CY + 0.59, null, 0.9);           // 가운데 금매듭
    if (above) { // 카운터 위 소품 자리
      const n = Math.max(2, Math.min(5, Math.floor(cw / 0.9)));
      for (let i = 0; i < n; i++) {
        const bx = -cw / 2 + (i + 0.5) * (cw / n);
        cyl(0.09, 0.11, 0.3, [0x9ab8c8, 0xd98a6a, 0xc2a878, 0x8a6a9a, 0x5a8a4a][i % 5], bx, CY + 1.2, cz - 0.12, M.chunkGroup, 8);
      }
      if (cw >= 2.4) { // 장부·주판
        box(0.4, 0.05, 0.3, LINEN, cw / 2 - 0.55, CY + 1.16, cz + 0.16);
        box(0.46, 0.05, 0.24, TRIM, -cw / 2 + 0.6, CY + 1.16, cz + 0.16);
        for (let k = 0; k < 4; k++)
          orb(-cw / 2 + 0.42 + k * 0.12, cz + 0.16, 0.035, [0xd94f3d, 0xf2c14e][k % 2], CY + 1.21, null, 0.7);
      }
    }
  };
  const wallShelves = (opts = {}) => { // 좌우 옆벽 선반 줄 (뒤쪽부터)
    const len = 1.9, depth = 0.5;
    const n = Math.max(1, Math.min(4, Math.floor((d - 4.4) / 2.1)));
    for (const s of opts.sides || [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const lz = -d / 2 + 2.5 + (i * (d - 4.9 - len)) / Math.max(1, n - 1);
        const lx = s * (w / 2 - 0.35 - depth / 2);
        solid(lx, lz, depth, len, 1.9, DARK);
        box(0.56, 0.07, len + 0.1, TRIM, lx - s * 0.02, CY + 1.93, lz); // 선반 상판 목테
        for (let k = 0; k < 3; k++) {
          const zz = lz - 0.62 + k * 0.62;
          if (opts.kind === "cloth") {
            for (let b = 0; b < 3; b++)
              box(0.36, 0.2, 0.5, [0xc23a4a, 0x3f6a9a, 0xd9a13d, 0x4a8a6a, 0xe8dcc0, 0x8a4a8a][(i * 3 + k + b) % 6],
                lx, CY + 0.55 + b * 0.42, zz);
          } else if (opts.kind === "jars") { // 항아리·술병·사발 번갈아
            const c1 = [0xc2a878, 0x9ab8c8, 0xd98a6a, 0x8aa86a][(i + k) % 4];
            if ((i + k) % 3 === 0) { // 키 큰 술병 + 작은 단지
              cyl(0.07, 0.09, 0.38, c1, lx, CY + 1.83, zz - 0.14, M.chunkGroup, 8);
              cyl(0.03, 0.04, 0.1, 0x7a5238, lx, CY + 2.06, zz - 0.14, M.chunkGroup, 7);
              cyl(0.1, 0.12, 0.24, [0xd98a6a, 0x9ab8c8, 0xc2a878][k], lx, CY + 1.76, zz + 0.15, M.chunkGroup, 9);
            } else if ((i + k) % 3 === 1) { // 사발 두 개 겹치기
              cyl(0.12, 0.08, 0.09, 0xe8dcc0, lx, CY + 1.685, zz, M.chunkGroup, 9);
              cyl(0.11, 0.075, 0.08, 0xd8c8a0, lx, CY + 1.77, zz, M.chunkGroup, 9);
              cyl(0.08, 0.1, 0.24, c1, lx, CY + 1.86, zz + 0.02, M.chunkGroup, 9);
            } else {
              cyl(0.13, 0.15, 0.32, c1, lx, CY + 1.99 - 0.16, zz, M.chunkGroup, 9);
            }
          } else {
            box(0.34, 0.3, 0.46, [0xc2a878, 0x9ab8c8, 0xd98a6a, 0x8aa86a][(i + k) % 4], lx, CY + 1.98, zz);
          }
        }
      }
    }
  };

  // 시설별 스타일 결정 (사찰·도가 전각은 office/house/shrine 이어도 temple)
  const style = isTempleHall(signText, facility) ? "temple"
    : facility === "martial" || facility === "info" ? "office"
    : facility === "caravan" ? "shop" : facility;

  // ===================== 사찰·도가 전각 =====================
  const temple = () => {
    const s = signText || "";
    const isBell = /종루|종각/.test(s);
    const isDrum = /고루|고각|법고/.test(s);
    const hasRack = w >= 14 && /나한|계율|천왕|달마|연무|연화|자소궁|보현|옥허|청해|상청|복마|자비|설법|집법|교율|검율/.test(s);
    // 붉은 옻칠 기둥: 주춧돌 + 금테 두름 + 공포 받침
    if (open !== false) {
      for (const pz of pillarZs) for (const sx of [-1, 1]) {
        const px = sx * pillarX;
        box(0.66, 0.09, 0.66, 0x9a8a76, px, CY + 0.045, pz).castShadow = false; // 주춧돌 판
        cyl(0.3, 0.36, 0.22, STONE, px, CY + 0.11, pz, M.chunkGroup, 10);       // 주춧돌
        cyl(0.17, 0.2, h, CRIMSON, px, h / 2, pz, M.chunkGroup, 10);            // 붉은 옻칠 기둥
        cyl(0.215, 0.215, 0.07, GOLD, px, CY + 0.3, pz, M.chunkGroup, 10);      // 하단 금테
        cyl(0.2, 0.2, 0.08, GOLD, px, h - 0.42, pz, M.chunkGroup, 10);          // 상단 금테
        box(0.58, 0.2, 0.58, 0x5a4a3a, px, h - 0.1, pz);                        // 공포 받침
        colLocal(px, pz, 0.42, 0.42, h);
      }
    }
    baseboards();
    const back = -d / 2 + 0.44;
    // 후면 대형 벽화 + 금테 + 연꽃 문양 띠
    const muralW = Math.min(w * 0.58, 9);
    const muralH = Math.min(h * 0.56, 3.0);
    const muralBase = CY + 1.35;
    box(muralW, muralH, 0.1, 0x7a3a2a, 0, muralBase + muralH / 2, back);
    box(muralW + 0.24, 0.1, 0.14, GOLD, 0, muralBase + muralH + 0.05, back);
    box(muralW + 0.24, 0.1, 0.14, GOLD, 0, muralBase, back);
    for (const sx of [-1, 1]) box(0.1, muralH, 0.14, GOLD, sx * (muralW / 2 + 0.05), muralBase + muralH / 2, back);
    orb(0, back + 0.1, Math.min(muralW * 0.15, 0.75), GOLD, muralBase + muralH * 0.56);
    for (let i = 0; i < 5; i++)
      orb(-muralW * 0.36 + i * muralW * 0.18, back + 0.1, 0.11, GOLD, muralBase + 0.28, null, 0.8);
    // 벽화 양옆 붉은 현수막 (금막대·술)
    if (w >= 12) for (const sx of [-1, 1]) {
      const bx = sx * (muralW / 2 + 0.85);
      if (bx + 0.45 > w / 2 - 0.5) continue;
      box(0.95, 0.07, 0.07, 0x5f3f24, bx, h - 0.55, -d / 2 + 0.78);
      box(0.55, 2.2, 0.05, CRIMSON, bx, h - 0.7 - 1.1, -d / 2 + 0.78);
      box(0.62, 0.06, 0.07, GOLD, bx, h - 0.73, -d / 2 + 0.78);
      box(0.58, 0.1, 0.06, GOLD, bx, h - 2.9, -d / 2 + 0.78);
      orb(bx, -d / 2 + 0.81, 0.12, GOLD, h - 1.6, null, 0.6);
    }
    // 중앙 제단: 2단 단상(걷는 단상) + 금테 + 제단 탁자
    const altarW = Math.min(w * 0.52, 5.4);
    const daisZ = -d / 2 + 1.7;
    dais(0, daisZ, altarW + 1.2, 2.1, 0.34, STONE);
    solid(0, daisZ - 0.15, altarW + 0.5, 1.45, 0.3, 0xb8a888, CY + 0.34, false);
    box(altarW + 0.56, 0.05, 1.5, GOLD, 0, CY + 0.365, daisZ - 0.15).castShadow = false;
    const tableZ = -d / 2 + 1.45, tableW = altarW * 0.68;
    solid(0, tableZ, tableW, 0.6, 0.56, DARK, CY + 0.64, false);
    box(tableW + 0.1, 0.08, 0.7, GOLD, 0, CY + 1.24, tableZ);
    // 붉은 제단보 + 금술 장식
    box(tableW + 0.08, 0.62, 0.045, CRIMSON, 0, CY + 0.64 + 0.3, tableZ + 0.325);
    box(tableW + 0.14, 0.07, 0.065, GOLD, 0, CY + 1.19, tableZ + 0.325);
    box(tableW + 0.08, 0.07, 0.065, GOLD, 0, CY + 0.69, tableZ + 0.325);
    orb(0, tableZ + 0.36, 0.15, GOLD, CY + 0.98, null, 0.9);
    // 촛대 (두툼한 황동 촛대 + 밀랍 + 불꽃)
    for (const sx of [-1, 1]) {
      const cx = sx * (altarW * 0.42 + 0.35), cz = -d / 2 + 1.52;
      cyl(0.17, 0.22, 0.1, BRASS, cx, CY + 0.69, cz, M.chunkGroup, 10);
      cyl(0.045, 0.07, 0.72, GOLD, cx, CY + 1.04, cz, M.chunkGroup, 8);
      cyl(0.15, 0.09, 0.07, GOLD, cx, CY + 1.42, cz, M.chunkGroup, 10);
      cyl(0.055, 0.06, 0.24, 0xf4eee0, cx, CY + 1.57, cz, M.chunkGroup, 8);
      orb(cx, cz, 0.085, 0xffd070, CY + 1.74, 0xffc060, 1.55);
    }
    // 금상 / 범종 / 법고
    const stH = Math.min(Math.max(h * 0.34, 1.3), 2.2);
    const sz = -d / 2 + 1.12, sy = CY + 0.64;
    if (isBell) {
      for (const sx of [-1, 1]) solid(sx * 1.25, -d / 2 + 2.4, 0.26, 0.26, 3.2, DARK, CY + 0.64, false);
      box(3.1, 0.28, 0.32, DARK, 0, CY + 3.84, -d / 2 + 2.4);
      box(3.1, 0.08, 0.34, GOLD, 0, CY + 3.68, -d / 2 + 2.4);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.9, 1.5, 16), mat(0x62604c));
      bell.position.set(0, CY + 2.72, -d / 2 + 2.4); bell.castShadow = true; M.chunkGroup.add(bell);
      cyl(0.96, 0.96, 0.14, 0x3a3a34, 0, CY + 1.94, -d / 2 + 2.4, M.chunkGroup, 16);
      cyl(0.11, 0.11, 0.5, 0x3a3a34, 0, CY + 3.42, -d / 2 + 2.4, M.chunkGroup, 8);
      cyl(0.1, 0.13, 0.85, WOODC, 1.35, CY + 2.1, -d / 2 + 3.2, M.chunkGroup, 8).rotation.z = 0.5; // 종채
    } else if (isDrum) {
      for (const sx of [-1, 1]) solid(sx * 1.15, -d / 2 + 2.5, 0.26, 0.26, 1.5, DARK, CY + 0.64, false);
      solid(0, -d / 2 + 2.5, 2.5, 0.7, 0.2, DARK, CY + 2.0, false);
      const dr = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 1.25, 16), mat(0x9a3a2a));
      dr.rotation.z = Math.PI / 2; dr.position.set(0, CY + 2.75, -d / 2 + 2.5);
      dr.castShadow = true; M.chunkGroup.add(dr);
      for (const sx of [-1, 1]) cyl(0.84, 0.84, 0.08, 0xe8dcc0, sx * 0.63, CY + 2.75, -d / 2 + 2.5, M.chunkGroup, 16).rotation.z = Math.PI / 2;
    } else {
      // 연화대: 3단 금대 + 연꽃잎 10장
      cyl(0.62, 0.68, 0.14, BRASS, 0, sy + 0.07, sz, M.chunkGroup, 14);
      cyl(0.52, 0.6, 0.16, GOLD, 0, sy + 0.22, sz, M.chunkGroup, 14);
      cyl(0.6, 0.48, 0.16, GOLD, 0, sy + 0.38, sz, M.chunkGroup, 14);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        orb(Math.cos(a) * 0.58, sz + Math.sin(a) * 0.58, 0.15, 0xd9b13d, sy + 0.34, null, 0.6);
      }
      const bodyY = sy + 0.46;
      cyl(0.46, 0.5, 0.1, BRASS, 0, bodyY + 0.05, sz, M.chunkGroup, 14);              // 옷자락 주름
      cyl(0.2, 0.42, stH * 0.52, GOLD, 0, bodyY + stH * 0.26, sz, M.chunkGroup, 14);  // 법의 (원추)
      orb(0, sz, 0.3, GOLD, bodyY + stH * 0.56, null, 0.5);                      // 어깨 두루마기
      orb(0, sz + 0.2, 0.13, 0xe8b84a, bodyY + stH * 0.42, null, 0.6);                 // 합장한 손
      orb(0, sz, 0.175, 0xe8b84a, bodyY + stH * 0.68, null, 1.05);                    // 얼굴
      orb(0, sz, 0.085, BRASS, bodyY + stH * 0.8, null, 0.95);                        // 육계 (정수리)
      // 광배: 머리 뒤 원광 + 금테 고리
      const haloY = bodyY + stH * 0.68;
      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.52, 20), glowMat(0xffd070, 0.45));
      halo.position.set(0, haloY, sz - 0.44); M.chunkGroup.add(halo);
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.045, 6, 20), mat(GOLD));
      haloRing.position.set(0, haloY, sz - 0.43); M.chunkGroup.add(haloRing);
    }
    // 제단 양옆 공양탁 (과일·촛불)
    if (w >= 14) for (const sx of [-1, 1]) {
      const ox = sx * Math.min(w * 0.32, altarW / 2 + 1.9);
      if (Math.abs(ox) + 0.9 > w / 2 - 0.7) continue;
      const oz = -d / 2 + 1.5;
      solid(ox, oz, 1.5, 0.7, 0.66, 0x6a4a30);
      box(1.58, 0.07, 0.78, GOLD, ox, CY + 0.7, oz);
      for (let k = 0; k < 3; k++)
        orb(ox - 0.45 + k * 0.45, oz, 0.12, [0xd94f3d, 0xf2c14e, 0xb86a8a][k], CY + 0.86, null, 0.85);
    }
    // 중앙 통로 붉은 융단 (입구 → 제단 앞)
    aisleRunner(daisZ + 1.12, Math.min(2.0, Math.max(1.3, w * 0.075)), CRIMSON, GOLD);
    // 향로: 넓은 청동 삼족 향로 + 타는 숯불·향불
    const incZ = -d / 2 + 3.25;
    if (incZ < d / 2 - 1.6) {
      cyl(0.55, 0.62, 0.08, STONE, 0, CY + 0.04, incZ, M.chunkGroup, 12);
      for (const a of [0.5, 2.6, 4.7])
        cyl(0.055, 0.075, 0.42, 0x6a5a44, Math.cos(a) * 0.34, CY + 0.29, incZ + Math.sin(a) * 0.34, M.chunkGroup, 7);
      cyl(0.52, 0.34, 0.36, 0x6a5a44, 0, CY + 0.66, incZ, M.chunkGroup, 14);
      cyl(0.58, 0.52, 0.09, BRASS, 0, CY + 0.86, incZ, M.chunkGroup, 14);
      for (const sx of [-1, 1]) box(0.16, 0.08, 0.06, BRASS, sx * 0.6, CY + 0.84, incZ);
      orb(0, incZ, 0.4, 0xff6a1a, CY + 0.9, 0xff7a2a, 0.28);
      for (const a of [0.4, 2.2, 4.0]) {
        cyl(0.016, 0.016, 0.5, 0x8a3a2a, Math.cos(a) * 0.13, CY + 1.14, incZ + Math.sin(a) * 0.13, M.chunkGroup, 5);
        orb(Math.cos(a) * 0.13, incZ + Math.sin(a) * 0.13, 0.032, 0xffa050, CY + 1.4, 0xffa050, 1.2);
      }
      colLocal(0, incZ, 1.05, 1.05, CY + 0.95);
    }
    // 방석 줄: 통로 가까이 촘촘히 + 베이 깔개
    const bx0 = Math.max(pillarX + 0.95, 2.35), bx1 = w / 2 - (hasRack ? 1.7 : 1.15);
    const bz0 = Math.max(-d / 2 + 3.85, incZ + 1.35), bz1 = d / 2 - 1.85;
    if (bx1 - bx0 > 0.4 && bz1 > bz0) {
      const cw = 1.06, cd = 1.12;
      const cols = Math.max(1, Math.min(5, Math.floor((bx1 - bx0) / cw) + 1));
      const rows = Math.max(1, Math.min(6, Math.floor((bz1 - bz0) / cd) + 1));
      const mcx = (bx0 + bx1) / 2, mcz = (bz0 + bz1) / 2;
      const mw = (bx1 - bx0) + 1.1, md = (bz1 - bz0) + 1.1;
      for (const sx of [-1, 1]) {
        if (mcx - mw / 2 < 0.4) continue; // 통로 침범 방지
        rug(sx * mcx, mcz, mw, md, 0x6a2a3a, BRASS, 0.07);
      }
      for (const sx of [-1, 1]) for (let r = 0; r < rows; r++) {
        const z = rows === 1 ? mcz : bz0 + r * (bz1 - bz0) / (rows - 1);
        for (let c = 0; c < cols; c++) {
          const x = cols === 1 ? mcx : bx0 + c * (bx1 - bx0) / (cols - 1);
          const t = (r + c) % 3;
          medCushion(sx * x, z, t === 0 ? 0x9a3a2a : t === 1 ? 0xc9a15a : 0xb85a3a);
        }
      }
    }
    // 목어 (나한·계율·대웅·천왕 계열)
    if (w >= 14 && !isBell && !isDrum) {
      const fx = -(altarW / 2 + 0.9), fz = -d / 2 + 3.4;
      cyl(0.12, 0.16, 0.44, DARK, fx, CY + 0.22, fz, M.chunkGroup, 8);
      orb(fx, fz, 0.3, 0x8a5a2e, CY + 0.62, null, 0.72);
      box(0.5, 0.07, 0.05, 0x2a2420, fx, CY + 0.62, fz + 0.05);
      cyl(0.025, 0.025, 0.36, 0x8a6a44, fx + 0.18, CY + 0.72, fz + 0.2, M.chunkGroup, 6).rotation.z = 0.5; // 목탁채
    }
    // 무기 거치대 (나한·계율·연무·천왕·달마 등 무승 전각)
    if (hasRack) {
      weaponRack(-(w / 2 - 0.75), d / 2 - 3.0);
      if (w >= 20) weaponRack(w / 2 - 0.75, d / 2 - 3.0);
    }
    // 앞쪽 낮은 염경대 (펼친 경전)
    if (w >= 16 && !isBell && !isDrum) {
      const bz = d / 2 - 0.95;
      for (const sx of [-1, 1]) {
        const bLen = Math.min(w * 0.26, 4.4), bCx = sx * Math.max(2.9, w * 0.24);
        if (Math.abs(bCx) + bLen / 2 > w / 2 - 0.55 || Math.abs(bCx) - bLen / 2 < 1.15) continue;
        solid(bCx, bz, bLen, 0.55, 0.4, WOODC);
        box(bLen + 0.06, 0.05, 0.6, TRIM, bCx, CY + 0.43, bz);
        for (let k = -1; k <= 1; k++) {
          box(0.62, 0.045, 0.34, LINEN, bCx + k * (bLen * 0.3), CY + 0.47, bz);
          box(0.56, 0.03, 0.05, 0x8a3a2a, bCx + k * (bLen * 0.3), CY + 0.5, bz + 0.1); // 경전 글줄
        }
      }
    }
    // 옆벽 족자 (넓은 전각)
    if (w >= 16) {
      wallBanner(-1, 0, CRIMSON); wallBanner(1, 0, CRIMSON);
      if (d >= 14) { wallBanner(-1, -d / 4, 0x4a5a7a); wallBanner(1, -d / 4, 0x4a5a7a); }
    }
    hangLamp(-(w / 4 + 0.2), -d / 4, 0.15, 0xf2c14e);
    hangLamp(w / 4 + 0.2, -d / 4, 0.15, 0xf2c14e);
    if (w >= 20) { hangLamp(-(w / 4 + 0.2), d / 4, 0.15, 0xf2c14e); hangLamp(w / 4 + 0.2, d / 4, 0.15, 0xf2c14e); }
  };

  // ===================== 관아·장문·표국 (일반 office) =====================
  const office = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 2.7, Math.min(1.6, Math.max(1.1, w * 0.06)), 0x4a5a7a, 0xb8862e);
    const deskW = Math.min(w * 0.36, 4.4);
    // 대청 단상(걷는 단상) + 책상 + 의자
    dais(0, -d / 2 + 1.7, deskW + 0.9, 1.7, 0.22, STONE);
    solid(0, -d / 2 + 1.75, deskW, 0.95, 0.8, DARK, CY + 0.22);
    box(deskW + 0.12, 0.08, 1.04, TRIM, 0, CY + 0.22 + 0.84, -d / 2 + 1.75);
    box(deskW + 0.04, 0.035, 0.05, GOLD, 0, CY + 0.22 + 0.8, -d / 2 + 1.75 + 0.52); // 책상 황동 앞테
    for (let i = 0; i < 3; i++)
      box(0.44, 0.05, 0.3, LINEN, -deskW / 3 + i * deskW / 3, CY + 0.22 + 0.9, -d / 2 + 1.75);
    cyl(0.07, 0.08, 0.24, 0x2a2420, deskW / 2 - 0.45, CY + 0.22 + 1.02, -d / 2 + 1.6, M.chunkGroup, 8); // 붓꽂이
    box(0.28, 0.05, 0.2, 0x2a2420, deskW / 3, CY + 0.22 + 0.9, -d / 2 + 1.95); // 벼루
    orb(deskW / 3 + 0.02, -d / 2 + 1.95, 0.055, 0xd94f3d, CY + 0.22 + 0.96, null, 0.9); // 인장
    orb(deskW / 2 - 0.05, -d / 2 + 2.02, 0.1, 0xffd070, CY + 0.22 + 1.24, 0xffc060, 1.15); // 책상 등잔
    cyl(0.05, 0.07, 0.14, BRASS, deskW / 2 - 0.05, CY + 0.22 + 1.11, -d / 2 + 2.02, M.chunkGroup, 8);
    solid(0, -d / 2 + 0.82, 0.9, 0.55, 0.85, 0x6a4a30); // 대청 의자
    // 뒤쪽 병풍 (3~5폭)
    const pan = Math.max(3, Math.min(5, Math.round(deskW / 0.8)));
    const pw = Math.min(deskW * 1.15, 4.6) / pan;
    for (let i = 0; i < pan; i++)
      box(pw - 0.04, Math.min(h * 0.5, 2.2), 0.09, i % 2 ? 0xd8d2c4 : 0x4a5a7a,
        -Math.min(deskW * 1.15, 4.6) / 2 + (i + 0.5) * pw, CY + 1.12, -d / 2 + 0.48 + (i % 2) * 0.05);
    // 양옆 서가·두루마리 선반
    wallShelves({ kind: "scrolls" });
    // 좌우 손님용 의자·탁자 줄
    if (w >= 11) {
      const rows = Math.max(1, Math.min(3, Math.floor((d - 4.6) / 2.4)));
      const gx = Math.max(2.9, w * 0.26);
      for (const sx of [-1, 1]) for (let r = 0; r < rows; r++) {
        const z = rows === 1 ? (d / 2 - 2.2) : -d / 2 + 3.5 + r * ((d - 5.8) / (rows - 1));
        solid(sx * gx, z, 1.15, 0.6, 0.4, WOODC);
        box(1.21, 0.05, 0.66, TRIM, sx * gx, CY + 0.42, z);
        cyl(0.05, 0.06, 0.09, 0xf4eee0, sx * gx - 0.2, CY + 0.49, z, M.chunkGroup, 8); // 찻잔
        if (w >= 14) {
          for (const cs of [-1, 1]) solid(sx * gx + cs * 0.88, z, 0.42, 0.42, 0.46, 0x5f4630);
        } else {
          for (const cs of [-1, 1]) solid(sx * gx, z + cs * 0.8, 0.42, 0.42, 0.46, 0x5f4630);
        }
      }
    }
    // 화로/등잔대 (문 안쪽 양옆)
    if (w >= 9) { standLamp(-(w / 2 - 1.0), d / 2 - 1.4); standLamp(w / 2 - 1.0, d / 2 - 1.4); }
    // 무기 거치대 (군사·규율 계열)
    if (w >= 14 && /무관|표국|계율|집법|형당|교율|검율|청규|징벌|호법|본당|연무|분타|본부|관아/.test(signText || "")) {
      weaponRack(-(w / 2 - 0.72), d / 2 - 3.1);
      weaponRack(w / 2 - 0.72, d / 2 - 3.1);
    }
    if (w >= 16) { wallBanner(-1, 0, 0x4a5a7a); wallBanner(1, 0, 0x4a5a7a); }
    hangLamp(-Math.min(w / 4, 3), d / 5, 0.14, 0xf2c14e);
    hangLamp(Math.min(w / 4, 3), d / 5, 0.14, 0xf2c14e);
  };

  // ===================== 객잔·주루·다관·기루 =====================
  const dining = () => {
    innerPillars();
    const bedSide = facility === "inn" || facility === "gisaeng";
    const isTea = facility === "tea";
    const lampColor = facility === "gisaeng" ? 0xd94f3d : 0xf2c14e;
    baseboards();
    // 중앙 통로 따뜻한 융단 러너 (입구 → 카운터 앞)
    aisleRunner(-d / 2 + 1.75, Math.min(1.7, Math.max(1.2, w * 0.09)),
      facility === "gisaeng" ? 0x8a3a5a : isTea ? 0x6a7a5a : 0x8a3a2a, 0xb8862e);
    // 뒤쪽 카운터 + 술·차 선반
    const cw = Math.min(Math.max(w * 0.42, 2.4), 6.4);
    counterBack(cw);
    solid(0, -d / 2 + 0.6, cw + 0.7, 0.42, 2.05, DARK, CY, false);
    const shelfN = Math.max(3, Math.min(7, Math.floor(cw / 0.72)));
    for (let hy = 0; hy < 3; hy++)
      box(cw + 0.76, 0.06, 0.48, 0x6a4a30, 0, CY + 0.72 + hy * 0.56, -d / 2 + 0.62);
    box(cw + 0.8, 0.06, 0.5, GOLD, 0, CY + 2.08, -d / 2 + 0.62); // 선반 머리 금테
    for (let i = 0; i < shelfN; i++) {
      const bx = -cw / 2 + (i + 0.5) * (cw / shelfN);
      for (let hy = 0; hy < 3; hy++) {
        const c1 = [0x9ab8c8, 0xd98a6a, 0xc2a878, 0x8a6a9a, 0x5a8a4a][(i + hy) % 5];
        const by = CY + 0.72 + hy * 0.56;
        if ((i + hy * 2) % 3 === 0) { // 큰 항아리 + 뚜껑
          cyl(0.13, 0.15, 0.36, c1, bx, by + 0.21, -d / 2 + 0.64, M.chunkGroup, 9);
          cyl(0.1, 0.11, 0.05, 0x7a5238, bx, by + 0.415, -d / 2 + 0.64, M.chunkGroup, 9);
        } else if ((i + hy * 2) % 3 === 1) { // 병 두 개
          cyl(0.055, 0.075, 0.34, c1, bx - 0.08, by + 0.19, -d / 2 + 0.62, M.chunkGroup, 8);
          cyl(0.025, 0.035, 0.1, 0x7a5238, bx - 0.08, by + 0.4, -d / 2 + 0.62, M.chunkGroup, 6);
          cyl(0.06, 0.08, 0.26, [0xd98a6a, 0x9ab8c8, 0xc2a878][i % 3], bx + 0.09, by + 0.15, -d / 2 + 0.66, M.chunkGroup, 8);
        } else { // 사발 두 개 겹침 + 소금 단지
          cyl(0.12, 0.08, 0.09, 0xe8dcc0, bx - 0.06, by + 0.065, -d / 2 + 0.64, M.chunkGroup, 9);
          cyl(0.11, 0.075, 0.08, 0xd8c8a0, bx - 0.06, by + 0.15, -d / 2 + 0.64, M.chunkGroup, 9);
          cyl(0.085, 0.1, 0.22, c1, bx + 0.13, by + 0.13, -d / 2 + 0.62, M.chunkGroup, 9);
        }
      }
    }
    // 양옆 벽 선반 (차·술 항아리) — 객잔·기루는 침상이 있는 오른쪽 벽을 비운다
    wallShelves({ kind: "jars", sides: bedSide ? [-1] : [-1, 1] });
    // 탁자·걸상 격자
    for (const [tx, tz] of diningTableSpots(w, d, facility)) roundTable(tx, tz);
    // 침상 (객잔·기루)
    bedSpots(w, d, facility).forEach(([bx, bz], i) =>
      bed(bx, bz, facility === "gisaeng" ? 0x8a5a7a : 0x5a6a8a, i));
    // 침상 앞 접이 병풍 (객잔·기루, 넓은 곳)
    if (bedSide && w >= 14) {
      const bs = bedSpots(w, d, facility)[0];
      if (bs) screen(bs[0] - 1.15, bs[1], 1.8, 1.7, facility === "gisaeng" ? 0x8a3a5a : 0x4a6a8a, false);
    }
    // 앞쪽 구석 병풍/장식
    if (w >= 12 && !isTea) screen(-(w / 2 - 1.34), d / 2 - 2.2, 1.7, 1.7, 0x5a6a8a, true);
    if (w >= 16) screen(w / 2 - 1.34, d / 2 - 2.2, 1.7, 1.7, 0x5a6a8a, true);
    // 다관: 큰 찻주전자·화로 선반
    if (isTea && w >= 11) {
      solid(-(w / 2 - 1.5), d / 2 - 2.6, 1.3, 0.8, 0.8, 0x5a4a42);
      drum(-(w / 2 - 1.5), d / 2 - 2.6, 0.3, 0.4, 0x3a3a40, CY + 0.8, false);
      orb(-(w / 2 - 1.5), d / 2 - 2.6, 0.18, 0xff7a2a, CY + 1.28, 0xff6a1a, 0.6);
    }
    // 문 안쪽 좌우 황동 등롱대 + 모서리 화로
    if (w >= 10) {
      const lx = Math.min(w / 2 - 1.0, 2.05), lz = d / 2 - 0.95;
      standLamp(-lx, lz, 0xffb050); standLamp(lx, lz, 0xffb050);
    }
    // 작은 통나무 술잔대·마른 안주 접시가 놓인 구석 장식 (앞 왼쪽)
    if (w >= 12) {
      const sx = -(w / 2 - 1.05), sz = d / 2 - 1.0;
      if (!isTea) { jar(sx, sz, 0.26, 0x9a6a52); jar(sx + 0.5, sz + 0.18, 0.2, 0x8a6a9a); }
    }
    // 옆벽 천 장식
    if (w >= 14) {
      wallBanner(1, -d / 4, facility === "gisaeng" ? 0x8a3a5a : 0x8a3a2a);
      if (!bedSide) wallBanner(-1, 0, 0x8a3a2a);
    }
    // 따뜻한 등롱: 카운터 위 + 통로 + 탁자 열
    hangLamp(0, -d / 2 + 1.2, 0.16, lampColor);
    const lampZs = [-d / 4, d / 4];
    for (const lz of lampZs) for (const sx of [-1, 1]) {
      const lx = sx * Math.min(w / 4, 4.5);
      if (Math.abs(lz) < d / 2 - 1.2) hangLamp(lx, lz, 0.14, lampColor);
    }
  };

  // ===================== 승방·숙소·민가 (house) =====================
  const house = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 2.35, Math.min(1.5, Math.max(1.1, w * 0.08)), 0x6a4a30, 0xb8862e);
    // 침상 줄 (뒤에서 시작해 양쪽 벽을 따라) — 색색 이불
    bedSpots(w, d, facility).forEach(([bx, bz], i) => bed(bx, bz, 0x7d8a7a, i));
    // 침상 앞 작은 깔개 (양쪽 첫 침상)
    const bs = bedSpots(w, d, facility);
    for (const [i, [bx, bz]] of bs.entries()) {
      if (Math.abs(bx) + 1.9 > w / 2) continue;
      if (i % 2 === 0) rug(bx - Math.sign(bx) * 0.9, bz, 0.9, 1.7, [0x8a3a2a, 0x4a5a7a, 0x6a7a5a][(i / 2) % 3], GOLD, 0.06);
    }
    // 중앙 공동 낮은 탁자 + 방석 + 다과
    for (const [tx, tz] of diningTableSpots(w, d, "house")) {
      rug(tx, tz, 2.45, 1.9, 0x5a4a3a, BRASS, 0.07);
      solid(tx, tz, 1.3, 0.85, 0.42, WOODC);
      box(1.36, 0.05, 0.91, TRIM, tx, CY + 0.445, tz);
      for (const [dx, dz] of [[-0.98, 0], [0.98, 0], [0, 0.72], [0, -0.72]])
        cushion(tx + dx, tz + dz, 0xb8a888);
      teaSet(tx, tz, CY + 0.47, hash(tx, tz, 4));
    }
    // 옷장·궤짝 (뒷벽, 침상과 겹치지 않는 안쪽)
    const wz = -d / 2 + 0.68;
    if (w >= 11) {
      solid(-(w / 2 - 2.45), wz, 1.3, 0.55, 1.85, DARK);
      solid(w / 2 - 2.45, wz, 1.3, 0.55, 1.85, DARK);
      box(1.36, 0.06, 0.6, GOLD, -(w / 2 - 2.45), CY + 1.66, wz);
      box(1.36, 0.06, 0.6, GOLD, w / 2 - 2.45, CY + 1.66, wz);
    }
    if (w >= 16) { // 궤짝·등잔대
      solid(-(w / 2 - 2.45), d / 2 - 1.6, 0.85, 0.55, 0.62, 0x8a5a28);
      solid(w / 2 - 2.45, d / 2 - 1.6, 0.85, 0.55, 0.62, 0x8a5a28);
      box(0.9, 0.05, 0.6, GOLD, -(w / 2 - 2.45), CY + 0.6, d / 2 - 1.6);
      box(0.9, 0.05, 0.6, GOLD, w / 2 - 2.45, CY + 0.6, d / 2 - 1.6);
    }
    // 접이 병풍 (뒤쪽 침상 옆)
    if (w >= 11) screen(0, -d / 2 + 1.2, 1.7, 1.65, 0x6a7a5a, true);
    if (w >= 11) {
      const llx = Math.min(w / 2 - 1.0, 2.05);
      standLamp(-llx, d / 2 - 0.95, 0xffb050); standLamp(llx, d / 2 - 0.95, 0xffb050);
    }
    if (w >= 16) { wallBanner(-1, 0, 0x6a4a30); wallBanner(1, 0, 0x6a4a30); }
    // 작은 등잔
    hangLamp(0, 0, 0.13, 0xf2c14e);
    if (w >= 16) { hangLamp(-(w / 4), -d / 4, 0.13, 0xf2c14e); hangLamp(w / 4, d / 4, 0.13, 0xf2c14e); }
  };

  // ===================== 장경각·서점 (book) =====================
  const book = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 2.55, Math.min(1.5, Math.max(1.1, w * 0.08)), 0x4a6a8a, 0xb8862e);
    // 뒤쪽 열람 책상 + 등잔
    const deskW = Math.min(w * 0.3, 3.2);
    solid(0, -d / 2 + 1.45, deskW, 0.8, 0.78, DARK);
    box(deskW + 0.08, 0.06, 0.86, TRIM, 0, CY + 0.81, -d / 2 + 1.45);
    box(deskW * 0.45, 0.06, 0.48, LINEN, 0, CY + 0.87, -d / 2 + 1.45);
    box(deskW * 0.45, 0.03, 0.05, 0x8a3a2a, 0, CY + 0.9, -d / 2 + 1.58); // 글줄
    cyl(0.05, 0.07, 0.28, BRASS, deskW / 2 - 0.3, CY + 0.98, -d / 2 + 1.45, M.chunkGroup, 8);
    orb(deskW / 2 - 0.3, -d / 2 + 1.45, 0.1, 0xffd070, CY + 1.2, 0xffc060, 1.1); // 책상 등잔 불빛
    cyl(0.19, 0.22, 0.42, 0x6a4a30, deskW / 4, CY + 0.21, -d / 2 + 2.0, M.chunkGroup, 9); // 접이 의자
    // 두루마리 더미 (책상 옆·바닥 구석)
    for (let k = 0; k < 3; k++)
      cyl(0.055, 0.055, 0.62, [0xe8dcc0, 0xd8c8a0, 0xc2a878][k], deskW * 0.32, CY + 0.9 + k * 0.075, -d / 2 + 1.3, M.chunkGroup, 8).rotation.z = Math.PI / 2;
    // 서가 줄: 통로 양옆 베이에 책이 꽂힌 높은 책장
    const cols = Math.max(1, Math.min(4, Math.floor((w / 2 - 1.35 - 1.15) / 1.9)));
    const stackLen = 2.4, gap = 1.0;
    const zA = -d / 2 + 3.1, zB = d / 2 - 1.9;
    const rows = Math.max(1, Math.min(3, Math.floor((zB - zA + gap) / (stackLen + gap))));
    const xa = 1.35 + 1.15, xb = w / 2 - 1.15;
    const bookCols = [0xc2a878, 0x9ab8c8, 0xd98a6a, 0x8aa86a, 0xd8d0c0];
    if (zB > zA) {
      for (const sx of [-1, 1]) for (let c = 0; c < cols; c++) {
        const x = cols === 1 ? (xa + xb) / 2 : xa + (c + 0.5) * (xb - xa) / cols;
        for (let r = 0; r < rows; r++) {
          const z = rows === 1 ? (zA + zB) / 2
            : zA + stackLen / 2 + r * ((zB - zA - stackLen) / (rows - 1));
          solid(sx * x, z, 0.5, stackLen, 2.0, DARK);
          box(0.56, 0.06, stackLen + 0.06, TRIM, sx * x, CY + 2.03, z);
          for (let k = 0; k < 4; k++) {
            const zz = z - stackLen / 2 + 0.36 + k * ((stackLen - 0.72) / 3);
            box(0.64, 0.3, 0.34, bookCols[(k + r + c) % 5], sx * x, CY + 0.95, zz);
            box(0.64, 0.3, 0.34, bookCols[(k + r + c + 2) % 5], sx * x, CY + 1.5, zz);
          }
        }
      }
    }
    // 바닥 두루마리 궤짝 (앞 구석) + 그 위 두루마리
    solid(-(w / 2 - 1.0), d / 2 - 1.5, 0.9, 0.6, 0.66, 0x8a5a28);
    solid(w / 2 - 1.0, d / 2 - 1.5, 0.9, 0.6, 0.66, 0x8a5a28);
    for (let k = 0; k < 3; k++) {
      cyl(0.05, 0.05, 0.5, [0xe8dcc0, 0x9ab8c8, 0xd98a6a][k], -(w / 2 - 1.0), CY + 0.72 + k * 0.08, d / 2 - 1.5, M.chunkGroup, 7).rotation.z = Math.PI / 2;
      cyl(0.05, 0.05, 0.5, [0xd98a6a, 0xe8dcc0, 0x8aa86a][k], w / 2 - 1.0, CY + 0.72 + k * 0.08, d / 2 - 1.5, M.chunkGroup, 7).rotation.z = Math.PI / 2;
    }
    // 향로·등잔대
    if (w >= 13) standLamp(-(w / 2 - 0.9), -d / 4, 0xffb050);
    if (w >= 16) { wallBanner(-1, 0, 0x4a6a8a); wallBanner(1, 0, 0x4a6a8a); }
    hangLamp(0, d / 4, 0.14, 0xf2c14e);
    if (w >= 16) { hangLamp(-(w / 4), 0, 0.13, 0xf2c14e); hangLamp(w / 4, 0, 0.13, 0xf2c14e); }
  };

  // ===================== 약방·약사전 (pharmacy) =====================
  const pharmacy = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 2.0, Math.min(1.4, Math.max(1.05, w * 0.075)), 0x6a7a5a, 0xb8862e);
    // 뒤 약장(서랍장 벽) + 카운터
    const cabW = Math.min(w * 0.55, 6.5);
    const backZ = -d / 2 + 0.6;
    solid(0, backZ, cabW, 0.5, Math.min(h * 0.6, 2.55), 0x6a4a32, CY, false);
    const drw = Math.max(2, Math.min(7, Math.floor(cabW / 0.78)));
    for (let r = 0; r < 3; r++) for (let c = 0; c < drw; c++) {
      const x = -cabW / 2 + (c + 0.5) * (cabW / drw);
      box(0.58, 0.26, 0.05, r === 1 ? 0x8a6a48 : 0x7a5a3c, x, CY + 0.72 + r * 0.42, backZ + 0.275);
      box(0.07, 0.07, 0.04, GOLD, x, CY + 0.72 + r * 0.42, backZ + 0.31);
    }
    for (let i = 0; i < Math.max(2, Math.floor(cabW / 1.1)); i++) // 약장 위 약탕기·항아리
      cyl(0.16, 0.2, 0.32, [0x3a3a40, 0x9a6a52, 0x5a8a4a][i % 3],
        -cabW / 2 + 0.6 + i * 1.1, CY + Math.min(h * 0.6, 2.55) + 0.16, backZ, M.chunkGroup, 10);
    counterBack(Math.min(cabW * 0.8, 4.4), false);
    box(1.1, 0.07, 0.5, LINEN, 0, CY + 1.1, -d / 2 + 1.2); // 처방전
    box(1.1, 0.03, 0.05, 0x6a4a30, 0, CY + 1.14, -d / 2 + 1.38);
    cyl(0.05, 0.07, 0.22, 0x2a2420, 0.75, CY + 1.0, -d / 2 + 1.2, M.chunkGroup, 7);
    // 저울 (쇠접시 두 개)
    box(0.06, 0.5, 0.06, BRASS, -0.9, CY + 1.32, -d / 2 + 1.2);
    box(0.72, 0.05, 0.05, BRASS, -0.9, CY + 1.58, -d / 2 + 1.2);
    for (const sx of [-0.28, 0.28]) {
      cyl(0.02, 0.02, 0.2, DARK, -0.9 + sx, CY + 1.48, -d / 2 + 1.2, M.chunkGroup, 5);
      cyl(0.15, 0.12, 0.04, BRASS, -0.9 + sx, CY + 1.36, -d / 2 + 1.2, M.chunkGroup, 10);
    }
    // 좌우 약장·선반 줄
    const nS = Math.max(1, Math.min(3, Math.floor((d - 4.6) / 2.4)));
    for (const sx of [-1, 1]) for (let i = 0; i < nS; i++) {
      const z = -d / 2 + 2.6 + (i * (d - 5.2 - 2.0)) / Math.max(1, nS - 1);
      solid(sx * (w / 2 - 0.75), z, 0.5, 2.0, 1.9, DARK);
      for (let k = 0; k < 3; k++) {
        cyl(0.13, 0.15, 0.32, [0x9a6a52, 0x5a8a4a, 0xc2a878][k], sx * (w / 2 - 0.75), CY + 1.99, z - 0.62 + k * 0.62, M.chunkGroup, 9);
        orb(sx * (w / 2 - 0.75), z - 0.62 + k * 0.62, 0.12, [0x6a9a6a, 0x9ab86a, 0x6a9a6a][(k + i) % 3], CY + 1.5, null, 0.6); // 말린 약초 다발
      }
    }
    // 조제 탁자 (약초 다발·약탕기·절구·약재 바구니) — 넓은 곳은 양쪽에
    if (w >= 11) {
      const sides = w >= 17 ? [-1, 1] : [-1];
      for (const sx of sides) {
        const tx = sx * Math.max(3.05, w * 0.25), tz = d / 2 - 2.6;
        if (tz < -d / 2 + 3.2 || Math.abs(tx) + 0.85 > w / 2 - 0.9) continue;
        solid(tx, tz, 1.7, 0.85, 0.8, WOODC);
        box(1.76, 0.05, 0.9, TRIM, tx, CY + 0.82, tz);
        for (let k = 0; k < 3; k++) { // 약초 다발
          cyl(0.11, 0.16, 0.38, 0x5a8a4a, tx - 0.52 + k * 0.42, CY + 1.0, tz, M.chunkGroup, 8);
          orb(tx - 0.52 + k * 0.42, tz, 0.13, [0x8aa86a, 0x9ab86a, 0xb8862e][k], CY + 1.22, null, 0.7);
        }
        drum(tx + 0.5, tz + 0.05, 0.2, 0.28, 0x3a3a40, CY + 0.82, false); // 약탕기
        orb(tx + 0.5, tz + 0.05, 0.1, 0xff7a2a, CY + 1.17, 0xff6a1a, 0.6);
        cyl(0.14, 0.18, 0.2, BRASS, tx + 0.05, CY + 0.95, tz + 0.15, M.chunkGroup, 9); // 황동 절구
        cyl(0.035, 0.05, 0.3, 0xb8862e, tx + 0.12, CY + 1.08, tz + 0.15, M.chunkGroup, 6).rotation.z = 0.5; // 절굿공이
        cyl(0.16, 0.13, 0.16, 0xa8885e, tx - 0.2, CY + 0.93, tz + 0.2, M.chunkGroup, 9); // 약재 바구니
      }
    }
    // 건조대 (약초 널) — 넓은 곳은 앞쪽 왼구석
    if (w >= 14) {
      const dx = -(w / 2 - 1.5), dz = d / 2 - 1.35;
      solid(dx, dz, 1.5, 0.5, 0.8, DARK);
      for (let k = 0; k < 3; k++) {
        box(0.42, 0.05, 0.42, 0x5a8a4a, dx - 0.48 + k * 0.48, CY + 0.86, dz);
        orb(dx - 0.48 + k * 0.48, dz, 0.14, [0x9ab86a, 0xb8862e, 0x6a9a6a][k], CY + 0.94, null, 0.55);
      }
    }
    hangLamp(0, d / 6, 0.14, 0xf2c14e);
    if (w >= 16) { hangLamp(-(w / 4), 0, 0.13, 0xf2c14e); hangLamp(w / 4, 0, 0.13, 0xf2c14e); }
  };

  // ===================== 대장간·병기방 (smithy) =====================
  const smithy = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 2.35, Math.min(1.4, Math.max(1.05, w * 0.075)), 0x5a4a42, 0xb8862e);
    // 화덕 줄 (왼쪽 벽을 따라, 큰 곳은 여러 개) + 모루
    const nF = Math.max(1, Math.min(3, Math.floor(d / 7)));
    for (let i = 0; i < nF; i++) {
      const fz = nF === 1 ? -d / 2 + 2.2 : -d / 2 + 2.4 + i * ((d - 5.2) / (nF - 1));
      const fx = -(w / 2 - 1.55);
      solid(fx, fz, 1.9, 1.5, 1.0, 0x5a4a42);
      solid(fx, fz - 0.6, 1.4, 0.5, 0.95, 0x463a34, CY + 1.0, false); // 굴뚝 후드
      box(1.25, 0.2, 0.9, 0xff7a2a, fx, CY + 1.07, fz).material = glowMat(0xff6a1a, 0.95); // 숯불
      orb(fx, fz, 0.5, 0xffb050, CY + 1.16, 0xffb050, 0.3); // 타오르는 숯불 윗면
      for (let k = 0; k < 4; k++) // 불티
        orb(fx - 0.4 + k * 0.27, fz - 0.1 + (k % 2) * 0.2, 0.03, 0xffc060, CY + 1.32 + (k % 2) * 0.12, 0xffb050, 1.3);
      // 모루 + 망치
      solid(fx + 1.55, fz + 0.1, 0.6, 0.5, 0.42, 0x4a4038);
      box(0.92, 0.22, 0.42, 0x3a3a44, fx + 1.55, CY + 0.53, fz + 0.1);
      box(0.2, 0.1, 0.1, 0x8a8a90, fx + 1.55, CY + 0.69, fz + 0.1); // 망치 머리
      cyl(0.025, 0.03, 0.42, WOODC, fx + 1.55 + 0.2, CY + 0.68, fz + 0.1, M.chunkGroup, 6).rotation.z = 0.9; // 망치 자루
      solid(fx + 1.75, fz - 0.6, 0.5, 0.3, 0.3, 0x8a8a90, CY + 0.12, false); // 공구
      // 화덕 앞 쇠집게 걸이
      cyl(0.022, 0.022, 0.62, 0x3a3a44, fx + 0.95, CY + 1.55, fz + 0.78, M.chunkGroup, 6).rotation.z = 0.2;
      cyl(0.022, 0.022, 0.62, 0x3a3a44, fx + 0.86, CY + 1.55, fz + 0.78, M.chunkGroup, 6).rotation.z = 0.05;
      box(0.9, 0.06, 0.1, 0x3a3a44, fx + 0.92, CY + 1.88, fz + 0.78); // 집게 걸이 막대
    }
    // 담금통 (앞쪽 오른편) — 물결 광택
    if (w >= 12) {
      const qx = w / 2 - 3.4, qz = d / 2 - 2.1;
      solid(qx, qz, 1.8, 0.7, 0.6, 0x4a4048);
      box(1.6, 0.05, 0.54, 0x2a2420, qx, CY + 0.6, qz);
      box(1.44, 0.03, 0.44, 0x9ab8c8, qx, CY + 0.64, qz).material = glowMat(0x5a8a9a, 0.35); // 잠긴 물 비침
      cyl(0.09, 0.11, 0.4, 0x8a6a44, qx + 0.95, CY + 0.2, qz + 0.45, M.chunkGroup, 8); // 물통
      cyl(0.3, 0.26, 0.06, BRASS, qx - 0.5, CY + 0.66, qz, M.chunkGroup, 10); // 식힌 창날
    }
    // 무기 거치대 긴 줄 (오른쪽 벽)
    const racks = Math.max(1, Math.min(4, Math.floor((d - 4.4) / 2.5)));
    for (let i = 0; i < racks; i++) {
      const rz = racks === 1 ? -d / 2 + 3.0 : -d / 2 + 2.5 + i * ((d - 5.4) / (racks - 1));
      weaponRack(w / 2 - 0.72, rz);
    }
    // 도구 카운터 (뒤 중앙) + 광석 궤짝 (앞 구석)
    counterBack(Math.min(w * 0.34, 4.0), false);
    box(0.5, 0.09, 0.3, 0x8a8a90, 0, CY + 1.11, -d / 2 + 1.2); // 모루 위 쇠주괴
    box(0.42, 0.09, 0.26, 0x8a8a90, 0.1, CY + 1.2, -d / 2 + 1.2);
    for (const sx of [-1, 1]) crates(sx * (w / 2 - 1.1), d / 2 - 1.5, 2);
    hangLamp(0, 0, 0.14, 0xf2c14e);
  };
  const crates = (lx, lz, n) => {
    const inward = lx < 0 ? 1 : -1;
    for (let i = 0; i < n; i++)
      crate(lx + (i % 2) * 0.95 * inward, lz + Math.floor(i / 2) * 0.95, 0.9, 0.82 + (i === 2 ? 0.7 : 0));
  };

  // ===================== 관청·역참·창고 (bureau/station/warehouse) =====================
  const storage = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 1.85, Math.min(1.4, Math.max(1.05, w * 0.075)), 0x5a4a3a, 0xb8862e);
    // 저울 카운터 (뒤쪽 중앙)
    const cw = Math.min(Math.max(w * 0.4, 2.4), 5.6);
    counterBack(cw, false);
    if (facility !== "station") {
      cyl(0.05, 0.06, 1.45, DARK, 0.5, CY + 1.85, -d / 2 + 1.2, M.chunkGroup, 8);
      box(1.5, 0.08, 0.08, 0x8a6a44, 0.5, CY + 2.56, -d / 2 + 1.2);
      for (const sx of [-0.68, 0.68]) {
        cyl(0.02, 0.02, 0.48, DARK, 0.5 + sx, CY + 2.3, -d / 2 + 1.2, M.chunkGroup, 5);
        cyl(0.27, 0.27, 0.07, GOLD, 0.5 + sx, CY + 2.03, -d / 2 + 1.2, M.chunkGroup, 12);
      }
    } else { // 역참: 마구 상자 (앞쪽 구석)
      solid(-(w / 2 - 1.05), d / 2 - 1.5, 0.9, 0.62, 0.62, 0x8a5a28);
    }
    // 짐짝 줄: 양쪽 벽을 따라 상자·통·자루 (줄 사이 통로)
    const colsX = w >= 18 ? [w / 2 - 1.0, w / 2 - 3.1] : [w / 2 - 1.0];
    const nZ = Math.max(1, Math.min(5, Math.floor((d - 4.6) / 1.15) + 1));
    for (const sx of [-1, 1]) for (const cx of colsX) for (let i = 0; i < nZ; i++) {
      const lx = sx * cx, lz = nZ === 1 ? -d / 2 + 3.3 : -d / 2 + 3.0 + i * ((d - 5.4) / (nZ - 1));
      if (Math.abs(lx) < 2.1) continue;
      const kind = (i + Math.round(cx)) % 3;
      if (kind === 0) crate(lx, lz, 0.88, i % 2 ? 1.45 : 0.85);
      else if (kind === 1) barrel(lx, lz, 0.36, 0.82);
      else { // 자루 더미
        orb(lx, lz, 0.36, 0xd8c8a0, CY + 0.28, null, 0.78);
        orb(lx + 0.15, lz + 0.3, 0.3, 0xcdbb90, CY + 0.22, null, 0.72);
        colLocal(lx, lz, 0.85, 0.85, CY + 0.6);
      }
    }
    // 앞쪽 수레/깃발 거치 (bureau/station)
    if (w >= 13 && facility === "station") {
      solid(w / 2 - 1.4, d / 2 - 1.5, 1.6, 0.8, 0.6, 0x8a6a44); // 마구·안장 상자
    }
    {
      const llx = Math.min(w / 2 - 1.05, 2.0);
      standLamp(-llx, d / 2 - 0.95, 0xffb050);
      if (w >= 14) standLamp(llx, d / 2 - 0.95, 0xffb050);
    }
    hangLamp(0, -d / 4, 0.14, 0xf2c14e);
    if (w >= 16) { hangLamp(-(w / 4), d / 4, 0.13, 0xf2c14e); hangLamp(w / 4, d / 4, 0.13, 0xf2c14e); }
  };

  // ===================== 도박장·암시장 (gambling/blackmarket) =====================
  const gambling = () => {
    innerPillars();
    baseboards();
    aisleRunner(-d / 2 + 1.85, Math.min(1.4, Math.max(1.05, w * 0.075)), 0x6a2a3a, 0xb8862e);
    // 뒤쪽 밀수품 선반 + 병풍
    screen(0, -d / 2 + 0.5, Math.min(w * 0.5, 6), Math.min(h * 0.5, 2.1), 0x6a2a3a, true);
    wallShelves({ kind: "jars" });
    // 노름판 여러 개 (통로 양옆 격자)
    const cols = Math.max(1, Math.min(3, Math.floor((w / 2 - 1.35 - 1.3) / 2.65)));
    const rows = Math.max(1, Math.min(3, Math.floor((d - 3.6) / 3.0)));
    const xa = 1.35 + 1.3, xb = w / 2 - 1.35;
    const za = -d / 2 + 3.4, zb = d / 2 - 2.0;
    const gameTable = (lx, lz, color) => {
      rug(lx, lz, 2.9, 2.1, 0x5a3a4a, BRASS, 0.06);
      solid(lx, lz, 2.2, 1.35, 0.78, color);
      box(2.3, 0.08, 1.45, 0x5a4630, lx, CY + 0.82, lz);
      box(2.1, 0.02, 1.2, 0x3a5a48, lx, CY + 0.872, lz).castShadow = false; // 초록 놀음 천
      for (let k = 0; k < 3; k++) box(0.13, 0.13, 0.13, 0xf2ead8, lx - 0.3 + k * 0.3, CY + 0.95, lz);
      for (let k = 0; k < 5; k++) cyl(0.05, 0.06, 0.08, 0xf2c14e, lx + 0.55 - k * 0.12, CY + 0.94, lz + 0.35, M.chunkGroup, 8); // 은자·동전
      cyl(0.07, 0.075, 0.24, 0x8a6a44, lx - 0.7, CY + 0.99, lz - 0.3, M.chunkGroup, 7); // 술병
      cyl(0.05, 0.04, 0.08, 0xf4eee0, lx - 0.45, CY + 0.95, lz - 0.28, M.chunkGroup, 8);
      for (const [dx, dz] of [[-0.75, 0.9], [0.75, 0.9], [-0.75, -0.9], [0.75, -0.9]])
        cyl(0.19, 0.22, 0.44, 0x5f4630, lx + dx, CY + 0.22, lz + dz, M.chunkGroup, 9);
    };
    if (zb > za) for (const sx of [-1, 1]) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = cols === 1 ? (xa + xb) / 2 : xa + (c + 0.5) * (xb - xa) / cols;
      const z = rows === 1 ? (za + zb) / 2 : za + r * (zb - za) / (rows - 1);
      gameTable(sx * x, z, (r + c) % 2 ? 0x3a5a48 : 0x5a3a4a);
    }
    // 보물 상자 더미 (앞 구석)
    for (const sx of [-1, 1]) {
      const bx = sx * (w / 2 - 1.1), bz = d / 2 - 1.5;
      solid(bx, bz, 0.95, 0.65, 0.55, 0x8a5a28);
      box(0.99, 0.14, 0.69, 0xa06a30, bx, CY + 0.62, bz);
      box(0.14, 0.16, 0.09, GOLD, bx, CY + 0.5, bz + 0.34);
      if (w >= 13) solid(bx, bz - 0.75, 0.85, 0.6, 0.48, 0x7a4a22);
    }
    hangLamp(0, d / 6, 0.15, facility === "gambling" ? 0xd94f3d : 0xb46ae8);
    if (w >= 15) { hangLamp(-(w / 4), -d / 6, 0.14, 0xd94f3d); hangLamp(w / 4, d / 4, 0.14, 0xd94f3d); }
  };

  // ===================== 상점·포목·비단·전당포 (shop/cloth/silk/pawn) =====================
  const shop = () => {
    innerPillars();
    baseboards();
    const kind = facility === "cloth" || facility === "silk" ? "cloth" : facility === "pawn" ? "pawn" : "shop";
    aisleRunner(-d / 2 + 1.85, Math.min(1.4, Math.max(1.05, w * 0.075)),
      kind === "cloth" ? 0x8a3a5a : 0x5a4a3a, 0xb8862e);
    // 뒤쪽 진열 카운터
    const cw = Math.min(Math.max(w * 0.42, 2.4), 5.6);
    counterBack(cw);
    // 벽면 선반 (상품 종류별)
    wallShelves({ kind });
    // 진열대 (양옆 베이; 통로 비움)
    if (w >= 12) {
      const dx = Math.max(2.98, w * 0.25);
      const nT = Math.max(1, Math.min(2, Math.floor((d - 4.2) / 2.5)));
      for (const sx of [-1, 1]) for (let i = 0; i < nT; i++) {
        const z = nT === 1 ? (d / 2 - 2.6) : -d / 2 + 3.2 + i * ((d - 5.6) / (nT - 1));
        if (Math.abs(z) < 1.2) continue;
        if (dx + 0.8 > w / 2 - 0.95) continue;
        rug(sx * dx, z, 1.8, 1.2, kind === "cloth" ? 0x8a3a2a : 0x5a4a3a, BRASS, 0.06);
        solid(sx * dx, z, 1.5, 0.8, 0.8, WOODC);
        box(1.56, 0.05, 0.86, TRIM, sx * dx, CY + 0.82, z);
        if (kind === "cloth") {
          for (let k = 0; k < 3; k++)
            box(1.36, 0.2, 0.24, [0xc23a4a, 0x3f6a9a, 0xd9a13d, 0x4a8a6a, 0xe8dcc0, 0x8a4a8a][(k + i) % 6],
              sx * dx, CY + 0.92, z - 0.24 + k * 0.26);
          box(1.36, 0.24, 0.24, 0xe8dcc0, sx * dx, CY + 1.02, z + 0.02);
          cyl(0.5, 0.5, 0.5, [0x3f6a9a, 0xc23a4a, 0x4a8a6a][i % 3], sx * (dx - 0.55), CY + 0.25, z + 0.62, M.chunkGroup, 12).rotation.x = Math.PI / 2; // 천 두루마리
        } else if (kind === "pawn") {
          box(0.9, 0.42, 0.55, 0x8a5a28, sx * dx - 0.15, CY + 1.05, z);
          cyl(0.14, 0.14, 0.18, 0x6a9a6a, sx * dx + 0.5, CY + 0.93, z, M.chunkGroup, 9); // 옥패
          cyl(0.13, 0.16, 0.3, 0xd8c8a0, sx * dx + 0.52, CY + 1.11, z + 0.25, M.chunkGroup, 8);
          orb(sx * dx + 0.45, z - 0.22, 0.11, GOLD, CY + 0.98, null, 0.85); // 금반지·노리개
        } else {
          for (let k = 0; k < 3; k++)
            cyl(0.19, 0.23, 0.34, [0xd98a6a, 0x9ab86a, 0xc2a878, 0xb86a8a][k % 4], sx * dx - 0.45 + k * 0.45, CY + 0.98, z, M.chunkGroup, 10);
          for (let k = 0; k < 2; k++)
            box(0.34, 0.12, 0.26, [0x3f6a9a, 0xb8862e][k], sx * dx - 0.25 + k * 0.5, CY + 0.9, z + 0.28);
        }
      }
    }
    // 앞 구석 궤짝·항아리
    solid(-(w / 2 - 1.05), d / 2 - 1.5, 0.9, 0.62, 0.62, 0x8a5a28);
    if (kind === "shop") { jar(w / 2 - 1.15, d / 2 - 1.5, 0.26); jar(w / 2 - 1.7, d / 2 - 1.3, 0.22, 0x8a6a9a); }
    else { solid(w / 2 - 1.05, d / 2 - 1.5, 0.9, 0.62, 0.62, 0x8a5a28); jar(w / 2 - 1.75, d / 2 - 1.35, 0.22, 0x8a6a9a); }
    if (w >= 14 && kind === "cloth") { wallBanner(1, 0, 0x8a3a5a); }
    hangLamp(0, d / 5, 0.14, 0xf2c14e);
    if (w >= 16) { hangLamp(-(w / 4), -d / 4, 0.13, 0xf2c14e); hangLamp(w / 4, -d / 4, 0.13, 0xf2c14e); }
  };

  switch (style) {
    case "temple": temple(); break;
    case "office": office(); break;
    case "inn": case "restaurant": case "tea": case "gisaeng": dining(); break;
    case "house": house(); break;
    case "book": book(); break;
    case "pharmacy": pharmacy(); break;
    case "smithy": smithy(); break;
    case "bureau": case "station": case "warehouse": storage(); break;
    case "gambling": case "blackmarket": gambling(); break;
    default: shop(); break;
  }
}
