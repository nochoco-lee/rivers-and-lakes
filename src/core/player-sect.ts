// 자기 문파 창설 + 거처/재산 (순수 로직)
// 설계: docs/sects-and-affiliation.md (문파=무협판 길드, 창설 문파도 진영을
// 고른다), docs/spec-review.md 우선순위 12번(문파 창설 + 거처/재산).
// 게임 미러: src/game/player-sect.js (하네스 패리티 검사).
//
// 원칙:
// - 창설은 플레이어 상태/시스템 중심이다. 거점 데이터(geography/hub-layouts)를
//   건드리지 않고, 거처는 기존 거점 건물(간판·시설·좌표 참조) 매입/임대 또는
//   야외 거처(월드 좌표)로 기록만 한다.
// - 기존 입문 시스템과 정합: 다른 문파 소속이면 창설할 수 없고(먼저 이탈),
//   자기 문파가 있으면 다른 문파에 입문할 수 없다(게임 레이어에서 막는다).
//   진영 문턱은 입문 자격(joinEligibility)과 같은 결을 쓴다.
// - 유지비는 하루 단위 정산: 제자 수입이 문파 자금에 들어오고, 거처·제자·
//   시설 유지비가 자금에서 나간다. 못 내면 연체·평판 하락·제자 이탈로 이어진다.

export type PlayerSectFaction = "jeongpa" | "sapa" | "magyo" | "neutral";
export type ResidenceKind = "buy" | "rent" | "wild";
export type FacilityKind = "kitchen" | "clinic" | "training";

export interface Residence {
  kind: ResidenceKind;
  hubId: string | null;        // 거점 건물/거점 외곽이면 거점 id, 순수 야외면 null
  buildingSign: string | null; // 매입/임대한 기존 건물 간판 (야외면 null)
  facility: string | null;     // 건물 시설 종류 (house/warehouse/martial 등)
  x: number; z: number;        // 거점 안 좌표 (야외 거처는 0)
  worldX: number | null;       // 야외 거처 월드 좌표
  worldZ: number | null;
}
export interface Disciple {
  id: string; name: string; role: string; job: string | null;
  hubId: string | null;        // 모집한 거점
  loyalty: number;             // 0~100, 0이면 떠난다
  skill: number;               // 0~100, 하루마다 조금씩 오른다
  contribution: number;        // 제자 개인 공헌 누적
  joinedAtGameMin: number;
}
export interface PlayerSectState {
  name: string;
  faction: PlayerSectFaction;
  foundedAtGameMin: number;
  residence: Residence;
  treasury: number;            // 문파 자금 (냥)
  reputation: number;          // 문파 평판 -100~100
  contribution: number;        // 문파 공헌 누적 (의뢰·제자 활동)
  disciples: Disciple[];
  storage: Record<string, number>; // 거처 보관함 itemId -> 개수
  facilities: Record<FacilityKind, number>; // 시설 단계 0~3
  arrears: number;             // 유지비 연체 일수 누적 (임대 거처는 3이면 쫓겨난다)
  lastUpkeepGameMin: number;   // 마지막 일일 정산 기준 시각
  facilityUseDay: Record<"meal" | "treatment" | "training", number>;
}

export const FOUNDING_FEE = 50; // 현판·신고·개파식 비용
export const RESIDENCE_DEFS: Record<ResidenceKind, {
  label: string; upfront: number; dailyUpkeep: number;
  discipleCap: number; storageCap: number; facilityMax: number;
}> = {
  buy:  { label: "건물 매입", upfront: 300, dailyUpkeep: 6,
    discipleCap: 12, storageCap: 200, facilityMax: 3 },
  rent: { label: "건물 임대", upfront: 60, dailyUpkeep: 9, // 보증금 + 임대료 포함 일일 유지비
    discipleCap: 6, storageCap: 80, facilityMax: 2 },
  wild: { label: "야외 거처", upfront: 30, dailyUpkeep: 2,
    discipleCap: 3, storageCap: 40, facilityMax: 1 },
};
export const FACILITY_DEFS: Record<FacilityKind, {
  name: string; upgradeCosts: number[]; // 단계 0->1, 1->2, 2->3
}> = {
  kitchen:  { name: "식당", upgradeCosts: [80, 160, 320] },
  clinic:   { name: "약방", upgradeCosts: [100, 200, 400] },
  training: { name: "연무장", upgradeCosts: [80, 160, 320] },
};
export const FACTION_LABEL: Record<PlayerSectFaction, string> = {
  jeongpa: "정파", sapa: "사파", magyo: "마교 산하", neutral: "중립",
};
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

