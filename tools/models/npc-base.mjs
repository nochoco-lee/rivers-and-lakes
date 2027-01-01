// tools/models/npc-base.mjs — 일반 NPC 원형 모델 (공용 Mixamo 24본 스켈레톤, 저폴리 파일럿) v2
//   산출물: assets/models/npc_base_skinned.gltf
//   사용법: node tools/models/npc-base.mjs
// 잦은 등장(전 거점 NPC)을 전제로 한 3.5k~5.5k tris 저폴리 인체.
//   · 장문인/주인공 빌더(hero-kit)의 1.78m 인체 비례·가중치 규칙을 그대로 쓰되 세그먼트를 줄였다.
//   · 머리는 hero-face.js 의 headPoint/headUV 를 그대로 써서 paintFace 텍스처(1024/256)와 UV가 1:1로 맞는다.
//   · 재질 슬롯(9): skin, eye, hair, robe, robeDark, inner, sash, trousers, boot. 텍스처 임베드 0.
//     공용 hero-materials.js 는 건드리지 않는다 — 'boot'는 NPC 전용 무광 슬롯(roughness 0.92)이고,
//     makeMaterials 에 'boot'가 없으면 로더 기본 재질(정점색 × 흰색, 환경맵·윤곽 빛 없음)로 그대로 무광 렌더된다.
//   · 머리 스타일 노드(토글): hair_topknot(상투) / hair_loose(묶은 머리) / hair_bun(쪽머리). 모두 숨기면 민머리.
// v2 다듬기(2026-12-31):
//   ① 머리캡을 정수리 중심(r=0)까지 폐합하고 머리 표면을 중심에서 방사형으로 부풀려(헤어라인 +3~5mm → 정수리 +11mm)
//      위·뒤·3/4 어느 각도에서도 두피 틈 0 (기하 최소 여유 1.05mm, 22,680 표본 뚫림 0). 머리캡 20열 × 10행.
//      hair_loose 는 이마 헤어라인을 완만한 M자로 다듬고 관자 잔머리 2가닥(좌우)을 더해 '단발 보브' 느낌을 없앴다.
//   ② 두상 비례: 얼굴 가로 +6% · 세로 −4%(눈높이 1.728 피벗). 각도 a·y 파라미터는 원본 좌표 그대로 써서
//      headUV·eyeEdge·눈 메쉬 정합 유지(변환은 좌표에만). 피부 정점색은 따뜻한 동양 피부 톤(R 유지·G −7%·B −15%, 밝기 한 단계↓).
//   ③ 장화(·비녀)는 leatherDark(환경 반사로 번들거림) 대신 NPC 전용 무광 슬롯 'boot' + 짙은 흑갈색 정점색.
import { add, sub, mul, norm, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { headPoint as headPointBase, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";

import { PI, TAU, smooth, range, bodyWeights, footWeights, make, writeHero, hipsW } from "./hero-kit.mjs";

// NPC 전용 재질 팔레트: 주인공·장문인 재질(hero-materials.js)은 그대로 두고, 장화용 무광 슬롯 'boot' 하나만 추가한다.
//   · roughness 0.92 · metalness 0 · baseColor 흰색(색은 정점색) → 환경맵·윤곽 빛이 없는 로더 기본 재질로도, makeMaterials 확장 시에도 같은 무광.
export const NPC_PALETTE = { ...PALETTE, boot: [0xffffff, 0.92, 0] };
const BOOT_RGB = [0.018, 0.0135, 0.0104]; // 짙은 흑갈색 천신/가죽 (linear albedo)

const SHADE = (v) => clamp(v, 0.62, 1.12);

// ============ v2 두상 비례 ============
// 얼굴 가로폭 +6%, 세로 −4%(눈높이 피벗). 각도 a·y 파라미터는 원본(hero-face) 좌표 그대로 쓰므로
// headUV 와 eyeEdge 가 그대로 맞는다 — 변환은 좌표에만 건다.
const HEAD_SX = 1.06, HEAD_SY = 0.96, HEAD_PIVOT_Y = 1.728;
const hy = (y) => HEAD_PIVOT_Y + (y - HEAD_PIVOT_Y) * HEAD_SY;
const hyInv = (y) => HEAD_PIVOT_Y + (y - HEAD_PIVOT_Y) / HEAD_SY;
const toHead = (p) => [p[0] * HEAD_SX, hy(p[1]), p[2]];
/** 비례 보정된 두상 표면 점 (파라미터 a, y 는 hero-face 원본 좌표) */
const headPoint = (a, y, pad = 0, carve = true) => toHead(headPointBase(a, y, pad, carve));

// 피부 정점색: 따뜻한 동양 피부 톤(R 유지·G −7%·B −15%) + 밝기 한 단계 낮춤 → 키라이트에서도 하얗게 뜨지 않는다
const SKIN_TINT = [1.0, 0.93, 0.85];
const skinCol = (v) => [v * SKIN_TINT[0], v * SKIN_TINT[1], v * SKIN_TINT[2]];

// ============ 몸통 ============
// v3 어깨선: hero-kit 의 TORSO(상단이 각진 마네킹 어깨)를 그대로 쓰지 않고, 목 밑(1.572)에서 승모근 경사로
// 어깨 요크(1.448 0.199 · 1.470 0.196 · 1.484 0.186 · 1.495 0.172 · 1.508 0.152)까지 흘려 소매 어깨 캡
// (중심 0.21,1.43 반지름 ≈0.064) 속으로 말려 들어가게 한다. hero-kit·주인공·장문인은 무변경(파일 안 전용 표).
const MTORSO = [
  [0.97, 0.146, 0.104, 0.106], [1.05, 0.13, 0.096, 0.096], [1.12, 0.133, 0.102, 0.097], [1.22, 0.155, 0.118, 0.106],
  [1.32, 0.178, 0.126, 0.112], [1.40, 0.196, 0.122, 0.112], [1.448, 0.199, 0.104, 0.103], [1.470, 0.196, 0.096, 0.097],
  [1.484, 0.186, 0.090, 0.092], [1.495, 0.172, 0.085, 0.088], [1.508, 0.152, 0.078, 0.083], [1.524, 0.128, 0.072, 0.077],
  [1.546, 0.100, 0.066, 0.070], [1.572, 0.066, 0.064, 0.064],
];
const mTorsoPoint = (a, y, pad = 0) => {
  const [rx, rf, rb] = sample(MTORSO, y), c = Math.cos(a), s = Math.sin(a);
  return [(rx + pad) * Math.sign(s) * Math.abs(s) ** 0.82, y, Math.sign(c) * Math.abs(c) ** 0.82 * ((c > 0 ? rf : rb) + pad)];
};
const mFrontZ = (x, y, pad = 0) => {
  const [rx, rf] = sample(MTORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.82);
  return (rf + pad) * Math.max(0, 1 - s * s) ** 0.41;
};
const TORSO_YS = MTORSO.map(([y]) => y);
function buildTorso(b) {
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return SHADE(1 - 0.2 * Math.exp(-(((p[1] - 1.1) / 0.055) ** 2)) + 0.05 * Math.sin(a * 5 + p[1] * 26) + 0.04 * Math.sin(p[1] * 42));
  };
  b.grid("robe", TORSO_YS.map((y) => range(24, (t) => mTorsoPoint(t * TAU - PI, y, 0.001 * Math.sin(t * TAU * 5 + y * 20)))), {
    w: bodyWeights, color: shade,
  });
  // 교령 깃: 속깃(inner) → 겉깃(robeDark). 왼깃이 오른쪽 겨드랑이로 여며진다
  band(b, "inner", [[-0.05, 1.572], [-0.033, 1.49], [-0.008, 1.425], [0.02, 1.37]], 0.028, 0.009);
  band(b, "inner", [[0.05, 1.572], [0.034, 1.495], [0.008, 1.42], [-0.028, 1.355]], 0.028, 0.012);
  band(b, "robeDark", [[-0.068, 1.566], [-0.052, 1.49], [-0.025, 1.425], [0.012, 1.36]], 0.032, 0.014);
  band(b, "robeDark", [[0.07, 1.566], [0.056, 1.49], [0.026, 1.41], [-0.03, 1.31], [-0.082, 1.2], [-0.118, 1.1]], 0.036, 0.018);
  // 목 뒤 깃
  b.grid("robeDark", [[0.07, 1.552], [0.064, 1.594]].map(([r, y]) => range(12, (t) => {
    const a = 0.85 + t * (TAU - 1.7);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.018, Math.cos(a) * r * 0.95 - 0.004];
  })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  // 골반: 자락이 벌어져도 비지 않게
  b.ellipsoid("trousers", [0, 0.95, 0], [0.132, 0.095, 0.086], { w: hipsW, seg: 10, rings: 4 });
}

// 가슴 표면을 따라 붙는 저폴리 띠 (깃·가슴끈). cols=3 점 × samples 세그먼트
function band(b, mat, points, width, pad, samples = 3) {
  const pts = spline(points.map(([x, y]) => [x, y, 0]), samples);
  const rows = pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const side = [-t[1], t[0], 0];
    return [-0.5, 0, 0.5].map((k) => {
      const q = add(p, mul(side, k * width));
      return [q[0], q[1], mFrontZ(q[0], q[1], pad) + (k === 0 ? 0.004 : 0)];
    });
  });
  b.grid(mat, rows, { w: bodyWeights, ref: (m) => [0, m[1], 0], color: () => 1.0 });
}

