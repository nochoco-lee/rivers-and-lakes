// 문파/세력 적대 반응 규칙 (엔진 독립 코어, docs/sect-hostility.md).
// 핵심: 소속이 다르면 문파는 경계하고, 목격된 살인은 문파 전체를 적으로 만든다.
// 아무도 못 본 범죄는 즉시 적대가 아니다 — 증거 조사(docs/evidence-investigation.md)가
// 지목으로 이어질 때 비로소 세력이 안다.

import type { CrimeType, Faction } from "./types.ts";
import { isHostileFaction } from "./faction-relations.ts";

/** 거점 세력. 플레이어 소속(Faction)과 달리 중립/세외/혈교가 있다. */
export type HubFaction = "jeongpa" | "sapa" | "magyo" | "blood" | "seoe" | "neutral";

/** 경계 단계: 0 평온, 1 경계(감시·따라다님), 2 경고(나가라고 함), 3 적대(공격). */
export type AlertStage = 0 | 1 | 2 | 3;
export const ALERT_STAGE_NAME: Record<AlertStage, string> = {
  0: "평온", 1: "경계", 2: "경고", 3: "적대",
};

export interface AlertInput {
  playerFaction: Faction;
  hubFaction: HubFaction;
  /** 거점 종류: sect/magyo/sapa 같은 본거지인가, city/village 같은 열린 곳인가 */
  hubKind: string;
  standing: number;   // 평판 -100~100
  credit: number;     // 신용 0~100 (사파 구역 판정)
  disguised: boolean; // 위장 중이면 소속이 한 단계 덜 드러난다
  /** 이 거점 세력과 쌓인 원한 (문파 내 살인 등). 0이면 없음 */
  sectGrudge: number;
  /** 같은 진영 다른 문파와 쌓인 원한 — 소문으로 경계가 오른다 */
  alliedGrudge: number;
  /** 이 거점에서 범죄가 목격·지목돼 세력이 플레이어를 아는가 */
  knownCriminal: boolean;
  /** 접경 전선 세력도 -100(마교)~+100(정파). 접경 거점 경계에만 영향 (frontline.ts) */
  frontBalance?: number;
}

const isHomeGround = (kind: string) =>
  kind === "sect" || kind === "magyo" || kind === "sapa" || kind === "seoe";
/** 접경 거점인가 (혈운관 전초·황사진 시장). 본거지와 도시의 중간 규칙을 쓴다. */
export function isBorderHub(kind: string): boolean {
  return kind === "border";
}

/**
 * 원수지간 — 발견하면 경고 없이 바로 검부터 뽑는다.
 * 정↔마에 더해 혈교(blood)는 정파·마교·사파 모두와 원수다(삼파전, faction-relations.ts).
 */
export function isBloodEnemy(player: Faction, hub: HubFaction | string): boolean {
  return isHostileFaction(player, hub);
}

export type EncounterContext = "home" | "city" | "border" | "wilderness";
export type EncounterReaction = "attack" | "watch" | "flee" | "none";

/**
 * 정·마가 마주쳤을 때의 반응. 본거지든 도시든 접경이든, 위장하지 않은
 * 원수는 발견 즉시 공격 대상이다. 위장 중이면 경계까지만, 위장이 풀리면
 * 그 자리에서 적대로 바뀐다. 도시 일반인은 마교인을 보면 도망친다.
 * 사파는 원수가 아니다 — 막고 경계할 뿐, 발견 즉시 공격하지 않는다.
 */
export function encounterReaction(opts: {
  playerFaction: Faction;
  npcFaction: HubFaction;
  context: EncounterContext;
  disguised: boolean;
  standing: number;
}): EncounterReaction {
  if (isBloodEnemy(opts.playerFaction, opts.npcFaction))
    return opts.disguised ? "watch" : "attack";
  // 접경 장터의 일반인은 마교인에게 익숙해 도망치지 않는다 (도시만 도망).
  if (opts.playerFaction === "magyo" && opts.npcFaction === "neutral" &&
      opts.context === "city")
    return opts.disguised ? "none" : "flee";
  return "none";
}

