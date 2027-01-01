// npc-life.js — NPC 생애 기록·현상수배범 재배치·사망 목격 반응 규칙
// (순수 함수, THREE·S 없음 → 노드 테스트)
// 설계: docs/death-and-revenge.md "수배범은 한 번만, 드랍도 한 번만" (2026-12-31 피드백)
// - 현상수배범은 제압/사망하면 그 캐릭터가 사라지고, 시간이 지난 뒤
//   이름이 바뀐 새 수배범이 다른 거점에 재배치된다.
// - 일반 NPC는 행동불능에서 회복하지만 전리품 드랍과 토벌 평판은
//   그 캐릭터 생애에 딱 한 번만 지급된다 (반복 파밍 방지).
// - 사망/행동불능 목격 반응은 성격·진영·관계로 판단한다 (하드코딩 아님).

export const WANTED_SLOTS = [
  { slotId: "hz_thief", hubId: "hangzhou", hubName: "항주" },
  { slotId: "ly_thief", hubId: "luoyang", hubName: "낙양" },
  { slotId: "kf_thief", hubId: "kaifeng", hubName: "개봉" },
  { slotId: "xa_thief", hubId: "xian", hubName: "서안" },
  { slotId: "sz_thief", hubId: "suzhou", hubName: "소주" },
  { slotId: "cd_thief", hubId: "chengdu", hubName: "성도" },
];
export const WANTED_REPLACEMENT_MIN_GAME_MIN = 1440; // 최소 하루 뒤
export const WANTED_REPLACEMENT_MAX_GAME_MIN = 4320; // 최대 사흘 뒤
export const WITNESS_RADIUS = 30;
export const WITNESS_REACTION_SEC = 14;

// 이름 풀은 data/wanted-names.json이 원본이고, fetch 실패 시 아래 내장
// 복사본을 쓴다 (퀘스트/아이템 데이터와 같은 패턴). 테스트가 둘의 일치를 고정한다.
export const WANTED_NAME_POOL_EMBEDDED = {
  schemaVersion: 1,
  surnames: [
    "강", "구", "남궁", "단목", "독고", "두", "류", "맹", "모용", "문", "배", "백", "사마", "서문", "설", "송", "신", "심",
    "안", "양", "연", "오", "왕", "우", "위", "유", "윤", "임", "장", "제갈", "조", "주", "진", "차", "채", "최", "탁",
    "팽", "하", "한", "허", "홍", "화", "황", "갈", "고", "공", "곽", "관", "금", "나", "노", "뇌", "당", "도", "동",
    "마", "매", "모", "목", "무", "민", "방", "범", "봉", "사", "상", "서", "석", "소", "손", "순", "악", "엄", "여",
    "염", "영", "옥", "요", "용", "원", "육", "은", "이", "전", "정", "종", "지", "천", "초", "추", "풍", "형", "호",
    "후"
  ],
  givenNames: [
    "무영", "천검", "청풍", "백호", "흑랑", "적룡", "자건", "금룡", "옥련", "철검", "석랑", "영충", "평호", "건태", "태현", "현원",
    "원진", "진강", "혁철", "강산", "산해", "해림", "림화", "엽연", "소연", "연화", "화월", "월성", "성광", "광심", "무흔", "천랑",
    "청명", "백랑", "흑표", "적운", "자룡", "금표", "옥검", "철도", "석호", "건현", "태원", "현진", "원강", "진산", "강해", "산림",
    "해성", "소월", "연성", "화성", "월광", "성심", "광혼", "무극", "천기", "청양", "백련", "흑응", "적명", "자한", "금검", "옥룡",
    "철창", "석심", "건원", "태진", "현강", "원산", "진림", "강월", "산소", "해연", "소성", "연광", "화심", "월혼", "성백", "광기",
    "무상", "천운", "청송", "백하", "흑령", "자운", "철봉", "건진", "태강", "현산", "원림", "진화", "강소", "산연", "해화", "소광",
    "연심", "화혼", "월백", "성기", "무진", "청련", "백산", "자검", "철심", "태산", "현림", "원화", "진소", "강연", "산화", "해월",
    "소심", "연혼", "화백", "월기", "성운", "광운", "무결", "청하", "백운", "철혼", "태림", "현월", "원소", "진연", "광풍", "무령",
    "무환", "검", "창", "극", "랑", "응", "독", "혈", "암", "야", "월", "빙", "령"
  ],
  epithets: [
    "혈랑", "철수", "단장객", "야행귀", "독사", "흑호", "적안", "파검", "광도", "무영객", "야랑", "광랑", "풍랑", "청랑", "철랑",
    "적호", "풍호", "독호", "야호", "금호", "백표", "독표", "옥표", "월응", "성응", "적응", "흑매", "월매", "석매", "철매", "암사",
    "청사", "금사", "빙사", "귀사", "강귀", "마귀", "귀면", "적귀", "귀검", "귀도", "혈검", "광검", "야검", "뇌검", "빙검", "마창",
    "청검", "혈도", "화도", "야도", "뇌도", "마봉", "파도", "금도", "해창", "광창", "야창", "암창", "파창", "옥창", "룡봉", "도봉",
    "월봉", "뇌봉", "적봉", "혈수", "성수", "뇌수", "룡안", "운안", "단안", "철면", "청면", "풍면", "독심", "마심", "귀심", "강혼",
    "귀혼", "마혼", "하혼", "혈령", "귀령", "사령", "창령", "흑풍", "혈풍", "독풍", "사풍", "흑운", "전운", "무명객", "야행객",
    "독객", "낭객", "검객", "매옹", "광옹", "혈옹", "혈마", "독마", "검마", "천마", "혈살", "독살", "광살", "천살", "파살", "파혈",
    "파천", "파룡"
  ],
};
let wantedNamePoolFile = null;
export const wantedNamePool = () => wantedNamePoolFile || WANTED_NAME_POOL_EMBEDDED;
export const wantedNamePoolSize = (pool = wantedNamePool()) =>
  (pool.surnames?.length || 0) * (pool.givenNames?.length || 0) *
  (pool.epithets?.length || 0);
