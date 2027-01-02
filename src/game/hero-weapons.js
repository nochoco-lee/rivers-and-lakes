// hero-weapons.js — 주인공의 교체 무기(검 33종·도 24종·봉 20종·창 18종·기본 검·도·봉). 손/칼집 자리에 붙였다 떼는 강체 소품.
import { spline, sample, mix } from "./geom.js";
import { SkinBuilder } from "./hero-mesh.js";
import { SWORD_CATALOG, SWORD_BY_ID } from "./sword-catalog.js";
import { buildSwordGeometry, swordSlotMaterial } from "./sword-geometry.js";
import { DAO_CATALOG, DAO_BY_ID } from "./dao-catalog.js";
import { buildDaoGeometry } from "./dao-geometry.js";
import { STAFF_CATALOG, STAFF_BY_ID } from "./staff-catalog.js";
import { buildStaffGeometry } from "./staff-geometry.js";
import { SPEAR_CATALOG, SPEAR_BY_ID } from "./spear-catalog.js";
import { HIDDEN_WEAPON_BY_ID } from "./hidden-weapon-catalog.js";
import { buildSpearGeometry } from "./spear-geometry.js";

const PI = Math.PI, TAU = PI * 2;
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

// ---------- 무기 ----------
// 손에 든 것: 원점 = 손(그립 중심 0,0,0), 날은 +z (main 검 궤적과 같은 약속). 칼집: 원점 = 입구, 끝은 +z
export const WEAPONS = {
  sword: { length: 0.8, curve: 0, half: 0.024, scabbard: true },
  dao: { length: 0.72, curve: 0.075, half: 0.033, scabbard: true },
  staff: { staff: true },
  ...Object.fromEntries(SWORD_CATALOG.map((s) => [s.id, {
    length: s.bladeLen,
    totalLength: s.totalLength,
    curve: 0,
    half: s.half,
    scabbard: true,
    swordSpec: s,
  }])),
  ...Object.fromEntries(DAO_CATALOG.map((d) => [d.id, {
    length: d.bladeLen,
    totalLength: d.totalLength,
    curve: d.curve,
    half: d.half,
    scabbard: true,
    daoSpec: d,
  }])),
  ...Object.fromEntries(STAFF_CATALOG.map((s) => [s.id, {
    staff: true,
    totalLength: s.totalLength,
    staffSpec: s,
  }])),
  ...Object.fromEntries(SPEAR_CATALOG.map((s) => [s.id, {
    staff: true,
    spear: true,
    totalLength: s.totalLength,
    spearSpec: s,
  }])),
};
function hilt(b, kind, z0) { // 코등이·감은 자루·자루머리·수술
  const at = (z) => [0, 0, z0 + z];
  b.tube("leatherDark", [at(-0.092), at(0.05)], () => [0.0145, 0.019], { seg: 16, up: [1, 0, 0] });
  for (let i = 0; i < 11; i++) {
    const z = -0.08 + i * 0.0122;
    b.tube("sash", range(14, (t) => [Math.cos(t * TAU) * 0.0153, Math.sin(t * TAU) * 0.0198, z0 + z + Math.sin(t * TAU) * 0.004]),
      () => 0.0026, { seg: 5, caps: false, up: [0, 0, 1] });
  }
  b.tube("gold", [at(0.05), at(0.058), at(0.07), at(0.078)], (t, i) => [[0.02, 0.03], [0.022, kind === "dao" ? 0.052 : 0.07],
    [0.017, kind === "dao" ? 0.048 : 0.05], [0.012, 0.028]][Math.min(3, Math.max(0, Math.round(t * 3)))], { seg: 20 });
  b.ellipsoid("jade", [0.02, 0, z0 + 0.064], [0.006, 0.01, 0.01]);
  b.ellipsoid("jade", [-0.02, 0, z0 + 0.064], [0.006, 0.01, 0.01]);
  b.tube("gold", [at(-0.092), at(-0.105), at(-0.122), at(-0.13)], (t) => sample([[0, 0.017], [0.4, 0.026], [0.8, 0.022], [1, 0.007]], t)[0], { seg: 16 });
  b.tube("sash", [at(-0.128), [0, -0.035, z0 - 0.15], [0, -0.085, z0 - 0.158]], () => 0.0032, { seg: 6 });
  b.ellipsoid("gold", [0, -0.092, z0 - 0.158], [0.008, 0.008, 0.008]);
  b.tube("sash", [[0, -0.098, z0 - 0.158], [0, -0.15, z0 - 0.162], [0, -0.2, z0 - 0.165]], (t) => 0.006 + t * 0.013,
    { seg: 14, wave: (a) => 1 + 0.22 * Math.sin(a * 7) });
}
function makeSwordMaterial(def, envMap) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: def.roughness ?? 0.4,
    metalness: def.metalness ?? 0,
    side: THREE.DoubleSide,
  });
  m.color.setHex(def.color);
  if (THREE.ColorManagement?.legacyMode !== false) m.color.convertSRGBToLinear();
  if (envMap) {
    m.envMap = envMap;
    m.envMapIntensity = (def.metalness ?? 0) > 0.5 ? 1.25 : def.transparent ? 1.35 : 0.42;
  }
  if (def.transparent) {
    m.transparent = true;
    m.opacity = def.opacity ?? 0.78;
    m.depthWrite = true;
  }
  if (def.emissive != null) {
    m.emissive.setHex(def.emissive);
    if (THREE.ColorManagement?.legacyMode !== false) m.emissive.convertSRGBToLinear();
    m.emissiveIntensity = def.emissiveIntensity ?? 0.85;
  }
  m.userData.sharedMat = true;
  m.userData.glow = m.emissive.clone();
  m.userData.glowAmount = m.emissiveIntensity;
  return m;
}

