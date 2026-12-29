import { Part, add, mix, mul, norm, sample, spline, sub } from "../../src/game/geom.js";
import { node } from "./gltf.mjs";

const TAU = Math.PI * 2;

function bodyPoint(secs, z, a, pad = 0) {
  const [cy, rx, ry] = sample(secs, z);
  return [Math.sin(a) * (rx + pad), cy + Math.cos(a) * (ry + pad), z];
}

function bodyPart(secs, color, seg = 18) {
  const p = new Part();
  const rings = secs.map(([z]) => Array.from({ length: seg }, (_, i) =>
    bodyPoint(secs, z, (i / seg) * TAU)));
  p.loft(rings, color, { smooth: true });
  return p;
}

function stripe(part, secs, z, width, color, pad = 0.012, cols = 5, a0 = -1.28, a1 = 1.28) {
  const rows = [z - width / 2, z + width / 2].map((zz) =>
    Array.from({ length: cols + 1 }, (_, i) =>
      bodyPoint(secs, zz, mix(a0, a1, i / cols), pad)));
  const ref = [0, sample(secs, z)[0], z];
  part.grid(rows, color, { ref, smooth: false });
}

function limb(part, pts, radii, color, { steps = 3, seg = 10, caps = true } = {}) {
  const path = spline(pts, steps);
  const rr = path.map((_, i) => sample(radii, i / (path.length - 1)));
  part.tube(path, rr, color, { seg, caps });
  return path;
}

function tube(part, pts, a, b, color, opts) {
  return limb(part, pts, [[0, ...a], [1, ...b]], color, opts);
}

function eye(part, x, y, z, size, dark = 0x18130f) {
  part.blob([x, y, z], size * 0.9, size, size * 0.72, dark, 7, 5);
  part.blob([x, y + size * 0.12, z + size * 0.62], size * 0.28, size * 0.3, size * 0.22, 0xf4efe4, 5, 3);
}

function whiskers(part, x, y, z, count, length, spread, color = 0xe8e0d4) {
  for (const s of [-1, 1])
    for (let i = 0; i < count; i++) {
      const dy = (i - (count - 1) / 2) * spread;
      part.tube([[s * x, y + dy * 0.2, z], [s * x + s * length * 0.55, y + dy * 0.7, z + length * 0.25],
        [s * x + s * length, y + dy, z + length * 0.12]], [[0.005, 0.005], [0.003, 0.003], [0.001, 0.001]],
        color, { seg: 4, caps: false });
    }
}

function earLeaf(part, s, base, tip, width, thick, color, inner = null) {
  const b = [base[0] * s, base[1], base[2]], t = [tip[0] * s, tip[1], tip[2]];
  const mid = [mix(b[0], t[0], 0.55), mix(b[1], t[1], 0.55) + 0.01, mix(b[2], t[2], 0.55)];
  const path = spline([b, mid, t], 3);
  const rr = path.map((_, i) => {
    const u = i / (path.length - 1);
    const w = width * Math.sin(Math.PI * Math.min(1, 0.18 + u * 0.82));
    return [Math.max(0.004, w), Math.max(0.004, thick * (1 - u * 0.55))];
  });
  part.tube(path, rr, color, { seg: 8 });
  if (inner != null) {
    const c = [mix(b[0], t[0], 0.55), mix(b[1], t[1], 0.55), mix(b[2], t[2], 0.55) + thick * 0.72];
    part.blob(c, width * 0.52, Math.hypot(t[0] - b[0], t[1] - b[1], t[2] - b[2]) * 0.3, thick * 0.34, inner, 8, 4);
  }
}

function roundEar(part, s, c, rx, ry, rz, color, inner = null) {
  const p = [c[0] * s, c[1], c[2]];
  part.blob(p, rx, ry, rz, color, 8, 5);
  if (inner != null) part.blob([p[0], p[1], p[2] + rz * 0.66], rx * 0.54, ry * 0.56, rz * 0.36, inner, 7, 4);
}

function makeLeg(o, hipY) {
  const p = new Part();
  const scale = (pts) => pts.map(([x, y, z]) => [x, y * hipY, z]);
  const pts = scale(o.pts);
  const path = spline(pts, 3);
  const rr = path.map((_, i) => sample(o.radii, i / (path.length - 1)));
  const sockY = -hipY * (o.sockFrom ?? 0.68);
  const color = (j, i, pt) => {
    if (o.sock != null && pt[1] < sockY) return o.sock;
    return typeof o.color === "function" ? o.color(j, i, pt) : o.color;
  };
  p.tube(path, rr, color, { seg: o.seg ?? 8 });
  const footZ = o.footZ ?? 0.03;
  if (o.hoof) {
    const [w, h, d, col] = o.hoof;
    p.rbox(w, h, d, h * 0.28, col, 0, -hipY + h / 2, footZ);
  } else if (o.paw) {
    const [rx, ry, rz, col, pz = footZ] = o.paw;
    p.blob([0, -hipY + ry, pz], rx, ry, rz, col, 10, 5);
    if (o.claws) for (const cx of [-rx * 0.48, 0, rx * 0.48])
      p.blob([cx, -hipY + ry * 0.45, pz + rz * 0.84], rx * 0.17, ry * 0.32, rz * 0.32, o.claws, 5, 3);
  }
  if (o.haunch) {
    const [rx, ry, rz, col, y = 0, z = 0] = o.haunch;
    p.blob([0, y, z], rx, ry, rz, col, 10, 6);
  }
  return p;
}

function assemble(id, body, legSpec, extras = []) {
  for (const e of extras) body.merge(e);
  const front = makeLeg(legSpec.front, legSpec.frontHipY);
  const back = makeLeg(legSpec.back, legSpec.backHipY);
  const fx = legSpec.frontX ?? 0.16, bx = legSpec.backX ?? 0.18;
  return node("animal_" + id, null, { children: [
    node("body", body),
    node("leg_fl", front, { t: [-fx, legSpec.frontHipY, legSpec.frontZ] }),
    node("leg_fr", front, { t: [fx, legSpec.frontHipY, legSpec.frontZ] }),
    node("leg_bl", back, { t: [-bx, legSpec.backHipY, legSpec.backZ] }),
    node("leg_br", back, { t: [bx, legSpec.backHipY, legSpec.backZ] }),
  ] });
}