if (typeof fetch === "function" && typeof document !== "undefined") {
  fetch(new URL("data/wanted-names.json", document.baseURI))
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.schemaVersion === 1 && Array.isArray(data.surnames) &&
          Array.isArray(data.givenNames) && Array.isArray(data.epithets))
        wantedNamePoolFile = data;
    })
    .catch(() => { /* 내장 복사본 사용 */ });
}

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const str = (v) => typeof v === "string" && v ? v : null;

export const emptyNpcLife = () => ({
  records: {}, // lifeKey -> { lootDropped, downRewarded, deaths, lastDeathGameMin }
  wanted: { slots: {}, pending: [], recentNames: [], seq: 0 },
});

function hash01(key, salt = 0) {
  let h = 2166136261 ^ Math.imul(salt + 1, 16777619);
  const s = String(key);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
const pickBy = (arr, key, salt) =>
  arr[Math.min(arr.length - 1, Math.floor(hash01(key, salt) * arr.length))];

/** 최근 이름·현재 활성 이름과 겹치지 않는 새 수배범 이름을 만든다. */
export function generateWantedName(seedKey, exclude = [], pool = wantedNamePool()) {
  const banned = new Set(exclude.filter(Boolean));
  for (let attempt = 0; attempt < 200; attempt++) {
    const key = `${seedKey}|${attempt}`;
    const name = pickBy(pool.surnames, key, 1) + pickBy(pool.givenNames, key, 2);
    const epithet = pickBy(pool.epithets, key, 3);
    const display = `현상수배범 ${epithet} ${name}`;
    if (!banned.has(name) && !banned.has(display))
      return { name, epithet, display };
  }
  // 풀을 다 소진한 극단 상황에서도 이름은 반드시 나온다.
  const name = `무명${Math.floor(hash01(seedKey, 9) * 9000 + 1000)}`;
  return { name, epithet: "무명", display: `현상수배범 무명 ${name}` };
}

function sanitizeIdentity(raw) {
  if (!isObj(raw)) return null;
  const name = str(raw.name), epithet = str(raw.epithet) || "무명";
  if (!name) return null;
  return {
    name, epithet,
    display: str(raw.display) || `현상수배범 ${epithet} ${name}`,
    generation: Math.max(0, Math.floor(isNum(raw.generation) ? raw.generation : 0)),
    activeAtGameMin: isNum(raw.activeAtGameMin) ? raw.activeAtGameMin : 0,
  };
}

/** 세이브에서 읽은 S.npcLife 정리: 깨진 값은 버리고 구버전은 빈 기록. */
export function sanitizeNpcLife(raw) {
  const out = emptyNpcLife();
  if (!isObj(raw)) return out;
  if (isObj(raw.records)) {
    for (const [key, rec] of Object.entries(raw.records)) {
      if (!key || !isObj(rec)) continue;
      out.records[key] = {
        lootDropped: rec.lootDropped === true,
        downRewarded: rec.downRewarded === true,
        deaths: Math.max(0, Math.floor(isNum(rec.deaths) ? rec.deaths : 0)),
        lastDeathGameMin: isNum(rec.lastDeathGameMin) ? rec.lastDeathGameMin : null,
      };
    }
  }
  const w = isObj(raw.wanted) ? raw.wanted : {};
  if (isObj(w.slots)) {
    for (const slot of WANTED_SLOTS) {
      const rec = w.slots[slot.slotId];
      if (!isObj(rec)) continue;
      out.wanted.slots[slot.slotId] = {
        identity: sanitizeIdentity(rec.identity),
        vacantSinceGameMin: isNum(rec.vacantSinceGameMin)
          ? rec.vacantSinceGameMin : null,
        generation: Math.max(0, Math.floor(isNum(rec.generation) ? rec.generation : 0)),
      };
    }
  }
  if (Array.isArray(w.pending)) {
    for (const p of w.pending) {
      if (!isObj(p)) continue;
      const slot = WANTED_SLOTS.find((s) => s.slotId === p.slotId);
      const identity = sanitizeIdentity(p.identity);
      if (!slot || !identity || !isNum(p.dueGameMin)) continue;
      out.wanted.pending.push({
        slotId: slot.slotId, hubId: slot.hubId, identity,
        dueGameMin: p.dueGameMin,
        fromSlotId: str(p.fromSlotId), fromHubId: str(p.fromHubId),
      });
    }
  }
  if (Array.isArray(w.recentNames))
    out.wanted.recentNames = w.recentNames.filter((n) => str(n)).slice(-24);
  out.wanted.seq = Math.max(0, Math.floor(isNum(w.seq) ? w.seq : 0));
  return out;
}

/** 런타임 상태 보장: S.npcLife가 없거나 깨졌으면 정리해서 돌려준다. */
export function npcLifeState(S) {
  if (!S.npcLife || !isObj(S.npcLife.records) || !isObj(S.npcLife.wanted))
    S.npcLife = sanitizeNpcLife(S.npcLife);
  return S.npcLife;
}

/** 생애 기록 키. 수배범은 세대까지 포함해 새 캐릭터는 새 기록을 받는다. */
export function lifeKeyFor(npc) {
  if (!npc) return null;
  if (npc.lifeKey) return npc.lifeKey;
  if (npc.job === "wanted")
    return `wanted:${npc.id}:${npc.wantedGeneration ?? 0}`;
  return npc.id ? `npc:${npc.id}` : null;
}

function lifeRecord(state, key) {
  if (!key) return null;
  return state.records[key] ||= {
    lootDropped: false, downRewarded: false, deaths: 0, lastDeathGameMin: null,
  };
}

/** 전리품 드랍 1회 청구. 처음이면 true(드랍 허용), 이미 떨어뜨렸으면 false. */
export function claimLootDrop(state, npc, gameMin) {
  const rec = lifeRecord(state, lifeKeyFor(npc));
  if (!rec || rec.lootDropped) return false;
  rec.lootDropped = true;
  rec.lastDeathGameMin = isNum(gameMin) ? gameMin : rec.lastDeathGameMin;
  return true;
}

/** 토벌 평판 1회 청구. 같은 캐릭터를 반복 제압해도 평판은 한 번만 오른다. */
export function claimDownReward(state, npc, gameMin) {
  const rec = lifeRecord(state, lifeKeyFor(npc));
  if (!rec || rec.downRewarded) return false;
  rec.downRewarded = true;
  rec.lastDeathGameMin = isNum(gameMin) ? gameMin : rec.lastDeathGameMin;
  return true;
}

/** 사망 기록. 반환: 누적 사망 횟수. */
export function recordNpcDeath(state, npc, gameMin) {
  const rec = lifeRecord(state, lifeKeyFor(npc));
  if (!rec) return 0;
  rec.deaths++;
  rec.lastDeathGameMin = isNum(gameMin) ? gameMin : rec.lastDeathGameMin;
  return rec.deaths;
}

function activeNames(state) {
  const names = [...state.wanted.recentNames];
  for (const rec of Object.values(state.wanted.slots))
    if (rec.identity) names.push(rec.identity.name, rec.identity.display);
  for (const p of state.wanted.pending)
    names.push(p.identity.name, p.identity.display);
  return names;
}

function rememberName(state, identity) {
  state.wanted.recentNames = [...state.wanted.recentNames,
    identity.name, identity.display].slice(-24);
}

/** 슬롯 초기 정체성을 만든다. 거점마다 서로 다른 이름으로 시작한다. */
function ensureWantedSlots(state, gameMin) {
  for (const slot of WANTED_SLOTS) {
    if (state.wanted.slots[slot.slotId]) continue;
    const identity = {
      ...generateWantedName(`initial|${slot.slotId}`, activeNames(state)),
      generation: 0, activeAtGameMin: gameMin,
    };
    state.wanted.slots[slot.slotId] = {
      identity, vacantSinceGameMin: null, generation: 0,
    };
    rememberName(state, identity);
  }
}

/** 재배치 예정이 됐으면 대상 슬롯 정체성을 교체한다. */
function activateDueWanted(state, gameMin) {
  const due = state.wanted.pending.filter((p) => p.dueGameMin <= gameMin);
  if (!due.length) return [];
  state.wanted.pending = state.wanted.pending.filter((p) => p.dueGameMin > gameMin);
  const activated = [];
  for (const p of due) {
    const rec = state.wanted.slots[p.slotId] ||= {
      identity: null, vacantSinceGameMin: null, generation: 0,
    };
    rec.identity = { ...p.identity, activeAtGameMin: gameMin };
    rec.generation = p.identity.generation;
    rec.vacantSinceGameMin = null;
    activated.push(p);
  }
  return activated;
}

/**
 * 지금 이 슬롯에 서 있어야 할 수배범 정체성. 비어 있거나 재배치 전이면 null.
 * 거점 로드와 퀘스트 생성이 같은 판정을 쓴다.
 */
export function wantedIdentityForSlot(state, slotId, gameMin) {
  ensureWantedSlots(state, gameMin);
  activateDueWanted(state, gameMin);
  const rec = state.wanted.slots[slotId];
  return rec?.identity || null;
}

export const wantedSlotOf = (slotId) =>
  WANTED_SLOTS.find((s) => s.slotId === slotId) || null;

/**
 * 수배범 은퇴: 그 캐릭터는 사라지고, 이름이 바뀐 새 수배범이
 * 다른 거점에 재배치 예약된다. 이미 은퇴한 슬롯이면 null (중복 예약 방지).
 * opts.protectedSlotIds: 진행 중 퀘스트 목표 슬롯은 교체 대상에서 뺀다.
 */
export function retireWanted(state, slotId, gameMin, opts = {}) {
  ensureWantedSlots(state, gameMin);
  activateDueWanted(state, gameMin);
  const from = wantedSlotOf(slotId);
  const rec = state.wanted.slots[slotId];
  if (!from || !rec?.identity) return null;
  const retired = rec.identity;
  rec.identity = null;
  rec.vacantSinceGameMin = gameMin;
  state.wanted.seq++;
  const protectedIds = new Set(opts.protectedSlotIds || []);
  const others = WANTED_SLOTS.filter((s) => s.slotId !== slotId);
  const vacant = others.filter((s) => !state.wanted.slots[s.slotId]?.identity &&
    !state.wanted.pending.some((p) => p.slotId === s.slotId));
  const unprotected = others.filter((s) => !protectedIds.has(s.slotId) &&
    !state.wanted.pending.some((p) => p.slotId === s.slotId));
  const pool = vacant.length ? vacant : (unprotected.length ? unprotected : others);
  const target = pool[Math.min(pool.length - 1,
    Math.floor(hash01(`retire|${slotId}|${state.wanted.seq}`, 5) * pool.length))];
  const targetRec = state.wanted.slots[target.slotId];
  const generation = (targetRec?.generation ?? 0) + 1;
  const identity = {
    ...generateWantedName(`wanted|${target.slotId}|${generation}|${state.wanted.seq}`,
      activeNames(state)),
    generation, activeAtGameMin: null,
  };
  const delay = WANTED_REPLACEMENT_MIN_GAME_MIN + Math.floor(
    hash01(`delay|${slotId}|${state.wanted.seq}`, 6) *
    (WANTED_REPLACEMENT_MAX_GAME_MIN - WANTED_REPLACEMENT_MIN_GAME_MIN));
  const pending = {
    slotId: target.slotId, hubId: target.hubId, identity,
    dueGameMin: gameMin + delay,
    fromSlotId: slotId, fromHubId: from.hubId,
  };
  state.wanted.pending.push(pending);
  rememberName(state, identity);
  return { retired, from, target, pending };
}

/** 같은 편인가: 같은 진영·문파·조직 사건·역할군이면 동료로 본다. */
export function sameSideNpc(a, b) {
  if (!a || !b) return false;
  if (a.roadEventId && a.roadEventId === b.roadEventId) return true;
  if (a.sectId && a.sectId === b.sectId) return true;
  if (a.faction && b.faction && a.faction === b.faction &&
      a.faction !== "neutral") return true;
  const martial = new Set(["martial", "sapa", "bandit", "hero", "revenge"]);
  return martial.has(a.role) && martial.has(b.role) &&
    (a.role === b.role || a.role === "hero" || b.role === "hero");
}

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * 사망/행동불능 목격자 한 명의 반응 판단 (성격·진영·관계 기반 점수).
 * witness: { role, job, faction, personality, power, ally, distance }
 * opts: { victimVillain, legitimate, officialDuel, killerPower, severity }
 * 반환 action: attack | flee | call_help | watch | ignore
 */
export function witnessReactionFor(witness, opts = {}) {
  if (opts.officialDuel) return { action: "ignore", score: 0 };
  const t = witness.personality || {};
  const bravery = clamp01(t.bravery ?? 0.4), timidity = clamp01(t.timidity ?? 0.5);
  const loyalty = clamp01(t.loyalty ?? 0.4), honor = clamp01(t.honor ?? 0.4);
  const vengefulness = clamp01(t.vengefulness ?? 0.3);
  const caution = clamp01(t.caution ?? 0.5), greed = clamp01(t.greed ?? 0.3);
  const ally = !!witness.ally;
  const noncombatant = witness.role === "commoner" || witness.role === "beggar" ||
    ["merchant", "innkeeper", "resident", "porter"].includes(witness.job);
  const duty = ["patrol", "officer", "ally_master", "escort", "guard"]
    .includes(witness.job) || witness.role === "hero" ? 1 : 0;
  const powerAdv = Math.max(-1, Math.min(1,
    Math.log2(Math.max(0.1, witness.power ?? 8) /
      Math.max(0.1, opts.killerPower ?? 10)) / 2));
  const severity = clamp01(opts.severity ?? 1);
  const legitimate = !!opts.legitimate || !!opts.victimVillain;
  // 정당 토벌을 본 비동료는 가해자를 공격하지 않는다. 겁 많으면 물러나고,
  // 무림인은 지켜보거나 동료를 부른다.
  if (legitimate && !ally) {
    if (noncombatant)
      return { action: timidity + caution > 0.9 ? "flee" : "watch", score: timidity };
    return { action: duty ? "watch" : "ignore", score: honor };
  }
  const factionResolve = witness.faction === "jeongpa" ? 0.35
    : witness.faction === "sapa" ? -0.25
    : witness.faction === "magyo" ? 0.15 : 0;
  const attack = -0.55 + bravery * 1.25 - timidity * 1.05 +
    (ally ? loyalty * 1.15 + vengefulness * 0.75 : honor * 0.85) +
    duty * 0.85 + powerAdv * 1.15 + severity * 0.55 +
    factionResolve - (noncombatant ? 1.7 : 0) - greed * 0.15;
  const flee = -0.35 + timidity * 1.35 - bravery * 0.85 -
    (ally ? loyalty * 0.75 : 0) - duty * 0.9 - powerAdv * 1.25 +
    severity * 0.45 + (noncombatant ? 1.15 : 0) +
    (witness.faction === "sapa" && !ally ? 0.35 : 0);
  const callHelp = -0.75 + caution * 0.75 + timidity * 0.45 + duty * 0.75 +
    severity * 0.65 - powerAdv * 0.55 + (noncombatant ? 0.55 : 0);
  const watch = -0.15 + caution * 0.8 + honor * 0.25 - severity * 0.25;
  const scores = [
    { action: "attack", score: attack },
    { action: "flee", score: flee },
    { action: "call_help", score: callHelp },
    { action: "watch", score: watch },
  ].sort((a, b) => b.score - a.score);
  return scores[0];
}
