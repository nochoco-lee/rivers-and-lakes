// martial-vfx.js — 무공 경지별 VFX 공용 런타임 (THREE 기반 · 본게임 재사용 가능 API)
//
//   import { createMartialVfx } from "./martial-vfx.js";
//   const vfx = createMartialVfx(scene);
//   vfx.setCamera(camera);                                  // 빌보드가 카메라를 바라본다(선택)
//   vfx.trigger({ profile, tier, origin, dir, hits, duration });
//   vfx.updateToTime(time, duration, { hits });             // 스크럽/일시정지에도 정확한 시점 재현
//   vfx.step(dt);                                           // 또는 실시간 누적 재생
//   vfx.stats();                                            // { drawCalls, activeParticles, ... }
//   vfx.dispose();
//
// · 새 이미지 파일 0장: 매화 꽃잎 · 태극 음양 · 소프트 글로우 · 금속 비침 · 검기 초승달을
//   코드에서 작은 절차적 텍스처(CanvasTexture, DOM 없으면 DataTexture)로 1회 생성·캐시한다.
// · 모바일 초경량: 파티클(꽃잎/모트/비침)은 풀링된 InstancedMesh 3개로만 그리고,
//   겹침·오버드로우를 줄이기 위해 비활성 인스턴스는 scale 0 으로 내린다.
// · 상태 계산은 martial-vfx-rules.js의 sampleVfxState(순수·결정론)가 전담하고, 여기서는
//   그 상태를 THREE 객체에 그대로 옮긴다.
import {
  createVfxState, sampleVfxState, resolveVfxProfile, getVfxProfile, getRangedIndicator,
  hashSeed, normalizeHits, VFX_ANCHORS, VFX_CAPS, WAVE_LIFE,
} from "./martial-vfx-rules.js";

// ============================================================
//  절차적 텍스처 픽셀 생성 (순수 함수 · DOM/THREE 없이 테스트 가능)
//  row 0 = 텍스처 아래(v=0). 모든 텍스처는 straight-alpha RGBA.
// ============================================================
const smooth = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
};

function paintGlow(x, y) {
  const r = Math.hypot(x, y);
  const a = Math.min(1, Math.pow(Math.max(0, 1 - r), 2.1) * 0.9 + Math.pow(Math.max(0, 1 - r * 1.9), 3) * 0.6);
  return [255, 248, 236, Math.round(Math.max(0, Math.min(1, a)) * 255)];
}

function paintPetal(x, y) {
  // +y 쪽이 꽃잎 끝(살짝 파인 노치), -y 쪽이 뿌리. 밝은 흰-분홍 베이스(인스턴스 색으로 틴트).
  const d = Math.sqrt((x / 0.56) ** 2 + ((y - 0.02) / 0.9) ** 2);
  if (d > 1.25) return [255, 232, 240, 0];
  const inside = 1 - smooth(0.86, 1.0, d);
  const notch = smooth(0.24, 0.36, Math.hypot(x * 1.15, y - 1.02));
  const a = inside * notch;
  const grad = Math.max(0, Math.min(1, 0.5 + 0.5 * (1 - d)));
  // 잎맥(가운데 세로선) 살짝 밝게
  const vein = Math.exp(-((x * 9) ** 2)) * 0.18;
  const lum = Math.min(1, 0.78 + 0.22 * (1 - d) + vein);
  return [Math.round(255 * lum), Math.round((224 + 31 * grad) * lum), Math.round((236 + 18 * grad) * lum), Math.round(a * 255)];
}

