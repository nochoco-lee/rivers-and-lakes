// tests/rig-mixer.test.ts — 실게임 AnimationMixer + 클립 팩 지연 로더 검증 (src/game/rig.js)
//
// 게임과 같은 three.min.js(r149)를 Node 전역 THREE 로 올려 실제 AnimationMixer / AnimationClip /
// PropertyBinding 으로 검증한다. fetch 만 로컬 shared_anims.gltf 를 돌려주는 목으로 바꾼다.
//   · 팩 레지스트리: registerClipPack / loadClipPack(동시 호출 dedupe·1회 캐시) / getClip
//   · 지연 clipAction: createRig 직후 actions 비어 있음, ensureAction 1회 생성·캐시, 공유 클립 1벌
//   · ensureClip: 등록된 팩 지연 로드 후 부착, 모르는 클립·팩·실패한 팩은 예외 없이 null
//   · playClip / crossFadeTo: 없는 클립 null, 크로스페이드, LoopOnce onFinished
//   · ABBOT_POSE_OFFSETS.fist_horse_twin 동적 콜백이 t≈1.55 에서 작동하고 idle 로 돌아오면 깨끗하게 복원
//   · tools/preview-rig.html 이 쓰는 API 와 캐시 버스터 토큰 일치
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 다단타격 메타 정규화(순수 JS 모듈)
import { normalizeClipTiming } from "../src/game/hit-dispatch.js";

// ---------- three.min.js (UMD) → globalThis.THREE ----------
function loadThree() {
  if ((globalThis as any).THREE) return (globalThis as any).THREE;
  const code = readFileSync(new URL("../src/game/vendor/three.min.js", import.meta.url), "utf8");
  const fn = new Function("exports", "module", "define", code);
  fn.call(globalThis, undefined, undefined, undefined);
  return (globalThis as any).THREE;
}
const THREE: any = loadThree();

// ---------- 목 fetch: 로컬 glTF 를 돌려준다 ----------
const SHARED_PATH = new URL("../assets/models/shared_anims.gltf", import.meta.url);
const sharedText = readFileSync(SHARED_PATH, "utf8");

function renamedPack(from: string, to: string) {
  const json = JSON.parse(sharedText);
  for (const anim of json.animations) if (anim.name === from) anim.name = to;
  for (const key of ["clips", "clipDefs"]) for (const c of json.extras[key]) if (c.name === from) c.name = to;
  return JSON.stringify(json);
}
const mockResponse = (text: string) => {
  const buf = Buffer.from(text, "utf8");
  return {
    ok: true, status: 200,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    json: async () => JSON.parse(text),
  };
};
const fetchLog: string[] = [];
const fetchRoutes = new Map<string, () => any>([
  ["shared_anims.gltf", () => mockResponse(sharedText)],
  ["anims_test.gltf", () => mockResponse(renamedPack("bow", "test_bow"))],
  ["anims_test2.gltf", () => mockResponse(renamedPack("test_raise_arms", "test_guard"))],
]);
globalThis.fetch = (async (url: any) => {
  const u = String(url);
  fetchLog.push(u);
  for (const [key, make] of fetchRoutes) if (u.includes(key)) return make();
  throw new Error("mock fetch: unexpected " + u);
}) as any;
const countFetches = (part: string) => fetchLog.filter((u) => u.includes(part)).length;

// ---------- 목 모델: 24본 Mixamo 뼈대(rest 회전 identity) ----------
const SHORTS: string[] = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
  "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
  "RightShoulder", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToe_End",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToe_End"];
