// 무공 133종 애니메이션 매핑 · 레졸버 우선순위 · 클립 팩(anims_palm.gltf) 검증
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANIM_PACK_FILES, FALLBACK_ART_CLIP, resolveArtAnim, animPackUrl } from "../src/game/martial-anim.js";
import { normalizeClipTiming } from "../src/game/hit-dispatch.js";

const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));

test("data/martial-arts.json: 142/142 전수 anim 매핑 누락 0 · 유효한 팩/패밀리", () => {
  const data = readJson("../data/martial-arts.json");
  // 2027-01-02 Batch A 7세력 무공 21종 추가 (91 → 112) — 기존 41클립 패밀리만 재사용
  // 2027-01-02 Batch B 7세력 무공 21종 추가 (112 → 133) — 역시 기존 41클립 패밀리만 재사용(새 클립 0)
  // 2027-01-02 Batch D 2세력 무공 6종 추가 (133 → 139) · Batch E 혈교 3종 추가 (139 → 142) — 기존 41클립 패밀리만 재사용(새 클립 0)
  assert.equal(data.arts.length, 142, "무공 142종");
  // 'core' 는 rig.js CORE_CLIP_PACK(shared_anims.gltf) — basic_fist 가 기마쌍권(fist_horse_twin) 패밀리를 쓰는 공용 클립 팩
  const validPacks = new Set([...Object.keys(ANIM_PACK_FILES), "core"]);
  for (const art of data.arts) {
    assert.ok(art.anim, `${art.id}: anim 필드 누락`);
    assert.ok(validPacks.has(art.anim.pack), `${art.id}: 알 수 없는 pack ${art.anim.pack}`);
    assert.ok(typeof art.anim.family === "string" && art.anim.family.length > 0, `${art.id}: family 누락`);
    assert.ok(Number.isFinite(art.anim.timeScale) && art.anim.timeScale > 0, `${art.id}: timeScale 오류`);
  }
  // 무공 ID 중 #76 만천화우는 #71 당가 만천화우 전용 클립 공유 메타 보유
  const sharedRain = data.arts.find((a: any) => a.id === "dart_master_rain");
  assert.equal(sharedRain.anim.shareDedicatedFrom, "dangga_rain");
});

test("resolveArtAnim 우선순위: dedicated → family → fist_horse_twin 폴백", () => {
  const art = { id: "gaebang_dragon_palm", anim: { pack: "anims_palm", family: "palm_twin", dedicated: true, timeScale: 0.95 } };
  // 1) 전용 클립이 있으면 dedicated 우선
  const r1 = resolveArtAnim(art, { hasClip: (n) => n === "gaebang_dragon_palm" || n === "palm_twin" });
  assert.equal(r1.clip, "gaebang_dragon_palm");
  assert.equal(r1.source, "dedicated");
  // 2) 전용 클립 미로드면 family
  const r2 = resolveArtAnim(art, { hasClip: (n) => n === "palm_twin" });
  assert.equal(r2.clip, "palm_twin");
  assert.equal(r2.source, "family");
  // 3) 둘 다 미로드면 fist_horse_twin 안전 폴백
  const r3 = resolveArtAnim(art, { hasClip: () => false });
  assert.equal(r3.clip, FALLBACK_ART_CLIP);
  assert.equal(r3.source, "fallback");
  // 4) URL 에 ?v= 하드코딩 없음
  for (const pack of Object.keys(ANIM_PACK_FILES)) {
    assert.ok(!animPackUrl(pack)!.includes("?v="), `${pack} URL 에 ?v= 하드코딩 금지`);
  }
});

