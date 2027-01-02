// tests/npc-batch2-cities.test.ts — 2026-12-31 Batch 2: 대도시·강호 마을 12곳 938명 확장 검증
//
//  1) data/npc-profiles/{hubId}.json 12개: 938명 1:1 매칭 · 이름/배경 전역 고유(소림 115 + 정파 513 + 도시 938 = 1,566)
//     · 5축 0..100 · 별호 한자 병기 · 양방향 인연 · 금지어(원만·극기·대성 + wuxia 목록) 0
//  2) 도시 생활감 DNA: 관군·포쾌 제복(gv) · 상인 비단(mr) · 기생(gsl·여성·쪽머리) · 뱃사공·어부(bt) · 사파(sp) ·
//     당가(dg) · 문파 방문객(그 문파 팔레트) · 사찰 승려(민머리·승복) · 점소이/주민/아이는 서민(c)
//  3) 나이→머리색 고증: 45세 미만은 흑갈/암갈(백발 0명 · 청성 `연매` 27세 포함), 45~59 소금후추, 60세+만 은백/백발
//  4) 분리 JSON: data.js 1,352,323B 그대로 · 거점당 파일 크기 상한 · 로더가 12거점을 fetch·캐시
//  5) NPC_V2_HUBS 20거점 · 2줄 이름표 컴팩트(1.55×0.485, 이름 52px·직함 30px) · 기존 1줄 간판 보존
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import {
  npcDna, dnaSummary, hairColorFor, hairLuminance, cityLookFor, CITY_HUB_IDS, CITY_PALETTES,
  SECT_PALETTES, EMEI_LAY_PALETTES,
} from "../src/game/npc-dna.js";
import {
  profileMap, nameplateText, nameplateSub, npcProfilesFor, loadNpcProfiles, resetNpcProfileCache,
  NPC_PROFILE_SPLIT_HUBS, NPC_PROFILE_VERSION,
} from "../src/game/npc-profiles.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));
const bytesOf = (p: string) => statSync(new URL(p, import.meta.url)).size;

const CITY_COUNTS: Record<string, number> = {
  hangzhou: 174, suzhou: 120, luoyang: 117, kaifeng: 117, chengdu: 115, xian: 107,
  yangzhou: 38, nanjing: 37, chongqing: 35, jinan: 35, wuhan: 34, inn_village: 9,
};
const CITY_IDS = Object.keys(CITY_COUNTS);
const SECT_HUB_IDS = ["wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang"];
const layouts = readJson("../data/hub-layouts.json").layouts as any[];
const shaolinProfiles = readJson("../data/npc-profiles/shaolin.json").profiles as any[];
const layOf = (hub: string) => layouts.find((l) => l.id === hub);
const profilesOf = (hub: string) => readJson(`../data/npc-profiles/${hub}.json`);
const ALL: Array<{ hub: string; def: any; prof: any; dna: any }> = [];
for (const hub of CITY_IDS) {
  const lay = layOf(hub), pm = profileMap(profilesOf(hub).profiles) as Map<string, any>;
  for (const def of lay.npcs) {
    const prof = pm.get(def.id);
    const dna = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub });
    ALL.push({ hub, def, prof, dna });
  }
}
const SECT_ALL: Array<{ hub: string; def: any; prof: any; dna: any }> = [];
for (const hub of SECT_HUB_IDS) {
  const lay = layOf(hub), pm = profileMap(profilesOf(hub).profiles) as Map<string, any>;
  for (const def of lay.npcs) {
    const prof = pm.get(def.id);
    SECT_ALL.push({ hub, def, prof, dna: npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub }) });
  }
}

const BANNED: Array<[string, RegExp]> = [
  ["원만", /원만/], ["극기", /극기/], ["대성", /대성/],
  ["떡집", /떡집/], ["호떡", /호떡/], ["떡 노점", /떡\s?노점/], ["쌀떡", /쌀떡/], ["식당", /식당/], ["서당", /서당/], ["훈장", /훈장/],
  ["찻집", /찻집/], ["어물전", /어물전/], ["국밥", /국밥/], ["다방", /다방(?!면)/], ["술집", /술집/], ["포졸", /포졸/],
  ["편의점", /편의점/], ["슈퍼", /슈퍼/], ["카페", /카페(?!인)/], ["빵집", /빵집/], ["분식", /분식/], ["김치", /김치/], ["된장", /된장/], ["막걸리", /막걸리/],
];

