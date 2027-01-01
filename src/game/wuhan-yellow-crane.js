// wuhan-yellow-crane.js — 무한 황학루 랜드마크 + 다층 온디맨드 실내 파일럿 (THREE 측)
// hub-layout.js가 loc.id === "wuhan"이고 간판이 황학루인 hall 1채만 이 빌더로 보낸다.
//  · 외관: 5층 중층 누각(황금 처마 5단·주홍 기둥·청록 단청), 층마다 외부 난간 발코니,
//    모서리 풍경. 외피는 층별 병합 메시 5장 + 지붕 1장 + 층별 창호 인스턴스
//    5묶음으로 나눠, 카메라 가림 반투명이 주인공 위층에만 걸리게 한다. 새 텍스처 0장.
//  · 실내: 층별 그룹을 처음 들어갈 때 만들어 두고, 현재 층 ±1만 켠다. 밖에서는
//    2~5층 가구·계단·장식·등롱이 생성조차 되지 않거나(첫 입장 전) 숨겨진다(퇴장 후).
//  · 계단/층 판정/충돌·플랫폼 수치는 multifloor-core.js(순수)가 정한다.
import { M, S } from "./state.js";
import { box, glowMat, label, mat, partToGeometry, registerLantern, signBoard } from "./scene.js";
import { Part } from "./geom.js";
import { addCollider, addPlatform, addRamp } from "./physics.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { addBuildingAO } from "./building-ao.js";
import { doorZoneOf } from "./wall-clearance.js";
import {
  YELLOW_CRANE, YELLOW_CRANE_FLOORS, YELLOW_CRANE_STAIRS, YELLOW_CRANE_PLATFORMS,
  YELLOW_CRANE_COLLIDERS, YELLOW_CRANE_ENTRY_RAMP, YELLOW_CRANE_SIGN,
  YELLOW_CRANE_DRAW_PLAN, FURNITURE_STACKS, localRectToWorld, worldToLocal, multifloorStateAt,
  yellowCraneFloorSlabRects, yellowCraneFloorPlankRects, yellowCraneCeilingBeamRects,
} from "./multifloor-core.js";

const WALL = 0xefd8a0, WALL_SHADE = 0xe2c184, GOLD = 0xc88022, GOLD_LIGHT = 0xe0a83a;
const VERMILION = 0xa83226, VERMILION_DARK = 0x7e241c, TEAL = 0x1f6f6a, TEAL_DARK = 0x144f4c;
const WOOD = 0x6a4a2e, WOOD_DARK = 0x4a3826, STONE = 0x9a8a76, PAPER = 0xf2e3c2;

function meshOf(part, material, kind, floor = null) {
  const m = new THREE.Mesh(partToGeometry(part), material);
  m.castShadow = true; m.receiveShadow = true;
  tagOccluderMesh(m, kind, floor);
  return m;
}

