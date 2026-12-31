// directions.js — NPC에게 길 묻기 (코어 src/core/directions.ts 미러 + 게임 연결)
// 거점 안에서 역참 방향을 상시 표시하지 않는다. NPC에게 물어보면 각자
// 성격·직업·구역에 따라 다른 방식으로 알려준다. 답변 후에는 NPC가 가리키는
// 방향 힌트가 잠시만(10초) 화면 가장자리에 뜬다 — 상시 마커가 아니다.
import { hubLayoutOf } from "./data.js?v=202612311740";
import { M, S } from "./state.js?v=202612311740";
import { inferNpcJob } from "./rules.js?v=202612311740";
import { locationById } from "./map.js?v=202612311740";
import { toast } from "./ui.js?v=202612311740";
import { activeCityQuests, currentStageOf } from "./quests.js?v=202612311740";
import { affiliation, gaebangRank } from "./sects.js?v=202612311740";
import { shortDistanceText } from "./distance.js?v=202612311740";

// ---------- 코어 미러 (directions.ts와 같은 알고리즘) ----------
export function bearingName(dx, dz) {
  const names = ["북쪽", "북동쪽", "동쪽", "남동쪽", "남쪽", "남서쪽", "서쪽", "북서쪽"];
  const ang = Math.atan2(dx, -dz);
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  return names[idx];
}
export function coarseBearingName(dx, dz) {
  if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? "동쪽" : "서쪽";
  return dz < 0 ? "북쪽" : "남쪽";
}
export function distPhrase(dist) {
  if (dist < 8) return "바로 코앞";
  if (dist < 25) return "한 골목쯤";
  if (dist < 55) return "두세 골목";
  if (dist < 110) return "한참";
  return "꽤 멀리";
}
function hash01(key) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 8) % 1000) / 1000;
}
const INFORMANT_JOBS = new Set(["informant", "beggar"]);
const LOCAL_EXPERT_JOBS = new Set([
  "waiter", "innkeeper", "station_keeper", "patrol", "officer", "clerk",
  "porter", "escort", "bureau_chief", "ally_master",
]);
export const ZONE_ATMOSPHERE = {
  alley: "붉은 등롱이 줄지어 걸린 골목",
  orthodox: "청백 등이 걸리고 관졸이 오가는 거리",
  border: "사람이 북적이는 시전 거리",
  canal: "운하 물소리가 들리는 나루터 쪽",
  gate: "성문과 마방이 있는 쪽",
  residential: "민가가 조용한 골목",
  office: "관졸이 오가는 거리",
};
export function directionKnowledge(npc, place) {
  const job = npc.job || "";
  const jitter = hash01(`${npc.id}|${place.id}`) * 0.24 - 0.12;
  let base;
  if (INFORMANT_JOBS.has(job) || npc.role === "beggar") base = 0.97;
  else if (LOCAL_EXPERT_JOBS.has(job)) base = 0.9;
  else if (job === "traveler") base = 0.18;
  else if (job === "merchant" || job === "boatman") base = 0.72;
  else if (npc.role === "sapa" || job === "sapa" || job === "gambling_host" || job === "gisaeng")
    base = place.zoneKind === "alley" ? 0.92 : 0.45;
  else if (npc.role === "martial" || npc.role === "hero")
    base = place.zoneKind === "orthodox" ? 0.88 : 0.55;
  else base = 0.55;
  if (npc.zoneKind && place.zoneKind && !INFORMANT_JOBS.has(job))
    base += npc.zoneKind === place.zoneKind ? 0.22 : -0.18;
  const dist = Math.hypot(place.x - npc.x, place.z - npc.z);
  if (dist < 30) base += 0.25;
  else if (dist > 140) base -= 0.12;
  return Math.max(0, Math.min(1, base + jitter));
}
export function directionStyle(npc, place, knowledge) {
  if (knowledge < 0.32) return "unknown";
  if (knowledge < 0.5) return "vague";
  const job = npc.job || "";
  if (INFORMANT_JOBS.has(job) || npc.role === "beggar") return "precise";
  if (["waiter", "innkeeper", "merchant", "boatman", "restaurant_host", "tea_host"].includes(job))
    return "landmark";
  if (npc.role === "sapa" || job === "sapa" || job === "gambling_host" || job === "gisaeng")
    return "atmosphere";
  if (["patrol", "officer", "clerk", "station_keeper", "escort", "porter"].includes(job))
    return "direction";
  return hash01(`${npc.id}|style`) < 0.5 ? "direction" : "landmark";
}
export function directionCost(npc, gaebangRank = -1) {
  // 개방 거지 길값 우대 (코어 directionCost 미러): 정식+ 무료, 외문 1, 외인 2
  if (npc.job === "beggar" || npc.role === "beggar")
    return gaebangRank >= 1 ? 0 : gaebangRank === 0 ? 1 : 2;
  if (npc.job === "informant") return 3;
  return 0;
}
/** 지금 플레이어의 개방 지위를 반영한 길값 (메뉴 라벨·실행 공용). */
export function directionCostForPlayer(npc) {
  return directionCost(npc, gaebangRank(affiliation()));
}
const UNKNOWN_LINES = [
  "글쎄, 이 동네 사람은 아니라서… 객잔 점소이한테 물어보시오.",
  "그건 잘 모르겠소. 개방 거지나 점소이가 빠삭하오.",
  "음, 들어는 봤는데 어디쯤인지는… 다른 사람에게 물어보시오.",
];
export function answerDirections(npc, place, from, landmarks = [], gaebangRank = -1) {
  const dx = place.x - from.x, dz = place.z - from.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  const knowledge = directionKnowledge(npc, place);
  const style = directionStyle(npc, place, knowledge);
  const cost = directionCost(npc, gaebangRank);
  const dir = bearingName(dx, dz);
  const near = landmarks
    .filter((l) => l.id !== place.id && l.name !== place.name)
    .map((l) => ({ l, d: Math.hypot(l.x - place.x, l.z - place.z) }))
    .filter(({ d }) => d <= 48)
    .sort((a, b) => a.d - b.d)[0]?.l;
  const zoneBit = place.zoneName ? `${place.zoneName} 쪽` : null;
  const atmo = place.zoneKind ? ZONE_ATMOSPHERE[place.zoneKind] : null;
  let text;
  switch (style) {
    case "unknown":
      text = UNKNOWN_LINES[Math.floor(hash01(`${npc.id}|${place.id}|u`) * UNKNOWN_LINES.length)];
      return { style, knows: false, text, bearing: null, dist, hint: false, cost: 0 };
    case "vague":
      text = dist < 8
        ? `${place.name}? 바로 이 근처일 텐데…`
        : `${place.name}이라… 아마 ${coarseBearingName(dx, dz)} 어딘가일 거요. 정확히는 모르겠소.`;
      break;
    case "precise":
      text = dist < 8
        ? `${place.name}은 바로 저기요. 코앞이니 금방 찾소.`
        : `${place.name}은 ${dir}으로 ${distPhrase(dist)}, 약 ${shortDistanceText(dist)}쯤이오.` +
          (near ? ` ${near.name} ${near.x <= place.x ? "동쪽" : "서쪽"} 옆이니 간판 보고 가시오.` : "") +
          (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "direction":
      text = dist < 8
        ? `${place.name}은 바로 저기 있소.`
        : `${dir}으로 ${distPhrase(dist)} 가면 ${place.name}이(가) 나오오.` +
          (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "landmark":
      text = dist < 8
        ? `${place.name}? 바로 저기잖소.`
        : near
          ? `${near.name} 아시오? 그 ${bearingName(place.x - near.x, place.z - near.z)} 옆이 ${place.name}이오. 여기서 ${dir}으로 ${distPhrase(dist)} 가면 되오.`
          : `${dir}으로 ${distPhrase(dist)} 가면 ${place.name} 간판이 보이오.` +
            (zoneBit ? ` ${zoneBit}이오.` : "");
      break;
    case "atmosphere":
      text = dist < 8
        ? `${place.name}? 바로 저기요, 저기.`
        : `${atmo ? `${atmo}으로` : `${dir}으로`} 가다 보면 ${place.name}이(가) 나오오. ${dir}으로 ${distPhrase(dist)}쯤이오.`;
      break;
  }
  return { style, knows: true, text, bearing, dist, hint: style !== "vague", cost };
}
const FACILITY_PRIORITY = {
  station: 0, inn: 1, office: 2, pharmacy: 3, smithy: 4, bureau: 5,
  restaurant: 6, tea: 7, shop: 8, pawn: 9, book: 10, shrine: 11,
  martial: 12, gate: 13,
};
export function sortAskablePlaces(places, from, limit = 10) {
  const seen = new Set();
  return places
    .map((p) => ({ p, d: Math.hypot(p.x - from.x, p.z - from.z) }))
    .sort((a, b) =>
      (FACILITY_PRIORITY[a.p.facility || ""] ?? 20) - (FACILITY_PRIORITY[b.p.facility || ""] ?? 20) ||
      a.d - b.d)
    .filter(({ p }) => !seen.has(p.name) && seen.add(p.name))
    .slice(0, limit)
    .map(({ p }) => p);
}

// ---------- 게임 연결 ----------
/** 현재 거점에서 물어볼 수 있는 장소 목록 (이름 있는 건물·문·역참·출구). */
export function askablePlacesHere() {
  if (S.wilderness) return [];
  const loc = locationById(S.locationId);
  const layout = hubLayoutOf(S.locationId);
  const places = [];
  const zoneOf = (x, z) => layout && (layout.zones || []).find((zn) =>
    x >= zn.minX && x <= zn.maxX && z >= zn.minZ && z <= zn.maxZ);
  if (layout) {
    for (const el of layout.elements || []) {
      if (!el.sign || (el.kind !== "hall" && el.kind !== "gate")) continue;
      const zn = zoneOf(el.x, el.z);
      places.push({ id: `place:${el.sign}:${el.x},${el.z}`, name: el.sign,
        x: el.x, z: el.z, facility: el.facility || (el.kind === "gate" ? "gate" : null),
        zoneName: zn?.name || null, zoneKind: zn?.kind || el.zone || null });
    }
  } else {
    // 템플릿 거점: 열린 건물 간판이 곧 장소다
    for (const b of S.openBuildings || []) {
      if (!b.sign) continue;
      places.push({ id: `place:${b.sign}:${b.x},${b.z}`, name: b.sign,
        x: b.x, z: b.z, facility: b.facility || null, zoneName: null, zoneKind: null });
    }
  }
  const tp = (layout && layout.travelPoint) || (loc && loc.travelPoint);
  if (tp) places.push({ id: "place:station", name: "역참·길목", x: tp.x, z: tp.z,
    facility: "station", zoneName: zoneOf(tp.x, tp.z)?.name || null,
    zoneKind: zoneOf(tp.x, tp.z)?.kind || null });
  return places;
}

/** NPC를 길 안내 입력 형태로 (직업 추정·구역 포함). */
export function npcDirectionInfo(n) {
  const layout = hubLayoutOf(S.locationId);
  const zn = layout && (layout.zones || []).find((z) =>
    n.pos.x >= z.minX && n.pos.x <= z.maxX && n.pos.z >= z.minZ && n.pos.z <= z.maxZ);
  return { id: n.id, name: n.name, job: n.job || inferNpcJob(n.name, n.role),
    role: n.role, zoneKind: zn?.kind || n.zoneKind || null, x: n.pos.x, z: n.pos.z };
}

/**
 * 진행 중 퀘스트의 현재 단계 대상을 장소로 변환 (이 거점 안에 있을 때만).
 * talk/defeat 대상 NPC, 수집물 자리. 야외·다른 거점 대상은 null.
 */
export function questTargetPlace() {
  if (S.wilderness) return null;
  // 주이야기 인물(★)이 이 거점에 서 있으면 맨 먼저 물어볼 수 있다.
  // 상시 마커는 두지 않는 설계라, 못 찾으면 길 묻기로 닿게 한다.
  const storyNpcs = S.npcs.filter((x) => x.job === "story" && x.active && !x.dead);
  if (storyNpcs.length) {
    const n = storyNpcs.sort((a, b) =>
      a.pos.distanceTo(S.player.pos) - b.pos.distanceTo(S.player.pos))[0];
    return { id: `story:${n.id}`, name: `${n.name} (주이야기)`,
      x: n.pos.x, z: n.pos.z, facility: null, quest: true };
  }
  for (const { def, prog } of activeCityQuests()) {
    const st = currentStageOf(def, prog);
    if (!st) continue;
    if ((st.type === "talk" || st.type === "defeat") && !st.spawn &&
        (!st.hubId || st.hubId === S.locationId)) {
      const n = S.npcs.find((x) => x.id === st.target && x.active && !x.dead);
      if (n) return { id: `quest:${def.id}`, name: `${n.name} (${def.title})`,
        x: n.pos.x, z: n.pos.z, facility: null, quest: true };
    }
    if (st.type === "collect" && st.spawn?.where === "hub") {
      const c = (S.collectibles || []).find((x) => x.tag === st.target && !x.taken);
      if (c) return { id: `quest:${def.id}`, name: `${st.label || c.label} (${def.title})`,
        x: c.x, z: c.z, facility: null, quest: true };
    }
  }
  // 기존 객잔 의뢰: 보따리 전달 대상
  if (S.quests.delivery) {
    const n = S.npcs.find((x) => x.id === "sapa1" && x.active && !x.dead);
    if (n) return { id: "quest:delivery", name: `${n.name} (보따리 배달)`,
      x: n.pos.x, z: n.pos.z, facility: null, quest: true };
  }
  return null;
}

/**
 * 길 묻기 실행: 답변 토스트 + 잠시 방향 힌트. 정보상은 값을 받는다.
 * 돈이 없으면 대충만 알려준다.
 */
export function askDirections(n, place) {
  const info = npcDirectionInfo(n);
  const places = askablePlacesHere();
  const ans = answerDirections(info, place, S.player.pos, places,
    gaebangRank(affiliation()));
  if (ans.knows && ans.cost > 0) {
    if (S.player.gold < ans.cost) {
      toast(`${n.name}: “길값 ${ans.cost}냥은 주셔야 자세히 알려주지요. ${place.name}은 대충 ${coarseBearingName(place.x - S.player.pos.x, place.z - S.player.pos.z)} 쪽이오.” (금화 부족)`, 4200);
      return ans;
    }
    S.player.gold -= ans.cost;
    toast(`${n.name}: “${ans.text}” (길값 ${ans.cost}냥)`, 5200);
  } else {
    toast(`${n.name}: “${ans.text}”`, 5200);
  }
  if (ans.hint && ans.bearing !== null) {
    // NPC가 손으로 가리킨다: 10초만 방향 힌트 (상시 마커 아님)
    M.directionHint = { x: place.x, z: place.z, name: place.name,
      until: performance.now() + 10000 };
    M.compassLastAt = -1e9; // 나침반 즉시 갱신
  }
  return ans;
}
