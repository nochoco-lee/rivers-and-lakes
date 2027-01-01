// arena-pilot.js — 연무대·목인항·의뢰 게시판·친선 비무·소문꾼 (초반 거점 콘텐츠 파일럿)
// 2026-12-29: 소림(소림 연무대)·항주(항주 비무장)에 놓인 연무대 키트의 상호작용.
// 규칙 수치는 arena-rules.js(순수 함수)에 두고, 여기서는 S/토스트/스킬 효과와 연결한다.
// 진입점: actions.tryInteract() → tryArenaStationInteract / arenaNpcMenuOptions,
//         actions.endDuel() → resolveArenaSpar, systems.npcLine() → sparMasterGreeting.
import { S, checkTitleChange, effMaxHp } from "./state.js";
import { showInfoCard, toast } from "./ui.js";
import { playSfx } from "./audio.js";
import { clampStanding } from "./rules.js";
import { applyMartialGain, martialArtById, martialState, stageName, learnedEntry } from "./martial.js";
import { acceptCityQuest, activeCityQuests, questDefsHere } from "./quests.js";
import { itemDefById } from "./economy.js";
import { setArmed } from "./armed.js";
import {
  ARENA_DUMMY_CAP, ARENA_SPAR_REWARD, arenaDay, dummyDayInfo, dummyTrainingPlan, emptyArenaState,
  recordDummyRound, recordSpar, rumorLine, rumorTier, sanitizeArenaState, sparMasterGreeting,
  sparRecord, sparReward, sparScoreText,
} from "./arena-rules.js";
import { activeBlessing } from "./courtyard-rules.js";
import {
  ARENA_CHALLENGE, arenaChallengeEligible, arenaChallengeIntro, arenaChallengeReward, arenaChallengeRoll,
  arenaDuelGate, recordArenaChallenge,
} from "./duel-rules.js";

/** 당일 「무운의 기원」 버프의 통찰 보너스 (없으면 0) — courtyard-rules.js. */
export function arenaFortuneBonus() {
  const b = activeBlessing(S.courtyard, S.gameMin);
  return b && b.kind === "fortune" ? b.insight : 0;
}

/** S.arena (세이브 포함) — 없으면 빈 상태로 만든다. */
export function arenaState() {
  if (!S.arena || typeof S.arena !== "object") S.arena = emptyArenaState();
  return S.arena;
}

const DUMMY_FLAVOR = {
  shaolin: "소림 연무대 목인항에서 나한권 기본기를 닦았다. 짚 목인이 묵직하게 울린다.",
  hangzhou: "항주 비무장 목인항에서 강남 장법 기본기를 닦았다. 나무 목인이 팔을 받아 낸다.",
  default: "목인항에서 기본기를 닦았다. 나무 목인이 흔들린다.",
};

/** 수련·통찰을 쌓을 무공: 지정 무공 → 운용 중 무공 → 첫 learned. */
export function focusArtId() {
  const st = martialState();
  const learned = st.learned || {};
  if (st.focus && learned[st.focus]) return st.focus;
  for (const id of st.active || []) if (learned[id]) return id;
  const first = Object.keys(learned)[0];
  return first || null;
}

// ---------- 목인항 수련 ----------
export const DUMMY_TRAINING_HITS = 6;

/** 목인항 수련 시작. 시작만으로는 숙련·기록이 생기지 않고, 실제로 목인을 쳐야 한다. */
export function doDummyTraining(st) {
  const p = S.player, hubId = S.locationId;
  if (S.dummyTraining?.active && S.dummyTraining.hubId === hubId) {
    toast(`🥋 목인항 수련 진행 중 — ${S.dummyTraining.hits}/${S.dummyTraining.needed}타 · 공격으로 목인을 직접 쳐라`, 3200);
    return true;
  }
  const plan = dummyTrainingPlan(arenaState(), hubId, S.gameMin, p.energy, arenaFortuneBonus());
  if (!plan.ok) { toast(`🥋 ${plan.reason}`, 3200); return false; }
  const artId = focusArtId();
  const art = artId ? martialArtById(artId) : null;
  if (!art) {
    toast("🥋 목인을 칠 무공이 없다. 먼저 무공을 익히고 운용·지정하자 (☰ 상세 패널)", 4000);
    return false;
  }
  const points = (st.points?.length ? st.points : [{ x: st.x, z: st.z }]).map((pt) => ({ x: pt.x, z: pt.z }));
  S.dummyTraining = { active: true, hubId, hits: 0, needed: DUMMY_TRAINING_HITS, artId, points };
  p.meditating = false;
  playSfx("uiClick", 0.7);
  toast(`🥋 목인항 수련 시작! 공격으로 목인을 ${DUMMY_TRAINING_HITS}번 직접 쳐라 — 다 치면 ${art.name} 숙련이 오른다`, 4600);
  return true;
}

