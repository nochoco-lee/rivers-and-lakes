// story.js — 주이야기 1막 「청운패」 + 인물 아크
// 규칙(인물·단계·분기·결과·세이브 정리)은 코어 src/core/story.ts 미러다.
// 설계: docs/story-act1.md. 절차 의뢰(quests.js, 📜)와 구분되게 ★로 표시하고
// HUD·의뢰 패널·지도에 따로 올린다. 인물은 단계 따라 거점을 옮겨 다니며
// (객잔 마을→낙양→개봉 집결), 해법 선택은 세이브에 남아 다음 막 조건을 정한다.
import { S, checkTitleChange } from "./state.js?v=202612271914";
import { clampStanding } from "./rules.js?v=202612271914";
import { toast } from "./ui.js?v=202612271914";
import { makeNpc } from "./characters.js?v=202612271914";
import { safeSpawnNear } from "./physics.js?v=202612271914";
import { addLedger } from "./systems.js?v=202612271914";
import { affiliation, currentSect, gainContribution, rankName } from "./sects.js?v=202612271914";
import { playSfx } from "./audio.js?v=202612271914";
import { setArmed } from "./armed.js?v=202612271914";

// ---------- 코어 미러 (src/core/story.ts와 같은 규칙) ----------
export const STORY_TITLE = "청운패";
export const STORY_CHARACTERS = [
  { id: "seol", npcId: "story_seol_yeonhwa", name: "설연화",
    title: "무림맹 전령 · 청운표국 표두의 딸", faction: "jeongpa",
    homeHubId: "inn_village", spot: [3.5, 11], color: 0x3a6a8a, role: "martial",
    line: "청운패를 되찾아 아버지의 누명을 벗겨야 해요. 도와주시겠어요?",
    arc: "10년 전 표행 습격으로 아버지 설무극이 맹주령을 빼돌렸다는 누명을 썼다. 패를 공개 회수해 누명을 벗기는 것이 목표." },
  { id: "gu", npcId: "story_gu_mujin", name: "구무진",
    title: "하오문 정보상 · 그날 표행의 생존자", faction: "sapa",
    homeHubId: "luoyang", spot: [-54, 20], color: 0x6a4a2a, role: "sapa",
    line: "정보는 공짜가 아니오. 그날 밤 진실도, 패가 어디 있는지도 말이오.",
    arc: "그날 표행에서 혼자 살아남아 빚더미에 앉았다. 패를 암시장에 팔아 빚을 갚고 동생을 빼내려 한다. 진실을 아는 유일한 생존자." },
  { id: "jeok", npcId: "story_jeok_socheon", name: "적소천",
    title: "천마신교 잠입자 · 서열에서 밀려난 자", faction: "magyo",
    homeHubId: "kaifeng", spot: [56, 20], color: 0x5a2432, role: "sapa",
    line: "맹주령 하나면 정파는 서로를 의심하지. 그 틈이 내 서열을 되돌릴 길이다.",
    arc: "하극상에 져 서열을 잃고 중원에 잠입했다. 청운패를 교에 바쳐 서열을 회복하려 하며, 정파 내분을 노린다." },
];
export const storyCharById = (id) =>
  STORY_CHARACTERS.find((c) => c.id === id) || null;
export const storyCharByNpcId = (npcId) =>
  STORY_CHARACTERS.find((c) => c.npcId === npcId) || null;

export const STORY_STAGES = [
  { id: "meet_seol", hubId: "inn_village", hubName: "객잔 마을",
    objective: "객잔 마을에서 설연화의 사연을 듣는다" },
  { id: "meet_gu", hubId: "luoyang", hubName: "낙양",
    objective: "낙양 개방 골목에서 구무진에게 패의 행방을 산다" },
  { id: "meet_jeok", hubId: "kaifeng", hubName: "개봉",
    objective: "개봉 홍등가에서 적소천의 제안을 듣는다" },
  { id: "choose_side", hubId: "kaifeng", hubName: "개봉",
    objective: "개봉에서 누구와 함께 패를 되찾을지 고른다" },
  { id: "recover", hubId: "kaifeng", hubName: "개봉",
    objective: "개봉 경매장에서 청운패를 되찾는다" },
  { id: "dispose", hubId: "kaifeng", hubName: "개봉",
    objective: "되찾은 청운패의 처분을 정한다" },
  { id: "done", hubId: "kaifeng", hubName: "개봉",
    objective: "1막 완료 — 다음 막의 조건이 정해졌다" },
];
export const STORY_FINAL_STAGE = STORY_STAGES.length - 1;

export const STORY_BRANCHES = {
  orthodox: { id: "orthodox", name: "정파식 공개 회수", faction: "jeongpa",
    allyId: "seol", method: "설연화와 함께 경매장에 들어가 공개적으로 패를 회수한다",
    foeCount: 2, foeHp: 60, foeDmg: 6, buyoutGold: 0 },
  sapa: { id: "sapa", name: "사파식 뒷거래", faction: "sapa",
    allyId: "gu", method: "구무진의 연줄로 뒷거래하거나, 틀어지면 힘으로 빼낸다",
    foeCount: 2, foeHp: 55, foeDmg: 6, buyoutGold: 80 },
  magyo: { id: "magyo", name: "마교식 기습", faction: "magyo",
    allyId: "jeok", method: "적소천과 기습해 경매가 열리기 전에 패를 가로챈다",
    foeCount: 1, foeHp: 75, foeDmg: 8, buyoutGold: 0 },
  independent: { id: "independent", name: "홀로 회수", faction: "nangin",
    allyId: null, method: "어느 진영에도 기대지 않고 혼자 패를 되찾는다",
    foeCount: 3, foeHp: 50, foeDmg: 5, buyoutGold: 0 },
};

export function emptyStoryState() {
  return { act: 1, stage: 0, branch: null, disposition: null,
    relations: { seol: 0, gu: 0, jeok: 0 }, choices: {}, flags: {},
    act2Unlock: null, completedAtGameMin: null, act2Stage: 0,
    act2Choice: null, completedAct2AtGameMin: null, act3Condition: null };
}
const clampRelation = (v) => Math.max(-100, Math.min(100, Math.round(v)));
export function relationLabel(v) {
  return v >= 60 ? "맹우" : v >= 30 ? "신뢰" : v >= 10 ? "호의"
    : v > -10 ? "보통" : v > -30 ? "냉담" : "원수";
}