// ---------- 이름·창설 자격 ----------
export function validateSectName(name: unknown,
    existingNames: string[] = []): { ok: boolean; reason: string; name: string } {
  const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (clean.length < 2 || clean.length > 12)
    return { ok: false, reason: "문파 이름은 2~12자여야 한다", name: clean };
  if (/[<>{}[\]\\/]/.test(clean))
    return { ok: false, reason: "문파 이름에 쓸 수 없는 글자가 있다", name: clean };
  if (existingNames.some((n) => n === clean))
    return { ok: false, reason: `이미 강호에 ${clean}이(가) 있다. 다른 이름을 지어야 한다`, name: clean };
  return { ok: true, reason: "", name: clean };
}
export const foundingCost = (kind: ResidenceKind) =>
  FOUNDING_FEE + RESIDENCE_DEFS[kind].upfront;

export interface FoundingContext {
  hasSect: boolean;        // 기존 문파 소속인가
  hasPlayerSect: boolean;  // 이미 자기 문파가 있는가
  gold: number; standing: number; credit: number;
  name: string; existingNames?: string[];
  faction: PlayerSectFaction; residenceKind: ResidenceKind;
}
/**
 * 창설 자격. 진영 문턱은 입문 자격과 같은 결이다: 정파는 평판, 사파는 신용,
 * 마교 산하는 협객의 이름이 너무 높으면 경계받고, 중립은 문턱이 없는 대신
 * 어느 쪽 보호도 없다(수입 배율·평판 드리프트에서 갈린다).
 */
export function foundingEligibility(ctx: FoundingContext):
    { ok: boolean; reason: string; cost: number } {
  const cost = foundingCost(ctx.residenceKind);
  if (ctx.hasPlayerSect)
    return { ok: false, reason: "이미 자기 문파가 있다. 해산해야 새로 세울 수 있다", cost };
  if (ctx.hasSect)
    return { ok: false, reason: "다른 문파에 속해 있다. 먼저 그곳을 떠나야 자기 문파를 세울 수 있다", cost };
  const v = validateSectName(ctx.name, ctx.existingNames || []);
  if (!v.ok) return { ok: false, reason: v.reason, cost };
  if (ctx.faction === "jeongpa" && ctx.standing < -10)
    return { ok: false, reason: "평판이 너무 나빠 무림맹이 정파 문파로 인정하지 않는다 (평판 -10 이상 필요)", cost };
  if (ctx.faction === "sapa" && ctx.credit < 10)
    return { ok: false, reason: "신용이 너무 낮아 사파 네트워크가 받아주지 않는다 (신용 10 이상 필요)", cost };
  if (ctx.faction === "magyo" && ctx.standing > 10)
    return { ok: false, reason: "협객의 이름이 높은 자의 산하 편입은 마교가 경계한다 (평판 +10 이하 필요)", cost };
  if (ctx.gold < cost)
    return { ok: false, reason: `개파 비용 ${cost}냥이 필요하다 (개파식 ${FOUNDING_FEE}냥 + ${RESIDENCE_DEFS[ctx.residenceKind].label} ${RESIDENCE_DEFS[ctx.residenceKind].upfront}냥)`, cost };
  return { ok: true, reason: "", cost };
}

export function createPlayerSect(opts: {
  name: string; faction: PlayerSectFaction; residence: Residence;
  gameMin: number; standing: number; credit: number;
}): PlayerSectState {
  const kind = opts.residence.kind;
  const reputation = clamp(Math.round(
    opts.faction === "sapa" ? (opts.credit - 20) / 2 : opts.standing / 2), -30, 30);
  return {
    name: opts.name, faction: opts.faction, foundedAtGameMin: opts.gameMin,
    residence: { ...opts.residence },
    treasury: 0, reputation, contribution: 0,
    disciples: [], storage: {},
    facilities: kind === "buy" ? { kitchen: 1, clinic: 0, training: 1 }
      : kind === "rent" ? { kitchen: 1, clinic: 0, training: 0 }
      : { kitchen: 0, clinic: 0, training: 1 }, // 야외는 모닥불 식사 + 공터 연무
    arrears: 0, lastUpkeepGameMin: opts.gameMin,
    facilityUseDay: { meal: -1, treatment: -1, training: -1 },
  };
}
/** 창설 진영 -> 플레이어 진영 (중립은 낭인으로 남는다). */
export const playerFactionFor = (f: PlayerSectFaction) =>
  f === "neutral" ? "nangin" : f;

