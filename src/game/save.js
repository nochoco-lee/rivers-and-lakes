// save.js — 세이브/이어하기 (자동 저장 + 수동 저장)
// 설계: docs/spec-review.md 1차 검토 상위 개선안 "지속성".
// 세계가 행동을 기억한다는 철학은 세션을 넘어야 성립한다. 새로고침하면
// 평판·은원·조사·의뢰가 전부 초기화되던 것을 localStorage 자동 저장으로 막는다.
// 검증 규칙은 코어 src/core/save.ts 미러 (하네스 패리티 검사).
import { S } from "./state.js?v=202612271914";
import { itemDefs, sanitizeInventory } from "./economy.js?v=202612271914";
import { martialArtDefs, refreshMartialStats, sanitizeMartial } from "./martial.js?v=202612271914";
import { emptyAffiliation, originDefs, sanitizeAffiliation, sectDefs } from "./sects.js?v=202612271914";
import { sanitizeRoadsideErrand, sanitizeRoadsideInns } from "./roadside-inn.js?v=202612271914";
import { getAudioSettings, setAudioSettings } from "./audio.js?v=202612271914";
import { sanitizeSectVisits } from "./sect-access.js?v=202612271914";
import { ensureWeather, sanitizeWeather } from "./weather.js?v=202612271914";
import { WORLD_LOCATIONS, WORLD_SCALE } from "./data.js?v=202612271914";
import { emptyMagyoState, sanitizeMagyoState } from "./magyo.js?v=202612271914";
import { bountyState, sanitizeBounty } from "./crime.js?v=202612271914";
import { sanitizeRiverHideouts, sanitizeVoyage } from "./river.js?v=202612271914";
import { ensureHorse, sanitizeOwnedHorse } from "./horse.js?v=202612271914";
import { sanitizeStoryState, storyState } from "./story.js?v=202612271914";
import { sanitizeLootDrops } from "./loot.js?v=202612271914";
import { emptyFactionTrends, sanitizeFactionTrends, sanitizeWorldNews } from "./road-events.js?v=202612271914";
import { sanitizePlayerSect } from "./player-sect.js?v=202612271914";

export const SAVE_KEY = "ganghohaeng-save-v1";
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
    }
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
  return { ok: errors.length === 0, errors };
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/** 현재 상태에서 직렬화 가능한 세이브 데이터를 모은다 (메시 참조 제거). */
export function collectSaveData() {
  const p = S.player;
  // 현재 거점 NPC의 기억·관계·생사를 npcPersist에 먼저 합친다
  // (hub-chunk saveChunkState와 같은 규칙 — 거점 전환 없이 저장해도 유지되게).
  const npcPersist = clone(S.npcPersist) || {};
  for (const n of S.npcs)
    npcPersist[n.id] = { memories: [...n.memories], disposition: n.disposition,
      hp: n.hp, dead: n.dead };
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
    },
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
    martial: clone(S.martial || { learned: {}, focus: null, teacherCd: {}, permissions: [] }),
    affiliation: clone(S.affiliation || emptyAffiliation()),
    roadsideInns: clone(S.roadsideInns || {}),
    roadsideErrand: clone(S.roadsideErrand),
    audio: getAudioSettings(), // 음소거·볼륨 (구버전 세이브에는 없음)
    sectVisits: clone(S.sectVisits || {}), // 산문 출입 허락 (구버전 세이브에는 없음)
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
  };
}

/** 세이브 데이터를 S에 적용한다. 씬 로드는 호출자(main)가 한다.
 *  반환: { locationId, wilderness, playerPos } — 어디서 이어지는지. */
export function applySaveData(data) {
  const v = validateGameSave(data);
  if (!v.ok) throw new Error(`세이브를 읽을 수 없다: ${v.errors.join(", ")}`);
  // 월드 스케일 개편(90→360m/도, 2026-12-27): 구 세이브의 월드 좌표
  // (야외 위치·길 위 사건·의뢰 지점·수채·항해·말 대기 자리)를 새 스케일로
  // 환산해 같은 위경도 자리에 이어지게 한다. 거점 로컬 좌표는 그대로다.
  if (data.worldScale !== WORLD_SCALE) {
    const ratio = WORLD_SCALE / (data.worldScale || 90);
    const mul = (o, keys) => { if (o) for (const k of keys)
      if (typeof o[k] === "number") o[k] *= ratio; };
    mul(data.wilderness, ["worldX", "worldZ", "worldX0", "worldZ0"]);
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
    data.worldScale = WORLD_SCALE;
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
  p.accusationCount = data.player.accusationCount;
  p.injuryT = data.player.injuryT;
  p.satietyUntil = data.player.satietyUntil;
  p.drunkUntil = data.player.drunkUntil;
  p.weaponBuffUntil = data.player.weaponBuffUntil || 0; // 구버전 세이브는 버프 없음
  p.vy = 0; p.downed = false; p.downT = 0; p.meditating = false;
  p.dashT = 0; p.dashCooldownT = 0; p.attackCd = 0; p.swingT = 0; p.hurtT = 0;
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
  // 무공 성장: 구버전은 빈 상태, 모르는 무공은 걸러 내고 수치를 다시 반영한다
  S.martial = sanitizeMartial(data.martial, martialArtDefs().map((a) => a.id));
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
  // 산문 출입 허락: 구버전은 없음, 깨진 허락·모르는 거점은 걸러 낸다
  S.sectVisits = sanitizeSectVisits(data.sectVisits,
    WORLD_LOCATIONS.map((l) => l.id));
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

/** 저장. 성공하면 true. 저장소가 없거나 꽉 차면 false (게임은 계속된다). */
export function saveGame(storage = defaultStorage()) {
  if (!storage || !S.started) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(collectSaveData()));
    return true;
  } catch { return false; }
}

/** 저장된 세이브 읽기. 없거나 깨졌으면 null (깨진 세이브로 시작하지 않는다). */
export function loadSaveData(storage = defaultStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return validateGameSave(data).ok ? data : null;
  } catch { return null; }
}

export function deleteSave(storage = defaultStorage()) {
  if (!storage) return false;
  try { storage.removeItem(SAVE_KEY); return true; } catch { return false; }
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
  return v.ok ? { ok: true, data, errors: [] } : { ok: false, errors: v.errors };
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
  const data = S.started ? collectSaveData() : loadSaveData();
  if (!data) return null;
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
