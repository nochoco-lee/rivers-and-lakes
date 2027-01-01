// height-rules.js — 절대 고도와 거점 로컬 높이의 구분.
//
// 실지리 축척(PR #27) 이후 플레이어·NPC·충돌체의 y는 절대 고도다.
// 곤륜 지면은 약 116.74m, 객잔 마을 지면도 약 5.98m다. 반면 건물
// 테라스(baseY)·마교 순찰 지점(y) 같은 데이터는 거점 로컬 높이
// (지면=0)로 적혀 있다. "지붕 위인가", "지면 근처인가" 같은 판정은
// 반드시 기준고도를 빼고 로컬 높이로 비교해야 한다. 절대값 2.5m로
// 비교하면 기준고도 2.5m 이상인 거점(29곳 중 18곳)에서 경계 이탈이
// 막히고, 협객 추격·실내 판정·상자 열기가 함께 오작동한다
// (2027-01-01 곤륜에서 나갈 수 없던 버그).

/** 거점 경계를 걸어 나갈 수 있는 로컬 높이 상한 (지붕·담장 위에서는 불가). */
export const HUB_EXIT_MAX_LOCAL_Y = 2.5;

/** 절대 고도를 기준고도(거점 지면) 기준 로컬 높이로 바꾼다. */
export function localHeight(y, baseY = 0) {
  return y - (baseY || 0);
}

/** 경계 이탈 가능 높이인가: 지면 근처면 되고, 기준고도보다 2.5m 이상 높으면 막힌다. */
export function canExitHubAtHeight(feetY, hubBaseY = 0) {
  return localHeight(feetY, hubBaseY) < HUB_EXIT_MAX_LOCAL_Y;
}

/** 기준 지면보다 threshold 이상 높이 올라가 있는가 (지붕 도주 판정 등). */
export function isAboveLocalGround(feetY, baseY, threshold) {
  return localHeight(feetY, baseY) > threshold;
}

/** 기준 지면 근처(로컬 높이 threshold 미만)인가 (실내·상자·관문 판정 등). */
export function isNearLocalGround(feetY, baseY, threshold) {
  return localHeight(feetY, baseY) < threshold;
}

/** 로컬 높이로 적힌 지점(localY)과 같은 층인가. */
export function atLocalHeight(feetY, baseY, localY, tolerance) {
  return Math.abs(localHeight(feetY, baseY) - (localY || 0)) < tolerance;
}

/**
 * 스폰 높이 안전망: 지붕 플랫폼을 지면으로 오인한 높이(기준고도+20m 초과)는
 * 기준고도로 되돌린다. 절대값 20m로 비교하면 고지대 거점 스폰이 0m로 떨어진다.
 */
export function sanitizeSpawnY(y, baseY = 0) {
  return y > (baseY || 0) + 20 ? (baseY || 0) : y;
}

/** 낮은 발판(마루·테라스 하단)인가: 플랫폼 윗면이 기준 지면보다 1.2m 이내. */
export function isLowPlatformTop(top, baseY = 0) {
  return localHeight(top, baseY) <= 1.2;
}

/** 경사 판정에 넣을 낮은 테라스인가: 기준 지면보다 0.35m 초과 1.2m 이내. */
export function isLowTerraceTop(top, baseY = 0) {
  const rel = localHeight(top, baseY);
  return rel > 0.35 && rel <= 1.2;
}

/**
 * 거점 씬을 기준고도만큼 들어 올릴 때, 로컬 높이로 등록된 런타임
 * 레지스트리도 함께 절대 고도로 바꾼다. 메시·충돌체·플랫폼은
 * shiftElevation과 청크 자식 이동이 맡지만, 건물 baseY·간판 topY·
 * 수집물 y·상호작용 지점 y·매화장 코스 높이는 데이터로 남아 있어
 * 플레이어 절대 고도와 비교되는 순간 전부 어긋난다.
 * 거점 로드마다 레지스트리가 새로 만들어지므로 한 번만 적용한다.
 */
export function shiftHubElevationRegistries(state, meshState, dy) {
  if (!dy) return;
  // 거점 빌드 중 세운 NPC의 pos/home/목표/일과 앵커는 로컬 높이(지면=0)다.
  // 메시 자식은 loadLocation이 따로 들어 올리므로 여기서는 논리 좌표만 맞춘다.
  // 빼먹으면 이전 거점 기준고도가 남아 낮은 거점에서는 공중에 뜨고
  // 높은 거점에서는 땅에 묻힌다 (2027-01-02 무한 귀원 기원사 제보).
  for (const n of state.npcs || []) {
    if (n.pos) n.pos.y += dy;
    if (n.home) n.home.y += dy;
    if (n.target) n.target.y += dy;
    for (const a of Object.values(n.schedule?.anchors || {}))
      if (a) a.y = (a.y || 0) + dy;
  }
  for (const b of state.openBuildings || []) b.baseY = (b.baseY || 0) + dy;
  for (const s of meshState.buildingSigns || []) s.topY = (s.topY || 0) + dy;
  for (const c of state.collectibles || []) c.y = (c.y || 0) + dy;
  for (const st of state.arenaStations || []) st.y = (st.y || 0) + dy;
  for (const st of state.courtyardStations || []) st.y = (st.y || 0) + dy;
  for (const d of meshState.dummies || []) d.y = (d.y || 0) + dy;
  const course = meshState.plumClimbCourse;
  if (course) {
    course.baseY = (course.baseY || 0) + dy;
    for (const pole of course.poles || []) pole.h = (pole.h || 0) + dy;
    for (const bell of [course.bell, course.tierBell]) {
      if (!bell) continue;
      bell.y = (bell.y || 0) + dy;
      bell.deckY = (bell.deckY || 0) + dy;
    }
  }
  const garden = meshState.herbGarden;
  if (garden) garden.by = (garden.by || 0) + dy;
  const range = meshState.archeryRange;
  if (range) {
    range.by = (range.by || 0) + dy;
    if (range.line) range.line.y = (range.line.y || 0) + dy;
    for (const t of range.targets || []) t.h = (t.h || 0) + dy;
  }
}
