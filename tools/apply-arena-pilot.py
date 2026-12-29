#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""연무대·초반 콘텐츠 파일럿(소림·항주) 레이아웃 패치 — 멱등(idempotent).

2026-12-29 사용자 승인 [#1364]: "연무대 콘텐츠 파일럿 먼저 진행하고, 그리고 자주
등장하는 하북팽가 이런것도 많이 조사해서 나중에 추가되면좋겠어"

data/hub-layouts.json 에 아래를 얹는다 (여러 번 실행해도 같은 결과):
  · shaolin  — `소림 연무대` arena 요소(stage 설정) at (40, 27) 26×28, 주변 NPC 8명
              (+ 숭산객잔 소문객 1명), 방해되는 나무 한 그루 이동, 순찰 무승 동선 우회
  · hangzhou — `항주 비무장` arena 요소 at (-30, -181) 26×28 (옛 (0,-207.2) 평평한
              연무장 요소는 새 무대로 대체), 비무장 주변 NPC 16명, 빈 열린 건물
              4채(서호다루·한림서원·항주무관·백련주막) 채우기, 여행객·승려 동선 우회

실행:  python3 tools/apply-arena-pilot.py  →  node tools/embed-hub-layouts.mjs
(gen-shaolin.py 를 다시 돌리면 이 패치를 다시 실행해야 한다.)
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = ROOT / "data" / "hub-layouts.json"

# ── 소림: 연무대 + 주변 승려들 ───────────────────────────────────────
SHAOLIN_ARENA = {
    "kind": "arena", "x": 40, "z": 27, "w": 26, "d": 26, "zone": "outer",
    "stage": {"style": "shaolin", "w": 14, "d": 12, "h": 0.5, "steps": ["south", "north"]},
}
SHAOLIN_NPCS = [
    dict(id="shaolin_arena_master", name="연무대 사범", x=50.2, z=35.2, y=0, role="martial", job="martial",
         zone="outer", arenaRole="spar_master", color=0xd9c9a4, wanderRadius=0.6,
         line="죽이지 않는 점검 대련이오. 실력을 보여 주시오."),
    dict(id="shaolin_arena_attendant", name="연무대 시자", x=35.7, z=38.2, y=0, role="commoner", job="martial",
         zone="outer", color=0xc9b896, wanderRadius=0.7,
         line="연무대는 계단으로 올라가시오. 목인항은 저 서쪽이오."),
    dict(id="shaolin_arena_rumor_monk", name="소문승", x=33.2, z=37.2, y=0, role="commoner", job="martial",
         zone="outer", arenaRole="rumor", color=0xc9b896, wanderRadius=0.7,
         line="…연무대 소문이 궁금하시오?"),
    dict(id="shaolin_arena_watcher", name="구경 나온 승려", x=49.7, z=25.2, y=0, role="commoner", job="martial",
         zone="outer", arenaRole="rumor", color=0xc9b896, wanderRadius=0.8,
         line="오늘 비무는 볼만하겠군."),
    dict(id="shaolin_arena_trainee1", name="목인 연습승", x=30.7, z=27.2, y=0, role="martial", job="martial",
         zone="outer", color=0xd9c9a4, wanderRadius=0.6,
         line="목인항에서 기본기를 닦는 중이오."),
    dict(id="shaolin_arena_trainee2", name="장권 수련승", x=30.2, z=30.2, y=0, role="martial", job="martial",
         zone="outer", color=0xd9c9a4, wanderRadius=0.6,
         line="나한권은 발부터 배우는 법이라오."),
    dict(id="shaolin_arena_spectator1", name="차양 아래 구경승", x=35.7, z=18.7, y=0, role="commoner", job="martial",
         zone="outer", color=0xc9b896, wanderRadius=0.8,
         line="차양 그늘이 시원하오."),
    dict(id="shaolin_arena_spectator2", name="비무 구경꾼", x=44.7, z=18.7, y=0, role="commoner", job="martial",
         zone="outer", color=0xc9b896, wanderRadius=0.8,
         line="연무대에서 한 판 크게 붙는다던데요."),
    dict(id="shaolin_inn_rumor", name="객잔 소문객", x=-46.9, z=154.3, y=0, role="commoner", job="traveler",
         zone="village", arenaRole="rumor", color=0xa98a64, wanderRadius=0.6,
         line="숭산객잔에 소문이 다 모이오."),
]
SHAOLIN_TREE_FROM = (46, 20)
SHAOLIN_TREE_TO = (58.4, 17.2)

# ── 항주: 비무장 + 주변 군중 ─────────────────────────────────────────
HANGZHOU_ARENA = {
    "kind": "arena", "x": -30, "z": -181, "w": 26, "d": 28, "zone": "orthodox",
    "stage": {"style": "jiangnan", "w": 14, "d": 12, "h": 0.5, "steps": ["south", "north"]},
}
HANGZHOU_OLD_ARENA_CENTER = (0, -207.2)
HANGZHOU_NPCS = [
    dict(id="hz_arena_master", name="비무 심판", x=-19.8, z=-173.3, y=0, role="martial", job="patrol",
         zone="orthodox", arenaRole="spar_master", color=0xc8d0d8, wanderRadius=0.6,
         line="항주 비무장의 심판이오. 죽이지 않는 점검 대련이오—한 수 겨뤄 보겠소?"),
    dict(id="hz_arena_herald", name="비무장 집전", x=-39.8, z=-172.8, y=0, role="martial", job="patrol",
         zone="orthodox", arenaRole="rumor", color=0xc8d0d8, wanderRadius=0.6,
         line="이번 비무는 공정하게! 승자에게는 은화와 패가 있소."),
    dict(id="hz_arena_guard_a", name="비무장 경비", x=-18.8, z=-170.3, y=0, role="martial", job="guard",
         zone="orthodox", color=0xb8a890, wanderRadius=0.7,
         line="비무장에서는 칼을 함부로 빼지 마시오."),
    dict(id="hz_arena_guard_b", name="비무장 경비", x=-18.8, z=-188.8, y=0, role="martial", job="guard",
         zone="orthodox", color=0xb8a890, wanderRadius=0.7,
         line="소란은 곧장 관아로 알린다."),
    dict(id="hz_arena_vendor", name="병기 좌판 주인", x=-21.3, z=-179.8, y=0, role="commoner", job="merchant",
         zone="orthodox", color=0xa98a64, wanderRadius=0.6,
         line="창·검·도, 다 있습니다. 비무 전에 손을 보시겠소?"),
    dict(id="hz_arena_tea_aunt", name="차 좌판 할머니", x=-19.3, z=-167.8, y=0, role="commoner", job="merchant",
         zone="orthodox", color=0xa98a64, wanderRadius=0.6,
         line="아이고, 비무 보시고 차 한 잔 드시고 가시오."),
    dict(id="hz_arena_spectator_a", name="구경 나온 장사꾼", x=-34.8, z=-189.8, y=0, role="commoner", job="merchant",
         zone="orthodox", color=0xa98a64, wanderRadius=0.8,
         line="장사 접고 구경 왔소. 오늘 붙는 판이 크다던데."),
    dict(id="hz_arena_spectator_b", name="연무 구경꾼", x=-24.8, z=-189.8, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=0.8,
         line="저 계단으로 올라가 심판과 겨룰 수 있대요."),
    dict(id="hz_arena_spectator_c", name="강호 구경꾼", x=-20.3, z=-183.8, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=0.8,
         line="강호의 고수도 가끔 이 무대에 오른다오."),
    dict(id="hz_arena_spectator_d", name="비무 구경하는 아낙", x=-39.8, z=-180.8, y=0, role="commoner", job="merchant",
         zone="orthodox", color=0xa98a64, wanderRadius=0.8,
         line="아범이 비무 보러 오라 해서 왔지요."),
    dict(id="hz_arena_swordsman_a", name="유랑 검객", x=-39.8, z=-177.8, y=0, role="martial", job="martial",
         zone="orthodox", color=0x9aa4b0, wanderRadius=0.8,
         line="길을 가다 비무장이 보이면 그냥 지나칠 수 없지."),
    dict(id="hz_arena_swordsman_b", name="강남 비검", x=-38.8, z=-185.3, y=0, role="martial", job="martial",
         zone="orthodox", color=0x9aa4b0, wanderRadius=0.8,
         line="검은 빠르되, 마음은 느리게."),
    dict(id="hz_arena_disciple_a", name="비무장 수련생", x=-17.8, z=-176.3, y=0, role="martial", job="martial",
         zone="orthodox", color=0x9aa4b0, wanderRadius=0.8,
         line="매일 아침 목인항에서 팔을 풀지요."),
    dict(id="hz_arena_disciple_b", name="항주 제자", x=-38.8, z=-182.8, y=0, role="martial", job="martial",
         zone="orthodox", color=0x9aa4b0, wanderRadius=0.8,
         line="심판에게 한 수 배우러 왔소."),
    dict(id="hz_arena_rumor", name="소문 모으는 객", x=-17.8, z=-172.3, y=0, role="commoner", job="traveler",
         zone="orthodox", arenaRole="rumor", color=0xa98a64, wanderRadius=0.7,
         line="항주 소문은 내가 제일 빠르오."),
    dict(id="hz_arena_beggar", name="개방 소식꾼", x=-35.4, z=-193.6, y=0, role="beggar", job="beggar",
         zone="orthodox", arenaRole="rumor", color=0x7a6a54, wanderRadius=0.8,
         line="헤헤, 한 푼만 주시오. 소문도 팔지요."),
    # 빈 열린 건물 채우기 ① 서호다루(다관)
    dict(id="hz_daru_host", name="서호다루 주인", x=-52.38, z=-181.16, y=0, role="commoner", job="tea_host",
         zone="orthodox", color=0xa98a64, wanderRadius=1.0,
         line="서호의 물빛을 담은 차요. 한 잔 어떻소?"),
    dict(id="hz_daru_rumor", name="서호다루 이야기꾼", x=-56.88, z=-181.16, y=0, role="commoner", job="traveler",
         zone="orthodox", arenaRole="rumor", color=0xa98a64, wanderRadius=1.0,
         line="차 한 잔에 소문 한 보따리—오늘도 좋은 얘기가 있소."),
    dict(id="hz_daru_guest", name="차 마시는 선비", x=-49.88, z=-181.16, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=0.9,
         line="차 향이 좋군. 서호다루가 다시 열려 다행이오."),
    # ② 한림서원
    dict(id="hz_hallim_principal", name="한림서원 산장", x=-106.4, z=-244.8, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=1.2,
         line="서원에 온 것을 환영하오. 책은 조용히 보시오."),
    dict(id="hz_hallim_student", name="서원 학동", x=-106.4, z=-240.2, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=1.0,
         line="붓을 잡는 것도 무공처럼 기본이 중요하다잖아요."),
    dict(id="hz_hallim_scholar", name="경전 읽는 서생", x=-106.4, z=-237.4, y=0, role="commoner", job="traveler",
         zone="orthodox", color=0xa98a64, wanderRadius=0.9,
         line="…음, 잠시만. 이 구절이 참 묘하군."),
    # ③ 항주무관
    dict(id="hz_wuguan_master", name="항주 무관", x=106.4, z=-244.2, y=0, role="martial", job="officer",
         zone="orthodox", color=0xb8a890, wanderRadius=1.2,
         line="관아 거리의 치안은 이 무관이 맡고 있소."),
    dict(id="hz_wuguan_clerk", name="무관 서리", x=106.4, z=-240.0, y=0, role="commoner", job="clerk",
         zone="orthodox", color=0xa98a64, wanderRadius=1.0,
         line="문서는 반듯하게. 무관님께는 차례로."),
    # ④ 백련주막 (주인 hz_owner13 옆에 점소이·손님)
    dict(id="hz_baekryun_waiter", name="백련주막 점소이", x=-23.12, z=-148.4, y=0, role="commoner", job="waiter",
         zone="border", color=0xa98a64, wanderRadius=1.2,
         line="어서 오시오! 술도 방도 있소."),
    dict(id="hz_baekryun_guest", name="백련주막 손님", x=-26.72, z=-148.4, y=0, role="martial", job="traveler",
         zone="border", color=0x9aa4b0, wanderRadius=1.0,
         line="비무장에서 한 판 붙고 한 잔 하는 게 남자의 로망이지."),
]

# ── 동선 우회: 새 연무대 마당을 지나던 NPC 일과 길 ─────────────────
ROUTE_PATCHES = {
    "shaolin_patrol1": [[-40, 38], [25, 38], [25, 8], [58, 8], [58, -44], [-40, -44]],
    "hz_traveler1": [[0, 336], [-13.0, 248.71], [-16.0, 244.71], [-16.0, 221.71], [-10.0, 110.71],
                     [-9.0, -228.29], [-20.0, -240.29], [-20.0, -277.29], [0.43, -277.29], [-20.0, -277.29],
                     [-20.0, -240.29], [-14.3, -238.0], [-14.3, -168.0], [-9.0, -163.29],
                     [-14.0, 222.71], [-16.0, 225.71], [-16.0, 246.71], [-13.0, 250.71]],
    "hz_monk": [[-156.8, -291.2], [-156.8, -207.2], [0, -207.2], [0, -123.2], [-8.8, -164.2],
                [-14.6, -170.0], [-14.6, -200.0], [-36.0, -207.2], [-89.8, -240.0], [-89.8, -249.2],
                [-89.8, -252.2]],
}


def arena_by_id(layout, hub_id):
    for i, l in enumerate(layout):
        if l["id"] == hub_id:
            return l
    raise SystemExit(f"layout {hub_id} 없음")


def upsert_npcs(lay, roster):
    ids = {n["id"] for n in roster}
    lay["npcs"] = [n for n in lay["npcs"] if n["id"] not in ids] + [dict(n) for n in roster]


def apply(path=PATH):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    layout = data["layouts"]

    # ── 소림 ──────────────────────────────────────────────────────
    sh = arena_by_id(layout, "shaolin")
    sh["elements"] = [e for e in sh["elements"] if not (e["kind"] == "arena" and e.get("stage"))]
    sh["elements"].append(dict(SHAOLIN_ARENA))
    upsert_npcs(sh, SHAOLIN_NPCS)
    # 마당 한가운데 걸리던 나무 한 그루를 연무대 옆으로 옮긴다
    moved = False
    for p in sh.get("props", []):
        if p["kind"] == "tree" and abs(p["x"] - SHAOLIN_TREE_FROM[0]) < 0.1 and abs(p["z"] - SHAOLIN_TREE_FROM[1]) < 0.1:
            p["x"], p["z"] = SHAOLIN_TREE_TO
            moved = True
    if not moved:
        print("  (참고) 소림 나무 이미 이동됨/없음")

    # ── 항주 ──────────────────────────────────────────────────────
    hz = arena_by_id(layout, "hangzhou")
    # 옛 평평한 연무장 요소(대로 한복판)는 새 비무장으로 대체한다
    hz["elements"] = [e for e in hz["elements"]
                      if not (e["kind"] == "arena" and (
                          e.get("stage") or (abs(e["x"] - HANGZHOU_OLD_ARENA_CENTER[0]) < 0.1 and
                                             abs(e["z"] - HANGZHOU_OLD_ARENA_CENTER[1]) < 0.1)))]
    hz["elements"].append(dict(HANGZHOU_ARENA))
    upsert_npcs(hz, HANGZHOU_NPCS)

    # ── 동선 패치 ────────────────────────────────────────────────
    for lay in (sh, hz):
        for n in lay["npcs"]:
            if n["id"] in ROUTE_PATCHES and n.get("route"):
                n["route"] = [list(pt) for pt in ROUTE_PATCHES[n["id"]]]

    out = json.dumps(data, indent=1, ensure_ascii=False) + "\n"
    Path(path).write_text(out, encoding="utf-8")
    print(f"arena pilot 적용 완료: shaolin arena +{len(SHAOLIN_NPCS)}명, hangzhou arena +{len(HANGZHOU_NPCS)}명 → {path}")


if __name__ == "__main__":
    apply()
