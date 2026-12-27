// 말 소유·육성 코어 로직 (엔진 독립, three/DOM 금지).
// 설계: docs/horse-ownership.md, spec-review 우선순위 9번 잔여 (2026-12-27).
//
// - 역참/마방에서 품종별 말을 사서 소유한다. 대여 말(역참, 고정 속도)과 달리
//   소유 말은 이름·숙련(탄 거리)·지구력·컨디션이 세션을 넘어 남는다.
// - 운용은 따라오기/기다리기/마구간 맡기기 셋. 기다리게 둔 말을 홍등가 같은
//   위험한 곳에 오래 방치하면 도둑맞을 수 있고, 역참 수소문으로 되찾는다
//   (은원 장부·소문과 연결). 죽음 같은 영구 상실은 두지 않는다 — 다치면
//   느려지고 역참 치료/휴식으로 회복한다.
// - 관리 부담은 가볍게: 지구력은 내리면 저절로 차고, 여물(역참 5냥/건량)은
//   선택적 가속이다. 굶겨 죽거나 매일 돌봐야 하는 규칙은 없다.
//
// 상태는 전부 JSON 직렬화 가능한 값만 담는다.

/** 대여 말 기준 속도 (geography HORSE_SPEED와 동일 — 순환 import 회피용 복제). */
export const RENTED_HORSE_SPEED = 14.3;
export const HORSE_FEED_COST = 5;      // 역참 여물값(냥)
export const HORSE_STABLE_COST = 5;    // 마구간 맡기기(냥, 찾을 때는 무료)
export const HORSE_TREAT_COST = 25;    // 역참 치료(냥)
export const HORSE_SEARCH_COST = 10;   // 도난 말 수소문 정보값(냥)
export const HORSE_TRANSPORT_FEE = 30; // 다른 거점에 둔 말 탁송비(냥)

export interface HorseBreed {
  id: string;
  name: string;
  grade: string;        // 등급 표기 (하품/중품/상품)
  price: number;        // 냥
  speed: number;        // m/s (숙련·지구력·컨디션 보정 전)
  stamina: number;      // 지구력 풀
  rangeMeters: number;  // 지구력 풀로 달릴 수 있는 거리 (소모율 산출)
  desc: string;
}

export const HORSE_BREEDS: HorseBreed[] = [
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

export function horseBreedById(id: string): HorseBreed | undefined {
  return HORSE_BREEDS.find((b) => b.id === id);
}

/** 거점 종류별 역참 재고. 대완마는 큰 도시·세외·접경(서역 길목)에서만 판다. */
export function horseStockForHubKind(kind: string): HorseBreed[] {
  if (kind === "city" || kind === "seoe" || kind === "border") return [...HORSE_BREEDS];
  return HORSE_BREEDS.filter((b) => b.id !== "dayuan");
}

/** 이름 후보 (메뉴에서 고르거나 직접 짓는다). */
export const HORSE_NAME_SUGGESTIONS = [
  "흑풍", "백설", "청풍", "질풍", "운룡", "천리", "묵린", "홍염",
];

export type HorseMode = "follow" | "wait" | "stabled";

export interface HorseAnchor {
  scope: string; // 거점 id 또는 "wilderness"
  x: number; z: number; // 거점이면 로컬 좌표, 야외면 월드 좌표
}

export interface HorseLoss {
  kind: "stolen";
  sinceGameMin: number;
  hubId: string | null;      // 도둑맞은 거점 (야외면 null)
  known: boolean;            // 수소문으로 행방을 아는가
  recoverAtGameMin: number | null; // 압박 회수 예정 시각 (몸값 회수는 즉시)
}

export interface OwnedHorse {
  breedId: string;
  name: string;
  xp: number;              // 숙련 경험치 (탄 거리·여물로 오른다)
  distanceMeters: number;  // 누적 기승 거리
  stamina: number;         // 현재 지구력 0..horseMaxStamina
  condition: number;       // 컨디션 0..100 (다치면 떨어져 느려진다)
  mode: HorseMode;
  stabledAt: string | null; // mode==="stabled"일 때 맡긴 거점 id
  anchor: HorseAnchor | null; // mode==="wait"일 때 기다리는 자리
  fedUntilGameMin: number; // 여물 효과 종료 게임 분
  lost: HorseLoss | null;  // 도난 상태 (null이면 곁/마구간에 있다)
  boughtAtGameMin: number;
}

export function createOwnedHorse(breedId: string, name: string,
    gameMin: number): OwnedHorse | null {
  const breed = horseBreedById(breedId);
  if (!breed) return null;
  return {
    breedId, name: sanitizeHorseName(name) || breed.name,
    xp: 0, distanceMeters: 0, stamina: breed.stamina, condition: 100,
    mode: "follow", stabledAt: null, anchor: null,
    fedUntilGameMin: 0, lost: null, boughtAtGameMin: gameMin,
  };
}

export function sanitizeHorseName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ").slice(0, 12);
}

