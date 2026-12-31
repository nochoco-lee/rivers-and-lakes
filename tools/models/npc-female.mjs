// tools/models/npc-female.mjs — 여성 NPC 전용 원형 모델 (공용 Mixamo 24본 스켈레톤 · 9재질 슬롯 쌍둥이 호환)
//   산출물: assets/models/npc_female_skinned.gltf
//   사용법: node tools/models/npc-female.mjs
// 남성 원형 v2(npc_base_skinned.gltf)와 같은 24본 스켈레톤·같은 9재질 슬롯·같은 공용 클립(shared_anims.gltf)을 쓰므로
//   기존 npc-v2.js 재질·DNA·256px LRU 얼굴 풀 코드에 파일 URL만 바꿔 그대로 꽂을 수 있다.
//   · 실루엣: 어깨 폭 남성 대비 ~13% 좁고 부드러운 경사 · 가느다란 목선 · 잘록한 허리(반폭 0.094) ·
//     높은 허리띠(비단 띠 + 금빛 단 + 노리개·리본 끈) · 아래로 유려하게 퍼지는 A라인 치마(밑단 robeDark + 속치마 inner).
//   · 얼굴: hero-face.js 의 headPoint/headUV · faceZ 를 그대로 써서 paintFace 텍스처(1024/256)와 UV가 1:1 정합.
//     좌표 변환은 가로 1.0배·세로 0.965배 + 턱선 쪽으로 최대 15% 갸름하게만 건다(파라미터 a·y 는 원본 그대로 → UV 100% 정합).
//     피부 정점색은 따뜻한 동양 여성 톤(#c99272/#c08766 계열) — 과한 흰 들뜸 없이 얼굴·목·손이 같은 톤.
//   · 머리 3종 토글 노드: hair_bun(쪽머리 + 비녀 + 옥장식 + 머리끈) / hair_loose(반묶음 긴 생머리 + 관자 잔머리 + 뒤 리본) /
//     hair_nun(아미파 비구니 민머리용 — 메시 없는 빈 노드, 정수리까지 폐합한 두상).
//   · 머리캡은 v2 방식 그대로 정수리 중심 r=0 완전 폐합 + 두상 표면 방사형 부풀림(헤어라인 +4~5mm → 정수리 +11mm).
//     레이캐스트 최소 여유 ≥1.0mm·뚫림 0 (tools/models/verify-npc-female.mjs).
//   · 재질 슬롯(9): robe, inner, robeDark, trousers, sash, skin, boot, eye, hair. 텍스처 임베드 0.
//     'boot' 는 NPC 전용 무광 슬롯(roughness 0.92, metalness 0, baseColor 흰색 × 정점색) — 짙은 흑갈 꽃신에 수놓은 꽃무늬.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { add, sub, mul, norm, spline, sample, mix, clamp } from "../../src/game/geom.js";
import { headPoint as headPointBase, faceZ } from "../../src/game/hero-face.js";
import { PALETTE } from "../../src/game/hero-materials.js";
import { PI, TAU, smooth, range, bodyWeights, footWeights, make, writeHero, hipsW } from "./hero-kit.mjs";

// NPC 전용 재질 팔레트: 남성 v2 와 같은 'boot' 무광 슬롯 하나만 PALETTE 에 더한다.
export const NPC_PALETTE = { ...PALETTE, boot: [0xffffff, 0.92, 0] };
const BOOT_RGB = [0.018, 0.0135, 0.0104]; // 짙은 흑갈색 천신/가죽 (linear albedo)
const JADE = [0.42, 0.95, 0.72];          // 옥장식(boot 무광 슬롯 위 초록 정점색)
const GOLD_TRIM = [1.0, 0.86, 0.55];      // 허리띠 금빛 단(inner 슬롯 위)

const SHADE = (v) => clamp(v, 0.62, 1.12);

// ============ 여성 두상 비례 ============
// 여성: 가로 1.0배(남성 v2 1.06배보다 약 6% 좁다) · 세로 0.965배 · 턱선(y<1.70)은 최대 15% 갸름하게.
// 각도 a·y 파라미터는 원본(hero-face) 좌표 그대로 쓰므로 headUV·eyeEdge·눈 메쉬가 100% 정합한다.
const HEAD_SX = 1.0, HEAD_SY = 0.965, HEAD_PIVOT_Y = 1.728;
const jawTaper = (y) => 1 - 0.15 * smooth(1.70, 1.615, y);
const hy = (y) => HEAD_PIVOT_Y + (y - HEAD_PIVOT_Y) * HEAD_SY;
const hyInv = (y) => HEAD_PIVOT_Y + (y - HEAD_PIVOT_Y) / HEAD_SY;
const toHead = (p) => [p[0] * HEAD_SX * jawTaper(p[1]), hy(p[1]), p[2]];
/** 비례 보정된 두상 표면 점 (파라미터 a, y 는 hero-face 원본 좌표) */
const headPoint = (a, y, pad = 0, carve = true) => toHead(headPointBase(a, y, pad, carve));

// 피부 정점색: 따뜻한 동양 여성 피부 톤 — 남성 v2(어둡게 한 단계↓)보다 밝고 따뜻하게, 과한 흰 들뜸은 없다
const SKIN_TINT = [1.0, 0.962, 0.912];
const skinCol = (v) => [v * SKIN_TINT[0], v * SKIN_TINT[1], v * SKIN_TINT[2]];

