#!/usr/bin/env node
// tools/gen-npc-profiles.mjs — NPC 인물 프로필 결정적 생성기
//   Batch 1 (2026-12-31): 정파 7개 거점(무당·화산·아미·곤륜·청성·공동·점창) 513명
//   Batch 2 (2026-12-31): 대도시·강호 마을 12곳(항주·소주·낙양·개봉·성도·장안·양주·금릉·중경·제남·무창·객잔 마을) 938명
//   Batch 3 (2026-12-31): 사파·마교·개방·새외·접경 9곳(마교 총단·혈운관 전초·수로채·녹림·흑도·남만·북해빙궁·개방·접경 시장) 380명
//   소림 115명(data/npc-profiles/shaolin.json) 포함 전 1,946명의 이름·배경이 전역에서 고유하다.
//
// data/hub-layouts.json 의 7개 거점 NPC 513명의 id·원래 직함(원래 name)·role·job·zone 을 그대로 읽어,
// 개인 이름·도호·법명·별호·나이·성별·출신·5축 능력치·성격·거점 맞춤 배경·거점 내 인연을 입힌
// 거점별 JSON(data/npc-profiles/{hubId}.json)을 만든다. hub-layouts.json 은 손대지 않는다(뒤에 얹는 레이어).
//
//   · 같은 입력 → 같은 출력 (FNV-1a 해시 + mulberry32 시드). Math.random 없음.
//   · 이름은 소림 115명 포함 전 8거점에서 유일 · 거점 내 중복 0 · 배경 513개 전부 고유.
//   · 문파 고증: 무당·곤륜·청성·공동 도사 계열은 도호 2자, 아미 여승(사태·여승·스님·노수·법사·사범·장로·수제자…)은
//     법호 2자 + gender "f" (npc-dna.js 가 민머리·절제 승복으로 그림), 아미 속가 여제자는 속가 이름.
//   · 별호(한자 병기)는 장로·사범·수제자·장문인 등 고수급.
//   · 인연은 같은 거점 안의 실재 NPC 끼리 양방향.
//
// 사용: node tools/gen-npc-profiles.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LAYOUT_PATH = path.join(ROOT, "data", "hub-layouts.json");
const OUT_DIR = path.join(ROOT, "data", "npc-profiles");
const SHAOLIN_PATH = path.join(ROOT, "data", "npc-profiles", "shaolin.json");
const HUB_IDS = ["wudang", "huashan", "emei", "kunlun", "qingcheng", "kongtong", "diancang"];

// ---------- 결정적 난수 ----------
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
const int = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

// ---------- 이름 재료 ----------
// 주의: 성씨 배열(SURNAMES)에 항목을 중간에 넣거나 빼면 Math.floor(rng() * length)가 달라져
//       기존 NPC 전원의 이름이 흔들린다. 새 성씨가 필요하면 배열을 건드리지 말고 전용 오버라이드로
//       처리한다(예: 사천당가 당(唐)씨 → 아래 CITY_NAME_OVERRIDE).
const SURNAMES = [
  "진", "한", "유", "심", "조", "장", "백", "노", "구", "홍", "고", "이", "박", "최", "윤", "우", "송", "맹", "하", "성",
  "옥", "석", "초", "도", "임", "강", "문", "양", "서", "권", "염", "태", "황", "주", "신", "안", "류", "위", "설", "반",
  "방", "모", "단", "곡", "왕", "두", "호", "진", "명", "남궁", "동방", "사마", "제갈", "황보", "공손", "하후", "선우", "단목", "장손",
];
const MALE_SYL = [
  "만", "석", "재", "원", "문", "초", "연", "복", "철", "사", "평", "칠", "두", "산", "도", "경", "수", "일", "덕", "구",
  "백", "효", "성", "하", "상", "용", "호", "진", "태", "현", "준", "영", "민", "강", "웅", "범", "건", "승", "욱", "규",
  "환", "빈", "운", "학", "송", "봉", "기", "달", "창", "명", "광", "익", "찬", "우", "직", "겸", "양", "온", "림", "흥",
  "보", "배", "갑", "병", "정", "무", "열", "협", "의", "충", "신", "맹", "표", "남", "극", "훈", "교", "율", "헌", "결",
  "담", "윤", "락", "관", "식", "근", "엽", "지", "훈", "석",
];
const FEMALE_SYL = [
  "소", "연", "령", "옥", "선", "하", "분", "아", "심", "초", "화", "월", "란", "매", "은", "채", "미", "설", "향", "정",
  "숙", "자", "혜", "묘", "진", "수", "빈", "영", "경", "완", "윤", "서", "현", "주", "희", "린", "슬", "원", "애", "담",
  "유", "청", "벽", "단", "지", "예", "을", "계", "죽", "국", "소", "아", "연", "령", "옥", "선", "하", "분", "월", "란",
];
const DAO_PREFIX = [
  "청", "현", "태", "진", "옥", "운", "송", "학", "령", "정", "명", "허", "원", "자", "벽", "금", "은", "설", "빙", "상",
  "지", "통", "묘", "일", "무", "공", "양", "도", "법", "성", "혜", "연", "각", "덕", "보", "가", "심", "평", "호", "창",
  "용", "봉", "월", "매", "란", "죽", "국", "단", "오", "담", "석", "광", "휘", "해", "안", "화", "풍", "산", "천", "룡",
];
const DAO_SUFFIX = [
  "허", "진", "을", "현", "학", "령", "명", "원", "양", "운", "수", "안", "계", "각", "공", "덕", "연", "조", "심", "선",
  "기", "풍", "월", "설", "산", "천", "호", "룡", "학", "송", "매", "란", "석", "담", "오", "정", "화", "광", "휘", "청",
  "해", "안", "옥", "빙", "상", "지", "통", "묘", "일", "무", "도", "법", "성", "혜", "연", "각", "덕", "보", "가", "평",
];

// ---------- 거점별 고증·배경 재료 ----------
const HUBS = {
  wudang: {
    sect: "무당파", sectShort: "무당", village: "균현촌", mountain: "무당산", region: "호북",
    lands: ["태극전", "자소궁", "오룡봉", "진무전", "현천사", "죽림정", "연단방", "도덕당", "태화서각", "옥허궁", "오룡도관", "경전각", "영부창고", "오룡승방", "자소궁 다정", "부도옥"],
    arts: ["태극검법", "태을검법", "오룡검법", "청허검법", "면면장"],
    weapons: ["태극검", "오룡검", "청봉검", "도가의 목검"],
    weaponsAcc: "태극검을", weaponsAcc2: "목검을",
    dishes: ["도가 두부", "산채비빔밥", "버섯탕", "연근조림"],
    teas: ["태청차", "오룡차", "죽림차", "도가 청차"],
    herbs: ["오룡봉 영지", "무당산 황정", "자소초", "석곡"],
    cloths: ["청포", "흰 무명", "도가 도포"],
    origins: ["균현촌", "무당산", "균주", "호북", "양양", "한수 나루", "운양", "방현", "금릉"],
    epithets: ["태극검객(太極劍客)", "청운도인(靑雲道人)", "현문검수(玄門劍手)", "오룡검사(五龍劍士)", "무당노도(武當老道)", "태을진인(太乙眞人)",
      "송학도인(松鶴道人)", "진무검객(眞武劍客)", "자소검수(紫霄劍手)", "청허도인(淸虛道人)", "운룡검객(雲龍劍客)", "옥허검사(玉虛劍士)"],
  },
  huashan: {
    sect: "화산파", sectShort: "화산", village: "화음촌", mountain: "화산", region: "섬서",
    lands: ["매화당", "비검당", "연무당", "옥녀봉", "청매정", "매화원", "검총", "검제각", "자하각", "연화봉", "연화정", "다선정", "청송원", "옥녀각", "연화검각"],
    arts: ["매화검법", "자하신공", "비검술", "화산구식", "연환검법"],
    weapons: ["매화검", "청봉검", "비검", "자하검"],
    weaponsAcc: "매화검을", weaponsAcc2: "청봉검을",
    dishes: ["화산 산채", "매화주", "산닭탕", "표고버섯전골"],
    teas: ["청매차", "조양차", "다선차", "매화차"],
    herbs: ["화산 황정", "백매초", "자하초", "석곡"],
    cloths: ["청포", "매화 비단", "흰 무명"],
    origins: ["화음촌", "화산", "화음", "섬서", "서안", "동관", "위남", "화주", "낙양"],
    epithets: ["매화검객(梅花劍客)", "자하검수(紫霞劍手)", "비검수(飛劍手)", "옥녀검객(玉女劍客)", "화산노검(華山老劍)", "청송검사(靑松劍士)",
      "매화검수(梅花劍手)", "연화검객(蓮花劍客)", "비검당주(飛劍堂主)", "자하도인(紫霞道人)", "옥녀봉주(玉女峰主)", "청매검객(靑梅劍客)"],
  },
  emei: {
    sect: "아미파", sectShort: "아미", village: "아미촌", mountain: "아미산", region: "사천",
    lands: ["금정각", "만년장경각", "설법당", "선정당", "선당", "여승방", "제자암자", "아미정", "청련정", "소찬당", "은침방", "복호방", "약왕당", "자비당", "죽엽차정", "운무정", "금정다관"],
    arts: ["금정검법", "아미운보", "회풍검법", "금정면장", "자비검"],
    weapons: ["금정검", "청련검", "은침", "아미 단검"],
    weaponsAcc: "금정검을", weaponsAcc2: "청련검을",
    dishes: ["소찬 두부", "죽엽밥", "산채탕", "연근정식"],
    teas: ["죽엽차", "금정차", "청련차", "운무차"],
    herbs: ["금정 영지", "아미 황정", "청련초", "설련초"],
    cloths: ["회청 승복", "삼베 승복", "소박한 무명"],
    origins: ["아미촌", "아미산", "가정", "성도", "아미산 아래", "청의강", "아미현", "중경", "가주"],
    epithets: ["금정사태(金頂師太)", "운해비구(雲海比丘)", "청련검객(靑蓮劍客)", "금정검수(金頂劍手)", "아미노니(峨嵋老尼)", "연화검객(蓮花劍客)",
      "자비사태(慈悲師太)", "금정노수(金頂老修)", "청련비구(靑蓮比丘)", "선정법사(禪定法師)", "설법대사(說法大師)", "금정검객(金頂劍客)"],
  },
  kunlun: {
    sect: "곤륜파", sectShort: "곤륜", village: "곤륜촌", mountain: "곤륜산", region: "서역",
    lands: ["빙성정", "설로정", "빙심서재", "빙옥각", "풍설연무당", "화덕당", "빙설주루", "설문객관", "빙성향당", "설삼약방", "천지당", "옥경당", "설산당", "북풍정", "빙심서각", "한옥거처", "내성"],
    arts: ["곤륜검법", "빙하검기", "천지신공", "설산검법", "옥허심법"],
    weapons: ["빙하검", "옥허검", "설산검", "천산 단검"],
    weaponsAcc: "빙하검을", weaponsAcc2: "옥허검을",
    dishes: ["양고기 구이", "설산 버섯탕", "마른 고기", "설연죽"],
    teas: ["빙성차", "설련차", "천산차", "설원 청차"],
    herbs: ["천산 설련", "빙하 영지", "설삼", "곤륜 황정"],
    cloths: ["양털 모피", "빙백 무명", "서역 비단"],
    origins: ["곤륜촌", "서역", "곤륜산", "고창", "누란", "천산", "옥문관", "사주", "돈황"],
    epithets: ["빙하검객(氷河劍客)", "옥허도인(玉虛道人)", "설산검수(雪山劍手)", "곤륜노도(崑崙老道)", "빙심검사(氷心劍士)", "서극검객(西極劍客)",
      "천지검수(天地劍手)", "빙옥도인(氷玉道人)", "북풍검객(北風劍客)", "설련도인(雪蓮道人)", "빙성검수(氷城劍手)", "서역검사(西域劍士)"],
  },
  qingcheng: {
    sect: "청성파", sectShort: "청성", village: "청성촌", mountain: "청성산", region: "촉중",
    lands: ["송풍당", "청성무관", "송림객사", "청풍정", "송림다정", "청성승방", "청정당", "장로원", "청죽방", "청성단방", "청성선당", "상청궁", "청성도정", "청성차정", "도장서각", "송운거처", "대나무 숲"],
    arts: ["송풍검법", "청성검법", "송풍쾌검", "청죽심법", "송백검기"],
    weapons: ["송풍검", "청죽검", "송백검", "청성 단검"],
    weaponsAcc: "송풍검을", weaponsAcc2: "청죽검을",
    dishes: ["청성 죽엽밥", "대나무 순", "두부탕", "청성 냉면"],
    teas: ["청성차", "죽림차", "송림차", "청풍차"],
    herbs: ["청성 황정", "죽엽 영지", "송림초", "청죽삼"],
    cloths: ["송록 무명", "청회 무명", "대나무 빗살 무명"],
    origins: ["청성촌", "청성산", "성도", "관현", "청성 아래", "민강", "촉중", "중경", "성도 남문"],
    epithets: ["송풍검객(松風劍客)", "청성검수(靑城劍手)", "죽림도인(竹林道人)", "청운검사(靑雲劍士)", "송백검객(松柏劍客)", "심청검수(深靑劍手)",
      "청풍도인(淸風道人)", "송령검객(松靈劍客)", "죽엽검수(竹葉劍手)", "상청도인(上淸道人)", "청죽검사(靑竹劍士)", "송림검객(松林劍客)"],
  },
  kongtong: {
    sect: "공동파", sectShort: "공동", village: "공동촌", mountain: "공동산", region: "농서",
    lands: ["농산학당", "공동산정", "협객정", "칠상연무당", "집회정", "공동객사", "단약방", "칠상서각", "집법당", "수련방", "공동승방", "공동약방", "복마전", "복마창고", "칠상약방", "호걸주루", "송하차정"],
    arts: ["칠상권법", "복마권법", "공동장법", "칠상심법", "농산권"],
    weapons: ["칠상권", "복마권", "공동 단검", "농산 철장"],
    weaponsAcc: "칠상권을", weaponsAcc2: "복마권을",
    dishes: ["농산 국수", "양고기 탕", "마른 만두", "황토 잡곡밥"],
    teas: ["송하차", "황토차", "농산차", "칠상차"],
    herbs: ["공동 황정", "복마초", "농산 영지", "황토 삼"],
    cloths: ["황갈 무명", "먹회 무명", "암록 모포"],
    origins: ["공동촌", "공동산", "평량", "농서", "농산", "장안", "위주", "고원", "정원"],
    epithets: ["칠상권사(七傷拳師)", "공동노도(崆峒老道)", "복마권객(伏魔拳客)", "농산권수(隴山拳手)", "황토권사(黃土拳師)", "칠상검객(七傷劍客)",
      "공동도인(崆峒道人)", "복마도인(伏魔道人)", "농서권객(隴西拳客)", "집법권사(執法拳師)", "송하권수(松下拳手)", "칠상도인(七傷道人)"],
  },
  diancang: {
    sect: "점창파", sectShort: "점창", village: "점창촌", mountain: "점창산", region: "운남",
    lands: ["이해선창", "창산약초창", "창산표각", "청운객사", "점창다정", "이해수루", "운해정", "창산정", "창산무관", "운해약초창", "서봉", "장로원", "검율당", "창해서각", "점창집법당", "창해다정", "이해정", "창해전", "동봉"],
    arts: ["운해검법", "유엽검법", "회풍검법", "어검술", "창산심법"],
    weapons: ["운해검", "창산검", "유엽검", "어검"],
    weaponsAcc: "운해검을", weaponsAcc2: "창산검을",
    dishes: ["이해 생선탕", "운남 국수", "산채밥", "죽통밥"],
    teas: ["보이차", "창산차", "운해차", "이해차"],
    herbs: ["운남 삼칠", "창산 영지", "설련초", "점창 황정"],
    cloths: ["남백 무명", "청옥 비단", "운남 염직"],
    origins: ["점창촌", "점창산", "대리", "이해", "운남", "창산", "남조", "동해", "서봉"],
    epithets: ["운해검객(雲海劍客)", "창산검수(蒼山劍手)", "점창검사(點蒼劍士)", "남백검객(南白劍客)", "연회검수(煙霞劍手)", "어검수(御劍手)",
      "운해장로(雲海長老)", "창해검객(滄海劍客)", "점창노검(點蒼老劍)", "옥국검수(玉局劍手)", "서봉검객(西峰劍客)", "이해검사(洱海劍士)"],
  },
};

// ============================================================
//  Batch 2 (2026-12-31) — 대도시·강호 마을 12곳 938명
//    hangzhou(174) · suzhou(120) · luoyang(117) · kaifeng(117) · chengdu(115) · xian(107) ·
//    yangzhou(38) · nanjing(37) · chongqing(35) · jinan(35) · wuhan(34) · inn_village(9)
//  정파 7개 거점과 같은 결정적 생성기(FNV-1a + mulberry32)를 쓰되, 분류는 문파 계층이 아니라
//  도시 직업(job)·직함(name)으로 한다: 점소이·객잔 주인·주모·대장장이·의원·약초상·어부·생선장수·
//  포쾌·관군·서생·행상·기생·주민·아이 등. 인명 풀·배경 유일성 집합은 소림 115 + 정파 513 +
//  도시 938 = 1,566명 전부가 공유(전역 유일).
// ============================================================
const CITY_HUB_IDS = ["hangzhou", "suzhou", "luoyang", "kaifeng", "chengdu", "xian", "yangzhou", "nanjing", "chongqing", "jinan", "wuhan", "inn_village"];
// 도시 전용 이름 오버라이드 — 성씨 풀(SURNAMES)·시드 난수를 건드리지 않고 특정 NPC의 이름만 고정한다.
// 사천당가(성도 chengdu)는 당(唐)씨 세가: 당천영(가주)·당화미(약재상)·당서국(접선책)·당백율(심부름꾼).
// 오버라이드는 이름을 만든 뒤에 덮어쓰므로 rng() 소비 순서가 그대로라 다른 필드는 바뀌지 않는다.
const CITY_NAME_OVERRIDE = {
  "chengdu|cd_dangga_youth": "당천영",
  "chengdu|cd_dangga_pharmacist": "당화미",
  "chengdu|cd_dangga_contact": "당서국",
  "chengdu|cd_dangga_errand": "당백율",
};
const CITIES = {
  hangzhou: {
    city: "항주", region: "절강",
    lands: ["서호", "소제춘효", "유랑문", "영은사", "뇌봉탑", "단교", "화항관어", "유화항", "시전 광장", "청하방", "성황산", "행화촌", "호심정", "삼담인월", "황룡동", "구계연환", "보석산", "대마두", "금자교", "송성", "옥수교", "운하 잔교", "운하 창고", "서호 다관"],
    dishes: ["서호 초어", "동파육", "송소어", "묵동자", "삼선탕", "오리구이"],
    teas: ["용정차", "서호 유차", "구곡홍매", "향림차", "금계차"],
    herbs: ["서호 연심", "항주 황정", "백출", "삼칠"],
    cloths: ["항주 비단", "호주 면포", "청포"],
    origins: ["항주", "소흥", "가흥", "호주", "금화", "저수", "온주", "절강", "강남"],
    epithets: ["서호검객(西湖劍客)", "전당호상(錢塘豪商)", "운하표두(運河鏢頭)", "영은거사(靈隱居士)", "뇌봉검수(雷峰劍手)", "청하방객(淸河坊客)", "소제유객(蘇堤遊客)", "전당포객(錢塘捕客)"],
  },
  suzhou: {
    city: "소주", region: "강남",
    lands: ["졸정원", "창랑정", "사자림", "호구탑", "한산사", "관전 거리", "평강로", "산당 거리", "오중 저잣거리", "금계호", "호구 거리", "유원", "태호", "고소 다관", "본초원", "매화장", "기원사", "석비림", "오중 문단", "오중 나루"],
    dishes: ["소주 탕면", "송서 궈이", "오미장육", "생전만두", "태호 삼백", "계두미"],
    teas: ["벽라춘", "호주차", "고소차", "수향차"],
    herbs: ["태호 연근", "소주 황정", "오지", "창랑초"],
    cloths: ["소주 비단", "염색 무명", "자수 비단"],
    origins: ["소주", "오군", "곤산", "상숙", "태호", "무석", "가흥", "강남", "오중"],
    epithets: ["수향검객(水鄕劍客)", "오중호상(吳中豪商)", "졸정원객(拙政園客)", "한산거사(寒山居士)", "호구탑수(虎丘塔守)", "관전표두(觀前鏢頭)", "창랑객(滄浪客)", "벽라차인(碧螺茶人)"],
  },
  luoyang: {
    city: "낙양", region: "하남",
    lands: ["모란원", "신도 궁성", "신도 거리", "천당", "백마사", "이수", "용문 석굴", "관림", "금포성", "정정문", "낙수", "난수", "화청궁", "북시", "남시", "자의방", "연화동", "향산사", "상청궁", "신도 주루"],
    dishes: ["낙양 수석", "모란만두", "양육탕", "수석 연채", "연채탕"],
    teas: ["모란차", "백모란차", "자미차", "낙양 청차"],
    herbs: ["모란 껍질", "낙양 황정", "하남 영지", "황정"],
    cloths: ["하남 무명", "낙양 비단", "포목"],
    origins: ["낙양", "하남", "언사", "맹진", "신안", "공현", "등봉", "이양", "경사"],
    epithets: ["모란검객(牡丹劍客)", "낙양호상(洛陽豪商)", "신도표두(神都鏢頭)", "백마거사(白馬居士)", "용문검수(龍門劍手)", "금포성객(金墉城客)", "모란원객(牡丹園客)", "낙수유객(洛水遊客)"],
  },
  kaifeng: {
    city: "개봉", region: "변량",
    lands: ["대상국사", "철탑", "번루", "변하", "변량 석비림", "청명상하원", "대명 거리", "포공사", "관아 거리", "상선문", "신정문", "용정", "금명지", "홍교", "단결원", "변수", "번루 시전", "서사", "대송 궁도장", "학당"],
    dishes: ["개봉 관탕", "번루 만두", "변하 잉어탕", "포식", "대명 가두탕"],
    teas: ["청명차", "덕승차", "동경차", "변하 청차"],
    herbs: ["변량 황정", "철탑 영지", "개봉 황기", "하남 삼"],
    cloths: ["변량 무명", "개봉 비단", "대명 포목"],
    origins: ["개봉", "변량", "진류", "상구", "기현", "중모", "연진", "동경", "하남"],
    epithets: ["동경검객(東京劍客)", "변량호상(汴梁豪商)", "철탑거사(鐵塔居士)", "번루표두(樊樓鏢頭)", "대명호협(大鳴湖俠)", "청명객(淸明客)", "포공검수(包公劍手)", "상선문객(上善門客)"],
  },
  chengdu: {
    city: "성도", region: "파촉",
    lands: ["초당", "무후사", "금강 다루", "촉금 상회", "파촉 시전", "금강 거리", "동시", "마파주루", "부강", "금강", "관아 거리", "화원", "금관성", "망강루", "청양궁", "대자사", "문수원", "금강교"],
    dishes: ["마파두부", "회과육", "수자계", "단단면", "종수교", "파촉 냉면"],
    teas: ["몽정차", "춘희차", "금강차", "촉금차"],
    herbs: ["파촉 황정", "천궁", "촉삼", "금강 영지"],
    cloths: ["촉금", "파촉 무명", "자수 비단"],
    origins: ["성도", "촉중", "화양", "관현", "신도", "팽주", "금당", "파촉", "아미 아래"],
    epithets: ["촉중검객(蜀中劍客)", "금강호상(錦江豪商)", "파촉표두(巴蜀鏢頭)", "초당거사(草堂居士)", "금관검수(錦官劍手)", "마파객(麻婆客)", "촉금상객(蜀錦商客)", "무후사객(武侯祠客)"],
  },
  xian: {
    city: "장안", region: "관중",
    lands: ["대안탑", "서시", "동시", "황성 성루", "종루", "고루", "곡강지", "화청궁", "병마용", "빈탑", "청룡사", "자은사", "명덕문", "주작대로", "서역 거리", "낙타 마방", "동시 주루", "관중 표국"],
    dishes: ["장안 육협모", "양육포모", "관중 만두", "호탕면", "서역 구이", "동시 면"],
    teas: ["관중차", "동시차", "화산 청차", "장안 청차"],
    herbs: ["관중 황정", "진령 삼", "장안 영지", "화산 황정"],
    cloths: ["관중 무명", "장안 비단", "서역 융단"],
    origins: ["장안", "관중", "함양", "호현", "위수", "임동", "화음", "섬서", "옥문관"],
    epithets: ["장안검객(長安劍客)", "관중호상(關中豪商)", "서역표두(西域鏢頭)", "대안탑객(大雁塔客)", "서시상객(西市商客)", "동시검수(東市劍手)", "곡강유객(曲江遊客)", "장안표객(長安鏢客)"],
  },
  yangzhou: {
    city: "양주", region: "회남",
    lands: ["수서호", "이십사교", "대명사", "백탑", "염운", "동관 거리", "구이 거리", "개원사", "평산당", "야춘", "수서호 다관", "회남 염장", "운하 나루", "명월루"],
    dishes: ["양주초반", "회양 채", "문사두부", "양주 소롱포", "염수오리"],
    teas: ["양주차", "수서호 차", "녹양춘", "회남 청차"],
    herbs: ["양주 황정", "수서호 연심", "회남 백출", "염초"],
    cloths: ["양주 비단", "회남 무명", "동관 포목"],
    origins: ["양주", "광릉", "강도", "고우", "의정", "태주", "회남", "진주"],
    epithets: ["염상호객(鹽商豪客)", "광릉검객(廣陵劍客)", "이십사교객(二十四橋客)", "광릉호상(廣陵豪商)", "회남표두(淮南鏢頭)", "백탑거사(白塔居士)", "대명사객(大明寺客)", "염운검수(鹽運劍手)"],
  },
  nanjing: {
    city: "금릉", region: "강동",
    lands: ["부자묘", "진회하", "유리탑", "자금산", "석비림", "육조", "강남본부", "강남 표국", "진회 다루", "우화대", "중화문", "태평문", "성벽 거리", "북극각", "계명사", "진회 나루"],
    dishes: ["금릉 염수아", "진회 소롱", "금릉 문서", "부자묘 소식", "육조 어탕"],
    teas: ["진회차", "금릉차", "육조차", "우화차"],
    herbs: ["금릉 황정", "자금산 영지", "강동 삼", "진회 연심"],
    cloths: ["운금", "금릉 비단", "강동 무명"],
    origins: ["금릉", "강녕", "강동", "구용", "상원", "수양", "진회", "강남"],
    epithets: ["금릉검객(金陵劍客)", "강동호상(江東豪商)", "진회표두(秦淮鏢頭)", "부자묘객(夫子廟客)", "육조검수(六朝劍手)", "유리탑거사(琉璃塔居士)", "자금유객(紫金遊客)", "금릉포객(金陵捕客)"],
  },
  chongqing: {
    city: "중경", region: "파동",
    lands: ["산성", "조천문", "홍애동", "협곡", "창이", "파촉 표국", "안개약방", "도처", "자기구", "교장구", "림강문", "천문", "호광회관", "산성 주루"],
    dishes: ["중경 매운탕", "산성 만두", "파동 국수", "라육", "고기 매운전골"],
    teas: ["협곡차", "산성차", "파동 청차", "무산차"],
    herbs: ["파동 황정", "협곡 영지", "중경 백출", "산성 삼"],
    cloths: ["파동 무명", "홍애 비단", "산성 포"],
    origins: ["중경", "파현", "강주", "기강", "영천", "산성", "파동", "노주"],
    epithets: ["산성검객(山城劍客)", "파동호상(巴東豪商)", "협곡표두(峽谷鏢頭)", "조천문객(朝天門客)", "홍애검수(紅崖劍手)", "안개약객(安家藥客)", "파촉검객(巴蜀劍客)", "산성포객(山城捕客)"],
  },
  jinan: {
    city: "제남", region: "산동",
    lands: ["대명호", "표돌천", "천불산", "표돌 다관", "대명 시전", "초연루", "관아 거리", "흑호천", "백화주", "오룡담", "천불 기원사", "표돌 궁도장", "산동 회관", "대명호 반점"],
    dishes: ["제남 파대", "산동 만두", "표돌천 어탕", "대명호 연근전", "산동 잡곡밥"],
    teas: ["표돌차", "대명호 차", "산동 청차", "천불차"],
    herbs: ["제남 황정", "천불산 영지", "산동 삼", "대명호 연심"],
    cloths: ["산동 무명", "제남 비단", "표돌 베"],
    origins: ["제남", "역성", "장구", "청주", "산동", "평음", "제양", "태안", "곡부"],
    epithets: ["제남검객(濟南劍客)", "산동호객(山東豪客)", "제남표두(濟南鏢頭)", "표돌천객(趵突泉客)", "천불거사(千佛居士)", "대명호검(大明湖劍)", "초연루객(超然樓客)", "표돌권객(趵突拳客)"],
  },
  wuhan: {
    city: "무창", region: "형초",
    lands: ["황학루", "한구 주루", "장강", "삼진객잔", "성루 거리", "동호", "사산", "귀원사", "장강 표국", "한양 약재 마당", "황학 다정", "장강 시전", "한구 부두", "홍산"],
    dishes: ["무창 어탕", "한구 열건면", "삼진 두피", "장강 잉어탕", "형초 연근탕"],
    teas: ["황학차", "한양차", "형초 청차", "황학 다정차"],
    herbs: ["한양 황정", "형초 영지", "장강 연심", "황학초"],
    cloths: ["형초 무명", "한양 비단", "무창 포"],
    origins: ["무창", "한양", "한구", "강하", "형초", "황주", "악주", "장강 나루"],
    epithets: ["황학루객(黃鶴樓客)", "장강검객(長江劍客)", "한양호상(漢陽豪商)", "무창포두(武昌捕頭)", "형초표두(荊楚鏢頭)", "한구객(漢口客)", "장강검수(長江劍手)", "귀원거사(歸元居士)"],
  },
  inn_village: {
    city: "객잔 마을", region: "중원",
    lands: ["어귀 큰마당", "객잔 홀", "객잔 마당", "우물가", "사파 구역", "행상 좌판", "큰길 어귀", "객잔 뒷길", "마당 우물가"],
    dishes: ["객잔 술고기", "객잔 만두", "마른 안주", "우거지국", "삶은 고기"],
    teas: ["객잔 거친 차", "대완 차", "마을 차", "거친 잎차"],
    herbs: ["마을 약초", "우물가 풀", "들녘 삼", "밭둑 황정"],
    cloths: ["무명", "베", "거친 포"],
    origins: ["객잔 마을", "중원", "낙양", "개봉", "장안", "항주", "소주", "하남", "산동"],
    epithets: ["중원협객(中原俠客)", "객잔촌 협객(客棧村俠客)"],
  },
};

