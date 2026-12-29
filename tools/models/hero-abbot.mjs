// hero-abbot.mjs — 방장 스님(shaolin_abbot) 히어로 캐릭터 절차 생성기.
// 결과: assets/models/hero_abbot.gltf (UV·정점색·다중 재질·관절 노드, base64 버퍼 내장 텍스트 glTF)
// 규약: Y-up, 1 unit = 1m, 바닥 중앙 피벗(0,0,0), 전방 +Z. 키 ~1.86m (머리끝).
// 재질 이름은 src/game/hero-abbot.js의 PBR 재질표와 1:1로 맞는다.
// 사용법: node tools/models/hero-abbot.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rgb, add, sub, mul, dot, cross, norm, mix, clamp, sample, spline, rotate } from "../../src/game/geom.js";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "models", "hero_abbot.gltf");
const TAU = Math.PI * 2;
const PI = Math.PI;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = (v, s) => Math.exp(-(v * v) / (2 * s * s));

// ---------- 색 도우미 (모두 linear rgb 배열) ----------
const C = (hex, f = 1) => rgb(hex).map((v) => clamp(v * f, 0, 1));
const lerpC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const mulC = (a, f) => [a[0] * f, a[1] * f, a[2] * f];

// ---------- UV 있는 정점 메쉬 빌더 ----------
class PartUV {
  constructor(tag = "") { this.tag = tag; this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; }
  get tris() { return this.idx.length / 3; }
  get verts() { return this.pos.length / 3; }
  _c(c) { return Array.isArray(c) ? c : rgb(c); }
  vert(p, n, c, uv) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    const cc = this._c(c); this.col.push(cc[0], cc[1], cc[2]);
    this.uv.push(uv[0], uv[1]); return this.pos.length / 3 - 1;
  }
  // rows[j][i] = [x,y,z]. closed면 열이 이어진다(마지막에 첫 열 복제).
  // colorFn(j,i,p) / uvFn(j,i,p). i는 closed면 복제 열까지 C-1 범위로 들어온다(uv 연속용), color에는 i%(C-1) 전달.
  grid(rows0, colorFn, { closed = false, uvFn = null, ref = null, flip = false, flat = false } = {}) {
    let rows = rows0;
    const C0 = rows[0].length;
    if (closed) rows = rows.map((r) => [...r, r[0]]);
    const R = rows.length, C = rows[0].length;
    const colAt = (j, i, p) => {
      const ii = closed ? i % C0 : i;
      const c = typeof colorFn === "function" ? colorFn(j, ii, p) : colorFn;
      return Array.isArray(c) ? c : rgb(c);
    };
    const uvAt = (j, i, p) => {
      if (!uvFn) return [i / Math.max(1, C - 1), j / Math.max(1, R - 1)];
      return uvFn(j, i, p);
    };
    const faces = [];
    for (let j = 0; j < R - 1; j++)
      for (let i = 0; i < C - 1; i++) {
        const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i];
        const n = cross(sub(c, a), sub(d, b));
        const l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-12) continue;
        const center = mul(add(add(a, b), add(c, d)), 0.25);
        faces.push({ q: [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]], n: mul(n, 1 / l), center });
      }
    if (!faces.length) return this;
    let center = ref;
    if (!center) {
      center = [0, 0, 0];
      let cnt = 0;
      for (const row of rows) for (const p of row) { center = add(center, p); cnt++; }
      center = mul(center, 1 / cnt);
    }
    const out = faces.reduce((s, f) => s + dot(f.n, sub(f.center, center)), 0);
    if ((out < 0) !== !!flip) for (const f of faces) { f.q.reverse(); f.n = mul(f.n, -1); }
    if (flat) {
      for (const f of faces) {
        const base = this.pos.length / 3;
        for (const [r, k] of f.q) {
          const p = rows[r][k];
          this.vert(p, f.n, colAt(r, k, p), uvAt(r, k, p));
        }
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      return this;
    }
    const acc = rows.map((row) => row.map(() => [0, 0, 0]));
    for (const f of faces) for (const [r, k] of f.q) acc[r][k] = add(acc[r][k], f.n);
    // 같은 위치의 점(이음매·극점)은 법선을 합친다 — ±0 부동소수 같은 점은 0으로 스냅
    const byPos = new Map();
    const key = (p) => `${p[0] < 1e-5 && p[0] > -1e-5 ? "0" : p[0].toFixed(5)},${p[1] < 1e-5 && p[1] > -1e-5 ? "0" : p[1].toFixed(5)},${p[2] < 1e-5 && p[2] > -1e-5 ? "0" : p[2].toFixed(5)}`;
    rows.forEach((row, r) => row.forEach((p, k) => {
      const h = key(p);
      byPos.set(h, add(byPos.get(h) || [0, 0, 0], acc[r][k]));
    }));
    const index = rows.map((row, r) => row.map((p, k) => {
      const n = norm(byPos.get(key(p)));
      return this.vert(p, n, colAt(r, k, p), uvAt(r, k, p));
    }));
    for (const f of faces) {
      const [a, b, c, d] = f.q.map(([r, k]) => index[r][k]);
      this.idx.push(a, b, c, a, c, d);
    }
    return this;
  }
  // 단면 고리들을 잇는 입체. caps: false | true | "start" | "end"
  loft(rings, colorFn, { caps = false, uvFn = null, ref = null, flip = false } = {}) {
    this.grid(rings, colorFn, { closed: true, uvFn, ref, flip });
    const addCap = (ring, other, j, sign) => {
      const c = mul(ring.reduce(add, [0, 0, 0]), 1 / ring.length);
      const oc = mul(other.reduce(add, [0, 0, 0]), 1 / other.length);
      const nn = norm(cross(sub(ring[0], c), sub(ring[1], c)));
      let n = nn; if (dot(n, sub(c, oc)) < 0) n = mul(n, -1);
      const col = typeof colorFn === "function" ? this._c(colorFn(j, 0, c)) : this._c(colorFn);
      const uv = uvFn ? uvFn(j, 0, c) : [0.5, 0.5];
      const ci = this.vert(c, n, col, uv);
      const base = ring.map((p) => this.vert(p, n, col, uvFn ? uvFn(j, 0, p) : [0.5, 0.5]));
      for (let i = 0; i < ring.length; i++) {
        const a = base[i], b = base[(i + 1) % ring.length];
        if (sign > 0) this.idx.push(ci, b, a); else this.idx.push(ci, a, b);
      }
    };
    if (caps === true || caps === "start") addCap(rings[0], rings[1], 0, 1);
    if (caps === true || caps === "end") addCap(rings[rings.length - 1], rings[rings.length - 2], rings.length - 1, -1);
    return this;
  }
  // 경로를 따라가는 관. radii[i] = 숫자 또는 [ru, rv]. uv: u = 둘레 반복, v = 길이(m)/vMeter
  tube(path, radii, colorFn, { seg = 8, ref = [1, 0, 0], caps = true, uRep = 1, vMeter = 0.06, uvFnExtra = null } = {}) {
    const n = path.length;
    const arc = [0];
    for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(...sub(path[i], path[i - 1])));
    // radii: 경로 점마다 하나(path.length개) 또는 키 개수(보간) — 각 항목은 숫자 또는 [ru, rv]
    const rad = (i) => {
      let r;
      if (!Array.isArray(radii)) r = radii;
      else if (radii.length === n) r = radii[i];
      else {
        const t = (i / Math.max(1, n - 1)) * (radii.length - 1);
        const k = Math.min(radii.length - 2, Math.floor(t)), f = t - k;
        const a = radii[k], b = radii[k + 1];
        r = Array.isArray(a) ? [mix(a[0], b[0], f), mix(a[1], b[1], f)] : mix(a, b, f);
      }
      return Array.isArray(r) ? r : [r, r];
    };
    let u = null;
    const rings = path.map((p, i) => {
      const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
      if (!u) {
        u = sub(ref, mul(t, dot(ref, t)));
        if (Math.hypot(...u) < 1e-5) u = sub([0, 0, 1], mul(t, t[2]));
      } else u = sub(u, mul(t, dot(u, t)));
      u = norm(u);
      const v = cross(t, u);
      const [ru, rv] = rad(i);
      return Array.from({ length: seg }, (_, k) => {
        const a = (k / seg) * TAU;
        return add(p, add(mul(u, Math.cos(a) * ru), mul(v, Math.sin(a) * rv)));
      });
    });
    const center = mul(path.reduce(add, [0, 0, 0]), 1 / n);
    this.loft(rings, colorFn, {
      ref: center,
      uvFn: (j, i, p) => (uvFnExtra ? uvFnExtra(j, i, p) : [((i % seg) / seg) * uRep, arc[j] / vMeter]),
      caps: false,
    });
    if (caps) {
      const capEnd = (i, dir) => {
        const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
        const r = rings[i];
        const c = path[i];
        const col = typeof colorFn === "function" ? this._c(colorFn(i, 0, c)) : this._c(colorFn);
        const nn = mul(t, dir);
        const ci = this.vert(c, nn, col, [0.5, 0.5]);
        const base = r.map((p, k) => this.vert(p, nn, col, [(k % seg) / seg * uRep, arc[i] / vMeter]));
        for (let k = 0; k < seg; k++) {
          const a = base[k], b = base[(k + 1) % seg];
          if (dir > 0) this.idx.push(ci, a, b); else this.idx.push(ci, b, a);
        }
      };
      capEnd(0, -1); capEnd(n - 1, 1);
    }
    return this;
  }
  // 타원체. rows: 위(북극)에서 아래(남극)
  blob(c, rx, ry, rz, colorFn, { seg = 10, rings = 6, rot = null, uvFn = null } = {}) {
    const rows = [];
    for (let j = 0; j <= rings; j++) {
      const t = (j / rings) * PI;
      rows.push(Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * TAU;
        let p = [rx * Math.sin(t) * Math.cos(a), ry * Math.cos(t), rz * Math.sin(t) * Math.sin(a)];
        if (rot) p = rotate(p, rot);
        return add(p, c);
      }));
    }
    return this.grid(rows, colorFn, {
      closed: true, ref: c,
      uvFn: uvFn || ((j, i) => [((i % seg) / seg), 1 - j / rings]),
    });
  }
  // 회전체. profile = [[r, y], ...] 아래→위. petal: {n, amp, phase} 이면 각도에 따라 반지름을 물결친다(연꽃잎)
  lathe(profile, colorFn, { x = 0, y = 0, z = 0, seg = 14, sx = 1, sz = 1, petal = null, uvFn = null, ref = null } = {}) {
    const rows = profile.map(([r, h], j) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * TAU;
      let rr = r;
      if (petal) rr *= 1 + petal.amp * Math.cos(petal.n * a + (petal.phase || 0)) * (petal.rowFn ? petal.rowFn(j) : 1);
      return [x + Math.cos(a) * rr * sx, y + h, z + Math.sin(a) * rr * sz];
    }));
    const c = ref || [x, y + (profile[0][1] + profile[profile.length - 1][1]) / 2, z];
    return this.grid(rows, colorFn, {
      closed: true, ref: c,
      uvFn: uvFn || ((j, i) => [(i % seg) / seg, j / Math.max(1, profile.length - 1)]),
    });
  }
  // 다른 파트를 합친다(선택적 아핀: p' = t + ex*px + ey*py + ez*pz)
  merge(other, { t = [0, 0, 0], ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1] } = {}) {
    const base = this.pos.length / 3;
    const flip = dot(cross(ex, ey), ez) < 0;
    for (let i = 0; i < other.pos.length; i += 3) {
      const p = [other.pos[i], other.pos[i + 1], other.pos[i + 2]];
      const n = [other.nor[i], other.nor[i + 1], other.nor[i + 2]];
      this.pos.push(...add(t, add(add(mul(ex, p[0]), mul(ey, p[1])), mul(ez, p[2]))));
      this.nor.push(...norm(add(add(mul(ex, n[0]), mul(ey, n[1])), mul(ez, n[2]))));
    }
    for (let i = 0; i < other.col.length; i++) this.col.push(other.col[i]);
    for (let i = 0; i < other.uv.length; i++) this.uv.push(other.uv[i]);
    for (let i = 0; i < other.idx.length; i += 3) {
      const a = other.idx[i], b = other.idx[i + 1], c = other.idx[i + 2];
      this.idx.push(base + a, base + (flip ? c : b), base + (flip ? b : c));
    }
    return this;
  }
  // 법선 n 주위의 작은 돔(계패·단추·장식)
  dome(c, n, r, h, colorFn, { seg = 10, rings = 3 } = {}) {
    const nn = norm(n);
    const ref = Math.abs(nn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(ref, nn)), v = cross(nn, u);
    const rows = [];
    for (let j = 0; j <= rings; j++) {
      const t = (j / rings) * PI * 0.5;
      rows.push(Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * TAU;
        const rr = Math.sin(t) * r, hh = Math.cos(t) * h;
        return add(c, add(add(mul(u, Math.cos(a) * rr), mul(v, Math.sin(a) * rr)), mul(nn, hh)));
      }));
    }
    return this.grid(rows, (j, i, p) => (typeof colorFn === "function" ? colorFn(j, i, p, j / rings) : colorFn), {
      closed: true, ref: add(c, mul(nn, -0.02)),
      uvFn: (j, i) => [(i % seg) / seg, j / rings],
    });
  }
  // 모서리를 깎은 상자 (밑창·장식)
  rbox(w, h, d, bevel, colorFn, x = 0, y = 0, z = 0, rot = null) {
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
    return this.loft([ring(-h / 2, b), ring(-h / 2 + b, 0), ring(h / 2 - b, 0), ring(h / 2, b)], colorFn, { ref: [x, y, z] });
  }
  // 모든 정점 이동
  translate(t) { for (let i = 0; i < this.pos.length; i += 3) { this.pos[i] += t[0]; this.pos[i + 1] += t[1]; this.pos[i + 2] += t[2]; } return this; }
  // 모든 정점 색조(linear 배수)
  shade(f) { for (let i = 0; i < this.col.length; i++) this.col[i] = clamp(this.col[i] * f, 0, 1); return this; }
}

