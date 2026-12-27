// textures.js — 절차 생성 캔버스 텍스처 (트랙 B1, 2026-12-27 자율 개선)
// 외부 에셋 없이 기와·벽·지면·흙길·돌·나무결을 캔버스로 그려 반복 적용한다.
// 패턴은 흰색~회색 명암만으로 그려 기존 재질 색(color)이 그대로 곱해지므로
// 거점별 팔레트·구역 색감은 바뀌지 않고 질감만 더해진다.
// 결정적 시드 난수를 써서 매 로드마다 같은 무늬가 나오고, 점 무늬는
// 경계에서 감아 그려 타일 이음매가 보이지 않게 한다.

const SIZE = 256;
// 종류별 타일 한 장이 덮는 실제 크기(m). 반복 수는 상자 크기로 계산한다.
export const TEXTURE_TILE_METERS = {
  roof: 2.4, wall: 3.0, ground: 6.0, dirt: 5.0, stone: 3.2, wood: 2.0,
};

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 명암값(0~1)을 회색 문자열로. 색은 재질 color가 입힌다.
const gray = (v, a = 1) => {
  const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return a >= 1 ? `rgb(${n},${n},${n})` : `rgba(${n},${n},${n},${a})`;
};

function speckle(g, rnd, count, rMin, rMax, vMin, vMax) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE;
    const r = rMin + rnd() * (rMax - rMin);
    g.fillStyle = gray(vMin + rnd() * (vMax - vMin), 0.55);
    // 타일 경계를 넘어도 이어지도록 9방향으로 감아 그린다
    for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
      g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
    }
  }
}

const PAINTERS = {
  // 기와: 가로 줄(기와 단) + 세로 골. 줄마다 명암을 달리해 겹친 느낌을 낸다.
  roof(g, rnd) {
    g.fillStyle = gray(0.92); g.fillRect(0, 0, SIZE, SIZE);
    const rows = 6, cols = 8, rh = SIZE / rows, cw = SIZE / cols;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = gray(0.86 + (r % 2) * 0.07);
      g.fillRect(0, r * rh, SIZE, rh);
      g.fillStyle = gray(0.55); // 단 아래 그림자
      g.fillRect(0, (r + 1) * rh - 5, SIZE, 5);
      g.fillStyle = gray(1.0); // 단 위 하이라이트
      g.fillRect(0, r * rh, SIZE, 3);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + (r % 2) * cw / 2;
        g.fillStyle = gray(0.62);
        g.fillRect(x % SIZE, r * rh, 3, rh);
        g.fillStyle = gray(0.98, 0.7);
        g.fillRect((x + cw / 2) % SIZE, r * rh, 4, rh); // 기와 등 볼록한 부분
      }
    }
    speckle(g, rnd, 260, 1, 2.6, 0.7, 1.0);
  },
  // 회벽: 옅은 얼룩 + 희미한 벽돌 줄눈
  wall(g, rnd) {
    g.fillStyle = gray(0.97); g.fillRect(0, 0, SIZE, SIZE);
    speckle(g, rnd, 90, 8, 30, 0.88, 1.0);
    speckle(g, rnd, 500, 0.8, 2, 0.84, 1.0);
    const rows = 8, rh = SIZE / rows;
    g.fillStyle = gray(0.8, 0.65);
    for (let r = 0; r <= rows; r++) g.fillRect(0, r * rh - 1, SIZE, 2);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < 4; c++)
        g.fillRect((c * SIZE / 4 + (r % 2) * SIZE / 8) % SIZE, r * rh, 2, rh);
  },
  // 지면(풀·흙): 큰 얼룩 + 잔점. 눈/사막 지면도 색만 바뀌어 같은 질감으로 읽힌다.
  ground(g, rnd) {
    g.fillStyle = gray(0.95); g.fillRect(0, 0, SIZE, SIZE);
    speckle(g, rnd, 70, 10, 38, 0.84, 1.0);
    speckle(g, rnd, 1400, 0.7, 2.2, 0.76, 1.0);
    // 풀잎 같은 짧은 획
    g.strokeStyle = gray(0.8, 0.8); g.lineWidth = 1.4;
    for (let i = 0; i < 260; i++) {
      const x = rnd() * SIZE, y = rnd() * SIZE, a = rnd() * Math.PI;
      for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.lineTo(x + ox + Math.cos(a) * 5, y + oy - 4 - rnd() * 4);
        g.stroke();
      }
    }
  },
  // 흙길: 다져진 흙 + 자갈 + 바퀴 자국 두 줄(길 방향 반복과 맞물린다)
  dirt(g, rnd) {
    g.fillStyle = gray(0.96); g.fillRect(0, 0, SIZE, SIZE);
    speckle(g, rnd, 60, 10, 34, 0.86, 1.0);
    speckle(g, rnd, 900, 0.8, 2.6, 0.72, 1.0);
    speckle(g, rnd, 120, 2, 4.5, 0.78, 0.95); // 자갈
    for (const fx of [0.3, 0.7]) {
      g.fillStyle = gray(0.82, 0.55);
      g.fillRect(SIZE * fx - 7, 0, 14, SIZE);
      g.fillStyle = gray(0.9, 0.5);
      g.fillRect(SIZE * fx - 2, 0, 4, SIZE);
    }
  },
  // 돌(성벽·테라스·다리): 큰 블록 줄눈 + 거친 표면
  stone(g, rnd) {
    g.fillStyle = gray(0.94); g.fillRect(0, 0, SIZE, SIZE);
    const rows = 4, rh = SIZE / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const x = (c * SIZE / 3 + (r % 2) * SIZE / 6) % SIZE;
        g.fillStyle = gray(0.9 + rnd() * 0.1);
        g.fillRect(x, r * rh, SIZE / 3, rh);
        if (x + SIZE / 3 > SIZE) g.fillRect(x - SIZE, r * rh, SIZE / 3, rh);
      }
    }
    speckle(g, rnd, 800, 0.8, 2.4, 0.78, 1.0);
    g.fillStyle = gray(0.58);
    for (let r = 0; r <= rows; r++) g.fillRect(0, r * rh - 2, SIZE, 4);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < 3; c++)
        g.fillRect((c * SIZE / 3 + (r % 2) * SIZE / 6) % SIZE - 2, r * rh, 4, rh);
  },
  // 나무 널: 판자 이음 + 결
  wood(g, rnd) {
    g.fillStyle = gray(0.95); g.fillRect(0, 0, SIZE, SIZE);
    const planks = 5, pw = SIZE / planks;
    for (let p = 0; p < planks; p++) {
      g.fillStyle = gray(0.9 + rnd() * 0.1);
      g.fillRect(p * pw, 0, pw, SIZE);
      g.fillStyle = gray(0.6);
      g.fillRect(p * pw - 1, 0, 3, SIZE);
      g.strokeStyle = gray(0.82, 0.75); g.lineWidth = 1.2;
      for (let i = 0; i < 7; i++) {
        const x = p * pw + 4 + rnd() * (pw - 8);
        g.beginPath(); g.moveTo(x, 0);
        g.lineTo(x + (rnd() - 0.5) * 6, SIZE / 2);
        g.lineTo(x + (rnd() - 0.5) * 6, SIZE);
        g.stroke();
      }
    }
    speckle(g, rnd, 200, 0.8, 2, 0.8, 1.0);
  },
};

