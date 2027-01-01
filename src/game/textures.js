// textures.js — 절차 생성 캔버스 텍스처 (트랙 B1, 2026-12-27 자율 개선)
// 2026-12-27 극한 다듬기: 512px·고대비 명암으로 질감을 선명하게 하고
// 돌 포장(paving)·천막 천(cloth)·초가(thatch)를 추가했다. 패턴은 명암만
// 그려 재질 color가 곱해지므로 거점별 팔레트는 유지되고 질감만 또렷해진다.
// 결정적 시드 난수 + 경계 감아 그리기로 타일 이음매를 없앤다.

const SIZE = 512;
// 종류별 타일 한 장이 덮는 실제 크기(m). 반복 수는 상자 크기로 계산한다.
export const TEXTURE_TILE_METERS = {
  roof: 2.0, wall: 2.6, ground: 4.5, dirt: 4.0, stone: 2.8, wood: 1.6,
  paving: 3.2, cloth: 1.8, thatch: 2.2,
};

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const gray = (v, a = 1) => {
  const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return a >= 1 ? `rgb(${n},${n},${n})` : `rgba(${n},${n},${n},${a})`;
};

function speckle(g, rnd, count, rMin, rMax, vMin, vMax, alpha = 0.6) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE;
    const r = rMin + rnd() * (rMax - rMin);
    g.fillStyle = gray(vMin + rnd() * (vMax - vMin), alpha);
    for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
      g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
    }
  }
}
// 큰 얼룩: 여러 겹의 부드러운 원으로 명암 덩어리를 만든다 (바닥이 밋밋하지 않게)
function blotches(g, rnd, count, rMin, rMax, vMin, vMax) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE;
    const r = rMin + rnd() * (rMax - rMin);
    const v = vMin + rnd() * (vMax - vMin);
    for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
      const grad = g.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r);
      grad.addColorStop(0, gray(v, 0.5));
      grad.addColorStop(1, gray(v, 0));
      g.fillStyle = grad;
      g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
    }
  }
}