function paintTaiji(x, y) {
  // 정통 태극도(NormalBlending 전제):
  //  · 바깥 은청/백옥 링 + 팔괘 대용 8방위 눈금
  //  · 반지름 FISH_R 원 안 = 정확히 반지름 FISH_R/2 인 두 반원이 만드는 정통 S곡선
  //    (위 머리 = 음/짙은 남청, 아래 머리 = 양/밝은 백옥)
  //  · 각 머리 중심에 반대색 눈동자(반지름 ≈ R/7)
  //  · 음(어두운 쪽)에는 가는 은청 S 테두리를 둘러 밤하늘처럼 어두운 배경에서도 윤곽이 산다.
  const R = 0.94;            // 외곽 링 끝
  const RING_IN = 0.86;      // 외곽 링 안쪽 경계
  const FISH_R = 0.80;       // 음양 어부(원) 반지름
  const half = FISH_R / 2;
  const r = Math.hypot(x, y);
  if (r > R + 0.015) return [0, 0, 0, 0];
  const outer = 1 - smooth(R - 0.022, R, r);

  // 1) 외곽 링 — 백옥빛 은청
  if (r >= RING_IN) {
    const innerEdge = smooth(RING_IN - 0.006, RING_IN + 0.01, r);
    const t = Math.min(1, (r - RING_IN) / (R - RING_IN));
    return [Math.round(218 - 24 * t), Math.round(246 - 26 * t), 255, Math.round(outer * innerEdge * 252)];
  }

  // 2) 8방위 눈금(팔괘 자리) — 어부와 링 사이 좁은 띠에 얇은 호 대시 8개
  if (r > FISH_R) {
    const ang = Math.atan2(y, x);
    const oct = Math.PI / 4;
    const sector = ang / oct;
    const dAng = Math.abs(sector - Math.round(sector)) * oct; // 가장 가까운 45° 방위까지 각도
    const arc = dAng * r;
    const dash = 1 - smooth(0.016, 0.034, arc);
    const rad = smooth(FISH_R - 0.004, FISH_R + 0.012, r) * (1 - smooth(RING_IN - 0.016, RING_IN - 0.004, r));
    const a = dash * rad;
    if (a <= 0.004) return [0, 0, 0, 0];
    return [206, 242, 255, Math.round(a * 236)];
  }

  // 3) 음양 어부 — 정통 S곡선.
  //    경계는 위 작은 원(중심 (0, +half))의 오른쪽 반원 + 아래 작은 원(중심 (0, -half))의 왼쪽 반원.
  //    → 위 머리(음) = 위 작은 원 전체 + 왼쪽 몸통, 아래 머리(양) = 아래 작은 원 전체 + 오른쪽 몸통.
  const inTop = Math.hypot(x, y - half) < half;   // 위 머리(음)
  const inBot = Math.hypot(x, y + half) < half;   // 아래 머리(양)
  let white = (x >= 0 && !inTop) || inBot;
  const EYE = FISH_R * 0.145;                      // 눈동자 반지름 ≈ R/7
  const dTopEye = Math.hypot(x, y - half);
  const dBotEye = Math.hypot(x, y + half);
  if (dTopEye < EYE) white = true;                 // 음 머리 속 양의 눈 = 백옥 점
  if (dBotEye < EYE) white = false;                // 양 머리 속 음의 눈 = 남청 점

  const fishEdge = 1 - smooth(FISH_R - 0.018, FISH_R, r);
  if (fishEdge <= 0.002) return [0, 0, 0, 0];

  if (white) {
    // 양(밝음): 백옥에 가까운 은청 흰색 — 밝은 바닥에서도 어두운 하늘에서도 또렷
    return [236, 250, 255, Math.round(fishEdge * 250)];
  }
  // 음(어두움): 짙은 남청(가운데가 살짝 밝은 그라데이션)
  const tt = Math.min(1, r / FISH_R);
  let r2 = 26 - 12 * tt;
  let g2 = 60 - 24 * tt;
  let b2 = 108 - 38 * tt;
  let a2 = 236;
  // S곡선·작은 원 테두리 하이라이트(세로 0.02 폭) — 어두운 배경에서도 S자 윤곽이 살아나게
  let stroke = 0;
  if (x >= -0.012) stroke = Math.max(stroke, 1 - smooth(0.01, 0.03, Math.abs(Math.hypot(x, y - half) - half)));
  if (x <= 0.012) stroke = Math.max(stroke, 1 - smooth(0.01, 0.03, Math.abs(Math.hypot(x, y + half) - half)));
  const k = Math.max(0, Math.min(1, stroke)) * 0.82;
  if (k > 0.004) {
    r2 = r2 * (1 - k) + 176 * k;
    g2 = g2 * (1 - k) + 230 * k;
    b2 = b2 * (1 - k) + 255 * k;
    a2 = a2 * (1 - k) + 246 * k;
  }
  return [Math.round(r2), Math.round(g2), Math.round(b2), Math.round(fishEdge * a2)];
}

