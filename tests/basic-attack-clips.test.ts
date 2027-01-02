// tests/basic-attack-clips.test.ts — 기본 공격 단타 클립(A안) 회귀 테스트
//
// PR #33 의 2.0s 통짜 punch(4연타)·kick(3연타)를 1타씩 7개 단타 클립(punch_1~4 · kick_1~3)으로
// 분리하고, 발도 시 무기 강제 수납(stow)을 제거하며, 초식이 기본 공격 클립을 즉시 캔슬하도록 바꾼 것을 고정한다.
//   · shared_anims.gltf: 13클립 순서, 기존 6클립(idle·walk·bow·test_raise_arms·fist_horse_twin·swim) 데이터 해시 보존
//   · 단타 7클립: 길이 0.45~0.55s · loop:false · 정점 0.15~0.24s(35~45%) · 시작/끝 중립 · 킥 디딤발 지면 고정
//   · 콤보 스텝핑(src/game/basic-attack.js): 1.1s 유예 창 안 순환 진행·창 경과 시 1타 리셋·timeScale=attackSpeedFactor
//   · 런타임 계약(hero-player.js·actions.js 정적 확인): stow 제거, 무기 유지, 무장 게이트 유지, 초식 즉시 캔슬
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import {
  BASIC_ATTACK_SEQUENCE, PUNCH_COMBO, KICK_COMBO, BASIC_ATTACK_COMBO_WINDOW,
  BASIC_ATTACK_RECOVERY_TAIL, isBareHandClip, createBasicAttackCombo,
  resetBasicAttackCombo, nextBasicAttack,
} from "../src/game/basic-attack.js";
// @ts-ignore — 모델 빌더 스크립트(순수 JS ESM)
import * as ANIM from "../tools/models/animations.mjs";
// @ts-ignore — 공용 24본 스켈레톤 수학
import { CHARACTER_JOINTS, makeSkeleton, fk, MIXAMO_PREFIX as PREFIX } from "../tools/models/skeleton.mjs";
// @ts-ignore — 무공 애니메이션 레솔버(순수 JS ESM)
import { resolveArtAnim, ANIM_PACK_FILES } from "../src/game/martial-anim.js";
// @ts-ignore — 다단타격 메타 정규화(순수 JS ESM)
import { normalizeClipTiming } from "../src/game/hit-dispatch.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const gltfText = read("../assets/models/shared_anims.gltf");
const gltf = JSON.parse(gltfText);
const bin: Buffer = Buffer.from(gltf.buffers[0].uri.split(",")[1], "base64");

const BASIC = ["punch_1", "punch_2", "punch_3", "punch_4", "kick_1", "kick_2", "kick_3"];
const CORE6 = ["idle", "walk", "bow", "test_raise_arms", "fist_horse_twin", "swim"];

function accessorBytes(idx: number): Buffer {
  const a = gltf.accessors[idx], v = gltf.bufferViews[a.bufferView];
  const ncomp = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type as "SCALAR" | "VEC3" | "VEC4"];
  const off = (v.byteOffset || 0) + (a.byteOffset || 0);
  return bin.subarray(off, off + a.count * 4 * ncomp);
}
function clipInfo(anim: any) {
  let dur = 0, keys = 0;
  const h = createHash("sha256");
  h.update(anim.name);
  for (const ch of anim.channels) {
    const s = anim.samplers[ch.sampler];
    const t = accessorBytes(s.input);
    dur = Math.max(dur, t.readFloatLE(t.length - 4));
    keys = Math.max(keys, t.length / 4);
    h.update(JSON.stringify({ node: ch.target.node, path: ch.target.path, interp: s.interpolation }));
    h.update(t);
    h.update(accessorBytes(s.output));
  }
  return { name: anim.name as string, dur, keys, hash: h.digest("hex"), channels: anim.channels.length };
}
const baked = new Map<string, ReturnType<typeof clipInfo>>(
  gltf.animations.map((a: any) => [a.name, clipInfo(a)]));

// ============================================================
// 1) 공용 클립 라이브러리 — 13클립 · 기존 통짜 punch/kick 제거
// ============================================================
test("shared_anims.gltf: 13클립 순서(기존 6 + 단타 7)이고 통짜 punch/kick 은 사라졌다", () => {
  const names = gltf.animations.map((a: any) => a.name);
  assert.deepEqual(names, [...CORE6, ...BASIC]);
  assert.equal(names.includes("punch"), false, "2.0s 통짜 punch 제거");
  assert.equal(names.includes("kick"), false, "2.0s 통짜 kick 제거");
  assert.deepEqual(gltf.extras.clips.map((c: any) => c.name), names);
  assert.deepEqual(gltf.extras.clipDefs.map((c: any) => c.name), names);
  // 어떤 채널도 scale 을 건드리지 않는다 (AnimationMixer 가 bone.scale 을 덮지 않음)
  const paths = gltf.animations.flatMap((a: any) => a.channels.map((c: any) => c.target.path));
  assert.equal(paths.filter((p: string) => p === "scale").length, 0);
});