// ---------- 인체 비례 상수 ----------
const FLOOR_Y = 0;
const CROWN_Y = 1.862;              // 머리끝 높이 (약 6.8등신)
const HEAD_C = [0, 1.735, 0.008];   // 머리 중심(머리 로컬 원점)
const HEAD_TILT = 0.065;            // 고개를 살짝 숙임 (rad, +X)
const H = (p) => add(rotate(p, [HEAD_TILT, 0, 0]), HEAD_C);   // 머리 로컬 → 월드
const HN = (n) => rotate(n, [HEAD_TILT, 0, 0]);

// ---------- 피부/옷 색 ----------
const SKIN = C(0xd89e76);
const SKIN_SH = C(0xb8825f);
const WHITE_HAIR = C(0xddd6c6);

// ============================================================
//  머리 — 조각된 두개골 + 얼굴 부조 (단일 스무스 그리드)
// ============================================================
// [yLocal, 반폭 rx, 앞 깊이 rzf, 뒤 깊이 rzb]
const HEAD_PROF = [
  [-0.148, 0.027, 0.040, 0.029],
  [-0.132, 0.046, 0.067, 0.050],
  [-0.112, 0.060, 0.083, 0.069],
  [-0.090, 0.069, 0.090, 0.083],
  [-0.066, 0.0755, 0.094, 0.093],
  [-0.040, 0.0785, 0.095, 0.101],
  [-0.012, 0.0798, 0.0935, 0.106],
  [0.014, 0.0802, 0.0925, 0.107],
  [0.042, 0.0788, 0.0920, 0.105],
  [0.068, 0.0762, 0.0885, 0.098],
  [0.090, 0.0698, 0.0805, 0.087],
  [0.108, 0.0578, 0.0665, 0.071],
  [0.121, 0.0372, 0.0425, 0.045],
  [0.1275, 0.0120, 0.0140, 0.0150],
];
const HEAD_P = 0.90;
function headBase(θ, yl) {
  const [rx, rzf, rzb] = sample(HEAD_PROF, yl);
  const s = Math.sin(θ), c = Math.cos(θ);
  const sp = Math.sign(s) * Math.abs(s) ** HEAD_P, cp = Math.sign(c) * Math.abs(c) ** HEAD_P;
  return [rx * sp, yl, (c >= 0 ? rzf : rzb) * cp];
}
function headBaseZ(x, yl) {
  const [rx, rzf] = sample(HEAD_PROF, yl);
  const u = Math.min(1, Math.abs(x) / rx);
  const st = Math.pow(u, 1 / HEAD_P);
  const ct = Math.sqrt(Math.max(0, 1 - st * st));
  return rzf * Math.pow(ct, HEAD_P);
}
// 얼굴 부조(앞면). x=절대값 기준 대칭. 반환: 바깥(radial) 방향 변위(m)
function faceRelief(ax, y) {
  let d = 0;
  // 이마 볼록 + 미간(관골)
  d += 0.0030 * G(ax, 0.052) * G(y - 0.070, 0.030);
  // 눈썹 능선
  const browX = ax < 0.058 ? G(ax - 0.030, 0.030) + 0.5 * G(ax, 0.012)
    : G(ax - 0.072, 0.016);
  d += 0.0070 * browX * G(y - 0.047, 0.0105);
  d += 0.0032 * G(ax, 0.013) * G(y - 0.045, 0.012);
  // 안와(눈구덩이)
  d -= 0.0118 * G(ax - 0.0315, 0.0205) * G(y - 0.014, 0.0125);
  // 아래 눈두덩 지지
  d += 0.0022 * G(ax - 0.033, 0.024) * G(y - 0.0005, 0.0068);
  // 광대뼈
  d += 0.0072 * G(ax - 0.052, 0.021) * G(y + 0.020, 0.016);
  // 볼 함몰(나이)
  d -= 0.0034 * G(ax - 0.049, 0.018) * G(y + 0.058, 0.020);
  // 관자놀이
  d -= 0.0036 * G(ax - 0.071, 0.012) * G(y - 0.040, 0.022);
  // 콧대: y +0.042 → -0.012
  if (y > -0.032) {
    const t = clamp((0.042 - y) / 0.052, 0, 1);
    const rw = mix(0.0068, 0.0102, t);
    const cap = (y < 0.050 ? 1 : G(y - 0.050, 0.010)) * (y > -0.016 ? 1 : G(y + 0.016, 0.006));
    d += (0.0032 + 0.0095 * t) * G(ax, rw) * cap;
  }
  // 콧방울·콧등 끝
  d += 0.0168 * G(ax, 0.0108) * G(y + 0.0188, 0.0100);
  d += 0.0098 * G(ax - 0.0142, 0.0068) * G(y + 0.0246, 0.0068);
  // 콧구멍
  d -= 0.0038 * G(ax - 0.0088, 0.0040) * G(y + 0.0315, 0.0032);
  // 인중
  d -= 0.0022 * G(ax, 0.0033) * G(y + 0.041, 0.0055);
  d += 0.0012 * G(ax - 0.0055, 0.0028) * G(y + 0.043, 0.006);
  // 입술 + 미소 짓는 입선 (그리니어 커브)
  const lipMask = G(ax - 0.011, 0.0175);
  const yLine = -0.0640 + 0.0072 * Math.pow(clamp(ax / 0.026, 0, 1.25), 2);
  d += 0.0050 * lipMask * G(y + 0.0555, 0.0050);
  d -= 0.0048 * G(ax - 0.010, 0.0205) * G(y - yLine, 0.0021);
  d += 0.0060 * G(ax - 0.009, 0.0155) * G(y + 0.0728, 0.0058);
  d -= 0.0030 * G(ax, 0.016) * G(y + 0.0852, 0.0055);
  // 턱 + 턱 갈라짐
  d += 0.0068 * G(ax, 0.017) * G(y + 0.1010, 0.0125);
  d -= 0.0014 * G(ax, 0.004) * G(y + 0.1030, 0.008);
  // 입꼬리(미소 주름)
  d -= 0.0032 * G(ax - 0.0275, 0.0050) * G(y + 0.0565, 0.0058);
  // 팔자 주름
  const nlx = 0.019 + 0.021 * clamp((-0.030 - y) / 0.040, 0, 1);
  d -= 0.0034 * G(ax - nlx, 0.0048) * G(y + 0.050, 0.017);
  // 턱선 각(하악각)
  d += 0.0024 * G(ax - 0.058, 0.012) * G(y + 0.088, 0.016);
  // 이마 주름(아주 완만)
  d -= 0.0008 * G(ax, 0.050) * (G(y - 0.082, 0.0026) + G(y - 0.098, 0.0026));
  return d;
}
function faceVertex(θ, yl) {
  const b = headBase(θ, yl);
  const w = ss(-0.15, 0.55, Math.cos(θ));
  const d = faceRelief(Math.abs(b[0]), yl) * w;
  // 변위 방향: 대략 바깥(radial). 정면에서는 +Z, 옆으로 갈수록 X로.
  const dir = norm([Math.sin(θ) * 0.92, 0.0, Math.cos(θ) + 0.15]);
  return add(b, mul(dir, d));
}

