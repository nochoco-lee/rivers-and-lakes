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
  | "peak"          // 봉우리 (장식+충돌)
  | "signpost";     // 역참·길목 표지

export type HubPropKind = "tree" | "pine" | "bamboo" | "rock" | "lantern";

export interface HubElement {
  kind: HubElementKind;
  x: number; z: number;
  w?: number; d?: number; h?: number;
  baseY?: number;          // 지면 높이 (테라스 위 건물 등)
  rotationY?: number;      // 라디안. 충돌체는 회전 AABB 근사
  wallColor?: number; roofColor?: number; color?: number;
  sign?: string;           // 간판 문구
  asset?: string;          // 에셋 논리 ID (없으면 kind 기본값)
  // ramp 전용
  axis?: "x" | "z"; h0?: number; h1?: number;
  // arena 전용
  ring?: boolean;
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
}

export interface HubLayoutsFile {
  schemaVersion: 1;
  note?: string;
  layouts: HubLayout[];
}

const ELEMENT_KINDS = new Set<string>([
  "hall", "inn_building", "den_building", "gate", "wall", "fence", "table",
  "chest", "stall", "canal", "terrace", "ramp", "arena", "peak", "signpost",
]);
const PROP_KINDS = new Set<string>(["tree", "pine", "bamboo", "rock", "lantern"]);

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
