// 비무대 전용 비무 규칙 · 구경꾼 무피해 회귀 테스트 — 2026-12-29 승인 [#1682]
// 사용자 확정 [#1605]·[#1629]: "비무는 비무대/연무대 안에서 만난 NPC 하고만 — 둘 다 비무대 안에 있을 때만,
//   NPC 도 비무대 안에 있는 NPC 가 가끔 비무를 걸게."
// 사용자 확정 [#1648]: "비무 중에는 비무 상대 외에는 타격을 입지 않는다 (구경꾼 무피해)."
//
// 검증 범위:
//  1) 모든 거점의 arena 요소 → 이름 있는 비무대 영역 (소림 연무대·항주 비무장 포함)
//  2) bothInsideSameArena: 같은 비무대 안만 통과 — 플레이어 밖 / NPC 밖 / 다른 비무대 거절
//  3) startDuelPlan(= actions.startDuel 게이트): 밖이면 거절·안내, 둘 다 안이면 통과,
//     공식 대결(arena_spar·magyo_rank)은 이 게이트를 쓰지 않는다 (소스 계약)
//  4) NPC 선제 도전: 둘 다 같은 비무대 안 + 비적대 무인 + 체력 45% 초과 + 비무 아님 + 평온 + 쿨다운 아님
//  5) 선제 도전 기록: 결정적 rolled 확률·게임 하루 1번·쿨다운·세이브 정리(sanitize)
//  6) 구경꾼 무피해: 공격·광역·대인 초식(duelStrikeTargets)과 방어 초식 밀치기(defensePushTargets)가
//     비무 중에는 비무 상대만 맞히고/밀고 — 이전에 hostileT>0 였던 구경꾼도 예외가 아니다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ARENA_PAD, ARENA_CHALLENGE, ARENA_CHALLENGE_REWARD,
  arenaZonesFromLayout, arenaAt, isInsideArena, bothInsideSameArena, nearestArenaInfo, arenaDuelGate,
  startDuelPlan, duelTargetAllowed, duelStrikeTargets, defensePushTargets,
  arenaChallengeReward, arenaChallengeCooldownLeft, recordArenaChallenge, arenaChallengeEligible,
  arenaChallengeRoll, arenaChallengeIntro,
} from "../src/game/duel-rules.js";
import { ARENA_SPAR_REWARD, emptyArenaState, sanitizeArenaState } from "../src/game/arena-rules.js";

