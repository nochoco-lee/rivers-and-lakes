// NPC 상호작용 메뉴 게이트 전수 감사 — 2026-12-30 (전 29거점 · 전 19문파)
// 2027-01-02 Batch A: 템플릿 선배치 7세력(남궁·팽·제갈·모용·황보·만독·사마)은
//   data/hub-layouts.json 레이아웃 대신 worldmap.json npcs 로 세워지므로(허브 템플릿 폴백,
//   id = `${hubId}_npc${i+1}`) 그 NPC 목록을 감사 대상에 함께 넣는다 → 전 36거점 · 전 26문파.
// 2027-01-02 Batch B: 칠대·팔대세가·오악검파 7세력(악·언·서문·태산·형산·항산·숭산검)도 같은 템플릿 폴백 → 전 43거점 · 전 33문파.
// 2027-01-02 Batch C: 식객 장원 6곳(이가·만금·청풍·백화·철산·유림, 중립 village)·흑점 2곳(십리파·청야, 사파 sapa)도
//   같은 템플릿 폴백 → 전 51거점 · 문파 33 유지. 이 8곳은 문파 없는 중립·사파 거점이라 아직 스승이 없다(아래 전수 단언에서 제외).
// 2027-01-02 Batch D: 외해 섬 거점 해남파(해남도)·보타문(보타산) 2문파 추가 → 전 53거점 · 문파 35. 같은 템플릿 폴백이지만 문파(정파)라 지정 스승 6명이 그대로 연결된다.
// 2027-01-02 Batch E: 삼파전 혈교 총단(혈교) 1문파 추가 → 전 54거점 · 문파 36. magyo_fortress 템플릿 폴백, 지정 스승 3명(교주·대호법·수제자)이 연결된다.
// 근본 원인 감사(사용자 승인 "좋아 그렇게 해줘")의 회귀 테스트:
//  1) 문파 접선 창구: 19개 문파 모두 1~3명의 실제 지도부/지객에게만 입문·이탈·공헌 메뉴
//     (평범한 문파원·공양 승려·차객·연무 제자·산문지기·왈패 등에게 붙지 않는다)
//  2) 무공 전수: 지정 스승·은거 고수/표국주/무림맹 지부장·표사·교관급 직함만
//     (평범한 제자·무승·공양·차객·순찰·왈패는 teacherArtsForNpc == [])
//  3) 비무 신청: 비무대 밖에서는 안내 줄조차 띄우지 않는다 (actions.js 게이트 계약)
//  4) 39? 모든 지정 스승(무공 63종 teacherNpcId)이 월드에 있고 그 무공을 전수할 수 있다
//  5) data.js 내장 폴백(sects·npc-menus)이 data/*.json과 동일
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSectsData, isSectContact, sectAtHub, isSectHub } from "../src/core/sects.ts";
import { teacherArtsForNpc, isMartialInstructor, SAPA_MASTER_TEACHERS } from "../src/core/martial.ts";
import { validateNpcMenus } from "../src/core/npc-menus.ts";
import { arenaZonesFromLayout, arenaDuelGate } from "../src/game/duel-rules.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const layoutData = JSON.parse(read("../data/hub-layouts.json"));
const profileData = JSON.parse(read("../data/npc-profiles/shaolin.json"));
const sectData = JSON.parse(read("../data/sects.json"));
const artsData = JSON.parse(read("../data/martial-arts.json"));
const menusData = JSON.parse(read("../data/npc-menus.json"));
const worldmap = JSON.parse(read("../data/worldmap.json"));
const arts = artsData.arts;
const sects = sectData.sects;
const layouts = layoutData.layouts;
const locById = new Map(worldmap.locations.map((l: any) => [l.id, l]));
const profMap = new Map(profileData.profiles.map((p: any) => [p.id, p]));