// ============ 허리띠 ============
function buildSash(b) {
  const ring = (y, pad) => range(18, (t) => mTorsoPoint(t * TAU - PI, y, pad));
  b.grid("sash", [ring(1.012, 0.01), ring(1.024, 0.021), ring(1.07, 0.025), ring(1.122, 0.021), ring(1.136, 0.01)], {
    w: bodyWeights, color: (p, j) => (j === 2 ? 1.05 : 0.82),
  });
  // 앞 매듭
  const kz = mFrontZ(0, 1.07, 0.03);
  b.ellipsoid("sash", [0.012, 1.068, kz], [0.034, 0.026, 0.02], { w: bodyWeights, seg: 8, rings: 4, color: () => 1.05 });
  // 늘어지는 띠 두 가닥 (자락 가중치로 다리를 따라 흐른다)
  for (const [sx, end] of [[1, 0.66], [-1, 0.74]]) {
    const path = spline([[sx * 0.016, 1.04, kz + 0.004], [sx * 0.03, 0.95, 0.158], [sx * 0.04, 0.84, 0.186], [sx * 0.048, end, 0.205]], 3);
    b.grid("sash", path.map((p, i) => {
      const half = 0.014 + (i / path.length) * 0.008;
      return [-1, 0, 1].map((u) => [p[0] + u * half, p[1], p[2] + (u ? -0.004 : 0)]);
    }), { w: hipsW, ref: (m) => [m[0] * 0.3, m[1], 0], color: (p, j, i) => (i === 1 ? 1.04 : 0.88) });
  }
}

