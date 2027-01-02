// collision-core.js — 순수 충돌/지면 수학 (THREE·S·DOM 없음 → 노드 테스트에서 직접 검증)
// 2026-12-29 [#867] 분리: physics.js(브라우저 런타임)와 tests/navigation-clearance.test.ts가
// 같은 규칙을 쓰게 한다. physics.js는 이 함수들을 배열/공간 인덱스와 함께 감싸 내보낸다.
//
// 충돌체(collider): XZ AABB {minX,maxX,minZ,maxZ,top,bottom?} 또는 원 {circle:true,cx,cz,r,minX..maxX,top}.
//   - bottom이 있으면 그 아래(머리 높이가 bottom 이하)에서는 막지 않는다. 다층 건물 위층
//     난간·벽이 아랫면 없이 1층 입구까지 막아 옆으로 밀어내던 버그(2027-01-01 황학루) 수정.
//   - c.step === true 인 낮은 걷기 단차(마루·문턱·계단)는 feetY + STEP_UP 안이면 막지 않는다.
//     물(water)엔 step을 주지 않는다(경공 수면 달리기 규칙 유지).
//   - c.water === true 이고 opts.skipWater면 통과.
// 플랫폼(platform): 밟고 설 수 있는 윗면 {minX..maxX,top,roofRect?,step?}. step 플랫폼은
//   경사 판정(surfaceHeightAt)에서 제외한다 — 0.24m 실내 마루를 급경사 절벽으로 오인해
//   걸어 들어가지 못하던 버그(2026-12-29 [#867])의 수정.
// 경사로(ramp): {minX..maxX,minZ..maxZ,axis,h0,h1,kind,step?}. step 경사로는 마루·문턱으로
//   이어지는 낮은 걷기 경사로다 — 지면 높이(groundHeight)·스폰 높이에는 쓰이지만
//   경사 판정(surfaceHeightAt)·지형(terrainAt)에서는 step 플랫폼처럼 제외한다
//   (2026-12-30: 문 앞 경사로만 경사 판정에 남아 실내에서 밖으로 나갈 때 0.24m 문턱이
//   급경사로 막히던 '건물 나가기 문턱 걸림' 버그 수정).

import { isLowPlatformTop, isLowTerraceTop } from "./height-rules.js";

export const BODY_HEIGHT = 1.8;      // 충돌체 bottom 판정용 몸 높이 (머리 위치 = feetY + BODY_HEIGHT)
export const STEP_UP = 0.42;          // 낮은 걷기 단차를 그냥 올라서는 최대 높이 (m)
export const STEP_TOLERANCE = 0.12;   // 이미 올라선 상태(feetY >= top - 0.12)면 통과
export const GROUND_STEP_MAX = 0.55;  // groundHeight가 발끝 위로 받아 주는 최대 단차 (m)
// 경사 규칙 (코어 terrain.ts 미러, 2026-12-27 산 지형 개선)
export const PATH_MAX_GRADE = 0.38, MAX_WALK_GRADE = 0.7, CLIFF_MIN_GRADE = 1.4;
export const ROUGH_SPEED_FACTOR = 0.45, SLIDE_SPEED = 4.2;

