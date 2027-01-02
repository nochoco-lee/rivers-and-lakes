// tests/npc-female-live.test.ts — 2026-12-31 NPC v3 통합(남녀 어깨 관절 모델 · 여성 전용 원형 모델 · 여성 아치 눈썹) 검증
//
//  1) 모델 자산: npc_base_skinned.gltf(남 v3 5,464 tris · 294.7KB) · npc_female_skinned.gltf(여 v3 5,108 tris · 284.2KB)
//     — 24본 뼈 이름·9재질 슬롯·boot 무광 동일, 여성 머리 토글 노드 hair_bun/hair_loose + 메시 없는 빈 노드 hair_nun(민머리), topknot 없음
//  2) 라우팅(npc-v2-router.js): gender "f" → 여성 모델 · 여성 topknot → bun 폴백 · 민머리 → null · 여성 모델 없으면 남성 폴백
//     전 29거점 1,946명 DNA 와 모델 노드 호환(hairSlotFor 결과가 실제 gltf 토글 노드에 실재)
//  3) npc-v2.js 배선: 남·여 템플릿 1회 로드 · attachBase 성별 라우팅 · 늦은 프로필 성별 변경 시 모델 재조립 · 3축 체격·Head 역보정 2곳 유지
//  4) DNA: 여성 528명 browArch 1·눈썹 완화(−0.12..0 · 두께 0.55~0.81) · 남성 1,418명 browArch 0·종전 값과 비트 단위 동일(골든)
//     · buildX/buildZ/bulk 3축 보존 · 아미 비구니 17명 민머리 · 소림 노연 여성 쪽머리
//  5) hero-face paintFace: browArch 미지정 = 0 이 기존과 호출 순서까지 동일(옵트인) · browArch 1 만 아치 변경
//  6) data.js 크기(1,450,804 B = Batch A·B·C·D·E 동기화·P2 전용 6종 dedicated 활성화 후 · NPC_PROFILES_EMBEDDED 없음 · 아이템·의뢰 내장) · 캐시 버스터 단일 토큰 202612311740
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));
const bytesOf = (p: string) => statSync(new URL(p, import.meta.url)).size;

const { npcDna, dnaSummary, facePaintOptions } = await import(new URL("../src/game/npc-dna.js", import.meta.url).href);
const { modelForGender, hairSlotFor } = await import(new URL("../src/game/npc-v2-router.js", import.meta.url).href);
const { paintFace } = await import(new URL("../src/game/hero-face.js", import.meta.url).href);
const { NPC_PROFILE_VERSION, NPC_PROFILE_SPLIT_HUBS } = await import(new URL("../src/game/npc-profiles.js", import.meta.url).href);

const layouts = readJson("../data/hub-layouts.json").layouts as any[];
const maleGltf = readJson("../assets/models/npc_base_skinned.gltf");
const femaleGltf = readJson("../assets/models/npc_female_skinned.gltf");
const VERSION = "dev"; // 소스의 NPC_PROFILE_VERSION 기본값 — 배포(_site)에서만 커밋 SHA 로 치환된다

type Row = { hub: string; id: string; def: any; prof: any; dna: any };
const ALL: Row[] = [];
for (const l of layouts) {
  const profs = readJson(`../data/npc-profiles/${l.id}.json`).profiles as any[];
  const pm = new Map<string, any>(profs.map((p) => [p.id, p]));
  for (const d of l.npcs) {
    const prof = pm.get(d.id);
    const dna = npcDna({ profile: prof, id: d.id, role: d.role, job: d.job, roleTitle: d.name, zone: d.zone || null, hub: l.id });
    ALL.push({ hub: l.id, id: d.id, def: d, prof, dna });
  }
}
const FEMALE = ALL.filter((r) => r.dna.gender === "f");
const MALE = ALL.filter((r) => r.dna.gender === "m");

function trisOf(g: any): number {
  return g.meshes.reduce((s: number, m: any) => s + m.primitives.reduce((t: number, p: any) => t + g.accessors[p.indices].count / 3, 0), 0);
}
function boneNames(g: any): string[] {
  return g.skins[0].joints.map((j: number) => g.nodes[j].name);
}

