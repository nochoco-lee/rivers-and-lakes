// tests/world-reactions.test.ts — 로드맵 17절 「살아 있는 강호 반응 AI · 현상금 소문 추리」
// 순수 규칙·대사 치환·josa·원형 슬롯·에스컬레이션 임계치·사파 도주/보복 타이머·현상금 소문 추리.
// 런타임 연동은 소스 계약 + 실게임 Playwright 검수(스크린샷)로 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore — 순수 JS 모듈
import {
  AWE, CROWD, JEONGPA, MURDER_FLEE, SAPA, WANTED_TRAITS,
  bountyRumorLine, chooseRumorTarget, crowdCategoryKey, crowdSlots,
  createCooldownGate, escalationStage, gateReady, gateUse, isProtectedVictim,
  isSapaMember, martialAweInfo, martialAweLine, pickReaction, reactionPool,
  sapaBossDelaySec, sapaFleeTriggered, wantedBountyReward, wantedTrait, worldReactionData,
} from "../src/game/world-reactions-core.js";
// @ts-ignore — 순수 JS 모듈
import { WORLD_REACTIONS_EMBEDDED } from "../src/game/world-reactions-data.js";
// @ts-ignore — 순수 JS 모듈 (PR #105 josa.js + 17절 조사 보정 헬퍼)
import {
  comitativeJosa, directionJosa, hasBatchim, josa, objectJosa, polishAfterWord,
  polishAfterWords, subjectJosa, topicJosa, withJosa,
} from "../src/game/josa.js";
// @ts-ignore — 순수 JS 모듈
import { isWantedBadgeTitle, nameplateSub, profileMap } from "../src/game/npc-profiles.js";
// @ts-ignore — 순수 JS 모듈
import { WANTED_SLOTS, emptyNpcLife, wantedIdentityForSlot } from "../src/game/npc-life.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));

const JSON_DATA = readJson("../data/world-reactions.json");
const ARTS = readJson("../data/martial-arts.json").arts;
const SECTS = readJson("../data/sects.json").sects;
const LAYOUTS = readJson("../data/hub-layouts.json").layouts;
const CATS = JSON_DATA.categories;

// ---------- 1. 데이터 ----------
test("world-reactions 데이터: 10카테고리 · 요청된 줄 수 · 내장 사본과 data 파일이 같다", () => {
  assert.deepEqual(Object.keys(CATS).sort(), [
    "bounty_rumor", "fight_crowd", "jeongpa_intervene", "jeongpa_warn",
    "martial_awe", "murder_flee", "sapa_boss_return", "sapa_flee",
    "sapa_swarm", "spar_watch",
  ]);
  assert.equal(CATS.bounty_rumor.length, 48);
  assert.equal(CATS.fight_crowd.length, 36);
  assert.equal(CATS.spar_watch.length, 36);
  assert.equal(CATS.murder_flee.length, 30);
  assert.equal(CATS.jeongpa_warn.length, 24);
  assert.equal(CATS.jeongpa_intervene.length, 24);
  assert.equal(CATS.sapa_swarm.length, 18);
  assert.equal(CATS.sapa_flee.length, 18);
  assert.equal(CATS.sapa_boss_return.length, 18);
  assert.deepEqual(Object.keys(CATS.martial_awe).sort(), ["common", "jeongpa", "magyo", "sapa"]);
  for (const k of ["common", "jeongpa", "magyo", "sapa"])
    assert.equal(CATS.martial_awe[k].length, 18, `martial_awe.${k}`);
  // 내장 사본(world-reactions-data.js) = data/world-reactions.json (동기화 고정)
  assert.deepEqual(WORLD_REACTIONS_EMBEDDED, JSON_DATA);
  assert.deepEqual(worldReactionData(), WORLD_REACTIONS_EMBEDDED);
  // 정직 메모: 템플릿에 {reward} 자리표시자는 없다 — 현상금 액수는 별도 필드(UI 덧붙임)로 보여 준다.
  assert.ok(!CATS.bounty_rumor.some((l: string) => l.includes("{reward}")));
  for (const l of CATS.bounty_rumor) {
    const phs = [...l.matchAll(/\{(\w+)\}/g)].map((m: any) => m[1]);
    for (const ph of phs) assert.ok(["target", "hub", "zone", "trait"].includes(ph), `알 수 없는 자리표시자 {${ph}}`);
  }
  // data.js 는 별도 모듈로 두어 무변경(정확한 바이트 수 테스트 보호)
  assert.ok(!read("../src/game/data.js").includes("world-reactions.json"));
});