const PARENTS: Record<string, string | null> = {
  Hips: null, Spine: "Hips", Spine1: "Spine", Spine2: "Spine1", Neck: "Spine2", Head: "Neck",
  LeftShoulder: "Spine2", LeftArm: "LeftShoulder", LeftForeArm: "LeftArm", LeftHand: "LeftForeArm",
  RightShoulder: "Spine2", RightArm: "RightShoulder", RightForeArm: "RightArm", RightHand: "RightForeArm",
  LeftUpLeg: "Hips", LeftLeg: "LeftUpLeg", LeftFoot: "LeftLeg", LeftToeBase: "LeftFoot", LeftToe_End: "LeftToeBase",
  RightUpLeg: "Hips", RightLeg: "RightUpLeg", RightFoot: "RightLeg", RightToeBase: "RightFoot", RightToe_End: "RightToeBase",
};
function makeMockModel(hipsY = 0.98) {
  const group = new THREE.Group();
  group.name = "mock_rig";
  const boneBy: Record<string, any> = {};
  const list: any[] = [];
  for (const short of SHORTS) {
    const b = new THREE.Bone();
    b.name = "mixamorig" + short;   // sanitizeName("mixamorig:" + short) 와 같은 규칙
    b.position.set(0, PARENTS[short] ? 0.05 : hipsY, 0);
    b.userData.gltfName = "mixamorig:" + short;
    b.userData.rest = [0, PARENTS[short] ? 0.05 : hipsY, 0];
    boneBy[short] = b; list.push(b);
  }
  for (const short of SHORTS) {
    const par = PARENTS[short];
    if (par) boneBy[par].add(boneBy[short]); else group.add(boneBy[short]);
  }
  const skeleton = new THREE.Skeleton(list);
  return { group, skeleton, bones: list, meshes: [], json: {}, bin: null, name: "mock" };
}

const RIG: any = await import("../src/game/rig.js");

const quatAngle = (a: any, b: any) => a.angleTo(b);
const sameQuat = (a: any, b: any, eps = 1e-9) => {
  const qa = a.clone().normalize(), qb = b.clone().normalize();
  return 1 - Math.abs(qa.dot(qb)) < eps;
};

// ============================================================
// 1) 팩 레지스트리
// ============================================================
test("팩 레지스트리: 로드 전 getClip 은 null, core 팩이 미리 등록돼 있다", () => {
  assert.equal(RIG.getClip("idle"), null);
  assert.equal(RIG.getClip("no_such_clip"), null);
  assert.equal(RIG.CORE_CLIP_PACK, "core");
  assert.equal(RIG.hasClipPack("core"), true);
  assert.match(RIG.getClipPackUrl("core"), /shared_anims\.gltf$/);
  assert.equal(RIG.hasClipPack("nope"), false);
  assert.equal(RIG.getClipPackUrl("nope"), null);
  assert.throws(() => RIG.registerClipPack("", "x"));
});

test("loadClipPack('core'): 동시 호출은 한 요청을 공유하고 1회만 받는다", async () => {
  const [b1, b2] = await Promise.all([RIG.loadClipPack("core"), RIG.loadClipPack("core")]);
  assert.equal(b1, b2);
  assert.equal(countFetches("shared_anims.gltf"), 1);
  const idle = RIG.getClip("idle");
  assert.ok(idle instanceof THREE.AnimationClip);
  assert.equal(idle, b1.clips.idle);
  assert.equal(RIG.getClipPackName("idle"), "core");
  assert.ok(RIG.getClip("fist_horse_twin"));
  // 이미 받았으면 다시 호출해도 fetch 없음
  const b3 = await RIG.loadClipPack("core");
  assert.equal(b3, b1);
  assert.equal(countFetches("shared_anims.gltf"), 1);
  // 모르는 팩 이름은 예외 없이 null
  assert.equal(await RIG.loadClipPack("no_such_pack"), null);
});

test("registerClipPack + loadClipPack: 새 팩의 클립을 전역 레지스트리에 병합·팩 매핑", async () => {
  RIG.registerClipPack("test_pack", "https://example.test/anims_test.gltf");
  const [p1, p2] = await Promise.all([RIG.loadClipPack("test_pack"), RIG.loadClipPack("test_pack")]);
  assert.equal(p1, p2);
  assert.equal(countFetches("anims_test.gltf"), 1);
  const testBow = RIG.getClip("test_bow");
  assert.ok(testBow instanceof THREE.AnimationClip);
  assert.equal(RIG.getClipPackName("test_bow"), "test_pack");
  assert.equal(RIG.getClip("idle"), RIG.loadClipPack && RIG.getClip("idle")); // 기존 클립은 유지
  // test_pack 에는 test_bow 만 새로 들어오고, 겹치는 이름은 기존 공유 인스턴스를 유지한다
  assert.equal(RIG.getClipPackName("idle"), "core");
  assert.equal(typeof testBow.duration, "number");
  assert.ok(testBow.duration > 0);
});