function paintNeedle(x, y) {
  // 세로 비침: 아래(-y)가 뾰족한 침끝(은백 금속 머리), 위(+y)가 연옥/비취 독기 꼬리(잔상).
  // 폭우에서도 한눈에 보이도록 굵고 길게 — 최대 반폭 0.165(64px 기준 약 10px), 길이 -0.98..+0.98.
  if (y < -0.98 || y > 0.98) return [210, 236, 255, 0];
  const HEAD_END = 0.2; // 여기까지가 은백 침신(머리), 그 위는 연옥 독기 꼬리
  let half;
  if (y < HEAD_END) {
    const u = (y + 0.98) / (HEAD_END + 0.98); // 침끝 0 → 머리 끝 1
    half = 0.012 + 0.155 * Math.pow(Math.max(0, u), 0.68);
  } else {
    const u = (y - HEAD_END) / (0.98 - HEAD_END); // 꼬리 시작 0 → 꼬리 끝 1
    half = 0.16 * Math.pow(Math.max(0, 1 - u), 1.15) + 0.004;
  }
  const aa = 0.035;
  const a = 1 - smooth(half - aa * 0.5, half + aa * 0.5, Math.abs(x));
  if (a <= 0.002) return [210, 236, 255, 0];
  const core = Math.max(0, 1 - Math.abs(x) / Math.max(0.001, half));
  if (y < HEAD_END) {
    // 은백 금속 침신: 가운데는 백옥처럼 밝고 가장자리는 은청
    const lum = 0.82 + 0.18 * core;
    return [Math.round(236 * lum), Math.round(246 * lum), Math.round(255 * lum), Math.round(a * 250)];
  }
  // 연옥/비취 독기 꼬리: 위로 갈수록 옅어지며 남는 잔상
  const u = (y - HEAD_END) / (0.98 - HEAD_END);
  const fade = Math.pow(Math.max(0, 1 - u), 0.9);
  const r = Math.round(112 + 58 * core);
  const g = 255;
  const b = Math.round(166 + 32 * core);
  return [r, g, b, Math.round(a * fade * 232)];
}

function paintCrescent(x, y) {
  // 오른쪽(+x)으로 볼록한 초승달 검기: 큰 원(+0.08)에서 안쪽 원(-0.16)을 뺀다.
  const dOut = Math.hypot(x - 0.08, y) - 0.82;
  const dIn = Math.hypot(x + 0.16, y) - 0.76;
  const insideOuter = 1 - smooth(-0.015, 0.015, dOut);
  const outsideInner = smooth(-0.015, 0.015, dIn);
  const a = insideOuter * outsideInner;
  if (a <= 0.001) return [255, 255, 255, 0];
  const thick = Math.max(0, Math.min(1, (dIn - dOut) / 0.26));
  const lum = 0.62 + 0.38 * thick;
  return [Math.round(238 * lum), Math.round(248 * lum), Math.round(255 * lum), Math.round(a * lum * 255)];
}

const TEXTURE_PAINTERS = {
  glow: paintGlow, petal: paintPetal, taiji: paintTaiji, needle: paintNeedle, crescent: paintCrescent,
  // 장풍 구체: 밝은 핵 + 둥근 충격 고리 + 바깥 잔광
  orb: (x, y) => {
    const r = Math.hypot(x, y);
    const core = Math.pow(Math.max(0, 1 - r / 0.42), 2.2) * 1.0;
    const haloT = Math.max(0, 1 - r / 0.98);
    const halo = Math.pow(haloT, 1.6) * 0.5;
    const ring = Math.exp(-(((r - 0.58) / 0.075) ** 2)) * 0.9;
    const a = Math.min(1, core + halo + ring);
    // 고리 쪽은 살짝 금빛, 핵은 흰빛
    const warm = Math.min(1, ring * 0.6 + haloT * 0.2);
    return [255, Math.round(252 - 22 * (1 - warm)), Math.round(244 - 46 * (1 - warm)), Math.round(a * 255)];
  },
};
export const VFX_TEXTURE_KINDS = Object.freeze(Object.keys(TEXTURE_PAINTERS));
export const VFX_TEXTURE_SIZES = Object.freeze({ glow: 64, petal: 64, taiji: 128, needle: 64, crescent: 64, orb: 64 });

/**
 * 절차적 텍스처 픽셀 생성(순수).
 * @returns {{ kind: string, size: number, width: number, height: number, data: Uint8Array }}
 */
export function generateVfxTexturePixels(kind, size) {
  const painter = TEXTURE_PAINTERS[kind];
  if (!painter) throw new Error(`martial-vfx.js: 알 수 없는 텍스처 종류 '${kind}'`);
  const n = size || VFX_TEXTURE_SIZES[kind] || 64;
  const data = new Uint8Array(n * n * 4);
  for (let py = 0; py < n; py++) {
    const y = ((py + 0.5) / n) * 2 - 1;
    for (let px = 0; px < n; px++) {
      const x = ((px + 0.5) / n) * 2 - 1;
      const [r, g, b, a] = painter(x, y);
      const o = (py * n + px) * 4;
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
    }
  }
  return { kind, size: n, width: n, height: n, data };
}

