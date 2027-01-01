// player-sect.js — 자기 문파 창설 + 거처/재산
// 규칙(창설 자격·유지비 정산·제자 모집·시설·보관함)은 코어
// src/core/player-sect.ts 미러다. 설계: docs/sects-and-affiliation.md,
// docs/spec-review.md 우선순위 12번.
// 거점 데이터(geography/hub-layouts)는 건드리지 않는다. 거처는 기존 거점
// 건물(간판·시설·좌표 참조) 매입/임대 또는 야외 거처(월드 좌표)로 기록하고,
// 상호작용은 그 건물/좌표 근처에서 메뉴로 연다.
import { S, effMaxHp } from "./state.js";
import { toast } from "./ui.js";
import { WORLD_LOCATIONS, hubLayoutOf, hubWorldPos, sectDefs } from "./data.js";
import { affiliation } from "./sects.js";
import { addItem, inventoryEntries, itemDefById, removeItem } from "./economy.js";
import { applyMartialGain, martialArtById, martialState } from "./martial.js";
import { playSfx } from "./audio.js";

// ---------- 코어 미러 (src/core/player-sect.ts와 같은 규칙) ----------
export const FOUNDING_FEE = 50;
export const RESIDENCE_DEFS = {
  buy:  { label: "건물 매입", upfront: 300, dailyUpkeep: 6,
    discipleCap: 12, storageCap: 200, facilityMax: 3 },
  rent: { label: "건물 임대", upfront: 60, dailyUpkeep: 9,
    discipleCap: 6, storageCap: 80, facilityMax: 2 },
  wild: { label: "야외 거처", upfront: 30, dailyUpkeep: 2,
    discipleCap: 3, storageCap: 40, facilityMax: 1 },
};
export const FACILITY_DEFS = {
  kitchen:  { name: "반당", upgradeCosts: [80, 160, 320] },
  clinic:   { name: "약방", upgradeCosts: [100, 200, 400] },
  training: { name: "연무장", upgradeCosts: [80, 160, 320] },
};
export const FACTION_LABEL = {
  jeongpa: "정파", sapa: "사파", magyo: "마교 산하", neutral: "중립",
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function validateSectName(name, existingNames = []) {
  const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (clean.length < 2 || clean.length > 12)
    return { ok: false, reason: "문파 이름은 2~12자여야 한다", name: clean };
  if (/[<>{}[\]\\/]/.test(clean))
    return { ok: false, reason: "문파 이름에 쓸 수 없는 글자가 있다", name: clean };
  if (existingNames.some((n) => n === clean))
    return { ok: false, reason: `이미 강호에 ${clean}이(가) 있다. 다른 이름을 지어야 한다`, name: clean };
  return { ok: true, reason: "", name: clean };
}
export const foundingCost = (kind) => FOUNDING_FEE + RESIDENCE_DEFS[kind].upfront;

export function foundingEligibility(ctx) {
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

export function createPlayerSect(opts) {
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
      : { kitchen: 0, clinic: 0, training: 1 },
    arrears: 0, lastUpkeepGameMin: opts.gameMin,
    facilityUseDay: { meal: -1, treatment: -1, training: -1 },
  };
}
export const playerFactionFor = (f) => f === "neutral" ? "nangin" : f;

export const SECT_GRADES = ["무명 문파", "신흥 문파", "유명 문파", "명문"];
export function sectGradeIndex(s) {
  const score = s.reputation + s.disciples.length * 8 + s.contribution / 10;
  return score >= 120 ? 3 : score >= 60 ? 2 : score >= 20 ? 1 : 0;
}
export const sectGrade = (s) => SECT_GRADES[sectGradeIndex(s)];
export const discipleCap = (s) =>
  RESIDENCE_DEFS[s.residence.kind].discipleCap + sectGradeIndex(s) * 2;
export const storageCap = (s) => RESIDENCE_DEFS[s.residence.kind].storageCap;
export const storageUsed = (s) =>
  Object.values(s.storage).reduce((a, n) => a + n, 0);
export const dailyUpkeep = (s) =>
  RESIDENCE_DEFS[s.residence.kind].dailyUpkeep + s.disciples.length * 2 +
  (s.facilities.kitchen + s.facilities.clinic + s.facilities.training);
export function dailyIncome(s) {
  const mul = { jeongpa: 0.8, sapa: 1.5, magyo: 1.2, neutral: 1.1 }[s.faction];
  const base = s.disciples.reduce((a, d) => a + 2 + Math.floor(d.skill / 25), 0);
  return Math.floor(base * mul);
}

export function settleUpkeep(s0, gameMin) {
  const days = Math.floor((gameMin - s0.lastUpkeepGameMin) / 1440);
  const out = { state: s0, days: 0, income: 0, due: 0, paid: 0,
    shortfallDays: 0, leftDisciples: [], evicted: false };
  if (days <= 0) return out;
  const s = JSON.parse(JSON.stringify(s0));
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
  s.lastUpkeepGameMin += days * 1440;
  out.days = days; out.state = s;
  return out;
}

const RECRUITABLE_JOBS = new Set(["resident", "traveler", "beggar", "martial"]);
export function recruitEligibility(s, npc, ctx) {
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
  const affinity = s.faction === "jeongpa" ? ctx.standing / 4
    : s.faction === "sapa" ? (ctx.credit - 20) / 4
    : s.faction === "magyo" ? -ctx.standing / 4 : 0;
  const loyalty = clamp(Math.round(35 + (npc.disposition ?? 20) / 2 +
    s.reputation / 4 + affinity), 5, 95);
  const skill = npc.role === "martial" ? 35 : npc.role === "beggar" ? 15 : 20;
  const signingCost = 10 + Math.floor(skill / 5);
  if (loyalty < 30)
    return { ok: false, reason: `아직 ${s.name}에 몸담을 마음이 없어 보인다 (문파 평판·호감을 올려 보자)`,
      loyalty, skill, signingCost };
  return { ok: true, reason: "", loyalty, skill, signingCost };
}
export function recruitDisciple(s, npc, opts) {
  return { ...s, disciples: [...s.disciples, {
    id: npc.id, name: npc.name, role: npc.role || "commoner",
    job: npc.job || null, hubId: opts.hubId, loyalty: opts.loyalty,
    skill: opts.skill, contribution: 0, joinedAtGameMin: opts.gameMin,
  }] };
}

export function playerSectQuestGain(s, quest) {
  const base = quest.scope === "long" ? 30 : quest.scope === "field" ? 20 : 12;
  const atHome = !!s.residence.hubId && quest.originHubId === s.residence.hubId;
  const contribution = atHome ? base : Math.ceil(base / 2);
  const reputation = clamp(Math.round((quest.rewardStanding || 0) / 5) +
    (atHome ? 1 : 0), -3, 5);
  return { contribution, reputation };
}
export function applyQuestGain(s, gain) {
  return { ...s, contribution: s.contribution + gain.contribution,
    reputation: clamp(s.reputation + gain.reputation, -100, 100) };
}

export function facilityBenefit(s, kind, gameMin) {
  const day = Math.floor(gameMin / 1440);
  if (s.facilityUseDay[kind] >= day)
    return { available: false, reason: "오늘은 이미 이용했다 (내일 다시)", hp: 0, satietyMin: 0 };
  if (kind === "meal") {
    const lv = s.facilities.kitchen;
    if (lv < 1 && s.residence.kind !== "wild")
      return { available: false, reason: "반당이 없어 사문 밥을 차릴 수 없다 (시설 확장 필요)", hp: 0, satietyMin: 0 };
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
export function markFacilityUsed(s, kind, gameMin) {
  return { ...s, facilityUseDay: { ...s.facilityUseDay,
    [kind]: Math.floor(gameMin / 1440) } };
}
export function facilityUpgrade(s, kind) {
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

export function storageTransfer(s, itemId, count, dir) {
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
export const dissolveRefund = (s) => Math.floor(s.treasury) +
  (s.residence.kind === "buy" ? Math.floor(RESIDENCE_DEFS.buy.upfront / 2)
    : s.residence.kind === "rent" ? Math.floor(RESIDENCE_DEFS.rent.upfront / 2) : 0);

export function sanitizePlayerSect(raw, opts = {}) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const nameV = validateSectName(raw.name);
  if (!nameV.ok) return null;
  if (!["jeongpa", "sapa", "magyo", "neutral"].includes(raw.faction)) return null;
  const res = (typeof raw.residence === "object" && raw.residence) || {};
  if (!["buy", "rent", "wild"].includes(res.kind)) return null;
  const hubs = opts.hubIds ? new Set(opts.hubIds) : null;
  const items = opts.itemIds ? new Set(opts.itemIds) : null;
  const num = (v, d = 0) => typeof v === "number" && Number.isFinite(v) ? v : d;
  const s = createPlayerSect({
    name: nameV.name, faction: raw.faction,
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
    gameMin: num(raw.foundedAtGameMin), standing: 0, credit: 20,
  });
  s.treasury = Math.max(0, num(raw.treasury));
  s.reputation = clamp(num(raw.reputation), -100, 100);
  s.contribution = Math.max(0, num(raw.contribution));
  s.arrears = Math.max(0, Math.floor(num(raw.arrears)));
  s.lastUpkeepGameMin = num(raw.lastUpkeepGameMin, s.foundedAtGameMin);
  const maxLv = RESIDENCE_DEFS[s.residence.kind].facilityMax;
  if (typeof raw.facilities === "object" && raw.facilities)
    for (const k of ["kitchen", "clinic", "training"])
      s.facilities[k] = clamp(Math.floor(num(raw.facilities[k], s.facilities[k])), 0, maxLv);
  if (typeof raw.storage === "object" && raw.storage)
    for (const [id, n] of Object.entries(raw.storage)) {
      if (items && !items.has(id)) continue;
      const c = Math.floor(num(n));
      if (c > 0 && storageUsed(s) + c <= storageCap(s)) s.storage[id] = c;
    }
  if (Array.isArray(raw.disciples))
    for (const d of raw.disciples) {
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
  if (typeof raw.facilityUseDay === "object" && raw.facilityUseDay)
    for (const k of ["meal", "treatment", "training"])
      s.facilityUseDay[k] = Math.floor(num(raw.facilityUseDay[k], -1));
  return s;
}

// ---------- 게임 상태 연동 ----------
export const playerSect = () => S.playerSect || null;
const hubName = (id) => WORLD_LOCATIONS.find((l) => l.id === id)?.name || id || "야외";
export function residenceLabel(s) {
  const r = s.residence;
  if (r.kind === "wild")
    return `${hubName(r.hubId)} 외곽 야외 거처`;
  return `${hubName(r.hubId)} 「${r.buildingSign || "전각"}」 (${RESIDENCE_DEFS[r.kind].label})`;
}
export function playerSectLine() {
  const s = playerSect();
  if (!s) return "";
  return `${s.name} 문주 (${FACTION_LABEL[s.faction]} · ${sectGrade(s)} · ` +
    `제자 ${s.disciples.length}/${discipleCap(s)} · 자금 ${Math.floor(s.treasury)}냥 · ` +
    `문파 평판 ${Math.round(s.reputation)} · 유지비 ${dailyUpkeep(s)}냥/일)`;
}
/** 지금 거처에 있는가 (건물 근처/야외 거처 좌표 근처). */
export function atResidence() {
  const s = playerSect();
  if (!s) return false;
  const r = s.residence, p = S.player.pos;
  if (r.kind === "wild") {
    if (!S.wilderness || r.worldX === null) return false;
    return Math.hypot(S.wilderness.worldX - r.worldX,
      S.wilderness.worldZ - r.worldZ) < 30;
  }
  if (S.wilderness || S.locationId !== r.hubId) return false;
  const b = (S.openBuildings || []).find((x) => x.sign === r.buildingSign);
  if (b) return p.x >= b.minX - 4 && p.x <= b.maxX + 4 &&
    p.z >= b.minZ - 4 && p.z <= b.maxZ + 4;
  return Math.hypot(p.x - r.x, p.z - r.z) < 8; // 레이아웃이 바뀌어도 좌표로 판정
}

/** 창설 실행. 성공하면 true. */
export function foundPlayerSect(name, faction, residence) {
  const p = S.player;
  const elig = foundingEligibility({
    hasSect: !!affiliation().sectId, hasPlayerSect: !!playerSect(),
    gold: p.gold, standing: p.standing, credit: p.credit,
    name, existingNames: sectDefs().map((x) => x.name),
    faction, residenceKind: residence.kind,
  });
  if (!elig.ok) { toast(`🏯 ${elig.reason}`, 4600); return false; }
  p.gold -= elig.cost;
  S.playerSect = createPlayerSect({
    name: validateSectName(name).name, faction, residence,
    gameMin: S.gameMin, standing: p.standing, credit: p.credit,
  });
  S.faction = playerFactionFor(faction);
  playSfx("sectBell");
  toast(`🏯 개파! ${S.playerSect.name} (${FACTION_LABEL[faction]}) — 거처는 ` +
    `${residenceLabel(S.playerSect)}. 유지비 ${dailyUpkeep(S.playerSect)}냥/일은 ` +
    `문파 자금에서 나가니, 거처에서 자금을 넣어 두고 제자를 모아라`, 6400);
  return true;
}

/** 해산: 보관품·자금을 돌려받고 낭인으로 돌아간다. */
export function dissolvePlayerSect() {
  const s = playerSect();
  if (!s) return false;
  for (const [id, n] of Object.entries(s.storage))
    S.inventory = addItem(S.inventory || {}, id, n);
  const refund = dissolveRefund(s);
  S.player.gold += refund;
  S.playerSect = null;
  S.faction = "nangin";
  toast(`🏯 ${s.name}을(를) 해산했다. 제자들은 흩어지고 보관품과 ${refund}냥을 ` +
    `돌려받았다. 이제 낭인이다`, 5600);
  return true;
}

/** 제자 모집 실행 (NPC 메뉴에서 호출). */
export function recruitNpc(npc) {
  const s = playerSect();
  if (!s || !npc) return false;
  const p = S.player;
  const elig = recruitEligibility(s, npc, { standing: p.standing, credit: p.credit });
  if (!elig.ok) { toast(`${npc.name}: “${elig.reason}.”`, 4200); return false; }
  // 입문 축하금은 문파 자금에서 먼저, 모자라면 문주 주머니에서
  if (s.treasury >= elig.signingCost) s.treasury -= elig.signingCost;
  else if (p.gold >= elig.signingCost) p.gold -= elig.signingCost;
  else {
    toast(`🏯 입문 축하금 ${elig.signingCost}냥이 없다 (문파 자금·금화 부족)`, 4200);
    return false;
  }
  S.playerSect = recruitDisciple(s, npc, {
    hubId: S.wilderness ? null : S.locationId, gameMin: S.gameMin,
    loyalty: elig.loyalty, skill: elig.skill,
  });
  npc.disposition = Math.min(100, (npc.disposition ?? 20) + 20);
  npc.playerSectDisciple = true;
  playSfx("sectBell");
  toast(`🏯 ${npc.name}이(가) ${s.name}의 제자가 됐다 ` +
    `(충성 ${elig.loyalty} · 실력 ${elig.skill} · 축하금 ${elig.signingCost}냥)`, 5200);
  return true;
}

/** 의뢰 완료 시 문파 공헌·평판 (quests.js applyReward에서 호출). */
export function playerSectQuestText(def) {
  const s = playerSect();
  if (!s) return "";
  const gain = playerSectQuestGain(s, {
    scope: def.scope, originHubId: def.originHubId,
    rewardStanding: def.reward?.standing || 0,
  });
  S.playerSect = applyQuestGain(s, gain);
  return `${s.name} 공헌 +${gain.contribution}` +
    (gain.reputation ? ` · 문파 평판 ${gain.reputation > 0 ? "+" : ""}${gain.reputation}` : "");
}

/** 일일 정산 (sim 틱에서 호출). 연체·이탈·퇴거만 알린다. */
export function updatePlayerSect() {
  const s = playerSect();
  if (!s) return;
  const res = settleUpkeep(s, S.gameMin);
  if (!res.days) return;
  S.playerSect = res.state;
  if (res.evicted)
    toast(`🏯 임대료를 못 내 거처에서 쫓겨났다. ${s.name}은(는) ` +
      `${hubName(res.state.residence.hubId)} 외곽 야외 거처로 물러났다 (문파 평판 -10)`, 6400);
  else if (res.leftDisciples.length)
    toast(`🏯 유지비를 못 내 제자 ${res.leftDisciples.join(", ")}이(가) ` +
      `${s.name}을(를) 떠났다. 문파 자금에 돈을 넣어 두자`, 6000);
  else if (res.shortfallDays)
    toast(`🏯 ${s.name} 유지비가 모자라 연체됐다 (연체 ${res.state.arrears}일 · ` +
      `문파 평판 ${Math.round(res.state.reputation)}). 거처에서 자금을 보태자`, 5600);
}

// ---------- 메뉴 ----------
const SUGGESTED_NAMES = ["청운문", "백호파", "무영회", "천검문"];
const FOUNDING_NPC_JOBS = new Set(["innkeeper", "officer", "clerk"]); // 개파 신고 창구 (npc-menus sect_founding)

/** 거처 후보 건물: 지금 거점의 민가·창고·무관 중 가까운 순. */
function residenceCandidates() {
  const p = S.player.pos;
  return (S.openBuildings || [])
    .filter((b) => ["house", "warehouse", "martial"].includes(b.facility))
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) -
      Math.hypot(b.x - p.x, b.z - p.z))
    .slice(0, 5);
}
function wildResidenceHere() {
  const hubId = S.locationId;
  const c = hubWorldPos(hubId) || { x: 0, z: 0 };
  // 거점 남쪽 외곽 야외: 도착 영역(경계+12m)보다 40m 더 밖이라 거처에서
  // 시작해도 곧장 거점 도착으로 빨려 들어가지 않는다.
  const off = (hubLayoutOf(hubId)?.bounds.maxZ ?? 48) + 52;
  return { kind: "wild", hubId, buildingSign: null, facility: null,
    x: 0, z: 0, worldX: c.x, worldZ: c.z + off };
}
function foundingConfirm(name, faction, residence, showMenu) {
  const cost = foundingCost(residence.kind);
  const def = RESIDENCE_DEFS[residence.kind];
  showMenu(`${name} (${FACTION_LABEL[faction]}) — ` +
    `${residence.kind === "wild" ? `${hubName(residence.hubId)} 외곽 야외 거처`
      : `${hubName(residence.hubId)} 「${residence.buildingSign}」 ${def.label}`}. ` +
    `개파 비용 ${cost}냥, 유지비 ${def.dailyUpkeep}냥/일(제자·시설 추가), ` +
    `제자 정원 ${def.discipleCap}명. 세우겠는가?`,
    [{ label: `🏯 ${name} 개파한다 (${cost}냥)`,
      fn: () => foundPlayerSect(name, faction, residence) }]);
}
function foundingResidenceMenu(name, faction, showMenu) {
  const opts = [];
  for (const b of residenceCandidates()) {
    for (const kind of ["buy", "rent"]) {
      opts.push({
        label: `🏠 「${b.sign}」 ${RESIDENCE_DEFS[kind].label} ` +
          `(${foundingCost(kind)}냥 · 유지비 ${RESIDENCE_DEFS[kind].dailyUpkeep}냥/일)`,
        fn: () => foundingConfirm(name, faction, {
          kind, hubId: S.locationId, buildingSign: b.sign,
          facility: b.facility, x: b.x, z: b.z, worldX: null, worldZ: null,
        }, showMenu),
      });
    }
  }
  opts.push({
    label: `⛺ ${hubName(S.locationId)} 외곽 야외 거처 ` +
      `(${foundingCost("wild")}냥 · 유지비 ${RESIDENCE_DEFS.wild.dailyUpkeep}냥/일)`,
    fn: () => foundingConfirm(name, faction, wildResidenceHere(), showMenu),
  });
  showMenu(`${name}의 거처를 정하시오 (건물은 지금 거점의 빈 전각·민가)`, opts);
}
function foundingFactionMenu(name, showMenu) {
  const opts = ["jeongpa", "sapa", "magyo", "neutral"].map((f) => ({
    label: { jeongpa: "⚪ 정파 (무림맹 질서, 평판이 문파를 키운다)",
      sapa: "⚫ 사파 (암시장 네트워크, 제자 수입이 크다)",
      magyo: "🔴 마교 산하 (위세로 크지만 협객의 이름과 양립 불가)",
      neutral: "🟡 중립 (어디에도 안 붙지만 보호도 없다)" }[f],
    fn: () => foundingResidenceMenu(name, f, showMenu),
  }));
  showMenu(`${name}은(는) 어디에 속하겠는가?`, opts);
}
/**
 * 창설 메뉴 옵션 (actions.js가 NPC 메뉴에 붙인다).
 * 객잔 주인·관아 서리·정보상·역참지기에게 개파 신고를 한다.
 */
export function playerSectFoundingOptions(npc, showMenu) {
  if (playerSect() || affiliation().sectId || S.wilderness) return [];
  if (!npc || !(FOUNDING_NPC_JOBS.has(npc.job) || npc.id === "innkeeper")) return [];
  return [{
    label: "🏯 내 문파를 세운다 (개파 신고)",
    fn: () => {
      const opts = SUGGESTED_NAMES.map((n) => ({
        label: `🏯 ${n}`, fn: () => foundingFactionMenu(n, showMenu),
      }));
      opts.push({
        label: "✍ 직접 이름 짓기",
        fn: () => {
          const typed = typeof globalThis.prompt === "function"
            ? globalThis.prompt("문파 이름을 지어 주시오 (2~12자)", "") : null;
          if (!typed) { toast("🏯 이름이 정해지지 않아 개파를 미뤘다"); return; }
          const v = validateSectName(typed, sectDefs().map((x) => x.name));
          if (!v.ok) { toast(`🏯 ${v.reason}`, 4200); return; }
          foundingFactionMenu(v.name, showMenu);
        },
      });
      showMenu("문파 이름을 정하시오", opts);
    },
  }];
}
/** 제자 모집 옵션 (actions.js가 NPC 메뉴에 붙인다). */
export function playerSectRecruitOptions(npc) {
  const s = playerSect();
  if (!s || !npc || npc.roadEventId) return [];
  if (s.disciples.some((d) => d.id === npc.id))
    return [{ label: `🏯 ${s.name} 제자 ${npc.name}`,
      fn: () => toast(`${npc.name}: “문주님, 오늘도 수련에 힘쓰겠습니다.”`, 3600) }];
  const elig = recruitEligibility(s, npc,
    { standing: S.player.standing, credit: S.player.credit });
  // 생업·소속이 있는 자에게는 메뉴 자체를 띄우지 않는다
  if (!elig.ok && !elig.signingCost) return [];
  return [{
    label: elig.ok
      ? `🏯 ${s.name} 제자로 받는다 (축하금 ${elig.signingCost}냥 · 충성 ${elig.loyalty})`
      : `🏯 ${s.name} 입문 권유`,
    fn: () => recruitNpc(npc),
  }];
}

function useFacility(kind) {
  const s = playerSect(), p = S.player;
  if (!s) return;
  const ben = facilityBenefit(s, kind, S.gameMin);
  if (!ben.available) { toast(`🏯 ${ben.reason}`, 4200); return; }
  if (kind === "training") {
    const focus = martialState().focus;
    const art = focus && martialArtById(focus);
    if (!art) { toast("🏯 수련 지정한 무공이 없다 (상세 패널에서 지정)", 4200); return; }
    if (S.dummyTraining?.active) { toast(`🥋 ${S.dummyTraining.label || "수련"} 진행 중 — 먼저 마쳐라`, 3200); return; }
    const xp = 12 + s.facilities.training * 8 + s.disciples.length * 2;
    S.dummyTraining = { active: true, kind: "action", label: "연무장 수련", hubId: S.locationId,
      hits: 0, needed: 6, artId: focus, points: [{ x: p.pos.x, z: p.pos.z }],
      onComplete: () => {
        const cur = playerSect();
        if (cur) S.playerSect = markFacilityUsed(cur, kind, S.gameMin);
        applyMartialGain(focus, xp, "meditation", "player_sect");
        toast(`🏯 연무장에서 제자들과 ${art.name}을(를) 수련했다 (숙련 +${xp})`, 4600);
      } };
    toast("🏯 연무장 수련 시작! 공격으로 6번 직접 휘둘러라 — 다 해야 숙련이 오른다", 4200);
    return;
  }
  S.playerSect = markFacilityUsed(s, kind, S.gameMin);
  p.hp = Math.min(effMaxHp(), p.hp + ben.hp);
  if (kind === "meal") {
    p.satietyUntil = Math.max(p.satietyUntil, S.gameMin + ben.satietyMin);
    toast(`🏯 사문 밥을 먹었다. 체력 +${ben.hp}, 포만감`, 3800);
  } else {
    p.injuryT = 0;
    toast(`🏯 사문 약방에서 치료받았다. 체력 +${ben.hp}, 내상 해소`, 3800);
  }
}
function storageMenu(dir, showMenu) {
  const s = playerSect();
  const entries = dir === "deposit"
    ? inventoryEntries().map((e) => ({ def: e.def, count: e.count }))
    : Object.entries(s.storage).map(([id, count]) =>
        ({ def: itemDefById(id), count })).filter((e) => e.def);
  if (!entries.length) {
    toast(dir === "deposit" ? "🎒 맡길 소지품이 없다" : "📦 보관함이 비어 있다");
    return;
  }
  showMenu(dir === "deposit"
    ? `보관함에 맡기기 (${storageUsed(s)}/${storageCap(s)})`
    : `보관함에서 꺼내기 (${storageUsed(s)}/${storageCap(s)})`,
    entries.map(({ def, count }) => ({
      label: `${def.icon} ${def.name} ×${count} — ${dir === "deposit" ? "맡기기" : "꺼내기"}`,
      fn: () => {
        const cur = playerSect();
        const res = storageTransfer(cur, def.id, count, dir);
        if (!res.ok) { toast(`📦 ${res.reason}`, 3800); return; }
        if (dir === "deposit") {
          const removed = removeItem(S.inventory || {}, def.id, count);
          if (!removed) { toast("🎒 소지품이 모자란다"); return; }
          S.inventory = removed;
        } else S.inventory = addItem(S.inventory || {}, def.id, count);
        S.playerSect = res.state;
        toast(`📦 ${def.icon} ${def.name} ${count}개를 ` +
          `${dir === "deposit" ? "보관함에 맡겼다" : "꺼냈다"}`, 3400);
      },
    })));
}
function treasuryMenu(showMenu) {
  const s = playerSect(), p = S.player;
  const opts = [];
  for (const amt of [10, 50, 200])
    opts.push({ label: `💰 자금에 ${amt}냥 넣기 (금화 ${p.gold}냥)`, fn: () => {
      const cur = playerSect();
      if (p.gold < amt) { toast("💰 금화가 부족하다"); return; }
      p.gold -= amt; cur.treasury += amt;
      toast(`💰 문파 자금 ${Math.floor(cur.treasury)}냥`, 3200);
    } });
  for (const amt of [10, 50, 200])
    opts.push({ label: `💰 자금에서 ${amt}냥 꺼내기 (자금 ${Math.floor(s.treasury)}냥)`, fn: () => {
      const cur = playerSect();
      if (cur.treasury < amt) { toast("💰 문파 자금이 부족하다"); return; }
      cur.treasury -= amt; p.gold += amt;
      toast(`💰 금화 ${p.gold}냥 · 문파 자금 ${Math.floor(cur.treasury)}냥`, 3200);
    } });
  showMenu(`${s.name} 자금 ${Math.floor(s.treasury)}냥 · 유지비 ${dailyUpkeep(s)}냥/일 · ` +
    `제자 수입 ${dailyIncome(s)}냥/일`, opts);
}
function facilityMenu(showMenu) {
  const s = playerSect();
  showMenu(`${s.name} 시설 (자금 ${Math.floor(s.treasury)}냥 · ` +
    `이 거처 최대 ${RESIDENCE_DEFS[s.residence.kind].facilityMax}단계)`,
    ["kitchen", "clinic", "training"].map((k) => {
      const lv = s.facilities[k];
      const cost = FACILITY_DEFS[k].upgradeCosts[lv];
      return {
        label: `🔨 ${FACILITY_DEFS[k].name} ${lv}단계` +
          (cost ? ` → ${lv + 1}단계 (${cost}냥)` : " (최대)"),
        fn: () => {
          const res = facilityUpgrade(playerSect(), k);
          if (!res.ok) { toast(`🏯 ${res.reason}`, 4200); return; }
          S.playerSect = res.state;
          playSfx("sectBell");
          toast(`🏯 ${FACILITY_DEFS[k].name}을(를) ${lv + 1}단계로 키웠다 (-${res.cost}냥)`, 4600);
        },
      };
    }));
}
function discipleMenu(showMenu) {
  const s = playerSect();
  if (!s.disciples.length) {
    toast(`🏯 아직 제자가 없다. 주민·여행객·무인에게 입문을 권해 보자 ` +
      `(문파 평판 ${Math.round(s.reputation)})`, 4600);
    return;
  }
  showMenu(`${s.name} 제자 ${s.disciples.length}/${discipleCap(s)}명`,
    s.disciples.map((d) => ({
      label: `👤 ${d.name} (충성 ${Math.round(d.loyalty)} · 실력 ${Math.round(d.skill)} · 공헌 ${Math.floor(d.contribution)})`,
      fn: () => showMenu(`${d.name} — 어떻게 하겠는가?`, [
        { label: "💰 격려금 10냥 (충성 +10)", fn: () => {
          const cur = playerSect();
          const disc = cur.disciples.find((x) => x.id === d.id);
          if (!disc) return;
          if (cur.treasury >= 10) cur.treasury -= 10;
          else if (S.player.gold >= 10) S.player.gold -= 10;
          else { toast("💰 격려금 10냥이 없다"); return; }
          disc.loyalty = Math.min(100, disc.loyalty + 10);
          toast(`🏯 ${d.name}의 충성이 올랐다 (${Math.round(disc.loyalty)})`, 3400);
        } },
        { label: "🚪 파문한다 (문파 평판 -3)", fn: () => {
          const cur = playerSect();
          cur.disciples = cur.disciples.filter((x) => x.id !== d.id);
          cur.reputation = clamp(cur.reputation - 3, -100, 100);
          toast(`🏯 ${d.name}을(를) 파문했다`, 3800);
        } },
      ]),
    })));
}
/** 거처 상호작용 (actions.js tryInteract 폴백에서 호출). 열면 true. */
export function tryPlayerSectInteract(showMenu) {
  const s = playerSect();
  if (!s || !atResidence()) return false;
  const meal = facilityBenefit(s, "meal", S.gameMin);
  const treat = facilityBenefit(s, "treatment", S.gameMin);
  const train = facilityBenefit(s, "training", S.gameMin);
  showMenu(`🏯 ${s.name} — ${residenceLabel(s)} · ${sectGrade(s)} · ` +
    `자금 ${Math.floor(s.treasury)}냥 · 평판 ${Math.round(s.reputation)} · ` +
    `제자 ${s.disciples.length}/${discipleCap(s)}`, [
    { label: meal.available ? `🍚 사문 식사 (체력 +${meal.hp} · 포만감)` : "🍚 사문 식사",
      fn: () => useFacility("meal") },
    { label: treat.available ? `🌿 사문 치료 (체력 +${treat.hp} · 내상 해소)` : "🌿 사문 치료",
      fn: () => useFacility("treatment") },
    { label: train.available ? "⚔ 연무장 실제 수련 시작 (공격 6타 · 지정 무공 숙련)" : "⚔ 연무장 수련",
      fn: () => useFacility("training") },
    { label: `📦 보관함 맡기기 (${storageUsed(s)}/${storageCap(s)})`,
      fn: () => storageMenu("deposit", showMenu) },
    { label: "📦 보관함 꺼내기", fn: () => storageMenu("withdraw", showMenu) },
    { label: `💰 문파 자금 (유지비 ${dailyUpkeep(s)}냥/일 · 수입 ${dailyIncome(s)}냥/일)`,
      fn: () => treasuryMenu(showMenu) },
    { label: "🔨 시설 확장 (반당·약방·연무장)", fn: () => facilityMenu(showMenu) },
    { label: `👥 제자 명부 (${s.disciples.length}명)`, fn: () => discipleMenu(showMenu) },
    { label: "🏯 문파 해산 (보관품·자금 회수)",
      fn: () => showMenu(`${s.name}을(를) 해산하면 제자는 흩어지고 낭인이 된다. 정말 해산하겠는가?`,
        [{ label: "해산한다", fn: () => dissolvePlayerSect() }]) },
  ]);
  return true;
}
