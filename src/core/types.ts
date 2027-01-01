// 엔진 독립 코어 타입. 렌더링 라이브러리 import 금지 (docs/conventions.md).

export type Faction = "jeongpa" | "sapa" | "magyo" | "nangin"; // 낭인=독자 노선

export interface Vec3 { x: number; y: number; z: number }

export interface Reputation {
  // Phase 2: 명성·악명은 단일 평판 축. -100(대마두)~+100(명숙).
  standing: number;
  credit: number;  // 신용 (사파 거래 평가, 별도 축 유지)
}

export interface Wanted {
  // Phase 1.5: 관졸 즉시 출동/수배 별 폐기. heat는 "관아·무림맹 주목도"로 재해석되며
  // UI에 별로 표시하지 않는다. 즉각적 결과는 평판(명성/악명/신용)과 소문이다.
  level: number;        // 주목도 단계 0~3 (내부 판정용)
  heat: number;         // 누적 주목도. 임계값으로 level 산출
  disguised: boolean;   // 위장 중이면 목격 인식률 감소
  seenTicksAgo: number; // 마지막 목격 이후 틱. 길어지면 heat 감소
}

export interface PlayerState {
  id: string;
  faction: Faction;
  position: Vec3;
  yaw: number; // 라디안, Y축 회전. 전방 -Z
  hp: number;
  maxHp: number; // 기본 최대 체력. 포만감 버프 시 effectiveMaxHp가 +20
  qi: number;    // 내공
  lightnessEnergy: number; // 경공 에너지 0~100
  reputation: Reputation;
  wanted: Wanted;
  gold: number;
  inventory: Record<string, number>; // 소지품 itemId->개수 (core/economy.ts)
  martial: import("./martial.ts").MartialState; // 무공 성장 (core/martial.ts)
  affiliation: import("./sects.ts").AffiliationState; // 문파 소속·출신 (core/sects.ts)
  downed: boolean;            // 행동불능(중상). 부활이 아니다 (docs/death-and-revenge.md)
  downCause?: string | null;  // 쓰러진 원인. 전투 패배만 평판 하락 (down-recovery.ts)
  internalInjuryTicks: number; // 내상 남은 틱 (이동/공격 저하)
  accusationCount: number;     // 누적 지목 횟수 (반복 지목 시 소명 회복량 감소)
  meditating: boolean;         // 운기조식 중. 체력 빠른 회복, 무방비 (피격 시 내상)
  satietyUntilGameMin: number; // 포만감 버프 종료 게임 분 (식사)
  drunkUntilGameMin: number;   // 취기 디버프 종료 게임 분 (술)
  horseRented: boolean;        // 역참에서 빌린 말이 있는가
  ownedHorse: import("./horse.ts").OwnedHorse | null; // 소유 말 (core/horse.ts, 구 세이브는 null)
  mounted: boolean;            // 말에 타고 있는가 (대여 2.6배, 소유 말은 품종·숙련별)
  dashT: number;               // 경공 대시 남은 시간 초 (lightness.ts)
  dashDirX: number;            // 경공 대시 방향
  dashDirZ: number;
  dashCooldownT: number;       // 경공 대시 쿨다운 남은 시간 초
}

export type CrimeType =
  | "TABLE_BROKEN"   // 객잔 난동 (탁자 파손)
  | "VANDALISM"      // 기물파손 (간판·문짝·노점)
  | "PICKPOCKET"     // 소매치기
  | "THEFT"          // 절도 (상자·보따리)
  | "SHOPLIFTING"    // 상점 물건 훔치기
  | "TRESPASS"       // 무단침입 (산문 핵심 구역·밤 닫힌 상점)
  | "EXTORTION"      // 협박·강탈
  | "ASSAULT"        // 폭행
  | "KILLING";       // 살인

export interface MemoryEvent {
  eventId: string;
  type: CrimeType;
  witnessedAtTick: number;
  spreadTo: string[]; // 소문이 전파된 NPC id
}

export interface NpcState {
  id: string;
  role?: string;       // bandit/revenge/martial/sapa/commoner 등. 악당 판정에 사용
  job?: string;        // story_foe(주이야기 살수) 등. 악당 판정에 사용
  aggressor?: boolean; // 먼저 플레이어를 공격/행패 부린 자 (정당방위·토벌 대상)
  position: Vec3;
  disposition: number; // 플레이어에 대한 호감도 -100~100
  memories: MemoryEvent[];
  hp: number;
  downed: boolean; // 행동불능. 확인 사살 전까지 죽지 않는다
  dead: boolean;   // 확인 사살 시 영구 사망
}