function makeTexture(kind) {
  const { data, size } = generateVfxTexturePixels(kind);
  let tex;
  if (typeof document !== "undefined" && document.createElement) {
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(size, size);
      img.data.set(data);
      ctx.putImageData(img, 0, 0);
      tex = new THREE.CanvasTexture(canvas);
    }
  }
  if (!tex) tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.flipY = false; // row 0 = 아래(v=0) — Canvas/DataTexture 동일 규약
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================
//  런타임
// ============================================================
const WAVE_STYLE = {
  qi_orb: { tex: "orb", size: 1.75 },
  staff_wave: { tex: "orb", size: 1.55 },
  qi_wave: { tex: "orb", size: 1.6 },
  demon_wave: { tex: "orb", size: 1.68 },
  sword_crescent: { tex: "crescent", size: 1.35 },
  blade_wave: { tex: "crescent", size: 1.28 },
  dart_wave: { tex: "crescent", size: 1.0 },
  taiji_wave: { tex: "taiji", size: 1.1 },
};

/**
 * 공용 무공 VFX 런타임 생성.
 * @param {THREE.Object3D} scene 루트 씬(또는 그룹)
 * @param {{ poolScale?: number }} [opts]
 */
export function createMartialVfx(scene, opts = {}) {
  if (typeof THREE === "undefined") throw new Error("martial-vfx.js: THREE 전역이 필요합니다.");
  if (!scene || typeof scene.add !== "function") throw new Error("martial-vfx.js: scene(Object3D)이 필요합니다.");

  const textures = {};
  for (const kind of VFX_TEXTURE_KINDS) textures[kind] = makeTexture(kind);

  const root = new THREE.Group();
  root.name = "martialVfx";
  scene.add(root);

  const additive = (extra) => new THREE.MeshBasicMaterial(Object.assign({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, fog: false, toneMapped: false,
  }, extra));
  // 태극 진법·태극 파동은 NormalBlending: 덧셈(additive)에서는 어두운 음(짙은 남청)이 날아가므로
  // 밝은 바닥·어두운 하늘 모두에서 음양(백옥 ↔ 남청)이 그대로 읽히게 일반 알파 블렌딩으로 그린다.
  const normal = (extra) => new THREE.MeshBasicMaterial(Object.assign({
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    side: THREE.DoubleSide, fog: false, toneMapped: false,
  }, extra));

  const unitPlane = () => new THREE.PlaneGeometry(1, 1);

  // ---- 파티클 InstancedMesh 3종 (풀링) ----
  const petalsMesh = new THREE.InstancedMesh(unitPlane(), additive({ map: textures.petal, opacity: 0.96 }), VFX_CAPS.petals);
  petalsMesh.name = "vfxPetals";
  const motesMesh = new THREE.InstancedMesh(unitPlane(), additive({ map: textures.glow, opacity: 1 }), VFX_CAPS.motes);
  motesMesh.name = "vfxMotes";
  const needlesMesh = new THREE.InstancedMesh(unitPlane(), additive({ map: textures.needle, opacity: 1 }), VFX_CAPS.needles);
  needlesMesh.name = "vfxNeedles";
  const instanced = [petalsMesh, motesMesh, needlesMesh];
  const white = new THREE.Color(0xffffff);
  for (const im of instanced) {
    im.frustumCulled = false;
    im.renderOrder = 20;
    im.matrixAutoUpdate = false;
    im.visible = false;
    for (let i = 0; i < im.count; i++) im.setColorAt(i, white);
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    root.add(im);
  }
  const prevCounts = { petals: 0, motes: 0, needles: 0 };

  // ---- 빌보드 오라 ----
  const auraMat = additive({ map: textures.glow, opacity: 0 });
  const auraMesh = new THREE.Mesh(unitPlane(), auraMat);
  auraMesh.name = "vfxAura"; auraMesh.renderOrder = 18; auraMesh.frustumCulled = false; auraMesh.visible = false;
  root.add(auraMesh);

  // ---- 사거리 가이드 아크 (바닥) ----
  const guideGeo = new THREE.RingGeometry(0.92, 1.0, 56, 1, -0.5, 1.0);
  const guideMat = additive({ opacity: 0 });
  const guideMesh = new THREE.Mesh(guideGeo, guideMat);
  guideMesh.name = "vfxRangeGuide"; guideMesh.renderOrder = 8; guideMesh.frustumCulled = false; guideMesh.visible = false;
  guideMesh.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, -Math.PI / 2, 0, "YXZ"));
  root.add(guideMesh);

  // ---- 충격파 링 풀 ----
  const ringGeo = new THREE.RingGeometry(0.8, 0.93, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < VFX_CAPS.rings; i++) {
    const m = new THREE.Mesh(ringGeo, additive({ opacity: 0 }));
    m.name = `vfxRing${i}`; m.renderOrder = 10; m.frustumCulled = false; m.visible = false;
    root.add(m); rings.push(m);
  }

  // ---- 슬래시 아크 풀 ----
  const arcGeo = new THREE.RingGeometry(0.66, 0.9, 32, 1, -1.0, 2.0);
  const arcs = [];
  for (let i = 0; i < VFX_CAPS.arcs; i++) {
    const m = new THREE.Mesh(arcGeo, additive({ opacity: 0 }));
    m.name = `vfxArc${i}`; m.renderOrder = 16; m.frustumCulled = false; m.visible = false;
    root.add(m); arcs.push(m);
  }

  // ---- 원거리 파동 풀 ----
  const waveGeo = unitPlane();
  const waves = [];
  for (let i = 0; i < VFX_CAPS.waves; i++) {
    const m = new THREE.Mesh(waveGeo, additive({ map: textures.crescent, opacity: 0 }));
    m.name = `vfxWave${i}`; m.renderOrder = 22; m.frustumCulled = false; m.visible = false;
    root.add(m); waves.push(m);
  }

  // ---- 태극 진법 풀 (바닥 1 + 전면 1) ----
  const sigils = [];
  const sigilGeo = unitPlane();
  for (let i = 0; i < VFX_CAPS.sigils; i++) {
    const m = new THREE.Mesh(sigilGeo, normal({ map: textures.taiji, opacity: 0 }));
    m.name = `vfxSigil${i}`; m.renderOrder = 12; m.frustumCulled = false; m.visible = false;
    root.add(m); sigils.push(m);
  }

  // ---- 임시 객체 ----
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _e = new THREE.Euler();
  const _c = new THREE.Color();
  const _bill = new THREE.Quaternion();
  const _invRoot = new THREE.Quaternion();
  const _spin = new THREE.Quaternion();
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0);

  const state = createVfxState();
  const cur = {
    profileId: "fist_qi", tier: 3, origin: [0, 0, 0], dir: [0, 0, 1],
    hits: [], duration: 2, time: 0, seed: 0, triggered: false,
  };
  let camera = opts.camera || null;
  let enabled = true;
  let autoPlaying = false; // trigger 후 step()으로 진행 중인지
  let lastStats = { drawCalls: 0, activeParticles: 0, triangles: 0, breakdown: { petals: 0, motes: 0, needles: 0, waves: 0, rings: 0, arcs: 0, sigils: 0 } };

  function hideAll() {
    for (const im of instanced) { im.visible = false; im.count = 1; im.setMatrixAt(0, _zeroM); }
    for (const m of rings) m.visible = false;
    for (const m of arcs) m.visible = false;
    for (const m of waves) m.visible = false;
    for (const m of sigils) m.visible = false;
    auraMesh.visible = false;
    guideMesh.visible = false;
    prevCounts.petals = prevCounts.motes = prevCounts.needles = 0;
  }

  function clearInstances(mesh, from, to) {
    for (let i = Math.max(0, from); i < to; i++) mesh.setMatrixAt(i, _zeroM);
  }

  function applyState(out, time) {
    // 빌보드 로컬 회전 = 루트 yaw 역회전 * 카메라 회전 (DOM/THREE 테스트에선 카메라 없으면 항등)
    if (camera) _bill.copy(camera.quaternion);
    else _bill.identity();
    _invRoot.setFromAxisAngle(Y_AXIS, -root.rotation.y);
    _bill.premultiply(_invRoot);

    let drawCalls = 0;

    // 1) 오라
    if (out.aura.active && out.aura.intensity > 0.004) {
      const sc = out.aura.size * (1 + 0.04 * Math.sin(time * 7));
      auraMesh.position.set(0, out.aura.y, 0.12);
      auraMesh.quaternion.copy(_bill);
      auraMesh.scale.setScalar(sc);
      auraMat.color.setHex(out.aura.hex);
      auraMat.opacity = Math.min(1, 0.24 * out.aura.intensity);
      auraMesh.visible = true; drawCalls++;
    } else auraMesh.visible = false;

    // 2) 사거리 가이드
    if (out.guide.visible && out.guide.opacity > 0.005) {
      guideMesh.position.set(0, VFX_ANCHORS.GROUND_Y + 0.004, 0);
      guideMesh.scale.set(out.guide.radius, out.guide.radius, out.guide.radius);
      guideMat.color.setHex(out.guide.hex);
      guideMat.opacity = out.guide.opacity;
      guideMesh.visible = true; drawCalls++;
    } else guideMesh.visible = false;

    // 3) 충격파 링
    for (let i = 0; i < rings.length; i++) {
      const m = rings[i];
      if (i < out.rings.count) {
        const it = out.rings.items[i];
        m.position.set(it.x, it.y, it.z);
        m.scale.setScalar(it.radius);
        m.material.color.setHex(it.hex);
        m.material.opacity = Math.min(1, it.opacity);
        m.visible = it.opacity > 0.004; if (m.visible) drawCalls++;
      } else m.visible = false;
    }

    // 4) 슬래시 아크
    for (let i = 0; i < arcs.length; i++) {
      const m = arcs[i];
      if (i < out.arcs.count && out.arcs.items[i].opacity > 0.004) {
        const it = out.arcs.items[i];
        m.position.set(it.x, it.y, it.z);
        m.scale.setScalar(it.scale);
        m.quaternion.setFromEuler(_e.set(-Math.PI / 2 + it.tilt, -Math.PI / 2, it.roll, "YXZ"));
        m.material.color.setHex(it.hex);
        m.material.opacity = Math.min(1, it.opacity);
        m.visible = true; drawCalls++;
      } else m.visible = false;
    }

    // 5) 원거리 파동 (검기 초승달 · 장풍 구체 · 태극 파동)
    for (let i = 0; i < waves.length; i++) {
      const m = waves[i];
      if (i < out.waves.count && out.waves.items[i].opacity > 0.004) {
        const it = out.waves.items[i];
        const style = WAVE_STYLE[it.kind] || WAVE_STYLE.qi_orb;
        m.material.map = textures[style.tex];
        m.material.color.setHex(it.hex);
        m.material.opacity = Math.min(1, it.opacity);
        // 태극 파동은 진법과 같은 음양 색을 살려야 하므로 일반 블렌딩, 나머지 검기·장풍은 additive 발광
        const waveBlend = it.kind === "taiji_wave" ? THREE.NormalBlending : THREE.AdditiveBlending;
        if (m.material.blending !== waveBlend) m.material.blending = waveBlend;
        const sc = style.size * it.scale;
        m.position.set(it.x, it.y, it.z);
        m.quaternion.copy(_bill).multiply(_spin.setFromAxisAngle(Z_AXIS, it.spin));
        m.scale.setScalar(sc);
        m.visible = true; drawCalls++;
      } else m.visible = false;
    }

    // 6) 태극 진법
    for (let i = 0; i < sigils.length; i++) {
      const m = sigils[i];
      if (i < out.sigils.count && out.sigils.items[i].opacity > 0.004) {
        const it = out.sigils.items[i];
        m.material.color.setHex(it.hex);
        m.material.opacity = Math.min(1, it.opacity);
        if (it.mode === "ground") {
          m.position.set(it.x, it.y, it.z);
          m.scale.setScalar(it.size);
          m.quaternion.setFromEuler(_e.set(-Math.PI / 2, it.spin, 0, "YXZ"));
        } else {
          m.position.set(it.x, it.y, it.z);
          m.scale.setScalar(it.size);
          _q.copy(_bill).multiply(_spin.setFromAxisAngle(Z_AXIS, it.spin));
          m.quaternion.copy(_q);
        }
        m.visible = true; drawCalls++;
      } else m.visible = false;
    }

    // 7) 꽃잎 인스턴스
    const fillInstanced = (mesh, bucket, prev, writer) => {
      const n = bucket.count;
      for (let i = 0; i < n; i++) writer(mesh, bucket.items[i], i);
      if (n < prev) clearInstances(mesh, n, prev);
      mesh.count = Math.max(n, 1); // count 0이면 아예 안 그리지만, 1로 두고 scale 0
      mesh.visible = n > 0;
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        drawCalls++;
      }
      return n;
    };

    prevCounts.petals = fillInstanced(petalsMesh, out.petals, prevCounts.petals, (mesh, it, i) => {
      _p.set(it.x, it.y, it.z);
      _q.setFromEuler(_e.set(it.tumble * 0.8, it.tumble * 0.35, it.spin, "XYZ")).premultiply(_bill);
      _s.set(it.size, it.size, it.size);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.setHex(it.hex).multiplyScalar(Math.min(1, it.opacity));
      mesh.setColorAt(i, _c);
    });
    prevCounts.motes = fillInstanced(motesMesh, out.motes, prevCounts.motes, (mesh, it, i) => {
      _p.set(it.x, it.y, it.z);
      _s.set(it.size, it.size, it.size);
      _m.compose(_p, _bill, _s);
      mesh.setMatrixAt(i, _m);
      _c.setHex(it.hex).multiplyScalar(Math.min(1, it.opacity));
      mesh.setColorAt(i, _c);
    });
    prevCounts.needles = fillInstanced(needlesMesh, out.needles, prevCounts.needles, (mesh, it, i) => {
      _p.set(it.x, it.y, it.z);
      _q.setFromEuler(_e.set(it.tilt, it.yaw, 0, "YXZ"));
      _s.set(it.length * 0.46, it.length, 1);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.setHex(it.hex).multiplyScalar(Math.min(1, it.opacity));
      mesh.setColorAt(i, _c);
    });

    const triangles =
      out.petals.count * 2 + out.motes.count * 2 + out.needles.count * 2 +
      out.waves.count * 2 + out.rings.count * 40 + out.arcs.count * 60 + out.sigils.count * 2 +
      2 + 56;
    lastStats = {
      drawCalls,
      activeParticles: out.petals.count + out.motes.count + out.needles.count,
      triangles,
      breakdown: {
        petals: out.petals.count, motes: out.motes.count, needles: out.needles.count,
        waves: out.waves.count, rings: out.rings.count, arcs: out.arcs.count, sigils: out.sigils.count,
        guide: out.guide.visible ? 1 : 0, aura: out.aura.active ? 1 : 0,
      },
      time: out.time,
      duration: out.duration,
      tier: out.tier,
      profileId: out.profileId,
      ranged: out.ranged || null,
    };
  }

  /**
   * VFX 재생 시작(또는 프로필/경지/타격 메타 교체).
   * @param {{ profile?: string|object, tier?: number, origin?: number[]|{x,y,z}, dir?: number[]|{x,y,z}, hits?: Array, duration?: number, time?: number, seed?: number|string }} o
   */
  function trigger(o = {}) {
    let profile = o.profile;
    if (typeof profile === "string") profile = getVfxProfile(profile) || resolveVfxProfile(profile, profile, "");
    if (!profile) profile = getVfxProfile("fist_qi");
    cur.profileId = profile.id;
    cur.tier = [1, 2, 3, 4].includes(Math.round(Number(o.tier))) ? Math.round(Number(o.tier)) : 1;
    const origin = o.origin || cur.origin;
    cur.origin = Array.isArray(origin) ? [origin[0] ?? 0, origin[1] ?? 0, origin[2] ?? 0] : [origin.x ?? 0, origin.y ?? 0, origin.z ?? 0];
    const dir = o.dir || cur.dir;
    cur.dir = Array.isArray(dir) ? [dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? 1] : [dir.x ?? 0, dir.y ?? 0, dir.z ?? 1];
    cur.hits = Array.isArray(o.hits) ? o.hits : cur.hits;
    cur.duration = Number.isFinite(o.duration) && o.duration > 0 ? o.duration : (Number.isFinite(cur.duration) && cur.duration > 0 ? cur.duration : 2);
    cur.seed = hashSeed(o.seed ?? profile.id);
    cur.time = Number.isFinite(o.time) ? o.time : 0;
    cur.triggered = true;
    autoPlaying = false;

    root.position.set(cur.origin[0], cur.origin[1], cur.origin[2]);
    root.rotation.set(0, Math.atan2(cur.dir[0], cur.dir[2]), 0);
    root.updateMatrixWorld(true);
    return updateToTime(cur.time, cur.duration, { hits: cur.hits });
  }

  /**
   * 특정 시점의 VFX 상태로 즉시 이동(스크럽·일시정지·배속·반복에 정확히 대응).
   * @param {number} time 초
   * @param {number} [duration] 클립 길이(초)
   * @param {{ hits?: Array }} [meta]
   * @returns {object} 이 시점의 순수 상태 버퍼(sampleVfxState 결과)
   */
  function updateToTime(time, duration, meta) {
    if (Number.isFinite(duration) && duration > 0) cur.duration = duration;
    if (meta && Array.isArray(meta.hits)) cur.hits = meta.hits;
    cur.time = Math.max(0, Math.min(cur.duration, Number.isFinite(time) ? time : 0));
    if (!enabled || !cur.triggered) {
      hideAll();
      lastStats = { drawCalls: 0, activeParticles: 0, triangles: 0, breakdown: { petals: 0, motes: 0, needles: 0, waves: 0, rings: 0, arcs: 0, sigils: 0, guide: 0, aura: 0 }, time: cur.time, duration: cur.duration, tier: cur.tier, profileId: cur.profileId, ranged: null };
      return state;
    }
    sampleVfxState(state, {
      profile: cur.profileId, tier: cur.tier, time: cur.time, duration: cur.duration, hits: cur.hits, seed: cur.seed,
    });
    applyState(state, cur.time);
    return state;
  }

  /** 실시간 누적 재생(본게임용). time이 클립 길이를 넘으면 마지막 프레임에 머문다. */
  function step(dt) {
    if (!cur.triggered) return state;
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    cur.time = Math.min(cur.duration, cur.time + d);
    autoPlaying = cur.time < cur.duration;
    return updateToTime(cur.time, cur.duration);
  }

  function setCamera(cam) { camera = cam || null; }
  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) {
      hideAll(); root.visible = false;
      lastStats = { drawCalls: 0, activeParticles: 0, triangles: 0, breakdown: { petals: 0, motes: 0, needles: 0, waves: 0, rings: 0, arcs: 0, sigils: 0, guide: 0, aura: 0 }, time: cur.time, duration: cur.duration, tier: cur.tier, profileId: cur.profileId, ranged: null };
    } else root.visible = true;
    return enabled;
  }
  function isEnabled() { return enabled; }
  function setTier(tier) { cur.tier = [1, 2, 3, 4].includes(Math.round(Number(tier))) ? Math.round(Number(tier)) : cur.tier; return cur.tier; }
  function setOrigin(origin, dir) {
    if (origin) cur.origin = Array.isArray(origin) ? [origin[0] ?? 0, origin[1] ?? 0, origin[2] ?? 0] : [origin.x ?? 0, origin.y ?? 0, origin.z ?? 0];
    if (dir) cur.dir = Array.isArray(dir) ? [dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? 1] : [dir.x ?? 0, dir.y ?? 0, dir.z ?? 1];
    root.position.set(cur.origin[0], cur.origin[1], cur.origin[2]);
    root.rotation.set(0, Math.atan2(cur.dir[0], cur.dir[2]), 0);
    root.updateMatrixWorld(true);
  }

  function stats() {
    return Object.assign({}, lastStats, { breakdown: Object.assign({}, lastStats.breakdown), enabled, triggered: cur.triggered, profile: cur.profileId, tier: cur.tier, time: cur.time, duration: cur.duration, playing: autoPlaying });
  }
  function current() {
    return { profile: cur.profileId, tier: cur.tier, time: cur.time, duration: cur.duration, hits: cur.hits, origin: [...cur.origin], dir: [...cur.dir], seed: cur.seed };
  }
  function rangedIndicator() { return getRangedIndicator(cur.profileId, cur.tier); }
  function dispose() {
    hideAll();
    root.removeFromParent();
    for (const im of instanced) { im.geometry.dispose(); im.material.dispose(); if (im.instanceColor) im.dispose?.(); }
    for (const m of [...rings, ...arcs, ...waves, ...sigils]) { if (!instanced.some((im) => im.geometry === m.geometry)) m.geometry.dispose(); m.material.dispose(); }
    ringGeo.dispose(); arcGeo.dispose(); guideGeo.dispose(); sigilGeo.dispose(); waveGeo.dispose();
    auraMesh.material.dispose();
    for (const t of Object.values(textures)) t.dispose();
  }

  hideAll();
  return {
    root, trigger, updateToTime, step, stats, current, rangedIndicator, setCamera, setEnabled, isEnabled, setTier, setOrigin, dispose,
    getState: () => state, cleaned: true,
  };
}

export { VFX_ANCHORS, WAVE_LIFE, normalizeHits };
