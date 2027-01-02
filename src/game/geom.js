// geom.js — 순수 지오메트리 도구 (THREE·DOM 없음).
// 에셋 빌더(tools/models/)와 게임 런타임(지붕·풀 포기·검)이 같은 코드를 쓴다.
// 색은 sRGB hex로 받고 내부에는 linear로 저장한다.

const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const rgb = (h) => [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)];

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0]; };
export const mix = (a, b, t) => a + (b - a) * t;
export const mixV = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// [키, 값...] 표를 선형 보간한다 (몸통·머리 단면 프로파일용)
export function sample(table, key) {
  if (key <= table[0][0]) return table[0].slice(1);
  for (let i = 1; i < table.length; i++) {
    if (key <= table[i][0]) {
      const a = table[i - 1], b = table[i], t = (key - a[0]) / (b[0] - a[0]);
      return a.slice(1).map((v, k) => mix(v, b[k + 1], t));
    }
  }
  return table[table.length - 1].slice(1);
}
// Catmull-Rom 곡선으로 경로를 촘촘하게 (꼬리·목·가지가 꺾여 보이지 않게)
export function spline(points, steps = 4) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1],
      p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((v, k) => 0.5 * (2 * v + (p2[k] - p0[k]) * t +
        (2 * p0[k] - 5 * v + 4 * p2[k] - p3[k]) * t2 + (3 * v - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(points[points.length - 1].slice());
  return out;
}

export function rotate(p, rot) { // Euler X→Y→Z
  let [x, y, z] = p;
  const [rx, ry, rz] = rot;
  let t;
  t = y * Math.cos(rx) - z * Math.sin(rx); z = y * Math.sin(rx) + z * Math.cos(rx); y = t;
  t = x * Math.cos(ry) + z * Math.sin(ry); z = -x * Math.sin(ry) + z * Math.cos(ry); x = t;
  t = x * Math.cos(rz) - y * Math.sin(rz); y = x * Math.sin(rz) + y * Math.cos(rz); x = t;
  return [x, y, z];
}

const colorOf = (c) => (Array.isArray(c) ? c : rgb(c));

// 원거리 모델용: 켜면 격자를 한 칸씩 건너뛰어 면 수를 줄인다 (양끝은 유지)
let lowDetail = false;
export function setLowDetail(on) { lowDetail = !!on; }
const thin = (n, closed) => {
  const keep = [], step = closed && n >= 12 ? 3 : 2;
  for (let i = 0; i < n; i += step) keep.push(i);
  if (!closed && keep[keep.length - 1] !== n - 1) keep.push(n - 1);
  return keep;
};

export class Part {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.uv = null; }
  get triangles() { return this.idx.length / 3; }
  vert(p, n, c) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }
  // 평면 다각형 (볼록). 법선은 감김 방향에서 구한다.
  poly(points, color) {
    const n = [0, 0, 0];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    if (Math.hypot(...n) < 1e-10) return this;
    const nn = norm(n), c = colorOf(color);
    const base = points.map((p) => this.vert(p, nn, c));
    for (let i = 1; i < base.length - 1; i++) this.idx.push(base[0], base[i], base[i + 1]);
    return this;
  }
  tri(a, b, c, color) { return this.poly([a, b, c], color); }
  // 잎·풀: 양면을 따로 감고 법선을 위쪽으로 고정한다 (뒷면이 새까맣게 보이지 않게).
  // 재질은 FrontSide여야 한다.
  leafTri(a, b, c, color, n = [0, 1, 0]) {
    const col = colorOf(color), nn = norm(n);
    const i = this.vert(a, nn, col), j = this.vert(b, nn, col), k = this.vert(c, nn, col);
    this.idx.push(i, j, k, i, k, j);
    return this;
  }
  quad(a, b, c, d, color) { return this.poly([a, b, c, d], color); }
  // UV 잎 카드 1장 (2삼각형, DoubleSide 재질 전용 — alpha cutout 텍스처 매핑)
  leafCardUV(a, b, c, d, color, n = [0, 1, 0], uv = [[0, 0], [0, 1], [1, 1], [1, 0]]) {
    if (!this.uv) this.uv = [];
    const col = colorOf(color), nn = norm(n);
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      const p = [a, b, c, d][i], u = uv[i];
      this.pos.push(p[0], p[1], p[2]); this.nor.push(nn[0], nn[1], nn[2]);
      this.col.push(col[0], col[1], col[2]); this.uv.push(u[0], u[1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  // rows[j][i] 격자면. closed면 열이 이어진다. smooth면 법선을 공유해 매끈하게.
  // color: hex 또는 (j, i, point) => hex
  grid(rows, color, { closed = false, smooth = true, ref = null } = {}) {
    if (lowDetail) {
      const R0 = rows.length, C0 = rows[0].length;
      const ri = R0 > 2 ? thin(R0, false) : rows.map((_, i) => i);
      const ci = C0 >= (closed ? 6 : 5) ? thin(C0, closed) : rows[0].map((_, i) => i);
      const src = color;
      if (typeof src === "function") color = (j, i, p) => src(ri[j], ci[i], p);
      rows = ri.map((r) => ci.map((c) => rows[r][c]));
    }
    const R = rows.length, C = rows[0].length, cells = closed ? C : C - 1;
    const colAt = (j, i) => colorOf(typeof color === "function" ? color(j, i, rows[j][i]) : color);
    const faces = [];
    for (let j = 0; j < R - 1; j++)
      for (let i = 0; i < cells; i++) {
        const q = [[j, i], [j, (i + 1) % C], [j + 1, (i + 1) % C], [j + 1, i]];
        const [a, b, c, d] = q.map(([r, k]) => rows[r][k]);
        const n = cross(sub(c, a), sub(d, b)); // 대각선 외적: 한 변이 0인 셀도 안정적
        faces.push({ q, n, center: mul(add(add(a, b), add(c, d)), 0.25) });
      }
    // 바깥쪽을 향하도록 감김을 통일한다
    const center = ref || mul(rows.flat().reduce(add, [0, 0, 0]), 1 / (R * C));
    const out = faces.reduce((s, f) => s + dot(f.n, sub(f.center, center)), 0);
    if (out < 0) for (const f of faces) { f.q.reverse(); f.n = mul(f.n, -1); }
    if (!smooth) {
      for (const f of faces) {
        const pts = f.q.map(([r, k]) => rows[r][k]);
        const base = this.pos.length / 3, nn = norm(f.n);
        f.q.forEach(([r, k], v) => this.vert(pts[v], nn, colAt(r, k)));
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      return this;
    }
    const acc = rows.map((row) => row.map(() => [0, 0, 0]));
    // 같은 위치의 점(극점·겹친 끝)은 법선을 합친다
    const byPos = new Map();
    const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)},${p[2].toFixed(5)}`;
    for (const f of faces)
      for (const [r, k] of f.q) acc[r][k] = add(acc[r][k], f.n);
    rows.forEach((row, r) => row.forEach((p, k) => {
      const h = key(p); byPos.set(h, add(byPos.get(h) || [0, 0, 0], acc[r][k]));
    }));
    const index = rows.map((row, r) => row.map((p, k) => this.vert(p, norm(byPos.get(key(p))), colAt(r, k))));
    for (const f of faces) {
      const [a, b, c, d] = f.q.map(([r, k]) => index[r][k]);
      this.idx.push(a, b, c, a, c, d);
    }
    return this;
  }
  // 단면 고리들을 잇는 입체 (양끝 마개 선택)
  loft(rings, color, { capStart = true, capEnd = true, smooth = true } = {}) {
    this.grid(rings, color, { closed: true, smooth });
    const cap = (ring, other, j) => {
      const c = mul(ring.reduce(add, [0, 0, 0]), 1 / ring.length);
      const oc = mul(other.reduce(add, [0, 0, 0]), 1 / other.length);
      const col = typeof color === "function" ? color(j, 0, c) : color;
      for (let i = 0; i < ring.length; i++) {
        let a = ring[i], b = ring[(i + 1) % ring.length];
        if (dot(cross(sub(a, c), sub(b, c)), sub(c, oc)) < 0) [a, b] = [b, a];
        this.tri(c, a, b, col);
      }
    };
    if (capStart) cap(rings[0], rings[1], 0);
    if (capEnd) cap(rings[rings.length - 1], rings[rings.length - 2], rings.length - 1);
    return this;
  }
  // 경로를 따라가는 관. radii[i] = 숫자 또는 [가로, 세로]
  tube(path, radii, color, { seg = 8, caps = true, smooth = true, side = [1, 0, 0] } = {}) {
    let ref = norm(side);
    const rings = path.map((p, i) => {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      let u = sub(ref, mul(t, dot(ref, t)));
      if (Math.hypot(...u) < 1e-4) u = sub([0, 0, 1], mul(t, t[2]));
      u = norm(u); ref = u;
      const v = cross(t, u);
      const r = Array.isArray(radii) ? radii[Math.min(i, radii.length - 1)] : radii;
      const [ru, rv] = Array.isArray(r) ? r : [r, r];
      return Array.from({ length: seg }, (_, k) => {
        const a = (k / seg) * Math.PI * 2;
        return add(p, add(mul(u, Math.cos(a) * ru), mul(v, Math.sin(a) * rv)));
      });
    });
    return this.loft(rings, color, { capStart: caps, capEnd: caps, smooth });
  }
  blob(c, rx, ry, rz, color, seg = 10, rings = 6, smooth = true) {
    const rows = [];
    for (let j = 0; j <= rings; j++) {
      const t = (j / rings) * Math.PI;
      rows.push(Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * Math.PI * 2;
        return [c[0] + rx * Math.sin(t) * Math.cos(a), c[1] - ry * Math.cos(t), c[2] + rz * Math.sin(t) * Math.sin(a)];
      }));
    }
    return this.grid(rows, color, { closed: true, smooth });
  }
  // 회전체: profile = [[반지름, y], ...] 아래에서 위로
  lathe(profile, color, { x = 0, y = 0, z = 0, seg = 12, sx = 1, sz = 1, smooth = true, phase = 0 } = {}) {
    const rows = profile.map(([r, h]) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2 + phase;
      return [x + Math.cos(a) * r * sx, y + h, z + Math.sin(a) * r * sz];
    }));
    return this.grid(rows, color, { closed: true, smooth });
  }
  box(w, h, d, color, x = 0, y = 0, z = 0, rot = null) {
    const P = (sx, sy, sz) => {
      let p = [sx * w / 2, sy * h / 2, sz * d / 2];
      if (rot) p = rotate(p, rot);
      return [p[0] + x, p[1] + y, p[2] + z];
    };
    this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), color);
    this.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), color);
    this.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), color);
    this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), color);
    this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), color);
    this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), color);
    return this;
  }
  // 모서리를 깎은 상자 (가구·돌·안장)
  rbox(w, h, d, bevel, color, x = 0, y = 0, z = 0, rot = null) {
    const b = Math.min(bevel, w / 2.01, h / 2.01, d / 2.01);
    const ring = (yy, inset) => {
      const hw = w / 2 - inset, hd = d / 2 - inset;
      const c = Math.max(0.001, b - inset * 0.4);
      return [[hw - c, hd], [-hw + c, hd], [-hw, hd - c], [-hw, -hd + c],
        [-hw + c, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c]].map(([px, pz]) => {
        let p = [px, yy, pz];
        if (rot) p = rotate(p, rot);
        return [p[0] + x, p[1] + y, p[2] + z];
      });
    };
    return this.loft([ring(-h / 2, b), ring(-h / 2 + b, 0), ring(h / 2 - b, 0), ring(h / 2, b)],
      color, { smooth: false });
  }
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 10, rot = null) {
    const ring = (r, yy) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      let p = [Math.cos(a) * r, yy, Math.sin(a) * r];
      if (rot) p = rotate(p, rot);
      return [p[0] + x, p[1] + y, p[2] + z];
    });
    return this.loft([ring(rb, -h / 2), ring(Math.max(0.001, rt), h / 2)], color);
  }
  // 다른 파트를 이동·회전·확대해 합친다
  merge(other, { t = [0, 0, 0], r = null, s = [1, 1, 1] } = {}) {
    const base = this.pos.length / 3, flip = s[0] * s[1] * s[2] < 0;
    for (let i = 0; i < other.pos.length; i += 3) {
      let p = [other.pos[i] * s[0], other.pos[i + 1] * s[1], other.pos[i + 2] * s[2]];
      let n = norm([other.nor[i] / s[0], other.nor[i + 1] / s[1], other.nor[i + 2] / s[2]]);
      if (r) { p = rotate(p, r); n = rotate(n, r); }
      this.vert(add(p, t), n, [other.col[i], other.col[i + 1], other.col[i + 2]]);
    }
    for (let i = 0; i < other.idx.length; i += 3) {
      const [a, b, c] = [other.idx[i], other.idx[i + 1], other.idx[i + 2]];
      this.idx.push(base + a, base + (flip ? c : b), base + (flip ? b : c));
    }
    return this;
  }
}
