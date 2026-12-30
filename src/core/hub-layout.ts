// 거점 레이아웃 데이터 (2026-12-27 사용자 지시).
// "각 거점들도 엄청 큰 영역으로 만들거기때문에 각 거점 내 건물들 구조나
//  이런 정보도 에셋으로 관리해야할것같아"
// 거점 내부 배치(건물·길·소품·NPC·출구·역참)를 코드 템플릿이 아니라
// data/hub-layouts.json 데이터로 관리한다. 데이터가 없는 거점은 기존
// 타입 템플릿 빌더가 폴백으로 구성한다. 거점을 키울 때는 이 데이터에
// 건물/구역을 추가하는 것만으로 확장한다 (자율 개선 로드맵 참조).
// 렌더링 라이브러리 import 금지 (docs/conventions.md).


export type HubElementKind =
  | "hall"          // 전각/건물 (hall 에셋 스케일 교체, 간판)
  | "inn_building"  // 객잔 본관 (문 구멍 있는 벽 + 지붕 플랫폼, inn 에셋)
  | "den_building"  // 도박장 (서쪽 문, 지붕 플랫폼)
  | "gate"          // 산문/성문 패방 (city_gate 에셋)
  | "wall"          // 성벽/벽 (충돌+윗면 플랫폼)
  | "fence"         // 낮은 담장 (충돌+발판, 뛰어넘기 가능)
  | "table"         // 부술 수 있는 탁자
  | "chest"         // 보물상자 (절도 대상)
  | "stall"         // 노점 (충돌+차양)
  | "canal"         // 운하 (물 평면+다리 플랫폼)
  | "terrace"       // 산악 테라스 (플랫폼+절벽 측면 충돌)
  | "ramp"          // 산길 경사로 (돌계단)
  | "arena"         // 연무장 바닥 (+선택적 서열전 링)
  | "courtyard"     // 거점 생활키트(약초원·다관·저잣거리·매화장·석비림) — courtyard-kits-spec.js
  | "peak"          // 봉우리 (장식+충돌)
  | "signpost";     // 역참·길목 표지

export type HubPropKind = "tree" | "pine" | "bamboo" | "rock" | "lantern"
  | "crate" | "jar" | "cart" | "well" | "herb" | "boat" | "banner"
  | "pagoda" | "dummy" | "incense"; // 2026-12-29 탑림·목인항·향로

export interface HubElement {
  kind: HubElementKind;
  x: number; z: number;
  w?: number; d?: number; h?: number;
  baseY?: number;          // 지면 높이 (테라스 위 건물 등)
  rotationY?: number;      // 라디안. 충돌체는 회전 AABB 근사
  wallColor?: number; roofColor?: number; color?: number;
  sign?: string;           // 간판 문구. 이름이 붙은 건물은 문이 열려 들어갈 수 있다
  asset?: string;          // 에셋 논리 ID (없으면 kind 기본값)
  // hall 전용 (도시 레퍼런스: docs/hub-reference-city.md)
  facility?: string;       // inn/bureau/office/pharmacy/smithy/restaurant/tea/
                           // gisaeng/gambling/blackmarket/shop/cloth/silk/book/
                           // pawn/warehouse/station/shrine/house/caravan(서안
                           // 서역상단 회관) 등 내부 가구·서비스 결정
  open?: boolean;          // 문 열림 여부. 기본: sign 있으면 true, 없으면 false
  zone?: string;           // 속한 구역 id (zones 참조)
  // ramp 전용
  axis?: "x" | "z"; h0?: number; h1?: number;
  surface?: "path" | "rough" | "slope"; // 산길|거친 비탈|완충 비탈 (terrain.ts)
  // terrace 전용
  topColor?: number;       // 윗면 색 (기본 녹색. 마교 본산처럼 어두운 산은 따로 지정)
  // arena 전용
  ring?: boolean;
  // courtyard 전용 (거점 생활키트: herb_garden | tea_pavilion | market_plaza | plum_archery | stele_shrine)
  kit?: string;
  style?: string;          // shaolin | jiangnan | luoyang | kaifeng | suzhou 팔레트
  climb?: boolean;         // plum_archery 전용: 실제 경공 등반 코스(소림 파일럿, plum-climb.js)
  name?: string;           // 마당 이름표
  paths?: { x: number; z: number; w?: number; d?: number }[]; // 돌길 연결 포장
  // peak 전용
  scale?: number;
}