const PAINTERS = {
  // 기와: 단마다 겹친 그림자 + 골마다 볼록한 등과 깊은 골 그림자
  roof(g, rnd) {
    g.fillStyle = gray(0.88); g.fillRect(0, 0, SIZE, SIZE);
    const rows = 7, cols = 9, rh = SIZE / rows, cw = SIZE / cols;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = gray(0.8 + (r % 2) * 0.1);
      g.fillRect(0, r * rh, SIZE, rh);
      for (let c = 0; c < cols; c++) {
        const x = (c * cw + (r % 2) * cw / 2) % SIZE;
        // 기와 등: 가운데 밝고 양옆 어두운 원통 명암
        const grad = g.createLinearGradient(x, 0, x + cw, 0);
        grad.addColorStop(0, gray(0.42));
        grad.addColorStop(0.28, gray(0.78));
        grad.addColorStop(0.5, gray(1.0));
        grad.addColorStop(0.72, gray(0.8));
        grad.addColorStop(1, gray(0.4));
        g.fillStyle = grad;
        g.fillRect(x, r * rh, cw, rh);
        if (x + cw > SIZE) g.fillRect(x - SIZE, r * rh, cw, rh);
      }
      g.fillStyle = gray(0.3, 0.85); // 단 아래 깊은 그림자
      g.fillRect(0, (r + 1) * rh - 9, SIZE, 9);
      g.fillStyle = gray(1.0, 0.9); // 단 끝 하이라이트
      g.fillRect(0, (r + 1) * rh - 13, SIZE, 4);
    }
    speckle(g, rnd, 900, 1, 3.2, 0.55, 1.0, 0.5);
    speckle(g, rnd, 90, 3, 7, 0.6, 0.85, 0.35); // 이끼·먼지 얼룩
  },
  // 회벽: 얼룩·물자국·벽돌 줄눈·하단 그을음
  wall(g, rnd) {
    g.fillStyle = gray(0.96); g.fillRect(0, 0, SIZE, SIZE);
    blotches(g, rnd, 46, 30, 110, 0.78, 1.0);
    speckle(g, rnd, 1600, 0.8, 2.6, 0.72, 1.0, 0.55);
    const rows = 9, rh = SIZE / rows;
    g.fillStyle = gray(0.66, 0.75);
    for (let r = 0; r <= rows; r++) g.fillRect(0, r * rh - 1.5, SIZE, 3);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < 4; c++)
        g.fillRect((c * SIZE / 4 + (r % 2) * SIZE / 8) % SIZE, r * rh, 3, rh);
    // 세로 물자국
    for (let i = 0; i < 14; i++) {
      const x = rnd() * SIZE, len = 60 + rnd() * 220;
      const grad = g.createLinearGradient(0, 0, 0, len);
      grad.addColorStop(0, gray(0.62, 0.4)); grad.addColorStop(1, gray(0.62, 0));
      g.fillStyle = grad;
      g.save(); g.translate(x, rnd() * SIZE * 0.5); g.fillRect(-2.5, 0, 5, len); g.restore();
    }
  },
  // 지면: 큰 명암 덩어리 + 풀잎 획 + 낙엽·흙 알갱이
  ground(g, rnd) {
    g.fillStyle = gray(0.92); g.fillRect(0, 0, SIZE, SIZE);
    blotches(g, rnd, 60, 36, 130, 0.66, 1.0);
    speckle(g, rnd, 3200, 0.8, 2.8, 0.58, 1.0, 0.6);
    // 풀잎: 짧고 기울어진 획을 촘촘히 (밝은 것과 어두운 것)
    for (const [v, n] of [[0.62, 700], [1.0, 500]]) {
      g.strokeStyle = gray(v, 0.85); g.lineWidth = 2;
      for (let i = 0; i < n; i++) {
        const x = rnd() * SIZE, y = rnd() * SIZE, lean = (rnd() - 0.5) * 9;
        const len = 7 + rnd() * 9;
        for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.quadraticCurveTo(x + ox + lean * 0.4, y + oy - len * 0.6, x + ox + lean, y + oy - len);
          g.stroke();
        }
      }
    }
    // 낙엽·꽃 점
    speckle(g, rnd, 130, 2.4, 5, 0.7, 0.95, 0.75);
    speckle(g, rnd, 60, 1.4, 2.6, 1.0, 1.0, 0.9);
  },
  // 흙길: 다져진 흙 + 자갈 + 바퀴 자국 + 가장자리 풀 침범
  dirt(g, rnd) {
    g.fillStyle = gray(0.94); g.fillRect(0, 0, SIZE, SIZE);
    blotches(g, rnd, 50, 34, 120, 0.72, 1.0);
    speckle(g, rnd, 2600, 0.8, 3, 0.55, 1.0, 0.6);
    speckle(g, rnd, 340, 2.4, 5.5, 0.66, 0.98, 0.8); // 자갈 (밝은 면)
    speckle(g, rnd, 200, 2, 4, 0.45, 0.62, 0.7);     // 자갈 그림자
    for (const fx of [0.3, 0.7]) { // 바퀴 자국 두 줄
      g.fillStyle = gray(0.68, 0.6);
      g.fillRect(SIZE * fx - 13, 0, 26, SIZE);
      g.fillStyle = gray(0.55, 0.55);
      g.fillRect(SIZE * fx - 5, 0, 10, SIZE);
      g.fillStyle = gray(1.0, 0.5);
      g.fillRect(SIZE * fx + 12, 0, 4, SIZE);
    }
    // 길 가운데 풀 포기
    g.strokeStyle = gray(0.7, 0.8); g.lineWidth = 2;
    for (let i = 0; i < 260; i++) {
      const x = SIZE * (0.44 + rnd() * 0.12), y = rnd() * SIZE;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 8, y - 8 - rnd() * 7); g.stroke();
    }
  },
  // 돌 포장: 불규칙한 판석 + 깊은 줄눈 + 판석마다 명암·하이라이트
  paving(g, rnd) {
    g.fillStyle = gray(0.5); g.fillRect(0, 0, SIZE, SIZE); // 줄눈 흙
    const rows = 5, rh = SIZE / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 60;
      while (x < SIZE) {
        const w = 80 + rnd() * 90;
        const v = 0.8 + rnd() * 0.2;
        g.fillStyle = gray(v);
        g.fillRect(x + 4, r * rh + 4, w - 8, rh - 8);
        g.fillStyle = gray(Math.min(1, v + 0.14), 0.8); // 윗면 하이라이트
        g.fillRect(x + 4, r * rh + 4, w - 8, 6);
        g.fillStyle = gray(v - 0.28, 0.8); // 아래 그림자
        g.fillRect(x + 4, (r + 1) * rh - 10, w - 8, 6);
        x += w;
      }
    }
    speckle(g, rnd, 2200, 0.8, 2.6, 0.6, 1.0, 0.55);
    blotches(g, rnd, 26, 30, 90, 0.74, 0.98);
  },
  // 돌(성벽·테라스·다리): 큰 블록 + 베벨 명암 + 거친 표면
  stone(g, rnd) {
    g.fillStyle = gray(0.9); g.fillRect(0, 0, SIZE, SIZE);
    const rows = 4, rh = SIZE / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const x = (c * SIZE / 3 + (r % 2) * SIZE / 6) % SIZE;
        const v = 0.84 + rnd() * 0.16;
        g.fillStyle = gray(v);
        g.fillRect(x, r * rh, SIZE / 3, rh);
        if (x + SIZE / 3 > SIZE) g.fillRect(x - SIZE, r * rh, SIZE / 3, rh);
        g.fillStyle = gray(Math.min(1, v + 0.12), 0.85);
        g.fillRect(x, r * rh, SIZE / 3, 7);
        if (x + SIZE / 3 > SIZE) g.fillRect(x - SIZE, r * rh, SIZE / 3, 7);
      }
    }
    speckle(g, rnd, 2400, 0.8, 3, 0.6, 1.0, 0.6);
    blotches(g, rnd, 30, 28, 90, 0.72, 0.96);
    g.fillStyle = gray(0.42);
    for (let r = 0; r <= rows; r++) g.fillRect(0, r * rh - 3, SIZE, 6);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < 3; c++)
        g.fillRect((c * SIZE / 3 + (r % 2) * SIZE / 6) % SIZE - 3, r * rh, 6, rh);
  },
  // 나무 널: 판자 이음 + 결 + 옹이
  wood(g, rnd) {
    g.fillStyle = gray(0.92); g.fillRect(0, 0, SIZE, SIZE);
    const planks = 5, pw = SIZE / planks;
    for (let p = 0; p < planks; p++) {
      g.fillStyle = gray(0.84 + rnd() * 0.16);
      g.fillRect(p * pw, 0, pw, SIZE);
      g.fillStyle = gray(0.42);
      g.fillRect(p * pw - 2, 0, 5, SIZE);
      g.fillStyle = gray(1.0, 0.6);
      g.fillRect(p * pw + 3, 0, 3, SIZE);
      for (let i = 0; i < 16; i++) { // 결
        const x = p * pw + 6 + rnd() * (pw - 12);
        g.strokeStyle = gray(0.66 + rnd() * 0.2, 0.8); g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + (rnd() - 0.5) * 10, SIZE * 0.33,
          x + (rnd() - 0.5) * 10, SIZE * 0.66, x + (rnd() - 0.5) * 8, SIZE);
        g.stroke();
      }
      if (rnd() < 0.8) { // 옹이
        const x = p * pw + pw * (0.3 + rnd() * 0.4), y = rnd() * SIZE;
        for (let ring = 4; ring >= 1; ring--) {
          g.fillStyle = gray(0.55 + ring * 0.09, 0.85);
          g.beginPath(); g.ellipse(x, y, ring * 3.4, ring * 5, 0, 0, Math.PI * 2); g.fill();
        }
      }
    }
    speckle(g, rnd, 700, 0.8, 2.2, 0.66, 1.0, 0.5);
  },
  // 천막 천: 짜임 + 줄무늬 + 얼룩
  cloth(g, rnd) {
    g.fillStyle = gray(0.94); g.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 4; i++) { // 굵은 줄무늬 (천막 무늬)
      g.fillStyle = gray(0.72, 0.85);
      g.fillRect((i * SIZE) / 4, 0, SIZE / 9, SIZE);
      g.fillStyle = gray(1.0, 0.7);
      g.fillRect((i * SIZE) / 4 + SIZE / 9, 0, 4, SIZE);
    }
    g.fillStyle = gray(0.8, 0.35);
    for (let y = 0; y < SIZE; y += 5) g.fillRect(0, y, SIZE, 2); // 씨실
    g.fillStyle = gray(1.0, 0.3);
    for (let x = 0; x < SIZE; x += 5) g.fillRect(x, 0, 2, SIZE); // 날실
    blotches(g, rnd, 24, 30, 100, 0.78, 0.98);
  },
  // 초가: 볏짚 다발 결
  thatch(g, rnd) {
    g.fillStyle = gray(0.9); g.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * SIZE, y = rnd() * SIZE, len = 26 + rnd() * 44;
      g.strokeStyle = gray(0.58 + rnd() * 0.42, 0.85);
      g.lineWidth = 2.2;
      for (const oy of [-SIZE, 0, SIZE]) {
        g.beginPath(); g.moveTo(x, y + oy);
        g.lineTo(x + (rnd() - 0.5) * 7, y + oy + len); g.stroke();
      }
    }
    const rows = 5, rh = SIZE / rows;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = gray(0.5, 0.55);
      g.fillRect(0, (r + 1) * rh - 8, SIZE, 8);
    }
  },
};

