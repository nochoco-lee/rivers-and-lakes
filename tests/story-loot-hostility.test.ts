// 주이야기 살수 처치·전리품이 범죄/거점 전체 적대로 번지는 버그 회귀 테스트
// (2026-12-28: 설연화를 노리는 살수를 죽이고 전리품을 주웠더니 개봉 전체 적대)
import test from "node:test";
import assert from "node:assert/strict";
import { isVillainNpc, commitCrime } from "../src/core/systems.ts";
import { createWorld } from "../src/core/state.ts";
import { witnessedCrimeReaction } from "../src/core/hostility.ts";
import { isVillainLootSource, lootPickupCrime, sanitizeLootDrops }
  from "../src/core/crime.ts";
import { armedAllowance } from "../src/core/armed.ts";

test("주이야기 살수(job=story_foe)는 역할이 바뀌어도 악당 판정", () => {
  assert.equal(isVillainNpc({ role: "bandit", job: "story_foe" }), true);
  // 재사용 NPC처럼 role이 martial로 남아 있어도 살수는 정당방위 대상
  assert.equal(isVillainNpc({ role: "martial", job: "story_foe" }), true);
  assert.equal(isVillainNpc({ role: "martial", job: "patrol" }), false);
  assert.equal(isVillainNpc({ role: "commoner" }), false);
});

test("살수 전리품 줍기는 절도가 아니다 (구 드롭 플래그 누락 포함)", () => {
  assert.equal(lootPickupCrime(isVillainLootSource(
    { villain: true, sourceName: "패를 노리는 살수" })), null);
  assert.equal(lootPickupCrime(isVillainLootSource(
    { sourceJob: "story_foe", sourceName: "맹 내부 살수" })), null);
  // 구 세이브: villain 플래그 없이 이름만 남은 드롭도 살수 출처면 정당
  assert.equal(lootPickupCrime(isVillainLootSource(
    { villain: false, sourceName: "패를 노리는 살수" })), null);
  const drops = sanitizeLootDrops([
    { id: "a", hubId: "kaifeng", x: 1, z: 2, gold: 20,
      sourceName: "패를 노리는 살수", expiresGameMin: 5000 },
    { id: "b", hubId: "kaifeng", x: 1, z: 2, gold: 20,
      sourceName: "개봉 상인", expiresGameMin: 5000 },
  ], 1000);
  assert.equal(drops[0].villain, true, "살수 드롭은 sanitize에서 악당으로 복원");
  assert.equal(drops[1].villain, false, "무고한 상인 전리품은 여전히 절도 대상");
  assert.equal(lootPickupCrime(isVillainLootSource(drops[1])), "THEFT");
});

test("악당 처치 목격은 세력 원한·경고·적대를 만들지 않는다", () => {
  for (const crime of ["KILLING", "ASSAULT", "THEFT"] as const) {
    const r = witnessedCrimeReaction(crime, "city", false, true);
    assert.equal(r.stage, 0, `${crime} 도시 단계`);
    assert.equal(r.sectGrudgeGain, 0, `${crime} 원한 없음`);
    assert.equal(r.elderAppears, false);
    const home = witnessedCrimeReaction(crime, "sect", true, true);
    assert.equal(home.stage, 0, `${crime} 본거지 단계`);
    assert.equal(home.sectGrudgeGain, 0);
  }
  // 무고한 피해자는 기존 반응 유지 (개봉=city 살인 목격은 경고+원한 30)
  const cityKill = witnessedCrimeReaction("KILLING", "city", false, false);
  assert.equal(cityKill.stage, 2);
  assert.equal(cityKill.sectGrudgeGain, 30);
});

test("살수 대상 폭행·살인·절도는 범죄 파이프라인을 타지 않는다", () => {
  const s = createWorld("nangin");
  const foe = s.npcs.find((n) => n.id === "bandit_01")!;
  foe.job = "story_foe";
  const standing = s.player.reputation.standing;
  for (const crime of ["ASSAULT", "KILLING", "THEFT"] as const)
    assert.deepEqual(commitCrime(s, crime, { victimId: foe.id }), []);
  assert.equal(s.traces.length, 0, "흔적 없음");
  assert.equal(s.player.reputation.standing, standing, "평판 하락 없음");
  assert.equal(s.bounty.amount, 0, "현상금 없음");
});

test("정당방위 전투 중 무장은 도시에서도 단속하지 않는다", () => {
  const base = { armed: true, inHub: true, hubFaction: "neutral",
    zoneKind: "orthodox", standing: 15 };
  assert.equal(armedAllowance(base).level, "warn", "평시 무장은 단속");
  assert.equal(armedAllowance({ ...base, inSelfDefense: true }).level,
    "free", "살수가 덤빈 전투 중은 단속 없음");
});