export interface HubProp {
  kind: HubPropKind;
  x: number; z: number;
  baseY?: number;
  scale?: number;
  color?: number; // tree 잎 색 / rock 색 / lantern 색
  snow?: boolean; // pine 눈 덮임
  rotationY?: number;
  tag?: string;   // 퀘스트 수집물 태그 (herb 등). 상호작용으로 수집한다
  label?: string; // 수집물/소품 이름표
}

export interface HubRoad {
  x: number; z: number; w: number; d: number;
  color?: number; y?: number; rotationY?: number;
}

export interface HubNpcPlacement {
  id: string; name: string;
  x: number; z: number; y?: number;
  role: string; // commoner/martial/sapa/beggar/hero/bandit/revenge
  color?: number; line: string;
  inactive?: boolean; // 복수자처럼 평소 비활성
  job?: string;       // innkeeper/waiter/pharmacist/smith/officer/patrol/escort/
                      // merchant/boatman/informant/gisaeng/porter/resident/traveler 등
                      // 상호작용 메뉴(서비스·의뢰 수주)를 결정한다
  zone?: string;      // 주로 머무는 구역 id
  route?: [number, number][]; // 일과 동선 웨이포인트 (순환). A*로 벽·문을 돌아간다
  wanderRadius?: number;      // route 없을 때 배회 반경 (0=제자리, 실내 NPC는 작게)
  speed?: number;             // 이동 속도 m/s (기본 역할별)
  arenaRole?: string;         // 연무대 역할: spar_master | rumor (arena-pilot.js)
  courtyardRole?: string;     // 생활키트 역할: herb_keeper/tea_master/go_master/food_vendor/curio_vendor/gossip (courtyard-pilot.js)
}

/** 거점 구역. 시전/홍등가/주거/운하처럼 성격이 다른 영역 (docs/world-geography.md). */
export interface HubZone {
  id: string; name: string;
  kind: string; // orthodox/alley/border/market/residential/canal/office/gate/sect/fortress 등
  minX: number; maxX: number; minZ: number; maxZ: number;
  desc?: string;
}

export interface HubLayout {
  id: string;              // worldmap 거점 id와 동일
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  ground: { w: number; d: number; color: number; x?: number; z?: number };
  roads?: HubRoad[];
  elements: HubElement[];
  props?: HubProp[];
  npcs: HubNpcPlacement[];
  travelPoint: { x: number; z: number }; // 역참·길목 (말 대여/출발 기준점)
  exits?: { x: number; z: number; label?: string }[];
  spawnPoints?: Record<string, { x: number; z: number }>; // start 등
  patrolWaypoints?: [number, number][]; // 순찰 협객 경로 (객잔 마을)
  palette?: { wall?: number; roof?: number; leaf?: number; rock?: number };
  zones?: HubZone[];       // 구역 구성 (도시 레퍼런스 패턴)
  // 퀘스트는 레이아웃에 두지 않는다: data/quests.json 풀에서 생성 (docs/quests.md)
}

export interface HubLayoutsFile {
  schemaVersion: 1;
  note?: string;
  layouts: HubLayout[];
}

const ELEMENT_KINDS = new Set<string>([
  "hall", "inn_building", "den_building", "gate", "wall", "fence", "table",
  "chest", "stall", "canal", "terrace", "ramp", "arena", "courtyard", "peak", "signpost",
]);
const COURTYARD_KITS = new Set<string>(["herb_garden", "tea_pavilion", "market_plaza", "plum_archery", "stele_shrine"]);
const PROP_KINDS = new Set<string>(["tree", "pine", "bamboo", "rock", "lantern",
  "crate", "jar", "cart", "well", "herb", "boat", "banner",
  "pagoda", "dummy", "incense"]);

/** 이름이 붙은 건물은 문이 열려 있다 (사용자 지시). open 명시가 우선한다. */
export function isOpenBuilding(el: HubElement): boolean {
  if (el.kind !== "hall") return false;
  return el.open ?? !!el.sign;
}

/**
 * 구역 성격별 규칙 (2026-12-27 항주 10배 확장: 도시 안 정파/사파/접경 분리).
 * - orthodox(관아 거리): 관아·무림맹 질서. 범죄 목격 시 개입 확실, 관아 주목도 크게 오름.
 * - alley(홍등가): 기루·도박장·암시장. 협객 개입 절반, 주목도 덜 오름.
 * - border(시전 거리): 시전·객잔처럼 양쪽이 섞이는 완충지대. 개입·주목도 중간,
 *   소문이 양쪽으로 번진다 (rumorSpread 배율).
 * - 그 외(market/office/residential/canal/gate 등): 기본값.
 */
