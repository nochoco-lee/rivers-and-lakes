// 실제 지도 기반 지리 골격 (2026-12-26 개편). data/geography.json과 동일 내용 — 테스트가 대조한다.
// 공개 지리 지식 기반 수작업 단순화 데이터다. 구글지도 등 상용 지도 데이터는
// 라이선스 문제로 직접 쓰지 않는다. 좌표는 실제 위경도 대략값, 거리는 축소한다.
// 렌더링 라이브러리 import 금지 (docs/conventions.md).
import type { WorldState, TravelTerrain } from "./types.ts";

export type TerrainKind = TravelTerrain; // plain/mountain/water/jungle/snow/desert

export interface GeoHub { id: string; name: string; lon: number; lat: number }
export interface GeoRange { name: string; height: number; points: [number, number][] }
export interface GeoRiver { id: string; name: string; widthMeters: number; navigable: boolean; danger: number; points: [number, number][] }
export interface GeoPort { id: string; hubId: string; name: string; riverId: string; lon: number; lat: number }
export interface GeoRegion { name: string; terrain: TerrainKind; polygon: [number, number][] }

export const GEOGRAPHY: {
  schemaVersion: 1; note: string; worldScaleMetersPerDegree: number;
  origin: { lon: number; lat: number };
  hubs: GeoHub[]; mountainRanges: GeoRange[]; rivers: GeoRiver[]; regions: GeoRegion[]; ports: GeoPort[];
} = {
  "schemaVersion": 1,
  "note": "공개 지리 지식 기반 수작업 단순화 데이터. 구글지도 등 상용 지도 데이터 직접 사용 아님. 좌표는 실제 위경도 대략값, 거리는 게임적으로 축소한다. 강 폭(widthMeters)·항행 가능 여부·나루터(ports)는 2026-12-27 강 확장+배 운항(spec-review 18번)에서 추가. 2026-12-27 거점 간격 개편: 도시가 커져 거점 경계가 겹치던 문제를 세계 스케일 90→360m/도(4배)로 풀고, 객잔 마을·흑도·청성·소림 좌표를 게임적으로 조금 벌렸다. 여정 게임 시간은 m당 소모를 1/4로 줄여 유지한다. 2026-12-27 마교 접경 거점: 본산(84.0,38.5)과 곤륜(92.0,36.5) 사이에 혈운관 접경 전초(87.2,37.9, 마교 분타)와 황사진 접경 시장(90.0,37.0, 중립 교역·정보 거점)을 추가해 여정을 세 구간으로 나눴다. 중심 간격 742~1,172m로 도착 반경(62m)이 겹치지 않는다.",
  "worldScaleMetersPerDegree": 1008,
  "origin": {
    "lon": 105,
    "lat": 33
  },
  "hubs": [
    {
      "id": "inn_village",
      "name": "객잔 마을",
      "lon": 111.2,
      "lat": 34.55
    },
    {
      "id": "shaolin",
      "name": "숭산 소림사",
      "lon": 113.25,
      "lat": 34.42
    },
    {
      "id": "wudang",
      "name": "무당산 무당파",
      "lon": 111.0,
      "lat": 32.4
    },
    {
      "id": "huashan",
      "name": "화산 화산파",
      "lon": 110.08,
      "lat": 34.48
    },
    {
      "id": "emei",
      "name": "아미산 아미파",
      "lon": 103.48,
      "lat": 29.52
    },
    {
      "id": "kunlun",
      "name": "곤륜산 곤륜파",
      "lon": 92.0,
      "lat": 36.5
    },
    {
      "id": "kongtong",
      "name": "공동산 공동파",
      "lon": 106.5,
      "lat": 35.5
    },
    {
      "id": "qingcheng",
      "name": "청성산 청성파",
      "lon": 103.35,
      "lat": 31.05
    },
    {
      "id": "diancang",
      "name": "점창산 점창파",
      "lon": 100.16,
      "lat": 25.68
    },
    {
      "id": "gaebang",
      "name": "개방 낙양 분타",
      "lon": 111.75,
      "lat": 35.0
    },
    {
      "id": "magyo_hq",
      "name": "천마신교 본산",
      "lon": 84.0,
      "lat": 38.5
    },
    {
      "id": "magyo_outpost",
      "name": "혈운관 접경 전초",
      "lon": 87.2,
      "lat": 37.9
    },
    {
      "id": "border_market",
      "name": "황사진 접경 시장",
      "lon": 90.0,
      "lat": 37.0
    },
    {
      "id": "nokrim",
      "name": "녹림 산채",
      "lon": 113.5,
      "lat": 37.5
    },
    {
      "id": "heukdo",
      "name": "흑도 뒷골목",
      "lon": 114.95,
      "lat": 34.25
    },
    {
      "id": "surochae",
      "name": "수로채 나루터",
      "lon": 116.0,
      "lat": 30.5
    },
    {
      "id": "hangzhou",
      "name": "항주",
      "lon": 120.15,
      "lat": 30.27
    },
    {
      "id": "xian",
      "name": "서안",
      "lon": 108.94,
      "lat": 34.34
    },
    {
      "id": "luoyang",
      "name": "낙양",
      "lon": 112.45,
      "lat": 34.62
    },
    {
      "id": "kaifeng",
      "name": "개봉",
      "lon": 114.3,
      "lat": 34.8
    },
    {
      "id": "chengdu",
      "name": "성도",
      "lon": 104.07,
      "lat": 30.67
    },
    {
      "id": "suzhou",
      "name": "소주",
      "lon": 120.58,
      "lat": 31.3
    },
    {
      "id": "nanman",
      "name": "남만",
      "lon": 101.0,
      "lat": 22.5
    },
    {
      "id": "bukhae",
      "name": "북해빙궁",
      "lon": 120.0,
      "lat": 47.0
    },
    {
      "id": "yangzhou",
      "name": "양주",
      "lon": 119.41,
      "lat": 32.75
    },
    {
      "id": "nanjing",
      "name": "남경",
      "lon": 118.79,
      "lat": 32.06
    },
    {
      "id": "wuhan",
      "name": "무한",
      "lon": 114.3,
      "lat": 30.59
    },
    {
      "id": "chongqing",
      "name": "중경",
      "lon": 106.55,
      "lat": 29.56
    },
    {
      "id": "jinan",
      "name": "제남",
      "lon": 117.12,
      "lat": 36.65
    },
    {
      "id": "namgung",
      "name": "남궁세가",
      "lon": 116.9,
      "lat": 31.7
    },
    {
      "id": "peng",
      "name": "하북팽가",
      "lon": 115.55,
      "lat": 36.75
    },
    {
      "id": "zhuge",
      "name": "제갈세가",
      "lon": 112.3,
      "lat": 32.25
    },
    {
      "id": "murong",
      "name": "모용세가 연자오",
      "lon": 121.2,
      "lat": 30.85
    },
    {
      "id": "huangbo",
      "name": "황보세가",
      "lon": 118.55,
      "lat": 36.35
    },
    {
      "id": "mandok",
      "name": "만독문",
      "lon": 101.3,
      "lat": 24.4
    },
    {
      "id": "sima",
      "name": "사마세가",
      "lon": 113.7,
      "lat": 33.35
    },
    {
      "id": "yue",
      "name": "산동악가",
      "lon": 116.35,
      "lat": 35.75
    },
    {
      "id": "yan",
      "name": "진주언가",
      "lon": 104.9,
      "lat": 37.6
    },
    {
      "id": "ximen",
      "name": "서문세가",
      "lon": 110.8,
      "lat": 33.95
    },
    {
      "id": "taishan",
      "name": "태산파",
      "lon": 117.55,
      "lat": 35.45
    },
    {
      "id": "hengshan_s",
      "name": "형산파",
      "lon": 112.62,
      "lat": 27.2
    },
    {
      "id": "hengshan_n",
      "name": "항산파",
      "lon": 112.9,
      "lat": 38.9
    },
    {
      "id": "songshan_sword",
      "name": "숭산검파",
      "lon": 113.0,
      "lat": 33.75
    },
    {
      "id": "lee_manor",
      "name": "이가장",
      "lon": 113.95,
      "lat": 34.2
    },
    {
      "id": "mangeum_manor",
      "name": "만금장",
      "lon": 119.9,
      "lat": 31.1
    },
    {
      "id": "cheongpung_manor",
      "name": "청풍장",
      "lon": 108.3,
      "lat": 34.0
    },
    {
      "id": "baekhwa_manor",
      "name": "백화장",
      "lon": 119.3,
      "lat": 30.1
    },
    {
      "id": "cheolsan_manor",
      "name": "철산장",
      "lon": 117.6,
      "lat": 36.15
    },
    {
      "id": "yurim_manor",
      "name": "유림장",
      "lon": 105.3,
      "lat": 30.1
    },
    {
      "id": "heukjeom_west",
      "name": "십리파 흑점",
      "lon": 96.5,
      "lat": 38.5
    },
    {
      "id": "heukjeom_south",
      "name": "청야 흑점",
      "lon": 104.2,
      "lat": 26.8
    },
    {
      "id": "hainan",
      "name": "해남파",
      "lon": 110.5,
      "lat": 19.2
    },
    {
      "id": "putuo",
      "name": "보타문",
      "lon": 121.95,
      "lat": 30
    },
    {
      "id": "blood_cult",
      "name": "혈교 총단",
      "lon": 82,
      "lat": 36.2
    }
  ],
  "mountainRanges": [
    {
      "name": "곤륜산맥",
      "height": 4200,
      "points": [
        [
          78,
          36
        ],
        [
          86,
          36.5
        ],
        [
          92,
          36.5
        ],
        [
          98,
          35.5
        ]
      ]
    },
    {
      "name": "천산산맥",
      "height": 4000,
      "points": [
        [
          80,
          42
        ],
        [
          86,
          43
        ],
        [
          92,
          43.5
        ]
      ]
    },
    {
      "name": "기련산맥",
      "height": 3800,
      "points": [
        [
          95,
          38.5
        ],
        [
          100,
          37.5
        ],
        [
          103,
          36.5
        ]
      ]
    },
    {
      "name": "진령산맥",
      "height": 2600,
      "points": [
        [
          104,
          33.6
        ],
        [
          107,
          33.7
        ],
        [
          109.5,
          33.9
        ],
        [
          111,
          34.0
        ]
      ]
    },
    {
      "name": "태행산맥",
      "height": 2200,
      "points": [
        [
          112.5,
          39.5
        ],
        [
          113.5,
          37.5
        ],
        [
          113.8,
          35.5
        ]
      ]
    },
    {
      "name": "숭산",
      "height": 1500,
      "points": [
        [
          112.7,
          34.5
        ],
        [
          113.03,
          34.51
        ],
        [
          113.3,
          34.6
        ]
      ]
    },
    {
      "name": "무당산·대파산",
      "height": 2000,
      "points": [
        [
          108,
          32.0
        ],
        [
          111,
          32.4
        ],
        [
          113.5,
          31.8
        ]
      ]
    },
    {
      "name": "횡단산맥·운남고원",
      "height": 3200,
      "points": [
        [
          98,
          29
        ],
        [
          100.16,
          25.68
        ],
        [
          102,
          24
        ]
      ]
    },
    {
      "name": "사천 서부 산지",
      "height": 3000,
      "points": [
        [
          102.5,
          31.5
        ],
        [
          103.48,
          29.52
        ],
        [
          103.57,
          30.9
        ]
      ]
    },
    {
      "name": "공동산·육반산",
      "height": 2400,
      "points": [
        [
          105.5,
          36
        ],
        [
          106.5,
          35.5
        ],
        [
          107.5,
          35
        ]
      ]
    },
    {
      "name": "대흥안령",
      "height": 1800,
      "points": [
        [
          119,
          50
        ],
        [
          121,
          47
        ],
        [
          123,
          44
        ]
      ]
    },
    {
      "name": "화산",
      "height": 2150,
      "points": [
        [
          109.9,
          34.4
        ],
        [
          110.08,
          34.48
        ],
        [
          110.3,
          34.55
        ]
      ]
    }
  ],
  "rivers": [
    {
      "id": "huanghe",
      "name": "황하",
      "widthMeters": 56,
      "navigable": true,
      "danger": 0.35,
      "points": [
        [
          96,
          36
        ],
        [
          103,
          36.5
        ],
        [
          106.5,
          38
        ],
        [
          110,
          40.5
        ],
        [
          111,
          38
        ],
        [
          110.5,
          35
        ],
        [
          112.5,
          34.8
        ],
        [
          114.3,
          34.9
        ],
        [
          117,
          37
        ],
        [
          119,
          37.8
        ]
      ]
    },
    {
      "id": "janggang",
      "name": "장강",
      "widthMeters": 64,
      "navigable": true,
      "danger": 0.55,
      "points": [
        [
          97,
          32.5
        ],
        [
          101,
          29.5
        ],
        [
          104,
          29.3
        ],
        [
          106.5,
          29.6
        ],
        [
          108.9,
          30.7
        ],
        [
          111.3,
          30.7
        ],
        [
          114.3,
          30.6
        ],
        [
          116,
          30.5
        ],
        [
          118.8,
          32.1
        ],
        [
          120.5,
          31.8
        ],
        [
          121.8,
          31.2
        ]
      ]
    },
    {
      "id": "wei",
      "name": "위수",
      "widthMeters": 32,
      "navigable": true,
      "danger": 0.2,
      "points": [
        [
          104.5,
          34.8
        ],
        [
          106.5,
          34.6
        ],
        [
          108.94,
          34.34
        ],
        [
          110.2,
          34.6
        ]
      ]
    },
    {
      "id": "hanshu",
      "name": "한수",
      "widthMeters": 40,
      "navigable": true,
      "danger": 0.4,
      "points": [
        [
          107,
          33
        ],
        [
          110,
          32.6
        ],
        [
          111,
          32.4
        ],
        [
          114.3,
          30.6
        ]
      ]
    },
    {
      "id": "canal",
      "name": "강남 운하·수향",
      "widthMeters": 28,
      "navigable": true,
      "danger": 0.25,
      "points": [
        [
          119.45,
          31.985
        ],
        [
          119.5,
          31.5
        ],
        [
          120.58,
          31.3
        ],
        [
          120.15,
          30.27
        ]
      ]
    },
    {
      "id": "zhujiang",
      "name": "주강 상류",
      "widthMeters": 44,
      "navigable": true,
      "danger": 0.3,
      "points": [
        [
          102,
          24
        ],
        [
          106,
          23.5
        ],
        [
          110,
          23.2
        ],
        [
          113.3,
          23.1
        ]
      ]
    },
    {
      "id": "minjiang",
      "name": "민강",
      "widthMeters": 30,
      "navigable": true,
      "danger": 0.3,
      "points": [
        [
          103.57,
          30.9
        ],
        [
          104.07,
          30.67
        ],
        [
          103.95,
          29.95
        ],
        [
          104.0,
          29.3
        ]
      ]
    },
    {
      "id": "grand_canal",
      "name": "대운하·변하",
      "widthMeters": 26,
      "navigable": true,
      "danger": 0.35,
      "points": [
        [
          114.3,
          34.8
        ],
        [
          115.4,
          33.9
        ],
        [
          116.8,
          33.0
        ],
        [
          119.41,
          32.75
        ],
        [
          119.45,
          31.985
        ]
      ]
    }
  ],
  "regions": [
    {
      "name": "강남 수향",
      "terrain": "water",
      "polygon": [
        [
          116,
          33.5
        ],
        [
          122,
          33.5
        ],
        [
          122,
          28
        ],
        [
          117,
          28
        ]
      ]
    },
    {
      "name": "사천분지",
      "terrain": "plain",
      "polygon": [
        [
          103.8,
          31.8
        ],
        [
          107,
          31.5
        ],
        [
          107,
          29
        ],
        [
          104.2,
          28.8
        ]
      ]
    },
    {
      "name": "관중평원",
      "terrain": "plain",
      "polygon": [
        [
          107,
          35.2
        ],
        [
          110.5,
          35.2
        ],
        [
          110.5,
          33.9
        ],
        [
          107,
          33.9
        ]
      ]
    },
    {
      "name": "화북평원",
      "terrain": "plain",
      "polygon": [
        [
          111.5,
          40
        ],
        [
          120,
          40
        ],
        [
          120,
          33
        ],
        [
          112,
          33
        ]
      ]
    },
    {
      "name": "타림분지 사막",
      "terrain": "desert",
      "polygon": [
        [
          75,
          42.5
        ],
        [
          92,
          42.5
        ],
        [
          92,
          36.8
        ],
        [
          78,
          36.5
        ]
      ]
    },
    {
      "name": "북해 설원",
      "terrain": "snow",
      "polygon": [
        [
          110,
          52
        ],
        [
          130,
          52
        ],
        [
          130,
          44.5
        ],
        [
          114,
          44.5
        ]
      ]
    },
    {
      "name": "남만 밀림",
      "terrain": "jungle",
      "polygon": [
        [
          97,
          25
        ],
        [
          104,
          25
        ],
        [
          104,
          20.5
        ],
        [
          97.5,
          20.5
        ]
      ]
    },
    {
      "name": "운남고원",
      "terrain": "mountain",
      "polygon": [
        [
          97.5,
          28
        ],
        [
          104,
          28
        ],
        [
          104,
          24.5
        ],
        [
          98,
          24.5
        ]
      ]
    }
  ],
  "ports": [
    {
      "id": "chengdu",
      "hubId": "chengdu",
      "name": "성도 나루터",
      "riverId": "minjiang",
      "lon": 104.07,
      "lat": 30.67
    },
    {
      "id": "emei",
      "hubId": "emei",
      "name": "아미산 아래 나루터",
      "riverId": "janggang",
      "lon": 103.48,
      "lat": 29.34
    },
    {
      "id": "wudang",
      "hubId": "wudang",
      "name": "무당산 아래 한수 나루터",
      "riverId": "hanshu",
      "lon": 111.0,
      "lat": 32.4
    },
    {
      "id": "xian",
      "hubId": "xian",
      "name": "서안 위수 나루터",
      "riverId": "wei",
      "lon": 108.94,
      "lat": 34.34
    },
    {
      "id": "luoyang",
      "hubId": "luoyang",
      "name": "낙양 황하 나루터",
      "riverId": "huanghe",
      "lon": 112.45,
      "lat": 34.78
    },
    {
      "id": "kaifeng",
      "hubId": "kaifeng",
      "name": "개봉 변하 나루터",
      "riverId": "grand_canal",
      "lon": 114.3,
      "lat": 34.8
    },
    {
      "id": "surochae",
      "hubId": "surochae",
      "name": "수로채 나루터",
      "riverId": "janggang",
      "lon": 116.0,
      "lat": 30.5
    },
    {
      "id": "suzhou",
      "hubId": "suzhou",
      "name": "소주 운하 나루터",
      "riverId": "canal",
      "lon": 120.58,
      "lat": 31.3
    },
    {
      "id": "hangzhou",
      "hubId": "hangzhou",
      "name": "항주 운하 나루터",
      "riverId": "canal",
      "lon": 120.15,
      "lat": 30.27
    },
    {
      "id": "yangzhou",
      "hubId": "yangzhou",
      "name": "양주 대운하 나루터",
      "riverId": "grand_canal",
      "lon": 119.41,
      "lat": 32.75
    },
    {
      "id": "nanjing",
      "hubId": "nanjing",
      "name": "남경 진회하 나루터",
      "riverId": "janggang",
      "lon": 118.79,
      "lat": 32.06
    },
    {
      "id": "wuhan",
      "hubId": "wuhan",
      "name": "무한 한구 나루터",
      "riverId": "janggang",
      "lon": 114.3,
      "lat": 30.59
    },
    {
      "id": "chongqing",
      "hubId": "chongqing",
      "name": "중경 조천문 나루터",
      "riverId": "janggang",
      "lon": 106.55,
      "lat": 29.56
    }
  ]
};

