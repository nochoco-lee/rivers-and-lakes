// road-rumors.js — 길가 객잔 길묻기 + 실제 상태 기반 길 소문 (순수 로직)
// 설계: docs/roadside-inn.md "길묻기와 유용한 소문" (2027-01-01 사용자 지시)
//
// 원칙: 소문은 지어내지 않는다. 길 위 사건(문파 순찰·녹림·표행·기연),
// 거점에 실제로 배치된 현상수배범, 토벌 소집·복수 예고 같은 실제 게임
// 상태에서만 만든다. 오래된 소식은 "며칠 전"으로 표시하고, 너무 낡은
// 이동 세력 소식은 버린다. 같은 소문이라도 플레이어 처지(진영·평판)에
// 따라 피해야 할 정보인지 안심 정보인지 문구에 드러난다.

export const RUMOR_REACH_METERS = 1200; // 객잔 귀에 닿는 길 소식 범위
export const RUMOR_MAX_AGE_MIN = 3 * 1440; // 이동 세력 소식 유효 기간 (3일)
export const WANTED_RUMOR_REACH_METERS = 1600; // 수배 게시문은 더 멀리 퍼진다

const BEARINGS = ["북쪽", "북동쪽", "동쪽", "남동쪽",
  "남쪽", "남서쪽", "서쪽", "북서쪽"];

/** 8방위 이름. directions.js bearingName과 같은 규칙 (순수 모듈이라 복제). */
export function bearingName8(dx, dz) {
  const ang = Math.atan2(dx, -dz);
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return BEARINGS[idx];
}

// 기본 거리 표현: 월드 1m ≈ 실제 0.1012km = 약 0.2리 (distance.js와 같은 환산).
// 게임 연결 쪽에서는 formatLi 기반 함수를 넘겨 실제 위경도 거리로 말한다.
const defaultFormatDist = (meters) => {
  const li = meters * 0.2024;
  if (li < 10) return "지척";
  const rounded = li < 100 ? Math.round(li / 5) * 5 : Math.round(li / 10) * 10;
  return `약 ${rounded}리`;
};

/**
 * 가까운 거점 목록 (가까운 순). hubs: [{id, name, worldX, worldZ}].
 * 반환 항목에 방향·거리(m)를 붙인다. 길묻기 답변의 정확성 근거다.
 */
export function nearestHubDirections(from, hubs, count = 4) {
  return hubs
    .map((h) => {
      const dx = h.worldX - from.x, dz = h.worldZ - from.z;
      return { id: h.id, name: h.name, dx, dz,
        distMeters: Math.hypot(dx, dz), bearing: bearingName8(dx, dz) };
    })
    .sort((a, b) => a.distMeters - b.distMeters)
    .slice(0, count);
}

/**
 * 길묻기 답변 문구. style별로 아는 범위가 다르되 방향·거리는 정확하다.
 * - owner(주인): 가까운 거점 5곳 + 길 상태 한마디
 * - waiter(점소이): 4곳 + 여정 시간
 * - guest(길손): 자기가 지나온 3곳만
 * formatDist(meters, hub) / travelPhrase(meters, hub)는 호출자가 넘긴다.
 */
export function hubDirectionText(dirs, { style = "owner", formatDist,
    travelPhrase = null, roadNote = null } = {}) {
  const fmt = formatDist || ((m) => defaultFormatDist(m));
  const limit = style === "guest" ? 3 : style === "waiter" ? 4 : 5;
  const list = dirs.slice(0, limit);
  if (!list.length) return "이 근처 거점은 잘 모르겠소.";
  const parts = list.map((h, i) => {
    const base = `${h.name}은 ${h.bearing}으로 ${fmt(h.distMeters, h)}`;
    if (style === "waiter" && travelPhrase && i === 0)
      return `${base} (걸어서 ${travelPhrase(h.distMeters, h)})`;
    return base;
  });
  const head = style === "guest"
    ? "내가 지나온 길로는 "
    : style === "waiter" ? "가까운 거점부터 말씀드리면 "
    : "여기서 가까운 거점은 ";
  const tail = roadNote ? ` ${roadNote}` : "";
  return `${head}${parts.join(", ")}이오.${tail}`;
}

/** 소식 나이 표현. 오래될수록 낡았을 수 있음을 드러낸다. */
export function rumorAgePhrase(ageMin) {
  if (!Number.isFinite(ageMin) || ageMin < 360) return "방금 전쯤";
  if (ageMin < 1440) return "오늘";
  if (ageMin < 2880) return "어제";
  return "며칠 전";
}

const isHostilePatrolFor = (player, faction) =>
  (faction === "jeongpa" &&
    (player.faction === "magyo" || player.standing <= -30)) ||
  (faction === "magyo" &&
    (player.faction === "jeongpa" || player.standing >= 30));

