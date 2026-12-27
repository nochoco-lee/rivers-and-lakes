// 운기조식 장소 제한 (우선순위 25번, docs/game-time.md)
// 운기는 아무 데서나 앉아 하는 회복 버튼이 아니다. 객잔 방·문파 숙소·
// 사부 거주 공간·교내 숙소·자기 문파 거처처럼 몸을 맡길 수 있는 곳에서만
// 가능하다. 야외·길 위 회복은 식사·약이 맡는다.
export interface MeditationPlaces {
  innRoom?: boolean;            // 빌린 객잔 방 (유효 시간 내)
  sectDormitory?: boolean;      // 정파 문파 숙소 (소속원, 산문 안쪽)
  masterResidence?: boolean;    // 사파 사부와 거주하는 공간 (소속 본거지)
  magyoDormitory?: boolean;     // 마교 교내 숙소 (소속 본산·분타)
  playerSectResidence?: boolean; // 자기 문파 거처
}
export interface MeditationDecision {
  allowed: boolean;
  place: string | null;
  guidance: string;
}
export const INN_ROOM_COST = 20;
export const INN_ROOM_DURATION_MIN = 720; // 12시간
export function meditationDecision(places: MeditationPlaces): MeditationDecision {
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
export interface InnRoom { hubId: string; untilGameMin: number; }
export function sanitizeInnRoom(raw: unknown): InnRoom | null {
  const r = raw as Partial<InnRoom> | null;
  if (!r || typeof r !== "object" || typeof r.hubId !== "string" ||
      typeof r.untilGameMin !== "number" || !Number.isFinite(r.untilGameMin))
    return null;
  return { hubId: r.hubId, untilGameMin: r.untilGameMin };
}
export const innRoomActive = (room: InnRoom | null | undefined,
  hubId: string, gameMin: number): boolean =>
  !!room && room.hubId === hubId && gameMin < room.untilGameMin;
