#!/usr/bin/env python3
# 정파 7곳(화산·무당·아미·곤륜·공동·청성·점창) 최종 미터 좌표 전면 재설계 (2026-12-29 Phase 3-2).
# tools/gen-shaolin.py 의 검증(겹침·문 막힘·길 막힘·NPC 안전·열린 건물별 NPC 커버리지·bounds)을 그대로
# 재사용하고, 문파별로 건축 원형·건물·소품·NPC를 따로 설계한다.
#
#   - 기존 문파 구조물(terrace/ramp/gate/arena/canal/wall/peak/signpost)과 bounds/ground/palette/
#     zones/spawnPoints/travelPoint/exits 는 그대로 보존한다.
#   - 전각 footprint 를 절반으로 줄이고(표준 11~16×8~11, 본전 22~26×13~15) 부속 건물을 대폭 늘린다.
#   - 소품 180~320개, NPC 58~78명, 열린 건물마다 1~3명(빈 열린 건물 0).
#   - 기존 NPC id·이름·역할·직업과 지정 스승(teacherNpcId) NPC 는 전부 유지한다.
#
# 사용: python3 tools/gen-orthodox-sects.py [--only huashan,wudang] [--dry] [--force]
#       이후 node tools/embed-hub-layouts.mjs 로 내장 사본 동기화.
import json
import math
import random
import sys

PATH = "data/hub-layouts.json"

# ---------- 색 ----------
ROAD_A = 0xcbb98a
ROAD_B = 0xd4c39a
MARTIAL_C = 0xd8d2c4
COMMON_C = 0x9a7a4a
BEGGAR_C = 0x6a6a6a

STRUCT_KINDS = ("terrace", "ramp", "gate", "arena", "canal", "wall", "peak", "signpost")

# 소품 반경(충돌/배치 근사) — gen-shaolin.py 와 동일
PR = {"tree": 0.4, "pine": 0.35, "bamboo": 0.35, "rock": 0.6, "lantern": 0.0, "crate": 0.475,
      "jar": 0.4, "cart": 0.9, "well": 0.8, "herb": 0.0, "boat": 1.0, "banner": 0.175,
      "pagoda": 0.75, "dummy": 0.35, "incense": 0.55}


def overlap(a, b, m=0.0):
    return a[0] < b[1] - m and a[1] > b[0] + m and a[2] < b[3] - m and a[3] > b[2] + m


def rot_swap(rot):
    return abs(abs(math.sin(rot)) - 1) < 0.1


def box_of(x, z, w, d, rot=0.0):
    if rot_swap(rot):
        w, d = d, w
    return (x - w / 2, x + w / 2, z - d / 2, z + d / 2)


