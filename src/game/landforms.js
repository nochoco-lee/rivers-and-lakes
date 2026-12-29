// landforms.js — 절차 산봉우리 지오메트리 (재사용/교체 가능한 지형 연출 모듈)
// - 지오메트리는 정규화(밑면 반지름 1, 높이 1)된 6가지 변형을 캐시해
//   메시는 scale/위치만 바꿔 어디서든(야외 청크·거점·프리뷰) 재사용한다.
// - 꼭대기 능선은 불규칙한 방사형 링 + 꼭짓점 지터, 면마다 명암을 구워
//   로우폴리 바위 질감을 낸다. snow 옵션이면 상단 면을 눈 덮인 캡으로 분리한다.
// - 다른 지형 생성기로 교체할 때는 mountainPeak() 시그니처만 유지하면 된다.
import { mat } from "./scene.js?v=202612300100";
import {
  PEAK_VARIANTS as VARIANTS, PEAK_SEGMENTS as SEGMENTS, PEAK_RINGS as RINGS,
  PEAK_PROFILE_R as PROFILE_R, PEAK_PROFILE_Y as PROFILE_Y,
} from "./landform-shape.js?v=202612300100";

const variantCache = new Map();

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const TAU = Math.PI * 2;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function addFace(pos, col, a, b, c, shade) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
  const cxm = (a[0] + b[0] + c[0]) / 3, cym = (a[1] + b[1] + c[1]) / 3, czm = (a[2] + b[2] + c[2]) / 3;
  const outward = nx * cxm + nz * czm + ny * cym * 0.6;
  if (outward < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
  const len = Math.hypot(nx, ny, nz) || 1;
  ny /= len;
  const s = shade(ny, cym);
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  col.push(s, s, s, s, s, s, s, s, s);
}

function buildVariant(index) {
  const rnd = rng(1709 + index * 7919);
  const ridge = Array.from({ length: SEGMENTS }, () => 0.8 + rnd() * 0.42);
  const twist = Array.from({ length: RINGS }, () => (rnd() - 0.5) * 0.22);
  const rings = [];
  for (let r = 0; r < RINGS; r++) {
    const ring = [];
    for (let j = 0; j < SEGMENTS; j++) {
      const a = (j / SEGMENTS) * TAU + twist[r];
      const rr = PROFILE_R[r] * ridge[j] * (0.93 + rnd() * 0.14);
      const y = PROFILE_Y[r] + (r === 0 ? -0.025 : (rnd() - 0.5) * 0.07);
      ring.push([Math.cos(a) * rr, y, Math.sin(a) * rr]);
    }
    rings.push(ring);
  }
  const apex = [(rnd() - 0.5) * 0.18, 1, (rnd() - 0.5) * 0.18];
  const rockPos = [], rockCol = [], snowPos = [], snowCol = [];
  const snowLine = 0.5 + rnd() * 0.12;
  const snowWave = 0.018 + rnd() * 0.022, snowPhase = rnd() * TAU;
  const addTri = (a, b, c) => {
    const key = rnd();
    const shadeRock = (ny, y) => (0.78 + 0.22 * clamp01(ny)) *
      (0.82 + 0.18 * clamp01(y)) * (0.9 + key * 0.17) *
      (0.94 + 0.06 * Math.sin(y * 34 + key * 7));
    addFace(rockPos, rockCol, a, b, c, shadeRock);
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    const ang = Math.atan2(cz, cx);
    const limit = snowLine + snowWave * Math.sin(ang * 5 + snowPhase) +
      snowWave * 0.45 * Math.sin(ang * 11 + key * 5);
    if (cy > limit) {
      const lift = (p) => [p[0] * 1.025, p[1] * 1.008 + 0.004, p[2] * 1.025];
      const shadeSnow = (ny, y) => (0.86 + 0.14 * clamp01(ny)) * (0.9 + 0.1 * clamp01(y));
      addFace(snowPos, snowCol, lift(a), lift(b), lift(c), shadeSnow);
    }
  };
  for (let r = 0; r < RINGS - 1; r++)
    for (let j = 0; j < SEGMENTS; j++) {
      const j2 = (j + 1) % SEGMENTS;
      const a = rings[r][j], b = rings[r][j2], c = rings[r + 1][j2], d = rings[r + 1][j];
      addTri(a, b, c);
      addTri(a, c, d);
    }
  for (let j = 0; j < SEGMENTS; j++)
    addTri(rings[RINGS - 1][j], rings[RINGS - 1][(j + 1) % SEGMENTS], apex);

  const makeGeo = (pos, col) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    return geo;
  };
  return { rock: makeGeo(rockPos, rockCol), snow: makeGeo(snowPos, snowCol) };
}

