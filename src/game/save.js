// save.js — 세이브/이어하기 (자동 저장 + 수동 저장)
// 설계: docs/spec-review.md 1차 검토 상위 개선안 "지속성".
// 세계가 행동을 기억한다는 철학은 세션을 넘어야 성립한다. 새로고침하면
// 평판·은원·조사·의뢰가 전부 초기화되던 것을 localStorage 자동 저장으로 막는다.
// 검증 규칙은 코어 src/core/save.ts 미러 (하네스 패리티 검사).
import { S } from "./state.js";
import { itemDefs, sanitizeInventory, sanitizeShopState } from "./economy.js";
import { martialArtDefs, npcPersistRecord, refreshMartialStats, sanitizeMartial } from "./martial.js";
import { emptyAffiliation, originDefs, sanitizeAffiliation, sectDefs } from "./sects.js";
import { sanitizeRoadsideErrand, sanitizeRoadsideInns } from "./roadside-inn.js";
import { getAudioSettings, setAudioSettings } from "./audio.js";
import { getDisplaySettings, setDisplaySettings } from "./display.js";
import { sanitizeSectVisits } from "./sect-access.js";
import { ensureWeather, sanitizeWeather } from "./weather.js";
import { WORLD_LOCATIONS, WORLD_SCALE, HUB_SCALE } from "./data.js";
import { emptyMagyoState, sanitizeMagyoState } from "./magyo.js";
import { bountyState, sanitizeBounty } from "./crime.js";
import { sanitizeRiverHideouts, sanitizeVoyage } from "./river.js";
import { ensureHorse, sanitizeOwnedHorse } from "./horse.js";
import { sanitizeStoryState, storyState } from "./story.js";
import { sanitizeLootDrops } from "./loot.js";
import { emptyFactionTrends, sanitizeFactionTrends, sanitizeWorldNews } from "./road-events.js";
import { sanitizePlayerSect } from "./player-sect.js";
import { frontline, sanitizeFrontline } from "./frontline.js";
import { sanitizeInnRoom } from "./meditation.js";
import { hunting, sanitizeHunting } from "./wildlife.js";
import { infoNetworkState, sanitizeInfoNetwork } from "./info-network.js";
import { sanitizeArenaState } from "./arena-rules.js";
import { sanitizeCourtyardState } from "./courtyard-rules.js";
import { sanitizeLevies } from "./levy.js";
import { RECOVER_GRACE_SEC, sanitizeDownRecovery } from "./down-recovery.js";
import { npcLifeState, sanitizeNpcLife } from "./npc-life.js";
import { sanitizeOrgVaults } from "./org-vault.js";
import { purificationState, pursuitState, sanitizePurification, sanitizeTabooPursuit } from "./taboo-aftermath.js";
import { sanitizeActiveWeapon, sanitizeWeaponSlots } from "./weapon-slots.js";
import { sanitizeVistaBook, serializeVistaBook } from "./vista-core.js";
import { sanitizeVitality } from "./vitality-rules.js";

