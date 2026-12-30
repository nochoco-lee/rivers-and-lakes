// hero-abbot.js — 소림사 방장 스님 히어로 모델(assets/models/hero_abbot.gltf) 전용 런타임.
// 다른 NPC의 저사양 LOD 모델·person-merge 와 완전히 분리되어 있고,
// 이 모듈 하나만으로 절차 PBR 재질(CanvasTexture)·glTF 로더·미세 호흡 애니메이션을 담당한다.
// 텍스처/재질/지오메트리는 최초 1회 만들어 모든 인스턴스(거점 재입장 포함)가 공유한다.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- 얼굴 UV 좌표계 (tools/models/hero-abbot.mjs HEAD_PROF 와 동일) ----------
const FACE_Y0 = -0.148, FACE_Y1 = 0.1205;
const FACE_WX = 1.21;   // 모델의 두개골 가로 확장 계수(HEAD_WX)와 반드시 같게 유지
const FACE_PROF = [
  [-0.148, 0.026], [-0.132, 0.042], [-0.112, 0.055], [-0.090, 0.064], [-0.066, 0.0715],
  [-0.040, 0.0762], [-0.012, 0.0788], [0.014, 0.0800], [0.042, 0.0788], [0.068, 0.0762],
  [0.088, 0.0698], [0.102, 0.0578], [0.113, 0.0372], [0.1205, 0.0120],
];
function rxAt(yl) {
  if (yl <= FACE_PROF[0][0]) return FACE_PROF[0][1];
  for (let i = 1; i < FACE_PROF.length; i++) {
    if (yl <= FACE_PROF[i][0]) {
      const a = FACE_PROF[i - 1], b = FACE_PROF[i], t = (yl - a[0]) / (b[0] - a[0]);
      return mix(a[1], b[1], t);
    }
  }
  return FACE_PROF[FACE_PROF.length - 1][1];
}
function faceUV(x, yl) {
  const rx = rxAt(yl) * FACE_WX;
  const st = Math.pow(Math.min(1, Math.abs(x) / rx), 1 / 0.98);
  const th = Math.sign(x) * Math.asin(st);
  return [0.5 + th / TAU, (yl - FACE_Y0) / (FACE_Y1 - FACE_Y0)];
}