// ============ 도포 자락 ============
const SKIRT_TOP = 1.03, SKIRT_HEM = 0.215;
function skirtPoint(a, t, lift = 0) {
  const flare = t ** 0.85, c = Math.cos(a), s = Math.sin(a);
  const pleat = 1 + t * 0.03 * Math.sin(a * 7 + 0.4);
  const rx = (mix(0.148, 0.248, flare) + lift) * pleat;
  const rz = (mix(c > 0 ? 0.111 : 0.114, c > 0 ? 0.184 : 0.232, flare) + lift) * pleat;
  return [Math.sign(s) * Math.abs(s) ** 0.86 * rx, mix(SKIRT_TOP, SKIRT_HEM - (c < 0 ? 0.025 : 0), t), Math.sign(c) * Math.abs(c) ** 0.86 * rz];
}
function skirtW(p) {
  const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - SKIRT_HEM), 0, 1);
  const leg = smooth(0.02, 0.38, t) * 0.93;
  const left = smooth(-0.14, 0.14, p[0]), knee = smooth(0.5, 0.3, p[1]) * 0.35;
  return [["Hips", 1 - leg], ["LeftUpLeg", leg * left * (1 - knee)], ["LeftLeg", leg * left * knee],
    ["RightUpLeg", leg * (1 - left) * (1 - knee)], ["RightLeg", leg * (1 - left) * knee]];
}
function buildSkirt(b) {
  const opt = { w: skirtW, ref: (m) => [0, m[1], 0] };
  const ts = [0, 0.08, 0.2, 0.38, 0.58, 0.79, 1];
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - SKIRT_HEM), 0, 1);
    return SHADE((0.95 + t * (0.1 * Math.sin(a * 6 + 0.6) + 0.045 * Math.sin(a * 3 + 1.2))) * (1 - 0.24 * Math.exp(-t * 11)));
  };
  b.grid("robe", ts.map((t) => range(30, (u) => skirtPoint(u * TAU - PI, t))), { ...opt, color: shade });
  // 밑단(robeDark) 띠
  b.grid("robeDark", [0.925, 1.0].map((t) => range(30, (u) => skirtPoint(u * TAU - PI, t, 0.005))), { ...opt, color: (p) => (p[1] < 0.26 ? 0.82 : 1.02) });
  // 앞 여밈 선(왼자락이 오른쪽으로 넘어온 가장자리)
  b.grid("robeDark", ts.map((t) => [0.02, 0.07, 0.12].map((k) => skirtPoint(k, t, 0.008))), { ...opt, color: () => 0.92 });
}