function buildHeadParts() {
  // --- 머리 격자 ---
  const thetas = [];
  const N_SIDE = 13, N_FRONT = 40;
  for (let i = 0; i <= N_SIDE; i++) thetas.push(-PI + (PI - 1.30) * (i / N_SIDE));          // -π .. -1.30 (첫 열 = 뒤통수 이음매)
  for (let i = 1; i < N_FRONT; i++) thetas.push(-1.30 + (2.60 * i) / N_FRONT);               // -1.30 .. +1.30
  for (let i = 0; i <= N_SIDE; i++) thetas.push(1.30 + (PI - 1.30) * (i / N_SIDE));          // +1.30 .. +π (끝 열 = 첫 열과 같은 자리)
  const ys = [];
  const addYs = (a, b, n) => { for (let i = 0; i < n; i++) ys.push(mix(a, b, i / n)); };
  addYs(-0.148, -0.118, 7); addYs(-0.118, 0.104, 34); addYs(0.104, 0.1275, 6); ys.push(0.1275);
  const rows = ys.map((yl) => thetas.map((θ) => faceVertex(θ, yl)));
  const headCol = (j, i, p) => {
    const [x, yl] = [p[0], p[1]];
    const ax = Math.abs(x);
    // 정점색은 미세 AO 배수 (텍스처가 실제 살색)
    let ao = 1.0;
    ao -= 0.085 * G(ax - 0.0315, 0.023) * G(yl - 0.014, 0.015) * ss(0.2, 0.8, p[2] / 0.09);
    ao -= 0.060 * G(ax, 0.014) * G(yl + 0.031, 0.006) * ss(0.2, 0.8, p[2] / 0.09);
    ao -= 0.050 * G(ax, 0.020) * G(yl + 0.085, 0.006) * ss(0.2, 0.8, p[2] / 0.09);
    ao -= 0.075 * ss(-0.118, -0.150, yl);
    ao -= 0.045 * G(ax - 0.016, 0.010) * G(yl + 0.0565, 0.005);
    // 광대·이마는 살짝 밝게
    ao += 0.020 * G(ax - 0.050, 0.022) * G(yl + 0.020, 0.015);
    ao += 0.015 * G(ax, 0.045) * G(yl - 0.074, 0.022);
    return [clamp(ao, 0, 1) * 1.0, clamp(ao, 0, 1) * 0.995, clamp(ao, 0, 1) * 0.985];
  };
  const head = new PartUV("head");
  head.grid(rows, headCol, {
    ref: [0, 0, 0],
    uvFn: (j, i, p) => [0.5 + Math.atan2(p[0], p[2]) / TAU, (p[1] - (-0.148)) / (0.1275 + 0.148)],
  });

  // --- 목 (머리 로컬과 별도, 월드 좌표로 생성) ---
  const neck = new PartUV("neck");
  const neckPath = [[0, 1.448, -0.014], [0, 1.492, -0.010], [0, 1.535, -0.004], [0, 1.572, 0.002], [0, 1.602, 0.006]];
  neck.tube(neckPath, [[0.066, 0.062], [0.061, 0.058], [0.056, 0.054], [0.052, 0.052], [0.050, 0.052]], (j, i, p) => {
    const f = 0.88 + 0.10 * ss(1.45, 1.55, p[1]) - 0.10 * G(Math.abs(p[0]), 0.02) * G(p[1] - 1.50, 0.02);
    return mulC(SKIN, f);
  }, { seg: 16, ref: [1, 0, 0], caps: false, vMeter: 0.05, uRep: 2 });

  // --- 귀 (머리 로컬) ---
  const ears = new PartUV("ears");
  for (const s of [-1, 1]) {
    const cEar = mulC(SKIN, 0.96), cEarD = mulC(SKIN, 0.80), cEarL = mulC(SKIN, 1.02);
    // 귓바퀴 테두리(헬릭스)
    const helix = spline([
      [s * 0.0745, 0.058, 0.008], [s * 0.0825, 0.063, 0.002], [s * 0.0870, 0.051, -0.010],
      [s * 0.0875, 0.031, -0.016], [s * 0.0850, 0.010, -0.010], [s * 0.0820, -0.006, 0.000],
    ], 3);
    ears.tube(helix, [[0.0052, 0.0062], [0.0054, 0.0064], [0.0050, 0.0060], [0.0048, 0.0058], [0.0052, 0.0062]], cEar, { seg: 5, ref: [0, 0, 1], vMeter: 0.03, uRep: 1 });
    // 대이륜(안쪽 능선)
    const anti = spline([[s * 0.0805, 0.051, 0.001], [s * 0.0840, 0.037, -0.004], [s * 0.0830, 0.019, 0.000]], 2);
    ears.tube(anti, 0.0026, cEarD, { seg: 5, ref: [0, 0, 1], vMeter: 0.03 });
    // 귓속 오목판(콘카) — 헬릭스 안쪽을 채우는 살판
    ears.blob([s * 0.0800, 0.029, -0.003], 0.0042, 0.024, 0.011, mulC(SKIN, 0.90), { seg: 8, rings: 5 });
    // 이주(트라구스)
    ears.blob([s * 0.0775, 0.021, 0.009], 0.0040, 0.0065, 0.0048, cEar, { seg: 5, rings: 3 });
    // 처진 긴 귓불 (복덕의 상징)
    const lobe = spline([[s * 0.0780, -0.004, 0.002], [s * 0.0800, -0.020, 0.002], [s * 0.0795, -0.036, 0.004], [s * 0.0770, -0.048, 0.006]], 2);
    ears.tube(lobe, [[0.0078, 0.0098], [0.0090, 0.0105], [0.0086, 0.0096], [0.0072, 0.0080], [0.0052, 0.0056], [0.0018, 0.0018]], cEarL, { seg: 7, ref: [1, 0, 0], vMeter: 0.03 });
  }

  // --- 눈 ---
  const eyes = new PartUV("eyes_white");
  const irisP = new PartUV("iris");
  const glintP = new PartUV("glint");
  const lids = new PartUV("lids");
  const lashes = new PartUV("lashes");
  for (const s of [-1, 1]) {
    const ex = s * 0.0315, ey = 0.0145;
    const baseZ = headBaseZ(0.0315, ey);
    const eyeZ = baseZ - 0.0108;           // 안와 안쪽에 자리잡은 안구
    const R = 0.0110;
    const O = [ex, ey, eyeZ];
    // 흰자
    eyes.blob(O, R, R, R, 0xe4d7c4, { seg: 10, rings: 7, uvFn: (j, i) => [(i % 10) / 10, j / 7] });
    // 홍채: 앞으로 살짝 내민 둥근 판 (재질 iris + 방사형 텍스처)
    const ir = 0.0058;
    const ic = [ex, ey + 0.0010, eyeZ + R - 0.0012];
    const rowsI = [];
    const nR = 3, nA = 14;
    for (let r = 0; r <= nR; r++) {
      const rr = (r / nR) * ir;
      rowsI.push(Array.from({ length: nA + 1 }, (_, k) => {
        const a = (k / nA) * TAU;
        const bulge = Math.sqrt(Math.max(0, 1 - (rr / (ir * 1.02)) ** 2)) * 0.0014;
        return [ic[0] + Math.cos(a) * rr, ic[1] + Math.sin(a) * rr, ic[2] + bulge];
      }));
    }
    irisP.grid(rowsI, 0xffffff, {
      ref: [ic[0], ic[1], ic[2] - 0.05],
      uvFn: (j, i, p) => [0.5 + (p[0] - ic[0]) / (2 * ir), 0.5 + (p[1] - ic[1]) / (2 * ir)],
    });
    // 각막 하이라이트 (작은 흰 점 2개)
    glintP.blob([ic[0] - s * 0.0016, ic[1] + 0.0020, ic[2] + 0.0018], 0.00095, 0.00095, 0.00045, 0xffffff, { seg: 5, rings: 3 });
    glintP.blob([ic[0] + s * 0.0019, ic[1] - 0.0014, ic[2] + 0.0016], 0.00045, 0.00045, 0.00025, 0xffffff, { seg: 4, rings: 2 });

    // 눈꺼풀: 반쯤 감은 부드러운 곡면 껍질
    const Rl = R + 0.0014;
    const lidPt = (a, phi) => [O[0] + Math.sin(a) * Math.cos(phi) * Rl, O[1] + Math.sin(phi) * Rl, O[2] + Math.cos(a) * Math.cos(phi) * Rl];
    const aMax = 0.76, NA = 10, NP = 4;
    const edgeU = (a) => 0.070 + 0.60 * Math.pow(Math.abs(a) / aMax, 1.7);
    const edgeL = (a) => -0.170 + 0.50 * Math.pow(Math.abs(a) / 0.70, 1.8);
    const rowsU = [], rowsL = [];
    for (let j = 0; j <= NP; j++) {
      rowsU.push(Array.from({ length: NA + 1 }, (_, i) => {
        const a = mix(-aMax, aMax, i / NA);
        const e = edgeU(a), top = 1.22;
        return lidPt(a, mix(e, top, j / NP));
      }));
    }
    for (let j = 0; j <= NP; j++) {
      rowsL.push(Array.from({ length: NA + 1 }, (_, i) => {
        const a = mix(-0.70, 0.70, i / NA);
        const e = edgeL(a);
        return lidPt(a, mix(-1.15, e, j / NP));
      }));
    }
    const lidCol = (j, i, p) => {
      const f = 0.86 + 0.12 * ss(0, NP, j); // 가장자리는 살짝 그늘
      return mulC(SKIN, f);
    };
    lids.grid(rowsU, lidCol, { ref: [O[0], O[1], O[2] - 0.05] });
    lids.grid(rowsL, (j, i) => mulC(SKIN, 0.88 + 0.08 * (1 - j / NP)), { ref: [O[0], O[1], O[2] - 0.05] });
    // 속눈썹 라인 (위 눈꺼풀 가장자리)
    const lashPath = [];
    for (let i = 0; i <= 14; i++) {
      const a = mix(-aMax, aMax, i / 14);
      const p = lidPt(a, edgeU(a) + 0.004);
      lashPath.push([p[0], p[1], p[2] + 0.0004]);
    }
    lashes.tube(lashPath, [[0.0004, 0.0005], [0.0008, 0.0007], [0.0009, 0.0008], [0.0005, 0.0005]], C(0x2a1a12, 0.85), { seg: 5, ref: [0, 0, 1], vMeter: 0.03 });
  }

  // --- 계패(계율 상흔 6점: 2줄×3개) — 정수리 앞쪽 ---
  const scars = new PartUV("scars");
  for (const [row, yl] of [[0, 0.1005], [1, 0.1120]]) {
    for (const t of [-0.46, 0, 0.46]) {
      const p = faceVertex(t, yl);
      const n = norm([p[0], p[1] + 0.02, p[2]]);
      const c = add(p, mul(n, 0.0006));
      scars.dome(c, n, 0.0052, 0.0017, (j, i, q, rho) => (rho > 0.70 ? C(0xb47a66) : C(0xedc5ac)), { seg: 10, rings: 3 });
    }
  }

  // --- 눈썹(흰 장미: 길게 밖으로 처지는 눈썹) ---
  const brows = new PartUV("brows");
  const faceP = (x, yl, lift = 0.004) => {
    const [rx] = sample(HEAD_PROF, yl);
    const xx = Math.sign(x) * Math.min(Math.abs(x), 0.955 * rx);
    const θ = Math.sign(xx) * Math.asin(clamp(Math.pow(Math.abs(xx) / rx, 1 / HEAD_P), 0, 1));
    const p = faceVertex(θ, yl);
    const dir = norm([Math.sin(θ), 0.08, Math.cos(θ)]);
    return add(p, mul(dir, lift));
  };
  for (const s of [-1, 1]) {
    const strands = [
      { pts: [[0.009, 0.0545], [0.025, 0.0635], [0.044, 0.0665], [0.061, 0.0620], [0.072, 0.0525], [0.079, 0.0405]], r: [0.0020, 0.0030, 0.0034, 0.0031, 0.0024, 0.0007], lift: 0.0022 },
      { pts: [[0.017, 0.0500], [0.038, 0.0590], [0.058, 0.0605], [0.072, 0.0515], [0.081, 0.0385]], r: [0.0015, 0.0025, 0.0026, 0.0020, 0.0006], lift: 0.0034 },
      { pts: [[0.007, 0.0590], [0.021, 0.0648], [0.035, 0.0668]], r: [0.0016, 0.0021, 0.0007], lift: 0.0028 },
      { pts: [[0.026, 0.0660], [0.044, 0.0684], [0.060, 0.0640]], r: [0.0014, 0.0019, 0.0006], lift: 0.0030 },
      { pts: [[0.048, 0.0656], [0.064, 0.0612], [0.075, 0.0508]], r: [0.0014, 0.0017, 0.0005], lift: 0.0026 },
    ];
    for (const st of strands) {
      const path = spline(st.pts.map(([x, yl]) => faceP(s * x, yl, st.lift)), 3);
      brows.tube(path, st.r, (j) => lerpC(C(0xd2cabb), C(0xa69d8a), (j / path.length) * 0.6), { seg: 5, ref: [1, 0, 0], vMeter: 0.022 });
    }
  }

  // --- 콧수염(흰 수염: 콧방울 양쪽에서 입꼬리 밖으로 처지며 흐름) ---
  const stache = new PartUV("mustache");
  for (const s of [-1, 1]) {
    const strands = [
      { pts: [[0.0025, -0.0365], [0.015, -0.0400], [0.027, -0.0470], [0.0335, -0.0570], [0.0365, -0.0700], [0.0360, -0.0850], [0.0335, -0.0970]], r: [0.0016, 0.0026, 0.0031, 0.0030, 0.0024, 0.0015, 0.0005], lift: 0.0026 },
      { pts: [[0.0060, -0.0385], [0.020, -0.0435], [0.0305, -0.0515], [0.0350, -0.0620], [0.0360, -0.0760], [0.0345, -0.0890]], r: [0.0013, 0.0021, 0.0024, 0.0021, 0.0014, 0.0005], lift: 0.0040 },
      { pts: [[0.0010, -0.0390], [0.0080, -0.0415], [0.0160, -0.0425]], r: [0.0014, 0.0017, 0.0006], lift: 0.0032 },
    ];
    for (const st of strands) {
      const path = spline(st.pts.map(([x, yl]) => faceP(s * x, yl, st.lift)), 3);
      stache.tube(path, st.r, (j) => lerpC(C(0xd9d2c2), C(0xb5ad9c), (j / path.length) * 0.55), { seg: 5, ref: [1, 0, 0], vMeter: 0.022 });
    }
  }
  return { head, neck, ears, eyes, irisP, glintP, lids, lashes, scars, brows, stache, faceP };
}

// ---------- 머리 부품을 머리 노드 좌표(목 피벗 기준)로 ----------
const HEAD_PIVOT = [0, 1.545, 0.0]; // 목 윗부분(고개 끄덕임 피벗)