// ---------- 등급·정원·유지비 ----------
export const SECT_GRADES = ["무명 문파", "신흥 문파", "유명 문파", "명문"];
export function sectGradeIndex(s: PlayerSectState): number {
  const score = s.reputation + s.disciples.length * 8 + s.contribution / 10;
  return score >= 120 ? 3 : score >= 60 ? 2 : score >= 20 ? 1 : 0;
}
export const sectGrade = (s: PlayerSectState) => SECT_GRADES[sectGradeIndex(s)];
export const discipleCap = (s: PlayerSectState) =>
  RESIDENCE_DEFS[s.residence.kind].discipleCap + sectGradeIndex(s) * 2;
export const storageCap = (s: PlayerSectState) =>
  RESIDENCE_DEFS[s.residence.kind].storageCap;
export const storageUsed = (s: PlayerSectState) =>
  Object.values(s.storage).reduce((a, n) => a + n, 0);
export const dailyUpkeep = (s: PlayerSectState) =>
  RESIDENCE_DEFS[s.residence.kind].dailyUpkeep + s.disciples.length * 2 +
  (s.facilities.kitchen + s.facilities.clinic + s.facilities.training);
/** 제자 일일 수입: 의뢰·행상·보호비. 진영마다 돈 버는 결이 다르다. */
export function dailyIncome(s: PlayerSectState): number {
  const mul = { jeongpa: 0.8, sapa: 1.5, magyo: 1.2, neutral: 1.1 }[s.faction];
  const base = s.disciples.reduce((a, d) => a + 2 + Math.floor(d.skill / 25), 0);
  return Math.floor(base * mul);
}

// ---------- 일일 정산 (유지비·수입·제자 성장/이탈) ----------
export interface UpkeepResult {
  state: PlayerSectState; days: number; income: number; due: number;
  paid: number; shortfallDays: number; leftDisciples: string[];
  evicted: boolean; // 임대 연체 3일로 거처에서 쫓겨나 야외 거처가 됨
}
export function settleUpkeep(s0: PlayerSectState, gameMin: number): UpkeepResult {
  const days = Math.floor((gameMin - s0.lastUpkeepGameMin) / 1440);
  const out: UpkeepResult = { state: s0, days: 0, income: 0, due: 0, paid: 0,
    shortfallDays: 0, leftDisciples: [], evicted: false };
  if (days <= 0) return out;
  const s: PlayerSectState = JSON.parse(JSON.stringify(s0));
  const n = Math.min(days, 365);
  for (let i = 0; i < n; i++) {
    const income = dailyIncome(s);
    s.treasury += income; out.income += income;
    const due = dailyUpkeep(s);
    const paid = Math.min(s.treasury, due);
    s.treasury -= paid; out.due += due; out.paid += paid;
    if (paid < due) {
      out.shortfallDays++; s.arrears++;
      s.reputation = clamp(s.reputation - 3, -100, 100);
      for (const d of s.disciples) d.loyalty -= 12;
    } else {
      s.arrears = Math.max(0, s.arrears - 1);
      for (const d of s.disciples) d.loyalty = clamp(d.loyalty + 1, 0, 100);
      // 정파는 선행 소문이, 마교 산하는 위세가 평판을 조금씩 민다
      if (s.disciples.length && s.faction === "jeongpa")
        s.reputation = clamp(s.reputation + 0.2, -100, 100);
    }
    for (const d of s.disciples) {
      d.skill = clamp(d.skill + 1, 0, 100);
      d.contribution += 1; s.contribution += 1;
    }
    const leaving = s.disciples.filter((d) => d.loyalty <= 0);
    if (leaving.length) {
      out.leftDisciples.push(...leaving.map((d) => d.name));
      s.disciples = s.disciples.filter((d) => d.loyalty > 0);
      s.reputation = clamp(s.reputation - leaving.length * 2, -100, 100);
    }
    if (s.residence.kind === "rent" && s.arrears >= 3 && !out.evicted) {
      out.evicted = true;
      s.residence = { ...s.residence, kind: "wild", buildingSign: null,
        facility: null, x: 0, z: 0 };
      s.facilities = { kitchen: Math.min(1, s.facilities.kitchen),
        clinic: Math.min(1, s.facilities.clinic),
        training: Math.min(1, s.facilities.training) };
      s.arrears = 0;
      s.reputation = clamp(s.reputation - 10, -100, 100);
    }
  }
  s.lastUpkeepGameMin += days * 1440; // 남은 시간(하루 미만)은 다음 정산으로
  out.days = days; out.state = s;
  return out;
}

