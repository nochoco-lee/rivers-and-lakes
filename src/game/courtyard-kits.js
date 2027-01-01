// courtyard-kits.js — 거점 생활키트 3D 키트 (2026-12-29 거점 생활키트 1차+2차: 소림·항주)
// `courtyard` 레이아웃 요소의 kit 값(herb_garden · tea_pavilion · market_plaza · plum_archery · stele_shrine)에 따라
// 약초원·연단 마당 / 노천 다관·바둑 정자 / 저잣거리 노점 광장 / 경공 매화장·궁도 사대 / 석비림·기원 사당을 세운다.
// 배치 수치는 courtyard-kits-spec.js(순수 기하)가 계산하고, 여기서는 메시 생성·충돌 등록·
// 상호작용 지점 등록만 한다. 다른 거점도 레이아웃에 courtyard 요소만 넣으면 그대로 쓴다.
import { M, S } from "./state.js";
import { box, cyl, glowMat, label, mat, registerLantern, addVertexGradient, partToGeometry } from "./scene.js";
import { waterMat, scaleWaterUV } from "./water.js";
import { addCollider, addPlatform, addWaterZone } from "./physics.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { Part } from "./geom.js";
import { curvedRoof } from "./roof.js";
import { COURTYARD_STYLES, courtyardSpec } from "./courtyard-kits-spec.js";
import {
  climbTargetIndex, climbPoleVisualState, climbCourseWorld, PLUM_CLIMB_POLES, PLUM_CLIMB_SUMMIT_INDEX, PLUM_CLIMB_BELL,
  PLUM_CLIMB_SKY_BELL, PLUM_CLIMB_TIER_BELL_INDEX,
} from "./plum-climb.js";
import { HERB_ROUND, herbHash01 } from "./herb-gathering.js";

const DARK = 0x4a3826;

// 현재 청크 그룹(M.chunkGroup = 키트 그룹)에 바로 붙이는 짧은 헬퍼
const B = (w, h, d, c, x, y, z, kind = null) => box(w, h, d, c, x, y, z, M.chunkGroup, kind);
const C = (rt, rb, h, c, x, y, z, seg = 10, kind = null) => cyl(rt, rb, h, c, x, y, z, M.chunkGroup, seg, kind);

function cone(r, h, seg, color, bottom = 0.72, top = 1.06) {
  const geo = addVertexGradient(new THREE.ConeGeometry(r, h, seg), bottom, top);
  return new THREE.Mesh(geo, mat(color, true));
}
function sph(r, ws, hs, color) {
  const geo = addVertexGradient(new THREE.SphereGeometry(r, ws, hs), 0.74, 1.06);
  return new THREE.Mesh(geo, mat(color, true));
}
function put(mesh, x, y, z, parent) {
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}

// ── 캔버스 글씨·아이콘 텍스처 (마당 표지판 · 기점 표석 · 석비 비문) ──────
const _courtTexCache = new Map();
const KFONT = "'Malgun Gothic','Noto Sans KR',sans-serif";
function courtyardCanvasTex(key, w, h, draw) {
  let tex = _courtTexCache.get(key);
  if (tex) return tex;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const c = cv.getContext("2d");
  if (c) draw(c, w, h);
  tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8; tex.encoding = THREE.sRGBEncoding;
  // 2026-12-31 텍스처 복구: 백그라운드에서 비워진 캔버스를 새 캔버스에 다시 그린다.
  tex.userData.repaintCanvas = () => {
    const cv2 = document.createElement("canvas"); cv2.width = w; cv2.height = h;
    const c2 = cv2.getContext("2d");
    if (c2) draw(c2, w, h);
    tex.image = cv2; tex.needsUpdate = true;
  };
  _courtTexCache.set(key, tex);
  return tex;
}
function canvasPlate(tex, w, h) {
  const m = new THREE.MeshPhongMaterial({ map: tex, shininess: 8 });
  m.userData.sharedMat = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.userData.sharedAsset = true;
  return mesh;
}
/** 키트 상징 아이콘 (캔버스 벡터 — 글꼴 의존 없음) */
function drawKitIcon(c, kit, cx, cy, r, styleKey) {
  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
  const styleDef = COURTYARD_STYLES[styleKey] || COURTYARD_STYLES.jiangnan;
  c.fillStyle = styleDef.iconBg || (styleKey === "shaolin" ? "#7d2f22" : "#22434c"); c.fill();
  c.lineWidth = 6; c.strokeStyle = "#d9b13d"; c.stroke();
  c.translate(cx, cy); c.scale(r / 60, r / 60);
  if (kit === "herb_garden") {
    c.strokeStyle = "#8fd07a"; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 42); c.lineTo(0, -8); c.stroke();
    c.fillStyle = "#7fc06a";
    for (const [dx, dy, rot] of [[-22, 6, -0.7], [22, 6, 0.7], [-18, -20, -0.5], [18, -20, 0.5]]) {
      c.save(); c.translate(dx, dy); c.rotate(rot);
      c.beginPath(); c.ellipse(0, 0, 10, 22, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.fillStyle = "#f5a8c8";
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * 9, -34 + Math.sin(a) * 9, 8, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = "#ffd75e"; c.beginPath(); c.arc(0, -34, 6, 0, Math.PI * 2); c.fill();
  } else if (kit === "tea_pavilion") {
    c.fillStyle = "#e8dcc0";
    c.beginPath(); c.ellipse(0, 10, 32, 24, 0, 0, Math.PI * 2); c.fill();
    c.fillRect(-14, -20, 28, 8);
    c.beginPath(); c.arc(0, -22, 7, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#e8dcc0"; c.lineWidth = 7; c.lineCap = "round";
    c.beginPath(); c.moveTo(-32, 2); c.quadraticCurveTo(-52, 0, -44, -18); c.stroke();
    c.beginPath(); c.arc(34, 8, 18, -1.2, 1.2); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 4;
    for (const ox of [-10, 10]) { c.beginPath(); c.moveTo(ox, -36); c.quadraticCurveTo(ox + 8, -46, ox, -54); c.stroke(); }
  } else if (kit === "market_plaza") {
    c.fillStyle = "#ffb04a";
    c.beginPath(); c.ellipse(0, 2, 26, 30, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#b5372a"; c.fillRect(-16, -34, 32, 8); c.fillRect(-14, 28, 28, 8);
    c.strokeStyle = "#d9b13d"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-8, 36); c.lineTo(-8, 50); c.moveTo(0, 36); c.lineTo(0, 54); c.moveTo(8, 36); c.lineTo(8, 50); c.stroke();
    c.strokeStyle = "rgba(255,240,180,.9)"; c.lineWidth = 3;
    for (const a of [-0.9, 0, 0.9]) { c.beginPath(); c.moveTo(Math.sin(a) * 36, 2 - Math.cos(a) * 22 - 12); c.lineTo(Math.sin(a) * 44, 2 - Math.cos(a) * 26 - 16); c.stroke(); }
  } else if (kit === "plum_archery") {
    c.fillStyle = "#f3a6c0";
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2; c.beginPath(); c.arc(Math.cos(a) * 19, Math.sin(a) * 19 - 10, 14, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = "#ffd75e"; c.beginPath(); c.arc(0, -10, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#c9a05a"; c.fillRect(-34, 28, 15, 26); c.fillRect(24, 22, 15, 32);
    c.fillStyle = "#b5372a"; c.fillRect(-34, 34, 15, 5); c.fillRect(24, 28, 15, 5);
    c.strokeStyle = "#e8dcc0"; c.lineWidth = 4;
    c.beginPath(); c.arc(20, 34, 17, -0.9, 0.9); c.stroke();
    c.beginPath(); c.moveTo(27, 19); c.lineTo(27, 49); c.stroke();
  } else {
    c.fillStyle = "#d8d2c2";
    c.beginPath(); c.moveTo(-20, 46); c.lineTo(-20, -18); c.quadraticCurveTo(-20, -36, 0, -36); c.quadraticCurveTo(20, -36, 20, -18); c.lineTo(20, 46); c.closePath(); c.fill();
    c.fillStyle = "#9a9690"; c.fillRect(-28, 42, 56, 10);
    c.strokeStyle = "#4a3826"; c.lineWidth = 4; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, -24); c.lineTo(0, 10); c.moveTo(-9, -18); c.lineTo(-9, 4); c.moveTo(9, -18); c.lineTo(9, 4); c.stroke();
    c.strokeStyle = "rgba(255,235,190,.85)"; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-30, 36); c.quadraticCurveTo(-36, 26, -30, 16); c.moveTo(-34, 38); c.quadraticCurveTo(-42, 24, -34, 10); c.stroke();
  }
  c.restore();
}
function courtyardSignTex(spec) {
  return courtyardCanvasTex(`courtsign|${spec.kit}|${spec.name}|${spec.style}`, 512, 256, (c, W, H) => {
    c.fillStyle = "#4e321c"; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) {
      c.fillStyle = `rgba(${110 + (i % 4) * 14},${74 + (i % 3) * 10},40,${0.1 + (i % 5) * 0.025})`;
      c.fillRect(0, (i * 17) % H, W, 2);
    }
    c.fillStyle = "#f4e8cc"; c.fillRect(12, 12, W - 24, H - 24);
    c.strokeStyle = "#c9a24a"; c.lineWidth = 7; c.strokeRect(13, 13, W - 26, H - 26);
    c.strokeStyle = "rgba(110,78,36,.6)"; c.lineWidth = 2; c.strokeRect(27, 27, W - 54, H - 54);
    c.fillStyle = "#b5372a";
    for (const [x, y] of [[36, 36], [W - 36, 36], [36, H - 36], [W - 36, H - 36]]) {
      c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill();
    }
    drawKitIcon(c, spec.kit, 96, H / 2, 56, spec.style);
    const name = String(spec.name || "생활 마당").trim();
    const chars = [...name];
    const maxW = 268, cx0 = 336;
    c.textAlign = "center"; c.textBaseline = "middle";
    const setFont = (s) => { c.font = `900 ${s}px ${KFONT}`; };
    const fitSize = (t, max, start) => {
      let s = start; setFont(s);
      while (c.measureText(t).width > max && s > 24) { s -= 4; setFont(s); }
      return s;
    };
    const drawInk = (t, x, y) => {
      c.fillStyle = "rgba(255,255,255,.55)"; c.fillText(t, x + 2, y + 3);
      c.fillStyle = "#2a190c"; c.fillText(t, x, y);
    };
    setFont(64);
    if (c.measureText(name).width <= maxW) {
      const s = fitSize(name, maxW, 66); setFont(s); drawInk(name, cx0, H / 2 + 2);
    } else {
      let cut = -1;
      for (let i = 0; i < chars.length; i++) if (chars[i] === " ") cut = i;
      let a, b;
      if (cut > 0 && cut < chars.length - 1) {
        a = chars.slice(0, cut).join("").trim(); b = chars.slice(cut + 1).join("").trim();
      } else {
        const m = Math.ceil(chars.length / 2); a = chars.slice(0, m).join(""); b = chars.slice(m).join("");
      }
      const s = Math.min(fitSize(a, maxW, 58), fitSize(b, maxW, 58)); setFont(s);
      drawInk(a, cx0, H / 2 - s * 0.55); drawInk(b, cx0, H / 2 + s * 0.55);
    }
    c.fillStyle = "#b5372a";
    c.beginPath();
    if (c.roundRect) c.roundRect(W - 74, H - 68, 42, 42, 5); else c.rect(W - 74, H - 68, 42, 42);
    c.fill();
    c.fillStyle = "#f4e8cc";
    c.beginPath(); c.moveTo(W - 53, H - 60); c.lineTo(W - 42, H - 47); c.lineTo(W - 53, H - 34); c.lineTo(W - 64, H - 47); c.closePath(); c.fill();
  });
}
function steleTex(text, styleKey, seed = 0) {
  return courtyardCanvasTex(`stele|${text}|${styleKey}|${seed}`, 256, 512, (c, W, H) => {
    const styleDef = COURTYARD_STYLES[styleKey] || COURTYARD_STYLES.jiangnan;
    c.fillStyle = styleDef.steleBg || (styleKey === "shaolin" ? "#cfc4a8" : "#cfcac0"); c.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      const a = 0.05 + ((i * 7) % 5) * 0.02;
      c.fillStyle = i % 3 ? `rgba(60,52,40,${a})` : `rgba(255,255,255,${a})`;
      c.fillRect((i * 53 + seed * 17) % W, (i * 89 + seed * 31) % H, 2 + (i % 3) * 2, 14 + (i % 4) * 10);
    }
    c.strokeStyle = "rgba(70,60,45,.55)"; c.lineWidth = 6; c.strokeRect(14, 14, W - 28, H - 28);
    const chars = [...text];
    const fs = Math.min(72, Math.floor((H - 96) / Math.max(1, chars.length)));
    c.font = `900 ${fs}px ${KFONT}`; c.textAlign = "center"; c.textBaseline = "middle";
    chars.forEach((ch, i) => {
      const y = 54 + fs * (i + 0.52);
      c.fillStyle = "rgba(255,255,255,.55)"; c.fillText(ch, W / 2 + 2, y + 3);
      c.fillStyle = "#26221c"; c.fillText(ch, W / 2, y);
    });
    c.fillStyle = "rgba(165,46,36,.85)"; c.fillRect(W - 60, H - 60, 34, 34);
    c.fillStyle = "rgba(240,230,205,.9)"; c.fillRect(W - 53, H - 53, 20, 20);
  });
}
/** 마당 표지판: 나무 기둥 + 서예 글씨·키트 아이콘 판 + 작은 기와 처마 (5종 키트 공통) */
function drawCourtyardSign(lx, lz, style, spec, g) {
  B(0.94, 0.16, 0.5, style.stoneDark, lx, 0.08, lz, "stone");
  C(0.06, 0.075, 2.26, style.wood, lx, 1.13, lz, 8);
  B(1.16, 0.6, 0.1, style.woodDark, lx, 1.9, lz + 0.01);
  B(1.08, 0.52, 0.05, style.wood, lx, 1.9, lz + 0.07);
  const plate = canvasPlate(courtyardSignTex(spec), 1.02, 0.5);
  plate.position.set(lx, 1.9, lz + 0.1); g.add(plate);
  const roofG = new THREE.Group(); roofG.position.set(lx, 0, lz); g.add(roofG);
  tiledRoof(1.42, 0.56, 2.24, 2.56, 0.17, style.roof, roofG,
    { cols: 4, rows: 2, rafters: false, ribGap: 0.42, lift: 0.1 });
}
/** 기와 지붕 한 채 (roof.js curvedRoof) — 처마 높이 eaveY, 용마루 ridgeY (로컬 y). */
function tiledRoof(W, D, eaveY, ridgeY, over, color, parent, opts = {}) {
  const tile = new Part(), wood = new Part();
  curvedRoof(tile, wood, {
    W, D, eaveY, ridgeY, over, lift: opts.lift ?? 0.32, ribGap: opts.ribGap ?? 0.52,
    ribSteps: 3, cols: opts.cols ?? 8, rows: opts.rows ?? 5, ribR: 0.085,
    rafters: opts.rafters !== false, beasts: false,
  });
  // hub-templates.tileColor 와 같은 기와 밝힘 (어두운 팔레트도 골이 읽히게)
  const lift = (sh) => Math.round(((color >> sh) & 255) + (255 - ((color >> sh) & 255)) * 0.14) << sh;
  const tileHex = (lift(16) | lift(8) | lift(0)) >>> 0;
  const out = [];
  for (const [part, c] of [[tile, tileHex], [wood, 0xffffff]]) {
    const geo = partToGeometry(part);
    const m = new THREE.MeshPhongMaterial({ color: c, vertexColors: true, shininess: 12, specular: 0x202028 });
    m.userData.sharedMat = true;
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); out.push(mesh);
  }
  return out;
}

/** 석등 (등불은 registerLantern → 밤에 빛난다) */
function stoneLantern(lx, lz, style) {
  C(0.3, 0.38, 0.2, style.stoneDark, lx, 0.1, lz, 10, "stone");
  C(0.1, 0.14, 1.05, style.stone, lx, 0.72, lz, 10, "stone");
  B(0.52, 0.12, 0.52, style.stoneDark, lx, 1.31, lz);
  const lamp = B(0.36, 0.4, 0.36, 0xffd9a0, lx, 1.57, lz);
  lamp.material = glowMat(0xffd9a0, 0.85);
  registerLantern(lamp, 0xffa050, 1.3, 13);
  B(0.58, 0.1, 0.58, style.stoneDark, lx, 1.83, lz);
  put(cone(0.48, 0.3, 4, style.roof), lx, 2.02, lz, M.chunkGroup).rotation.y = Math.PI / 4;
  return lamp;
}