function buildRabbit() {
  const coat = 0xb8a88e, belly = 0xd8cdb8, dark = 0x6a5c49, inner = 0xc78f86, nose = 0x8a4a44;
  const secs = [
    [-0.50, 0.34, 0.04, 0.05], [-0.46, 0.38, 0.14, 0.15], [-0.38, 0.44, 0.23, 0.23],
    [-0.22, 0.46, 0.27, 0.25], [0.00, 0.45, 0.27, 0.24], [0.20, 0.44, 0.24, 0.22],
    [0.35, 0.46, 0.19, 0.18], [0.46, 0.49, 0.10, 0.11],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < 0.36 ? belly : coat);
  limb(body, [[0, 0.45, 0.35], [0, 0.54, 0.48], [0, 0.61, 0.60], [0, 0.61, 0.73], [0, 0.58, 0.83]],
    [[0, 0.105, 0.115], [0.3, 0.14, 0.145], [0.62, 0.155, 0.15], [0.85, 0.125, 0.115], [1, 0.075, 0.07]],
    coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.105, 0.655, 0.675, 0.03);
    earLeaf(body, s, [0.078, 0.69, 0.61], [0.135, 1.06, 0.52], 0.072, 0.024, coat, inner);
  }
  body.blob([0, 0.585, 0.835], 0.036, 0.03, 0.03, nose, 7, 4);
  whiskers(body, 0.05, 0.585, 0.815, 3, 0.22, 0.035);
  body.blob([0, 0.5, -0.53], 0.105, 0.105, 0.115, belly, 9, 6);
  return assemble("rabbit", body, {
    frontHipY: 0.35, backHipY: 0.40, frontX: 0.12, backX: 0.17, frontZ: 0.25, backZ: -0.28,
    front: { pts: [[0, -0.02, 0], [0, -0.45, 0.02], [0, -0.8, 0.04], [0, -1, 0.08]],
      radii: [[0, 0.06, 0.065], [0.5, 0.05, 0.055], [1, 0.042, 0.045]], color: coat, sock: dark,
      sockFrom: 0.72, paw: [0.06, 0.035, 0.09, belly, 0.055] },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.02], [0, -0.8, 0.0], [0, -1, 0.05]],
      radii: [[0, 0.08, 0.085], [0.5, 0.06, 0.065], [1, 0.045, 0.05]], color: coat, sock: dark,
      sockFrom: 0.75, haunch: [0.125, 0.17, 0.17, coat, -0.015, -0.02], paw: [0.075, 0.04, 0.13, belly, 0.07] },
  });
}

function buildDeer() {
  const coat = 0x9a6b42, belly = 0xd8c3a2, rump = 0xe4d8c2, dark = 0x5c3d24, muzzle = 0xb8956c;
  const antler = 0xb8a078, hoof = 0x2a211a;
  const secs = [
    [-0.85, 0.88, 0.05, 0.08], [-0.78, 0.86, 0.16, 0.20], [-0.60, 0.85, 0.27, 0.31],
    [-0.30, 0.83, 0.28, 0.31], [0.05, 0.82, 0.27, 0.30], [0.35, 0.84, 0.27, 0.33],
    [0.60, 0.87, 0.24, 0.32], [0.78, 0.88, 0.17, 0.24], [0.86, 0.88, 0.06, 0.10],
  ];
  const body = bodyPart(secs, (j, i, p) => {
    if (p[2] < -0.68 && p[1] > 0.72) return rump;
    return p[1] < 0.68 ? belly : coat;
  });
  limb(body, [[0, 0.85, 0.52], [0, 1.08, 0.70], [0, 1.29, 0.85], [0, 1.40, 0.94]],
    [[0, 0.15, 0.17], [0.4, 0.11, 0.13], [0.8, 0.085, 0.095], [1, 0.09, 0.09]], coat, { seg: 12 });
  limb(body, [[0, 1.42, 0.91], [0, 1.40, 1.02], [0, 1.35, 1.16], [0, 1.31, 1.28], [0, 1.29, 1.37]],
    [[0, 0.095, 0.095], [0.25, 0.105, 0.10], [0.55, 0.085, 0.08], [0.8, 0.06, 0.055], [1, 0.045, 0.04]],
    (j, i, p) => p[2] > 1.2 ? muzzle : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.092, 1.385, 1.095, 0.033);
    earLeaf(body, s, [0.095, 1.44, 0.955], [0.27, 1.49, 0.88], 0.07, 0.026, coat, 0xcaa58a);
    const beam = [[s * 0.07, 1.49, 0.94], [s * 0.125, 1.62, 0.88], [s * 0.20, 1.74, 0.82], [s * 0.24, 1.82, 0.80]];
    limb(body, beam, [[0, 0.028, 0.028], [0.5, 0.02, 0.02], [1, 0.006, 0.006]], antler, { seg: 6 });
    limb(body, [[s * 0.125, 1.62, 0.88], [s * 0.20, 1.68, 0.97], [s * 0.23, 1.78, 1.02]],
      [[0, 0.016, 0.016], [1, 0.004, 0.004]], antler, { seg: 5 });
    limb(body, [[s * 0.18, 1.71, 0.84], [s * 0.26, 1.73, 0.91], [s * 0.29, 1.81, 0.93]],
      [[0, 0.014, 0.014], [1, 0.004, 0.004]], antler, { seg: 5 });
  }
  body.blob([0, 1.30, 1.385], 0.038, 0.032, 0.032, 0x2a201a, 7, 4);
  limb(body, [[0, 0.90, -0.84], [0, 0.87, -0.96], [0, 0.82, -1.02]],
    [[0, 0.045, 0.045], [0.6, 0.04, 0.04], [1, 0.018, 0.018]], rump, { seg: 7 });
  return assemble("deer", body, {
    frontHipY: 0.78, backHipY: 0.82, frontX: 0.15, backX: 0.18, frontZ: 0.50, backZ: -0.58,
    front: { pts: [[0, -0.02, 0], [0, -0.42, 0.015], [0, -0.78, 0.02], [0, -1, 0.06]],
      radii: [[0, 0.075, 0.085], [0.5, 0.05, 0.055], [1, 0.036, 0.04]], color: coat,
      sock: dark, sockFrom: 0.84, hoof: [0.075, 0.065, 0.14, hoof], footZ: 0.055,
      haunch: [0.09, 0.13, 0.14, coat, 0.02, 0] },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.03], [0, -0.78, -0.01], [0, -1, 0.055]],
      radii: [[0, 0.085, 0.10], [0.5, 0.055, 0.06], [1, 0.037, 0.042]], color: coat,
      sock: dark, sockFrom: 0.84, hoof: [0.078, 0.065, 0.145, hoof], footZ: 0.055,
      haunch: [0.115, 0.165, 0.17, coat, 0.01, -0.01] },
  });
}