// ---------- 도시 직업 분류 ----------
const CITY_SECT_RE = /^(소림사|무당파|화산파|아미파|곤륜파|청성파|공동파|점창파|개방|당가)/;
const CITY_SECT_NAME = { "소림사": "소림사", "무당파": "무당파", "화산파": "화산파", "아미파": "아미파", "곤륜파": "곤륜파", "청성파": "청성파", "공동파": "공동파", "점창파": "점창파", "개방": "개방", "당가": "당가" };
function citySectOf(title) {
  const m = String(title || "").match(CITY_SECT_RE);
  return m ? CITY_SECT_NAME[m[1]] : null;
}
const CITY_INN_VILLAGE_CAT = { innkeeper: "innkeeper", waiter: "waiter", beggar: "beggar", merchant: "peddler", hero: "martial", bandit: "bandit", brother: "revenge", sapa1: "sapa", sapa2: "gambler" };
function cityCat(hub, def) {
  const t = String(def.name || ""), j = String(def.job || "");
  if (hub === "inn_village" && CITY_INN_VILLAGE_CAT[def.id]) return CITY_INN_VILLAGE_CAT[def.id];
  // 이름만으로 분류가 분명한 직함은 job 표기와 무관하게 먼저 잡는다 (예: job merchant 로 놓인 "여행객"·"주민"·"짐꾼")
  if (/아이$|꼬마/.test(t)) return "kid";
  if (/동네 노인$/.test(t)) return "elder";
  if (/구경꾼|구경 나온|아낙$/.test(t)) return "traveler";
  if (t === "주민") return "resident";
  if (t === "여행객") return "traveler";
  if (t === "짐꾼" || /짐꾼$/.test(t)) return "porter";
  if (t === "행상인") return "peddler";
  if (j === "officer") return "officer";
  if (j === "clerk") return "clerk";
  if (j === "ally_master") return "ally";
  if (j === "bureau_chief") return "escort_chief";
  if (j === "escort") return "escort";
  if (j === "patrol") {
    if (/소림사/.test(t)) return "monk_visit";
    if (CITY_SECT_RE.test(t)) return "sect_visit";
    if (/심판|집전/.test(t)) return "arena_official";
    if (/무림맹/.test(t)) return "ally";
    return "patrol";
  }
  if (j === "guard") return "patrol";
  if (j === "shrine_keeper") return /승려/.test(t) ? "monk_keeper" : "shrine_keeper";
  if (j === "innkeeper") return "innkeeper";
  if (j === "waiter") return "waiter";
  if (j === "restaurant_host") return "restaurant_host";
  if (j === "pharmacist") return "pharmacist";
  if (j === "smith") return "smith";
  if (j === "tea_host") return "tea_host";
  if (j === "merchant") {
    if (/아낙|구경꾼/.test(t)) return "traveler";
    if (/짐꾼/.test(t)) return "porter";
    if (/선생|학동|서생|산장/.test(t)) return "scholar";
    if (/좌판 할머니/.test(t)) return "market_vendor";
    if (/서점|서원|부학/.test(t)) return "bookseller";
    if (/포목|비단|직조|자수/.test(t)) return "clothier";
    if (/전당포/.test(t)) return "pawn";
    if (/미곡/.test(t)) return "rice";
    if (/어항/.test(t)) return "fishmonger";
    if (/마방/.test(t)) return "stable";
    if (/창고/.test(t)) return "warehouse";
    if (/점심포/.test(t)) return "eatery";
    if (/빚쟁이/.test(t)) return "debtor";
    if (/화훼/.test(t)) return "florist";
    if (/차상회/.test(t)) return "tea_merchant";
    if (/약재상/.test(t)) return "herb_merchant";
    if (/서역/.test(t)) return "caravan_merchant";
    if (/행상/.test(t)) return "peddler";
    return "merchant";
  }
  if (j === "gisaeng") return "gisaeng";
  if (j === "gambling_host") return "gambling_host";
  if (j === "informant") return "informant";
  if (j === "station_keeper") return "station_keeper";
  if (j === "porter") return "porter";
  if (j === "boatman") return "boatman";
  if (j === "beggar") return "beggar";
  if (j === "martial") return "martial";
  if (j === "sapa") return "sapa";
  if (j === "wanted") return "wanted";
  if (j === "traveler") {
    if (/서생|선비|학동|산장/.test(t)) return "scholar";
    if (/승려/.test(t)) return "monk_traveler";
    if (/무림인/.test(t)) return "wulin_traveler";
    return "traveler";
  }
  if (j === "resident" || !j) {
    if (/아이|꼬마/.test(t)) return "kid";
    if (/바둑/.test(t)) return "go_master";
    if (/만두 장수|과일 장수|골동품 노인|비단 상인|노점 주인/.test(t)) return "market_vendor";
    if (/노인$|할머니/.test(t)) return "elder";
    if (/궁도 사범/.test(t)) return "archery_master";
    if (/궁도 제자|수련생/.test(t)) return "archery_disciple";
    if (/다관 차장인/.test(t)) return "teahouse_master";
    if (/약재|본초원|약초 좌판|약재원/.test(t)) return "herb_keeper";
    if (/기원사 지기|석비림 지기|참배객/.test(t)) return "pilgrim";
    if (/지기$/.test(t)) return "garden_keeper";
    return "resident";
  }
  return "resident";
}
// 글자 하나하나: 스펙  c(배경가족, 무공, 내공, 경공, 의술, 근기, 나이) — [lo,hi] 정수 범위
const C = (bg, m, qi, li, me, gr, age) => ({ bg, m, qi, li, me, gr, age });
const CITY_SPEC = {
  innkeeper: C("innkeeper", [5, 16], [4, 14], [4, 14], [6, 20], [40, 62], [36, 64]),
  waiter: C("waiter", [4, 14], [3, 12], [6, 18], [4, 14], [30, 52], [15, 26]),
  restaurant_host: C("restaurant_host", [6, 18], [4, 16], [4, 16], [8, 24], [40, 62], [34, 60]),
  tea_host: C("tea_host", [5, 16], [6, 18], [4, 14], [8, 22], [40, 60], [26, 56]),
  pharmacist: C("pharmacist", [6, 16], [8, 20], [4, 12], [58, 84], [46, 64], [38, 66]),
  smith: C("smith", [18, 32], [12, 24], [6, 14], [4, 10], [56, 74], [32, 60]),
  bookseller: C("shopkeeper", [4, 12], [6, 16], [4, 10], [10, 24], [42, 58], [28, 60]),
  clothier: C("shopkeeper", [5, 14], [4, 14], [4, 12], [6, 18], [40, 60], [28, 58]),
  pawn: C("shopkeeper", [6, 16], [4, 14], [4, 12], [6, 16], [44, 60], [30, 58]),
  rice: C("shopkeeper", [10, 22], [6, 14], [6, 14], [4, 10], [48, 66], [28, 56]),
  fishmonger: C("shopkeeper", [8, 20], [6, 14], [8, 18], [6, 14], [42, 60], [26, 56]),
  eatery: C("shopkeeper", [6, 16], [4, 14], [6, 16], [6, 16], [38, 58], [30, 58]),
  florist: C("shopkeeper", [4, 12], [4, 12], [4, 10], [10, 26], [36, 54], [24, 54]),
  tea_merchant: C("shopkeeper", [8, 20], [6, 16], [8, 20], [8, 18], [40, 58], [26, 54]),
  herb_merchant: C("shopkeeper", [6, 16], [6, 14], [8, 20], [36, 58], [38, 56], [28, 56]),
  merchant: C("shopkeeper", [8, 20], [6, 16], [6, 16], [8, 22], [44, 62], [30, 60]),
  stable: C("shopkeeper", [12, 24], [8, 18], [8, 16], [4, 10], [46, 62], [26, 56]),
  warehouse: C("shopkeeper", [12, 24], [8, 16], [6, 14], [4, 10], [46, 62], [26, 56]),
  debtor: C("debtor", [4, 12], [4, 12], [4, 12], [4, 12], [26, 44], [26, 54]),
  peddler: C("peddler", [6, 16], [4, 14], [8, 18], [4, 12], [38, 56], [20, 56]),
  market_vendor: C("market_vendor", [4, 14], [3, 12], [4, 14], [6, 18], [34, 54], [24, 64]),
  caravan_merchant: C("caravan_merchant", [14, 30], [10, 24], [8, 20], [4, 12], [48, 66], [26, 54]),
  porter: C("porter", [10, 22], [6, 14], [6, 16], [2, 8], [42, 62], [18, 46]),
  boatman: C("boatman", [12, 26], [8, 18], [10, 22], [4, 10], [44, 62], [20, 58]),
  officer: C("officer", [30, 50], [26, 44], [20, 36], [4, 12], [55, 72], [26, 54]),
  patrol: C("patrol", [22, 40], [18, 36], [18, 34], [4, 12], [44, 62], [20, 42]),
  arena_official: C("arena_official", [46, 64], [38, 56], [28, 44], [4, 14], [58, 76], [34, 58]),
  sect_visit: C("sect_visit", [30, 58], [28, 56], [26, 50], [6, 20], [45, 65], [18, 40]),
  monk_visit: C("monk", [30, 55], [30, 55], [22, 42], [10, 30], [45, 65], [20, 46]),
  monk_keeper: C("monk", [26, 52], [24, 50], [16, 34], [12, 34], [46, 66], [24, 66]),
  monk_traveler: C("monk", [16, 40], [16, 36], [14, 30], [8, 24], [40, 58], [22, 52]),
  ally: C("ally", [42, 68], [36, 60], [30, 50], [6, 18], [55, 74], [28, 60]),
  clerk: C("clerk", [6, 18], [8, 20], [4, 12], [8, 22], [44, 60], [26, 56]),
  escort_chief: C("escort", [52, 70], [42, 60], [34, 50], [4, 14], [60, 78], [36, 58]),
  escort: C("escort", [36, 54], [28, 44], [24, 40], [4, 12], [50, 66], [22, 48]),
  gisaeng: C("gisaeng", [4, 12], [6, 20], [10, 26], [8, 20], [30, 48], [17, 30]),
  gambling_host: C("gambling_host", [20, 38], [14, 30], [10, 22], [4, 10], [46, 64], [28, 54]),
  informant: C("informant", [16, 34], [12, 28], [14, 30], [6, 14], [44, 64], [22, 52]),
  sapa: C("sapa", [16, 32], [10, 24], [10, 22], [2, 8], [36, 54], [18, 44]),
  gambler: C("gambler", [4, 14], [4, 12], [4, 12], [4, 12], [26, 46], [22, 56]),
  wanted: C("wanted", [44, 62], [34, 50], [34, 50], [4, 10], [48, 66], [24, 48]),
  bandit: C("bandit", [30, 44], [20, 34], [18, 30], [2, 8], [36, 52], [20, 44]),
  revenge: C("revenge", [40, 56], [30, 46], [26, 42], [4, 10], [44, 60], [24, 46]),
  beggar: C("beggar", [10, 24], [8, 20], [20, 36], [6, 16], [40, 60], [22, 66]),
  martial: C("martial", [38, 62], [30, 52], [28, 46], [4, 14], [46, 66], [17, 40]),
  traveler: C("traveler", [6, 24], [4, 18], [6, 22], [4, 14], [34, 54], [18, 58]),
  scholar: C("scholar", [2, 10], [6, 16], [4, 10], [10, 24], [36, 54], [16, 52]),
  wulin_traveler: C("wulin_traveler", [24, 52], [20, 48], [18, 38], [4, 12], [40, 62], [18, 48]),
  shrine_keeper: C("shrine_keeper", [6, 16], [8, 18], [4, 12], [12, 30], [44, 60], [44, 74]),
  station_keeper: C("station_keeper", [12, 24], [8, 18], [8, 18], [4, 12], [44, 62], [34, 62]),
  kid: C("kid", [1, 6], [0, 4], [4, 10], [0, 4], [10, 26], [10, 15]),
  elder: C("elder", [4, 14], [6, 16], [2, 10], [8, 22], [40, 62], [60, 80]),
  resident: C("resident", [3, 14], [2, 12], [4, 14], [4, 16], [30, 56], [18, 64]),
  garden_keeper: C("garden_keeper", [4, 12], [6, 14], [4, 10], [10, 24], [38, 54], [30, 64]),
  pilgrim: C("pilgrim", [4, 14], [6, 16], [4, 12], [6, 16], [36, 54], [20, 68]),
  herb_keeper: C("herb_keeper", [6, 16], [6, 14], [8, 20], [36, 58], [38, 56], [26, 58]),
  teahouse_master: C("teahouse_master", [4, 12], [6, 18], [4, 10], [8, 20], [38, 56], [32, 60]),
  go_master: C("go_master", [4, 12], [8, 18], [2, 8], [6, 16], [44, 60], [58, 80]),
  archery_master: C("archery_master", [40, 60], [30, 48], [30, 46], [4, 12], [52, 70], [36, 60]),
  archery_disciple: C("archery_disciple", [18, 36], [14, 28], [18, 34], [4, 10], [40, 58], [14, 26]),
};
const CITY_FEMALE_CHANCE = {
  waiter: 0.35, innkeeper: 0.5, restaurant_host: 0.5, tea_host: 0.6, pharmacist: 0.4, merchant: 0.3, peddler: 0.25,
  market_vendor: 0.55, herb_keeper: 0.5, herb_merchant: 0.3, traveler: 0.5, scholar: 0.2, wulin_traveler: 0.15,
  resident: 0.5, elder: 0.5, kid: 0.5, pilgrim: 0.5, garden_keeper: 0.35, shrine_keeper: 0.25, teahouse_master: 0.3,
  beggar: 0.3, porter: 0.05, boatman: 0.05, ally: 0.2, clerk: 0.35, archery_disciple: 0.5, debtor: 0.3, informant: 0.25,
  gambling_host: 0.2, florist: 0.6, station_keeper: 0.1,
};
function cityGender(hub, def, cat, rng) {
  const t = String(def.name || "");
  if (/기녀|아낙|할머니/.test(t)) return "f";
  if (/^아미파/.test(t)) return "f";
  if (/노인$/.test(t)) return "m";
  if (cat === "gisaeng") return "f";
  if (["officer", "patrol", "arena_official", "sapa", "bandit", "wanted", "revenge", "martial", "escort_chief", "escort", "smith", "go_master", "archery_master", "clerk", "station_keeper", "monk_visit", "monk_keeper", "monk_traveler"].includes(cat)) return "m";
  const p = CITY_FEMALE_CHANCE[cat];
  const chance = p == null ? 0.4 : p;
  return rng() < chance ? "f" : "m";
}
function cityStats(cat, def, rng) {
  const s = CITY_SPEC[cat] || CITY_SPEC.resident;
  const r = (a) => int(rng, a[0], a[1]);
  let m = r(s.m), qi = r(s.qi), li = r(s.li), me = r(s.me), gr = r(s.gr);
  const t = String(def.name || "");
  if (/두목|장두|포두|총포두|무관$/.test(t)) { m = int(rng, 42, 60); qi = int(rng, 32, 48); gr = Math.max(gr, int(rng, 58, 74)); }
  if (/장로/.test(t)) { m = int(rng, 56, 74); qi = int(rng, 50, 68); gr = Math.max(gr, int(rng, 56, 72)); }
  if (/사범|교관/.test(t)) { m = Math.max(m, int(rng, 44, 62)); qi = Math.max(qi, int(rng, 36, 54)); }
  if (/수련생|학동|꼬마/.test(t)) { m = Math.min(m, int(rng, 18, 36)); }
  if (/검객|비검|권사|사신|도사|도인|호법/.test(t) && cat === "sect_visit") { m = int(rng, 42, 62); qi = int(rng, 38, 58); }
  if (/약방|약재상|약초/.test(t) && !["pharmacist", "herb_keeper", "herb_merchant"].includes(cat)) me = Math.max(me, int(rng, 34, 58));
  if (/대장간|대장장이/.test(t)) gr = Math.max(gr, int(rng, 56, 72));
  return [m, qi, li, me, gr];
}
function cityAge(cat, def, rng) {
  const s = CITY_SPEC[cat] || CITY_SPEC.resident;
  let age = int(rng, s.age[0], s.age[1]);
  const t = String(def.name || "");
  if (/아이|꼬마/.test(t)) age = int(rng, 10, 15);
  if (/노인|할머니/.test(t)) age = int(rng, 60, 80);
  if (/장로/.test(t)) age = int(rng, 52, 70);
  if (/두목|장두|포두|총포두|무관$/.test(t) && cat === "officer") age = int(rng, 34, 55);
  if (/사범|교관|산장/.test(t)) age = int(rng, 36, 58);
  if (/수련생|학동/.test(t)) age = int(rng, 14, 24);
  if (/행수|회주|표국주|상단주|지부장|본부주|교관/.test(t)) age = Math.max(age, int(rng, 36, 58));
  if (/수제자/.test(t)) age = int(rng, 22, 32);
  return age;
}
function cityStoreOf(title) {
  const t = String(title || "").trim();
  if (/창고지기$/.test(t)) return t.replace(/(운하|나루터|변하)창고지기$/, "$1 창고");
  if (/ 주인$/.test(t)) return t.replace(/ 주인$/, "");
  if (/ 행수$/.test(t)) return t.replace(/ 행수$/, "");
  if (/ 장인$/.test(t)) return t.replace(/ 장인$/, " 공방");
  if (/회주$/.test(t)) return t.replace(/회주$/, " 상단");
  return t;
}
const CITY_PERSONALITY = {
  official: ["엄격함", "무뚝뚝함", "신중함", "과묵함", "냉철함", "의협심"],
  martial: ["의협심", "호승심", "쾌활함", "신중함", "겸손함", "청렴함"],
  gisaeng: ["다정함", "수다스러움", "쾌활함", "익살스러움", "신중함", "온화함"],
  sapa: ["익살스러움", "무뚝뚝함", "호승심", "수다스러움", "냉철함"],
  monk: ["자애로움", "과묵함", "온화함", "인내심", "신중함", "엄격함"],
  kid: ["호기심", "쾌활함", "익살스러움", "낙천적", "호기심"],
  scholar: ["신중함", "청렴함", "겸손함", "온화함", "과묵함"],
  elder: ["자애로움", "수다스러움", "온화함", "과묵함", "낙천적"],
  beggar: ["익살스러움", "수다스러움", "낙천적", "무뚝뚝함", "호기심"],
  merchant: ["수다스러움", "익살스러움", "신중함", "쾌활함", "낙천적", "청렴함"],
  smith: ["무뚝뚝함", "과묵함", "묵묵함", "인내심", "엄격함"],
};
function cityPersonality(cat, def, gender, rng) {
  const t = String(def.name || "");
  if (["officer", "patrol", "arena_official", "escort", "escort_chief", "wanted", "bandit", "revenge"].includes(cat)) return pick(rng, CITY_PERSONALITY.official);
  if (["monk_visit", "monk_keeper", "monk_traveler"].includes(cat)) return pick(rng, CITY_PERSONALITY.monk);
  if (["martial", "wulin_traveler", "sect_visit", "ally", "archery_master", "archery_disciple"].includes(cat)) return pick(rng, CITY_PERSONALITY.martial);
  if (cat === "gisaeng") return pick(rng, CITY_PERSONALITY.gisaeng);
  if (["sapa", "gambling_host", "informant", "gambler"].includes(cat)) return pick(rng, CITY_PERSONALITY.sapa);
  if (cat === "kid") return pick(rng, CITY_PERSONALITY.kid);
  if (cat === "scholar" || cat === "bookseller") return pick(rng, CITY_PERSONALITY.scholar);
  if (cat === "elder" || cat === "go_master") return pick(rng, CITY_PERSONALITY.elder);
  if (cat === "beggar") return pick(rng, CITY_PERSONALITY.beggar);
  if (cat === "smith") return pick(rng, CITY_PERSONALITY.smith);
  if (["innkeeper", "restaurant_host", "tea_host", "merchant", "bookseller", "clothier", "pawn", "rice", "fishmonger", "eatery", "florist", "tea_merchant", "herb_merchant", "stable", "warehouse", "peddler", "market_vendor", "caravan_merchant", "debtor", "pharmacist"].includes(cat)) return pick(rng, CITY_PERSONALITY.merchant);
  if (gender === "f") return pick(rng, ["다정함", "온화함", "수다스러움", "신중함", "쾌활함", "인내심"]);
  return pick(rng, PERSONALITY.lay);
}