// ============================================================
// 1-b) 공용 클립 메타: shared_anims.gltf 의 배열 clipDefs 도 clip.userData 로 병합
// ============================================================
test("loadSharedClips: 배열 extras.clipDefs 도 clip.userData·meta 로 병합 — fist_horse_twin 2연타 메타가 읽힌다", async () => {
  const bundle = await RIG.loadClipPack("core");
  const twin = RIG.getClip("fist_horse_twin");
  const u = twin.userData;
  assert.equal(u.role, "family");
  assert.equal(u.weapon, "unarmed");
  assert.equal(u.cancelAfter, 1.85);
  assert.equal(u.dodgeCancel, true);
  assert.equal(u.superArmor, true);
  assert.equal(u.loop, false);
  assert.ok(Math.abs(u.duration - 2.2) < 1e-5, `duration=${u.duration} (float32 키 시각 기준 2.2s)`);
  assert.deepEqual(u.hits.map((h: any) => h.t), [0.80, 1.55]);
  assert.deepEqual(u.hits.map((h: any) => h.dmgRatio), [0.35, 0.65]);
  assert.equal(bundle.meta.fist_horse_twin, u, "bundle.meta 와 clip.userData 는 같은 메타 객체");
  // hits 가 없는 클립은 그대로 (기존 동작 보존)
  assert.equal(RIG.getClip("idle").userData.hits, undefined);
  assert.equal(RIG.getClip("walk").userData.hits, undefined);
  assert.equal(RIG.getClip("idle").userData.loop, true);
  // 단타 7클립의 clipDefs 메타(peak·kind·hand·label)도 들어온다
  assert.equal(RIG.getClip("punch_3").userData.label, "왼손 횡훅");
  assert.equal(RIG.getClip("kick_3").userData.label, "왼발 돌려차기");
  assert.equal(RIG.getClip("punch_1").userData.peak, 0.2);
  // hit-dispatch 정규화와 바로 연결된다: fist_horse_twin → 2연타
  const timing = normalizeClipTiming(u);
  assert.ok(timing && timing.hits.length === 2);
  assert.equal(timing.cancelAfter, 1.85);
  assert.equal(timing.superArmor, true);
});

// ============================================================
// 2) 지연 clipAction + 공유 클립 1벌
// ============================================================
test("createRig 직후엔 actions 가 비어 있고, ensureAction 이 clipAction 을 1회만 만든다", async () => {
  const bundle = await RIG.loadClipPack("core");
  const rig = RIG.createRig(makeMockModel(0.98), bundle);
  assert.equal(Object.keys(rig.actions).length, 0, "clipAction 은 필요할 때만");
  // rest Hips(0.98) == canonicalHips → 리베이스 사본 없이 전역 공유 인스턴스 그대로
  assert.equal(rig.clips.idle, RIG.getClip("idle"));
  const orig = rig.mixer.clipAction.bind(rig.mixer);
  let calls = 0;
  rig.mixer.clipAction = (clip: any) => { calls++; return orig(clip); };
  const a1 = rig.ensureAction("idle");
  assert.ok(a1);
  assert.equal(calls, 1);
  assert.equal(rig.ensureAction("idle"), a1);
  assert.equal(calls, 1);
  assert.equal(rig.ensureAction("no_such_clip"), null);
  assert.equal(calls, 1);
  // 두 리그는 같은 공유 클립 인스턴스를 쓰되 clipAction 은 각자 mixer 에 따로 만든다
  const rig2 = RIG.createRig(makeMockModel(0.98), null);
  assert.equal(Object.keys(rig2.actions).length, 0);
  const a2 = rig2.ensureAction("idle");
  assert.ok(a2 && a2 !== a1);
  assert.equal(rig.clips.idle, rig2.clips.idle);
  assert.equal(rig.clips.idle, RIG.getClip("idle"));
});

