#!/usr/bin/env python3
# NPC 벽 여유 정리 (전 거점 29곳) — 2026-12-29 사용자 지시 [#732]
#   "이렇게 벽 뚫고나오는경우가있다 이런일 더 없는지 확인하고 재발방지해줘"
#
# data/hub-layouts.json 의 모든 거점을 훑어 NPC 스폰·배회 반경·일과 동선(route) waypoint 가
# 건물 벽 띠에 들어가지 않게 정리하고, 규칙을 검증한다.
#
#   - 열린 건물(간판 있는 hall, 벽 두께 WALL_T=0.35m, hub-templates.js openBuilding 과 동일) 안의 NPC:
#       * 스폰은 벽 안쪽 면에서 INNER_SPAWN(1.25m) 이상 안쪽
#       * (벽 여유 - wanderRadius) >= INNER_KEEP(1.0m)  — 배회 끝에서도 벽면까지 1m 이상
#       * wanderRadius >= STREET_WR(5m) 인데 건물 발자국 안에 있으면 → 거리 배회자가 우연히 겹친 것:
#         가장 가까운 바깥(외벽 1m 밖) 안전한 자리로 옮긴다 (반경 유지).
#   - 닫힌 건물(간판 없는 hall) 안의 NPC → 바깥으로 옮긴다.
#   - 야외 NPC: 모든 건물 외벽에서 OUTER(1.0m) 이상 떨어뜨린다.
#   - route waypoint: 모든 건물 외벽에서 ROUTE(1.0m) 이상 떨어진 자리로 옮긴다.
#   - route 선분: 연속한 waypoint 를 잇는 직선이 건물 발자국을 지나면 1m 격자 A* 로
#     우회 경유점을 끼워 넣는다. 플레이어에게서 먼 NPC는 A* 없이 직선으로 걷는데,
#     한 걸음이 0.72m라 0.35m 벽을 통과해 건물 안으로 들어가 버렸다 (벽 뚫림의 원인 중 하나).
#
# 닫힌 건물 안 / 거리 배회자는 중앙 통로·바깥 검색 중 가장 가까운 유효 자리를 고른다.
# 실내 NPC 를 안쪽으로 미는 것은 중앙 통로(|local x| < 1.25, hub-interiors.js 가 항상 비움) 안에서만
# 한다 — 가구 충돌을 만들지 않기 위해서다.
#
# 사용: python3 tools/fix-npc-wall-clearance.py [--check] [--dry]
#       이후 node tools/embed-hub-layouts.mjs 로 src/game/data.js 내장 사본 동기화.
import heapq
import json
import math
import sys

PATH = "data/hub-layouts.json"

WALL_T = 0.35       # openBuilding 벽 두께 (hub-templates.js)
INN_T = 0.2         # inn_building / den_building 벽 안쪽면 (벽 두께 0.4 의 절반)
INNER_SPAWN = 1.25  # 실내 스폰: 벽 안쪽면에서 최소 여유 (m)
INNER_KEEP = 1.0    # 실내: (벽 여유 - wanderRadius) 최소 (m)
OUTER = 1.0         # 야외 스폰: 건물 외벽에서 최소 여유 (m)
ROUTE = 1.0         # route waypoint: 건물 외벽에서 최소 여유 (m)
STREET_WR = 5.0     # 이 이상의 wanderRadius 는 거리 배회자 (실내 근무자 아님)
AISLE = 1.25        # 중앙 통로 반폭 (|local x| < 1.25 는 가구가 없다)
EPS = 0.03          # 반올림·부동소수점 여유
DEFAULT_WR = 2.0    # wanderRadius 미지정 시 sim.js 기본값


def hall_geom(e):
    """hall / inn_building / den_building → 건물 기하 (index.html 의 rotatedColliderDims·local_to_world 와 동일)."""
    kind = e["kind"]
    rot = e.get("rotationY") or 0.0
    c = round(math.cos(rot))
    s = round(math.sin(rot))
    if kind == "hall":
        op = e.get("open", bool(e.get("sign")))
        t = WALL_T
    else:  # inn_building / den_building: 문이 열린 실내 건물
        op = True
        t = INN_T
    return {
        "kind": kind, "open": op, "x": e["x"], "z": e["z"], "w": e["w"], "d": e["d"],
        "rot": rot, "c": c, "s": s, "t": t, "sign": e.get("sign"),
        "baseY": e.get("baseY") or 0.0,
        "ax0": e["x"] - (e["d"] if abs(s) == 1 else e["w"]) / 2,
        "ax1": e["x"] + (e["d"] if abs(s) == 1 else e["w"]) / 2,
        "az0": e["z"] - (e["w"] if abs(s) == 1 else e["d"]) / 2,
        "az1": e["z"] + (e["w"] if abs(s) == 1 else e["d"]) / 2,
    }