function canvasOf(w, h) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; return cv;
}
function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ============================================================
//  텍스처 페인터
// ============================================================
function makeFaceCanvas() {
  const S = 1024;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  const P = (x, yl) => { const [u, v] = faceUV(x, yl); return [u * S, (1 - v) * S]; };
  // 1) 살색 바탕 + 세로 명암 (대웅보전 햇빛 아래에서도 창백하지 않게 한 단계 깊고 따뜻한 살색)
  ctx.fillStyle = "#c7895f"; ctx.fillRect(0, 0, S, S);
  let g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0.00, "#cd9065");
  g.addColorStop(0.34, "#d2976b");
  g.addColorStop(0.60, "#bf8158");
  g.addColorStop(0.84, "#ab734c");
  g.addColorStop(1.00, "#96633f");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 옆·뒤통수는 살짝 가라앉은 살색 (얼굴이 주인공)
  g = ctx.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0.00, "rgba(104,68,48,0.50)");
  g.addColorStop(0.24, "rgba(104,68,48,0.22)");
  g.addColorStop(0.32, "rgba(104,68,48,0)");
  g.addColorStop(0.68, "rgba(104,68,48,0)");
  g.addColorStop(0.76, "rgba(104,68,48,0.22)");
  g.addColorStop(1.00, "rgba(104,68,48,0.50)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 정수리 쪽 미세한 밝음
  g = ctx.createLinearGradient(0, 0, 0, S * 0.3);
  g.addColorStop(0, "rgba(255,220,190,0.12)");
  g.addColorStop(1, "rgba(255,220,190,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S * 0.3);

  const rnd = mulberry(20261229);
  // 2) 피부 결 얼룩
  for (let i = 0; i < 520; i++) {
    const px = rnd() * S, py = rnd() * S, r = 8 + rnd() * 44;
    const light = rnd() > 0.5;
    const gr = ctx.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, light ? "rgba(255,236,216,0.055)" : "rgba(150,95,70,0.055)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr; ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  const soft = (x, yl, rx, ry, rgb, alpha) => {
    const [px, py] = P(x, yl);
    const rxPx = Math.max(0.6, Math.abs(P(x + rx, yl)[0] - px));
    const ryPx = Math.max(0.6, Math.abs(P(x, yl + ry)[1] - py));
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rxPx / 100, ryPx / 100);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
    gr.addColorStop(0, `rgba(${rgb},${alpha})`);
    gr.addColorStop(0.55, `rgba(${rgb},${alpha * 0.62})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(0, 0, 100, 0, TAU); ctx.fill();
    ctx.restore();
  };
  const stroke = (pts, width, rgb, alpha) => {
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const [w, a] of [[width * 2.8, alpha * 0.32], [width, alpha]]) {
      ctx.strokeStyle = `rgba(${rgb},${a})`; ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach(([x, yl], i) => { const [px, py] = P(x, yl); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.stroke();
    }
    ctx.restore();
  };

  // 이마·광대·콧등 하이라이트
  soft(0, 0.074, 0.034, 0.020, "255,224,198", 0.11);
  soft(0, 0.014, 0.0055, 0.024, "255,226,200", 0.13);
  soft(0, -0.019, 0.010, 0.009, "255,214,188", 0.15);
  soft(0, -0.019, 0.013, 0.011, "206,112,92", 0.16);

  for (const s of [-1, 1]) {
    soft(s * 0.050, -0.022, 0.024, 0.017, "214,116,96", 0.36);   // 볼 홍조
    soft(s * 0.045, -0.010, 0.015, 0.010, "255,220,196", 0.16);   // 광대 하이라이트
    soft(s * 0.0315, 0.016, 0.026, 0.0145, "116,72,54", 0.42);    // 안와 그늘
    soft(s * 0.0315, 0.0315, 0.021, 0.0055, "104,62,46", 0.32);   // 윗눈꺼풀 주름
    soft(s * 0.033, -0.003, 0.020, 0.005, "142,92,70", 0.28);    // 눈 밑
    soft(s * 0.068, 0.042, 0.013, 0.022, "132,88,66", 0.24);     // 관자
    soft(s * 0.0205, -0.0265, 0.0068, 0.008, "128,82,62", 0.36);  // 콧방울 옆
    soft(s * 0.0090, -0.0315, 0.0046, 0.0030, "52,28,22", 0.62);  // 콧구멍
    soft(s * 0.062, -0.006, 0.0055, 0.0045, "134,88,64", 0.34);  // 노인성 기미
    soft(s * 0.042, 0.056, 0.0045, 0.0040, "134,88,64", 0.28);
    // 팔자 주름
    const nl = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; nl.push([s * (0.0195 + 0.0225 * t), -0.0305 - 0.043 * t]); }
    stroke(nl, 2.4, "124,74,54", 0.50);
    stroke(nl.map(([x, y]) => [x + s * 0.0035, y]), 3.0, "255,220,194", 0.16);
    // 눈가 잔주름
    stroke([[s * 0.054, 0.015], [s * 0.066, 0.023]], 1.6, "118,72,50", 0.42);
    stroke([[s * 0.055, 0.012], [s * 0.070, 0.013]], 1.6, "118,72,50", 0.42);
    stroke([[s * 0.054, 0.009], [s * 0.066, 0.002]], 1.6, "118,72,50", 0.38);
    // 입꼬리 선
    stroke([[s * 0.0278, -0.0565], [s * 0.0315, -0.064], [s * 0.0305, -0.073]], 1.8, "118,70,52", 0.40);
    // 미간 주름
    stroke([[s * 0.0055, 0.036], [s * 0.0068, 0.046]], 1.8, "122,76,56", 0.34);
  }
  // 이마 주름 2줄
  for (const yl0 of [0.080, 0.094]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) { const x = mix(-0.046, 0.046, i / 16); pts.push([x, yl0 + 0.0016 * Math.sin(x * 95 + yl0 * 300)]); }
    stroke(pts, 2.6, "136,86,64", 0.38);
    stroke(pts.map(([x, y]) => [x, y - 0.0035]), 3.2, "255,222,196", 0.12);
  }
  // 인중·아래입술·턱 그늘
  soft(0, -0.041, 0.0034, 0.006, "124,78,58", 0.34);
  soft(0, -0.0855, 0.016, 0.0045, "118,74,54", 0.36);
  soft(0, -0.103, 0.004, 0.006, "122,78,58", 0.26);
  soft(0, -0.127, 0.030, 0.016, "96,62,46", 0.36);
  // 턱수염 자랄 자리 옅은 그림자
  soft(0, -0.118, 0.040, 0.022, "128,88,70", 0.22);

  // 입술 (미소 짓는 입선 + 위/아래 입술)
  const mouth = [], lipU = [], lipL = [];
  for (let i = 0; i <= 32; i++) {
    const x = -0.034 + 0.068 * (i / 32);
    const ax = Math.abs(x);
    const yLine = -0.0640 + 0.0072 * Math.pow(Math.min(1.25, ax / 0.026), 2);
    const edgeU = Math.pow(Math.max(0, 1 - Math.pow(ax / 0.0315, 2)), 0.55);
    const tu = 0.0072 * edgeU * (1 - 0.24 * Math.exp(-(x * x) / (2 * 0.0042 * 0.0042)));
    const tl = 0.0092 * Math.pow(Math.max(0, 1 - Math.pow(ax / 0.0275, 2)), 0.6);
    mouth.push([x, yLine]); lipU.push([x, yLine + tu]); lipL.push([x, yLine - tl]);
  }
  const fillPoly = (pts, fill, blur) => {
    ctx.save();
    if (blur) ctx.filter = `blur(${blur}px)`;
    ctx.beginPath();
    pts.forEach(([x, yl], i) => { const [px, py] = P(x, yl); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    ctx.restore();
  };
  // 위 입술
  fillPoly([...lipU, ...mouth.slice().reverse()], "#8c5049", 1.4);
  // 아래 입술
  fillPoly([...mouth, ...lipL.slice().reverse()], "#9c5851", 1.4);
  soft(0, -0.0725, 0.011, 0.0038, "212,148,128", 0.22);     // 아랫입술 윤기
  soft(0, -0.0565, 0.008, 0.0022, "198,134,116", 0.16);     // 윗입술 립글로스
  stroke(mouth, 2.4, "68,34,30", 0.82);                     // 입술 사이 선
  stroke(lipU.map(([x, y]) => [x, y + 0.0008]), 1.4, "104,56,48", 0.42);

  // 계패 6점 (정수리 앞쪽) — 지오메트리 상흔 위치(0.0965 / 0.1075)와 일치
  for (const yl of [0.0965, 0.1075]) {
    for (const th of [-0.46, 0, 0.46]) {
      const px = (0.5 + th / TAU) * S, py = (1 - (yl - FACE_Y0) / (FACE_Y1 - FACE_Y0)) * S;
      let gr = ctx.createRadialGradient(px, py, 0, px, py, 11);
      gr.addColorStop(0, "rgba(236,190,162,0.95)");
      gr.addColorStop(0.55, "rgba(220,164,134,0.75)");
      gr.addColorStop(0.8, "rgba(150,94,74,0.5)");
      gr.addColorStop(1, "rgba(150,94,74,0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(px, py, 11, 0, TAU); ctx.fill();
    }
  }
  return cv;
}

function makeFaceRoughCanvas() {
  const S = 512;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  ctx.fillStyle = "rgb(186,186,186)"; ctx.fillRect(0, 0, S, S); // 0.73 기본 (햇빛 아래 번들거림 방지)
  const P = (x, yl) => { const [u, v] = faceUV(x, yl); return [u * S, (1 - v) * S]; };
  const soft = (x, yl, rx, ry, gray, alpha) => {
    const [px, py] = P(x, yl);
    const rxPx = Math.max(0.5, Math.abs(P(x + rx, yl)[0] - px));
    const ryPx = Math.max(0.5, Math.abs(P(x, yl + ry)[1] - py));
    ctx.save(); ctx.translate(px, py); ctx.scale(rxPx / 100, ryPx / 100);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
    gr.addColorStop(0, `rgba(${gray},${alpha})`); gr.addColorStop(1, `rgba(${gray},0)`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 100, 0, TAU); ctx.fill(); ctx.restore();
  };
  soft(0, 0.074, 0.036, 0.022, "96,96,96", 0.75);    // 이마 (약간 윤)
  soft(0, 0.012, 0.007, 0.030, "80,80,80", 0.8);     // 콧등
  soft(0, -0.019, 0.012, 0.011, "74,74,74", 0.85);   // 코끝
  for (const s of [-1, 1]) {
    soft(s * 0.048, -0.014, 0.016, 0.010, "112,112,112", 0.6); // 광대
    soft(s * 0.0315, 0.017, 0.024, 0.014, "216,216,216", 0.6); // 눈가 (건조/매트)
    soft(s * 0.050, -0.070, 0.020, 0.022, "206,206,206", 0.5); // 볼 아래
  }
  soft(0, -0.0725, 0.012, 0.004, "92,92,92", 0.7);   // 아랫입술
  return cv;
}

function makeSkinMottleCanvas() {
  const S = 256;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  ctx.fillStyle = "#eadfd2"; ctx.fillRect(0, 0, S, S);
  const rnd = mulberry(99);
  for (let i = 0; i < 90; i++) {
    const px = rnd() * S, py = rnd() * S, r = 6 + rnd() * 22;
    const light = rnd() > 0.45;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const gr = ctx.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, r);
      gr.addColorStop(0, light ? "rgba(255,255,255,0.22)" : "rgba(190,150,120,0.16)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr; ctx.fillRect(px + dx - r, py + dy - r, r * 2, r * 2);
    }
  }
  return cv;
}

function makeWeaveCanvases() {
  // 고운 리넨 평직: 실 28올, 저대비(원단 결이 부드럽게 잔물결처럼만)
  const S = 256, N = 28, T = S / N;
  const col = canvasOf(S, S), cc = col.getContext("2d");
  const bump = canvasOf(S, S), bc = bump.getContext("2d");
  cc.fillStyle = "#c9c4ba"; cc.fillRect(0, 0, S, S);
  bc.fillStyle = "#6a6a6a"; bc.fillRect(0, 0, S, S);
  const rnd = mulberry(7);
  const tone = Array.from({ length: N * 2 }, () => 0.94 + rnd() * 0.10);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * T, y = j * T;
    const horiz = (i + j) % 2 === 0;
    const k = tone[(horiz ? j : i) % tone.length];
    const v = (a) => Math.round(clamp(a * k, 0, 255));
    if (horiz) {
      let g = cc.createLinearGradient(x, y, x, y + T);
      g.addColorStop(0.0, `rgb(${v(196)},${v(191)},${v(181)})`);
      g.addColorStop(0.5, `rgb(${v(238)},${v(233)},${v(222)})`);
      g.addColorStop(1.0, `rgb(${v(196)},${v(191)},${v(181)})`);
      cc.fillStyle = g; cc.fillRect(x, y, T, T);
      g = bc.createLinearGradient(x, y, x, y + T);
      g.addColorStop(0, "#6e6e6e"); g.addColorStop(0.5, "#9a9a9a"); g.addColorStop(1, "#6e6e6e");
      bc.fillStyle = g; bc.fillRect(x, y, T, T);
    } else {
      let g = cc.createLinearGradient(x, y, x + T, y);
      g.addColorStop(0.0, `rgb(${v(188)},${v(183)},${v(173)})`);
      g.addColorStop(0.5, `rgb(${v(232)},${v(227)},${v(216)})`);
      g.addColorStop(1.0, `rgb(${v(188)},${v(183)},${v(173)})`);
      cc.fillStyle = g; cc.fillRect(x, y, T, T);
      g = bc.createLinearGradient(x, y, x + T, y);
      g.addColorStop(0, "#6e6e6e"); g.addColorStop(0.5, "#929292"); g.addColorStop(1, "#6e6e6e");
      bc.fillStyle = g; bc.fillRect(x, y, T, T);
    }
  }
  for (let i = 0; i < 600; i++) {
    cc.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(40,35,28,0.05)";
    cc.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1);
  }
  return { col, bump };
}

function makeSilkBrocadeCanvas() {
  const S = 256;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  const bump = canvasOf(S, S), bc = bump.getContext("2d");
  // 바탕: 진홍 실크 (대각 광택)
  let g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, "#a52a22"); g.addColorStop(0.45, "#8f1c18"); g.addColorStop(0.7, "#a2281f"); g.addColorStop(1, "#871a16");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  bc.fillStyle = "#585858"; bc.fillRect(0, 0, S, S);
  const rnd = mulberry(31);
  // 능직 결
  for (let i = -S; i < S; i += 4) {
    ctx.strokeStyle = `rgba(${i % 8 === 0 ? "255,214,180" : "60,10,8"},0.05)`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + S, S); ctx.stroke();
  }
  for (let y = 0; y < S; y += 3) {
    bc.strokeStyle = "rgba(255,255,255,0.06)"; bc.beginPath(); bc.moveTo(0, y); bc.lineTo(S, y); bc.stroke();
  }
  const gold = (draw, hi = "#e2b962", lo = "#a6792f") => {
    for (const [w, color] of [[7, lo], [4.5, hi]]) {
      ctx.save(); draw(ctx, color, w); ctx.restore();
    }
    bc.save(); draw(bc, "#e8e8e8", 5); bc.restore();
  };
  // 전답 테두리 금실 (가장자리 이중선)
  gold((c, col, w) => {
    c.strokeStyle = col; c.lineWidth = w; c.strokeRect(10, 10, S - 20, S - 20);
    c.lineWidth = Math.max(1.4, w * 0.32); c.strokeRect(19, 19, S - 38, S - 38);
  });
  // 모서리 연꽃잎 점
  for (const [cx, cy] of [[34, 34], [S - 34, 34], [34, S - 34], [S - 34, S - 34]]) {
    gold((c, col) => { c.fillStyle = col; c.beginPath(); c.arc(cx, cy, 5.5, 0, TAU); c.fill(); });
  }
  // 가운데 연꽃 원문(medallion): 8잎
  const C = S / 2;
  gold((c, col) => {
    c.fillStyle = col;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      c.save(); c.translate(C + Math.cos(a) * 34, C + Math.sin(a) * 34); c.rotate(a);
      c.beginPath(); c.ellipse(0, 0, 25, 10.5, 0, 0, TAU); c.fill();
      c.restore();
    }
    c.beginPath(); c.arc(C, C, 17, 0, TAU); c.fill();
  });
  ctx.fillStyle = "#8f1c18"; ctx.beginPath(); ctx.arc(C, C, 9, 0, TAU); ctx.fill();
  gold((c, col) => { c.fillStyle = col; c.beginPath(); c.arc(C, C, 4.2, 0, TAU); c.fill(); });
  // 외곽 작은 다이아 점
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * TAU;
    const x = C + Math.cos(a) * 86, y = C + Math.sin(a) * 86;
    gold((c, col) => { c.fillStyle = col; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.ellipse(0, 0, 9, 4.5, 0, 0, TAU); c.fill(); c.restore(); });
  }
  // 미세 잡결
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "rgba(255,220,190,0.04)" : "rgba(30,5,4,0.06)";
    ctx.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  return { col: cv, bump };
}

function makeTrimCanvas() {
  // 금란 가사 테두리: 256×64 가로 반복 금박 연화 당초문
  const W = 256, H = 64;
  const cv = canvasOf(W, H), ctx = cv.getContext("2d");
  const bump = canvasOf(W, H), bc = bump.getContext("2d");
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#b98432"); g.addColorStop(0.45, "#dfb257"); g.addColorStop(0.6, "#caa044"); g.addColorStop(1, "#9c7029");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  bc.fillStyle = "#909090"; bc.fillRect(0, 0, W, H);
  // 양끝 가장자리 실선
  for (const y of [6, H - 6]) {
    ctx.fillStyle = "#8e6224"; ctx.fillRect(0, y - 2, W, 4);
    ctx.fillStyle = "#f2d487"; ctx.fillRect(0, y - 4, W, 1.5);
    bc.fillStyle = "#d8d8d8"; bc.fillRect(0, y - 3, W, 6);
  }
  for (let k = 0; k < 4; k++) {
    const cx = 32 + k * 64, cy = H / 2;
    ctx.save(); bc.save();
    for (const c of [ctx, bc]) {
      c.translate(cx, cy);
      // 연꽃 8잎 문양 (짙은 홈 + 밝은 볼록)
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * TAU;
        c.save(); c.rotate(a);
        c.beginPath(); c.ellipse(11, 0, 10, 4.2, 0, 0, TAU);
        c.fillStyle = c === ctx ? "#8a5e22" : "#505050"; c.fill();
        c.beginPath(); c.ellipse(10, 0, 7.6, 2.8, 0, 0, TAU);
        c.fillStyle = c === ctx ? "#f3d585" : "#f0f0f0"; c.fill();
        c.restore();
      }
      c.beginPath(); c.arc(0, 0, 5.5, 0, TAU);
      c.fillStyle = c === ctx ? "#8a5e22" : "#505050"; c.fill();
      c.beginPath(); c.arc(0, 0, 3.2, 0, TAU);
      c.fillStyle = c === ctx ? "#f6dc93" : "#ffffff"; c.fill();
    }
    ctx.restore(); bc.restore();
  }
  return { col: cv, bump };
}

function makeHairCanvas() {
  const S = 128;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  ctx.fillStyle = "#dcd5c6"; ctx.fillRect(0, 0, S, S);
  const rnd = mulberry(5);
  for (let i = 0; i < 110; i++) {
    const x = rnd() * S, w = 0.8 + rnd() * 2.0;
    ctx.strokeStyle = rnd() > 0.45 ? `rgba(120,110,94,${0.22 + rnd() * 0.30})` : `rgba(255,252,244,${0.25 + rnd() * 0.35})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    const amp = 1 + rnd() * 2, ph = rnd() * 6;
    for (let y = 0; y <= S; y += 8) {
      const xx = x + Math.sin(y * 0.09 + ph) * amp;
      y === 0 ? ctx.moveTo(xx, y) : ctx.lineTo(xx, y);
    }
    ctx.stroke();
  }
  return cv;
}

function makeWoodCanvas() {
  const W = 128, H = 256;
  const cv = canvasOf(W, H), ctx = cv.getContext("2d");
  ctx.fillStyle = "#eee4d8"; ctx.fillRect(0, 0, W, H);
  const rnd = mulberry(17);
  for (let i = 0; i < 46; i++) {
    const x = rnd() * W, w = 1 + rnd() * 3.5;
    ctx.strokeStyle = rnd() > 0.4 ? `rgba(120,86,58,${0.10 + rnd() * 0.22})` : `rgba(255,246,232,0.22)`;
    ctx.lineWidth = w;
    ctx.beginPath();
    const ph = rnd() * 6, amp = 1.5 + rnd() * 3.5;
    for (let y = 0; y <= H; y += 8) {
      const xx = x + Math.sin(y * 0.035 + ph) * amp;
      y === 0 ? ctx.moveTo(xx, y) : ctx.lineTo(xx, y);
    }
    ctx.stroke();
  }
  return cv;
}

function makeThreadCanvas() {
  const S = 64;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  ctx.fillStyle = "#f0ece8"; ctx.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 2) {
    ctx.fillStyle = (x % 4 === 0) ? "rgba(255,255,255,0.28)" : "rgba(90,70,60,0.16)";
    ctx.fillRect(x, 0, 1, S);
  }
  return cv;
}

