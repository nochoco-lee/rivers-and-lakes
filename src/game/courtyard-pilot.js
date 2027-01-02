// courtyard-pilot.js — 거점 생활키트 상호작용 (2026-12-29 거점 생활키트 1차: 소림·항주)
// 규칙 수치는 courtyard-rules.js(순수 함수)에 두고, 여기서는 S/토스트/사운드와 연결한다.
// 진입점: actions.tryInteract() → tryCourtyardStationInteract / courtyardNpcMenuOptions.
import { M, S, effMaxHp, effMaxQi } from "./state.js";
import { FATIGUE_RELIEF, relievePlayerFatigue } from "./vitality-rules.js";
import { showInfoCard, toast } from "./ui.js";
import { $ } from "./dom.js";
import { playSfx } from "./audio.js";
import { heightText } from "./distance.js";
import { spawnHit } from "./combat-fx.js";
import { applyMartialGain, martialArtById, martialState } from "./martial.js";
import { itemCount, itemDefById, grantItem, removeItem } from "./economy.js";
import {
  MARKET_BUN, TEA_REST_CAP, HERB_GATHER_CAP, HERB_GATHER_COST, HERB_BREW_CAP, CURIO_COST, HERB_BREW_RECIPES,
  ARCHERY_SHOT_CAP, PLUM_RUN_CAP, STELE_COMPREHEND_CAP, PRAY_CAP, BLESSINGS, STELE_CLUES,
  COURTYARD_RUMOR_ROLES, FORTUNE_INSIGHT_BONUS,
  courtyardRumorLine, courtyardRumorTier, curioDrawOutcome, curioDrawPlan,
  emptyCourtyardState, goMatchOutcome, goMatchPlan, herbBrewPlan, herbGatherPlan, marketFoodPlan,
  dayCount, recordCourtyardUse, sanitizeCourtyardState, teaRestPlan,
  activeBlessing, archeryAimOffset, archeryArrowRing, archeryRoundOutcome, archeryShotPlan, plumRunPlan, plumRunBest, plumSkyBest,
  prayPlan, recordArcheryShot, recordPlumRun, recordPray, recordSteleComprehend,
  steleComprehendOutcome, steleComprehendPlan,
  plumClimbFinishPlan, recordPlumClimbFinish,
} from "./courtyard-rules.js";
import { idleClimbState, startClimbRun, stepClimbRun, climbNextHint, climbShortfallMessage, PLUM_CLIMB_POLES, PLUM_CLIMB_HEIGHT } from "./plum-climb.js";
import { currentLightnessProfile } from "./rules.js";
import {
  HERB_ROUND, createHerbState, startHerbRound, cancelHerbRound, stepHerbGame, pickHerb,
  herbStageOf, herbRoundSummary, herbRoundReward, herbFreePickReward, herbHudModel, herbRemainingSec,
  herbCondition, recordHerbBest, isHerbGameHub, herbRoundConfig,
} from "./herb-gathering.js";

/** S.courtyard (세이브 포함) — 없으면 빈 상태로 만든다. */
export function courtyardState() {
  if (!S.courtyard || typeof S.courtyard !== "object") S.courtyard = emptyCourtyardState();
  return S.courtyard;
}

function focusArtId() {
  const st = martialState();
  const learned = st.learned || {};
  if (st.focus && learned[st.focus]) return st.focus;
  for (const id of st.active || []) if (learned[id]) return id;
  return Object.keys(learned)[0] || null;
}

const HERB_FLAVOR = {
  shaolin: "소림 본초원에서 백출·황기를 캤다. 이슬이 잎에 맺혀 있다.",
  hangzhou: "항주 약재 마당에서 약초를 캤다. 서호 안개 냄새가 난다.",
  luoyang: "낙양 본초원에서 모란 뿌리와 백출을 캤다. 낙수 물기운이 배어 있다.",
  kaifeng: "개봉 약재원에서 변하 자락의 약초를 캤다. 흙내음이 구수하다.",
  suzhou: "소주 본초원에서 태호 물기를 먹은 약초를 캤다. 수향 안개 냄새가 난다.",
  yangzhou: "양주 본초원에서 수서호 버들 그늘의 약초를 캤다. 물빛 향이 스친다.",
  nanjing: "금릉 약재원에서 자금산 자락의 약초를 캤다. 오동나무 향이 은은하다.",
  wuhan: "한양 약재 마당에서 장강 물기운 먹은 약초를 캤다. 강바람이 시원하다.",
  chongqing: "파촉 본초원에서 안개 낀 산성 자락의 약초를 캤다. 흙내음이 진하다.",
  jinan: "제남 약재원에서 표돌천 물기운 먹은 약초를 캤다. 샘바람이 맑다.",
  default: "약초밭에서 약초를 캤다.",
};
const BREW_FLAVOR = {
  shaolin: "연단로의 불씨에 놋솥이 보글댄다.",
  hangzhou: "약탕기가 뽀얀 김을 내뿜는다.",
  luoyang: "본초원 연단로의 불씨에 놋솥이 보글댄다. 모란 향이 은은하다.",
  kaifeng: "약재원 연단로에서 약탕기가 뿌연 김을 내뿜는다.",
  suzhou: "소주 본초원 연단로 옆으로 수향 물안개가 스친다.",
  yangzhou: "양주 본초원 연단로에 버들 향이 채입니다. 놋솥이 보글댄다.",
  nanjing: "금릉 약재원 연단로의 불씨에 놋솥이 보글댄다. 주홍 기와 그림자가 진하다.",
  wuhan: "한양 약재 마당 연단로에서 약탕기가 강바람을 머금은 김을 낸다.",
  chongqing: "파촉 본초원 연단로의 불씨에 안개가 스쳐 놋솥이 보글댄다.",
  jinan: "제남 약재원 연단로의 불씨에 놋솥이 보글댄다. 샘물 향이 돌았다.",
  default: "약을 달였다.",
};
const TEA_FLAVOR = {
  shaolin: "다선정 지붕 아래, 계곡물로 우린 차 향이 사방에 퍼진다.",
  hangzhou: "서호 다관에 물빛 같은 차가 따라진다.",
  luoyang: "모란 다관 지붕 아래, 낙수 물로 우린 차 향이 사방에 퍼진다.",
  kaifeng: "청명 다루에 변하 물빛 같은 차가 따라진다.",
  suzhou: "고소 노천 다관에 한산 안개를 담은 차가 따라진다.",
  yangzhou: "수서호 다관 정자에 물빛 같은 차가 따라진다.",
  nanjing: "진회 다루에 진회하 달빛을 담은 차가 따라진다.",
  wuhan: "황학 다정 지붕 아래, 장강 물결 같은 차 향이 퍼진다.",
  chongqing: "협곡 다관에 가릉강 안개를 담은 차가 따라진다.",
  jinan: "표돌 다관에 천하제일천 물로 우린 차가 따라진다.",
  default: "차 한 잔에 마음이 가라앉는다.",
};
const GO_FLAVOR = {
  shaolin: {
    win: ["흑을 몰아 대마를 잡았다.", "한 수 물러서서 두 칸을 얻었다.", "귀머리에서 한 집을 살려 이겼다.", "패착을 짚어 내고 반집 승을 거뒀다."],
    loss: ["대마가 끊겨 한 집이 모자랐다.", "끝내기에서 한 수가 어긋났다.", "패착 하나로 판이 기울었다.", "집이 모자라 석 점 차로 졌다."],
  },
  hangzhou: {
    win: ["포석을 넓게 깔아 판을 쥐었다.", "수상전에서 한 수 앞서 이겼다.", "상변을 지켜 내고 반집 승을 챙겼다.", "묘수 한 수로 판을 뒤집었다."],
    loss: ["중앙 대마를 잃고 말았다.", "끝내기에서 반집에 눈물을 삼켰다.", "수읽기가 한 수 짧았다.", "패를 감수했지만 판이 뒤집히지 않았다."],
  },
  luoyang: {
    win: ["모란 아래 바둑판에서 대마를 잡았다.", "동도 기객의 책을 읽은 듯 한 수 앞서 갔다.", "중앙을 넓게 깔아 판을 쥐었다.", "귀머리 묘수로 반집 승을 챙겼다."],
    loss: ["모란 향에 속아 한 수가 어긋났다.", "동도 기객의 실수를 놓쳤다.", "상변을 지키다 집이 모자랐다.", "끝내기에서 한 집 차로 졌다."],
  },
  kaifeng: {
    win: ["변하 물결처럼 넓게 깔아 이겼다.", "청명 다루의 기풍대로 한 수 앞서 갔다.", "포석에서 판을 쥐고 끝까지 지켰다.", "묘수 한 수로 판을 뒤집었다."],
    loss: ["변수 물길을 놓쳐 대마가 끊겼다.", "청명 다루 기객의 수읽기에 밀렸다.", "끝내기에서 반집에 눈물을 삼켰다.", "패를 감수했지만 판이 뒤집히지 않았다."],
  },
  suzhou: {
    win: ["수향의 물길처럼 부드럽게 판을 이끌어 이겼다.", "고소 다관의 기풍대로 한 수 앞서 갔다.", "상변을 지켜 내고 반집 승을 챙겼다.", "수상전에서 한 수 앞서 이겼다."],
    loss: ["수향 안개에 속아 대마를 잃었다.", "고소 다관 기객의 수읽기에 밀렸다.", "수읽기가 한 수 짧았다.", "끝내기에서 반집 차로 졌다."],
  },
  yangzhou: {
    win: ["수서호 버들처럼 유연하게 판을 이끌어 이겼다.", "이십사교 달 아래 두는 기풍대로 한 수 앞서 갔다.", "염상의 셈을 읽어 내고 반집 승을 챙겼다.", "상변을 지켜 내고 끝까지 판을 쥐었다."],
    loss: ["수서호 물안개에 속아 한 수가 어긋났다.", "이십사교 기객의 수읽기에 밀렸다.", "염상의 셈을 놓쳐 집이 모자랐다.", "끝내기에서 반집에 눈물을 삼켰다."],
  },
  nanjing: {
    win: ["금릉 황성 아래 바둑판에서 대마를 잡았다.", "육조의 달을 등에 지고 한 수 앞서 갔다.", "자금산 구름처럼 넓게 깔아 판을 쥐었다.", "귀머리 묘수로 반집 승을 챙겼다."],
    loss: ["진회하 물안개에 속아 대마가 끊겼다.", "육조 기객의 수읽기에 밀렸다.", "상변을 지키다 집이 모자랐다.", "끝내기에서 한 집 차로 졌다."],
  },
  wuhan: {
    win: ["장강 물결처럼 넓게 깔아 판을 쥐었다.", "황학루 아래 기풍대로 한 수 앞서 갔다.", "삼진회두 물길을 읽어 내고 반집 승을 챙겼다.", "중앙 수상전에서 한 수 앞서 이겼다."],
    loss: ["장강 물살을 놓쳐 대마가 끊겼다.", "황학 다정 기객의 수읽기에 밀렸다.", "끝내기에서 반집에 눈물을 삼켰다.", "패를 감수했지만 판이 뒤집히지 않았다."],
  },
  chongqing: {
    win: ["안개 낀 산성에서 대마를 잡아 내고 판을 쥐었다.", "협곡 다관의 기풍대로 한 수 앞서 갔다.", "조천문 망루처럼 높게 깔아 판을 이끌었다.", "귀머리 묘수로 반집 승을 챙겼다."],
    loss: ["안개에 속아 한 수가 어긋났다.", "협곡 다관 기객의 수읽기에 밀렸다.", "계단처럼 오르던 판이 한 수 모자랐다.", "끝내기에서 한 집 차로 졌다."],
  },
  jinan: {
    win: ["표돌천 물줄기처럼 곧게 밀어 판을 쥐었다.", "대명호 버들 아래 기풍대로 한 수 앞서 갔다.", "산동 기객의 기풍을 읽고 반집 승을 챙겼다.", "중앙 수상전에서 한 수 앞서 이겼다."],
    loss: ["표돌천 물살에 속아 대마가 끊겼다.", "대명 시전 기객의 수읽기에 밀렸다.", "수읽기가 한 수 짧았다.", "끝내기에서 반집 차로 졌다."],
  },
};
const CURIO_CLUES = [
  "오래된 기보 조각에는 '제갈세가 팔진'이라 적혀 있다 — 무공의 결이 문득 잡힌다.",
  "찢긴 쪽지에는 '하북팽가 창결(槍訣)의 첫 구절'이 보인다 — 손끝이 저절로 움직인다.",
  "낡은 은패 뒤편에 '남궁세가 청운검'의 자세가 새겨져 있다 — 눈앞이 환해진다.",
  "신비한 잔편에서 맑은 울림이 난다 — 하오문 소식통이 감춰 둔 무공 단서 같다.",
];

