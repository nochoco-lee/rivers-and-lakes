// save.ts — 게임 세이브 데이터 검증 (순수 로직)
// 설계: docs/spec-review.md 1차 검토 상위 개선안 "지속성".
// 세계가 행동을 기억한다는 철학은 세션을 넘어야 성립한다. 게임 레이어
// (src/game/save.js)가 상태를 모아 localStorage에 넣고, 여기서는 모양만 검증한다.
// 모르는 버전·깨진 데이터는 조용히 시작하지 않고 명시적으로 거부한다
// (docs/conventions.md §5).

export const SAVE_SCHEMA_VERSION = 1 as const;
export const SAVE_FACTIONS = ["jeongpa", "sapa", "magyo", "nangin"] as const;

export interface GameSaveData {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  savedAtGameMin: number;
  /** 월드 스케일(m/도). 구버전 세이브에는 없을 수 있다 (없으면 90으로 보고 좌표 환산). */
  worldScale?: number;
  faction: string;
  locationId: string;
  gameMin: number;
  timeScale: number;
  debt: number;
  player: {
    pos: { x: number; y: number; z: number };
    yaw: number;
    hp: number;
    maxHp: number;
    energy: number;
    gold: number;
    standing: number;
    credit: number;
    heat: number;
    disguised: boolean;
    /** 무장 상태 (core/armed.ts). 구버전 세이브에는 없을 수 있다. */
    armed?: boolean;
    accusationCount: number;
    injuryT: number;
    satietyUntil: number;
    drunkUntil: number;
    /** 검 벼리기/숫돌 임시 공격력 버프 종료 게임 분. 구버전 세이브에는 없을 수 있다. */
    weaponBuffUntil?: number;
  };
  wilderness: {
    originId: string | null;
    worldX: number;
    worldZ: number;
    worldX0: number;
    worldZ0: number;
    travelMeters: number;
    eventAtMeters: number;
  } | null;
  horse: { rented: boolean; mounted: boolean;
    /** 소유 말 (core/horse.ts OwnedHorse). 구버전 세이브에는 없을 수 있다. */
    owned?: unknown };
  ledger: unknown[];
  traces: unknown[];
  accusation: unknown;
  revenge: unknown;
  quests: Record<string, unknown>;
  cityQuests: Record<string, unknown>;
  questCooldowns: Record<string, number>;
  questSeed: number;
  visited: string[];
  npcPersist: Record<string, unknown>;
  innPersist: unknown;
  roadEvents: unknown[];
  roadEventSeq: number;
  eventSeq: number;
  sectGrudges: Record<string, number>;
  factionGrudges: Record<string, number>;
  /** 소지품 itemId->개수. 구버전 세이브에는 없을 수 있다 (없으면 빈 인벤토리). */
  inventory?: Record<string, number>;
  /** 무공 성장 상태 (core/martial.ts MartialState). 구버전에는 없을 수 있다. */
  martial?: unknown;
  /** 문파 소속·출신 (core/sects.ts AffiliationState). 구버전에는 없을 수 있다. */
  affiliation?: unknown;
  /** 길가 객잔 기록 (core/roadside-inn.ts). 구버전에는 없을 수 있다. */
  roadsideInns?: unknown;
  /** 진행 중 길가 객잔 간단 의뢰. 구버전에는 없을 수 있다. */
  roadsideErrand?: unknown;
  /** 소리 설정 {muted, volume} (core/audio.ts). 구버전에는 없을 수 있다. */
  audio?: unknown;
  /** 산문 출입 허락 hubId->permit (core/sect-access.ts). 구버전에는 없을 수 있다. */
  sectVisits?: unknown;
  /** 날씨 상태 (core/weather.ts WeatherState). 구버전에는 없을 수 있다. */
  weather?: unknown;
  /** 마교 서열전 상태 (core/magyo.ts MagyoState). 구버전에는 없을 수 있다. */
  magyo?: unknown;
  /** 현상금 장부 (core/crime.ts BountyState). 구버전에는 없을 수 있다. */
  bounty?: unknown;
  /** 배 항해 상태 (core/river.ts BoatVoyage). 구버전에는 없을 수 있다. */
  boatVoyage?: unknown;
  /** 드러난 수채 기록. 구버전에는 없을 수 있다. */
  riverHideouts?: unknown;
  /** 주이야기 1막 상태 (core/story.ts StoryState). 구버전에는 없을 수 있다. */
  story?: unknown;
  /** 전리품 드롭 (core/crime.ts LootDropState[]). 구버전에는 없을 수 있다. */
  lootDrops?: unknown;
  /** 자기 문파 상태 (core/player-sect.ts PlayerSectState). 구버전에는 없을 수 있다. */
  playerSect?: unknown;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 세이브 데이터 검증. 통과하면 그대로, 아니면 이유 목록을 돌려준다. */
export function validateGameSave(data: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isObj(data)) return { ok: false, errors: ["세이브가 객체가 아니다"] };
  if (data.schemaVersion !== SAVE_SCHEMA_VERSION)
    errors.push(`지원하지 않는 schemaVersion: ${String(data.schemaVersion)}`);
  if (!SAVE_FACTIONS.includes(data.faction as typeof SAVE_FACTIONS[number]))
    errors.push(`알 수 없는 소속: ${String(data.faction)}`);
  if (data.worldScale !== undefined && (!isNum(data.worldScale) || data.worldScale <= 0))
    errors.push("worldScale가 올바르지 않다");
  if (typeof data.locationId !== "string" || !data.locationId)
    errors.push("locationId 없음");
  for (const k of ["savedAtGameMin", "gameMin", "timeScale", "debt", "questSeed",
    "roadEventSeq", "eventSeq"] as const)
    if (!isNum(data[k])) errors.push(`${k}가 숫자가 아니다`);
  const p = data.player;
  if (!isObj(p)) errors.push("player 없음");
  else {
    if (!isObj(p.pos) || !isNum(p.pos.x) || !isNum(p.pos.y) || !isNum(p.pos.z))
      errors.push("player.pos 좌표가 숫자가 아니다");
    for (const k of ["yaw", "hp", "maxHp", "energy", "gold", "standing", "credit",
      "heat", "accusationCount", "injuryT", "satietyUntil", "drunkUntil"] as const)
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
      "travelMeters", "eventAtMeters"] as const)
      if (!isNum(w[k])) errors.push(`wilderness.${k}가 숫자가 아니다`);
  }
  if (!isObj(data.horse) || typeof data.horse.rented !== "boolean" ||
      typeof data.horse.mounted !== "boolean")
    errors.push("horse 상태가 올바르지 않다");
  // 소유 말은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 모르는 품종·깨진 값은 적용 시점에 걸러 낸다 (horse sanitizeOwnedHorse).
  else if (data.horse.owned !== undefined && data.horse.owned !== null) {
    const o = data.horse.owned;
    if (!isObj(o)) errors.push("horse.owned가 객체가 아니다");
    else {
      if (typeof o.breedId !== "string")
        errors.push("horse.owned.breedId가 문자열이 아니다");
      for (const k of ["xp", "distanceMeters", "stamina", "condition"])
        if (o[k] !== undefined && (!isNum(o[k]) || (o[k] as number) < 0))
          errors.push(`horse.owned.${k}가 올바르지 않다`);
      if (o.mode !== undefined &&
          !["follow", "wait", "stabled"].includes(o.mode as string))
        errors.push("horse.owned.mode가 올바르지 않다");
    }
  }
  for (const k of ["ledger", "traces", "visited", "roadEvents"] as const)
    if (!Array.isArray(data[k])) errors.push(`${k}가 배열이 아니다`);
  for (const k of ["quests", "cityQuests", "questCooldowns", "npcPersist",
    "sectGrudges", "factionGrudges"] as const)
    if (!isObj(data[k])) errors.push(`${k}가 객체가 아니다`);
  // 인벤토리는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 모르는 아이템 id는 적용 시점에 걸러 낸다 (아이템 데이터 변경 허용).
  if (data.inventory !== undefined) {
    if (!isObj(data.inventory)) errors.push("inventory가 객체가 아니다");
    else for (const [id, n] of Object.entries(data.inventory))
      if (!isNum(n) || n < 0) errors.push(`inventory.${id} 개수가 올바르지 않다`);
  }
  // 무공 성장은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 모르는 무공 id·숙련도는 적용 시점에 걸러 낸다 (martial sanitizeMartial).
  if (data.martial !== undefined) {
    if (!isObj(data.martial)) errors.push("martial이 객체가 아니다");
    else {
      const m = data.martial as { learned?: unknown; focus?: unknown };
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
  // 문파 소속·출신은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 모르는 문파·출신 id는 적용 시점에 걸러 낸다 (sects sanitizeAffiliation).
  if (data.affiliation !== undefined) {
    if (!isObj(data.affiliation)) errors.push("affiliation이 객체가 아니다");
    else {
      const a = data.affiliation as { originId?: unknown; sectId?: unknown;
        contribution?: unknown; former?: unknown };
      for (const k of ["originId", "sectId"] as const)
        if (a[k] !== undefined && a[k] !== null && typeof a[k] !== "string")
          errors.push(`affiliation.${k}가 올바르지 않다`);
      if (a.contribution !== undefined &&
          (!isNum(a.contribution) || a.contribution < 0))
        errors.push("affiliation.contribution이 올바르지 않다");
      if (a.former !== undefined && !Array.isArray(a.former))
        errors.push("affiliation.former가 배열이 아니다");
    }
  }
  // 길가 객잔 상태는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 기록은 적용 시점에 걸러 낸다 (roadside-inn sanitize*).
  if (data.roadsideInns !== undefined && !isObj(data.roadsideInns))
    errors.push("roadsideInns가 객체가 아니다");
  if (data.roadsideErrand !== undefined && data.roadsideErrand !== null &&
      !isObj(data.roadsideErrand))
    errors.push("roadsideErrand가 객체가 아니다");
  // 소리 설정은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 범위를 벗어난 볼륨은 적용 시점에 정리한다 (audio sanitizeAudioSettings).
  if (data.audio !== undefined) {
    if (!isObj(data.audio)) errors.push("audio가 객체가 아니다");
    else {
      const a = data.audio as { muted?: unknown; volume?: unknown };
      if (a.muted !== undefined && typeof a.muted !== "boolean")
        errors.push("audio.muted가 불리언이 아니다");
      if (a.volume !== undefined && !isNum(a.volume))
        errors.push("audio.volume이 숫자가 아니다");
    }
  }
  // 산문 출입 허락은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 허락은 적용 시점에 걸러 낸다 (sect-access sanitizeSectVisits).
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
  // 날씨는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (weather sanitizeWeather).
  if (data.weather !== undefined && data.weather !== null) {
    if (!isObj(data.weather)) errors.push("weather가 객체가 아니다");
    else {
      const w = data.weather as Record<string, unknown>;
      if (typeof w.kind !== "string") errors.push("weather.kind가 문자열이 아니다");
      for (const k of ["intensity", "sinceGameMin", "untilGameMin", "seed"])
        if (!isNum(w[k])) errors.push(`weather.${k}가 숫자가 아니다`);
    }
  }
  // 마교 서열 상태는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (magyo sanitizeMagyoState).
  if (data.magyo !== undefined && data.magyo !== null) {
    if (!isObj(data.magyo)) errors.push("magyo가 객체가 아니다");
    else {
      const m = data.magyo as Record<string, unknown>;
      if (m.playerRank !== undefined && !isNum(m.playerRank))
        errors.push("magyo.playerRank가 숫자가 아니다");
      if (m.opponentRanks !== undefined && !isObj(m.opponentRanks))
        errors.push("magyo.opponentRanks가 객체가 아니다");
      if (m.pendingChallenge !== undefined && m.pendingChallenge !== null &&
          !isObj(m.pendingChallenge))
        errors.push("magyo.pendingChallenge가 객체가 아니다");
      if (m.errand !== undefined && m.errand !== null && !isObj(m.errand))
        errors.push("magyo.errand가 객체가 아니다");
    }
  }
  // 현상금 장부는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (crime sanitizeBounty).
  if (data.bounty !== undefined && data.bounty !== null) {
    if (!isObj(data.bounty)) errors.push("bounty가 객체가 아니다");
    else {
      const b = data.bounty as Record<string, unknown>;
      if (b.amount !== undefined && (!isNum(b.amount) || b.amount < 0))
        errors.push("bounty.amount가 올바르지 않다");
      if (b.crimes !== undefined && !isObj(b.crimes))
        errors.push("bounty.crimes가 객체가 아니다");
      for (const k of ["postedAtGameMin", "lastCrimeAtGameMin", "hunterDueGameMin"])
        if (b[k] !== undefined && b[k] !== null && !isNum(b[k]))
          errors.push(`bounty.${k}가 숫자가 아니다`);
    }
  }
  // 배 항해는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (river sanitizeVoyage).
  const bv = (data as Record<string, unknown>).boatVoyage;
  if (bv !== undefined && bv !== null) {
    if (!isObj(bv)) errors.push("boatVoyage가 객체가 아니다");
    else {
      if (typeof bv.fromPortId !== "string" || typeof bv.toPortId !== "string")
        errors.push("boatVoyage.fromPortId/toPortId가 문자열이 아니다");
      if (!Array.isArray(bv.waypoints))
        errors.push("boatVoyage.waypoints가 배열이 아니다");
      for (const k of ["worldX", "worldZ", "heading"])
        if (!isNum(bv[k])) errors.push(`boatVoyage.${k}가 숫자가 아니다`);
    }
  }
  const rh = (data as Record<string, unknown>).riverHideouts;
  if (rh !== undefined && rh !== null && !isObj(rh))
    errors.push("riverHideouts가 객체가 아니다");
  // 주이야기 1막은 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (story sanitizeStoryState).
  const story = (data as Record<string, unknown>).story;
  if (story !== undefined && story !== null) {
    if (!isObj(story)) errors.push("story가 객체가 아니다");
    else {
      if (story.stage !== undefined && !isNum(story.stage))
        errors.push("story.stage가 숫자가 아니다");
      if (story.branch !== undefined && story.branch !== null &&
          typeof story.branch !== "string")
        errors.push("story.branch가 올바르지 않다");
      if (story.relations !== undefined && !isObj(story.relations))
        errors.push("story.relations가 객체가 아니다");
    }
  }
  // 자기 문파는 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (player-sect sanitizePlayerSect).
  const playerSect = (data as Record<string, unknown>).playerSect;
  if (playerSect !== undefined && playerSect !== null) {
    if (!isObj(playerSect)) errors.push("playerSect가 객체가 아니다");
    else {
      if (typeof playerSect.name !== "string")
        errors.push("playerSect.name이 문자열이 아니다");
      if (!["jeongpa", "sapa", "magyo", "neutral"].includes(playerSect.faction))
        errors.push("playerSect.faction이 올바르지 않다");
      if (!isObj(playerSect.residence))
        errors.push("playerSect.residence가 객체가 아니다");
      if (playerSect.disciples !== undefined &&
          !Array.isArray(playerSect.disciples))
        errors.push("playerSect.disciples가 배열이 아니다");
      if (playerSect.storage !== undefined &&
          !isObj(playerSect.storage))
        errors.push("playerSect.storage가 객체가 아니다");
    }
  }
  const lootDrops = (data as Record<string, unknown>).lootDrops;
  if (lootDrops !== undefined && !Array.isArray(lootDrops))
    errors.push("lootDrops가 배열이 아니다");
  return { ok: errors.length === 0, errors };
}

/** 시작 화면 "이어하기" 요약 문구 재료 (소속·날짜·장소 id). */
export function saveSummary(data: GameSaveData): { faction: string; day: number; locationId: string } {
  return {
    faction: data.faction,
    day: Math.floor(data.gameMin / 1440) + 1,
    locationId: data.locationId,
  };
}

/** 세이브 파일(JSON 텍스트) 파싱+검증. 깨진 파일은 이유와 함께 거부한다. */
export function parseSaveFile(text: string): { ok: boolean; data?: GameSaveData; errors: string[] } {
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { return { ok: false, errors: ["JSON 파일이 아니다"] }; }
  const v = validateGameSave(data);
  return v.ok ? { ok: true, data: data as GameSaveData, errors: [] }
              : { ok: false, errors: v.errors };
}

const FACTION_FILE_NAMES: Record<string, string> = {
  jeongpa: "정파", sapa: "사파", magyo: "마교", nangin: "낭인",
};

/** 내보내기 파일명: ganghohaeng-낭인-3일차-20261227-1321.json */
export function saveFileName(data: GameSaveData, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const faction = FACTION_FILE_NAMES[data.faction] ?? data.faction;
  return `ganghohaeng-${faction}-${saveSummary(data).day}일차-${stamp}.json`;
}