function finishDummyTraining(game) {
  if (typeof game.onComplete === "function") {
    S.dummyTraining = null;
    game.onComplete();
    return true;
  }
  const p = S.player, hubId = game.hubId;
  const state = arenaState();
  const bonusXp = arenaFortuneBonus();
  const plan = dummyTrainingPlan(state, hubId, S.gameMin, p.energy, bonusXp);
  S.dummyTraining = null;
  if (!plan.ok) { toast(`🥋 ${plan.reason} — 이번 수련은 기록하지 않았다`, 3600); return false; }
  const art = martialArtById(game.artId);
  if (!art) return false;
  p.energy = Math.max(0, p.energy - plan.cost.energy);
  S.gameMin += plan.cost.gameMin;
  p.meditating = false;
  S.arena = recordDummyRound(state, hubId, S.gameMin);
  const res = applyMartialGain(game.artId, plan.xp, "combat", "dummy_training");
  const gained = res ? Math.round(res.gained) : 0;
  const flavor = DUMMY_FLAVOR[hubId] || DUMMY_FLAVOR.default;
  const tail = res
    ? (gained > 0 ? `${art.name} 숙련 +${gained} (${stageName(learnedEntry(game.artId).xp)})` : `${art.name}은 이미 극의다`)
    : `${art.name} 숙련은 오르지 않았다`;
  toast(`🥋 ${flavor} ${tail}${bonusXp ? ` (무운의 기원 +${bonusXp})` : ""} · 오늘 ${plan.count + 1}/${ARENA_DUMMY_CAP}회`, 4200);
  return true;
}

/** sim.step(dt)가 호출: 실제 타격 수(mastery-runtime이 센다)가 차면 완료한다. */
export function updateDummyTraining(dt) {
  const game = S.dummyTraining;
  if (!game?.active) return;
  const p = S.player;
  if (S.wilderness || game.hubId !== S.locationId || p.downed) {
    S.dummyTraining = null;
    return;
  }
  const near = (game.points || []).some((pt) => Math.hypot(pt.x - p.pos.x, pt.z - p.pos.z) <= 18);
  if (!near) {
    S.dummyTraining = null;
    toast("🥋 목인항에서 멀어져 수련을 접었다", 2400);
    return;
  }
  if (game.hits >= game.needed) finishDummyTraining(game);
}

// ---------- 의뢰 게시판 ----------
/** 게시판에 붙는 '거점 안' 의뢰 — 거점을 떠나지 않고 끝낼 수 있는 것만. */
export function boardOffers() {
  if (S.wilderness) return [];
  return questDefsHere().filter((def) => def && def.scope === "hub" && !def.ledger);
}

export function rewardSummary(def) {
  const r = def.reward || {};
  const parts = [];
  if (r.gold) parts.push(`${r.gold}냥`);
  if (r.standing) parts.push(`평판 ${r.standing > 0 ? "+" : ""}${r.standing}`);
  if (r.credit) parts.push(`신용 +${r.credit}`);
  for (const ri of r.items || []) {
    const d = itemDefById(ri.item);
    parts.push(`${d ? d.name : ri.item} ${ri.count}`);
  }
  return parts.join(" · ") || "보상 적음";
}

function showBoardMenu(showMenu, st) {
  const offers = boardOffers();
  const title = `${st.title || "의뢰 게시판"} — 거점 안에서 끝나는 의뢰 ${offers.length}건`;
  const opts = [];
  for (const def of offers.slice(0, 12)) {
    const first = def.stages?.[0];
    opts.push({
      label: `📜 ${def.title} — ${def.giverName || ""} · ${first?.text || ""} (${rewardSummary(def)})`,
      fn: () => { acceptCityQuest(def.id); },
    });
  }
  if (!offers.length) {
    opts.push({ label: "📜 지금은 붙은 의뢰가 없다 — 6게임시간마다 새로 붙는다", fn: () => {} });
  }
  const active = activeCityQuests();
  if (active.length) {
    opts.push({ label: `📋 진행 중인 의뢰 ${active.length}건 보기`, fn: () => {
      toast(active.map(({ def }) => `📜 ${def.title}: ${def.stages[0]?.text || ""}`).join(" / "), 5200);
    } });
  }
  showMenu(title, opts);
}