/** 대나무 한 포기 (8대 + 밑동 풀) */
function bambooClump(lx, lz, style, seed = 1) {
  let h = (Math.round(lx * 10) * 374761393 + Math.round(lz * 10) * 668265263 + seed * 2246822519) >>> 0;
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  for (let i = 0; i < 8; i++) {
    const bx = (rnd() - 0.5) * 1.5, bz = (rnd() - 0.5) * 1.5, bh = 3.6 + rnd() * 2.2;
    const lean = (rnd() - 0.5) * 0.1;
    C(0.045, 0.07, bh, i % 2 ? 0x4e9a4e : 0x57a857, lx + bx, bh / 2, lz + bz, 7).rotation.z = lean;
    for (let k = 1; k < 4; k++)
      C(0.065, 0.065, 0.05, 0x3e7a3e, lx + bx, (bh / 4) * k, lz + bz, 7);
    for (let k = 0; k < 2; k++) {
      const leaf = cone(0.2, 1.4, 6, k % 2 ? style.leaf : style.leaf2);
      const a = k * 2.1 + i * 0.9;
      leaf.position.set(lx + bx + Math.cos(a) * 0.5, bh - 0.3 - k * 0.5, lz + bz + Math.sin(a) * 0.5);
      leaf.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
      leaf.castShadow = true; M.chunkGroup.add(leaf);
    }
  }
  const mound = sph(0.8, 10, 6, 0x6a7a4a);
  mound.scale.y = 0.32; mound.position.set(lx, 0.08, lz); M.chunkGroup.add(mound);
}

/** 약초 포기 한 개 (kind: leaf | flower | amber) */
function herbPlant(lx, ly, lz, kind, style, seed) {
  let h = (Math.round(lx * 31) * 2654435761 + Math.round(lz * 17) * 40503 + seed * 97) >>> 0;
  const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
  const n = 4 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const leaf = cone(0.11 + rnd() * 0.05, 0.34 + rnd() * 0.22, 5, kind === "leaf" ? style.leaf : style.leaf2);
    leaf.position.set(lx + Math.cos(a) * 0.12, ly + 0.2, lz + Math.sin(a) * 0.12);
    leaf.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    leaf.castShadow = true; M.chunkGroup.add(leaf);
  }
  C(0.025, 0.03, 0.36, kind === "amber" ? style.amber : style.leaf2, lx, ly + 0.24, lz, 6);
  if (kind === "flower" || kind === "amber") {
    const c = kind === "flower" ? (seed % 2 ? style.flowerA : style.flowerB) : style.amber;
    const bloom = sph(kind === "flower" ? 0.1 : 0.08, 7, 5, c);
    bloom.position.set(lx, ly + 0.45, lz); M.chunkGroup.add(bloom);
    if (kind === "flower") {
      const core = sph(0.045, 6, 4, 0xf6e27a);
      core.position.set(lx, ly + 0.52, lz); M.chunkGroup.add(core);
    }
  }
}

// ── 바닥 포장 + 길 연결 ─────────────────────────────────────────
function drawGround(spec, style) {
  const pv = spec.paving;
  const lx = pv.x - spec.cx, lz = pv.z - spec.cz;
  const slab = B(pv.w, 0.07, pv.d, style.paving, lx, 0.035, lz, "paving");
  tagOccluderMesh(slab, "never"); slab.castShadow = false;
  for (const s of [-1, 1]) {
    tagOccluderMesh(B(pv.w + 0.26, 0.1, 0.26, style.pavingEdge, lx, 0.05, lz + s * (pv.d / 2 + 0.13)), "never").castShadow = false;
    tagOccluderMesh(B(0.26, 0.1, pv.d + 0.26, style.pavingEdge, lx + s * (pv.w / 2 + 0.13), 0.05, lz), "never").castShadow = false;
  }
  for (const c of spec.paths) {
    const clx = c.x - spec.cx, clz = c.z - spec.cz;
    const alongX = c.w >= c.d;
    const m = B(c.w, 0.06, c.d, style.paving, clx, 0.03, clz, "paving");
    tagOccluderMesh(m, "never"); m.castShadow = false;
    for (const s of [-1, 1]) {
      const e = alongX
        ? B(c.w, 0.085, 0.2, style.pavingEdge, clx, 0.042, clz + s * (c.d / 2 - 0.1))
        : B(0.2, 0.085, c.d, style.pavingEdge, clx + s * (c.w / 2 - 0.1), 0.042, clz);
      tagOccluderMesh(e, "never"); e.castShadow = false;
    }
  }
}

function addNameLabel(spec) {
  if (!spec.name) return;
  const lb = label(spec.name, "#ffd75e");
  lb.position.set(spec.label.x - spec.cx, spec.label.y - spec.by, spec.label.z - spec.cz);
  lb.scale.set(spec.label.scale[0], spec.label.scale[1], 1);
  lb.userData.keepWithAsset = true;
  M.chunkGroup.add(lb);
}

// ── Kit 1: 약초원 · 연단 마당 ────────────────────────────────────
/** 대형 약초농장 중앙 석정(石井): 팔각 돌테두리·수면·나무 우물틀·기와 지붕·도르래·두레박·물안개 */
function drawGrandWell(spec, style, g) {
  const c = spec.colliders.find((k) => k.kind === "well");
  if (!c) return;
  const lx = c.x - spec.cx, lz = c.z - spec.cz;
  // 팔각 석정 테두리 + 물속
  C(1.12, 1.2, 0.58, style.stoneDark, lx, 0.29, lz, 8, "stone");
  C(1.02, 1.1, 0.14, style.stone, lx, 0.68, lz, 8, "stone");
  C(0.92, 0.96, 0.06, 0x2e4a54, lx, 0.7, lz, 16);
  // 물수면 (물결 텍스처)
  const wm = new THREE.Mesh(new THREE.CircleGeometry(0.86, 24), waterMat(style.water, { opacity: 0.92 }));
  wm.rotation.x = -Math.PI / 2; wm.position.set(lx, 0.74, lz); wm.receiveShadow = true;
  tagOccluderMesh(wm, "never"); g.add(wm);
  // 잔잔한 물빛 (연꽃잎 같은 광점)
  for (const [ox, oz, rr, col] of [[-0.32, 0.18, 0.13, 0xfff0c0], [0.28, -0.22, 0.1, 0xd9f7ff], [0.05, 0.36, 0.09, 0xfff0c0]]) {
    const gl = sph(rr, 8, 5, col); gl.material = glowMat(col, 0.55); gl.scale.y = 0.2;
    gl.position.set(lx + ox, 0.78, lz + oz); g.add(gl);
  }
  // 나무 우물틀: 기둥 4 · 두리목 · 작은 기와 지붕 · 도르래·두레박
  for (const [sx, sz] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]]) {
    B(0.14, 2.3, 0.14, style.wood, lx + sx, 1.15, lz + sz);
    B(0.24, 0.16, 0.24, style.stoneDark, lx + sx, 0.08, lz + sz);
  }
  for (const sz of [-0.86, 0.86]) B(1.86, 0.12, 0.12, style.woodDark, lx, 2.26, lz + sz);
  for (const sx of [-0.86, 0.86]) B(0.12, 0.12, 1.86, style.woodDark, lx + sx, 2.26, lz);
  const roofG = new THREE.Group(); roofG.position.set(lx, 0, lz); g.add(roofG);
  tiledRoof(2.7, 2.3, 2.34, 3.02, 0.28, style.roof, roofG, { cols: 6, rows: 4, rafters: true, ribGap: 0.44, lift: 0.22 });
  C(0.09, 0.09, 0.16, style.woodDark, lx, 1.95, lz, 8).rotation.z = Math.PI / 2;
  C(0.015, 0.015, 0.9, 0x8a7a52, lx + 0.05, 1.5, lz, 5);
  C(0.16, 0.13, 0.28, style.wood, lx + 0.05, 1.05, lz, 10);
  // 물안개 (새벽·밤에 은은하게 빛남)
  for (const [oy, rr, op] of [[1.05, 0.28, 0.1], [1.35, 0.36, 0.06]]) {
    const mist = sph(rr, 8, 5, 0xdfeff2); mist.material = glowMat(0xdfeff2, op);
    mist.position.set(lx + 0.05, oy, lz); mist.scale.y = 0.5; g.add(mist);
  }
  spec.well = { ...(spec.well || {}), lx, lz };
}

function drawHerbGarden(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  if (spec.isGrandFarm) drawGrandWell(spec, style, g);
  const beds = spec.colliders.filter((c) => c.kind === "bed");
  for (const c of beds) {
    const lx = Lx(c), lz = Lz(c);
    B(c.w, 0.34, c.d, style.stone, lx, 0.17, lz, "stone");
    B(c.w + 0.1, 0.07, c.d + 0.1, style.stoneDark, lx, 0.36, lz);
    B(c.w - 0.3, 0.05, c.d - 0.3, style.soil, lx, 0.375, lz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      B(0.22, 0.46, 0.22, style.stoneDark, lx + sx * (c.w / 2 - 0.12), 0.23, lz + sz * (c.d / 2 - 0.12));
  }
  spec.bedHerbs.forEach(([bi, ox, oz, kind], i) => {
    const b = beds[bi]; if (!b) return;
    herbPlant(Lx(b) + ox, 0.39, Lz(b) + oz, kind, style, i);
  });
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "furnace") { // 연단로: 돌 받침 + 흙빛 솥몸통 + 아가리 불빛 + 놋솥 + 연기
      B(1.9, 0.26, 1.9, style.stoneDark, lx, 0.13, lz, "stone");
      C(0.64, 0.8, 0.95, 0x8a6a4e, lx, 0.74, lz, 14, "stone");
      C(0.76, 0.76, 0.12, 0x5f4332, lx, 0.78, lz, 14);
      C(0.7, 0.7, 0.09, 0x5f4332, lx, 0.42, lz, 14);
      B(0.7, 0.5, 0.12, 0x3a2a1e, lx, 0.58, lz + 0.7); // 아가리 틀
      const mouth = B(0.54, 0.36, 0.1, 0xff7a2a, lx, 0.56, lz + 0.75);
      mouth.material = glowMat(0xff7a2a, 0.95);
      registerLantern(mouth, 0xff7a2a, 1.9, 15);
      B(0.78, 0.09, 0.16, 0x3a2a1e, lx, 0.88, lz + 0.72);
      B(0.78, 0.09, 0.16, 0x3a2a1e, lx, 0.28, lz + 0.72);
      C(0.52, 0.66, 0.16, 0x5f4332, lx, 1.29, lz, 14);
      const ember = sph(0.36, 10, 6, 0xff8a3a);
      ember.material = glowMat(0xff8a3a, 0.9); ember.scale.y = 0.42;
      ember.position.set(lx, 1.34, lz); g.add(ember);
      C(0.26, 0.21, 0.3, 0xb08a3a, lx + 0.22, 1.62, lz - 0.1, 10); // 놋 약탕기
      C(0.3, 0.3, 0.05, 0x8a6a2a, lx + 0.22, 1.79, lz - 0.1, 10);
      C(0.05, 0.05, 0.4, 0x3a2a1e, lx + 0.22, 1.95, lz - 0.1, 6).rotation.z = 0.5; // 국자 자루
      for (const [oy, r] of [[2.08, 0.14], [2.26, 0.19]]) { // 연기 힌트 (따뜻한 빛무리)
        const puff = sph(r, 8, 5, 0xffd8b0);
        puff.material = glowMat(0xffd8b0, 0.16); puff.position.set(lx + 0.05, oy, lz - 0.04); g.add(puff);
      }
    } else if (c.kind === "rack") { // 약초 건조대
      for (const s of [-1, 1]) {
        B(0.1, 1.72, 0.1, style.wood, lx, 0.86, lz + s * 1.12);
        B(0.44, 0.08, 0.1, style.woodDark, lx, 0.05, lz + s * 1.12);
      }
      B(0.09, 0.09, 2.4, style.wood, lx, 1.63, lz);
      B(0.08, 0.08, 2.3, style.wood, lx, 0.95, lz);
      for (const [k, kind] of [[-0.82, 0], [0, 1], [0.82, 0]]) {
        C(0.014, 0.014, 0.36, 0x8a7a4a, lx, 1.44, lz + k, 5);
        const b = cone(0.15, 0.44, 6, kind ? style.amber : style.leaf2);
        b.rotation.x = Math.PI;
        b.position.set(lx, 1.1, lz + k); g.add(b);
      }
    } else if (c.kind === "crate") {
      B(0.9, 0.78, 0.9, style.wood, lx, 0.39, lz, "wood");
      B(0.96, 0.1, 0.96, style.woodDark, lx, 0.83, lz);
      B(0.78, 0.04, 0.78, 0x6a5a3a, lx, 0.9, lz);
      for (const [ox, oz, col] of [[-0.2, 0.12, style.leaf2], [0.16, -0.1, style.amber], [0.05, 0.22, style.leaf]]) {
        const sp = cone(0.1, 0.3, 5, col);
        sp.position.set(lx + ox, 1.05, lz + oz); sp.rotation.z = ox * 1.2; g.add(sp);
      }
    } else if (c.kind === "mortar") { // 돌 절구 + 공이
      C(0.34, 0.27, 0.5, style.stone, lx, 0.25, lz, 12, "stone");
      C(0.28, 0.28, 0.09, style.stoneDark, lx, 0.5, lz, 12);
      C(0.26, 0.26, 0.05, 0x4a3a2a, lx, 0.545, lz, 12);
      C(0.045, 0.065, 0.62, style.wood, lx + 0.16, 0.62, lz + 0.04, 7).rotation.z = -0.5;
    } else if (c.kind === "basin") { // 물동이 (두레박)
      C(0.5, 0.42, 0.55, style.stoneDark, lx, 0.28, lz, 14, "stone");
      C(0.43, 0.43, 0.05, 0x4a8aa0, lx, 0.555, lz, 14);
      C(0.17, 0.13, 0.26, style.wood, lx + 0.42, 0.62, lz - 0.3, 10);
      C(0.014, 0.014, 0.4, style.woodDark, lx + 0.42, 0.86, lz - 0.3, 5).rotation.z = 0.9;
    } else if (c.kind === "sign") { // 마당 표지판 (서예 글씨 + 키트 아이콘)
      drawCourtyardSign(lx, lz, style, spec, g);
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    }
  }
}

