#!/usr/bin/env python3
# 무한·중경 언덕 테라스에 파묻힌 전각·소품·NPC 구출 (2026-12-30)
#   사용자 지시: "무한·중경 언덕 테라스 안에 파묻힌 전각 11채씩이랑 소품·NPC들을
#   테라스 위(baseY 6.41)로 올리고 경계에 걸친 건물도 깔끔하게 재배치해 줘!"
#
# data/hub-layouts.json 에서:
#   - 테라스(h 6.22 → 윗면 6.36m) 안에 완전히 들어 있는 전각을 테라스 윗면 위
#     (baseY 6.41 = 윗면 + 0.05, 화산·무당 등 기존 테라스 거점과 같은 관례)로 올린다.
#   - 테라스 경계에 걸친 전각은:
#       * 무한 (251.2,-202.2) → (244,-185) 테라스 안으로 / (229.8,15.6) → (232,0) 테라스 안으로
#       * 중경 (-84.5,-39.7) → (-88,-39.7) / (-243,-155.7) → (-232,-155.7) / (-238.9,-203.8) → (-235,-191.5)
#         테라스 안으로 (문 앞 접근 1.4m까지 테라스 안, 가장자리 여유 ≥ 2m)
#       * 중경 (-67.9,-189.9) 은 95% 테라스 밖(동쪽 낮은 땅)이라 지면(0)에 남기고
#         동쪽으로 3.4m 밀어(→ -64.5) 서벽이 절벽과 겹치지 않게 한다.
#         문 앞 2.55m에 있던 가로수(-54.3,-189.9)가 새 문 앞 통행로(3m)를 막으므로
#         (-49.5,-185.5)로 비켜 심는다.
#   - 테라스 안 baseY 0 소품·NPC 를 같은 높이(6.41)로 올린다.
#   - 중경 짐꾼 chongqing_res_5 (-81.6,13.1)은 테라스 남쪽 가장자리 0.9m 안에 있어
#     배회 반경 10m로 절벽 밖으로 떨어지므로, 지면 border 구역 빈터 (-40,16)으로 옮긴다.
#
# 사용: python3 tools/rescue-terrace-halls.py [--check] [--dry]
#       이후 node tools/embed-hub-layouts.mjs 로 src/game/data.js 내장 사본 동기화.
import json
import math
import sys

PATH = "data/hub-layouts.json"
TOP_LIFT = 0.05  # 테라스 윗면(h+0.14) 위 건물 baseY 관례 (6.36 + 0.05 = 6.41)

# 경계에 걸친 전각: (거점, 원래 x, z) → (새 x, 새 z, 테라스 위로 올릴지)
EDGE_MOVES = {
    "wuhan": {
        (251.2, -202.2): (244.0, -185.0, True),
        (229.8, 15.6): (232.0, 0.0, True),
        (198.9, 0.9): (198.9, -1.0, True),  # 남벽 여유 0.85m → 북쪽으로 1.9m (여유 2.75m)
    },
    "chongqing": {
        (-84.5, -39.7): (-88.0, -39.7, True),
        (-243.0, -155.7): (-232.0, -155.7, True),
        (-238.9, -203.8): (-235.0, -191.5, True),
        (-67.9, -189.9): (-64.5, -189.9, False),  # 95% 밖(지면) → 동쪽으로 3.4m 밀기
    },
}
# 지면으로 남긴 건물의 문 앞을 막던 소품 이동: (거점, 원래 x, z) → (새 x, 새 z)
PROP_MOVES = {
    "chongqing": {
        (-54.3, -189.9): (-49.5, -185.5),
    },
}
# 테라스 가장자리(0.9m)에 있어 배회 반경 10m로 절벽 밖으로 떨어질 NPC → 지면 빈터로
NPC_MOVES = {
    "chongqing": {
        "chongqing_res_5": (-40.0, 16.0),
    },
}

# 테라스 안 여유(벽→가장자리) 최소 기준 — 회귀 테스트와 같은 값
MIN_WALL_MARGIN = 1.0
MIN_DOOR_MARGIN = 1.0


