// hidden-weapons-fx.js — 초저폴리곤 투척 암기 12종 InstancedMesh 런타임 헬퍼.
// 장착/암기통 없이 경지별 발사체 수량에 맞춰 동적으로 여러 발을 1 draw call로 렌더링한다.
// 공통 좌표: 원점(0,0,0) = 중심, 비행 정면 방향 = +Z 통일.
// 정점색(COLOR_0)은 hidden-weapon-geometry.js 에서 선형 RGB 로 기록되므로 재질 color 는 0xffffff 로 유지한다.
import { HIDDEN_WEAPON_BY_ID } from "./hidden-weapon-catalog.js";
import { buildHiddenWeaponGeometry } from "./hidden-weapon-geometry.js";

const _geomCache = new Map();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3(1, 1, 1);
const _mat = new THREE.Matrix4();
const _forwardZ = new THREE.Vector3(0, 0, 1);

function _geometryKey(spec) {
  return `${spec.geometry}:${spec.length}:${spec.radius}:${spec.innerRatio || 0}`;
}

export function buildHiddenWeaponBufferGeometry(idOrSpec) {
  const spec = typeof idOrSpec === "string" ? HIDDEN_WEAPON_BY_ID[idOrSpec] : idOrSpec;
  if (!spec) throw new Error(`Unknown hidden weapon: ${idOrSpec}`);
  // 정점색(color)은 품목마다 다르므로 id 기준 캐시. (blood_flying_knife 는 flying_knife 와 동일 기하 토폴로지 공유)
  if (_geomCache.has(spec.id)) return _geomCache.get(spec.id);
  const raw = buildHiddenWeaponGeometry(spec);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(raw.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(raw.nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(raw.col, 3));
  g.setIndex(raw.idx);
  g.computeBoundingSphere();
  g.userData = { id: spec.id, geometryKey: _geometryKey(spec), triangles: raw.triangles };
  _geomCache.set(spec.id, g);
  return g;
}

export function createHiddenWeaponMaterial(idOrSpec, opts = {}) {
  const spec = typeof idOrSpec === "string" ? HIDDEN_WEAPON_BY_ID[idOrSpec] : idOrSpec;
  if (!spec) throw new Error(`Unknown hidden weapon: ${idOrSpec}`);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: spec.emissiveIntensity > 0 ? spec.emissive : 0x000000,
    emissiveIntensity: spec.emissiveIntensity || 0,
    side: spec.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    envMap: opts.envMap || null,
    envMapIntensity: opts.envMapIntensity ?? (spec.metalness > 0.5 ? 1.1 : 0.4),
  });
  if (THREE.ColorManagement?.legacyMode !== false) {
    mat.color.convertSRGBToLinear();
    if (mat.emissive) mat.emissive.convertSRGBToLinear();
  }
  return mat;
}

// items: Array<{ x, y, z, dx?, dy?, dz?, scale?, phase?, spin? }>
// dx/dy/dz 생략 시 기본 +Z 방향 비행.
export function createHiddenWeaponInstancedMesh(id, maxCount = 32, opts = {}) {
  const spec = HIDDEN_WEAPON_BY_ID[id];
  if (!spec) throw new Error(`Unknown hidden weapon: ${id}`);
  const geometry = buildHiddenWeaponBufferGeometry(spec);
  const material = createHiddenWeaponMaterial(spec, opts);
  const mesh = new THREE.InstancedMesh(geometry, material, maxCount);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = `hidden_fx_${spec.id}`;
  mesh.userData = {
    id: spec.id,
    flightAxis: "+Z",
    spinAxis: spec.spinAxis,
    spinSpeed: spec.spinSpeed,
    trailColor: spec.trailColor,
    triangles: geometry.userData.triangles,
  };

  function updateVolley(items, elapsed = 0) {
    const n = Math.min(maxCount, items ? items.length : 0);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      _pos.set(it.x || 0, it.y || 0, it.z || 0);
      if (it.dx != null || it.dy != null || it.dz != null) {
        _dir.set(it.dx || 0, it.dy || 0, it.dz == null ? 1 : it.dz);
        if (_dir.lengthSq() > 1e-8) {
          _dir.normalize();
          _quat.setFromUnitVectors(_forwardZ, _dir);
        } else {
          _quat.identity();
        }
      } else {
        _quat.identity();
      }
      const spinRate = (it.spin != null ? it.spin : spec.spinSpeed) * (it.spinBoost || 1);
      const angle = elapsed * spinRate + (it.phase || 0);
      if (spinRate !== 0) {
        if (spec.spinAxis === "z") {
          _euler.set(0, 0, angle);
        } else if (spec.spinAxis === "y") {
          _euler.set(0, angle, 0);
        } else if (spec.spinAxis === "tumbling") {
          _euler.set(angle * 0.7, angle, angle * 0.45);
        } else {
          _euler.set(0, 0, 0);
        }
        _spinQuat.setFromEuler(_euler);
        _quat.multiply(_spinQuat);
      }
      const s = it.scale == null ? 1 : it.scale;
      _scale.set(it.scaleX ?? s, it.scaleY ?? s, it.scaleZ ?? s); // scaleZ = 경지별 잔상 길이
      _mat.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _mat);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    material.dispose();
    // geometry 는 _geomCache 공유 캐시이므로 외부 clearHiddenWeaponGeometryCache() 에서 정리
  }

  return { mesh, spec, updateVolley, dispose };
}

export function clearHiddenWeaponGeometryCache() {
  for (const g of _geomCache.values()) g.dispose();
  _geomCache.clear();
}
