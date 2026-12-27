import type { WorldState, Faction } from "./types.ts";
import { TIME_SCALE_DEFAULT, START_GAME_MINUTES } from "./time.ts";
import { FACTION_START_LOCATION } from "./worldmap.ts";
import { hubWorldPos, WORLD_SCALE } from "./geography.ts";
import { emptyMartial, sanitizeMartial } from "./martial.ts";
import { emptyAffiliation, sanitizeAffiliation } from "./sects.ts";
import { emptyBounty, sanitizeBounty } from "./crime.ts";
import { sanitizeOwnedHorse } from "./horse.ts";
import { emptyFrontline, sanitizeFrontline } from "./frontline.ts";
import { emptyHunting, sanitizeHunting } from "./wildlife.ts";

export const SCHEMA_VERSION = 1 as const;

/** 소속별 초기 평판 (Phase 1.5 시작 소속 선택). 프로토타입 index.html과 동일 수치. */
export const FACTION_START: Record<Faction, { standing: number; credit: number }> = {
  jeongpa: { standing: 30, credit: 10 },  // 정파 제자 → 소협
  sapa:    { standing: 5,  credit: 40 },  // 사파 → 무명소졸, 신용이 자산
  magyo:   { standing: -20, credit: 0 },  // 마교 → 이미 악한으로 불림
  nangin:  { standing: 15, credit: 20 },  // 낭인 → 무명소졸
};

export function createWorld(faction: Faction = "jeongpa", rngSeed = 12345): WorldState {
  return {
    schemaVersion: SCHEMA_VERSION,
    tick: 0,
    gameMinutes: START_GAME_MINUTES,
    timeScale: TIME_SCALE_DEFAULT,
    rngSeed,
    player: {
      id: "player_001",
      faction,
      position: { x: 0, y: 0, z: 0 },
      yaw: 0,
      hp: 100,
      maxHp: 100,
      qi: 80,
      lightnessEnergy: 100,
      reputation: { ...FACTION_START[faction] },
      wanted: { level: 0, heat: 0, disguised: false, seenTicksAgo: Number.MAX_SAFE_INTEGER },
      gold: 30,
      inventory: { dried_ration: 2, wound_powder: 1 },
      martial: emptyMartial(),
      affiliation: emptyAffiliation(),
      downed: false,
      internalInjuryTicks: 0,
      accusationCount: 0,
      meditating: false,
      satietyUntilGameMin: 0,
      drunkUntilGameMin: 0,
      horseRented: false,
      ownedHorse: null,
      mounted: false,
      dashT: 0, dashDirX: 0, dashDirZ: 1, dashCooldownT: 0,
    },
    npcs: [
      { id: "innkeeper_01", position: { x: 3, y: 0, z: -2 }, disposition: 20, memories: [], hp: 60, downed: false, dead: false },
      { id: "guard_01", position: { x: 20, y: 0, z: 10 }, disposition: 0, memories: [], hp: 90, downed: false, dead: false },
      { id: "beggar_02", position: { x: -6, y: 0, z: 4 }, disposition: 0, memories: [], hp: 50, downed: false, dead: false },
      { id: "waiter_01", position: { x: 1, y: 0, z: -4 }, disposition: 20, memories: [], hp: 50, downed: false, dead: false },
      { id: "merchant_01", position: { x: 4, y: 0, z: 12 }, disposition: 20, memories: [], hp: 55, downed: false, dead: false },
      { id: "bandit_01", role: "bandit", aggressor: true, position: { x: -14, y: 0, z: 16 }, disposition: -20, memories: [], hp: 55, downed: false, dead: false },
      { id: "sapa_01", role: "sapa", position: { x: 16.5, y: 0, z: 8.5 }, disposition: 0, memories: [], hp: 60, downed: false, dead: false },
    ],
    ledger: [],
    traces: [],
    quests: [],
    currentLocationId: FACTION_START_LOCATION[faction],
    travel: null,
    inWilderness: false,
    worldPosition: hubWorldPos(FACTION_START_LOCATION[faction]) ?? { x: 0, z: 0 },
    worldScale: WORLD_SCALE,
    wildernessOriginId: null,
    wildernessTravelMeters: 0,
    visitedLocationIds: [FACTION_START_LOCATION[faction]],
    accusation: null,
    bounty: emptyBounty(),
    frontline: emptyFrontline(START_GAME_MINUTES),
    hunting: emptyHunting(),
    nextEventSeq: 1,
  };
}

/** 세이브 직렬화. schemaVersion 포함 (conventions §5). */
export function serialize(state: WorldState): string {
  return JSON.stringify(state);
}

/** 세이브 역직렬화. 모르는 버전은 명시적으로 실패. */
export function deserialize(json: string): WorldState {
  const data = JSON.parse(json) as Partial<WorldState>;
  if (data.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`unsupported schemaVersion: ${String(data.schemaVersion)}`);
  }
  if (!data.player || !Array.isArray(data.npcs)) {
    throw new Error("invalid save data: missing player/npcs");
  }
  // 구 세이브 호환: Phase 2 후반 필드가 없으면 기본값으로 채운다
  const w = data as WorldState;
  w.gameMinutes ??= START_GAME_MINUTES;
  w.timeScale ??= TIME_SCALE_DEFAULT;
  w.quests ??= [];
  w.currentLocationId ??= "inn_village";
  w.travel ??= null;
  w.visitedLocationIds ??= [w.currentLocationId];
  w.player.maxHp ??= 100;
  w.player.inventory ??= {}; // 구 세이브 호환: 소지품 없으면 빈 인벤토리
  w.player.martial = sanitizeMartial(w.player.martial); // 구 세이브: 무공 없음
  w.player.affiliation = sanitizeAffiliation(w.player.affiliation); // 구 세이브: 무소속
  w.player.meditating ??= false;
  w.player.satietyUntilGameMin ??= 0;
  w.player.drunkUntilGameMin ??= 0;
  w.player.horseRented ??= false;
  w.player.ownedHorse = sanitizeOwnedHorse(w.player.ownedHorse); // 구 세이브: 소유 말 없음
  w.player.mounted ??= false;
  w.player.dashT ??= 0; w.player.dashDirX ??= 0; w.player.dashDirZ ??= 1; w.player.dashCooldownT ??= 0;
  w.inWilderness ??= false;
  w.worldPosition ??= hubWorldPos(w.currentLocationId) ?? { x: 0, z: 0 };
  // 월드 스케일 개편(90→360m/도): 구 세이브 월드 좌표를 새 스케일로 환산한다.
  if (w.worldScale !== WORLD_SCALE) {
    const ratio = WORLD_SCALE / (w.worldScale || 90);
    w.worldPosition = { x: w.worldPosition.x * ratio, z: w.worldPosition.z * ratio };
    w.worldScale = WORLD_SCALE;
  }
  w.wildernessOriginId ??= null;
  w.wildernessTravelMeters ??= 0;
  w.bounty = sanitizeBounty(w.bounty); // 구 세이브: 현상금 없음
  w.frontline = sanitizeFrontline(w.frontline, w.gameMinutes); // 구 세이브: 기본 전선
  w.hunting = sanitizeHunting(w.hunting, w.gameMinutes); // 구 세이브: 사냥 기록 없음
  return w;
}

/** 결정적 RNG (mulberry32). state.rngSeed를 전진시킨다. */
export function nextRandom(state: WorldState): number {
  let t = (state.rngSeed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
