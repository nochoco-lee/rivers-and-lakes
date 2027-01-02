// anim-camera-controls.js — anim-test 오빗 카메라 거리·터치 제스처 순수 로직
// DOM/Three.js에 묶지 않아 모바일 pinch·drag 상태 전이를 단위 테스트로 고정한다.

export const ANIM_CAMERA_MIN_DIST = 2.2;
export const ANIM_CAMERA_MAX_DIST = 10;
export const ANIM_CAMERA_FOV_DEG = 36;

export function clampAnimCameraDistance(dist) {
  const n = Number(dist);
  if (!Number.isFinite(n)) return ANIM_CAMERA_MAX_DIST;
  return Math.max(ANIM_CAMERA_MIN_DIST, Math.min(ANIM_CAMERA_MAX_DIST, n));
}

// 세로 화면은 가로 화각이 좁아 같은 거리에서도 무기 궤적 양끝이 잘린다.
// 높이 약 3.4m, 너비 약 2.0m의 동작 범위가 들어오는 거리를 기본값으로 삼는다.
export function defaultAnimCameraDistance(aspect, fovDeg = ANIM_CAMERA_FOV_DEG) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const tanHalfFov = Math.tan((fovDeg * Math.PI / 180) / 2);
  const fitHeight = 1.7 / tanHalfFov;
  const fitWidth = 1.0 / (tanHalfFov * safeAspect);
  return clampAnimCameraDistance(Math.max(fitHeight, fitWidth));
}

function pointerDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// 한 손가락은 회전, 두 손가락은 pinch 거리 비율만큼 줌한다.
// 두 손가락에서 한 손가락으로 돌아올 때 남은 손가락 위치를 새 기준으로 잡아
// 카메라가 갑자기 튀지 않게 한다.
export function createOrbitPointerTracker({ onRotate, onZoom } = {}) {
  const pointers = new Map();
  let lastSingle = null;
  let lastPinchDistance = 0;

  function resetGestureBaseline() {
    const active = [...pointers.values()];
    lastSingle = active.length === 1 ? { ...active[0] } : null;
    lastPinchDistance = active.length === 2 ? pointerDistance(active[0], active[1]) : 0;
  }

  return {
    pointerDown(id, x, y) {
      pointers.set(id, { x, y });
      resetGestureBaseline();
      return pointers.size;
    },
    pointerMove(id, x, y) {
      if (!pointers.has(id)) return false;
      pointers.set(id, { x, y });
      const active = [...pointers.values()];
      if (active.length === 1) {
        const prev = lastSingle || active[0];
        const dx = x - prev.x;
        const dy = y - prev.y;
        lastSingle = { x, y };
        if (dx || dy) onRotate?.(dx, dy);
        return true;
      }
      if (active.length === 2) {
        const nextDistance = pointerDistance(active[0], active[1]);
        if (lastPinchDistance > 0 && nextDistance > 0) {
          // 손가락을 벌리면(next > last) 카메라 거리가 줄고, 오므리면 늘어난다.
          onZoom?.(lastPinchDistance / nextDistance);
        }
        lastPinchDistance = nextDistance;
        lastSingle = null;
        return true;
      }
      return true;
    },
    pointerUp(id) {
      const removed = pointers.delete(id);
      if (removed) resetGestureBaseline();
      return removed;
    },
    activeCount() {
      return pointers.size;
    },
  };
}
