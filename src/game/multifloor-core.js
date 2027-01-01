// multifloor-core.js — 다층 건물 온디맨드 실내·계단 순수 로직 (THREE·DOM 없음)
// 무한 황학루 파일럿(wuhan-yellow-crane.js)과 tests/wuhan-yellow-crane.test.ts가
// 같은 평면·계단·상태 전이 수치를 공유한다. 좌표는 건물 로컬(+z=정문/조망 방향,
// y=건물 기단 윗면 기준)이며, 월드 변환은 90도 단위 회전만 다룬다.

export const YELLOW_CRANE = Object.freeze({
  hubId: "wuhan",
  sign: "황학루",
  x: 179.2,
  z: -156.8,
  w: 44.8,
  d: 28,
  h: 26,
  baseY: 6.41,
  rotationY: -Math.PI / 2,
  facility: "shrine",
});

export const FLOOR_COUNT = 5;
export const FLOOR_RISE = 4.4;
export const FIRST_FLOOR_Y = 0.24;
export const WALL_T = 0.35;
export const DOOR_W = 2.2;
export const DOOR_H = 2.5;
export const MAX_STAIR_SLOPE_DEG = 35;

// 몸통·발코니 치수는 전 층 동일하다. 충돌체에는 층별 bottom(아랫면)이 있어 위층
// 난간·벽이 아래층 동선을 막지 않는다(2027-01-01 입구 밀림 버그 수정). 그래도
// 발자국 정렬은 낙하 착지·실루엣 일관성을 위해 유지한다.
// 실루엣의 층감은 처마 5단과 최상층 지붕이 만들고, 발코니(41×25.5)·처마(42.8×27.3)는
// 레이아웃 발자국(44.8×28) 안에 든다.
const FLOOR_DIMS = Array.from({ length: 5 }, () => (
  { coreW: 36, coreD: 21, balconyW: 41, balconyD: 25.5 }
));

export const YELLOW_CRANE_FLOORS = Object.freeze(FLOOR_DIMS.map((dims, i) => {
  const y = FIRST_FLOOR_Y + i * FLOOR_RISE;
  return Object.freeze({
    floor: i + 1,
    y,
    ...dims,
    eaveW: dims.balconyW + 1.8,
    eaveD: dims.balconyD + 1.8,
    wallTopY: y + FLOOR_RISE,
    eaveY: y + 3.95,
    railTopY: y + 1.05,
  });
}));

// 계단실은 동쪽 뒤편(x 7.2..14.2, z -9.4..1.2)에 층마다 같은 방향으로 쌓인다.
// 한 층을 두 번 꺾어 오르는 왕복 계단이라 층간 수직 간격이 일정해 머리 공간이 남고,
// 도착 지점(뒤편)에서 다음 층 계단 시작점으로 바로 이어진다.
// 남쪽 앞마당(z -9.4..-6.8, 깊이 2.6m)은 도착참에서 층으로 빠져나가는 출구
// 회전 공간이다. 깊이 0.6m였을 때는 출구 틈이 좁아 계단에서 나가지 못했고,
// 1.8m에서도 도는 부분이 좁다는 제보(2027-01-02)로 중간참 깊이 3.2→4.4m,
// flight 너비 2.4→3.2m와 함께 넓혔다. 다만 실제 병목은 참·flight 크기가
// 아니라 중간참 북쪽 빨간 난간(z=1.2)과 위 flight 첫 디딤판(z=0.6) 사이
// 평지 띠 0.6m였다. 위 flight를 남쪽으로 1.2m 옮겨 그 띠를 1.8m로 넓힌다.
// 몸 반경 0.42m(지름 0.84m)가 꺾어 돌 중심 이동 범위 0.96m를 확보한다.
export const STAIR_BAY = Object.freeze({ minX: 7.2, maxX: 14.2, minZ: -9.4, maxZ: 1.2 });
const FLIGHT_RUN = 3.6;
const FLIGHT_RISE = FLOOR_RISE / 2;
export const STAIR_GRADE = FLIGHT_RISE / FLIGHT_RUN;
export const STAIR_SLOPE_DEG = Math.atan(STAIR_GRADE) * 180 / Math.PI;
export const STAIR_STEPS_PER_FLIGHT = 12;

