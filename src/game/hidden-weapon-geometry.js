// hidden-weapon-geometry.js — 초저폴리곤 투척 암기 12종 순수 기하 빌더 (THREE·DOM 없음).
// 단일 메시·단일 재질(정점색) 구조로 발사체당 4~24 삼각형을 엄격히 지킨다.
// 좌표 규격: 원점(0,0,0) = 중심, 비행 정면 방향 = +Z 통일.
import { norm, cross, sub, rgb } from "./geom.js";

const TAU = Math.PI * 2;

function newBuf() {
  return { pos: [], nor: [], col: [], idx: [] };
}

function addTri(b, p0, p1, p2, c0, c1 = c0, c2 = c0) {
  const n = norm(cross(sub(p1, p0), sub(p2, p0)));
  const base = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  b.nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  b.col.push(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]);
  b.idx.push(base, base + 1, base + 2);
}

// 1) 바늘형 (우모침·은침): 4각 뾰족 피라미드(4면) + 바닥 캡(2면) = 6 tri
function buildNeedle(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), tipC = rgb(spec.tipColor), tailC = rgb(spec.tailColor);
  const zTip = spec.length * 0.55;
  const zTail = -spec.length * 0.45;
  const r = spec.radius;
  const tip = [0, 0, zTip];
  const ring = [
    [r, 0, zTail],
    [0, r, zTail],
    [-r, 0, zTail],
    [0, -r, zTail],
  ];
  for (let i = 0; i < 4; i++) {
    addTri(b, ring[i], ring[(i + 1) % 4], tip, baseC, baseC, tipC);
  }
  addTri(b, ring[0], ring[2], ring[1], tailC, tailC, tailC);
  addTri(b, ring[0], ring[3], ring[2], tailC, tailC, tailC);
  return b;
}

// 2) 비도형 (비도·혈비도 재사용): 잎 모양 납작 3D 날(8 tri) + 손잡이(2 tri) + 붉은 꼬리 술(2 tri) = 12 tri
function buildKnife(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), tipC = rgb(spec.tipColor), tailC = rgb(spec.tailColor);
  const zTip = spec.length * 0.58;
  const zMid = spec.length * 0.12;
  const zGuard = -spec.length * 0.14;
  const zEnd = -spec.length * 0.34;
  const zTassel = -spec.length * 0.5;
  const w = spec.radius;
  const th = w * 0.18;

  const tip = [0, 0, zTip];
  const l = [-w, 0, zMid], r = [w, 0, zMid];
  const u = [0, th, zMid], d = [0, -th, zMid];
  const guard = [0, 0, zGuard];
  // 앞날 4 tri + 뒤날 4 tri = 8 tri
  addTri(b, u, r, tip, baseC, tipC, tipC);
  addTri(b, l, u, tip, tipC, baseC, tipC);
  addTri(b, r, d, tip, tipC, baseC, tipC);
  addTri(b, d, l, tip, baseC, tipC, tipC);
  addTri(b, r, u, guard, baseC, baseC, baseC);
  addTri(b, u, l, guard, baseC, baseC, baseC);
  addTri(b, d, r, guard, baseC, baseC, baseC);
  addTri(b, l, d, guard, baseC, baseC, baseC);
  // 손잡이 교차 판 2 tri (XY/XZ 어떤 각도에서도 시인)
  addTri(b, [0, w * 0.32, zGuard], [0, -w * 0.32, zGuard], [0, 0, zEnd], baseC);
  addTri(b, [-w * 0.32, 0, zGuard], [w * 0.32, 0, zGuard], [0, 0, zEnd], baseC);
  // 꼬리 붉은 술 2 tri (교차)
  addTri(b, [0, 0, zEnd], [w * 0.58, 0, zTassel], [-w * 0.58, 0, zTassel], tailC);
  addTri(b, [0, 0, zEnd], [0, w * 0.58, zTassel], [0, -w * 0.58, zTassel], tailC);
  return b;
}

