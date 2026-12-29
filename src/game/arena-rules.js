// arena-rules.js — 연무대·목인항·친선 비무·소문 규칙 (순수 함수, THREE·S 없음 → 노드 테스트)
// 2026-12-29 연무대·초반 콘텐츠 파일럿(소림·항주).
// · 목인항 수련: 내공(energy) 소모 + 게임 시간 + 하루 상한(6회) + 뒤로 갈수록 숙련 이득 체감
// · 친선 비무: 비살상 점검 대련. 첫 승은 후하게(은화·평판·통찰), 같은 날 추가 승은 소액
// · 소문꾼: 연무대 전적(승수)에 따라 3단계로 진화하는 소문 (거점 안 비밀 + 강호 소식)
// 상태 모양 (S.arena, 세이브 포함):
//   { dummy: { [hubId]: { day, count } }, spar: { [hubId]: { wins, losses, lastDay } },
//     challenge: { [hubId]: { day, count, lastMin } } }  // challenge: NPC 선제 친선 비무 도전 (duel-rules.js)

export const ARENA_DAY_MIN = 1440;
export const ARENA_DUMMY_CAP = 6; // 게임 하루 목인항 수련 최대 횟수 (거점별)
export const ARENA_DUMMY_COST = { energy: 12, gameMin: 15 };
export const ARENA_DUMMY_XP = { full: 5, late: 2, fullRounds: 3 }; // 3회까지 5, 남은 3회는 2
export const ARENA_SPAR_REWARD = {
  firstWin: { gold: 28, standing: 6, xp: 8, credit: 1 },
  moreWin: { gold: 8, standing: 1, xp: 4, credit: 0 },
  loss: { gold: 0, standing: 0, xp: 2, credit: 0 },
  // 상대(심판) 능력치: 초반 무인도 해 볼 만한 점검 대련
  opponent: { maxHp: 65, dmg: 4, speed: 3.9 },
};

export const arenaDay = (gameMin) => Math.floor(Math.max(0, gameMin) / ARENA_DAY_MIN);

export function emptyArenaState() {
  return { dummy: {}, spar: {}, challenge: {} };
}

const finite0 = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);

/** 세이브에서 읽은 S.arena 정리: 깨진 값·음수·NaN은 버린다. */
export function sanitizeArenaState(raw) {
  const out = emptyArenaState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  if (raw.dummy && typeof raw.dummy === "object" && !Array.isArray(raw.dummy)) {
    for (const [hubId, rec] of Object.entries(raw.dummy)) {
      if (!hubId || !rec || typeof rec !== "object") continue;
      const day = Math.floor(finite0(rec.day));
      const count = Math.min(ARENA_DUMMY_CAP, Math.floor(finite0(rec.count)));
      out.dummy[hubId] = { day, count };
    }
  }
  if (raw.spar && typeof raw.spar === "object" && !Array.isArray(raw.spar)) {
    for (const [hubId, rec] of Object.entries(raw.spar)) {
      if (!hubId || !rec || typeof rec !== "object") continue;
      out.spar[hubId] = {
        wins: Math.floor(finite0(rec.wins)),
        losses: Math.floor(finite0(rec.losses)),
        lastDay: Math.floor(finite0(rec.lastDay)),
      };
    }
  }
  // NPC 선제 친선 비무 도전 기록 (duel-rules.js): 같은 거점 게임 하루 1번·쿨다운
  if (raw.challenge && typeof raw.challenge === "object" && !Array.isArray(raw.challenge)) {
    for (const [hubId, rec] of Object.entries(raw.challenge)) {
      if (!hubId || !rec || typeof rec !== "object") continue;
      out.challenge[hubId] = {
        day: Math.floor(finite0(rec.day)),
        count: Math.floor(finite0(rec.count)),
        lastMin: finite0(rec.lastMin),
      };
    }
  }
  return out;
}