class Sect:
    def __init__(self, old):
        self.id = old["id"]
        self.bounds = old["bounds"]
        self.ground = old["ground"]
        self.palette = old["palette"]
        self.zones = old["zones"]
        self.spawn = old["spawnPoints"]
        self.travel = old["travelPoint"]
        self.exits = old["exits"]
        self.wall = old["palette"].get("wall", 0xe8dcc0)
        self.roof = old["palette"].get("roof", 0x4a4a55)
        self.leaf = old["palette"].get("leaf", 0x5c7f42)
        self.rock = old["palette"].get("rock", 0x8a8274)
        self.elements = []
        self.roads = []
        self.props = []
        self.npcs = []
        self.hall_by_key = {}
        self.problems = []
        self.rng = random.Random(sum(ord(c) for c in self.id) * 7919)
        # 기존 구조물 보존
        for e in old["elements"]:
            if e["kind"] in STRUCT_KINDS:
                self.elements.append(json.loads(json.dumps(e)))
        self.req_ids = [n["id"] for n in old["npcs"]]

    # ---------- 기본 요소 ----------
    def hall(self, key, sign, fac, w, d, h, x, z, base, zone, rot=0.0, wall=None, roof=None):
        el = {"kind": "hall", "x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2),
              "h": round(h, 2), "baseY": base, "wallColor": wall or self.wall,
              "roofColor": roof or self.roof, "zone": zone}
        if sign:
            el["sign"] = sign
            el["facility"] = fac
        if rot:
            el["rotationY"] = rot
        self.elements.append(el)
        if key:
            self.hall_by_key[key] = el
        return el

    def closed(self, w, d, h, x, z, base, zone, rot=0.0):
        return self.hall(None, None, None, w, d, h, x, z, base, zone, rot)

    def wall_el(self, x, z, w, d, h=4.6, color=None, zone="outer", rot=0.0, base=0):
        el = {"kind": "wall", "x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2),
              "h": round(h, 2), "color": color or self.rock, "zone": zone}
        if base:
            el["baseY"] = base
        if rot:
            el["rotationY"] = rot
        self.elements.append(el)
        return el

    def fence(self, x, z, w, d, h=1.15, zone="outer", base=0, color=0x9a8a72):
        el = {"kind": "fence", "x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2),
              "h": h, "color": color, "zone": zone}
        if base:
            el["baseY"] = base
        self.elements.append(el)
        return el

    def arena(self, x, z, w, d, base=0, zone="outer", ring=False):
        el = {"kind": "arena", "x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2), "zone": zone}
        if base:
            el["baseY"] = base
        if ring:
            el["ring"] = True
        self.elements.append(el)
        return el

    def road(self, x, z, w, d, color=ROAD_B, y=None):
        r = {"x": round(x, 2), "z": round(z, 2), "w": round(w, 2), "d": round(d, 2), "color": color}
        if y:
            r["y"] = y
        self.roads.append(r)
        return r

    def table(self, x, z, base=0):
        el = {"kind": "table", "x": round(x, 2), "z": round(z, 2)}
        if base:
            el["baseY"] = base
        self.elements.append(el)

    def chest(self, x, z, base=0):
        el = {"kind": "chest", "x": round(x, 2), "z": round(z, 2)}
        if base:
            el["baseY"] = base
        self.elements.append(el)

    def stall(self, x, z, sign, zone="village", base=0, color=None, rot=0.0):
        el = {"kind": "stall", "x": round(x, 2), "z": round(z, 2), "w": 3.4, "d": 1.9, "h": 0.9,
              "sign": sign, "zone": zone}
        if base:
            el["baseY"] = base
        if color is not None:
            el["color"] = color
        if rot:
            el["rotationY"] = rot
        self.elements.append(el)

    def gate(self, x, z, sign, base=0, rot=0.0):
        el = {"kind": "gate", "x": round(x, 2), "z": round(z, 2)}
        if base:
            el["baseY"] = base
        if sign:
            el["sign"] = sign
        if rot:
            el["rotationY"] = rot
        self.elements.append(el)
        return el

    def prop(self, kind, x, z, base=0, **kw):
        p = {"kind": kind, "x": round(x, 2), "z": round(z, 2), "baseY": base}
        p.update(kw)
        self.props.append(p)
        return p

    # ---------- 건물 줄 배치 ----------
    def row(self, specs, base, zone, facing, line, start, gap=3.0, along="x"):
        """facing: 0(남향, 문 +z) / π(북향) / π/2(동향, 문 +x) / -π/2(서향).
        line: facing 0/π 이면 'front' z 좌표, π/2·-π/2 이면 'front' x 좌표.
        specs: [(key, sign, fac, w, d, h), ...]. along: 배치 축(x 또는 z)."""
        cur = start
        out = []
        for (key, sign, fac, w, d, h) in specs:
            if facing in (0.0, math.pi):
                cx = cur + w / 2 if along == "x" else cur
                cz = line - d / 2 if facing == 0.0 else line + d / 2
                if facing == 0.0:
                    cz = line - d / 2
                else:
                    cz = line + d / 2
                el = self.hall(key, sign, fac, w, d, h, cx, cz, base, zone, rot=facing)
                cur += w + gap
            else:
                cz = cur + w / 2
                cx = line - d / 2 if facing == math.pi / 2 else line + d / 2
                el = self.hall(key, sign, fac, w, d, h, cx, cz, base, zone, rot=facing)
                cur += w + gap
            out.append(el)
        return out

    # ---------- NPC ----------
    def _l2w(self, h, lx, lz):
        rot = h.get("rotationY", 0.0)
        c, s = round(math.cos(rot)), round(math.sin(rot))
        return h["x"] + lx * c + lz * s, h["z"] - lx * s + lz * c

    def npc(self, nid, name, x, y, z, role, job, zone, line, wander=None, route=None, speed=None,
            color=None, faction=None):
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
        if faction is not None:
            n["faction"] = faction
        self.npcs.append(n)
        return n

    def in_hall(self, key, nid, name, role, job, zone, line, slot="front", lx=None, lz=None,
                wander=1.0, **kw):
        h = self.hall_by_key[key]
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
        wx, wz = self._l2w(h, px, pz)
        return self.npc(nid, name, wx, h["baseY"], wz, role, job, zone, line, wander=wander, **kw)

    # ---------- 소품 자동 산포 ----------
    def _struct_boxes(self):
        out = []
        for el in self.elements:
            if el["kind"] == "fence":
                out.append((*box_of(el["x"], el["z"], el["w"], el["d"], el.get("rotationY", 0)), "담장"))
            elif el["kind"] == "wall":
                out.append((*box_of(el["x"], el["z"], el["w"], el["d"], el.get("rotationY", 0)), "성벽"))
            elif el["kind"] == "stall":
                out.append((*box_of(el["x"], el["z"], el["w"], el["d"], el.get("rotationY", 0)), "노점"))
            elif el["kind"] == "table":
                out.append((el["x"] - 0.75, el["x"] + 0.75, el["z"] - 0.5, el["z"] + 0.5, "탁자"))
            elif el["kind"] == "chest":
                out.append((el["x"] - 0.55, el["x"] + 0.55, el["z"] - 0.375, el["z"] + 0.375, "상자"))
            elif el["kind"] == "gate":
                gx = (el["x"] - 4.2, el["x"] + 4.2, el["z"] - 0.8, el["z"] + 0.8)
                if rot_swap(el.get("rotationY", 0)):
                    gx = (el["x"] - 0.8, el["x"] + 0.8, el["z"] - 4.2, el["z"] + 4.2)
                out.append((*gx, "문"))
        return out

    def _prop_boxes(self):
        out = []
        for p in self.props:
            r = PR.get(p["kind"], 0.3) * p.get("scale", 1.0)
            if p["kind"] == "cart":
                out.append((p["x"] - 0.9, p["x"] + 0.9, p["z"] - 0.6, p["z"] + 0.6, "cart"))
            elif r > 0:
                out.append((p["x"] - r, p["x"] + r, p["z"] - r, p["z"] + r, p["kind"]))
        return out

    def _occupied(self, x, z, r, base, allow_arena=False, ignore_npcs=False):
        """산포 후보 지점이 비었는지."""
        pt = (x - r, x + r, z - r, z + r)
        B = self.bounds
        if x - r < B["minX"] + 1.5 or x + r > B["maxX"] - 1.5 or z - r < B["minZ"] + 1.5 or z + r > B["maxZ"] - 1.5:
            return True
        # 건물
        for el in self.elements:
            if el["kind"] != "hall":
                continue
            if abs((el.get("baseY") or 0) - base) > 1.2:
                continue
            if overlap(pt, box_of(el["x"], el["z"], el["w"], el["d"], el.get("rotationY", 0)), -1.2):
                return True
            # 문 앞 통행로
            rot = el.get("rotationY", 0.0)
            sgnx, sgnz = round(math.sin(rot)), round(math.cos(rot))
            fx, fz = el["x"] + sgnx * (el["d"] / 2 + 2.5), el["z"] + sgnz * (el["d"] / 2 + 2.5)
            strip = box_of(fx, fz, 3.4 if abs(sgnz) > 0.5 else 5.0, 5.0 if abs(sgnz) > 0.5 else 3.4)
            if overlap(pt, strip, 0.0):
                return True
        # 구조물
        for sb in self._struct_boxes():
            if sb[4] == "문":
                if overlap(pt, sb[:4], -0.8):
                    return True
                continue
            if sb[4] == "노점":
                continue
            if overlap(pt, sb[:4], -0.4):
                return True
        # 길
        for rd in self.roads:
            if abs((rd.get("y") or 0) - base) > 1.0:
                continue
            if overlap(pt, (rd["x"] - rd["w"] / 2, rd["x"] + rd["w"] / 2, rd["z"] - rd["d"] / 2, rd["z"] + rd["d"] / 2), -0.2):
                return True
        # 운하
        for el in self.elements:
            if el["kind"] == "canal":
                if overlap(pt, (el["x"] - el["w"] / 2 - 1, el["x"] + el["w"] / 2 + 1,
                                el["z"] - el["d"] / 2 - 1, el["z"] + el["d"] / 2 + 1), 0):
                    return True
        # 연무장
        if not allow_arena:
            for el in self.elements:
                if el["kind"] == "arena" and abs((el.get("baseY") or 0) - base) < 1.2:
                    if overlap(pt, (el["x"] - el["w"] / 2 - 0.5, el["x"] + el["w"] / 2 + 0.5,
                                    el["z"] - el["d"] / 2 - 0.5, el["z"] + el["d"] / 2 + 0.5), 0):
                        return True
        # 봉우리
        for el in self.elements:
            if el["kind"] == "peak":
                rr = (el.get("scale", 8)) * 1.35
                if math.hypot(x - el["x"], z - el["z"]) < rr + r:
                    return True
        # 역참/출구/출발점
        for px, pz, rad in [(self.travel["x"], self.travel["z"], 4.0), (self.spawn["start"]["x"], self.spawn["start"]["z"], 3.0)]:
            if math.hypot(x - px, z - pz) < rad + r:
                return True
        for ex in self.exits:
            if math.hypot(x - ex["x"], z - ex["z"]) < 4.0 + r:
                return True
        for el in self.elements:
            if el["kind"] == "signpost" and math.hypot(x - el["x"], z - el["z"]) < 3.0 + r:
                return True
        # 다른 소품
        for pb in self._prop_boxes():
            if overlap(pt, pb[:4], -0.05):
                return True
        for pp in self.props:  # 등롱·약초처럼 반경 0 인 소품도 근처를 비워 둔다
            if PR.get(pp["kind"], 0.3) <= 0.01 and abs((pp.get("baseY") or 0) - base) < 1.2:
                if math.hypot(x - pp["x"], z - pp["z"]) < 0.9 + r:
                    return True
        # NPC
        if not ignore_npcs:
            for n in self.npcs:
                if abs((n.get("y") or 0) - base) < 1.2 and math.hypot(x - n["x"], z - n["z"]) < 1.1 + r:
                    return True
        return False

    def scatter(self, base, rect, kinds, count, tries=4000, allow_arena=False):
        """rect=(minX,maxX,minZ,maxZ), kinds=[(kind, weight, kw dict)] 중에서 count 개 산포."""
        tot = sum(w for _, w, _ in kinds)
        placed = 0
        for _ in range(tries):
            if placed >= count:
                break
            x = self.rng.uniform(rect[0], rect[1])
            z = self.rng.uniform(rect[2], rect[3])
            r = self.rng.uniform(0, tot)
            acc = 0
            for kind, w, kw in kinds:
                acc += w
                if r <= acc:
                    break
            radius = PR.get(kind, 0.4) * kw.get("scale", 1.0)
            if radius < 0.3:
                radius = 0.3
            if self._occupied(x, z, radius, base, allow_arena=allow_arena):
                continue
            self.prop(kind, x, z, base, **kw)
            placed += 1
        return placed

    # ---------- 마무리: 문 앞 포장 + 검증 ----------
    def add_aprons(self):
        for el in self.elements:
            if el["kind"] != "hall" or not el.get("sign"):
                continue
            rot = el.get("rotationY", 0.0)
            sx, sz = round(math.sin(rot)), round(math.cos(rot))
            wx = el["x"] + sx * (el["d"] / 2 + 2.25)
            wz = el["z"] + sz * (el["d"] / 2 + 2.25)
            if abs(sz) > 0.5:
                self.road(wx, wz, min(el["w"] * 0.62, 8), 4.5, ROAD_B, el["baseY"] or None)
            else:
                self.road(wx, wz, 4.5, min(el["w"] * 0.62, 8), ROAD_B, el["baseY"] or None)

    def build_dict(self):
        return {
            "id": self.id,
            "bounds": self.bounds,
            "ground": self.ground,
            "palette": self.palette,
            "zones": self.zones,
            "roads": self.roads,
            "elements": self.elements,
            "props": self.props,
            "npcs": self.npcs,
            "travelPoint": self.travel,
            "exits": self.exits,
            "spawnPoints": self.spawn,
        }

    def validate(self):
        self.problems = []
        P = self.problems
        B = self.bounds
        halls = [el for el in self.elements if el["kind"] == "hall"]
        hall_boxes = [box_of(h["x"], h["z"], h["w"], h["d"], h.get("rotationY", 0)) for h in halls]
        for i in range(len(halls)):
            for j in range(i + 1, len(halls)):
                a, b = halls[i], halls[j]
                if abs((a.get("baseY") or 0) - (b.get("baseY") or 0)) > 1.2:
                    continue
                if overlap(hall_boxes[i], hall_boxes[j]):
                    P.append(f"건물 겹침: {a.get('sign','?')}{a['x']},{a['z']} / {b.get('sign','?')}{b['x']},{b['z']}")
        struct = self._struct_boxes()
        prop_boxes = self._prop_boxes()
        # 소품끼리
        for i in range(len(prop_boxes)):
            for j in range(i + 1, len(prop_boxes)):
                a, b = prop_boxes[i], prop_boxes[j]
                if overlap(a[:4], b[:4], 0.05):
                    P.append(f"소품 겹침: {a[4]} {a[0]:.1f},{a[2]:.1f} / {b[4]} {b[0]:.1f},{b[2]:.1f}")
        def in_any_arena(x, z):
            for e in self.elements:
                if e["kind"] == "arena" and abs(x - e["x"]) < e["w"] / 2 and abs(z - e["z"]) < e["d"] / 2:
                    return True
            return False
        # 소품 vs 건물/구조물/길/bounds
        for p in self.props:
            r = PR.get(p["kind"], 0.3) * p.get("scale", 1.0)
            if p["kind"] == "cart":
                pb = (p["x"] - 0.9, p["x"] + 0.9, p["z"] - 0.6, p["z"] + 0.6)
            elif r > 0:
                pb = (p["x"] - r, p["x"] + r, p["z"] - r, p["z"] + r)
            else:
                pb = None
            if r > 0 and (p["x"] - r < B["minX"] + 1 or p["x"] + r > B["maxX"] - 1 or
                          p["z"] - r < B["minZ"] + 1 or p["z"] + r > B["maxZ"] - 1):
                P.append(f"소품 bounds 밖: {p['kind']} {p['x']},{p['z']}")
            if pb is None:
                continue
            for hb, h in zip(hall_boxes, halls):
                if p["kind"] == "chest":
                    continue
                if abs((h.get("baseY") or 0) - (p.get("baseY") or 0)) > 1.2:
                    continue
                if overlap(pb, hb, 0.05):
                    P.append(f"소품이 건물 안: {p['kind']} {p['x']},{p['z']} / {h.get('sign','?')}")
            for sb in struct:
                if p["kind"] == "chest":
                    continue
                if sb[4] == "문":
                    continue
                if overlap(pb, sb[:4], 0.05):
                    P.append(f"소품이 담장·구조물과 겹침: {p['kind']} {p['x']},{p['z']} / {sb[4]} {sb[0]:.1f},{sb[2]:.1f}")
            if p["kind"] not in ("herb", "dummy", "incense") and not in_any_arena(p["x"], p["z"]):
                for rd in self.roads:
                    if abs((rd.get("y") or 0) - (p.get("baseY") or 0)) > 1.0:
                        continue
                    if rd["w"] <= 10 and rd["d"] <= 5:
                        continue
                    rr = (rd["x"] - rd["w"] / 2, rd["x"] + rd["w"] / 2, rd["z"] - rd["d"] / 2, rd["z"] + rd["d"] / 2)
                    if overlap(pb, rr, 0.05):
                        P.append(f"소품이 길 위: {p['kind']} {p['x']},{p['z']}")
            for el in self.elements:
                if el["kind"] == "canal":
                    if overlap(pb, (el["x"] - el["w"] / 2, el["x"] + el["w"] / 2, el["z"] - el["d"] / 2, el["z"] + el["d"] / 2), 0.0) and p["kind"] != "boat":
                        P.append(f"소품이 운하 위: {p['kind']} {p['x']},{p['z']}")
        # 구조물 vs 건물/길/문 앞
        for sb in struct:
            if sb[4] in ("문", "상자", "노점", "탁자"):
                continue
            for hb, h in zip(hall_boxes, halls):
                if overlap(sb[:4], hb, 0.0):
                    P.append(f"{sb[4]}가 건물과 겹침: {sb[0]:.1f},{sb[2]:.1f} / {h.get('sign','?')}")
            for rd in self.roads:
                if rd["w"] <= 10 and rd["d"] <= 5:
                    continue
                rr = (rd["x"] - rd["w"] / 2, rd["x"] + rd["w"] / 2, rd["z"] - rd["d"] / 2, rd["z"] + rd["d"] / 2)
                if abs((rd.get("y") or 0) - (sb[4] == "문" and 0 or 0)) > 99:
                    continue
                if overlap(sb[:4], rr, 0.25):
                    P.append(f"{sb[4]}가 길을 막음: {sb[0]:.1f},{sb[2]:.1f} {sb[1]-sb[0]:.1f}x{sb[3]-sb[2]:.1f} / 길 {rd['x']},{rd['z']}")
            for h in halls:
                rot = h.get("rotationY", 0.0)
                sx, sz = round(math.sin(rot)), round(math.cos(rot))
                fz = h["z"] + sz * h["d"] / 2
                fx = h["x"] + sx * h["d"] / 2
                if abs(sz) > 0.5:
                    strip = (h["x"] - 1.5, h["x"] + 1.5, min(fz, fz + sz * 4.5), max(fz, fz + sz * 4.5))
                else:
                    strip = (min(fx, fx + sx * 4.5), max(fx, fx + sx * 4.5), h["z"] - 1.5, h["z"] + 1.5)
                if abs((h.get("baseY") or 0) - (0 if sb[4] == "문" else (h.get("baseY") or 0))) > 1.2 and sb[4] == "문":
                    pass
                if overlap(sb[:4], strip, 0.0):
                    P.append(f"{sb[4]}가 문 앞을 막음: {h.get('sign','?')} / {sb[4]} {sb[0]:.1f},{sb[2]:.1f}")
        # bounds
        for el in halls:
            hb = box_of(el["x"], el["z"], el["w"], el["d"], el.get("rotationY", 0))
            if not (B["minX"] <= hb[0] and hb[1] <= B["maxX"] and B["minZ"] <= hb[2] and hb[3] <= B["maxZ"]):
                P.append(f"건물 bounds 밖: {el.get('sign','?')} {el['x']},{el['z']}")
        for el in self.elements:
            if el["kind"] in ("terrace", "wall", "fence", "arena", "gate", "canal"):
                hb = box_of(el["x"], el["z"], el.get("w", 8), el.get("d", 8), el.get("rotationY", 0))
                if not (B["minX"] - 2 <= hb[0] and hb[1] <= B["maxX"] + 2 and B["minZ"] - 2 <= hb[2] and hb[3] <= B["maxZ"] + 2):
                    P.append(f"구조물 bounds 밖: {el['kind']} {el['x']},{el['z']}")
        ids = [n["id"] for n in self.npcs]
        if len(ids) != len(set(ids)):
            dup = sorted({i for i in ids if ids.count(i) > 1})
            P.append(f"NPC id 중복: {dup}")
        for eid in self.req_ids:
            if eid not in ids:
                P.append(f"기존 NPC 누락: {eid}")
        # NPC 안전
        def npc_in_box(n, box, margin):
            return (box[0] + margin <= n["x"] <= box[1] - margin and box[2] + margin <= n["z"] <= box[3] - margin)
        for n in self.npcs:
            if not (B["minX"] < n["x"] < B["maxX"] and B["minZ"] < n["z"] < B["maxZ"]):
                P.append(f"NPC bounds 밖: {n['id']}")
            bottom = n["y"] if n["y"] else 0
            inside_own = None
            for h, hb in zip(halls, hall_boxes):
                if abs((h.get("baseY") or 0) - bottom) < 1.0 and npc_in_box(n, hb, 0.3) and h.get("sign"):
                    inside_own = h
                    break
            if inside_own:
                rot = inside_own.get("rotationY", 0.0)
                dx, dz = n["x"] - inside_own["x"], n["z"] - inside_own["z"]
                c, s = round(math.cos(rot)), round(math.sin(rot))
                lx = dx * c - dz * s
                lz = dx * s + dz * c
                if abs(lx) > 0.95 or lz < -inside_own["d"] / 2 + 1.5 or lz > inside_own["d"] / 2 - 0.8:
                    P.append(f"실내 NPC 위치주의: {n['id']} local=({lx:.2f},{lz:.2f}) in {inside_own.get('sign')}")
            else:
                for hb, h in zip(hall_boxes, halls):
                    if abs((h.get("baseY") or 0) - bottom) < 1.0 and npc_in_box(n, hb, 0.2):
                        P.append(f"NPC가 건물 벽 안: {n['id']} / {h.get('sign','?')}")
                for sb in struct:
                    if sb[4] != "문" and (sb[0] - 0.3 <= n["x"] <= sb[1] + 0.3 and sb[2] - 0.3 <= n["z"] <= sb[3] + 0.3):
                        P.append(f"NPC가 구조물과 겹침: {n['id']} / {sb[4]}")
                for pb in prop_boxes:
                    if pb[4] in ("lantern", "herb"):
                        continue
                    if pb[0] - 0.3 <= n["x"] <= pb[1] + 0.3 and pb[2] - 0.3 <= n["z"] <= pb[3] + 0.3:
                        P.append(f"NPC가 소품과 겹침: {n['id']} / {pb[4]} {pb[0]:.1f},{pb[2]:.1f}")
        # 열린 건물 NPC 1~3
        empty = 0
        for h, hb in zip(halls, hall_boxes):
            if not h.get("sign"):
                continue
            cnt = 0
            for n in self.npcs:
                if abs((h.get("baseY") or 0) - (n["y"] or 0)) < 1.0 and npc_in_box(n, hb, 0.3):
                    cnt += 1
            if cnt == 0:
                empty += 1
                P.append(f"빈 열린 건물: {h['sign']} ({h['x']},{h['z']})")
            if cnt > 3:
                P.append(f"NPC 과밀(>3): {h['sign']} {cnt}명")
        # NPC 동선
        for n in self.npcs:
            pts = [[n["x"], n["z"]]] + (n.get("route") or [])
            for px, pz in pts:
                for h, hb in zip(halls, hall_boxes):
                    if abs((h.get("baseY") or 0) - (n.get("y") or 0)) < 1.0 and npc_in_box({"x": px, "z": pz}, hb, 0.25):
                        if not (n.get("route") is None and abs(px - n["x"]) < 0.001 and abs(pz - n["z"]) < 0.001):
                            P.append(f"NPC 동선이 건물 안: {n['id']} ({px},{pz}) / {h.get('sign','?')}")
                for sb in struct:
                    if sb[4] != "문" and (sb[0] - 0.2 <= px <= sb[1] + 0.2 and sb[2] - 0.2 <= pz <= sb[3] + 0.2):
                        P.append(f"NPC 동선이 구조물과 겹침: {n['id']} ({px},{pz}) / {sb[4]}")
        # 출발점·역참·출구
        for nm, px, pz in [("spawn", self.spawn["start"]["x"], self.spawn["start"]["z"]),
                           ("travel", self.travel["x"], self.travel["z"])]:
            for hb, h in zip(hall_boxes, halls):
                if hb[0] - 2 <= px <= hb[1] + 2 and hb[2] - 2 <= pz <= hb[3] + 2:
                    P.append(f"{nm}가 건물에 가까움: {h.get('sign','?')}")
            for sb in struct:
                if sb[0] - 2 <= px <= sb[1] + 2 and sb[2] - 2 <= pz <= sb[3] + 2:
                    P.append(f"{nm}가 구조물에 가까움: {sb[4]}")
            for pp in self.props:
                if math.hypot(pp["x"] - px, pp["z"] - pz) < 1.8:
                    P.append(f"{nm}가 소품에 가까움: {pp['kind']} {pp['x']},{pp['z']}")
        # 구역 중심 판정
        zones = self.zones
        for zi, z in enumerate(zones):
            cx, cz = (z["minX"] + z["maxX"]) / 2, (z["minZ"] + z["maxZ"]) / 2
            first = None
            for z2 in zones:
                if z2["minX"] <= cx <= z2["maxX"] and z2["minZ"] <= cz <= z2["maxZ"]:
                    first = z2
                    break
            if first is None or first["id"] != z["id"]:
                P.append(f"구역 중심 판정 어긋남: {z['id']} → {first['id'] if first else None}")
        return P

    def stats(self):
        halls = [e for e in self.elements if e["kind"] == "hall"]
        named = [h for h in halls if h.get("sign")]
        closed = [h for h in halls if not h.get("sign")]
        avg_w = sum(h["w"] for h in named) / max(1, len(named))
        avg_d = sum(h["d"] for h in named) / max(1, len(named))
        return {"halls": len(halls), "named": len(named), "closed": len(closed),
                "avg_w": round(avg_w, 1), "avg_d": round(avg_d, 1),
                "props": len(self.props), "npcs": len(self.npcs),
                "elements": len(self.elements), "roads": len(self.roads)}


# =====================================================================
# 1. 화산파 — 절벽 3단 검학(劍學) 아카데미 (3 terraces preserved)
# =====================================================================
def build_huashan(old):
    s = Sect(old)
    V, T1Y, T2Y, T3Y = 0, 6.41, 12.61, 18.83
    # ---------- 마을: 화음촌 ----------
    s.road(0, 173.6, 302.4, 19.6, ROAD_A)
    s.road(0, 145.5, 16.8, 45.6, ROAD_B)
    s.road(0, 214, 16.8, 64.8, ROAD_B)

    def vh(key, sign, fac, w, d, h, x, front, facing, base=V, zone="village"):
        cz = front - d / 2 if facing == 0 else front + d / 2
        return s.hall(key, sign, fac, w, d, h, x, cz, base, zone, rot=facing)

    # 북쪽 줄 (남향, 문 앞 z=163.0)
    vh("v_shrine", "화음사당", "shrine", 9, 7, 3.8, -140, 163.0, 0.0)
    vh("v_book", "화산서점", "book", 11, 8, 3.9, -112, 163.0, 0.0)
    vh("v_inn", "화음객잔", "inn", 16, 11, 4.7, -74, 163.0, 0.0)
    vh("v_pharm", "백매약방", "pharmacy", 11, 8, 3.9, -44, 163.0, 0.0)
    vh("v_cloth", "옥봉포목", "cloth", 11, 8, 3.9, 44, 163.0, 0.0)
    vh("v_station", "화음역참", "station", 12, 8.5, 4.2, 74, 163.0, 0.0)
    vh("v_bureau", "화음표국", "bureau", 13, 9, 4.3, 112, 163.0, 0.0)
    # 남쪽 줄 (북향, 문 앞 z=184.0)
    vh("v_tavern2", "청음주점", "restaurant", 13, 9, 4.2, -112, 184.0, math.pi)
    vh("v_rest", "취선주루", "restaurant", 15, 10, 4.4, -74, 184.0, math.pi)
    vh("v_shop", "화음잡화", "shop", 12, 9, 4.0, -42, 184.0, math.pi)
    vh("v_smith", "낙안대장간", "smithy", 11, 8.5, 4.1, 42, 184.0, math.pi)
    vh("v_tea", "조양다루", "tea", 11, 8, 3.9, 74, 184.0, math.pi)
    # 닫힌 민가 (뒷줄, 문 없는 집)
    for x in (-112, -30, 30, 112):
        s.closed(10, 7, 3.4, x, 201.5, V, "village", rot=math.pi)
    # 노점 · 탁자 · 상자
    for sx, sz, sign in [(-25, 166.6, "떡 노점"), (25, 166.6, "과일 노점"),
                         (-25, 180.4, "약초 노점"), (25, 180.4, "차 노점")]:
        s.stall(sx, sz, sign, zone="village", color=0xb05a3a)
    s.table(-52, 170.2)
    s.table(52, 177.0)
    s.chest(-80.0, 153.4)  # 화음객잔 안쪽 구석 도난 상자

    # ---------- T1: 옥녀봉 매화 협곡 (base 6.41) ----------
    s.hall("t1_guest", "화산객당", "house", 14, 10, 4.8, -62, 52, T1Y, "outer", rot=math.pi / 2)
    s.hall("t1_madam", "청매당", "house", 14, 10, 4.8, -62, 30, T1Y, "outer", rot=math.pi / 2)
    s.hall("t1_dining", "수련식당", "restaurant", 14, 10, 4.7, 62, 52, T1Y, "outer", rot=-math.pi / 2)
    s.hall("t1_train", "연무당", "office", 14, 10, 4.8, 62, 30, T1Y, "outer", rot=-math.pi / 2)
    s.hall("t1_jeong", "청매정", "shrine", 11, 8, 4.2, -26, 58, T1Y, "outer")
    s.hall("t1_dorm", "제자숙소", "house", 11, 8, 4.4, 26, 58, T1Y, "outer")
    s.hall("t1_copy", "필사각", "book", 11, 8, 4.2, -30, -3, T1Y, "outer")
    s.hall("t1_bigeom", "비검정", "shrine", 11, 8, 4.2, 30, -3, T1Y, "outer")
    s.arena(0, 26, 28, 16, base=T1Y, zone="outer")  # 비검 연무장
    s.road(0, 28, 14, 78.4, ROAD_B, T1Y)
    s.road(-35, 45, 62, 8, ROAD_B, T1Y)
    s.road(-35, 30, 62, 7, ROAD_B, T1Y)
    s.road(35, 45, 62, 8, ROAD_B, T1Y)
    s.road(35, 30, 62, 7, ROAD_B, T1Y)
    s.road(0, 8, 92, 8, ROAD_B, T1Y)
    s.road(-62, 41, 12, 30, ROAD_B, T1Y)
    s.road(62, 41, 12, 30, ROAD_B, T1Y)

    # ---------- T2: 매화당 협곡 연무장 (base 12.61) ----------
    s.hall("t2_maehwa", "매화당", "house", 14, 10, 4.8, -60, -56, T2Y, "outer", rot=math.pi / 2)
    s.hall("t2_bigeom", "비검당", "office", 14, 10, 4.9, -60, -74, T2Y, "outer", rot=math.pi / 2)
    s.hall("t2_won", "매화원", "house", 14, 10, 4.7, -60, -92, T2Y, "outer", rot=math.pi / 2)
    s.hall("t2_chong", "검총", "warehouse", 14, 10, 4.6, -60, -110, T2Y, "outer", rot=math.pi / 2)
    s.hall("t2_smith", "명검방", "smithy", 14, 10, 4.8, 60, -56, T2Y, "outer", rot=-math.pi / 2)
    s.hall("t2_pharm", "영약방", "pharmacy", 14, 10, 4.7, 60, -74, T2Y, "outer", rot=-math.pi / 2)
    s.hall("t2_geomje", "검제각", "book", 14, 10, 4.8, 60, -92, T2Y, "outer", rot=-math.pi / 2)
    s.hall("t2_dorm", "화산승방", "house", 14, 10, 4.7, 60, -110, T2Y, "outer", rot=-math.pi / 2)
    s.hall("t2_daseon", "다선정", "tea", 10, 7, 4.0, -20, -57, T2Y, "outer")
    s.road(0, -57, 14, 19.2, ROAD_B, T2Y)
    s.road(0, -59, 104, 5, ROAD_B, T2Y)
    s.road(0, -108, 104, 5, ROAD_B, T2Y)
    s.road(0, -114, 12, 12, ROAD_B, T2Y)

    # ---------- T3: 연화봉 정상 (core, base 18.83) ----------
    s.hall("k_main", "화산파 연화전", "office", 24, 14, 6.6, 0, -224, T3Y, "core")
    s.hall("k_sutra", "옥녀각", "book", 14, 10, 5.4, -62, -235.5, T3Y, "core")
    s.hall("k_dorm1", "청송원", "house", 13, 9, 5.4, -30, -235, T3Y, "core")
    s.hall("k_dorm2", "낙안당", "house", 13, 9, 5.4, 30, -235, T3Y, "core")
    s.hall("k_office", "사과애", "office", 14, 10, 5.4, 62, -235.5, T3Y, "core")
    s.hall("k_store", "자하각", "warehouse", 13, 10, 5.2, -72, -212, T3Y, "core", rot=math.pi / 2)
    s.hall("k_pharm", "연화약방", "pharmacy", 13, 10, 5.2, -72, -186, T3Y, "core", rot=math.pi / 2)
    s.hall("k_smith", "연화검각", "smithy", 13, 10, 5.2, 72, -212, T3Y, "core", rot=-math.pi / 2)
    s.hall("k_law", "연화집법당", "office", 13, 10, 5.2, 72, -186, T3Y, "core", rot=-math.pi / 2)
    s.hall("k_guest", "화산객사", "house", 12, 8, 5.0, -34, -169, T3Y, "core")
    s.hall("k_jeong", "연화정", "shrine", 12, 8, 5.0, 34, -169, T3Y, "core")
    s.road(0, -188, 14, 57, ROAD_B, T3Y)
    s.road(0, -177.5, 124, 5, ROAD_B, T3Y)
    s.road(0, -204, 124, 6, ROAD_B, T3Y)
    s.road(-60, -191, 8, 56, ROAD_B, T3Y)
    s.road(60, -191, 8, 56, ROAD_B, T3Y)
    s.road(-34, -161.5, 10, 5, ROAD_B, T3Y)
    s.road(34, -161.5, 10, 5, ROAD_B, T3Y)

    # ---------- NPC: 화산파 (기존 30명 유지 + 새 생활 NPC 42명 = 72명) ----------
    M, C, Bg = "martial", "commoner", "beggar"
    # 마을 (기존 18 + 새 12)
    s.in_hall("v_inn", "huashan_innkeeper", "화음객잔 주인", C, "innkeeper", "village", "어서 오시오. 화음촌에서 화산으로 가는 길이오.", slot="back", wander=1.12)
    s.in_hall("v_inn", "huashan_waiter", "점소이", C, "waiter", "village", "무엇을 드시겠습니까?", slot="front2", wander=1.4)
    s.in_hall("v_pharm", "huashan_pharmacist", "백매약방 주인", C, "pharmacist", "village", "약재가 늘 부족하오.", slot="back", wander=1.12)
    s.in_hall("v_book", "huashan_bookseller", "화산서점 주인", C, "merchant", "village", "무학 서적과 소설이 있소.", slot="back", wander=1.12)
    s.in_hall("v_cloth", "huashan_clothier", "옥봉포목 주인", C, "merchant", "village", "도포도 맞춰 가오.", slot="back", wander=1.12)
    s.in_hall("v_shop", "huashan_grocer", "화음잡화 주인", C, "merchant", "village", "건량이며 금창약이며 다 있소.", slot="back", wander=1.12)
    s.in_hall("v_smith", "huashan_smith", "대장장이", C, "smith", "village", "화산 병기도 내가 벼리오.", slot="back", wander=1.12)
    s.in_hall("v_rest", "huashan_restaurant", "취선주루 주인", C, "restaurant_host", "village", "하산한 제자들이 즐겨 찾소.", slot="back", wander=1.12)
    s.in_hall("v_tea", "huashan_tea", "조양다루 주인", C, "tea_host", "village", "따뜻한 차 한 잔 하시오.", slot="back", wander=1.12)
    s.in_hall("v_station", "huashan_station", "화음역참지기", C, "station_keeper", "village", "말은 역참 표지에서 빌리시오.", slot="back", wander=1.12)
    s.npc("huashan_beggar", "개방 거지", -14, V, 176.4, "beggar", "beggar", "village", "화산 소문은 개방이 다 압니다.", wander=7, color=Bg)
    for i, (x, z) in enumerate([(-67, 168), (67, 182.5), (-112, 168), (112, 182.5), (28, 168)]):
        s.npc(f"huashan_resident{i + 1}", "화음촌 주민", x, V, z, C, "resident", "village", "화산 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("huashan_traveler1", "강호 여행객", 11.2, V, 187.6, C, "traveler", "village", "화산 구경을 왔소.", wander=8.4)
    s.npc("huashan_porter1", "짐꾼", 5.6, V, 168, C, "porter", "village", "짐을 나르는 길이오.", wander=8.4)
    s.in_hall("v_inn", "huashan_inn_guest", "객잔 나그네", C, "traveler", "village", "한 잔 술로 산행의 피로를 풀고 있소.", slot="front3", wander=1.0)
    s.in_hall("v_tea", "huashan_tea_guest", "다루 차객", C, "traveler", "village", "조양다루 차 향이 좋소.", slot="front2", wander=1.0)
    s.in_hall("v_tavern2", "huashan_tavern2_host", "청음주점 주인", C, "restaurant_host", "village", "산채 안주가 넉넉하오.", slot="back", wander=1.12)
    s.in_hall("v_bureau", "huashan_escort_master", "화음표국 표두", M, "escort", "village", "표물을 지키는 것이 우리 일이오.", slot="front", wander=1.12)
    s.in_hall("v_smith", "huashan_smith_helper", "대장간 조수", C, "smith", "village", "풀무를 부치는 중이오.", slot="front2", wander=1.0)
    s.in_hall("v_shrine", "huashan_shrine_keeper", "화음사당 지기", C, "shrine_keeper", "village", "화산신께 산행의 무사를 빌고 가시오.", slot="front", wander=1.0)
    for nid, nm, x, z in [("huashan_stall_tteok", "떡 노점 상인", -25, 168.7), ("huashan_stall_fruit", "과일 노점 상인", 25, 168.7),
                          ("huashan_stall_herb", "약초 노점 상인", -25, 178.3), ("huashan_stall_tea", "차 노점 상인", 25, 178.3)]:
        s.npc(nid, nm, x, V, z, C, "merchant", "village", "좋은 물건이오. 한번 보시오.", wander=1.2)
    s.npc("huashan_resident6", "화음촌 주민", 30, V, 187.0, C, "resident", "village", "화산 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("huashan_herbalist", "약초꾼", 60, V, 188.5, C, "porter", "village", "화산 절벽엔 귀한 약초가 많소.", wander=6)
    s.npc("huashan_village_patrol", "화음촌 순찰", -60, V, 176.5, M, "patrol", "village", "촌 입구를 살피는 중이오.", route=[[-120, 176.5], [120, 176.5], [120, 171.5], [-120, 171.5]], speed=1.6)
    # T1 (기존 2 + 새 10)
    s.in_hall("t1_guest", "huashan_host", "지객 제자", M, "martial", "outer", "화산객당에서 쉬시오.", slot="back", wander=1.12)
    s.in_hall("t1_dining", "huashan_cook", "식당지기", C, "waiter", "outer", "식사하시오.", slot="back", wander=1.12)
    s.in_hall("t1_madam", "huashan_madam_keeper", "청매당 지기", C, "resident", "outer", "청매나무 그늘이 시원하오.", slot="front", wander=1.0)
    s.in_hall("t1_train", "huashan_train_master", "연무당 사범", M, "martial", "outer", "검을 쥐기 전에 발부터 다져라.", slot="front", wander=1.2)
    s.in_hall("t1_train", "huashan_train_disciple", "연무 제자", M, "martial", "outer", "기초 검식을 되풀이하고 있소.", slot="front3", wander=1.0)
    s.in_hall("t1_jeong", "huashan_jeong_keeper", "청매정 노인", C, "shrine_keeper", "outer", "차 한 잔 마시고 쉬어 가시오.", slot="front", wander=1.0)
    s.in_hall("t1_dorm", "huashan_dorm_disciple", "제자숙소 제자", M, "martial", "outer", "새벽 검수련을 준비하고 있소.", slot="front", wander=1.0)
    s.in_hall("t1_copy", "huashan_copy_scribe", "필사 제자", C, "clerk", "outer", "검보를 베껴 쓰고 있소.", slot="back", wander=1.0)
    s.in_hall("t1_bigeom", "huashan_bigeom_keeper", "비검정 수호 제자", M, "martial", "outer", "비검의 전승을 지키고 있소.", slot="front", wander=1.0)
    s.npc("huashan_guard1", "산문지기", -4.5, T1Y, 63.5, M, "guard", "path", "화산에 오신 용무를 밝히시오.", wander=2.24)
    s.npc("huashan_guard2", "산문지기", 4.5, T1Y, 63.5, M, "guard", "path", "장공잔도 위는 허락이 필요하오.", wander=2.24)
    s.npc("huashan_t1_spar1", "비검 연무 제자", -8, T1Y, 21, M, "martial", "outer", "비검 연무장에서 검을 맞대고 있소.", wander=4.5)
    s.npc("huashan_t1_walker", "옥녀봉 산책 제자", -45, T1Y, 45, C, "patrol", "outer", "옥녀봉 가람을 도는 중이오.", route=[[-45, 45], [-45, 15], [45, 15], [45, 45]], speed=1.4)
    # T2 (기존 5 + 새 11)
    s.in_hall("t2_smith", "huashan_sect_smith", "대장간 제자", C, "smith", "outer", "화산 명검을 벼리오.", slot="back", wander=1.12)
    s.in_hall("t2_pharm", "huashan_sect_pharmacist", "약방 제자", C, "pharmacist", "outer", "상처를 치료해 드리리다.", slot="back", wander=1.12)
    s.npc("huashan_npc1", "연무장 사형", -11.2, T2Y, -84, M, "martial", "outer", "화산의 검은 험한 산길처럼 곧고 날카롭소.", wander=7)
    s.npc("huashan_disciple2", "화산 제자", 14, T2Y, -89.6, M, "martial", "outer", "매화검법을 겨뤄 보시겠소?", wander=7)
    s.npc("huashan_inner_guard", "내문지기", 4.5, T2Y, -116.5, M, "guard", "outer", "연화봉은 본문 제자만 드시오.", wander=2.24)
    s.in_hall("t2_maehwa", "huashan_maehwa_keeper", "매화당 지기", C, "resident", "outer", "매화당은 제자들의 검담소요.", slot="front", wander=1.0)
    s.in_hall("t2_bigeom", "huashan_bigeom_master", "비검당 사범", M, "martial", "outer", "비검은 매화의 잔향을 닮아야 하오.", slot="front", wander=1.2)
    s.in_hall("t2_won", "huashan_won_keeper", "매화원 정원지기", C, "resident", "outer", "매화를 한 가지씩 다듬고 있소.", slot="front", wander=1.0)
    s.in_hall("t2_chong", "huashan_chong_keeper", "검총 지기", C, "clerk", "outer", "역대 검객의 검을 모신 곳이오.", slot="back", wander=1.12)
    s.in_hall("t2_smith", "huashan_smith_helper2", "명검방 조수", C, "smith", "outer", "화산의 명검을 벼리는 중이오.", slot="front2", wander=1.0)
    s.in_hall("t2_pharm", "huashan_pharm_medic", "영약방 약동", C, "resident", "outer", "금창약을 짓고 있소.", slot="front2", wander=1.0)
    s.in_hall("t2_geomje", "huashan_geomje_keeper", "검제각 지기", C, "clerk", "outer", "화산 검법을 정리해 보관하오.", slot="front", wander=1.0)
    s.in_hall("t2_dorm", "huashan_dorm1", "화산승방 제자", C, "resident", "outer", "내일 검시 대비를 하고 있소.", slot="front", wander=1.0)
    s.in_hall("t2_daseon", "huashan_daseon_owner", "다선정 주인", C, "tea_host", "outer", "매화차가 입에 맞을 것이오.", slot="back", wander=1.12)
    s.npc("huashan_inner_guard2", "내문지기", -4.5, T2Y, -116.5, M, "guard", "outer", "검을 거둔 자만 들이오.", wander=2.24)
    s.npc("huashan_t2_patrol", "매화당 순찰 제자", -45, T2Y, -60, M, "patrol", "outer", "연무장 주변을 도는 중이오.", route=[[-45, -60], [-45, -105], [45, -105], [45, -60]], speed=1.5)
    # T3 core (기존 4 + 새 10)
    s.in_hall("k_main", "huashan_chief_disciple", "수제자", M, "martial", "core", "자하의 검기를 잊지 마라.", slot="front", wander=1.12)
    s.in_hall("k_sutra", "huashan_librarian", "장서각지기", C, "clerk", "core", "화산 비급은 함부로 못 보오.", slot="front", wander=1.12)
    s.in_hall("k_office", "huashan_discipline", "계율원 제자", M, "martial", "core", "잘못을 반성하는 곳이오.", slot="front2", wander=1.12)
    s.in_hall("k_dorm2", "huashan_elder", "화산 장로", M, "martial", "core", "검은 곧고 날카로워야 한다.", slot="front", wander=1.12)
    s.in_hall("k_main", "huashan_sect_master", "화산파 장문인", M, "martial", "core", "검은 화산의 절벽처럼 곧아야 한다.", slot="front2", wander=0.8)
    s.in_hall("k_sutra", "huashan_sutra_copy", "옥녀각 필사생", C, "clerk", "core", "옥녀검보를 베껴 쓰고 있소.", slot="front2", wander=1.0)
    s.in_hall("k_dorm1", "huashan_cheongsong_res", "청송원 노제자", C, "resident", "core", "평생 화산의 검을 닦아 왔소.", slot="front", wander=1.0)
    s.in_hall("k_store", "huashan_jaha_keeper", "자하각 창고지기", C, "clerk", "core", "연화봉의 군량과 비단이 있소.", slot="back", wander=1.12)
    s.in_hall("k_pharm", "huashan_yeonhwa_pharm", "연화약방 주인", C, "pharmacist", "core", "절벽 바람에 상한 몸을 돌보오.", slot="back", wander=1.12)
    s.in_hall("k_smith", "huashan_yeonhwa_smith", "연화검각 대장장이", C, "smith", "core", "연화봉의 명검은 여기서 벼리오.", slot="back", wander=1.12)
    s.in_hall("k_law", "huashan_law_disciple", "연화집법당 제자", M, "martial", "core", "문규를 살피는 중이오.", slot="front", wander=1.0)
    s.in_hall("k_guest", "huashan_core_inn", "화산객사 지기", C, "resident", "core", "산 위의 객사는 조용하오.", slot="front", wander=1.0)
    s.in_hall("k_jeong", "huashan_yeonhwa_keeper", "연화정 향도", C, "shrine_keeper", "core", "연화봉의 정기로 향을 피우오.", slot="front", wander=1.0)
    s.npc("huashan_k_walker", "연화봉 순찰 제자", -6, T3Y, -168, M, "patrol", "core", "연화전 앞을 도는 중이오.", route=[[-6, -165], [-6, -210], [6, -210], [6, -165]], speed=1.4)

    # ---------- 소품 ----------
    for key, h in s.hall_by_key.items():
        rot = h.get("rotationY", 0.0)
        c, sn = round(math.cos(rot)), round(math.sin(rot))
        for side in (-1, 1):
            lx, lz = side * (h["w"] / 2 + 0.9), h["d"] / 2 + 1.15
            s.prop("lantern", h["x"] + lx * c + lz * sn, h["z"] - lx * sn + lz * c, h["baseY"], color=0xc23a2a)
    # 마을
    for x, z in [(-126.5, 164.5), (-94, 164.5), (-58, 164.5), (58, 164.5), (94, 164.5), (126, 164.5)]:
        s.prop("lantern", x, z, V, color=0xc23a2a)
    for x, z in [(-140, 182.4), (-93.5, 182.4), (-57, 182.4), (57, 182.4), (94, 182.4), (130, 182.4)]:
        s.prop("lantern", x, z, V, color=0xc23a2a)
    for x, z in [(-12, 161.4), (12, 161.4), (-12, 185.4), (12, 185.4), (-126.5, 161.4), (126.5, 185.4)]:
        s.prop("banner", x, z, V, color=0xc23a2a)
    s.prop("well", -48, 228, V); s.prop("well", 36, 234, V)
    s.prop("cart", -94, 161.0, V); s.prop("cart", 58, 186.2, V); s.prop("cart", -130, 187, V)
    for x, z in [(-84.5, 161.5), (-87, 162.2), (84.5, 161.5), (-84.5, 185.6), (84.5, 185.6), (-120, 186.5), (121, 161.4)]:
        s.prop("jar", x, z, V)
    for x, z in [(-121, 161.2), (122, 185.4), (-49.5, 186.5), (52, 161.5), (66, 161.6)]:
        s.prop("crate", x, z, V)
    for x, z in [(40, 218), (44, 221), (48, 217), (52, 222), (56, 219), (60, 224), (64, 218), (68, 221),
                 (46, 225), (54, 214), (-30, 220), (-26, 222), (-34, 224), (-40, 218)]:
        s.prop("herb", x, z, V, color=0x5a9a4a)
    # T1 소품
    for x, z in [(-9.2, 62), (9.2, 62), (-9.2, 48), (9.2, 48), (-9.2, 12), (9.2, 12), (-9.2, 2), (9.2, 2)]:
        s.prop("lantern", x, z, T1Y, color=0xc23a2a)
    for x, z in [(-11, 63), (11, 63), (-84, 40), (84, 40)]:
        s.prop("banner", x, z, T1Y, color=0xc23a2a)
    for x, z in [(-9, 21), (9, 21), (-9, 31), (9, 31), (0, 19.5), (0, 32.5)]:
        s.prop("dummy", x, z, T1Y, scale=1.0)
    s.prop("incense", -26, 63.5, T1Y, scale=0.9); s.prop("incense", 30, 2.6, T1Y, scale=0.9)
    for x, z in [(70, 56), (70.5, 52), (-70, 58), (-70.5, 54)]:
        s.prop("jar", x, z, T1Y)
    for x, z in [(51, 60), (-51, 60)]:
        s.prop("crate", x, z, T1Y)
    s.prop("well", -45, -3, T1Y)
    # T2 소품
    for x, z in [(-20, -92), (-20, -80), (20, -92), (20, -80), (-12, -84), (12, -84), (0, -94), (0, -74)]:
        s.prop("dummy", x, z, T2Y, scale=1.0)
    for x, z in [(-30, -68), (30, -68), (-30, -100), (30, -100)]:
        s.prop("banner", x, z, T2Y, color=0x3f6a9a)
    s.prop("incense", 0, -111.5, T2Y, scale=1.0); s.prop("incense", -20, -51, T2Y, scale=0.9)
    for x, z in [(53.5, -64.5), (53.5, -60.5), (-53.5, -64.5), (-53.5, -60.5)]:
        s.prop("jar", x, z, T2Y)
    for x, z in [(-30, -113), (30, -116), (-14, -116), (44, -70)]:
        s.prop("crate", x, z, T2Y)
    s.prop("well", 30, -72, T2Y)
    for i in range(8):
        s.prop("herb", -78 + i * 1.8, -99 - (i % 3) * 1.6, T2Y, color=0x5a9a4a)
    # T3 소품
    s.prop("incense", 0, -215.5, T3Y, scale=1.2); s.prop("incense", 34, -163.4, T3Y, scale=0.9)
    for x, z in [(-12, -214), (12, -214), (-12, -165), (12, -165), (-45, -160.8), (45, -160.8)]:
        s.prop("banner", x, z, T3Y, color=0xc23a2a)
    for x, z in [(-57, -228), (57, -228), (57, -200), (-57, -200)]:
        s.prop("lantern", x, z, T3Y, color=0xc23a2a)
    s.prop("well", -45, -192, T3Y)
    for x, z in [(30, -228), (32, -224), (-30, -228)]:
        s.prop("jar", x, z, T3Y)
    # 산포 (나무·소나무·매화·대나무·바위·약초)
    s.scatter(V, (-158, 158, 125, 243), [("tree", 46, {"color": s.leaf}), ("pine", 14, {}), ("bamboo", 8, {}),
                                            ("rock", 8, {"scale": 0.8}), ("herb", 10, {"color": 0x5a9a4a})], 34)
    s.scatter(T1Y, (-90, 90, -10, 66), [("tree", 26, {"color": 0xe08aa0}), ("pine", 30, {}), ("bamboo", 8, {}),
                                           ("rock", 12, {"scale": 0.8}), ("herb", 10, {"color": 0x5a9a4a})], 28)
    s.scatter(T2Y, (-79, 79, -119, -49), [("tree", 30, {"color": 0xe08aa0}), ("pine", 28, {}), ("bamboo", 8, {}),
                                             ("rock", 14, {"scale": 0.8}), ("herb", 8, {"color": 0x5a9a4a})], 26)
    s.scatter(T3Y, (-84, 84, -242, -161), [("pine", 46, {}), ("tree", 20, {"color": 0xe08aa0}), ("bamboo", 8, {}),
                                              ("rock", 16, {"scale": 0.9}), ("herb", 10, {"color": 0x5a9a4a})], 24)
    return s


# =====================================================================
# 2. 무당파 — 태극 음양 조화의 도가 문파 (중앙 태극 연무광장·동봉 자소궁·서봉 오룡봉)
# =====================================================================
def build_wudang(old):
    s = Sect(old)
    V, TCY, TWY, TEY = 0, 6.41, 10.55, 12.61
    # ---------- 마을: 균현촌 ----------
    s.road(0, 160, 302.4, 19.6, ROAD_A)
    s.road(0, 139.5, 16.8, 44, ROAD_B)
    s.road(0, 193.5, 16.8, 50, ROAD_B)

    def vh(key, sign, fac, w, d, h, x, front, facing):
        cz = front - d / 2 if facing == 0 else front + d / 2
        return s.hall(key, sign, fac, w, d, h, x, cz, V, "village", rot=facing)

    vh("v_bureau", "균현표국", "bureau", 13, 9, 4.3, -140, 149.5, 0.0)
    vh("v_book", "도덕서점", "book", 11, 8, 3.9, -108, 149.5, 0.0)
    vh("v_inn", "무당객잔", "inn", 16, 11, 4.7, -74, 149.5, 0.0)
    vh("v_pharm", "양생약방", "pharmacy", 11, 8, 3.9, -42, 149.5, 0.0)
    vh("v_cloth", "청포점", "cloth", 11, 8, 3.9, 42, 149.5, 0.0)
    vh("v_station", "균현역참", "station", 12, 8.5, 4.2, 74, 149.5, 0.0)
    vh("v_house", "선학객사", "house", 12, 9, 4.0, 108, 149.5, 0.0)
    vh("v_shrine", "현천사", "shrine", 9, 7, 3.8, 140, 149.5, 0.0)
    vh("v_tavern2", "청허주점", "restaurant", 13, 9, 4.2, -108, 170.8, math.pi)
    vh("v_rest", "선학주루", "restaurant", 15, 10, 4.4, -74, 170.8, math.pi)
    vh("v_shop", "균현잡화", "shop", 12, 9, 4.0, -42, 170.8, math.pi)
    vh("v_smith", "현철대장간", "smithy", 11, 8.5, 4.1, 42, 170.8, math.pi)
    vh("v_tea", "태청다루", "tea", 11, 8, 3.9, 74, 170.8, math.pi)
    vh("v_book2", "도가서재", "book", 12, 9, 4.0, 108, 170.8, math.pi)
    for x in (-110, -30, 30, 110):
        s.closed(10, 7, 3.4, x, 196, V, "village", rot=math.pi)
    for sx, sz, sign in [(-25, 153.2, "떡 노점"), (25, 153.2, "과일 노점"),
                         (-25, 166.8, "약초 노점"), (25, 166.8, "차 노점")]:
        s.stall(sx, sz, sign, zone="village", color=0x5a7a6a)
    s.table(-52, 157.2); s.table(52, 163.0)
    s.chest(-80.0, 139.9)  # 무당객잔 안쪽 구석

    # ---------- T_center: 태극 연무광장 (base 6.41) ----------
    s.hall("t_c_restaurant", "복진관", "restaurant", 14, 10, 5.4, -46, -39, TCY, "outer")
    s.hall("t_c_pharm", "연단방", "pharmacy", 12, 9, 5.2, -24, -38.5, TCY, "outer")
    s.hall("t_c_train", "태극전", "office", 20, 12, 5.8, 0, -41, TCY, "outer")
    s.hall("t_c_book", "경전각", "book", 12, 9, 5.2, 24, -38.5, TCY, "outer")
    s.hall("t_c_smith", "칠성단조방", "smithy", 14, 10, 5.4, 46, -39, TCY, "outer")
    s.hall("t_c_tea", "죽림정", "tea", 14, 10, 5.4, -46, 45, TCY, "outer", rot=math.pi)
    s.hall("t_c_lecture", "도덕당", "office", 14, 10, 5.4, 46, 45, TCY, "outer", rot=math.pi)
    s.hall("t_c_dorm", "무당승방", "house", 12, 8, 5.0, -24, 53, TCY, "outer")
    s.hall("t_c_jeong", "현천정", "shrine", 12, 8, 5.0, 24, 53, TCY, "outer")
    s.road(0, 15, 14, 93.2, ROAD_B, TCY)
    s.road(-32, 22, 64, 7, ROAD_B, TCY)
    s.road(32, 22, 64, 7, ROAD_B, TCY)
    s.road(0, -34, 104, 6, ROAD_B, TCY)
    s.road(-52, 20, 10, 40, ROAD_B, TCY)
    s.road(52, 20, 10, 40, ROAD_B, TCY)
    s.road(-24, 22, 12, 36, ROAD_B, TCY)
    s.road(24, 22, 12, 36, ROAD_B, TCY)

    # ---------- T_west: 오룡봉 (base 10.55) ----------
    s.hall("t_w_taecheong", "태청전", "shrine", 14, 10, 5.2, -170, -45.5, TWY, "outer")
    s.hall("t_w_book", "오룡경각", "book", 16, 10, 5.2, -140, -45.5, TWY, "outer")
    s.hall("t_w_store", "영부창고", "warehouse", 14, 10, 5.0, -110, -45.5, TWY, "outer")
    s.hall("t_w_dorm", "도사숙소", "house", 14, 10, 5.2, -170, 45.5, TWY, "outer", rot=math.pi)
    s.hall("t_w_pharm", "선약방", "pharmacy", 16, 10, 5.2, -140, 45.5, TWY, "outer", rot=math.pi)
    s.hall("t_w_dorm2", "오룡승방", "house", 14, 10, 5.0, -110, 45.5, TWY, "outer", rot=math.pi)
    s.hall("t_w_guest", "오룡객당", "house", 13, 10, 5.0, -180, -16, TWY, "outer", rot=math.pi / 2)
    s.hall("t_w_dogwan", "오룡도관", "office", 13, 10, 5.0, -180, 18, TWY, "outer", rot=math.pi / 2)
    s.road(-140, 0, 100, 8, ROAD_B, TWY)
    s.road(-145, -30, 8, 60, ROAD_B, TWY)
    s.road(-145, 30, 8, 60, ROAD_B, TWY)
    s.road(-30, 0, 60, 8, ROAD_B, TWY)

    # ---------- T_east core: 자소궁 (base 12.61) ----------
    s.hall("k_main", "무당파 자소궁", "office", 24, 14, 6.6, 150, -51, TEY, "core")
    s.hall("k_shrine", "진무전", "shrine", 12, 9, 5.4, 122, -49.5, TEY, "core")
    s.hall("k_office", "현천당", "office", 12, 9, 5.4, 178, -49.5, TEY, "core")
    s.hall("k_book", "태화서각", "book", 13, 9, 5.4, 116, -16, TEY, "core")
    s.hall("k_elder", "옥허궁", "house", 13, 9, 5.4, 184, -16, TEY, "core")
    s.hall("k_pharm", "단방", "pharmacy", 13, 9, 5.2, 116, 48.5, TEY, "core", rot=math.pi)
    s.hall("k_store", "진무각", "warehouse", 13, 10, 5.2, 150, 49, TEY, "core", rot=math.pi)
    s.hall("k_dorm", "자소승방", "house", 13, 9, 5.2, 184, 48.5, TEY, "core", rot=math.pi)
    s.hall("k_tea", "죽림정", "tea", 10, 7, 5.0, 150, 14, TEY, "core")
    s.road(110, 0, 52, 8, ROAD_B, TEY)
    s.road(150, -18, 14, 40, ROAD_B, TEY)
    s.road(150, 28, 14, 40, ROAD_B, TEY)
    s.road(150, 30, 80, 8, ROAD_B, TEY)
    s.road(150, -34, 80, 6, ROAD_B, TEY)
    s.road(128, 0, 8, 46, ROAD_B, TEY)
    s.road(172, 0, 8, 46, ROAD_B, TEY)

    # ---------- NPC: 무당파 (기존 29명 유지) ----------
    M, C, Bg = "martial", "commoner", "beggar"
    s.in_hall("v_inn", "wudang_innkeeper", "무당객잔 주인", C, "innkeeper", "village", "어서 오시오. 균현촌에서 무당으로 가는 길이오.", slot="back", wander=1.12)
    s.in_hall("v_inn", "wudang_waiter", "점소이", C, "waiter", "village", "무엇을 드시겠습니까?", slot="front2", wander=1.4)
    s.in_hall("v_pharm", "wudang_pharmacist", "양생약방 주인", C, "pharmacist", "village", "약재가 늘 부족하오.", slot="back", wander=1.12)
    s.in_hall("v_book", "wudang_bookseller", "도덕서점 주인", C, "merchant", "village", "무학 서적과 소설이 있소.", slot="back", wander=1.12)
    s.in_hall("v_cloth", "wudang_clothier", "청포점 주인", C, "merchant", "village", "도포도 맞춰 가오.", slot="back", wander=1.12)
    s.in_hall("v_shop", "wudang_grocer", "균현잡화 주인", C, "merchant", "village", "건량이며 금창약이며 다 있소.", slot="back", wander=1.12)
    s.in_hall("v_smith", "wudang_smith", "대장장이", C, "smith", "village", "무당 병기도 내가 벼리오.", slot="back", wander=1.12)
    s.in_hall("v_rest", "wudang_restaurant", "선학주루 주인", C, "restaurant_host", "village", "하산한 제자들이 즐겨 찾소.", slot="back", wander=1.12)
    s.in_hall("v_tea", "wudang_tea", "태청다루 주인", C, "tea_host", "village", "따뜻한 차 한 잔 하시오.", slot="back", wander=1.12)
    s.in_hall("v_station", "wudang_station", "균현역참지기", C, "station_keeper", "village", "말은 역참 표지에서 빌리시오.", slot="back", wander=1.12)
    s.npc("wudang_beggar", "개방 거지", -14, V, 162.8, "beggar", "beggar", "village", "무당 소문은 개방이 다 압니다.", wander=7, color=Bg)
    for i, (x, z) in enumerate([(-67, 155), (67, 169), (-112, 155), (112, 169), (28, 155)]):
        s.npc(f"wudang_resident{i + 1}", "균현촌 주민", x, V, z, C, "resident", "village", "무당 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("wudang_traveler1", "강호 여행객", 11.2, V, 173.8, C, "traveler", "village", "무당 구경을 왔소.", wander=8.4)
    s.npc("wudang_porter1", "짐꾼", 5.6, V, 155, C, "porter", "village", "짐을 나르는 길이오.", wander=8.4)
    # 마을 새 NPC
    s.in_hall("v_bureau", "wudang_escort_master", "균현표국 표두", M, "escort", "village", "표물을 지키는 것이 우리 일이오.", slot="front", wander=1.12)
    s.in_hall("v_shrine", "wudang_shrine_keeper", "현천사 지기", C, "shrine_keeper", "village", "현천도존께 평안을 빌고 가시오.", slot="front", wander=1.0)
    s.in_hall("v_house", "wudang_guest_keeper", "선학객사 지기", C, "resident", "village", "객사에서 하룻밤 쉬어 가시오.", slot="front", wander=1.0)
    s.in_hall("v_tavern2", "wudang_tavern2_host", "청허주점 주인", C, "restaurant_host", "village", "산채 안주가 넉넉하오.", slot="back", wander=1.12)
    s.in_hall("v_book2", "wudang_book2_keeper", "도가서재 지기", C, "clerk", "village", "도경과 양생서가 있소.", slot="front", wander=1.0)
    s.in_hall("v_inn", "wudang_inn_guest", "객잔 나그네", C, "traveler", "village", "무당산 도경을 읽으러 왔소.", slot="front3", wander=1.0)
    for nid, nm, x, z in [("wudang_stall_tteok", "떡 노점 상인", -25, 155.2), ("wudang_stall_fruit", "과일 노점 상인", 25, 155.2),
                          ("wudang_stall_herb", "약초 노점 상인", -25, 164.8), ("wudang_stall_tea", "차 노점 상인", 25, 164.8)]:
        s.npc(nid, nm, x, V, z, C, "merchant", "village", "좋은 물건이오. 한번 보시오.", wander=1.2)
    s.npc("wudang_resident6", "균현촌 주민", -60, V, 162.0, C, "resident", "village", "무당 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("wudang_village_patrol", "균현촌 순찰", 60, V, 162.5, M, "patrol", "village", "촌 입구를 살피는 중이오.", route=[[-120, 162.5], [120, 162.5], [120, 157.5], [-120, 157.5]], speed=1.6)
    # T_center (기존 2 + 새)
    s.in_hall("t_c_restaurant", "wudang_cook", "도장식당지기", C, "waiter", "outer", "맑은 채식을 드시오.", slot="back", wander=1.12)
    s.in_hall("t_c_smith", "wudang_sect_smith", "대장간 도사", C, "smith", "outer", "태극검을 벼리오.", slot="back", wander=1.12)
    s.in_hall("t_c_restaurant", "wudang_cook_guest", "복진관 손님", M, "martial", "outer", "채식 한 상이 참 깔끔하오.", slot="front2", wander=1.0)
    s.in_hall("t_c_pharm", "wudang_yeondan_master", "연단방 도사", C, "pharmacist", "outer", "영단을 정제하고 있소.", slot="back", wander=1.12)
    s.in_hall("t_c_train", "wudang_taegeuk_master", "태극전 법사", M, "martial", "outer", "태극의 이치로 검을 다스려라.", slot="front", wander=1.2)
    s.in_hall("t_c_train", "wudang_taegeuk_student", "태극 검수련생", M, "martial", "outer", "원을 그리듯 검을 돌리고 있소.", slot="front3", wander=1.0)
    s.in_hall("t_c_book", "wudang_gyeongjeon_keeper", "경전각 도사", C, "clerk", "outer", "도덕경과 태극심법이 있소.", slot="front", wander=1.0)
    s.in_hall("t_c_smith", "wudang_forge_helper", "단조 조수", C, "smith", "outer", "풀무를 부치는 중이오.", slot="front2", wander=1.0)
    s.in_hall("t_c_tea", "wudang_junglim_owner", "죽림정 도사", C, "tea_host", "outer", "대나무 숲에서 차를 즐기시오.", slot="back", wander=1.12)
    s.in_hall("t_c_tea", "wudang_junglim_guest", "죽림정 차객", M, "martial", "outer", "청차 향이 마음을 가라앉히오.", slot="front2", wander=1.0)
    s.in_hall("t_c_lecture", "wudang_lecture_master", "도덕당 강사", M, "martial", "outer", "도란 다투지 않음에 있소.", slot="front", wander=1.0)
    s.in_hall("t_c_dorm", "wudang_dorm_dosa", "무당승방 도사", C, "resident", "outer", "새벽 정좌를 준비하고 있소.", slot="front", wander=1.0)
    s.in_hall("t_c_jeong", "wudang_jeong_keeper", "현천정 향도", C, "shrine_keeper", "outer", "현천정에서 도를 생각하오.", slot="front", wander=1.0)
    s.npc("wudang_npc1", "연무장 사형", -11.2, TCY, -5.6, M, "martial", "outer", "도는 물과 같아 다투지 않으나, 검은 막을 줄 알아야 하오.", wander=7)
    s.npc("wudang_disciple2", "무당 도사", 14, TCY, 0, M, "martial", "outer", "비무라면 받아주겠소.", wander=8.4)
    s.npc("wudang_taegeuk_spar", "태극권 수련생", 22, TCY, -14, M, "martial", "outer", "태극권의 원을 그리고 있소.", wander=5)
    s.npc("wudang_tc_patrol", "태극단 순찰 도사", -22, TCY, 30, M, "patrol", "outer", "연무광장을 도는 중이오.", route=[[-22, 36], [-22, -30], [22, -30], [22, 36]], speed=1.5)
    # T_west (기존 2 + 새)
    s.in_hall("t_w_guest", "wudang_host", "지객 도사", M, "martial", "outer", "오룡객당에서 쉬시오.", slot="back", wander=1.12)
    s.in_hall("t_w_pharm", "wudang_sect_pharmacist", "약방 도사", C, "pharmacist", "outer", "선단을 짓소.", slot="back", wander=1.12)
    s.in_hall("t_w_taecheong", "wudang_taecheong_dosa", "태청전 노도사", M, "martial", "outer", "태청의 도를 닦는 자리에 오셨소.", slot="front", wander=1.0)
    s.in_hall("t_w_book", "wudang_oryong_keeper", "오룡경각 지기", C, "clerk", "outer", "오룡붕의 도서를 보관하오.", slot="front", wander=1.0)
    s.in_hall("t_w_store", "wudang_yeongbu_keeper", "영부창고 지기", C, "clerk", "outer", "부적과 양식이 모여 있소.", slot="back", wander=1.12)
    s.in_hall("t_w_dorm", "wudang_dosa_dorm", "도사숙소 도사", C, "resident", "outer", "동료 도사들이 좌정 중이오.", slot="front", wander=1.0)
    s.in_hall("t_w_pharm", "wudang_herb_dosa", "약초 채집 도사", C, "resident", "outer", "오룡봉 약초를 캐 왔소.", slot="front2", wander=1.0)
    s.in_hall("t_w_dorm2", "wudang_oryong_dorm", "오룡승방 도사", C, "resident", "outer", "오룡봉에서 수련하는 중이오.", slot="front", wander=1.0)
    s.in_hall("t_w_dogwan", "wudang_oryong_master", "오룡도관 도사", M, "martial", "outer", "서봉의 도를 가르치오.", slot="front", wander=1.0)
    s.npc("wudang_tw_walker", "오룡봉 산책 도사", -60, TWY, 0, C, "patrol", "outer", "오룡봉을 거닐며 도를 읊조리오.", route=[[-60, 0], [-88, 0]], speed=1.1)
    s.npc("wudang_tw_herb", "오룡봉 약초 도사", -120, TWY, 20, C, "porter", "outer", "오룡봉의 약초를 살펴보고 있소.", wander=6)
    # T_east core (기존 3 + 새)
    s.in_hall("k_main", "wudang_chief_disciple", "수제자", M, "martial", "core", "자소궁에서는 무당의 큰일을 논하오.", slot="front", wander=1.12)
    s.in_hall("k_book", "wudang_librarian", "장서각지기", C, "clerk", "core", "태극 심법 비급이 보관돼 있소.", slot="front", wander=1.12)
    s.in_hall("k_elder", "wudang_elder", "무당 장로", M, "martial", "core", "유능제강의 이치를 잊지 마라.", slot="front", wander=1.12)
    s.in_hall("k_main", "wudang_sect_master", "무당파 장문인", M, "martial", "core", "태극은 하나에서 나뉘어 하나로 돌아가오.", slot="front2", wander=0.8)
    s.in_hall("k_shrine", "wudang_jinmu_keeper", "진무전 향도", C, "shrine_keeper", "core", "진무대제께 향을 올리오.", slot="front", wander=1.0)
    s.in_hall("k_office", "wudang_hyuncheon_elder", "현천당 장로", M, "martial", "core", "현천당에서 도학을 논하오.", slot="front", wander=1.0)
    s.in_hall("k_book", "wudang_taehwa_copy", "태화서각 필사 도사", C, "clerk", "core", "태극검보를 필사하고 있소.", slot="front2", wander=1.0)
    s.in_hall("k_elder", "wudang_okheo_dosa", "옥허궁 도동", C, "resident", "core", "장로님을 모시고 있소.", slot="front2", wander=1.0)
    s.in_hall("k_pharm", "wudang_danbang_master", "단방 도사", C, "pharmacist", "core", "태청환을 빚고 있소.", slot="back", wander=1.12)
    s.in_hall("k_store", "wudang_jinmu_store", "진무각 지기", C, "clerk", "core", "자소궁의 창고를 지키오.", slot="back", wander=1.12)
    s.in_hall("k_dorm", "wudang_jaso_dorm", "자소승방 도사", C, "resident", "core", "자소궁의 아침이 밝았소.", slot="front", wander=1.0)
    s.in_hall("k_tea", "wudang_core_tea", "자소궁 다정 주인", C, "tea_host", "core", "도정다 한 잔 드시오.", slot="back", wander=1.12)
    s.npc("wudang_inner_guard", "내문지기", 89.6, TEY, 9.52, M, "guard", "outer", "자소궁은 본문 도사만 드시오.", wander=2.24)
    s.npc("wudang_inner_guard2", "내문지기", 89.6, TEY, -9.52, M, "guard", "outer", "도를 아는 자만 들이오.", wander=2.24)
    s.npc("wudang_k_patrol", "자소궁 순찰 도사", 110, TEY, 0, M, "patrol", "core", "자소궁 내를 도는 중이오.", route=[[110, 0], [140, 0], [140, 30]], speed=1.3)
    s.npc("wudang_guard1", "산문지기", -9.52, TCY, 56.5, M, "guard", "path", "무당에 오신 용무를 밝히시오.", wander=2.24)
    s.npc("wudang_guard2", "산문지기", 9.52, TCY, 56.5, M, "guard", "path", "현천문 안은 허락이 필요하오.", wander=2.24)

    # ---------- 소품 ----------
    for key, h in s.hall_by_key.items():
        rot = h.get("rotationY", 0.0)
        c, sn = round(math.cos(rot)), round(math.sin(rot))
        for side in (-1, 1):
            lx, lz = side * (h["w"] / 2 + 0.9), h["d"] / 2 + 1.15
            s.prop("lantern", h["x"] + lx * c + lz * sn, h["z"] - lx * sn + lz * c, h["baseY"], color=0xe8c86a)
    # 마을
    for x, z in [(-126, 150.6), (-92, 150.6), (-58, 150.6), (58, 150.6), (92, 150.6), (125, 150.6)]:
        s.prop("lantern", x, z, V, color=0xe8c86a)
    for x, z in [(-126, 169.4), (-92, 169.4), (-58, 169.4), (58, 169.4), (92, 169.4), (126, 169.4)]:
        s.prop("lantern", x, z, V, color=0xe8c86a)
    for x, z in [(-12, 148.0), (12, 148.0), (-12, 172.4), (12, 172.4), (-153.5, 160), (153.5, 160)]:
        s.prop("banner", x, z, V, color=0x3f6a9a)
    s.prop("well", -48, 210, V); s.prop("well", 42, 212, V)
    s.prop("cart", -92, 148.2, V); s.prop("cart", 58, 172.6, V); s.prop("cart", -130, 173, V)
    for x, z in [(-83.5, 148.4), (-86, 149.0), (83.5, 148.4), (-83.5, 172.0), (83.5, 172.0), (-120, 173.0), (120, 148.2)]:
        s.prop("jar", x, z, V)
    for x, z in [(-120, 148.6), (120, 173.0), (-50.5, 173.2), (50.5, 148.6), (66, 148.4)]:
        s.prop("crate", x, z, V)
    for x, z in [(30, 205), (34, 208), (38, 204), (42, 209), (46, 206), (50, 211), (54, 205), (58, 208),
                 (36, 214), (44, 203), (-30, 206), (-26, 208), (-34, 210), (-40, 204)]:
        s.prop("herb", x, z, V, color=0x5a9a4a)
    # T_center
    for x, z in [(-14, -12), (14, -12), (-14, 4), (14, 4), (0, -19), (0, 9)]:
        s.prop("dummy", x, z, TCY, scale=1.0)
    for x, z in [(-34, -27), (34, -27), (-34, 15), (34, 15)]:
        s.prop("banner", x, z, TCY, color=0x3f6a9a)
    for x, z in [(0, -33.4), (-24, -32.6), (24, -32.6), (-4.5, 54), (4.5, 54)]:
        s.prop("incense", x, z, TCY, scale=0.9)
    for x, z in [(-38.5, -27.5), (-53.5, -27.5), (38.5, -27.5), (53.5, -27.5), (-38.5, 33), (38.5, 33)]:
        s.prop("lantern", x, z, TCY, color=0xe8c86a)
    s.prop("well", 40, -24, TCY)
    for x, z in [(-44, 33), (-42, 36), (44, 33), (42, 36)]:
        s.prop("jar", x, z, TCY)
    # T_west
    s.prop("incense", -170, -39.6, TWY, scale=1.0); s.prop("incense", -180, -24.5, TWY, scale=0.9)
    for x, z in [(-163, -30), (-177, -30), (-163, 30), (-177, 30)]:
        s.prop("banner", x, z, TWY, color=0x3f6a9a)
    for x, z in [(-154, -44), (-126, -44), (-154, 44), (-126, 44)]:
        s.prop("lantern", x, z, TWY, color=0xe8c86a)
    s.prop("well", -125, 26, TWY)
    for x, z in [(-128, 36), (-130, 39), (-150, 36)]:
        s.prop("jar", x, z, TWY)
    for i in range(10):
        s.prop("herb", -120 + i * 1.7, 52 - (i % 3) * 1.3, TWY, color=0x5a9a4a)
    # T_east core
    for x, z in [(150, -42.6), (122, -43.6), (178, -43.6), (150, 38.6)]:
        s.prop("incense", x, z, TEY, scale=1.0)
    for x, z in [(136, -41), (164, -41), (138, 40), (162, 40), (172, 40)]:
        s.prop("banner", x, z, TEY, color=0x3f6a9a)
    for x, z in [(106, -28), (194, -28), (106, 30), (194, 30), (150, -6)]:
        s.prop("lantern", x, z, TEY, color=0xe8c86a)
    s.prop("well", 164, 20, TEY)
    for x, z in [(130, 37), (168, 40)]:
        s.prop("jar", x, z, TEY)
    for i in range(10):
        s.prop("herb", 100 + i * 0.0, 56 + (i % 2) * 1.5 - 1.2, TEY, color=0x5a9a4a) if False else None
    for i in range(8):
        s.prop("herb", 104 + i * 1.8, 58 - (i % 2) * 1.4, TEY, color=0x5a9a4a)
    # 산포
    s.scatter(V, (-212, 212, 120, 216), [("tree", 24, {"color": s.leaf}), ("pine", 24, {}), ("bamboo", 24, {}),
                                           ("rock", 10, {"scale": 0.8}), ("herb", 12, {"color": 0x5a9a4a})], 34)
    s.scatter(TCY, (-63, 63, -60, 60), [("pine", 28, {}), ("bamboo", 34, {}), ("tree", 10, {"color": s.leaf}),
                                          ("rock", 12, {"scale": 0.9}), ("herb", 10, {"color": 0x5a9a4a})], 28)
    s.scatter(TWY, (-191, -89, -60, 60), [("bamboo", 34, {}), ("pine", 30, {}), ("tree", 10, {"color": s.leaf}),
                                            ("rock", 14, {"scale": 1.0}), ("herb", 12, {"color": 0x5a9a4a})], 28)
    s.scatter(TEY, (88, 194, -65, 65), [("bamboo", 30, {}), ("pine", 30, {}), ("tree", 10, {"color": s.leaf}),
                                          ("rock", 12, {"scale": 0.9}), ("herb", 12, {"color": 0x5a9a4a})], 26)
    return s


# =====================================================================
# 3. 아미파 — 연꽃 연못 정원과 금정의 산사(山寺)
# =====================================================================
def build_emei(old):
    s = Sect(old)
    V, CY = 0, 5.03
    # ---------- 마을: 아미촌 ----------
    s.road(0, 168, 302.4, 22.4, ROAD_A)
    s.road(0, 145, 16.8, 45, ROAD_B)
    s.road(0, 200, 16.8, 59.2, ROAD_B)
    s.road(0, 92, 14, 62, ROAD_B)

    def vh(key, sign, fac, w, d, h, x, front, facing, base=V, zone="village"):
        cz = front - d / 2 if facing == 0 else front + d / 2
        return s.hall(key, sign, fac, w, d, h, x, cz, base, zone, rot=facing)

    vh("v_bureau", "아미표국", "bureau", 13, 9, 4.3, -140, 156.2, 0.0)
    vh("v_book", "불서각", "book", 11, 8, 3.9, -108, 156.2, 0.0)
    vh("v_inn", "운무객잔", "inn", 16, 11, 4.7, -74, 156.2, 0.0)
    vh("v_pharm", "금정약방", "pharmacy", 11, 8, 3.9, -42, 156.2, 0.0)
    vh("v_cloth", "아미포목", "cloth", 11, 8, 3.9, 42, 156.2, 0.0)
    vh("v_station", "아미역참", "station", 12, 8.5, 4.2, 74, 156.2, 0.0)
    vh("v_house", "아미객사", "house", 12, 9, 4.0, 108, 156.2, 0.0)
    vh("v_shrine", "아미사당", "shrine", 9, 7, 3.8, 140, 156.2, 0.0)
    vh("v_tavern2", "청련주점", "restaurant", 13, 9, 4.2, -108, 179.8, math.pi)
    vh("v_rest", "연화주루", "restaurant", 15, 10, 4.4, -74, 179.8, math.pi)
    vh("v_shop", "청련잡화", "shop", 12, 9, 4.0, -42, 179.8, math.pi)
    vh("v_smith", "은침대장간", "smithy", 11, 8.5, 4.1, 42, 179.8, math.pi)
    vh("v_tea", "죽엽다루", "tea", 11, 8, 3.9, 74, 179.8, math.pi)
    vh("v_house2", "자비당", "house", 12, 9, 4.0, 108, 179.8, math.pi)
    for x in (-110, -30, 30, 110):
        s.closed(10, 7, 3.4, x, 200, V, "village", rot=math.pi)
    for sx, sz, sign in [(-25, 160.4, "떡 노점"), (25, 160.4, "과일 노점"),
                         (-25, 176.2, "약초 노점"), (25, 176.2, "차 노점")]:
        s.stall(sx, sz, sign, zone="village", color=0x7a8a5a)
    s.table(-52, 164.4); s.table(52, 172.4)
    s.chest(-80.0, 146.6)

    # ---------- 산길 (path, base 0) ----------
    s.hall("p_tea", "죽엽차정", "tea", 9, 7, 4.0, -32, 88, V, "path", rot=math.pi / 2)
    s.hall("p_jeong", "운무정", "shrine", 8, 6.5, 4.0, 32, 106, V, "path", rot=-math.pi / 2)

    # ---------- 외곽: 연꽃 연못 정원 (base 0) ----------
    s.hall("o_guest", "아미객당", "house", 13, 10, 4.8, -132, 44, V, "outer", rot=math.pi / 2)
    s.hall("o_jeong", "아미정", "shrine", 12, 10, 4.6, -132, 16, V, "outer", rot=math.pi / 2)
    s.hall("o_shelter", "복호방", "house", 13, 10, 4.8, -132, -12, V, "outer", rot=math.pi / 2)
    s.hall("o_dryhouse", "약초건조장", "warehouse", 13, 10, 4.6, -132, -40, V, "outer", rot=math.pi / 2)
    s.hall("o_rest", "소찬당", "restaurant", 13, 10, 4.7, 132, 44, V, "outer", rot=-math.pi / 2)
    s.hall("o_pharm", "약왕당", "pharmacy", 13, 10, 4.8, 132, 16, V, "outer", rot=-math.pi / 2)
    s.hall("o_smith", "은침방", "smithy", 13, 10, 4.8, 132, -12, V, "outer", rot=-math.pi / 2)
    s.hall("o_dorm", "아미승방", "house", 13, 10, 4.6, 132, -40, V, "outer", rot=-math.pi / 2)
    s.hall("o_zen", "선정당", "house", 12, 9, 4.6, -34, -83, V, "outer")
    s.hall("o_sutra", "아미경각", "book", 12, 9, 4.6, 34, -83, V, "outer")
    s.hall("o_tea", "연화정", "tea", 10, 7, 4.2, -48, 22, V, "outer")
    s.hall("o_jeong2", "청련정", "shrine", 10, 7, 4.2, 48, 28, V, "outer")
    s.road(-52, 16.8, 52, 6, ROAD_B)
    s.road(52, 16.8, 52, 6, ROAD_B)
    s.road(-52, -33.6, 52, 6, ROAD_B)
    s.road(52, -33.6, 52, 6, ROAD_B)
    s.road(-31, -8, 6, 84, ROAD_B)
    s.road(31, -8, 6, 84, ROAD_B)
    s.road(-118, 0, 8, 70, ROAD_B)
    s.road(118, 0, 8, 70, ROAD_B)
    s.road(-47, 44, 42, 7, ROAD_B)
    s.road(47, 44, 42, 7, ROAD_B)
    s.road(-47, -48, 42, 6, ROAD_B)
    s.road(47, -48, 42, 6, ROAD_B)
    s.road(0, -80, 100, 6, ROAD_B)

    # ---------- 핵심 테라스: 금정 보현전 (core, base 5.03) ----------
    s.hall("k_main", "아미파 보현전", "office", 24, 14, 6.6, 0, -160, CY, "core")
    s.hall("k_sutra", "만년장경각", "book", 14, 9, 5.4, -84, -175.5, CY, "core")
    s.hall("k_store", "금정각", "warehouse", 13, 9, 5.0, -44, -175.5, CY, "core")
    s.hall("k_dharma", "설법당", "office", 13, 9, 5.4, 44, -175.5, CY, "core")
    s.hall("k_zen", "선당", "house", 14, 9, 5.2, 84, -175.5, CY, "core")
    s.hall("k_disc1", "제자암자", "house", 13, 9, 5.0, -108, -116.5, CY, "core", rot=math.pi)
    s.hall("k_nun", "여승방", "house", 14, 9, 5.0, -70, -116.5, CY, "core", rot=math.pi)
    s.hall("k_hwaum", "화엄원", "house", 14, 9, 5.0, 70, -116.5, CY, "core", rot=math.pi)
    s.hall("k_pharm", "아미약방", "pharmacy", 13, 9, 5.2, 108, -116.5, CY, "core", rot=math.pi)
    s.hall("k_teahouse", "금정찻집", "tea", 13, 10, 5.0, -112, -140, CY, "core", rot=math.pi / 2)
    s.hall("k_law", "아미집법당", "office", 13, 10, 5.0, 112, -140, CY, "core", rot=-math.pi / 2)
    s.hall("k_guest", "아미객암", "house", 12, 8, 4.8, -28, -108, CY, "core")
    s.hall("k_jeong", "금정향당", "shrine", 12, 8, 4.8, 28, -108, CY, "core")
    s.road(0, -140, 240.8, 16.8, ROAD_B, CY)
    s.road(0, -108, 12, 26, ROAD_B, CY)
    s.road(0, -177, 208, 6, ROAD_B, CY)
    s.road(-112, -132, 8, 44, ROAD_B, CY)
    s.road(112, -132, 8, 44, ROAD_B, CY)

    # ---------- NPC: 아미파 (기존 29명 유지) ----------
    M, C, Bg = "martial", "commoner", "beggar"
    s.in_hall("v_inn", "emei_innkeeper", "운무객잔 주인", C, "innkeeper", "village", "어서 오시오. 아미촌에서 아미산으로 가는 길이오.", slot="back", wander=1.12)
    s.in_hall("v_inn", "emei_waiter", "점소이", C, "waiter", "village", "무엇을 드시겠습니까?", slot="front2", wander=1.4)
    s.in_hall("v_pharm", "emei_pharmacist", "금정약방 주인", C, "pharmacist", "village", "약재가 늘 부족하오.", slot="back", wander=1.12)
    s.in_hall("v_book", "emei_bookseller", "불서각 주인", C, "merchant", "village", "무학 서적과 불경이 있소.", slot="back", wander=1.12)
    s.in_hall("v_cloth", "emei_clothier", "아미포목 주인", C, "merchant", "village", "도포도 맞춰 가오.", slot="back", wander=1.12)
    s.in_hall("v_shop", "emei_grocer", "청련잡화 주인", C, "merchant", "village", "건량이며 금창약이며 다 있소.", slot="back", wander=1.12)
    s.in_hall("v_smith", "emei_smith", "대장장이", C, "smith", "village", "아미 병기도 내가 벼리오.", slot="back", wander=1.12)
    s.in_hall("v_rest", "emei_restaurant", "연화주루 주인", C, "restaurant_host", "village", "하산한 제자들이 즐겨 찾소.", slot="back", wander=1.12)
    s.in_hall("v_tea", "emei_tea", "죽엽다루 주인", C, "tea_host", "village", "따뜻한 차 한 잔 하시오.", slot="back", wander=1.12)
    s.in_hall("v_station", "emei_station", "아미역참지기", C, "station_keeper", "village", "말은 역참 표지에서 빌리시오.", slot="back", wander=1.12)
    s.npc("emei_beggar", "개방 거지", -14, V, 170.8, "beggar", "beggar", "village", "아미 소문은 개방이 다 압니다.", wander=7, color=Bg)
    for i, (x, z) in enumerate([(-67, 162.4), (67, 176.4), (-112, 162.4), (112, 176.4), (28, 162.4)]):
        s.npc(f"emei_resident{i + 1}", "아미촌 주민", x, V, z, C, "resident", "village", "아미 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("emei_traveler1", "강호 여행객", 11.2, V, 182, C, "traveler", "village", "아미 구경을 왔소.", wander=8.4)
    s.npc("emei_porter1", "짐꾼", 5.6, V, 162.4, C, "porter", "village", "짐을 나르는 길이오.", wander=8.4)
    # 마을 새 NPC
    s.in_hall("v_bureau", "emei_escort_master", "아미표국 표두", M, "escort", "village", "표물을 지키는 것이 우리 일이오.", slot="front", wander=1.12)
    s.in_hall("v_shrine", "emei_shrine_keeper", "아미사당 지기", C, "shrine_keeper", "village", "아미산신께 안산을 빌고 가시오.", slot="front", wander=1.0)
    s.in_hall("v_house", "emei_guest_keeper", "아미객사 지기", C, "resident", "village", "객사에서 하룻밤 쉬어 가시오.", slot="front", wander=1.0)
    s.in_hall("v_tavern2", "emei_tavern2_host", "청련주점 주인", C, "restaurant_host", "village", "연뿌리 요리가 별미요.", slot="back", wander=1.12)
    s.in_hall("v_inn", "emei_inn_guest", "객잔 나그네", C, "traveler", "village", "아미의 운해를 보러 왔소.", slot="front3", wander=1.0)
    s.in_hall("v_tea", "emei_tea_guest", "다루 차객", C, "traveler", "village", "죽엽차 향이 참 맑소.", slot="front2", wander=1.0)
    s.in_hall("v_smith", "emei_smith_helper", "대장장이 조수", C, "smith", "village", "은침을 벼리는 중이오.", slot="front2", wander=1.0)
    for nid, nm, x, z in [("emei_stall_tteok", "떡 노점 상인", -25, 162.4), ("emei_stall_fruit", "과일 노점 상인", 25, 162.4),
                          ("emei_stall_herb", "약초 노점 상인", -25, 174.2), ("emei_stall_tea", "차 노점 상인", 25, 174.2)]:
        s.npc(nid, nm, x, V, z, C, "merchant", "village", "좋은 물건이오. 한번 보시오.", wander=1.2)
    s.npc("emei_resident6", "아미촌 주민", -60, V, 170.0, C, "resident", "village", "아미 덕에 이 마을이 번창하오.", wander=8.4)
    s.npc("emei_village_patrol", "아미촌 순찰", 60, V, 170.5, M, "patrol", "village", "촌 입구를 살피는 중이오.", route=[[-120, 170.5], [120, 170.5], [120, 165.5], [-120, 165.5]], speed=1.6)
    # 산길
    s.in_hall("p_tea", "emei_path_tea_owner", "죽엽차정 주인", C, "tea_host", "path", "산길에 지친 몸을 차로 달래시오.", slot="back", wander=1.12)
    s.in_hall("p_jeong", "emei_path_jeong_keeper", "운무정 노승", C, "shrine_keeper", "path", "운무정에서 쉬어 가시오.", slot="front", wander=1.0)
    s.npc("emei_guard1", "산문지기", -56, V, 47.6, M, "guard", "path", "아미산에 오신 용무를 밝히시오.", wander=2.24)
    s.npc("emei_guard2", "산문지기", -78.4, V, 47.6, M, "guard", "path", "운무문 안은 허락이 필요하오.", wander=2.24)
    # 외곽 (기존 4 + 새)
    s.in_hall("o_guest", "emei_host", "지객 제자", M, "martial", "outer", "연못가에서 쉬시오.", slot="back", wander=1.12)
    s.in_hall("o_rest", "emei_cook", "소찬당지기", C, "waiter", "outer", "맑은 차와 소찬이오.", slot="back", wander=1.12)
    s.in_hall("o_pharm", "emei_sect_pharmacist", "약방 제자", C, "pharmacist", "outer", "아미의 선단이오.", slot="back", wander=1.12)
    s.in_hall("o_smith", "emei_sect_smith", "은침방 제자", C, "smith", "outer", "아미의 세검을 벼리오.", slot="back", wander=1.12)
    s.in_hall("o_jeong", "emei_ajeong_keeper", "아미정 향도", C, "shrine_keeper", "outer", "연못가 정자에서 향을 사르오.", slot="front", wander=1.0)
    s.in_hall("o_shelter", "emei_bokho_res", "복호방 제자", C, "resident", "outer", "연못의 물을 돌보고 있소.", slot="front", wander=1.0)
    s.in_hall("o_dryhouse", "emei_dryhouse_keeper", "약초건조장 지기", C, "clerk", "outer", "약초를 볕에 말리는 중이오.", slot="back", wander=1.12)
    s.in_hall("o_dorm", "emei_outer_dorm", "아미승방 제자", C, "resident", "outer", "오전 예불을 마치고 돌아왔소.", slot="front", wander=1.0)
    s.in_hall("o_zen", "emei_zen_master", "선정당 스님", M, "martial", "outer", "좌선으로 마음을 맑히시오.", slot="front", wander=1.0)
    s.in_hall("o_sutra", "emei_sutra_keeper", "아미경각 지기", C, "clerk", "outer", "불경과 검보가 함께 있소.", slot="front", wander=1.0)
    s.in_hall("o_tea", "emei_yeonhwa_owner", "연화정 주인", C, "tea_host", "outer", "연꽃 보며 차 드시오.", slot="back", wander=1.12)
    s.in_hall("o_jeong2", "emei_cheongryeon_keeper", "청련정 향도", C, "shrine_keeper", "outer", "청련 향이 연못에 퍼지오.", slot="front", wander=1.0)
    s.in_hall("o_rest", "emei_sosan_guest", "소찬당 손님", M, "martial", "outer", "소찬이 몸에 맑게 스며드오.", slot="front2", wander=1.0)
    s.in_hall("o_pharm", "emei_physic_boy", "약왕당 약동", C, "resident", "outer", "환약을 빚고 있소.", slot="front2", wander=1.0)
    s.in_hall("o_smith", "emei_smith_assist", "은침방 조수", C, "smith", "outer", "바늘을 벼리는 중이오.", slot="front2", wander=1.0)
    s.in_hall("o_guest", "emei_guest_traveler", "객당 나그네", C, "traveler", "outer", "연못에 비친 금정이 참 아름답소.", slot="front2", wander=1.0)
    s.npc("emei_npc1", "연무장 사형", -100.8, V, -11.2, M, "martial", "outer", "아미의 검은 구름을 가릅니다.", wander=7)
    s.npc("emei_arena_spar", "연무장 제자", -86, V, -4, M, "martial", "outer", "아미검을 겨루는 중이오.", wander=5)
    s.npc("emei_pond_herbalist", "연못가 약초꾼", -38, V, 34, C, "porter", "outer", "연잎과 수초로 약을 짓소.", wander=6)
    s.npc("emei_outer_patrol", "연못 순찰 제자", -80, V, 50, M, "patrol", "outer", "연꽃 연못을 도는 중이오.", route=[[-80, 50], [80, 50], [80, -50], [-80, -50]], speed=1.5)
    # core (기존 4 + 새)
    s.in_hall("k_main", "emei_chief_disciple", "수제자", M, "martial", "core", "보현전에서 예를 갖추시오.", slot="front", wander=1.12)
    s.in_hall("k_sutra", "emei_librarian", "장서각지기", C, "clerk", "core", "귀한 비급이오.", slot="front", wander=1.12)
    s.in_hall("k_dharma", "emei_discipline", "계율원 제자", M, "martial", "core", "규율을 지키시오.", slot="front", wander=1.12)
    s.in_hall("k_hwaum", "emei_elder", "아미 장로", M, "martial", "core", "마음이 맑아야 검도 맑다.", slot="front", wander=1.12)
    s.in_hall("k_main", "emei_sect_master", "아미파 장문인", M, "martial", "core", "자비의 마음으로 검을 쥐어라.", slot="front2", wander=0.8)
    s.in_hall("k_sutra", "emei_sutra_copy", "만년장경각 필사생", C, "clerk", "core", "장경을 옮겨 적고 있소.", slot="front2", wander=1.0)
    s.in_hall("k_store", "emei_geumjeong_keeper", "금정각 지기", C, "clerk", "core", "금정의 향과 공양물이 있소.", slot="back", wander=1.12)
    s.in_hall("k_dharma", "emei_dharma_master", "설법당 법사", M, "martial", "core", "법문은 고요한 마음에 스미오.", slot="front2", wander=1.0)
    s.in_hall("k_zen", "emei_zen_elder", "선당 노수", M, "martial", "core", "선정에 들기 전 호흡을 세라.", slot="front", wander=1.0)
    s.in_hall("k_disc1", "emei_disciple_amja", "제자암자 제자", C, "resident", "core", "새벽 예불을 마쳤소.", slot="front", wander=1.0)
    s.in_hall("k_nun", "emei_nun_elder", "여승방 사태", C, "resident", "core", "바늘과 실로 마음을 꿰매오.", slot="front", wander=1.0)
    s.in_hall("k_pharm", "emei_core_pharm", "아미약방 주인", C, "pharmacist", "core", "금정의 영약을 짓소.", slot="back", wander=1.12)
    s.in_hall("k_teahouse", "emei_teahouse_owner", "금정찻집 주인", C, "tea_host", "core", "구름 위에서 차 한 잔 하시오.", slot="back", wander=1.12)
    s.in_hall("k_law", "emei_law_master", "아미집법당 사범", M, "martial", "core", "규율은 자비의 울타리요.", slot="front", wander=1.0)
    s.in_hall("k_guest", "emei_guest_amja", "아미객암 지기", C, "resident", "core", "객암은 조용히 쉬기 좋소.", slot="front", wander=1.0)
    s.in_hall("k_jeong", "emei_jeong_keeper", "금정향당 향도", C, "shrine_keeper", "core", "금정의 정기로 향을 올리오.", slot="front", wander=1.0)
    s.in_hall("v_house2", "emei_jabi_keeper", "자비당 지기", C, "resident", "village", "자비당은 산 아래 나그네를 돕는 곳이오.", slot="front", wander=1.0)
    s.npc("emei_inner_guard", "내문지기", 9.52, CY, -100.8, M, "guard", "outer", "본문 제자만 드시오.", wander=2.24)
    s.npc("emei_inner_guard2", "내문지기", -9.52, CY, -100.8, M, "guard", "outer", "향을 올리러 오셨소?", wander=2.24)
    s.npc("emei_k_patrol", "금정 순찰 제자", -20, CY, -132, M, "patrol", "core", "보현전 앞을 도는 중이오.", route=[[-20, -128], [20, -128], [20, -148], [-20, -148]], speed=1.3)
    s.npc("emei_k_spar", "금정 검수련생", 0, CY, -128, M, "martial", "core", "금정검의 초식을 익히고 있소.", wander=5)

    # ---------- 소품 ----------
    for key, h in s.hall_by_key.items():
        rot = h.get("rotationY", 0.0)
        c, sn = round(math.cos(rot)), round(math.sin(rot))
        for side in (-1, 1):
            lx, lz = side * (h["w"] / 2 + 0.9), h["d"] / 2 + 1.15
            s.prop("lantern", h["x"] + lx * c + lz * sn, h["z"] - lx * sn + lz * c, h["baseY"], color=0xe8a05a)
    # 연못 배·연등
    for z in (-5.6, -56, 40, 8):
        s.prop("boat", 0, z, V)
    for z in (-64, -46, -24, 28, 42):
        for x in (-18, 18):
            s.prop("lantern", x, z, V, color=0xe8a05a)
    # 마을
    for x, z in [(-126, 157.2), (-92, 157.2), (-58, 157.2), (58, 157.2), (92, 157.2), (125, 157.2)]:
        s.prop("lantern", x, z, V, color=0xe8a05a)
    for x, z in [(-126, 178.8), (-92, 178.8), (-58, 178.8), (58, 178.8), (92, 178.8), (126, 178.8)]:
        s.prop("lantern", x, z, V, color=0xe8a05a)
    for x, z in [(-12, 154.8), (12, 154.8), (-12, 181.2), (12, 181.2), (-153.5, 168), (153.5, 168)]:
        s.prop("banner", x, z, V, color=0x7a8a5a)
    s.prop("well", -48, 212, V); s.prop("well", 42, 214, V)
    s.prop("cart", -92, 154.8, V); s.prop("cart", 58, 181.0, V); s.prop("cart", -130, 181.4, V)
    for x, z in [(-83.5, 155.0), (-86, 155.6), (83.5, 155.0), (-83.5, 180.4), (83.5, 180.4), (-120, 181.4), (120, 154.8)]:
        s.prop("jar", x, z, V)
    for x, z in [(-120, 155.2), (120, 181.4), (-50.5, 181.6), (50.5, 155.2), (66, 155.0)]:
        s.prop("crate", x, z, V)
    for x, z in [(30, 207), (34, 210), (38, 206), (42, 211), (46, 208), (50, 213), (54, 207), (58, 210),
                 (36, 216), (44, 205), (-30, 208), (-26, 210), (-34, 212), (-40, 206)]:
        s.prop("herb", x, z, V, color=0x5a9a4a)
    # 산길
    for x, z in [(-9.5, 70), (9.5, 70), (-9.5, 92), (9.5, 92), (-9.5, 114), (9.5, 114)]:
        s.prop("lantern", x, z, V, color=0xe8a05a)
    s.prop("incense", -32, 93.2, V, scale=0.9); s.prop("incense", 26.4, 106, V, scale=0.9)
    # 연못 정원 장독대·향로·석탑
    for x, z in [(-44, 34), (-42, 36.5), (-46, 36), (-48, 39.5), (44, 36), (46, 38.5), (50, 36.5)]:
        s.prop("jar", x, z, V)
    s.prop("incense", -132, 6.2, V, scale=1.0); s.prop("incense", 48, 38.4, V, scale=0.9)
    for x, z, sc in [(-112, -70, 1.1), (112, -70, 1.1), (-112, 52, 1.0), (112, 52, 1.0), (-52, -64, 0.9), (52, -64, 0.9)]:
        s.prop("pagoda", x, z, V, scale=sc, color=0x9a9488)
    for x, z in [(-99, -20), (-99, 2), (-91, -8), (-91, 6), (-103, -4), (-95, -14)]:
        s.prop("dummy", x, z, V, scale=1.0)
    for x, z in [(-108, -29.5), (-80, -29.5), (-108, 6.5), (-80, 6.5)]:
        s.prop("banner", x, z, V, color=0x7a8a5a)
    # 핵심 테라스
    s.prop("incense", 0, -151.5, CY, scale=1.2); s.prop("incense", 28, -101.4, CY, scale=0.9)
    for x, z in [(-12, -150), (12, -150), (-12, -101), (12, -101), (-45, -169), (45, -169)]:
        s.prop("banner", x, z, CY, color=0xe8a05a)
    for x, z, sc in [(-124, -160, 1.2), (124, -160, 1.2), (-90, -166, 1.0), (90, -166, 1.0), (-55, -128, 0.9), (55, -128, 0.9)]:
        s.prop("pagoda", x, z, CY, scale=sc, color=0x9a9488)
    s.prop("well", -100, -126, CY)
    for x, z in [(-98, -158), (-96, -155), (-103, -156), (98, -158), (96, -155)]:
        s.prop("jar", x, z, CY)
    for i in range(12):
        s.prop("herb", -50 + i * 1.7, -163 - (i % 3) * 1.5, CY, color=0x5a9a4a)
    for i in range(8):
        s.prop("herb", 90 + (i % 4) * 1.7, -128 - (i // 4) * 3, CY, color=0x5a9a4a)
    # 산포
    s.scatter(V, (-198, 198, 125, 226), [("tree", 30, {"color": 0xd98aa8}), ("bamboo", 26, {}), ("pine", 20, {}),
                                           ("rock", 8, {"scale": 0.8}), ("herb", 14, {"color": 0x5a9a4a})], 20)
    s.scatter(V, (-90, 90, 64, 122), [("bamboo", 34, {}), ("tree", 22, {"color": 0xd98aa8}), ("pine", 16, {}),
                                       ("herb", 14, {"color": 0x5a9a4a})], 12)
    s.scatter(V, (-150, -60, 64, 122), [("bamboo", 30, {}), ("tree", 20, {"color": 0xd98aa8}), ("pine", 20, {}),
                                         ("rock", 10, {"scale": 0.9})], 12)
    s.scatter(V, (60, 150, 64, 122), [("bamboo", 30, {}), ("tree", 20, {"color": 0xd98aa8}), ("pine", 20, {}),
                                       ("rock", 10, {"scale": 0.9})], 6)
    s.scatter(V, (-150, 150, -92, 62), [("bamboo", 34, {}), ("tree", 24, {"color": 0xd98aa8}), ("pine", 22, {}),
                                         ("rock", 10, {"scale": 0.8}), ("herb", 14, {"color": 0x5a9a4a})], 28)
    s.scatter(CY, (-130, 130, -187, -93), [("bamboo", 28, {}), ("pine", 34, {}), ("tree", 18, {"color": 0xd98aa8}),
                                            ("rock", 12, {"scale": 0.9}), ("herb", 14, {"color": 0x5a9a4a})], 23)
    return s


BUILDERS = {"huashan": build_huashan, "wudang": build_wudang, "emei": build_emei}


def main():
    args = sys.argv[1:]
    only = None
    if "--only" in args:
        only = args[args.index("--only") + 1].split(",")
    dry = "--dry" in args
    force = "--force" in args
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)
    idx = {l["id"]: i for i, l in enumerate(data["layouts"])}
    out = {}
    any_problem = False
    for sid, fn in BUILDERS.items():
        if only and sid not in only:
            continue
        s = fn(data["layouts"][idx[sid]])
        probs = s.validate()
        st = s.stats()
        print(f"[{sid}] halls={st['halls']} named={st['named']} closed={st['closed']} "
              f"avg={st['avg_w']}x{st['avg_d']} props={st['props']} npcs={st['npcs']} "
              f"elements={st['elements']} roads={st['roads']}")
        if probs:
            any_problem = True
            print(f"  !! 문제 {len(probs)}건:")
            for p in probs[:80]:
                print("   -", p)
            if len(probs) > 80:
                print(f"   ... 외 {len(probs) - 80}건")
        out[sid] = s
    if any_problem and not force:
        sys.exit(1)
    if dry:
        print("dry run: 파일을 쓰지 않음")
        return
    for sid, s in out.items():
        data["layouts"][idx[sid]] = s.build_dict()
    with open(PATH, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
    print("wrote", PATH)


if __name__ == "__main__":
    main()
