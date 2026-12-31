// rules.js — 게임 규칙 상수·시간·호칭 (코어 미러)
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { M, S } from "./state.js?v=202612311740";
import { hubLayoutOf, martialArtDefs } from "./data.js?v=202612311740";
import { computePlayerFiveAxes, lightnessJumpProfile } from "./realm.js?v=202612311740";

// ── 플레이어 경공 도약 프로필 (36단계 경지 → 실제 도약·이동 물리) ──────────
// lightnessJumpProfile(경공 축 점수)의 jumpVelScale·moveSpeedScale 을 도약(actions.tryLeap)과
// 지상 이동(sim.step)에 실제로 꿴다. 범인 0..12(점수 ≤12)는 정확히 1.000 → 1일차 체감 그대로.
// · M.realmPreview.axesOverride (?test=1&testLightness=…) 가 있으면 그 값을 쓴다(세이브에 안 남는다).
// · 매 틱 여러 번 불려도 가볍게: 같은 게임 틱(S.tick)·같은 미리보기 안에서는 캐시.
let _lpCache = { tick: -1, key: "", profile: null };
let _axesCache = { tick: -1, key: "", axes: null };
/** 현재 플레이어 5축(무공·내공·경공·의술·담력) 0..100. 같은 틱·같은 미리보기 안에서는 캐시.
 *  내공(innerQi)은 날씨 야외 노출 내성(weather.js weatherExposureDrain)이 읽는다. */
export function currentPlayerAxes() {
  const ov = M.realmPreview && M.realmPreview.axesOverride ? M.realmPreview.axesOverride : null;
  const key = ov
    ? `${ov.martial ?? ""}|${ov.innerQi ?? ""}|${ov.lightness ?? ""}|${ov.medicine ?? ""}|${ov.grit ?? ""}`
    : "";
  if (_axesCache.tick === S.tick && _axesCache.key === key && _axesCache.axes) return _axesCache.axes;
  const axes = computePlayerFiveAxes(S, martialArtDefs(), ov ? { axesOverride: ov } : {});
  _axesCache = { tick: S.tick, key, axes };
  return axes;
}
/** 현재 플레이어의 경공 도약 프로필을 갱신해 돌려준다. (매화장 하늘 기둥에는 경지 잠금이 없다 — 순수 물리)
 *  이 profile 의 jumpVelScale·moveSpeedScale 이 실제 도약(actions.tryLeap)·이동(sim.step)에 꿔진다. */
export function currentLightnessProfile() {
  const axes = currentPlayerAxes();
  const key = String(axes.lightness);
  if (_lpCache.tick === S.tick && _lpCache.key === key && _lpCache.profile) return _lpCache.profile;
  const profile = lightnessJumpProfile(axes.lightness);
  _lpCache = { tick: S.tick, key, profile };
  return profile;
}

export const FIXED_DT = 1 / 30;
export const MOVE_SPEED = 5.5, HERO_SPEED = 4.9;
// 경공 = 대시/질주 (코어 lightness.ts 미러). 도약은 별도 동작.
export const LIGHTNESS_REGEN = 5; // 내공 계열이라 회복은 더디다
export const DASH_SPEED = 16, DASH_DURATION = 0.45, DASH_COST = 18, DASH_COOLDOWN = 0.25;
export const LEAP_VEL = 9.5, DASH_LEAP_VEL = 11.5, WALL_KICK_VEL = 10, WALL_KICK_COST = 8;
export const WATER_RUN_MIN_SPEED = 9;
export const GAME_MIN_PER_DAY = 1440;
export const INVESTIGATION_DAYS = { TABLE_BROKEN: [3, 4], VANDALISM: [3, 5], PICKPOCKET: [3, 6], THEFT: [4, 7], SHOPLIFTING: [4, 7], TRESPASS: [3, 6], EXTORTION: [5, 9], ASSAULT: [6, 10], KILLING: [10, 14] };
export const EVIDENCE_BASE_DAYS = { TABLE_BROKEN: 3, VANDALISM: 4, PICKPOCKET: 4, THEFT: 5, SHOPLIFTING: 5, TRESPASS: 4, EXTORTION: 7, ASSAULT: 7, KILLING: 10 };
export const investigationDays = (crime) => { const [lo, hi] = INVESTIGATION_DAYS[crime]; return lo + Math.random() * (hi - lo); };
export const evidenceDays = (crime, clarity) => EVIDENCE_BASE_DAYS[crime] + clarity * 4;
export function clockOf(gameMin) { // 코어 time.ts clockOf 미러
  const total = Math.max(0, Math.floor(gameMin));
  const day = Math.floor(total / GAME_MIN_PER_DAY) + 1;
  const inDay = total % GAME_MIN_PER_DAY;
  const hour = Math.floor(inDay / 60), minute = inDay % 60;
  const phase = hour >= 5 && hour < 7 ? "새벽" : hour >= 7 && hour < 11 ? "아침" :
    hour >= 11 && hour < 17 ? "낮" : hour >= 17 && hour < 19 ? "황혼" : "밤";
  return { day, hour, minute, phase };
}
export const fmtClock = (gm) => { const c = clockOf(gm);
  return `${c.day}일차 ${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")} ${c.phase}`; };