// ============ 여성 몸통 단면 [y, 반폭, 앞, 뒤] ============
// 잘록한 허리(1.10~1.16) · 어깨(1.44) 반폭 0.162 (남성 0.199 대비 −19%) · 가슴(1.28~1.30)은 자연스러운 곡선
// v3 어깨선: 상단(1.42~1.52)을 승모근 경사 → 어깨 요크(1.468 반폭 0.170, 1.477 0.165)로 잡아
// 소매 어깨 캡(중심 0.195,1.435 반지름 ≈0.05) 속에 말려 들어가게 한다. 캡과 만나는 실루엣은 승모근 경사에서 캡으로
// 곧게 이어진다(요크 깊이 rf 0.072/0.070 로 줄여 요크 앞단이 캡 밖으로 튀어나오는 봉제 단차를 없앴다).
const FTORSO = [
  [0.97, 0.136, 0.096, 0.100], [1.03, 0.114, 0.085, 0.087], [1.10, 0.094, 0.077, 0.079],
  [1.16, 0.095, 0.078, 0.080], [1.22, 0.104, 0.084, 0.084], [1.29, 0.123, 0.092, 0.088],
  [1.37, 0.143, 0.094, 0.091], [1.42, 0.156, 0.090, 0.090], [1.445, 0.163, 0.085, 0.088],
  [1.468, 0.170, 0.072, 0.076], [1.477, 0.165, 0.070, 0.075], [1.490, 0.148, 0.064, 0.073],
  [1.504, 0.130, 0.060, 0.067], [1.520, 0.104, 0.055, 0.060], [1.541, 0.075, 0.049, 0.053],
  [1.572, 0.042, 0.044, 0.046],
];
/** 앞가슴 자연스러운 곡선(과하지 않은 낮은 부조) */
const bustPad = (a, y) => (Math.cos(a) > 0
  ? 0.013 * Math.exp(-(((y - 1.285) / 0.058) ** 2)) * Math.exp(-(((Math.abs(a) - 0.50) / 0.50) ** 2))
  : 0);
const fTorsoPoint = (a, y, pad = 0) => {
  const [rx, rf, rb] = sample(FTORSO, y), c = Math.cos(a), s = Math.sin(a);
  const p = pad + bustPad(a, y);
  return [(rx + p) * Math.sign(s) * Math.abs(s) ** 0.84, y, Math.sign(c) * Math.abs(c) ** 0.84 * ((c > 0 ? rf : rb) + p)];
};
const fFrontZ = (x, y, pad = 0) => {
  const [rx, rf] = sample(FTORSO, y);
  const s = Math.min(1, Math.abs(x) / (rx + pad)) ** (1 / 0.84);
  return (rf + pad + bustPad(Math.asin(s) * 0.84, y)) * Math.max(0, 1 - s * s) ** 0.42;
};

// ============ 몸통 ============
function buildTorso(b) {
  const ys = FTORSO.map(([y]) => y);
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]);
    return SHADE(1 - 0.18 * Math.exp(-(((p[1] - 1.10) / 0.05) ** 2)) + 0.04 * Math.sin(a * 5 + p[1] * 26) + 0.03 * Math.sin(p[1] * 42));
  };
  b.grid("robe", ys.map((y) => range(20, (t) => fTorsoPoint(t * TAU - PI, y, 0.001 * Math.sin(t * TAU * 5 + y * 20)))), {
    w: bodyWeights, color: shade,
  });
  // 교령 겹깃: 속깃(inner) → 겉깃(robeDark). 왼깃이 오른쪽 겨드랑이로 여며진다
  band(b, "inner", [[-0.042, 1.570], [-0.027, 1.496], [-0.005, 1.436], [0.019, 1.378]], 0.023, 0.008);
  band(b, "inner", [[0.042, 1.570], [0.028, 1.500], [0.006, 1.438], [-0.021, 1.372]], 0.023, 0.011);
  band(b, "robeDark", [[-0.056, 1.566], [-0.043, 1.494], [-0.020, 1.432], [0.010, 1.370], [0.035, 1.300], [0.054, 1.242]], 0.026, 0.013, 2);
  band(b, "robeDark", [[0.058, 1.566], [0.045, 1.494], [0.022, 1.426], [-0.017, 1.336], [-0.046, 1.262]], 0.029, 0.015, 2);
  // 목 뒤 깃
  b.grid("robeDark", [[0.058, 1.552], [0.052, 1.592]].map(([r, y]) => range(12, (t) => {
    const a = 0.85 + t * (TAU - 1.7);
    return [Math.sin(a) * r, y - Math.max(0, Math.cos(a)) * 0.016, Math.cos(a) * r * 0.95 - 0.004];
  })), { w: bodyWeights, ref: [0, 1.55, 0], uv: (p, j, i) => [i / 5, j] });
  // 골반: 치마가 벌어져도 비지 않게
  b.ellipsoid("trousers", [0, 0.95, 0], [0.118, 0.090, 0.078], { w: hipsW, seg: 8, rings: 3 });
}

/** 가슴 표면을 따라 붙는 저폴리 띠 (깃·가슴끈). cols=3 점 × samples 세그먼트 */
function band(b, mat, points, width, pad, samples = 3) {
  const pts = spline(points.map(([x, y]) => [x, y, 0]), samples);
  const rows = pts.map((p, i) => {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const side = [-t[1], t[0], 0];
    return [-0.5, 0, 0.5].map((k) => {
      const q = add(p, mul(side, k * width));
      return [q[0], q[1], fFrontZ(q[0], q[1], pad) + (k === 0 ? 0.004 : 0)];
    });
  });
  b.grid(mat, rows, { w: bodyWeights, ref: (m) => [0, m[1], 0], color: () => 1.0 });
}

