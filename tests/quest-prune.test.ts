// 퀘스트 풀 정리: 빈 talk_target 115종 + 밋밋한 대화 5종 + collect_hub 창고·잡일 10종
// 삭제 (260 → 130종, 2027-01-02).
// 대사 없는 대화 심부름·밋밋한 5종·창고 잡일이 다시 섞여 들지 않도록 삭제 기준과 결과 건수를 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const pool = JSON.parse(read("../data/quests.json"));

// collect_hub 창고·잡일 10종 (사용자 확정 추가 삭제)
const DELETED_COLLECT_HUB = [
  "merchant_stock_count", "merchant_grain_moisture_check", "merchant_porcelain_packing",
  "canal_cargo_count", "border_fur_inspect", "resident_roof_tiles", "station_horse_feed",
  "inn_well_bucket", "inn_sign_repair", "tea_cup_replacement",
];

// 삭제된 130종: 빈 talk_target(대사 없음) 115종 + 밋밋한 대화 5종 + collect_hub 10종
const DELETED_IDS = [
  ...DELETED_COLLECT_HUB,
  "inn_wine_delivery", "inn_room_key", "restaurant_banquet", "inn_storyteller_rumor", "merchant_price_check", "merchant_sample",
  "merchant_debt_note", "pharmacy_patient_medicine", "pharmacy_bandage", "smith_blade_sharpen", "smith_scabbard", "office_notice",
  "office_witness", "patrol_lost_child", "guard_gate_roster", "patrol_report", "resident_neighbor", "traveler_letter_read",
  "beggar_meal", "beggar_rumor_check", "resident_meal_delivery", "sect_scripture", "sapa_protection", "gambling_escort",
  "gisaeng_song", "salt_smuggle_trace", "river_boat_escort", "rare_herb_urgent", "night_market_rumor", "lost_sword_scabbard",
  "tea_house_mediation", "sect_liaison_letter", "shrine_incense_errand", "post_station_urgent", "bureau_escort_roster_check", "bureau_cargo_weight_dispute",
  "bureau_river_transfer_receipt", "bureau_false_receipt_trace", "bureau_lame_escort_horse", "bureau_escort_oath_witness", "merchant_silk_dye_sample", "merchant_caravan_credit_rumor",
  "merchant_counterfeit_coin_check", "merchant_tea_price_surge", "merchant_herb_wholesale_bargain", "merchant_shop_sign_dispute", "merchant_apprentice_ledger_fetch", "merchant_jade_auction_rumor",
  "merchant_caravan_guard_hire", "inn_waiter_bounty_clue", "inn_guest_food_poison_scare", "inn_storyteller_missing", "inn_room_dispute_mediation", "inn_guest_letter_owner",
  "inn_drunk_poet_calm", "inn_stable_guest_horse", "inn_bounty_poster_reading", "rumor_bounty_scar_clue", "rumor_sect_patrol_route", "rumor_magyo_border_whisper",
  "rumor_fake_treasure_map", "rumor_missing_heir_rumor", "rumor_poison_well_rumor", "rumor_wanted_alias_clue", "rumor_caravan_ambush_tip", "tea_guest_poem",
  "tea_leaf_mold", "tea_debt_mediation", "tea_bounty_clue", "tea_sect_guest_invite", "pharmacy_fever_child_medicine", "pharmacy_poison_needle_wound",
  "pharmacy_doctor_visit_guide", "pharmacy_fake_medicine_source", "pharmacy_snake_bite_traveler", "pharmacy_sect_elixir_request", "pharmacy_night_emergency_medicine", "sect_disciple_missing_trace",
  "sect_scripture_copy_fetch", "sect_mountain_gate_guest", "sect_rogue_disciple_rumor", "sect_sparring_invitation", "sect_antidote_fetch", "alley_pawn_ticket_fetch",
  "alley_gambling_marker_pass", "alley_watch_signal", "alley_secret_meeting_note", "alley_informant_price_bargain", "alley_gisaeng_letter_fetch", "sapa_toll_receipt_fetch",
  "sapa_blackmarket_sample_show", "sapa_smuggle_boat_night", "sapa_debt_note_pass", "beggar_winter_clothes", "beggar_dog_missing", "beggar_alley_news",
  "beggar_sick_elder", "beggar_bounty_witness", "canal_lock_order", "canal_night_boat_guest", "canal_smuggle_trace", "canal_tea_cargo",
  "border_horse_trade", "border_salt_bargain", "border_guide_hire", "border_magyo_rumor_check", "border_medicine_trade", "station_urgent_horse_swap",
  "station_guest_message", "station_feed_debt", "magyo_antidote_fetch", "magyo_traitor_rumor", "shrine_vow_tablet", "shrine_bell_crack",
  "shrine_pilgrim_missing", "smith_ore", "elder_book", "merchant_check", "beggar_rumor", "border_caravan",
];

