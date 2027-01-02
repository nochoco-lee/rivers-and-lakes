// tests/npc-batch1-sects.test.ts — 2026-12-31 Batch 1: 정파 7개 거점(무당·화산·아미·곤륜·청성·공동·점창) 513명 확장 검증
//
//  1) data/npc-profiles/{hubId}.json 7개 파일: 513명 1:1 매칭 · 이름/배경 고유 · 5축 0..100 · 별호 · 양방향 인연
//  2) 계층 수치: 장로/사범/법사/장문인 > 제자·수련생·문지기 > 속인/주민
//  3) 문파 고증 DNA(npc-dna.js): 무당 도사 topknot+태극 도포 / 화산 검객 topknot·loose+매화연홍 /
//     아미 비구니 bald+절제 승복 · 속가 여제자 bun·loose / 곤륜·청성·공동·점창 팔레트 · 전용 모델(hero) 제외 보존
//  4) 분리 JSON: data.js 비대화 0 · 거점당 파일 크기 상한 · 거점 1개만 로드 · 로더 캐시/실패 폴백
//  5) 로딩 타이밍 배선: 거점 진입 전 preloadNpcProfiles (wilderness·river·main·actions) · hub-layout 늦은 도착 덧입힘
//  6) 2줄 이름표(이름 + 직함): nameplateSub · scene.js label 2줄 배지 · 기존 1줄 간판 보존
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import {
  npcDna, sectClassFor, SECT_HUB_IDS, SECT_PALETTES, EMEI_LAY_PALETTES, hubOfNpcId,
} from "../src/game/npc-dna.js";
import {
  profileMap, nameplateText, nameplateSub, npcProfilesFor, loadNpcProfiles, preloadNpcProfiles,
  setNpcProfiles, resetNpcProfileCache, NPC_PROFILE_SPLIT_HUBS, NPC_PROFILE_VERSION,
} from "../src/game/npc-profiles.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const readJson = (p: string) => JSON.parse(read(p));
const bytesOf = (p: string) => statSync(new URL(p, import.meta.url)).size;

const HUB_COUNTS: Record<string, number> = { wudang: 75, huashan: 74, emei: 76, kunlun: 73, qingcheng: 72, kongtong: 68, diancang: 75 };
const HUB_IDS = Object.keys(HUB_COUNTS);
const layouts = readJson("../data/hub-layouts.json").layouts as any[];
const shaolinProfiles = readJson("../data/npc-profiles/shaolin.json").profiles as any[];
const layOf = (hub: string) => layouts.find((l) => l.id === hub);
const profilesOf = (hub: string) => readJson(`../data/npc-profiles/${hub}.json`);
const ALL: Array<{ hub: string; def: any; prof: any }> = [];
for (const hub of HUB_IDS) {
  const lay = layOf(hub), pm = profileMap(profilesOf(hub).profiles) as Map<string, any>;
  for (const def of lay.npcs) ALL.push({ hub, def, prof: pm.get(def.id) });
}

const BANNED: Array<[string, RegExp]> = [
  ["원만", /원만/], ["극기", /극기/], ["대성", /대성/],
  ["떡집", /떡집/], ["호떡", /호떡/], ["떡 노점", /떡\s?노점/], ["쌀떡", /쌀떡/], ["식당", /식당/], ["서당", /서당/], ["훈장", /훈장/],
  ["찻집", /찻집/], ["어물전", /어물전/], ["국밥", /국밥/], ["다방", /다방(?!면)/], ["술집", /술집/], ["포졸", /포졸/],
  ["편의점", /편의점/], ["슈퍼", /슈퍼/], ["카페", /카페(?!인)/], ["빵집", /빵집/], ["분식", /분식/], ["김치", /김치/], ["된장", /된장/], ["막걸리", /막걸리/],
];

// 생성기와 같은 문파원 판정 (village 존이거나 손님·나그네·여행객·노인·주인·차객 이면 속인)
const NON_MEMBER_RE = /손님|나그네|여행객|노인$|주인$|객$/;
const isMember = (def: any) => def.zone !== "village" && !NON_MEMBER_RE.test(def.name);
const EMEI_NUN_RE = /사태|여승|스님|노수|노승|법사|사범|장로|장문인|계율원|수제자|사형|승방|문지기|암자/;
const isElder = (t: string) => /장로|사태/.test(t) || /노제자|노도사|노수$|노승$/.test(t);
const isInstructor = (t: string) => /사범|법사|강사|스님/.test(t);
const isSenior = (t: string) => t === "수제자" || /사형$/.test(t);
const isGuard = (t: string) => /문지기/.test(t);
const isDisciple = (t: string) => /도사|도동|제자|수련생|검수련생|수문 제자/.test(t);

