// gate-join-plan.js — 문·성벽/담장 접합 계획 (순수 계산, THREE·DOM 없음)
//
// 2027-01-02 사용자 보고: "무한 동문이 이상해 문이 쌩뚱맞은데있어."
// 성문 패방은 폭 9m 남짓인데 성벽 구멍은 거점에 따라 16.8~44.8m라,
// 패방이 성벽에서 떨어져 풀밭에 홀로 선 것처럼 보였다. 안쪽 담장 문도
// 구멍 19.6m에 패방만 서 있거나, 일부는 담장이 문을 가로막고 있었다.
//
// 이 계획은 레이아웃 데이터만으로 전 거점 문 접합을 계산한다:
//  · 문이 성벽/담장 선 위에 있으면 구멍 양옆을 같은 벽으로 메워
//    문 구멍을 패방 폭(10.4m)에 맞춘다 (fills).
//  · 성벽 문은 구멍 위에 인방·지붕을 얹어 성문루로 잇는다 (lintel/roof).
//  · 벽이 문을 가로막으면 그 구간을 문 구멍만큼 잘라 낸다 (splits).
// 실제 거점 빌더(hub-layout)·실루엣(hub-preview-plan)·관도 성문 접근
// (imperial-road)이 같은 계획을 쓴다.

export const GATE_OPENING_HALF = 5.2;

function barrierSegments(elements) {
  const out = [];
  elements.forEach((el, index) => {
    if (!el || (el.kind !== "wall" && el.kind !== "fence")) return;
    const w = el.w || 10, d = el.d || 1.2;
    const horizontal = w >= d;
    out.push({
      index, kind: el.kind, x: el.x, z: el.z, w, d,
      h: el.h || (el.kind === "wall" ? 4.5 : 1.1),
      color: el.color, baseY: el.baseY || 0, horizontal,
      line: horizontal ? el.z : el.x,
      lo: horizontal ? el.x - w / 2 : el.z - d / 2,
      hi: horizontal ? el.x + w / 2 : el.z + d / 2,
      thick: horizontal ? d : w,
    });
  });
  return out;
}

