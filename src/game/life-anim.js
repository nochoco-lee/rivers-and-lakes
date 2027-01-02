// life-anim.js — 일상생활(낚시·약초채집) 애니메이션 팩 등록과 상태→클립 매핑.
// 클립 본체: assets/models/anims_life.gltf (낚시 9종 · 약초 3종), 소품: life-props.js.
// 기존 시스템과의 연결 지점:
//   · 낚시(fishing-rules.js) phase: casting/waiting/bite/reeling/caught/snapped/escaped
//   · 약초(herb-gathering.js): 탐색 대기 / 뽑기 성공(lastPick) / 실패
// 게임 본편에서 주인공에게 소품을 붙이는 배선은 아직 없고, anim-test 검수와
// 이후 상태 머신 연동을 위한 등록·매핑만 여기서 제공한다.
import { registerClipPack, hasClipPack } from "./rig.js";

export const LIFE_PACK_NAME = "anims_life";
export const LIFE_PACK_URL = new URL("../../assets/models/anims_life.gltf", import.meta.url).href;

export function registerLifeAnimPack() {
  if (!hasClipPack(LIFE_PACK_NAME)) registerClipPack(LIFE_PACK_NAME, LIFE_PACK_URL);
}

/** 낚시 phase → 생활 클립. tension(장력 0~1)이 높으면 감기, 낮으면 풀기. */
export function fishingClipForPhase(phase, tension = 0.5) {
  switch (phase) {
    case "casting": return { clip: "fish_cast", loop: false, prop: "fishing_rod" };
    case "waiting": return { clip: "fish_idle", loop: true, prop: "fishing_rod" };
    case "bite": return { clip: "fish_bite", loop: false, prop: "fishing_rod" };
    case "reeling":
      return tension < 0.35
        ? { clip: "fish_slack", loop: true, prop: "fishing_rod" }
        : { clip: "fish_reel", loop: true, prop: "fishing_rod" };
    case "caught": return { clip: "fish_catch", loop: false, prop: "fishing_rod" };
    case "hold": return { clip: "fish_hold", loop: true, prop: "caught_fish" };
    case "snapped": return { clip: "fish_fail_snap", loop: false, prop: "fishing_rod" };
    case "escaped": return { clip: "fish_fail_miss", loop: false, prop: "fishing_rod" };
    default: return null;
  }
}

/** 약초 채집 상태 → 생활 클립. */
export function herbClipForState(state) {
  switch (state) {
    case "search": return { clip: "herb_search", loop: true, prop: null };
    case "pull": return { clip: "herb_pull", loop: false, prop: "herb_bundle" };
    case "fail": return { clip: "herb_fail", loop: false, prop: null };
    default: return null;
  }
}