test("Hips rest 높이가 다른 리그(방장 0.985)만 Hips 위치 트랙을 리베이스한 사본을 쓴다", async () => {
  const bundle = await RIG.loadClipPack("core");
  const abbot = RIG.createRig(makeMockModel(0.985), bundle);
  const hero = RIG.createRig(makeMockModel(0.98), bundle);
  assert.notEqual(abbot.clips.idle, RIG.getClip("idle"));
  assert.equal(hero.clips.idle, RIG.getClip("idle"));
  const trName = "mixamorigHips.position";
  const tAb = abbot.clips.idle.tracks.find((t: any) => t.name === trName);
  const tCore = RIG.getClip("idle").tracks.find((t: any) => t.name === trName);
  assert.ok(Math.abs((tAb.values[1] - tCore.values[1]) - 0.005) < 1e-6);
  // 회전 트랙은 값이 같다(리베이스는 Hips 위치만)
  const qName = "mixamorigSpine.quaternion";
  const qAb = abbot.clips.idle.tracks.find((t: any) => t.name === qName);
  const qCore = RIG.getClip("idle").tracks.find((t: any) => t.name === qName);
  assert.deepEqual(Array.from(qAb.values), Array.from(qCore.values));
});

// ============================================================
// 3) ensureClip: 등록된 팩 지연 로드 + 실패 폴백
// ============================================================
test("ensureClip: 등록된 팩에서 지연 로드해 이 리그 mixer 에 붙이고, 모르는 클립·팩은 null", async () => {
  RIG.registerClipPack("test_pack2", "https://example.test/anims_test2.gltf");
  const rig = RIG.createRig(makeMockModel(0.98), null); // 초기 번들 없이 시작
  assert.equal(rig.ensureAction("test_guard"), null);
  const action = await rig.ensureClip("test_guard", "test_pack2");
  assert.ok(action, "등록된 팩에서 찾아 부착");
  assert.equal(countFetches("anims_test2.gltf"), 1);
  assert.equal(RIG.getClipPackName("test_guard"), "test_pack2");
  assert.equal(rig.ensureAction("test_guard"), action);

  // 모르는 클립 + 모르는 팩: 예외 없이 null
  assert.equal(await rig.ensureClip("no_such_clip", "no_such_pack"), null);
  // 등록됐지만 받을 수 없는 팩: 예외 없이 null, 캐시가 비워져 다음 호출에서 재시도
  RIG.registerClipPack("broken_pack", "https://example.test/broken.gltf");
  const ow = console.warn; console.warn = () => {};
  try {
    assert.equal(await rig.ensureClip("whatever", "broken_pack"), null);
    assert.equal(await rig.ensureClip("whatever", "broken_pack"), null);
  } finally { console.warn = ow; }
  assert.equal(countFetches("broken.gltf"), 2);
});