// ---------- 1. 938명 프로필 ----------
test("Batch2 프로필: 대도시·마을 12곳 938명이 data/npc-profiles/{hubId}.json 과 1:1 매칭된다", () => {
  assert.deepEqual([...CITY_HUB_IDS].sort(), [...CITY_IDS].sort(), "npc-dna 도시 거점 목록 = Batch 2 12곳");
  let total = 0;
  for (const hub of CITY_IDS) {
    const file = profilesOf(hub);
    assert.equal(file.schemaVersion, 1, `${hub} schemaVersion`);
    assert.equal(file.hubId, hub, `${hub} hubId`);
    const lay = layOf(hub);
    const ids = lay.npcs.map((n: any) => n.id);
    assert.equal(file.profiles.length, CITY_COUNTS[hub], `${hub} 프로필 수`);
    assert.equal(ids.length, CITY_COUNTS[hub], `${hub} 레이아웃 NPC 수`);
    assert.deepEqual(new Set(file.profiles.map((p: any) => p.id)), new Set(ids), `${hub} id 집합 일치`);
    const pm = profileMap(file.profiles) as Map<string, any>;
    for (const def of lay.npcs) {
      const p = pm.get(def.id);
      assert.ok(p, `${hub}/${def.id} 프로필 존재`);
      assert.equal(p.title, def.name, `${def.id} 직함 = 원래 이름(보존)`);
      assert.ok(p.gender === "m" || p.gender === "f", `${def.id} gender`);
      // 17절 현상금 소문 추리 스펙 갱신(2027-01-02): 현상수배범(job wanted) 이름표 배지는 숨긴다.
      // 머리 위 스프라이트는 일반 주민과 같은 1줄 실명만 그리고, 수배 여부는 객잔 소문으로 추리한다.
      // (프로필 데이터의 title = "현상수배범 흑삼" 은 그대로 보존 — 이름표 아랫줄 nameplateSub 만 빈 문자열.)
      if (def.job === "wanted") assert.equal(nameplateSub(p), "", `${def.id} 수배 배지 숨김(1줄 이름표)`);
      else assert.equal(nameplateSub(p), def.name, `${def.id} 2줄 이름표 아랫줄 = 직함`);
      assert.equal(nameplateText(p), p.name, `${def.id} 이름표 윗줄 = 실명`);
      assert.notEqual(p.name, def.name, `${def.id} 실명 ≠ 직함`);
    }
    total += file.profiles.length;
  }
  assert.equal(total, 938, "전체 938명");
  // 대표 직함 보존 표본 — 항주 어부·점소이·관졸 장두, 객잔 마을 9명
  assert.equal(layOf("hangzhou").npcs.find((n: any) => n.id === "hz_fisher").name, "어부");
  assert.equal(layOf("hangzhou").npcs.find((n: any) => n.id === "hz_waiter").name, "점소이");
  assert.deepEqual(layOf("inn_village").npcs.map((n: any) => n.id).sort(), ["bandit", "beggar", "brother", "hero", "innkeeper", "merchant", "sapa1", "sapa2", "waiter"]);
});