// 대사(doneText)가 있어 남긴 talk_target 11종
const KEPT_TALK_TARGET = [
  "inn_jade", "bureau_parcel", "alley_letter", "gambling_debt", "info_war",
  "sect_patrol", "sapa_toll", "border_magyo_order", "border_jeongpa_patrol",
  "front_smuggle", "front_broker",
];

test("퀘스트 풀 정리: 삭제 130종 부재·최종 130종·남은 talk_target 11종 doneText", async () => {
  const { validateQuestTemplates } = await import("../src/core/quests.ts");
  assert.deepEqual(validateQuestTemplates(pool), []);
  assert.equal(pool.templates.length, 130, "최종 130종 (260 - 130)");
  assert.equal(DELETED_IDS.length, 130, "삭제 명세 130종");
  assert.equal(new Set(DELETED_IDS).size, 130, "삭제 목록 중복 0");
  const ids = new Set(pool.templates.map((t: any) => t.id));
  const remaining = DELETED_IDS.filter((id) => ids.has(id));
  assert.deepEqual(remaining, [], `삭제 대상이 풀에 남아 있다: ${remaining.join(",")}`);
  // collect_hub 창고·잡일 10종 부재
  assert.equal(DELETED_COLLECT_HUB.length, 10);
  const collectLeft = DELETED_COLLECT_HUB.filter((id) => ids.has(id));
  assert.deepEqual(collectLeft, [], `삭제한 collect_hub가 남아 있다: ${collectLeft.join(",")}`);

  // 빈 talk_target(대사 없는 대화 심부름) 템플릿이 다시 들어오지 않는다
  const emptyTalk = pool.templates.filter((t: any) => t.stages?.length === 2 &&
    t.stages[0].kind === "talk_target" && t.stages[1].kind === "talk_giver" &&
    !t.stages[0].doneText);
  assert.equal(emptyTalk.length, 0,
    `빈 talk_target: ${emptyTalk.map((t: any) => t.id).join(",")}`);

  // 남은 talk_target은 반드시 대사가 있는 11종뿐이고 전원 doneText가 있다
  const talkTargets = pool.templates.filter((t: any) =>
    t.stages?.some((s: any) => s.kind === "talk_target"));
  assert.deepEqual(talkTargets.map((t: any) => t.id).sort(),
    [...KEPT_TALK_TARGET].sort(), "남은 talk_target 11종");
  for (const t of talkTargets) {
    const st = t.stages.find((s: any) => s.kind === "talk_target");
    assert.ok(typeof st?.doneText === "string" && st.doneText.trim().length > 0,
      `${t.id} talk_target doneText 누락`);
  }
});

test("퀘스트 풀 정리: 내장 QUESTS_EMBEDDED 동기화·삭제 템플릿의 전선 효과·세이브 안전", async () => {
  // fetch 실패 시 쓰는 data.js 내장 폴백도 data/quests.json과 100% 같다
  const dataJs = read("../src/game/data.js");
  const m = dataJs.match(/export const QUESTS_EMBEDDED = (\{.*\});\n\/\/ QUESTS_EMBEDDED_END/);
  assert.ok(m, "QUESTS_EMBEDDED 블록");
  assert.deepEqual(JSON.parse(m![1]), pool, "내장 폴백 동기화");

  // 삭제된 템플릿 id는 전선 효과 없음(미지 템플릿과 같은 null) — 구 세이브 진행 중 의뢰도 안전
  const F = await import("../src/core/frontline.ts");
  assert.equal(F.frontQuestDelta("border_caravan", "nangin"), null);
  assert.equal(F.frontQuestDelta("bureau_cargo_weight_dispute", "nangin"), null);

  // 세이브의 진행 중 의뢰는 def 전체를 품고 있어 템플릿이 사라져도 단계 진행이 그대로 된다
  const { newQuestProgress, advanceQuest } = await import("../src/core/quests.ts");
  const oldDef: any = {
    id: "old_bureau_cargo_weight_dispute_1", templateId: "bureau_cargo_weight_dispute",
    scope: "hub", source: "bureau", title: "화물 무게 다툼", desc: "삭제 전에 수락한 의뢰",
    giver: "wuhan_bureau_1", giverName: "장강표국 국주", originHubId: "wuhan",
    stages: [
      { type: "talk", target: "wuhan_merchant_1", text: "상인에게 이야기를 전하라" },
      { type: "talk", target: "wuhan_bureau_1", text: "표국장에게 보고하라" },
    ],
    reward: { gold: 30, standing: 0, credit: 0, gratitude: 5, grudge: 0, reason: "화물 무게 다툼을 풀어 줌" },
  };
  const prog = newQuestProgress(oldDef, 0);
  assert.equal(advanceQuest(oldDef, prog, { type: "talk", target: "wuhan_merchant_1" }), "advanced");
  assert.equal(advanceQuest(oldDef, prog, { type: "talk", target: "wuhan_bureau_1" }), "completed");
  assert.equal(prog.state, "done");
});