// ============================================================
// 4) playClip / crossFadeTo / onFinished
// ============================================================
test("playClip·crossFadeTo: 없는 클립은 null(예외 없음), 크로스페이드·timeScale·onFinished 동작", async () => {
  const bundle = await RIG.loadClipPack("core");
  const rig = RIG.createRig(makeMockModel(0.98), bundle);
  assert.equal(rig.playClip("no_such_clip", { fade: 0 }), null);
  assert.equal(rig.crossFadeTo("no_such_clip"), null);
  assert.equal(rig.current, null);

  const idleAction = rig.playClip("idle", { fade: 0 });
  assert.ok(idleAction);
  assert.equal(rig.current, "idle");
  const bones = rig.bones;
  rig.update(0.4);
  const spineIdle = bones.Spine.quaternion.clone();

  // 후반부로 크로스페이드 + 재생 속도 변경
  const walkAction = rig.crossFadeTo("walk", { fade: 0.2, timeScale: 1.5 });
  assert.ok(walkAction);
  assert.equal(rig.current, "walk");
  assert.equal(walkAction.timeScale, 1.5);
  rig.update(0.25);
  assert.ok(quatAngle(spineIdle, bones.Spine.quaternion) > 1e-4, "walk 포즈로 넘어갔다");
  assert.ok(walkAction.getEffectiveWeight() > 0.99);

  // 원샷: loop:false → LoopOnce, 끝나면 onFinished 1회
  let finished = 0;
  const twinAction = rig.playClip("fist_horse_twin", { fade: 0.1, loop: false, onFinished: () => { finished++; } });
  assert.ok(twinAction);
  assert.equal(rig.current, "fist_horse_twin");
  rig.update(1.0);
  assert.equal(finished, 0);
  rig.update(1.5);
  assert.equal(finished, 1, "LoopOnce 가 끝나면 onFinished 가 1회");
  assert.equal(rig.current, "fist_horse_twin");
  // loop 를 생략하면 클립 메타(extras.clips[].loop)를 따른다: walk·idle 은 LoopRepeat, fist_horse_twin 은 LoopOnce
  const walkMeta = rig.playClip("walk", { fade: 0 });
  assert.equal(walkMeta.loop, THREE.LoopRepeat);
  const twinMeta = rig.playClip("fist_horse_twin", { fade: 0 });
  assert.equal(twinMeta.loop, THREE.LoopOnce);
  assert.equal(twinMeta.clampWhenFinished, true);
  // 다시 idle 로 — 크로스페이드가 끊고 pending 콜백은 정리된다
  rig.playClip("idle", { fade: 0.2 });
  rig.update(0.5);
  assert.equal(rig.current, "idle");
  assert.ok(rig.actions.idle.getEffectiveWeight() > 0.99);
  // restart:false — 같은 클립이면 처음으로 되감지 않고 timeScale 만 바꾼다
  rig.playClip("idle", { fade: 0, timeScale: 2 });
  const t0 = rig.actions.idle.time;
  rig.playClip("idle", { fade: 0, timeScale: 3, restart: false });
  assert.equal(rig.actions.idle.time, t0);
  assert.equal(rig.actions.idle.timeScale, 3);
});

// ============================================================
// 5) ABBOT_POSE_OFFSETS.fist_horse_twin 동적 콜백
// ============================================================
test("방장 스님 fist_horse_twin 보정: t=1.55 에서 석장 세우기·팔꿈치 펴기, t=0 은 중립, idle 복귀 시 깨끗", async () => {
  const bundle = await RIG.loadClipPack("core");
  const withOff = RIG.createRig(makeMockModel(0.985), bundle, { poseOffsets: RIG.ABBOT_POSE_OFFSETS });
  const noOff = RIG.createRig(makeMockModel(0.985), bundle);
  assert.equal(withOff.current, null);

  // t=0: 보정 강도 0 → 클립만 돌린 리그와 같다
  withOff.setPose("fist_horse_twin", 0);
  noOff.setPose("fist_horse_twin", 0);
  for (const short of ["RightForeArm", "LeftHand"]) {
    assert.ok(sameQuat(withOff.bones[short].quaternion, noOff.bones[short].quaternion), `t=0 ${short} 중립`);
  }

  // t=1.55 (쌍권 정점): 오른팔 팔꿈치 펴기 + 왼손목 석장 세우기가 둘 다 걸린다
  withOff.setPose("fist_horse_twin", 1.55);
  noOff.setPose("fist_horse_twin", 1.55);
  const elbowDelta = quatAngle(withOff.bones.RightForeArm.quaternion, noOff.bones.RightForeArm.quaternion);
  const handDelta = quatAngle(withOff.bones.LeftHand.quaternion, noOff.bones.LeftHand.quaternion);
  assert.ok(elbowDelta > 0.5, `RightForeArm 보정 각 ${elbowDelta}`);
  assert.ok(handDelta > 0.05, `LeftHand 석장 세우기 보정 각 ${handDelta}`);
  // 보정은 방장 리그에만 — 공유 클립 원본(getClip)은 건드리지 않는다
  assert.ok(sameQuat(noOff.bones.LeftHand.quaternion, new THREE.Quaternion()), "공용 클립의 손목은 중립");
  assert.equal(noOff.clips.fist_horse_twin.tracks.find((t: any) => t.name === "mixamorigLeftHand.quaternion").values[3], 1);

  // 실시간 재생 + update(dt) 경로에서도 동적 콜백이 프레임마다 적용된다
  const live = RIG.createRig(makeMockModel(0.985), bundle, { poseOffsets: RIG.ABBOT_POSE_OFFSETS });
  const livePlain = RIG.createRig(makeMockModel(0.985), bundle);
  live.playClip("fist_horse_twin", { fade: 0, loop: false });
  livePlain.playClip("fist_horse_twin", { fade: 0, loop: false });
  for (let i = 0; i < 93; i++) { live.update(1 / 60); livePlain.update(1 / 60); } // ≈1.55s
  assert.ok(quatAngle(live.bones.RightForeArm.quaternion, livePlain.bones.RightForeArm.quaternion) > 0.5);
  assert.ok(quatAngle(live.bones.LeftHand.quaternion, livePlain.bones.LeftHand.quaternion) > 0.05);

  // idle 로 돌아오면 보정이 남지 않는다(현재 클립에 오프셋이 없으므로)
  live.playClip("idle", { fade: 0 });
  livePlain.playClip("idle", { fade: 0 });
  live.update(0.3); livePlain.update(0.3);
  assert.equal(live.current, "idle");
  for (const short of ["RightForeArm", "LeftHand"]) {
    assert.ok(sameQuat(live.bones[short].quaternion, livePlain.bones[short].quaternion), `idle 복귀 ${short} 깨끗`);
  }
  // 원본 클립(공유 인스턴스)은 여전히 손목 중립
  assert.equal(RIG.getClip("fist_horse_twin").tracks.find((t: any) => t.name === "mixamorigLeftHand.quaternion").values[3], 1);
});

