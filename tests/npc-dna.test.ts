// tests/npc-dna.test.ts — 2026-12-31 소림 115명 신규 NPC 원형 모델 v2 + 얼굴 DNA 연결 검증
//
// 1) npc-dna.js: 결정성 · 소림 승려 민머리 고증 100% · 속인 머리 다양성(topknot/loose/bun) · 키 0.94~1.05 · 얼굴 파라미터 다양성
// 2) npc-face-pool.js: 256×256 · LRU 24슬롯 상한/퇴거/재부착 · 프레임당 2장 굽기 · 거리 히스테리시스(≤14m / >18m) · eviction 재그리기
// 3) 배선 계약: hero-face paintFace(비파괴 확장) ↔ npc-face-pool ↔ npc-v2 ↔ characters/hub-layout/hub-chunk/main/mastery-runtime · ?v= 단일 토큰
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));

// ---------- three.min.js (UMD) → globalThis.THREE + 가짜 2D 캔버스 (mobile-ui-and-recovery.test.ts 와 같은 하네스) ----------
function loadThree(): any {
  if ((globalThis as any).THREE) return (globalThis as any).THREE;
  const code = readFileSync(new URL("../src/game/vendor/three.min.js", import.meta.url), "utf8");
  const fn = new Function("exports", "module", "define", code);
  fn.call(globalThis, undefined, undefined, undefined);
  return (globalThis as any).THREE;
}
const THREE: any = loadThree();

function makeFakeCanvas(): any {
  const canvas: any = {
    width: 0, height: 0, _blank: false, _paints: 0,
    _setBlank(v: boolean) { this._blank = !!v; },
    getContext(kind: string) { return kind === "2d" ? ctx : null; },
  };
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({}, {
    get(_t, prop) {
      if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        if (!canvas._blank) for (let i = 0; i < data.length; i += 4) { data[i] = 197; data[i + 1] = 140; data[i + 2] = 105; data[i + 3] = 255; }
        return { data, width: w, height: h };
      };
      if (prop === "createRadialGradient" || prop === "createLinearGradient") return gradient;
      return (..._a: any[]) => { canvas._paints++; return undefined; };
    },
    set() { return true; },
  });
  return canvas;
}
const fakeCanvases: any[] = [];
(globalThis as any).document = {
  createElement(tag: string) {
    if (tag === "canvas") { const c = makeFakeCanvas(); fakeCanvases.push(c); return c; }
    return {};
  },
};

const dnaMod = await import(new URL("../src/game/npc-dna.js", import.meta.url).href);
const poolMod = await import(new URL("../src/game/npc-face-pool.js", import.meta.url).href);
const { npcDna, dnaSummary, facePaintOptions, NPC_SKIN_TONES, SHAOLIN_MONK_IDS, SHAOLIN_FEMALE_IDS, hairColorFor, isMonkProfile } = dnaMod;
const { createNpcFacePool, faceLodAction, NPC_FACE_SIZE, NPC_FACE_POOL_MAX, NPC_FACE_NEAR, NPC_FACE_FAR, NPC_FACE_BAKE_PER_FRAME, NPC_FACE_POOL_BYTES } = poolMod;

// ---------- 소림 115명 실제 데이터 ----------
const profiles = readJson("../data/npc-profiles/shaolin.json").profiles as any[];
const shaolin = readJson("../data/hub-layouts.json").layouts.find((l: any) => l.id === "shaolin");
const profById = new Map<string, any>(profiles.map((p) => [p.id, p]));
const NPCS = shaolin.npcs as any[];
const DNAS = NPCS.map((d) => ({ def: d, dna: npcDna({ profile: profById.get(d.id), role: d.role, job: d.job, roleTitle: d.name }) }));