// ---------- 도시 배경 템플릿 (가족별) ----------
// 슬롯: {city}{region}{lm}{lm2}{dish}{tea}{herb}{cloth}{store}{sect}{num}
const CITY_BG = {
  innkeeper: [
    "{city} {lm} 곁의 {store}을 {num}년째 지키고 있다. {region}에서 오르내리는 강호인 모두가 이 집 문을 한 번은 두드려 본다.",
    "{lm}에서 가장 번화한 길목의 {store} 주인이다. {region} 상인이 실어 온 물건과 지방 술을 나란히 들여 놓았다.",
    "{city} {lm} 쪽에서 손님을 받아 온 {store}의 주인이다. 객방 열쇠와 장부를 허리춤에 차고 다니며 밤이 늦어도 불을 끄지 않는다.",
    "{region} 길목의 {store}을 물려받았다. 어떤 손님이 어떤 방을 좋아하는지 두 번 보면 외운다.",
    "{lm}과 {lm2} 사이를 오가는 이들이 발길을 멈추는 {store}의 주인이다. {dish} 냄새가 골목까지 퍼진다.",
  ],
  waiter: [
    "{city} {lm}의 객잔에서 홀을 맡은 점소이다. 그릇을 나르다 손님들의 입담을 옮겨 듣는다.",
    "{region} 억양이 섞인 말투를 듣고 고향을 맞히는 재주가 있다. {city} {lm2} 쪽에서 {tea}와 {dish}를 양손에 들고 홀을 돈다.",
    "{city} {lm} 곁 객잔의 점소이로 일한 지 얼마 안 됐지만, 단골이 즐겨 앉는 자리는 벌써 다 외웠다.",
    "{lm2} 쪽 장터에서 온 점소이다. {city} {lm}의 객잔에서 발이 빠르고 그릇을 깨뜨린 적이 없다.",
  ],
  restaurant_host: [
    "{city} {lm} 곁 {store}의 주인이다. {dish} 한 상이 하루의 절반은 넘게 나간다.",
    "{city} {lm2} 쪽 {store}을 운영한다. {region} 술과 {dish}로 {lm}을 오르내린 이들의 피로를 풀어 준다.",
    "{city} {lm2} 쪽 주루 {store}의 주인이다. 손님 수를 보지 않고도 그날 쓸 장작과 고기를 정확히 맞춘다.",
    "{region}에서 주방 솜씨를 배워 {city} {lm}에 {store}을 열었다. {dish}의 간을 볼 때 국자를 두 번 돌리는 것이 버릇이다.",
  ],
  tea_host: [
    "{city} {lm}의 {store} 주인이다. {tea} 향만 맡아도 물의 온도를 가늠한다.",
    "{city} {lm2} 쪽에 자리한 {store}을 꾸리는 차 주인이다. {region}에서 차 다루는 법을 배워 왔다.",
    "{city} {lm} 가까이 {store}을 연 지 {num}년이다. 손님이 말을 걸기 전에 찻잔을 먼저 채운다.",
    "{city} {lm}의 물로 {tea}를 우려 손님의 어지러운 마음을 찻잔으로 먼저 달랜다. {store}의 자리는 늘 {lm2}이 보이는 곳이다.",
  ],
  pharmacist: [
    "{city} {lm} 곁 {store}의 주인이다. {herb}를 말려 금창약과 회기단을 직접 빚는다.",
    "{city} {lm2} 쪽 약방 {store}을 연 지 {num}년이다. 손끝으로 약초 뿌리의 좋고 나쁨을 가린다.",
    "{city} {lm}에서 {store}을 지키는 약사다. {region}에서 약재 다루는 법을 이어받았다.",
    "{region} 지방 약재상을 거쳐 {city} {lm2}에 {store}을 열었다. {herb} 냄새만 맡아도 어느 산에서 캤는지 맞힌다.",
  ],
  smith: [
    "{city} {lm} 곁 {store}의 대장장이이다. 강호인들이 찾는 병기의 무게를 눈금 없이 맞힌다.",
    "{city} {lm2} 쪽 {store}에서 풀무를 부친 지 {num}년이다. {region}에서 온 쇠와 산에서 캔 철광을 번갈아 두드린다.",
    "{city} {lm}의 {store} 주인이다. 손아귀 굵기를 살펴 자루 굵기를 정하는 것이 자랑이다.",
    "{region} 대장간에서 수련을 마치고 {city} {lm2}에 {store}을 자리 잡았다. 불꽃 색만 보고 쇠의 온도를 맞힌다.",
  ],
  shopkeeper: [
    "{city} {lm} 곁에서 {store}을 지키고 있다. {region}에서 올라온 물건과 {city} 특산을 나눠 진열해 둔다.",
    "{city} {lm} 저잣거리의 {store}에 오늘도 손님이 끊이지 않는다. 지나가는 이가 필요한 것을 못 본 척하지 않는다.",
    "{city} {lm2} 쪽 {store}을 {num}년째 운영한다. 장부와 동전 꾸러미를 반드시 나눠 묶어 둔다.",
    "{region}에서 장사를 배워 {city} {lm}에 {store}을 열었다. 단골 얼굴은 멀리서도 알아본다.",
    "{store}은 {city} {lm}에서 오래된 가게다. 값을 깎아 달라는 이에게는 넉넉히 웃어 넘긴다.",
  ],
  debtor: [
    "{city} {lm} 곁에서 외상 장사를 하는 상인이다. 빚 갚을 날이 다가올수록 자리를 피해 다닌다.",
    "{city} {lm2} 쪽 잡화 상회에 빚을 진 상인이다. 오늘도 채권자 눈을 피해 골목으로 접어든다.",
    "{city} {lm}의 작은 가게 주인이지만 어음이 손바닥을 덮었다. {region} 상회에서 종일 전표를 넘겨 본다.",
  ],
  peddler: [
    "{city} {lm}과 {lm2} 사이를 오가며 좌판을 펴는 행상인이다. 등에 진 보따리에서 {dish}와 작은 물건이 나온다.",
    "{region} 장터를 돌다 {city} {lm} 쪽에 자리를 잡았다. 오늘은 {cloth} 몇 필을 팔려고 왔다.",
    "{city} 성문을 드나드는 길손을 상대로 장사한다. {lm}에서 받은 물건을 {lm2}에서 바꿔 파는 것이 장기다.",
    "{city} {lm} 곁 좌판을 지키는 행상인이다. 지나가는 아이에게는 한 몫을 쥐여 주곤 한다.",
  ],
  market_vendor: [
    "{city} {lm} 시전에서 좌판을 펴는 장수다. 새벽마다 장을 봐서 해가 기울면 좌판을 접는다.",
    "{city} {lm} 장터 입구의 노점 주인이다. 지나가는 이에게 먼저 한입 권하는 것이 버릇이다.",
    "{city} {lm2} 쪽 시전에서 {num}년째 좌판을 지킨다. 장이 서는 날이면 첫 손님에게 값을 깎아 준다.",
    "{region}에서 올라온 물건을 {city} {lm} 시전에 늘어놓는다. 제철 물건을 골라 두는 눈이 있다.",
  ],
  caravan_merchant: [
    "{city} {lm} 쪽에서 서역 상단의 짐을 풀고 있다. 낙타 고삐와 융단, 서역 보석을 취급한다.",
    "{city} {lm2}의 객점에 묵으며 {lm} 장에 서역 물건을 들인 상인이다. 통역을 끼고 흥정하는 것이 일상이다.",
    "{region} 서쪽 길을 수십 번 오간 대상이다. {city} {lm}에서 짐을 팔고 {cloth}를 사 가지고 돌아간다.",
  ],
  porter: [
    "{city} {lm}에서 짐을 나르는 짐꾼이다. {lm2}와 시전 사이를 오가며 무거운 자루를 척척 메고 나른다.",
    "{city} {lm} 곁 창고에서 자루를 옮기는 일을 한다. 어깨에 지고도 숨이 차지 않는 것이 자랑이다.",
    "{city} 나루와 {lm} 장터를 잇는 짐꾼이다. 한 번 맡은 짐은 반드시 약속한 날에 닿게 한다.",
    "{region}에서 일을 배워 {city}에 자리 잡았다. {lm2} 쪽 길의 돌계단을 어깨로 다 외고 있다.",
  ],
  boatman: [
    "{city} {lm} 나루의 뱃사공이다. {lm2} 쪽 물길을 외우고 있어 안개가 낀 날에도 길을 잃지 않는다.",
    "{city} {lm} 물가에서 배를 묶고 사는 어부다. 새벽 물때를 맞춰 그물을 던진다.",
    "{city} 운하 나루와 {lm2} 사이를 오가는 사공이다. 손님을 태우면 꼭 {city} 이야기를 들려준다.",
    "{region} 물길에서 배를 배운 뱃사공이다. {city} {lm}의 잔교에 배를 대고 가끔 고기잡이도 한다.",
  ],
  officer: [
    "{city} {lm} 곁 관아의 관졸이다. {region} 사방을 돌며 사파의 난동과 밀수를 단속한다.",
    "{city} 관아의 관졸이다. 오늘도 {lm} 일대를 돌며 낯선 행색을 살핀다.",
    "{city} {lm2} 쪽 관청 마당에서 일하는 관군이다. 현상수배범의 초상을 벽에 붙이고 오가는 이를 지켜본다.",
    "{city} {lm}의 치안을 맡은 관졸이다. 장터의 말다툼을 먼저 말로 풀고 손이 오갈 때에야 나선다.",
    "{city} {lm} 성문을 드나드는 이들의 통행증을 확인하는 관군이다. {region} 쪽 관아와 문서를 주고받는다.",
  ],
  patrol: [
    "{city} {lm} 일대를 도는 순찰 관졸이다. 밤마다 장터와 성문 가는 길을 번갈아 돈다.",
    "{city} {lm2} 길목의 순찰을 맡고 있다. 낯선 이가 들어오면 장터 사람들에게 미리 귀띔해 둔다.",
    "{city} 관사에서 파견된 순찰이다. {region} 관아에서 일을 배워 {city}에 왔다.",
    "{city} {lm} 곁 비무장의 경비를 서는 관졸이다. 구경꾼이 몰려도 동요 없이 자리를 지킨다.",
  ],
  arena_official: [
    "{city} {lm} 비무장의 심판이다. 한 판의 승패보다 어느 쪽이 예를 지켰는지를 먼저 본다.",
    "{city} {lm} 곁 비무장에서 집전을 맡는다. 비무가 시작되기 전 출전자의 이름을 또박또박 부른다.",
    "{city} {lm2} 쪽 비무장의 진행을 맡은 사람이다. 승부가 길어지면 냉수 한 그릇을 들여 보낸다.",
  ],
  sect_visit: [
    "{sect}에서 {city}에 내려온 문인이다. {lm} 쪽 연락처에 볼일을 보고 {lm2}의 소문을 수집해 돌아간다.",
    "{sect}의 이름으로 {city} {lm}을 살피러 온 사람이다. 길에서 만난 강호인에게 문파의 예를 갖춰 인사한다.",
    "{city} {lm}에 머무는 {sect}의 외파인이다. 파견된 지 {num}달 만에 이 골목의 사정을 훤히 꿰고 있다.",
    "{region} 쪽에서 내려온 {sect}의 문인이다. {city} {lm2}의 객점에 묵으며 다른 문파의 동향을 적어 둔다.",
  ],
  monk: [
    "{city} {lm}의 사찰에서 수행하는 승려다. 새벽 예불 뒤 {lm2} 쪽 길을 조용히 쓸고 내려온다.",
    "{city}에 머무는 행각승이다. {lm}의 절을 돌며 탁발한 쌀을 {lm2}의 공양간에 절반씩 나눠 둔다.",
    "{city} {lm}의 선객이다. 말을 아끼고 염불 소리만으로 하루의 시각을 가늠한다.",
    "{city} {lm}의 노승을 따라온 승려다. {lm2} 장터에서도 눈을 내리깔고 염주만 돌린다.",
  ],
  ally: [
    "{city} {lm} 곁 정파의 거점에 몸을 두고 {region}의 강호 일을 살핀다. 오늘은 {lm2} 쪽 소식을 기다린다.",
    "{city} {lm2} 쪽에서 정파의 이름으로 젊은 무인들을 이끄는 사람이다. {city} 강호가 그를 자주 입에 올린다.",
    "{city}와 {lm} 사이에서 문파의 연락을 잇는 사람이다. 밀서를 품에 넣고 {lm2} 쪽 객잔을 오간다.",
    "{city} {lm}의 정파 세력이 보낸 사람이다. 큰 사안은 그가 손에 쥔 패로 결정되는 경우가 많다.",
  ],
  clerk: [
    "{city} {lm} 곁 관아의 서리다. 호적과 세금 장부가 산더미처럼 쌓여 있다.",
    "{city} {lm2} 쪽 관청에서 서류를 정리하는 서리다. 붓끝이 곧고 숫자에 틀리는 법이 없다.",
    "{city} {lm}의 무관 서리다. 각 성문에서 올라온 보고를 요약해 상관에게 올린다.",
  ],
  escort: [
    "{city} {lm} 곁 표국의 표사다. {region} 길목 표행을 따라 {lm2}까지 짐을 지킨다.",
    "{city} 표국의 표사다. 산적과 사파의 그림자를 멀리서 알아보는 눈이 있다. {lm} 곁에서 표행을 꾸린다.",
    "{city} {lm} 곁에서 표행을 이끄는 표국주다. 짐의 무게를 어깨로 가늠하는 노련한 표사다.",
    "{city} {lm2} 쪽 상단을 이끌고 서역 길을 오가는 상단주다. {lm} 곁 객잔에서 낯선 행색을 먼저 살핀다.",
  ],
  gisaeng: [
    "{city} {lm} 곁 기루의 기녀다. 거문고 몇 곡과 시조로 손님의 마음을 달랜다.",
    "{city} {lm2} 쪽 객당의 기녀로 {region}에서 이름이 났다. 오늘은 {city} 상인들이 그녀의 노래를 들으려 {lm}까지 찾아온다.",
    "{city} {lm}의 기루에서 자란 기녀다. 부채 끝으로 손님의 속내를 꿰뚫어 본다는 소문이 있다.",
    "{city} {lm2} 곁 기루의 안주인이다. 기루의 장부와 어린 기녀들의 가무를 함께 살핀다.",
  ],
  gambling_host: [
    "{city} {lm} 뒤편에 자리한 도박장의 주인이다. 주사위 소리와 웃음소리가 밤새 끊이지 않는다.",
    "{city} {lm2} 골목의 도박장을 운영한다. 판돈이 커지면 문을 걸고 조용히 손님을 골라 들인다.",
    "{city} {lm}의 도박장 주인이다. 장부를 셈하는 손이 빠르고 사파의 손님이 와도 눈 하나 깜짝 않는다.",
  ],
  gambler: [
    "{city} {lm}의 도박장에 매일 얼굴을 비추는 도박꾼이다. 한 판만 더를 입에 달고 살아 손에 쥔 동전이 늘 모자란다.",
    "{city} {lm2} 쪽 도박장 구석 자리가 그의 자리다. 이번엔 딸 것 같다며 오늘도 {lm}까지 발걸음을 옮겼다.",
    "{city} {lm}의 도박장에서 붉은 눈으로 주사위를 노려보는 사내다. 판돈을 잃어도 자리를 뜨지 못한다.",
  ],
  informant: [
    "{city} {lm} 곁 암시장에서 소식을 사고파는 정보상이다. {region} 강호의 인명은 대개 그의 귓전을 거친다.",
    "{city} {lm2} 객당에 앉아 {city}로 오가는 소문을 모은다. 값이 맞으면 어떤 이야기든 내놓는다.",
    "{city} {lm}의 정보상이다. 오늘은 {region}에서 올라온 낯선 표행의 동선을 적어 두었다.",
    "{city} {lm2} 쪽 하오문의 얼굴이다. 한 번 들은 이름은 잊지 않는 것이 자랑이다.",
  ],
  sapa: [
    "{city} {lm} 뒤길을 근거지로 삼은 사파 왈패다. 지나가는 사람에게 자릿세를 걷는 것이 일과다.",
    "{city} {lm2} 골목에서 패거리를 이루고 노는 왈패다. 도박장과 기루 쪽에 얼굴이 훤하다.",
    "{city} {lm} 쪽 부두와 시전을 오가며 소란을 피우는 왈패다. 관졸이 다가오면 먼저 웃으며 자리를 뜬다.",
    "{region}에서 흘러들어온 사파다. {city} {lm}의 장터에서 패거리를 내려다 번번이 실패한다.",
  ],
  wanted: [
    "{city} 관아가 초상을 붙인 현상수배범이다. {lm} 일대에서 사라졌다가 {lm2} 쪽에서 목격되었다는 소문이 돈다.",
    "{city} {lm2} 쪽을 떠돌며 도적질을 일삼는 수배범이다. 검은 옷섶과 단도가 표적이다.",
    "{city}의 현상금이 걸린 수배범이다. 밤마다 {lm} 골목의 그림자를 피해 다닌다.",
  ],
  bandit: [
    "{city} 밖 큰길을 지키는 도적이다. 지나가는 행상의 짐을 빼앗고 {lm} 쪽으로 달아나는 것이 빠르다.",
    "{city} {lm} 뒤편 산길에 숨어 있다가 홀로 가는 길손을 노린다. 돈 내놓으라는 말이 먼저 나온다.",
  ],
  revenge: [
    "{city}에서 형제의 원한을 갚겠다고 벼르는 복수자다. {lm} 쪽 같은 자리에서 상대가 지나가기를 기다린다.",
    "{region}을 떠돌다 {city} {lm2}에 발을 붙인 복수자다. 원수의 이름을 입에 달고 살아 그 눈빛이 매섭다.",
  ],
  beggar: [
    "{city} {lm} 입구에 자리를 잡은 개방 거지다. 오가는 이야기를 푼돈에 넘기고 큰 소식은 술로 받는다.",
    "{city} {lm2} 장터를 근거지로 삼은 거지다. 너덜너덜한 옷 속에 {region} 강호 인명록을 통째로 외워 둔 머리가 있다.",
    "{city} {lm} 곁 객잔 앞에 앉은 개방의 소문꾼이다. 강호 소식은 값이 있고 싼 소식은 값이 싸다는 것이 나름의 철학이다.",
  ],
  martial: [
    "{city} {lm}의 비무장에 얼굴을 비추는 유랑 검객이다. 이름 없는 검 한 자루로 강호의 이름을 얻으려 한다.",
    "{city} {lm2} 곁에서 수련하는 젊은 무인이다. 오늘의 초식을 되짚으며 어깨를 풀어 본다.",
    "{city} {lm}에 머무는 정파 협객이다. 강호의 평온은 협으로 지킨다는 말을 입에 달고 산다.",
    "{region}에서 검을 익혀 {city}에 발을 들인 무인이다. 비무가 서는 날이면 {lm}에 먼저 도착한다.",
  ],
  traveler: [
    "{region}에서 {city}에 들른 길손이다. {lm}을 구경하러 왔다가 {lm2}의 풍정에 발길이 길어졌다.",
    "{city} {lm}의 객잔에 묵는 나그네다. {region} 쪽 장사를 다니다 {city} 소문을 듣고 들렀다.",
    "먼 길을 오다 {city} {lm}에서 쉬어 가는 여행객이다. {tea} 한 잔 앞에 앉아 지나온 길 이야기를 풀어 놓는다.",
    "{city}에 며칠 머무는 행인이다. {lm}의 비무나 {lm2} 장터 구경을 하루 일과로 삼았다.",
  ],
  scholar: [
    "{city} {lm} 곁 서원의 서생이다. 낡은 책을 베껴 적으며 {region}의 학문을 닦는다.",
    "{city} {lm2} 쪽 학당에서 글을 읽는 선비다. 종이 냄새를 좋아하고 붓글씨가 반듯하다.",
    "{city} {lm}의 다관에서 차를 마시며 경전을 읽는 선비다. 이야기가 길어지면 하루를 다 보낸다.",
  ],
  wulin_traveler: [
    "{city}에 머무는 강호인이다. {lm} 곁 객잔에서 다른 무인들과 소식을 바꾼다.",
    "{region}에서 {city}로 온 무인이다. {lm2} 쪽 비무장을 구경하고 자기 길을 재어 본다.",
    "{city} {lm}의 길목을 지나던 무인이다. 허리춤의 검이 장식이 아니라는 것을 눈빛으로 먼저 보인다.",
  ],
  shrine_keeper: [
    "{city} {lm}의 사당을 쓸고 향을 받드는 지기다. 마을 사람들이 소원을 빌고 가면 이름을 조용히 적어 둔다.",
    "{city} {lm2} 쪽 사당의 지기로 {num}년째 같은 자리를 지킨다. 오늘 누가 찾았는지 손수 적는 장부가 벽에 걸려 있다.",
    "{city} {lm}의 누각을 돌보는 지기다. 바람이 센 날이면 처마의 풍경을 고치며 {city}의 안녕을 빈다.",
  ],
  station_keeper: [
    "{city} {lm} 곁 역참의 지기다. 말과 마차를 맡아 {region}으로 가는 표행의 출발 시각을 꿰고 있다.",
    "{city} {lm2} 쪽 역참지기로, {city}에 드는 말과 짐을 나누어 보낸다. 말발굽 소리만 들어도 짐의 무게를 안다.",
    "{city} {lm}의 마방과 역참을 함께 돌본다. 하루에 오가는 마차의 수를 정확히 세어 장부에 적는다.",
  ],
  kid: [
    "{city} {lm}에서 뛰어노는 아이이다. 어른들의 이야기를 옮겨 듣고 또래에게 자랑하러 간다.",
    "{city} {lm2} 장터를 제 놀이터로 삼은 꼬마이다. 구경꾼들 사이를 비집고 들어가 구경하는 것이 재미다.",
    "{city} {lm} 곁에 사는 아이이다. 강호인을 보면 폼을 내 보이곤 한다.",
  ],
  elder: [
    "{city} {lm} 곁에서 오래 살아온 노인이다. {num}년 전의 {city} 장터를 얘기하기 좋아한다.",
    "{city} {lm2} 쪽 우물가에 앉아 오가는 이를 구경하는 노인이다. 옛날 {region} 강호의 이야기를 줄줄이 꺼낸다.",
    "{city} {lm}의 노인이다. 바둑판 한 장을 곁에 두고 하루 종일 손님을 기다린다.",
  ],
  resident: [
    "{city} {lm} 곁에서 대대로 살아온 주민이다. 장이 서는 날이면 좌판을 챙기고 장이 아닌 날엔 우물가에서 소식을 나눈다.",
    "{city} {lm2} 쪽 초가에 사는 사람이다. {lm} 언저리를 오가며 작은 장사와 살림을 함께 꾸린다.",
    "{region}에서 {city}에 터를 잡은 주민이다. {lm} 아래 날씨를 보며 오늘 장을 볼지 집에 있을지 정한다.",
    "{city} {lm}의 오래된 집에 산다. 강호인들이 오가도 눈 하나 깜짝 않는 것이 오랜 세월의 힘이다.",
    "{city} {lm2}에서 나고 자란 사람이다. 객잔 사람들의 일과를 남의 집 일처럼 들어 두는 것이 재미다.",
  ],
  garden_keeper: [
    "{city} {lm}의 정원을 돌보는 지기다. 새벽마다 풀을 뽑고 마른 가지를 다듬는다.",
    "{city} {lm2} 쪽 정자의 지기다. 오래된 소나무와 연못의 물길을 손수 살핀다.",
    "{city} {lm}의 초당을 돌보는 사람이다. 찾아오는 선비에게 차 한 잔을 권하는 것이 낙이다.",
  ],
  pilgrim: [
    "{city} {lm}의 기원사 지기다. 찾아오는 사람에게 향을 나눠 주고 발원문을 적어 준다.",
    "{city} {lm2} 쪽 기원사에 참배하러 온 사람이다. 소원을 적은 종이를 걸어 두고 조용히 절을 올린다.",
    "{city} {lm}의 기원사를 찾은 참배객이다. {region}에서 올라와 가족의 안녕을 빈다.",
    "{city} {lm}의 향을 사르는 지기다. 비석과 사당을 손수 닦고 찾아온 참배객을 안내한다.",
  ],
  herb_keeper: [
    "{city} {lm} 곁 약재원의 지기다. {herb}를 밭에서 기르고 말려 약방에 댄다.",
    "{city} {lm2} 쪽 본초원을 돌보는 사람이다. 뿌리를 캘 때 절반을 남겨 두는 습관이 있다.",
    "{city} {lm}의 약초 좌판을 지키는 사람이다. {herb} 한 포기로 약방의 좋고 나쁨을 가른다.",
    "{region} 산지에서 약초 다루는 법을 배워 {city} {lm}에 자리했다. 이끼 낀 바위 뒤에 숨은 약초를 잘 찾는다.",
  ],
  teahouse_master: [
    "{city} {lm} 곁 다관의 차장인이다. {tea}를 우리는 손길이 정갈하다는 소문이 났다.",
    "{city} {lm2} 쪽 다관에서 차를 올리며 손님의 이야기를 조용히 듣는 차장인이다.",
    "{city} {lm}의 다관을 돌보는 차장인이다. 물이 끓는 소리만으로 불의 세기를 맞춘다.",
  ],
  go_master: [
    "{city} {lm} 곁 다관에 매일 나오는 바둑 노인이다. 한 판에 꼬박 반나절이 걸려도 기세가 등등하다.",
    "{city} {lm2} 쪽 다관의 바둑판 앞에 앉은 노인이다. {region}에서 바둑으로 이름을 날렸다는 소문이 있다.",
    "{city} {lm}의 다관 단골이다. 바둑을 두지 않는 날에는 아이들에게 옛 이야기를 들려준다.",
  ],
  archery_master: [
    "{city} {lm} 곁 궁도장을 맡은 사범이다. {region} 활 솜씨로 이름이 나 오늘도 활시위를 튕겨 제자에게 본보인다.",
    "{city} {lm2} 쪽 궁도장의 사범이다. 활을 쏘기 전 호흡을 세는 법부터 가르친다.",
    "{city} {lm} 궁도장에서 제자들의 자세를 잡아 주는 사범이다. 바람이 부는 날에는 더 먼 과녁을 세운다.",
  ],
  archery_disciple: [
    "{city} {lm} 궁도장의 수련생이다. 매화장에서 활을 쏘기 전 호흡을 세는 법부터 배운다.",
    "{city} {lm2} 쪽 궁도장에서 활시위를 당기며 사범의 눈을 살핀다.",
    "{city} {lm} 궁도장의 어린 궁수다. 과녁에 맞힌 화살 수를 종이에 적어 둔다.",
  ],
};
const CITY_BG_DETAIL = {
  innkeeper: ["장부를 적는 손이 빠르다.", "손님의 흉을 보지 않는 것이 철칙이다.", "마른 양식을 늘 넉넉히 쟁여 둔다.", "{city} 소문은 대개 이 집 아랫목에서 먼저 돈다."],
  waiter: ["손님의 말투를 흉내 내는 재주가 있다.", "아침마다 문 걸이를 닦아 끼운다.", "팁 대신 듣는 이야기를 더 좋아한다.", "주방에 들어갈 때마다 오늘의 {dish} 냄새를 맡아 본다."],
  restaurant_host: ["단골의 입맛을 정확히 기억한다.", "손님이 남긴 밥그릇을 보고 만족을 느낀다.", "장작을 쌓아 두는 모양이 반듯하다.", "메뉴를 정할 때면 {city}의 제철 나물부터 살핀다."],
  tea_host: ["찻잎을 올리는 손길이 조용하다.", "물이 끓는 소리만 들어도 불을 줄인다.", "찻잔을 놓을 때 소리가 나지 않는다.", "손님의 표정을 보고 차의 진하기를 바꾼다."],
  pharmacist: ["약저울 다루는 손이 정확하다.", "냄비에 약재를 넣는 순서를 절대 바꾸지 않는다.", "환자를 볼 때는 목소리를 한 톤 낮춘다.", "약재 창고 정리가 취미다."],
  smith: ["쇠가 식기 전에 말을 끝내는 편이다.", "품삯보다 망치질 자국 몇 번을 더 본다.", "앞치마 주머니에 못과 숫돌이 함께 들어 있다.", "불을 지필 때는 잡담을 하지 않는다."],
  shopkeeper: ["값을 부를 때 앞머리를 한 번 셈한다.", "손님이 물건을 만지게 두고 재촉하지 않는다.", "장부의 숫자를 두 번 확인한다.", "단골이 오면 그가 늘 찾던 물건을 먼저 내민다."],
  debtor: ["장부를 뒤적이며 한숨을 쉰다.", "사람을 보면 빚 얘기가 나올까 먼저 화제를 돌린다.", "소매 안쪽에 어음 몇 장을 접어 두었다.", "가게 문을 절반만 열어 둔다."],
  peddler: ["값을 부를 때 손가락으로 좌판을 톡톡 친다.", "보따리 끈을 세 번 감아 묶는 버릇이 있다.", "발길이 빠르고 어깨가 넓다.", "오늘 판 물건의 값을 손바닥에 적어 둔다."],
  market_vendor: ["좌판의 물건을 크기순으로 정리한다.", "지나가는 아이에게 한 몫을 쥐여 준다.", "값을 부를 때 손가락으로 좌판을 톡톡 친다.", "아침에 들인 물건의 값을 줄줄이 외운다."],
  caravan_merchant: ["낙타 울음소리만 들어도 짐의 무게를 가늠한다.", "흥정할 때 손가락으로 바닥에 값을 적는다.", "서역 말을 몇 마디 섞어 쓴다.", "보석은 초록 수건 위에 올려놓고 본다."],
  porter: ["어깨에 멘 자루가 넘어져도 등이 굽지 않는다.", "땀을 닦을 때도 보따리를 놓지 않는다.", "짐의 무게를 어깨로 가늠한다.", "기둥에 기대어 서서 물을 한 사발 들이킨다."],
  boatman: ["노를 저을 때 허리를 곧게 세운다.", "물빛을 보고 그날의 바람을 읽는다.", "배 밧줄을 세 번 감아 묶는다.", "새벽 운하에서 잡은 고기를 좌판에 내다 판다."],
  officer: ["허리에 찬 허리띠를 바로잡는 버릇이 있다.", "낯선 이의 신발 먼지부터 살핀다.", "관아 장부의 이름을 두 번 확인한다.", "교대가 늦어도 불평 한마디 없다."],
  patrol: ["밤마다 등불을 들고 장터를 돈다.", "말다툼을 먼저 말로 풀어 본다.", "순찰길의 개 짖는 소리를 다 기억한다.", "낯선 이의 행색을 은근히 살핀다."],
  arena_official: ["호각을 소매 속에 늘 넣고 다닌다.", "출전자의 무기를 먼저 살핀다.", "판정을 기록한 종이를 품에 지닌 채 다닌다.", "비무가 끝나면 마루의 자국을 손수 살핀다."],
  sect_visit: ["문파의 휘를 새긴 패를 품에 지녔다.", "길을 물을 때도 문파 예법대로 합장한다.", "다른 문파 사람과 마주치면 먼저 눈인사를 건넨다.", "하루의 견문을 종이에 날짜와 함께 적는다."],
  monk: ["장삼의 소매를 정갈하게 접는다.", "탁발할 때는 고개를 숙이고 두 손으로 발우를 받는다.", "염주를 돌리는 것이 그치지 않는다.", "새벽 예불 뒤 마당을 손수 쓴다."],
  ally: ["말을 고르며 상대의 눈을 먼저 본다.", "패를 소매 속에 넣어 두고 다닌다.", "약속한 시각보다 늘 반 시진 먼저 도착한다.", "강호의 인명을 손금처럼 외고 있다."],
  clerk: ["붓을 쥐기 전에 벼루를 한 번 씻는다.", "장부의 행간을 손가락으로 짚어 내려간다.", "점심 메뉴는 늘 {dish} 하나로 정해져 있다.", "서류 뭉치를 주제별로 묶어 둔다."],
  escort: ["표물 자루를 한 번 만져 보고 출발한다.", "표국 깃발을 직접 챙겨 꽂는다.", "길에서 만난 낯선 무인에게 먼저 인사를 한다.", "검 대신 눈으로 길을 먼저 읽는다."],
  gisaeng: ["부채를 반만 펴서 입가를 가린다.", "잔을 올릴 때 손끝이 소매 밖으로 보이지 않는다.", "손님의 말보다 눈빛을 먼저 읽는다.", "거문고 줄을 고를 때는 숨을 멈춘다."],
  gambling_host: ["주사위를 굴리기 전에 한 번 불어 준다.", "판돈을 세는 손가락에 반지가 없어야 한다는 철칙이 있다.", "문 앞의 발자국 소리를 듣고 손님을 가린다.", "장부의 숫자를 뒤에서 두 번 확인한다."],
  gambler: ["동전을 손가락 사이로 굴리는 버릇이 있다.", "한 판만 더를 입에 달고 산다.", "이긴 날에는 국수 한 그릇을 사 먹곤 한다.", "잃은 날에는 골목 벽에 기대어 하루를 보낸다."],
  informant: ["대화는 늘 낮은 목소리로 시작한다.", "소식의 값을 손가락으로 적어 보인다.", "주변의 눈치를 보며 말을 고른다.", "품 안의 작은 수첩을 손끝으로 만진다."],
  sapa: ["칼자루 대신 손에 단도를 숨기고 다닌다.", "길가에 쪼그려 앉아 오가는 이를 살핀다.", "웃을 때 앞니가 드러나게 웃는다.", "패거리와는 눈짓만으로 말을 통한다."],
  wanted: ["사람을 마주치면 고개를 숙이고 발걸음을 서둘러 옮긴다.", "손에 굳은살이 박인 단도를 감추고 있다.", "늘 골목의 그림자 쪽을 등지고 걷는다.", "소문에는 그의 목에 상처가 있다고 한다."],
  bandit: ["얼굴을 헝겊으로 가리고 다닌다.", "칼 대신 몽둥이를 즐겨 쓴다.", "도망칠 길을 늘 먼저 본다.", "짐의 무게를 보고 얼른 판단한다."],
  revenge: ["손가락 마디가 하얗게 굳어 있다.", "잠을 잘 이루지 못하고 밤마다 같은 자리를 오간다.", "칼자루에 새긴 글씨를 자주 쓰다듬는다.", "누가 말을 걸면 눈을 가늘게 뜨고 본다."],
  beggar: ["웃을 때 앞니가 하나 빠져 있다.", "소식값을 받을 때도 너스레를 떤다.", "너덜너덜한 소매 안쪽이 의외로 깨끗하다.", "강호 인명을 줄줄이 외운다."],
  martial: ["검집의 끈을 세 번 감아 맨다.", "틈이 나면 선배들의 초식을 몰래 따라 한다.", "손바닥 굳은살을 보며 스스로를 다잡는다.", "비무가 끝나면 반드시 상대에게 예를 표한다."],
  traveler: ["남의 이야기를 듣는 것을 좋아한다.", "여행 보따리를 베고 잔다.", "어느 고을 소식이든 하나쯤은 꺼내 놓는다.", "길에서 만난 사람의 이삿짐을 들어 준다."],
  scholar: ["붓을 씻는 물을 아끼지 않는다.", "책장을 넘길 때 손끝을 살짝 적신다.", "지나가는 이야기를 종이에 적어 둔다.", "다관에서 차가 식은 줄도 모르고 책을 읽는다."],
  wulin_traveler: ["앉을 때도 상대의 손 위치를 먼저 본다.", "검집을 풀지 않고 잔을 든다.", "다른 무인과 눈이 마주치면 짧게 고개를 끄덕인다.", "강호의 소문을 하나씩 모아 장부처럼 외운다."],
  shrine_keeper: ["향로의 재를 매일 고르게 편다.", "찾아온 이의 이름을 장부에 적어 둔다.", "처마 풍경 소리를 듣고 날씨를 가늠한다.", "청소는 늘 서쪽부터 시작한다."],
  station_keeper: ["마구간 냄새에도 눈 하나 깜짝 안 한다.", "역참 표지를 매일 닦는다.", "말발굽을 들어 보는 버릇이 있다.", "장부의 숫자를 두 번 확인한다."],
  kid: ["손에 작은 나무검을 들고 다닌다.", "어른을 따라다니며 말투를 흉내 낸다.", "주머니에 엿을 숨겨 두었다.", "겁이 없어 낯선 이에게도 먼저 말을 건다."],
  elder: ["지팡이 끝으로 땅을 세 번 두드린다.", "기침을 두 번 하고 나서 말을 잇는다.", "아이들의 이름을 다 부를 수 있다.", "해 질 무렵이면 처마에 등불을 밝힌다."],
  resident: ["집 앞 우물가의 소식을 제일 먼저 안다.", "길손에게 찻물을 내주기를 좋아한다.", "장날이면 좌판을 챙겨 나간다.", "아이들의 이름을 다 부를 수 있다.", "해 지면 처마에 등불을 밝힌다."],
  garden_keeper: ["가위를 허리춤에 늘 차고 다닌다.", "풍경 소리가 이상하면 처마 밑을 올려다본다.", "물을 뿌린 뒤 흙이 마를 때까지 곁에 서 있다.", "정원의 나무 이름을 모두 외고 있다."],
  pilgrim: ["향을 올리기 전에 손을 씻는 것이 버릇이다.", "발원문을 두 번 읽고 접는다.", "비석의 글씨를 손끝으로 짚어 내려간다.", "참배가 끝나면 뒤걸음으로 물러난다."],
  herb_keeper: ["뿌리를 캘 때 흙을 조심히 털어 낸다.", "약초 이름을 부르는 소리가 작다.", "말린 약초를 바람이 드는 곳에 널어 둔다.", "두 손이 풀 냄새로 가득하다."],
  teahouse_master: ["찻잔을 놓을 때 소리가 나지 않는다.", "물이 끓기 전에는 손님에게 말을 걸지 않는다.", "찻잎을 고를 때는 향을 한 번 맡아 본다.", "손님의 표정을 보고 차의 진하기를 바꾼다."],
  go_master: ["바둑돌을 손가락으로 살살 굴린다.", "한 수를 두기 전에 오래 바둑판을 두드린다.", "이긴 날에도 진 날에도 웃는다.", "차가 식으면 냉수를 조금 부어 마신다."],
  archery_master: ["활줄을 손가락으로 튕겨 소리를 들어 본다.", "바람이 부는 날에는 과녁을 더 멀리 세운다.", "제자의 팔꿈치 각도가 틀리면 말보다 손이 먼저 나간다.", "화살 깃을 스스로 손질한다."],
  archery_disciple: ["활줄이 손가락을 파고들어도 놓지 않는다.", "과녁에 맞힌 화살 수를 종이에 적어 둔다.", "숨을 내쉬며 시위를 놓는 것을 오늘도 연습한다.", "사범의 눈치를 보며 자세를 고친다."],
};

function cityEpithetFor(cat, def) {
  const t = String(def.name || "");
  if (cat === "escort_chief") return true;
  if (cat === "ally" && /지부장|본부주|교관|장로/.test(t)) return true;
  if (cat === "martial" && /검객|비검|협객/.test(t)) return true;
  if (cat === "officer" && /두목|장두|포두|총포두/.test(t)) return true;
  if (cat === "informant" && /하오문|두목/.test(t)) return true;
  return false;
}
function fillCityCtx(hub, rng, title, age = 36) {
  const h = CITIES[hub];
  const lms = h.lands.slice();
  const take = () => { const i = Math.floor(rng() * lms.length) % lms.length; return lms.splice(i, 1)[0]; };
  const lm = take();
  const lm2 = lms.length ? take() : lm;
  return {
    city: h.city, region: h.region, lm, lm2,
    dish: pick(rng, h.dishes), tea: pick(rng, h.teas), herb: pick(rng, h.herbs), cloth: pick(rng, h.cloths),
    origin: pick(rng, h.origins), store: cityStoreOf(title), sect: citySectOf(title) || "문파",
    num: int(rng, 2, Math.max(3, Math.min(38, age - 14))),
  };
}