test("픽: 모든 카테고리·martial_awe 4진영 대사가 비어 있지 않고 씨드에 대해 결정적이다", () => {
  for (const key of Object.keys(CATS)) {
    if (key === "martial_awe") {
      for (const camp of ["common", "jeongpa", "magyo", "sapa"]) {
        const a = pickReaction(key, "seed-1", { subkey: camp });
        const b = pickReaction(key, "seed-1", { subkey: camp });
        assert.ok(a.length > 4, `${key}.${camp}`);
        assert.equal(a, b, `${key}.${camp} 결정적`);
        assert.equal(reactionPool(key, camp).length, 18);
      }
    } else {
      const a = pickReaction(key, "seed-1");
      assert.equal(a, pickReaction(key, "seed-1"), `${key} 결정적`);
      assert.ok(reactionPool(key).includes(a), `${key} 풀 안의 대사`);
    }
  }
});

// ---------- 2. josa ----------
test("josa: 받침 판정과 조사 선택 (PR #105 josa.js API 그대로 + 확장 헬퍼)", () => {
  // PR #105 기본 API (늑대가 · 곰이 · 승냥이가 · 서울로)
  assert.equal(subjectJosa("늑대"), "가");
  assert.equal(subjectJosa("곰"), "이");
  assert.equal(subjectJosa("승냥이"), "가");
  assert.equal(subjectJosa("백곰"), "이");
  assert.equal(objectJosa("늑대"), "를");
  assert.equal(objectJosa("곰"), "을");
  assert.equal(topicJosa("호랑이"), "는");
  assert.equal(topicJosa("곰"), "은");
  assert.equal(comitativeJosa("소림사"), "와");
  assert.equal(comitativeJosa("곰"), "과");
  assert.equal(directionJosa("서울"), "로");
  assert.equal(directionJosa("집"), "으로");
  // 확장: 받침 판정 (한글 음절로 끝나지 않으면 null)
  assert.equal(hasBatchim("나한권"), true);
  assert.equal(hasBatchim("매화검법"), true);
  assert.equal(hasBatchim("소요보"), false);
  assert.equal(hasBatchim("홍등가"), false);
  assert.equal(hasBatchim("개방 골목"), true);
  assert.equal(hasBatchim("귀걸이"), false);
  assert.equal(hasBatchim("30냥"), true, "냥(ㅇ 받침)");
  assert.equal(hasBatchim("3"), null, "숫자는 판정 불가 → 받침 없는 쪽");
  assert.equal(hasBatchim(""), null);
  assert.equal(withJosa("나한권", "이/가"), "나한권이");
  assert.equal(withJosa("소요보", "이/가"), "소요보가");
  assert.equal(withJosa("매화검법", "을/를"), "매화검법을");
  assert.equal(withJosa("홍등가", "을/를"), "홍등가를");
  assert.equal(withJosa("안흥헌", "은/는"), "안흥헌은");
  assert.equal(withJosa("강해", "은/는"), "강해는");
  assert.equal(withJosa("소림사", "과/와"), "소림사와");
  assert.equal(withJosa("개방 골목", "으로/로"), "개방 골목으로");
  assert.equal(withJosa("홍등가", "으로/로"), "홍등가로");
  assert.equal(withJosa("서울", "으로/로"), "서울로", "ㄹ 받침은 로");
  assert.equal(josa("나한권", "이라는/라는"), "이라는");
  assert.equal(josa("강해", "이라는/라는"), "라는");
});