// 3) 4각 비표 (유성표): 4날 별(XZ 평면, 위 8 tri + 아래 8 tri) = 16 tri
function buildStar4(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), tipC = rgb(spec.tipColor);
  const R = spec.radius, ri = R * 0.34, h = R * 0.1;
  const top = [0, h, 0], bot = [0, -h, 0];
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TAU;
    const rad = i % 2 === 0 ? R : ri;
    pts.push([Math.sin(ang) * rad, 0, Math.cos(ang) * rad]);
  }
  for (let i = 0; i < 8; i++) {
    const a = pts[i], c = pts[(i + 1) % 8];
    const ca = i % 2 === 0 ? tipC : baseC;
    const cc = (i + 1) % 2 === 0 ? tipC : baseC;
    addTri(b, top, c, a, baseC, cc, ca);
    addTri(b, bot, a, c, baseC, ca, cc);
  }
  return b;
}

// 4) 육각표 (엽전표): 육각 철판(위 6 + 아래 6 + 가장자리 금/은 띠 6) = 18 tri
function buildHexDisc(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), rimC = rgb(spec.tipColor);
  const R = spec.radius, h = R * 0.08;
  const top = [0, h, 0], bot = [0, -h, 0];
  const ring = Array.from({ length: 6 }, (_, i) => {
    const ang = (i / 6) * TAU;
    return [Math.sin(ang) * R, 0, Math.cos(ang) * R];
  });
  for (let i = 0; i < 6; i++) {
    const a = ring[i], c = ring[(i + 1) % 6];
    addTri(b, top, c, a, baseC, rimC, rimC);
    addTri(b, bot, a, c, baseC, rimC, rimC);
    // 바깥 띠(위쪽 테두리 대비 강조용 경사 날 6 tri)
    const am = [a[0] * 1.12, h * 0.35, a[2] * 1.12];
    const cm = [c[0] * 1.12, h * 0.35, c[2] * 1.12];
    addTri(b, a, c, [(am[0] + cm[0]) * 0.5, 0, (am[2] + cm[2]) * 0.5], rimC, rimC, rimC);
  }
  return b;
}

// 5) 매화표: 5잎 별꽃 (위 10 + 아래 10) = 20 tri
function buildPlum5(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), tipC = rgb(spec.tipColor), midC = rgb(spec.tailColor);
  const R = spec.radius, ri = R * 0.42, h = R * 0.09;
  const top = [0, h, 0], bot = [0, -h, 0];
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * TAU;
    const rad = i % 2 === 0 ? R : ri;
    pts.push([Math.sin(ang) * rad, 0, Math.cos(ang) * rad]);
  }
  for (let i = 0; i < 10; i++) {
    const a = pts[i], c = pts[(i + 1) % 10];
    const ca = i % 2 === 0 ? tipC : midC;
    const cc = (i + 1) % 2 === 0 ? tipC : midC;
    addTri(b, top, c, a, baseC, cc, ca);
    addTri(b, bot, a, c, baseC, ca, cc);
  }
  return b;
}

// 6) 건곤권 (12각 납작 링, doubleSided): 12쿼드 = 24 tri
function buildRing(spec, segs) {
  const b = newBuf();
  const innerC = rgb(spec.baseColor), outerC = rgb(spec.tipColor);
  const Ro = spec.radius, Ri = Ro * (spec.innerRatio || 0.68);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const i0 = [Math.sin(a0) * Ri, 0, Math.cos(a0) * Ri];
    const i1 = [Math.sin(a1) * Ri, 0, Math.cos(a1) * Ri];
    const o0 = [Math.sin(a0) * Ro, 0, Math.cos(a0) * Ro];
    const o1 = [Math.sin(a1) * Ro, 0, Math.cos(a1) * Ro];
    addTri(b, i0, o0, o1, innerC, outerC, outerC);
    addTri(b, i0, o1, i1, innerC, outerC, innerC);
  }
  return b;
}