// ---------- 도시 인연 규칙 (직업/분류 쌍) ----------
// [A키, B키, A유형, B유형, 설명, 최대쌍] — 키는 cityCat 분류명 또는 "shop"(상점 가족)·"any"(아무나)
const CITY_REL_RULES = [
  ["innkeeper", "waiter", "주인", "점소이", "객잔 홀과 주방을 나눠 맡는다", 1],
  ["innkeeper", "traveler", "주인", "손님", "며칠째 객잔에 묵는 나그네를 챙긴다", 1],
  ["innkeeper", "porter", "단골", "짐꾼", "짐을 맡기러 드는 단골", 1],
  ["restaurant_host", "market_vendor", "주루 주인", "단골", "{dish}를 사 가는 단골", 1],
  ["restaurant_host", "traveler", "주루 주인", "손님", "먼 길 온 여행객에게 따뜻한 한 상을 낸다", 1],
  ["tea_host", "scholar", "다루 주인", "차객", "매일 같은 자리에 앉는 차객에게 차를 올린다", 1],
  ["tea_host", "traveler", "다루 주인", "나그네", "{tea} 한 잔을 권한다", 1],
  ["pharmacist", "herb_keeper", "약방 주인", "약초 공급", "산에서 캔 약초를 약방에 댄다", 1],
  ["pharmacist", "herb_merchant", "약방 주인", "약재상", "약재를 사서 약방에 들인다", 1],
  ["smith", "porter", "대장장이", "짐꾼", "쇠와 숯을 날라 주는 짐꾼", 1],
  ["smith", "shop", "대장장이", "거래처", "낫과 칼을 납품하는 거래처", 1],
  ["gisaeng", "gambling_host", "기녀", "도박장 주인", "도박장 손님들의 이야기를 귀띔해 준다", 1],
  ["gisaeng", "clothier", "기녀", "비단상", "비단과 옷감을 맞춘다", 1],
  ["gambling_host", "sapa", "도박장 주인", "단골", "판돈을 벌러 오는 왈패", 2],
  ["gambling_host", "gambler", "도박장 주인", "도박꾼", "한 판만 더를 외치는 도박꾼", 1],
  ["informant", "beggar", "정보상", "소식꾼", "거리의 소식을 사고판다", 1],
  ["informant", "gambling_host", "정보상", "도박장 주인", "도박장에 드는 소식을 나눈다", 1],
  ["informant", "sapa", "정보상", "왈패", "어둠의 거래를 함께 꾸린다", 1],
  ["beggar", "waiter", "소식꾼", "점소이", "객잔 소식을 푼돈에 사고판다", 1],
  ["beggar", "innkeeper", "소식꾼", "객잔 주인", "객잔에 든 강호 소식을 나눈다", 1],
  ["officer", "clerk", "포쾌", "관아 서리", "관아 장부와 수배 문서를 함께 본다", 1],
  ["officer", "patrol", "포두", "순찰 관졸", "순찰 일과를 나눠 맡는다", 2],
  ["patrol", "resident", "순찰", "동네 사람", "마을 어귀의 일을 함께 살핀다", 2],
  ["escort_chief", "escort", "표국주", "표사", "표행 깃발을 함께 챙긴다", 2],
  ["escort_chief", "station_keeper", "표국주", "역참지기", "표행 마차와 말을 함께 챙긴다", 1],
  ["escort", "station_keeper", "표사", "역참지기", "표행 출발 시각을 맞춘다", 1],
  ["escort", "innkeeper", "표사", "객잔 주인", "표행길에 나서기 전 들러 길을 묻는다", 1],
  ["station_keeper", "porter", "역참지기", "짐꾼", "역참 말과 짐을 함께 챙긴다", 1],
  ["boatman", "fishmonger", "뱃사공", "어항 주인", "새벽에 잡은 고기를 어항에 내다 판다", 1],
  ["boatman", "warehouse", "뱃사공", "창고지기", "나루에 대어 온 짐을 창고로 옮긴다", 1],
  ["boatman", "porter", "뱃사공", "짐꾼", "배에서 내린 짐을 짐꾼에게 넘긴다", 1],
  ["bookseller", "scholar", "서점 주인", "단골", "서책을 사러 오는 단골", 1],
  ["clothier", "resident", "포목 주인", "단골", "계절 옷감을 맞추러 오는 단골", 1],
  ["shop", "peddler", "상인", "행상", "물건을 떼어 가는 행상", 2],
  ["peddler", "resident", "행상", "단골", "장날이면 먼저 들르는 단골", 1],
  ["market_vendor", "kid", "장수", "꼬마 단골", "한 몫 쥐여 주는 아이", 1],
  ["market_vendor", "resident", "장수", "단골", "제철 물건을 늘 사 가는 단골", 1],
  ["kid", "elder", "손자뻘", "동네 노인", "말동무를 해 드린다", 1],
  ["shrine_keeper", "pilgrim", "사당 지기", "참배객", "향을 올리는 참배객을 안내한다", 1],
  ["teahouse_master", "go_master", "다관 차장인", "바둑 노인", "다관 구석 자리를 늘 내어 준다", 1],
  ["archery_master", "archery_disciple", "궁도 사범", "수련생", "활시위 당기는 자세를 잡아 준다", 2],
  ["sect_visit", "ally", "문파 방문객", "무림맹", "문파의 볼일을 함께 처리한다", 1],
  ["sect_visit", "innkeeper", "문파 방문객", "객잔 주인", "객방을 잡아 주는 사이", 1],
  ["monk_keeper", "pilgrim", "사찰 승려", "참배객", "향 한 줄을 권한다", 1],
  ["monk_traveler", "monk_keeper", "행각승", "사찰 승려", "탁발한 쌀을 나눈다", 1],
  ["monk_visit", "arena_official", "소림 무승", "비무 심판", "비무장의 호흡을 함께 본다", 1],
  ["martial", "arena_official", "무인", "비무 심판", "비무장에서 이름을 알린다", 1],
  ["wulin_traveler", "traveler", "무인", "나그네", "같은 객잔에서 하룻밤을 나눈 동행", 1],
  ["ally", "martial", "무림맹", "무인", "비무장에서 견본을 보여 준다", 1],
  ["garden_keeper", "scholar", "정원지기", "선비", "정자에서 차 한 잔을 나눈다", 1],
  ["debtor", "shop", "빚쟁이 상인", "채권자", "외상값을 받으러 쫓아다닌다", 1],
  ["wanted", "officer", "수배범", "포쾌", "현상금이 걸린 사이", 1],
  ["ally", "patrol", "무림맹", "순찰", "거리의 일과를 나눠 맡는다", 1],
  ["beggar", "sapa", "소식꾼", "왈패", "골목의 소식을 남보다 먼저 안다", 1],
  ["martial", "traveler", "무인", "나그네", "비무 구경을 함께한다", 1],
];
const CITY_NEIGHBOR_NOTES = ["우물가에서 마주 보며 산다.", "장터에서 얼굴을 익힌 사이다.", "골목을 사이에 두고 산다.", "객잔에서 마주 앉아 이야기를 나눈다.", "장날이면 서로 좌판을 봐 준다.", "성문 앞에서 마주쳐 인사를 나눈다."];


// ============================================================
//  Batch 3 (2026-12-31) — 사파·마교·개방·새외·접경 9곳 380명
//    magyo_hq(54) · magyo_outpost(23) · surochae(49) · nokrim(47) · heukdo(47) ·
//    nanman(46) · bukhae(46) · gaebang(44) · border_market(24)
//  정파 7곳(513) + 도시 12곳(938) + 소림(115) = 1,566명과 같은 결정적 생성기(FNV-1a + mulberry32)를 쓰되,
//  분류는 진영 구성원(f_chief·f_elite·f_guard·f_patrol·f_check·f_discipline·f_disciple·f_host·f_clerk·f_service·f_shaman·f_store)과
//  마을·접경 상인·주민(town)으로 나눈다. 전 1,946명 이름·배경이 전역에서 고유하다.
// ============================================================
const B3_HUB_IDS = ["magyo_hq", "magyo_outpost", "surochae", "nokrim", "heukdo", "nanman", "bukhae", "gaebang", "border_market"];
const B3 = {
  magyo_hq: {
    city: "천마신교", village: "흑석촌", sect: "천마신교", region: "서역 접경",
    pharmacy: "흑석약방",
    lands: ["천마전", "호법당", "혈마당", "사자당", "철사장", "음풍당", "장서각", "연무장", "서열전", "교율청", "산문 초소", "내문", "흑석촌 장터", "후산 바위", "서역 대상로"],
    dishes: ["흑석촌 곡주", "마른 고기", "사역 탕면", "구운 양고기", "푸른 보리밥"],
    teas: ["흑석차", "사역 발효차", "마른 풀차", "거친 우롱차"],
    herbs: ["서역 설초", "마황", "천산 영지", "흑석 삼"],
    cloths: ["자흑 무명", "흑마포", "사역 융단", "암적 베"],
    origins: ["흑석촌", "천마신교", "서역", "곤륜 서쪽", "사주", "돈황", "옥문관", "누란"],
    epithets: ["천마검객(天魔劍客)", "혈수권사(血手拳師)", "흑마도객(黑魔刀客)", "자흑살수(紫黑殺手)", "천마호법(天魔護法)", "음풍권객(陰風拳客)", "철사장주(鐵沙掌主)", "혈마도객(血魔刀客)", "사자검수(使者劍手)"],
  },
  magyo_outpost: {
    city: "혈운관", village: "전초 마을", sect: "천마신교", region: "곤륜 서쪽 접경",
    pharmacy: "접경약방",
    lands: ["성루", "접경 객잔", "마공각", "암시장 골목", "전초 연무장", "전초 망루", "동문", "남문", "황사진 길", "서역 대상로", "전초 반당", "전초 약방", "전초 대장간", "전초 마방"],
    dishes: ["접경 양고기탕", "마른 낙타 고기", "사역 국수", "황사 구운 빵", "거친 잡곡밥"],
    teas: ["접경 거친 차", "사역 발효차", "황사차", "마른 풀차"],
    herbs: ["사막 육종용", "황사 영지", "가시오가피", "사역 설초"],
    cloths: ["사역 융단", "황사 무명", "자흑 무명", "낙타 털 베"],
    origins: ["혈운관", "곤륜", "서역", "사주", "황사진", "옥문관", "돈황", "누란"],
    epithets: ["혈운도객(血雲刀客)", "접경검객(邊境劍客)", "황사표객(黃沙鏢客)", "마공서생(魔功書生)", "사역상객(西域商客)", "혈운관수(血雲關守)"],
  },
  surochae: {
    city: "수로채", village: "나루 마을", sect: "수로채", region: "장강",
    pharmacy: "나루약방",
    lands: ["관문", "나루 부두", "수채 망루", "안채", "손님막사", "수채 마당", "연무장", "장물 창고", "형당", "수채 사당", "비급지기 막사", "나루 객잔", "강변 순찰길", "목책", "강 위 뱃길", "부두 끝 선착장"],
    dishes: ["장강 잉어탕", "강물 매운탕", "소금에 절인 생선", "배 위 국수", "마른 멸치 조림"],
    teas: ["강변 거친 차", "뱃사공 차", "장강 청차"],
    herbs: ["장강 연심", "수채 창포", "강가 황정", "습지 삼"],
    cloths: ["청회 베", "갈색 무명", "뱃일 무명", "푸른 갈대 베"],
    origins: ["나루 마을", "수로채", "장강", "형초", "강하", "강릉", "악주", "한구"],
    epithets: ["격랑도객(激浪刀客)", "강세호객(江稅豪客)", "수채검객(水寨劍客)", "장강수적(長江水賊)", "부두권객(埠頭拳客)", "수로채호법(水寨護法)"],
  },
  nokrim: {
    city: "녹림", village: "길목 마을", sect: "녹림", region: "태행산",
    pharmacy: "산채약방",
    lands: ["산채 관문", "산채 마당", "후채", "산채 망루", "채주 막사", "연무장", "형당", "산채 사당", "장물 창고", "비급지기 막사", "태행산 길목", "산채 객잔", "산채 대장간", "산채 반당", "험한 산길"],
    dishes: ["태행 산채 탕", "표고버섯탕", "말린 산나물", "산닭전골", "거친 잡곡밥"],
    teas: ["태행 거친 차", "산채 쑥차", "산나물 차"],
    herbs: ["태행 황정", "산삼", "쑥영지", "산채 초"],
    cloths: ["황갈 무명", "쑥녹 베", "거친 포", "산적 털옷"],
    origins: ["길목 마을", "태행산", "녹림", "하북", "상당", "위주", "진양", "산서"],
    epithets: ["개산도객(開山刀客)", "통행료호객(通行稅豪客)", "녹림검객(綠林劍客)", "태행산적(太行山賊)", "철신권객(鐵身拳客)", "녹림채주(綠林寨主)"],
  },
  heukdo: {
    city: "흑도", village: "개봉 뒷골목", sect: "흑도", region: "개봉",
    pharmacy: "골목약방",
    lands: ["흑도 본당", "홍등 골목", "기루", "도박장", "암시장", "징벌방", "골목 사당", "골목 어귀", "뒷골목 대장간", "장물전당포", "손님사랑", "안쪽 골목", "골목 입구", "개봉 시전 뒷길"],
    dishes: ["개봉 뒷골목 만두", "양념 족발", "기루 국수", "말린 고기 안주", "밤거리 포"],
    teas: ["골목 거친 차", "밤거리 차", "개봉 청차"],
    herbs: ["숙취 풀잎", "골목 황정", "개봉 영지"],
    cloths: ["먹회 무명", "흑갈 베", "홍등 비단", "어두운 자색 포"],
    origins: ["개봉 뒷골목", "개봉", "변량", "상구", "진류", "하남", "기현", "중모"],
    epithets: ["야행도객(夜行刀客)", "혈수도객(血手刀客)", "흑도호객(黑道豪客)", "마삼도객(麻三道客)", "자릿세호객(座稅豪客)", "뒷골목권객(뒷골목拳客)"],
  },
  nanman: {
    city: "남만", village: "밀림 장터", sect: "남만", region: "남쪽 밀림",
    pharmacy: "밀림약방",
    lands: ["고상가옥 마당", "제단", "고독방", "건조장", "밀림 장터", "밀림 길목", "독초밭", "대숲", "안개 늪", "밀림 외곽", "토템 광장", "고상가옥 아래"],
    dishes: ["밀림 과실주", "죽통밥", "산나물 쌈", "매운 열대탕", "구운 밀림 생선"],
    teas: ["밀림 잎차", "대나무 차", "반딧불 꽃차"],
    herbs: ["독초", "해독초", "남만 삼칠", "밀림 영지", "독거미풀"],
    cloths: ["쪽빛 남만포", "적염 베", "토황 무명", "대마 베"],
    origins: ["남만 장터", "남만", "밀림", "남강", "남조", "애라", "진라", "깊은 밀림"],
    epithets: ["고독술사(蠱毒術士)", "밀림전사(密林戰士)", "남만독왕(南蠻毒王)", "독침권객(毒針拳客)", "반딧불술사(螢火術士)", "남만족장(南蠻族長)"],
  },
  bukhae: {
    city: "북해빙궁", village: "장터", sect: "북해빙궁", region: "북해",
    pharmacy: "설원약방",
    lands: ["대전", "빙옥", "비급각", "한빙고", "한빙약방", "연무장", "빙문 길목", "설원 사당", "설원 마당", "얼음벽", "장터 광장", "대전 계단", "눈보라 언덕"],
    dishes: ["설원 고기탕", "말린 빙어구이", "뜨거운 설원주 안주", "곰고기 스튜", "마른 어포"],
    teas: ["한빙차", "설련차", "북해 청차"],
    herbs: ["설련", "설삼", "빙하 영지", "한빙초"],
    cloths: ["설백 무명", "빙청 베", "북해 모피", "남청 무명"],
    origins: ["빙궁 장터", "북해", "북해빙궁", "빙천", "설원", "북방 초원", "백령", "흑룡강"],
    epithets: ["빙하검객(氷河劍客)", "한빙도객(寒氷刀客)", "설원검수(雪原劍手)", "빙궁제자(氷宮弟子)", "한백검객(寒白劍客)", "북해빙수(北海氷手)", "빙심술사(氷心術士)"],
  },
  gaebang: {
    city: "개방", village: "길목 마을", sect: "개방", region: "하남 낙양",
    pharmacy: "분타약방",
    lands: ["분타 사당", "정보각", "정보 교환소", "객전", "장서각", "분타 마당", "연무장", "분타 앞길", "사당 앞뜰", "낙양 길목", "분타 문", "타구봉 마당"],
    dishes: ["낙양 잡곡죽", "누룽지 탕", "마른 만두", "삶은 감자", "채소 국수"],
    teas: ["낙양 거친 차", "낙양 청차", "단결원 차", "낙양 영차"],
    herbs: ["낙양 황정", "하남 영지", "길가 삼", "낙양 초"],
    cloths: ["낡은 회갈 누더기", "바랜 베", "거친 무명", "기운 천"],
    origins: ["길목 마을", "낙양", "하남", "언사", "맹진", "신안", "공현", "등봉"],
    epithets: ["항룡장객(降龍掌客)", "타구봉객(打狗棒客)", "낙양거지왕(洛陽乞丐王)", "개방장로(丐幫長老)", "소식꾼(消息客)", "분타주(分舵主)", "개방방주(丐幫幫主)"],
  },
  border_market: {
    city: "황사진", village: "장터", sect: "접경 시장", region: "곤륜 서쪽 길목",
    pharmacy: "황사약방",
    lands: ["장터 한복판", "접경 객잔", "암시장 골목", "정파 구역", "순찰 초소", "표국", "마방", "역참", "시장 어귀", "대상로", "서역 상회 창고", "곤륜 길목"],
    dishes: ["접경 국수", "사역 구이", "황사 구운 빵", "말린 고기", "양고기 탕"],
    teas: ["황사차", "사역 발효차", "접경 청차"],
    herbs: ["사막 육종용", "황사 영지", "사역 설초"],
    cloths: ["사역 융단", "황사 무명", "서역 비단"],
    origins: ["황사진", "곤륜", "서역", "사주", "돈황", "옥문관", "누란", "혈운관"],
    epithets: ["접경검객(邊境劍客)", "황사표객(黃沙鏢客)", "곤륜검수(崑崙劍手)", "황사진호객(黃沙鎭豪客)", "사역상객(西域商客)", "정파협객(正派俠客)", "접경포두(邊境捕頭)"],
  },
};

// ---------- Batch 3 분류 ----------
// 진영 구성원: 마교·수로채·녹림·흑도·남만·북해빙궁·개방의 마당 안(zone != village). 마교 접경 전초는 교도 4인만 진영.
function b3Faction(hub, def) {
  const t = String(def.name || ""), zone = String(def.zone || "");
  if (hub === "border_market") return false;
  if (hub === "magyo_outpost") return /혈운관 대장|순찰 교도|남문지기|연무장 교도/.test(t);
  return !!zone && zone !== "village";
}
function b3Cat(hub, def) {
  const t = String(def.name || ""), j = String(def.job || ""), zone = String(def.zone || "");
  if (hub === "border_market") {
    if (/곤륜 순찰/.test(t)) return "visitor_kunlun";
    if (/협객/.test(t)) return "hero";
    if (j === "officer") return "officer";
    if (j === "bureau_chief") return "bureau_chief";
    if (j === "escort") return "escort";
    if (/서역 상회 행수/.test(t)) return "caravan_merchant";
    if (/상회 짐꾼/.test(t)) return "porter";
    if (j === "beggar") return "beggar";
    if (j === "gambling_host") return "gambling_host";
    if (j === "informant") return "informant";
    if (j === "innkeeper") return "innkeeper";
    if (j === "waiter") return "waiter";
    if (j === "pharmacist") return "pharmacist";
    if (j === "smith") return "smith";
    if (j === "restaurant_host") return "restaurant_host";
    if (j === "station_keeper") return "station_keeper";
    if (j === "porter") return "porter";
    if (j === "resident") return "resident";
    if (/암시장/.test(t)) return "blackmarket";
    if (/전당포/.test(t)) return "pawn";
    if (/포목/.test(t)) return "clothier";
    if (/잡화/.test(t)) return "shop";
    if (/행상인/.test(t)) return "peddler";
    return "resident";
  }
  if (!b3Faction(hub, def)) {
    // 마을 상인·주민 — 도시 직업 분류를 재사용해 B3 분류로 옮긴다
    if (/개방 거지/.test(t)) return "beggar";
    if (/암시장/.test(t)) return "blackmarket";
    const cc = cityCat(hub, def);
    if (cc === "merchant") return "shop";
    if (cc === "herb_merchant" || cc === "herb_keeper") return "shop";
    if (cc === "traveler" && /행상/.test(t)) return "peddler";
    if (cc === "traveler") return "traveler";
    if (["traveler", "scholar", "kid", "elder", "porter", "peddler", "resident", "innkeeper", "waiter", "restaurant_host",
      "pharmacist", "smith", "bookseller", "clothier", "pawn", "caravan_merchant", "station_keeper", "informant",
      "boatman", "gisaeng", "gambling_host", "beggar", "escort"].includes(cc)) return cc;
    return "resident";
  }
  // ── 진영 구성원 ──
  if (hub === "magyo_outpost") {
    if (/혈운관 대장/.test(t)) return "f_chief";
    if (/순찰 교도/.test(t)) return "f_patrol";
    if (/남문지기/.test(t)) return "f_guard";
    return "f_disciple";
  }
  if (hub === "gaebang") {
    if (/방주|분타주/.test(t)) return "f_chief";
    if (/장로$|정보원 거지/.test(t)) return "f_elite";
    if (/정보각지기|정보 교환지기|장서각지기|사당지기/.test(t)) return "f_clerk";
    if (/계율/.test(t)) return "f_discipline";
    if (/반당/.test(t)) return "f_service";
    if (/약방/.test(t)) return "pharmacist";
    if (/대장장이/.test(t)) return "smith";
    if (/문지기/.test(t)) return "f_guard";
    if (/순찰|전령/.test(t)) return "f_patrol";
    if (/지객/.test(t)) return "f_host";
    if (/제자|거지/.test(t)) return "f_disciple";
    return "f_disciple";
  }
  if (hub === "nanman") {
    if (/족장$/.test(t)) return "f_chief";
    if (/후계자|장로$/.test(t)) return "f_elite";
    if (/장로 시종|사당지기/.test(t)) return "f_clerk";
    if (/주술사/.test(t)) return "f_shaman";
    if (/고독방지기/.test(t)) return "f_store";
    if (/고독 술사/.test(t)) return "pharmacist";
    if (/약초꾼/.test(t)) return "shop";
    if (/대장장이/.test(t)) return "smith";
    if (/검사꾼/.test(t)) return "f_check";
    if (/문지기/.test(t)) return "f_guard";
    if (/순찰|전령/.test(t)) return "f_patrol";
    if (/지객/.test(t)) return "f_host";
    if (/전사|술꾼/.test(t)) return "f_disciple";
    return "f_disciple";
  }
  if (hub === "bukhae") {
    if (/궁주$/.test(t)) return "f_chief";
    if (/후계자|장로$/.test(t)) return "f_elite";
    if (/장로 시종|대전지기|비급각지기|사당지기/.test(t)) return "f_clerk";
    if (/한빙고지기/.test(t)) return "f_store";
    if (/한빙약방/.test(t)) return "pharmacist";
    if (/건어상/.test(t)) return "shop";
    if (/대장장이/.test(t)) return "smith";
    if (/검사꾼/.test(t)) return "f_check";
    if (/문지기/.test(t)) return "f_guard";
    if (/순찰|전령/.test(t)) return "f_patrol";
    if (/지객/.test(t)) return "f_host";
    if (/제자|술꾼/.test(t)) return "f_disciple";
    return "f_disciple";
  }
  // 마교 총단 · 수로채 · 녹림 · 흑도 (공통 문법)
  if (/교율|감독|형당|징벌방/.test(t)) return "f_discipline";
  if (/반당/.test(t)) return "f_service";
  if (/약방/.test(t)) return "pharmacist";
  if (/대장간|대장장이/.test(t)) return "smith";
  if (/지객/.test(t)) return "f_host";
  if (/문지기|수위/.test(t)) return "f_guard";
  if (/순찰|전령|망보기/.test(t)) return "f_patrol";
  if (/징수꾼/.test(t)) return "f_check";
  if (/집사|보급지기|장서각지기|첩보|막사지기|창고지기|비급지기|사당지기|서기/.test(t)) return "f_clerk";
  if (/장물전당포/.test(t)) return "pawn";
  if (/암시장/.test(t)) return "blackmarket";
  if (/도박장 주인/.test(t)) return "gambling_host";
  if (/뱃사공/.test(t)) return "boatman";
  if (/짐꾼/.test(t)) return "porter";
  if (/두목|채주|부채주|부두목|대장$/.test(t)) return "f_chief";
  if (/원로/.test(t)) return "f_elite";
  if (/졸개|왈패|교도|제자|술꾼/.test(t)) return "f_disciple";
  if (/혈수객|철사장|음풍당주|혈마당주|좌사자|우호법|호법/.test(t)) return "f_elite";
  return "f_disciple";
}

// ---------- Batch 3 스펙 (5축·나이) ----------
const B3_SPEC = {
  f_chief: C("f_chief", [70, 90], [62, 84], [48, 70], [8, 24], [64, 82], [40, 60]),
  f_elite: C("f_elite", [58, 82], [52, 76], [42, 66], [10, 36], [58, 78], [40, 64]),
  f_guard: C("f_guard", [40, 60], [30, 50], [26, 44], [4, 14], [44, 64], [22, 46]),
  f_patrol: C("f_patrol", [32, 52], [24, 42], [34, 54], [4, 14], [36, 54], [18, 40]),
  f_check: C("f_check", [26, 44], [20, 36], [24, 40], [8, 20], [40, 58], [26, 50]),
  f_discipline: C("f_discipline", [46, 68], [38, 60], [30, 48], [8, 20], [54, 72], [34, 58]),
  f_disciple: C("f_disciple", [26, 50], [20, 42], [22, 46], [4, 16], [32, 54], [17, 34]),
  f_host: C("f_host", [26, 44], [20, 36], [24, 40], [8, 20], [36, 54], [22, 46]),
  f_clerk: C("f_clerk", [14, 32], [18, 40], [12, 28], [18, 46], [38, 56], [26, 58]),
  f_service: C("f_service", [12, 28], [10, 26], [14, 30], [14, 34], [36, 54], [20, 52]),
  f_shaman: C("f_shaman", [20, 38], [50, 74], [24, 42], [54, 78], [48, 66], [38, 68]),
  f_store: C("f_store", [24, 42], [22, 40], [20, 36], [34, 58], [44, 62], [30, 58]),
  blackmarket: C("sapa", [8, 20], [4, 14], [6, 18], [4, 12], [36, 54], [26, 50]),
  traveler: C("traveler", [6, 24], [4, 18], [6, 22], [4, 14], [34, 54], [18, 58]),
};
const B3_SPEC_KEY = { shop: "merchant", pawn: "merchant", bureau_chief: "escort_chief", hero: "martial", visitor_kunlun: "sect_visit" };
const B3_CITY_KEY = {
  innkeeper: "innkeeper", waiter: "waiter", restaurant_host: "restaurant_host", pharmacist: "pharmacist", smith: "smith",
  bookseller: "shopkeeper", clothier: "shopkeeper", shop: "shopkeeper", station_keeper: "station_keeper", informant: "informant",
  peddler: "peddler", resident: "resident", porter: "porter", boatman: "boatman", gisaeng: "gisaeng", gambling_host: "gambling_host",
  pawn: "shopkeeper", caravan_merchant: "caravan_merchant", beggar: "beggar", traveler: "traveler",
};
const B3_FEMALE_CHANCE = {
  innkeeper: 0.5, waiter: 0.35, restaurant_host: 0.5, pharmacist: 0.4, shop: 0.3, clothier: 0.45, peddler: 0.25, resident: 0.5,
  boatman: 0.05, porter: 0.05, station_keeper: 0.1, bookseller: 0.25, informant: 0.25, pawn: 0.25, gambling_host: 0.15, beggar: 0.3,
  blackmarket: 0.2, caravan_merchant: 0.2, smith: 0.05, gisaeng: 1, hero: 0.25, officer: 0, bureau_chief: 0, escort: 0.05, traveler: 0.5,
  visitor_kunlun: 0.25, f_chief: 0.12, f_elite: 0.22, f_guard: 0.08, f_patrol: 0.12, f_check: 0.1, f_discipline: 0.2,
  f_disciple: 0.18, f_host: 0.3, f_clerk: 0.35, f_service: 0.55, f_shaman: 0.5, f_store: 0.35,
};
function b3Gender(hub, def, cat, rng) {
  const t = String(def.name || "");
  if (cat === "gisaeng") return "f";
  if (cat === "officer" || cat === "bureau_chief" || cat === "smith") return "m";
  if (/두목|채주|대장$|족장|궁주|방주|분타주|호법|사자|혈수객|철사장|당주|장로$|원로/.test(t)) return "m";
  const p = B3_FEMALE_CHANCE[cat];
  const chance = p == null ? 0.25 : p;
  return rng() < chance ? "f" : "m";
}
function b3Age(cat, def, rng) {
  const spec = B3_SPEC[cat] || CITY_SPEC[cat] || CITY_SPEC[B3_SPEC_KEY[cat]] || CITY_SPEC.resident;
  let age = int(rng, spec.age[0], spec.age[1]);
  const t = String(def.name || "");
  if (/후계자/.test(t)) age = int(rng, 24, 34);
  if (/장로$|원로/.test(t)) age = int(rng, 56, 72);
  if (/호법|사자|당주|혈수객|철사장/.test(t)) age = int(rng, 38, 54);
  if (/두목|채주|대장$|족장|궁주|방주|분타주/.test(t)) age = int(rng, 40, 60);
  if (/부채주|부두목/.test(t)) age = int(rng, 36, 54);
  if (/술꾼|졸개|교도|제자|전사|왈패|동냥 거지/.test(t) && !/정보원/.test(t)) age = Math.min(age, int(rng, 19, 34));
  return age;
}
function b3Stats(cat, def, rng) {
  const spec = B3_SPEC[cat] || CITY_SPEC[cat] || CITY_SPEC[B3_SPEC_KEY[cat]] || CITY_SPEC.resident;
  const r = (a) => int(rng, a[0], a[1]);
  let m = r(spec.m), qi = r(spec.qi), li = r(spec.li), me = r(spec.me), gr = r(spec.gr);
  const t = String(def.name || "");
  if (/후계자/.test(t)) { m = Math.max(m, int(rng, 48, 64)); qi = Math.max(qi, int(rng, 42, 58)); }
  if (/고독 술사|한빙약방/.test(t)) { me = Math.max(me, int(rng, 60, 84)); }
  if (/주술사/.test(t)) { qi = Math.max(qi, int(rng, 50, 70)); me = Math.max(me, int(rng, 48, 68)); }
  if (/장로$|원로/.test(t)) { m = Math.max(m, int(rng, 60, 78)); qi = Math.max(qi, int(rng, 54, 72)); }
  if (/두목|채주|대장$|족장|궁주|방주|분타주/.test(t)) { gr = Math.max(gr, int(rng, 62, 80)); }
  if (/정보원 거지/.test(t)) { m = Math.max(m, int(rng, 52, 70)); li = Math.max(li, int(rng, 50, 68)); }
  if (/대장장이/.test(t)) { gr = Math.max(gr, int(rng, 58, 76)); }
  if (/약초꾼/.test(t)) { me = Math.max(me, int(rng, 34, 54)); }
  return [m, qi, li, me, gr].map((v) => Math.max(0, Math.min(100, Math.trunc(v))));
}
function b3Personality(cat, def, gender, rng) {
  if (["innkeeper", "restaurant_host", "shop", "clothier", "pawn", "peddler", "caravan_merchant", "pharmacist", "station_keeper", "informant", "blackmarket", "gambling_host"].includes(cat)) return pick(rng, CITY_PERSONALITY.merchant);
  if (cat === "beggar") return pick(rng, CITY_PERSONALITY.beggar);
  if (cat === "f_clerk") return pick(rng, CITY_PERSONALITY.scholar);
  if (cat === "f_service") return pick(rng, gender === "f" ? ["다정함", "온화함", "수다스러움", "인내심"] : ["무뚝뚝함", "익살스러움", "신중함", "인내심"]);
  if (cat === "f_host") return pick(rng, ["온화함", "신중함", "수다스러움", "익살스러움", "겸손함"]);
  if (cat === "f_shaman") return pick(rng, ["과묵함", "냉철함", "신중함", "엄격함"]);
  if (cat === "f_store") return pick(rng, ["신중함", "무뚝뚝함", "익살스러움", "냉철함"]);
  if (["f_disciple", "smith", "f_guard", "f_patrol", "f_check", "f_discipline", "f_elite", "f_chief", "hero", "escort", "officer", "bureau_chief", "visitor_kunlun"].includes(cat)) return pick(rng, CITY_PERSONALITY.martial);
  if (cat === "gisaeng") return pick(rng, CITY_PERSONALITY.gisaeng);
  if (gender === "f") return pick(rng, ["다정함", "온화함", "수다스러움", "신중함", "쾌활함", "인내심"]);
  return pick(rng, PERSONALITY.lay);
}
function b3EpithetFor(cat) {
  return ["f_chief", "f_elite", "f_discipline", "f_shaman", "bureau_chief", "hero"].includes(cat);
}