export const SAVE_KEY = "ganghohaeng-save-v1";
export const SAVE_BACKUP_KEY = "ganghohaeng-save-v1-backup"; // 직전 정상 세이브
export const SAVE_SCHEMA_VERSION = 1;
const FACTIONS = ["jeongpa", "sapa", "magyo", "nangin"];
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** 코어 validateGameSave 미러. */
export function validateGameSave(data) {
  const errors = [];
  if (!isObj(data)) return { ok: false, errors: ["세이브가 객체가 아니다"] };
  if (data.schemaVersion !== SAVE_SCHEMA_VERSION)
    errors.push(`지원하지 않는 schemaVersion: ${String(data.schemaVersion)}`);
  if (!FACTIONS.includes(data.faction)) errors.push(`알 수 없는 소속: ${String(data.faction)}`);
  if (data.worldScale !== undefined && (!isNum(data.worldScale) || data.worldScale <= 0))
    errors.push("worldScale가 올바르지 않다");
  if (data.hubScale !== undefined && (!isNum(data.hubScale) || data.hubScale <= 0))
    errors.push("hubScale가 올바르지 않다");
  if (typeof data.locationId !== "string" || !data.locationId) errors.push("locationId 없음");
  for (const k of ["savedAtGameMin", "gameMin", "timeScale", "debt", "questSeed",
    "roadEventSeq", "eventSeq"])
    if (!isNum(data[k])) errors.push(`${k}가 숫자가 아니다`);
  const p = data.player;
  if (!isObj(p)) errors.push("player 없음");
  else {
    if (!isObj(p.pos) || !isNum(p.pos.x) || !isNum(p.pos.y) || !isNum(p.pos.z))
      errors.push("player.pos 좌표가 숫자가 아니다");
    for (const k of ["yaw", "hp", "maxHp", "energy", "gold", "standing", "credit",
      "heat", "accusationCount", "injuryT", "satietyUntil", "drunkUntil"])
      if (!isNum(p[k])) errors.push(`player.${k}가 숫자가 아니다`);
    if (typeof p.disguised !== "boolean") errors.push("player.disguised가 불리언이 아니다");
    if (p.armed !== undefined && typeof p.armed !== "boolean")
      errors.push("player.armed가 불리언이 아니다");
    if (p.weaponBuffUntil !== undefined && !isNum(p.weaponBuffUntil))
      errors.push("player.weaponBuffUntil가 숫자가 아니다");
    // 로드맵 24절: 기력(energy) ↔ 내공(qi) 분리·피로도·숙면 버프 — 구버전 세이브에는 없다(선택 필드)
    for (const k of ["qi", "maxQi", "fatigue", "restBuffUntil"])
      if (p[k] !== undefined && !isNum(p[k])) errors.push(`player.${k}가 숫자가 아니다`);
  }
  if (data.wilderness !== null && data.wilderness !== undefined) {
    const w = data.wilderness;
    if (!isObj(w)) errors.push("wilderness가 객체가 아니다");
    else for (const k of ["worldX", "worldZ", "worldX0", "worldZ0",
      "travelMeters", "eventAtMeters"])
      if (!isNum(w[k])) errors.push(`wilderness.${k}가 숫자가 아니다`);
  }
  if (!isObj(data.horse) || typeof data.horse.rented !== "boolean" ||
      typeof data.horse.mounted !== "boolean")
    errors.push("horse 상태가 올바르지 않다");
  // 소유 말은 구버전 세이브에 없을 수 있다. 모양만 검증하고 적용 시 정리한다.
  else if (data.horse.owned !== undefined && data.horse.owned !== null) {
    const o = data.horse.owned;
    if (!isObj(o)) errors.push("horse.owned가 객체가 아니다");
    else {
      if (typeof o.breedId !== "string")
        errors.push("horse.owned.breedId가 문자열이 아니다");
      for (const k of ["xp", "distanceMeters", "stamina", "condition"])
        if (o[k] !== undefined && (!isNum(o[k]) || o[k] < 0))
          errors.push(`horse.owned.${k}가 올바르지 않다`);
      if (o.mode !== undefined &&
          !["follow", "wait", "stabled"].includes(o.mode))
        errors.push("horse.owned.mode가 올바르지 않다");
    }
  }
  for (const k of ["ledger", "traces", "visited", "roadEvents"])
    if (!Array.isArray(data[k])) errors.push(`${k}가 배열이 아니다`);
  for (const k of ["quests", "cityQuests", "questCooldowns", "npcPersist",
    "sectGrudges", "factionGrudges"])
    if (!isObj(data[k])) errors.push(`${k}가 객체가 아니다`);
  if (data.inventory !== undefined) {
    if (!isObj(data.inventory)) errors.push("inventory가 객체가 아니다");
    else for (const [id, n] of Object.entries(data.inventory))
      if (!isNum(n) || n < 0) errors.push(`inventory.${id} 개수가 올바르지 않다`);
  }
  if (data.shops !== undefined) {
    if (!isObj(data.shops)) errors.push("shops가 객체가 아니다");
    else for (const [key, v] of Object.entries(data.shops)) {
      if (!isObj(v)) { errors.push(`shops.${key}가 객체가 아니다`); continue; }
      if (v.stock !== undefined && !isObj(v.stock))
        errors.push(`shops.${key}.stock이 객체가 아니다`);
      else if (isObj(v.stock))
        for (const [id, n] of Object.entries(v.stock))
          if (!isNum(n) || n < 0) errors.push(`shops.${key}.stock.${id} 개수가 올바르지 않다`);
      for (const k of ["day", "haggleDay", "haggle", "haggleAttempts", "haggleCooldownUntil"])
        if (v[k] !== undefined && !isNum(v[k]))
          errors.push(`shops.${key}.${k}가 숫자가 아니다`);
    }
  }
  if (data.martial !== undefined) {
    if (!isObj(data.martial)) errors.push("martial이 객체가 아니다");
    else {
      const m = data.martial;
      if (m.learned !== undefined && !isObj(m.learned))
        errors.push("martial.learned가 객체가 아니다");
      else if (isObj(m.learned))
        for (const [id, entry] of Object.entries(m.learned)) {
          const xp = isObj(entry) ? entry.xp : undefined;
          if (!isNum(xp) || xp < 0) errors.push(`martial.learned.${id}.xp가 올바르지 않다`);
        }
      if (m.focus !== undefined && m.focus !== null && typeof m.focus !== "string")
        errors.push("martial.focus가 올바르지 않다");
      if (m.active !== undefined &&
          (!Array.isArray(m.active) || m.active.length > 3 ||
           m.active.some((id) => typeof id !== "string")))
        errors.push("martial.active가 올바르지 않다");
      if (m.libraryCd !== undefined) {
        if (!isObj(m.libraryCd)) errors.push("martial.libraryCd가 객체가 아니다");
        else for (const [key, until] of Object.entries(m.libraryCd))
          if (!key || !isNum(until) || until < 0)
            errors.push(`martial.libraryCd.${key}가 올바르지 않다`);
      }
    }
  }
  if (isObj(data.npcPersist))
    for (const [id, rec] of Object.entries(data.npcPersist)) {
      if (!isObj(rec) || rec.martial === undefined) continue;
      if (!isObj(rec.martial)) {
        errors.push(`npcPersist.${id}.martial이 객체가 아니다`);
        continue;
      }
      for (const k of ["xp", "lastGameMin", "hpBonus", "baseMaxHp"])
        if (rec.martial[k] !== undefined &&
            (!isNum(rec.martial[k]) || rec.martial[k] < 0))
          errors.push(`npcPersist.${id}.martial.${k}가 올바르지 않다`);
      if (!isNum(rec.martial.xp))
        errors.push(`npcPersist.${id}.martial.xp가 올바르지 않다`);
    }
  if (data.affiliation !== undefined) {
    if (!isObj(data.affiliation)) errors.push("affiliation이 객체가 아니다");
    else {
      const a = data.affiliation;
      for (const k of ["originId", "sectId"])
        if (a[k] !== undefined && a[k] !== null && typeof a[k] !== "string")
          errors.push(`affiliation.${k}가 올바르지 않다`);
      if (a.contribution !== undefined && (!isNum(a.contribution) || a.contribution < 0))
        errors.push("affiliation.contribution이 올바르지 않다");
      if (a.former !== undefined && !Array.isArray(a.former))
        errors.push("affiliation.former가 배열이 아니다");
    }
  }
  if (data.roadsideInns !== undefined && !isObj(data.roadsideInns))
    errors.push("roadsideInns가 객체가 아니다");
  if (data.roadsideErrand !== undefined && data.roadsideErrand !== null &&
      !isObj(data.roadsideErrand))
    errors.push("roadsideErrand가 객체가 아니다");
  if (data.audio !== undefined) {
    if (!isObj(data.audio)) errors.push("audio가 객체가 아니다");
    else {
      if (data.audio.muted !== undefined && typeof data.audio.muted !== "boolean")
        errors.push("audio.muted가 불리언이 아니다");
      if (data.audio.volume !== undefined && !isNum(data.audio.volume))
        errors.push("audio.volume이 숫자가 아니다");
    }
  }
  // 표시 설정: 구버전 세이브에는 없을 수 있다 (코어 validateGameSave 미러).
  if (data.display !== undefined) {
    if (!isObj(data.display)) errors.push("display가 객체가 아니다");
    else if (data.display.nearbyHubGuide !== undefined &&
        typeof data.display.nearbyHubGuide !== "boolean")
      errors.push("display.nearbyHubGuide가 불리언이 아니다");
    else if (data.display.rev !== undefined &&
        typeof data.display.rev !== "number")
      errors.push("display.rev가 숫자가 아니다");
  }
  if (data.sectVisits !== undefined) {
    if (!isObj(data.sectVisits)) errors.push("sectVisits가 객체가 아니다");
    else for (const [hubId, v] of Object.entries(data.sectVisits)) {
      if (!isObj(v)) { errors.push(`sectVisits.${hubId}가 객체가 아니다`); continue; }
      if (typeof v.purpose !== "string")
        errors.push(`sectVisits.${hubId}.purpose가 올바르지 않다`);
      if (!isNum(v.grantedAtGameMin) || !isNum(v.expiresAtGameMin))
        errors.push(`sectVisits.${hubId} 시각이 숫자가 아니다`);
    }
  }
  if (data.levies !== undefined) {
    if (!isObj(data.levies)) errors.push("levies가 객체가 아니다");
    else for (const [hubId, v] of Object.entries(data.levies)) {
      if (!isObj(v)) { errors.push(`levies.${hubId}가 객체가 아니다`); continue; }
      for (const k of ["paidUntilGameMin", "lastPaidDay", "quoteGold",
          "quoteUntilGameMin", "refusedAtGameMin"])
        if (v[k] !== undefined && !isNum(v[k]))
          errors.push(`levies.${hubId}.${k}가 숫자가 아니다`);
    }
  }
  if (data.orgVaults !== undefined) {
    if (!isObj(data.orgVaults)) errors.push("orgVaults가 객체가 아니다");
    else for (const [hubId, v] of Object.entries(data.orgVaults)) {
      if (!isObj(v)) { errors.push(`orgVaults.${hubId}가 객체가 아니다`); continue; }
      if (v.gold !== undefined && (!isNum(v.gold) || v.gold < 0))
        errors.push(`orgVaults.${hubId}.gold가 올바르지 않다`);
      if (v.stock !== undefined && !isObj(v.stock))
        errors.push(`orgVaults.${hubId}.stock이 객체가 아니다`);
      if (v.ledger !== undefined && !Array.isArray(v.ledger))
        errors.push(`orgVaults.${hubId}.ledger가 배열이 아니다`);
      if (v.stockLots !== undefined && !Array.isArray(v.stockLots))
        errors.push(`orgVaults.${hubId}.stockLots가 배열이 아니다`);
    }
  }
  for (const k of ["tabooPurification", "tabooPursuit"]) {
    const v = data[k];
    if (v !== undefined && v !== null && !isObj(v))
      errors.push(`${k}가 객체가 아니다`);
    else if (isObj(v)) for (const [field, value] of Object.entries(v))
      if (value !== null && typeof value !== "boolean" && !isNum(value))
        errors.push(`${k}.${field}가 올바르지 않다`);
  }
  if (data.weather !== undefined && data.weather !== null) {
    if (!isObj(data.weather)) errors.push("weather가 객체가 아니다");
    else {
      if (typeof data.weather.kind !== "string")
        errors.push("weather.kind가 문자열이 아니다");
      for (const k of ["intensity", "sinceGameMin", "untilGameMin", "seed"])
        if (!isNum(data.weather[k])) errors.push(`weather.${k}가 숫자가 아니다`);
    }
  }
  if (data.magyo !== undefined && data.magyo !== null) {
    if (!isObj(data.magyo)) errors.push("magyo가 객체가 아니다");
    else {
      if (data.magyo.playerRank !== undefined && !isNum(data.magyo.playerRank))
        errors.push("magyo.playerRank가 숫자가 아니다");
      if (data.magyo.opponentRanks !== undefined && !isObj(data.magyo.opponentRanks))
        errors.push("magyo.opponentRanks가 객체가 아니다");
      if (data.magyo.pendingChallenge !== undefined &&
          data.magyo.pendingChallenge !== null && !isObj(data.magyo.pendingChallenge))
        errors.push("magyo.pendingChallenge가 객체가 아니다");
      if (data.magyo.errand !== undefined && data.magyo.errand !== null &&
          !isObj(data.magyo.errand))
        errors.push("magyo.errand가 객체가 아니다");
      if (data.magyo.factionSupport !== undefined &&
          !isObj(data.magyo.factionSupport))
        errors.push("magyo.factionSupport가 객체가 아니다");
      if (data.magyo.isLeader !== undefined &&
          typeof data.magyo.isLeader !== "boolean")
        errors.push("magyo.isLeader가 불리언이 아니다");
    }
  }
  // 현상금 장부는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (crime sanitizeBounty).
  if (data.bounty !== undefined && data.bounty !== null) {
    if (!isObj(data.bounty)) errors.push("bounty가 객체가 아니다");
    else {
      const b = data.bounty;
      if (b.amount !== undefined && (!isNum(b.amount) || b.amount < 0))
        errors.push("bounty.amount가 올바르지 않다");
      if (b.crimes !== undefined && !isObj(b.crimes))
        errors.push("bounty.crimes가 객체가 아니다");
      for (const k of ["postedAtGameMin", "lastCrimeAtGameMin", "hunterDueGameMin"])
        if (b[k] !== undefined && b[k] !== null && !isNum(b[k]))
          errors.push(`bounty.${k}가 숫자가 아니다`);
    }
  }
  // 배 항해는 구버전 세이브에 없을 수 있다. 모양만 검증하고 적용 시 정리한다.
  if (data.boatVoyage !== undefined && data.boatVoyage !== null) {
    if (!isObj(data.boatVoyage)) errors.push("boatVoyage가 객체가 아니다");
    else {
      const bv = data.boatVoyage;
      if (typeof bv.fromPortId !== "string" || typeof bv.toPortId !== "string")
        errors.push("boatVoyage.fromPortId/toPortId가 문자열이 아니다");
      if (!Array.isArray(bv.waypoints))
        errors.push("boatVoyage.waypoints가 배열이 아니다");
      for (const k of ["worldX", "worldZ", "heading"])
        if (!isNum(bv[k])) errors.push(`boatVoyage.${k}가 숫자가 아니다`);
    }
  }
  if (data.riverHideouts !== undefined && data.riverHideouts !== null &&
      !isObj(data.riverHideouts))
    errors.push("riverHideouts가 객체가 아니다");
  // 주이야기 1막은 구버전 세이브에 없을 수 있다 (코어 validateGameSave 미러).
  if (data.story !== undefined && data.story !== null) {
    if (!isObj(data.story)) errors.push("story가 객체가 아니다");
    else {
      if (data.story.stage !== undefined && !isNum(data.story.stage))
        errors.push("story.stage가 숫자가 아니다");
      if (data.story.branch !== undefined && data.story.branch !== null &&
          typeof data.story.branch !== "string")
        errors.push("story.branch가 올바르지 않다");
      if (data.story.relations !== undefined && !isObj(data.story.relations))
        errors.push("story.relations가 객체가 아니다");
    }
  }
  // 자기 문파는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (player-sect sanitizePlayerSect).
  if (data.playerSect !== undefined && data.playerSect !== null) {
    if (!isObj(data.playerSect)) errors.push("playerSect가 객체가 아니다");
    else {
      if (typeof data.playerSect.name !== "string")
        errors.push("playerSect.name이 문자열이 아니다");
      if (!["jeongpa", "sapa", "magyo", "neutral"].includes(data.playerSect.faction))
        errors.push("playerSect.faction이 올바르지 않다");
      if (!isObj(data.playerSect.residence))
        errors.push("playerSect.residence가 객체가 아니다");
      if (data.playerSect.disciples !== undefined &&
          !Array.isArray(data.playerSect.disciples))
        errors.push("playerSect.disciples가 배열이 아니다");
      if (data.playerSect.storage !== undefined &&
          !isObj(data.playerSect.storage))
        errors.push("playerSect.storage가 객체가 아니다");
    }
  }
  if (data.lootDrops !== undefined && !Array.isArray(data.lootDrops))
    errors.push("lootDrops가 배열이 아니다");
  if (data.frontline !== undefined && data.frontline !== null) {
    if (!isObj(data.frontline)) errors.push("frontline이 객체가 아니다");
    else {
      if (data.frontline.balance !== undefined && !isNum(data.frontline.balance))
        errors.push("frontline.balance가 숫자가 아니다");
      if (data.frontline.supply !== undefined && !isNum(data.frontline.supply))
        errors.push("frontline.supply가 숫자가 아니다");
      if (data.frontline.control !== undefined && !isObj(data.frontline.control))
        errors.push("frontline.control이 객체가 아니다");
      if (data.frontline.log !== undefined && !Array.isArray(data.frontline.log))
        errors.push("frontline.log가 배열이 아니다");
    }
  }
  if (data.hunting !== undefined && data.hunting !== null) {
    if (!isObj(data.hunting)) errors.push("hunting이 객체가 아니다");
    else {
      if (data.hunting.kills !== undefined && !isObj(data.hunting.kills))
        errors.push("hunting.kills가 객체가 아니다");
      if (data.hunting.harvested !== undefined && !isNum(data.hunting.harvested))
        errors.push("hunting.harvested가 숫자가 아니다");
      if (data.hunting.depleted !== undefined && !isObj(data.hunting.depleted))
        errors.push("hunting.depleted가 객체가 아니다");
    }
  }
  if (data.downRecovery !== undefined && data.downRecovery !== null) {
    if (!isObj(data.downRecovery)) errors.push("downRecovery가 객체가 아니다");
    else if (data.downRecovery.downs !== undefined &&
        (!Array.isArray(data.downRecovery.downs) ||
         data.downRecovery.downs.some((t) => !isNum(t) || t < 0)))
      errors.push("downRecovery.downs가 올바르지 않다");
  }
  if (data.npcLife !== undefined && data.npcLife !== null) {
    if (!isObj(data.npcLife)) errors.push("npcLife가 객체가 아니다");
    else {
      if (data.npcLife.records !== undefined && !isObj(data.npcLife.records))
        errors.push("npcLife.records가 객체가 아니다");
      if (data.npcLife.wanted !== undefined && !isObj(data.npcLife.wanted))
        errors.push("npcLife.wanted가 객체가 아니다");
    }
  }
  if (data.infoNetwork !== undefined && data.infoNetwork !== null) {
    if (!isObj(data.infoNetwork)) errors.push("infoNetwork가 객체가 아니다");
    else {
      if (data.infoNetwork.lastByTopic !== undefined &&
          !isObj(data.infoNetwork.lastByTopic))
        errors.push("infoNetwork.lastByTopic이 객체가 아니다");
      else if (isObj(data.infoNetwork.lastByTopic))
        for (const [topic, v] of Object.entries(data.infoNetwork.lastByTopic))
          if (!isNum(v) || v < 0)
            errors.push(`infoNetwork.lastByTopic.${topic}가 올바르지 않다`);
      if (data.infoNetwork.heardCount !== undefined &&
          (!isNum(data.infoNetwork.heardCount) || data.infoNetwork.heardCount < 0))
        errors.push("infoNetwork.heardCount가 올바르지 않다");
    }
  }
  // 강호 명승 화첩은 구버전 세이브에 없을 수 있다(vista-core.js). 있으면 모양만 검증한다.
  if (data.vistaBook !== undefined && data.vistaBook !== null) {
    if (!isObj(data.vistaBook)) errors.push("vistaBook이 객체가 아니다");
    else for (const [id, rec] of Object.entries(data.vistaBook)) {
      if (!isObj(rec)) { errors.push(`vistaBook.${id}가 객체가 아니다`); continue; }
      for (const k of ["discoveredAtGameMin", "visits"])
        if (rec[k] !== undefined && (!isNum(rec[k]) || rec[k] < 0))
          errors.push(`vistaBook.${id}.${k}가 올바르지 않다`);
    }
  }
  return { ok: errors.length === 0, errors };
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/**
 * 깨진 세이브 복구 (2026-12-27 피드백: 저장 후 이어하기가 안 나옴).
 * 검증에서 거부되던 세이브를 통째로 버리지 않고, 깨진 필드만 기본값으로
 * 되돌려 살린다. 객체가 아니거나 미래 schemaVersion이면 복구 불가(null).
 * 코어 src/core/save.ts repairGameSave 미러.
 */
export function repairGameSave(data) {
  if (!isObj(data)) return null;
  if (isNum(data.schemaVersion) && data.schemaVersion > SAVE_SCHEMA_VERSION)
    return null; // 미래 버전은 함부로 건드리지 않는다
  const repairs = [];
  const fix = (label, fn) => { fn(); repairs.push(label); };
  const d = clone(data);
  if (d.schemaVersion !== SAVE_SCHEMA_VERSION)
    fix("schemaVersion", () => { d.schemaVersion = SAVE_SCHEMA_VERSION; });
  if (!FACTIONS.includes(d.faction))
    fix("faction", () => { d.faction = "nangin"; });
  if (d.worldScale !== undefined && (!isNum(d.worldScale) || d.worldScale <= 0))
    fix("worldScale", () => { delete d.worldScale; });
  if (d.hubScale !== undefined && (!isNum(d.hubScale) || d.hubScale <= 0))
    fix("hubScale", () => { delete d.hubScale; });
  if (typeof d.locationId !== "string" || !d.locationId)
    fix("locationId", () => { d.locationId = "inn_village"; });
  const numDefaults = { savedAtGameMin: 540, gameMin: 540, timeScale: 6,
    debt: 0, questSeed: 20261227, roadEventSeq: 0, eventSeq: 0 };
  for (const [k, def] of Object.entries(numDefaults))
    if (!isNum(d[k])) fix(k, () => { d[k] = def; });
  if (!isObj(d.player)) fix("player", () => { d.player = {}; });
  const p = d.player;
  if (!isObj(p.pos)) fix("player.pos", () => { p.pos = {}; });
  for (const k of ["x", "y", "z"])
    if (!isNum(p.pos[k])) fix(`player.pos.${k}`, () => { p.pos[k] = 0; });
  const playerDefaults = { yaw: 0, hp: 100, maxHp: 100, energy: 100, gold: 0,
    standing: 15, credit: 20, heat: 0, accusationCount: 0, injuryT: 0,
    satietyUntil: 0, drunkUntil: 0 };
  for (const [k, def] of Object.entries(playerDefaults))
    if (!isNum(p[k])) fix(`player.${k}`, () => { p[k] = def; });
  if (typeof p.disguised !== "boolean")
    fix("player.disguised", () => { p.disguised = p.disguised === true; });
  if (p.armed !== undefined && typeof p.armed !== "boolean")
    fix("player.armed", () => { p.armed = p.armed === true; });
  if (p.weaponBuffUntil !== undefined && !isNum(p.weaponBuffUntil))
    fix("player.weaponBuffUntil", () => { p.weaponBuffUntil = 0; });
  // 로드맵 24절 구버전 세이브 호환: qi/maxQi/fatigue/restBuffUntil 없으면 기본값 (qi = maxQi, fatigue 0, restBuffUntil 0)
  {
    const vit = sanitizeVitality(p);
    if (!isNum(p.maxQi) || p.maxQi <= 0) fix("player.maxQi", () => { p.maxQi = vit.maxQi; });
    if (!isNum(p.qi)) fix("player.qi", () => { p.qi = isNum(p.maxQi) && p.maxQi > 0 ? p.maxQi : vit.qi; });
    if (!isNum(p.fatigue)) fix("player.fatigue", () => { p.fatigue = 0; });
    if (!isNum(p.restBuffUntil)) fix("player.restBuffUntil", () => { p.restBuffUntil = 0; });
  }
  if (d.wilderness !== null && d.wilderness !== undefined) {
    const w = d.wilderness;
    if (!isObj(w) || ["worldX", "worldZ", "worldX0", "worldZ0",
        "travelMeters", "eventAtMeters"].some((k) => !isNum(w[k])))
      fix("wilderness", () => { d.wilderness = null; }); // 거점으로 이어진다
  }
  if (!isObj(d.horse) || typeof d.horse.rented !== "boolean" ||
      typeof d.horse.mounted !== "boolean")
    fix("horse", () => { d.horse = { rented: false, mounted: false, owned: null }; });
  else if (d.horse.owned !== undefined && d.horse.owned !== null) {
    const o = d.horse.owned;
    if (!isObj(o) || typeof o.breedId !== "string")
      fix("horse.owned", () => { d.horse.owned = null; });
    else {
      for (const k of ["xp", "distanceMeters", "stamina", "condition"])
        if (o[k] !== undefined && (!isNum(o[k]) || o[k] < 0))
          fix(`horse.owned.${k}`, () => { o[k] = 0; });
      if (o.mode !== undefined && !["follow", "wait", "stabled"].includes(o.mode))
        fix("horse.owned.mode", () => { o.mode = "follow"; });
    }
  }
  for (const k of ["ledger", "traces", "visited", "roadEvents"])
    if (!Array.isArray(d[k])) fix(k, () => { d[k] = []; });
  for (const k of ["quests", "cityQuests", "questCooldowns", "npcPersist",
      "sectGrudges", "factionGrudges"])
    if (!isObj(d[k])) fix(k, () => { d[k] = {}; });
  if (d.inventory !== undefined) {
    if (!isObj(d.inventory)) fix("inventory", () => { d.inventory = {}; });
    else for (const [id, n] of Object.entries(d.inventory))
      if (!isNum(n) || n < 0) fix(`inventory.${id}`, () => { delete d.inventory[id]; });
  }
  if (d.martial !== undefined) {
    if (!isObj(d.martial)) fix("martial", () => { delete d.martial; });
    else {
      if (d.martial.learned !== undefined && !isObj(d.martial.learned))
        fix("martial.learned", () => { d.martial.learned = {}; });
      else if (isObj(d.martial.learned))
        for (const [id, entry] of Object.entries(d.martial.learned)) {
          const xp = isObj(entry) ? entry.xp : undefined;
          if (!isNum(xp) || xp < 0)
            fix(`martial.learned.${id}`, () => { delete d.martial.learned[id]; });
        }
      if (d.martial.focus !== undefined && d.martial.focus !== null &&
          typeof d.martial.focus !== "string")
        fix("martial.focus", () => { d.martial.focus = null; });
      if (d.martial.active !== undefined &&
          (!Array.isArray(d.martial.active) || d.martial.active.length > 3 ||
           d.martial.active.some((id) => typeof id !== "string")))
        fix("martial.active", () => {
          d.martial.active = Array.isArray(d.martial.active)
            ? d.martial.active.filter((id) => typeof id === "string").slice(0, 3)
            : undefined; });
      if (d.martial.libraryCd !== undefined) {
        if (!isObj(d.martial.libraryCd))
          fix("martial.libraryCd", () => { d.martial.libraryCd = {}; });
        else for (const [key, until] of Object.entries(d.martial.libraryCd))
          if (!key || !isNum(until) || until < 0)
            fix(`martial.libraryCd.${key}`,
              () => { delete d.martial.libraryCd[key]; });
      }
    }
  }
  if (isObj(d.npcPersist))
    for (const [id, rec] of Object.entries(d.npcPersist)) {
      if (!isObj(rec) || rec.martial === undefined) continue;
      if (!isObj(rec.martial) || !isNum(rec.martial.xp) ||
          rec.martial.xp < 0) {
        fix(`npcPersist.${id}.martial`, () => { delete rec.martial; });
        continue;
      }
      for (const k of ["lastGameMin", "hpBonus", "baseMaxHp"])
        if (rec.martial[k] !== undefined &&
            (!isNum(rec.martial[k]) || rec.martial[k] < 0))
          fix(`npcPersist.${id}.martial.${k}`,
            () => { delete rec.martial[k]; });
    }
  if (d.affiliation !== undefined) {
    if (!isObj(d.affiliation)) fix("affiliation", () => { delete d.affiliation; });
    else {
      const a = d.affiliation;
      for (const k of ["originId", "sectId"])
        if (a[k] !== undefined && a[k] !== null && typeof a[k] !== "string")
          fix(`affiliation.${k}`, () => { a[k] = null; });
      if (a.contribution !== undefined && (!isNum(a.contribution) || a.contribution < 0))
        fix("affiliation.contribution", () => { a.contribution = 0; });
      if (a.former !== undefined && !Array.isArray(a.former))
        fix("affiliation.former", () => { a.former = []; });
    }
  }
  // 선택 서브시스템은 모양이 깨졌으면 그 부분만 버리고 나머지를 살린다
  // (적용 시 sanitize*가 기본값으로 채운다).
  const dropIf = (k, bad) => { if (d[k] !== undefined && bad(d[k])) fix(k, () => { delete d[k]; }); };
  dropIf("roadsideInns", (v) => !isObj(v));
  dropIf("roadsideErrand", (v) => v !== null && !isObj(v));
  dropIf("audio", (v) => !isObj(v) ||
    (v.muted !== undefined && typeof v.muted !== "boolean") ||
    (v.volume !== undefined && !isNum(v.volume)));
  dropIf("display", (v) => !isObj(v) ||
    (v.nearbyHubGuide !== undefined && typeof v.nearbyHubGuide !== "boolean") ||
    (v.rev !== undefined && typeof v.rev !== "number"));
  if (d.sectVisits !== undefined) {
    if (!isObj(d.sectVisits)) fix("sectVisits", () => { delete d.sectVisits; });
    else for (const [hubId, v] of Object.entries(d.sectVisits))
      if (!isObj(v) || typeof v.purpose !== "string" ||
          !isNum(v.grantedAtGameMin) || !isNum(v.expiresAtGameMin))
        fix(`sectVisits.${hubId}`, () => { delete d.sectVisits[hubId]; });
  }
  dropIf("levies", (v) => !isObj(v));
  dropIf("orgVaults", (v) => !isObj(v) ||
    Object.values(v).some((r) => !isObj(r) ||
      (r.gold !== undefined && (!isNum(r.gold) || r.gold < 0)) ||
      (r.stock !== undefined && !isObj(r.stock)) ||
      (r.stockLots !== undefined && !Array.isArray(r.stockLots)) ||
      (r.ledger !== undefined && !Array.isArray(r.ledger))));
  dropIf("shops", (v) => !isObj(v) ||
    Object.values(v).some((r) => !isObj(r) ||
      (r.stock !== undefined && (!isObj(r.stock) ||
        Object.values(r.stock).some((n) => !isNum(n) || n < 0))) ||
      ["day", "haggleDay", "haggle", "haggleAttempts", "haggleCooldownUntil"]
        .some((k) => r[k] !== undefined && !isNum(r[k]))));
  for (const k of ["tabooPurification", "tabooPursuit"])
    dropIf(k, (v) => v !== null && (!isObj(v) ||
      Object.values(v).some((x) => x !== null &&
        typeof x !== "boolean" && !isNum(x))));
  dropIf("innRoom", (v) => v !== null && (!isObj(v) ||
    typeof v.hubId !== "string" || !isNum(v.untilGameMin)));
  dropIf("weather", (v) => v !== null && (!isObj(v) || typeof v.kind !== "string" ||
    ["intensity", "sinceGameMin", "untilGameMin", "seed"].some((k) => !isNum(v[k]))));
  dropIf("magyo", (v) => v !== null && (!isObj(v) ||
    (v.playerRank !== undefined && !isNum(v.playerRank)) ||
    (v.opponentRanks !== undefined && !isObj(v.opponentRanks)) ||
    (v.pendingChallenge != null && !isObj(v.pendingChallenge)) ||
    (v.errand != null && !isObj(v.errand)) ||
    (v.factionSupport !== undefined && !isObj(v.factionSupport)) ||
    (v.factionPledgeDay !== undefined && !isObj(v.factionPledgeDay)) ||
    (v.isLeader !== undefined && typeof v.isLeader !== "boolean") ||
    (v.leaderCooldownUntil !== undefined && !isNum(v.leaderCooldownUntil))));
  if (d.bounty !== undefined && d.bounty !== null) {
    if (!isObj(d.bounty)) fix("bounty", () => { delete d.bounty; });
    else {
      const b = d.bounty;
      if (b.amount !== undefined && (!isNum(b.amount) || b.amount < 0))
        fix("bounty.amount", () => { b.amount = 0; });
      if (b.crimes !== undefined && !isObj(b.crimes))
        fix("bounty.crimes", () => { b.crimes = {}; });
      for (const k of ["postedAtGameMin", "lastCrimeAtGameMin", "hunterDueGameMin"])
        if (b[k] !== undefined && b[k] !== null && !isNum(b[k]))
          fix(`bounty.${k}`, () => { b[k] = null; });
    }
  }
  dropIf("boatVoyage", (v) => v !== null && (!isObj(v) ||
    typeof v.fromPortId !== "string" || typeof v.toPortId !== "string" ||
    !Array.isArray(v.waypoints) ||
    ["worldX", "worldZ", "heading"].some((k) => !isNum(v[k]))));
  dropIf("riverHideouts", (v) => v !== null && !isObj(v));
  dropIf("frontline", (v) => v !== null && (!isObj(v) ||
    (v.balance !== undefined && !isNum(v.balance)) ||
    (v.supply !== undefined && !isNum(v.supply)) ||
    (v.control !== undefined && !isObj(v.control)) ||
    (v.log !== undefined && !Array.isArray(v.log))));
  dropIf("story", (v) => v !== null && (!isObj(v) ||
    (v.stage !== undefined && !isNum(v.stage)) ||
    (v.branch != null && typeof v.branch !== "string") ||
    (v.relations !== undefined && !isObj(v.relations))));
  if (d.playerSect !== undefined && d.playerSect !== null) {
    if (!isObj(d.playerSect)) fix("playerSect", () => { d.playerSect = null; });
    else {
      const s = d.playerSect;
      if (typeof s.name !== "string") fix("playerSect.name", () => { s.name = "무명 문파"; });
      if (!["jeongpa", "sapa", "magyo", "neutral"].includes(s.faction))
        fix("playerSect.faction", () => { s.faction = "neutral"; });
      if (!isObj(s.residence)) fix("playerSect.residence", () => { s.residence = { kind: "wild" }; });
      if (s.disciples !== undefined && !Array.isArray(s.disciples))
        fix("playerSect.disciples", () => { s.disciples = []; });
      if (s.storage !== undefined && !isObj(s.storage))
        fix("playerSect.storage", () => { s.storage = {}; });
    }
  }
  if (d.lootDrops !== undefined && !Array.isArray(d.lootDrops))
    fix("lootDrops", () => { d.lootDrops = []; });
  dropIf("hunting", (v) => v !== null && (!isObj(v) ||
    (v.kills !== undefined && !isObj(v.kills)) ||
    (v.harvested !== undefined && !isNum(v.harvested)) ||
    (v.depleted !== undefined && !isObj(v.depleted))));
  dropIf("downRecovery", (v) => v !== null && (!isObj(v) ||
    (v.downs !== undefined && (!Array.isArray(v.downs) ||
      v.downs.some((t) => !isNum(t) || t < 0)))));
  dropIf("npcLife", (v) => v !== null && (!isObj(v) ||
    (v.records !== undefined && !isObj(v.records)) ||
    (v.wanted !== undefined && !isObj(v.wanted))));
  dropIf("infoNetwork", (v) => v !== null && (!isObj(v) ||
    (v.lastByTopic !== undefined && (!isObj(v.lastByTopic) ||
      Object.values(v.lastByTopic).some((x) => !isNum(x) || x < 0))) ||
    (v.heardCount !== undefined && (!isNum(v.heardCount) || v.heardCount < 0))));
  dropIf("vistaBook", (v) => v !== null && (!isObj(v) ||
    Object.values(v).some((r) => !isObj(r) ||
      (r.discoveredAtGameMin !== undefined && (!isNum(r.discoveredAtGameMin) || r.discoveredAtGameMin < 0)) ||
      (r.visits !== undefined && (!isNum(r.visits) || r.visits < 0)))));
  return validateGameSave(d).ok ? { data: d, repairs } : null;
}

/** 현재 상태에서 직렬화 가능한 세이브 데이터를 모은다 (메시 참조 제거). */
export function collectSaveData() {
  const p = S.player;
  // 현재 거점 NPC의 기억·관계·생사를 npcPersist에 먼저 합친다
  // (hub-chunk saveChunkState와 같은 규칙 — 거점 전환 없이 저장해도 유지되게).
  const npcPersist = clone(S.npcPersist) || {};
  for (const n of S.npcs) npcPersist[n.id] = npcPersistRecord(n);
  let innPersist = clone(S.innPersist);
  if (S.locationId === "inn_village" && !S.wilderness)
    innPersist = {
      tablesBroken: S.tables.map((t) => t.broken),
      chestLooted: !!(S.chest && S.chest.looted),
      banditEvent: S.banditEvent ? clone(S.banditEvent) : null,
      heroState: S.hero ? S.hero.state : "patrol",
    };
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtGameMin: S.gameMin,
    worldScale: WORLD_SCALE, // 구버전 세이브(90m/도) 좌표 환산 기준
    hubScale: HUB_SCALE, // 구버전 세이브(1) 거점 로컬 좌표 환산 기준
    faction: S.faction,
    locationId: S.locationId,
    gameMin: S.gameMin,
    timeScale: S.timeScale,
    debt: S.debt,
    player: {
      pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
      yaw: p.yaw,
      // 행동불능 상태로 저장했으면 깨어난 상태로 이어진다 (죽음은 대가지 삭제가 아니다)
      hp: Math.max(10, p.hp), maxHp: p.maxHp, energy: p.energy,
      gold: p.gold, standing: p.standing, credit: p.credit, heat: p.heat,
      disguised: p.disguised, armed: p.armed === true, accusationCount: p.accusationCount,
      injuryT: p.injuryT, satietyUntil: p.satietyUntil, drunkUntil: p.drunkUntil,
      weaponBuffUntil: p.weaponBuffUntil || 0,
      // 로드맵 24절: 내공(qi)·피로도·숙면 버프 (구버전 세이브는 sanitizeVitality가 기본값으로 채운다)
      qi: p.qi, maxQi: p.maxQi || 100, fatigue: p.fatigue || 0, restBuffUntil: p.restBuffUntil || 0,
      weapon: p.weapon || "sword", weaponDrawn: p.weaponDrawn === true,
    },
    weaponSlots: { ...(S.weaponSlots || { hip: "sword", back: null }) }, // 주무기 2슬롯 (구버전 세이브에는 없음)
    wilderness: S.wilderness ? {
      originId: S.wilderness.originId ?? null,
      worldX: S.wilderness.worldX, worldZ: S.wilderness.worldZ,
      worldX0: S.wilderness.worldX0, worldZ0: S.wilderness.worldZ0,
      travelMeters: S.wilderness.travelMeters,
      eventAtMeters: S.wilderness.eventAtMeters,
    } : null,
    horse: { rented: S.horse.rented, mounted: S.horse.mounted,
      owned: clone(ensureHorse().owned) }, // 소유 말 (구버전 세이브에는 없음)
    ledger: clone(S.ledger),
    traces: S.traces.filter((t) => !t.resolved).map((t) => {
      const { marker, lb, ...rest } = t; return clone(rest);
    }),
    accusation: clone(S.accusation),
    revenge: clone(S.revenge),
    quests: clone(S.quests),
    cityQuests: clone(S.cityQuests),
    questCooldowns: clone(S.questCooldowns),
    questSeed: S.questSeed,
    visited: [...S.visited],
    npcPersist,
    innPersist,
    roadEvents: S.roadEvents.filter((e) => !e.resolved).map((e) => {
      const { _npcs, _group, ...rest } = e; return clone(rest);
    }),
    roadEventSeq: S.roadEventSeq,
    eventSeq: S.eventSeq,
    sectGrudges: clone(S.sectGrudges),
    factionGrudges: clone(S.factionGrudges),
    inventory: clone(S.inventory || {}),
    shops: clone(S.shops || {}), // 상점 재고·흥정 기록 (구버전 세이브에는 없음)
    martial: clone(S.martial || { learned: {}, active: [], focus: null, teacherCd: {}, permissions: [], libraryCd: {} }),
    affiliation: clone(S.affiliation || emptyAffiliation()),
    roadsideInns: clone(S.roadsideInns || {}),
    roadsideErrand: clone(S.roadsideErrand),
    audio: getAudioSettings(), // 음소거·볼륨 (구버전 세이브에는 없음)
    display: getDisplaySettings(), // 인근 거점 안내 온오프 (구버전 세이브에는 없음)
    sectVisits: clone(S.sectVisits || {}), // 산문 출입 허락 (구버전 세이브에는 없음)
    levies: clone(S.levies || {}), // 사파 거점 징수 기록 (구버전 세이브에는 없음)
    orgVaults: clone(S.orgVaults || {}), // 사파 조직 장물 장부·금고 (구버전에는 없음)
    tabooPurification: clone(purificationState()), // 금기 정화 기록 (구버전에는 없음)
    tabooPursuit: clone(pursuitState()), // 정파 토벌대 소집 (구버전에는 없음)
    weather: clone(ensureWeather()), // 날씨 상태 (구버전 세이브에는 없음)
    magyo: clone(S.magyo || emptyMagyoState()), // 마교 서열전 상태 (구버전 세이브에는 없음)
    bounty: clone(bountyState()), // 현상금 장부 (구버전 세이브에는 없음)
    boatVoyage: clone(S.boatVoyage), // 배 항해 (구버전 세이브에는 없음)
    riverHideouts: clone(S.riverHideouts || {}), // 드러난 수채
    story: clone(storyState()), // 주이야기 1막 (구버전 세이브에는 없음)
    lootDrops: (S.lootDrops || []).map((d) => { // 전리품 드롭 (메시 참조 제외)
      const { _group, ...rest } = d; return clone(rest);
    }),
    ride: clone(S.ride), // 동승/마차 (구버전 세이브에는 없음)
    worldNews: clone(S.worldNews || []),
    factionTrends: clone(S.factionTrends || emptyFactionTrends()),
    playerSect: clone(S.playerSect), // 자기 문파·거처/재산 (구버전 세이브에는 없음)
    frontline: clone(frontline()), // 접경 전선 세력도·장악 (구버전 세이브에는 없음)
    innRoom: clone(S.innRoom || null), // 빌린 객잔 방 (구버전 세이브에는 없음)
    hunting: clone(hunting()), // 산짐승 사냥 기록·고갈 일대 (구버전 세이브에는 없음)
    infoNetwork: clone(infoNetworkState()), // 개방 정보망 쿨다운 (구버전에는 없음)
    arena: clone(S.arena || null), // 연무대 파일럿: 목인항 수련·친선 비무 기록 (구버전에는 없음)
    courtyard: clone(S.courtyard || null), // 거점 생활키트: 약초·조제·차·바둑·골동품·만두 기록 (구버전에는 없음)
    downRecovery: clone(sanitizeDownRecovery(S.downRecovery, S.gameMin)), // 반복 쓰러짐 기록 (구버전에는 없음)
    npcLife: clone(sanitizeNpcLife(npcLifeState(S))), // NPC 생애·수배범 명부 (구버전에는 없음)
    vistaBook: serializeVistaBook(S.vistaBook), // 강호 명승 화첩 (구버전에는 없음)
  };
}

