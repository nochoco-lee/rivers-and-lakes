// systems.js — 평판·소문·은원·증거 조사
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { CRIME_GRUDGE, CRIME_HEAT, CRIME_HONOR, CRIME_NAME, CRIME_SEVERITY, CRIME_STANDING, DISGUISE_FACTOR, GAME_MIN_PER_DAY, IDENTIFY_BASE, RUMOR_RANGE, RUMOR_RANGE_BEGGAR, WITNESS_RANGE, clampStanding, evidenceDays, inAlley, investigationDays, isVillain, titleFor, zoneKindAt, zoneRule } from "./rules.js";
import { M, S, checkTitleChange } from "./state.js";
import { label } from "./scene.js";
import { toast } from "./ui.js";
import { onCrimeWitnessed } from "./hostility.js";
import { applyNpcDecision, currentPlayerPower, decideBehavior, decideForNpc, personalityFor } from "./behavior.js";
import { npcScheduleDialogue } from "./schedule.js";
import { sectDefs } from "./data.js";
import { currentWeatherEffects } from "./weather.js";
import { crimeCreditLoss, crimeStandingLoss, recordIdentifiedCrime, recordWitnessedCrime } from "./crime.js";
import { tagOccluder, tagOccluderMesh } from "./occluder.js";
import { sparMasterGreeting } from "./arena-rules.js";