// ── Kit 2: 노천 다관 · 바둑 정자 ─────────────────────────────────
function drawTeaPavilion(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  const pav = spec.pavilion;
  const plx = pav.x - spec.cx, plz = pav.z - spec.cz;
  // 정자 마루 (돌 기단 + 나무 마루 상판)
  B(pav.w, 0.2, pav.d, style.stone, plx, 0.1, plz, "stone");
  B(pav.w - 0.1, 0.06, pav.d - 0.1, style.wood, plx, 0.23, plz, "wood");
  B(pav.w + 0.14, 0.08, pav.d + 0.14, style.stoneDark, plx, 0.04, plz);
  B(2.2, 0.14, 0.5, style.stoneDark, plx, 0.07, plz + pav.d / 2 + 0.32, "stone"); // 남쪽 디딤돌
  for (const c of spec.colliders) {
    if (c.kind !== "pillar") continue;
    const lx = Lx(c), lz = Lz(c);
    C(0.22, 0.26, 0.12, style.stoneDark, lx, 0.32, lz, 10, "stone");
    C(0.13, 0.16, pav.pillarH - 0.3, style.accent, lx, 0.26 + (pav.pillarH - 0.3) / 2, lz, 10);
    B(0.42, 0.14, 0.42, DARK, lx, pav.pillarH - 0.08, lz);
    B(0.36, 0.12, 0.36, style.gold, lx, 0.66, lz);
  }
  for (const s of [-1, 1]) {
    B(pav.w - 0.2, 0.18, 0.18, style.wood, plx, pav.pillarH - 0.22, plz + s * 2.45);
    B(0.18, 0.18, pav.d - 0.2, style.wood, plx + s * 2.45, pav.pillarH - 0.22, plz);
  }
  // 곡선 기와 지붕 (우진각) — 정자 중심(plx, plz)에 올려야 용마루가 기둥 위에 선다
  const eaveY = pav.pillarH - 0.12, ridgeY = eaveY + 1.5;
  const roofG = new THREE.Group(); roofG.position.set(plx, 0, plz); g.add(roofG);
  tiledRoof(pav.w + 0.5, pav.d + 0.5, eaveY, ridgeY, 0.72, style.roof, roofG, { lift: 0.4, cols: 10, rows: 6 });
  C(0.1, 0.16, 0.34, style.gold, plx, ridgeY + 0.1, plz, 8);
  const fin = sph(0.17, 9, 6, style.gold); fin.position.set(plx, ridgeY + 0.36, plz); g.add(fin);

  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "table") {
      B(c.w, 0.07, c.d, style.wood, lx, 0.6, lz, "wood");
      B(c.w - 0.12, 0.04, c.d - 0.12, 0x9a7a52, lx, 0.645, lz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        B(0.09, 0.34, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.1), 0.43, lz + sz * (c.d / 2 - 0.1));
      if (c.use === "tea") { // 찻주전자 + 찻잔
        const pot = sph(0.13, 10, 7, 0x7a5a48); pot.scale.y = 0.86; pot.position.set(lx - 0.08, 0.76, lz - 0.04); g.add(pot);
        C(0.035, 0.05, 0.1, 0x7a5a48, lx - 0.08, 0.88, lz - 0.04, 7);
        C(0.025, 0.035, 0.18, 0x7a5a48, lx + 0.08, 0.78, lz - 0.04, 6).rotation.z = -0.9;
        C(0.06, 0.06, 0.03, 0x7a5a48, lx - 0.08, 0.93, lz - 0.04, 8);
        for (const [ox, oz] of [[0.26, 0.16], [0.28, -0.2], [0.05, 0.22], [-0.3, 0.2], [-0.28, -0.2]])
          C(0.05, 0.035, 0.06, 0xe9e2d2, lx + ox, 0.7, lz + oz, 8);
      } else if (c.use === "go") { // 바둑판 + 흑·백 통
        B(0.74, 0.05, 0.74, 0xd9b87a, lx, 0.695, lz);
        B(0.8, 0.035, 0.8, style.woodDark, lx, 0.665, lz);
        for (let i = -2; i <= 2; i++) {
          B(0.7, 0.012, 0.018, 0x4a3a24, lx, 0.724, lz + i * 0.14);
          B(0.018, 0.012, 0.7, 0x4a3a24, lx + i * 0.14, 0.724, lz);
        }
        for (const [sx, sz, col] of [[-0.55, -0.2, 0x24242a], [0.55, -0.2, 0xf2f0ea]]) {
          C(0.13, 0.1, 0.14, style.woodDark, lx + sx, 0.7, lz + sz, 10);
          C(0.11, 0.11, 0.04, col, lx + sx, 0.76, lz + sz, 10);
        }
        for (const [ox, oz, col] of [[-0.14, -0.14, 0x1e1e22], [0.14, 0.0, 0x1e1e22], [0.0, 0.14, 0xf4f2ec], [-0.14, 0.14, 0xf4f2ec], [0.14, -0.14, 0x1e1e22]]) {
          const st = sph(0.035, 6, 4, col); st.position.set(lx + ox, 0.745, lz + oz); g.add(st);
        }
      }
    } else if (c.kind === "bench") {
      if (Math.abs(lz - plz) < 2.6 && Math.abs(lx - plx) < 2.6) { // 정자 안 평상
        B(c.w, 0.08, c.d, style.wood, lx, 0.48, lz, "wood");
        for (const sx of [-1, 1]) B(0.1, 0.2, c.d - 0.06, style.woodDark, lx + sx * (c.w / 2 - 0.1), 0.36, lz);
      } else { // 야외 긴 의자
        B(c.w, 0.09, c.d, style.wood, lx, 0.42, lz, "wood");
        for (const sx of [-1, 1]) for (const sz of [-1, 1])
          B(0.09, 0.38, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.12), 0.19, lz + sz * (c.d / 2 - 0.1));
        B(c.w, 0.08, 0.07, style.woodDark, lx, 0.56, lz - c.d / 2 + 0.04);
      }
    } else if (c.kind === "rim") {
      B(c.w, 0.28, c.d, style.stoneDark, lx, 0.14, lz, "stone");
      B(c.w, 0.05, c.d, style.stone, lx, 0.285, lz);
    } else if (c.kind === "water") {
      const geo = scaleWaterUV(new THREE.PlaneGeometry(c.w, c.d), c.w, c.d);
      const wm = new THREE.Mesh(geo, waterMat(style.water, { opacity: 0.9 }));
      wm.rotation.x = -Math.PI / 2; wm.position.set(lx, 0.165, lz); wm.receiveShadow = true;
      tagOccluderMesh(wm, "never"); g.add(wm);
      B(c.w, 0.04, c.d, 0x2e4a54, lx, 0.09, lz); // 연못 바닥
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    } else if (c.kind === "bamboo") {
      bambooClump(lx, lz, style, 7);
    } else if (c.kind === "sign") { // 마당 표지판 (서예 글씨 + 키트 아이콘)
      drawCourtyardSign(lx, lz, style, spec, g);
    }
  }
  // 연잎 · 연꽃
  for (const [lx0, lz0, kind] of spec.lilies) {
    const pad = C(0.29, 0.29, 0.03, style.leaf, lx0, 0.185, lz0, 10);
    pad.castShadow = false;
    if (kind !== "pad") {
      const col = kind === "pink" ? style.flowerA : 0xf4f0e8;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const petal = cone(0.07, 0.2, 5, col);
        petal.position.set(lx0 + Math.cos(a) * 0.07, 0.27, lz0 + Math.sin(a) * 0.07);
        petal.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
        g.add(petal);
      }
      const core = sph(0.05, 6, 4, 0xf4d058); core.position.set(lx0, 0.32, lz0); g.add(core);
    }
  }
}

// ── Kit 3: 저잣거리 노점 광장 ───────────────────────────────────
function drawStallGoods(stall, lx, lz, style, g) {
  const dir = stall.side === "east" ? -1 : 1;
  const cx0 = lx + dir * 0.42; // 카운터 윗면 중심
  const top = 0.915;
  if (stall.stallKind === "bun") { // 시루 찜통 + 만두
    for (const oz of [-0.72, 0.62]) {
      for (let k = 0; k < 3; k++) C(0.3, 0.3, 0.15, 0xc9a86a, cx0, top + 0.08 + k * 0.155, lz + oz, 12);
      put(cone(0.32, 0.16, 12, 0xb8945a), cx0, top + 0.54, lz + oz, g);
      put(cone(0.05, 0.08, 6, 0x8a6a40), cx0, top + 0.64, lz + oz, g);
    }
    for (const [ox, oz] of [[0.26, -0.05], [0.18, 0.28], [0.32, 0.36]]) {
      const bun = sph(0.085, 7, 5, 0xf4ecd8); bun.scale.y = 0.8; bun.position.set(cx0 + ox * dir, top + 0.06, lz + oz); g.add(bun);
    }
  } else if (stall.stallKind === "fruit") { // 과일 바구니
    for (const oz of [-0.8, 0, 0.8]) {
      C(0.33, 0.26, 0.16, 0xa8885a, cx0, top + 0.08, lz + oz, 10);
      for (let k = 0; k < 5; k++) {
        const col = [0xd9683a, 0xe0a03a, 0xa84a3a, 0x8aa84a][(k + Math.round(oz * 3) + 8) % 4];
        const f = sph(0.09, 7, 5, col);
        f.position.set(cx0 + Math.cos(k * 1.3) * 0.14, top + 0.2 + (k % 2) * 0.05, lz + oz + Math.sin(k * 1.3) * 0.14);
        g.add(f);
      }
    }
  } else if (stall.stallKind === "tea") { // 차 주전자 + 찻잔 + 찻잎 통
    const pot = sph(0.14, 10, 7, 0x5a6a52); pot.scale.y = 0.85; pot.position.set(cx0, top + 0.16, lz - 0.4); g.add(pot);
    C(0.04, 0.055, 0.1, 0x5a6a52, cx0, top + 0.29, lz - 0.4, 7);
    C(0.025, 0.035, 0.2, 0x5a6a52, cx0 + 0.1 * dir, top + 0.18, lz - 0.4, 6).rotation.z = -0.9 * dir;
    for (let k = 0; k < 4; k++) C(0.05, 0.035, 0.06, 0xe9e2d2, cx0 - 0.15 * dir + (k % 2) * 0.26 * dir, top + 0.04, lz + 0.1 + Math.floor(k / 2) * 0.22, 8);
    C(0.16, 0.16, 0.3, 0x7a6a4a, cx0, top + 0.15, lz + 0.82, 10);
    put(cone(0.18, 0.1, 10, 0x8a7a5a), cx0, top + 0.35, lz + 0.82, g);
  } else if (stall.stallKind === "silk") { // 비단 필
    const cols = [style.cloth[0], style.cloth[1], style.cloth[2], style.cloth[3]];
    for (let k = 0; k < 4; k++) {
      B(0.44, 0.13, 0.62, cols[k], cx0 + (k % 2 ? 0.16 : -0.16) * dir, top + 0.075 + Math.floor(k / 2) * 0.14,
        lz - 0.9 + (k % 2) * 0.72 * 1.7 - 0.3, "cloth");
    }
    B(0.4, 0.11, 0.5, cols[1], cx0, top + 0.06, lz + 0.82);
    B(0.4, 0.11, 0.5, cols[0], cx0, top + 0.17, lz + 0.82);
  } else if (stall.stallKind === "curio") { // 골동품·잔편: 청동 거울·단지·쪽지·잔편
    C(0.26, 0.22, 0.16, 0x8a6a4a, cx0, top + 0.07, lz - 0.85, 10);
    C(0.2, 0.2, 0.04, 0x9aa07a, cx0, top + 0.19, lz - 0.85, 14).rotation.x = 0.9; // 청동 거울
    C(0.16, 0.13, 0.3, 0x6a7a8a, cx0 + 0.16 * dir, top + 0.15, lz - 0.1, 10);
    C(0.1, 0.12, 0.16, 0xb8964a, cx0 - 0.2 * dir, top + 0.08, lz + 0.14, 10);
    B(0.5, 0.035, 0.36, 0xe9dcc0, cx0, top + 0.025, lz + 0.76);
    for (const [ox, oz, c] of [[-0.12, 0.7, 0x8a9a8a], [0.08, 0.8, 0xa88a5a], [0.16, 0.68, 0x6a8a7a]]) {
      put(cone(0.06, 0.12, 4, c), cx0 + ox * dir, top + 0.08, lz + oz, g);
    }
    C(0.03, 0.03, 0.3, 0x6a5a3a, cx0 - 0.25 * dir, top + 0.16, lz - 0.36, 6).rotation.z = 0.8; // 낡은 붓
  } else if (stall.stallKind === "herb") { // 약초 단
    for (const [oz, col] of [[-0.9, style.leaf2], [-0.35, style.amber], [0.2, style.leaf], [0.75, style.leaf2]]) {
      B(0.44, 0.06, 0.42, 0xb8966a, cx0, top + 0.03, lz + oz);
      for (let k = 0; k < 3; k++) {
        const b = cone(0.1, 0.3, 5, col);
        b.position.set(cx0 + (k - 1) * 0.13 * dir, top + 0.17, lz + oz + (k % 2) * 0.06);
        g.add(b);
      }
    }
  } else if (stall.stallKind === "incense") { // 향·염주
    for (let k = 0; k < 3; k++) {
      C(0.1, 0.1, 0.12, 0x8a5a3a, cx0, top + 0.06, lz - 0.85 + k * 0.32, 9);
      for (let j = 0; j < 5; j++) {
        C(0.012, 0.012, 0.42, 0xb84a3a, cx0 + (j - 2) * 0.03, top + 0.32, lz - 0.85 + k * 0.32 + (j % 2) * 0.03, 5)
          .rotation.z = (j - 2) * 0.05;
      }
    }
    for (const [ox, oz, c] of [[-0.2, 0.75, 0x6a4a32], [0.2, 0.8, 0xb5372a]]) { // 염주 두 줄
      for (let k = 0; k < 8; k++) {
        const bead = sph(0.035, 6, 4, c);
        bead.position.set(cx0 + ox * dir + Math.cos(k * 0.785) * 0.11, top + 0.06, lz + oz + Math.sin(k * 0.785) * 0.11);
        g.add(bead);
      }
    }
  } else if (stall.stallKind === "sandals") { // 짚신·순례 물품
    for (let k = 0; k < 4; k++) {
      B(0.2, 0.05, 0.4, k % 2 ? 0xc9b070 : 0xd8c084, cx0 + (k % 2 ? 0.15 : -0.15) * dir,
        top + 0.04 + Math.floor(k / 2) * 0.06, lz - 0.85 + Math.floor(k / 2) * 0.5);
    }
    for (let k = 0; k < 2; k++) C(0.06, 0.06, 0.5, style.wood, cx0, top + 0.05, lz + 0.6 + k * 0.16, 7).rotation.z = Math.PI / 2;
    const gourd = sph(0.13, 9, 6, 0xc9a05a); gourd.scale.y = 1.15; gourd.position.set(cx0 + 0.18 * dir, top + 0.14, lz + 0.9); g.add(gourd);
  }
}

