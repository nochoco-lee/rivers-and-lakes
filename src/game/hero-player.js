// hero-player.js — 주인공 전용 히어로 모델. 뼈대(스킨 메시)·머리카락·의상·교체 무기·흔들림.
// 관절 이름은 일반 인물과 같아서 characters.js의 걷기·공격·탑승·가부좌 동작을 그대로 쓴다.
import { add, sub, mul, norm, cross, spline, sample, mix, clamp } from "./geom.js?v=202612291430";
import { SkinBuilder, canvasTexture, normalTexture, random } from "./hero-mesh.js?v=202612291430";
import { buildHead, faceTextures, headPoint } from "./hero-face.js?v=202612291430";

const PI = Math.PI, TAU = PI * 2;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

// ---------- 뼈대: [이름, 부모, 바인드 위치] ----------
const BONES = [
  ["root", null, [0, 0, 0]], ["upper", "root", [0, 0, 0]], ["chest", "upper", [0, 1.2, 0]],
  ["head", "chest", [0, 1.575, 0]],
  ...[["l", -1], ["r", 1]].flatMap(([k, s]) => [
    ["arm_" + k, "chest", [s * 0.21, 1.43, 0]], ["fore_" + k, "arm_" + k, [s * 0.262, 1.14, -0.006]],
    ["grip_" + k, "fore_" + k, [s * 0.28, 0.842, 0.012]],
    ["leg_" + k, "root", [s * 0.092, 0.95, 0]], ["shin_" + k, "leg_" + k, [s * 0.094, 0.51, 0.004]],
    ["sash_" + k + "0", "upper", [s * 0.045, 1.03, 0.14]], ["sash_" + k + "1", "sash_" + k + "0", [s * 0.055, 0.82, 0.185]],
  ]),
  ["skirt_f", "upper", [0, 1.04, 0]], ["skirt_b", "upper", [0, 1.04, 0]],
  ["tail0", "head", [0, 1.885, -0.1]], ["tail1", "tail0", [0, 1.76, -0.17]], ["tail2", "tail1", [0, 1.58, -0.18]],
  ["tail3", "tail2", [0, 1.4, -0.175]],
  ["rib0", "head", [0, 1.885, -0.11]], ["rib1", "rib0", [0, 1.75, -0.21]],
  ["jade0", "upper", [0.11, 1.04, 0.11]],
];

