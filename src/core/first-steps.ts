// 첫걸음 안내 (2027-01-02 자율 개선).
// 새 강호의 첫 화면에서 주이야기 목표는 대개 먼 거점(객잔 마을·개봉)을
// 가리켜 "지금 여기서 뭘 하면 되는지"가 보이지 않았다. 의뢰를 한 번도
// 받아 본 적 없는 플레이어에게만, 지금 이 거점에서 실제로 받을 수 있는
// 의뢰 중 가장 가까운 의뢰인을 골라 장소·인물·행동으로 한 줄 안내한다.
// 의뢰를 한 번이라도 수락하거나 주이야기가 진행되면 안내는 사라진다 —
// 상시 마커가 아니라 첫 5분의 길잡이다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md). 게임 미러:
// src/game/first-steps.js (같은 알고리즘).
import { bearingName } from "./directions.ts";

export interface FirstStepOffer {
  id: string;
  title: string;
  giver: string;
  giverName: string;
  /** hub = 거점 안에서 완결, 그 외는 야외·장거리 */
  scope?: string | null;
  rewardGold?: number;
  /** 의뢰인 현재 위치 (거점 로컬 좌표). 모르면 null */
  giverX?: number | null;
  giverZ?: number | null;
}

export interface FirstStepContext {
  wilderness: boolean;
  /** 지금까지 수락한 도시 의뢰 수 (완료·포기 포함) */
  acceptedQuestCount: number;
  /** 옛 객잔 의뢰(도적 토벌·보따리 배달) 진행 중인가 */
  legacyQuestActive: boolean;
  /** 주이야기 1막 단계 (0 = 아직 시작 전) */
  storyStage: number;
}

/** 첫걸음 안내를 보여 줄 때인가. 한 번이라도 의뢰·이야기를 시작하면 끈다. */
export function shouldShowFirstSteps(ctx: FirstStepContext): boolean {
  if (ctx.wilderness) return false;
  if (ctx.acceptedQuestCount > 0) return false;
  if (ctx.legacyQuestActive) return false;
  if (ctx.storyStage > 0) return false;
  return true;
}

/**
 * 안내할 의뢰 고르기: 거점 안에서 완결되는 의뢰를 먼저, 그다음 의뢰인이
 * 가까운 순, 같으면 보수가 큰 순. 의뢰인 위치를 모르는 의뢰는 뒤로 민다.
 */
export function pickFirstStepOffer(
  offers: FirstStepOffer[],
  playerX: number,
  playerZ: number,
): FirstStepOffer | null {
  const usable = offers.filter((o) => o && o.giver && o.giverName && o.title);
  if (!usable.length) return null;
  const dist = (o: FirstStepOffer) =>
    o.giverX == null || o.giverZ == null
      ? Number.POSITIVE_INFINITY
      : Math.hypot(o.giverX - playerX, o.giverZ - playerZ);
  return [...usable].sort((a, b) => {
    const hubA = a.scope === "hub" ? 0 : 1;
    const hubB = b.scope === "hub" ? 0 : 1;
    if (hubA !== hubB) return hubA - hubB;
    const d = dist(a) - dist(b);
    if (d !== 0) return d;
    return (b.rewardGold || 0) - (a.rewardGold || 0);
  })[0];
}

/** 안내 한 줄: 인물 + 방위·거리 + 행동. 위치를 모르면 방위·거리를 뺀다. */
export function firstStepLine(
  offer: FirstStepOffer | null,
  playerX: number,
  playerZ: number,
): string {
  if (!offer)
    return "🧭 첫걸음: 가까운 사람에게 다가가 상호작용(E)으로 길·소문을 물어보라";
  const gold = offer.rewardGold ? ` · 보수 ${offer.rewardGold}냥` : "";
  if (offer.giverX == null || offer.giverZ == null)
    return `🧭 첫걸음: ${offer.giverName}에게 말을 걸어 「${offer.title}」 의뢰를 받아 보라${gold}`;
  const dx = offer.giverX - playerX, dz = offer.giverZ - playerZ;
  const dist = Math.round(Math.hypot(dx, dz));
  const where = dist < 6 ? "바로 곁" : `${bearingName(dx, dz)} ${dist}m`;
  return `🧭 첫걸음: ${where} ${offer.giverName}에게 말을 걸어 「${offer.title}」 의뢰를 받아 보라${gold}`;
}
