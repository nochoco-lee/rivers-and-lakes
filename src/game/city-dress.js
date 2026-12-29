// city-dress.js — 도시 대로·빈 터 절차적 생활 장식 "계획" (2026-12-29 Phase 2 · Unit 5)
// 28d51d6 스케일 2배(도로 폭 16.8m·블록 60m) 이후 도시 대로변이 휑해 보인다는
// 실브라우저 감사 결과에 따라, 레이아웃 데이터(data/hub-layouts.json)는 그대로 두고
// 빌드 시점에 결정적(허브 id 시드)으로 가로변 생활 소품을 깐다.
// 이 파일은 THREE에 의존하지 않는 순수 계산만 둔다(노드 테스트 가능).
// 실제 메시 생성은 hub-layout.js의 buildCityDressing이 맡는다.
//
// 안전 원칙: 도로 표면 · 건물 발자국(문 앞 포함) · 광장 · 수로 · 출입구 ·
// travelPoint · 스폰 지점 · NPC 자리/일과 동선/순찰 동선을 occupied로 계산해
// 그 근처에는 아무것도 놓지 않는다. 같은 시드는 항상 같은 배치를 만든다.

// 기존 소품(레이아웃 props) 주변에 소품을 놓지 않을 여유 반경
const PROP_CLEAR = { tree: 2.4, pine: 2.6, bamboo: 2.6, rock: 2.0, lantern: 1.8,
  crate: 1.5, jar: 1.4, cart: 2.2, well: 2.8, boat: 3.6, banner: 1.6, herb: 1.4 };
// 새로 놓는 장식의 점유 반경 (다음 장식·검사와 겹치지 않게)
export const DRESS_RADIUS = { tree: 1.25, bamboo: 1.2, lantern: 0.8, pennant: 0.55,
  planter: 1.0, shrub: 0.7, blossom: 0.32, barrel: 0.55 };

// 도시 레이아웃 판정: 11개 도시(성벽 8개 이상 + 폭 600m 이상)만 장식한다.
// 산악 문파·마을·사파 거점(성벽 없음/폭 < 300m)은 기존 손맛 배치를 건드리지 않는다.
export function isCityDressLayout(layout) {
  if (!layout || !layout.bounds || !Array.isArray(layout.elements)) return false;
  const span = layout.bounds.maxX - layout.bounds.minX;
  const walls = layout.elements.filter((e) => e.kind === "wall").length;
  return span >= 600 && walls >= 8;
}

function seedOf(text) {
  let h = 2166136261 >>> 0;
  for (const ch of String(text || "city")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function rngOf(seed) {
  let s = (seed || 1) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function addCorridor(pts, r, circles) {
  if (!Array.isArray(pts) || !pts.length) return;
  const P = pts.map((p) => (Array.isArray(p) ? p : [p.x, p.z]));
  for (let i = 0; i < P.length; i++) {
    circles.push([P[i][0], P[i][1], r]);
    if (i + 1 < P.length) {
      const [x0, z0] = P[i], [x1, z1] = P[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 2.0));
      for (let k = 1; k < n; k++)
        circles.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, r]);
    }
  }
}