/** 오늘(게임 일)의 목인항 수련 기록. 날이 바뀌면 0부터 다시 센다. */
export function dummyDayInfo(arena, hubId, gameMin) {
  const day = arenaDay(gameMin);
  const rec = arena?.dummy?.[hubId];
  const count = rec && rec.day === day ? Math.min(ARENA_DUMMY_CAP, Math.floor(finite0(rec.count))) : 0;
  return { day, count, left: Math.max(0, ARENA_DUMMY_CAP - count), cap: ARENA_DUMMY_CAP };
}

/** 다음 수련 1회의 판정. ok=false면 reason에 이유가 있다.
 *  bonusXp: 거점 생활키트 「무운의 기원」 당일 버프(통찰 +N) — 없으면 0. */
export function dummyTrainingPlan(arena, hubId, gameMin, energy, bonusXp = 0) {
  const info = dummyDayInfo(arena, hubId, gameMin);
  const cost = { ...ARENA_DUMMY_COST };
  const bonus = Math.max(0, Math.floor(Number.isFinite(bonusXp) ? bonusXp : 0));
  const xp = (info.count < ARENA_DUMMY_XP.fullRounds ? ARENA_DUMMY_XP.full : ARENA_DUMMY_XP.late) + bonus;
  const base = { ...info, cost, xp, bonusXp: bonus, ok: true, reason: "" };
  if (info.count >= ARENA_DUMMY_CAP)
    return { ...base, ok: false, reason: `오늘 목인항 수련은 여기까지다 (${ARENA_DUMMY_CAP}/${ARENA_DUMMY_CAP}회) — 내일 다시` };
  if (!(energy >= cost.energy))
    return { ...base, ok: false, reason: `내공이 부족하다 (${cost.energy} 필요)` };
  return base;
}

/** 수련 1회를 기록한 새 상태를 돌려준다 (원본 불변). */
export function recordDummyRound(arena, hubId, gameMin) {
  const base = sanitizeArenaState(arena);
  const day = arenaDay(gameMin);
  const prev = base.dummy[hubId];
  const count = prev && prev.day === day ? Math.min(ARENA_DUMMY_CAP - 1, prev.count) + 1 : 1;
  base.dummy[hubId] = { day, count };
  return base;
}

export function sparRecord(arena, hubId) {
  const rec = arena?.spar?.[hubId];
  return {
    wins: Math.floor(finite0(rec?.wins)),
    losses: Math.floor(finite0(rec?.losses)),
    // 기록이 없으면 -1 (0일차와 겹치지 않게): 첫 날 첫 승도 '오늘 첫 승'으로 후하게 치른다
    lastDay: rec ? Math.floor(finite0(rec.lastDay)) : -1,
  };
}

/** 친선 비무 보상. 같은 날 첫 승은 후하게, 추가 승은 소액(파밍 방지), 패배는 통찰만.
 *  bonusXp: 거점 생활키트 「무운의 기원」 당일 버프(통찰 +N) — 없으면 0. */
export function sparReward(won, record, gameMin, bonusXp = 0) {
  const day = arenaDay(gameMin);
  const bonus = Math.max(0, Math.floor(Number.isFinite(bonusXp) ? bonusXp : 0));
  if (!won) {
    const r = ARENA_SPAR_REWARD.loss;
    return { ...r, xp: r.xp + bonus, bonusXp: bonus, full: false, wins: record.wins, losses: record.losses + 1 };
  }
  const firstToday = record.lastDay !== day;
  const r = firstToday ? ARENA_SPAR_REWARD.firstWin : ARENA_SPAR_REWARD.moreWin;
  return { ...r, xp: r.xp + bonus, bonusXp: bonus, full: firstToday, wins: record.wins + 1, losses: record.losses };
}

/** 비무 결과를 기록한 새 상태 (원본 불변). */
export function recordSpar(arena, hubId, won, gameMin) {
  const base = sanitizeArenaState(arena);
  const rec = sparRecord(base, hubId);
  const res = sparReward(won, rec, gameMin);
  base.spar[hubId] = { wins: res.wins, losses: res.losses, lastDay: won ? arenaDay(gameMin) : rec.lastDay };
  return base;
}