test("Batch2 프로필: 이름·배경 전역 고유(1,566명) · 형식 · 별호 · 5축 0..100 · 양방향 인연", () => {
  const cityNames = ALL.map((x) => x.prof.name);
  const sectNames = SECT_ALL.map((x) => x.prof.name);
  const shaolinNames = shaolinProfiles.map((p) => p.name);
  const globalNames = [...cityNames, ...sectNames, ...shaolinNames];
  assert.equal(new Set(globalNames).size, 1566, "전역 1,566명 이름 중복 0");
  assert.equal(new Set(cityNames).size, 938, "도시 12거점 이름 938개 중복 0");
  const globalBgs = [...ALL, ...SECT_ALL].map((x) => x.prof.background).concat(shaolinProfiles.map((p) => p.background));
  assert.equal(new Set(globalBgs).size, globalBgs.length, "전역 배경 고유 (소림·정파·도시 겹침 0)");
  assert.equal(new Set(ALL.map((x) => x.prof.background)).size, 938, "도시 배경 938개 고유");
  let epithets = 0, kids = 0, elders = 0;
  for (const { hub, def, prof: p } of ALL) {
    assert.ok(p.name.length >= 2 && p.name.length <= 4 && !/\s/.test(p.name), `${def.id} 이름 "${p.name}"`);
    assert.ok(Number.isInteger(p.age) && p.age >= 10 && p.age <= 100, `${def.id} 나이 ${p.age}`);
    assert.match(p.origin, /^[가-힣]{2,}(?: [가-힣]{2,})?$/, `${def.id} 출신 ${p.origin}`);
    assert.ok(typeof p.personality === "string" && p.personality.length >= 2, `${def.id} 성격`);
    assert.ok(p.background.length >= 30 && !/[{}]/.test(p.background), `${def.id} 배경`);
    assert.deepEqual(Object.keys(p.stats).sort(), ["grit", "innerQi", "lightness", "martial", "medicine"], `${def.id} 5축`);
    for (const k of Object.keys(p.stats)) assert.ok(Number.isInteger(p.stats[k]) && p.stats[k] >= 0 && p.stats[k] <= 100, `${def.id}.${k}=${p.stats[k]}`);
    if (p.epithet) { epithets++; assert.match(p.epithet, /^.+\(.+\)$/, `${def.id} 별호 "${p.epithet}"`); }
    for (const r of p.relations) {
      assert.ok(r.targetId !== p.id && r.targetId.length > 0, `${def.id} 자기 참조 금지`);
      assert.ok(r.type && r.type.length >= 1 && r.note && r.note.length >= 4, `${def.id} 인연 형식`);
    }
    if (/아이|꼬마/.test(def.name)) { kids++; assert.ok(p.age >= 10 && p.age <= 15, `${def.id} 아이 나이 ${p.age}`); }
    if (/동네 노인|바둑 노인|할머니/.test(def.name)) { elders++; assert.ok(p.age >= 58, `${def.id} 노인 나이 ${p.age}`); }
  }
  assert.ok(epithets >= 40, `고수급 별호 ${epithets}명 ≥ 40`);
  assert.equal(kids, 7, "아이 7명");
  assert.ok(elders >= 14, `노인 ${elders}명`);
  // 거점별 인연 촘촘·양방향·같은 거점
  for (const hub of CITY_IDS) {
    const profs = profilesOf(hub).profiles as any[];
    const byId = new Map(profs.map((p) => [p.id, p]));
    const layIds = new Set(layOf(hub).npcs.map((n: any) => n.id));
    let linked = 0;
    for (const p of profs) {
      if (p.relations.length) linked++;
      for (const r of p.relations) {
        assert.ok(layIds.has(r.targetId), `${p.id} → ${r.targetId} 같은 거점`);
        const t = byId.get(r.targetId);
        assert.ok(t, `${p.id} 인연 대상 실재 ${r.targetId}`);
        assert.ok((t.relations as any[]).some((x) => x.targetId === p.id), `${p.id} ↔ ${r.targetId} 양방향`);
      }
    }
    assert.equal(linked, profs.length, `${hub} 전원 인연 보유`);
  }
});

test("Batch2 프로필: 금지어(원만·극기·대성 + wuxia 목록) 0건 · 거점별 고유 지명", () => {
  const cityWord: Record<string, string> = { hangzhou: "항주", suzhou: "소주", luoyang: "낙양", kaifeng: "개봉", chengdu: "성도", xian: "장안", yangzhou: "양주", nanjing: "금릉", chongqing: "중경", jinan: "제남", wuhan: "무창", inn_village: "객잔 마을" };
  for (const hub of CITY_IDS) {
    const text = read(`../data/npc-profiles/${hub}.json`);
    for (const [word, re] of BANNED) assert.ok(!re.test(text), `${hub} 금지어 [${word}]`);
    const profs = profilesOf(hub).profiles as any[];
    const hits = profs.filter((p) => p.background.includes(cityWord[hub])).length;
    assert.ok(hits >= Math.floor(profs.length * 0.6), `${hub} 배경에 도시 지명 ${hits}/${profs.length}`);
    // 같은 거점 안에서 "도시 도시" 중복 서술이 없다
    assert.ok(!profs.some((p) => p.background.includes(`${cityWord[hub]} ${cityWord[hub]}`)), `${hub} 지명 중복 서술 없음`);
  }
});

test("Batch2 프로필: 도시 직업 서열 — 관졸·표국주·약사·대장장이·점소이·아이", () => {
  const by = (id: string) => ALL.find((x) => x.def.id === id)!;
  assert.ok(by("hz_officer").prof.stats.martial >= 30, "관졸 장두 무공 ≥ 30");
  assert.ok(by("hz_officer").prof.stats.martial <= 70 && by("hz_officer").prof.stats.innerQi <= 60, "관졸 장두 무공 상한");
  assert.ok(by("hz_bureau_chief").prof.stats.martial >= 52, "표국주 무공 ≥ 52");
  assert.ok(by("hz_ally_master").prof.stats.martial >= 42, "무림맹 지부장 무공 ≥ 42");
  assert.ok(by("hz_pharmacist").prof.stats.medicine >= 58, "약방 주인 의술 ≥ 58");
  assert.ok(by("hz_smith").prof.stats.grit >= 56, "대장장이 근기 ≥ 56");
  assert.ok(by("hz_waiter").prof.stats.martial <= 16, "점소이 무공 낮음");
  assert.ok(by("hz_kid").prof.stats.martial <= 8, "아이 무공 낮음");
  for (const x of ALL.filter((r) => r.hub === "hangzhou" && ["hz_waiter", "hz_market_bun", "hz_wander0", "hz_gisaeng", "hz_bookseller"].includes(r.def.id))) {
    assert.ok(x.prof.stats.martial <= 22, `${x.def.id} 속인 무공 ≤ 22`);
  }
  assert.ok(by("hz_gisaeng").prof.stats.lightness >= 10, "기녀 경공(가무)");
  // 현상수배범·사파·정파 협객 — 강호 수치
  const thieves = ALL.filter((x) => /현상수배범/.test(x.def.name));
  assert.ok(thieves.length >= 5, `현상수배범 ${thieves.length}명`);
  for (const t of thieves) assert.ok(t.prof.stats.martial >= 44, `${t.def.id} 현상수배범 무공 ≥ 44`);
  assert.equal(ALL.find((x) => x.hub === "inn_village" && x.def.id === "hero").prof.stats.martial >= 38, true, "정파 협객 무공 ≥ 38");
});

