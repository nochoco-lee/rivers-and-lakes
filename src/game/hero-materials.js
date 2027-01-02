// hero-materials.js — 주인공 재질: 직물·가죽·머리결·얼굴 텍스처, 작은 환경맵, 가장자리 빛.
import { clamp } from "./geom.js";
import { canvasTexture, normalTexture, random } from "./hero-mesh.js";
import { faceTextures } from "./hero-face.js";

/** 재질별 기본색(sRGB)·거칠기·금속성. glTF 빌더와 런타임이 함께 쓴다 */
export const PALETTE = {
  skin: [0xc58c69, 0.6, 0], hand: [0xc39272, 0.62, 0], eye: [0xf0ebe6, 0.16, 0], lash: [0x170e09, 0.7, 0], hair: [0x3a2b23, 0.42, 0],
  robe: [0x31629a, 0.84, 0], robeDark: [0x1c2f52, 0.84, 0], inner: [0xeae5d9, 0.9, 0], sash: [0xa3302c, 0.66, 0], trousers: [0x2b2e3a, 0.84, 0],
  trim: [0x3c4a6a, 0.5, 0.28], leather: [0x5a3b28, 0.55, 0], leatherDark: [0x2a1e18, 0.5, 0], gold: [0xd5ab4e, 0.28, 0.92],
  steel: [0xd2dae4, 0.2, 0.95], lacquer: [0x17161c, 0.22, 0.25], jade: [0x4fbf90, 0.18, 0], wood: [0x7a4f2c, 0.6, 0], bamboo: [0xc9a86a, 0.75, 0],
};
/** 정점색은 1.0을 넘는 밝은 주름을 담으려고 이 값으로 나눠 저장한다 */
export const SHADE_RANGE = 1.15;

