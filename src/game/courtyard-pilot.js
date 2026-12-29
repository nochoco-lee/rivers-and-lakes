// courtyard-pilot.js — 거점 생활키트 상호작용 (2026-12-29 거점 생활키트 1차: 소림·항주)
// 규칙 수치는 courtyard-rules.js(순수 함수)에 두고, 여기서는 S/토스트/사운드와 연결한다.
// 진입점: actions.tryInteract() → tryCourtyardStationInteract / courtyardNpcMenuOptions.
import { S, effMaxHp } from "./state.js?v=202612292500";
import { toast } from "./ui.js?v=202612292500";
import { playSfx } from "./audio.js?v=202612292500";
import { spawnHit } from "./combat-fx.js?v=202612292500";
import { applyMartialGain, martialArtById, martialState } from "./martial.js?v=202612292500";
import { itemCount, itemDefById, grantItem, removeItem } from "./economy.js?v=202612292500";
import {
  MARKET_BUN, TEA_REST_CAP, HERB_GATHER_CAP, HERB_BREW_CAP, CURIO_COST, HERB_BREW_RECIPES,
  courtyardRumorLine, courtyardRumorTier, curioDrawOutcome, curioDrawPlan,
  emptyCourtyardState, goMatchOutcome, goMatchPlan, herbBrewPlan, herbGatherPlan, marketFoodPlan,
  recordCourtyardUse, sanitizeCourtyardState, teaRestPlan,
} from "./courtyard-rules.js?v=202612292500";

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
  default: "약초밭에서 약초를 캤다.",
};
const BREW_FLAVOR = {
  shaolin: "연단로의 불씨에 놋솥이 보글댄다.",
  hangzhou: "약탕기가 뽀얀 김을 내뿜는다.",
  default: "약을 달였다.",
};
const TEA_FLAVOR = {
  shaolin: "다선정 지붕 아래, 계곡물로 우린 차 향이 사방에 퍼진다.",
  hangzhou: "서호 다관에 물빛 같은 차가 따라진다.",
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
  const plan = herbGatherPlan(courtyardState(), hubId, S.gameMin, p.energy);
  if (!plan.ok) { toast(`🌿 ${plan.reason}`, 3200); return false; }
  p.energy = Math.max(0, p.energy - plan.cost.energy);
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
  const plan = teaRestPlan(courtyardState(), hubId, sty, S.gameMin, p.gold, p.hp, p.energy, effMaxHp(), p.maxEnergy || 100);
  if (!plan.ok) { toast(`🍵 ${plan.reason}`, 3200); return false; }
  if (plan.cost.gold > 0) { p.gold = Math.max(0, p.gold - plan.cost.gold); playSfx("coin"); }
  S.gameMin += plan.cost.gameMin;
  p.hp = plan.hpAfter; p.energy = plan.energyAfter; p.meditating = false;
  S.courtyard = recordCourtyardUse(courtyardState(), "tea", hubId, S.gameMin);
  playSfx("sectBell", 0.5);
  const flavor = TEA_FLAVOR[hubId] || TEA_FLAVOR.default;
  toast(`🍵 ${flavor} 체력 +${plan.hpGain} · 내공 +${plan.energyGain}${plan.cost.gold ? ` (${plan.cost.gold}냥)` : " (무료)"} · 오늘 ${plan.count + 1}/${plan.cap}회`, 4200);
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
  toast("🍚 뜨끈한 국밥 한 그릇. 체력 +40, 포만감(최대 체력 +20) 6시간", 3400);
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
    const plan = herbGatherPlan(courtyardState(), hubId, S.gameMin, p.energy);
    const have = itemCount(S.inventory || {}, "herb");
    const opts = [
      { label: plan.ok
          ? `🌿 약초 캐기 — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 약초 +${plan.yield} (오늘 ${plan.count}/${plan.cap}회 · 소지 ${have}개)`
          : `🌿 약초 캐기 — ${plan.reason}`,
        fn: () => doHerbGather(st) },
      { label: "💬 약초밭에 대해", fn: () => toast(
          `${HERB_FLAVOR[hubId] || HERB_FLAVOR.default} 약초를 캐 연단로에서 달이면 금창약·회기단이 된다. (한 번에 내공 ${plan.cost.energy}·${plan.cost.gameMin}분, 하루 ${HERB_GATHER_CAP}회)`, 4600) },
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
    opts.push({ label: "💬 연단로에 대해", fn: () => toast(
        `${BREW_FLAVOR[hubId] || BREW_FLAVOR.default} 약초 2개로 금창약(무료·15분) 또는 회기단(약초 2 + 8냥·20분)을 달인다. 하루 ${HERB_BREW_CAP}회까지 — 연단로 앞에서 약탕기를 올려 쓰는 셈이다.`, 4600) });
    showMenu(`⚗ ${stName} — ${st.courtyardName || "연단로"}`, opts);
    return true;
  }
  if (st.kind === "tea_table") {
    const style = st.style || "jiangnan";
    const plan = teaRestPlan(courtyardState(), hubId, style, S.gameMin, p.gold, p.hp, p.energy, effMaxHp(), p.maxEnergy || 100);
    const price = plan.cost.gold ? `${plan.cost.gold}냥` : "무료";
    const opts = [
      { label: plan.ok
          ? `🍵 차 한 잔 (${price} · ${plan.cost.gameMin}분) — 체력 +${plan.hpGain} · 내공 +${plan.energyGain} (오늘 ${plan.count}/${plan.cap}회)`
          : `🍵 차 한 잔 — ${plan.reason}`,
        fn: () => doTeaRest(style) },
      { label: "💬 다탁에 대해", fn: () => toast(
          `${TEA_FLAVOR[hubId] || TEA_FLAVOR.default} (${price}·${plan.cost.gameMin}분, 체력 +${plan.hpGain}·내공 +${plan.energyGain}, 하루 ${TEA_REST_CAP}회)`, 4400) },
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
      { label: "💬 바둑판에 대해", fn: () => toast(
          "흑·백 돌이 놓인 귀한 바둑판이다. 한 판 두면 15분이 흐르고, 이기면 은화 5~12냥과 무공 통찰이 오른다. 하루 2판까지.", 4400) },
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
      { label: "💬 좌판에 대해", fn: () => toast(
          `김이 모락모락 나는 만두 좌판이다. 한 접시 ${MARKET_BUN.cost}냥(체력 +${MARKET_BUN.hp}·포만감 3시간, 하루 ${MARKET_BUN.cap}접시) 또는 든든한 한 끼 15냥.`, 4400) },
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
      { label: "💬 골동품 좌판에 대해", fn: () => toast(
          `수상한 노인이 골동품과 깨진 잔편을 상자에 담아 판다. ${CURIO_COST}냥을 내고 상자를 열면 은화·약초·약·무공 단서 중 하나가 나온다. 하루 1회까지.`, 4600) },
    ];
    showMenu(`🏮 ${stName} — ${st.courtyardName || "골동품 좌판"}`, opts);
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
  if (["tea_master", "go_master", "gossip", "rumor", "herb_keeper", "food_vendor", "curio_vendor"].includes(role)) {
    const tier = courtyardRumorTier(state, hubId);
    opts.push({
      label: `🗞 강호 소문 듣기 (${tier >= 2 ? "다섯 성가·하오문" : tier >= 1 ? "명가 소식" : "거점 소문"})`,
      fn: () => hearCourtyardRumor(n),
    });
  }
  if (role === "tea_master") {
    const style = (S.courtyardStations || []).find((s) => s.kind === "tea_table" && s.hubId === hubId)?.style || "jiangnan";
    const plan = teaRestPlan(state, hubId, style, S.gameMin, S.player.gold, S.player.hp, S.player.energy, effMaxHp(), S.player.maxEnergy || 100);
    opts.push({ label: plan.ok ? `🍵 차 한 잔 (${plan.cost.gold ? `${plan.cost.gold}냥` : "무료"} · 체력 +${plan.hpGain} · 내공 +${plan.energyGain})` : `🍵 차 한 잔 — ${plan.reason}`, fn: () => doTeaRest(style) });
  }
  if (role === "go_master") {
    const plan = goMatchPlan(state, hubId, S.gameMin);
    opts.push({ label: plan.ok ? `♟ 바둑 한 수 두기 — ${plan.cost.gameMin}분 (오늘 ${plan.count}/${plan.cap}판 · 은화·통찰)` : `♟ 바둑 한 수 — ${plan.reason}`, fn: () => doGoMatch() });
  }
  if (role === "herb_keeper") {
    const plan = herbGatherPlan(state, hubId, S.gameMin, S.player.energy);
    opts.push({ label: plan.ok ? `🌿 약초 캐기 — 내공 ${plan.cost.energy} · ${plan.cost.gameMin}분 · 약초 +${plan.yield} (오늘 ${plan.count}/${plan.cap}회)` : `🌿 약초 캐기 — ${plan.reason}`, fn: () => doHerbGather() });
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
  return opts;
}