/** 1막 해법·처분으로 갈리는 2막 다섯 갈래. 배신은 해법과 무관하게 추적전. */
export const STORY_ACT2_ROUTES = {
  orthodox: { id: "orthodox", title: "맹주령 공개", startCharId: "seol",
    clueCharId: "gu", startHubId: "inn_village", clueHubId: "luoyang",
    clashHubId: "kaifeng",
    startText: "설연화가 무림맹 대회에서 청운패와 습격 장부를 함께 공개하려 한다",
    clueText: "구무진에게 그날 습격을 지시한 자의 이름이 적힌 쪽지를 받는다",
    clashText: "개봉에서 공개를 막으려는 맹 내부 살수와 맞선다",
    foeName: "맹 내부 살수", foeCount: 3, foeHp: 70, foeDmg: 7, buyoutGold: 0,
    truthLabel: "장부까지 공개해 배후를 밝힌다",
    mercyLabel: "설무극의 누명만 벗기고 맹의 체면은 지킨다",
    truthEnding: "배후의 이름이 공개되자 무림맹이 흔들렸다. 설무극은 명예를 되찾았고, 당신은 맹이 두려워하는 증인이 됐다.",
    mercyEnding: "설무극의 누명은 벗겨졌지만 배후는 그림자에 남았다. 설연화는 빚을 기억하겠다고 했다." },
  sapa: { id: "sapa", title: "암시장 장부", startCharId: "gu",
    clueCharId: "seol", startHubId: "luoyang", clueHubId: "inn_village",
    clashHubId: "kaifeng",
    startText: "구무진이 하오문 장부의 다음 쪽을 훔쳐 동생의 빚 문서를 지우려 한다",
    clueText: "설연화에게 장부를 보관한 암시장 중간책의 얼굴을 확인한다",
    clashText: "개봉 암시장에서 장부를 지키는 하오문 해결사와 맞선다",
    foeName: "하오문 해결사", foeCount: 3, foeHp: 65, foeDmg: 7, buyoutGold: 100,
    truthLabel: "장부를 불태워 빚 문서까지 없앤다",
    mercyLabel: "장부를 팔아 구무진 형제를 빼낸다",
    truthEnding: "장부가 재가 되자 빚 문서도 효력을 잃었다. 하오문은 당신을 위험한 방화범으로 기록했다.",
    mercyEnding: "장부는 새 주인에게 넘어갔고 구무진의 동생은 풀려났다. 강호의 빚은 주인만 바뀌었다." },
  magyo: { id: "magyo", title: "서열 회복", startCharId: "jeok",
    clueCharId: "gu", startHubId: "kaifeng", clueHubId: "luoyang",
    clashHubId: "kaifeng",
    startText: "적소천이 청운패로 되찾은 서열을 굳히려 교의 다음 임무를 전한다",
    clueText: "구무진에게 정파 추적대의 매복 장소를 산다",
    clashText: "개봉에서 적소천을 노리는 정파 추적대와 맞선다",
    foeName: "정파 추적대원", foeCount: 3, foeHp: 75, foeDmg: 8, buyoutGold: 0,
    truthLabel: "추적대를 끝까지 쫓아 교의 위엄을 세운다",
    mercyLabel: "물러나는 추적대를 살려 보내 소문을 이용한다",
    truthEnding: "추적대는 무너졌고 적소천의 서열은 굳어졌다. 정파에는 당신의 악명이 더해졌다.",
    mercyEnding: "살아 돌아간 추적대가 공포를 퍼뜨렸다. 적소천은 칼보다 소문이 빠르다고 웃었다." },
  independent: { id: "independent", title: "패의 주인", startCharId: "seol",
    clueCharId: "gu", startHubId: "inn_village", clueHubId: "luoyang",
    clashHubId: "kaifeng",
    startText: "세 진영이 청운패의 보관자를 정하자고 다시 모인다",
    clueText: "구무진에게 세 진영 제안의 숨은 조건을 듣는다",
    clashText: "개봉에서 패를 강탈하려는 무명 살수와 맞선다",
    foeName: "패를 노리는 무명 살수", foeCount: 4, foeHp: 60, foeDmg: 7,
    buyoutGold: 90,
    truthLabel: "패를 공개 보관해 어느 진영도 독점하지 못하게 한다",
    mercyLabel: "패를 설연화에게 맡기고 강호의 판단을 기다린다",
    truthEnding: "청운패는 공개 보관됐고 세 진영 모두 당신을 눈치 보기 시작했다.",
    mercyEnding: "설연화가 패를 맡았다. 어느 진영도 만족하지 못했지만, 적어도 피는 멈췄다." },
  pursuit: { id: "pursuit", title: "추적", startCharId: "seol",
    clueCharId: "gu", startHubId: "inn_village", clueHubId: "luoyang",
    clashHubId: "kaifeng",
    startText: "옛 동료가 청운패를 챙긴 당신을 찾아왔다",
    clueText: "구무진에게 추적자가 원하는 진짜 대가를 듣는다",
    clashText: "개봉에서 추적자가 고용한 살수와 맞선다",
    foeName: "추적자의 살수", foeCount: 3, foeHp: 70, foeDmg: 8,
    buyoutGold: 120,
    truthLabel: "패의 행방을 밝히고 용서를 구한다",
    mercyLabel: "대가만 치르고 각자 길을 간다",
    truthEnding: "진실을 밝히자 추적은 끝났다. 관계는 예전 같지 않지만 원한의 칼은 거둬졌다.",
    mercyEnding: "대가로 추적은 멈췄다. 약속을 저버린 이름은 강호에 남았다." },
};
export function storyAct2RouteId(state) {
  if (!state.branch || !state.disposition) return null;
  return state.disposition === "betray" ? "pursuit" : state.branch;
}
export function storyAct2RouteDef(state) {
  const id = storyAct2RouteId(state);
  if (!id) return null;
  const def = { ...STORY_ACT2_ROUTES[id] };
  if (id === "pursuit") {
    // 배신한 동행이 추적자다. 홀로 회수였다면 설연화가 쫓는다.
    const ally = STORY_BRANCHES[state.branch].allyId;
    if (ally) {
      def.startCharId = ally;
      def.startHubId = storyCharById(ally).homeHubId;
      def.clueCharId = ally === "gu" ? "seol" : "gu";
      def.clueHubId = storyCharById(def.clueCharId).homeHubId;
    }
  }
  return def;
}

/** 현재 단계의 목적지 거점 (지도 ★ 표시·HUD용). 완료면 null. */
export function storyObjectiveHubId(state) {
  if (state.stage < STORY_FINAL_STAGE) return STORY_STAGES[state.stage].hubId;
  const def = storyAct2RouteDef(state);
  if (!def || state.act2Stage >= 4) return null;
  return state.act2Stage === 0 ? def.startHubId
    : state.act2Stage === 1 ? def.clueHubId : def.clashHubId;
}
export function storyObjectiveText(state) {
  if (state.stage < STORY_FINAL_STAGE)
    return STORY_STAGES[Math.min(state.stage, STORY_FINAL_STAGE)].objective;
  const def = storyAct2RouteDef(state);
  if (!def) return "1막 완료";
  if (state.act2Stage >= 4) return `2막 「${def.title}」 완료`;
  const start = storyCharById(def.startCharId).name;
  const clue = storyCharById(def.clueCharId).name;
  return state.act2Stage === 0 ? `${start}에게 2막 「${def.title}」을(를) 시작한다`
    : state.act2Stage === 1 ? `${clue}에게 단서를 확인한다 — ${def.clueText}`
    : state.act2Stage === 2 ? def.clashText
    : `2막 「${def.title}」의 결단을 내린다`;
}