// ============ 팔: 어깨 관절을 감싸는 둥근 소매 캡(강체 회전) + 팔 축 정렬 소매 ============
// v3 어깨 관절 폴리시(2026-12-31): 여성 모델(npc-female.mjs)과 같은 해법.
//   · v2 는 어깨 웨이트(Spine2/Shoulder→Arm 3단 블렌딩)가 113° 회전 차이를 고리 하나(y=1.465)에 떠안아
//     LBS 로 수축했다(단면 폭 76.8→15.8mm = 20.6%, 붕괴 삼각형 7개). fist_horse_twin 출권에서도 어깨 고리 두께가 7%까지 납작해졌다.
//   · 이제 소매 상단(1.42~1.485)을 Arm 관절 (0.21,1.43)을 중심으로 한 둥근 캡(반지름 ≈0.064m)으로 만들고
//     소매 전체를 Arm 100%(팔꿈치만 기존 ForeArm 블렌딩)로 강체 회전시킨다 → 거상·출권 모두 고리 단면 100% 보존.
//   · 몸통 MTORSO 어깨 요크(1.448~1.508)는 캡 속에 말려 들어가게 다시 잡았다(1.484 0.186, 1.495 0.172).
const SLEEVE = [ // [y, 중심 x, 옆 반폭, 앞 깊이, 뒤 깊이]
  [0.94, 0.2754, 0.050, 0.048, 0.088], [0.965, 0.2735, 0.056, 0.052, 0.108], [1.01, 0.2707, 0.058, 0.055, 0.116],
  [1.07, 0.2667, 0.058, 0.056, 0.100], [1.14, 0.2620, 0.055, 0.054, 0.082], [1.22, 0.2477, 0.052, 0.052, 0.068],
  [1.31, 0.2315, 0.053, 0.052, 0.062], [1.39, 0.2172, 0.058, 0.054, 0.060],
  [1.42, 0.2127, 0.063, 0.056, 0.060], [1.445, 0.2100, 0.064, 0.057, 0.058], [1.468, 0.2100, 0.058, 0.053, 0.054],
  [1.485, 0.2100, 0.043, 0.040, 0.042], [1.494, 0.2100, 0.022, 0.020, 0.022],
];
const SLEEVE_TOP_Y = 1.497, SLEEVE_TOP_X = 0.210;
const SLEEVE_ROWS = [1.494, 1.485, 1.468, 1.445, 1.42, 1.39, 1.31, 1.22, 1.14, 1.07, 1.01];
function sleeveAt(s, y, seg, grow = 0) {
  const [x, rx, rf, rb] = sample(SLEEVE, y);
  return range(seg, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a);
    const back = Math.max(0, -c);
    return [s * x + sn * (rx + grow) * (1 - 0.55 * back ** 1.6),
      y - back ** 3 * smooth(1.2, 1.0, y) * 0.012,
      c * ((c > 0 ? rf : rb) + grow) - 0.004];
  });
}
/** 어깨 캡 꼭짓점(폐합 한 점) — 소매 캡의 천장 */
const sleeveApex = (s, seg) => range(seg, () => [s * SLEEVE_TOP_X, SLEEVE_TOP_Y, -0.004]);
/** 소매 웨이트 v3 — 소매 전체를 Arm 강체로: 113° 거상·fist_horse_twin 출권에서도 고리 단면 폭 100% 보존.
 *  · 어깨 캡은 Arm 관절(피벗) 중심의 둥근 캡이라 강체 회전해도 모양이 그대로다(팔꿈치만 기존 ForeArm 블렌딩). */
