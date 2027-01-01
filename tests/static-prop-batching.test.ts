// tests/static-prop-batching.test.ts — 정적 소품 드로우콜 배칭 2차 (src/game/static-batch.js)
//  검증 범위:
//  1) 배칭 대상 판정: 단색 Phong(mat) · 절차 텍스처(texturedMat)만 합치고
//     glow(밤 emissive)·wind(스웨이)·투명·에셋(sharedAsset)·간판(keepWithAsset)·noBatch 는 제외
//  2) 단색 병합: 색을 정점 색으로 구워(흰 정점색 재질) 서로 다른 색끼리 한 메시로 —
//     최종 픽셀 색(재질색 × 정점 그라데이션)이 원본과 같다 · 삼각형·바운딩 박스 보존
//  3) 절차 텍스처 병합: 반복 수(repeat)가 달라도 같은 종류·색이면 합치고 UV 를 반복 수만큼
//     곱해 반복 1×1 정규 재질로 같은 샘플링을 유지한다
//  4) castShadow/receiveShadow/renderOrder/frustumCulled/가림 분류(shell·interior·never)가
//     다르면 다른 버킷 — 가림 반투명은 건물(occluderGroup) 경계를 넘지 않는다
//  5) 동적/상호작용 객체 비손상 계약: staticBatch=false 그룹(목인 pivot)·자식 그룹·InstancedMesh·
//     SkinnedMesh·exclude 집합(등롱·지붕)·보이지 않는 메시는 그대로 둔다
//  6) 거점 루트의 occluderNever 정적 메시(길·연석·다리) 병합 — shell/무태그/지면 평면은 제외
//  7) hub 전환/해제 안전성: 병합 지오메트리는 청크 소유(dispose 대상), 공유 지오메트리(userData.shared)는
//     건드리지 않고, 두 번째 호출은 멱등(추가 병합 없음)
//  8) 소스 계약: hub-layout finalizeHubScene 이 batchStaticGroups 를 호출, ?v= 하드코딩 0
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------- three.min.js (UMD) → globalThis.THREE + 가짜 2D 캔버스 (textures.js 하네스) ----------
function loadThree(): any {
  if ((globalThis as any).THREE) return (globalThis as any).THREE;
  const code = read("../src/game/vendor/three.min.js");
  const fn = new Function("exports", "module", "define", code);
  fn.call(globalThis, undefined, undefined, undefined);
  return (globalThis as any).THREE;
}
const THREE: any = loadThree();
function makeFakeCanvas(): any {
  const canvas: any = { width: 0, height: 0, getContext(kind: string) { return kind === "2d" ? ctx : null; } };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({}, {
    get(_t, prop) {
      if (prop === "createRadialGradient" || prop === "createLinearGradient") return gradient;
      if (prop === "measureText") return (text: string) => ({ width: String(text || "").length * 20 });
      if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) =>
        ({ data: new Uint8ClampedArray(w * h * 4).fill(180), width: w, height: h });
      return () => undefined;
    },
    set() { return true; },
  });
  return canvas;
}
(globalThis as any).document = (globalThis as any).document || { createElement() { return makeFakeCanvas(); } };

const textures: any = await import(new URL("../src/game/textures.js", import.meta.url).href);
const sb: any = await import(new URL("../src/game/static-batch.js", import.meta.url).href);
const { texturedMat } = textures;
const { mergePlanOf, batchStaticGroups, staticBatchState, isPlainColorPhong, isRepeatTexturedPhong, resetStaticBatchCaches } = sb;
resetStaticBatchCaches();