function buildReindeer() {
  const coat = 0x8a7a68, belly = 0xc4b8a4, rump = 0xd8d0c0, dark = 0x4a3d32;
  const mane = 0xd2c7b4, antler = 0xc8b89a, hoof = 0x29211c;
  const secs = [
    [-0.90, 0.92, 0.05, 0.08], [-0.82, 0.90, 0.18, 0.22], [-0.62, 0.88, 0.29, 0.33],
    [-0.32, 0.86, 0.30, 0.33], [0.02, 0.85, 0.29, 0.32], [0.34, 0.87, 0.29, 0.35],
    [0.60, 0.90, 0.26, 0.34], [0.80, 0.91, 0.18, 0.25], [0.88, 0.91, 0.06, 0.10],
  ];
  const body = bodyPart(secs, (j, i, p) => {
    if (p[2] < -0.7 && p[1] > 0.74) return rump;
    if (p[1] < 0.71) return belly;
    return coat;
  });
  limb(body, [[0, 0.88, 0.54], [0, 1.10, 0.72], [0, 1.31, 0.88], [0, 1.43, 0.97]],
    [[0, 0.17, 0.19], [0.4, 0.13, 0.15], [0.8, 0.10, 0.11], [1, 0.105, 0.105]], mane, { seg: 12 });
  limb(body, [[0, 1.45, 0.94], [0, 1.43, 1.05], [0, 1.38, 1.19], [0, 1.34, 1.31], [0, 1.32, 1.40]],
    [[0, 0.105, 0.105], [0.25, 0.115, 0.11], [0.55, 0.09, 0.085], [0.8, 0.065, 0.058], [1, 0.05, 0.045]],
    (j, i, p) => p[2] > 1.22 ? belly : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.10, 1.415, 1.125, 0.034);
    earLeaf(body, s, [0.105, 1.47, 0.98], [0.28, 1.51, 0.90], 0.074, 0.028, coat, 0xb89480);
    const beam = [[s * 0.08, 1.52, 0.96], [s * 0.16, 1.64, 0.90], [s * 0.27, 1.73, 0.84], [s * 0.34, 1.78, 0.82]];
    limb(body, beam, [[0, 0.034, 0.034], [0.5, 0.024, 0.024], [1, 0.008, 0.008]], antler, { seg: 7 });
    limb(body, [[s * 0.095, 1.55, 0.94], [s * 0.15, 1.65, 1.02], [s * 0.22, 1.70, 1.12], [s * 0.28, 1.75, 1.17]],
      [[0, 0.02, 0.02], [0.7, 0.015, 0.015], [1, 0.005, 0.005]], antler, { seg: 6 });
    limb(body, [[s * 0.19, 1.67, 0.88], [s * 0.27, 1.67, 0.96], [s * 0.31, 1.72, 1.02]],
      [[0, 0.016, 0.016], [1, 0.005, 0.005]], antler, { seg: 5 });
    limb(body, [[s * 0.28, 1.73, 0.84], [s * 0.36, 1.76, 0.90], [s * 0.40, 1.82, 0.94]],
      [[0, 0.014, 0.014], [1, 0.004, 0.004]], antler, { seg: 5 });
    for (let k = 0; k < 3; k++)
      limb(body, [[s * (0.12 + k * 0.07), 1.61 + k * 0.05, 0.89], [s * (0.19 + k * 0.08), 1.56 + k * 0.05, 0.84]],
        [[0, 0.014, 0.014], [1, 0.004, 0.004]], antler, { seg: 5 });
  }
  body.blob([0, 1.325, 1.41], 0.04, 0.034, 0.032, 0x241d18, 7, 4);
  limb(body, [[0, 0.93, -0.88], [0, 0.90, -1.00], [0, 0.85, -1.06]],
    [[0, 0.05, 0.05], [0.6, 0.044, 0.044], [1, 0.02, 0.02]], rump, { seg: 7 });
  return assemble("reindeer", body, {
    frontHipY: 0.82, backHipY: 0.86, frontX: 0.16, backX: 0.19, frontZ: 0.52, backZ: -0.61,
    front: { pts: [[0, -0.02, 0], [0, -0.42, 0.015], [0, -0.81, 0.02], [0, -1, 0.06]],
      radii: [[0, 0.085, 0.095], [0.5, 0.058, 0.062], [1, 0.04, 0.044]], color: coat,
      sock: dark, sockFrom: 0.8, hoof: [0.082, 0.068, 0.15, hoof], footZ: 0.055,
      haunch: [0.11, 0.15, 0.16, coat, 0.02, 0] },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.03], [0, -0.81, -0.01], [0, -1, 0.055]],
      radii: [[0, 0.095, 0.11], [0.5, 0.062, 0.068], [1, 0.04, 0.046]], color: coat,
      sock: dark, sockFrom: 0.8, hoof: [0.085, 0.068, 0.155, hoof], footZ: 0.055,
      haunch: [0.13, 0.18, 0.185, coat, 0.01, -0.01] },
  });
}

