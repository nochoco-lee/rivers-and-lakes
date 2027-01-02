// tests/npc-batch3-complete.test.ts — 2026-12-31 Batch 3 + 소림 프로필 디렉터리 통합 + 3축 체격(sx·sy·sz) · Head 본 역보정
//
//  1) 전 29거점 1,946명: data/npc-profiles/{hubId}.json 29개 파일 · hub-layouts 1:1 · 전원 gender "m"|"f" ·
//     전역 이름 1,946개 중복 0 · 배경 1,946개 중복 0 · 5축 0..100 정수 · 양방향 인연 · 금지어(원만·극기·대성 + 목록) 0
//  2) 소림 디렉터리 통합: data/npc-profiles/shaolin.json (115명 · SHAOLIN_MONK_IDS 74=m · SHAOLIN_FEMALE_IDS 16=f · 속인 25=m) ·
//     구 data/npc-profiles.json 삭제 · data.js 내장 미러(NPC_PROFILES_EMBEDDED) 제거 · data.js 용량 감소 실측
//  3) Batch 3 진영 고증 DNA: 마교(흑·암적·자흑 mg) · 수로채(청회·갈색 sc) · 녹림(황갈·쑥녹 nk) · 흑도(먹회·흑갈 hd) ·
//     남만(짙은 청·적·토황 nm) · 북해빙궁(설백·빙청·남청 bk) · 개방(회갈 누더기 gb) · 접경 시장(곤륜 kl·관졸 gv·표국 be·사역 cv·협객 bh·개방 gb·암시장 sp)
//  4) 3축 체격: height=sy 그대로 · buildX 1.08~1.18·buildZ 1.08~1.20(거한) · 0.88~0.94(호리호리) · 0.95~1.05(표준) ·
//     buildX !== buildZ 다양성 · 대장장이·산적 평균 체격 > 점소이·서생 · Head 본 역보정(1/buildX, 1, 1/buildZ) + AnimationMixer scale 트랙 0
//  5) 배선: NPC_V2_HUBS 29 · NPC_PROFILE_SPLIT_HUBS 29(소림 포함) · hub-layout 단일 캐시 경로 · 캐시 버스터 하드코딩 0(배포 시 주입)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync } from "node:fs";
import { npcDna, buildBulkFor, B3_HUB_IDS, B3_PALETTES, B3_MISC_PALETTES, CITY_PALETTES, SECT_PALETTES, SHAOLIN_MONK_IDS, SHAOLIN_FEMALE_IDS } from "../src/game/npc-dna.js";
import { NPC_PROFILE_SPLIT_HUBS, NPC_PROFILE_VERSION } from "../src/game/npc-profiles.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));
const bytesOf = (p: string) => statSync(new URL(p, import.meta.url)).size;

const layouts = readJson("../data/hub-layouts.json").layouts as any[];
const ALL_HUB_IDS: string[] = layouts.map((l) => l.id).sort();
const B3_IDS = ["magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market"];
const B3_COUNTS: Record<string, number> = { magyo_hq: 54, magyo_outpost: 23, surochae: 49, nokrim: 47, heukdo: 47, nanman: 46, bukhae: 46, gaebang: 44, border_market: 24 };
const SECT_IDS = ["wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang"];
const CITY_IDS = ["hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village"];

type Row = { hub: string; def: any; prof: any; dna: any };
const ALL: Row[] = [];
const HUB_PROFILES: Record<string, any[]> = {};
for (const lay of layouts) {
  const file = readJson(`../data/npc-profiles/${lay.id}.json`);
  HUB_PROFILES[lay.id] = file.profiles;
  const pm = new Map<string, any>(file.profiles.map((p: any) => [p.id, p]));
  for (const def of lay.npcs) {
    const prof = pm.get(def.id)!;
    const dna = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub: lay.id });
    ALL.push({ hub: lay.id, def, prof, dna });
  }
}
const B3: Row[] = ALL.filter((r) => B3_HUB_IDS.includes(r.hub));
const layOf = (hub: string) => layouts.find((l) => l.id === hub);

const BANNED: Array<[string, RegExp]> = [
  ["원만", /원만/], ["극기", /극기/], ["대성", /대성/],
  ["떡집", /떡집/], ["호떡", /호떡/], ["떡 노점", /떡\s?노점/], ["쌀떡", /쌀떡/], ["식당", /식당/], ["서당", /서당/], ["훈장", /훈장/],
  ["찻집", /찻집/], ["어물전", /어물전/], ["국밥", /국밥/], ["다방", /다방(?!면)/], ["술집", /술집/], ["포졸", /포졸/],
  ["편의점", /편의점/], ["슈퍼", /슈퍼/], ["카페", /카페(?!인)/], ["빵집", /빵집/], ["분식", /분식/], ["김치", /김치/], ["된장", /된장/], ["막걸리", /막걸리/],
];

