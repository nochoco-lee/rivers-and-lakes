// surround-lod.js — 거점 외곽 서라운드 청크 선택·소품 거리 티어 (THREE-free)
//
// 2027-01-01 무한 황학루 입구 성능 피드백: 건물 쪽을 보면 괜찮은데 벽 너머
// 거점 밖을 보면 갑자기 느려졌다. 실측(황학루 입구 로컬 167.2,-156.8 기준):
// 서라운드 청크는 무한 304개가 링으로 깔리고, LOD 가시 반경 249m 안에 63개,
// 동쪽(밖) 시야각 안에는 27개가 들어온다. 청크마다 소품 9개+관목 5개가
// 그루당 2메시(줄기·잎)로 그려져 밖 방향 서라운드만 약 670 드로우콜로
// 추정됐고, 건물 쪽(서쪽) 서라운드는 약 32콜이었다. 풀 포기는 인스턴싱
// 1콜이라 원인이 아니었다.
//
// 해법: 서라운드 청크의 지면·풀은 지형 연속성을 위해 기존 249m까지 두고,
// 나무·관목·바위·봉우리 같은 소품만 168m 밖에서 숨긴다(152m 안으로 오면
// 다시 표시, 히스테리시스). 안개 far 266m 기준 168m는 이미 48% 안개에
// 잠긴 거리라 실루엣 손실이 작고, 경계에 서면 링 전체(경계+약 76m)가
// 168m 안에 들어와 외곽 풍경 연속성은 그대로다. 야외 스트리밍 청크
// (5x5, 최대 약 110m)는 이 티어를 타지 않는다.
export const SURROUND_CHUNK = 36;
export const SURROUND_MIN_RADIUS = 3;
export const SURROUND_PROP_HIDE_DIST = 168;
export const SURROUND_PROP_SHOW_DIST = 152;

/** 거점 bounds 기준 서라운드 청크 반경(타일 수). 큰 거점일수록 링이 넓어진다. */
export function surroundRadius(bounds) {
  const half = bounds
    ? Math.max(Math.abs(bounds.minX), bounds.maxX, Math.abs(bounds.minZ), bounds.maxZ)
    : 0;
  return Math.max(SURROUND_MIN_RADIUS, Math.ceil((half + 76) / SURROUND_CHUNK));
}

/** 청크 중심(거점 로컬)이 bounds 안쪽 깊숙하면 서라운드를 만들지 않는다. */
export function surroundChunkSkipped(bounds, lx, lz) {
  if (!bounds) return false;
  return lx > bounds.minX + 25 && lx < bounds.maxX - 25 &&
    lz > bounds.minZ + 25 && lz < bounds.maxZ - 25;
}

/** 소품 표시 여부. 히스테리시스로 경계에서 깜빡이지 않는다. */
export function surroundPropsVisible(dist, currentlyVisible) {
  if (currentlyVisible) return dist <= SURROUND_PROP_HIDE_DIST;
  return dist < SURROUND_PROP_SHOW_DIST;
}