// ---------- 1. 513명 프로필 ----------
test("Batch1 프로필: 정파 7개 거점 513명이 data/npc-profiles/{hubId}.json 과 1:1 매칭된다", () => {
  assert.deepEqual([...SECT_HUB_IDS].sort(), [...HUB_IDS].sort(), "npc-dna 거점 목록 = Batch 1 7곳");
  let total = 0;
  for (const hub of HUB_IDS) {
    const file = profilesOf(hub);
    assert.equal(file.schemaVersion, 1, `${hub} schemaVersion`);
    assert.equal(file.hubId, hub, `${hub} hubId`);
    const lay = layOf(hub);
    const ids = lay.npcs.map((n: any) => n.id);
    assert.equal(file.profiles.length, HUB_COUNTS[hub], `${hub} 프로필 수`);
    assert.equal(ids.length, HUB_COUNTS[hub], `${hub} 레이아웃 NPC 수`);
    assert.deepEqual(new Set(file.profiles.map((p: any) => p.id)), new Set(ids), `${hub} id 집합 일치`);
    const pm = profileMap(file.profiles) as Map<string, any>;
    for (const def of lay.npcs) {
      const p = pm.get(def.id);
      assert.equal(p.title, def.name, `${def.id} 직함 = 원래 이름(보존)`);
      assert.ok(p.gender === "m" || p.gender === "f", `${def.id} gender`);
    }
    total += file.profiles.length;
  }
  assert.equal(total, 513, "전체 513명");
  // 레이아웃 데이터는 그대로 (뒤에 얹는 레이어)
  assert.equal(layOf("wudang").npcs.find((n: any) => n.id === "wudang_innkeeper").name, "무당객잔 주인");
  assert.equal(layOf("emei").npcs.find((n: any) => n.id === "emei_nun_elder").name, "여승방 사태");
  assert.equal(layOf("huashan").npcs.find((n: any) => n.id === "huashan_sect_master").name, "화산파 장문인");
});

test("Batch1 프로필: 이름·배경 전부 고유 · 이름 형식 · 별호 한자 병기 · 5축 0..100 정수", () => {
  const names = ALL.map((x) => x.prof.name);
  const shaolinNames = shaolinProfiles.map((p) => p.name);
  assert.equal(new Set(names).size, 513, "7개 거점 이름 513개 중복 0");
  assert.equal(new Set([...names, ...shaolinNames]).size, 513 + 115, "소림 115명 포함 전 8거점 이름 유일");
  assert.equal(new Set(ALL.map((x) => x.prof.background)).size, 513, "배경 513개 고유");
  let epithets = 0;
  for (const { hub, def, prof: p } of ALL) {
    assert.ok(p && p.name && p.name.length >= 2 && p.name.length <= 4, `${def.id} 이름 "${p?.name}"`);
    assert.ok(!/\s/.test(p.name), `${def.id} 이름 공백 없음`);
    assert.notEqual(p.name, p.title, `${def.id} 실명 ≠ 직함`);
    assert.ok(Number.isInteger(p.age) && p.age >= 10 && p.age <= 100, `${def.id} 나이 ${p.age}`);
    assert.ok(typeof p.origin === "string" && p.origin.length >= 2, `${def.id} 출신`);
    assert.ok(typeof p.personality === "string" && p.personality.length >= 2, `${def.id} 성격`);
    assert.ok(typeof p.background === "string" && p.background.length >= 30, `${def.id} 배경 길이`);
    assert.deepEqual(Object.keys(p.stats).sort(), ["grit", "innerQi", "lightness", "martial", "medicine"], `${def.id} 5축`);
    for (const k of Object.keys(p.stats)) {
      const v = p.stats[k];
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `${def.id}.${k} = ${v}`);
    }
    if (p.epithet) { epithets++; assert.match(p.epithet, /^.+(\(.+\))$/, `${def.id} 별호 한자 병기 "${p.epithet}"`); }
    // 인연: 같은 거점 실재 · 자기 참조 없음 · 양방향 · 설명 4자 이상
    for (const r of p.relations) {
      assert.ok(r.targetId !== p.id, `${def.id} 자기 참조 금지`);
      assert.ok(r.targetId.startsWith(hub + "_"), `${def.id} → ${r.targetId} 같은 거점`);
      assert.ok(r.type && r.type.length >= 1, `${def.id} 인연 유형`);
      assert.ok(r.note && r.note.length >= 4, `${def.id} 인연 설명`);
    }
  }
  assert.ok(epithets >= 40, `고수급 별호 ${epithets}명 ≥ 40`);
  // 거점별로 인연 연결이 촘촘하다
  for (const hub of HUB_IDS) {
    const profs = profilesOf(hub).profiles as any[];
    const linked = profs.filter((p) => p.relations.length).length;
    assert.ok(linked >= 50, `${hub} 인연을 가진 NPC ${linked}명 ≥ 50`);
    // 양방향
    const byId = new Map(profs.map((p) => [p.id, p]));
    for (const p of profs) for (const r of p.relations) {
      const back = (byId.get(r.targetId).relations as any[]).some((x) => x.targetId === p.id);
      assert.ok(back, `${p.id} ↔ ${r.targetId} 양방향`);
    }
  }
});

