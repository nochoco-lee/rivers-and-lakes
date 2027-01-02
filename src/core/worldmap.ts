// 월드맵 거점·길 데이터 (Phase 3 1차). data/worldmap.json과 동일 내용 — 테스트가 대조한다.
// 좌표는 실제 지리를 대략 반영해 축소했다 (docs/world-scale-travel.md). 렌더링 라이브러리 import 금지.
import type { WorldLocation, WorldRoute, TravelEventKind, TravelJourney, TravelTerrain, WorldState, Faction } from "./types.ts";
import { hoursToGameMinutes } from "./time.ts";

export const WORLD_LOCATIONS: WorldLocation[] = [
  {
    "id": "inn_village",
    "name": "객잔 마을",
    "region": "중원",
    "faction": "neutral",
    "kind": "village",
    "template": "inn",
    "mapX": 61,
    "mapY": 49,
    "desc": "강호인이 오가는 작은 객잔 마을. 소문과 의뢰가 모인다.",
    "travelPoint": {"x": 0, "z": 50.4},
    "npcs": [
      {
        "name": "객잔 주인",
        "role": "commoner",
        "line": "어서 오시오."
      },
      {
        "name": "점소이",
        "role": "commoner",
        "line": "무엇을 드시겠습니까?"
      },
      {
        "name": "개방 거지",
        "role": "beggar",
        "line": "강호 소식은 개방이 다 압니다."
      }
    ]
  },
  {
    "id": "shaolin",
    "name": "숭산 소림사",
    "region": "하남 숭산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 63,
    "mapY": 47,
    "desc": "천하무공의 근원이라 불리는 소림의 본산.",
    "travelPoint": {"x": 0, "z": 212.8},
    "npcs": [
      {
        "name": "소림 무승",
        "role": "martial",
        "line": "아미타불. 산문에서는 예를 갖추시오."
      },
      {
        "name": "지객승",
        "role": "martial",
        "line": "손님은 객당으로 모시겠소."
      },
      {
        "name": "행자승",
        "role": "commoner",
        "line": "물을 길어 오르는 길입니다."
      }
    ]
  },
  {
    "id": "wudang",
    "name": "무당산 무당파",
    "region": "호북 무당산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 60,
    "mapY": 53,
    "desc": "태극의 이치를 검에 담은 도가 문파.",
    "travelPoint": {"x": 0, "z": 196},
    "npcs": [
      {
        "name": "무당 도사",
        "role": "martial",
        "line": "도는 물과 같아 다투지 않으나, 검은 막을 줄 알아야 하오."
      },
      {
        "name": "산문 도동",
        "role": "commoner",
        "line": "사부님은 연무장에 계십니다."
      },
      {
        "name": "약초꾼 도사",
        "role": "commoner",
        "line": "무당산 약초는 새벽 이슬을 머금어야 하오."
      }
    ]
  },
  {
    "id": "huashan",
    "name": "화산 화산파",
    "region": "섬서 화산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 58,
    "mapY": 47,
    "desc": "험준한 화산 정상의 검파. 산을 내려와야 강호에 닿는다.",
    "travelPoint": {"x": 0, "z": 224},
    "npcs": [
      {
        "name": "화산파 제자",
        "role": "martial",
        "line": "화산의 검은 험한 산길처럼 곧고 날카롭소."
      },
      {
        "name": "산문지기",
        "role": "martial",
        "line": "하산하거든 화산의 이름을 더럽히지 마시오."
      },
      {
        "name": "연무장 사형",
        "role": "martial",
        "line": "비무라면 받아주겠소."
      }
    ],
    "startSpawn": {
      "x": 0,
      "z": -28
    }
  },
  {
    "id": "emei",
    "name": "아미산 아미파",
    "region": "사천 아미산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 51,
    "mapY": 59,
    "desc": "구름 위에 솟은 아미산의 문파.",
    "travelPoint": {"x": 0, "z": 207.2},
    "npcs": [
      {
        "name": "아미파 제자",
        "role": "martial",
        "line": "아미의 검은 구름을 가릅니다."
      },
      {
        "name": "산문지기",
        "role": "martial",
        "line": "손님, 산길이 미끄러우니 조심하시오."
      },
      {
        "name": "약방 제자",
        "role": "commoner",
        "line": "상처가 있으면 약방에 들르시오."
      }
    ]
  },
  {
    "id": "kunlun",
    "name": "곤륜산 곤륜파",
    "region": "서역 길목 곤륜산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 41,
    "mapY": 43,
    "desc": "서쪽 끝 설산 아래, 마교 접경과 가까운 문파.",
    "travelPoint": {"x": 0, "z": 207.2},
    "npcs": [
      {
        "name": "곤륜파 제자",
        "role": "martial",
        "line": "서쪽 바람은 차고, 마교의 그림자는 가깝소."
      },
      {
        "name": "순찰 제자",
        "role": "martial",
        "line": "접경 순찰은 한 치도 방심할 수 없소."
      },
      {
        "name": "산문지기",
        "role": "commoner",
        "line": "눈보라가 오기 전에 산을 내려가시오."
      }
    ]
  },
  {
    "id": "kongtong",
    "name": "공동산 공동파",
    "region": "감숙 공동산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 55,
    "mapY": 45,
    "desc": "서북 산세에 자리한 오래된 도가 문파.",
    "travelPoint": {"x": -240.8, "z": 0},
    "npcs": [
      {
        "name": "공동파 도사",
        "role": "martial",
        "line": "공동의 권법은 산의 기운을 빌리오."
      },
      {
        "name": "산문 도동",
        "role": "commoner",
        "line": "객당은 저쪽 전각입니다."
      },
      {
        "name": "연무장 제자",
        "role": "martial",
        "line": "한 수 가르침을 청하겠소."
      }
    ]
  },
  {
    "id": "qingcheng",
    "name": "청성산 청성파",
    "region": "사천 청성산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 52,
    "mapY": 56,
    "desc": "푸른 산세와 검술로 이름난 문파.",
    "travelPoint": {"x": 0, "z": 196},
    "npcs": [
      {
        "name": "청성파 제자",
        "role": "martial",
        "line": "청성의 검은 소나무처럼 푸르오."
      },
      {
        "name": "산문지기",
        "role": "martial",
        "line": "성도에서 오셨소? 길이 험했을 텐데."
      },
      {
        "name": "차밭 제자",
        "role": "commoner",
        "line": "청성차 한 잔 드시겠소?"
      }
    ]
  },
  {
    "id": "diancang",
    "name": "점창산 점창파",
    "region": "운남 점창산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 47,
    "mapY": 66,
    "desc": "남쪽 먼 산, 점창의 검과 어검술 전설이 깃든 곳.",
    "travelPoint": {"x": 0, "z": 201.6},
    "npcs": [
      {
        "name": "점창파 제자",
        "role": "martial",
        "line": "점창의 검은 구름을 찌릅니다."
      },
      {
        "name": "산문지기",
        "role": "martial",
        "line": "남만 쪽 소문이 심상치 않소."
      },
      {
        "name": "연무장 사형",
        "role": "martial",
        "line": "먼 길 오셨으니 비무 한 판 어떻소?"
      }
    ]
  },
  {
    "id": "gaebang",
    "name": "개방 낙양 분타",
    "region": "하남 낙양 인근",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "beggar_hq",
    "mapX": 62,
    "mapY": 45,
    "desc": "천하 정보가 모이는 개방의 거점. 방주 심도익이 머물고, 낙양 분타주는 따로 있다.",
    "travelPoint": {"x": 0, "z": 173.6},
    "npcs": [
      {
        "name": "개방 방주",
        "role": "martial",
        "line": "개방 방주 심도익이오. 소문값은 비싸지만, 개방 정보는 정확하오."
      },
      {
        "name": "개방 거지",
        "role": "beggar",
        "line": "한 푼만 주시오… 소식은 덤이오."
      },
      {
        "name": "정보원 거지",
        "role": "beggar",
        "line": "어젯밤 표행이 지나갔지요."
      }
    ]
  },
  {
    "id": "magyo_hq",
    "name": "천마신교 본산",
    "region": "서역 접경",
    "faction": "magyo",
    "kind": "magyo",
    "template": "magyo_fortress",
    "mapX": 29,
    "mapY": 35,
    "desc": "산 아래 흑석촌과 세 단 테라스 요새. 강자만이 오르고, 약자는 떨어진다.",
    "travelPoint": {"x": 0, "z": 224},
    "npcs": [
      {
        "name": "마교 호법",
        "role": "martial",
        "line": "교에 들어온 이상, 서열로 말하라."
      },
      {
        "name": "서열전 감독",
        "role": "martial",
        "line": "연무장에서 이기면 자리가 오른다."
      },
      {
        "name": "교도",
        "role": "martial",
        "line": "중원 놈들은 우리를 마두라 부르지."
      }
    ],
    "startSpawn": {
      "x": 0,
      "z": -28
    }
  },
  {
    "id": "magyo_outpost",
    "name": "혈운관 접경 전초",
    "region": "곤륜 서쪽 접경",
    "faction": "magyo",
    "kind": "border",
    "template": "magyo_fortress",
    "mapX": 34,
    "mapY": 37,
    "desc": "천마신교가 중원으로 나가는 길목에 세운 접경 전초. 교도·사파 상인·정보상이 섞이고, 정파인은 경고부터 받는다.",
    "travelPoint": {"x": 0, "z": 95.2},
    "npcs": [
      {
        "name": "혈운관 대장",
        "role": "martial",
        "line": "교의 전초에 온 것을 환영한다. 서열은 본산에서, 일은 여기서 쌓아라."
      },
      {
        "name": "전초 순찰 교도",
        "role": "martial",
        "line": "접경은 본산과 다르다. 정파 순찰도, 사파 장사꾼도 오간다."
      },
      {
        "name": "암시장 상인",
        "role": "sapa",
        "line": "마교 물건도 중원 물건도 다 있소. 값만 치르시오."
      }
    ],
    "startSpawn": {
      "x": 0,
      "z": 42
    }
  },
  {
    "id": "border_market",
    "name": "황사진 접경 시장",
    "region": "곤륜 서쪽 길목",
    "faction": "neutral",
    "kind": "border",
    "template": "city",
    "mapX": 38,
    "mapY": 41,
    "desc": "곤륜 순찰과 마교 연락책, 사파 상인이 같은 장터에서 마주치는 접경 시장. 거래는 되지만 서로를 놓치지 않는다.",
    "travelPoint": {"x": 0, "z": 95.2},
    "npcs": [
      {
        "name": "곤륜 순찰 제자",
        "role": "martial",
        "line": "시장에서는 검을 거두시오. 마교 놈들도 여기서는 장사꾼 행세를 하니."
      },
      {
        "name": "서역 상회 행수",
        "role": "martial",
        "line": "상회 일로 오셨소? 교의 전언이라면 조용히 전하시오."
      },
      {
        "name": "접경 정보상",
        "role": "sapa",
        "line": "접경 소식은 비싸오. 정파 순찰 동선부터 마교 보급까지."
      }
    ],
    "startSpawn": {
      "x": 0,
      "z": 42
    }
  },
  {
    "id": "nokrim",
    "name": "녹림 산채",
    "region": "태행산",
    "faction": "sapa",
    "kind": "sapa",
    "template": "bandit_stockade",
    "mapX": 64,
    "mapY": 40,
    "desc": "산길을 지키는 녹림의 산채. 통행료가 곧 질서다.",
    "travelPoint": {"x": 0, "z": 173.6},
    "npcs": [
      {
        "name": "녹림 채주",
        "role": "sapa",
        "line": "산길은 우리 땅이오. 통행료는 섭섭지 않게."
      },
      {
        "name": "산채 졸개",
        "role": "sapa",
        "line": "채주님 심기를 거스르지 마시오."
      },
      {
        "name": "망보기",
        "role": "sapa",
        "line": "표행이 오는지 망보는 중이오."
      }
    ]
  },
  {
    "id": "heukdo",
    "name": "흑도 뒷골목",
    "region": "개봉 뒷골목",
    "faction": "sapa",
    "kind": "sapa",
    "template": "alley_city",
    "mapX": 66,
    "mapY": 48,
    "desc": "기루와 도박장, 암시장이 얽힌 사파의 거리.",
    "travelPoint": {"x": 0, "z": 173.6},
    "npcs": [
      {
        "name": "흑도 왈패",
        "role": "sapa",
        "line": "여긴 우리 구역이오. 신용만 지키면 거래는 환영이오."
      },
      {
        "name": "도박장 문지기",
        "role": "sapa",
        "line": "한 판 하시겠소? 빚은 몸으로 갚는 거요."
      },
      {
        "name": "암시장 상인",
        "role": "sapa",
        "line": "묻지 말고, 값만 치르시오."
      }
    ],
    "startSpawn": {
      "x": -50.4,
      "z": 0
    }
  },
  {
    "id": "surochae",
    "name": "수로채 나루터",
    "region": "장강 나루",
    "faction": "sapa",
    "kind": "sapa",
    "template": "dock",
    "mapX": 69,
    "mapY": 53,
    "desc": "강을 지배하는 수로채의 나루터. 배와 짐이 오간다.",
    "travelPoint": {"x": -22.4, "z": 173.6},
    "npcs": [
      {
        "name": "수로채 두목",
        "role": "sapa",
        "line": "강 위에서는 우리 법이 통하오."
      },
      {
        "name": "뱃사공",
        "role": "sapa",
        "line": "물살이 거세니 짐을 단단히 묶으시오."
      },
      {
        "name": "짐꾼",
        "role": "commoner",
        "line": "표행 짐이 산더미요."
      }
    ]
  },
  {
    "id": "hangzhou",
    "name": "항주",
    "region": "강남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 72,
    "mapY": 57,
    "desc": "서호의 물빛과 상단이 모이는 강남의 대도시.",
    "travelPoint": {"x": 0, "z": 369.6},
    "npcs": [
      {
        "name": "항주 상인",
        "role": "commoner",
        "line": "강남 비단은 항주가 제일이오."
      },
      {
        "name": "객잔 점소이",
        "role": "commoner",
        "line": "서호 구경은 배를 타야 제맛이죠."
      },
      {
        "name": "표국 표사",
        "role": "martial",
        "line": "표행 호위라면 우리 표국이오."
      }
    ]
  },
  {
    "id": "xian",
    "name": "서안",
    "region": "관중",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 57,
    "mapY": 48,
    "desc": "옛 장안. 서역으로 가는 길과 강호의 길이 갈라진다.",
    "travelPoint": {"x": 0, "z": 280},
    "npcs": [
      {
        "name": "서안 상인",
        "role": "commoner",
        "line": "서역 물건도, 중원 물건도 다 있소."
      },
      {
        "name": "성문 병사",
        "role": "commoner",
        "line": "관무불가침이라지만, 성문에서는 예를 갖추시오."
      },
      {
        "name": "표국 표사",
        "role": "martial",
        "line": "곤륜 쪽 표행은 험하오."
      }
    ]
  },
  {
    "id": "luoyang",
    "name": "낙양",
    "region": "하남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 62,
    "mapY": 46,
    "desc": "모란과 고도가 함께 있는 중원의 중심 도시.",
    "travelPoint": {"x": 0, "z": 280},
    "npcs": [
      {
        "name": "낙양 상인",
        "role": "commoner",
        "line": "낙양 모란이 필 때면 천하가 모이오."
      },
      {
        "name": "객잔 점소이",
        "role": "commoner",
        "line": "소림에서 오셨소? 방이 있소."
      },
      {
        "name": "순찰 관졸",
        "role": "commoner",
        "line": "관아는 강호 일에 잘 끼지 않소."
      }
    ]
  },
  {
    "id": "kaifeng",
    "name": "개봉",
    "region": "하남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 65,
    "mapY": 46,
    "desc": "번화한 시전과 뒷골목이 맞붙은 도시.",
    "travelPoint": {"x": 0, "z": 280},
    "npcs": [
      {
        "name": "개봉 상인",
        "role": "commoner",
        "line": "시전은 번화하고, 뒷골목은 조심하시오."
      },
      {
        "name": "객잔 점소이",
        "role": "commoner",
        "line": "흑도 쪽으로는 밤에 가지 마시오."
      },
      {
        "name": "표국 표사",
        "role": "martial",
        "line": "개봉에서 항주까지 표행이 잦소."
      }
    ]
  },
  {
    "id": "chengdu",
    "name": "성도",
    "region": "사천",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 52,
    "mapY": 55,
    "desc": "풍요로운 분지의 도시. 청성과 아미로 가는 길목.",
    "travelPoint": {"x": 0, "z": 280},
    "npcs": [
      {
        "name": "성도 상인",
        "role": "commoner",
        "line": "사천 음식은 맵고, 인심은 후하오."
      },
      {
        "name": "객잔 점소이",
        "role": "commoner",
        "line": "아미산 가실 거면 아침 일찍 나서시오."
      },
      {
        "name": "약재상",
        "role": "commoner",
        "line": "좋은 약재가 들어왔소."
      }
    ]
  },
  {
    "id": "suzhou",
    "name": "소주",
    "region": "강남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 73,
    "mapY": 55,
    "desc": "운하와 정원이 얽힌 수향 도시.",
    "travelPoint": {"x": 0, "z": 280},
    "npcs": [
      {
        "name": "소주 상인",
        "role": "commoner",
        "line": "소주 비단과 정원은 천하제일이오."
      },
      {
        "name": "뱃사공",
        "role": "commoner",
        "line": "운하를 따라 가면 항주요."
      },
      {
        "name": "객잔 점소이",
        "role": "commoner",
        "line": "물가 객잔이 운치 있소."
      }
    ]
  },
  {
    "id": "nanman",
    "name": "남만",
    "region": "남쪽 밀림",
    "faction": "seoe",
    "kind": "seoe",
    "template": "jungle",
    "mapX": 48,
    "mapY": 71,
    "desc": "독과 고독, 밀림의 세외세력. 중원의 법이 닿지 않는다.",
    "travelPoint": {"x": 0, "z": 173.6},
    "npcs": [
      {
        "name": "남만 전사",
        "role": "martial",
        "line": "밀림에서는 독을 조심하라."
      },
      {
        "name": "고독 술사",
        "role": "martial",
        "line": "중원인의 피는… 농담이오. 약을 사겠소?"
      },
      {
        "name": "길잡이",
        "role": "commoner",
        "line": "밀림 길은 내가 안내하겠소."
      }
    ]
  },
  {
    "id": "bukhae",
    "name": "북해빙궁",
    "region": "북해",
    "faction": "seoe",
    "kind": "seoe",
    "template": "ice_palace",
    "mapX": 72,
    "mapY": 17,
    "desc": "얼음 궁전과 빙공의 세외세력. 차갑고 폐쇄적이다.",
    "travelPoint": {"x": 0, "z": 173.6},
    "npcs": [
      {
        "name": "빙궁 제자",
        "role": "martial",
        "line": "빙궁의 문은 쉽게 열리지 않는다."
      },
      {
        "name": "빙궁 문지기",
        "role": "martial",
        "line": "중원인은 용건을 말하라."
      },
      {
        "name": "설원 사냥꾼",
        "role": "commoner",
        "line": "북해 바람은 뼈까지 시리오."
      }
    ]
  },
  {
    "id": "yangzhou",
    "name": "양주",
    "region": "강남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 71,
    "mapY": 51,
    "desc": "대운하와 장강이 만나는 강남 최대 염업·풍류 도시. 이십사교와 수서호가 유명하다.",
    "travelPoint": {"x": 0, "z": 271.6},
    "npcs": [
      {
        "name": "염상 회주",
        "role": "commoner",
        "line": "강남 소금은 다 우리 손을 거치오."
      },
      {
        "name": "뱃사공",
        "role": "commoner",
        "line": "대운하 배는 내가 맡소."
      },
      {
        "name": "개방 거지",
        "role": "beggar",
        "line": "양주 소문은 내가 빠르오."
      }
    ]
  },
  {
    "id": "nanjing",
    "name": "남경",
    "region": "강남",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 70,
    "mapY": 52,
    "desc": "육조고도 금릉. 진회하 밤뱃놀이와 무림맹 강남본부, 내성벽 황성이 자리한 대도시.",
    "travelPoint": {"x": 0, "z": 294},
    "npcs": [
      {
        "name": "금릉 총포두",
        "role": "martial",
        "line": "금릉 황성 내에선 한 치의 소란도 용납 못 한다."
      },
      {
        "name": "뱃사공",
        "role": "commoner",
        "line": "진회하 야간 뱃놀이요."
      },
      {
        "name": "유리탑 승려",
        "role": "commoner",
        "line": "밤마다 등불을 밝혀 천리를 비추던 금릉의 유리탑이오."
      }
    ]
  },
  {
    "id": "wuhan",
    "name": "무한",
    "region": "호북",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 65,
    "mapY": 55,
    "desc": "장강과 한수가 합류하는 삼진회두. 황학루와 한구 나루터로 사방의 강호인이 모인다.",
    "travelPoint": {"x": 0, "z": 271.6},
    "npcs": [
      {
        "name": "황학루지기",
        "role": "commoner",
        "line": "천하 명루 황학루에 오신 걸 환영하오."
      },
      {
        "name": "무창 포두",
        "role": "martial",
        "line": "수로가 넓으니 수적 조심하시오."
      },
      {
        "name": "뱃사공",
        "role": "commoner",
        "line": "장강 나루터요."
      }
    ]
  },
  {
    "id": "chongqing",
    "name": "중경",
    "region": "사천",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 56,
    "mapY": 58,
    "desc": "안개 낀 절벽 산성. 가릉강 협곡과 홍애동, 계단식 시가지가 특징이다.",
    "travelPoint": {"x": 0, "z": 271.6},
    "npcs": [
      {
        "name": "산성 포두",
        "role": "martial",
        "line": "험한 산성에서 범죄는 용납 못 한다."
      },
      {
        "name": "홍애동객잔 주인",
        "role": "commoner",
        "line": "밤에 불 켜지면 장관이오."
      },
      {
        "name": "조천문 망루지기",
        "role": "commoner",
        "line": "안개 낀 가릉강 합류점을 지키는 거대 망루요."
      }
    ]
  },
  {
    "id": "jinan",
    "name": "제남",
    "region": "산동",
    "faction": "neutral",
    "kind": "city",
    "template": "city",
    "mapX": 68,
    "mapY": 42,
    "desc": "산동 무림의 중심지. 표돌천과 대형 비무대로 북방 호걸들이 몰려든다.",
    "travelPoint": {"x": 0, "z": 282.8},
    "npcs": [
      {
        "name": "제남 포두",
        "role": "martial",
        "line": "산동 호걸이라도 법은 지켜야 하오."
      },
      {
        "name": "호걸객잔 주인",
        "role": "commoner",
        "line": "큰 사발에 술 한 잔 받으시오!"
      },
      {
        "name": "초연루지기",
        "role": "commoner",
        "line": "대명호와 표돌천을 내려다보는 제남의 명루요."
      }
    ]
  },
  {
    "id": "namgung",
    "name": "남궁세가",
    "region": "안휘 합비",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 67,
    "mapY": 52,
    "desc": "안휘의 강검 명가. 중검의 철학으로 무림맹 정파 정치의 한 축을 세운다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "남궁 가주 남궁태",
        "role": "martial",
        "line": "남궁세가의 문은 검을 아는 자에게만 열린다. 무림맹의 일은 이 몸이 맡는다."
      },
      {
        "name": "남궁세가 장로 남궁진",
        "role": "martial",
        "line": "철검은 화려하지 않으나 십이식이 이어지면 빈틈이 없다."
      },
      {
        "name": "남궁세가 수제자 남궁하",
        "role": "martial",
        "line": "가주님은 대전에서 손님을 기다리신다. 검을 거두고 들어가시오."
      }
    ]
  },
  {
    "id": "peng",
    "name": "하북팽가",
    "region": "하북",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 66,
    "mapY": 43,
    "desc": "하북의 패도 명가. 호랑이를 벗 삼아 도법을 닦고 황보세가와 견제한다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "팽가 가주 팽천웅",
        "role": "martial",
        "line": "하북의 산은 호랑이가 많다. 오호단문도는 그 호랑이에게 배운 도법이다."
      },
      {
        "name": "팽가 장로 팽호",
        "role": "martial",
        "line": "황보세가 놈들이 또 금나를 자랑하러 왔는가?"
      },
      {
        "name": "팽가 수제자 팽석",
        "role": "martial",
        "line": "호랑이 사냥은 겁쟁이한테 맡기지 않는다."
      }
    ]
  },
  {
    "id": "zhuge",
    "name": "제갈세가",
    "region": "호북 양양",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 62,
    "mapY": 51,
    "desc": "양양의 기문 명가. 진식과 기관, 조사로 사마세가와 숙적이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "제갈 가주 제갈현",
        "role": "martial",
        "line": "기문은 하늘의 이치를 적은 글이다. 사마세가가 탐내는 이유도 그 때문이지."
      },
      {
        "name": "제갈세가 장로 제갈기",
        "role": "martial",
        "line": "기관진식을 밟으면 한 치 앞도 보이지 않는다."
      },
      {
        "name": "제갈세가 수제자 제갈연",
        "role": "martial",
        "line": "천기보법은 산천의 기운을 읽는 데서 시작된다."
      }
    ]
  },
  {
    "id": "murong",
    "name": "모용세가 연자오",
    "region": "소주 연자오",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 74,
    "mapY": 56,
    "desc": "소주 연자오의 세가. 두전성이의 명성 뒤로 옛 연나라 복위의 야심을 감춘다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "모용 가주 모용복",
        "role": "martial",
        "line": "연자오의 물길은 오래된 꿈을 싣고 흐른다."
      },
      {
        "name": "모용세가 장로 모용수",
        "role": "martial",
        "line": "두전성이는 별을 옮기듯 상대의 중심을 흩는다."
      },
      {
        "name": "모용세가 수제자 모용연",
        "role": "martial",
        "line": "가주님의 뜻은 아직 강호에 드러내지 않는다."
      }
    ]
  },
  {
    "id": "huangbo",
    "name": "황보세가",
    "region": "산동 제남",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 70,
    "mapY": 42,
    "desc": "제남의 권장 명가. 금나와 권장으로 이름났고 하북팽가와 라이벌이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "황보 가주 황보열",
        "role": "martial",
        "line": "산동의 권장은 황보세가 소리 한 번이면 그쳤다."
      },
      {
        "name": "황보세가 장로 황보철",
        "role": "martial",
        "line": "벽력신장은 손끝에서 천둥을 일으킨다."
      },
      {
        "name": "황보세가 수제자 황보걸",
        "role": "martial",
        "line": "천왕권을 익히려면 금나의 기반부터 쌓아야 한다."
      }
    ]
  },
  {
    "id": "mandok",
    "name": "만독문",
    "region": "남만 접경",
    "faction": "sapa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 49,
    "mapY": 62,
    "desc": "남만과 점창 접경의 사파 독문. 만 가지 독을 다루며 사천당가와 숙원을 쌓았다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "만독문 문주 만독노인",
        "role": "sapa",
        "line": "만 가지 독이라… 네 몸에는 몇 가지나 들었겠느냐?"
      },
      {
        "name": "만독문 장로 독사수",
        "role": "sapa",
        "line": "점창과 남만의 길목은 독에게 편한 곳이지."
      },
      {
        "name": "만독문 접선책 독아",
        "role": "sapa",
        "line": "사천당가의 독은 정제됐고, 우리 독은 살아 있다."
      }
    ]
  },
  {
    "id": "sima",
    "name": "사마세가",
    "region": "중원 사도",
    "faction": "sapa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 64,
    "mapY": 50,
    "desc": "중원 외곽 사도의 명가. 사도맹 참모 장원을 배출하고 제갈세가와 숙적이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "사마 가주 사마암",
        "role": "sapa",
        "line": "칼은 대놓고 겨루는 도구가 아니다. 사도맹의 참모 장원도 그걸 안다."
      },
      {
        "name": "사마세가 장로 사마혼",
        "role": "sapa",
        "line": "제갈세가가 기문을 자랑할수록 우리 사마기문진의 값이 오르지."
      },
      {
        "name": "사마세가 수제자 사마린",
        "role": "sapa",
        "line": "암영필법은 종이 위에 먹을 찍지 않고 상대의 숨에 찍는다."
      }
    ]
  },
  {
    "id": "yue",
    "name": "산동악가",
    "region": "산동 운주",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 67,
    "mapY": 45,
    "desc": "악비의 후예를 자처하는 산동의 충신 무가. 악가창법으로 창을 나누며 충의를 가훈으로 삼는다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "악가 가주 악승앙",
        "role": "martial",
        "line": "악가는 창끝에 충의를 새긴다. 무림맹이 부르면 이 몸은 밤에도 간다."
      },
      {
        "name": "악가 장로 악현",
        "role": "martial",
        "line": "악가창법은 대충 찌르지 않는다. 한 번 찌르면 반드시 꿰뚫는다."
      },
      {
        "name": "악가 수제자 악운",
        "role": "martial",
        "line": "가주님은 연무장에서 창을 가다듬고 계신다. 장병을 들고 가시오."
      }
    ]
  },
  {
    "id": "yan",
    "name": "진주언가",
    "region": "감숙 황하변",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 51,
    "mapY": 40,
    "desc": "감숙 황하 북안의 변경 명가. 말 위의 도법과 야간 암기로 변방의 산적과 마교 척후를 베어 왔다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "언가 가주 언철",
        "role": "martial",
        "line": "진주 언가는 관도 대신 말발굽으로 이름을 남겼다. 변경에서는 검보다 도가 빠르다."
      },
      {
        "name": "언가 장로 언백",
        "role": "martial",
        "line": "밤 산길에서 언가의 비도를 본 자는 다시 새벽을 보지 못하지."
      },
      {
        "name": "언가 수제자 언풍",
        "role": "martial",
        "line": "석양이 지면 서북의 사내들은 말부터 준비한다. 가주님도 산도록 기다리신다."
      }
    ]
  },
  {
    "id": "ximen",
    "name": "서문세가",
    "region": "중원 서북 진령",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 60,
    "mapY": 49,
    "desc": "진령산록의 냉철한 검문 명가. 서문씨의 쾌검 한 자루가 남궁세가의 중검과 검명을 다툰다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "서문 가주 서문결",
        "role": "martial",
        "line": "서문의 검은 감정을 싣지 않는다. 차가워야 빠르고, 빨라야 끝난다."
      },
      {
        "name": "서문세가 장로 서문한",
        "role": "martial",
        "line": "남궁세가가 검명을 자랑하거든 이 노인의 쾌검을 한 번 보라 이르시오."
      },
      {
        "name": "서문세가 수제자 서문청",
        "role": "martial",
        "line": "가주님은 청석당에서 검을 갈고 계신다. 손님의 검도 보아 주실 것이다."
      }
    ]
  },
  {
    "id": "taishan",
    "name": "태산파",
    "region": "산동 태산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 69,
    "mapY": 45,
    "desc": "산동 태산의 동악 검파. 웅대한 태산검법으로 오악검파의 동쪽 기둥을 지킨다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "태산파 장문인 청허",
        "role": "martial",
        "line": "태산검법은 산처럼 무겁고 바람처럼 빠르다. 겉보기로 판단하지 마시오."
      },
      {
        "name": "태산파 장로 옥석",
        "role": "martial",
        "line": "화산이 기교를 자랑할 때 우리 태산은 검의 무게로 답해 왔다."
      },
      {
        "name": "태산파 수제자 운송",
        "role": "martial",
        "line": "장문인께서 천주봉 아래 연무장에서 기다리신다. 검을 들고 오르시오."
      }
    ]
  },
  {
    "id": "hengshan_s",
    "name": "형산파",
    "region": "호남 형산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 62,
    "mapY": 65,
    "desc": "호남 형산의 남악 검파. 운무를 가르는 회풍낙안검으로 오악검파의 남쪽을 지킨다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "형산파 장문인 유정풍",
        "role": "martial",
        "line": "형산의 검은 운무 속에서 피어난다. 보이지 않을 때 이미 베였음을 알 뿐."
      },
      {
        "name": "형산파 장로 신목",
        "role": "martial",
        "line": "회풍낙안검은 기러기로도 베고 안개로도 베지. 오악검파 남쪽은 우리가 지킨다."
      },
      {
        "name": "형산파 수제자 유운",
        "role": "martial",
        "line": "장문인께서 운무대에서 기다리신다. 발밑이 미끄러우니 조심하시오."
      }
    ]
  },
  {
    "id": "hengshan_n",
    "name": "항산파",
    "region": "산서 항산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 62,
    "mapY": 37,
    "desc": "산서 항산의 북악 검파. 여승 검진으로 이름난 수비 검법이 오악검파의 북쪽을 지킨다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "항산파 장문인 정현",
        "role": "martial",
        "line": "항산의 검은 먼저 지키고, 끝내 단칼에 결판짓는다. 서두르지 마시오."
      },
      {
        "name": "항산파 장로 혜안",
        "role": "martial",
        "line": "검진은 혼자 세워서는 안 된다. 너와 나, 그리고 이 검 하나면 충분하다."
      },
      {
        "name": "항산파 수제자 정운",
        "role": "martial",
        "line": "장문인께서 북봉의 검진대에서 기다리신다. 검을 거두고 오르시오."
      }
    ]
  },
  {
    "id": "songshan_sword",
    "name": "숭산검파",
    "region": "하남 숭산 남록",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 63,
    "mapY": 50,
    "desc": "하남 숭산 남록의 중악 검파. 소림사와 같은 산자락에 자리하나 문을 달리한 중후한 숭산검법이 가풍이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "숭산검파 장문인 좌송",
        "role": "martial",
        "line": "같은 숭산이라도 소림은 불문이고 우리는 검문이다. 길이 다르니 섞이지 마시오."
      },
      {
        "name": "숭산검파 장로 탕호",
        "role": "martial",
        "line": "중악검은 산을 내려찍는 검이다. 겉이 무거워야 속이 빠르다."
      },
      {
        "name": "숭산검파 수제자 좌명",
        "role": "martial",
        "line": "장문인께서 남록 연무장에서 기다리신다. 소림 쪽 길과 헷갈리지 마시오."
      }
    ]
  },
  {
    "id": "lee_manor",
    "name": "이가장",
    "region": "하남 낙양·개봉 사이",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 64,
    "mapY": 47,
    "desc": "낙양과 개봉 사이 하남 평원에 자리한 중원 대표 무림 장원. 식객을 거두어 무료 숙식을 주고 장원 의뢰와 대리 비무를 맡기며 만금장과 자존심을 다툰다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "이가장 장주 이무영",
        "role": "martial",
        "line": "이가장에 온 걸 환영하오. 식객으로 머물러도 좋고, 의뢰로 이름을 세워도 좋지."
      },
      {
        "name": "이가장 집사 이복",
        "role": "commoner",
        "line": "식객의 방은 객당에 잡아 두었소. 무료 숙식과 일당은 장주님 뜻으로 치러지오."
      },
      {
        "name": "이가장 문지기 이칠",
        "role": "martial",
        "line": "의뢰는 장주님께, 대리 비무는 집사님께 말하시오. 만금장 도전장은 여기서 받소."
      }
    ]
  },
  {
    "id": "mangeum_manor",
    "name": "만금장",
    "region": "강소 태호 서안",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 70,
    "mapY": 55,
    "desc": "양주와 소주 사이 강소 내륙, 태호 서안의 강남 거상 장원. 표행 기착지로 쓰이며 식객 대리 비무의 상금이 강호에서 가장 후하다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "만금장 장주 금보화",
        "role": "martial",
        "line": "금은 내 손을 거쳐 강남을 돌아도, 사람의 의리는 값을 매기지 않지."
      },
      {
        "name": "만금장 무사두목 철곤",
        "role": "martial",
        "line": "표행 짐은 내가 지킨다. 장원 의뢰든 대리 비무든 칼은 거두고 말부터 하시오."
      },
      {
        "name": "만금장 식객 유엽",
        "role": "martial",
        "line": "여긴 식객 숙식이 공짜고 일당도 나오지. 다만 이가장과의 대리 비무에 나갈 각오는 해야 하오."
      }
    ]
  },
  {
    "id": "cheongpung_manor",
    "name": "청풍장",
    "region": "섬서 서안 외곽",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 57,
    "mapY": 49,
    "desc": "서안 외곽 진령산맥 기슭의 은둔 풍류 장원. 약초밭과 약방을 두고 의술과 은둔 고수의 풍류를 이어 간다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "청풍장 장주 청운선",
        "role": "martial",
        "line": "산 아래 소란을 잊고 싶어 찾아온 이에겐 차 한 잔을, 의술을 배우러 온 이에겐 약초밭을 내주오."
      },
      {
        "name": "청풍장 집사 왕초",
        "role": "commoner",
        "line": "장원 약초밭에서 약재를 캐 오면 일당을 치르오. 식객 숙식은 언제든 열려 있소."
      },
      {
        "name": "청풍장 식객 진목",
        "role": "martial",
        "line": "장원 의뢰는 약초밭의 약재 회수부터 시작하오. 백화장과의 대리 비무에 나가 실력부터 증명하시오."
      }
    ]
  },
  {
    "id": "baekhwa_manor",
    "name": "백화장",
    "region": "절강 항주 외곽",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 69,
    "mapY": 57,
    "desc": "항주 서남 외곽의 강남 원림 장원. 화초와 시회가 열리는 정원에서 식객을 거두며 시회·분쟁 중재 의뢰를 맡긴다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "백화장 장주 백화랑",
        "role": "martial",
        "line": "봄이면 이 정원에 시회가 열리오. 무인이라도 시 한 수는 읊을 줄 알아야 풍류지."
      },
      {
        "name": "백화장 원예사 백소",
        "role": "commoner",
        "line": "화단을 밟지 마시오. 귀한 꽃과 약초가 식객의 무료 숙식과 일당을 먹여 살리오."
      },
      {
        "name": "백화장 문지기 풍천",
        "role": "martial",
        "line": "장원 의뢰는 장주님께, 청풍장과의 대리 비무는 저 문으로 드시오."
      }
    ]
  },
  {
    "id": "cheolsan_manor",
    "name": "철산장",
    "region": "산동 제남·태산 사이",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 67,
    "mapY": 43,
    "desc": "제남과 태산 사이 산동 관도에 선 병기 단련 장원. 대장간 불길을 따라 호위 무사와 식객이 모여든다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "철산장 장주 철웅",
        "role": "martial",
        "line": "이 장원의 검은 두 번 부러지지 않소. 식객으로 머물다 마음에 드는 칼을 하나 골라 가시오."
      },
      {
        "name": "철산장 무사두목 석강",
        "role": "martial",
        "line": "호위 의뢰는 무사두목, 장비 수리는 대장간으로. 태산파와의 비무는 덤이고, 유림장과의 대리 비무는 상금이 더 두둑하지."
      },
      {
        "name": "철산장 문지기 아금",
        "role": "commoner",
        "line": "장원 문을 지키는 아금이오. 주막처럼 쉬다 가셔도 숙식은 공짜, 일당은 장주님이 치르시오."
      }
    ]
  },
  {
    "id": "yurim_manor",
    "name": "유림장",
    "region": "사천 성도·중경 사이",
    "faction": "neutral",
    "kind": "village",
    "template": "mountain_sect",
    "mapX": 54,
    "mapY": 56,
    "desc": "성도와 중경 사이 사천 분지의 대나무 숲 장원. 표국 기착지로 쓰이며 식객들이 죽림에서 수련한다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "유림장 장주 유청풍",
        "role": "martial",
        "line": "죽림은 바람에도 꺾이지 않소. 식객이든 표사든 이 유림장의 문은 누구에게나 열려 있지."
      },
      {
        "name": "유림장 집사 죽원",
        "role": "commoner",
        "line": "표행 기착지로 방을 잡아 두었소. 식객 숙식도 공짜요, 표물 회수 의뢰는 장주님께 말씀드리시오."
      },
      {
        "name": "유림장 식객 엽운",
        "role": "martial",
        "line": "성도 쪽 의뢰가 급하오. 철산장과의 대리 비무에 나가면 일당 외에 인맥도 얻지."
      }
    ]
  },
  {
    "id": "heukjeom_west",
    "name": "십리파 흑점",
    "region": "서북 변경 기련산맥",
    "faction": "sapa",
    "kind": "sapa",
    "template": "mountain_sect",
    "mapX": 34,
    "mapY": 40,
    "desc": "서북 변경 험로의 십리파 흑점. 낮에는 허름한 주막이지만 밤에는 몽한약과 장물, 사파 접선이 오간다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "십리파 흑점 주인 십리귀",
        "role": "sapa",
        "line": "낮에는 국수 한 그릇, 밤에는 값 나가는 이야기. 손님, 지갑보다 목숨을 단단히 묶으시오."
      },
      {
        "name": "십리파 점소이 마삼",
        "role": "sapa",
        "line": "허허, 술에 뭘 탔냐고요? 손님이 값을 제대로 치르면 아무것도 안 탄 셈이오."
      },
      {
        "name": "정체불명의 손님",
        "role": "sapa",
        "line": "…시끄럽게 굴지 마시오. 오늘 밤 접선은 조용해야 하니."
      }
    ]
  },
  {
    "id": "heukjeom_south",
    "name": "청야 흑점",
    "region": "형초·남만 접경 험로",
    "faction": "sapa",
    "kind": "sapa",
    "template": "mountain_sect",
    "mapX": 52,
    "mapY": 62,
    "desc": "형초와 남만을 잇는 산길 험로의 청야 흑점. 낮에는 허름한 주막, 밤에는 장물과 살수 접선이 오가는 위험한 곳이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "청야 흑점 주인 독안",
        "role": "sapa",
        "line": "청야산 밤길은 사람을 삼키는 법이오. 운 좋게 여기 걸어 들어왔으니 한 잔 하시겠소?"
      },
      {
        "name": "청야 점소이 점이",
        "role": "sapa",
        "line": "손님이 뭘 묻는지는 안 들은 걸로 하죠. 다만 은자만 내시면 기억을 되찾아 드릴 수도."
      },
      {
        "name": "정체불명의 손님",
        "role": "sapa",
        "line": "남만 독과 형초의 장물… 오늘 접선할 상대는 당신이 아니오. 조용히 물러나시오."
      }
    ]
  },
  {
    "id": "hainan",
    "name": "해남파",
    "region": "남해 해남도",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 60,
    "mapY": 80,
    "desc": "남해 바다 건너 해남도의 정파 검파. 파도와 해풍을 닮은 유려하고 맑은 검법으로 남해의 관문을 지킨다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "해남파 장문인 해청랑",
        "role": "martial",
        "line": "해남파는 남해의 관문이오. 파도와 해풍을 닮은 검은 물결처럼 유려하되 맺힌 곳은 단단하지. 해풍보와 창해비취검은 바다를 아는 자라야 익히오."
      },
      {
        "name": "해남파 장로 해운수",
        "role": "martial",
        "line": "해풍보는 파도 위를 걷듯 몸을 옮기는 보법이오. 해풍을 읽지 못하면 바다가 먼저 발을 삼키겠지."
      },
      {
        "name": "해남파 수제자 윤파영",
        "role": "martial",
        "line": "파도검은 밀려오는 파도처럼 잇달아 치는 입문 검법입니다. 장문인께서 청랑전 연무장에서 기다리시오."
      }
    ]
  },
  {
    "id": "putuo",
    "name": "보타문",
    "region": "남해 보타산",
    "faction": "jeongpa",
    "kind": "sect",
    "template": "mountain_sect",
    "mapX": 75,
    "mapY": 57,
    "desc": "항주 동쪽 바다 보타산에 자리한 불가 문파. 수월(水月)의 내공과 자비의 장법으로 강호의 상처를 다스리며, 소림의 강맹함·아미의 검세와 다른 치유·음공의 길을 걷는다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "보타문 방장 스님 혜월",
        "role": "martial",
        "line": "보타문은 바다 위 보타산의 불문이오. 소림의 강맹함과 아미의 검세와 달리, 수월심법으로 상처를 다스리고 자비의 장으로 사람을 구제하지."
      },
      {
        "name": "보타문 장로 스님 각안",
        "role": "martial",
        "line": "수월심법은 물에 비친 달을 보듯 마음을 가라앉히는 내공이오. 연화장으로 기세를 흘리고 관음자비장으로 사방을 감싸 안으시오."
      },
      {
        "name": "보타문 수제자 묘음",
        "role": "martial",
        "line": "연화장은 입문 장법이옵니다. 방장 스님께서 대웅보전에서 수월심법을, 장로 스님께서 수월전에서 다음 수를 가르치시오."
      }
    ]
  },
  {
    "id": "blood_cult",
    "name": "혈교 총단",
    "region": "서역 혈해",
    "faction": "blood",
    "kind": "sect",
    "template": "magyo_fortress",
    "mapX": 30,
    "mapY": 41,
    "desc": "곤륜산맥 서쪽 사막 가장자리, 핏빛 호수 혈해(血海) 위에 세운 혈교의 총단. 피의 제사와 흡혈로 광기를 숭배하며, 정파·사파·마교 모두가 공적으로 삼는 피의 집단이다.",
    "travelPoint": {"x": 0, "z": 25},
    "npcs": [
      {
        "name": "혈교 교주 위천혈",
        "role": "martial",
        "line": "혈해(血海)는 만인의 피로 차오른다. 정파도 마교도 사파도 혈교 앞에서는 제물일 뿐. 교주 위천혈이다. 혈해광폭공은 혈제단 위에서만 전하노라."
      },
      {
        "name": "혈교 대호법 강혈수",
        "role": "martial",
        "line": "혈교 흡혈장으로 적의 피를 빨아들이고, 혈제신법으로 제단을 밟아 오르라. 호법 강혈수가 직접 피의 제를 올려 주마."
      },
      {
        "name": "혈교 수제자 백혈아",
        "role": "martial",
        "line": "혈교 흡혈장은 입문 장법입니다. 교주님께서 혈해광폭공을, 대호법님께서 혈제신법을 가르치시오. 총단 혈제단으로 오르시오."
      }
    ]
  }
];