// ---------- 제자 모집 ----------
const RECRUITABLE_JOBS = new Set(["resident", "traveler", "beggar", "martial"]);
export interface RecruitNpc {
  id: string; name: string; role?: string; job?: string | null;
  disposition?: number; dead?: boolean; downed?: boolean; hostile?: boolean;
}
export function recruitEligibility(s: PlayerSectState, npc: RecruitNpc,
    ctx: { standing: number; credit: number }):
    { ok: boolean; reason: string; loyalty: number; skill: number; signingCost: number } {
  const base = { loyalty: 0, skill: 0, signingCost: 0 };
  if (npc.dead || npc.downed) return { ok: false, reason: "지금은 말을 걸 수 있는 상태가 아니다", ...base };
  if (npc.hostile) return { ok: false, reason: "적대적인 자는 제자로 받을 수 없다", ...base };
  if (s.disciples.some((d) => d.id === npc.id))
    return { ok: false, reason: "이미 내 문파의 제자다", ...base };
  if (s.disciples.length >= discipleCap(s))
    return { ok: false, reason: `거처가 좁아 제자를 더 받을 수 없다 (정원 ${discipleCap(s)}명)`, ...base };
  const jobOk = !npc.job || RECRUITABLE_JOBS.has(npc.job);
  const roleOk = ["commoner", "martial", "beggar"].includes(npc.role || "");
  if (!jobOk || !roleOk)
    return { ok: false, reason: "생업·소속이 있는 자라 문파에 몸담기 어렵다", ...base };
  // 충성도: 호감도 + 문파 평판 + 진영 궁합 (정파는 평판, 사파는 신용)
  const affinity = s.faction === "jeongpa" ? ctx.standing / 4
    : s.faction === "sapa" ? (ctx.credit - 20) / 4
    : s.faction === "magyo" ? -ctx.standing / 4 : 0;
  const loyalty = clamp(Math.round(35 + (npc.disposition ?? 20) / 2 +
    s.reputation / 4 + affinity), 5, 95);
  const skill = npc.role === "martial" ? 35 : npc.role === "beggar" ? 15 : 20;
  const signingCost = 10 + Math.floor(skill / 5); // 입문 축하금·채비값
  if (loyalty < 30)
    return { ok: false, reason: `아직 ${s.name}에 몸담을 마음이 없어 보인다 (문파 평판·호감을 올려 보자)`,
      loyalty, skill, signingCost };
  return { ok: true, reason: "", loyalty, skill, signingCost };
}
export function recruitDisciple(s: PlayerSectState, npc: RecruitNpc,
    opts: { hubId: string | null; gameMin: number; loyalty: number; skill: number }):
    PlayerSectState {
  return { ...s, disciples: [...s.disciples, {
    id: npc.id, name: npc.name, role: npc.role || "commoner",
    job: npc.job || null, hubId: opts.hubId, loyalty: opts.loyalty,
    skill: opts.skill, contribution: 0, joinedAtGameMin: opts.gameMin,
  }] };
}