// ---------- 재질 ----------
function makeMaterials(renderer) {
  const rnd = random(11);
  const N = 128, noise = Float32Array.from({ length: N * N }, () => rnd());
  const at = (x, y) => noise[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  const weave = (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 0.65 : 0.35) + (at(x, y) - 0.5) * 0.5;
  const cloth = canvasTexture(N, N, (ctx) => {
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = clamp(232 + (weave(x, y) - 0.5) * 34 + (at(x >> 3, y) - 0.5) * 18 + (at(x, y >> 3) - 0.5) * 18, 0, 255);
      img.data.set([v, v, v, 255], (y * N + x) * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat: true });
  const clothN = normalTexture(N, weave, 0.9);
  const grain = (x, y) => at(x >> 1, y >> 1) * 0.6 + at(x >> 3, y >> 3) * 0.4;
  const leather = canvasTexture(N, N, (ctx) => {
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = clamp(200 + (grain(x, y) - 0.5) * 110, 0, 255);
      img.data.set([v, v, v, 255], (y * N + x) * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat: true });
  const leatherN = normalTexture(N, grain, 1.4);
  // 구름무늬 금사 비단 (깃·단·띠)
  const brocade = canvasTexture(256, 128, (ctx, W, H) => {
    ctx.fillStyle = "#14233f"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d9b45c"; ctx.lineCap = "round";
    ctx.lineWidth = 7; for (const y of [8, H - 8]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.lineWidth = 2; for (const y of [19, H - 19]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.lineWidth = 4.5;
    for (let k = 0; k < 4; k++) {
      const x = k * 64 + 32, y = H / 2 + (k % 2 ? 9 : -9);
      for (const [dx, dy, r, a0, a1] of [[-9, 0, 12, 0.6, 5.4], [9, -3, 10, 3.6, 8.6], [1, 9, 7, 0, 4.4]]) {
        ctx.beginPath(); ctx.arc(x + dx, y + dy, r, a0, a1); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x + 18, y + 6); ctx.quadraticCurveTo(x + 30, y + 18, x + 40, y + 2); ctx.stroke();
    }
  }, { repeat: true });
  const strands = canvasTexture(256, 256, (ctx, W, H) => {
    ctx.fillStyle = "#8a8a8a"; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const x = rnd() * W, v = 60 + rnd() * 195;
      ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`; ctx.lineWidth = 0.6 + rnd() * 1.6;
      ctx.beginPath(); ctx.moveTo(x, -4);
      ctx.bezierCurveTo(x + (rnd() - 0.5) * 8, H * 0.33, x + (rnd() - 0.5) * 8, H * 0.66, x + (rnd() - 0.5) * 4, H + 4);
      ctx.stroke();
    }
    const gl = ctx.createLinearGradient(0, 0, 0, H); // 결을 가로지르는 윤기 띠
    for (const [p, a] of [[0, 0], [0.26, 0], [0.34, 0.32], [0.42, 0], [0.7, 0], [0.76, 0.18], [0.82, 0], [1, 0]])
      gl.addColorStop(p, `rgba(255,255,255,${a})`);
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
  }, { repeat: true });
  const strandN = normalTexture(N, (x) => at(x, 0) * 0.7 + at(x >> 2, 3) * 0.3, 1.2);
  const { face, eye } = faceTextures();

  // 하늘·지면빛을 담은 작은 환경맵: 금속·가죽·머리카락이 입체로 읽힌다
  let env = null;
  try {
    const sky = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 24, 16), col = [];
    const top = new THREE.Color(0.55, 0.7, 1.0), mid = new THREE.Color(1.0, 0.86, 0.66), low = new THREE.Color(0.12, 0.09, 0.07);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i) / 10;
      const c = y > 0 ? mid.clone().lerp(top, Math.min(1, y * 2)) : mid.clone().lerp(low, Math.min(1, -y * 3));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    sky.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 4) }));
    lamp.position.set(5, 6, 4); sky.add(lamp);
    const pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromScene(sky, 0.04).texture;
    pmrem.dispose();
  } catch (e) { /* 환경맵 없이도 그린다 */ }

  const rim = { value: 0.55 };
  const all = [];
  const std = (color, o = {}) => {
    const { envAmount = 0.35, rimAmount = 1, ...rest } = o;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, ...rest });
    m.color.setHex(color).convertSRGBToLinear();
    if (env) { m.envMap = env; m.envMapIntensity = envAmount; }
    m.onBeforeCompile = (shader) => { // 윤곽을 살리는 가장자리 빛
      shader.uniforms.heroRim = rim;
      shader.fragmentShader = "uniform float heroRim;\n" + shader.fragmentShader.replace("#include <output_fragment>",
        `outgoingLight += vec3(0.55, 0.68, 0.95) * (diffuseColor.rgb + 0.06) * heroRim * ${rimAmount.toFixed(2)}
          * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);\n#include <output_fragment>`);
    };
    m.customProgramCacheKey = () => "hero" + rimAmount;
    m.userData.sharedMat = true;
    m.userData.envAmount = envAmount;
    m.userData.glow = m.emissive.clone(); m.userData.glowAmount = m.emissiveIntensity;
    all.push(m);
    return m;
  };
  const fabric = (color, o) => std(color, { map: cloth, normalMap: clothN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.84, ...o });
  const skin = std(0xffffff, { map: face, roughness: 0.6, envAmount: 0.16, rimAmount: 0.5 });
  skin.emissive.setRGB(1, 1, 1); skin.emissiveMap = face; skin.emissiveIntensity = 0.09; // 얼굴 그늘을 부드럽게
  const hand = std(0xc99072, { roughness: 0.62, envAmount: 0.16, rimAmount: 0.6 });
  const materials = {
    skin, hand,
    eye: std(0xffffff, { map: eye, roughness: 0.16, envAmount: 0.3, rimAmount: 0 }),
    lash: std(0x170e09, { roughness: 0.7, envAmount: 0, rimAmount: 0 }),
    hair: std(0x3a2b23, { map: strands, normalMap: strandN, roughness: 0.42, envAmount: 0.5, rimAmount: 1.3 }),
    robe: fabric(0x2f5f93), robeDark: fabric(0x1c2f52), inner: fabric(0xeae5d9, { roughness: 0.9 }),
    sash: fabric(0xa3302c, { roughness: 0.66 }), trousers: fabric(0x2b2e3a),
    trim: std(0xffffff, { map: brocade, roughness: 0.5, metalness: 0.28, envAmount: 0.6 }),
    leather: std(0x5a3b28, { map: leather, normalMap: leatherN, roughness: 0.55, envAmount: 0.45 }),
    leatherDark: std(0x2a1e18, { map: leather, normalMap: leatherN, roughness: 0.5, envAmount: 0.45 }),
    gold: std(0xd5ab4e, { roughness: 0.28, metalness: 0.92, envAmount: 1.1 }),
    steel: std(0xd2dae4, { roughness: 0.2, metalness: 0.95, envAmount: 1.2 }),
    lacquer: std(0x17161c, { roughness: 0.22, metalness: 0.25, envAmount: 0.8 }),
    jade: std(0x4fbf90, { roughness: 0.18, envAmount: 0.9 }),
    wood: std(0x7a4f2c, { map: leather, roughness: 0.6 }),
    bamboo: std(0xc9a86a, { map: strands, roughness: 0.75 }),
  };
  return { materials, all, rim };
}

// ---------- 몸통 단면 [y, 반폭, 앞, 뒤] ----------
const TORSO = [
  [0.97, 0.146, 0.104, 0.106], [1.05, 0.13, 0.096, 0.096], [1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106],
  [1.32, 0.18, 0.127, 0.112], [1.4, 0.197, 0.122, 0.112], [1.455, 0.2, 0.103, 0.102], [1.5, 0.158, 0.083, 0.088],
  [1.535, 0.092, 0.068, 0.07], [1.556, 0.06, 0.057, 0.058],
];
const torsoPoint = (a, y, pad = 0) => {
  const [rx, rf, rb] = sample(TORSO, y), c = Math.cos(a), s = Math.sin(a);
  return [(rx + pad) * Math.sign(s) * Math.abs(s) ** 0.82, y, Math.sign(c) * Math.abs(c) ** 0.82 * ((c > 0 ? rf : rb) + pad)];
};
const frontZ = (x, y, pad = 0) => {
  const [rx, rf] = sample(TORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
  return (rf + pad) * Math.max(0, 1 - s * s) ** 0.41;
};
const bodyWeights = (p) => {
  const c = smooth(1.08, 1.26, p[1]), h = smooth(1.53, 1.58, p[1]);
  return [["upper", 1 - c], ["chest", c * (1 - h)], ["head", h]];
};
// 가슴·배의 천 주름: 각도·높이에 따른 반지름 변화와 그늘
const foldTorso = (a, y) => {
  const waist = Math.exp(-(((y - 1.13) / 0.075) ** 2)), pit = Math.exp(-(((y - 1.31) / 0.09) ** 2)) * Math.abs(Math.sin(a));
  return Math.sin(a * 13 + Math.sin(y * 31)) * 0.0042 * waist + Math.sin(y * 95 + a * 5) * 0.0035 * pit;
};

function buildTorso(b) {
  const ys = range(36, (t) => mix(0.97, 1.556, t));
  b.grid("robe", ys.map((y) => range(64, (t) => torsoPoint(t * TAU - PI, y, foldTorso(t * TAU - PI, y)))), {
    w: bodyWeights,
    color: (p) => {
      const a = Math.atan2(p[0], p[2]), f = foldTorso(a, p[1]);
      return clamp(1 + f * 38 - 0.3 * Math.exp(-(((p[1] - 1.115) / 0.02) ** 2)), 0.55, 1.12);
    },
  });
  // 겉옷 위를 따라 붙는 띠 (깃·가슴끈). points = [[x, y], ...]
  const band = (mat, points, width, pad, thick = 0.004) => {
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
  // 속깃(흰색) → 겉깃(비단). 왼쪽 깃이 오른쪽 옆구리로 여며지는 교령
  band("inner", [[-0.05, 1.556], [-0.033, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.028, 0.009);
  band("inner", [[0.05, 1.556], [0.034, 1.495], [0.008, 1.42], [-0.028, 1.355]], 0.028, 0.012);
  band("trim", [[-0.068, 1.55], [-0.052, 1.49], [-0.025, 1.425], [0.012, 1.36]], 0.032, 0.014);
  band("trim", [[0.07, 1.55], [0.056, 1.49], [0.026, 1.41], [-0.03, 1.31], [-0.082, 1.2], [-0.118, 1.1]], 0.036, 0.018);
  // 목 뒤 깃
  b.grid("trim", [[0.066, 1.532], [0.061, 1.572]].map(([r, y]) => range(24, (t) => {
    const a = 0.85 + t * (TAU - 1.7);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
  })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  // 등검·짐을 거는 가죽 가슴끈
  band("leather", [[-0.175, 1.44], [-0.09, 1.34], [0.02, 1.22], [0.12, 1.13]], 0.026, 0.024);
  b.ellipsoid("gold", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.03)], [0.02, 0.02, 0.007], { w: bodyWeights });
  b.ellipsoid("jade", [-0.072, 1.322, frontZ(-0.072, 1.322, 0.036)], [0.008, 0.008, 0.004], { w: bodyWeights });
  // 골반(자락이 벌어져도 비지 않게)
  b.ellipsoid("trousers", [0, 0.95, 0], [0.135, 0.095, 0.095], { w: () => [["upper", 1]] });
}

function buildBelt(b) {
  const ring = (y, pad) => range(56, (t) => torsoPoint(t * TAU - PI, y, pad));
  const up = () => [["upper", 1]];
  b.grid("leatherDark", [ring(1.038, 0.006), ring(1.045, 0.017), ring(1.115, 0.017), ring(1.122, 0.006)], { w: up });
  b.grid("trim", [ring(1.055, 0.0185), ring(1.068, 0.022), ring(1.092, 0.022), ring(1.105, 0.0185)], {
    w: up, uv: (p, j, i) => [i / 6, 0.12 + j * 0.25] });
  for (const y of [1.047, 1.113]) b.tube("gold", ring(y, 0.019), () => 0.0036, { seg: 6, caps: false, w: up, up: [0, 1, 0] });
  // 앞 장식판
  const z = frontZ(0, 1.08, 0.024);
  b.ellipsoid("gold", [0, 1.08, z], [0.043, 0.037, 0.012], { w: up, seg: 24 });
  b.ellipsoid("lacquer", [0, 1.08, z + 0.008], [0.029, 0.025, 0.007], { w: up, seg: 20 });
  b.ellipsoid("jade", [0, 1.08, z + 0.013], [0.017, 0.015, 0.006], { w: up, seg: 16 });
  // 붉은 매듭과 늘어지는 띠 두 가닥
  for (const [k, s] of [["l", -1], ["r", 1]]) {
    const path = spline([[s * 0.02, 1.042, 0.122], [s * 0.046, 0.97, 0.155], [s * 0.052, 0.82, 0.186],
      [s * 0.066, 0.66, 0.212], [s * 0.072, 0.55 + (s > 0 ? 0.05 : 0), 0.225]], 6);
    const w = (p) => {
      const a = smooth(1.04, 0.95, p[1]), c = smooth(0.88, 0.76, p[1]);
      return [["upper", 1 - a], [`sash_${k}0`, a * (1 - c)], [`sash_${k}1`, a * c]];
    };
    b.grid("sash", path.map((p, i) => {
      const half = 0.017 + (i / path.length) * 0.012;
      return [-1, -0.5, 0, 0.5, 1].map((u) => [p[0] + u * half, p[1], p[2] + Math.cos(u * 3) * 0.004]);
    }), { w, ref: (m) => [m[0], m[1], 0] });
    const end = path[path.length - 1];
    for (let f = -2; f <= 2; f++)
      b.tube("gold", [[end[0] + f * 0.011, end[1], end[2]], [end[0] + f * 0.012, end[1] - 0.04, end[2] + 0.004]],
        (t) => 0.004 - t * 0.0025, { seg: 5, w, up: [1, 0, 0] });
  }
  b.ellipsoid("sash", [0.004, 1.043, frontZ(0, 1.043, 0.028)], [0.03, 0.022, 0.018], { w: up });
  // 옥패와 술
  const hang = (p) => { const k = smooth(1.035, 0.99, p[1]); return [["upper", 1 - k], ["jade0", k]]; };
  b.tube("sash", [[0.108, 1.04, 0.115], [0.115, 0.97, 0.15], [0.118, 0.905, 0.168]], () => 0.0035, { seg: 6, w: hang });
  b.tube("jade", range(24, (t) => [0.118 + Math.sin(t * TAU) * 0.022, 0.878 + Math.cos(t * TAU) * 0.022, 0.17]), () => 0.0085,
    { seg: 8, caps: false, w: hang, up: [0, 0, 1] });
  b.ellipsoid("gold", [0.119, 0.845, 0.172], [0.01, 0.012, 0.01], { w: hang });
  b.tube("sash", [[0.119, 0.842, 0.172], [0.122, 0.79, 0.178], [0.124, 0.73, 0.182]], (t) => 0.007 + t * 0.013,
    { seg: 14, w: hang, wave: (a) => 1 + 0.22 * Math.sin(a * 7) });
}

// ---------- 도포 자락: 앞 두 폭 + 뒤 폭. 다리를 따라 매끄럽게 휜다 ----------
const SKIRT_TOP = 1.05, HEM = 0.43;
function skirtPoint(a, t, pad = 0) {
  const flare = t ** 0.82, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * (0.085 * Math.sin(a * 11 + 0.6) + 0.03 * Math.sin(a * 23));
  const rx = mix(0.142, 0.262, flare) * pleat + pad, rz = mix(c > 0 ? 0.107 : 0.11, c > 0 ? 0.2 : 0.225, flare) * pleat + pad;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(SKIRT_TOP, HEM + (c < 0 ? -0.03 : 0), t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}
const skirtWeights = (front) => (p) => {
  const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
  const leg = smooth(0.04, 0.72, t) * (front ? 0.82 : 0.6), bone = smooth(0, 0.5, t) * (front ? 0.08 : 0.22);
  const right = smooth(-0.07, 0.07, p[0]);
  return [["upper", 1 - leg - bone], [front ? "skirt_f" : "skirt_b", bone], ["leg_l", leg * (1 - right)], ["leg_r", leg * right]];
};
const pleatShade = (p, t) => {
  const a = Math.atan2(p[0], p[2]);
  return clamp(0.93 + t * (0.17 * Math.sin(a * 11 + 0.6) + 0.05 * Math.sin(a * 23)), 0.66, 1.12) * (1 - 0.22 * Math.exp(-t * 14));
};
function buildSkirt(b) {
  const panels = [[0.035, 1.5, true], [-1.5, -0.035, true], [1.56, TAU - 1.56, false]];
  for (const [from, to, front] of panels) {
    const cols = front ? 26 : 56, w = skirtWeights(front);
    const tOf = (p) => clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - HEM), 0, 1);
    const sheet = (mat, ts, a0, a1, pad, extra = {}) => b.grid(mat,
      ts.map((t) => range(cols, (u) => skirtPoint(mix(a0, a1, u), t, pad))), { w, ref: (m) => [0, m[1], 0], ...extra });
    sheet("robe", range(22, (t) => t), from, to, 0, { color: (p) => pleatShade(p, tOf(p)) });
    sheet("robeDark", range(12, (t) => t * 0.93), from, to, -0.006, { color: () => 0.7 }); // 안감
    sheet("trim", [0.885, 0.92, 0.96, 1.004], from, to, 0.0045, { uv: (p, j, i) => [i / (front ? 6 : 6.5), j / 3] });
    // 트임 가장자리 선
    for (const [a, dir] of [[from, 1], [to, -1]])
      b.grid("trim", range(20, (t) => [0, 0.5, 1].map((k) => skirtPoint(a + dir * k * 0.085, t * 0.9, 0.006))),
        { w, ref: (m) => [0, m[1], 0], uv: (p, j, i) => [j / 3.2, i / 2] });
  }
  // 속자락(흰색): 트임 사이로 살짝 보인다
  b.grid("inner", range(8, (t) => range(20, (u) => skirtPoint(mix(-0.55, 0.55, u), t * 0.78, -0.017))),
    { w: skirtWeights(true), ref: (m) => [0, m[1], 0], color: () => 0.86 });
}

// ---------- 팔: 넉넉한 윗소매 → 가죽 비구 → 손 ----------
function buildArm(b, s, k) {
  const fore = "fore_" + k, arm = "arm_" + k;
  const armW = (p) => {
    const top = smooth(1.475, 1.385, p[1]) + smooth(0.19, 0.25, p[0] * s) * 0.5, sh = clamp(top, 0, 1);
    const el = smooth(1.2, 1.085, p[1]);
    return [["chest", 1 - sh], [arm, sh * (1 - el)], [fore, sh * el]];
  };
  const path = spline([[s * 0.13, 1.45, -0.004], [s * 0.19, 1.45, -0.004], [s * 0.232, 1.39, -0.004], [s * 0.248, 1.27, -0.006],
    [s * 0.262, 1.14, -0.006], [s * 0.268, 1.07, -0.002], [s * 0.272, 1.025, 0]], 7);
  const radius = (p) => sample([[1.0, 0.04], [1.035, 0.05], [1.075, 0.082], [1.14, 0.076], [1.2, 0.064], [1.3, 0.058],
    [1.39, 0.064], [1.45, 0.058], [1.47, 0.03]], p[1])[0];
  const fold = (a, y) => 1 + Math.sin(y * 150 + a * 2) * 0.085 * Math.exp(-(((y - 1.12) / 0.07) ** 2)) + Math.sin(a * 5 + y * 20) * 0.035;
  b.tube("robe", path, (t, i) => radius(path[i]) * (i < 4 ? 0.7 + i * 0.09 : 1), {
    seg: 28, caps: false, up: [0, 0, 1], w: armW, wave: (a, t) => fold(a, path[Math.round(t * (path.length - 1))][1]),
    color: (p) => clamp(1 + Math.sin(p[1] * 150) * 0.14 * Math.exp(-(((p[1] - 1.12) / 0.07) ** 2)), 0.75, 1.1),
  });
  // 소매 끝단
  const cuffAt = (y, r) => range(28, (t) => [s * 0.271 + Math.cos(t * TAU) * r, y, Math.sin(t * TAU) * r]);
  b.grid("trim", [cuffAt(1.05, 0.066), cuffAt(1.035, 0.056), cuffAt(1.02, 0.045)], { w: armW, uv: (p, j, i) => [i / 7, j / 2] });
  // 비구(팔목 보호대)
  const bracer = spline([[s * 0.265, 1.085, -0.003], [s * 0.272, 1.01, 0], [s * 0.277, 0.945, 0.006], [s * 0.279, 0.9, 0.009]], 6);
  const bw = (p) => [[fore, 1]];
  const br = (y) => sample([[0.895, 0.031], [0.95, 0.034], [1.05, 0.045], [1.09, 0.044]], y)[0];
  b.tube("leather", bracer, (t, i) => br(bracer[i][1]), { seg: 24, caps: false, up: [0, 0, 1], w: bw });
  for (const y of [0.915, 0.985, 1.055]) {
    const x = s * sample([[0.915, 0.278], [0.985, 0.2735], [1.055, 0.268]], y)[0], r = br(y) + 0.003;
    b.tube("gold", range(28, (t) => [x + Math.cos(t * TAU) * r, y, 0.003 + Math.sin(t * TAU) * r]), () => 0.0036,
      { seg: 6, caps: false, w: bw, up: [0, 1, 0] });
  }
  for (let i = 0; i < 4; i++) { // 가죽끈 X자 매듭
    const y = 0.928 + i * 0.033;
    for (const d of [1, -1])
      b.tube("leatherDark", [[s * (0.277 + br(y) + 0.002), y, -0.014 * d], [s * (0.275 + br(y) + 0.004), y + 0.024, 0.02 * d]],
        () => 0.0028, { seg: 5, w: bw, up: [0, 1, 0] });
  }
  // 손: 손바닥 + 마디가 있는 손가락. 오른손은 칼자루를 감아쥔다
  const curl = k === "r" ? 1 : 0.45, hx = s * 0.28;
  const hw = () => [[fore, 1]];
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
  // 어깨 견갑 (왼쪽 어깨 = +x): 겹쳐 내려오는 가죽판 + 금테
  if (s > 0) {
    const pw = () => [["chest", 0.35], [arm, 0.65]];
    for (let i = 0; i < 3; i++) {
      const cx = 0.205 + i * 0.026, cy = 1.447 - i * 0.05, rx = 0.074 - i * 0.003, rz = 0.093 - i * 0.006;
      const rows = range(8, (v) => range(20, (u) => {
        const a = mix(-PI * 0.52, PI * 0.52, u), e = mix(0.06, 1.16, v);
        return [cx + Math.sin(e) * rx * Math.cos(a * 0.35), cy + Math.cos(e) * 0.055 - 0.012, Math.sin(a) * rz * (0.55 + 0.45 * Math.sin(e))];
      }));
      b.grid(i === 1 ? "leatherDark" : "leather", rows, { w: pw, ref: [cx - 0.05, cy - 0.06, 0] });
      b.tube("gold", rows[rows.length - 1], () => 0.0045, { seg: 6, w: pw, up: [0, 1, 0] });
      for (const u of [3, 17]) b.ellipsoid("gold", rows[6][u], [0.007, 0.007, 0.007], { seg: 8, rings: 6, w: pw });
    }
  }
}

// ---------- 다리: 바지 + 무릎 높이 가죽 장화 ----------
function buildLeg(b, s, k) {
  const leg = "leg_" + k, shin = "shin_" + k;
  const w = (p) => { const u = smooth(0.565, 0.455, p[1]); return [[leg, 1 - u], [shin, u]]; };
  const path = spline([[s * 0.085, 0.985, 0], [s * 0.092, 0.82, 0.004], [s * 0.094, 0.66, 0.004], [s * 0.094, 0.51, 0.006],
    [s * 0.094, 0.43, 0], [s * 0.094, 0.36, 0]], 6);
  b.tube("trousers", path, (t, i) => sample([[0.36, 0.052], [0.41, 0.076], [0.47, 0.067], [0.52, 0.06], [0.66, 0.068], [0.85, 0.078],
    [0.985, 0.07]], path[i][1])[0], {
    seg: 22, w, up: [1, 0, 0], wave: (a, t) => 1 + 0.05 * Math.sin(a * 4 + t * 30) * smooth(0.55, 0.85, t),
  });
  const sw = () => [[shin, 1]];
  const x = s * 0.094;
  const boot = spline([[x, 0.42, 0], [x, 0.33, -0.004], [x, 0.22, -0.004], [x, 0.13, -0.006], [x, 0.075, -0.004]], 5);
  const br = (y) => sample([[0.07, 0.049], [0.13, 0.046], [0.24, 0.057], [0.34, 0.063], [0.42, 0.062]], y)[0];
  b.tube("leatherDark", boot, (t, i) => br(boot[i][1]), { seg: 22, caps: false, w: sw });
  const loop = (mat, y, extra, r) => b.tube(mat, range(24, (t) => [x + Math.cos(t * TAU) * (br(y) + extra), y,
    Math.sin(t * TAU) * (br(y) + extra) - 0.003]), () => r, { seg: 8, caps: false, w: sw, up: [0, 1, 0] });
  loop("leather", 0.415, 0.004, 0.011); loop("gold", 0.403, 0.008, 0.003);
  loop("leather", 0.29, 0.002, 0.007); loop("leather", 0.17, 0.002, 0.007);
  for (const y of [0.29, 0.17]) b.ellipsoid("gold", [x + s * (br(y) + 0.008), y, 0.004], [0.006, 0.012, 0.012], { seg: 8, rings: 6, w: sw });
  // 발: 뒤꿈치→코 단면. 코끝이 살짝 들린 화(靴)
  const sec = [[-0.064, 0.026, 0.05, 0.012], [-0.045, 0.046, 0.094, 0.008], [-0.005, 0.052, 0.108, 0.008], [0.04, 0.052, 0.08, 0.008],
    [0.09, 0.05, 0.056, 0.008], [0.125, 0.04, 0.046, 0.012], [0.15, 0.022, 0.036, 0.024], [0.162, 0.004, 0.03, 0.034]];
  const ring = ([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
    const mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.7 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.7 * h, z];
  });
  const foot = [ring([-0.066, 0.002, 0.04, 0.03]), ...sec.map(ring)];
  b.grid("leatherDark", foot, { w: sw });
  b.grid("leather", sec.map(([z, rx, top, bot]) => range(20, (t) => {
    const a = t * TAU;
    return [x + Math.cos(a) * (rx + 0.004), bot + 0.004 + Math.sin(a) * 0.012, z];
  })), { w: sw });
}

// ---------- 머리카락: 두피 + 쓸어올린 결 + 앞머리 + 길게 묶은 뒷머리 ----------
const HAIRLINE = [[0, 1.826], [22, 1.822], [42, 1.806], [56, 1.786], [66, 1.752], [74, 1.7], [82, 1.73], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.627], [180, 1.62]];
const KNOT = [0, 1.872, -0.062];
function buildHair(b) {
  const head = () => [["head", 1]];
  const lineAt = (a) => sample(HAIRLINE, Math.abs(a) * 180 / PI)[0];
  const cols = 96;
  const scalp = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.84, 0.93, 1].map((t, j) => range(cols, (u) => {
    const a = u * TAU - PI, y = mix(lineAt(a), 1.869, t);
    const lift = 0.0012 + smooth(0, 0.2, t) * 0.0095 + Math.sin(a * 37 + t * 4) * 0.0014 * Math.min(1, j);
    return headPoint(a, y, lift, false);
  }));
  b.grid("hair", scalp, { w: head, ref: [0, 1.75, 0], uv: (p, j, i) => [i / 12, j / 9] });
  const rnd = random(31);
  const lock = (mat, pts, radius, w = head, steps = 6, up = [1, 0, 0]) => {
    const path = spline(pts, steps);
    b.tube(mat, path, radius, { seg: 8, w, up, uv: (p, j, i) => [i / 8 + pts[1][0] * 7, j / path.length] });
  };
  const flat = (width, thick) => (t) => {
    const k = Math.max(0.06, Math.sin(PI * (0.14 + t * 0.86)) ** 0.7);
    return [width * k, thick * k];
  };
  // 헤어라인에서 상투로 쓸어 올린 결
  for (let i = 0; i < 46; i++) {
    const a = ((i + 0.5) / 46) * TAU - PI + (rnd() - 0.5) * 0.08, y0 = lineAt(a) + 0.004;
    const mid = headPoint(a * 0.93, mix(y0, 1.869, 0.45), 0.014, false);
    const near = headPoint(a * 0.85, mix(y0, 1.869, 0.8), 0.016, false);
    lock("hair", [headPoint(a, y0, 0.004, false), mid, near, [KNOT[0] + Math.sin(a) * 0.02, KNOT[1], KNOT[2] + Math.cos(a) * 0.02]],
      flat(0.0085, 0.0035), head, 5, [Math.cos(a), 0, -Math.sin(a)]);
  }
  // 상투 고무줄 뭉치와 속발관
  b.ellipsoid("hair", [0, 1.888, -0.07], [0.038, 0.032, 0.04], { w: head, seg: 24 });
  const crownRing = (y, rx, rz) => range(28, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.008, -0.07 + Math.cos(t * TAU) * rz]);
  b.grid("gold", [crownRing(1.884, 0.042, 0.044), crownRing(1.906, 0.038, 0.04), crownRing(1.928, 0.03, 0.03)], { w: head });
  for (const y of [1.884, 1.928]) b.tube("gold", crownRing(y, y > 1.9 ? 0.03 : 0.043, y > 1.9 ? 0.03 : 0.045), () => 0.0032,
    { seg: 6, caps: false, w: head, up: [0, 1, 0] });
  b.ellipsoid("jade", [0, 1.902, -0.028], [0.011, 0.014, 0.006], { w: head });
  b.ellipsoid("hair", [0, 1.93, -0.07], [0.024, 0.02, 0.024], { w: head });
  b.tube("gold", [[-0.068, 1.908, -0.07], [0.068, 1.908, -0.07]], () => 0.0042, { seg: 8, w: head, up: [0, 1, 0] });
  for (const s of [-1, 1]) b.ellipsoid("jade", [s * 0.072, 1.908, -0.07], [0.009, 0.009, 0.009], { w: head });
  // 앞머리: 가르마에서 양쪽 뺨 옆으로 흘러내린다
  for (const s of [-1, 1]) {
    const L = (pts, w, t) => lock("hair", pts.map(([x, y, z]) => [s * x, y, z]), flat(w, t), head, 8, [1, 0, 0]);
    L([[0.012, 1.848, 0.07], [0.046, 1.832, 0.083], [0.076, 1.79, 0.07], [0.088, 1.725, 0.052], [0.087, 1.66, 0.05], [0.074, 1.595, 0.062]], 0.0105, 0.0035);
    L([[0.004, 1.852, 0.068], [0.035, 1.842, 0.084], [0.066, 1.812, 0.078], [0.084, 1.765, 0.058], [0.093, 1.71, 0.034]], 0.009, 0.003);
    L([[0.022, 1.846, 0.072], [0.058, 1.82, 0.084], [0.079, 1.768, 0.072], [0.084, 1.71, 0.067], [0.076, 1.668, 0.072]], 0.0042, 0.0018);
    L([[0.074, 1.79, 0.03], [0.086, 1.745, 0.026], [0.087, 1.69, 0.022], [0.082, 1.64, 0.02]], 0.0075, 0.003);
  }
  // 뒤로 길게 늘어뜨린 머리 다발
  const tail = (p) => {
    const y = p[1];
    if (y > 1.86) return [["head", 1]];
    const a = smooth(1.86, 1.77, y), b1 = smooth(1.74, 1.62, y), c = smooth(1.56, 1.44, y), d = smooth(1.4, 1.28, y);
    return [["head", 1 - a], ["tail0", a * (1 - b1)], ["tail1", b1 * (1 - c)], ["tail2", c * (1 - d)], ["tail3", c * d]];
  };
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * TAU, r = i % 3 === 0 ? 0.55 : 1, jx = Math.sin(a) * r, jz = Math.cos(a) * r;
    const end = 1.18 + rnd() * 0.2;
    lock("hair", [[jx * 0.018, 1.892, -0.08 + jz * 0.014], [jx * 0.034, 1.89 + jz * 0.012, -0.135], [jx * 0.05, 1.8, -0.175 + jz * 0.02],
      [jx * 0.066, 1.65, -0.172 + jz * 0.022], [jx * 0.074 + (rnd() - 0.5) * 0.02, 1.48, -0.168 + jz * 0.02],
      [jx * 0.062 + (rnd() - 0.5) * 0.04, end + 0.1, -0.172 + jz * 0.018], [jx * 0.044, end, -0.182]],
      flat(0.017 + rnd() * 0.007, 0.0075), tail, 6);
  }
  // 붉은 머리끈
  b.tube("sash", range(28, (t) => [Math.sin(t * TAU) * 0.033, 1.891 + Math.cos(t * TAU) * 0.031, -0.108 - Math.cos(t * TAU) * 0.004]),
    () => 0.0085, { seg: 8, caps: false, w: head, up: [0, 0, 1] });
  const ribbonW = (p) => {
    const a = smooth(1.87, 1.82, p[1]), c = smooth(1.77, 1.68, p[1]);
    return [["head", 1 - a], ["rib0", a * (1 - c)], ["rib1", a * c]];
  };
  for (const s of [-1, 1]) {
    const path = spline([[s * 0.022, 1.89, -0.116], [s * 0.052, 1.855, -0.19], [s * 0.078, 1.76, -0.232],
      [s * 0.092, 1.63, -0.232], [s * (0.1 + s * 0.012), 1.5 + s * 0.04, -0.245]], 7);
    b.grid("sash", path.map((p, i) => {
      const half = 0.009 + Math.sin((i / path.length) * PI) * 0.007 + (i / path.length) * 0.006;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1] + u * half * 0.2 * s, p[2] - (u ? 0 : 0.003)]);
    }), { w: ribbonW, ref: (m) => [m[0], m[1], 0] });
  }
}