test("josa: 조사 보정 — 철랑가→철랑이·백호이라는→백호라는 (지시 예시) 및 받침 유무별 보정", () => {
  // 지시 예시: 받침 있는 이름(철랑) vs 받침 없는 이름(백호)
  assert.equal(polishAfterWord("철랑가 나타났다", "철랑"), "철랑이 나타났다");
  assert.equal(polishAfterWord("철랑를 보았다", "철랑"), "철랑을 보았다");
  assert.equal(polishAfterWord("철랑라는 흉수", "철랑"), "철랑이라는 흉수");
  assert.equal(polishAfterWord("철랑라니!", "철랑"), "철랑이라니!");
  assert.equal(polishAfterWord("백호이라는 자", "백호"), "백호라는 자");
  assert.equal(polishAfterWord("백호가 나타났다", "백호"), "백호가 나타났다");
  assert.equal(polishAfterWord("백호를 보았다", "백호"), "백호를 보았다");
  assert.equal(polishAfterWord("백호라니!", "백호"), "백호라니!");
  // 템플릿 치환(bounty_rumor)으로도 두 이름 모두 자연스럽다
  for (const name of ["철랑", "백호"]) {
    const hb = name === "철랑";
    for (let s = 0; s < 96; s++) {
      const l = bountyRumorLine({ targetName: name, hubName: "항주", zoneName: "홍등가", seed: `ex|${name}|${s}` }).line;
      if (hb) {
        assert.ok(!new RegExp(`${name}(가|를|는|와 |라니|라는|라[\\s!.?])`).test(l), `받침 이름 보정 실패: ${l}`);
      } else {
        assert.ok(!new RegExp(`${name}(이 |을 |은 |과 |이라는|이라니|이라[\\s!.?])`).test(l), `무받침 이름 보정 실패: ${l}`);
      }
    }
  }
  // 문장 중간 안쪽 낱말은 건드리지 않는다
  assert.equal(polishAfterWord("그가 말했다", "그"), "그가 말했다");
  // 다른 조사 보정 표본
  assert.equal(polishAfterWord("나한권가 틀림없소!", "나한권"), "나한권이 틀림없소!");
  assert.equal(polishAfterWord("나한권를 보다니", "나한권"), "나한권을 보다니");
  assert.equal(polishAfterWord("나한권라니!", "나한권"), "나한권이라니!");
  assert.equal(polishAfterWord("나한권요!", "나한권"), "나한권이요!");
  assert.equal(polishAfterWord("소요보라니!", "소요보"), "소요보라니!");
  assert.equal(polishAfterWord("소요보가 왔다", "소요보"), "소요보가 왔다");
  assert.equal(polishAfterWord("안흥헌라는 흉수", "안흥헌"), "안흥헌이라는 흉수");
  assert.equal(polishAfterWord("안흥헌가 왔다", "안흥헌"), "안흥헌이 왔다");
  assert.equal(polishAfterWord("강해라는 자", "강해"), "강해라는 자");
  assert.equal(polishAfterWord("홍등가이 유력해요", "홍등가"), "홍등가가 유력해요");
  assert.equal(polishAfterWord("홍등가을 수색했어요", "홍등가"), "홍등가를 수색했어요");
  assert.equal(polishAfterWord("홍등가으로", "홍등가"), "홍등가로");
  assert.equal(polishAfterWord("개방 골목로 빠졌다", "개방 골목"), "개방 골목으로 빠졌다");
  assert.equal(polishAfterWord("손에 굳은살이 박인 손랍니다", "손에 굳은살이 박인 손"),
    "손에 굳은살이 박인 손이랍니다");
  assert.equal(polishAfterWords("나한권가 매화검법를", ["매화검법", "나한권"]), "나한권이 매화검법을");
});