// ---------- 악행/평판/소문 (코어 미러) ----------
export function npcLine(n) {
  // 시골 민가 거주자(roadside-inn.js): 인사말은 성향별 첫 대사 그 자체다.
  // 평판 인사·일과 대사(npcScheduleDialogue)에 묻히지 않게 맨 앞에서 돌려준다.
  // 성향은 이름표가 아니라 이 첫 대사로만 드러난다.
  if (n.cottageSiteId) return n.line;
  const t = titleFor(S.player.standing);
  // 연무대 심판 인사는 비무 전적에 따라 바뀐다 (arena-rules.js).
  if (!S.wilderness && n.arenaRole === "spar_master" &&
      !(S.sectAlert && S.sectAlert.stage >= 2) && !n.memories.length)
    return sparMasterGreeting(S.arena || null, S.locationId);
  // 문파 대우: 내 문파 본거지에서는 지위 따라 부르는 말이 갈린다 (sects.js)
  const aff = S.affiliation;
  const homeSect = !S.wilderness && aff && aff.sectId
    ? sectDefs().find((x) => x.id === aff.sectId && (x.homeHubId === S.locationId || (x.branchHubIds || []).includes(S.locationId))) : null;
  if (homeSect && (n.role === "martial" || n.role === "sapa" || n.role === "beggar") &&
      !(S.sectAlert && S.sectAlert.stage >= 2) && !n.memories.length) {
    const rank = aff.contribution >= 200 ? 3 : aff.contribution >= 90 ? 2
      : aff.contribution >= 30 ? 1 : 0;
    const names = { jeongpa: ["외문제자", "정식제자", "핵심제자", "장로후보"],
      sapa: ["졸개", "정예", "간부", "부두목"],
      magyo: ["교도", "정예교도", "호법후보", "장로후보"] }[homeSect.faction];
    return rank >= 2
      ? `${names[rank]}님 오셨습니까. ${n.line}`
      : rank >= 1 ? `오, ${names[rank]}. ${n.line}`
      : `${names[rank]}, 수련은 게을리하지 마시오. ${n.line}`;
  }
  // 문파원/외인 대사 분기 (우선순위 23번): 사문 안쪽 사람은 소속·허락에
  // 따라 말이 갈린다. 경계·소문 대사가 우선이라 그때는 아래로 떨어진다.
  const hubSect = !S.wilderness
    ? sectDefs().find((x) => x.homeHubId === S.locationId ||
        (x.branchHubIds || []).includes(S.locationId)) : null;
  const innerNpc = n.zone === "outer" || n.zone === "core" ||
    /지객|연무장|수제자|장서각|계율|장로|내문지기|산문지기|반당지기|약방 제자|대장간 제자/.test(`${n.name || ""} ${n.roleTitle || ""}`);
  if (hubSect && innerNpc && !(aff && aff.sectId === hubSect.id) &&
      !(S.sectAlert && S.sectAlert.stage >= 2) && !n.memories.length) {
    const blood = (S.faction === "jeongpa" && hubSect.faction === "magyo") ||
      (S.faction === "magyo" && hubSect.faction === "jeongpa") ||
      (hubSect.faction === "blood" && S.faction !== "nangin");
    if (blood && !S.player.disguised)
      return "원수 진영의 자가 감히 산문을 넘다니! 물러나시오!";
    const permit = (S.sectVisits || {})[S.locationId];
    const hasPermit = !!permit && S.gameMin < permit.expiresAtGameMin;
    if (hasPermit && S.faction === hubSect.faction)
      return `같은 진영의 손님이시군요. 객전과 연무장까지 드시오. 숙소와 장서각은 본문 제자만 드나듭니다. ${n.line}`;
    if (hasPermit)
      return `허락받은 손님이시군요. 객전 밖으로는 나가지 마시오. ${n.line}`;
    return `외인이 산문 안쪽 일을 청하려면 먼저 산문지기에게 허락을 받으시오. ${n.line}`;
  }
  // 금기 흔적이 선명한 몸은 무인이 알아본다 (소문 기억보다 먼저 닿는 눈총)
  if (n.role === "martial" || n.role === "hero") {
    const traced = Object.values(S.martial?.learned || {})
      .filter((e) => (e.tabooTrace || 0) >= 50)
      .sort((a, b) => (b.tabooTrace || 0) - (a.tabooTrace || 0))[0];
    if (traced && !(S.sectAlert && S.sectAlert.stage >= 2)) {
      const aura = { demon: "마기", poison: "독기", blood: "혈기" }[traced.tabooKind] || "금기의 기운";
      return `…몸에서 ${aura}가 새어 나오오. 금기 무공의 흔적은 숨길 수 없소.`;
    }
  }
  if (n.role === "hero") {
    if (S.hero.state === "warn" || S.hero.state === "fight") return "멈추시오! 협객의 검은 악을 용서치 않소!";
    if (n.memories.length) return `소문은 들었소, ${t}. 몸가짐을 조심하시오.`;
    return S.faction === "jeongpa" ? `반갑소, ${t}. 순찰 중이오.` : "강호의 평온은 협으로 지킨다.";
  }
  if (n.role === "martial") {
    if (S.sectAlert && S.sectAlert.stage >= 3) return "살인자! 본문의 검을 받아라!";
    if (S.sectAlert && S.sectAlert.stage === 2) return "물러나시오. 더 들어오면 검을 뽑겠소.";
    if (S.sectAlert && S.sectAlert.stage === 1) return "…어디서 온 누구시오? 지켜보고 있소.";
    if (n.memories.length) return `소문은 들었소, ${t}. 이곳에서는 몸가짐을 조심하시오.`;
    const schedLine = npcScheduleDialogue(n);
    if (schedLine) return schedLine;
    if (S.player.standing >= 45) return `오, ${t}이(가) 오셨군요. ${n.line}`;
    return n.line;
  }
  if (n.role === "sapa") {
    if (n.memories.length) return "소문 들었소. 우리 구역에선 조용히 하시오.";
    const schedLine = npcScheduleDialogue(n);
    if (schedLine) return schedLine;
    if (S.player.credit >= 35) return `신용 있는 분이로군, ${t}. 뒷거래는 언제든 환영이오.`;
    return n.line;
  }
  if (n.role === "beggar") {
    if (n.memories.length) return `헤헤, ${t}의 소문은 개방이 다 퍼뜨렸지요… 아니, 들었지요.`;
    return npcScheduleDialogue(n) || n.line;
  }
  if (n.id === "innkeeper" && S.debt > 0)
    return `이보시오, ${t}! 부순 값 ${S.debt}냥은 물어내야 할 것 아니오? (상호작용: 배상)`;
  if (n.memories.length)
    return S.player.standing <= -15 ? `히익… ${t}이(가) 오셨다… 살려주시오!` : `소문 들었소, ${t}. 조심 좀 하시오.`;
  const schedLine = npcScheduleDialogue(n);
  if (schedLine) return schedLine;
  if (S.player.standing >= 45) return `오, ${t}이(가) 오셨군요! 영광입니다.`;
  return n.line;
}