// ---------- 삿갓 (위장할 때만) ----------
function buildSatgat(materials) {
  const b = new SkinBuilder();
  const cone = [[0.36, 1.8], [0.29, 1.846], [0.2, 1.9], [0.1, 1.972], [0.012, 2.02]];
  const ring = (r, y) => range(48, (t) => [Math.cos(t * TAU) * r, y - 1.575, Math.sin(t * TAU) * r]);
  b.grid("bamboo", cone.map(([r, y]) => ring(r, y)), { ref: [0, 0.1, 0], uv: (p, j, i) => [i / 8, j / 4] });
  b.grid("wood", [[0.355, 1.794], [0.24, 1.852], [0.11, 1.9]].map(([r, y]) => ring(r, y)), { ref: [0, 0.6, 0] });
  for (const [r, y] of [[0.36, 1.8], [0.2, 1.902]]) b.tube("wood", ring(r + 0.003, y), () => 0.006, { seg: 6, caps: false, up: [0, 1, 0] });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    b.tube("wood", cone.map(([r, y]) => [Math.cos(a) * (r + 0.002), y - 1.572, Math.sin(a) * (r + 0.002)]), () => 0.0032, { seg: 5 });
  }
  b.ellipsoid("wood", [0, 2.026 - 1.575, 0], [0.024, 0.018, 0.024]);
  const g = new THREE.Group();
  g.add(...b.meshes(materials));
  g.visible = false;
  return g;
}

