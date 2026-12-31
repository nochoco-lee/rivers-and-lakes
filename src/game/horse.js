// horse.js — 말 소유·육성 (docs/horse-ownership.md, spec-review 9번 잔여)
// 규칙(품종·숙련·지구력·도난/회수)은 코어 src/core/horse.ts 미러다.
// 역참/마방에서 사서 이름 붙이고, 타고 다닌 거리로 숙련이 오르며,
// 따라오기/기다리기/마구간 맡기기로 운용한다. 대여 말(고정 속도·반납)과
// 구분되며, 소유 말이 곁에 있으면 대여 대신 내 말을 탄다.
// 말 메시 자체는 characters.js 기존 모델을 main.js 렌더 동기화가 재사용한다.
import { S } from "./state.js?v=202612311740";
import { showInfoCard, toast } from "./ui.js?v=202612311740";
import { inAlley } from "./rules.js?v=202612311740";
import { locationById } from "./map.js?v=202612311740";
import { itemCount, removeItem } from "./economy.js?v=202612311740";
import { addLedger } from "./systems.js?v=202612311740";
import { groundHeight } from "./physics.js?v=202612311740";
import { rideDistanceText, speedRatioText } from "./distance.js?v=202612311740";

// ---------- 코어 미러 (src/core/horse.ts와 같은 규칙) ----------
export const RENTED_HORSE_SPEED = 14.3;
export const HORSE_FEED_COST = 5;
export const HORSE_STABLE_COST = 5;
export const HORSE_TREAT_COST = 25;
export const HORSE_SEARCH_COST = 10;
export const HORSE_TRANSPORT_FEE = 30;

export const HORSE_BREEDS = [
  { id: "native", name: "토종말", grade: "하품", price: 180, speed: 13.2,
    stamina: 70, rangeMeters: 1600,
    desc: "작고 단단해 산길에 강하다. 대여 말보다 조금 느리지만 내 말이다" },
  { id: "zhongyuan", name: "중원 준마", grade: "중품", price: 340, speed: 14.3,
    stamina: 90, rangeMeters: 2200,
    desc: "역참 대여 말과 같은 급. 오래 타면 대여 말을 앞지른다" },
  { id: "dayuan", name: "대완마", grade: "상품", price: 680, speed: 16.0,
    stamina: 110, rangeMeters: 3000,
    desc: "서역에서 온 천리마의 후예. 큰 도시 역참에서만 구할 수 있다" },
];
export const horseBreedById = (id) => HORSE_BREEDS.find((b) => b.id === id);
export function horseStockForHubKind(kind) {
  if (kind === "city" || kind === "seoe" || kind === "border") return [...HORSE_BREEDS];
  return HORSE_BREEDS.filter((b) => b.id !== "dayuan");
}
export const HORSE_NAME_SUGGESTIONS = [
  "흑풍", "백설", "청풍", "질풍", "운룡", "천리", "묵린", "홍염",
];
export function sanitizeHorseName(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ").slice(0, 12);
}
export function createOwnedHorse(breedId, name, gameMin) {
  const breed = horseBreedById(breedId);
  if (!breed) return null;
  return { breedId, name: sanitizeHorseName(name) || breed.name,
    xp: 0, distanceMeters: 0, stamina: breed.stamina, condition: 100,
    mode: "follow", stabledAt: null, anchor: null,
    fedUntilGameMin: 0, lost: null, boughtAtGameMin: gameMin };
}
export function sanitizeOwnedHorse(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const breed = typeof raw.breedId === "string"
    ? horseBreedById(raw.breedId) : undefined;
  if (!breed) return null;
  const num = (v, dflt, lo, hi) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(lo, Math.min(hi, v)) : dflt;
  const mode = raw.mode === "wait" || raw.mode === "stabled"
    ? raw.mode : "follow";
  const a = raw.anchor;
  const anchor = a && typeof a === "object" && typeof a.scope === "string" &&
    typeof a.x === "number" && Number.isFinite(a.x) &&
    typeof a.z === "number" && Number.isFinite(a.z)
    ? { scope: a.scope, x: a.x, z: a.z } : null;
  const l = raw.lost;
  const lost = l && typeof l === "object" && l.kind === "stolen"
    ? { kind: "stolen", sinceGameMin: num(l.sinceGameMin, 0, 0, 1e12),
        hubId: typeof l.hubId === "string" ? l.hubId : null,
        known: l.known === true,
        recoverAtGameMin: typeof l.recoverAtGameMin === "number" &&
          Number.isFinite(l.recoverAtGameMin) ? l.recoverAtGameMin : null }
    : null;
  const horse = { breedId: breed.id,
    name: sanitizeHorseName(raw.name) || breed.name,
    xp: num(raw.xp, 0, 0, 1e9),
    distanceMeters: num(raw.distanceMeters, 0, 0, 1e12),
    stamina: 0, condition: num(raw.condition, 100, 0, 100),
    mode: lost ? "follow" : mode,
    stabledAt: mode === "stabled" && typeof raw.stabledAt === "string"
      ? raw.stabledAt : null,
    anchor: mode === "wait" ? anchor : null,
    fedUntilGameMin: num(raw.fedUntilGameMin, 0, 0, 1e12),
    lost, boughtAtGameMin: num(raw.boughtAtGameMin, 0, 0, 1e12) };
  if (horse.mode === "stabled" && !horse.stabledAt) horse.mode = "follow";
  if (horse.mode === "wait" && !horse.anchor) horse.mode = "follow";
  horse.stamina = num(raw.stamina, breed.stamina, 0, horseMaxStamina(horse));
  return horse;
}
export const HORSE_LEVEL_XP = [0, 60, 180, 420];
export const HORSE_LEVEL_NAMES = ["낯선 사이", "익숙한 사이", "한몸", "심유영서"];
export function horseLevel(h) {
  let lv = 0;
  for (let i = 0; i < HORSE_LEVEL_XP.length; i++)
    if (h.xp >= HORSE_LEVEL_XP[i]) lv = i;
  return lv;
}
export const horseMaxStamina = (h) =>
  (horseBreedById(h.breedId)?.stamina ?? 70) + horseLevel(h) * 10;