function instanced(geo, material, items, kind, { castShadow = true, floor = null } = {}) {
  const inst = new THREE.InstancedMesh(geo, material, items.length);
  const d = new THREE.Object3D();
  items.forEach((it, i) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    d.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = castShadow; inst.receiveShadow = true;
  if (typeof inst.computeBoundingSphere === "function") inst.computeBoundingSphere();
  else inst.frustumCulled = false;
  tagOccluderMesh(inst, kind, floor);
  return inst;
}

// 처마 한 단: 바깥 처마선에서 안쪽 마루선으로 오르는 우진각 지붕면 + 아랫면(반자).
function eaveTier(p, f, topW, topD, rise) {
  const ew = f.eaveW / 2, ed = f.eaveD / 2, tw = topW / 2, td = topD / 2;
  const y0 = f.eaveY, y1 = f.eaveY + rise;
  const corners = [[-ew, -ed], [ew, -ed], [ew, ed], [-ew, ed]];
  const tops = [[-tw, -td], [tw, -td], [tw, td], [-tw, td]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const [cx, cz] = tops[(i + 1) % 4], [dx, dz] = tops[i];
    p.quad([ax, y0, az], [bx, y0, bz], [cx, y1, cz], [dx, y1, dz], i % 2 ? GOLD : GOLD_LIGHT);
    // 아랫면: 발코니에서 올려다볼 때 청록 반자로 읽힌다(감김 반대).
    p.quad([bx, y0 - 0.16, bz], [ax, y0 - 0.16, az],
      [dx * 0.92, y0 + 0.34, dz * 0.92], [cx * 0.92, y0 + 0.34, cz * 0.92], TEAL_DARK);
  }
  // 처마 끝 테두리 + 청록 단청 띠.
  p.box(f.eaveW, 0.3, 0.34, TEAL, 0, y0 - 0.05, ed - 0.17);
  p.box(f.eaveW, 0.3, 0.34, TEAL, 0, y0 - 0.05, -ed + 0.17);
  p.box(0.34, 0.3, f.eaveD, TEAL, ew - 0.17, y0 - 0.05, 0);
  p.box(0.34, 0.3, f.eaveD, TEAL, -ew + 0.17, y0 - 0.05, 0);
  p.box(f.eaveW - 0.7, 0.14, 0.2, GOLD_LIGHT, 0, y0 + 0.16, ed - 0.42);
  p.box(f.eaveW - 0.7, 0.14, 0.2, GOLD_LIGHT, 0, y0 + 0.16, -ed + 0.42);
  // 추녀: 모서리가 살짝 들린 끝 장식(풍경은 인스턴스로 매단다).
  for (const [cx, cz] of corners) {
    p.box(1.7, 0.22, 0.5, GOLD, cx - Math.sign(cx) * 0.55, y0 + 0.24, cz,
      [0, Math.atan2(cz, cx) * 0 + (cx * cz > 0 ? -0.6 : 0.6), Math.sign(cx) * 0.16]);
    p.blob([cx, y0 + 0.34, cz], 0.3, 0.22, 0.3, TEAL, 8, 5);
  }
}

function buildExterior() {
  // 외피는 층별 메시로 나눈다. 한 장으로 병합하면 카메라 가림 반투명이
  // 건물 전체에 걸려 주인공이 서 있는 바닥까지 사라지기 때문이다.
  // 층 표시를 단 외피만 주인공 위층일 때 반투명해진다(occluder.js).
  const parts = YELLOW_CRANE_FLOORS.map(() => new Part());
  const panesByFloor = YELLOW_CRANE_FLOORS.map(() => []);
  // 지붕 메시(6층 표시): 용마루뿐 아니라 꼭대기층 처마·발코니 기둥·공포·풍경까지
  // 함께 담아, 5층에서 지붕만 반투명하고 기둥이 불투명하게 남지 않게 한다.
  const roofPart = new Part();
  // 기단: 테라스 윗면(-0.19) 위 돌 받침. 1층 외피에 붙인다.
  parts[0].box(43.4, 0.55, 27.2, STONE, 0, -0.02, 0);
  parts[0].box(42.2, 0.3, 26, 0xb8a888, 0, 0.16, 0);

  for (const f of YELLOW_CRANE_FLOORS) {
    const p = parts[f.floor - 1];
    const roofP = f.floor === YELLOW_CRANE_FLOORS.length ? roofPart : p;
    const panes = panesByFloor[f.floor - 1];
    const hw = f.coreW / 2, hd = f.coreD / 2, bw = f.balconyW / 2, bd = f.balconyD / 2;
    const y = f.y, wallH = 4.4, t = 0.35;
    // 발코니 상판 + 가장자리 단청 fascia. 2~5층 상판은 계단 구멍을 비운다.
    for (const r of yellowCraneFloorSlabRects(f))
      p.box(r.maxX - r.minX, 0.3, r.maxZ - r.minZ, WOOD,
        (r.minX + r.maxX) / 2, y - 0.15, (r.minZ + r.maxZ) / 2);
    p.box(f.balconyW + 0.24, 0.2, 0.24, TEAL, 0, y - 0.24, bd + 0.02);
    p.box(f.balconyW + 0.24, 0.2, 0.24, TEAL, 0, y - 0.24, -bd - 0.02);
    p.box(0.24, 0.2, f.balconyD + 0.24, TEAL, bw + 0.02, y - 0.24, 0);
    p.box(0.24, 0.2, f.balconyD + 0.24, TEAL, -bw - 0.02, y - 0.24, 0);
    // 외벽(정면 문 구멍 + 인방).
    const segW = hw - 1.1;
    p.box(segW, wallH, t, WALL, -(1.1 + segW / 2), y + wallH / 2, hd - t / 2);
    p.box(segW, wallH, t, WALL, 1.1 + segW / 2, y + wallH / 2, hd - t / 2);
    p.box(2.2, wallH - 2.5, t, WALL, 0, y + 2.5 + (wallH - 2.5) / 2, hd - t / 2);
    p.box(f.coreW, wallH, t, WALL_SHADE, 0, y + wallH / 2, -hd + t / 2);
    p.box(t, wallH, f.coreD, WALL, -hw + t / 2, y + wallH / 2, 0);
    p.box(t, wallH, f.coreD, WALL, hw - t / 2, y + wallH / 2, 0);
    // 벽 하부 주홍 띠 + 상부 청록 띠.
    for (const sz of [-1, 1]) {
      p.box(f.coreW + 0.1, 0.55, 0.12, VERMILION_DARK, 0, y + 0.42, sz * (hd + 0.02));
      p.box(f.coreW + 0.1, 0.34, 0.12, TEAL, 0, y + 3.62, sz * (hd + 0.02));
      p.box(0.12, 0.55, f.coreD + 0.1, VERMILION_DARK, sz * (hw + 0.02), y + 0.42, 0);
      p.box(0.12, 0.34, f.coreD + 0.1, TEAL, sz * (hw + 0.02), y + 3.62, 0);
    }
    // 문틀 + 활짝 열린 문짝.
    for (const sx of [-1, 1]) {
      p.box(0.22, 2.62, 0.5, WOOD_DARK, sx * 1.16, y + 1.31, hd);
      p.box(1.08, 2.44, 0.1, 0x7a4a2a, sx * 1.62, y + 1.22, hd + 0.34, [0, sx * -0.82, 0]);
      p.box(0.86, 0.72, 0.12, PAPER, sx * 1.62, y + 1.78, hd + 0.34, [0, sx * -0.82, 0]);
    }
    p.box(2.72, 0.26, 0.56, WOOD_DARK, 0, y + 2.62, hd);
    // 창호: 발광 창면은 인스턴스, 틀은 병합 메시.
    const winXs = [-13.5, -8.5, -4.8, 4.8, 8.5, 13.5].filter((wx) => Math.abs(wx) < hw - 1.4);
    for (const sz of [-1, 1]) for (const wx of winXs) {
      panes.push({ x: wx, y: y + 2.05, z: sz * (hd + 0.04), ry: sz > 0 ? 0 : Math.PI });
      p.box(1.42, 0.14, 0.1, WOOD_DARK, wx, y + 2.82, sz * (hd + 0.05));
      p.box(1.42, 0.14, 0.1, WOOD_DARK, wx, y + 1.28, sz * (hd + 0.05));
      p.box(0.12, 1.62, 0.1, WOOD_DARK, wx - 0.66, y + 2.05, sz * (hd + 0.05));
      p.box(0.12, 1.62, 0.1, WOOD_DARK, wx + 0.66, y + 2.05, sz * (hd + 0.05));
      p.box(0.07, 1.5, 0.08, TEAL_DARK, wx, y + 2.05, sz * (hd + 0.07));
    }
    for (const sx of [-1, 1]) for (const wz of [-6, -2, 2, 6]) {
      if (Math.abs(wz) > hd - 1.6) continue;
      panes.push({ x: sx * (hw + 0.04), y: y + 2.05, z: wz, ry: sx * Math.PI / 2 });
      p.box(0.1, 0.14, 1.42, WOOD_DARK, sx * (hw + 0.05), y + 2.82, wz);
      p.box(0.1, 0.14, 1.42, WOOD_DARK, sx * (hw + 0.05), y + 1.28, wz);
    }
    // 발코니 기둥 + 공포(충돌체 위치와 일치, 정문 중심은 비움).
    const pillarXs = [-bw + 0.45, -17, -13, -8, -3.6, 3.6, 8, 13, 17, bw - 0.45]
      .filter((px, i, arr) => Math.abs(px) < bw - 0.1 && arr.indexOf(px) === i);
    for (const px of pillarXs) for (const sz of [-1, 1]) {
      roofP.cyl(0.19, 0.23, 3.7, VERMILION, px, y + 1.85, sz * (bd - 0.44), 9);
      roofP.box(0.62, 0.24, 0.62, TEAL_DARK, px, y + 3.78, sz * (bd - 0.44));
      p.cyl(0.3, 0.36, 0.24, STONE, px, y + 0.12, sz * (bd - 0.44), 9);
    }
    for (const pz of [-bd + 0.45, -9, -5, 0, 5, 9, bd - 0.45]) for (const sx of [-1, 1]) {
      roofP.cyl(0.19, 0.23, 3.7, VERMILION, sx * (bw - 0.44), y + 1.85, pz, 9);
      roofP.box(0.62, 0.24, 0.62, TEAL_DARK, sx * (bw - 0.44), y + 3.78, pz);
    }
    // 난간: 상·하 레일은 병합, 난간살은 인스턴스. 1층 정면만 입구 틈을 비운다.
    const rail = (w, d, cx, cz) => {
      p.box(w, 0.13, d, VERMILION_DARK, cx, y + 1.02, cz);
      p.box(w, 0.1, d, WOOD_DARK, cx, y + 0.18, cz);
    };
    if (f.floor === 1) {
      rail(bw - 1.8, 0.16, -(1.8 + (bw - 1.8) / 2), bd - 0.08);
      rail(bw - 1.8, 0.16, 1.8 + (bw - 1.8) / 2, bd - 0.08);
    } else rail(f.balconyW, 0.16, 0, bd - 0.08);
    rail(f.balconyW, 0.16, 0, -bd + 0.08);
    rail(0.16, f.balconyD, -bw + 0.08, 0);
    rail(0.16, f.balconyD, bw - 0.08, 0);
    const balusterAt = (x, z) => {
      p.cyl(0.045, 0.06, 0.82, VERMILION, x, y + 0.58, z, 6);
      p.blob([x, y + 0.92, z], 0.085, 0.1, 0.085, GOLD_LIGHT, 7, 5);
    };
    for (let x = -bw + 0.55; x <= bw - 0.5; x += 1.05) {
      if (!(f.floor === 1 && Math.abs(x) < 1.95)) balusterAt(x, bd - 0.08);
      balusterAt(x, -bd + 0.08);
    }
    for (let z = -bd + 1.1; z <= bd - 1.05; z += 1.05) {
      balusterAt(-bw + 0.08, z); balusterAt(bw - 0.08, z);
    }
    // 처마 한 단 + 모서리 풍경. 처마는 이 층 천장이자 위층 바닥 아래 판이라
    // 위층 메시(f.floor+1, 꼭대기층은 지붕 6)에 담는다. 이 층 메시로 두면
    // 문을 나가 발코니에 설 때 머리 위 처마 판이 불투명하게 화면을 가로지른다
    // (2027-01-01 4층 문 제보). 위층에 올라가면 아래층 구조로 불투명해진다.
    const next = YELLOW_CRANE_FLOORS[f.floor];
    const eaveP = next ? parts[f.floor] : roofPart;
    if (next) eaveTier(eaveP, f, next.coreW + 1.2, next.coreD + 1.2, 0.82);
    else eaveTier(roofP, f, 15, 5.5, 2.3);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const bx = sx * (f.eaveW / 2 - 0.35), bz = sz * (f.eaveD / 2 - 0.35);
      const by = f.eaveY - 0.52;
      eaveP.cyl(0.03, 0.03, 0.34, WOOD_DARK, bx, by + 0.3, bz, 5);
      eaveP.lathe([[0.02, 0.16], [0.17, 0.1], [0.24, -0.08], [0.3, -0.24], [0.12, -0.3]],
        GOLD_LIGHT, { x: bx, y: by, z: bz, seg: 9 });
      eaveP.blob([bx, by - 0.42, bz], 0.09, 0.14, 0.09, VERMILION, 7, 5);
    }
  }
  // 최상층 용마루 + 상륜(전체 높이 26m). 지붕은 6층 표시로 따로 나눠
  // 5층에 있어도 반투명 대상이 되게 한다. 꼭대기층 처마·기둥·풍경도 위에서
  // 같은 roofPart에 담았다.
  const topY = YELLOW_CRANE_FLOORS.at(-1).eaveY + 2.3;
  roofPart.box(15.6, 0.42, 1.1, TEAL_DARK, 0, topY + 0.18, 0);
  for (const sx of [-1, 1]) {
    roofPart.box(1.5, 0.85, 0.72, GOLD, sx * 7.4, topY + 0.55, 0, [0, 0, sx * -0.35]);
    roofPart.blob([sx * 5.2, topY + 0.62, 0], 0.42, 0.5, 0.42, GOLD_LIGHT, 9, 6);
  }
  roofPart.cyl(0.1, 0.34, 1.15, GOLD, 0, topY + 0.95, 0, 9);
  roofPart.blob([0, topY + 1.62, 0], 0.34, 0.42, 0.34, GOLD_LIGHT, 10, 7);
  roofPart.cyl(0.02, 0.12, 0.62, GOLD_LIGHT, 0, topY + 2.12, 0, 8);
  // 문 앞 등롱 기둥(등롱 자체는 간판 묶음 인스턴스 — 실내에서 함께 숨는다).
  for (const sx of [-1, 1])
    parts[0].cyl(0.06, 0.08, 2.62, WOOD_DARK, sx * YELLOW_CRANE_SIGN.lampX, 1.31, YELLOW_CRANE_SIGN.lampZ, 7);

  const group = new THREE.Group();
  let shell = null;
  for (const f of YELLOW_CRANE_FLOORS) {
    const floorShell = meshOf(parts[f.floor - 1], mat(0xffffff, true), "shell", f.floor);
    floorShell.frustumCulled = false; // 가림 광선 검사와 온디맨드 훅이 항상 돌게 한다
    floorShell.name = `yellow-crane-exterior-${f.floor}`;
    group.add(floorShell);
    if (f.floor === 1) shell = floorShell;
    const paneGeo = new THREE.BoxGeometry(1.18, 1.42, 0.07);
    group.add(instanced(paneGeo, glowMat(0xffd9a0, 0.68), panesByFloor[f.floor - 1],
      "shell", { castShadow: false, floor: f.floor }));
  }
  const roofShell = meshOf(roofPart, mat(0xffffff, true), "shell",
    YELLOW_CRANE_FLOORS.length + 1);
  roofShell.frustumCulled = false;
  roofShell.name = "yellow-crane-roof";
  group.add(roofShell);
  return { group, shell };
}