// ---------- 약초 채집 ----------
export function doHerbGather(st) {
  const p = S.player, hubId = S.locationId;
  const plan = herbGatherPlan(courtyardState(), hubId, S.gameMin, p.qi);
  if (!plan.ok) { toast(`🌿 ${plan.reason}`, 3200); return false; }
  p.qi = Math.max(0, p.qi - plan.cost.energy);
  S.gameMin += plan.cost.gameMin;
  p.meditating = false;
  S.courtyard = recordCourtyardUse(courtyardState(), "herb", hubId, S.gameMin);
  grantItem("herb", plan.yield);
  playSfx("swing", 0.7);
  if (st) spawnHit({ x: st.x, y: 0.9, z: st.z }, 0x8ad06a);
  const def = itemDefById("herb");
  const flavor = HERB_FLAVOR[hubId] || HERB_FLAVOR.default;
  toast(`🌿 ${flavor} ${def ? `${def.icon}${def.name} +${plan.yield}` : "약초 +1"} (소지 ${itemCount(S.inventory || {}, "herb")}개) · 오늘 ${plan.count + 1}/${plan.cap}회`, 4200);
  return true;
}

// ---------- 탕약·환약 조제 ----------
export function doHerbBrew(recipeId) {
  const p = S.player, hubId = S.locationId;
  const plan = herbBrewPlan(courtyardState(), hubId, S.gameMin, itemCount(S.inventory || {}, "herb"), p.gold, recipeId);
  if (!plan.ok) { toast(`⚗ ${plan.reason}`, 3200); return false; }
  const r = plan.recipe;
  const next = removeItem(S.inventory || {}, "herb", r.herbCost);
  if (!next) { toast("⚗ 약초가 부족하다", 3000); return false; }
  S.inventory = next;
  if (r.gold > 0) { p.gold = Math.max(0, p.gold - r.gold); playSfx("coin"); }
  S.gameMin += r.gameMin;
  p.meditating = false;
  S.courtyard = recordCourtyardUse(courtyardState(), "brew", hubId, S.gameMin);
  grantItem(r.id, 1);
  playSfx("uiClick");
  const def = itemDefById(r.id);
  const flavor = BREW_FLAVOR[hubId] || BREW_FLAVOR.default;
  toast(`⚗ ${flavor} ${def ? `${def.icon}${def.name}` : r.name}을(를) 지었다${r.gold ? ` (은화 ${r.gold}냥 들었다)` : ""} (소지 ${itemCount(S.inventory || {}, r.id)}개) · 오늘 ${plan.count + 1}/${plan.cap}회`, 4200);
  return true;
}

// ---------- 차 마시며 휴식 ----------
export function doTeaRest(style) {
  const p = S.player, hubId = S.locationId;
  const sty = style || (S.courtyardStations || []).find((s) => s.kind === "tea_table" && s.hubId === hubId)?.style || "jiangnan";
  const plan = teaRestPlan(courtyardState(), hubId, sty, S.gameMin, p.gold, p.hp, p.qi, effMaxHp(), effMaxQi());
  if (!plan.ok) { toast(`🍵 ${plan.reason}`, 3200); return false; }
  if (plan.cost.gold > 0) { p.gold = Math.max(0, p.gold - plan.cost.gold); playSfx("coin"); }
  S.gameMin += plan.cost.gameMin;
  p.hp = plan.hpAfter; p.qi = plan.energyAfter; p.meditating = false;
  relievePlayerFatigue(p, FATIGUE_RELIEF.tea); // 로드맵 24절: 차 휴식은 피로를 일부만 덜어 낸다 (-20)
  S.courtyard = recordCourtyardUse(courtyardState(), "tea", hubId, S.gameMin);
  playSfx("sectBell", 0.5);
  const flavor = TEA_FLAVOR[hubId] || TEA_FLAVOR.default;
  toast(`🍵 ${flavor} 체력 +${plan.hpGain} · 내공 +${plan.energyGain} · 피로 -${FATIGUE_RELIEF.tea}${plan.cost.gold ? ` (${plan.cost.gold}냥)` : " (무료)"} · 오늘 ${plan.count + 1}/${plan.cap}회`, 4200);
  return true;
}

// ---------- 바둑 한 수 ----------
export function doGoMatch() {
  const p = S.player, hubId = S.locationId;
  const plan = goMatchPlan(courtyardState(), hubId, S.gameMin);
  if (!plan.ok) { toast(`♟ ${plan.reason}`, 3200); return null; }
  const out = goMatchOutcome(courtyardState(), hubId, S.gameMin);
  S.gameMin += plan.cost.gameMin;
  S.courtyard = recordCourtyardUse(courtyardState(), "go", hubId, S.gameMin);
  if (out.gold > 0) p.gold += out.gold;
  let insight = 0, artName = "";
  const artId = focusArtId();
  if (artId && martialArtById(artId)) {
    const r = applyMartialGain(artId, out.xp, "teacher", "courtyard_go");
    if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
  }
  playSfx(out.win ? "hit" : "uiClick", 0.8);
  const fl = GO_FLAVOR[hubId] || GO_FLAVOR.shaolin;
  const lines = out.win ? fl.win : fl.loss;
  const line = lines[out.lineIndex % lines.length];
  const tail = insight > 0 ? `${artName} 통찰 +${insight}` : (artId ? "통찰 +0" : "익힌 무공이 없어 통찰은 쌓이지 않았다");
  toast(`♟ ${out.win ? "바둑 승리! " : "바둑 패배… "}${line} ${out.gold ? `은화 +${out.gold}냥 · ` : ""}${tail} (오늘 ${plan.count + 1}/${plan.cap}판)`, 4800);
  return out;
}

// ---------- 저잣거리 만두·든든한 끼 ----------
export function doBuyBun() {
  const p = S.player, hubId = S.locationId;
  const plan = marketFoodPlan(courtyardState(), hubId, S.gameMin, p.gold, "bun");
  if (!plan.ok) { toast(`🥟 ${plan.reason}`, 3000); return false; }
  p.gold -= plan.cost; p.meditating = false;
  p.satietyUntil = S.gameMin + plan.satietyMin;
  p.hp = Math.min(effMaxHp(), p.hp + plan.hpGain);
  S.courtyard = recordCourtyardUse(courtyardState(), "food", hubId, S.gameMin);
  playSfx("coin");
  toast(`🥟 뜨끈한 만두 한 접시 (${plan.cost}냥). 체력 +${plan.hpGain}, 포만감(최대 체력 +20) 3시간 · 오늘 ${plan.count + 1}/${plan.cap}접시`, 3600);
  return true;
}
export function doHeartyMeal() {
  const p = S.player;
  const cost = 15;
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return false; }
  p.gold -= cost; p.meditating = false;
  playSfx("coin");
  p.satietyUntil = S.gameMin + 6 * 60;
  p.hp = Math.min(effMaxHp(), p.hp + 40);
  toast("🍚 뜨끈한 우육면 한 그릇. 체력 +40, 포만감(최대 체력 +20) 6시간", 3400);
  return true;
}

// ---------- 골동품·잔편 뽑기 ----------
export function doCurioDraw() {
  const p = S.player, hubId = S.locationId;
  const plan = curioDrawPlan(courtyardState(), hubId, S.gameMin, p.gold);
  if (!plan.ok) { toast(`🏮 ${plan.reason}`, 3200); return null; }
  const out = curioDrawOutcome(hubId, S.gameMin);
  p.gold -= plan.cost;
  S.gameMin += 5;
  p.meditating = false;
  S.courtyard = recordCourtyardUse(courtyardState(), "curio", hubId, S.gameMin);
  playSfx("coin");
  if (out.kind === "silver") {
    p.gold += out.gold;
    toast(`🏮 상자를 여니 낡은 은괴가 나왔다! 은화 +${out.gold}냥 (상자값 ${plan.cost}냥) — 금화 ${p.gold}냥`, 4400);
  } else if (out.kind === "herb") {
    grantItem("herb", out.count);
    toast(`🏮 상자 속엔 말라붙은 약초 다발… 약초 +${out.count}개 (소지 ${itemCount(S.inventory || {}, "herb")}개)`, 4200);
  } else if (out.kind === "medicine") {
    grantItem(out.item, out.count);
    const d = itemDefById(out.item);
    toast(`🏮 상자 속엔 ${d ? `${d.icon}${d.name}` : out.item}! (소지 ${itemCount(S.inventory || {}, out.item)}개)`, 4200);
  } else {
    let insight = 0, artName = "";
    const artId = focusArtId();
    if (artId && martialArtById(artId)) {
      const r = applyMartialGain(artId, out.xp, "manual", "courtyard_curio");
      if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
    }
    playSfx("rankUp", 0.6);
    const clue = CURIO_CLUES[out.clueIndex % CURIO_CLUES.length];
    toast(`🏮 ${clue} ${insight > 0 ? `${artName} 통찰 +${insight}` : "…무공을 익히면 이 단서가 통찰로 이어진다"}`, 5600);
  }
  return out;
}

