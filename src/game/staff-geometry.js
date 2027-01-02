// staff-geometry.js — 봉(棍) 20종 순수 절차 메시 빌더 (THREE·DOM 없음).
// SwordParts·swordSlotMaterial을 재사용해 검·도와 동일한 인터페이스를 유지한다.
// 좌표 규격: 기존 WEAPONS.staff와 동일 — 원점(0,0,0) = 손 그립 중심, 봉 축 = Z(z0 < 0 < z1), back: true.
import { mix } from "./geom.js";
import { SwordParts, swordSlotMaterial } from "./weapon-parts.js";

const PI = Math.PI, TAU = PI * 2;
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

function radiusAt(spec, t) {
  const base = spec.radius;
  switch (spec.profile) {
    case "club":
      return base * (0.94 + Math.abs(t - 0.5) * 0.42);
    case "hourglass":
      return base * (0.86 + Math.pow(Math.abs(t - 0.5) * 2, 1.4) * 0.88);
    case "bamboo": {
      if (!spec.nodes) return base;
      const p = (t * spec.nodes) % 1;
      const bump = Math.exp(-Math.pow((p - 0.5) / 0.075, 2)) * 0.22;
      return base * (0.95 + bump);
    }
    case "knotted":
      return base * (0.95 + Math.sin(t * 19) * 0.08 + Math.cos(t * 7) * 0.05);
    case "heavy":
      return base * (1.0 + Math.sin(t * PI) * 0.06);
    default:
      return base;
  }
}

