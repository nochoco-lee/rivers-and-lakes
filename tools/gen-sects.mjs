// 문파 거점 레이아웃 생성기 (2026-12-27, spec-review 19번).
// 2026-12-28 개편: 8개 산악 정파 문파가 복붙처럼 보이지 않도록
// 문파별 테라스·마당·건물 배치·밀도·봉우리·나무·전각/상점/구역 이름을 모두 개별화.
// 출입 판정은 src/core/sect-access.ts, 설계 docs/sect-hub-access.md.
// 사용: node tools/gen-sects.mjs && node tools/embed-hub-layouts.mjs
// 주의(2026-12-28): 이 생성기는 옛 스케일(1.0) 좌표를 쓴다. 재생성 뒤에는
// 해당 8개 거점에만 scaleLayout(layout, 1.4, 1.15)를 적용해야 한다.
import { readFileSync, writeFileSync } from "node:fs";

const SECTS = [
  {
    id: "shaolin", name: "소림사", short: "소림", village: "등봉촌", disciple: "무승",
    palette: [0xc8b292, 0x8f4e2a, 0x5c7f42], rock: 0x8a8274, ground: 0x749456,
    outerY: 5.14, coreY: 10.14,
    // 대칭 사찰 가람 배치: 넓은 외곽 경내, 좌우 회랑형 전각, 장엄한 남북 축선
    outer: { w: 112, d: 42, z: -13 },
    core: { w: 102, d: 28, z: -62 },
    bounds: { minX: -68, maxX: 68, minZ: -86, maxZ: 86 },
    zoneNames: { core: "대웅보전 일대", outer: "천왕전 경내", path: "숭산 산길·산문", village: "등봉촌" },
    line: "아미타불. 산문에서는 예를 갖추시오.",
    treeKind: "tree",
    names: {
      mainHall: "소림사 대웅보전", library: "장경각", discipline: "계율선당",
      coreDorm: "소림승방", elderHall: "방장실", secretHall: "달마동",
      guestHall: "운수객당", dining: "공양간", outerDorm: "행자승방",
      sectPharm: "약사전", sectSmith: "병기방", warehouse: "탑림창고", sideHall: "나한당",
      inn: "숭산객잔", pharm: "보리약방", book: "천축서점", cloth: "가사포목",
      shop: "등봉잡화", smith: "금강대장간", rest: "산채주루", tea: "청죽찻집", station: "등봉역참",
    },
    layout: {
      style: "symmetric",
      arenas: [[0, -18, 30, 12], [-34, -2, 13, 8], [34, -2, 13, 8]],
      outerHalls: {
        guest: [-38, -24, 12, 8, 4.3, 0], dining: [38, -24, 12, 8, 4.1, 0],
        dorm: [-38, -8, 12, 7, 3.8, 0], pharm: [38, -8, 11, 7, 3.9, 0],
        smith: [-50, -16, 8, 6, 3.6, 0], wh: [50, -16, 8, 6, 3.6, 0],
        side: [19, -29, 10, 6, 3.9, 0], extra: [-19, -29, 10, 6, 3.9, 0],
      },
      coreHalls: {
        main: [0, -70, 19, 9, 5.4, 0], lib: [-34, -66, 12, 7, 4.4, 0],
        disc: [34, -66, 12, 7, 4.4, 0], dorm: [-34, -54, 12, 7, 3.9, 0],
        elder: [34, -54, 12, 7, 4.2, 0], secret: [0, -55, 11, 6, 3.9, 0],
        extraL: [-16, -55, 8, 6, 3.5, 0], extraR: [16, -55, 8, 6, 3.5, 0],
      },
      villageShift: { xScale: 1.04, innX: -18, pharmX: 18, plazaW: 118 },
      peaks: [[-62, -74, 11], [62, -72, 11], [-64, -32, 8], [64, -28, 9], [-60, 20, 7], [60, 24, 7], [0, -84, 10]],
    },
  },
  {
    id: "wudang", name: "무당파", short: "무당", village: "균현촌", disciple: "도사",
    palette: [0xdce2d4, 0x3b686a, 0x457458], rock: 0x768582, ground: 0x6a955c,
    outerY: 5.14, coreY: 10.64,
    // 팔괘·비대칭 계단식 도관 배치: 서쪽 자소궁, 동쪽 태극전, 산세가 굽이치는 느낌
    outer: { w: 106, d: 44, z: -14 },
    core: { w: 94, d: 28, z: -66 },
    bounds: { minX: -66, maxX: 66, minZ: -86, maxZ: 86 },
    zoneNames: { core: "자소궁 도량", outer: "복진관 마당", path: "무당 산길·현천문", village: "균현촌" },
    line: "도는 물과 같아 다투지 않으나, 검은 막을 줄 알아야 하오.",
    treeKind: "pine",
    names: {
      mainHall: "무당파 자소궁", library: "태화서각", discipline: "현천당",
      coreDorm: "도인숙소", elderHall: "옥허궁", secretHall: "진무각",
      guestHall: "오룡객당", dining: "도장식당", outerDorm: "복진방",
      sectPharm: "선약방", sectSmith: "칠성단조방", warehouse: "영부창고", sideHall: "태극전",
      inn: "무당객잔", pharm: "양생약방", book: "도덕서점", cloth: "청포점",
      shop: "균현잡화", smith: "현철대장간", rest: "선학주루", tea: "태청다루", station: "균현역참",
    },
    layout: {
      style: "asymmetric_east",
      arenas: [[10, -18, 22, 12], [-28, -20, 14, 10]],
      outerHalls: {
        guest: [-36, -6, 12, 8, 4.1, 0], dining: [36, -10, 11, 7, 3.9, 0],
        dorm: [-42, -26, 11, 7, 3.8, 0], pharm: [38, -28, 10, 7, 3.8, 0],
        smith: [44, 0, 9, 6, 3.5, 0], wh: [-44, 2, 9, 6, 3.4, 0],
        side: [-12, -30, 11, 6, 3.9, 0], extra: [24, -2, 8, 6, 3.4, 0],
      },
      coreHalls: {
        main: [-4, -71, 17, 8, 5.2, 0], lib: [-32, -65, 11, 7, 4.3, 0],
        disc: [28, -68, 11, 7, 4.2, 0], dorm: [-30, -54, 11, 7, 3.8, 0],
        elder: [30, -55, 12, 7, 4.1, 0], secret: [4, -56, 10, 6, 3.8, 0],
        extraL: [-14, -56, 8, 6, 3.4, 0], extraR: [18, -56, 8, 6, 3.4, 0],
      },
      villageShift: { xScale: 0.98, innX: 16, pharmX: -16, plazaW: 108 },
      peaks: [[-60, -72, 12], [58, -70, 9], [-58, -28, 9], [62, -22, 10], [-56, 20, 7], [58, 22, 8], [8, -84, 10]],
    },
  },
  {
    id: "huashan", name: "화산파", short: "화산", village: "화음촌", disciple: "제자",
    palette: [0xe6dcd0, 0x526476, 0x4f7848], rock: 0x82848c, ground: 0x6f9450,
    outerY: 5.2, coreY: 10.6,
    // 험준한 절벽 능선형: 폭이 좁고 앞뒤로 가파르게 뻗은 검파 배치
    outer: { w: 94, d: 42, z: -12 },
    core: { w: 84, d: 28, z: -65 },
    bounds: { minX: -64, maxX: 64, minZ: -84, maxZ: 84 },
    zoneNames: { core: "연화봉 본전", outer: "옥녀봉 검당", path: "장공잔도·산문", village: "화음촌" },
    line: "화산의 검은 험한 산길처럼 곧고 날카롭소.",
    treeKind: "pine",
    names: {
      mainHall: "화산파 연화전", library: "옥녀각", discipline: "사과애",
      coreDorm: "청송원", elderHall: "낙안당", secretHall: "자하각",
      guestHall: "화산객당", dining: "수련식당", outerDorm: "검당숙소",
      sectPharm: "영약방", sectSmith: "명검방", warehouse: "운대창고", sideHall: "매화당",
      inn: "화음객잔", pharm: "백매약방", book: "화산서점", cloth: "옥봉포목",
      shop: "화음잡화", smith: "낙안대장간", rest: "취선주루", tea: "조양다루", station: "화음역참",
    },
    layout: {
      style: "narrow_cliff",
      arenas: [[0, -14, 22, 10], [28, -28, 12, 8]],
      outerHalls: {
        guest: [-28, -24, 11, 7, 4.1, 0], dining: [28, -4, 10, 7, 3.8, 0],
        dorm: [-26, -6, 11, 7, 3.8, 0], pharm: [30, -16, 9, 7, 3.8, 0],
        smith: [-38, -14, 8, 6, 3.5, 0], wh: [40, -14, 8, 6, 3.4, 0],
        side: [12, -28, 10, 6, 3.8, 0], extra: [-18, 2, 8, 6, 3.4, 0],
      },
      coreHalls: {
        main: [0, -70, 16, 8, 5.1, 0], lib: [-26, -66, 10, 7, 4.2, 0],
        disc: [26, -66, 10, 7, 4.2, 0], dorm: [-26, -54, 11, 7, 3.8, 0],
        elder: [26, -54, 10, 7, 4.0, 0], secret: [0, -55, 9, 6, 3.9, 0],
        extraL: [-13, -55, 7, 5.5, 3.4, 0], extraR: [13, -55, 7, 5.5, 3.4, 0],
      },
      villageShift: { xScale: 0.96, innX: -16, pharmX: 16, plazaW: 106 },
      peaks: [[-54, -70, 12], [54, -68, 12], [-54, -30, 10], [54, -26, 10], [-52, 18, 9], [52, 22, 8], [0, -82, 11]],
    },
  },
  {
    id: "emei", name: "아미파", short: "아미", village: "아미촌", disciple: "제자",
    palette: [0xe4d4de, 0x6b5276, 0x458468], rock: 0x8b8294, ground: 0x5c9658,
    outerY: 5.0, coreY: 9.9,
    // 안개 낀 정원 사찰형: 넓고 우아한 날개형, 약방·정자·화단 느낌의 여유로운 배치
    outer: { w: 108, d: 40, z: -12 },
    core: { w: 98, d: 26, z: -61 },
    bounds: { minX: -66, maxX: 66, minZ: -84, maxZ: 85 },
    zoneNames: { core: "금정 보현전", outer: "만년사 정원", path: "아미 운무길·산문", village: "아미촌" },
    line: "아미의 검은 구름을 가릅니다.",
    treeKind: "tree",
    names: {
      mainHall: "아미파 보현전", library: "만년장경각", discipline: "자비당",
      coreDorm: "제자암자", elderHall: "화엄원", secretHall: "금정각",
      guestHall: "아미객당", dining: "소찬당", outerDorm: "복호방",
      sectPharm: "선단약방", sectSmith: "은침방", warehouse: "백화창고", sideHall: "약왕당",
      inn: "운무객잔", pharm: "금정약방", book: "불서각", cloth: "아미포목",
      shop: "청련잡화", smith: "은침대장간", rest: "연화주루", tea: "죽엽다루", station: "아미역참",
    },
    layout: {
      style: "garden_wings",
      arenas: [[0, -22, 24, 10], [-34, 0, 12, 8]],
      outerHalls: {
        guest: [-34, -22, 12, 7, 4.0, 0], dining: [34, -22, 11, 7, 3.9, 0],
        dorm: [-18, -6, 11, 7, 3.7, 0], pharm: [20, -6, 11, 7, 3.8, 0],
        smith: [44, -8, 9, 6, 3.5, 0], wh: [-44, -10, 9, 6, 3.4, 0],
        side: [34, 0, 10, 6, 3.7, 0], extra: [-46, -24, 8, 6, 3.4, 0],
      },
      coreHalls: {
        main: [0, -68, 17, 8, 5.0, 0], lib: [-32, -64, 11, 7, 4.2, 0],
        disc: [32, -64, 11, 7, 4.2, 0], dorm: [-32, -53, 11, 7, 3.7, 0],
        elder: [32, -53, 11, 7, 3.9, 0], secret: [0, -54, 10, 6, 3.8, 0],
        extraL: [-15, -54, 8, 6, 3.3, 0], extraR: [15, -54, 8, 6, 3.3, 0],
      },
      villageShift: { xScale: 1.0, innX: -17, pharmX: 17, plazaW: 112 },
      peaks: [[-60, -70, 9], [60, -68, 10], [-62, -26, 8], [62, -22, 8], [-58, 18, 7], [58, 24, 6], [0, -80, 9]],
    },
  },
  {
    id: "kunlun", name: "곤륜파", short: "곤륜", village: "곤륜촌", disciple: "제자",
    palette: [0xecf0f4, 0x4e7094, 0x90b2c4], rock: 0x94a0aa, ground: 0xb2c0b6, snow: true,
    outerY: 5.2, coreY: 10.5,
    // 설산 요새형: 두꺼운 석벽과 넓은 설원 평탄대, 방어적인 배치
    outer: { w: 112, d: 42, z: -12 },
    core: { w: 102, d: 28, z: -62 },
    bounds: { minX: -68, maxX: 68, minZ: -85, maxZ: 86 },
    zoneNames: { core: "옥허전 설단", outer: "삼청각 요새", path: "설산 빙길·산문", village: "곤륜촌" },
    line: "서쪽 바람은 차고, 마교의 그림자는 가깝소.",
    treeKind: "pine",
    names: {
      mainHall: "곤륜 옥허전", library: "빙심서각", discipline: "설원계율당",
      coreDorm: "한옥거처", elderHall: "옥경당", secretHall: "천지당",
      guestHall: "설객당", dining: "화로식당", outerDorm: "외문석실",
      sectPharm: "설삼약방", sectSmith: "한철대장간", warehouse: "군량창고", sideHall: "설산당",
      inn: "설산객잔", pharm: "천산약방", book: "서역서점", cloth: "모피포목",
      shop: "설원잡화", smith: "빙철대장간", rest: "설화주루", tea: "곤륜다루", station: "곤륜역참",
    },
    layout: {
      style: "snow_fortress",
      arenas: [[0, -16, 28, 12], [38, -4, 13, 8]],
      outerHalls: {
        guest: [-38, -26, 12, 8, 4.2, 0], dining: [38, -26, 12, 8, 4.1, 0],
        dorm: [-34, -8, 12, 7, 3.8, 0], pharm: [-22, -28, 10, 7, 3.7, 0],
        smith: [22, -28, 10, 7, 3.7, 0], wh: [48, -14, 9, 6, 3.6, 0],
        side: [-49, -16, 9, 6, 3.6, 0], extra: [-36, 3, 10, 6, 3.5, 0],
      },
      coreHalls: {
        main: [0, -70, 18, 9, 5.2, 0], lib: [-34, -66, 12, 7, 4.2, 0],
        disc: [34, -66, 12, 7, 4.2, 0], dorm: [-34, -54, 12, 7, 3.9, 0],
        elder: [34, -54, 12, 7, 4.0, 0], secret: [0, -55, 10, 6, 3.8, 0],
        extraL: [-16, -55, 8, 6, 3.4, 0], extraR: [16, -55, 8, 6, 3.4, 0],
      },
      villageShift: { xScale: 1.02, innX: -18, pharmX: 18, plazaW: 116 },
      peaks: [[-62, -72, 13], [62, -70, 13], [-62, -32, 10], [62, -28, 11], [-60, 18, 9], [60, 22, 9], [0, -84, 12]],
    },
  },
  {
    id: "kongtong", name: "공동파", short: "공동", village: "공동촌", disciple: "도사",
    palette: [0xdcc7a4, 0x7c603e, 0x6a7846], rock: 0x8f826f, ground: 0x7b9856,
    outerY: 5.0, coreY: 10.14,
    // 투박한 권법 산채형: 초대형 연무장 2개, 두터운 토벽, 우직한 비대칭 배치
    outer: { w: 108, d: 42, z: -13 },
    core: { w: 96, d: 26, z: -61 },
    bounds: { minX: -66, maxX: 66, minZ: -84, maxZ: 85 },
    zoneNames: { core: "복마전 단대", outer: "양생당 연무장", path: "농산 산길·산문", village: "공동촌" },
    line: "공동의 권법은 산의 기운을 빌리오.",
    treeKind: "tree",
    names: {
      mainHall: "공동 복마전", library: "칠상서각", discipline: "집법당",
      coreDorm: "수련방", elderHall: "장로원", secretHall: "태을각",
      guestHall: "공동객관", dining: "공동식당", outerDorm: "권당숙소",
      sectPharm: "단약방", sectSmith: "철권대장간", warehouse: "황토창고", sideHall: "양생당",
      inn: "농산객잔", pharm: "칠상약방", book: "도학서점", cloth: "삼베포목",
      shop: "농산잡화", smith: "황토대장간", rest: "호걸주루", tea: "송하찻집", station: "공동역참",
    },
    layout: {
      style: "boxing_camp",
      arenas: [[-6, -18, 28, 13], [32, -16, 18, 11]],
      outerHalls: {
        guest: [-38, -24, 11, 7, 4.0, 0], dining: [-38, -6, 11, 7, 3.8, 0],
        dorm: [36, 0, 12, 7, 3.8, 0], pharm: [14, -29, 10, 6, 3.7, 0],
        smith: [38, -29, 10, 6, 3.7, 0], wh: [-18, -29, 10, 6, 3.5, 0],
        side: [-46, 2, 9, 6, 3.7, 0], extra: [48, -14, 8, 6, 3.4, 0],
      },
      coreHalls: {
        main: [0, -68, 16, 8, 4.9, 0], lib: [-30, -64, 11, 7, 4.1, 0],
        disc: [30, -64, 11, 7, 4.1, 0], dorm: [-30, -53, 12, 7, 3.7, 0],
        elder: [30, -53, 11, 7, 3.9, 0], secret: [0, -54, 10, 6, 3.7, 0],
        extraL: [-14, -54, 8, 6, 3.3, 0], extraR: [14, -54, 8, 6, 3.3, 0],
      },
      villageShift: { xScale: 1.0, innX: 16, pharmX: -16, plazaW: 112 },
      peaks: [[-58, -72, 10], [60, -68, 10], [-60, -28, 9], [60, -22, 9], [-58, 18, 7], [58, 22, 7], [0, -82, 9]],
    },
  },
  {
    id: "qingcheng", name: "청성파", short: "청성", village: "청성촌", disciple: "제자",
    palette: [0xcbe0c4, 0x3b6e4e, 0x2f6e3d], rock: 0x768978, ground: 0x56914c,
    outerY: 5.0, coreY: 10.14,
    // 울창한 숲속 은둔 도관형: 아담하고 조밀한 전각, 사방이 소나무와 바위로 둘러싸임
    outer: { w: 98, d: 38, z: -12 },
    core: { w: 88, d: 26, z: -60 },
    bounds: { minX: -64, maxX: 64, minZ: -82, maxZ: 84 },
    zoneNames: { core: "상청궁 유림", outer: "송풍당 도관", path: "청성 송림길·산문", village: "청성촌" },
    line: "청성의 검은 소나무처럼 푸르오.",
    treeKind: "pine",
    names: {
      mainHall: "청성 상청궁", library: "도장서각", discipline: "청규당",
      coreDorm: "청죽방", elderHall: "송운거처", secretHall: "천사동각",
      guestHall: "청성객당", dining: "송림식당", outerDorm: "건복방",
      sectPharm: "청초약방", sectSmith: "청강대장간", warehouse: "원명창고", sideHall: "송풍당",
      inn: "청성객잔", pharm: "청풍약방", book: "유현서점", cloth: "청포점",
      shop: "청성잡화", smith: "송백대장간", rest: "죽림주루", tea: "청성다루", station: "청성역참",
    },
    layout: {
      style: "forest_hermitage",
      arenas: [[0, -16, 20, 10], [28, -2, 12, 8]],
      outerHalls: {
        guest: [-28, -22, 11, 7, 3.9, 0], dining: [28, -22, 10, 7, 3.8, 0],
        dorm: [-32, -6, 11, 7, 3.7, 0], pharm: [28, -12, 9, 6, 3.6, 0],
        smith: [-40, -14, 8, 6, 3.4, 0], wh: [40, -14, 8, 6, 3.4, 0],
        side: [14, -26, 9, 6, 3.7, 0], extra: [-14, -26, 9, 6, 3.6, 0],
      },
      coreHalls: {
        main: [0, -67, 16, 8, 4.9, 0], lib: [-27, -63, 10, 7, 4.1, 0],
        disc: [27, -63, 10, 7, 4.1, 0], dorm: [-27, -52, 11, 7, 3.7, 0],
        elder: [27, -52, 10, 7, 3.9, 0], secret: [0, -53, 9, 6, 3.7, 0],
        extraL: [-13, -53, 8, 6, 3.3, 0], extraR: [13, -53, 8, 6, 3.3, 0],
      },
      villageShift: { xScale: 0.96, innX: -16, pharmX: 16, plazaW: 106 },
      peaks: [[-56, -68, 10], [56, -66, 10], [-56, -26, 8], [56, -24, 9], [-54, 18, 7], [54, 22, 7], [0, -78, 9]],
    },
  },
  {
    id: "diancang", name: "점창파", short: "점창", village: "점창촌", disciple: "제자",
    palette: [0xddd5c4, 0x5d7084, 0x508462], rock: 0x828c92, ground: 0x679a58,
    outerY: 5.14, coreY: 10.3,
    // 남방 창산 전망형: 탁 트인 수평 테라스, 서쪽·동쪽에 대칭 검각
    outer: { w: 110, d: 40, z: -12 },
    core: { w: 96, d: 26, z: -61 },
    bounds: { minX: -67, maxX: 67, minZ: -84, maxZ: 85 },
    zoneNames: { core: "창해전 검각", outer: "어검당 마당", path: "점창 운해길·산문", village: "점창촌" },
    line: "점창의 검은 구름을 찌릅니다.",
    treeKind: "tree",
    names: {
      mainHall: "점창 창해전", library: "운무서각", discipline: "검율당",
      coreDorm: "외문별당", elderHall: "창산거처", secretHall: "삼탑당",
      guestHall: "점창객관", dining: "점창식당", outerDorm: "백운방",
      sectPharm: "운남약방", sectSmith: "한광대장간", warehouse: "이해창고", sideHall: "어검당",
      inn: "이해객잔", pharm: "옥국약방", book: "남조서점", cloth: "운남포목",
      shop: "점창잡화", smith: "창해대장간", rest: "운해주루", tea: "보이다루", station: "점창역참",
    },
    layout: {
      style: "southern_terrace",
      arenas: [[0, -14, 26, 11], [-36, -18, 12, 8]],
      outerHalls: {
        guest: [-22, -26, 11, 7, 4.0, 0], dining: [22, -26, 11, 7, 4.0, 0],
        dorm: [-42, -6, 11, 7, 3.8, 0], pharm: [40, -6, 10, 7, 3.8, 0],
        smith: [42, -20, 9, 6, 3.5, 0], wh: [-46, -18, 8, 6, 3.5, 0],
        side: [0, -28, 11, 6, 3.8, 0], extra: [24, -2, 8, 6, 3.4, 0],
      },
      coreHalls: {
        main: [0, -68, 17, 8, 5.1, 0], lib: [-32, -64, 11, 7, 4.2, 0],
        disc: [32, -64, 11, 7, 4.2, 0], dorm: [-32, -53, 11, 7, 3.8, 0],
        elder: [32, -53, 11, 7, 4.0, 0], secret: [0, -54, 10, 6, 3.8, 0],
        extraL: [-15, -54, 8, 6, 3.4, 0], extraR: [15, -54, 8, 6, 3.4, 0],
      },
      villageShift: { xScale: 1.02, innX: -18, pharmX: 18, plazaW: 114 },
      peaks: [[-60, -70, 10], [60, -68, 10], [-60, -28, 8], [62, -24, 9], [-58, 20, 7], [58, 24, 7], [0, -82, 10]],
    },
  },
];