// 회전 경사로(야외 다리 끝): rot 로컬 좌표 side(폭)·fwd(진행) 기준. h0=fwd -halfL 끝, h1=fwd +halfL 끝.
export function rampLocal(r, x, z) {
  const dx = x - r.rot.cx, dz = z - r.rot.cz;
  return { side: dx * r.rot.cos - dz * r.rot.sin, fwd: dx * r.rot.sin + dz * r.rot.cos };
}
export function rampContains(r, x, z) {
  if (r.rot) {
    const { side, fwd } = rampLocal(r, x, z);
    return Math.abs(side) <= r.rot.halfW && Math.abs(fwd) <= r.rot.halfL;
  }
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}
export function rampHeightAt(r, x, z) {
  if (r.rot) {
    const t = (rampLocal(r, x, z).fwd + r.rot.halfL) / Math.max(0.001, r.rot.halfL * 2);
    return r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t));
  }
  const t = r.axis === "z" ? (z - r.minZ) / Math.max(0.001, r.maxZ - r.minZ)
                           : (x - r.minX) / Math.max(0.001, r.maxX - r.minX);
  return r.h0 + (r.h1 - r.h0) * Math.min(1, Math.max(0, t));
}
export function rampGradient(r) { // 높이 기울기 벡터 (높아지는 방향, 크기=grade)
  if (r.rot) {
    const g = (r.h1 - r.h0) / Math.max(0.001, r.rot.halfL * 2);
    return { gx: g * r.rot.sin, gz: g * r.rot.cos };
  }
  if (r.axis === "z") return { gx: 0, gz: (r.h1 - r.h0) / Math.max(0.001, r.maxZ - r.minZ) };
  return { gx: (r.h1 - r.h0) / Math.max(0.001, r.maxX - r.minX), gz: 0 };
}
export function platformContains(p, x, z) {
  if (!p.rot) return x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ;
  const dx = x - p.rot.cx, dz = z - p.rot.cz;
  const side = dx * p.rot.cos - dz * p.rot.sin;
  const fwd = dx * p.rot.sin + dz * p.rot.cos;
  return Math.abs(side) <= p.rot.halfW && Math.abs(fwd) <= p.rot.halfL;
}
export function colliderContains(c, x, z) {
  if (c.circle) {
    const dx = x - c.cx, dz = z - c.cz;
    return dx * dx + dz * dz <= c.r * c.r;
  }
  return x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ;
}
/**
 * 물 구역(축 정렬 사각형)에서 rects(열린 전각 발자국 등)와 겹치는 부분을 도려낸 새 목록을 돌려준다.
 * 2027-01-02: 성도 무림맹 지부·개봉 서원 등 운하 물구역 위에 지은 열린 전각 10채는 실내 마루(수면 +0.18m)가
 * 물 사각형 안에 들어가 있어 플레이어가 문으로 들어가면 수영으로 가라앉았다. 물 사각형에서 건물
 * 발자국만큼을 빼서 실내·문턱을 마른 땅으로 만든다(겹친 사각형은 최대 4조각으로 분할, 회전·원형 물은 불변).
 */
export function carveWaterZonesByRects(waterZones, rects) {
  let out = waterZones.map((w) => ({ ...w }));
  for (const r of rects || []) {
    const next = [];
    for (const w of out) {
      if (w.rot || w.circle) { next.push(w); continue; }
      const ox = Math.min(w.maxX, r.maxX) - Math.max(w.minX, r.minX);
      const oz = Math.min(w.maxZ, r.maxZ) - Math.max(w.minZ, r.minZ);
      if (ox <= 1e-6 || oz <= 1e-6) { next.push(w); continue; }
      const mx1 = Math.max(w.minX, r.minX), mx2 = Math.min(w.maxX, r.maxX);
      if (r.minX > w.minX + 1e-6) next.push({ ...w, maxX: r.minX });
      if (r.maxX < w.maxX - 1e-6) next.push({ ...w, minX: r.maxX });
      if (r.minZ > w.minZ + 1e-6) next.push({ ...w, minX: mx1, maxX: mx2, maxZ: r.minZ });
      if (r.maxZ < w.maxZ - 1e-6) next.push({ ...w, minX: mx1, maxX: mx2, minZ: r.maxZ });
    }
    out = next;
  }
  return out;
}
export function waterAtFrom(waterZones, x, z) {
  for (const w of waterZones) {
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
    if (w.circle) {
      const dx = x - w.circle.cx, dz = z - w.circle.cz;
      if (dx * dx + dz * dz > w.circle.r * w.circle.r) continue;
    } else if (w.rot) {
      const dx = x - w.rot.cx, dz = z - w.rot.cz;
      const side = dx * w.rot.cos - dz * w.rot.sin;
      const fwd = dx * w.rot.sin + dz * w.rot.cos;
      if (Math.abs(side) > w.rot.halfW || Math.abs(fwd) > w.rot.halfL) continue;
    }
    return w;
  }
  return null;
}
/**
 * 거점 로컬 높이로 빌드한 충돌·플랫폼·경사로·물 구역을 기준고도만큼 들어 올린다.
 * 열린 건물 지붕 스트립 5장은 roofRect 객체 하나를 공유하므로, 스트립마다
 * wallTopY를 올리면 기준고도가 5배로 반영돼 지붕 위 발 높이보다 wallTopY가
 * 높아지고, 벽 안쪽 영역에서 지붕 플랫폼이 전부 제외돼 실내로 떨어진다
 * (2027-01-02 무한 황학서점 제보: 무한 기준고도 1.3m, wallTopY 5→11.5m,
 *  지붕 플랫폼 윗면 6.64~7.32m). 공유 객체는 한 번만 올린다.
 */