test("Batch1 프로필: 무협 금지어(원만·극기·대성 포함) 0건 · 거점별 고유 배경(등장 문파·마을 이름)", () => {
  for (const hub of HUB_IDS) {
    const text = read(`../data/npc-profiles/${hub}.json`);
    for (const [word, re] of BANNED) assert.ok(!re.test(text), `${hub} 금지어 [${word}]`);
    const profs = profilesOf(hub).profiles as any[];
    const own = layout => layout.name;
    // 배경에 거점 고유 지명(마을 또는 산)이 실제로 쓰였다
    const hubMountain = { wudang: "무당산", huashan: "화산", emei: "아미산", kunlun: "곤륜산", qingcheng: "청성산", kongtong: "공동산", diancang: "점창산" }[hub];
    assert.ok(profs.some((p) => p.background.includes(hubMountain) || p.background.includes(own(layOf(hub).npcs[0])) || p.background.includes("\u0050")), `${hub} 배경 지명`);
  }
});

test("Batch1 프로필: 계층 수치 — 장로·사범·법사·장문인 > 제자·수련생·문지기 > 속인·주민", () => {
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const hub of HUB_IDS) {
    const high: number[] = [], mid: number[] = [], low: number[] = [];
    let nHigh = 0, nMid = 0, nLow = 0;
    for (const { def, prof: p } of ALL.filter((x) => x.hub === hub)) {
      const t = def.name;
      if (isMember(def)) {
        if (def.id.endsWith("_sect_master") || isElder(t) || isInstructor(t)) { high.push(p.stats.martial); nHigh++; }
        else if (isSenior(t) || isGuard(t) || isDisciple(t)) { mid.push(p.stats.martial); nMid++; }
      } else if (!/escort|patrol|beggar|traveler|guest|visitor/i.test(def.id) && def.job !== "traveler") {
        low.push(p.stats.martial); nLow++;
      }
    }
    assert.ok(nHigh >= 3 && nMid >= 12 && nLow >= 20, `${hub} 표본 ${nHigh}/${nMid}/${nLow}`);
    assert.ok(Math.min(...high) >= 62, `${hub} 고수급 최소 무공 ${Math.min(...high)} ≥ 62`);
    assert.ok(Math.max(...mid) <= 66, `${hub} 중간층 최대 무공 ${Math.max(...mid)} ≤ 66`);
    assert.ok(Math.max(...low) <= 32, `${hub} 속인 최대 무공 ${Math.max(...low)} ≤ 32`);
    assert.ok(mean(high) > mean(mid) && mean(mid) > mean(low), `${hub} 평균 서열 ${mean(high).toFixed(1)} > ${mean(mid).toFixed(1)} > ${mean(low).toFixed(1)}`);
    assert.ok(mean(high) >= 70 && mean(mid) <= 45 && mean(low) <= 18, `${hub} 평균 범위`);
  }
  // 장문인은 절정~화경, 제자·상인은 낮게 (표본)
  const m = Object.fromEntries(ALL.filter((x) => x.def.id.endsWith("_sect_master")).map((x) => [x.hub, x.prof.stats]));
  for (const hub of HUB_IDS) {
    assert.ok(m[hub].martial >= 84 && m[hub].innerQi >= 84, `${hub} 장문인 무공·내공`);
    assert.ok(m[hub].martial <= 100 && m[hub].innerQi <= 100);
  }
  assert.ok(ALL.find((x) => x.def.id === "wudang_waiter").prof.stats.martial <= 20, "점소이 무공 낮음");
  assert.ok(ALL.find((x) => x.def.id === "emei_sect_pharmacist").prof.stats.medicine >= 40, "아미 약방 제자 의술");
});

// ---------- 2. 문파 고증 DNA ----------
test("문파 고증 DNA: 무당 도사는 상투(topknot)+청·백·현 태극 도포, 속인은 기존 속인 복색", () => {
  const rows = ALL.filter((x) => x.hub === "wudang");
  let members = 0, lays = 0;
  for (const { def, prof } of rows) {
    const dna = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub: "wudang" });
    if (isMember(def)) {
      members++;
      assert.equal(dna.monk, false, `${def.id} 도사는 승려 아님`);
      assert.equal(dna.hair, "topknot", `${def.id}(${dna.name}·${def.name}) 무당 도사는 상투`);
      assert.ok(dna.paletteKey.startsWith("wd"), `${def.id} 무당 팔레트 ${dna.paletteKey}`);
      assert.equal(dna.gender, "m", `${def.id} 무당 도사는 남성`);
    } else {
      lays++;
      assert.notEqual(dna.hair, "bald", `${def.id} 속인은 민머리 아님`);
      assert.ok(dna.paletteKey.startsWith("l"), `${def.id} 속인 팔레트 ${dna.paletteKey}`);
    }
  }
  assert.ok(members >= 35 && lays >= 25, `무당 문파원 ${members} · 속인 ${lays}`);
  // 청·백·현(어두운 청흑) 계열 — 도포 6종이 실제로 골고루 쓰인다
  const used = new Set(rows.map(({ def, prof }) => npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub: "wudang" }).paletteKey).filter((k) => k.startsWith("wd")));
  assert.ok(used.size >= 5, `무당 도포 팔레트 ${used.size}종 ≥ 5`);
  for (const pal of SECT_PALETTES.wudang) {
    const r = (pal.robe >> 16) & 255, g = (pal.robe >> 8) & 255, b = pal.robe & 255;
    assert.ok(b >= r || Math.min(r, g, b) >= 180, `${pal.name} 청·백·현 계열(푸른 기운 또는 흰 도포)`);
    if (Math.min(r, g, b) < 180) assert.ok(b >= g, `${pal.name} 푸른 기운이 녹색보다 강하다`);
  }
});