// ---------- 은원 장부 ----------
export function addLedger(subject, target, kind, amount, reason) {
  const ex = S.ledger.find((e) => e.subject === subject && e.target === target && e.kind === kind && !e.settled);
  if (ex) { ex.amount += amount; ex.reason = reason; }
  else S.ledger.push({ subject, target, kind, amount, reason, settled: false });
  const nameOf = (id) => id === "player" ? "나" : (S.npcs.find((n) => n.id === id)?.name || id);
  toast(kind === "gratitude"
    ? `📜 은원 장부: ${nameOf(subject)}이(가) ${nameOf(target)}에게 은혜를 졌다 (${reason})`
    : `📜 은원 장부: ${nameOf(subject)}의 원한이 기록됐다 (${reason})`, 3000);
  // 원한 25 이상이면 형제가 복수하러 온다. 도래는 게임 시간 며칠 뒤, 하루 전 예고 소문.
  if (kind === "grudge" && target === "player") {
    const e = S.ledger.find((x) => x.subject === subject && x.kind === "grudge" && !x.settled);
    if (e && e.amount >= 25 && !S.revenge && subject !== "brother") {
      // 복수 준비 여부도 성격·전력으로 정한다. 원한이 커도 상대가 너무 강하고
      // 겁이 많으면 삼키거나(무시) 돈으로 무마하려 한다(협상).
      const decision = decideBehavior({
        context: "revenge_due", selfPower: 12, threatPower: currentPlayerPower(),
        grudge: e.amount, escapeChance: 0.8, distance: 20,
        playerStanding: S.player.standing, negotiationValue: Math.min(1, S.player.gold / 80),
      }, personalityFor(subject, "revenge"));
      if (decision.action === "ignore" || decision.action === "negotiate") return;
      const due = S.gameMin + (2 + Math.random() * 3) * GAME_MIN_PER_DAY; // 2~5일 뒤
      S.revenge = { forId: subject, state: "coming", dueGameMin: due,
        warnGameMin: due - GAME_MIN_PER_DAY, warned: false };
      toast("…원한은 반드시 돌아온다. 며칠 뒤 복수자가 찾아올지도 모른다", 3400);
    }
  }
}