export function horseSpeed(h) {
  const breed = horseBreedById(h.breedId);
  if (!breed) return RENTED_HORSE_SPEED;
  const ratio = horseMaxStamina(h) > 0 ? h.stamina / horseMaxStamina(h) : 0;
  const staminaFactor = ratio >= 0.2 ? 1 : 0.55 + (ratio / 0.2) * 0.45;
  const conditionFactor = 0.7 + 0.3 * (h.condition / 100);
  return breed.speed * (1 + horseLevel(h) * 0.03) *
    staminaFactor * conditionFactor;
}
export const horseTravelMinPerMeter = (speed) =>
  1 * (RENTED_HORSE_SPEED / Math.max(1, speed));
export const horsePresent = (h) => !!h && !h.lost && h.mode !== "stabled";
export const canCallHorse = (h, scope) =>
  !!h && !h.lost && h.mode === "wait" && !!h.anchor &&
  h.anchor.scope === scope;
export function buyHorse(w, breedId, name, gameMin) {
  const breed = horseBreedById(breedId);
  if (!breed) return { ok: false, reason: "unknown_breed" };
  if (w.ownedHorse) return { ok: false, reason: "already_owned" };
  if (w.gold < breed.price) return { ok: false, reason: "gold" };
  w.gold -= breed.price;
  w.ownedHorse = createOwnedHorse(breedId, name, gameMin);
  w.horseRented = false;
  w.mounted = true;
  return { ok: true };
}
export function horseSellPrice(h) {
  const breed = horseBreedById(h.breedId);
  if (!breed || h.lost) return 0;
  const ratio = Math.min(0.75,
    0.4 + horseLevel(h) * 0.08 + (h.condition / 100) * 0.1);
  return Math.max(1, Math.floor(breed.price * ratio));
}
export function sellHorse(w) {
  if (!w.ownedHorse) return { ok: false, reason: "no_horse" };
  if (w.ownedHorse.lost) return { ok: false, reason: "lost" };
  const price = horseSellPrice(w.ownedHorse);
  w.gold += price;
  w.ownedHorse = null;
  w.mounted = false;
  return { ok: true, price };
}
export function renameHorse(h, name) {
  const clean = sanitizeHorseName(name);
  if (!clean) return false;
  h.name = clean;
  return true;
}
export function recordRiding(h, meters) {
  const beforeLevel = horseLevel(h);
  const beforeStamina = h.stamina;
  const breed = horseBreedById(h.breedId);
  h.distanceMeters += Math.max(0, meters);
  h.xp += Math.max(0, meters) / 12;
  if (breed)
    h.stamina = Math.max(0,
      h.stamina - Math.max(0, meters) * (breed.stamina / breed.rangeMeters));
  return { leveledUp: horseLevel(h) > beforeLevel,
    exhausted: beforeStamina > 0 && h.stamina <= 0 };
}
export function feedHorse(h, gameMin) {
  h.stamina = Math.min(horseMaxStamina(h),
    h.stamina + horseMaxStamina(h) * 0.4);
  h.xp += 4;
  h.fedUntilGameMin = Math.max(h.fedUntilGameMin, gameMin + 12 * 60);
}
export function restHorse(h, gameMinDelta, gameMin, mounted) {
  if (mounted || h.lost || gameMinDelta <= 0) return;
  const hours = gameMinDelta / 60;
  const fed = gameMin < h.fedUntilGameMin;
  const staminaPerHour = (h.mode === "stabled" ? 25
    : h.mode === "wait" ? 14 : 8) * (fed ? 1.6 : 1);
  h.stamina = Math.min(horseMaxStamina(h),
    h.stamina + staminaPerHour * hours);
  const conditionPerHour = h.mode === "stabled" ? 2
    : h.mode === "wait" ? 0.5 : 0.2;
  h.condition = Math.min(100, h.condition + conditionPerHour * hours);
}
export function injureHorse(h, amount = 35) {
  h.condition = Math.max(5, h.condition - amount);
  h.stamina = Math.min(h.stamina, horseMaxStamina(h) * 0.3);
}
export function treatHorse(w) {
  const h = w.ownedHorse;
  if (!h) return { ok: false, reason: "no_horse" };
  if (h.condition >= 100) return { ok: false, reason: "healthy" };
  if (w.gold < HORSE_TREAT_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_TREAT_COST;
  h.condition = 100;
  h.stamina = Math.max(h.stamina, horseMaxStamina(h) * 0.5);
  return { ok: true };
}
export function setHorseMode(h, mode, anchor = null, hubId = null) {
  h.mode = mode;
  h.anchor = mode === "wait" ? anchor : null;
  h.stabledAt = mode === "stabled" ? hubId : null;
}
export function stableHorse(w, hubId) {
  const h = w.ownedHorse;
  if (!h || h.lost) return { ok: false, reason: "no_horse" };
  if (h.mode === "stabled") return { ok: false, reason: "already_stabled" };
  if (w.gold < HORSE_STABLE_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_STABLE_COST;
  setHorseMode(h, "stabled", null, hubId);
  w.mounted = false;
  return { ok: true };
}
export function retrieveHorse(w, hubId) {
  const h = w.ownedHorse;
  if (!h || h.lost) return { ok: false, reason: "no_horse" };
  if (h.mode === "follow") return { ok: false, reason: "already_with_you" };
  const here = h.mode === "stabled" && h.stabledAt === hubId;
  if (!here) {
    if (w.gold < HORSE_TRANSPORT_FEE) return { ok: false, reason: "gold" };
    w.gold -= HORSE_TRANSPORT_FEE;
  }
  setHorseMode(h, "follow");
  return { ok: true, transported: !here };
}
export function horseTheftChancePerHour(h, risky, playerDistMeters) {
  if (!risky || h.lost || h.mode !== "wait" || playerDistMeters < 25) return 0;
  return Math.max(0.01, 0.09 - horseLevel(h) * 0.02);
}
export function rollHorseTheft(h, rand, risky, playerDistMeters,
    gameMinDelta, gameMin, hubId) {
  const perHour = horseTheftChancePerHour(h, risky, playerDistMeters);
  if (perHour <= 0 || gameMinDelta <= 0) return false;
  const chance = 1 - Math.pow(1 - perHour, gameMinDelta / 60);
  if (rand >= chance) return false;
  h.lost = { kind: "stolen", sinceGameMin: gameMin, hubId,
    known: false, recoverAtGameMin: null };
  h.anchor = null;
  return true;
}
export const horseRansom = (h) =>
  Math.max(30, Math.round((horseBreedById(h.breedId)?.price ?? 200) * 0.15));
export function searchHorse(w) {
  const h = w.ownedHorse;
  if (!h?.lost) return { ok: false, reason: "not_lost" };
  if (h.lost.known) return { ok: false, reason: "already_known" };
  if (w.gold < HORSE_SEARCH_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_SEARCH_COST;
  h.lost.known = true;
  return { ok: true };
}
export function recoverHorse(w, method, ctx) {
  const h = w.ownedHorse;
  if (!h?.lost) return { ok: false, reason: "not_lost" };
  if (!h.lost.known) return { ok: false, reason: "unknown" };
  if (method === "ransom") {
    const cost = horseRansom(h);
    if (w.gold < cost) return { ok: false, reason: "gold" };
    w.gold -= cost;
    h.lost = null;
    setHorseMode(h, "stabled", null, ctx.hubId);
    h.stamina = Math.max(h.stamina, horseMaxStamina(h) * 0.4);
    return { ok: true };
  }
  if (ctx.standing < 45 && ctx.credit < 60)
    return { ok: false, reason: "standing" };
  if (h.lost.recoverAtGameMin !== null) return { ok: false, reason: "pending" };
  h.lost.recoverAtGameMin = ctx.gameMin + 1440;
  return { ok: true };
}
export function collectRecoveredHorse(h, gameMin, hubId) {
  if (!h.lost || h.lost.recoverAtGameMin === null ||
      gameMin < h.lost.recoverAtGameMin) return false;
  h.lost = null;
  setHorseMode(h, "stabled", null, hubId);
  h.stamina = Math.max(h.stamina, horseMaxStamina(h) * 0.4);
  return true;
}
export function horseStatusLine(h) {
  if (!h) return "소유 말 없음";
  const breed = horseBreedById(h.breedId);
  const where = h.lost ? "도난당함"
    : h.mode === "stabled" ? "마구간"
    : h.mode === "wait" ? "기다리는 중" : "곁에 있음";
  return `🐎 ${h.name} (${breed?.name ?? "?"} · ${HORSE_LEVEL_NAMES[horseLevel(h)]} · ` +
    `지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)} · ` +
    `컨디션 ${Math.round(h.condition)} · ${where})`;
}

// ---------- 게임 통합 ----------
export function ensureHorse() {
  if (!S.horse) S.horse = { rented: false, mounted: false };
  if (S.horse.owned === undefined) S.horse.owned = null;
  if (!S.horse.pos) S.horse.pos = { x: 0, z: 0, yaw: 0, visible: false };
  return S.horse;
}
export const ownedHorse = () => ensureHorse().owned;

/** 코어 지갑 어댑터: gold는 player, 소유 말은 S.horse에 산다. */
function wallet() {
  ensureHorse();
  return {
    get gold() { return S.player.gold; },
    set gold(v) { S.player.gold = v; },
    get ownedHorse() { return S.horse.owned; },
    set ownedHorse(v) { S.horse.owned = v; },
    get horseRented() { return S.horse.rented; },
    set horseRented(v) { S.horse.rented = v; },
    get mounted() { return S.horse.mounted; },
    set mounted(v) { S.horse.mounted = v; },
  };
}

/** 지금 타고 있는 말의 종류. 소유 말이 곁에 있으면 소유 말이 우선이다. */
export function mountKind() {
  ensureHorse();
  if (horsePresent(S.horse.owned)) return "owned";
  if (S.horse.rented) return "rented";
  return null;
}
export function currentMountSpeed() {
  const kind = mountKind();
  if (kind === "owned") return horseSpeed(S.horse.owned);
  if (kind === "rented") return RENTED_HORSE_SPEED;
  return null;
}
export const horseScope = () => S.wilderness ? "wilderness" : S.locationId;
function playerScopePos() {
  if (S.wilderness)
    return { x: S.wilderness.worldX, z: S.wilderness.worldZ };
  return { x: S.player.pos.x, z: S.player.pos.z };
}

/** 말에 오르기 (소유 말 우선, 없으면 대여 말). 성공하면 true. */
export function mountHorse() {
  ensureHorse();
  const h = S.horse.owned, p = S.player;
  if (horsePresent(h)) {
    if (h.mode === "wait") {
      const pp = playerScopePos();
      const near = h.anchor && h.anchor.scope === horseScope() &&
        Math.hypot(h.anchor.x - pp.x, h.anchor.z - pp.z) < 7;
      if (!near) {
        toast(`🐎 ${h.name}은(는) 기다리게 둔 자리에 있다. 휘파람으로 부르거나 찾아가자 (상호작용)`, 3600);
        return false;
      }
      setHorseMode(h, "follow");
    }
    S.horse.mounted = true; p.meditating = false;
    toast(`🐎 ${h.name}에 올랐다`);
    return true;
  }
  if (S.horse.rented) {
    S.horse.mounted = true; p.meditating = false;
    toast("🐎 말에 올랐다");
    return true;
  }
  return false;
}
export function dismountHorse() {
  ensureHorse();
  S.horse.mounted = false;
  const h = S.horse.owned;
  toast(horsePresent(h)
    ? `말에서 내렸다. ${h.name}은(는) ${h.mode === "wait" ? "이 자리에서 기다린다" : "곁을 따라온다"} (상호작용: 말 명령)`
    : "말에서 내렸다");
}

/** 휘파람으로 부르기: 같은 범위에서 기다리는 말을 곁으로 불러온다. */
export function callHorse() {
  const h = ownedHorse();
  if (!canCallHorse(h, horseScope())) return false;
  setHorseMode(h, "follow");
  snapHorsePos();
  toast(`🎵 휘파람을 불자 ${h.name}이(가) 달려와 곁에 섰다`, 3200);
  return true;
}

function snapHorsePos() {
  ensureHorse();
  const p = S.player;
  S.horse.pos.x = p.pos.x - Math.sin(p.yaw) * 2.4;
  S.horse.pos.z = p.pos.z - Math.cos(p.yaw) * 2.4;
  S.horse.pos.yaw = p.yaw;
}

/** 이름 짓기 메뉴 (후보 고르기 + 직접 입력). */
function nameMenuOptions(h, showMenu, after) {
  const opts = HORSE_NAME_SUGGESTIONS.map((name) => ({
    label: `이름: ${name}`,
    fn: () => { renameHorse(h, name); toast(`🐎 말 이름은 이제 '${name}'이다`); after?.(); },
  }));
  opts.push({ label: "✏ 직접 짓기", fn: () => {
    const input = typeof globalThis.prompt === "function"
      ? globalThis.prompt("말 이름을 지어 주시오 (12자 이내)", h.name) : null;
    if (input && renameHorse(h, input))
      toast(`🐎 말 이름은 이제 '${h.name}'이다`);
    else toast("이름 짓기를 그만뒀다");
    after?.();
  } });
  opts.push({ label: `지금 이름 그대로 (${h.name})`, fn: () => after?.() });
  return opts;
}

/** 역참/마방 메뉴 옵션. actions.js 역참 표지·역참지기·마방 NPC가 쓴다.
 *  대여 옵션은 actions 쪽에 있고, 여기는 구매·소유 운용·회수다. */
export function stationHorseOptions(showMenu) {
  ensureHorse();
  const p = S.player, h = S.horse.owned;
  const hubId = S.locationId;
  const loc = locationById(hubId);
  const opts = [];
  if (!h) {
    for (const breed of horseStockForHubKind(loc?.kind || "village"))
      opts.push({
        label: `🐎 ${breed.name} 사기 (${breed.grade} · ${breed.price}냥 · 속도 ${speedRatioText(breed.speed)} · 지구력 ${breed.stamina})`,
        fn: () => showMenu(
          `역참지기: “${breed.desc}. ${breed.price}냥이면 데려가시오. 이름은?”`,
          HORSE_NAME_SUGGESTIONS.map((name) => ({
            label: `이름: ${name} — ${breed.price}냥에 산다`,
            fn: () => buyHorseAction(breed, name),
          })).concat([{ label: `이름 없이 산다 (${breed.name})`,
            fn: () => buyHorseAction(breed, breed.name) }])),
      });
    return opts;
  }
  // 소유 말이 있는 경우
  // 2026-12-31: 라벨에 이미 상태 줄이 보이므로 닫힌 뒤 같은 문구를 토스트로 또 띄우지 않고 카드로 보여 준다.
  opts.push({ label: `🐎 ${h.name} 상태 보기`,
    fn: () => showInfoCard(showMenu, `🐎 ${h.name} 상태`, horseStatusLine(h) +
      ` · 누적 기승 ${rideDistanceText(h.distanceMeters)} · 속도 ${speedRatioText(horseSpeed(h))}`) });
  if (h.lost) {
    if (!h.lost.known)
      opts.push({ label: `🗞 도난당한 ${h.name} 수소문하기 (정보값 ${HORSE_SEARCH_COST}냥)`,
        fn: () => {
          const r = searchHorse(wallet());
          toast(r.ok
            ? `역참지기: “소문이 돌았소. ${h.name}은(는) 말 도둑 패거리가 데리고 있답니다. 몸값을 내든, 이름값으로 압박하든 하시오.”`
            : `역참지기: “정보값 ${HORSE_SEARCH_COST}냥은 주셔야 수소문하지요.” (금화 부족)`, 5200);
        } });
    else if (h.lost.recoverAtGameMin !== null)
      opts.push({ label: `🐎 ${h.name} 회수 예정 — 소문이 도둑을 압박하는 중`,
        fn: () => toast("역참지기: “하루쯤 지나면 마구간에 들어올 거요. 그때 찾으시오.”", 3600) });
    else {
      opts.push({ label: `💰 몸값 ${horseRansom(h)}냥 내고 ${h.name} 되찾기`,
        fn: () => {
          const r = recoverHorse(wallet(), "ransom",
            { standing: p.standing, credit: p.credit,
              gameMin: S.gameMin, hubId });
          if (r.ok) {
            settleHorseGrudge();
            toast(`🐎 ${h.name}을(를) 되찾아 마구간에 들였다. 역참에서 찾을 수 있다`, 4200);
          } else toast(`몸값 ${horseRansom(h)}냥이 모자라다 (금화 부족)`);
        } });
      opts.push({ label: "📜 평판·신용으로 압박해 되찾기 (협객급/신용 60+, 하루 소요)",
        fn: () => {
          const r = recoverHorse(wallet(), "pressure",
            { standing: p.standing, credit: p.credit,
              gameMin: S.gameMin, hubId });
          toast(r.ok
            ? `🗞 '${h.name}의 주인'이라는 소문이 퍼지자 도둑이 겁을 먹었다. 하루 뒤 마구간으로 돌아올 것이다`
            : "역참지기: “아직 이름값이 모자라 도둑이 꿈쩍도 안 하오. 협객급 평판이나 신용이 필요하오.”", 4600);
        } });
    }
    return opts;
  }
  if (h.mode === "stabled" && h.stabledAt === hubId)
    opts.push({ label: `🐎 마구간에서 ${h.name} 찾기`, fn: () => {
      retrieveHorse(wallet(), hubId); snapHorsePos();
      toast(`🐎 ${h.name}을(를) 마구간에서 데려왔다. 지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)}`, 3600);
    } });
  else if (h.mode !== "follow" || h.stabledAt !== hubId && h.mode === "stabled")
    opts.push({ label: `🐎 ${h.name} 탁송으로 불러오기 (${HORSE_TRANSPORT_FEE}냥)`,
      fn: () => {
        const r = retrieveHorse(wallet(), hubId);
        if (r.ok) {
          if (S.horse.rented) { S.horse.rented = false; S.horse.mounted = false; }
          snapHorsePos();
          toast(`🐎 역참꾼이 ${h.name}을(를) 데려왔다`, 3600);
        } else toast(`탁송비 ${HORSE_TRANSPORT_FEE}냥이 모자라다 (금화 부족)`);
      } });
  if (horsePresent(h))
    opts.push({ label: `🏠 ${h.name} 마구간에 맡기기 (${HORSE_STABLE_COST}냥, 휴식·회복)`,
      fn: () => {
        const r = stableHorse(wallet(), hubId);
        toast(r.ok
          ? `🏠 ${h.name}을(를) 마구간에 맡겼다. 쉬는 동안 지구력·컨디션이 찬다`
          : `맡길 돈 ${HORSE_STABLE_COST}냥이 모자라다 (금화 부족)`, 3600);
      } });
  opts.push({ label: `🌾 ${h.name} 여물 먹이기 (${HORSE_FEED_COST}냥, 지구력 회복)`,
    fn: () => {
      if (p.gold < HORSE_FEED_COST) {
        toast(`여물값 ${HORSE_FEED_COST}냥이 모자라다 (금화 부족)`); return;
      }
      p.gold -= HORSE_FEED_COST;
      feedHorse(h, S.gameMin);
      toast(`🌾 ${h.name}이(가) 여물을 먹었다. 지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)}`, 3200);
    } });
  if (h.condition < 100)
    opts.push({ label: `🩹 ${h.name} 치료하기 (${HORSE_TREAT_COST}냥, 컨디션 ${Math.round(h.condition)}→100)`,
      fn: () => {
        const r = treatHorse(wallet());
        toast(r.ok ? `🩹 ${h.name}의 상처를 돌봤다. 다시 힘차게 달린다`
          : `치료비 ${HORSE_TREAT_COST}냥이 모자라다 (금화 부족)`, 3600);
      } });
  opts.push({ label: `✏ ${h.name} 이름 바꾸기`,
    fn: () => showMenu(`${h.name}의 새 이름은?`, nameMenuOptions(h, showMenu)) });
  opts.push({ label: `💰 ${h.name} 되팔기 (${horseSellPrice(h)}냥)`,
    fn: () => showMenu(
      `역참지기: “${h.name}을(를) ${horseSellPrice(h)}냥에 사겠소. 정말 파시겠소?”`,
      [{ label: "판다", fn: () => {
          const name = h.name;
          const r = sellHorse(wallet());
          if (r.ok) toast(`💰 ${name}을(를) ${r.price}냥에 팔았다. 더 좋은 말을 사려면 역참 메뉴에서`, 4200);
        } }]) });
  return opts;
}

function buyHorseAction(breed, name) {
  const wasRented = S.horse.rented;
  const r = buyHorse(wallet(), breed.id, name, S.gameMin);
  if (!r.ok) {
    toast(r.reason === "gold"
      ? `역참지기: “${breed.name}은(는) ${breed.price}냥이오. 돈이 모자라오.” (금화 부족)`
      : "역참지기: “이미 말이 있지 않소. 먼저 파시오.”", 4200);
    return;
  }
  snapHorsePos();
  toast(`🐎 ${breed.name} '${name}'을(를) 샀다! 이제 내 말이다. ` +
    `타고 다닌 거리만큼 숙련이 오른다${wasRented ? " (대여 말은 역참으로 돌아갔다)" : ""} ` +
    `(내리면 상호작용으로 따라오기/기다리기 명령)`, 5600);
}

function settleHorseGrudge() {
  const e = S.ledger.find((x) => x.subject === "player" &&
    x.target === "horse_thief" && x.kind === "grudge" && !x.settled);
  if (e) e.settled = true;
}

/** 상호작용 대상이 없을 때의 말 명령 메뉴. 처리했으면 true.
 *  타고 있으면 내리고, 곁에 있으면 명령 메뉴, 기다리는 중이면 부르기. */
export function tryHorseInteract(showMenu) {
  ensureHorse();
  const h = S.horse.owned;
  if (S.horse.mounted) { dismountHorse(); return true; }
  if (horsePresent(h)) {
    const opts = [
      { label: `🐎 ${h.name}에 타기`, fn: () => mountHorse() },
    ];
    if (h.mode === "wait" && canCallHorse(h, horseScope()))
      opts.push({ label: `🎵 휘파람으로 ${h.name} 부르기`, fn: () => callHorse() });
    if (h.mode === "follow")
      opts.push({ label: `✋ ${h.name} 여기서 기다리게 하기`, fn: () => {
        const pp = playerScopePos();
        setHorseMode(h, "wait", { scope: horseScope(), x: pp.x, z: pp.z });
        toast(`✋ ${h.name}에게 기다리라고 했다. 홍등가 같은 곳에 오래 두면 도둑맞을 수 있다`, 4200);
      } });
    else if (h.mode === "wait")
      opts.push({ label: `🐎 ${h.name} 따라오게 하기`, fn: () => {
        if (canCallHorse(h, horseScope())) callHorse();
        else toast(`${h.name}은(는) 다른 곳에서 기다리는 중이다. 역참 탁송으로 불러올 수 있다`, 4200);
      } });
    if (itemCount(S.inventory || {}, "dried_ration") > 0)
      opts.push({ label: `🍙 건량 먹이기 (${h.name} 지구력 회복)`, fn: () => {
        const next = removeItem(S.inventory, "dried_ration", 1);
        if (!next) return;
        S.inventory = next;
        feedHorse(h, S.gameMin);
        toast(`🍙 ${h.name}이(가) 건량을 받아먹었다. 지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)}`, 3200);
      } });
    // 2026-12-31: 메뉴 머리말에 상태 줄이 이미 보이므로 "상태 보기" 토스트 중복 제거 — 누적 기승·속도까지 머리말에 담는다.
    showMenu(`${horseStatusLine(h)} · 누적 기승 ${rideDistanceText(h.distanceMeters)} · 속도 ${speedRatioText(horseSpeed(h))}`, opts);
    return true;
  }
  if (S.horse.rented) { mountHorse(); return true; }
  if (h?.lost) {
    toast(`🐎 ${h.name}은(는) 도둑맞았다. 역참에서 수소문하자`, 3800);
    return true;
  }
  if (h?.mode === "stabled") {
    const loc = locationById(h.stabledAt);
    toast(`🐎 ${h.name}은(는) ${loc ? loc.name : "다른 거점"} 마구간에 있다. 역참에서 찾거나 탁송하자`, 4200);
    return true;
  }
  return false;
}

/** 행동불능/큰 낙하로 말이 다친다 (타고 있었을 때만). */
export function onPlayerDownedMounted() {
  const h = ownedHorse();
  if (!S.horse.mounted || mountKind() !== "owned" || !h) return;
  injureHorse(h);
  toast(`🐎 ${h.name}도 다쳤다 (컨디션 ${Math.round(h.condition)}). 역참 치료나 휴식이 필요하다`, 4200);
}

// ---------- 틱 업데이트 (sim.js가 매 틱 호출) ----------
let lastGameMin = null;
let exhaustedWarned = false;
export function updateHorse(dt, movedMeters) {
  ensureHorse();
  const h = S.horse.owned, p = S.player;
  const gameDelta = lastGameMin === null ? 0
    : Math.max(0, Math.min(3 * 1440, S.gameMin - lastGameMin));
  lastGameMin = S.gameMin;
  if (h) {
    const ridingOwned = S.horse.mounted && mountKind() === "owned";
    if (ridingOwned && movedMeters > 0) {
      const ev = recordRiding(h, movedMeters);
      if (ev.leveledUp)
        toast(`🐎 ${h.name}과(와) ${HORSE_LEVEL_NAMES[horseLevel(h)]}가 됐다! 속도·지구력이 올랐다`, 4200);
      if (ev.exhausted && !exhaustedWarned) {
        exhaustedWarned = true;
        toast(`🐎 ${h.name}이(가) 지쳤다. 내려서 쉬게 하거나 여물을 먹이자`, 4200);
      }
    }
    if (h.stamina > horseMaxStamina(h) * 0.25) exhaustedWarned = false;
    restHorse(h, gameDelta, S.gameMin, ridingOwned);
    // 도난: 위험한 곳에 기다리게 두고 멀리 떨어져 있을 때만
    if (h.mode === "wait" && h.anchor && !S.wilderness &&
        h.anchor.scope === S.locationId) {
      const dist = Math.hypot(h.anchor.x - p.pos.x, h.anchor.z - p.pos.z);
      const risky = inAlley(h.anchor.x, h.anchor.z);
      if (rollHorseTheft(h, Math.random(), risky, dist, gameDelta,
          S.gameMin, S.locationId)) {
        addLedger("player", "horse_thief", "grudge", 25,
          `${h.name} 도난`);
        toast(`⚠ ${h.name}이(가) 사라졌다! 말 도둑이 끌고 간 것 같다. ` +
          `역참에서 수소문하자 (은원 장부에 원한 기록)`, 5600);
      }
    }
    // 압박 회수 도착
    if (!S.wilderness && collectRecoveredHorse(h, S.gameMin, S.locationId)) {
      settleHorseGrudge();
      toast(`🐎 소문이 일을 했다. ${h.name}이(가) 마구간으로 돌아왔다! 역참에서 찾자`, 5200);
    }
  }
  updateHorsePos(dt);
}

/** 말 메시 위치(로컬 좌표) 갱신. main.js 렌더 동기화가 읽는다. */
export function updateHorsePos(dt = 1 / 30) {
  ensureHorse();
  const pos = S.horse.pos, p = S.player, h = S.horse.owned;
  const present = horsePresent(h) || S.horse.rented;
  pos.visible = !!present && !S.horse.mounted && !S.boatVoyage;
  if (!pos.visible) return;
  let tx, tz, tyaw = p.yaw;
  if (h && h.mode === "wait" && h.anchor) {
    if (h.anchor.scope !== horseScope()) { pos.visible = false; return; }
    if (S.wilderness) {
      tx = h.anchor.x - S.wilderness.worldX0;
      tz = h.anchor.z - S.wilderness.worldZ0;
    } else { tx = h.anchor.x; tz = h.anchor.z; }
    tyaw = pos.yaw;
  } else {
    // 따라오기: 플레이어 뒤쪽 옆에 붙는다
    tx = p.pos.x - Math.sin(p.yaw) * 2.4 + Math.cos(p.yaw) * 0.9;
    tz = p.pos.z - Math.cos(p.yaw) * 2.4 - Math.sin(p.yaw) * 0.9;
  }
  const dx = tx - pos.x, dz = tz - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 30) { pos.x = tx; pos.z = tz; pos.yaw = tyaw; }
  else if (dist > 0.05) {
    const stepLen = Math.min(dist, (dist > 6 ? 9 : 4.5) * dt);
    pos.x += dx / dist * stepLen;
    pos.z += dz / dist * stepLen;
    pos.yaw = Math.atan2(dx, dz);
    pos.moving = stepLen / Math.max(dt, 1e-6);
  } else pos.moving = 0;
  pos.y = groundHeight(pos.x, pos.z, p.pos.y + 0.55);
}

/** HUD 한 줄 (소유 말 있을 때만). */
export function horseHudLine() {
  const h = ownedHorse();
  if (!h) return "";
  if (h.lost) return `🐎 ${h.name} 도난 — 역참 수소문`;
  const mode = S.horse.mounted && mountKind() === "owned" ? "기마"
    : h.mode === "stabled" ? "마구간"
    : h.mode === "wait" ? "기다리는 중" : "따라오는 중";
  return `🐎 ${h.name} ${mode} · 지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)}`;
}