const npcArmW = (s) => {
  const side = s > 0 ? "Left" : "Right", fore = side + "ForeArm", arm = side + "Arm";
  return (p) => {
    const el = smooth(1.21, 1.08, p[1]);
    return [[arm, 1 - el], [fore, el]];
  };
};
function buildArm(b, s) {
  const w = npcArmW(s), ref = (m) => [s * sample(SLEEVE, Math.min(m[1], 1.494))[0], m[1], 0];
  const shade = (p) => SHADE(1 + 0.1 * Math.sin(p[1] * 70 + p[2] * 30) * Math.exp(-(((p[1] - 1.12) / 0.1) ** 2)) + 0.04 * Math.sin(p[1] * 24));
  const rows = [sleeveApex(s, 10), ...SLEEVE_ROWS.map((y) => sleeveAt(s, y, 10))];
  b.grid("robe", rows, { w, ref, color: shade });
  b.grid("robeDark", [1.022, 0.98, 0.94].map((y) => sleeveAt(s, y, 10, 0.004)), { w, ref, color: (p) => (p[1] > 1.0 ? 1.0 : 0.86) });
  buildHand(b, s);
}

// ============ 손 ============
function buildHand(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const hw = (p) => { const h = smooth(0.93, 0.885, p[1]); return [[side + "ForeArm", 1 - h], [side + "Hand", h]]; };
  const x = s * 0.279;
  b.tube("skin", [[x, 0.93, 0.008], [x, 0.888, 0.012], [x + s * 0.002, 0.85, 0.016], [x + s * 0.001, 0.818, 0.014]],
    (t) => [mix(0.0155, 0.012, t), mix(0.036, 0.03, Math.sin(t * PI * 0.85 + 0.35))],
    { seg: 6, up: [1, 0, 0], w: hw, uv: () => [0.04, 0.35], color: () => skinCol(0.68) });
  b.tube("skin", [[x - s * 0.01, 0.9, 0.03], [x - s * 0.014, 0.872, 0.05], [x - s * 0.012, 0.848, 0.058]],
    (t) => mix(0.012, 0.007, t), { seg: 4, up: [0, 0, 1], w: hw, uv: () => [0.04, 0.35], color: () => skinCol(0.66) });
}

// ============ 다리: 바지 + 무광 장화 ============
// v2: 장화는 leatherDark(환경맵·윤곽 빛 반사로 앞코가 회색으로 번들거림) 대신 NPC 전용 무광 슬롯 'boot'(roughness 0.92).
//     색은 정점색으로 굽는다(짙은 흑갈색). 비녀도 같은 무광 목재 느낌으로 boot 슬롯.
const bootCol = (c) => [BOOT_RGB[0] * c, BOOT_RGB[1] * c, BOOT_RGB[2] * c];
function buildLeg(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const leg = side + "UpLeg", shin = side + "Leg";
  const fw = footWeights(s), x = s * 0.094;
  const w = (p) => {
    if (p[1] < 0.2) return fw(p);
    const u = smooth(0.565, 0.455, p[1]), h = smooth(0.9, 0.98, p[1]);
    return [["Hips", h], [leg, (1 - h) * (1 - u)], [shin, u]];
  };
  const path = [[s * 0.086, 0.985, 0], [s * 0.093, 0.8, 0.004], [s * 0.094, 0.62, 0.005], [s * 0.094, 0.44, 0.002]];
  const br = (y) => sample([[0.44, 0.054], [0.52, 0.053], [0.66, 0.055], [0.85, 0.06], [0.985, 0.056]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 8, w, up: [1, 0, 0], caps: false });
  const boot = [[x, 0.465, 0.001], [x, 0.34, -0.002], [x, 0.2, -0.004], [x, 0.088, -0.004]];
  const bbr = (y) => sample([[0.08, 0.047], [0.2, 0.052], [0.34, 0.06], [0.465, 0.062]], y)[0];
  b.tube("boot", boot, (t, i) => bbr(boot[i][1]), { seg: 8, w, up: [1, 0, 0], caps: false, color: (p) => bootCol(p[2] > 0 ? 1.0 : 0.86) });
  // 장화 목 접힌 띠
  b.tube("boot", range(8, (t) => [x + Math.cos(t * TAU) * (bbr(0.458) + 0.006), 0.458, Math.sin(t * TAU) * (bbr(0.458) + 0.006) - 0.003]),
    () => 0.008, { seg: 8, caps: false, w, up: [0, 1, 0], color: () => bootCol(1.12) });
  buildFoot(b, s, fw);
}