/** 세이브 데이터를 S에 적용한다. 씬 로드는 호출자(main)가 한다.
 *  반환: { locationId, wilderness, playerPos } — 어디서 이어지는지. */
export function applySaveData(data) {
  const v = validateGameSave(data);
  if (!v.ok) throw new Error(`세이브를 읽을 수 없다: ${v.errors.join(", ")}`);
  // 월드 스케일 개편(90→360→504→1008m/도): 구 세이브의 월드 좌표
  // (야외 위치·길 위 사건·의뢰 지점·수채·항해·말 대기 자리)를 새 스케일로
  // 환산해 같은 위경도 자리에 이어지게 한다.
  const mulBy = (ratio) => (o, keys) => { if (o) for (const k of keys)
    if (typeof o[k] === "number") o[k] *= ratio; };
  if (data.worldScale !== WORLD_SCALE) {
    const ratio = WORLD_SCALE / (data.worldScale || 90);
    const mul = mulBy(ratio);
    mul(data.wilderness, ["worldX", "worldZ", "worldX0", "worldZ0"]);
    if (data.wilderness) mul(data.player?.pos, ["x", "z"]); // 야외 로컬=월드-원점
    for (const e of data.roadEvents || [])
      mul(e, ["worldX", "worldZ", "hideoutX", "hideoutZ"]);
    for (const q of Object.values(data.cityQuests || {}))
      for (const st of q?.def?.stages || []) mul(st, ["worldX", "worldZ"]);
    for (const r of Object.values(data.riverHideouts || {})) mul(r, ["x", "z"]);
    if (data.boatVoyage) {
      mul(data.boatVoyage, ["worldX", "worldZ"]);
      for (const wp of data.boatVoyage.waypoints || []) mul(wp, ["x", "z"]);
    }
    const anchor = data.horse?.owned?.anchor;
    if (anchor && anchor.scope === "wilderness") mul(anchor, ["x", "z"]);
    mul(data.playerSect?.residence, ["worldX", "worldZ"]); // 야외 거처 월드 좌표
    for (const d of data.lootDrops || []) mul(d, ["worldX", "worldZ"]);
    data.worldScale = WORLD_SCALE;
  }
  // 거점·건물 2.8배 확대(2026-12-28 1.4 → 2026-12-29 2.8): 구 세이브(hubScale 없음=1,
  // 1.4배 시절 세이브 포함)의 거점 로컬 좌표를 같은 비율로 옮긴다
  // (플레이어·흔적·전리품·말 대기·자기 문파 거처).
  if (data.hubScale !== HUB_SCALE) {
    const mul = mulBy(HUB_SCALE / (data.hubScale || 1));
    if (!data.wilderness) mul(data.player?.pos, ["x", "z"]);
    for (const t of data.traces || []) mul(t, ["x", "z"]);
    for (const d of data.lootDrops || []) if (d.hubId) mul(d, ["x", "z"]);
    const anchor = data.horse?.owned?.anchor;
    if (anchor && anchor.scope !== "wilderness") mul(anchor, ["x", "z"]);
    if (data.playerSect?.residence?.hubId)
      mul(data.playerSect.residence, ["x", "z"]);
    data.hubScale = HUB_SCALE;
  }
  const p = S.player;
  S.faction = data.faction;
  S.gameMin = data.gameMin;
  S.timeScale = data.timeScale;
  S.debt = data.debt;
  p.pos.set(data.player.pos.x, data.player.pos.y, data.player.pos.z);
  p.yaw = data.player.yaw;
  p.hp = data.player.hp; p.maxHp = data.player.maxHp; p.energy = data.player.energy;
  p.gold = data.player.gold; p.standing = data.player.standing;
  p.credit = data.player.credit; p.heat = data.player.heat;
  p.disguised = data.player.disguised;
  p.armed = data.player.armed === true; // 구버전 세이브는 비무장
  // 주무기 2슬롯: 구버전 세이브에는 없으니 기본값(허리 검)으로, 잘못된 값은 버린다
  S.weaponSlots = sanitizeWeaponSlots(data.weaponSlots);
  p.weapon = sanitizeActiveWeapon(data.player.weapon, S.weaponSlots); // 구버전은 sword
  p.weaponDrawn = p.armed; // 구버전 세이브는 없다 — armed 와 정합 유지
  p.accusationCount = data.player.accusationCount;
  p.injuryT = data.player.injuryT;
  p.satietyUntil = data.player.satietyUntil;
  p.drunkUntil = data.player.drunkUntil;
  p.weaponBuffUntil = data.player.weaponBuffUntil || 0; // 구버전 세이브는 버프 없음
  // 로드맵 24절: 구버전 세이브(qi·maxQi·fatigue·restBuffUntil 없음)는 안전한 기본값으로 초기화
  {
    const vit = sanitizeVitality(data.player);
    p.qi = vit.qi; p.maxQi = vit.maxQi; p.fatigue = vit.fatigue; p.restBuffUntil = vit.restBuffUntil;
    p.qiEmptyToastT = 0;
  }
  p.vy = 0; p.downed = false; p.downT = 0; p.meditating = false;
  p.downRelocate = false;
  p.recoverGraceT = RECOVER_GRACE_SEC; // 이어하기 직후 적대가 바로 붙지 않게
  p.dashT = 0; p.dashCooldownT = 0; p.attackCd = 0; p.swingT = 0; p.hurtT = 0;
  p.dashHold = false; p.leapCharging = false; p.leapChargeT = 0;
  p.techniqueCd = 0; p.guardT = 0; p.guardFactor = 1; p.dashSpeedFactor = 1;
  S.horse = { rented: data.horse.rented, mounted: data.horse.mounted,
    // 구버전 세이브는 소유 말 없음, 모르는 품종·깨진 값은 걸러 낸다
    owned: sanitizeOwnedHorse(data.horse.owned),
    pos: { x: data.player.pos.x, z: data.player.pos.z, yaw: data.player.yaw,
      visible: false } };
  S.ledger = clone(data.ledger);
  S.traces = clone(data.traces).map((t) => ({ ...t, marker: null, lb: null }));
  S.accusation = clone(data.accusation);
  S.revenge = clone(data.revenge);
  S.quests = clone(data.quests);
  S.cityQuests = clone(data.cityQuests);
  S.questCooldowns = clone(data.questCooldowns);
  S.questSeed = data.questSeed;
  S.visited = [...data.visited];
  S.npcPersist = clone(data.npcPersist);
  S.innPersist = clone(data.innPersist);
  S.roadEvents = clone(data.roadEvents).map((e) => ({ ...e, _npcs: null, _group: null }));
  S.roadEventSeq = data.roadEventSeq;
  S.eventSeq = data.eventSeq;
  S.sectGrudges = clone(data.sectGrudges);
  S.factionGrudges = clone(data.factionGrudges);
  // 구버전 세이브(인벤토리 없음)는 빈 소지품으로, 모르는 아이템은 걸러 낸다
  S.inventory = sanitizeInventory(data.inventory, itemDefs().map((it) => it.id));
  // 상점 재고·흥정: 구버전은 빈 기록(기준 재고부터), 깨진 기록은 걸러 낸다
  S.shops = sanitizeShopState(data.shops, itemDefs().map((it) => it.id));
  // 무공 성장: 구버전은 빈 상태, 모르는 무공은 걸러 내고 수치를 다시 반영한다
  S.martial = sanitizeMartial(data.martial, martialArtDefs()); // 구세이브는 강한 무공 3개 자동 운용
  refreshMartialStats();
  // 문파 소속·출신: 구버전은 무소속, 모르는 문파·출신은 걸러 낸다
  S.affiliation = sanitizeAffiliation(data.affiliation, {
    sectIds: sectDefs().map((x) => x.id),
    originIds: originDefs().map((x) => x.id),
  });
  // 길가 객잔 기록·진행 의뢰: 구버전은 빈 상태, 깨진 기록은 걸러 낸다
  S.roadsideInns = sanitizeRoadsideInns(data.roadsideInns);
  S.roadsideErrand = sanitizeRoadsideErrand(data.roadsideErrand);
  // 소리 설정: 구버전 세이브면 지금 설정을 유지하고, 있으면 정리해 적용한다
  if (data.audio !== undefined) setAudioSettings(data.audio);
  // 표시 설정도 같은 방식: 구버전이면 지금 설정을 유지한다
  if (data.display !== undefined) setDisplaySettings(data.display);
  // 산문 출입 허락: 구버전은 없음, 깨진 허락·모르는 거점은 걸러 낸다
  S.sectVisits = sanitizeSectVisits(data.sectVisits,
    WORLD_LOCATIONS.map((l) => l.id));
  S.levies = sanitizeLevies(data.levies); // 구버전은 빈 기록
  S.orgVaults = sanitizeOrgVaults(data.orgVaults,
    itemDefs().map((it) => it.id), S.gameMin); // 구버전은 조직별 개시 장부
  S.tabooPurification = sanitizePurification(data.tabooPurification);
  S.tabooPursuit = sanitizeTabooPursuit(data.tabooPursuit);
  // 날씨: 구버전/깨진 값은 비워 두고 현재 기후로 새로 굴린다 (ensureWeather)
  S.weather = sanitizeWeather(data.weather);
  // 마교 서열: 구버전은 신입 서열부터, 깨진 값은 걸러 낸다
  S.magyo = sanitizeMagyoState(data.magyo);
  // 현상금: 구버전은 빈 장부, 깨진 값은 걸러 낸다
  S.bounty = sanitizeBounty(data.bounty);
  // 배 항해: 구버전은 없음, 깨진 항해는 버리고 야외/거점으로 이어진다
  S.boatVoyage = sanitizeVoyage(data.boatVoyage);
  S.riverHideouts = sanitizeRiverHideouts(data.riverHideouts);
  // 주이야기 1막: 구버전은 새 1막, 깨진 값은 정리한다 (선택·관계 유지)
  S.story = sanitizeStoryState(data.story);
  // 전리품 드롭: 구버전은 없음, 만료·깨진 드롭은 걸러 낸다
  S.lootDrops = sanitizeLootDrops(data.lootDrops, S.gameMin);
  S.ride = data.ride && typeof data.ride === "object" ? clone(data.ride) : null;
  S.worldNews = sanitizeWorldNews(data.worldNews, S.gameMin);
  S.factionTrends = sanitizeFactionTrends(data.factionTrends);
  // 자기 문파: 구버전은 없음, 깨진 값·모르는 거점/아이템은 걸러 낸다
  S.playerSect = sanitizePlayerSect(data.playerSect, {
    hubIds: WORLD_LOCATIONS.map((l) => l.id),
    itemIds: itemDefs().map((it) => it.id),
  });
  // 접경 전선: 구버전은 기본 전선, 깨진 값은 걸러 낸다
  S.frontline = sanitizeFrontline(data.frontline, S.gameMin);
  S.innRoom = sanitizeInnRoom(data.innRoom);
  S.hunting = sanitizeHunting(data.hunting, S.gameMin); // 구버전은 빈 기록
  S.infoNetwork = sanitizeInfoNetwork(data.infoNetwork); // 구버전은 빈 쿨다운
  S.arena = sanitizeArenaState(data.arena); // 구버전은 빈 연무대 기록
  S.courtyard = sanitizeCourtyardState(data.courtyard); // 구버전은 빈 생활키트 기록
  S.downRecovery = sanitizeDownRecovery(data.downRecovery, S.gameMin); // 구버전은 빈 기록, 오래된 쓰러짐은 만료
  S.npcLife = sanitizeNpcLife(data.npcLife); // 구버전은 빈 생애 기록, 수배범은 새 이름으로 시작
  S.vistaBook = sanitizeVistaBook(data.vistaBook); // 구버전은 빈 명승 화첩
  S.duel = null;
  S.locationId = data.locationId;
  return {
    locationId: data.locationId,
    wilderness: data.wilderness ? { ...data.wilderness } : null,
    playerPos: { ...data.player.pos },
  };
}

function defaultStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

/**
 * 저장. 성공하면 true. 저장소가 없거나 꽉 차면 false (게임은 계속된다).
 * 쓰기 전에 검증한다: 깨진 상태(NaN·음수 등)를 그대로 덮어써서 다음
 * 새로고침에 이어하기가 사라지는 일을 막는다 (2026-12-27 피드백).
 * 깨진 필드는 repairGameSave로 고쳐 쓰고, 직전 정상 세이브는 백업 키에
 * 남겨 본 세이브가 깨져도 되돌릴 수 있게 한다.
 */
export function saveGame(storage = defaultStorage()) {
  // 테스트 진입(?test=1, docs/test-entry.md)은 기존 세이브를 절대 덮지 않는다.
  if (!storage || !S.started || S.testMode) return false;
  try {
    let data = collectSaveData();
    if (!validateGameSave(data).ok) {
      const repaired = repairGameSave(data);
      if (!repaired) return false; // 고칠 수 없으면 기존 세이브를 지킨다
      data = repaired.data;
    }
    const text = JSON.stringify(data);
    try {
      const prev = storage.getItem(SAVE_KEY);
      if (prev && prev !== text && parseSaveText(prev))
        storage.setItem(SAVE_BACKUP_KEY, prev);
    } catch { /* 백업 실패는 본 저장을 막지 않는다 */ }
    storage.setItem(SAVE_KEY, text);
    return true;
  } catch { return false; }
}