// ============ 높은 허리띠 (비단 띠 + 금빛 단 + 매듭 + 노리개/리본 끈) ============
const SKIRT_TOP = 1.215, SKIRT_HEM = 0.155;
const SASH_TOP = 1.256, SASH_BOT = 1.166;
function skirtPolar(a, t) {
  const flare = t ** 0.92, c = Math.cos(a);
  const pleat = 1 + t * (0.040 * Math.sin(a * 9 + 0.5) + 0.018 * Math.sin(a * 19 + 1.0));
  const rx = mix(0.100, 0.318, flare) * pleat;
  const rz = mix(c > 0 ? 0.085 : 0.090, c > 0 ? 0.250 : 0.312, flare) * pleat;
  return [rx, rz];
}
function skirtPoint(a, t, lift = 0) {
  const [rx, rz] = skirtPolar(a, t), c = Math.cos(a), s = Math.sin(a);
  return [Math.sign(s) * Math.abs(s) ** 0.88 * (rx + lift), mix(SKIRT_TOP, SKIRT_HEM - (c < 0 ? 0.022 : 0), t),
    Math.sign(c) * Math.abs(c) ** 0.88 * (rz + lift)];
}
/** 앞면 치마 표면 z (리본·노리개가 치마를 따라 흐르게) */
function skirtFrontZ(y, x = 0, lift = 0) {
  const t = clamp((SKIRT_TOP - y) / (SKIRT_TOP - SKIRT_HEM), 0, 1);
  const [rx, rz] = skirtPolar(0, t);
  const k = Math.min(1, Math.abs(x) / Math.max(1e-6, rx));
  return (rz + lift) * Math.max(0, 1 - k * k) ** 0.44;
}
const frontClothZ = (x, y, lift) => (y > SKIRT_TOP - 0.01 ? fFrontZ(x, y, 0.024) : skirtFrontZ(y, x, lift));

function buildSash(b) {
  const ring = (y, pad) => range(16, (t) => fTorsoPoint(t * TAU - PI, y, pad));
  const rows = [[SASH_BOT, 0.008], [SASH_BOT + 0.010, 0.018], [1.208, 0.021], [SASH_TOP - 0.010, 0.018], [SASH_TOP, 0.008]];
  b.grid("sash", rows.map(([y, pad]) => ring(y, pad)), {
    w: bodyWeights, color: (p, j) => (j === 2 ? 1.06 : 0.84),
  });
  // 금빛 단 두 줄 (inner 슬롯에 금색 정점색 — DNA inner 색 위에 곱해져 금실처럼 비친다)
  for (const y of [SASH_BOT + 0.014, SASH_TOP - 0.014]) {
    b.grid("inner", [ring(y - 0.0035, 0.022), ring(y + 0.0035, 0.022)], { w: bodyWeights, color: () => GOLD_TRIM });
  }
  // 앞 매듭
  const kz = fFrontZ(0, 1.21, 0.024);
  b.ellipsoid("sash", [0.010, 1.208, kz], [0.030, 0.024, 0.018], { w: bodyWeights, seg: 6, rings: 3, color: () => 1.06 });
  // 늘어지는 비단 리본 두 가닥 (허리띠 매듭 → 치마 앞자락을 따라 흐른다)
  const ribbon = (pts, w0, w1, colTop, colBot) => {
    const path = spline(pts.map(([x, y]) => [x, y, 0]), 3);
    b.grid("sash", path.map((p, i) => {
      const k = i / (path.length - 1), w = mix(w0, w1, k);
      const z = frontClothZ(p[0], p[1], 0.009);
      return [-1, 0, 1].map((u) => [p[0] + u * w, p[1], z + (u ? -0.002 : 0.004)]);
    }), { w: skirtW, ref: (m) => [0, m[1], 0], color: (p) => mix(colTop, colBot, clamp((1.19 - p[1]) / 0.34, 0, 1)) });
  };
  ribbon([[0.026, 1.190], [0.040, 1.10], [0.050, 0.99], [0.056, 0.88], [0.058, 0.830]], 0.012, 0.021, 1.06, 0.88);
  ribbon([[0.004, 1.190], [0.016, 1.10], [0.022, 1.01], [0.026, 0.93], [0.028, 0.892]], 0.011, 0.018, 1.06, 0.9);
  // 노리개: 끈 → 매듭 구슬 → 옥(초록) → 술
  const nz = (y, x = -0.024) => frontClothZ(x, y, 0.011);
  const cordPath = spline([[-0.010, 1.192], [-0.018, 1.10], [-0.024, 1.02], [-0.024, 0.996]].map(([x, y]) => {
    const z = (y > 1.165 ? fFrontZ(x, y, 0.022) : nz(y, x));
    return [x, y, z];
  }), 2);
  b.tube("sash", cordPath, () => 0.0028, { seg: 4, w: skirtW, up: [1, 0, 0], caps: false, color: () => 0.9 });
  b.ellipsoid("sash", [-0.024, 0.990, nz(0.990) + 0.002], [0.010, 0.010, 0.007], { w: skirtW, seg: 5, rings: 2, color: () => 1.08 });
  b.ellipsoid("inner", [-0.024, 0.970, nz(0.970) + 0.002], [0.0135, 0.016, 0.008], { w: skirtW, seg: 6, rings: 3, color: () => JADE });
  b.tube("sash", [[-0.024, 0.952, nz(0.952) + 0.002], [-0.024, 0.925, nz(0.925) + 0.004], [-0.024, 0.898, nz(0.898) + 0.006]],
    (t) => mix(0.004, 0.0105, t), { seg: 4, w: skirtW, up: [1, 0, 0], caps: false, color: (p) => mix(1.0, 0.86, clamp((0.95 - p[1]) / 0.06, 0, 1)) });
}