function makeIrisCanvas() {
  const S = 128;
  const cv = canvasOf(S, S), ctx = cv.getContext("2d");
  ctx.fillStyle = "#0a0605"; ctx.fillRect(0, 0, S, S);
  const C = S / 2;
  let g = ctx.createRadialGradient(C, C, 0, C, C, S * 0.5);
  g.addColorStop(0.00, "#050302");
  g.addColorStop(0.24, "#070403");
  g.addColorStop(0.30, "#6b4a30");
  g.addColorStop(0.58, "#5a3a22");
  g.addColorStop(0.84, "#3a2616");
  g.addColorStop(0.95, "#140b07");
  g.addColorStop(1.00, "#0a0605");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(C, C, S * 0.5, 0, TAU); ctx.fill();
  const rnd = mulberry(3);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * TAU, r0 = S * 0.15, r1 = S * (0.32 + rnd() * 0.15);
    ctx.strokeStyle = rnd() > 0.5 ? `rgba(168,120,72,${0.16 + rnd() * 0.22})` : `rgba(18,10,6,${0.20 + rnd() * 0.26})`;
    ctx.lineWidth = 1 + rnd() * 1.6;
    ctx.beginPath(); ctx.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0); ctx.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1); ctx.stroke();
  }
  return cv;
}

