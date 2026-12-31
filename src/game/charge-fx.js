// charge-fx.js — 모으기 도약 기운 링/빛 (#5068)
// 플레이어 발밑에 차오르는 원형 기운 링(0→100%)과 만충 금빛 반짝임을 그린다.
// 보호 파일(hero-player.js 등)은 건드리지 않고, 씬에 전용 링 메시만 얹는다.
import { scene } from "./scene.js";

let ring = null, ringMat = null, halo = null, haloMat = null, disc = null, discMat = null;
let fxTime = 0;
const LOW = new THREE.Color(0x8fe0ff);   // 차지 초반: 연한 하늘빛
const FULL = new THREE.Color(0xffd75e);  // 만충: 금빛
const tmp = new THREE.Color();

function build() {
  const rg = new THREE.RingGeometry(0.40, 0.54, 44);
  rg.rotateX(-Math.PI / 2);
  ringMat = new THREE.MeshBasicMaterial({
    color: 0x8fe0ff, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  ring = new THREE.Mesh(rg, ringMat);
  ring.frustumCulled = false; ring.renderOrder = 5; ring.visible = false;
  scene.add(ring);

  const cg = new THREE.CircleGeometry(0.42, 44);
  cg.rotateX(-Math.PI / 2);
  discMat = new THREE.MeshBasicMaterial({
    color: 0x8fe0ff, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  disc = new THREE.Mesh(cg, discMat);
  disc.frustumCulled = false; disc.renderOrder = 4; disc.visible = false;
  scene.add(disc);

  // 만충 반짝임: 바깥으로 퍼지는 금빛 후광 고리
  const hg = new THREE.RingGeometry(0.62, 0.72, 44);
  hg.rotateX(-Math.PI / 2);
  haloMat = new THREE.MeshBasicMaterial({
    color: 0xffd75e, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  });
  halo = new THREE.Mesh(hg, haloMat);
  halo.frustumCulled = false; halo.renderOrder = 6; halo.visible = false;
  scene.add(halo);
}

/** 매 프레임 호출 (main.syncMeshes). charging=false면 즉시 숨긴다. */
export function updateJumpChargeFx(dt, p, progress, charging) {
  if (ring === null && typeof document === "undefined") return;
  if (!ring) {
    if (typeof THREE === "undefined") return;
    build();
  }
  if (!charging) {
    if (ring.visible) { ring.visible = disc.visible = halo.visible = false; }
    return;
  }
  fxTime += dt;
  const k = Math.max(0, Math.min(1, progress));
  const full = k >= 0.999; // 진행률 1.0 = 만충(0.55s)
  tmp.copy(LOW).lerp(FULL, k);
  const x = p.pos.x, y = p.pos.y + 0.06, z = p.pos.z;
  const pulse = full ? 0.86 + 0.14 * Math.sin(fxTime * 15) : 1;
  ring.visible = disc.visible = true;
  ring.position.set(x, y, z);
  disc.position.set(x, y, z);
  const s = 0.62 + 0.58 * k + (full ? 0.06 * Math.sin(fxTime * 15) : 0);
  ring.scale.set(s, 1, s);
  disc.scale.set(s, 1, s);
  ringMat.color.copy(tmp);
  discMat.color.copy(tmp);
  ringMat.opacity = 0.62 + 0.3 * k * pulse;
  discMat.opacity = 0.12 + 0.14 * k;
  halo.visible = full;
  if (full) {
    halo.position.set(x, y, z);
    const hs = 1 + 0.16 * ((fxTime * 1.8) % 1);
    halo.scale.set(hs, 1, hs);
    haloMat.opacity = 0.65 * (1 - ((fxTime * 1.8) % 1));
    haloMat.color.copy(FULL);
  }
}

/** 하네스/검증용 현재 상태. */
export function jumpChargeFxState() {
  return {
    built: !!ring,
    visible: !!(ring && ring.visible),
    progressColor: ringMat ? ringMat.color.getHexString() : null,
    opacity: ringMat ? ringMat.opacity : 0,
    haloVisible: !!(halo && halo.visible),
  };
}