export const WORLD_SCALE = GEOGRAPHY.worldScaleMetersPerDegree; // 축약 월드: 1도 = 1008m (2026-12-29 거점 2.8배 확대에 비례, 기존 360→504m)
export const GEO_ORIGIN = GEOGRAPHY.origin;

/** 위경도 → 축약 월드 좌표(m). 동쪽 +x, 북쪽 -z (전방 -Z 규약과 지도 방위 일치). */
export function worldFromLonLat(lon: number, lat: number): { x: number; z: number } {
  return { x: (lon - GEO_ORIGIN.lon) * WORLD_SCALE, z: -(lat - GEO_ORIGIN.lat) * WORLD_SCALE };
}
export function lonLatFromWorld(x: number, z: number): { lon: number; lat: number } {
  return { lon: GEO_ORIGIN.lon + x / WORLD_SCALE, lat: GEO_ORIGIN.lat - z / WORLD_SCALE };
}
export function hubGeo(id: string): GeoHub | undefined {
  return GEOGRAPHY.hubs.find((h) => h.id === id);
}
export function hubWorldPos(id: string): { x: number; z: number } | null {
  const h = hubGeo(id);
  return h ? worldFromLonLat(h.lon, h.lat) : null;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function distToPolyline(lon: number, lat: number, points: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++)
    best = Math.min(best, distToSegment(lon, lat, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]));
  return best;
}
function inPolygon(lon: number, lat: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 가장 가까운 산맥까지 거리(도)와 그 높이. */
export function nearestRange(lon: number, lat: number): { name: string; height: number; distDeg: number } {
  let best = { name: "", height: 0, distDeg: Infinity };
  for (const r of GEOGRAPHY.mountainRanges) {
    const d = distToPolyline(lon, lat, r.points);
    if (d < best.distDeg) best = { name: r.name, height: r.height, distDeg: d };
  }
  return best;
}
export function nearestRiverDistDeg(lon: number, lat: number): number {
  let best = Infinity;
  for (const r of GEOGRAPHY.rivers) best = Math.min(best, distToPolyline(lon, lat, r.points));
  return best;
}

/**
 * 가장 가까운 강과 그 폭 기준 판정 (2026-12-27 강 확장, spec-review 18번).
 * 강마다 폭이 다르다: 장강 64m·황하 56m처럼 큰 배가 다닐 수로가 있고,
 * 운하 28m처럼 좁은 수로도 있다. inWater는 중심선에서 폭/2 안쪽,
 * nearBank는 물가(폭/2+14m) 안쪽이다. 렌더링·물 판정·지형 판정이 같은 폭을 쓴다.
 */
export interface NearestRiver {
  river: GeoRiver; distDeg: number; distMeters: number;
  inWater: boolean; nearBank: boolean;
}
export function nearestRiver(lon: number, lat: number): NearestRiver {
  let best: GeoRiver = GEOGRAPHY.rivers[0], bestD = Infinity;
  for (const r of GEOGRAPHY.rivers) {
    const d = distToPolyline(lon, lat, r.points);
    if (d < bestD) { bestD = d; best = r; }
  }
  const distMeters = bestD * WORLD_SCALE;
  return { river: best, distDeg: bestD, distMeters,
    inWater: distMeters <= best.widthMeters / 2,
    nearBank: distMeters <= best.widthMeters / 2 + 14 };
}

/**
 * 위치의 고도(m, 대략). 산맥 폴리라인에 가까울수록 높고, 서쪽·북쪽으로 갈수록
 * 전반적으로 높아진다 (서고동저 지형). 렌더러 풍경·HUD용.
 */
export function elevationAt(lon: number, lat: number): number {
  const range = nearestRange(lon, lat);
  const ridge = range.height * Math.exp(-(range.distDeg * range.distDeg) / 0.12);
  const west = Math.max(0, (104 - lon)) * 55;          // 서쪽 고원
  const north = Math.max(0, (lat - 42)) * 60;          // 북쪽 설원 고원
  const basin = inPolygon(lon, lat, GEOGRAPHY.regions.find((r) => r.name === "사천분지")!.polygon) ? -350 : 0;
  return Math.round(Math.max(5, 60 + ridge + west + north + basin));
}

export interface TerrainInfo { terrain: TerrainKind; elevation: number; regionName: string; riverName: string | null }

/**
 * 위치(위경도)의 지형 타입 판정. 실제 지리와 맞게:
 * 항주=강남 수향, 서안=관중평원, 화산=진령 산길, 남만=밀림, 북해=설원, 타림=사막.
 * 우선순위: 설원/밀림/사막 권역 → 산맥 근접 → 수향 권역·하천 근접 → 평원 권역 → 기본.
 */
export function terrainAt(lon: number, lat: number): TerrainInfo {
  const elevation = elevationAt(lon, lat);
  const range = nearestRange(lon, lat);
  const region = GEOGRAPHY.regions.find((r) => inPolygon(lon, lat, r.polygon));
  const nearRange = range.distDeg < 0.45;
  const river = nearestRiver(lon, lat);
  let terrain: TerrainKind;
  if (lat >= 44.5 || (region && region.terrain === "snow")) terrain = "snow";
  else if (region && region.terrain === "jungle") terrain = "jungle";
  else if (region && region.terrain === "desert" && !nearRange) terrain = "desert";
  // 관중·화북·사천분지 평원은 산맥 자락이어도 평원이다 (서안/성도/낙양).
  // 단 산맥 능선 위에 직접 있으면(화산·소림) 산길이 우선한다.
  else if (region && region.terrain === "plain" && range.distDeg >= 0.18) terrain = "plain";
  else if (nearRange || elevation >= 1500) terrain = "mountain";
  else if (region && region.terrain === "water") terrain = "water";
  // 강 확장(18번): 폭 기준 물가 안쪽이면 수향 지형이다 (위도 제한 폐기 — 황하도 강이다).
  else if (river.nearBank) terrain = "water";
  else if (region) terrain = region.terrain;
  else terrain = lat < 27 ? "mountain" : "plain";
  const regionName = river.inWater ? river.river.name
    : nearRange && terrain === "mountain" ? range.name
    : region ? region.name
    : terrain === "snow" ? "북해 설원" : terrain === "desert" ? "서역 사막"
    : terrain === "water" ? "강남 수향" : terrain === "jungle" ? "남만 밀림"
    : terrain === "mountain" ? "산지" : "중원 평야";
  return { terrain, elevation, regionName, riverName: river.nearBank ? river.river.name : null };
}
export function terrainAtWorld(x: number, z: number): TerrainInfo {
  const { lon, lat } = lonLatFromWorld(x, z);
  return terrainAt(lon, lat);
}

/** 가까운 거점들 (월드 거리 m 오름차순). 방향 안내 HUD용. */
export function nearestHubs(x: number, z: number, count = 3):
  { id: string; name: string; dist: number; bearing: number }[] {
  return GEOGRAPHY.hubs.map((h) => {
    const w = worldFromLonLat(h.lon, h.lat);
    const dx = w.x - x, dz = w.z - z;
    return { id: h.id, name: h.name, dist: Math.hypot(dx, dz), bearing: Math.atan2(dx, dz) };
  }).sort((a, b) => a.dist - b.dist).slice(0, count);
}

// ---------- 방향 이동·말 (2026-12-26 개편: 지도 선택 이동 폐기) ----------
// 지도에서 고르는 게 아니라 플레이어가 그 방향으로 걸어/달려 이동한다.
// 역참에서 상호작용해 말을 빌리면 빠르고, 그냥 가면 도보/경공 속도다.
export const WALK_SPEED = 5.5;        // 도보 m/s (프로토타입 MOVE_SPEED와 동일)
export const HORSE_SPEED = 14.3;      // 기마 m/s (도보 2.6배)
export const HORSE_RENT_COST = 20;    // 역참 말 대여료(냥)
/** 거점·건물 스케일 (2026-12-28 1.4배 → 2026-12-29 2.8배 확대: 세계 스케일 1008m/도와 비례).
 *  레이아웃 좌표(data/hub-layouts.json hubScale)·세계 스케일(1008m/도)과 함께
 *  움직인다. 구 세이브 거점 로컬 좌표 환산 기준(save.ts hubScale). */
export const HUB_SCALE = 2.8;
export const HUB_ARRIVAL_RADIUS = 84; // (구) 원형 도착 반경 기본값 — 거점 규모 척도로만 남긴다
export const HUB_PREVIEW_RADIUS = 620; // 경계 사각형까지 이 거리부터 실루엣 렌더링
export const HUB_PREVIEW_DROP_RADIUS = 700; // 이보다 멀어지면 프리뷰 언로드 (히스테리시스)
/**
 * 큰 거점의 (구) 도착 반경. 2027-01-01부터 도착 판정은 원형 반경이 아니라
 * 경계 사각형+12m 도착 영역으로 한다 (hub-arrival.js 미러). 반경 값은
 * 거점 간격 검증과 규모 척도로만 남긴다.
 */
export const HUB_RADIUS_OVERRIDES: Record<string, number> = { hangzhou: 414, luoyang: 330, kaifeng: 330, xian: 330, suzhou: 330, chengdu: 330, shaolin: 246, wudang: 246, huashan: 246, emei: 246, kunlun: 246, kongtong: 246, qingcheng: 246, diancang: 246, magyo_hq: 246, magyo_outpost: 174, border_market: 174, gaebang: 212, nokrim: 212, heukdo: 212, surochae: 212, nanman: 212, bukhae: 212, yangzhou: 353, nanjing: 380, wuhan: 353, chongqing: 353, jinan: 367 };
export function hubArrivalRadius(id: string): number {
  return HUB_RADIUS_OVERRIDES[id] ?? HUB_ARRIVAL_RADIUS;
}
/** 거점 경계 사각형 [minX, maxX, minZ, maxZ] (data/hub-layouts.json bounds 미러). */
export const HUB_BOUNDS: Record<string, [number, number, number, number]> = {
  inn_village: [-72.8, 72.8, -67.2, 72.8],
  huashan: [-162.4, 162.4, -268.8, 246.4],
  hangzhou: [-392, 392, -378, 392],
  luoyang: [-308, 308, -294, 294],
  kaifeng: [-308, 308, -294, 294],
  shaolin: [-201.6, 201.6, -240.8, 235.2],
  wudang: [-218.4, 218.4, -218.4, 218.4],
  emei: [-201.6, 201.6, -218.4, 229.6],
  kunlun: [-207.2, 207.2, -224, 229.6],
  kongtong: [-263.2, 252, -156.8, 156.8],
  qingcheng: [-184.8, 184.8, -207.2, 218.4],
  diancang: [-212.8, 212.8, -207.2, 229.6],
  xian: [-308, 308, -294, 294],
  suzhou: [-308, 308, -294, 294],
  chengdu: [-308, 308, -294, 294],
  magyo_outpost: [-145.6, 145.6, -117.6, 117.6],
  border_market: [-145.6, 145.6, -117.6, 117.6],
  magyo_hq: [-179.2, 179.2, -229.6, 235.2],
  gaebang: [-156.8, 156.8, -184.8, 184.8],
  nokrim: [-156.8, 156.8, -184.8, 184.8],
  heukdo: [-156.8, 156.8, -184.8, 184.8],
  surochae: [-156.8, 156.8, -184.8, 184.8],
  nanman: [-156.8, 156.8, -184.8, 184.8],
  bukhae: [-156.8, 156.8, -184.8, 184.8],
  yangzhou: [-302.4, 302.4, -285.6, 285.6],
  nanjing: [-324.8, 324.8, -308, 308],
  wuhan: [-302.4, 302.4, -285.6, 285.6],
  chongqing: [-302.4, 302.4, -285.6, 285.6],
  jinan: [-313.6, 313.6, -296.8, 296.8],
};
export function hubBounds(id: string): [number, number, number, number] {
  return HUB_BOUNDS[id] ?? [-48, 48, -48, 48];
}
/** 도착 영역은 경계 사각형보다 12m 넓고, 출발 거점 재무장은 그 밖 28m다. */
export const HUB_ARRIVAL_MARGIN = 12;
export const HUB_REARM_MARGIN = 28;
export const HUB_RETURN_DEPTH = 2;
function rectDistTo(bounds: [number, number, number, number], margin: number,
    dx: number, dz: number): number {
  const ox = Math.max(bounds[0] - margin - dx, 0, dx - (bounds[1] + margin));
  const oz = Math.max(bounds[2] - margin - dz, 0, dz - (bounds[3] + margin));
  return Math.hypot(ox, oz);
}
/** 중심 거리 기준 프리뷰 표시 거리 (경계 대각 반경 + 620m). */
export function hubPreviewRadius(id: string): number {
  const b = hubBounds(id);
  const halfDiag = Math.hypot(Math.max(-b[0], b[1]), Math.max(-b[2], b[3]));
  return halfDiag + HUB_PREVIEW_RADIUS;
}
export function hubPreviewDropRadius(id: string): number {
  return hubPreviewRadius(id) + (HUB_PREVIEW_DROP_RADIUS - HUB_PREVIEW_RADIUS);
}
/** 거점 프리뷰 실루엣을 보여줄 중심 거리인가. 도착 시 갑자기 나타나지 않게 미리 렌더링한다. */
export function hubPreviewVisible(dist: number, id = ""): boolean {
  return dist <= hubPreviewRadius(id);
}
/** 가까운 거점 방향·거리 안내(나침반 마커)는 거점 밖(야외)에서만 보여준다. */
export function compassHubMarkersVisible(inWilderness: boolean): boolean {
  return inWilderness;
}
/** 축약 월드 1m 이동 시 소모 게임 분. 거리/속도에 연동 (항주→서안 도보 약 7일, 기마 약 3일).
 *  세계 스케일이 커질 때마다(90→360→504→1008m/도) m당 소모를 같은 비율로 줄여
 *  여정 게임 시간은 그대로 두고 실제 이동 거리만 늘렸다. */
export const GAME_MIN_PER_METER = { walk: 2.5 / HUB_SCALE, horse: 1 / HUB_SCALE } as const;
export function travelGameMinutes(distanceMeters: number, mounted: boolean): number {
  return distanceMeters * (mounted ? GAME_MIN_PER_METER.horse : GAME_MIN_PER_METER.walk);
}
export function moveSpeed(mounted: boolean, injured: boolean,
    mountSpeed: number = HORSE_SPEED): number {
  return (mounted ? mountSpeed : WALK_SPEED) * (injured ? 0.6 : 1);
}

/** 역참에서 말 대여. 돈이 없으면 실패. 이미 빌렸으면 탑승만 한다.
 *  소유 말이 곁에 있으면 대여 대신 내 말을 탄다 (horse.ts). */
export function rentHorse(state: WorldState): boolean {
  const p = state.player;
  if (p.ownedHorse && !p.ownedHorse.lost && p.ownedHorse.mode !== "stabled") {
    p.mounted = true; p.meditating = false; return true;
  }
  if (p.horseRented) { p.mounted = true; return true; }
  if (p.gold < HORSE_RENT_COST) return false;
  p.gold -= HORSE_RENT_COST;
  p.horseRented = true;
  p.mounted = true;
  p.meditating = false;
  return true;
}
/** 말에서 내리기/다시 타기. 빌린 말도 소유 말(곁에 있을 때)도 없으면 실패. */
export function setMounted(state: WorldState, mounted: boolean): boolean {
  const p = state.player;
  const ownPresent = !!p.ownedHorse && !p.ownedHorse.lost &&
    p.ownedHorse.mode !== "stabled";
  if (mounted && !p.horseRented && !ownPresent) return false;
  p.mounted = mounted;
  if (mounted) p.meditating = false;
  return true;
}
/** 역참에 대여 말 반납. 소유 말은 반납 대상이 아니다. */
export function returnHorse(state: WorldState): void {
  state.player.horseRented = false;
  if (!state.player.ownedHorse) state.player.mounted = false;
}

/**
 * 거점 경계를 걸어 나가 야외(청크 스트리밍 구간)로 전환.
 * localOffset(거점 중심 기준 플레이어 위치)을 주면 그 위치 그대로 야외에 서서
 * 출발 거점 프리뷰와 위치가 이어진다. 없으면 방향(dirX,dirZ)으로 조금 떨어진 지점.
 */
export function exitToWilderness(state: WorldState, dirX: number, dirZ: number,
    localOffset?: { x: number; z: number }): boolean {
  const hub = hubWorldPos(state.currentLocationId);
  if (!hub) return false;
  const len = Math.hypot(dirX, dirZ) || 1;
  state.inWilderness = true;
  state.wildernessOriginId = state.currentLocationId;
  state.worldPosition = localOffset
    ? { x: hub.x + localOffset.x, z: hub.z + localOffset.z }
    : {
        x: hub.x + (dirX / len) * (HUB_ARRIVAL_RADIUS + 8),
        z: hub.z + (dirZ / len) * (HUB_ARRIVAL_RADIUS + 8),
      };
  state.wildernessTravelMeters = 0;
  state.wildernessOriginArmed = false; // 재무장 구간을 벗어나야 재도착 판정이 켜진다
  return true;
}

/**
 * 야외에서 월드 좌표 이동 반영: 거리만큼 게임 시간 소모, 거점에 닿으면 도착 처리.
 * 출발 거점은 충분히 멀어지기 전에는 재도착으로 치지 않는다.
 * 반환: 도착한 거점 id 또는 null.
 */
export function advanceWilderness(state: WorldState, dx: number, dz: number): string | null {
  if (!state.inWilderness) return null;
  state.worldPosition.x += dx;
  state.worldPosition.z += dz;
  const dist = Math.hypot(dx, dz);
  state.wildernessTravelMeters += dist;
  state.gameMinutes += travelGameMinutes(dist, state.player.mounted);
  // 도착 판정: 경계 사각형+12m 도착 영역. 출발 거점은 재무장 구간
  // (도착 영역+28m)을 벗어난 뒤에야 재도착 판정이 켜지고, 그 전이라도
  // 경계 안쪽 2m까지 되돌아 들어오면 의도적 귀환으로 도착한다.
  const originId = state.wildernessOriginId;
  if (originId && !state.wildernessOriginArmed) {
    const o = hubWorldPos(originId);
    if (o && rectDistTo(hubBounds(originId), HUB_ARRIVAL_MARGIN,
        state.worldPosition.x - o.x, state.worldPosition.z - o.z) > HUB_REARM_MARGIN)
      state.wildernessOriginArmed = true;
  }
  const originRectDist = originId
    ? (() => { const o = hubWorldPos(originId);
        return o ? rectDistTo(hubBounds(originId), HUB_ARRIVAL_MARGIN,
          state.worldPosition.x - o.x, state.worldPosition.z - o.z) : Infinity; })()
    : Infinity;
  let best: { id: string; dist: number } | null = null;
  for (const h of GEOGRAPHY.hubs) {
    const w = worldFromLonLat(h.lon, h.lat);
    const dx = state.worldPosition.x - w.x, dz = state.worldPosition.z - w.z;
    const rectDist = rectDistTo(hubBounds(h.id), HUB_ARRIVAL_MARGIN, dx, dz);
    if (rectDist > 0) continue;
    if (h.id === originId) {
      const returned = rectDistTo(hubBounds(h.id), -HUB_RETURN_DEPTH, dx, dz) === 0;
      if (!state.wildernessOriginArmed && !returned) continue;
    } else if (originId && !state.wildernessOriginArmed && originRectDist === 0) {
      continue; // 출발 거점 도착 영역 안에 있는 동안은 이웃 도착으로 치지 않는다
    }
    const hubDist = Math.hypot(dx, dz);
    if (!best || hubDist < best.dist) best = { id: h.id, dist: hubDist };
  }
  if (best) {
    state.inWilderness = false;
    state.currentLocationId = best.id;
    state.wildernessOriginId = null;
    state.wildernessOriginArmed = false;
    if (!state.visitedLocationIds.includes(best.id))
      state.visitedLocationIds.push(best.id);
    return best.id;
  }
  return null;
}

// ---------- 지도·나침반 안내 (2026-12-27 가독성 개선) ----------
// 지도 라벨 단계: 멀리서는 주요 거점만, 확대할수록 전부 보인다.
// tier 0 = 항상 표시(도시·마교·세외·마을), 1 = 중간 줌(문파), 2 = 확대 시(사파 등 나머지)
export function mapLabelTier(kind: string): number {
  if (kind === "city" || kind === "magyo" || kind === "seoe" || kind === "village" ||
      kind === "border") return 0; // 접경 거점은 여정 길목이라 항상 표시
  if (kind === "sect") return 1;
  return 2;
}
/** 줌 배율에서 표시할 최대 라벨 단계. */
export function mapLabelMaxTier(zoom: number): number {
  if (zoom < 1.35) return 0;
  if (zoom < 2.3) return 1;
  return 2;
}
export function mapLabelVisible(kind: string, zoom: number, isCurrent = false, isSelected = false): boolean {
  return isCurrent || isSelected || mapLabelTier(kind) <= mapLabelMaxTier(zoom);
}
/** 각도를 -π..π로 정규화. */
export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}
/**
 * 카메라 기준 상대 방향(라디안). 0 = 화면 위(전방), 양수 = 오른쪽.
 * bearing은 nearestHubs의 atan2(dx,dz)(남=0), camYaw는 카메라 궤도 각.
 */
