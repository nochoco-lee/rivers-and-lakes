// arena-kit-spec.js — 연무대/비무장 키트 순수 기하 (THREE·DOM 없음 → 노드 테스트 가능)
// 2026-12-29 Phase: 연무대·초반 콘텐츠 파일럿(소림·항주).
// 거점 레이아웃의 `arena` 요소에 `stage` 설정이 있으면 이 함수가 높인 돌 연무대의
// 플랫폼·충돌체·소품·상호작용 지점을 계산한다. 메시 생성은 arena-kit.js,
// 충돌 시뮬레이션 검증은 tests/arena-pilot.test.ts가 같은 식을 쓴다.
//
// 걷기 규칙 (collision-core.js):
//   · 연무대 상판·계단은 모두 platform.step=true → 표면 높이(surfaceHeightAt)에서 제외되어
//     경사 판정에 걸리지 않는다.
//   · 계단 단(step)과 상판의 collider도 step=true → 발끝 높이 + STEP_UP(0.42) 안이면 통과.
//   · 높이 h(0.5)는 지면(0)에서 바로 못 올라가고(0.5 > 0.42) 계단을 밟아야만 오른다.
//       지면 0 → 낮은 단 h/3(0.167) → 높은 단 2h/3(0.333) → 상판 h(0.5)
//     각 오름 폭 0.167 < STEP_UP, 모두 통과.

export const ARENA_STEP_UP = 0.42; // collision-core.STEP_UP 미러 (테스트·검증용 상수)
export const ARENA_DEFAULT_STAGE = {
  w: 14, d: 12, h: 0.5, stepDepth: 0.55, stepHalf: 3.2, railGap: 4.0,
};

// 문파·지역 팔레트 (따뜻한 황토·주홍·회색 돌 / 강남 백벽·청기와·붉은 기둥)
export const ARENA_STYLES = {
  shaolin: {
    name: "소림 연무대", bannerText: "少林", bannerColor: 0xb5372a, pillar: 0x9c8a6e,
    pillarBand: 0x7a2a22, stone: 0xcfc2a6, stoneDark: 0x9a8a70, paving: 0xcbb994,
    roof: 0x8f4e2a, wood: 0x6a4a2e, accent: 0xb5372a, brazier: 0xff8a3a,
  },
  jiangnan: {
    name: "항주 비무장", bannerText: "比武", bannerColor: 0x2f6a78, pillar: 0xb8b2a4,
    pillarBand: 0x8a3a2a, stone: 0xd8d2c2, stoneDark: 0x9a9690, paving: 0xc9c2b4,
    roof: 0x4a5a66, wood: 0x7a4a30, accent: 0xa03a2a, brazier: 0xffa050,
  },
};

const num = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** 쪽(side)별 바깥 방향 단위 벡터 (u=x, v=z). */
const SIDE_DIR = {
  south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0],
};

/**
 * `arena` 요소의 stage 설정을 해석해 연무대 전체 배치를 계산한다.
 * stage가 없으면 null (기존의 평평한 연무장 바닥 그대로).
 */