function flight(floor, part, minX, maxX, z0, z1, y0, y1) {
  return Object.freeze({
    floor, part,
    minX, maxX,
    minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1),
    z0, z1, y0, y1,
    run: Math.abs(z1 - z0), rise: y1 - y0,
    grade: Math.abs(y1 - y0) / Math.abs(z1 - z0),
    slopeDeg: Math.atan(Math.abs(y1 - y0) / Math.abs(z1 - z0)) * 180 / Math.PI,
    steps: STAIR_STEPS_PER_FLIGHT,
    stepRise: Math.abs(y1 - y0) / STAIR_STEPS_PER_FLIGHT,
    stepRun: Math.abs(z1 - z0) / STAIR_STEPS_PER_FLIGHT,
  });
}

export const YELLOW_CRANE_STAIRS = Object.freeze(
  YELLOW_CRANE_FLOORS.slice(0, -1).flatMap(({ floor, y }) => [
    // 아래 flight: 뒤편(z=-6.8)에서 중간참(z=-3.2) 쪽으로 오른다.
    flight(floor, "lower", 7.4, 10.6, -6.8, -3.2, y, y + FLIGHT_RISE),
    // 위 flight: 중간참 앞(z=-0.6)에서 뒤편 도착참(z=-4.2) 쪽으로 되돌아 오른다.
    // 북쪽 난간(z=1.2)과 첫 디딤판 사이 평지 띠는 1.8m다.
    flight(floor, "upper", 10.8, 14.0, -0.6, -4.2, y + FLIGHT_RISE, y + FLOOR_RISE),
  ]),
);

export const YELLOW_CRANE_LANDINGS = Object.freeze(
  YELLOW_CRANE_FLOORS.slice(0, -1).flatMap(({ floor, y }) => [
    Object.freeze({ floor, part: "mid", minX: 7.4, maxX: 14.0, minZ: -3.2, maxZ: 1.2, y: y + FLIGHT_RISE }),
    Object.freeze({ floor: floor + 1, part: "arrival", minX: 10.6, maxX: 14.2, minZ: STAIR_BAY.minZ, maxZ: -4.2, y: y + FLOOR_RISE }),
    Object.freeze({ floor: floor + 1, part: "apron", minX: 7.2, maxX: 10.6, minZ: STAIR_BAY.minZ, maxZ: -6.8, y: y + FLOOR_RISE }),
  ]),
);

// 1층 정문·현판. 현판 반폭은 2.3m이고 문기둥은 |lx|=3.6m에 서서
// |lx| >= max(현판 반폭+0.5, 3.5)m 규칙을 만족한다. 처마 앞끝은 현판보다
// 1.85m 앞에 있지만 아랫면이 현판 윗변보다 0.49m 위에 있어 교차하지 않는다.
export const YELLOW_CRANE_SIGN = Object.freeze({
  text: "황학루",
  doorW: DOOR_W,
  doorH: DOOR_H,
  signW: 4.6,
  signH: 0.92,
  signCenterY: 3.35,
  signBottomY: 2.89,
  signTopY: 3.81,
  wallFrontZ: YELLOW_CRANE_FLOORS[0].coreD / 2,
  signBackZ: YELLOW_CRANE_FLOORS[0].coreD / 2 + 0.28,
  signPlaneZ: YELLOW_CRANE_FLOORS[0].coreD / 2 + 0.36,
  pillarX: 3.6,
  pillarZ: YELLOW_CRANE_FLOORS[0].coreD / 2 + 0.22,
  pillarR: 0.22,
  pillarTopY: 3.9,
  lampX: 4.6,
  lampZ: YELLOW_CRANE_FLOORS[0].balconyD / 2 - 0.55,
  lampTopY: 2.62,
  eaveFrontZ: YELLOW_CRANE_FLOORS[0].eaveD / 2,
  eaveBottomY: YELLOW_CRANE_FLOORS[0].eaveY + 0.35,
  beamY: 4.02,
});