function buildSignGroup() {
  const s = YELLOW_CRANE_SIGN;
  const group = new THREE.Group();
  group.userData.buildingSign = true;
  const backing = box(s.signW + 0.16, s.signH, 0.12, WOOD_DARK, 0, s.signCenterY, s.signBackZ, group);
  backing.castShadow = true;
  const board = signBoard(s.text, s.signW, 0.8);
  board.position.set(0, s.signCenterY, s.signPlaneZ);
  board.userData.keepWithAsset = true;
  group.add(board);
  const lb = label(s.text, "#ffd75e");
  lb.position.set(0, 4.72, s.wallFrontZ + 3.3);
  lb.scale.set(2.7, 0.68, 1);
  lb.userData.keepWithAsset = true;
  group.add(lb);
  const vboardBack = box(0.46, 1.78, 0.09, WOOD_DARK, 19.8, 2.1, 12.55, group);
  vboardBack.castShadow = true;
  const vboard = signBoard(s.text, 0.4, 1.66, true);
  vboard.position.set(19.8, 2.1, 12.62);
  vboard.userData.keepWithAsset = true;
  group.add(vboard);
  const lampGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.5, 10);
  const lamps = instanced(lampGeo, glowMat(0xf2c14e, 0.95), [
    { x: -s.lampX, y: 2.37, z: s.lampZ }, { x: s.lampX, y: 2.37, z: s.lampZ },
  ], "never", { castShadow: false });
  group.add(lamps);
  tagOccluder(group, "never");
  for (const sx of [-1, 1]) {
    const anchor = new THREE.Object3D();
    anchor.position.set(sx * s.lampX, 2.37, s.lampZ);
    group.add(anchor);
    registerLantern(anchor, 0xffa050, 1.5, 16);
  }
  return group;
}