export function interactBoardStation(showMenu, st) {
  showBoardMenu(showMenu, st);
}

// ---------- 상호작용 지점 (E) ----------
/** tryInteract()에서 NPC 대화보다 먼저 호출. 목인항·게시판에 가까우면 메뉴를 연다. */
export function tryArenaStationInteract(showMenu) {
  if (S.wilderness) return false;
  const stations = S.arenaStations || [];
  if (!stations.length) return false;
  const p = S.player;
  let best = null;
  for (const st of stations) {
    let d;
    if (st.kind === "dummies" && st.points?.length) {
      d = Math.min(...st.points.map((pt) => Math.hypot(pt.x - p.pos.x, pt.z - p.pos.z)));
    } else {
      d = Math.hypot(st.x - p.pos.x, st.z - p.pos.z);
    }
    if (d > (st.radius || 2.6)) continue;
    if (Math.abs(p.pos.y - (st.y || 0)) > 2.0) continue;
    if (!best || d < best.d) best = { st, d };
  }
  if (!best) return false;
  const st = best.st;
  if (st.kind === "dummies") {
    const plan = dummyTrainingPlan(arenaState(), S.locationId, S.gameMin, p.energy, arenaFortuneBonus());
    const count = st.points?.length || 1;
    const running = !!(S.dummyTraining?.active && S.dummyTraining.hubId === S.locationId);
    const opts = [
      { label: running
          ? `🥋 목인항 수련 진행 중 — ${S.dummyTraining.hits}/${S.dummyTraining.needed}타 · 메뉴를 닫고 공격으로 목인을 직접 쳐라`
          : plan.ok
            ? `🥋 목인항 실제 수련 시작 — 목인 ${DUMMY_TRAINING_HITS}타 · 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 숙련 +${plan.xp}${plan.bonusXp ? ` (무운의 기원 +${plan.bonusXp})` : ""} (오늘 ${plan.count}/${plan.cap}회)`
            : `🥋 목인항 수련 — ${plan.reason}`,
        fn: () => doDummyTraining(st) },
      { label: "💬 목인에 대해", fn: () => showInfoCard(showMenu, `💬 ${st.title || "목인항"}`,
          `${st.title || "목인항"}의 나무 목인 ${count}기다. 수련을 시작하면 공격으로 목인을 ${DUMMY_TRAINING_HITS}번 직접 쳐야 숙련이 오른다. 메뉴만으로는 수련이 끝나지 않는다. (완료 시 내공 12·15분, 하루 6회까지 — 뒤로 갈수록 숙련 이득이 줄어든다)`) },
    ];
    showMenu(`🥋 ${st.title || "목인항"} — 나무 목인 ${count}기 앞`, opts);
    return true;
  }
  if (st.kind === "board") { showBoardMenu(showMenu, st); return true; }
  return false;
}

// ---------- 친선 비무 (연무대 심판) ----------
export function startArenaSpar(n) {
  if (S.duel) { toast("이미 비무 중이다"); return false; }
  if (!n || n.dead || n.downed) return false;
  const cfg = ARENA_SPAR_REWARD.opponent;
  n.combatSpeed = cfg.speed; n.dmg = cfg.dmg;
  n.hostileT = 0; n.fleeT = 0; n.provokedByPlayer = false;
  n.hp = n.maxHp;
  S.duel = { opponent: n, kind: "arena_spar", hubId: S.locationId };
  setArmed(true, true);
  toast(`⚔ ${n.name}: “죽이지 않는 점검 대련이오. 실력을 보여 주시오!” (상대 체력을 모두 깎으면 승리·평판·은화)`, 4200);
  return true;
}

