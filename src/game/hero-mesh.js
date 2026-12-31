// hero-mesh.js — 주인공 모델용 도구: 뼈대 가중치를 가진 메시 빌더와 캔버스 텍스처.
import { add, sub, mul, norm, cross, dot } from "./geom.js?v=202612311200";

/** 재질별로 점을 모아 SkinnedMesh(또는 rigid Mesh)를 만든다. 좌표는 바인드 자세의 모델 좌표(m). */
export class SkinBuilder {
  constructor(boneIndex = {}) { this.boneIndex = boneIndex; this.parts = new Map(); this.triangles = 0; }

  part(mat) {
    let p = this.parts.get(mat);
    if (!p) this.parts.set(mat, (p = { pos: [], nor: [], uv: [], col: [], si: [], sw: [], idx: [] }));
    return p;
  }

  /**
   * rows[j][i] 격자면. closed면 열이 이어진다(UV 이음매를 위해 첫 열을 한 번 더 쓴다).
   * w(p) → [[뼈이름, 가중치], ...], color(p, j, i) → 음영 배수(숫자 또는 [r,g,b]),
   * uv(p, j, i) → [u, v] (없으면 0.25m당 1의 길이 좌표), ref: 법선이 등지는 점(또는 face 중심→점 함수)
   */
  grid(mat, rows, { closed = false, w = null, color = null, uv = null, ref = null, flat = false } = {}) {
    const src = closed ? rows.map((r) => [...r, r[0]]) : rows;
    const R = src.length, C = src[0].length, part = this.part(mat);
    const faces = [];
    let out = 0;
    const rowCenter = src.map((r) => mul(r.reduce(add, [0, 0, 0]), 1 / r.length));
    for (let j = 0; j < R - 1; j++)
      for (let i = 0; i < C - 1; i++) {
        const a = src[j][i], b = src[j][i + 1], c = src[j + 1][i + 1], d = src[j + 1][i];
        const n = cross(sub(c, a), sub(d, b));
        const mid = mul(add(add(a, b), add(c, d)), 0.25);
        const from = typeof ref === "function" ? ref(mid) : ref || mul(add(rowCenter[j], rowCenter[j + 1]), 0.5);
        out += dot(n, sub(mid, from));
        faces.push({ j, i, n });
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
        part.pos.push(...p);
        part.nor.push(...norm(acc.get(key(p)) || [0, 1, 0]));
        part.uv.push(...(uv ? uv(p, j, i) : [ulen * 4, vlen[i] * 4]));
        const c = color ? color(p, j, closed && i === C - 1 ? 0 : i) : 1;
        if (typeof c === "number") part.col.push(c, c, c); else part.col.push(...c);
        this.weights(part, w ? w(p) : null);
      }
    }
    for (const f of faces) {
      const a = base + f.j * C + f.i, b = a + 1, d = a + C, c = d + 1;
      if (flip) part.idx.push(a, c, b, a, d, c); else part.idx.push(a, b, c, a, c, d);
      this.triangles += 2;
    }
    return this;
  }

  weights(part, list) {
    const l = (list || []).filter((e) => e[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = l.reduce((s, e) => s + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      part.si.push(l[k] ? this.boneIndex[l[k][0]] || 0 : 0);
      part.sw.push(l[k] ? l[k][1] / sum : k === 0 && !l.length ? 1 : 0);
    }
  }

  /** 경로를 따라가는 관. radius(t, i) → r 또는 [ru, rv]. up은 첫 단면의 u축 힌트 */
  tube(mat, path, radius, { seg = 12, up = [1, 0, 0], caps = true, wave = null, ...opts } = {}) {
    let ref = norm(up);
    const rows = path.map((p, i) => {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      let u = sub(ref, mul(t, dot(ref, t)));
      if (Math.hypot(...u) < 1e-4) u = sub([0, 0, 1], mul(t, t[2]));
      u = norm(u); ref = u;
      const v = cross(t, u), k = i / (path.length - 1);
      const r = radius(k, i), [ru, rv] = Array.isArray(r) ? r : [r, r];
      return Array.from({ length: seg }, (_, s) => {
        const a = (s / seg) * Math.PI * 2, m = wave ? wave(a, k) : 1;
        return add(p, add(mul(u, Math.cos(a) * ru * m), mul(v, Math.sin(a) * rv * m)));
      });
    });
    if (caps) { rows.unshift(rows[0].map(() => path[0])); rows.push(rows[0].map(() => path[path.length - 1])); }
    return this.grid(mat, rows, { closed: true, ...opts });
  }

  ellipsoid(mat, c, [rx, ry, rz], { seg = 16, rings = 10, ...opts } = {}) {
    const rows = Array.from({ length: rings + 1 }, (_, j) => {
      const t = (j / rings) * Math.PI;
      return Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * Math.PI * 2;
        return [c[0] + rx * Math.sin(t) * Math.cos(a), c[1] - ry * Math.cos(t), c[2] + rz * Math.sin(t) * Math.sin(a)];
      });
    });
    return this.grid(mat, rows, { closed: true, ref: c, ...opts });
  }

  /** materials: {이름: Material}. skeleton이 있으면 SkinnedMesh */
  meshes(materials, skeleton = null) {
    const list = [];
    for (const [name, p] of this.parts) {
      const geo = new THREE.BufferGeometry();
      const attr = (key, data, size) => geo.setAttribute(key, new THREE.Float32BufferAttribute(data, size));
      attr("position", p.pos, 3); attr("normal", p.nor, 3); attr("uv", p.uv, 2); attr("color", p.col, 3);
      if (skeleton) {
        geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(p.si, 4));
        attr("skinWeight", p.sw, 4);
      }
      geo.setIndex(p.idx);
      geo.userData.shared = true;
      const mesh = skeleton ? new THREE.SkinnedMesh(geo, materials[name]) : new THREE.Mesh(geo, materials[name]);
      if (skeleton) mesh.bind(skeleton, new THREE.Matrix4());
      mesh.name = "hero_" + name;
      mesh.castShadow = true;
      mesh.receiveShadow = !["skin", "eye", "hair", "lash"].includes(name); // 얼굴의 그림자 줄무늬 방지
      mesh.frustumCulled = false; // 자세에 따라 바인드 경계를 벗어난다
      mesh.userData.sharedAsset = true;
      list.push(mesh);
    }
    return list;
  }
}