test("기존 6클립(idle·walk·bow·test_raise_arms·fist_horse_twin·swim)은 데이터 해시가 그대로 보존됐다", () => {
  // clipInfo 해시는 클립 이름을 먼저 넣고 해싱한다 → 이름만 바뀐 2클립(test_raise_arms·fist_horse_twin)은
  // 해시도 이름 변경분만큼 새로 핀 고정하고, 채널 데이터(키·시간·쿼터니언)는 리네임 전과 동일하다.
  const PINNED: Record<string, string> = {
    idle: "8452a3ac8fbae84c62b23e659106435ea8e76638b2499edfa18b84c4c50e87d7",
    walk: "8c61fbc721de18ed425d2fe1b525fb9e36e12208d16cf896969f6b6e1f33df80",
    bow: "ba1dd17e490a77a1afee34c739b5f2767b6c7c3d9a753100ecf62999df6c216e",
    test_raise_arms: "d02c2966ca6d467c72f6b481c3655e4f6b098ef4db9bf5cb8e267291a93567d9",
    fist_horse_twin: "8050beb1e676f52841875de9d2a302f7087ccc18ade160ca4424dc8b7ec9c781",
    swim: "db3a2fbca01d1c0af292c916551bb56f010c0dbcc0e8e87e340bc265b3563d3b",
  };
  for (const name of CORE6) {
    const c = baked.get(name)!;
    assert.equal(c.hash, PINNED[name], `${name} 데이터 해시 보존 (PR #33 main 기준)`);
  }
});

// ============================================================
// 2) 단타 7클립 — 길이·루프·정점
// ============================================================
test("단타 7클립 데이터 해시 고정: punch_1·2·kick_1·2 는 그대로, 리메이크 3종(punch_3·punch_4·kick_3)은 새 해시·라벨", () => {
  // 리메이크 3종: punch_3 왼손 횡훅 · punch_4 오른손 어퍼컷 · kick_3 왼발 돌려차기 (0.50s·21키·loop:false 규격은 그대로)
  // 나머지 4단타는 예전 코드 경로를 그대로 써서 해시가 바뀌지 않았다.
  const PINNED: Record<string, { hash: string; label: string }> = {
    punch_1: { hash: "956aefb3b2cd14b426128dc500822727a6c4c84de5e18574dffc586c4990c5c2", label: "왼손 잽" },
    punch_2: { hash: "101e644a2af481c22d3cf3f599636e381b925bdcf99ce6917d5cccf31830a71f", label: "오른손 스트레이트" },
    punch_3: { hash: "33fefc702213e1b0c2d946cb6ffe4234bd604e5ca07d113c37c3170d8604c41f", label: "왼손 횡훅" },
    punch_4: { hash: "c9987658165b100b7bd4c8367f32b5948b45a3f1b85c625af4bfa79ae3b5c241", label: "오른손 어퍼컷" },
    kick_1: { hash: "e5f5a4b7db1a4397271eace0241bb5ca81d816c59991a4af62e31b4c633d28f1", label: "왼발 앞차기" },
    kick_2: { hash: "05b250dff385e2c08bce6cc77a9ca51bf683512bf993417ddc90e261b6e13d62", label: "오른발 앞차기" },
    kick_3: { hash: "6b2ac3bc6751d1040d1f14b618f51af52949a6ebbe273230bc43f4a20480d8c4", label: "왼발 돌려차기" },
  };
  const defs = Object.fromEntries(gltf.extras.clipDefs.map((c: any) => [c.name, c]));
  const meta = Object.fromEntries((ANIM.BASIC_ATTACK_CLIPS as any[]).map((c) => [c.name, c]));
  for (const name of BASIC) {
    assert.equal(baked.get(name)!.hash, PINNED[name].hash, `${name} 데이터 해시`);
    assert.equal(defs[name].label, PINNED[name].label, `${name} clipDefs 라벨`);
    assert.equal(meta[name].label, PINNED[name].label, `${name} BASIC_ATTACK_CLIPS 라벨`);
  }
  assert.equal(defs.punch_3.label, "왼손 횡훅");
  assert.equal(defs.punch_4.label, "오른손 어퍼컷");
  assert.equal(defs.kick_3.label, "왼발 돌려차기");
});