/** 은원 장부 항목. 플레이어·NPC 공통 구조 (멀티 확장 대비, conventions 원칙). */
export interface LedgerEntry {
  id: string;
  subjectId: string; // 은혜/원한을 진 쪽 (갚아야 하는 쪽)
  targetId: string;  // 은혜를 베풀었거나 피해를 입은 쪽
  kind: "gratitude" | "grudge";
  amount: number;    // 크기 (복수/보은 트리거 판정)
  reason: string;
  createdTick: number;
  createdGameMin: number;
  settled: boolean;
  revengeDueGameMin: number | null; // 복수자 도래 예정 게임 분 (원한 임계 도달 시 설정, 며칠 뒤)
  revengeWarned: boolean;           // 도래 하루 전 예고 소문이 퍼졌는가
}

/** 악행 흔적. 목격자가 없어도 남고, 조사 후 지목될 수 있다 (docs/evidence-investigation.md). */
export interface Trace {
  id: string;
  crime: CrimeType;
  position: Vec3;
  createdTick: number;
  createdGameMin: number;
  resolveGameMin: number; // 조사 결론 게임 분 (사건 규모별 게임 시간 3일~2주)
  expiresGameMin: number; // 흔적 소멸 게임 분 (물증 며칠, 정황/무공 흔적 1~2주)
  clarity: number;     // 0~1. 무공 흔적이 선명할수록 높다 (결정적 증거 >= 0.85)
  disguised: boolean;
  resolved: boolean;
  identified: boolean;
}

/** 조사 진행 단계. 점소이 정보 거래로 확인 가능. */
export type InvestigationStage = "수소문 중" | "용의자 좁혀짐" | "결론";

/** 객잔 의뢰 (docs/quests.md). 플레이어·NPC 공통 구조로 멀티 확장 대비. */
export type QuestKind = "bandit_hunt" | "delivery";
export interface Quest {
  id: string;
  kind: QuestKind;
  giverId: string;
  state: "active" | "done" | "abandoned";
  acceptedGameMin: number;
  opened: boolean; // 배달 보따리를 열어봤는가 (신용 하락, 보상 감소)
}

/** 지목 상태. 소명으로 평판 일부 회복 가능. */
export interface Accusation {
  crime: CrimeType;
  standingLoss: number;
  tick: number;
}

/** 월드맵 거점 (Phase 3 1차, data/worldmap.json). 좌표는 실제 지리 대략 반영·축소. */
export type LocationKind = "village" | "sect" | "magyo" | "sapa" | "city" | "seoe" | "border"; // border=접경 거점 (혈운관 전초·황사진 시장)
export interface WorldLocation {
  id: string;
  name: string;
  region: string;
  faction: Faction | "neutral" | "seoe";
  kind: LocationKind;
  template: string; // 렌더러 거점 템플릿 (mountain_sect/city/dock 등)
  mapX: number;     // 지도 좌표 0~100 (서→동)
  mapY: number;     // 지도 좌표 0~100 (북→남)
  desc: string;
  travelPoint: { x: number; z: number }; // 거점 내 출발/도착 지점 (산문·성문·나루터)
  startSpawn?: { x: number; z: number }; // 소속 시작 시 스폰 (예: 화산 정상)
  npcs: { name: string; role: string; line: string }[];
}
export interface WorldRoute { from: string; to: string; hours: number } // 이동 게임 시간(시간)
export type TravelEventKind = "ambush" | "toll" | "injured"; // 매복/통행료/부상자
/** 길 구간 지형 타입. 축약된 직접 이동 구간의 절차 생성 팔레트를 정한다. */
export type TravelTerrain = "plain" | "mountain" | "water" | "jungle" | "snow" | "desert";
/**
 * 거점 간 직접 이동 여정 (2026-12-26 수정: 스킵 진행 바 폐기).
 * 지도에서 목적지를 고르면 축약된 길 구간을 실제로 이동한다. 게임 시간은
 * 진행률에 비례해 소모되고, 사건 지점에서 멈춰 선택/전투가 벌어진다.
 */
export interface TravelJourney {
  fromLocationId: string;
  toLocationId: string;
  path: string[];
  totalHours: number;      // 소모될 게임 시간(시간)
  roadLength: number;      // 축약된 길 구간 길이(m). 기마 이동 기준 실제 30~90초
  terrain: TravelTerrain;
  progress: number;        // 0~1
  appliedGameMin: number;  // 이미 반영한 게임 시간(분). 진행률 비례 소모용
  event: TravelEventKind | null;
  eventAtProgress: number | null;
  eventDone: boolean;
}