test("anims_palm.gltf: 6종(palm_strike · palm_twin · palm_claw · kick_snap · gaebang_dragon_palm · shaolin_vajra_palm) 메타데이터 · 24본 · scale 트랙 0 · 유한 float", () => {
  const g = readJson("../assets/models/anims_palm.gltf");
  const boneNames = g.nodes.filter((n: any) => n.name.startsWith("mixamorig:")).map((n: any) => n.name);
  assert.equal(boneNames.length, 24, "공용 24본");
  const names = g.animations.map((a: any) => a.name);
  const scaleTracks = g.animations.flatMap((a: any) => a.channels).filter((c: any) => c.target.path === "scale");
  assert.equal(scaleTracks.length, 0, "scale 트랙 0개");
  for (const b of g.buffers) {
    const buf = Buffer.from(b.uri.split(",")[1], "base64");
    const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    for (let i = 0; i < f.length; i++) assert.ok(Number.isFinite(f[i]), `비유한 float @${i}`);
  }
  const expected: Array<[string, string, number, number]> = [
    ["palm_strike", "family", 2.4, 5],
    ["palm_twin", "family", 2.5, 5],
    ["palm_claw", "family", 2.2, 5],
    ["kick_snap", "family", 2.3, 5],
    ["gaebang_dragon_palm", "dedicated", 3.6, 7],
    ["shaolin_vajra_palm", "dedicated", 3.7, 6],
  ];
  for (const [clipName, role, duration, hitCount] of expected) {
    assert.ok(names.includes(clipName), `클립 누락: ${clipName} (목록: ${names.join(",")})`);
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `extras.clipDefs.${clipName} 존재`);
    assert.equal(meta.role, role, `${clipName}.role`);
    assert.equal(meta.weapon, "unarmed", `${clipName}.weapon`);
    assert.equal(meta.duration, duration, `${clipName}.duration`);
    assert.equal(meta.loop, false, `${clipName}.loop`);
    assert.equal(meta.dodgeCancel, true, `${clipName}.dodgeCancel`);
    assert.equal(meta.superArmor, true, `${clipName}.superArmor`);
    assert.ok(meta.cancelAfter > 0 && meta.cancelAfter <= meta.duration, `${clipName}.cancelAfter`);
    assert.equal(meta.hits.length, hitCount, `${clipName} 연타 수`);
    let prevT = 0, sum = 0;
    for (const h of meta.hits) {
      assert.ok(h.t > prevT && h.t < meta.duration, `${clipName} hit.t 오름차순 (${h.t})`);
      prevT = h.t;
      sum += h.dmgRatio;
    }
    assert.ok(Math.abs(sum - 1.0) < 1e-6, `${clipName} sum(dmgRatio)=${sum}`);
  }
});

test("규칙: 발도 중 무기 강제 수납 금지 · cancelActionClip · attackSpeedFactor 연동", () => {
  const hp = readFileSync(new URL("../src/game/hero-player.js", import.meta.url), "utf8");
  assert.ok(!hp.includes("weaponStowedForClip"), "강제 수납 제거");
  assert.match(hp, /function cancelActionClip\(/);
  const actions = readFileSync(new URL("../src/game/actions.js", import.meta.url), "utf8");
  assert.match(actions, /cancelActionClip\?\.\(\)/);
  assert.match(actions, /attackSpeedFactor/);
});

test("anims_transition.gltf: 발도/납도 전환 클립 4종(draw_hip · stow_hip · draw_back · stow_back) swapAt · hits 없음 · 0.2~0.3s · scale 트랙 0", () => {
  const g = readJson("../assets/models/anims_transition.gltf");
  const boneNames = g.nodes.filter((n: any) => n.name.startsWith("mixamorig:")).map((n: any) => n.name);
  assert.equal(boneNames.length, 24, "공용 24본");
  const names = g.animations.map((a: any) => a.name);
  const scaleTracks = g.animations.flatMap((a: any) => a.channels).filter((c: any) => c.target.path === "scale");
  assert.equal(scaleTracks.length, 0, "scale 트랙 0개");
  for (const b of g.buffers) {
    const buf = Buffer.from(b.uri.split(",")[1], "base64");
    const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    for (let i = 0; i < f.length; i++) assert.ok(Number.isFinite(f[i]), `비유한 float @${i}`);
  }
  const expected: Array<[string, string, string]> = [
    ["draw_hip", "sword", "hip"],
    ["stow_hip", "sword", "hip"],
    ["draw_back", "staff", "back"],
    ["stow_back", "staff", "back"],
  ];
  for (const [clipName, weapon, slot] of expected) {
    assert.ok(names.includes(clipName), `클립 누락: ${clipName}`);
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `extras.clipDefs.${clipName} 존재`);
    assert.equal(meta.role, "transition", `${clipName}.role`);
    assert.equal(meta.weapon, weapon, `${clipName}.weapon`);
    assert.equal(meta.slot, slot, `${clipName}.slot`);
    assert.equal(meta.loop, false, `${clipName}.loop`);
    assert.ok(meta.duration >= 0.2 && meta.duration <= 0.3, `${clipName}.duration=${meta.duration}`);
    assert.ok(meta.swapAt > 0 && meta.swapAt < meta.duration, `${clipName}.swapAt=${meta.swapAt}`);
    assert.equal(meta.hits, undefined, `${clipName}.hits 없어야 함`);
  }
});