// 리메이크 3종 구분성: 짝이 되는 기본기(직선 잽·스트레이트·앞차기)와 피크(0.20s) 자세의 "본별 로컬 회전 각도 차" 최대값
function maxPeakAngleDiff(poseA: Record<string, number[]>, poseB: Record<string, number[]>): { deg: number; bone: string } {
  let best = 0, bone = "";
  for (const k of Object.keys(poseB)) {
    const a = poseA[k] || [0, 0, 0, 1], b = poseB[k];
    const dot = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
    const deg = 2 * Math.acos(dot) * 180 / Math.PI;
    if (deg > best) { best = deg; bone = k.replace(PREFIX, ""); }
  }
  return { deg: best, bone };
}
test("리메이크 3종 구분성: 피크(0.20s)에서 짝 대비 최대 관절 각도 차가 35° 이상 (punch_1↔3 · punch_2↔4 · kick_1↔3)", () => {
  const pairs: Array<[string, Record<string, number[]>, Record<string, number[]>]> = [
    ["punch_1 vs punch_3(왼손 횡훅)", ANIM.punchStrikePose(0.2, 1), ANIM.punchStrikePose(0.2, 3)],
    ["punch_2 vs punch_4(오른손 어퍼컷)", ANIM.punchStrikePose(0.2, 2), ANIM.punchStrikePose(0.2, 4)],
    ["kick_1 vs kick_3(왼발 돌려차기)", ANIM.kickStrikePose(0.2, 1), ANIM.kickStrikePose(0.2, 3)],
  ];
  for (const [label, a, b] of pairs) {
    const { deg, bone } = maxPeakAngleDiff(a, b);
    assert.ok(deg >= 35, `${label} 최대 관절 각도 차 ${deg.toFixed(1)}° (${bone}) < 35°`);
  }
});

test("단타 7클립: 길이 0.45~0.55s · loop:false · 정점 0.15~0.24s(전체의 35~45%) · 21키", () => {
  assert.equal(BASIC.length, 7);
  const defs = Object.fromEntries(gltf.extras.clipDefs.map((c: any) => [c.name, c]));
  const infos = Object.fromEntries(gltf.extras.clips.map((c: any) => [c.name, c]));
  for (const name of BASIC) {
    const c = baked.get(name)!;
    assert.ok(c.dur >= 0.45 && c.dur <= 0.55, `${name} duration ${c.dur}`);
    assert.equal(c.keys, 21, `${name} keys`);
    assert.equal(c.channels, 25, `${name} channels (24 rotation + Hips translation)`);
    assert.equal(defs[name].duration, c.dur);
    assert.equal(defs[name].loop, false, `${name} clipDefs loop:false`);
    assert.equal(infos[name].loop, false, `${name} clips loop:false`);
    const peak = defs[name].peak;
    assert.ok(peak >= 0.15 && peak <= 0.24, `${name} peak ${peak}`);
    assert.ok(peak >= 0.35 * c.dur && peak <= 0.45 * c.dur, `${name} peak ${peak} = ${(peak / c.dur * 100).toFixed(0)}%`);
    assert.equal(peak, 0.2);
  }
});

test("단타 포즈: 펀치 4종은 0.20s 정점 · 시작/끝 중립(모든 채널 0)", () => {
  const ang = (q: number[]) => 2 * Math.acos(Math.min(1, Math.abs(q[3])));
  const energy = (pose: Record<string, number[]>) =>
    Object.entries(pose).filter(([b]) => b !== PREFIX + "Hips").reduce((s, [, q]) => s + ang(q), 0);
  for (const n of [1, 2, 3, 4]) {
    let best = -1, bestT = 0;
    for (let i = 0; i <= 50; i++) {
      const t = i * 0.01, e = energy(ANIM.punchStrikePose(t, n));
      if (e > best) { best = e; bestT = t; }
    }
    assert.ok(bestT >= 0.15 && bestT <= 0.24, `punch_${n} peak t=${bestT}`);
    assert.ok(Math.abs(bestT - 0.2) < 1e-9, `punch_${n} peak=0.20s`);
    assert.ok(best > 6, `punch_${n} 뚜렷한 타격 자세 (energy ${best.toFixed(2)})`);
    assert.ok(energy(ANIM.punchStrikePose(0, n)) < 1e-6, `punch_${n} 시작 중립`);
    assert.ok(energy(ANIM.punchStrikePose(0.5, n)) < 1e-6, `punch_${n} 끝 중립`);
    // 끝 0.12s(0.38→0.50)는 중립으로 회수
    assert.ok(energy(ANIM.punchStrikePose(0.5, n)) < energy(ANIM.punchStrikePose(0.38, n)) + 1e-6);
    assert.ok(energy(ANIM.punchStrikePose(0.5, n)) < energy(ANIM.punchStrikePose(0.3, n)) * 0.05);
  }
});

