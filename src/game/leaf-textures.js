// 근거리 Hero LOD0 잎사귀용 절차적 alpha-cutout 텍스처 (종별 256×256 공용 1장)
// 외부 PNG 없이 캔버스로 생성하고, "leaf" 재질 계약(바람·색칠·그림자)을 유지한다.

const cache = new Map();
let canvasStub = false;

function drawLeaf(ctx, x, y, len, wid, angle, shade) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-wid, -len * 0.42, 0, -len);
  ctx.quadraticCurveTo(wid, -len * 0.42, 0, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(120,120,120,0.45)";
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -len * 0.88); ctx.stroke();
  ctx.restore();
}

function makeTexture(species) {
  const size = 256;
  let cv;
  try {
    cv = document.createElement("canvas");
    cv.width = size; cv.height = size;
    const ctx = cv.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2, by = size - 12;
    if (species === "pine") {
      for (let i = 0; i < 28; i++) {
        const a = (i / 27 - 0.5) * 2.15 + ((i % 3) - 1) * 0.04;
        const len = 150 + (i % 5) * 16;
        ctx.strokeStyle = i % 3 === 0 ? "#d8d8d8" : "#f4f4f4";
        ctx.lineWidth = 3 + (i % 2);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx, by);
        ctx.quadraticCurveTo(cx + Math.sin(a) * len * 0.55, by - Math.cos(a) * len * 0.55,
          cx + Math.sin(a) * len, by - Math.cos(a) * len);
        ctx.stroke();
      }
    } else if (species === "bamboo") {
      const blades = [
        [-0.62, 196, 20], [-0.28, 218, 22], [0.05, 230, 24], [0.38, 208, 21], [0.7, 182, 18],
      ];
      for (const [a, len, wid] of blades)
        drawLeaf(ctx, cx, by, len, wid, a, "#f2f2f2");
    } else {
      const leaves = [
        [-0.95, 128, 34], [-0.55, 168, 42], [-0.18, 196, 46],
        [0.2, 190, 44], [0.58, 162, 40], [0.98, 124, 32], [0.02, 146, 38],
      ];
      for (const [a, len, wid] of leaves)
        drawLeaf(ctx, cx, by, len, wid, a, "#f6f6f6");
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.userData.sharedMap = true;
    return tex;
  } catch (e) {
    canvasStub = true;
    return null;
  }
}

export function getNearLeafMaterial(species) {
  const key = species || "tree";
  let mat = cache.get(key);
  if (mat) return mat;
  if (canvasStub) return null;
  const map = makeTexture(key);
  if (!map) return null;
  mat = new THREE.MeshLambertMaterial({
    name: "leaf", color: 0xffffff, map, vertexColors: true,
    alphaTest: 0.48, side: THREE.DoubleSide, transparent: false,
    depthWrite: true, fog: true,
  });
  mat.userData.sharedMat = true;
  mat.userData.nearLeaf = key;
  cache.set(key, mat);
  return mat;
}

export function nearLeafTextureCount() { return cache.size; }