export function arenaStageSpec(el) {
  if (!el || !el.stage) return null;
  const st = el.stage;
  const style = ARENA_STYLES[st.style] ? st.style : "jiangnan";
  const w = Math.max(8, num(st.w, ARENA_DEFAULT_STAGE.w));
  const d = Math.max(8, num(st.d, ARENA_DEFAULT_STAGE.d));
  const h = Math.min(0.6, Math.max(0.34, num(st.h, ARENA_DEFAULT_STAGE.h)));
  const hw = w / 2, hd = d / 2;
  const cx = num(el.x, 0), cz = num(el.z, 0), by = num(el.baseY, 0);
  const cw = Math.max(w + 8, num(el.w, w + 16));
  const cd = Math.max(d + 8, num(el.d, d + 16));
  const chw = cw / 2, chd = cd / 2;
  const stepDepth = num(st.stepDepth, ARENA_DEFAULT_STAGE.stepDepth);
  const stepHalf = Math.min(Math.min(hw, hd) - 1.2, num(st.stepHalf, ARENA_DEFAULT_STAGE.stepHalf));
  const railGap = num(st.railGap, ARENA_DEFAULT_STAGE.railGap);
  let steps = Array.isArray(st.steps) && st.steps.length
    ? [...new Set(st.steps.filter((s) => SIDE_DIR[s]))] : ["south", "north"];
  if (steps.length < 2) { // 최소 두 면에 계단 (상판이 막히지 않게)
    const have = new Set(steps);
    for (const s of ["south", "north", "east", "west"]) if (!have.has(s)) { steps.push(s); break; }
  }

  const platforms = [], colliders = [], stepFlights = [];

  // ── 상판 (걷기 단차) ─────────────────────────────────────────
  platforms.push({ x: cx, z: cz, w, d, top: by + h, step: true });
  colliders.push({ x: cx, z: cz, w, d, top: by + h, step: true, kind: "stage" });

  // ── 계단: 낮은 단(h/3) → 높은 단(2h/3) → 상판(h) ────────────
  const stepTops = [h / 3, (h * 2) / 3];
  for (const side of steps) {
    const [du, dv] = SIDE_DIR[side];
    const alongX = du !== 0; // 동/서쪽 계단이면 z 축으로 펼친다
    for (let k = 0; k < 2; k++) { // k=0: 낮은 단(바깥), k=1: 높은 단(상판에 붙음)
      const out0 = (alongX ? hw : hd) + k * stepDepth;
      const out1 = out0 + stepDepth;
      const mid = (out0 + out1) / 2;
      const top = by + stepTops[k];
      const px = cx + du * mid, pz = cz + dv * mid;
      const sw = alongX ? stepDepth : stepHalf * 2;
      const sd = alongX ? stepHalf * 2 : stepDepth;
      platforms.push({ x: px, z: pz, w: sw, d: sd, top, step: true });
      colliders.push({ x: px, z: pz, w: sw, d: sd, top, step: true, kind: "step" });
    }
    const edge = (alongX ? hw : hd);
    const mid = edge + stepDepth; // 두 단의 가운데 지점
    stepFlights.push({
      side, dx: du, dz: dv,
      x: cx + du * mid, z: cz + dv * mid,
      half: stepHalf, depth: stepDepth * 2, top: by + h,
      tops: stepTops.map((t) => by + t),
    });
  }

  // ── 난간: 계단이 없는 두 면에 낮은 목난간 (가운데 4m 출입구) ──
  const railSides = ["east", "west", "south", "north"].filter((s) => !steps.includes(s));
  const rails = [];
  for (const side of railSides) {
    const [du, dv] = SIDE_DIR[side];
    const alongX = du !== 0; // 동/서 쪽 난간은 z 축을 따라간다
    const span = 2 * ((alongX ? hd : hw) - 0.35);
    const segLen = Math.max(0.8, (span - railGap) / 2);
    const edge = (alongX ? hw : hd) - 0.1;
    const railTop = by + h + 0.9;
    for (const sign of [-1, 1]) {
      const offset = sign * (railGap / 2 + segLen / 2);
      const px = cx + du * edge + (alongX ? 0 : offset);
      const pz = cz + dv * edge + (alongX ? offset : 0);
      const rw = alongX ? 0.14 : segLen;
      const rd = alongX ? segLen : 0.14;
      colliders.push({ x: px, z: pz, w: rw, d: rd, top: railTop, kind: "rail" });
      rails.push({ x: px, z: pz, w: rw, d: rd, top: railTop, alongX, len: segLen });
    }
  }

  // ── 네 모서리 돌기둥 (화로/등불 얹음) ───────────────────────
  const pillars = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = cx + sx * (hw + 0.5), pz = cz + sz * (hd + 0.5);
    pillars.push({ x: px, z: pz, top: by + 3.05 });
    colliders.push({ x: px, z: pz, w: 0.55, d: 0.55, top: by + 3.05, kind: "pillar" });
  }

  // ── 무대 앞 상징물: 사자석/석등(±4.9, +8.9), 향로/화분(-7.6, +12.2) ──
  const front = {
    lions: [{ x: cx - 4.9, z: cz + 8.9 }, { x: cx + 4.9, z: cz + 8.9 }],
    incense: { x: cx - 7.6, z: cz + 12.2 },
  };
  if (style === "shaolin") {
    for (const l of front.lions) colliders.push({ x: l.x, z: l.z, w: 0.78, d: 0.98, top: by + 1.4, kind: "lion" });
    colliders.push({ x: front.incense.x, z: front.incense.z, w: 1.0, d: 1.0, top: by + 1.15, kind: "incense" });
  } else {
    for (const l of front.lions) colliders.push({ x: l.x, z: l.z, w: 0.4, d: 0.4, top: by + 2.7, kind: "stonelantern" });
    colliders.push({ x: front.incense.x, z: front.incense.z, w: 0.86, d: 0.86, top: by + 1.7, kind: "pinepot" });
  }

  // ── 의뢰 게시판: 남쪽 입구 오른편(+6.2, +11.4), 남쪽(+z)을 향한다 ──
  const board = { x: cx + 6.2, z: cz + 11.4, w: 2.6, d: 0.4, top: by + 2.55 };
  colliders.push({ x: board.x, z: board.z, w: board.w, d: board.d, top: board.top, kind: "board" });

  // ── 깃발 기둥: 입구 양옆(±9.4, +10.6) ───────────────────────
  const banners = [{ x: cx - 9.4, z: cz + 10.6 }, { x: cx + 9.4, z: cz + 10.6 }];
  for (const b of banners) colliders.push({ x: b.x, z: b.z, w: 0.3, d: 0.3, top: by + 4.4, kind: "banner" });

  // ── 북·징: 무대 좌우 앞쪽 (±10.3, +5.7) ─────────────────────
  const drum = { x: cx + 10.3, z: cz + 5.7, top: by + 1.95 };
  const gong = { x: cx - 10.3, z: cz + 5.7, top: by + 2.0 };
  colliders.push({ x: drum.x, z: drum.z, w: 1.3, d: 0.9, top: drum.top, kind: "drum" });
  colliders.push({ x: gong.x, z: gong.z, w: 1.3, d: 0.5, top: gong.top, kind: "gong" });

  // ── 목인항: 계단이 없는 쪽 가장자리 4기 일렬 (기본 서쪽 -11.2, -4.5..+4.5) ──
  const dummySide = !steps.includes("west") ? -1 : 1;
  const dummies = [];
  for (const v of [-4.5, -1.5, 1.5, 4.5]) {
    const px = cx + dummySide * 11.2, pz = cz + v;
    dummies.push({ x: px, z: pz, y: by });
    colliders.push({ x: px, z: pz, w: 0.7, d: 0.7, top: by + 2.2, kind: "dummy" });
  }

  // ── 병기 거치대: 계단이 없는 쪽 가장자리 3좌 (기본 동쪽 11.4, -4.2/-1.8/+0.4) ──
  const rackSide = !steps.includes("east") ? 1 : -1;
  const racks = [];
  for (const v of [-4.2, -1.8, 0.4]) {
    const px = cx + rackSide * 11.4, pz = cz + v;
    racks.push({ x: px, z: pz });
    colliders.push({ x: px, z: pz, w: 0.5, d: 1.9, top: by + 1.6, kind: "rack" });
  }

  // ── 관람 차양 + 긴 의자 줄: 북쪽 가장자리 서쪽 — 북쪽 계단 통행로(|u|<3.2)를 비운다 ──
  const awning = { x: cx - 7.4, z: cz - 11.2, w: 7.6, d: 2.8, postH: 2.7 };
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    colliders.push({ x: awning.x + sx * 3.6, z: awning.z + sz * 1.2, w: 0.18, d: 0.18,
      top: by + awning.postH, kind: "awning" });
  const benches = [];
  for (const u of [-2.4, 0, 2.4]) {
    const bx = awning.x + u, bz = cz - 10.8;
    benches.push({ x: bx, z: bz });
    colliders.push({ x: bx, z: bz, w: 2.2, d: 0.6, top: by + 0.5, kind: "bench" });
  }

  // ── 상호작용 지점 (tryInteract가 사용) ──────────────────────
  const stations = [
    { kind: "dummies", x: cx + dummySide * 11.2, z: cz, y: by, title: "목인항",
      points: dummies.map((p) => ({ x: p.x, z: p.z })), radius: 2.6 },
    { kind: "board", x: board.x, z: board.z, y: by, title: "의뢰 게시판", radius: 2.9 },
  ];

  return {
    style, cx, cz, by, w, d, h, hw, hd, cw, cd, chw, chd,
    steps, stepFlights, stepTops: stepTops.map((t) => by + t),
    platforms, colliders, rails, pillars, banners, drum, gong, dummies, racks,
    awning, benches, board, front, stations,
    paving: { x: cx, z: cz, w: cw, d: cd, top: by + 0.07 },
  };
}

/**
 * collision-core.js 가 읽는 모양(minX/maxX/minZ/maxZ)으로 변환한다.
 * 런타임은 physics.addPlatform/addCollider 로 같은 값을 등록하고,
 * 노드 테스트는 이 배열로 실제 걷기 시뮬레이션을 돌린다.
 */
export function arenaCollision(spec) {
  if (!spec) return { platforms: [], colliders: [], ramps: [] };
  const box = (b) => ({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
    minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, top: b.top });
  return {
    platforms: spec.platforms.map((p) => ({ ...box(p), step: true, roofRect: null })),
    colliders: spec.colliders.map((c) => ({ ...box(c), step: !!c.step, water: false })),
    ramps: [],
  };
}