export interface ZoneRule {
  heroInterventionChance: number; // 목격한 협객/관졸이 개입할 확률
  heatMultiplier: number;         // 범죄 시 관아 주목도 배율
  rumorSpread: number;            // 소문 전파 확률 배율
}
export function zoneRule(kind: string | null | undefined): ZoneRule {
  switch (kind) {
    case "orthodox": return { heroInterventionChance: 1, heatMultiplier: 1.6, rumorSpread: 1.2 };
    case "alley": return { heroInterventionChance: 0.5, heatMultiplier: 0.5, rumorSpread: 0.9 };
    case "border": return { heroInterventionChance: 0.75, heatMultiplier: 1, rumorSpread: 1.5 };
    case "office": return { heroInterventionChance: 1, heatMultiplier: 1.4, rumorSpread: 1.1 };
    case "gate": return { heroInterventionChance: 0.9, heatMultiplier: 1.2, rumorSpread: 1.1 };
    default: return { heroInterventionChance: 0.85, heatMultiplier: 1, rumorSpread: 1 };
  }
}

/** 좌표가 속한 구역. 겹치면 먼저 선언된 구역이 우선한다. */
export function zoneAt(layout: HubLayout, x: number, z: number): HubZone | null {
  for (const zone of layout.zones || [])
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ)
      return zone;
  return null;
}

/**
 * 레이아웃 파일 검증. 문제가 있으면 오류 메시지 배열 반환 (빈 배열 = 정상).
 * 데이터가 깨진 채로 거점이 조용히 망가지지 않게, 로드 시점에 명시적으로 실패시킨다.
 */
