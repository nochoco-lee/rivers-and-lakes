import type { WorldState, Faction } from "./types.ts";
import { TIME_SCALE_DEFAULT, START_GAME_MINUTES } from "./time.ts";
import { FACTION_START_LOCATION } from "./worldmap.ts";
import { hubWorldPos, WORLD_SCALE, HUB_SCALE } from "./geography.ts";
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
      { id: "innkeeper_01", position: { x: 4.2, y: 0, z: -2.8 }, disposition: 20, memories: [], hp: 60, downed: false, dead: false },
      { id: "guard_01", position: { x: 28, y: 0, z: 14 }, disposition: 0, memories: [], hp: 90, downed: false, dead: false },
      { id: "beggar_02", position: { x: -8.4, y: 0, z: 5.6 }, disposition: 0, memories: [], hp: 50, downed: false, dead: false },
      { id: "waiter_01", position: { x: 1.4, y: 0, z: -5.6 }, disposition: 20, memories: [], hp: 50, downed: false, dead: false },
      { id: "merchant_01", position: { x: 5.6, y: 0, z: 16.8 }, disposition: 20, memories: [], hp: 55, downed: false, dead: false },
      { id: "bandit_01", role: "bandit", aggressor: true, position: { x: -19.6, y: 0, z: 22.4 }, disposition: -20, memories: [], hp: 55, downed: false, dead: false },
      { id: "sapa_01", role: "sapa", position: { x: 23.1, y: 0, z: 11.9 }, disposition: 0, memories: [], hp: 60, downed: false, dead: false },
    ],
    ledger: [],
    traces: [],
    quests: [],
    currentLocationId: FACTION_START_LOCATION[faction],
    travel: null,
    inWilderness: false,
    worldPosition: hubWorldPos(FACTION_START_LOCATION[faction]) ?? { x: 0, z: 0 },
    worldScale: WORLD_SCALE,
    hubScale: HUB_SCALE,
    wildernessOriginId: null,
    wildernessTravelMeters: 0,
    wildernessOriginArmed: false,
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
  // 월드 스케일 개편(90→360→504→1008m/도): 구 세이브 월드 좌표를 새 스케일로 환산한다.
  if (w.worldScale !== WORLD_SCALE) {
    const ratio = WORLD_SCALE / (w.worldScale || 90);
    w.worldPosition = { x: w.worldPosition.x * ratio, z: w.worldPosition.z * ratio };
    w.worldScale = WORLD_SCALE;
  }
  // 거점·건물 2.8배 확대(2026-12-28 1.4 → 2026-12-29 2.8): 구 세이브(hubScale 없음=1,
  // 1.4배 시절 세이브 포함)의 거점 로컬 좌표(플레이어·NPC·흔적)를 같은 비율로
  // 옮겨 같은 자리에 이어진다.
  if (w.hubScale !== HUB_SCALE) {
    const ratio = HUB_SCALE / (w.hubScale || 1);
    if (!w.inWilderness && w.player.position) {
      w.player.position.x *= ratio; w.player.position.z *= ratio;
    }
    for (const n of w.npcs || []) if (n.position) {
      n.position.x *= ratio; n.position.z *= ratio;
    }
    for (const t of w.traces || []) if (t.position) {
      t.position.x *= ratio; t.position.z *= ratio;
    }
    w.hubScale = HUB_SCALE;
  }
  w.wildernessOriginId ??= null;
  w.wildernessTravelMeters ??= 0;
  w.wildernessOriginArmed ??= false;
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