// 점유 영역: rects = [x1,x2,z1,z2], circles = [x,z,r]
export function cityDressOccupancy(layout) {
  const rects = [], circles = [];
  const R = (x, z, w, d, pad = 0) =>
    rects.push([x - w / 2 - pad, x + w / 2 + pad, z - d / 2 - pad, z + d / 2 + pad]);
  const C = (x, z, r) => circles.push([x, z, r]);
  // 도로 표면 + 연석 여유
  for (const r of layout.roads || []) R(r.x, r.z, r.w, r.d, 0.55);
  for (const e of layout.elements || []) {
    const rot = e.rotationY || 0, s = Math.abs(Math.sin(rot)), c = Math.abs(Math.cos(rot));
    if (e.kind === "hall" || e.kind === "inn_building" || e.kind === "den_building") {
      const w = e.w || 8, d = e.d || 6;
      R(e.x, e.z, c * w + s * d, s * w + c * d, 1.7); // 벽 발자국 + 여유
      // 문은 로컬 +z 면: 문 앞 3m + 반경 3.6m 비움 (들고나는 길)
      C(e.x + Math.sin(rot) * (d / 2 + 3.0), e.z + Math.cos(rot) * (d / 2 + 3.0), 3.6);
    } else if (e.kind === "stall") R(e.x, e.z, e.w || 2.4, e.d || 1.4, 2.6); // 손님 자리 포함
    else if (e.kind === "gate") R(e.x, e.z, c * 9.2 + s * 2.8, s * 9.2 + c * 2.8, 2.0);
    else if (e.kind === "wall" || e.kind === "fence")
      R(e.x, e.z, c * (e.w || 4) + s * (e.d || 1), s * (e.w || 4) + c * (e.d || 1), 1.6);
    else if (e.kind === "terrace" || e.kind === "ramp" || e.kind === "arena")
      R(e.x, e.z, e.w || 8, e.d || 6, 1.2);
    else if (e.kind === "courtyard") { // 거점 생활키트 마당·연결 돌길: 포장 전체와 여유를 비운다
      R(e.x, e.z, e.w || 16, e.d || 14, 2.0);
      for (const p of e.paths || []) R(p.x, p.z, p.w || 3, p.d || 3, 0.8);
    }
    else if (e.kind === "canal") R(e.x, e.z, e.w || 7, e.d || 60, 2.6);
    else if (e.kind === "peak") C(e.x, e.z, (e.scale || 8) * 2.0);
    else if (e.kind === "signpost") C(e.x, e.z, 3.6);
    else if (e.kind === "table" || e.kind === "chest") C(e.x, e.z, 1.8);
  }
  for (const p of layout.props || [])
    C(p.x, p.z, (PROP_CLEAR[p.kind] ?? 1.6) * (p.kind === "rock" ? (p.scale || 1) : 1));
  // NPC가 서는 자리와 걷는 동선(폴리라인)을 비운다
  for (const n of layout.npcs || []) { C(n.x, n.z, 1.8); addCorridor(n.route, 2.2, circles); }
  addCorridor(layout.patrolWaypoints, 2.2, circles);
  // 빠른 이동 지점·스폰·출입구
  const tp = layout.travelPoint; if (tp) C(tp.x, tp.z, 9.0);
  for (const sp of Object.values(layout.spawnPoints || {}))
    if (sp && Number.isFinite(sp.x)) C(sp.x, sp.z, 6.0);
  for (const ex of layout.exits || []) C(ex.x, ex.z, 7.0);
  return { rects, circles };
}