// 킥: 차는 발 앞꿈치(+Z)가 0.20s 에 최대 신전, 디딤발 바닥은 지면(0) 고정
const SKEL = makeSkeleton(CHARACTER_JOINTS);
const SOLE_PTS = [
  { frame: "Foot", rel: [0, -0.111, -0.053] }, { frame: "Foot", rel: [0, -0.111, 0.040] },
  { frame: "ToeBase", rel: [0, -0.018, 0.004] }, { frame: "ToeBase", rel: [0, -0.008, 0.074] },
];
const rotV = (q: number[], v: number[]) => {
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
};
function kickFrame(n: number, t: number, side: "Left" | "Right") {
  const pose = ANIM.kickStrikePose(t, n);
  const hips = ANIM.kickStrikeHipsAt(t, [{ skel: SKEL, kind: "character" }], n);
  const { worldPos, worldQuat } = fk(SKEL, pose, hips);
  const idx = (nm: string) => SKEL.index.get(PREFIX + nm);
  const toe = worldPos[idx(side + "ToeBase")];
  const sole = (s: "Left" | "Right") => Math.min(...SOLE_PTS.map((pt) => {
    const fi = idx(s + pt.frame);
    return worldPos[fi][1] + rotV(worldQuat[fi], pt.rel)[1];
  }));
  const total = Object.fromEntries(Object.entries(pose).filter(([b]) => b !== PREFIX + "Hips")
    .map(([b, q]) => [b, 2 * Math.acos(Math.min(1, Math.abs((q as number[])[3])))]));
  return { toes: toe[2], soleL: sole("Left"), soleR: sole("Right"), energy: Object.values(total).reduce((a, b) => a + b, 0),
    hipsY: hips[1], x: hips[0] };
}
test("킥 3종: 0.20s 에 차는 발이 최대로 뻗고 · 디딤발 바닥이 지면(y≈0.004)에 고정 · 시작/끝 중립", () => {
  for (const n of [1, 2, 3]) {
    const side = ANIM.KICK_STRIKES[n].side === "L" ? "Left" : "Right";
    const stance = side === "Left" ? "Right" : "Left";
    let maxReach = -Infinity;
    for (let i = 0; i <= 50; i++) maxReach = Math.max(maxReach, kickFrame(n, i * 0.01, side).toes);
    const atPeak = kickFrame(n, 0.2, side);
    assert.ok(atPeak.toes >= 0.97 * maxReach, `kick_${n} 0.20s 신전 ${atPeak.toes.toFixed(3)} vs max ${maxReach.toFixed(3)}`);
    assert.ok(atPeak.toes > kickFrame(n, 0.1, side).toes + 0.3, `kick_${n} 0.10s 대비 크게 뻗음`);
    assert.ok(atPeak.toes > kickFrame(n, 0.4, side).toes + 0.3, `kick_${n} 0.40s 회수 후`);
    // 디딤발 접지: 0.10·0.20·0.30s 모두 바닥 ~0.004m (발이 떠오르거나 파묻히지 않음)
    for (const t of [0.1, 0.2, 0.3]) {
      const f = kickFrame(n, t, side);
      const y = stance === "Left" ? f.soleL : f.soleR;
      assert.ok(Math.abs(y - 0.004) < 0.006, `kick_${n} t=${t} 디딤발 sole y=${y.toFixed(4)}`);
      // 차는 발은 지면 아래로 파묻히지 않고, 정점(0.20s)과 잔심(0.30s)엔 뚜렷이 들려 있다
      const kickFoot = side === "Left" ? f.soleL : f.soleR;
      assert.ok(kickFoot >= y - 1e-3, `kick_${n} t=${t} 차는 발이 땅에 파묻히지 않음 (${kickFoot.toFixed(3)})`);
      if (t >= 0.2) assert.ok(kickFoot > y + 0.15, `kick_${n} t=${t} 차는 발이 들림 (${kickFoot.toFixed(3)} > ${y.toFixed(3)})`);
    }
    assert.ok(kickFrame(n, 0, side).energy < 0.25, `kick_${n} 시작 중립에 가까움`);
    assert.ok(kickFrame(n, 0.5, side).energy < 0.25, `kick_${n} 끝 중립에 가까움`);
    // 끝 0.12s(0.38→0.50)는 회수 구간: 에너지가 단조 감소해 중립으로 돌아간다
    const e38 = kickFrame(n, 0.38, side).energy, e42 = kickFrame(n, 0.42, side).energy, e50 = kickFrame(n, 0.5, side).energy;
    assert.ok(e42 < e38 && e50 < e42 * 0.3, `kick_${n} 회수 단조 감소 (${e38.toFixed(2)}→${e42.toFixed(2)}→${e50.toFixed(2)})`);
  }
});

// ============================================================
// 3) 콤보 스텝핑 (src/game/basic-attack.js)
// ============================================================
test("콤보: 1.1s 유예 창 안 재입력은 punch_1→kick_1→…→punch_4→다시 punch_1 로 순환한다", () => {
  assert.equal(BASIC_ATTACK_COMBO_WINDOW, 1.1);
  assert.deepEqual(PUNCH_COMBO, ["punch_1", "punch_2", "punch_3", "punch_4"]);
  assert.deepEqual(KICK_COMBO, ["kick_1", "kick_2", "kick_3"]);
  // 생성기(animations.mjs)의 클립 목록과 일치
  assert.deepEqual(PUNCH_COMBO, [...ANIM.PUNCH_COMBO]);
  assert.deepEqual(KICK_COMBO, [...ANIM.KICK_COMBO]);
  assert.deepEqual([...BASIC_ATTACK_SEQUENCE].sort(), [...BASIC].sort(), "7클립을 한 번씩 모두 쓴다");
  const st = createBasicAttackCombo();
  let t = 10;
  const got = [];
  for (let i = 0; i < 8; i++) {
    const pick = nextBasicAttack(st, t);
    got.push(pick.clip);
    // 펀치·킥 각 계열의 단계가 1→2→3→4 / 1→2→3 으로 오른다
    if (pick.clip.startsWith("punch_")) assert.equal(pick.punchStep, Number(pick.clip.slice(-1)));
    else assert.equal(pick.kickStep, Number(pick.clip.slice(-1)));
    t += 0.45; // 기본 공격 쿨다운(0.45s)마다 연타 — 유예 창 안
  }
  assert.deepEqual(got, ["punch_1", "kick_1", "punch_2", "kick_2", "punch_3", "kick_3", "punch_4", "punch_1"]);
});