test("anims_sword.gltf: 7종(sword_quick · sword_heavy · sword_spin · dao_cleave · huashan_plum_bloom · wudang_taiji_sword · emei_golden_sword) 메타데이터 · 24본 · scale 트랙 0 · 유한 float", () => {
  const g = readJson("../assets/models/anims_sword.gltf");
  const boneNames = g.nodes.filter((n: any) => n.name.startsWith("mixamorig:")).map((n: any) => n.name);
  assert.equal(boneNames.length, 24, "공용 24본");
  const names = g.animations.map((a: any) => a.name);
  const scaleTracks = g.animations.flatMap((a: any) => a.channels).filter((c: any) => c.target.path === "scale");
  assert.equal(scaleTracks.length, 0, "scale 트랙 0개");
  for (const b of g.buffers) {
    const buf = Buffer.from(b.uri.split(",")[1], "base64");
    const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    for (let i = 0; i < f.length; i++) assert.ok(Number.isFinite(f[i]), `비유한 float @${i}`);
  }
  const expected: Array<[string, string, string, number, number]> = [
    ["sword_quick", "family", "sword", 1.8, 3.0],
    ["sword_heavy", "family", "sword", 1.8, 3.0],
    ["sword_spin", "family", "sword", 1.8, 3.0],
    ["dao_cleave", "family", "dao", 1.8, 3.0],
    ["huashan_plum_bloom", "dedicated", "sword", 2.8, 4.5],
    ["wudang_taiji_sword", "dedicated", "sword", 2.8, 4.5],
    ["emei_golden_sword", "dedicated", "sword", 2.8, 4.5],
  ];
  for (const [clipName, role, weapon, minDur, maxDur] of expected) {
    assert.ok(names.includes(clipName), `클립 누락: ${clipName}`);
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `extras.clipDefs.${clipName} 존재`);
    assert.equal(meta.role, role, `${clipName}.role`);
    assert.equal(meta.weapon, weapon, `${clipName}.weapon`);
    assert.equal(meta.loop, false, `${clipName}.loop`);
    assert.ok(meta.duration >= minDur && meta.duration <= maxDur, `${clipName}.duration=${meta.duration}`);
    assert.ok(meta.cancelAfter > 0 && meta.cancelAfter <= meta.duration, `${clipName}.cancelAfter`);
    assert.equal(meta.dodgeCancel, true, `${clipName}.dodgeCancel`);
    assert.equal(meta.superArmor, true, `${clipName}.superArmor`);
    const [minH, maxH] = role === "dedicated" ? [6, 9] : [4, 6];
    assert.ok(meta.hits.length >= minH && meta.hits.length <= maxH, `${clipName}.hits=${meta.hits.length}`);
    let prev = 0, sum = 0;
    for (const h of meta.hits) {
      assert.ok(h.t > prev && h.t < meta.duration, `${clipName}.hit.t=${h.t}`);
      prev = h.t;
      sum += h.dmgRatio;
    }
    assert.ok(Math.abs(sum - 1) < 1e-6, `${clipName} dmgRatio sum=${sum}`);
  }
});

