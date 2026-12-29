#!/usr/bin/env python3
# doorway_clear.py — 열린 건물 문 앞 통행로 장애물 정리 (2026-12-29 사용자 지시 [#867])
# "건물 문 바로앞에 장애물이있거나 작은 계단때문에 못올라가서 점프해야 문으로 들어갈수있는곳이 많은것같아"
#
# gen-shaolin.py · gen-orthodox-sects.py 가 레이아웃을 만든 뒤, 열린 건물(간판 있는 hall)의
# 문 앞 통행로(로컬 |dx| < 2.2m, 문턱 -0.35m ~ 3.8m)를 막는 소품(향로·장독·깃발·약초·궤짝·
# 등롱·나무 등)을 결정적으로 옆(플랭크 |dx| >= 2.6m, 큰 소품은 +반경) 또는 앞(4.8m+)으로 옮긴다.
# 옮길 때는 건물·담장·문·노점·길·운하·연무장·봉우리·다른 소품·NPC·테라스 지지대와 겹치지
# 않는 첫 후보를 고른다 (같은 입력 → 항상 같은 결과).
#
# 테스트(tests/navigation-clearance.test.ts)와 같은 규칙: 통행로 |dx| < 1.9, 0 <= dz <= 3.0.
import math

# 소품 반경(충돌 근사) — gen-shaolin.py · gen-orthodox-sects.py 와 같은 값
PR = {"tree": 0.4, "pine": 0.35, "bamboo": 0.35, "rock": 0.6, "lantern": 0.0, "crate": 0.475,
      "jar": 0.4, "cart": 0.9, "well": 0.8, "herb": 0.0, "boat": 1.0, "banner": 0.175,
      "pagoda": 0.75, "dummy": 0.35, "incense": 0.55}
# 눈에 보이는 장애 반경(등롱·약초처럼 충돌이 없어도 문 앞을 막지 않게)
VIS = {"tree": 0.8, "pine": 0.6, "bamboo": 0.5, "rock": 0.7, "lantern": 0.45, "crate": 0.55,
       "jar": 0.55, "cart": 1.0, "well": 0.9, "herb": 0.3, "boat": 1.2, "banner": 0.35,
       "pagoda": 0.8, "dummy": 0.5, "incense": 0.6}

CORRIDOR_HALF = 2.2     # 문 앞 통행로 반폭 (m)
CORRIDOR_BACK = -0.35   # 문턱 안쪽 여유
CORRIDOR_FWD = 3.8      # 문 앞쪽 여유
FLANK_MIN = 2.6         # 플랭크 최소 |dx| (m)
FORWARD_MIN = 4.8       # 정면 앞 최소 dz (m)
CLEAR_MARGIN = 1.0      # 통행 중심선(|dx|=0)에서 소품 가장자리까지 최소 여유 (m, 플레이어 반경 0.42+α)


def _lc(rot):
    return round(math.cos(rot)), round(math.sin(rot))


def _rect_of(el, w=None, d=None):
    rot = el.get("rotationY", 0.0) or 0.0
    c, s = _lc(rot)
    ww = el.get("w", 8) if w is None else w
    dd = el.get("d", 8) if d is None else d
    if abs(s) == 1:
        ww, dd = dd, ww
    return (el["x"] - ww / 2, el["x"] + ww / 2, el["z"] - dd / 2, el["z"] + dd / 2)


def _overlap(a, b, m=0.0):
    return a[0] < b[1] - m and a[1] > b[0] + m and a[2] < b[3] - m and a[3] > b[2] + m


def _to_local(h, x, z):
    rot = h.get("rotationY", 0.0) or 0.0
    c, s = _lc(rot)
    dx, dz = x - h["x"], z - h["z"]
    return dx * c - dz * s, dx * s + dz * c, c, s


def is_open_hall(el):
    return el.get("kind") == "hall" and bool(el.get("sign"))


def blocks_doorway(prop, hall):
    """prop 중심이 hall 문 앞 통행로 안인가 (같은 층)."""
    if not is_open_hall(hall):
        return False
    if abs((prop.get("baseY", 0) or 0) - (hall.get("baseY", 0) or 0)) > 1.2:
        return False
    lx, lz, _, _ = _to_local(hall, prop["x"], prop["z"])
    dz = lz - hall["d"] / 2
    return abs(lx) < CORRIDOR_HALF and CORRIDOR_BACK <= dz <= CORRIDOR_FWD


def blocking_props(props, elements, corridor=True, half=1.9, fwd0=0.0, fwd1=3.0):
    """문 앞 통행로를 막는 소품 목록 [(prop, hall)]."""
    halls = [e for e in elements if is_open_hall(e)]
    out = []
    for p in props:
        for h in halls:
            if abs((p.get("baseY", 0) or 0) - (h.get("baseY", 0) or 0)) > 1.2:
                continue
            lx, lz, _, _ = _to_local(h, p["x"], p["z"])
            dz = lz - h["d"] / 2
            if corridor:
                hit = abs(lx) < half and fwd0 - 1e-9 <= dz <= fwd1 + 1e-9
            else:
                hit = abs(lx) < CORRIDOR_HALF and CORRIDOR_BACK <= dz <= CORRIDOR_FWD
            if hit:
                out.append((p, h))
                break
    return out


