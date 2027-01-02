// sword-geometry.js — 검 33종 순수 절차 메시 빌더 (THREE·DOM 없음).
// hero-weapons.js(런타임 Three.js)와 tools/models/build-swords.mjs(glTF 2.0 추출)가 함께 쓴다.
// 좌표 규격: 원점(0,0,0) = 손잡이 중심, 칼날 방향 = +Z, 날폭 = ±Y, 두께 = ±X.
import { add, sub, mul, norm, cross, dot, mix, mixV, rgb } from "./geom.js";
import { SWORD_HILT_START_Z, SWORD_HILT_END_Z, SWORD_GUARD_END_Z, SWORD_POMMEL_END_Z } from "./sword-catalog.js";

const PI = Math.PI, TAU = PI * 2;
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

/** 재질 슬롯별 인덱스 메시 묶음 (position, normal, uv, color[linear], indices) */
export class SwordParts {
  constructor() { this.parts = new Map(); this.triangles = 0; }

  part(slot) {
    let p = this.parts.get(slot);
    if (!p) this.parts.set(slot, (p = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    return p;
  }

  grid(slot, rows, { closed = false, color = null, uv = null, ref = null } = {}) {
    const src = closed ? rows.map((r) => [...r, r[0]]) : rows;
    const R = src.length, C = src[0].length, part = this.part(slot);
    const faces = [];
    let out = 0;
    const rowCenter = src.map((r) => mul(r.reduce(add, [0, 0, 0]), 1 / r.length));
    for (let j = 0; j < R - 1; j++) {
      for (let i = 0; i < C - 1; i++) {
        const a = src[j][i], b = src[j][i + 1], c = src[j + 1][i + 1], d = src[j + 1][i];
        const n = cross(sub(c, a), sub(d, b));
        const mid = mul(add(add(a, b), add(c, d)), 0.25);
        const from = typeof ref === "function" ? ref(mid) : ref || mul(add(rowCenter[j], rowCenter[j + 1]), 0.5);
        out += dot(n, sub(mid, from));
        faces.push({ j, i, n });
      }
    }
    const flip = out < 0;
    const key = (p) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;
    const acc = new Map();
    for (const f of faces) {
      const n = flip ? mul(f.n, -1) : f.n;
      for (const p of [src[f.j][f.i], src[f.j][f.i + 1], src[f.j + 1][f.i + 1], src[f.j + 1][f.i]]) {
        const k = key(p), s = acc.get(k);
        if (s) { s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; } else acc.set(k, n.slice());
      }
    }
    const base = part.pos.length / 3;
    const vlen = new Array(C).fill(0);
    for (let j = 0; j < R; j++) {
      let ulen = 0;
      for (let i = 0; i < C; i++) {
        const p = src[j][i];
        if (i) ulen += Math.hypot(...sub(p, src[j][i - 1]));
        if (j) vlen[i] += Math.hypot(...sub(p, src[j - 1][i]));
        part.pos.push(p[0], p[1], p[2]);
        const nn = norm(acc.get(key(p)) || [0, 1, 0]);
        part.nor.push(nn[0], nn[1], nn[2]);
        const tc = uv ? uv(p, j, i) : [ulen * 4, vlen[i] * 4];
        part.uv.push(tc[0], tc[1]);
        const c = color ? color(p, j, closed && i === C - 1 ? 0 : i) : 1;
        if (typeof c === "number") part.col.push(c, c, c); else part.col.push(c[0], c[1], c[2]);
      }
    }
    for (const f of faces) {
      const a = base + f.j * C + f.i, b = a + 1, d = a + C, c = d + 1;
      if (flip) part.idx.push(a, c, b, a, d, c); else part.idx.push(a, b, c, a, c, d);
      this.triangles += 2;
    }
    return this;
  }

  tube(slot, path, radius, { seg = 12, up = [1, 0, 0], caps = true, wave = null, ...opts } = {}) {
    let ref = norm(up);
    const rows = path.map((p, i) => {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      let u = sub(ref, mul(t, dot(ref, t)));
      if (Math.hypot(...u) < 1e-4) u = sub([0, 0, 1], mul(t, t[2]));
      u = norm(u); ref = u;
      const v = cross(t, u), k = path.length > 1 ? i / (path.length - 1) : 0;
      const r = radius(k, i), [ru, rv] = Array.isArray(r) ? r : [r, r];
      return Array.from({ length: seg }, (_, s) => {
        const a = (s / seg) * TAU, m = wave ? wave(a, k) : 1;
        return add(p, add(mul(u, Math.cos(a) * ru * m), mul(v, Math.sin(a) * rv * m)));
      });
    });
    if (caps) {
      rows.unshift(rows[0].map(() => path[0].slice()));
      rows.push(rows[0].map(() => path[path.length - 1].slice()));
    }
    return this.grid(slot, rows, { closed: true, ...opts });
  }

  ellipsoid(slot, c, [rx, ry, rz], { seg = 14, rings = 8, ...opts } = {}) {
    const rows = Array.from({ length: rings + 1 }, (_, j) => {
      const t = (j / rings) * PI;
      return Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * TAU;
        return [c[0] + rx * Math.sin(t) * Math.cos(a), c[1] - ry * Math.cos(t), c[2] + rz * Math.sin(t) * Math.sin(a)];
      });
    });
    return this.grid(slot, rows, { closed: true, ref: c, ...opts });
  }