// ---------- 재질 ----------
/** look = { colors: {재질: 0xRRGGBB}, face: faceTextures 옵션, lightHair, emblem, brocade: {ground, line} } — 없으면 주인공 */
export function makeMaterials(renderer, look = {}) {
  const C = (name, fallback) => look.colors?.[name] ?? fallback;
  const rnd = random(11);
  const N = 128, noise = Float32Array.from({ length: N * N }, () => rnd());
  const at = (x, y) => noise[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  const weave = (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 0.65 : 0.35) + (at(x, y) - 0.5) * 0.5;
  const cloth = canvasTexture(N, N, (ctx) => {
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = clamp(232 + (weave(x, y) - 0.5) * 34 + (at(x >> 3, y) - 0.5) * 18 + (at(x, y >> 3) - 0.5) * 18, 0, 255);
      img.data.set([v, v, v, 255], (y * N + x) * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat: true });
  const clothN = normalTexture(N, weave, 0.9);
  const grain = (x, y) => at(x >> 1, y >> 1) * 0.6 + at(x >> 3, y >> 3) * 0.4;
  const leather = canvasTexture(N, N, (ctx) => {
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = clamp(200 + (grain(x, y) - 0.5) * 110, 0, 255);
      img.data.set([v, v, v, 255], (y * N + x) * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat: true });
  const leatherN = normalTexture(N, grain, 1.4);
  // 구름무늬 금사 비단 (깃·단·띠)
  const brocade = canvasTexture(256, 128, (ctx, W, H) => {
    ctx.fillStyle = look.brocade?.ground ?? "#14233f"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = look.brocade?.line ?? "#d9b45c"; ctx.lineCap = "round";
    ctx.lineWidth = 7; for (const y of [8, H - 8]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.lineWidth = 2; for (const y of [19, H - 19]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.lineWidth = 4.5;
    for (let k = 0; k < 4; k++) {
      const x = k * 64 + 32, y = H / 2 + (k % 2 ? 9 : -9);
      for (const [dx, dy, r, a0, a1] of [[-9, 0, 12, 0.6, 5.4], [9, -3, 10, 3.6, 8.6], [1, 9, 7, 0, 4.4]]) {
        ctx.beginPath(); ctx.arc(x + dx, y + dy, r, a0, a1); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x + 18, y + 6); ctx.quadraticCurveTo(x + 30, y + 18, x + 40, y + 2); ctx.stroke();
    }
  }, { repeat: true });
  const strands = canvasTexture(256, 256, (ctx, W, H) => {
    ctx.fillStyle = look.lightHair ? "#d6d6d6" : "#8a8a8a"; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const x = rnd() * W, v = (look.lightHair ? 150 : 60) + rnd() * (look.lightHair ? 105 : 195);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`; ctx.lineWidth = 0.6 + rnd() * 1.6;
      ctx.beginPath(); ctx.moveTo(x, -4);
      ctx.bezierCurveTo(x + (rnd() - 0.5) * 8, H * 0.33, x + (rnd() - 0.5) * 8, H * 0.66, x + (rnd() - 0.5) * 4, H + 4);
      ctx.stroke();
    }
    const gl = ctx.createLinearGradient(0, 0, 0, H); // 결을 가로지르는 윤기 띠
    for (const [p, a] of [[0, 0], [0.26, 0], [0.34, 0.32], [0.42, 0], [0.7, 0], [0.76, 0.18], [0.82, 0], [1, 0]])
      gl.addColorStop(p, `rgba(255,255,255,${a})`);
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
  }, { repeat: true });
  const strandN = normalTexture(N, (x) => at(x, 0) * 0.7 + at(x >> 2, 3) * 0.3, 1.2);
  const { face, eye } = faceTextures(look.face);

  // 하늘·지면빛을 담은 작은 환경맵: 금속·가죽·머리카락이 입체로 읽힌다
  let env = null;
  try {
    const sky = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 24, 16), col = [];
    const top = new THREE.Color(0.55, 0.7, 1.0), mid = new THREE.Color(1.0, 0.86, 0.66), low = new THREE.Color(0.12, 0.09, 0.07);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i) / 10;
      const c = y > 0 ? mid.clone().lerp(top, Math.min(1, y * 2)) : mid.clone().lerp(low, Math.min(1, -y * 3));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    sky.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 4) }));
    lamp.position.set(5, 6, 4); sky.add(lamp);
    const pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromScene(sky, 0.04).texture;
    pmrem.dispose();
  } catch (e) { /* 환경맵 없이도 그린다 */ }

  const rim = { value: 0.55 };
  const all = [];
  const std = (color, o = {}) => {
    const { envAmount = 0.35, rimAmount = 1, gain = SHADE_RANGE, ...rest } = o;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, ...rest });
    m.color.setHex(color);
    if (THREE.ColorManagement?.legacyMode !== false) m.color.convertSRGBToLinear(); // 색 관리가 켜져 있으면 setHex가 이미 선형으로 바꾼다
    if (gain) m.color.multiplyScalar(gain);
    if (env) { m.envMap = env; m.envMapIntensity = envAmount; }
    m.onBeforeCompile = (shader) => { // 윤곽을 살리는 가장자리 빛
      shader.uniforms.heroRim = rim;
      shader.fragmentShader = "uniform float heroRim;\n" + shader.fragmentShader.replace("#include <output_fragment>",
        `outgoingLight += vec3(0.55, 0.68, 0.95) * (diffuseColor.rgb + 0.06) * heroRim * ${rimAmount.toFixed(2)}
          * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);\n#include <output_fragment>`);
    };
    m.customProgramCacheKey = () => "hero" + rimAmount;
    m.userData.sharedMat = true;
    m.userData.envAmount = envAmount;
    m.userData.glow = m.emissive.clone(); m.userData.glowAmount = m.emissiveIntensity;
    all.push(m);
    return m;
  };
  const fabric = (color, o) => std(color, { map: cloth, normalMap: clothN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.84, ...o });
  const skin = std(0xffffff, { map: face, roughness: 0.6, envAmount: 0.16, rimAmount: 0.5 });
  skin.emissive.setRGB(1, 1, 1); skin.emissiveMap = face; skin.emissiveIntensity = 0.09; // 얼굴 그늘을 부드럽게
  const hand = std(C("hand", PALETTE.hand[0]), { roughness: 0.62, envAmount: 0.16, rimAmount: 0.6 });
  const materials = {
    skin, hand,
    eye: std(0xffffff, { map: eye, roughness: 0.16, envAmount: 0.3, rimAmount: 0 }),
    lash: std(C("lash", 0x170e09), { roughness: 0.7, envAmount: 0, rimAmount: 0 }),
    hair: std(C("hair", 0x3a2b23), { map: strands, normalMap: strandN, roughness: 0.42, envAmount: 0.5, rimAmount: 1.3 }),
    robe: fabric(C("robe", 0x2f5f93)), robeDark: fabric(C("robeDark", 0x1c2f52)), inner: fabric(C("inner", 0xeae5d9), { roughness: 0.9 }),
    sash: fabric(C("sash", 0xa3302c), { roughness: 0.66 }), trousers: fabric(C("trousers", 0x2b2e3a)),
    trim: std(0xffffff, { map: brocade, roughness: 0.5, metalness: 0.28, envAmount: 0.6 }),
    leather: std(0x5a3b28, { map: leather, normalMap: leatherN, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.55, envAmount: 0.45 }),
    leatherDark: std(C("leatherDark", 0x2a1e18), { map: leather, normalMap: leatherN, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.5, envAmount: 0.45 }),
    gold: std(0xd5ab4e, { roughness: 0.28, metalness: 0.92, envAmount: 1.1 }),
    steel: std(0xd2dae4, { roughness: 0.2, metalness: 0.95, envAmount: 1.2 }),
    lacquer: std(0x17161c, { roughness: 0.22, metalness: 0.25, envAmount: 0.8 }),
    jade: std(C("jade", 0x4fbf90), { roughness: 0.18, envAmount: 0.9 }),
    wood: std(0x7a4f2c, { map: leather, roughness: 0.6 }),
    bamboo: std(0xc9a86a, { map: strands, roughness: 0.75 }),
  };
  if (look.emblem === "taiji") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintTaiji), alphaTest: 0.5,
    roughness: 0.6, envAmount: 0.2, rimAmount: 0.4 });
  if (look.emblem === "plum") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintPlum), alphaTest: 0.5,
    roughness: 0.66, envAmount: 0.18, rimAmount: 0.3 });
  if (look.emblem === "lotus") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintLotus), alphaTest: 0.5,
    roughness: 0.55, metalness: 0.25, envAmount: 0.45, rimAmount: 0.3 });
  if (look.emblem === "snow") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintSnowPeak), alphaTest: 0.5,
    roughness: 0.5, metalness: 0.2, envAmount: 0.4, rimAmount: 0.3 });
  if (look.emblem === "ridge") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintRidge), alphaTest: 0.5,
    roughness: 0.55, metalness: 0.2, envAmount: 0.4, rimAmount: 0.3 });
  if (look.emblem === "bamboo") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintBambooCrest), alphaTest: 0.5,
    roughness: 0.55, metalness: 0.2, envAmount: 0.4, rimAmount: 0.3 });
  if (look.emblem === "flysword") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintFlySword), alphaTest: 0.5, roughness: 0.55, metalness: 0.2, envAmount: 0.4, rimAmount: 0.3 });
  if (look.emblem === "bowl") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintBeggarBowl), alphaTest: 0.5, roughness: 0.9, envAmount: 0.15, rimAmount: 0.6 });
  if (look.emblem === "darts") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintNeedleRain), alphaTest: 0.5, roughness: 0.55, metalness: 0.2, envAmount: 0.4, rimAmount: 0.3 });
  if (look.emblem === "stockade") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintBanditRidge), alphaTest: 0.5, roughness: 0.75, envAmount: 0.2, rimAmount: 0.3 });
  if (look.emblem === "bloodhand") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintBloodHand), alphaTest: 0.5, roughness: 0.8, envAmount: 0.15, rimAmount: 0.3 });
  if (look.emblem === "riverwave") materials.emblem = std(0xffffff, { map: canvasTexture(256, 256, paintRiverWave), alphaTest: 0.5, roughness: 0.8, envAmount: 0.15, rimAmount: 0.3 });
  if (look.colors?.gourd) materials.gourd = std(look.colors.gourd, { roughness: 0.34, envAmount: 0.6, rimAmount: 1 });
  if (look.colors?.fur) materials.fur = std(look.colors.fur, { map: strands, normalMap: strandN, roughness: 0.95, envAmount: 0.15, rimAmount: 1.5 });
  if (look.colors?.ice) materials.ice = std(look.colors.ice, { roughness: 0.12, envAmount: 1.1, rimAmount: 1.6 });
  if (look.glow && materials.ice) { // 검기처럼 스스로 빛나는 재질
    materials.ice.emissive.setHex(look.glow);
    materials.ice.userData.glow = materials.ice.emissive.clone();
    materials.ice.userData.glowAmount = materials.ice.emissiveIntensity = 0.9;
    materials.ice.transparent = true; materials.ice.opacity = 0.82;
  }
  // 인물에 따라 더 쓰는 재질: 새치, 매화
  if (look.colors?.hairGrey) materials.hairGrey = std(look.colors.hairGrey, { map: strands, normalMap: strandN, roughness: 0.42, envAmount: 0.45, rimAmount: 1.1 });
  if (look.colors?.blossom) materials.blossom = std(look.colors.blossom, { roughness: 0.55, envAmount: 0.3 });
  // 게임 조명에서는 그늘이 짙어 주인공이 묻히므로, 금속이 아닌 재질은 제 색으로 살짝 밝힌다
  for (const m of all) if (m.metalness < 0.5 && m !== skin) { m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.08; }
  skin.emissiveIntensity = 0.1;
  for (const m of all) { m.userData.glow = m.emissive.clone(); m.userData.glowAmount = m.emissiveIntensity; }
  return { materials, all, rim };
}