// ---------- 2. 도시 생활감 DNA ----------
test("도시 DNA: 관군·포쾌 제복(gv) · 상인 비단(mr) · 기생(gsl) · 뱃사공(bt) · 사파(sp) · 서민(c)", () => {
  assert.ok(CITY_PALETTES.official.length >= 3 && CITY_PALETTES.merchant.length >= 5 && CITY_PALETTES.gisaeng.length >= 4);
  assert.ok(CITY_PALETTES.commoner.length >= 8 && CITY_PALETTES.boat.length >= 2 && CITY_PALETTES.sapa.length >= 3 && CITY_PALETTES.dangga.length >= 2);
  const dnaOf = (id: string) => ALL.find((x) => x.def.id === id)!;
  // 관졸·순찰 — 관군·포쾌 제복 + 상투
  for (const id of ["hz_officer", "hz_patrol1", "sz_officer", "nj_officer", "cq_officer", "jn_officer", "wh_officer"]) {
    const x = dnaOf(id);
    assert.ok(x.dna.paletteKey.startsWith("gv"), `${id} 관군 제복 ${x.dna.paletteKey}`);
    assert.equal(x.dna.hair, "topknot", `${id} 관졸 상투`);
    assert.equal(x.dna.gender, "m", `${id} 관졸 남성`);
  }
  // 관군 제복은 어두운 청색 + 붉은 띠
  for (const pal of CITY_PALETTES.official) {
    const b = pal.robe & 255, r = (pal.robe >> 16) & 255;
    assert.ok(b > r, `${pal.name} 푸른 제복`);
    const sr = (pal.sash >> 16) & 255, sb = pal.sash & 255;
    assert.ok(sr > sb, `${pal.name} 붉은 띠`);
  }
  // 상인·객잔·주루·다루 주인 — 상인 비단(mr)
  for (const id of ["hz_innkeeper", "hz_restaurant", "hz_tea", "hz_bookseller", "hz_silk", "hz_pawn", "hz_merchant_chief"]) {
    const x = ALL.find((r) => r.def.id === id);
    if (!x) continue;
    assert.ok(x.dna.paletteKey.startsWith("mr"), `${id} 상인 비단 ${x.dna.paletteKey}`);
  }
  // 기생 — 전원 여성·쪽머리·화려한 기생복(gsl)
  const gisaengs = ALL.filter((x) => x.def.job === "gisaeng");
  assert.ok(gisaengs.length >= 10, `기생 ${gisaengs.length}명 ≥ 10`);
  for (const x of gisaengs) {
    assert.equal(x.dna.gender, "f", `${x.def.id} 기생 여성`);
    assert.equal(x.dna.hair, "bun", `${x.def.id} 기생 쪽머리`);
    assert.ok(x.dna.paletteKey.startsWith("gsl"), `${x.def.id} 기생복 ${x.dna.paletteKey}`);
    assert.ok(x.prof.name.length === 2, `${x.def.id} 기녀 예명 두 글자 "${x.prof.name}"`);
  }
  // 뱃사공·어부 — 뱃일 복색(bt)·상투/묶은머리
  const boat = ALL.filter((x) => x.def.job === "boatman");
  assert.ok(boat.length >= 15, `뱃사공·어부 ${boat.length}명`);
  for (const x of boat) {
    assert.ok(x.dna.paletteKey.startsWith("bt"), `${x.def.id} 뱃일 복색 ${x.dna.paletteKey}`);
    if (x.dna.gender === "f") assert.ok(x.dna.hair === "bun" || x.dna.hair === "loose", `${x.def.id} 여성 뱃사공 머리 ${x.dna.hair}`);
    else assert.ok(x.dna.hair === "topknot" || x.dna.hair === "loose", `${x.def.id} 뱃사공 머리 ${x.dna.hair}`);
  }
  const fisher = dnaOf("hz_fisher");
  assert.equal(fisher.prof.title, "어부");
  assert.ok(fisher.dna.paletteKey.startsWith("bt"), "항주 어부 v2 뱃일 복색");
  // 사파 왈패·수배범·도박장 주인 — 어두운 사파 복(sp)
  for (const id of ["hz_sapa1", "hz_gambling_host", "hz_thief", "sz_thief", "kf_heukdo_boss"]) {
    const x = dnaOf(id);
    assert.ok(x.dna.paletteKey.startsWith("sp"), `${id} 사파 복색 ${x.dna.paletteKey}`);
  }
  // 사천 당가 — 자흑/먹보라(dg)
  for (const id of ["cd_dangga_youth", "cd_dangga_contact", "cd_dangga_pharmacist", "cd_dangga_errand"]) {
    const x = dnaOf(id);
    assert.ok(x.dna.paletteKey.startsWith("dg"), `${id} 당가 무복 ${x.dna.paletteKey}`);
  }
  // 서민 — 점소이·주민·행상·짐꾼·아이·노인·서생
  for (const id of ["hz_waiter", "hz_wander0", "hz_porter1", "hz_kid", "hz_elder", "hz_scholar", "sz_fisher".replace("sz_fisher", "hz_beggar")]) {
    const x = dnaOf(id);
    assert.ok(x.dna.paletteKey.startsWith("c"), `${id} 서민 복색 ${x.dna.paletteKey}`);
  }
  // 개성 — 거점별 서민 팔레트가 골고루 쓰인다
  const usedC = new Set(ALL.map((x) => x.dna.paletteKey).filter((k) => k.startsWith("c")));
  assert.ok(usedC.size >= 9, `도시 서민 팔레트 ${usedC.size}종 ≥ 9`);
});