// ============================================================
//  공유 텍스처·재질 (최초 1회)
// ============================================================
let _res = null;
function resources() {
  if (_res) return _res;
  const T = (cv, srgb, wrap = true) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    if (wrap) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const faceMap = T(makeFaceCanvas(), true, false);
  const faceRough = T(makeFaceRoughCanvas(), false, false);
  const skinMap = T(makeSkinMottleCanvas(), true);
  const weave = makeWeaveCanvases();
  const linenMap = T(weave.col, true), linenBump = T(weave.bump, false);
  const brocade = makeSilkBrocadeCanvas();
  const silkMap = T(brocade.col, true), silkBump = T(brocade.bump, false);
  const trimT = makeTrimCanvas();
  const trimMap = T(trimT.col, true), trimBump = T(trimT.bump, false);
  const hairMap = T(makeHairCanvas(), true);
  const woodMap = T(makeWoodCanvas(), true);
  const threadMap = T(makeThreadCanvas(), true);
  const irisMap = T(makeIrisCanvas(), true, false);

  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); m.userData.sharedMat = true; return m; };
  const mats = {
    face: std({ map: faceMap, roughnessMap: faceRough, roughness: 1.0, metalness: 0.0, vertexColors: true }),
    skin: std({ map: skinMap, roughness: 0.64, metalness: 0.0, vertexColors: true }),
    eye_white: std({ color: 0xffffff, roughness: 0.14, metalness: 0.0, vertexColors: true }),
    iris: std({ map: irisMap, roughness: 0.06, metalness: 0.0, emissive: 0x0a0503, emissiveIntensity: 0.3 }),
    glint: new THREE.MeshBasicMaterial({ color: 0xfff2dc, toneMapped: false }),
    lash: std({ color: 0x241610, roughness: 0.7, metalness: 0 }),
    hair_white: std({ map: hairMap, roughness: 0.80, metalness: 0.0, vertexColors: true }),
    linen: std({ map: linenMap, bumpMap: linenBump, bumpScale: 0.008, roughness: 0.89, metalness: 0.0, vertexColors: true }),
    silk: std({ map: silkMap, bumpMap: silkBump, bumpScale: 0.016, roughness: 0.44, metalness: 0.10, vertexColors: true }),
    trim: std({ map: trimMap, bumpMap: trimBump, bumpScale: 0.018, roughness: 0.40, metalness: 0.55, vertexColors: true }),
    gold: std({ color: 0xffffff, roughness: 0.30, metalness: 0.85, vertexColors: true }),
    bronze: std({ color: 0xffffff, roughness: 0.40, metalness: 0.82, vertexColors: true }),
    wood: std({ map: woodMap, roughness: 0.55, metalness: 0.0, vertexColors: true }),
    bead: std({ map: woodMap, roughness: 0.33, metalness: 0.0, vertexColors: true }),
    tassel: std({ map: threadMap, roughness: 0.55, metalness: 0.0, vertexColors: true }),
  };
  mats.glint.userData.sharedMat = true;
  mats.glint.userData.noShadow = true;
  _res = { mats, tex: { faceMap, faceRough, skinMap, linenMap, silkMap, trimMap, hairMap, woodMap, irisMap } };
  return _res;
}