// 위층 바닥에서 실제로 열려 있어야 하는 계단 구멍(도착참·앞마당 제외).
// 물리 플랫폼만 비우고 외관 상판·실내 마루를 통짜로 깔면 계단 난간이
// 바닥을 뚫고 올라와 층간 이동이 막힌 것처럼 보인다(2027-01-01 5층 제보).
export const YELLOW_CRANE_STAIRWELL_OPENINGS = Object.freeze([
  Object.freeze({ minX: 7.2, maxX: 10.6, minZ: -6.8, maxZ: 1.2 }), // 아래 flight + 중간참 서쪽
  Object.freeze({ minX: 10.6, maxX: 14.2, minZ: -4.2, maxZ: 1.2 }), // 위 flight + 중간참 동쪽
]);

const rect = (minX, maxX, minZ, maxZ, y, kind) => ({ minX, maxX, minZ, maxZ, y, kind });

/** 외관 바닥 상판 조각. 2~5층은 계단 구멍을 비우고 도착참·앞마당만 남긴다. */
export function yellowCraneFloorSlabRects(f) {
  const bw = f.balconyW / 2, bd = f.balconyD / 2;
  if (f.floor === 1) return [rect(-bw, bw, -bd, bd, f.y, "slab")];
  const b = STAIR_BAY;
  return [
    rect(-bw, b.minX, -bd, bd, f.y, "slab"),
    rect(b.maxX, bw, -bd, bd, f.y, "slab"),
    rect(b.minX, b.maxX, b.maxZ, bd, f.y, "slab"),
    rect(b.minX, b.maxX, -bd, b.minZ, f.y, "slab"),
    rect(10.6, b.maxX, b.minZ, -4.2, f.y, "arrival"),
    rect(b.minX, 10.6, b.minZ, -6.8, f.y, "apron"),
  ];
}

function subtractZSegments(segments, cutMin, cutMax) {
  const out = [];
  for (const [minZ, maxZ] of segments) {
    if (cutMax <= minZ || cutMin >= maxZ) { out.push([minZ, maxZ]); continue; }
    if (cutMin > minZ) out.push([minZ, cutMin]);
    if (cutMax < maxZ) out.push([cutMax, maxZ]);
  }
  return out.filter(([a, b]) => b - a > 0.01);
}

/** 실내 마루 널 조각. 2~5층은 계단 구멍 위를 덮지 않는다. */
export function yellowCraneFloorPlankRects(f) {
  const hw = f.coreW / 2, hd = f.coreD / 2, out = [];
  for (let x = -hw + 0.7; x < hw - 0.4; x += 1.4) {
    let segments = [[-hd + 0.35, hd - 0.35]];
    if (f.floor > 1) {
      for (const o of YELLOW_CRANE_STAIRWELL_OPENINGS)
        if (x + 0.66 > o.minX && x - 0.66 < o.maxX)
          segments = subtractZSegments(segments, o.minZ, o.maxZ);
    }
    for (const [minZ, maxZ] of segments)
      out.push(rect(x - 0.66, x + 0.66, minZ, maxZ, f.y, "plank"));
  }
  return out;
}

/** 천장 들보 조각. 1~4층 들보는 위층 계단 구멍 아래 머리 공간을 침범하지 않는다. */
export function yellowCraneCeilingBeamRects(f) {
  const hw = f.coreW / 2, hd = f.coreD / 2, out = [];
  for (let x = -hw + 2.5; x < hw - 1; x += 4.4) {
    let segments = [[-hd + 0.3, hd - 0.3]];
    if (f.floor < FLOOR_COUNT && x + 0.17 > STAIR_BAY.minX && x - 0.17 < STAIR_BAY.maxX)
      segments = subtractZSegments(segments, STAIR_BAY.minZ, STAIR_BAY.maxZ);
    for (const [minZ, maxZ] of segments)
      out.push(rect(x - 0.17, x + 0.17, minZ, maxZ, f.y + 3.72, "beam"));
  }
  return out;
}

// 큰 바닥판을 한 장으로 등록하면 경사 판정이 위층 바닥을 절벽으로 오인할 수 있어
// 면적 280㎡ 이하 띠로 나눈다(collision-core의 area>=300 지형 판정 회피).
function splitRect(r, maxArea = 280) {
  const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
  if (w <= 0 || d <= 0) return [];
  if (w * d <= maxArea) return [r];
  const out = [];
  if (w >= d) {
    const n = Math.ceil((w * d) / maxArea);
    for (let i = 0; i < n; i++)
      out.push({ ...r, minX: r.minX + (w * i) / n, maxX: r.minX + (w * (i + 1)) / n });
  } else {
    const n = Math.ceil((w * d) / maxArea);
    for (let i = 0; i < n; i++)
      out.push({ ...r, minZ: r.minZ + (d * i) / n, maxZ: r.minZ + (d * (i + 1)) / n });
  }
  return out;
}