/** actions.endDuel(won)에서 S.duel.kind === "arena_spar"일 때 불린다. */
export function resolveArenaSpar(won) {
  const duel = S.duel;
  if (!duel || duel.kind !== "arena_spar") return false;
  const n = duel.opponent, p = S.player, hubId = duel.hubId || S.locationId;
  S.duel = null;
  n.hp = n.maxHp; n.hostileT = 0; n.fleeT = 0; n.provokedByPlayer = false;
  const state = arenaState();
  const recBefore = sparRecord(state, hubId);
  const bonusXp = arenaFortuneBonus();
  const res = sparReward(won, recBefore, S.gameMin, bonusXp);
  S.arena = recordSpar(state, hubId, won, S.gameMin);
  p.gold += res.gold;
  if (res.standing) p.standing = clampStanding(p.standing + res.standing);
  if (res.credit) p.credit = Math.min(100, p.credit + res.credit);
  // 무공 통찰 (지정 무공 숙련)
  let insight = 0, artName = "";
  const artId = focusArtId();
  if (artId && martialArtById(artId)) {
    const r = applyMartialGain(artId, res.xp, "combat", "arena_spar");
    if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
  }
  const rec = sparRecord(S.arena, hubId);
  const score = sparScoreText(rec);
  const insightText = insight > 0 ? ` · ${artName} 통찰 +${insight}` : "";
  if (won) {
    toast(res.full
      ? `⚔ 친선 비무 승리! ${n.name}: “훌륭한 솜씨요. 이거 받으시오.” 은화 +${res.gold}냥 · 평판 +${res.standing}${res.credit ? ` · 신용 +${res.credit}` : ""}${insightText}${bonusXp ? ` (무운의 기원 +${bonusXp})` : ""} (${score})`
      : `⚔ 친선 비무 승리! ${n.name}: “또 이겼군요.” 은화 +${res.gold}냥 · 평판 +${res.standing}${insightText} (${score}) — 같은 날 첫 승이 더 후하다`, 4600);
  } else {
    toast(`⚔ 친선 비무 패배… ${n.name}: “아직 멀었소. 한 수 배웠겠지.” ${insightText ? insightText.slice(3) : "통찰 +0"} (${score})`, 4600);
  }
  checkTitleChange();
  return true;
}

// ---------- NPC 선제 친선 비무 도전 (둘 다 같은 비무대 안일 때만) ----------
// 사용자 확정 [#1605]·[#1629]: "비무대 안에 있는 NPC 가 가끔 비무를 걸게 — 둘 다 비무대 안에 있을 때."
// 절대 몰래 먼저 때리지 않는다: 승낙/사양 메뉴를 띄우고, 승낙해야 비살상 대련이 시작된다.
/** 현재 거점의 비무대 목록 (hub-layout.js가 레이아웃에서 채운 S.arenaZones). */
function arenaZonesHere() {
  return Array.isArray(S.arenaZones) ? S.arenaZones : [];
}

/** NPC가 먼저 건네는 친선 비무 — 승낙하면 비살상 대련(arena_challenge)이 시작된다. */
export function startArenaChallenge(n, zone = null) {
  if (S.duel) { toast("이미 비무 중이다"); return false; }
  if (!n || n.dead || n.downed) return false;
  // 메뉴를 여는 사이 자리를 벗어났으면 거절 — 비무대 규칙은 그대로다.
  const gate = arenaDuelGate(S.player.pos, n.pos, arenaZonesHere());
  if (!gate.ok) { toast(gate.message, 4600); return false; }
  n.hostileT = 0; n.fleeT = 0; n.provokedByPlayer = false; n.surrendered = false;
  n.hp = n.maxHp;
  // 친선 점검 대련답게 상대의 실전 수치를 잠시 낮춰 두고, 끝나면 원래대로 돌려놓는다.
  n._challengeStats = { combatSpeed: n.combatSpeed, dmg: n.dmg };
  n.combatSpeed = 4.0; n.dmg = 5;
  S.duel = { opponent: n, kind: "arena_challenge", hubId: S.locationId };
  S.player.meditating = false;
  setArmed(true, true);
  toast(`⚔ ${n.name}: “좋소! 점을 찍지 않는 비무다 — 검을 높이 들고 시작하시오!” (${zone?.name || gate.zone.name})`, 4400);
  return true;
}