// 태극과 팔괘 (등판 문장). 바탕은 투명
function paintTaiji(ctx, W) {
  const c = W / 2, R = W * 0.25, gold = "#d9b45c", light = "#eee9da", dark = "#10131c";
  ctx.clearRect(0, 0, W, W);
  const disc = (x, y, r, fill, a0 = 0, a1 = 7) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.fill(); };
  disc(c, c, R + 6, gold);
  disc(c, c, R, light, -Math.PI / 2, Math.PI / 2); disc(c, c, R, dark, Math.PI / 2, Math.PI * 1.5);
  disc(c, c - R / 2, R / 2, light); disc(c, c + R / 2, R / 2, dark);
  disc(c, c - R / 2, R / 8, dark); disc(c, c + R / 2, R / 8, light);
  // 팔괘: 여덟 방향의 효(爻) 세 줄. 1 = 이어진 줄, 0 = 끊어진 줄
  const gua = [[1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]];
  ctx.fillStyle = gold;
  gua.forEach((lines, k) => {
    ctx.save(); ctx.translate(c, c); ctx.rotate((k * Math.PI) / 4);
    lines.forEach((full, i) => {
      const y = -(R + 20 + i * 13), half = 22 - (2 - i) * 2;
      if (full) ctx.fillRect(-half, y, half * 2, 8);
      else { ctx.fillRect(-half, y, half - 4, 8); ctx.fillRect(4, y, half - 4, 8); }
    });
    ctx.restore();
  });
}