const NEW_PACK_EXPECTED: Array<[string, string, string, string, string, number, number]> = [
  // [pack, clip, role, weapon, 한글 설명, minDur, maxDur]
  ["anims_staff", "staff_sweep", "family", "staff", "봉법 횡타·쓸기", 1.8, 3.0],
  ["anims_staff", "staff_thrust", "family", "staff", "봉법 직선 찌르기", 1.8, 3.0],
  ["anims_staff", "gaebang_dog_staff", "dedicated", "staff", "타구봉법", 2.8, 4.5],
  ["anims_hidden", "hidden_throw", "family", "unarmed", "암기 투척", 1.8, 3.0],
  ["anims_hidden", "hidden_fan", "family", "unarmed", "부채 은기", 1.8, 3.0],
  ["anims_hidden", "dangga_rain", "dedicated", "unarmed", "당가 만천화우", 2.8, 4.5],
  ["anims_qigong", "qigong_channel", "family", "unarmed", "기공 운기", 1.8, 3.0],
  ["anims_qigong", "demon_burst", "family", "unarmed", "마공 폭발", 1.8, 3.0],
  ["anims_qigong", "cheonma_qigong", "dedicated", "unarmed", "천마신공", 2.8, 4.5],
  ["anims_lightness", "lightness_dash", "family", "unarmed", "경공 돌진", 1.8, 3.0],
  ["anims_lightness", "lightness_float", "family", "unarmed", "경공 부양", 1.8, 3.0],
];

for (const [pack, clipName, role, weapon, label, minDur, maxDur] of NEW_PACK_EXPECTED) {
  test(`${pack}.gltf: ${clipName}(${label}) role=${role} · weapon=${weapon} · 24본 · scale 트랙 0 · 유한 float`, () => {
    const g = readJson(`../assets/models/${pack}.gltf`);
    const boneNames = g.nodes.filter((n: any) => n.name.startsWith("mixamorig:")).map((n: any) => n.name);
    assert.equal(boneNames.length, 24, "공용 24본");
    const names = g.animations.map((a: any) => a.name);
    assert.ok(names.includes(clipName), `클립 누락: ${clipName} (목록: ${names.join(",")})`);
    const scaleTracks = g.animations.flatMap((a: any) => a.channels).filter((c: any) => c.target.path === "scale");
    assert.equal(scaleTracks.length, 0, "scale 트랙 0개");
    for (const b of g.buffers) {
      const buf = Buffer.from(b.uri.split(",")[1], "base64");
      const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
      for (let i = 0; i < f.length; i++) assert.ok(Number.isFinite(f[i]), `비유한 float @${i}`);
    }
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `extras.clipDefs.${clipName} 존재`);
    assert.equal(meta.role, role, `${clipName}.role`);
    assert.equal(meta.weapon, weapon, `${clipName}.weapon`);
    assert.equal(meta.loop, false, `${clipName}.loop`);
    assert.ok(meta.duration >= minDur && meta.duration <= maxDur, `${clipName}.duration=${meta.duration}`);
    assert.ok(meta.cancelAfter > 0 && meta.cancelAfter <= meta.duration, `${clipName}.cancelAfter`);
    assert.equal(meta.dodgeCancel, true, `${clipName}.dodgeCancel`);
    assert.equal(meta.superArmor, true, `${clipName}.superArmor`);
    const [minH, maxH] = role === "dedicated" ? [6, 9] : [4, 6];
    assert.ok(meta.hits.length >= minH && meta.hits.length <= maxH, `${clipName}.hits=${meta.hits.length}`);
    let prev = 0, sum = 0;
    for (const h of meta.hits) {
      assert.ok(h.t > prev && h.t < meta.duration, `${clipName}.hit.t=${h.t}`);
      prev = h.t;
      sum += h.dmgRatio;
    }
    assert.ok(Math.abs(sum - 1) < 1e-6, `${clipName} dmgRatio sum=${sum}`);
  });
}

