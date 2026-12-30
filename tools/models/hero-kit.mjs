// tools/models/hero-kit.mjs — 히어로 모델 빌더 공용 부품 (관절·몸통·손·발·내보내기)
//   인물별 빌더(hero-player.mjs 등)가 가져다 쓴다. 단독 실행하지 않는다.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { add, sub, mul, norm, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { SkinBuilder } from "../../src/game/hero-mesh.js";
import { PALETTE, SHADE_RANGE } from "../../src/game/hero-materials.js";
import { BONE_NAMES, DEFORM_BONE_NAMES, makeSkeleton, skinPart, writeSkinnedGltf } from "./skeleton.mjs";

export const PI = Math.PI, TAU = PI * 2;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

// 관절 위치 (정면 +Z, Left = +X)
const SIDE = {
  Shoulder: [0.06, 1.462, 0], Arm: [0.21, 1.43, 0], ForeArm: [0.262, 1.14, -0.006], Hand: [0.278, 0.9, 0.01],
  UpLeg: [0.092, 0.95, 0], Leg: [0.094, 0.51, 0.006], Foot: [0.094, 0.1, -0.008], ToeBase: [0.094, 0.024, 0.088], Toe_End: [0.094, 0.018, 0.164],
};
export const HERO_JOINTS = {
  "mixamorig:Hips": [0, 0.98, 0], "mixamorig:Spine": [0, 1.095, 0], "mixamorig:Spine1": [0, 1.235, 0], "mixamorig:Spine2": [0, 1.375, 0],
  "mixamorig:Neck": [0, 1.54, 0], "mixamorig:Head": [0, 1.6, 0.004],
  ...Object.fromEntries(Object.entries(SIDE).flatMap(([n, [x, y, z]]) => [["mixamorig:Left" + n, [x, y, z]], ["mixamorig:Right" + n, [-x, y, z]]])),
};

// ---------- 몸통 단면 [y, 반폭, 앞, 뒤] ----------
export const TORSO = [
  [0.97, 0.146, 0.104, 0.106], [1.05, 0.13, 0.096, 0.096], [1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106],
  [1.32, 0.18, 0.127, 0.112], [1.4, 0.197, 0.122, 0.112], [1.455, 0.2, 0.103, 0.102], [1.505, 0.172, 0.086, 0.092],
  [1.545, 0.114, 0.076, 0.08], [1.572, 0.068, 0.066, 0.066],
];
export const torsoPoint = (a, y, pad = 0) => {
  const [rx, rf, rb] = sample(TORSO, y), c = Math.cos(a), s = Math.sin(a);
  return [(rx + pad) * Math.sign(s) * Math.abs(s) ** 0.82, y, Math.sign(c) * Math.abs(c) ** 0.82 * ((c > 0 ? rf : rb) + pad)];
};
export const frontZ = (x, y, pad = 0) => {
  const [rx, rf] = sample(TORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
  return (rf + pad) * Math.max(0, 1 - s * s) ** 0.41;
};
// 척추 사슬: 관절 높이 앞뒤로 부드럽게 넘긴다
const SPINE = [["Hips", 1.095, 0.045], ["Spine", 1.235, 0.05], ["Spine1", 1.375, 0.05], ["Spine2", 1.54, 0.025], ["Neck", 1.6, 0.025], ["Head", 9, 0.01]];
export const bodyWeights = (p) => {
  let below = 1;
  return SPINE.map(([bone, top, half]) => {
    const up = smooth(top - half, top + half, p[1]), w = below * (1 - up);
    below *= up;
    return [bone, w];
  });
};
// 가슴·배의 천 주름: 각도·높이에 따른 반지름 변화와 그늘
export const foldTorso = (a, y) => {
  const waist = Math.exp(-(((y - 1.13) / 0.075) ** 2)), pit = Math.exp(-(((y - 1.31) / 0.09) ** 2)) * Math.abs(Math.sin(a));
  return Math.sin(a * 13 + Math.sin(y * 31)) * 0.0042 * waist + Math.sin(y * 95 + a * 5) * 0.0035 * pit;
};

// 겉옷 위를 따라 붙는 띠(깃·가슴끈). points = [[x, y], ...]
export const makeBand = (b) => {
  return (mat, points, width, pad, thick = 0.004) => {
    const pts = spline(points.map(([x, y]) => [x, y, 0]), 8);
    let len = 0;
    const lens = pts.map((p, i) => (len += i ? Math.hypot(...sub(p, pts[i - 1])) : 0));
    const rows = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), side = [-t[1], t[0], 0];
      return [-0.5, -0.36, 0, 0.36, 0.5].map((k) => {
        const q = add(p, mul(side, k * width));
        return [q[0], q[1], frontZ(q[0], q[1], pad) + (Math.abs(k) < 0.45 ? thick : 0)];
      });
    });
    b.grid(mat, rows, { w: bodyWeights, ref: (m) => [m[0], m[1], 0], uv: (p, j, i) => [lens[j] / 0.09, i / 4] });
  };
};