export function sparScoreText(record) {
  if (!record.wins && !record.losses) return "전적 없음";
  return `${record.wins}승 ${record.losses}패`;
}

/** 소문 단계: 연무대 승수 0 → 0단, 1~2승 → 1단, 3승 이상 → 2단. */
export function rumorTier(arena, hubId) {
  const { wins } = sparRecord(arena, hubId);
  return wins >= 3 ? 2 : wins >= 1 ? 1 : 0;
}

/** 심판 인사말 (전적에 따라 바뀐다). */
export function sparMasterGreeting(arena, hubId) {
  const rec = sparRecord(arena, hubId);
  const tier = rumorTier(arena, hubId);
  if (tier >= 2) return `연무대의 주인이시군요. ${sparScoreText(rec)}— 오늘도 한 수 겨뤄 보겠소?`;
  if (tier >= 1) return `어제의 그 솜씨, 아직 팔이 근질거리오. ${sparScoreText(rec)} — 한 판 더 어떻소?`;
  return `연무대에 오신 걸 환영하오. 죽이지 않는 점검 대련이오. 한 수 겨뤄 보겠소? (${sparScoreText(rec)})`;
}

// ---------- 소문·기연 단서 (연무대 전적에 따라 3단계로 진화) ----------
// 거점 안 비밀(연무대·목인항·다른 시설)과 바깥 강호(화산·무당·아미·곤륜·마교·개방·녹림·북해빙궁…)
// 소식을 섞는다. 각 NPC마다 3줄(0/1/2단계).
export const ARENA_RUMORS = {
  shaolin: {
    shaolin_arena_rumor_monk: [
      "연무대 사범은 점검 비무를 받아 주오. 첫 승을 거두면 사범이 목인항 너머 탑림 이야기를 해 줄 것이오. …그나저나 강호에서는 화산파가 검을 새로 갈았다 하고, 무당은 태극검을 다시 세웠다 하오.",
      "목인항에서 기본기를 닦으면 숙련이 오르지요. 탑림(석탑 열여덟 기) 사이로 밤이면 등불이 스친다는 말이 있소. 북해빙궁에서 온 자가 스님의 옛 비급 조각을 찾는다더군요.",
      "동쪽 연무장 뒤 장경각에는 다른 문파 제자도 찾아오오. 아미파의 검수는 자비검을 묻고, 곤륜은 서역 마교 접경이라 눈이 시리다 하오. 제남 비무대에는 산동 호걸이 모인다니, 하산하면 갈 곳이 많소.",
    ],
    shaolin_arena_watcher: [
      "소림 연무대는 산문을 지나 목인항 오른쪽에 있소. 계단으로 올라가면 사범이 기다리오. 듣기로 개방 거지는 이 근처 소문을 다 알고, 녹림은 태행산길에서 통행료를 걷는다더군.",
      "동문 연무당 사범은 '몸을 낮추고 발을 맞춰라'는 분이오. 서쪽 나한당 사범은 나한권이 기초라 하시더군. 항주로 가는 표행은 요즘 다 서호 쪽으로 돈다오.",
      "소문에 의하면 소림 대웅보전 뒤 장로원에는 밤마다 경행하는 승려가 돈다오. 화산의 자소궁은 구름 위 검파요, 공동은 산의 기운을 빌어 권을 쓴다 하오. 마교 본산은 서역 접경—정파와 부딪히는 곳이지.",
    ],
    shaolin_inn_rumor: [
      "숭산객잔에 오신 걸 환영하오. 등봉촌에서 산문까지는 한참 걸으니, 연무대 소문은 여기서 다 들어요. 화산파 제자가 어제 술 한 잔 하고 산으로 갔다더군요.",
      "연무대에서 한 승 거두셨다지요? 객잔 손님들이 벌써 얘기하오. 무당파 도사가 산 아래서 약초를 캔다는데, 그 약초는 새벽 이슬을 머금어야 한대요.",
      "강호 소식: 곤륜파 순찰대가 접경 시장에 갔고, 마교 교도가 혈운관을 드나든다 하오. 아미산 구름 위 검수는 여자 제자만 받는다던가. 북해빙궁의 문은 쉽게 열리지 않는다오.",
    ],
  },
  hangzhou: {
    hz_arena_rumor: [
      "비무장 심판은 관아 거리 공무에 점검 대련을 열지요. 첫 승을 거두면 상단에서 패를 놓는다오. …서호다루가 사흘째 문을 안 열었다는 소문, 들으셨소?",
      "한 승 거두셨군요! 소문은—홍등가 하오문이 개방 소식을 사 간다오. 서쪽 골목으로 마교 연락책이 오간다니, 관졸 눈을 피해 다니는 자들이 있지요.",
      "무림맹 계율당이 관아 거리를 살피고, 남문 역참으로 낙양 상단 비단이 들어온다오. 소주는 운하와 정원, 남경은 무림맹 강남본부—무한 황학루는 장강 나루의 명루라 하오.",
    ],
    hz_arena_herald: [
      "여기가 항주 비무장이오. 계단으로 올라가 심판과 겨룰 수 있지. 저기 목인항에서 몸을 풀고 오는 자들도 있소. 듣기로 서호다루 차값이 요즘 두 배라더군.",
      "무관들이 저 다루에 자주 들른다오. 남쪽 백련주막 주인은 연무대에 빚진 손님이 많다 하고요. 화산파·무당파 제자가 항주 상단 호위로 내려온다더군.",
      "강호는 넓지요. 서안은 서역 길목, 성도는 촉금 상단의 본거요. 아미파는 구름 위, 청성파는 소나무처럼 푸른 검—곤륜은 설산 아래 마교와 맞닿았소.",
    ],
    hz_arena_beggar: [
      "헤헤, 한 푼만 주시오. 연무대에서 이기면 냥이 나온다니… 소문 하나: 뇌봉탑지기가 밤마다 탑등을 밝힌다오. 개방은 이 근처 소문이 제일 빠르지요.",
      "그래도 안 주시겠소? 그럼 덤으로—개방 낙양 분타에 소식이 모이오. 하오문은 우리를 캐고 다니고. 곤륜·마교가 부딪힌 접경 시장 소식도 개방 거지가 제일 먼저 안다오.",
      "강호 소식 한 보따리: 남경 황성엔 한 치 소란도 못 냅다오. 무한 황학루는 장강 합류점의 명루요. 녹림은 태행산 통행료를 걷고, 수로채는 장강 나루를 쥐고 있지요.",
    ],
    hz_daru_rumor: [
      "서호다루가 다시 문을 열었소. 옛날에 무관들이 자리를 잡던 곳이라 연무대 소문도 흘러들어오지요. 듣기로 무당 도사가 서호 물빛을 보러 왔다더군.",
      "연무대에서 승수를 올렸다지요? 이 다루의 손님들은 강호 숨은 얘길 잘 해요. 화산파가 새 검을 벼렸다 하고, 개방이 항주 소문을 사 모은다 하오.",
      "항주에서 배를 타면 수로채 나루에 닿소. 소주·남경은 물길로 이어지고, 서북으로 가면 서안—거기서 화산파와 곤륜으로 길이 갈리지요.",
    ],
  },
};

/** hubs with rumor content fallback: any unknown hub gets a generic line. */
export function rumorLine(hubId, npcId, tier) {
  const hub = ARENA_RUMORS[hubId];
  const lines = hub && hub[npcId];
  if (lines && lines.length) return lines[Math.min(lines.length - 1, Math.max(0, tier))];
  return "연무대 소문은 큼직한 것만 들려오오. 강호 곳곳에 이름난 문파가 있으니 직접 겪어 보시오.";
}

/** 이 NPC가 소문꾼인가 (arenaRole로 지정). */
export const RUMOR_ROLES = new Set(["rumor"]);