function buildGoat() {
  const coat = 0xcbbfa8, dark = 0x6f6250, belly = 0xdfd6c4, horn = 0x5a5248;
  const beard = 0xd8d0be, hoof = 0x2a211a;
  const secs = [
    [-0.58, 0.64, 0.04, 0.07], [-0.52, 0.62, 0.16, 0.2], [-0.36, 0.61, 0.24, 0.28],
    [-0.1, 0.60, 0.25, 0.29], [0.18, 0.60, 0.24, 0.29], [0.40, 0.63, 0.23, 0.30],
    [0.56, 0.66, 0.17, 0.24], [0.64, 0.66, 0.06, 0.1],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < 0.48 ? belly : coat);
  limb(body, [[0, 0.63, 0.38], [0, 0.78, 0.5], [0, 0.93, 0.6], [0, 1.01, 0.67]],
    [[0, 0.13, 0.14], [0.45, 0.1, 0.11], [0.8, 0.085, 0.09], [1, 0.085, 0.085]], coat, { seg: 12 });
  limb(body, [[0, 1.03, 0.64], [0, 1.01, 0.74], [0, 0.96, 0.85], [0, 0.92, 0.94], [0, 0.90, 0.99]],
    [[0, 0.09, 0.09], [0.25, 0.10, 0.095], [0.55, 0.08, 0.075], [0.8, 0.055, 0.05], [1, 0.042, 0.038]],
    (j, i, p) => p[2] > 0.89 ? 0xa89d88 : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.09, 1.0, 0.785, 0.03);
    earLeaf(body, s, [0.09, 1.04, 0.68], [0.24, 1.06, 0.62], 0.055, 0.023, coat, 0xbaa894);
    limb(body, [[s * 0.07, 1.09, 0.66], [s * 0.13, 1.20, 0.58], [s * 0.19, 1.25, 0.50], [s * 0.18, 1.34, 0.48],
      [s * 0.13, 1.39, 0.53]], [[0, 0.038, 0.038], [0.4, 0.03, 0.03], [0.75, 0.02, 0.02], [1, 0.004, 0.004]],
      horn, { seg: 7 });
  }
  limb(body, [[0, 0.87, 0.97], [0, 0.81, 1.0], [0, 0.72, 1.01]],
    [[0, 0.038, 0.032], [0.6, 0.03, 0.026], [1, 0.01, 0.01]], beard, { seg: 6 });
  body.blob([0, 0.905, 1.0], 0.036, 0.03, 0.028, 0x2c241e, 7, 4);
  limb(body, [[0, 0.67, -0.56], [0, 0.68, -0.68], [0, 0.72, -0.75]],
    [[0, 0.04, 0.04], [0.6, 0.035, 0.035], [1, 0.015, 0.015]], coat, { seg: 7 });
  return assemble("goat", body, {
    frontHipY: 0.59, backHipY: 0.63, frontX: 0.14, backX: 0.17, frontZ: 0.35, backZ: -0.4,
    front: { pts: [[0, -0.02, 0], [0, -0.42, 0.015], [0, -0.8, 0.02], [0, -1, 0.055]],
      radii: [[0, 0.07, 0.078], [0.5, 0.05, 0.055], [1, 0.036, 0.04]], color: coat,
      sock: dark, sockFrom: 0.76, hoof: [0.07, 0.06, 0.125, hoof], footZ: 0.05,
      haunch: [0.08, 0.12, 0.13, coat, 0.02, 0] },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.025], [0, -0.8, -0.01], [0, -1, 0.05]],
      radii: [[0, 0.08, 0.09], [0.5, 0.054, 0.06], [1, 0.036, 0.042]], color: coat,
      sock: dark, sockFrom: 0.76, hoof: [0.072, 0.06, 0.13, hoof], footZ: 0.05,
      haunch: [0.105, 0.155, 0.155, coat, 0.01, -0.01] },
  });
}

function buildCanid(id, c) {
  const secs = c.secs;
  const body = bodyPart(secs, (j, i, p) => {
    if (p[1] < c.bellyY) return c.belly;
    if (c.back && p[1] > c.backY && p[2] > -0.48 && p[2] < 0.42) return c.back;
    return c.coat;
  });
  limb(body, c.neckPts, c.neckRadii, c.neckColor ?? c.coat, { seg: 12 });
  limb(body, c.headPts, c.headRadii,
    (j, i, p) => p[2] > c.muzzleZ ? c.muzzle : c.coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * c.eye[0], c.eye[1], c.eye[2], c.eye[3]);
    earLeaf(body, s, c.earBase, c.earTip, c.earWidth, c.earThick, c.earColor ?? c.coat, c.earInner ?? null);
    for (let k = 0; k < 3; k++)
      limb(body, [[s * c.cheek[0], c.cheek[1] - k * 0.03, c.cheek[2]],
        [s * (c.cheek[0] + 0.07), c.cheek[1] - 0.02 - k * 0.035, c.cheek[2] - 0.015]],
        [[0, 0.035, 0.045], [1, 0.004, 0.006]], c.belly, { seg: 5 });
  }
  body.blob([0, c.nose[1], c.nose[2]], c.nose[3], c.nose[3] * 0.8, c.nose[3] * 0.8, c.noseColor, 7, 4);
  if (c.whisker) whiskers(body, 0.045, c.nose[1] - 0.015, c.nose[2] - 0.02, 3, 0.22, 0.035, 0x2a2420);
  limb(body, c.tailPts, c.tailRadii,
    (j) => c.tailColor ? c.tailColor(j) : c.coat, { seg: 9 });
  return assemble(id, body, c.legs);
}

function buildFox() {
  const coat = 0xd8a860, belly = 0xf4e4c4, dark = 0x3a2a20, tip = 0xf4ecd8;
  const secs = [
    [-0.46, 0.42, 0.04, 0.06], [-0.40, 0.40, 0.13, 0.16], [-0.24, 0.39, 0.2, 0.21],
    [0.0, 0.38, 0.21, 0.2], [0.22, 0.39, 0.19, 0.19], [0.38, 0.42, 0.14, 0.15],
    [0.48, 0.44, 0.06, 0.08],
  ];
  return buildCanid("fox", {
    coat, belly, secs, bellyY: 0.32, back: dark, backY: 0.52, muzzle: 0xc79a5c, muzzleZ: 0.76,
    neckPts: [[0, 0.40, 0.36], [0, 0.49, 0.48], [0, 0.56, 0.59], [0, 0.59, 0.68]],
    neckRadii: [[0, 0.105, 0.11], [0.4, 0.09, 0.095], [0.8, 0.075, 0.08], [1, 0.072, 0.075]],
    headPts: [[0, 0.60, 0.66], [0, 0.585, 0.76], [0, 0.555, 0.87], [0, 0.535, 0.96], [0, 0.525, 1.01]],
    headRadii: [[0, 0.075, 0.075], [0.25, 0.09, 0.085], [0.55, 0.07, 0.065], [0.8, 0.045, 0.04], [1, 0.032, 0.028]],
    eye: [0.075, 0.605, 0.76, 0.026], nose: [0, 0.525, 1.02, 0.028], noseColor: 0x1c1410,
    earBase: [0.07, 0.64, 0.65], earTip: [0.13, 0.83, 0.61], earWidth: 0.06, earThick: 0.02,
    earColor: dark, earInner: 0xb07452, cheek: [0.075, 0.56, 0.78], whisker: true,
    tailPts: [[0, 0.43, -0.44], [0, 0.40, -0.65], [0, 0.31, -0.82], [0, 0.22, -0.94], [0, 0.16, -0.99]],
    tailRadii: [[0, 0.06, 0.06], [0.3, 0.105, 0.105], [0.62, 0.125, 0.125], [0.85, 0.09, 0.09], [1, 0.02, 0.02]],
    tailColor: (j) => j >= 10 ? tip : coat,
    legs: {
      frontHipY: 0.34, backHipY: 0.36, frontX: 0.1, backX: 0.12, frontZ: 0.25, backZ: -0.25,
      front: { pts: [[0, -0.02, 0], [0, -0.45, 0.015], [0, -0.8, 0.02], [0, -1, 0.055]],
        radii: [[0, 0.045, 0.05], [0.5, 0.032, 0.035], [1, 0.026, 0.028]], color: coat,
        sock: dark, sockFrom: 0.62, paw: [0.045, 0.028, 0.065, dark, 0.045] },
      back: { pts: [[0, -0.02, 0], [0, -0.45, -0.02], [0, -0.8, 0], [0, -1, 0.05]],
        radii: [[0, 0.055, 0.06], [0.5, 0.036, 0.04], [1, 0.027, 0.03]], color: coat,
        sock: dark, sockFrom: 0.62, haunch: [0.085, 0.115, 0.12, coat, 0, -0.01],
        paw: [0.048, 0.03, 0.07, dark, 0.05] },
    },
  });
}