// ---------- 1. 모델 자산 ----------
test("모델 자산: 남 v3 5,464 tris · 294.7KB / 여 v3 5,108 tris · 284.2KB · 24본·9재질·boot 무광 동일", () => {
  assert.equal(trisOf(maleGltf), 5464, "남성 v3 삼각형 수");
  assert.equal(trisOf(femaleGltf), 5108, "여성 v3 삼각형 수");
  assert.equal(bytesOf("../assets/models/npc_base_skinned.gltf"), 301736, "npc_base_skinned.gltf 294.7KB");
  assert.equal(bytesOf("../assets/models/npc_female_skinned.gltf"), 291033, "npc_female_skinned.gltf 284.2KB");

  const mb = boneNames(maleGltf), fb = boneNames(femaleGltf);
  assert.equal(mb.length, 24, "남성 24본");
  assert.deepEqual(fb, mb, "여성 모델 뼈 이름·순서 = 남성과 동일(공용 24본 · shared_anims.gltf 호환)");
  assert.ok(mb.includes("mixamorig:Head") && fb.includes("mixamorig:Head"), "Head 본 실재(역보정 대상)");

  const MATS = ["robe", "inner", "robeDark", "trousers", "sash", "skin", "boot", "eye", "hair"];
  assert.deepEqual(maleGltf.materials.map((m: any) => m.name), MATS, "남성 9재질 슬롯 순서");
  assert.deepEqual(femaleGltf.materials.map((m: any) => m.name), MATS, "여성 9재질 슬롯 순서 = 남성과 동일");
  for (const [nm, g] of [["남성", maleGltf], ["여성", femaleGltf]] as Array<[string, any]>) {
    const boot = g.materials.find((m: any) => m.name === "boot");
    const p = boot.pbrMetallicRoughness;
    assert.deepEqual(p.baseColorFactor, [1, 1, 1, 1], `${nm} boot 흰색 × 정점색`);
    assert.equal(p.roughnessFactor, 0.92, `${nm} boot 무광 0.92`);
    assert.equal(p.metallicFactor, 0, `${nm} boot 금속 0`);
  }
});

test("머리 토글 노드: 남성 hair_topknot/loose/bun · 여성 hair_bun/loose + 빈 노드 hair_nun(민머리) · 여성에 topknot 없음", () => {
  const mn = maleGltf.nodes.map((n: any) => n.name);
  const fn = femaleGltf.nodes.map((n: any) => n.name);
  for (const n of ["hair_topknot", "hair_loose", "hair_bun"]) assert.ok(mn.includes(n), `남성 토글 노드 ${n}`);
  for (const n of ["hair_bun", "hair_loose", "hair_nun"]) assert.ok(fn.includes(n), `여성 토글 노드 ${n}`);
  assert.ok(!fn.includes("hair_topknot"), "여성 모델에 topknot 메시 없음 → 라우터가 bun 폴백");
  const nun = femaleGltf.nodes.find((n: any) => n.name === "hair_nun");
  assert.equal(nun.mesh, undefined, "hair_nun 은 메시 없는 빈 노드 — 민머리는 머리 메시를 모두 숨기고 두상만 보인다");
  const meshNodeNames = femaleGltf.nodes.filter((n: any) => n.mesh != null).map((n: any) => n.name).sort();
  assert.deepEqual(meshNodeNames, ["body", "hair_bun", "hair_loose"], "여성 스킨 메시 = body + 머리 2종");
});

// ---------- 2. 라우팅 ----------
test("라우터: gender 'f' → 여성 모델 · 여성 topknot → bun · 민머리 → null · 여성 모델 로드 실패 시 남성 폴백", () => {
  const M = { name: "male" }, F = { name: "female" };
  const tpl = { male: M, female: F, clips: {} };
  assert.deepEqual(modelForGender(tpl, "f"), { model: F, kind: "female" }, "여성 → 여성 모델");
  assert.deepEqual(modelForGender(tpl, "m"), { model: M, kind: "male" }, "남성 → 남성 모델");
  assert.deepEqual(modelForGender({ male: M, female: null }, "f"), { model: M, kind: "male" }, "여성 모델 없음 → 남성 폴백");
  assert.equal(modelForGender(tpl, undefined).kind, "male", "성별 미상 → 남성 기본");
  // 머리 토글
  assert.equal(hairSlotFor({ hair: "bald" }, "female"), null, "여성 민머리 → 머리 메시 전부 숨김");
  assert.equal(hairSlotFor({ hair: "bald" }, "male"), null, "남성 민머리 → 머리 메시 전부 숨김");
  assert.equal(hairSlotFor({ hair: "bun" }, "female"), "hair_bun");
  assert.equal(hairSlotFor({ hair: "loose" }, "female"), "hair_loose");
  assert.equal(hairSlotFor({ hair: "topknot" }, "female"), "hair_bun", "여성에 topknot 없음 → bun 폴백");
  assert.equal(hairSlotFor({ hair: "topknot" }, "male"), "hair_topknot");
  assert.equal(hairSlotFor({ hair: "loose" }, "male"), "hair_loose");
  assert.equal(hairSlotFor({ hair: "bun" }, "male"), "hair_bun");
});