function variantFor(seed) {
  const key = Math.abs(Math.floor(Number.isFinite(seed) ? seed : 0)) % VARIANTS;
  if (!variantCache.has(key)) variantCache.set(key, buildVariant(key));
  return variantCache.get(key);
}

// 산 하나(주봉 + 곁봉 + 선택적 설선/산록)를 그룹으로 만든다.
// opts: { x, z, baseY, size, color, snow, seed, ridges, height, skirtColor }
export function mountainPeak(opts = {}) {
  const {
    x = 0, z = 0, baseY = 0, size = 8, color = 0x8a8a90,
    snow = false, seed = null, ridges = 2, height = 1.9, skirtColor = null,
  } = opts;
  const variantSeed = seed ?? (x * 37.1 + z * 19.7);
  const rockMat = mat(color, true);
  const snowMat = mat(0xf2f6f8, true);
  const g = new THREE.Group();
  g.position.set(x, baseY - size * 0.14, z);

  const mount = (scale, hMul, ox, oz, rotY, withSnow) => {
    const mesh = new THREE.Mesh(variantFor(variantSeed).rock, rockMat);
    mesh.scale.set(scale, scale * hMul, scale);
    mesh.position.set(ox, 0, oz);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    if (withSnow) {
      const cap = new THREE.Mesh(variantFor(variantSeed).snow, snowMat);
      cap.scale.copy(mesh.scale);
      cap.position.copy(mesh.position);
      cap.rotation.y = rotY;
      cap.castShadow = false;
      cap.receiveShadow = true;
      g.add(cap);
    }
  };
  mount(size, height, 0, 0, 0, snow);

  const rnd = rng(Math.floor(variantSeed * 1009 + 17));
  for (let i = 0; i < ridges; i++) {
    const a = (i / Math.max(1, ridges)) * TAU + rnd() * 1.8 + 0.6;
    const dist = size * (0.42 + rnd() * 0.22);
    const sub = size * (0.42 + rnd() * 0.2);
    mount(sub, height * (0.68 + rnd() * 0.14),
      Math.cos(a) * dist, Math.sin(a) * dist, rnd() * TAU, snow && i === 0);
  }
  if (skirtColor != null) {
    const skirt = new THREE.Mesh(variantFor(variantSeed + 3).rock, mat(skirtColor, true));
    skirt.scale.set(size * 1.22, size * 1.22 * 0.32, size * 1.22);
    skirt.rotation.y = rnd() * TAU;
    skirt.castShadow = false;
    skirt.receiveShadow = true;
    g.add(skirt);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rnd() * 1.5 + 0.4;
    const dist = size * (0.62 + rnd() * 0.18);
    const sc = size * (0.14 + rnd() * 0.1);
    const crag = new THREE.Mesh(variantFor(variantSeed + i + 5).rock, rockMat);
    crag.scale.set(sc, sc * (0.85 + rnd() * 0.3), sc);
    crag.position.set(Math.cos(a) * dist, size * 0.14, Math.sin(a) * dist);
    crag.rotation.y = rnd() * TAU;
    crag.castShadow = sc > size * 0.17;
    crag.receiveShadow = true;
    g.add(crag);
  }
  return g;
}

export function landformStats() {
  let rockTris = 0, snowTris = 0;
  for (const v of variantCache.values()) {
    rockTris = Math.max(rockTris, v.rock.attributes.position.count / 3);
    snowTris = Math.max(snowTris, v.snow.attributes.position.count / 3);
  }
  return { variants: variantCache.size, rockTriangles: rockTris, snowTriangles: snowTris };
}