function floorPlatformRects(f) {
  const hw = f.coreW / 2, hd = f.coreD / 2;
  const rects = [];
  if (f.floor === 1) {
    rects.push(rect(-hw, hw, -hd, hd, f.y, "floor"));
  } else {
    // 계단실 구멍(STAIR_BAY)을 비운 몸통 바닥 + 도착참/계단 앞 앞마당.
    rects.push(rect(-hw, STAIR_BAY.minX, -hd, hd, f.y, "floor"));
    rects.push(rect(STAIR_BAY.minX, hw, STAIR_BAY.maxZ, hd, f.y, "floor"));
    rects.push(rect(STAIR_BAY.minX, hw, -hd, STAIR_BAY.minZ, f.y, "floor"));
    rects.push(rect(STAIR_BAY.maxX, hw, STAIR_BAY.minZ, STAIR_BAY.maxZ, f.y, "floor"));
    rects.push(rect(10.6, STAIR_BAY.maxX, STAIR_BAY.minZ, -4.2, f.y, "arrival"));
    rects.push(rect(STAIR_BAY.minX, 10.6, STAIR_BAY.minZ, -6.8, f.y, "apron"));
  }
  // 발코니 링(몸통 바깥 네 띠).
  const bw = f.balconyW / 2, bd = f.balconyD / 2;
  rects.push(rect(-bw, bw, hd, bd, f.y, "balcony"));
  rects.push(rect(-bw, bw, -bd, -hd, f.y, "balcony"));
  rects.push(rect(-bw, -hw, -hd, hd, f.y, "balcony"));
  rects.push(rect(hw, bw, -hd, hd, f.y, "balcony"));
  // 처마 윗면 링: 위층 발코니에서 떨어질 때 받는 자리이자 지붕으로 이어지는 발판.
  const ew = f.eaveW / 2, ed = f.eaveD / 2, ey = f.eaveY + 0.42;
  rects.push(rect(-ew, ew, bd - 0.4, ed, ey, "eave"));
  rects.push(rect(-ew, ew, -ed, -bd + 0.4, ey, "eave"));
  rects.push(rect(-ew, -bw + 0.4, -bd, bd, ey, "eave"));
  rects.push(rect(bw - 0.4, ew, -bd, bd, ey, "eave"));
  return rects.flatMap((r) => splitRect(r));
}

export const YELLOW_CRANE_PLATFORMS = Object.freeze([
  ...YELLOW_CRANE_FLOORS.flatMap(floorPlatformRects),
  ...YELLOW_CRANE_LANDINGS
    .filter((l) => l.part === "mid")
    .map((l) => rect(l.minX, l.maxX, l.minZ, l.maxZ, l.y, "landing")),
]);

function collider(minX, maxX, minZ, maxZ, top, kind, bottom) {
  return { minX, maxX, minZ, maxZ, top, kind, bottom };
}

