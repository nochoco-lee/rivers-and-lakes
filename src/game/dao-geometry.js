// dao-geometry.js — 도(刀) 24종 순수 절차 메시 빌더 (THREE·DOM 없음).
// SwordParts·swordSlotMaterial을 재사용해 검과 동일한 인터페이스를 유지한다.
// 좌표 규격: 원점(0,0,0) = 손잡이 중심, 칼날 방향 = +Z,
// 외날(칼날) = +Y(볼록), 칼등(배/고리) = -Y(오목, center(t) = -curve * t * t), 두께 = ±X.
import { mix, mixV, rgb } from "./geom.js";
import { SwordParts, swordSlotMaterial } from "./weapon-parts.js";
import { DAO_HILT_START_Z, DAO_HILT_END_Z, DAO_GUARD_END_Z, DAO_POMMEL_END_Z } from "./dao-catalog.js";

const PI = Math.PI, TAU = PI * 2;
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

function curveAt(spec, t) {
  switch (spec.curveProfile) {
    case "yanling":
      return t < 0.45 ? -spec.curve * 0.12 * t : -spec.curve * (0.054 + ((t - 0.45) / 0.55) ** 2.1 * 0.946);
    case "scimitar":
      return -spec.curve * Math.pow(t, 1.75);
    case "crescent":
      return -spec.curve * Math.pow(t, 1.6);
    case "gentle":
      return -spec.curve * t * t;
    default:
      return -spec.curve * Math.pow(t, 1.85);
  }
}

function widthAt(spec, t) {
  const flare = spec.flare ? Math.sin(Math.min(1, t / 0.88) * PI * 0.72) * spec.flare : 0;
  const baseTaper = spec.bladeStyle === "heavy" ? 1 + t * 0.08 : spec.bladeStyle === "slender" ? 1 - t * 0.18 : 1 - t * 0.08;
  const tipStart = spec.curveProfile === "flare" ? 0.86 : 0.8;
  const tip = t > tipStart ? Math.sqrt(Math.max(0, 1 - ((t - tipStart) / (1 - tipStart)) ** 2)) : 1;
  return spec.half * (baseTaper + flare) * tip + 0.0005;
}