const canvasCache = new Map();
const textureCache = new Map();

function paintProceduralCanvas(kind) {
  if (!PAINTERS[kind]) return null;
  if (typeof document === "undefined" || !document.createElement) return null;
  const cv = document.createElement("canvas");
  cv.width = SIZE; cv.height = SIZE;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  const seed = [...kind].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
  PAINTERS[kind](ctx, seededRandom(seed));
  return cv;
}

function canvasFor(kind) {
  if (!canvasCache.has(kind)) {
    const cv = paintProceduralCanvas(kind);
    if (!cv) return null;
    canvasCache.set(kind, cv);
  }
  return canvasCache.get(kind);
}

// ---------- 캔버스 텍스처 복구 (2026-12-31: 모바일 브라우저 홈 복귀 시 땅·돌길 까매짐 수정) ----------
// 안드로이드(삼성 인터넷 등)는 백그라운드로 내려가면 offscreen 2D <canvas> 의 픽셀 버퍼를 비운다.
// 그 상태로 CanvasTexture.needsUpdate = true 를 하면 비워진 검은 캔버스를 GPU에 덮어써
// 새로고침 전까지 바닥이 까맣게 남았다. 빈 캔버스는 반드시 "새 <canvas>"에 다시 그려서 복구한다.
/**
 * RGBA 샘플이 완전히 비었는지(evicted) 판정하는 순수 헬퍼 (THREE·DOM 불필요).
 * 픽셀 하나라도 alpha>0 이고 rgb 중 하나라도 0이 아니면 "살아 있는" 텍스처다.
 * - 전영역 0 / 투명 alpha 0 → true (빈 캔버스)
 * - 어두운 불투명 rgb(8,8,8,255) → false (정상)
 */