// ---------- Batch 3 배경 템플릿 (진영 구성원·접경) ----------
// 슬롯: {city}{village}{sect}{region}{lm}{lm2}{dish}{tea}{herb}{cloth}{origin}{store}{num}
const B3_BG = {
  f_chief: [
    "{city} {lm}에서 {sect}의 우두머리를 맡아 {num}년째 호령한다. 말 한마디에 {village}의 셈이 바뀌지만 겉으로는 웃음을 거의 보이지 않는다.",
    "{lm} 깊은 자리의 주인이다. {region} 강호가 {sect}의 이름을 입에 올릴 때면 대개 이 사람의 이름이 뒤따른다.",
    "{village}를 등에 업고 {lm}을 이끄는 우두머리다. 규율은 차갑게, 상은 후하게 내리는 것으로 {sect}를 지탱한다.",
    "{sect}의 최고 자리에 앉아 {lm}과 {lm2} 사이의 일을 모두 살핀다. 옛날 {region} 한복판에서 목숨을 걸고 이름을 냈다는 말이 돈다.",
  ],
  f_elite: [
    "{sect}의 간부로 {lm}의 큰일을 의논하는 자리에 늘 참석한다. {num}년 전 {region}에서 이름을 떨친 뒤로 {city}에 자리를 잡았다.",
    "{lm}의 높은 자리를 지키는 사람이다. {sect} 안에서 이 사람의 말이 뒤집히는 일은 거의 없다.",
    "{sect}의 중진이다. {lm}과 {lm2}를 오가며 젊은 이들의 무공을 살피고 어려운 결정은 조용히 대신 내린다.",
    "오랜 세월 {sect}에 몸담아 {lm}의 장부와 비급을 손금처럼 꿰고 있는 인물이다.",
  ],
  f_guard: [
    "{lm}을 드나드는 이를 하나하나 살피는 문지기다. 허락 없는 자는 {sect}의 이름을 대도 들이지 않는다.",
    "{city} {lm} 초소를 {num}년째 지킨다. 오가는 이의 눈빛만 보고 용무의 참과 거짓을 가린다.",
    "{lm}과 {lm2} 사이의 문을 맡은 사람이다. 교대 시각을 어기는 일이 한 번도 없을 만큼 규율에 밝다.",
  ],
  f_patrol: [
    "{lm}과 {lm2} 사이를 오가며 {sect}의 영역을 순찰한다. 낯선 그림자가 보이면 곧바로 발을 멈추고 살핀다.",
    "{city} {village} 바깥 순찰을 맡았다. 밤마다 등불이 닿지 않는 길부터 돌아보는 버릇이 있다.",
    "{sect}의 순찰로다. {region} 쪽에서 들어오는 길의 지형을 손바닥처럼 외고 있다.",
    "{lm} 어귀를 지키는 순찰자다. 말다툼이 돌변하면 누구보다 먼저 그 사이에 선다.",
  ],
  f_check: [
    "{lm}을 드나드는 짐과 물자를 하나하나 검사하는 사람이다. 몸에 숨긴 것을 들키면 {sect}의 문은 그 자리에서 닫힌다.",
    "{city} {village} 어귀에서 통행세와 검사를 맡는다. 값은 정해져 있고 흥정은 짧게 끝낸다.",
    "{lm} 초소에서 오가는 이에게서 정해진 몫을 받는다. {sect}의 이름을 팔아 한 푼도 더 받지 않는 것이 자랑이다.",
  ],
  f_discipline: [
    "{sect}의 규율을 어긴 이를 살피고 응징하는 자리다. 의형제라도 예외가 없다는 말을 입에 달고 산다.",
    "{lm}에서 규율을 어긴 이를 다스린다. 벌을 내리기 전에 반드시 본인이 지은 죄를 스스로 말하게 한다.",
    "{city} {lm}의 집법을 맡아 젊은 이들의 몸가짐부터 살핀다. {sect}의 규율은 한 번도 흔들린 적이 없다.",
  ],
  f_disciple: [
    "{sect}의 말단으로 {lm}에서 기본기부터 익히고 있다. 아직 이름은 알려지지 않았지만 눈빛만은 매섭다.",
    "{city} {lm}의 젊은 구성원이다. {village} 의뢰와 {lm2} 일과를 오가며 공적을 쌓는 중이다.",
    "{sect}에 든 지 {num}년째 되는 이다. {lm}에서 기본 동작을 천 번씩 되풀이하며 선배의 인정을 기다린다.",
    "{village} 쪽 일과를 도맡아 하는 {sect}의 구성원이다. 겉은 거칠어도 들어 보면 나름의 사정이 서려 있다.",
  ],
  f_host: [
    "{lm}에서 {sect}을 찾아온 손님을 맞는 일을 맡는다. 어디까지 보여 줄지, 어디부터 막을지 부드럽게 일러 준다.",
    "{city} {lm}의 지객이다. 찾아온 이의 신분을 먼저 살피고 {sect}의 손님이 될 만한지 가늠한다.",
    "{village}에서 올라온 손님을 {lm}에서 맞이한다. 말 한마디마다 완곡하지만 선은 분명하다.",
  ],
  f_clerk: [
    "{sect}의 장부와 물자를 맡은 사람이다. {lm}의 기록은 {num}년 치가 한 자씩 정리되어 있다.",
    "{city} {lm}에서 서류와 비급을 관리한다. 소속과 지위가 서야 한 장도 꺼내 보이지 않는다.",
    "{sect}의 살림을 도맡아 {lm}과 {lm2}의 물건이 오가는 것을 하나하나 기록한다.",
    "{village}에서 들어온 물건과 소식을 {lm}에 정리해 두는 사람이다. 손이 빠르고 입은 무겁다.",
  ],
  f_service: [
    "{lm}의 반당을 맡아 {sect} 사람들의 끼니를 짓는다. {dish} 냄새가 마당 끝까지 퍼진다.",
    "{city} {lm}에서 솥과 약방을 오간다. {sect} 사람들의 상처와 허기를 함께 살핀다.",
    "{village}에서 올라온 물자를 받아 {lm}의 살림을 꾸린다. 남은 음식을 버리는 법이 없다.",
  ],
  f_shaman: [
    "{city} {lm}의 제단 곁을 지키는 술사다. {region}의 옛 비방과 밀림의 주술을 함께 익혔다.",
    "{lm}에서 제사를 올리고 독과 약을 다룬다. 중원 사람들이 범접하기 어려운 비전을 손에 쥐고 있다.",
    "{village} 오지에서 올라와 {lm}에 자리 잡았다. 밤이면 제단 앞에서 낮게 주문을 읊는다.",
  ],
  f_store: [
    "{lm}의 창고를 맡아 {sect} 사람들에게만 물건을 내어 준다. 값은 치르되 출처는 묻지 않는다.",
    "{city} {lm}의 물건을 정리하는 사람이다. 웬만한 약과 병기, 귀한 물건까지 한 자리에서 구할 수 있다.",
    "{village}에서 들어온 귀한 물자를 {lm}에 감춰 두고 아는 이에게만 꺼내 보인다.",
  ],
  hero: [
    "황사진 장터를 오가며 정파의 체면을 지키는 협객이다. {sect}에서는 검이 아니라 사람의 됨됨이를 먼저 본다는 말을 입에 달고 산다.",
    "{lm} 곁에서 억울한 일을 본 못 지나가는 성정으로 이름이 났다. {region}을 오가는 이들이 어려운 일이 있으면 먼저 이 사람을 찾는다.",
    "낯선 곳에서 온 무인이다. {village}에서 정파의 이름을 걸고 {lm}의 질서를 지키는 데 한몫 보탠다.",
  ],
  officer: [
    "{city} {lm} 초소를 지키는 순찰 관졸이다. {village}에서 말다툼이 일면 누구보다 먼저 달려가 판을 가른다.",
    "{lm} 어귀에서 장터의 질서를 맡는다. 강호의 일에는 잘 끼지 않지만 {city}의 셈은 정확히 지킨다.",
    "{village} 역참 곁 초소에서 밤마다 촛불을 밝힌다. 수상한 자를 보면 소매의 패를 먼저 들어 보인다.",
  ],
  bureau_chief: [
    "{city} {lm} 곁의 표국을 이끄는 표국주다. {region}을 넘는 표행이라면 값을 더 받는 대신 목숨을 걸고 짐을 지킨다.",
    "{lm}의 표국 문에 걸린 깃발은 {city}에서 이름이 높다. 접경 길을 아는 표사들을 거느리고 있다.",
    "{village}에서 표국을 세워 {num}년째 이끈다. 표물을 맡기면 반드시 온전히 돌려놓는 것으로 신용을 쌓았다.",
  ],
  escort: [
    "{city} {lm} 표국의 표사다. 접경 길은 험해 호위료가 높지만 맡은 짐은 반드시 목적지까지 들고 간다.",
    "{lm}과 {village} 사이를 오가며 표행을 호위한다. 낯선 이를 만나면 손보다 길의 사정을 먼저 묻는다.",
    "{region}을 오가는 표사로 {num}년째 표국에 몸담았다. 자루를 만져 보는 버릇으로 짐의 무게를 가늠한다.",
  ],
  visitor_kunlun: [
    "{lm} 곁을 순찰하는 곤륜파의 제자다. {city} 장터에서 검을 거두고 마교 무리의 눈치를 살핀다.",
    "곤륜 서쪽 접경으로 파견된 곤륜 순찰 제자다. 정파의 이름으로 {village}의 질서를 지킨다.",
    "곤륜파에서 {city}로 내려와 {lm} 순찰을 맡았다. {region}을 오가는 이들의 행색을 조용히 살핀다.",
  ],
  blackmarket: [
    "{city} {lm} 그늘에서 출처를 묻지 않는 물건을 사고파는 상인이다. 값만 맞으면 무엇이든 넘어간다.",
    "{lm} 뒤편의 암시장에서 귀한 물건과 금단의 물건을 다룬다. 단골이 아니면 물건의 절반도 보여 주지 않는다.",
    "{village}의 밤길을 통해 들여온 물건을 {lm}에서 조용히 정리한다. 거래는 늘 낮은 목소리로 끝난다.",
  ],
  resident: [
    "{city} {village}에서 나고 자랐다. {lm} 앞을 오가는 사람들의 얼굴과 말투가 다 이 마을에 쌓인 세월만큼 익숙하다.",
    "{city} {village}의 오래된 터줏대감이다. {region}에서 흘러든 일과 취향이 뒤섞여 겉만 보면 어느 편인지 알기 어렵다.",
    "{village}에서 장사와 살림을 함께 꾸린다. {lm} 쪽 큰일은 마을 사람 모두가 한마디씩 보태 정한다.",
    "{lm} 곁에 집을 두고 {city}의 소식을 제일 먼저 듣고 제일 늦게 잊는다.",
  ],
  informant: [
    "{city} {lm} 곁에서 소식을 사고파는 정보상이다. {region}에서 오가는 이야기의 값은 제대로만 치르면 충분하다.",
    "{village}의 어느 문 앞에서든 이 사람을 찾으면 오늘의 소식이 나온다. 다만 공짜로 들을 수 있는 것은 없다.",
    "{lm}에서 들려오는 이야기를 정리해 {sect}과 상인 모두에게 판다. 말을 고르는 재주가 남달라 거의 틀리지 않는다.",
  ],
  beggar: [
    "{village}와 {lm}을 오가며 한 푼씩 얻어 먹고사는 거지다. 겉은 초라해도 {city}의 큰 소식은 이 입을 거쳐 먼저 퍼진다.",
    "{city} {lm} 어귀에 자리를 잡은 개방 사람이다. 한 푼만 손에 쥐여 주면 오늘의 소식을 하나 들려준다.",
    "{village} 장터 끝자락을 자리로 삼아 {region}의 소식을 줄줄이 외고 있다. 걸음이 느려도 귀는 제일 빠르다.",
  ],
};
const B3_BG_DETAIL = {
  f_chief: ["자리에 앉아 있어도 손은 늘 칼자루나 지팡이 가까이에 둔다.", "남의 말을 끝까지 듣고 나서야 한마디 한다.", "눈빛만으로 좌중을 조용하게 만든다.", "젊은 시절의 상처를 소매로 가린다."],
  f_elite: ["상대의 손 위치와 발디딤을 먼저 본다.", "옛 전투에서 남은 흉터를 자랑삼아 보이지 않는다.", "말이 짧아도 좌중이 곧바로 조용해진다.", "젊은 이의 허점을 한눈에 짚고는 시범을 보인다."],
  f_guard: ["허리춤 한쪽에 손을 올려 둔 채로 서 있는다.", "낯선 이의 신발과 소매를 먼저 훑어본다.", "한 번 마음에 들지 않으면 문가를 떠나지 않는다.", "문지방에 선 자세가 흔들림이 없다."],
  f_patrol: ["걸음이 빠르고 발소리가 거의 나지 않는다.", "눈이 마주치면 짧게 고개를 끄덕인다.", "순찰길의 개 짖는 소리까지 다 기억한다.", "허리띠에 작은 등롱을 달고 다닌다."],
  f_check: ["손바닥을 펼쳐 보이는 시늉만으로 말을 끝낸다.", "짐의 무게를 팔로 한 번 들어 가늠한다.", "받은 몫은 손도 보지 않고 소매 속 주머니에 넣는다.", "웃는 얼굴로 값을 부르지만 눈은 웃지 않는다."],
  f_discipline: ["말투에 온기가 없다.", "손가락으로 규율의 조항을 하나씩 꼽는다.", "어린 제자가 눈을 피하면 더 조용히 이름을 부른다.", "스스로에 대한 벌만큼은 남보다 무겁게 내린다."],
  f_disciple: ["틈이 나면 선배의 초식을 몰래 따라 한다.", "손바닥의 굳은살을 보며 스스로를 다잡는다.", "어깨에 멘 보따리 끈을 세 번 감아 묶는다.", "눈이 마주치면 먼저 고개를 숙인다."],
  f_host: ["손님의 품에 밴 냄새로 고향을 짐작한다.", "허리를 굽히지는 않아도 예는 갖춰 보인다.", "웃으면서도 손님의 무기부터 살핀다.", "손님을 안내할 때는 늘 반걸음 앞서 걷는다."],
  f_clerk: ["붓을 쥐기 전에 벼루를 한 번 씻는다.", "장부의 행간을 손가락으로 짚어 내려간다.", "말보다 고개 끄덕임이 먼저 나온다.", "열쇠 꾸러미를 허리춤에 차고 다닌다."],
  f_service: ["국자로 탕의 간을 보는 손이 빠르다.", "칼질 소리가 일정해 사람들이 쉬어 간다.", "장작을 쌓아 두는 모양이 반듯하다.", "손님 몫을 자기 몫보다 먼저 챙긴다."],
  f_shaman: ["손톱 밑에 풀물이 푸르게 배어 있다.", "말할 때 눈보다 손짓이 먼저 나온다.", "허리에 찬 작은 주머니에서 독초 냄새가 난다.", "사람의 그림자를 이상하게 오래 본다."],
  f_store: ["물건을 내밀 때 손바닥을 먼저 펼쳐 보인다.", "값을 부를 때 목소리를 낮춘다.", "창고 문을 열고 닫을 때마다 빗장을 두 번 확인한다.", "물건마다 작은 표식을 남겨 둔다."],
  hero: ["검집의 끈을 세 번 감아 맨다.", "싸움이 붙으면 말보다 몸이 먼저 움직인다.", "비무가 끝나면 반드시 상대에게 예를 표한다.", "약속한 시각보다 늘 먼저 도착한다."],
  officer: ["허리에 찬 허리띠를 바로잡는 버릇이 있다.", "관아 장부의 이름을 두 번 확인한다.", "순찰길의 개 짖는 소리를 다 기억한다.", "교대가 늦어도 불평 한마디 없다."],
  bureau_chief: ["표행 깃발을 직접 챙겨 꽂는다.", "표물 자루를 한 번 만져 보고 출발한다.", "길에서 만난 낯선 무인에게 먼저 인사를 한다.", "표사들의 몫을 장부에 또박또박 적는다."],
  escort: ["표물 자루를 한 번 만져 보고 출발한다.", "검 대신 눈으로 길을 먼저 읽는다.", "길에서 만난 낯선 무인에게 먼저 인사를 한다.", "말을 바꾸기 전에 안장 끈부터 살핀다."],
  visitor_kunlun: ["시장에서는 검을 거두라는 말을 늘 입에 올린다.", "마교 무리를 보면 눈만으로 위치를 새긴다.", "곤륜의 휘를 새긴 패를 소매 안에 지녔다.", "하루의 견문을 종이에 날짜와 함께 적는다."],
  blackmarket: ["손님을 살핀 뒤에야 소매에서 물건을 꺼낸다.", "값을 흥정할 때 손가락으로 바닥에 적는다.", "흔적이 남지 않게 포장을 두 번 감는다.", "주변의 눈치를 보며 말을 고른다."],
  resident: ["집 앞 우물가의 소식을 제일 먼저 안다.", "길손에게 찻물을 내주기를 좋아한다.", "장날이면 좌판을 챙겨 나간다.", "아이들의 이름을 다 부를 수 있다."],
  informant: ["대화는 늘 낮은 목소리로 시작한다.", "소식의 값을 손가락으로 적어 보인다.", "주변의 눈치를 보며 말을 고른다.", "품 안의 작은 수첩을 손끝으로 만진다."],
  beggar: ["웃을 때 앞니가 하나 빠져 있다.", "소식값을 받을 때도 너스레를 떤다.", "너덜너덜한 소매 안쪽이 의외로 깨끗하다.", "강호 인명을 줄줄이 외운다."],
};

function b3StoreOf(hub, title) {
  const t = String(title || "").trim();
  if (/고독 술사/.test(t)) return "고독방";
  if (/약초꾼/.test(t)) return "약초 좌판";
  if (t === "약방 주인" || (/약방/.test(t) && !/주인$/.test(t))) return B3[hub].pharmacy;
  if (/대장장이|대장간/.test(t)) return "대장간";
  return cityStoreOf(t);
}
function fillB3Ctx(hub, rng, title, age = 30) {
  const h = B3[hub];
  const lms = h.lands.slice();
  const take = () => { const i = Math.floor(rng() * lms.length) % lms.length; return lms.splice(i, 1)[0]; };
  const lm = take();
  const lm2 = lms.length ? take() : lm;
  return {
    city: h.city, village: h.village, sect: h.sect, region: h.region, lm, lm2,
    dish: pick(rng, h.dishes), tea: pick(rng, h.teas), herb: pick(rng, h.herbs), cloth: pick(rng, h.cloths),
    origin: pick(rng, h.origins), store: b3StoreOf(hub, title),
    num: int(rng, 2, Math.max(3, Math.min(38, age - 14))),
  };
}

// ---------- Batch 3 인연 규칙 (분류 쌍) ----------
const B3_REL_RULES = [
  ["innkeeper", "waiter", "주인", "점소이", "객잔 홀과 주방을 나눠 맡는다", 1],
  ["restaurant_host", "waiter", "주루 주인", "단골", "{dish} 한 그릇을 들고 오는 손님", 1],
  ["restaurant_host", "resident", "주루 주인", "단골", "{dish}를 즐겨 찾는 단골", 1],
  ["innkeeper", "peddler", "주인", "손님", "며칠씩 묵어 가는 행상인", 1],
  ["innkeeper", "resident", "주인", "단골", "{city} 소식을 나누는 단골", 1],
  ["pharmacist", "shop", "약방 주인", "약초 공급", "{herb}을 캐다 약방에 댄다", 1],
  ["pharmacist", "f_service", "약방 주인", "약방 조수", "약 달이는 불을 함께 본다", 1],
  ["pharmacist", "f_store", "약방 주인", "물자 거래", "귀한 약재를 주고받는다", 1],
  ["smith", "porter", "대장장이", "짐꾼", "쇠와 숯을 날라 주는 짐꾼", 1],
  ["smith", "f_disciple", "대장장이", "단골", "무기를 손보러 오는 단골", 1],
  ["smith", "f_guard", "대장장이", "문지기", "초소의 무기를 손질해 준다", 1],
  ["station_keeper", "porter", "역참지기", "짐꾼", "역참 말과 짐을 함께 챙긴다", 1],
  ["station_keeper", "caravan_merchant", "역참지기", "행수", "행상 마차와 말을 함께 챙긴다", 1],
  ["boatman", "porter", "뱃사공", "짐꾼", "배에서 내린 짐을 짐꾼에게 넘긴다", 1],
  ["boatman", "f_patrol", "뱃사공", "순찰", "{lm} 부두 길을 함께 살핀다", 1],
  ["gisaeng", "gambling_host", "기녀", "도박장 주인", "도박장 손님들의 이야기를 귀띔해 준다", 1],
  ["gisaeng", "blackmarket", "기녀", "암시장 상인", "골목의 소식을 주고받는다", 1],
  ["gambling_host", "f_disciple", "도박장 주인", "단골", "판돈을 벌러 오는 단골", 1],
  ["gambling_host", "peddler", "도박장 주인", "손님", "한 판 뒤에 행상 길에 오른다", 1],
  ["informant", "f_elite", "정보상", "간부", "어둠의 거래를 함께 꾸린다", 1],
  ["informant", "f_disciple", "정보상", "소식꾼", "거리의 소식을 사고판다", 1],
  ["informant", "beggar", "정보상", "소식꾼", "거리의 소식을 사고판다", 1],
  ["informant", "blackmarket", "정보상", "암시장 상인", "어둠의 거래를 함께 꾸린다", 1],
  ["informant", "caravan_merchant", "정보상", "행수", "길의 사정을 먼저 일러 준다", 1],
  ["blackmarket", "pawn", "암시장 상인", "장물 거래처", "출처를 묻지 않고 물건을 넘긴다", 1],
  ["blackmarket", "f_disciple", "암시장 상인", "단골", "값을 깎아 물건을 사 간다", 1],
  ["pawn", "f_disciple", "전당포 주인", "단골", "급한 값을 마련하러 드는 단골", 1],
  ["peddler", "resident", "행상", "단골", "장날이면 먼저 들르는 단골", 1],
  ["peddler", "shop", "행상", "거래처", "물건을 떼어 가는 행상", 1],
  ["shop", "resident", "가게 주인", "단골", "{city} 살림을 함께 챙긴다", 1],
  ["shop", "f_clerk", "가게 주인", "물자 담당", "물자가 오가는 장부를 맞춘다", 1],
  ["beggar", "f_disciple", "소식꾼", "단골", "장터에서 한 끼를 나눈다", 1],
  ["beggar", "resident", "소식꾼", "동네 사람", "{village}의 소문을 나눈다", 1],
  ["f_chief", "f_elite", "우두머리", "간부", "{sect}의 큰일을 함께 의논한다", 2],
  ["f_chief", "f_guard", "우두머리", "문지기", "{lm} 출입을 함께 살핀다", 1],
  ["f_chief", "f_clerk", "우두머리", "장부 담당", "{sect}의 장부를 함께 살핀다", 1],
  ["f_chief", "f_discipline", "우두머리", "집법", "규율을 함께 세운다", 1],
  ["f_elite", "f_disciple", "간부", "제자", "초식을 짝지어 가르친다", 3],
  ["f_elite", "f_host", "간부", "지객", "찾아온 손님을 넘겨받는다", 1],
  ["f_elite", "f_store", "간부", "창고 담당", "귀한 물건을 함께 살핀다", 1],
  ["f_elite", "f_shaman", "간부", "주술사", "제단의 일을 함께 살핀다", 1],
  ["f_guard", "f_patrol", "문지기", "순찰", "초소와 순찰길을 번갈아 지킨다", 2],
  ["f_guard", "f_check", "문지기", "검사꾼", "문 앞 검사를 함께 맡는다", 1],
  ["f_guard", "f_host", "문지기", "지객", "손님 안내와 초소를 맞물려 돌린다", 1],
  ["f_service", "f_disciple", "반당 담당", "단골", "매일 끼니를 받는 단골", 2],
  ["f_clerk", "f_disciple", "장부 담당", "심부름꾼", "물자를 날라다 장부에 올린다", 1],
  ["f_patrol", "f_disciple", "선배", "후배", "순찰길을 함께 돈다", 1],
  ["f_discipline", "f_disciple", "집법", "제자", "규율을 함께 살핀다", 1],
  ["f_disciple", "f_disciple", "동기", "동기", "연무장에서 같은 시각에 기본기를 닦는다", 2],
  ["officer", "hero", "포두", "협객", "접경의 평온을 함께 지킨다", 1],
  ["officer", "visitor_kunlun", "포두", "곤륜 순찰", "시장 순찰 일과를 나눈다", 1],
  ["hero", "escort", "협객", "표사", "표행길을 함께 살핀다", 1],
  ["bureau_chief", "escort", "표국주", "표사", "표행 깃발을 함께 챙긴다", 1],
  ["bureau_chief", "caravan_merchant", "표국주", "행수", "상회 짐의 호위를 맡는다", 1],
  ["escort", "smith", "표사", "대장장이", "무기를 손보고 길을 나선다", 1],
  ["caravan_merchant", "porter", "행수", "짐꾼", "상회 짐을 함께 챙긴다", 1],
  ["caravan_merchant", "blackmarket", "행수", "암시장 상인", "은밀한 거래를 주고받는다", 1],
  ["visitor_kunlun", "hero", "곤륜 순찰", "협객", "시장의 경계를 함께 본다", 1],
];
const B3_NEIGHBOR_NOTES = ["우물가에서 마주 보며 산다.", "장터에서 얼굴을 익힌 사이다.", "골목을 사이에 두고 산다.", "객잔에서 마주 앉아 이야기를 나눈다.", "장날이면 서로 좌판을 봐 준다.", "마당 어귀에서 마주쳐 인사를 나눈다."];

// ---------- 분류 (문파원·비구니·계층) ----------
const SECT_NON_MEMBER_RE = /손님|나그네|여행객|노인$|주인$|객$/;
const EMEI_NUN_RE = /사태|여승|스님|노수|노승|법사|사범|장로|장문인|계율원|수제자|사형|승방|문지기|암자/;

function hubOfId(id) { const i = id.indexOf("_"); return i > 0 ? id.slice(0, i) : ""; }
function suffixOf(id) { return id.slice(id.indexOf("_") + 1); }
function isMember(def) {
  if (def.zone === "village") return false;
  if (SECT_NON_MEMBER_RE.test(def.name)) return false;
  return true;
}
function isNun(hub, def, member) { return member && hub === "emei" && EMEI_NUN_RE.test(def.name); }