/** 세이브 텍스트 파싱+검증, 깨졌으면 복구까지 시도한다. 실패하면 null. */
function parseSaveText(raw) {
  try {
    const data = JSON.parse(raw);
    if (validateGameSave(data).ok) return data;
    const repaired = repairGameSave(data);
    return repaired ? repaired.data : null;
  } catch { return null; }
}

/**
 * 저장된 세이브 읽기. 깨진 필드는 복구해서 돌려주고, 본 세이브가
 * 복구 불가면 직전 백업으로 되돌린다. 둘 다 없으면 null.
 */
export function loadSaveData(storage = defaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    const data = raw ? parseSaveText(raw) : null;
    if (data) {
      // 복구된 내용으로 본 세이브를 정리해 다음 로드를 깨끗하게 한다
      try {
        const text = JSON.stringify(data);
        if (text !== raw) storage.setItem(SAVE_KEY, text);
      } catch { /* 정리 실패해도 이어하기는 된다 */ }
      return data;
    }
    const backupRaw = storage.getItem(SAVE_BACKUP_KEY);
    const backup = backupRaw ? parseSaveText(backupRaw) : null;
    if (backup) {
      try { storage.setItem(SAVE_KEY, JSON.stringify(backup)); } catch { /* 무시 */ }
      return backup;
    }
    return null;
  } catch { return null; }
}