export function isCanvasSampleBlank(data) {
  if (!data || data.length < 4) return true;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a !== 0 && (r !== 0 || g !== 0 || b !== 0)) return false;
  }
  return true;
}
/** 2D 캔버스를 격자(기본 3×3) 패치로 샘플링해 RGBA 를 모은다. 512px 전체(1MB)를 매번 읽지 않는다. */
export function readCanvasSample(canvas, grid = 3) {
  const w = canvas && canvas.width, h = canvas && canvas.height;
  const ctx = canvas && canvas.getContext && canvas.getContext("2d");
  if (!ctx || typeof ctx.getImageData !== "function" || !w || !h) return null;
  const P = 4, n = Math.max(1, grid | 0);
  const out = new Uint8ClampedArray(n * n * P * P * 4);
  let off = 0;
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
    const cx = Math.max(0, Math.min(w - P, Math.round(((gx + 0.5) * w) / n - P / 2)));
    const cy = Math.max(0, Math.min(h - P, Math.round(((gy + 0.5) * h) / n - P / 2)));
    const d = ctx.getImageData(cx, cy, P, P).data;
    out.set(d, off); off += d.length;
  }
  return out;
}
/** 2D 캔버스가 evicted(모든 샘플이 0/투명)인지. 판정할 수 없으면 정상(false)으로 본다. */
export function isCanvasBlank(canvas) {
  const sample = readCanvasSample(canvas);
  if (!sample) return false;
  return isCanvasSampleBlank(sample);
}
/**
 * 절차 캔버스 텍스처 점검·복구.
 * - force=true (webglcontextrestored·pageshow persisted): 건강해도 새 <canvas> 에 다시 그려 재업로드 + 노멀맵 재업로드.
 * - force=false (visibilitychange 복귀·안전 재점검): 샘플이 비어 evicted 로 확인된 종류만 새 <canvas> 로 갈아 끼운다.
 *   건강한 캔버스는 재그리기·재업로드 0 (불필요한 모바일 GPU 스파이크·깜빡임 방지).
 */