// 거점 로드(hub-layout.js)와 같은 인물 레이어: 소림만 name=실명, roleTitle=원래 직함.
// 레이아웃 없는 템플릿 거점(Batch A 7세력): hub-templates.js spawnLocNpcs 와 같은 모양
// (월드맵 npcs 순서대로 id `${hubId}_npc${i+1}`, 이름이 곧 직함, 인원 3명).
function templateNpcInfos(hubId: string) {
  const loc: any = locById.get(hubId);
  if (!loc) return [];
  return loc.npcs.map((def: any, i: number) => ({
    id: `${hubId}_npc${i + 1}`, name: def.name, roleTitle: def.name, title: def.name,
    role: def.role, job: null, zone: null, faction: loc.faction || null, arenaRole: null,
  }));
}
function npcInfos(hubId: string) {
  const layout = layouts.find((l: any) => l.id === hubId);
  if (!layout) return templateNpcInfos(hubId);
  const out: any[] = [];
  const seen = new Set<string>();
  for (const raw of layout.npcs) {
    if (raw.inactive) continue;
    const prof = hubId === "shaolin" ? profMap.get(raw.id) : null;
    out.push({
      id: raw.id, name: prof ? prof.name : raw.name,
      roleTitle: prof ? (prof.title || raw.name) : raw.name,
      title: prof ? (prof.title || raw.name) : raw.name,
      role: raw.role, job: raw.job || null, zone: raw.zone || null,
      faction: raw.faction || null, arenaRole: raw.arenaRole || null,
    });
    seen.add(raw.id);
  }
  // 게임이 거점 로드 때 세우는 사파 고수 문하 스승(spawnDesignatedTeacherNpcs)
  for (const t of SAPA_MASTER_TEACHERS) {
    if (t.hubId !== hubId || seen.has(t.npcId)) continue;
    out.push({ id: t.npcId, name: t.name, roleTitle: t.name, title: t.name,
      role: "sapa", job: "sapa", zone: null, faction: "sapa", arenaRole: null });
  }
  return out;
}
const allInfosByHub = new Map<string, any[]>();
for (const l of layouts) allInfosByHub.set(l.id, npcInfos(l.id));
for (const loc of worldmap.locations)
  if (!allInfosByHub.has(loc.id)) allInfosByHub.set(loc.id, templateNpcInfos(loc.id));

function sectsAtHub(hubId: string) {
  return sects.filter((s: any) => isSectHub(s, hubId));
}
function ctxFor(hubId: string, info: any, preferredSectId?: string | null) {
  const loc = locById.get(hubId) as any;
  const sect = sectAtHub(sects, hubId, preferredSectId || undefined);
  const contact = sectsAtHub(hubId).some((s: any) => isSectContact(s, info));
  return {
    hubId, hubKind: loc?.kind, hubFaction: loc?.faction,
    npcFaction: info.faction || loc?.faction,
    sectId: sect?.id, sectFaction: sect?.faction,
    isSectContact: contact,
  };
}
const teachIds = (info: any, hubId: string, preferred?: string | null) =>
  teacherArtsForNpc(info, arts, ctxFor(hubId, info, preferred)).map((a: any) => a.id);

// 개편 전 데이터(2026-12-30 22e9520)의 접선 조건 — before/after 표를 위한 고정 기준.
const OLD_CONTACTS: Record<string, { roles: string[]; jobs?: string[]; names?: string[] }> = {
  shaolin: { roles: ["martial"] }, wudang: { roles: ["martial"] },
  huashan: { roles: ["martial"] }, emei: { roles: ["martial"] },
  kunlun: { roles: ["martial"] }, kongtong: { roles: ["martial"] },
  qingcheng: { roles: ["martial"] }, diancang: { roles: ["martial"] },
  gaebang: { roles: ["martial", "beggar"] },
  dangga: { roles: ["martial"], jobs: ["pharmacist"], names: ["약재상", "약방"] },
  nokrim: { roles: ["sapa", "martial"] }, heukdo: { roles: ["sapa", "martial"] },
  surochae: { roles: ["sapa", "martial"] },
  sapa_master: { roles: ["sapa"], jobs: ["sapa"], names: ["사파 왈패"] },
  magyo: { roles: ["sapa", "martial"] },
  poison_master: { roles: ["martial", "sapa"], jobs: ["pharmacist"], names: ["약재상", "약방"] },
  dart_master: { roles: ["martial", "sapa"] },
  black_master: { roles: ["sapa", "martial"] },
  river_master: { roles: ["sapa", "martial"] },
};
function oldIsContact(sectId: string, info: any): boolean {
  const old = OLD_CONTACTS[sectId];
  if (!old) return false;
  if (old.roles.includes(info.role)) return true;
  if (old.jobs && info.job && old.jobs.includes(info.job)) return true;
  const text = `${info.name || ""} ${info.roleTitle || ""}`;
  if (old.names && old.names.some((w) => text.includes(w))) return true;
  return false;
}