// 7) 독능(마름쇠): 4방향 뾰족한 정사면체 스파이크×4 = 12 tri
function buildCaltrop(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), tipC = rgb(spec.tipColor);
  const R = spec.radius;
  const r = R * 0.28;
  // 정사면체 꼭짓점 4개 (+Z 방향 1개 선두 통일)
  const dirs = [
    [0, 0, 1],
    [0, 0.9428, -0.3333],
    [0.8165, -0.4714, -0.3333],
    [-0.8165, -0.4714, -0.3333],
  ];
  const makeBase = (d) => {
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(d, ref));
    const v = norm(cross(d, u));
    const c = [d[0] * r * 0.4, d[1] * r * 0.4, d[2] * r * 0.4];
    return [0, 1, 2].map((k) => {
      const a = (k / 3) * TAU;
      return [
        c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
        c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
        c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r,
      ];
    });
  };
  for (const d of dirs) {
    const tip = [d[0] * R, d[1] * R, d[2] * R];
    const ring = makeBase(d);
    for (let i = 0; i < 3; i++) {
      addTri(b, ring[i], ring[(i + 1) % 3], tip, baseC, baseC, tipC);
    }
  }
  return b;
}

// 8) 비황석: 각진 로우폴리 비대칭 8면체 = 8 tri
function buildStone(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), hiC = rgb(spec.tipColor), loC = rgb(spec.tailColor);
  const R = spec.radius;
  const v = [
    [0, 0, R * 1.15],
    [0, 0, -R * 0.95],
    [R * 1.02, R * 0.14, 0],
    [-R * 0.88, R * 0.08, 0],
    [R * 0.1, R * 0.86, 0.01],
    [-R * 0.12, -R * 0.78, -0.01],
  ];
  const faces = [
    [0, 4, 2], [0, 3, 4], [0, 5, 3], [0, 2, 5],
    [1, 2, 4], [1, 4, 3], [1, 3, 5], [1, 5, 2],
  ];
  for (let i = 0; i < faces.length; i++) {
    const [a, c, d] = faces[i];
    const col = i < 4 ? hiC : i % 2 === 0 ? baseC : loC;
    addTri(b, v[a], v[c], v[d], col);
  }
  return b;
}

// 9) 철연자: 8각 쌍각뿔 구체 = 16 tri
function buildOrb(spec) {
  const b = newBuf();
  const baseC = rgb(spec.baseColor), hiC = rgb(spec.tipColor), loC = rgb(spec.tailColor);
  const R = spec.radius;
  const top = [0, R, 0], bot = [0, -R, 0];
  const eq = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * TAU;
    return [Math.sin(a) * R, 0, Math.cos(a) * R];
  });
  for (let i = 0; i < 8; i++) {
    const a = eq[i], c = eq[(i + 1) % 8];
    addTri(b, top, c, a, hiC, baseC, baseC);
    addTri(b, bot, a, c, loC, baseC, baseC);
  }
  return b;
}

export function buildHiddenWeaponGeometry(spec) {
  let buf;
  switch (spec.geometry) {
    case "needle": buf = buildNeedle(spec); break;
    case "knife": buf = buildKnife(spec); break;
    case "star4": buf = buildStar4(spec); break;
    case "hex_disc": buf = buildHexDisc(spec); break;
    case "plum5": buf = buildPlum5(spec); break;
    case "ring12": buf = buildRing(spec, 12); break;
    case "coin8": buf = buildRing(spec, 8); break;
    case "caltrop": buf = buildCaltrop(spec); break;
    case "stone": buf = buildStone(spec); break;
    case "orb": buf = buildOrb(spec); break;
    default: buf = buildNeedle(spec);
  }
  return {
    pos: buf.pos,
    nor: buf.nor,
    col: buf.col,
    idx: buf.idx,
    triangles: buf.idx.length / 3,
  };
}
