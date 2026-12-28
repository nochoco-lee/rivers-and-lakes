// post.js — high 품질 전용 후처리 (저해상도 블룸·비네트·컬러 그레이드)
// medium/low는 타깃을 만들지 않고 main.js의 직접 렌더 경로를 유지한다.
const SETTINGS = {
  sceneScale: 0.85,
  bloomScale: 0.35,
  bloomStrength: 0.62,
  threshold: 0.62,
  knee: 0.22,
  vignette: 0.24,
  saturation: 1.08,
  contrast: 1.04,
  warmth: 0.35,
};

let enabled = false;
let sceneRT = null, bloomA = null, bloomB = null;
let postScene = null, postCamera = null, quad = null;
let brightMat = null, blurMat = null, compositeMat = null;
const _size = new THREE.Vector2();
let state = {
  enabled: false, sceneWidth: 0, sceneHeight: 0, bloomWidth: 0, bloomHeight: 0,
  passes: 0, sceneScale: SETTINGS.sceneScale, bloomScale: SETTINGS.bloomScale,
  bloomStrength: SETTINGS.bloomStrength, threshold: SETTINGS.threshold,
  vignette: SETTINGS.vignette, saturation: SETTINGS.saturation,
};

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const brightShader = `
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  uniform float uKnee;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float w = smoothstep(uThreshold, uThreshold + uKnee, lum);
    gl_FragColor = vec4(c * w, 1.0);
  }
`;

const blurShader = `
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  uniform vec2 uDir;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb * 0.294;
    c += (texture2D(tDiffuse, vUv + uDir * 1.4).rgb +
          texture2D(tDiffuse, vUv - uDir * 1.4).rgb) * 0.235;
    c += (texture2D(tDiffuse, vUv + uDir * 3.3).rgb +
          texture2D(tDiffuse, vUv - uDir * 3.3).rgb) * 0.118;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const compositeShader = `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloomStrength;
  uniform float uVignette;
  uniform float uSaturation;
  uniform float uContrast;
  uniform float uWarmth;
  vec3 lin2srgb(vec3 c) {
    return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055,
               c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
  }
  void main() {
    vec3 base = texture2D(tScene, vUv).rgb;
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    vec3 col = base + bloom * uBloomStrength;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, uSaturation);
    col = (col - 0.5) * uContrast + 0.5;
    col *= mix(vec3(1.0), vec3(1.03, 1.0, 0.97), uWarmth);
    vec2 q = vUv - 0.5;
    float vig = smoothstep(0.22, 0.72, dot(q, q));
    col *= 1.0 - uVignette * vig;
    col = max(col, vec3(0.0));
    col = lin2srgb(col);
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

function makeTarget(w, h, depth) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    depthBuffer: depth, stencilBuffer: false,
  });
  rt.texture.generateMipmaps = false;
  return rt;
}

function ensureMaterials() {
  if (quad) return;
  postScene = new THREE.Scene();
  postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  postScene.add(quad);
  brightMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uThreshold: { value: SETTINGS.threshold },
      uKnee: { value: SETTINGS.knee },
    },
    vertexShader, fragmentShader: brightShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader, fragmentShader: blurShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null }, tBloom: { value: null },
      uBloomStrength: { value: SETTINGS.bloomStrength },
      uVignette: { value: SETTINGS.vignette },
      uSaturation: { value: SETTINGS.saturation },
      uContrast: { value: SETTINGS.contrast },
      uWarmth: { value: SETTINGS.warmth },
    },
    vertexShader, fragmentShader: compositeShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}

function disposeTargets() {
  if (sceneRT) { sceneRT.dispose(); sceneRT = null; }
  if (bloomA) { bloomA.dispose(); bloomA = null; }
  if (bloomB) { bloomB.dispose(); bloomB = null; }
  state.sceneWidth = 0; state.sceneHeight = 0;
  state.bloomWidth = 0; state.bloomHeight = 0;
}

export function configurePost(level) {
  const want = level === "high";
  if (!want && enabled) disposeTargets();
  enabled = want;
  state.enabled = enabled;
  return enabled;
}

export function isPostEnabled() {
  return enabled;
}

export function postState() {
  return { ...state };
}