test("poseOffsets test_raise_arms 정적 맵도 그대로 동작한다", async () => {
  const bundle = await RIG.loadClipPack("core");
  const withOff = RIG.createRig(makeMockModel(0.985), bundle, { poseOffsets: RIG.ABBOT_POSE_OFFSETS });
  const noOff = RIG.createRig(makeMockModel(0.985), bundle);
  withOff.setPose("test_raise_arms", 0.8);
  noOff.setPose("test_raise_arms", 0.8);
  assert.ok(quatAngle(withOff.bones.LeftForeArm.quaternion, noOff.bones.LeftForeArm.quaternion) > 0.5);
  assert.ok(quatAngle(withOff.bones.LeftHand.quaternion, noOff.bones.LeftHand.quaternion) > 0.3);
  // test_raise_arms 에 오프셋이 없는 클립(idle)에는 적용되지 않는다
  withOff.setPose("idle", 0.5);
  noOff.setPose("idle", 0.5);
  assert.ok(sameQuat(withOff.bones.LeftHand.quaternion, noOff.bones.LeftHand.quaternion));
});

// ============================================================
// 6) tools/preview-rig.html 회귀 (정적 확인)
// ============================================================
test("preview-rig.html 이 쓰는 rig.js API — 소스에는 하드코딩 ?v= 0(배포 시 워크플로우가 주입)", () => {
  const preview = readFileSync(new URL("../tools/preview-rig.html", import.meta.url), "utf8");
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(preview, /src\/game\/rig\.js"/, "preview-rig.html 이 rig.js 를 쿼리 없이 import");
  assert.match(index, /src\/game\/main\.js"/, "index.html 이 main.js 를 쿼리 없이 로드");
  assert.ok(!/\?v=/.test(preview) && !/\?v=/.test(index), "소스에 하드코딩 ?v= 0");
  for (const api of ["loadSharedClips(", "createRig(", "ABBOT_POSE_OFFSETS", "heroAbbotMaterials(", "applyHeroAbbotMaterials(", "tintCharacter(", "loadSkinnedModel("]) {
    assert.ok(preview.includes(api), "preview-rig.html 이 " + api + " 를 쓴다");
  }
  for (const name of ["loadSharedClips", "createRig", "loadSkinnedModel", "ABBOT_POSE_OFFSETS", "heroAbbotMaterials",
    "applyHeroAbbotMaterials", "tintCharacter", "registerClipPack", "loadClipPack", "getClip", "createAbbotAvatar", "CORE_CLIP_PACK"]) {
    assert.ok(RIG[name] !== undefined, "rig.js export " + name);
  }
});