/** 절차 PBR 재질표(방장 스님 스키닝 리그 등 외부 변형에서도 재사용) */
export function heroAbbotMaterials() {
  return resources().mats;
}

// ============================================================
//  glTF 로더 (텍스트 .gltf + base64 버퍼, UV·정점색 지원)
// ============================================================
function parseGltfBuffer(buffer) {
  const gltf = JSON.parse(new TextDecoder().decode(buffer));
  const uri = gltf.buffers[0].uri;
  const raw = atob(uri.slice(uri.indexOf(",") + 1));
  const bin = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(bin);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { gltf, bin };
}
function readAccessor(gltf, bin, index) {
  const acc = gltf.accessors[index], view = gltf.bufferViews[acc.bufferView];
  const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const off = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count * ncomp;
  const ct = acc.componentType;
  let arr;
  if (ct === 5126) arr = new Float32Array(bin, off, count).slice();
  else if (ct === 5123) arr = new Uint16Array(bin, off, count).slice();
  else if (ct === 5125) arr = new Uint32Array(bin, off, count).slice();
  else if (ct === 5121) { const src = new Uint8Array(bin, off, count); arr = acc.normalized ? Float32Array.from(src, (v) => v / 255) : src; }
  else if (ct === 5120) { const src = new Int8Array(bin, off, count); arr = acc.normalized ? Float32Array.from(src, (v) => Math.max(-1, v / 127)) : src; }
  return arr;
}
function buildTemplate(gltf, bin, mats) {
  const geometries = gltf.meshes.map((mesh) => mesh.primitives.map((prim) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(readAccessor(gltf, bin, prim.attributes.POSITION), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(readAccessor(gltf, bin, prim.attributes.NORMAL), 3));
    if (prim.attributes.COLOR_0 != null)
      geo.setAttribute("color", new THREE.BufferAttribute(readAccessor(gltf, bin, prim.attributes.COLOR_0), 3));
    if (prim.attributes.TEXCOORD_0 != null)
      geo.setAttribute("uv", new THREE.BufferAttribute(readAccessor(gltf, bin, prim.attributes.TEXCOORD_0), 2));
    geo.setIndex(new THREE.BufferAttribute(readAccessor(gltf, bin, prim.indices), 1));
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    const name = gltf.materials[prim.material] && gltf.materials[prim.material].name;
    const mat = mats[name] || mats.linen;
    return { geo, mat };
  }));
  let tris = 0;
  for (const list of geometries) for (const { geo } of list) tris += geo.index.count / 3;
  const buildNode = (index) => {
    const def = gltf.nodes[index];
    const obj = new THREE.Group();
    obj.name = def.name || "";
    if (def.translation) obj.position.fromArray(def.translation);
    if (def.mesh != null) for (const { geo, mat } of geometries[def.mesh]) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !(mat.userData && mat.userData.noShadow);
      mesh.receiveShadow = !(mat.userData && mat.userData.noShadow);
      mesh.userData.sharedAsset = true;
      obj.add(mesh);
    }
    for (const c of def.children || []) obj.add(buildNode(c));
    return obj;
  };
  const root = new THREE.Group();
  root.name = "hero_abbot_template";
  for (const n of gltf.scenes[gltf.scene || 0].nodes) root.add(buildNode(n));
  root.userData.tris = tris;
  return root;
}