// ============================================================
//  몸통·옷 표면 함수
// ============================================================
const TORSO_P = 0.88;
// [y, 반폭 rx, 앞 깊이 rzf, 뒤 깊이 rzb]
const TORSO = [
  [0.985, 0.170, 0.131, 0.133],
  [1.030, 0.162, 0.126, 0.124],
  [1.075, 0.164, 0.128, 0.124],
  [1.130, 0.173, 0.134, 0.129],
  [1.200, 0.187, 0.143, 0.133],
  [1.270, 0.199, 0.147, 0.136],
  [1.330, 0.207, 0.144, 0.137],
  [1.390, 0.213, 0.135, 0.133],
  [1.440, 0.213, 0.121, 0.125],
  [1.475, 0.197, 0.107, 0.113],
  [1.505, 0.161, 0.089, 0.095],
  [1.530, 0.110, 0.071, 0.077],
  [1.552, 0.064, 0.057, 0.061],
];
function torsoPt(theta, y, off = 0) {
  const [rx, rzf, rzb] = sample(TORSO, y);
  const s = Math.sin(theta), c = Math.cos(theta);
  const sp = Math.sign(s) * Math.abs(s) ** TORSO_P, cp = Math.sign(c) * Math.abs(c) ** TORSO_P;
  return [(rx + off) * sp, y, (c >= 0 ? rzf + off : rzb + off) * cp];
}
function torsoFrontZ(x, y, off = 0) {
  const [rx, rzf] = sample(TORSO, y);
  const R = rx + off, Z = rzf + off;
  const u = Math.min(1, Math.abs(x) / R);
  const st = Math.min(1, Math.pow(u, 1 / TORSO_P));
  return Z * Math.pow(Math.sqrt(Math.max(0, 1 - st * st)), TORSO_P);
}
function torsoXY(x, y, off = 0) {
  const [rx] = sample(TORSO, y);
  const R = rx + off;
  const u = Math.min(1, Math.abs(x) / R);
  const st = Math.min(1, Math.pow(u, 1 / TORSO_P));
  const θ = Math.sign(x) * Math.asin(st);
  return torsoPt(θ, y, off);
}
function torsoNormal(theta, y) {
  const e = 0.02;
  const p = torsoPt(theta, y, 0);
  const pθ = torsoPt(theta + e, y, 0);
  const pyH = torsoPt(theta, Math.min(1.5515, y + e * 0.5), 0);
  const pyL = torsoPt(theta, Math.max(0.986, y - e * 0.5), 0);
  let n = cross(sub(pθ, p), sub(pyH, pyL));
  if (dot(n, [p[0], 0, p[2]]) < 0) n = mul(n, -1);
  return norm(n);
}
// 치마(아래도포) 표면: t 0(허리)=1(자락)
function skirtPt(theta, t, off = 0) {
  const k = Math.pow(clamp(t, 0, 1), 0.92);
  let rx = mix(0.162, 0.322, k), rzf = mix(0.126, 0.288, k), rzb = mix(0.126, 0.302, k);
  const fa = Math.pow(clamp(t, 0, 1), 1.25);
  const fold = 1 + fa * (0.050 * Math.cos(9 * theta + 0.6) + 0.026 * Math.cos(5 * theta - 1.1) + 0.034 * Math.cos(2 * theta + 0.9 + 0.7 * t));
  rx = rx * fold + off; rzf = rzf * fold + off; rzb = rzb * fold + off;
  const s = Math.sin(theta), c = Math.cos(theta);
  const X = rx * Math.sign(s) * Math.abs(s) ** 0.95;
  let Z = (c >= 0 ? rzf : rzb) * Math.sign(c) * Math.abs(c) ** 0.95;
  const Y = mix(1.03, 0.145, t) + 0.014 * t * Math.cos(3 * theta + 0.5) - 0.012 * t * t * 0; // 자락 물결
  Z += -0.012 * t * t;
  return [X, Y, Z];
}
// 하반신 표면 (y>=1.03 이면 몸통, 아래면 치마)
function bodyPt(theta, y, off = 0) {
  if (y >= 1.03) return torsoPt(theta, y, off);
  return skirtPt(theta, (1.03 - y) / (1.03 - 0.145), off);
}
function bodyNormal(theta, y) {
  const e = 0.02;
  const p = bodyPt(theta, y, 0);
  const pθ = bodyPt(theta + e, y, 0);
  const pyH = bodyPt(theta, y + e * 0.5, 0), pyL = bodyPt(theta, y - e * 0.5, 0);
  let n = cross(sub(pθ, p), sub(pyH, pyL));
  if (dot(n, [p[0], 0, p[2]]) < 0) n = mul(n, -1);
  return norm(n);
}
function bodyFrontZ(x, y, off = 0) {
  if (y >= 1.03) return torsoFrontZ(x, y, off);
  // 스커트 정면 z 를 수치적으로
  const t = (1.03 - y) / (1.03 - 0.145);
  let best = 0;
  for (let k = 0; k <= 200; k++) {
    const th = -1.2 + (2.4 * k) / 200;
    const p = skirtPt(th, t, off);
    if (p[0] <= x) { best = Math.max(best, p[2]); }
  }
  return best;
}

// 곡면 위의 띠(세로 3열, 가운데만 들린 능선)
function flatRibbon(part, pts, normals, width, thick, colorFn, { uvScale = 0.05, ref = null } = {}) {
  const n = pts.length;
  const arc = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(...sub(pts[i], pts[i - 1])));
  const rows = pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const nn = norm(normals[i]);
    let b = cross(nn, t);
    if (Math.hypot(...b) < 1e-6) b = [1, 0, 0];
    b = norm(b);
    return [add(add(p, mul(b, -width / 2)), mul(nn, 0.0008)), add(p, mul(nn, thick)), add(add(p, mul(b, width / 2)), mul(nn, 0.0008))];
  });
  return part.grid(rows, colorFn, { uvFn: (j, i, p) => [arc[j] / uvScale, i * 0.15], ref });
}

// 색 팔레트
const OCHRE = C(0x98602c);         // 승복 황갈색
const OCHRE_D = C(0x77481b);
const OCHRE_L = C(0xac7440);
const IVORY = C(0xd9cfb8);         // 속옷/깃
const CRIMSON = C(0x8c1b17);       // 가사 진홍
const CRIMSON_L = C(0xa4261f);
const GOLD_BROCADE = C(0xc9963e);
const SLATE = C(0x3c3b44);         // 바지
const SASH_C = C(0x7e4c1e);

// ============================================================
//  몸통 + 깃 + 띠 + 치마 + 바지 + 신발
// ============================================================
function buildTorsoPart(faceP) {
  // 1) 몸통 승복
  const torso = new PartUV("torso");
  const ys = [0.985, 1.005, 1.03, 1.06, 1.095, 1.14, 1.19, 1.24, 1.29, 1.34, 1.385, 1.425, 1.462, 1.492, 1.515, 1.535, 1.552];
  const NS = 40;
  const rows = ys.map((y) => Array.from({ length: NS }, (_, i) => torsoPt((i / NS) * TAU, y, 0)));
  torso.grid(rows, (j, i, p) => {
    const y = p[1];
    let f = 0.94;
    f -= 0.14 * ss(1.36, 1.46, Math.abs(p[0])) * ss(1.40, 1.20, y);       // 겨드랑이 그늘
    f -= 0.08 * ss(1.20, 0.99, y) * (0.6 + 0.4 * ss(0.05, 0.15, Math.abs(p[0]))); // 허리 아래
    f += 0.07 * G(Math.abs(p[0]) - 0.06, 0.09) * G(y - 1.30, 0.10) * ss(0, 0.1, p[2]); // 가슴 밝게
    f += 0.04 * G(y - 1.03, 0.06) * (p[2] < 0 ? 0.5 : 0);
    const c = lerpC(OCHRE, OCHRE_L, ss(0.95, 1.05, f));
    return mulC(c, clamp(f, 0.55, 1.12));
  }, {
    ref: [0, 1.2, 0],
    uvFn: (j, i, p) => [(i / NS) * 20, p[1] / 0.05],
  });

  // 2) 겹깃 (교령): 겉깃(승복색) + 속깃(아이보리)
  const collar = new PartUV("collar");
  const ribbonXY = (part, pts, width, colorFn, off) => {
    const path = spline(pts.map(([x, y]) => torsoXY(x, y, off)), 4);
    const normals = path.map((p) => torsoNormal(Math.atan2(p[0], p[2]) * 0, p[1]));
    // 정규식을 쓰면 반폭이 다르므로 x 부호로 각도를 구해 법선을 계산
    const nn = path.map((p) => {
      const [rx] = sample(TORSO, p[1]);
      const st = Math.pow(Math.min(1, Math.abs(p[0]) / (rx + off)), 1 / TORSO_P);
      return torsoNormal(Math.sign(p[0]) * Math.asin(st), p[1]);
    });
    return flatRibbon(part, path, nn, width, 0.0075, colorFn, { ref: [0, 1.2, 0] });
  };
  // 왼깃이 오른쪽으로 여며진다 (우임)
  ribbonXY(collar, [[0.050, 1.548], [0.040, 1.505], [0.020, 1.462], [0.002, 1.432]], 0.046, (j, i) => mulC(OCHRE_D, i === 1 ? 0.92 : 0.82), 0.010);
  ribbonXY(collar, [[-0.054, 1.548], [-0.042, 1.498], [-0.018, 1.440], [0.016, 1.384], [0.052, 1.330], [0.086, 1.286]], 0.052, (j, i) => mulC(OCHRE_D, i === 1 ? 0.96 : 0.84), 0.012);
  // 속깃(아이보리, 목에 더 가깝게)
  const inner = new PartUV("collar_inner");
  ribbonXY(inner, [[0.042, 1.550], [0.030, 1.512], [0.010, 1.470], [-0.008, 1.440]], 0.030, (j, i) => mulC(IVORY, i === 1 ? 1.0 : 0.88), 0.016);
  ribbonXY(inner, [[-0.044, 1.550], [-0.030, 1.505], [-0.006, 1.452], [0.026, 1.402], [0.056, 1.356]], 0.032, (j, i) => mulC(IVORY, i === 1 ? 1.0 : 0.88), 0.018);

  // 3) 띠(허리띠) + 매듭 + 자락
  const sash = new PartUV("sash");
  const sy = [0.996, 1.004, 1.020, 1.040, 1.058, 1.072, 1.080];
  const sr = [0.008, 0.013, 0.016, 0.016, 0.015, 0.012, 0.007];
  const sRows = sy.map((y, j) => Array.from({ length: 44 }, (_, i) => torsoPt((i / 44) * TAU, y, sr[j])));
  sash.grid(sRows, (j, i, p) => mulC(SASH_C, 0.80 + 0.22 * (i % 2 ? 1 : 0.72) * (0.7 + 0.3 * j / 6) + 0.06 * ss(0, 0.12, p[2])), { ref: [0, 1.04, 0], uvFn: (j, i, p) => [(i / 44) * 14, p[1] / 0.05] });
  // 매듭(앞 왼쪽 옆구리 — 가사 앞자락 밖)
  const knotXY = [-0.134, 1.036];
  const kp = torsoXY(knotXY[0], knotXY[1], 0.030);
  sash.blob(kp, 0.040, 0.032, 0.026, (j, i, p) => mulC(SASH_C, 0.86 + 0.14 * G(p[1] - kp[1] + 0.01, 0.02)), { seg: 12, rings: 6 });
  // 매듭 감은 띠
  sash.tube([[kp[0] - 0.036, kp[1] + 0.020, kp[2] + 0.016], [kp[0], kp[1] + 0.030, kp[2] + 0.024], [kp[0] + 0.034, kp[1] + 0.018, kp[2] + 0.016]], [[0.012, 0.008], [0.014, 0.009], [0.012, 0.008]], mulC(SASH_C, 0.92), { seg: 8, ref: [0, 0, 1], vMeter: 0.04 });
  return { torso, collar, inner, sash, knotPt: kp };
}

// 띠 자락 두 가닥 (스커트 표면을 따라 늘어짐) — 흔들림 노드로 분리
function buildSashTails(knotPt) {
  const mk = (x0, x1, yEnd, w, phase) => {
    const part = new PartUV("sash_tail");
    const pts = [], nrm = [];
    const yStart = 1.012, n = 12;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = mix(yStart, yEnd, t);
      const x = mix(x0, x1, t) + 0.010 * Math.sin(t * 7 + phase) * t;
      const z = bodyFrontZ(x, Math.max(0.15, y), 0.034 + 0.008 * Math.sin(t * 5 + phase));
      pts.push([x, y, z]);
      nrm.push(norm([x * 0.7, 0, 1]));
    }
    flatRibbon(part, pts, nrm, w, 0.006, (j, i) => {
      const t = j / n;
      const tip = t > 0.86;
      if (tip) return mulC(GOLD_BROCADE, i === 1 ? 1.0 : 0.8);
      return mulC(SASH_C, (i === 1 ? 1.0 : 0.82) * (0.9 + 0.1 * Math.cos(t * 9 + phase)));
    }, { uvScale: 0.05, ref: [0, 0.9, 0] });
    return part;
  };
  return [mk(-0.140, -0.118, 0.660, 0.050, 0.4), mk(-0.150, -0.138, 0.585, 0.044, 2.1)];
}

// 치마(아래도포)
function buildSkirtPart() {
  const skirt = new PartUV("skirt");
  const NS = 60;
  const ts = [0, 0.06, 0.13, 0.21, 0.30, 0.40, 0.50, 0.60, 0.70, 0.79, 0.87, 0.925, 0.965, 0.988, 1.0];
  const rows = ts.map((t) => Array.from({ length: NS }, (_, i) => skirtPt((i / NS) * TAU, t, 0)));
  skirt.grid(rows, (j, i, p) => {
    const th = (i / NS) * TAU - PI;
    const foldShade = 0.5 + 0.5 * Math.cos(9 * th + 0.6);
    let f = 0.86 + 0.16 * ss(-0.02, 0.1, p[2]) - 0.12 * (1 - foldShade) * ts[j];
    f += 0.05 * G(ts[j] - 0.3, 0.25) * ss(0.0, 0.15, p[2]);
    const c = lerpC(OCHRE, OCHRE_L, clamp((f - 0.7) * 0.9, 0, 1));
    let cc = mulC(c, clamp(f, 0.55, 1.1));
    if (ts[j] > 0.935) cc = mulC(lerpC(OCHRE_D, GOLD_BROCADE, 0.22), 0.92); // 자락 단
    return cc;
  }, {
    ref: [0, 0.5, 0],
    uvFn: (j, i, p) => [(i / NS) * 26, p[1] / 0.05],
  });
  // 앞섶 겹침 선(살짝 도드라진 세로 띠)
  const seam = new PartUV("skirt_seam");
  const pts = [], nrm = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const p = skirtPt(-0.48, t, 0.007);
    pts.push(p);
    const p2 = skirtPt(-0.48, t, 0);
    nrm.push(norm([p2[0], 0, p2[2]]));
  }
  flatRibbon(seam, pts, nrm, 0.05, 0.006, (j, i) => mulC(OCHRE_D, i === 1 ? 1.05 : 0.85), { ref: [0, 0.5, 0] });
  return { skirt, seam };
}