// ---------- 테스트용 메시 빌더 ----------
function plainMat(color: number, vertex = true) {
  return new THREE.MeshPhongMaterial({ color, flatShading: true, vertexColors: vertex, shininess: 7, specular: 0x1e1e26 });
}
function glowMat(color: number, intensity = 0.9) {
  const m = new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: intensity, flatShading: true });
  m.userData.glowBase = intensity;
  return m;
}
function windMat(color: number) {
  const m = plainMat(color, true);
  m.userData.wind = { amplitude: 0.1 };
  return m;
}
function boxGeo(w = 1, h = 1, d = 1, gradient = true) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (gradient) {
    const col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const v = 0.8 + 0.1 * (geo.attributes.position.getY(i) / Math.max(0.001, h) + 0.5);
      col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  geo.userData.shared = true;
  return geo;
}
function makeMesh(geo: any, mat: any, opts: any = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (opts.pos) m.position.set(...opts.pos);
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.scale) m.scale.setScalar(opts.scale);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.recv ?? true;
  m.frustumCulled = opts.frustumCulled ?? true;
  m.renderOrder = opts.renderOrder ?? 0;
  m.userData = { ...(opts.userData || {}) };
  return m;
}
function groupOf(meshes: any[], opts: any = {}) {
  const g = new THREE.Group();
  g.userData = { ...(opts.userData || {}) };
  for (const m of meshes) g.add(m);
  return g;
}
function rootOf(groups: any[]) {
  const r = new THREE.Group();
  for (const g of groups) r.add(g);
  return r;
}
function trisOf(geo: any) {
  const c = geo.index ? geo.index.count : geo.attributes.position.count;
  return Math.floor(c / 3);
}

// ---------- 1. 배칭 대상 판정 ----------
test("배칭 대상 판정: 단색 Phong·절차 텍스처만 합치고 glow·wind·투명·에셋·간판·noBatch 는 제외", () => {
  const plain = makeMesh(boxGeo(), plainMat(0x8a6a44, true), { pos: [1, 2, 3] });
  assert.equal(isPlainColorPhong(plain.material), true);
  assert.equal(mergePlanOf(plain).kind, "plain");
  // 텍스처 재질: 반복 수를 plan.uvScale 로 뽑는다
  const tex = makeMesh(boxGeo(), texturedMat("wall", 0xc8b292, 7.5, 2, true));
  assert.equal(isRepeatTexturedPhong(tex.material), true);
  const texPlan = mergePlanOf(tex);
  assert.equal(texPlan.kind, "tex");
  const rep = tex.material.map.repeat;
  assert.deepEqual(texPlan.uvScale, [rep.x, rep.y]);
  assert.equal(texPlan.material.map.repeat.x, 1, "정규 재질은 반복 1×1");
  assert.equal(texPlan.material.map.repeat.y, 1);
  // 제외 대상
  assert.equal(mergePlanOf(makeMesh(boxGeo(), glowMat(0xffd9a0))), null, "glow(밤 emissive 변화) 제외");
  assert.equal(mergePlanOf(makeMesh(boxGeo(), windMat(0xc23a2a))), null, "wind 스웨이 제외");
  const transp = plainMat(0x8a6a44, true); transp.transparent = true; transp.opacity = 0.5;
  assert.equal(mergePlanOf(makeMesh(boxGeo(), transp)), null, "반투명 제외");
  const poly = plainMat(0x8a6a44, true); poly.polygonOffset = true;
  assert.equal(mergePlanOf(makeMesh(boxGeo(), poly)), null, "polygonOffset 지면 재질 제외");
  const lambert = new THREE.MeshLambertMaterial({ color: 0x6fa84e, vertexColors: true });
  assert.equal(mergePlanOf(makeMesh(boxGeo(), lambert)), null, "Lambert(나뭇잎 등) 제외");
  const std = new THREE.MeshStandardMaterial({ color: 0xe2b653 });
  assert.equal(mergePlanOf(makeMesh(boxGeo(), std)), null, "Standard(스킨) 제외");
});

