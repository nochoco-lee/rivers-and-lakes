// herb-gathering.js — 약초밭 솟음·채집 미니게임 순수 로직 (THREE·S·DOM 없음 → 노드 테스트)
// 2026-12-30 소림 본초원 파일럿 (`herbGame: true` 옵트인).
// 사용자 요청: "약초밭 여기저기 약초가 나오면 사라지기 전에 뽑는다거나 이런 식으로" ·
//            "아예 다른 UI를 띄우는 게임 형식이 아니라 기존 조작을 거의 그대로 유지하면서"
//
// 설계:
//  · 화단 4밭의 솟음 자리(밭마다 5칸 = 20칸)에 약초가 돋아난다.
//    sprouting(0.4s) → ripe → wilting(마지막 3.5s, 보는 사람이 바로 알 수 있게 경고) → withered(사라짐)
//  · 흔한 약초: ripe 4.6~6.6s → 전체 8.5~10.5초 · 영초: ripe 2.6~4.1s → 전체 6.5~8.0초
//  · 시간·날씨 연동: 새벽(04:00~07:30) 이거나 비 오는 중 / 비 온 뒤 45분(게임 시간) 안이면
//    영초(새벽 영초 · 우후 영지)가 돋을 확률이 확 올라간다.
//  · 자유 채집: 마당에 들어서면 늘 2~3포기가 살아 있다 (지나가다 뽑는 맛)
//  · 채집 라운드: 25초 · 한 번에 4포기 · 목표 6포기 (dt 누적이라 메뉴·탭 전환 중에는 멈춘다 · 체력 피해 없음)
//  · 상호작용(E): 2.6m 안의 가장 가까운 ripe·wilting 약초를 뽑는다 · 연속 콤보(시든 약초가 나오면 끊김)
//  · 보상은 기존 'herb' 아이템 · 하루 HERB_GATHER_CAP(4) 회차를 자유 뽑기/라운드가 나눠 쓴다 —
//    상한을 채워도 라운드와 기록(최고 포기 수) 도전은 계속된다.
//
// 2026-12-30 소림 본초원 대형 확장 (`kitVariant: "grand_herb_farm"`, 32×24m · 동·서 12밭 · 중앙 석정):
//  · HERB_GRAND_ROUND: 40초 · 동시 7포기 · 목표 10포기 · 자유 6포기 · 흔한 10~13초 / 영초 9~12초 · 이탈 24m
//  · 솟음은 동·서 두 날개를 번갈아 골라 32m 농장을 우물 곁으로 가로질러 달리게 만든다
//  · 영초가 멀리 있으면 HUD 칩에 방향(✨ 동쪽 새벽 영초 / ✨ 서쪽 우후 영지)을 붙인다
//
// 상태 모양 (S.herbGame, 런타임 — 세이브 제외):
//   { seed, rngSeq, seq, active, mode:"free"|"round", grand, lastWing, elapsed, picked, combo, bestCombo,
//     spiritPicks, commonPicks, escaped, sprouts:[{id,slot,bed,x,z,kind,age,stage,ripeDur}],
//     nextSpawnIn, burstLeft, lastBed, condition, lastRainGameMin, bestPicks, rounds,
//     forceRare, lastPick:{seq,id,kind,combo,x,z,bed,picked}, lastRound }

export const HERB_GAME_HUBS = ["shaolin"];

/** 약초밭 미니게임 옵트인 거점인가 (소림 파일럿). */
export function isHerbGameHub(hubId) {
  return HERB_GAME_HUBS.includes(hubId);
}

export const HERB_ROUND = {
  sec: 25,              // 라운드 길이 (초, 실제 dt 누적)
  target: 6,            // 목표 포기 수 (채집 n/6)
  pickRadius: 2.6,      // 상호작용(E) 채집 반지름 (m)
  roundCap: 4,          // 라운드 중 동시에 핀 약초 수
  freeCap: 3,           // 자유 채집 동시 약초 수
  sproutSec: 0.4,       // 솟는 동작
  wiltSec: 3.5,         // 시드는 마지막 경고 시간(초)
  commonRipe: [4.6, 6.6], // 흔한 약초 ripe 시간 → 전체 8.5~10.5초
  spiritRipe: [2.6, 4.1], // 영초 ripe 시간 → 전체 6.5~8.0초
  roundGap: [0.35, 0.95], // 라운드: 다음 약초가 돋기까지
  freeGap: [1.4, 2.8],    // 자유 채집: 다음 약초가 돋기까지
  startBurst: 3,          // 라운드 시작 시 한꺼번에 돋는 수
  leaveRadius: 14,        // 마당 중심에서 이보다 멀어지면 라운드 종료 (게임 레이어 판정용)
  gardenRadius: 11.2,     // 마당 안(자유 약초가 살아 있는 범위)
};