// ---------- 증거·조사 ----------
export function makeTraceMarker(trace) {
  const marker = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14),
    new THREE.MeshBasicMaterial({ color: 0x4a3420, transparent: true, opacity: 0.75 }));
  marker.rotation.x = -Math.PI / 2;
  tagOccluderMesh(marker, "never");
  marker.position.set(trace.x, (trace.y || 0) + 0.06, trace.z); M.chunkGroup.add(marker);
  const lb = label("흔적", "#d8b98a"); lb.position.set(trace.x, (trace.y || 0) + 0.9, trace.z);
  lb.scale.set(1.0, 0.25, 1); tagOccluder(lb, "never"); M.chunkGroup.add(lb);
  trace.marker = marker; trace.lb = lb;
}
export function leaveTrace(crime, x, z, martial) {
  const clarity = martial ? 0.8 : crime === "KILLING" ? 0.6 : 0.35;
  const trace = { crime, x, z, y: S.player.pos.y, marker: null, lb: null, clarity,
    locationId: S.locationId,
    disguised: S.player.disguised,
    createdGameMin: S.gameMin,
    resolveGameMin: S.gameMin + investigationDays(crime) * GAME_MIN_PER_DAY,
    expireGameMin: S.gameMin + evidenceDays(crime, clarity) * GAME_MIN_PER_DAY,
    resolved: false };
  makeTraceMarker(trace);
  S.traces.push(trace);
  return trace;
}
export function identifyProbability(trace) { // 코어 identifyProbability 미러
  let prob = IDENTIFY_BASE[trace.crime] + Math.max(0, trace.clarity - 0.35) * 0.5;
  if (trace.disguised) prob *= 0.5;
  if (S.faction === "jeongpa") prob *= trace.clarity >= 0.85 ? 0.8 : 0.25;
  return Math.min(0.95, Math.max(0.02, prob));
}
export function investigationStage(tr) { // 코어 미러: 수소문 중 → 용의자 좁혀짐 → 결론
  if (tr.resolved || S.gameMin >= tr.resolveGameMin) return "결론";
  const total = tr.resolveGameMin - tr.createdGameMin;
  return total > 0 && (S.gameMin - tr.createdGameMin) / total >= 0.4 ? "용의자 좁혀짐" : "수소문 중";
}
export function updateTraces() {
  const p = S.player;
  for (const tr of S.traces) {
    if (tr.resolved) continue;
    // 흔적이 조사 결론보다 먼저 사라지면 완전범죄. 사라지기 전엔 마커가 옅어진다.
    const lifeLeft = (tr.expireGameMin - S.gameMin) / GAME_MIN_PER_DAY;
    if (tr.marker) tr.marker.material.opacity = Math.max(0.15, Math.min(0.75, lifeLeft * 0.3));
    if (S.gameMin > tr.expireGameMin && S.gameMin < tr.resolveGameMin) {
      tr.resolved = true; if (tr.marker) M.chunkGroup.remove(tr.marker); if (tr.lb) M.chunkGroup.remove(tr.lb);
      continue;
    }
    if (S.gameMin < tr.resolveGameMin) continue;
    tr.resolved = true; if (tr.marker) M.chunkGroup.remove(tr.marker); if (tr.lb) M.chunkGroup.remove(tr.lb);
    if (Math.random() < identifyProbability(tr)) {
      const loss = Math.round(crimeStandingLoss(tr.crime, S.faction) * 0.8);
      p.standing = clampStanding(p.standing - loss);
      p.accusationCount++;
      S.accusation = { crime: tr.crime, loss };
      const ev = `evt_identified_${++S.eventSeq}`;
      for (const n of S.npcs)
        if ((n.role === "beggar" || n.id === "innkeeper") && !n.dead) n.memories.push(ev);
      recordIdentifiedCrime(tr.crime); // 지목된 순간 현상금도 붙는다
      toast(`⚠ 조사 끝에 ${CRIME_NAME[tr.crime]}의 범인으로 지목됐다! 평판 -${loss}. 객잔 주인이나 협객에게 소명할 수 있다`, 4200);
      checkTitleChange();
    }
  }
  S.traces = S.traces.filter((t) => !t.resolved);
}
export function vindicate() { // 소명: 반복 지목일수록 회복량 감소 (코어 미러)
  const p = S.player;
  if (!S.accusation) return false;
  const rate = Math.max(0.2, 0.8 - 0.2 * Math.max(0, p.accusationCount - 1));
  const rec = Math.round(S.accusation.loss * rate);
  p.standing = clampStanding(p.standing + rec);
  toast(`📜 소명이 받아들여졌다. 평판 +${rec} 회복${p.accusationCount > 1 ? " (반복 지목이라 회복이 줄었다… 아니 땐 굴뚝에 연기 나랴)" : ""}`, 3800);
  S.accusation = null;
  checkTitleChange();
  return true;
}