// ---------- 의뢰 공헌·평판 (기존 공헌 시스템과 같은 결) ----------
/** 문주가 의뢰를 마치면 문파 공헌·평판이 오른다 (본거지 의뢰가 더 크다). */
export function playerSectQuestGain(s: PlayerSectState,
    quest: { scope?: string; originHubId?: string; rewardStanding?: number }):
    { contribution: number; reputation: number } {
  const base = quest.scope === "long" ? 30 : quest.scope === "field" ? 20 : 12;
  const atHome = !!s.residence.hubId && quest.originHubId === s.residence.hubId;
  const contribution = atHome ? base : Math.ceil(base / 2);
  const reputation = clamp(Math.round((quest.rewardStanding || 0) / 5) +
    (atHome ? 1 : 0), -3, 5);
  return { contribution, reputation };
}
export function applyQuestGain(s: PlayerSectState,
    gain: { contribution: number; reputation: number }): PlayerSectState {
  return { ...s, contribution: s.contribution + gain.contribution,
    reputation: clamp(s.reputation + gain.reputation, -100, 100) };
}

// ---------- 시설 혜택·확장 ----------
export interface FacilityBenefit { available: boolean; reason: string; hp: number; satietyMin: number }
export function facilityBenefit(s: PlayerSectState,
    kind: "meal" | "treatment" | "training", gameMin: number): FacilityBenefit {
  const day = Math.floor(gameMin / 1440);
  if (s.facilityUseDay[kind] >= day)
    return { available: false, reason: "오늘은 이미 이용했다 (내일 다시)", hp: 0, satietyMin: 0 };
  if (kind === "meal") {
    const lv = s.facilities.kitchen;
    if (lv < 1 && s.residence.kind !== "wild")
      return { available: false, reason: "식당이 없어 사문 밥을 차릴 수 없다 (시설 확장 필요)", hp: 0, satietyMin: 0 };
    return { available: true, reason: "", hp: 25 + lv * 15, satietyMin: 360 + lv * 120 };
  }
  if (kind === "treatment") {
    const lv = s.facilities.clinic;
    if (lv < 1)
      return { available: false, reason: "약방이 없어 치료받을 수 없다 (시설 확장 필요)", hp: 0, satietyMin: 0 };
    return { available: true, reason: "", hp: 30 + lv * 20, satietyMin: 0 };
  }
  const lv = s.facilities.training;
  if (lv < 1)
    return { available: false, reason: "연무장이 없어 함께 수련할 수 없다 (시설 확장 필요)", hp: 0, satietyMin: 0 };
  return { available: true, reason: "", hp: 0, satietyMin: 0 };
}
export function markFacilityUsed(s: PlayerSectState,
    kind: "meal" | "treatment" | "training", gameMin: number): PlayerSectState {
  return { ...s, facilityUseDay: { ...s.facilityUseDay,
    [kind]: Math.floor(gameMin / 1440) } };
}
export function facilityUpgrade(s: PlayerSectState, kind: FacilityKind):
    { ok: boolean; reason: string; cost: number; state: PlayerSectState } {
  const lv = s.facilities[kind];
  const max = RESIDENCE_DEFS[s.residence.kind].facilityMax;
  const cost = FACILITY_DEFS[kind].upgradeCosts[lv] ?? 0;
  if (lv >= max)
    return { ok: false, reason: `${FACILITY_DEFS[kind].name}은(는) 이 거처에서 더 키울 수 없다 (최대 ${max}단계)`, cost, state: s };
  if (s.treasury < cost)
    return { ok: false, reason: `문파 자금 ${cost}냥이 필요하다 (현재 ${Math.floor(s.treasury)}냥)`, cost, state: s };
  return { ok: true, reason: "", cost, state: { ...s,
    treasury: s.treasury - cost,
    facilities: { ...s.facilities, [kind]: lv + 1 } } };
}

// ---------- 보관함·자금·해산 ----------
export function storageTransfer(s: PlayerSectState, itemId: string, count: number,
    dir: "deposit" | "withdraw"):
    { ok: boolean; reason: string; state: PlayerSectState } {
  if (count <= 0) return { ok: false, reason: "개수가 올바르지 않다", state: s };
  const storage = { ...s.storage };
  if (dir === "deposit") {
    if (storageUsed(s) + count > storageCap(s))
      return { ok: false, reason: `보관함이 가득 찼다 (${storageUsed(s)}/${storageCap(s)})`, state: s };
    storage[itemId] = (storage[itemId] || 0) + count;
  } else {
    if ((storage[itemId] || 0) < count)
      return { ok: false, reason: "보관함에 그만큼 없다", state: s };
    storage[itemId] -= count;
    if (storage[itemId] <= 0) delete storage[itemId];
  }
  return { ok: true, reason: "", state: { ...s, storage } };
}
/** 해산 시 돌려받는 것: 자금 전액 + 매입 건물 처분가 절반 / 임대 보증금 절반. */
export const dissolveRefund = (s: PlayerSectState) => Math.floor(s.treasury) +
  (s.residence.kind === "buy" ? Math.floor(RESIDENCE_DEFS.buy.upfront / 2)
    : s.residence.kind === "rent" ? Math.floor(RESIDENCE_DEFS.rent.upfront / 2) : 0);