// ---------- 층별 실내 (지연 생성) ----------
function table(p, cx, y, cz, w, d, h, color = WOOD) {
  p.box(w, 0.12, d, color, cx, y + h - 0.06, cz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    p.box(0.12, h - 0.1, 0.12, WOOD_DARK, cx + sx * (w / 2 - 0.14), y + (h - 0.1) / 2, cz + sz * (d / 2 - 0.14));
}
function shelf(p, cx, y, cz, w, d, h, alongZ = false) {
  const bw = alongZ ? d : w, bd = alongZ ? w : d;
  p.box(bw, h, bd, WOOD_DARK, cx, y + h / 2, cz);
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const yy = y + 0.45 + r * ((h - 0.7) / rows);
    const n = Math.floor((alongZ ? bd : bw) / 0.34);
    for (let i = 0; i < n; i++) {
      const off = -((alongZ ? bd : bw) / 2) + 0.24 + i * 0.34;
      const color = [0x8a4a3a, 0x3a5a6a, 0xc8b088, 0x5a6a44][(i + r) % 4];
      if (alongZ) p.box(0.1, 0.42, 0.24, color, cx + bw / 2 + 0.03, yy, cz + off);
      else p.box(0.24, 0.42, 0.1, color, cx + off, yy, cz + bd / 2 + 0.03);
    }
  }
}
function screen(p, cx, y, cz, len, alongZ = false) {
  const panels = 4, seg = len / panels;
  for (let i = 0; i < panels; i++) {
    const off = -len / 2 + seg * (i + 0.5);
    const fold = (i % 2 ? 1 : -1) * 0.16;
    if (alongZ) {
      p.box(0.09, 1.9, seg, PAPER, cx + fold, y + 0.95, cz + off, [0, fold, 0]);
      p.box(0.12, 0.12, seg, WOOD_DARK, cx + fold, y + 1.92, cz + off, [0, fold, 0]);
    } else {
      p.box(seg, 1.9, 0.09, PAPER, cx + off, y + 0.95, cz + fold, [0, fold, 0]);
      p.box(seg, 0.12, 0.12, WOOD_DARK, cx + off, y + 1.92, cz + fold, [0, fold, 0]);
    }
  }
}