export function storyCharsAtHub(state, hubId) {
  const byId = (id) => storyCharById(id);
  if (state.stage >= STORY_FINAL_STAGE) {
    const def = storyAct2RouteDef(state);
    if (def && state.act2Stage >= 2 && state.act2Stage <= 3)
      return hubId === def.clashHubId ? [...STORY_CHARACTERS] : [];
    return STORY_CHARACTERS.filter((c) => c.homeHubId === hubId);
  }
  switch (state.stage) {
    case 0: return hubId === "inn_village" ? [byId("seol")] : [];
    case 1:
      if (hubId === "luoyang") return [byId("gu")];
      if (hubId === "inn_village") return [byId("seol")];
      return [];
    case 2: return hubId === "kaifeng" ? [byId("jeok")] : [];
    case 3: case 4: case 5:
      return hubId === "kaifeng" ? [...STORY_CHARACTERS] : [];
    default:
      return STORY_CHARACTERS.filter((c) => c.homeHubId === hubId);
  }
}
export const STORY_KAIFENG_SPOTS = {
  seol: [8, 88], gu: [-8, 88], jeok: [56, 20],
};
export function storySpotFor(state, char, hubId) {
  if (hubId === "kaifeng" && ((state.stage >= 3 && state.stage <= 5) ||
      (state.stage >= STORY_FINAL_STAGE && state.act2Stage >= 2 && state.act2Stage <= 3)))
    return STORY_KAIFENG_SPOTS[char.id];
  return char.spot;
}

function effects(state, headline, detail, extra = {}) {
  return { ok: true, state, gold: 0, standing: 0, credit: 0, contribution: 0,
    ledger: [], factionGrudges: {}, headline, detail, ...extra };
}
const fail = (state, reason) =>
  ({ ...effects(state, "", ""), ok: false, reason });
function clone(state) {
  return { ...state, relations: { ...state.relations },
    choices: { ...state.choices }, flags: { ...state.flags },
    act2Unlock: state.act2Unlock
      ? { ...state.act2Unlock, requires: { ...state.act2Unlock.requires } } : null };
}
const bump = (state, id, delta) => {
  state.relations[id] = clampRelation(state.relations[id] + delta);
};

export function acceptAct1(state, accept) {
  if (state.stage !== 0) return fail(state, "이미 1막이 진행 중이다");
  const next = clone(state);
  if (!accept) {
    if (!next.flags.refusedSeol) { next.flags.refusedSeol = true; bump(next, "seol", -2); }
    return effects(next, "설연화의 부탁을 거절했다",
      "설연화: “마음이 바뀌면 객잔 마을로 오세요. 패가 경매에 오르기 전에요.”");
  }
  next.stage = 1;
  bump(next, "seol", 5);
  return effects(next, "★ 주이야기 1막 「청운패」 시작",
    "설연화: “패의 행방은 낙양 개방 골목의 구무진이 알아요. 그날 표행의 생존자죠.”");
}

export const GU_INFO_PRICE = 30;
export const GU_DEBT_GOLD = 40;
export const GU_CREDIT_MIN = 35;

export function guInfoChoice(state, choice, ctx) {
  if (state.stage !== 1) return fail(state, "구무진과 거래할 단계가 아니다");
  const next = clone(state);
  next.choices.guInfo = choice;
  const reveal = "구무진: “패는 개봉 암시장 경매에 오르오. 천마신교 잠입자 적소천도 노리고 있지. 홍등가에서 만나 보시오.”";
  switch (choice) {
    case "pay":
      if (ctx.gold < GU_INFO_PRICE)
        return fail(state, `정보값 ${GU_INFO_PRICE}냥이 부족하다`);
      next.stage = 2; bump(next, "gu", 12);
      return effects(next, "정보값 30냥을 치렀다", reveal,
        { gold: -GU_INFO_PRICE, credit: 2 });
    case "promise":
      next.stage = 2; next.flags.guDebt = true; bump(next, "gu", 4);
      return effects(next, "패를 찾으면 몫을 나누기로 약속했다",
        `${reveal} (빚 ${GU_DEBT_GOLD}냥이 1막 끝에 정산된다)`);
    case "credit":
      if (ctx.credit < GU_CREDIT_MIN)
        return fail(state, `신용 ${GU_CREDIT_MIN} 이상이어야 외상이 된다 (지금 ${Math.round(ctx.credit)})`);
      next.stage = 2; next.flags.guDebt = true; bump(next, "gu", 8);
      return effects(next, "신용으로 외상을 텄다",
        `${reveal} (빚 ${GU_DEBT_GOLD}냥이 1막 끝에 정산된다)`, { credit: -2 });
    case "threaten":
      next.stage = 2; next.flags.guThreatened = true; bump(next, "gu", -15);
      return effects(next, "협박해 정보를 뜯어냈다", reveal,
        { credit: -6, standing: -3,
          ledger: [{ subject: "story_gu_mujin", kind: "grudge", amount: 10,
            reason: "정보를 협박으로 뜯어감" }] });
    default:
      return fail(state, "모르는 거래 방식이다");
  }
}

export function meetJeok(state) {
  if (state.stage !== 2) return fail(state, "적소천과 접선할 단계가 아니다");
  const next = clone(state);
  next.stage = 3;
  bump(next, "jeok", 3);
  return effects(next, "적소천의 제안을 들었다",
    "적소천: “설연화는 누명, 구무진은 빚, 나는 서열. 패 하나에 세 사람의 인생이 걸렸지. 누구와 함께할 텐가?” 세 사람이 개봉에 모였다.");
}

const HOSTILE_PAIRS = new Set(["jeongpa>magyo", "magyo>jeongpa"]);

export function chooseBranch(state, branch, ctx) {
  if (state.stage !== 3) return fail(state, "편을 고를 단계가 아니다");
  const def = STORY_BRANCHES[branch];
  if (!def) return fail(state, "모르는 해법이다");
  const next = clone(state);
  next.branch = branch;
  next.stage = 4;
  next.choices.branch = branch;
  const ledger = [];
  const factionGrudges = {};
  let standing = 0, credit = 0, contribution = 0;
  const ally = def.allyId ? storyCharById(def.allyId) : null;
  if (ally) {
    bump(next, ally.id, 10);
    for (const c of STORY_CHARACTERS)
      if (c.id !== ally.id) bump(next, c.id, -8);
  } else {
    bump(next, "seol", -5); bump(next, "gu", 5); credit += 3;
  }
  const match = ctx.faction === def.faction;
  const hostile = HOSTILE_PAIRS.has(`${ctx.faction}>${def.faction}`);
  if (match && ally) {
    bump(next, ally.id, 10);
    if (ctx.sectFaction === def.faction) contribution = 15;
  } else if (hostile && ally) {
    if (ctx.faction === "jeongpa") standing = -8; else credit = -6;
    factionGrudges[ctx.faction] = 15;
    ledger.push({ subject: ally.npcId, kind: "gratitude", amount: 10,
      reason: "원수 진영임에도 편에 서 줌" });
  } else if (ctx.faction === "nangin" && ally) {
    credit += 2;
  }
  const allyText = ally ? `${ally.name}와(과) 함께한다` : "홀로 간다";
  return effects(next, `★ ${def.name} — ${allyText}`,
    `${def.method}. ${hostile ? "원수 진영의 편에 섰다는 소문이 퍼질 것이다." :
      match ? "같은 진영의 일이라 대우가 다르다." : ""}`,
    { standing, credit, contribution, ledger, factionGrudges });
}

export function recoveryPlan(state, method, ctx) {
  if (state.stage !== 4 || !state.branch)
    return fail(state, "패를 되찾을 단계가 아니다");
  const def = STORY_BRANCHES[state.branch];
  if (method === "buyout") {
    if (!def.buyoutGold) return fail(state, "이 해법에는 뒷거래가 없다");
    if (ctx.gold < def.buyoutGold)
      return fail(state, `뒷거래 값 ${def.buyoutGold}냥이 부족하다`);
    const next = clone(state);
    next.stage = 5;
    next.choices.recovery = "buyout";
    bump(next, "gu", 8);
    return effects(next, "뒷거래로 청운패를 빼냈다",
      "구무진: “피 안 보고 끝났소. 이제 패를 어쩔 거요?”",
      { gold: -def.buyoutGold, credit: 4 });
  }
  const next = clone(state);
  next.choices.recovery = "fight";
  return effects(next, "경매장으로 간다",
    `패를 노리는 살수 ${def.foeCount}명이 막아선다. 제압하면 패를 되찾는다.`);
}