  box(slot, c, [sx, sy, sz], rotX = 0, opts = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const rx = (p) => [
      c[0] + p[0],
      c[1] + p[1] * Math.cos(rotX) - p[2] * Math.sin(rotX),
      c[2] + p[1] * Math.sin(rotX) + p[2] * Math.cos(rotX),
    ];
    const rings = [
      [rx([-hx, -hy, -hz]), rx([hx, -hy, -hz]), rx([hx, hy, -hz]), rx([-hx, hy, -hz])],
      [rx([-hx, -hy, hz]), rx([hx, -hy, hz]), rx([hx, hy, hz]), rx([-hx, hy, hz])],
    ];
    rings.unshift(rings[0].map(() => rx([0, 0, -hz])));
    rings.push(rings[0].map(() => rx([0, 0, hz])));
    return this.grid(slot, rings, { closed: true, ref: c, ...opts });
  }
}

// ---------- 코등이(Guard) 19종 실루엣 ----------
function addGuard(b, spec, z0) {
  const zG = z0 + SWORD_HILT_END_Z; // 0.05
  const s = spec.guardScale || 1;
  const at = (z) => [0, 0, zG + z];
  const g = "guard", a = "accent";

  switch (spec.guardStyle) {
    case "minimal":
      b.tube(g, [at(0), at(0.012), at(0.026)], (t) => [0.018 * s * (1 - t * 0.2), 0.036 * s * (1 - t * 0.15)], { seg: 12 });
      break;

    case "bar":
      b.tube(g, [at(0), at(0.01), at(0.028)], (t) => [[0.02, 0.034], [0.021, 0.072 * s], [0.013, 0.03]][Math.round(t * 2)], { seg: 16 });
      b.ellipsoid(a, [0, 0.074 * s, zG + 0.012], [0.01, 0.008, 0.009], { seg: 10, rings: 6 });
      b.ellipsoid(a, [0, -0.074 * s, zG + 0.012], [0.01, 0.008, 0.009], { seg: 10, rings: 6 });
      break;

    case "u_shape":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.019, 0.038], [0.02, 0.068 * s], [0.012, 0.028]][Math.round(t * 2)], { seg: 16 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.062 * s, zG + 0.01],
          [0, dir * 0.065 * s, zG + 0.028],
          [0, dir * 0.056 * s, zG + 0.04],
        ], () => [0.012, 0.0065], { seg: 10 });
      }
      break;

    case "heavy":
      b.tube(g, [at(-0.002), at(0.012), at(0.028), at(0.036)], (t) => {
        const w = [0.034, 0.078 * s, 0.072 * s, 0.042][Math.min(3, Math.round(t * 3))];
        return [0.026 * s, w];
      }, { seg: 12 });
      b.ellipsoid(a, [0.024 * s, 0, zG + 0.016], [0.007, 0.016, 0.014], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.024 * s, 0, zG + 0.016], [0.007, 0.016, 0.014], { seg: 10, rings: 6 });
      break;

    case "plum":
      b.tube(g, [at(0), at(0.014), at(0.026)], (t) => [0.018, mix(0.034, 0.028, t)], { seg: 14 });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * TAU;
        b.ellipsoid(g, [Math.cos(ang) * 0.026, Math.sin(ang) * 0.042, zG + 0.013], [0.012, 0.02, 0.009], { seg: 10, rings: 6 });
      }
      b.ellipsoid(a, [0.021, 0, zG + 0.015], [0.006, 0.009, 0.009], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.021, 0, zG + 0.015], [0.006, 0.009, 0.009], { seg: 10, rings: 6 });
      break;

    case "taiji":
      b.tube(g, [at(0.002), at(0.012), at(0.024)], (t) => [0.024, mix(0.056, 0.052, t)], { seg: 22 });
      b.tube(a, [at(0.004), at(0.022)], () => [0.0255, 0.028], { seg: 16 });
      b.ellipsoid(g, [0.024, 0.02, zG + 0.013], [0.005, 0.01, 0.008], { seg: 10, rings: 6 });
      b.ellipsoid(a, [0.024, -0.02, zG + 0.013], [0.005, 0.01, 0.008], { seg: 10, rings: 6 });
      b.ellipsoid(g, [-0.024, 0.02, zG + 0.013], [0.005, 0.01, 0.008], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.024, -0.02, zG + 0.013], [0.005, 0.01, 0.008], { seg: 10, rings: 6 });
      break;

    case "lotus":
      b.tube(g, [at(0), at(0.01), at(0.028)], (t) => [0.018, mix(0.032, 0.025, t)], { seg: 16 });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU;
        const rX = Math.cos(ang) * 0.017, rY = Math.sin(ang) * 0.038;
        b.tube(g, [
          [rX * 0.6, rY * 0.6, zG + 0.004],
          [rX * 1.15, rY * 1.22, zG + 0.018],
          [rX * 0.72, rY * 0.9, zG + 0.04],
        ], (t) => [0.0055 * (1 - t * 0.55), 0.012 * (1 - t * 0.5)], { seg: 8 });
      }
      b.ellipsoid(a, [0.02, 0, zG + 0.016], [0.006, 0.012, 0.01], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.02, 0, zG + 0.016], [0.006, 0.012, 0.01], { seg: 10, rings: 6 });
      break;

    case "cloud":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.035], [0.021, 0.068 * s], [0.013, 0.032]][Math.round(t * 2)], { seg: 18 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.032 * s, zG + 0.013],
          [0, dir * 0.068 * s, zG + 0.018],
          [0, dir * 0.088 * s, zG + 0.032],
          [0, dir * 0.072 * s, zG + 0.048],
        ], (t) => [0.011 * (1 - t * 0.25), 0.01 * (1 - t * 0.35)], { seg: 10 });
        b.ellipsoid(a, [0, dir * 0.074 * s, zG + 0.04], [0.009, 0.011, 0.011], { seg: 10, rings: 6 });
      }
      break;

    case "jade_ring":
      b.tube(g, [at(0.002), at(0.014), at(0.026)], (t) => [0.024, mix(0.056, 0.052, t)], { seg: 8 });
      b.tube(a, [at(0), at(0.028)], () => [0.016, 0.032], { seg: 12 });
      break;

    case "silver_arch":
      b.tube(g, [at(0), at(0.01), at(0.028)], (t) => [[0.019, 0.032], [0.019, 0.066 * s], [0.012, 0.028]][Math.round(t * 2)], { seg: 16 });
      for (const dir of [-1, 1]) {
        b.tube(a, [
          [0, dir * 0.03, zG + 0.012],
          [0, dir * 0.064 * s, zG + 0.022],
          [0, dir * 0.078 * s, zG + 0.008],
        ], () => [0.009, 0.008], { seg: 8 });
      }
      break;

    case "snowflake":
      b.tube(g, [at(0.003), at(0.014), at(0.025)], (t) => [0.018, mix(0.036, 0.032, t)], { seg: 6 });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        b.tube(g, [
          [dx * 0.01, dy * 0.015, zG + 0.014],
          [dx * 0.034, dy * 0.062 * s, zG + 0.014],
        ], (t) => [0.0055 * (1 - t * 0.5), 0.0055 * (1 - t * 0.5)], { seg: 6 });
        b.ellipsoid(a, [dx * 0.03, dy * 0.052 * s, zG + 0.014], [0.007, 0.007, 0.006], { seg: 8, rings: 5 });
      }
      break;

    case "swallow":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [0.017, mix(0.034, 0.026, t)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.02, zG + 0.022],
          [0, dir * 0.056 * s, zG + 0.002],
          [0, dir * 0.088 * s, zG - 0.034],
        ], (t) => [0.009 * (1 - t * 0.5), 0.012 * (1 - t * 0.6)], { seg: 8 });
      }
      b.ellipsoid(a, [0, 0, zG + 0.024], [0.018, 0.012, 0.008], { seg: 10, rings: 6 });
      break;

    case "serpent":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [0.019, mix(0.038, 0.034, t)], { seg: 14 });
      b.tube(g, range(16, (t) => {
        const ang = t * TAU;
        return [Math.sin(ang) * 0.024, Math.cos(ang) * 0.056 * s, zG + 0.014 + Math.sin(ang * 2) * 0.011];
      }), () => [0.0075, 0.0075], { seg: 8, caps: false });
      b.ellipsoid(a, [0, 0.056 * s, zG + 0.022], [0.011, 0.013, 0.014], { seg: 10, rings: 6 });
      break;

    case "round":
      b.tube(g, [at(0.004), at(0.014), at(0.024)], () => [0.022, 0.054 * s], { seg: 20 });
      b.tube(a, [at(0.002), at(0.026)], () => [0.014, 0.03], { seg: 16 });
      break;

    case "dragon":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.022, 0.038], [0.024, 0.078 * s], [0.015, 0.036]][Math.round(t * 2)], { seg: 16 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.028 * s, zG + 0.012],
          [0, dir * 0.068 * s, zG + 0.032],
          [0, dir * 0.088 * s, zG + 0.06],
        ], (t) => [0.013 * (1 - t * 0.45), 0.014 * (1 - t * 0.4)], { seg: 8 });
      }
      b.ellipsoid(a, [0.024, 0, zG + 0.02], [0.009, 0.016, 0.016], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.024, 0, zG + 0.02], [0.009, 0.016, 0.016], { seg: 10, rings: 6 });
      break;

    case "horn":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.036], [0.021, 0.062 * s], [0.014, 0.034]][Math.round(t * 2)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.028, zG + 0.016],
          [0, dir * 0.062 * s, zG + 0.046],
          [0, dir * 0.076 * s, zG + 0.092],
        ], (t) => [0.012 * (1 - t * 0.8), 0.014 * (1 - t * 0.8)], { seg: 8 });
        b.tube(a, [
          [0, dir * 0.046 * s, zG + 0.01],
          [0, dir * 0.072 * s, zG - 0.016],
        ], (t) => [0.008 * (1 - t * 0.7), 0.009 * (1 - t * 0.7)], { seg: 6 });
      }
      break;

    case "wing":
      b.tube(g, [at(0), at(0.014), at(0.03)], (t) => [[0.022, 0.042], [0.023, 0.076 * s], [0.014, 0.038]][Math.round(t * 2)], { seg: 14 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.032 * s, zG + 0.016],
          [0, dir * 0.076 * s, zG + 0.038],
          [0, dir * 0.118 * s, zG + 0.078],
        ], (t) => [0.01 * (1 - t * 0.65), 0.018 * (1 - t * 0.65)], { seg: 8 });
        b.tube(a, [
          [0, dir * 0.045 * s, zG + 0.008],
          [0, dir * 0.088 * s, zG + 0.022],
          [0, dir * 0.11 * s, zG + 0.004],
        ], (t) => [0.008 * (1 - t * 0.6), 0.011 * (1 - t * 0.65)], { seg: 6 });
      }
      break;

    case "symmetric":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.038], [0.022, 0.068 * s], [0.014, 0.034]][Math.round(t * 2)], { seg: 8 });
      for (const dir of [-1, 1]) {
        b.ellipsoid(g, [0, dir * 0.056 * s, zG + 0.014], [0.014, 0.02, 0.014], { seg: 10, rings: 6 });
        b.ellipsoid(a, [0, dir * 0.078 * s, zG + 0.014], [0.008, 0.009, 0.009], { seg: 8, rings: 5 });
      }
      b.ellipsoid(a, [0.021, 0, zG + 0.014], [0.006, 0.012, 0.01], { seg: 10, rings: 6 });
      b.ellipsoid(a, [-0.021, 0, zG + 0.014], [0.006, 0.012, 0.01], { seg: 10, rings: 6 });
      break;

    case "curved":
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.019, 0.034], [0.02, 0.062 * s], [0.012, 0.03]][Math.round(t * 2)], { seg: 16 });
      for (const dir of [-1, 1]) {
        b.tube(g, [
          [0, dir * 0.028 * s, zG + 0.012],
          [0, dir * 0.064 * s, zG + 0.016 + dir * 0.012],
          [0, dir * 0.088 * s, zG + 0.012 + dir * 0.024],
        ], (t) => [0.01 * (1 - t * 0.35), 0.01 * (1 - t * 0.45)], { seg: 8 });
      }
      break;

    case "feather":
      b.tube(g, [at(0), at(0.011), at(0.026)], (t) => [[0.016, 0.028], [0.015, 0.052 * s], [0.01, 0.024]][Math.round(t * 2)], { seg: 8 });
      break;

    default:
      b.tube(g, [at(0), at(0.012), at(0.028)], (t) => [[0.02, 0.03], [0.022, 0.066 * s], [0.012, 0.028]][Math.round(t * 2)], { seg: 16 });
  }
}