// ---------- 1. 전 29거점 1,946명 ----------
test("Batch3 완성: 전 29거점 1,946명 전원이 data/npc-profiles/{hubId}.json 과 1:1 매칭된다", () => {
  assert.equal(ALL_HUB_IDS.length, 29, "hub-layouts 29거점");
  assert.equal(B3_HUB_IDS.length, 9, "Batch 3 9거점");
  let total = 0;
  for (const hub of ALL_HUB_IDS) {
    assert.ok(existsSync(new URL(`../data/npc-profiles/${hub}.json`, import.meta.url)), `${hub}.json 존재`);
    const file = readJson(`../data/npc-profiles/${hub}.json`);
    assert.equal(file.schemaVersion, 1, `${hub} schemaVersion`);
    assert.equal(file.hubId, hub, `${hub} hubId`);
    const lay = layOf(hub);
    const ids = lay.npcs.map((n: any) => n.id);
    assert.equal(file.profiles.length, ids.length, `${hub} 프로필 수 = 레이아웃 NPC 수`);
    assert.deepEqual(new Set(file.profiles.map((p: any) => p.id)), new Set(ids), `${hub} id 집합 일치`);
    const pm = new Map<string, any>(file.profiles.map((p: any) => [p.id, p]));
    for (const def of lay.npcs) {
      const p = pm.get(def.id);
      assert.ok(p, `${hub}/${def.id} 프로필 존재`);
      assert.equal(p.title, def.name, `${def.id} 직함 = 원래 이름(보존)`);
      assert.notEqual(p.name, def.name, `${def.id} 실명 ≠ 직함`);
      assert.ok(p.gender === "m" || p.gender === "f", `${def.id} gender m|f (${p.gender})`);
    }
    total += file.profiles.length;
  }
  assert.equal(total, 1946, "전 1,946명 (소림 115 + 정파 513 + 도시 938 + Batch 3 380)");
  let b3Total = 0;
  for (const hub of B3_IDS) {
    assert.equal(HUB_PROFILES[hub].length, B3_COUNTS[hub], `${hub} ${B3_COUNTS[hub]}명`);
    b3Total += HUB_PROFILES[hub].length;
  }
  assert.equal(b3Total, 380, "Batch 3 합계 380명");
  assert.equal(HUB_PROFILES.shaolin.length, 115, "shaolin.json 115명");
  // 직함 보존 표본
  const b3By = (id: string) => B3.find((x) => x.def.id === id)!;
  assert.equal(b3By("magyo_hq_npc1").prof.title, "마교 호법");
  assert.equal(b3By("nokrim_npc1").prof.title, "녹림 채주");
  assert.equal(b3By("border_market_hero").prof.title, "정파 협객");
});

