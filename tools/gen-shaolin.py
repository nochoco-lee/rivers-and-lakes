#!/usr/bin/env python3
# 소림사 거점 전면 재설계 (2026-12-29 Phase 3 — "건물 반으로, 거점 안에 할 거리 가득").
# 기존 tools/gen-sects.mjs 의 buildShaolin 은 1x 좌표로 만든 뒤 scale-hub-layouts.mjs 가
# 2.8배로 키워 56×28m 대웅보전·33m 승방·8그루 나무뿐인 192,000㎡ 가 되었다.
# 이 생성기는 최종 미터 좌표로 직접 다시 만든다:
#   - 전각 footprint 절반(대웅보전 28×16, 표준 11~18×8~11, 마을 9~13×7~9), 높이 3.4~6.8m
#   - 26채 → 51채(이름 있는 열린 건물 43 + 닫힌 민가·오두막 8) + 문·담장·풀밭 구역
#   - 소품 8개 → 200여 개(소나무·대나무·등롱·석탑·목인·향로·장독·수레·깃발·우물·약초·석재)
#   - NPC 32 → 90여 명, 열린 건물마다 1~3명(기존 32명 id·이름·역할·직업 유지)
# 사용: python3 tools/gen-shaolin.py && node tools/embed-hub-layouts.mjs
# 주의: tools/gen-sects.mjs + scale-hub-layouts.mjs 를 다시 돌리면 shaolin이 옛 좌표가 된다.
#       그 뒤에는 이 스크립트를 다시 실행할 것.
import json
import math
import sys

from doorway_clear import clear_doorway_props, blocking_props

PATH = "data/hub-layouts.json"

WALL = 0xc8b292
ROOF = 0x8f4e2a
LEAF = 0x5c7f42
ROCK = 0x8a8274
STONE_WALL = 0x9b8970
ROAD_A = 0xcbb98a
ROAD_B = 0xd4c39a
MARTIAL_C = 0xd8d2c4
COMMON_C = 0x9a7a4a
BEGGAR_C = 0x6a6a6a
CORE_Y = 5.44         # 테라스 위 전각·소품 baseY (테라스 윗면 5.38 + 0.06)
# 핵심 테라스 길 포장 y. 길 윗면은 road.y + 0.10(층 0)~0.118(층 1)이라 5.44면
# 5.54~5.558 (= 테라스 윗면 5.38보다 16~18cm 위)이 되어 발이 돌판에 파묻혔다.
# 5.30이면 윗면 5.40~5.418 로 발끝(5.38)보다 2~4cm만 높고 테라스 윗면과는 z-fighting 없음.
CORE_ROAD_Y = 5.30

elements = []
props = []
npcs = []
roads = []
hall_by_key = {}
problems = []


def hall(key, x, z, w, d, h, base, sign, fac, zone, rot=0.0):
    el = {"kind": "hall", "x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2),
          "h": round(h, 2), "baseY": base, "wallColor": WALL, "roofColor": ROOF, "zone": zone}
    if sign:
        el["sign"] = sign
        el["facility"] = fac
    if rot:
        el["rotationY"] = rot
    elements.append(el)
    if key:
        hall_by_key[key] = el
    return el


def wall(x, z, w, d, h=4.6, color=STONE_WALL, zone="outer", rot=0.0):
    el = {"kind": "wall", "x": x, "z": z, "w": w, "d": d, "h": h, "color": color, "zone": zone}
    if rot:
        el["rotationY"] = rot
    elements.append(el)


def fence(x, z, w, d, h=1.15, color=0x9a8a72, zone="outer"):
    elements.append({"kind": "fence", "x": x, "z": z, "w": w, "d": d, "h": h,
                     "color": color, "zone": zone})


def arena(x, z, w, d, base=0, zone="outer", ring=False):
    el = {"kind": "arena", "x": x, "z": z, "w": w, "d": d, "zone": zone}
    if base:
        el["baseY"] = base
    if ring:
        el["ring"] = True
    elements.append(el)