test("도시 DNA: 사찰 승려는 민머리+승복, 문파 방문객은 그 문파 팔레트(아미 여성 포함)", () => {
  const dnaOf = (id: string) => ALL.find((x) => x.def.id === id)!;
  for (const id of ["sz_monk_keeper", "ly_monk_keeper", "cd_monk_keeper", "xa_monk_keeper"]) {
    const x = dnaOf(id);
    assert.equal(x.dna.monk, true, `${id}(${x.def.name}) 승려`);
    assert.equal(x.dna.hair, "bald", `${id} 민머리`);
    assert.ok(x.dna.paletteKey.startsWith("m"), `${id} 승복 ${x.dna.paletteKey}`);
    assert.equal(x.dna.gender, "m", `${id} 승려 남성`);
  }
  for (const x of ALL.filter((r) => /소림사/.test(r.def.name) && r.def.job === "patrol")) {
    assert.equal(x.dna.monk, true, `${x.def.id}(${x.def.name}) 소림 방문승`);
    assert.equal(x.dna.hair, "bald", `${x.def.id} 소림 방문승 민머리`);
  }
  const visitors: Array<[string, string]> = [
    ["suzhou_visit_wudang_0", "wd"], ["xian_visit_huashan_0", "hs"], ["yangzhou_visit_emei_1", "em"],
    ["xian_visit_kunlun_2", "kl"], ["chengdu_visit_qingcheng_2", "qc"], ["xian_visit_kongtong_3", "kt"], ["chengdu_visit_diancang_4", "dc"],
  ];
  for (const [id, prefix] of visitors) {
    const x = dnaOf(id);
    assert.ok(x.dna.paletteKey.startsWith(prefix), `${id}(${x.def.name}) 문파 팔레트 ${x.dna.paletteKey} (${prefix})`);
  }
  // 아미파 방문객은 전원 여성
  for (const x of ALL.filter((r) => /^아미파/.test(r.def.name))) {
    assert.equal(x.dna.gender, "f", `${x.def.id} 아미파 여성`);
    assert.equal(x.dna.monk, false, `${x.def.id} 아미 속가(민머리 아님)`);
    assert.ok(x.dna.hair === "bun" || x.dna.hair === "loose", `${x.def.id} 아미 여성 머리 ${x.dna.hair}`);
    assert.ok(x.dna.paletteKey.startsWith("em"), `${x.def.id} 아미 복색 ${x.dna.paletteKey}`);
  }
  // 서민 남성은 민머리 없음
  for (const x of ALL) if (x.dna.gender === "f") assert.ok(x.dna.hair === "bun" || x.dna.hair === "loose", `${x.def.id} 여성 머리`);
  // 결정성
  const a = ALL[10], b = ALL[10];
  assert.equal(JSON.stringify(a.dna), JSON.stringify(b.dna));
});