// ---------- 손: 손바닥 + 마디가 있는 손가락. curl=1 이면 자루를 감아쥔다 ----------
export function buildHand(b, s, curl = s < 0 ? 1 : 0.45) {
  const side = s > 0 ? "Left" : "Right", fore = side + "ForeArm", wrist = side + "Hand";
  // 손: 손바닥 + 마디가 있는 손가락. 오른손은 칼자루를 감아쥔다
  const hx = s * 0.28; // 오른손(−X)은 칼자루를 감아쥔다
  const hw = (p) => { const h = smooth(0.915, 0.875, p[1]); return [[fore, 1 - h], [wrist, h]]; };
  b.tube("hand", [[hx, 0.91, 0.008], [hx, 0.882, 0.01], [hx + s * 0.003, 0.853, 0.012], [hx + s * 0.002, 0.828, 0.012]],
    (t) => [mix(0.022, 0.017, t), mix(0.027, 0.039, Math.sin(t * PI * 0.65))], { seg: 16, up: [1, 0, 0], w: hw });
  for (let f = 0; f < 4; f++) {
    const z = 0.04 - f * 0.0188, len = [0.95, 1.05, 1, 0.82][f];
    const p0 = [hx + s * 0.004, 0.838, z], p1 = [hx + s * (0.008 - curl * 0.006), 0.8 + (1 - len) * 0.02, z * 1.02];
    const p2 = [hx - s * (0.004 + curl * 0.02), mix(0.772, 0.797, curl), z * 1.02];
    const p3 = [hx - s * (0.008 + curl * 0.022), mix(0.752, 0.826, curl), z];
    b.tube("hand", spline([p0, p1, p2, p3], 5), (t) => mix(0.0096, 0.007, t) * (1 + 0.1 * Math.max(0, Math.sin(t * PI * 3))),
      { seg: 10, up: [0, 0, 1], w: hw });
  }
  b.tube("hand", spline([[hx - s * 0.008, 0.885, 0.03], [hx - s * 0.016, 0.852, 0.052], [hx - s * (0.02 + curl * 0.01), 0.824, 0.05],
    [hx - s * (0.018 + curl * 0.02), 0.808, 0.042 - curl * 0.008]], 5), (t) => mix(0.0145, 0.008, t),
    { seg: 10, up: [0, 0, 1], w: hw });
}

export const footWeights = (s) => {
  const side = s > 0 ? "Left" : "Right", shin = side + "Leg";
  return (p) => {
    const foot = smooth(0.15, 0.08, p[1]), toe = foot * smooth(0.065, 0.11, p[2]);
    return [[shin, 1 - foot], [side + "Foot", foot - toe], [side + "ToeBase", toe]];
  };
};