export function checkAndRestoreProceduralTextures({ force = false } = {}) {
  const result = { forced: !!force, checked: 0, evicted: [], repainted: [], texturesUpdated: 0, normalUpdated: 0 };
  for (const kind of [...canvasCache.keys()]) {
    const old = canvasCache.get(kind);
    result.checked++;
    const blank = isCanvasBlank(old);
    if (!force && !blank) continue;
    if (blank) result.evicted.push(kind);
    // evicted backing store 를 재사용하지 않고 항상 새 <canvas> 에 다시 그린다.
    const fresh = paintProceduralCanvas(kind);
    if (!fresh) continue;
    canvasCache.set(kind, fresh);
    result.repainted.push(kind);
    for (const [key, tex] of textureCache) {
      if (key === kind || key.startsWith(kind + "|")) {
        tex.image = fresh;
        tex.needsUpdate = true;
        result.texturesUpdated++;
      }
    }
  }
  // 노멀맵은 CPU Uint8Array(normalDataCache)라 evict 되지 않는다 → force 일 때만 재업로드.
  if (force) {
    for (const tex of normalTexCache.values()) { tex.needsUpdate = true; result.normalUpdated++; }
  }
  return result;
}
/** 검수 훅 전용: 캔버스 2D 백킹 스토어를 비워 백그라운드 eviction 을 재현한다. */
export function debugEvictProceduralCanvases(kinds = null) {
  const evicted = [];
  for (const [kind, cv] of canvasCache) {
    if (kinds && !kinds.includes(kind)) continue;
    const ctx = cv.getContext && cv.getContext("2d");
    if (ctx && ctx.clearRect) { ctx.clearRect(0, 0, cv.width, cv.height); evicted.push(kind); }
  }
  return evicted;
}
/** 종류별 캔버스 생존 상태 (검수 훅·테스트용). */
export function proceduralCanvasHealth() {
  const out = {};
  for (const [kind, cv] of canvasCache) out[kind] = { blank: isCanvasBlank(cv), width: cv.width, height: cv.height };
  return out;
}

const bucket = (v) => Math.max(0.5, Math.round(v * 2) / 2);

// ---------- 절차 노멀맵: 기존 명암 캔버스를 256px 소벨 기울기로 변환 ----------
const NORMAL_SIZE = 256;
const NORMAL_STRENGTH = {
  roof: 0.55, wall: 0.45, ground: 0.35, dirt: 0.35, stone: 0.5,
  wood: 0.42, paving: 0.5, cloth: 0.26, thatch: 0.45,
};
const normalDataCache = new Map(), normalTexCache = new Map();
let normalEnabled = true;