// ============ 도포 자락: 유려한 A라인 치마 + 밑단 robeDark + 속치마 inner + 앞 여밈 선 ============
function skirtW(p) {
  const t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - SKIRT_HEM), 0, 1);
  const leg = smooth(0.02, 0.40, t) * 0.95;
  const left = smooth(-0.16, 0.16, p[0]), knee = smooth(0.52, 0.28, p[1]) * 0.38;
  return [["Hips", 1 - leg], ["LeftUpLeg", leg * left * (1 - knee)], ["LeftLeg", leg * left * knee],
    ["RightUpLeg", leg * (1 - left) * (1 - knee)], ["RightLeg", leg * (1 - left) * knee]];
}
function buildSkirt(b) {
  const opt = { w: skirtW, ref: (m) => [0, m[1], 0] };
  const ts = [0, 0.06, 0.15, 0.28, 0.44, 0.62, 0.80, 1];
  const shade = (p) => {
    const a = Math.atan2(p[0], p[2]), t = clamp((SKIRT_TOP - p[1]) / (SKIRT_TOP - SKIRT_HEM), 0, 1);
    return SHADE((0.96 + t * (0.085 * Math.sin(a * 6 + 0.6) + 0.035 * Math.sin(a * 3 + 1.2))) * (1 - 0.22 * Math.exp(-t * 12)));
  };
  b.grid("robe", ts.map((t) => range(26, (u) => skirtPoint(u * TAU - PI, t))), { ...opt, color: shade });
  // 밑단(robeDark) 띠 — 두 겹으로 도톰하게
  b.grid("robeDark", [0.955, 1.0].map((t) => range(26, (u) => skirtPoint(u * TAU - PI, t, 0.005))), {
    ...opt, color: (p) => (p[1] < SKIRT_HEM + 0.03 ? 0.86 : 1.02),
  });
  // 속치마(inner) — 밑단 아래로 살짝 비치는 안감
  b.grid("inner", [0.99, 1.0, 1.075].map((t) => range(18, (u) => {
    const p = skirtPoint(u * TAU - PI, Math.min(1, t), -0.004);
    return [p[0] * 0.985, t <= 1 ? p[1] : SKIRT_HEM - 0.021, p[2] * 0.985];
  })), { ...opt, color: () => 0.9 });
  // 앞 여밈 선(겹쳐진 앞자락 가장자리)
  b.grid("robeDark", ts.map((t) => [0.015, 0.06, 0.105].map((k) => skirtPoint(k, t, 0.009))), { ...opt, color: () => 0.92 });
}

// ============ 팔: 어깨 관절을 감싸는 둥근 소매 캡(강체 회전) + 팔 축 정렬 소매 ============
// v3 어깨 관절 폴리시(2026-12-31): 사용자 제보 "여성 캐릭터 팔 들고 있을 때가 너무 이상한데"(#4814) 근본 수정.
//   · v2 는 소매 중심선(x 0.18→0.23)이 Arm 본 축(0.21→0.262→0.278)보다 2~4.5cm 안쪽인데다,
//     어깨 웨이트(Spine2/Shoulder→Arm 3단 블렌딩)가 113° 회전 차이를 고리 하나에 떠안아 LBS 로 수축했다
//     (어깨 고리 y=1.462 단면 폭 70.9→10.1mm = 14.2%). → "나뭇가지처럼 꺾인 막대".
//   · 이제 ① 소매 중심선을 Arm 관절(0.21,1.43)→ForeArm(0.262,1.14)→손(0.278,0.9) 축 위로 올리고,
//     ② 어깨 상단(1.405~1.482)을 Arm 관절 (0.195,1.435)을 중심으로 한 둥근 캡(반지름 ≈0.05m)으로 만들어
//     ③ 소매 전체를 Arm 100%(팔꿈치만 기존 ForeArm 블렌딩)로 강체 회전시킨다 → 피벗 주위를 돌 뿐 단면이 변하지 않는다.
//     ④ 몸통 FTORSO 어깨 요크(1.42~1.52)는 그 캡 속에 말려 들어가게 잡아, 거상 시에도 캡이 어깨를 감싸고
//        겨드랑이 아래는 자연스러운 armpit hollow 가 된다.
const SLEEVE = [ // [y, 중심 x(= 상완 축), 옆 반폭, 앞 깊이, 뒤 깊이]
  [0.94, 0.2750, 0.038, 0.039, 0.052], [0.965, 0.2735, 0.042, 0.042, 0.062], [1.01, 0.2707, 0.045, 0.045, 0.068],
  [1.07, 0.2667, 0.046, 0.046, 0.066], [1.14, 0.2620, 0.045, 0.045, 0.060], [1.22, 0.2460, 0.045, 0.044, 0.054],
  [1.29, 0.2320, 0.047, 0.046, 0.054], [1.34, 0.2200, 0.050, 0.048, 0.054], [1.38, 0.2070, 0.051, 0.048, 0.054],
  [1.405, 0.1990, 0.051, 0.048, 0.052], [1.432, 0.1950, 0.050, 0.047, 0.050], [1.452, 0.1950, 0.046, 0.044, 0.046],
  [1.470, 0.1950, 0.037, 0.036, 0.037], [1.482, 0.1950, 0.022, 0.021, 0.022],
];
const SLEEVE_TOP_Y = 1.487, SLEEVE_TOP_X = 0.195;
const SLEEVE_ROWS = [1.482, 1.470, 1.452, 1.432, 1.405, 1.38, 1.34, 1.29, 1.22, 1.14, 1.07, 1.01];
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
/** 소매 웨이트 v3 — 소매(어깨 캡+팔꿈치+소맷단) 전체를 Arm 강체로: 113° 거상에서도 고리 단면 폭 100% 보존.
 *   · 어깨 캡은 Arm 관절(피벗)을 중심으로 한 둥근 캡이라 강체 회전해도 모양이 그대로다.
 *   · 팔꿈치는 기존 ForeArm 블렌딩(1.21→1.08)만 유지한다. */