/** 복구 불가여도 원본 세이브가 남아 있는지 (시작 화면 안내·원본 내보내기용). */
export function rawSaveExists(storage = defaultStorage()) {
  if (!storage) return false;
  try { return !!(storage.getItem(SAVE_KEY) || storage.getItem(SAVE_BACKUP_KEY)); }
  catch { return false; }
}

export function deleteSave(storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(SAVE_KEY);
    storage.removeItem(SAVE_BACKUP_KEY);
    return true;
  } catch { return false; }
}

/** 시작 화면 요약: "낭인 · 3일차 · 항주" 재료. */
export function saveSummary(data) {
  return { faction: data.faction, day: Math.floor(data.gameMin / 1440) + 1,
    locationId: data.locationId };
}

// ---------- 세이브 파일 내보내기/가져오기 (다른 기기에서 이어하기) ----------
// 브라우저 localStorage 세이브는 그 브라우저에만 산다. JSON 파일로 내보내
// 다른 PC/폰에서 가져오면 같은 강호를 이어갈 수 있다. 검증은 코어 미러.

/** 코어 parseSaveFile 미러: JSON 텍스트 → 검증된 세이브 또는 거부 이유. */
export function parseSaveFile(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { return { ok: false, errors: ["JSON 파일이 아니다"] }; }
  const v = validateGameSave(data);
  if (v.ok) return { ok: true, data, errors: [] };
  const repaired = repairGameSave(data); // 깨진 필드만 고쳐 살린다
  return repaired ? { ok: true, data: repaired.data, errors: [] }
                  : { ok: false, errors: v.errors };
}

