#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""거점 생활키트 2차(소림·항주: 매화장·궁도 사대 + 석비림·기원 사당) 레이아웃 패치 — 멱등(idempotent).

2026-12-29 사용자 승인 [#1482]:
"좋아, 1~5번 키트를 소림·항주에 두 차례로 나눠 다 넣어 줘!
 먼저 1·2·3번부터 만들고 배포·스크린샷 검증한 뒤 4·5번까지 이어서 진행해 줘!"

data/hub-layouts.json 에 아래를 얹는다 (여러 번 실행해도 같은 결과):
  · shaolin  — 소림 매화장(plum_archery) (134,-23) / 소림 석비림(stele_shrine) (-55,-23) + NPC 5명
  · hangzhou — 항주 궁도·매화장(plum_archery) (-131,-18) / 서호 기원사(stele_shrine) (-217,-227) + NPC 5명

1차 스크립트(apply-courtyard-kits-batch1.py)와 독립: 이 스크립트는 kit 가
plum_archery · stele_shrine 인 courtyard 요소와 자기 NPC id 만 걷어내고 다시 얹는다.
생성기(gen-shaolin.py · gen-hangzhou.mjs)는 1차 패치 **뒤에** 이 패치를 부른다.

실행:  python3 tools/apply-courtyard-kits-batch2.py  →  node tools/embed-hub-layouts.mjs
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = ROOT / "data" / "hub-layouts.json"

BATCH2_KITS = ("plum_archery", "stele_shrine")

# ── 소림: 동쪽 외원 매화장(134,-23) · 서쪽 탑림 곁 석비림(-55,-23) ────────
SHAOLIN_COURTYARDS = [
    {
        "kind": "courtyard", "kit": "plum_archery", "style": "shaolin", "name": "소림 매화장",
        "x": 134, "z": -23, "w": 16, "d": 14, "zone": "outer",
        "paths": [{"x": 134, "z": -12.7, "w": 14.0, "d": 3.0}],
    },
    {
        "kind": "courtyard", "kit": "stele_shrine", "style": "shaolin", "name": "소림 석비림",
        "x": -55, "z": -23, "w": 16, "d": 14, "zone": "outer",
        "paths": [{"x": -55, "z": -12.7, "w": 4.0, "d": 3.0}],
    },
]

SHAOLIN_NPCS = [
    # 소림 매화장 (도착 표석 곁 사범 · 기둥 사이 수련승 · 사대 연습승)
    dict(id="shaolin_plum_master", name="매화장 사범", x=129.1, z=-17.1, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="plum_master", color=0xc9b896, wanderRadius=0.5,
         line="매화장 기둥은 도약으로만 밟는 법이오. 시발점에서 한 번 완주해 보겠소?"),
    dict(id="shaolin_plum_disciple", name="매화장 수련승", x=137.0, z=-18.2, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="archery_disciple", color=0xc9b896, wanderRadius=0.6,
         line="기둥 사이를 뛰어 건널 때 허리를 한 번 접어야 한소. 같이 해 보시겠소?"),
    dict(id="shaolin_plum_archer", name="사대 연습승", x=138.6, z=-19.6, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="archery_disciple", color=0xc9b896, wanderRadius=0.5,
         line="사대 난간 너머 과녁 셋이오. 화살 세 대로 오늘 점수를 겨뤄 보겠소?"),
    # 소림 석비림 (석비 지킴이 노승 · 참배 승려)
    dict(id="shaolin_stele_keeper", name="석비 지킴이", x=-57.8, z=-25.6, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="stele_keeper", color=0xc9b896, wanderRadius=0.5,
         line="이 비림의 돌들은 오래된 강호의 길을 품고 있소. 주석비 앞에서 잠시 마음을 가라앉히시오."),
    dict(id="shaolin_stele_pilgrim", name="참배 승려", x=-51.6, z=-21.4, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="pilgrim", color=0xc9b896, wanderRadius=0.5,
         line="향 한 줄 올리면 마음이 가벼워지오. 소박한 향은 거저니 한 번 피워 보시오."),
]

# ── 항주: 시전 서편 궁도·매화장(-131,-18) · 관아 거리 서편 서호 기원사(-217,-227)
HANGZHOU_COURTYARDS = [
    {
        "kind": "courtyard", "kit": "plum_archery", "style": "jiangnan", "name": "항주 궁도·매화장",
        "x": -131, "z": -18, "w": 16, "d": 14, "zone": "border",
        "paths": [{"x": -131, "z": -29.0, "w": 3.4, "d": 3.6}, {"x": -144.7, "z": -18, "w": 7.4, "d": 3.0}],
    },
    {
        "kind": "courtyard", "kit": "stele_shrine", "style": "jiangnan", "name": "서호 기원사",
        "x": -217, "z": -227, "w": 16, "d": 14, "zone": "orthodox",
        "paths": [{"x": -217, "z": -216.8, "w": 3.4, "d": 2.4}],
    },
]

HANGZHOU_NPCS = [
    # 항주 궁도·매화장
    dict(id="hz_plum_master", name="궁도 사범", x=-135.9, z=-12.1, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="archery_master", color=0xc8d0d8, wanderRadius=0.5,
         line="항주 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
    dict(id="hz_plum_disciple", name="사대 제자", x=-128.0, z=-13.2, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="archery_disciple", color=0xa98a64, wanderRadius=0.6,
         line="매화장 기둥 여덟 개, 다섯 번째에야 건넜소. 사부님 기록이 도무지 넘어지지 않더군요."),
    dict(id="hz_plum_idler", name="구경꾼", x=-131.6, z=-12.8, y=0, role="commoner", job="traveler",
         zone="border", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.7,
         line="사대에서 화살 날아가는 걸 보면 속이 시원하지요. 오늘은 누가 제일 잘 쏘려나?"),
    # 서호 기원사
    dict(id="hz_stele_keeper", name="기원사 지기", x=-219.8, z=-229.6, y=0, role="commoner", job="resident",
         zone="orthodox", courtyardRole="stele_keeper", color=0xc8d0d8, wanderRadius=0.5,
         line="서호 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
    dict(id="hz_stele_pilgrim", name="기원객", x=-213.6, z=-225.4, y=0, role="commoner", job="resident",
         zone="orthodox", courtyardRole="pilgrim", color=0xa98a64, wanderRadius=0.5,
         line="해 질 녘 주석비 앞에서 기원하는 게 제 하루의 마무리요. 함께 향 피우시겠소?"),
]


def layout_by_id(layout, hub_id):
    for l in layout:
        if l["id"] == hub_id:
            return l
    raise SystemExit(f"layout {hub_id} 없음")


def apply_courtyards(lay, courtyards, roster):
    """kit 이 plum_archery·stele_shrine 인 courtyard 와 같은 id NPC 만 걷어내고 새로 얹는다 (멱등)."""
    lay["elements"] = [e for e in lay["elements"]
                       if not (e.get("kind") == "courtyard" and e.get("kit") in BATCH2_KITS)]
    lay["elements"].extend(dict(c) for c in courtyards)
    ids = {n["id"] for n in roster}
    lay["npcs"] = [n for n in lay["npcs"] if n["id"] not in ids] + [dict(n) for n in roster]


def apply(path=PATH):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    layout = data["layouts"]
    sh = layout_by_id(layout, "shaolin")
    hz = layout_by_id(layout, "hangzhou")
    apply_courtyards(sh, SHAOLIN_COURTYARDS, SHAOLIN_NPCS)
    apply_courtyards(hz, HANGZHOU_COURTYARDS, HANGZHOU_NPCS)
    out = json.dumps(data, indent=1, ensure_ascii=False) + "\n"
    Path(path).write_text(out, encoding="utf-8")
    print(f"courtyard batch2 적용 완료: shaolin +{len(SHAOLIN_COURTYARDS)}키트/+{len(SHAOLIN_NPCS)}명, "
          f"hangzhou +{len(HANGZHOU_COURTYARDS)}키트/+{len(HANGZHOU_NPCS)}명 → {path}")


if __name__ == "__main__":
    apply()