// ---------- 도 코등이(Guard) ----------
function addDaoGuard(b, spec, z0) {
  const zG = z0 + DAO_HILT_END_Z; // 0.05
  const s = spec.guardScale || 1;
  const at = (z) => [0, 0, zG + z];
  const g = "guard", a = "accent";

  switch (spec.guardStyle) {
    case "minimal":
      b.tube(g, [at(0), at(0.012), at(0.026)], (t) => [0.018 * s, mix(0.038, 0.032, t) * s], { seg: 12 });
      break;
    case "short_brass":
      b.tube(g, [at(0), at(0.011), at(0.028)], (t) => [[0.02, 0.036], [0.022, 0.054 * s], [0.013, 0.032]][Math.round(t * 2)], { seg: 14 });
      break;
    case "ring_rough":
      b.tube(g, [at(-0.002), at(0.014), at(0.03)], (t) => [0.023 * s, mix(0.058, 0.052, t) * s], { seg: 10 });
      b.tube(a, range(12, (t) => [Math.cos(t * TAU) * 0.021 * s, Math.sin(t * TAU) * 0.048 * s, zG + 0.004]), () => 0.0045, { seg: 6, caps: false, up: [0, 0, 1] });
      break;
    case "dragon_scale":
      b.tube(g, [at(0.002), at(0.014), at(0.026)], () => [0.023 * s, 0.058 * s], { seg: 18, wave: (ang) => 1 + 0.08 * Math.sin(ang * 8) });
      b.ellipsoid(a, [0.023, 0, zG + 0.014], [0.007, 0.015, 0.013], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.023, 0, zG + 0.014], [0.007, 0.015, 0.013], { seg: 10, rings: 6 });
      break;
    case "fang":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.036], [0.022, 0.056 * s], [0.014, 0.032]][Math.round(t * 2)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(a, [
          [0, dir * 0.038, zG + 0.012],
          [0, dir * 0.058 * s, zG + 0.042],
          [0, dir * 0.05 * s, zG + 0.072],
        ], (t) => [0.009 * (1 - t * 0.78), 0.01 * (1 - t * 0.78)], { seg: 8 });
      }
      break;
    case "scimitar_cross":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.034], [0.02, 0.068 * s], [0.013, 0.032]][Math.round(t * 2)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.03, zG + 0.014],
          [0, dir * 0.068 * s, zG + 0.034],
          [0, dir * 0.08 * s, zG + 0.014],
        ], (t) => [0.009 * (1 - t * 0.35), 0.01 * (1 - t * 0.35)], { seg: 8 });
      }
      b.ellipsoid(a, [0.021, 0, zG + 0.014], [0.007, 0.012, 0.012], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.021, 0, zG + 0.014], [0.007, 0.012, 0.012], { seg: 10, rings: 6 });
      break;
    case "angular_bronze":
      b.tube(g, [at(0), at(0.014), at(0.028)], (t) => [[0.02, 0.038], [0.022, 0.064 * s], [0.014, 0.034]][Math.round(t * 2)], { seg: 6 });
      b.tube(a, [at(0.004), at(0.024)], () => [0.024, 0.036], { seg: 6 });
      break;
    case "bronze_heavy":
      b.tube(g, [at(-0.002), at(0.014), at(0.032)], (t) => [0.025 * s, mix(0.062, 0.056, t) * s], { seg: 12 });
      b.ellipsoid(a, [0.024 * s, 0, zG + 0.015], [0.006, 0.014, 0.014], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.024 * s, 0, zG + 0.015], [0.006, 0.014, 0.014], { seg: 10, rings: 6 });
      break;
    case "heavy_gold":
      b.tube(g, [at(-0.002), at(0.014), at(0.032), at(0.04)], (t) => {
        const w = [0.038, 0.076 * s, 0.07 * s, 0.044][Math.min(3, Math.round(t * 3))];
        return [0.026 * s, w];
      }, { seg: 12 });
      b.ellipsoid(a, [0.026 * s, 0, zG + 0.018], [0.008, 0.018, 0.015], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.026 * s, 0, zG + 0.018], [0.008, 0.018, 0.015], { seg: 10, rings: 6 });
      break;
    case "plum":
      b.tube(g, [at(0), at(0.014), at(0.026)], (t) => [0.019, mix(0.036, 0.03, t)], { seg: 14 });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * TAU;
        b.ellipsoid(g, [Math.cos(ang) * 0.025, Math.sin(ang) * 0.042, zG + 0.013], [0.012, 0.02, 0.009], { seg: 10, rings: 6 });
      }
      b.ellipsoid(a, [0.021, 0, zG + 0.014], [0.006, 0.009, 0.009], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.021, 0, zG + 0.014], [0.006, 0.009, 0.009], { seg: 10, rings: 6 });
      break;
    case "thorn":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.038], [0.022, 0.06 * s], [0.014, 0.034]][Math.round(t * 2)], { seg: 12 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.028, zG + 0.016],
          [0, dir * 0.062 * s, zG + 0.048],
          [0, dir * 0.072 * s, zG + 0.09],
        ], (t) => [0.011 * (1 - t * 0.8), 0.013 * (1 - t * 0.8)], { seg: 8 });
        b.tube(a, [
          [0, dir * 0.044 * s, zG + 0.008],
          [0, dir * 0.068 * s, zG - 0.018],
        ], (t) => [0.007 * (1 - t * 0.7), 0.009 * (1 - t * 0.7)], { seg: 6 });
      }
      break;
    case "wing":
      b.tube(g, [at(0), at(0.014), at(0.03)], (t) => [[0.022, 0.042], [0.023, 0.072 * s], [0.015, 0.038]][Math.round(t * 2)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.032 * s, zG + 0.016],
          [0, dir * 0.078 * s, zG + 0.038],
          [0, dir * 0.114 * s, zG + 0.072],
        ], (t) => [0.01 * (1 - t * 0.65), 0.017 * (1 - t * 0.65)], { seg: 8 });
        b.tube(a, [
          [0, dir * 0.046 * s, zG + 0.008],
          [0, dir * 0.088 * s, zG + 0.02],
          [0, dir * 0.106 * s, zG + 0.004],
        ], (t) => [0.008 * (1 - t * 0.6), 0.011 * (1 - t * 0.65)], { seg: 6 });
      }
      break;
    case "lotus_cloud":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [0.02, mix(0.038, 0.032, t)], { seg: 16 });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU;
        b.ellipsoid(g, [Math.cos(ang) * 0.022, Math.sin(ang) * 0.046, zG + 0.016], [0.01, 0.018, 0.01], { seg: 8, rings: 5 });
      }
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.04, zG + 0.014],
          [0, dir * 0.072 * s, zG + 0.022],
          [0, dir * 0.084 * s, zG + 0.042],
        ], (t) => [0.01 * (1 - t * 0.3), 0.01 * (1 - t * 0.35)], { seg: 8 });
      }
      b.ellipsoid(a, [0.022, 0, zG + 0.015], [0.007, 0.013, 0.012], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.022, 0, zG + 0.015], [0.007, 0.013, 0.012], { seg: 10, rings: 6 });
      break;
    default: // round
      b.tube(g, [at(0.003), at(0.014), at(0.025)], () => [0.022 * s, 0.056 * s], { seg: 20 });
      b.tube(a, [at(0.001), at(0.027)], () => [0.015, 0.032], { seg: 14 });
  }
}