test("문파 고증 DNA: 화산 검객은 topknot/loose+매화연홍 포인트, 곤륜·청성·공동·점창은 거점 팔레트", () => {
  for (const hub of ["huashan", "kunlun", "qingcheng", "kongtong", "diancang"]) {
    const rows = ALL.filter((x) => x.hub === hub);
    const prefix = { huashan: "hs", kunlun: "kl", qingcheng: "qc", kongtong: "kt", diancang: "dc" }[hub];
    const hairM = new Set<string>(), pal = new Set<string>();
    for (const { def, prof } of rows) {
      const dna = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub });
      if (!isMember(def)) {
        assert.ok(dna.paletteKey.startsWith("l"), `${def.id} 속인 팔레트 ${dna.paletteKey}`);
        continue;
      }
      assert.equal(dna.monk, false, `${def.id} 승려 아님`);
      assert.ok(dna.paletteKey.startsWith(prefix), `${def.id} ${hub} 팔레트 ${dna.paletteKey}`);
      pal.add(dna.paletteKey);
      if (dna.gender === "f") assert.ok(dna.hair === "bun" || dna.hair === "loose", `${def.id} 여성 검객 머리 ${dna.hair}`);
      else {
        assert.ok(dna.hair === "topknot" || dna.hair === "loose", `${def.id} 검객 머리 ${dna.hair}`);
        hairM.add(dna.hair);
      }
      if (/장로|장문인|사범|법사/.test(def.name)) assert.equal(dna.hair, "topknot", `${def.id} 장로·사범은 상투`);
    }
    assert.equal(hairM.size, 2, `${hub} 남성 검객 topknot·loose 둘 다 실재`);
    assert.ok(pal.size >= 5, `${hub} 팔레트 ${pal.size}종 ≥ 5`);
  }
  // 화산 매화연홍 포인트 — 검객복 6종 모두 붉은 띠(sash)가 푸른 도포보다 붉다
  for (const pal of SECT_PALETTES.huashan) {
    const r = (pal.sash >> 16) & 255, b = pal.sash & 255;
    assert.ok(r > b, `${pal.name} 매화연홍 띠`);
  }
});

