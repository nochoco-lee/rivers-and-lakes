// 고유 인물 9명 프로필 일원화 — 원본 data/unique-npc-profiles.json,
// 게임·코어 미러 동기화, 코드 표는 id 참조만, 프로필 없는 id 스폰 금지.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  UNIQUE_NPC_PROFILES, UNIQUE_NPC_PROFILES_EMBEDDED, uniqueNpcProfile,
  uniqueDisplayName, attachUniqueNpcProfile,
} from "../src/game/npc-profiles.js";
import { UNIQUE_NPC_PROFILES as CORE_PROFILES, uniqueNpcProfile as coreProfile }
  from "../src/core/unique-npc-profiles.ts";
import { MAGYO_LEADER } from "../src/core/magyo.ts";
import { STORY_CHARACTERS } from "../src/core/story.ts";
import { SAPA_MASTER_TEACHERS } from "../src/core/martial.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const data = JSON.parse(read("../data/unique-npc-profiles.json"));
const EXPECTED = [
  "magyo_leader", "story_seol_yeonhwa", "story_gu_mujin", "story_jeok_socheon",
  "poison_master_npc", "dart_master_npc", "black_master_npc",
  "river_master_npc", "sapa_master_npc",
];

test("고유 인물 9명 전원이 프로필 데이터에 정식 등록돼 있다", () => {
  assert.equal(data.schemaVersion, 1);
  assert.deepEqual(data.profiles.map((p: any) => p.id).sort(), [...EXPECTED].sort());
  for (const p of data.profiles) {
    assert.ok(p.name.length >= 2 && !/\s/.test(p.name), `${p.id} 이름`);
    assert.ok(p.title.length >= 2, `${p.id} 직함`);
    assert.ok(p.gender === "m" || p.gender === "f", `${p.id} gender`);
    assert.ok(Number.isInteger(p.age) && p.age >= 10 && p.age <= 100, `${p.id} 나이`);
    assert.ok(p.personality.length >= 2 && p.background.length >= 60, `${p.id} 성격·배경`);
    assert.ok(!/[{}]/.test(p.background), `${p.id} 배경 치환 자리 없음`);
    assert.deepEqual(Object.keys(p.stats).sort(),
      ["grit", "innerQi", "lightness", "martial", "medicine"], `${p.id} 5축`);
    for (const v of Object.values(p.stats) as number[])
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `${p.id} 능력치`);
    assert.ok(Array.isArray(p.relations) && p.relations.length >= 1, `${p.id} 인연`);
    for (const r of p.relations) assert.notEqual(r.targetId, p.id);
  }
  // 이름·배경 중복 0, 배경 끝문장 틀 반복 없음
  assert.equal(new Set(data.profiles.map((p: any) => p.name)).size, 9);
  assert.equal(new Set(data.profiles.map((p: any) => p.background)).size, 9);
  const endings = data.profiles.map((p: any) => p.background.split(". ").at(-1));
  assert.equal(new Set(endings).size, 9, "배경 끝문장 틀 반복 없음");
});

test("천마교주는 개인 이름·나이·별호를 가졌다", () => {
  const leader = uniqueNpcProfile("magyo_leader");
  assert.equal(leader.name, "천무극");
  assert.equal(leader.age, 58);
  assert.match(leader.epithet, /^천마\(.+\)$/);
  assert.equal(MAGYO_LEADER.name, "천무극");
  assert.equal(MAGYO_LEADER.title, leader.title);
  assert.match(MAGYO_LEADER.formerName, /천무극/);
});

test("게임·코어 미러가 데이터 원본과 동기화돼 있다", () => {
  assert.deepEqual(UNIQUE_NPC_PROFILES_EMBEDDED, data);
  assert.deepEqual(UNIQUE_NPC_PROFILES, data.profiles);
  assert.deepEqual(CORE_PROFILES, data.profiles);
  assert.equal(coreProfile("story_seol_yeonhwa")!.name, "설연화");
});

test("코드 표는 id 참조만 — 이름·직함은 프로필에서 온다", () => {
  for (const c of STORY_CHARACTERS) {
    const p = uniqueNpcProfile(c.npcId);
    assert.ok(p, `${c.npcId} 프로필 존재`);
    assert.equal(c.name, p.name);
    assert.equal(c.title, p.title);
  }
  for (const t of SAPA_MASTER_TEACHERS) {
    assert.ok(uniqueNpcProfile(t.npcId), `${t.npcId} 프로필 존재`);
    assert.equal(t.name, uniqueDisplayName(t.npcId));
  }
  assert.equal(uniqueDisplayName("poison_master_npc"), "독왕 구양독");
  assert.equal(uniqueDisplayName("sapa_master_npc"), "무명객");
  // 코드 표에 이름·직함 리터럴 정의가 남아 있지 않다
  for (const f of ["../src/game/story.js", "../src/core/story.ts",
                   "../src/game/martial.js", "../src/core/martial.ts",
                   "../src/game/magyo.js", "../src/core/magyo.ts"]) {
    const src = read(f);
    assert.ok(!/name: "(천마교주|설연화|구무진|적소천|독왕 구양독|비수객 유엽|흑도 거두 마삼도|수적 두목 강표|무명객)"/.test(src),
      `${f} 이름 리터럴 정의 없음`);
  }
});

test("프로필 없는 id로는 고유 인물 NPC를 세울 수 없다", () => {
  const npc: any = { id: "story_seol_yeonhwa" };
  assert.equal(attachUniqueNpcProfile(npc), true);
  assert.equal(npc.profile.name, "설연화");
  assert.equal(npc.age, 23);
  assert.equal(attachUniqueNpcProfile({ id: "no_such_unique" }), false);
  assert.equal(uniqueNpcProfile("no_such_unique"), null);
  // 스폰 지점이 프로필 부착을 거친다
  for (const f of ["../src/game/story.js", "../src/game/martial.js", "../src/game/magyo.js"])
    assert.match(read(f), /attachUniqueNpcProfile\(/, `${f} 스폰 시 프로필 부착`);
});
