// hub-templates.js — 거점 타입 템플릿 빌더
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js";
import { box, cyl, label, mat, scene } from "./scene.js";
import { AssetManager } from "./assets.js";
import { addCollider, addPlatform, addRamp } from "./physics.js";
import { bamboo, makeNpc, tree } from "./characters.js";

// ---------- 거점 템플릿 모델링 (Phase 3 1차) ----------
// 전부 손으로 만들지 않고 타입별 템플릿 + 거점별 팔레트/간판/NPC로 구성한다.
// 거점 씬은 청크 단위로 로드/언로드하고, 시뮬레이션 상태(평판/은원/조사/의뢰)는 전역 유지.
export const SECT_PALETTE = { // 문파별 색감
  shaolin: [0xb8a888, 0x8a6a3a, 0x6a8a4a], wudang: [0xd8dcc8, 0x4a6a6a, 0x4e7a5a],
  huashan: [0xe0d8c8, 0x5a6a7a, 0x5a7a4a], emei: [0xdcc8d8, 0x6a5a7a, 0x4e8a6a],
  kunlun: [0xe8ecf0, 0x5a7a9a, 0x9ab8c8], kongtong: [0xd8c8a8, 0x7a6a4a, 0x6a7a4a],
  qingcheng: [0xcfe0c8, 0x4a7a5a, 0x3e7a44], diancang: [0xd8d0c0, 0x6a7a8a, 0x5a8a6a],
};
export function groundPlane(w, d, color, x = 0, z = 0, y = 0) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color));
  g.rotation.x = -Math.PI / 2; g.position.set(x, y, z); g.receiveShadow = true;
  M.chunkGroup.add(g); return g;
}
export function building(x, z, w, d, h, baseY, wallColor, roofColor, signText) {
  const g = new THREE.Group(); g.position.set(x, baseY, z); g.userData.occluderGroup = true; M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  box(w, h, d, wallColor, 0, h / 2, 0);
  const slabD = d / 2 + 0.7;
  const r1 = box(w + 0.8, 0.18, slabD, roofColor, 0, h + 0.42, -d / 4);
  r1.rotation.x = 0.42;
  const r2 = box(w + 0.8, 0.18, slabD, roofColor, 0, h + 0.42, d / 4);
  r2.rotation.x = -0.42;
  box(1.1, 1.9, 0.12, 0x3a2a1c, 0, 0.95, d / 2 + 0.05); // 문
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
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(color));
  lamp.position.set(0, 2.5, 0); g.add(lamp);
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
  const lb = label(text, "#ffd75e"); lb.position.set(0, 3.0, 0.5);
  lb.scale.set(3.0, 0.75, 1); lb.userData.keepWithAsset = true; g.add(lb);
  AssetManager.place("city_gate", g);
  addCollider(x - 2.6, z, 0.6, 0.6, baseY + 4.2);
  addCollider(x + 2.6, z, 0.6, 0.6, baseY + 4.2);
  return g;
}
export const NPC_COLORS = { martial: 0xd8d2c4, sapa: 0x5a3a5e, beggar: 0x6a6a6a, commoner: 0x9a7a4a };
export function spawnLocNpcs(loc, spots) {
  loc.npcs.forEach((def, i) => {
    const [x, z, y] = spots[i % spots.length];
    makeNpc(`${loc.id}_npc${i + 1}`, def.name, x, z,
      NPC_COLORS[def.role] || 0x9a7a4a, def.line, def.role, y || 0);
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
  box(13, 0.1, 5, 0xcbb98a, 0, 12.2, -17.5).castShadow = false; // 연무장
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
  box(8, 0.06, 52, 0xcbb98a, 0, 0.03, 2).castShadow = false; // 큰길
  box(40, 0.06, 7, 0xc4b088, 0, 0.03, -8).castShadow = false; // 시전 거리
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
    groundPlane(7, 60, 0x4a7a9a, 21, 0, 0.04);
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
  box(56, 0.06, 7, 0x8a7a68, 0, 0.03, 0).castShadow = false;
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
  groundPlane(44, 80, 0x3e6a8a, 24, 0, 0.03); // 강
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
  box(30, 0.06, 26, 0xb8a888, 0, 0.03, -2).castShadow = false;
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
    building(x, z, 6, 4.5, 2.8, 2.2, 0xa89068, 0x4a6a3a, x === 0 ? "남만 촌락" : null);
    addPlatform(x, z, 6, 4.5, 2.2);
  }
  for (const [x, z] of [[-7, 6], [8, 10], [-13, -2]]) { // 독 늪
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 18),
      new THREE.MeshBasicMaterial({ color: 0x7ad64a, transparent: true, opacity: 0.55 }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.06, z); M.chunkGroup.add(pool);
  }
  box(5, 0.06, 44, 0x8a7a5a, 0, 0.03, 6).castShadow = false;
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
  box(6, 0.06, 40, 0xd4e4ee, 0, 0.03, 6).castShadow = false;
  signpostAt(loc.travelPoint.x + 3, loc.travelPoint.z, 0);
  spawnLocNpcs(loc, [[0, -11, 0], [-6, -6, 0], [4, 14, 0]]);
  S.bounds = { minX: -28, maxX: 28, minZ: -28, maxZ: 28 };
}