// ---------- 2. 단색 병합: 색 굽기 + 픽셀 색 보존 ----------
test("단색 병합: 서로 다른 색 3메시 → 1메시, 정점 색 = 재질색 × 그라데이션, 위치·삼각형 보존", () => {
  const colors = [0x8a6a44, 0x54381f, 0xf2c14e];
  const meshes = colors.map((c, i) => makeMesh(boxGeo(i + 1, 1, 1), plainMat(c, true), { pos: [i * 3, 0, 0], rotY: i * 0.5, cast: true, recv: true }));
  const g = groupOf(meshes, { userData: { staticBatch: true } });
  const root = rootOf([g]);
  const beforeTris = meshes.reduce((a, m) => a + trisOf(m.geometry), 0);

  const stats = batchStaticGroups(root);
  assert.equal(stats.saved, 2, "3메시 → 1메시 (−2)");
  assert.equal(stats.colorBaked, 3);
  const merged = g.children.filter((o: any) => o.isMesh);
  assert.equal(merged.length, 1);
  const mm = merged[0];
  assert.equal(mm.material.vertexColors, true);
  assert.equal(mm.material.color.getHex(), 0xffffff, "정규 재질은 흰색 — 색은 정점 색에 구움");
  assert.equal(mm.castShadow, true); assert.equal(mm.receiveShadow, true);
  assert.equal(trisOf(mm.geometry), beforeTris, "삼각형 수 동일");
  // 원본 최종 픽셀 색 = 재질색 × 그라데이션(vertex=true) 과 병합 정점 색이 같아야 한다
  let vOff = 0;
  const mPos = new THREE.Vector3();
  for (let k = 0; k < meshes.length; k++) {
    const src = meshes[k], srcGeo = src.geometry, count = srcGeo.attributes.position.count;
    const c = src.material.color;
    for (let i = 0; i < count; i++) {
      const gc = srcGeo.attributes.color;
      const expected = [gc.getX(i) * c.r, gc.getY(i) * c.g, gc.getZ(i) * c.b];
      const got = [mm.geometry.attributes.color.getX(vOff + i), mm.geometry.attributes.color.getY(vOff + i), mm.geometry.attributes.color.getZ(vOff + i)];
      for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(expected[ch] - got[ch]) < 1e-6, "정점 색 일치");
      // 위치: 원본 로컬 → 월드 변환 후 병합 정점과 일치
      mPos.fromBufferAttribute(srcGeo.attributes.position, i).applyMatrix4(src.matrix);
      assert.ok(Math.abs(mm.geometry.attributes.position.getX(vOff + i) - mPos.x) < 1e-5);
      assert.ok(Math.abs(mm.geometry.attributes.position.getY(vOff + i) - mPos.y) < 1e-5);
      assert.ok(Math.abs(mm.geometry.attributes.position.getZ(vOff + i) - mPos.z) < 1e-5);
    }
    vOff += count;
  }
  // 원본 공유 지오메트리(userData.shared)는 dispose 되지 않는다
  assert.equal(meshes[0].geometry.userData.shared, true);
  assert.equal(mm.geometry.userData.shared, undefined, "병합 지오메트리는 청크 소유 → dispose 대상");
  assert.equal(mm.userData.staticBatchMerged, true);
  assert.equal(mm.userData.batchCount, 3);
});

test("단색 병합: vertexColors=false 재질은 그라데이션을 무시하고 단색으로 굽는다", () => {
  const a = makeMesh(boxGeo(1, 1, 1, true), plainMat(0x00ff00, false), { pos: [0, 0, 0] });
  const b = makeMesh(boxGeo(1, 1, 1, false), plainMat(0x0000ff, false), { pos: [2, 0, 0] });
  const g = groupOf([a, b], { userData: { staticBatch: true } });
  const root = rootOf([g]);
  batchStaticGroups(root);
  const mm = g.children.find((o: any) => o.isMesh && o.userData.staticBatchMerged);
  assert.ok(mm, "두 메시가 하나로 병합(색 속성 유무로 갈리지 않음)");
  const col = mm.geometry.attributes.color;
  assert.ok(Math.abs(col.getX(0) - 0) < 1e-6 && Math.abs(col.getY(0) - 1) < 1e-6, "첫 메시 = 재질색 그대로(그라데이션 무시)");
  // b 메시는 vertex=false → 위치만 재질색
  const bStart = a.geometry.attributes.position.count;
  assert.ok(Math.abs(col.getZ(bStart) - 1) < 1e-6 && Math.abs(col.getX(bStart)) < 1e-6, "둘째 메시 = 파랑");
});