// ---------- 캔버스 텍스처 ----------
export function random(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
export function canvasTexture(w, h, paint, { repeat = false, color = true } = {}) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  paint(ctx, w, h);
  const t = new THREE.CanvasTexture(cv);
  // 2026-12-31 텍스처 복구: 모바일 백그라운드에서 2D 캔버스가 비워져도 새 캔버스에 다시 그릴 수 있게 한다.
  t.userData.repaintCanvas = () => {
    const cv2 = document.createElement("canvas"); cv2.width = w; cv2.height = h;
    paint(cv2.getContext("2d"), w, h);
    t.image = cv2; t.needsUpdate = true;
  };
  if (color) t.encoding = THREE.sRGBEncoding;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** 높이 함수(0~1, 가장자리가 이어지는 것)로 노멀맵을 만든다 */
export function normalTexture(n, height, strength = 1) {
  const data = new Uint8Array(n * n * 4);
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = height(x, y);
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = norm([(at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y - 1) - at(x, y + 1)) * strength, 1]);
      data.set([v[0] * 127 + 128, v[1] * 127 + 128, v[2] * 127 + 128, 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 높이 y에 따라 위→아래로 본을 차례로 넘겨 주는 가중치 (흔들리는 장식용) */
export const chain = (anchor, enter, names, steps = []) => (y) => {
  let rest = enter(y);
  const w = [[anchor, 1 - rest]];
  names.forEach((name, i) => {
    const next = i < steps.length ? steps[i](y) : 0;
    w.push([name, rest * (1 - next)]);
    rest *= next;
  });
  return w;
};