const FEMALE_MEMBER_IDS = new Set([
  "huashan_madam_keeper", "huashan_won_keeper", "huashan_sutra_copy", "huashan_t1_walker", "huashan_yeonhwa_keeper",
  "kunlun_arena_spar2", "qingcheng_arena_spar2", "diancang_arena_spar",
]);
const FEMALE_LAY_SUFFIX = new Set([
  "clothier", "restaurant", "tea", "stall_tteok", "stall_tea", "stall_herb", "guest_keeper", "tavern2_host", "path_tea_owner",
  "resident2", "resident5", "stal_fruit",
]);
function genderFor(hub, def, member, nun, rng) {
  if (member) {
    if (hub === "emei") return "f"; // 아미파 문중은 전원 여성 — 비구니 또는 속가 여제자
    if (FEMALE_MEMBER_IDS.has(def.id)) return "f";
    return "m";
  }
  if (hub === "emei" && /자비당/.test(def.name)) return "f";
  const suf = suffixOf(def.id);
  if (FEMALE_LAY_SUFFIX.has(suf)) return "f";
  if (["pharmacist", "shrine_keeper", "traveler1", "rest2_host", "inn_guest", "resident3", "resident4", "stall_fruit"].includes(suf)) return rng() < 0.45 ? "f" : "m";
  return "m";
}

function tierOf(hub, def, member) {
  if (!member) return "lay";
  const id = def.id, t = def.name;
  if (id.endsWith("_sect_master")) return "master";
  if (/장로|사태/.test(t) || /노제자|노도사|노수$|노승$/.test(t)) return "elder";
  if (/사범|법사|강사|스님/.test(t)) return "instructor";
  if (t === "수제자" || /사형$/.test(t)) return "senior";
  if (/문지기/.test(t)) return "guard";
  if (/도사|도동|제자|수련생|검수련생|수문 제자/.test(t)) return "disciple";
  return "service";
}

function layCategory(hub, def) {
  const suf = suffixOf(def.id), t = def.name;
  if (suf === "innkeeper") return "innkeeper";
  if (/약방/.test(t) || suf === "pharmacist") return "pharmacist";
  if (/대장장이/.test(t) || suf === "smith") return "smith";
  if (/조수/.test(t) || suf === "smith_helper") return "smith_helper";
  if (/주점|주루/.test(t)) return "restaurant";
  if (/다관|다루|차정|다정/.test(t)) return "tea_host";
  if (suf === "waiter") return "waiter";
  if (suf === "restaurant" || suf === "tavern2_host" || suf === "rest2_host") return "restaurant";
  if (suf === "tea" || suf === "path_tea_owner" || suf === "yeonhwa_owner" || suf === "daseon_owner" || suf === "dajeong_owner" || suf === "core_tea" || suf === "teahouse_owner" || suf === "changsan_tea" || suf === "changhae_tea" || suf === "yulim_owner") return "tea_host";
  if (suf === "station") return "station";
  if (suf === "beggar") return "beggar";
  if (suf === "traveler1" || suf === "inn_guest" || suf === "tea_guest" || suf === "guest_traveler" || suf === "rest_guest" || suf === "guest_amja_guest" || suf === "tw_guest" || suf === "guest_guest") return "guest";
  if (suf === "porter1" || (def.job === "porter" && !isMember(def) && /약초꾼/.test(t))) return /약초꾼/.test(t) ? "herbalist" : "porter";
  if (/약초꾼/.test(t) && !isMember(def)) return "herbalist";
  if (suf === "escort_master") return "escort";
  if (suf === "shrine_keeper") return "shrine";
  if (suf === "guest_keeper") return "guest_keeper";
  if (suf === "village_patrol") return "village_patrol";
  if (suf === "school_teacher") return "teacher";
  if (/^stall_/.test(suf)) return "stall";
  if (suf === "bookseller" || suf === "clothier" || suf === "grocer") return "merchant";
  if (suf === "path_jeong_keeper" || suf === "jabi_keeper" || suf === "guest_amja" || suf === "jabi_guest") return "shrine";
  if (suf === "inn_guest" || /_guest$/.test(suf)) return "guest";
  return "resident";
}

// ---------- 능력치 (0..100 정수) ----------
function statsFor(cat, rng, t, hub) {
  const J = (a, b) => int(rng, a, b);
  let m, qi, li, me, gr;
  switch (cat) {
    case "master": m = J(85, 93); qi = J(87, 95); li = J(78, 88); me = J(48, 68); gr = J(82, 92); break;
    case "elder": m = J(77, 87); qi = J(79, 89); li = J(62, 78); me = J(36, 62); gr = J(75, 88); break;
    case "instructor": m = J(67, 82); qi = J(66, 80); li = J(58, 74); me = J(20, 48); gr = J(68, 84); break;
    case "senior": m = J(56, 66); qi = J(54, 64); li = J(54, 68); me = J(14, 34); gr = J(62, 78); break;
    case "guard": m = J(26, 46); qi = J(24, 42); li = J(26, 44); me = J(6, 16); gr = J(50, 66); break;
    case "disciple": m = J(18, 48); qi = J(16, 46); li = J(20, 50); me = J(8, 30); gr = J(40, 64); break;
    case "service": m = J(8, 28); qi = J(8, 30); li = J(8, 26); me = J(14, 52); gr = J(38, 60); break;
    default: break;
  }
  if (cat && ["master", "elder", "instructor", "senior", "guard", "disciple", "service"].includes(cat)) {
    // 약·대장간 계열 보정
    if (/약동|약방|약초|단방/.test(t)) me = Math.max(me, J(38, 66));
    if (/대장간|검각|단조|조수/.test(t)) { gr = Math.max(gr, J(52, 68)); m = Math.max(m, J(16, 30)); }
    return [m, qi, li, me, gr];
  }
  // 속인 계층
  switch (cat) {
    case "pharmacist": m = J(8, 16); qi = J(10, 22); li = J(4, 12); me = J(58, 82); gr = J(48, 64); break;
    case "smith": m = J(18, 30); qi = J(14, 26); li = J(6, 14); me = J(4, 10); gr = J(58, 74); break;
    case "smith_helper": m = J(12, 24); qi = J(8, 18); li = J(6, 14); me = J(4, 10); gr = J(46, 62); break;
    case "escort": m = J(46, 60); qi = J(36, 50); li = J(34, 46); me = J(6, 14); gr = J(54, 68); break;
    case "beggar": m = J(18, 28); qi = J(14, 24); li = J(34, 48); me = J(8, 18); gr = J(50, 66); break;
    case "village_patrol": m = J(26, 40); qi = J(20, 34); li = J(24, 38); me = J(6, 14); gr = J(46, 62); break;
    case "herbalist": m = J(8, 18); qi = J(6, 14); li = J(12, 24); me = J(34, 56); gr = J(40, 58); break;
    case "shrine": m = J(4, 12); qi = J(10, 20); li = J(4, 12); me = J(12, 26); gr = J(44, 60); break;
    case "teacher": m = J(4, 10); qi = J(8, 16); li = J(4, 10); me = J(10, 18); gr = J(50, 62); break;
    case "guest": m = J(8, 30); qi = J(6, 24); li = J(8, 28); me = J(6, 20); gr = J(36, 56); break;
    case "innkeeper": case "restaurant": case "tea_host": case "stall": case "merchant":
      m = J(6, 18); qi = J(4, 16); li = J(4, 16); me = J(8, 24); gr = J(40, 62); break;
    case "waiter": case "resident": case "porter": case "guest_keeper":
      m = J(3, 14); qi = J(2, 12); li = J(4, 16); me = J(4, 18); gr = J(30, 56); break;
    case "station": m = J(10, 22); qi = J(8, 18); li = J(8, 18); me = J(6, 16); gr = J(44, 60); break;
    default: m = J(4, 16); qi = J(4, 14); li = J(4, 14); me = J(4, 18); gr = J(34, 56);
  }
  return [m, qi, li, me, gr];
}

// ---------- 나이 ----------
const AGE_RANGE = {
  master: [56, 67], elder: [66, 80], instructor: [44, 58], senior: [26, 36], guard: [24, 44], disciple: [17, 32], service: [20, 62],
  innkeeper: [46, 60], waiter: [16, 24], pharmacist: [42, 62], smith: [38, 56], smith_helper: [18, 30], restaurant: [36, 56],
  tea_host: [30, 52], station: [40, 58], beggar: [50, 66], resident: [24, 66], guest: [22, 52], porter: [22, 40],
  herbalist: [30, 55], escort: [34, 50], shrine: [52, 72], guest_keeper: [34, 58], village_patrol: [22, 38], teacher: [50, 66],
  stall: [30, 60], merchant: [34, 58],
};
function ageFor(cat, def, rng) {
  const r = AGE_RANGE[cat] || [24, 56];
  let age = int(rng, r[0], r[1]);
  if (/노인|노승|노도사|노수|노제자|사태/.test(def.name)) age = Math.max(age, int(rng, 66, 82));
  if (/약동|검수련생|수련생/.test(def.name)) age = int(rng, 15, 24);
  if (/수제자/.test(def.name)) age = int(rng, 22, 32);
  return age;
}

// ---------- 성격 ----------
const PERSONALITY = {
  master: ["자애로움", "엄격함", "온화함", "냉철함", "과묵함"],
  elder: ["과묵함", "인내심", "자애로움", "온화함", "신중함", "엄격함"],
  instructor: ["엄격함", "냉철함", "호승심", "의협심", "신중함", "묵묵함"],
  senior: ["의협심", "호승심", "인내심", "겸손함", "청렴함", "신중함"],
  guard: ["엄격함", "무뚝뚝함", "신중함", "과묵함", "냉철함"],
  disciple: ["호기심", "호승심", "쾌활함", "인내심", "겸손함", "의협심", "온화함"],
  service: ["온화함", "다정함", "묵묵함", "인내심", "신중함", "수다스러움"],
  nun: ["자애로움", "온화함", "인내심", "과묵함", "신중함", "엄격함"],
  lay: ["수다스러움", "다정함", "쾌활함", "익살스러움", "무뚝뚝함", "신중함", "호기심", "온화함", "낙천적", "인내심", "청렴함", "겸손함"],
  merchant: ["수다스러움", "익살스러움", "신중함", "쾌활함", "낙천적"],
  smith: ["무뚝뚝함", "과묵함", "묵묵함", "인내심", "엄격함"],
};
function personalityFor(cat, member, nun, rng) {
  if (nun) return pick(rng, PERSONALITY.nun);
  if (member) return pick(rng, PERSONALITY[cat] || PERSONALITY.disciple);
  if (cat === "smith" || cat === "smith_helper") return pick(rng, PERSONALITY.smith);
  if (["innkeeper", "merchant", "stall", "restaurant", "tea_host", "guest_keeper"].includes(cat)) return pick(rng, PERSONALITY.merchant);
  return pick(rng, PERSONALITY.lay);
}

// ---------- 배경 템플릿 ----------
// 슬롯: {sect}{village}{mountain}{region}{lm}{lm2}{art}{weapon}{dish}{tea}{herb}{cloth}{num}
const BG = {
  sect_master: [
    "{sect}의 문주로 {mountain} {lm}에 자리한다. {tenure}년 전 장문인의 자리에 올라 문파의 크고 작은 일을 도맡아 왔다.",
    "{mountain} {lm}을 지키는 {sect}의 장문인이다. 한 자루 {weapon}에 {art}의 오묘함을 담아 후학에게 몸소 견본을 보인다.",
    "무공보다 먼저 마음의 자세를 묻는 {sect}의 문주다. {lm}의 청석 뜰에서 새벽마다 제자들의 초식을 하나씩 되짚어 준다.",
    "{sect}의 제{num}대 문주로서 {region} 강호의 정파를 대표한다. {art}의 한 초식만 열 번을 거듭 짚어 주는 고집으로 제자들을 길러 왔다.",
  ],
  elder: [
    "{sect} 장로원에 몸을 두고 {lm}의 오랜 일과를 살핀다. {num}년을 문중에서 보낸 노련함으로 어린 제자들의 고민을 먼저 알아챈다.",
    "{mountain} {lm}에서 {num}년째 정좌와 검을 함께 닦는 {sect}의 장로다. 말보다 한 번의 시범으로 {art}의 이치를 보여 준다.",
    "{sect}의 원로로 {lm}의 장서와 기록을 맡아 왔다. 문중 대소사가 갈릴 때면 늘 마지막에 입을 열어 방향을 정한다.",
    "{region} 지방의 오랜 강호다운 {sect} 장로다. {lm}을 오가는 제자들의 발걸음을 보기만 해도 수련이 모자란 날을 안다.",
  ],
  instructor: [
    "{sect} {lm}에서 {art}의 초식을 가르치는 스승이다. 첫 식의 손끝 각도부터 잡아 주며, 제자가 지칠 때는 조용히 함께 마주 선다.",
    "{mountain} {lm}의 연무 터를 맡아 {sect} 제자들의 몸을 단련시킨다. {num}년 넘게 같은 자세를 고쳐 온 실전파다.",
    "{sect}의 가르침을 맡아 {lm}에서 매일 새벽 기본기를 점검한다. 굳은살이 박인 손바닥으로 제자의 어깨를 눌러 자세를 잡아 준다.",
    "{region} 강호에 이름이 오른 {sect}의 스승이다. {lm}의 마루가 휘도록 {art}의 초식을 백 번씩 되풀이하게 만든다.",
  ],
  senior: [
    "{sect}의 수제자로 {lm}과 연무 터를 오가며 후배들을 이끈다. 사부의 심부름과 제자들의 분쟁을 동시에 감당하는 자리다.",
    "{mountain} {lm}의 연무 터에서 후배들에게 사형 노릇을 한다. {art}의 초식을 먼저 몸으로 보여 주고 떨어지는 자리를 되짚어 준다.",
    "{sect}에서 가장 먼저 사부의 문을 두드린 제자다. {num}년의 수련으로 사부의 심부름을 도맡아 문중의 신임을 받는다.",
    "{region} 출신의 젊은 고수로 {sect}의 수제자 자리에 올랐다. {lm}에서 후배들의 초식을 받아 주는 것이 하루의 끝이다.",
  ],
  guard: [
    "{sect}의 {lm} 문지기로 초소를 지킨다. 용무가 분명하지 않은 이는 들이지 않는다는 규율을 한 번도 흔들지 않았다.",
    "{mountain} {lm}의 문을 지키며 오가는 이를 살핀다. 겉으로는 느긋해 보여도 손의 위치를 먼저 읽는 버릇이 있다.",
    "{sect} {lm}의 문지기다. 새벽 첫 순례객부터 밤늦은 하산객까지, 오늘 몇 명이 오갔는지 정확히 기억한다.",
    "{region} 산길에서 문을 세우는 법을 배운 {sect}의 문지기다. {lm} 앞 초소에서 {weapon}의 자루를 짚고 서서 낯선 기색을 살핀다.",
  ],
  disciple: [
    "{sect}의 제자로 {lm}에서 {art}의 기본기를 닦는다. 아직 스승의 손을 빌려야 하는 초식이 많지만 멈추지 않는다.",
    "{mountain} {lm}을 드나드는 {sect} 제자다. 새벽 정좌 뒤 연무 터에서 첫 식을 되풀이하는 것이 하루의 시작이다.",
    "{region}에서 {sect}에 들어온 젊은 제자다. {lm}의 시종을 서며 틈틈이 선배들의 초식을 눈으로 훔친다.",
    "{sect} 문중의 제자로 {lm}의 향과 정리를 맡는다. {weapon}보다 먼저 {art}의 기초 자세를 완성하는 것이 요즘의 목표다.",
    "{sect}에 든 지 {num}년 된 제자다. {lm}의 돌계단을 오르내리며 다리가 풀릴 때마다 스승의 말을 떠올린다.",
  ],
  service: [
    "{sect} {lm}을 돌보는 사람이다. 무공보다 {lm} 안팎의 크고 작은 살림을 챙기는 일이 그에게 맡겨져 있다.",
    "{mountain} {lm}의 잡무를 도맡아 하는 문중 사람이다. {sect} 제자들이 수련에만 집중할 수 있게 물과 불을 미리 챙긴다.",
    "{sect} 문중에서 {lm}을 지키는 사람이다. 오가는 이들의 이름과 버릇을 기억해 두었다가 먼저 챙기는 세심함이 있다.",
    "{region} {sect}의 {lm}에서 손때 묻은 살림을 이어 온 사람이다. {num}년째 같은 자리에서 같은 자루를 들고 있다.",
  ],
  service_med: [
    "{sect} {lm}에서 약 달이는 일을 맡는다. {herb}를 말리고 환약을 빚어 제자들의 내상과 타박상을 돌본다.",
    "{mountain} {lm}의 약사람이다. {herb} 냄새만 맡아도 어느 산에서 캤는지 가려낸다.",
    "{sect} {lm}에서 약재를 다루며 {herb}의 말리는 정도를 손끝으로 가늠한다.",
    "{region} 산지의 약초 다루는 법을 배워 {sect} {lm}에 들었다. {herb}를 창고에 정갈히 나눠 둔다.",
  ],
  service_forge: [
    "{sect} {lm}에서 풀무를 부치는 사람이다. {weapon}의 자루와 날을 다듬어 제자들의 손에 맞춰 준다.",
    "{mountain} {lm}의 대장간에서 망치질을 맡는다. {sect}의 철기가 상하지 않게 늘 숫돌을 곁에 둔다.",
    "{sect} {lm}에서 불을 지피고 쇠를 두드린다. {weapon}의 무게를 손으로 가늠해 자루 굵기를 정한다.",
    "{region} 쇠붙이 장이의 솜씨를 이어받아 {sect} {lm}에 자리했다. 불꽃 색만 보고 쇠의 온도를 맞힌다.",
  ],
  service_copy: [
    "{sect} {lm}에서 경전과 비급을 옮겨 적는다. 붓끝이 곧게 올라가고 한 글자도 흘리지 않는 것이 자랑이다.",
    "{mountain} {lm}의 필사생이다. 오래된 서책의 종이를 고치고 낡은 글자를 다시 써 넣는다.",
    "{sect} {lm}에서 서책을 베껴 적는 일을 맡는다. 필사를 마치면 손을 씻고 조용히 한 번 절한다.",
    "{region}에서 글씨를 배워 {sect} {lm}에 들어왔다. 하루에 정해진 장을 다 써야 자리에서 일어난다.",
  ],
  service_incense: [
    "{sect} {lm}의 향도로 향로와 제기를 챙긴다. 새벽과 저녁으로 향을 새로 피우는 일이 하루의 중심이다.",
    "{mountain} {lm}을 쓸고 닦으며 찾아온 이에게 향 한 줄을 권한다.",
    "{sect} {lm}의 향도로, 제단의 촛불과 향 재를 정갈하게 살핀다.",
    "{region}에서 {sect}에 들어와 {lm}의 향불을 지킨다. 처마 풍경 소리를 듣고 날씨를 가늠한다.",
  ],
  service_kitchen: [
    "{sect} {lm}에서 공양과 소찬을 짓는다. 새벽 공양 시각을 맞추느라 옛날부터 솥 앞에서 잠을 줄여 왔다.",
    "{mountain} {lm}의 주방을 맡는다. 제자들의 수련이 끝나는 시각에 맞춰 밥과 국을 내놓는다.",
    "{sect} {lm}에서 국과 죽을 쑨다. 간을 보지 않고도 소금의 양을 맞히는 손이 있다.",
    "{region} 주방에서 일을 배워 {sect} {lm}에 들었다. 장작을 쌓아 두는 모양이 반듯하다.",
  ],
  service_keeper: [
    "{sect} {lm}을 돌보는 사람이다. 무공보다 {lm} 안팎의 크고 작은 살림을 챙기는 일이 그에게 맡겨져 있다.",
    "{mountain} {lm}의 열쇠를 맡은 사람이다. 오가는 이들의 이름과 버릇을 기억해 두었다가 먼저 챙긴다.",
    "{sect} {lm}을 지키는 사람이다. {num}년째 같은 자리에서 같은 자루를 들고 있다.",
    "{region} {sect}의 {lm}에서 손때 묻은 살림을 이어 온 사람이다. 창고의 물건을 손수 세어 장부에 적는다.",
  ],
  innkeeper: [46, 60], waiter: [16, 24], pharmacist: [42, 62], smith: [38, 56], smith_helper: [18, 30], restaurant: [36, 56],
  tea_host: [30, 52], station: [40, 58], beggar: [50, 66], resident: [24, 66], guest: [22, 52], porter: [22, 40],
  herbalist: [30, 55], escort: [34, 50], shrine: [52, 72], guest_keeper: [34, 58], village_patrol: [22, 38], teacher: [50, 66],
  stall: [30, 60], merchant: [34, 58],
  innkeeper: [
    "{village} 길목에서 {num}년째 {lm}을 지키고 있다. {sect}에 오르는 이와 내려오는 이 모두에게 마른 양식과 방을 댄다.",
    "{mountain} 아래 {village}의 객잔 주인이다. {region}에서 온 강호인의 눈치를 보며 어떤 손님에게 어떤 방을 줄지 척척 가른다.",
    "{village} {lm}의 주인으로, {sect} 승려와 도사들이 산을 오르기 전 들르는 자리를 오래 맡아 왔다.",
    "{region} 길목 {village}에서 손님 맞이를 배웠다. {lm}의 장부는 틀리는 법이 없고, 산 아래 소문은 대개 이곳에서 먼저 돈다.",
  ],
  waiter: [
    "{village} {lm}의 점소이다. 그릇을 나르다 강호인들의 입담을 옮겨 듣고, 산 아래 소문을 누구보다 먼저 안다.",
    "{village} 객잔에서 홀을 맡은 젊은 점소이다. {region} 억양이 섞인 손님 말투를 듣고 고향을 맞히는 장기가 있다.",
    "{mountain} 아래 {lm}에서 부지런히 오가는 점소이다. 손님이 앉기 전에 이미 찻물과 상차림이 준비돼 있다.",
    "{village} 점소이로 일한 지 얼마 안 됐지만, {sect} 제자들이 즐겨 앉는 자리를 벌써 다 외웠다.",
  ],
  pharmacist: [
    "{village} {lm}의 주인이다. {region} 약방에서 조제 솜씨를 익혀 {sect} 산행객의 타박상과 내상을 돌본다.",
    "{mountain} 아래 {village}에서 약방을 연 지 {num}년이다. {herb}를 말려 금창약과 회기단을 직접 빚는다.",
    "{village} {lm}의 주인으로, {sect} 제자들이 수련 뒤 찾는 약재 처방을 꿰고 있다. 손끝으로 뿌리의 좋고 나쁨을 가린다.",
    "{region} 지방 약재상을 거쳐 {village}에 자리 잡았다. {herb} 냄새만 맡아도 어느 산에서 캤는지 맞힌다.",
  ],
  merchant: [
    "{village} {lm}의 주인이다. {sect}와 마을 사이를 오가는 이들이 필요로 하는 물건을 빠짐없이 갖춰 둔다.",
    "{village} 장터의 {lm}을 지키는 상인이다. {region}에서 올라온 물건과 {mountain} 아래 특산을 바꿔 파는 것이 장기다.",
    "{mountain} 아래 {village}에서 {lm}을 연 지 {num}년이다. 산을 오르는 이에게 필요한 것을 못 본 척하지 않는다.",
    "{village}의 {lm} 주인이다. {sect} 문중에서 들이는 물품의 목록을 손수 적어 두고 거래한다.",
  ],
  smith: [
    "{village} 대장간의 대장장이이다. {sect}에서 쓰는 {weapon}과 철기의 무게를 눈금 없이도 맞힌다.",
    "{mountain} 아래 {village}에서 풀무를 부친 지 {num}년이다. {region}에서 온 쇠와 산에서 캔 철광을 번갈아 두드린다.",
    "{village} 대장간 주인이다. {sect} 제자의 손아귀 굵기를 살펴 자루 굵기를 정하는 것이 자랑이다.",
    "{region} 대장간에서 수련을 마치고 {village}에 자리 잡았다. 불꽃 색만 보고 쇠의 온도를 맞힌다.",
  ],
  smith_helper: [
    "{village} 대장간에서 풀무와 망치를 함께 나누는 조수다. 아직 자루질이 서툴지만 쇠 냄새를 견디는 인내는 앞선다.",
    "{mountain} 아래 대장간의 조수로, 대장장이의 손끝을 눈여겨보며 {weapon}의 자루 다듬기를 배우고 있다.",
    "{village} 대장간 조수다. 숯을 쌓고 쇠를 나르는 잔일을 도맡으며, 틈이 나면 망치질 자세를 몰래 흉내 낸다.",
    "{region} 쇠붙이 장이의 아들로 {village} 대장간에 들었다. 뜨거운 쇠를 다루는 손의 기교보다 인내심을 먼저 배운다.",
  ],
  restaurant: [
    "{village} {lm}의 주인이다. {mountain}을 오르내린 이들이 즐겨 찾는 {dish} 냄새가 골목 끝까지 퍼진다.",
    "{village} 주루의 안주인으로, 제철 산채로 짓는 {dish} 한 상이 하루의 절반은 넘게 나간다.",
    "{mountain} 아래 {lm}의 주인이다. {region} 술과 {dish}로 산행객의 피로를 풀어 준다.",
    "{village} {lm}을 운영하는 주인이다. 손님의 숫자를 보지 않고도 그날 쓸 장작과 고기를 정확히 맞춘다.",
  ],
  tea_host: [
    "{village} {lm}의 주인이다. {mountain}에서 길은 물로 {tea}를 우려 손님의 어지러운 마음을 찻잔으로 먼저 달랜다.",
    "{village} 다루의 주인으로, {tea} 향만 맡아도 물의 온도를 가늠한다.",
    "{mountain} 아래 {lm}에 자리한 차 주인이다. {region}에서 차 다루는 법을 배워 와 {tea} 한 잔에 정성을 담는다.",
    "{village} {lm}의 주인이다. 손님이 말을 걸기 전에 찻잔을 먼저 채우는 것이 오랜 버릇이다.",
  ],
  station: [
    "{village} 역참지기로 말과 마차를 맡는다. 역참 장부가 틀리면 밤이 새더라도 다시 맞춰 보는 고집이 있다.",
    "{mountain} 아래 {village} 역참의 지기다. {region}으로 가는 표행의 출발 시각을 손금처럼 꿰고 있다.",
    "{village} 역참지기로, {sect}에 드는 말과 짐을 나누어 보낸다. 말발굽 소리만 들어도 무거운 짐을 실었는지 안다.",
    "{region} 역참에서 일을 배워 {village}에 자리했다. 하루에 오가는 마차의 수를 정확히 세어 두는 사람이다.",
  ],
  beggar: [
    "개방 {village} 분타의 소문꾼으로 떠돌다 {mountain} 아래에 자리를 잡았다. 오가는 이야기를 푼돈에 넘기고, 큰 소식은 술로 받는다.",
    "개방의 소문꾼이다. {village} 장터와 {sect} 산문 앞을 오가며 {region} 강호의 소식을 제일 먼저 접한다.",
    "개방 {village} 분타에 기대어 사는 거지다. 너덜너덜한 옷 속에 {region} 강호 인명록을 통째로 외워 둔 머리가 있다.",
    "{mountain} 아래를 근거지로 삼은 개방 거지다. 강호 소식은 값이 있고, 싼 소식은 값이 싸다는 것이 그의 철학이다.",
  ],
  resident: [
    "{village}에서 대대로 살아온 주민이다. {mountain}을 오르는 이를 보며 마을이 커지는 걸 지켜봤다.",
    "{village}의 오래된 집에 산다. {lm} 근처를 오가며 작은 장사와 살림을 함께 꾸린다.",
    "{region}에서 {village}에 터를 잡은 주민이다. 장날이면 좌판을 챙기고, 장이 아닌 날엔 집 앞 우물가에서 소식을 나눈다.",
    "{village}에서 나고 자란 사람이다. {sect} 사람들의 일과를 남의 집 일처럼 들어 두는 것이 재미다.",
    "{village} 초입에 산다. {mountain} 아래 날씨를 보며 오늘 산을 오를지, 장을 볼지 정한다.",
    "{village}에서 아이들을 돌보며 살아간다. 집 부엌의 찻물을 산행객에게 내주는 것을 낙으로 삼는다.",
  ],
  guest: [
    "{region}에서 {village}에 들른 강호 여행객이다. {sect}을 구경하러 왔다가 {mountain} 아래 풍정에 발길이 길어졌다.",
    "{village}의 객사에 묵는 나그네다. {region} 쪽 장사를 다니다 {sect} 소문을 듣고 한 번 들렀다.",
    "먼 길을 오다 {village}에 쉬어 가는 행인이다. {tea} 한 잔 앞에 앉아 지나온 길 이야기를 풀어 놓는다.",
    "{village}에 며칠 머무는 여행객이다. {sect}의 무장을 직접 보고 싶어 매일 산문 앞을 서성인다.",
    "{region}에서 온 객이다. {village} 장터의 물건값이 싸다는 말에 이틀을 머물기로 정했다.",
  ],
  porter: [
    "{village}에서 짐을 나르는 짐꾼이다. {sect} 산길의 돌계단은 그의 등에 실려 오르는 물품이 끊이지 않는다.",
    "{mountain} 아래 {village}의 짐꾼이다. {lm}과 산문 사이를 오가며 무거운 자루를 척척 메고 나른다.",
    "{region} 표국에서 짐지기로 일하다 {village}에 자리를 잡았다. 어깨에 지고도 숨이 차지 않는 것이 자랑이다.",
    "{village}의 짐꾼으로, {sect}에 드는 땔나무와 곡식 가마를 맡아 나른다.",
  ],
  herbalist: [
    "{mountain} 자락에서 약초를 캐는 약초꾼이다. {herb}를 뿌리의 절반을 남겨 두고 캐는 습관이 있다.",
    "{region} 산지에서 약초 캐는 법을 배워 {village}에 자리했다. {herb} 한 포기로 약방의 좋고 나쁨을 가른다.",
    "{mountain} 골짜기를 돌며 약초를 찾아다닌다. 뱀과 절벽을 피하는 몸놀림이 자연스레 섬세해졌다.",
    "{village}에서 캔 약초를 {sect} 약방과 마을 약방에 나눠 댄다. 이끼 낀 바위 뒤에 숨은 {herb}를 잘 찾는다.",
  ],
  escort: [
    "{village} 표국의 표두다. {region} 길목 표행을 이끌며 {mountain} 아래로 들어오는 짐을 지킨다.",
    "{mountain} 아래 {village} 표국을 이끄는 표두다. 산적과 마교의 그림자를 멀리서 알아보는 눈이 있다.",
    "{region} 표행판에서 이름을 얻고 {village}에 자리했다. 표물의 무게를 어깨로 가늠하는 노련한 표사다.",
    "{village} 표국의 표두로, {sect}에 드는 귀한 물품의 호위를 자주 맡는다.",
  ],
  shrine: [
    "{village} 사당을 쓸고 향을 받드는 지기다. 마을 사람들이 산신께 빌고 가면 그 이름을 조용히 적어 둔다.",
    "{mountain} 자락 작은 사당의 지기다. {region} 산신을 모시며 지나가는 이에게 향 한 줄을 권한다.",
    "{village} 사당의 지기로 {num}년째 같은 자리를 지킨다. 오늘 누가 찾았는지 손수 적는 장부가 벽에 걸려 있다.",
    "{mountain} 아래 사당을 돌보는 지기다. 바람이 센 날이면 처마의 풍경을 고치며 산 아래 안녕을 빈다.",
  ],
  guest_keeper: [
    "{village} 객사의 지기다. {region}에서 오는 손님을 맞아 방과 마른 양식을 챙긴다.",
    "{mountain} 아래 {village} 객사를 관리하는 지기다. 객방의 이불과 등불을 손수 점검한다.",
    "{village} 객사 지기로, {sect}에 볼일이 있는 이들에게 산문 가는 길을 친절히 일러 준다.",
    "{region}에서 오는 강호인들이 자주 묵는 {village} 객사의 지기다. 어느 방 아침 햇살이 잘 드는지 다 안다.",
  ],
  village_patrol: [
    "{village}을 도는 마을 순찰이다. 장터의 말다툼을 먼저 말로 풀고, 손이 오갈 때에야 나선다.",
    "{mountain} 아래 {village}의 순찰이다. 밤마다 장터와 산문 가는 길을 번갈아 돈다.",
    "{village} 순찰로 {num}년째 마을을 지킨다. 낯선 이가 들어오면 장터 사람들에게 미리 귀띔해 둔다.",
    "{region} 관아에서 순찰 일을 배워 {village}에 왔다. 마을 사람의 이름과 얼굴을 모두 외우고 있다.",
  ],
  teacher: [
    "{village} 학당에서 아이들에게 글을 가르친다. 글은 사람의 됨됨이를 세운다는 말을 입에 달고 산다.",
    "{mountain} 아래 {village} 학당의 선생이다. 천자문과 경서를 번갈아 가르치며 아이들의 글씨를 손수 고쳐 준다.",
    "{region}에서 과거를 포기하고 {village}에 내려와 학당을 열었다. {sect} 경전도 아이들에게 곁들여 읽힌다.",
  ],
  stall: [
    "{village} 장터 입구에서 {dish}와 차 노점을 지키는 상인이다. 지나가는 아이에게는 한 몫을 쥐여 주곤 한다.",
    "{mountain} 아래 장터 좌판의 주인이다. {region}에서 올라온 물건과 {herb}를 번갈아 늘어놓는다.",
    "{village} 좌판을 오래 지켜 온 상인이다. 장이 서는 날이면 첫 손님에게 값을 깎아 주는 것이 버릇이다.",
    "{village} 장터에서 좌판을 펴는 상인이다. {sect} 제자들이 즐겨 찾는 물건을 정확히 골라 놓는다.",
  ],
};
const BG_DETAIL = {
  sect_master: ["손때 묻은 목검 한 자루를 늘 곁에 둔다.", "말끝을 낮추고 상대의 눈을 먼저 본다.", "파발 다리를 오르기 전에는 반드시 제자 하나를 데리고 간다.", "서재 벽에는 해마다 문파의 기념일을 적은 종이가 붙어 있다."],
  elder: ["겉옷의 매듭을 정갈하게 묶는 것이 버릇이다.", "젊은 제자의 무례도 웃으며 넘긴다.", "책상 위에는 오래된 문중 지도가 펼쳐져 있다.", "해 질 무렵이면 꼭 {lm2} 쪽을 한 번 바라본다."],
  instructor: ["제자의 발 위치가 틀리면 말보다 손이 먼저 나간다.", "연무가 끝나면 손수 마루를 쓸고 내려온다.", "지난달의 훈련 기록을 종이에 빽빽이 적어 둔다.", "제자가 쓰러져도 직접 일으켜 세우는 사람이다."],
  senior: ["후배들이 실수하면 대신 스승 앞에 나서는 책임감이 있다.", "사부의 말을 받아 적은 공책을 늘 소매에 넣고 다닌다.", "새벽 연무가 끝나면 혼자 남아 목검을 닦는다.", "후배에게는 엄하지만 남에게는 한없이 관대하다."],
  guard: ["문 앞 그루터기에 같은 자리로 늘 앉는다.", "낯선 이의 신발 먼지부터 살핀다.", "교대가 늦어도 불평 한마디 없다.", "겨울에도 맨손으로 자루를 잡는다."],
  disciple: ["자다가도 손이 검 자루를 더듬는다.", "틈이 나면 선배들의 초식을 몰래 따라 한다.", "손바닥 굳은살이 아직 얇아 부끄러워한다.", "오늘 배운 초식 하나를 일기에 적어 둔다.", "스승의 칭찬 한마디에 하루 종일 들떠 있다."],
  service: ["쓸고 닦는 손길이 군더더기 없다.", "문지방의 먼지를 늘 닦아 둔다.", "부엌 불과 등잔 기름을 늘 미리 챙긴다.", "남이 알아주지 않아도 같은 자리를 지킨다."],
  service_med: ["약저울 다루는 손이 정확하다.", "약재 창고 정리가 취미다.", "환자를 볼 때는 목소리를 한 톤 낮춘다.", "약 달이는 불 앞에서 말을 아낀다."],
  service_forge: ["쇠가 식기 전에 말을 끝내는 편이다.", "앞치마 주머니에 못과 숫돌이 함께 들어 있다.", "불을 지필 때는 잡담을 하지 않는다.", "품삭보다 망치질 자국 몇 번을 더 본다."],
  service_copy: ["붓을 씻는 물을 아끼지 않는다.", "종이 냄새를 좋아한다.", "필사를 마치면 손을 씻고 조용히 앉는다.", "서책 모서리를 반듯하게 맞춰 둔다."],
  service_incense: ["향을 피우기 전에 손을 씻는 것이 버릇이다.", "제단의 촛불을 세 번 확인한다.", "향로의 재를 매일 고르게 편다.", "제단 앞을 세 번 돌아 살핀다."],
  service_kitchen: ["국물 간을 볼 때 국자를 두 번 돈다.", "장작을 쌓아 두는 모양이 반듯하다.", "솥 앞을 떠나지 않는다.", "제자들이 모자라 남긴 밥을 아쉬워한다."],
  service_keeper: ["열쇠 꾸러미를 허리춤에 차고 다닌다.", "창고의 물건을 손수 세어 장부에 적는다.", "문지방의 먼지를 늘 닦아 둔다.", "남이 알아주지 않아도 같은 자리를 지킨다."],
  innkeeper: ["장부를 적는 손이 빠르다.", "손님의 흉을 보지 않는 것이 철칙이다.", "산 아래 소문을 가장 먼저 듣는다.", "마른 양식을 늘 넉넉히 쟁여 둔다."],
  waiter: ["발이 빠르고 그릇을 깨뜨린 적이 없다.", "손님의 말투를 흉내 내는 재주가 있다.", "아침마다 문 걸이를 닦아 끼운다.", "팁 대신 듣는 이야기를 더 좋아한다."],
  pharmacist: ["약저울 다루는 손이 정확하다.", "냄비에 약재를 넣는 순서를 절대 바꾸지 않는다.", "환자를 볼 때는 목소리를 한 톤 낮춘다.", "약재 창고 정리가 취미다."],
  merchant: ["값을 부를 때 앞머리를 한 번 셈한다.", "손님이 물건을 만지게 두고 재촉하지 않는다.", "장부와 동전 꾸러미를 반드시 나눠 묶는다.", "단골 얼굴은 멀리서도 알아본다."],
  smith: ["쇠가 식기 전에 말을 끝내는 편이다.", "품삯보다 망치질 자국 몇 번을 더 본다.", "앞치마 주머니에 못과 숫돌이 함께 들어 있다.", "불을 지필 때는 잡담을 하지 않는다."],
  smith_helper: ["숯가루 묻은 얼굴로 웃는다.", "대장장이의 손짓을 눈으로 세며 따라 한다.", "물지게를 지고도 숨소리가 고르다.", "망치 자루를 손질하는 것이 비는 시간의 일이다."],
  restaurant: ["국물 맛을 볼 때는 늘 국자를 두 번 돈다.", "손님이 남긴 밥그릇을 보고 만족을 느낀다.", "장작을 쌓아 두는 모양이 반듯하다.", "단골의 입맛을 정확히 기억한다."],
  tea_host: ["찻잎을 올리는 손길이 조용하다.", "물이 끓는 소리만 들어도 불을 줄인다.", "찻잔을 놓을 때 소리가 나지 않는다.", "손님의 표정을 보고 차의 진하기를 바꾼다."],
  station: ["마구간 냄새에도 눈 하나 깜짝 안 한다.", "역참 표지를 매일 닦는다.", "말발굽을 들어 보는 버릇이 있다.", "장부의 숫자를 두 번 확인한다."],
  beggar: ["웃을 때 앞니가 하나 빠져 있다.", "소식값을 받을 때도 너스레를 떤다.", "너덜너덜한 소매 안쪽이 의외로 깨끗하다.", "강호 인명을 줄줄이 외운다."],
  resident: ["집 앞 우물가의 소식을 제일 먼저 안다.", "산행객에게 찻물을 내주기를 좋아한다.", "장날이면 좌판을 챙겨 나간다.", "아이들의 이름을 다 부를 수 있다.", "해 지면 처마에 등불을 밝힌다."],
  guest: ["남의 이야기를 듣는 것을 좋아한다.", "여행 보따리를 베고 잔다.", "어느 고을 소식이든 하나쯤은 꺼내 놓는다.", "길에서 만난 사람의 이삿짐을 들어 준다."],
  porter: ["어깨에 멘 자루가 넘어져도 등이 굽지 않는다.", "산길의 돌계단 개수를 정확히 센다.", "땀을 닦을 때도 보따리를 놓지 않는다.", "한 번 맡은 짐은 반드시 약속한 날에 닿게 한다."],
  herbalist: ["뿌리를 캘 때 흙을 조심히 털어 낸다.", "이끼 낀 바위를 유난히 잘 찾는다.", "약초 이름을 부르는 소리가 작다.", "산에서 내려오면 두 손이 풀 냄새로 가득하다."],
  escort: ["표물 자루를 한 번 만져 보고 출발한다.", "길에서 만난 낯선 무인에게 먼저 인사를 한다.", "검 대신 눈으로 길을 먼저 읽는다.", "표국 깃발을 직접 챙겨 꽂는다."],
  shrine: ["향로의 재를 매일 고르게 편다.", "찾아온 이의 이름을 장부에 적어 둔다.", "처마 풍경 소리를 듣고 날씨를 가늠한다.", "청소는 늘 서쪽부터 시작한다."],
  guest_keeper: ["객방 열쇠를 허리춤에 차고 다닌다.", "이불을 해 진 날은 손수 덮개를 갈아 준다.", "산문 가는 길을 세 번까지 친절히 일러 준다.", "아침 햇살이 드는 방을 먼저 내어 준다."],
  village_patrol: ["밤마다 등불을 들고 장터를 돈다.", "말다툼을 먼저 말로 풀어 본다.", "순찰길의 개 짖는 소리를 다 기억한다.", "낯선 이의 행색을 은근히 살핀다."],
  teacher: ["아이들의 글씨를 손수 고쳐 준다.", "책을 펼치기 전에 창을 먼저 연다.", "수업이 끝나면 아이들의 손을 꼭 한 번 쥐어 준다.", "학당 담장의 낙서를 조용히 지운다."],
  stall: ["값을 부를 때 손가락으로 좌판을 톡톡 친다.", "지나가는 아이에게 한 몫을 쥐여 준다.", "좌판의 물건을 크기순으로 정리한다.", "첫 손님에게 값을 깎아 주는 것이 버릇이다."],
};