// ---------- 1. NPC DNA ----------
test("npc-dna: 같은 입력 → 같은 DNA (결정적) · id 가 다르면 외형도 갈린다", () => {
  for (const id of ["shaolin_sweeper", "shaolin_innkeeper", "shaolin_plum_master", "shaolin_stall_tea"]) {
    const prof = profById.get(id);
    const def = NPCS.find((n) => n.id === id);
    const a = JSON.stringify(npcDna({ profile: prof, role: def.role, job: def.job, roleTitle: def.name }));
    const b = JSON.stringify(npcDna({ profile: prof, role: def.role, job: def.job, roleTitle: def.name }));
    assert.equal(a, b, `${id} 결정적`);
  }
  // 프로필만 있어도(레이아웃 role/job 없이) 결정적
  assert.equal(JSON.stringify(npcDna(profById.get("shaolin_innkeeper"))), JSON.stringify(npcDna(profById.get("shaolin_innkeeper"))));
  // 서로 다른 NPC 는 같은 외형이 아니다
  const sigs = new Set(DNAS.map(({ dna }) => [dna.hair, dna.hairColor, dna.height, dna.build, dna.skin, dna.paletteKey, dna.eyeScale, dna.browAngle, dna.mouthCurve].join("|")));
  assert.ok(sigs.size > 100, `115명 중 서로 다른 외형 조합 ${sigs.size}종 (>100)`);
  // dnaSummary 는 짧은 요약
  const s = dnaSummary(DNAS[0].dna);
  assert.ok(s && s.id === DNAS[0].dna.id && /^#[0-9a-f]{6}$/.test(s.hairColor), "요약 hairColor hex");
});

test("npc-dna: 소림 승려는 100% 민머리(bald) — 속인·향객·상인·노부·산문 손님·속가 인물은 머리카락", () => {
  assert.equal(NPCS.length, 115, "소림 일반 NPC 115명");
  let monks = 0, lays = 0;
  for (const { def, dna } of DNAS) {
    if (SHAOLIN_MONK_IDS.has(def.id)) {
      monks++;
      assert.equal(dna.monk, true, `${def.id} 승려 판정`);
      assert.equal(dna.hair, "bald", `${def.id}(${dna.name}) 승려는 민머리`);
      assert.equal(dna.gender, "m", "승려는 남성");
    } else {
      lays++;
      assert.equal(dna.monk, false, `${def.id} 속인 판정`);
      assert.notEqual(dna.hair, "bald", `${def.id}(${dna.name}) 속인은 민머리가 아니다`);
      assert.ok(["topknot", "loose", "bun"].includes(dna.hair), `${def.id} 속인 머리 스타일`);
      if (dna.hair === "bun") assert.equal(dna.gender, "f", "쪽머리는 여성만");
    }
  }
  assert.equal(monks + lays, 115);
  assert.equal(monks, 74, "승려 74명(방장 스님 포함) — v2 교체 대상은 방장 제외 73명");
  assert.equal(lays, 41, "속인 41명");
  // 실제 데이터 확인 표본 — 승려(법명·직함)
  for (const id of ["shaolin_sweeper", "shaolin_npc1", "shaolin_disciple2", "shaolin_plum_master", "shaolin_plum_disciple",
    "shaolin_guard1", "shaolin_abbot", "shaolin_abbot_attendant", "shaolin_stele_keeper"]) {
    assert.ok(SHAOLIN_MONK_IDS.has(id), `${id} 승려 목록`);
    assert.equal(profById.get(id) && npcDna({ profile: profById.get(id) }).hair, "bald", `${id} 민머리`);
  }
  // 속인 표본 — 마을·시장·객잔·향객·노부
  for (const id of ["shaolin_innkeeper", "shaolin_waiter", "shaolin_clothier", "shaolin_beggar", "shaolin_school_student",
    "shaolin_pilgrim1", "shaolin_market_sandals", "shaolin_market_incense", "shaolin_arena_spectator2", "shaolin_market_bun"]) {
    assert.ok(!SHAOLIN_MONK_IDS.has(id), `${id} 속인`);
    assert.notEqual(npcDna({ profile: profById.get(id) }).hair, "bald", `${id} 속인은 머리카락`);
  }
  // 여성 속인은 쪽머리/묶은머리
  for (const id of ["shaolin_resident5", "shaolin_stall_tea", "shaolin_tea"]) {
    assert.ok(SHAOLIN_FEMALE_IDS.has(id));
    const dna = npcDna({ profile: profById.get(id) });
    assert.equal(dna.gender, "f", `${id} 여성`);
    assert.ok(dna.hair === "bun" || dna.hair === "loose", `${id} 여성 머리`);
  }
  // 그 밖의 거점(프로필 없는 일반 직함) 규칙
  assert.equal(isMonkProfile({ id: "x", name: "무명", title: "쓸개 승려" }), true);
  assert.equal(isMonkProfile({ id: "x", name: "장철", title: "대장장이" }), false);
});

test("npc-dna: 속인 머리 다양성 — topknot · loose · bun 세 스타일 모두 실재", () => {
  const counts: Record<string, number> = {};
  for (const { dna } of DNAS) if (!dna.monk) counts[dna.hair] = (counts[dna.hair] || 0) + 1;
  for (const h of ["topknot", "loose", "bun"]) assert.ok((counts[h] || 0) >= 5, `속인 ${h} ${counts[h] || 0}명`);
  assert.equal(Object.keys(counts).length, 3, "세 스타일만");
});

test("npc-dna: 키 스케일 0.94~1.05 (발 접지) · 체격 범위 · 나이별 머리색", () => {
  const heights = DNAS.map(({ dna }) => dna.height);
  for (const { def, dna } of DNAS) {
    assert.ok(dna.height >= 0.94 && dna.height <= 1.05, `${def.id} 키 ${dna.height}`);
    // 3축 체격(2026-12-31): height=sy 그대로, buildX(어깨)·buildZ(두께)는 0.88~1.18(호리호리~거한)
    assert.ok(dna.buildX >= 0.88 && dna.buildX <= 1.18, `${def.id} buildX ${dna.buildX}`);
    assert.ok(dna.buildZ >= 0.88 && dna.buildZ <= 1.20, `${def.id} buildZ ${dna.buildZ}`);
    assert.ok(["slim", "std", "heavy"].includes(dna.bulk), `${def.id} bulk ${dna.bulk}`);
    assert.ok(Math.abs(dna.build - (dna.buildX + dna.buildZ) / 2) < 0.002, `${def.id} build = (buildX+buildZ)/2`);
  }
  assert.ok(new Set(heights).size >= 20, `키 값 다양성 ${new Set(heights).size}`);
  assert.ok(Math.max(...heights) - Math.min(...heights) >= 0.05, "키 편차 ≥ 5cm");
  // 청년 흑갈 → 중년 소금후추 → 노인 은백/백발 (숫자가 클수록 밝다)
  const lum = (hex: number) => ((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255);
  const young = hairColorFor(20, 7), mid = hairColorFor(50, 7), old = hairColorFor(80, 7);
  assert.ok(lum(young) < 180, "청년 흑갈");
  assert.ok(lum(mid) > lum(young) && lum(mid) < 520, "중년 소금후추");
  assert.ok(lum(old) > 540, "노인 은백/백발");
  // 노인 속인의 DNA 머리색은 밝다 (은백/백발)
  for (const { dna } of DNAS) if (!dna.monk && dna.age >= 70) assert.ok(lum(dna.hairColor) > 450, `${dna.id} 노인 머리색`);
});

test("npc-dna: 얼굴 DNA(눈·눈썹·코·입·주름·수염·피부) 파라미터가 범위 안에서 사람마다 다르다", () => {
  const skins = new Set(), eyes = new Set(), brows = new Set(), mouths = new Set();
  for (const { dna } of DNAS) {
    assert.ok(NPC_SKIN_TONES.includes(dna.skin), `${dna.id} 따뜻한 피부 톤 팔레트`);
    assert.ok(dna.eyeY >= 1.725 && dna.eyeY <= 1.731, "눈 위치");
    assert.ok(dna.eyeScale >= 0.88 && dna.eyeScale <= 1.14, "눈 크기");
    assert.ok(Math.abs(dna.eyeAngle) <= 0.2, "눈 각도");
    assert.ok(dna.browAngle >= -0.14 && dna.browAngle <= 0.3, "눈썹 각도");
    assert.ok(dna.browThick >= 0.55 && dna.browThick <= 1.45, "눈썹 두께");
    assert.ok(Math.abs(dna.browGap) <= 0.01, "눈썹 간격");
    assert.ok(dna.noseWidth >= 0.86 && dna.noseWidth <= 1.18, "코 폭");
    assert.ok(Math.abs(dna.noseLen) <= 0.002, "코 길이");
    assert.ok(dna.mouthWidth >= 0.85 && dna.mouthWidth <= 1.15, "입 폭");
    assert.ok(dna.mouthThick >= 0.8 && dna.mouthThick <= 1.3, "입 두께");
    assert.ok(dna.mouthCurve >= -0.0026 && dna.mouthCurve <= 0.003, "입 표정");
    assert.ok(dna.ageW >= 0 && dna.ageW <= 1, "주름 강도");
    assert.ok(dna.stubble >= 0 && dna.stubble <= 1, "수염 강도");
    if (dna.monk) assert.ok(dna.stubble <= 0.2, "승려는 면도(옅은 수염 자국만)");
    skins.add(dna.skin); eyes.add(dna.eyeScale); brows.add(dna.browAngle); mouths.add(dna.mouthCurve);
  }
  assert.ok(skins.size >= 6, `피부 톤 종류 ${skins.size} ≥ 6`);
  assert.ok(eyes.size >= 50, `눈 크기 값 ${eyes.size} ≥ 50`);
  assert.ok(brows.size >= 50, `눈썹 각도 값 ${brows.size} ≥ 50`);
  assert.ok(mouths.size >= 50, `입 표정 값 ${mouths.size} ≥ 50`);
  // 노인은 주름이 많고 청년은 적다
  const youngW = DNAS.find(({ dna }) => dna.age <= 25).dna.ageW, oldW = DNAS.find(({ dna }) => dna.age >= 78).dna.ageW;
  assert.ok(youngW < 0.05 && oldW > 0.85, `주름 강도 청년 ${youngW} · 노인 ${oldW}`);
  // paintFace 옵션으로 그대로 전달된다
  const fp = facePaintOptions(DNAS[0].dna);
  for (const k of ["skin", "brow", "browStroke", "age", "stubble", "eyeY", "eyeScale", "eyeAngle", "browAngle", "browThick", "browGap", "browLen",
    "noseWidth", "noseLen", "mouthWidth", "mouthThick", "mouthCurve", "lidLine"]) assert.ok(k in fp, `facePaintOptions.${k}`);
  // 의복 팔레트: 승려=승복 톤 / 속인=한복·포 톤, 모두 5색
  for (const { dna } of DNAS) {
    for (const c of ["robe", "robeDark", "inner", "sash", "trousers"]) assert.equal(typeof dna.palette[c], "number", `${dna.id}.${c}`);
    assert.ok(dna.monk ? dna.paletteKey.startsWith("m") : dna.paletteKey.startsWith("l"), `${dna.id} 팔레트 계열`);
  }
  assert.ok(new Set(DNAS.filter((x) => x.dna.monk).map((x) => x.dna.paletteKey)).size >= 4, "승복 팔레트 ≥ 4종");
  assert.ok(new Set(DNAS.filter((x) => !x.dna.monk).map((x) => x.dna.paletteKey)).size >= 8, "속인 팔레트 ≥ 8종");
});

// ---------- 2. 얼굴 풀 (256×256 · LRU 24 · 히스테리시스 · eviction) ----------
test("npc-face-pool: 상수(256px · 24슬롯 · ≤14m / >18m · 프레임당 2장)와 GPU 상한 ~8.2MB", () => {
  assert.equal(NPC_FACE_SIZE, 256);
  assert.equal(NPC_FACE_POOL_MAX, 24);
  assert.equal(NPC_FACE_NEAR, 14);
  assert.equal(NPC_FACE_FAR, 18);
  assert.equal(NPC_FACE_BAKE_PER_FRAME, 2);
  assert.ok(NPC_FACE_POOL_BYTES > 8.0e6 && NPC_FACE_POOL_BYTES < 8.6e6, `상한 ${NPC_FACE_POOL_BYTES} ≈ 8.2MB`);
  assert.equal(faceLodAction(13.9, false), "attach", "≤14m 미장착 → 장착");
  assert.equal(faceLodAction(14.01, false), "keep", "14m 밖 미장착 → 그대로 기본 얼굴");
  assert.equal(faceLodAction(15, true), "keep", "14~18m 장착 유지(경계 떨림 방지)");
  assert.equal(faceLodAction(18, true), "keep", "18m 정확히는 유지");
  assert.equal(faceLodAction(18.01, true), "release", ">18m 반환");
  assert.equal(faceLodAction(5, true), "keep", "가까우면 유지");
});

test("npc-face-pool: LRU 24슬롯 상한 · 최장 미사용 퇴거 · 재부착 · 해제 후 빈 슬롯 재사용", () => {
  const pool = createNpcFacePool();
  const mk = (i: number) => DNAS[i % DNAS.length].dna;
  // 24명까지 채운다 (프레임당 2장 굽기 → pump 호출마다 최대 2장)
  let bakedTotal = 0;
  for (let i = 0; i < 24; i++) { pool.acquire(`n${i}`, mk(i)); bakedTotal += pool.pump().length; }
  assert.equal(pool.pump().length, 0, "대기 없음");
  assert.equal(bakedTotal, 24, "프레임당 2장씩 12프레임에 24장");
  assert.equal(pool.stats().active, 24);
  assert.equal(pool.slots.length, 24, "슬롯 24개 상한");
  assert.ok(pool.stats().bytes <= pool.stats().maxBytes);
  for (let i = 0; i < 24; i++) assert.ok(pool.get(`n${i}`).ready, `n${i} 구움 완료`);
  // n1 을 건드려 n0 를 최장 미사용으로 만든 뒤 n24 요청 → n0 퇴거
  pool.touch("n1");
  const before = pool.stats().hits;
  pool.acquire("n24", mk(24));
  const st = pool.stats();
  assert.equal(st.evictions, 1, "LRU 1명 퇴거");
  assert.equal(st.active, 24, "상한 유지");
  assert.equal(pool.slots.length, 24, "슬롯 늘지 않음");
  assert.equal(pool.get("n0"), null, "가장 오래 안 쓴 n0 퇴거");
  assert.ok(pool.get("n1") && pool.get("n23") && pool.get("n24"), "최근 사용은 유지");
  assert.equal(st.hits, before + 0, "hit 는 touch 에서만 증가");
  pool.pump(2);
  assert.ok(pool.get("n24").ready, "새 슬롯은 굽기 후 ready");
  // 이미 있는 키 재요청 → hit, 슬롯 그대로
  const s1 = pool.acquire("n1", mk(1));
  assert.equal(pool.stats().hits, before + 1, "캐시 hit");
  assert.equal(s1.key, "n1");
  // 퇴거된 n0 재부착 → 가장 오래된 n2 가 퇴거되고 n0 가 다시 들어온다
  pool.acquire("n0", mk(0));
  assert.ok(pool.get("n0"), "n0 재부착");
  assert.equal(pool.get("n2"), null, "이번엔 n2 퇴거");
  assert.equal(pool.stats().active, 24, "항상 ≤24");
  // release 후에는 빈 슬롯을 재사용(퇴거 0)
  const ev0 = pool.stats().evictions;
  assert.equal(pool.release("n5"), true);
  assert.equal(pool.get("n5"), null);
  assert.equal(pool.stats().active, 23);
  pool.acquire("n25", mk(25));
  assert.equal(pool.stats().evictions, ev0, "빈 슬롯 재사용 → 퇴거 없음");
  assert.equal(pool.slots.length, 24);
  // dispose: 슬롯·텍스처 정리
  const disposed = pool.dispose();
  assert.equal(disposed, 24);
  assert.equal(pool.stats().active, 0);
  assert.equal(pool.slots.length, 0);
});

test("npc-face-pool: 프레임당 최대 2장 굽기 (pump) — pending 큐 소진", () => {
  const pool = createNpcFacePool();
  for (let i = 0; i < 5; i++) pool.acquire(`p${i}`, DNAS[i].dna);
  assert.equal(pool.stats().pending, 5);
  assert.equal(pool.pump().length, 2, "1프레임 2장");
  assert.equal(pool.stats().pending, 3);
  assert.equal(pool.pump().length, 2, "2프레임 2장");
  assert.equal(pool.pump().length, 1, "3프레임 1장");
  assert.equal(pool.pump().length, 0);
  assert.equal(pool.stats().paints, 5);
  for (let i = 0; i < 5; i++) assert.ok(pool.get(`p${i}`).ready);
});

test("npc-face-pool: eviction 재그리기 — 비워진 캔버스는 새 <canvas> 로 다시 그려 텍스처를 갈아 끼운다", () => {
  const pool = createNpcFacePool();
  for (let i = 0; i < 3; i++) pool.acquire(`e${i}`, DNAS[i].dna);
  pool.pump(10);
  const slot0 = pool.get("e0");
  const oldCanvas = slot0.canvas, oldTexImage = slot0.texture.image, v0 = slot0.texture.version;
  assert.equal(typeof slot0.texture.userData.repaintCanvas, "function", "repaintCanvas 복구 훅");
  // 건강한 상태의 recover 는 아무것도 다시 그리지 않는다
  const healthy = pool.recover();
  assert.equal(healthy.repainted.length, 0, "건강한 캔버스 재그리기 0");
  assert.equal(healthy.texturesUpdated, 0);
  // 백그라운드 eviction 재현
  const evicted = pool.evictCanvases();
  assert.deepEqual(evicted.sort(), ["e0", "e1", "e2"]);
  const rec = pool.recover();
  assert.equal(rec.checked, 3);
  assert.deepEqual(rec.evicted.sort(), ["e0", "e1", "e2"], "빈 캔버스 판정");
  assert.deepEqual(rec.repainted.sort(), ["e0", "e1", "e2"], "활성 슬롯 전부 재그리기");
  assert.equal(rec.texturesUpdated, 3);
  assert.notEqual(slot0.canvas, oldCanvas, "evicted 캔버스를 재사용하지 않고 새 <canvas> 로 교체");
  assert.notEqual(slot0.texture.image, oldTexImage, "텍스처 image 교체");
  assert.ok(slot0.texture.version > v0, "needsUpdate → version 증가");
  // 새 캔버스는 다시 살아 있다 (가짜 캔버스의 _blank 는 새 요소라 false)
  assert.equal(slot0.canvas._blank, false);
  const paintsAfter = pool.stats().paints;
  assert.equal(paintsAfter, 6, "3장 구움 + 3장 재그리기");
  // repaintCanvas 훅 단독 호출도 새 캔버스로 교체
  const curCanvas = slot0.canvas;
  slot0.texture.userData.repaintCanvas();
  assert.notEqual(slot0.canvas, curCanvas, "repaintCanvas 훅 → 새 캔버스");
  pool.dispose();
});

// ---------- 3. 배선 계약 (import ↔ 호출 ↔ 게이트) ----------
test("배선 계약: hero-face paintFace 비파괴 확장 ↔ npc-face-pool 256px 호출 ↔ npc-v2 ↔ characters·hub-layout·hub-chunk·main·mastery-runtime", () => {
  const face = read("../src/game/hero-face.js");
  const pool = read("../src/game/npc-face-pool.js");
  const v2 = read("../src/game/npc-v2.js");
  const chars = read("../src/game/characters.js");
  const layout = read("../src/game/hub-layout.js");
  const chunk = read("../src/game/hub-chunk.js");
  const main = read("../src/game/main.js");
  const mastery = read("../src/game/mastery-runtime.js");
  const heroMats = read("../src/game/hero-materials.js");
  const html = read("../index.html");

  // hero-face: paintFace·paintEye export, DNA 옵션은 기본값에서 기존 얼굴 그대로 + 1024 배율 k
  assert.match(face, /export function paintFace\(ctx, W, H, o = \{\}\)/);
  assert.match(face, /export function paintEye\(ctx, W, H\)/);
  for (const k of ["o.eyeY", "o.eyeScale", "o.eyeAngle", "o.browAngle", "o.browThick", "o.browGap", "o.browLen",
    "o.noseWidth", "o.noseLen", "o.mouthWidth", "o.mouthThick", "o.mouthCurve", "o.lidLine", "o.mole", "o.seed"]) {
    assert.ok(face.includes(k), `paintFace DNA 옵션 ${k}`);
  }
  assert.match(face, /const k = W \/ 1024;/, "1024=1 배율(장문인 1024px 출력 무변경)");
  assert.match(face, /face: canvasTexture\(1024, 1024, \(ctx, W, H\) => paintFace\(ctx, W, H, options\)\)/, "장문인 얼굴은 그대로 1024px");

  // npc-face-pool: hero-face paintFace 를 256 캔버스로 호출, 24 LRU, repaintCanvas 훅
  assert.match(pool, /import \{ paintFace \} from "\.\/hero-face\.js\?v=\d+"/);
  assert.match(pool, /paintFace\(ctx, size, size, facePaintOptions\(dna\)\)/, "256×256 캔버스에 paintFace 호출");
  assert.match(pool, /export const NPC_FACE_SIZE = 256;/);
  assert.match(pool, /export const NPC_FACE_POOL_MAX = 24;/);
  assert.match(pool, /export const NPC_FACE_NEAR = 14;/);
  assert.match(pool, /export const NPC_FACE_FAR = 18;/);
  assert.match(pool, /export const NPC_FACE_BAKE_PER_FRAME = 2;/);
  assert.match(pool, /texture\.userData\.repaintCanvas = /, "eviction 재그리기 훅");
  assert.match(pool, /function paintSlot\(slot\)[\s\S]*?document\.createElement\("canvas"\)[\s\S]*?slot\.texture\.image = cv; slot\.texture\.needsUpdate = true;/, "새 <canvas> 로 그려 교체");
  assert.match(pool, /export function faceLodAction\(dist, equipped\)/);

  // npc-v2: 게이트·모델·무광 boot·클립·얼굴 풀·eviction·검수 훅
  assert.match(v2, /export const NPC_V2_HUBS = new Set\(\[/, "옵트인 게이트: NPC_V2_HUBS 배열");
  for (const h of ["shaolin", "wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang", "hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village"]) assert.ok(v2.includes(`"${h}"`), `NPC_V2_HUBS ∋ ${h}`);
  assert.match(v2, /npc_base_skinned\.gltf\?v=\d+/, "새 원형 모델");
  const bootBlock = v2.slice(v2.indexOf("function getBootMat()"), v2.indexOf("function getEyeTex()"));
  assert.match(bootBlock, /roughness: 0\.92/, "boot 무광 0.92");
  assert.ok(!/envMap/.test(bootBlock) && !/emissive/.test(bootBlock) && !/rim/.test(bootBlock), "boot 는 흰색 × 정점색 그대로 무광 (환경맵·윤곽 빛·발광 없음)");
  assert.match(bootBlock, /color: 0xffffff/, "boot 흰색 × 정점색");
  assert.ok(!heroMats.includes("boot"), "hero-materials.js 는 건드리지 않는다(다른 장문인 재질 무변경)");
  for (const sym of ["loadSkinnedModel", "createRig", "loadClipPack"]) assert.ok(v2.includes(`${sym}(`), `rig.js ${sym} 사용`);
  assert.match(v2, /export function createNpcV2Avatar\(parent, opts = \{\}\)/);
  assert.match(v2, /export function updateNpcV2Faces\(\)/);
  assert.match(v2, /export function recoverNpcV2Textures\(\{ force = false \} = \{\}\)/);
  assert.match(v2, /export function disposeNpcV2Hub\(\)/);
  assert.match(v2, /export function npcV2TestSummary\(opts = \{\}\)/);
  assert.match(v2, /export function evictNpcFaceCanvases\(\)/);
  assert.match(v2, /createNpcFacePool\(\)/, "LRU 풀 생성");
  assert.match(v2, /faceLodAction\(dist, !!v2\.slotKey\)/, "거리 히스테리시스 사용");
  assert.match(v2, /_pool\.pump\(NPC_FACE_BAKE_PER_FRAME\)/, "프레임당 2장 굽기");
  assert.match(v2, /mesh\.userData\.slot === hairNode/, "머리 스타일 노드 토글(민머리 = 전부 숨김)");
  assert.match(v2, /g\.scale\.set\(dna\.height \* dna\.buildX, dna\.height, dna\.height \* dna\.buildZ\)/, "y=0 기준 3축 키·체격 스케일");
  assert.match(v2, /head\.scale\.set\(Math\.round\(\(1 \/ dna\.buildX\) \* 1000\) \/ 1000, 1, Math\.round\(\(1 \/ dna\.buildZ\) \* 1000\) \/ 1000\)/, "Head 본 역보정 (1/buildX, 1, 1/buildZ)");
  assert.match(v2, /rig\.playClip\("walk"/, "걷기 클립");
  assert.match(v2, /rig\.playClip\("idle"/, "대기 클립");
  assert.match(v2, /rig\.playClip\("baeboshin"/, "공격 클립");
  assert.match(v2, /phase === "hop"/, "매화장 도약 자세");
  assert.match(v2, /phase === "slip"/, "무경 미끄러짐 자세");

  // characters.js: npcV2 옵트인 + 전용 모델 제외 + 폴백
  assert.match(chars, /import \{ createNpcV2Avatar \} from "\.\/npc-v2\.js\?v=\d+"/);
  assert.match(chars, /opts && opts\.npcV2 && !HERO_NPCS\[id\] && id !== "shaolin_abbot"/, "장문인·방장 스님 제외");
  assert.match(chars, /m = createNpcV2Avatar\(M\.chunkGroup, \{/, "v2 아바타 생성 호출");
  assert.match(chars, /createAbbotAvatar\(M\.chunkGroup, \{/, "방장 스님 hero_abbot 보존");
  assert.match(chars, /loadHeroNpc\(m, id, \{ renderer \}\)/, "무당·화산 장문인 전용 모델 보존");

  // hub-layout.js: 게이트(8개 거점) + 프로필·zone·hub 을 DNA 입력으로 전달
  assert.match(layout, /import \{ NPC_V2_HUBS \} from "\.\/npc-v2\.js\?v=\d+"/);
  assert.match(layout, /const npcV2 = NPC_V2_HUBS\.has\(hubId\);/);
  assert.match(layout, /npcV2 \? \{ npcV2: true, profile: prof0, roleTitle: def\.name, job: def\.job, zone: def\.zone, hub: hubId \} : undefined/);

  // hub-chunk.js: 거점 언로드 시 LRU 풀·텍스처 dispose
  assert.match(chunk, /import \{ disposeNpcV2Hub \} from "\.\/npc-v2\.js\?v=\d+"/);
  assert.match(chunk, /if \(group === M\.chunkGroup\) disposeNpcV2Hub\(\);/, "disposeChunk → disposeNpcV2Hub");

  // main.js: 프레임마다 얼굴 풀 갱신 · eviction 복구 · 검수 훅
  assert.match(main, /import \{ updateNpcV2Faces, recoverNpcV2Textures, npcV2TestSummary, evictNpcFaceCanvases \} from "\.\/npc-v2\.js\?v=\d+"/);
  assert.match(main, /updateNpcV2Faces\(\);/, "frame → updateNpcV2Faces");
  assert.match(main, /const npcFaces = recoverNpcV2Textures\(\{ force \}\);/);
  assert.match(main, /return \{ reason, force, \.\.\.recovery, npcFaces \};/);
  assert.match(main, /checkAndRestoreProceduralTextures\(\{ force: false \}\); recoverNpcV2Textures\(\{ force: false \}\);/);
  assert.match(main, /window\.__testNpcPool = npcPoolHook;/);
  for (const k of ["npcPoolHook.evict =", "npcPoolHook.recover =", "npcPoolHook.check =", "npcV2TestSummary(opts || {})"])
    assert.ok(main.includes(k), `__testNpcPool ${k}`);

  // mastery-runtime: 매화장 실연 단계 → v2 자세 힌트
  assert.match(mastery, /npc\.mesh\.plumPhase = actor\.phase \|\| null;/);

  // ?v= 단일 토큰: index.html = main.js = 모든 src/game/*.js = 202612311430
  const vers = new Set((main.match(/\?v=\d+/g) || []).map((x) => x.slice(3)));
  assert.deepEqual([...vers], ["202612311430"], "main.js ?v= 단일 토큰");
  assert.deepEqual([...(new Set((html.match(/\?v=\d+/g) || []).map((x) => x.slice(3))))], ["202612311430"], "index.html ?v=");
  assert.ok(!/\?v=/.test(dnaMod && read("../src/game/npc-dna.js").split("\n")[0]), "npc-dna.js 는 순수 모듈(import 없음)");
  for (const f of ["npc-face-pool.js", "npc-v2.js", "hero-face.js", "characters.js", "hub-layout.js", "hub-chunk.js", "mastery-runtime.js"]) {
    const v = new Set((read(`../src/game/${f}`).match(/\?v=\d+/g) || []).map((x: string) => x.slice(3)));
    assert.deepEqual([...v], ["202612311430"], `${f} ?v= 통일`);
  }
});