const FACTION_FILE_NAMES = { jeongpa: "정파", sapa: "사파", magyo: "마교", nangin: "낭인" };

/** 코어 saveFileName 미러: ganghohaeng-낭인-3일차-20261227-1321.json */
export function saveFileName(data, now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const faction = FACTION_FILE_NAMES[data.faction] ?? data.faction;
  return `ganghohaeng-${faction}-${saveSummary(data).day}일차-${stamp}.json`;
}

/** 내보낼 파일 내용. 게임 중이면 현재 상태, 시작 화면이면 저장된 세이브. */
export function exportSaveFile(now = new Date()) {
  let data = S.started ? collectSaveData() : loadSaveData();
  if (data && !validateGameSave(data).ok) data = repairGameSave(data)?.data ?? null;
  if (!data) {
    // 복구 불가 세이브도 원본은 내보낼 수 있게 한다 (수동 복구용)
    try {
      const storage = defaultStorage();
      const raw = storage && (storage.getItem(SAVE_KEY) ||
        storage.getItem(SAVE_BACKUP_KEY));
      if (raw) return { filename: "ganghohaeng-복구용-원본.json", text: raw, data: null };
    } catch { /* 무시 */ }
    return null;
  }
  return { filename: saveFileName(data, now), text: JSON.stringify(data, null, 2), data };
}

/** 파일 다운로드 (모바일 포함: Blob + a[download]). 성공하면 파일명, 없으면 null. */
export function downloadSaveFile() {
  const out = exportSaveFile();
  if (!out) return null;
  const blob = new Blob([out.text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = out.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return out.filename;
}

/** 가져온 세이브를 검증해 localStorage에 쓴다. 깨진 파일은 쓰지 않는다. */
export function importSaveText(text, storage = defaultStorage()) {
  const parsed = parseSaveFile(text);
  if (!parsed.ok) return parsed;
  if (!storage) return { ok: false, errors: ["저장소를 쓸 수 없다"] };
  try { storage.setItem(SAVE_KEY, JSON.stringify(parsed.data)); }
  catch { return { ok: false, errors: ["저장소에 쓸 수 없다 (공간 부족?)"] }; }
  return { ok: true, data: parsed.data, errors: [] };
}

/** 파일 객체(File/Blob)에서 읽어 가져오기. */
export async function importSaveFile(file, storage = defaultStorage()) {
  let text;
  try { text = await file.text(); }
  catch { return { ok: false, errors: ["파일을 읽을 수 없다"] }; }
  return importSaveText(text, storage);
}