function floorColliders(f) {
  const hw = f.coreW / 2, hd = f.coreD / 2, top = f.wallTopY, t = WALL_T;
  const out = [];
  // 외벽: 정면만 문 구멍(폭 2.2m)을 비우고, 나머지는 통짜다.
  const segW = hw - DOOR_W / 2;
  out.push(collider(-hw, -DOOR_W / 2, hd - t, hd, top, "wall", f.y));
  out.push(collider(DOOR_W / 2, hw, hd - t, hd, top, "wall", f.y));
  // 인방은 충돌체를 두지 않는다: XZ 충돌체에는 아랫면이 없어 문을 막아 버린다.
  out.push(collider(-hw, hw, -hd, -hd + t, top, "wall", f.y));
  out.push(collider(-hw, -hw + t, -hd, hd, top, "wall", f.y));
  out.push(collider(hw - t, hw, -hd, hd, top, "wall", f.y));
  void segW;
  // 발코니 난간: 1층 정면만 마당에서 들어오는 입구 틈을 비운다.
  // 난간 윗면은 바닥+1.05m라 걸어서는 못 넘고, 점프·경공으로는 넘어 탈출할 수 있다.
  const bw = f.balconyW / 2, bd = f.balconyD / 2, railTop = f.railTopY, rt = 0.14;
  if (f.floor === 1) {
    out.push(collider(-bw, -1.8, bd - rt, bd, railTop, "rail", f.y));
    out.push(collider(1.8, bw, bd - rt, bd, railTop, "rail", f.y));
  } else {
    out.push(collider(-bw, bw, bd - rt, bd, railTop, "rail", f.y));
  }
  out.push(collider(-bw, bw, -bd, -bd + rt, railTop, "rail", f.y));
  out.push(collider(-bw, -bw + rt, -bd, bd, railTop, "rail", f.y));
  out.push(collider(bw - rt, bw, -bd, bd, railTop, "rail", f.y));
  // 발코니 기둥(처마 받침): 정문 앞 중심은 비운다.
  for (const px of [-bw + 0.45, -17, -13, -8, -3.6, 3.6, 8, 13, 17, bw - 0.45]) {
    if (Math.abs(px) >= bw - 0.2 && Math.abs(px) > 14) continue;
    out.push(collider(px - 0.18, px + 0.18, bd - 0.62, bd - 0.26, f.y + 3.7, "pillar", f.y));
    out.push(collider(px - 0.18, px + 0.18, -bd + 0.26, -bd + 0.62, f.y + 3.7, "pillar", f.y));
  }
  for (const pz of [-bd + 0.45, -9, -5, 0, 5, 9, bd - 0.45]) {
    out.push(collider(-bw + 0.26, -bw + 0.62, pz - 0.18, pz + 0.18, f.y + 3.7, "pillar", f.y));
    out.push(collider(bw - 0.62, bw - 0.26, pz - 0.18, pz + 0.18, f.y + 3.7, "pillar", f.y));
  }
  // 실내 기둥 두 줄.
  for (const px of [-12, -6, 0, 6]) for (const pz of [-5, 5]) {
    if (px > STAIR_BAY.minX - 1 && pz < 0) continue;
    out.push(collider(px - 0.22, px + 0.22, pz - 0.22, pz + 0.22, top, "column", f.y));
  }
  return out;
}

function stairColliders() {
  const out = [];
  for (const f of YELLOW_CRANE_FLOORS.slice(0, -1)) {
    const y = f.y, midY = y + FLIGHT_RISE, topY = y + FLOOR_RISE;
    // 계단실 구멍 가장자리 난간(위층 바닥에서 떨어지지 않게). 서쪽 난간은
    // 앞마당 북쪽 끝(z=-6.8)까지 이어야 한다. z=-5.8에서 끊으면 앞마당보다
    // 북쪽 1m 구간이 서쪽 바닥과 구멍 사이 무난간 틈이 돼 옆으로 떨어진다
    // (2027-01-01 5층 제보). 출구는 앞마당 깊이만큼(z -9.4..-6.8, 2.6m) 비운다.
    out.push(collider(STAIR_BAY.minX - 0.07, STAIR_BAY.minX + 0.07, -6.8, STAIR_BAY.maxZ, topY + 1.05, "stair-rail", topY));
    out.push(collider(STAIR_BAY.minX, STAIR_BAY.maxX, STAIR_BAY.maxZ - 0.07, STAIR_BAY.maxZ + 0.07, topY + 1.05, "stair-rail", topY));
    // 앞마당 북쪽 가장자리는 2~4층에서는 다음 층 아래 flight 입구라 비우지만,
    // 5층 앞마당 북쪽은 이어지는 계단이 없어 구멍으로 떨어진다. 최상층만 막는다.
    if (f.floor === FLOOR_COUNT - 1)
      out.push(collider(STAIR_BAY.minX, 10.6, -6.87, -6.73, topY + 1.05, "stair-rail", topY));
    // 중간참 가장자리 난간. 동쪽(x=14.0)도 비우면 아래층 바닥으로 떨어진다.
    out.push(collider(7.33, 7.47, -3.2, STAIR_BAY.maxZ, midY + 1.05, "stair-rail", midY));
    out.push(collider(7.4, 14.0, STAIR_BAY.maxZ - 0.07, STAIR_BAY.maxZ + 0.07, midY + 1.05, "stair-rail", midY));
    out.push(collider(13.93, 14.07, -3.2, STAIR_BAY.maxZ, midY + 1.05, "stair-rail", midY));
    // 두 flight 사이 난간: 경사를 따라 4토막으로 나눈 충돌체.
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      out.push(collider(10.63, 10.77, -6.8 + FLIGHT_RUN * t0, -6.8 + FLIGHT_RUN * t1,
        y + FLIGHT_RISE * t1 + 1.0, "stair-rail", y + FLIGHT_RISE * t0));
      // 위 flight 쪽 칸막이 난간은 첫 디딤판(z=-0.6)보다 1.3m 남쪽에서 끊는다.
      // 북쪽 난간과 첫 디딤판 사이 1.8m 평지 띠에서 꺾어 들어갈 수 있어야 한다.
      out.push(collider(10.63, 10.77, -1.9 - (FLIGHT_RUN - 1.3) * t1, -1.9 - (FLIGHT_RUN - 1.3) * t0,
        midY + FLIGHT_RISE * t1 + 1.0, "stair-rail", midY + FLIGHT_RISE * t0));
      // 바깥쪽 난간(아래 flight 서쪽·위 flight 동쪽).
      out.push(collider(7.33, 7.47, -6.8 + FLIGHT_RUN * t0, -6.8 + FLIGHT_RUN * t1,
        y + FLIGHT_RISE * t1 + 1.0, "stair-rail", y + FLIGHT_RISE * t0));
      out.push(collider(13.93, 14.07, -0.6 - FLIGHT_RUN * t1, -0.6 - FLIGHT_RUN * t0,
        midY + FLIGHT_RISE * t1 + 1.0, "stair-rail", midY + FLIGHT_RISE * t0));
    }
  }
  return out;
}