function buildFoot(b, s) {
  const x = s * 0.094;
  // 뒤꿈치→코 단면 [z, 반폭, 윗높이, 바닥]
  const sec = [[-0.066, 0.026, 0.05, 0.03], [-0.04, 0.046, 0.084, 0.014], [0.0, 0.052, 0.078, 0.008], [0.05, 0.052, 0.062, 0.008],
    [0.1, 0.048, 0.05, 0.008], [0.142, 0.036, 0.044, 0.014], [0.16, 0.018, 0.036, 0.024]];
  const ring = ([z, rx, top, bot]) => range(8, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a), mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.7 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.7 * h, z];
  });
  b.grid("boot", sec.map(ring), { w: footWeights(s), color: (p) => bootCol(clamp(0.92 + 0.26 * clamp((p[1] - 0.01) / 0.08, 0, 1), 0, 1.18)) });
}

// ============ 머리: hero-face 두상 재샘플 (cols 26 × 14행 ≈ 676 tris) ============
const CHIN = 1.598, CROWN = 1.869, EYE_Y = 1.728, EYE_X = 0.031, EYE_HW = 0.0158;
const HEAD_COLS = 26;
const HEAD_YS = [1.598, 1.607, 1.621, 1.64, 1.661, 1.686, 1.706, 1.722, 1.738, 1.754, 1.772, 1.798, 1.826, 1.849, 1.862, 1.869];
const headAngle = (i) => { const s = (i / HEAD_COLS) * 2 - 1; return PI * (0.45 * s + 0.55 * s ** 3); };
/** 저폴리 두상의 실제 격자 표면 z (정점 사이 현을 선형 보간) — 눈이 피부 아래로 묻히지 않게 (원본 좌표계) */
function headMeshZ(x, y) {
  const ys = HEAD_YS;
  let j = 0; while (j < ys.length - 2 && y > ys[j + 1]) j++;
  const ty = clamp((y - ys[j]) / (ys[j + 1] - ys[j]), 0, 1);
  const ax = Math.abs(x);
  const zAt = (yy) => {
    let prev = null;
    for (let i = Math.ceil(HEAD_COLS / 2); i <= HEAD_COLS; i++) {
      const p = headPointBase(headAngle(i), yy);
      if (p[0] >= ax) {
        if (!prev) return p[2];
        return mix(prev[2], p[2], (ax - prev[0]) / Math.max(1e-9, p[0] - prev[0]));
      }
      prev = p;
    }
    return prev ? prev[2] : 0;
  };
  return mix(zAt(ys[j]), zAt(ys[j + 1]), ty);
}
function buildHeadLow(b) {
  const head = () => [["Head", 1]];
  const uvOf = (p, j, i) => {
    const a = headAngle(i);
    return [0.5 + 0.5 * Math.sign(a) * (Math.abs(a) / PI) ** 0.6, (HEAD_YS[j] - CHIN) / (CROWN - CHIN)];
  };
  b.grid("skin", HEAD_YS.map((y) => range(HEAD_COLS, (_, i) => headPoint(headAngle(i), y))), {
    w: head, ref: (m) => [0, clamp(m[1], hy(1.65), hy(1.8)), 0], uv: uvOf,
    color: (p) => skinCol(SHADE(0.64 + 0.07 * clamp((p[1] - hy(1.62)) / (hy(1.76) - hy(1.62)), 0, 1))),
  });
  // 턱 밑 막음
  b.grid("skin", [range(12, (i) => headPoint((i / 12) * TAU - PI, CHIN)), range(12, () => [0, hy(1.612), 0.0])],
    { w: head, ref: [0, hy(1.66), 0], uv: () => [0.03, 0.2], color: () => skinCol(0.72) });
  // 목
  const neck = [[0, 1.5, -0.006], [0, 1.56, -0.002], [0, 1.62, 0.002], [0, 1.66, 0.004]];
  b.tube("skin", neck, (t) => mix(0.062, 0.054, Math.min(1, t * 1.4)), {
    seg: 8, caps: false, uv: (p) => [0.04, 0.3 + (p[1] - 1.55)],
    color: (p) => skinCol(0.66 + 0.11 * clamp((1.6 - p[1]) / 0.05, 0, 1)),
    w: (p) => {
      const n = clamp((p[1] - 1.5) / 0.05, 0, 1), h = clamp((p[1] - 1.575) / 0.05, 0, 1);
      return [["Spine2", 1 - n], ["Neck", n * (1 - h)], ["Head", n * h]];
    },
  });
  // 귀
  for (const s of [-1, 1])
    b.ellipsoid("skin", toHead([s * 0.079, 1.72, -0.006]), [0.008 * HEAD_SX, 0.024 * HEAD_SY, 0.015], { w: head, uv: () => [0.04, 0.45], color: () => skinCol(0.68), seg: 6, rings: 3 });
  // 눈: hero-face 의 eyeEdge(open=1) 와 같은 자리·같은 UV(원본 좌표). 저폴리 두상 표면 위로 띄워 묻히지 않게 한다
  const arch = (t) => Math.sin(PI * t);
  const eyeEdge = (t) => {
    const ar = arch(t), tilt = (t - 0.42) * 0.0032;
    return [EYE_Y + 0.0062 * ar ** 0.72 + tilt, EYE_Y - 0.0046 * ar ** 0.9 + tilt];
  };
  for (const s of [-1, 1]) {
    const ts = [0, 0.5, 1], rows = [0, 0.5, 1].map((v) => ts.map((t) => {
      const [hi, lo] = eyeEdge(t), x = s * (EYE_X - EYE_HW + t * EYE_HW * 2), y = mix(lo, hi, v);
      const z = Math.max(faceZ(x, y, 0.0012 + Math.sin(PI * t) * 0.0008), headMeshZ(x, y) + 0.0016);
      return toHead([x, y, z]);
    }));
    b.grid("eye", rows, { w: head, ref: toHead([s * EYE_X, EYE_Y, 0]), uv: (p) => {
      const ox = p[0] / HEAD_SX, oy = hyInv(p[1]);
      return [(ox - (s * EYE_X - EYE_HW)) / (EYE_HW * 2), (oy - (EYE_Y - 0.0074)) / 0.0148];
    }, color: () => 1.0 });
  }
}

