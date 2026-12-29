#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""거점 생활키트 5종 도시 확장 — 멱등(idempotent) 자동 배치 패치 (2026-12-29 배치 4: 낙양·개봉·소주).

소림·항주에서 검증된 다섯 생활·수련 키트(herb_garden · tea_pavilion · market_plaza ·
plum_archery · stele_shrine)를 지정한 도시의 레이아웃에 자동 배치한다.

  · 도시마다 5키트(마당 15곳) + 도시별 생활 NPC 12명(courtyardRole)
  · 16×14m 마당(+4m 포장 = 20×18m)을 기존 건물·벽·성문·길·소품·NPC 자리·NPC 동선·역참·출구·스폰과
    0겹침으로 빈 터에 놓고, 3m 돌길을 도로 가장자리에 0m 간격으로 맞댄다.
  · 같은 거점을 다시 실행하면 이 거점의 courtyard 요소와 courtyardRole NPC 만 걷어내고 똑같이 다시
    얹는다(멱등). 지정하지 않은 다른 거점(소림·항주 포함)과 비-생활키트 요소는 절대 건드리지 않는다.
  · 배치 자리는 결정적(2m 격자 스캔 + 점수제 + 분리 거리)이라 같은 레이아웃이면 언제나 같은 좌표다.

실행:  python3 tools/apply-courtyard-kits-cities.py [hub ...]   (기본: luoyang kaifeng suzhou)
       →  node tools/embed-hub-layouts.mjs

── 배치 5 (신도시 5곳: 양주·남경·무한·중경·제남) 추가 방법 ──
  CITY_CONFIGS 에 도시 항목 하나만 추가하면 끝:
    "yangzhou": {
      "style": "jiangnan",        # courtyard-kits-spec.COURTYARD_STYLES 키
      "prefix": "yz",             # NPC id 접두사
      "color": 0xa98a64,          # 생활 NPC 옷빛
      "kits": [ ...5키트: kit·name·zone_prefs... ],
      "npcs": { "<suffix>": ("이름", "대사"), ... 12명 },
    }
  (대사·소문 3단계는 courtyard-rules.COURTYARD_RUMORS[hubId], 표지판·석비 글씨는
   courtyard-kits-spec.COURTYARD_STYLES[style] 에 각각 넣는다.)
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = ROOT / "data" / "hub-layouts.json"

KITS = ("herb_garden", "tea_pavilion", "market_plaza", "plum_archery", "stele_shrine")
# 배치 순서: 자리 다툼이 심한 키트부터 (석비림 → 저잣거리 → 다관 → 약초원 → 궁도장)
PLACE_ORDER = ("stele_shrine", "market_plaza", "tea_pavilion", "herb_garden", "plum_archery")
DEFAULT_HUBS = ["luoyang", "kaifeng", "suzhou"]

# 마당 포장(16×14 + 사방 4m 패딩 = 20×18) — courtyard-kits-spec.COURTYARD_DEFAULT 와 동일
PAD_W, PAD_D = 20.0, 18.0
PATH_W = 3.0          # 돌길 폭
MIN_SEP = 46.0        # 마당 중심끼리 최소 거리
MIN_CLEAR = 1.2       # 마당 포장 밖으로 최소 여유 (건물·길·소품·NPC)
MAX_PATH_GAP = 28.0   # 돌길 최대 길이

# 소품 충돌 반경 — tests/courtyard-kits-batch1.test.ts · doorway_clear.py 와 같은 근사
PROP_R = {
    "tree": 0.4, "pine": 0.35, "bamboo": 0.35, "rock": 0.6, "lantern": 0.0, "crate": 0.475,
    "jar": 0.4, "cart": 0.9, "well": 0.8, "herb": 0.0, "boat": 1.0, "banner": 0.175,
    "pagoda": 0.75, "dummy": 0.35, "incense": 0.55,
}

# 키트별 생활 NPC 자리 — 마당 중심 기준 상대 좌표(dx, dz) · 배회 반경 · 직업
# (소림·항주에서 벽 여유·부품 0.85m 여유·지점 반경이 검증된 자리를 그대로 쓴다)
KIT_NPC_LAYOUT = {
    "herb_garden": [
        ("herbgarden_keeper", "herb_keeper", (2.4, -2.0), 0.6, "resident"),
    ],
    "tea_pavilion": [
        ("teapav_master", "tea_master", (-0.6, 0.8), 0.5, "resident"),
        ("teapav_gomaster", "go_master", (2.8, 0.9), 0.5, "resident"),
    ],
    "market_plaza": [
        ("market_bun", "food_vendor", (2.5, -5.0), 0.5, "resident"),
        ("market_curio", "curio_vendor", (-2.5, 0.4), 0.5, "resident"),
        ("market_gossip", "gossip", (-2.5, -5.0), 0.5, "resident"),
        ("market_fruit", "gossip", (2.5, -0.4), 0.5, "resident"),
        ("market_walker", "rumor", (1.2, -4.4), 0.8, "traveler"),
    ],
    "plum_archery": [
        ("plum_master", "archery_master", (-4.9, 5.9), 0.5, "resident"),
        ("plum_disciple", "archery_disciple", (3.0, 4.8), 0.6, "resident"),
    ],
    "stele_shrine": [
        ("stele_keeper", "stele_keeper", (-2.8, -2.6), 0.5, "resident"),
        ("stele_pilgrim", "pilgrim", (3.4, 1.6), 0.5, "resident"),
    ],
}


