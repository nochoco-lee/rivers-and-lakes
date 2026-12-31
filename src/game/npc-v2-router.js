// npc-v2-router.js — NPC 원형 모델 라우팅 규칙(순수 모듈 · THREE·DOM 없음 · 노드 테스트에서 직접 import)
//
//   · modelForGender(tpl, gender): gender === "f" 이고 여성 원형 모델(tpl.female)이 있으면 npc_female_skinned,
//     그 밖(남성·승려·여성 모델 로드 실패 폴백)은 npc_base_skinned.
//   · hairSlotFor(dna, kind): 머리 스타일 토글 노드 이름.
//       남성 = hair_topknot / hair_loose / hair_bun (민머리 bald → null = 머리 메시 모두 숨김)
//       여성 = hair_bun / hair_loose (+ 메시 없는 빈 노드 hair_nun = 민머리). 여성 모델에는 topknot 메시가 없어 bun 으로 폴백한다.

export function modelForGender(tpl, gender) {
  if (gender === "f" && tpl && tpl.female) return { model: tpl.female, kind: "female" };
  return { model: tpl ? tpl.male : null, kind: "male" };
}

export function hairSlotFor(dna, kind) {
  if (!dna || dna.hair === "bald") return null;
  if (kind === "female") return dna.hair === "loose" ? "hair_loose" : "hair_bun";
  return "hair_" + dna.hair;
}