test("Batch3 프로필: 전역 1,946명 이름·배경 중복 0 · 전원 gender · 5축 0..100 · 양방향 인연 · 금지어 0건", () => {
  const names = ALL.map((x) => x.prof.name);
  const bgs = ALL.map((x) => x.prof.background);
  assert.equal(new Set(names).size, 1946, "전역 1,946명 이름 중복 0");
  assert.equal(new Set(bgs).size, 1946, "전역 1,946개 배경 중복 0");
  const genderCount = { m: 0, f: 0 };
  let epithets = 0;
  for (const { hub, def, prof: p } of ALL) {
    assert.ok(p.gender === "m" || p.gender === "f", `${def.id} gender`);
    genderCount[p.gender as "m" | "f"]++;
    assert.ok(p.name.length >= 2 && p.name.length <= 4 && !/\s/.test(p.name), `${def.id} 이름 "${p.name}"`);
    assert.ok(Number.isInteger(p.age) && p.age >= 10 && p.age <= 100, `${def.id} 나이 ${p.age}`);
    assert.match(p.origin, /^[가-힣]{2,}(?: [가-힣]{2,})?$/, `${def.id} 출신 ${p.origin}`);
    assert.ok(typeof p.personality === "string" && p.personality.length >= 2, `${def.id} 성격`);
    assert.ok(typeof p.background === "string" && p.background.length >= 30 && !/[{}]/.test(p.background), `${def.id} 배경`);
    assert.deepEqual(Object.keys(p.stats).sort(), ["grit", "innerQi", "lightness", "martial", "medicine"], `${def.id} 5축 키`);
    for (const k of Object.keys(p.stats)) assert.ok(Number.isInteger(p.stats[k]) && p.stats[k] >= 0 && p.stats[k] <= 100, `${def.id}.${k}=${p.stats[k]}`);
    if (p.epithet) { epithets++; assert.match(p.epithet, /^.+\(.+\)$/, `${def.id} 별호 "${p.epithet}"`); }
    for (const r of p.relations) {
      assert.ok(r.targetId !== p.id && r.targetId.length > 0, `${def.id} 자기 참조 금지`);
      assert.ok(r.type && r.type.length >= 1 && r.note && r.note.length >= 4, `${def.id} 인연 형식`);
      assert.ok(HUB_PROFILES[hub].some((q) => q.id === r.targetId), `${def.id} → ${r.targetId} 같은 거점 실재`);
    }
  }
  assert.ok(genderCount.m > 1200 && genderCount.f > 250, `성별 분포 m ${genderCount.m} / f ${genderCount.f}`);
  assert.ok(epithets >= 100, `별호 ${epithets}명 ≥ 100`);
  // Batch 3 거점: 전원 인연 보유 · 양방향 · 같은 거점 · 거점별 지명 반영
  const placeWords: Record<string, string[]> = {
    magyo_hq: ["천마신교", "흑석촌", "서역 접경"], magyo_outpost: ["혈운관", "전초 마을", "천마신교", "곤륜 서쪽 접경"],
    surochae: ["수로채", "나루 마을", "장강"], nokrim: ["녹림", "길목 마을", "태행산"], heukdo: ["흑도", "개봉 뒷골목", "개봉"],
    nanman: ["남만", "밀림 장터", "남쪽 밀림"], bukhae: ["북해빙궁", "장터", "북해"], gaebang: ["개방", "길목 마을", "하남 낙양"],
    border_market: ["황사진", "장터", "접경 시장", "곤륜 서쪽 길목"],
  };
  for (const hub of B3_IDS) {
    const profs = HUB_PROFILES[hub];
    const byId = new Map(profs.map((p) => [p.id, p]));
    for (const p of profs) {
      assert.ok(p.relations.length >= 1, `${p.id} 인연 1개 이상`);
      for (const r of p.relations) {
        const t: any = byId.get(r.targetId);
        assert.ok(t && t.relations.some((x: any) => x.targetId === p.id), `${p.id} ↔ ${r.targetId} 양방향`);
      }
    }
    const hits = profs.filter((p) => placeWords[hub].some((w) => p.background.includes(w))).length;
    assert.ok(hits >= Math.floor(profs.length * 0.8), `${hub} 배경에 거점 지명 ${hits}/${profs.length}`);
  }
  // 금지어: 29개 파일 전수 + 모듈
  for (const hub of ALL_HUB_IDS) {
    const text = read(`../data/npc-profiles/${hub}.json`);
    for (const [word, re] of BANNED) assert.ok(!re.test(text), `${hub} 금지어 [${word}]`);
  }
  for (const mod of ["npc-dna.js", "npc-profiles.js", "npc-v2.js"]) {
    const text = read(`../src/game/${mod}`);
    for (const [word, re] of BANNED) assert.ok(!re.test(text), `${mod} 금지어 [${word}]`);
  }
  // 대표 인물: 마교 호법·녹림 채주·남만 족장·북해빙궁 궁주·개방 방주 — 최상위 무인다운 5축
  const strongest = (id: string) => B3.find((x) => x.def.id === id)!.prof;
  for (const id of ["surochae_npc1", "nokrim_npc1", "nanman_chief", "bukhae_lord", "gaebang_npc1", "magyo_outpost_chief", "border_market_bureau"]) {
    const s = strongest(id).stats;
    assert.ok(s.martial >= 60 && s.innerQi >= 55 && s.grit >= 60, `${id} 우두머리 5축 ${JSON.stringify(s)}`);
  }
  for (const id of ["magyo_hq_npc1", "magyo_rank_bloodhall", "magyo_rank_leftenvoy", "magyo_rank_rightguardian"]) {
    const s = strongest(id).stats;
    assert.ok(s.martial >= 55 && s.innerQi >= 50, `${id} 마교 간부 5축 ${JSON.stringify(s)}`);
  }
  for (const id of ["magyo_hq_waiter", "nokrim_waiter", "surochae_innkeeper", "border_market_resident"]) {
    const s = strongest(id).stats;
    assert.ok(s.martial <= 26 && s.innerQi <= 26, `${id} 평민 5축 ${JSON.stringify(s)}`);
  }
});

