// distant-ridge-plan.js — 원거리 지형 링(시각 전용)의 순수 기하 계획.
//
// 2027-01-01 검은 판 수정: 예전 링은 반경 100m부터 평탄화 전 원본 높이
// (terrainBaseHeight - 1.2)로 그려져, 곤륜처럼 평탄화 차이가 큰 곳에서는
// 실제 지형보다 최대 8.6m 높게 떠서 코앞 청크 위에 판처럼 겹쳤다.
// 이제 높이는 평탄화 포함 실제 지형(wildTerrainHeight) 기준 -1.2m이고,
// 원형 링은 청크 로드 범위(5x5, 최대 대각 약 153m) 밖인 160m부터 시작한다.
// 청크 경계와 160m 사이는 지형 구멍이 되지 않도록, 청크 사각형 경계
// 위에서 시작하는 앞치마(apron) 면으로 잇는다. 앞치마 정점은 전부 청크
// 경계 위/밖에만 있어 로드된 청크 지형과 겹치지 않는다.

export const DISTANT_RIDGE_RINGS = [160, 260, 420, 700, 1100, 1500];
export const DISTANT_RIDGE_SEGS = 128;
export const DISTANT_RIDGE_SINK = 1.2; // 실제 지형보다 이만큼 아래에 깐다

/**
 * 플레이어 중심 원형 링 + 청크 경계 앞치마의 정점/인덱스 계획.
 * heightAt(wx, wz)는 평탄화 포함 실제 지형 높이여야 한다.
 * 반환 정점은 월드 좌표이며 ring은 앞치마 -1, 원형 링 0..이다.
 */
export function distantRidgePlan(playerX, playerZ, chunkRect, heightAt) {
  const segs = DISTANT_RIDGE_SEGS;
  const vertices = [];
  const push = (x, z, ring) => {
    vertices.push({ x, y: heightAt(x, z) - DISTANT_RIDGE_SINK, z, ring });
  };
  // 앞치마 안쪽 정점: 플레이어에서 각 방향으로 쏜 광선이 청크 사각형을
  // 빠져나가는 지점. 경계 위에 정확히 놓여 청크 지형과 겹치지 않는다.
  for (let a = 0; a < segs; a++) {
    const ang = a / segs * Math.PI * 2;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    let t = Infinity;
    if (dx > 1e-9) t = Math.min(t, (chunkRect.maxX - playerX) / dx);
    else if (dx < -1e-9) t = Math.min(t, (chunkRect.minX - playerX) / dx);
    if (dz > 1e-9) t = Math.min(t, (chunkRect.maxZ - playerZ) / dz);
    else if (dz < -1e-9) t = Math.min(t, (chunkRect.minZ - playerZ) / dz);
    push(playerX + dx * t, playerZ + dz * t, -1);
  }
  for (let ri = 0; ri < DISTANT_RIDGE_RINGS.length; ri++)
    for (let a = 0; a < segs; a++) {
      const ang = a / segs * Math.PI * 2;
      push(playerX + Math.cos(ang) * DISTANT_RIDGE_RINGS[ri],
        playerZ + Math.sin(ang) * DISTANT_RIDGE_RINGS[ri], ri);
    }
  const indices = [];
  const rows = DISTANT_RIDGE_RINGS.length + 1; // 앞치마 + 원형 링
  for (let ri = 0; ri < rows - 1; ri++)
    for (let a = 0; a < segs; a++) {
      const b = (a + 1) % segs;
      const i0 = ri * segs + a, i1 = ri * segs + b;
      const j0 = (ri + 1) * segs + a, j1 = (ri + 1) * segs + b;
      indices.push(i0, j0, i1, i1, j0, j1);
    }
  return { vertices, indices };
}