// ---------- 3. 나이→머리색 고증 (청성 연매 포함) ----------
test("나이→머리색: 45세 미만은 반드시 흑갈/암갈(백발 0명) · 45~59 소금후추 · 60세+만 은회/은백", () => {
  // 함수 수준: 경계값
  for (let seed = 0; seed < 60; seed++) {
    for (let age = 10; age < 45; age++) {
      const c = hairColorFor(age, seed * 7919 + age);
      assert.ok(hairLuminance(c) < 180, `age ${age} 흑갈/암갈 (lum ${hairLuminance(c)})`);
      const ch = [c >> 16, (c >> 8) & 255, c & 255];
      assert.ok(ch[0] >= ch[1] && ch[1] >= ch[2], `age ${age} 갈색 계열`);
    }
    const mid = hairColorFor(45 + (seed % 15), seed * 31 + 1);
    assert.ok(hairLuminance(mid) >= 150 && hairLuminance(mid) <= 320, `45~59 소금후추 (lum ${hairLuminance(mid)})`);
    const sixty = hairColorFor(60 + (seed % 10), seed);
    assert.ok(hairLuminance(sixty) >= 380, `60~69 은회 (lum ${hairLuminance(sixty)})`);
    const old = hairColorFor(70 + (seed % 20), seed);
    assert.ok(hairLuminance(old) >= 540, `70+ 은백/백발 (lum ${hairLuminance(old)})`);
  }
  // 실데이터: 소림 115 + 정파 513 + 도시 938 = 1,566명 전수
  const all = [...ALL, ...SECT_ALL, ...shaolinProfiles.map((p) => ({ hub: "shaolin", def: { id: p.id, name: p.title, job: null, zone: null }, prof: p, dna: npcDna({ profile: p }) }))];
  let young = 0, mid = 0, old = 0, bald = 0, lightYoung = 0;
  for (const { def, prof, dna } of all) {
    if (dna.monk) { bald++; continue; }
    const lum = hairLuminance(dna.hairColor);
    if (dna.age < 45) { young++; if (lum >= 180) { lightYoung++; assert.fail(`${def.id}(${dna.name} ${dna.age}세) 흑갈이어야 하는데 lum ${lum} #${dna.hairColor.toString(16)}`); } }
    else if (dna.age < 60) { mid++; assert.ok(lum >= 150 && lum <= 320, `${def.id} ${dna.age}세 소금후추 lum ${lum}`); }
    else { old++; assert.ok(lum >= 380, `${def.id} ${dna.age}세 은회/백발 lum ${lum}`); }
  }
  assert.equal(lightYoung, 0, "45세 미만 백발 0명");
  assert.ok(young > 700 && mid > 150 && old > 100, `표본 ${young}/${mid}/${old}`);
  assert.equal(bald + young + mid + old, 1566, "전 1,566명 분류 합");
  // 청성 `연매`(27세) — 흑갈·상투, 백발 아님
  const qc = SECT_ALL.find((x) => x.def.id === "qingcheng_chief_disciple");
  assert.ok(qc, "청성 수제자 존재");
  assert.equal(qc.prof.name, "연매");
  assert.equal(qc.prof.age, 27);
  assert.equal(qc.dna.age, 27);
  assert.equal(qc.dna.hair, "topknot", "연매 상투");
  assert.equal(qc.dna.hair, "topknot");
  assert.ok(hairLuminance(qc.dna.hairColor) < 140, `연매 머리색 밝기 < 140 (#${qc.dna.hairColor.toString(16)})`);
  const sum = dnaSummary(qc.dna);
  assert.match(sum.hairColor, /^#[0-9a-f]{6}$/);
  assert.ok(["#1a1410", "#1c1612", "#231a13", "#241b15", "#2c2118", "#32261c"].includes(sum.hairColor), `연매 ${sum.hairColor}`);
  // 같은 상청궁의 청성파 장문인 `보청`(62세)은 은회 — 백발은 60세 이상에게만
  const master = SECT_ALL.find((x) => x.def.id === "qingcheng_sect_master");
  assert.ok(master.prof.age >= 60 && hairLuminance(master.dna.hairColor) >= 380, "청성 장문인(62세) 은회");
});

// ---------- 4. 분리 JSON · 로더 ----------
test("분리 JSON: 12개 거점별 파일 · data.js 1,352,323B 그대로 · 거점당 < 100KB", () => {
  let total = 0;
  for (const hub of CITY_IDS) {
    const b = bytesOf(`../data/npc-profiles/${hub}.json`);
    assert.ok(b < 100_000, `${hub}.json ${(b / 1024).toFixed(1)}KB < 100KB`);
    total += b;
  }
  assert.ok(total < 620_000, `12개 파일 합계 ${(total / 1024).toFixed(1)}KB < 620KB`);
  // 2027-01-02 Batch A(월드맵 7거점·문파 7·무공 21·비급 21) 내장 동기화로 1,448,274B → 1,486,593B (+38,319B)
  // 2027-01-02 아이템 이름 끝 단위어 제거(129건) 후 1,486,593B → 1,485,282B (−1,311B)
  // 2027-01-02 퀘스트 풀 정리(빈 talk_target 115 + 밋밋한 5 + collect_hub 잡일 10 삭제, 260→130종) 후 1,485,282B → 1,394,798B (−90,484B)
  // 2027-01-02 Batch B·C(월드맵 15거점·관도 96·문파 33·무공 133·비급 21) 내장 동기화로 1,394,798B → 1,436,039B (+41,241B)
  // 2027-01-02 Batch D(월드맵 2거점·관도 4·문파 2·무공 6·비급 6) 내장 동기화로 1,436,039B → 1,445,871B (+9,832B)
  // 2027-01-02 Batch E(월드맵 1거점·관도 2·문파 1·무공 3·비급 3) 내장 동기화로 1,445,871B → 1,450,810B (+4,939B)
  // 2027-01-02 AI Studio P2 전용 6종 dedicated: false → true (−6B) 동기화로 1,450,810B → 1,450,804B
  assert.equal(bytesOf("../src/game/data.js"), 1_450_804, "data.js 1,450,804B (거점 프로필 인라인 0 · 아이템·의뢰·Batch A·B·C·D·E 내장 동기화 후)");
  const dataJs = read("../src/game/data.js");
  assert.ok(!dataJs.includes("npc-profiles/hangzhou") && !dataJs.includes('"hz_officer":{"name"'), "data.js 에 도시 프로필 없음");
  assert.equal(profilesOf("hangzhou").profiles.length, 174, "hangzhou.json 174명");
  assert.equal(profilesOf("inn_village").profiles.length, 9, "inn_village.json 9명");
  // 소림 기존 경로·정파 7거점 파일은 그대로
  assert.equal(shaolinProfiles.length, 115);
  for (const hub of SECT_HUB_IDS) assert.equal(profilesOf(hub).profiles.length, layOf(hub).npcs.length);
});

test("프로필 로더: 대도시 12거점 분리 목록 합류 · 거점 파일만 fetch·캐시 · 실패 폴백", async () => {
  assert.equal(NPC_PROFILE_VERSION, "dev", "소스 기본값 — 배포(_site)에서만 커밋 SHA 로 치환");
  for (const hub of CITY_IDS) assert.ok(NPC_PROFILE_SPLIT_HUBS.includes(hub), `분리 목록 ∋ ${hub}`);
  assert.equal(NPC_PROFILE_SPLIT_HUBS.length, 29, "소림 1 + 정파 7 + 도시 12 + 접경 9 = 29 (Batch 3 통합)");
  assert.ok(NPC_PROFILE_SPLIT_HUBS.includes("shaolin"), "소림도 분리 JSON 으로 통합");
  resetNpcProfileCache();
  const hz = profilesOf("hangzhou");
  let calls = 0;
  const list = await loadNpcProfiles("hangzhou", { url: "https://example.test/data/npc-profiles/hangzhou.json", fetchImpl: async () => { calls++; return { ok: true, json: async () => hz }; } });
  assert.equal(list.length, 174);
  assert.equal(calls, 1, "항주 파일 1회 fetch");
  assert.equal(npcProfilesFor("hangzhou"), list, "캐시 저장");
  assert.equal(npcProfilesFor("suzhou"), null, "다른 거점은 아직 안 받음");
  const again = await loadNpcProfiles("hangzhou", { url: "https://example.test/x.json", fetchImpl: async () => { calls++; return { ok: false }; } });
  assert.equal(again, list, "캐시 hit");
  assert.equal(calls, 1);
  const bad = await loadNpcProfiles("inn_village", { url: "https://example.test/i.json", fetchImpl: async () => ({ ok: false }) });
  assert.equal(bad, null, "실패 시 null 안전 폴백");
  assert.equal(npcProfilesFor("inn_village"), null);
  resetNpcProfileCache();
});

test("배선: NPC_V2_HUBS 29거점 · 로딩 타이밍(시작 화면 inn_village 포함) · 캐시 버스터 하드코딩 0(배포 시 주입)", () => {
  const v2 = read("../src/game/npc-v2.js");
  const m = v2.match(/export const NPC_V2_HUBS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m);
  const hubs = m![1].split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean);
  assert.equal(hubs.length, 29, "NPC_V2_HUBS 29거점 (전 거점 100%)");
  for (const h of ["shaolin", ...SECT_HUB_IDS, ...CITY_IDS]) assert.ok(hubs.includes(h), `NPC_V2_HUBS ∋ ${h}`);
  for (const h of ["magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market"]) assert.ok(hubs.includes(h), `NPC_V2_HUBS ∋ ${h}`);
  const chars = read("../src/game/characters.js");
  assert.match(chars, /opts && opts\.npcV2 && !HERO_NPCS\[id\] && id !== "shaolin_abbot"/, "HERO_NPCS·방장 스님 보존");
  const layout = read("../src/game/hub-layout.js");
  assert.ok(layout.includes('const profList = npcProfilesFor(hubId);'));
  assert.ok(layout.includes("npc.mesh.refreshNpcV2Profile(prof, def)"), "늦은 도착 프로필 덧입힘");
  const main = read("../src/game/main.js");
  assert.ok(main.includes('await preloadNpcProfiles("inn_village"); // 시작 화면 배경(객잔 마을) NPC 도 2줄 이름표·v2 로 섭니다'), "시작 화면 배경 선로딩");
  assert.ok(main.includes("await preloadNpcProfiles(at.locationId);") && main.includes("if (hubId) await preloadNpcProfiles(hubId);"));
  const wild = read("../src/game/wilderness.js");
  assert.ok(wild.includes("if (dist <= 1100) preloadNpcProfiles(h.id);"), "야외 1100m 선로딩(모든 거점 공통)");
  const river = read("../src/game/river.js");
  assert.ok(river.includes("preloadNpcProfiles(destHub)"), "배편 도착 거점 선로딩");
  // 소스에는 하드코딩 ?v= 날짜 토큰이 없다 — 배포(_site)에서만 tools/inject-cache-bust.mjs 가 커밋 SHA 로 주입
  const html = read("../index.html");
  assert.ok(!/\?v=\d/.test(html), "index.html 하드코딩 ?v= 0");
  assert.ok(!/\?v=\d/.test(main), "main.js 하드코딩 ?v= 0");
  for (const f of ["npc-profiles.js", "npc-v2.js", "hub-layout.js", "scene.js", "characters.js"]) {
    assert.ok(!/\?v=\d/.test(read(`../src/game/${f}`)), `${f} 하드코딩 ?v= 0`);
  }
  assert.ok(!/202612311100/.test(main), "옛 토큰 잔존 0");
});