function buildSect(cfg) {
  const [wallC, roofC, leafC] = cfg.palette;
  const OUTER_Y = cfg.outerY;
  const CORE_Y = cfg.coreY;
  const L = cfg.layout;
  const N = cfg.names;
  const elements = [], props = [], npcs = [];

  const hall = (x, z, w, d, h, baseY, sign, facility, zone, rotationY = 0) => {
    const el = { kind: "hall", x, z, w, d, h, baseY, wallColor: wallC,
      roofColor: roofC, zone };
    if (sign) { el.sign = sign; el.facility = facility; }
    if (rotationY) el.rotationY = rotationY;
    elements.push(el);
    return el;
  };
  const npc = (id, name, x, z, y, role, job, zone, line, extra = {}) => {
    npcs.push({ id: `${cfg.id}_${id}`, name, x, z, y, role, job, zone, line,
      color: role === "martial" ? 0xd8d2c4 : role === "beggar" ? 0x6a6a6a : 0x9a7a4a,
      ...extra });
  };
  const owner = (id, name, bx, bz, bd, baseY, role, job, zone, line, rot = 0) => {
    const off = bd / 2 - 0.9;
    npc(id, name, bx, bz + (rot ? off : -off), baseY, role, job, zone, line,
      { wanderRadius: 0.4 });
  };

  // ---------- 지형: 문파별 테라스 폭/깊이/높이 + 산길/비탈 ----------
  const outerMinZ = cfg.outer.z - cfg.outer.d / 2;
  const outerMaxZ = cfg.outer.z + cfg.outer.d / 2;
  const coreMinZ = cfg.core.z - cfg.core.d / 2;
  const coreMaxZ = cfg.core.z + cfg.core.d / 2;
  const path1D = Math.max(36, 50 - outerMaxZ);
  const path1Mid = (50 + outerMaxZ) / 2;
  const path2D = Math.max(16, outerMinZ - coreMaxZ);
  const path2Mid = (outerMinZ + coreMaxZ) / 2;

  elements.push(
    { kind: "terrace", x: 0, z: cfg.outer.z, w: cfg.outer.w, d: cfg.outer.d, h: +(OUTER_Y - 0.14).toFixed(2), color: cfg.rock },
    { kind: "terrace", x: 0, z: cfg.core.z, w: cfg.core.w, d: cfg.core.d, h: +(CORE_Y - 0.14).toFixed(2), color: cfg.rock },
    { kind: "ramp", surface: "rough", x: 0, z: path1Mid, w: Math.min(72, cfg.outer.w - 28), d: path1D, axis: "z",
      h0: OUTER_Y, h1: 0, color: cfg.rock },
    { kind: "ramp", surface: "path", x: 0, z: path1Mid, w: 6, d: path1D, axis: "z",
      h0: OUTER_Y, h1: 0 },
    { kind: "ramp", surface: "rough", x: 0, z: path2Mid, w: Math.min(80, cfg.core.w - 16), d: path2D, axis: "z",
      h0: CORE_Y, h1: OUTER_Y, color: cfg.rock },
    { kind: "ramp", surface: "path", x: 0, z: path2Mid, w: 6, d: path2D, axis: "z",
      h0: CORE_Y, h1: OUTER_Y },
  );
  // 테라스 옆면 완충 비탈
  for (const [cz, d, h, halfW] of [
    [cfg.outer.z, cfg.outer.d, +(OUTER_Y - 0.14).toFixed(2), cfg.outer.w / 2],
    [cfg.core.z, cfg.core.d, +(CORE_Y - 0.14).toFixed(2), cfg.core.w / 2],
  ]) {
    for (const side of [-1, 1]) {
      const hLow = Math.max(0, h - 7) + 0.14;
      elements.push({ kind: "ramp", surface: "slope",
        x: side * (halfW + 6), z: cz, w: 12, d, axis: "x",
        h0: side < 0 ? hLow : h + 0.14, h1: side < 0 ? h + 0.14 : hLow,
        color: cfg.rock });
    }
  }
  // 경계 담장: 산문 양옆과 내문 양옆
  const oFenceW = (cfg.outer.w - 8) / 2;
  const oFenceX = 4 + oFenceW / 2;
  const cFenceW = (cfg.core.w - 8) / 2;
  const cFenceX = 4 + cFenceW / 2;
  for (const s of [-1, 1])
    elements.push({ kind: "fence", x: s * oFenceX, z: outerMaxZ, w: oFenceW, d: 0.35, h: 1.1, baseY: OUTER_Y });
  for (const s of [-1, 1])
    elements.push({ kind: "fence", x: s * cFenceX, z: outerMinZ, w: cFenceW, d: 0.35, h: 1.1, baseY: OUTER_Y });
  elements.push(
    { kind: "gate", x: 0, z: outerMaxZ + 2, baseY: +(OUTER_Y - 0.24).toFixed(2), sign: cfg.name },
    { kind: "gate", x: 0, z: outerMinZ - 2, baseY: +(OUTER_Y + 0.63).toFixed(2), sign: `${cfg.short} 내문` },
  );
  for (const [ax, az, aw, ad] of L.arenas)
    elements.push({ kind: "arena", x: ax, z: az, w: aw, d: ad, baseY: OUTER_Y });
  elements.push({ kind: "signpost", x: 3, z: 80 });

  // ---------- 산 아래 마을 (공개): 문파별 상점명·배치 ----------
  const V = "village";
  const xs = L.villageShift.xScale;
  const vx = (v) => +(v * xs).toFixed(1);
  hall(L.villageShift.innX, 58, 13, 8, 4, 0, N.inn, "inn", V);
  owner("innkeeper", `${N.inn} 주인`, L.villageShift.innX, 58, 8, 0, "commoner", "innkeeper", V,
    `어서 오시오. ${cfg.village}에서 ${cfg.short} 산문까지는 산길 한참이오.`);
  npc("waiter", "점소이", L.villageShift.innX + 3, 60, 0, "commoner", "waiter", V,
    "무엇을 드시겠습니까? 산 위 소식도 들려드리지요.", { wanderRadius: 1.2 });
  hall(L.villageShift.pharmX, 58, 10, 7, 3.6, 0, N.pharm, "pharmacy", V);
  owner("pharmacist", `${N.pharm} 주인`, L.villageShift.pharmX, 58, 7, 0, "commoner", "pharmacist", V,
    "산에서 다쳐 내려오는 제자들이 많아 약이 늘 부족하오.");
  hall(vx(-34), 58, 10, 7, 3.6, 0, N.book, "book", V);
  owner("bookseller", `${N.book} 주인`, vx(-34), 58, 7, 0, "commoner", "merchant", V,
    "기초 무학 비급부터 강호 소설까지 있소.");
  hall(vx(34), 58, 10, 7, 3.6, 0, N.cloth, "cloth", V);
  owner("clothier", `${N.cloth} 주인`, vx(34), 58, 7, 0, "commoner", "merchant", V,
    "제자 도포도 여기서 맞춰 가오.");
  hall(vx(-16), 76, 11, 7, 3.8, 0, N.shop, "shop", V, Math.PI);
  owner("grocer", `${N.shop} 주인`, vx(-16), 76, 7, 0, "commoner", "merchant", V,
    "건량이며 금창약이며, 산 오르기 전에 챙기시오.", Math.PI);
  hall(vx(16), 76, 10, 7, 3.8, 0, N.smith, "smithy", V, Math.PI);
  owner("smith", "대장장이", vx(16), 76, 7, 0, "commoner", "smith", V,
    `${cfg.short} 제자들 병기도 내가 벼리오.`, Math.PI);
  hall(vx(-34), 76, 11, 7, 3.8, 0, N.rest, "restaurant", V, Math.PI);
  owner("restaurant", `${N.rest} 주인`, vx(-34), 76, 7, 0, "commoner", "restaurant_host", V,
    "하산한 제자들이 한잔하는 곳이오.", Math.PI);
  hall(vx(34), 76, 10, 7, 3.6, 0, N.tea, "tea", V, Math.PI);
  owner("tea", `${N.tea} 주인`, vx(34), 76, 7, 0, "commoner", "tea_host", V,
    "산바람 맞고 내려오면 따뜻한 차가 제일이오.", Math.PI);
  hall(vx(48), 58, 9, 6, 3.4, 0, N.station, "station", V);
  owner("station", `${N.station}지기`, vx(48), 58, 6, 0, "commoner", "station_keeper", V,
    "말은 남쪽 길목 표지에서 빌리시오.");
  for (const [x, z] of [[vx(-48), 58], [vx(-48), 76], [vx(48), 76], [vx(-52), 67], [vx(54), 67]])
    hall(x, z, 8, 6, 3.2, 0, null, null, V);
  for (const [x, z, sign] of [[-7, 63, "떡 노점"], [7, 63, "과일 노점"],
    [-7, 70, "약초 노점"], [24, 70, "잡화 노점"]])
    elements.push({ kind: "stall", x, z, w: 2.6, d: 1.5, h: 0.9, sign, zone: V });
  elements.push(
    { kind: "table", x: L.villageShift.innX + 4, z: 63 },
    { kind: "table", x: L.villageShift.innX - 4, z: 63 },
    { kind: "chest", x: L.villageShift.innX - 5, z: 56 },
  );
  npc("beggar", "개방 거지", -5, 64, 0, "beggar", "beggar", V,
    `한 푼만 주시오… ${cfg.short} 산문 소식은 개방이 다 압니다.`, { wanderRadius: 2.5 });
  const residentLines = [
    `${cfg.name} 덕에 이 마을이 먹고사오.`, "산길은 비 오면 미끄러우니 조심하시오.",
    "제자들이 아침마다 연무장에서 무공을 익히는 소리가 들리오.",
    "손님이면 산문지기에게 용무를 밝히고 허락을 받으시오.",
    "약초는 산자락에서 캐오. 객잔에서 의뢰도 받는다오.",
    "초보 무인들은 마을에서 의뢰하며 크는 게 순서요.",
  ];
  residentLines.forEach((line, i) => {
    const x = [-26, 26, -42, 42, -10, 12][i], z = i % 2 ? 69 : 64;
    npc(`resident${i + 1}`, `${cfg.village} 주민`, x, z, 0, "commoner", "resident", V, line,
      { wanderRadius: 3, route: i < 2 ? [[x, 64], [x > 0 ? 8 : -8, 64], [x > 0 ? 8 : -8, 69], [x, 69]] : undefined });
  });
  npc("traveler1", "강호 여행객", 4, 72, 0, "commoner", "traveler", V,
    `${cfg.name}에 구경 가려는데 산문 허락을 받아야 한다더군.`, { wanderRadius: 3 });
  npc("porter1", "짐꾼", 3, 60, 0, "commoner", "porter", V,
    `산 위 ${N.dining}까지 쌀을 져 나르는 길이오.`,
    { route: [[3, 62], [3, 30], [3, outerMaxZ + 2], [3, -2], [3, 30]], speed: 1.6 });

  // ---------- 외곽·객전 (허락받은 손님까지) ----------
  const O = "outer";
  const OH = L.outerHalls;
  npc("guard1", "산문지기", -3.4, outerMaxZ + 4.5, +(OUTER_Y - 0.5).toFixed(2), "martial", "guard", "path",
    "멈추시오. 산문 안은 허락 없이 들어갈 수 없소. 용무를 밝히시오.", { wanderRadius: 0.8 });
  npc("guard2", "산문지기", 3.4, outerMaxZ + 4.5, +(OUTER_Y - 0.5).toFixed(2), "martial", "guard", "path",
    `같은 정파라도 절차는 같소. 허락을 받으면 ${N.guestHall}까지 드시오.`, { wanderRadius: 0.8 });

  const hallSpec = (sp, baseY, sign, fac, z) => hall(sp[0], sp[1], sp[2], sp[3], sp[4], baseY, sign, fac, z, sp[5] || 0);
  hallSpec(OH.guest, OUTER_Y, N.guestHall, "house", O);
  owner("host", "지객 제자", OH.guest[0], OH.guest[1], OH.guest[3], OUTER_Y, "martial", "martial", O,
    `손님은 ${N.guestHall}에서 쉬시오. 핵심 구역은 본문 제자만 들어가오.`);
  hallSpec(OH.dining, OUTER_Y, N.dining, "restaurant", O);
  owner("cook", `${N.dining}지기`, OH.dining[0], OH.dining[1], OH.dining[3], OUTER_Y, "commoner", "waiter", O,
    "제자 식사는 여기서 하오. 손님도 허락이 있으면 드시오.");
  hallSpec(OH.dorm, OUTER_Y, N.outerDorm, "house", O);
  hallSpec(OH.pharm, OUTER_Y, N.sectPharm, "pharmacy", O);
  owner("sect_pharmacist", "약방 제자", OH.pharm[0], OH.pharm[1], OH.pharm[3], OUTER_Y, "commoner",
    "pharmacist", O, "수련하다 다친 제자들이 오는 곳이오.");
  hallSpec(OH.smith, OUTER_Y, N.sectSmith, "smithy", O);
  owner("sect_smith", "대장간 제자", OH.smith[0], OH.smith[1], OH.smith[3], OUTER_Y, "commoner", "smith", O,
    "본문 병기를 벼리는 곳이오.");
  hallSpec(OH.wh, OUTER_Y, N.warehouse, "warehouse", O);
  hallSpec(OH.side, OUTER_Y, N.sideHall, "house", O);
  hallSpec(OH.extra, OUTER_Y, null, null, O);

  const mainArena = L.arenas[0];
  npcs.push({ id: `${cfg.id}_npc1`, name: `연무장 사형`, x: mainArena[0] - 4, z: mainArena[1],
    y: OUTER_Y, role: "martial", job: "martial", zone: O,
    line: cfg.line, color: 0xd8d2c4, wanderRadius: 2.5 });
  npc("disciple2", `${cfg.short} ${cfg.disciple}`, mainArena[0] + 5, mainArena[1] - 2, OUTER_Y, "martial",
    "martial", O, "비무라면 받아주겠소. 연무장에서는 예를 갖추시오.", { wanderRadius: 3 });
  npc("disciple3", `${cfg.short} ${cfg.disciple}`, mainArena[0] + 7, mainArena[1] + 2, OUTER_Y, "martial",
    "martial", O, "외문제자는 여기서 수련하고 의뢰로 공헌을 쌓소.",
    { route: [[mainArena[0] + 7, mainArena[1] + 2], [mainArena[0] + 7, mainArena[1] - 4],
      [mainArena[0] - 7, mainArena[1] - 4], [mainArena[0] - 7, mainArena[1] + 2]], speed: 1.4 });
  npc("disciple4", `${cfg.short} ${cfg.disciple}`, -10, -4, OUTER_Y, "martial",
    "martial", O, "산 아래 마을 의뢰부터 차근차근 하시오.", { wanderRadius: 3 });
  npc("patrol1", "순찰 제자", 12, 3, OUTER_Y, "martial", "patrol", O,
    "외곽을 순찰 중이오. 허락 없는 자는 물러나시오.",
    { route: [[12, 3], [12, outerMinZ + 4], [-12, outerMinZ + 4], [-12, 3]], speed: 1.7 });
  npc("porter2", "행자", -18, -12, OUTER_Y, "commoner", "porter", O,
    "물을 길어 오르는 길입니다.", { wanderRadius: 3 });

  // ---------- 핵심 구역 (소속원만) ----------
  const C = "core";
  const CH = L.coreHalls;
  npc("inner_guard", "내문지기", 3.4, outerMinZ - 4, +(OUTER_Y + 1.26).toFixed(2), "martial", "guard", "path",
    `내문 안쪽은 본문 제자만 들어가오. 손님은 ${N.guestHall}으로 돌아가시오.`, { wanderRadius: 0.8 });
  hallSpec(CH.main, CORE_Y, N.mainHall, "office", C);
  owner("chief_disciple", "수제자", CH.main[0], CH.main[1], CH.main[3], CORE_Y, "martial", "martial", C,
    "본전에서는 문파의 큰일을 논하오.");
  hallSpec(CH.lib, CORE_Y, N.library, "book", C);
  owner("librarian", "장서각지기", CH.lib[0], CH.lib[1], CH.lib[3], CORE_Y, "commoner", "clerk", C,
    "비급은 소속과 지위가 서야 열람할 수 있소.");
  hallSpec(CH.disc, CORE_Y, N.discipline, "office", C);
  owner("discipline", "계율원 제자", CH.disc[0], CH.disc[1], CH.disc[3], CORE_Y, "martial", "martial", C,
    "문파 규율을 어기면 파문까지 각오하시오.");
  hallSpec(CH.dorm, CORE_Y, N.coreDorm, "house", C);
  hallSpec(CH.elder, CORE_Y, N.elderHall, "house", C);
  owner("elder", `${cfg.short} 장로`, CH.elder[0], CH.elder[1], CH.elder[3], CORE_Y, "martial", "martial", C,
    "젊은 무인은 기초를 다지는 데 시간을 아끼지 마라.");
  hallSpec(CH.secret, CORE_Y, N.secretHall, "warehouse", C);
  hallSpec(CH.extraL, CORE_Y, null, null, C);
  hallSpec(CH.extraR, CORE_Y, null, null, C);
  npc("core_disciple1", `${cfg.short} ${cfg.disciple}`, -8, -58, CORE_Y, "martial",
    "martial", C, "핵심 구역은 조용히 수련하는 곳이오.", { wanderRadius: 2.5 });
  npc("core_disciple2", `${cfg.short} ${cfg.disciple}`, 9, -59, CORE_Y, "martial",
    "martial", C, `${N.library} 비급은 지위가 올라야 볼 수 있소.`, { wanderRadius: 2.5 });

  // ---------- 소품: 봉우리·나무·등롱·약초 ----------
  for (const [x, z, s] of L.peaks)
    elements.push({ kind: "peak", x, z, scale: s, color: cfg.rock });
  const treeKind = cfg.treeKind || (cfg.snow ? "pine" : "tree");
  const treeSpots = [
    [-56, 56, 0], [56, 62, 0], [-24, 52, 0], [24, 52, 0], [-12, 34, 2.2],
    [12, 26, 3.2], [-14, 16, 4.2], [14, 18, 3.9], [-44, -28, OUTER_Y],
    [44, -28, OUTER_Y], [-20, -30, OUTER_Y], [20, -30, OUTER_Y],
    [-40, -70, CORE_Y], [40, -70, CORE_Y], [-18, -70, CORE_Y], [18, -70, CORE_Y],
    [-56, -52, 2], [56, -48, 2],
  ];
  for (const [x, z, y] of treeSpots)
    props.push({ kind: treeKind, x, z, baseY: y, color: leafC, snow: !!cfg.snow });
  for (const [x, z, y] of [[-5, outerMaxZ + 4, +(OUTER_Y - 0.24).toFixed(2)], [5, outerMaxZ + 4, +(OUTER_Y - 0.24).toFixed(2)],
    [-5, outerMinZ - 2, +(OUTER_Y + 0.63).toFixed(2)], [5, outerMinZ - 2, +(OUTER_Y + 0.63).toFixed(2)],
    [-8, 64, 0], [8, 64, 0], [-14, -12, OUTER_Y], [14, -12, OUTER_Y], [0, -60, CORE_Y]])
    props.push({ kind: "lantern", x, z, baseY: y });
  for (const [x, z, y, s] of [[-18, 40, 1.2, 1.2], [18, 36, 1.7, 1],
    [-24, -2, OUTER_Y, 0.9], [24, -18, OUTER_Y, 1.1], [-34, -58, CORE_Y, 1]])
    props.push({ kind: "rock", x, z, baseY: y, scale: s, color: cfg.rock });
  props.push(
    { kind: "well", x: -26, z: 67 }, { kind: "cart", x: 10, z: 74 },
    { kind: "jar", x: -10, z: 56 }, { kind: "jar", x: 12, z: 56 },
    { kind: "crate", x: 40, z: -10, baseY: OUTER_Y },
    { kind: "banner", x: -6, z: outerMaxZ, baseY: OUTER_Y, color: roofC },
    { kind: "banner", x: 6, z: outerMaxZ, baseY: OUTER_Y, color: roofC },
    { kind: "herb", x: -16, z: 44, tag: "herb", label: "산약초" },
    { kind: "herb", x: 18, z: 48, tag: "herb", label: "산약초" },
    { kind: "herb", x: -22, z: 22, baseY: 3.4, tag: "herb", label: "산약초" },
  );

  const B = cfg.bounds;
  const layout = {
    id: cfg.id,
    bounds: { ...B },
    ground: { w: B.maxX - B.minX + 48, d: B.maxZ - B.minZ + 48, color: cfg.ground, x: 0, z: 1 },
    palette: { wall: wallC, roof: roofC, leaf: leafC, rock: cfg.rock },
    zones: [
      { id: "core", name: cfg.zoneNames.core, kind: "sect_core",
        minX: -cfg.core.w / 2, maxX: cfg.core.w / 2, minZ: coreMinZ, maxZ: coreMaxZ,
        desc: `${N.mainHall}·${N.library}·${N.coreDorm}. 소속 문파원만 들어간다.` },
      { id: "outer", name: cfg.zoneNames.outer, kind: "sect_outer",
        minX: -cfg.outer.w / 2, maxX: cfg.outer.w / 2, minZ: outerMinZ, maxZ: outerMaxZ,
        desc: `${N.guestHall}·연무장·${N.outerDorm}. 산문 허락을 받은 손님까지.` },
      { id: "path", name: cfg.zoneNames.path, kind: "sect_path",
        minX: -24, maxX: 24, minZ: outerMaxZ, maxZ: 50,
        desc: "산 아래 마을에서 산문으로 오르는 길. 누구나 오간다." },
      { id: "village", name: cfg.zoneNames.village, kind: "sect_village",
        minX: B.minX, maxX: B.maxX, minZ: 50, maxZ: B.maxZ,
        desc: "산 아래 마을. 객잔·상점·주민이 있어 초보가 성장할 수 있다." },
    ],
    roads: [
      { x: 0, z: 66, w: L.villageShift.plazaW, d: 7, color: 0xcbb98a },
      { x: 0, z: 67, w: 7, d: 34, color: 0xc4b088 },
      { x: 0, z: cfg.outer.z, w: cfg.outer.w - 12, d: 8, color: 0xcbb98a, y: OUTER_Y },
      { x: 0, z: cfg.core.z + 3, w: cfg.core.w - 12, d: 7, color: 0xcbb98a, y: CORE_Y },
    ],
    elements, props, npcs,
    travelPoint: { x: 0, z: 80 },
    exits: [{ x: 0, z: B.maxZ, label: "산 아래 길" }],
    spawnPoints: { start: { x: 0, z: 2 } },
  };

  // 건물 겹침 검사
  const halls = elements.filter((e) => e.kind === "hall");
  for (let i = 0; i < halls.length; i++) for (let j = i + 1; j < halls.length; j++) {
    const a = halls[i], b = halls[j];
    if (Math.abs(a.baseY - b.baseY) > 0.5) continue;
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.1)
      throw new Error(`${cfg.id}: 건물 겹침 ${a.sign || "?"}(${a.x},${a.z}) / ${b.sign || "?"}(${b.x},${b.z})`);
  }
  const ids = new Set();
  for (const n of npcs) {
    if (ids.has(n.id)) throw new Error(`${cfg.id}: npc id 중복 ${n.id}`);
    ids.add(n.id);
  }
  // 산길 경사도 검사 (core.test.ts: <= 0.38)
  for (const r of elements.filter((e) => e.kind === "ramp" && e.surface === "path")) {
    const slope = Math.abs(r.h1 - r.h0) / (r.d ?? 9);
    if (slope > 0.38) throw new Error(`${cfg.id}: 산길 경사 ${slope.toFixed(3)} > 0.38`);
  }
  return layout;
}

const fileUrl = new URL("../data/hub-layouts.json", import.meta.url);
const data = JSON.parse(readFileSync(fileUrl, "utf8"));
for (const cfg of SECTS) {
  const layout = buildSect(cfg);
  const idx = data.layouts.findIndex((l) => l.id === cfg.id);
  if (idx >= 0) data.layouts[idx] = layout; else data.layouts.push(layout);
  const halls = layout.elements.filter((e) => e.kind === "hall");
  console.log(`${cfg.id}: style=${cfg.layout.style} bounds=${cfg.bounds.maxX - cfg.bounds.minX}x${cfg.bounds.maxZ - cfg.bounds.minZ}, 건물 ${halls.length}채(이름 ${halls.filter((e) => e.sign).length}), NPC ${layout.npcs.length}명`);
}
writeFileSync(fileUrl, JSON.stringify(data, null, 1) + "\n");
console.log(`hub-layouts.json: ${data.layouts.length} layouts`);