// ---------- Kit 4-A: 매화장 완주 도전 (경공 수련) ----------
const PLUM_FLAVOR = {
  shaolin: [
    "매화장 여덟 기둥을 차례로 밟고 건넜다 — 발끝이 바람을 밟는다.",
    "도약마다 기둥이 울린다. 마지막 한 기둥, 몸이 절로 솟았다.",
    "허리를 접어 뛰니 기둥이 길이 되어 이어졌다.",
    "숨을 고르고 내딛자 여덟 기둥이 한 걸음처럼 지나갔다.",
  ],
  hangzhou: [
    "매화장 기둥 여덟 개를 물 위 매화잎처럼 밟고 지나왔다.",
    "구경꾼이 숨을 죽였다 — 마지막 도약이 유난히 가벼웠다.",
    "사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 바람이 손에 잡혔다.",
  ],
  luoyang: [
    "낙수 매화장 여덟 기둥을 모란잎처럼 밟고 건넜다.",
    "궁도 사대 쪽에서 박수가 터졌다. 낙수 바람이 등 뒤를 밀었다.",
    "허리를 접어 뛰니 기둥이 길이 되어 이어졌다.",
    "마지막 도약이 어찌나 가벼웠던지 발끝이 바람을 밟았다.",
  ],
  kaifeng: [
    "대송 매화장 여덟 기둥을 철탑 그림자처럼 밟고 건넜다.",
    "도약마다 기둥이 울린다 — 변하 바람이 등 뒤를 밀었다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "숨을 고르고 내딛자 여덟 기둥이 한 걸음처럼 지나갔다.",
  ],
  suzhou: [
    "소주 매화장 기둥 여덟 개를 물 위 매화잎처럼 밟고 지나왔다.",
    "수향 안개 속에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 강남 바람이 손에 잡혔다.",
  ],
  yangzhou: [
    "양주 매화장 여덟 기둥을 버들가지처럼 가볍게 밟고 건넜다.",
    "수서호 물안개 속에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 운하 바람이 손에 잡혔다.",
  ],
  nanjing: [
    "자금 매화장 여덟 기둥을 주홍 기와 그림자처럼 밟고 건넜다.",
    "금릉 안개 속에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 진회하 바람이 손에 잡혔다.",
  ],
  wuhan: [
    "무창 매화장 여덟 기둥을 장강 물결처럼 밟고 건넜다.",
    "황학루 아래 안개 속에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 한수 바람이 손에 잡혔다.",
  ],
  chongqing: [
    "파촉 매화장 여덟 기둥을 산성 계단처럼 밟고 건넜다.",
    "가릉강 안개 속에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 협곡 바람이 손에 잡혔다.",
  ],
  jinan: [
    "제남 매화장 여덟 기둥을 표돌천 물줄기처럼 밟고 건넜다.",
    "대명호 버들 그늘에서 마지막 도약이 유난히 가벼웠다.",
    "궁도 사대 쪽에서 박수가 터졌다. 여덟 기둥을 한 번도 멈추지 않았다.",
    "허리를 접어 뛰자 기둥 사이 산동 바람이 손에 잡혔다.",
  ],
};
function fmtSec(ms) { return `${(Math.max(0, ms) / 1000).toFixed(1)}초`; }
/** 지금 유효한 무운의 기원이면 통찰 보너스 (+2). */
export function fortuneBonus(state = courtyardState(), gameMin = S.gameMin) {
  const b = activeBlessing(state, gameMin);
  return b && b.kind === "fortune" ? FORTUNE_INSIGHT_BONUS : 0;
}

export function doPlumRun(st) {
  // 전 거점 공통: 메뉴 선택은 도전 시작일 뿐, 완주·기록·보상은 실제 기둥을 밟아야 생긴다.
  return startPlumClimbAtStation();
}