const npcArmW = (s) => {
  const side = s > 0 ? "Left" : "Right", fore = side + "ForeArm", arm = side + "Arm";
  return (p) => {
    const el = smooth(1.21, 1.08, p[1]);
    return [[arm, 1 - el], [fore, el]];
  };
};
function buildArm(b, s) {
  const w = npcArmW(s), ref = (m) => [s * sample(SLEEVE, Math.min(m[1], 1.482))[0], m[1], 0];
  const shade = (p) => SHADE(1 + 0.09 * Math.sin(p[1] * 70 + p[2] * 30) * Math.exp(-(((p[1] - 1.12) / 0.1) ** 2)) + 0.04 * Math.sin(p[1] * 24));
  const rows = [sleeveApex(s, 8), ...SLEEVE_ROWS.map((y) => sleeveAt(s, y, 8))];
  b.grid("robe", rows, { w, ref, color: shade });
  b.grid("robeDark", [1.022, 0.98, 0.94].map((y) => sleeveAt(s, y, 8, 0.004)), { w, ref, color: (p) => (p[1] > 1.0 ? 1.0 : 0.86) });
  buildHand(b, s);
}

// ============ 손 (작고 가느다란 손) ============
function buildHand(b, s) {
  const side = s > 0 ? "Left" : "Right";
  const hw = (p) => { const h = smooth(0.93, 0.885, p[1]); return [[side + "ForeArm", 1 - h], [side + "Hand", h]]; };
  const x = s * 0.273;
  b.tube("skin", [[x, 0.93, 0.008], [x, 0.892, 0.012], [x + s * 0.002, 0.856, 0.015], [x + s * 0.001, 0.828, 0.013]],
    (t) => [mix(0.0125, 0.0095, t), mix(0.030, 0.025, Math.sin(t * PI * 0.85 + 0.35))],
    { seg: 5, up: [1, 0, 0], w: hw, uv: () => [0.04, 0.35], color: () => skinCol(0.98) });
  b.tube("skin", [[x - s * 0.009, 0.902, 0.028], [x - s * 0.012, 0.876, 0.045], [x - s * 0.010, 0.854, 0.052]],
    (t) => mix(0.010, 0.006, t), { seg: 4, up: [0, 0, 1], w: hw, uv: () => [0.04, 0.35], color: () => skinCol(0.95) });
}

// ============ 다리: 슬림 바지 + 무광 꽃신(수놓은 꽃무늬) ============
const bootCol = (c) => [BOOT_RGB[0] * c, BOOT_RGB[1] * c, BOOT_RGB[2] * c];
/** 발끝 윗면의 수놓은 꽃무늬(0..1) — 정점색으로만 새긴다(텍스처 0) */
function bootFlower(p) {
  const lx = (Math.abs(p[0]) - 0.094) / 0.042, lz = (p[2] - 0.070) / 0.050;
  const r = Math.hypot(lx * 0.95, lz * 0.8);
  const petal = 0.5 + 0.5 * Math.cos(5 * Math.atan2(lz, lx) + 0.9) * Math.cos(r * 8.5);
  return smooth(0.95, 0.25, r) * (0.45 + 0.55 * petal);
}
const bootFootCol = (p, shade) => {
  const f = p[1] > 0.03 ? bootFlower(p) : 0;
  return [BOOT_RGB[0] * shade + 0.075 * f, BOOT_RGB[1] * shade + 0.020 * f, BOOT_RGB[2] * shade + 0.028 * f];
};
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
  const br = (y) => sample([[0.44, 0.045], [0.52, 0.044], [0.66, 0.046], [0.85, 0.050], [0.985, 0.047]], y)[0];
  b.tube("trousers", path, (t, i) => br(path[i][1]), { seg: 7, w, up: [1, 0, 0], caps: false });
  const boot = [[x, 0.465, 0.001], [x, 0.34, -0.002], [x, 0.2, -0.004], [x, 0.088, -0.004]];
  const bbr = (y) => sample([[0.08, 0.040], [0.2, 0.044], [0.34, 0.050], [0.465, 0.052]], y)[0];
  b.tube("boot", boot, (t, i) => bbr(boot[i][1]), { seg: 7, w, up: [1, 0, 0], caps: false, color: (p) => bootCol(p[2] > 0 ? 1.0 : 0.86) });
  // 장화 목 접힌 띠
  b.tube("boot", range(6, (t) => [x + Math.cos(t * TAU) * (bbr(0.458) + 0.005), 0.458, Math.sin(t * TAU) * (bbr(0.458) + 0.005) - 0.003]),
    () => 0.0068, { seg: 7, caps: false, w, up: [0, 1, 0], color: () => bootCol(1.12) });
  buildFoot(b, s, fw);
}

function buildFoot(b, s) {
  const x = s * 0.094;
  // 뒤꿈치→코 단면 [z, 반폭, 윗높이, 바닥] — 남성보다 14% 가늘고 짧은 꽃신
  const sec = [[-0.058, 0.022, 0.046, 0.028], [-0.036, 0.039, 0.076, 0.013], [0.0, 0.044, 0.071, 0.008], [0.044, 0.044, 0.058, 0.008],
    [0.088, 0.041, 0.048, 0.008], [0.126, 0.031, 0.041, 0.013], [0.144, 0.016, 0.033, 0.022]];
  const ring = ([z, rx, top, bot]) => range(7, (t) => {
    const a = t * TAU, c = Math.cos(a), sn = Math.sin(a), mid = (top + bot) / 2, h = (top - bot) / 2;
    return [x + Math.sign(c) * Math.abs(c) ** 0.7 * rx, mid + Math.sign(sn) * Math.abs(sn) ** 0.7 * h, z];
  });
  b.grid("boot", sec.map(ring), { w: footWeights(s), color: (p) => bootFootCol(p, clamp(0.94 + 0.24 * clamp((p[1] - 0.01) / 0.07, 0, 1), 0, 1.16)) });
}