function buildPole(b, spec, z0, z1) {
  const len = z1 - z0;
  const segs = spec.fluted ? 16 : spec.profile === "bamboo" ? 18 : 16;
  const steps = spec.profile === "bamboo" ? 36 : spec.profile === "knotted" ? 28 : 20;

  // 몸통 (cane_hook 철장은 상단 z1 쪽이 살짝 굽어 지팡이 형태를 이룬다)
  const path = range(steps, (t) => {
    const z = mix(z0, z1, t);
    if (spec.capStyle === "cane_hook" && t > 0.86) {
      const k = (t - 0.86) / 0.14;
      const ang = k * PI * 0.82;
      const rHook = 0.075;
      return [0, rHook * (1 - Math.cos(ang)), z1 - 0.09 + rHook * Math.sin(ang)];
    }
    return [0, 0, z];
  });

  const wave = spec.fluted
    ? (ang, k) => (Math.abs(k - 0.5) > 0.24 ? 1 + 0.12 * Math.cos(ang * 8) : 1)
    : spec.profile === "knotted"
      ? (ang, k) => 1 + 0.06 * Math.sin(ang * 5 + k * 14)
      : null;

  b.tube("blade", path, (t) => radiusAt(spec, t), { seg: segs, wave });

  // 혼철곤: 밝은 강철 나선형 띠 2줄
  if (spec.twist) {
    for (const phase of [0, PI]) {
      b.tube("accent", range(42, (t) => {
        const z = mix(z0 + 0.08, z1 - 0.08, t);
        const ang = t * TAU * 5 + phase;
        const r = spec.radius * 1.04;
        return [Math.cos(ang) * r, Math.sin(ang) * r, z];
      }), () => 0.0038, { seg: 6, caps: false });
    }
  }

  // 용린곤: 어두운 청동 비늘 요철 띠
  if (spec.scales) {
    for (let i = 0; i < 18; i++) {
      const u = 0.08 + i * 0.049;
      if (Math.abs(u - 0.39) < 0.08) continue;
      const z = mix(z0, z1, u);
      const r = radiusAt(spec, u);
      b.tube("accent", [
        [0, 0, z - 0.014],
        [0, 0, z],
        [0, 0, z + 0.014],
      ], (t) => r * (t === 0.5 ? 1.17 : 1.04), {
        seg: 12,
        wave: (ang) => 1 + 0.08 * Math.cos(ang * 6 + i * 0.5),
      });
    }
  }

  // 오동곤 / 금고곤 / 오금곤: 금속 마디 링
  if (spec.ringCount > 0) {
    const positions = spec.ringCount === 2
      ? [0.16, 0.84]
      : spec.ringCount === 3
        ? [0.12, 0.5, 0.88]
        : [0.18, 0.38, 0.62, 0.82];
    for (const u of positions) {
      const z = mix(z0, z1, u);
      const r = radiusAt(spec, u) * 1.18;
      b.tube("guard", [[0, 0, z - 0.02], [0, 0, z + 0.02]], () => r, { seg: 16 });
    }
  }

  // 양 끝 캡 장식
  const ends = spec.capStyle === "cane_hook" ? [[z0, -1]] : [[z0, -1], [z1, 1]];
  for (const [ze, dir] of ends) {
    const rEnd = radiusAt(spec, dir < 0 ? 0 : 1);
    switch (spec.capStyle) {
      case "brass":
        b.tube("guard", [[0, 0, ze - dir * 0.008], [0, 0, ze + dir * 0.075]], () => rEnd * 1.14, { seg: 16 });
        break;
      case "oct":
      case "silver_oct":
        b.tube("guard", [[0, 0, ze - dir * 0.012], [0, 0, ze + dir * 0.09]], (t) => rEnd * (t < 0.5 ? 1.24 : 1.18), { seg: 8 });
        b.tube("accent", [[0, 0, ze + dir * 0.075], [0, 0, ze + dir * 0.102]], () => rEnd * 1.28, { seg: 8 });
        break;
      case "gold_hoop":
        b.tube("guard", [[0, 0, ze - dir * 0.01], [0, 0, ze + dir * 0.15]], () => rEnd * 1.22, { seg: 18 });
        b.tube("accent", [[0, 0, ze + dir * 0.125], [0, 0, ze + dir * 0.155]], () => rEnd * 1.32, { seg: 18 });
        break;
      case "gold_ball":
        b.tube("guard", [[0, 0, ze - dir * 0.01], [0, 0, ze + dir * 0.06]], () => rEnd * 1.15, { seg: 16 });
        b.ellipsoid("guard", [0, 0, ze - dir * 0.018], [rEnd * 1.55, rEnd * 1.55, rEnd * 1.55], { seg: 14, rings: 8 });
        break;
      case "crescent":
        b.tube("guard", [[0, 0, ze - dir * 0.008], [0, 0, ze + dir * 0.065]], () => rEnd * 1.18, { seg: 14 });
        b.tube("guard", range(14, (t) => {
          const ang = (t - 0.5) * PI * 1.15;
          return [0, Math.sin(ang) * 0.095, ze - dir * (0.04 + (1 - Math.cos(ang)) * 0.065)];
        }), (t) => [0.006, 0.016 * (1 - Math.abs(t - 0.5) * 1.65) + 0.003], { seg: 8 });
        break;
      case "cane_hook":
        b.tube("guard", [[0, 0, ze - 0.01], [0, 0, ze + 0.075]], () => rEnd * 1.16, { seg: 14 });
        break;
      default:
        break;
    }
  }

  // 철장: 상단 굽은 부분에 매달린 작은 쇠고리 6개
  if (spec.caneRings > 0) {
    for (let i = 0; i < spec.caneRings; i++) {
      const k = 0.25 + (i / (spec.caneRings - 1)) * 0.7;
      const ang = k * PI * 0.82;
      const rHook = 0.075;
      const cy = rHook * (1 - Math.cos(ang));
      const cz = z1 - 0.09 + rHook * Math.sin(ang);
      const rRing = 0.019;
      b.tube("accent", range(12, (t) => [
        Math.sin(t * TAU) * 0.004,
        cy - rRing - 0.012 + Math.cos(t * TAU) * rRing,
        cz + Math.sin(t * TAU) * rRing,
      ]), () => 0.0032, { seg: 6, caps: false, up: [1, 0, 0] });
    }
  }

  // 중앙 그립 / 매듭 / 염주 장식
  const gCenter = 0; // 손 그립 위치
  const rGrip = radiusAt(spec, (gCenter - z0) / len);
  if (spec.gripStyle === "hemp" || spec.gripStyle === "cord") {
    for (let i = 0; i < 12; i++) {
      const z = gCenter - 0.14 + i * 0.025;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * (rGrip + 0.002), Math.sin(t * TAU) * (rGrip + 0.002), z + Math.sin(t * TAU) * 0.004]),
        () => 0.0036, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.gripStyle === "leather" || spec.gripStyle === "rivet_leather") {
    b.tube("wrap", [[0, 0, gCenter - 0.16], [0, 0, gCenter + 0.16]], () => rGrip + 0.0028, { seg: 16 });
    b.tube("accent", [[0, 0, gCenter - 0.165], [0, 0, gCenter - 0.145]], () => rGrip + 0.005, { seg: 16 });
    b.tube("accent", [[0, 0, gCenter + 0.145], [0, 0, gCenter + 0.165]], () => rGrip + 0.005, { seg: 16 });
    if (spec.gripStyle === "rivet_leather") {
      for (let i = 0; i < 5; i++) {
        const z = gCenter - 0.1 + i * 0.05;
        for (const a of [0, PI / 2, PI, PI * 1.5]) {
          b.ellipsoid("accent", [Math.cos(a) * (rGrip + 0.004), Math.sin(a) * (rGrip + 0.004), z], [0.004, 0.004, 0.004], { seg: 6, rings: 4 });
        }
      }
    }
  } else if (spec.gripStyle === "goldwrap") {
    for (let i = 0; i < 18; i++) {
      const z = gCenter - 0.15 + i * 0.0175;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * (rGrip + 0.0018), Math.sin(t * TAU) * (rGrip + 0.0018), z]),
        () => 0.0026, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.gripStyle === "knot") {
    for (let i = 0; i < 11; i++) {
      const z = gCenter - 0.13 + i * 0.025;
      const sign = i % 2 ? 1 : -1;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * (rGrip + 0.0025), Math.sin(t * TAU) * (rGrip + 0.0025), z + sign * Math.sin(t * TAU) * 0.006]),
        () => 0.0038, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.gripStyle === "beads") {
    b.tube("wrap", [[0, 0, gCenter - 0.12], [0, 0, gCenter + 0.12]], () => rGrip + 0.003, { seg: 14 });
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * TAU;
      b.ellipsoid("accent", [Math.cos(ang) * (rGrip + 0.012), Math.sin(ang) * (rGrip + 0.012), gCenter + 0.135],
        [0.011, 0.011, 0.011], { seg: 8, rings: 5 });
    }
  }

  // 끝단 술(Tassel)
  if (spec.tassel) {
    const tLen = spec.tassel.length || 0.14;
    b.tube("tassel", [[0, 0, z0], [0, -0.028, z0 - 0.015], [0, -0.056, z0 - 0.022]], () => 0.0035, { seg: 6 });
    b.ellipsoid("accent", [0, -0.062, z0 - 0.022], [0.0085, 0.0085, 0.0085], { seg: 10, rings: 6 });
    b.tube("tassel", [
      [0, -0.07, z0 - 0.022],
      [0, -0.07 - tLen * 0.5, z0 - 0.025],
      [0, -0.07 - tLen, z0 - 0.028],
    ], (t) => 0.006 + t * 0.012, { seg: 12, wave: (ang) => 1 + 0.2 * Math.sin(ang * 7) });
  }
}

export function buildStaffGeometry(spec) {
  const hand = new SwordParts();
  buildPole(hand, spec, spec.z0, spec.z1);

  const stowed = new SwordParts();
  buildPole(stowed, spec, spec.z0 - 0.08, spec.z1 - 0.08);

  const sheathed = new SwordParts(); // 봉은 등에 수납하므로 빈 그룹

  return { hand, stowed, sheathed, totalLength: spec.totalLength };
}

export { swordSlotMaterial as staffSlotMaterial };