// ---------- Kit 4-A: 전 거점 실제 매화장 코스 (plum-climb.js) ----------
// 상태 S.plumClimb: { active, elapsedMs, current, reached, via } — 세이브하지 않는 런타임.
// 코스 좌표 M.plumClimbCourse: courtyard-kits.buildCourtyard가 소림 매화장에 세울 때 등록.
function fmtClimbClock(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(2).padStart(5, "0")}s`;
}
const PLUM_CLIMB_TOTAL = PLUM_CLIMB_POLES.length; // 24

/** 매화장 코스 안 바닥 낙하인가 — 이 안에서는 낙하 체력 피해가 없다. */
export function plumClimbLandingSafe(x, z) {
  const course = M.plumClimbCourse;
  if (!course || course.hubId !== S.locationId || S.wilderness) return false;
  return Math.hypot(x - course.cx, z - course.cz) <= course.safeRadius;
}

/** 지점 상호작용 "매화장 등반 도전": 타이머 시작(1번 기둥에 바로 내려앉는 것도 무료 자유 등반). */
export function startPlumClimbAtStation() {
  const course = M.plumClimbCourse;
  if (!course || course.hubId !== S.locationId) {
    toast("🪵 여기에는 매화장 등반 코스가 없다", 2400);
    return false;
  }
  const N = course.poles.length;
  if (S.plumClimb && S.plumClimb.active) {
    const k = Math.min(N, Math.max(0, S.plumClimb.reached + 1));
    toast(`🪵 매화장 등반이 진행 중이다 — ${k}/${N} 기둥 · ${fmtClimbClock(S.plumClimb.elapsedMs)}`, 2200);
    return true;
  }
  S.plumClimb = startClimbRun(S.plumClimb, "station");
  S.player.meditating = false;
  playSfx("uiClick", 0.7);
  const best = plumRunBest(courtyardState(), course.hubId);
  const skyBest = plumSkyBest(courtyardState(), course.hubId);
  const bestTxt = `${best > 0 ? ` · 최고 ${fmtSec(best)}` : ""}${skyBest > 0 ? ` · 천상 최고 ${fmtSec(skyBest)}` : ""}`;
  toast(course.climb
    ? `🪵 매화장 등반 시작! 도약(Shift·도약 버튼)으로 1번 기둥부터 차례로 밟아라 — 8번 범인 승종(${heightText(4.45)}) · 24번 천상 현경 승종(${heightText(PLUM_CLIMB_HEIGHT)})${bestTxt}`
    : `🪵 매화장 도전 시작! 도약(Shift·도약 버튼)으로 1번부터 ${N}번 기둥까지 차례로 밟아라${bestTxt}`, 4600);
  return true;
}

/** 진행 중인 등반 중단 (HUD 필의 중단 버튼). */
export function cancelPlumClimb() {
  if (!S.plumClimb || !S.plumClimb.active) return false;
  S.plumClimb = idleClimbState();
  toast("🪵 매화장 등반을 중단했다", 1800);
  return true;
}

/** 실제 등반 완주: 측정된 시간(ms) 그대로 최고 기록 · 하루 상한 안에서는 기존 통찰 보상.
 * tier 0 = 8번 기둥 범인 승종(동종 · 범인 기록) / tier 8 = 24번 기둥 천상 현경 승종(성광 종 · 천상 기록). */
function finishPlumClimb(ms, course, tier = 0) {
  const p = S.player, hubId = course.hubId;
  const state = courtyardState();
  const out = plumClimbFinishPlan(state, hubId, S.gameMin, p.qi, ms, { tier });
  const bonus = fortuneBonus(state, S.gameMin);
  let insight = 0, artName = "";
  if (out.reward) {
    p.qi = Math.max(0, p.qi - out.cost.energy);
    S.gameMin += out.cost.gameMin;
    p.meditating = false;
    S.courtyard = recordPlumClimbFinish(state, hubId, S.gameMin, out);
    const artId = focusArtId();
    if (artId && martialArtById(artId)) {
      const r = applyMartialGain(artId, out.xp + bonus, "teacher", "courtyard_plum");
      if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
    }
  } else {
    S.courtyard = recordPlumClimbFinish(state, hubId, S.gameMin, out);
  }
  playSfx("sectBell", 0.9);
  playSfx("rankUp", 0.5);
  const sky = tier >= 8;
  const bell = sky ? course.bell : course.tierBell;
  const lastPole = course.poles[course.poles.length - 1];
  const fxPoint = bell || { x: lastPole.x, y: lastPole.h + 0.35, z: lastPole.z };
  if (M.plumClimbFx) {
    if (sky) M.plumClimbFx.chimeT = 1; else M.plumClimbFx.tierChimeT = 1; // 승종별 금빛 충격 링
  }
  spawnHit({ x: fxPoint.x, y: fxPoint.y, z: fxPoint.z }, sky ? 0xfff3c4 : 0xffd75e);
  spawnHit({ x: fxPoint.x, y: fxPoint.y + 0.25, z: fxPoint.z }, 0xfff3b0);
  const timeLabel = `${out.newBest ? "🏆 신기록! " : ""}${fmtSec(out.ms)} (최고 ${fmtSec(out.best)})`;
  let tail;
  if (out.reward) {
    tail = insight > 0
      ? `${artName} 통찰 +${insight}${bonus ? ` (무운의 기원 +${bonus})` : ""} · 오늘 ${out.count + 1}/${out.cap}회`
      : `오늘 ${out.count + 1}/${out.cap}회`;
  } else if (out.reason === "daily_cap") {
    tail = "오늘 보상은 다 받았다 — 최고 기록 도전은 계속!";
  } else {
    tail = "내공이 모자라 통찰 보상은 없다 — 기록은 저장!";
  }
  // 검수 모드(?test=1)에서는 캡처 사이에 토스트가 사라지지 않게 길게 유지한다.
  const fl = PLUM_FLAVOR[hubId] || PLUM_FLAVOR.shaolin;
  const flavor = fl[Math.floor(out.ms / 1000) % fl.length];
  const head = sky
    ? `🪵 매화장 천상 현경 승종 — ${timeLabel} · 24기둥 하늘 나선 정복!`
    : course.climb
      ? `🪵 매화장 범인 승종 — ${timeLabel} · 8기둥 완주!`
      : `🪵 매화장 완주 — ${timeLabel} · ${flavor}`;
  toast(`${head} · ${tail}`, S.testMode ? 900000 : 5600);
  return out;
}

function handleClimbEvent(ev, course) {
  const N = course.poles.length;
  if (ev.type === "started") {
    playSfx("leap", 0.5);
    toast(course.climb ? "🪵 매화장 등반 시작! 기둥을 차례로 밟아 8번 범인 승종을 울려라" : `🪵 매화장 도전 시작! 1번부터 ${N}번 기둥까지 차례로 밟아라`, 2200);
  } else if (ev.type === "progress") {
    const pole = course.poles[ev.index];
    if (pole) spawnHit({ x: pole.x, y: pole.h + 0.35, z: pole.z },
      ev.index === N - 1 ? 0xfff3c4 : (pole.sky ? 0xa8d8ff : 0xf3a6c0));
    if (ev.index === course.tierBellIndex) toast("🔔 8번 발판! 범인 승종(동종)을 터치하라 — 더 오르려면 하늘 기둥으로", 2400);
    if (ev.index === N - 1) toast("🔔 천상 24번 발판! 성광 승종을 터치하라", 2400);
  } else if (ev.type === "tierBell") {
    if (M.plumClimbFx) M.plumClimbFx.tierChimeT = 1;
    spawnHit({ x: course.tierBell.x, y: course.tierBell.y, z: course.tierBell.z }, 0xffd75e);
    playSfx("sectBell", 0.7);
    toast("🔔 범인 승종(동종)을 울렸다 — 하늘 나선이 열린다! 계속 오르자", 2600);
  } else if (ev.type === "skipped") {
    toast(`🪵 앞 기둥을 먼저 밟아야 한다 — 다음은 ${Math.min(N, ev.reached + 2)}번 기둥`, 2200);
  } else if (ev.type === "fell") {
    toast("앗! 바닥에 내려왔어요 — 시발점이나 1번 기둥부터 다시!", 2400);
  } else if (ev.type === "finished") {
    finishPlumClimb(ev.ms, course, ev.tier || 0);
  }
}

/** sim.step(dt)가 매 틱 호출: 착지 판정·타이머·낙하 초기화·두 승종 완주를 진행한다. */
export function updatePlumClimb(dt) {
  const p = S.player;
  const course = M.plumClimbCourse;
  if (!course || course.hubId !== S.locationId || S.wilderness) {
    if (S.plumClimb && S.plumClimb.active) S.plumClimb = idleClimbState();
    return;
  }
  const tier = currentLightnessProfile().majorIndex;
  const run = S.plumClimb || idleClimbState();
  const inZone = Math.hypot(p.pos.x - course.cx, p.pos.z - course.cz) <= course.safeRadius;
  const res = stepClimbRun(run, {
    dtMs: dt * 1000,
    grounded: p.vy === 0 && !p.downed,
    downed: !!p.downed,
    x: p.pos.x, y: p.pos.y, z: p.pos.z, tier,
    onFloor: p.vy === 0 && p.pos.y <= course.baseY + 0.15,
    inZone, poles: course.poles, bell: course.bell, tierBell: course.tierBell, sequential: !!course.sequential,
  });
  S.plumClimb = res.run;
  for (const ev of res.events) handleClimbEvent(ev, course);
  // 다음 기둥에 닿지 못하고 떨어지는 중 → 잠금이 아니라 '높이·거리가 모자란다'는 순수 물리 안내 (2.5초 쿨다운).
  // 이번 도약의 실제 정점(p.airPeakY)이 기둥 윗면 - 착지 여유(0.55m)에 못 미쳤고, 기둥 바로 곁에서 뛰어올랐을 때만.
  if (S.plumClimbGateT > 0) S.plumClimbGateT = Math.max(0, S.plumClimbGateT - dt);
  if (course.climb && !p.downed && p.vy < 0 && inZone && p.airPeakY != null) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < course.poles.length; i++) {
      const pole = course.poles[i];
      const dx = Math.max(0, Math.abs(p.pos.x - pole.x) - pole.r);
      const dz = Math.max(0, Math.abs(p.pos.z - pole.z) - pole.r);
      if (dx > 1.1 || dz > 1.1) continue;             // 기둥 바로 곁에서 시도한 도약만
      if (p.airPeakY >= pole.h - 0.55) continue;        // 착지 허용 안이면 떨어지지 않았다
      if (p.airPeakY < pole.h - 6.0) continue;          // 한참 아래에서 뛴 도약은 안내 대상이 아니다
      const d = Math.hypot(p.pos.x - pole.x, p.pos.z - pole.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0 && !(S.plumClimbGateT > 0)) {
      S.plumClimbGateT = 2.5;
      const pole = course.poles[best];
      toast(climbShortfallMessage(pole, tier), S.testMode ? 900000 : 2800);
      spawnHit({ x: pole.x, y: pole.h - 0.2, z: pole.z }, 0x9fd8ff);
    }
  }
}

/** 검수·캡처 보조 (test 진입 전용, ?test=1&climb=N&climbMs=...): N번 기둥 위에서 진행 중 런으로 시작. */
export function debugStartPlumClimb(index, ms = 0) {
  const course = M.plumClimbCourse;
  if (!course) return null;
  const N = course.poles.length;
  const i = Math.max(0, Math.min(N - 1, Math.floor(Number(index) || 0)));
  const pole = course.poles[i];
  S.plumClimb = { active: true, elapsedMs: Math.max(0, Math.round(Number(ms) || 0)), current: i, reached: i, via: "debug",
    tierBellRung: false };
  // 정상(24번)도 승종 바로 정면이 아니라 발판 한가운데에 세운다 — 승종은 한 걸음 다가가야 울린다.
  const target = { x: pole.x, y: pole.h, z: pole.z };
  S.player.pos.set(target.x, target.y, target.z);
  S.player.vy = 0;
  return { index: i, x: target.x, y: target.y, z: target.z };
}

/** 실제 수련 중 미니 HUD 필 (매화장·궁도·목인항). main이 매 프레임 호출. */
let climbHudBound = false;
export function updatePlumClimbHud() {
  const pill = $("climbPill");
  if (!pill) return;
  const course = M.plumClimbCourse;
  const run = S.plumClimb;
  const plumOn = !!(course && course.hubId === S.locationId && run && run.active);
  const archery = S.archeryGame?.active && S.archeryGame.hubId === S.locationId ? S.archeryGame : null;
  const dummy = S.dummyTraining?.active && S.dummyTraining.hubId === S.locationId ? S.dummyTraining : null;
  const on = plumOn || !!archery || !!dummy;
  if (typeof document !== "undefined" && document.body)
    document.body.classList.toggle("climb-active", on); // 수련 중에는 상단 나침반 대신 필
  if (!on) {
    if (pill.style.display !== "none") pill.style.display = "none";
    return;
  }
  if (!climbHudBound) {
    climbHudBound = true;
    const btn = $("climbCancelBtn");
    if (btn) btn.addEventListener("pointerdown", (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (S.archeryGame?.active) cancelArcheryRound();
      else if (S.dummyTraining?.active) { const label = S.dummyTraining.label || "목인항 수련"; S.dummyTraining = null; toast(`🥋 ${label}을 중단했다`, 1800); }
      else cancelPlumClimb();
    });
  }
  let txt, bestTxt;
  if (archery) {
    const offset = archeryAimOffset(archery.elapsedSec, archery.shots.length);
    const cells = Array.from({ length: 11 }, () => "·");
    cells[5] = "|";
    cells[Math.max(0, Math.min(10, Math.round(5 + offset * 5)))] = "●";
    txt = `🏹 궁도 ${archery.shots.length}/3대 · 조준 ${cells.join("")}`;
    bestTxt = "가운데서 상호작용";
  } else if (dummy) {
    txt = `🥋 ${dummy.label || "목인항 수련"} ${dummy.hits}/${dummy.needed}타`;
    bestTxt = "공격으로 직접 쳐라";
  } else {
    const N = course.poles.length;
    const k = Math.max(0, Math.min(N, run.reached + 1));
    const best = plumRunBest(courtyardState(), course.hubId);
    const tier = currentLightnessProfile().majorIndex;
    txt = `🪵 매화장 ${course.climb ? "등반" : "도전"} ${k}/${N} · ${fmtClimbClock(run.elapsedMs)}`;
    if (run.tierBellRung) txt += " · 범인 완주!";
    const nextHint = course.climb ? climbNextHint(tier, course.poles, run.reached) : "";
    if (nextHint) txt += ` · 다음: ${nextHint}`;
    bestTxt = `최고 ${best > 0 ? fmtClimbClock(best) : "--.--s"}`;
  }
  const elTxt = $("climbPillText");
  if (elTxt && elTxt.textContent !== txt) elTxt.textContent = txt;
  const elBest = $("climbPillBest");
  if (elBest && elBest.textContent !== bestTxt) elBest.textContent = bestTxt;
  if (pill.style.display !== "flex") pill.style.display = "flex";
}

// ---------- 소림 약초밭 솟음·채집 미니게임 (herbGame 파일럿) ----------
// 상태 S.herbGame (런타임, herb-gathering.js 순수 로직) · 마당 정보 M.herbGarden (courtyard-kits.js).
// 진입점: actions.tryInteract() → tryHerbGameInteract()(2.6m 안 ripe·wilting 뽑기) → 없으면 약초밭 메뉴.
const HERB_DEFAULT_SEED = 20261230;

function ensureHerbState() {
  if (!S.herbGame || typeof S.herbGame !== "object") S.herbGame = createHerbState({ seed: HERB_DEFAULT_SEED });
  return S.herbGame;
}

/** 이번 틱 약초밭 기운(시간·날씨). 비 오는 중이면 마지막 비 시각을 계속 갱신해 비 온 뒤 젖은 땅을 기억한다. */
function herbGardenCtx(inGarden) {
  const st = S.herbGame;
  const wxKind = (S.weather && S.weather.kind) || "clear";
  let lastRain = st ? st.lastRainGameMin : null;
  if (wxKind === "rain" || wxKind === "storm") {
    lastRain = S.gameMin;
    if (st) st.lastRainGameMin = lastRain;
  }
  return { inGarden, gameMin: S.gameMin, weatherKind: wxKind, lastRainGameMin: lastRain,
    grand: !!(M.herbGarden && M.herbGarden.grand),
    slots: (M.herbGarden && M.herbGarden.slots) || [] };
}

function herbNearbyKeeper() {
  for (const n of S.npcs || []) {
    if (!n.active || n.dead || n.downed) continue;
    if (n.courtyardRole !== "herb_keeper") continue;
    if (n.pos.distanceTo(S.player.pos) <= 26) return n;
  }
  return null;
}

/** 라운드 시작(약초밭 지점·약초지기 NPC). 4밭 25초·목표 6 / 대형 40초·목표 10 · 체력 피해 없음·상한 뒤에도 계속 도전. */
export function startHerbGameRound() {
  const g = M.herbGarden;
  if (!g || !g.herbGame || g.hubId !== S.locationId || S.wilderness) {
    toast("🌿 여기에는 약초밭 솟음 채집이 없다", 2400);
    return false;
  }
  ensureHerbState();
  const cfg = herbRoundConfig(!!g.grand);
  if (S.herbGame.active) {
    toast(`🌿 약초밭 채집이 진행 중이다 — ${S.herbGame.picked}/${cfg.target}포기 · ${herbRemainingSec(S.herbGame).toFixed(1)}초 남음`, 2200);
    return true;
  }
  S.herbGame = startHerbRound(S.herbGame, herbGardenCtx(true));
  S.player.meditating = false;
  playSfx("uiClick", 0.7);
  const cond = S.herbGame.condition;
  const state = courtyardState();
  const info = dayCount(state, "herb", g.hubId, S.gameMin);
  const tail = info.left > 0 ? `오늘 보상 ${info.count}/${info.cap}회` : "오늘 보상은 모두 받았다 — 기록 도전!";
  toast(`🌿 약초밭 채집 시작! ${cfg.sec}초 안에 솟는 약초 ${cfg.target}포기를 뽑아라${cond && cond.banner ? ` · ${cond.banner}` : ""} (${tail})`,
    S.testMode ? 900000 : 4400);
  return true;
}

/** 진행 중인 라운드 중단(HUD 필의 중단 버튼) — 보상 없음. */
export function cancelHerbGameRound() {
  if (!S.herbGame || !S.herbGame.active) return false;
  S.herbGame = cancelHerbRound(S.herbGame);
  toast("🌿 약초밭 채집을 중단했다", 1800);
  return true;
}

/** 라운드 종료 처리: 보상·기록·토스트·약초지기 한마디. */
function completeHerbRound(summary) {
  const hubId = S.locationId, p = S.player;
  const prevBest = Math.floor((S.herbGame && S.herbGame.bestPicks) || 0);
  const newBest = summary.picks > prevBest;
  S.herbGame = recordHerbBest(S.herbGame, summary.picks);
  const state = courtyardState();
  const info = dayCount(state, "herb", hubId, S.gameMin);
  const out = herbRoundReward(summary, { dailyLeft: info.cap - info.count, energy: p.qi, energyCost: HERB_GATHER_COST.energy });
  let rewardLine;
  if (out.rewardable) {
    p.qi = Math.max(0, p.qi - HERB_GATHER_COST.energy);
    S.gameMin += HERB_GATHER_COST.gameMin;
    p.meditating = false;
    S.courtyard = recordCourtyardUse(state, "herb", hubId, S.gameMin);
    grantItem("herb", out.herbs);
    if (out.gold > 0) p.gold += out.gold;
    const def = itemDefById("herb");
    rewardLine = `${def ? `${def.icon}${def.name}` : "약초"} +${out.herbs}${out.gold > 0 ? ` · 은화 +${out.gold}냥` : ""} (소지 ${itemCount(S.inventory || {}, "herb")}개 · 오늘 ${info.count + 1}/${info.cap}회)`;
  } else if (out.reason === "daily_cap") rewardLine = "오늘 보상은 다 받았다 — 최고 기록 도전은 계속!";
  else if (out.reason === "energy") rewardLine = "내공이 모자라 보상은 없다 — 기록은 남았다!";
  else rewardLine = "아무것도 캐지 못했구려 — 다음엔 더 담아 보게";
  playSfx(summary.picks > 0 ? "questComplete" : "uiClick", summary.picks > 0 ? 0.7 : 0.4);
  const grade = summary.completed ? "목표 달성" : summary.picks > 0 ? "채집 완료" : "채집 종료";
  const bestTxt = newBest && summary.picks > 0 ? " 🏆 신기록!" : "";
  const keeper = herbNearbyKeeper();
  let keeperLine = "";
  if (keeper) {
    const sp = (S.herbGame && S.herbGame.condition && S.herbGame.condition.spiritName) || "영초";
    const line = summary.spiritPicks > 0 ? `“${sp}를 캤구려! 이슬 머금은 향이 벌써 퍼지는군.”`
      : summary.completed ? `“실력이 제법 늘었소! ${summary.target}포기를 한숨에 캐다니.”`
        : summary.picks > 0 ? "“영초는 서둘러 뽑아야 약효가 산다오 — 다음엔 더 담아 보게.”"
          : "“서두르지 말고, 다음엔 꼭 한 포기 담아 보게나.”";
    keeperLine = ` · ${keeper.name}: ${line}`;
  }
  toast(`🌿 약초밭 ${grade} — ${summary.picks}/${summary.target}포기 · 최고 연속 ×${summary.bestCombo}${bestTxt} · ${rewardLine}${keeperLine}`,
    S.testMode ? 900000 : 5600);
  return out;
}

/** sim.step(dt)가 매 틱 호출: 약초 숨쉬기·전이·라운드 종료·마당 이탈 종료. */
export function updateHerbGame(dt) {
  const g = M.herbGarden;
  if (!g || !g.herbGame || g.hubId !== S.locationId || S.wilderness) {
    if (S.herbGame && S.herbGame.active) S.herbGame = cancelHerbRound(S.herbGame);
    return;
  }
  ensureHerbState();
  if (S.herbGame.debugFrozen) return; // 검수용 고정(herbHold=1): 시간·약초 나이·솟음을 멈춘다
  const p = S.player;
  const cfg = herbRoundConfig(!!g.grand);
  const dist = Math.hypot(p.pos.x - g.cx, p.pos.z - g.cz);
  if (S.herbGame.active && dist > cfg.leaveRadius) {
    // 마당을 한참 벗어나면 라운드 종료(그때까지 캔 것은 보상)
    const summary = herbRoundSummary(S.herbGame, "left");
    S.herbGame = cancelHerbRound(S.herbGame);
    completeHerbRound(summary);
    return;
  }
  const inGarden = dist <= cfg.gardenRadius;
  const res = stepHerbGame(S.herbGame, dt, herbGardenCtx(inGarden));
  S.herbGame = res.state;
  for (const ev of res.events) if (ev.type === "roundEnd") completeHerbRound(ev.summary);
}

/**
 * actions.tryInteract()에서 지점 메뉴보다 먼저 호출. 2.6m 안의 가장 가까운 ripe·wilting 약초를 뽑는다.
 * 라운드 중에는 picked·연속 콤보만 쌓고(보상은 라운드 종료 때), 라운드 밖에서 뽑으면 바로 약초 1포기(영초 2포기).
 */
export function tryHerbGameInteract() {
  const g = M.herbGarden;
  if (!g || !g.herbGame || g.hubId !== S.locationId || S.wilderness) return false;
  ensureHerbState();
  const st = S.herbGame;
  if (!st.sprouts || !st.sprouts.length) return false;
  const p = S.player;
  const res = pickHerb(st, p.pos.x, p.pos.z, HERB_ROUND.pickRadius);
  if (!res.ok) return false;
  const wasRound = !!st.active;
  S.herbGame = res.state;
  const ev = res.event, spirit = ev.kind === "spirit";
  const nm = (S.herbGame.condition && S.herbGame.condition.spiritName) || "영초";
  const cfg = herbRoundConfig(!!g.grand);
  playSfx("swing", spirit ? 0.95 : 0.72);
  if (spirit) playSfx("coin", 0.42);
  if (wasRound) {
    toast(spirit ? `✨ ${nm} 채집! 연속 ×${ev.combo} (${ev.picked}/${cfg.target})`
      : `🌿 약초 채집! 연속 ×${ev.combo} (${ev.picked}/${cfg.target})`, S.testMode ? 900000 : 1700);
    return true;
  }
  // 자유 채집: 하루 회차 안이면 바로 약초 지급
  const state = courtyardState();
  const info = dayCount(state, "herb", g.hubId, S.gameMin);
  const out = herbFreePickReward({ dailyLeft: info.cap - info.count }, ev.kind);
  if (out.rewardable) {
    S.courtyard = recordCourtyardUse(state, "herb", g.hubId, S.gameMin);
    grantItem("herb", out.herbs);
    toast(spirit ? `✨ ${nm}를 뽑았다! 약초 +${out.herbs} (소지 ${itemCount(S.inventory || {}, "herb")}개 · 오늘 ${info.count + 1}/${info.cap}회)`
      : `🌿 약초를 뽑았다! 약초 +${out.herbs} (소지 ${itemCount(S.inventory || {}, "herb")}개 · 오늘 ${info.count + 1}/${info.cap}회)`,
      S.testMode ? 900000 : 2600);
  } else {
    toast(spirit ? `✨ ${nm}를 뽑았다! 향긋하다 — 오늘 약초 보상은 다 받았다 (${info.count}/${info.cap}) — 약초밭 채집 라운드는 계속!`
      : `🌿 약초를 뽑았다! 오늘 약초 보상은 다 받았다 (${info.count}/${info.cap}) — 약초밭 채집 라운드는 계속!`, 2400);
  }
  return true;
}

/** 라운드 중 미니 HUD 필 (`#herbPill`) 갱신 — main이 매 프레임 호출. */
let herbHudBound = false;
export function updateHerbGameHud() {
  const pill = $("herbPill");
  if (!pill) return;
  const g = M.herbGarden;
  const st = S.herbGame;
  const on = !!(g && g.herbGame && g.hubId === S.locationId && st && st.active && !S.wilderness);
  if (typeof document !== "undefined" && document.body)
    document.body.classList.toggle("herb-active", on); // 라운드 중에는 상단 나침반 대신 필
  if (!on) {
    if (pill.style.display !== "none") pill.style.display = "none";
    return;
  }
  if (!herbHudBound) {
    herbHudBound = true;
    const btn = $("herbCancelBtn");
    if (btn) btn.addEventListener("pointerdown", (e) => {
      if (e && e.preventDefault) e.preventDefault();
      cancelHerbGameRound();
    });
  }
  const m = herbHudModel(st, { px: S.player.pos.x, pz: S.player.pos.z, cx: g.cx, cz: g.cz });
  const elTxt = $("herbPillText");
  if (elTxt && m && elTxt.textContent !== m.text) elTxt.textContent = m.text;
  const chip = $("herbPillSpirit");
  if (chip) {
    if (m && m.chip) { if (chip.textContent !== m.chip) chip.textContent = m.chip; chip.style.display = "inline"; }
    else chip.style.display = "none";
  }
  if (pill.style.display !== "flex") pill.style.display = "flex";
}