// ---------- 발: 뒤꿈치→코 단면. 코끝이 살짝 들린 화(靴) ----------
export function buildFoot(b, s, w, { sole = "leatherDark", welt = "leather" } = {}) {
  const x = s * 0.094;
  // 발: 뒤꿈치→코 단면. 코끝이 살짝 들린 화(靴)
  const sec = [[-0.064, 0.026, 0.05, 0.012], [-0.045, 0.046, 0.094, 0.008], [-0.005, 0.052, 0.108, 0.008], [0.04, 0.052, 0.08, 0.008],
    [0.09, 0.05, 0.056, 0.008], [0.125, 0.04, 0.046, 0.012], [0.15, 0.022, 0.036, 0.024], [0.162, 0.004, 0.03, 0.034]];
  const ring = ([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
    const mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.7 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.7 * h, z];
  });
  const foot = [ring([-0.066, 0.002, 0.04, 0.03]), ...sec.map(ring)];
  b.grid(sole, foot, { w });
  b.grid(welt, sec.map(([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU;
    return [x + Math.cos(a) * (rx + 0.004), bot + 0.004 + Math.sin(a) * 0.012, z];
  })), { w });
}

// ---------- 인물 공용: 고정 가중치 · 터럭 ----------
export const headW = () => [["Head", 1]];
export const hipsW = () => [["Hips", 1]];
export const center = (m) => [0, m[1], 0];
export const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
export const flat = (width, thick, tip = 0.1) => (t) => {
  const k = Math.max(tip, Math.sin(PI * (0.12 + t * 0.86)) ** 0.7);
  return [width * k, thick * k];
};
/** 뿌리(t=0)와 끝(t=1)이 가늘어지는 터럭: 털이 살갗에서 돋아난 것처럼 보인다 */
export const tuft = (width, thick, root = 0.3) => (t) => {
  const k = Math.max(0.07, smooth(-0.02, root, t) * (1 - 0.88 * smooth(0.55, 1, t)));
  return [width * k, thick * k];
};
/** 터럭 한 올: pts 를 지나는 관. into 로 흔들림 묶음을 고른다 */
export const makeLock = (b) => (mat, pts, radius, { w = headW, steps = 4, seg = 5, up = [1, 0, 0], into = b, color } = {}) => {
  const path = spline(pts, steps);
  into.tube(mat, path, radius, { seg, w, up, color, uv: (p, j, i) => [i / 8 + pts[1][0] * 7, j / path.length] });
};

// ---------- 팔 가중치 · 소매 ----------
export const armWeights = (s) => {
  const side = s > 0 ? "Left" : "Right", fore = side + "ForeArm", arm = side + "Arm", shoulder = side + "Shoulder";
  return (p) => {
  const sh = clamp(smooth(1.475, 1.385, p[1]) + smooth(0.19, 0.25, p[0] * s) * 0.5, 0, 1);
  const el = smooth(1.21, 1.08, p[1]);
  return [["Spine2", (1 - sh) * 0.45], [shoulder, (1 - sh) * 0.55], [arm, sh * (1 - el)], [fore, sh * el]];
  };
};
/** 소매 단면. profile = [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이] (위→아래) */
export function sleeveShape(s, profile) {
  const rows = [...profile].reverse(), at = (y) => sample(rows, y);
  const ringAt = (y, grow = 0) => {
    const [x, rx, rf, rb] = at(y);
    return range(36, (t) => {
      const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
      const back = Math.max(0, -c);
      const fold = 1 + 0.05 * Math.sin(a * 6 + y * 26) + 0.05 * Math.sin(y * 120 + a) * Math.exp(-(((y - 1.14) / 0.09) ** 2));
      return [s * x + sn * (rx + grow) * fold * (1 - 0.62 * back ** 1.6),
        y - back ** 3 * smooth(1.2, 1.0, y) * 0.012,
        c * ((c > 0 ? rf : rb) + grow) * fold - 0.004];
    });
  };
  return { ringAt, ref: (m) => [s * at(m[1])[0], m[1], 0] };
}