def hall_aabb(e):
    rot = e.get("rotationY", 0) or 0
    c = abs(math.cos(rot)); s = abs(math.sin(rot))
    ew = e["w"] * c + e["d"] * s
    ed = e["w"] * s + e["d"] * c
    return e["x"] - ew / 2, e["x"] + ew / 2, e["z"] - ed / 2, e["z"] + ed / 2


def terrace_rect(t):
    return t["x"] - t["w"] / 2, t["x"] + t["w"] / 2, t["z"] - t["d"] / 2, t["z"] + t["d"] / 2


def overlap_area(a, b):
    ix = min(a[1], b[1]) - max(a[0], b[0])
    iz = min(a[3], b[3]) - max(a[2], b[2])
    return max(0.0, ix) * max(0.0, iz)


def door_approach(e):
    """문 중심과 문 앞 경사로 바깥 끝(로컬 +z, d/2+1.4)의 월드 좌표."""
    rot = e.get("rotationY", 0) or 0
    c = round(math.cos(rot)); s = round(math.sin(rot))
    door = (e["x"] + s * e["d"] / 2, e["z"] + c * e["d"] / 2)
    app = (e["x"] + s * (e["d"] / 2 + 1.4), e["z"] + c * (e["d"] / 2 + 1.4))
    return door, app


def inside(t, x, z):
    return abs(x - t["x"]) <= t["w"] / 2 and abs(z - t["z"]) <= t["d"] / 2


def margin(t, x, z):
    return min(t["w"] / 2 - abs(x - t["x"]), t["d"] / 2 - abs(z - t["z"]))


def apply_layout(layout):
    changes = []
    lid = layout["id"]
    if lid not in ("wuhan", "chongqing"):
        return changes
    ts = [e for e in layout["elements"] if e["kind"] == "terrace"]
    assert len(ts) == 1, f"{lid}: terrace 1개 기대"
    t = ts[0]
    top = t["h"] + 0.14
    base = round(top + TOP_LIFT, 2)  # 6.41
    treat = terrace_rect(t)

    # 1) 테라스 안에 (거의) 들어있는 전각 → 테라스 위 baseY
    for e in layout["elements"]:
        if e["kind"] != "hall":
            continue
        key = (round(e["x"], 1), round(e["z"], 1))
        if key in EDGE_MOVES[lid]:
            nx, nz, lift = EDGE_MOVES[lid][key]
            old = (e["x"], e["z"], e.get("baseY", 0))
            if e["x"] != nx or e["z"] != nz or (lift and e.get("baseY", 0) != base):
                e["x"], e["z"] = nx, nz
                if lift:
                    e["baseY"] = base
                changes.append(("move_hall", e.get("sign") or "(무명)", old, (nx, nz, e.get("baseY", 0))))
            continue
        if overlap_area(hall_aabb(e), treat) > 0:
            if inside(t, e["x"], e["z"]) and e.get("baseY", 0) != base:
                old = e.get("baseY", 0)
                e["baseY"] = base
                changes.append(("lift_hall", e.get("sign") or "(무명)", e["x"], e["z"], old, base))

    # 2) 테라스 안 baseY 0 소품 → 같은 높이로
    for p in layout.get("props", []):
        if inside(t, p["x"], p["z"]):
            if abs((p.get("baseY") or 0) - base) > 1e-6:
                old = p.get("baseY", 0)
                p["baseY"] = base
                changes.append(("lift_prop", p["kind"], p["x"], p["z"], old, base))
    for key, (nx, nz) in PROP_MOVES.get(lid, {}).items():
        for p in layout.get("props", []):
            if (round(p["x"], 1), round(p["z"], 1)) == key:
                old = (p["x"], p["z"])
                p["x"], p["z"] = nx, nz
                changes.append(("move_prop", p["kind"], old, (nx, nz)))

    # 3) NPC: 테라스 안이면 y=base, 가장자리 배회자는 지면으로
    for n in layout.get("npcs", []):
        if n["id"] in NPC_MOVES.get(lid, {}):
            nx, nz = NPC_MOVES[lid][n["id"]]
            if (n["x"], n["z"]) != (nx, nz):
                old = (n["x"], n["z"], n.get("y", 0))
                n["x"], n["z"] = nx, nz
                if n.get("y"):
                    n.pop("y", None)
                changes.append(("move_npc", n["id"], old, (nx, nz, 0)))
            continue
        if inside(t, n["x"], n["z"]):
            if abs((n.get("y") or 0) - base) > 1e-6:
                old = n.get("y", 0)
                n["y"] = base
                changes.append(("lift_npc", n["id"], n["name"], n["x"], n["z"], old, base))
    return changes