function fill(tpl, ctx) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (k in ctx ? ctx[k] : `{${k}}`));
}
// 한국어 조사 자동 선택(을/를·은/는·이/가·과/와·으로/로) — 슬롯 값의 마지막 글자 받침을 본다 (도시 템플릿 전용).
const JOSA_PAIRS = { "을": ["을", "를"], "를": ["을", "를"], "은": ["은", "는"], "는": ["은", "는"], "이": ["이", "가"], "가": ["이", "가"], "과": ["과", "와"], "와": ["과", "와"], "으로": ["으로", "로"], "로": ["으로", "로"] };
function josaFor(val, want) {
  const str = String(val).trim();
  const c = (str[str.length - 1] || "").charCodeAt(0);
  const batchim = (c >= 0xAC00 && c <= 0xD7A3) ? (c - 0xAC00) % 28 : 0;
  if (want === "로" || want === "으로") return (batchim === 0 || batchim === 8) ? "로" : "으로";
  const pair = JOSA_PAIRS[want] || ["", ""];
  return batchim !== 0 ? pair[0] : pair[1];
}
function fillKo(tpl, ctx) {
  return String(tpl)
    .replace(/\{(\w+)\}(으로|로|을|를|은|는|이|가|과|와)/g, (_, k, j) => (k in ctx ? `${ctx[k]}${josaFor(ctx[k], j)}` : `{${k}}${j}`))
    .replace(/\{(\w+)\}/g, (_, k) => (k in ctx ? ctx[k] : `{${k}}`));
}

// ---------- 인연 규칙 ----------
// [a, b, typeA, typeB, note] — 접미사(허브 공통 id 꼬리) 기준. 없으면 건너뛴다.
const REL_SUFFIX_RULES = [
  ["innkeeper", "waiter", "주인", "점소이", "객잔 홀과 주방을 나눠 맡는다"],
  ["innkeeper", "inn_guest", "주인", "손님", "며칠째 객잔에 묵는 나그네를 챙긴다"],
  ["innkeeper", "porter1", "단골", "짐꾼", "역참으로 가는 산행 짐을 맡아 놓는다"],
  ["restaurant", "rest_guest", "주루 주인", "단골", "{dish}를 즐겨 찾는 손님"],
  ["restaurant", "inn_guest", "주루 주인", "단골", "객잔에 묵으며 주루를 찾는 손님"],
  ["restaurant", "traveler1", "주루 주인", "여행객", "먼 길 온 여행객에게 따뜻한 한 상을 낸다"],
  ["tea", "tea_guest", "다루 주인", "차객", "매일 같은 자리에 앉는 차객에게 차를 올린다"],
  ["tea", "inn_guest", "다루 주인", "나그네", "객잔 나그네에게 {tea} 한 잔을 권한다"],
  ["tavern2_host", "inn_guest", "주점 주인", "단골", "청허주점 단골 나그네"],
  ["rest2_host", "tea_guest", "주점 주인", "단골", "다루 차객이 저녁이면 들르는 주점"],
  ["station", "porter1", "역참지기", "짐꾼", "역참 말과 짐을 함께 챙긴다"],
  ["beggar", "waiter", "소문 거래", "소문 거래", "객잔 소식을 푼돈에 사고판다"],
  ["beggar", "innkeeper", "소문 거래", "소문 거래", "객잔에 든 강호 소식을 나눈다"],
  ["pharmacist", "sect_pharmacist", "약방 주인", "약방", "약초와 환약을 거래한다"],
  ["pharmacist", "herbalist", "약방 주인", "약초 공급", "산에서 캔 약초를 약방에 댄다"],
  ["pharmacist", "stall_herb", "약방 주인", "약초 노점", "좌판의 약초를 사서 약방에 들인다"],
  ["pharmacist", "herb_gatherer", "약방 주인", "약초꾼", "약초를 캐 오면 값을 셈해 준다"],
  ["smith", "smith_helper", "대장장이", "조수", "풀무와 망치를 함께 나눈다"],
  ["smith", "sect_smith", "대장장이", "병기 거래", "문파의 철기 주문을 나눠 맡는다"],
  ["smith", "forge_helper", "대장장이", "단조 조수", "문파 단조장의 일을 함께 돕는다"],
  ["smith_helper", "smith_helper2", "조수", "동료", "같은 풀무 앞에서 망치질을 익힌다"],
  ["bookseller", "resident4", "서점 주인", "단골", "서책을 사러 오는 단골"],
  ["clothier", "resident5", "포목 주인", "단골", "바느질 거리와 옷감을 나눈다"],
  ["clothier", "resident2", "포목 주인", "단골", "계절 옷감을 맞추러 오는 단골"],
  ["grocer", "porter1", "잡화 주인", "짐꾼", "산행 물품을 짐꾼에게 맡긴다"],
  ["shrine_keeper", "resident1", "사당 지기", "동네 사람", "사당 향을 함께 챙긴다"],
  ["shrine_keeper", "resident3", "사당 지기", "동네 사람", "마을 제사 날을 함께 준비한다"],
  ["village_patrol", "resident3", "마을 순찰", "동네 사람", "마을 어귀의 일을 함께 살핀다"],
  ["village_patrol", "guard1", "마을 순찰", "산문지기", "마을과 산문을 오가는 이를 함께 살핀다"],
  ["escort_master", "station", "표두", "역참지기", "표행 마차와 말을 함께 챙긴다"],
  ["escort_master", "innkeeper", "표두", "객잔 주인", "표행길에 나서기 전 들러 길을 묻는다"],
  ["guard1", "guard2", "교대", "교대", "산문 초소를 번갈아 지킨다"],
  ["inner_guard", "inner_guard2", "교대", "교대", "내문 출입을 번갈아 막는다"],
  ["guard1", "inner_guard", "바깥문", "안문", "산문과 내문 사이를 오가는 이를 살핀다"],
  ["host", "cook", "접빈", "반당지기", "손님 접대를 함께 꾸린다"],
  ["host", "guard1", "접빈", "산문지기", "산문으로 온 손님을 넘겨받는다"],
  ["sect_master", "chief_disciple", "장문인", "수제자", "아침마다 문파의 일과를 함께 살핀다"],
  ["sect_master", "elder", "장문인", "장로", "문파의 큰일을 함께 의논한다"],
  ["elder", "chief_disciple", "장로", "수제자", "장로원의 가르침을 수제자가 이어받는다"],
  ["chief_disciple", "npc1", "수제자", "사형", "연무 터의 제자들을 함께 이끈다"],
  ["npc1", "arena_spar", "사형", "수련생", "연무 터에서 초식을 짝지어 익힌다"],
  ["npc1", "arena_spar1", "사형", "수련생", "연무 터에서 초식을 짝지어 익힌다"],
  ["npc1", "t1_spar1", "사형", "연무 제자", "비검 연무를 짝지어 겨룬다"],
  ["npc1", "taegeuk_spar", "사형", "수련생", "태극권 짝 연무를 함께한다"],
  ["npc1", "arena_spar2", "사형", "수련생", "연무 터에서 초식을 짝지어 익힌다"],
  ["arena_spar1", "arena_spar2", "동기", "동기", "연무 터에서 같은 시각에 기본기를 닦는다"],
  ["librarian", "sutra_copy", "장서각지기", "필사생", "장서각의 필사를 함께한다"],
  ["librarian", "taehwa_copy", "장서각지기", "필사 도사", "옛 서책을 옮겨 적는 일을 돕는다"],
  ["librarian", "seogak_keeper", "장서각지기", "서각 지기", "창해서각의 서책을 함께 관리한다"],
  ["sect_pharmacist", "pharm_boy", "약방", "약동", "약방의 약 달이는 일을 가르친다"],
  ["sect_pharmacist", "pharm_medic", "약방", "약동", "영약 달이는 불을 함께 본다"],
  ["sect_pharmacist", "physic_boy", "약방", "약동", "약왕당의 약 달이는 일을 가르친다"],
  ["sect_pharmacist", "sect_smith", "약방", "대장장이", "약방과 대장간의 물자를 주고받는다"],
  ["sect_smith", "forge_helper", "대장장이", "단조 조수", "병기방 풀무를 함께 부친다"],
  ["sect_smith", "smith_helper2", "대장장이", "명검방 조수", "명검을 벼리는 불을 함께 본다"],
  ["sect_smith", "smith_assist", "대장장이", "은침방 조수", "은침과 바늘을 함께 벼린다"],
  ["resident1", "resident2", "이웃", "이웃", "우물가에서 마주 보며 산다"],
  ["resident3", "resident4", "이웃", "이웃", "장터에서 좌판을 나란히 편다"],
  ["resident5", "resident6", "이웃", "이웃", "담 하나를 사이에 두고 산다"],
  ["stall_tteok", "resident6", "노점 상인", "단골", "장이 서는 날이면 먼저 들르는 단골"],
  ["stall_fruit", "resident2", "노점 상인", "단골", "제철 과일을 늘 사 가는 단골"],
  ["stall_tea", "traveler1", "차 노점", "여행객", "길 오르기 전 차 한 잔을 들고 가는 여행객"],
  ["stall_herb", "herbalist", "약초 노점", "약초꾼", "캔 약초를 좌판에 올려 준다"],
  ["guest_keeper", "inn_guest", "객사 지기", "나그네", "객사 방을 잡아 주고 산문 길을 일러 준다"],
  ["path_jeong_keeper", "path_tea_owner", "쉼터", "차정 주인", "산길 쉼터에서 차 한 잔을 나눈다"],
  ["path_tea_owner", "guard1", "차정 주인", "산문지기", "산문 앞 초소에 따뜻한 차를 보낸다"],
  ["herbalist", "stall_herb", "약초꾼", "약초 노점", "캔 약초를 좌판에 나눠 놓는다"],
  ["herbalist", "sect_pharmacist", "약초꾼", "약방", "문파 약방에 산 약초를 들인다"],
  ["traveler1", "inn_guest", "여행객", "나그네", "같은 객잔에서 하룻밤을 나눈 동행"],
  ["traveler1", "shrine_keeper", "여행객", "사당 지기", "산문 앞 사당에서 향을 함께 올린다"],
];

// 허브별 추가 인연 (id 접미사, 문파 고증)
const REL_HUB_RULES = {
  wudang: [
    ["taegeuk_master", "taegeuk_student", "법사", "검수련생", "태극검의 첫 식을 손잡이로 잡아 준다"],
    ["lecture_master", "disciple2", "강사", "도사", "도덕당에서 경전의 글을 함께 풀어 읽는다"],
    ["taegeuk_master", "taegeuk_spar", "법사", "수련생", "태극권 짝 연무의 호흡을 지도한다"],
    ["yeondan_master", "sect_pharmacist", "연단방 도사", "약방 도사", "연단로의 환약 처방을 함께 짠다"],
    ["oryong_master", "oryong_keeper", "오룡도관 도사", "오룡경각 지기", "오룡봉의 경각과 도관을 함께 지킨다"],
    ["taecheong_dosa", "danbang_master", "태청전 노도사", "단방 도사", "태청전 단약의 불을 함께 본다"],
    ["herb_dosa", "sect_pharmacist", "약초 도사", "약방 도사", "오룡봉에서 캔 약초를 약방에 댄다"],
    ["jinmu_keeper", "jinmu_store", "향도", "지기", "진무전의 향과 제기를 함께 챙긴다"],
    ["okheo_dosa", "hyuncheon_elder", "옥허궁 도동", "현천당 장로", "옥허궁의 청소와 경전을 함께 맡는다"],
    ["tw_walker", "tw_herb", "산책 도사", "약초 도사", "오룡봉 산책길에서 약초를 함께 살핀다"],
    ["yeongbu_keeper", "sect_smith", "영부창고 지기", "대장간 도사", "영부와 철기를 창고에서 함께 나눈다"],
  ],
  huashan: [
    ["train_master", "train_disciple", "연무당 사범", "연무 제자", "비검 기본 초식을 짝지어 가르친다"],
    ["bigeom_master", "bigeom_keeper", "비검당 사범", "수호 제자", "비검정의 검을 함께 지킨다"],
    ["train_master", "npc1", "연무당 사범", "연무장 사형", "연무당의 일과를 함께 살핀다"],
    ["maehwa_keeper", "won_keeper", "매화당 지기", "매화원 정원지기", "매화 시드는 날을 함께 본다"],
    ["chong_keeper", "geomje_keeper", "검총 지기", "검제각 지기", "검총의 이름난 검을 함께 관리한다"],
    ["yeonhwa_pharm", "pharm_medic", "약방 주인", "영약방 약동", "영약 달이는 불을 함께 본다"],
    ["cheongsong_res", "sutra_copy", "노제자", "필사생", "옥녀각의 오래된 필사를 함께 읽는다"],
    ["daseon_owner", "tea_guest", "다선정 주인", "차객", "다선정의 차 향을 함께 나눈다"],
    ["jaha_keeper", "librarian", "창고지기", "장서각지기", "자하각의 창고와 장서를 함께 든다"],
  ],
  emei: [
    ["dharma_master", "discipline", "설법당 법사", "계율원 제자", "설법과 계율을 함께 가르친다"],
    ["law_master", "discipline", "집법당 사범", "계율원 제자", "집법당의 규율을 함께 살핀다"],
    ["zen_master", "zen_elder", "선정당 스님", "선당 노수", "선정의 호흡을 함께 가르친다"],
    ["zen_elder", "disciple_amja", "선당 노수", "제자암자 제자", "새벽 선정의 시각을 함께 지킨다"],
    ["law_master", "chief_disciple", "사범", "수제자", "문중 규율을 수제자와 함께 살핀다"],
    ["geumjeong_keeper", "jeong_keeper", "금정각 지기", "향도", "금정의 향과 공양물을 함께 챙긴다"],
    ["sect_smith", "smith_assist", "은침방 제자", "은침방 조수", "은침과 바늘을 함께 벼린다"],
    ["core_pharm", "physic_boy", "약방 주인", "약왕당 약동", "약왕당의 약 달이는 일을 가르친다"],
    ["sutra_copy", "librarian", "필사생", "장서각지기", "만년장경각의 필사를 돕는다"],
    ["nun_elder", "outer_dorm", "여승방 사태", "승방 제자", "여승방의 바느질과 염불을 함께한다"],
  ],
  kunlun: [
    ["drill_master", "arena_spar1", "풍설연무당 사범", "연무 제자", "풍설 연무의 초식을 짝지어 가르친다"],
    ["drill_master", "arena_spar2", "풍설연무당 사범", "연무 제자", "빙하검의 기본 동작을 함께 잡는다"],
    ["okgyeong_dosa", "hanok_res", "옥경당 도사", "거처 제자", "옥경당의 경전을 함께 읽는다"],
    ["bingsim_keeper", "sutra_copy", "서재 지기", "필사생", "빙심서재의 필사를 함께한다"],
    ["sect_pharm", "pharm_boy", "약방 제자", "약동", "설삼 약 달이는 불을 함께 본다"],
    ["gungryang_keeper", "rest_guest", "군량창고 지기", "반당 손님", "화덕당의 군량을 함께 살핀다"],
    ["bingsung_keeper", "cheonghyeon_keeper", "향도", "향도", "빙성정과 북풍정의 향을 함께 챙긴다"],
    ["designated_placeholder", "designated_placeholder2", "빈칸", "빈칸", "빈칸"],
  ],
  qingcheng: [
    ["songpung_master", "arena_spar1", "송풍당 도사", "수련생", "송풍검의 첫 식을 짝지어 가르친다"],
    ["mugwan_master", "arena_spar2", "무관 사범", "수련생", "무관의 연무를 함께 잡아 준다"],
    ["pure_master", "zen_res", "청정당 도사", "선당 도사", "청정당의 좌선을 함께 지도한다"],
    ["core_elder", "core_elder_disciple", "노도사", "용정 제자", "장로원의 가르침을 함께한다"],
    ["core_pharm", "pharm_boy", "약방 도사", "약동", "청초약방의 약 달이는 불을 본다"],
    ["cheongpung_keeper", "dajeong_owner", "향도", "다정 주인", "청풍정의 향과 차를 함께 챙긴다"],
    ["songun_keeper", "core_disc", "거처 지기", "제자숙소 제자", "송운거처의 방을 함께 살핀다"],
    ["k_patrol", "k_spar", "순찰 도사", "수련생", "상청궁의 문과 연무를 함께 지킨다"],
  ],
  kongtong: [
    ["drill_master", "arena_spar1", "연무당 사범", "수련생", "칠상권의 첫 식을 짝지어 가르친다"],
    ["law_master", "discipline", "집법당 사범", "계율원 제자", "집법당의 규율을 함께 살핀다"],
    ["core_drill", "core_arena", "수련방 사범", "칠상연무당 도사", "수련방과 연무당의 일과를 함께한다"],
    ["core_drill", "arena_spar2", "수련방 사범", "수련생", "칠상권의 호흡을 짝지어 맞춘다"],
    ["assembly_clerk", "store_keeper", "집회정 집사", "창고 지기", "문중의 장부와 물자를 함께 살핀다"],
    ["herb_keeper", "sect_pharmacist", "약초창 지기", "약방 도사", "약초창의 약초를 약방에 댄다"],
    ["core_pharm", "pharm_boy", "약방 도사", "약동", "단약 달이는 불을 함께 본다"],
    ["k_patrol", "k_spar", "순찰 도사", "수련생", "복마전의 문과 연무를 함께 지킨다"],
    ["core_dorm", "core_dorm2", "승방 도사", "수련숙소 도사", "수련 뒤 숙소의 일과를 함께한다"],
  ],
  diancang: [
    ["tw_drill", "arena_spar", "무관 사범", "수련생", "운해검의 첫 식을 짝지어 가르친다"],
    ["law_master", "discipline", "검율당 사범", "계율원 제자", "검율당의 규율을 함께 살핀다"],
    ["jipbeop_master", "chief_disciple", "집법당 사범", "수제자", "집법당의 일과를 수제자와 함께한다"],
    ["tw_elder", "tw_dorm", "운해 장로", "창산승방 제자", "창산승방의 일과를 함께 살핀다"],
    ["herbstore_keeper", "herb_gatherer", "약초창 지기", "창산 약초꾼", "창산 약초를 창고에 들인다"],
    ["boatyard_keeper", "pyogak_keeper", "선창 지기", "표각 지기", "이해의 배와 표물을 함께 챙긴다"],
    ["changhae_tea", "k_guard", "다정 주인", "수문 제자", "창해전 수문에 따뜻한 차를 보낸다"],
    ["sect_smith", "forge_helper", "대장간 제자", "대장간 조수", "운해검의 자루를 함께 다듬는다"],
    ["core_elder", "law_master", "노수", "사범", "장로원과 검율당의 가르침을 함께한다"],
  ],
};

