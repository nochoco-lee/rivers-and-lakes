// arena-kit.js — 연무대/비무장 3D 키트 (2026-12-29 연무대·초반 콘텐츠 파일럿)
// `arena` 레이아웃 요소에 `stage` 설정이 있으면 높인 돌 연무대·계단·난간·석주 화로·
// 깃발·관람 차양·북·징·병기 거치대·목인항·의뢰 게시판을 만든다. 배치 수치는
// arena-kit-spec.js(순수 기하)가 계산하고, 여기서는 메시 생성·충돌 등록·상호작용
// 지점 등록만 한다. 다른 27개 거점에도 같은 요소(stage 설정)만 넣으면 그대로 쓴다.
import { M, S } from "./state.js";
import { box, cyl, glowMat, label, mat, registerLantern, windBox } from "./scene.js";
import { addCollider, addPlatform } from "./physics.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { windMat } from "./wind.js";
import { ARENA_STYLES, arenaStageSpec } from "./arena-kit-spec.js";

const BRASS = 0xd9b13d, DARK = 0x4a3826, PALE = 0xe8dcc0;

function flame(style, x, y, z) { // 화로 불꽃 (밤에 등롱 풀에 뜬다)
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 9, 7), glowMat(style.brazier, 0.95));
  m.scale.y = 1.25; m.position.set(x, y, z); M.chunkGroup.add(m);
  registerLantern(m, 0xffa050, 1.5, 15);
  return m;
}

/**
 * 연무대 요소를 짓는다. el.stage 가 없으면 null (기존 평평한 연무장 바닥은 hub-layout.js가 그림).
 * 반환: arenaStageSpec 결과 (테스트·디버그용).
 */