// 바지 자락 + 승혜(스님 신발)
function buildLegsAndShoes() {
  const legs = new PartUV("trousers");
  for (const s of [-1, 1]) {
    legs.tube([[s * 0.090, 0.95, 0.004], [s * 0.094, 0.55, 0.006], [s * 0.097, 0.20, 0.008], [s * 0.098, 0.072, 0.012]],
      [0.088, 0.082, 0.072, 0.066], (j, i, p) => mulC(SLATE, 0.86 + 0.14 * ss(0.1, 0.5, p[1])), { seg: 12, ref: [1, 0, 0], caps: false, vMeter: 0.05, uRep: 2 });
  }
  const shoes = new PartUV("shoes");
  for (const s of [-1, 1]) {
    const yaw = s * 0.17;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const fx = s * 0.100, fz = 0.018;
    const T = (p) => [fx + p[0] * cs + p[2] * sn, p[1], fz - p[0] * sn + p[2] * cs];
    const tmp = new PartUV("shoe");
    // 밑창
    tmp.rbox(0.094, 0.022, 0.255, 0.012, (j, i, p) => mulC(C(0x5e4f3e), 0.92), 0, 0.014, 0.045);
    // 갑피: 발등 아치를 따라 로프트
    const secs = [
      [-0.082, 0.038, 0.062], [-0.066, 0.044, 0.086], [-0.030, 0.047, 0.090], [0.015, 0.049, 0.078],
      [0.060, 0.049, 0.066], [0.105, 0.044, 0.056], [0.145, 0.033, 0.052], [0.172, 0.020, 0.058], [0.186, 0.009, 0.070],
    ];
    const N = 14;
    const rows = secs.map(([z, hw, h]) => Array.from({ length: N }, (_, k) => {
      const a = (k / N) * TAU;
      const cx = Math.cos(a), sy = Math.sin(a);
      const x = hw * Math.sign(cx) * Math.abs(cx) ** 0.8;
      let y = 0.026 + h * 0.5 + (h * 0.5) * Math.sign(sy) * Math.abs(sy) ** 0.8;
      y = Math.max(0.024, y);
      return [x, y, z];
    }));
    tmp.grid(rows, (j, i, p) => {
      let f = 0.9 + 0.1 * ss(0.02, 0.07, p[1]) - 0.14 * ss(0.10, 0.17, p[2]);
      if (p[2] > 0.15) f *= 0.9;
      return mulC(lerpC(C(0x8b7552), C(0xa8926a), 0.35 + 0.35 * f), clamp(f, 0.55, 1.05));
    }, { ref: [0, 0.05, 0.05], uvFn: (j, i, p) => [p[2] / 0.035, p[0] / 0.035] });
    // 발목 밴드(자락 밑에 숨는 부분)
    tmp.tube([[0, 0.07, -0.045], [0, 0.13, -0.050]], [[0.042, 0.046], [0.044, 0.048]], mulC(C(0x4a4038), 0.9), { seg: 12, ref: [1, 0, 0], caps: false, vMeter: 0.04 });
    // 발등 끈
    tmp.tube([[-0.046, 0.060, 0.030], [0, 0.074, 0.038], [0.046, 0.060, 0.030]], [[0.008, 0.004]], mulC(C(0x5e4f3e), 0.9), { seg: 6, ref: [0, 1, 0], vMeter: 0.04 });
    // 변환(발 회전 + 위치) — 정점 직접 변환
    for (let i = 0; i < tmp.pos.length; i += 3) {
      const q = T([tmp.pos[i], tmp.pos[i + 1], tmp.pos[i + 2]]);
      tmp.pos[i] = q[0]; tmp.pos[i + 1] = q[1]; tmp.pos[i + 2] = q[2];
      const n0 = [tmp.nor[i], tmp.nor[i + 1], tmp.nor[i + 2]];
      tmp.nor[i] = n0[0] * cs + n0[2] * sn; tmp.nor[i + 2] = -n0[0] * sn + n0[2] * cs;
    }
    shoes.merge(tmp);
  }
  return { legs, shoes };
}

// ============================================================
//  가사(금란가사): 대각선 띠 + 앞뒤 자락 + 금박 테두리/전답 격자
// ============================================================
const KASAYA = {
  yC: (phi) => 1.272 - 0.232 * Math.sin(phi),   // phi=-π/2(왼어깨) 1.504, +π/2(오른쪽 겨드랑이) 1.040
  half: 0.100,
};
function kasayaBandY(phi, s) {
  const yc = KASAYA.yC(phi);
  const yTop = Math.min(yc + KASAYA.half, 1.5495);
  const yBot = Math.max(yc - KASAYA.half, 0.996);
  return { y: mix(yTop, yBot, (s + 1) / 2), yTop, yBot };
}
function buildKasaya() {
  const silk = new PartUV("kasaya_band");
  const trim = new PartUV("kasaya_trim");
  const NP = 48;
  const outerCols = [-1, -0.72, -0.42, -0.14, 0.14, 0.42, 0.72, 1];
  const innerCols = [1, 0.66, 0.30, -0.06, -0.45, -1];
  const rows = [];
  for (let j = 0; j <= NP; j++) {
    const phi = -PI + (TAU * j) / NP;
    const ring = [];
    for (const s of outerCols) {
      const { y } = kasayaBandY(phi, s);
      const p = torsoPt(phi, y, 0.021);
      ring.push(p);
    }
    for (const s of innerCols) {
      const { y } = kasayaBandY(phi, s);
      ring.push(torsoPt(phi, y, 0.010));
    }
    rows.push(ring);
  }
  const Cc = rows[0].length;
  // uv: u = phi 둘레(타일), v = 띠 폭 방향
  silk.grid(rows, (j, i, p) => {
    const phi = -PI + (TAU * j) / NP;
    const outer = i < outerCols.length;
    let f = outer ? 0.90 + 0.13 * ss(-0.05, 0.12, p[2]) - 0.08 * Math.abs(Math.sin(phi)) : 0.55;
    f += 0.05 * Math.cos(phi * 5 + p[1] * 14);
    return mulC(lerpC(CRIMSON, CRIMSON_L, clamp((p[1] - 1.05) * 1.2, 0, 1) * 0.45), clamp(f, 0.5, 1.12));
  }, {
    closed: true, ref: [0, 1.25, 0],
    uvFn: (j, i, p) => {
      const phi = -PI + (TAU * j) / NP;
      if (i < outerCols.length) {
        const s = outerCols[Math.min(outerCols.length - 1, i)];
        const { y } = kasayaBandY(phi, s);
        return [(j / NP) * 13.5, (1.60 - y) / 0.085];
      }
      return [(j / NP) * 13.5, 100 + i * 0.2];
    },
  });

  // 금박 테두리(띠 위/아래 가장자리) + 세로 이음선 + 전답(격자) 가로선
  const bandCurve = (fn, s0, off = 0.0235, n = 56) => {
    const pts = [], nrm = [];
    for (let j = 0; j <= n; j++) {
      const phi = -PI + (TAU * j) / n;
      const { y } = kasayaBandY(phi, typeof s0 === "function" ? s0(phi) : s0);
      pts.push(torsoPt(phi, y, off));
      nrm.push(torsoNormal(phi, y));
    }
    return { pts, nrm };
  };
  for (const s of [-0.955, 0.955]) {
    const { pts, nrm } = bandCurve(null, s);
    flatRibbon(trim, pts, nrm, 0.024, 0.0065, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.08 : 0.84), { ref: [0, 1.25, 0] });
  }
  for (const s of [-0.34, 0.34]) {
    const { pts, nrm } = bandCurve(null, s, 0.0225);
    flatRibbon(trim, pts, nrm, 0.0075, 0.0035, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.0 : 0.78), { ref: [0, 1.25, 0] });
  }
  // 가로 이음선(전답): 13곳
  for (let k = 0; k < 13; k++) {
    const phi = -PI + (TAU * (k + 0.5)) / 13;
    const pts = [], nrm = [];
    for (let m = 0; m <= 8; m++) {
      const s = mix(-0.92, 0.92, m / 8);
      const { y } = kasayaBandY(phi, s);
      pts.push(torsoPt(phi, y, 0.0228));
      nrm.push(torsoNormal(phi, y));
    }
    flatRibbon(trim, pts, nrm, 0.0075, 0.0035, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.0 : 0.78), { ref: [0, 1.25, 0] });
  }
  // 가사 걸이 고리 (왼 어깨 앞 가슴) — 청동 반지 + 고리
  const clasp = new PartUV("clasp");
  {
    const cp = torsoXY(-0.086, 1.418, 0.034);
    const ring = [];
    for (let k = 0; k <= 20; k++) {
      const a = (k / 20) * TAU;
      ring.push([cp[0] + Math.cos(a) * 0.030, cp[1] + Math.sin(a) * 0.030 - 0.006, cp[2] + 0.004 + Math.sin(a * 1) * 0.002]);
    }
    clasp.tube(ring, 0.0055, (j, i) => mulC(C(0xc2913e), 0.85 + 0.2 * Math.max(0, Math.sin((j / 20) * TAU + 0.8))), { seg: 8, ref: [0, 0, 1], vMeter: 0.03, uRep: 1 });
    clasp.tube([[cp[0] - 0.010, cp[1] + 0.030, cp[2] + 0.002], [cp[0] - 0.018, cp[1] + 0.052, cp[2] - 0.008], [cp[0] - 0.010, cp[1] + 0.066, cp[2] - 0.012]], 0.0050, mulC(C(0xb9873a), 0.95), { seg: 6, ref: [0, 0, 1], vMeter: 0.03 });
  }

  // --- 앞자락 패널 (오른쪽 앞으로 늘어짐) ---
  const mkPanel = (th0, th1, yTop, yBotFn, name, foldPhase) => {
    const part = new PartUV(name);
    const NTH = 14, NT = 10;
    const P = (u, t, off) => {
      const th = mix(th0, th1, u);
      const yb = yBotFn(u);
      const y = mix(yTop, yb, t);
      const fold = 0.020 + 0.009 * Math.sin(3.3 * th + 2.5 * t + foldPhase) * t + 0.004 * Math.sin(7 * th + foldPhase) * t;
      return bodyPt(th, y, off + fold);
    };
    const rows = [];
    for (let j = 0; j <= NT; j++) rows.push(Array.from({ length: NTH + 1 }, (_, i) => P(i / NTH, j / NT, 0)));
    part.grid(rows, (j, i, p) => {
      const th = mix(th0, th1, i / NTH);
      let f = 0.88 + 0.14 * ss(-0.05, 0.14, p[2]) + 0.05 * Math.cos(th * 6 + j * 0.8 + foldPhase);
      f -= 0.07 * (j / NT);
      return mulC(lerpC(CRIMSON, CRIMSON_L, 0.35 * (0.5 + 0.5 * Math.cos(th * 4 + 1))), clamp(f, 0.55, 1.1));
    }, {
      ref: [0, 0.8, 0],
      uvFn: (j, i, p) => {
        const u = i / NTH, t = j / NT;
        const th = mix(th0, th1, u);
        const y = mix(yTop, yBotFn(u), t);
        return [th * 2.6 / 0.085 * 0.6, (1.60 - y) / 0.085];
      },
    });
    // 뒷면(안쪽)
    const rowsIn = [];
    for (let j = 0; j <= NT; j++) rowsIn.push(Array.from({ length: NTH + 1 }, (_, i) => P(i / NTH, j / NT, -0.006)));
    part.grid(rowsIn, mulC(CRIMSON, 0.45), { ref: [0, 0.8, 0] });
    // 테두리(금박)
    const edge = (ptFn, n) => { const pts = [], nrm = []; for (let k = 0; k <= n; k++) { const p = ptFn(k / n); pts.push(add(p, mul(norm([p[0], 0, p[2]]), 0.0035))); nrm.push(norm([p[0], 0, p[2]])); } return { pts, nrm }; };
    const trimP = new PartUV(name + "_trim");
    // 위/아래(
    for (const [t, w] of [[0.015, 0.024], [0.985, 0.024]]) {
      const { pts, nrm } = edge((u) => P(u, t, 0.001), NTH);
      flatRibbon(trimP, pts, nrm, w, 0.006, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.08 : 0.84), { ref: [0, 0.8, 0] });
    }
    // 좌/우 세로
    for (const [u, w] of [[0.012, 0.024], [0.988, 0.024]]) {
      const { pts, nrm } = edge((t) => P(u, t, 0.001), NT);
      flatRibbon(trimP, pts, nrm, w, 0.006, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.08 : 0.84), { ref: [0, 0.8, 0] });
    }
    // 전답 격자: 세로 2 + 가로 4
    for (const u of [0.34, 0.67]) {
      const { pts, nrm } = edge((t) => P(u, t, 0.0005), NT);
      flatRibbon(trimP, pts, nrm, 0.0075, 0.0035, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.0 : 0.78), { ref: [0, 0.8, 0] });
    }
    for (const t of [0.26, 0.50, 0.74]) {
      const { pts, nrm } = edge((u) => P(u, t, 0.0005), NTH);
      flatRibbon(trimP, pts, nrm, 0.0075, 0.0035, (j, i) => mulC(GOLD_BROCADE, i === 1 ? 1.0 : 0.78), { ref: [0, 0.8, 0] });
    }
    return { part, trimP };
  };
  // 앞자락: 앞-왼쪽(−0.42) ~ 오른쪽(+1.22), 밑단은 가운데가 살짝 더 내려옴
  const front = mkPanel(-0.42, 1.22, 1.158, (u) => 0.505 + 0.035 * Math.cos((u - 0.45) * 2.4) + 0.012 * Math.sin(u * 9), "kasaya_front", 0.7);
  // 뒤자락: 등
  const back = mkPanel(2.02, 4.26, 1.170, (u) => 0.560 + 0.030 * Math.cos((u - 0.5) * 2.6) + 0.010 * Math.sin(u * 8), "kasaya_back", 2.3);
  return { silk, trim, clasp, front, back };
}

