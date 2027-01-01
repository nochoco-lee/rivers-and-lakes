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
  /** 거점·건물 스케일. 구버전 세이브에는 없을 수 있다 (없으면 1로 보고 로컬 좌표 환산). */
  hubScale?: number;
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
  /** 상점별 재고·흥정 기록 shopKey->record (core/economy.ts ShopState). 구버전에는 없을 수 있다. */
  shops?: unknown;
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
  /** 표시 설정 {nearbyHubGuide} (core/display.ts). 구버전에는 없을 수 있다. */
  display?: unknown;
  /** 산문 출입 허락 hubId->permit (core/sect-access.ts). 구버전에는 없을 수 있다. */
  sectVisits?: unknown;
  /** 사파 거점 징수 기록 hubId->record (core/levy.ts). 구버전에는 없을 수 있다. */
  levies?: unknown;
  /** 사파 조직 장물 장부·금고 hubId->record (core/org-vault.ts). 구버전에는 없을 수 있다. */
  orgVaults?: unknown;
  /** 금기 흔적 정화 기록 (core/taboo-aftermath.ts). 구버전에는 없을 수 있다. */
  tabooPurification?: unknown;
  /** 정파 토벌대 소집 기록 (core/taboo-aftermath.ts). 구버전에는 없을 수 있다. */
  tabooPursuit?: unknown;
  /** 빌린 객잔 방 (core/meditation.ts InnRoom). 구버전에는 없을 수 있다. */
  innRoom?: unknown;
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
  /** 접경 전선 상태 (core/frontline.ts FrontState). 구버전에는 없을 수 있다. */
  frontline?: unknown;
  /** 산짐승 사냥 기록 (core/wildlife.ts HuntingState). 구버전에는 없을 수 있다. */
  hunting?: unknown;
  /** 개방 정보망 쿨다운 (core/info-network.ts). 구버전에는 없을 수 있다. */
  infoNetwork?: unknown;
  /** 연무대 파일럿: 목인항 수련·친선 비무 기록 (game/arena-rules.js 규칙). 구버전에는 없을 수 있다. */
  arena?: unknown;
  /** 거점 생활키트: 약초·조제·차·바둑·골동품·만두 기록 (game/courtyard-rules.js 규칙). 구버전에는 없을 수 있다. */
  courtyard?: unknown;
  /** 반복 쓰러짐 기록 (core/down-recovery.ts). 구버전에는 없을 수 있다. */
  downRecovery?: unknown;
  npcLife?: unknown;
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
  if (data.hubScale !== undefined && (!isNum(data.hubScale) || data.hubScale <= 0))
    errors.push("hubScale가 올바르지 않다");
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
      const m = data.martial as { learned?: unknown; active?: unknown;
        focus?: unknown; libraryCd?: unknown };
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
      for (const k of ["xp", "lastGameMin", "hpBonus", "baseMaxHp"] as const)
        if (rec.martial[k] !== undefined &&
            (!isNum(rec.martial[k]) || (rec.martial[k] as number) < 0))
          errors.push(`npcPersist.${id}.martial.${k}가 올바르지 않다`);
      if (!isNum(rec.martial.xp))
        errors.push(`npcPersist.${id}.martial.xp가 올바르지 않다`);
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
  // 표시 설정도 구버전 세이브에 없을 수 있다. 있으면 모양만 검증하고,
  // 깨진 값은 적용 시점에 정리한다 (display sanitizeDisplaySettings).
  if (data.display !== undefined) {
    if (!isObj(data.display)) errors.push("display가 객체가 아니다");
    else {
      const d = data.display as { nearbyHubGuide?: unknown; rev?: unknown };
      if (d.nearbyHubGuide !== undefined &&
          typeof d.nearbyHubGuide !== "boolean")
        errors.push("display.nearbyHubGuide가 불리언이 아니다");
      if (d.rev !== undefined && typeof d.rev !== "number")
        errors.push("display.rev가 숫자가 아니다");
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
  // 접경 전선은 구버전 세이브에 없을 수 있다 (frontline sanitizeFrontline).
  const frontline = (data as Record<string, unknown>).frontline;
  if (frontline !== undefined && frontline !== null) {
    if (!isObj(frontline)) errors.push("frontline이 객체가 아니다");
    else {
      if (frontline.balance !== undefined && !isNum(frontline.balance))
        errors.push("frontline.balance가 숫자가 아니다");
      if (frontline.supply !== undefined && !isNum(frontline.supply))
        errors.push("frontline.supply가 숫자가 아니다");
      if (frontline.control !== undefined && !isObj(frontline.control))
        errors.push("frontline.control이 객체가 아니다");
      if (frontline.log !== undefined && !Array.isArray(frontline.log))
        errors.push("frontline.log가 배열이 아니다");
    }
  }
  // 사냥 기록은 구버전 세이브에 없을 수 있다 (wildlife sanitizeHunting).
  const hunting = (data as Record<string, unknown>).hunting;
  if (hunting !== undefined && hunting !== null) {
    if (!isObj(hunting)) errors.push("hunting이 객체가 아니다");
    else {
      if (hunting.kills !== undefined && !isObj(hunting.kills))
        errors.push("hunting.kills가 객체가 아니다");
      if (hunting.harvested !== undefined && !isNum(hunting.harvested))
        errors.push("hunting.harvested가 숫자가 아니다");
      if (hunting.depleted !== undefined && !isObj(hunting.depleted))
        errors.push("hunting.depleted가 객체가 아니다");
    }
  }
  // 반복 쓰러짐 기록은 구버전 세이브에 없을 수 있다 (sanitizeDownRecovery).
  const downRecovery = (data as Record<string, unknown>).downRecovery;
  if (downRecovery !== undefined && downRecovery !== null) {
    if (!isObj(downRecovery)) errors.push("downRecovery가 객체가 아니다");
    else if (downRecovery.downs !== undefined &&
        (!Array.isArray(downRecovery.downs) ||
         downRecovery.downs.some((t) => !isNum(t) || t < 0)))
      errors.push("downRecovery.downs가 올바르지 않다");
  }
  // 개방 정보망 쿨다운은 구버전 세이브에 없을 수 있다 (sanitizeInfoNetwork).
  const npcLife = (data as Record<string, unknown>).npcLife;
  if (npcLife !== undefined && npcLife !== null) {
    if (!isObj(npcLife)) errors.push("npcLife가 객체가 아니다");
    else {
      if ((npcLife as any).records !== undefined && !isObj((npcLife as any).records))
        errors.push("npcLife.records가 객체가 아니다");
      if ((npcLife as any).wanted !== undefined && !isObj((npcLife as any).wanted))
        errors.push("npcLife.wanted가 객체가 아니다");
    }
  }
  const infoNetwork = (data as Record<string, unknown>).infoNetwork;
  if (infoNetwork !== undefined && infoNetwork !== null) {
    if (!isObj(infoNetwork)) errors.push("infoNetwork가 객체가 아니다");
    else {
      if (infoNetwork.lastByTopic !== undefined &&
          !isObj(infoNetwork.lastByTopic))
        errors.push("infoNetwork.lastByTopic이 객체가 아니다");
      else if (isObj(infoNetwork.lastByTopic))
        for (const [topic, v] of Object.entries(infoNetwork.lastByTopic))
          if (!isNum(v) || v < 0)
            errors.push(`infoNetwork.lastByTopic.${topic}가 올바르지 않다`);
      if (infoNetwork.heardCount !== undefined &&
          (!isNum(infoNetwork.heardCount) || infoNetwork.heardCount < 0))
        errors.push("infoNetwork.heardCount가 올바르지 않다");
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * 깨진 세이브 복구 (2026-12-27 피드백: 저장 후 이어하기가 안 나옴).
 * 검증에서 거부되던 세이브를 통째로 버리지 않고, 깨진 필드만 기본값으로
 * 되돌려 살린다. 객체가 아니거나 미래 schemaVersion이면 복구 불가(null).
 * 게임 src/game/save.js repairGameSave 미러.
 */
export function repairGameSave(data: unknown):
    { data: GameSaveData; repairs: string[] } | null {
  if (!isObj(data)) return null;
  if (isNum(data.schemaVersion) && data.schemaVersion > SAVE_SCHEMA_VERSION)
    return null; // 미래 버전은 함부로 건드리지 않는다
  const repairs = [];
  const fix = (label: string, fn: () => void) => { fn(); repairs.push(label); };
  const d = JSON.parse(JSON.stringify(data)) as Record<string, any>;
  if (d.schemaVersion !== SAVE_SCHEMA_VERSION)
    fix("schemaVersion", () => { d.schemaVersion = SAVE_SCHEMA_VERSION; });
  if (!SAVE_FACTIONS.includes(d.faction))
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
           d.martial.active.some((id: unknown) => typeof id !== "string")))
        fix("martial.active", () => {
          d.martial.active = Array.isArray(d.martial.active)
            ? d.martial.active.filter(
                (id: unknown) => typeof id === "string").slice(0, 3)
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
  const dropIf = (k: string, bad: (v: any) => boolean) => { if (d[k] !== undefined && bad(d[k])) fix(k, () => { delete d[k]; }); };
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
  dropIf("downRecovery", (v: any) => v !== null && (!isObj(v) ||
    (v.downs !== undefined && (!Array.isArray(v.downs) ||
      v.downs.some((t: unknown) => !isNum(t) || t < 0)))));
  dropIf("npcLife", (v: any) => v !== null && (!isObj(v) ||
    (v.records !== undefined && !isObj(v.records)) ||
    (v.wanted !== undefined && !isObj(v.wanted))));
  dropIf("infoNetwork", (v) => v !== null && (!isObj(v) ||
    (v.lastByTopic !== undefined && (!isObj(v.lastByTopic) ||
      Object.values(v.lastByTopic).some((x) => !isNum(x) || x < 0))) ||
    (v.heardCount !== undefined && (!isNum(v.heardCount) || v.heardCount < 0))));
  return validateGameSave(d).ok ? { data: d, repairs } : null;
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
  if (v.ok) return { ok: true, data: data as GameSaveData, errors: [] };
  const repaired = repairGameSave(data); // 깨진 필드만 고쳐 살린다
  return repaired ? { ok: true, data: repaired.data, errors: [] }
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