// 실내 가구 충돌체. bottom이 있어 위층 가구가 아래층을 막지는 않지만, 가구는
// 층마다 같은 자리(스택)에 두고 주제 장식만 바꾼다. 문→계단 동선과
// 정면 조망 통로(|x|<3.4, z>0)는 비운다.
export const FURNITURE_STACKS = Object.freeze([
  { cx: -10.5, cz: -7.7, w: 8, d: 1.6, h: 1.15 },   // 뒤편 제단/서책장
  { cx: -1.5, cz: -8.1, w: 6, d: 1.1, h: 1.0 },     // 뒤편 공양상/족자장
  { cx: -15.4, cz: 0, w: 1.1, d: 10, h: 1.95 },     // 서쪽 병풍/서책장
  { cx: 15.4, cz: 3.5, w: 1.1, d: 7.5, h: 1.95 },   // 동쪽 병풍/탁자
  { cx: -11, cz: 4.2, w: 3.4, d: 1.25, h: 0.8 },
  { cx: -5, cz: 5.4, w: 3.4, d: 1.25, h: 0.8 },
  { cx: 4.2, cz: 5.4, w: 3.4, d: 1.25, h: 0.8 },
  { cx: 11.5, cz: 4.2, w: 3.4, d: 1.25, h: 0.8 },
  { cx: -7.5, cz: -3.2, w: 4.6, d: 1.5, h: 0.9 },
  { cx: 0.5, cz: -3.8, w: 3.4, d: 1.25, h: 0.85 },
]);
function furnitureColliders() {
  const out = [];
  for (const f of YELLOW_CRANE_FLOORS)
    for (const s of FURNITURE_STACKS)
      out.push(collider(s.cx - s.w / 2, s.cx + s.w / 2, s.cz - s.d / 2, s.cz + s.d / 2,
        f.y + s.h, "furniture", f.y));
  return out;
}

export const YELLOW_CRANE_COLLIDERS = Object.freeze([
  ...YELLOW_CRANE_FLOORS.flatMap(floorColliders),
  ...stairColliders(),
  ...furnitureColliders(),
]);