export function cityDressPlan(layout, hubId) {
  if (!isCityDressLayout(layout)) return null;
  const occ = cityDressOccupancy(layout);
  const rng = rngOf(seedOf(hubId || "city"));
  const id = String(hubId || "");
  // 강남·수향 도시는 버드나무/대나무/화분 위주, 북방 도시는 깃발·등롱 위주
  const jiangnan = /hangzhou|suzhou|yangzhou|nanjing|wuhan|chongqing|chengdu/.test(id);
  const caps = { tree: 56, bamboo: jiangnan ? 20 : 0, lantern: 24, pennant: 66,
    planter: 82, shrub: 108, blossom: 200, barrel: 36 };
  const used = { tree: 0, bamboo: 0, lantern: 0, pennant: 0, planter: 0, shrub: 0, blossom: 0, barrel: 0 };
  // 대로변 리듬 열에서 먼저 쓰는 몫 (나머지는 뒤편 잔디 정원 클러스터용)
  const rowCap = { tree: 26, bamboo: 0, lantern: 20, pennant: 54, planter: 34, shrub: 30, blossom: 64, barrel: 0 };
  const placed = [];
  const plan = { trees: [], bamboo: [], lanterns: [], pennants: [], planters: [],
    shrubs: [], blossoms: [], barrels: [] };
  const B = layout.bounds;
  const free = (x, z, r) => {
    if (x < B.minX + 5 || x > B.maxX - 5 || z < B.minZ + 5 || z > B.maxZ - 5) return false;
    for (const q of occ.rects)
      if (x > q[0] - r && x < q[1] + r && z > q[2] - r && z < q[3] + r) return false;
    for (const q of occ.circles) {
      const dx = x - q[0], dz = z - q[1], rr = q[2] + r;
      if (dx * dx + dz * dz < rr * rr) return false;
    }
    for (const q of placed) {
      const dx = x - q[0], dz = z - q[1], rr = q[2] + r;
      if (dx * dx + dz * dz < rr * rr) return false;
    }
    return true;
  };
  const put = (kind, x, z, opt = {}, limit = caps) => {
    if (used[kind] >= limit[kind]) return false;
    const r = DRESS_RADIUS[kind];
    if (!free(x, z, r)) return false;
    used[kind]++; placed.push([x, z, r]);
    if (kind === "tree") plan.trees.push({ x, z, color: opt.color });
    else if (kind === "bamboo") plan.bamboo.push({ x, z });
    else if (kind === "lantern") plan.lanterns.push({ x, z, color: opt.color });
    else if (kind === "pennant") plan.pennants.push({ x, z, rot: opt.rot || 0, variant: opt.variant || 0 });
    else if (kind === "planter") plan.planters.push({ x, z, rot: opt.rot || 0 });
    else if (kind === "shrub") plan.shrubs.push({ x, z, scale: opt.scale || 1, variant: opt.variant || 0, rot: opt.rot || 0 });
    else if (kind === "blossom") plan.blossoms.push({ x, z, y: opt.y ?? 0.06, variant: opt.variant || 0, scale: opt.scale || 1 });
    else if (kind === "barrel") plan.barrels.push({ x, z, variant: opt.variant || 0 });
    return true;
  };
  const treeColors = jiangnan ? [0x4f8c4a, 0x5a9a52, 0x468544] : [0x4e8a44, 0x5a8e48, 0x4a8040];
  const pick = (n) => Math.floor(rng() * n);
  // 돌화분: 화단 위에 꽃 두 포기까지 같은 인스턴스 목록에 넣는다
  const placePlanter = (x, z, rot, limit = caps) => {
    if (!put("planter", x, z, { rot }, limit)) return false;
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let k = 0; k < 2 && used.blossom < caps.blossom; k++) {
      const lx = k ? 0.5 : -0.5, lz = k ? 0.14 : -0.14;
      used.blossom++;
      plan.blossoms.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c,
        y: 0.86, variant: pick(4), scale: 0.85 });
    }
    return true;
  };
  const blossomPatch = (cx, cz, n, limit = caps) => {
    for (let k = 0; k < n; k++) {
      if (used.blossom >= limit.blossom) return;
      const a = rng() * Math.PI * 2, d = 0.8 + rng() * 2.2;
      put("blossom", cx + Math.cos(a) * d, cz + Math.sin(a) * d,
        { y: 0.06, variant: pick(4), scale: 0.85 + rng() * 0.55, rot: rng() * 6.28 }, limit);
    }
  };

  // 도로를 travelPoint에서 가까운 순으로 정렬 (첫 화면·입구부터 채우고 바깥으로 퍼짐)
  const tp = layout.travelPoint || { x: 0, z: 0 };
  const rectDist = (r, px, pz) => Math.hypot(
    Math.max(Math.abs(px - r.x) - r.w / 2, 0), Math.max(Math.abs(pz - r.z) - r.d / 2, 0));
  const roads = (layout.roads || []).filter((r) => Math.max(r.w, r.d) >= 24)
    .map((r) => ({ r, d: rectDist(r, tp.x, tp.z) }))
    .sort((a, b) => a.d - b.d).map((o) => o.r);

  const cycle = jiangnan
    ? ["tree", "planter", "pennant", "shrub", "planter", "tree", "lantern", "pennant",
       "blossom", "planter", "shrub", "pennant"]
    : ["pennant", "lantern", "planter", "tree", "pennant", "shrub", "planter", "lantern",
       "blossom", "pennant", "tree", "shrub"];
  let slot = 0;
  // 대로 가장자리 한 자리: 사이클 순서대로 시도하고 막히거나 예산이 차면 가벼운 것으로 대체
  const rowDress = (x, z, alongX, side) => {
    const t0 = cycle[slot++ % cycle.length];
    const prefs = [t0, "planter", "shrub", "pennant", "blossom"];
    for (const kind of prefs) {
      if (used[kind] >= rowCap[kind]) continue;
      if (kind === "tree") {
        for (const extra of [0, 3.2, 6.4]) {
          const ox = alongX ? 0 : side * extra, oz = alongX ? side * extra : 0;
          if (put("tree", x + ox, z + oz,
            { color: treeColors[pick(treeColors.length)] }, rowCap)) return;
        }
      } else if (kind === "planter") {
        for (const extra of [0, 3.0]) {
          const ox = alongX ? 0 : side * extra, oz = alongX ? side * extra : 0;
          if (placePlanter(x + ox, z + oz, alongX ? 0 : Math.PI / 2, rowCap)) return;
        }
      } else if (kind === "pennant") {
        if (put("pennant", x, z, { rot: pick(4) * Math.PI / 2, variant: pick(4) }, rowCap)) return;
      } else if (kind === "shrub") {
        for (const extra of [0, 2.6, 5.0]) {
          const ox = alongX ? 0 : side * extra, oz = alongX ? side * extra : 0;
          if (put("shrub", x + ox, z + oz,
            { variant: pick(3), scale: 0.85 + rng() * 0.45, rot: rng() * 6.28 }, rowCap)) return;
        }
      } else if (kind === "lantern") {
        if (put("lantern", x, z, { color: 0xc23a2a }, rowCap)) return;
      } else if (kind === "blossom") {
        if (used.blossom < rowCap.blossom) { blossomPatch(x, z, 3, rowCap); return; }
      }
    }
  };

  // 1) 대로변 리듬 열: 도로 가장자리 밖 2.5~3.6m에 약 13~17m 간격
  for (const r of roads) {
    const alongX = r.w >= r.d;
    const len = alongX ? r.w : r.d, wid = alongX ? r.d : r.w;
    if (wid >= 26 && len >= 26) {
      // 광장·큰 마당: 네 변 둘레에 리듬 열
      const sides = [
        { alongX: true, x: r.x, z: r.z - r.d / 2, sign: -1, span: r.w },
        { alongX: true, x: r.x, z: r.z + r.d / 2, sign: 1, span: r.w },
        { alongX: false, x: r.x - r.w / 2, z: r.z, sign: -1, span: r.d },
        { alongX: false, x: r.x + r.w / 2, z: r.z, sign: 1, span: r.d },
      ];
      for (const sd of sides) {
        let t = -sd.span / 2 + 5 + rng() * 3;
        while (t < sd.span / 2 - 5) {
          const off = 2.6 + rng() * 1.2;
          rowDress(sd.alongX ? sd.x + t : sd.x + sd.sign * off,
            sd.alongX ? sd.z + sd.sign * off : sd.z + t, sd.alongX, sd.sign);
          t += 14 + rng() * 4;
        }
      }
      continue;
    }
    const short = len < 120; // 성문 앞 짧은 진입로 등은 촘촘히
    for (const side of [-1, 1]) {
      let t = -len / 2 + (short ? 3.5 : 5) + rng() * (short ? 2.5 : 4);
      while (t < len / 2 - (short ? 3.5 : 5)) {
        const off = wid / 2 + 2.5 + rng() * 1.1;
        rowDress(alongX ? r.x + t : r.x + side * off,
          alongX ? r.z + side * off : r.z + t, alongX, side);
        t += (short ? 10.5 : 13) + rng() * 4.2;
      }
    }
  }

  // 잔디 정원 클러스터 (진입로 앞마당·뒤편 정원 공용)
  const gardenCluster = (x, z) => {
    const roll = rng();
    let kind = null;
    if (roll < 0.46 && used.tree < caps.tree) kind = "tree";
    else if (roll < 0.60 && used.bamboo < caps.bamboo) kind = "bamboo";
    else if (roll < 0.78 && used.planter < caps.planter) kind = "planter";
    else if (used.shrub < caps.shrub) kind = "shrub";
    if (!kind) return;
    if (kind === "tree") {
      if (!put("tree", x, z, { color: treeColors[pick(treeColors.length)] })) return;
    } else if (kind === "bamboo") { if (!put("bamboo", x, z)) return; }
    else if (kind === "planter") {
      if (!placePlanter(x, z, pick(2) * Math.PI / 2)) return;
    } else if (!put("shrub", x, z, { variant: pick(3), scale: 0.95 + rng() * 0.5, rot: rng() * 6.28 })) return;
    // 주변: 관목 2~3, 화단, 가끔 돌화분·장독
    const nShrub = 2 + pick(2);
    for (let k = 0; k < nShrub; k++) {
      const a = rng() * Math.PI * 2, d = 2.0 + rng() * 1.3;
      put("shrub", x + Math.cos(a) * d, z + Math.sin(a) * d,
        { variant: pick(3), scale: 0.8 + rng() * 0.5, rot: rng() * 6.28 });
    }
    if (rng() < 0.55) {
      const a = rng() * Math.PI * 2, d = 2.1 + rng() * 1.4;
      placePlanter(x + Math.cos(a) * d, z + Math.sin(a) * d, pick(2) * Math.PI / 2);
    }
    blossomPatch(x, z, 3 + pick(3));
    if (rng() < 0.28) {
      const a = rng() * Math.PI * 2, d = 1.9 + rng() * 1.0;
      const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
      if (put("barrel", bx, bz, { variant: pick(2) }) && rng() < 0.6)
        put("barrel", bx + 0.82, bz + (rng() - 0.5) * 0.3, { variant: pick(2) });
    }
  };

  // 2) travelPoint 진입로(첫 화면) 밀도 보강: 안쪽 잔디 띠(가장자리+5~10m)에
  //    짧은 간격으로 화단·관목·석화분·등롱·깃발을 엇갈리게 놓는다.
  for (const r of roads) {
    if (rectDist(r, tp.x, tp.z) > 26) continue;
    const alongX = r.w >= r.d;
    const len = alongX ? r.w : r.d, wid = alongX ? r.d : r.w;
    if (wid >= 26) continue;
    for (const side of [-1, 1]) {
      for (const extra of [5.4, 8.6]) {
        let t = -len / 2 + 2.5, k = 0;
        while (t < len / 2 - 2.5) {
          const off = wid / 2 + extra + rng() * 1.2;
          const x = alongX ? r.x + t : r.x + side * off;
          const z = alongX ? r.z + side * off : r.z + t;
          if (Math.hypot(x - tp.x, z - tp.z) < 32) {
            const kp = (k + (side > 0 ? 1 : 0)) % 6, outer = extra > 6.5;
            if (!outer && kp === 0) placePlanter(x, z, alongX ? 0 : Math.PI / 2);
            else if (!outer && kp === 3) put("lantern", x, z, { color: 0xc23a2a });
            else if (!outer && kp === 4) put("pennant", x, z, { rot: pick(4) * Math.PI / 2, variant: pick(4) });
            else if (kp === 1 || kp === 2) blossomPatch(x, z, 4);
            else if (kp === 5 || outer) put("shrub", x, z, { variant: pick(3), scale: 0.95 + rng() * 0.4, rot: rng() * 6.28 });
            else blossomPatch(x, z, 3);
          }
          k++;
          t += 7.2 + rng() * 2.0;
        }
      }
    }
  }

  // 2.5) 도착지 앞마당: travelPoint 둘레 잔디(12~27m 고리)에 정원 클러스터.
  //      성벽 밖 잔디에 역참이 놓인 도시(예: 남경 남문 앞)도 첫 화면이 살아난다.
  for (const [rr, n] of [[12.5, 10], [18, 14], [24, 16]]) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rng() * 0.45;
      const rad = rr + rng() * 2.5;
      const x = tp.x + Math.cos(a) * rad, z = tp.z + Math.sin(a) * rad;
      if (free(x, z, 1.5)) gardenCluster(x, z);
    }
  }

  // 3) 대로 뒤편 잔디·빈 터 정원 클러스터: 가장자리에서 7~32m 안쪽에 16~21m 간격
  const lanes = [7.5, 12.5, 18.0, 23.5, 29.5];
  for (const r of roads) {
    if (used.tree >= caps.tree && used.bamboo >= caps.bamboo && used.planter >= caps.planter &&
        used.shrub >= caps.shrub && used.blossom >= caps.blossom) break;
    const alongX = r.w >= r.d;
    const len = alongX ? r.w : r.d, wid = alongX ? r.d : r.w;
    if (wid >= 26) continue; // 광장은 둘레 열만
    const gstep = (len < 120 ? 12.5 : 16) + rng() * 4.5, gmargin = len < 120 ? 3.5 : 4;
    for (const side of [-1, 1]) {
      let t = -len / 2 + gmargin + rng() * 4, idx = 0;
      while (t < len / 2 - gmargin) {
        const off = wid / 2 + lanes[idx % lanes.length] + rng() * 2.4;
        idx++;
        const x = alongX ? r.x + t : r.x + side * off;
        const z = alongX ? r.z + side * off : r.z + t;
        if (free(x, z, 1.5)) gardenCluster(x, z);
        t += gstep;
      }
    }
  }
  return plan;
}