/** 세이브에서 읽은 소유 말 정리. 모르는 품종/깨진 값은 말 없음(null)으로. */
export function sanitizeOwnedHorse(raw: unknown): OwnedHorse | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const breed = typeof r.breedId === "string" ? horseBreedById(r.breedId) : undefined;
  if (!breed) return null;
  const num = (v: unknown, dflt: number, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(lo, Math.min(hi, v)) : dflt;
  const mode: HorseMode = r.mode === "wait" || r.mode === "stabled"
    ? r.mode : "follow";
  const anchorRaw = r.anchor as Record<string, unknown> | null;
  const anchor: HorseAnchor | null =
    anchorRaw && typeof anchorRaw === "object" &&
    typeof anchorRaw.scope === "string" &&
    typeof anchorRaw.x === "number" && Number.isFinite(anchorRaw.x) &&
    typeof anchorRaw.z === "number" && Number.isFinite(anchorRaw.z)
      ? { scope: anchorRaw.scope, x: anchorRaw.x, z: anchorRaw.z } : null;
  const lostRaw = r.lost as Record<string, unknown> | null;
  const lost: HorseLoss | null =
    lostRaw && typeof lostRaw === "object" && lostRaw.kind === "stolen"
      ? { kind: "stolen",
          sinceGameMin: num(lostRaw.sinceGameMin, 0, 0, 1e12),
          hubId: typeof lostRaw.hubId === "string" ? lostRaw.hubId : null,
          known: lostRaw.known === true,
          recoverAtGameMin: typeof lostRaw.recoverAtGameMin === "number" &&
            Number.isFinite(lostRaw.recoverAtGameMin)
            ? lostRaw.recoverAtGameMin : null }
      : null;
  const horse: OwnedHorse = {
    breedId: breed.id,
    name: sanitizeHorseName(r.name) || breed.name,
    xp: num(r.xp, 0, 0, 1e9),
    distanceMeters: num(r.distanceMeters, 0, 0, 1e12),
    stamina: 0, // 아래에서 최대치로 클램프
    condition: num(r.condition, 100, 0, 100),
    mode: lost ? "follow" : mode,
    stabledAt: mode === "stabled" && typeof r.stabledAt === "string"
      ? r.stabledAt : null,
    anchor: mode === "wait" ? anchor : null,
    fedUntilGameMin: num(r.fedUntilGameMin, 0, 0, 1e12),
    lost,
    boughtAtGameMin: num(r.boughtAtGameMin, 0, 0, 1e12),
  };
  if (horse.mode === "stabled" && !horse.stabledAt) horse.mode = "follow";
  if (horse.mode === "wait" && !horse.anchor) horse.mode = "follow";
  horse.stamina = num(r.stamina, breed.stamina, 0, horseMaxStamina(horse));
  return horse;
}

// ---------- 숙련·속도 ----------