export function completeRecoveryFight(state) {
  if (state.stage !== 4 || !state.branch)
    return fail(state, "패를 되찾을 단계가 아니다");
  const next = clone(state);
  next.stage = 5;
  const def = STORY_BRANCHES[state.branch];
  if (def.allyId) bump(next, def.allyId, 8);
  const standing = state.branch === "orthodox" ? 6
    : state.branch === "magyo" ? -6 : 0;
  return effects(next, "청운패를 되찾았다",
    state.branch === "orthodox"
      ? "공개 회수 현장을 본 사람들이 소문을 퍼뜨린다. 이제 패의 처분을 정할 차례다."
      : "패가 손에 들어왔다. 이제 처분을 정할 차례다.",
    { standing });
}

function act2For(branch, disposition) {
  if (disposition === "betray")
    return { route: "추적받는 자", allyId: null,
      antagonistId: STORY_BRANCHES[branch].allyId ?? "seol",
      conditionText: "2막 「추적」: 신용 20 이상으로 회복하면 옛 동료의 추적을 마주할 수 있다",
      requires: { minCredit: 20 } };
  switch (branch) {
    case "orthodox":
      return { route: "맹주령 공개", allyId: "seol", antagonistId: "jeok",
        conditionText: "2막 「맹주령 공개」: 평판 20 이상이면 무림맹 대회에서 패를 공개할 수 있다",
        requires: { minStanding: 20 } };
    case "sapa":
      return { route: "암시장 장부", allyId: "gu", antagonistId: "jeok",
        conditionText: "2막 「암시장 장부」: 신용 35 이상이면 하오문 장부의 다음 쪽을 볼 수 있다",
        requires: { minCredit: 35 } };
    case "magyo":
      return { route: "서열 회복", allyId: "jeok", antagonistId: "seol",
        conditionText: "2막 「서열 회복」: 평판 -10 이하(악명)이면 적소천이 교의 다음 임무를 전한다",
        requires: { maxStanding: -10 } };
    case "independent":
      return { route: "패의 주인", allyId: null, antagonistId: "jeok",
        conditionText: "2막 「패의 주인」: 신용 30 이상이면 세 진영의 제안을 모두 받아 비교할 수 있다",
        requires: { minCredit: 30 } };
  }
}
export function act2ConditionMet(unlock, ctx) {
  if (!unlock) return false;
  const r = unlock.requires;
  if (r.minStanding !== undefined && ctx.standing < r.minStanding) return false;
  if (r.maxStanding !== undefined && ctx.standing > r.maxStanding) return false;
  if (r.minCredit !== undefined && ctx.credit < r.minCredit) return false;
  return true;
}

export function resolveAct1(state, disposition, ctx) {
  if (state.stage !== 5 || !state.branch)
    return fail(state, "패의 처분을 정할 단계가 아니다");
  const branch = state.branch;
  const def = STORY_BRANCHES[branch];
  const next = clone(state);
  next.stage = STORY_FINAL_STAGE;
  next.disposition = disposition;
  next.choices.disposition = disposition;
  next.completedAtGameMin = ctx.gameMin;
  next.act2Unlock = act2For(branch, disposition);

  let gold = 0, standing = 0, credit = 0, contribution = 0;
  const ledger = [];
  const factionGrudges = {};
  const ally = def.allyId ? storyCharById(def.allyId) : null;

  let debtText = "";
  if (next.flags.guDebt) {
    next.flags.guDebt = false;
    if (disposition === "honor" && ctx.gold >= GU_DEBT_GOLD) {
      gold -= GU_DEBT_GOLD; bump(next, "gu", 6);
      debtText = ` 구무진 빚 ${GU_DEBT_GOLD}냥을 갚았다.`;
    } else if (disposition === "honor") {
      credit -= 8; bump(next, "gu", -10);
      debtText = " 구무진 빚을 갚지 못해 신용이 깎였다.";
      ledger.push({ subject: "story_gu_mujin", kind: "grudge", amount: 12,
        reason: "정보값 외상을 갚지 않음" });
    } else {
      bump(next, "gu", -12);
      debtText = " 구무진 빚까지 떼먹었다.";
      ledger.push({ subject: "story_gu_mujin", kind: "grudge", amount: 18,
        reason: "정보값 외상을 떼먹고 패까지 챙김" });
    }
  }

  if (disposition === "betray") {
    gold += 150; credit -= 15; standing -= 8;
    if (ally) {
      // 쌓은 관계가 있어도 배신은 원수 수준으로 떨어진다
      next.relations[ally.id] = Math.min(next.relations[ally.id] - 35, -30);
      ledger.push({ subject: ally.npcId, kind: "grudge", amount: 30,
        reason: "청운패를 챙겨 약속을 저버림" });
      factionGrudges[ally.faction] = (factionGrudges[ally.faction] || 0) + 20;
    } else {
      next.relations.seol = Math.min(next.relations.seol - 25, -30);
      ledger.push({ subject: "story_seol_yeonhwa", kind: "grudge", amount: 25,
        reason: "아버지의 패를 챙겨 떠남" });
      factionGrudges.jeongpa = 15;
    }
    return effects(next, "★ 1막 완료 — 패를 챙겨 떠났다",
      `암시장에 넘기면 150냥. 대신 약속을 저버린 이름이 남는다.${debtText} ${next.act2Unlock.conditionText}`,
      { gold, standing, credit, ledger, factionGrudges });
  }

  switch (branch) {
    case "orthodox":
      gold += 60; standing += 12; credit += 4;
      bump(next, "seol", 25); bump(next, "jeok", -15);
      ledger.push({ subject: "story_seol_yeonhwa", kind: "gratitude", amount: 30,
        reason: "청운패를 되찾아 누명을 벗겨 줌" });
      ledger.push({ subject: "story_jeok_socheon", kind: "grudge", amount: 15,
        reason: "맹주령 회수를 방해함" });
      factionGrudges.magyo = 10;
      if (ctx.sectFaction === "jeongpa") contribution = 20;
      break;
    case "sapa":
      gold += 120; credit += 10; standing -= 4;
      bump(next, "gu", 25); bump(next, "seol", -12);
      ledger.push({ subject: "story_gu_mujin", kind: "gratitude", amount: 25,
        reason: "패를 팔아 빚을 갚게 해 줌" });
      ledger.push({ subject: "story_seol_yeonhwa", kind: "grudge", amount: 12,
        reason: "아버지의 패가 암시장으로 사라짐" });
      if (ctx.sectFaction === "sapa") contribution = 20;
      break;
    case "magyo":
      gold += 90; standing -= 12; credit += 2;
      bump(next, "jeok", 25); bump(next, "seol", -20);
      ledger.push({ subject: "story_jeok_socheon", kind: "gratitude", amount: 25,
        reason: "청운패를 교에 바치게 해 줌" });
      ledger.push({ subject: "story_seol_yeonhwa", kind: "grudge", amount: 20,
        reason: "아버지의 패를 마교에 넘김" });
      factionGrudges.jeongpa = 20;
      if (ctx.sectFaction === "magyo") contribution = 20;
      break;
    case "independent":
      gold += 40; standing += 6; credit += 8;
      bump(next, "seol", 12); bump(next, "gu", 6); bump(next, "jeok", -6);
      ledger.push({ subject: "story_seol_yeonhwa", kind: "gratitude", amount: 18,
        reason: "어느 진영에도 넘기지 않고 누명을 벗겨 줌" });
      break;
  }
  const ending = branch === "orthodox"
    ? "설연화가 패를 무림맹에 공개했다. 설무극의 누명이 벗겨지기 시작했다."
    : branch === "sapa"
      ? "구무진이 패를 팔아 빚을 갚았다. 설연화의 눈빛이 차갑게 식었다."
      : branch === "magyo"
        ? "적소천이 패를 들고 밤길로 사라졌다. 정파에 의심의 씨앗이 뿌려졌다."
        : "패를 어느 진영에도 넘기지 않고 진실만 공개했다. 세 사람이 각자 다른 표정으로 떠났다.";
  return effects(next, `★ 1막 완료 — ${def.name}`, `${ending}${debtText} ${next.act2Unlock.conditionText}`,
    { gold, standing, credit, contribution, ledger, factionGrudges });
}

