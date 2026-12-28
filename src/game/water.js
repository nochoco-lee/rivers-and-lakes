// water.js — 수면 재질·파동·UV 유틸 (재사용/교체 가능한 물 연출 모듈)
// 사용법:
//   import { waterMat, scaleWaterUV, updateWater, WATER_TILE_METERS } from "./water.js"
//   - waterMat(color, opts): 색·옵션 키로 공유되는 MeshPhongMaterial (파동 노멀맵 포함)
//   - scaleWaterUV(geo, w, d): Plane/Circle 수면 지오메트리의 UV를 실제 크기(m)에 맞춤
//   - 세로 리본(강)은 월드 좌표 / WATER_TILE_METERS 로 UV를 직접 채운다
//   - 메인 루프에서 updateWater(dt, { night, skyColor, rain }) 를 호출하면
//     파동 오프셋과 밤/비/하늘 반영이 갱신된다.
// 물 재질은 sharedMat로 표시되어 청크 dispose에서 보호되며, 공용 노멀맵 하나를
// 돌려 쓰므로 수면이 늘어나도 텍스처/재질 비용이 늘지 않는다.
// 다른 물 셰이더(예: 정점 파도·굴절)로 교체할 때는 이 모듈의 export만 유지하면 된다.

export const WATER_TILE_METERS = 7; // 노멀맵 한 장이 덮는 수면 크기
const NORMAL_SIZE = 256;

let waveTex = null, whiteTex = null;

// r149는 normalMap도 map의 uvTransform을 쓴다. map이 없으면 normal texture의
// offset이 반영되지 않으므로, 1px 흰 map을 같은 UV 변환원으로 붙인다.
function waterWhiteTexture() {
  if (!whiteTex) {
    whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    whiteTex.wrapS = whiteTex.wrapT = THREE.RepeatWrapping;
    whiteTex.needsUpdate = true;
  }
  return whiteTex;
}