let _templatePromise = null;
export function loadHeroAbbotTemplate() {
  if (_templatePromise) return _templatePromise;
  _templatePromise = (async () => {
    try {
      const manifestUrl = new URL("assets/manifest.json", document.baseURI);
      const res = await fetch(manifestUrl, { cache: "no-cache" }); // 에셋 버전 변경을 즉시 반영
      if (!res.ok) throw new Error("manifest " + res.status);
      const manifest = await res.json();
      const entry = manifest.assets && manifest.assets.hero_abbot;
      if (!entry) throw new Error("hero_abbot not in manifest");
      const url = new URL(entry.path, manifestUrl);
      if (entry.version) url.searchParams.set("v", entry.version);
      const gres = await fetch(url);
      if (!gres.ok) throw new Error("hero_abbot.gltf " + gres.status);
      const { gltf, bin } = parseGltfBuffer(await gres.arrayBuffer());
      const { mats } = resources();
      const tpl = buildTemplate(gltf, bin, mats);
      return tpl;
    } catch (e) {
      console.info("[hero-abbot] load failed:", e);
      _templatePromise = null; // 다음 거점 입장 때 재시도
      return null;
    }
  })();
  return _templatePromise;
}

// ============================================================
//  인스턴스 + 미세 애니메이션
// ============================================================
const _tmp = { x: 0, z: 0 };