test("콤보: 유예 창(1.1s)이 지나면 1타로 초기화 · 경계 1.1s 는 이어지고 1.1s 초과는 리셋", () => {
  const st = createBasicAttackCombo();
  assert.equal(nextBasicAttack(st, 0).clip, "punch_1");
  assert.equal(nextBasicAttack(st, 1.1).clip, "kick_1", "정확히 1.1s 이내 → 이어짐");
  assert.equal(nextBasicAttack(st, 2.2 + 1.1001).clip, "punch_1", "창 경과 → 1타 리셋");
  // 리셋 뒤 다시 콤보 시작
  assert.equal(nextBasicAttack(st, 4.0).clip, "kick_1");
  assert.equal(nextBasicAttack(st, 4.5).clip, "punch_2");
  resetBasicAttackCombo(st);
  assert.equal(nextBasicAttack(st, 4.6).clip, "punch_1");
  // 시간 역행(비정상)도 새 콤보로 본다
  assert.equal(nextBasicAttack(st, 1.0).clip, "punch_1");
});

test("콤보: timeScale 은 p.attackSpeedFactor 에 비례하고 비정상 값은 1 로 폴백", () => {
  const st = createBasicAttackCombo();
  assert.equal(nextBasicAttack(st, 0, 1).timeScale, 1);
  assert.equal(nextBasicAttack(st, 0.5, 1.5).timeScale, 1.5);
  assert.equal(nextBasicAttack(st, 1.0, 0.8).timeScale, 0.8);
  assert.equal(nextBasicAttack(st, 1.5, 0).timeScale, 1);
  assert.equal(nextBasicAttack(st, 2.0, NaN).timeScale, 1);
  assert.equal(nextBasicAttack(st, 2.5, -2).timeScale, 1);
});

test("isBareHandClip: 단타 7클립만 맨손 클립이고 통짜 punch/kick·다른 클립은 false", () => {
  for (const n of BASIC) assert.equal(isBareHandClip(n), true, n);
  for (const n of ["idle", "walk", "punch", "kick", "fist_horse_twin", "swim", "bow", null, undefined])
    assert.equal(isBareHandClip(n), false, String(n));
});

// ============================================================
// 4) 런타임 계약 — stow 제거 · 무기 유지 · 초식 즉시 캔슬
// ============================================================
test("hero-player.js: 발도 중 강제 수납(stow) 제거 — drawn 이면 무기와 검 궤적이 항상 유지된다", () => {
  const hp = read("../src/game/hero-player.js");
  assert.equal(/weaponStowedForClip/.test(hp), false, "stow 상태 변수 제거");
  assert.equal(/actionClip === "punch"|actionClip === "kick"/.test(hp), false, "통짜 punch/kick 분기 제거");
  assert.equal(/const stow =/.test(hp), false, "stow 계산 제거");
  assert.match(hp, /current\.hand\.visible = drawn;/, "발도하면 손에 든 무기가 항상 보인다");
  assert.match(hp, /current\.sheathed\.visible = !drawn && !current\.back;/, "칼집은 수납 상태에서만");
  assert.match(hp, /person\.sword = current && drawn \? current\.hand : null;/, "검 궤적은 발도 중 항상 손 무기를 따라간다");
  assert.match(hp, /weaponInHand: \(\) => !!\(drawn && current\)/, "무기 손에 든 상태 노출");
  // 04f1cdc 통합: 맨손 단타 7클립 + fist_horse_twin + palm_strike 등 무공 클립 재생 중에는 절차 오버레이를 억제한다
  assert.match(hp, /const clipAttack = !!actionClip && actionClip !== "idle" && actionClip !== "walk" && actionClip !== "swim";/, "무공·단타 클립은 절차 오버레이를 억제");
  assert.match(hp, /get actionClip\(\) \{ return actionClip; \}/, "actionClip 게터 노출(무공 재생기 교체 판단용)");
  assert.match(hp, /BASIC_ATTACK_RECOVERY_TAIL/, "회수 구간에 보행으로 자연스럽게 빠져나간다");
  assert.match(hp, /clipDur - act\.time <= BASIC_ATTACK_RECOVERY_TAIL\) actionClip = null;/, "끝 회수 구간(잔여 ≤0.12s) 이동 입력 → 보행 전환");
  assert.match(hp, /if \(moving\) \{[\s\S]{0,260}rig\.playClip\("walk", \{ fade: 0\.18, loop: true, timeScale: gait\.rate \}\)/, "보행 클립이 페이드로 이어받는다");
});