// ---------- 3. 절차 텍스처 반복 수 정규화 ----------
test("절차 텍스처 병합: 반복 수가 달라도 같은 종류·색이면 합치고 UV 를 repeat 만큼 곱한다", () => {
  const m1 = makeMesh(boxGeo(2, 1, 0.35), texturedMat("wall", 0xc8b292, 1.5, 2, true), { pos: [0, 0, 0] });
  const m2 = makeMesh(boxGeo(16, 4, 0.35), texturedMat("wall", 0xc8b292, 4, 2, true), { pos: [10, 0, 0] });
  const m3 = makeMesh(boxGeo(8, 1, 0.35), texturedMat("wall", 0x9a8a72, 3, 1, true), { pos: [20, 0, 0] });
  const g = groupOf([m1, m2, m3], { userData: { staticBatch: true } });
  const root = rootOf([g]);
  const st = batchStaticGroups(root);
  assert.equal(st.uvScaled, 2, "합쳐진 2메시만 UV 스케일 기록(단독 메시는 원형 유지)");
  const meshes = g.children.filter((o: any) => o.isMesh);
  assert.equal(meshes.length, 2, "같은 종류·색(wall c8b292) 2메시 → 1, 다른 색은 따로");
  assert.ok(meshes.includes(m3), "단독 버킷 메시는 원본 그대로");
  const merged = meshes.find((o: any) => o.userData.batchCount === 2);
  assert.ok(merged);
  assert.equal(merged.material.map.repeat.x, 1);
  assert.equal(merged.material.map.repeat.y, 1);
  // UV: 원본 uv × 원본 repeat = 병합 uv
  const uv1 = m1.geometry.attributes.uv, uv2 = m2.geometry.attributes.uv;
  const rep1 = m1.material.map.repeat, rep2 = m2.material.map.repeat;
  const muv = merged.geometry.attributes.uv;
  for (let i = 0; i < uv1.count; i++) {
    assert.ok(Math.abs(muv.getX(i) - uv1.getX(i) * rep1.x) < 1e-5);
    assert.ok(Math.abs(muv.getY(i) - uv1.getY(i) * rep1.y) < 1e-5);
  }
  const off = uv1.count;
  for (let i = 0; i < uv2.count; i++) {
    assert.ok(Math.abs(muv.getX(off + i) - uv2.getX(i) * rep2.x) < 1e-5);
    assert.ok(Math.abs(muv.getY(off + i) - uv2.getY(i) * rep2.y) < 1e-5);
  }
});

// ---------- 4. 속성·가림 분류별 버킷 ----------
test(" 버킷 분리: castShadow·receiveShadow·가림 분류(shell/interior/never)가 다르면 합치지 않는다", () => {
  const mk = (u: any, cast = true) => makeMesh(boxGeo(), plainMat(0x4a3826, true), { cast, userData: u });
  const shell = mk({ occluderShell: true });
  const shell2 = mk({ occluderShell: true });
  const shellNoCast = mk({ occluderShell: true }, false);
  const never = mk({ occluderNever: true });
  const never2 = mk({ occluderNever: true });
  const interior = mk({ occluderInterior: true });
  const interior2 = mk({ occluderInterior: true });
  const g = groupOf([shell, shell2, shellNoCast, never, never2, interior, interior2], { userData: { staticBatch: true, occluderGroup: true } });
  const root = rootOf([g]);
  batchStaticGroups(root);
  assert.equal(g.children.length, 4, "shell(cast)·shell(no cast)·never·interior = 4 버킷");
  for (const m of g.children) {
    assert.equal(m.isMesh, true);
    if (m.userData.occluderShell) assert.equal(m.userData.occluderNever, undefined, "분류 플래그 보존");
  }
  const neverMesh = g.children.find((m: any) => m.userData.occluderNever);
  assert.equal(neverMesh.userData.batchCount, 2);
  assert.equal(neverMesh.userData.occluderShell, undefined);
});