export function compassRelativeAngle(bearing: number, camYaw: number): number {
  // 목표 방위(북=0, 시계방향) = π - bearing, 카메라 전방 방위 = -camYaw
  return normalizeAngle((Math.PI - bearing) - (-camYaw));
}
/**
 * 나침반 바 반시야각 (2026-12-27 사용자 지시: 동서남북은 알아야 한다).
 * ±60°였을 때는 정북을 보면 동·서가 바 밖에 있어 방위를 읽을 수 없었다.
 * ±108°로 넓히면 어느 방향을 보든 8방위 눈금 중 4개 이상, 4방위 중
 * 최소 2개(정방향에서는 3개)가 항상 바 안에 보인다.
 */
export const COMPASS_HALF_FOV = Math.PI * 0.6;
/** 나침반 눈금: 북=0, 시계방향. cardinal=동서남북(굵게), 나머지는 간방위. */
export const COMPASS_TICKS: { label: string; angle: number; cardinal: boolean }[] = [
  { label: "북", angle: 0, cardinal: true },
  { label: "북동", angle: Math.PI / 4, cardinal: false },
  { label: "동", angle: Math.PI / 2, cardinal: true },
  { label: "동남", angle: Math.PI * 3 / 4, cardinal: false },
  { label: "남", angle: Math.PI, cardinal: true },
  { label: "남서", angle: -Math.PI * 3 / 4, cardinal: false },
  { label: "서", angle: -Math.PI / 2, cardinal: true },
  { label: "서북", angle: -Math.PI / 4, cardinal: false },
];
/** 카메라 전방 방위(북=0, 시계방향, 0..2π). camYaw=0이면 북쪽을 본다. */
export function compassHeading(camYaw: number): number {
  const h = (-camYaw) % (Math.PI * 2);
  return h < 0 ? h + Math.PI * 2 : h;
}
/** 방위각(북=0, 시계방향) → 8방위 이름. */
export function compassPointName(heading: number): string {
  const idx = Math.round(compassHeading(-heading) / (Math.PI / 4)) % 8;
  return COMPASS_TICKS[idx].label;
}
/** 나침반 바 위 위치 비율(-1..1). 시야각(±halfFov) 밖이면 null. */
export function compassBarRatio(relAngle: number, halfFov = COMPASS_HALF_FOV): number | null {
  if (Math.abs(relAngle) > halfFov) return null;
  return relAngle / halfFov;
}
/** 화면 가장자리 방향 지시자 위치 비율. relAngle 0=위, 양수=오른쪽. */
export function edgeMarkerRatio(relAngle: number): { x: number; y: number } {
  const sx = Math.sin(relAngle), sy = -Math.cos(relAngle);
  const m = Math.max(Math.abs(sx), Math.abs(sy)) || 1;
  return { x: sx / m, y: sy / m };
}