def local_of(h, x, z):
    dx, dz = x - h["x"], z - h["z"]
    return dx * h["c"] - dz * h["s"], dx * h["s"] + dz * h["c"]


def world_of(h, lx, lz):
    return h["x"] + lx * h["c"] + lz * h["s"], h["z"] - lx * h["s"] + lz * h["c"]


def outer_dist(h, x, z):
    """외벽 발자국까지의 부호 있는 거리: 안이면 음수(가장 가까운 벽까지 깊이), 밖이면 양수."""
    lx, lz = local_of(h, x, z)
    ex = max(abs(lx) - h["w"] / 2, 0.0)
    ez = max(abs(lz) - h["d"] / 2, 0.0)
    if ex == 0.0 and ez == 0.0:
        return -min(h["w"] / 2 - abs(lx), h["d"] / 2 - abs(lz))
    return math.hypot(ex, ez)


def inner_clear(h, x, z):
    """열린 건물 안 점의 벽 안쪽 면 여유 (모서리 최소, m)."""
    lx, lz = local_of(h, x, z)
    return min(h["w"] / 2 - h["t"] - abs(lx), h["d"] / 2 - h["t"] - abs(lz))


def inside(h, x, z):
    lx, lz = local_of(h, x, z)
    return abs(lx) <= h["w"] / 2 and abs(lz) <= h["d"] / 2


def solid_boxes(layout):
    """옮겨간 자리가 다시 소품/담장 속이지 않도록 — 부피 있는 비건물 요소 발자국."""
    out = []
    for e in layout.get("elements", []):
        if e["kind"] not in ("stall", "fence", "wall", "table", "chest"):
            continue  # gate(문 아치)는 지나가는 곳이라 막지 않는다
        rot = e.get("rotationY") or 0.0
        c, s = round(math.cos(rot)), round(math.sin(rot))
        w = e.get("w", 1.5 if e["kind"] == "table" else 1.1)
        d = e.get("d", 1.0 if e["kind"] == "table" else 0.75)
        out.append({"x": e["x"], "z": e["z"], "w": w, "d": d, "c": c, "s": s})
    return out


def in_solid(boxes, x, z, margin=0.3):
    for b in boxes:
        dx, dz = x - b["x"], z - b["z"]
        lx = dx * b["c"] - dz * b["s"]
        lz = dx * b["s"] + dz * b["c"]
        if abs(lx) <= b["w"] / 2 + margin and abs(lz) <= b["d"] / 2 + margin:
            return True
    return False


def seg_hits_hall(h, a, b):
    """선분 a→b 가 건물 발자국(로컬 사각형)을 지나는가 (샘플 0.2m)."""
    if max(a[0], b[0]) < h["ax0"] or min(a[0], b[0]) > h["ax1"] or \
       max(a[1], b[1]) < h["az0"] or min(a[1], b[1]) > h["az1"]:
        return False  # AABB 빠른 거르기
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    n = max(1, int(math.ceil(L / 0.2)))
    for i in range(n + 1):
        t = i / n
        if inside(h, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t):
            return True
    return False


def line_clear_route(p, q, floor_halls, solids):
    """p→q 선분이 모든 건물 외벽 ROUTE 밖이고 부피 소품 밖인가."""
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    n = max(1, int(math.ceil(L / 0.2)))
    for i in range(n + 1):
        t = i / n
        x = p[0] + (q[0] - p[0]) * t
        z = p[1] + (q[1] - p[1]) * t
        for h in floor_halls:
            if outer_dist(h, x, z) <= ROUTE + 1e-6:
                return False
        if in_solid(solids, x, z, 0.25):
            return False
    return True


def route_detour(a, b, floor_halls, solids, bounds):
    """a→b 직선이 건물을 지나면 1m 격자 A* 로 돌아가는 경유점(중간점만, 양끝 제외)을 만든다.
    주변 36m 창에서 안 되면 더 넓은 창(80·160m — 도시 경계 담장의 문을 돌아가야 할 때)으로 재시도."""
    for pad in (36.0, 80.0, 160.0):
        mids = _route_detour_pad(a, b, floor_halls, solids, bounds, pad)
        if mids:
            return mids
    return []