function buildJackal() {
  const coat = 0xb08c52, belly = 0xd8c8a4, dark = 0x6a4e2c, tip = 0x2e2218;
  const secs = [
    [-0.52, 0.54, 0.04, 0.06], [-0.46, 0.52, 0.13, 0.16], [-0.28, 0.51, 0.19, 0.21],
    [0.0, 0.50, 0.2, 0.21], [0.25, 0.51, 0.18, 0.2], [0.43, 0.54, 0.14, 0.16],
    [0.55, 0.56, 0.06, 0.08],
  ];
  return buildCanid("jackal", {
    coat, belly, secs, bellyY: 0.43, back: dark, backY: 0.64, muzzle: 0xc7a878, muzzleZ: 0.87,
    neckPts: [[0, 0.53, 0.42], [0, 0.65, 0.55], [0, 0.74, 0.66], [0, 0.78, 0.75]],
    neckRadii: [[0, 0.11, 0.115], [0.4, 0.095, 0.1], [0.8, 0.078, 0.082], [1, 0.075, 0.078]],
    headPts: [[0, 0.79, 0.73], [0, 0.775, 0.84], [0, 0.745, 0.96], [0, 0.72, 1.06], [0, 0.71, 1.12]],
    headRadii: [[0, 0.078, 0.078], [0.25, 0.092, 0.088], [0.55, 0.07, 0.065], [0.8, 0.045, 0.04], [1, 0.032, 0.028]],
    eye: [0.076, 0.795, 0.84, 0.026], nose: [0, 0.71, 1.13, 0.03], noseColor: 0x1c1410,
    earBase: [0.075, 0.83, 0.72], earTip: [0.145, 1.02, 0.68], earWidth: 0.065, earThick: 0.021,
    earColor: coat, earInner: 0xa07854, cheek: [0.075, 0.74, 0.86], whisker: true,
    tailPts: [[0, 0.55, -0.5], [0, 0.5, -0.68], [0, 0.4, -0.82], [0, 0.3, -0.92], [0, 0.23, -0.97]],
    tailRadii: [[0, 0.055, 0.055], [0.35, 0.085, 0.085], [0.62, 0.09, 0.09], [0.85, 0.06, 0.06], [1, 0.018, 0.018]],
    tailColor: (j) => j >= 10 ? tip : coat,
    legs: {
      frontHipY: 0.45, backHipY: 0.48, frontX: 0.105, backX: 0.125, frontZ: 0.29, backZ: -0.28,
      front: { pts: [[0, -0.02, 0], [0, -0.45, 0.015], [0, -0.8, 0.02], [0, -1, 0.055]],
        radii: [[0, 0.05, 0.055], [0.5, 0.036, 0.04], [1, 0.029, 0.031]], color: coat,
        sock: dark, sockFrom: 0.68, paw: [0.05, 0.03, 0.07, dark, 0.048] },
      back: { pts: [[0, -0.02, 0], [0, -0.45, -0.02], [0, -0.8, 0], [0, -1, 0.05]],
        radii: [[0, 0.058, 0.064], [0.5, 0.038, 0.043], [1, 0.03, 0.033]], color: coat,
        sock: dark, sockFrom: 0.68, haunch: [0.09, 0.12, 0.125, coat, 0, -0.01],
        paw: [0.053, 0.032, 0.075, dark, 0.052] },
    },
  });
}