function buildFloorInterior(f) {
  const p = new Part();
  // 천장 구조 부재(들보·도리·기둥머리 공포)는 실내 가구와 분리한다.
  // 이 층 천장이므로 층 표시는 f.floor+1(꼭대기층은 지붕 6)로 달아,
  // 주인공이 이 층에 있을 때 위층 외피·지붕과 함께 반투명해지고
  // 위층으로 올라가면 아래층 구조로 불투명하게 남게 한다.
  const beamPart = new Part();
  // 마루 널·융단은 실내 가구가 아니라 이 층 바닥 상판이다. 실내 분류로 두면
  // 외관 상판이 반투명해져도 마루가 불투명하게 남아 아래층 주인공을 가린다
  // (2027-01-01 4층에서 5층 바닥 제보). 층 표시 외피로 분리한다.
  const plankPart = new Part();
  const y = f.y, hw = f.coreW / 2, hd = f.coreD / 2;
  // 마루 널 + 중앙 융단. 2~5층 마루는 계단 구멍 위를 덮지 않는다.
  for (const r of yellowCraneFloorPlankRects(f)) {
    const cx = (r.minX + r.maxX) / 2;
    plankPart.box(r.maxX - r.minX, 0.05, r.maxZ - r.minZ,
      (Math.round(cx * 10) % 2) ? 0x9a7448 : 0x8a653c,
      cx, y + 0.025, (r.minZ + r.maxZ) / 2);
  }
  plankPart.box(Math.min(13, f.coreW - 8), 0.07, 6.4, f.floor % 2 ? 0x8a3a34 : 0x2e5a58, -2.5, y + 0.06, 1.2);
  plankPart.box(Math.min(12, f.coreW - 9), 0.08, 5.5, GOLD_LIGHT, -2.5, y + 0.065, 1.2);
  // 천장 들보·도리 + 실내 기둥. 들보는 계단 구멍 아래 머리 공간을 침범하지 않는다.
  // 들보·도리·기둥머리 공포는 beamPart(천장 구조)로, 기둥 몸통은 실내에 남긴다.
  for (const r of yellowCraneCeilingBeamRects(f))
    beamPart.box(r.maxX - r.minX, 0.4, r.maxZ - r.minZ, WOOD_DARK,
      (r.minX + r.maxX) / 2, r.y, (r.minZ + r.maxZ) / 2);
  beamPart.box(f.coreW - 0.6, 0.34, 0.4, TEAL_DARK, 0, y + 3.5, hd - 0.55);
  beamPart.box(f.coreW - 0.6, 0.34, 0.4, TEAL_DARK, 0, y + 3.5, -hd + 0.55);
  for (const px of [-12, -6, 0, 6]) for (const pz of [-5, 5]) {
    if (px > 7 && pz < 0) continue;
    p.cyl(0.21, 0.24, 3.7, VERMILION, px, y + 1.85, pz, 9);
    beamPart.box(0.6, 0.22, 0.6, TEAL_DARK, px, y + 3.72, pz);
  }
  // 벽 걸개(족자) — 층마다 다른 색.
  const scrollColors = [0xc8b088, 0x9ab8a8, 0xd8c8e8, 0xb8c8d8, 0xe8d8a8];
  for (const wx of [-10, -3.5, 3.5]) {
    if (Math.abs(wx) > hw - 2) continue;
    p.box(1.15, 2.15, 0.08, scrollColors[f.floor - 1], wx, y + 2.0, -hd + 0.42);
    p.box(1.3, 0.14, 0.1, WOOD_DARK, wx, y + 3.12, -hd + 0.42);
    p.box(0.5, 1.5, 0.09, TEAL, wx, y + 1.95, -hd + 0.47);
  }
  // 계단(위층으로): 디딤판 + 옆판 + 손잡이. 5층은 계단 없음.
  const flights = YELLOW_CRANE_STAIRS.filter((s) => s.floor === f.floor);
  for (const s of flights) {
    const cx = (s.minX + s.maxX) / 2, w = s.maxX - s.minX;
    const dir = Math.sign(s.z1 - s.z0);
    for (let i = 0; i < s.steps; i++) {
      const cz = s.z0 + dir * s.stepRun * (i + 0.5);
      const top = s.y0 + s.stepRise * (i + 1);
      p.box(w, 0.17, s.stepRun + 0.07, i % 2 ? 0x8a653c : 0x9a7448, cx, top - 0.085, cz);
    }
    const slope = Math.atan2(s.rise, s.run);
    const len = Math.hypot(s.run, s.rise) + 0.35;
    p.box(w - 0.15, 0.24, len, WOOD_DARK, cx, (s.y0 + s.y1) / 2 - 0.34,
      (s.z0 + s.z1) / 2, [dir > 0 ? -slope : slope, 0, 0]);
    for (const sx of [-1, 1]) {
      const rx = cx + sx * (w / 2 - 0.09);
      p.tube([[rx, s.y0 + 0.95, s.z0], [rx, s.y1 + 0.95, s.z1]], 0.055, VERMILION_DARK, { seg: 6 });
      for (let i = 0; i <= 3; i++) {
        const t = i / 3;
        p.cyl(0.04, 0.04, 0.92, WOOD_DARK, rx, s.y0 + s.rise * t + 0.46,
          s.z0 + (s.z1 - s.z0) * t, 6);
      }
    }
  }
  if (flights.length) { // 중간참 상판 + 구멍 가장자리 난간
    p.box(6.6, 0.24, 4.4, WOOD, 10.7, y + 2.2 - 0.12, -1.0);
    p.box(0.13, 0.12, 4.4, VERMILION_DARK, 7.4, y + 3.22, -1.0);
    p.box(6.6, 0.12, 0.13, VERMILION_DARK, 10.7, y + 3.22, 1.18);
    p.box(0.13, 0.12, 4.4, VERMILION_DARK, 14.0, y + 3.22, -1.0);
    for (let z = -3.05; z <= 1.05; z += 0.72) {
      p.cyl(0.04, 0.055, 0.95, VERMILION, 7.4, y + 2.68, z, 6);
      p.cyl(0.04, 0.055, 0.95, VERMILION, 14.0, y + 2.68, z, 6);
    }
  }
  if (f.floor > 1) { // 계단 구멍 가장자리 난간(충돌체와 같은 자리, 도착참 출구는 비움)
    // 서쪽 난간은 앞마당 북쪽 끝(z=-6.8)까지 이어 옆 추락 틈을 없앤다.
    p.box(0.13, 0.12, 8, VERMILION_DARK, 7.2, y + 1.02, -2.8);
    p.box(0.1, 0.09, 8, WOOD_DARK, 7.2, y + 0.18, -2.8);
    for (let z = -6.55; z <= 1.0; z += 0.8)
      p.cyl(0.04, 0.055, 0.95, VERMILION, 7.2, y + 0.5, z, 6);
    p.box(7, 0.12, 0.13, VERMILION_DARK, 10.7, y + 1.02, 1.2);
    p.box(7, 0.09, 0.1, WOOD_DARK, 10.7, y + 0.18, 1.2);
    for (let x = 7.55; x <= 14.0; x += 0.82)
      p.cyl(0.04, 0.055, 0.95, VERMILION, x, y + 0.5, 1.2, 6);
    // 5층 앞마당 북쪽 가장자리 난간(이어지는 계단이 없어 구멍으로 떨어진다).
    // 2~4층 앞마당 북쪽은 다음 층 계단 입구라 비운다.
    if (f.floor === 5) {
      p.box(3.4, 0.12, 0.13, VERMILION_DARK, 8.9, y + 1.02, -6.8);
      p.box(3.4, 0.09, 0.1, WOOD_DARK, 8.9, y + 0.18, -6.8);
      for (let x = 7.45; x <= 10.45; x += 0.73)
        p.cyl(0.04, 0.055, 0.95, VERMILION, x, y + 0.5, -6.8, 6);
    }
  }
  // 층별 가구: 충돌체 스택(FURNITURE_STACKS)과 같은 자리에 두고 주제 장식만 바꾼다.
  const [altar, backTable, westScreen, eastScreen, ...tables] = FURNITURE_STACKS;
  table(p, altar.cx, y, altar.cz, altar.w, altar.d, altar.h, WOOD_DARK);
  table(p, backTable.cx, y, backTable.cz, backTable.w, backTable.d, backTable.h);
  screen(p, westScreen.cx, y, westScreen.cz, westScreen.d, true);
  screen(p, eastScreen.cx, y, eastScreen.cz, eastScreen.d, true);
  for (const t of tables) table(p, t.cx, y, t.cz, t.w, t.d, t.h);
  if (f.floor === 1) { // 황학상 + 공양
    p.blob([-10.5, y + 2.0, -7.8], 0.75, 0.95, 0.55, GOLD_LIGHT, 10, 7);
    p.cyl(0.1, 0.42, 1.1, GOLD, -10.5, y + 1.55, -7.8, 8);
    for (const dx of [-2.4, 0, 2.4]) p.cyl(0.16, 0.2, 0.34, VERMILION, -1.5 + dx, y + 1.17, -8.1, 8);
    for (const t of tables.slice(0, 4)) p.box(1.5, 0.09, 0.62, TEAL, t.cx, y + 0.85, t.cz);
  } else if (f.floor === 2) { // 다구·서책
    for (const t of tables) {
      p.cyl(0.17, 0.2, 0.24, TEAL, t.cx - 0.6, y + t.h + 0.12, t.cz, 8);
      p.box(0.72, 0.12, 0.5, PAPER, t.cx + 0.55, y + t.h + 0.06, t.cz);
    }
    shelf(p, altar.cx, y + altar.h, altar.cz, 7.4, 1.2, 1.0, false);
  } else if (f.floor === 3) { // 서안·족자
    for (const t of tables) {
      p.box(1.5, 0.06, 0.85, PAPER, t.cx, y + t.h + 0.03, t.cz);
      p.cyl(0.09, 0.11, 0.2, WOOD_DARK, t.cx + 0.95, y + t.h + 0.1, t.cz - 0.3, 7);
    }
    shelf(p, backTable.cx, y + backTable.h, backTable.cz, 5.4, 0.95, 1.05, false);
  } else if (f.floor === 4) { // 범종·좌선 방석
    p.blob([-10.5, y + 1.95, -7.7], 0.95, 0.8, 0.95, GOLD, 11, 7);
    p.box(2.6, 0.24, 0.4, WOOD_DARK, -10.5, y + 2.85, -7.7);
    for (const t of tables.slice(0, 4)) {
      p.cyl(0.55, 0.62, 0.3, 0x8a6a44, t.cx - 0.8, y + t.h + 0.15, t.cz, 11);
      p.cyl(0.42, 0.5, 0.14, TEAL, t.cx + 0.8, y + t.h + 0.07, t.cz, 11);
    }
  } else { // 장강 지도상·백학상·망원통
    p.box(6.8, 0.07, 1.25, 0xd8c8a0, altar.cx, y + altar.h + 0.04, altar.cz);
    p.box(5.6, 0.09, 0.5, TEAL, altar.cx, y + altar.h + 0.07, altar.cz, [0, 0.22, 0]);
    p.blob([-1.5, y + 1.85, -8.1], 0.62, 0.85, 0.5, PAPER, 10, 7);
    p.cyl(0.08, 0.3, 1.0, GOLD, -1.5, y + 1.35, -8.1, 8);
    for (const sx of [-1, 1]) {
      p.cyl(0.09, 0.13, 0.95, WOOD_DARK, sx * 5.6, y + 0.48, 7.6, 7);
      p.tube([[sx * 5.6, y + 1.0, 7.35], [sx * 5.6, y + 1.28, 8.25]], 0.11, GOLD, { seg: 8 });
    }
  }
  // 계단실 서쪽 칸막이(중간참 아래): 난간 충돌체가 보이지 않는 벽이 되지 않게 한다.
  if (flights.length) {
    p.box(0.12, 2.2, 4.4, PAPER, 7.35, y + 1.1, -1.0);
    p.box(0.16, 0.16, 4.4, WOOD_DARK, 7.35, y + 2.24, -1.0);
    p.box(0.16, 2.2, 0.16, WOOD_DARK, 7.35, y + 1.1, -3.15);
    p.box(0.16, 2.2, 0.16, WOOD_DARK, 7.35, y + 1.1, 1.15);
  }

  const group = new THREE.Group();
  group.name = `yellow-crane-interior-${f.floor}`;
  // 실내 가구·계단·난간·기둥·족자·칸막이도 그 층 표시를 단 외피로 둔다.
  // "interior"로 두면 위층 바닥이 반투명해져도 위층 계단과 소품이
  // 불투명하게 남아 화면을 가로질러 계단 오르내리기가 어렵다
  // (2027-01-02 제보). 층 표시가 있으면 주인공 위층일 때만 함께 옅어지고,
  // 주인공 층과 아래층 실내·계단은 불투명하게 남는다.
  const interior = meshOf(p, mat(0xffffff, true), "shell", f.floor);
  interior.name = `yellow-crane-interior-mesh-${f.floor}`;
  group.add(interior);
  const planks = meshOf(plankPart, mat(0xffffff, true), "shell", f.floor);
  planks.name = `yellow-crane-planks-${f.floor}`;
  group.add(planks);
  const beams = meshOf(beamPart, mat(0xffffff, true), "shell", f.floor + 1);
  beams.name = `yellow-crane-beams-${f.floor}`;
  group.add(beams);
  const lanternGeo = new THREE.SphereGeometry(0.24, 10, 7);
  const lanterns = [];
  for (const lx of [-11, -5.5, 0, 5.5, 11]) {
    if (Math.abs(lx) > hw - 2.5) continue;
    lanterns.push({ x: lx, y: y + 3.05, z: 3.2, sy: 1.25 });
    // 계단실 위 등롱은 중간참 머리 공간을 침범하므로 최상층에만 둔다.
    if (!(f.floor < 5 && lx > 8)) lanterns.push({ x: lx, y: y + 3.05, z: -3.4, sy: 1.25 });
  }
  // 등롱도 그 층 실내와 같은 층 표시를 단다. 위층 등롱만 불투명하게
  // 남으면 반투명해진 위층 바닥 위에 떠 보여 시야를 어지럽힌다.
  const lanternMesh = instanced(lanternGeo, glowMat(0xffb24a, 0.9), lanterns, "shell",
    { castShadow: false, floor: f.floor });
  lanternMesh.name = `yellow-crane-lanterns-${f.floor}`;
  group.add(lanternMesh);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, y + 2.7, 0);
  group.add(anchor);
  registerLantern(anchor, 0xffb060, 1.35, 15);
  return group;
}