test("7팩 · 41클립 전 팩 합계 = shared_anims 13 + transition 4 + palm 6 + sword 7 + staff 3 + hidden 3 + qigong 3 + lightness 2", () => {
  const counts: Record<string, number> = { shared_anims: readJson("../assets/models/shared_anims.gltf").animations.length };
  for (const pack of Object.keys(ANIM_PACK_FILES)) counts[pack] = readJson(`../assets/models/${ANIM_PACK_FILES[pack as keyof typeof ANIM_PACK_FILES]}`).animations.length;
  assert.deepEqual(counts, {
    shared_anims: 13, anims_transition: 4, anims_palm: 6, anims_sword: 7,
    anims_staff: 3, anims_hidden: 3, anims_qigong: 3, anims_lightness: 2,
  });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  assert.equal(total, 41, "총 41클립");
});

// ── 전용 절기 8종(+ 공유 1종) dedicated: true 활성화 검증 ─────────────────────
// [artId, pack, 기대 dedicated 클립, 기대 연타 수]
const DEDICATED_ACTIVE_EXPECTED: Array<[string, string, string, number]> = [
  ["dangga_rain", "anims_hidden", "dangga_rain", 8],
  ["emei_golden_sword", "anims_sword", "emei_golden_sword", 6],
  ["gaebang_dog_staff", "anims_staff", "gaebang_dog_staff", 7],
  ["gaebang_dragon_palm", "anims_palm", "gaebang_dragon_palm", 7],
  ["huashan_plum_bloom", "anims_sword", "huashan_plum_bloom", 8],
  ["cheonma_qigong", "anims_qigong", "cheonma_qigong", 7],
  ["shaolin_vajra_palm", "anims_palm", "shaolin_vajra_palm", 6],
  ["wudang_taiji_sword", "anims_sword", "wudang_taiji_sword", 7],
  // 공유 1종: 전용 클립 미보유 — dedicated: true + shareDedicatedFrom: dangga_rain
  ["dart_master_rain", "anims_hidden", "dangga_rain", 8],
];
// P2 미제작 6종 — dedicated: false 유지, family 클립으로 동작
const DEDICATED_PENDING_P2_EXPECTED: Array<[string, string]> = [
  ["diancang_flying_sword", "sword_quick"],
  ["kunlun_dragon_sword", "sword_spin"],
  ["nokrim_mountain_blade", "dao_cleave"],
  ["qingcheng_net_sword", "sword_spin"],
  ["bukhae_ice_palm", "palm_strike"],
  ["nanman_mango_art", "demon_burst"],
];

/** 실제 gltf 팩에 로드된 클립 이름 전체(공용 shared_anims 포함) — 팩 로드 상태의 hasClip 대역. */
function loadedClipSet(): Set<string> {
  const names = new Set<string>();
  for (const f of ["shared_anims.gltf", ...Object.values(ANIM_PACK_FILES)]) {
    for (const a of readJson(`../assets/models/${f}`).animations) names.add(a.name);
  }
  return names;
}

test("data/martial-arts.json: 전용 8종 + 공유 1종 = dedicated: true 9종 · P2 6종은 false 유지", () => {
  const data = readJson("../data/martial-arts.json");
  const byId = new Map<string, any>(data.arts.map((a: any) => [a.id, a]));
  for (const [id, pack] of DEDICATED_ACTIVE_EXPECTED) {
    const art = byId.get(id);
    assert.ok(art, `${id} 존재`);
    assert.equal(art.anim.pack, pack, `${id}.anim.pack`);
    assert.equal(art.anim.dedicated, true, `${id}.anim.dedicated === true`);
  }
  // 공유 1종은 dangga_rain 전용 클립을 가리킨다
  assert.equal(byId.get("dart_master_rain").anim.shareDedicatedFrom, "dangga_rain");
  for (const [id, family] of DEDICATED_PENDING_P2_EXPECTED) {
    const art = byId.get(id);
    assert.ok(art, `${id} 존재`);
    assert.equal(art.anim.dedicated, false, `${id}.anim.dedicated === false (P2 미제작)`);
    assert.equal(art.anim.family, family, `${id}.anim.family`);
  }
  // dedicated: true 는 정확히 9종뿐
  const dedicatedIds = data.arts.filter((a: any) => a.anim.dedicated === true).map((a: any) => a.id).sort();
  assert.deepEqual(dedicatedIds, DEDICATED_ACTIVE_EXPECTED.map(([id]) => id).sort());
});