// ---------- 3. 구경꾼 원형 집결 ----------
test("crowdSlots: 6~9m 원형 부채꼴 분산 · 결정적 · 중심 둘레 유지", () => {
  const center = { x: 12, z: -7 };
  for (const count of [1, 3, 4, 6, 8]) {
    const a = crowdSlots(center, { count, seed: "wudang|12|-7" });
    const b = crowdSlots(center, { count, seed: "wudang|12|-7" });
    assert.deepEqual(a, b, "같은 시드 = 같은 슬롯");
    assert.equal(a.length, count);
    for (const s of a) {
      const d = Math.hypot(s.x - center.x, s.z - center.z);
      assert.ok(d >= CROWD.minDist && d <= CROWD.maxDist, `${count}명 슬롯 반경 ${d.toFixed(2)}m ∈ [6,9]`);
    }
    if (count >= 2) {
      // 이웃 슬롯 사이 각도 간격이 고르게 퍼져 있다 (한쪽에 몰리지 않음)
      const angs = a.map((s: any) => s.angle).sort((x: number, y: number) => x - y);
      const gaps = angs.map((ang: number, i: number) =>
        (i + 1 < count ? angs[i + 1] - ang : angs[0] + Math.PI * 2 - ang));
      const expected = (Math.PI * 2) / count;
      for (const g of gaps) assert.ok(Math.abs(g - expected) < 0.35, `각도 간격 ${g.toFixed(2)} ≈ ${expected.toFixed(2)}`);
    }
  }
  // 시드가 다르면 시작 각도가 달라진다
  const s1 = crowdSlots(center, { count: 4, seed: "a" })[0].angle;
  const s2 = crowdSlots(center, { count: 4, seed: "b" })[0].angle;
  assert.notEqual(s1, s2);
  // 실전 = fight_crowd, 친선 비무 = spar_watch
  assert.equal(crowdCategoryKey("fight"), "fight_crowd");
  assert.equal(crowdCategoryKey("spar"), "spar_watch");
  assert.equal(MURDER_FLEE.radius, 24);
});

// ---------- 4. 무공 목격 경악 ----------
test("martial_awe: 문파·무공명 치환 · 문파 접두 제거 · 기초 제외 · 전 무공에 잔여 placeholder 0", () => {
  let lines = 0;
  for (const art of ARTS) {
    const info = martialAweInfo(art, SECTS);
    if (!info.ok) {
      assert.equal(info.reason, "basic", `${art.id} 제외 사유`);
      continue;
    }
    assert.ok(["common", "jeongpa", "magyo", "sapa"].includes(info.camp), `${art.id} camp`);
    for (let s = 0; s < 18; s++) {
      const r = martialAweLine(art, SECTS, `${art.id}|${s}`);
      assert.ok(r.ok && r.line.length > 4, `${art.id} 대사`);
      assert.ok(!/[{}]/.test(r.line), `${art.id} 잔여 placeholder: ${r.line}`);
      assert.ok(r.line.includes(r.art), `${art.id} 무공명 포함`);
      assert.ok(r.line.includes(r.sect), `${art.id} 문파명 포함`);
      lines++;
    }
  }
  assert.ok(lines >= 108 * 18, `검사한 대사 ${lines}줄`);
  // 기초 무공은 경악 대상이 아니다
  for (const id of ["basic_fist", "basic_step", "samjae_sword", "master_basic_palm"]) {
    const art = ARTS.find((a: any) => a.id === id);
    assert.equal(martialAweInfo(art, SECTS).ok, false, `${id} 기초 제외`);
    assert.equal(martialAweLine(art, SECTS, "x").ok, false);
  }
  // 문파명이 무공명 앞에 겹쳐 붙지 않는다: "소림 나한권" → "나한권", 소림사 + 나한권
  const arhat = ARTS.find((a: any) => a.id === "shaolin_arhat_fist");
  const arhatInfo = martialAweInfo(arhat, SECTS);
  assert.equal(arhatInfo.sect, "소림사");
  assert.equal(arhatInfo.art, "나한권");
  assert.equal(arhatInfo.camp, "jeongpa");
  const arhatLine = martialAweLine(arhat, SECTS, "shaolin_arhat_fist|test").line;
  assert.ok(arhatLine.includes("소림사의") && arhatLine.includes("나한권"), arhatLine);
  assert.ok(!arhatLine.includes("소림 나한권"), "접두 중복 없음");
  // 진영별 martial_awe 하위 키
  assert.equal(martialAweInfo(ARTS.find((a: any) => a.id === "wudang_taiji_sword"), SECTS).camp, "jeongpa");
  assert.equal(martialAweInfo(ARTS.find((a: any) => a.id === "cheonma_qigong"), SECTS).camp, "magyo");
  assert.equal(martialAweInfo(ARTS.find((a: any) => a.id === "heukdo_dagger"), SECTS).camp, "sapa");
  const bagua = martialAweInfo(ARTS.find((a: any) => a.id === "jianghu_bagua_palm"), SECTS);
  assert.equal(bagua.camp, "common");
  assert.equal(bagua.sect, "강호");
  // 조사 보정: "나한권가" → "나한권이", "소요보" 같은 무받침 무공은 "가"
  for (let s = 0; s < 40; s++) {
    const l = martialAweLine(arhat, SECTS, `josa|${s}`).line;
    assert.ok(!/나한권(가|를|는|라니|요)/.test(l), `조사 보정 실패: ${l}`);
  }
});