export function shiftElevationFrom(colliders, platforms, ramps, waterZones, dy) {
  if (!dy) return;
  for (const c of colliders) { c.top += dy; if (c.bottom != null) c.bottom += dy; }
  const shiftedRoofRects = new Set();
  for (const p of platforms) {
    p.top += dy;
    if (p.roofRect && !shiftedRoofRects.has(p.roofRect)) {
      shiftedRoofRects.add(p.roofRect);
      p.roofRect.wallTopY += dy;
    }
  }
  for (const r of ramps) { r.h0 += dy; r.h1 += dy; }
  for (const w of waterZones) w.surfaceY += dy;
}
export function groundHeightFrom(platforms, ramps, x, z, feetY, base = 0) {
  // 잠금·제외 없음: 발판 윗면이 발끝 + GROUND_STEP_MAX 안이면 누구든 그 위에 선다 (순수 물리).
  let g = base;
  for (const p of platforms) {
    if (!platformContains(p, x, z) || p.top > feetY + GROUND_STEP_MAX) continue;
    // 열린 건물 지붕 플랫폼은 실내(벽 윗면보다 아래)에서 천장으로 밟히면 안 된다.
    const rr = p.roofRect;
    if (rr && feetY < rr.wallTopY && x > rr.minX && x < rr.maxX && z > rr.minZ && z < rr.maxZ) continue;
    g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (!rampContains(r, x, z)) continue;
    const h = rampHeightAt(r, x, z);
    if (h <= feetY + GROUND_STEP_MAX) g = Math.max(g, h);
  }
  return g;
}
// 지형 표면 높이: 지붕 같은 좁은 플랫폼은 제외하고 테라스·비탈·산길만 본다.
// 경사 판정(오를 수 있는가)은 이 표면 기준으로 한다.
export function surfaceHeightAtFrom(platforms, colliders, ramps, x, z, base = 0) {
  let g = base;
  for (const p of platforms) {
    if (p.step) continue; // 걷기용 낮은 단차(실내 마루·문턱)는 경사 판정에서 뺀다
    if (p.kind === "overhead") continue; // 머리 위 구조물(성문 인방·지붕)은 지형이 아니다 —
    // 인방 플랫폼 top과 인방 충돌체 top이 같아 solid로 잡히면 문 아래 지면이
    // 인방 높이(무한 남문 6.77m)로 읽혀 경사 판정이 진입을 막고 점프해야 들어갔다
    // (2027-01-02 무한 남문 제보).
    if (p.roofRect) continue; // 지붕 플랫폼은 지형이 아니다 — 큰 전각(40x40 첨탑)의 넓은 지붕 띠가
    //                          문 앞에서 28m 절벽으로 오인되어 길을 막던 버그 수정 [#867]
    if (!platformContains(p, x, z)) continue;
    const area = p.rot ? p.rot.halfW * p.rot.halfL * 4
      : (p.maxX - p.minX) * (p.maxZ - p.minZ);
    // 테라스처럼 측면 충돌체 윗면과 같은 플랫폼은 지형이다 (지붕은 아니다).
    // bottom이 있는 충돌체(머리 위 인방 등)는 속이 찬 지형이 아니므로 solid에서 뺀다.
    const solid = colliders.some((c) => c.bottom == null &&
      Math.abs(c.top - p.top) < 0.01 && colliderContains(c, x, z));
    // 마루·문턱 같은 낮은 단차(<=0.35)는 걸어 오르는 발판이라 경사 판정에서 뺀다.
    // 넣으면 한 틱 이동으로 0.24m를 오르는 셈이 돼 급경사로 막힌다.
    // 다리 상판(p.bridge)은 아래가 수면·하상이어도 걸어 다니는 지형이다 — 기본 지형보다 1.2m
    // 넘게 높다는 이유로 경사 판정에서 빠지면 상판↔경사로 경계에서 절벽으로 막힌다.
    if (p.bridge || isLowTerraceTop(p.top, base) || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (r.step) continue; // 걷기 단차 경사로(문 앞 문턱)는 경사 판정에서 뺀다 — step 플랫폼과 같은 이유
    if (!rampContains(r, x, z)) continue;
    g = Math.max(g, rampHeightAt(r, x, z));
  }
  return g;
}
// 현재 지점 지형: 높이·경사도·기울기·노면 종류. 산길이 거친 비탈과 겹치면 산길 우선.
export function terrainAtFrom(platforms, colliders, ramps, roughZones, x, z, feetY = 99, baseInfo = null) {
  const base = typeof baseInfo === "number" ? baseInfo : (baseInfo?.height ?? 0);
  let best = null;
  for (const r of ramps) {
    if (r.step) continue; // 걷기 단차 경사로는 지형(경사·미끄러짐)이 아니다
    if (!rampContains(r, x, z)) continue;
    const h = rampHeightAt(r, x, z);
    if (h > feetY + GROUND_STEP_MAX) continue;
    const { gx, gz } = rampGradient(r);
    const cand = { height: h, grade: Math.hypot(gx, gz), gx, gz,
      kind: r.kind || "path", rough: r.kind === "rough" };
    if (!best || cand.height > best.height + 0.02 ||
        (Math.abs(cand.height - best.height) <= 0.02 && best.rough && !cand.rough))
      best = cand;
  }
  const platH = groundHeightFrom(platforms, ramps, x, z, feetY, base);
  if (!best || platH > best.height + 0.02) {
    const gx = baseInfo && typeof baseInfo === "object" ? (baseInfo.gx || 0) : 0;
    const gz = baseInfo && typeof baseInfo === "object" ? (baseInfo.gz || 0) : 0;
    const grade = baseInfo && typeof baseInfo === "object" ? (baseInfo.grade || Math.hypot(gx, gz)) : 0;
    best = { height: platH, grade, gx, gz, kind: grade > 0.01 ? "slope" : "flat", rough: false };
  }
  if (!best.rough && best.kind !== "path")
    for (const rz of roughZones)
      if (x >= rz.minX && x <= rz.maxX && z >= rz.minZ && z <= rz.maxZ) {
        best.rough = true; if (best.kind === "flat") best.kind = "rough";
        break;
      }
  return best;
}
export function slopeSpeedFactor(uphillGrade, rough = false) { // 코어 terrain.ts 미러
  let f = 1;
  if (uphillGrade > 0) f = 1 / (1 + uphillGrade * 1.35);
  else if (uphillGrade < -0.08) f = Math.min(1.18, 1 - uphillGrade * 0.35);
  if (rough) f *= ROUGH_SPEED_FACTOR;
  return f;
}
// 이동 조정: 급경사(grade>0.70) 오르막 성분을 제거해 등고선으로 미끄러뜨린다.
// 경공 대시/공중(lightness)이면 급경사도 오른다. 절벽(표면 높이 급점프)도 같은 규칙.
export const SLOPE_LOOKAHEAD = 0.45; // 경사 판정 최소 샘플 거리 (m, 주인공 반경 안팎)
export function adjustMoveForSlopeWith(surfaceAt, terrainAtFn, pos, dx, dz, lightness = false) {
  const len = Math.hypot(dx, dz);
  if (lightness || len <= 1e-9) return { dx, dz, blocked: false, grade: 0 };
  const cur = surfaceAt(pos.x, pos.z);
  // 한 틱 이동량으로만 나누면 다리 경사로 발끝(0.05m)·상판 겹침(0.09m) 같은 작은 턱이
  // 느린 이동(NPC·조이스틱 살살)에서 grade 1~2의 절벽으로 오인돼 점프해야 넘어간다
  // (2026-12-31 사용자 제보). 도착 지점 상승량을 최소 0.45m로 나눠 턱은 걸음 단차로
  // 보고, 진짜 절벽(0.32m 이상 솟음)은 그대로 막는다. 앞쪽 표면을 미리 샘플하면
  // 벽·이웃 건물 플랫폼까지 절벽으로 오인해 문 앞 진입이 막히므로 도착 지점만 본다.
  const dest = surfaceAt(pos.x + dx, pos.z + dz);
  const rise = dest - cur;
  // 작은 턱(0.15m 이하)만 최소 거리로 나눈다. 그보다 큰 단차(경사로 옆면 0.25m 등)는
  // 실제 이동량으로 나눠 절벽으로 막는다.
  const grade = rise / (rise <= 0.15 ? Math.max(len, SLOPE_LOOKAHEAD) : len);
  const t = terrainAtFn(pos.x, pos.z, pos.y);
  if (grade <= MAX_WALK_GRADE) {
    // 연속 급경사(산비탈·급한 경사로)는 현재 지형 기울기로 막는다.
    if (t.grade > MAX_WALK_GRADE && t.grade <= CLIFF_MIN_GRADE) {
      const uphill = (dx * t.gx + dz * t.gz) / t.grade;
      if (uphill > 0) return { dx: dx - uphill * t.gx / t.grade, dz: dz - uphill * t.gz / t.grade, blocked: true, grade: t.grade };
    }
    return { dx, dz, blocked: false, grade };
  }
  // 기울기 방향: 지형 기울기가 있으면 그쪽, 없으면(절벽) 이동 방향 자체가 오르막
  let ux, uz;
  if (t.grade > 0.05) { ux = t.gx / t.grade; uz = t.gz / t.grade; }
  else { ux = dx / len; uz = dz / len; }
  const uphill = dx * ux + dz * uz;
  if (uphill <= 0) return { dx, dz, blocked: false, grade };
  return { dx: dx - uphill * ux, dz: dz - uphill * uz, blocked: true, grade };
}
// 급비탈 미끄러짐 속도 (서 있을 수 없는 경사). 경공 대시 중에는 호출하지 않는다.
export function slideVelocityAtWith(terrainAtFn, x, z, feetY) {
  const t = terrainAtFn(x, z, feetY);
  if (t.grade <= MAX_WALK_GRADE || t.grade > CLIFF_MIN_GRADE)
    return { vx: 0, vz: 0, grade: t.grade };
  const speed = SLIDE_SPEED * Math.min(1.8, (t.grade - MAX_WALK_GRADE) / 0.35 + 0.55);
  return { vx: -t.gx / t.grade * speed, vz: -t.gz / t.grade * speed, grade: t.grade };
}
// 낙하 판정 (코어 fallOutcome 미러): 비탈 착지는 미끄러지며 충격 경감.
export function fallOutcome(drop, landingGrade) {
  const slid = landingGrade > 0.25 && landingGrade <= CLIFF_MIN_GRADE; // 산길 경사(0.33)도 포함
  const effectiveDrop = slid ? drop * 0.35 : drop;
  if (effectiveDrop >= 11) return { damage: 0, downed: true, slid, effectiveDrop };
  if (effectiveDrop > 5)
    return { damage: Math.round((effectiveDrop - 5) * 10), downed: false, slid, effectiveDrop };
  return { damage: 0, downed: false, slid, effectiveDrop };
}
/** 경사로 슬래브 아래(속이 찬 비탈 속)에 있는가. */
export function isUnderRamp(ramps, x, z, feetY) {
  return ramps.some((r) => rampContains(r, x, z) &&
    rampHeightAt(r, x, z) > feetY + GROUND_STEP_MAX);
}
export function spawnSurfaceHeightFrom(platforms, colliders, ramps, x, z, base = 0) {
  let g = base;
  for (const p of platforms) {
    if (p.sky) continue; // 하늘에 떠 있는 매화장 하늘 기둥 발판은 지면(스폰·회복 높이)이 아니다 — 잠금이 아니라 위치 문제
    if (p.kind === "overhead") continue; // 성문 인방 위에서 스폰·회복하지 않는다
    if (!platformContains(p, x, z)) continue;
    const area = p.rot ? p.rot.halfW * p.rot.halfL * 4
      : (p.maxX - p.minX) * (p.maxZ - p.minZ);
    const solid = colliders.some((c) => c.bottom == null &&
      Math.abs(c.top - p.top) < 0.01 && colliderContains(c, x, z));
    if (p.bridge || p.step || isLowPlatformTop(p.top, base) || area >= 300 || solid) g = Math.max(g, p.top);
  }
  for (const r of ramps) {
    if (!rampContains(r, x, z)) continue;
    g = Math.max(g, rampHeightAt(r, x, z));
  }
  return g;
}
/**
 * 충돌 해소. 낮은 걷기 단차(c.step && top <= feetY + STEP_UP)는 막지 않는다.
 * 원형 충돌체(c.circle, 봉우리 산자락)는 중심에서 반경 합만큼 밀어낸다.
 */
export function resolveCollidersFrom(colliders, ramps, pos, radius, feetY, opts = {}) {
  // 경사로 아래는 속이 찬 비탈이다. 옆으로 파고들면 가장 가까운 면으로 밀어낸다
  // (낮은 발끝에서는 높이가 낮아 자연스럽게 올라타는 동선이 유지된다).
  for (const r of ramps) {
    if (r.step) continue; // 걷기 단차 경사로(문 앞 계단·문턱)는 밀어내는 비탈이 아니라 밟고 오르는 바닥이다 — 수영 중 문으로 들어갈 때도 막지 않는다 (2027-01-02)
    if (pos.x < r.minX - radius || pos.x > r.maxX + radius ||
        pos.z < r.minZ - radius || pos.z > r.maxZ + radius) continue;
    const rampH = rampHeightAt(r, pos.x, pos.z);
    if (rampH <= feetY + GROUND_STEP_MAX) continue;
    // 머리 위 한참 높은 경사로(다층 건물의 위층 계단)는 속이 찬 비탈이 아니라
    // 위층 구조물이다. 밀어내면 아래층 계단 진입·출구가 턱처럼 막힌다.
    if (rampH > feetY + BODY_HEIGHT) continue;
    const exits = [
      [pos.x - (r.minX - radius), () => { pos.x = r.minX - radius; }],
      [(r.maxX + radius) - pos.x, () => { pos.x = r.maxX + radius; }],
      [pos.z - (r.minZ - radius), () => { pos.z = r.minZ - radius; }],
      [(r.maxZ + radius) - pos.z, () => { pos.z = r.maxZ + radius; }],
    ].sort((a, b) => a[0] - b[0]);
    // 얕게 파고든 경우만 되민다. 깊이 들어간 상태(급비탈 미끄러짐·낙하)를
    // 반대편 면으로 순간이동시키면 안 된다.
    if (exits[0][0] <= 1.0) exits[0][1]();
  }
  // 겹친 충돌체 사이에서 한쪽으로 밀려 다른 쪽에 박히는 끼임을 줄이려 2회 반복
  for (let pass = 0; pass < 2; pass++)
  for (const c of colliders) {
    if (opts.skipWater && c.water) continue; // 경공 대시 물 위 달리기
    if (feetY >= c.top - STEP_TOLERANCE) continue; // 위에 올라선 상태면 통과
    if (c.bottom != null && feetY + BODY_HEIGHT <= c.bottom) continue; // 위층 충돌체 아래를 지나간다
    if (c.step && c.top <= feetY + STEP_UP) continue; // 낮은 걷기 단차는 그냥 올라선다
    if (c.circle) {
      const dx = pos.x - c.cx, dz = pos.z - c.cz, need = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < need * need) {
        if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = c.cx + dx / d * need; pos.z = c.cz + dz / d * need; }
        else { pos.x = c.cx + need; }
      }
      continue;
    }
    const nx = Math.max(c.minX, Math.min(pos.x, c.maxX));
    const nz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius;
        // 면 정중앙으로 부딪히면 접선 성분이 없어 영원히 막힌다 → 가까운 모서리 쪽으로 미끄러뜨림
        if (Math.abs(dx) > Math.abs(dz)) pos.z += Math.sign(pos.z - (c.minZ + c.maxZ) / 2 || 1) * 0.03;
        else if (Math.abs(dz) > Math.abs(dx)) pos.x += Math.sign(pos.x - (c.minX + c.maxX) / 2 || 1) * 0.03;
      }
      else { // 중심이 박스 안: 가장 가까운 면으로 밀어냄
        const l = pos.x - c.minX, r = c.maxX - pos.x, b = pos.z - c.minZ, f = c.maxZ - pos.z;
        const m = Math.min(l, r, b, f);
        if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
        else if (m === b) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
      }
    }
  }
}
/**
 * 회전한 상자 충돌체(움직이는 배 선체 등) 해소.
 * box: {cx,cz,halfW,halfL,heading,top,bottom?}. heading은 yaw(atan2(dx,dz))이며
 * 로컬 side=폭 방향, fwd=길이 방향이다. 정적 AABB와 같은 높이 규칙을 쓴다:
 * 윗면에 올라섰거나 머리 높이가 bottom 이하이면 막지 않는다.
 */