/** actions.endDuel(won)에서 S.duel.kind === "arena_challenge"일 때 불린다. */
export function resolveArenaChallenge(won) {
  const duel = S.duel;
  if (!duel || duel.kind !== "arena_challenge") return false;
  const n = duel.opponent, p = S.player;
  S.duel = null;
  n.hp = n.maxHp; n.hostileT = 0; n.fleeT = 0; n.provokedByPlayer = false;
  if (n._challengeStats) {
    n.combatSpeed = n._challengeStats.combatSpeed; n.dmg = n._challengeStats.dmg;
    delete n._challengeStats;
  }
  const reward = arenaChallengeReward(won);
  p.gold += reward.gold;
  if (reward.standing) p.standing = clampStanding(p.standing + reward.standing);
  let insight = 0, artName = "";
  const artId = focusArtId();
  if (artId && martialArtById(artId)) {
    const r = applyMartialGain(artId, reward.xp + arenaFortuneBonus(), "combat", "arena_challenge");
    if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
  }
  const insightText = insight > 0 ? ` · ${artName} 통찰 +${insight}` : "";
  toast(won
    ? `⚔ 친선 비무 승리! ${n.name}: “좋은 한 수였소. 이건 작은 정이오.” 은화 +${reward.gold}냥 · 평판 +${reward.standing}${insightText}`
    : `⚔ 친선 비무 패배… ${n.name}: “한 수 배웠겠지. 다음엔 더 나아질 것이오.”${insightText || " · 통찰 +0"}`, 4600);
  checkTitleChange();
  return true;
}

/**
 * sim.step()에서 매 틱 불린다 (S.tick % 120 — 약 2초마다 검사).
 * 플레이어와 NPC 둘 다 같은 비무대 안이고 여건이 맞으면, 결정적 확률로 NPC가 친선 비무를 청한다.
 * 반드시 승낙/사양 메뉴로 묻고, 메뉴 밖에서는 아무 일도 일어나지 않는다.
 */
export function updateArenaChallenge(showMenu) {
  if (S.wilderness || S.duel || !S.started) return null;
  if (!Array.isArray(S.arenaZones) || !S.arenaZones.length) return null;
  if (S.tick % 120 !== 0) return null;
  const p = S.player;
  const elig = arenaChallengeEligible({
    arena: arenaState(), hubId: S.locationId, gameMin: S.gameMin,
    player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, hp: p.hp, maxHp: effMaxHp(), downed: p.downed },
    npcs: S.npcs || [], zones: S.arenaZones, duelActive: !!S.duel,
    extraCalm: !(S.banditEvent && S.banditEvent.state === "active") &&
      !(S.sectAlert && S.sectAlert.stage > 0),
  });
  if (!elig.ok) return null;
  const n = elig.npc, zone = elig.zone;
  if (arenaChallengeRoll(S.locationId, n.id, S.gameMin, S.tick) >= ARENA_CHALLENGE.chance) return null;
  // 오늘 몫은 여기서 미리 기록 — 승낙하든 사양하든 같은 날 같은 거점에서 또 묻지 않는다.
  S.arena = recordArenaChallenge(arenaState(), S.locationId, S.gameMin);
  showMenu(`⚔ ${arenaChallengeIntro(n.name, zone.name)}`, [
    { label: `⚔ 승낙한다 — ${n.name}의 친선 비무 (죽이지 않는 점검 대련)`,
      fn: () => startArenaChallenge(n, zone) },
    { label: "🙏 사양한다 — 오늘은 이만", fn: () => toast(
        `${n.name}: “그러시오. 마음이 바뀌면 ${zone.name}에서 다시 만나지요.”`, 3600) },
  ]);
  return n;
}

/** NPC 메뉴에 붙는 연무대 항목 (심판: 친선 비무 / 소문꾼: 소문 듣기). */
export function arenaNpcMenuOptions(n, showMenu) {
  if (S.wilderness || !n || n.dead || n.downed) return [];
  const opts = [];
  if (n.arenaRole === "spar_master") {
    const rec = sparRecord(arenaState(), S.locationId);
    opts.push({
      label: `⚔ 친선 비무 신청 — 연무대 일합 (${sparScoreText(rec)} · 승리 시 은화·평판·무공 통찰)`,
      fn: () => startArenaSpar(n),
    });
  }
  if (n.arenaRole === "rumor") {
    const tier = rumorTier(arenaState(), S.locationId);
    opts.push({
      label: `🗞 소문·기연 단서 듣기 (${tier >= 2 ? "강호 소문" : tier >= 1 ? "거점 비밀" : "연무대 소문"})`,
      fn: () => hearRumor(n),
    });
  }
  return opts;
}

export function hearRumor(n) {
  const tier = rumorTier(arenaState(), S.locationId);
  const line = rumorLine(S.locationId, n.id, tier);
  toast(`🗞 ${n.name}: “${line}”`, 6400);
  return line;
}

/** systems.npcLine()에서 심판 인사말을 전적에 따라 바꿀 때 쓴다. */
export function arenaNpcLine(n) {
  if (!n || n.arenaRole !== "spar_master") return null;
  return sparMasterGreeting(S.arena || null, S.locationId);
}
