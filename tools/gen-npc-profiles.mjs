#!/usr/bin/env node
// tools/gen-npc-profiles.mjs — 정파 7개 거점(무당·화산·아미·곤륜·청성·공동·점창) NPC 인물 프로필 결정적 생성기 (2026-12-31 Batch 1)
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
const SHAOLIN_PATH = path.join(ROOT, "data", "npc-profiles.json");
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

  const total = summary.reduce((n, s) => n + s.count, 0);
  console.log(JSON.stringify({ total, hubs: summary }, null, 1));
  if (total !== 513) throw new Error(`전체 인원 ${total} ≠ 513`);
}

main();