function drawMarketPlaza(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  spec.stalls.forEach((s, i) => {
    const lx = Lx(s), lz = Lz(s);
    const dir = s.side === "east" ? -1 : 1;
    const cloth = style.cloth[i % style.cloth.length];
    const cloth2 = style.cloth[(i + 1) % style.cloth.length];
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      B(0.13, 2.58, 0.13, style.wood, lx + sx * 0.82, 1.29, lz + sz * 1.42);
    B(0.85, 0.86, 2.86, style.wood, lx + dir * 0.42, 0.43, lz, "wood");       // 카운터
    B(0.95, 0.07, 2.98, style.woodDark, lx + dir * 0.42, 0.88, lz);
    B(0.3, 1.95, 2.86, style.woodDark, lx - dir * 0.72, 0.98, lz);            // 뒤 선반
    for (let k = 0; k < 2; k++) B(0.36, 0.05, 2.86, style.wood, lx - dir * 0.66, 1.25 + k * 0.62, lz);
    const awning = B(2.16, 0.09, 3.2, cloth, lx, 2.4, lz);                     // 기울인 천막
    awning.rotation.z = -dir * 0.17;
    B(0.06, 0.3, 3.1, cloth2, lx + dir * 1.06, 2.14, lz);                     // 앞 휘장
    B(0.05, 0.05, 3.2, style.woodDark, lx + dir * 1.02, 2.3, lz);
    B(0.05, 0.05, 3.2, style.woodDark, lx - dir * 1.02, 2.52, lz);
    const lb = label(s.name, "#ffe9a8");
    lb.position.set(lx, 3.05, lz); lb.scale.set(1.9, 0.48, 1);
    g.add(lb);
    drawStallGoods(s, lx, lz, style, g);
  });
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "pole") {
      C(0.2, 0.26, 0.18, style.stoneDark, lx, 0.09, lz, 10, "stone");
      C(0.085, 0.11, 3.55, style.wood, lx, 1.86, lz, 8);
      const ball = sph(0.11, 8, 6, style.gold); ball.position.set(lx, 3.72, lz); g.add(ball);
    } else if (c.kind === "cart") { // 손수레
      B(1.64, 0.12, 1.0, style.wood, lx, 0.6, lz, "wood");
      for (const sz of [-1, 1]) B(1.64, 0.34, 0.09, style.woodDark, lx, 0.82, lz + sz * 0.46);
      for (const sz of [-1, 1]) {
        C(0.4, 0.4, 0.09, 0x5f4630, lx, 0.4, lz + sz * 0.56, 14).rotation.x = Math.PI / 2;
        C(0.1, 0.1, 0.12, style.gold, lx, 0.4, lz + sz * 0.58, 8).rotation.x = Math.PI / 2;
        B(0.9, 0.07, 0.07, style.woodDark, lx + 1.15, 0.66, lz + sz * 0.32);
      }
      const sack = sph(0.3, 9, 6, 0xc2a878); sack.scale.set(1.1, 0.9, 1); sack.position.set(lx - 0.25, 0.84, lz); g.add(sack);
      const sack2 = sph(0.22, 9, 6, 0xb89a6a); sack2.position.set(lx + 0.3, 0.78, lz + 0.08); g.add(sack2);
    } else if (c.kind === "bench") {
      B(c.w, 0.09, c.d, style.wood, lx, 0.42, lz, "wood");
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        B(0.09, 0.38, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.12), 0.19, lz + sz * (c.d / 2 - 0.1));
    } else if (c.kind === "crate") {
      B(0.9, 0.78, 0.9, style.wood, lx, 0.39, lz, "wood");
      B(0.96, 0.1, 0.96, style.woodDark, lx, 0.83, lz);
      B(0.8, 0.03, 0.8, 0x6a5a3a, lx, 0.89, lz);
      const pile = sph(0.22, 8, 5, style.cloth[(Math.round(c.x + c.z) % 2 + 2) % 2]);
      pile.scale.y = 0.55; pile.position.set(lx, 0.94, lz); g.add(pile);
    } else if (c.kind === "jar") {
      const jar = sph(0.4, 11, 8, 0x9a6a52); jar.scale.y = 1.05; jar.position.set(lx, 0.42, lz); g.add(jar);
      C(0.2, 0.26, 0.18, 0x7a5238, lx, 0.86, lz, 10);
      C(0.27, 0.27, 0.06, 0x6a4530, lx, 0.98, lz, 10);
      C(0.4, 0.4, 0.07, 0x7a5238, lx, 0.46, lz, 11);
    } else if (c.kind === "sign") { // 마당 표지판 (서예 글씨 + 키트 아이콘)
      drawCourtyardSign(lx, lz, style, spec, g);
    }
  }
  // 가랜드 밧줄 (처짐)
  for (const gr of spec.garlands) {
    const x1 = gr.x1 - spec.cx, x2 = gr.x2 - spec.cx, z = gr.z1 - spec.cz, y = gr.y - spec.by;
    const sag = 0.34, n = 8;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const ax = x1 + (x2 - x1) * t0, bx = x1 + (x2 - x1) * t1;
      const ay = y - sag * Math.sin(Math.PI * t0), by2 = y - sag * Math.sin(Math.PI * t1);
      const len = Math.hypot(bx - ax, by2 - ay);
      const seg = B(len, 0.035, 0.035, 0x5a4630, (ax + bx) / 2, (ay + by2) / 2, z);
      seg.rotation.z = Math.atan2(by2 - ay, bx - ax);
    }
  }
  const lampColor = style.lampColor ?? (spec.style === "shaolin" ? 0xffb04a : 0xd94f3d);
  spec.garlandLanterns.forEach((p, i) => {
    const lx = p.x - spec.cx, lz = p.z - spec.cz, ly = p.y - spec.by;
    C(0.02, 0.02, 0.12, DARK, lx, ly + 0.16, lz, 5);
    const lamp = sph(0.17, 9, 6, lampColor);
    lamp.material = glowMat(lampColor, 0.95); lamp.scale.y = 1.12;
    lamp.position.set(lx, ly, lz); g.add(lamp);
    C(0.07, 0.07, 0.09, style.gold, lx, ly + 0.2, lz, 8);
    C(0.05, 0.05, 0.1, style.gold, lx, ly - 0.2, lz, 6);
    if (i % 3 === 0) registerLantern(lamp, lampColor, 1.2, 12);
  });
}