test("29거점 1,946명 DNA ↔ 모델 노드 호환: 모든 NPC 의 hairSlotFor 결과가 실제 gltf 토글 노드에 실재", () => {
  assert.equal(ALL.length, 1946, "전 29거점 NPC 1,946명");
  const tpl = { male: maleGltf, female: femaleGltf };
  const meshNodes: Record<string, Set<string>> = {
    male: new Set(maleGltf.nodes.filter((n: any) => n.mesh != null).map((n: any) => n.name)),
    female: new Set(femaleGltf.nodes.filter((n: any) => n.mesh != null).map((n: any) => n.name)),
  };
  let femaleModel = 0, maleModel = 0, bald = 0;
  for (const r of ALL) {
    const pick = modelForGender(tpl, r.dna.gender);
    assert.equal(pick.kind, r.dna.gender === "f" ? "female" : "male", `${r.id} 모델 라우팅`);
    if (pick.kind === "female") femaleModel++; else maleModel++;
    const slot = hairSlotFor(r.dna, pick.kind);
    if (slot === null) { bald++; assert.equal(r.dna.hair, "bald", `${r.id} 민머리만 null`); continue; }
    assert.ok(meshNodes[pick.kind].has(slot), `${r.id}(${r.dna.gender}/${r.dna.hair}) → ${pick.kind} 모델에 ${slot} 메시 실재`);
  }
  assert.equal(femaleModel, 528, "여성 모델 528명");
  assert.equal(maleModel, 1418, "남성 모델 1,418명");
  assert.equal(femaleModel + maleModel, 1946);
  assert.equal(bald, 103, "민머리 103명 = 소림 승려 74 + 아미 비구니 17 + 도시 사찰 승려 12");
});