// ---------- 5. 동적/상호작용 객체 비손상 ----------
test("동적·상호작용 보호: staticBatch=false 그룹(목인)·자식 그룹·Instanced·Skinned·sharedAsset·keepWithAsset·noBatch·exclude·비표시 메시는 그대로", () => {
  const root = new THREE.Group();
  // (a) staticBatch=false 그룹 (목인 pivot 처럼): 병합 안 함
  const dummyG = groupOf([
    makeMesh(boxGeo(), plainMat(0x6a4f30, true)), makeMesh(boxGeo(), plainMat(0x6a4f30, true)),
  ], { userData: { staticBatch: false } });
  root.add(dummyG);
  // (b) 정상 staticBatch 그룹: 보호 메시들은 그대로, 일반 2개만 병합
  const protectedMeshes: any[] = [];
  const sharedMs = makeMesh(boxGeo(), plainMat(0x8a6a44, true), { userData: { sharedAsset: true } });
  const keepMs = makeMesh(boxGeo(), plainMat(0x54381f, true), { userData: { keepWithAsset: true } });
  const noBatchMs = makeMesh(boxGeo(), plainMat(0x54381f, true), { userData: { noBatch: true } });
  const glowMs = makeMesh(boxGeo(), glowMat(0xffd9a0));
  const windMs = makeMesh(boxGeo(), windMat(0xc23a2a));
  const hiddenMs = makeMesh(boxGeo(), plainMat(0x54381f, true)); hiddenMs.visible = false;
  const excludedMs = makeMesh(boxGeo(), plainMat(0x8a6a44, true));
  const inst = new THREE.InstancedMesh(boxGeo(), plainMat(0x8a6a44, true), 2);
  const skinnedGeo = boxGeo(); skinnedGeo.isBufferGeometry = true;
  const skinned = new THREE.SkinnedMesh(boxGeo(), plainMat(0x8a6a44, true));
  const nested = new THREE.Group();
  const nestedA = makeMesh(boxGeo(), plainMat(0x8a6a44, true));
  const nestedB = makeMesh(boxGeo(), plainMat(0x8a6a44, true));
  nested.add(nestedA, nestedB);
  const normalA = makeMesh(boxGeo(), plainMat(0x8a6a44, true), { pos: [1, 0, 0] });
  const normalB = makeMesh(boxGeo(), plainMat(0x54381f, true), { pos: [2, 0, 0] });
  const sbG = groupOf([sharedMs, keepMs, noBatchMs, glowMs, windMs, hiddenMs, excludedMs, inst, skinned, nested, normalA, normalB],
    { userData: { staticBatch: true } });
  root.add(sbG);
  const exclude = new Set([excludedMs]);

  const st = batchStaticGroups(root, exclude);
  assert.equal(st.groups, 1, "staticBatch=false 그룹은 대상 아님");
  // 목인 그룹은 그대로 2메시
  assert.equal(dummyG.children.length, 2);
  // 보호 메시 전부 잔존
  for (const m of [sharedMs, keepMs, noBatchMs, glowMs, windMs, hiddenMs, excludedMs, inst, skinned, nested, nestedA, nestedB]) {
    assert.ok(sbG.children.includes(m) || nested.children.includes(m), "보호 메시 원형 유지");
  }
  assert.equal(nested.children.length, 2, "자식 그룹 내부 메시는 평탄화하지 않는다(동적 파츠 보관)");
  assert.equal(hiddenMs.visible, false, "숨긴 메시는 그대로");
  // 일반 2메시만 1메시로
  const mergedOnes = sbG.children.filter((o: any) => o.isMesh && o.userData.staticBatchMerged);
  assert.equal(mergedOnes.length, 1);
  assert.equal(mergedOnes[0].userData.batchCount, 2);
  assert.equal(st.saved, 1);
});

test("거점 루트의 never 정적 메시(길·연석·다리)만 병합하고 shell·무태그·지면 평면은 남긴다", () => {
  const root = new THREE.Group();
  const roadA = makeMesh(boxGeo(10, 0.07, 4), texturedMat("paving", 0xcbb98a, 3, 1, true), { cast: false, userData: { occluderNever: true, roadLayer: 0 } });
  const roadB = makeMesh(boxGeo(10, 0.07, 4), texturedMat("paving", 0xcbb98a, 4, 2, true), { cast: false, userData: { occluderNever: true, roadLayer: 1 } });
  const curbA = makeMesh(boxGeo(10, 0.1, 0.42), texturedMat("stone", 0x9a8a76, 2, 0.5, true), { cast: false, userData: { occluderNever: true } });
  const curbB = makeMesh(boxGeo(10, 0.1, 0.42), texturedMat("stone", 0x9a8a76, 3, 0.5, true), { cast: false, userData: { occluderNever: true } });
  const wall = makeMesh(boxGeo(10, 4.5, 1.2), texturedMat("stone", 0x9a8a76, 4, 1.5, true), { cast: true, userData: { occluderShell: true } });
  const wall2 = makeMesh(boxGeo(10, 4.5, 1.2), texturedMat("stone", 0x9a8a76, 4, 1.5, true), { cast: true, userData: { occluderShell: true } });
  const untaggedA = makeMesh(boxGeo(1, 1, 1), plainMat(0x8a6a44, true));
  const untaggedB = makeMesh(boxGeo(1, 1, 1), plainMat(0x8a6a44, true));
  const ground = makeMesh(boxGeo(50, 1, 50), plainMat(0x749456, true), { cast: false, userData: { occluderNever: true, groundPlane: true } });
  for (const m of [roadA, roadB, curbA, curbB, wall, wall2, untaggedA, untaggedB, ground]) root.add(m);

  const st = batchStaticGroups(root);
  assert.equal(st.rootSaved, 2, "길 2→1, 연석 2→1");
  // never 병합 2개 + shell 2 + 무태그 2 + 지면 1 = 7
  assert.equal(root.children.length, 7);
  assert.ok(root.children.includes(wall) && root.children.includes(wall2), "shell 벽은 개별 가림(ghostOccluder) 유지 위해 그대로");
  assert.ok(root.children.includes(untaggedA) && root.children.includes(untaggedB), "무태그 메시는 가림 후보이므로 그대로");
  assert.ok(root.children.includes(ground), "지면 평면 그대로");
  const merged = root.children.filter((o: any) => o.isMesh && o.userData.staticBatchMerged);
  assert.equal(merged.length, 2);
  for (const m of merged) { assert.equal(m.userData.occluderNever, true); assert.equal(m.castShadow, false); }
});

