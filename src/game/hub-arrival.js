// hub-arrival.js — 거점 경계/도착 판정 (순수 계산, THREE·DOM 없음 → 노드 테스트 가능)
// 2027-01-01: 원형 도착 반경(곤륜 246m)이 사각 경계(동·서 207.2m)보다 커서,
// 경계를 나가 25m 가드를 넘겨도 아직 반경 안이라 재도착 → 경계 안쪽 재배치 →
// 다시 나가기를 무한 반복했다. 도착 영역을 경계 사각형 모양으로 맞추고,
// 출발 거점은 도착 영역 밖 여유 구간을 벗어난 뒤에야 다시 도착 판정을 켠다.

/** 도착 영역은 경계 사각형보다 이만큼 넓다 (접근 중 미리 씬 전환). */
export const HUB_ARRIVAL_MARGIN = 12;
/** 출발 거점 재무장: 도착 영역 밖으로 이만큼 더 벗어나야 재도착 판정이 켜진다.
 *  즉 경계 기준으로는 12+28=40m 밖이다. 경계선 걸침 진동을 막는 여유 구간. */
export const HUB_REARM_MARGIN = 28;
/** 나갔다 바로 돌아오는 경우: 경계 안쪽 이만큼 들어오면 의도적 귀환으로 보고
 *  재무장 전이라도 도착 처리한다 (야외 모드로 거점 안을 걷지 않게). */
export const HUB_RETURN_DEPTH = 2;

export function expandRect(bounds, margin) {
  return {
    minX: bounds.minX - margin, maxX: bounds.maxX + margin,
    minZ: bounds.minZ - margin, maxZ: bounds.maxZ + margin,
  };
}
export function pointInRect(x, z, rect) {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}
/** 사각형까지의 거리 (안쪽이면 0). */
export function rectDistance(x, z, rect) {
  const dx = Math.max(rect.minX - x, 0, x - rect.maxX);
  const dz = Math.max(rect.minZ - z, 0, z - rect.maxZ);
  return Math.hypot(dx, dz);
}
/** 거점 로컬 좌표가 도착 영역(경계+12m) 안인가. */
export function inArrivalRect(bounds, x, z) {
  return pointInRect(x, z, expandRect(bounds, HUB_ARRIVAL_MARGIN));
}
/** 출발 거점 재무장 지점(도착 영역+28m)을 벗어났는가. */
export function pastRearmRect(bounds, x, z) {
  return rectDistance(x, z, expandRect(bounds, HUB_ARRIVAL_MARGIN)) > HUB_REARM_MARGIN;
}
/** 세이브 이어하기/전환 직후 재무장 상태 복원: 위치만으로 판정한다.
 *  재무장 구간 밖에 있으면 켜진 상태, 안이면 꺼진 상태로 재개한다. */
export function deriveOriginArmed(bounds, x, z) {
  if (!bounds) return true;
  return pastRearmRect(bounds, x, z);
}

/**
 * 야외 도착 판정 한 틱.
 * hubs: [{id, bounds, dx, dz}] — dx/dz는 거점 중심 기준 플레이어 로컬 오프셋.
 * originId: 출발 거점 id (없으면 null), originArmed: 출발 거점 재도착 판정 켜짐 여부.
 * 반환: {arriveId, originArmed} — arriveId가 있으면 그 거점에 도착 처리한다.
 *
 * 규칙:
 * - 출발 거점은 재무장 구간(도착 영역+28m)을 벗어난 뒤에야 도착 판정이 켜진다.
 *   직진으로 나가면 도착 영역을 지나 재무장 구간까지 한 번에 벗어나므로
 *   재도착 진동이 생기지 않는다.
 * - 재무장 전이라도 경계 안쪽 2m까지 되돌아 들어오면 의도적 귀환으로 도착한다.
 * - 다른 거점은 도착 영역에 들어오면 도착한다. 단, 출발 거점 도착 영역에
 *   더 가까운 동안은 이웃 도착으로 치지 않는다 (나가자마자 이웃 도착 방지).
 */
export function hubArrivalDecision(hubs, originId, originArmed) {
  let armed = originArmed === true;
  const origin = originId ? hubs.find((h) => h.id === originId) : null;
  if (origin && !armed && pastRearmRect(origin.bounds, origin.dx, origin.dz))
    armed = true;
  const originRectDist = origin
    ? rectDistance(origin.dx, origin.dz, expandRect(origin.bounds, HUB_ARRIVAL_MARGIN))
    : Infinity;
  let best = null;
  for (const h of hubs) {
    const rectDist = rectDistance(h.dx, h.dz, expandRect(h.bounds, HUB_ARRIVAL_MARGIN));
    if (rectDist > 0) continue; // 도착 영역 밖
    if (h.id === originId) {
      const returned = pointInRect(h.dx, h.dz, expandRect(h.bounds, -HUB_RETURN_DEPTH));
      if (!armed && !returned) continue;
    } else if (origin && !armed && originRectDist === 0) {
      continue; // 출발 거점 도착 영역 안에 있는 동안은 이웃 도착으로 치지 않는다
    }
    const centerDist = Math.hypot(h.dx, h.dz);
    if (!best || rectDist < best.rectDist ||
        (rectDist === best.rectDist && centerDist < best.centerDist))
      best = { id: h.id, rectDist, centerDist };
  }
  return { arriveId: best ? best.id : null, originArmed: armed };
}