// ---------- 5. 정파·일반인 에스컬레이션 ----------
test("정파 에스컬레이션: 경고(1) → 누적 피해 30·3타·행동불능이면 참전(2)", () => {
  assert.equal(escalationStage({ damage: 0, hits: 0 }), 0);
  assert.equal(escalationStage({ damage: 5, hits: 1 }), 1);
  assert.equal(escalationStage({ damage: 29, hits: 2 }), 1);
  assert.equal(escalationStage({ damage: 30, hits: 2 }), 2, "누적 피해 30 임계치");
  assert.equal(escalationStage({ damage: 10, hits: 3 }), 2, "연속 타격 3회");
  assert.equal(escalationStage({ damage: 5, hits: 1, victimDown: true }), 2, "행동불능/사망");
  assert.equal(JEONGPA.interveneDamage, 30);
  assert.equal(JEONGPA.interveneHits, 3);
  // 보호 대상(정파인·일반인) vs 제외(사파·악당·현상범·선공자)
  assert.equal(isProtectedVictim({ role: "commoner", job: "resident" }), true);
  assert.equal(isProtectedVictim({ role: "martial", job: "martial" }), true);
  assert.equal(isProtectedVictim({ role: "hero" }), true);
  assert.equal(isProtectedVictim({ role: "sapa", job: "sapa" }), false);
  assert.equal(isProtectedVictim({ role: "sapa", job: "wanted" }), false);
  assert.equal(isProtectedVictim({ role: "bandit" }), false);
  assert.equal(isProtectedVictim({ role: "commoner", aggressor: true }), false);
  assert.equal(isProtectedVictim({ role: "commoner", job: "bounty_hunter" }), false);
  assert.equal(isProtectedVictim({ role: "martial", faction: "sapa" }), false);
  // 사파 구성원
  assert.equal(isSapaMember({ role: "sapa", job: "sapa" }), true);
  assert.equal(isSapaMember({ role: "martial", faction: "sapa" }), true);
  assert.equal(isSapaMember({ role: "sapa", job: "wanted" }), false, "현상범은 사파 패거리 아님");
  assert.equal(isSapaMember({ role: "commoner" }), false);
  assert.equal(isSapaMember({ role: "sapa", downed: true }), false);
});