// ============ 머리: hero-face 두상 재샘플 (cols 26 × 16행 + 정수리 폐합 행 ≈ 832 tris) ============
const CHIN = 1.598, CROWN = 1.869, EYE_Y = 1.728, EYE_X = 0.031, EYE_HW = 0.0158;
const HEAD_COLS = 24;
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
    return [0.5 + 0.5 * Math.sign(a) * (Math.abs(a) / PI) ** 0.6, Math.min(1, (HEAD_YS[Math.min(j, HEAD_YS.length - 1)] - CHIN) / (CROWN - CHIN))];
  };
  // 두상: 16행 + 정수리 폐합 행(모든 열이 한 점으로 모인다 — 민머리(hair_nun)에도 정수리 구멍 0)
  const rows = HEAD_YS.map((y) => range(HEAD_COLS, (_, i) => headPoint(headAngle(i), y)));
  rows.push(range(HEAD_COLS, () => [0, hy(CROWN + 0.0022), 0]));
  b.grid("skin", rows, {
    w: head, ref: (m) => [0, clamp(m[1], hy(1.65), hy(1.8)), 0], uv: uvOf,
    color: (p) => skinCol(clamp(0.985 + 0.065 * clamp((p[1] - hy(1.62)) / (hy(1.76) - hy(1.62)), 0, 1), 0.9, 1.06)),
  });
  // 턱 밑 막음
  b.grid("skin", [range(12, (i) => headPoint((i / 12) * TAU - PI, CHIN)), range(12, () => [0, hy(1.612), 0.0])],
    { w: head, ref: [0, hy(1.66), 0], uv: () => [0.03, 0.2], color: () => skinCol(0.94) });
  // 가느다란 목
  const neck = [[0, 1.5, -0.006], [0, 1.56, -0.002], [0, 1.62, 0.002], [0, 1.655, 0.004]];
  b.tube("skin", neck, (t) => mix(0.050, 0.040, Math.min(1, t * 1.35)), {
    seg: 8, caps: false, uv: (p) => [0.04, 0.3 + (p[1] - 1.55)],
    color: (p) => skinCol(clamp(0.965 + 0.06 * clamp((1.6 - p[1]) / 0.05, 0, 1), 0.9, 1.03)),
    w: (p) => {
      const n = clamp((p[1] - 1.5) / 0.05, 0, 1), h = clamp((p[1] - 1.575) / 0.05, 0, 1);
      return [["Spine2", 1 - n], ["Neck", n * (1 - h)], ["Head", n * h]];
    },
  });
  // 작은 귀
  for (const s of [-1, 1])
    b.ellipsoid("skin", toHead([s * 0.078, 1.72, -0.006]), [0.0062 * HEAD_SX, 0.021 * HEAD_SY, 0.0125], { w: head, uv: () => [0.04, 0.45], color: () => skinCol(0.98), seg: 5, rings: 2 });
  // 눈: hero-face 의 eyeEdge(open=1) 와 같은 자리·같은 UV(원본 좌표). 저폴리 두상 표면 위로 띄워 묻히지 않게 한다
  const arch = (t) => Math.sin(PI * t);
  const eyeEdge = (t) => {
    const ar = arch(t), tilt = (t - 0.42) * 0.0032;
    return [EYE_Y + 0.0062 * ar ** 0.72 + tilt, EYE_Y - 0.0046 * ar ** 0.9 + tilt];
  };
  for (const s of [-1, 1]) {
    const ts = [0, 0.5, 1], eyeRows = [0, 0.5, 1].map((v) => ts.map((t) => {
      const [hi, lo] = eyeEdge(t), x = s * (EYE_X - EYE_HW + t * EYE_HW * 2), y = mix(lo, hi, v);
      const z = Math.max(faceZ(x, y, 0.0012 + Math.sin(PI * t) * 0.0008), headMeshZ(x, y) + 0.0016);
      return toHead([x, y, z]);
    }));
    b.grid("eye", eyeRows, { w: head, ref: toHead([s * EYE_X, EYE_Y, 0]), uv: (p) => {
      const ox = p[0] / (HEAD_SX * jawTaper(1.728)), oy = hyInv(p[1]);
      return [(ox - (s * EYE_X - EYE_HW)) / (EYE_HW * 2), (oy - (EYE_Y - 0.0074)) / 0.0148];
    }, color: () => 1.0 });
  }
}

// ============ 머리카락 3종 (노드별 토글: hair_bun / hair_loose / hair_nun) ============
// 헤어라인(y: 윗머리 쪽이 높다) — [각도°, y]. 0° 정면 → 180° 뒤통수.
const HAIRLINE_BUN = [[0, 1.812], [18, 1.811], [34, 1.805], [48, 1.794], [59, 1.777], [67, 1.755], [72, 1.728], [76, 1.704],
  [82, 1.720], [96, 1.752], [112, 1.722], [128, 1.656], [150, 1.628], [180, 1.622]];
const HAIRLINE_LOOSE = [[0, 1.810], [12, 1.815], [24, 1.815], [38, 1.807], [50, 1.792], [60, 1.772], [68, 1.748], [74, 1.722], [79, 1.702],
  [86, 1.713], [96, 1.744], [107, 1.740], [118, 1.700], [132, 1.658], [152, 1.630], [180, 1.624]];