// ---------- 2. 소림 디렉터리 통합 · data.js 중복 제거 ----------
test("소림 프로필 디렉터리 통합: shaolin.json 115명 gender(m 99 · f 16) · 구 data/npc-profiles.json 삭제 · data.js −61,831B", () => {
  const sha = HUB_PROFILES.shaolin;
  assert.equal(sha.length, 115);
  let f = 0, m = 0;
  for (const p of sha) {
    assert.ok(p.gender === "m" || p.gender === "f", `${p.id} gender`);
    if (p.gender === "f") f++; else m++;
  }
  assert.equal(f, 16, "SHAOLIN_FEMALE_IDS 16명 = f");
  assert.equal(m, 99, "SHAOLIN_MONK_IDS 74 + 속인 남성 25 = 99명 = m");
  // SHAOLIN_MONK_IDS·SHAOLIN_FEMALE_IDS 와 정확히 대조
  const shaById = new Map(sha.map((p) => [p.id, p]));
  assert.equal(SHAOLIN_MONK_IDS.size, 74);
  assert.equal(SHAOLIN_FEMALE_IDS.size, 16);
  for (const id of SHAOLIN_MONK_IDS) assert.equal(shaById.get(id)?.gender, "m", `${id} 승려 = m`);
  for (const id of SHAOLIN_FEMALE_IDS) assert.equal(shaById.get(id)?.gender, "f", `${id} 속인 여성 = f`);
  for (const id of SHAOLIN_MONK_IDS) assert.equal(SHAOLIN_FEMALE_IDS.has(id), false, "승려·여성 목록 겹침 0");
  // shaolin.json 의 DNA: 승려 74명 민머리 유지(방장 스님 포함), 여성 16명 쪽머리/묶은머리
  const shaRows = ALL.filter((r) => r.hub === "shaolin");
  let bald = 0;
  for (const r of shaRows) {
    if (r.dna.monk) { bald++; assert.equal(r.dna.hair, "bald", `${r.def.id} 승려 민머리`); }
    if (r.prof.gender === "f") assert.ok(r.dna.hair === "bun" || r.dna.hair === "loose", `${r.def.id} 여성 머리 ${r.dna.hair}`);
  }
  assert.equal(bald, 74, "소림 승려 74명 민머리");
  // 구 파일 삭제 · data.js 내장 미러 제거 · 용량 감소 실측
  assert.equal(existsSync(new URL("../data/npc-profiles.json", import.meta.url)), false, "구 data/npc-profiles.json 삭제");
  const dataJs = read("../src/game/data.js");
  assert.ok(!dataJs.includes("NPC_PROFILES_EMBEDDED"), "data.js 내장 프로필 미러 제거");
  assert.ok(!dataJs.includes("data/npc-profiles.json"), "data.js 구 프로필 fetch 제거");
  // 프로필 미러 제거 당시 1,290,495B → 아이템·의뢰 260종 내장 동기화로 1,448,274B.
  // 2027-01-02 Batch A(월드맵 7거점·문파 7·무공 21·비급 21) 동기화로 1,486,593B (+38,319B).
  // 2027-01-02 아이템 이름 끝 단위어 제거(129건) 후 1,486,593B → 1,485,282B (−1,311B).
  // 2027-01-02 퀘스트 풀 정리(빈 talk_target 115 + 밋밋한 5 + collect_hub 잡일 10 삭제, 260→130종) 후 1,485,282B → 1,394,798B (−90,484B).
  // 2027-01-02 Batch B·C(월드맵 15거점·관도 96·문파 33·무공 133·비급 21) 동기화로 1,394,798B → 1,436,039B (+41,241B).
  // 2027-01-02 Batch D(월드맵 2거점·관도 4·문파 2·무공 6·비급 6) 동기화로 1,436,039B → 1,445,871B (+9,832B).
  // 2027-01-02 Batch E(월드맵 1거점·관도 2·문파 1·무공 3·비급 3) 동기화로 1,445,871B → 1,450,810B (+4,939B).
  // 2027-01-02 AI Studio P2 전용 6종 dedicated: false → true 동기화로 1,450,810B → 1,450,804B (−6B).
  // 프로필 내장 부활 여부는 위 NPC_PROFILES_EMBEDDED 부재 단언이 지킨다.
  const after = bytesOf("../src/game/data.js");
  assert.equal(after, 1_450_804, `data.js ${after}B (아이템·의뢰·Batch A·B·C·D·E 내장 포함)`);
});

