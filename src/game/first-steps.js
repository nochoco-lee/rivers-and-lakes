// first-steps.js — 첫걸음 안내 (코어 src/core/first-steps.ts 미러, 순수 계산).
// 의뢰를 한 번도 받아 본 적 없는 플레이어에게만 지금 거점에서 실제로
// 받을 수 있는 가장 가까운 의뢰인을 한 줄로 안내한다. 수락·주이야기
// 진행 뒤에는 사라진다. HUD가 매 프레임 갱신되므로 의뢰 목록 생성은
// ui.js 쪽에서 시점·거점 단위로 캐시하고, 여기서는 고르기·문구만 맡는다.

// 북=-z, 동=+x. directions.js bearingName과 같은 규칙 (순환 import를 피해
// 여기에도 두며, 패리티는 tests/first-steps.test.ts가 지킨다).
export function firstStepBearingName(dx, dz) {
  const names = ["북쪽", "북동쪽", "동쪽", "남동쪽", "남쪽", "남서쪽", "서쪽", "북서쪽"];
  const ang = Math.atan2(dx, -dz);
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return names[idx];
}

export function shouldShowFirstSteps(ctx) {
  if (ctx.wilderness) return false;
  if (ctx.acceptedQuestCount > 0) return false;
  if (ctx.legacyQuestActive) return false;
  if (ctx.storyStage > 0) return false;
  return true;
}

export function pickFirstStepOffer(offers, playerX, playerZ) {
  const usable = offers.filter((o) => o && o.giver && o.giverName && o.title);
  if (!usable.length) return null;
  const dist = (o) =>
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

export function firstStepLine(offer, playerX, playerZ) {
  if (!offer)
    return "🧭 첫걸음: 가까운 사람에게 다가가 상호작용(E)으로 길·소문을 물어보라";
  const gold = offer.rewardGold ? ` · 보수 ${offer.rewardGold}냥` : "";
  if (offer.giverX == null || offer.giverZ == null)
    return `🧭 첫걸음: ${offer.giverName}에게 말을 걸어 「${offer.title}」 의뢰를 받아 보라${gold}`;
  const dx = offer.giverX - playerX, dz = offer.giverZ - playerZ;
  const dist = Math.round(Math.hypot(dx, dz));
  const where = dist < 6 ? "바로 곁" : `${firstStepBearingName(dx, dz)} ${dist}m`;
  return `🧭 첫걸음: ${where} ${offer.giverName}에게 말을 걸어 「${offer.title}」 의뢰를 받아 보라${gold}`;
}