test("문파 접선 창구: 36개 문파 모두 1~3명 지도부/지객만 — 평범한 문원엔 입문·이탈 메뉴 없음", () => {
  assert.deepEqual(validateSectsData(sectData, {
    hubIds: worldmap.locations.map((l: any) => l.id),
    artIds: arts.map((a: any) => a.id),
    itemIds: JSON.parse(read("../data/items.json")).items.map((i: any) => i.id),
  }), []);
  const rows: string[] = [];
  let beforeTotal = 0, afterTotal = 0;
  for (const sect of sects) {
    const hubs = [sect.homeHubId, ...(sect.branchHubIds || [])];
    let before = 0, after = 0;
    const contacts: any[] = [];
    for (const hubId of hubs) {
      for (const info of allInfosByHub.get(hubId)!) {
        if (oldIsContact(sect.id, info)) before++;
        if (isSectContact(sect, info)) { after++; contacts.push({ ...info, hubId }); }
      }
    }
    beforeTotal += before; afterTotal += after;
    rows.push(`${sect.id.padEnd(14)} ${String(before).padStart(3)} → ${String(after).padStart(2)}명 : ` +
      contacts.map((c) => `${c.name}(${c.roleTitle}${c.hubId !== sect.homeHubId ? ` @${c.hubId}` : ""})`).join(", "));
    assert.ok(after >= 1, `${sect.id}: 접선 창구가 0명 (입문/이탈 불가 — 안 된다!)`);
    assert.ok(after <= 3, `${sect.id}: 접선 창구가 ${after}명이나 된다 (1~3명이어야 한다)`);
    // 최소 1명은 손님이 닿는 구역(핵심 구역 core가 아닌 곳)이어야 입문 문의가 막히지 않는다.
    const layoutOf = (hubId: string) => layouts.find((l: any) => l.id === hubId);
    const reachable = contacts.some((c) => {
      const lay = layoutOf(c.hubId);
      if (!lay) return true; // 템플릿 선배치(Batch A 7세력)는 구역(core) 구분 자체가 없다
      const z = (lay.zones || []).find((zn: any) => zn.id === c.zone);
      return !z || z.kind !== "sect_core";
    });
    assert.ok(reachable, `${sect.id}: 접선 창구가 모두 핵심 구역(core)뿐이라 손님이 닿을 수 없다`);
    // 접선 창구는 실제 지도부/지객급 직함이어야 한다.
    for (const c of contacts) {
      const text = `${c.name} ${c.roleTitle}`;
      // 2027-01-02 Batch A 세가·독문 지도부 직함(가주·문주·접선책) 추가
      // 2027-01-02 Batch E 혈교 지도부 직함(교주·대호법) 추가
      assert.ok(/방장 스님|지객|수제자|장문인|방주|분타주|장로|채주|부채주|두목|부두목|당가 약재상|당가 접선책|당가 가주|마교 호법|혈운관 대장|독왕|비수객|거두|수적 두목|무명객|가주|문주|접선책|교주|대호법/.test(text),
        `${sect.id} 접선 ${text}: 지도부/지객급이 아니다`);
    }
  }
  console.log("[npc-menu-audit] 문파 접선 창구 before → after\n" + rows.join("\n") +
    `\n합계 ${beforeTotal} → ${afterTotal}명`);
  assert.ok(beforeTotal >= 450, `개편 전 접선 후보 ${beforeTotal}명 (known baseline)`);
  // 기존 19문파 57명 + Batch A 7세력 21명(각 3명) + Batch B 7세력 21명(각 3명) + Batch D 2문파 6명 + Batch E 1문파 3명 = 108 상한(실제 98명 — 단일 창구 5문파 포함)
  assert.ok(afterTotal <= 108, `개편 후 접선 ${afterTotal}명 — 문파당 3명 이하`);
  // 대표 표본: 소림사는 30명 → 3명(방장 혜공·지객 도성·수제자 혜오)
  const sl = sects.find((s: any) => s.id === "shaolin");
  const slContacts = allInfosByHub.get("shaolin")!.filter((n) => isSectContact(sl, n)).map((n) => n.name).sort();
  assert.deepEqual(slContacts, ["도성", "혜오", "혜공"].sort());
  // 소림의 방장 시자(연진)·공양 승려·연무 제자·소림 무승은 접선이 아니다
  const byId = (id: string) => allInfosByHub.get("shaolin")!.find((n) => n.id === id);
  for (const id of ["shaolin_abbot_attendant", "shaolin_kitchen_diner", "shaolin_train_disciple",
    "shaolin_disciple2", "shaolin_tea_drinker", "shaolin_cook", "shaolin_guard1"])
    assert.equal(isSectContact(sl, byId(id)), false, `${id}는 소림사 접선 창구가 아니다`);
});