export const WORLD_ROUTES: WorldRoute[] = [
  {
    "from": "inn_village",
    "to": "luoyang",
    "hours": 2
  },
  {
    "from": "inn_village",
    "to": "huashan",
    "hours": 18
  },
  {
    "from": "inn_village",
    "to": "xian",
    "hours": 20
  },
  {
    "from": "inn_village",
    "to": "shaolin",
    "hours": 6
  },
  {
    "from": "inn_village",
    "to": "gaebang",
    "hours": 4
  },
  {
    "from": "inn_village",
    "to": "nokrim",
    "hours": 14
  },
  {
    "from": "inn_village",
    "to": "kaifeng",
    "hours": 16
  },
  {
    "from": "luoyang",
    "to": "shaolin",
    "hours": 3
  },
  {
    "from": "luoyang",
    "to": "gaebang",
    "hours": 1
  },
  {
    "from": "luoyang",
    "to": "kaifeng",
    "hours": 14
  },
  {
    "from": "luoyang",
    "to": "xian",
    "hours": 36
  },
  {
    "from": "luoyang",
    "to": "wudang",
    "hours": 30
  },
  {
    "from": "xian",
    "to": "huashan",
    "hours": 8
  },
  {
    "from": "xian",
    "to": "kongtong",
    "hours": 24
  },
  {
    "from": "xian",
    "to": "kunlun",
    "hours": 96
  },
  {
    "from": "xian",
    "to": "chengdu",
    "hours": 60
  },
  {
    "from": "huashan",
    "to": "kongtong",
    "hours": 30
  },
  {
    "from": "shaolin",
    "to": "nokrim",
    "hours": 18
  },
  {
    "from": "kaifeng",
    "to": "heukdo",
    "hours": 1
  },
  {
    "from": "kaifeng",
    "to": "surochae",
    "hours": 36
  },
  {
    "from": "kaifeng",
    "to": "hangzhou",
    "hours": 72
  },
  {
    "from": "kaifeng",
    "to": "bukhae",
    "hours": 96
  },
  {
    "from": "wudang",
    "to": "chengdu",
    "hours": 48
  },
  {
    "from": "wudang",
    "to": "surochae",
    "hours": 36
  },
  {
    "from": "chengdu",
    "to": "qingcheng",
    "hours": 6
  },
  {
    "from": "chengdu",
    "to": "emei",
    "hours": 18
  },
  {
    "from": "chengdu",
    "to": "diancang",
    "hours": 60
  },
  {
    "from": "qingcheng",
    "to": "emei",
    "hours": 12
  },
  {
    "from": "emei",
    "to": "diancang",
    "hours": 48
  },
  {
    "from": "diancang",
    "to": "nanman",
    "hours": 36
  },
  {
    "from": "hangzhou",
    "to": "suzhou",
    "hours": 12
  },
  {
    "from": "hangzhou",
    "to": "surochae",
    "hours": 24
  },
  {
    "from": "suzhou",
    "to": "surochae",
    "hours": 18
  },
  {
    "from": "nokrim",
    "to": "bukhae",
    "hours": 120
  },
  {
    "from": "magyo_hq",
    "to": "magyo_outpost",
    "hours": 24
  },
  {
    "from": "magyo_outpost",
    "to": "border_market",
    "hours": 20
  },
  {
    "from": "border_market",
    "to": "kunlun",
    "hours": 16
  },
  {
    "from": "kunlun",
    "to": "kongtong",
    "hours": 84
  },
  {
    "from": "yangzhou",
    "to": "suzhou",
    "hours": 18
  },
  {
    "from": "yangzhou",
    "to": "nanjing",
    "hours": 18
  },
  {
    "from": "yangzhou",
    "to": "kaifeng",
    "hours": 18
  },
  {
    "from": "nanjing",
    "to": "suzhou",
    "hours": 18
  },
  {
    "from": "nanjing",
    "to": "hangzhou",
    "hours": 18
  },
  {
    "from": "nanjing",
    "to": "wuhan",
    "hours": 18
  },
  {
    "from": "wuhan",
    "to": "surochae",
    "hours": 18
  },
  {
    "from": "wuhan",
    "to": "wudang",
    "hours": 18
  },
  {
    "from": "wuhan",
    "to": "chongqing",
    "hours": 18
  },
  {
    "from": "chongqing",
    "to": "chengdu",
    "hours": 18
  },
  {
    "from": "chongqing",
    "to": "emei",
    "hours": 18
  },
  {
    "from": "jinan",
    "to": "kaifeng",
    "hours": 18
  },
  {
    "from": "jinan",
    "to": "nokrim",
    "hours": 18
  },
  {
    "from": "jinan",
    "to": "yangzhou",
    "hours": 18
  },
  {
    "from": "namgung",
    "to": "wuhan",
    "hours": 24
  },
  {
    "from": "peng",
    "to": "nokrim",
    "hours": 24
  },
  {
    "from": "peng",
    "to": "bukhae",
    "hours": 96
  },
  {
    "from": "zhuge",
    "to": "wudang",
    "hours": 18
  },
  {
    "from": "huangbo",
    "to": "jinan",
    "hours": 12
  },
  {
    "from": "huangbo",
    "to": "kaifeng",
    "hours": 24
  },
  {
    "from": "mandok",
    "to": "diancang",
    "hours": 24
  },
  {
    "from": "mandok",
    "to": "nanman",
    "hours": 24
  },
  {
    "from": "sima",
    "to": "kaifeng",
    "hours": 24
  },
  {
    "from": "sima",
    "to": "luoyang",
    "hours": 24
  },
  {
    "from": "zhuge",
    "to": "luoyang",
    "hours": 24
  },
  {
    "from": "murong",
    "to": "suzhou",
    "hours": 12
  },
  {
    "from": "murong",
    "to": "hangzhou",
    "hours": 12
  },
  {
    "from": "namgung",
    "to": "luoyang",
    "hours": 30
  },
  {
    "from": "yue",
    "to": "jinan",
    "hours": 12
  },
  {
    "from": "yue",
    "to": "huangbo",
    "hours": 24
  },
  {
    "from": "taishan",
    "to": "jinan",
    "hours": 12
  },
  {
    "from": "taishan",
    "to": "yue",
    "hours": 12
  },
  {
    "from": "ximen",
    "to": "xian",
    "hours": 24
  },
  {
    "from": "ximen",
    "to": "luoyang",
    "hours": 24
  },
  {
    "from": "songshan_sword",
    "to": "shaolin",
    "hours": 12
  },
  {
    "from": "songshan_sword",
    "to": "luoyang",
    "hours": 18
  },
  {
    "from": "hengshan_s",
    "to": "wuhan",
    "hours": 24
  },
  {
    "from": "hengshan_s",
    "to": "chongqing",
    "hours": 60
  },
  {
    "from": "hengshan_n",
    "to": "nokrim",
    "hours": 24
  },
  {
    "from": "hengshan_n",
    "to": "peng",
    "hours": 36
  },
  {
    "from": "yan",
    "to": "kunlun",
    "hours": 96
  },
  {
    "from": "yan",
    "to": "border_market",
    "hours": 120
  },
  {
    "from": "lee_manor",
    "to": "luoyang",
    "hours": 12
  },
  {
    "from": "lee_manor",
    "to": "kaifeng",
    "hours": 6
  },
  {
    "from": "mangeum_manor",
    "to": "suzhou",
    "hours": 12
  },
  {
    "from": "mangeum_manor",
    "to": "hangzhou",
    "hours": 12
  },
  {
    "from": "cheongpung_manor",
    "to": "xian",
    "hours": 12
  },
  {
    "from": "cheongpung_manor",
    "to": "huashan",
    "hours": 18
  },
  {
    "from": "baekhwa_manor",
    "to": "hangzhou",
    "hours": 12
  },
  {
    "from": "baekhwa_manor",
    "to": "nanjing",
    "hours": 24
  },
  {
    "from": "cheolsan_manor",
    "to": "huangbo",
    "hours": 12
  },
  {
    "from": "cheolsan_manor",
    "to": "taishan",
    "hours": 12
  },
  {
    "from": "yurim_manor",
    "to": "chengdu",
    "hours": 18
  },
  {
    "from": "yurim_manor",
    "to": "chongqing",
    "hours": 18
  },
  {
    "from": "heukjeom_west",
    "to": "kunlun",
    "hours": 60
  },
  {
    "from": "heukjeom_west",
    "to": "yan",
    "hours": 72
  },
  {
    "from": "heukjeom_south",
    "to": "chongqing",
    "hours": 36
  },
  {
    "from": "heukjeom_south",
    "to": "mandok",
    "hours": 36
  },
  {
    "from": "hainan",
    "to": "nanman",
    "hours": 96
  },
  {
    "from": "hainan",
    "to": "hangzhou",
    "hours": 120
  },
  {
    "from": "putuo",
    "to": "hangzhou",
    "hours": 24
  },
  {
    "from": "putuo",
    "to": "murong",
    "hours": 12
  },
  {
    "from": "blood_cult",
    "to": "magyo_outpost",
    "hours": 48
  },
  {
    "from": "blood_cult",
    "to": "border_market",
    "hours": 60
  }
];