/** 검수·캡처 보조 (?test=1&herbDemo=1 · window.__testHerbStart): 자리를 지정해 라운드 상태를 만든다. */
export function debugHerbStart(opts = {}) {
  const g = M.herbGarden;
  if (!g || !g.herbGame || g.hubId !== S.locationId) return null;
  let st = createHerbState({ seed: Number.isFinite(opts.seed) ? opts.seed : HERB_DEFAULT_SEED });
  st = startHerbRound(st, herbGardenCtx(true));
  if (opts.hold) st.debugFrozen = true;
  if (opts.forceRare) st.forceRare = true;
  st.elapsed = Math.max(0, Number(opts.elapsed) || 0);
  st.picked = Math.max(0, Math.floor(Number(opts.picked) || 0));
  st.combo = Math.max(0, Math.floor(Number(opts.combo) || 0));
  st.bestCombo = Math.max(st.bestCombo, st.combo);
  st.commonPicks = st.picked;
  st.spiritPicks = Math.max(0, Math.floor(Number(opts.spirits) || 0));
  st.sprouts = []; st.burstLeft = 0; st.nextSpawnIn = 9999; // 자동 솟음을 잠시 멈춰 배치를 고정
  const specs = Array.isArray(opts.sprouts) ? opts.sprouts
    : opts.layout === "grand" ? [
      // 대형 농장: 동·서 두 날개 곳곳에 영초(빛기둥) 4포기 + 흔한 약초 2포기
      { slot: 6, kind: "spirit", age: 2.2 }, { slot: 20, kind: "spirit", age: 1.5 },
      { slot: 26, kind: "spirit", age: "wilt" }, { slot: 44, kind: "spirit", age: 2.6 },
      { slot: 15, kind: "common", age: 2.4 }, { slot: 37, kind: "common", age: 1.8 },
    ] : opts.layout === "spirit" ? [
      { slot: 11, kind: "spirit", age: 1.6 }, { slot: 14, kind: "spirit", age: 2.4 },
      { slot: 17, kind: "spirit", age: "wilt" }, { slot: 8, kind: "spirit", age: 1.1 },
    ] : [
      { slot: 11, kind: "common", age: 2.4 }, { slot: 14, kind: "spirit", age: 1.8 },
      { slot: 17, kind: "common", age: "wilt" }, { slot: 5, kind: "common", age: 3.1 },
    ];
  const cfg = herbRoundConfig(!!g.grand);
  for (const spec of specs) {
    const at = g.slots[((Number(spec.slot) || 0) % g.slots.length + g.slots.length) % g.slots.length];
    if (!at) continue;
    const kind = spec.kind === "spirit" ? "spirit" : "common";
    const range = kind === "spirit" ? cfg.spiritRipe : cfg.commonRipe;
    const ripeDur = range[0] + (range[1] - range[0]) * 0.4;
    const age = spec.age === "wilt" ? cfg.sproutSec + ripeDur + 1.3 : Math.max(0, Number(spec.age) || 0);
    st.sprouts.push({ id: ++st.seq, slot: at.slot, bed: at.bed, x: at.x, z: at.z, kind, age,
      stage: herbStageOf(age, ripeDur), ripeDur, life: cfg.sproutSec + ripeDur + cfg.wiltSec });
  }
  S.herbGame = st;
  return { sprouts: st.sprouts.length, condition: st.condition };
}

// ---------- Kit 4-B: 궁도 사격 ----------
function arrowText(ring) {
  if (ring >= 10) return "과녁 정중앙!";
  if (ring >= 9) return "한가운데!";
  if (ring >= 7) return "명중!";
  if (ring >= 4) return "바깥 링!";
  return "빗나감!";
}

