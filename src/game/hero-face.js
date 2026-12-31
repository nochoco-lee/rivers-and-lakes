// hero-face.js — 주인공의 머리: 이목구비를 조각한 두상, 눈, 눈꺼풀, 귀, 목과 얼굴 텍스처.
import { sample, spline, mix, clamp } from "./geom.js?v=202612311740";
import { canvasTexture, random } from "./hero-mesh.js?v=202612311740";

const CHIN = 1.598, CROWN = 1.869, EYE_Y = 1.728, EYE_X = 0.031;
// [y, 반폭, 앞 깊이, 뒤 깊이]
const PROF = [
  [1.598, 0.018, 0.052, -0.018], [1.607, 0.039, 0.072, 0.006], [1.621, 0.056, 0.081, 0.03],
  [1.639, 0.0675, 0.083, 0.052], [1.661, 0.0735, 0.085, 0.072], [1.686, 0.0765, 0.087, 0.086],
  [1.711, 0.078, 0.086, 0.096], [1.736, 0.0805, 0.087, 0.102], [1.766, 0.0815, 0.089, 0.105],
  [1.796, 0.0795, 0.086, 0.103], [1.826, 0.072, 0.076, 0.093], [1.849, 0.056, 0.058, 0.075],
  [1.862, 0.035, 0.035, 0.05], [1.869, 0.004, 0.004, 0.008],
];
const g = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));

// 이목구비: 앞쪽 표면을 +z로 밀고 당긴다
function sculpt(x, y) {
  const ax = Math.abs(x);
  let d = -0.0092 * g(ax, y, EYE_X, EYE_Y, 0.0175, 0.0105); // 눈두덩
  d += 0.0038 * g(ax, y, 0.029, 1.7485, 0.025, 0.0068);      // 눈썹뼈
  const t = clamp((1.737 - y) / 0.053, 0, 1); // 콧대 → 코끝
  const fade = y < 1.684 ? Math.exp(-(((1.684 - y) / 0.0052) ** 2)) : y > 1.737 ? Math.exp(-(((y - 1.737) / 0.012) ** 2)) : 1;
  d += (0.0035 + t ** 1.3 * 0.0185) * Math.exp(-((x / (0.0062 + t * 0.0042)) ** 2)) * fade;
  d += 0.0078 * g(ax, y, 0.0098, 1.6795, 0.0054, 0.0052);  // 콧방울
  d += 0.0046 * g(x, y, 0, 1.6565, 0.017, 0.0038);         // 윗입술
  d -= 0.0046 * g(x, y, 0, 1.6512, 0.022, 0.0017);         // 입매
  d += 0.0052 * g(x, y, 0, 1.6448, 0.0155, 0.0044);        // 아랫입술
  d -= 0.0028 * g(x, y, 0, 1.6355, 0.016, 0.0036);
  d += 0.0062 * g(x, y, 0, 1.6175, 0.022, 0.0105);         // 턱끝
  d += 0.0026 * g(ax, y, 0.05, 1.701, 0.016, 0.013);       // 광대
  d -= 0.002 * g(ax, y, 0.046, 1.664, 0.014, 0.015);       // 볼 그늘
  return d;
}

/** 각도 a(0=정면)와 높이 y의 머리 표면 점. pad만큼 바깥으로 띄운다 */
export function headPoint(a, y, pad = 0, carve = true) {
  const [rx, rf, rb] = sample(PROF, y), c = Math.cos(a), s = Math.sin(a);
  const n = 2.25; // 살짝 각진 단면
  const x = (rx + pad) * Math.sign(s) * Math.abs(s) ** (2 / n);
  let z = Math.sign(c) * Math.abs(c) ** (2 / n) * ((c > 0 ? rf : rb) + pad);
  if (carve && c > 0) z += sculpt(x, y) * Math.min(1, c * 1.6);
  return [x, y, z];
}
const angleAt = (x, y) => {
  const rx = sample(PROF, y)[0];
  return Math.sign(x) * Math.asin(Math.min(1, Math.abs(x) / rx) ** (2.25 / 2));
};
/** 정면 (x, y)에서의 얼굴 표면 z */
export const faceZ = (x, y, pad = 0) => headPoint(angleAt(x, y), y)[2] + pad;