// ---------- 3. Batch 3 진영 고증 DNA ----------
test("Batch3 DNA: 진영 팔레트 — 마교 mg · 수로채 sc · 녹림 nk · 흑도 hd · 남만 nm · 북해빙궁 bk · 개방 gb · 접경 혼성", () => {
  assert.deepEqual([...B3_HUB_IDS].sort(), [...B3_IDS].sort(), "npc-dna B3_HUB_IDS = 9거점");
  assert.ok(B3_PALETTES.magyo.length >= 4 && B3_PALETTES.surochae.length >= 4 && B3_PALETTES.nokrim.length >= 4);
  assert.ok(B3_PALETTES.heukdo.length >= 4 && B3_PALETTES.nanman.length >= 4 && B3_PALETTES.bukhae.length >= 4 && B3_PALETTES.gaebang.length >= 4);
  // 마교: 흑·암적·자흑 — 어두운 붉은 기가 돌고 초록·밝은 색이 없다
  for (const p of B3_PALETTES.magyo) {
    const r = (p.robe >> 16) & 255, g = (p.robe >> 8) & 255, b = p.robe & 255;
    assert.ok(r + g + b < 190, `${p.name} 흑·암적 계열 어둡다`);
    assert.ok(r >= g, `${p.name} 붉은 기가 초록보다 강하다`);
  }
  // 북해빙궁: 설백·빙청·남청 — 푸른 기(청)가 돌고 밝은 색 다수
  for (const p of B3_PALETTES.bukhae) {
    const r = (p.robe >> 16) & 255, g = (p.robe >> 8) & 255, b = p.robe & 255;
    assert.ok(b >= r, `${p.name} 푸른 계열 (b ≥ r)`);
  }
  // 녹림: 황갈·쑥녹 — 붉은 기보다 초록·노랑이 강하다
  for (const p of B3_PALETTES.nokrim) {
    const r = (p.robe >> 16) & 255, g = (p.robe >> 8) & 255, b = p.robe & 255;
    assert.ok(g >= b && r >= b, `${p.name} 황갈·쑥녹 계열`);
  }
  // 남만: 짙은 청·적·토황 — 채도 높은 세 계열이 섞여 있다
  const nm = B3_PALETTES.nanman.map((p) => { const r = (p.robe >> 16) & 255, g = (p.robe >> 8) & 255, b = p.robe & 255; return [r, g, b]; });
  assert.ok(nm.some(([r, , b]) => b > r + 20), "남만 짙은 청 계열");
  assert.ok(nm.some(([r, , b]) => r > b + 40), "남만 적·토황 계열");
  assert.ok(B3_MISC_PALETTES.hero.length >= 2 && B3_MISC_PALETTES.escort.length >= 2 && B3_MISC_PALETTES.caravan.length >= 2);

  const byId = (id: string) => B3.find((x) => x.def.id === id)!;
  // 진영 구성원 복색
  for (const [id, prefix] of [
    ["magyo_hq_npc1", "mg"], ["magyo_hq_blood_disciple", "mg"], ["magyo_hq_outer_disciple1", "mg"], ["magyo_outpost_chief", "mg"], ["magyo_outpost_patrol1", "mg"],
    ["surochae_npc1", "sc"], ["surochae_npc3", "sc"], ["surochae_inner_guard", "sc"],
    ["nokrim_npc1", "nk"], ["nokrim_bandit1", "nk"], ["nokrim_core_bandit2", "nk"],
    ["heukdo_chief", "hd"], ["heukdo_thug1", "hd"], ["heukdo_npc2", "hd"],
    ["nanman_chief", "nm"], ["nanman_warrior", "nm"], ["nanman_core_warrior1", "nm"],
    ["bukhae_lord", "bk"], ["bukhae_disciple", "bk"], ["bukhae_core_disciple1", "bk"],
    ["gaebang_npc1", "gb"], ["gaebang_outer_disciple1", "gb"], ["gaebang_beggar1", "gb"],
  ] as Array<[string, string]>) {
    const x = byId(id);
    assert.ok(x.dna.paletteKey.startsWith(prefix), `${id}(${x.def.name}) ${x.dna.paletteKey} ∋ ${prefix}`);
    assert.equal(x.dna.monk, false, `${id} 승려 아님(민머리 0)`);
  }
  // 마을·접경 상인은 도시 서민·상인·사파 복색 (진영 복색과 구분)
  assert.ok(byId("magyo_hq_innkeeper").dna.paletteKey.startsWith("mr"), "흑석촌 객잔 주인 = 상인 비단");
  assert.ok(byId("surochae_waiter").dna.paletteKey.startsWith("c") || byId("surochae_waiter").dna.paletteKey.startsWith("mr"), "수채 마을 점소이 = 서민·상인 복색");
  assert.ok(byId("heukdo_gisaeng").dna.paletteKey.startsWith("gsl"), "흑도 기루 주인 = 기생복");
  assert.equal(byId("heukdo_gisaeng").dna.gender, "f");
  assert.ok(byId("surochae_ferryman").dna.paletteKey.startsWith("bt"), "수로채 나루터 뱃사공 = 뱃일 복색");
  assert.ok(byId("heukdo_npc3").dna.paletteKey.startsWith("hd"), "흑도 암시장 상인(조직원) = 흑도 무복");
  assert.ok(byId("border_market_blackmarket").dna.paletteKey.startsWith("sp"), "접경 암시장 상인 = 사파 복색");
  assert.ok(byId("go".replace("go", "nanman_poisoner")).dna.paletteKey.startsWith("nm"), "남만 고독 술사 = 남만 진영 복색");
  assert.ok(byId("bukhae_cold_pharmacist").dna.paletteKey.startsWith("bk"), "북해빙궁 한빙약방 주인 = 빙궁 복색");
  assert.ok(byId("magyo_outpost_blackmarket").dna.paletteKey.startsWith("sp"), "혈운관 암시장 상인 = 사파 복색");
  // 접경 시장: 곤륜(kl) · 관졸(gv) · 표국(be) · 사역 상회(cv) · 협객(bh) · 개방(gb) · 암시장(sp) · 상인(mr) · 서민(c)
  for (const [id, prefix] of [
    ["border_market_patrol", "kl"], ["border_market_officer", "gv"], ["border_market_bureau", "be"], ["border_market_escort", "be"],
    ["border_market_liaison", "cv"], ["border_market_hero", "bh"], ["border_market_beggar", "gb"], ["border_market_blackmarket", "sp"],
    ["border_market_innkeeper", "mr"], ["border_market_waiter", "c"], ["border_market_resident", "c"],
  ] as Array<[string, string]>) {
    assert.ok(byId(id).dna.paletteKey.startsWith(prefix), `${id}(${byId(id).def.name}) ${byId(id).dna.paletteKey} ∋ ${prefix}`);
  }
  // Batch 3 전원: 승려 0 · 여성은 쪽머리/묶은머리 · 머리는 topknot/loose/bun 중 하나
  for (const x of B3) {
    assert.equal(x.dna.monk, false, `${x.def.id} 민머리 없음`);
    assert.ok(["topknot", "loose", "bun"].includes(x.dna.hair), `${x.def.id} 머리 ${x.dna.hair}`);
    if (x.dna.gender === "f") assert.ok(x.dna.hair === "bun" || x.dna.hair === "loose", `${x.def.id} 여성 머리 ${x.dna.hair}`);
    else assert.ok(x.dna.hair === "topknot" || x.dna.hair === "loose", `${x.def.id} 남성 머리 ${x.dna.hair}`);
  }
  // 결정성
  const a = B3[7];
  const b = npcDna({ profile: a.prof, id: a.def.id, role: a.def.role, job: a.def.job, roleTitle: a.def.name, zone: a.def.zone, hub: a.hub });
  assert.equal(JSON.stringify(a.dna), JSON.stringify(b));
});