// 타일 이음매 없는 파동 노멀맵. 정수 파수 사인파의 해석적 기울기로 만든다.
function buildWaveTexture() {
  const data = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE * 4);
  const TAU = Math.PI * 2;
  const waves = [
    [1, 2, 0.38, 0.4], [-2, 1, 0.28, 1.7], [3, 1, 0.20, 2.9], [1, -3, 0.16, 4.1],
    [-3, -2, 0.12, 5.3], [4, -1, 0.09, 0.7], [2, 4, 0.07, 3.3], [-5, 2, 0.05, 1.1],
  ];
  const slope = 2.2;
  for (let y = 0; y < NORMAL_SIZE; y++) {
    for (let x = 0; x < NORMAL_SIZE; x++) {
      const u = x / NORMAL_SIZE, v = y / NORMAL_SIZE;
      let dx = 0, dy = 0;
      for (const [kx, ky, amp, ph] of waves) {
        const c = Math.cos(TAU * (kx * u + ky * v) + ph) * amp;
        dx += c * kx; dy += c * ky;
      }
      let nx = -dx * slope, ny = -dy * slope, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const i = (y * NORMAL_SIZE + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, NORMAL_SIZE, NORMAL_SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function waterNormalTexture() {
  if (!waveTex) waveTex = buildWaveTexture();
  return waveTex;
}

// ---------- 물가 거품 (강둑 가장자리 리본용 절차 알파) ----------
const FOAM_SIZE = 64;
let foamTex = null, foamMaterial = null;

function buildFoamTexture() {
  const data = new Uint8Array(FOAM_SIZE * FOAM_SIZE * 4);
  const TAU = Math.PI * 2;
  for (let y = 0; y < FOAM_SIZE; y++) {
    for (let x = 0; x < FOAM_SIZE; x++) {
      const u = x / FOAM_SIZE, v = y / FOAM_SIZE;
      const n = 0.5 +
        0.25 * Math.sin(TAU * (u * 2 + v)) +
        0.15 * Math.sin(TAU * (u * 3 - v * 2) + 1.7) +
        0.10 * Math.sin(TAU * (u * 5 + v * 4) + 0.3);
      const streak = Math.pow(Math.max(0, Math.sin(TAU * (u * 3 + 0.35 * Math.sin(TAU * v)))), 3);
      const a = Math.max(0, Math.min(1, (n - 0.34) * 2.1)) * (0.45 + 0.55 * streak);
      const i = (y * FOAM_SIZE + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 235);
    }
  }
  const tex = new THREE.DataTexture(data, FOAM_SIZE, FOAM_SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function foamMat() {
  if (!foamMaterial) {
    foamTex = buildFoamTexture();
    foamMaterial = new THREE.MeshBasicMaterial({
      map: foamTex, color: 0xffffff, transparent: true, opacity: 0.42,
      depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    foamMaterial.userData.sharedMat = true;
    foamMaterial.userData.sharedMap = true;
    foamMaterial.userData.foam = { baseOpacity: 0.42 };
  }
  return foamMaterial;
}

const matCache = new Map();
const materials = [];

export function waterMat(color = 0x3e6a8a, opts = {}) {
  const opacity = opts.opacity ?? 0.88;
  const waves = opts.waves ?? 1;
  const key = `${color}|${opacity}|${waves}`;
  if (!matCache.has(key)) {
    const normalScale = 0.62 * waves;
    const m = new THREE.MeshPhongMaterial({
      color, map: waterWhiteTexture(), transparent: true, opacity,
      shininess: 160, specular: 0xcfe8f8,
      normalMap: waterNormalTexture(), normalScale: new THREE.Vector2(normalScale, normalScale),
      side: THREE.DoubleSide,
    });
    m.userData.sharedMat = true;
    m.userData.sharedMap = true;
    m.userData.water = {
      baseColor: new THREE.Color(color), baseOpacity: opacity, baseNormal: normalScale,
    };
    matCache.set(key, m);
    materials.push(m);
  }
  return matCache.get(key);
}

// 수평 Plane/Circle 지오메트리의 UV를 미터 단위 타일 크기에 맞춘다.
export function scaleWaterUV(geo, width, depth, tile = WATER_TILE_METERS) {
  const uv = geo && geo.attributes && geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * width / tile, uv.getY(i) * depth / tile);
  uv.needsUpdate = true;
  return geo;
}

let waterTime = 0;
const _skyTmp = new THREE.Color();

// env: { night: 0..1, skyColor: THREE.Color, rain: 0..1 }
export function updateWater(dt, env = {}) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  waterTime += dt;
  const tex = waterNormalTexture();
  const ox = (waterTime * 0.028) % 1, oy = (waterTime * 0.017) % 1;
  tex.offset.set(ox, oy);
  if (whiteTex) whiteTex.offset.set(ox, oy); // map uvTransform -> vUv
  if (foamTex) foamTex.offset.set((waterTime * 0.012) % 1, (waterTime * 0.045) % 1);

  const night = Math.max(0, Math.min(1, env.night ?? 0));
  const rain = Math.max(0, Math.min(1, env.rain ?? 0));
  const sky = env.skyColor || null;
  if (foamMaterial) {
    const base = foamMaterial.userData.foam.baseOpacity;
    foamMaterial.opacity = Math.max(0, Math.min(0.9,
      base * (0.85 + 0.15 * Math.sin(waterTime * 1.6)) + rain * 0.22));
  }
  for (const m of materials) {
    const w = m.userData.water;
    m.color.copy(w.baseColor);
    if (sky) {
      // 수면이 하늘/새벽/밤 색을 은은하게 받는다
      _skyTmp.copy(sky);
      m.color.lerp(_skyTmp, 0.08 + night * 0.14);
      m.emissive.copy(_skyTmp).multiplyScalar(0.04 + night * 0.05 + rain * 0.02);
    }
    m.opacity = w.baseOpacity;
    const scale = w.baseNormal * (1 + rain * 0.5);
    m.normalScale.set(scale, scale);
  }
}

export function waterState() {
  return {
    materials: materials.length,
    time: waterTime,
    offset: waveTex ? [waveTex.offset.x, waveTex.offset.y] : [0, 0],
    textureSize: NORMAL_SIZE,
    foam: !!foamMaterial,
    foamOffset: foamTex ? [foamTex.offset.x, foamTex.offset.y] : [0, 0],
  };
}