def _route_detour_pad(a, b, floor_halls, solids, bounds, pad):
    cell = 1.0
    x0 = max(bounds["minX"] + 1.0, min(a[0], b[0]) - pad)
    x1 = min(bounds["maxX"] - 1.0, max(a[0], b[0]) + pad)
    z0 = max(bounds["minZ"] + 1.0, min(a[1], b[1]) - pad)
    z1 = min(bounds["maxZ"] - 1.0, max(a[1], b[1]) + pad)
    W = int((x1 - x0) / cell) + 1
    H = int((z1 - z0) / cell) + 1
    if W > 1400 or H > 1400:
        return []
    B = bytearray(W * H)
    margin = ROUTE + 0.06
    # 장애물을 격자에 칠한다 (건물 주변 상자 + 비건물 부피 소품)
    for h in floor_halls:
        ix0 = max(0, int((h["ax0"] - margin - x0) / cell))
        ix1 = min(W - 1, int((h["ax1"] + margin - x0) / cell) + 1)
        iz0 = max(0, int((h["az0"] - margin - z0) / cell))
        iz1 = min(H - 1, int((h["az1"] + margin - z0) / cell) + 1)
        for iz in range(iz0, iz1 + 1):
            z = z0 + iz * cell
            base = iz * W
            for ix in range(ix0, ix1 + 1):
                if not B[base + ix] and outer_dist(h, x0 + ix * cell, z) < margin:
                    B[base + ix] = 1
    for sb in solids:
        r = max(sb["w"], sb["d"]) / 2 + 0.3
        ix0 = max(0, int((sb["x"] - r - x0) / cell))
        ix1 = min(W - 1, int((sb["x"] + r - x0) / cell) + 1)
        iz0 = max(0, int((sb["z"] - r - z0) / cell))
        iz1 = min(H - 1, int((sb["z"] + r - z0) / cell) + 1)
        for iz in range(iz0, iz1 + 1):
            for ix in range(ix0, ix1 + 1):
                if not B[iz * W + ix] and in_solid([sb], x0 + ix * cell, z0 + iz * cell, 0.3):
                    B[iz * W + ix] = 1

    def node_near(p, want_free):
        gx = int(round((p[0] - x0) / cell))
        gz = int(round((p[1] - z0) / cell))
        gx = max(0, min(W - 1, gx)); gz = max(0, min(H - 1, gz))
        if not want_free or not B[gz * W + gx]:
            return gx, gz
        best = None
        for r in range(1, 14):
            for dz in range(-r, r + 1):
                for dx in range(-r, r + 1):
                    if max(abs(dx), abs(dz)) != r:
                        continue
                    nx, nz = gx + dx, gz + dz
                    if 0 <= nx < W and 0 <= nz < H and not B[nz * W + nx]:
                        d2 = dx * dx + dz * dz
                        if best is None or d2 < best[0]:
                            best = (d2, nx, nz)
            if best:
                return best[1], best[2]
        return gx, gz

    s = node_near(a, True)
    g = node_near(b, True)
    if s == g:
        return []
    sif = s[1] * W + s[0]
    gif = g[1] * W + g[0]
    B[sif] = 0; B[gif] = 0
    gscore = [1e18] * (W * H)
    came = [-1] * (W * H)
    closed = bytearray(W * H)
    gscore[sif] = 0.0
    heap = [(math.hypot(s[0] - g[0], s[1] - g[1]), 0.0, sif)]
    found = False
    while heap:
        _, gc, cur = heapq.heappop(heap)
        if closed[cur]:
            continue
        closed[cur] = 1
        if cur == gif:
            found = True
            break
        cx, cz = cur % W, cur // W
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nx, nz = cx + dx, cz + dz
            if not (0 <= nx < W and 0 <= nz < H):
                continue
            nif = nz * W + nx
            if closed[nif] or B[nif]:
                continue
            if dx and dz and (B[cz * W + nx] or B[nz * W + cx]):
                continue  # 모서리 자르기 금지
            step = 1.41421356 if (dx and dz) else 1.0
            ng = gc + step
            if ng < gscore[nif]:
                gscore[nif] = ng
                came[nif] = cur
                heapq.heappush(heap, (ng + math.hypot(nx - g[0], nz - g[1]), ng, nif))
    if not found:
        return []
    cells = []
    cur = gif
    while cur != sif:
        cells.append((cur % W, cur // W))
        cur = came[cur]
    cells.append(s)
    cells.reverse()
    pts = [a] + [(x0 + ix * cell, z0 + iz * cell) for ix, iz in cells[1:-1]] + [b]

    def seg_ok(p, q):  # 격자 장애물 기준 직선 확인 (0.4m 샘플)
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        n = max(1, int(math.ceil(L / 0.4)))
        for i in range(n + 1):
            t = i / n
            ix = int(round((p[0] + (q[0] - p[0]) * t - x0) / cell))
            iz = int(round((p[1] + (q[1] - p[1]) * t - z0) / cell))
            if 0 <= ix < W and 0 <= iz < H and B[iz * W + ix]:
                return False
        return True

    # 시야 스무딩: 안전한 직선으로 건너뛸 수 있으면 뛴다
    out = []
    i = 0
    while i < len(pts) - 1:
        j = len(pts) - 1
        while j > i + 1 and not seg_ok(pts[i], pts[j]):
            j -= 1
        out.append(pts[j] if j > i + 1 else pts[i + 1])
        i = j
    # 양끝(a, b)은 호출부에 이미 있으므로 중간점만
    mids = out[:-1]
    return [(round(x, 2), round(z, 2)) for x, z in mids]


def search_outdoor(x0, z0, y0, halls, solids, bounds, margin, max_r=48.0):
    """(x0,z0) 에서 가장 가까운 '건물 밖 + 외벽 여유 margin' 인 자리를 찾는다 (결정적 링 탐색)."""

    def valid(x, z):
        if not (bounds["minX"] + 1.0 <= x <= bounds["maxX"] - 1.0 and
                bounds["minZ"] + 1.0 <= z <= bounds["maxZ"] - 1.0):
            return False
        for h in halls:
            if abs(h["baseY"] - y0) > 2.5:
                continue
            if outer_dist(h, x, z) < margin:
                return False
        if in_solid(solids, x, z, 0.25):
            return False
        return True

    r = 0.25
    while r <= max_r + 1e-9:
        n = 16 if r < 6 else (24 if r < 24 else 36)
        phase = (r * 1.7) % (2 * math.pi)
        for i in range(n):
            a = phase + i * 2 * math.pi / n
            x, z = x0 + math.cos(a) * r, z0 + math.sin(a) * r
            if valid(x, z):
                return round(x, 2), round(z, 2)
        r += 0.25 if r < 4 else (0.5 if r < 16 else 1.0)
    return None


def audit(layout):
    """거점 하나의 위반 목록 (fix 전 상태 확인용)."""
    halls = [hall_geom(e) for e in layout["elements"] if e["kind"] in ("hall", "inn_building", "den_building")]
    out = []
    for n in layout.get("npcs", []):
        y = n.get("y") or 0.0
        contain = [h for h in halls if abs(h["baseY"] - y) <= 2.5 and inside(h, n["x"], n["z"])]
        wr = n.get("wanderRadius")
        wr_eff = DEFAULT_WR if wr is None else wr
        if contain:
            b = max(contain, key=lambda h: h["w"] * h["d"])
            if not b["open"]:
                out.append(("closed_building", n["id"], b["sign"]))
            elif wr_eff >= STREET_WR:
                out.append(("street_in_building", n["id"], b["sign"]))
            else:
                c = inner_clear(b, n["x"], n["z"])
                if c < INNER_SPAWN - 1e-9:
                    out.append(("indoor_low_spawn", n["id"], round(c, 2), b["sign"]))
                if c - wr_eff < INNER_KEEP - 1e-9:
                    out.append(("indoor_wander_overflow", n["id"], round(c - wr_eff, 2), b["sign"]))
        else:
            dmin = min((outer_dist(h, n["x"], n["z"]) for h in halls if abs(h["baseY"] - y) <= 2.5),
                       default=99.0)
            if dmin < OUTER - 1e-9:
                out.append(("outdoor_too_close", n["id"], round(dmin, 2)))
        for wp in n.get("route") or []:
            x, z = wp[0], wp[1]
            wy = wp[2] if len(wp) > 2 else y
            for h in halls:
                if abs(h["baseY"] - wy) > 2.5:
                    continue
                dc = outer_dist(h, x, z)
                if dc <= ROUTE + 1e-9:
                    out.append(("route_wall_band", n["id"], (x, z), round(dc, 2), h["sign"]))
                    break
        rt = n.get("route") or []
        if len(rt) >= 2:
            floor = [h for h in halls if abs(h["baseY"] - y) <= 2.5]
            for i in range(len(rt)):
                a, b = rt[i], rt[(i + 1) % len(rt)]
                for h in floor:
                    if seg_hits_hall(h, (a[0], a[1]), (b[0], b[1])):
                        out.append(("route_segment", n["id"], (tuple(a), tuple(b)), h["sign"]))
                        break
    return out


def fix(layout):
    """거점 하나를 정리. 바뀐 항목 목록을 돌려준다."""
    halls = [hall_geom(e) for e in layout["elements"] if e["kind"] in ("hall", "inn_building", "den_building")]
    solids = solid_boxes(layout)
    bounds = layout["bounds"]
    changes = []
    for n in layout.get("npcs", []):
        y = n.get("y") or 0.0
        contain = [h for h in halls if abs(h["baseY"] - y) <= 2.5 and inside(h, n["x"], n["z"])]
        wr = n.get("wanderRadius")
        wr_eff = DEFAULT_WR if wr is None else wr
        if contain:
            b = max(contain, key=lambda h: h["w"] * h["d"])
            if not b["open"] or wr_eff >= STREET_WR:
                spot = search_outdoor(n["x"], n["z"], y, halls, solids, bounds, OUTER + 0.25)
                if spot:
                    changes.append(("relocate_outdoor", n["id"],
                                    (round(n["x"], 2), round(n["z"], 2)), spot,
                                    "closed" if not b["open"] else "street_wanderer"))
                    n["x"], n["z"] = spot
                continue
            lx, lz = local_of(b, n["x"], n["z"])
            c = inner_clear(b, n["x"], n["z"])
            if c < INNER_SPAWN and abs(lx) < AISLE:
                # 스폰이 벽 안쪽면 1.25m 미만: 중앙 통로(|local x|<1.25, 가구 없음) 안에서만 안쪽으로 민다.
                # (wanderRadius 만 넘칠 때는 자리를 옮기지 않고 반경을 줄인다 — 같은 방 NPC끼리 겹침 방지)
                need = max(INNER_SPAWN + EPS, wr_eff + INNER_KEEP + EPS)
                room = min(b["w"] / 2 - b["t"], b["d"] / 2 - b["t"])
                need = min(need, max(INNER_SPAWN + EPS, room))
                nx, nz = lx, lz
                if b["w"] / 2 - b["t"] - abs(lx) < need:
                    hx = max(0.0, b["w"] / 2 - b["t"] - need)
                    nx = math.copysign(min(abs(lx), hx), lx) if lx != 0 else 0.0
                if b["d"] / 2 - b["t"] - abs(lz) < need:
                    hz = max(0.0, b["d"] / 2 - b["t"] - need)
                    nz = math.copysign(min(abs(lz), hz), lz) if lz != 0 else 0.0
                if (nx, nz) != (lx, lz):
                    wx, wz = world_of(b, nx, nz)
                    wx, wz = round(wx, 2), round(wz, 2)
                    changes.append(("nudge_inward", n["id"], b["sign"],
                                    (round(n["x"], 2), round(n["z"], 2)), (wx, wz),
                                    round(inner_clear(b, n["x"], n["z"]), 2), round(inner_clear(b, wx, wz), 2)))
                    n["x"], n["z"] = wx, wz
                    c = inner_clear(b, n["x"], n["z"])
            if c < INNER_SPAWN:
                # 방이 너무 좁거나 통로 밖: 방 중심(최대 여유)으로
                wx, wz = world_of(b, 0.0, 0.0)
                wx, wz = round(wx, 2), round(wz, 2)
                changes.append(("center_in_room", n["id"], b["sign"], (n["x"], n["z"]), (wx, wz)))
                n["x"], n["z"] = wx, wz
                c = inner_clear(b, n["x"], n["z"])
            if c - wr_eff < INNER_KEEP:
                new_wr = max(0.0, round(math.floor((c - INNER_KEEP - 0.02) * 100 + 1e-6) / 100, 2))
                changes.append(("clamp_wander", n["id"], b["sign"], wr, new_wr, round(c, 2)))
                n["wanderRadius"] = new_wr
        else:
            dmin = min((outer_dist(h, n["x"], n["z"]) for h in halls if abs(h["baseY"] - y) <= 2.5),
                       default=99.0)
            if dmin < OUTER:
                spot = search_outdoor(n["x"], n["z"], y, halls, solids, bounds, OUTER + 0.25)
                if spot:
                    changes.append(("nudge_outdoor", n["id"], (round(n["x"], 2), round(n["z"], 2)), spot,
                                    round(dmin, 2)))
                    n["x"], n["z"] = spot
        for wp in n.get("route") or []:
            x, z = wp[0], wp[1]
            wy = wp[2] if len(wp) > 2 else y
            bad = any(abs(h["baseY"] - wy) <= 2.5 and outer_dist(h, x, z) <= ROUTE + 1e-9 for h in halls)
            if not bad:
                continue
            spot = search_outdoor(x, z, wy, halls, solids, bounds, ROUTE + 0.25)
            if spot:
                changes.append(("route_waypoint", n["id"], (x, z), spot))
                wp[0], wp[1] = spot
    # 3) 일과 동선 선분이 건물을 지나면 1m 격자 A* 로 우회 경유점을 넣는다.
    #    (플레이어에게서 먼 NPC는 A* 없이 직선으로 움직이는데, 한 걸음이 0.72m라 0.35m 벽을
    #     통과해 건물 안으로 들어가 버렸다 — [#732] 벽 뚫림의 원인 중 하나)
    for _pass in range(4):
        changed = False
        for n in layout.get("npcs", []):
            rt = n.get("route")
            if not rt or len(rt) < 2:
                continue
            y = n.get("y") or 0
            floor = [h for h in halls if abs(h["baseY"] - y) <= 2.5]
            i = 0
            while i < len(rt):
                a, b = rt[i], rt[(i + 1) % len(rt)]
                if not any(seg_hits_hall(h, (a[0], a[1]), (b[0], b[1])) for h in floor):
                    i += 1
                    continue
                mids = route_detour((a[0], a[1]), (b[0], b[1]), floor, solids, bounds)
                if not mids:
                    i += 1
                    continue
                for k, m in enumerate(mids):
                    rt.insert(i + 1 + k, [m[0], m[1]])
                changes.append(("route_detour", n["id"], (a[0], a[1]), (b[0], b[1]), len(mids)))
                changed = True
                i += 1 + len(mids)
        if not changed:
            break
    return changes


def main(argv):
    check = "--check" in argv
    dry = "--dry" in argv
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)
    layouts = data["layouts"]
    total_before = {}
    all_changes = []
    for layout in layouts:
        viol = audit(layout)
        for v in viol:
            total_before[v[0]] = total_before.get(v[0], 0) + 1
        if check:
            if viol:
                print(f"[{layout['id']}] 위반 {len(viol)}건")
                for v in viol[:8]:
                    print("   ", v)
            continue
        changes = fix(layout)
        after = audit(layout)
        if changes:
            print(f"[{layout['id']}] 수정 {len(changes)}건 → 남은 위반 {len(after)}건")
            for c in changes[:6]:
                print("   ", c)
            if len(changes) > 6:
                print(f"    ... 외 {len(changes) - 6}건")
        all_changes.extend((layout["id"],) + tuple(c) for c in changes)
        if after:
            print(f"!! [{layout['id']}] 수정 후에도 위반 {len(after)}건:")
            for v in after[:10]:
                print("   ", v)
    print("\n== 위반 집계 (수정 전) ==")
    for k in ("indoor_low_spawn", "indoor_wander_overflow", "street_in_building", "closed_building",
              "outdoor_too_close", "route_wall_band", "route_segment"):
        print(f"  {k}: {total_before.get(k, 0)}")
    print(f"  합계: {sum(total_before.values())}")
    if check:
        return 1 if total_before else 0
    print(f"\n수정 총 {len(all_changes)}건")
    by_kind = {}
    for c in all_changes:
        by_kind[c[1]] = by_kind.get(c[1], 0) + 1
    print("  " + ", ".join(f"{k}={v}" for k, v in sorted(by_kind.items())))
    # 수정 후 전체 재검증
    remaining = sum(len(audit(l)) for l in layouts)
    print(f"수정 후 남은 위반: {remaining}건")
    if remaining:
        return 1
    if dry:
        print("dry run: 파일을 쓰지 않음")
        return 0
    with open(PATH, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    print("wrote", PATH)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