test("평범한 역할(공양·식사승·차객·제자·수련승·문지기·순찰·주민·점소이·왈패)엔 입문·전수 메뉴가 없다", () => {
  const designatedIds = new Set(arts.map((a: any) => a.teacherNpcId).filter(Boolean));
  const isOrdinary = (title: string, name: string) => {
    const t = `${name} ${title}`;
    if (/지객|수제자/.test(t)) return false; // 지객·수제자는 손님 맞이 창구
    return /공양|식사승|차객|수련승|수련생|산문지기|성문지기|산채문지기|분타 문지기|남문지기|관문지기|골목지기|내문지기|내성문지기|순찰|왈패|졸개|주민|점소이/.test(t) ||
      (/제자/.test(t) && !/지객/.test(t));
  };
  let checked = 0, designatedExempt = 0;
  for (const [hubId, infos] of allInfosByHub) {
    for (const info of infos) {
      if (!isOrdinary(info.roleTitle, info.name)) continue;
      checked++;
      // 입문·이탈·공헌 창구는 지정 스승이라도 절대 아니다.
      for (const sect of sectsAtHub(hubId)) {
        assert.equal(isSectContact(sect, info), false,
          `${hubId} ${info.name}(${info.roleTitle})가 ${sect.id} 접선 창구로 잡혔다`);
      }
      // 지정 스승(data/martial-arts.json teacherNpcId)은 그 무공 하나만 전수한다.
      // (조직 입문 무공의 지정 스승: 녹림 산채 졸개·흑도 왈패·수로채 짐꾼·빙궁 연무장 제자 등)
      if (designatedIds.has(info.id)) {
        designatedExempt++;
        const out = teacherArtsForNpc(info, arts, ctxFor(hubId, info));
        assert.ok(out.every((a: any) => a.teacherNpcId === info.id || a.tier === "basic" || a.tier === "common"),
          `${info.id}: 지정된 무공·기초·공통 외에 다른 문파 무공이 붙었다: ${out.map((a: any) => a.id).join(",")}`);
        assert.ok(out.some((a: any) => a.teacherNpcId === info.id), `${info.id}: 지정된 무공이 없다`);
        continue;
      }
      const artsOut = teacherArtsForNpc(info, arts, ctxFor(hubId, info));
      assert.equal(artsOut.length, 0,
        `${hubId} ${info.name}(${info.roleTitle})에게 무공 전수 메뉴가 붙는다: ${artsOut.map((a: any) => a.id).join(",")}`);
      assert.equal(isMartialInstructor(info), false, `${info.roleTitle}는 교관급이 아니다`);
    }
  }
  console.log(`[npc-menu-audit] 평범한 역할 ${checked}명 — 접선 0 · 비지정 전수 0 (지정 스승 예외 ${designatedExempt}명)`);
  assert.ok(checked >= 400, `평범한 역할 표본 ${checked}`);
  // 사파 도시 왈패(사파 왈패)는 어느 거점에서도 접선·전수가 아니다
  for (const [hubId, infos] of allInfosByHub) {
    for (const info of infos.filter((n) => n.name === "사파 왈패" || n.roleTitle === "사파 왈패")) {
      for (const sect of sectsAtHub(hubId))
        assert.equal(isSectContact(sect, info), false, `${hubId} 사파 왈패가 ${sect.id} 접선`);
      assert.deepEqual(teacherArtsForNpc(info, arts, ctxFor(hubId, info)), []);
    }
  }
  // 소림 표본: 공양 승려(혜정)·다선정 차객(무진)·연무 제자(소무)·각명(소림 무승)
  const sl = allInfosByHub.get("shaolin")!;
  for (const id of ["shaolin_kitchen_diner", "shaolin_tea_drinker", "shaolin_train_disciple", "shaolin_disciple2"]) {
    const info = sl.find((n) => n.id === id);
    assert.ok(info, id);
    assert.deepEqual(teacherArtsForNpc(info, arts, ctxFor("shaolin", info)), [], `${id} 전수 없음`);
  }
});