function buildWolf() {
  const coat = 0x6a6e78, belly = 0xa8aeb4, dark = 0x383c44, tip = 0x30343c;
  const secs = [
    [-0.68, 0.68, 0.05, 0.08], [-0.61, 0.66, 0.16, 0.2], [-0.4, 0.65, 0.25, 0.28],
    [-0.1, 0.64, 0.26, 0.28], [0.2, 0.65, 0.25, 0.29], [0.45, 0.68, 0.23, 0.28],
    [0.62, 0.7, 0.16, 0.21], [0.71, 0.71, 0.07, 0.1],
  ];
  return buildCanid("wolf", {
    coat, belly, secs, bellyY: 0.55, back: dark, backY: 0.79, muzzle: 0x9a9a9c, muzzleZ: 1.07,
    neckPts: [[0, 0.67, 0.56], [0, 0.82, 0.7], [0, 0.96, 0.82], [0, 1.02, 0.92]],
    neckRadii: [[0, 0.15, 0.16], [0.4, 0.13, 0.14], [0.8, 0.105, 0.11], [1, 0.095, 0.1]],
    headPts: [[0, 1.03, 0.9], [0, 1.01, 1.02], [0, 0.975, 1.16], [0, 0.945, 1.28], [0, 0.93, 1.35]],
    headRadii: [[0, 0.1, 0.1], [0.25, 0.115, 0.11], [0.55, 0.085, 0.078], [0.8, 0.055, 0.05], [1, 0.038, 0.034]],
    eye: [0.095, 1.035, 1.04, 0.03], nose: [0, 0.93, 1.36, 0.036], noseColor: 0x181414,
    earBase: [0.095, 1.08, 0.88], earTip: [0.17, 1.3, 0.84], earWidth: 0.075, earThick: 0.025,
    earColor: dark, earInner: 0x7a7270, cheek: [0.095, 0.98, 1.04], whisker: true,
    tailPts: [[0, 0.71, -0.66], [0, 0.64, -0.86], [0, 0.52, -1.02], [0, 0.38, -1.13], [0, 0.29, -1.18]],
    tailRadii: [[0, 0.075, 0.075], [0.35, 0.125, 0.125], [0.65, 0.13, 0.13], [0.88, 0.085, 0.085], [1, 0.02, 0.02]],
    tailColor: (j) => j >= 10 ? tip : coat,
    legs: {
      frontHipY: 0.58, backHipY: 0.61, frontX: 0.14, backX: 0.16, frontZ: 0.38, backZ: -0.38,
      front: { pts: [[0, -0.02, 0], [0, -0.44, 0.015], [0, -0.79, 0.02], [0, -1, 0.06]],
        radii: [[0, 0.07, 0.078], [0.5, 0.048, 0.052], [1, 0.037, 0.04]], color: coat,
        sock: dark, sockFrom: 0.66, paw: [0.062, 0.036, 0.085, dark, 0.052] },
      back: { pts: [[0, -0.02, 0], [0, -0.44, -0.025], [0, -0.79, -0.005], [0, -1, 0.055]],
        radii: [[0, 0.08, 0.09], [0.5, 0.052, 0.058], [1, 0.038, 0.043]], color: coat,
        sock: dark, sockFrom: 0.66, haunch: [0.115, 0.16, 0.17, coat, 0, -0.015],
        paw: [0.066, 0.038, 0.092, dark, 0.058] },
    },
  });
}

function buildBoar() {
  const coat = 0x5c4632, belly = 0x4a3828, dark = 0x2e2218, mane = 0x3a2a1c;
  const snout = 0x7a5a48, tusk = 0xe8e0cc, hoof = 0x221b16;
  const secs = [
    [-0.72, 0.50, 0.05, 0.07], [-0.66, 0.52, 0.18, 0.22], [-0.48, 0.55, 0.28, 0.30],
    [-0.2, 0.58, 0.30, 0.32], [0.15, 0.62, 0.30, 0.35], [0.45, 0.66, 0.31, 0.37],
    [0.65, 0.68, 0.27, 0.36], [0.78, 0.64, 0.20, 0.25], [0.86, 0.60, 0.09, 0.12],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < 0.42 ? belly : coat);
  for (let k = 0; k < 9; k++) {
    const z = -0.48 + k * 0.135;
    const [cy, rx, ry] = sample(secs, z);
    const a = (k % 2 - 0.5) * 0.16;
    const base = bodyPoint(secs, z, a, -0.015);
    const tip = [base[0] * 1.08, cy + ry + 0.11 + (k % 3) * 0.015, z - 0.11];
    limb(body, [base, tip], [[0, 0.035, 0.028], [1, 0.006, 0.006]], k % 2 ? mane : dark, { seg: 5 });
  }
  limb(body, [[0, 0.65, 0.72], [0, 0.66, 0.88], [0, 0.63, 1.06], [0, 0.60, 1.22], [0, 0.58, 1.34]],
    [[0, 0.23, 0.22], [0.3, 0.2, 0.19], [0.6, 0.17, 0.15], [0.85, 0.12, 0.10], [1, 0.085, 0.07]],
    (j, i, p) => p[2] > 1.22 ? snout : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.14, 0.70, 0.98, 0.025, 0x120e0a);
    earLeaf(body, s, [0.15, 0.82, 0.79], [0.22, 0.96, 0.72], 0.065, 0.025, coat, 0x6f5040);
    limb(body, [[s * 0.09, 0.52, 1.2], [s * 0.135, 0.58, 1.2], [s * 0.17, 0.67, 1.16]],
      [[0, 0.024, 0.024], [0.55, 0.018, 0.018], [1, 0.005, 0.005]], tusk, { seg: 6 });
  }
  body.blob([0, 0.585, 1.35], 0.09, 0.075, 0.055, snout, 10, 5);
  body.blob([-0.032, 0.59, 1.402], 0.018, 0.016, 0.01, 0x2a1c16, 5, 3);
  body.blob([0.032, 0.59, 1.402], 0.018, 0.016, 0.01, 0x2a1c16, 5, 3);
  limb(body, [[0, 0.57, -0.7], [0, 0.54, -0.84], [0, 0.47, -0.9]],
    [[0, 0.04, 0.04], [0.6, 0.032, 0.032], [1, 0.018, 0.018]], mane, { seg: 7 });
  return assemble("boar", body, {
    frontHipY: 0.48, backHipY: 0.45, frontX: 0.19, backX: 0.2, frontZ: 0.35, backZ: -0.4,
    front: { pts: [[0, -0.02, 0], [0, -0.42, 0.01], [0, -0.8, 0.015], [0, -1, 0.05]],
      radii: [[0, 0.095, 0.105], [0.5, 0.07, 0.075], [1, 0.05, 0.054]], color: coat,
      sock: dark, sockFrom: 0.78, hoof: [0.095, 0.06, 0.13, hoof], footZ: 0.045 },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.02], [0, -0.8, -0.005], [0, -1, 0.045]],
      radii: [[0, 0.105, 0.115], [0.5, 0.072, 0.08], [1, 0.05, 0.056]], color: coat,
      sock: dark, sockFrom: 0.78, haunch: [0.13, 0.17, 0.18, coat, 0.01, -0.01],
      hoof: [0.098, 0.06, 0.135, hoof], footZ: 0.045 },
  });
}

