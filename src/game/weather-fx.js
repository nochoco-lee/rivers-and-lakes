// weather-fx.js — 날씨 파티클 연출 (비 줄기·눈송이·황사)
// 설계: docs/weather.md. 그래픽 파일(scene.js/textures.js/characters.js)은
// 건드리지 않고, scene 익스포트에 이 모듈의 파티클만 얹는다.
// 플레이어 주변 상자 안에서만 내리고 상자가 플레이어를 따라가므로
// 거점·야외 어디서든 같은 비용이다. 실내에서는 main이 sheltered로 끈다.
import { scene } from "./scene.js?v=202612271851";

const RAIN_COUNT = 520;   // 비 줄기 (LineSegments)
const FLAKE_COUNT = 700;  // 눈/황사 (Points 공용)
const BOX = 46, HEIGHT = 20;

let rainLines = null, flakes = null;
let fxTime = 0;
const rainSeed = [], flakeSeed = [];

function build() {
  // 비: 짧은 기울어진 선분. 점보다 빗줄기로 읽히고 등롱 빛에 반짝인다.
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position",
    new THREE.BufferAttribute(new Float32Array(RAIN_COUNT * 6), 3));
  rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({
    color: 0xbdd4e8, transparent: true, opacity: 0, depthWrite: false,
  }));
  rainLines.frustumCulled = false;
  scene.add(rainLines);
  for (let i = 0; i < RAIN_COUNT; i++)
    rainSeed.push({ x: Math.random(), y: Math.random(), z: Math.random(),
      speed: 17 + Math.random() * 7 });

  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute("position",
    new THREE.BufferAttribute(new Float32Array(FLAKE_COUNT * 3), 3));
  flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({
    color: 0xffffff, size: 0.16, transparent: true, opacity: 0,
    depthWrite: false, sizeAttenuation: true,
  }));
  flakes.frustumCulled = false;
  scene.add(flakes);
  for (let i = 0; i < FLAKE_COUNT; i++)
    flakeSeed.push({ x: Math.random(), y: Math.random(), z: Math.random(),
      fall: 0.7 + Math.random() * 1.1, sway: 0.5 + Math.random() * 1.3,
      ph: Math.random() * 6.28 });
}

/**
 * 매 프레임 호출 (main syncMeshes). effects.precip/precipRate가 양을 정하고,
 * night는 비 오는 밤 등롱 반짝임(불투명도 상향)에 쓴다.
 * sheltered(실내)면 파티클을 끈다 — 지붕 빗소리는 audio가 대신 낸다.
 */
export function updateWeatherFx(dt, playerPos, effects, night = 0, sheltered = false) {
  if (!rainLines) build();
  fxTime += dt;
  const t = fxTime;
  const rate = sheltered ? 0 : (effects?.precipRate || 0);

  // 비 줄기
  const rainOn = effects?.precip === "rain" && rate > 0.02;
  rainLines.visible = rainOn;
  if (rainOn) {
    const pos = rainLines.geometry.attributes.position;
    const n = Math.floor(RAIN_COUNT * Math.min(1, rate));
    rainLines.geometry.setDrawRange(0, n * 2);
    const slant = 0.14; // 바람에 기운 빗줄기
    for (let i = 0; i < n; i++) {
      const s = rainSeed[i];
      const y = HEIGHT - ((s.y * HEIGHT + t * s.speed) % HEIGHT);
      const x = playerPos.x + ((s.x * BOX + t * 2.2) % BOX) - BOX / 2;
      const z = playerPos.z + s.z * BOX - BOX / 2;
      pos.setXYZ(i * 2, x, playerPos.y + y, z);
      pos.setXYZ(i * 2 + 1, x - slant, playerPos.y + y - 0.85, z);
    }
    pos.needsUpdate = true;
    // 밤에는 등롱 빛을 받아 빗줄기가 더 또렷하다 (객잔 등롱 연출)
    rainLines.material.opacity = (0.32 + night * 0.3) * Math.min(1, rate + 0.25);
    rainLines.material.color.setHex(night > 0.5 ? 0xd8c8a8 : 0xbdd4e8);
  }

  // 눈송이 / 황사 모래
  const flakeKind = effects?.precip === "snow" || effects?.precip === "dust"
    ? effects.precip : null;
  flakes.visible = !!flakeKind && rate > 0.02;
  if (flakes.visible) {
    const pos = flakes.geometry.attributes.position;
    const n = Math.floor(FLAKE_COUNT * Math.min(1, rate));
    flakes.geometry.setDrawRange(0, n);
    const dust = flakeKind === "dust";
    for (let i = 0; i < n; i++) {
      const s = flakeSeed[i];
      const fall = dust ? s.fall * 0.35 : s.fall;
      const drift = dust ? 7.5 : 0.8; // 황사는 옆으로 몰아친다
      const y = HEIGHT - ((s.y * HEIGHT + t * fall) % HEIGHT);
      pos.setXYZ(i,
        playerPos.x + ((s.x * BOX + t * drift) % BOX) - BOX / 2 +
          Math.sin(t * s.sway + s.ph) * (dust ? 0.4 : 1.1),
        playerPos.y + y * (dust ? 0.55 : 1),
        playerPos.z + s.z * BOX - BOX / 2 +
          Math.cos(t * s.sway * 0.8 + s.ph) * 0.8);
    }
    pos.needsUpdate = true;
    flakes.material.color.setHex(dust ? 0xd8bc82 : 0xffffff);
    flakes.material.size = dust ? 0.11 : 0.17;
    flakes.material.opacity = (dust ? 0.55 : 0.85) * Math.min(1, rate + 0.2);
  }
}

/** 하네스/디버그용 현재 파티클 상태. */
export function weatherFxState() {
  return {
    built: !!rainLines,
    rainVisible: !!rainLines?.visible,
    rainOpacity: rainLines ? rainLines.material.opacity : 0,
    flakesVisible: !!flakes?.visible,
    flakeOpacity: flakes ? flakes.material.opacity : 0,
  };
}
