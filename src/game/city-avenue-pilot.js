// city-avenue-pilot.js — 대도시 대로 생활화 공용 파일럿 공개 진입점 (2027-01-01 1차: 개봉·서안·항주 → 2027-01-02 2차: 소주·성도·양주·금릉 → 3차: 무한·중경·제남)
//
// 실제 구현은 낙양 파일럿에서 테마 주입형으로 확장한 luoyang-pilot.js 에 있다(기존 낙양 파일럿
// 테스트가 그 파일의 소스 계약을 검사하므로 구현은 그대로 두고, 새 도시는 이 공개 이름으로 부른다).
//  · hub-layout.js 는 이 모듈의 buildCityAvenuePilot 으로 1차 3도시(AVENUE_BATCH1_HUBS),
//    2차 4도시(AVENUE_BATCH2_HUBS), 3차 3도시(AVENUE_BATCH3_HUBS)를 옵트인한다.
//  · 낙양은 예전 그대로 buildLuoyangPilot 경로(낙양 테마)를 탄다 — 결과 1픽셀 동일.
//  · 테마 조회: 1차까지는 themeFor(기존 계약), 1·2·3차 전체는 avenueThemeFor.
export { buildCityAvenuePilot, cityAvenueGeometries } from "./luoyang-pilot.js";
export {
  CITY_AVENUE_HUBS, AVENUE_BATCH1_HUBS, AVENUE_BATCH2_HUBS, AVENUE_BATCH3_HUBS, CITY_AVENUE_EXTRA_HUBS,
  CITY_AVENUE_ALL_HUBS, isCityAvenueHub, themeFor, avenueThemeFor, CITY_AVENUE_BATCH2_THEMES,
  CITY_AVENUE_BATCH3_THEMES,
} from "./city-themes.js";