# ── 도시 설정 ────────────────────────────────────────────────────────────
CITY_CONFIGS = {
    # 낙양 — 중원 제왕지 · 모란 · 백마사
    "luoyang": {
        "style": "luoyang", "prefix": "ly", "color": 0xc0a67e,
        "kits": [
            dict(kit="herb_garden", name="낙양 본초원", zone_prefs=["garden", "residential", "border"]),
            dict(kit="tea_pavilion", name="모란 다관", zone_prefs=["garden", "residential", "orthodox"]),
            dict(kit="market_plaza", name="동도 저잣거리", zone_prefs=["border"]),
            dict(kit="plum_archery", name="낙수 궁도·매화장", zone_prefs=["residential", "alley", "border", "garden"]),
            dict(kit="stele_shrine", name="백마 기원사", zone_prefs=["orthodox"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("낙양 본초원지기", "낙양 본초원이오. 모란 뿌리와 백출로 약을 달이지요. 약초밭에서 직접 캐 보시오."),
            "teapav_master": ("모란 다관 차장인", "모란 다관이오. 낙수 물로 우린 차 한 잔에 마음을 가라앉히시오."),
            "teapav_gomaster": ("모란 다관 바둑 노인", "한 수 두고 가시겠소? 모란 아래서 두는 바둑은 유난히 맛이 좋지요."),
            "market_bun": ("동도 만두 장수", "갓 쪄 낸 동도 만두요! 한 접시 6냥이오."),
            "market_curio": ("동도 골동품 노인", "골동품에 깨진 잔편… 상자를 열어 보시겠소? 하루 한 번, 무엇이 나올지는 운이오."),
            "market_gossip": ("모란꽃 노점 주인", "올해 모란은 유난히 붉습니다. 동도에 오셨으면 한 가지 들고 가시지요."),
            "market_fruit": ("동도 과일 장수", "오늘 딴 복숭아요. 낙양 모란원 냇가에서 자란 것이라 달지요."),
            "market_walker": ("동도 구경꾼", "동도 저잣거리는 늘 이런저런 소문이 오가지요."),
            "plum_master": ("낙수 궁도 사범", "낙수 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("백마 기원사 지기", "백마 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("백마사 참배객", "낙양에 올라온 김에 백마사 비림 앞에 향을 피우고 가려고요."),
        },
    },
    # 개봉 — 북송 수도 변량 · 철탑 · 청명 · 포청천
    "kaifeng": {
        "style": "kaifeng", "prefix": "kf", "color": 0xb2946a,
        "kits": [
            dict(kit="herb_garden", name="개봉 약재원", zone_prefs=["residential_west", "residential", "border"]),
            dict(kit="tea_pavilion", name="청명 다루", zone_prefs=["border", "residential"]),
            dict(kit="market_plaza", name="번루 저잣거리", zone_prefs=["border"]),
            dict(kit="plum_archery", name="대송 궁도·매화장", zone_prefs=["residential", "alley", "border"]),
            dict(kit="stele_shrine", name="변량 석비림", zone_prefs=["orthodox"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("약재원 지기", "개봉 약재원이오. 변하 자락의 약초로 금창약을 달이지요."),
            "teapav_master": ("청명 다루 차장인", "청명 다루오. 변하 물빛을 담은 차 한 잔 어떻소?"),
            "teapav_gomaster": ("청명 다루 바둑 노인", "한 수 두고 가시겠소? 바둑판 언저리에 세월이 잔뜩 묻었지요."),
            "market_bun": ("번루 만두 장수", "뜨끈한 변량 만두요! 한 접시 6냥이오."),
            "market_curio": ("번루 골동품 노인", "철탑 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("변수 비단 상인", "변수 비단 한 필이오. 값은 시세를 따라 오르내리지요."),
            "market_fruit": ("번루 과일 장수", "청명절에 먹는 과일이오. 변하 냇가에서 실어 왔지요."),
            "market_walker": ("번루 구경꾼", "번루 저잣거리는 북송 제일의 장터라지요."),
            "plum_master": ("대송 궁도 사범", "대송 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("대송 궁도 제자", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("변량 석비림 지기", "변량 석비림에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("변량 참배객", "변량에 올라온 김에 석비림 앞에 향을 피우고 가려고요."),
        },
    },
    # 소주 — 강남 수향 · 고소대 · 한산사 · 태호 · 오월
    "suzhou": {
        "style": "suzhou", "prefix": "sz", "color": 0xa8b0b8,
        "kits": [
            dict(kit="herb_garden", name="소주 본초원", zone_prefs=["garden", "residential", "border"]),
            dict(kit="tea_pavilion", name="고소 노천 다관", zone_prefs=["garden", "border"]),
            dict(kit="market_plaza", name="산당 시전", zone_prefs=["border"]),
            dict(kit="plum_archery", name="소주 궁도·매화장", zone_prefs=["residential", "garden", "border"]),
            dict(kit="stele_shrine", name="한산 기원사", zone_prefs=["orthodox"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("소주 본초원지기", "소주 본초원이오. 태호 물기를 먹은 약초로 금창약을 달이지요."),
            "teapav_master": ("고소 다관 차장인", "고소 노천 다관이오. 한산 안개를 담은 차 한 잔 어떻소?"),
            "teapav_gomaster": ("고소 다관 바둑 노인", "한 수 두고 가시겠소? 다관 언저리 바둑은 수향 풍경만큼 맛이 있지요."),
            "market_bun": ("시전 만두 장수", "갓 쪄 낸 산당 만두요! 한 접시 6냥이오."),
            "market_curio": ("시전 골동품 노인", "오월 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("수향 비단 상인", "수향 비단 한 필이오. 손끝에 물결이 살아 있지요."),
            "market_fruit": ("태호 과일 장수", "태호에서 실어 온 과일이오. 물기가 많고 달지요."),
            "market_walker": ("시전 구경꾼", "산당 시전은 소주서 제일 붐비는 곳이오."),
            "plum_master": ("소주 궁도 사범", "소주 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("한산 기원사 지기", "한산 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("한산사 참배객", "한산사의 종소리를 듣고 기원사에 들렀소. 함께 향 피우시겠습니까?"),
        },
    },
    # 양주 — 강남 염상·수향·수서호·이십사교·대명사
    "yangzhou": {
        "style": "yangzhou", "prefix": "yz", "color": 0xa99a72,
        "kits": [
            dict(kit="herb_garden", name="양주 본초원", zone_prefs=["border", "orthodox", "alley"]),
            dict(kit="tea_pavilion", name="수서호 다관", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="market_plaza", name="염상 저잣거리", zone_prefs=["border", "alley"]),
            dict(kit="plum_archery", name="양주 궁도·매화장", zone_prefs=["orthodox", "alley", "border"]),
            dict(kit="stele_shrine", name="대명 기원사", zone_prefs=["orthodox", "alley", "border"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("양주 본초원지기", "양주 본초원이오. 수서호 버들 그늘에서 자란 약초로 금창약을 달이지요."),
            "teapav_master": ("수서호 다관 차장인", "수서호 다관에 오신 걸 환영하오. 물빛 같은 차 한 잔 드시겠소?"),
            "teapav_gomaster": ("수서호 다관 바둑 노인", "한 수 두고 가시겠소? 이십사교 달 아래 두는 바둑은 유난히 맑지요."),
            "market_bun": ("염상 만두 장수", "갓 쪄 낸 양주 만두요! 한 접시 6냥이오."),
            "market_curio": ("염상 골동품 노인", "수서호 옛 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("염상 비단 상인", "양주 비단 한 필이오. 염상 배들이 실어 온 천이라 값이 셈이오."),
            "market_fruit": ("수서호 과일 장수", "오늘 딴 복숭아요. 수서호 냇가에서 자란 것이라 달지요."),
            "market_walker": ("염상 구경꾼", "염상 저잣거리는 늘 이런저런 소문이 오가지요."),
            "plum_master": ("양주 궁도 사범", "양주 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("대명 기원사 지기", "대명 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("대명사 참배객", "수서호 구경 온 김에 대명사 비림 앞에 향을 피우고 가려고요."),
        },
    },
    # 남경 — 육조고도·진회하·금릉·자금산·보은사
    "nanjing": {
        "style": "nanjing", "prefix": "nj", "color": 0xb08a70,
        "kits": [
            dict(kit="herb_garden", name="금릉 약재원", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="tea_pavilion", name="진회 다루", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="market_plaza", name="금릉 저잣거리", zone_prefs=["border", "alley"]),
            dict(kit="plum_archery", name="자금 궁도·매화장", zone_prefs=["alley", "border", "orthodox"]),
            dict(kit="stele_shrine", name="금릉 석비림", zone_prefs=["orthodox", "alley", "border"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("금릉 약재원지기", "금릉 약재원이오. 자금산 자락에서 캔 약초로 금창약을 달이지요."),
            "teapav_master": ("진회 다루 차장인", "진회 다루오. 진회하 물빛을 담은 차 한 잔 어떻소?"),
            "teapav_gomaster": ("진회 다루 바둑 노인", "한 수 두고 가시겠소? 육조의 달이 바둑판에 비치었지요."),
            "market_bun": ("금릉 만두 장수", "갓 쪄 낸 금릉 만두요! 한 접시 6냥이오."),
            "market_curio": ("금릉 골동품 노인", "육조 옛 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("금릉 운금 상인", "금릉 운금 한 필이오. 손끝에 구름이 살아 있지요."),
            "market_fruit": ("진회하 과일 장수", "진회하에서 실어 온 과일이오. 물기가 많고 달지요."),
            "market_walker": ("부자묘 구경꾼", "부자묘 시전은 금릉서 제일 붐비는 곳이오."),
            "plum_master": ("자금 궁도 사범", "자금 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("금릉 석비림 지기", "금릉 석비림에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("육조 참배객", "육조고도에 올라온 김에 석비림 앞에 향을 피우고 가려고요."),
        },
    },
    # 무한 — 구주통구·장강·황학루·한양·귀원사
    "wuhan": {
        "style": "wuhan", "prefix": "wh", "color": 0x8f9a7a,
        "kits": [
            dict(kit="herb_garden", name="한양 약재 마당", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="tea_pavilion", name="황학 다정", zone_prefs=["orthodox", "border", "alley"]),
            dict(kit="market_plaza", name="장강 시전", zone_prefs=["border", "alley"]),
            dict(kit="plum_archery", name="무창 궁도·매화장", zone_prefs=["alley", "border", "orthodox"]),
            dict(kit="stele_shrine", name="귀원 기원사", zone_prefs=["orthodox", "alley", "border"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("한양 약재 마당지기", "한양 약재 마당이오. 장강 물기운 먹은 약초로 금창약을 달이지요."),
            "teapav_master": ("황학 다정 차장인", "황학 다정이오. 황학루 아래 한수 물로 우린 차 한 잔 어떻소?"),
            "teapav_gomaster": ("황학 다정 바둑 노인", "한 수 두고 가시겠소? 삼진회두 물결 소리가 바둑판 곁을 적시지요."),
            "market_bun": ("장강 만두 장수", "뜨끈한 무창 만두요! 한 접시 6냥이오."),
            "market_curio": ("장강 골동품 노인", "황학루 옛 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("삼진 비단 상인", "장강 비단 한 필이오. 사방의 배가 실어 온 천이라 값이 오르내리지요."),
            "market_fruit": ("장강 과일 장수", "장강에서 실어 온 과일이오. 물기가 많고 달지요."),
            "market_walker": ("장강 시전 구경꾼", "장강 시전은 무한서 제일 붐비는 곳이오."),
            "plum_master": ("무창 궁도 사범", "무창 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("귀원 기원사 지기", "귀원 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("귀원사 참배객", "귀원선사 옛길을 따라 올라온 김에 기원사 앞에 향을 피우고 가려고요."),
        },
    },
    # 중경 — 파촉 산성·안개·가릉강 협곡·홍애동·조천문
    "chongqing": {
        "style": "chongqing", "prefix": "cq", "color": 0x9a6a5a,
        "kits": [
            dict(kit="herb_garden", name="파촉 본초원", zone_prefs=["border", "orthodox", "alley"]),
            dict(kit="tea_pavilion", name="협곡 다관", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="market_plaza", name="산성 저잣거리", zone_prefs=["border", "alley"]),
            dict(kit="plum_archery", name="파촉 궁도·매화장", zone_prefs=["alley", "border", "orthodox"]),
            dict(kit="stele_shrine", name="조천 기원사", zone_prefs=["orthodox", "alley", "border"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("파촉 본초원지기", "파촉 본초원이오. 안개 낀 산성 자락의 약초로 금창약을 달이지요."),
            "teapav_master": ("협곡 다관 차장인", "협곡 다관이오. 가릉강 물빛을 담은 차 한 잔 어떻소?"),
            "teapav_gomaster": ("협곡 다관 바둑 노인", "한 수 두고 가시겠소? 안개 속 바둑판은 수읽기가 더 깊어지지요."),
            "market_bun": ("산성 만두 장수", "뜨끈한 산성 만두요! 한 접시 6냥이오."),
            "market_curio": ("산성 골동품 노인", "조천문 옛 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("홍애 비단 상인", "홍애동 비단 한 필이오. 절벽에 걸린 등불빛처럼 고운 천이지요."),
            "market_fruit": ("파촉 과일 장수", "안개 낀 협곡에서 실어 온 과일이오. 물기가 많고 달지요."),
            "market_walker": ("산성 구경꾼", "산성 저잣거리는 계단마다 소문이 오가지요."),
            "plum_master": ("파촉 궁도 사범", "파촉 궁도 사대는 누구나 도전하는 곳이오. 과녁 셋, 화살 셋 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("조천 기원사 지기", "조천 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("조천문 참배객", "조천문 안개를 뚫고 올라온 김에 기원사 앞에 향을 피우고 가려고요."),
        },
    },
    # 제남 — 천하제일천·대명호·표돌천·산동 호걸·천불산
    "jinan": {
        "style": "jinan", "prefix": "jn", "color": 0xa8a67c,
        "kits": [
            dict(kit="herb_garden", name="제남 약재원", zone_prefs=["border", "alley", "orthodox"]),
            dict(kit="tea_pavilion", name="표돌 다관", zone_prefs=["border", "orthodox", "alley"]),
            dict(kit="market_plaza", name="대명 시전", zone_prefs=["border", "alley"]),
            dict(kit="plum_archery", name="제남 궁도·매화장", zone_prefs=["alley", "border", "orthodox"]),
            dict(kit="stele_shrine", name="천불 기원사", zone_prefs=["orthodox", "alley", "border"]),
        ],
        "npcs": {
            "herbgarden_keeper": ("제남 약재원지기", "제남 약재원이오. 표돌천 물기운 먹은 약초로 금창약을 달이지요."),
            "teapav_master": ("표돌 다관 차장인", "표돌 다관이오. 천하제일천 물로 우린 차 한 잔 어떻소?"),
            "teapav_gomaster": ("표돌 다관 바둑 노인", "한 수 두고 가시겠소? 대명호 버들 그늘 아래 바둑은 유난히 시원하지요."),
            "market_bun": ("대명 시전 만두 장수", "뜨끈한 제남 만두요! 한 접시 6냥이오."),
            "market_curio": ("대명 시전 골동품 노인", "산동 옛 기와 조각에 잔편… 상자를 열어 보시겠소?"),
            "market_gossip": ("산동 비단 상인", "산동 비단 한 필이오. 북방 호걸들이 즐겨 찾는 천이지요."),
            "market_fruit": ("대명호 과일 장수", "대명호 냇가에서 실어 온 과일이오. 물기가 많고 달지요."),
            "market_walker": ("대명 시전 구경꾼", "대명 시전은 제남서 제일 붐비는 곳이오."),
            "plum_master": ("제남 궁도 사범", "제남 궁도 사대는 누구나 도전하는 곳이오. 과녁 세 개, 화살 세 대 — 오늘의 점수를 적어 두지요."),
            "plum_disciple": ("매화장 수련생", "매화장 기둥은 도약으로만 밟는 법이오. 저도 여덟 번째에야 겨우 건넜지요."),
            "stele_keeper": ("천불 기원사 지기", "천불 기원사에 오신 걸 환영하오. 향 한 줄로 하루의 평안을 빌어 보시오."),
            "stele_pilgrim": ("천불산 참배객", "천불산 종소리를 듣고 기원사에 들렀소. 함께 향 피우시겠습니까?"),
        },
    },
}


# ── 기하 헬퍼 ────────────────────────────────────────────────────────────
def rect_of_element(e):
    w = e.get("w", 8)
    d = e.get("d", 6)
    rot = e.get("rotationY") or 0
    s = round(math.sin(rot))
    c = round(math.cos(rot))
    if abs(s) == 1:
        w, d = d, w
    return (e["x"] - w / 2, e["x"] + w / 2, e["z"] - d / 2, e["z"] + d / 2)


def overlaps(a, b):
    return min(a[1], b[1]) - max(a[0], b[0]) > 0 and min(a[3], b[3]) - max(a[2], b[2]) > 0


def rect_gap(a, b):
    dx = max(b[0] - a[1], a[0] - b[1], 0)
    dz = max(b[2] - a[3], a[2] - b[3], 0)
    return math.hypot(dx, dz) if (dx or dz) else 0.0


def zone_of(lay, x, z):
    for zz in lay.get("zones", []):
        if zz["minX"] <= x <= zz["maxX"] and zz["minZ"] <= z <= zz["maxZ"]:
            return zz["id"]
    return "outer"


def seg_hits_rect(x1, z1, x2, z2, r):
    steps = max(1, int(math.hypot(x2 - x1, z2 - z1) / 0.2))
    for k in range(steps + 1):
        t = k / steps
        x = x1 + (x2 - x1) * t
        z = z1 + (z2 - z1) * t
        if r[0] <= x <= r[1] and r[2] <= z <= r[3]:
            return True
    return False


class Placer:
    """한 도시 레이아웃의 빈 터·돌길을 찾는 결정적 배치기."""

    def __init__(self, lay):
        self.lay = lay
        self.b = lay["bounds"]
        self.els = [rect_of_element(e) for e in lay["elements"]]
        self.roads = [(r["x"] - r["w"] / 2, r["x"] + r["w"] / 2,
                       r["z"] - r["d"] / 2, r["z"] + r["d"] / 2) for r in lay["roads"]]
        self.props = [(p["x"], p["z"], PROP_R.get(p["kind"], 0.4)) for p in lay["props"]]
        self.npcs = [(n["x"], n["z"], (n.get("wanderRadius") or 1) + 0.9) for n in lay["npcs"]]
        self.npcs_narrow = [(n["x"], n["z"], (n.get("wanderRadius") or 1) + 0.5) for n in lay["npcs"]]
        self.routes = []
        for n in lay["npcs"]:
            r = n.get("route")
            if r:
                for i in range(len(r) - 1):
                    self.routes.append((r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]))
        self.tp = lay.get("travelPoint")
        self.exits = lay.get("exits") or []
        self.spawns = list((lay.get("spawnPoints") or {}).values())
        self.zones = lay.get("zones", [])

    # ── 마당 포장 20×18 검사 ──
    def pad_ok(self, x, z):
        b = self.b
        pad = (x - PAD_W / 2, x + PAD_W / 2, z - PAD_D / 2, z + PAD_D / 2)
        if pad[0] < b["minX"] + 3 or pad[1] > b["maxX"] - 3 or pad[2] < b["minZ"] + 3 or pad[3] > b["maxZ"] - 3:
            return False
        for r in self.els:
            if overlaps(pad, r):
                return False
        for r in self.roads:
            if overlaps(pad, r):
                return False
        for px, pz, pr in self.props:
            if px > pad[0] - pr and px < pad[1] + pr and pz > pad[2] - pr and pz < pad[3] + pr:
                return False
        for nx, nz, nr in self.npcs:
            if nx > pad[0] - nr and nx < pad[1] + nr and nz > pad[2] - nr and nz < pad[3] + nr:
                return False
        if self.tp and pad[0] - 2 < self.tp["x"] < pad[1] + 2 and pad[2] - 2 < self.tp["z"] < pad[3] + 2:
            return False
        for e in self.exits:
            if pad[0] - 2 < e["x"] < pad[1] + 2 and pad[2] - 2 < e["z"] < pad[3] + 2:
                return False
        for s in self.spawns:
            if pad[0] - 1 < s["x"] < pad[1] + 1 and pad[2] - 1 < s["z"] < pad[3] + 1:
                return False
        for sg in self.routes:
            if seg_hits_rect(sg[0], sg[1], sg[2], sg[3], pad):
                return False
        return True

    def clearance(self, pad):
        c = 99.0
        for r in self.els:
            c = min(c, rect_gap(pad, r))
        for r in self.roads:
            c = min(c, rect_gap(pad, r))
        for px, pz, pr in self.props:
            dx = max(pad[0] - px, 0, px - pad[1])
            dz = max(pad[2] - pz, 0, pz - pad[3])
            c = min(c, math.hypot(dx, dz) - pr)
        for nx, nz, nr in self.npcs:
            dx = max(pad[0] - nx, 0, nx - pad[1])
            dz = max(pad[2] - nz, 0, nz - pad[3])
            c = min(c, math.hypot(dx, dz) - nr)
        return c

    # ── 3m 돌길: 도로 가장자리에 0m 간격으로 닿는다 ──
    def path_ok(self, pr):
        b = self.b
        if pr[0] < b["minX"] or pr[1] > b["maxX"] or pr[2] < b["minZ"] or pr[3] > b["maxZ"]:
            return False
        for r in self.els:
            if overlaps(pr, r):
                return False
        for r in self.roads:
            ox = min(pr[1], r[1]) - max(pr[0], r[0])
            oz = min(pr[3], r[3]) - max(pr[2], r[2])
            if ox > 0.05 and oz > 0.05:  # 도로 안으로 파고들면 안 된다 (맞닿는 것은 OK)
                return False
        for px, pz, prad in self.props:
            if px > pr[0] - prad and px < pr[1] + prad and pz > pr[2] - prad and pz < pr[3] + prad:
                return False
        for nx, nz, nr in self.npcs_narrow:
            if nx > pr[0] - nr and nx < pr[1] + nr and nz > pr[2] - nr and nz < pr[3] + nr:
                return False
        for sg in self.routes:
            if seg_hits_rect(sg[0], sg[1], sg[2], sg[3], pr):
                return False
        return True

    def find_path(self, pad):
        x0, x1, z0, z1 = pad
        best = None
        for side in ("E", "W", "S", "N"):
            if side in ("E", "W"):
                edge = x1 if side == "E" else x0
                for r in self.roads:
                    if not (r[2] < z1 and r[3] > z0):
                        continue
                    gap = r[0] - edge if side == "E" else edge - r[1]
                    if gap < 0.5 or gap > MAX_PATH_GAP:
                        continue
                    px0, px1 = (edge, r[0]) if side == "E" else (r[1], edge)
                    zc = z0 + 2.0
                    while zc <= z1 - 2.0 + 1e-6:
                        pr = (px0, px1, zc - PATH_W / 2, zc + PATH_W / 2)
                        if self.path_ok(pr):
                            if best is None or gap < best[0]:
                                best = (gap, side, pr)
                            break
                        zc += 1.0
            else:
                edge = z1 if side == "S" else z0
                for r in self.roads:
                    if not (r[0] < x1 and r[1] > x0):
                        continue
                    gap = r[2] - edge if side == "S" else edge - r[3]
                    if gap < 0.5 or gap > MAX_PATH_GAP:
                        continue
                    pz0, pz1 = (edge, r[2]) if side == "S" else (r[3], edge)
                    xc = x0 + 2.0
                    while xc <= x1 - 2.0 + 1e-6:
                        pr = (xc - PATH_W / 2, xc + PATH_W / 2, pz0, pz1)
                        if self.path_ok(pr):
                            if best is None or gap < best[0]:
                                best = (gap, side, pr)
                            break
                        xc += 1.0
        return best

    # ── 빠른 2m 격자 마스크로 후보 중심을 추린다 ──
    def candidate_centers(self, step=2):
        b = self.b
        G = float(step)
        nx = int(round((b["maxX"] - b["minX"]) / G))
        nz = int(round((b["maxZ"] - b["minZ"]) / G))
        x0, z0 = b["minX"], b["minZ"]
        occ = [bytearray(nz) for _ in range(nx)]

        def mark_circle(cx, cz, r):
            i0 = max(0, int((cx - r - x0) / G) - 1)
            i1 = min(nx - 1, int((cx + r - x0) / G) + 1)
            j0 = max(0, int((cz - r - z0) / G) - 1)
            j1 = min(nz - 1, int((cz + r - z0) / G) + 1)
            for i in range(i0, i1 + 1):
                row = occ[i]
                px = x0 + (i + 0.5) * G
                for j in range(j0, j1 + 1):
                    pz = z0 + (j + 0.5) * G
                    if (px - cx) ** 2 + (pz - cz) ** 2 <= r * r:
                        row[j] = 1

        def mark_rect(r):
            i0 = max(0, int((r[0] - x0) / G))
            i1 = min(nx - 1, int((r[1] - x0) / G))
            j0 = max(0, int((r[2] - z0) / G))
            j1 = min(nz - 1, int((r[3] - z0) / G))
            for i in range(i0, i1 + 1):
                row = occ[i]
                px = x0 + (i + 0.5) * G
                if not (r[0] <= px <= r[1]):
                    continue
                for j in range(j0, j1 + 1):
                    pz = z0 + (j + 0.5) * G
                    if r[2] <= pz <= r[3]:
                        row[j] = 1

        for r in self.els + self.roads:
            mark_rect(r)
        for px, pz, pr in self.props:
            if pr > 0:
                mark_circle(px, pz, pr)
        for nx_, nz_, nr in self.npcs:
            mark_circle(nx_, nz_, nr)
        if self.tp:
            mark_circle(self.tp["x"], self.tp["z"], 2.2)
        for e in self.exits:
            mark_circle(e["x"], e["z"], 2.2)
        for s in self.spawns:
            mark_circle(s["x"], s["z"], 1.2)
        for x1, z1, x2, z2 in self.routes:
            steps = max(1, int(math.hypot(x2 - x1, z2 - z1) / 1.0))
            for k in range(steps + 1):
                t = k / steps
                mark_circle(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, 1.0)

        wi = int(round(PAD_W / G))  # 10칸
        wj = int(round(PAD_D / G))  # 9칸
        out = []
        for i in range(1, nx - wi):
            okj = bytearray([1]) * nz
            for j in range(0, 1):
                okj[j] = 0
            for j in range(nz - wj, nz):
                okj[j] = 0
            for ii in range(i, i + wi):
                row = occ[ii]
                for j in range(1, nz - wj):
                    if okj[j] and any(row[j:j + wj]):
                        okj[j] = 0
            for j in range(1, nz - wj):
                if okj[j]:
                    cx = round(x0 + (i + wi / 2) * G)
                    cz = round(z0 + (j + wj / 2) * G)
                    out.append((cx, cz))
        return out

    def place_city(self, cfg):
        exact = [(x, z) for (x, z) in self.candidate_centers(2) if self.pad_ok(x, z)]
        chosen = []
        zone_center = {z["id"]: ((z["minX"] + z["maxX"]) / 2, (z["minZ"] + z["maxZ"]) / 2)
                       for z in self.zones}
        kit_cfg = {k["kit"]: k for k in cfg["kits"]}
        for kit in PLACE_ORDER:
            kc = kit_cfg[kit]
            prefs = kc.get("zone_prefs") or []
            # zone_prefs 순서로 먼저 찾고, 없으면 나머지 구역도 순서대로 내려간다 (신도시는 도로가 적어
            # 선호 구역에 빈 터가 모자랄 수 있다). 그래도 없으면 마지막에 구역 무관 폴백.
            rest = [z["id"] for z in self.zones if z["id"] not in prefs]
            done = False
            for pref_i, zn in enumerate(list(prefs) + rest):
                if done:
                    break
                cx, cz = zone_center.get(zn, (0, 0))
                pool = []
                for x, z in exact:
                    if zone_of(self.lay, x, z) != zn:
                        continue
                    if any(math.hypot(x - o["x"], z - o["z"]) < MIN_SEP for o in chosen):
                        continue
                    pad = (x - PAD_W / 2, x + PAD_W / 2, z - PAD_D / 2, z + PAD_D / 2)
                    cl = self.clearance(pad)
                    if cl < MIN_CLEAR:
                        continue
                    score = min(cl, 3.0) * 2.0 - math.hypot(x - cx, z - cz) * 0.02 - pref_i * 0.5
                    pool.append((score, x, z, cl))
                pool.sort(reverse=True)
                for sc, x, z, cl in pool:
                    pad = (x - PAD_W / 2, x + PAD_W / 2, z - PAD_D / 2, z + PAD_D / 2)
                    p = self.find_path(pad)
                    if p:
                        gap, side, pr = p
                        chosen.append(dict(kit=kit, x=x, z=z, zone=zn, cl=round(cl, 2),
                                           gap=round(gap, 2), side=side, path=pr))
                        done = True
                        break
            if not done:
                # 구역 판정이 어긋난 후보까지 포함해 한 번 더 (도시 장식·건설 예외 없음)
                pool = []
                for x, z in exact:
                    if any(math.hypot(x - o["x"], z - o["z"]) < MIN_SEP for o in chosen):
                        continue
                    pad = (x - PAD_W / 2, x + PAD_W / 2, z - PAD_D / 2, z + PAD_D / 2)
                    cl = self.clearance(pad)
                    if cl < MIN_CLEAR:
                        continue
                    pool.append((min(cl, 3.0) * 2.0, x, z, cl))
                pool.sort(reverse=True)
                for sc, x, z, cl in pool:
                    pad = (x - PAD_W / 2, x + PAD_W / 2, z - PAD_D / 2, z + PAD_D / 2)
                    p = self.find_path(pad)
                    if p:
                        gap, side, pr = p
                        chosen.append(dict(kit=kit, x=x, z=z, zone=zone_of(self.lay, x, z), cl=round(cl, 2),
                                           gap=round(gap, 2), side=side, path=pr))
                        done = True
                        break
            if not done:
                raise SystemExit(f"[{self.lay['id']}] {kit}: 빈 터를 찾지 못했다 — zone_prefs={prefs}")
        # 결과는 키트 정규 순서(herb_garden → … → stele_shrine)로 돌려준다
        chosen.sort(key=lambda c: KITS.index(c["kit"]))
        return chosen


def build_elements(lay, cfg, chosen):
    els = []
    for c in chosen:
        x0, x1, z0, z1 = c["path"]
        path = dict(x=round((x0 + x1) / 2, 2), z=round((z0 + z1) / 2, 2),
                    w=round(x1 - x0, 2), d=round(z1 - z0, 2))
        name = next(k["name"] for k in cfg["kits"] if k["kit"] == c["kit"])
        els.append(dict(kind="courtyard", kit=c["kit"], style=cfg["style"], name=name,
                        x=c["x"], z=c["z"], w=16, d=14, zone=c["zone"], paths=[path]))
    return els


def build_npcs(lay, cfg, chosen):
    out = []
    for c in chosen:
        for suffix, role, at, wr, job in KIT_NPC_LAYOUT[c["kit"]]:
            dx, dz = at
            name, line = cfg["npcs"][suffix]
            out.append(dict(
                id=f"{cfg['prefix']}_{suffix}", name=name,
                x=round(c["x"] + dx, 1), z=round(c["z"] + dz, 1), y=0,
                role="commoner", job=job, zone=c["zone"], courtyardRole=role,
                color=cfg["color"], wanderRadius=wr, line=line,
            ))
    return out


def apply(data, hubs):
    layouts = {l["id"]: l for l in data["layouts"]}
    for hub in hubs:
        if hub not in CITY_CONFIGS:
            raise SystemExit(f"CITY_CONFIGS 에 '{hub}' 설정이 없다 — 배치 5 도시를 추가하거나 철자를 확인하라. "
                             f"(지원: {', '.join(CITY_CONFIGS)})")
        if hub not in layouts:
            raise SystemExit(f"hub-layouts.json 에 '{hub}' 레이아웃이 없다")
        cfg = CITY_CONFIGS[hub]
        lay = layouts[hub]
        # 자기 것만 걷어낸다: 이 도시의 courtyard 요소와 courtyardRole NPC
        lay["elements"] = [e for e in lay["elements"] if e.get("kind") != "courtyard"]
        lay["npcs"] = [n for n in lay["npcs"] if not n.get("courtyardRole")]
        placer = Placer(lay)
        chosen = placer.place_city(cfg)
        els = build_elements(lay, cfg, chosen)
        npcs = build_npcs(lay, cfg, chosen)
        lay["elements"].extend(els)
        lay["npcs"].extend(npcs)
        print(f"[{hub}] 키트 {len(els)}개 · NPC {len(npcs)}명")
        for c, e in zip(chosen, els):
            p = e["paths"][0]
            print(f"  {e['kit']:<13} {e['name']:<14} ({e['x']:>5.0f},{e['z']:>5.0f}) zone={e['zone']:<16} "
                  f"cl={c['cl']:.2f} 돌길 {c['gap']:.1f}m {c['side']} → ({p['x']},{p['z']}) {p['w']}x{p['d']}")
    return data


def main(argv=None):
    hubs = list(argv if argv is not None else sys.argv[1:]) or DEFAULT_HUBS
    data = json.loads(PATH.read_text(encoding="utf-8"))
    apply(data, hubs)
    PATH.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"courtyard cities 적용 완료: {', '.join(hubs)} → {PATH}")


if __name__ == "__main__":
    main()