// ---------- 무기 ----------
// 손에 든 것: 원점 = 손, 날은 +z (main 검 궤적과 같은 약속). 칼집: 원점 = 입구, 끝은 +z
const WEAPONS = {
  sword: { length: 0.8, curve: 0, half: 0.024, scabbard: true },
  dao: { length: 0.72, curve: 0.075, half: 0.033, scabbard: true },
  staff: { staff: true },
};
function hilt(b, kind, z0) { // 코등이·감은 자루·자루머리·수술
  const at = (z) => [0, 0, z0 + z];
  b.tube("leatherDark", [at(-0.092), at(0.05)], () => [0.0145, 0.019], { seg: 16, up: [1, 0, 0] });
  for (let i = 0; i < 11; i++) {
    const z = -0.08 + i * 0.0122;
    b.tube("sash", range(14, (t) => [Math.cos(t * TAU) * 0.0153, Math.sin(t * TAU) * 0.0198, z0 + z + Math.sin(t * TAU) * 0.004]),
      () => 0.0026, { seg: 5, caps: false, up: [0, 0, 1] });
  }
  b.tube("gold", [at(0.05), at(0.058), at(0.07), at(0.078)], (t, i) => [[0.02, 0.03], [0.022, kind === "dao" ? 0.052 : 0.07],
    [0.017, kind === "dao" ? 0.048 : 0.05], [0.012, 0.028]][Math.min(3, Math.max(0, Math.round(t * 3)))], { seg: 20 });
  b.ellipsoid("jade", [0.02, 0, z0 + 0.064], [0.006, 0.01, 0.01]);
  b.ellipsoid("jade", [-0.02, 0, z0 + 0.064], [0.006, 0.01, 0.01]);
  b.tube("gold", [at(-0.092), at(-0.105), at(-0.122), at(-0.13)], (t) => sample([[0, 0.017], [0.4, 0.026], [0.8, 0.022], [1, 0.007]], t)[0], { seg: 16 });
  b.tube("sash", [at(-0.128), [0, -0.035, z0 - 0.15], [0, -0.085, z0 - 0.158]], () => 0.0032, { seg: 6 });
  b.ellipsoid("gold", [0, -0.092, z0 - 0.158], [0.008, 0.008, 0.008]);
  b.tube("sash", [[0, -0.098, z0 - 0.158], [0, -0.15, z0 - 0.162], [0, -0.2, z0 - 0.165]], (t) => 0.006 + t * 0.013,
    { seg: 14, wave: (a) => 1 + 0.22 * Math.sin(a * 7) });
}
function buildWeapon(materials, kind) {
  const def = WEAPONS[kind];
  const made = (fill) => { const b = new SkinBuilder(); fill(b); const g = new THREE.Group(); g.add(...b.meshes(materials)); return g; };
  if (def.staff) {
    const pole = (z0, z1) => made((b) => {
      b.tube("wood", [[0, 0, z0], [0, 0, (z0 + z1) / 2], [0, 0, z1]], () => 0.019, { seg: 16 });
      for (const [a, c] of [[z0 - 0.01, z0 + 0.09], [z1 - 0.09, z1 + 0.01], [-0.11, -0.085], [0.085, 0.11]])
        b.tube("gold", [[0, 0, a], [0, 0, c]], () => 0.0225, { seg: 16 });
    });
    return { hand: pole(-0.62, 0.98), stowed: pole(-0.7, 0.9), sheathed: new THREE.Group(), back: true };
  }
  const center = (t) => -def.curve * t * t; // 도는 끝으로 갈수록 휜다
  const hand = made((b) => {
    hilt(b, kind, 0);
    const n = 24;
    const rows = range(n, (t) => {
      const z = 0.078 + t * def.length, tip = t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : 1;
      const w = def.half * (1 - t * 0.18) * tip + 0.0004, th = 0.0058 * (1 - t * 0.4) * tip + 0.0002, y = center(t);
      return [[0, y + w, z], [th * 0.55, y + w * 0.45, z], [th, y, z], [th * 0.55, y - w * 0.45, z], [0, y - w, z],
        [-th * 0.55, y - w * 0.45, z], [-th, y, z], [-th * 0.55, y + w * 0.45, z], [0, y + w, z]];
    });
    b.grid("steel", rows, { ref: (m) => [0, center((m[2] - 0.078) / def.length), m[2]] });
    for (const s of [-1, 1]) b.tube("lacquer", range(10, (t) => [s * (0.0056 - t * 0.0022), center(t * 0.72), 0.085 + t * 0.72 * def.length]),
      () => [0.0012, 0.0024], { seg: 6 });
  });
  const sheathPath = range(16, (t) => [0, center(t), t * (def.length + 0.03)]);
  const scabbard = () => made((b) => {
    b.tube("lacquer", sheathPath, (t) => [0.0145, (def.half + 0.01) * (1 - t * 0.15)], { seg: 20, up: [1, 0, 0] });
    for (const [t0, t1] of [[0, 0.07], [0.3, 0.335], [0.91, 1]])
      b.tube("gold", [t0, (t0 + t1) / 2, t1].map((t) => [0, center(t), t * (def.length + 0.034)]),
        () => [0.0172, (def.half + 0.0135) * (1 - t0 * 0.15)], { seg: 20 });
    b.tube("sash", [[0, def.half + 0.015, 0.22], [0, def.half + 0.045, 0.25], [0, def.half + 0.015, 0.29]], () => 0.005, { seg: 6 });
  });
  const stowed = scabbard(); // 칼집 (무기를 지니면 늘 허리에)
  const sheathed = made((b) => hilt(b, kind, -0.082)); // 꽂혀 있는 자루
  return { hand, stowed, sheathed, back: false };
}