export function resolveRotatedBoxCollider(pos, radius, feetY, box) {
  if (feetY >= box.top - STEP_TOLERANCE) return false;
  if (box.bottom != null && feetY + BODY_HEIGHT <= box.bottom) return false;
  const sin = Math.sin(box.heading), cos = Math.cos(box.heading);
  const dx = pos.x - box.cx, dz = pos.z - box.cz;
  let side = dx * cos - dz * sin;
  let fwd = dx * sin + dz * cos;
  const nx = Math.max(-box.halfW, Math.min(side, box.halfW));
  const nz = Math.max(-box.halfL, Math.min(fwd, box.halfL));
  const ox = side - nx, oz = fwd - nz, d2 = ox * ox + oz * oz;
  if (d2 >= radius * radius) return false;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    side = nx + ox / d * radius;
    fwd = nz + oz / d * radius;
  } else {
    const exits = [
      [side + box.halfW, () => { side = -box.halfW - radius; }],
      [box.halfW - side, () => { side = box.halfW + radius; }],
      [fwd + box.halfL, () => { fwd = -box.halfL - radius; }],
      [box.halfL - fwd, () => { fwd = box.halfL + radius; }],
    ].sort((a, b) => a[0] - b[0]);
    exits[0][1]();
  }
  pos.x = box.cx + side * cos + fwd * sin;
  pos.z = box.cz - side * sin + fwd * cos;
  return true;
}
// 빠른 이동(경공 대시 16m/s·기마 16m/s)은 한 틱에 0.53m를 움직여 두께 0.35m
// 벽을 건너뛰어 반대쪽으로 밀려나는 관통이 생긴다. 이동 구간을 잘게 나눠
// 각 지점에서 충돌을 풀어 벽을 뚫지 못하게 한다.
export function resolveCollidersSweptFrom(colliders, ramps, pos, radius, feetY, fromX, fromZ, opts = {}) {
  const dx = pos.x - fromX, dz = pos.z - fromZ;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.16));
  if (steps === 1) { resolveCollidersFrom(colliders, ramps, pos, radius, feetY, opts); return; }
  pos.x = fromX; pos.z = fromZ;
  for (let i = 0; i < steps; i++) {
    pos.x += dx / steps; pos.z += dz / steps;
    resolveCollidersFrom(colliders, ramps, pos, radius, feetY, opts);
  }
}
// 청크 스트리밍: 활성 청크의 충돌/플랫폼/물 구역만 배열에 다시 채운다 (wilderness.js updateWildChunks).
export function replaceWorldFromChunks(colliders, platforms, waterZones, ramps, chunks) {
  colliders.length = 0; platforms.length = 0; waterZones.length = 0; ramps.length = 0;
  for (const ch of chunks) {
    if (ch.colliders && ch.colliders.length) colliders.push(...ch.colliders);
    if (ch.platforms && ch.platforms.length) platforms.push(...ch.platforms);
    if (ch.waterZones && ch.waterZones.length) waterZones.push(...ch.waterZones);
    if (ch.ramps && ch.ramps.length) ramps.push(...ch.ramps);
  }
}