/** 소속별 시작 거점: 정파=화산 정상, 사파=흑도 뒷골목, 마교=본산, 낭인=항주. */
export const FACTION_START_LOCATION: Record<Faction, string> = {
  jeongpa: "huashan", sapa: "heukdo", magyo: "magyo_hq", nangin: "hangzhou",
};

export function locationById(id: string): WorldLocation | undefined {
  return WORLD_LOCATIONS.find((l) => l.id === id);
}
export function routesFrom(id: string): { to: string; hours: number }[] {
  const out: { to: string; hours: number }[] = [];
  for (const r of WORLD_ROUTES) {
    if (r.from === id) out.push({ to: r.to, hours: r.hours });
    else if (r.to === id) out.push({ to: r.from, hours: r.hours });
  }
  return out;
}

export interface TravelRoute { path: string[]; hours: number }
/** 길 그래프 최단 경로 (다익스트라). 닿을 수 없으면 null. */
export function findRoute(fromId: string, toId: string): TravelRoute | null {
  if (!locationById(fromId) || !locationById(toId)) return null;
  if (fromId === toId) return { path: [fromId], hours: 0 };
  const dist = new Map<string, number>([[fromId, 0]]);
  const prev = new Map<string, string>();
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; cur = id; }
    if (cur === null) return null;
    if (cur === toId) break;
    done.add(cur);
    for (const e of routesFrom(cur)) {
      const nd = best + e.hours;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, cur); }
    }
  }
  const path = [toId];
  while (path[0] !== fromId) path.unshift(prev.get(path[0])!);
  return { path, hours: dist.get(toId)! };
}