// ---------- 6. 사파 몰림·도주·보복 타이머 ----------
test("사파: 제압 2명 또는 50% 이상이면 잔당 도주 · 우두머리 delay 12~18초 결정적", () => {
  assert.equal(sapaFleeTriggered({ defeated: 1, total: 5 }), false);
  assert.equal(sapaFleeTriggered({ defeated: 2, total: 5 }), true, "2명 제압");
  assert.equal(sapaFleeTriggered({ defeated: 2, total: 6 }), true);
  assert.equal(sapaFleeTriggered({ defeated: 1, total: 2 }), true, "50% 제압");
  assert.equal(sapaFleeTriggered({ defeated: 1, total: 3 }), false);
  assert.equal(sapaFleeTriggered({ defeated: 0, total: 1 }), false);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < 200; i++) {
    const d1 = sapaBossDelaySec(`sapa_heukdo_1|2|5|${i}`);
    const d2 = sapaBossDelaySec(`sapa_heukdo_1|2|5|${i}`);
    assert.equal(d1, d2, "같은 시드 = 같은 타이머");
    assert.ok(d1 >= 12 && d1 <= 18, `보복 타이머 ${d1}초 ∈ [12,18]`);
    min = Math.min(min, d1); max = Math.max(max, d1);
  }
  assert.ok(min < 13.5 && max > 16.5, `타이머 분포 ${min}~${max}`);
  assert.equal(SAPA.bossMinions, 2);
  assert.equal(SAPA.fleeDefeatedMin, 2);
  assert.equal(SAPA.fleeRatio, 0.5);
  assert.ok(SAPA.bossHp > 100, "우두머리는 강하다");
});

// ---------- 7. 현상금 소문 추리 ----------
test("bounty_rumor: 6거점 실제 수배 이름·거점·구역·특징 치환 + 현상금 100~160냥 + 조사 보정", () => {
  const life = emptyNpcLife();
  for (const slot of WANTED_SLOTS) {
    const identity = wantedIdentityForSlot(life, slot.slotId, 0);
    assert.ok(identity, `${slot.slotId} 수배 정체성`);
    const layout = LAYOUTS.find((l: any) => l.id === slot.hubId);
    const zone = layout.zones.find((z: any) => z.kind === "alley").name;
    for (let s = 0; s < 24; s++) {
      const r = bountyRumorLine({
        targetName: identity.name, hubName: slot.hubName, zoneName: zone, seed: `${slot.slotId}|${s}`,
      });
      assert.ok(!/[{}]/.test(r.line), `잔여 placeholder: ${r.line}`);
      assert.ok(r.line.includes(identity.name), `이름 포함: ${r.line}`);
      assert.ok(r.line.includes(slot.hubName), `거점 포함: ${r.line}`);
      assert.ok(r.line.includes(zone), `구역 포함: ${r.line}`);
      assert.ok(r.line.includes(r.trait), `특징 포함: ${r.line}`);
      assert.ok(WANTED_TRAITS.includes(r.trait));
      assert.equal(r.reward, wantedBountyReward(identity.name));
      assert.ok(r.reward >= 100 && r.reward <= 160 && r.reward % 10 === 0, `현상금 ${r.reward}`);
    }
  }
  // 무받침 이름(강해)과 받침 이름(안흥헌) 조사가 모두 자연스럽다
  for (const [name, hub, zone] of [["강해", "항주", "홍등가"], ["안흥헌", "항주", "홍등가"], ["진소이", "성도", "초당 뒷골목"]]) {
    for (let s = 0; s < 48; s++) {
      const l = bountyRumorLine({ targetName: name, hubName: hub, zoneName: zone, seed: `j|${name}|${s}` }).line;
      const hb = hasBatchim(name);
      if (hb) assert.ok(!new RegExp(`${name}(가|를|는|와 |요)`).test(l), `받침 이름 조사: ${l}`);
      else assert.ok(!new RegExp(`${name}(이 |을 |은 |과 |이요)`).test(l), `무받침 이름 조사: ${l}`);
      assert.ok(!/홍등가(이|을|으로)/.test(l), `홍등가 조사: ${l}`);
    }
  }
  // 단서 특징은 명사구 — "{trait}인 자"가 "…자인 자"처럼 겹치지 않는다
  assert.ok(!bountyRumorLine({ targetName: "안흥헌", hubName: "항주", zoneName: "홍등가",
    trait: wantedTrait("안흥헌"), seed: "trait" }).line.includes("자인 자"));
  for (const t of WANTED_TRAITS) assert.ok(!/자인 자$/.test(t));
});