// 1층 발코니 입구 경사로(문턱 걸림 방지): 마당 지면(-0.19) → 발코니 바닥(0.24).
export const YELLOW_CRANE_ENTRY_RAMP = Object.freeze({
  minX: -1.8, maxX: 1.8, minZ: YELLOW_CRANE_FLOORS[0].balconyD / 2 - 0.1,
  maxZ: YELLOW_CRANE.d / 2, z0: YELLOW_CRANE.d / 2, z1: YELLOW_CRANE_FLOORS[0].balconyD / 2 - 0.1,
  y0: -0.19, y1: FIRST_FLOOR_Y,
});

/** 로컬 좌표 → 월드 좌표 (90도 단위 회전). */
export function localToWorld(lx, lz, base = YELLOW_CRANE) {
  const c = Math.round(Math.cos(base.rotationY)), s = Math.round(Math.sin(base.rotationY));
  return { x: base.x + lx * c + lz * s, z: base.z - lx * s + lz * c };
}

/** 월드 좌표 → 로컬 좌표. */
export function worldToLocal(x, z, base = YELLOW_CRANE) {
  const c = Math.round(Math.cos(base.rotationY)), s = Math.round(Math.sin(base.rotationY));
  const dx = x - base.x, dz = z - base.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** 로컬 사각형 → 월드 AABB(중심·크기). */
export function localRectToWorld(r, base = YELLOW_CRANE) {
  const a = localToWorld(r.minX, r.minZ, base);
  const b = localToWorld(r.maxX, r.maxZ, base);
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
  const minZ = Math.min(a.z, b.z), maxZ = Math.max(a.z, b.z);
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2,
    w: maxX - minX, d: maxZ - minZ };
}

function floorAtY(y) {
  let best = 1, bestDist = Infinity;
  for (const f of YELLOW_CRANE_FLOORS) {
    const dist = Math.abs(y - f.y);
    if (dist < bestDist) { bestDist = dist; best = f.floor; }
  }
  return best;
}

/**
 * 온디맨드 상태 판정. local = {x, y, z} (건물 로컬, y는 기단 기준 발 높이).
 * 밖이면 실내 전부 OFF, 안/발코니/계단이면 현재 층 ±1만 ON이다.
 */
export function multifloorStateAt(local) {
  const { x, y, z } = local;
  const floor = floorAtY(y);
  const f = YELLOW_CRANE_FLOORS[floor - 1];
  const inCore = Math.abs(x) <= f.coreW / 2 && Math.abs(z) <= f.coreD / 2;
  const inBalcony = Math.abs(x) <= f.balconyW / 2 && Math.abs(z) <= f.balconyD / 2;
  const inBay = x >= STAIR_BAY.minX && x <= STAIR_BAY.maxX &&
    z >= STAIR_BAY.minZ && z <= STAIR_BAY.maxZ;
  const yInTower = y >= -0.6 && y <= YELLOW_CRANE_FLOORS.at(-1).y + 2.6;
  let zone = "outside";
  if (yInTower && inBay && Math.abs(y - f.y) > 0.55) zone = "stair";
  else if (yInTower && inCore) zone = "inside";
  else if (yInTower && inBalcony && Math.abs(y - f.y) <= 1.6) zone = "balcony";
  const activeFloors = zone === "outside" ? []
    : [floor - 1, floor, floor + 1].filter((n) => n >= 1 && n <= FLOOR_COUNT);
  return {
    zone,
    floor: zone === "outside" ? null : floor,
    activeFloors,
    interiorOn: activeFloors.length > 0,
    upperInteriorOn: activeFloors.some((n) => n >= 2),
  };
}