const layouts = JSON.parse(readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8"));
const worldmap = JSON.parse(readFileSync(new URL("../data/worldmap.json", import.meta.url), "utf8"));
const src = (name: string) => readFileSync(new URL(`../src/game/${name}`, import.meta.url), "utf8");
const layoutOf = (id: string) => layouts.layouts.find((l: any) => l.id === id);
const hubNameOf = (id: string) => worldmap.locations.find((l: any) => l.id === id).name;
const zonesOf = (id: string) => arenaZonesFromLayout(layoutOf(id), hubNameOf(id));
const pos = (x: number, z: number, y = 0) => ({ x, y, z });

// ── 1) 비무대 영역 ──────────────────────────────────────────────
test("비무대 영역: 모든 거점의 arena 요소가 이름 있는 비무대로 해석된다", () => {
  let hubs = 0, total = 0;
  for (const l of layouts.layouts) {
    const els = (l.elements || []).filter((e: any) => e.kind === "arena");
    const zs = arenaZonesFromLayout(l, hubNameOf(l.id));
    assert.equal(zs.length, els.length, `${l.id}: arena 요소 수만큼 영역`);
    if (els.length) hubs++;
    for (const z of zs) {
      assert.ok(typeof z.name === "string" && z.name.length >= 2, `${l.id}: 이름`);
      assert.ok(z.w > 0 && z.d > 0 && Number.isFinite(z.x) && Number.isFinite(z.z), `${l.id}: 크기·좌표`);
    }
    assert.equal(new Set(zs.map((z: any) => z.name)).size, zs.length, `${l.id}: 같은 거점 비무대 이름은 서로 다르다`);
    total += zs.length;
  }
  assert.ok(hubs >= 25 && total >= 25, `비무대 있는 거점 ${hubs}곳 · 영역 ${total}개`);
  // 무대 키트 이름은 그대로 (소림 연무대·항주 비무장)
  assert.ok(zonesOf("shaolin").some((z: any) => z.name === "소림 연무대" && z.staged), "소림 연무대");
  assert.ok(zonesOf("hangzhou").some((z: any) => z.name === "항주 비무장" && z.staged), "항주 비무장");
  // 비무대가 없는 거점(객잔 마을)은 빈 목록
  assert.deepEqual(zonesOf("inn_village"), []);
});

// ── 2) 안/밖 판정 ───────────────────────────────────────────────
test("bothInsideSameArena: 둘 다 같은 비무대 안만 통과, 밖·다른 비무대는 거절", () => {
  const zs = zonesOf("shaolin");
  const stage = zs.find((z: any) => z.name === "소림 연무대");
  const west = zs.find((z: any) => z.name === "숭산 서쪽 연무장");
  assert.ok(stage && west, "소림 연무대·서쪽 연무장");
  assert.equal(stage.x, 40); assert.equal(stage.z, 27);

  // 소림 연무대 안의 심판(50.2, 35.2)과 연무대 가운데의 플레이어
  assert.equal(bothInsideSameArena(pos(40, 27), pos(50.2, 35.2), zs)?.name, "소림 연무대");
  // 플레이어가 밖 (연무대에서 20m 남쪽)
  assert.equal(bothInsideSameArena(pos(40, 55), pos(50.2, 35.2), zs), null);
  // NPC 가 밖 (연무대 밖 30m)
  assert.equal(bothInsideSameArena(pos(40, 27), pos(40, 65), zs), null);
  // 서로 다른 비무대 (플레이어는 소림 연무대, NPC 는 서쪽 연무장)
  assert.equal(bothInsideSameArena(pos(40, 27), pos(-90, 0), zs), null);
  // 다른 비무대끼리 — 플레이어 서쪽 연무장, NPC 남쪽 연무장
  assert.ok(bothInsideSameArena(pos(-90, 0), pos(-89, 1), zs), "서쪽 연무장 안");
  assert.equal(bothInsideSameArena(pos(-90, 0), pos(0, 30), zs), null, "서쪽 vs 남쪽 연무장은 다른 무대");

  // 가장자리 여유(ARENA_PAD): 상판(14×12) 밖이지만 연무대 마당(26×26) 안이면 같은 무대
  assert.equal(isInsideArena(40 + 13 + ARENA_PAD - 0.05, 27, zs), true, "가장자리 pad 안");
  assert.equal(isInsideArena(40 + 13 + ARENA_PAD + 0.2, 27, zs), false, "가장자리 pad 밖");
  // 항주 비무장: 심판(-19.8, -173.3)과 플레이어(-30, -181)
  const hz = zonesOf("hangzhou");
  assert.equal(bothInsideSameArena(pos(-30, -181), pos(-19.8, -173.3), hz)?.name, "항주 비무장");
  assert.equal(bothInsideSameArena(pos(-30, -181), pos(-19.8, -140), hz), null, "항주 비무장 밖 NPC");
  // 가장 가까운 비무대 안내 (이름·방위)
  const near = nearestArenaInfo(zs, 40, 60);
  assert.ok(near && typeof near.name === "string" && near.name.length > 1 && /동|서|남|북/.test(near.dir), "가까운 비무대 정보");
});

// ── 3) 비무 신청 게이트 ─────────────────────────────────────────
test("startDuelPlan: 비무대 밖은 거절·안내, 둘 다 같은 비무대 안이면 통과", () => {
  const zs = zonesOf("shaolin");
  const out = startDuelPlan({ duel: null, playerPos: pos(0, 0), npcPos: pos(50.2, 35.2), zones: zs });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "player_outside");
  assert.match(out.message, /비무는 비무대\(연무대\) 안에서만 할 수 있소/);
  assert.match(out.message, /가까운 곳: .+ · .+쪽/, "가까운 비무대·방향 안내");

  const inn = startDuelPlan({ duel: null, playerPos: pos(0, 20), npcPos: pos(1, 21), zones: zonesOf("inn_village") });
  assert.equal(inn.ok, false);
  assert.equal(inn.reason, "no_arena");
  assert.match(inn.message, /비무대가 없다/);

  // 플레이어는 안, NPC 는 밖
  const otherOut = startDuelPlan({ duel: null, playerPos: pos(40, 27), npcPos: pos(40, 70), zones: zs });
  assert.equal(otherOut.ok, false);
  assert.equal(otherOut.reason, "other_outside");
  assert.match(otherOut.message, /소림 연무대/, "현재 비무대 이름 안내");

  // 둘 다 같은 비무대 안 → 통과
  const ok = startDuelPlan({ duel: null, playerPos: pos(40, 27), npcPos: pos(50.2, 35.2), zones: zs });
  assert.equal(ok.ok, true);
  assert.equal(ok.zone.name, "소림 연무대");

  // 이미 비무 중이면 거절
  const busy = startDuelPlan({ duel: { opponent: {}, kind: "arena_spar" }, playerPos: pos(40, 27), npcPos: pos(50.2, 35.2), zones: zs });
  assert.equal(busy.ok, false);
  assert.equal(busy.reason, "already_dueling");
});

