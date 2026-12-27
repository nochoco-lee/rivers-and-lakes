// hub-templates.js — 거점 타입 템플릿 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js?v=202612270948";
import { box, cyl, glowMat, label, mat, registerLantern, scene } from "./scene.js?v=202612270948";
import { TEXTURE_TILE_METERS, texturedMat } from "./textures.js?v=202612270948";
import { AssetManager } from "./assets.js?v=202612270948";
import { addCollider, addPlatform, addRamp } from "./physics.js?v=202612270948";
import { bamboo, makeNpc, tree } from "./characters.js?v=202612270948";
import { inferNpcJob } from "./rules.js?v=202612270948";

// ---------- 거점 템플릿 모델링 (Phase 3 1차) ----------
// 전부 손으로 만들지 않고 타입별 템플릿 + 거점별 팔레트/간판/NPC로 구성한다.
// 거점 씬은 청크 단위로 로드/언로드하고, 시뮬레이션 상태(평판/은원/조사/의뢰)는 전역 유지.
export const SECT_PALETTE = { // 문파별 색감
  shaolin: [0xb8a888, 0x8a6a3a, 0x6a8a4a], wudang: [0xd8dcc8, 0x4a6a6a, 0x4e7a5a],
  huashan: [0xe0d8c8, 0x5a6a7a, 0x5a7a4a], emei: [0xdcc8d8, 0x6a5a7a, 0x4e8a6a],
  kunlun: [0xe8ecf0, 0x5a7a9a, 0x9ab8c8], kongtong: [0xd8c8a8, 0x7a6a4a, 0x6a7a4a],
  qingcheng: [0xcfe0c8, 0x4a7a5a, 0x3e7a44], diancang: [0xd8d0c0, 0x6a7a8a, 0x5a8a6a],
};
// kind: 절차 텍스처 종류. 물 평면은 kind=null로 넘겨 단색을 유지한다.
export function groundPlane(w, d, color, x = 0, z = 0, y = 0, kind = "ground") {
  const material = kind
    ? texturedMat(kind, color, w / TEXTURE_TILE_METERS[kind], d / TEXTURE_TILE_METERS[kind])
    : mat(color);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  g.rotation.x = -Math.PI / 2; g.position.set(x, y, z); g.receiveShadow = true;
  M.chunkGroup.add(g); return g;
}
export function building(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts = {}) {
  // 이름이 붙은 건물은 문이 열려 들어갈 수 있다 (opts.open=false로만 닫는다)
  if (signText && opts.open !== false)
    return openBuilding(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts);
  const g = new THREE.Group(); g.position.set(x, baseY, z); g.userData.occluderGroup = true; M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(w, h, d, wallColor, 0, h / 2, 0, M.chunkGroup, "wall");
  const slabD = d / 2 + 0.7;
  const r1 = box(w + 0.8, 0.18, slabD, roofColor, 0, h + 0.42, -d / 4, M.chunkGroup, "roof");
  r1.rotation.x = 0.42;
  const r2 = box(w + 0.8, 0.18, slabD, roofColor, 0, h + 0.42, d / 4, M.chunkGroup, "roof");
  r2.rotation.x = -0.42;
  box(1.24, 2.02, 0.1, 0x54381f, 0, 1.01, d / 2 + 0.03); // 문틀
  box(1.1, 1.9, 0.12, 0x3a2a1c, 0, 0.95, d / 2 + 0.05); // 닫힌 문짝
  box(0.07, 1.9, 0.13, 0x2a1e12, 0, 0.95, d / 2 + 0.06); // 문짝 이음선
  box(1.5, 0.14, 0.55, 0x9a8a76, 0, 0.07, d / 2 + 0.35); // 문 앞 계단
  box(0.8, 0.85, 0.07, 0x6a6258, w / 4 + 0.5, 1.8, d / 2 + 0.03); // 어두운 창
  M.chunkGroup = saved;
  addCollider(x, z, w, d, baseY + h);
  addPlatform(x, z, w, d, baseY + h + 0.75);
  if (signText) {
    const lb = label(signText, "#ffd75e");
    lb.position.set(0, h + 0.15, d / 2 + 0.5); lb.scale.set(2.6, 0.65, 1);
    lb.userData.keepWithAsset = true;
    g.add(lb);
  }
  // 전각 에셋(8x6 기준)을 건물 크기에 맞춰 스케일 교체. 충돌/플랫폼은 그대로.
  AssetManager.place("hall", g, { scale: [w / 8, (h + 0.9) / 5.3, d / 6] });
  return g;
}
// ---------- 열린 건물 (2026-12-27 사용자 지시) ----------
// "이름이 붙은 건물은 문이 열려 있어야 한다. 물론 많은 건물들은 아직 문이 닫혀 있겠지만."
// 간판(sign)이 있는 hall은 문이 열린 채로 서 있고, 안으로 들어가 내부 NPC와
// 상호작용할 수 있다. 이름 없는 건물은 닫힌 문 + 통짜 충돌로 남는다.
// 문은 로컬 +z 면에 있고 rotationY(90도 단위)로 거리 쪽을 향하게 돌린다.
// 내부 가구는 facility 종류별로 배치되며 전부 충돌이 있다.
// 솔리드한 hall 에셋은 문을 막으므로 열린 건물에는 얹지 않는다.
export function facilityOfSign(signText) {
  const s = signText || "";
  const table = [
    [/객잔|주막|여각/, "inn"], [/주루|주점|술집/, "restaurant"], [/찻집|다방|다루/, "tea"],
    [/표국/, "bureau"], [/관아|현아|관청/, "office"], [/약방|의원/, "pharmacy"],
    [/대장간|철방/, "smithy"], [/기루|기방/, "gisaeng"], [/도박|노름/, "gambling"],
    [/암시장|뒷거래/, "blackmarket"], [/포목/, "cloth"], [/비단|견직/, "silk"],
    [/서점|서고|장서/, "book"], [/전당|전포/, "pawn"], [/창고|곳간/, "warehouse"],
    [/역참|마방/, "station"], [/사당|사찰|폐사/, "shrine"], [/객당|막사|분타|민가/, "house"],
    [/상점|잡화|미곡|어물|과일|떡/, "shop"],
  ];
  for (const [re, f] of table) if (re.test(s)) return f;
  return "shop";
}
const FACILITY_ACCENT = { // 기둥/등 색: 홍등가는 붉게, 관아는 엄숙하게
  gisaeng: 0xc23a4a, gambling: 0x8a2a3a, blackmarket: 0x5a3a6a,
  office: 0x3a4a6a, inn: 0xa03a2a, restaurant: 0xa03a2a, tea: 0x4a7a5a,
};
export function openBuilding(x, z, w, d, h, baseY, wallColor, roofColor, signText, opts = {}) {
  const facility = opts.facility || facilityOfSign(signText);
  const rotY = opts.rotationY || 0;
  const cos = Math.round(Math.cos(rotY)), sin = Math.round(Math.sin(rotY));
  const g = new THREE.Group();
  g.position.set(x, baseY, z); g.rotation.y = rotY;
  g.userData.occluderGroup = true; M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const accent = FACILITY_ACCENT[facility] ?? 0x7a4a32;
  const WOODC = 0x8a6a48, DARK = 0x4a3826;
  // 로컬 박스 → 월드 AABB 충돌 (90도 단위 회전이라 축이 맞는다)
  const colLocal = (lx, lz, lw, ld, top) => {
    const wx = x + lx * cos + lz * sin, wz = z - lx * sin + lz * cos;
    const swap = Math.abs(sin) === 1;
    addCollider(wx, wz, swap ? ld : lw, swap ? lw : ld, baseY + top);
  };
  const furn = (lx, lz, lw, ld, lh, color) => {
    box(lw, lh, ld, color, lx, lh / 2, lz); colLocal(lx, lz, lw, ld, lh);
  };
  // 기단(돌 받침) + 바닥
  box(w + 0.7, 0.3, d + 0.7, 0x9a8a76, 0, 0.02, 0, M.chunkGroup, "stone");
  box(w - 0.1, 0.08, d - 0.1, 0xb09a78, 0, 0.2, 0, M.chunkGroup, "wood"); // 실내 마루
  // 벽: 뒷벽·옆벽 통짜, 앞벽은 문 구멍 + 인방
  const t = 0.35, doorW = w >= 9 ? 2.2 : 1.8, doorH = Math.min(2.3, h - 0.5);
  const wallSeg = (lw, ld, lx, lz) => { box(lw, h, ld, wallColor, lx, h / 2, lz, M.chunkGroup, "wall"); colLocal(lx, lz, lw, ld, h); };
  wallSeg(w, t, 0, -d / 2 + t / 2);
  wallSeg(t, d, -w / 2 + t / 2, 0);
  wallSeg(t, d, w / 2 - t / 2, 0);
  const segW = (w - doorW) / 2;
  wallSeg(segW, t, -(doorW / 2 + segW / 2), d / 2 - t / 2);
  wallSeg(segW, t, doorW / 2 + segW / 2, d / 2 - t / 2);
  box(doorW, h - doorH, t, wallColor, 0, doorH + (h - doorH) / 2, d / 2 - t / 2, M.chunkGroup, "wall"); // 인방
  // 열린 문짝: 경첩을 축으로 바깥쪽으로 활짝 젖혀져 있다
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * doorW / 2, 0, d / 2);
    hinge.rotation.y = side * 2.35;
    g.add(hinge);
    const hs = M.chunkGroup; M.chunkGroup = hinge;
    box(doorW / 2, doorH, 0.09, 0x6a4a2e, -side * doorW / 4, doorH / 2, 0, M.chunkGroup, "wood");
    box(doorW / 2 - 0.15, 0.5, 0.11, 0x54381f, -side * doorW / 4, doorH - 0.45, 0); // 문살
    M.chunkGroup = hs;
    cyl(0.13, 0.13, h, accent, side * (doorW / 2 + 0.18), h / 2, d / 2 + 0.22); // 문기둥
    colLocal(side * (doorW / 2 + 0.18), d / 2 + 0.22, 0.3, 0.3, h);
  }
  // 모서리 기둥 + 창 (불빛이 새는 창호)
  for (const sx of [-1, 1]) {
    cyl(0.15, 0.15, h, accent, sx * (w / 2 - 0.1), h / 2, d / 2 + 0.1);
    cyl(0.26, 0.32, 0.3, 0x9a8a76, sx * (w / 2 - 0.1), 0.15, d / 2 + 0.1); // 주춧돌
    box(0.55, 0.2, 0.55, DARK, sx * (w / 2 - 0.1), h - 0.12, d / 2 + 0.1); // 공포 받침
    if (segW > 1.7) {
      const wx = sx * (doorW / 2 + segW / 2);
      box(1.0, 1.05, 0.07, 0xffd9a0, wx, 1.75, d / 2 + 0.03).material = glowMat(0xffd9a0, 0.75);
      box(1.06, 0.09, 0.09, DARK, wx, 2.3, d / 2 + 0.03);
      box(1.06, 0.09, 0.09, DARK, wx, 1.2, d / 2 + 0.03);
      // 창호 살 (격자 문양)
      for (const off of [-0.25, 0, 0.25]) box(0.045, 1.05, 0.09, DARK, wx + off, 1.75, d / 2 + 0.05);
      box(1.0, 0.045, 0.09, DARK, wx, 1.75, d / 2 + 0.05);
    }
    box(0.07, 1.0, 0.95, 0xffd9a0, sx * (w / 2 + 0.02), 1.75, 0).material = glowMat(0xffd9a0, 0.75); // 옆창
  }
  // 문 앞 계단 + 등롱 (열려 있음을 멀리서도 알 수 있게)
  box(doorW + 1.1, 0.16, 0.95, 0x9a8a76, 0, 0.08, d / 2 + 0.55, M.chunkGroup, "stone");
  box(doorW + 0.7, 0.16, 0.6, 0xb8a888, 0, 0.22, d / 2 + 0.38, M.chunkGroup, "stone");
  for (const side of [-1, 1]) { // 문 앞 난간
    box(0.09, 0.09, 1.0, DARK, side * (doorW / 2 + 0.62), 0.72, d / 2 + 0.55);
    cyl(0.05, 0.05, 0.72, accent, side * (doorW / 2 + 0.62), 0.36, d / 2 + 0.95);
  }
  // 세로 간판 (거리에서 읽히는 무협식 표식)
  box(0.42, 1.7, 0.09, DARK, w / 2 - 0.45, h - 0.75, d / 2 + 0.42);
  box(0.3, 1.5, 0.05, accent, w / 2 - 0.45, h - 0.75, d / 2 + 0.48);
  for (const side of [-1, 1]) {
    const lampColor = facility === "gisaeng" || facility === "gambling" ? 0xd94f3d : 0xf2c14e;
    const lampMesh = cyl(0.17, 0.17, 0.44, lampColor,
      side * (doorW / 2 + 0.55), 2.45, d / 2 + 0.4);
    lampMesh.material = glowMat(lampColor, 0.95);
    box(0.05, 0.5, 0.05, DARK, side * (doorW / 2 + 0.55), 2.85, d / 2 + 0.4);
    // 문 앞 등롱: 밤에 실제 점광원 (가까운 것만 풀에서 켜진다)
    registerLantern(lampMesh,
      facility === "gisaeng" || facility === "gambling" ? 0xff4a3a
      : facility === "blackmarket" ? 0xb46ae8 : 0xffa050,
      facility === "gisaeng" ? 2.0 : 1.4, 15);
  }
  // 실내 불빛: 창호로 새는 빛 + 실내 점광원 하나
  {
    const inner = new THREE.Object3D();
    inner.position.set(0, 2.1, 0); g.add(inner);
    registerLantern(inner, 0xffb060, 1.25, 13);
  }
  // 간판 널 + 이름표
  box(Math.min(w * 0.72, 4.6), 0.8, 0.12, DARK, 0, h - 0.32, d / 2 + 0.16);
  if (signText) {
    const lb = label(signText, "#ffd75e");
    lb.position.set(0, h + 0.32, d / 2 + 0.55); lb.scale.set(2.9, 0.72, 1);
    g.add(lb);
  }
  // 지붕: 곡선 처마 (3단 경사로 오목한 곡선 + 처마 끝 살짝 들림)
  const roofMeshes = [];
  for (const dir of [-1, 1]) {
    const segs = [ // [중심 z 비율, 높이, 기울기]
      [0.16, h + 0.78, 0.52], [0.42, h + 0.52, 0.38], [0.68, h + 0.34, 0.2],
    ];
    for (const [zf, ry, tilt] of segs) {
      const seg = box(w + 1.15, 0.16, d * 0.34 + 0.5, roofColor,
        0, ry, dir * d * zf, M.chunkGroup, "roof");
      seg.rotation.x = -dir * tilt;
      roofMeshes.push(seg);
    }
    // 처마 끝 치켜올림
    for (const sx of [-1, 1]) {
      const tip = box(0.55, 0.14, 0.9, roofColor,
        sx * (w / 2 + 0.45), h + 0.42, dir * (d / 2 + 0.55), M.chunkGroup, "roof");
      tip.rotation.set(-dir * 0.15, 0, sx * 0.45);
      roofMeshes.push(tip);
    }
  }
  const ridge = box(w + 0.85, 0.26, 0.6, 0x3a3a44, 0, h + 0.98, 0, M.chunkGroup, "roof");
  roofMeshes.push(ridge);
  for (const sx of [-1, 1]) { // 용마루 양끝 치미 장식
    const orn = box(0.34, 0.62, 0.55, 0x3a3a44, sx * (w / 2 + 0.42), h + 1.22, 0, M.chunkGroup, "roof");
    orn.rotation.z = sx * -0.4;
    roofMeshes.push(orn);
  }
  const r1 = roofMeshes[0], r2 = roofMeshes[3];
  const swap = Math.abs(sin) === 1;
  addPlatform(x, z, swap ? d + 0.6 : w + 0.6, swap ? w + 0.6 : d + 0.6, baseY + h + 0.8);
  // ----- 내부 가구 (facility별) -----
  const counter = () => furn(0, -d / 2 + 1.15, Math.min(w * 0.58, 4.6), 0.7, 1.05, WOODC);
  const shelf = (lx) => {
    furn(lx, -d / 2 + 0.62, 1.5, 0.45, 1.9, DARK);
    for (let i = 0; i < 3; i++)
      cyl(0.14, 0.16, 0.34, [0xc2a878, 0x9ab8c8, 0xd98a6a][i], lx - 0.45 + i * 0.45, 1.35, -d / 2 + 0.62);
  };
  const roundTable = (lx, lz) => {
    cyl(0.62, 0.62, 0.09, WOODC, lx, 0.78, lz);
    cyl(0.09, 0.12, 0.75, DARK, lx, 0.38, lz);
    colLocal(lx, lz, 1.15, 1.15, 0.85);
    cyl(0.2, 0.2, 0.45, WOODC, lx + 0.95, 0.22, lz);
    cyl(0.2, 0.2, 0.45, WOODC, lx - 0.95, 0.22, lz);
  };
  const bed = (lx, lz, color) => {
    furn(lx, lz, 1.05, 2.1, 0.5, color);
    box(0.7, 0.18, 0.45, 0xf2ead8, lx, 0.58, lz - 0.72);
  };
  const crates = (lx, lz, n) => {
    for (let i = 0; i < n; i++)
      furn(lx + (i % 2) * 0.95, lz + Math.floor(i / 2) * 0.95, 0.9, 0.9,
        0.85 + (i === 2 ? 0.8 : 0), 0xa8885e);
  };
  switch (facility) {
    case "inn": case "restaurant": case "tea": case "gisaeng":
      counter(); shelf(-w / 2 + 1.15);
      roundTable(-w / 4 - 0.4, 0.4); roundTable(w / 4 + 0.4, 0.4);
      if (w >= 9) roundTable(0, d / 2 - 1.7);
      if (facility === "inn" || facility === "gisaeng") bed(w / 2 - 1.0, -d / 2 + 1.6, 0x7a8ab8);
      break;
    case "gambling": case "blackmarket":
      furn(0, 0.2, 2.3, 1.45, 0.85, 0x4a6a4a); // 노름판
      for (let i = 0; i < 3; i++) box(0.16, 0.16, 0.16, 0xf2ead8, -0.5 + i * 0.5, 0.95, 0.2);
      crates(-w / 2 + 1.0, -d / 2 + 1.0, 3); shelf(w / 2 - 1.15);
      break;
    case "office":
      furn(0, -d / 2 + 1.5, 2.6, 0.95, 0.95, DARK); // 대청 책상
      box(3.4, 2.0, 0.12, 0x5a6a8a, 0, 1.15, -d / 2 + 0.55); // 병풍
      furn(-w / 2 + 0.75, 0, 0.5, 2.2, 1.7, DARK); // 무기 거치대
      furn(w / 2 - 0.75, 0, 0.5, 2.2, 1.7, DARK);
      break;
    case "bureau": case "station": case "warehouse":
      counter(); crates(-w / 2 + 1.0, -d / 2 + 1.0, 4); crates(w / 2 - 1.9, 0.6, 3);
      furn(w / 2 - 0.8, -d / 2 + 1.3, 0.55, 1.8, 1.6, DARK); // 창·깃발 거치
      break;
    case "smithy":
      furn(-w / 2 + 1.15, -d / 2 + 1.15, 1.6, 1.4, 1.0, 0x5a4a42); // 화덕
      box(1.1, 0.22, 0.9, 0xff7a2a, -w / 2 + 1.15, 1.1, -d / 2 + 1.15); // 숯불
      furn(-0.6, 0.3, 0.85, 0.55, 0.75, 0x3a3a44); // 모루
      furn(w / 2 - 0.8, -0.4, 0.5, 2.4, 1.5, DARK); // 검 거치대
      counter();
      break;
    case "pharmacy":
      counter(); shelf(-w / 2 + 1.15); shelf(w / 2 - 1.15);
      for (let i = 0; i < 3; i++)
        cyl(0.13, 0.2, 0.55, 0x5a8a4a, -1.2 + i * 1.2, 2.15, -d / 2 + 1.5); // 약초 다발
      break;
    case "shrine":
      furn(0, -d / 2 + 1.0, 2.2, 0.75, 1.0, DARK); // 제단
      cyl(0.09, 0.12, 0.5, 0xc2a878, -0.7, 1.25, -d / 2 + 1.0);
      cyl(0.09, 0.12, 0.5, 0xc2a878, 0.7, 1.25, -d / 2 + 1.0);
      box(0.3, 0.3, 0.3, 0xffb84e, 0, 1.2, -d / 2 + 1.0);
      break;
    case "house":
      bed(-w / 2 + 1.0, -d / 2 + 1.6, 0x8a9a7a);
      roundTable(w / 4, 0.2); crates(w / 2 - 1.6, -d / 2 + 0.9, 2);
      break;
    default: // shop/cloth/silk/book/pawn 등 상점류
      counter(); shelf(-w / 2 + 1.15); shelf(w / 2 - 1.15);
      crates(-w / 2 + 1.0, d / 2 - 1.6, 2);
      break;
  }
  M.chunkGroup = saved;
  // 실내 판정 등록 (거점 씬 안에서만; 야외 길가 건물은 광선 반투명으로 충분)
  if (!S.wilderness) {
    const hw = (swap ? d : w) / 2, hd = (swap ? w : d) / 2;
    S.openBuildings.push({ sign: signText, facility, x, z, w, d, rotationY: rotY,
      baseY, group: g, roofMeshes,
      minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  }
  return g;
}
export function pineAt(x, z, baseY = 0, snow = false) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.16, 0.24, 1.8, 0x5f4630, 0, 0.9, 0);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.5 - i * 0.35, 1.7, 8),
      mat(snow ? 0xdce8e4 : 0x2e6a44));
    c.position.set(0, 2.1 + i * 1.05, 0); c.castShadow = true; g.add(c);
  }
  M.chunkGroup = saved;
  AssetManager.place("pine", g);
  addCollider(x, z, 0.7, 0.7, baseY + 5);
}
export function rockAt(x, z, baseY = 0, s = 1, color = 0x8a8a90) {
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9 * s, 0), mat(color));
  r.position.set(x, baseY + 0.5 * s, z); r.rotation.set(s, s * 2, 0);
  r.castShadow = true; M.chunkGroup.add(r);
  addCollider(x, z, 1.2 * s, 1.2 * s, baseY + 1.4 * s);
}
export function lanternAt(x, z, baseY = 0, color = 0xc23a2a) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.05, 0.05, 2.6, 0x5f4630, 0, 1.3, 0);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), glowMat(color, 0.95));
  lamp.position.set(0, 2.5, 0); g.add(lamp);
  registerLantern(lamp, color === 0xc23a2a ? 0xff5a3a : 0xffa050, 1.6, 16);
  M.chunkGroup = saved;
  AssetManager.place("lantern", g);
}
export function signpostAt(x, z, baseY = 0) { // 역참·길목 표지: 빠른 이동 출발/도착 지점
  cyl(0.09, 0.11, 2.8, 0x5f4630, x, baseY + 1.4, z);
  const lb = label("역참·길목", "#ffd75e"); lb.position.set(x, baseY + 3.1, z);
  lb.scale.set(2.2, 0.55, 1); M.chunkGroup.add(lb);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.22 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, baseY + 0.07, z); M.chunkGroup.add(ring);
}
export function gateAt(x, z, baseY, text, color = 0xa03a2a) { // 산문/성문 패방
  const g = new THREE.Group(); g.position.set(x, baseY, z); g.userData.occluderGroup = true; M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  cyl(0.22, 0.26, 4.2, color, -2.6, 2.1, 0);
  cyl(0.22, 0.26, 4.2, color, 2.6, 2.1, 0);
  box(7.2, 0.5, 0.7, 0x4a4a55, 0, 4.35, 0);
  box(5.6, 0.35, 0.55, 0x4a4a55, 0, 3.55, 0);
  M.chunkGroup = saved;
  if (text) { // 이름표 없는 경계 문은 text=null (구역은 분위기로 읽힌다)
    const lb = label(text, "#ffd75e"); lb.position.set(0, 3.0, 0.5);
    lb.scale.set(3.0, 0.75, 1); lb.userData.keepWithAsset = true; g.add(lb);
  }
  AssetManager.place("city_gate", g);
  addCollider(x - 2.6, z, 0.6, 0.6, baseY + 4.2);
  addCollider(x + 2.6, z, 0.6, 0.6, baseY + 4.2);
  return g;
}
export const NPC_COLORS = { martial: 0xd8d2c4, sapa: 0x5a3a5e, beggar: 0x6a6a6a, commoner: 0x9a7a4a };
export function spawnLocNpcs(loc, spots) {
  loc.npcs.forEach((def, i) => {
    const [x, z, y] = spots[i % spots.length];
    const npc = makeNpc(`${loc.id}_npc${i + 1}`, def.name, x, z,
      NPC_COLORS[def.role] || 0x9a7a4a, def.line, def.role, y || 0);
    npc.job = inferNpcJob(def.name, def.role); // 퀘스트 풀 의뢰인 매칭용
    npc.zone = null;
  });
}
// 산악 문파: 정상 전각 → 지그재그 산길(테라스+경사로) → 산문 → 산 아래 길목.
// 화산파처럼 정상에서 시작하면 산을 내려와야 마을/길에 닿는다.
export function buildMountainSect(loc, opts = {}) {
  const [wallC, roofC, leafC] = opts.palette || SECT_PALETTE[loc.id] || [0xe0d8c8, 0x5a6a7a, 0x5a7a4a];
  const rockC = opts.rockColor || 0x8a8a90;
  groundPlane(90, 90, opts.groundColor || 0x6f9a52);
  // 테라스(높이 12→9→6→3→0)와 경사로
  const terraces = [ // [중심z, 깊이, 높이]
    [-22, 12, 12], [-8, 6, 9], [3, 6, 6], [14, 6, 3],
  ];
  for (const [cz, d, h] of terraces) {
    box(34, h, d, rockC, 0, h / 2, cz).castShadow = false;
    box(34, 0.18, d, opts.groundColor || 0x7fae56, 0, h + 0.05, cz).castShadow = false;
    addPlatform(0, cz, 34, d, h + 0.14);
    // 절벽 측면 충돌: 테라스에서 떨어져도 벽을 통과하지 못한다 (위에서는 통과해 낙하 가능)
    addCollider(0, cz, 34, d, h + 0.14);
  }
  const rampDefs = [ // [중심x, z시작, z끝, 시작높이, 끝높이]
    [10, -16, -11, 12.14, 9.14], [-10, -5, 0, 9.14, 6.14],
    [10, 6, 11, 6.14, 3.14], [-10, 17, 22, 3.14, 0],
  ];
  for (const [rx, z0, z1, h0, h1] of rampDefs) {
    addRamp(rx - 2.2, rx + 2.2, z0, z1, "z", h0, h1);
    const len = Math.hypot(z1 - z0, h0 - h1);
    const slab = box(4.4, 0.25, len, 0xcbb98a, rx, (h0 + h1) / 2 - 0.1, (z0 + z1) / 2);
    slab.rotation.x = Math.atan2(h0 - h1, z1 - z0);
    for (let i = 0; i < 5; i++) { // 돌계단
      const t = i / 4;
      box(4.0, 0.18, 0.9, 0xb8a888, rx, h0 + (h1 - h0) * t + 0.05, z0 + (z1 - z0) * t);
    }
  }
  // 정상 전각 3채 + 연무장
  building(0, -24.5, 11, 6, 4.2, 12.14, wallC, roofC, loc.name);
  building(-11, -20, 6, 5, 3.2, 12.14, wallC, roofC, opts.leftHall || "객당");
  building(11, -20, 6, 5, 3.2, 12.14, wallC, roofC, opts.rightHall || "장서각");
  box(13, 0.1, 5, 0xcbb98a, 0, 12.2, -17.5, M.chunkGroup, "dirt").castShadow = false; // 연무장
  if (opts.arena) { // 마교 서열전 연무장
    const ring = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xd94f3d, transparent: true, opacity: 0.35 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 12.28, -17.5); M.chunkGroup.add(ring);
  }
  gateAt(0, 20, 3.14, loc.name.split(" ").pop(), opts.gateColor);
  signpostAt(loc.travelPoint.x + 2.5, loc.travelPoint.z, 0);
  // 산세: 양옆 봉우리·바위·소나무
  for (const [x, z, s] of [[-24, -20, 9], [24, -16, 11], [-25, -2, 7], [25, 6, 8], [-23, 16, 6], [24, 20, 5]]) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(s, s * 1.9, 7), mat(rockC));
    peak.position.set(x, s * 0.8, z); peak.castShadow = true; M.chunkGroup.add(peak);
  }
  const treeFn = opts.snow ? (x, z, y) => pineAt(x, z, y, true) : (x, z, y) => tree(x, z, y, leafC);
  treeFn(-14, -17, 12.14); treeFn(14, -17, 12.14); treeFn(-13, -8, 9.14);
  treeFn(13, 3, 6.14); treeFn(-13, 14, 3.14); treeFn(8, 24, 0); treeFn(-9, 25, 0);
  rockAt(-6, -11, 9.14, 1.2, rockC); rockAt(6, 0, 6.14, 1, rockC); rockAt(-5, 22, 0, 1.4, rockC);
  if (opts.lanterns) { lanternAt(-4, -16.5, 12.14); lanternAt(4, -16.5, 12.14); lanternAt(0, 23, 0); }
  spawnLocNpcs(loc, [[-4, -17.5, 12.14], [5, -18.5, 12.14], [0, 18.5, 3.14]]);
  S.bounds = { minX: -29, maxX: 29, minZ: -29, maxZ: 29 };
}
export function buildCity(loc) {
  groundPlane(90, 90, 0x86a85e);
  box(8, 0.06, 52, 0xcbb98a, 0, 0.03, 2, M.chunkGroup, "dirt").castShadow = false; // 큰길
  box(40, 0.06, 7, 0xc4b088, 0, 0.03, -8, M.chunkGroup, "dirt").castShadow = false; // 시전 거리
  // 성벽 + 남문
  const wallC = 0x9a8a76;
  box(50, 4.5, 1.2, wallC, 0, 2.25, -22); addCollider(0, -22, 50, 1.2, 4.5); addPlatform(0, -22, 50, 1.2, 4.5);
  box(21, 4.5, 1.2, wallC, -14.5, 2.25, 20); addCollider(-14.5, 20, 21, 1.2, 4.5); addPlatform(-14.5, 20, 21, 1.2, 4.5);
  box(21, 4.5, 1.2, wallC, 14.5, 2.25, 20); addCollider(14.5, 20, 21, 1.2, 4.5); addPlatform(14.5, 20, 21, 1.2, 4.5);
  box(1.2, 4.5, 43, wallC, -25, 2.25, -1); addCollider(-25, -1, 1.2, 43, 4.5); addPlatform(-25, -1, 1.2, 43, 4.5);
  box(1.2, 4.5, 43, wallC, 25, 2.25, -1); addCollider(25, -1, 1.2, 43, 4.5); addPlatform(25, -1, 1.2, 43, 4.5);
  gateAt(0, 20, 0, loc.name + " 남문", 0x8a4a3a);
  for (const [x, z] of [[-25, -22], [25, -22], [-25, 20], [25, 20]]) // 성루
    building(x, z, 4, 4, 6, 0, 0xa89880, 0x4a4a55);
  building(0, -17, 12, 6, 4.5, 0, 0xe4d8bc, 0x6a4a3a, "관아");
  const signs = ["객잔", "표국", "상점", "약방", "주루", "포목점", "대장간", "서점"];
  let si = 0;
  for (const bx of [-11, 11]) for (const bz of [-13, -5, 3, 11]) {
    building(bx + (bx < 0 ? -2 : 2), bz, 8, 6, 3.4 + (si % 3) * 0.5, 0,
      [0xe8dcc0, 0xdfd0b4, 0xe4d4c0][si % 3], 0x4a4a55, signs[si % signs.length]);
    si++;
  }
  for (const [x, z] of [[-6, -8], [6, -8], [-6, 6], [6, 12]]) { // 노점
    box(2.4, 0.9, 1.4, 0x8a6a44, x, 0.45, z); addCollider(x, z, 2.4, 1.4, 0.95);
    const awn = box(2.8, 0.1, 1.9, 0xb05a3a, x, 2.0, z); awn.rotation.x = 0.18;
  }
  if (loc.id === "hangzhou" || loc.id === "suzhou") { // 운하
    groundPlane(7, 60, 0x4a7a9a, 21, 0, 0.04, null); // 운하 물
    box(7, 0.3, 2.4, 0xb8a888, 21, 0.55, -2); addPlatform(21, -2, 7, 2.4, 0.7);
    box(3.2, 0.7, 1.4, 0x7a5230, 21, 0.35, 8); // 배
    cyl(0.06, 0.06, 3.2, 0x5f4630, 21, 2.0, 8);
  }
  tree(-18, 14); tree(18, -16); tree(-18, -16);
  lanternAt(-4.5, 16); lanternAt(4.5, 16); lanternAt(-4.5, -4); lanternAt(4.5, -4);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[-5, 2, 0], [5, -6, 0], [0, 14, 0]]);
  S.bounds = { minX: -29, maxX: 29, minZ: -27, maxZ: 29 };
}
export function buildAlleyCity(loc) { // 흑도 뒷골목
  groundPlane(80, 60, 0x6a6258);
  box(56, 0.06, 7, 0x8a7a68, 0, 0.03, 0, M.chunkGroup, "dirt").castShadow = false;
  const signs = ["도박장", "기루", "암시장", "전당포", "주루", "약방"];
  let si = 0;
  for (const bz of [-9, 9]) for (const bx of [-16, -6, 4, 14]) {
    building(bx, bz, 8, 6, 3.6 + (si % 2), 0, [0x6a5548, 0x5e4a52, 0x655040][si % 3],
      0x3d2f3a, signs[si % signs.length]);
    si++;
  }
  for (const [x, z] of [[-12, -4], [-2, 4], [8, -4], [16, 4], [-19, 3]]) lanternAt(x, z);
  box(2.2, 0.9, 1.1, 0x4a6a4a, 4, 0.45, 0); addCollider(4, 0, 2.2, 1.1, 0.95); // 노름판
  signpostAt(loc.travelPoint.x, loc.travelPoint.z + 3.5, 0);
  spawnLocNpcs(loc, [[-8, 0, 0], [2, -3, 0], [12, 3, 0]]);
  S.bounds = { minX: -27, maxX: 24, minZ: -17, maxZ: 17 };
}
export function buildDock(loc) { // 수로채 나루터
  groundPlane(50, 70, 0x7a9a5e, -12, 0);
  groundPlane(44, 80, 0x3e6a8a, 24, 0, 0.03, null); // 강
  box(18, 0.35, 4.5, 0x9a7a52, 6, 0.35, 0); addPlatform(6, 0, 18, 4.5, 0.53); // 부두
  box(14, 0.35, 3.5, 0x9a7a52, 4, 0.35, 10); addPlatform(4, 10, 14, 3.5, 0.53);
  for (const [x, z, ry] of [[16, -6, 0.4], [19, 7, -0.3], [14, 14, 0.9]]) { // 배
    const hull = box(5.5, 1.0, 2.0, 0x7a5230, x, 0.45, z); hull.rotation.y = ry;
    cyl(0.07, 0.07, 4.2, 0x5f4630, x, 2.6, z);
    const sail = box(0.08, 2.6, 2.2, 0xe8dcc0, x, 2.9, z); sail.rotation.y = ry;
    addPlatform(x, z, 5.5, 2.0, 0.95);
  }
  building(-14, -8, 7, 5, 3.2, 0, 0x8a7358, 0x5a4632, "수로채");
  building(-15, 4, 6, 5, 3.0, 0, 0x9a8266, 0x5a4632, "창고");
  building(-8, 13, 6, 5, 3.0, 0, 0x8a7358, 0x5a4632, "주막");
  for (const [x, z] of [[-4, -4], [-2, 6], [0, -10]]) { // 짐짝
    box(1.2, 1.2, 1.2, 0xa8885e, x, 0.6, z); addCollider(x, z, 1.2, 1.2, 1.2);
  }
  tree(-20, -14); tree(-19, 14); bamboo(-6, -14);
  signpostAt(loc.travelPoint.x, loc.travelPoint.z + 3.5, 0);
  spawnLocNpcs(loc, [[6, 0, 0.53], [-8, 0, 0], [2, 10, 0.53]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -24, maxZ: 24 };
}
export function buildStockade(loc) { // 녹림 산채
  groundPlane(80, 80, 0x6f9a52);
  box(36, 4, 18, 0x8a8a7a, 0, 2, -16).castShadow = false;
  box(36, 0.18, 18, 0x7fae56, 0, 4.05, -16).castShadow = false;
  addPlatform(0, -16, 36, 18, 4.14);
  addCollider(0, -16, 36, 18, 4.14); // 절벽 측면 충돌
  addRamp(-3, 3, -7, 1, "z", 4.14, 0);
  const slab = box(6, 0.25, 9.2, 0xcbb98a, 0, 1.95, -3); slab.rotation.x = Math.atan2(4.14, 8);
  // 목책
  for (let x = -17; x <= 17; x += 1.7) {
    if (Math.abs(x) > 3.4) cyl(0.14, 0.17, 3.4, 0x6a4f30, x, 4.14 + 1.7, -7.2);
    cyl(0.14, 0.17, 3.4, 0x6a4f30, x, 4.14 + 1.7, -24.8);
  }
  addCollider(-10.5, -7.2, 13, 0.5, 7.5); addCollider(10.5, -7.2, 13, 0.5, 7.5);
  addCollider(0, -24.8, 35, 0.5, 7.5);
  gateAt(0, -7.2, 4.14, "녹림 산채", 0x5a4632);
  building(0, -20, 10, 6, 3.8, 4.14, 0x8a7358, 0x5a4632, "채주 막사");
  building(-11, -14, 6, 5, 3.0, 4.14, 0x9a8266, 0x5a4632, "졸개 막사");
  building(11, -14, 6, 5, 3.0, 4.14, 0x9a8266, 0x5a4632, "창고");
  // 망루
  for (const [x, z] of [[-15, -9], [15, -9]]) {
    cyl(0.16, 0.2, 6, 0x6a4f30, x, 4.14 + 3, z);
    box(2.6, 0.25, 2.6, 0x8a6a44, x, 4.14 + 6.1, z);
    addPlatform(x, z, 2.6, 2.6, 4.14 + 6.25);
  }
  tree(-14, 8); tree(14, 10); tree(-18, -2); pineAt(17, -4); pineAt(-17, 16);
  rockAt(8, 16, 0, 1.3); rockAt(-9, 20, 0, 1);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -15, 4.14], [-6, -11, 4.14], [0, 4, 0]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -27, maxZ: 27 };
}
export function buildBeggarHq(loc) { // 개방 분타: 허물어진 사당과 움막
  groundPlane(80, 70, 0x8a9a62);
  box(30, 0.06, 26, 0xb8a888, 0, 0.03, -2, M.chunkGroup, "dirt").castShadow = false;
  building(0, -14, 12, 7, 4.2, 0, 0xb8a890, 0x6a6258, "개방 분타");
  const broken = box(6, 0.2, 5, 0x6a6258, 8, 4.6, -14); broken.rotation.z = 0.35; // 무너진 지붕
  for (const [x, z] of [[-13, -4], [13, -4], [-13, 8], [13, 8]]) { // 움막
    const hut = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.6, 8), mat(0xa89068));
    hut.position.set(x, 1.3, z); hut.castShadow = true; M.chunkGroup.add(hut);
    addCollider(x, z, 3.4, 3.4, 2.6);
  }
  for (const [x, z] of [[-5, 2], [5, 4], [0, 10]]) // 거지 밥그릇/모닥불
    cyl(0.5, 0.35, 0.35, 0x8a6a44, x, 0.18, z);
  tree(-19, -12); tree(19, -10); bamboo(17, 13); bamboo(-17, 14);
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -7, 0], [-6, 4, 0], [7, 8, 0]]);
  S.bounds = { minX: -27, maxX: 27, minZ: -24, maxZ: 27 };
}
export function buildJungle(loc) { // 남만 밀림
  groundPlane(90, 90, 0x3e6a3a);
  S.fogTint = 0x4a7a4a; scene.fog.near = 18; scene.fog.far = 62;
  for (let i = 0; i < 26; i++) {
    const x = -26 + (i * 37 % 52), z = -26 + (i * 23 % 52);
    if (Math.abs(x) < 5 && z > -6) continue; // 길 비우기
    tree(x, z, 0, i % 3 ? 0x2e7a3e : 0x3e9a4a);
  }
  for (const [x, z] of [[-10, -12], [10, -14], [0, -20]]) { // 고상 가옥
    for (const [dx, dz] of [[-2, -1.6], [2, -1.6], [-2, 1.6], [2, 1.6]])
      cyl(0.14, 0.16, 2.2, 0x5f4630, x + dx, 1.1, z + dz);
    building(x, z, 6, 4.5, 2.8, 2.2, 0xa89068, 0x4a6a3a, x === 0 ? "남만 촌락" : null, { open: false }); // 수상 가옥: 사다리 미구현이라 닫힌 문
    addPlatform(x, z, 6, 4.5, 2.2);
  }
  for (const [x, z] of [[-7, 6], [8, 10], [-13, -2]]) { // 독 늪
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 18),
      new THREE.MeshBasicMaterial({ color: 0x7ad64a, transparent: true, opacity: 0.55 }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.06, z); M.chunkGroup.add(pool);
  }
  box(5, 0.06, 44, 0x8a7a5a, 0, 0.03, 6, M.chunkGroup, "dirt").castShadow = false;
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[-4, -6, 0], [5, -10, 0], [0, 14, 0]]);
  S.bounds = { minX: -28, maxX: 28, minZ: -28, maxZ: 28 };
}
export function buildIcePalace(loc) { // 북해빙궁
  groundPlane(90, 90, 0xe8f0f4);
  S.fogTint = 0xcfe0ec; scene.fog.near = 30; scene.fog.far = 85;
  const ice = new THREE.MeshLambertMaterial({ color: 0xa8d4ec, transparent: true, opacity: 0.88 });
  const palace = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 9), ice);
  palace.position.set(0, 3.5, -18); palace.castShadow = true; M.chunkGroup.add(palace);
  addCollider(0, -18, 16, 9, 7); addPlatform(0, -18, 16, 9, 7.6);
  for (const x of [-9, 9]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 10, 8), ice);
    tower.position.set(x, 5, -18); tower.castShadow = true; M.chunkGroup.add(tower);
    addCollider(x, -18, 4.4, 4.4, 10);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 6, 8), ice);
  spire.position.set(0, 10, -18); M.chunkGroup.add(spire);
  const lb = label("북해빙궁", "#dff2ff"); lb.position.set(0, 5.6, -13.2);
  lb.scale.set(3.4, 0.85, 1); M.chunkGroup.add(lb);
  box(1.6, 3, 0.15, 0x3a6a8a, 0, 1.5, -13.45);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(9, 26),
    new THREE.MeshBasicMaterial({ color: 0xbfe0f2, transparent: true, opacity: 0.8 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(14, 0.05, 8); M.chunkGroup.add(lake);
  for (const [x, z, s] of [[-16, -8, 1.6], [16, -10, 1.3], [-19, 8, 1.1], [20, 18, 1.5], [-12, 18, 0.9]]) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(1.1 * s, 4.2 * s, 6), ice);
    spike.position.set(x, 2.1 * s, z); spike.castShadow = true; M.chunkGroup.add(spike);
    addCollider(x, z, 1.6 * s, 1.6 * s, 4.2 * s);
  }
  pineAt(-14, 2, 0, true); pineAt(15, -2, 0, true); pineAt(-18, 16, 0, true); pineAt(11, 20, 0, true);
  box(6, 0.06, 40, 0xd4e4ee, 0, 0.03, 6, M.chunkGroup, "dirt").castShadow = false;
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -11, 0], [-6, -6, 0], [4, 14, 0]]);
  S.bounds = { minX: -28, maxX: 28, minZ: -28, maxZ: 28 };
}
