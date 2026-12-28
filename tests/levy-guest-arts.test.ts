// 사파 거점 징수와 세외 객원 무공(빙공·고독) 검증.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVIES, levyByCollector, levyQuote, levyNegotiation,
  levyRefusal, sanitizeLevies, emptyLevyRecord } from "../src/core/levy.ts";
import { validateMartialArts, teacherArtsForNpc, learnEligibility,
  permissionEligibility, permissionCost } from "../src/core/martial.ts";
import { validateNpcMenus, menuAllowed } from "../src/core/npc-menus.ts";

const read = (name: string) => JSON.parse(readFileSync(
  new URL(`../data/${name}`, import.meta.url), "utf8"));
const ctx = (over: any = {}) => ({ faction: "nangin", sectId: null,
  credit: 20, standing: 15, gold: 100, sectGrudge: 0, gameMin: 10000,
  record: emptyLevyRecord(), ...over });

test("징수: 세 거점 징수꾼과 값·면제·패", () => {
  assert.equal(LEVIES.length, 3);
  assert.equal(levyByCollector("nokrim_toll")?.name, "통행료");
  assert.equal(levyByCollector("heukdo_toll")?.name, "자릿세");
  assert.equal(levyByCollector("surochae_toll")?.name, "강세");
  const def = LEVIES[0];
  assert.ok(levyQuote(def, ctx({ faction: "jeongpa" })).gold >
    levyQuote(def, ctx({ faction: "sapa" })).gold, "정파가 더 비싸다");
  assert.equal(levyQuote(def, ctx({ sectId: "nokrim" })).gold, 0, "소속원 면제");
  assert.equal(levyQuote(def, ctx({ faction: "sapa", credit: 50 })).exempt, true);
  const paid = { ...emptyLevyRecord(), paidUntilGameMin: 11000 };
  assert.equal(levyQuote(def, ctx({ record: paid })).passActive, true);
  const menus = read("npc-menus.json");
  assert.deepEqual(validateNpcMenus(menus), []);
  assert.equal(menuAllowed("levy", { id: "nokrim_toll" }, menus.gates), true);
  assert.equal(menuAllowed("levy", { id: "nokrim_guard1" }, menus.gates), false,
    "징수 메뉴는 징수꾼 본인만");
});

test("징수: 흥정은 신용으로, 거부 대가는 하루 한 번, 세이브 정리", () => {
  const def = LEVIES[2];
  const rich = levyNegotiation(def, ctx({ credit: 60, standing: 40 }));
  assert.equal(rich.ok, true);
  assert.ok(rich.gold < levyQuote(def, ctx({ credit: 60, standing: 40 })).gold);
  assert.equal(levyNegotiation(def, ctx({ credit: 0, standing: -20 })).ok, false);
  assert.deepEqual(levyRefusal(ctx()), { sectGrudge: 2, creditLoss: 1, repeated: false });
  const again = { ...emptyLevyRecord(), refusedAtGameMin: 9900 };
  assert.equal(levyRefusal(ctx({ record: again })).repeated, true);
  const clean = sanitizeLevies({ nokrim: { paidUntilGameMin: 5, quoteGold: "x" },
    nowhere: { paidUntilGameMin: 5 }, heukdo: null });
  assert.deepEqual(Object.keys(clean), ["nokrim"]);
  assert.equal(clean.nokrim.quoteGold, 0);
});

test("세외 객원 무공: 빙공·고독 3단계와 지정 스승", () => {
  const data = read("martial-arts.json");
  assert.deepEqual(validateMartialArts(data), []);
  const guest = data.arts.filter((a: any) => a.guestTeachable);
  assert.equal(guest.length, 6);
  for (const sect of ["bukhae", "nanman"])
    assert.deepEqual(guest.filter((a: any) => a.sect === sect)
      .map((a: any) => a.sectStage), ["intro", "mid", "advanced"]);
  assert.ok(guest.filter((a: any) => a.sect === "nanman")
    .every((a: any) => a.taboo === "poison"), "고독은 독공 금기");
  const items = read("items.json").items;
  for (const a of guest)
    assert.ok(items.some((i: any) => i.id === a.manualItem &&
      i.effect?.manual === a.id), `${a.name} 비급`);
  const host = teacherArtsForNpc(
    { id: "bukhae_host", name: "지객 제자", role: "martial", job: "martial" },
    data.arts, { hubId: "bukhae" });
  assert.ok(host.some((a: any) => a.id === "bukhae_bingbaek_sword"));
  assert.ok(!host.some((a: any) => a.faction === "jeongpa" && a.tier === "common"),
    "빙궁 스승이 정파 공통 무공을 가르치지 않는다");
  const poisoner = teacherArtsForNpc(
    { id: "nanman_poisoner", name: "고독 술사", role: "martial", job: "pharmacist" },
    data.arts, { hubId: "nanman" });
  assert.equal(poisoner.filter((a: any) => a.guestTeachable).length, 3);
});

test("세외 객원 전수: 신용·하위 단계·단계별 허락값", () => {
  const arts = read("martial-arts.json").arts;
  const intro = arts.find((a: any) => a.id === "bukhae_hanbing_qigong");
  const mid = arts.find((a: any) => a.id === "bukhae_bingbaek_sword");
  const base = { playerFaction: "jeongpa" as const, standing: 20,
    sectGrudge: 0, sectId: "huashan", permissions: [], learned: {} };
  assert.equal(permissionEligibility(intro, { ...base, credit: 34 }).ok, false);
  assert.equal(permissionEligibility(intro, { ...base, credit: 35 }).ok, true,
    "다른 진영 소속도 세외 객원 허락은 신용으로 열린다");
  assert.equal(permissionEligibility(mid, { ...base, credit: 80 }).ok, false,
    "하위 단계 없이는 중급 허락 없음");
  assert.equal(permissionEligibility(mid, { ...base, credit: 80,
    learned: { bukhae_hanbing_qigong: { xp: 0 } } }).ok, true);
  assert.equal(permissionCost(intro), 100);
  assert.equal(permissionCost(mid), 200);
  // 허락이 있어도 하위 단계를 건너뛰어 정당하게 배울 수는 없다
  const skip = learnEligibility(mid, { sectId: "huashan", credit: 80,
    learned: {}, permissions: [mid.id], via: "teacher" });
  assert.equal(skip.ok, false);
  const ok = learnEligibility(mid, { sectId: "huashan", credit: 80,
    learned: { bukhae_hanbing_qigong: { xp: 0 } },
    permissions: [mid.id], via: "teacher" });
  assert.deepEqual([ok.ok, ok.permission, ok.stolen], [true, true, false]);
});