test("hero-player.js: cancelActionClip 이 원샷 클립을 즉시 접고 절차 스윙 가중치를 올린다", () => {
  const hp = read("../src/game/hero-player.js");
  assert.match(hp, /function cancelActionClip\(\)/);
  assert.match(hp, /if \(!actionClip\) return false;/);
  assert.match(hp, /actionClip = null; actionInterruptible = true;/);
  assert.match(hp, /rig\.playClip\("idle", \{ fade: 0\.06, loop: true \}\)/);
  assert.match(hp, /overrideW = 1;/);
  const apiStart = hp.indexOf("person.playerHero = {");
  const api = hp.slice(apiStart, hp.indexOf('setWeapon("sword");', apiStart));
  assert.match(api, /cancelActionClip/);
  assert.match(api, /weaponInHand: \(\) => !!\(drawn && current\)/);
});

test("actions.js: 기본 공격은 무장 게이트를 유지하고, 맨손(무기 미착용) 경로에서만 콤보 클립을 재생한다", () => {
  const acts = read("../src/game/actions.js");
  // 게임 밸런스 규칙 보존: 비무장이면 일반 공격·무기 초식 불가
  assert.match(acts, /if \(!isArmed\(\) && \(!technique \|\| technique\.requiresWeapon\)\) \{/, "무장 필수 게이트 유지");
  assert.match(acts, /hero\.weaponInHand\(\)/, "무기를 손에 들었는지로 분기");
  assert.match(acts, /!hero\.weaponInHand\(\)\) \{[\s\S]*?nextBasicAttack\(basicAttackCombo, attackClockSec\(\), p\.attackSpeedFactor \|\| 1\)/,
    "맨손 경로에서만 콤보 스텝핑");
  assert.match(acts, /hero\.playClip\(pick\.clip, \{ fade: 0\.08, loop: false, timeScale: pick\.timeScale \}\)/);
  assert.equal(/basicAttackIdx/.test(acts), false, "PR #33 의 2클립 번갈아 재생 제거");
  assert.equal(/"punch"|"kick"/.test(acts), false, "통짜 punch/kick 이름 사용 제거");
});

test("actions.js: 초식/무공 발동은 기본 공격 클립을 즉시 캔슬한다 (공격 초식·방어·경공 모두)", () => {
  const acts = read("../src/game/actions.js");
  // tryAttack({ technique }) 경로
  assert.match(acts, /if \(technique\) \{[\s\S]{0,220}hero\.cancelActionClip\?\.\(\);/, "공격 초식 즉시 캔슬");
  // 방어·경공 초식 경로
  assert.match(acts, /playerMesh\?\.playerHero\?\.cancelActionClip\?\.\(\); \/\/ 방어 초식/);
  assert.match(acts, /playerMesh\?\.playerHero\?\.cancelActionClip\?\.\(\); \/\/ 경공 초식/);
  // 무기 든 기본 공격 때 남아 있는 맨손 클립도 접는다
  assert.match(acts, /else if \(isBareHandClip\(hero\.currentClip\)\) \{[\s\S]{0,120}hero\.cancelActionClip\?\.\(\);/);
});

// ============================================================
// 5) fist_horse_twin 2연타 메타 (공용 클립 라이브러리의 첫 다단타격 메타)
// ============================================================
test("shared_anims.gltf: 바이너리 버퍼 133,200B 가 14db64a 와 바이트 동일 — 메타데이터만 추가했다", () => {
  // 13클립 키프레임·채널·accessors·nodes 가 모두 같은 버퍼를 가리킨다(파일 상단의 클립별 데이터 해시 13개 고정과 이중 방어).
  assert.equal(bin.length, 133200);
  assert.equal(createHash("sha256").update(bin).digest("hex"),
    "851130a158422a35265a0facb4a4620cd1e4889039fa8e0ec8e7f653353b9f0f", "버퍼 sha256 (14db64a = 851130a1…3b9f0f)");
  assert.equal(gltf.buffers[0].byteLength, 133200);
});

test("fist_horse_twin 2연타 메타: role family · unarmed · hits 0.80s/1.55s(0.35+0.65=1.00) · cancelAfter 1.85s · dodgeCancel · superArmor", () => {
  const defs = Object.fromEntries(gltf.extras.clipDefs.map((c: any) => [c.name, c]));
  const twin = defs.fist_horse_twin;
  assert.ok(twin, "extras.clipDefs.fist_horse_twin 존재");
  assert.equal(twin.role, "family", "길이 2.2s ∈ [1.8, 3.0] family 범위");
  assert.equal(twin.weapon, "unarmed");
  assert.equal(twin.duration, 2.2);
  assert.equal(twin.loop, false);
  assert.equal(twin.cancelAfter, 1.85, "잔심 풀린 직후 1.85s (2.2s 의 0.35s 전)");
  assert.equal(twin.dodgeCancel, true);
  assert.equal(twin.superArmor, true);
  assert.equal(twin.hits.length, 2, "2연타");
  assert.deepEqual(twin.hits.map((h: any) => h.t), [0.80, 1.55]);
  assert.deepEqual(twin.hits.map((h: any) => h.dmgRatio), [0.35, 0.65]);
  assert.equal(twin.hits.reduce((s: number, h: any) => s + h.dmgRatio, 0), 1, "sum(dmgRatio) === 1.00");
  assert.equal(twin.hits[0].sfx, "hit");
  assert.equal(twin.hits[1].sfx, "heavy");
  assert.equal(twin.hits[0].stagger, 0.25);
  assert.equal(twin.hits[1].stagger, 0.55);
  // 빌더 상수(FIST_HORSE_TWIN_META)와 gltf 가 같은 값
  for (const [k, v] of Object.entries(ANIM.FIST_HORSE_TWIN_META as Record<string, unknown>))
    assert.deepEqual(twin[k], v, `clipDefs.fist_horse_twin.${k} == FIST_HORSE_TWIN_META.${k}`);
  // 다른 12클립 메타는 예전 그대로(hits·role 없음)
  for (const name of [...CORE6, ...BASIC]) {
    if (name === "fist_horse_twin") continue;
    assert.equal(defs[name].hits, undefined, `${name} 에는 hits 없음`);
    assert.equal(defs[name].role, undefined, `${name} 에는 role 없음`);
  }
});

test("fist_horse_twin 타격 시점은 실제 키프레임 봉우리다: 1타 오른 직권 0.80s(pR 1.00) · 2타 활보 쌍권 1.55s(dR 1.00 · dL 0.99+, 1.72s 홀드)", () => {
  // 45키 = 0.05s 간격 (2.2 / 44) — 메타의 t 가 샘플 키 시각과 정확히 겹친다
  const keys = Array.from({ length: 45 }, (_, i) => (2.2 * i) / 44);
  const at = (t: number) => ANIM.fistHorseTwinChannels(t);
  // 1타: 오른 직권(pR) 최대 = 1.00 은 0.80s 한 곳
  let bestP = -1, bestPT = -1;
  for (const t of keys) { const v = at(t).pR; if (v > bestP) { bestP = v; bestPT = t; } }
  assert.ok(Math.abs(bestPT - 0.80) < 1e-9, `pR 봉우리 t=${bestPT}`);
  assert.equal(bestP, 1);
  assert.ok(at(0.75).pR < 0.95 && at(0.85).pR < 0.97, "0.80s 앞뒤로 확실히 내려간다");
  // 2타: 쌍권 dR 이 1.55s 에 1.00 에 처음 닿아 1.72s 까지 유지, 왼팔 dL 도 1.55s 에 0.99 이상
  assert.ok(at(1.50).dR < 0.95, "1.50s 는 아직 상승 중");
  assert.equal(at(1.55).dR, 1);
  assert.ok(at(1.55).dL >= 0.99, `1.55s 왼팔 dL=${at(1.55).dL}`);
  for (const t of [1.55, 1.60, 1.65, 1.70]) {
    assert.equal(at(t).dR, 1, `${t}s dR 홀드`);
    assert.ok(at(t).dL >= 0.99, `${t}s dL 홀드`);
  }
  assert.ok(at(1.75).dR < 1, "1.72s → 1.75s 부터 잔심이 풀린다");
  assert.ok(at(1.85).dR < 0.70 && at(1.85).dR > 0.50, `cancelAfter 1.85s 는 잔심이 풀려 중립으로 돌아가는 구간 (dR=${at(1.85).dR})`);
  assert.ok(at(2.15).dR === 0 && at(2.15).dL === 0, "2.15s 중립 복귀 완료");
});

// ============================================================
// 6) 기초 권법(basic_fist) → 기마쌍권(fist_horse_twin) 교체 (data/martial-arts.json)
// ============================================================
test("data/martial-arts.json: basic_fist 만 anim = { pack: core, family: fist_horse_twin, timeScale: 1 } — palm_strike 참조 6종·나머지 필드는 그대로", () => {
  const data = JSON.parse(read("../data/martial-arts.json"));
  // 2027-01-02 로드맵 21절 Batch A: 5대세가·사파 본진 7세력 무공 21종 추가 (91 → 112)
  // 2027-01-02 로드맵 21절 Batch B: 칠대·팔대세가·오악검파 7세력 무공 21종 추가 (112 → 133)
  // 2027-01-02 로드맵 21절 Batch D: 해남파·보타문 2세력 무공 6종 추가 (133 → 139)
  // 2027-01-02 Batch E: 혈교 흡혈장·혈제신법·혈해광폭공 3종 추가 (139 → 142)
  assert.equal(data.arts.length, 142, "무공 142종");
  const basic = data.arts.find((a: any) => a.id === "basic_fist");
  assert.ok(basic, "basic_fist 존재");
  assert.equal(basic.name, "기초 권법");
  assert.deepEqual(basic.anim, { pack: "core", family: "fist_horse_twin", timeScale: 1 }, "기초 권법 anim");
  // 이름·수치·설명 등 anim 외 필드 무변경
  assert.equal(basic.kind, "palm");
  assert.equal(basic.tier, "basic");
  assert.equal(basic.direction, "defense");
  assert.deepEqual(basic.bonusPerStage, { attack: 2, maxHp: 4 });
  assert.deepEqual(basic.balance, { speed: 1.0, energyCost: 1.0, learnDifficulty: 1 });
  // palm_strike 를 쓰는 6종(형의권·공동 산악권·스승의 기초장·소림 홍권·소림 나한권·북해빙장)은 anim 통째로 그대로
  const PALM6: Array<[string, number]> = [
    ["jianghu_xingyi_fist", 1.2], ["kongtong_mountain_fist", 0.9], ["master_basic_palm", 1.05],
    ["shaolin_hong_fist", 1.1], ["shaolin_arhat_fist", 1], ["bukhae_ice_palm", 1.05],
  ];
  for (const [id, ts] of PALM6) {
    const a = data.arts.find((x: any) => x.id === id);
    assert.deepEqual({ pack: a.anim.pack, family: a.anim.family, timeScale: a.anim.timeScale },
      { pack: "anims_palm", family: "palm_strike", timeScale: ts }, `${id} anim 보존`);
  }
  // 2027-01-02 Batch A: 황보세가 천왕권·금나파옥권이 공용 기마쌍권 클립(fist_horse_twin)을 재사용한다
  // (새 클립 0 — 기존 41클립 패밀리 재사용 원칙). palm_strike 참조도 6 → 8(황보 벽력신장·모용 두전성이).
  assert.deepEqual(data.arts.filter((a: any) => a.anim?.family === "fist_horse_twin").map((a: any) => a.id),
    ["basic_fist", "huangbo_cheonwang_fist", "huangbo_golden_fist"]);
  // 2027-01-02 Batch B: 숭산검파 상승 절기 숭산개비장이 palm_strike 를 재사용해 8 → 9.
  // 2027-01-02 Batch D: 보타문 입문 보타 연화장이 palm_strike 를 재사용해 9 → 10.
  assert.equal(data.arts.filter((a: any) => a.anim?.family === "palm_strike").length, 10);
});

test("resolveArtAnim(basic_fist): core 팩의 fist_horse_twin 을 family 로 집고(2연타 메타 보유), 미로드여도 같은 클립 폴백 — anims_palm 을 요청하지 않는다", () => {
  const data = JSON.parse(read("../data/martial-arts.json"));
  const basic = data.arts.find((a: any) => a.id === "basic_fist");
  // core 팩이 로드돼 있으면(hero-player 가 부팅 시 loadClipPack('core')) family 로 직행
  assert.deepEqual(resolveArtAnim(basic, { hasClip: (n: string) => n === "fist_horse_twin" }),
    { clip: "fist_horse_twin", source: "family", pack: "core", timeScale: 1, weapon: null });
  // 아직 레지스트리에 없어도 폴백 클립이 곧 같은 fist_horse_twin 이다
  assert.deepEqual(resolveArtAnim(basic, { hasClip: () => false }),
    { clip: "fist_horse_twin", source: "fallback", pack: "core", timeScale: 1, weapon: null });
  // 공용 클립 팩 core 는 anims_* 파일이 아니라 rig.js CORE_CLIP_PACK(shared_anims.gltf) 이다
  assert.equal(ANIM_PACK_FILES["core"], undefined, "core 는 ANIM_PACK_FILES 의 anims_* 팩이 아니다");
  assert.ok(gltf.animations.some((a: any) => a.name === "fist_horse_twin"), "core(shared_anims.gltf)에 fist_horse_twin 클립 존재");
  // family 로 잡히면 clip.userData = clipDefs 메타 → 정규화 2연타(0.80s 35% · 1.55s 65%) · cancelAfter 1.85s
  const twinMeta = gltf.extras.clipDefs.find((c: any) => c.name === "fist_horse_twin");
  const timing = normalizeClipTiming(twinMeta);
  assert.ok(timing, "fist_horse_twin 2연타 메타 정규화");
  assert.deepEqual(timing.hits.map((h: any) => h.t), [0.80, 1.55]);
  assert.deepEqual(timing.hits.map((h: any) => h.dmgRatio), [0.35, 0.65]);
  assert.equal(timing.cancelAfter, 1.85);
  assert.equal(timing.superArmor, true);
  assert.equal(timing.dodgeCancel, true);
});