def clear_doorway_props(props, elements, roads, bounds, npcs, spawn=None, travel=None, exits=None,
                        label=""):
    """문 앞 통행로를 막는 소품을 결정적으로 옮긴다. 옮긴 목록을 돌려준다."""
    halls = [e for e in elements if e.get("kind") == "hall"]
    open_halls = [h for h in halls if is_open_hall(h)]
    terraces = [e for e in elements if e.get("kind") == "terrace"]
    canals = [e for e in elements if e.get("kind") == "canal"]
    arenas = [e for e in elements if e.get("kind") == "arena"]
    peaks = [e for e in elements if e.get("kind") == "peak"]

    structs = []
    for el in elements:
        k = el.get("kind")
        by = el.get("baseY", 0) or 0
        if k in ("fence", "wall", "stall"):
            structs.append((*_rect_of(el), k, by))
        elif k == "table":
            structs.append((el["x"] - 0.75, el["x"] + 0.75, el["z"] - 0.5, el["z"] + 0.5, k, by))
        elif k == "chest":
            structs.append((el["x"] - 0.55, el["x"] + 0.55, el["z"] - 0.375, el["z"] + 0.375, k, by))
        elif k == "gate":
            rot = el.get("rotationY", 0.0) or 0.0
            if abs(round(math.sin(rot))) == 1:
                structs.append((el["x"] - 0.8, el["x"] + 0.8, el["z"] - 4.2, el["z"] + 4.2, k, by))
            else:
                structs.append((el["x"] - 4.2, el["x"] + 4.2, el["z"] - 0.8, el["z"] + 0.8, k, by))

    spawn_pts = []
    if isinstance(spawn, dict):
        for v in spawn.values():
            if isinstance(v, dict) and "x" in v:
                spawn_pts.append((v["x"], v.get("z", 0)))
    if travel:
        spawn_pts.append((travel["x"], travel["z"]))
    for ex in exits or []:
        spawn_pts.append((ex["x"], ex["z"]))
    for el in elements:
        if el.get("kind") == "signpost":
            spawn_pts.append((el["x"], el["z"]))

    def corridor_clear(x, z, base, rv):
        for h in open_halls:
            if abs((h.get("baseY", 0) or 0) - base) > 1.2:
                continue
            lx, lz, _, _ = _to_local(h, x, z)
            dz = lz - h["d"] / 2
            limit = max(2.4, rv + 0.9)
            if abs(lx) < limit and -0.4 <= dz <= 4.0:
                return False
        return True

    def valid(p, x, z, self_idx):
        base = p.get("baseY", 0) or 0
        sc = p.get("scale", 1.0) or 1.0
        r = PR.get(p["kind"], 0.3) * sc
        rv = VIS.get(p["kind"], 0.4) * sc
        if (x - r < bounds["minX"] + 1 or x + r > bounds["maxX"] - 1 or
                z - r < bounds["minZ"] + 1 or z + r > bounds["maxZ"] - 1):
            return False
        # 테라스 지지: 높은 층 소품은 같은 높이 테라스 안쪽에, 지면 소품은 테라스 속에 박히지 않게
        if base > 0.1:
            ok = False
            for t in terraces:
                top = (t.get("h", 3) or 3) + 0.14
                if (abs(top - base) <= 0.5 and abs(x - t["x"]) <= t["w"] / 2 - 0.5 and
                        abs(z - t["z"]) <= t["d"] / 2 - 0.5):
                    ok = True
                    break
            if not ok:
                return False
        else:
            for t in terraces:
                top = (t.get("h", 3) or 3) + 0.14
                if (abs(top - base) > 0.5 and abs(x - t["x"]) <= t["w"] / 2 + 0.3 and
                        abs(z - t["z"]) <= t["d"] / 2 + 0.3):
                    return False
        # 건물 발자국·다른 문 앞 통행로
        for h in halls:
            if abs((h.get("baseY", 0) or 0) - base) > 1.2:
                continue
            hb = _rect_of(h)
            if (hb[0] - r - 0.25 <= x <= hb[1] + r + 0.25 and
                    hb[2] - r - 0.25 <= z <= hb[3] + r + 0.25):
                return False
        if not corridor_clear(x, z, base, rv):
            return False
        # 담장·성벽·노점·탁자·상자·문
        for sb in structs:
            if abs(sb[5] - base) > 1.2:
                continue
            if sb[0] - r - 0.2 <= x <= sb[1] + r + 0.2 and sb[2] - r - 0.2 <= z <= sb[3] + r + 0.2:
                return False
        for c in canals:
            cb = _rect_of(c)
            if cb[0] - r - 0.5 <= x <= cb[1] + r + 0.5 and cb[2] - r - 0.5 <= z <= cb[3] + r + 0.5:
                return False
        for a in arenas:
            if abs((a.get("baseY", 0) or 0) - base) > 1.2:
                continue
            ab = _rect_of(a)
            if ab[0] - r <= x <= ab[1] + r and ab[2] - r <= z <= ab[3] + r:
                return False
        for pk in peaks:
            if math.hypot(x - pk["x"], z - pk["z"]) < (pk.get("scale", 8) or 8) * 1.35 + r:
                return False
        # 길 (약초·목인·향로는 기존 검증처럼 길 위 허용)
        if p["kind"] not in ("herb", "dummy", "incense"):
            for rd in roads:
                if abs((rd.get("y") or 0) - base) > 1.0:
                    continue
                if rd["w"] <= 10 and rd["d"] <= 5:
                    continue
                if _overlap((x - r, x + r, z - r, z + r),
                            (rd["x"] - rd["w"] / 2, rd["x"] + rd["w"] / 2,
                             rd["z"] - rd["d"] / 2, rd["z"] + rd["d"] / 2), 0.05):
                    return False
        # 다른 소품
        for j, pp in enumerate(props):
            if j == self_idx:
                continue
            if abs((pp.get("baseY", 0) or 0) - base) > 1.2:
                continue
            pr = PR.get(pp["kind"], 0.3) * (pp.get("scale", 1.0) or 1.0)
            if abs(pp["x"] - x) < r + pr + 0.15 and abs(pp["z"] - z) < r + pr + 0.15:
                return False
        # NPC
        for n in npcs:
            if abs((n.get("y", 0) or 0) - base) > 1.2:
                continue
            if math.hypot(n["x"] - x, n["z"] - z) < max(1.1, rv + 0.6):
                return False
        # 출발점·역참·출구·표지
        for sx, sz in spawn_pts:
            if math.hypot(sx - x, sz - z) < 3.2:
                return False
        return True

    moves = []
    for idx, p in enumerate(props):
        hit = next((h for h in open_halls if blocks_doorway(p, h)), None)
        if hit is None:
            continue
        lx0, lz0, c, s = _to_local(hit, p["x"], p["z"])
        base = p.get("baseY", 0) or 0
        sc = p.get("scale", 1.0) or 1.0
        rv = VIS.get(p["kind"], 0.4) * sc
        off = max(FLANK_MIN, rv + CLEAR_MARGIN)
        d2 = hit["d"] / 2
        cands = []
        for sx in (1, -1):  # 옆으로 비켜 세우기 (같은 문 앞 깊이)
            for extra in (0, 0.4, 0.8, 1.3, 1.9, 2.6, 3.4):
                cands.append((sx * (off + extra), lz0))
        for fz in (FORWARD_MIN, 5.2, 5.7, 6.3, 7.0, 7.8, 8.6, 9.6):  # 앞쪽 빈 마당으로
            cands.append((0, d2 + fz))
            for sx in (1, -1):
                cands.append((sx * off, d2 + fz))
        for fz in (FORWARD_MIN, 5.4, 6.2, 7.2, 8.4):
            for sx in (1, -1):
                for ex in (0.5, 1.1, 1.8):
                    cands.append((sx * (off + ex), d2 + fz))
        for rr in (3.2, 3.6, 4.0, 4.6, 5.2, 6.0, 7.0, 8.0, 9.0, 10.5):
            for k in range(16):
                a = k * math.pi / 8
                cands.append((lx0 + math.cos(a) * rr, lz0 + math.sin(a) * rr))
        found = None
        for nlx, nlz in cands:
            wx = round(hit["x"] + nlx * c + nlz * s, 2)
            wz = round(hit["z"] - nlx * s + nlz * c, 2)
            if valid(p, wx, wz, idx):
                found = (wx, wz)
                break
        if found is None:
            # 마지막 수단: 원래 자리 주변 넓은 격자에서 가장 가까운 유효 자리
            for rr in range(1, 32):
                for a in range(24):
                    ang = a * math.pi / 12
                    wx = round(p["x"] + math.cos(ang) * rr, 2)
                    wz = round(p["z"] + math.sin(ang) * rr, 2)
                    if valid(p, wx, wz, idx):
                        found = (wx, wz)
                        break
                if found:
                    break
        if found is None:
            raise RuntimeError(f"문 앞 소품 자리 못 찾음: {p['kind']} {p['x']},{p['z']} / {hit.get('sign')}")
        old = (p["x"], p["z"])
        p["x"], p["z"] = found
        moves.append((p["kind"], old[0], old[1], found[0], found[1], hit.get("sign", "?")))
    if label and moves:
        print(f"  [{label}] 문 앞 통행로 장애물 {len(moves)}개 이동")
    return moves