test("chooseRumorTarget: 현재 거점 수배범 우선 → 나머지는 커서 순환", () => {
  const targets = [
    { slotId: "hz_thief", hubId: "hangzhou", name: "A" },
    { slotId: "ly_thief", hubId: "luoyang", name: "B" },
    { slotId: "kf_thief", hubId: "kaifeng", name: "C" },
  ];
  assert.equal(chooseRumorTarget(targets, { hubId: "kaifeng", cursor: 0 }).name, "C");
  assert.equal(chooseRumorTarget(targets, { hubId: "kaifeng", cursor: 1 }).name, "A");
  assert.equal(chooseRumorTarget(targets, { hubId: "kaifeng", cursor: 2 }).name, "B");
  assert.equal(chooseRumorTarget(targets, { hubId: "kaifeng", cursor: 3 }).name, "C");
  assert.equal(chooseRumorTarget(targets, { hubId: "elsewhere", cursor: 0 }).name, "A");
  assert.equal(chooseRumorTarget([], { hubId: "x", cursor: 0 }), null);
});

// ---------- 8. 쿨다운 게이트 ----------
test("쿨다운 게이트: 무공 계열별 10초 · 전체 8초 — 중복 대사 방지", () => {
  const gate = createCooldownGate();
  assert.equal(gateReady(gate, "jeongpa", 0), true);
  gateUse(gate, "jeongpa", 0, AWE.cooldownSec, AWE.globalCooldownSec); // 0초 사용
  assert.equal(gateReady(gate, "jeongpa", 7.9), false, "계열 쿨다운");
  assert.equal(gateReady(gate, "magyo", 7.9), false, "전체 쿨다운 8초");
  assert.equal(gateReady(gate, "magyo", 8), true, "8초 뒤 다른 계열 가능");
  assert.equal(gateReady(gate, "jeongpa", 9.9), false);
  assert.equal(gateReady(gate, "jeongpa", 10), true, "10초 뒤 같은 계열 가능");
  gateUse(gate, "magyo", 8, AWE.cooldownSec, AWE.globalCooldownSec);
  assert.equal(gateReady(gate, "sapa", 15.9), false);
  assert.equal(gateReady(gate, "sapa", 16), true);
  assert.equal(AWE.cooldownSec, 10);
  assert.equal(AWE.globalCooldownSec, 8);
});

// ---------- 9. 이름표 배지 숨김 ----------
test("현상금 이름표 배지 숨김: 6거점 수배범 프로필은 title 보존·nameplateSub 공백(1줄 실명), 일반 프로필은 그대로", () => {
  let hidden = 0, normal = 0;
  for (const slot of WANTED_SLOTS) {
    const file = readJson(`../data/npc-profiles/${slot.hubId}.json`);
    const pm = profileMap(file.profiles);
    const p = pm.get(slot.slotId);
    assert.ok(p, `${slot.slotId} 프로필`);
    assert.ok(p.title.includes("현상수배범"), `${slot.slotId} 원본 직함 보존: ${p.title}`);
    assert.equal(isWantedBadgeTitle(p.title), true);
    assert.equal(nameplateSub(p), "", `${slot.slotId} 이름표 수배 배지 숨김`);
    for (const other of file.profiles) {
      const sub = nameplateSub(other);
      if (isWantedBadgeTitle(other.title)) { hidden++; assert.equal(sub, ""); }
      else { normal++; assert.equal(sub, other.title === other.name ? "" : other.title); }
    }
  }
  assert.equal(hidden, 6);
  assert.ok(normal > 500, `일반 이름표 ${normal}명 보존`);
  // 일반 직함은 건드리지 않는다
  assert.equal(nameplateSub({ name: "혜공", title: "방장 스님" }), "방장 스님");
  assert.equal(nameplateSub({ name: "진소이", title: "점소이" }), "점소이");
  assert.equal(nameplateSub(null), "");
  // hub-layout 은 무변경(PR #109 보호) — 기존 nameplateSub 호출을 그대로 쓴다
  const layout = read("../src/game/hub-layout.js");
  assert.ok(layout.includes("const sub = nameplateSub(prof);"));
  assert.ok(layout.includes('label(nameplateText(prof), prof.epithet ? "#ffe9a8" : "#fff", sub ? { sub } : null)'));
  // 머리 위 이름은 실명 그대로 (수배범 표시가 이름으로 새지 않는다)
  assert.ok(read("../src/game/npc-profiles.js").includes("isWantedBadgeTitle(sub)"));
});