function registerPhysics(el) {
  const base = { ...YELLOW_CRANE, x: el.x, z: el.z, rotationY: el.rotationY || 0 };
  for (const r of YELLOW_CRANE_PLATFORMS) {
    const w = localRectToWorld(r, base);
    addPlatform(w.cx, w.cz, w.w, w.d, el.baseY + r.y);
  }
  for (const c of YELLOW_CRANE_COLLIDERS) {
    const w = localRectToWorld(c, base);
    addCollider(w.cx, w.cz, w.w, w.d, el.baseY + c.top, { bottom: el.baseY + c.bottom });
  }
  // 계단 경사로: 로컬 z축 진행이 월드 x축 진행으로 바뀐다(회전 -90도).
  for (const s of YELLOW_CRANE_STAIRS) {
    const w = localRectToWorld(s, base);
    const atMinX = worldToLocal(w.minX, w.cz, base);
    const t = (atMinX.z - s.z0) / (s.z1 - s.z0);
    const hAtMinX = s.y0 + (s.y1 - s.y0) * t;
    const hAtMaxX = s.y0 + s.y1 - hAtMinX;
    // step: 층마다 같은 자리에 쌓인 계단 경사로를 경사 판정에 넣으면 위층
    // 경사로 높이가 표면으로 잡혀 진입이 절벽으로 막히고 점프해야 한다.
    // 걷기 단차로 등록해 지면 높이에는 쓰되 경사 판정에서는 제외한다.
    addRamp(w.minX, w.maxX, w.minZ, w.maxZ, "x",
      el.baseY + hAtMinX, el.baseY + hAtMaxX, "path", { step: true });
  }
  const entry = localRectToWorld(YELLOW_CRANE_ENTRY_RAMP, base);
  const entryAtMinX = worldToLocal(entry.minX, entry.cz, base);
  const entryT = (entryAtMinX.z - YELLOW_CRANE_ENTRY_RAMP.z0) /
    (YELLOW_CRANE_ENTRY_RAMP.z1 - YELLOW_CRANE_ENTRY_RAMP.z0);
  const entryHMin = YELLOW_CRANE_ENTRY_RAMP.y0 +
    (YELLOW_CRANE_ENTRY_RAMP.y1 - YELLOW_CRANE_ENTRY_RAMP.y0) * entryT;
  addRamp(entry.minX, entry.maxX, entry.minZ, entry.maxZ, "x",
    el.baseY + entryHMin, el.baseY + YELLOW_CRANE_ENTRY_RAMP.y0 +
      YELLOW_CRANE_ENTRY_RAMP.y1 - entryHMin, "path", { step: true });
}