const headUV = (a, y) => [0.5 + 0.5 * Math.sign(a) * (Math.abs(a) / Math.PI) ** 0.6, (y - CHIN) / (CROWN - CHIN)];
const planarUV = (p) => headUV(angleAt(p[0], p[1]), p[1]);

// ---------- 텍스처 ----------
const SKIN = "#c58c69";
/**
 * 얼굴 텍스처 페인터 (장문인 1024px · 일반 NPC 256px 공용).
 * o = { skin, brow("r,g,b"), browStroke("r,g,b"), age(주름 0..1), stubble(수염자국 0..1) } — 기존 장문인·주인공 공용 옵션
 *   + NPC DNA 옵션(모두 생략하면 기존과 같은 얼굴): eyeY·eyeScale·eyeAngle·lidLine, browAngle·browThick·browGap·browLen·browArch(기본 0=직선/검미, >0=초승달 아치),
 *     noseWidth·noseLen, mouthWidth·mouthThick·mouthCurve·lipTone·lipTone2·lipLine, flush, mole:[x,y], seed
 * W 가 256 이면 선 굵기·점 반경을 W/1024 로 줄여 저해상도에서도 같은 비례를 유지한다(1024 = 1 → 기존 출력 무변경).
 */
export function paintFace(ctx, W, H, o = {}) {
  const k = W / 1024;
  const age = o.age || 0, brow = o.brow || "44,24,16", browStroke = o.browStroke || o.brow || "30,16,10";
  const eyeY = o.eyeY ?? EYE_Y, eyeS = o.eyeScale ?? 1, eyeA = o.eyeAngle ?? 0;
  const browA = o.browAngle ?? 0, browT = o.browThick ?? 1, browG = o.browGap ?? 0, browL = o.browLen ?? 1;
  const browArch = o.browArch ?? 0; // 0(기본) = 기존 직선·검미 그대로 · >0 = 초승달/수양버들 아치 (여성 NPC 옵트인)
  const noseW = o.noseWidth ?? 1, noseL = o.noseLen ?? 0;
  const mouthW = o.mouthWidth ?? 1, mouthT = o.mouthThick ?? 1, mouthC = o.mouthCurve ?? 0;
  const lipTone = o.lipTone || "158,82,72", lipTone2 = o.lipTone2 || "178,98,86", lipLine = o.lipLine || "86,36,30";
  const flush = o.flush ?? 1;
  const eyd = eyeY - EYE_Y;
  const P = (x, y) => { const [u, v] = headUV(angleAt(x, y), y); return [u * W, (1 - v) * H]; };
  ctx.fillStyle = o.skin || SKIN; ctx.fillRect(0, 0, W, H);
  const rnd = random(o.seed != null ? o.seed : 77);
  const spot = (x, y, rx, ry, rgb, a) => {
    const [px, py] = P(x, y), w = Math.abs(P(x + rx, y)[0] - px) || 1, h = Math.abs(P(x, y + ry)[1] - py) || 1;
    ctx.save(); ctx.translate(px, py); ctx.scale(w / 100, h / 100);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.55, `rgba(${rgb},${a * 0.55})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.fill(); ctx.restore();
  };
  for (let i = 0; i < 2600; i++) { // 살결
    ctx.fillStyle = rnd() > 0.5 ? "rgba(255,228,205,0.07)" : "rgba(140,78,55,0.07)";
    ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, (1 + rnd() * 3.5) * k, 0, 7); ctx.fill();
  }
  spot(0, 1.79, 0.045, 0.028, "255,225,200", 0.2);   // 이마 빛
  spot(0, 1.705 + noseL, 0.0045, 0.022, "255,230,208", 0.3); // 콧등
  spot(0, 1.684 + noseL, 0.008 * noseW, 0.007, "214,118,100", 0.2);
  for (const s of [-1, 1]) {
    spot(s * 0.047, 1.694, 0.023, 0.017, "206,104,88", 0.26 * flush);      // 볼
    spot(s * EYE_X, 1.729 + eyd, 0.023 * eyeS, 0.013 * eyeS, "130,74,58", 0.3); // 눈두덩
    if (eyeA === 0) {
      spot(s * EYE_X, 1.7375 + eyd, 0.019 * eyeS, 0.0035 * eyeS, "120,66,52", 0.3); // 쌍꺼풀 선
    } else { // 눈 각도(eyeAngle, rad): 바깥쪽이 올라가면 날카롭고 내려가면 온순하다
      spot(s * (EYE_X - 0.0075 * eyeS), 1.7375 + eyd - eyeA * 0.0075 * eyeS, 0.0115 * eyeS, 0.0035 * eyeS, "120,66,52", 0.3);
      spot(s * (EYE_X + 0.0075 * eyeS), 1.7375 + eyd + eyeA * 0.0075 * eyeS, 0.0115 * eyeS, 0.0035 * eyeS, "120,66,52", 0.3);
    }
    spot(s * 0.0125 * noseW, 1.712 + noseL * 0.5, 0.006, 0.02, "140,82,62", 0.26); // 콧대 옆
    spot(s * 0.0165 * noseW, 1.678 + noseL, 0.0055, 0.006, "130,70,52", 0.35);
    spot(s * 0.0072 * noseW, 1.6735 + noseL, 0.0036 * noseW, 0.0024, "70,32,26", 0.8); // 콧구멍
    spot(s * 0.0235 * mouthW, 1.6505 + mouthC, 0.004, 0.003, "130,62,54", 0.55); // 입꼬리
    spot(s * 0.05, 1.645, 0.022, 0.022, "150,95,74", 0.16);        // 턱선
    spot(s * 0.068, 1.675, 0.018, 0.036, "112,68,50", 0.24);       // 얼굴 옆면
    spot(s * 0.049, 1.67, 0.019, 0.009, "136,86,66", 0.2);         // 광대 아래
    spot(s * 0.062, 1.77, 0.018, 0.03, "120,76,58", 0.2);          // 관자놀이
  }
  spot(0, 1.6355, 0.014, 0.004, "130,74,56", 0.34);
  spot(0, 1.62, 0.016, 0.008, "255,222,200", 0.16);
  spot(0, 1.6, 0.06, 0.012, "120,72,52", 0.4);
  // 검미(劍眉): 안쪽에서 바깥 위로 뻗는 눈썹을 털 한 올씩. browAngle=기울기(rad), browThick=굵기, browGap=간격, browLen=길이
  const bx0 = 0.0115 + browG, bx1 = 0.0535 + browG, bs = browL * ((bx1 - bx0) / 0.042);
  const browPts = (browA === 0 && browG === 0 && browL === 1)
    ? [[0.0115, 1.7425], [0.024, 1.747], [0.038, 1.7522], [0.0535, 1.7545]]
    : [[bx0, 1.7425], [bx0 + 0.0125 * bs, 1.747 + browA * 0.0125 * browL],
       [bx0 + 0.0265 * bs, 1.7522 + browA * 0.0265 * browL], [bx0 + 0.042 * bs, 1.7545 + browA * 0.042 * browL]];
  // browArch 아치: kk(0=안쪽 → 1=바깥 꼬리)에 따른 윗방향 오프셋. 정점은 kk≈0.6(눈꼬리 위), 꼬리는 살짝 내려앉는다.
  //   browArch=0(기본)이면 archAt·archSlope 모두 정확히 0 이라 아래 계산이 기존 코드와 비트 단위로 같다.
  const browArchOn = browArch > 0;
  const archTail = (kk) => { const t = clamp((kk - 0.60) / 0.40, 0, 1); return t * t * (3 - 2 * t); };
  // 기본 직선 눈썹은 안쪽 1.7425 → 바깥 1.7545 로 12mm 치솟아 있다(검미). 아치는 그 상승분을 −12mm·kk 로 상쇄하고
  //   그 위에 +4.4mm·sin(π·kk^1.3) (정점 kk≈0.6, 눈꼬리 위) 를 얹어, 안쪽→정점 +4mm 솟고 꼬리는 정점보다 5mm 내려앉는
  //   완만한 초승달/수양버들 곡선을 만든다(꼬리 끝은 안쪽 끝보다 1mm 낮다).
  const archAt = (kk) => browArch * (-0.0120 * kk + 0.0044 * Math.sin(Math.PI * Math.pow(kk, 1.3)) - 0.0008 * archTail(kk));
  const archSlope = (kk) => { if (!browArchOn) return 0; const a = Math.max(0, kk - 0.02), b = Math.min(1, kk + 0.02); return (archAt(b) - archAt(a)) / ((b - a) * 0.042 * browL); };
  for (const s of [-1, 1]) {
    const line = spline(browPts, 24);
    line.forEach(([x, y], i) => {
      const kk = i / (line.length - 1);
      const yb = browArchOn ? y + archAt(kk) : y;
      // browArch>0: 안쪽이 가늘고 가운데가 두툼한 버들잎 곡선 · 0 이면 기존 두께 그대로
      const sinA = browArchOn ? Math.pow(Math.sin(Math.PI * Math.pow(kk, 1.05)), 0.85) : 0;
      const th = browArchOn ? browT * (0.0009 + 0.0005 * (1 - kk) + 0.0020 * sinA) : mix(0.0042, 0.0013, kk) * browT;
      const wS = browArchOn ? th * 0.86 : 0.0042 * browT;
      spot(s * x, yb, wS, th * 1.25, brow, 0.3);
      for (let h = 0; h < 4; h++) {
        const ox = x + (rnd() - 0.5) * 0.002, oy = yb + (rnd() - 0.5) * th * 1.7;
        const rise = browArchOn ? archSlope(kk) * 0.0055 * browL : mix(0.0028, 0.0004, kk) * browL;
        const [ax, ay] = P(s * ox, oy), [bx, by] = P(s * (ox + 0.0055 * browL), oy + rise);
        ctx.strokeStyle = `rgba(${browStroke},${0.5 + rnd() * 0.4})`; ctx.lineWidth = 1.4 * k;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      }
    });
  }
  // 입술: mouthWidth=폭, mouthThick=두께, mouthCurve=입꼬리(+/−)
  const shape = (pts, fill) => {
    ctx.fillStyle = fill; ctx.beginPath();
    const s = spline(pts, 8);
    s.forEach(([x, y], i) => { const [px, py] = P(x, y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.fill();
  };
  const upperPts = [[-0.0228, 1.6507], [-0.012, 1.6566], [-0.0045, 1.6588], [0, 1.6572], [0.0045, 1.6588], [0.012, 1.6566],
    [0.0228, 1.6507], [0.01, 1.6502], [0, 1.6507], [-0.01, 1.6502], [-0.0228, 1.6507]];
  const lowerPts = [[-0.0215, 1.6501], [0, 1.6499], [0.0215, 1.6501], [0.013, 1.6438], [0, 1.6416], [-0.013, 1.6438], [-0.0215, 1.6501]];
  const seamPts = [[-0.0235, 1.6512], [-0.009, 1.6501], [0, 1.6508], [0.009, 1.6501], [0.0235, 1.6512]];
  const dnaMouth = !(mouthW === 1 && mouthT === 1 && mouthC === 0);
  const mpt = ([x, y]) => { const u = Math.min(1, Math.abs(x) / 0.023); return [x * mouthW, 1.6505 + (y - 1.6505) * mouthT + mouthC * u * u]; };
  const U = dnaMouth ? upperPts.map(mpt) : upperPts, L = dnaMouth ? lowerPts.map(mpt) : lowerPts, S = dnaMouth ? seamPts.map(mpt) : seamPts;
  ctx.filter = `blur(${1.2 * k}px)`;
  shape(U, `rgba(${lipTone},0.9)`);
  shape(L, `rgba(${lipTone2},0.85)`);
  ctx.filter = "none";
  ctx.strokeStyle = `rgba(${lipLine},0.85)`; ctx.lineWidth = 2.6 * k; ctx.beginPath();
  spline(S, 8).forEach(([x, y], i) => { const [px, py] = P(x, y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
  ctx.stroke();
  spot(0, 1.6455, 0.008, 0.002, "255,214,204", 0.45);
  if (o.lidLine) { // NPC DNA: 윗눈꺼풀 선 — 눈 크기·각도에 맞춰 눈매를 살린다
    ctx.strokeStyle = `rgba(74,40,30,${o.lidLine})`; ctx.lineWidth = 2.0 * k; ctx.lineCap = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      spline([[s * (EYE_X - 0.014 * eyeS), EYE_Y + eyd + eyeA * -0.014 * eyeS],
        [s * EYE_X, EYE_Y + 0.0064 * eyeS + eyd],
        [s * (EYE_X + 0.015 * eyeS), EYE_Y + eyd + eyeA * 0.015 * eyeS]], 10)
        .forEach(([x, y], i) => { const [px, py] = P(x, y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
    }
  }
  if (o.mole) spot(o.mole[0], o.mole[1], 0.0032, 0.0032, "92,54,44", 0.72); // 점(사마귀)
  if (age) paintWrinkles(ctx, P, spot, age, k);
  if (o.stubble) paintStubble(ctx, W, H, spot, o.stubble, browStroke, rnd, k);
  if (o.makeup) paintMakeup(spot);
}

// 옅은 화장: 눈가·볼의 홍조, 눈꼬리 선, 미간의 주사점(朱砂點)
function paintMakeup(spot) {
  for (const s of [-1, 1]) {
    spot(s * (EYE_X + 0.004), 1.7345, 0.021, 0.007, "186,82,96", 0.34);
    spot(s * (EYE_X + 0.018), 1.7305, 0.008, 0.0028, "60,22,24", 0.55);
    spot(s * 0.047, 1.69, 0.024, 0.018, "222,92,104", 0.24);
  }
  spot(0, 1.7565, 0.0042, 0.0056, "176,24,34", 1);
  spot(0, 1.7565, 0.0028, 0.0038, "176,24,34", 1);
}

// 짧게 깎은 수염 자국: 인중·턱·턱선에 옅은 그늘과 점
function paintStubble(ctx, W, H, spot, amount, rgb, rnd, k = 1) {
  for (const s of [-1, 1]) {
    spot(s * 0.014, 1.664, 0.018, 0.007, rgb, 0.22 * amount);
    spot(s * 0.04, 1.63, 0.026, 0.02, rgb, 0.24 * amount);
    spot(s * 0.062, 1.658, 0.014, 0.028, rgb, 0.24 * amount);
  }
  spot(0, 1.622, 0.03, 0.022, rgb, 0.3 * amount);
  const dot = (a, y) => {
    const [u, v] = headUV(a, y);
    ctx.fillStyle = `rgba(${rgb},${(0.16 + rnd() * 0.34) * amount})`;
    ctx.beginPath(); ctx.arc(u * W, (1 - v) * H, (0.7 + rnd() * 0.9) * k, 0, 7); ctx.fill();
  };
  for (let i = 0; i < 2400; i++) { // 턱선과 턱
    const u = rnd() * 2 - 1;
    dot(u * 1.4, 1.604 + Math.abs(u) ** 1.8 * 0.062 + rnd() * rnd() * 0.036);
  }
  for (let i = 0; i < 320; i++) dot((rnd() * 2 - 1) * 0.34, 1.6595 + rnd() * 0.0085); // 인중
}

// 주름: 그늘 선 아래에 밝은 선을 붙여 골이 패인 것처럼 보이게 한다
function paintWrinkles(ctx, P, spot, age, k = 1) {
  const line = (pts, width, alpha) => {
    for (const [dy, rgb, a, w] of [[0, "104,52,36", alpha, width], [-0.0016, "255,222,200", alpha * 0.45, width * 0.8]]) {
      ctx.strokeStyle = `rgba(${rgb},${a * age})`; ctx.lineWidth = w * k; ctx.lineCap = "round"; ctx.beginPath();
      spline(pts, 10).forEach(([x, y], i) => { const [px, py] = P(x, y + dy); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
    }
  };
  ctx.filter = `blur(${1 * k}px)`;
  line([[-0.04, 1.775], [-0.02, 1.779], [0, 1.776], [0.02, 1.7795], [0.04, 1.775]], 3, 0.5);
  line([[-0.034, 1.787], [-0.012, 1.79], [0.01, 1.788], [0.034, 1.787]], 2.6, 0.42);
  line([[-0.026, 1.7655], [0, 1.7665], [0.026, 1.7645]], 2.2, 0.3);
  for (const s of [-1, 1]) {
    line([[s * 0.0055, 1.744], [s * 0.0065, 1.752], [s * 0.0055, 1.76]], 2.4, 0.45);          // 미간
    for (const [dy, len] of [[0.006, 0.014], [-0.001, 0.016], [-0.008, 0.013]])            // 눈가
      line([[s * 0.05, 1.7275 + dy * 0.4], [s * (0.05 + len * 0.5), 1.7275 + dy * 0.8], [s * (0.05 + len), 1.7275 + dy * 1.5]], 2.2, 0.5);
    line([[s * 0.017, 1.7205], [s * 0.031, 1.7155], [s * 0.046, 1.7195]], 3, 0.42);           // 눈 밑
    line([[s * 0.0165, 1.682], [s * 0.027, 1.667], [s * 0.031, 1.651], [s * 0.032, 1.64]], 4, 0.55); // 팔자
    line([[s * 0.026, 1.643], [s * 0.03, 1.632], [s * 0.028, 1.621]], 2.6, 0.38);
  }
  ctx.filter = "none";
  const rnd = random(91);
  for (let i = 0; i < 26; i++)
    spot((rnd() - 0.5) * 0.12, 1.66 + rnd() * 0.17, 0.002 + rnd() * 0.002, 0.002 + rnd() * 0.0015, "122,76,48", 0.22 * age);
}

export function paintEye(ctx, W, H) {
  const rnd = random(5);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#9a8a86"); bg.addColorStop(0.42, "#ece6df"); bg.addColorStop(1, "#d9cec8");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H * 0.5, R = H * 0.36;
  const iris = ctx.createRadialGradient(cx, cy + R * 0.25, 1, cx, cy, R);
  iris.addColorStop(0, "#8a5328"); iris.addColorStop(0.7, "#4a2812"); iris.addColorStop(1, "#1c0e06");
  ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    const a = rnd() * 7;
    ctx.strokeStyle = `rgba(200,140,80,${0.1 + rnd() * 0.2})`;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.45);
    ctx.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); ctx.stroke();
  }
  ctx.fillStyle = "#0a0503"; ctx.beginPath(); ctx.arc(cx, cy, R * 0.43, 0, 7); ctx.fill();
  const sh = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  sh.addColorStop(0, "rgba(30,14,8,0.6)"); sh.addColorStop(1, "rgba(30,14,8,0)");
  ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H * 0.55);
  ctx.fillStyle = "rgba(255,255,255,0.96)"; ctx.beginPath(); ctx.arc(cx + R * 0.36, cy - R * 0.3, R * 0.17, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.beginPath(); ctx.arc(cx - R * 0.4, cy + R * 0.38, R * 0.09, 0, 7); ctx.fill();
}

export function faceTextures(options) {
  return { face: canvasTexture(1024, 1024, (ctx, W, H) => paintFace(ctx, W, H, options)), eye: canvasTexture(256, 128, paintEye) };
}

// ---------- 지오메트리 ----------
const head = () => [["Head", 1]];
const EYE_HW = 0.0158;
const eyeEdgeOf = (open) => (t) => { // t: 눈 안쪽(0)→바깥(1), open: 윗눈꺼풀이 열린 정도
  const arch = Math.sin(Math.PI * t), tilt = (t - 0.42) * 0.0032;
  return [EYE_Y + 0.0062 * open * arch ** 0.72 + tilt, EYE_Y - 0.0046 * arch ** 0.9 + tilt];
};

export function buildHead(b, lid, { eyeOpen = 1, lash = 1 } = {}) {
  const eyeEdge = eyeEdgeOf(eyeOpen);
  // 두상: 정면일수록 열을, 이목구비 높이일수록 행을 촘촘히
  const cols = 128, ys = [];
  for (let y = CHIN; y < CROWN - 0.0005;) {
    ys.push(y);
    y += y > 1.63 && y < 1.762 ? 0.0021 : 0.0062;
  }
  ys.push(CROWN);
  const angle = (i) => { const s = (i / cols) * 2 - 1; return Math.PI * (0.45 * s + 0.55 * s ** 3); };
  b.grid("skin", ys.map((y) => Array.from({ length: cols + 1 }, (_, i) => headPoint(angle(i), y))), {
    w: head, ref: (m) => [0, clamp(m[1], 1.65, 1.8), 0],
    uv: (p, j, i) => headUV(angle(i), ys[j]),
  });
  // 턱 밑 막음
  b.grid("skin", [Array.from({ length: 33 }, (_, i) => headPoint((i / 32) * Math.PI * 2 - Math.PI, CHIN)),
    Array.from({ length: 33 }, () => [0, 1.612, 0.0])], { w: head, ref: [0, 1.66, 0], uv: () => [0.03, 0.2], color: () => 0.78 });
  // 목: 두개골 안에서 몸통 깊이까지
  const neck = [[0, 1.48, -0.006], [0, 1.53, -0.004], [0, 1.575, 0], [0, 1.62, 0.004], [0, 1.66, 0.004]];
  b.tube("skin", neck, (t) => mix(0.066, 0.055, Math.min(1, t * 1.6)), {
    seg: 24, caps: false, uv: (p) => [0.04, 0.3 + (p[1] - 1.55)],
    color: (p) => 0.86 + 0.14 * clamp((1.6 - p[1]) / 0.05, 0, 1),
    w: (p) => { // 목: 가슴 → 목 → 머리 본으로 부드럽게
      const n = clamp((p[1] - 1.5) / 0.05, 0, 1), h = clamp((p[1] - 1.575) / 0.05, 0, 1);
      return [["Spine2", 1 - n], ["Neck", n * (1 - h)], ["Head", n * h]];
    },
  });
  for (const s of [-1, 1]) {
    // 눈
    const n = 18, rows = [0, 0.25, 0.5, 0.75, 1].map((v) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, [hi, lo] = eyeEdge(t), x = s * (EYE_X - EYE_HW + t * EYE_HW * 2), y = mix(lo, hi, v);
      return [x, y, faceZ(x, y, 0.0016 + Math.sin(Math.PI * t) * 0.0012)];
    }));
    b.grid("eye", rows, {
      w: head, ref: [s * EYE_X, EYE_Y, 0],
      uv: (p) => [(p[0] - (s * EYE_X - EYE_HW)) / (EYE_HW * 2), (p[1] - (EYE_Y - 0.0074)) / 0.0148],
    });
    const edge = (pick, dy, pad, from = 0, to = 1) => Array.from({ length: 17 }, (_, i) => {
      const t = from + (i / 16) * (to - from), c = clamp(t, 0, 1);
      const x = s * (EYE_X - EYE_HW + t * EYE_HW * 2);
      const y = eyeEdge(c)[pick] + dy + (t > 1 ? (t - 1) * 0.012 : 0);
      return [x, y, faceZ(x, y, pad)];
    });
    // 속눈썹 선, 눈꺼풀 두께
    b.tube("lash", edge(0, 0.0004, 0.0032, 0, 1.09 + (lash - 1) * 0.16), (t) => (0.0004 + Math.sin(Math.PI * Math.min(1, t * 0.92)) * 0.0011) * lash,
      { seg: 6, w: head, up: [0, 1, 0] });
    b.tube("skin", edge(0, 0.0024, 0.0018), (t) => 0.0004 + Math.sin(Math.PI * t) * 0.0012,
      { seg: 8, w: head, up: [0, 1, 0], uv: planarUV });
    b.tube("skin", edge(1, -0.0007, 0.0012), (t) => 0.0003 + Math.sin(Math.PI * t) * 0.0007,
      { seg: 6, w: head, up: [0, 1, 0], uv: planarUV, color: () => 0.92 });
    // 감은 눈(깜빡임)
    const shut = [0, 0.34, 0.67, 1].map((v) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, [hi, lo] = eyeEdge(t), x = s * (EYE_X - EYE_HW * 1.06 + t * EYE_HW * 2.12), y = mix(lo - 0.0008, hi + 0.0016, v);
      return [x, y, faceZ(x, y, 0.0038 + Math.sin(Math.PI * t) * 0.0012)];
    }));
    lid.grid("skin", shut, { w: head, ref: [s * EYE_X, EYE_Y, 0], uv: planarUV });
    lid.tube("lash", edge(1, -0.0004, 0.0042), (t) => 0.0004 + Math.sin(Math.PI * t) * 0.0009, { seg: 6, w: head, up: [0, 1, 0] });
    // 귀: 테두리 + 오목한 안쪽
    const rim = spline([[0.077, 1.704, 0.006], [0.086, 1.714, 0.008], [0.09, 1.736, 0.0], [0.092, 1.744, -0.016],
      [0.088, 1.732, -0.026], [0.084, 1.71, -0.021], [0.079, 1.694, -0.008], [0.077, 1.697, 0.002]], 5)
      .map(([x, y, z]) => [s * x, y, z]);
    b.tube("skin", rim, () => 0.0042, { seg: 8, w: head, uv: () => [0.04, 0.45], color: () => 0.97 });
    b.ellipsoid("skin", [s * 0.079, 1.718, -0.008], [0.006, 0.022, 0.015], { w: head, uv: () => [0.04, 0.45], color: () => 0.82 });
  }
}