// ── Kit 4: 경공 매화장(梅花樁) · 궁도 사대 ─────────────────────────
function drawPlumArchery(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  // 실제 경공 등반 코스(소림): 기둥 진행 표시·승종·깃발·비컨의 동적 메시 참조
  let climbFx = null;
  if (spec.climb) {
    climbFx = {
      hubId: S.locationId, poles: new Array(spec.plumPoles.length), halo: null, beacon: null, beaconRing: null,
      bell: null, bellHalo: null, bellPivot: null, bannerPivot: null, chimeRing: null, chimeT: 0,
      // 1차 범인 승종(8번 기둥 · 동종) 동적 참조
      tierBell: null, tierBellHalo: null, tierBellPivot: null, tierBannerPivot: null, tierChimeRing: null, tierChimeT: 0,
      tierBeacon: null, tierBeaconRing: null, tierBellPos: null,
      // 2차 천상 현경 승종(24번 기둥 · 성광 종) 분위기: 구름 고리·떠도는 빛알·하늘 기둥
      skyBeam: null, cloudRing: null, cloudPuffs: [], skyMotes: [], skyOrbs: [],
      summit: null, bellPos: null,
    };
    M.plumClimbFx = climbFx;
  }
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "plum_pole" && c.climb) {
      // 매화장 등반 기둥: 2단 돌 밑동 + 나무 기둥 + 붉은 띠 + 금빛 꼭지 고리·발판 + 매화 꽃잎.
      // 기둥 높이에 맞춰 밑동·띠·발판이 촘촘히 올라가고, 발판 윗면은 충돌 높이(poleH)와 정확히 같다.
      const h = c.poleH;
      const R = c.poleR || 0.7;
      const isDeck = R > 0.8; // 8번 범인 승종 발판(0.95m) — 넓은 나무 발판
      C(R * 1.10, R * 1.24, 0.16, style.stoneDark, lx, 0.08, lz, 18, "stone");
      C(R * 0.96, R * 1.06, 0.16, style.stone, lx, 0.24, lz, 18, "stone");
      const shaftR = R * (isDeck ? 0.70 : 0.74);
      const shaftTop = h - 0.16;
      const sh = Math.max(0.1, shaftTop - 0.32);
      C(shaftR * 0.92, shaftR, sh, style.wood, lx, 0.32 + sh / 2, lz, 16);
      for (let by = 0.72; by < h - 0.74; by += 1.02)
        C(shaftR + 0.018, shaftR + 0.026, 0.14, style.accent, lx, by, lz, 16);
      C(R * 0.94, R * 0.86, 0.16, style.gold, lx, h - 0.30, lz, 18);
      C(R, R * 0.97, 0.16, style.gold, lx, h - 0.08, lz, 18);
      C(R * 0.985, R * 0.985, 0.025, 0xe9c65a, lx, h - 0.0125, lz, 18);
      const pr = R * (isDeck ? 0.5 : 0.46);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const pet = sph(R * 0.17, 6, 4, 0xf3a6c0);
        pet.scale.y = 0.2;
        pet.position.set(lx + Math.cos(a) * pr, h + 0.014, lz + Math.sin(a) * pr); g.add(pet);
      }
      const heart = sph(R * 0.11, 6, 4, style.gold);
      heart.scale.y = 0.2; heart.position.set(lx, h + 0.018, lz); g.add(heart);
      // 진행 링·윗면 글로우 (그룹 안에 두어 staticBatch 병합에서 빠진다 — 동적으로 색이 바뀐다)
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xd9b13d, transparent: true, opacity: 0.34, depthWrite: false });
      const discMat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0, depthWrite: false });
      const fg = new THREE.Group(); fg.position.set(lx, h, lz); g.add(fg);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.93, 0.045, 6, 40), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; fg.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.9, 32), discMat);
      disc.rotation.x = -Math.PI / 2; disc.position.y = 0.04; fg.add(disc);
      if (climbFx) climbFx.poles[c.index ?? 0] = {
        index: c.index ?? 0, x: lx, y: h, z: lz, r: R,
        ringMat, discMat, ring, disc,
      };
    } else if (c.kind === "plum_pole") { // (다른 거점) 매화장 기둥: 돌 밑동 + 나무 기둥 + 붉은 띠 + 금빛 윗면의 매화 무늬
      const h = c.poleH;
      C(0.68, 0.76, 0.14, style.stoneDark, lx, 0.07, lz, 14, "stone");
      C(0.55, 0.6, h - 0.14, style.wood, lx, 0.14 + (h - 0.14) / 2, lz, 14);
      C(0.575, 0.585, 0.09, style.accent, lx, h - 0.2, lz, 14);
      C(0.6, 0.6, 0.09, style.accent, lx, 0.36, lz, 14);
      C(0.565, 0.585, 0.06, style.gold, lx, h - 0.03, lz, 14);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const pet = sph(0.085, 6, 4, 0xf3a6c0);
        pet.scale.y = 0.3; pet.position.set(lx + Math.cos(a) * 0.21, h + 0.002, lz + Math.sin(a) * 0.21); g.add(pet);
      }
      const heart = sph(0.07, 6, 4, style.gold); heart.scale.y = 0.3; heart.position.set(lx, h + 0.006, lz); g.add(heart);
    } else if (c.kind === "plum_marker") { // 시발·도착 표석
      B(0.8, 0.18, 0.52, style.stoneDark, lx, 0.09, lz, "stone");
      C(0.24, 0.28, 0.66, style.stone, lx, 0.5, lz, 8, "stone");
      B(0.52, 0.14, 0.1, style.accent, lx, 0.86, lz);
      const txt = c.which === "start" ? "시발" : "도착";
      const plate = canvasPlate(courtyardCanvasTex(`plummark|${txt}`, 192, 96, (cc, W, H) => {
        cc.fillStyle = "#f2e6c8"; cc.fillRect(0, 0, W, H);
        cc.strokeStyle = "#b5372a"; cc.lineWidth = 8; cc.strokeRect(4, 4, W - 8, H - 8);
        cc.fillStyle = "#2a190c"; cc.font = `900 54px ${KFONT}`; cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.fillText(txt, W / 2, H / 2 + 3);
      }), 0.42, 0.21);
      plate.position.set(lx, 0.52, lz + 0.29); g.add(plate);
    } else if (c.kind === "backstop") { // 짚·목 받침벽 (충돌체 높이는 c.top)
      const top = c.top;
      B(c.w, top - 0.34, 0.42, 0xc9a85a, lx, 0.17 + (top - 0.34) / 2, lz);
      for (const sx of [-1, 0, 1])
        B(0.22, top - 0.1, 0.5, style.woodDark, lx + sx * (c.w / 2 - 0.2), (top - 0.1) / 2, lz);
      for (let i = -3; i <= 3; i++)
        B(0.06, top - 0.5, 0.06, 0x8a6a3a, lx + i * 1.12, 0.18 + (top - 0.5) / 2, lz + 0.23);
      B(c.w, 0.16, 0.56, style.woodDark, lx, top - 0.2, lz);
      const cap = B(c.w + 0.24, 0.12, 1.0, style.roof, lx, top - 0.04, lz); cap.rotation.x = 0.1;
    } else if (c.kind === "target") { // A자 목틀 + 동심원 과녁
      for (const sx of [-1, 1]) {
        const leg = B(0.12, 2.0, 0.12, style.wood, lx + sx * 0.5, 0.95, lz - 0.02); leg.rotation.z = sx * 0.22;
      }
      const back = B(0.12, 1.9, 0.12, style.wood, lx, 0.9, lz - 0.3); back.rotation.x = 0.28;
      B(1.0, 0.11, 0.11, style.woodDark, lx, 0.5, lz - 0.02);
      B(0.94, 0.11, 0.11, style.woodDark, lx, 1.78, lz - 0.02);
      // 짚 받침 + 동심원 다섯 겹 (앞면은 +z)
      const disc = (r, h, col, z) => { const m = C(r, r, h, col, lx, 1.52, lz + z, 18); m.rotation.x = Math.PI / 2; return m; };
      disc(0.66, 0.16, 0xc9a85a, 0.1);
      disc(0.54, 0.04, 0xf4eedc, 0.215);
      disc(0.42, 0.04, style.accent, 0.24);
      disc(0.31, 0.04, 0xf4eedc, 0.262);
      disc(0.2, 0.04, 0xb5302a, 0.284);
      const bull = disc(0.09, 0.04, style.gold, 0.305); bull.material = glowMat(0xf0c44a, 0.35);
    } else if (c.kind === "shoot_rail") { // 사선 낮은 목난간
      for (const sx of [-1, 0, 1]) C(0.07, 0.09, 0.46, style.wood, lx + sx * (c.w / 2 - 0.3), 0.23, lz, 8);
      B(c.w, 0.12, 0.13, style.woodDark, lx, 0.46, lz);
      B(c.w, 0.025, 0.055, style.accent, lx, 0.532, lz); // 붉은 사선
    } else if (c.kind === "quiver") { // 화살통 거치
      B(c.w, 0.1, c.d, style.wood, lx, 0.05, lz);
      for (const sz of [-1, 1]) B(0.1, 1.34, 0.1, style.woodDark, lx, 0.69, lz + sz * (c.d / 2 - 0.1));
      B(0.12, 0.09, c.d, style.wood, lx, 1.3, lz);
      for (let i = 0; i < 5; i++) {
        const az = lz - 0.64 + i * 0.32, tilt = (i - 2) * 0.05;
        const shaft = C(0.016, 0.016, 0.92, 0xd9c89a, lx, 0.68, az, 5); shaft.rotation.z = tilt;
        const fl = cone(0.05, 0.16, 5, i % 2 ? 0xf4eedc : style.accent); fl.position.set(lx + 0.02, 1.12, az); g.add(fl);
      }
    } else if (c.kind === "bow_table") { // 활·화살 탁자
      B(c.w, 0.08, c.d, style.wood, lx, 0.72, lz, "wood");
      B(c.w - 0.14, 0.04, c.d - 0.14, 0x9a7a52, lx, 0.77, lz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        B(0.09, 0.68, 0.09, style.woodDark, lx + sx * (c.w / 2 - 0.1), 0.34, lz + sz * (c.d / 2 - 0.1));
      for (const sz of [-0.16, 0.16]) { // 연습활 두 자루 (완만한 곡선)
        const segs = [[-0.36, 0.08, -0.16], [-0.12, 0.14, 0], [0.12, 0.14, 0], [0.36, 0.08, 0.16]];
        for (const [ox, ang, oz] of segs) {
          const b = B(0.34, 0.045, 0.05, 0x8a5a32, lx + ox, 0.82 + Math.abs(ox) * 0.12, lz + sz + oz); b.rotation.z = ang * -1;
        }
      }
      for (let i = 0; i < 4; i++) { // 화살 다발 (가로)
        const x = C(0.016, 0.016, 0.62, 0xd9c89a, lx + 0.28, 0.81, lz - 0.24 + i * 0.14, 5); x.rotation.z = Math.PI / 2;
      }
    } else if (c.kind === "banner_pole") { // 기원 깃발
      C(0.06, 0.075, 3.8, style.wood, lx, 1.9, lz, 8);
      const ball = sph(0.1, 8, 6, style.gold); ball.position.set(lx, 3.86, lz); g.add(ball);
      const cloth = style.cloth[0];
      B(0.62, 1.06, 0.035, cloth, lx + 0.34, 3.0, lz);
      B(0.62, 0.12, 0.045, style.gold, lx + 0.34, 3.5, lz);
      B(0.62, 0.06, 0.045, style.gold, lx + 0.34, 2.47, lz);
      B(0.2, 0.2, 0.04, style.cloth[1], lx + 0.34, 3.05, lz + 0.01);
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    } else if (c.kind === "sign") {
      drawCourtyardSign(lx, lz, style, spec, g);
    }
  }

  // ── 소림 매화장 24기둥 하늘 나선: 하늘 기둥(9~24번) 발판 · 두 승종 · 구름 고리 · 다음 기둥 표식 ──
  if (climbFx && spec.climb) {
    // (1) 하늘 기둥(구름 발판): 지면 기둥 없이 허공에 떠 있는 연꽃 발판 — 경지 색(Stage 1 colorTier hex)으로 빛난다.
    for (const p of spec.plumPoles) {
      if (!p.sky) continue;
      const lx = p.x - spec.cx, lz = p.z - spec.cz, h = p.h - spec.by;
      const R = p.r;
      const col = parseInt(String(p.hex || "#ffffff").replace("#", ""), 16) || 0xffffff;
      const isSummit = !!p.summit;
      const bodyMat = new THREE.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: isSummit ? 0.55 : 0.30,
        shininess: 60, specular: 0xffffff, flatShading: true });
      bodyMat.userData.sharedMat = true;
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.82, 0.16, isSummit ? 28 : 20), bodyMat);
      deck.position.set(lx, h - 0.08, lz); deck.castShadow = true; deck.receiveShadow = true; g.add(deck);
      const rimMat = new THREE.MeshPhongMaterial({ color: 0xf2d27a, emissive: 0x6a5216, emissiveIntensity: 0.5,
        shininess: 70, specular: 0xfff2c0, flatShading: true });
      rimMat.userData.sharedMat = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, isSummit ? 0.07 : 0.055, 6, isSummit ? 40 : 28), rimMat);
      rim.rotation.x = Math.PI / 2; rim.position.set(lx, h - 0.03, lz); g.add(rim);
      for (let k = 0; k < 5; k++) { // 연꽃 꽃잎 5장
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const pet = sph(R * 0.2, 6, 4, 0xfff0f4);
        pet.scale.y = 0.22;
        pet.position.set(lx + Math.cos(a) * R * 0.5, h + 0.012, lz + Math.sin(a) * R * 0.5); g.add(pet);
      }
      const stemMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.30, depthWrite: false });
      const stem = new THREE.Mesh(new THREE.ConeGeometry(R * 0.72, isSummit ? 2.6 : 1.5, 14, 1, true), stemMat);
      stem.rotation.x = Math.PI; stem.position.set(lx, h - 0.16 - (isSummit ? 1.3 : 0.75), lz); g.add(stem);
      const puffMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.28, depthWrite: false });
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + (p.tier || 0) * 0.7;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(R * (0.34 + 0.08 * k), 8, 6), puffMat);
        puff.scale.y = 0.55; puff.position.set(lx + Math.cos(a) * R * 0.85, h - 0.5 - k * 0.22, lz + Math.sin(a) * R * 0.85);
        g.add(puff);
      }
      // 진행 링·윗면 글로우 (그룹 안에 두어 staticBatch 병합에서 빠진다 — 동적으로 색이 바뀐다)
      const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false });
      const discMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false });
      const fg = new THREE.Group(); fg.position.set(lx, h, lz); g.add(fg);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.9, 0.045, 6, 40), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; fg.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.86, 32), discMat);
      disc.rotation.x = -Math.PI / 2; disc.position.y = 0.035; fg.add(disc);
      climbFx.poles[p.index] = { index: p.index, x: lx, y: h, z: lz, r: R, tier: p.tier, sky: true,
        baseColor: col, ringMat, discMat, ring, disc };
    }

    // (2) 1차 범인 승종(8번 기둥 · 청동 동종): 지면에서 솟은 붉은 깃대 · 청동 종 · 금빛 빛줄기
    if (spec.tierBell) {
      const tb = spec.tierBell;
      const sTop = PLUM_CLIMB_POLES[PLUM_CLIMB_TIER_BELL_INDEX];
      const sx = sTop.lx, sz = sTop.lz, deckH = sTop.h;
      const px = sx + 1.12, pz = sz;
      C(0.16, 0.20, 0.16, style.stoneDark, px, 0.08, pz, 10, "stone");
      C(0.075, 0.095, deckH + 3.15, 0x8a2f22, px, (deckH + 3.15) / 2, pz, 10);
      C(0.11, 0.10, 0.10, style.gold, px, deckH + 3.18, pz, 10);
      const fin = sph(0.13, 8, 6, style.gold); fin.position.set(px, deckH + 3.36, pz); g.add(fin);
      const armY = deckH + 1.86, armLen = 0.30;
      box(armLen, 0.06, 0.06, style.woodDark, px - armLen / 2, armY, pz, g);
      box(0.05, 0.34, 0.05, style.woodDark, px - 0.06, armY - 0.17, pz, g);
      const bellPivot = new THREE.Group(); bellPivot.position.set(tb.lx, armY, pz); g.add(bellPivot);
      const bellDrop = armY - (deckH + PLUM_CLIMB_BELL.heightAboveDeck);
      cyl(0.012, 0.012, Math.max(0.05, bellDrop - 0.14), 0x5a3c22, 0, -(bellDrop - 0.14) / 2, 0, bellPivot, 6);
      const bellMat = new THREE.MeshPhongMaterial({ color: 0xb98a3a, emissive: 0x4a3210, emissiveIntensity: 0.35,
        shininess: 46, specular: 0x6a5a30, flatShading: true });
      const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.185, 0.34, 12), bellMat);
      bellBody.position.set(0, -bellDrop, 0); bellBody.castShadow = true; bellPivot.add(bellBody);
      const bellRim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.026, 6, 18), bellMat);
      bellRim.rotation.x = Math.PI / 2; bellRim.position.set(0, -bellDrop - 0.17, 0); bellPivot.add(bellRim);
      const bellTop = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 6, 14), bellMat);
      bellTop.position.set(0, -bellDrop + 0.19, 0); bellPivot.add(bellTop);
      const clapper = sph(0.045, 6, 5, 0x6a4a2e); clapper.position.set(0, -bellDrop - 0.20, 0); bellPivot.add(clapper);
      const bellHaloMat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.22, depthWrite: false });
      const bellHalo = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), bellHaloMat);
      bellHalo.position.set(tb.lx, deckH + PLUM_CLIMB_BELL.heightAboveDeck, pz); g.add(bellHalo);
      const bannerPivot = new THREE.Group(); bannerPivot.position.set(px, deckH + 2.72, pz); g.add(bannerPivot);
      box(0.70, 0.05, 0.05, style.woodDark, 0.34, 0.02, 0, bannerPivot);
      box(0.56, 1.20, 0.035, style.cloth[0], 0.32, -0.64, 0, bannerPivot);
      box(0.56, 0.11, 0.045, style.gold, 0.32, -0.09, 0, bannerPivot);
      box(0.56, 0.07, 0.045, style.gold, 0.32, -1.22, 0, bannerPivot);
      box(0.05, 1.02, 0.04, style.gold, 0.32, -0.65, 0.02, bannerPivot);
      const emblem = sph(0.11, 8, 6, style.gold); emblem.scale.z = 0.2;
      emblem.position.set(0.32, -0.52, 0.035); bannerPivot.add(emblem);
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.10,
        depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.24, 5.4, 12, 1, true), beamMat);
      beam.position.set(sx, deckH + 2.9, sz); g.add(beam);
      const beaconRingMat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.36, depthWrite: false });
      const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.045, 6, 44), beaconRingMat);
      beaconRing.rotation.x = Math.PI / 2; beaconRing.position.set(sx, deckH + 0.55, sz); g.add(beaconRing);
      const chimeMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0, depthWrite: false });
      const chimeRing = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.075, 8, 44), chimeMat);
      chimeRing.rotation.x = Math.PI / 2;
      chimeRing.position.set(sx, deckH + PLUM_CLIMB_BELL.heightAboveDeck, sz);
      chimeRing.visible = false; g.add(chimeRing);
      climbFx.tierBell = bellBody; climbFx.tierBellHalo = bellHalo; climbFx.tierBellPivot = bellPivot;
      climbFx.tierBannerPivot = bannerPivot; climbFx.tierBeacon = beam; climbFx.tierBeaconRing = beaconRing;
      climbFx.tierChimeRing = chimeRing;
      climbFx.tierBellPos = { x: tb.lx, y: deckH + PLUM_CLIMB_BELL.heightAboveDeck, z: pz };
    }

    // (3) 2차 천상 현경 승종(24번 기둥 61.58m · 백금 성광 종) — 구름 고리 · 떠도는 성광 · 하늘 빛기둥
    if (spec.summitBell) {
      const sb = spec.summitBell;
      const sTop = PLUM_CLIMB_POLES[PLUM_CLIMB_SUMMIT_INDEX];
      const sx = sTop.lx, sz = sTop.lz, deckH = sTop.h;
      const skyG = new THREE.Group(); skyG.position.set(sx, deckH, sz); g.add(skyG);
      const bLocal = { x: sb.lx - sx, z: sb.lz - sz };
      const armY = PLUM_CLIMB_SKY_BELL.heightAboveDeck + 0.92; // skyG 기준(발판 윗면 = 0)
      // 종을 매다는 떠 있는 성광 고리(작은 금고리+보주)와 사슬
      const hangerMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.9, depthWrite: false });
      const hanger = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 24), hangerMat);
      hanger.rotation.x = Math.PI / 2; hanger.position.set(bLocal.x, armY, bLocal.z); skyG.add(hanger);
      const hangerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), hangerMat);
      hangerOrb.position.set(bLocal.x, armY + 0.22, bLocal.z); skyG.add(hangerOrb);
      const bellPivot = new THREE.Group(); bellPivot.position.set(bLocal.x, armY, bLocal.z); skyG.add(bellPivot);
      const bellDrop = armY - PLUM_CLIMB_SKY_BELL.heightAboveDeck;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, bellDrop - 0.2, 6), hangerMat);
      chain.position.set(0, -(bellDrop - 0.2) / 2, 0); bellPivot.add(chain);
      const skyBellMat = new THREE.MeshPhongMaterial({ color: 0xfff6da, emissive: 0xffe49a, emissiveIntensity: 0.55,
        shininess: 90, specular: 0xffffff, flatShading: true });
      const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.27, 0.46, 16), skyBellMat);
      bellBody.position.set(0, -bellDrop, 0); bellBody.castShadow = true; bellPivot.add(bellBody);
      const bellRim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 8, 24), skyBellMat);
      bellRim.rotation.x = Math.PI / 2; bellRim.position.set(0, -bellDrop - 0.23, 0); bellPivot.add(bellRim);
      const bellTop = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.03, 8, 18), skyBellMat);
      bellTop.position.set(0, -bellDrop + 0.26, 0); bellPivot.add(bellTop);
      const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), skyBellMat);
      clapper.position.set(0, -bellDrop - 0.27, 0); bellPivot.add(clapper);
      const bellHaloMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.2, depthWrite: false });
      const bellHalo = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 10), bellHaloMat);
      bellHalo.position.set(bLocal.x, PLUM_CLIMB_SKY_BELL.heightAboveDeck, bLocal.z); skyG.add(bellHalo);
      // 금빛 기원 깃발: 발판 서쪽 가장자리에서 떠오르는 성광 기둥 (동쪽은 성광 종이 차지한다)
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 2.9, 10),
        new THREE.MeshPhongMaterial({ color: 0xfff3c4, emissive: 0xc9a94a, emissiveIntensity: 0.4, shininess: 80, flatShading: true }));
      spire.position.set(-1.18, 1.45, -0.15); skyG.add(spire);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 9, 6), hangerMat);
      fin.position.set(-1.18, 2.98, -0.15); skyG.add(fin);
      const bannerPivot = new THREE.Group(); bannerPivot.position.set(-1.18, 2.72, -0.15); skyG.add(bannerPivot);
      box(0.70, 0.05, 0.05, 0xd9b13d, 0.34, 0.02, 0, bannerPivot);
      box(0.56, 1.25, 0.035, 0xffe08a, 0.32, -0.66, 0, bannerPivot);
      box(0.56, 0.11, 0.045, 0xffd75e, 0.32, -0.09, 0, bannerPivot);
      box(0.56, 0.07, 0.045, 0xffd75e, 0.32, -1.27, 0, bannerPivot);
      // 구름 고리: 발판 둘레를 감싸 떠도는 반투명 구름 방울 10개 + 옅은 빛 고리
      const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
      const cloudRingMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.5, depthWrite: false });
      const cloudRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.11, 8, 64), cloudRingMat);
      cloudRing.rotation.x = Math.PI / 2; cloudRing.position.set(0, -0.35, 0); skyG.add(cloudRing);
      const cloudPuffs = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.55 + (k % 3) * 0.14, 10, 7), cloudMat);
        puff.scale.set(1.5, 0.5, 0.95);
        puff.position.set(Math.cos(a) * 2.45, -0.35 + (k % 2 ? 0.16 : -0.12), Math.sin(a) * 2.45);
        skyG.add(puff); cloudPuffs.push({ mesh: puff, a, baseY: puff.position.y });
      }
      // 떠도는 성광 알 8개 (구름 고리 위를 천천히 돈다)
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0.92, depthWrite: false });
      const skyOrbs = [];
      for (let k = 0; k < 8; k++) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), orbMat);
        orb.position.set(Math.cos(k * 0.785) * 2.0, 0.35 + (k % 2) * 0.2, Math.sin(k * 0.785) * 2.0);
        skyG.add(orb); skyOrbs.push(orb);
      }
      // 하늘로 뻗는 성광 빛기둥 (멀리서도 소림 매화장이 보인다) — 속과 겉 두 겹
      const skyBeamMat = new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.26,
        depthWrite: false, side: THREE.DoubleSide });
      const skyBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 0.30, 20, 16, 1, true), skyBeamMat);
      skyBeam.position.set(bLocal.x, 12.5, bLocal.z); skyG.add(skyBeam); // 발판 +2.5m 위에서 시작 (종·주인공을 가리지 않는다)
      const skyBeamCoreMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8, transparent: true, opacity: 0.22,
        depthWrite: false, side: THREE.DoubleSide });
      const skyBeamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.14, 20, 12, 1, true), skyBeamCoreMat);
      skyBeamCore.position.set(bLocal.x, 12.5, bLocal.z); skyG.add(skyBeamCore);
      // 사방으로 떠오르는 빛알(모트) — 나선 전체를 61.58m 위로 감아 오른다
      const moteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, depthWrite: false });
      const skyMotes = [];
      for (let k = 0; k < 16; k++) {
        const mote = new THREE.Mesh(new THREE.SphereGeometry(0.055 + (k % 3) * 0.02, 6, 4), moteMat);
        const mp = spec.plumPoles[8 + k];
        mote.position.set(mp.x - spec.cx, mp.h - spec.by + 0.35, mp.z - spec.cz);
        g.add(mote);
        skyMotes.push({ mesh: mote, x: mp.x - spec.cx, z: mp.z - spec.cz, baseY: mp.h - spec.by + 0.35, ph: k * 0.7 });
      }
      // 정상 둘레 금빛 고리 + 완주 순간 퍼지는 성광 충격 링
      const beaconRingMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.4, depthWrite: false });
      const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.05, 6, 52), beaconRingMat);
      beaconRing.rotation.x = Math.PI / 2; beaconRing.position.set(0, 0.55, 0); skyG.add(beaconRing);
      const chimeMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0, depthWrite: false });
      const chimeRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.085, 8, 52), chimeMat);
      chimeRing.rotation.x = Math.PI / 2; chimeRing.position.set(bLocal.x - 0, PLUM_CLIMB_SKY_BELL.heightAboveDeck - 0.02, bLocal.z);
      chimeRing.visible = false; skyG.add(chimeRing);
      climbFx.bell = bellBody; climbFx.bellHalo = bellHalo; climbFx.bellPivot = bellPivot;
      climbFx.bannerPivot = bannerPivot; climbFx.beacon = skyBeam; climbFx.beaconRing = beaconRing;
      climbFx.chimeRing = chimeRing;
      climbFx.cloudRing = cloudRing; climbFx.cloudPuffs = cloudPuffs; climbFx.skyOrbs = skyOrbs;
      climbFx.skyBeam = skyBeam; climbFx.skyMotes = skyMotes; climbFx.skyG = skyG;
      climbFx.summit = { x: sx, y: deckH, z: sz };
      climbFx.bellPos = { x: sb.lx, y: deckH + PLUM_CLIMB_SKY_BELL.heightAboveDeck, z: sb.lz };
    }

    // (4) 다음 목표 기둥 위에 떠서 까딱거리는 금빛 고리 + 화살표
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.95, depthWrite: false });
    const halo = new THREE.Group();
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.055, 8, 32), haloMat);
    haloRing.rotation.x = -Math.PI / 2; halo.add(haloRing);
    const haloArrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 4), haloMat);
    haloArrow.rotation.x = Math.PI; haloArrow.position.y = 0.64; halo.add(haloArrow);
    g.add(halo);
    climbFx.halo = halo;
  }
}

/**
 * 매화장 등반 코스의 동적 시각 갱신 (main.js syncMeshes에서 매 프레임 호출).
 *  · 다음 목표 기둥: 금빛 링+윗면 글로우+머리 위 고리/화살표가 둥실둥실
 *  · 밟은 기둥: 옥빛 링·글로우 (어디까지 왔는지 한눈에)
 *  · 승종·깃발 살랑임 · 정상 비컨 · 완주 금빛 충격 링
 */