// ---------- 손잡이(Hilt) · 자루머리(Pommel) · 술(Tassel) ----------
function addDaoHilt(b, spec, z0) {
  const at = (z) => [0, 0, z0 + z];
  b.tube("hilt", [at(DAO_HILT_START_Z), at((DAO_HILT_START_Z + DAO_HILT_END_Z) / 2), at(DAO_HILT_END_Z)],
    () => [0.0148, 0.0195], { seg: 16, up: [1, 0, 0] });

  if (spec.hiltStyle === "hemp" || spec.hiltStyle === "rough_rope") {
    const count = spec.hiltStyle === "hemp" ? 9 : 11;
    for (let i = 0; i < count; i++) {
      const z = -0.08 + i * (0.125 / count);
      b.tube("wrap", range(12, (t) => [Math.cos(t * TAU) * 0.016, Math.sin(t * TAU) * 0.0208, z0 + z + Math.sin(t * TAU) * 0.004]),
        () => 0.0035, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "fur") {
    b.tube("wrap", [at(0.022), at(0.036), at(0.05)], (t) => [0.024 + Math.sin(t * PI) * 0.006, 0.029 + Math.sin(t * PI) * 0.007],
      { seg: 14, wave: (ang) => 1 + 0.14 * Math.sin(ang * 9) });
    for (let i = 0; i < 8; i++) {
      const z = -0.08 + i * 0.013;
      b.tube("wrap", range(12, (t) => [Math.cos(t * TAU) * 0.0156, Math.sin(t * TAU) * 0.02, z0 + z]),
        () => 0.0024, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "turquoise") {
    for (const z of [-0.055, -0.02, 0.015]) {
      b.ellipsoid("accent", [0.015, 0, z0 + z], [0.004, 0.0065, 0.007], { seg: 8, rings: 5 });
      b.ellipsoid("accent", [-0.015, 0, z0 + z], [0.004, 0.0065, 0.007], { seg: 8, rings: 5 });
    }
    b.tube("wrap", [at(-0.085), at(-0.076)], () => [0.0165, 0.0215], { seg: 12 });
    b.tube("wrap", [at(0.038), at(0.048)], () => [0.0165, 0.0215], { seg: 12 });
  } else if (spec.hiltStyle === "lacquer") {
    b.tube("wrap", [at(-0.086), at(-0.074)], () => [0.016, 0.021], { seg: 14 });
    b.tube("wrap", [at(0.036), at(0.048)], () => [0.016, 0.021], { seg: 14 });
  } else if (spec.hiltStyle === "goldwrap") {
    for (let i = 0; i < 16; i++) {
      const z = -0.084 + i * 0.0082;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.0158, Math.sin(t * TAU) * 0.0202, z0 + z + Math.sin(t * TAU) * 0.002]),
        () => 0.002, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "knot") {
    for (let i = 0; i < 9; i++) {
      const z = -0.078 + i * 0.0148;
      const sign = i % 2 ? 1 : -1;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.016, Math.sin(t * TAU) * 0.0208, z0 + z + sign * Math.sin(t * TAU) * 0.005]),
        () => 0.003, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "cord") {
    for (let i = 0; i < 11; i++) {
      const z = -0.08 + i * 0.0122;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.0156, Math.sin(t * TAU) * 0.0202, z0 + z + Math.sin(t * TAU) * 0.004]),
        () => 0.0026, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else { // leather
    for (let i = 0; i < 5; i++) {
      const z = -0.072 + i * 0.025;
      b.tube("wrap", range(12, (t) => [Math.cos(t * TAU) * 0.0154, Math.sin(t * TAU) * 0.02, z0 + z]),
        () => 0.002, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  }

  // 자루머리(Pommel)
  if (spec.pommelStyle === "ring") {
    b.tube("pommel", [at(-0.092), at(-0.104)], () => [0.018, 0.023], { seg: 14 });
    b.tube("pommel", range(16, (t) => [0, Math.cos(t * TAU) * 0.02, z0 - 0.118 + Math.sin(t * TAU) * 0.014]),
      () => 0.0045, { seg: 8, caps: false, up: [1, 0, 0] });
  } else if (spec.pommelStyle === "flat") {
    b.tube("pommel", [at(-0.092), at(-0.116), at(DAO_POMMEL_END_Z)], (t) => [mix(0.017, 0.013, t), mix(0.022, 0.017, t)], { seg: 12 });
  } else if (spec.pommelStyle === "heavy") {
    b.tube("pommel", [at(-0.092), at(-0.11), at(DAO_POMMEL_END_Z)], (t) => [mix(0.02, 0.028, Math.sin(t * PI)), mix(0.024, 0.034, Math.sin(t * PI))], { seg: 14 });
  } else if (spec.pommelStyle === "pointed") {
    b.tube("pommel", [at(-0.092), at(-0.108), at(DAO_POMMEL_END_Z)], (t) => mix(0.024, 0.003, t * t), { seg: 12 });
  } else if (spec.pommelStyle === "jade") {
    b.ellipsoid("pommel", [0, 0, z0 - 0.112], [0.022, 0.024, 0.02], { seg: 14, rings: 8 });
  } else if (spec.pommelStyle === "blossom") {
    b.tube("pommel", [at(-0.092), at(-0.114), at(DAO_POMMEL_END_Z)], (t) => 0.017 + Math.sin(t * PI) * 0.01, { seg: 10, wave: (ang) => 1 + 0.15 * Math.cos(ang * 5) });
  } else {
    b.tube("pommel", [at(-0.092), at(-0.105), at(-0.122), at(DAO_POMMEL_END_Z)], (t) => [0.017, 0.025, 0.022, 0.007][Math.min(3, Math.round(t * 3))], { seg: 16 });
  }

  addDaoGuard(b, spec, z0);

  if (spec.tassel) {
    const tLen = spec.tassel.length || 0.12;
    b.tube("tassel", [at(-0.128), [0, -0.032, z0 - 0.148], [0, -0.072, z0 - 0.156]], () => 0.003, { seg: 6 });
    b.ellipsoid("accent", [0, -0.078, z0 - 0.156], [0.0075, 0.0075, 0.0075], { seg: 10, rings: 6 });
    b.tube("tassel", [
      [0, -0.084, z0 - 0.156],
      [0, -0.084 - tLen * 0.5, z0 - 0.16],
      [0, -0.084 - tLen, z0 - 0.164],
    ], (t) => 0.0055 + t * 0.0115, { seg: 12, wave: (ang) => 1 + 0.2 * Math.sin(ang * 7) });
  }
}

// ---------- 외날 곡도 칼날 + 고리(3/9환) + 금배/발광/상감 ----------
function daoBladeColorFn(spec) {
  const hasTip = !!spec.tipTint;
  const hasEdge = !!spec.edgeTint;
  const hasOx = !!spec.oxidation;
  const hasRust = !!spec.rust;
  const hasDam = !!spec.damascus;
  if (!hasTip && !hasEdge && !hasOx && !hasRust && !hasDam) return null;
  const baseLin = rgb(spec.bladeMat.color);
  const tipLin = hasTip ? rgb(spec.tipTint.color) : baseLin;
  const edgeLin = hasEdge ? rgb(spec.edgeTint.color) : baseLin;
  const rustLin = rgb(0x7c3422);
  const oxLin = rgb(0x3a7a68);
  return (p) => {
    const t = Math.max(0, Math.min(1, (p[2] - DAO_GUARD_END_Z) / spec.bladeLen));
    const cy = curveAt(spec, t);
    const localY = p[1] - cy;
    let c = [1, 1, 1];
    if (hasDam) {
      const ripple = 0.86 + 0.14 * Math.sin(t * 58 + localY * 220);
      c = [c[0] * ripple, c[1] * ripple, c[2] * ripple];
    }
    if (hasRust) {
      const patch = Math.max(0, Math.sin(t * 24 + localY * 120) * Math.cos(t * 9 - localY * 60));
      const ratio = rustLin.map((v, i) => Math.min(1.3, v / Math.max(0.05, baseLin[i])));
      c = mixV(c, ratio, Math.min(0.68, patch * 0.85));
    }
    if (hasOx && t < 0.72) {
      const wave = 0.5 + 0.5 * Math.sin(t * 25 + localY * 150) * Math.cos(t * 13);
      const mask = (1 - t / 0.72) * (wave > 0.5 ? (wave - 0.5) * 1.4 : 0);
      const ratio = oxLin.map((v, i) => Math.min(1.2, v / Math.max(0.05, baseLin[i])));
      c = mixV(c, ratio, Math.min(0.65, mask));
    }
    if (hasEdge && localY > 0.008) {
      const k = Math.min(1, (localY - 0.008) / 0.022) * (spec.edgeTint.strength ?? 0.55);
      const ratio = edgeLin.map((v, i) => Math.min(1.4, v / Math.max(0.05, baseLin[i])));
      c = mixV(c, ratio, k);
    }
    if (hasTip && t > spec.tipTint.start) {
      const k = ((t - spec.tipTint.start) / (1 - spec.tipTint.start)) * (spec.tipTint.strength ?? 0.85);
      const ratio = tipLin.map((v, i) => Math.min(1.6, v / Math.max(0.04, baseLin[i])));
      c = mixV(c, ratio, Math.min(1, k));
    }
    return c;
  };
}

function addDaoBlade(b, spec) {
  const n = spec.serrated ? 38 : 28;
  // 외날 단면: +Y = 날카로운 칼날(볼록), -Y = 두툼한 칼등(오목)
  const rows = range(n, (t) => {
    const z = DAO_GUARD_END_Z + t * spec.bladeLen;
    const cy = curveAt(spec, t);
    const w = widthAt(spec, t);
    const teeth = spec.serrated && t > 0.08 && t < 0.86 ? (Math.sin(t * 28 * PI) > 0 ? 0.0038 : -0.0014) : 0;
    const th = spec.thickness * (1 - t * 0.34) * (t > 0.86 ? Math.max(0.18, 1 - (t - 0.86) / 0.14) : 1) + 0.0003;
    const edgeY = cy + w + teeth;
    const spineY = cy - w * 0.82;
    const midY = cy - w * 0.15;
    return [
      [0, edgeY, z],
      [th * 0.45, mix(edgeY, midY, 0.42), z],
      [th * 0.92, midY, z],
      [th, spineY + 0.002, z],
      [0, spineY, z],
      [-th, spineY + 0.002, z],
      [-th * 0.92, midY, z],
      [-th * 0.45, mix(edgeY, midY, 0.42), z],
      [0, edgeY, z],
    ];
  });
  b.grid("blade", rows, {
    color: daoBladeColorFn(spec),
    ref: (m) => [0, curveAt(spec, Math.max(0, Math.min(1, (m[2] - DAO_GUARD_END_Z) / spec.bladeLen))), m[2]],
  });

  // 금배도: 칼등(-Y)을 감싸는 황금색 띠
  if (spec.goldBack) {
    b.tube("guard", range(20, (t) => {
      const u = t * 0.86;
      const z = DAO_GUARD_END_Z + u * spec.bladeLen;
      const spineY = curveAt(spec, u) - widthAt(spec, u) * 0.82;
      return [0, spineY - 0.001, z];
    }), (t) => [spec.thickness * (1 - t * 0.25) * 1.08, 0.0046], { seg: 8 });
  }

  // 혈조 / 번개·마염 발광 라인
  if (spec.fullerStyle === "grooved" || spec.fullerStyle === "inlay" || spec.fullerStyle === "glow") {
    const slot = spec.fullerStyle === "glow" ? "glow" : "fuller";
    const endT = spec.fullerStyle === "glow" ? 0.78 : 0.72;
    const rad = spec.fullerStyle === "glow" ? [0.0015, 0.0034] : [0.0011, 0.0025];
    for (const side of [-1, 1]) {
      b.tube(slot, range(14, (t) => {
        const u = t * endT;
        const z = DAO_GUARD_END_Z + 0.015 + u * spec.bladeLen;
        const cy = curveAt(spec, u);
        const midY = cy - widthAt(spec, u) * 0.28 + (spec.id === "wind_thunder_dao" ? Math.sin(u * 22) * 0.0035 : 0);
        const x = side * (spec.thickness * (1 - u * 0.34) * 0.96 + (slot === "glow" ? 0.0005 : 0.0002));
        return [x, midY, z];
      }), () => rad, { seg: 6 });
    }
  }

  // 파천도 금동 상감
  if (spec.inlay) {
    for (let i = 0; i < spec.inlay.count; i++) {
      const u = 0.1 + i * 0.095;
      const z = DAO_GUARD_END_Z + u * spec.bladeLen;
      const cy = curveAt(spec, u);
      const x = spec.thickness * (1 - u * 0.34) + 0.0005;
      for (const side of [-1, 1]) {
        b.tube("fuller", [
          [side * x * 0.9, cy - spec.half * 0.55, z],
          [side * x, cy - spec.half * 0.08, z + 0.028],
          [side * x * 0.9, cy + spec.half * 0.32, z],
        ], () => [0.0009, 0.0014], { seg: 5 });
      }
    }
  }

  // 구환도(9개) · 귀두도(3개) 칼등 고리
  if (spec.rings > 0) {
    const startU = spec.rings === 9 ? 0.1 : 0.22;
    const endU = spec.rings === 9 ? 0.78 : 0.62;
    for (let i = 0; i < spec.rings; i++) {
      const u = mix(startU, endU, spec.rings > 1 ? i / (spec.rings - 1) : 0.5);
      const z = DAO_GUARD_END_Z + u * spec.bladeLen;
      const spineY = curveAt(spec, u) - widthAt(spec, u) * 0.82;
      const rRing = spec.rings === 9 ? 0.0125 : 0.016;
      b.tube("accent", range(12, (t) => [
        Math.sin(t * TAU) * 0.003,
        spineY - rRing + Math.cos(t * TAU) * rRing,
        z + Math.sin(t * TAU) * rRing,
      ]), () => 0.0028, { seg: 6, caps: false, up: [1, 0, 0] });
    }
  }
}

// ---------- 곡선 칼집(Scabbard) ----------
function addDaoScabbard(b, spec) {
  const len = spec.bladeLen + 0.032;
  const path = range(18, (t) => [0, curveAt(spec, t), t * len]);
  b.tube("scabbard", path, (t) => [0.0155 + spec.thickness * 0.45, (spec.half + 0.012) * (1 + (spec.flare || 0) * 0.35 * Math.sin(t * PI * 0.8))], { seg: 18, up: [1, 0, 0] });
  for (const [t0, t1] of [[0, 0.065], [0.3, 0.335], [0.91, 1]]) {
    b.tube("guard", [t0, (t0 + t1) / 2, t1].map((t) => [0, curveAt(spec, t), t * (len + 0.004)]),
      () => [0.0185 + spec.thickness * 0.45, (spec.half + 0.015) * (1 + (spec.flare || 0) * 0.35 * Math.sin(t0 * PI * 0.8))], { seg: 18 });
  }
  if (spec.tassel) {
    b.tube("tassel", [[0, spec.half + 0.014, 0.22], [0, spec.half + 0.044, 0.25], [0, spec.half + 0.014, 0.29]], () => 0.005, { seg: 6 });
  }
}

export function buildDaoGeometry(spec) {
  const hand = new SwordParts();
  addDaoHilt(hand, spec, 0);
  addDaoBlade(hand, spec);

  const stowed = new SwordParts();
  addDaoScabbard(stowed, spec);

  const sheathed = new SwordParts();
  addDaoHilt(sheathed, spec, -0.082);

  return { hand, stowed, sheathed, totalLength: spec.totalLength };
}

export { swordSlotMaterial as daoSlotMaterial };