/** 플레이어 처지에 따른 소문 맥락 한마디. 없으면 빈 문자열. */
export function rumorContextNote(kind, player, faction = null) {
  if (kind === "patrol") {
    if (isHostilePatrolFor(player, faction))
      return "그쪽 길로 가면 마주칠 테니, 피하거나 각오하시오.";
    if (player.faction === faction && faction)
      return "같은 편 사람들이니 길에서 만나면 든든하겠소.";
    if (faction === "jeongpa")
      return "정파 사람들이 도는 길이라 도적 걱정은 덜하겠소.";
    if (faction === "magyo")
      return "접경 밖에서 마교 사람을 보는 건 드문 일이오. 조심하시오.";
    return "";
  }
  if (kind === "bandits") {
    if (player.faction === "sapa" || player.faction === "magyo")
      return "녹림의 법을 아는 사이면 통행료 흥정이 될지도 모르오.";
    return "그 길로 가려면 통행료를 내거나 돌아가는 게 낫소.";
  }
  if (kind === "wanted") {
    if (player.faction === "jeongpa" || player.standing >= 20)
      return "잡으면 명성과 현상금이 붙을 거요.";
    if (player.faction === "sapa" || player.faction === "magyo")
      return "동류끼리 부딪히면 서로 피곤해지니 알아서 하시오.";
    return "현상금이 걸린 자니 함부로 건드리지 마시오.";
  }
  if (kind === "fortune")
    return "먼저 닿는 사람이 임자라오.";
  return "";
}

/**
 * 실제 상태에서 길 소문 목록을 만든다 (우선순위순).
 * ctx: {
 *   now, from: {x, z}, player: {faction, standing, sectId},
 *   events: [{kind, worldX, worldZ, createdGameMin, state, resolved,
 *             sectName, faction, patrolLabel, destName, originName,
 *             memberCount, hideoutX, hideoutZ, revealed}],
 *   wanted: [{name, hubName, worldX, worldZ}],
 *   pursuitDueGameMin, bountyHunterDueGameMin, revengeDueGameMin,
 *   frontLine (접경 근처일 때만 호출자가 넣는다),
 *   formatDist(meters) -> 문자열
 * }
 * 반환: [{kind, text, distMeters, bearing, ageMin, priority}]
 */