const canvasCache = new Map(); // kind -> canvas (한 번만 그린다)
const textureCache = new Map(); // kind|rx|ry -> CanvasTexture (반복 수별 공유)

function canvasFor(kind) {
  if (!canvasCache.has(kind)) {
    const cv = document.createElement("canvas");
    cv.width = SIZE; cv.height = SIZE;
    const seed = [...kind].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
    PAINTERS[kind](cv.getContext("2d"), seededRandom(seed));
    canvasCache.set(kind, cv);
  }
  return canvasCache.get(kind);
}

// 반복 수는 0.5 단위로 반올림해 텍스처 변형 수를 제한한다 (GPU 업로드 절약).
const bucket = (v) => Math.max(0.5, Math.round(v * 2) / 2);

export function textureFor(kind, repeatX = 1, repeatY = 1) {
  if (!PAINTERS[kind]) return null;
  const rx = bucket(repeatX), ry = bucket(repeatY);
  const key = `${kind}|${rx}|${ry}`;
  if (!textureCache.has(key)) {
    const tex = new THREE.CanvasTexture(canvasFor(kind));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 4;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    textureCache.set(key, tex);
  }
  return textureCache.get(key);
}

// 질감 재질. 재질 자체는 메시마다 새로 만들어 가림 반투명(opacity)이
// 다른 메시에 번지지 않게 하고, 텍스처만 공유한다(userData.sharedMap 표시로
// 청크 dispose 때 공유 텍스처를 버리지 않는다 — hub-chunk.js disposeChunk).
export function texturedMat(kind, color, repeatX = 1, repeatY = 1) {
  const map = textureFor(kind, repeatX, repeatY);
  if (!map) return new THREE.MeshLambertMaterial({ color });
  const m = new THREE.MeshLambertMaterial({ color, map });
  m.userData.sharedMap = true;
  m.userData.textureKind = kind;
  return m;
}

export function textureStats() {
  return { canvases: canvasCache.size, textures: textureCache.size,
    kinds: [...canvasCache.keys()] };
}