// 매화 가지 (등판·뒷자락 문장). 바탕은 투명
function paintPlum(ctx, W) {
  const rnd = random(23), k = W / 256;
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round";
  const bough = (w, pts) => {
    ctx.strokeStyle = "#1d1216"; ctx.lineWidth = w * k;
    ctx.beginPath(); ctx.moveTo(pts[0] * k, pts[1] * k);
    ctx.bezierCurveTo(...pts.slice(2).map((v) => v * k)); ctx.stroke();
  };
  bough(15, [46, 250, 84, 196, 76, 164, 118, 134]);
  bough(11, [118, 134, 160, 106, 150, 72, 188, 30]);
  bough(7, [88, 180, 62, 140, 66, 118, 40, 92]);
  bough(6, [130, 126, 168, 132, 186, 110, 224, 108]);
  bough(5, [156, 92, 128, 72, 126, 50, 104, 34]);
  const flower = (x, y, r) => {
    const turn = rnd() * 7;
    for (let i = 0; i < 5; i++) {
      const a = turn + (i / 5) * Math.PI * 2;
      ctx.fillStyle = "#e98aa6"; ctx.beginPath();
      ctx.arc((x + Math.cos(a) * r * 0.62) * k, (y + Math.sin(a) * r * 0.62) * k, r * 0.56 * k, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#f8d5de"; ctx.beginPath(); ctx.arc(x * k, y * k, r * 0.55 * k, 0, 7); ctx.fill();
    ctx.fillStyle = "#e6b84e";
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.arc((x + Math.cos(a) * r * 0.36) * k, (y + Math.sin(a) * r * 0.36) * k, r * 0.11 * k, 0, 7); ctx.fill();
    }
  };
  for (const [x, y, r] of [[188, 32, 19], [40, 92, 18], [222, 108, 17], [104, 36, 16], [118, 134, 20], [160, 70, 13], [66, 122, 14],
    [176, 118, 13], [80, 190, 15], [146, 106, 11]]) flower(x, y, r);
  ctx.fillStyle = "#b83c60";
  for (const [x, y] of [[206, 20], [26, 76], [240, 96], [90, 24], [56, 108], [132, 56], [198, 44], [98, 160]]) {
    ctx.beginPath(); ctx.arc(x * k, y * k, 6 * k, 0, 7); ctx.fill();
  }
}

// 금빛 연꽃과 광배 (자락 문장). 바탕은 투명
function paintLotus(ctx, W) {
  const c = W / 2, k = W / 256, gold = "#e3bd66", pale = "#f6e3a8";
  ctx.clearRect(0, 0, W, W);
  ctx.strokeStyle = gold; ctx.lineCap = "round";
  for (const [r, w] of [[104, 6], [90, 2.5]]) { ctx.lineWidth = w * k; ctx.beginPath(); ctx.arc(c, c - 10 * k, r * k, 0, 7); ctx.stroke(); }
  const petal = (a, len, wid, fill) => {
    ctx.save(); ctx.translate(c, c + 42 * k); ctx.rotate(a); ctx.scale(k, k);
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid, -len * 0.3, -wid * 0.75, -len * 0.75, 0, -len);
    ctx.bezierCurveTo(wid * 0.75, -len * 0.75, wid, -len * 0.3, 0, 0);
    ctx.fill(); ctx.strokeStyle = "#8a6420"; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore();
  };
  for (const a of [-1.45, 1.45]) petal(a, 84, 24, gold);
  for (const a of [-0.95, 0.95]) petal(a, 100, 27, gold);
  for (const a of [-0.48, 0.48]) petal(a, 114, 28, pale);
  petal(0, 130, 31, pale);
  for (const a of [-1.2, -0.62, 0, 0.62, 1.2]) petal(a, 56, 20, gold);
  ctx.strokeStyle = gold; ctx.lineWidth = 7 * k;
  ctx.beginPath(); ctx.moveTo(c - 82 * k, c + 54 * k); ctx.quadraticCurveTo(c, c + 84 * k, c + 82 * k, c + 54 * k); ctx.stroke();
}

