// wind.js — 바람에 흔들리는 식생·천·깃발용 공용 버텍스 스웨이
// 사용법:
//   import { applyWind, windMat, updateWind } from "./wind.js"
//   - applyWind(material, { amplitude, frequency, minY, maxY, cross })
//     재질의 <begin_vertex> 뒤에 월드 위치 위상 기반 2중 사인 스웨이를 주입한다.
//     position.y를 minY..maxY로 가중해 밑동은 고정하고 끝만 흔들리게 한다.
//     InstancedMesh는 instanceMatrix 위치로 인스턴스별 위상을 준다.
//   - windMat(color, opts): mat()과 같은 로우폴리 Phong 느낌의 공유 바람 재질
//   - updateWind(dt, strength): 메인 루프에서 한 번 호출해 공용 유니폼을 갱신
// 새 식생/천을 추가할 때는 이 모듈의 export만 쓰면 된다. 실제 셰이더 교체 시
// applyWind 내부 주입부만 바꾸면 호출부는 그대로 유지된다.

export const windUniforms = {
  time: { value: 0 },
  strength: { value: 1 },
};

export function updateWind(dt, strength = 1) {
  if (Number.isFinite(dt) && dt > 0) windUniforms.time.value += dt;
  windUniforms.strength.value = Math.max(0, Math.min(2.5, Number(strength) || 0));
}

const f4 = (v) => Number(v).toFixed(4);

// 재질에 바람 버텍스 변형을 주입한다. 같은 옵션 키는 셰이더 프로그램을 공유한다.
const windApplied = new WeakSet();
export function applyWind(material, opts = {}) {
  if (!material || windApplied.has(material)) return material;
  windApplied.add(material);
  if (material.userData?.wind && Object.prototype.hasOwnProperty.call(material, "onBeforeCompile"))
    return material;
  const amplitude = opts.amplitude ?? 0.12;
  const frequency = opts.frequency ?? 1.15;
  const minY = opts.minY ?? 0;
  const maxY = opts.maxY ?? 0.35;
  const cross = opts.cross ?? 0.55;
  const prevCompile = material.onBeforeCompile;
  material.userData.wind = { amplitude, frequency, minY, maxY, cross };
  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uWindTime = windUniforms.time;
    shader.uniforms.uWindStrength = windUniforms.strength;
    const splice = `
#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec4 windWorldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  #else
    vec4 windWorldPos = modelMatrix * vec4(transformed, 1.0);
  #endif
  float windPhase = windWorldPos.x * 0.37 + windWorldPos.z * 0.29;
  float windGust = sin(uWindTime * ${f4(frequency)} + windPhase)
    + 0.42 * sin(uWindTime * ${f4(frequency * 2.17)} + windPhase * 1.7 + 1.3);
  float windWeight = smoothstep(${f4(minY)}, ${f4(maxY)}, position.y);
  transformed.x += windGust * ${f4(amplitude)} * uWindStrength * windWeight;
  transformed.z += windGust * ${f4(amplitude * cross)} * uWindStrength * windWeight;
}`;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;");
    if (shader.vertexShader.includes("#include <begin_vertex>"))
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", splice);
  };
  material.customProgramCacheKey = () =>
    `wind:${f4(amplitude)}:${f4(frequency)}:${f4(minY)}:${f4(maxY)}:${f4(cross)}`;
  material.needsUpdate = true;
  return material;
}

const matCache = new Map();

// 나뭇잎·풀·천용 공유 바람 재질. 색과 스웨이 옵션이 같으면 같은 재질을 돌려쓴다.
export function windMat(color, opts = {}) {
  const vertex = !!opts.vertexColors;
  const amplitude = opts.amplitude ?? 0.12;
  const frequency = opts.frequency ?? 1.15;
  const minY = opts.minY ?? 0;
  const maxY = opts.maxY ?? 0.35;
  const cross = opts.cross ?? 0.55;
  const key = `${color}|${vertex ? 1 : 0}|${f4(amplitude)}|${f4(frequency)}|${f4(minY)}|${f4(maxY)}|${f4(cross)}`;
  if (!matCache.has(key)) {
    if (matCache.size > 600) matCache.clear();
    const m = new THREE.MeshPhongMaterial({
      color, flatShading: true, vertexColors: vertex, shininess: 7, specular: 0x1e1e26,
    });
    m.userData.sharedMat = true;
    applyWind(m, { amplitude, frequency, minY, maxY, cross });
    matCache.set(key, m);
  }
  return matCache.get(key);
}

export function windState() {
  return {
    time: windUniforms.time.value,
    strength: windUniforms.strength.value,
    materials: matCache.size,
  };
}