// ---------- 4. 3축 체격 + Head 본 역보정 ----------
test("3축 체격: buildX 0.88~1.18 · buildZ 0.88~1.20 · 거한(1.08~1.18/1.08~1.20) · 호리호리(0.88~0.94) · 표준(0.95~1.05) · buildX≠buildZ", () => {
  assert.equal(ALL.length, 1946);
  const bulkCount = { heavy: 0, slim: 0, std: 0 };
  let diff = 0;
  for (const { def, dna } of ALL) {
    assert.ok(dna.bulk === "heavy" || dna.bulk === "slim" || dna.bulk === "std", `${def.id} bulk ${dna.bulk}`);
    bulkCount[dna.bulk]++;
    assert.ok(dna.buildX >= 0.88 && dna.buildX <= 1.18, `${def.id} buildX ${dna.buildX}`);
    assert.ok(dna.buildZ >= 0.88 && dna.buildZ <= 1.20, `${def.id} buildZ ${dna.buildZ}`);
    assert.ok(dna.height >= 0.94 && dna.height <= 1.05, `${def.id} height(sy) ${dna.height}`);
    if (dna.bulk === "heavy") {
      assert.ok(dna.buildX >= 1.08 && dna.buildX <= 1.18, `${def.id} 거한 buildX ${dna.buildX}`);
      assert.ok(dna.buildZ >= 1.08 && dna.buildZ <= 1.20, `${def.id} 거한 buildZ ${dna.buildZ}`);
    } else if (dna.bulk === "slim") {
      assert.ok(dna.buildX >= 0.88 && dna.buildX <= 0.94, `${def.id} 호리호리 buildX ${dna.buildX}`);
      assert.ok(dna.buildZ >= 0.88 && dna.buildZ <= 0.94, `${def.id} 호리호리 buildZ ${dna.buildZ}`);
    } else {
      assert.ok(dna.buildX >= 0.95 && dna.buildX <= 1.05, `${def.id} 표준 buildX ${dna.buildX}`);
      assert.ok(dna.buildZ >= 0.95 && dna.buildZ <= 1.05, `${def.id} 표준 buildZ ${dna.buildZ}`);
    }
    if (dna.buildX !== dna.buildZ) diff++;
  }
  assert.ok(bulkCount.heavy >= 250, `거한 ${bulkCount.heavy}명 ≥ 250`);
  assert.ok(bulkCount.slim >= 90, `호리호리 ${bulkCount.slim}명 ≥ 90`);
  assert.ok(bulkCount.std >= 1300, `표준 ${bulkCount.std}명 ≥ 1300`);
  assert.ok(diff / ALL.length > 0.9, `buildX !== buildZ 비율 ${(diff / ALL.length * 100).toFixed(1)}% > 90%`);
  // 대장장이·산적(녹림·수로채·흑도 졸개) vs 점소이·서생 평균 체격 차이
  const avg = (rows: Row[], k: string) => rows.reduce((n, x) => n + x.dna[k], 0) / rows.length;
  const smiths = ALL.filter((x) => x.def.job === "smith" && !/조수/.test(x.def.name));
  const bandits = B3.filter((x) => ["nokrim", "surochae", "heukdo"].includes(x.hub) && x.def.role === "sapa" && /졸개|왈패/.test(x.def.name));
  const waiters = ALL.filter((x) => x.def.job === "waiter" && !/반당/.test(x.def.name));
  const scholars = ALL.filter((x) => /서생|선비|학동/.test(x.def.name));
  assert.ok(smiths.length >= 35 && bandits.length >= 35 && waiters.length >= 20 && scholars.length >= 6, `표본 ${smiths.length}/${bandits.length}/${waiters.length}/${scholars.length}`);
  for (const [nm, rows] of [["대장장이", smiths], ["산적", bandits]] as Array<[string, Row[]]>) {
    assert.ok(avg(rows, "buildX") >= 1.07, `${nm} 평균 buildX ${avg(rows, "buildX").toFixed(3)} ≥ 1.07`);
    assert.ok(avg(rows, "buildZ") >= 1.07, `${nm} 평균 buildZ ${avg(rows, "buildZ").toFixed(3)} ≥ 1.07`);
  }
  for (const [nm, rows] of [["점소이", waiters], ["서생·학동", scholars]] as Array<[string, Row[]]>) {
    assert.ok(avg(rows, "buildX") <= 0.94, `${nm} 평균 buildX ${avg(rows, "buildX").toFixed(3)} ≤ 0.94`);
    assert.ok(avg(rows, "buildZ") <= 0.94, `${nm} 평균 buildZ ${avg(rows, "buildZ").toFixed(3)} ≤ 0.94`);
  }
  const diffSize = (avg(smiths, "buildX") + avg(smiths, "buildZ")) / 2 - (avg(waiters, "buildX") + avg(waiters, "buildZ")) / 2;
  assert.ok(diffSize >= 0.15, `대장장이 − 점소이 평균 체격 차 ${diffSize.toFixed(3)} ≥ 0.15`);
  // 표본: 녹림 산적 거한 · 점소이·서생 호리호리 · 경공 고수(매화장 사범 청운) 호리호리 · 배 나온 객잔 주인 일부 거한
  assert.equal(ALL.find((x) => x.def.id === "nokrim_bandit1")!.dna.bulk, "heavy", "녹림 산채 졸개 = 거한");
  assert.equal(ALL.find((x) => x.def.id === "nokrim_npc1")!.dna.bulk, "heavy", "녹림 채주 = 거한");
  assert.equal(ALL.find((x) => x.def.id === "shaolin_waiter")!.dna.bulk, "slim", "소림 점소이 = 호리호리");
  assert.equal(ALL.find((x) => x.def.id === "shaolin_plum_master")!.dna.bulk, "slim", "매화장 사범 청운(경공 고수) = 호리호리");
  assert.equal(ALL.find((x) => x.def.id === "shaolin_school_student")!.dna.bulk, "slim", "학동 = 호리호리");
  assert.equal(ALL.find((x) => x.def.id === "shaolin_smith")!.dna.bulk, "heavy", "대장장이 = 거한");
  const innkeepers = ALL.filter((x) => x.def.job === "innkeeper" && x.def.hub !== "inn_village");
  const fatInn = innkeepers.filter((x) => x.dna.bulk === "heavy").length;
  assert.ok(fatInn >= Math.floor(innkeepers.length * 0.3), `배 나온 객잔 주인 ${fatInn}/${innkeepers.length}`);
  // buildBulkFor 순수 함수: 같은 입력 → 같은 분류
  assert.equal(buildBulkFor({ id: "x", title: "점소이", job: "waiter", age: 22, gender: "m" }, () => 0.1), "slim");
  assert.equal(buildBulkFor({ id: "y", title: "대장장이", job: "smith", age: 40, gender: "m", role: "commoner" }, () => 0.9), "heavy");
  assert.equal(buildBulkFor({ id: "z", title: "점소이", job: "waiter", age: 22, gender: "m" }, () => 0.99), "slim");
});