export function updatePlumClimbVisuals(dt = 1 / 60, nowMs = 0) {
  const fx = M.plumClimbFx;
  if (!fx) return;
  const t = nowMs / 1000;
  const run = S.plumClimb;
  const N = fx.poles.length;
  for (const fp of fx.poles) {
    if (!fp) continue;
    const vis = climbPoleVisualState(run, fp.index, N);
    const base = fp.baseColor ?? 0xd9b13d;
    if (vis === "next") {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      fp.ringMat.color.setHex(0xffd75e); fp.ringMat.opacity = 0.78 + 0.22 * pulse;
      fp.discMat.color.setHex(0xffd75e); fp.discMat.opacity = 0.13 + 0.10 * pulse;
    } else if (vis === "done") {
      fp.ringMat.color.setHex(0x5fd69a); fp.ringMat.opacity = 0.78;
      fp.discMat.color.setHex(0x5fd69a); fp.discMat.opacity = 0.16;
    } else {
      fp.ringMat.color.setHex(base); fp.ringMat.opacity = fp.sky ? 0.42 : 0.32;
      fp.discMat.color.setHex(base); fp.discMat.opacity = fp.sky ? 0.05 : 0;
    }
  }
  if (fx.halo) {
    const target = climbTargetIndex(run, N);
    const p = fx.poles[target];
    if (p) {
      fx.halo.visible = true;
      fx.halo.position.set(p.x, p.y + 0.86 + Math.sin(t * 2.6) * 0.10, p.z);
      const k = (p.r / 0.7) * (1 + 0.06 * Math.sin(t * 4.2));
      fx.halo.scale.set(k, 1, k);
      fx.halo.rotation.y = t * 1.1;
    } else fx.halo.visible = false;
  }
  // ── 1차 범인 승종(8번 기둥 · 청동 동종) ──
  if (fx.tierBannerPivot) {
    fx.tierBannerPivot.rotation.y = Math.sin(t * 1.15) * 0.16;
    fx.tierBannerPivot.rotation.z = Math.sin(t * 1.55 + 0.6) * 0.065;
  }
  if (fx.tierBellPivot) {
    fx.tierBellPivot.rotation.z = Math.sin(t * 1.4) * 0.055;
    fx.tierBellPivot.rotation.x = Math.sin(t * 1.05 + 1) * 0.035;
  }
  if (fx.tierBeaconRing) {
    fx.tierBeaconRing.rotation.z = t * 0.32;
    fx.tierBeaconRing.position.y = PLUM_CLIMB_POLES[PLUM_CLIMB_TIER_BELL_INDEX].h + 0.55 + Math.sin(t * 1.2) * 0.07;
  }
  if (fx.tierBeacon) fx.tierBeacon.material.opacity = 0.08 + 0.04 * Math.sin(t * 1.7);
  if (fx.tierBellHalo) {
    const onTier = !!(run && run.active && run.reached >= PLUM_CLIMB_TIER_BELL_INDEX && !run.tierBellRung);
    fx.tierBellHalo.material.opacity = onTier ? 0.55 + 0.34 * Math.sin(t * 5) : 0.18 + 0.08 * Math.sin(t * 2.1);
    fx.tierBellHalo.scale.setScalar(onTier ? 1 + 0.12 * Math.sin(t * 5) : 1);
  }
  if (fx.tierChimeRing) {
    if (fx.tierChimeT > 0) {
      fx.tierChimeT = Math.max(0, fx.tierChimeT - Math.max(0, dt));
      const k = 1 - fx.tierChimeT;
      fx.tierChimeRing.visible = true;
      fx.tierChimeRing.scale.setScalar(0.5 + k * 3.2);
      fx.tierChimeRing.material.opacity = Math.max(0, 0.85 * (1 - k));
    } else fx.tierChimeRing.visible = false;
  }
  // ── 2차 천상 현경 승종(24번 기둥 · 성광 종) + 구름 고리 ──
  if (fx.bannerPivot) {
    fx.bannerPivot.rotation.y = Math.sin(t * 1.15) * 0.16;
    fx.bannerPivot.rotation.z = Math.sin(t * 1.55 + 0.6) * 0.065;
  }
  if (fx.bellPivot) {
    fx.bellPivot.rotation.z = Math.sin(t * 1.4) * 0.055;
    fx.bellPivot.rotation.x = Math.sin(t * 1.05 + 1) * 0.035;
  }
  if (fx.beaconRing) {
    fx.beaconRing.rotation.z = t * 0.32;
    fx.beaconRing.position.y = 0.55 + Math.sin(t * 1.2) * 0.07;
  }
  if (fx.beacon) fx.beacon.material.opacity = 0.22 + 0.06 * Math.sin(t * 1.7);
  if (fx.bellHalo) {
    const onSummit = !!(run && run.active && run.reached >= N - 1);
    fx.bellHalo.material.opacity = onSummit ? 0.5 + 0.34 * Math.sin(t * 5) : 0.24 + 0.08 * Math.sin(t * 2.1);
    fx.bellHalo.scale.setScalar(onSummit ? 1 + 0.12 * Math.sin(t * 5) : 1);
  }
  if (fx.cloudRing) fx.cloudRing.rotation.z = t * 0.16;
  if (fx.cloudPuffs && fx.cloudPuffs.length) {
    for (const c of fx.cloudPuffs) {
      c.mesh.position.y = c.baseY + Math.sin(t * 0.8 + c.a * 2) * 0.09;
      c.mesh.rotation.y = c.a + t * 0.1;
    }
  }
  if (fx.skyOrbs && fx.skyOrbs.length) {
    for (let i = 0; i < fx.skyOrbs.length; i++) {
      const o = fx.skyOrbs[i];
      const a = t * 0.5 + i * 0.785;
      o.position.x = Math.cos(a) * 2.0; o.position.z = Math.sin(a) * 2.0;
      o.position.y = 0.35 + Math.sin(t * 1.6 + i) * 0.18;
    }
  }
  if (fx.skyMotes && fx.skyMotes.length) {
    for (const mo of fx.skyMotes) {
      const up = ((t * 0.45 + mo.ph) % 1);
      mo.mesh.position.set(mo.x + Math.sin(t * 0.7 + mo.ph) * 0.25, mo.baseY + up * 2.6, mo.z + Math.cos(t * 0.6 + mo.ph) * 0.25);
      mo.mesh.material.opacity = 0.65;
      mo.mesh.scale.setScalar(0.7 + 0.5 * Math.sin(Math.PI * up));
    }
  }
  if (fx.chimeRing) {
    if (fx.chimeT > 0) {
      fx.chimeT = Math.max(0, fx.chimeT - Math.max(0, dt));
      const k = 1 - fx.chimeT;
      fx.chimeRing.visible = true;
      fx.chimeRing.scale.setScalar(0.5 + k * 3.4);
      fx.chimeRing.material.opacity = Math.max(0, 0.85 * (1 - k));
    } else fx.chimeRing.visible = false;
  }
}

// ── 약초밭 솟음·채집 동적 시각 (소림 파일럿, herbGame) ────────────────
// 상태는 S.herbGame(herb-gathering.js 순수 로직)을 그대로 읽어, 솟은 약초 메시를 만들고
// 단계(솟음→무성→시듦)에 맞춰 흔들·색·경고 링을 바꾼다. 뽑히면 꽃잎·불똥 버스트.
const HERB_SOIL_Y = 0.402; // 화단 흙 윗면(0.40) 바로 위
const _herbColA = new THREE.Color(), _herbColB = new THREE.Color();

function herbFxGeos() {
  const g = {};
  const geo = (key, make) => { const x = make(); x.userData.shared = true; g[key] = x; return x; };
  geo("leaf", () => new THREE.ConeGeometry(0.15, 0.5, 6));
  geo("petal", () => new THREE.ConeGeometry(0.11, 0.4, 6));
  geo("stem", () => new THREE.CylinderGeometry(0.022, 0.032, 0.42, 6));
  geo("stemTall", () => new THREE.CylinderGeometry(0.03, 0.045, 0.6, 6));
  geo("bud", () => new THREE.SphereGeometry(0.125, 8, 6));
  geo("budCore", () => new THREE.SphereGeometry(0.055, 6, 5));
  geo("core", () => new THREE.SphereGeometry(0.115, 8, 6));
  geo("aura", () => new THREE.SphereGeometry(0.36, 10, 8));
  geo("spark", () => new THREE.SphereGeometry(0.042, 6, 4));
  geo("ring", () => new THREE.TorusGeometry(0.44, 0.036, 6, 30));
  geo("ringBig", () => new THREE.TorusGeometry(0.56, 0.042, 6, 32));
  geo("disc", () => new THREE.CircleGeometry(0.44, 24));
  geo("burstPetal", () => new THREE.ConeGeometry(0.085, 0.2, 5));
  geo("burstFlash", () => new THREE.SphereGeometry(0.22, 8, 6));
  // 영초 빛기둥 표식 — 12m 높이로 하늘로 뻗는 광주(겉옥빛·속금빛)·바닥 후광·떠오르는 불티
  geo("pillarOuter", () => new THREE.CylinderGeometry(0.16, 0.82, 12, 12, 1, true));
  geo("pillarInner", () => new THREE.CylinderGeometry(0.06, 0.28, 12, 10, 1, true));
  geo("halo", () => new THREE.RingGeometry(0.55, 1.6, 28));
  geo("mote", () => new THREE.SphereGeometry(0.085, 6, 4));
  return g;
}

/** 약초 한 포기 메시: 흔한 약초(옥빛 잎 3장 + 꽃봉오리 + 초록 고리) / 영초(금옥 연꽃 + 빛기둥 + 떠오르는 불티). */
function buildHerbSproutSprite(kind, geo) {
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  const mats = [];
  const phong = (color, emissive = 0x000000, emissiveIntensity = 0) => {
    const m = new THREE.MeshPhongMaterial({ color, shininess: 16, flatShading: true, emissive, emissiveIntensity });
    mats.push(m); return m;
  };
  const basic = (color, opacity) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    mats.push(m); return m;
  };
  const mesh = (g, mat, x, y, z, parent) => {
    const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); parent.add(o); return o;
  };
  const sp = { group, body, mats, kind, tints: [], ring: null, ringMat: null, discMat: null, ring2: null, ring2Mat: null,
    aura: null, core: null, coreMat: null, sparks: [],
    pillar: null, pillarOuterMat: null, pillarInnerMat: null, halo: null, haloMat: null, motes: [] };
  const tint = (mat, baseHex) => { sp.tints.push({ mat, base: baseHex, dry: kind === "spirit" ? 0xd9b25a : 0xb08a3a }); return mat; };
  if (kind === "spirit") {
    mesh(geo.stemTall, phong(0x4fbf8a, 0x14503a, 0.6), 0, 0.30, 0, body);
    const leafMat = tint(phong(0x63e0a0, 0x1f8a58, 0.55), 0x63e0a0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const l = mesh(geo.petal, leafMat, Math.cos(a) * 0.19, 0.47, Math.sin(a) * 0.19, body);
      l.rotation.set(Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72);
      l.scale.set(1.08, 1.28, 1.08); l.castShadow = true;
    }
    const goldMat = tint(phong(0xf5d15a, 0x9a701a, 0.75), 0xf5d15a);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const l = mesh(geo.petal, goldMat, Math.cos(a) * 0.08, 0.63, Math.sin(a) * 0.08, body);
      l.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
      l.scale.set(0.72, 1.02, 0.72); l.castShadow = true;
    }
    sp.coreMat = basic(0xffe58a, 0.95);
    sp.core = mesh(geo.core, sp.coreMat, 0, 0.74, 0, body);
    const auraMat = basic(0xffe07a, 0.2);
    sp.aura = mesh(geo.aura, auraMat, 0, 0.66, 0, body);
    sp.ringMat = basic(0xffd75e, 0.85);
    sp.ring = mesh(geo.ringBig, sp.ringMat, 0, 0.045, 0, group); sp.ring.rotation.x = -Math.PI / 2;
    sp.ring2Mat = basic(0xfff0a8, 0.5);
    sp.ring2 = mesh(geo.ring, sp.ring2Mat, 0, 0.62, 0, body); sp.ring2.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const sm = basic(0xfff2b8, 0.9);
      const s = mesh(geo.spark, sm, 0, 0.7, 0, body);
      sp.sparks.push({ mesh: s, mat: sm, phase: i / 5, ang: i * 2.4 });
    }
    // 하늘로 뻗는 영초 빛기둥 표식 — 반대쪽 끝에서도 한눈에 보인다
    sp.pillar = new THREE.Group();
    group.add(sp.pillar);
    sp.pillarOuterMat = basic(0x86e9ba, 0.32);
    sp.pillarOuterMat.blending = THREE.AdditiveBlending; sp.pillarOuterMat.side = THREE.DoubleSide;
    const beamOuter = mesh(geo.pillarOuter, sp.pillarOuterMat, 0, 6.0, 0, sp.pillar);
    beamOuter.castShadow = false; beamOuter.receiveShadow = false;
    sp.pillarInnerMat = basic(0xfff1b0, 0.46);
    sp.pillarInnerMat.blending = THREE.AdditiveBlending; sp.pillarInnerMat.side = THREE.DoubleSide;
    const beamInner = mesh(geo.pillarInner, sp.pillarInnerMat, 0, 6.0, 0, sp.pillar);
    beamInner.castShadow = false; beamInner.receiveShadow = false;
    sp.haloMat = basic(0xffe07a, 0.5);
    sp.haloMat.blending = THREE.AdditiveBlending; sp.haloMat.side = THREE.DoubleSide;
    sp.halo = mesh(geo.halo, sp.haloMat, 0, 0.06, 0, group);
    sp.halo.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const mm = basic(0xfff2b0, 0.9);
      mm.blending = THREE.AdditiveBlending;
      const mote = mesh(geo.mote, mm, 0, 0.6, 0, sp.pillar);
      sp.motes.push({ mesh: mote, mat: mm, phase: i / 8, ang: i * 1.7, rad: 0.24 + (i % 3) * 0.16 });
    }
  } else {
    mesh(geo.stem, phong(0x3d8a3a), 0, 0.21, 0, body);
    const leafMat = tint(phong(0x58b856), 0x58b856);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const l = mesh(geo.leaf, leafMat, Math.cos(a) * 0.1, 0.27, Math.sin(a) * 0.1, body);
      l.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); l.castShadow = true;
    }
    const budMat = tint(phong(0xffd9e8, 0x5a2a3a, 0.25), 0xffd9e8);
    const bud = mesh(geo.bud, budMat, 0, 0.55, 0, body); bud.castShadow = true;
    sp.coreMat = basic(0xffe58a, 0.9);
    sp.core = mesh(geo.budCore, sp.coreMat, 0, 0.64, 0, body);
    sp.ringMat = basic(0x7be07a, 0.7);
    sp.ring = mesh(geo.ring, sp.ringMat, 0, 0.04, 0, group); sp.ring.rotation.x = -Math.PI / 2;
    sp.discMat = basic(0x8ef08a, 0.12);
    const disc = mesh(geo.disc, sp.discMat, 0, 0.028, 0, group); disc.rotation.x = -Math.PI / 2;
  }
  return sp;
}

