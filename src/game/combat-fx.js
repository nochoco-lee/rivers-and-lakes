// combat-fx.js — 타격 효과: 검 궤적과 맞는 순간의 섬광·불똥. 그리기 전용(게임 판정은 건드리지 않는다).
import { scene } from "./scene.js?v=202612290130";

// ---------- 검 궤적 ----------
const SAMPLES = 7, SUB = 4, COUNT = (SAMPLES - 1) * SUB + 1; // 낮은 프레임에서도 호가 둥글게 보간
const history = []; // [칼끝, 칼 중간] 월드 좌표, 최신이 앞
let trail = null;

function buildTrail() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
  const index = [];
  for (let i = 0; i < COUNT - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(index);
  trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  trail.frustumCulled = false;
  scene.add(trail);
}

// Catmull-Rom 보간
const curve = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** 매 프레임 호출. active 동안 칼날 자취를 쌓고, 끝나면 꼬리부터 사라진다 */
export function updateSwordTrail(sword, active) {
  if (active && sword && sword.visible) {
    sword.updateWorldMatrix(true, false);
    history.unshift([sword.localToWorld(new THREE.Vector3(0, 0, 0.83)), sword.localToWorld(new THREE.Vector3(0, 0, 0.48))]);
    if (history.length > SAMPLES) history.pop();
  } else if (history.length) history.pop();
  if (history.length < 2) { if (trail) trail.visible = false; return; }
  if (!trail) buildTrail();
  trail.visible = true;
  const pos = trail.geometry.attributes.position, col = trail.geometry.attributes.color, last = history.length - 1;
  const at = (i) => history[Math.max(0, Math.min(last, i))];
  for (let k = 0; k < COUNT; k++) {
    const u = Math.min(last, k / SUB), i = Math.min(last - 1, Math.floor(u)), t = u - i;
    for (let side = 0; side < 2; side++) {
      const p = [at(i - 1)[side], at(i)[side], at(i + 1)[side], at(i + 2)[side]];
      pos.setXYZ(k * 2 + side, ...["x", "y", "z"].map((c) => curve(p[0][c], p[1][c], p[2][c], p[3][c], t)));
      const fade = Math.pow(Math.max(0, 1 - k / (last * SUB)), 1.6) * (side ? 0.04 : 0.42);
      col.setXYZ(k * 2 + side, 0.75 * fade, 0.88 * fade, fade);
    }
  }
  pos.needsUpdate = col.needsUpdate = true;
}

// ---------- 타격 섬광·불똥 ----------
const SPARKS = 12, LIFE = 0.26;
const pool = []; // 재사용해 할당을 막는다
let flashMap = null, next = 0;

function glowTexture() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      // 가운데 핵 + 네 갈래 빛살
      const dx = Math.abs(x - 15.5) / 15.5, dy = Math.abs(y - 15.5) / 15.5;
      const glow = Math.pow(Math.max(0, 1 - r), 1.6), ray = Math.max(0, 1 - r) * Math.max(0, 1 - Math.min(dx, dy) * 9);
      const core = r < 0.22 ? 255 : 190; // 가운데는 흰빛
      data.set([255, core === 255 ? 255 : 225, core, Math.round(255 * Math.min(1, glow + ray))], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

function buildBurst() {
  const opts = { transparent: true, depthWrite: false, fog: false };
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, ...opts, depthTest: false }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 6), 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial(opts));
  lines.frustumCulled = false;
  scene.add(flash, lines);
  return { flash, lines, dirs: [], t: LIFE };
}

/** 맞은 자리(가슴 높이)에 섬광을 낸다 */
export function spawnHit(at, color = 0xffa01e) {
  if (!flashMap) flashMap = glowTexture();
  const b = pool.length < 6 ? (pool.push(buildBurst()), pool[pool.length - 1]) : pool[next++ % pool.length];
  b.t = 0;
  b.flash.position.set(at.x, at.y + 1.25, at.z);
  b.flash.material.color.setHex(color);
  b.lines.material.color.setHex(color);
  b.dirs = Array.from({ length: SPARKS }, () => {
    const a = Math.random() * Math.PI * 2, up = Math.random() * 1.4 - 0.4, v = 3 + Math.random() * 3;
    return [Math.cos(a) * v, up * v, Math.sin(a) * v];
  });
}

export function updateHitFx(dt) {
  for (const b of pool) {
    b.t += dt;
    const k = b.t / LIFE, live = k < 1;
    b.flash.visible = b.lines.visible = live;
    if (!live) continue;
    b.flash.scale.setScalar(0.8 + k * 1.2);
    b.flash.material.opacity = 1 - k * k;
    b.lines.material.opacity = 1 - k;
    const pos = b.lines.geometry.attributes.position, o = b.flash.position;
    b.dirs.forEach(([x, y, z], i) => {
      const head = b.t, tail = Math.max(0, b.t - 0.05), fall = (t) => y * t - 9 * t * t;
      pos.setXYZ(i * 2, o.x + x * head, o.y + fall(head), o.z + z * head);
      pos.setXYZ(i * 2 + 1, o.x + x * tail, o.y + fall(tail), o.z + z * tail);
    });
    pos.needsUpdate = true;
  }
}