export const ACT2_CLUE_PRICE = 30;
/** 2막 시작: 1막 완료 + 해금 조건 충족 시에만. */
export function startAct2(state, ctx) {
  const def = storyAct2RouteDef(state);
  if (state.stage < STORY_FINAL_STAGE || !def || state.act2Stage !== 0)
    return fail(state, "2막을 시작할 단계가 아니다");
  if (!act2ConditionMet(state.act2Unlock, ctx))
    return fail(state, state.act2Unlock?.conditionText || "2막 조건이 충족되지 않았다");
  const next = clone(state);
  next.act = 2; next.act2Stage = 1; next.choices.act2Route = def.id;
  bump(next, def.startCharId, 5);
  return effects(next, `★ 주이야기 2막 「${def.title}」 시작`,
    `${def.startText}. 먼저 ${storyCharById(def.clueCharId).name}에게 단서를 확인하자.`);
}

/** 2막 단서: 관계가 좋으면 공짜, 아니면 정보값. 협박은 싸지만 관계·신용이 상한다. */
export function act2ClueChoice(state, method, ctx) {
  const def = storyAct2RouteDef(state);
  if (!def || state.act2Stage !== 1) return fail(state, "단서를 확인할 단계가 아니다");
  const next = clone(state);
  next.act2Stage = 2; next.choices.act2Clue = method;
  if (method === "threaten") {
    bump(next, def.clueCharId, -12);
    return effects(next, "협박해 단서를 얻었다",
      `${def.clueText}. 이제 개봉에서 결판을 낸다.`,
      { credit: -4, standing: -2,
        ledger: [{ subject: storyCharById(def.clueCharId).npcId,
          kind: "grudge", amount: 10, reason: "2막 단서를 협박으로 뜯어감" }] });
  }
  const free = state.relations[def.clueCharId] >= 20;
  if (!free && ctx.gold < ACT2_CLUE_PRICE)
    return fail(state, `단서 값 ${ACT2_CLUE_PRICE}냥이 부족하다`);
  bump(next, def.clueCharId, 6);
  return effects(next, free ? "믿음으로 단서를 받았다" : "단서 값을 치렀다",
    `${def.clueText}. 이제 개봉에서 결판을 낸다.`,
    { gold: free ? 0 : -ACT2_CLUE_PRICE, credit: free ? 2 : 0 });
}

/** 2막 대결: 전투 또는 돈으로 무마(갈래마다 가능 여부·값이 다르다). */
export function act2ConfrontationPlan(state, method, ctx) {
  const def = storyAct2RouteDef(state);
  if (!def || state.act2Stage !== 2) return fail(state, "대결할 단계가 아니다");
  if (method === "buyout") {
    if (!def.buyoutGold) return fail(state, "이 갈래는 돈으로 무마할 수 없다");
    if (ctx.gold < def.buyoutGold)
      return fail(state, `무마 값 ${def.buyoutGold}냥이 부족하다`);
    const next = clone(state);
    next.act2Stage = 3; next.choices.act2Confrontation = "buyout";
    bump(next, def.startCharId, 4);
    return effects(next, "돈으로 대결을 무마했다",
      "피는 피했지만 결단은 남았다.", { gold: -def.buyoutGold, credit: 3 });
  }
  const next = clone(state);
  next.choices.act2Confrontation = "fight";
  return effects(next, `★ ${def.clashText}`,
    `${def.foeName} ${def.foeCount}명이 막아선다. 제압하면 결단의 순간이 온다.`);
}
export function completeAct2Fight(state) {
  const def = storyAct2RouteDef(state);
  if (!def || state.act2Stage !== 2) return fail(state, "대결할 단계가 아니다");
  const next = clone(state);
  next.act2Stage = 3;
  bump(next, def.startCharId, 8);
  return effects(next, "대결에서 이겼다", "이제 마지막 결단을 내릴 차례다.",
    { standing: def.id === "magyo" ? -5 : def.id === "orthodox" ? 5 : 0 });
}

/** 2막 결단: 진실/공개(truth)와 온정/타협(mercy)으로 관계·평판·3막 조건이 갈린다. */
export function resolveAct2(state, choice, ctx) {
  const def = storyAct2RouteDef(state);
  if (!def || state.act2Stage !== 3) return fail(state, "결단할 단계가 아니다");
  const next = clone(state);
  next.act = 2; next.act2Stage = 4; next.act2Choice = choice;
  next.choices.act2Choice = choice;
  next.completedAct2AtGameMin = ctx.gameMin;
  next.act3Condition = choice === "truth"
    ? "3막 「강호의 판」: 평판 절댓값 40 이상이면 세 진영의 대표와 마주할 수 있다"
    : "3막 「강호의 판」: 신용 50 이상이면 세 진영의 대표와 마주할 수 있다";
  let gold = 0, standing = 0, credit = 0, contribution = 0;
  const ledger = [];
  const factionGrudges = {};
  if (choice === "truth") {
    standing = def.id === "magyo" ? -10 : 10; credit = 4; gold = 50;
    bump(next, def.startCharId, 15);
    ledger.push({ subject: storyCharById(def.startCharId).npcId,
      kind: "gratitude", amount: 25, reason: `2막 「${def.title}」에서 진실을 택함` });
  } else {
    standing = def.id === "magyo" ? 4 : 3; credit = 10; gold = 90;
    bump(next, def.startCharId, 8); bump(next, def.clueCharId, 8);
    ledger.push({ subject: storyCharById(def.startCharId).npcId,
      kind: "gratitude", amount: 15, reason: `2막 「${def.title}」에서 타협을 택함` });
  }
  if (def.id === "pursuit") {
    // 추적 종료: 옛 동행 관계가 일부 회복되고 진영 원한이 식을 길이 열린다.
    bump(next, def.startCharId, choice === "truth" ? 25 : 10);
    credit += choice === "truth" ? 8 : 2;
  }
  const sectFaction = ctx.sectFaction;
  if (sectFaction && ((def.id === "orthodox" && sectFaction === "jeongpa") ||
      (def.id === "sapa" && sectFaction === "sapa") ||
      (def.id === "magyo" && sectFaction === "magyo"))) contribution = 25;
  return effects(next, `★ 2막 완료 — 「${def.title}」`,
    `${choice === "truth" ? def.truthEnding : def.mercyEnding} ${next.act3Condition}`,
    { gold, standing, credit, contribution, ledger, factionGrudges });
}