// ---------- 세이브 정리 ----------
export function sanitizePlayerSect(raw: unknown, opts: {
  hubIds?: Iterable<string>; itemIds?: Iterable<string>;
} = {}): PlayerSectState | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, any>;
  const nameV = validateSectName(r.name);
  if (!nameV.ok) return null;
  if (!["jeongpa", "sapa", "magyo", "neutral"].includes(r.faction)) return null;
  const res = (typeof r.residence === "object" && r.residence) || {};
  if (!["buy", "rent", "wild"].includes(res.kind)) return null;
  const hubs = opts.hubIds ? new Set(opts.hubIds) : null;
  const items = opts.itemIds ? new Set(opts.itemIds) : null;
  const num = (v: unknown, d = 0) =>
    typeof v === "number" && Number.isFinite(v) ? v : d;
  const s = createPlayerSect({
    name: nameV.name, faction: r.faction,
    residence: {
      kind: res.kind,
      hubId: typeof res.hubId === "string" && (!hubs || hubs.has(res.hubId))
        ? res.hubId : null,
      buildingSign: typeof res.buildingSign === "string" ? res.buildingSign : null,
      facility: typeof res.facility === "string" ? res.facility : null,
      x: num(res.x), z: num(res.z),
      worldX: typeof res.worldX === "number" && Number.isFinite(res.worldX) ? res.worldX : null,
      worldZ: typeof res.worldZ === "number" && Number.isFinite(res.worldZ) ? res.worldZ : null,
    },
    gameMin: num(r.foundedAtGameMin), standing: 0, credit: 20,
  });
  s.treasury = Math.max(0, num(r.treasury));
  s.reputation = clamp(num(r.reputation), -100, 100);
  s.contribution = Math.max(0, num(r.contribution));
  s.arrears = Math.max(0, Math.floor(num(r.arrears)));
  s.lastUpkeepGameMin = num(r.lastUpkeepGameMin, s.foundedAtGameMin);
  const maxLv = RESIDENCE_DEFS[s.residence.kind].facilityMax;
  if (typeof r.facilities === "object" && r.facilities)
    for (const k of ["kitchen", "clinic", "training"] as FacilityKind[])
      s.facilities[k] = clamp(Math.floor(num(r.facilities[k], s.facilities[k])), 0, maxLv);
  if (typeof r.storage === "object" && r.storage)
    for (const [id, n] of Object.entries(r.storage)) {
      if (items && !items.has(id)) continue;
      const c = Math.floor(num(n));
      if (c > 0 && storageUsed(s) + c <= storageCap(s)) s.storage[id] = c;
    }
  if (Array.isArray(r.disciples))
    for (const d of r.disciples) {
      if (!d || typeof d.id !== "string" || typeof d.name !== "string") continue;
      if (s.disciples.some((x) => x.id === d.id)) continue;
      if (s.disciples.length >= discipleCap(s)) break;
      s.disciples.push({
        id: d.id, name: d.name,
        role: typeof d.role === "string" ? d.role : "commoner",
        job: typeof d.job === "string" ? d.job : null,
        hubId: typeof d.hubId === "string" ? d.hubId : null,
        loyalty: clamp(num(d.loyalty, 50), 1, 100),
        skill: clamp(num(d.skill, 20), 0, 100),
        contribution: Math.max(0, num(d.contribution)),
        joinedAtGameMin: num(d.joinedAtGameMin),
      });
    }
  if (typeof r.facilityUseDay === "object" && r.facilityUseDay)
    for (const k of ["meal", "treatment", "training"] as const)
      s.facilityUseDay[k] = Math.floor(num(r.facilityUseDay[k], -1));
  return s;
}