export function buildArenaStage(el) {
  const spec = arenaStageSpec(el);
  if (!spec) return null;
  const style = ARENA_STYLES[spec.style];
  const { w, d, h, hw, hd } = spec;
  const g = new THREE.Group();
  g.position.set(spec.cx, spec.by, spec.cz);
  g.userData.staticBatch = true;
  g.userData.arenaStage = true;
  M.chunkGroup.add(g);
  const saved = M.chunkGroup; M.chunkGroup = g;
  const L = (x, z) => [x - spec.cx, z - spec.cz];

  // ── 1) 바닥 포장 (돌 slab) ────────────────────────────────────
  tagOccluderMesh(box(spec.cw, 0.07, spec.cd, style.paving, 0, 0.035, 0, M.chunkGroup, "paving"), "never");

  // ── 2) 높인 돌 연무대 + 계단 ──────────────────────────────────
  box(w, h - 0.1, d, style.stone, 0, 0.07 + (h - 0.1) / 2, 0, M.chunkGroup, "stone");
  box(w, 0.03, d, style.stoneDark, 0, h - 0.015, 0, M.chunkGroup, "stone"); // 걷는 윗면 (top = h)
  box(w + 0.14, 0.14, d + 0.14, style.stoneDark, 0, 0.07, 0, M.chunkGroup, "stone"); // 기단 띠
  // 무대 가운데 문양 원 (얇게)
  cyl(2.35, 2.35, 0.012, style.stoneDark, 0, h + 0.004, 0, M.chunkGroup, 26);
  cyl(2.05, 2.05, 0.014, style.stone, 0, h + 0.005, 0, M.chunkGroup, 26);
  cyl(0.5, 0.5, 0.016, style.accent, 0, h + 0.006, 0, M.chunkGroup, 16);
  // 계단 (두 단)
  for (const f of spec.stepFlights) {
    const halfDepth = f.depth / 2;
    for (let k = 0; k < 2; k++) {
      const off = (k === 0 ? 1 : -1) * halfDepth / 2;
      const px = f.x - spec.cx + f.dx * off, pz = f.z - spec.cz + f.dz * off;
      const top = f.tops[k];
      const alongX = f.dx !== 0;
      const sw = alongX ? halfDepth : f.half * 2;
      const sd = alongX ? f.half * 2 : halfDepth;
      box(sw, top - 0.04, sd, style.stone, px, 0.04 + (top - 0.04) / 2, pz, M.chunkGroup, "stone");
      box(sw + 0.04, 0.03, sd + 0.04, style.stoneDark, px, top - 0.015, pz, M.chunkGroup, "stone");
    }
    // 계단 양옆 낮은 돌 난간돌
    const [qx, qz] = L(f.x, f.z);
    const alongX = f.dx !== 0;
    for (const s of [-1, 1]) {
      const ox = alongX ? 0 : s * (f.half + 0.22), oz = alongX ? s * (f.half + 0.22) : 0;
      box(alongX ? f.depth + 0.1 : 0.3, 0.34, alongX ? 0.3 : f.depth + 0.1,
        style.stoneDark, qx + ox, 0.24, qz + oz, M.chunkGroup, "stone");
    }
  }

  // ── 3) 목난간 (계단 없는 두 면, 가운데 4m 출입구) ────────────
  for (const r of spec.rails) {
    const [rx, rz] = L(r.x, r.z);
    const len = r.len;
    const n = Math.max(2, Math.round(len / 1.15) + 1);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : -len / 2 + (len * i) / (n - 1);
      cyl(0.065, 0.08, 0.96, style.wood, rx + (r.alongX ? 0 : t), h + 0.48, rz + (r.alongX ? t : 0),
        M.chunkGroup, 8);
    }
    box(r.alongX ? 0.1 : len, 0.09, r.alongX ? len : 0.1, style.wood, rx, h + 0.88, rz);
    box(r.alongX ? 0.06 : len, 0.06, r.alongX ? len : 0.06, style.wood, rx, h + 0.48, rz);
    // 난간 끝 장식 (작은 주두)
    for (const s of [-1, 1]) {
      const tx = rx + (r.alongX ? 0 : s * len / 2), tz = rz + (r.alongX ? s * len / 2 : 0);
      box(0.16, 0.1, 0.16, BRASS, tx, h + 0.97, tz);
    }
  }

  // ── 4) 모서리 돌기둥 + 화로 ──────────────────────────────────
  for (const p of spec.pillars) {
    const [px, pz] = L(p.x, p.z);
    box(0.72, 0.32, 0.72, style.stoneDark, px, 0.16, pz, M.chunkGroup, "stone");
    box(0.44, 2.1, 0.44, style.pillar, px, 0.32 + 1.05, pz, M.chunkGroup, "stone");
    box(0.52, 0.14, 0.52, style.pillarBand, px, 0.95, pz);
    box(0.52, 0.14, 0.52, style.pillarBand, px, 1.95, pz);
    box(0.6, 0.16, 0.6, style.stoneDark, px, 2.46, pz);
    cyl(0.44, 0.26, 0.26, BRASS, px, 2.7, pz, M.chunkGroup, 12); // 놋 화로 받침
    cyl(0.36, 0.36, 0.06, DARK, px, 2.84, pz, M.chunkGroup, 12);
    flame(style, px, 2.98, pz);
  }

  // ── 5) 무대 이름표 ───────────────────────────────────────────
  {
    const lb = label(style.name, "#ffd75e");
    lb.position.set(0, h + 3.85, 0); lb.scale.set(3.0, 0.75, 1);
    lb.userData.keepWithAsset = true; g.add(lb);
  }

  // ── 6) 깃발 기둥 (입구 양옆) ─────────────────────────────────
  for (const b of spec.banners) {
    const [bx, bz] = L(b.x, b.z);
    cyl(0.3, 0.4, 0.26, style.stoneDark, bx, 0.13, bz, M.chunkGroup, 10, "stone");
    cyl(0.07, 0.1, 4.4, style.wood, bx, 2.46, bz, M.chunkGroup, 10);
    box(0.1, 0.1, 1.0, style.wood, bx - 0.1, 4.25, bz); // 가로대 (안쪽으로)
    box(0.1, 0.1, 1.0, style.wood, bx + 0.1, 4.25, bz);
    const cloth = windBox(0.06, 2.5, 0.82, style.bannerColor, bx, 2.95, bz, M.chunkGroup,
      { amplitude: 0.16, frequency: 1.3, minY: -1.2, maxY: 1.2, cross: 0.7 });
    cloth.rotation.y = Math.PI / 2; // 세로 현수막이 입구 쪽을 향하게
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(BRASS));
    fin.position.set(bx, 4.72, bz); fin.castShadow = true; g.add(fin);
  }

  // ── 7) 북(전고) · 징 ────────────────────────────────────────
  {
    const [dx0, dz0] = L(spec.drum.x, spec.drum.z);
    for (const s of [-1, 1]) {
      box(0.16, 1.15, 0.16, style.wood, dx0 + s * 0.52, 0.58, dz0);
      box(0.4, 0.1, 0.62, style.wood, dx0 + s * 0.52, 0.07, dz0); // 받침 발
    }
    const drum = cyl(0.56, 0.56, 0.95, style.accent, dx0, 1.32, dz0, M.chunkGroup, 18);
    drum.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) { // 가죽 북면
      const head = cyl(0.5, 0.5, 0.05, PALE, dx0 + s * 0.48, 1.32, dz0, M.chunkGroup, 18);
      head.rotation.z = Math.PI / 2;
    }
    for (const a of [0, 1, 2, 3]) // 북테 놋못
      box(0.05, 0.05, 0.08, BRASS, dx0 - 0.36 + a * 0.24, 1.78, dz0);
    box(0.9, 0.1, 0.14, style.wood, dx0, 1.95, dz0); // 북 얹은 가로대

    const [gx0, gz0] = L(spec.gong.x, spec.gong.z);
    for (const s of [-1, 1]) {
      box(0.14, 2.0, 0.14, style.wood, gx0 + s * 0.58, 1.0, gz0);
      box(0.36, 0.1, 0.5, style.wood, gx0 + s * 0.58, 0.07, gz0);
    }
    box(1.32, 0.14, 0.14, style.wood, gx0, 1.98, gz0);
    const gong = cyl(0.56, 0.56, 0.05, 0xc9a13d, gx0, 1.32, gz0 + 0.12, M.chunkGroup, 22);
    gong.rotation.x = Math.PI / 2;
    const boss = cyl(0.18, 0.18, 0.03, 0xe0b84a, gx0, 1.32, gz0 + 0.15, M.chunkGroup, 14);
    boss.rotation.x = Math.PI / 2;
    cyl(0.02, 0.02, 0.9, style.wood, gx0 + 0.9, 1.2, gz0 + 0.2, M.chunkGroup, 6).rotation.z = 0.25; // 채
  }

  // ── 8) 목인항 — 목인 4기 ─────────────────────────────────────
  for (const dm of spec.dummies) {
    const [ux, uz] = L(dm.x, dm.z);
    cyl(0.13, 0.17, 0.5, 0x5f4630, ux, 0.25, uz, M.chunkGroup, 8);
    cyl(0.07, 0.07, 1.5, 0x6a4f30, ux, 1.25, uz, M.chunkGroup, 8);
    box(1.3, 0.14, 0.14, 0x6a4f30, ux, 1.78, uz);
    box(0.26, 0.2, 0.2, 0xb89a6a, ux, 1.9, uz);
    cyl(0.27, 0.2, 0.78, 0xc2a878, ux, 1.4, uz, M.chunkGroup, 9); // 짚 몸통
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 9, 7), mat(0xd8c8a0));
    head.position.set(ux, 2.05, uz); head.castShadow = true; g.add(head);
    cyl(0.29, 0.29, 0.1, 0x9a3a2a, ux, 1.5, uz, M.chunkGroup, 9); // 붉은 띠
    cyl(0.3, 0.3, 0.06, 0xd8c8a0, ux, 1.02, uz, M.chunkGroup, 9); // 허리 새끼줄
  }

  // ── 9) 병기 거치대 3좌 (창·검·도) ───────────────────────────
  const rackWeapons = [
    [0x8a6a44, 0xb0b6c0, 0xb0b6c0], // 창 1 · 검 2
    [0x8a6a44, 0x8a6a44, 0xc8ccd2], // 창 2 · 도 1
    [0xa08a5a, 0x9aa0aa, 0x9aa0aa],
  ];
  spec.racks.forEach((rk, i) => {
    const [rx, rz] = L(rk.x, rk.z);
    for (const s of [-1, 1]) {
      box(0.1, 1.5, 0.1, style.wood, rx, 0.75, rz + s * 0.86);
      box(0.5, 0.1, 0.12, style.wood, rx, 0.07, rz + s * 0.86);
    }
    box(0.08, 0.09, 1.9, style.wood, rx, 1.38, rz);
    box(0.08, 0.09, 1.9, style.wood, rx, 0.6, rz);
    const cols = rackWeapons[i % rackWeapons.length];
    cols.forEach((c, k) => {
      const zz = rz - 0.55 + k * 0.55;
      // 창/장봉: 길게 기대 세운다
      const pole = cyl(0.026, 0.03, 2.25, c, rx + 0.12, 1.12, zz, M.chunkGroup, 7);
      pole.rotation.z = -0.09;
      if (k === 0) { // 창끝
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 6), mat(0xd0d4da));
        tip.position.set(rx + 0.12 + 0.1, 2.28, zz); tip.rotation.z = -0.09; g.add(tip);
      } else { // 검/도 자루·코등이
        box(0.07, 0.26, 0.07, DARK, rx + 0.12 + 0.04, 2.08, zz);
        box(0.16, 0.05, 0.05, BRASS, rx + 0.12 + 0.02, 1.95, zz);
      }
    });
  });

  // ── 10) 관람 차양 + 긴 의자 3 ──────────────────────────────
  {
    const [ax, az] = L(spec.awning.x, spec.awning.z);
    const aw = spec.awning.w, ad = spec.awning.d, ph = spec.awning.postH;
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      box(0.14, ph, 0.14, style.wood, ax + sx * (aw / 2 - 0.2), ph / 2, az + sz * (ad / 2 - 0.2));
    // 기울인 기와 차양 (앞이 낮게)
    const roof = box(aw + 0.7, 0.1, ad + 0.5, style.roof, ax, ph - 0.05, az, M.chunkGroup, "roof");
    roof.rotation.x = 0.17;
    box(aw + 0.8, 0.12, 0.16, style.wood, ax, ph - 0.26, az + ad / 2 + 0.05);
    box(aw + 0.7, 0.1, 0.1, DARK, ax, ph + 0.2, az - ad / 2);
    // (현판은 차양 앞 처마에 달면 모서리 석주 화로 뒤에 가려 남쪽에서 보이지 않는다
    //  → 연무대 이름은 무대 위 이름표(label)가 맡고, 차양은 처마 띠만 둔다)
    // 의자 3
    for (const b of spec.benches) {
      const [bx, bz] = L(b.x, b.z);
      box(2.2, 0.1, 0.55, style.wood, bx, 0.47, bz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        box(0.09, 0.42, 0.09, style.wood, bx + sx * 0.94, 0.21, bz + sz * 0.2);
      box(2.0, 0.08, 0.07, style.accent, bx, 0.53, bz - 0.25); // 등받이 없는 긴 의자 다리 띠
    }
  }

  // ── 11) 무대 앞 상징물 (사자석·향로 / 석등·화분 소나무) ──────
  if (spec.style === "shaolin") {
    for (const l of spec.front.lions) {
      const [lx, lz] = L(l.x, l.z);
      box(0.8, 0.5, 1.0, style.stoneDark, lx, 0.25, lz, M.chunkGroup, "stone"); // 좌대
      box(0.56, 0.44, 0.72, style.stone, lx, 0.72, lz); // 몸
      box(0.5, 0.22, 0.5, style.stone, lx, 0.98, lz + 0.16); // 가슴
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat(style.stone));
      head.position.set(lx, 1.2, lz + 0.2); head.castShadow = true; g.add(head);
      const mane = new THREE.Mesh(new THREE.SphereGeometry(0.29, 10, 8), mat(style.stoneDark));
      mane.position.set(lx, 1.18, lz + 0.06); mane.scale.set(1.05, 0.95, 0.9); g.add(mane);
      for (const s of [-1, 1]) box(0.14, 0.34, 0.2, style.stone, lx + s * 0.2, 0.62, lz + 0.42); // 앞발
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat(BRASS));
      pearl.position.set(lx, 0.6, lz + 0.56); g.add(pearl);
    }
    // 삼족 청동 향로
    const [ix, iz] = L(spec.front.incense.x, spec.front.incense.z);
    cyl(0.5, 0.58, 0.14, style.stoneDark, ix, 0.07, iz, M.chunkGroup, 12, "stone");
    for (const a of [0, 2.094, 4.188])
      cyl(0.07, 0.09, 0.36, 0x6a5a44, ix + Math.cos(a) * 0.3, 0.36, iz + Math.sin(a) * 0.3, M.chunkGroup, 7);
    cyl(0.44, 0.3, 0.44, 0x6a5a44, ix, 0.74, iz, M.chunkGroup, 12);
    cyl(0.5, 0.44, 0.09, 0x7a6a50, ix, 0.99, iz, M.chunkGroup, 12);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.26, 9, 6), glowMat(0xff7a2a, 0.9));
    ember.scale.y = 0.5; ember.position.set(ix, 1.0, iz); g.add(ember);
    for (const d2 of [-0.12, 0, 0.12])
      cyl(0.016, 0.016, 0.44, 0x7a3a2a, ix + d2, 1.26, iz, M.chunkGroup, 5);
  } else {
    // 강남 석등 두 기
    for (const l of spec.front.lions) {
      const [lx, lz] = L(l.x, l.z);
      cyl(0.3, 0.36, 0.2, style.stoneDark, lx, 0.1, lz, M.chunkGroup, 10, "stone");
      cyl(0.09, 0.12, 1.25, style.stone, lx, 0.8, lz, M.chunkGroup, 10, "stone");
      box(0.5, 0.12, 0.5, style.stoneDark, lx, 1.48, lz);
      const lamp = box(0.4, 0.44, 0.4, 0xffd9a0, lx, 1.78, lz);
      lamp.material = glowMat(0xffd9a0, 0.8);
      registerLantern(lamp, 0xffa050, 1.2, 12);
      box(0.56, 0.1, 0.56, style.stoneDark, lx, 2.07, lz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 4), mat(style.roof));
      cap.rotation.y = Math.PI / 4; cap.position.set(lx, 2.3, lz); g.add(cap);
    }
    // 화분 소나무
    const [px, pz] = L(spec.front.incense.x, spec.front.incense.z);
    cyl(0.42, 0.3, 0.5, 0x6a5a4a, px, 0.25, pz, M.chunkGroup, 12, "stone");
    cyl(0.1, 0.14, 0.8, 0x5f4630, px, 0.86, pz, M.chunkGroup, 8);
    for (const [oy, rr, hh] of [[1.25, 0.5, 0.7], [1.7, 0.4, 0.6], [2.05, 0.3, 0.5]]) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(rr, hh, 8),
        windMat(0x3e7a44, { amplitude: 0.05, frequency: 1.3, minY: -0.3, maxY: 0.4, cross: 0.5 }));
      c.position.set(px, oy, pz); c.castShadow = true; g.add(c);
    }
  }

  // ── 12) 의뢰 게시판 (입구 오른편, 남쪽을 향함) ───────────────
  {
    const [bx, bz] = L(spec.board.x, spec.board.z);
    for (const s of [-1, 1]) box(0.14, 2.25, 0.14, style.wood, bx + s * 1.15, 1.125, bz);
    box(2.62, 1.34, 0.12, DARK, bx, 1.63, bz);
    box(2.5, 1.22, 0.05, 0x6a4a2e, bx, 1.63, bz + 0.07);
    // 작은 기와 지붕
    const r1 = box(3.05, 0.09, 0.52, style.roof, bx, 2.44, bz - 0.16, M.chunkGroup, "roof"); r1.rotation.x = 0.34;
    const r2 = box(3.05, 0.09, 0.52, style.roof, bx, 2.44, bz + 0.16, M.chunkGroup, "roof"); r2.rotation.x = -0.34;
    box(3.2, 0.1, 0.14, DARK, bx, 2.56, bz);
    // 붙은 의뢰서들
    const papers = [[-0.82, 1.95, 0.5, 0.58, 0xf2e6c8], [-0.2, 1.9, 0.46, 0.62, 0xfff2d0],
      [0.42, 1.97, 0.52, 0.56, 0xe9d9b0], [0.86, 1.48, 0.44, 0.54, 0xf2e6c8],
      [-0.62, 1.42, 0.5, 0.5, 0xfff2d0], [0.06, 1.38, 0.46, 0.52, 0xe9d9b0]];
    for (const [ox, oy, pw, ph, col] of papers) box(pw, ph, 0.04, col, bx + ox, oy, bz + 0.1);
    for (const [ox, oy] of [[-0.82, 1.7], [0.42, 1.72], [-0.62, 1.2]]) // 붉은 인장
      box(0.09, 0.09, 0.03, 0xb5372a, bx + ox, oy, bz + 0.13);
    const lb = label("의뢰 게시판", "#ffd75e");
    lb.position.set(bx, 3.05, bz); lb.scale.set(2.3, 0.56, 1); g.add(lb);
  }

  M.chunkGroup = saved;
  tagOccluder(g, "never"); // 연무대 부품은 카메라 가림 반투명 대상이 아니다

  // ── 충돌·플랫폼 등록 (spec 그대로) ───────────────────────────
  for (const p of spec.platforms) addPlatform(p.x, p.z, p.w, p.d, p.top, { step: true });
  for (const c of spec.colliders) addCollider(c.x, c.z, c.w, c.d, c.top, { step: !!c.step });

  // ── 상호작용 지점 등록 (tryInteract가 읽는다) ────────────────
  S.arenaStations ||= [];
  for (const st of spec.stations)
    S.arenaStations.push({ ...st, hubId: S.locationId, style: spec.style });
  // 목인 실제 타격 대상 등록 (actions.tryAttack → mastery-runtime.tryPlayerStrikeDummy)
  M.dummies ||= [];
  for (const d of spec.dummies) M.dummies.push({ x: d.x, y: d.y, z: d.z, scale: 1, state: null });
  return spec;
}