/** 플레이어 소속이 이 거점 세력의 일원인가 (자기 문파/세력 본거지). */
export function isOwnFaction(player: Faction, hub: HubFaction): boolean {
  return player !== "nangin" && player === hub;
}

/**
 * 거점에 들어섰을 때의 기본 경계 단계.
 * - 자기 세력 본거지: 환영(0). 단 원한이 쌓였거나 평판이 바닥이면 경계부터.
 * - 원수 진영 본거지(마교↔정파): 발견 즉시 적대(3), 경고 없음. 위장하면 경계(1)까지만.
 * - 긴장 진영(사파↔정파, 마교↔사파, 세외의 외지인): 경계(1).
 * - 사파 본거지는 신용으로 판정: 신용이 높으면 손님, 낮으면 경계.
 * - 도시/마을(중립): 소속으로 막지 않지만, 위장 안 한 마교인은 정파 순찰·협객이
 *   발견 즉시 공격한다(3). 일반인은 도망친다. 악명이 나쁠수록 더 많이 달려든다.
 * - 이 거점과 원한이 크면(살인 등) 보자마자 적대(3).
 */
export function baseAlertStage(input: AlertInput): AlertStage {
  const { playerFaction: pf, hubFaction: hf, hubKind, standing, credit,
    disguised, sectGrudge, alliedGrudge, knownCriminal } = input;

  if (sectGrudge >= 60) return 3;          // 이 문파 사람을 죽인 자 — 보자마자 적대
  if (sectGrudge >= 25) return 2;          // 큰 원한 — 들어오지 마라

  let stage: number;
  if (hubKind === "border") {
    // 접경 거점 (2026-12-27): 본거지처럼 발견 즉시 전면전이 아니라
    // 경계·경고·거래가 섞이는 완충 지대다. 마교 세력이 중원 길목까지
    // 뻗었지만, 정파 순찰도 같은 장터에 있어 서로 눈치를 본다.
    if (hf === "magyo") {
      // 혈운관 접경 전초: 천마신교 분타. 교도는 평온, 사파는 신용으로
      // 거래하고, 정파인은 경고부터 받는다 (물러나지 않으면 적대 격상).
      if (pf === "magyo")
        stage = standing <= -60 ? 1 : 0; // 악명 높은 교도는 분타에서도 경계
      else if (pf === "jeongpa")
        stage = disguised ? 1 : 2; // 원수지만 접경이라 경고부터
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1; // 신용 있는 사파는 거래 상대
      else
        stage = standing <= -35 ? 1 : 0; // 낭인 손님은 대체로 받는다
    } else if (hf === "jeongpa") {
      // 정파가 장악한 접경 거점 (황사진 함락/혈운관 함락, frontline.ts):
      // 혈운관의 거울상 — 정파는 평온, 마교인은 경고부터 받는다.
      if (pf === "jeongpa")
        stage = standing <= -35 ? 1 : 0;
      else if (pf === "magyo")
        stage = disguised ? 1 : 2; // 원수지만 접경이라 경고부터
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1;
      else
        stage = standing <= -55 ? 1 : 0;
    } else {
      // 황사진 접경 시장: 중립 장터. 마교인도 바로 공격받지 않고
      // 곤륜 순찰의 감시(경계)를 받는다. 악명이 높으면 경고까지.
      // 전선이 기울면 감시의 방향도 기운다 (frontline.ts 세력도).
      const fb = input.frontBalance ?? 0;
      if (pf === "magyo")
        stage = fb <= -40 ? 0 // 마교 우세: 연락망이 시장을 쥐어 감시가 느슨하다
          : disguised ? (fb >= 40 ? 2 : 0) // 정파 우세면 위장해도 경계 (아래 위장 감산 후 1)
          : standing <= -55 || fb >= 40 ? 2 : 1;
      else if (pf === "jeongpa")
        stage = fb <= -40 ? 1 : standing <= -55 ? 1 : 0; // 마교 우세면 정파가 감시받는다
      else if (pf === "sapa")
        stage = credit >= 15 ? 0 : 1; // 신용 낮은 사파는 순찰이 경계
      else
        stage = standing <= -55 ? 1 : 0; // 낭인은 평온
    }
  } else if (hf === "neutral" || !isHomeGround(hubKind)) {
    // 열린 도시/마을: 사파·낭인은 막지 않지만, 마교인은 정파 순찰·협객의
    // 공격 대상이다. 위장하면 지나갈 수 있다.
    if (pf === "magyo" && !disguised) stage = 3;
    else stage = standing <= -85 ? 2 : standing <= -55 ? 1 : 0;
  } else if (isOwnFaction(pf, hf)) {
    stage = standing <= -60 ? 1 : 0;       // 자기 문파라도 마두는 경계받는다
  } else if (isBloodEnemy(pf, hf)) {
    stage = disguised ? 1 : 3;             // 원수: 경고 없이 발견 즉시 공격. 위장하면 경계까지만
  } else if (hf === "sapa") {
    // 사파 본거지: 신용이 곧 통행증. 정파인은 신용이 있어도 한 단계 경계.
    stage = credit >= 35 ? 0 : credit >= 15 ? 1 : 1;
    if (pf === "jeongpa") stage = Math.max(stage, 1);
    if (standing <= -55) stage = Math.max(stage, 1);
  } else if (hf === "seoe") {
    stage = standing >= 45 ? 0 : 1;        // 세외는 외지인을 경계한다. 명숙은 손님
  } else if (hf === "blood") {
    // 혈교 총단: 원수(정파·마교·사파)는 위 isBloodEnemy에서 이미 적대(3).
    // 낭인·세외처럼 적대 진영이 아닌 자도 혈교는 환영하지 않는다 — 경계(1),
    // 악명이 높으면 경고(2).
    stage = standing <= -55 ? 2 : 1;
  } else {
    // 정파 문파에 사파/낭인, 마교 본산에 사파/낭인
    stage = pf === "sapa" ? 1 : standing <= -35 ? 1 : 0;
    if (hf === "magyo" && pf !== "nangin") stage = Math.max(stage, 1);
  }

  // 소문·원한이 경계를 끌어올린다
  if (alliedGrudge >= 60) stage = Math.max(stage, 2);       // 같은 진영 문파를 건드린 자
  else if (alliedGrudge >= 25) stage = Math.max(stage, 1);
  if (knownCriminal && (isHomeGround(hubKind) || isBorderHub(hubKind))) stage = Math.max(stage, 1);
  if (knownCriminal && standing <= -55 && (isHomeGround(hubKind) || isBorderHub(hubKind))) stage = Math.max(stage, 2);

  // 위장은 소속 노출을 한 단계 낮춘다 (원한으로 인한 적대는 못 속인다).
  // 단 원수 본거지에서는 위장해도 경계(1) 아래로는 안 내려간다.
  if (disguised && sectGrudge < 25 && !isBloodEnemy(pf, hf))
    stage = Math.max(0, stage - 1);
  return Math.min(3, stage) as AlertStage;
}