// ============================================================
//  소매 + 팔
// ============================================================
function sleeveRows(st) {
  const { path, rx, rz, droop } = st;
  const n = path.length, N = 18;
  const rings = [], centers = [], tangents = [];
  for (let i = 0; i < n; i++) {
    const p = path[i];
    const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    let u = cross(t, [0, 0, 1]);
    if (Math.hypot(...u) < 0.06) u = cross(t, [1, 0, 0]);
    u = norm(u);
    const v = cross(t, u);
    const ring = [];
    for (let k = 0; k < N; k++) {
      const a = (k / N) * TAU;
      const q = add(p, add(mul(u, Math.cos(a) * rx[i]), mul(v, Math.sin(a) * rz[i])));
      const dy = p[1] - q[1];
      if (dy > 0) q[1] -= droop[i] * Math.pow(dy / Math.max(rx[i], rz[i]), 1.5); // 아래로 처지는 소매주머니
      ring.push(q);
    }
    rings.push(ring); centers.push(p); tangents.push(t);
  }
  return { rings, centers, tangents };
}
function buildSleeve(st, colorBase) {
  const outer = new PartUV("sleeve");
  const { rings, centers, tangents } = sleeveRows(st);
  const n = rings.length;
  outer.loft(rings, (j, i, p) => {
    const cy = centers[j][1];
    let f = 0.80 + 0.24 * ss(-0.14, 0.05, p[1] - cy) - 0.04 * (j / (n - 1));
    f += 0.035 * Math.cos(i * 0.8 + j * 0.45);
    return mulC(colorBase, clamp(f, 0.52, 1.06));
  }, { ref: centers[Math.floor(n / 2)], uvFn: (j, i) => [i * 0.5, j * 1.05] });
  // 소맷단: "말린 단" + 짧은 안쪽 그늘(긴 콘 없음)
  const inner = new PartUV("sleeve_inner");
  const last = rings[n - 1], cEnd = centers[n - 1], tEnd = tangents[n - 1];
  const scaled = (ring, c, s, shift) => ring.map((p) => add(add(c, mul(sub(p, c), s)), mul(tEnd, shift)));
  outer.loft([
    scaled(last, cEnd, 1.0, -0.014), scaled(last, cEnd, 1.03, -0.004), scaled(last, cEnd, 1.035, 0.008), scaled(last, cEnd, 1.0, 0.015),
  ], (j, i) => mulC(lerpC(colorBase, OCHRE_D, 0.55), j === 2 ? 0.98 : 0.82), { ref: cEnd, uvFn: (j, i) => [i * 0.5, j * 0.5] });
  inner.loft([
    scaled(last, cEnd, 0.99, 0.011), scaled(last, cEnd, 0.92, -0.006), scaled(last, cEnd, 0.88, -0.045),
  ], (j, i) => mulC(OCHRE_D, 0.55 - j * 0.10), { ref: add(cEnd, mul(tEnd, -0.3)), uvFn: (j, i) => [i * 0.5, j * 0.5] });
  return { outer, inner };
}

// ---------- 손 (정규 좌표계: 손가락 +Z, 손바닥 법선 -Y, 엄지 +X 쪽 = 왼손 기준; 오른손은 거울 기저) ----------
function buildHandCanonical(curl) {
  const hand = new PartUV("hand");
  const skinC = SKIN;
  const fcol = (j, i, p) => {
    const f = 0.88 + 0.12 * ss(0.02, 0.09, p[2]) + 0.05 * ss(0.0, 0.03, p[0]);
    return mulC(skinC, clamp(f, 0.7, 1.05));
  };
  // 손목
  hand.tube([[0, 0, -0.065], [0, 0, -0.02], [0, 0, 0.012]], [[0.031, 0.026], [0.029, 0.022], [0.029, 0.020]], fcol, { seg: 12, ref: [1, 0, 0], vMeter: 0.04, uRep: 1 });
  // 손바닥 로프트
  const pz = [-0.014, 0.008, 0.034, 0.060, 0.080, 0.092];
  const wx = [0.027, 0.032, 0.037, 0.040, 0.041, 0.038];
  const ty = [0.015, 0.016, 0.015, 0.014, 0.013, 0.011];
  const cy = [0.000, -0.001, -0.002, -0.002, -0.002, -0.002];
  const N = 16;
  const rows = pz.map((z, j) => Array.from({ length: N }, (_, k) => {
    const a = (k / N) * TAU;
    const cx = Math.cos(a), sy = Math.sin(a);
    let x = wx[j] * Math.sign(cx) * Math.abs(cx) ** 0.8;
    let y = cy[j] + ty[j] * Math.sign(sy) * Math.abs(sy) ** 0.78;
    // 손바닥 오목: 손바닥 면(-Y) 가운데를 살짝 올림
    if (sy < 0) y += 0.004 * (1 - (x / wx[j]) ** 2) * ss(0.0, 0.05, z);
    return [x, y, z];
  }));
  hand.loft(rows, (j, i, p) => mulC(skinC, 0.9 + 0.1 * ss(0.0, 0.07, p[2]) + 0.04 * (p[1] < 0 ? -0.5 : 1)), { ref: [0, 0, 0.04] });
  // 엄지두덩/
  hand.blob([0.024, -0.006, 0.030], 0.016, 0.013, 0.024, mulC(skinC, 0.95), { seg: 10, rings: 5 });
  hand.blob([-0.030, -0.005, 0.032], 0.011, 0.011, 0.024, mulC(skinC, 0.93), { seg: 10, rings: 5 });
  // 손가락 4개: [x, 길이, 반지름, curl[3]]
  const fingers = [
    [0.0285, 0.070, 0.0094, curl[0]],
    [0.0095, 0.077, 0.0099, curl[1]],
    [-0.0095, 0.071, 0.0093, curl[2]],
    [-0.0280, 0.056, 0.0082, curl[3]],
  ];
  const segL = [0.42, 0.33, 0.25];
  for (const [fx, len, rad, cu] of fingers) {
    const pts = [[fx, -0.001, 0.088]];
    let ang = 0.0;
    let cur = [fx, -0.001, 0.088];
    for (let s = 0; s < 3; s++) {
      ang += cu[s];
      const L = len * segL[s];
      cur = [cur[0] + (fx - cur[0]) * 0.25, cur[1] - Math.sin(ang) * L, cur[2] + Math.cos(ang) * L];
      pts.push(cur);
    }
    const path = spline(pts, 3);
    hand.tube(path, [[rad * 1.05, rad * 1.02], [rad * 1.10, rad * 1.02], [rad * 0.98, rad * 0.95], [rad * 0.94, rad * 0.9], [rad * 0.86, rad * 0.84], [rad * 0.74, rad * 0.72], [rad * 0.58, rad * 0.58]], fcol, { seg: 8, ref: [1, 0, 0], vMeter: 0.03, uRep: 1 });
    hand.blob(pts[0], rad * 1.18, rad * 1.1, rad * 1.1, mulC(skinC, 0.96), { seg: 8, rings: 4 });
  }
  // 엄지
  {
    const tcu = curl[4];
    const p0 = [0.032, -0.008, 0.022];
    let ang1 = 0.5, ang2 = 0.5;
    let dir = norm([0.62, -0.22, 0.72]);
    const segs = [0.034, 0.028, 0.022];
    const pts = [p0];
    let cur = p0;
    for (let s = 0; s < 3; s++) {
      // 손바닥 쪽(-Y)으로 점점 굽는다
      const bend = tcu[s];
      const nd = norm([dir[0] * Math.cos(bend * 0.35) , dir[1] - bend * 0.8, dir[2] * (1 - bend * 0.35) + 0.0]);
      dir = nd;
      cur = add(cur, mul(dir, segs[s]));
      pts.push(cur);
    }
    const path = spline(pts, 3);
    hand.tube(path, [[0.0135, 0.0125], [0.0125, 0.0118], [0.0112, 0.0105], [0.0104, 0.0098], [0.0092, 0.0086], [0.0076, 0.0072]], fcol, { seg: 8, ref: [0, 0, 1], vMeter: 0.03, uRep: 1 });
  }
  return hand;
}

// ============================================================
//  염주(108 염주) — 목/가슴 표면을 따라 깔끔하게
// ============================================================
function buildMala() {
  // (theta, y) 제어점 — 등에서 가슴까지 대칭
  const ctrl = [
    [PI, 1.531], [2.45, 1.523], [1.90, 1.505], [1.42, 1.470], [1.06, 1.420], [0.80, 1.342],
    [0.60, 1.250], [0.42, 1.160], [0.24, 1.098], [0.08, 1.072], [0, 1.070],
    [-0.08, 1.072], [-0.24, 1.098], [-0.42, 1.160], [-0.60, 1.250], [-0.80, 1.342],
    [-1.06, 1.420], [-1.42, 1.470], [-1.90, 1.505], [-2.45, 1.523],
  ];
  const wrap = (th) => { // 각도를 -π..π 로 정규화해 표면 밀어내기
    let a = th;
    while (a > PI) a -= TAU; while (a < -PI) a += TAU;
    return a;
  };
  const loopPts = spline(ctrl.map(([th, y]) => {
    const a = wrap(th);
    const p = torsoPt(a, y, 0.022);
    const n = torsoNormal(a, y);
    const out = add(p, mul(n, 0.015));
    return out;
  }), 4);
  // 닫힌 고리: 마지막 점을 첫 점과 잇기
  const cl = [...loopPts, loopPts[0], loopPts[1]];
  const arc = [0];
  for (let i = 1; i < cl.length; i++) arc.push(arc[i - 1] + Math.hypot(...sub(cl[i], cl[i - 1])));
  const total = arc[cl.length - 2]; // 첫 점으로 돌아온 거리
  const at = (d) => {
    d = ((d % total) + total) % total;
    let i = 1; while (i < arc.length && arc[i] < d) i++;
    const t = (d - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]);
    return add(cl[i - 1], mul(sub(cl[i], cl[i - 1]), t));
  };
  const beads = new PartUV("mala_beads");
  const NB = 108;
  const br = 0.0074;
  // 시작점을 정면 밑 가운데(거사구슬 자리)로 맞춘다
  let d0 = 0, best = 1e9;
  for (let k = 0; k < 400; k++) {
    const p = at((k / 400) * total);
    const dd = Math.hypot(p[0], p[1] - 1.070);
    if (dd < best) { best = dd; d0 = (k / 400) * total; }
  }
  for (let k = 0; k < NB; k++) {
    const p = at(d0 + ((k + 0.5) / NB) * total);
    const gy = p[1];
    beads.blob(p, br, br, br, (j, i, q) => {
      const f = 0.78 + 0.30 * ss(-br, br, q[1] - gy) + 0.06 * Math.cos(q[0] * 900 + q[2] * 700);
      return mulC(C(0x6e4526), clamp(f, 0.5, 1.15));
    }, { seg: 6, rings: 3 });
  }
  // 염주줄
  const cord = new PartUV("mala_cord");
  const cordPts = [];
  for (let k = 0; k <= 96; k++) cordPts.push(at(d0 + (k / 96) * total));
  cord.tube(cordPts, 0.0026, mulC(C(0x4a2e1a), 0.9), { seg: 4, ref: [0, 1, 0], vMeter: 0.05, uRep: 1 });
  // 거사구슬 + 술
  const gp = at(d0 + total * 0.0 + 0.0);
  // 가장 아래 지점 재계산
  let low = gp; for (let k = 0; k < 400; k++) { const q = at(d0 + (k / 400) * total); if (q[1] < low[1]) low = q; }
  const guru = new PartUV("mala_guru");
  const gc = [low[0], low[1] - 0.012, low[2] + 0.004];
  guru.blob(gc, 0.0135, 0.0155, 0.0135, (j, i, q) => mulC(C(0x8a5a2a), 0.8 + 0.3 * ss(-0.015, 0.012, q[1] - gc[1])), { seg: 10, rings: 5 });
  guru.blob([gc[0], gc[1] - 0.022, gc[2] + 0.002], 0.0080, 0.0070, 0.0080, mulC(GOLD_BROCADE, 0.95), { seg: 8, rings: 4 });
  return { beads, cord, guru, low: gc };
}
function buildMalaTassel(gc) {
  const tassel = new PartUV("mala_tassel");
  const pts = [], nrm = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const y = mix(gc[1] - 0.028, 0.905, t);
    const z = bodyFrontZ(0.0, y, 0.048 + 0.006 * Math.sin(t * 4)) + 0.006;
    pts.push([0.004 * Math.sin(t * 5), y, z]);
    nrm.push(norm([0, 0, 1]));
  }
  // 술: 위 좁고 아래 퍼지는 원뿔형 다발
  tassel.tube(pts, [[0.0075, 0.0075], [0.0095, 0.0085], [0.0125, 0.010], [0.016, 0.011], [0.019, 0.012], [0.021, 0.011]], (j, i, p) => mulC(C(0xa3211b), 0.76 + 0.28 * Math.cos(i * 1.3 + j * 0.4) * 0.5 + 0.12 * ss(0.95, 0.9, p[1])), { seg: 10, ref: [0, 0, 1], vMeter: 0.05, uRep: 1 });
  return tassel;
}