test("문파 고증 DNA: 아미 비구니(사태·여승·스님·노수·법사·사범·장로·수제자…)는 민머리+절제 승복, 속가 여제자는 bun/loose", () => {
  const rows = ALL.filter((x) => x.hub === "emei");
  let nuns = 0, layNuns = 0, villageMen = 0;
  for (const { def, prof } of rows) {
    const dna = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub: "emei" });
    const member = isMember(def);
    if (member) {
      assert.equal(dna.gender, "f", `${def.id} 아미 문중은 여성`);
      if (EMEI_NUN_RE.test(def.name)) {
        nuns++;
        assert.equal(dna.monk, true, `${def.id}(${def.name}) 비구니 승려 판정`);
        assert.equal(dna.hair, "bald", `${def.id}(${dna.name}·${def.name}) 비구니는 민머리`);
        assert.ok(dna.paletteKey.startsWith("m"), `${def.id} 절제 승복 팔레트 ${dna.paletteKey}`);
        assert.ok(dna.stubble <= 0.2, `${def.id} 비구니는 면도`);
      } else {
        layNuns++;
        assert.equal(dna.monk, false, `${def.id}(${def.name}) 속가 여제자`);
        assert.ok(dna.hair === "bun" || dna.hair === "loose", `${def.id} 속가 여제자 머리 ${dna.hair}`);
        assert.ok(dna.paletteKey.startsWith("em"), `${def.id} 아미 속가 복색 ${dna.paletteKey}`);
      }
    } else if (dna.gender === "m") {
      villageMen++;
      assert.notEqual(dna.hair, "bald", `${def.id} 남성 속인은 민머리 아님`);
      assert.ok(dna.hair === "topknot" || dna.hair === "loose", `${def.id} 남성 속인 머리 ${dna.hair}`);
      assert.ok(dna.paletteKey.startsWith("l"), `${def.id} 속인 팔레트`);
    } else {
      assert.ok(dna.hair === "bun" || dna.hair === "loose", `${def.id} 여성 속인 머리`);
    }
  }
  assert.ok(nuns >= 14, `아미 비구니 ${nuns}명 ≥ 14`);
  assert.ok(layNuns >= 18, `아미 속가 여제자·여신도 ${layNuns}명 ≥ 18`);
  assert.ok(villageMen >= 10, `아미촌 남성 속인 ${villageMen}명 ≥ 10`);
  // 표본: 여승방 사태·선정당 스님·아미 장로·아미집법당 사범은 민머리, 연무장 제자·금정 순찰 제자·지객 제자는 속가
  const dnaOf = (id: string) => { const x = ALL.find((r) => r.def.id === id)!; return npcDna({ profile: x.prof, id: x.def.id, role: x.def.role, job: x.def.job, roleTitle: x.def.name, zone: x.def.zone, hub: "emei" }); };
  for (const id of ["emei_nun_elder", "emei_zen_master", "emei_elder", "emei_law_master", "emei_sect_master", "emei_chief_disciple", "emei_discipline", "emei_outer_dorm", "emei_dharma_master", "emei_zen_elder"]) {
    assert.equal(dnaOf(id).hair, "bald", `${id} 민머리`);
  }
  for (const id of ["emei_arena_spar", "emei_k_patrol", "emei_host", "emei_sect_pharmacist", "emei_arena_spar".replace("arena_spar", "k_spar")]) {
    const d = dnaOf(id);
    assert.ok(d.hair === "bun" || d.hair === "loose", `${id} 속가 여제자 머리 ${d.hair}`);
    assert.ok(d.paletteKey.startsWith("em"), `${id} 아미 속가 복색 ${d.paletteKey}`);
  }
  // 아미 속가 팔레트는 화려한 강남 색이 아니라 절제된 회백·담청·연갈 계열
  assert.ok(EMEI_LAY_PALETTES.length >= 4);
});

