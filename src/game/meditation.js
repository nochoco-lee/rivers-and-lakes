// meditation.js — 운기조식 장소 제한 (코어 src/core/meditation.ts 미러, 25번)
import { S } from "./state.js?v=202612293200";
import { currentSectLife } from "./sect-access.js?v=202612293200";
import { affiliation, sectHere } from "./sects.js?v=202612293200";
import { atResidence } from "./player-sect.js?v=202612293200";

export const INN_ROOM_COST = 20;
export const INN_ROOM_DURATION_MIN = 720;
export function meditationDecision(places) {
  const place = places.innRoom ? "객잔 방"
    : places.sectDormitory ? "문파 숙소"
    : places.masterResidence ? "사부 거주 공간"
    : places.magyoDormitory ? "교내 숙소"
    : places.playerSectResidence ? "자기 문파 거처" : null;
  if (place) return { allowed: true, place, guidance: `${place}에서 운기할 수 있다` };
  return { allowed: false, place: null,
    guidance: "운기조식은 객잔 방, 문파 숙소, 사부와 거주하는 공간, 교내 숙소, " +
      "자기 문파 거처에서만 할 수 있다. 길 위에서는 식사나 약으로 회복하자" };
}
export function sanitizeInnRoom(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.hubId !== "string" ||
      typeof raw.untilGameMin !== "number" || !Number.isFinite(raw.untilGameMin))
    return null;
  return { hubId: raw.hubId, untilGameMin: raw.untilGameMin };
}
export const innRoomActive = (room, hubId, gameMin) =>
  !!room && room.hubId === hubId && gameMin < room.untilGameMin;

/** 지금 자리에서 운기할 수 있는가 + 어디라서 가능한가/왜 안 되는가. */
export function meditationHere() {
  const sect = S.wilderness ? null : sectHere();
  const member = !!sect && affiliation().sectId === sect.id;
  const life = S.wilderness ? null : currentSectLife(
    { id: S.locationId, kind: "sect", faction: sect?.faction });
  return meditationDecision({
    innRoom: !S.wilderness && innRoomActive(S.innRoom, S.locationId, S.gameMin),
    // 산악 문파는 산문 안쪽(외곽·핵심) 숙소, 당가·개방처럼 구역이 없는
    // 본거지는 그 거점 자체가 거주 공간이다. 산 아래 마을에서는 불가.
    sectDormitory: member && sect.faction === "jeongpa" &&
      (!life || life.tier !== "public"),
    masterResidence: member && sect.faction === "sapa",
    magyoDormitory: member && sect.faction === "magyo",
    playerSectResidence: atResidence(),
  });
}