// 설산과 눈꽃 (망토 문장). 바탕은 투명
/** 공동산: 팔각 테두리 안에 해와 세 겹 산줄기 */
function paintRidge(ctx, W) {
  const k = W / 256, gold = "#e2b457", pale = "#f1dca6", clay = "#b9813f";
  ctx.clearRect(0, 0, W, W);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k))); ctx.closePath(); };
  const oct = (r) => Array.from({ length: 8 }, (_, i) => [128 + Math.cos((i + 0.5) * Math.PI / 4) * r, 128 + Math.sin((i + 0.5) * Math.PI / 4) * r]);
  ctx.strokeStyle = gold; ctx.lineWidth = 7 * k; path(oct(118)); ctx.stroke();
  ctx.lineWidth = 3 * k; path(oct(103)); ctx.stroke();
  ctx.fillStyle = pale; ctx.beginPath(); ctx.arc(128 * k, 76 * k, 23 * k, 0, 7); ctx.fill();
  ctx.fillStyle = clay; path([[46, 164], [80, 112], [100, 134], [140, 86], [178, 136], [192, 122], [212, 164]]); ctx.fill();
  ctx.fillStyle = gold; path([[44, 184], [90, 134], [116, 162], [152, 124], [212, 184]]); ctx.fill();
  ctx.fillStyle = pale; path([[54, 204], [104, 166], [130, 188], [164, 160], [202, 204]]); ctx.fill();
}

/** 청성산: 둥근 테 안에 대나무 두 줄기와 댓잎 */
function paintBambooCrest(ctx, W) {
  const k = W / 256, pale = "#d9eedc", leaf = "#8fc59d", stem = "#b9dcc0";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round";
  const ring = (r, width) => { ctx.strokeStyle = pale; ctx.lineWidth = width * k; ctx.beginPath(); ctx.arc(128 * k, 128 * k, r * k, 0, 7); ctx.stroke(); };
  ring(117, 7); ring(102, 3);
  const line = (x0, y0, x1, y1, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width * k; ctx.beginPath(); ctx.moveTo(x0 * k, y0 * k); ctx.lineTo(x1 * k, y1 * k); ctx.stroke(); };
  for (const [x0, y0, x1, y1, width] of [[100, 212, 112, 46, 13], [146, 206, 166, 82, 9]]) {
    line(x0, y0, x1, y1, width, stem);
    for (const t of [0.27, 0.52, 0.77]) { // 마디
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      line(x - width * 0.9, y + 2, x + width * 0.9, y - 2, 4, pale);
    }
  }
  const blade = (x, y, angle, len) => {
    ctx.save(); ctx.translate(x * k, y * k); ctx.rotate(angle); ctx.fillStyle = leaf; ctx.beginPath();
    ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.42 * k, -len * 0.2 * k, len * k, 0);
    ctx.quadraticCurveTo(len * 0.42 * k, len * 0.2 * k, 0, 0); ctx.fill(); ctx.restore();
  };
  for (const [x, y, a, n] of [[110, 70, 3.5, 58], [110, 74, 2.75, 50], [112, 62, -0.75, 54], [108, 116, 2.9, 62], [108, 118, 3.75, 44],
    [163, 96, -0.35, 52], [162, 100, 0.35, 56], [154, 140, 0.05, 50], [165, 88, -1.2, 40]]) blade(x, y, a, n);
}