/** 궁도 도전 시작. 시작만으로는 점수·보상·기록이 생기지 않는다. */
export function startArcheryRound() {
  const p = S.player, hubId = S.locationId;
  const range = M.archeryRange;
  if (!range || range.hubId !== hubId || S.wilderness) {
    toast("🏹 여기에는 궁도 사대가 없다", 2400);
    return false;
  }
  if (S.archeryGame?.active && S.archeryGame.hubId === hubId) {
    toast(`🏹 궁도 사격 진행 중 — ${S.archeryGame.shots.length}/3대 · 사선에서 과녁을 바라보고 상호작용으로 쏴라`, 2800);
    return true;
  }
  const plan = archeryShotPlan(courtyardState(), hubId, S.gameMin, p.qi);
  if (!plan.ok) { toast(`🏹 ${plan.reason}`, 3200); return false; }
  S.archeryGame = { active: true, hubId, shots: [], elapsedSec: 0 };
  p.meditating = false;
  playSfx("uiClick", 0.7);
  toast("🏹 궁도 사격 시작! 사선에서 과녁을 바라보고, 조준 표시가 가운데에 올 때 상호작용으로 화살 3대를 쏴라", 4600);
  return true;
}

function finishArcheryRound(game) {
  const p = S.player, hubId = game.hubId;
  const state = courtyardState();
  const plan = archeryShotPlan(state, hubId, S.gameMin, p.qi);
  S.archeryGame = null;
  if (!plan.ok) { toast(`🏹 ${plan.reason} — 이번 사격은 기록하지 않았다`, 3600); return null; }
  const out = archeryRoundOutcome(state, hubId, S.gameMin, game.shots);
  const bonus = fortuneBonus(state, S.gameMin);
  p.qi = Math.max(0, p.qi - plan.cost.energy);
  S.gameMin += plan.cost.gameMin;
  p.meditating = false;
  S.courtyard = recordArcheryShot(state, hubId, S.gameMin, out);
  if (out.gold > 0) p.gold += out.gold;
  let insight = 0, artName = "";
  const artId = focusArtId();
  if (artId && martialArtById(artId)) {
    const r = applyMartialGain(artId, out.xp + bonus, "teacher", "courtyard_archery");
    if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
  }
  const arrowsTxt = out.arrows.map((v) => `${arrowText(v)}(${v})`).join(" · ");
  const bestTxt = `오늘 최고 ${out.dayBest}점${out.newBest ? " · 역대 최고 기록!" : ""}`;
  const tail = insight > 0
    ? `${artName} 통찰 +${insight}${bonus ? ` (무운의 기원 +${bonus})` : ""}`
    : (artId ? "통찰 +0" : "익힌 무공이 없어 통찰은 쌓이지 않았다");
  toast(`🏹 궁도 사격 — ${arrowsTxt} → 합 ${out.score}점 · ${out.gold ? `은화 +${out.gold}냥 · ` : ""}${tail} (${bestTxt} · 오늘 ${plan.count + 1}/${plan.cap}회)`, 5600);
  return out;
}

/** 사선에서 상호작용할 때 실제로 화살 한 대를 쏜다. */
export function shootArcheryArrow() {
  const game = S.archeryGame;
  const range = M.archeryRange;
  const p = S.player;
  if (!game?.active || game.hubId !== S.locationId || !range || range.hubId !== S.locationId) return false;
  if (!range.line || Math.hypot(p.pos.x - range.line.x, p.pos.z - range.line.z) > (range.line.radius || 2.6) + 0.8) {
    toast("🏹 사선에 서서 과녁을 바라봐야 쏠 수 있다", 2600);
    return true;
  }
  let target = null, angleErrorDeg = 180;
  for (const t of range.targets || []) {
    const dx = t.x - p.pos.x, dz = t.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (!dist) continue;
    const dot = (Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz) / dist;
    const err = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
    if (err < angleErrorDeg) { angleErrorDeg = err; target = t; }
  }
  const aimOffset = archeryAimOffset(game.elapsedSec, game.shots.length);
  const ring = archeryArrowRing({ aimOffset, angleErrorDeg });
  game.shots.push(ring);
  p.swingT = 0.28; p.meditating = false;
  playSfx(ring >= 7 ? "hit" : "swing", 0.8);
  if (target) spawnHit({ x: target.x, y: target.h || p.pos.y + 1.4, z: target.z }, ring >= 7 ? 0xffd75e : 0xcdbfa0);
  if (game.shots.length >= ARCHERY_ARROWS) return finishArcheryRound(game);
  toast(`🏹 ${game.shots.length}번째 화살 — ${arrowText(ring)}(${ring}) · 남은 화살 ${ARCHERY_ARROWS - game.shots.length}대`, 2800);
  return true;
}

/** sim.step(dt)가 호출: 사선 근처에서만 조준 흔들림이 흐르고, 멀어지면 도전을 접는다. */
export function updateArcheryGame(dt) {
  const game = S.archeryGame;
  if (!game?.active) return;
  const range = M.archeryRange;
  const p = S.player;
  if (S.wilderness || game.hubId !== S.locationId || !range || range.hubId !== S.locationId || p.downed) {
    S.archeryGame = null;
    return;
  }
  if (!range.line) { S.archeryGame = null; return; }
  const d = Math.hypot(p.pos.x - range.line.x, p.pos.z - range.line.z);
  if (d > 12) {
    S.archeryGame = null;
    toast("🏹 궁도 사대에서 멀어져 사격을 접었다", 2400);
    return;
  }
  if (d <= (range.line.radius || 2.6) + 1.2) game.elapsedSec += Math.max(0, dt || 0);
}

export function cancelArcheryRound() {
  if (!S.archeryGame?.active) return false;
  S.archeryGame = null;
  toast("🏹 궁도 사격을 중단했다", 1800);
  return true;
}

// ---------- Kit 5-A: 석비 참오(碑文 參悟) ----------
export function doSteleComprehend() {
  const p = S.player, hubId = S.locationId;
  const state = courtyardState();
  const plan = steleComprehendPlan(state, hubId, S.gameMin, p.qi);
  if (!plan.ok) { toast(`📜 ${plan.reason}`, 3200); return null; }
  const out = steleComprehendOutcome(state, hubId, S.gameMin);
  p.qi = Math.max(0, p.qi - plan.cost.energy);
  S.gameMin += plan.cost.gameMin;
  p.meditating = false;
  S.courtyard = recordSteleComprehend(state, hubId, S.gameMin, out);
  let insight = 0, artName = "";
  const artId = focusArtId();
  if (artId && martialArtById(artId)) {
    const r = applyMartialGain(artId, out.xp, "manual", "courtyard_stele");
    if (r) { insight = Math.round(r.gained); artName = martialArtById(artId).name; }
  }
  playSfx("sectBell", 0.5);
  const tail = insight > 0 ? `${artName} 통찰 +${insight}` : (artId ? "통찰 +0" : "익힌 무공이 없어 통찰은 그림자처럼 남았다");
  const clueTxt = out.clue ? ` · 🗝 ${STELE_CLUES[out.clueIndex % STELE_CLUES.length]}` : "";
  toast(`📜 [${out.passage.source}] ${out.passage.text} — ${tail}${clueTxt} (참오 ${out.total}회 · 오늘 1/${STELE_COMPREHEND_CAP}회)`, 7600);
  return out;
}

// ---------- Kit 5-B: 향 피우고 기원(祈願) + 당일 기원 버프 ----------
// 도시별 생활키트 팔레트 기본값 (지점의 style 이 있으면 그걸 먼저 쓴다)
const HUB_STYLE = {
  shaolin: "shaolin", hangzhou: "jiangnan", luoyang: "luoyang", kaifeng: "kaifeng", suzhou: "suzhou",
  yangzhou: "yangzhou", nanjing: "nanjing", wuhan: "wuhan", chongqing: "chongqing", jinan: "jinan",
};
export function courtyardStyleOfHub(hubId = S.locationId) {
  return (S.courtyardStations || []).find((s) => s.hubId === hubId && s.style)?.style
    || HUB_STYLE[hubId] || "jiangnan";
}

export function doShrinePray(kind = "peace") {
  const p = S.player, hubId = S.locationId;
  const state = courtyardState();
  const style = courtyardStyleOfHub(hubId);
  const plan = prayPlan(state, hubId, style, S.gameMin, p.gold, kind);
  if (!plan.ok) { toast(`🕯 ${plan.reason}`, 3200); return null; }
  if (plan.cost.gold > 0) { p.gold = Math.max(0, p.gold - plan.cost.gold); playSfx("coin"); }
  p.meditating = false;
  S.courtyard = recordPray(state, hubId, style, S.gameMin, plan.kind);
  playSfx("sectBell", 0.6);
  const b = plan.blessing;
  toast(`🕯 향 연기가 곧게 올라간다 — ${b.name}: ${b.desc} (오늘 유효 · ${plan.cost.gold ? `${plan.cost.gold}냥` : "무료"} · 오늘 1/${PRAY_CAP}회)`, 5400);
  return { kind: plan.kind, blessing: b };
}

// ---------- 소문 ----------
export function hearCourtyardRumor(n) {
  const tier = courtyardRumorTier(courtyardState(), S.locationId);
  const line = courtyardRumorLine(S.locationId, n.id, tier);
  toast(`🗞 ${n.name}: “${line}”`, 6800);
  return line;
}