function animateHerbSprout(sp, s, t) {
  const SP = HERB_ROUND;
  // 솟기 팝: 0.4초 동안 0.2→1 (살짝 넘쳤다가 내려온다)
  let pop = 1;
  if (s.age < SP.sproutSec) {
    const k = Math.max(0, Math.min(1, s.age / SP.sproutSec));
    pop = k < 0.72 ? (k / 0.72) * 1.14 : 1.14 - 0.14 * ((k - 0.72) / 0.28);
  }
  const wiltStart = SP.sproutSec + s.ripeDur;
  const wilt = s.age <= wiltStart ? 0 : Math.max(0, Math.min(1, (s.age - wiltStart) / SP.wiltSec));
  const ph = (s.id * 1.7) % 6.283;
  // 기울기: 시들수록 축 늘어지고, 무성할 때는 약초가 바람에 살랑인다
  sp.group.rotation.z = wilt * 0.42 + Math.sin(t * 2.2 + ph) * 0.035 * (1 - wilt);
  sp.group.rotation.x = Math.sin(t * 1.9 + ph) * 0.03 * (1 - wilt);
  sp.group.scale.setScalar(Math.max(0.04, pop * (1 - wilt * 0.22)));
  sp.body.position.y = wilt > 0 ? 0 : Math.sin(t * 2.8 + ph) * 0.03;
  // 빛기둥은 땅에 꽂은 채 수직·풀높이를 유지한다 (약초 기울기·팝에 흔들리지 않게 상쇄)
  if (sp.pillar) {
    const gs = sp.group.scale.x || 1;
    sp.pillar.rotation.z = -sp.group.rotation.z; sp.pillar.rotation.x = -sp.group.rotation.x;
    sp.pillar.scale.setScalar(1 / Math.max(0.05, gs));
  }
  // 색: 시들면 옥빛이 누렇게 마른 빛으로
  const dryK = Math.min(1, wilt * 2.4);
  for (const tnt of sp.tints) {
    _herbColA.setHex(tnt.base); _herbColB.setHex(tnt.dry);
    tnt.mat.color.copy(_herbColA.lerp(_herbColB, dryK));
    tnt.mat.emissiveIntensity = (sp.kind === "spirit" ? 0.6 : 0.25) * (1 - dryK);
  }
  // 고리: 무성하면 은은히 숨쉬고, 시들면 호박색 경고등처럼 빠르게 깜박이며 커진다
  if (sp.ringMat) {
    if (wilt > 0) {
      const pulse = Math.abs(Math.sin(t * 10 + ph));
      sp.ringMat.color.setHex(0xffb347);
      sp.ringMat.opacity = 0.45 + 0.5 * pulse;
      if (sp.kind === "common") sp.ring.scale.setScalar(1 + 0.16 * pulse);
      else sp.ring.scale.setScalar(1.0 + 0.16 * pulse);
    } else {
      sp.ringMat.color.setHex(sp.kind === "spirit" ? 0xffd75e : 0x7be07a);
      sp.ringMat.opacity = (sp.kind === "spirit" ? 0.72 : 0.6) + 0.22 * Math.sin(t * 3.1 + ph);
      sp.ring.scale.setScalar(1);
      sp.ring.rotation.z = t * 0.7 + ph;
    }
  }
  if (sp.discMat) { sp.discMat.color.setHex(wilt > 0 ? 0xffb347 : 0x8ef08a); sp.discMat.opacity = (wilt > 0 ? 0.16 : 0.1) + 0.05 * Math.sin(t * 3 + ph); }
  if (sp.coreMat) sp.coreMat.opacity = (sp.kind === "spirit" ? 0.85 : 0.75) + 0.15 * Math.sin(t * 4 + ph);
  if (sp.aura) sp.aura.material.opacity = (0.16 + 0.08 * Math.sin(t * 3 + ph)) * (1 - dryK * 0.7);
  if (sp.ring2) { sp.ring2.rotation.z = -t * 0.9; sp.ring2Mat.opacity = (0.42 + 0.18 * Math.sin(t * 4)) * (1 - dryK * 0.8); }
  if (sp.sparks.length) {
    for (const sk of sp.sparks) {
      const k = (t * 0.55 + sk.phase) % 1;
      const rad = 0.3 * (0.55 + 0.45 * (1 - k));
      sk.mesh.position.set(Math.cos(sk.ang + t * 0.9) * rad, 0.5 + k * 1.15, Math.sin(sk.ang + t * 0.9) * rad);
      sk.mat.opacity = Math.sin(Math.PI * k) * 0.95 * (1 - dryK * 0.85);
    }
  }
  // 영초 빛기둥: 위엄있게 옥금빛으로 숨쉬고, 시들기 시작하면 호박빛으로 빠르게 맥동한다
  if (sp.pillarOuterMat) {
    const amber = wilt > 0;
    const pulse = 0.5 + 0.5 * Math.sin(t * (amber ? 9 : 2.4) + ph);
    const grow = Math.max(0.05, Math.min(1, s.age / Math.max(0.01, SP.sproutSec)));
    sp.pillarOuterMat.color.setHex(amber ? 0xffa63a : 0x7fe4b0);
    sp.pillarOuterMat.opacity = (0.24 + 0.16 * pulse) * (1 - dryK * 0.25) * grow;
    sp.pillarInnerMat.color.setHex(amber ? 0xffe0a0 : 0xfff2b8);
    sp.pillarInnerMat.opacity = (0.38 + 0.22 * pulse) * (1 - dryK * 0.25) * grow;
    sp.haloMat.color.setHex(amber ? 0xffb040 : 0xffe07a);
    sp.haloMat.opacity = (0.4 + 0.3 * pulse) * grow;
    sp.halo.scale.setScalar(1 + 0.16 * pulse);
    for (const m of sp.motes) {
      const k = (t * (amber ? 0.4 : 0.24) + m.phase) % 1;
      const a = m.ang + t * 0.5;
      m.mesh.position.set(Math.cos(a) * m.rad * (1 - k * 0.5), 0.5 + k * 11.2, Math.sin(a) * m.rad * (1 - k * 0.5));
      m.mat.color.setHex(amber ? 0xffd08a : 0xfff4c4);
      m.mat.opacity = Math.sin(Math.PI * k) * 0.95 * grow;
    }
  }
}

function spawnHerbBurst(fx, pick, t) {
  const lx = pick.x - fx.cx, lz = pick.z - fx.cz;
  const spirit = pick.kind === "spirit";
  const life = S.testMode ? 4.5 : 0.8; // 검수 모드(?test=1)에서는 캡처용으로 오래 남는다
  const n = spirit ? 16 : 12;
  const parts = [];
  for (let i = 0; i < n; i++) {
    const h = herbHash01(`${pick.seq}|${i}`), h2 = herbHash01(`${pick.seq}|b|${i}`);
    const col = spirit ? (i % 2 ? 0xffe58a : 0x8ff0c0) : (i % 3 === 0 ? 0xfff0f4 : 0x8fe07a);
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, depthWrite: false });
    const m = new THREE.Mesh(fx.geo.burstPetal, mat);
    m.position.set(lx + Math.cos(h * 6.283) * 0.14, HERB_SOIL_Y + 0.5, lz + Math.sin(h * 6.283) * 0.14);
    const a = h * Math.PI * 2, sp2 = 1.5 + h2 * 1.9;
    m.userData.v = { x: Math.cos(a) * sp2, y: 2.1 + h2 * 1.8, z: Math.sin(a) * sp2, rx: (h - 0.5) * 10, rz: (h2 - 0.5) * 10 };
    m.rotation.set(h * 3, h2 * 3, 0);
    m.scale.setScalar(0.85 + h * 0.5);
    fx.root.add(m);
    parts.push({ mesh: m, mat });
  }
  const ringMat = new THREE.MeshBasicMaterial({ color: spirit ? 0xffe07a : 0x9ff08a, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(fx.geo.ringBig, ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.set(lx, HERB_SOIL_Y + 0.08, lz);
  fx.root.add(ring);
  // 뽑히는 순간의 한 번 번쩍이는 빛방울
  const flashMat = new THREE.MeshBasicMaterial({ color: spirit ? 0xfff2b0 : 0xd8ffc8, transparent: true, opacity: 0.85, depthWrite: false });
  const flash = new THREE.Mesh(fx.geo.burstFlash, flashMat);
  flash.position.set(lx, HERB_SOIL_Y + 0.55, lz);
  fx.root.add(flash);
  fx.bursts.push({ parts, ring, ringMat, flash, flashMat, age: 0, life, x: lx, z: lz });
}

/**
 * 약초밭 솟음·채집 시각 갱신 (main.js syncMeshes에서 매 프레임 호출).
 *  · S.herbGame.sprouts 를 그대로 그린다: 솟음 팝 → 무성(둥실+고리) → 시듦(기울기+누른 빛+호박 경고 링)
 *  · 뽑히면(lastPick.seq 변화) 꽃잎·불똥 버스트 + 퍼지는 링
 */
export function updateHerbGameVisuals(dt = 1 / 60, nowMs = 0) {
  const fx = M.herbGameFx;
  if (!fx) return;
  const t = nowMs / 1000;
  const st = S.herbGame;
  const live = new Map();
  if (st && st.sprouts) for (const s of st.sprouts) live.set(s.id, s);
  for (const [id, sp] of [...fx.sprouts]) {
    if (live.has(id)) continue;
    fx.root.remove(sp.group);
    for (const m of sp.mats) m.dispose();
    fx.sprouts.delete(id);
  }
  for (const s of live.values()) {
    let sp = fx.sprouts.get(s.id);
    if (!sp) {
      sp = buildHerbSproutSprite(s.kind, fx.geo);
      sp.group.position.set(s.x - fx.cx, HERB_SOIL_Y, s.z - fx.cz);
      fx.root.add(sp.group);
      fx.sprouts.set(s.id, sp);
    }
    animateHerbSprout(sp, s, t);
  }
  if (st && st.lastPick && st.lastPick.seq !== fx.lastPickSeq) {
    fx.lastPickSeq = st.lastPick.seq;
    spawnHerbBurst(fx, st.lastPick, t);
  }
  for (let i = fx.bursts.length - 1; i >= 0; i--) {
    const b = fx.bursts[i];
    b.age += Math.max(0, dt);
    const k = b.age / b.life;
    if (k >= 1) {
      for (const p of b.parts) { fx.root.remove(p.mesh); p.mat.dispose(); }
      fx.root.remove(b.ring); b.ringMat.dispose();
      if (b.flash) { fx.root.remove(b.flash); b.flashMat.dispose(); }
      fx.bursts.splice(i, 1);
      continue;
    }
    const sdt = Math.max(0, dt) * (0.8 / b.life); // 검수 모드의 느린 버스트도 같은 궤적
    for (const p of b.parts) {
      const v = p.mesh.userData.v;
      v.y -= 5.2 * sdt;
      p.mesh.position.x += v.x * sdt; p.mesh.position.y += v.y * sdt; p.mesh.position.z += v.z * sdt;
      p.mesh.rotation.x += v.rx * sdt; p.mesh.rotation.z += v.rz * sdt;
      p.mat.opacity = Math.max(0, 1 - k) ** 0.8;
    }
    b.ring.scale.setScalar(0.3 + k * 2.6);
    b.ringMat.opacity = Math.max(0, 0.95 * (1 - k * 0.9));
    if (b.flash) {
      b.flash.scale.setScalar(0.6 + k * 2.2);
      b.flashMat.opacity = Math.max(0, 0.85 * (1 - k * 3.2));
    }
  }
}

// ── Kit 5: 석비림 · 기원 사당 ───────────────────────────────────────
function pineTree(lx, lz, style) {
  C(0.14, 0.22, 1.8, 0x5a4030, lx, 0.9, lz, 8);
  for (const [r, h, y, col] of [[1.25, 1.35, 2.15, 0x3f7a4a], [1.0, 1.2, 2.95, style.leaf], [0.72, 1.0, 3.7, style.leaf2]]) {
    const c = cone(r, h, 9, col); c.position.set(lx, y, lz); M.chunkGroup.add(c);
  }
}
function plumTree(lx, lz, style) {
  C(0.11, 0.2, 1.5, 0x5a4030, lx, 0.75, lz, 8);
  const b1 = C(0.06, 0.1, 1.2, 0x5a4030, lx + 0.22, 1.75, lz - 0.1, 7); b1.rotation.z = -0.5;
  const b2 = C(0.05, 0.09, 1.1, 0x5a4030, lx - 0.24, 1.7, lz + 0.12, 7); b2.rotation.z = 0.55;
  const cols = [style.flowerA, 0xf7c4d8, 0xfbe2ec];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, rad = 0.35 + (i % 4) * 0.26, y = 1.6 + (i % 5) * 0.32;
    const bl = sph(0.17 + (i % 3) * 0.04, 7, 5, cols[i % 3]);
    bl.position.set(lx + Math.cos(a) * rad, y, lz + Math.sin(a) * rad * 0.9); M.chunkGroup.add(bl);
  }
}
function willowTree(lx, lz, style) {
  C(0.13, 0.22, 1.9, 0x5a4632, lx, 0.95, lz, 8);
  const crown = sph(1.05, 10, 6, style.leaf); crown.scale.y = 0.5; crown.position.set(lx, 2.35, lz); M.chunkGroup.add(crown);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, rad = 0.75 + (i % 3) * 0.16;
    const strand = C(0.035, 0.02, 1.9 + (i % 3) * 0.35, style.leaf2, lx + Math.cos(a) * rad, 1.85, lz + Math.sin(a) * rad, 5);
    strand.rotation.z = Math.cos(a) * 0.08; strand.rotation.x = Math.sin(a) * 0.08;
  }
}
function peonyTree(lx, lz, style) { // 낙양 모란 — 낮은 모란 덤불과 큰 꽃
  C(0.09, 0.14, 0.7, 0x5a4030, lx, 0.35, lz, 7);
  const mound = sph(0.85, 10, 6, style.leaf); mound.scale.y = 0.55; mound.position.set(lx, 0.72, lz); M.chunkGroup.add(mound);
  const cols = [style.flowerA, 0xf7a8c6, 0xfbe2ec, style.flowerB];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.1, rad = 0.25 + (i % 4) * 0.2, y = 0.78 + (i % 4) * 0.16;
    const bl = sph(0.2 + (i % 3) * 0.04, 7, 5, cols[i % cols.length]);
    bl.position.set(lx + Math.cos(a) * rad, y, lz + Math.sin(a) * rad); M.chunkGroup.add(bl);
  }
}
function drawSteleShrine(spec, style, g) {
  const Lx = (c) => c.x - spec.cx, Lz = (c) => c.z - spec.cz;
  const inkTexts = style.steleInk || (spec.style === "shaolin"
    ? ["소림 천년의 길", "달마의 벽", "나한의 권", "선무일여", "마음의 등불", "숭산의 바람"]
    : ["서호의 기원", "맑은 물결", "한 송이 향", "평안한 날", "봄 매화", "기원의 글"]);
  // 디딤돌 (걸어 다니는 길 안내)
  for (let i = 0; i < 5; i++) {
    const st = C(0.5, 0.56, 0.05, style.stoneDark, (i % 2 ? 0.28 : -0.28), 0.085, 6.4 - i * 1.7, 12, "stone");
    st.castShadow = false;
  }
  for (const c of spec.colliders) {
    const lx = Lx(c), lz = Lz(c);
    if (c.kind === "grand_stele") { // 주석비: 계단 받침 + 비신 + 비문 + 구름 머리 + 기와 덮개
      B(c.w, 0.34, c.d, style.stoneDark, lx, 0.17, lz, "stone");
      B(c.w - 0.42, 0.3, c.d - 0.34, style.stone, lx, 0.49, lz, "stone");
      B(c.w - 0.3, 0.1, c.d - 0.24, 0xd9cfa8, lx, 0.69, lz);
      B(1.52, 3.0, 0.46, style.stone, lx, 2.2, lz, "stone");
      const plate = canvasPlate(steleTex(style.grandSteleText || (spec.style === "shaolin" ? "소림석비림" : "서호기원사"), spec.style, 99), 1.22, 2.72);
      plate.position.set(lx, 2.2, lz + 0.238); g.add(plate);
      B(1.94, 0.56, 0.54, style.stoneDark, lx, 3.95, lz, "stone");
      for (const sx of [-1, 1]) {
        const scroll = C(0.24, 0.24, 0.58, style.stoneDark, lx + sx * 0.88, 3.95, lz, 10, "stone"); scroll.rotation.x = Math.PI / 2;
      }
      B(2.14, 0.12, 0.68, style.stoneDark, lx, 4.29, lz);
      const cap = cone(0.8, 0.32, 4, style.roof); cap.position.set(lx, 4.5, lz); cap.rotation.y = Math.PI / 4; g.add(cap);
    } else if (c.kind === "stele") { // 곁 석비 6기 — 받침·머리 모양 제각각
      const slabH = c.top - 0.5 - (c.shape === 0 ? 0.62 : c.shape === 1 ? 0.4 : 0.55);
      B(1.52, 0.26, 1.04, style.stoneDark, lx, 0.13, lz, "stone");
      B(1.24, 0.24, 0.78, style.stone, lx, 0.38, lz, "stone");
      B(1.12, slabH, 0.34, style.stone, lx, 0.5 + slabH / 2, lz, "stone");
      const plate = canvasPlate(steleTex(inkTexts[c.index % inkTexts.length], spec.style, c.index), 0.88, slabH - 0.24);
      plate.position.set(lx, 0.5 + slabH / 2, lz + 0.176); g.add(plate);
      if (c.shape === 0) {
        const cap = C(0.56, 0.56, 0.34, style.stone, lx, 0.5 + slabH + 0.02, lz, 16, "stone"); cap.rotation.x = Math.PI / 2;
      } else if (c.shape === 1) {
        const cap = cone(0.68, 0.4, 4, style.stone); cap.position.set(lx, 0.5 + slabH + 0.2, lz); cap.rotation.y = Math.PI / 4; g.add(cap);
      } else {
        B(1.38, 0.14, 0.56, style.stoneDark, lx, 0.5 + slabH + 0.07, lz);
        B(0.8, 0.2, 0.44, style.stoneDark, lx, 0.5 + slabH + 0.24, lz);
      }
    } else if (c.kind === "pillar") { // 기원 정자 기둥
      C(0.24, 0.28, 0.16, style.stoneDark, lx, 0.16, lz, 10, "stone");
      C(0.13, 0.15, 2.34, style.accent, lx, 0.16 + 1.17, lz, 10);
      B(0.4, 0.12, 0.4, DARK, lx, 2.64, lz);
      B(0.34, 0.1, 0.34, style.gold, lx, 0.58, lz);
    } else if (c.kind === "incense_burner") { // 놋 향로: 불씨 + 향 세 대 + 연기
      B(1.04, 0.16, 1.04, style.stoneDark, lx, 0.08, lz, "stone");
      for (const [ox, oz] of [[-0.32, 0.24], [0.32, 0.24], [0, -0.36]])
        C(0.07, 0.1, 0.46, 0x5a5238, lx + ox, 0.4, lz + oz, 7);
      const belly = sph(0.5, 14, 9, 0x7a6a44); belly.scale.y = 0.8; belly.position.set(lx, 0.95, lz); g.add(belly);
      C(0.42, 0.44, 0.1, 0x5f5436, lx, 1.29, lz, 14);
      C(0.52, 0.42, 0.1, 0x5f5436, lx, 1.4, lz, 14);
      for (const sx of [-1, 1]) B(0.08, 0.26, 0.2, 0x5f5436, lx + sx * 0.52, 1.34, lz);
      C(0.4, 0.4, 0.05, 0x9a9484, lx, 1.43, lz, 14); // 향재
      const ember = sph(0.13, 8, 5, 0xff8a3a); ember.material = glowMat(0xff8a3a, 0.95); ember.scale.y = 0.5;
      ember.position.set(lx, 1.48, lz); g.add(ember); registerLantern(ember, 0xff8a3a, 1.5, 13);
      for (const [ox, tilt] of [[-0.16, -0.08], [0, 0.02], [0.16, 0.1]]) {
        const stick = C(0.018, 0.018, 0.56, 0xb5473a, lx + ox, 1.66, lz, 5); stick.rotation.z = tilt;
        const tip = sph(0.035, 6, 4, 0xffb04a); tip.material = glowMat(0xffb04a, 1);
        tip.position.set(lx + ox - tilt * 0.55, 1.95, lz); g.add(tip);
      }
      for (const [oy, r] of [[2.14, 0.13], [2.34, 0.18], [2.52, 0.13]]) { // 연기 힌트 (따뜻한 빛무리)
        const puff = sph(r, 8, 5, 0xd9d2c2); puff.material = glowMat(0xd9d2c2, 0.2);
        puff.position.set(lx + 0.04, oy, lz - 0.03); g.add(puff);
      }
    } else if (c.kind === "wish_rack") { // 기원 패말 걸이
      for (const sx of [-1, 1]) {
        C(0.08, 0.1, c.top, style.wood, lx + sx * (c.w / 2 - 0.1), c.top / 2, lz, 8);
        B(0.3, 0.1, 0.3, style.stoneDark, lx + sx * (c.w / 2 - 0.1), 0.05, lz, "stone");
      }
      B(c.w, 0.12, 0.14, style.woodDark, lx, c.top - 0.06, lz);
      B(c.w, 0.1, 0.1, style.wood, lx, c.top - 0.62, lz);
      B(c.w + 0.18, 0.08, 0.14, style.accent, lx, c.top - 0.01, lz);
      const cols = [0xb5372a, 0xd9b13d, 0xe8dcc0, 0x2f6a78, 0xc9803a];
      const n = 11;
      for (let row = 0; row < 2; row++) {
        const yTop = row === 0 ? c.top - 0.12 : c.top - 0.66;
        for (let i = 0; i < n; i++) {
          const px = lx - c.w / 2 + 0.26 + i * ((c.w - 0.52) / (n - 1));
          const len = 0.2 + ((i * 7 + row * 3) % 4) * 0.03;
          C(0.008, 0.008, 0.07, DARK, px, yTop - 0.035, lz, 4);
          const col = cols[(i + row * 2 + (style.plaqueShift || 0)) % cols.length];
          const pl = B(0.17, len, 0.035, col, px, yTop - 0.07 - len / 2, lz);
          pl.rotation.z = ((i % 3) - 1) * 0.07;
          B(0.09, 0.014, 0.046, 0x2a1a0c, px, yTop - 0.07 - len * 0.55, lz);
        }
      }
    } else if (c.kind === "lantern") {
      stoneLantern(lx, lz, style);
    } else if (c.kind === "sign") {
      drawCourtyardSign(lx, lz, style, spec, g);
    } else if (c.kind === "pine") {
      pineTree(lx, lz, style);
    } else if (c.kind === "bamboo") {
      bambooClump(lx, lz, style, 11);
    } else if (c.kind === "plum") {
      plumTree(lx, lz, style);
    } else if (c.kind === "willow") {
      willowTree(lx, lz, style);
    } else if (c.kind === "peony") {
      peonyTree(lx, lz, style);
    }
  }
  // 기원 정자 지붕 + 처마 등롱
  {
    const pv = spec.pavilion; const lx = pv.x - spec.cx, lz = pv.z - spec.cz;
    for (const s of [-1, 1]) {
      B(pv.w - 0.3, 0.16, 0.16, style.wood, lx, pv.pillarH - 0.2, lz + s * (pv.d / 2 - 0.15));
      B(0.16, 0.16, pv.d - 0.3, style.wood, lx + s * (pv.w / 2 - 0.25), pv.pillarH - 0.2, lz);
    }
    const eaveY = pv.pillarH - 0.1;
    const roofG = new THREE.Group(); roofG.position.set(lx, 0, lz); g.add(roofG);
    tiledRoof(pv.w + 0.5, pv.d + 0.5, eaveY, pv.ridgeH, 0.6, style.roof, roofG, { lift: 0.34, cols: 9, rows: 5 });
    C(0.09, 0.14, 0.3, style.gold, lx, pv.ridgeH + 0.08, lz, 8);
    const fin = sph(0.16, 9, 6, style.gold); fin.position.set(lx, pv.ridgeH + 0.32, lz); g.add(fin);
    for (const sx of [-1, 1]) {
      const hx = lx + sx * 1.5, hz = lz + pv.d / 2 - 0.25;
      C(0.015, 0.015, 0.24, DARK, hx, eaveY - 0.13, hz, 5);
      const lamp = sph(0.15, 9, 6, 0xe0503a); lamp.material = glowMat(0xe0503a, 0.9); lamp.scale.y = 1.1;
      lamp.position.set(hx, eaveY - 0.38, hz); g.add(lamp); registerLantern(lamp, 0xe0503a, 1.1, 10);
      C(0.05, 0.05, 0.07, style.gold, hx, eaveY - 0.19, hz, 6);
    }
  }
}