// 소림 본초원 대형 약초농장(32×24m · 12밭 · 중앙 석정) 전용 라운드 설정.
// 4밭 파일럿(HERB_ROUND)은 그대로 두고, isGrandFarm 인 마당만 이 설정을 쓴다.
export const HERB_GRAND_ROUND = {
  sec: 40,                // 라운드 길이 40초 (동·서 두 날개를 오가는 마라톤)
  target: 10,             // 목표 10포기
  pickRadius: 2.6,        // 상호작용(E) 채집 반지름
  roundCap: 7,            // 라운드 중 동시에 핀 약초 7포기
  freeCap: 6,             // 자유 채집 동시 약초 6포기
  sproutSec: 0.4,
  wiltSec: 3.5,           // 시드는 마지막 경고 3.5초
  commonRipe: [6.1, 9.1], // 흔한 약초 전체 10.0~13.0초
  spiritRipe: [5.1, 8.1], // 영초 전체 9.0~12.0초
  roundGap: [0.35, 0.95],
  freeGap: [0.5, 1.2],
  startBurst: 4,
  leaveRadius: 24,        // 32×24m 마당의 모서리(중심에서 20m)에서도 절대 라운드가 끊기지 않는다
  gardenRadius: 20.5,     // 마당 전체(모서리 20.0m 포함)가 자유 채집 범위
  spreadWings: true,      // 동·서 두 날개를 번갈아 솟게 한다
  freeBurst: 6,           // 마당에 들어서는 순간 6포기가 한꺼번에 돋는다
};

/** 마당 종류에 맞는 라운드 설정 (4밭 파일럿 / 12밭 대형 농장). */
export function herbRoundConfig(grand) {
  return grand ? HERB_GRAND_ROUND : HERB_ROUND;
}

export const HERB_CONDITION = {
  dawnStart: 4 * 60,        // 04:00
  dawnEnd: 7 * 60 + 30,     // 07:30
  dampWindowMin: 45,        // 비가 그친 뒤 45분(게임 시간)까지 땅이 젖어 있다
  rareBase: 0.12,           // 맑은 낮
  rareDawn: 0.55,           // 새벽
  rareDamp: 0.5,            // 비 오는 중 / 비 온 직후
  rareDawnDamp: 0.78,       // 새벽 + 비기운
};

// 화단 중심 기준 솟음 자리 5칸 (밭 3.2×2.2 안, 가장자리에서 0.3m 이상 안쪽)
export const HERB_SLOT_OFFSETS = [
  [-1.1, -0.5], [0.0, -0.6], [1.1, -0.4], [-0.75, 0.55], [0.75, 0.55],
];
// 대형 농장 화단(3.6×2.8) 솟음 자리 4칸 — 사방 가장자리에서 0.6m 이상 안쪽(최근접 바닥 1.32m 이내)
export const HERB_GRAND_SLOT_OFFSETS = [
  [-0.9, -0.6], [0.9, -0.6], [-0.9, 0.6], [0.9, 0.6],
];

/**
 * 화단 목록(spec.beds: 월드 좌표 {x,z,w,d}) → 약초가 돋을 자리(월드 좌표).
 * centerX 를 주면 각 자리에 동·서 날개(side: "west"|"east")를 붙인다(대형 농장 분산 솟음용).
 */
export function herbSproutSlots(beds, offsets = HERB_SLOT_OFFSETS, centerX = null) {
  const out = [];
  (beds || []).forEach((b, bi) => {
    offsets.forEach(([ox, oz]) => {
      const x = b.x + ox, z = b.z + oz;
      const sl = { slot: out.length, bed: bi, x, z };
      if (centerX != null) sl.side = x < centerX ? "west" : "east";
      out.push(sl);
    });
  });
  return out;
}