/**
 * person(makePerson의 결과)의 몸을 히어로 모델로 바꾼다.
 * person.playerHero.update(dt, {armed, weapon, hurt, light, speed}) 를 매 프레임 호출한다.
 */
export function buildHeroPlayer(person, { renderer } = {}) {
  const { materials, all, rim } = makeMaterials(renderer); // 실패할 수 있는 일을 먼저 (실패하면 기존 모델 유지)
  const bones = {}, index = {}, list = [];
  BONES.forEach(([name, parent, at], i) => {
    const bone = new THREE.Bone(); bone.name = name;
    const from = parent ? BONES.find((b) => b[0] === parent)[2] : [0, 0, 0];
    bone.position.set(...sub(at, from));
    bones[name] = bone; index[name] = i; list.push(bone);
    if (parent) bones[parent].add(bone);
  });
  bones.root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  const body = new SkinBuilder(index), lids = new SkinBuilder(index);
  buildTorso(body); buildBelt(body); buildSkirt(body);
  for (const [k, s] of [["l", -1], ["r", 1]]) { buildArm(body, s, k); buildLeg(body, s, k); }
  buildHead(body, lids); buildHair(body);

  const root = new THREE.Group(); root.name = "hero_player";
  root.add(bones.root);
  const meshes = body.meshes(materials, skeleton), blink = lids.meshes(materials, skeleton);
  for (const m of blink) { m.visible = false; m.castShadow = false; m.receiveShadow = false; }
  root.add(...meshes, ...blink);

  const hat = buildSatgat(materials);
  bones.head.add(hat);

  // 무기 거치: 허리(칼집) 또는 등(봉)
  const hip = new THREE.Group(), back = new THREE.Group();
  hip.position.set(-0.176, 1.055, 0.03);
  hip.lookAt(new THREE.Vector3(-0.176 - 0.14, 1.055 - 0.62, 0.03 - 0.72));
  back.position.set(0, 1.25, -0.215); back.lookAt(new THREE.Vector3(0.5, 2.0, -0.215));
  bones.upper.add(hip, back);
  const arsenal = {};
  let kind = null, drawn = false, current = null;
  const show = () => {
    if (current) {
      current.hand.visible = drawn;
      current.sheathed.visible = !drawn && !current.back;
      current.stowed.visible = current.back ? !drawn : true;
    }
    person.sword = current && drawn ? current.hand : null;
  };
  const setWeapon = (next) => {
    if (next === kind) return;
    kind = next;
    if (current) { current.hand.removeFromParent(); current.stowed.removeFromParent(); current.sheathed.removeFromParent(); }
    current = null;
    if (next && WEAPONS[next]) {
      current = arsenal[next] || (arsenal[next] = buildWeapon(materials, next));
      current.hand.rotation.x = 0.75; // 앞 아래를 겨눈다
      bones.grip_r.add(current.hand);
      (current.back ? back : hip).add(current.stowed);
      hip.add(current.sheathed);
    }
    show();
  };
  const setDrawn = (on) => { if (drawn !== !!on) { drawn = !!on; show(); } };

  for (const child of person.group.children) child.visible = false; // 예비 몸 숨김
  person.group.add(root);
  person.group.scale.set(1, 1, 1);
  Object.assign(person, {
    root: bones.root, upper: bones.upper, headPivot: bones.head, head: bones.head, body: bones.chest,
    armL: bones.arm_l, armR: bones.arm_r, foreL: bones.fore_l, foreR: bones.fore_r,
    legL: bones.leg_l, legR: bones.leg_r, shinL: bones.shin_l, shinR: bones.shin_r,
    skirtF: bones.skirt_f, skirtB: bones.skirt_b, skirt: null, hat, sword: null, staffHeld: false,
  });

  // ----- 흔들림·깜빡임·빛 -----
  // [뼈, 뒤로 날리는 정도, 최대각, 바람 흔들림, 옆 흔들림]
  const springs = [
    ["tail0", 0.075, 0.55, 0.02, 0.03], ["tail1", 0.07, 0.5, 0.035, 0.05], ["tail2", 0.05, 0.4, 0.05, 0.07],
    ["tail3", 0.045, 0.35, 0.07, 0.09], ["rib0", 0.16, 1.1, 0.09, 0.12], ["rib1", 0.08, 0.6, 0.16, 0.18],
    ["sash_l0", -0.07, 0.4, 0.03, 0.05], ["sash_l1", -0.03, 0.3, 0.05, 0.06], ["sash_r0", -0.06, 0.4, 0.035, 0.05],
    ["sash_r1", -0.035, 0.3, 0.055, 0.06], ["jade0", -0.05, 0.4, 0.03, 0.08],
  ].map(([name, drag, max, wind, sway], i) => ({ bone: bones[name], drag, max, wind, sway, a: 0, v: 0, seed: i * 1.7 }));
  let time = 0, nextBlink = 2.5, hurt = false;
  person.playerHero = {
    bones, meshes, setWeapon, setDrawn, triangles: body.triangles,
    update(dt, o = {}) {
      time += dt;
      setWeapon(o.weapon === undefined ? kind || "sword" : o.weapon);
      setDrawn(o.armed);
      const speed = Math.min(14, o.speed ?? person.anim?.speed ?? 0), step = Math.min(dt, 1 / 30);
      for (const s of springs) {
        const push = s.drag < 0 ? Math.max(-s.max, speed * s.drag) : Math.min(s.max, speed * s.drag);
        const goal = push + Math.sin(time * (1.7 + speed * 0.55) + s.seed) * s.wind * (0.45 + Math.min(1, speed * 0.3));
        s.v += ((goal - s.a) * 42 - s.v * 7) * step;
        s.a += s.v * step;
        s.bone.rotation.x = s.a;
        s.bone.rotation.z = Math.sin(time * 1.15 + s.seed * 2.3) * s.sway * (0.4 + Math.min(1, speed * 0.2));
      }
      if (speed < 0.2) bones.chest.position.y = 1.2 + Math.sin(time * 1.7) * 0.0035; // 숨
      nextBlink -= dt;
      const closed = nextBlink < 0.11;
      for (const m of blink) m.visible = closed;
      if (nextBlink < 0) nextBlink = 2.2 + Math.random() * 3.5;
      const light = clamp(o.light ?? 1, 0.16, 1.1);
      rim.value = 0.55 * light;
      const changed = hurt !== !!o.hurt;
      hurt = !!o.hurt;
      for (const m of all) {
        if (m.envMap) m.envMapIntensity = m.userData.envAmount * light;
        if (changed) {
          if (hurt) { m.emissive.setRGB(0.32, 0.03, 0.02); m.emissiveIntensity = 1; }
          else { m.emissive.copy(m.userData.glow); m.emissiveIntensity = m.userData.glowAmount; }
        } else if (!hurt && m.emissiveMap) m.emissiveIntensity = m.userData.glowAmount * light;
      }
    },
  };
  // emissive 기본값 기록 (재질 생성 뒤에 바꾼 것 반영)
  for (const m of all) { m.userData.glow = m.emissive.clone(); m.userData.glowAmount = m.emissiveIntensity; }
  setWeapon("sword");
  return person;
}