test("문파 고증 DNA: 전용 모델 보존(무당·화산 장문인 hero, 방장 스님) + 옵트인 게이트 8개 거점", () => {
  const v2 = read("../src/game/npc-v2.js");
  const roster = read("../src/game/hero-roster.js");
  const chars = read("../src/game/characters.js");
  // Batch 2 이후: 소림 + 정파 7거점 + 대도시·마을 12곳 = 20거점 (모두 포함되고 다른 거점은 빠져 있다)
  const v2m = v2.match(/export const NPC_V2_HUBS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(v2m, "NPC_V2_HUBS 선언");
  const v2h = v2m![1].split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean);
  for (const h of ["shaolin", ...HUB_IDS]) assert.ok(v2h.includes(h), `NPC_V2_HUBS ∋ ${h}`);
  for (const h of ["hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village"]) assert.ok(v2h.includes(h), `NPC_V2_HUBS ∋ ${h}`);
  // Batch 3(2026-12-31): 사파·마교·개방·새외·접경 9곳까지 전 29거점 100% v2
  for (const h of ["magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market"]) assert.ok(v2h.includes(h), `NPC_V2_HUBS ∋ ${h}`);
  assert.equal(v2h.length, 29, "NPC_V2_HUBS 29거점");
  assert.match(roster, /wudang_sect_master: \{/, "무당파 장문인 전용 모델 등록");
  assert.match(roster, /huashan_sect_master: \{/, "화산파 장문인 전용 모델 등록");
  assert.match(chars, /opts && opts\.npcV2 && !HERO_NPCS\[id\] && id !== "shaolin_abbot"/, "HERO_NPCS 는 v2 교체 제외");
  assert.match(chars, /createAbbotAvatar\(M\.chunkGroup, \{/, "방장 스님 hero_abbot 보존");
  assert.match(chars, /loadHeroNpc\(m, id, \{ renderer \}\)/, "무당·화산 장문인 전용 모델 로드 보존");
  // 장문인 프로필도 빠짐없이 존재하고, 무당 장문인은 상투·무당 도포, 화산 장문인은 검객 머리
  for (const [hub, id] of [["wudang", "wudang_sect_master"], ["huashan", "huashan_sect_master"]] as const) {
    const x = ALL.find((r) => r.def.id === id)!;
    assert.ok(x && x.prof && x.prof.relations.length >= 2, `${id} 프로필·인연`);
    const dna = npcDna({ profile: x.prof, id: x.def.id, role: x.def.role, job: x.def.job, roleTitle: x.def.name, zone: x.def.zone, hub });
    assert.equal(dna.hair, "topknot", `${id} 상투`);
    assert.ok(dna.paletteKey.startsWith(hub === "wudang" ? "wd" : "hs"));
  }
  // 결정성 + 표정·체격 다양성
  for (const hub of HUB_IDS) {
    const rows = ALL.filter((x) => x.hub === hub);
    const sigs = new Set(rows.map(({ def, prof }) => {
      const d = npcDna({ profile: prof, id: def.id, role: def.role, job: def.job, roleTitle: def.name, zone: def.zone, hub });
      return [d.hair, d.hairColor, d.height, d.build, d.skin, d.paletteKey, d.eyeScale, d.browAngle, d.mouthCurve].join("|");
    }));
    assert.ok(sigs.size >= rows.length - 2, `${hub} 서로 다른 외형 ${sigs.size}/${rows.length}`);
    const a = ALL.find((x) => x.hub === hub)!;
    const args = { profile: a.prof, id: a.def.id, role: a.def.role, job: a.def.job, roleTitle: a.def.name, zone: a.def.zone, hub };
    assert.equal(JSON.stringify(npcDna(args)), JSON.stringify(npcDna(args)), `${hub} 결정적`);
  }
});

// ---------- 3. 분리 JSON · 로더 ----------
test("분리 JSON: 거점별 파일로 나뉘고 data.js 는 비대해지지 않았다 (거점당 < 60KB)", () => {
  let total = 0;
  for (const hub of HUB_IDS) {
    const b = bytesOf(`../data/npc-profiles/${hub}.json`);
    assert.ok(b < 60_000, `${hub}.json ${(b / 1024).toFixed(1)}KB < 60KB`);
    total += b;
  }
  assert.ok(total < 360_000, `7개 파일 합계 ${(total / 1024).toFixed(1)}KB < 360KB`);
  const dataJs = read("../src/game/data.js");
  const dataBytes = bytesOf("../src/game/data.js");
  // 2027-01-02 Batch A 동기화(+38,319B: 월드맵 7거점·문파 7·무공 21·비급 21) 후에도 프로필 인라인 0.
  // Batch B 동기화(+32,276B)로 1,518,869B · Batch C 동기화(+8,965B)로 1,527,834B — 상한 1,550,000B.
  assert.ok(dataBytes < 1_550_000, `data.js ${(dataBytes / 1024).toFixed(1)}KB — 프로필 인라인 0 (아이템·의뢰·Batch A·B·C 내장 포함)`);
  assert.ok(!dataJs.includes("npc-profiles/wudang"), "data.js 에 새 거점 프로필 경로 없음");
  assert.ok(!dataJs.includes("무당객잔 주인") || !dataJs.includes("wudang_innkeeper\":{\"name\""), "data.js 에 무당 프로필 인라인 없음");
  assert.equal(profilesOf("wudang").profiles.length, 75, "wudang.json 은 75명만");
  // 소림 기존 경로는 그대로
  assert.equal(shaolinProfiles.length, 115);
});

test("프로필 로더: 거점 파일 1개만 fetch·캐시 · 실패 시 null(안전 폴백) · 소림 포함 전 29거점 통합", async () => {
  assert.equal(NPC_PROFILE_SPLIT_HUBS[0], "shaolin", "소림이 분리 JSON 목록의 맨 앞(디렉터리 통합)");
  assert.deepEqual(NPC_PROFILE_SPLIT_HUBS.slice(1, 8), HUB_IDS, "정파 7거점이 그다음 7개");
  assert.equal(NPC_PROFILE_SPLIT_HUBS.length, 29, "소림 1 + 정파 7 + 대도시·마을 12 + 접경 9 = 29개 거점");
  assert.ok(NPC_PROFILE_SPLIT_HUBS.includes("shaolin"));
  assert.equal(NPC_PROFILE_VERSION, "dev", "소스 기본값 — 배포(_site)에서만 커밋 SHA 로 치환된다");
  resetNpcProfileCache();
  const wudang = profilesOf("wudang");
  let calls = 0;
  const fakeFetch = async () => { calls++; return { ok: true, json: async () => wudang }; };
  assert.equal(npcProfilesFor("wudang"), null, "캐시 비어 있음");
  const list = await loadNpcProfiles("wudang", { url: "https://example.test/data/npc-profiles/wudang.json", fetchImpl: fakeFetch });
  assert.equal(list.length, 75);
  assert.equal(calls, 1, "거점 파일 1회 fetch");
  assert.equal(npcProfilesFor("wudang"), list, "캐시 저장");
  // 두 번째 호출은 캐시 hit (fetch 0)
  const again = await preloadNpcProfiles("wudang", { url: "https://example.test/x.json", fetchImpl: fakeFetch });
  assert.equal(again, list);
  assert.equal(calls, 1, "캐시 hit 시 재요청 없음");
  // 다른 거점은 아직 안 받았다 (거점 진입 시 해당 파일만)
  assert.equal(npcProfilesFor("emei"), null);
  // 실패: ok=false → null, 캐시에 안 들어가고 곧바로 재요청하지 않는다(30초 throttle)
  let badCalls = 0;
  const bad = await loadNpcProfiles("emei", { url: "https://example.test/emei.json", fetchImpl: async () => { badCalls++; return { ok: false, json: async () => null }; } });
  assert.equal(bad, null);
  assert.equal(npcProfilesFor("emei"), null);
  await loadNpcProfiles("emei", { url: "https://example.test/emei.json", fetchImpl: async () => { badCalls++; return { ok: false, json: async () => null }; } });
  assert.equal(badCalls, 1, "실패 후 30초 동안 재요청 안 함");
  // 예외도 안전 폴백
  const thrown = await loadNpcProfiles("kongtong", { url: "https://example.test/k.json", fetchImpl: async () => { throw new Error("network"); } });
  assert.equal(thrown, null);
  // 주소·fetch 주입이 없으면(테스트 환경) 소림도 안전 폴백 null — 이제 다른 거점과 같은 분리 로더를 쓴다
  assert.equal(await loadNpcProfiles("shaolin"), null);
  const shaolinInjected = await loadNpcProfiles("shaolin", { url: "https://example.test/shaolin.json", fetchImpl: async () => ({ ok: true, json: async () => shaolinProfiles }) });
  assert.equal(shaolinInjected, null, "주입 data 에 profiles 배열이 없으면 null (profiles 파일이 아닌 배열)");
  resetNpcProfileCache();
  assert.equal(await loadNpcProfiles("inn_village"), null);
  resetNpcProfileCache();
  // 직접 캐시 주입(테스트·폴백)
  setNpcProfiles("wudang", wudang.profiles);
  assert.equal(npcProfilesFor("wudang").length, 75);
  resetNpcProfileCache();
  assert.equal(npcProfilesFor("wudang"), null);
});

test("로딩 타이밍 배선: 거점 진입 전 preloadNpcProfiles · hub-layout 늦은 도착 덧입힘 · 소림 경로 보존", () => {
  const np = read("../src/game/npc-profiles.js");
  const layout = read("../src/game/hub-layout.js");
  const wild = read("../src/game/wilderness.js");
  const river = read("../src/game/river.js");
  const main = read("../src/game/main.js");
  const actions = read("../src/game/actions.js");
  const v2 = read("../src/game/npc-v2.js");
  // 로더: data/npc-profiles/${hubId}.json + ?v= 토큰
  assert.ok(np.includes("data/npc-profiles/${hubId}.json?v=${NPC_PROFILE_VERSION}"));
  assert.ok(np.includes("export function loadNpcProfiles(") && np.includes("export function preloadNpcProfiles(") && np.includes("export function npcProfilesFor("));
  // hub-layout: 소림 포함 전 29거점이 같은 캐시(npcProfilesFor(hubId))를 읽는다
  assert.ok(layout.includes('const profList = npcProfilesFor(hubId);'));
  assert.ok(!layout.includes("npcProfileDefs"), "hub-layout 에서 소림 특례(npcProfileDefs) 제거");
  assert.ok(layout.includes("if (S.locationId !== hubId || S.npcs !== npcsAtBuild) return;"), "늦은 도착 가드(다른 거점으로 떠났으면 무시)");
  assert.ok(layout.includes("npc.mesh.refreshNpcV2Profile(prof, def)"), "늦게 온 프로필로 v2 DNA 덧입힘");
  assert.ok(v2.includes("person.refreshNpcV2Profile = (profile, def = {}) =>"), "npc-v2 늦은 프로필 갱신");
  // 거점 접근 경로 선로딩
  assert.ok(wild.includes("if (dist <= 1100) preloadNpcProfiles(h.id);"), "야외에서 거점 1100m 안이면 프로필 선로딩");
  assert.ok(river.includes("preloadNpcProfiles(destHub)"), "배편 출발·이어하기 시 도착 거점 선로딩");
  assert.ok(actions.includes("if (safe) preloadNpcProfiles(safe.id);"), "쓰러짐 안전 거점 이동 전 선로딩");
  assert.ok(main.includes("await preloadNpcProfiles(at.locationId);"), "이어하기: 거점 로드 전 await");
  assert.ok(main.includes("if (hubId) await preloadNpcProfiles(hubId);"), "새 게임: 출신 거점 로드 전 await");
  assert.ok(main.includes("await Promise.all(bootHubs.map((h) => preloadNpcProfiles(h)));"), "검수 진입: 첫 씬 전 await");
  // 로딩 함수 순서: loadLocation 은 그대로 동기 (await 전환으로 인한 타이밍 버그 없음)
  assert.match(read("../src/game/hub-chunk.js"), /export function loadLocation\(id, mode = "travel", approachOffset = null\) \{/);
});

// ---------- 4. 2줄 이름표(이름 + 직함) ----------
test("2줄 이름표: nameplateSub(직함) — 이름과 같거나 비면 1줄, 머리 위 이름은 여전히 실명", () => {
  for (const { def, prof } of ALL) {
    assert.equal(nameplateText(prof), prof.name, `${def.id} 이름표 윗줄 = 실명`);
    assert.equal(nameplateSub(prof), def.name, `${def.id} 아랫줄 = 직함(원래 이름)`);
    assert.notEqual(nameplateSub(prof), nameplateText(prof), `${def.id} 중복 이름/직함 금지`);
  }
  // 소림 표본: 혜공 / 방장 스님, 진소이 / 점소이
  const sAb = shaolinProfiles.find((p) => p.id === "shaolin_abbot");
  const sWaiter = shaolinProfiles.find((p) => p.id === "shaolin_waiter");
  assert.equal(nameplateSub(sAb), "방장 스님");
  assert.equal(nameplateText(sAb), "혜공");
  assert.equal(nameplateSub(sWaiter), "점소이");
  // 이름과 직함이 같거나 비면 빈 문자열(1줄 유지 — 중복 방지)
  assert.equal(nameplateSub({ name: "혜공", title: "혜공" }), "");
  assert.equal(nameplateSub({ name: "혜공" }), "");
  assert.equal(nameplateSub({ name: "혜공", title: "  " }), "");
  assert.equal(nameplateSub(null), "");
});

test("2줄 이름표: scene.js label 은 opts.sub/줄바꿈일 때만 2줄 컴팩트 배지 · 기존 1줄 간판은 그대로", () => {
  const scene = read("../src/game/scene.js");
  assert.ok(scene.includes('export function label(text, color = "#fff", opts = null)'));
  assert.ok(scene.includes('let line1 = String(text ?? "");'));
  assert.ok(scene.includes('let sub = opts && opts.sub != null ? String(opts.sub).trim() : "";'));
  assert.ok(scene.includes('if (line1.includes("\\n")) { const parts = line1.split("\\n"); line1 = parts[0]; if (!sub) sub = (parts[1] || "").trim(); }'), "\\n 두 줄 입력 지원");
  assert.ok(scene.includes('if (sub && sub === line1) sub = "";'), "중복 이름/직함 방지");
  assert.ok(scene.includes("const twoLine = !!sub;"));
  assert.ok(scene.includes("const cacheKey = twoLine ? `${line1}|${color}|sub:${sub}` : `${line1}|${color}`;"), "캐시 키에 sub 포함");
  // Batch 2 폴리시: 2줄 배지는 컴팩트(1.55×0.485, 이름 52px·직함 30px, 여백 +34) — 1줄은 1.70×0.42 그대로
  assert.ok(scene.includes("const scaleX = twoLine ? 1.55 : 1.7;"), "2줄 가로 1.70→1.55 컴팩트");
  assert.ok(scene.includes("const scaleY = twoLine ? 0.485 : 0.42;"), "2줄 세로 0.42→0.485 컴팩트");
  assert.ok(scene.includes("canvasTextureWithRepaint(512, 160,"), "2줄 배지 캔버스");
  assert.ok(scene.includes('g.font = "bold 52px \'Malgun Gothic\', sans-serif";'), "윗줄 이름 굵게(52px 컴팩트)");
  assert.ok(scene.includes('g.font = "600 30px \'Malgun Gothic\', sans-serif";'), "아랫줄 직함 작게(30px 컴팩트)");
  assert.ok(scene.includes('g.fillStyle = "rgba(240,224,185,.92)"'), "직함은 은은한 연금색");
  assert.ok(scene.includes("g.fillText(sub, 256, 114, 432);"), "직함 maxWidth 넘침 방지");
  assert.ok(scene.includes("const tw = Math.min(456, Math.max(w1, w2) + 34);"), "배지 폭을 내용에 맞춰 타이트하게");
  // 기존 1줄 경로(간판·표지판) 100% 보존
  assert.ok(scene.includes("canvasTextureWithRepaint(512, 128,"), "1줄 캔버스 그대로");
  assert.ok(scene.includes('g.font = "bold 62px \'Malgun Gothic\', sans-serif"; g.textAlign = "center";'), "1줄 글꼴 그대로");
  assert.ok(scene.includes("sp.scale.set(scaleX, scaleY, 1); sp.userData.sharedAsset = true; return sp;"));
  // hub-layout: 프로필 이름표는 이름 + 직함 2줄, 높이는 살짝 올려 정수리·관모와 겹치지 않게
  const layout = read("../src/game/hub-layout.js");
  assert.ok(layout.includes("const sub = nameplateSub(prof);"));
  assert.ok(layout.includes('label(nameplateText(prof), prof.epithet ? "#ffe9a8" : "#fff", sub ? { sub } : null)'));
  assert.ok(layout.includes("lb.position.y = sub ? 2.52 : 2.45;"));
  // 이름표 교체 시 2줄(72개) 호출부가 아니라 label() 옵션으로만 넘긴다 — 간판 단줄 호출부 변경 없음
  assert.ok(!/label\(nameplateText\(prof\) \+ "\\n"/.test(layout), "label 2줄은 opts.sub 로 전달");
});
