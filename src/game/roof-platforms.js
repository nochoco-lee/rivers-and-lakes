// roof-platforms.js — 곡선 기와 지붕 밟기 플랫폼 (순수 계산).
// 시각 지붕(hub-templates.roofGeometry → roof.js curvedRoof)은 벽보다 사방
// ROOF_EAVE_OVER만큼 처마가 나온다. 예전 플랫폼은 스트립 길이가 w+0.7이라
// 좌우 처마(벽 바깥 0.35m 띠)와 모서리에서 지붕을 뚫고 떨어졌다
// (2027-01-02 사용자 제보). 플랫폼은 처마 끝까지 덮어야 한다.
// 회전한 닫힌 건물은 플랫폼도 함께 돌려야 한다 — 안 돌리면 긴쪽 벽
// 바깥은 덮이는데 짧은쪽 벽 바깥 처마 띠만 비어 떨어진다 (같은 날 재제보).
// 스트립 높이는 시각 지붕보다 완만하게 압축해 걸어 오를 수 있게 유지한다
// (스트립 간 단차 0.38/0.30m < GROUND_STEP_MAX 0.55m).
export const ROOF_EAVE_OVER = 0.7; // roofGeometry curvedRoof over와 같은 값
export const ROOF_CORNER_FLARE = 1.035; // roof.js curvedRoof flare 최대값 (처마 귀)
const STRIP_LIFTS = [0.34, 0.72, 1.02, 0.72, 0.34]; // 처마→용마루→처마

/** 시각 지붕 처마 끝 반폭/반깊이 (모서리 들림 flare 제외한 본체 기준). */
export function roofEaveHalf(w, d, over = ROOF_EAVE_OVER) {
  return { halfW: w / 2 + over, halfD: d / 2 + over };
}

/**
 * 지붕 플랫폼 스트립 목록 [{x,z,w,d,top,roofRect}].
 * rot90이면 건물 로컬 z축이 월드 x축이 된다.
 * 스트립 5장이 처마 끝(±halfD)까지 빈틈없이 덮고, 길이는 처마 끝(±halfW)까지 닿는다.
 * 바깥 스트립은 처마 귀 flare(×1.035)까지 늘려 모서리 끝에서도 빠지지 않는다.
 */
export function roofPlatformStrips(x, z, w, d, baseY, h, rot90 = false, roofRect = null, over = ROOF_EAVE_OVER) {
  const { halfW, halfD } = roofEaveHalf(w, d, over);
  const depth = (halfD * 2) / STRIP_LIFTS.length;
  return STRIP_LIFTS.map((lift, i) => {
    const edge = i === 0 || i === STRIP_LIFTS.length - 1;
    const sign = i === 0 ? -1 : 1;
    // 처마 귀는 flare만큼 사방으로 더 나온다. 바깥 스트립만 그만큼
    // 길게/깊게 늘려 귀 끝점에서도 발이 빠지지 않게 한다.
    const len = halfW * 2 * (edge ? ROOF_CORNER_FLARE : 1);
    const ext = edge ? halfD * (ROOF_CORNER_FLARE - 1) : 0;
    const off = -halfD + depth * (i + 0.5) + sign * (ext / 2);
    const top = baseY + h + lift;
    // 이웃 스트립과 0.06m 겹쳐 경계에서 발이 빠지지 않게 한다.
    return rot90
      ? { x: x + off, z, w: depth + ext + 0.06, d: len, top, roofRect }
      : { x, z: z + off, w: len, d: depth + ext + 0.06, top, roofRect };
  });
}