/**
 * 경고(2)를 무시했을 때의 격상 판정.
 * 경고 후에도 안쪽으로 더 들어가거나, 제한 시간이 지나도 거점에 남아 있으면 적대(3).
 * 출구(역참/길목) 쪽으로 물러나면 경계(1)로 가라앉는다.
 */
export function warningEscalation(opts: {
  secondsSinceWarn: number;
  /** 경고 시점보다 거점 중심에 가까워진 거리(m). 양수면 더 들어갔다 */
  movedDeeperMeters: number;
  /** 출구 근처인가 */
  nearExit: boolean;
  warnSeconds?: number;
}): AlertStage {
  if (opts.nearExit) return 1;
  if (opts.movedDeeperMeters > 6) return 3;
  if (opts.secondsSinceWarn >= (opts.warnSeconds ?? 12)) return 3;
  return 2;
}

export interface WitnessedCrimeReaction {
  stage: AlertStage;      // 목격 직후 세력 반응
  elderAppears: boolean;  // 장로/문주급 강자 등장
  sectGrudgeGain: number; // 이 거점 세력과의 원한 증가
  alliedGrudgeGain: number; // 같은 진영 전체로 퍼지는 원한(소문)
}

/**
 * 거점 안에서 범죄가 목격됐을 때 세력의 즉각 반응.
 * 본거지(문파/마교/사파/세외)에서 사람을 죽이면 그 세력 전체가 적대하고
 * 장로급이 나온다. 폭행은 제자들이 달려든다. 도시에서는 순찰 개입 수준
 * (기존 구역 규칙이 담당)이라 여기서는 원한만 적게 쌓인다.
 * 목격자가 없으면 이 함수는 호출되지 않는다 — 흔적·조사로만 이어진다.
 */