function paintFlySword(ctx, W) {
  const k = W / 256, silver = "#e2ecf6", pale = "#93aed0", ice = "#a8e6ff";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = silver; ctx.lineWidth = 5 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 113 * k, 0, 7); ctx.stroke();
  const shape = (pts, fill) => {
    ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
    ctx.closePath(); ctx.fill();
  };
  shape([[32, 192], [74, 152], [96, 172], [86, 192]], pale); // 창산 세 봉우리
  shape([[170, 192], [160, 172], [182, 152], [224, 192]], pale);
  shape([[62, 192], [102, 158], [110, 168], [110, 192]], silver);
  shape([[146, 192], [146, 168], [154, 158], [194, 192]], silver);
  shape([[128, 22], [135, 46], [133, 160], [123, 160], [121, 46]], "#ffffff"); // 치솟는 검
  shape([[90, 156], [106, 160], [150, 160], [166, 156], [158, 172], [142, 170], [114, 170], [98, 172]], silver);
  shape([[123, 170], [133, 170], [133, 204], [123, 204]], silver);
  ctx.fillStyle = silver; ctx.beginPath(); ctx.arc(128 * k, 213 * k, 10 * k, 0, 7); ctx.fill();
  ctx.strokeStyle = ice; ctx.lineWidth = 6.5 * k; // 검을 휘감는 구름
  for (const [y, w] of [[74, 56], [118, 70]]) {
    ctx.beginPath(); ctx.moveTo((128 - w) * k, (y - 8) * k);
    ctx.bezierCurveTo((128 - w) * k, (y + 16) * k, (128 + w) * k, (y + 22) * k, (128 + w) * k, y * k);
    ctx.quadraticCurveTo((128 + w) * k, (y - 16) * k, (128 + w - 20) * k, (y - 6) * k);
    ctx.stroke();
  }
}

function paintBeggarBowl(ctx, W) {
  const k = W / 256, ink = "#2c2218", cloth = "#b7a27a";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const poly = (pts, fill) => {
    ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
    ctx.closePath(); ctx.fill();
  };
  poly([[18, 26], [232, 16], [242, 228], [22, 240]], cloth); // 비뚜름하게 덧댄 헝겊
  ctx.strokeStyle = ink; ctx.lineWidth = 7 * k; // 바늘땀
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    for (const [x, y, dx, dy] of [[25 + 207 * t, 25 - 10 * t, 0, 12], [24 + 218 * t, 239 - 12 * t, 0, 12], [19 + 3 * t, 26 + 214 * t, 12, 0], [233 + 9 * t, 17 + 211 * t, 12, 0]]) {
      ctx.beginPath(); ctx.moveTo((x - dx) * k, (y - dy) * k); ctx.lineTo((x + dx) * k, (y + dy) * k); ctx.stroke();
    }
  }
  ctx.strokeStyle = "#2f7a48"; ctx.lineWidth = 14 * k; // 타구봉
  ctx.beginPath(); ctx.moveTo(60 * k, 196 * k); ctx.lineTo(196 * k, 56 * k); ctx.stroke();
  ctx.fillStyle = ink; ctx.beginPath(); // 밥그릇
  ctx.moveTo(62 * k, 118 * k); ctx.lineTo(194 * k, 118 * k);
  ctx.bezierCurveTo(190 * k, 166 * k, 166 * k, 186 * k, 150 * k, 190 * k);
  ctx.lineTo(150 * k, 202 * k); ctx.lineTo(106 * k, 202 * k); ctx.lineTo(106 * k, 190 * k);
  ctx.bezierCurveTo(90 * k, 186 * k, 66 * k, 166 * k, 62 * k, 118 * k);
  ctx.closePath(); ctx.fill();
  poly([[118, 119], [132, 140], [124, 148], [138, 168], [126, 146], [135, 138], [126, 119]], cloth); // 이 빠진 금
}

