#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""거점 생활키트 1차(소림·항주: 약초원·다관·저잣거리) 레이아웃 패치 — 멱등(idempotent).

2026-12-29 사용자 승인 [#1482]:
"좋아, 1~5번 키트를 소림·항주에 두 차례로 나눠 다 넣어 줘!
 먼저 1·2·3번부터 만들고 배포·스크린샷 검증한 뒤 4·5번까지 이어서 진행해 줘!"

data/hub-layouts.json 에 아래를 얹는다 (여러 번 실행해도 같은 결과):
  · shaolin  — 소림 본초원(약초원) (42,-57) / 소림 다선정(다관·바둑 정자) (-44,-65)
              / 산문 앞 공양·장터(저잣거리) (52,110) + 생활 NPC 9명 + 돌길 연결 3
  · hangzhou — 항주 약재 마당(약초원) (44,-19) / 서호 노천 다관(다관·바둑 정자) (43,-181)
              / 항주 저잣거리(저잣거리) (118,-18.5) + 생활 NPC 12명 + 돌길 연결 6

실행:  python3 tools/apply-courtyard-kits-batch1.py  →  node tools/embed-hub-layouts.mjs
(gen-shaolin.py · gen-hangzhou.mjs 를 다시 돌리면 이 패치도 자동으로 다시 실행된다.)
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = ROOT / "data" / "hub-layouts.json"

# ── 소림: 초석(약초원) · 다선정(다관) · 산문 앞 장터 ───────────────────
SHAOLIN_COURTYARDS = [
    {
        "kind": "courtyard", "kit": "herb_garden", "style": "shaolin", "name": "소림 본초원",
        "x": 42, "z": -57, "w": 16, "d": 14, "zone": "outer",
        "paths": [{"x": 22.9, "z": -57.5, "w": 18.2, "d": 3.0}],
    },
    {
        "kind": "courtyard", "kit": "tea_pavilion", "style": "shaolin", "name": "소림 다선정",
        "x": -44, "z": -65, "w": 16, "d": 14, "zone": "outer",
        "paths": [{"x": -22.6, "z": -65, "w": 22.8, "d": 3.0}],
    },
    {
        "kind": "courtyard", "kit": "market_plaza", "style": "shaolin", "name": "산문 앞 공양·장터",
        "x": 52, "z": 110, "w": 16, "d": 14, "zone": "path",
        "paths": [{"x": 26.6, "z": 110.4, "w": 30.8, "d": 2.4}],
    },
]

SHAOLIN_NPCS = [
    # 초석 약초원
    dict(id="shaolin_herbgarden_monk", name="본초원 약초승", x=44.4, z=-59.0, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="herb_keeper", color=0xc9b896, wanderRadius=0.6,
         line="약사전 곁 본초원이오. 약초를 캐 연단로에 달이면 금창약·회기단이 되지요."),
    # 다선정(다관·바둑 정자)
    dict(id="shaolin_teapav_master", name="다선정 차승", x=-44.6, z=-64.2, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="tea_master", color=0xc9b896, wanderRadius=0.5,
         line="차 향으로 마음을 가라앉히시오. 계곡물로 우린 차 한 잔 어때요?"),
    dict(id="shaolin_teapav_gomaster", name="바둑 노승", x=-41.2, z=-64.1, y=0, role="commoner", job="resident",
         zone="outer", courtyardRole="go_master", color=0xc9b896, wanderRadius=0.5,
         line="한 수 놓고 가시겠소? 바둑은 산문 안에서도 강호를 닮았지요."),
    # 산문 앞 공양·장터
    dict(id="shaolin_market_bun", name="공양 만두 장수", x=54.5, z=105.8, y=0, role="commoner", job="resident",
         zone="path", courtyardRole="food_vendor", color=0xa98a64, wanderRadius=0.5,
         line="갓 쪄 낸 공양 만두요. 한 접시 어떻소?"),
    dict(id="shaolin_market_incense", name="향·염주 좌판 주인", x=54.5, z=110.8, y=0, role="commoner", job="resident",
         zone="path", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.5,
         line="향과 염주, 참배 가는 이에게 빠질 수 없지요."),
    dict(id="shaolin_market_sandals", name="짚신 장수", x=49.5, z=105.8, y=0, role="commoner", job="resident",
         zone="path", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.5,
         line="짚신 한 켤레면 숭산 길도 걱정없소."),
    dict(id="shaolin_market_talisman", name="부적·잔편 노인", x=49.5, z=110.8, y=0, role="commoner", job="resident",
         zone="path", courtyardRole="curio_vendor", color=0xa98a64, wanderRadius=0.5,
         line="부적 한 장, 잔편 한 조각… 운이 트일지도 모르지요."),
    dict(id="shaolin_market_pilgrim", name="순례객", x=52.2, z=112.9, y=0, role="commoner", job="traveler",
         zone="path", courtyardRole="rumor", color=0xa98a64, wanderRadius=0.8,
         line="산문 앞 장터라니, 참배 오는 길에 좋은 구경이오."),
    dict(id="shaolin_market_pilgrim2", name="산문 장꾼", x=51.4, z=107.8, y=0, role="commoner", job="traveler",
         zone="path", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.8,
         line="공양 만두 냄새에 발이 절로 멈추오."),
]

# ── 항주: 약재 마당(약초원) · 서호 노천 다관(다관) · 항주 저잣거리 ──────
HANGZHOU_COURTYARDS = [
    {
        "kind": "courtyard", "kit": "herb_garden", "style": "jiangnan", "name": "항주 약재 마당",
        "x": 44, "z": -19, "w": 16, "d": 14, "zone": "border",
        "paths": [{"x": 22.6, "z": -22, "w": 22.8, "d": 3.0}, {"x": 44, "z": -29.4, "w": 3.0, "d": 2.8}],
    },
    {
        "kind": "courtyard", "kit": "tea_pavilion", "style": "jiangnan", "name": "서호 노천 다관",
        "x": 43, "z": -181, "w": 16, "d": 14, "zone": "orthodox",
        "paths": [{"x": 22.1, "z": -181, "w": 21.8, "d": 3.0}, {"x": -12.1, "z": -181, "w": 1.8, "d": 3.0}],
    },
    {
        "kind": "courtyard", "kit": "market_plaza", "style": "jiangnan", "name": "항주 저잣거리",
        "x": 118, "z": -18.5, "w": 16, "d": 14, "zone": "border",
        "paths": [{"x": 118, "z": -29.15, "w": 3.0, "d": 3.3}, {"x": 97.4, "z": -18.5, "w": 21.2, "d": 3.0}],
    },
]

HANGZHOU_NPCS = [
    # 약재 마당
    dict(id="hz_herbgarden_keeper", name="약재 마당지기", x=46.4, z=-21.0, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="herb_keeper", color=0xa98a64, wanderRadius=0.6,
         line="인화약방 곁 약재 마당이오. 서호 안개를 먹은 약초들이지요."),
    # 서호 노천 다관(다관·바둑 정자)
    dict(id="hz_teapav_master", name="다관 차 장인", x=42.4, z=-180.2, y=0, role="commoner", job="resident",
         zone="orthodox", courtyardRole="tea_master", color=0xc8d0d8, wanderRadius=0.5,
         line="서호 물빛을 담은 차 한 잔 어떻소?"),
    dict(id="hz_teapav_gomaster", name="바둑 노인", x=45.8, z=-180.1, y=0, role="commoner", job="resident",
         zone="orthodox", courtyardRole="go_master", color=0xc8d0d8, wanderRadius=0.5,
         line="바둑 한 수 두고 가시겠소? 판은 비무장만큼 재미있지요."),
    # 항주 저잣거리 (9명)
    dict(id="hz_market_bun", name="만두 장수", x=120.5, z=-23.5, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="food_vendor", color=0xa98a64, wanderRadius=0.5,
         line="뜨끈한 만두요! 한 접시 6냥이오."),
    dict(id="hz_market_cloth", name="비단 상인", x=115.5, z=-23.5, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="rumor", color=0xa98a64, wanderRadius=0.5,
         line="강남 비단 한 필, 값은 하늘을 모르지요."),
    dict(id="hz_market_curio", name="골동품 노인", x=115.5, z=-18.1, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="curio_vendor", color=0xa98a64, wanderRadius=0.5,
         line="골동품에 깨진 잔편… 상자를 열어 보시겠소?"),
    dict(id="hz_market_herbal", name="약초 좌판 주인", x=115.5, z=-15.5, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.5,
         line="산에서 캔 약초요. 달여 먹으면 몸이 풀리지요."),
    dict(id="hz_market_fruit", name="과일 장수", x=120.5, z=-18.9, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.5,
         line="오늘 딴 과일이오. 달고 물이 많지요."),
    dict(id="hz_market_tea", name="찻잎 할머니", x=120.5, z=-15.9, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="rumor", color=0xa98a64, wanderRadius=0.5,
         line="서호 찻잎이라오. 한 줌 사 가시겠소?"),
    dict(id="hz_market_caller", name="호객꾼", x=118.2, z=-16.1, y=0, role="commoner", job="traveler",
         zone="border", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.8,
         line="어서 오시오! 저잣거리 구경하고 만두도 드시고!"),
    dict(id="hz_market_kid", name="꼬마 구경꾼", x=117.1, z=-21.4, y=0, role="commoner", job="resident",
         zone="border", courtyardRole="gossip", color=0xa98a64, wanderRadius=0.9,
         line="와, 만두 냄새! 아저씨도 하나 사요!"),
    dict(id="hz_market_walker", name="구경꾼", x=119.2, z=-22.9, y=0, role="commoner", job="traveler",
         zone="border", courtyardRole="rumor", color=0xa98a64, wanderRadius=0.8,
         line="오늘 장터는 사람이 많네요."),
]


def layout_by_id(layout, hub_id):
    for l in layout:
        if l["id"] == hub_id:
            return l
    raise SystemExit(f"layout {hub_id} 없음")


def apply_courtyards(lay, courtyards, roster):
    """기존 같은 키트 courtyard·같은 id NPC를 걷어내고 새로 얹는다 (멱등)."""
    lay["elements"] = [e for e in lay["elements"] if e.get("kind") != "courtyard"]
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
    print(f"courtyard batch1 적용 완료: shaolin +{len(SHAOLIN_COURTYARDS)}키트/+{len(SHAOLIN_NPCS)}명, "
          f"hangzhou +{len(HANGZHOU_COURTYARDS)}키트/+{len(HANGZHOU_NPCS)}명 → {path}")


if __name__ == "__main__":
    apply()