export function createHeroAbbot(parent, opts = {}) {
  // opts.group: 스키닝 리그 실패 폴백(rig.js createAbbotAvatar)이 이미 만든 그룹을 재사용한다
  const g = opts.group || new THREE.Group();
  if (!g.parent && parent) parent.add(g);
  g.name = "hero_abbot";
  g.userData.person = true;
  const person = {
    group: g, style: "monk", isHero: true, hero: true,
    armL: new THREE.Object3D(), armR: new THREE.Object3D(), // sim.js가 공격 시 rotation만 건드림 — 무해
    legL: null, legR: null, foreL: null, foreR: null, shinL: null, shinR: null,
    upper: null, skirtF: null, skirtB: null, skirt: null, root: null, staffHeld: true,
    anim: { phase: 0, speed: 0, prevX: null, prevZ: null, blend: 0 },
  };
  const st = { t: 0, ready: false, nodes: null, root: null, baseY: {} };
  person.heroState = st;
  const apply = (tpl) => {
    const root = tpl.clone(true);
    root.traverse((o) => { if (o.isMesh) o.userData.sharedAsset = true; });
    g.add(root);
    st.root = root; st.ready = true;
    const get = (n) => root.getObjectByName(n);
    const upper = get("upper");
    st.nodes = {
      upper, head: get("head"), beard: get("beard"), arm_l: get("arm_l"), arm_r: get("arm_r"),
      tassel_l: get("tassel_l"), tassel_r: get("tassel_r"), mala_tassel: get("mala_tassel"),
      rings: [0, 1, 2, 3, 4, 5].map((k) => get("ring_" + k)).filter(Boolean),
    };
    if (upper) st.baseY.upper = upper.position.y;
    person.root = root;
    if (opts.onReady) opts.onReady(root, person);
  };
  person.heroReady = loadHeroAbbotTemplate().then((tpl) => {
    if (!tpl) {
      if (opts.onFail) opts.onFail(person, g);
      return false;
    }
    if (g.parent) apply(tpl);
    return true;
  });
  person.heroAnimate = (dt, o = {}) => animateHero(person, st, dt, o);
  return person;
}