const lineAt = (a, table) => sample(table, Math.abs(a) * 180 / PI)[0];
const headW = () => [["Head", 1]];
const HAIR_C = [0, 1.75, 0];
/** 머리 표면 점을 중심 HAIR_C 에서 방사형으로 S 배 부풀린 점 (원본 좌표) */
const hairAround = (a, y, S) => {
  const p = headPointBase(a, y);
  return [HAIR_C[0] + (p[0] - HAIR_C[0]) * S, HAIR_C[1] + (p[1] - HAIR_C[1]) * S, HAIR_C[2] + (p[2] - HAIR_C[2]) * S];
};
const SCALP_TS = [0, 0.05, 0.12, 0.22, 0.35, 0.5, 0.65, 0.79, 0.9, 1];
/** 머리캡: 헤어라인 → 정수리 한 점(폐합, 20열×10행). 머리 표면을 방사형으로 부풀려(헤어라인 +4~5mm → 정수리 +11mm)
 *  저폴리 두상의 현(chord)이 어떤 각도(위·뒤·3/4)에서도 머리카락을 뚫고 나오지 않게 덮는다. */
function scalp(b, hairline = HAIRLINE_BUN) {
  const rows = SCALP_TS.map((t, j) => {
    if (t === 1) return range(18, () => toHead(hairAround(0, CROWN, 1.098)));
    return range(18, (u) => {
      const a = u * TAU - PI, y = mix(lineAt(a, hairline), CROWN, t);
      // 옆·뒤 헤어라인(귀 뒤·목덜미)은 저폴리 두상의 현이 두꺼워 살짝 더 부풀려 뚫림을 막는다
      const nape = smooth(1.77, 1.66, y) * smooth(0.85, 1.35, Math.abs(a)) * (1 - smooth(0.0, 0.45, t));
      const S = 1.048 + 0.054 * smooth(0, 0.5, t) + 0.030 * nape + Math.sin(a * 9 + t * 3) * 0.0025 * Math.min(1, j);
      return toHead(hairAround(a, y, S));
    });
  });
  b.grid("hair", rows, { w: headW, ref: toHead([0, 1.75, 0]), uv: (p, j, i) => [i / 12, j / 9], color: (p, j) => (j === 0 ? 0.86 : j === 1 ? 0.93 : 1) });
}
const ringAt = (y, rx, rz, z0, seg = 8) => range(seg, (t) => [Math.sin(t * TAU) * rx, y - Math.cos(t * TAU) * 0.004, z0 + Math.cos(t * TAU) * rz]);

/** hair_bun: 쪽머리 + 비녀(무광 목재) + 옥장식(초록) + 머리끈(비단) + 뒤로 늘어뜨린 머리끈 두 가닥 */
function buildHairBun(b) {
  scalp(b, HAIRLINE_BUN);
  // 목덜미 위로 둥글게 틀어 올린 쪽머리
  b.ellipsoid("hair", toHead([0, 1.708, -0.116]), [0.052, 0.047, 0.041], { w: headW, seg: 8, rings: 4, color: () => 0.96 });
  // 쪽머리 감은 머리끈(비단 띠)
  b.grid("sash", [ringAt(1.710, 0.041, 0.031, -0.103), ringAt(1.722, 0.043, 0.033, -0.105)].map((r) => r.map(toHead)),
    { w: headW, ref: toHead([0, 1.716, -0.104]) });
  // 비녀: 쪽머리를 가로지르는 무광 목재 핀 + 오른쪽 끝 옥장식
  b.tube("boot", [toHead([-0.070, 1.742, -0.118]), toHead([-0.030, 1.736, -0.119]), toHead([0.030, 1.731, -0.119]), toHead([0.072, 1.727, -0.118])],
    (t) => mix(0.0024, 0.0034, Math.sin(PI * t)), { seg: 4, w: headW, up: [0, 0, 1], color: () => bootCol(1.35) });
  // 옥장식은 무광 boot 슬롯에 초록 정점색(프리미티브 수를 늘리지 않는다 → 쪽머리 3 prims)
  b.ellipsoid("boot", toHead([0.076, 1.726, -0.118]), [0.0078, 0.0098, 0.0078], { w: headW, seg: 6, rings: 3, color: () => JADE });
  // 쪽머리 아래로 흘러내리는 머리끈 두 가닥
  for (const s of [-1, 1]) {
    const path = spline([toHead([s * 0.012, 1.690, -0.142]), toHead([s * 0.017, 1.630, -0.150]), toHead([s * 0.021, 1.560, -0.154]), toHead([s * 0.024, 1.492, -0.150])], 2);
    b.grid("sash", path.map((p, i) => {
      const k = i / (path.length - 1), w = mix(0.006, 0.011, k);
      return [-1, 0, 1].map((u) => [p[0] + u * w, p[1], p[2] + (u ? 0 : 0.003)]);
    }), { w: hairTailW, ref: (m) => [m[0] * 0.4, m[1], 0], color: (p) => mix(1.04, 0.9, clamp((1.68 - p[1]) / 0.2, 0, 1)) });
  }
}