// ---------- 손잡이(Hilt) · 자루머리(Pommel) · 검수(Tassel) ----------
function addHilt(b, spec, z0) {
  const at = (z) => [0, 0, z0 + z];
  const hSeg = spec.hiltStyle === "jade" ? 6 : spec.hiltStyle === "ebony" ? 12 : 16;

  // 기본 그립
  b.tube("hilt", [at(SWORD_HILT_START_Z), at((SWORD_HILT_START_Z + SWORD_HILT_END_Z) / 2), at(SWORD_HILT_END_Z)],
    () => [0.0145, 0.019], { seg: hSeg, up: [1, 0, 0] });

  if (spec.hiltStyle === "cloth") {
    for (let i = 0; i < 8; i++) {
      const z = -0.078 + i * 0.0165;
      b.tube("wrap", range(12, (t) => [Math.cos(t * TAU) * 0.0156, Math.sin(t * TAU) * 0.02, z0 + z + Math.sin(t * TAU) * 0.005]),
        () => 0.0038, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "bamboo") {
    for (const z of [-0.06, -0.018, 0.024]) {
      b.tube("wrap", [at(z - 0.005), at(z), at(z + 0.005)], (t) => [t === 0.5 ? 0.0178 : 0.015, t === 0.5 ? 0.022 : 0.0195], { seg: 14 });
    }
  } else if (spec.hiltStyle === "goldwrap") {
    for (let i = 0; i < 16; i++) {
      const z = -0.084 + i * 0.0082;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.0154, Math.sin(t * TAU) * 0.0198, z0 + z + Math.sin(t * TAU) * 0.002]),
        () => 0.002, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "knot") {
    for (let i = 0; i < 9; i++) {
      const z = -0.078 + i * 0.0148;
      const sign = i % 2 ? 1 : -1;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.0158, Math.sin(t * TAU) * 0.0205, z0 + z + sign * Math.sin(t * TAU) * 0.0055]),
        () => 0.003, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  } else if (spec.hiltStyle === "jade") {
    b.tube("wrap", [at(-0.086), at(-0.074)], () => [0.016, 0.021], { seg: 12 });
    b.tube("wrap", [at(0.036), at(0.048)], () => [0.016, 0.021], { seg: 12 });
  } else if (spec.hiltStyle === "ebony") {
    // 어장검·단목검: 단단한 원목 손잡이 (감음 없음)
  } else {
    for (let i = 0; i < 11; i++) {
      const z = -0.08 + i * 0.0122;
      b.tube("wrap", range(14, (t) => [Math.cos(t * TAU) * 0.0153, Math.sin(t * TAU) * 0.0198, z0 + z + Math.sin(t * TAU) * 0.004]),
        () => 0.0026, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  }

  // 자루머리(Pommel)
  if (spec.pommelStyle === "flat") {
    b.tube("pommel", [at(-0.092), at(-0.118), at(SWORD_POMMEL_END_Z)], (t) => [mix(0.016, 0.013, t), mix(0.022, 0.017, t)], { seg: 12 });
  } else if (spec.pommelStyle === "heavy") {
    b.tube("pommel", [at(-0.092), at(-0.11), at(SWORD_POMMEL_END_Z)], (t) => [mix(0.02, 0.028, Math.sin(t * PI)), mix(0.024, 0.034, Math.sin(t * PI))], { seg: 14 });
  } else if (spec.pommelStyle === "pointed") {
    b.tube("pommel", [at(-0.092), at(-0.106), at(SWORD_POMMEL_END_Z)], (t) => mix(0.024, 0.003, t * t), { seg: 12 });
  } else if (spec.pommelStyle === "jade") {
    b.ellipsoid("pommel", [0, 0, z0 - 0.112], [0.022, 0.024, 0.02], { seg: 14, rings: 8 });
  } else if (spec.pommelStyle === "crystal") {
    b.tube("pommel", [at(-0.092), at(-0.11), at(SWORD_POMMEL_END_Z)], (t) => (t < 0.5 ? mix(0.016, 0.026, t * 2) : mix(0.026, 0.004, (t - 0.5) * 2)), { seg: 6 });
  } else if (spec.pommelStyle === "blossom") {
    b.tube("pommel", [at(-0.092), at(-0.114), at(SWORD_POMMEL_END_Z)], (t) => 0.017 + Math.sin(t * PI) * 0.01, { seg: 10, wave: (ang) => 1 + 0.15 * Math.cos(ang * 5) });
  } else {
    b.tube("pommel", [at(-0.092), at(-0.105), at(-0.122), at(SWORD_POMMEL_END_Z)], (t) => [0.017, 0.025, 0.022, 0.007][Math.min(3, Math.round(t * 3))], { seg: 16 });
  }

  addGuard(b, spec, z0);

  // 검수(술) — 어장검·무영검·목검·철검은 없음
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

// ---------- 칼날(Blade) + 혈조/발광/상감/칠성 ----------
function bladeColorFn(spec) {
  const hasTip = !!spec.tipTint;
  const hasOx = !!spec.oxidation;
  if (!hasTip && !hasOx) return null;
  const baseLin = rgb(spec.bladeMat.color);
  const tipLin = hasTip ? rgb(spec.tipTint.color) : baseLin;
  const oxLin = rgb(0x3a7a68);
  const rustLin = rgb(0x5a4c3e);
  return (p) => {
    const t = Math.max(0, Math.min(1, (p[2] - SWORD_GUARD_END_Z) / spec.bladeLen));
    let c = [1, 1, 1];
    if (hasOx && t < 0.72) {
      const wave = 0.5 + 0.5 * Math.sin(t * 27 + p[1] * 140) * Math.cos(t * 11 - p[1] * 90);
      const mask = Math.max(0, (1 - t / 0.72)) * (wave > 0.48 ? (wave - 0.48) * 1.8 : 0);
      const stain = wave > 0.72 ? oxLin : rustLin;
      const ratio = stain.map((v, i) => Math.min(1.15, v / Math.max(0.05, baseLin[i])));
      c = mixV(c, ratio, Math.min(0.75, mask));
    }
    if (hasTip && t > spec.tipTint.start) {
      const k = ((t - spec.tipTint.start) / (1 - spec.tipTint.start)) * (spec.tipTint.strength ?? 0.85);
      const ratio = tipLin.map((v, i) => Math.min(1.4, v / Math.max(0.04, baseLin[i])));
      c = mixV(c, ratio, Math.min(1, k));
    }
    return c;
  };
}

function addBlade(b, spec) {
  const n = spec.bladeStyle === "wavy" ? 36 : 26;
  const rows = range(n, (t) => {
    const z = SWORD_GUARD_END_Z + t * spec.bladeLen;
    const tipStart = spec.bladeStyle === "heavy" ? 0.84 : spec.bladeStyle === "slender" ? 0.8 : 0.85;
    const tipRaw = t > tipStart ? Math.sqrt(Math.max(0, 1 - ((t - tipStart) / (1 - tipStart)) ** 2)) : 1;
    const tip = spec.bladeStyle === "rounded" ? Math.pow(tipRaw, 0.72) : tipRaw;
    const wave = spec.waveAmp ? Math.sin(t * spec.waveFreq * PI) * spec.waveAmp * (1 - t * 0.4) * tip : 0;
    const taper = spec.bladeStyle === "heavy" ? 1 - t * 0.06 : spec.bladeStyle === "slender" ? 1 - t * 0.28 : 1 - t * 0.16;
    const w = spec.half * taper * tip + 0.0004;
    const th = spec.thickness * (1 - t * 0.36) * tip + 0.00025;
    const shoulder = spec.bladeStyle === "faceted" ? 0.62 : spec.bladeStyle === "heavy" ? 0.72 : 0.55;
    return [
      [0, wave + w, z],
      [th * shoulder, wave + w * 0.45, z],
      [th, wave, z],
      [th * shoulder, wave - w * 0.45, z],
      [0, wave - w, z],
      [-th * shoulder, wave - w * 0.45, z],
      [-th, wave, z],
      [-th * shoulder, wave + w * 0.45, z],
      [0, wave + w, z],
    ];
  });
  b.grid("blade", rows, {
    color: bladeColorFn(spec),
    ref: (m) => [0, 0, m[2]],
  });

  // 혈조(fuller) / 발광 라인 / 금실 상감
  if (spec.fullerStyle === "grooved" || spec.fullerStyle === "inlay" || spec.fullerStyle === "glow") {
    const slot = spec.fullerStyle === "glow" ? "glow" : "fuller";
    const endT = spec.fullerStyle === "glow" ? 0.78 : 0.72;
    const rad = spec.fullerStyle === "glow" ? [0.0014, 0.0032] : [0.0011, 0.0024];
    for (const side of [-1, 1]) {
      b.tube(slot, range(12, (t) => {
        const u = t * endT;
        const z = SWORD_GUARD_END_Z + 0.012 + u * spec.bladeLen;
        const wave = spec.waveAmp ? Math.sin(u * spec.waveFreq * PI) * spec.waveAmp * (1 - u * 0.4) : 0;
        const x = side * (spec.thickness * (1 - u * 0.36) + (slot === "glow" ? 0.0005 : 0.0002));
        return [x, wave, z];
      }), () => rad, { seg: 6 });
    }
  }

  // 순균검 금실 상감 문양
  if (spec.inlay) {
    for (let i = 0; i < spec.inlay.count; i++) {
      const u = 0.09 + i * 0.09;
      const z = SWORD_GUARD_END_Z + u * spec.bladeLen;
      const x = spec.thickness * (1 - u * 0.36) + 0.0004;
      for (const side of [-1, 1]) {
        b.tube("fuller", [
          [side * x * 0.9, -spec.half * 0.42, z],
          [side * x, 0, z + 0.025],
          [side * x * 0.9, spec.half * 0.42, z],
        ], () => [0.0008, 0.0012], { seg: 5 });
      }
    }
  }

  // 칠성검 북두칠성 발광 점 7개 (양면)
  if (spec.stars === 7) {
    const dipper = [
      [0.14, 0.002], [0.22, -0.003], [0.31, 0.002], [0.40, 0.004],
      [0.49, 0.008], [0.58, 0.003], [0.64, -0.005],
    ];
    for (const [u, dy] of dipper) {
      const z = SWORD_GUARD_END_Z + u * spec.bladeLen;
      const x = spec.thickness * (1 - u * 0.36) + 0.0004;
      for (const side of [-1, 1]) {
        b.ellipsoid("glow", [side * x, dy, z], [0.0016, 0.0036, 0.0036], { seg: 8, rings: 5 });
      }
    }
  }
}

// ---------- 칼집(Scabbard) ----------
function addScabbard(b, spec) {
  const len = spec.bladeLen + 0.032;
  const path = range(16, (t) => [0, 0, t * len]);
  b.tube("scabbard", path, (t) => [0.0145 + spec.thickness * 0.45, (spec.half + 0.011) * (1 - t * 0.14)], { seg: 18, up: [1, 0, 0] });
  for (const [t0, t1] of [[0, 0.065], [0.3, 0.335], [0.91, 1]]) {
    b.tube("guard", [t0, (t0 + t1) / 2, t1].map((t) => [0, 0, t * (len + 0.004)]),
      () => [0.0172 + spec.thickness * 0.45, (spec.half + 0.0145) * (1 - t0 * 0.14)], { seg: 18 });
  }
  if (spec.tassel) {
    b.tube("tassel", [[0, spec.half + 0.015, 0.22], [0, spec.half + 0.045, 0.25], [0, spec.half + 0.015, 0.29]], () => 0.005, { seg: 6 });
  }
}

/**
 * 검 1자루의 모든 부품(손에 든 검, 칼집, 꽂힌 자루) 순수 기하 데이터를 생성한다.
 * @returns {{ hand: SwordParts, stowed: SwordParts, sheathed: SwordParts, totalLength: number }}
 */
export function buildSwordGeometry(spec) {
  const hand = new SwordParts();
  addHilt(hand, spec, 0);
  addBlade(hand, spec);

  const stowed = new SwordParts();
  addScabbard(stowed, spec);

  const sheathed = new SwordParts();
  addHilt(sheathed, spec, -0.082);

  return { hand, stowed, sheathed, totalLength: spec.totalLength };
}

/** 검 슬롯 이름 → PBR 재질 정의 */
export function swordSlotMaterial(spec, slot) {
  switch (slot) {
    case "blade": return spec.bladeMat;
    case "fuller": return spec.fullerMat || spec.accentMat || spec.bladeMat;
    case "glow": return spec.glowMat || spec.fullerMat || spec.accentMat || spec.bladeMat;
    case "guard": return spec.guardMat;
    case "accent": return spec.accentMat || spec.guardMat;
    case "hilt": return spec.hiltMat;
    case "wrap": return spec.wrapMat || spec.hiltMat;
    case "pommel": return spec.pommelMat || spec.guardMat;
    case "tassel": return spec.tassel ? { color: spec.tassel.color, roughness: 0.68, metalness: 0 } : spec.accentMat || spec.wrapMat;
    case "scabbard": return spec.scabbardMat || spec.hiltMat;
    default: return spec.bladeMat;
  }
}