function buildBear(id, c) {
  const secs = [
    [-0.68, 0.72, 0.06, 0.1], [-0.6, 0.71, 0.22, 0.27], [-0.4, 0.73, 0.34, 0.36],
    [-0.1, 0.75, 0.37, 0.38], [0.22, 0.79, 0.38, 0.41], [0.48, 0.82, 0.37, 0.42],
    [0.66, 0.82, 0.30, 0.35], [0.78, 0.8, 0.19, 0.23], [0.86, 0.78, 0.07, 0.1],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < c.bellyY ? c.belly : c.coat);
  limb(body, [[0, 0.8, 0.58], [0, 0.86, 0.72], [0, 0.88, 0.85], [0, 0.86, 0.96]],
    [[0, 0.25, 0.24], [0.4, 0.21, 0.21], [0.8, 0.19, 0.19], [1, 0.18, 0.18]], c.coat, { seg: 14 });
  limb(body, [[0, 0.87, 0.95], [0, 0.86, 1.08], [0, 0.83, 1.22], [0, 0.8, 1.34], [0, 0.78, 1.4]],
    [[0, 0.17, 0.17], [0.25, 0.18, 0.175], [0.55, 0.145, 0.135], [0.8, 0.105, 0.095], [1, 0.078, 0.07]],
    (j, i, p) => p[2] > 1.22 ? c.muzzle : c.coat, { seg: 14 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.145, 0.92, 1.1, 0.032, 0x14100d);
    roundEar(body, s, [0.165, 1.03, 0.97], 0.07, 0.075, 0.05, c.coat, c.innerEar ?? c.muzzle);
    body.blob([s * 0.2, 0.8, 1.02], 0.095, 0.115, 0.11, c.coat, 9, 5);
  }
  body.blob([0, 0.805, 1.44], 0.07, 0.055, 0.045, c.noseColor, 8, 5);
  body.blob([0, 0.76, 1.385], 0.085, 0.06, 0.06, c.muzzle, 8, 5);
  body.blob([0, 0.78, -0.72], 0.09, 0.09, 0.07, c.coat, 8, 5);
  return assemble(id, body, {
    frontHipY: 0.68, backHipY: 0.66, frontX: 0.24, backX: 0.25, frontZ: 0.42, backZ: -0.45,
    front: { pts: [[0, -0.02, 0], [0, -0.42, 0.01], [0, -0.8, 0.015], [0, -1, 0.05]],
      radii: [[0, 0.13, 0.14], [0.5, 0.105, 0.11], [1, 0.085, 0.09]], color: c.coat,
      haunch: [0.16, 0.19, 0.19, c.coat, 0.02, 0],
      paw: [0.115, 0.062, 0.16, c.coat, 0.07], claws: c.claws },
    back: { pts: [[0, -0.02, 0], [0, -0.42, -0.02], [0, -0.8, -0.005], [0, -1, 0.045]],
      radii: [[0, 0.14, 0.15], [0.5, 0.11, 0.12], [1, 0.088, 0.094]], color: c.coat,
      haunch: [0.18, 0.21, 0.21, c.coat, 0.01, -0.01],
      paw: [0.12, 0.065, 0.17, c.coat, 0.075], claws: c.claws },
  }, []);
}

function buildBearSpecies() {
  return buildBear("bear", {
    coat: 0x4c3826, belly: 0x3a2a1c, muzzle: 0x8a6a4c, innerEar: 0x6a4a36,
    noseColor: 0x1c1410, claws: 0xd8c8a8, bellyY: 0.66,
  });
}

function buildSnowBear() {
  return buildBear("snow_bear", {
    coat: 0xe4e8ea, belly: 0xd0d8de, muzzle: 0xcdd2d6, innerEar: 0xb8c0c6,
    noseColor: 0x2a2a30, claws: 0x444048, bellyY: 0.66,
  });
}

function buildMonkey() {
  const coat = 0x7a5a3c, dark = 0x4a3220, belly = 0xa78560, face = 0xc79a76;
  const secs = [
    [-0.34, 0.39, 0.03, 0.04], [-0.3, 0.38, 0.1, 0.11], [-0.18, 0.37, 0.15, 0.15],
    [0.0, 0.36, 0.16, 0.15], [0.17, 0.37, 0.15, 0.15], [0.3, 0.4, 0.11, 0.12],
    [0.38, 0.43, 0.05, 0.06],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < 0.31 ? belly : coat);
  limb(body, [[0, 0.39, 0.28], [0, 0.49, 0.37], [0, 0.58, 0.45], [0, 0.63, 0.54]],
    [[0, 0.08, 0.085], [0.4, 0.095, 0.1], [0.8, 0.11, 0.11], [1, 0.13, 0.135]], coat, { seg: 12 });
  limb(body, [[0, 0.65, 0.53], [0, 0.67, 0.63], [0, 0.64, 0.74], [0, 0.59, 0.82], [0, 0.55, 0.86]],
    [[0, 0.115, 0.12], [0.28, 0.16, 0.155], [0.58, 0.145, 0.14], [0.82, 0.105, 0.095], [1, 0.07, 0.062]],
    (j, i, p) => p[2] > 0.74 ? face : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.09, 0.68, 0.72, 0.028);
    roundEar(body, s, [0.165, 0.67, 0.57], 0.06, 0.07, 0.035, face, 0x9a6a52);
    body.blob([s * 0.11, 0.62, 0.72], 0.05, 0.06, 0.045, face, 8, 4);
  }
  body.blob([0, 0.57, 0.87], 0.05, 0.04, 0.035, face, 8, 4);
  body.blob([-0.022, 0.575, 0.902], 0.011, 0.012, 0.008, 0x2a1c16, 5, 3);
  body.blob([0.022, 0.575, 0.902], 0.011, 0.012, 0.008, 0x2a1c16, 5, 3);
  limb(body, [[0, 0.39, -0.34], [0, 0.42, -0.55], [0, 0.55, -0.72], [0, 0.74, -0.78],
    [0, 0.86, -0.69], [0, 0.89, -0.55]],
    [[0, 0.045, 0.045], [0.3, 0.035, 0.035], [0.6, 0.028, 0.028], [0.85, 0.022, 0.022], [1, 0.014, 0.014]],
    (j) => j >= 12 ? dark : coat, { seg: 7 });
  return assemble("monkey", body, {
    frontHipY: 0.31, backHipY: 0.33, frontX: 0.13, backX: 0.14, frontZ: 0.23, backZ: -0.21,
    front: { pts: [[0, -0.02, 0], [0, -0.45, 0.02], [0, -0.8, 0.03], [0, -1, 0.08]],
      radii: [[0, 0.05, 0.055], [0.45, 0.038, 0.042], [1, 0.032, 0.034]], color: coat,
      sock: face, sockFrom: 0.72, paw: [0.055, 0.03, 0.075, face, 0.05] },
    back: { pts: [[0, -0.02, 0], [0, -0.45, -0.02], [0, -0.8, 0], [0, -1, 0.05]],
      radii: [[0, 0.058, 0.064], [0.45, 0.042, 0.046], [1, 0.033, 0.036]], color: coat,
      sock: face, sockFrom: 0.72, haunch: [0.08, 0.11, 0.115, coat, 0, -0.01],
      paw: [0.06, 0.032, 0.085, face, 0.055] },
  });
}