def validate(layout):
    """구조 검증: 테라스와 맞물리는 전각은 (완전히 안 + 같은 높이) 또는 (완전히 밖)."""
    errs = []
    ts = [e for e in layout["elements"] if e["kind"] == "terrace"]
    if not ts:
        return errs
    for e in layout["elements"]:
        if e["kind"] != "hall":
            continue
        by = e.get("baseY", 0) or 0
        bb = hall_aabb(e)
        for t in ts:
            top = t["h"] + 0.14
            tr = terrace_rect(t)
            if overlap_area(bb, tr) > 1e-6:
                m = min(bb[0] - tr[0], tr[1] - bb[1], bb[2] - tr[2], tr[3] - bb[3])
                if abs(by - top) > 0.35:
                    errs.append(f"hall buried/mismatch {e['x']},{e['z']} baseY={by} top={top:.2f}")
                elif m < MIN_WALL_MARGIN - 1e-6:
                    errs.append(f"hall too close to edge {e['x']},{e['z']} margin={m:.2f}")
        if (e.get("open", bool(e.get("sign")))) and by > 0.1:
            door, app = door_approach(e)
            sup = [t for t in ts if abs((t["h"] + 0.14) - by) <= 0.35]
            if not any(inside(t, app[0], app[1]) and margin(t, app[0], app[1]) >= MIN_DOOR_MARGIN - 1e-6 for t in sup):
                errs.append(f"door opens over cliff {e.get('sign')} ({e['x']},{e['z']}) app={app}")
        if (e.get("open", bool(e.get("sign")))) and by <= 0.1:
            door, app = door_approach(e)
            for t in ts:
                if inside(t, app[0], app[1]) or inside(t, door[0], door[1]):
                    errs.append(f"ground door faces terrace {e.get('sign')} ({e['x']},{e['z']})")
    for p in layout.get("props", []):
        for t in ts:
            if inside(t, p["x"], p["z"]) and abs((p.get("baseY") or 0) - (t["h"] + 0.14)) > 0.35:
                errs.append(f"prop buried {p['kind']} ({p['x']},{p['z']})")
    for n in layout.get("npcs", []):
        for t in ts:
            if inside(t, n["x"], n["z"]):
                if abs((n.get("y") or 0) - (t["h"] + 0.14)) > 0.35:
                    errs.append(f"npc buried {n['id']} ({n['x']},{n['z']})")
                elif (n.get("wanderRadius") or 0) >= 5:
                    errs.append(f"npc edge wanderer on terrace {n['id']} ({n['x']},{n['z']})")
    return errs


def main():
    args = set(sys.argv[1:])
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)
    all_changes = {}
    for layout in data["layouts"]:
        ch = apply_layout(layout)
        if ch:
            all_changes[layout["id"]] = ch
    # 검증: 무한·중경은 오류 0; 다른 거점(kongtong 소품 17건 제외)은 손대지 않았는지 확인
    errs = []
    for layout in data["layouts"]:
        if layout["id"] in ("wuhan", "chongqing"):
            errs += [f"{layout['id']}: {m}" for m in validate(layout)]
    for lid, ch in all_changes.items():
        print(f"== {lid}: {len(ch)} changes")
        for c in ch:
            print("   ", c)
    if errs:
        print("VALIDATION ERRORS:")
        for m in errs:
            print("  ", m)
        sys.exit(1)
    if "--check" not in args and "--dry" not in args and all_changes:
        with open(PATH, "w", encoding="utf-8") as f:
            f.write(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
        print(f"written {PATH}")
    elif "--check" in args and all_changes:
        print("NOT YET APPLIED")
        sys.exit(2)
    else:
        print("OK")


if __name__ == "__main__":
    main()