test("무공 전수: 지정 스승·교관급만 — 소림 교관 12명, 평범한 승려·연무 제자 제외", () => {
  const sl = allInfosByHub.get("shaolin")!;
  const teachers = sl.filter((n) => teacherArtsForNpc(n, arts, ctxFor("shaolin", n)).length > 0);
  const names = teachers.map((n) => `${n.name}(${n.roleTitle})`);
  console.log(`[npc-menu-audit] 소림사 전수 가능 ${teachers.length}명: ${names.join(", ")}`);
  for (const must of ["혜공", "혜원", "고담", "혜오", "각웅"])
    assert.ok(teachers.some((t) => t.name === must), `소림 교관(혜공·혜원·고담·혜오·각웅) ${must}`);
  for (const roleTitle of ["장로원 노승", "면벽 고수", "연무대 사범", "연무당 사범", "나한당 사범", "선정당 좌주", "연무장 사형"])
    assert.ok(teachers.some((t) => t.roleTitle.includes(roleTitle)), `소림 교관 직함 ${roleTitle}`);
  const nonTeachers = sl.filter((n) =>
    /공양 승려|다선정 차객|연무 제자|소림 무승|식사승|산문지기|내문지기|순찰 무승|행자승/.test(n.roleTitle));
  assert.ok(nonTeachers.length >= 8);
  for (const n of nonTeachers)
    assert.deepEqual(teacherArtsForNpc(n, arts, ctxFor("shaolin", n)), [],
      `소림 ${n.name}(${n.roleTitle})는 스승이 아니다`);
  // 전 54거점(레이아웃 29 + Batch A 템플릿 7 + Batch B 템플릿 7 + Batch C 템플릿 8 + Batch D 템플릿 2 + Batch E 템플릿 1): 거점마다 최소 1명의 스승(문파 교관·지정 스승·무림맹/표국/은거 고수·영웅)이 남아 있다
  // 단 Batch C 8거점(식객 장원 6·흑점 2)은 33문파를 늘리지 않은 중립·사파 템플릿 거점으로 스승이 없다 — 식객 무공 전수·흑점 접선 스승은 후속 런타임 PR(docs/clans-batch-c.md)에서 연결한다.
  const BATCH_C_NO_SECT = new Set(["lee_manor", "mangeum_manor", "cheongpung_manor", "baekhwa_manor",
    "cheolsan_manor", "yurim_manor", "heukjeom_west", "heukjeom_south"]);
  for (const [hubId, infos] of allInfosByHub) {
    if (BATCH_C_NO_SECT.has(hubId)) continue;
    const ts = infos.filter((n) => teacherArtsForNpc(n, arts, ctxFor(hubId, n)).length > 0);
    assert.ok(ts.length >= 1, `${hubId}: 전수 가능한 스승이 0명 (학습 경로가 끊겼다)`);
  }
  // 모든 지정 스승(teacherNpcId)이 월드에 있고 그 무공을 전수한다
  const missing: string[] = [];
  let designatedCount = 0;
  for (const art of arts) {
    if (!art.teacherNpcId) continue;
    designatedCount++;
    const found = [...allInfosByHub.entries()].find(([, infos]) =>
      infos.some((n) => n.id === art.teacherNpcId));
    if (!found) { missing.push(`${art.id} → ${art.teacherNpcId} (NPC 없음)`); continue; }
    const [hubId, infos] = found;
    const info = infos.find((n) => n.id === art.teacherNpcId);
    const out = teacherArtsForNpc(info, arts, ctxFor(hubId, info));
    if (!out.some((a: any) => a.id === art.id)) missing.push(`${art.id} → ${art.teacherNpcId} (${hubId}) 전수 불가`);
  }
  assert.deepEqual(missing, []);
  console.log(`[npc-menu-audit] 지정 스승 ${designatedCount}종 무공 전부 전수 가능`);
});