function buildNormalData(kind) {
  const cv = canvasFor(kind);
  const ctx = cv.getContext("2d");
  const data = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE * 4);
  if (!ctx || typeof ctx.getImageData !== "function") { // 하네스 캔버스 스텁 폴백
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 128; data[i + 1] = 128; data[i + 2] = 255; data[i + 3] = 255;
    }
    return data;
  }
  const src = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const scale = SIZE / NORMAL_SIZE;
  const lum = (x, y) => {
    x = ((x % SIZE) + SIZE) % SIZE; y = ((y % SIZE) + SIZE) % SIZE;
    const i = (y * SIZE + x) * 4;
    return (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < NORMAL_SIZE; y++) {
    const sy = SIZE - 1 - Math.floor(y * scale);
    for (let x = 0; x < NORMAL_SIZE; x++) {
      const sx = Math.floor(x * scale);
      const dx = lum(sx + 1, sy) - lum(sx - 1, sy);
      const dy = lum(sx, sy - 1) - lum(sx, sy + 1);
      let nx = -dx * 4.5, ny = -dy * 4.5, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const i = (y * NORMAL_SIZE + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  return data;
}

export function normalTextureFor(kind) {
  if (!PAINTERS[kind]) return null;
  // r149는 normalMap도 map의 uvTransform(vUv)을 공유하므로 반복별 텍스처를
  // 만들 필요 없이 종류별 1장만 공유한다 (메모리 절약).
  if (!normalTexCache.has(kind)) {
    if (!normalDataCache.has(kind)) normalDataCache.set(kind, buildNormalData(kind));
    const tex = new THREE.DataTexture(normalDataCache.get(kind), NORMAL_SIZE, NORMAL_SIZE, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    normalTexCache.set(kind, tex);
  }
  return normalTexCache.get(kind);
}

export function setNormalMapping(enabled) {
  normalEnabled = !!enabled;
  for (const m of matCache.values()) {
    const info = m.userData.normalInfo;
    if (!info) continue;
    m.normalMap = normalEnabled ? normalTextureFor(info.kind) : null;
    m.needsUpdate = true;
  }
}

export function textureFor(kind, repeatX = 1, repeatY = 1) {
  if (!PAINTERS[kind]) return null;
  const rx = bucket(repeatX), ry = bucket(repeatY);
  const key = `${kind}|${rx}|${ry}`;
  if (!textureCache.has(key)) {
    const tex = new THREE.CanvasTexture(canvasFor(kind));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 8; // 비스듬히 보는 바닥이 뿌옇지 않게
    tex.encoding = THREE.sRGBEncoding;
    textureCache.set(key, tex);
  }
  return textureCache.get(key);
}

// 질감 재질. 재질은 메시마다 새로 만들어 가림 반투명이 번지지 않게 하고
// 텍스처만 공유한다. vertex=true면 정점 그라데이션(AO 흉내)을 함께 쓴다.
const matCache = new Map();
const wetSpec = new THREE.Color(0x7e8b98);
let surfaceWet = 0, appliedWet = -1;
const WET_FACTOR = {
  roof: 0.9, wall: 0.85, ground: 1, dirt: 0.85, stone: 0.95,
  wood: 0.8, paving: 1, cloth: 0.45, thatch: 0.9,
};

function applySurface(m) {
  const data = m.userData.surface;
  if (!data) return;
  const w = surfaceWet * (WET_FACTOR[data.kind] ?? 0.8);
  m.color.setHex(data.baseColor).multiplyScalar(1 - w * 0.22);
  const shine = data.kind === "cloth" ? 14 : data.kind === "wood" ? 26 : 55;
  m.shininess = data.shininess + w * shine;
  m.specular.setHex(data.specular).lerp(wetSpec, w * 0.72);
}

export function updateSurfaceMaterials(env = {}) {
  const wet = Math.max(0, Math.min(1, Number(env.wet) || 0));
  if (Math.abs(wet - appliedWet) < 0.004) return;
  surfaceWet = wet; appliedWet = wet;
  for (const m of matCache.values()) applySurface(m);
}

export function surfaceState() {
  return { wet: surfaceWet, materials: matCache.size };
}

export function texturedMat(kind, color, repeatX = 1, repeatY = 1, vertex = false, flat = true) {
  const map = textureFor(kind, repeatX, repeatY);
  if (!map) return new THREE.MeshPhongMaterial({ color, flatShading: flat, vertexColors: vertex });
  // 같은 종류·색·반복이면 재질 공유 (메시 수천 개가 재질을 각자 들지 않게).
  // 카메라 가림 반투명은 ghostOccluder가 공유 재질을 복제해서 건드린다.
  const key = `${kind}|${color}|${map.repeat.x}|${map.repeat.y}|${vertex ? 1 : 0}|${flat ? 1 : 0}`;
  if (!matCache.has(key)) {
    if (matCache.size > 700) matCache.clear();
    const normalInfo = { kind };
    const nScale = NORMAL_STRENGTH[kind] ?? 0.4;
    const normalMap = normalEnabled ? normalTextureFor(kind) : null;
    const m = new THREE.MeshPhongMaterial({
      color, map, flatShading: flat, vertexColors: vertex,
      shininess: 6, specular: 0x1c1c22,
      normalMap, normalScale: new THREE.Vector2(nScale, nScale),
    });
    m.userData.sharedMap = true;
    m.userData.sharedMat = true;
    m.userData.textureKind = kind;
    m.userData.normalInfo = normalInfo;
    if (normalMap) m.userData.sharedMap = true;
    m.userData.surface = {
      kind, baseColor: color, shininess: 6, specular: 0x1c1c22,
    };
    applySurface(m);
    matCache.set(key, m);
  }
  return matCache.get(key);
}

export function textureStats() {
  return { canvases: canvasCache.size, textures: textureCache.size,
    normalMaps: normalTexCache.size, normalEnabled,
    kinds: [...canvasCache.keys()] };
}