// ============ 머리카락 3종 (노드별 토글) ============
const HAIRLINE = [[0, 1.813], [22, 1.81], [42, 1.798], [56, 1.782], [65, 1.757], [71, 1.728], [75, 1.702], [82, 1.72], [96, 1.752],
  [112, 1.72], [128, 1.655], [150, 1.627], [180, 1.62]];
// hair_loose: 이마 헤어라인을 완만한 M자 곡선으로 두고 관자(74~79°)에서 잔머리로 부드럽게 이어진다
const HAIRLINE_LOOSE = [[0, 1.808], [12, 1.813], [24, 1.815], [38, 1.808], [50, 1.795], [60, 1.776], [68, 1.752], [74, 1.724], [79, 1.704],
  [85, 1.712], [95, 1.744], [105, 1.748], [117, 1.71], [130, 1.662], [150, 1.63], [180, 1.622]];
const lineAt = (a, table = HAIRLINE) => sample(table, Math.abs(a) * 180 / PI)[0];
const headW = () => [["Head", 1]];
const HAIR_C = [0, 1.75, 0];
/** 머리 표면 점을 중심 HAIR_C 에서 방사형으로 S 배 부풀린 점 (원본 좌표) */
const hairAround = (a, y, S) => {
  const p = headPointBase(a, y);
  return [HAIR_C[0] + (p[0] - HAIR_C[0]) * S, HAIR_C[1] + (p[1] - HAIR_C[1]) * S, HAIR_C[2] + (p[2] - HAIR_C[2]) * S];
};
const SCALP_TS = [0, 0.05, 0.12, 0.22, 0.35, 0.5, 0.65, 0.79, 0.9, 1];
/** 머리캡: 헤어라인 → 정수리 한 점(폐합, 20열×10행). 머리 표면을 방사형으로 부풀려(헤어라인 +3~5mm → 정수리 +11mm)
 *  저폴리 두상의 현(chord)이 어떤 각도(위·뒤·3/4)에서도 머리카락을 뚫고 나오지 않게 덮는다. */
function scalp(b, hairline = HAIRLINE) {
  const rows = SCALP_TS.map((t, j) => {
    if (t === 1) return range(20, () => toHead(hairAround(0, CROWN, 1.098)));
    return range(20, (u) => {
      const a = u * TAU - PI, y = mix(lineAt(a, hairline), CROWN, t);
      const S = 1.04 + 0.058 * smooth(0, 0.5, t) + Math.sin(a * 9 + t * 3) * 0.0025 * Math.min(1, j);
      return toHead(hairAround(a, y, S));
    });
  });
  b.grid("hair", rows, { w: headW, ref: toHead([0, 1.75, 0]), uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.86 : j === 1 ? 0.93 : 1) });
}
const ringAt = (y, rx, rz, z0, seg = 8) => range(seg, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.004, z0 + Math.cos(t * TAU) * rz]);