test("비무 신청: 비무대 밖에서는 항목 자체가 없다 — 안은 둘 다 안일 때만", () => {
  // actions.js가 비무대 밖 안내 줄을 다시 붙이지 않는다 (소스 계약)
  const actionsSrc = read("../src/game/actions.js");
  assert.ok(!actionsSrc.includes("비무대(연무대) 안에서만 가능 (안내)"),
    "actions.js에 비무대 밖 안내 줄이 남아 있다");
  assert.ok(/const gate = arenaDuelGate\(p\.pos, n\.pos, S\.arenaZones \|\| \[\]\);\s*if \(gate\.ok\)/.test(actionsSrc),
    "actions.js 비무 항목이 gate.ok일 때만 붙는다");
  // duel 게이트 자체: 소림 연무대 안/밖
  const slLayout = layouts.find((l: any) => l.id === "shaolin");
  const zones = arenaZonesFromLayout(slLayout, "숭산 소림사");
  assert.ok(zones.length >= 1);
  const arena = zones.find((z: any) => z.staged) || zones[0];
  const inside = { x: arena.x, z: arena.z };
  const outside = { x: 0, z: 212.8 }; // 소림 산문 밖 길목
  assert.equal(arenaDuelGate(inside, inside, zones).ok, true, "둘 다 비무대 안이면 ⚔ 비무 신청");
  assert.equal(arenaDuelGate(outside, outside, zones).ok, false, "밖이면 비무 신청 없음");
  assert.equal(arenaDuelGate(inside, outside, zones).ok, false, "NPC가 밖이면 없음");
  // 평범한 소림 승려(연무 제자)와 방장 모두 게이트 밖에서는 비무 항목이 붙지 않는다
  const sl = allInfosByHub.get("shaolin")!;
  for (const id of ["shaolin_train_disciple", "shaolin_abbot"]) {
    const n = sl.find((x) => x.id === id);
    assert.ok(n);
    const pos = { x: 0, z: 212.8 };
    assert.equal(arenaDuelGate(outside, pos, zones).ok, false, `${id} 비무대 밖`);
  }
  // 비무 게이트 roles(martial/sapa)는 유지되지만 비무대 밖에선 행이 안 붙는다
  const duelGate = menusData.gates.find((g: any) => g.id === "duel");
  assert.deepEqual(duelGate.roles, ["martial", "sapa"]);
});

test("data.js 내장 폴백(sects·npc-menus)이 data/*.json과 같고 메뉴 게이트가 유효하다", () => {
  assert.deepEqual(validateNpcMenus(menusData), []);
  const dataJs = read("../src/game/data.js");
  const sectsBlock = dataJs.match(/\/\/ SECTS_EMBEDDED_START[\s\S]*?export const SECTS_EMBEDDED = (.*?);\n\/\/ SECTS_EMBEDDED_END/);
  assert.ok(sectsBlock, "SECTS_EMBEDDED 블록");
  assert.deepEqual(JSON.parse(sectsBlock![1]), sectData, "sects.json ↔ data.js 내장 사본");
  const menusBlock = dataJs.match(/\/\/ NPC_MENUS_EMBEDDED_START[\s\S]*?export const NPC_MENUS_EMBEDDED = (.*?);\n\/\/ NPC_MENUS_EMBEDDED_END/);
  assert.ok(menusBlock, "NPC_MENUS_EMBEDDED 블록");
  assert.deepEqual(JSON.parse(menusBlock![1]), menusData, "npc-menus.json ↔ data.js 내장 사본");
  // 접선 조건은 id/직함 키워드로 좁히고, 광역 role("martial"/"sapa")만으로는 열지 않는다
  for (const s of sects) {
    const broad = (s.contactRoles || []).filter((r: string) => r === "martial" || r === "sapa");
    assert.deepEqual(broad, [], `${s.id}: 광역 role 접선 조건이 남아 있다`);
  }
});