// ============================================================
//  석장(석장 / 錫杖) — 칠흑 장미목 자루 + 청동 연꽃 받침 + 쌍고리 머리 + 흔들리는 쇠고리 6개
// ============================================================
const STAFF = { x: 0.322, z: 0.252 };
function buildStaff() {
  const SX = STAFF.x, SZ = STAFF.z;
  const shaft = new PartUV("staff_shaft");
  const wood = (j, i, p) => {
    const f = 0.80 + 0.26 * (0.5 + 0.5 * Math.cos(i * 1.7 + p[1] * 40)) * 0.5 + 0.1 * ss(0.1, 1.5, p[1]);
    return mulC(C(0x4a2c1c), clamp(f, 0.6, 1.1));
  };
  // 자루 (아래→위)
  shaft.lathe([[0.0150, 0.055], [0.0168, 0.10], [0.0172, 0.45], [0.0182, 0.95], [0.0186, 1.30], [0.0172, 1.66], [0.0160, 1.72]], wood, { x: SX, z: SZ, seg: 12, uvFn: (j, i, p) => [(i % 12) / 12 * 2, p[1] / 0.32] });
  // 굽쇠(청동)
  const bronze = (j, i, p) => {
    const f = 0.72 + 0.34 * Math.max(0, Math.cos(p[0] * 31 + p[2] * 17 + p[1] * 9)) + 0.08 * ss(0.0, 1.9, p[1]);
    return mulC(C(0xa9823c), clamp(f, 0.55, 1.15));
  };
  const parts2 = new PartUV("staff_metal");
  const lat = (prof, seg = 12, petal = null) => parts2.lathe(prof, bronze, { x: SX, z: SZ, seg, petal });
  // 아래 굽쇠
  lat([[0.002, 0.000], [0.009, 0.004], [0.012, 0.022], [0.0145, 0.045], [0.020, 0.060], [0.0215, 0.075], [0.019, 0.092], [0.0175, 0.10]]);
  lat([[0.019, 0.108], [0.022, 0.118], [0.019, 0.128]]);
  // 손잡이 청동 테 3개
  for (const y of [1.150, 1.228, 1.306]) {
    lat([[0.0185, y - 0.014], [0.0225, y - 0.010], [0.0240, y], [0.0225, y + 0.010], [0.0185, y + 0.014]], 14);
  }
  // 위 연꽃 받침대 (입체 연꽃잎)
  lat([[0.0190, 1.696], [0.0208, 1.708], [0.0212, 1.724], [0.0238, 1.740], [0.0280, 1.754], [0.0315, 1.766], [0.0305, 1.777], [0.0245, 1.786], [0.0205, 1.794]], 14, { n: 8, amp: 0.14, phase: 0.3 });
  lat([[0.0235, 1.796], [0.0255, 1.808], [0.020, 1.820]]);
  // 중심 첨탑: 스투파 돔 + 고리 3겹 + 여의주
  lat([[0.022, 1.820], [0.026, 1.834], [0.025, 1.848], [0.018, 1.860], [0.012, 1.868]], 12);
  for (const [r, y] of [[0.016, 1.884], [0.013, 1.902], [0.010, 1.920]]) lat([[r - 0.004, y - 0.006], [r, y], [r - 0.004, y + 0.006]], 12);
  lat([[0.008, 1.928], [0.010, 1.938], [0.014, 1.950], [0.015, 1.966], [0.010, 1.982], [0.004, 1.994], [0.001, 2.010], [0.0005, 2.022]], 10);
  // 쌍고리(좌우 대칭) — X–Y 평면
  const loopPath = (s) => spline([
    [SX + s * 0.012, 1.815], [SX + s * 0.040, 1.836], [SX + s * 0.070, 1.864], [SX + s * 0.083, 1.898],
    [SX + s * 0.072, 1.934], [SX + s * 0.044, 1.962], [SX + s * 0.014, 1.984], [SX + s * 0.004, 1.998],
  ], 3);
  for (const s of [-1, 1]) {
    parts2.tube(loopPath(s).map(([x, y]) => [x, y, SZ]), [[0.0075, 0.0070], [0.0072, 0.0068], [0.0066, 0.0062], [0.0058, 0.0055], [0.0050, 0.0048]], bronze, { seg: 6, ref: [0, 0, 1], vMeter: 0.03, uRep: 1 });
    // 작은 곡선 장식(용머리 결): 고리 밖으로 살짝 튀어나온 혹
    parts2.blob([SX + s * 0.086, 1.900, SZ], 0.008, 0.013, 0.008, mulC(C(0xb08a42), 0.95), { seg: 8, rings: 4 });
    parts2.blob([SX + s * 0.070, 1.862, SZ], 0.007, 0.010, 0.007, mulC(C(0xa9823c), 0.92), { seg: 8, rings: 4 });
  }
  // 쇠고리 6개(고리마다 흔들림 피벗)
  const rings = [];
  const hangPts = [
    [1, 0.058, 1.855], [1, 0.075, 1.905], [1, 0.050, 1.948],
    [-1, 0.058, 1.855], [-1, 0.075, 1.905], [-1, 0.050, 1.948],
  ];
  for (let k = 0; k < 6; k++) {
    const [s, ox, oy] = hangPts[k];
    const pivot = [SX + s * ox, oy, SZ];
    const rp = new PartUV("ring" + k);
    const R = 0.0205;
    const ringPath = [];
    for (let j = 0; j <= 16; j++) {
      const a = (j / 16) * TAU;
      ringPath.push([Math.cos(a) * R, -R - 0.004 + Math.sin(a) * R, 0.004 * Math.sin(a * 2 + k)]);
    }
    rp.tube(ringPath, 0.0038, bronze, { seg: 5, ref: [0, 0, 1], vMeter: 0.03, uRep: 1 });
    rp.translate(pivot); // 월드 좌표로 (내보내기에서 노드 피벗을 뺀다)
    rings.push({ pivot, part: rp });
  }
  return { shaft, parts2, rings };
}

// ---------- 수염(흰 장염) — 머리 아래 턱에서 가슴 앞으로 흐르는 겹겹 잠금 ----------
function buildBeard() {
  const beard = new PartUV("beard");
  const lockCol = (j, i, p) => {
    const t = ss(0, 1, j / 24);
    const f = mix(0.80, 0.98, t);
    const side = 0.80 + 0.22 * (1 - Math.min(1, Math.abs(p[0]) / 0.085));
    const strand = 0.90 + 0.10 * Math.cos(i * 1.7 + j * 0.9);
    return mulC(lerpC(C(0xc9c1af), C(0xe6e0d2), t), clamp(f * side * strand, 0.52, 1.04));
  };
  const locks = [
    // 중심 긴 잠금 (S자 곡선)
    { pts: [[0.000, 1.616, 0.070], [0.006, 1.582, 0.101], [0.010, 1.538, 0.133], [0.006, 1.478, 0.163], [0.002, 1.412, 0.181], [0.006, 1.348, 0.192], [0.010, 1.292, 0.198], [0.014, 1.240, 0.200]],
      r: [[0.019, 0.011], [0.024, 0.014], [0.026, 0.015], [0.023, 0.013], [0.018, 0.010], [0.011, 0.007], [0.0055, 0.004], [0.0012, 0.0012]], seg: 9 },
    // 중심 보조 잠금 (좌우 한 가닥씩)
    { pts: [[0.013, 1.614, 0.067], [0.020, 1.578, 0.099], [0.023, 1.532, 0.133], [0.019, 1.474, 0.163], [0.016, 1.414, 0.179], [0.019, 1.356, 0.190], [0.022, 1.306, 0.195]],
      r: [[0.012, 0.008], [0.016, 0.010], [0.017, 0.011], [0.015, 0.009], [0.011, 0.007], [0.006, 0.004], [0.0015, 0.0015]], seg: 8, mirror: true },
    // 옆 잠금 1
    { pts: [[0.028, 1.620, 0.064], [0.037, 1.578, 0.096], [0.040, 1.520, 0.134], [0.037, 1.450, 0.164], [0.032, 1.386, 0.180], [0.029, 1.334, 0.187]],
      r: [[0.014, 0.010], [0.018, 0.012], [0.018, 0.012], [0.015, 0.010], [0.009, 0.006], [0.0018, 0.0018]], seg: 8, mirror: true },
    // 옆 잠금 2
    { pts: [[0.044, 1.630, 0.048], [0.052, 1.585, 0.084], [0.055, 1.525, 0.122], [0.051, 1.465, 0.152], [0.046, 1.415, 0.168]],
      r: [[0.011, 0.008], [0.014, 0.010], [0.014, 0.009], [0.010, 0.007], [0.0022, 0.002]], seg: 8, mirror: true },
    // 관자 옆 가는 잠금
    { pts: [[0.062, 1.690, 0.024], [0.068, 1.626, 0.060], [0.065, 1.566, 0.098], [0.059, 1.510, 0.130], [0.054, 1.464, 0.152]],
      r: [[0.0055, 0.005], [0.009, 0.007], [0.010, 0.008], [0.008, 0.006], [0.002, 0.002]], seg: 7, mirror: true },
    // 짧은 앞 잠금(턱 아래)
    { pts: [[0.010, 1.606, 0.079], [0.016, 1.576, 0.107], [0.019, 1.534, 0.139], [0.021, 1.494, 0.160]],
      r: [[0.008, 0.007], [0.011, 0.008], [0.010, 0.007], [0.002, 0.002]], seg: 7, mirror: true },
    // 가슴 위 가는 끝 잠금
    { pts: [[0.030, 1.600, 0.082], [0.036, 1.545, 0.122], [0.034, 1.475, 0.158], [0.030, 1.410, 0.176]],
      r: [[0.006, 0.005], [0.009, 0.006], [0.008, 0.005], [0.0015, 0.0015]], seg: 7, mirror: true },
  ];
  for (const L of locks) {
    const sides = L.mirror ? [1, -1] : [1];
    for (const s of sides) {
      const path = spline(L.pts.map(([x, y, z]) => [s * x, y, z]), 3);
      beard.tube(path, L.r, lockCol, { seg: Math.max(6, L.seg - 1), ref: [1, 0, 0], vMeter: 0.04, uRep: 2 });
    }
  }
  return beard;
}