export function witnessedCrimeReaction(
  crime: CrimeType, hubKind: string, victimIsMember: boolean,
  victimIsVillain = false,
): WitnessedCrimeReaction {
  // 악당(도적·먼저 공격한 자·주이야기 살수) 토벌/정당방위는 범죄가 아니다:
  // 목격돼도 세력 원한·경고·적대로 번지지 않는다 (2026-12-28 개봉 버그).
  if (victimIsVillain)
    return { stage: 0, elderAppears: false, sectGrudgeGain: 0,
      alliedGrudgeGain: 0 };
  // 접경 거점도 목격 범죄에는 본거지급으로 반응한다 (분타 호법·순찰 초소).
  const home = isHomeGround(hubKind) || isBorderHub(hubKind);
  if (crime === "KILLING") {
    return home
      ? { stage: 3, elderAppears: true, sectGrudgeGain: victimIsMember ? 80 : 55, alliedGrudgeGain: 35 }
      : { stage: 2, elderAppears: false, sectGrudgeGain: 30, alliedGrudgeGain: 15 };
  }
  if (crime === "EXTORTION") {
    // 협박·강탈: 본거지 구성원이 당하면 전체가 나선다
    return home
      ? { stage: 3, elderAppears: false, sectGrudgeGain: victimIsMember ? 30 : 18, alliedGrudgeGain: 8 }
      : { stage: 1, elderAppears: false, sectGrudgeGain: 8, alliedGrudgeGain: 0 };
  }
  if (crime === "ASSAULT") {
    return home
      ? { stage: 3, elderAppears: false, sectGrudgeGain: victimIsMember ? 35 : 20, alliedGrudgeGain: 10 }
      : { stage: 1, elderAppears: false, sectGrudgeGain: 10, alliedGrudgeGain: 0 };
  }
  if (crime === "TRESPASS") {
    // 무단침입은 출입 시스템의 경고→적대 격상이 본체다. 범죄 기록은
    // 현상금·흔적·평판으로 남고, 세력 원한은 소량만 쌓인다.
    return { stage: home ? 2 : 1, elderAppears: false,
      sectGrudgeGain: home ? 6 : 3, alliedGrudgeGain: 0 };
  }
  // 난동/절도: 본거지에서는 경고 단계까지
  return { stage: home ? 2 : 1, elderAppears: false,
    sectGrudgeGain: home ? 12 : 5, alliedGrudgeGain: 0 };
}

/** 원한은 게임 시간으로 식는다 (하루에 이만큼). 살인 원한은 오래간다. */
export const SECT_GRUDGE_DECAY_PER_DAY = 4;
export function decaySectGrudge(grudge: number, elapsedGameMin: number): number {
  return Math.max(0, grudge - SECT_GRUDGE_DECAY_PER_DAY * elapsedGameMin / 1440);
}

/**
 * 공식 대결(비무·마교 서열전·문파 대결) 중 공격은 범죄가 아니다.
 * 대결 상대에 대한 타격은 목격/흔적/현상금/세력 적대 파이프라인을 타지
 * 않고, 공식 결과(승패·서열·원한)만 남는다. 대결 중에는 상대 외의
 * NPC를 때릴 수도 없다 (광역 스플래시 포함) — 구경꾼을 스쳐 본거지
 * 전체가 적대하는 사고 방지 (2026-12-27 서열전 적대 버그).
 */
export function isSanctionedDuelHit(
  duelOpponentId: string | null | undefined,
  victimId: string | null | undefined,
): boolean {
  return !!duelOpponentId && duelOpponentId === victimId;
}