// ---------- 이름 생성 ----------
const NAME_BLOCK = new Set([
  "화학", "화단", "수학", "문학", "과학", "역사", "철학", "음악", "미술", "체육", "경제", "정치", "사회", "교통", "신문", "방송", "전화",
  "학교", "교실", "시장", "병원", "은행", "경찰", "군사", "법률", "회사", "사장", "부장", "과장", "차장", "회장", "총장", "원장",
  "도시", "공원", "농원", "감기", "약국", "기차", "비행", "우산", "가방", "구두", "양복", "넥타이", "라디오", "텔레비전", "컴퓨터",
  "인터넷", "영화", "가수", "배우", "모델", "선수", "감독", "코치", "의사", "간호", "교사", "학생", "교수", "연구", "실험", "발명",
]);
function blockedName(n) {
  // 성을 뺀 이름 부분이 현대어와 겹치면 피한다 (예: 성+화학 → 화학)
  for (let cut = 1; cut < n.length; cut++) {
    const given = n.slice(cut);
    if (given.length >= 2 && NAME_BLOCK.has(given)) return true;
  }
  return NAME_BLOCK.has(n);
}
function makeNamePools() {
  const shaolin = JSON.parse(readFileSync(SHAOLIN_PATH, "utf8")).profiles;
  const used = new Set(shaolin.map((p) => p.name));
  return {
    used,
    fullName(rng, gender) {
      const sy = gender === "f" ? FEMALE_SYL : MALE_SYL;
      for (let k = 0; k < 4000; k++) {
        const s = SURNAMES[Math.floor(rng() * SURNAMES.length) % SURNAMES.length];
        const a = sy[Math.floor(rng() * sy.length) % sy.length];
        let b = sy[Math.floor(rng() * sy.length) % sy.length];
        if (a === b) b = sy[(sy.indexOf(b) + 7) % sy.length];
        const n = s + a + b;
        if (n.length < 2 || n.length > 4) continue;
        if (used.has(n) || blockedName(n)) continue;
        used.add(n);
        return n;
      }
      throw new Error("이름 풀 소진");
    },
    daoName(rng) {
      for (let k = 0; k < 4000; k++) {
        const a = DAO_PREFIX[Math.floor(rng() * DAO_PREFIX.length) % DAO_PREFIX.length];
        let b = DAO_SUFFIX[Math.floor(rng() * DAO_SUFFIX.length) % DAO_SUFFIX.length];
        if (a === b) b = DAO_SUFFIX[(DAO_SUFFIX.indexOf(b) + 11) % DAO_SUFFIX.length];
        const n = a + b;
        if (used.has(n) || blockedName(n)) continue;
        used.add(n);
        return n;
      }
      throw new Error("도호 풀 소진");
    },
    // 도시: 성을 지정해 짓는다 (예: "김씨" → 김○○) — 성 풀에 없는 김·오 등도 그대로 쓴다
    fullNameWithSurname(rng, gender, surname) {
      const sy = gender === "f" ? FEMALE_SYL : MALE_SYL;
      for (let k = 0; k < 4000; k++) {
        const a = sy[Math.floor(rng() * sy.length) % sy.length];
        let b = sy[Math.floor(rng() * sy.length) % sy.length];
        if (a === b) b = sy[(sy.indexOf(b) + 7) % sy.length];
        const n = surname + a + b;
        if (n.length < 2 || n.length > 4) continue;
        if (used.has(n) || blockedName(n)) continue;
        used.add(n);
        return n;
      }
      throw new Error("이름 풀 소진(성 지정)");
    },
    // 도시 기녀: 성 없이 두 글자 예명 (예: 소연·월랑)
    courtesanName(rng) {
      for (let k = 0; k < 4000; k++) {
        const a = FEMALE_SYL[Math.floor(rng() * FEMALE_SYL.length) % FEMALE_SYL.length];
        let b = FEMALE_SYL[Math.floor(rng() * FEMALE_SYL.length) % FEMALE_SYL.length];
        if (a === b) b = FEMALE_SYL[(FEMALE_SYL.indexOf(b) + 9) % FEMALE_SYL.length];
        const n = a + b;
        if (used.has(n) || blockedName(n)) continue;
        used.add(n);
        return n;
      }
      throw new Error("예명 풀 소진");
    },
  };
}

function fillCtx(hub, def, rng, pool = "lands", age = 40) {
  const h = HUBS[hub];
  const lms = (pool === "halls" ? h.lands.slice(0, 10) : h.lands).slice();
  const take = () => { const i = Math.floor(rng() * lms.length) % lms.length; return lms.splice(i, 1)[0]; };
  const lm = take(), lm2 = take();
  return {
    sect: h.sect, sectShort: h.sectShort, village: h.village, mountain: h.mountain, region: h.region,
    lm, lm2, art: pick(rng, h.arts), weapon: pick(rng, h.weapons), dish: pick(rng, h.dishes), tea: pick(rng, h.teas),
    herb: pick(rng, h.herbs), cloth: pick(rng, h.cloths),
    num: int(rng, 2, Math.max(3, Math.min(38, age - 15))), tenure: int(rng, 2, Math.max(3, Math.min(30, age - 30))),
  };
}

function main() {
  const layout = JSON.parse(readFileSync(LAYOUT_PATH, "utf8"));
  const pools = makeNamePools();
  const usedBg = new Set();
  mkdirSync(OUT_DIR, { recursive: true });
  const summary = [];
  const BANNED = [/떡집/, /호떡/, /떡\s?노점/, /쌀떡/, /식당/, /서당/, /훈장/, /찻집/, /어물전/, /국밥/, /다방(?!면)/, /술집/, /포졸/, /편의점/, /슈퍼/, /카페(?!인)/, /빵집/, /분식/, /김치/, /된장/, /막걸리/, /원만/, /극기/, /대성/];

  for (const hub of HUB_IDS) {
    const lay = layout.layouts.find((l) => l.id === hub);
    if (!lay) throw new Error(`레이아웃 없음: ${hub}`);
    const defs = lay.npcs;
    const hcfg = HUBS[hub];
    const profiles = [];
    const epithetPool = hcfg.epithets.slice();
    let epithetIdx = 0;
    const info = new Map(); // id -> { member, nun, tier, cat, gender, age }

    // 1차: 분류·이름·나이·성격·능력치·배경
    for (const def of defs) {
      const rng = mulberry32(hashStr(`npc-profile-v1|${hub}|${def.id}`));
      const member = isMember(def);
      const nun = isNun(hub, def, member);
      const tier = tierOf(hub, def, member);
      const cat = member ? tier : layCategory(hub, def);
      const gender = genderFor(hub, def, member, nun, rng);
      const age = ageFor(member ? tier : cat, def, rng);

      // 이름 — 도사·비구니는 도호/법호 2자, 그 외(검객·속인)는 성+이름
      let name;
      if (member && !nun && ["wudang", "kunlun", "qingcheng", "kongtong"].includes(hub)) {
        // 도가 문파: 도사·제자 모두 도호. 단 검객/제자 중 일부는 세속 이름을 쓴다(젊은 제자)
        const daoChance = tier === "service" ? 0.3 : tier === "disciple" ? 0.7 : 1;
        name = rng() < daoChance ? pools.daoName(rng) : pools.fullName(rng, gender);
      } else if (nun) {
        name = pools.daoName(rng);
      } else if (member && hub === "huashan" && tier === "elder") {
        name = rng() < 0.5 ? pools.daoName(rng) : pools.fullName(rng, gender);
      } else if (member && hub === "emei") {
        name = pools.fullName(rng, gender);
      } else if (member && (tier === "master" || tier === "elder") && (hub === "kunlun" || hub === "qingcheng" || hub === "kongtong")) {
        name = pools.daoName(rng);
      } else {
        name = pools.fullName(rng, gender);
      }

      const personality = personalityFor(cat, member, nun, rng);
      let stats;
      if (member) stats = statsFor(tier, rng, def.name, hub);
      else stats = statsFor(cat, rng, def.name, hub);
      const [m, qi, li, me, gr] = stats;
      for (const v of stats) if (!Number.isInteger(v) || v < 0 || v > 100) throw new Error(`${def.id} 능력치 ${v}`);

      // 배경 (중복 회피)
      let bgKey;
      if (member) {
        if (tier === "master") bgKey = "sect_master";
        else if (tier === "service") {
          if (/약동|약방|약초|약초꾼/.test(def.name)) bgKey = "service_med";
          else if (/대장간|검각|단조|조수/.test(def.name)) bgKey = "service_forge";
          else if (/필사/.test(def.name)) bgKey = "service_copy";
          else if (/향도/.test(def.name)) bgKey = "service_incense";
          else if (/반당|소찬|복진관|주방/.test(def.name)) bgKey = "service_kitchen";
          else bgKey = "service_keeper";
        } else bgKey = tier;
        if (bgKey === "disciple") {
          if (/약방|약초/.test(def.name)) bgKey = "service_med";
          else if (/대장간|검각/.test(def.name)) bgKey = "service_forge";
          else if (/필사/.test(def.name)) bgKey = "service_copy";
        }
      } else bgKey = cat;
      const templates = BG[bgKey] || BG.resident;
      const details = BG_DETAIL[bgKey] || BG_DETAIL.resident;
      let background = null;
      const hallPool = member && ["sect_master", "elder", "instructor", "senior", "guard"].includes(tier) ? "halls" : "lands";
      for (let attempt = 0; attempt < 80 && !background; attempt++) {
        const ctx = fillCtx(hub, def, rng, hallPool, age);
        const text = fill(pick(rng, templates), ctx) + " " + fill(pick(rng, details), ctx);
        if (text.length >= 24 && !usedBg.has(text)) { usedBg.add(text); background = text; }
      }
      if (!background) throw new Error(`${def.id} 배경 생성 실패`);

      // 별호 — 고수급(장문인·장로·사범·법사·수제자·사형·내문/산문지기 일부)
      let epithet;
      const getEpithet = () => epithetPool[(epithetIdx++) % epithetPool.length];
      if (member) {
        if (tier === "master" || tier === "elder" || tier === "instructor") epithet = getEpithet();
        else if (tier === "senior") epithet = getEpithet();
      }

      const origin = pick(rng, hcfg.origins);
      const prof = {
        id: def.id, name, title: def.name, gender, age, origin,
        stats: { martial: m, innerQi: qi, lightness: li, medicine: me, grit: gr },
        personality, background,
      };
      if (epithet) prof.epithet = epithet;
      prof.relations = [];
      profiles.push(prof);
      info.set(def.id, { member, nun, tier, cat, gender, age, def });
    }

    // 2차: 인연
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const bySuffix = new Map(defs.map((d) => [suffixOf(d.id), d.id]));
    const addRel = (aId, bId, ta, tb, note) => {
      if (!aId || !bId || aId === bId || !byId.has(aId) || !byId.has(bId)) return false;
      const A = byId.get(aId), B = byId.get(bId);
      if (A.relations.some((r) => r.targetId === bId)) return false;
      const ctx = fillCtx(hub, null, mulberry32(hashStr(`rel|${hub}|${aId}|${bId}`)));
      A.relations.push({ targetId: bId, type: ta, note: fill(note, ctx) });
      B.relations.push({ targetId: aId, type: tb, note: fill(note, ctx) });
      return true;
    };
    for (const [sa, sb, ta, tb, note] of REL_SUFFIX_RULES) addRel(bySuffix.get(sa), bySuffix.get(sb), ta, tb, note);
    for (const [sa, sb, ta, tb, note] of (REL_HUB_RULES[hub] || [])) addRel(bySuffix.get(sa), bySuffix.get(sb), ta, tb, note);

    // 3차: 검증
    const names = profiles.map((p) => p.name);
    if (new Set(names).size !== names.length) throw new Error(`${hub} 이름 중복`);
    if (new Set(profiles.map((p) => p.background)).size !== profiles.length) throw new Error(`${hub} 배경 중복`);
    for (const p of profiles) {
      if (p.name.length < 2 || p.name.length > 4 || /\s/.test(p.name)) throw new Error(`${p.id} 이름 형식 "${p.name}"`);
      if (p.name === p.title) throw new Error(`${p.id} 이름=직함`);
      if (!Number.isInteger(p.age) || p.age < 10 || p.age > 100) throw new Error(`${p.id} 나이 ${p.age}`);
      if (!/^[가-힣]{2,}(?: [가-힣]{2,})?$/.test(p.origin)) throw new Error(`${p.id} 출신 ${p.origin}`);
      for (const r of p.relations) {
        if (!byId.has(r.targetId)) throw new Error(`${p.id} 인연 대상 ${r.targetId}`);
        if (r.targetId === p.id) throw new Error(`${p.id} 자기 참조`);
      }
    }
    const blob = JSON.stringify(profiles);
    for (const re of BANNED) if (re.test(blob)) throw new Error(`${hub} 금지어 ${re}`);

    const out = {
      schemaVersion: 1,
      hubId: hub,
      note: `${hcfg.sect} ${profiles.length}명 NPC 인물 레이어(이름·도호·별호·나이·성별·출신·5축·성격·배경·인연). hub-layouts.json의 id/name/role/job/line은 그대로 두고 뒤에 얹는다. tools/gen-npc-profiles.mjs로 생성.`,
      profiles,
    };
    const json = JSON.stringify(out, null, 0) + "\n";
    writeFileSync(path.join(OUT_DIR, `${hub}.json`), json, "utf8");
    const linked = profiles.filter((p) => p.relations.length).length;
    const rels = profiles.reduce((n, p) => n + p.relations.length, 0) / 2;
    const epi = profiles.filter((p) => p.epithet).length;
    const nuns = profiles.filter((p) => info.get(p.id).nun).length;
    const members = profiles.filter((p) => info.get(p.id).member).length;
    summary.push({ hub, count: profiles.length, members, nuns, linked, rels, epithets: epi, bytes: Buffer.byteLength(json) });
  }

  // ---------- Batch 2: 대도시·강호 마을 12곳 (938명) ----------
  // ---------- Batch 2: 대도시·강호 마을 12곳 (938명) ----------
  for (const hub of CITY_HUB_IDS) {
    const lay = layout.layouts.find((l) => l.id === hub);
    if (!lay) throw new Error(`레이아웃 없음: ${hub}`);
    const defs = lay.npcs;
    const hcfg = CITIES[hub];
    const profiles = [];
    const info = new Map(); // id -> { cat, bg, gender, age, def }
    const epithetPool = hcfg.epithets.slice();
    let epithetIdx = 0;

    // 1차: 분류·이름·나이·성격·능력치·배경
    for (const def of defs) {
      const rng = mulberry32(hashStr(`npc-profile-city-v1|${hub}|${def.id}`));
      const cat = cityCat(hub, def);
      const spec = CITY_SPEC[cat] || CITY_SPEC.resident;
      const gender = cityGender(hub, def, cat, rng);
      const age = cityAge(cat, def, rng);
      const t = String(def.name || "");
      const sectName = citySectOf(t);
      let name;
      if (cat === "sect_visit" && /도사|도인|도장/.test(t)) name = pools.daoName(rng);
      else if (cat === "sect_visit" && sectName === "아미파") name = pools.fullName(rng, "f");
      else if (cat === "monk_visit" || cat === "monk_keeper" || cat === "monk_traveler") name = pools.daoName(rng);
      else if (cat === "gisaeng") name = pools.courtesanName(rng);
      else {
        const sm = t.match(/^([가-힣])씨(?:네|$)/);
        name = sm ? pools.fullNameWithSurname(rng, gender, sm[1]) : pools.fullName(rng, gender);
      }
      const nameOverride = CITY_NAME_OVERRIDE[`${hub}|${def.id}`];
      if (nameOverride) {
        pools.used.delete(name); // 원래 뽑힌 이름은 이 NPC 전용이므로 전역 유일 집합에서 빼고
        name = nameOverride;
        pools.used.add(name);   // 고정한 새 이름을 등록한다(집합 크기 1,946 유지)
      }
      const personality = cityPersonality(cat, def, gender, rng);
      const [m, qi, li, me, gr] = cityStats(cat, def, rng);
      for (const v of [m, qi, li, me, gr]) if (!Number.isInteger(v) || v < 0 || v > 100) throw new Error(`${def.id} 능력치 ${v}`);

      const bgKey = spec.bg;
      let templates = CITY_BG[bgKey] || CITY_BG.resident;
      if (bgKey === "escort") templates = cat === "escort_chief" ? [templates[2], templates[3]] : [templates[0], templates[1]];
      if (bgKey === "gisaeng" && age < 26) templates = templates.slice(0, 3); // 어린 기녀에게 기루 안주인 서술을 쓰지 않는다
      const details = CITY_BG_DETAIL[bgKey] || CITY_BG_DETAIL.resident;
      let background = null;
      for (let attempt = 0; attempt < 160 && !background; attempt++) {
        const ctx = fillCityCtx(hub, rng, def.name, age);
        const text = fillKo(pick(rng, templates), ctx) + " " + fillKo(pick(rng, details), ctx);
        if (text.length >= 24 && !usedBg.has(text)) { usedBg.add(text); background = text; }
      }
      if (!background) throw new Error(`${def.id} 도시 배경 생성 실패`);

      let epithet;
      if (cityEpithetFor(cat, def)) epithet = epithetPool[(epithetIdx++) % epithetPool.length];

      const prof = {
        id: def.id, name, title: def.name, gender, age, origin: pick(rng, hcfg.origins),
        stats: { martial: m, innerQi: qi, lightness: li, medicine: me, grit: gr },
        personality, background,
      };
      if (epithet) prof.epithet = epithet;
      prof.relations = [];
      profiles.push(prof);
      info.set(def.id, { cat, bg: bgKey, gender, age, def });
    }

    // 2차: 인연 (같은 거점 실재 · 양방향)
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const defById = new Map(defs.map((d) => [d.id, d]));
    const catOf = (id) => info.get(id).cat;
    const poolOf = (key) => {
      if (key === "shop") return profiles.filter((p) => (CITY_SPEC[catOf(p.id)] || CITY_SPEC.resident).bg === "shopkeeper");
      return profiles.filter((p) => catOf(p.id) === key);
    };
    const addRel = (aId, bId, ta, tb, note) => {
      if (!aId || !bId || aId === bId || !byId.has(aId) || !byId.has(bId)) return false;
      const A = byId.get(aId), B = byId.get(bId);
      if (A.relations.some((r) => r.targetId === bId)) return false;
      const ctx = fillCityCtx(hub, mulberry32(hashStr(`rel|${hub}|${aId}|${bId}`)), defById.get(aId).name, 40);
      const text = fillKo(note, ctx);
      A.relations.push({ targetId: bId, type: ta, note: text });
      B.relations.push({ targetId: aId, type: tb, note: text });
      return true;
    };
    for (const [ka, kb, ta, tb, note, maxPairs] of CITY_REL_RULES) {
      if (!maxPairs) continue;
      let added = 0;
      const As = poolOf(ka), Bs = poolOf(kb);
      for (const a of As) {
        for (const b of Bs) {
          if (added >= maxPairs) break;
          if (addRel(a.id, b.id, ta, tb, note)) added++;
        }
        if (added >= maxPairs) break;
      }
    }
    // 남은 이웃 연결: 인연이 아직 없는 NPC 는 같은 거점의 다른 이와 이웃으로 잇는다 (최대 4명)
    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i];
      if (p.relations.length) continue;
      let picked = null;
      for (const q of profiles) {
        if (q.id === p.id || q.relations.some((r) => r.targetId === p.id)) continue;
        if (q.relations.length >= 4) continue;
        if (!picked || q.relations.length < picked.relations.length) picked = q;
      }
      if (picked) addRel(p.id, picked.id, "이웃", "이웃", CITY_NEIGHBOR_NOTES[i % CITY_NEIGHBOR_NOTES.length]);
    }

    // 3차: 검증
    const names = profiles.map((p) => p.name);
    if (new Set(names).size !== names.length) throw new Error(`${hub} 이름 중복`);
    if (new Set(profiles.map((p) => p.background)).size !== profiles.length) throw new Error(`${hub} 배경 중복`);
    for (const p of profiles) {
      if (p.name.length < 2 || p.name.length > 4 || /\s/.test(p.name)) throw new Error(`${p.id} 이름 형식 "${p.name}"`);
      if (p.name === p.title) throw new Error(`${p.id} 이름=직함`);
      if (!Number.isInteger(p.age) || p.age < 10 || p.age > 100) throw new Error(`${p.id} 나이 ${p.age}`);
      if (!/^[가-힣]{2,}(?: [가-힣]{2,})?$/.test(p.origin)) throw new Error(`${p.id} 출신 ${p.origin}`);
      for (const r of p.relations) {
        if (!byId.has(r.targetId)) throw new Error(`${p.id} 인연 대상 ${r.targetId}`);
        if (r.targetId === p.id) throw new Error(`${p.id} 자기 참조`);
      }
    }
    const blob = JSON.stringify(profiles);
    for (const re of BANNED) if (re.test(blob)) throw new Error(`${hub} 금지어 ${re}`);

    const out = {
      schemaVersion: 1,
      hubId: hub,
      note: `${hcfg.city} NPC ${profiles.length}명 인물 레이어(이름·별호·나이·성별·출신·5축·성격·배경·인연). hub-layouts.json의 id/name/role/job/line은 그대로 두고 뒤에 얹는다. tools/gen-npc-profiles.mjs로 생성.`,
      profiles,
    };
    const json = JSON.stringify(out, null, 0) + "\n";
    writeFileSync(path.join(OUT_DIR, `${hub}.json`), json, "utf8");
    const linked = profiles.filter((p) => p.relations.length).length;
    const rels = profiles.reduce((n, p) => n + p.relations.length, 0) / 2;
    const epi = profiles.filter((p) => p.epithet).length;
    const cats = {};
    for (const p of profiles) { const c = info.get(p.id).cat; cats[c] = (cats[c] || 0) + 1; }
    summary.push({ hub, city: hcfg.city, count: profiles.length, linked, rels, epithets: epi, bytes: Buffer.byteLength(json), cats });
  }


  // ---------- Batch 3: 사파·마교·개방·새외·접경 9곳 (380명) ----------
  for (const hub of B3_HUB_IDS) {
    const lay = layout.layouts.find((l) => l.id === hub);
    if (!lay) throw new Error(`레이아웃 없음: ${hub}`);
    const defs = lay.npcs;
    const hcfg = B3[hub];
    const profiles = [];
    const info = new Map(); // id -> { cat, gender, age, def }
    const epithetPool = hcfg.epithets.slice();
    let epithetIdx = 0;

    // 1차: 분류·이름·나이·성격·능력치·배경
    for (const def of defs) {
      const rng = mulberry32(hashStr(`npc-profile-b3-v1|${hub}|${def.id}`));
      const cat = b3Cat(hub, def);
      const gender = b3Gender(hub, def, cat, rng);
      const age = b3Age(cat, def, rng);
      const t = String(def.name || "");
      let name;
      if (cat === "gisaeng") name = pools.courtesanName(rng);
      else {
        const sm = t.match(/^([가-힣])씨(?:네|$)/);
        name = sm ? pools.fullNameWithSurname(rng, gender, sm[1]) : pools.fullName(rng, gender);
      }
      const personality = b3Personality(cat, def, gender, rng);
      const [m, qi, li, me, gr] = b3Stats(cat, def, rng);
      for (const v of [m, qi, li, me, gr]) if (!Number.isInteger(v) || v < 0 || v > 100) throw new Error(`${def.id} 능력치 ${v}`);

      const templates = B3_BG[cat] || CITY_BG[B3_CITY_KEY[cat]] || CITY_BG.resident;
      const details = B3_BG_DETAIL[cat] || CITY_BG_DETAIL[B3_CITY_KEY[cat]] || CITY_BG_DETAIL.resident;
      let background = null;
      for (let attempt = 0; attempt < 200 && !background; attempt++) {
        const ctx = fillB3Ctx(hub, rng, def.name, age);
        const text = fillKo(pick(rng, templates), ctx) + " " + fillKo(pick(rng, details), ctx);
        if (text.length >= 24 && !usedBg.has(text)) { usedBg.add(text); background = text; }
      }
      if (!background) throw new Error(`${def.id} 배경 생성 실패`);

      let epithet;
      if (b3EpithetFor(cat)) epithet = epithetPool[(epithetIdx++) % epithetPool.length];

      const prof = {
        id: def.id, name, title: def.name, gender, age, origin: pick(rng, hcfg.origins),
        stats: { martial: m, innerQi: qi, lightness: li, medicine: me, grit: gr },
        personality, background,
      };
      if (epithet) prof.epithet = epithet;
      prof.relations = [];
      profiles.push(prof);
      info.set(def.id, { cat, gender, age, def });
    }

    // 2차: 인연 (같은 거점 실재 · 양방향)
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const defById = new Map(defs.map((d) => [d.id, d]));
    const catOf = (id) => info.get(id).cat;
    const poolOf = (key) => profiles.filter((p) => catOf(p.id) === key);
    const addRel = (aId, bId, ta, tb, note) => {
      if (!aId || !bId || aId === bId || !byId.has(aId) || !byId.has(bId)) return false;
      const A = byId.get(aId), B = byId.get(bId);
      if (A.relations.some((r) => r.targetId === bId)) return false;
      const ctx = fillB3Ctx(hub, mulberry32(hashStr(`rel|${hub}|${aId}|${bId}`)), defById.get(aId).name, 40);
      const text = fillKo(note, ctx);
      A.relations.push({ targetId: bId, type: ta, note: text });
      B.relations.push({ targetId: aId, type: tb, note: text });
      return true;
    };
    for (const [ka, kb, ta, tb, note, maxPairs] of B3_REL_RULES) {
      if (!maxPairs) continue;
      let added = 0;
      const As = poolOf(ka), Bs = poolOf(kb);
      for (const a of As) {
        for (const b of Bs) {
          if (added >= maxPairs) break;
          if (addRel(a.id, b.id, ta, tb, note)) added++;
        }
        if (added >= maxPairs) break;
      }
    }
    // 남은 이웃 연결: 인연이 아직 없는 NPC 는 같은 거점의 다른 이와 이웃으로 잇는다 (최대 4명)
    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i];
      if (p.relations.length) continue;
      let picked = null;
      for (const q of profiles) {
        if (q.id === p.id || q.relations.some((r) => r.targetId === p.id)) continue;
        if (q.relations.length >= 4) continue;
        if (!picked || q.relations.length < picked.relations.length) picked = q;
      }
      if (picked) addRel(p.id, picked.id, "이웃", "이웃", B3_NEIGHBOR_NOTES[i % B3_NEIGHBOR_NOTES.length]);
    }

    // 3차: 검증
    const names = profiles.map((p) => p.name);
    if (new Set(names).size !== names.length) throw new Error(`${hub} 이름 중복`);
    if (new Set(profiles.map((p) => p.background)).size !== profiles.length) throw new Error(`${hub} 배경 중복`);
    for (const p of profiles) {
      if (p.name.length < 2 || p.name.length > 4 || /\s/.test(p.name)) throw new Error(`${p.id} 이름 형식 "${p.name}"`);
      if (p.name === p.title) throw new Error(`${p.id} 이름=직함`);
      if (p.gender !== "m" && p.gender !== "f") throw new Error(`${p.id} 성별 ${p.gender}`);
      if (!Number.isInteger(p.age) || p.age < 10 || p.age > 100) throw new Error(`${p.id} 나이 ${p.age}`);
      if (!/^[가-힣]{2,}(?: [가-힣]{2,})?$/.test(p.origin)) throw new Error(`${p.id} 출신 ${p.origin}`);
      for (const r of p.relations) {
        if (!byId.has(r.targetId)) throw new Error(`${p.id} 인연 대상 ${r.targetId}`);
        if (r.targetId === p.id) throw new Error(`${p.id} 자기 참조`);
      }
    }
    const blob = JSON.stringify(profiles);
    for (const re of BANNED) if (re.test(blob)) throw new Error(`${hub} 금지어 ${re}`);

    const out = {
      schemaVersion: 1,
      hubId: hub,
      note: `${hcfg.city} ${profiles.length}명 NPC 인물 레이어(이름·별호·나이·성별·출신·5축·성격·배경·인연). hub-layouts.json의 id/name/role/job/line은 그대로 두고 뒤에 얹는다. tools/gen-npc-profiles.mjs로 생성.`,
      profiles,
    };
    const json = JSON.stringify(out, null, 0) + "\n";
    writeFileSync(path.join(OUT_DIR, `${hub}.json`), json, "utf8");
    const linked = profiles.filter((p) => p.relations.length).length;
    const rels = profiles.reduce((n, p) => n + p.relations.length, 0) / 2;
    const epi = profiles.filter((p) => p.epithet).length;
    const cats = {};
    for (const p of profiles) { const c = info.get(p.id).cat; cats[c] = (cats[c] || 0) + 1; }
    summary.push({ hub, city: hcfg.city, count: profiles.length, linked, rels, epithets: epi, bytes: Buffer.byteLength(json), cats });
  }

  const total = summary.reduce((n, s) => n + s.count, 0);
  const sectCount = summary.filter((s) => HUB_IDS.includes(s.hub)).reduce((n, s) => n + s.count, 0);
  const cityCount = summary.filter((s) => CITY_HUB_IDS.includes(s.hub)).reduce((n, s) => n + s.count, 0);
  const b3Count = summary.filter((s) => B3_HUB_IDS.includes(s.hub)).reduce((n, s) => n + s.count, 0);
  console.log(JSON.stringify({ total, sectCount, cityCount, b3Count, globalNames: pools.used.size, hubs: summary.map((s) => ({ hub: s.hub, count: s.count, linked: s.linked, epithets: s.epithets, bytes: s.bytes, ...(s.cats ? { cats: s.cats } : {}) })) }, null, 1));
  if (sectCount !== 513) throw new Error(`정파 인원 ${sectCount} ≠ 513`);
  if (cityCount !== 938) throw new Error(`도시 인원 ${cityCount} ≠ 938`);
  if (b3Count !== 380) throw new Error(`Batch 3 인원 ${b3Count} ≠ 380`);
  if (total !== 1831) throw new Error(`전체 인원 ${total} ≠ 1831`);
  if (pools.used.size !== 1946) throw new Error(`전역 고유 이름 ${pools.used.size} ≠ 1946 (소림 115 + 1831)`);
}

main();