function buildHairTopknot(b) {
  scalp(b);
  // 상투: 뒤통수 위로 올린 머리 뭉치 + 띠 + 비녀
  b.ellipsoid("hair", toHead([0, 1.889, -0.056]), [0.036, 0.04, 0.038], { w: headW, seg: 8, rings: 4, color: () => 1.0 });
  b.grid("sash", [ringAt(1.868, 0.033, 0.035, -0.054), ringAt(1.878, 0.031, 0.033, -0.055)].map((r) => r.map(toHead)),
    { w: headW, ref: toHead([0, 1.874, -0.055]) });
  b.tube("boot", [toHead([-0.048, 1.905, -0.056]), toHead([0.048, 1.905, -0.056])], () => 0.0036, { seg: 4, w: headW, up: [0, 1, 0], color: () => bootCol(1.25) });
}

function buildHairLoose(b) {
  scalp(b, HAIRLINE_LOOSE);
  // 뒤통수에서 묶어 등 뒤로 늘어뜨린 머리 (캡이 두꺼워진 만큼 살짝 뒤로)
  b.grid("sash", [ringAt(1.806, 0.033, 0.031, -0.125), ringAt(1.792, 0.035, 0.033, -0.126)].map((r) => r.map(toHead)),
    { w: headW, ref: toHead([0, 1.8, -0.125]) });
  b.tube("hair", [[0, 1.80, -0.118], [0, 1.7, -0.152], [0, 1.56, -0.162], [0, 1.4, -0.155], [0, 1.27, -0.14]].map(toHead),
    (t) => [mix(0.03, 0.006, t ** 1.4), mix(0.033, 0.009, t ** 1.4)], { seg: 6, up: [1, 0, 0], w: (p) => {
      const y = hyInv(p[1]);
      const h = smooth(1.79, 1.72, y); return [["Head", 1 - h], ["Neck", h * 0.45], ["Spine2", h * 0.55]];
    }, color: (p) => SHADE(0.9 + 0.14 * clamp((1.8 - hyInv(p[1])) / 0.4, 0, 1)) });
  // 관자 잔머리: 헤어라인에서 귀 앞으로 부드럽게 흘러내리는 가는 가닥 2겹 (긴 것 + 짧은 것)
  for (const s of [-1, 1]) {
    const lock = (pts, w0, w1, col) => b.tube("hair", pts.map(([deg, y, S]) => toHead(hairAround(s * deg * PI / 180, y, S))),
      (t) => [mix(w0, w1, t), mix(w0 * 0.55, w1 * 0.5, t)],
      { seg: 4, up: [0, 0, 1], w: headW, color: () => col });
    lock([[60, 1.792, 1.05], [65, 1.768, 1.047], [70, 1.742, 1.043], [74.5, 1.716, 1.028], [77, 1.696, 1.018], [78, 1.676, 1.012]], 0.008, 0.0024, 0.94);
    lock([[53, 1.797, 1.05], [59, 1.782, 1.048], [65, 1.762, 1.045], [70, 1.742, 1.03], [72.5, 1.726, 1.018]], 0.006, 0.002, 0.9);
  }
}

function buildHairBun(b) {
  scalp(b);
  // 목덜미에 낮게 틀어 올린 쪽머리
  b.ellipsoid("hair", toHead([0, 1.702, -0.112]), [0.048, 0.044, 0.038], { w: headW, seg: 8, rings: 4, color: () => 0.96 });
  b.grid("sash", [ringAt(1.704, 0.04, 0.03, -0.101), ringAt(1.716, 0.042, 0.032, -0.103)].map((r) => r.map(toHead)),
    { w: headW, ref: toHead([0, 1.71, -0.102]) });
}

// ============ 조립 ============
export function buildAll() {
  const body = make();
  buildTorso(body); buildSash(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHeadLow(body);
  const hairTopknot = make(), hairLoose = make(), hairBun = make();
  buildHairTopknot(hairTopknot); buildHairLoose(hairLoose); buildHairBun(hairBun);
  return { body, hair_topknot: hairTopknot, hair_loose: hairLoose, hair_bun: hairBun };
}

writeHero("npc_base_skinned", buildAll(), { generator: "ganghohaeng npc-base.mjs", palette: NPC_PALETTE });