/** hair_loose: 반묶음 긴 생머리(어깨~등까지 부드러운 폭) + 정수리 뒤 리본(나비매듭) + 관자 잔머리 */
function buildHairLoose(b) {
  scalp(b, HAIRLINE_LOOSE);
  // 뒤통수에서 묶어 등 뒤로 길게 흘러내리는 생머리
  const tailPath = [[0, 1.800, -0.110], [0, 1.700, -0.133], [0, 1.580, -0.146], [0, 1.440, -0.149], [0, 1.300, -0.139], [0, 1.170, -0.121]].map(toHead);
  const TR = [[0, 0.050, 0.028], [0.14, 0.072, 0.036], [0.30, 0.086, 0.038], [0.50, 0.092, 0.034], [0.70, 0.084, 0.028], [0.86, 0.064, 0.020], [1, 0.026, 0.008]];
  b.tube("hair", tailPath, (t) => { const [rw, rd] = sample(TR, t); return [rw, rd]; }, {
    seg: 6, up: [1, 0, 0], w: hairTailW,
    color: (p) => SHADE(0.92 + 0.12 * clamp((hyInv(p[1]) - 1.2) / 0.6, 0, 1)),
  });
  // 정수리 뒤 반묶음 머리끈 + 나비매듭 리본
  const rb = (y, rx, rz, z0) => range(12, (t) => [Math.sin(t * TAU) * rx, y, z0 + Math.cos(t * TAU) * rz]);
  b.grid("sash", [rb(1.800, 0.056, 0.031, -0.112), rb(1.786, 0.058, 0.033, -0.118)].map((r) => r.map(toHead)),
    { w: headW, ref: toHead([0, 1.793, -0.115]), color: () => 1.04 });
  for (const s of [-1, 1]) {
    b.ellipsoid("sash", toHead([s * 0.034, 1.796, -0.136]), [0.026, 0.015, 0.009], { w: headW, seg: 5, rings: 2, color: () => 1.02 });
    b.ellipsoid("sash", toHead([s * 0.010, 1.797, -0.121]), [0.010, 0.010, 0.008], { w: headW, seg: 4, rings: 2, color: () => 1.08 });
    // 나비매듭 꼬리 두 가닥
    const path = spline([toHead([s * 0.014, 1.790, -0.150]), toHead([s * 0.022, 1.730, -0.158]), toHead([s * 0.028, 1.665, -0.160])], 2);
    b.grid("sash", path.map((p, i) => {
      const k = i / (path.length - 1), w = mix(0.006, 0.012, k);
      return [-1, 0, 1].map((u) => [p[0] + u * w, p[1], p[2] + (u ? -0.002 : 0.003)]);
    }), { w: hairTailW, ref: (m) => [m[0] * 0.4, m[1], 0], color: () => 0.96 });
  }
  // 관자 잔머리: 귀 앞으로 부드럽게 흘러내리는 잔가닥 (긴 것 + 짧은 것 + 볼 옆)
  for (const s of [-1, 1]) {
    const lock = (pts, w0, w1, col) => b.tube("hair", pts.map(([deg, y, S]) => toHead(hairAround(s * deg * PI / 180, y, S))),
      (t) => [mix(w0, w1, t), mix(w0 * 0.55, w1 * 0.5, t)],
      { seg: 4, up: [0, 0, 1], w: headW, color: () => col });
    lock([[58, 1.796, 1.050], [65, 1.768, 1.047], [71, 1.738, 1.041], [76, 1.708, 1.028], [78, 1.676, 1.013]], 0.0078, 0.0022, 0.95);
    lock([[50, 1.802, 1.050], [58, 1.782, 1.048], [65, 1.758, 1.043], [72, 1.726, 1.024]], 0.0058, 0.0018, 0.90);
    lock([[80, 1.746, 1.032], [82, 1.714, 1.022], [83, 1.684, 1.012], [82, 1.664, 1.006]], 0.0062, 0.0016, 0.92);
  }
}

/** 머리끈·꼬리 가중치: Head → Neck → Spine2 → Spine1 → Spine (긴 머리가 상체를 따라 흐른다) */
function hairTailW(p) {
  const y = hyInv(p[1]);
  const a = smooth(1.80, 1.70, y), b = smooth(1.42, 1.26, y), c = smooth(1.28, 1.14, y);
  return [["Head", 1 - a], ["Neck", a * 0.45], ["Spine2", a * 0.55 * (1 - b)], ["Spine1", a * 0.55 * b * (1 - c)], ["Spine", a * 0.55 * b * c]];
}

// ============ 조립 ============
export function buildAll() {
  const body = make();
  buildTorso(body); buildSash(body); buildSkirt(body);
  for (const s of [-1, 1]) { buildArm(body, s); buildLeg(body, s); }
  buildHeadLow(body);
  const hairBun = make(), hairLoose = make();
  buildHairBun(hairBun); buildHairLoose(hairLoose);
  return { body, hair_bun: hairBun, hair_loose: hairLoose };
}

/** 검증기(verify-npc-female.mjs)가 쓰는 공개 상수 */
export const FEMALE_CHECK = {
  hairCenter: toHead(HAIR_C),
  headGrid: { rows: HEAD_YS.length + 1, cols: HEAD_COLS + 1 },
  hairlineBun: HAIRLINE_BUN, hairlineLoose: HAIRLINE_LOOSE,
  skirtTop: SKIRT_TOP, skirtHem: SKIRT_HEM,
};

const OUT_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "models", "npc_female_skinned.gltf");

/** glTF 에 메시 없는 빈 토글 노드 hair_nun 을 붙인다(아미파 비구니 민머리 — 머리 메시 없이 두상만). */
function addHairNunNode(path) {
  const g = JSON.parse(readFileSync(path, "utf8"));
  const root = g.nodes[0];
  const nun = g.nodes.length;
  g.nodes.push({ name: "hair_nun", extras: { slot: "hair_nun", empty: true, note: "아미파 비구니 민머리 토글 — 메시 없음(두상 정수리 폐합)" } });
  const at = root.children.findIndex((i) => g.nodes[i].name === "mixamorig:Hips");
  root.children.splice(at, 0, nun);
  writeFileSync(path, JSON.stringify(g), "utf8");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stats = writeHero("npc_female_skinned", buildAll(), { generator: "ganghohaeng npc-female.mjs", palette: NPC_PALETTE });
  addHairNunNode(OUT_PATH);
  console.log(`npc_female_skinned.gltf: ${stats.tris} tris, ${stats.verts} verts, ${(readFileSync(OUT_PATH).length / 1024).toFixed(1)} KB (hair_nun 빈 토글 노드 포함)`);
}