/** 1층 정문에서 5층 발코니까지 실제로 걸어가는 동선(연속성 검증용 폴리라인). */
export function yellowCraneRoute() {
  const pts = [
    { x: 0, y: -0.19, z: 15.2, label: "yard" },
    { x: 0, y: FIRST_FLOOR_Y, z: 12.4, label: "entry-ramp" },
    { x: 0, y: FIRST_FLOOR_Y, z: 9.2, label: "door" },
    { x: 0, y: FIRST_FLOOR_Y, z: 1.5, label: "floor-1" },
    { x: 6.8, y: FIRST_FLOOR_Y, z: -8.1, label: "stair-approach-1" },
    { x: 9, y: FIRST_FLOOR_Y, z: -8.1, label: "stair-start-1" },
  ];
  for (const f of YELLOW_CRANE_FLOORS.slice(0, -1)) {
    const y = f.y, midY = y + FLIGHT_RISE, topY = y + FLOOR_RISE;
    pts.push(
      { x: 9, y: midY, z: -3.2, label: `flight-${f.floor}-lower` },
      { x: 9, y: midY, z: 0.6, label: `landing-approach-${f.floor}` },
      { x: 12.4, y: midY, z: 0.6, label: `landing-${f.floor}` },
      { x: 12.4, y: topY, z: -4.2, label: `flight-${f.floor}-upper` },
      { x: 12.4, y: topY, z: -8.1, label: `arrival-${f.floor + 1}` },
      { x: 9, y: topY, z: -8.1, label: `floor-${f.floor + 1}` },
    );
  }
  const top = YELLOW_CRANE_FLOORS.at(-1);
  pts.push(
    { x: 6.8, y: top.y, z: -8.1, label: "floor-5-exit" },
    { x: 6.8, y: top.y, z: 2, label: "floor-5-hall" },
    { x: 0, y: top.y, z: 4, label: "floor-5" },
    { x: 0, y: top.y, z: top.coreD / 2 + 0.8, label: "balcony-door-5" },
    { x: 0, y: top.y, z: top.balconyD / 2 - 0.75, label: "balcony-5" },
  );
  return pts;
}

/** 현판 부피와 교차하는 장애물 수(문기둥·등롱·처마·들보). 0이어야 한다. */
export function signPenetrationCount() {
  const s = YELLOW_CRANE_SIGN;
  const sign = { minX: -s.signW / 2, maxX: s.signW / 2, minY: s.signBottomY,
    maxY: s.signTopY, minZ: s.signBackZ - 0.06, maxZ: s.signPlaneZ };
  const obstacles = [
    { minX: -s.pillarX - s.pillarR, maxX: -s.pillarX + s.pillarR, minY: 0,
      maxY: s.pillarTopY, minZ: s.pillarZ - s.pillarR, maxZ: s.pillarZ + s.pillarR },
    { minX: s.pillarX - s.pillarR, maxX: s.pillarX + s.pillarR, minY: 0,
      maxY: s.pillarTopY, minZ: s.pillarZ - s.pillarR, maxZ: s.pillarZ + s.pillarR },
    { minX: -s.lampX - 0.2, maxX: -s.lampX + 0.2, minY: 0, maxY: s.lampTopY,
      minZ: s.lampZ - 0.2, maxZ: s.lampZ + 0.2 },
    { minX: s.lampX - 0.2, maxX: s.lampX + 0.2, minY: 0, maxY: s.lampTopY,
      minZ: s.lampZ - 0.2, maxZ: s.lampZ + 0.2 },
    // 처마 앞끝 띠와 그 아래 들보: 현판 윗변보다 위에 있다.
    { minX: -YELLOW_CRANE_FLOORS[0].eaveW / 2, maxX: YELLOW_CRANE_FLOORS[0].eaveW / 2,
      minY: s.eaveBottomY, maxY: s.eaveBottomY + 0.8, minZ: s.wallFrontZ, maxZ: s.eaveFrontZ },
    { minX: -YELLOW_CRANE_FLOORS[0].balconyW / 2, maxX: YELLOW_CRANE_FLOORS[0].balconyW / 2,
      minY: s.beamY, maxY: s.beamY + 0.3, minZ: s.wallFrontZ, maxZ: s.eaveFrontZ },
  ];
  const overlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX &&
    a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;
  return obstacles.filter((o) => overlap(sign, o)).length;
}

/** 드로우콜 계획(메시 수): 밖=외피+간판, 안=외피+활성 실내(간판 숨김). */
export const YELLOW_CRANE_DRAW_PLAN = Object.freeze({
  exteriorMeshes: 11, // 층별 병합 외피 5 + 지붕 1 + 층별 창호 발광 인스턴스 5 (층별 반투명용)
  signMeshes: 6, // 현판 받침·글씨·이름표·세로간판 2·등롱 인스턴스 1
  interiorMeshesPerFloor: 4, // 실내 1 + 마루 상판 1 + 천장 들보 1 + 등롱 인스턴스 1
  outside: 17,
  insideTwoFloors: 19,
  insideThreeFloors: 23,
});