export function storyEpilogueLine(state, charId) {
  if (state.stage < STORY_FINAL_STAGE || !state.branch) return null;
  const rel = state.relations[charId];
  if (state.act2Stage >= 4) {
    const def = storyAct2RouteDef(state);
    return `${storyCharById(charId).name}: “2막 「${def?.title}」의 결단은 강호에 남았소. 다음 판이 열리면 또 봅시다.” (관계 ${relationLabel(rel)})`;
  }
  const name = storyCharById(charId).name;
  if (state.disposition === "betray")
    return rel <= -30
      ? `${name}: “패를 챙겨 떠난 자가 무슨 낯으로…” (관계 ${relationLabel(rel)})`
      : `${name}: “소문은 들었소. 그 패, 오래 들고 있지 마시오.”`;
  return rel >= 30
    ? `${name}: “그때 일은 잊지 않겠어요. 다음 막이 열리면 함께하죠.” (관계 ${relationLabel(rel)})`
    : rel <= -10
      ? `${name}: “청운패 일은 끝났소. 우리 사이는 여기까지요.” (관계 ${relationLabel(rel)})`
      : `${name}: “청운패 일은 고마웠소. 강호에서 또 봅시다.”`;
}

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const BRANCHES = ["orthodox", "sapa", "magyo", "independent"];
export function sanitizeStoryState(raw) {
  const out = emptyStoryState();
  if (!isObj(raw)) return out;
  const stage = typeof raw.stage === "number" && Number.isFinite(raw.stage)
    ? Math.floor(raw.stage) : 0;
  if (stage < 0 || stage > STORY_FINAL_STAGE) return out;
  out.stage = stage;
  if (typeof raw.branch === "string" && BRANCHES.includes(raw.branch))
    out.branch = raw.branch;
  if (out.stage >= 4 && !out.branch) out.stage = 3;
  if (raw.disposition === "honor" || raw.disposition === "betray")
    out.disposition = raw.disposition;
  if (isObj(raw.relations))
    for (const c of STORY_CHARACTERS) {
      const v = raw.relations[c.id];
      if (typeof v === "number" && Number.isFinite(v))
        out.relations[c.id] = clampRelation(v);
    }
  if (isObj(raw.choices))
    for (const [k, v] of Object.entries(raw.choices))
      if (typeof v === "string") out.choices[k] = v;
  if (isObj(raw.flags))
    for (const [k, v] of Object.entries(raw.flags))
      if (typeof v === "boolean") out.flags[k] = v;
  if (typeof raw.completedAtGameMin === "number" &&
      Number.isFinite(raw.completedAtGameMin))
    out.completedAtGameMin = raw.completedAtGameMin;
  const act2Stage = typeof raw.act2Stage === "number" &&
      Number.isFinite(raw.act2Stage) ? Math.floor(raw.act2Stage) : 0;
  out.act2Stage = Math.max(0, Math.min(4, act2Stage));
  if (raw.act2Choice === "truth" || raw.act2Choice === "mercy")
    out.act2Choice = raw.act2Choice;
  if (typeof raw.completedAct2AtGameMin === "number" &&
      Number.isFinite(raw.completedAct2AtGameMin))
    out.completedAct2AtGameMin = raw.completedAct2AtGameMin;
  if (typeof raw.act3Condition === "string") out.act3Condition = raw.act3Condition;
  if (out.stage >= STORY_FINAL_STAGE && out.branch && out.disposition) {
    out.act2Unlock = act2For(out.branch, out.disposition);
  } else if (out.stage >= STORY_FINAL_STAGE) {
    out.stage = 5;
    out.completedAtGameMin = null;
  }
  if (out.stage < STORY_FINAL_STAGE || !out.branch || !out.disposition) {
    out.act2Stage = 0; out.act2Choice = null;
    out.completedAct2AtGameMin = null; out.act3Condition = null;
  } else if (out.act2Stage >= 4 && !out.act2Choice) {
    out.act2Stage = 3; out.completedAct2AtGameMin = null; out.act3Condition = null;
  }
  out.act = out.act2Stage > 0 ? 2 : 1;
  return out;
}

// ---------- 게임 상태 연동 ----------
export const storyState = () => (S.story ||= emptyStoryState());
const storyCtx = () => ({
  faction: S.faction,
  sectFaction: currentSect()?.faction ?? null,
  gold: S.player.gold, standing: S.player.standing,
  credit: S.player.credit, gameMin: S.gameMin,
});

/** 코어 효과 반영: 금화·평판·신용·공헌·은원 장부·진영 원한·관계 표시. */
export function applyStoryEffects(res) {
  if (!res.ok) { toast(res.reason, 3600); return false; }
  const p = S.player;
  const prevStage = storyState().stage, prevAct2 = storyState().act2Stage || 0;
  S.story = res.state;
  if (res.gold) p.gold = Math.max(0, p.gold + res.gold);
  if (res.standing) p.standing = clampStanding(p.standing + res.standing);
  if (res.credit) p.credit = Math.max(0, Math.min(100, p.credit + res.credit));
  let contribText = "";
  if (res.contribution > 0 && affiliation().sectId) {
    const gained = gainContribution(affiliation(), res.contribution);
    S.affiliation = gained.state;
    if (gained.gained) {
      contribText = ` · ${currentSect()?.name ?? "문파"} 공헌 +${gained.gained}`;
      if (gained.rankUp)
        contribText += ` (지위 ${rankName(currentSect().faction, gained.state.contribution)})`;
    }
  }
  for (const [faction, amount] of Object.entries(res.factionGrudges || {}))
    S.factionGrudges[faction] = (S.factionGrudges[faction] || 0) + amount;
  for (const e of res.ledger || [])
    addLedger(e.subject, "player", e.kind, e.amount, e.reason);
  syncStoryNpcDispositions();
  if (res.state.stage !== prevStage || (res.state.act2Stage || 0) !== prevAct2) playSfx("questComplete");
  const parts = [];
  if (res.gold) parts.push(`금화 ${res.gold > 0 ? "+" : ""}${res.gold}냥`);
  if (res.standing) parts.push(`평판 ${res.standing > 0 ? "+" : ""}${res.standing}`);
  if (res.credit) parts.push(`신용 ${res.credit > 0 ? "+" : ""}${res.credit}`);
  toast(`${res.headline}${parts.length ? ` (${parts.join(" · ")}${contribText})` : contribText}\n${res.detail}`, 6200);
  checkTitleChange();
  return true;
}

function syncStoryNpcDispositions() {
  const st = storyState();
  for (const n of S.npcs) {
    const c = storyCharByNpcId(n.id);
    if (c) n.disposition = Math.max(-100, Math.min(100, 20 + st.relations[c.id]));
  }
}

/**
 * 거점 로드 시 이 거점에 있어야 하는 주이야기 인물을 세운다
 * (hub-chunk loadLocation에서 호출). 주요 인물은 죽지 않는다 — 쓰러지거나
 * 확인 사살당해도 다음 방문에 물러났다 돌아온 것으로 다시 선다 (이야기 보호).
 */