function animateHero(person, st, dt, o) {
  dt = Math.min(Math.max(dt || 0, 0), 0.1);
  st.t += dt;
  const t = st.t;
  // 이동 속도(간이) — 방장은 거의 서 있지만, 배회할 때 아주 약한 걸음 흔들림을 준다
  const a = person.anim, g = person.group;
  if (a.prevX != null && dt > 0) {
    const d = Math.hypot(g.position.x - a.prevX, g.position.z - a.prevZ);
    a.speed += ((d > 4 ? 0 : d / dt) - a.speed) * Math.min(1, dt * 6);
  }
  a.prevX = g.position.x; a.prevZ = g.position.z;
  const walk = clamp((a.speed - 0.15) / 0.8, 0, 1);
  if (!st.ready) return;
  const n = st.nodes;
  // 깊은 호흡: 허리 피벗 상체가 아주 조금 부풀고 오른다
  const br = Math.sin(t * 1.02) * 0.55 + Math.sin(t * 0.47 + 1.3) * 0.25 + Math.sin(t * 2.1 + 0.4) * 0.06;
  if (n.upper) {
    n.upper.scale.set(1 + 0.005 * br, 1 + 0.0065 * br, 1 + 0.006 * br);
    n.upper.position.y = st.baseY.upper + 0.0032 * br + Math.abs(Math.sin(t * 4.6)) * 0.012 * walk;
    n.upper.rotation.z = Math.sin(t * 4.6) * 0.022 * walk;
    n.upper.rotation.y = Math.sin(t * 2.3) * 0.03 * walk;
  }
  if (n.head) {
    n.head.rotation.set(
      0.012 * Math.sin(t * 0.52 + 0.8) + 0.010 * br + (o.downed || o.dead ? 0.35 : 0),
      0.032 * Math.sin(t * 0.31) + 0.012 * Math.sin(t * 0.83 + 0.5),
      0.010 * Math.sin(t * 0.41 + 2.0));
  }
  if (n.beard) n.beard.rotation.x = 0.013 * Math.sin(t * 0.8 + 0.3) + 0.005 * br;
  if (n.tassel_l) { n.tassel_l.rotation.z = 0.050 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 2.2 + 0.4) * walk; n.tassel_l.rotation.x = 0.030 * Math.sin(t * 0.63 + 0.5); }
  if (n.tassel_r) { n.tassel_r.rotation.z = 0.055 * Math.sin(t * 0.83 + 0.7) + 0.022 * Math.sin(t * 2.0 + 1.1) * walk; n.tassel_r.rotation.x = 0.032 * Math.sin(t * 0.58 + 1.2); }
  if (n.mala_tassel) { n.mala_tassel.rotation.z = 0.060 * Math.sin(t * 0.72 + 0.2); n.mala_tassel.rotation.x = 0.038 * Math.sin(t * 0.5 + 0.9) + 0.02 * Math.sin(t * 2.4) * walk; }
  for (let k = 0; k < n.rings.length; k++) {
    const r = n.rings[k], ph = k * 1.37;
    r.rotation.z = 0.085 * Math.sin(t * 1.12 + ph) + 0.030 * Math.sin(t * 0.61 + ph * 0.7) + 0.05 * Math.sin(t * 3.1 + ph) * walk;
    r.rotation.x = 0.050 * Math.sin(t * 0.92 + ph * 1.3);
  }
  // 팔: 숨에 맞춰 아주 살짝 (왼손은 염주를 어루만지는 결)
  if (n.arm_l) n.arm_l.rotation.x = 0.012 * Math.sin(t * 0.66 + 0.4);
  if (n.arm_r) n.arm_r.rotation.z = -0.008 * Math.sin(t * 1.02 + 0.2);
}

export const HERO_ABBOT_TRIANGLES_HINT = 40000;