function paintNeedleRain(ctx, W) {
  const k = W / 256, silver = "#e6ddf2", violet = "#b48ad8", poison = "#8fe06a";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = silver; ctx.lineWidth = 5 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 114 * k, 0, 7); ctx.stroke();
  for (let i = 0; i < 16; i++) { // 사방으로 흩뿌리는 암기: 긴 것과 짧은 것
    const long = i % 2 === 0;
    ctx.save(); ctx.translate(128 * k, 128 * k); ctx.rotate((i * Math.PI) / 8); ctx.scale(k, k);
    ctx.fillStyle = long ? silver : violet; ctx.beginPath();
    ctx.moveTo(0, long ? -103 : -82); ctx.lineTo(long ? 11 : 7, long ? -66 : -58); ctx.lineTo(0, -34); ctx.lineTo(long ? -11 : -7, long ? -66 : -58);
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = silver; ctx.beginPath(); ctx.arc(128 * k, 128 * k, 30 * k, 0, 7); ctx.fill();
  ctx.fillStyle = poison; ctx.beginPath(); // 독 한 방울
  ctx.moveTo(128 * k, 104 * k);
  ctx.bezierCurveTo(134 * k, 118 * k, 148 * k, 130 * k, 144 * k, 140 * k);
  ctx.bezierCurveTo(138 * k, 154 * k, 118 * k, 154 * k, 112 * k, 140 * k);
  ctx.bezierCurveTo(108 * k, 130 * k, 122 * k, 118 * k, 128 * k, 104 * k);
  ctx.closePath(); ctx.fill();
}

function paintBanditRidge(ctx, W) {
  const k = W / 256, bone = "#e8dcb8", iron = "#c7a55a", red = "#c8452c";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = iron; ctx.lineWidth = 7 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 112 * k, 0, 7); ctx.stroke();
  for (const s of [-1, 1]) { // 엇갈린 큰 칼 두 자루
    ctx.save(); ctx.translate(128 * k, 118 * k); ctx.rotate(s * 0.72); ctx.scale(s * k, k);
    ctx.fillStyle = bone; ctx.beginPath();
    ctx.moveTo(-5, 40); ctx.lineTo(-7, -30); ctx.quadraticCurveTo(-34, -58, -14, -88); ctx.quadraticCurveTo(0, -74, 14, -70); ctx.lineTo(8, 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = red; ctx.beginPath(); ctx.moveTo(-14, 38); ctx.lineTo(16, 38); ctx.lineTo(12, 52); ctx.lineTo(-10, 52); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = iron; ctx.beginPath(); // 세 봉우리
  ctx.moveTo(34 * k, 190 * k); ctx.lineTo(82 * k, 132 * k); ctx.lineTo(102 * k, 156 * k); ctx.lineTo(128 * k, 106 * k);
  ctx.lineTo(154 * k, 156 * k); ctx.lineTo(174 * k, 132 * k); ctx.lineTo(222 * k, 190 * k); ctx.closePath(); ctx.fill();
  ctx.fillStyle = bone; ctx.beginPath();
  ctx.moveTo(128 * k, 106 * k); ctx.lineTo(140 * k, 130 * k); ctx.lineTo(132 * k, 126 * k); ctx.lineTo(126 * k, 136 * k); ctx.lineTo(116 * k, 130 * k);
  ctx.closePath(); ctx.fill();
}

function paintBloodHand(ctx, W) {
  const k = W / 256, red = "#c4342a", gold = "#d0a850";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = gold; ctx.lineWidth = 6 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 114 * k, 0, 7); ctx.stroke();
  ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(128 * k, 128 * k, 102 * k, 0, 7); ctx.stroke();
  ctx.strokeStyle = red; // 붉은 손바닥 자국
  for (const [x0, y0, x1, y1, w] of [[96, 130, 62, 98, 21], [108, 112, 94, 52, 19], [128, 108, 128, 40, 20], [148, 112, 164, 54, 19], [162, 128, 194, 92, 17]]) {
    ctx.lineWidth = w * k; ctx.beginPath(); ctx.moveTo(x0 * k, y0 * k); ctx.lineTo(x1 * k, y1 * k); ctx.stroke();
  }
  ctx.fillStyle = red; ctx.beginPath();
  ctx.moveTo(90 * k, 118 * k); ctx.quadraticCurveTo(128 * k, 94 * k, 170 * k, 118 * k);
  ctx.bezierCurveTo(176 * k, 156 * k, 164 * k, 194 * k, 132 * k, 198 * k);
  ctx.bezierCurveTo(96 * k, 196 * k, 78 * k, 156 * k, 90 * k, 118 * k);
  ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(128 * k, 150 * k); ctx.rotate(0.9); ctx.scale(k, k); // 가로지른 칼
  ctx.fillStyle = gold; ctx.beginPath();
  ctx.moveTo(-5, 46); ctx.lineTo(-7, -56); ctx.quadraticCurveTo(-6, -84, 10, -92); ctx.quadraticCurveTo(8, -70, 7, -56); ctx.lineTo(5, 46);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-17, 46); ctx.lineTo(17, 46); ctx.lineTo(14, 55); ctx.lineTo(-14, 55); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-4, 55); ctx.lineTo(4, 55); ctx.lineTo(4, 78); ctx.lineTo(-4, 78); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** 수로채: 겹겹의 강물결 위로 말려 오르는 큰 물마루 */