export const GRAVITY = 18;
export const WITNESS_RANGE = 12, DISGUISE_FACTOR = 0.4;
export const HEAT_THRESHOLDS = [10, 40, 100];
export const CRIME_HEAT = { TABLE_BROKEN: 8, VANDALISM: 10, PICKPOCKET: 12, THEFT: 15, SHOPLIFTING: 16, TRESPASS: 14, EXTORTION: 28, ASSAULT: 30, KILLING: 80 };
export const CRIME_HONOR = { TABLE_BROKEN: 2, VANDALISM: 4, PICKPOCKET: 4, THEFT: 5, SHOPLIFTING: 5, TRESPASS: 5, EXTORTION: 10, ASSAULT: 10, KILLING: 30 };
export const CRIME_STANDING = { TABLE_BROKEN: 6, VANDALISM: 7, PICKPOCKET: 8, THEFT: 12, SHOPLIFTING: 10, TRESPASS: 8, EXTORTION: 16, ASSAULT: 20, KILLING: 45 }; // 코어 동일 (진영 보정 전)
export const CRIME_SEVERITY = { TABLE_BROKEN: 0.25, VANDALISM: 0.3, PICKPOCKET: 0.3, THEFT: 0.4, SHOPLIFTING: 0.35, TRESPASS: 0.35, EXTORTION: 0.6, ASSAULT: 0.6, KILLING: 1 };
export const CRIME_GRUDGE = { TABLE_BROKEN: 10, VANDALISM: 10, PICKPOCKET: 12, THEFT: 10, SHOPLIFTING: 15, TRESPASS: 12, EXTORTION: 30, ASSAULT: 25, KILLING: 60 };
export const IDENTIFY_BASE = { TABLE_BROKEN: 0.25, VANDALISM: 0.35, PICKPOCKET: 0.38, THEFT: 0.4, SHOPLIFTING: 0.42, TRESPASS: 0.45, EXTORTION: 0.6, ASSAULT: 0.55, KILLING: 0.75 };
export const clampStanding = (v) => Math.max(-100, Math.min(100, v));
// 악당 판정 (코어 isVillainNpc 미러): 도적·산적·복수자·먼저 공격한 자·주이야기 살수.
// 이들을 제압하는 것은 악행이 아니라 평판 상승/무변화, 확인 사살도 대폭 완화.
export const VILLAIN_DOWN_BONUS = 4, VILLAIN_EXECUTE_LOSS = 3;
export const isVillain = (n) => !!n && (n.role === "bandit" || n.role === "revenge" ||
  n.aggressor === true || n.job === "story_foe");