test("Head 본 역보정: 1/buildX·1/buildZ 스케일 + 공용 클립에 scale 트랙 0(AnimationMixer 덮어쓰기 없음) + npc-v2 배선", () => {
  // 공용 클립 shared_anims.gltf: 채널 path 에 scale 이 하나도 없다 (rotation·translation 만)
  const anims = readJson("../assets/models/shared_anims.gltf");
  const paths: string[] = [];
  for (const a of anims.animations) for (const c of a.channels) paths.push(c.target.path);
  assert.ok(paths.length >= 100, `클립 채널 ${paths.length}`);
  assert.equal(paths.filter((p) => p === "scale").length, 0, "shared_anims.gltf scale 트랙 0 — AnimationMixer 가 bone.scale 을 덮어쓰지 않는다");
  assert.ok(paths.includes("rotation") && paths.includes("translation"));
  // npc_base_skinned.gltf 에 Head 본 실재
  const base = readJson("../assets/models/npc_base_skinned.gltf");
  assert.ok(base.nodes.some((n: any) => n.name === "mixamorig:Head"), "Head 본 존재");
  // npc-v2: 3축 스케일 + Head 역보정 함수 · 생성/갱신 양쪽에서 호출
  const v2 = read("../src/game/npc-v2.js");
  assert.match(v2, /function applyBuild3Axis\(g, rig, dna\) \{[\s\S]*?g\.scale\.set\(dna\.height \* dna\.buildX, dna\.height, dna\.height \* dna\.buildZ\);[\s\S]*?head\.scale\.set\(Math\.round\(\(1 \/ dna\.buildX\) \* 1000\) \/ 1000, 1, Math\.round\(\(1 \/ dna\.buildZ\) \* 1000\) \/ 1000\);/, "applyBuild3Axis: 루트 3축 스케일 + Head 역보정");
  assert.equal((v2.match(/v2\.headScale = applyBuild3Axis\(g, rig, dna\);/g) || []).length, 2, "생성(heroReady) · 늦은 프로필 갱신(refreshNpcV2Profile) 양쪽 호출");
  assert.ok(v2.includes("buildX: d.buildX, buildZ: d.buildZ, bulk: d.bulk"), "__testNpcPool 요약에 3축 노출");
  assert.ok(v2.includes("headScale: head ? [Math.round(head.scale.x * 1000) / 1000"), "요약에 Head 역보정 실측 노출");
  assert.ok(!/g\.scale\.set\(dna\.height \* dna\.build,/.test(v2), "옛 2축 스케일 잔존 0");
  // 머리 위 배지 높이·발 접지: y 스케일은 height 그대로 (buildX/Z 는 x·z 만)
  assert.ok(v2.includes("g.scale.set(dna.height * dna.buildX, dna.height, dna.height * dna.buildZ);"));
  // DNA 반환에 buildX·buildZ·bulk + dnaSummary
  const dnaMod = read("../src/game/npc-dna.js");
  assert.ok(dnaMod.includes("export function buildBulkFor(input = {}, rnd = () => 0.5)"));
  assert.ok(dnaMod.includes("build: buildAvg, buildX, buildZ, bulk,"));
  const sample = ALL[0].dna;
  assert.ok(typeof sample.buildX === "number" && typeof sample.buildZ === "number" && typeof sample.bulk === "string");
  assert.ok(Math.abs(sample.build - (sample.buildX + sample.buildZ) / 2) < 0.002, "build = (buildX+buildZ)/2");
});

// ---------- 5. 배선 ----------
test("배선: NPC_V2_HUBS 29 · NPC_PROFILE_SPLIT_HUBS 29(소림 포함) · hub-layout 단일 캐시 · 캐시 버스터 하드코딩 0(배포 시 주입)", () => {
  assert.equal(NPC_PROFILE_VERSION, "dev", "소스 기본값 — 배포(_site)에서만 커밋 SHA 로 치환");
  assert.deepEqual([...NPC_PROFILE_SPLIT_HUBS].sort(), ALL_HUB_IDS, "분리 목록 29거점 = hub-layouts 전 거점");
  assert.equal(NPC_PROFILE_SPLIT_HUBS[0], "shaolin", "소림이 디렉터리 목록 맨 앞");
  assert.equal(NPC_PROFILE_SPLIT_HUBS.length, 29);
  const v2 = read("../src/game/npc-v2.js");
  const m = v2.match(/export const NPC_V2_HUBS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m);
  const hubs = m![1].split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean);
  assert.deepEqual([...hubs].sort(), ALL_HUB_IDS, "NPC_V2_HUBS 29 = 전 거점 (구 character_skinned 일반 NPC 없음)");
  // hero 전용 모델 보존 배선 (characters.js 게이트 그대로)
  assert.match(read("../src/game/characters.js"), /opts && opts\.npcV2 && !HERO_NPCS\[id\] && id !== "shaolin_abbot"/);
  // hub-layout: 전 29거점 공통 캐시 + 늦은 도착 덧입힘(소림 특례 제거)
  const layout = read("../src/game/hub-layout.js");
  assert.ok(layout.includes("const profList = npcProfilesFor(hubId);"));
  assert.ok(!layout.includes('hubId === "shaolin"'), "소림 특례 0");
  assert.ok(!layout.includes("npcProfileDefs"), "npcProfileDefs 제거");
  assert.ok(layout.includes("if (npcV2 && !profMap) {"), "소림 포함 모든 v2 거점 늦은 도착 덧입힘");
  assert.ok(layout.includes("npc.mesh.refreshNpcV2Profile(prof, def)"));
  // 소림 진입 경로 선로딩: main(부팅·이어하기·출신 거점) · wilderness(1100m) · river(도착 나루) · actions(쓰러짐)
  const main = read("../src/game/main.js");
  assert.ok(main.includes("await preloadNpcProfiles(at.locationId);"));
  assert.ok(main.includes("if (hubId) await preloadNpcProfiles(hubId);"));
  assert.ok(main.includes("await Promise.all(bootHubs.map((h) => preloadNpcProfiles(h)));"));
  assert.ok(read("../src/game/wilderness.js").includes("if (dist <= 1100) preloadNpcProfiles(h.id);"));
  assert.ok(read("../src/game/river.js").includes("preloadNpcProfiles(destHub)"));
  assert.ok(read("../src/game/actions.js").includes("if (safe) preloadNpcProfiles(safe.id);"));
  // 소스에는 하드코딩 ?v= 날짜 토큰이 없다 — 배포(_site)에서만 tools/inject-cache-bust.mjs 가 커밋 SHA 로 주입
  for (const [nm, text] of [["index.html", read("../index.html")], ["main.js", main]] as Array<[string, string]>) {
    assert.ok(!/\?v=\d/.test(text), `${nm} 하드코딩 ?v= 0`);
  }
  for (const f of ["npc-profiles.js", "npc-v2.js", "hub-layout.js", "scene.js", "characters.js", "rig.js"]) {
    const text = read(`../src/game/${f}`);
    assert.ok(!/\?v=\d/.test(text), `${f} 하드코딩 ?v= 0`);
  }
  assert.ok(!/\?v=/.test(read("../src/game/npc-dna.js")), "npc-dna.js 는 버전 토큰 없는 순수 모듈");
  assert.ok(!/\?v=/.test(read("../src/game/data.js")), "data.js 는 버전 토큰 없는 데이터 모듈");
  // 생성기·산출물: 29개 JSON 합계 용량 · Batch 3 9개 < 40KB/개
  let b3Bytes = 0;
  for (const hub of B3_IDS) {
    const b = bytesOf(`../data/npc-profiles/${hub}.json`);
    assert.ok(b < 40_000, `${hub}.json ${(b / 1024).toFixed(1)}KB < 40KB`);
    b3Bytes += b;
  }
  assert.ok(b3Bytes < 280_000, `Batch 3 9개 파일 합계 ${(b3Bytes / 1024).toFixed(1)}KB`);
  let allBytes = 0;
  for (const hub of ALL_HUB_IDS) allBytes += bytesOf(`../data/npc-profiles/${hub}.json`);
  assert.ok(allBytes < 1_200_000, `29개 파일 합계 ${(allBytes / 1024).toFixed(1)}KB`);
});