// ---------- 긴 도포 자락(발목) + 겉자락 ----------
export const TOP = 1.05, HEM = 0.11, COAT_HEM = 0.17;
export const robeWeights = (p) => {
  const t = clamp((TOP - p[1]) / (TOP - HEM), 0, 1);
  const front = smooth(-0.08, 0.05, p[2]);
  const leg = smooth(0.02, 0.4, t) * mix(0.6, 0.72, front);
  const left = smooth(-0.1, 0.1, p[0]), knee = smooth(0.6, 0.38, p[1]) * 0.55;
  return [["Hips", 1 - leg], ["LeftUpLeg", leg * left * (1 - knee)], ["LeftLeg", leg * left * knee],
    ["RightUpLeg", leg * (1 - left) * (1 - knee)], ["RightLeg", leg * (1 - left) * knee]];
};
export function skirtPoint(a, t, coat, lift = 0) {
  const flare = t ** 0.85, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * (0.06 * Math.sin(a * 10 + 0.6) + 0.025 * Math.sin(a * 21));
  const pad = (coat ? 0.014 + t * 0.012 : 0) + lift;
  const rx = mix(0.142, coat ? 0.248 : 0.228, flare) * pleat + pad;
  const rz = mix(c > 0 ? 0.107 : 0.11, c > 0 ? 0.17 : coat ? 0.235 : 0.2, flare) * pleat + pad;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(TOP, coat ? COAT_HEM - (c < 0 ? 0.03 : 0) : HEM, t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}

// ---------- 내보내기 ----------
const boneIndex = Object.fromEntries(BONE_NAMES.map((n, i) => [n.replace("mixamorig:", ""), i]));
export const make = () => new SkinBuilder(boneIndex);

/** SkinBuilder 묶음 → glTF 프리미티브 목록(재질 단위) */
function primitives(builder) {
  const list = [];
  for (const [material, p] of builder.parts) {
    const part = { pos: p.pos, nor: p.nor, uv: p.uv, idx: p.idx, col: p.col.map((v) => v / SHADE_RANGE) };
    let v = 0;
    const solve = () => { const at = v++ * 4; return [0, 1, 2, 3].map((k) => [p.si[at + k], p.sw[at + k]]).filter((e) => e[1] > 0); };
    list.push({ material, ...skinPart(part, null, solve, { tag: material, slot: "hero" }) });
  }
  return list;
}

function materialDefs(palette) {
  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return Object.fromEntries(Object.entries(palette).map(([name, [hex, rough, metal]]) => [name, {
    name, doubleSided: true, extras: { smooth: true, hero: true },
    pbrMetallicRoughness: {
      baseColorFactor: [...[16, 8, 0].map((s) => +Math.min(1, linear(((hex >> s) & 255) / 255) * SHADE_RANGE).toFixed(4)), 1],
      metallicFactor: metal, roughnessFactor: rough,
    },
  }]));
}

/** groups = { 슬롯 이름: SkinBuilder }. assets/models/<name>.gltf 로 쓴다 */
export function writeHero(name, groups, { generator, palette = PALETTE } = {}) {
  const meshNodes = Object.entries(groups).map(([slot, b]) => ({ name: slot, primitives: primitives(b), noShadow: slot === "blink" }));
  const out = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "models", name + ".gltf");
  const stats = writeSkinnedGltf(out, {
    generator, sceneName: name, rootName: name,
    skel: makeSkeleton(HERO_JOINTS), meshNodes, materials: materialDefs(palette),
    extras: { rig: "mixamo-24-shared", bones: BONE_NAMES, deformBones: DEFORM_BONE_NAMES, front: "+Z", leftAxis: "+X" },
  });
  console.log(`${name}.gltf: ${stats.tris} tris, ${stats.verts} verts, ${(stats.bytes / 1024 / 1024).toFixed(2)} MB`);
  return stats;
}