test("공식 대결(arena_spar·magyo_rank)은 비무대 게이트를 쓰지 않는다 (소스 계약)", () => {
  const actions = src("actions.js");
  const pilot = src("arena-pilot.js");
  const magyo = src("magyo.js");
  const sim = src("sim.js");
  const layout = src("hub-layout.js");
  // startDuel 은 startDuelPlan(비무대 게이트)을 쓰고, endDuel 에 arena_challenge 분기가 있다
  const startBlock = actions.slice(actions.indexOf("export function startDuel("), actions.indexOf("export function endDuel("));
  assert.match(startBlock, /startDuelPlan\(\{ duel: S\.duel, playerPos: S\.player\.pos, npcPos: n\.pos, zones: S\.arenaZones/);
  assert.match(actions, /S\.duel\?\.kind === "arena_spar"\) \{ resolveArenaSpar\(won\)/);
  assert.match(actions, /S\.duel\?\.kind === "arena_challenge"\) \{ resolveArenaChallenge\(won\)/);
  assert.match(actions, /S\.duel\?\.kind === "magyo_rank"\) \{ resolveRankDuel\(won\)/);
  // 메뉴의 ⚔ 비무 신청 도 arenaDuelGate 를 통과할 때만 활성
  assert.match(actions, /arenaDuelGate\(p\.pos, n\.pos, S\.arenaZones \|\| \[\]\)/);
  // 연무대 심판의 친선 비무(arena_spar)는 게이트를 쓰지 않는다 그대로 유지
  const sparBlock = pilot.slice(pilot.indexOf("export function startArenaSpar("), pilot.indexOf("export function resolveArenaSpar("));
  assert.ok(sparBlock.includes('kind: "arena_spar"'), "arena_spar 그대로");
  assert.ok(!sparBlock.includes("arenaDuelGate"), "심판 친선 비무는 비무대 게이트 미적용 (기존 유지)");
  // 마교 서열전(magyo_rank)도 그대로 — magyo.js 가 직접 S.duel 을 만든다
  assert.ok(magyo.includes('kind: "magyo_rank"'), "magyo_rank 그대로");
  // NPC 선제 도전 배선: sim.step → updateArenaChallenge(showMenu), hub-layout → S.arenaZones
  assert.ok(sim.includes("updateArenaChallenge(showMenu)"), "sim 이 선제 도전 검사 호출");
  assert.ok(sim.includes("updateArenaChallenge"), "sim import");
  assert.match(layout, /S\.arenaZones = layout \? arenaZonesFromLayout\(layout, loc\.name \|\| ""\) : \[\]/);
  // 선제 도전은 승낙/사양 메뉴로만 시작한다 (startArenaChallenge 는 메뉴 fn 안에서만 불린다)
  assert.match(pilot, /fn: \(\) => startArenaChallenge\(n, zone\)/);
  assert.match(pilot, /label: "🙏 사양한다/);
});

// ── 4) NPC 선제 도전 조건 ──────────────────────────────────────
function shaolinFixture() {
  const zs = zonesOf("shaolin");
  const npcs = layoutOf("shaolin").npcs.map((n: any) => ({ ...n, active: true, pos: pos(n.x, n.z, n.y || 0), hp: 60, maxHp: 60 }));
  // 연무대 안 무인 하나를 뽑아 플레이어를 그 곁에 세운다
  const cand = npcs.find((n: any) => n.role === "martial" && !n.arenaRole &&
    bothInsideSameArena(pos(40, 27), n.pos, zs));
  assert.ok(cand, "소림 연무대 안 비적대 무인");
  return { zs, npcs, cand, player: { ...pos(cand.pos.x + 3, cand.pos.z), hp: 100, maxHp: 100 } };
}

test("NPC 선제 도전: 둘 다 같은 비무대 안의 비적대 무인일 때만 조건 충족", () => {
  const { zs, npcs, cand, player } = shaolinFixture();
  const base = { arena: null, hubId: "shaolin", gameMin: 600, player, npcs, zones: zs };
  const ok = arenaChallengeEligible(base);
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.npc.id, cand.id);
  assert.equal(ok.zone.name, "소림 연무대");

  // 플레이어가 비무대 밖
  assert.equal(arenaChallengeEligible({ ...base, player: { ...player, x: 0, z: 150 } }).reason, "outside");
  // 야외
  assert.equal(arenaChallengeEligible({ ...base, wilderness: true }).reason, "wilderness");
  // 이미 비무 중
  assert.equal(arenaChallengeEligible({ ...base, duelActive: true }).reason, "duel");
  // 체력 45% 이하 (45% 정확히도 거절, 46%는 통과)
  assert.equal(arenaChallengeEligible({ ...base, player: { ...player, hp: 45, maxHp: 100 } }).reason, "hp");
  assert.equal(arenaChallengeEligible({ ...base, player: { ...player, hp: 46, maxHp: 100 } }).ok, true);
  // 쓰러진 상태
  assert.equal(arenaChallengeEligible({ ...base, player: { ...player, downed: true } }).reason, "downed");
  // 싸움 중 (주변에 적대자)
  const withHostile = npcs.map((n: any) => n.id === "shaolin_arena_watcher" ? { ...n, hostileT: 5 } : n);
  assert.equal(arenaChallengeEligible({ ...base, npcs: withHostile }).reason, "combat");
  // 도적 사건 진행 중 등 외부 평온 조건
  assert.equal(arenaChallengeEligible({ ...base, extraCalm: false }).reason, "combat");

  // 같은 비무대 안 무인이 없으면(무인 전부 밖으로)
  const moved = npcs.map((n: any) => n.role === "martial" ? { ...n, pos: pos(0, 160, 0) } : n);
  assert.equal(arenaChallengeEligible({ ...base, npcs: moved }).reason, "no_challenger");
  // 같은 무대 안 무인 전부가 심판(arenaRole)이면 각자 메뉴가 있으므로 선제 도전 후보에서 빠진다
  const inStage = (n: any) => arenaAt(n.pos.x, n.pos.z, zs)?.name === "소림 연무대";
  const onlyMaster = npcs.map((n: any) => n.role === "martial" && inStage(n) ? { ...n, arenaRole: "spar_master" } : n);
  assert.equal(arenaChallengeEligible({ ...base, npcs: onlyMaster }).reason, "no_challenger");
  // 무인이 아닌 NPC(공용민)는 후보가 아니다
  const onlyCommoner = npcs.map((n: any) => n.role === "martial" && inStage(n) ? { ...n, role: "commoner" } : n);
  assert.equal(arenaChallengeEligible({ ...base, npcs: onlyCommoner }).reason, "no_challenger");
  // 후보가 적대 상태면 제외
  const hostileCand = npcs.map((n: any) => n.id === cand.id ? { ...n, hostileT: 6 } : n);
  const r = arenaChallengeEligible({ ...base, npcs: hostileCand });
  assert.equal(r.ok, false);
  // 다른 비무대에 있는 무인은 같은 무대가 아니다: 플레이어는 연무대, 무인들은 서쪽 연무장
  const westOnly = npcs.map((n: any) => n.role === "martial" ? { ...n, pos: pos(-90, 1.5) } : n);
  assert.equal(arenaChallengeEligible({ ...base, npcs: westOnly }).reason, "no_challenger");
  assert.equal(bothInsideSameArena(player, pos(-90, 1.5, 0), zs), null, "플레이어(연무대)와 서쪽 무인은 다른 무대");
  // 플레이어가 서쪽 연무장 안으로 들어가면 같은 무대 무인으로 성립한다
  const inWest = arenaChallengeEligible({ ...base, npcs: westOnly, player: { ...player, x: -90, z: 0 } });
  assert.equal(inWest.ok, true, inWest.reason);
  assert.equal(inWest.zone.name, "숭산 서쪽 연무장");
});

test("NPC 선제 도전: 쿨다운·게임 하루 1번·세이브 정리·결정적 확률", () => {
  const { zs, npcs, cand, player } = shaolinFixture();
  const base = { hubId: "shaolin", gameMin: 600, player, npcs, zones: zs };
  const fresh = emptyArenaState();
  assert.deepEqual(fresh.challenge, {}, "빈 상태에 challenge 기록 포함 (구버전 세이브 안전)");

  // 처음엔 쿨다운 없음
  assert.equal(arenaChallengeCooldownLeft(fresh, "shaolin", 600), 0);
  assert.equal(arenaChallengeEligible({ ...base, arena: fresh }).ok, true);

  // 기록 → 원본 불변, 같은 날은 쿨다운
  const rec = recordArenaChallenge(fresh, "shaolin", 600);
  assert.deepEqual(fresh.challenge, {}, "원본 불변");
  assert.deepEqual(rec.challenge.shaolin, { day: 0, count: 1, lastMin: 600 });
  assert.ok(arenaChallengeCooldownLeft(rec, "shaolin", 700) > 0, "같은 날 쿨다운");
  const after = arenaChallengeEligible({ ...base, arena: rec, gameMin: 700 });
  assert.equal(after.ok, false);
  assert.equal(after.reason, "cooldown");
  // 다른 거점은 별도 기록 (거점별 쿨다운)
  assert.equal(arenaChallengeCooldownLeft(rec, "hangzhou", 700), 0);
  // 다음 날(게임 하루 뒤)에는 다시 가능
  const nextDay = 600 + 1440;
  assert.equal(arenaChallengeCooldownLeft(rec, "shaolin", nextDay), 0);
  assert.equal(arenaChallengeEligible({ ...base, arena: rec, gameMin: nextDay }).ok, true);

  // 짧은 쿨다운(6게임시간) 경로: 오늘 횟수가 상한 미만일 때
  const partial = { ...emptyArenaState(), challenge: { shaolin: { day: 0, count: 0, lastMin: 900 } } };
  assert.equal(arenaChallengeCooldownLeft(partial, "shaolin", 1000), ARENA_CHALLENGE.cooldownGameMin - 100);
  assert.equal(arenaChallengeEligible({ ...base, arena: partial, gameMin: 1000 }).reason, "cooldown");
  assert.equal(arenaChallengeCooldownLeft(partial, "shaolin", 900 + ARENA_CHALLENGE.cooldownGameMin), 0);

  // 깨진 세이브 값 정리
  const dirty = sanitizeArenaState({ challenge: { shaolin: { day: -3, count: "x", lastMin: Infinity }, bogus: null } });
  assert.deepEqual(dirty.challenge.shaolin, { day: 0, count: 0, lastMin: 0 });
  assert.equal((dirty.challenge as any).bogus, undefined);
  assert.deepEqual(sanitizeArenaState(null).challenge, {}, "구버전 세이브 → 빈 challenge");

  // 결정적 굴림: 같은 입력 = 같은 값, [0,1) 범위, 확률은 수수하게(약 5%)
  const a = arenaChallengeRoll("shaolin", cand.id, 600, 120);
  assert.equal(a, arenaChallengeRoll("shaolin", cand.id, 600, 120), "결정적");
  assert.ok(a >= 0 && a < 1);
  let hits = 0; const N = 4000;
  for (let g = 0; g < N; g++) if (arenaChallengeRoll("shaolin", cand.id, g, 120) < ARENA_CHALLENGE.chance) hits++;
  const frac = hits / N;
  assert.ok(frac > 0.03 && frac < 0.07, `굴림 분포 ≈ chance (${frac.toFixed(3)})`);
  assert.ok(ARENA_CHALLENGE.chance > 0 && ARENA_CHALLENGE.chance <= 0.1, "가끔 — 낮은 확률");
  assert.ok(ARENA_CHALLENGE.hpMinPct === 0.45 && ARENA_CHALLENGE.dailyCap === 1);

  // 도전 인사말·보상은 수수하게 (심판 친선 비무 첫 승 28냥보다 작다)
  assert.equal(arenaChallengeReward(true).gold, ARENA_CHALLENGE_REWARD.win.gold);
  assert.ok(arenaChallengeReward(true).gold < ARENA_SPAR_REWARD.firstWin.gold, "친선 비무보다 수수한 보상");
  assert.ok(arenaChallengeReward(false).xp > 0 && arenaChallengeReward(false).gold === 0, "패배는 통찰만");
  const intro = arenaChallengeIntro(cand.name, "소림 연무대");
  assert.ok(intro.includes(cand.name) && intro.includes("소림 연무대") && intro.includes("비무"));
});

// ── 5) 구경꾼 무피해: 공격·광역·초식 ─────────────────────────────
test("구경꾼 무피해: 비무 중 공격·광역·초식은 비무 상대만 맞힌다 (적대 표시 구경꾼도 제외)", () => {
  // 플레이어 (0,0) 북쪽(+z)을 바라본다
  const mk = (id: string, x: number, z: number, extra: any = {}) =>
    ({ id, name: id, active: true, dead: false, downed: false, role: "martial", hostileT: 0,
      pos: pos(x, z), hp: 60, maxHp: 60, hitT: 0, provokedByPlayer: false, ...extra });
  const opp = mk("opp", 0, 1.6);
  const bystanderHostile = mk("bystander_hostile", 0.5, 1.7, { hostileT: 9 }); // 이전에 적대였던 구경꾼
  const bystanderNeutral = mk("bystander_neutral", -0.4, 1.8);               // 무고한 구경꾼
  const bystanderBehind = mk("bystander_behind", 0, -1.0);
  const npcs = [opp, bystanderHostile, bystanderNeutral, bystanderBehind];
  const opts = { px: 0, py: 0, pz: 0, yaw: 0, range: 2.3, arcDot: 0.35 };

  // 비무 중: 상대 한 명만
  const targets = duelStrikeTargets(npcs, { ...opts, duelOpponent: opp });
  assert.deepEqual(targets.map((n: any) => n.id), ["opp"], "비무 중 타격 대상은 비무 상대뿐");
  assert.ok(!targets.includes(bystanderHostile), "hostileT>0 구경꾼도 제외");
  assert.equal(duelTargetAllowed(bystanderHostile, opp), false);
  assert.equal(duelTargetAllowed(opp, opp), true);

  // 광역 스플래시도 targets 안에서만 돈다: 구경꾼 체력은 그대로
  const hpBefore = npcs.map((n: any) => n.hp);
  for (const t of targets) t.hp -= 30;
  for (const m of targets) { if (m !== opp) m.hp = Math.max(1, m.hp - 900); }
  assert.equal(opp.hp, 30, "상대만 피해");
  assert.deepEqual(npcs.slice(1).map((n: any) => n.hp), hpBefore.slice(1), "구경꾼 무피해");
  assert.ok(npcs.slice(1).every((n: any) => !n.provokedByPlayer && n.hitT === 0), "구경꾼 자극 없음");

  // 대인 초식(techniqueTarget)도 같은 필터: 첫 대상은 사거리 안 상대
  const tech = duelStrikeTargets(npcs, { ...opts, range: 6, arcDot: 0.2, duelOpponent: opp });
  assert.equal(tech[0].id, "opp");
  assert.equal(tech.length, 1, "초식 후보에도 구경꾼 없음");

  // 은밀 초식: mustSee(시야)로 상대가 안 보이면 빈 목록 — 구경꾼으로 대체되지 않는다
  const hidden = duelStrikeTargets(npcs, { ...opts, range: 6, arcDot: 0.2, duelOpponent: opp, mustSee: () => false });
  assert.equal(hidden.length, 0);

  // 비무가 아니면(duelOpponent null) 기존대로 호 안의 NPC 는 모두 대상 (회귀 방지)
  const normal = duelStrikeTargets(npcs, opts);
  assert.ok(normal.some((n: any) => n.id === "bystander_neutral"));
  assert.ok(normal.some((n: any) => n.id === "bystander_hostile"));
  assert.ok(!normal.some((n: any) => n.id === "bystander_behind"), "등 뒤는 호 밖");
  // 0.6m 이내는 방향과 무관하게 포함 (원거리 판정 유지)
  const closeBehind = mk("close", 0, -0.4);
  assert.ok(duelStrikeTargets([closeBehind], opts).some((n: any) => n.id === "close"));
});

// ── 6) 구경꾼 무피해: 방어 초식 밀치기 ───────────────────────────
test("구경꾼 무피해: 방어 초식 밀치기(actions.js:370)도 비무 중에는 비무 상대만 민다", () => {
  const mk = (id: string, x: number, z: number, extra: any = {}) =>
    ({ id, name: id, active: true, dead: false, downed: false, hostileT: 0,
      pos: pos(x, z), hitT: 0, provokedByPlayer: false, ...extra });
  const opp = mk("opp", 0, 2.0);
  const hostileBystander = mk("bystander_hostile", 0.5, 1.8, { hostileT: 9 });
  const neutralBystander = mk("bystander_neutral", -0.5, 1.8);
  const npcs = [opp, hostileBystander, neutralBystander];
  const opts = { px: 0, py: 0, pz: 0, yaw: 0, range: 3, arcDot: 0.3, push: 1.2 };

  // 비무 중: 상대만 밀린다. hostileT>0 구경꾼은 절대 밀리지 않는다
  const duelPush = defensePushTargets(npcs, { ...opts, duelOpponent: opp });
  assert.deepEqual(duelPush.map((t: any) => t.n.id), ["opp"], "비무 중 밀치기 대상은 상대뿐");
  const before = npcs.map((n: any) => ({ x: n.pos.x, z: n.pos.z }));
  for (const t of duelPush) { t.n.pos.x += t.dx; t.n.pos.z += t.dz; t.n.hitT = 0.3; }
  assert.ok(Math.abs(opp.pos.z - 2.0 - 1.2) < 1e-9, "상대는 밀려난다");
  assert.deepEqual([hostileBystander.pos.x, hostileBystander.pos.z], [before[1].x, before[1].z], "적대 표시 구경꾼 위치 불변");
  assert.deepEqual([neutralBystander.pos.x, neutralBystander.pos.z], [before[2].x, before[2].z], "구경꾼 위치 불변");
  assert.equal(hostileBystander.hitT, 0, "구경꾼 hitT 자극 없음");
  assert.equal(hostileBystander.provokedByPlayer, false, "구경꾼 도발 표시 없음");

  // 비무 중 상대가 사거리 밖이면 아무도 밀지 않는다 (구경꾼으로 대체 없음)
  const farOpp = { ...opp, pos: pos(0, 9) };
  const far = defensePushTargets([farOpp, hostileBystander, neutralBystander], { ...opts, duelOpponent: farOpp });
  assert.equal(far.length, 0, "사거리 밖이면 빈 목록");

  // 비무가 아니면: 적대자·토벌대·도적 사건 도적만 밀린다 (기존 규칙 유지)
  const pushed = defensePushTargets(npcs, opts);
  assert.deepEqual(pushed.map((t: any) => t.n.id), ["bystander_hostile"], "비무 밖: 적대자만");
  const taboo = mk("taboo", 0, 1.9, { isTabooPursuit: true });
  assert.ok(defensePushTargets([taboo, neutralBystander], opts).some((t: any) => t.n.id === "taboo"));
  const bandit = mk("bandit", 0, 1.9);
  assert.ok(defensePushTargets([bandit, neutralBystander], { ...opts, bandit, banditActive: true })
    .some((t: any) => t.n.id === "bandit"), "도적 사건 도적");
  assert.equal(defensePushTargets([bandit, neutralBystander], { ...opts, bandit, banditActive: false }).length, 0);
  // 뒤쪽 구경꾼은 호 밖
  const behind = mk("behind", 0, -1.5, { hostileT: 5 });
  assert.equal(defensePushTargets([behind], opts).length, 0, "뒤쪽 적대자도 호 밖");
});