export function buildRoadRumors(ctx) {
  const fmt = ctx.formatDist || defaultFormatDist;
  const player = ctx.player || { faction: "nangin", standing: 0 };
  const out = [];
  const push = (kind, text, distMeters, bearing, ageMin, priority) =>
    out.push({ kind, text, distMeters, bearing, ageMin, priority });

  for (const ev of ctx.events || []) {
    if (!ev || ev.resolved) continue;
    const dx = ev.worldX - ctx.from.x, dz = ev.worldZ - ctx.from.z;
    const dist = Math.hypot(dx, dz);
    const bearing = bearingName8(dx, dz);
    const ageMin = Math.max(0, ctx.now - (ev.createdGameMin ?? ctx.now));
    const age = rumorAgePhrase(ageMin);
    const stale = ageMin >= 2880 ? " 지금은 자리를 옮겼을지도 모르오." : "";
    if (dist > RUMOR_REACH_METERS) continue;

    if (ev.kind === "patrol") {
      if (ageMin > RUMOR_MAX_AGE_MIN) continue;
      const who = ev.patrolLabel || `${ev.sectName || "문파"} 사람들`;
      const dest = ev.destName ? ` ${ev.destName} 쪽으로 가는 길이라더군.` : "";
      const note = rumorContextNote("patrol", player, ev.faction);
      const hostile = isHostilePatrolFor(player, ev.faction);
      push("patrol",
        `${age} ${who}이 ${bearing}으로 ${fmt(dist)} 길에서 순찰 중이라는 소문이오.${dest}` +
        (note ? ` ${note}` : "") + stale,
        dist, bearing, ageMin, (hostile ? 90 : 55) - dist / 40);
    } else if (ev.kind === "bandits") {
      if (ageMin > RUMOR_MAX_AGE_MIN) continue;
      if (!["demand", "fighting", "negotiating", "hideout"].includes(ev.state))
        continue;
      const many = (ev.memberCount || 3) >= 5 ? "무리가 제법 크다오. " : "";
      const note = rumorContextNote("bandits", player);
      push("bandits",
        `${age} ${bearing}으로 ${fmt(dist)} 길목에 녹림 도적이 많다는 소문이오. ${many}${note}${stale}`,
        dist, bearing, ageMin, 80 - dist / 40);
    } else if (ev.kind === "caravan" || ev.kind === "merchant") {
      if (ageMin > RUMOR_MAX_AGE_MIN) continue;
      const what = ev.kind === "caravan"
        ? `${ev.originName || "어느 거점"}에서 ${ev.destName || "다음 거점"}로 가는 표행`
        : `${ev.destName || "다음 거점"} 쪽으로 가는 행상인`;
      push("caravan",
        `${what}이 ${bearing}으로 ${fmt(dist)} 길에 있다는 소문이오. 따라가면 호위 일이나 동승을 청할 수 있소.${stale}`,
        dist, bearing, ageMin, 35 - dist / 60);
    } else if (ev.kind === "fortune_herb" || ev.kind === "fortune_cave" ||
        ev.kind === "fortune_master") {
      // 영물·보물 소문: 실제 기연 스폰이 있을 때만 말한다.
      const what = ev.kind === "fortune_herb" ? "영약초 군락"
        : ev.kind === "fortune_cave" ? "보물이 숨었다는 동굴"
        : "은거 고수";
      push("fortune",
        `${bearing}으로 ${fmt(dist)} 쪽에 ${what}이 있다는 소문이 돌고 있소. ` +
        `${rumorContextNote("fortune", player)}${stale}`,
        dist, bearing, ageMin, 45 - dist / 60);
    } else if (ev.kind === "injured") {
      if (ageMin > 1440) continue;
      push("injured",
        `${bearing}으로 ${fmt(dist)} 길가에 다친 사람이 쓰러져 있다는 소문이오. 도와주면 은혜를 입을 거요.`,
        dist, bearing, ageMin, 40 - dist / 60);
    }
  }

  for (const w of ctx.wanted || []) {
    const dx = w.worldX - ctx.from.x, dz = w.worldZ - ctx.from.z;
    const dist = Math.hypot(dx, dz);
    if (dist > WANTED_RUMOR_REACH_METERS) continue;
    const bearing = bearingName8(dx, dz);
    const note = rumorContextNote("wanted", player);
    push("wanted",
      `악명 높은 ${w.name}이 ${w.hubName} 쪽에 숨어 있다는 게시문이 붙었소. ` +
      `여기서 ${bearing}으로 ${fmt(dist)}요. ${note}`,
      dist, bearing, 0, 70 - dist / 50);
  }

  // 내게 닥친 일은 소문보다 먼저다 (기존 정보 거래 우선순위와 같은 취지).
  if (ctx.pursuitDueGameMin !== null && ctx.pursuitDueGameMin !== undefined)
    push("pursuit",
      "정파 토벌대가 모이고 있다는 소문이오. 무림맹 창구에서 속죄하거나 몸을 숨기는 게 좋소.",
      0, null, 0, 100);
  if (ctx.bountyHunterDueGameMin !== null &&
      ctx.bountyHunterDueGameMin !== undefined)
    push("bounty_hunter",
      "현상금 추격자가 이쪽으로 오고 있다는 소문이오. 관아에서 변제·자수하거나 개방 거지에게 뒷거래로 내릴 수 있소.",
      0, null, 0, 95);
  if (ctx.revengeDueGameMin !== null && ctx.revengeDueGameMin !== undefined)
    push("revenge",
      "원한 맺힌 집안에서 복수를 준비 중이라는 소문이 돌고 있소. 객잔에서 밤을 보내면 습격은 피할 수 있소.",
      0, null, 0, 92);
  if (ctx.frontLine)
    push("frontline", ctx.frontLine, 0, null, 0, 50);

  return out.sort((a, b) => b.priority - a.priority ||
    a.distMeters - b.distMeters);
}

/** 가장 유용한 소문 하나. 없으면 null (호출자가 거점 길 안내로 대체). */
export function pickRoadRumor(ctx) {
  return buildRoadRumors(ctx)[0] || null;
}

// ---------- 문파 순찰 배치 규칙 ----------
// 마교 순찰은 접경(본산-혈운관-황사진) 밖으로 나가지 않는다. 정파 문파는
// 본거지에서 이웃 거점으로 가는 길만 돈다. 실제 스폰은 road-events.js의
// ensureAmbientPatrols가 이 규칙으로 길 위 사건을 만든다.
export const MAGYO_PATROL_HUBS = ["magyo_hq", "magyo_outpost", "border_market"];
export const isMagyoPatrolRoute = (fromHubId, toHubId) =>
  MAGYO_PATROL_HUBS.includes(fromHubId) && MAGYO_PATROL_HUBS.includes(toHubId);

/**
 * 순찰 노선 후보: routes([{from,to}]) 중 한쪽 끝이 문파 본거지인 길.
 * sects: [{id, name, faction, homeHubId, patrolLabel}]
 * 반환: [{sect, fromHubId, toHubId}]
 */
export function patrolRouteCandidates(sects, routes) {
  const out = [];
  for (const sect of sects || []) {
    if (!sect.homeHubId) continue;
    for (const r of routes || []) {
      let toHubId = null;
      if (r.from === sect.homeHubId) toHubId = r.to;
      else if (r.to === sect.homeHubId) toHubId = r.from;
      else continue;
      if (sect.faction === "magyo" &&
          !isMagyoPatrolRoute(sect.homeHubId, toHubId)) continue;
      out.push({ sect, fromHubId: sect.homeHubId, toHubId });
    }
  }
  return out;
}