export function buildWuhanYellowCrane(el, loc) {
  if (!loc || loc.id !== "wuhan" || !el || el.sign !== YELLOW_CRANE.sign) return null;
  const root = new THREE.Group();
  root.name = "wuhan-yellow-crane";
  root.position.set(el.x, el.baseY || 0, el.z);
  root.rotation.y = el.rotationY || 0;
  root.userData.occluderGroup = true;
  root.userData.yellowCrane = true;
  // 가림 반투명 층 판정용 수치. 주인공 층 이하는 바닥까지 불투명하게 둔다.
  root.userData.multifloorOccluder = {
    halfW: YELLOW_CRANE.w / 2, halfD: YELLOW_CRANE.d / 2,
    firstFloorY: YELLOW_CRANE_FLOORS[0].y,
    floorRise: YELLOW_CRANE_FLOORS[1].y - YELLOW_CRANE_FLOORS[0].y,
    floorCount: YELLOW_CRANE_FLOORS.length,
  };
  M.chunkGroup.add(root);
  addBuildingAO(el.x, el.z, YELLOW_CRANE_FLOORS[0].balconyW,
    YELLOW_CRANE_FLOORS[0].balconyD, 3.9, el.baseY || 0, el.rotationY || 0);

  const { group: exteriorGroup, shell } = buildExterior();
  root.add(exteriorGroup);
  const signGroup = buildSignGroup();
  root.add(signGroup);
  registerPhysics(el);

  const interiors = new Map(); // floor -> Group (지연 생성 후 캐시)
  const ensureInterior = (floor) => {
    if (!interiors.has(floor)) {
      const g = buildFloorInterior(YELLOW_CRANE_FLOORS[floor - 1]);
      g.visible = false;
      root.add(g);
      interiors.set(floor, g);
    }
    return interiors.get(floor);
  };

  const debugBadge = typeof document !== "undefined" && typeof location !== "undefined" &&
    new URLSearchParams(location.search).get("ycDebug") === "1"
    ? (() => {
      const elBadge = document.createElement("div");
      elBadge.id = "yellow-crane-debug";
      elBadge.style.cssText = "position:fixed;left:10px;top:64px;z-index:60;" +
        "background:rgba(20,14,8,.82);color:#ffe9a8;padding:7px 10px;border-radius:9px;" +
        "font:600 13px sans-serif;pointer-events:none";
      document.body.appendChild(elBadge);
      return elBadge;
    })() : null;

  const stats = {
    hubId: "wuhan", sign: el.sign, zone: "outside", floor: null,
    activeFloors: [], createdFloors: [], visibleInteriorFloors: [],
    interiorOn: false, drawCalls: YELLOW_CRANE_DRAW_PLAN.outside, baseWorldY: null, playerLocal: null,
    drawPlan: { ...YELLOW_CRANE_DRAW_PLAN },
  };
  let lastKey = "";
  const update = () => {
    if (!S.player || !root.parent) return;
    const local = worldToLocal(S.player.pos.x, S.player.pos.z,
      { ...YELLOW_CRANE, x: el.x, z: el.z, rotationY: el.rotationY || 0 });
    const worldY = root.getWorldPosition(new THREE.Vector3()).y;
    const playerLocal = { x: local.x, y: S.player.pos.y - worldY, z: local.z };
    stats.baseWorldY = worldY;
    stats.playerLocal = playerLocal;
    const state = multifloorStateAt(playerLocal);
    const key = `${state.zone}|${state.floor}|${state.activeFloors.join(",")}`;
    if (key === lastKey) return;
    lastKey = key;
    for (const floor of state.activeFloors) ensureInterior(floor);
    for (const [floor, g] of interiors) g.visible = state.activeFloors.includes(floor);
    let drawCalls = 0;
    root.traverseVisible((o) => { if (o.isMesh || o.isSprite) drawCalls++; });
    Object.assign(stats, {
      zone: state.zone, floor: state.floor, activeFloors: [...state.activeFloors],
      createdFloors: [...interiors.keys()].sort((a, b) => a - b),
      visibleInteriorFloors: [...interiors.entries()]
        .filter(([, g]) => g.visible).map(([floor]) => floor).sort((a, b) => a - b),
      interiorOn: state.interiorOn, drawCalls,
    });
    if (typeof window !== "undefined") window.__yellowCraneStats = stats;
    if (debugBadge) {
      debugBadge.textContent = state.interiorOn
        ? `황학루 실내 ON · ${state.floor}층 · 활성 ${state.activeFloors.join("·")}층 · 드로우콜 ${drawCalls}`
        : `황학루 실내 OFF · 2~5층 내부 숨김 · 드로우콜 ${drawCalls}`;
    }
  };
  shell.onBeforeRender = update;
  if (typeof window !== "undefined") window.__yellowCraneStats = stats;
  if (debugBadge) debugBadge.textContent =
    `황학루 실내 OFF · 2~5층 내부 숨김 · 드로우콜 ${stats.drawCalls}`;

  const swap = Math.abs(Math.round(Math.sin(el.rotationY || 0))) === 1;
  const hw = (swap ? el.d : el.w) / 2, hd = (swap ? el.w : el.d) / 2;
  S.openBuildings.push({
    sign: el.sign, facility: el.facility || YELLOW_CRANE.facility,
    x: el.x, z: el.z, w: el.w, d: el.d, rotationY: el.rotationY || 0,
    baseY: el.baseY || 0, group: root, roofMeshes: [], signGroup,
    minX: el.x - hw, maxX: el.x + hw, minZ: el.z - hd, maxZ: el.z + hd,
    multifloor: true,
  });
  (S.doorZones ||= []).push(doorZoneOf(
    { x: el.x, z: el.z, w: el.w, d: el.d, rotationY: el.rotationY || 0 }));
  (M.buildingSigns ||= []).push({
    minX: el.x - hw, maxX: el.x + hw, minZ: el.z - hd, maxZ: el.z + hd,
    topY: (el.baseY || 0) + YELLOW_CRANE_FLOORS.at(-1).y + 2.6, group: signGroup,
  });
  return { group: root, stats, update };
}
