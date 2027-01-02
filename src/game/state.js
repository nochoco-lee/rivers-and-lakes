// state.js — 전역 시뮬레이션 상태 S와 재할당 참조 M
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { titleFor } from "./rules.js";
import { toast } from "./ui.js";
import { DEFAULT_WEAPON_SLOTS, sanitizeWeaponSlots, withWeaponEquipped, withWeaponUnequipped } from "./weapon-slots.js";
import { QI_MAX_BASE, effMaxHpFor, effMaxQiFor, fatigueCapPercent, fatigueScale, isFatigued, isRestBuffActive } from "./vitality-rules.js";

// ---------- 상태 ----------
// M: 모듈 경계를 넘어 재할당되는 참조 모음. ESM import 바인딩은 읽기 전용이라
// 재할당이 필요한 전역은 여기에 속성으로 둔다 (chunkGroup, 거점 NPC 참조 등).
export const M = {
  chunkGroup: null, // 현재 거점 청크 (한 번에 하나만 렌더링, 이동 시 dispose)
  innkeeper: undefined, merchant: undefined, hero: undefined,
  bandit: undefined, brother: undefined, innRoof: [], denRoof: [],
  buildingSigns: [], // 실내 진입 시 숨기는 외부 간판·등롱 그룹 {minX..maxZ, topY, group}
  compassLastAt: -1e9, mapDragMoved: false, lastTitle: null, // S 정의 후 초기화
  plumClimbFx: null,   // 소림 매화장 등반 코스 동적 메시(진행 링·승종·깃발·비컨) — 거점 청크 런타임
  plumClimbCourse: null, // 전 거점 매화장 실제 코스 월드 좌표 { hubId, cx, cz, baseY, poles, bell, safeRadius }
  archeryRange: null, // 궁도 사대·과녁 월드 좌표 (courtyard-kits.js 등록, 거점 청크 런타임)
  herbGarden: null,  // 약초밭 미니게임 마당 { hubId, cx, cz, by, beds, slots, herbGame } — 거점 청크 런타임
  herbGameFx: null,  // 약초밭 솟음·채집 동적 메시(약초·링·버스트) — 거점 청크 런타임
  realmPreview: null, // ?test=1 경지 미리보기 { axesOverride } — 테스트 전용, 세이브에 남지 않는다
  fishingFx: null,   // 항주 낚시 파일럿 동적 메시(소용돌이·만년화리 도약·낚싯대/줄/찌·연꽃 파문 링) — 거점 청크 런타임
};
export const S = {
  tick: 0, started: false, faction: "nangin", debt: 0, // debt: 객잔에 진 배상 빚
  gameMin: 9 * 60, timeScale: 6, // 1일차 09:00 시작, 기본 6배속 (하루=실제 4시간)
  player: {
    pos: new THREE.Vector3(0, 0, 15), vy: 0, yaw: Math.PI, hp: 100, maxHp: 100,
    energy: 100, maxEnergy: 100, energyRegenBonus: 0, // 기력: 경공 주 소모·빠른 자동 회복. 상한은 경공 무공 성장으로 오른다 (martial.js)
    // 로드맵 24절(2027-01-02): 기력(energy) ↔ 내공(qi) 분리 · 피로도(fatigue 0~100) · 숙면 버프
    qi: QI_MAX_BASE, maxQi: QI_MAX_BASE, qiRegenBonus: 0, // 내공: 무공 초식·운기조식. 상한/회복은 내공 무공 성장으로 오른다
    fatigue: 0, restBuffUntil: 0, // 피로도(상한 감소) · 숙면 버프 만료 게임 분
    qiEmptyToastT: 0, // 경공 중 내공이 바닥났다는 안내 토스트 재표시 쿨다운(초, 세이브 제외)
    weaponBuffUntil: 0, attackBonus: 0, attackSpeedFactor: 1, dashCostFactor: 1, // 검 벼리기·숫돌 임시 공격력 +10 종료 게임 분
    gold: 30, standing: 15, credit: 20,
    heat: 0, disguised: false, armed: false, // 무장 상태 (armed.js): 비무장이면 공격 불가
    weapon: "sword", weaponDrawn: false, // 주무기(활성 무기 종류)와 발도 여부 — armed 와 정합 유지 (weapon-slots.js)
    attackCd: 0, swingT: 0, hurtT: 0,
    techniqueCd: 0, guardT: 0, guardFactor: 1, dashSpeedFactor: 1, // 초식 일시 상태 (세이브 제외)
    dashT: 0, dashDirX: 0, dashDirZ: 1, dashCooldownT: 0, slideToastT: 0,
    dashHold: false, leapCharging: false, leapChargeT: 0, // 누르는 경공·모으기 도약 (#5068, 세이브 제외)
    downed: false, downT: 0, injuryT: 0, accusationCount: 0,
    sinkT: 0, waterGateToastT: 0, // 항주 운하: 답수무흔 없이 물에 들어갔을 때 가라앉는 시간·안내 토스트 쿨다운 (세이브 제외)
    recoverGraceT: 0, downRelocate: false, // 회복 유예·반복 쓰러짐 안전 이동 (down-recovery.js)
    meditating: false, satietyUntil: 0, drunkUntil: 0,
  },
  npcs: [], tables: [], chest: null, hero: null, banditEvent: null,
  // 주무기 2슬롯 (weapon-slots.js): 허리 = sword|dao|null, 등 = staff|null. 구버전 세이브는 기본값(허리 검)
  weaponSlots: { ...DEFAULT_WEAPON_SLOTS },
  rumorTimer: 0, eventSeq: 0,
  ledger: [], traces: [], accusation: null, duel: null, revenge: null,
  quests: { bandit_hunt: null, delivery: null },
  cityQuests: {},     // 퀘스트 풀 인스턴스 진행도 {instanceId: {state,stage,count,opened,def}}
  questCooldowns: {}, // "templateId@hubId" -> 다시 제안 가능한 gameMin
  questSeed: 20261227, // 퀘스트 가용성 결정적 시드 (시점 구간마다 목록이 바뀐다)
  openBuildings: [],  // 현재 거점의 열린 건물 {sign,facility,minX..maxZ,roofMeshes,group}
  doorZones: [],      // NPC 문틈 통과 구역 (열린 건물 문 구멍 월드 AABB, wall-clearance.js)
  closedHalls: [],    // 닫힌 건물 통짜 충돌체 AABB {minX..maxZ} (NPC 벽 여유 판정)
  collectibles: [],   // 퀘스트 수집물 소품 {tag,label,x,z,group,taken}
  lodGroups: [],      // 거리 LOD 대상 그룹 {group,x,z} (큰 도시 성능, hub-chunk)
  currentZone: null,  // 플레이어가 속한 구역 (HUD 표시)
  locationId: "inn_village", visited: [], // 현재 거점 청크 / 방문 기록
  bounds: { minX: -26, maxX: 26, minZ: -24, maxZ: 26 },
  npcPersist: {}, innPersist: null, // 거점을 떠났다 돌아와도 NPC/객잔 상태 유지
  mapOpen: false, menuOpen: false, travel: null, fogTint: null, // menuOpen: 대화 메뉴 중 시뮬 정지
  // 방향 이동 개편: 지도 선택 이동 폐기. 거점 경계를 걸어 나가면 야외 청크 스트리밍.
  wilderness: null, // {originId, worldX, worldZ, travelMeters, eventAtMeters, eventWaiting}
  hubBaseY: 0, // 현재 거점 지면 기준 고도 (실지리 축척)
  boatVoyage: null, // 배 항해 상태 (river.js, 직렬화 가능). anchored면 수채 앞 정박
  riverHideouts: {}, // 드러난 수채 {key: {x, z, revealed, looted}} (월드 좌표)
  // 역참 대여 / 탑승 / 소유 말 (horse.js, 세이브 포함). pos는 말 메시 런타임 위치.
  horse: { rented: false, mounted: false, owned: null,
    pos: { x: 0, z: 0, yaw: 0, visible: false } },
  // 문파/세력 적대 반응 (docs/sect-hostility.md, 코어 hostility.ts 미러)
  sectAlert: null,   // 현재 거점 경계 {locationId, stage, warnT, warnDistToCenter, announced, elderSpawned}
  roadEvents: [],    // 야외 길 위 사건 (표행·녹림·기연, 월드 좌표로 지속)
  roadEventSeq: 0,
  inventory: { dried_ration: 2, wound_powder: 1 }, // 소지품 itemId->개수 (economy.js, 세이브 포함)
  shops: {},         // 상점별 재고·흥정 기록 shopKey->record (economy.js, 세이브 포함)
  martial: { learned: {}, active: [], focus: null, teacherCd: {}, permissions: [], libraryCd: {} }, // 무공 성장·운용 슬롯 3개·장서각 쿨다운 (martial.js, 세이브 포함)
  // 문파 소속·출신 (sects.js, 세이브 포함): originId는 평생 기록, sectId는 현재 소속
  affiliation: { originId: null, sectId: null, contribution: 0, joinedAtGameMin: null, former: [] },
  roadsideSites: [], // 현재 야외 청크에 선 길가 객잔 부지 (런타임, 청크에서 파생)
  roadsideInns: {},  // siteId -> {rumorDay, errandDoneDay} (세이브 포함)
  roadsideErrand: null, // 진행 중 길가 객잔 간단 의뢰 (세이브 포함)
  sectVisits: {},    // hubId -> 산문 출입 허락 {purpose, grantedAtGameMin, expiresAtGameMin} (sect-access.js, 세이브 포함)
  levies: {},        // hubId -> 징수 기록 {paidUntilGameMin,lastPaidDay,quoteGold,...} (levy.js, 세이브 포함)
  orgVaults: {},     // hubId -> 사파 조직 장물 장부·금고 (org-vault.js, 세이브 포함)
  tabooPurification: null, // 금기 흔적 정화 기록 (taboo-aftermath.js, 세이브 포함)
  tabooPursuit: null,      // 정파 토벌대 소집·해결 기록 (taboo-aftermath.js, 세이브 포함)
  sectGrudges: {},   // locationId -> 원한 수치 (문파 내 살인 등, 게임 시간으로 식는다)
  factionGrudges: {}, // 진영(jeongpa/sapa/magyo/seoe) -> 소문으로 퍼진 원한
  weather: null,     // 날씨 상태 {kind,intensity,since/untilGameMin,seed,regionKey} (weather.js, 세이브 포함)
  magyo: null,       // 마교 서열전·하극상·교내 의뢰 상태 (magyo.js, 세이브 포함. null이면 기본값)
  bounty: null,      // 현상금 장부 (crime.js, 세이브 포함. null이면 빈 장부)
  story: null,       // 주이야기 1막 상태 (story.js, 세이브 포함. null이면 새 1막)
  lootDrops: [],     // 전리품 드롭 (loot.js, 세이브 포함)
  ride: null,        // 표행 동승/역참 마차 {kind,eventId,destHubId,fare} (road-events.js, 세이브 포함)
  worldNews: [],     // 길 소식 (NPC끼리 사건, 거리만큼 늦게 도착. 세이브 포함)
  factionTrends: null, // 세력 동향 {jeongpa,sapa,magyo} (null이면 보통, 세이브 포함)
  playerSect: null,  // 자기 문파 창설·거처/재산 (player-sect.js, 세이브 포함. null이면 없음)
  frontline: null,   // 접경 전선 세력도·장악 (frontline.js, 세이브 포함. null이면 기본 전선)
  hunting: null,     // 산짐승 사냥 기록·고갈 일대 (wildlife.js, 세이브 포함. null이면 빈 기록)
  infoNetwork: null, // 개방 정보망 주제별 쿨다운·들은 횟수 (info-network.js, 세이브 포함)
  arena: null,       // 연무대 파일럿: 목인항 수련·친선 비무 기록 (arena-rules.js, 세이브 포함)
  courtyard: null,   // 거점 생활키트: 약초 채집·조제·차·바둑·골동품·만두 기록 (courtyard-rules.js, 세이브 포함)
  plumClimb: null,   // 전 거점 매화장 실제 진행 런타임 { active, elapsedMs, current, reached, via } (세이브 제외)
  archeryGame: null, // 궁도 실제 사격 진행 { active, hubId, shots, elapsedSec } (세이브 제외)
  dummyTraining: null, // 목인항 실제 타격 수련 { active, hubId, hits, needed, artId, points } (세이브 제외)
  plumClimbGateT: 0, // 매화장 "아직 거리가 닿지 않는다" 순수 물리 안내 토스트 쿨다운(초)
  herbGame: null,    // 소림 약초밭 솟음·채집 진행 런타임 (herb-gathering.js) — 세이브 제외
  fishing: null,     // 항주 답수무흔·만년화리 낚시 진행 런타임 (fishing-rules.js) — 세이브 제외
  waterWalk: null,   // 답수무흔으로 수면을 밟는 중인가 { on, x, z, energy } — 시각 연출(연꽃 파문)용 (세이브 제외)
  downRecovery: null, // 반복 쓰러짐 기록 {downs:[gameMin]} (down-recovery.js, 세이브 포함. null이면 빈 기록)
  npcLife: null, // NPC 생애 기록·수배범 명부 (npc-life.js, 세이브 포함. null이면 빈 기록)
  vistaBook: {}, // 강호 명승 화첩 { [pointId]: { discoveredAtGameMin, visits } } (vista-core.js, 세이브 포함)
};
export const isSatiated = () => S.gameMin < S.player.satietyUntil;
export const isDrunk = () => S.gameMin < S.player.drunkUntil;
/** 유효 최대 체력 = (maxHp + 배부름 20) × 피로 상한 배율 (vitality-rules.js). */
export const effMaxHp = () => effMaxHpFor({ maxHp: S.player.maxHp, satiated: isSatiated(), fatigue: S.player.fatigue });
/** 유효 최대 내공 = maxQi × 피로 상한 배율. */
export const effMaxQi = () => effMaxQiFor({ maxQi: S.player.maxQi || QI_MAX_BASE, fatigue: S.player.fatigue });
/** 지금 피로도가 유효 상한을 얼마나 줄였는가 (0~1 잠금 비율, HUD 어두운 영역). */
export const fatigueLockFraction = () => 1 - fatigueScale(S.player.fatigue);
export const fatigueCapPct = () => fatigueCapPercent(S.player.fatigue);
export const isRestBuffed = () => isRestBuffActive(S.player.restBuffUntil, S.gameMin);
export const isPlayerFatigued = () => isFatigued(S.player.fatigue);
export function checkTitleChange() {
  const t = titleFor(S.player.standing);
  if (t !== M.lastTitle) {
    M.lastTitle = t;
    toast(`🏮 강호에 '${t}'의 이름이 오르내리기 시작했다`, 3400);
  }
}

M.lastTitle = titleFor(S.player.standing);

// ---------- 주무기 슬롯 변경 헬퍼 (초식 자동 발도·납도 / 테스트 / 추후 행낭 UI 연결용) ----------
/** 슬롯에 무기를 장착한다(같은 슬롯의 기존 무기는 교체, 다른 슬롯은 유지). */
export function equipWeaponSlot(weapon) {
  S.weaponSlots = withWeaponEquipped(S.weaponSlots, weapon);
  return S.weaponSlots;
}
/** 슬롯에서 무기를 뺀다. */
export function unequipWeaponSlot(weapon) {
  S.weaponSlots = withWeaponUnequipped(S.weaponSlots, weapon);
  return S.weaponSlots;
}
/** 슬롯 전체를 정리해 설정한다(허리엔 검·도만, 등엔 봉만 통과). */
export function setWeaponSlots(slots) {
  S.weaponSlots = sanitizeWeaponSlots(slots);
  return S.weaponSlots;
}