export function spawnStoryNpcs() {
  if (S.wilderness) return [];
  const st = storyState();
  const placed = [];
  for (const char of storyCharsAtHub(st, S.locationId)) {
    const [sx, sz] = storySpotFor(st, char, S.locationId);
    const spot = safeSpawnNear(sx, sz);
    let npc = S.npcs.find((n) => n.id === char.npcId);
    if (!npc) {
      npc = makeNpc(char.npcId, `★${char.name}`, spot.x, spot.z,
        char.color, char.line, char.role, spot.y);
    }
    npc.name = `★${char.name}`;
    npc.line = storyEpilogueLine(st, char.id) || char.line;
    npc.job = "story";
    npc.faction = char.faction;
    npc.storyCharId = char.id;
    npc.schedule = null; // 일과로 자리를 비우지 않는다 (목적지 인물)
    npc.wanderRadius = 1.5;
    npc.maxHp = 110; npc.hp = 110; npc.dmg = 7;
    npc.dead = false; npc.downed = false; npc.active = true;
    npc.hostileT = 0; npc.fleeT = 0; npc.surrendered = false;
    npc.home.set(spot.x, spot.y, spot.z);
    npc.pos.set(spot.x, spot.y, spot.z);
    npc.mesh.group.visible = true;
    npc.mesh.group.rotation.z = 0;
    npc.mesh.group.position.copy(npc.pos);
    placed.push(npc);
  }
  syncStoryNpcDispositions();
  return placed;
}

// 이야기 전투: 살수는 런타임 상태다 (세이브에 없음 — 떠나면 다시 시작).
let activeFoeIds = [], activeFightAct = 1;
function spawnStoryFoes(def, foeName, line) {
  activeFoeIds = [];
  for (let i = 0; i < def.foeCount; i++) {
    const id = `story_foe_${i}`;
    const ang = (i / Math.max(1, def.foeCount)) * Math.PI * 2;
    const x = S.player.pos.x + Math.sin(ang) * 7;
    const z = S.player.pos.z + Math.cos(ang) * 7;
    const spot = safeSpawnNear(x, z);
    let foe = S.npcs.find((n) => n.id === id);
    if (!foe) foe = makeNpc(id, foeName, spot.x, spot.z,
      0x3a2a3a, line, "bandit", spot.y);
    foe.name = foeName; foe.line = line;
    foe.job = "story_foe";
    foe.aggressor = true;
    foe.maxHp = def.foeHp; foe.hp = def.foeHp; foe.dmg = def.foeDmg;
    foe.dead = false; foe.downed = false; foe.active = true;
    foe.hostileT = 30; foe.fleeT = 0; foe.surrendered = false;
    foe.schedule = null; foe.wanderRadius = 1;
    foe.home.set(spot.x, spot.y, spot.z);
    foe.pos.set(spot.x, spot.y, spot.z);
    foe.mesh.group.visible = true;
    foe.mesh.group.rotation.z = 0;
    foe.mesh.group.position.copy(foe.pos);
    activeFoeIds.push(id);
  }
  return true;
}
export function startStoryRecoveryFight() {
  const st = storyState();
  setArmed(true, true);
  if (!applyStoryEffects(recoveryPlan(st, "fight", storyCtx()))) return false;
  activeFightAct = 1;
  return spawnStoryFoes(STORY_BRANCHES[st.branch], "패를 노리는 살수",
    "청운패는 우리 것이다!");
}
export function startStoryAct2Fight() {
  const st = storyState();
  const def = storyAct2RouteDef(st);
  if (!def) return false;
  setArmed(true, true);
  if (!applyStoryEffects(act2ConfrontationPlan(st, "fight", storyCtx()))) return false;
  activeFightAct = 2;
  return spawnStoryFoes(def, def.foeName, "이 일은 여기서 끝낸다!");
}

/** sim 틱: 살수 전원 제압 시 회수 완료. 거점을 떠나면 전투는 없던 일이 된다. */
export function updateStory() {
  if (!activeFoeIds.length) return;
  const st = storyState();
  const inFight = activeFightAct === 2
    ? st.act2Stage === 2 : st.stage === 4;
  if (S.wilderness || S.locationId !== "kaifeng" || !inFight) {
    activeFoeIds = [];
    return;
  }
  const foes = activeFoeIds.map((id) => S.npcs.find((n) => n.id === id));
  if (foes.some((f) => !f)) { activeFoeIds = []; return; }
  if (foes.every((f) => f.dead || f.downed || f.surrendered)) {
    const act = activeFightAct;
    activeFoeIds = [];
    applyStoryEffects(act === 2 ? completeAct2Fight(st) : completeRecoveryFight(st));
    if (act === 2) spawnStoryNpcs();
  }
}

/** HUD 한 줄: 절차 의뢰(📜)와 구분되는 ★ 주이야기 표시. */
export function storyHudLine() {
  const st = storyState();
  if (st.stage >= STORY_FINAL_STAGE) {
    const def = storyAct2RouteDef(st);
    if (st.act2Stage >= 4)
      return `★ 주이야기 2막 「${def.title}」 완료 — ${st.act3Condition || ""}`;
    if (st.act2Stage > 0)
      return `★ 주이야기 2막 「${def.title}」: ${storyObjectiveText(st)}`;
    const met = act2ConditionMet(st.act2Unlock,
      { standing: S.player.standing, credit: S.player.credit });
    return `★ 주이야기 1막 「${STORY_TITLE}」 완료 (${STORY_BRANCHES[st.branch].name}` +
      `${st.disposition === "betray" ? " · 배신" : ""}) — ${st.act2Unlock.conditionText}` +
      `${met ? " (조건 충족)" : ""}`;
  }
  return `★ 주이야기 1막 「${STORY_TITLE}」: ${storyObjectiveText(st)}`;
}

/** 상세 패널 한 줄: 인물 관계 + 선택 기록. */
export function storyDetailLine() {
  const st = storyState();
  const rels = STORY_CHARACTERS.map((c) =>
    `${c.name} ${relationLabel(st.relations[c.id])}(${st.relations[c.id] > 0 ? "+" : ""}${st.relations[c.id]})`)
    .join(" · ");
  const branch = st.branch ? ` · 해법 ${STORY_BRANCHES[st.branch].name}` : "";
  const def = storyAct2RouteDef(st);
  const act2 = def && st.act2Stage > 0
    ? ` · 2막 「${def.title}」 ${st.act2Stage >= 4 ? "완료" : `${st.act2Stage}/3단계`}` : "";
  return `★ 이야기 관계: ${rels}${branch}${act2}`;
}

/**
 * 주이야기 인물 메뉴 옵션 (actions.js가 상호작용 메뉴 맨 앞에 붙인다).
 * showMenu는 선택 서브메뉴용 콜백.
 */