export const CRIME_NAME = { TABLE_BROKEN: "객잔 난동", VANDALISM: "기물파손", PICKPOCKET: "소매치기", THEFT: "절도", SHOPLIFTING: "상점 절도", TRESPASS: "무단침입", EXTORTION: "협박·강탈", ASSAULT: "폭행", KILLING: "살인" };
export const RUMOR_RANGE = 4.9, RUMOR_RANGE_BEGGAR = 12.6; // 거점 1.4배 확대 비례 (코어 미러)
export const FACTION_START = { // 코어 state.ts FACTION_START와 동일 (단일 평판 축)
  jeongpa: { standing: 30, credit: 10, x: 0, z: 15.4, name: "정파 제자" },
  sapa:    { standing: 5,  credit: 40, x: 23.1, z: 2.1, name: "사파" },
  magyo:   { standing: -20, credit: 0,  x: -21, z: 15.4, name: "마교" },
  nangin:  { standing: 15, credit: 20, x: 0, z: 21, name: "낭인" },
};
export function titleFor(standing) { // 코어 systems.ts titleForReputation과 동일 구간
  if (standing <= -60) return "대마두";
  if (standing <= -35) return "마두";
  if (standing <= -15) return "악한";
  if (standing >= 90) return "명숙";
  if (standing >= 65) return "대협";
  if (standing >= 45) return "협객";
  if (standing >= 25) return "소협";
  return "무명소졸";
}
// 템플릿 거점 NPC 이름에서 직업 추정 (퀘스트 풀 의뢰인/대상 매칭, 코어 quests.ts 미러 개념)
export function inferNpcJob(name, role) {
  const n = name || "";
  if (/점소이/.test(n)) return "waiter";
  if (/객잔 주인/.test(n)) return "innkeeper";
  if (/표사/.test(n)) return "escort";
  if (/관졸|포쾌|병사/.test(n)) return "officer";
  if (/거지|정보원/.test(n)) return "beggar";
  if (/약/.test(n)) return "pharmacist";
  if (/대장장이/.test(n)) return "smith";
  if (/뱃사공|뱃사람/.test(n)) return "boatman";
  if (/짐꾼/.test(n)) return "porter";
  if (/상인|행수|주인/.test(n)) return "merchant";
  if (/문지기|망보기/.test(n)) return "guard";
  if (/채주|두목|분타주/.test(n)) return "chief";
  // 특수 역할은 주민으로 추정하지 않는다 (도적/복수자가 의뢰인·대상이 되는 것 방지,
  // 협객은 순찰 의뢰를 낼 수 있게 patrol로 본다)
  if (role === "bandit") return "bandit";
  if (role === "revenge") return "revenge";
  if (role === "hero") return "patrol";
  if (role === "martial") return "martial";
  if (role === "sapa") return "sapa";
  if (role === "beggar") return "beggar";
  return "resident";
}
// 구역 성격별 규칙 (코어 hub-layout.ts zoneRule 미러, 2026-12-27 항주 10배 확장)
// 화면에는 구역 성격을 써 붙이지 않는다. 관아 거리(orthodox): 개입 확실·주목도 큼 /
// 홍등가(alley): 개입 절반·주목도 작음 / 시전 거리(border): 중간 개입, 소문 빠름.
export function zoneRule(kind) {
  switch (kind) {
    case "orthodox": return { heroInterventionChance: 1, heatMultiplier: 1.6, rumorSpread: 1.2 };
    case "alley": return { heroInterventionChance: 0.5, heatMultiplier: 0.5, rumorSpread: 0.9 };
    case "border": return { heroInterventionChance: 0.75, heatMultiplier: 1, rumorSpread: 1.5 };
    case "office": return { heroInterventionChance: 1, heatMultiplier: 1.4, rumorSpread: 1.1 };
    case "gate": return { heroInterventionChance: 0.9, heatMultiplier: 1.2, rumorSpread: 1.1 };
    default: return { heroInterventionChance: 0.85, heatMultiplier: 1, rumorSpread: 1 };
  }
}
/** 좌표가 속한 레이아웃 구역 (겹치면 먼저 선언된 구역 우선, 코어 zoneAt 미러). */
export function zoneAtPos(x, z) {
  if (S.wilderness) return null;
  const layout = hubLayoutOf(S.locationId);
  if (!layout || !layout.zones) return null;
  return layout.zones.find((zn) =>
    x >= zn.minX && x <= zn.maxX && z >= zn.minZ && z <= zn.maxZ) || null;
}
export const zoneKindAt = (x, z) => {
  const zn = zoneAtPos(x, z);
  return zn ? zn.kind : null;
};
// 뒷골목 성격: 흑도 전체, 객잔 마을 동쪽, 레이아웃 zones의 alley(홍등가)
export const inAlley = (x, z) => S.locationId === "heukdo" ||
  (S.locationId === "inn_village" && x > 12) ||
  zoneKindAt(x, z) === "alley";