// ---------- 3. npc-v2.js 배선 ----------
test("npc-v2.js: 남·여 템플릿 1회 로드 · attachBase 성별 라우팅 · 늦은 프로필 성별 변경 시 모델 재조립 · 3축/Head 역보정 유지", () => {
  const v2 = read("../src/game/npc-v2.js");
  assert.match(v2, /export const NPC_BASE_URL = new URL\("\.\.\/\.\.\/assets\/models\/npc_base_skinned\.gltf"/);
  assert.match(v2, /export const NPC_FEMALE_URL = new URL\("\.\.\/\.\.\/assets\/models\/npc_female_skinned\.gltf"/);
  assert.match(v2, /import \{ modelForGender, hairSlotFor \} from "\.\/npc-v2-router\.js"/);
  // 한 번만 로드 — 남·여 둘 다 Promise.all, 여성 실패는 남성 폴백
  const loadBlock = v2.slice(v2.indexOf("function loadTemplate()"), v2.indexOf("function instantiateModel("));
  assert.ok(loadBlock.includes("loadSkinnedModel(NPC_BASE_URL)"), "남성 템플릿 로드");
  assert.ok(loadBlock.includes("loadSkinnedModel(NPC_FEMALE_URL)"), "여성 템플릿 로드");
  assert.equal((loadBlock.match(/loadSkinnedModel\(/g) || []).length, 2, "원형 모델은 남·여 2개만(29거점 공용)");
  assert.ok(loadBlock.includes("_tpl = { male, female: female || null, clips }"), "두 템플릿 캐시");
  assert.ok(/loadSkinnedModel\(NPC_FEMALE_URL\)\.catch\(/.test(loadBlock), "여성 모델 실패 → 남성 폴백");
  // attachBase: 성별 라우팅 + 머리 토글 + 3축/Head 역보정
  const attach = v2.slice(v2.indexOf("function attachBase(tpl)"), v2.indexOf("person.heroReady = (async () => {"));
  assert.ok(attach.includes("const pick = modelForGender(tpl, dna.gender);"), "성별 → 모델 선택");
  assert.ok(attach.includes("const model = instantiateModel(pick.model);"), "선택한 모델 인스턴스화");
  assert.ok(attach.includes("v2.modelKind = pick.kind;"), "실제 모델 종류 기록");
  assert.ok(attach.includes("const hairNode = hairSlotFor(dna, pick.kind);"), "성별별 머리 토글");
  assert.ok(attach.includes("mesh.visible = mesh.userData.slot === hairNode;"), "머리 메시 토글(민머리 전부 숨김)");
  assert.ok(attach.includes("v2.headScale = applyBuild3Axis(g, rig, dna);"), "3축 체격 + Head 역보정");
  // refresh: 성별이 뒤늦게 바뀌면 같은 자리에서 리그 재조립
  const refresh = v2.slice(v2.indexOf("person.refreshNpcV2Profile = (profile, def = {}) =>"));
  assert.ok(refresh.includes("if (!v2.ready) return true;"), "모델 로드 전 프로필 도착 — heroReady 가 새 DNA 로 조립");
  assert.ok(refresh.includes("if (wantKind !== v2.modelKind) {"), "성별 변경 감지");
  assert.ok(refresh.includes("attachBase(_tpl);"), "모델 재조립");
  assert.ok(refresh.includes("rig.playClip(\"idle\", { fade: 0, loop: true });"), "재조립 뒤 idle 재생");
  assert.equal((v2.match(/v2\.headScale = applyBuild3Axis\(g, rig, dna\);/g) || []).length, 2, "생성(attachBase) · 갱신(refresh) 양쪽 Head 역보정");
  assert.ok(!/g\.scale\.set\(dna\.height \* dna\.build,/.test(v2), "옛 2축 스케일 잔존 0");
  assert.ok(v2.includes("g.scale.set(dna.height * dna.buildX, dna.height, dna.height * dna.buildZ);"), "초기 3축 스케일 유지");
  // 검수 요약에 성별·모델 노출
  assert.ok(v2.includes("gender: d.gender, model: v2.modelKind || \"male\", browArch: d.browArch || 0"), "__testNpcPool 요약에 성별·모델·browArch");
  assert.ok(v2.includes("males, females"), "__testNpcPool 상단 집계에 남·여 수");
  // 소스에는 하드코딩 ?v= 토큰을 두지 않는다 — 배포(_site)에서만 tools/inject-cache-bust.mjs 가 커밋 SHA 로 주입
  assert.ok(!/\?v=\d/.test(v2), "npc-v2.js 하드코딩 ?v= 0");
  // NPC_V2_HUBS 29 유지
  assert.equal((v2.match(/export const NPC_V2_HUBS = new Set\(\[([^\]]*)\]\)/)![1].split(",").filter((x) => x.trim()).length), 29);
});

// ---------- 4. DNA ----------
test("DNA 여성 528명: browArch 1 · 눈썹 완화(−0.12..0 · 두께 0.55~0.81) · 남성 1,418명 browArch 0", () => {
  assert.equal(FEMALE.length, 528, "전 29거점 여성 NPC 528명");
  assert.equal(MALE.length, 1418, "남성 1,418명");
  for (const { id, dna } of FEMALE) {
    assert.equal(dna.browArch, 1, `${id} 여성 browArch 1`);
    assert.ok(dna.browAngle >= -0.12 && dna.browAngle <= 0, `${id} 여성 browAngle ${dna.browAngle} ∈ [-0.12, 0]`);
    assert.ok(dna.browThick >= 0.55 && dna.browThick <= 0.81, `${id} 여성 browThick ${dna.browThick} ∈ [0.55, 0.81]`);
    assert.ok(dna.browLen >= 0.86 && dna.browLen <= 1.02, `${id} 여성 browLen`);
    assert.equal(facePaintOptions(dna).browArch, 1, `${id} facePaintOptions browArch 전달`);
    assert.equal(dnaSummary(dna).browArch, 1, `${id} dnaSummary browArch`);
  }
  for (const { id, dna } of MALE) {
    assert.equal(dna.browArch, 0, `${id} 남성 browArch 0`);
    assert.ok(dna.browAngle >= -0.14 && dna.browAngle <= 0.3, `${id} 남성 browAngle 종전 범위`);
    assert.equal(facePaintOptions(dna).browArch, 0, `${id} 남성 facePaintOptions browArch 0`);
  }
  // 성별별 눈썹 평균: 여성은 남성보다 완만(기울기↓)·가늘다
  const avg = (a: Row[], k: string) => a.reduce((s, r) => s + r.dna[k], 0) / a.length;
  assert.ok(avg(FEMALE, "browAngle") < avg(MALE, "browAngle") - 0.05, "여성 눈썹 기울기 평균이 남성보다 뚜렷이 완만");
  assert.ok(avg(FEMALE, "browThick") < avg(MALE, "browThick") - 0.15, "여성 눈썹 두께 평균이 남성보다 섬세");
});

test("DNA 남성 불변 골든: browArch 병합이 남성 외형·R() 소비 순서를 건드리지 않았다(전 1,418명 비트 동일)", () => {
  const GOLDEN: Record<string, any> = {
    shaolin_innkeeper: { browAngle: -0.058, browThick: 0.975, browGap: -0.00077, browLen: 0.96, eyeScale: 0.971, eyeAngle: -0.066, mouthWidth: 0.956, mouthThick: 0.893, height: 0.97, buildX: 1.145, buildZ: 1.144, bulk: "heavy", hair: "topknot", hairColor: 6971992, skin: "#c68a62", paletteKey: "l4", faceSeed: 7672 },
    shaolin_guard2: { browAngle: 0.076, browThick: 1.145, browGap: 0.00052, browLen: 1.015, eyeScale: 0.96, eyeAngle: -0.093, mouthWidth: 0.965, mouthThick: 0.989, height: 0.967, buildX: 0.987, buildZ: 1.036, bulk: "std", hair: "bald", hairColor: 1840658, skin: "#b77a58", paletteKey: "m5", faceSeed: 692 },
    ly_officer: { browAngle: 0.116, browThick: 0.955, browGap: -0.0015, browLen: 1.089, eyeScale: 1.131, eyeAngle: -0.057, mouthWidth: 0.937, mouthThick: 0.924, height: 0.996, buildX: 1.087, buildZ: 1.103, bulk: "heavy", hair: "topknot", hairColor: 3880496, skin: "#d09a77", paletteKey: "gv0", faceSeed: 6750 },
  };
  for (const [id, g] of Object.entries(GOLDEN)) {
    const d = ALL.find((r) => r.id === id)!.dna;
    for (const [k, v] of Object.entries(g)) assert.equal(d[k], v, `${id}.${k} 남성 값 불변`);
  }
});

test("3축 체격 보존: 전 1,946명 buildX 0.88~1.18 · buildZ 0.88~1.20 · bulk · build=(buildX+buildZ)/2", () => {
  const bulks = new Set<string>();
  for (const { id, dna } of ALL) {
    assert.ok(dna.buildX >= 0.88 && dna.buildX <= 1.18, `${id} buildX ${dna.buildX}`);
    assert.ok(dna.buildZ >= 0.88 && dna.buildZ <= 1.2, `${id} buildZ ${dna.buildZ}`);
    assert.ok(["heavy", "slim", "std"].includes(dna.bulk), `${id} bulk ${dna.bulk}`);
    assert.ok(Math.abs(dna.build - (dna.buildX + dna.buildZ) / 2) < 0.002, `${id} build = (buildX+buildZ)/2`);
    bulks.add(dna.bulk);
  }
  assert.equal(bulks.size, 3, "heavy·slim·std 모두 존재");
  const dnaSrc = read("../src/game/npc-dna.js");
  assert.ok(dnaSrc.includes("export function buildBulkFor(input = {}, rnd = () => 0.5)"), "buildBulkFor 유지");
  assert.ok(dnaSrc.includes("build: buildAvg, buildX, buildZ, bulk,"), "반환에 3축 유지");
  // 45/60/70세 머리색 경계 유지(고정 함수 그대로)
  assert.ok(dnaSrc.includes("if (age < 45) {") && dnaSrc.includes("} else if (age < 60) {") && dnaSrc.includes("} else if (age < 70) {"), "머리색 나이 경계 45/60/70 유지");
  assert.ok(dnaSrc.includes("if (age < 45) return [0x1a1410") && dnaSrc.includes("if (age < 60) return [0x3b3630") && dnaSrc.includes("if (age < 70) return [0x8a857c"), "hairColorFor 45/60/70 경계 유지");
});

test("아미파 비구니 17명 민머리(여성 모델 + 머리 숨김) · 아미 속가 여제자 쪽머리 · 소림 노연 여성 쪽머리", () => {
  const emei = ALL.filter((r) => r.hub === "emei");
  const nuns = emei.filter((r) => r.dna.monk);
  assert.equal(nuns.length, 17, "아미 비구니 17명(전원 monk)");
  for (const { id, dna } of nuns) {
    assert.equal(dna.gender, "f", `${id} 비구니는 여성`);
    assert.equal(dna.hair, "bald", `${id} 비구니 민머리`);
    assert.equal(dna.browArch, 1, `${id} 비구니도 여성 아치 눈썹`);
    assert.equal(hairSlotFor(dna, "female"), null, `${id} 여성 모델 머리 메시 전부 숨김`);
  }
  for (const id of ["emei_sect_master", "emei_nun_elder", "emei_guard1", "emei_elder"]) {
    const r = nuns.find((x) => x.id === id);
    assert.ok(r, `${id} 비구니 목록에 실재`);
    assert.ok(["연덕", "공명", "령허", "각심"].includes(r!.dna.name), `${id} 법명 ${r!.dna.name}`);
  }
  const layF = emei.filter((r) => r.dna.gender === "f" && !r.dna.monk);
  assert.equal(layF.length, 35, "아미 속가 여성 35명");
  for (const { id, dna } of layF) {
    assert.ok(dna.hair === "bun" || dna.hair === "loose", `${id} 속가 여성 쪽머리/묶은머리`);
    assert.ok(["hair_bun", "hair_loose"].includes(hairSlotFor(dna, "female")!), `${id} 여성 머리 토글`);
  }
  const noyeon = ALL.find((r) => r.id === "shaolin_pilgrim2")!;
  assert.equal(noyeon.dna.name, "노연", "소림 산문 순례객 노연");
  assert.equal(noyeon.dna.gender, "f", "노연 여성");
  assert.equal(noyeon.dna.hair, "bun", "노연 쪽머리");
  assert.equal(noyeon.dna.browArch, 1, "노연 여성 아치 눈썹");
  assert.equal(hairSlotFor(noyeon.dna, "female"), "hair_bun");
});

// ---------- 5. hero-face browArch 옵트인 ----------
function recordFace(opts: any, W = 256, H = 256): string[] {
  const ops: string[] = [];
  const clean = (a: any) => (a && typeof a === "object" ? (a._grad ? `grad:${a._grad}` : JSON.stringify(a)) : String(a));
  const ctx: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === "canvas") return { width: W, height: H };
      if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (typeof prop === "string" && prop.startsWith("create")) return (..._a: any[]) => ({ _grad: prop, addColorStop() {} });
      return (...args: any[]) => { ops.push(`${String(prop)}(${args.map(clean).join(",")})`); return undefined; };
    },
    set(_t, prop, value) { ops.push(`${String(prop)}=${clean(value)}`); return true; },
  });
  paintFace(ctx, W, H, opts);
  return ops;
}