const finiteNum = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round3 = (v) => Math.round(v * 1000) / 1000;

/** 문자열 → 0..1 결정적 해시 (FNV-1a + 섞기, courtyardHash01 과 같은 방식). */
export function herbHash01(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

/** 결정적 난수 한 알 (state.rngSeq 를 소비). */
function draw(st) {
  st.rngSeq = (st.rngSeq || 0) + 1;
  return herbHash01(`${st.seed}|${st.rngSeq}`);
}
const between = (st, [lo, hi]) => lo + draw(st) * (hi - lo);

// ---------- 시간·날씨 조건 (새벽 / 비·비 온 직후) ----------
/**
 * 지금 약초밭의 기운. gameMin = 게임 분(절대), weatherKind = 현재 날씨,
 * lastRainGameMin = 마지막으로 비가 내리던 게임 분(없으면 null).
 */
export function herbCondition(gameMin, weatherKind = "clear", lastRainGameMin = null) {
  const dayMin = ((finiteNum(gameMin) % 1440) + 1440) % 1440;
  const dawn = dayMin >= HERB_CONDITION.dawnStart && dayMin < HERB_CONDITION.dawnEnd;
  const raining = weatherKind === "rain" || weatherKind === "storm";
  const sinceRain = lastRainGameMin == null ? Infinity : finiteNum(gameMin) - finiteNum(lastRainGameMin);
  const damp = raining || (sinceRain >= 0 && sinceRain <= HERB_CONDITION.dampWindowMin);
  let rareChance = HERB_CONDITION.rareBase;
  if (dawn && damp) rareChance = HERB_CONDITION.rareDawnDamp;
  else if (dawn) rareChance = HERB_CONDITION.rareDawn;
  else if (damp) rareChance = HERB_CONDITION.rareDamp;
  const spiritKind = dawn ? "dawn" : damp ? "afterRain" : "common";
  const spiritName = spiritKind === "dawn" ? "새벽 영초" : spiritKind === "afterRain" ? "우후 영지" : "영초";
  const banner = dawn && damp ? "새벽 빗기운 — 영초가 피는 중!"
    : dawn ? "새벽 영초 피는 중!"
      : damp ? "우후 영지 피는 중!" : "";
  return { dawn, damp, raining, rareChance, spiritKind, spiritName, banner };
}

// ---------- 상태 ----------
export function createHerbState(opts = {}) {
  return {
    seed: (Number.isFinite(opts.seed) ? Math.floor(opts.seed) : 20261230) >>> 0,
    rngSeq: 0, seq: 0,
    active: false, mode: "free", grand: opts.grand === true, lastWing: null,
    elapsed: 0, picked: 0, combo: 0, bestCombo: 0,
    spiritPicks: 0, commonPicks: 0, escaped: 0,
    sprouts: [], nextSpawnIn: 0, burstLeft: 0, lastBed: -1,
    condition: null, lastRainGameMin: null,
    bestPicks: 0, rounds: 0, forceRare: false,
    lastPick: null, lastRound: null,
  };
}

function cloneState(s) {
  return {
    ...s,
    sprouts: (s.sprouts || []).map((x) => ({ ...x })),
    lastPick: s.lastPick ? { ...s.lastPick } : null,
    lastRound: s.lastRound ? { ...s.lastRound } : null,
    condition: s.condition ? { ...s.condition } : null,
  };
}

/** 나이(초) → 단계. */
export function herbStageOf(age, ripeDur, sproutSec = HERB_ROUND.sproutSec, wiltSec = HERB_ROUND.wiltSec) {
  const a = finiteNum(age);
  if (a < sproutSec) return "sprouting";
  if (a < sproutSec + ripeDur) return "ripe";
  if (a < sproutSec + ripeDur + wiltSec) return "wilting";
  return "withered";
}

/** 잡을 수 있는 단계인가 (솟는 중·이미 시든 것은 못 뽑는다). */
export function herbPickable(stage) {
  return stage === "ripe" || stage === "wilting";
}

/** 남은 라운드 시간(초). */
export function herbRemainingSec(state) {
  if (!state || !state.active) return 0;
  return Math.max(0, herbRoundConfig(state.grand).sec - finiteNum(state.elapsed));
}

/** 라운드 시작 (원본 불변). 첫 틱에 startBurst 포기가 한꺼번에 돋고 이어서 cap 까지 채워진다. */
export function startHerbRound(state, ctx = {}) {
  const base = state ? cloneState(state) : createHerbState();
  const grand = ctx.grand != null ? !!ctx.grand : !!base.grand;
  const cfg = herbRoundConfig(grand);
  const st = {
    ...base,
    active: true, mode: "round", grand, lastWing: null,
    elapsed: 0, picked: 0, combo: 0, bestCombo: 0,
    spiritPicks: 0, commonPicks: 0, escaped: 0,
    sprouts: [], burstLeft: cfg.startBurst, nextSpawnIn: 0, lastBed: -1,
    lastRound: null,
    condition: herbCondition(ctx.gameMin ?? 0, ctx.weatherKind || "clear",
      ctx.lastRainGameMin ?? base.lastRainGameMin ?? null),
  };
  if (ctx.lastRainGameMin != null) st.lastRainGameMin = ctx.lastRainGameMin;
  return st;
}

/** 라운드 중단 (원본 불변) — 보상 없음, 자유 채집으로 돌아간다. */
export function cancelHerbRound(state) {
  if (!state) return createHerbState();
  return {
    ...cloneState(state),
    active: false, mode: "free",
    elapsed: 0, picked: 0, combo: 0, bestCombo: 0,
    spiritPicks: 0, commonPicks: 0, escaped: 0,
    sprouts: [], burstLeft: 0, nextSpawnIn: 1.2,
  };
}

/** 라운드 결과 요약. */
export function herbRoundSummary(state, reason = "time") {
  const picks = Math.max(0, Math.floor(finiteNum(state?.picked)));
  const grand = !!state?.grand;
  const cfg = herbRoundConfig(grand);
  return {
    reason, grand,
    picks, target: cfg.target, completed: picks >= cfg.target,
    bestCombo: Math.max(0, Math.floor(finiteNum(state?.bestCombo))),
    spiritPicks: Math.max(0, Math.floor(finiteNum(state?.spiritPicks))),
    commonPicks: Math.max(0, Math.floor(finiteNum(state?.commonPicks))),
    escaped: Math.max(0, Math.floor(finiteNum(state?.escaped))),
  };
}

/** 라운드 1회 결과를 최고 기록에 반영 (원본 불변). */
export function recordHerbBest(state, picks) {
  const st = cloneState(state || createHerbState());
  const p = Math.max(0, Math.floor(finiteNum(picks)));
  st.bestPicks = Math.max(Math.floor(finiteNum(st.bestPicks)), p);
  st.rounds = Math.floor(finiteNum(st.rounds)) + 1;
  return st;
}

// ---------- 보상 ----------
/**
 * 라운드 보상 계획 (순수).
 * · 4밭: 목표(6포기) 달성 2포기 / 1포기 이상 1포기 · 영초 1~2 +1 / 3+ +2 (최대 4포기) · 은화 최대 4냥
 * · 12밭 대형(grand): 목표(10포기) 달성 3포기 · 영초 1~2 +2 / 3+ +3 (최대 6포기) · 은화 최대 6냥
 * · 하루 회차(dailyLeft)와 내공(energyCost)이 있어야 실제로 지급된다.
 */
export function herbRoundReward(summary, opts = {}) {
  const picks = Math.max(0, Math.floor(finiteNum(summary?.picks)));
  const spirit = Math.max(0, Math.floor(finiteNum(summary?.spiritPicks)));
  const dailyLeft = Math.max(0, Math.floor(finiteNum(opts.dailyLeft)));
  const energy = finiteNum(opts.energy);
  const energyCost = finiteNum(opts.energyCost, 6);
  const grand = summary?.grand === true;
  const target = finiteNum(summary?.target, HERB_ROUND.target);
  const base = picks <= 0 ? 0 : picks >= target ? (grand ? 3 : 2) : 1;
  const spiritBonus = grand ? (spirit >= 3 ? 3 : spirit >= 1 ? 2 : 0) : (spirit >= 3 ? 2 : spirit >= 1 ? 1 : 0);
  const herbs = base + spiritBonus;
  const gold = Math.min(grand ? 6 : 4, spirit * 2);
  if (picks <= 0) return { rewardable: false, herbs: 0, gold: 0, reason: "empty", base, spiritBonus };
  if (dailyLeft <= 0) return { rewardable: false, herbs, gold, reason: "daily_cap", base, spiritBonus };
  if (energy < energyCost) return { rewardable: false, herbs, gold, reason: "energy", base, spiritBonus };
  return { rewardable: true, herbs, gold, reason: "", base, spiritBonus };
}

/** 라운드 밖 자유 채집 1회 보상 (순수): 약초 1포기 (영초는 2포기) · 하루 회차 1회 사용. */
export function herbFreePickReward(opts = {}, kind = "common") {
  const dailyLeft = Math.max(0, Math.floor(finiteNum(opts.dailyLeft)));
  const herbs = kind === "spirit" ? 2 : 1;
  if (dailyLeft <= 0) return { rewardable: false, herbs: 0, gold: 0, reason: "daily_cap" };
  return { rewardable: true, herbs, gold: 0, reason: "" };
}

// ---------- 솟음 ----------
function pickSproutSlot(st, free, cfg) {
  if (!cfg.spreadWings) {
    // 되도록 앞 약초와 다른 밭에서 돋는다 (네 밭을 고루 돌아다니게)
    const otherBed = free.filter((sl) => sl.bed !== st.lastBed);
    const pool = otherBed.length ? otherBed : free;
    return pool[Math.min(pool.length - 1, Math.floor(draw(st) * pool.length))];
  }
  // 대형 농장: 동·서 두 날개를 번갈아 고른다 → 우물 곁을 가로질러 달리게 된다
  const wantWing = st.lastWing === "west" ? "east" : st.lastWing === "east" ? "west" : null;
  const tiers = [];
  if (wantWing) {
    tiers.push(free.filter((sl) => sl.side === wantWing && sl.bed !== st.lastBed));
    tiers.push(free.filter((sl) => sl.side === wantWing));
  }
  tiers.push(free.filter((sl) => sl.bed !== st.lastBed));
  tiers.push(free);
  for (const pool of tiers) {
    if (pool && pool.length) return pool[Math.min(pool.length - 1, Math.floor(draw(st) * pool.length))];
  }
  return free[0];
}

function spawnSprout(st, cond, slots, cfg) {
  if (!slots || !slots.length) return null;
  const used = new Set(st.sprouts.map((s) => s.slot));
  const free = slots.filter((sl) => !used.has(sl.slot));
  if (!free.length) return null;
  const at = pickSproutSlot(st, free, cfg);
  const rare = st.forceRare === true || draw(st) < cond.rareChance;
  const kind = rare ? "spirit" : "common";
  const ripeRange = kind === "spirit" ? cfg.spiritRipe : cfg.commonRipe;
  const ripeDur = round3(between(st, ripeRange));
  const sprout = {
    id: ++st.seq, slot: at.slot, bed: at.bed, x: at.x, z: at.z, kind,
    age: 0, stage: "sprouting", ripeDur,
    life: round3(cfg.sproutSec + ripeDur + cfg.wiltSec),
  };
  st.sprouts.push(sprout);
  st.lastBed = at.bed;
  if (at.side) st.lastWing = at.side;
  return sprout;
}

/**
 * 한 틱 전진 (순수 — 원본 불변).
 * ctx: { gameMin, weatherKind, lastRainGameMin, inGarden, slots }
 * 반환: { state, events } — events: spawn / stage / pick 계열 알림은 UI·시각 레이어가 읽는다.
 */
export function stepHerbGame(state, dt, ctx = {}) {
  const events = [];
  const d = finiteNum(dt);
  const src = state || createHerbState();
  if (d <= 0) return { state: src, events }; // 멈춤(메뉴·탭 전환): 아무것도 변하지 않는다
  const st = cloneState(src);
  const grand = ctx.grand != null ? !!ctx.grand : !!st.grand;
  st.grand = grand;
  const cfg = herbRoundConfig(grand);
  const lastRain = ctx.lastRainGameMin != null ? ctx.lastRainGameMin : st.lastRainGameMin;
  if (ctx.lastRainGameMin != null) st.lastRainGameMin = ctx.lastRainGameMin;
  const cond = herbCondition(ctx.gameMin ?? 0, ctx.weatherKind || "clear", lastRain);
  st.condition = cond;
  const slots = ctx.slots || [];

  if (!ctx.inGarden && !st.active) {
    // 마당을 벗어나면 자유 약초는 잠든다 (다시 들어오면 새로 돋는다 — 대형 농장은 들어서는 순간 6포기)
    const burst = cfg.freeBurst || 0;
    if (st.sprouts.length || st.burstLeft !== burst || st.nextSpawnIn || st.combo) {
      st.sprouts = []; st.burstLeft = burst; st.nextSpawnIn = 0; st.combo = 0;
    }
    return { state: st, events };
  }

  if (st.active) {
    st.elapsed = finiteNum(st.elapsed) + d;
    if (st.elapsed >= cfg.sec) {
      const summary = herbRoundSummary(st, "time");
      st.lastRound = summary;
      st.active = false; st.mode = "free";
      st.sprouts = []; st.burstLeft = 0; st.nextSpawnIn = 0.8; st.combo = 0; st.elapsed = 0;
      events.push({ type: "roundEnd", summary });
      return { state: st, events };
    }
  }

  // 1) 나이 먹이기 · 단계 전이 · 시든 약초 정리
  const alive = [];
  for (const s of st.sprouts) {
    const age = finiteNum(s.age) + d;
    const stage = herbStageOf(age, s.ripeDur, cfg.sproutSec, cfg.wiltSec);
    if (stage === "withered") {
      events.push({ type: "wither", id: s.id, slot: s.slot, bed: s.bed, kind: s.kind, x: s.x, z: s.z });
      if (st.combo) events.push({ type: "comboBreak", combo: st.combo });
      st.combo = 0; st.escaped = Math.floor(finiteNum(st.escaped)) + 1;
      continue;
    }
    const next = { ...s, age: round3(age), stage };
    if (stage !== s.stage) events.push({ type: "stage", id: s.id, stage, kind: s.kind, slot: s.slot });
    alive.push(next);
  }
  st.sprouts = alive;

  // 2) 새 약초 돋기
  const cap = st.active ? cfg.roundCap : cfg.freeCap;
  const gapRange = st.active ? cfg.roundGap : cfg.freeGap;
  if (st.sprouts.length < cap) {
    if (st.burstLeft > 0) {
      while (st.burstLeft > 0 && st.sprouts.length < cap) {
        const sp = spawnSprout(st, cond, slots, cfg);
        if (!sp) { st.burstLeft = 0; break; }
        st.burstLeft -= 1;
        events.push({ type: "spawn", id: sp.id, kind: sp.kind, bed: sp.bed, slot: sp.slot, x: sp.x, z: sp.z });
      }
      st.nextSpawnIn = between(st, gapRange);
    } else {
      st.nextSpawnIn = Math.max(0, finiteNum(st.nextSpawnIn) - d);
      if (st.nextSpawnIn <= 0) {
        const sp = spawnSprout(st, cond, slots, cfg);
        if (sp) {
          events.push({ type: "spawn", id: sp.id, kind: sp.kind, bed: sp.bed, slot: sp.slot, x: sp.x, z: sp.z });
          st.nextSpawnIn = between(st, gapRange);
        } else st.nextSpawnIn = 0.5;
      }
    }
  } else {
    st.nextSpawnIn = 0;
  }
  return { state: st, events };
}

// ---------- 채집(뽑기) ----------
/** (px,pz)에서 가장 가까운 뽑을 수 있는 약초 (기본 2.6m). */
export function herbTarget(state, px, pz, maxDist = HERB_ROUND.pickRadius) {
  let best = null;
  const x = finiteNum(px), z = finiteNum(pz);
  for (const s of state?.sprouts || []) {
    if (!herbPickable(s.stage)) continue;
    const dist = Math.hypot(s.x - x, s.z - z);
    if (dist > maxDist) continue;
    if (!best || dist < best.dist) best = { sprout: s, dist };
  }
  return best;
}

/**
 * 뽑기 (순수 — 원본 불변).
 * 성공: { ok:true, state, event, target:{id,kind,combo,x,z,bed} } · 연속 콤보 +1 · 라운드면 picked +1.
 * 실패: { ok:false, state, event:null, target:null }.
 */
export function pickHerb(state, px, pz, maxDist = HERB_ROUND.pickRadius) {
  const found = herbTarget(state, px, pz, maxDist);
  if (!found) return { ok: false, state, event: null, target: null };
  const st = cloneState(state);
  const s = found.sprout;
  st.sprouts = st.sprouts.filter((v) => v.id !== s.id);
  st.combo = Math.floor(finiteNum(st.combo)) + 1;
  st.bestCombo = Math.max(Math.floor(finiteNum(st.bestCombo)), st.combo);
  if (s.kind === "spirit") st.spiritPicks = Math.floor(finiteNum(st.spiritPicks)) + 1;
  else st.commonPicks = Math.floor(finiteNum(st.commonPicks)) + 1;
  if (st.active) st.picked = Math.floor(finiteNum(st.picked)) + 1;
  if (finiteNum(st.nextSpawnIn) <= 0) st.nextSpawnIn = 0.35 + draw(st) * 0.3;
  const seq = (st.lastPick?.seq || 0) + 1;
  st.lastPick = { seq, id: s.id, kind: s.kind, combo: st.combo, x: s.x, z: s.z, bed: s.bed,
    picked: st.picked, round: !!st.active };
  const event = {
    type: "pick", id: s.id, kind: s.kind, combo: st.combo, picked: st.picked,
    spiritPicks: st.spiritPicks, x: s.x, z: s.z, bed: s.bed, round: !!st.active,
  };
  return { ok: true, state: st, event, target: { id: s.id, kind: s.kind, combo: st.combo, x: s.x, z: s.z, bed: s.bed } };
}

// ---------- HUD 모델 ----------
/**
 * 살아 있는 영초까지의 칩 문구 (순수). 가까우면 "✨ 새벽 영초", 멀면 "✨ 동쪽 새벽 영초" / "✨ 서쪽 우후 영지".
 * 영초 자리가 마당 중심(cx)보다 동쪽이면 동쪽, 서쪽이면 서쪽.
 */
export function herbSpiritHint(state, px, pz, cx, cz, nearDist = 6) {
  const live = (state?.sprouts || []).filter((s) => s.kind === "spirit");
  if (!live.length) return "";
  let best = null, bd = Infinity;
  for (const s of live) {
    const d = Math.hypot(s.x - finiteNum(px), s.z - finiteNum(pz));
    if (d < bd) { bd = d; best = s; }
  }
  const cond = state.condition || herbCondition(0, "clear", null);
  const nm = cond.spiritName || "영초";
  if (bd <= nearDist) return `✨ ${nm}`;
  const dir = best.x >= finiteNum(cx) ? "동쪽" : "서쪽";
  return `✨ ${dir} ${nm}`;
}

/** 라운드 중 미니 HUD 필 문구 (순수): { text, chip, remaining, picked, target, combo }. */
export function herbHudModel(state, opts = {}) {
  if (!state || !state.active) return null;
  const cfg = herbRoundConfig(state.grand);
  const remaining = herbRemainingSec(state);
  const picked = Math.max(0, Math.floor(finiteNum(state.picked)));
  const combo = Math.max(0, Math.floor(finiteNum(state.combo)));
  const text = `🌿 채집 ${Math.min(picked, 999)}/${cfg.target} · ${remaining.toFixed(1)}s · 연속 ×${combo}`;
  const cond = state.condition || herbCondition(0, "clear", null);
  const spiritLive = (state.sprouts || []).some((s) => s.kind === "spirit");
  const hasPos = opts && [opts.px, opts.pz, opts.cx, opts.cz].every((v) => typeof v === "number" && Number.isFinite(v));
  let chip;
  if (hasPos) {
    const hint = herbSpiritHint(state, opts.px, opts.pz, opts.cx, opts.cz);
    chip = hint || (cond.spiritKind !== "common" ? `✨ ${cond.spiritName}` : "");
  } else {
    chip = cond.spiritKind !== "common" || spiritLive ? `✨ ${cond.spiritName}` : "";
  }
  return { text, chip, remaining, picked, target: cfg.target, combo };
}