export function commitCrime(crime, opts = {}) {
  const p = S.player;
  if ((crime === "ASSAULT" || crime === "KILLING" || crime === "THEFT") &&
      opts.victim && isVillain(opts.victim)) return false; // 토벌/정당방위·악당 전리품
  // 공식 대결(비무·서열전) 상대 타격은 범죄가 아니다: 흔적·목격·원한·현상금 없음
  if (opts.victim && S.duel && S.duel.opponent === opts.victim) return false;
  const trace = leaveTrace(crime, p.pos.x, p.pos.z, opts.martial);
  if (opts.victim) addLedger(opts.victim.id, "player", "grudge",
    CRIME_GRUDGE[crime], CRIME_NAME[crime]);
  // 안개·폭우에서는 목격 범위도 좁아진다 (docs/weather.md)
  const range = WITNESS_RANGE * (p.disguised ? DISGUISE_FACTOR : 1) *
    currentWeatherEffects().witnessFactor;
  const witnesses = S.npcs.filter((n) => n.active && !n.dead && !n.downed &&
    n.pos.distanceTo(p.pos) <= range && n.role !== "bandit" && n !== opts.victim);
  if (witnesses.length === 0) {
    toast("아무도 보지 못했다… 하지만 흔적이 남았다. 조사가 시작될지도 모른다", 3000);
    return false;
  }
  trace.resolved = true; if (trace.marker) M.chunkGroup.remove(trace.marker); if (trace.lb) M.chunkGroup.remove(trace.lb);
  const eventId = `evt_${++S.eventSeq}`;
  for (const n of witnesses) {
    n.memories.push(eventId);
    n.disposition = Math.max(-100, n.disposition - CRIME_HONOR[crime]);
  }
  const zKind = zoneKindAt(p.pos.x, p.pos.z);
  const zRule = zoneRule(zKind);
  p.heat += Math.round(CRIME_HEAT[crime] * zRule.heatMultiplier);
  // 진영별 대가 (crime.js): 정파 평판 가중, 사파 신용, 마교 완화
  const standingLoss = crimeStandingLoss(crime, S.faction);
  p.standing = clampStanding(p.standing - standingLoss);
  p.credit = Math.max(0, p.credit - crimeCreditLoss(crime, S.faction));
  recordWitnessedCrime(crime); // 목격된 범죄는 현상금 장부에 쌓인다
  if (crime === "TABLE_BROKEN") S.debt += 20;
  if (crime === "THEFT") S.debt += 50;
  const names = witnesses.map((n) => n.name).join(", ");
  toast(`⚠ ${CRIME_NAME[crime]} 목격! ${names}이(가) 봤다 — 평판 -${standingLoss}, 소문이 퍼지기 시작한다`, 3200);
  checkTitleChange();
  const heroSaw = S.locationId === "inn_village" && witnesses.includes(M.hero) && S.hero.state === "patrol";
  if (heroSaw) {
    // 협객 개입: 경미하면 경고, 살인 등 심각하면 바로 검을 뽑는다. 전력·성격 반영.
    const severity = CRIME_SEVERITY[crime];
    const decision = decideForNpc(M.hero, "witnessed_crime", {
      crimeSeverity: severity, duty: 0.75, witnessed: true,
      terrainAdvantage: zKind === "orthodox" ? 0.3 : zKind === "alley" ? -0.3 : 0,
    });
    if (decision.action === "attack" || decision.action === "call_help") {
      S.hero.state = "fight";
      toast("⚔ 정파 협객: “멈추시오! 협객의 검은 악을 용서치 않소!”", 3200);
    } else if (decision.action === "warn" || decision.action === "watch") {
      S.hero.state = "warn"; S.hero.timer = 2.5; S.hero.warnCount = 0;
      toast("⚔ 정파 협객: “멈추시오! 지금 뭘 하는 게요!”", 3000);
    }
  }
  // 문파/세력 반응: 본거지에서 목격된 폭행·살인은 세력 전체를 적으로 만든다
  onCrimeWitnessed(crime, opts.victim);
  // 도시 구역 반응: 관아 거리(orthodox)는 순찰 관졸·무림맹 사람이 확실히 개입하고,
  // 시전 거리(border)는 확률적으로, 홍등가(alley)에서는 개입이 약한 대신 왈패가
  // 자기 구역 소란에 반응한다. 개입자는 hostileT 추격 AI(sim.js)를 쓴다.
  if (S.locationId !== "inn_village") {
    // 구역 개입도 확률 주사위가 아니라 각자 상황 판단으로: 관아 거리에서는
    // 의무·지형 우위가 커서 개입이 확실해지고, 홍등가에서는 왈패가 자기 구역을
    // 지키려 하며, 경미한 소란은 경고로 끝날 수 있다.
    const severity = CRIME_SEVERITY[crime];
    const enforcers = witnesses.filter((n) =>
      n.job === "patrol" || n.job === "officer" || n.job === "ally_master");
    const sapaWatch = witnesses.filter((n) => n.role === "sapa" && n.job === "sapa");
    let acted = null;
    for (const n of enforcers.slice(0, 3)) {
      const decision = decideForNpc(n, "witnessed_crime", {
        crimeSeverity: severity, witnessed: true,
        homeGround: zKind === "orthodox",
        terrainAdvantage: zKind === "orthodox" ? 0.35 : zKind === "alley" ? -0.35 : 0,
      });
      applyNpcDecision(n, decision, { hostileSeconds: 14 });
      if (decision.action === "call_help")
        for (const a of enforcers) if (a !== n) a.hostileT = Math.max(a.hostileT || 0, 14);
      if (["attack", "warn", "call_help"].includes(decision.action)) acted = decision.action;
    }
    if (acted === "attack" || acted === "call_help")
      toast(zKind === "orthodox"
        ? "⚔ 순찰 관졸: “관아 거리에서 소란이라니! 잡아라!”"
        : "⚔ 순찰 관졸: “멈추시오! 시전에서 뭘 하는 게요!”", 3000);
    else if (acted === "warn")
      toast("⚠ 순찰 관졸: “멈추시오! 더 소란 피우면 잡아가겠소!”", 3000);
    if (!acted && zKind === "alley") {
      for (const n of sapaWatch.slice(0, 2)) {
        const decision = decideForNpc(n, "witnessed_crime", {
          crimeSeverity: severity, witnessed: true, homeGround: true,
          duty: 0.55, terrainAdvantage: 0.3,
        });
        applyNpcDecision(n, decision, { hostileSeconds: 12 });
        if (["attack", "warn", "call_help"].includes(decision.action)) acted = decision.action;
      }
      if (acted)
        toast(acted === "warn"
          ? "⚠ 사파 왈패: “우리 구역에서 소란 피우지 마시오!”"
          : "⚔ 사파 왈패: “우리 구역에서 소란이라니, 맛 좀 봐라!”", 3000);
    }
  }
  return true;
}