/** 숙련 단계 경계 (xp). 탄 거리 12m당 1xp라 3단계는 약 5km 기승. */
export const HORSE_LEVEL_XP = [0, 60, 180, 420];
export const HORSE_LEVEL_NAMES = ["낯선 사이", "익숙한 사이", "한몸", "심유영서"];

export function horseLevel(h: OwnedHorse): number {
  let lv = 0;
  for (let i = 0; i < HORSE_LEVEL_XP.length; i++)
    if (h.xp >= HORSE_LEVEL_XP[i]) lv = i;
  return lv;
}

export function horseMaxStamina(h: OwnedHorse): number {
  return (horseBreedById(h.breedId)?.stamina ?? 70) + horseLevel(h) * 10;
}

/** 현재 기승 속도 m/s. 숙련 +3%/단계, 지구력 20% 아래부터 지치고,
 *  컨디션이 나쁘면 느려진다. 지쳐도 도보보다는 빠르다. */
export function horseSpeed(h: OwnedHorse): number {
  const breed = horseBreedById(h.breedId);
  if (!breed) return RENTED_HORSE_SPEED;
  const ratio = horseMaxStamina(h) > 0 ? h.stamina / horseMaxStamina(h) : 0;
  const staminaFactor = ratio >= 0.2 ? 1 : 0.55 + (ratio / 0.2) * 0.45;
  const conditionFactor = 0.7 + 0.3 * (h.condition / 100);
  return breed.speed * (1 + horseLevel(h) * 0.03) * staminaFactor * conditionFactor;
}

/** 야외 여정 게임 시간: 빠른 말일수록 같은 거리를 적은 게임 시간에 간다.
 *  대여 말 속도(14.3)면 GAME_MIN_PER_METER.horse(1분/m) 그대로다. */
export function horseTravelMinPerMeter(speed: number): number {
  return 1 * (RENTED_HORSE_SPEED / Math.max(1, speed));
}

export function horsePresent(h: OwnedHorse | null): boolean {
  return !!h && !h.lost && h.mode !== "stabled";
}

/** 지금 이 자리(scope)에서 부를 수 있는가. 기다리는 중이고 같은 범위일 때만. */
export function canCallHorse(h: OwnedHorse | null, scope: string): boolean {
  return !!h && !h.lost && h.mode === "wait" && !!h.anchor &&
    h.anchor.scope === scope;
}

// ---------- 구매·판매·이름 ----------

export interface HorseWallet {
  gold: number;
  ownedHorse: OwnedHorse | null;
  horseRented?: boolean;
  mounted?: boolean;
}

export type HorseResult = { ok: boolean; reason?: string };

/** 말 구매. 이미 소유 말이 있으면 실패(먼저 팔아야 한다). 대여 중이면
 *  대여 말은 역참으로 돌아간다. 산 말은 바로 타고 출발한다. */