function swordPartsToGroup(swordParts, spec, materials, groupName) {
  const g = new THREE.Group();
  g.name = groupName;
  const envMap = materials?.steel?.envMap || null;
  for (const [slot, p] of swordParts.parts) {
    if (!p.pos.length || !p.idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(p.nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(p.uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(p.col, 3));
    geo.setIndex(p.idx);
    geo.userData.shared = true;
    const mesh = new THREE.Mesh(geo, makeSwordMaterial(swordSlotMaterial(spec, slot), envMap));
    mesh.name = `${spec.id}_${slot}`;
    mesh.castShadow = !spec.bladeMat.transparent || slot !== "blade";
    mesh.receiveShadow = slot !== "glow";
    mesh.frustumCulled = false;
    mesh.userData.sharedAsset = true;
    g.add(mesh);
  }
  return g;
}

export function buildWeapon(materials, kind) {
  if (HIDDEN_WEAPON_BY_ID[kind]) throw new Error(`Hidden weapon is FX-only, not hand-attached: ${kind}`);
  const poleSpec = STAFF_BY_ID[kind] || SPEAR_BY_ID[kind];
  if (poleSpec) {
    const geom = STAFF_BY_ID[kind] ? buildStaffGeometry(poleSpec) : buildSpearGeometry(poleSpec);
    return {
      hand: swordPartsToGroup(geom.hand, poleSpec, materials, `${poleSpec.id}_hand`),
      stowed: swordPartsToGroup(geom.stowed, poleSpec, materials, `${poleSpec.id}_stowed`),
      sheathed: new THREE.Group(),
      back: true,
      meta: poleSpec,
    };
  }
  const spec = SWORD_BY_ID[kind] || DAO_BY_ID[kind];
  if (spec) {
    const geom = SWORD_BY_ID[kind] ? buildSwordGeometry(spec) : buildDaoGeometry(spec);
    return {
      hand: swordPartsToGroup(geom.hand, spec, materials, `${spec.id}_hand`),
      stowed: swordPartsToGroup(geom.stowed, spec, materials, `${spec.id}_stowed`),
      sheathed: swordPartsToGroup(geom.sheathed, spec, materials, `${spec.id}_sheathed`),
      back: false,
      meta: spec,
    };
  }
  const def = WEAPONS[kind];
  const made = (fill) => { const b = new SkinBuilder(); fill(b); const g = new THREE.Group(); g.add(...b.meshes(materials)); return g; };
  if (def.staff) {
    const pole = (z0, z1) => made((b) => {
      b.tube("wood", [[0, 0, z0], [0, 0, (z0 + z1) / 2], [0, 0, z1]], () => 0.019, { seg: 16 });
      for (const [a, c] of [[z0 - 0.01, z0 + 0.09], [z1 - 0.09, z1 + 0.01], [-0.11, -0.085], [0.085, 0.11]])
        b.tube("gold", [[0, 0, a], [0, 0, c]], () => 0.0225, { seg: 16 });
    });
    return { hand: pole(-0.62, 0.98), stowed: pole(-0.7, 0.9), sheathed: new THREE.Group(), back: true };
  }
  const center = (t) => -def.curve * t * t; // 도는 끝으로 갈수록 휜다
  const hand = made((b) => {
    hilt(b, kind, 0);
    const n = 24;
    const rows = range(n, (t) => {
      const z = 0.078 + t * def.length, tip = t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : 1;
      const w = def.half * (1 - t * 0.18) * tip + 0.0004, th = 0.0058 * (1 - t * 0.4) * tip + 0.0002, y = center(t);
      return [[0, y + w, z], [th * 0.55, y + w * 0.45, z], [th, y, z], [th * 0.55, y - w * 0.45, z], [0, y - w, z],
        [-th * 0.55, y - w * 0.45, z], [-th, y, z], [-th * 0.55, y + w * 0.45, z], [0, y + w, z]];
    });
    b.grid("steel", rows, { ref: (m) => [0, center((m[2] - 0.078) / def.length), m[2]] });
    for (const s of [-1, 1]) b.tube("lacquer", range(10, (t) => [s * (0.0056 - t * 0.0022), center(t * 0.72), 0.085 + t * 0.72 * def.length]),
      () => [0.0012, 0.0024], { seg: 6 });
  });
  const sheathPath = range(16, (t) => [0, center(t), t * (def.length + 0.03)]);
  const scabbard = () => made((b) => {
    b.tube("lacquer", sheathPath, (t) => [0.0145, (def.half + 0.01) * (1 - t * 0.15)], { seg: 20, up: [1, 0, 0] });
    for (const [t0, t1] of [[0, 0.07], [0.3, 0.335], [0.91, 1]])
      b.tube("gold", [t0, (t0 + t1) / 2, t1].map((t) => [0, center(t), t * (def.length + 0.034)]),
        () => [0.0172, (def.half + 0.0135) * (1 - t0 * 0.15)], { seg: 20 });
    b.tube("sash", [[0, def.half + 0.015, 0.22], [0, def.half + 0.045, 0.25], [0, def.half + 0.015, 0.29]], () => 0.005, { seg: 6 });
  });
  const stowed = scabbard(); // 칼집 (무기를 지니면 늘 허리에)
  const sheathed = made((b) => hilt(b, kind, -0.082)); // 꽂혀 있는 자루
  return { hand, stowed, sheathed, back: false };
}