function buildTiger() {
  const coat = 0xd88a34, belly = 0xf0e4cc, stripeCol = 0x2a1c14, dark = 0x3a2416;
  const muzzle = 0xf0e2c8, nose = 0x8a3a2a;
  const secs = [
    [-0.72, 0.66, 0.05, 0.08], [-0.65, 0.64, 0.17, 0.22], [-0.44, 0.63, 0.27, 0.3],
    [-0.12, 0.62, 0.29, 0.31], [0.2, 0.64, 0.29, 0.33], [0.46, 0.68, 0.27, 0.33],
    [0.64, 0.7, 0.2, 0.26], [0.73, 0.7, 0.08, 0.11],
  ];
  const body = bodyPart(secs, (j, i, p) => p[1] < 0.51 ? belly : coat);
  for (const z of [-0.52, -0.38, -0.24, -0.1, 0.04, 0.18, 0.32, 0.46, 0.57]) {
    stripe(body, secs, z, 0.045, stripeCol, 0.012, 5);
    if (z > -0.4 && z < 0.4)
      stripe(body, secs, z, 0.04, stripeCol, 0.012, 3, 1.45, 2.35);
  }
  limb(body, [[0, 0.67, 0.54], [0, 0.77, 0.68], [0, 0.85, 0.8], [0, 0.88, 0.9]],
    [[0, 0.18, 0.19], [0.4, 0.16, 0.17], [0.8, 0.14, 0.145], [1, 0.135, 0.14]], coat, { seg: 12 });
  limb(body, [[0, 0.9, 0.88], [0, 0.9, 1.0], [0, 0.87, 1.12], [0, 0.83, 1.22], [0, 0.81, 1.28]],
    [[0, 0.135, 0.135], [0.25, 0.15, 0.145], [0.55, 0.125, 0.115], [0.8, 0.09, 0.082], [1, 0.065, 0.058]],
    (j, i, p) => p[2] > 1.1 ? muzzle : coat, { seg: 12 });
  for (const s of [-1, 1]) {
    eye(body, s * 0.115, 0.94, 1.02, 0.032, 0xd8c070);
    eye(body, s * 0.115, 0.94, 1.026, 0.019, 0x14100c);
    roundEar(body, s, [0.135, 1.03, 0.88], 0.065, 0.07, 0.045, coat, 0xe8d4b0);
    body.blob([s * 0.15, 0.82, 0.96], 0.085, 0.095, 0.08, muzzle, 8, 4);
    for (let k = 0; k < 3; k++)
      limb(body, [[s * 0.13, 0.96 + k * 0.02, 0.88 + k * 0.04], [s * 0.105, 0.97 + k * 0.02, 0.98 + k * 0.035]],
        [[0, 0.014, 0.014], [1, 0.004, 0.004]], stripeCol, { seg: 4 });
    for (let k = 0; k < 3; k++)
      limb(body, [[s * 0.08, 0.84 - k * 0.015, 1.18], [s * (0.16 + k * 0.025), 0.82 - k * 0.02, 1.16]],
        [[0, 0.012, 0.012], [1, 0.003, 0.003]], 0xe8e0d0, { seg: 4 });
  }
  body.blob([0, 0.825, 1.3], 0.06, 0.045, 0.04, nose, 8, 4);
  body.blob([0, 0.775, 1.24], 0.08, 0.055, 0.055, muzzle, 8, 4);
  limb(body, [[0, 0.67, -0.68], [0, 0.63, -0.9], [0, 0.56, -1.12], [0, 0.5, -1.34], [0, 0.49, -1.52],
    [0, 0.55, -1.63]],
    [[0, 0.075, 0.075], [0.25, 0.065, 0.065], [0.5, 0.055, 0.055], [0.75, 0.045, 0.045], [0.92, 0.035, 0.035], [1, 0.022, 0.022]],
    (j) => (Math.floor(j / 4) % 2 ? stripeCol : coat), { seg: 8 });
  return assemble("tiger", body, {
    frontHipY: 0.59, backHipY: 0.58, frontX: 0.18, backX: 0.19, frontZ: 0.38, backZ: -0.4,
    front: { pts: [[0, -0.02, 0], [0, -0.43, 0.015], [0, -0.8, 0.02], [0, -1, 0.06]],
      radii: [[0, 0.095, 0.105], [0.5, 0.072, 0.078], [1, 0.06, 0.065]], color: coat,
      sock: belly, sockFrom: 0.55, haunch: [0.125, 0.16, 0.16, coat, 0.01, 0],
      paw: [0.085, 0.045, 0.115, belly, 0.06] },
    back: { pts: [[0, -0.02, 0], [0, -0.43, -0.02], [0, -0.8, -0.005], [0, -1, 0.055]],
      radii: [[0, 0.105, 0.115], [0.5, 0.076, 0.084], [1, 0.062, 0.068]], color: coat,
      sock: belly, sockFrom: 0.55, haunch: [0.14, 0.18, 0.19, coat, 0.01, -0.01],
      paw: [0.09, 0.048, 0.125, belly, 0.065] },
  });
}

export const ANIMAL_IDS = [
  "rabbit", "deer", "goat", "monkey", "fox", "reindeer",
  "boar", "wolf", "jackal", "bear", "tiger", "snow_bear",
];

export const ANIMAL_MATERIALS = { vertex: {} };

export function buildAnimalModel(id) {
  switch (id) {
    case "rabbit": return buildRabbit();
    case "deer": return buildDeer();
    case "goat": return buildGoat();
    case "monkey": return buildMonkey();
    case "fox": return buildFox();
    case "reindeer": return buildReindeer();
    case "boar": return buildBoar();
    case "wolf": return buildWolf();
    case "jackal": return buildJackal();
    case "bear": return buildBearSpecies();
    case "tiger": return buildTiger();
    case "snow_bear": return buildSnowBear();
    default: throw new Error("unknown animal " + id);
  }
}