/** 이동 중 사건 확률: 길수록 높다. 말/표행 스킵 중에도 길 위 사건은 콘텐츠다. */
export function travelEventChance(hours: number): number {
  return Math.min(0.75, 0.18 + hours / 240);
}
/** rand(0~1)로 이동 사건 판정. 없으면 null. */
export function rollTravelEvent(rand: number, hours: number): TravelEventKind | null {
  if (rand >= travelEventChance(hours)) return null;
  const t = rand / travelEventChance(hours);
  return t < 0.4 ? "ambush" : t < 0.75 ? "toll" : "injured";
}

/**
 * 축약된 길 구간 길이(m): 거리가 멀수록 길지만 기마 이동 기준 실제 30~90초 안에 든다.
 * 도보로 가면 더 오래 걸리고, 그만큼 길 위 사건·기연의 여지가 생긴다.
 */
export function travelRoadLength(hours: number): number {
  return Math.round(260 + Math.min(700, hours * 6));
}
/** 길 구간 지형: 목적지(없으면 출발지) 성격으로 정한다. 절차 생성 팔레트용. */
export function travelTerrain(fromId: string, toId: string): TravelTerrain {
  const to = locationById(toId), from = locationById(fromId);
  const pick = (loc?: WorldLocation): TravelTerrain | null => {
    if (!loc) return null;
    if (loc.template === "jungle") return "jungle";
    if (loc.template === "ice_palace" || loc.id === "kunlun") return "snow";
    if (loc.template === "dock" || loc.id === "hangzhou" || loc.id === "suzhou") return "water";
    if (loc.template === "mountain_sect" || loc.template === "magyo_fortress" ||
        loc.template === "bandit_stockade") return "mountain";
    return null;
  };
  return pick(to) ?? pick(from) ?? "plain";
}