export function gateJoinPlan(elements = []) {
  const barriers = barrierSegments(elements);
  const walls = barriers.filter((b) => b.kind === "wall").map((b) => ({
    minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
    minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2,
  }));
  const ring = walls.length ? {
    minX: Math.min(...walls.map((w) => w.minX)),
    maxX: Math.max(...walls.map((w) => w.maxX)),
    minZ: Math.min(...walls.map((w) => w.minZ)),
    maxZ: Math.max(...walls.map((w) => w.maxZ)),
  } : null;

  const gates = [], fills = [], cuts = new Map();
  elements.forEach((el, index) => {
    if (!el || el.kind !== "gate" || el.style === "yard_gate") return;
    const eastWest = Math.abs(Math.sin(el.rotationY || 0)) > 0.5;
    const axis = eastWest ? el.z : el.x;
    const lineCoord = eastWest ? el.x : el.z;
    // 문과 같은 선 위에 있는 벽/담장 구간만 본다 (선에서 3m 넘게 떨어진
    // 산문 패방은 벽에 붙은 문이 아니라 길목 문이라 그대로 둔다).
    const candidates = barriers.filter((b) =>
      b.horizontal !== eastWest &&
      Math.abs(b.line - lineCoord) < 3 &&
      axis > b.lo - 40 && axis < b.hi + 40);
    if (!candidates.length) return;
    candidates.sort((a, b) =>
      Math.abs(a.line - lineCoord) - Math.abs(b.line - lineCoord));
    const kind = candidates[0].kind;
    const line = candidates.filter((b) => b.kind === kind)
      .sort((a, b) => a.lo - b.lo);
    let prev = null, next = null, blocked = null;
    for (const b of line) {
      if (b.hi <= axis && (!prev || b.hi > prev.hi)) prev = b;
      if (b.lo >= axis && (!next || b.lo < next.lo)) next = b;
      if (b.lo < axis && b.hi > axis) blocked = b;
    }
    if (!blocked && (!prev || !next)) return; // 벽 끝 너머의 문 — 접합 대상 아님
    const gapStart = blocked ? blocked.lo : prev.hi;
    const gapEnd = blocked ? blocked.hi : next.lo;
    const ref = blocked || prev || next;
    const openLo = axis - GATE_OPENING_HALF, openHi = axis + GATE_OPENING_HALF;
    const gateFills = [];
    const addFill = (from, to) => {
      if (to - from < 0.3) return;
      const mid = (from + to) / 2, len = to - from;
      const fill = eastWest
        ? { x: lineCoord, z: mid, w: ref.thick, d: len }
        : { x: mid, z: lineCoord, w: len, d: ref.thick };
      Object.assign(fill, { h: ref.h, color: ref.color, baseY: ref.baseY,
        kind, gateSign: el.sign || null });
      gateFills.push(fill); fills.push(fill);
    };
    if (!blocked) { addFill(gapStart, openLo); addFill(openHi, gapEnd); }
    if (blocked) {
      if (!cuts.has(blocked.index)) cuts.set(blocked.index, []);
      cuts.get(blocked.index).push([openLo, openHi]);
    }
    // 성벽 문은 구멍 위 인방·지붕으로 양옆 벽을 잇는다 (성문루).
    let lintel = null, roof = null;
    if (kind === "wall" && ref.h >= 4) {
      const span = GATE_OPENING_HALF * 2 + 1.2;
      lintel = eastWest
        ? { x: lineCoord, z: axis, w: ref.thick + 0.8, d: span }
        : { x: axis, z: lineCoord, w: span, d: ref.thick + 0.8 };
      Object.assign(lintel, { y0: ref.baseY + ref.h - 0.9,
        y1: ref.baseY + ref.h + 0.15, color: ref.color, gateSign: el.sign || null });
      roof = eastWest
        ? { x: lineCoord, z: axis, w: ref.thick + 2.2, d: span + 1.6 }
        : { x: axis, z: lineCoord, w: span + 1.6, d: ref.thick + 2.2 };
      Object.assign(roof, { y0: lintel.y1, y1: lintel.y1 + 0.4,
        color: 0x4a4a55, gateSign: el.sign || null });
    }
    const perimeter = kind === "wall" && ring &&
      Math.min(Math.abs(el.x - ring.minX), Math.abs(el.x - ring.maxX),
        Math.abs(el.z - ring.minZ), Math.abs(el.z - ring.maxZ)) <= 12;
    gates.push({
      index, sign: el.sign || null, x: el.x, z: el.z,
      rotationY: el.rotationY || 0, eastWest, barrierKind: kind,
      gapStart, gapEnd, gapWidth: gapEnd - gapStart,
      openingHalf: GATE_OPENING_HALF, blocked: !!blocked,
      fills: gateFills, lintel, roof, perimeter,
      outward: eastWest ? { x: Math.sign(el.x) || 1, z: 0 }
        : { x: 0, z: Math.sign(el.z) || 1 },
      junction: eastWest ? { x: 0, z: el.z } : { x: el.x, z: 0 },
    });
  });

  // 벽이 문을 막는 구간은 문 구멍을 잘라 낸 조각들로 바꾼다.
  const splits = new Map();
  for (const [index, gateCuts] of cuts) {
    const b = barriers.find((s) => s.index === index);
    if (!b) continue;
    const sorted = gateCuts.slice().sort((a, c) => a[0] - c[0]);
    const pieces = [];
    let cursor = b.lo;
    for (const [lo, hi] of [...sorted, [b.hi, b.hi]]) {
      if (lo - cursor > 0.3) {
        const mid = (cursor + lo) / 2, len = lo - cursor;
        pieces.push(b.horizontal
          ? { x: mid, z: b.z, w: len, d: b.d }
          : { x: b.x, z: mid, w: b.w, d: len });
      }
      cursor = Math.max(cursor, hi);
    }
    splits.set(index, pieces);
  }
  return { gates, fills, splits, walls, ring };
}