// 소문 전파: 근접한 NPC끼리 전달. 개방 거지가 끼면 멀리·빠르게 (코어 spreadRumor 미러)
export function spreadRumors() {
  // 궂은 날에는 사람들이 처마 밑에 모여도 길거리 소문은 느리게 번진다
  const wx = currentWeatherEffects();
  for (const from of S.npcs) {
    if (!from.memories.length || !from.active || from.dead) continue;
    for (const to of S.npcs) {
      if (to === from || !to.active || to.dead) continue;
      const beggarInvolved = from.role === "beggar" || to.role === "beggar";
      const range = (beggarInvolved ? RUMOR_RANGE_BEGGAR : RUMOR_RANGE) * wx.rumorRangeFactor;
      if (from.pos.distanceTo(to.pos) > range) continue;
      for (const ev of from.memories) {
        if (to.memories.includes(ev)) continue;
        // 시전 거리에서는 소문이 양쪽으로 빠르게 번진다 (zoneRule.rumorSpread)
        const spreadP = (beggarInvolved ? 1 : 0.5) *
          zoneRule(zoneKindAt(from.pos.x, from.pos.z)).rumorSpread * wx.rumorProbFactor;
        if (Math.random() < Math.min(1, spreadP)) {
          to.memories.push(ev);
          to.disposition = Math.max(-100, to.disposition - 3);
          if (to.role === "beggar")
            toast("🗞 개방 거지가 소문을 접수했다. 이제 빠르게 퍼진다", 2600);
          else if (to.role === "hero" && S.locationId === "inn_village" && S.hero.state === "patrol" &&
                   M.hero.pos.distanceTo(S.player.pos) < 14) {
            const decision = decideForNpc(M.hero, "witnessed_crime", {
              crimeSeverity: 0.45, duty: 0.75, witnessed: true,
            });
            if (decision.action === "attack" || decision.action === "call_help") {
              S.hero.state = "fight";
              toast("⚔ 정파 협객: “소문을 들었소. 검으로 해명하시오!”", 3200);
            } else if (decision.action === "warn" || decision.action === "watch") {
              S.hero.state = "warn"; S.hero.timer = 2.5; S.hero.warnCount = 0;
              toast("⚔ 정파 협객: “소문을 들었소. 해명해 보시오!”", 3000);
            }
          }
        }
      }
    }
  }
}