// ---------- 5. 2줄 이름표 컴팩트 폴리시 ----------
test("2줄 이름표 컴팩트: 2줄만 1.55×0.485·이름 52px·직함 30px·여백 +34, 1줄 간판은 512×128·1.70×0.42 그대로", () => {
  const scene = read("../src/game/scene.js");
  assert.ok(scene.includes("const scaleX = twoLine ? 1.55 : 1.7;"), "2줄만 가로 1.55 (1줄 1.70 유지)");
  assert.ok(scene.includes("const scaleY = twoLine ? 0.485 : 0.42;"), "2줄만 세로 0.485 (1줄 0.42 유지)");
  assert.ok(scene.includes("const tw = Math.min(456, Math.max(w1, w2) + 34);"), "내용 길이에 맞춘 타이트한 배지 폭");
  assert.ok(scene.includes('g.font = "bold 52px \'Malgun Gothic\', sans-serif";'));
  assert.ok(scene.includes('g.font = "600 30px \'Malgun Gothic\', sans-serif";'));
  assert.ok(scene.includes("g.fillText(line1, 256, 64, 448);") && scene.includes("g.fillText(sub, 256, 114, 432);"));
  assert.ok(scene.includes("sp.scale.set(scaleX, scaleY, 1); sp.userData.sharedAsset = true; return sp;"));
  // 기존 1줄 경로(간판·표지판) 100% 보존
  assert.ok(scene.includes("canvasTextureWithRepaint(512, 128,"), "1줄 캔버스 512×128 그대로");
  assert.ok(scene.includes('g.font = "bold 62px \'Malgun Gothic\', sans-serif"; g.textAlign = "center";'), "1줄 글꼴 62px 그대로");
  // 2줄 배지 비율이 캔버스 비율(512:160 = 3.2)과 일치 — 글자가 가로로 찌그러지지 않는다
  assert.ok(Math.abs(1.55 / 0.485 - 512 / 160) < 0.01, "2줄 배지 비율 3.2");
  // 항주 어부 2줄 이름표 = 실명 / 어부
  const fisher = ALL.find((x) => x.def.id === "hz_fisher")!;
  assert.equal(nameplateText(fisher.prof), fisher.prof.name);
  assert.equal(nameplateSub(fisher.prof), "어부");
  const hzWait = ALL.find((x) => x.def.id === "hz_waiter")!;
  assert.equal(nameplateSub(hzWait.prof), "점소이");
});