export function validateHubLayouts(data: unknown, knownHubIds?: string[]): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== "object") return ["레이아웃 파일이 객체가 아니다"];
  const file = data as Partial<HubLayoutsFile>;
  if (file.schemaVersion !== 1) errors.push(`schemaVersion이 1이 아니다: ${file.schemaVersion}`);
  if (!Array.isArray(file.layouts)) { errors.push("layouts 배열이 없다"); return errors; }
  const seen = new Set<string>();
  for (const layout of file.layouts) {
    const at = `layout[${layout?.id ?? "?"}]`;
    if (!layout.id) { errors.push(`${at}: id 없음`); continue; }
    if (seen.has(layout.id)) errors.push(`${at}: id 중복`);
    seen.add(layout.id);
    if (knownHubIds && !knownHubIds.includes(layout.id))
      errors.push(`${at}: 월드맵에 없는 거점 id`);
    const b = layout.bounds;
    if (!b || !(b.minX < b.maxX) || !(b.minZ < b.maxZ)) errors.push(`${at}: bounds 이상`);
    if (!layout.ground || !(layout.ground.w > 0) || !(layout.ground.d > 0))
      errors.push(`${at}: ground 이상`);
    if (!layout.travelPoint) errors.push(`${at}: travelPoint 없음`);
    if (!Array.isArray(layout.elements)) errors.push(`${at}: elements 배열 없음`);
    else for (const el of layout.elements) {
      if (!ELEMENT_KINDS.has(el.kind)) errors.push(`${at}: 모르는 element kind "${el.kind}"`);
      if (!Number.isFinite(el.x) || !Number.isFinite(el.z))
        errors.push(`${at}: element ${el.kind} 좌표 이상`);
      if (el.kind === "ramp" && (el.h0 === undefined || el.h1 === undefined))
        errors.push(`${at}: ramp에 h0/h1 없음`);
      if (el.kind === "courtyard" && !COURTYARD_KITS.has(el.kit ?? ""))
        errors.push(`${at}: 모르는 courtyard kit "${el.kit}"`);
      if (el.kind === "ramp" && el.surface &&
          !["path", "rough", "slope"].includes(el.surface))
        errors.push(`${at}: ramp surface 이상 "${el.surface}"`);
      // 산길은 완만해야 한다 (경사도 0.38 이하, terrain.ts PATH_MAX_GRADE)
      if (el.kind === "ramp" && (el.surface ?? "path") === "path" &&
          el.h0 !== undefined && el.h1 !== undefined) {
        const run = (el.axis === "x" ? el.w : el.d) ?? 5;
        if (Math.abs(el.h1 - el.h0) / run > 0.38 + 1e-9)
          errors.push(`${at}: 산길 경사가 너무 급하다 (${el.x},${el.z})`);
      }
    }
    for (const prop of layout.props ?? [])
      if (!PROP_KINDS.has(prop.kind)) errors.push(`${at}: 모르는 prop kind "${prop.kind}"`);
    if (!Array.isArray(layout.npcs)) errors.push(`${at}: npcs 배열 없음`);
    else {
      const npcIds = new Set<string>();
      for (const npc of layout.npcs) {
        if (!npc.id || !npc.name || !npc.line) errors.push(`${at}: npc 필드 누락 (${npc.id ?? "?"})`);
        if (npcIds.has(npc.id)) errors.push(`${at}: npc id 중복 ${npc.id}`);
        npcIds.add(npc.id);
        if (b && (npc.x < b.minX - 2 || npc.x > b.maxX + 2 || npc.z < b.minZ - 2 || npc.z > b.maxZ + 2))
          errors.push(`${at}: npc ${npc.id}가 bounds 밖에 있다`);
      }
    }
    const zoneIds = new Set<string>();
    for (const zone of layout.zones || []) {
      if (!zone.id || !zone.name) errors.push(`${at}: zone id/name 누락`);
      if (zoneIds.has(zone.id)) errors.push(`${at}: zone id 중복 ${zone.id}`);
      zoneIds.add(zone.id);
      if (!(zone.minX < zone.maxX) || !(zone.minZ < zone.maxZ))
        errors.push(`${at}: zone ${zone.id} 영역 이상`);
    }
    for (const el of layout.elements || []) {
      if (el.zone && zoneIds.size && !zoneIds.has(el.zone))
        errors.push(`${at}: element ${el.kind}의 zone "${el.zone}"가 없다`);
      // 열린 건물은 문 방향이 축에 맞아야 충돌/내부가 어긋나지 않는다 (90도 단위)
      if (isOpenBuilding(el) && el.rotationY) {
        const q = Math.abs(el.rotationY) / (Math.PI / 2);
        if (Math.abs(q - Math.round(q)) > 0.01)
          errors.push(`${at}: 열린 건물 "${el.sign}" rotationY는 90도 단위여야 한다`);
      }
      if (el.open && !el.sign)
        errors.push(`${at}: 열린 건물에는 간판(sign)이 있어야 한다`);
    }
    for (const npc of layout.npcs || []) {
      if (npc.zone && zoneIds.size && !zoneIds.has(npc.zone))
        errors.push(`${at}: npc ${npc.id}의 zone "${npc.zone}"가 없다`);
      for (const [rx, rz] of npc.route || [])
        if (b && (rx < b.minX - 2 || rx > b.maxX + 2 || rz < b.minZ - 2 || rz > b.maxZ + 2))
          errors.push(`${at}: npc ${npc.id} 동선이 bounds 밖에 있다`);
    }
    // 문파 출입 등급 구역 (sect-access.ts): 핵심/외곽이 있으면 마을·산길과
    // 산문지기(guard)가 함께 있어야 허락 절차가 성립한다.
    const zoneKinds = new Set((layout.zones || []).map((z) => z.kind));
    if (zoneKinds.has("sect_core") || zoneKinds.has("sect_outer")) {
      for (const k of ["sect_village", "sect_path", "sect_outer", "sect_core"])
        if (!zoneKinds.has(k)) errors.push(`${at}: 문파 구역 ${k}가 없다`);
      if (!(layout.npcs || []).some((n) => n.job === "guard"))
        errors.push(`${at}: 산문지기(job guard)가 없다`);
    }
    if ((layout as { quests?: unknown }).quests)
      errors.push(`${at}: quests는 레이아웃이 아니라 data/quests.json 풀에 둔다`);
    if (b && layout.travelPoint &&
        (layout.travelPoint.x < b.minX - 4 || layout.travelPoint.x > b.maxX + 4 ||
         layout.travelPoint.z < b.minZ - 4 || layout.travelPoint.z > b.maxZ + 4))
      errors.push(`${at}: travelPoint가 bounds에서 너무 멀다`);
  }
  return errors;
}

/** id로 레이아웃 찾기. 없으면 undefined → 템플릿 폴백. */
export function hubLayoutById(file: HubLayoutsFile, id: string): HubLayout | undefined {
  return file.layouts.find((l) => l.id === id);
}