// ---------- 10. 런타임 연동 계약 ----------
test("런타임 연동: sim·actions가 world-reactions 훅을 호출하고 5대 기둥 카테고리를 모두 쓴다", () => {
  const sim = read("../src/game/sim.js");
  const actions = read("../src/game/actions.js");
  const rt = read("../src/game/world-reactions.js");
  const core = read("../src/game/world-reactions-core.js");
  // sim: 매 틱 갱신 + 구경꾼/경고 접근 이동 + 참전 재판단 고정
  assert.ok(sim.includes('import { updateWorldReactions } from "./world-reactions.js";'));
  assert.ok(sim.includes("updateWorldReactions(dt);"));
  assert.ok(sim.includes("} else if (n.wrApproach) {"));
  assert.ok(sim.includes("} else if (n.wrGather) {"));
  assert.ok(sim.includes("n.wrCommitT = Math.max(0, (n.wrCommitT || 0) - npcDt);"));
  assert.ok(sim.includes("!(n.wrCommitT > 0)"));
  // actions: 타격·제압·무공 시전·객잔 소문 메뉴 훅
  assert.ok(actions.includes('from "./world-reactions.js"'));
  assert.ok(actions.includes("onWorldReactionStrike(n, dmg, { victimDown: n.hp <= 0 });"));
  assert.ok(actions.includes("onWorldReactionDown(n, opts);"));
  assert.ok((actions.match(/announceMartialAwe\(/g) || []).length >= 3, "방어·경공·공격 초식 모두");
  assert.ok(actions.includes("worldRumorMenuOptions(n, showMenu)"));
  // 10카테고리 문자열이 코어·런타임 어딘가에서 실제로 쓰인다
  const both = core + rt;
  for (const key of ["bounty_rumor", "fight_crowd", "spar_watch", "murder_flee", "martial_awe",
    "jeongpa_warn", "jeongpa_intervene", "sapa_swarm", "sapa_flee", "sapa_boss_return"])
    assert.ok(both.includes(`"${key}"`) || both.includes(`'${key}'`), `카테고리 ${key} 사용`);
  // 객잔 점소이·주인·길손 메뉴 + 활성 수배 대상 + 단서 기록
  assert.ok(rt.includes("isInnRumorNpc") && rt.includes("activeWantedTargets") && rt.includes("rumorNotes"));
  // ?v= 하드코딩 0건
  for (const f of ["josa.js", "world-reactions-core.js", "world-reactions-data.js", "world-reactions.js"]) {
    const src = read(`../src/game/${f}`);
    assert.ok(!/\?v=\d/.test(src), `${f} ?v= 하드코딩 0`);
  }
});

test("world-reactions 모듈은 THREE·DOM에 의존하지 않는 코어와 런타임으로 분리돼 있다", () => {
  const core = read("../src/game/world-reactions-core.js");
  const josa = read("../src/game/josa.js");
  for (const src of [core, josa]) {
    assert.ok(!/from "three"/.test(src));
    assert.ok(!/\bTHREE\./.test(src));
    assert.ok(!/document\.(getElementById|querySelector|createElement|body)/.test(src));
    assert.ok(!/\bwindow\./.test(src));
  }
  // 런타임은 코어의 순수 규칙을 재사용한다
  const rt = read("../src/game/world-reactions.js");
  assert.ok(rt.includes('from "./world-reactions-core.js"'));
  assert.ok(rt.includes("updateWorldReactions(dt)"));
});