test("resolveArtAnim: 팩 로드 상태에서 전용 8종 + 공유 dart_master_rain → source 'dedicated' · 정확한 클립명", () => {
  const data = readJson("../data/martial-arts.json");
  const byId = new Map<string, any>(data.arts.map((a: any) => [a.id, a]));
  const clips = loadedClipSet();
  const hasClip = (n: string) => clips.has(n);
  for (const [id, pack, clipName] of DEDICATED_ACTIVE_EXPECTED) {
    const art = byId.get(id);
    const r = resolveArtAnim(art, { hasClip });
    assert.equal(r.source, "dedicated", `${id}: source`);
    assert.equal(r.clip, clipName, `${id}: clip`);
    assert.equal(r.pack, pack, `${id}: pack`);
    assert.equal(r.timeScale, art.anim.timeScale, `${id}: timeScale 유지`);
  }
  // 공유 1종: 자신의 id 가 아니라 dangga_rain 클립을 쓴다
  const shared = resolveArtAnim(byId.get("dart_master_rain"), { hasClip });
  assert.equal(shared.source, "dedicated");
  assert.equal(shared.clip, "dangga_rain");
  // 전용 클립이 아직 로드되지 않으면 family 로 안전하게 내려간다
  const noDedicated = resolveArtAnim(byId.get("dart_master_rain"), { hasClip: (n: string) => n === "hidden_fan" });
  assert.equal(noDedicated.source, "family");
  assert.equal(noDedicated.clip, "hidden_fan");
});

test("resolveArtAnim: P2 미제작 6종은 팩 로드 상태에서도 source 'family' 유지", () => {
  const data = readJson("../data/martial-arts.json");
  const byId = new Map<string, any>(data.arts.map((a: any) => [a.id, a]));
  const hasClip = (n: string) => loadedClipSet().has(n);
  for (const [id, family] of DEDICATED_PENDING_P2_EXPECTED) {
    const art = byId.get(id);
    const r = resolveArtAnim(art, { hasClip });
    assert.equal(r.source, "family", `${id}: source`);
    assert.equal(r.clip, family, `${id}: family clip`);
    // 자신의 id 와 같은 이름의 전용 클립은 팩에 없다
    assert.equal(r.clip === id, false, `${id}: 전용 클립 없음`);
  }
});

test("전용 9종 클립 메타: normalizeClipTiming hits 6~9연타 · dmgRatio 합 1.0 · dedicated 기간 2.8~4.5s", () => {
  const data = readJson("../data/martial-arts.json");
  const byId = new Map<string, any>(data.arts.map((a: any) => [a.id, a]));
  for (const [id, pack, clipName, hitCount] of DEDICATED_ACTIVE_EXPECTED) {
    const g = readJson(`../assets/models/${ANIM_PACK_FILES[pack as keyof typeof ANIM_PACK_FILES]}`);
    const meta = g.extras?.clipDefs?.[clipName];
    assert.ok(meta, `${clipName}.extras.clipDefs`);
    const timing = normalizeClipTiming(meta);
    assert.ok(timing, `${clipName}: normalizeClipTiming non-null`);
    assert.equal(timing!.hits.length, hitCount, `${clipName}: hits 수`);
    assert.ok(timing!.hits.length >= 6 && timing!.hits.length <= 9, `${clipName}: 6~9연타`);
    const sum = timing!.hits.reduce((s: number, h: any) => s + h.dmgRatio, 0);
    assert.ok(Math.abs(sum - 1.0) < 1e-6, `${clipName}: dmgRatio 합 ${sum}`);
    assert.ok(meta.duration >= 2.8 && meta.duration <= 4.5, `${clipName}: duration ${meta.duration}`);
    // data 의 timeScale 은 그대로 유지된다(활성화로 배속이 바뀌지 않음)
    assert.ok(Number.isFinite(byId.get(id).anim.timeScale) && byId.get(id).anim.timeScale > 0);
  }
});