// ── 진입점 ───────────────────────────────────────────────────────
/**
 * `courtyard` 요소를 세운다. spec이 없으면 null.
 * 반환: courtyardSpec 결과 (테스트·디버그용).
 */
export function buildCourtyard(el) {
  const spec = courtyardSpec(el);
  if (!spec) return null;
  const style = COURTYARD_STYLES[spec.style];
  const g = new THREE.Group();
  g.position.set(spec.cx, spec.by, spec.cz);
  g.userData.staticBatch = true;
  g.userData.courtyardKit = spec.kit;
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;

  drawGround(spec, style);
  if (spec.kit === "herb_garden") drawHerbGarden(spec, style, g);
  else if (spec.kit === "tea_pavilion") drawTeaPavilion(spec, style, g);
  else if (spec.kit === "market_plaza") drawMarketPlaza(spec, style, g);
  else if (spec.kit === "plum_archery") drawPlumArchery(spec, style, g);
  else if (spec.kit === "stele_shrine") drawSteleShrine(spec, style, g);
  addNameLabel(spec);

  M.chunkGroup = saved;
  tagOccluder(g, "never"); // 키트 부품은 카메라 가림 반투명 대상이 아니다

  // ── 충돌·플랫폼·물 구역 등록 (spec 그대로) ─────────────────────
  for (const p of spec.platforms) addPlatform(p.x, p.z, p.w, p.d, p.top, { step: p.kind !== "roof" }); // 지붕은 step 아님(스폰 높이 오염 방지)
  for (const p of spec.polePlatforms || []) // 매화장 기둥 발판(하늘 기둥은 sky 플래그 — 잠금 없음, 24개 전부 진짜 발판)
    addPlatform(p.x, p.z, p.w, p.d, p.top, { step: true, sky: !!p.sky, tier: p.tier || 0, kind: p.kind || null });
  for (const c of spec.colliders) addCollider(c.x, c.z, c.w, c.d, c.top, { step: !!c.step, water: !!c.water });
  for (const w of spec.water) addWaterZone(w.x - w.w / 2, w.x + w.w / 2, w.z - w.d / 2, w.z + w.d / 2, w.surfaceY);

  // ── 상호작용 지점 등록 (courtyard-pilot.js) ────────────────────
  S.courtyardStations ||= [];
  for (const st of spec.stations)
    S.courtyardStations.push({ ...st, hubId: S.locationId, style: spec.style, kit: spec.kit,
      courtyardName: spec.name, climb: !!spec.climb, herbGame: !!spec.herbGame });
  // 매화장 실제 코스: 소림은 24기둥 하늘 나선, 다른 거점은 낮은 8기둥을 차례로 밟는다.
  // 어느 거점이든 메뉴 선택만으로 완주하지 않게 월드 기둥 좌표를 등록한다.
  if (spec.kit === "plum_archery") {
    if (spec.climb) {
      M.plumClimbCourse = { hubId: S.locationId, climb: true, sequential: false,
        ...climbCourseWorld({ cx: spec.cx, cz: spec.cz, by: spec.by }) };
    } else {
      M.plumClimbCourse = {
        hubId: S.locationId, climb: false, sequential: true,
        cx: spec.cx, cz: spec.cz, baseY: spec.by, safeRadius: 9.5,
        poles: spec.plumPoles.map((pole, index) => ({ ...pole, index, tier: 0, sky: false })),
        bell: null, tierBell: null, tierBellIndex: -1, summitIndex: spec.plumPoles.length - 1,
        finishMarker: spec.finishMarker || null,
      };
    }
    const line = spec.stations.find((st) => st.kind === "archery_line");
    M.archeryRange = {
      hubId: S.locationId, cx: spec.cx, cz: spec.cz, by: spec.by,
      line: line ? { x: line.x, z: line.z, y: line.y, radius: line.radius } : null,
      targets: (spec.targets || []).map((t) => ({ ...t })),
    };
  }
  // 약초밭 솟음·채집 미니게임(소림 파일럿, herbGame): 화단·솟음 자리 등록 + 동적 메시 루트
  if (spec.kit === "herb_garden") {
    M.herbGarden = {
      hubId: S.locationId, cx: spec.cx, cz: spec.cz, by: spec.by,
      beds: (spec.beds || []).map((b) => ({ ...b })),
      slots: (spec.sproutSlots || []).map((sl) => ({ ...sl })),
      herbGame: !!spec.herbGame,
      grand: !!spec.isGrandFarm,
    };
    if (spec.herbGame) {
      const root = new THREE.Group();
      root.position.set(spec.cx, spec.by, spec.cz);
      root.userData.occluderNever = true; // 약초·꽃잎은 카메라 가림 반투명 대상이 아니다
      M.chunkGroup.add(root);
      M.herbGameFx = {
        hubId: S.locationId, root, cx: spec.cx, cz: spec.cz, by: spec.by,
        sprouts: new Map(), bursts: [], lastPickSeq: 0, geo: herbFxGeos(),
      };
    }
  }
  return spec;
}

/**
 * 랜드마크 탑(뇌봉탑·황학루 등) 위층 누각: 지상 1층 지붕 위에 줄어드는 누각 층과 처마,
 * 상륜 금탑을 올린다. hub-templates.openBuilding 이 opts.pagoda 일 때 부른다.
 * 반환값: 상륜 꼭대기 y (로컬)
 */
export function buildLandmarkTiers(w, d, h, hWall, wallColor, roofColor, accent, DARKC = DARK) {
  const g = M.chunkGroup;
  const scales = [0.66, 0.48, 0.33, 0.2];
  const n = scales.length;
  const rise = Math.max(0.7, Math.min(1.05, (h - hWall) * 0.06));
  const overlap = rise * 0.55;
  const finial = Math.max(2.0, (h - hWall) * 0.14);
  const yb0 = hWall + 0.75;
  const ti = Math.max(1.4, (h - finial - yb0 - (n - 1) * overlap - rise) / n);
  let yb = yb0;
  for (let i = 0; i < n; i++) {
    const sc = scales[i];
    const tw = w * sc, td = d * sc;
    B(tw + 0.9, 0.22, td + 0.9, DARKC, 0, yb - 0.1, 0);          // 발코니 띠
    B(tw, ti, td, wallColor, 0, yb + ti / 2, 0, "wall");          // 누각 벽
    B(tw + 0.12, 0.28, td + 0.12, 0x5f3f24, 0, yb + 0.18, 0);    // 하부 목재 띠
    B(tw + 0.08, 0.16, td + 0.08, accent, 0, yb + ti - 0.1, 0);  // 상단 붉은 띠
    for (const sx of [-1, 1]) for (const sz of [-1, 1])          // 모서리 붉은 기둥 4
      C(0.14, 0.17, ti, accent, sx * (tw / 2 - 0.1), yb + ti / 2, sz * (td / 2 - 0.1), 8);
    const wy = yb + ti * 0.55, wh = Math.min(1.15, ti * 0.5);
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {         // 앞뒤 창호 (불빛)
      const wx = sx * tw * 0.22, ww = Math.min(1.0, tw * 0.16);
      const pane = B(ww, wh, 0.07, 0xffd9a0, wx, wy, sz * (td / 2 + 0.03));
      pane.material = glowMat(0xffd9a0, 0.8);
      B(ww + 0.08, 0.08, 0.09, DARKC, wx, wy + wh / 2, sz * (td / 2 + 0.05));
      B(ww + 0.08, 0.08, 0.09, DARKC, wx, wy - wh / 2, sz * (td / 2 + 0.05));
      B(0.05, wh, 0.09, DARKC, wx, wy, sz * (td / 2 + 0.05));
    }
    for (const sx of [-1, 1]) {                                   // 좌우 창호
      const ww = Math.min(0.95, td * 0.18);
      const pane = B(0.07, wh * 0.9, ww, 0xffd9a0, sx * (tw / 2 + 0.03), wy, 0);
      pane.material = glowMat(0xffd9a0, 0.8);
      B(0.09, 0.08, ww + 0.08, DARKC, sx * (tw / 2 + 0.05), wy + wh * 0.45, 0);
      B(0.09, 0.08, ww + 0.08, DARKC, sx * (tw / 2 + 0.05), wy - wh * 0.45, 0);
    }
    tiledRoof(tw + 0.4, td + 0.4, yb + ti + 0.1, yb + ti + 0.1 + rise, 0.95, roofColor, g,
      { lift: 0.34, cols: 8, rows: 5, rafters: false, ribGap: 0.62 });
    yb = yb + ti + overlap;
  }
  // 상륜: 금빛 노반·탑파·보주 (꼭대기 = h)
  const topY = h - finial;
  C(0.42, 0.5, 0.4, 0xd9b13d, 0, topY + 0.15, 0, 12);
  C(0.12, 0.2, finial * 0.62, 0xd9b13d, 0, topY + 0.4 + finial * 0.31, 0, 10);
  for (const [f, r] of [[0.34, 0.34], [0.55, 0.28], [0.75, 0.22]])
    C(r, r, 0.07, 0xe6c250, 0, topY + finial * f, 0, 12);
  const orb = sph(0.2, 9, 6, 0xe6c250); orb.position.set(0, topY + finial * 0.9, 0); g.add(orb);
  put(cone(0.14, 0.4, 8, 0xe6c250), 0, topY + finial - 0.14, 0, g);
  return h;
}