export function buyHorse(w: HorseWallet, breedId: string, name: string,
    gameMin: number): HorseResult {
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

/** 되팔기 가격: 기본 40%에 숙련·컨디션 가산, 최대 75%. 도난 중에는 못 판다. */
export function horseSellPrice(h: OwnedHorse): number {
  const breed = horseBreedById(h.breedId);
  if (!breed || h.lost) return 0;
  const ratio = Math.min(0.75,
    0.4 + horseLevel(h) * 0.08 + (h.condition / 100) * 0.1);
  return Math.max(1, Math.floor(breed.price * ratio));
}

export function sellHorse(w: HorseWallet): HorseResult & { price?: number } {
  if (!w.ownedHorse) return { ok: false, reason: "no_horse" };
  if (w.ownedHorse.lost) return { ok: false, reason: "lost" };
  const price = horseSellPrice(w.ownedHorse);
  w.gold += price;
  w.ownedHorse = null;
  w.mounted = false;
  return { ok: true, price };
}

export function renameHorse(h: OwnedHorse, name: string): boolean {
  const clean = sanitizeHorseName(name);
  if (!clean) return false;
  h.name = clean;
  return true;
}

// ---------- 육성: 기승·여물·휴식·치료 ----------

/** 기승 거리 반영: 숙련 xp와 지구력 소모. 단계 상승/탈진 도달을 알린다. */
export function recordRiding(h: OwnedHorse, meters: number):
    { leveledUp: boolean; exhausted: boolean } {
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

/** 여물 먹이기: 지구력 40% 회복 + 숙련 소량 + 12시간 포만(휴식 회복 가속). */
export function feedHorse(h: OwnedHorse, gameMin: number): void {
  h.stamina = Math.min(horseMaxStamina(h), h.stamina + horseMaxStamina(h) * 0.4);
  h.xp += 4;
  h.fedUntilGameMin = Math.max(h.fedUntilGameMin, gameMin + 12 * 60);
}

/** 휴식 회복 (게임 분 경과분). 타고 있는 동안은 회복하지 않는다.
 *  마구간 > 기다리기 > 따라오기 순으로 빠르고, 여물 먹은 뒤면 더 빠르다. */
export function restHorse(h: OwnedHorse, gameMinDelta: number,
    gameMin: number, mounted: boolean): void {
  if (mounted || h.lost || gameMinDelta <= 0) return;
  const hours = gameMinDelta / 60;
  const fed = gameMin < h.fedUntilGameMin;
  const staminaPerHour = (h.mode === "stabled" ? 25
    : h.mode === "wait" ? 14 : 8) * (fed ? 1.6 : 1);
  h.stamina = Math.min(horseMaxStamina(h), h.stamina + staminaPerHour * hours);
  const conditionPerHour = h.mode === "stabled" ? 2 : h.mode === "wait" ? 0.5 : 0.2;
  h.condition = Math.min(100, h.condition + conditionPerHour * hours);
}

/** 다침: 행동불능으로 쓰러지거나 크게 떨어질 때. 죽지는 않는다. */
export function injureHorse(h: OwnedHorse, amount = 35): void {
  h.condition = Math.max(5, h.condition - amount);
  h.stamina = Math.min(h.stamina, horseMaxStamina(h) * 0.3);
}

export function treatHorse(w: HorseWallet): HorseResult {
  const h = w.ownedHorse;
  if (!h) return { ok: false, reason: "no_horse" };
  if (h.condition >= 100) return { ok: false, reason: "healthy" };
  if (w.gold < HORSE_TREAT_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_TREAT_COST;
  h.condition = 100;
  h.stamina = Math.max(h.stamina, horseMaxStamina(h) * 0.5);
  return { ok: true };
}

// ---------- 운용: 따라오기/기다리기/마구간/탁송 ----------

export function setHorseMode(h: OwnedHorse, mode: HorseMode,
    anchor: HorseAnchor | null = null, hubId: string | null = null): void {
  h.mode = mode;
  h.anchor = mode === "wait" ? anchor : null;
  h.stabledAt = mode === "stabled" ? hubId : null;
}

/** 마구간에 맡기기 (역참에서). 맡긴 동안 지구력·컨디션이 빠르게 찬다. */
export function stableHorse(w: HorseWallet, hubId: string): HorseResult {
  const h = w.ownedHorse;
  if (!h || h.lost) return { ok: false, reason: "no_horse" };
  if (h.mode === "stabled") return { ok: false, reason: "already_stabled" };
  if (w.gold < HORSE_STABLE_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_STABLE_COST;
  setHorseMode(h, "stabled", null, hubId);
  w.mounted = false;
  return { ok: true };
}

/** 마구간에서 찾기. 다른 거점에 맡겼으면 탁송비를 내고 이 거점으로 데려온다.
 *  기다리게 둔 말이 다른 범위에 있어도 탁송으로 불러올 수 있다(길 잃음 방지). */
export function retrieveHorse(w: HorseWallet, hubId: string):
    HorseResult & { transported?: boolean } {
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

// ---------- 도난과 회수 (은원·소문 연결) ----------

/** 시간당 도난 확률. 위험한 곳(홍등가 등)에 기다리게 두고 멀리 떨어졌을
 *  때만 굴린다. 숙련이 높으면 말이 주인을 알아보고 버텨 확률이 준다. */
export function horseTheftChancePerHour(h: OwnedHorse, risky: boolean,
    playerDistMeters: number): number {
  if (!risky || h.lost || h.mode !== "wait" || playerDistMeters < 25) return 0;
  return Math.max(0.01, 0.09 - horseLevel(h) * 0.02);
}

/** 도난 판정. rand(0..1)와 경과 게임 분으로 굴리고, 도둑맞으면 lost를 세운다. */
export function rollHorseTheft(h: OwnedHorse, rand: number, risky: boolean,
    playerDistMeters: number, gameMinDelta: number, gameMin: number,
    hubId: string | null): boolean {
  const perHour = horseTheftChancePerHour(h, risky, playerDistMeters);
  if (perHour <= 0 || gameMinDelta <= 0) return false;
  const chance = 1 - Math.pow(1 - perHour, gameMinDelta / 60);
  if (rand >= chance) return false;
  h.lost = { kind: "stolen", sinceGameMin: gameMin, hubId,
    known: false, recoverAtGameMin: null };
  h.anchor = null;
  return true;
}

/** 몸값 회수 비용: 말값의 15% (최소 30냥). */
export function horseRansom(h: OwnedHorse): number {
  const breed = horseBreedById(h.breedId);
  return Math.max(30, Math.round((breed?.price ?? 200) * 0.15));
}

/** 역참 수소문: 정보값을 내면 행방을 안다. */
export function searchHorse(w: HorseWallet): HorseResult {
  const h = w.ownedHorse;
  if (!h?.lost) return { ok: false, reason: "not_lost" };
  if (h.lost.known) return { ok: false, reason: "already_known" };
  if (w.gold < HORSE_SEARCH_COST) return { ok: false, reason: "gold" };
  w.gold -= HORSE_SEARCH_COST;
  h.lost.known = true;
  return { ok: true };
}

/** 되찾기: 몸값(즉시, 이 거점 마구간으로) 또는 평판/신용 압박(하루 뒤 도착).
 *  압박은 협객급 평판(45+)이나 신용 60+일 때만 통한다 — 소문이 일을 한다. */
export function recoverHorse(w: HorseWallet, method: "ransom" | "pressure",
    ctx: { standing: number; credit: number; gameMin: number; hubId: string }):
    HorseResult {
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

/** 압박 회수 도착 확인: 예정 시각이 지났으면 이 거점 마구간에 들어온다. */
export function collectRecoveredHorse(h: OwnedHorse, gameMin: number,
    hubId: string): boolean {
  if (!h.lost || h.lost.recoverAtGameMin === null ||
      gameMin < h.lost.recoverAtGameMin) return false;
  h.lost = null;
  setHorseMode(h, "stabled", null, hubId);
  h.stamina = Math.max(h.stamina, horseMaxStamina(h) * 0.4);
  return true;
}

// ---------- 표시 ----------

/** HUD/메뉴용 한 줄 상태. */
export function horseStatusLine(h: OwnedHorse | null): string {
  if (!h) return "소유 말 없음";
  const breed = horseBreedById(h.breedId);
  const where = h.lost ? "도난당함"
    : h.mode === "stabled" ? "마구간"
    : h.mode === "wait" ? "기다리는 중" : "곁에 있음";
  return `🐎 ${h.name} (${breed?.name ?? "?"} · ${HORSE_LEVEL_NAMES[horseLevel(h)]} · ` +
    `지구력 ${Math.round(h.stamina)}/${horseMaxStamina(h)} · ` +
    `컨디션 ${Math.round(h.condition)} · ${where})`;
}