export interface WorldState {
  schemaVersion: 1;
  tick: number;
  gameMinutes: number; // 누적 게임 시간(분). 변환은 src/core/time.ts 한 곳에서 관리
  timeScale: number;   // 배속 설정값. 기본 6 (하루=실제 4시간)
  rngSeed: number;
  player: PlayerState;
  npcs: NpcState[];
  ledger: LedgerEntry[];
  traces: Trace[];
  quests: Quest[];
  currentLocationId: string;   // 현재 거점 (청크 단위 로드, 시뮬레이션은 전역 유지)
  travel: TravelJourney | null; // (구) 지도 선택 여정. 방향 이동 개편 후에는 사용하지 않는다
  inWilderness: boolean;       // 거점 밖 야외 청크 스트리밍 구간인가
  worldPosition: { x: number; z: number }; // 축약 월드 좌표(m). 지리 골격 기준 (geography.ts)
  worldScale?: number; // 월드 스케일(m/도). 구 세이브는 90으로 보고 worldPosition 환산
  hubScale?: number; // 거점·건물 스케일. 구 세이브는 1로 보고 로컬 좌표 환산 (2026-12-29 2.8)
  wildernessOriginId: string | null;       // 야외로 나온 출발 거점 (즉시 재입장 방지)
  wildernessTravelMeters: number;          // 이번 야외 이동 누적 거리(m)
  wildernessOriginArmed?: boolean;         // 출발 거점 재도착 판정 재무장 여부 (구 세이브 없음=위치로 복원)
  visitedLocationIds: string[];
  accusation: Accusation | null;
  bounty: import("./crime.ts").BountyState; // 현상금 장부 (core/crime.ts)
  frontline?: import("./frontline.ts").FrontState; // 접경 전선 (core/frontline.ts, 구 세이브 없음)
  hunting?: import("./wildlife.ts").HuntingState; // 산짐승 사냥 기록 (core/wildlife.ts, 구 세이브 없음)
  orgVaults?: import("./org-vault.ts").OrgVaultState; // 사파 조직 금고 (core/org-vault.ts, 구 세이브 없음)
  nextEventSeq: number;
}

// 입력은 전부 추상 Command로. 렌더러/UI는 이것만 발행한다.
export type Command =
  | { type: "MOVE"; dirX: number; dirZ: number }        // 정규화된 이동 방향 (월드 기준)
  | { type: "TURN"; yaw: number }
  | { type: "DASH_LIGHTNESS"; dirX: number; dirZ: number } // 경공 대시/질주 (전방 미끄러지듯)
  | { type: "JUMP" }                                    // 도약 (경공과 별도, 대시 중이면 더 높다)
  | { type: "ATTACK" }
  | { type: "INTERACT"; targetId: string }
  | { type: "COMMIT_CRIME"; crime: CrimeType }          // Phase 1 상호작용이 발행
  | { type: "SET_DISGUISE"; disguised: boolean }
  | { type: "EXECUTE"; targetId: string }               // 행동불능 상대 확인 사살
  | { type: "VINDICATE" }                               // 지목 소명
  | { type: "SET_MEDITATION"; active: boolean }         // 운기조식 시작/종료
  | { type: "SET_TIME_SCALE"; scale: number }           // 배속 설정 (검증용/서버 동기화)
  | { type: "BUY_MEAL"; kind: "meal" | "wine" }         // 객잔 식사/술
  | { type: "BUY_ITEM"; itemId: string }                // 상점 구매 (economy.ts)
  | { type: "SELL_ITEM"; itemId: string }               // 상점 판매
  | { type: "USE_ITEM"; itemId: string }                // 소모품 사용
  | { type: "ACCEPT_QUEST"; kind: QuestKind }           // 객잔 의뢰 수주
  | { type: "ABANDON_QUEST"; kind: QuestKind }          // 의뢰 포기 (신용 하락)
  | { type: "OPEN_PARCEL" }                             // 배달 보따리 열기 (신용 하락)
  | { type: "TRAVEL"; toLocationId: string }            // (구) 지도 선택 이동. 방향 이동으로 대체됨
  | { type: "RENT_HORSE" }                              // 역참에서 말 대여·탑승
  | { type: "BUY_HORSE"; breedId: string; name: string } // 역참/마방에서 말 구매·소유 (horse.ts)
  | { type: "SELL_HORSE" }                              // 소유 말 되팔기
  | { type: "RETURN_HORSE" }                            // 역참에 말 반납
  | { type: "SET_MOUNTED"; mounted: boolean }           // 말에서 내리기/다시 타기
  | { type: "DAMAGE"; amount: number };                 // 전투 판정 결과 반영 (임시)