// ---------- 상호작용 지점 메뉴 (E) ----------
function stationMenu(showMenu, st) {
  const p = S.player, hubId = S.locationId, stName = st.title || "";
  if (st.kind === "herb_bed") {
    const have = itemCount(S.inventory || {}, "herb");
    if (st.herbGame && isHerbGameHub(hubId)) {
      // 소림 파일럿/대형 농장: 약초밭 솟음·채집 미니게임
      const state = courtyardState();
      const info = dayCount(state, "herb", hubId, S.gameMin);
      const running = !!(S.herbGame && S.herbGame.active);
      const cond = herbCondition(S.gameMin, (S.weather && S.weather.kind) || "clear", (S.herbGame && S.herbGame.lastRainGameMin) ?? null);
      const cfg = herbRoundConfig(!!(M.herbGarden && M.herbGarden.grand));
      const plotTxt = M.herbGarden && M.herbGarden.grand ? "동·서 두 날개 열두 밭" : "화단 네 밭";
      const opts = [
        { label: running
            ? `🌿 약초밭 채집 진행 중 — ${S.herbGame.picked}/${cfg.target}포기 · ${herbRemainingSec(S.herbGame).toFixed(1)}초 남음`
            : `🌿 약초밭 채집 시작 — ${cfg.sec}초 동안 솟는 약초를 뽑아라 (목표 ${cfg.target}포기 · 오늘 보상 ${info.count}/${info.cap}회 · 소지 약초 ${have}개)`,
          fn: () => startHerbGameRound() },
        { label: "💬 약초밭에 대해", fn: () => showInfoCard(showMenu, "💬 약초밭에 대해", 
            `${HERB_FLAVOR[hubId] || HERB_FLAVOR.default} ${plotTxt}에 약초가 돋았다가 시들기 전에 상호작용(E)으로 뽑는다${cond.banner ? ` — 지금 ${cond.banner}` : ""}. ${cfg.sec}초 채집(목표 ${cfg.target}포기)은 한 번에 여러 포기를 캐고, 지나가다 솟은 약초를 뽑으면 1포기(영초는 2포기). 하루 ${info.cap}회 보상, 그 뒤에도 기록 도전은 계속! 약초는 연단로에서 금창약·회기단이 된다.`) },
      ];
      showMenu(`🌿 ${stName} — ${st.courtyardName || "약초밭"}`, opts);
      return true;
    }
    const plan = herbGatherPlan(courtyardState(), hubId, S.gameMin, p.qi);
    const opts = [
      { label: plan.ok
          ? `🌿 약초 캐기 — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 약초 +${plan.yield} (오늘 ${plan.count}/${plan.cap}회 · 소지 ${have}개)`
          : `🌿 약초 캐기 — ${plan.reason}`,
        fn: () => doHerbGather(st) },
      { label: "💬 약초밭에 대해", fn: () => showInfoCard(showMenu, "💬 약초밭에 대해", 
          `${HERB_FLAVOR[hubId] || HERB_FLAVOR.default} 약초를 캐 연단로에서 달이면 금창약·회기단이 된다. (한 번에 내공 ${plan.cost.energy}·${plan.cost.gameMin}분, 하루 ${HERB_GATHER_CAP}회)`) },
    ];
    showMenu(`🌿 ${stName} — ${st.courtyardName || "약초밭"}`, opts);
    return true;
  }
  if (st.kind === "furnace") {
    const state = courtyardState();
    const info = herbBrewPlan(state, hubId, S.gameMin, itemCount(S.inventory || {}, "herb"), p.gold, "wound_powder");
    const have = info.herbCount, gold = p.gold;
    const opts = HERB_BREW_RECIPES.map((r) => {
      const pl = herbBrewPlan(state, hubId, S.gameMin, have, gold, r.id);
      const label = `⚗ ${r.name} 조제 — 약초 ${r.herbCost}${r.gold ? ` + ${r.gold}냥` : " (무료)"} · ${r.gameMin}분`;
      return { label: pl.ok ? `${label} (오늘 ${pl.count}/${pl.cap}회 · 소지 약초 ${have}개 · 금화 ${gold}냥)` : `⚗ ${r.name} 조제 — ${pl.reason}`, fn: () => doHerbBrew(r.id) };
    });
    opts.push({ label: "💬 연단로에 대해", fn: () => showInfoCard(showMenu, "💬 연단로에 대해", 
        `${BREW_FLAVOR[hubId] || BREW_FLAVOR.default} 약초 2개로 금창약(무료·15분) 또는 회기단(약초 2 + 8냥·20분)을 달인다. 하루 ${HERB_BREW_CAP}회까지 — 연단로 앞에서 약탕기를 올려 쓰는 셈이다.`) });
    showMenu(`⚗ ${stName} — ${st.courtyardName || "연단로"}`, opts);
    return true;
  }
  if (st.kind === "tea_table") {
    const style = st.style || "jiangnan";
    const plan = teaRestPlan(courtyardState(), hubId, style, S.gameMin, p.gold, p.hp, p.qi, effMaxHp(), effMaxQi());
    const price = plan.cost.gold ? `${plan.cost.gold}냥` : "무료";
    const opts = [
      { label: plan.ok
          ? `🍵 차 한 잔 (${price} · ${plan.cost.gameMin}분) — 체력 +${plan.hpGain} · 내공 +${plan.energyGain} (오늘 ${plan.count}/${plan.cap}회)`
          : `🍵 차 한 잔 — ${plan.reason}`,
        fn: () => doTeaRest(style) },
      { label: "💬 다탁에 대해", fn: () => showInfoCard(showMenu, "💬 다탁에 대해", 
          `${TEA_FLAVOR[hubId] || TEA_FLAVOR.default} (${price}·${plan.cost.gameMin}분, 체력 +${plan.hpGain}·내공 +${plan.energyGain}, 하루 ${TEA_REST_CAP}회)`) },
    ];
    showMenu(`🍵 ${stName} — ${st.courtyardName || "다탁"}`, opts);
    return true;
  }
  if (st.kind === "go_board") {
    const plan = goMatchPlan(courtyardState(), hubId, S.gameMin);
    const opts = [
      { label: plan.ok
          ? `♟ 바둑 한 수 두기 — ${plan.cost.gameMin}분 (오늘 ${plan.count}/${plan.cap}판 · 이기면 은화 5~12냥·무공 통찰)`
          : `♟ 바둑 한 수 — ${plan.reason}`,
        fn: () => doGoMatch() },
      { label: "💬 바둑판에 대해", fn: () => showInfoCard(showMenu, "💬 바둑판에 대해", 
          "흑·백 돌이 놓인 귀한 바둑판이다. 한 판 두면 15분이 흐르고, 이기면 은화 5~12냥과 무공 통찰이 오른다. 하루 2판까지.") },
    ];
    showMenu(`♟ ${stName} — ${st.courtyardName || "바둑판"}`, opts);
    return true;
  }
  if (st.kind === "market_food") {
    const bun = marketFoodPlan(courtyardState(), hubId, S.gameMin, p.gold, "bun");
    const opts = [
      { label: bun.ok
          ? `🥟 만두 한 접시 (${bun.cost}냥 · 체력 +${bun.hpGain} · 포만감 3시간 · 오늘 ${bun.count}/${bun.cap})`
          : `🥟 만두 — ${bun.reason}`,
        fn: () => doBuyBun() },
      { label: "🍚 든든한 한 끼 (15냥 · 체력 +40 · 포만감 6시간)", fn: () => doHeartyMeal() },
      { label: "💬 좌판에 대해", fn: () => showInfoCard(showMenu, "💬 좌판에 대해", 
          `김이 모락모락 나는 만두 좌판이다. 한 접시 ${MARKET_BUN.cost}냥(체력 +${MARKET_BUN.hp}·포만감 3시간, 하루 ${MARKET_BUN.cap}접시) 또는 든든한 한 끼 15냥.`) },
    ];
    showMenu(`🥟 ${stName} — ${st.courtyardName || "만두 좌판"}`, opts);
    return true;
  }
  if (st.kind === "market_curio") {
    const plan = curioDrawPlan(courtyardState(), hubId, S.gameMin, p.gold);
    const opts = [
      { label: plan.ok
          ? `🏮 수상한 골동품·잔편 상자 열기 — ${plan.cost}냥 (하루 1회 · 무엇이 나올지 모른다 · 소지 금화 ${p.gold}냥)`
          : `🏮 골동품·잔편 상자 — ${plan.reason}`,
        fn: () => doCurioDraw() },
      { label: "💬 골동품 좌판에 대해", fn: () => showInfoCard(showMenu, "💬 골동품 좌판에 대해", 
          `수상한 노인이 골동품과 깨진 잔편을 상자에 담아 판다. ${CURIO_COST}냥을 내고 상자를 열면 은화·약초·약·무공 단서 중 하나가 나온다. 하루 1회까지.`) },
    ];
    showMenu(`🏮 ${stName} — ${st.courtyardName || "골동품 좌판"}`, opts);
    return true;
  }
  if (st.kind === "plum_start") {
    const state = courtyardState();
    const best = plumRunBest(state, hubId);
    const course = M.plumClimbCourse;
    const running = !!(S.plumClimb && S.plumClimb.active);
    const N = course?.poles?.length || 8;
    const plan = plumRunPlan(state, hubId, S.gameMin, p.qi);
    const opts = [
      { label: running
          ? `🪵 매화장 진행 중 — ${Math.min(N, Math.max(0, S.plumClimb.reached + 1))}/${N} 기둥 · ${fmtClimbClock(S.plumClimb.elapsedMs)} (1번 기둥부터 차례로)`
          : course?.climb
            ? `🪵 매화장 등반 도전 — 8번 범인 승종(${heightText(4.45)}) · 24번 천상 현경 승종(${heightText(PLUM_CLIMB_HEIGHT)})을 울려라 (최고 ${best > 0 ? fmtSec(best) : "--.--s"} · 언제든 재도전)`
            : `🪵 매화장 실제 도전 — 도약으로 1번부터 ${N}번 기둥까지 차례로 밟아라 (완주 시 내공 ${plan.cost.energy}·${plan.cost.gameMin}분·통찰 +${plan.xp}${best > 0 ? ` · 최고 ${fmtSec(best)}` : ""} · 오늘 보상 ${plan.count}/${plan.cap}회)`,
        fn: () => startPlumClimbAtStation() },
      { label: "💬 매화장에 대해", fn: () => showInfoCard(showMenu, "💬 매화장에 대해",
          course?.climb
            ? `매화장 24기둥이 하늘로 감아 오르는 실제 경공 등반 코스다. 1~8번은 누구나 도약으로 오르고 8번 동종을 울리면 범인 승종 완주. 9~24번은 경지 색의 하늘 기둥으로, 잠금 없이 높이와 거리로만 오른다. 바닥에 떨어지면 체력 피해 없이 다시 도전하고, 승종을 터치하면 실제 시간으로 기록된다.`
            : `매화장 기둥 ${N}개를 도약(Shift·도약 버튼)으로 1번부터 차례로 밟고 건너는 실제 경공 코스다. 메뉴만으로는 완주하지 않으며, 마지막 기둥까지 밟아야 실제 시간으로 기록된다. 완주하면 내공 10·10분이 들고 첫 2회는 통찰 +4, 이후 +2. 하루 보상 4회까지.`) },
    ];
    showMenu(`🪵 ${stName} — ${st.courtyardName || "매화장"}`, opts);
    return true;
  }
  if (st.kind === "archery_line") {
    const state = courtyardState();
    const plan = archeryShotPlan(state, hubId, S.gameMin, p.qi);
    const running = !!(S.archeryGame?.active && S.archeryGame.hubId === hubId);
    const opts = [
      { label: running
          ? `🏹 궁도 사격 진행 중 — ${S.archeryGame.shots.length}/3대 · 메뉴를 닫고 조준 표시가 가운데일 때 상호작용으로 쏴라`
          : plan.ok
            ? `🏹 궁도 실제 사격 시작 — 화살 3대 · 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 명중 시 은화 5~15냥·통찰 +3~5 (오늘 ${plan.count}/${plan.cap}회${plan.best > 0 ? ` · 최고 ${plan.best}점` : ""})`
            : `🏹 궁도 사격 — ${plan.reason}`,
        fn: () => startArcheryRound() },
      { label: "💬 궁도 사대에 대해", fn: () => showInfoCard(showMenu, "💬 궁도 사대에 대해",
          "사선에서 과녁을 바라보고 조준 표시가 가운데에 올 때 상호작용으로 화살 3대를 한 대씩 쏜다. 바라보는 방향과 발사 타이밍으로 링이 정해진다. 명중(7링 이상) 수에 따라 은화 5·10·15냥과 무공 통찰 +3~5. 내공 8·10분, 하루 4회까지.") },
    ];
    showMenu(`🏹 ${stName} — ${st.courtyardName || "궁도 사대"}`, opts);
    return true;
  }
  if (st.kind === "stele_grand") {
    const state = courtyardState();
    const plan = steleComprehendPlan(state, hubId, S.gameMin, p.qi);
    const opts = [
      { label: plan.ok
          ? `📜 석비 참오(碑文 參悟) — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 무공 통찰 +${plan.xp} (하루 1회 · ${plan.total + 1}번째 비문)`
          : `📜 석비 참오 — ${plan.reason}`,
        fn: () => doSteleComprehend() },
      { label: "💬 주석비에 대해", fn: () => showInfoCard(showMenu, "💬 주석비에 대해", 
          "소림·화산·무당·남궁세가·하북팽가·제갈세가·강호 기연의 옛 글이 비문마다 스며 있다. 하루 한 번 참오하면 다음 비문 편이 열리고 무공 통찰 +10, 두 번에 한 번꼴로 기연 단서가 떨어진다.") },
    ];
    showMenu(`📜 ${stName} — ${st.courtyardName || "석비림"}`, opts);
    return true;
  }
  if (st.kind === "shrine_pray") {
    const state = courtyardState();
    const style = st.style || courtyardStyleOfHub(hubId);
    const active = activeBlessing(state, S.gameMin);
    const peace = prayPlan(state, hubId, style, S.gameMin, p.gold, "peace");
    const fortune = prayPlan(state, hubId, style, S.gameMin, p.gold, "fortune");
    const priceOf = (pl) => pl.cost.gold ? `${pl.cost.gold}냥` : (style === "shaolin" ? "소박한 향 · 무료" : "무료");
    const opts = [
      { label: peace.ok
          ? `🕯 평안의 기원 — ${BLESSINGS.peace.desc} (${priceOf(peace)} · 하루 1회)`
          : `🕯 평안의 기원 — ${peace.reason}`,
        fn: () => doShrinePray("peace") },
      { label: fortune.ok
          ? `🕯 무운의 기원 — ${BLESSINGS.fortune.desc} (${priceOf(fortune)} · 하루 1회)`
          : `🕯 무운의 기원 — ${fortune.reason}`,
        fn: () => doShrinePray("fortune") },
      { label: active ? `🌿 오늘의 기원: ${active.name} — ${active.desc}` : "💬 기원 패말에 대해", fn: () => showInfoCard(showMenu, "💬 기원 패말에 대해",
          "향을 한 줄 올리고 기원 패를 거는 곳이다. 하루 한 번 기원하면 그날 하루 기운이 함께한다 — 평안의 기원(차 휴식 회복 +10/+10) 또는 무운의 기원(수련·비무·사격 통찰 +2). 소림은 소박한 향(평안)이 무료요, 고운 향(무운)은 5냥이다.") },
    ];
    showMenu(`🕯 ${stName} — ${st.courtyardName || "기원 사당"}`, opts);
    return true;
  }
  return false;
}