test("hero-face paintFace: browArch 미지정 = 0 기존과 호출 단위로 동일(옵트인) · browArch 1 만 아치 곡선", () => {
  const base = facePaintOptions(FEMALE[0].dna);
  const noKey = { ...base }; delete noKey.browArch;
  const zero = { ...base, browArch: 0 };
  const one = { ...base, browArch: 1 };
  const a = recordFace(noKey), b = recordFace(zero), c = recordFace(one);
  assert.ok(a.length > 50, "paintFace 호출 기록");
  assert.deepEqual(a, b, "browArch 생략 = browArch 0 (비트 단위 동일한 페인트 순서)");
  // 남성 얼굴은 browArch 필드가 있어도 0 이라 종전과 동일
  const male = facePaintOptions(MALE[0].dna);
  const maleNo = { ...male }; delete maleNo.browArch;
  assert.deepEqual(recordFace(male), recordFace(maleNo), "남성 browArch 0 = 생략과 동일");
  // browArch 1 은 실제로 눈썹(spot/stroke) 구간이 달라진다
  const spotIdx = a.findIndex((s) => s.startsWith("arc("));
  let firstDiff = -1;
  for (let i = 0; i < Math.max(a.length, c.length); i++) if (a[i] !== c[i]) { firstDiff = i; break; }
  assert.ok(firstDiff >= 0 && firstDiff >= spotIdx, `browArch 1 은 눈썹 구간에서만 달라진다(diff@${firstDiff}, 눈썹 시작@${spotIdx})`);
  // DNA 옵션 기본값: browArch 를 켜지 않은 장문인·주인공(옵션 생략)은 무변경 — browArch 기본 0
  assert.equal((one.browArch ?? 0), 1);
  assert.ok(one.browArch > 0 && (noKey.browArch ?? 0) === 0);
  // 1024px 장문인 경로도 같은 옵트인 규칙
  const d1024 = recordFace({ ...noKey, seed: 7 }, 1024, 1024);
  assert.deepEqual(recordFace({ ...zero, seed: 7 }, 1024, 1024), d1024, "1024px browArch 0 = 생략");
});