function paintRiverWave(ctx, W) {
  const k = W / 256, foam = "#e8e2cc", blue = "#3a8a96", deep = "#1e5260", gold = "#d0a850";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.fillStyle = "#132630"; ctx.beginPath(); ctx.arc(128 * k, 128 * k, 114 * k, 0, 7); ctx.fill();
  ctx.fillStyle = blue; ctx.beginPath(); // 큰 물마루
  ctx.moveTo(40 * k, 166 * k);
  ctx.bezierCurveTo(48 * k, 96 * k, 92 * k, 46 * k, 148 * k, 48 * k);
  ctx.bezierCurveTo(188 * k, 50 * k, 210 * k, 84 * k, 200 * k, 112 * k);
  ctx.bezierCurveTo(190 * k, 134 * k, 158 * k, 132 * k, 154 * k, 110 * k);
  ctx.bezierCurveTo(152 * k, 96 * k, 166 * k, 88 * k, 174 * k, 98 * k);
  ctx.bezierCurveTo(166 * k, 70 * k, 120 * k, 76 * k, 112 * k, 114 * k);
  ctx.bezierCurveTo(106 * k, 146 * k, 132 * k, 164 * k, 170 * k, 164 * k);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = foam; ctx.lineWidth = 7 * k;
  ctx.beginPath(); ctx.moveTo(52 * k, 150 * k); ctx.bezierCurveTo(62 * k, 98 * k, 98 * k, 60 * k, 148 * k, 61 * k);
  ctx.bezierCurveTo(180 * k, 62 * k, 196 * k, 86 * k, 190 * k, 106 * k); ctx.stroke();
  ctx.lineWidth = 4 * k;
  ctx.beginPath(); ctx.moveTo(78 * k, 150 * k); ctx.bezierCurveTo(82 * k, 110 * k, 104 * k, 84 * k, 136 * k, 76 * k); ctx.stroke();
  for (const [x, y, r] of [[208, 118, 5], [206, 140, 3.5], [188, 144, 4.5], [142, 128, 3.5]]) {
    ctx.fillStyle = foam; ctx.beginPath(); ctx.arc(x * k, y * k, r * k, 0, 7); ctx.fill();
  }
  for (const [y, xs, color] of [[178, [56, 104, 152, 200], blue], [200, [80, 128, 176], deep], [222, [104, 152], blue]]) // 겹물결
    for (const x of xs) {
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x * k, y * k, 24 * k, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = foam; ctx.lineWidth = 3.5 * k;
      for (const r of [22, 13]) { ctx.beginPath(); ctx.arc(x * k, y * k, r * k, Math.PI, Math.PI * 2); ctx.stroke(); }
    }
  ctx.strokeStyle = gold; ctx.lineWidth = 8 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 116 * k, 0, 7); ctx.stroke();
}

function paintSnowPeak(ctx, W) {
  const k = W / 256, silver = "#dbe8f2", pale = "#a9c4da";
  ctx.clearRect(0, 0, W, W);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = silver; ctx.lineWidth = 5 * k;
  ctx.beginPath(); ctx.arc(128 * k, 128 * k, 112 * k, 0, 7); ctx.stroke();
  const peak = (pts, fill) => {
    ctx.fillStyle = fill; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
    ctx.closePath(); ctx.fill();
  };
  peak([[34, 196], [86, 112], [138, 196]], pale);
  peak([[118, 196], [170, 104], [222, 196]], pale);
  peak([[64, 196], [128, 82], [192, 196]], silver);
  peak([[128, 82], [106, 122], [118, 116], [128, 132], [140, 114], [150, 122]], "#ffffff");
  ctx.strokeStyle = silver; ctx.lineWidth = 6 * k;
  ctx.beginPath(); ctx.moveTo(48 * k, 210 * k); ctx.quadraticCurveTo(128 * k, 226 * k, 208 * k, 210 * k); ctx.stroke();
  ctx.lineWidth = 4.5 * k;
  for (let i = 0; i < 6; i++) { // 눈꽃
    ctx.save(); ctx.translate(128 * k, 50 * k); ctx.rotate((i * Math.PI) / 3); ctx.scale(k, k); ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -27);
    ctx.moveTo(0, -14); ctx.lineTo(-8, -21); ctx.moveTo(0, -14); ctx.lineTo(8, -21); ctx.stroke(); ctx.restore();
  }
}