function nearestCourtyardStation() {
  const p = S.player;
  const stations = S.courtyardStations || [];
  if (!stations.length) return null;
  let best = null;
  for (const st of stations) {
    if (st.hubId && st.hubId !== S.locationId) continue;
    const d = Math.hypot(st.x - p.pos.x, st.z - p.pos.z);
    if (d > (st.radius || 2.4)) continue;
    if (Math.abs(p.pos.y - (st.y || 0)) > 2.0) continue;
    if (!best || d < best.d) best = { st, d };
  }
  if (!best) return null;
  // NPC가 바로 앞(1.9m 안)이고 지점보다 확실히 가까우면 NPC 대화가 우선이다
  let dN = Infinity;
  for (const n of S.npcs) {
    if (!n.active || n.dead || n.downed) continue;
    const dn = n.pos.distanceTo(p.pos);
    if (dn < dN) dN = dn;
  }
  if (dN < 1.9 && dN + 0.2 < best.d) return null;
  return best.st;
}

/** tryInteract()에서 NPC 대화보다 먼저 호출. 생활키트 지점에 가까우면 메뉴를 연다. */
export function tryCourtyardStationInteract(showMenu) {
  if (S.wilderness) return false;
  const st = nearestCourtyardStation();
  if (!st) return false;
  if (st.kind === "archery_line" && S.archeryGame?.active && S.archeryGame.hubId === S.locationId)
    return shootArcheryArrow();
  return stationMenu(showMenu, st);
}

// ---------- NPC 메뉴 (courtyardRole) ----------
export function courtyardNpcMenuOptions(n, showMenu) {
  if (S.wilderness || !n || n.dead || n.downed) return [];
  const role = n.courtyardRole;
  if (!role) return [];
  const opts = [];
  const hubId = S.locationId;
  const state = courtyardState();
  if (COURTYARD_RUMOR_ROLES.has(role)) {
    const tier = courtyardRumorTier(state, hubId);
    opts.push({
      label: `🗞 강호 소문 듣기 (${tier >= 2 ? "다섯 성가·하오문" : tier >= 1 ? "명가 소식" : "거점 소문"})`,
      fn: () => hearCourtyardRumor(n),
    });
  }
  if (role === "tea_master") {
    const style = (S.courtyardStations || []).find((s) => s.kind === "tea_table" && s.hubId === hubId)?.style || "jiangnan";
    const plan = teaRestPlan(state, hubId, style, S.gameMin, S.player.gold, S.player.hp, S.player.qi, effMaxHp(), effMaxQi());
    opts.push({ label: plan.ok ? `🍵 차 한 잔 (${plan.cost.gold ? `${plan.cost.gold}냥` : "무료"} · 체력 +${plan.hpGain} · 내공 +${plan.energyGain})` : `🍵 차 한 잔 — ${plan.reason}`, fn: () => doTeaRest(style) });
  }
  if (role === "go_master") {
    const plan = goMatchPlan(state, hubId, S.gameMin);
    opts.push({ label: plan.ok ? `♟ 바둑 한 수 두기 — ${plan.cost.gameMin}분 (오늘 ${plan.count}/${plan.cap}판 · 은화·통찰)` : `♟ 바둑 한 수 — ${plan.reason}`, fn: () => doGoMatch() });
  }
  if (role === "herb_keeper") {
    if (isHerbGameHub(hubId) && M.herbGarden && M.herbGarden.herbGame) {
      // 소림 파일럿/대형 농장: 약초지기(본초원 약초승)도 약초밭 채집 라운드를 연다
      const info = dayCount(state, "herb", hubId, S.gameMin);
      const running = !!(S.herbGame && S.herbGame.active);
      const cfg = herbRoundConfig(!!M.herbGarden.grand);
      opts.push({ label: running
          ? `🌿 약초밭 채집 진행 중 — ${S.herbGame.picked}/${cfg.target}포기 · ${herbRemainingSec(S.herbGame).toFixed(1)}초 남음`
          : `🌿 약초밭 채집 시작 — ${cfg.sec}초 동안 솟는 약초 뽑기 (목표 ${cfg.target}포기 · 오늘 보상 ${info.count}/${info.cap}회)`,
        fn: () => startHerbGameRound() });
    } else {
      const plan = herbGatherPlan(state, hubId, S.gameMin, S.player.qi);
      opts.push({ label: plan.ok ? `🌿 약초 캐기 — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 약초 +${plan.yield} (오늘 ${plan.count}/${plan.cap}회)` : `🌿 약초 캐기 — ${plan.reason}`, fn: () => doHerbGather() });
    }
  }
  if (role === "food_vendor") {
    const bun = marketFoodPlan(state, hubId, S.gameMin, S.player.gold, "bun");
    opts.push({ label: bun.ok ? `🥟 만두 한 접시 (${bun.cost}냥 · 체력 +${bun.hpGain} · 포만감 3시간 · 오늘 ${bun.count}/${bun.cap})` : `🥟 만두 — ${bun.reason}`, fn: () => doBuyBun() });
    opts.push({ label: "🍚 든든한 한 끼 (15냥 · 체력 +40 · 포만감 6시간)", fn: () => doHeartyMeal() });
  }
  if (role === "curio_vendor") {
    const plan = curioDrawPlan(state, hubId, S.gameMin, S.player.gold);
    opts.push({ label: plan.ok ? `🏮 골동품·잔편 상자 열기 — ${plan.cost}냥 (하루 1회 · 무엇이 나올지 모른다)` : `🏮 골동품·잔편 상자 — ${plan.reason}`, fn: () => doCurioDraw() });
  }
  // ── 2차: 매화장 사범·궁도 사범·수련생 ──
  if (role === "plum_master" || role === "archery_master") {
    const course = M.plumClimbCourse;
    const best = plumRunBest(state, hubId);
    const running = !!(S.plumClimb && S.plumClimb.active);
    const N = course?.poles?.length || 8;
    opts.push({
      label: running
        ? `🪵 매화장 진행 중 — ${Math.min(N, Math.max(0, S.plumClimb.reached + 1))}/${N} 기둥 · ${fmtClimbClock(S.plumClimb.elapsedMs)}`
        : course?.climb
          ? `🪵 매화장 등반 도전 — 도약으로 24기둥 하늘 나선(${heightText(PLUM_CLIMB_HEIGHT)})을 올라 두 승종을 울려라 (최고 ${best > 0 ? fmtSec(best) : "--.--s"})`
          : `🪵 매화장 실제 도전 — 도약으로 1번부터 ${N}번 기둥까지 차례로 밟아라${best > 0 ? ` (최고 ${fmtSec(best)})` : ""}`,
      fn: () => startPlumClimbAtStation(),
    });
    const shotPlan = archeryShotPlan(state, hubId, S.gameMin, S.player.qi);
    const shooting = !!(S.archeryGame?.active && S.archeryGame.hubId === hubId);
    opts.push({
      label: shooting
        ? `🏹 궁도 사격 진행 중 — ${S.archeryGame.shots.length}/3대 · 사선에서 상호작용으로 쏴라`
        : shotPlan.ok
          ? `🏹 궁도 실제 사격 시작 — 화살 3대 · 은화 5~15냥·통찰 +3~5 (오늘 ${shotPlan.count}/${shotPlan.cap}회)`
          : `🏹 궁도 사격 — ${shotPlan.reason}`,
      fn: () => startArcheryRound(),
    });
  }
  if (role === "archery_disciple") {
    const shotPlan = archeryShotPlan(state, hubId, S.gameMin, S.player.qi);
    const shooting = !!(S.archeryGame?.active && S.archeryGame.hubId === hubId);
    opts.push({
      label: shooting
        ? `🏹 궁도 사격 진행 중 — ${S.archeryGame.shots.length}/3대 · 사선에서 상호작용으로 쏴라`
        : shotPlan.ok
          ? `🏹 궁도 실제 사격 시작 — 화살 3대 · 은화 5~15냥·통찰 +3~5 (오늘 ${shotPlan.count}/${shotPlan.cap}회)`
          : `🏹 궁도 사격 — ${shotPlan.reason}`,
      fn: () => startArcheryRound(),
    });
  }
  // ── 2차: 석비 지킴이·참배객 ──
  if (role === "stele_keeper") {
    const plan = steleComprehendPlan(state, hubId, S.gameMin, S.player.qi);
    opts.push({
      label: plan.ok
        ? `📜 석비 참오 — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 무공 통찰 +${plan.xp} (하루 1회)`
        : `📜 석비 참오 — ${plan.reason}`,
      fn: () => doSteleComprehend(),
    });
  }
  if (role === "stele_keeper" || role === "pilgrim") {
    const style = courtyardStyleOfHub(hubId);
    const peace = prayPlan(state, hubId, style, S.gameMin, S.player.gold, "peace");
    const fortune = prayPlan(state, hubId, style, S.gameMin, S.player.gold, "fortune");
    opts.push({
      label: peace.ok
        ? `🕯 평안의 기원 (${peace.cost.gold ? `${peace.cost.gold}냥` : "무료"} · 오늘 차 휴식 회복 +10/+10)`
        : `🕯 평안의 기원 — ${peace.reason}`,
      fn: () => doShrinePray("peace"),
    });
    opts.push({
      label: fortune.ok
        ? `🕯 무운의 기원 (${fortune.cost.gold ? `${fortune.cost.gold}냥` : "무료"} · 오늘 수련·비무·사격 통찰 +2)`
        : `🕯 무운의 기원 — ${fortune.reason}`,
      fn: () => doShrinePray("fortune"),
    });
  }
  return opts;
}