// ---------- 6. data.js 무변경 · 캐시 버스터 ----------
test("data.js 크기(1,450,804 B · NPC_PROFILES_EMBEDDED 0 · 아이템·의뢰·Batch A·B·C·D·E 내장) · 프로필 29파일 · 캐시 버스터 하드코딩 0(배포 시 주입)", () => {
  // 2027-01-02 Batch A(월드맵 7거점·문파 7·무공 21·비급 21) 동기화로 1,448,274B → 1,486,593B
  // 2027-01-02 아이템 이름 끝 단위어 제거(129건) 후 1,486,593B → 1,485,282B (−1,311B)
  // 2027-01-02 퀘스트 풀 정리(빈 talk_target 115 + 밋밋한 5 + collect_hub 잡일 10 삭제, 260→130종) 후 1,485,282B → 1,394,798B (−90,484B)
  // 2027-01-02 Batch B·C(월드맵 15거점·관도 96·문파 33·무공 133·비급 21) 동기화로 1,394,798B → 1,436,039B (+41,241B)
  // 2027-01-02 Batch D(월드맵 2거점·관도 4·문파 2·무공 6·비급 6) 동기화로 1,436,039B → 1,445,871B (+9,832B)
  // 2027-01-02 Batch E(월드맵 1거점·관도 2·문파 1·무공 3·비급 3) 동기화로 1,445,871B → 1,450,810B (+4,939B)
  // 2027-01-02 AI Studio P2 전용 6종 dedicated: false → true 동기화로 1,450,810B → 1,450,804B (−6B)
  assert.equal(bytesOf("../src/game/data.js"), 1450804, "data.js 1,450,804 B — 프로필 내장 부활 0 (아이템·의뢰·Batch A·B·C·D·E 내장 동기화 후)");
  assert.ok(!read("../src/game/data.js").includes("NPC_PROFILES_EMBEDDED"), "NPC_PROFILES_EMBEDDED 없음");
  assert.equal(NPC_PROFILE_SPLIT_HUBS.length, 29, "프로필 분리 29거점");
  for (const h of NPC_PROFILE_SPLIT_HUBS) assert.equal(readJson(`../data/npc-profiles/${h}.json`).hubId, h, `${h}.json`);
  assert.equal(NPC_PROFILE_VERSION, VERSION, "프로필 버전 기본값(배포 시 커밋 SHA 로 치환)");
  const html = read("../index.html");
  assert.ok(!/\?v=\d/.test(html), "index.html 하드코딩 ?v= 0");
  const main = read("../src/game/main.js");
  assert.ok(!/\?v=\d/.test(main), "main.js 하드코딩 ?v= 0");
  for (const f of ["npc-v2.js", "npc-v2-router.js", "npc-dna.js", "hero-face.js", "npc-face-pool.js", "npc-profiles.js"]) {
    assert.ok(!/\?v=\d/.test(read(`../src/game/${f}`)), `${f} 하드코딩 ?v= 0`);
  }
});