def road(x, z, w, d, color=ROAD_B, y=None):
    r = {"x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2), "color": color}
    if y:
        r["y"] = y
    roads.append(r)


def prop(kind, x, z, base=0, **kw):
    p = {"kind": kind, "x": round(x, 2), "z": round(z, 2), "baseY": base}
    p.update(kw)
    props.append(p)
    return p


def npc(nid, name, x, y, z, role, job, zone, line, wander=None, route=None,
        speed=None, color=None):
    n = {"id": nid, "name": name, "x": round(x, 2), "z": round(z, 2), "y": y,
         "role": role, "job": job, "zone": zone, "line": line,
         "color": color if color is not None else (MARTIAL_C if role == "martial" else
                                                    BEGGAR_C if role == "beggar" else COMMON_C)}
    if wander is not None:
        n["wanderRadius"] = wander
    if route is not None:
        n["route"] = [[round(rx, 2), round(rz, 2)] for rx, rz in route]
    if speed is not None:
        n["speed"] = speed
    npcs.append(n)
    return n


def local_to_world(h, lx, lz):
    rot = h.get("rotationY", 0.0)
    c, s = round(math.cos(rot)), round(math.sin(rot))
    return h["x"] + lx * c + lz * s, h["z"] - lx * s + lz * c


WALL_T = 0.35      # openBuilding 벽 두께 (hub-templates.js)
INNER_SPAWN = 1.25 # 실내 스폰: 벽 안쪽면에서 최소 여유 (m) — tools/fix-npc-wall-clearance.py 와 같은 규칙
INNER_KEEP = 1.0   # 실내: (벽 여유 - wanderRadius) 최소 (m)
AISLE = 1.25       # 중앙 통로 반폭 (|local x| < 1.25 는 가구가 없다)
EPS = 0.03


def fit_indoor(h, lx, lz, wander):
    """실내 NPC 자리를 벽 여유 규칙에 맞춘다 (tools/fix-npc-wall-clearance.py 와 같은 식).
    중앙 통로(|lx|<1.25) 안에서만 안쪽으로 밀고, 그래도 모자라면 wanderRadius 를 줄인다."""
    w, d = h["w"], h["d"]
    wr = 2.0 if wander is None else wander

    def clearance(x, z):
        return min(w / 2 - WALL_T - abs(x), d / 2 - WALL_T - abs(z))

    c = clearance(lx, lz)
    if c < INNER_SPAWN and abs(lx) < AISLE:
        need = max(INNER_SPAWN + EPS, wr + INNER_KEEP + EPS)
        need = min(need, max(INNER_SPAWN + EPS, min(w / 2 - WALL_T, d / 2 - WALL_T)))
        if w / 2 - WALL_T - abs(lx) < need:
            hx = max(0.0, w / 2 - WALL_T - need)
            lx = math.copysign(min(abs(lx), hx), lx) if lx != 0 else 0.0
        if d / 2 - WALL_T - abs(lz) < need:
            hz = max(0.0, d / 2 - WALL_T - need)
            lz = math.copysign(min(abs(lz), hz), lz) if lz != 0 else 0.0
        c = clearance(lx, lz)
    if c - wr < INNER_KEEP:
        wr = max(0.0, math.floor((c - INNER_KEEP - 0.02) * 100 + 1e-6) / 100)
    return lx, lz, wr


def in_hall(key, nid, name, role, job, zone, line, slot="front", lx=None, lz=None,
            wander=1.0, **kw):
    """열린 건물 실내 안전 자리(중앙 통로 앞쪽)에 NPC를 놓는다.
    front: 문 안쪽 중앙 통로 (0, d/2-1.9) — 모든 시설에서 안전한 자리.
    front2/front3: ±0.65 약간 깊이. back: 카운터/약장 앞 (0, -d/2+2.4) — 사찰·관아 제외.
    fit_indoor 가 벽 여유(스폰 1.25m·배회 여유 1.0m)를 보장하도록 자리/반경을 맞춘다."""
    h = hall_by_key[key]
    w, d = h["w"], h["d"]
    slots = {
        "front": (0.0, d / 2 - 1.9),
        "front2": (0.65, max(d / 2 - 2.8, -d / 2 + 4.1)),
        "front3": (-0.65, max(d / 2 - 3.3, -d / 2 + 4.6)),
        "back": (0.0, -d / 2 + 2.4),
    }
    if lx is not None:
        px, pz = lx, lz
    else:
        px, pz = slots[slot]
    px, pz, wander = fit_indoor(h, px, pz, wander)
    wx, wz = local_to_world(h, px, pz)
    return npc(nid, name, wx, h["baseY"], wz, role, job, zone, line, wander=wander, **kw)


# =====================================================================
# 1. 마을 — 등봉촌 (zone village)
# =====================================================================
road(0, 173.6, 370, 22.4, ROAD_A)          # 마을 큰길
road(0, 215, 22.4, 42, ROAD_B)             # 남쪽 출구 길
road(0, 11.2, 22.4, 369.6, ROAD_B)         # 중앙 대로 (산문→천왕전)
road(0, 0, 268.8, 22.4, ROAD_A)            # 외곽 동서 길
road(0, -162.4, 246.4, 19.6, ROAD_A, CORE_ROAD_Y)  # 핵심 테라스 큰길

v_inn = hall("v_inn", -46, 151, 16, 11, 4.8, 0, "숭산객잔", "inn", "village")
v_book = hall("v_book", -96, 152.5, 11, 8, 4.0, 0, "천축서점", "book", "village")
v_school = hall("v_school", -140, 152, 11, 8, 3.8, 0, "등봉학당", "book", "village")
v_pharm = hall("v_pharm", 46, 152.5, 11, 8, 4.0, 0, "보리약방", "pharmacy", "village")
v_cloth = hall("v_cloth", 96, 152.5, 11, 8, 4.0, 0, "가사포목", "cloth", "village")
v_station = hall("v_station", 140, 151.5, 12, 8.5, 4.2, 0, "등봉역참", "station", "village")
v_shrine = hall("v_shrine", 172, 152, 9, 7, 3.8, 0, "등봉사당", "shrine", "village")
v_rest = hall("v_rest", -100, 195.5, 13, 9, 4.4, 0, "산채주루", "restaurant", "village", math.pi)
v_shop = hall("v_shop", -46, 196, 11, 8, 4.0, 0, "등봉잡화", "shop", "village", math.pi)
v_smith = hall("v_smith", 46, 196, 12, 8.5, 4.2, 0, "금강대장간", "smithy", "village", math.pi)
v_tea = hall("v_tea", 96, 196, 11, 8, 4.0, 0, "청죽다관", "tea", "village", math.pi)
# 닫힌 민가·오두막 (들어갈 수 없는 집)
hall(None, -174, 152, 9, 6.5, 3.6, 0, None, None, "village")
hall(None, -119, 152, 9, 6.5, 3.6, 0, None, None, "village")
hall(None, 118, 152, 9, 6.5, 3.6, 0, None, None, "village")
hall(None, -174, 196, 9, 6.5, 3.6, 0, None, None, "village", math.pi)
hall(None, -143, 196, 9, 6.5, 3.6, 0, None, None, "village", math.pi)
hall(None, 72, 196, 9, 6.5, 3.6, 0, None, None, "village", math.pi)

for sx, sz, sign in [(-20, 166, "증병 노점"), (22, 166, "과일 노점"), (-68, 166, "약초 노점"),
                     (68, 166, "차 노점"), (-28, 181, "만두 노점"), (28, 181, "도검 노점")]:
    elements.append({"kind": "stall", "x": sx, "z": sz, "w": 3.4, "d": 1.9, "h": 0.9,
                     "sign": sign, "zone": "village"})
elements.append({"kind": "table", "x": -30, "z": 160.5})
elements.append({"kind": "chest", "x": -52.4, "z": 146.9})  # 숭산객잔 안쪽 구석 (도난 상자)

# 마을 소품
for x, z in [(-12.6, 161.2), (12.6, 161.2), (-12.6, 185.9), (12.6, 185.9),
             (-58, 161.2), (58, 161.2), (-102, 161.2), (102, 161.2),
             (-112, 185.9), (112, 185.9), (-148, 161.2), (148, 161.2)]:
    prop("lantern", x, z, color=0xc23a2a)
for x, z in [(-158, 161.2), (158, 161.2), (-20, 185.7), (20, 161.3)]:
    prop("banner", x, z, color=0xc23a2a)
prop("well", 16, 204)
prop("well", -16, 208)
prop("cart", -60, 160)
prop("cart", 104, 160)
prop("cart", 140, 160.2)
for x, z in [(-52, 158.8), (-48.5, 159.1), (-88.5, 189.4), (-91.5, 189.8),
             (99, 189.4), (102, 189.7), (-41, 190.5), (136.5, 158), (140.2, 158.6)]:
    prop("jar", x, z)
for x, z in [(40, 190.6), (43.4, 190.3), (-47.5, 190.5), (143.5, 158.4)]:
    prop("crate", x, z)
for x, z in [(48, 158.4), (50.5, 158.2), (44.5, 158.7),
             (-76, 190), (-72, 188.5), (-68, 190.5), (-64, 188.8), (-80, 188.9),
             (163, 158), (166, 158.6)]:
    prop("herb", x, z, color=0x5a9a4a)
for x, z in [(-150, 140), (-108, 140), (-62, 141), (-20, 140), (20, 141), (62, 140), (108, 140),
             (150, 140), (186, 142), (-186, 142),
             (-160, 214), (-128, 216), (-90, 215), (-56, 216), (-28, 216), (28, 216), (56, 214),
             (92, 216), (128, 214), (164, 216), (-188, 204), (188, 202),
             (-82, 150), (-63, 151), (-78, 155), (71, 151), (76, 154.5), (156, 150),
             (-78, 196.5), (-66, 193), (116, 196), (134, 198), (156, 196), (176, 196),
             (-192, 172), (192, 176), (-110, 216), (112, 214)]:
    prop("tree", x, z, color=LEAF)
for x, z in [(110, 140), (-94, 141), (64, 216), (-48, 216), (166, 210), (-186, 170)]:
    prop("pine", x, z)

# =====================================================================
# 2. 산문길 (zone path)
# =====================================================================
p_pav = hall("p_pav", -34, 108, 9, 7, 4.0, 0, "숭산정", "shrine", "path")
# 길 양옆 낮은 담장 (산문·마을 쪽은 열려 있다)
fence(-14.5, 95, 0.5, 14, zone="path")
fence(-14.5, 124, 0.5, 16, zone="path")
fence(14.5, 96, 0.5, 16, zone="path")
fence(14.5, 125, 0.5, 14, zone="path")
for x, z in [(-12.8, 92), (12.8, 92), (-12.8, 106), (12.8, 106), (-12.8, 120), (12.8, 120)]:
    prop("lantern", x, z, color=0xc23a2a)
for x, z in [(-12.6, 86), (12.6, 86), (-12.6, 131), (12.6, 131)]:
    prop("banner", x, z, color=0xc23a2a)
for x, z in [(-22, 90), (22, 90), (-24, 104), (24, 102), (-22, 120), (22, 118),
             (-30, 96), (32, 94), (-34, 122), (36, 108), (-42, 104), (44, 96),
             (-44, 116), (42, 126), (-30, 132), (30, 132)]:
    if abs(x - p_pav["x"]) < p_pav["w"] / 2 + 1.0 and abs(z - p_pav["z"]) < p_pav["d"] / 2 + 1.0:
        continue
    prop("pine", x, z)
for x, z in [(-46, 98), (46, 120), (26, 126), (-26, 100)]:
    prop("bamboo", x, z)
for x, z in [(-19, 98), (19, 114), (28, 92), (-28, 128), (18, 128), (-16, 118)]:
    prop("rock", x, z, scale=0.7)
for x, z in [(-20, 100), (-18, 112), (20, 98), (22, 112), (-26, 112), (26, 118),
             (-36, 94), (34, 118), (-44, 100), (40, 100), (30, 108), (-40, 126)]:
    prop("herb", x, z, color=0x5a9a4a)

# =====================================================================
# 3. 외곽 평지 가람 (zone outer) — 동서 대칭 + 북쪽 塔林·설법원
# =====================================================================
# 남쪽 앞뜰: 종루·고루, 운수객당·공양간
o_bell = hall("o_bell", -25, 68, 8, 8, 4.8, 0, "종루", "shrine", "outer")
o_drum = hall("o_drum", 25, 68, 8, 8, 4.8, 0, "고루", "shrine", "outer")
o_guest = hall("o_guest", -62, 64, 16, 10, 4.6, 0, "운수객당", "house", "outer")
o_kitchen = hall("o_kitchen", 58, 64, 16, 10, 4.8, 0, "공양간", "restaurant", "outer")
o_westdorm = hall("o_westdorm", -104, 64, 14, 10, 4.4, 0, "서승방", "house", "outer")
o_dining = hall("o_dining", 88, 64, 12, 9, 4.4, 0, "오관당", "restaurant", "outer")
o_eastdorm = hall("o_eastdorm", 126, 62, 14, 10, 4.4, 0, "동승방", "house", "outer")
# 남쪽 중단: 다선정·집회정 / 나한당·연무당 (목인항 연무장 양옆)
o_tea = hall("o_tea", -32, 47, 10, 8, 4.0, 0, "다선정", "tea", "outer")
o_assembly = hall("o_assembly", 30, 47, 11, 8, 4.2, 0, "집회정", "office", "outer")
o_nahan = hall("o_nahan", -72, 30, 17, 11, 4.8, 0, "나한당", "house", "outer")
o_train = hall("o_train", 72, 30, 16, 10, 4.8, 0, "연무당", "office", "outer")
o_novice = hall("o_novice", -105, 34, 14, 10, 4.4, 0, "행자승방", "house", "outer")
o_chant = hall("o_chant", 110, 32, 15, 10, 4.8, 0, "염불당", "office", "outer")
o_herbyard = hall("o_herbyard", -138, 46, 12, 8, 3.8, 0, "약초건조장", "warehouse", "outer")
# 서북: 塔林(석탑 숲) + 탑림전·탑림창고·병기방
o_pagoda_store = hall("o_pagoda_store", -52, -50, 13, 9, 4.2, 0, "탑림창고", "warehouse", "outer")
o_smith = hall("o_smith", -30, -32, 14, 10, 4.4, 0, "병기방", "smithy", "outer")
o_pagoda_hall = hall("o_pagoda_hall", -102, -22, 9, 7, 3.8, 0, "탑림전", "shrine", "outer")
# 동북·중앙: 천왕전(중축) + 약사전·설법당·선정당
o_king = hall("o_king", 0, -64, 20, 11, 5.8, 0, "천왕전", "office", "outer")
o_med = hall("o_med", 30, -32, 14, 10, 4.6, 0, "약사전", "pharmacy", "outer")
o_dharma = hall("o_dharma", 72, -34, 18, 11, 5.2, 0, "설법당", "office", "outer")
o_zen = hall("o_zen", 114, -36, 15, 10, 4.8, 0, "선정당", "office", "outer")
# 외곽 오두막 2채
hall(None, 140, 40, 9, 6.5, 3.4, 0, None, None, "outer")
hall(None, 138, -72, 10, 7, 3.6, 0, None, None, "outer")

# 성벽·산문·내문·담장 (기존 외곽 성벽 유지)
wall(-84, 84, 140, 3.92, 5.52)
wall(84, 84, 140, 3.92, 5.52)
wall(-154, -39.2, 3.92, 246.4, 5.52)
wall(154, -39.2, 3.92, 246.4, 5.52)
elements.append({"kind": "gate", "x": 0, "z": 84, "sign": "소림사 산문"})
elements.append({"kind": "gate", "x": 0, "z": -95.2, "sign": "소림 내문"})
fence(-78.4, -95.2, 134.4, 1.12, 1.2)
fence(78.4, -95.2, 134.4, 1.12, 1.2)
# 앞뜰 길 양옆 담장 (대로변) — z<50 은 열려 있어 좌우 구역으로 들어간다
for sx in [-1, 1]:
    fence(sx * 13.5, 66, 0.5, 32, zone="outer")       # z 50..82
    fence(sx * 13.5, 30, 0.5, 12, zone="outer")       # z 24..36 (도록)
    fence(sx * 13.5, -76, 0.5, 12, zone="outer")      # z -82..-70
fence(-65, 41.5, 62, 0.5, zone="outer")               # 다선정·나한당 앞 구분 담장 (행자승방 입구는 열어 둠)
fence(70, 41.5, 74, 0.5, zone="outer")
# 塔林 울타리 (동쪽·남쪽에 출입구)
fence(-145, -57.5, 0.5, 61, zone="outer")
fence(-108, -88, 74, 0.5, zone="outer")
fence(-71, -73, 0.5, 30, zone="outer")
fence(-71, -36.5, 0.5, 19, zone="outer")
fence(-125.5, -27, 39, 0.5, zone="outer")
fence(-84.5, -27, 27, 0.5, zone="outer")

# 연무장 (목인항·서연무장·동연무장)
arena(0, 30, 48, 24)
arena(-90, 0, 36, 26)
arena(90, 0, 36, 26)
elements.append({"kind": "signpost", "x": 8.4, "z": 212.8})

# 외곽 소품 — 목인항(목인·긴장대·깃발·상자)
for x, z, s in [(-16, 23, 1.0), (16, 23, 1.0), (-16, 36, 0.95), (16, 36, 0.95),
                (-21, 30, 1.05), (21, 29.5, 1.0), (-19, 39.5, 0.9), (19, 20.5, 0.9)]:
    prop("dummy", x, z, scale=s)
for x, z in [(-23, 18.6), (23, 18.6), (-23, 41.4), (23, 41.4)]:
    prop("banner", x, z, color=0xc23a2a)
for x, z in [(-20, 25.6), (20, 25.6), (-20, 34.4), (20, 34.4)]:
    prop("crate", x, z)
# 서연무장·동연무장
for x, z in [(-99, -7), (-99, 7), (-81, -7), (-81, 7), (-93, 0), (-87, 0)]:
    prop("dummy", x, z, scale=1.0)
for x, z in [(99, -7), (99, 7), (81, -7), (81, 7), (93, 0), (87, 0)]:
    prop("dummy", x, z, scale=1.0)
for x, z in [(-110, -15), (-110, 15), (-70, -15), (-70, 15), (110, -15), (110, 15),
             (70, -15), (70, 15)]:
    prop("banner", x, z, color=0x3f6a9a)
# 塔林 석탑 18기 + 소나무·등롱·향로·바위
for x, z, s in [(-134, -80, 1.3), (-120, -82, 0.95), (-108, -78, 1.1), (-94, -82, 0.85),
                (-82, -78, 1.05), (-136, -62, 1.0), (-122, -64, 1.45), (-106, -62, 0.9),
                (-92, -64, 1.2), (-80, -58, 0.9), (-134, -46, 0.9), (-118, -46, 1.15),
                (-102, -44, 0.85), (-88, -42, 1.0), (-126, -34, 0.8), (-98, -34, 1.1),
                (-112, -52, 0.95), (-84, -34, 0.75)]:
    prop("pagoda", x, z, scale=s, color=0x9a9488)
for x, z in [(-128, -74), (-100, -72), (-116, -56), (-86, -70), (-140, -70), (-76, -40)]:
    prop("pine", x, z)
for x, z in [(-132, -70), (-100, -50), (-84, -66), (-116, -38)]:
    prop("lantern", x, z, color=0xe8c86a)
for x, z in [(-104, -36), (-110, -70)]:
    prop("incense", x, z, scale=0.9)
for x, z in [(-140, -56), (-112, -70), (-96, -58), (-88, -80), (-78, -34)]:
    prop("rock", x, z, scale=0.9)
for x, z in [(-125, -70), (-103, -68), (-127, -40), (-91, -36)]:
    prop("bamboo", x, z)

# 향로 (전각 앞)
for x, z, s, b in [(0, -51.5, 1.4, 0), (-72, 38.6, 1.0, 0), (72, 38.6, 1.0, 0),
                   (-102, -16.8, 0.9, 0), (30, 52.8, 0.9, 0), (-32, 52.8, 0.9, 0)]:
    prop("incense", x, z, base=b, scale=s)

# 외곽 등롱 (대로·동서 길·전각 앞)
for x, z in [(-12.6, 80), (12.6, 80), (-12.6, 54), (12.6, 54), (-12.6, 16), (12.6, 16),
             (-12.6, -16), (12.6, -16), (-12.6, -74), (12.6, -74),
             (-30, 12.8), (30, 12.8), (-30, -12.8), (30, -12.8),
             (-60, 12.8), (60, 12.8), (-60, -12.8), (60, -12.8),
             (-110, 12.8), (110, 12.8), (-110, -12.8), (110, -12.8)]:
    prop("lantern", x, z, color=0xc23a2a)
for x, z in [(-18.5, 71.5), (18.5, 71.5), (-53.5, 69.5), (49, 69.5), (81, 68.5), (95, 68.5),
             (-97, 69.5), (-111, 69.5), (119, 67.5), (133, 67.5),
             (-27.5, 52), (-36.5, 52), (24.5, 52), (36, 52),
             (-64, 36), (-80, 36), (64, 36), (80, 36), (-99, 40), (-112, 40),
             (102, 37.5), (118, 37.5), (-132, 50.5), (-144, 50.5),
             (-12, -58), (12, -58), (-23.5, -26.5), (-36.5, -26.5), (23.5, -26.5), (36.5, -26.5),
             (63.5, -28), (81, -28), (106.5, -31), (121.5, -31),
             (-46, -44.5), (-58.5, -44.5), (-97.8, -18.2), (-106.2, -18.2)]:
    prop("lantern", x, z, color=0xc23a2a)

# 외곽 깃발
for x, z in [(-15, 80.5), (15, 80.5), (-15, 44.5), (15, 44.5), (-22, 14.5), (22, 14.5),
             (-64, 14.5), (64, 14.5), (-15, -55), (15, -55)]:
    prop("banner", x, z, color=0xc23a2a)

# 외곽 우물·수레·장독대·궤짝·약초밭
for x, z in [(-22, 49), (52, 46), (130, 20), (-50, -78)]:
    prop("well", x, z)
for x, z in [(-42, 56), (40, 56), (104, -20), (-120, -20), (-88, 44)]:
    prop("cart", x, z)
for x, z in [(96, 54), (99.5, 54), (103, 54), (106.5, 54), (98, 51.2), (102, 51.2),
             (-39, 45), (-41.5, 48), (-124, 40), (-120, 44)]:
    prop("jar", x, z)
for x, z in [(-56, -42), (-59.5, -44), (-22, -25), (-19.5, -26.3), (68, 57), (75, 68),
             (53, 57.3), (-131, 51), (-135.5, 51.3)]:
    prop("crate", x, z)
for x, z in [(-134, 20), (-130, 22), (-126, 20), (-134, 25), (-129, 27), (-124, 25),
             (-138, 18), (-140, 23), (37, 47.5), (34, 49.5), (40, 50),
             (100, 44), (104, 46), (96, 47), (-108, -12), (-112, -10), (-100, -13)]:
    prop("herb", x, z, color=0x5a9a4a)

# 외곽 나무·대나무·바위
for x, z in [(-148, 76), (-148, 54), (-148, 22), (-148, -8), (-125, 76), (-84, 72),
             (-40, 76), (40, 76), (74, 73), (105, 74), (141, 70), (146, 20), (146, -20),
             (146, -50), (110, -60), (80, -70), (60, -78), (30, -80), (-20, -82),
             (-40, -80), (-148, 36), (-88, 24), (-118, 14), (86, 20), (60, -20),
             (44, -78), (-70, -76), (150, 48), (-150, 66)]:
    prop("pine", x, z)
for x, z in [(-142, 30), (-142, 12), (-142, 62), (142, 62), (142, 30), (-100, 16),
             (-46, 20), (46, 20), (104, 16), (-70, 54), (70, 54), (-138, -84),
             (-64, -84), (64, -84), (-28, -86), (28, -86), (112, -60), (144, 0)]:
    prop("tree", x, z, color=LEAF)
for x, z in [(142, 56), (142, -40), (-150, 14), (146, 6), (66, -84), (-66, -84),
             (-146, -24), (150, -56)]:
    prop("bamboo", x, z)
for x, z in [(-20, -88), (20, -88), (48, -86), (-48, -86), (-76, -60), (-146, 46),
             (146, -12), (150, 32), (-150, 74), (150, 70), (-84, 46), (144, 44),
             (-122, 14), (122, 12), (12, 44), (-12, 44)]:
    prop("rock", x, z, scale=0.8)

# =====================================================================
# 4. 핵심 테라스 (zone core, baseY 5.44) — 대웅보전·장경각·방장 후원
# =====================================================================
elements.append({"kind": "terrace", "x": 0, "z": -168, "w": 268.8, "d": 95.2, "h": 5.24,
                 "color": 0x8a8274})
elements.append({"kind": "ramp", "surface": "path", "x": 0, "z": -109.2, "w": 22.4, "d": 39.2,
                 "axis": "z", "h0": 5.44, "h1": 0})
elements.append({"kind": "ramp", "surface": "rough", "x": 0, "z": -109.2, "w": 190.4, "d": 39.2,
                 "axis": "z", "h0": 5.44, "h1": 0, "color": 0x8a8274})
# 테라스 길 (남쪽 산책로 두 갈래 · 중앙 광장 · 북쪽 큰길 연결)
road(-70, -126.5, 116, 6, ROAD_B, CORE_ROAD_Y)
road(70, -126.5, 116, 6, ROAD_B, CORE_ROAD_Y)
road(0, -140, 14, 25, ROAD_B, CORE_ROAD_Y)
road(0, -181.5, 10, 18, ROAD_B, CORE_ROAD_Y)
for x0, key_w in [(-48, 7), (48, 7), (-84, 6), (86, 7), (-112, 6), (120, 6)]:
    road(x0, -180.5, key_w, 20, ROAD_B, CORE_ROAD_Y)
# 테라스 남쪽 난간 담장 (비탈로 굴러떨어지지 않게, 중앙 계단은 비움)
fence(-74, -121.5, 120, 0.5, 1.1, zone="core")
fence(74, -121.5, 120, 0.5, 1.1, zone="core")

k_main = hall("k_main", 0, -198, 28, 16, 6.8, CORE_Y, "소림사 대웅보전", "office", "core")
k_sutra = hall("k_sutra", -48, -196, 17, 11, 5.6, CORE_Y, "장경각", "book", "core")
k_vinaya = hall("k_vinaya", 48, -196, 17, 11, 5.6, CORE_Y, "계율선당", "office", "core")
k_ancestor = hall("k_ancestor", -84, -196, 11, 8, 5.0, CORE_Y, "조사전", "shrine", "core")
k_sermon = hall("k_sermon", 86, -196, 15, 10, 5.4, CORE_Y, "선법당", "office", "core")
k_dharma = hall("k_dharma", -112, -194, 13, 9, 5.0, CORE_Y, "달마동", "warehouse", "core")
k_elder = hall("k_elder", 120, -194, 12, 9, 4.8, CORE_Y, "장로원", "house", "core")
k_zen_dorm = hall("k_zen_dorm", -100, -137, 13, 9, 4.8, CORE_Y, "선정원", "house", "core")
k_monk_dorm = hall("k_monk_dorm", -62, -136, 15, 10, 4.8, CORE_Y, "소림승방", "house", "core")
k_abbot = hall("k_abbot", 62, -136, 15, 10, 5.0, CORE_Y, "방장실", "house", "core")
k_garden = hall("k_garden", 100, -137, 9, 7, 4.4, CORE_Y, "후원정", "shrine", "core")

# 핵심 테라스 소품
prop("incense", 0, -186.5, base=CORE_Y, scale=1.4)
prop("incense", 0, -152.5, base=CORE_Y, scale=1.1)
prop("incense", 100, -130.5, base=CORE_Y, scale=0.8)
for x, z in [(-12.6, -150), (12.6, -150), (-12.6, -176), (12.6, -176),
             (-17, -187), (17, -187), (-38, -189), (38, -189),
             (-57, -189.5), (-77, -189.5), (58, -189), (77, -189),
             (-105, -188.5), (-119, -188), (111, -188.5), (129, -188.5),
             (-93, -130), (-107, -130), (-54, -130), (-70, -130),
             (54, -130), (70, -130), (95, -132), (105, -132)]:
    prop("lantern", x, z, base=CORE_Y, color=0xc23a2a)
for x, z in [(-20, -184.5), (20, -184.5), (-30, -178), (30, -178)]:
    prop("banner", x, z, base=CORE_Y, color=0xc23a2a)
for x, z in [(-126, -170), (126, -170), (-80, -212), (80, -212), (-124, -134), (118, -134),
             (-20, -210), (20, -210), (-74, -146), (74, -146), (-112, -128), (112, -152),
             (-126, -152), (126, -152)]:
    prop("pine", x, z, base=CORE_Y)
for x, z in [(108, -146), (113, -140), (107, -131), (118, -136), (122, -142),
             (-112, -146), (-118, -140), (-116, -128)]:
    prop("bamboo", x, z, base=CORE_Y)
for x, z in [(112, -129), (124, -138), (105, -147), (-108, -134), (-120, -146),
             (-126, -124), (88, -150), (-88, -150)]:
    prop("rock", x, z, base=CORE_Y, scale=0.9)
for x, z in [(-116, -152), (-122, -158), (116, -158), (122, -164), (-20, -130), (20, -130)]:
    prop("herb", x, z, base=CORE_Y, color=0x5a9a4a)

# 산봉우리 (배경)
for x, z, s in [(-173.6, -207.2, 17.28), (173.6, -201.6, 17.28), (0, -229.6, 15.84)]:
    elements.append({"kind": "peak", "x": x, "z": z, "scale": s, "color": ROCK})

# 건물 입구 앞 포장 (작은 마당) — 모든 이름 있는 건물 문 앞에 4.5m 깊이 포장
for el in elements:
    if el["kind"] != "hall" or not el.get("sign"):
        continue
    rot = el.get("rotationY", 0.0)
    wz = el["z"] + (el["d"] / 2 + 2.25) * (-1 if abs(rot - math.pi) < 0.01 else 1)
    # 테라스 위 전각의 문 앞 포장도 길과 같은 y(CORE_ROAD_Y)로 — baseY(5.44)로 두면 또 파묻힌다
    road(el["x"], wz, min(el["w"] * 0.62, 8), 4.5, ROAD_B,
         CORE_ROAD_Y if el.get("baseY") == CORE_Y else (el["baseY"] or None))

# =====================================================================
# 5. NPC — 기존 32명 id·이름·역할·직업 유지 + 새 생활 NPC
# =====================================================================
# --- 마을 (기존) ---
in_hall("v_inn", "shaolin_innkeeper", "숭산객잔 주인", "commoner", "innkeeper", "village",
        "어서 오시오. 등봉촌에서 소림으로 가는 길이오.", slot="back", wander=1.12)
in_hall("v_inn", "shaolin_waiter", "점소이", "commoner", "waiter", "village",
        "무엇을 드시겠습니까?", slot="front2", wander=1.5)
in_hall("v_pharm", "shaolin_pharmacist", "보리약방 주인", "commoner", "pharmacist", "village",
        "약재가 늘 부족하오.", slot="back", wander=1.12)
in_hall("v_book", "shaolin_bookseller", "천축서점 주인", "commoner", "merchant", "village",
        "무학 서적과 소설이 있소.", slot="back", wander=1.12)
in_hall("v_cloth", "shaolin_clothier", "가사포목 주인", "commoner", "merchant", "village",
        "도포도 맞춰 가오.", slot="back", wander=1.12)
in_hall("v_shop", "shaolin_grocer", "등봉잡화 주인", "commoner", "merchant", "village",
        "건량이며 금창약이며 다 있소.", slot="back", wander=1.12)
in_hall("v_smith", "shaolin_smith", "대장장이", "commoner", "smith", "village",
        "소림 병기도 내가 벼리오.", slot="back", wander=1.12)
in_hall("v_rest", "shaolin_restaurant", "산채주루 주인", "commoner", "restaurant_host", "village",
        "하산한 제자들이 즐겨 찾소.", slot="back", wander=1.12)
in_hall("v_tea", "shaolin_tea", "청죽다관 주인", "commoner", "tea_host", "village",
        "따뜻한 차 한 잔 하시오.", slot="back", wander=1.12)
in_hall("v_station", "shaolin_station", "등봉역참지기", "commoner", "station_keeper", "village",
        "말은 역참 표지에서 빌리시오.", slot="back", wander=1.12)
npc("shaolin_beggar", "개방 거지", 14, 0, 176, "beggar", "beggar", "village",
    "소림 소문은 개방이 다 압니다.", wander=7, color=BEGGAR_C)
for i, (x, z) in enumerate([(-24, 186), (32, 159.5), (-64, 170), (80, 188), (10, 204)]):
    npc(f"shaolin_resident{i + 1}", "등봉촌 주민", x, 0, z, "commoner", "resident", "village",
        "소림 덕에 이 마을이 번창하오.", wander=8.4)
npc("shaolin_traveler1", "강호 여행객", 12, 0, 190, "commoner", "traveler", "village",
    "소림 구경을 왔소.", wander=8.4)
npc("shaolin_porter1", "짐꾼", 8, 0, 178, "commoner", "porter", "village",
    "짐을 나르는 길이오.", wander=8.4)
# --- 마을 (새 생활 NPC) ---
in_hall("v_school", "shaolin_school_teacher", "등봉학당 선생", "commoner", "clerk", "village",
        "글을 읽고 덕을 닦는 곳이오.", slot="back", wander=1.12)
in_hall("v_school", "shaolin_school_student", "등봉학당 학동", "commoner", "resident", "village",
        "오늘은 천자문을 외우오.", slot="front2", wander=1.0)
in_hall("v_shrine", "shaolin_shrine_village", "등봉사당 지기", "commoner", "shrine_keeper", "village",
        "동네 산신께 빌고 가시오.", slot="front", wander=1.12)
in_hall("v_rest", "shaolin_rest_guest", "주루 손님", "commoner", "traveler", "village",
        "산채주루의 산채비빔밥이 일품이오.", slot="front2", wander=1.0)
in_hall("v_tea", "shaolin_tea_guest", "다관 차객", "commoner", "traveler", "village",
        "청죽차 향이 좋소.", slot="front2", wander=1.0)
npc("shaolin_stall_tteok", "증병 노점 상인", -20, 0, 163.7, "commoner", "merchant", "village",
    "갓 찐 떡이오.", wander=1.2)
npc("shaolin_stall_herb", "약초 노점 상인", -68, 0, 163.7, "commoner", "merchant", "village",
    "산에서 캔 약초요.", wander=1.2)
npc("shaolin_stall_tea", "차 노점 상인", 68, 0, 163.7, "commoner", "merchant", "village",
    "따뜻한 차 한 잔.", wander=1.2)
npc("shaolin_resident6", "등봉촌 주민", 28, 0, 186, "commoner", "resident", "village",
    "소림 덕에 이 마을이 번창하오.", wander=8.4)
npc("shaolin_resident7", "등봉촌 주민", -110, 0, 170, "commoner", "resident", "village",
    "소림 덕에 이 마을이 번창하오.", wander=8.4)
npc("shaolin_pilgrim1", "순례객", -130, 0, 173.6, "commoner", "traveler", "village",
    "소림에 참배하러 왔소.", route=[[-130, 173.6], [130, 173.6], [130, 178.5], [-130, 178.5]],
    speed=1.4)
# --- 산문·길 (기존 + 새) ---
npc("shaolin_guard1", "산문지기", -4.5, 0, 87, "martial", "guard", "path",
    "아미타불. 용무를 밝히시오.", wander=2.24)
npc("shaolin_guard2", "산문지기", 4.5, 0, 87, "martial", "guard", "path",
    "산문 안은 허락이 필요하오.", wander=2.24)
npc("shaolin_inner_guard", "내문지기", 4.5, 0, -91, "martial", "guard", "path",
    "본문 승려만 드시오.", wander=2.24)
in_hall("p_pav", "shaolin_pavilion_monk", "숭산정 노승", "martial", "shrine_keeper", "path",
        "숭산정에서 쉬어 가시오.", slot="front", wander=1.12)
npc("shaolin_sweeper", "쓸개 승려", -6, 0, 130, "commoner", "porter", "path",
    "길을 쓸며 마음을 닦소.",
    route=[[-6, 130], [-6, 86], [-6, 40], [-8, 20]], speed=1.2)
npc("shaolin_path_monk2", "청소 승려", 4, 0, 126, "commoner", "porter", "path",
    "낙엽을 쓸고 있소.",
    route=[[4, 126], [4, 86], [4, 44], [4, 18]], speed=1.2)
npc("shaolin_pilgrim2", "산문 순례객", -6, 0, 106, "commoner", "traveler", "path",
    "드디어 소림 산문이 눈앞이오.", wander=4)
# --- 외곽 (기존) ---
in_hall("o_guest", "shaolin_host", "지객 승려", "martial", "martial", "outer",
        "손님은 운수객당에서 쉬시오.", slot="back", wander=1.12)
in_hall("o_kitchen", "shaolin_cook", "공양간지기", "commoner", "waiter", "outer",
        "소찬을 드시오.", slot="back", wander=1.12)
in_hall("o_med", "shaolin_sect_pharmacist", "약방 승려", "commoner", "pharmacist", "outer",
        "다친 무승을 돌보오.", slot="back", wander=1.12)
in_hall("o_smith", "shaolin_sect_smith", "병기방 승려", "commoner", "smith", "outer",
        "곤봉과 선장을 다루오.", slot="back", wander=1.12)
npc("shaolin_npc1", "연무장 사형", -6, 0, 24, "martial", "martial", "outer",
    "아미타불. 산문에서는 예를 갖추시오.", wander=5)
npc("shaolin_disciple2", "소림 무승", 7, 0, 25, "martial", "martial", "outer",
    "비무를 받아주겠소.", wander=5)
npc("shaolin_patrol1", "순찰 무승", -40, 0, 38, "martial", "patrol", "outer",
    "외곽을 순찰 중이오.", route=[[-40, 38], [40, 38], [40, -44], [-40, -44]], speed=1.6)
# --- 외곽 (새 생활 NPC) ---
in_hall("o_bell", "shaolin_bell_monk", "종지기 승려", "commoner", "shrine_keeper", "outer",
        "때가 되면 범종을 치오.", slot="front", wander=1.0)
in_hall("o_drum", "shaolin_drum_monk", "고지기 승려", "commoner", "shrine_keeper", "outer",
        "법고 소리가 산을 울리오.", slot="front", wander=1.0)
in_hall("o_kitchen", "shaolin_kitchen_diner", "공양 승려", "martial", "martial", "outer",
        "소찬이 몸에 좋소.", slot="front2", wander=1.2)
in_hall("o_kitchen", "shaolin_kitchen_helper", "공양간 행자", "commoner", "waiter", "outer",
        "죽을 쑤고 있소.", slot="front3", wander=1.2)
in_hall("o_dining", "shaolin_dining_cook", "오관당 주사", "commoner", "restaurant_host", "outer",
        "오관을 챙겨 먹으시오.", slot="back", wander=1.12)
in_hall("o_dining", "shaolin_dining_six", "오관당 식사승", "martial", "martial", "outer",
        "밥 한 그릇 더 받겠소.", slot="front2", wander=1.0)
in_hall("o_tea", "shaolin_tea_monk", "다선정 지기", "commoner", "tea_host", "outer",
        "차 향으로 마음을 가라앉히오.", slot="back", wander=1.12)
in_hall("o_tea", "shaolin_tea_drinker", "다선정 차객", "martial", "martial", "outer",
        "이 차는 숭산 계곡물로 우렸소.", slot="front2", wander=1.0)
in_hall("o_assembly", "shaolin_assembly_clerk", "집회정 사무승", "commoner", "clerk", "outer",
        "의뢰는 게시판에 붙였소. 살펴보시오.", slot="front", wander=1.12)
in_hall("o_train", "shaolin_train_master", "연무당 사범", "martial", "martial", "outer",
        "몸을 낮추고 발을 맞춰라.", slot="front", wander=1.2)
in_hall("o_train", "shaolin_train_disciple", "연무 제자", "martial", "martial", "outer",
        "한 수 더 가르쳐 주십시오.", slot="front3", wander=1.0)
in_hall("o_nahan", "shaolin_nahan_master", "나한당 사범", "martial", "martial", "outer",
        "나한권은 기초에서 나오오.", slot="front", wander=1.2)
in_hall("o_nahan", "shaolin_nahan_disciple", "나한당 제자", "martial", "martial", "outer",
        "백 팔을 세는 중이오.", slot="front2", wander=1.0)
in_hall("o_chant", "shaolin_chant_elder", "염불당 노승", "martial", "martial", "outer",
        "염불 한 구절이 천 번 염불만 못하오.", slot="front", wander=1.0)
in_hall("o_chant", "shaolin_chant_monk", "염불하는 승려", "commoner", "resident", "outer",
        "나무아미타불.", slot="front2", wander=1.0)
in_hall("o_zen", "shaolin_zen_master", "선정당 좌주", "martial", "martial", "outer",
        "면벽하거든 숨소리도 내지 마라.", slot="front", wander=1.0)
in_hall("o_zen", "shaolin_zen_monk", "참선 승려", "commoner", "resident", "outer",
        "호흡을 세는 중이오.", slot="front2", wander=1.0)
in_hall("o_dharma", "shaolin_sermon_master", "설법당 법사", "martial", "martial", "outer",
        "법문은 마음이 고요할 때 들으시오.", slot="front", wander=1.2)
in_hall("o_dharma", "shaolin_sermon_monk", "청법 승려", "commoner", "resident", "outer",
        "오늘 설법은 사성제이오.", slot="front2", wander=1.0)
in_hall("o_westdorm", "shaolin_west_dorm_monk", "서승방 승려", "commoner", "resident", "outer",
        "새벽 예불을 마쳤소.", slot="front", wander=1.0)
in_hall("o_eastdorm", "shaolin_east_dorm_monk", "동승방 승려", "commoner", "resident", "outer",
        "아직 자리 정리 중이오.", slot="front", wander=1.0)
in_hall("o_novice", "shaolin_novice", "행자승", "commoner", "resident", "outer",
        "물을 길어 왔습니다.", slot="front", wander=1.2)
in_hall("o_herbyard", "shaolin_herb_monk", "약초 말리는 승려", "commoner", "resident", "outer",
        "약초를 볕에 말리고 있소.", slot="back", wander=1.2)
in_hall("o_pagoda_hall", "shaolin_pagoda_keeper", "탑림전 노승", "commoner", "shrine_keeper", "outer",
        "역대 주지 스님들의 탑이오.", slot="front", wander=1.0)
in_hall("o_pagoda_store", "shaolin_pagoda_storekeeper", "탑림창고 지기", "commoner", "clerk", "outer",
        "탑림 보수 자재가 모여 있소.", slot="back", wander=1.12)
in_hall("o_pagoda_store", "shaolin_pagoda_porter", "탑림 짐꾼", "commoner", "porter", "outer",
        "돌덩이를 나르는 중이오.", slot="front2", wander=1.2)
in_hall("o_smith", "shaolin_smith_helper", "병기방 조수", "commoner", "smith", "outer",
        "풀무를 부치는 중이오.", slot="front2", wander=1.2)
in_hall("o_med", "shaolin_med_helper", "약사전 동자", "commoner", "resident", "outer",
        "환약을 빚고 있소.", slot="front2", wander=1.2)
in_hall("o_king", "shaolin_king_guard", "천왕전 수문승", "martial", "martial", "outer",
        "천왕전을 지키는 수문승이오.", slot="front", wander=1.0)
in_hall("o_king", "shaolin_king_monk", "천왕전 승려", "commoner", "resident", "outer",
        "사대천왕께 예를 올리시오.", slot="front2", wander=1.0)
npc("shaolin_outer_walker", "탑림 순례승", -100, 0, -36, "commoner", "patrol", "outer",
    "탑림을 한 바퀴 도는 중이오.",
    route=[[-100, -36], [-104, -60], [-118, -70], [-134, -56], [-128, -40], [-110, -40]], speed=1.2)
# --- 핵심 (기존) ---
in_hall("k_main", "shaolin_chief_disciple", "수제자", "martial", "martial", "core",
        "대웅보전에서 불법을 논하오.", slot="front", wander=1.12)
in_hall("k_sutra", "shaolin_librarian", "장서각지기", "commoner", "clerk", "core",
        "비급은 지위가 서야 보오.", slot="front", wander=1.12)
in_hall("k_vinaya", "shaolin_discipline", "계율원 승려", "martial", "martial", "core",
        "계율을 어기지 마시오.", slot="front2", wander=1.12)
in_hall("k_abbot", "shaolin_elder", "소림 장로", "martial", "martial", "core",
        "기초를 다지거라.", slot="front", wander=1.12)
# --- 핵심 (새 생활 NPC) ---
in_hall("k_main", "shaolin_abbot", "방장 스님", "martial", "martial", "core",
        "아미타불. 먼 길 오셨소.", slot="front2", wander=0.8)
in_hall("k_main", "shaolin_pilgrim3", "참배객", "commoner", "traveler", "core",
        "대웅보전에 참배하러 왔습니다.", slot="front3", wander=0.8)
in_hall("k_sutra", "shaolin_sutra_copy", "필사 승려", "commoner", "clerk", "core",
        "경전을 베끼고 있소.", slot="front2", wander=1.0)
in_hall("k_vinaya", "shaolin_vinaya_disciple", "계율원 제자", "martial", "martial", "core",
        "계율을 하나씩 배워 가오.", slot="front3", wander=1.0)
in_hall("k_ancestor", "shaolin_ancestor_keeper", "조사전 향도승", "commoner", "shrine_keeper", "core",
        "역대 조사님께 향을 올리오.", slot="front", wander=1.0)
in_hall("k_sermon", "shaolin_sermon_core", "선법당 법사", "martial", "martial", "core",
        "선법은 앉아서 얻는 것이오.", slot="front", wander=1.0)
in_hall("k_dharma", "shaolin_dharma_meditator", "면벽 고수", "martial", "martial", "core",
        "…면벽 중이다. 말을 걸지 마라.", slot="front", wander=0.4)
in_hall("k_elder", "shaolin_elder_core", "장로원 노승", "martial", "martial", "core",
        "장로들은 오후에 좌선하오.", slot="front", wander=1.0)
in_hall("k_zen_dorm", "shaolin_zen_dorm_monk", "선정원 승려", "commoner", "resident", "core",
        "선정에 들기 전 몸을 풀고 있소.", slot="front", wander=1.0)
in_hall("k_monk_dorm", "shaolin_monk_dorm1", "소림승방 승려", "commoner", "resident", "core",
        "오전 예불을 마치고 돌아왔소.", slot="front", wander=1.0)
in_hall("k_monk_dorm", "shaolin_monk_dorm2", "독경 승려", "commoner", "resident", "core",
        "경전을 외우는 중이오.", slot="front2", wander=1.0)
in_hall("k_abbot", "shaolin_abbot_attendant", "방장 시자", "commoner", "resident", "core",
        "방장 스님을 모시고 있소.", slot="front2", wander=0.8)
in_hall("k_garden", "shaolin_garden_keeper", "후원 정원지기", "commoner", "resident", "core",
        "방장 후원의 대나무를 돌보오.", slot="front", wander=1.0)
npc("shaolin_core_walker", "경행하는 승려", -100, CORE_Y, -162.4, "commoner", "patrol", "core",
    "큰길을 거닐며 경을 읊조리오.", route=[[-100, -162.4], [100, -162.4]], speed=1.2)

# =====================================================================
# 6. 조립
# =====================================================================
shaolin = {
    "id": "shaolin",
    "bounds": {"minX": -201.6, "maxX": 201.6, "minZ": -240.8, "maxZ": 235.2},
    "ground": {"w": 548.8, "d": 610.4, "color": 0x749456, "x": 0, "z": -2.8},
    "palette": {"wall": WALL, "roof": ROOF, "leaf": LEAF, "rock": ROCK},
    "zones": [
        {"id": "core", "name": "대웅보전·달마언덕", "kind": "sect_core",
         "minX": -134.4, "maxX": 134.4, "minZ": -215.6, "maxZ": -120.4,
         "desc": "대웅보전·장경각·방장실."},
        {"id": "outer", "name": "천왕전 평지 가람", "kind": "sect_outer",
         "minX": -154, "maxX": 154, "minZ": -95.2, "maxZ": 84,
         "desc": "평지 대사찰 경내와 연무장·탑림."},
        {"id": "path", "name": "숭산 산문길", "kind": "sect_path",
         "minX": -56, "maxX": 56, "minZ": 84, "maxZ": 134.4,
         "desc": "등봉촌에서 산문으로 들어가는 길."},
        {"id": "village", "name": "등봉촌", "kind": "sect_village",
         "minX": -201.6, "maxX": 201.6, "minZ": 134.4, "maxZ": 235.2,
         "desc": "소림 아래 마을."},
    ],
    "roads": roads,
    "elements": elements,
    "props": props,
    "npcs": npcs,
    "travelPoint": {"x": 0, "z": 212.8},
    "exits": [{"x": 0, "z": 235.2, "label": "산 아래 길"}],
    "spawnPoints": {"start": {"x": 0, "z": 33.6}},
}

# =====================================================================
# 6.9 문 앞 통행로 장애물 정리 (2026-12-29 [#867]) — 향로·장독·깃발·약초 등을 옆/앞으로
# =====================================================================
clear_doorway_props(props, elements, roads, shaolin["bounds"], npcs,
                    spawn=shaolin.get("spawnPoints"), travel=shaolin.get("travelPoint"),
                    exits=shaolin.get("exits"), label="shaolin")

# 7. 검증 — 겹침·문 막힘·NPC 안전·열린 건물별 NPC 커버리지·기존 id 보존
# =====================================================================
B = shaolin["bounds"]


def hall_aabb(el):
    rot = el.get("rotationY", 0.0)
    w, d = el["w"], el["d"]
    if abs(abs(math.sin(rot)) - 1) < 0.1:
        w, d = d, w
    return (el["x"] - w / 2, el["x"] + w / 2, el["z"] - d / 2, el["z"] + d / 2)


def overlap(a, b, m=0.0):
    return a[0] < b[1] - m and a[1] > b[0] + m and a[2] < b[3] - m and a[3] > b[2] + m


# 7.1 건물끼리 겹침
halls = [el for el in elements if el["kind"] in ("hall",)]
hall_boxes = [hall_aabb(h) for h in halls]
for i in range(len(halls)):
    for j in range(i + 1, len(halls)):
        a, b = halls[i], halls[j]
        if abs((a.get("baseY") or 0) - (b.get("baseY") or 0)) > 1.2:
            continue
        if overlap(hall_boxes[i], hall_boxes[j]):
            problems.append(f"건물 겹침: {a.get('sign', '?')}{a['x']},{a['z']} / {b.get('sign', '?')}{b['x']},{b['z']}")

# 7.2 담장·문·노점·탁자·상자 콜라이더
struct = []
for el in elements:
    if el["kind"] == "fence":
        struct.append((el["x"] - el["w"] / 2, el["x"] + el["w"] / 2, el["z"] - el["d"] / 2, el["z"] + el["d"] / 2, "담장"))
    elif el["kind"] == "wall":
        struct.append((el["x"] - el["w"] / 2, el["x"] + el["w"] / 2, el["z"] - el["d"] / 2, el["z"] + el["d"] / 2, "성벽"))
    elif el["kind"] == "stall":
        struct.append((el["x"] - el["w"] / 2, el["x"] + el["w"] / 2, el["z"] - el["d"] / 2, el["z"] + el["d"] / 2, "노점"))
    elif el["kind"] == "table":
        struct.append((el["x"] - 0.75, el["x"] + 0.75, el["z"] - 0.5, el["z"] + 0.5, "탁자"))
    elif el["kind"] == "chest":
        struct.append((el["x"] - 0.55, el["x"] + 0.55, el["z"] - 0.375, el["z"] + 0.375, "상자"))
    elif el["kind"] == "gate":
        struct.append((el["x"] - 4.2, el["x"] + 4.2, el["z"] - 0.8, el["z"] + 0.8, "문"))

# 7.3 소품 콜라이더 근사
PR = {"tree": 0.4, "pine": 0.35, "bamboo": 0.35, "rock": 0.6, "lantern": 0.0, "crate": 0.475,
      "jar": 0.4, "cart": 0.9, "well": 0.8, "herb": 0.0, "boat": 1.0, "banner": 0.175,
      "pagoda": 0.75, "dummy": 0.35, "incense": 0.55}
prop_boxes = []
for p in props:
    r = PR.get(p["kind"], 0.3) * (p.get("scale", 1.0))
    if p["kind"] == "cart":
        prop_boxes.append((p["x"] - 0.9, p["x"] + 0.9, p["z"] - 0.6, p["z"] + 0.6, p["kind"]))
    elif r > 0:
        prop_boxes.append((p["x"] - r, p["x"] + r, p["z"] - r, p["z"] + r, p["kind"]))
    if r > 0 and (p["x"] - r < B["minX"] + 1 or p["x"] + r > B["maxX"] - 1 or
                  p["z"] - r < B["minZ"] + 1 or p["z"] + r > B["maxZ"] - 1):
        problems.append(f"소품 bounds 밖: {p['kind']} {p['x']},{p['z']}")

for i in range(len(prop_boxes)):
    for j in range(i + 1, len(prop_boxes)):
        a, b = prop_boxes[i], prop_boxes[j]
        if overlap(a[:4], b[:4], 0.05):
            problems.append(f"소품 겹침: {a[4]} {a[0]:.1f},{a[2]:.1f} / {b[4]} {b[0]:.1f},{b[2]:.1f}")
            continue
        # 소품끼리
def is_apron(r):
    return r["w"] <= 10 and r["d"] <= 5


def in_any_arena(x, z):
    for e in elements:
        if e["kind"] == "arena" and abs(x - e["x"]) < e["w"] / 2 and abs(z - e["z"]) < e["d"] / 2:
            return True
    return False


for pb in prop_boxes:
    cxz = ((pb[0] + pb[1]) / 2, (pb[2] + pb[3]) / 2)
    for hb, h in zip(hall_boxes, halls):
        if pb[4] == "chest":
            continue
        if overlap(pb[:4], hb, 0.05):
            problems.append(f"소품이 건물 안: {pb[4]} {cxz[0]:.1f},{cxz[1]:.1f} / {h.get('sign', '?')}")
    for sb in struct:
        if pb[4] == "chest":
            continue
        if overlap(pb[:4], sb[:4], 0.05):
            problems.append(f"소품이 담장·구조물과 겹침: {pb[4]} {cxz[0]:.1f},{cxz[1]:.1f} / {sb[4]} {sb[0]:.1f},{sb[2]:.1f}")
    if pb[4] not in ("herb", "dummy", "incense") and not in_any_arena(*cxz):
        for r in roads:
            if r.get("y", 0) > 0.1 or is_apron(r):
                continue
            rr = (r["x"] - r["w"] / 2, r["x"] + r["w"] / 2, r["z"] - r["d"] / 2, r["z"] + r["d"] / 2)
            if overlap(pb[:4], rr, 0.05):
                problems.append(f"소품이 길 위: {pb[4]} {cxz[0]:.1f},{cxz[1]:.1f}")

# 7.3b 문 앞 통행로 (로컬 |dx| < 1.9, 문턱 0 ~ 3.0m) — 향로·장독·깃발·약초 등 소품 금지
for _p, _h in blocking_props(props, elements, corridor=True, half=1.9, fwd0=0.0, fwd1=3.0):
    problems.append(f"소품이 문 앞 통행로를 막음: {_p['kind']} {_p['x']},{_p['z']} / {_h.get('sign', '?')}")

# 7.4 담장·구조물이 건물·길·문을 막지 않는지
for sb in struct:
    if sb[4] in ("문", "상자"):
        continue
    for hb, h in zip(hall_boxes, halls):
        if overlap(sb[:4], hb, 0.0):
            problems.append(f"{sb[4]}가 건물과 겹침: {sb[0]:.1f},{sb[2]:.1f} / {h.get('sign', '?')}")
    if sb[4] != "노점":
        for r in roads:
            if r.get("y", 0) > 0.1 or is_apron(r):
                continue
            rr = (r["x"] - r["w"] / 2, r["x"] + r["w"] / 2, r["z"] - r["d"] / 2, r["z"] + r["d"] / 2)
            if overlap(sb[:4], rr, 0.25):
                problems.append(f"{sb[4]}가 길을 막음: {sb[0]:.1f},{sb[2]:.1f} {sb[1]-sb[0]:.1f}x{sb[3]-sb[2]:.1f} / 길 {r['x']},{r['z']}")
    # 문 앞 통행로 (로컬 +z 4.5m, 폭 3m) 확인
    for h in halls:
        rot = h.get("rotationY", 0.0)
        sgn = -1 if abs(rot - math.pi) < 0.01 else 1
        fz = h["z"] + sgn * h["d"] / 2
        strip = (h["x"] - 1.5, h["x"] + 1.5, min(fz, fz + sgn * 4.5), max(fz, fz + sgn * 4.5))
        if overlap(sb[:4], strip, 0.0):
            problems.append(f"{sb[4]}가 문 앞을 막음: {h.get('sign', '?')} / {sb[4]} {sb[0]:.1f},{sb[2]:.1f}")

# 7.5 사회관계·bounds
for el in elements:
    if el["kind"] == "hall":
        if not (B["minX"] <= el["x"] - el["w"] / 2 and el["x"] + el["w"] / 2 <= B["maxX"] and
                B["minZ"] <= el["z"] - el["d"] / 2 and el["z"] + el["d"] / 2 <= B["maxZ"]):
            problems.append(f"건물 bounds 밖: {el.get('sign', '?')} {el['x']},{el['z']}")
ids = [n["id"] for n in npcs]
if len(ids) != len(set(ids)):
    dup = sorted({i for i in ids if ids.count(i) > 1})
    problems.append(f"NPC id 중복: {dup}")
existing_ids = ["shaolin_innkeeper", "shaolin_waiter", "shaolin_pharmacist", "shaolin_bookseller",
                "shaolin_clothier", "shaolin_grocer", "shaolin_smith", "shaolin_restaurant",
                "shaolin_tea", "shaolin_station", "shaolin_beggar", "shaolin_resident1",
                "shaolin_resident2", "shaolin_resident3", "shaolin_resident4", "shaolin_resident5",
                "shaolin_traveler1", "shaolin_porter1", "shaolin_host", "shaolin_cook",
                "shaolin_sect_pharmacist", "shaolin_sect_smith", "shaolin_chief_disciple",
                "shaolin_librarian", "shaolin_discipline", "shaolin_elder", "shaolin_guard1",
                "shaolin_guard2", "shaolin_inner_guard", "shaolin_npc1", "shaolin_disciple2",
                "shaolin_patrol1"]
for eid in existing_ids:
    if eid not in ids:
        problems.append(f"기존 NPC 누락: {eid}")

# 7.6 NPC 콜라이더 안 · 열린 건물별 NPC
def npc_in_box(n, box, margin):
    return (box[0] + margin <= n["x"] <= box[1] - margin and box[2] + margin <= n["z"] <= box[3] - margin)

for n in npcs:
    if not (B["minX"] < n["x"] < B["maxX"] and B["minZ"] < n["z"] < B["maxZ"]):
        problems.append(f"NPC bounds 밖: {n['id']}")
    bottom = n["y"] if n["y"] else 0
    inside_own = None
    for h, hb in zip(halls, hall_boxes):
        if abs((h.get("baseY") or 0) - bottom) < 1.0 and npc_in_box(n, hb, 0.3) and h.get("sign"):
            inside_own = h
            break
    if inside_own:
        # 실내 NPC: 문 앞 중앙 통로 안에 있는지 (로컬 x<=0.95, 문 쪽)
        rot = inside_own.get("rotationY", 0.0)
        dx, dz = n["x"] - inside_own["x"], n["z"] - inside_own["z"]
        c, s = round(math.cos(rot)), round(math.sin(rot))
        # world = center + (lx*cos + lz*sin, -lx*sin + lz*cos) → 역변환
        lx = dx * c - dz * s
        lz = dx * s + dz * c
        if abs(lx) > 0.95 or lz < -inside_own["d"] / 2 + 1.5 or lz > inside_own["d"] / 2 - 0.8:
            problems.append(f"실내 NPC 위치주의: {n['id']} local=({lx:.2f},{lz:.2f}) in {inside_own.get('sign')}")
        # 벽 여유: 스폰 1.25m · (여유 - wanderRadius) 1.0m — 재실행해도 테스트가 통과하도록
        ww, dd = inside_own["w"], inside_own["d"]
        clr = min(ww / 2 - WALL_T - abs(lx), dd / 2 - WALL_T - abs(lz))
        wr = n.get("wanderRadius", 2.0)
        if clr < INNER_SPAWN - 1e-6:
            problems.append(f"실내 NPC 벽 여유 부족: {n['id']} {clr:.2f}m in {inside_own.get('sign')}")
        if clr - wr < INNER_KEEP - 1e-6:
            problems.append(f"실내 NPC 배회가 벽에 닿음: {n['id']} 여유 {clr:.2f} - wr {wr:.2f} in {inside_own.get('sign')}")
    else:
        for hb, h in zip(hall_boxes, halls):
            if (abs(h.get("baseY") or 0) < 1.0) and npc_in_box(n, hb, 0.2):
                problems.append(f"NPC가 건물 벽 안: {n['id']} / {h.get('sign', '?')}")
        for sb in struct:
            if sb[4] != "문" and (sb[0] - 0.3 <= n["x"] <= sb[1] + 0.3 and sb[2] - 0.3 <= n["z"] <= sb[3] + 0.3):
                problems.append(f"NPC가 구조물과 겹침: {n['id']} / {sb[4]}")
        for pb in prop_boxes:
            if pb[4] in ("lantern", "herb"):
                continue
            if pb[0] - 0.3 <= n["x"] <= pb[1] + 0.3 and pb[2] - 0.3 <= n["z"] <= pb[3] + 0.3:
                problems.append(f"NPC가 소품과 겹침: {n['id']} / {pb[4]} {pb[0]:.1f},{pb[2]:.1f}")

# 열린 건물마다 NPC 1명 이상
for h, hb in zip(halls, hall_boxes):
    if not h.get("sign"):
        continue
    cnt = 0
    for n in npcs:
        if abs((h.get("baseY") or 0) - (n["y"] or 0)) < 1.0 and npc_in_box(n, hb, 0.3):
            cnt += 1
    if cnt == 0:
        problems.append(f"빈 열린 건물: {h['sign']} ({h['x']},{h['z']})")
    if cnt > 3:
        problems.append(f"NPC 과밀(>3): {h['sign']} {cnt}명")

# 길 위 NPC·route 점이 콜라이더 안인지
for n in npcs:
    pts = [[n["x"], n["z"]]] + (n.get("route") or [])
    for px, pz in pts:
        for h, hb in zip(halls, hall_boxes):
            if abs((h.get("baseY") or 0) - (n.get("y") or 0)) < 1.0 and npc_in_box({"x": px, "z": pz}, hb, 0.25):
                # 실내 NPC는 자기 건물 안이 정상 — 다른 건물만 문제
                if not (n.get("route") is None and abs(px - n["x"]) < 0.001 and abs(pz - n["z"]) < 0.001):
                    problems.append(f"NPC 동선이 건물 안: {n['id']} ({px},{pz}) / {h.get('sign', '?')}")
        for sb in struct:
            if sb[4] != "문" and (sb[0] - 0.2 <= px <= sb[1] + 0.2 and sb[2] - 0.2 <= pz <= sb[3] + 0.2):
                problems.append(f"NPC 동선이 구조물과 겹침: {n['id']} ({px},{pz}) / {sb[4]}")

# route 선분이 건물 발자국을 지나지 않는지 — 먼 NPC는 A* 없이 직선으로 걷는다 (tools/fix-npc-wall-clearance.py 와 같은 규칙)
for n in npcs:
    rt = n.get("route") or []
    if len(rt) < 2:
        continue
    for i in range(len(rt)):
        a, b = rt[i], rt[(i + 1) % len(rt)]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        st = max(1, int(math.ceil(L / 0.2)))
        hit = None
        for k in range(st + 1):
            t = k / st
            px, pz = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            for h, hb in zip(halls, hall_boxes):
                if abs((h.get("baseY") or 0) - (n.get("y") or 0)) < 1.0 and npc_in_box({"x": px, "z": pz}, hb, 0.0):
                    hit = h
                    break
            if hit:
                break
        if hit:
            problems.append(f"NPC 동선 선분이 건물을 지남: {n['id']} ({a[0]},{a[1]})→({b[0]},{b[1]}) / {hit.get('sign','?')}")

# 7.7 출발점·역참·출구 여유
for name, (px, pz) in [("spawn", (0, 33.6)), ("travel", (0, 212.8)), ("exit", (0, 235.2))]:
    if px < B["minX"] + 2 or px > B["maxX"] - 2 or pz < B["minZ"] + 2 or pz > B["maxZ"] or (name != "exit" and pz > B["maxZ"] - 2):
        problems.append(f"{name} bounds 밖")
    for hb, h in zip(hall_boxes, halls):
        if hb[0] - 2 <= px <= hb[1] + 2 and hb[2] - 2 <= pz <= hb[3] + 2:
            problems.append(f"{name}가 건물에 가까움: {h.get('sign', '?')}")
    for sb in struct:
        if sb[0] - 2 <= px <= sb[1] + 2 and sb[2] - 2 <= pz <= sb[3] + 2:
            problems.append(f"{name}가 구조물에 가까움: {sb[4]}")

# 7.8 요약 출력
named = [h for h in halls if h.get("sign")]
closed = [h for h in halls if not h.get("sign")]
print(f"halls={len(halls)} open_named={len(named)} closed={len(closed)} "
      f"props={len(props)} npcs={len(npcs)} roads={len(roads)} elements={len(elements)}")
print(f"avg open hall w x d = {sum(h['w'] for h in named)/len(named):.1f} x "
      f"{sum(h['d'] for h in named)/len(named):.1f}  "
      f"대웅보전={hall_by_key['k_main']['w']}x{hall_by_key['k_main']['d']}")
if problems:
    print(f"\n!! 문제 {len(problems)}건:")
    for p in problems[:120]:
        print(" -", p)
    if len(problems) > 120:
        print(f" ... 외 {len(problems)-120}건")
    if "--force" not in sys.argv:
        sys.exit(1)

if "--dry" in sys.argv:
    print("dry run: 파일을 쓰지 않음")
    sys.exit(0)

with open(PATH, encoding="utf-8") as f:
    data = json.load(f)
idx = next(i for i, l in enumerate(data["layouts"]) if l["id"] == "shaolin")
data["layouts"][idx] = shaolin
with open(PATH, "w", encoding="utf-8") as f:
    f.write(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
print("wrote", PATH)

# 2026-12-29 연무대 파일럿(소림 연무대·주변 승려·동선 패치): 생성 뒤 멱등 패치를 다시 얹는다
try:
    import apply_arena_pilot
    apply_arena_pilot.apply(PATH)
except Exception as _e:  # 패치 실패가 생성을 막지 않게
    print("arena pilot 패치 실패:", _e)

# 2026-12-29 거점 생활키트 1차(약초원·다관·저잣거리): 생성 뒤 멱등 패치를 다시 얹는다
try:
    import apply_courtyard_kits_batch1
    apply_courtyard_kits_batch1.apply(PATH)
except Exception as _e:
    print("courtyard batch1 패치 실패:", _e)

# 2026-12-29 거점 생활키트 2차(매화장·궁도 사대 + 석비림·기원 사당): 1차 패치 뒤에 멱등 패치를 다시 얹는다
try:
    import apply_courtyard_kits_batch2
    apply_courtyard_kits_batch2.apply(PATH)
except Exception as _e:
    print("courtyard batch2 패치 실패:", _e)