// WebGL 컨텍스트 복원/복귀 시 옛 타깃·쿼드·셰이더를 버리고 다음 프레임에 재생성한다.
export function resetPostTargets() {
  disposeTargets();
  if (quad) {
    if (quad.geometry) quad.geometry.dispose();
    quad = null;
  }
  for (const mat of [brightMat, blurMat, compositeMat])
    if (mat) mat.dispose();
  brightMat = null; blurMat = null; compositeMat = null;
  postScene = null; postCamera = null;
  state.passes = 0;
}

function ensureTargets(renderer) {
  const pr = typeof renderer.getPixelRatio === "function" ? renderer.getPixelRatio() : 1;
  let cssW = Math.max(1, innerWidth), cssH = Math.max(1, innerHeight);
  if (typeof renderer.getSize === "function") {
    const s = renderer.getSize(_size);
    if (s && s.x > 0 && s.y > 0) { cssW = s.x; cssH = s.y; }
  }
  const fullW = Math.max(1, Math.floor(cssW * pr));
  const fullH = Math.max(1, Math.floor(cssH * pr));
  const sw = Math.max(1, Math.floor(fullW * SETTINGS.sceneScale));
  const sh = Math.max(1, Math.floor(fullH * SETTINGS.sceneScale));
  const bw = Math.max(1, Math.floor(fullW * SETTINGS.bloomScale));
  const bh = Math.max(1, Math.floor(fullH * SETTINGS.bloomScale));
  if (!sceneRT) {
    sceneRT = makeTarget(sw, sh, true);
    bloomA = makeTarget(bw, bh, false);
    bloomB = makeTarget(bw, bh, false);
  } else {
    if (sceneRT.width !== sw || sceneRT.height !== sh) sceneRT.setSize(sw, sh);
    if (bloomA.width !== bw || bloomA.height !== bh) bloomA.setSize(bw, bh);
    if (bloomB.width !== bw || bloomB.height !== bh) bloomB.setSize(bw, bh);
  }
  state.sceneWidth = sw; state.sceneHeight = sh;
  state.bloomWidth = bw; state.bloomHeight = bh;
}

function drawQuad(renderer, material, target) {
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(postScene, postCamera);
}

export function tryPostRender(renderer, scene, camera) {
  if (!enabled || !renderer || typeof renderer.setRenderTarget !== "function") return false;
  const info = renderer.info;
  const track = !!(info && info.render && typeof info.reset === "function");
  const prevAuto = track ? info.autoReset : true;
  try {
    ensureMaterials();
    ensureTargets(renderer);
    if (track) { info.autoReset = false; info.reset(); }
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    brightMat.uniforms.tDiffuse.value = sceneRT.texture;
    brightMat.uniforms.uThreshold.value = SETTINGS.threshold;
    brightMat.uniforms.uKnee.value = SETTINGS.knee;
    drawQuad(renderer, brightMat, bloomA);

    blurMat.uniforms.tDiffuse.value = bloomA.texture;
    blurMat.uniforms.uDir.value.set(1 / state.bloomWidth, 0);
    drawQuad(renderer, blurMat, bloomB);

    blurMat.uniforms.tDiffuse.value = bloomB.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / state.bloomHeight);
    drawQuad(renderer, blurMat, bloomA);

    compositeMat.uniforms.tScene.value = sceneRT.texture;
    compositeMat.uniforms.tBloom.value = bloomA.texture;
    compositeMat.uniforms.uBloomStrength.value = SETTINGS.bloomStrength;
    compositeMat.uniforms.uVignette.value = SETTINGS.vignette;
    compositeMat.uniforms.uSaturation.value = SETTINGS.saturation;
    compositeMat.uniforms.uContrast.value = SETTINGS.contrast;
    compositeMat.uniforms.uWarmth.value = SETTINGS.warmth;
    drawQuad(renderer, compositeMat, null);

    state.passes = 4;
  } catch {
    // 타깃/셰이더 실패 시 후처리를 끄고 main.js가 직접 렌더로 폴백하게 한다.
    try { renderer.setRenderTarget(null); } catch { /* 직접 렌더에서 다시 드러난다 */ }
    enabled = false;
    state.enabled = false;
    state.passes = 0;
    disposeTargets();
    return false;
  } finally {
    if (track) info.autoReset = prevAuto;
  }
  return true;
}