// ============================================================
//  조립 + glTF 내보내기
// ============================================================
function buildAll() {
  const hp = buildHeadParts();
  // 머리 부품을 월드로 (H 변환)
  const toWorld = (part) => {
    const out = new PartUV(part.tag);
    for (let i = 0; i < part.pos.length; i += 3) {
      const p = H([part.pos[i], part.pos[i + 1], part.pos[i + 2]]);
      const n = HN([part.nor[i], part.nor[i + 1], part.nor[i + 2]]);
      out.pos.push(...p); out.nor.push(...n);
    }
    out.col = part.col.slice(); out.uv = part.uv.slice(); out.idx = part.idx.slice();
    return out;
  };
  const W = {};
  for (const [k, v] of Object.entries(hp)) if (v && v.pos) W[k] = toWorld(v);

  const torsoParts = buildTorsoPart(hp.faceP);
  const tails = buildSashTails(torsoParts.knotPt);
  const sk = buildSkirtPart();
  const legsShoes = buildLegsAndShoes();
  const kas = buildKasaya();
  const beard = buildBeard();
  const mala = buildMala();
  const tassel = buildMalaTassel(mala.low);
  const staff = buildStaff();

  // --- 소매/팔 ---
  const armR = {
    path: [[0.146, 1.450, 0.000], [0.196, 1.420, 0.004], [0.238, 1.335, 0.012], [0.257, 1.230, 0.026], [0.262, 1.140, 0.046], [0.284, 1.168, 0.110], [0.318, 1.200, 0.172], [0.344, 1.222, 0.200]],
    rx: [0.056, 0.065, 0.067, 0.065, 0.067, 0.075, 0.083, 0.087],
    rz: [0.068, 0.075, 0.077, 0.077, 0.081, 0.089, 0.095, 0.099],
    droop: [0.0, 0.004, 0.008, 0.012, 0.022, 0.040, 0.058, 0.070],
  };
  const armL = {
    path: [[-0.146, 1.450, 0.000], [-0.196, 1.420, 0.004], [-0.238, 1.335, 0.012], [-0.257, 1.230, 0.026], [-0.250, 1.140, 0.040], [-0.232, 1.130, 0.066], [-0.206, 1.126, 0.092], [-0.162, 1.122, 0.128], [-0.118, 1.120, 0.150]],
    rx: [0.056, 0.065, 0.067, 0.065, 0.066, 0.070, 0.077, 0.083, 0.085],
    rz: [0.068, 0.075, 0.077, 0.077, 0.080, 0.086, 0.093, 0.099, 0.103],
    droop: [0.0, 0.004, 0.008, 0.014, 0.028, 0.040, 0.058, 0.080, 0.094],
  };
  const sleeveR = buildSleeve(armR, OCHRE);
  const sleeveL = buildSleeve(armL, OCHRE);

  // --- 손: 오른손(석장 잡기) ---
  const handR_canon = buildHandCanonical([
    [1.05, 1.15, 0.85], [1.05, 1.20, 0.90], [1.00, 1.20, 0.90], [0.95, 1.15, 0.85], [0.50, 0.45, 0.35],
  ]);
  const nR = norm([-0.997, 0.0, 0.08]);          // 손바닥 법선(석장 쪽)
  const thR = [0, 1, 0];                          // 엄지 방향(위)
  const ezR = norm(cross(thR, nR));               // 손가락 방향
  const eyR = mul(nR, -1);
  const exR = thR;
  const P_R = [STAFF.x + 0.029, 1.228, STAFF.z + 0.004]; // 손바닥 중심
  const originR = sub(sub(P_R, mul(ezR, 0.045)), mul(eyR, -0.002));
  const handR = new PartUV("hand_r");
  handR.merge(handR_canon, { t: originR, ex: exR, ey: eyR, ez: ezR });

  // --- 손: 왼손(가슴의 염주를 어루만지는 자세: 손바닥이 가슴/염주 쪽, 손가락은 위로) ---
  const handL_canon = buildHandCanonical([
    [0.34, 0.46, 0.38], [0.40, 0.50, 0.42], [0.44, 0.54, 0.44], [0.50, 0.56, 0.46], [0.34, 0.30, 0.24],
  ]);
  const nL = norm([0.28, 0.22, -0.93]);          // 손바닥 법선(가슴 쪽)
  const eyL = mul(nL, -1);
  const ezL0 = norm([0.52, 0.72, 0.36]);          // 손가락 방향(위·안쪽)
  const ezL = norm(sub(ezL0, mul(eyL, dot(ezL0, eyL))));
  const exL = cross(eyL, ezL);
  const P_L = [-0.085, 1.150, 0.182];
  const originL = add(sub(P_L, mul(ezL, 0.045)), mul(eyL, 0.002));
  const handL = new PartUV("hand_l");
  handL.merge(handL_canon, { t: originL, ex: exL, ey: eyL, ez: ezL });

  // --- 노드 트리 ---
  const WAIST = [0, 1.03, 0];
  const nodeDef = (name, pivot, parts, children = []) => ({ name, pivot, parts, children });
  const root = nodeDef("hero_abbot", [0, 0, 0], [], [
    nodeDef("upper", WAIST, [], [
      nodeDef("torso_grp", WAIST, [
        { part: torsoParts.torso, material: "linen" },
        { part: torsoParts.collar, material: "linen" },
        { part: torsoParts.inner, material: "linen" },
        { part: torsoParts.sash, material: "linen" },
      ], []),
      nodeDef("kasaya_upper", WAIST, [
        { part: kas.silk, material: "silk" },
        { part: kas.trim, material: "trim" },
        { part: kas.clasp, material: "gold" },
      ], []),
      nodeDef("head", HEAD_PIVOT, [
        { part: W.head, material: "face" },
        { part: W.neck, material: "skin" },
        { part: W.ears, material: "skin" },
        { part: W.eyes, material: "eye_white" },
        { part: W.irisP, material: "iris" },
        { part: W.glintP, material: "glint" },
        { part: W.lids, material: "skin" },
        { part: W.lashes, material: "lash" },
        { part: W.scars, material: "skin" },
        { part: W.brows, material: "hair_white" },
        { part: W.stache, material: "hair_white" },
      ], [
        nodeDef("beard", [0, 1.615, 0.068], [{ part: beard, material: "hair_white" }], []),
      ]),
      nodeDef("arm_l", [-0.195, 1.44, 0.0], [
        { part: sleeveL.outer, material: "linen" },
        { part: sleeveL.inner, material: "linen" },
        { part: handL, material: "skin" },
      ], []),
      nodeDef("arm_r", [0.195, 1.44, 0.0], [
        { part: sleeveR.outer, material: "linen" },
        { part: sleeveR.inner, material: "linen" },
        { part: handR, material: "skin" },
      ], []),
      nodeDef("tassel_l", [torsoParts.knotPt[0], 1.016, torsoParts.knotPt[2]], [{ part: tails[0], material: "linen" }], []),
      nodeDef("tassel_r", [torsoParts.knotPt[0], 1.016, torsoParts.knotPt[2]], [{ part: tails[1], material: "linen" }], []),
      nodeDef("mala_tassel", [mala.low[0], mala.low[1] - 0.020, mala.low[2]], [{ part: tassel, material: "tassel" }], []),
      nodeDef("mala", WAIST, [
        { part: mala.beads, material: "bead" },
        { part: mala.cord, material: "wood" },
        { part: mala.guru, material: "bead" },
      ], []),
    ]),
    nodeDef("skirt", WAIST, [
      { part: sk.skirt, material: "linen" },
      { part: sk.seam, material: "linen" },
      { part: legsShoes.legs, material: "linen" },
      { part: legsShoes.shoes, material: "linen" },
    ], []),
    nodeDef("kasaya_lower", WAIST, [
      { part: kas.front.part, material: "silk" },
      { part: kas.front.trimP, material: "trim" },
      { part: kas.back.part, material: "silk" },
      { part: kas.back.trimP, material: "trim" },
    ], []),
    nodeDef("staff", [STAFF.x, 0, STAFF.z], [
      { part: staff.shaft, material: "wood" },
      { part: staff.parts2, material: "bronze" },
    ], staff.rings.map((r, k) => nodeDef("ring_" + k, r.pivot, [{ part: r.part, material: "bronze" }], []))),
  ]);
  return root;
}

// ---------- glTF 내보내기 (UV·정점색·다중 재질·관절 노드) ----------
const MAT_DEFS = {
  face: { rough: 0.62, metal: 0.0 },
  skin: { rough: 0.62, metal: 0.0 },
  eye_white: { rough: 0.15, metal: 0.0 },
  iris: { rough: 0.05, metal: 0.0 },
  glint: { rough: 0.1, metal: 0.0, emissive: [1, 1, 1] },
  lash: { rough: 0.7, metal: 0.0 },
  hair_white: { rough: 0.58, metal: 0.0 },
  linen: { rough: 0.89, metal: 0.0 },
  silk: { rough: 0.44, metal: 0.08 },
  trim: { rough: 0.42, metal: 0.55 },
  gold: { rough: 0.30, metal: 0.85 },
  bronze: { rough: 0.40, metal: 0.82 },
  wood: { rough: 0.55, metal: 0.0 },
  bead: { rough: 0.33, metal: 0.0 },
  tassel: { rough: 0.55, metal: 0.0 },
};

function exportGltf(rootNode) {
  const nodes = [], meshes = [], accessors = [], bufferViews = [], chunks = [], materials = [], matIndex = new Map();
  let offset = 0;
  const addView = (arr) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf); if (pad) chunks.push(Buffer.alloc(pad));
    offset += buf.length + pad;
    return bufferViews.length - 1;
  };
  const addAcc = (arr, type, componentType, extra = {}) => {
    const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
    accessors.push({ bufferView: addView(arr), componentType, count: arr.length / ncomp, type, ...extra });
    return accessors.length - 1;
  };
  const materialIdx = (name) => {
    if (!matIndex.has(name)) {
      const def = MAT_DEFS[name] || { rough: 0.8, metal: 0.0 };
      const m = {
        name,
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: def.metal, roughnessFactor: def.rough },
        doubleSided: true,
        extras: { smooth: true, hero: true },
      };
      if (def.emissive) m.emissiveFactor = def.emissive;
      matIndex.set(name, materials.length); materials.push(m);
    }
    return matIndex.get(name);
  };
  const stats = { tris: {}, verts: {}, totalTris: 0, totalVerts: 0, meshes: 0 };
  // 노드 피벗: 각 노드의 parts는 월드 좌표로 들어온다 → 노드 피벗을 빼서 로컬로
  const walk = (node, parentPivot) => {
    const idx = nodes.length;
    const local = [node.pivot[0] - parentPivot[0], node.pivot[1] - parentPivot[1], node.pivot[2] - parentPivot[2]];
    const out = { name: node.name };
    if (local.some((v) => Math.abs(v) > 1e-9)) out.translation = local;
    nodes.push(out);
    if (node.parts && node.parts.length) {
      const byMat = new Map();
      for (const { part, material } of node.parts) {
        if (!part || !part.tris) continue;
        if (!byMat.has(material)) byMat.set(material, []);
        byMat.get(material).push(part);
      }
      const primitives = [];
      for (const [material, list] of byMat) {
        let vc = 0, ic = 0;
        for (const p of list) { vc += p.verts; ic += p.idx.length; }
        const pos = new Float32Array(vc * 3), nor = new Int8Array(vc * 3), col = new Uint8Array(vc * 3), uv = new Float32Array(vc * 2);
        const idx = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic);
        let vo = 0, io = 0;
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (const p of list) {
          for (let i = 0; i < p.pos.length; i += 3) {
            const v = vo + i / 3;
            for (let k = 0; k < 3; k++) {
              const val = p.pos[i + k] - node.pivot[k];
              pos[v * 3 + k] = val;
              if (val < mn[k]) mn[k] = val; if (val > mx[k]) mx[k] = val;
              nor[v * 3 + k] = Math.round(clamp(p.nor[i + k], -1, 1) * 127);
              col[v * 3 + k] = Math.round(clamp(p.col[i + k], 0, 1) * 255);
            }
            uv[v * 2] = p.uv[(i / 3) * 2]; uv[v * 2 + 1] = p.uv[(i / 3) * 2 + 1];
          }
          for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo;
          vo += p.verts; io += p.idx.length;
        }
        primitives.push({
          attributes: {
            POSITION: addAcc(pos, "VEC3", 5126, { min: mn, max: mx }),
            NORMAL: addAcc(nor, "VEC3", 5120, { normalized: true }),
            COLOR_0: addAcc(col, "VEC3", 5121, { normalized: true }),
            TEXCOORD_0: addAcc(uv, "VEC2", 5126),
          },
          indices: addAcc(idx, "SCALAR", vc > 65535 ? 5125 : 5123),
          material: materialIdx(material),
        });
        stats.tris[material] = (stats.tris[material] || 0) + ic / 3;
        stats.verts[material] = (stats.verts[material] || 0) + vc;
        stats.totalTris += ic / 3; stats.totalVerts += vc;
      }
      if (primitives.length) {
        meshes.push({ name: node.name, primitives });
        out.mesh = meshes.length - 1;
        stats.meshes++;
      }
    }
    if (node.children && node.children.length) out.children = node.children.map((c) => walk(c, node.pivot));
    return idx;
  };
  const rootIdx = walk(rootNode, [0, 0, 0]);
  const bin = Buffer.concat(chunks);
  const gltf = {
    asset: { version: "2.0", generator: "ganghohaeng hero-abbot.mjs (procedural hero)" },
    scene: 0,
    scenes: [{ name: "hero_abbot", nodes: [rootIdx] }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  };
  const text = JSON.stringify(gltf);
  writeFileSync(OUT, text, "utf8");
  return { text, stats, nodes };
}

const rootNode = buildAll();
const { text, stats, nodes } = exportGltf(rootNode);
console.log(`hero_abbot.gltf: ${(text.length / 1024).toFixed(1)} KB, nodes=${nodes.length}, meshes=${stats.meshes}, tris=${stats.totalTris}, verts=${stats.totalVerts}`);
console.log("tris by material:", Object.fromEntries(Object.entries(stats.tris).map(([k, v]) => [k, Math.round(v)])));
console.log("node names:", nodes.map((n) => n.name).join(", "));