// ---------- 7. hub 전환/해제 안전성·멱등 ----------
test("hub 전환/해제: 병합 결과는 청크 소유(dispose 대상)이고 두 번째 호출은 멱등", () => {
  const srcGeo = boxGeo(2, 1, 1);
  const a = makeMesh(srcGeo, plainMat(0x8a6a44, true), { pos: [0, 0, 0] });
  const b = makeMesh(boxGeo(2, 1, 1), plainMat(0x54381f, true), { pos: [4, 0, 0] });
  const g = groupOf([a, b], { userData: { staticBatch: true } });
  const root = rootOf([g]);
  const st1 = batchStaticGroups(root);
  assert.equal(st1.saved, 1);
  const after1 = g.children.filter((o: any) => o.isMesh);
  assert.equal(after1.length, 1);
  assert.equal(srcGeo.userData.shared, true, "공유 지오메트리는 dispose 하지 않는다");
  const st2 = batchStaticGroups(root);
  assert.equal(st2.saved, 0, "두 번째 호출은 멱등");
  assert.equal(st2.merged, 0);
  assert.equal(g.children.filter((o: any) => o.isMesh).length, 1);
  assert.equal(staticBatchState().saved, 0, "상태는 마지막 호출 결과");
  // 병합 메시를 청크 언로드처럼 직접 dispose 해도 오류 없음
  after1[0].geometry.dispose();
});

test("mergePlanOf: 원본 재질을 변형하지 않는다(색·반복 수 그대로)", () => {
  const mat1 = texturedMat("wall", 0xc8b292, 3, 2, true);
  const m = makeMesh(boxGeo(4, 2, 0.35), mat1);
  const before = { color: mat1.color.getHex(), rx: mat1.map.repeat.x, ry: mat1.map.repeat.y };
  const plan = mergePlanOf(m);
  assert.ok(plan);
  assert.equal(mat1.color.getHex(), before.color);
  assert.equal(mat1.map.repeat.x, before.rx);
  assert.equal(mat1.map.repeat.y, before.ry);
  assert.notEqual(plan.material, mat1, "반복이 다른 원본은 정규 재질로 갈아탄다");
  // 이미 1×1 반복이면 정규 재질 == 원본 공유 재질
  const mat2 = texturedMat("wall", 0xc8b292, 1, 1, true);
  const m2 = makeMesh(boxGeo(2.6, 2, 0.35), mat2);
  assert.equal(mergePlanOf(m2).material, mat2);
});

// ---------- 8. 소스 계약 ----------
test("소스 계약: finalizeHubScene 이 batchStaticGroups 를 호출하고 ?v= 하드코딩 0건", () => {
  const hub = read("../src/game/hub-layout.js");
  assert.ok(/batchStaticGroups\(M\.chunkGroup, exclude\)/.test(hub), "hub-layout 이 병합을 호출");
  const sbSrc = read("../src/game/static-batch.js");
  assert.ok(/texturedMat/.test(sbSrc), "절차 텍스처 정규 재질 사용");
  assert.ok(!/\?v=/.test(sbSrc) && !/\?v=/.test(hub), "?v= 하드코딩 0 (배포 시 Actions 자동 주입)");
  // 보호 파일 무변경 계약(병합은 static-batch.js 안에서만)
  const protectedFiles = ["src/game/scene.js", "src/game/assets.js"];
  for (const f of protectedFiles) {
    const src = read("../" + f);
    assert.ok(!/staticBatchMerged/.test(src), `${f} 는 배칭 내부를 모른다(결합 없음)`);
  }
});