/**
 * 거점 간 직접 이동 시작 (2026-12-26 수정: 말/표행 스킵 진행 바 폐기).
 * 지도에서 목적지를 고르면 축약된 길 구간을 실제로 이동한다.
 * 여정 상태만 만들고, 게임 시간 소모·도착은 advanceTravel이 진행률로 처리한다.
 * 여정 중 목적지 변경/돌아가기는 fromLocationId를 기준으로 다시 호출하면 된다.
 */
export function beginTravel(state: WorldState, toId: string, rand: number): TravelJourney | null {
  const fromId = state.travel ? state.travel.fromLocationId : state.currentLocationId;
  const route = findRoute(fromId, toId);
  if (!route || route.hours === 0) return null;
  const event = rollTravelEvent(rand, route.hours);
  const journey: TravelJourney = {
    fromLocationId: fromId,
    toLocationId: toId,
    path: route.path,
    totalHours: route.hours,
    roadLength: travelRoadLength(route.hours),
    terrain: travelTerrain(fromId, toId),
    progress: 0,
    appliedGameMin: 0,
    event,
    eventAtProgress: event ? 0.35 + rand * 0.3 : null,
    eventDone: false,
  };
  state.travel = journey;
  return journey;
}

/**
 * 여정 진행률(0~1) 반영: 게임 시간은 진행률에 비례해 소모되고(되돌아가도 환불 없음),
 * 사건 지점에 닿으면 사건 종류를 반환한다(호출 쪽이 멈춰 선택/전투 처리).
 * progress>=1이면 도착: 현재 거점 갱신 + 방문 기록 + 여정 종료.
 * 반환: { arrived, event } — event는 이번에 발생한 사건(없으면 null).
 */
export function advanceTravel(
  state: WorldState, progress: number,
): { arrived: boolean; event: TravelEventKind | null } {
  const j = state.travel;
  if (!j) return { arrived: false, event: null };
  j.progress = Math.max(0, Math.min(1, progress));
  const desiredGameMin = hoursToGameMinutes(j.totalHours) * j.progress;
  if (desiredGameMin > j.appliedGameMin) {
    state.gameMinutes += desiredGameMin - j.appliedGameMin;
    j.appliedGameMin = desiredGameMin;
  }
  let event: TravelEventKind | null = null;
  if (j.event && !j.eventDone && j.eventAtProgress !== null && j.progress >= j.eventAtProgress) {
    j.eventDone = true;
    event = j.event;
  }
  if (j.progress >= 1) {
    state.currentLocationId = j.toLocationId;
    if (!state.visitedLocationIds.includes(j.toLocationId))
      state.visitedLocationIds.push(j.toLocationId);
    state.travel = null;
    return { arrived: true, event };
  }
  return { arrived: false, event };
}