export function storyMenuOptions(npc, showMenu) {
  const char = storyCharByNpcId(npc.id);
  if (!char) return [];
  const st = storyState();
  const opts = [];
  const rel = `${char.title} · 관계 ${relationLabel(st.relations[char.id])}`;
  if (st.stage === 0 && char.id === "seol") {
    opts.push({ label: `★ 사연을 듣고 돕는다 (${rel})`, fn: () =>
      showMenu(`★${char.name}: “아버지 설무극은 청운표국 표두였어요. 10년 전 맹주령 청운패를 호송하다 습격을 받았고, 패가 사라지자 빼돌렸다는 누명을 썼죠. 그 패가 다시 나타났어요.”`,
        [{ label: "★ 돕겠다 — 패의 행방부터 찾자", fn: () =>
            applyStoryEffects(acceptAct1(storyState(), true)) },
         { label: "지금은 돕지 않는다", fn: () =>
            applyStoryEffects(acceptAct1(storyState(), false)) }]) });
  } else if (st.stage === 1 && char.id === "gu") {
    opts.push({ label: `★ 청운패의 행방을 묻는다 (${rel})`, fn: () =>
      showMenu(`★${char.name}: “그날 표행에서 살아남은 건 나뿐이오. 패가 어디 있는지도 알지. 정보값은 ${GU_INFO_PRICE}냥, 외상은 신용 ${GU_CREDIT_MIN}부터요.”`,
        [{ label: `★ 정보값 ${GU_INFO_PRICE}냥을 낸다`, fn: () =>
            applyStoryEffects(guInfoChoice(storyState(), "pay", storyCtx())) },
         { label: `★ 신용으로 외상 (신용 ${GU_CREDIT_MIN}+, 빚 ${GU_DEBT_GOLD}냥)`, fn: () =>
            applyStoryEffects(guInfoChoice(storyState(), "credit", storyCtx())) },
         { label: `★ 패를 찾으면 몫을 나눈다고 약속 (빚 ${GU_DEBT_GOLD}냥)`, fn: () =>
            applyStoryEffects(guInfoChoice(storyState(), "promise", storyCtx())) }]) });
  } else if (st.stage === 1 && char.id === "seol") {
    opts.push({ label: "★ 진행 상황을 전한다", fn: () =>
      toast(`★${char.name}: “구무진은 낙양 개방 골목에 있어요. 그날 진실을 아는 유일한 사람이에요.”`, 4200) });
  } else if (st.stage === 2 && char.id === "jeok") {
    opts.push({ label: `★ 제안을 듣는다 (${rel})`, fn: () =>
      showMenu(`★${char.name}: “패를 교에 바치면 내 서열이 돌아온다. 설연화의 누명도, 구무진의 빚도 내 알 바 아니지. 함께하면 값은 치르겠다.”`,
        [{ label: "★ 세 사람의 제안을 모두 듣고 고르겠다", fn: () => {
            if (applyStoryEffects(meetJeok(storyState()))) spawnStoryNpcs();
          } }]) });
  } else if (st.stage === 3) {
    opts.push({ label: `★ 누구와 함께 패를 되찾을까 (${rel})`, fn: () =>
      showMenu("★ 청운패를 되찾는 해법을 고른다 — 진영과 관계가 갈린다",
        Object.values(STORY_BRANCHES).map((def) => ({
          label: `★ ${def.name}: ${def.method}`,
          fn: () => applyStoryEffects(chooseBranch(storyState(), def.id, storyCtx())),
        }))) });
  } else if (st.stage === 4) {
    const def = STORY_BRANCHES[st.branch];
    const isAlly = def.allyId === char.id || (!def.allyId && char.id === "seol");
    if (isAlly) {
      opts.push({ label: `★ 경매장으로 간다 (${def.name}, 살수 ${def.foeCount}명)`,
        fn: () => startStoryRecoveryFight() });
      if (def.buyoutGold)
        opts.push({ label: `★ 뒷거래로 빼낸다 (${def.buyoutGold}냥, 전투 없음)`,
          fn: () => applyStoryEffects(recoveryPlan(storyState(), "buyout", storyCtx())) });
    } else {
      opts.push({ label: "★ 각오를 묻는다", fn: () =>
        toast(`★${char.name}: “${def.name}이라… 후회하지 마시오.”`, 3600) });
    }
  } else if (st.stage === 5) {
    const def = STORY_BRANCHES[st.branch];
    const isAlly = def.allyId === char.id || (!def.allyId && char.id === "seol");
    if (isAlly) {
      opts.push({ label: "★ 청운패의 처분을 정한다", fn: () =>
        showMenu("★ 되찾은 청운패 — 약속대로 할 것인가, 챙겨 떠날 것인가",
          [{ label: `★ 약속대로 한다 (${def.name}의 결말)`, fn: () =>
              applyStoryEffects(resolveAct1(storyState(), "honor", storyCtx())) },
           { label: "패를 챙겨 떠난다 (150냥, 신용·평판 하락, 원한)", fn: () =>
              applyStoryEffects(resolveAct1(storyState(), "betray", storyCtx())) }]) });
    }
  } else if (st.stage >= STORY_FINAL_STAGE) {
    const def = storyAct2RouteDef(st);
    if (def && st.act2Stage === 0 && char.id === def.startCharId) {
      const met = act2ConditionMet(st.act2Unlock,
        { standing: S.player.standing, credit: S.player.credit });
      opts.push({ label: `★ 2막 「${def.title}」 ${met ? "시작한다" : "조건을 확인한다"} (${rel})`,
        fn: () => met
          ? showMenu(`★${char.name}: “${def.startText}.”`,
              [{ label: `★ 2막을 시작한다`, fn: () =>
                  applyStoryEffects(startAct2(storyState(), storyCtx())) }])
          : toast(`★ ${st.act2Unlock.conditionText}`, 5200) });
    } else if (def && st.act2Stage === 1 && char.id === def.clueCharId) {
      const free = st.relations[char.id] >= 20;
      opts.push({ label: `★ 2막 단서를 확인한다 (${free ? "믿음으로 무료" : `${ACT2_CLUE_PRICE}냥`})`,
        fn: () => showMenu(`★${char.name}: “단서는 있소. 값은 관계에 따라 다르지.”`,
          [{ label: `★ 단서를 받는다${free ? "" : ` (${ACT2_CLUE_PRICE}냥)`}`, fn: () =>
              applyStoryEffects(act2ClueChoice(storyState(), "ask", storyCtx())) }]) });
    } else if (def && st.act2Stage === 2 && char.id === def.startCharId) {
      opts.push({ label: `★ 대결에 나선다 (${def.foeName} ${def.foeCount}명)`,
        fn: () => startStoryAct2Fight() });
      if (def.buyoutGold)
        opts.push({ label: `★ 돈으로 무마한다 (${def.buyoutGold}냥, 전투 없음)`,
          fn: () => {
            if (applyStoryEffects(act2ConfrontationPlan(storyState(), "buyout", storyCtx())))
              spawnStoryNpcs();
          } });
    } else if (def && st.act2Stage === 3 && char.id === def.startCharId) {
      opts.push({ label: `★ 2막의 결단을 내린다`, fn: () =>
        showMenu(`★ 2막 「${def.title}」 — 마지막 결단`,
          [{ label: `★ ${def.truthLabel}`, fn: () =>
              applyStoryEffects(resolveAct2(storyState(), "truth", storyCtx())) },
           { label: `★ ${def.mercyLabel}`, fn: () =>
              applyStoryEffects(resolveAct2(storyState(), "mercy", storyCtx())) }]) });
    } else {
      const line = storyEpilogueLine(st, char.id);
      if (line) opts.push({ label: "★ 청운패 일의 후일담", fn: () => toast(line, 4600) });
    }
  }
  // 사연은 언제든 들을 수 있다 (인물 아크 표시)
  opts.push({ label: `★ ${char.name}의 사연`, fn: () =>
    toast(`★${char.name} (${char.title}): ${char.arc}`, 6200) });
  return opts;
}
