// actions.js — 행동·비무·행동불능·메뉴·식사·의뢰
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { CRIME_HEAT, CRIME_NAME, CRIME_STANDING, DISGUISE_FACTOR, GAME_MIN_PER_DAY, DASH_COST, DASH_COOLDOWN, DASH_DURATION, LEAP_VEL, DASH_LEAP_VEL, WALL_KICK_COST, WALL_KICK_VEL, VILLAIN_DOWN_BONUS, VILLAIN_EXECUTE_LOSS, WITNESS_RANGE, clampStanding, currentLightnessProfile, fmtClock, isVillain, titleFor } from "./rules.js";
import { GEOGRAPHY, HORSE_RENT_COST, WORLD_LOCATIONS, hubGeo, hubWorldPos, nearestHubs } from "./data.js";
import { GAME_KM_PER_METER, formatLi, kmToLi, shortDistanceText, travelTimePhrase, worldHubKm } from "./distance.js";
import { M, S, checkTitleChange, effMaxHp, isDrunk } from "./state.js";
import { FATIGUE, LIGHTNESS_QI, SLEEP_BUFF, addPlayerFatigue, sleepRestorePlayer, spendQi } from "./vitality-rules.js";
import { colliders, groundHeight, resolveColliders, safeSpawnNear } from "./physics.js";
import { playerMesh, updateSatgat } from "./characters.js";
import { advanceGameTime, locationById, nearTravelPoint, playerWorldPos } from "./map.js";
import { $ } from "./dom.js";
import { showInfoCard, toast } from "./ui.js";
import { addLedger, commitCrime, investigationStage, leaveTrace, npcLine, vindicate } from "./systems.js";
import { onCrimeWitnessed } from "./hostility.js";
import { abandonCityQuest, acceptCityQuest, activeCityQuests, currentStageOf, openCityQuestParcel, questEvent, questsOfferedBy } from "./quests.js";
import { askDirections, askHubDirections, askablePlacesHere, bearingName, directionCostForPlayer, groupAskablePlaces, nearbyHubPlacesHere, npcDirectionInfo, questTargetPlace } from "./directions.js";
import { latestWorldNewsLine, onRoadBanditStruck, publishWorldNews, roadEventMenuOptions, stationCarriageOptions, tryRoadEventObjectInteract } from "./road-events.js";
import { boatMenuOptions, portBoatmanMenuOptions, tryBoatObjectInteract } from "./river.js";
import { applyNpcDecision, decideForNpc } from "./behavior.js";
import { SHOP_NAME, buyFromShop, buyPrice, grantItem, haggleWithShop, itemCount, itemDefById, itemDefs, marketLabel, removeItem, sellPrice, sellToShop, shopBuys, shopContextForNpc, shopStock, stockCount, useConsumable } from "./economy.js";
import { applyMartialGain, attackBonus, currentTechniquePlan, directionFactors, ensureNpcMartialGrowth, gainNpcCombatGrowth, learnFromManual, martialArtDefs, martialState, teacherArtsHere, teacherMenuOptions, trainByAction, trainTechnique, tryLibraryInteract } from "./martial.js";
import { navLineClear } from "./pathfinding.js";
import { npcAvailable, npcOnDuty, npcScheduleDialogue } from "./schedule.js";
import { perksHere, sectMenuOptions } from "./sects.js";
import { currentSectLife, gateMenuOptions, isSectInnerNpc } from "./sect-access.js";
import { deferredRevengeDue, lodgingPlan, nearestRoadsideSeat, roadsideMenuOptions, roadsideSeatOptions } from "./roadside-inn.js";
import { objectJosa, subjectJosa, topicJosa } from "./josa.js";
import { isNearLocalGround } from "./height-rules.js";
import { AUDIO_SFX, playSfx } from "./audio.js";
import { MAGYO_ERRANDS, abandonMagyoErrand, magyoMenuOptions, magyoState, resolveRankDuel } from "./magyo.js";
import { bountyPosterLine, bountyState, bountyTier, crimeMenuOptions, recordWitnessedCrime, tryVandalizeBuilding } from "./crime.js";
import { horsePresent, mountHorse, onPlayerDownedMounted, ownedHorse, stationHorseOptions, tryHorseInteract } from "./horse.js";
import { storyMenuOptions, storyState } from "./story.js";
import { dropLootFromNpc, tryPickupLoot } from "./loot.js";
import { claimDownReward, npcLifeState, recordNpcDeath, retireWanted } from "./npc-life.js";
import { reactWitnessesToDown } from "./witness-reaction.js";
import { announceMartialAwe, onWorldReactionDown, onWorldReactionStrike, worldRumorMenuOptions } from "./world-reactions.js";
import { isArmed, setArmed } from "./armed.js";
import { enterWilderness, relocateToSafeHub } from "./wilderness.js";
import { RECOVER_GRACE_SEC, chooseSafeHub, disperseHostiles, emptyDownRecovery, recordDown, recoveryConsequence } from "./down-recovery.js";
import { playerSectFoundingOptions, playerSectRecruitOptions, tryPlayerSectInteract } from "./player-sect.js";
import { frontCombatResolved, frontInfoLine } from "./frontline.js";
import { INN_ROOM_COST, INN_ROOM_DURATION_MIN, innRoomActive, meditationHere } from "./meditation.js";
import { disperseAnimals, tryHarvestCarcass, tryHitAnimal, tryThrowAtAnimal } from "./wildlife.js";
import { menuAllowed } from "./npc-menus.js";
import { tryIndoorInteract } from "./indoor.js";
import { levyMenuOptions, levySceneMenuOptions } from "./levy.js";
import { tabooAtonementMenuOptions, tabooPurificationMenuOptions, tabooPursuitMenuOptions } from "./taboo-aftermath.js";
import { orgVaultMenuOptions, tryOrgVaultInteract } from "./org-vault.js";
import { infoMenuOptions, infoProviderKind } from "./info-network.js";
import { arenaNpcMenuOptions, resolveArenaChallenge, resolveArenaSpar, tryArenaStationInteract } from "./arena-pilot.js";
import { arenaDuelGate, defensePushTargets, duelStrikeTargets, startDuelPlan } from "./duel-rules.js";
import { courtyardNpcMenuOptions, tryCourtyardStationInteract, tryHerbGameInteract } from "./courtyard-pilot.js";
import { tryFishingInteract, tryFishingAttack, fishingNpcMenuOptions } from "./fishing.js";
import { currentWeather } from "./weather.js";
import { buildProfileGreeting, profileInfoText, profileTitleLine, preloadNpcProfiles } from "./npc-profiles.js";
import { tryPlayerStrikeDummy } from "./mastery-runtime.js";
import { dashMinCost, jumpChargeFactor } from "./movement.js";
import { resolveArtAnim, ensureArtPack, ensureTransitionPack, registerMartialAnimPacks, resolveWeaponBasicClip, ensureWeaponBasicPack, WEAPON_BASIC_CLIPS } from "./martial-anim.js";
import { createBasicAttackCombo, isBareHandClip, nextBasicAttack } from "./basic-attack.js";
import { getClip } from "./rig.js";
import { createHitDispatcher, normalizeClipTiming } from "./hit-dispatch.js";
import { DEFAULT_WEAPON_SLOTS, TRANSITION_TIME_SCALE, createTransitionQueue, planWeaponTransition, requiredWeaponForArt, weaponSlotBlockedMessage } from "./weapon-slots.js";

// ---------- 다단타격 런타임 디스패처 ----------
// 무공 클립 메타(anims_*.gltf extras.clipDefs)의 hits 를 시점별로 발동한다 (hit-dispatch.js).
export const hitDispatcher = createHitDispatcher();
const HIT_SFX_KEYS = new Set(AUDIO_SFX);
/** hit.sfx 가 기존 사운드 키에 맞으면 그 키를, 없으면 "hit" 을 쓴다. */
function pickHitSfx(name) {
  return typeof name === "string" && HIT_SFX_KEYS.has(name) ? name : "hit";
}
/**
 * 초식 클립 재생과 다단타격 시계가 같은 배속을 쓰도록 곱셈으로 합친다.
 * 예) attackSpeedFactor 1.025 × 클립 timeScale 1.2 = 1.23.
 */
export function computeTechniqueTimeScale(p, r) {
  const attack = Number.isFinite(p?.attackSpeedFactor) && p.attackSpeedFactor > 0 ? p.attackSpeedFactor : 1;
  const clip = Number.isFinite(r?.timeScale) && r.timeScale > 0 ? r.timeScale : 1;
  return attack * clip;
}
/**
 * 다단타격 초식의 클립 해석 결과와 클립 메타(hits)를 돌려준다.
 * 팩이 아직 로드되지 않아 폴백(fist_horse_twin)이면 timing === null → 즉시 1방 유지(모션·피해 1:1).
 */
function resolveTechniqueAnim(technique) {
  if (!technique) return null;
  const art = (martialArtDefs() || []).find((a) => a.id === technique.artId) || null;
  if (!art) return null;
  registerMartialAnimPacks();
  const resolved = resolveArtAnim(art);
  const clip = resolved.source === "fallback" ? null : getClip(resolved.clip);
  const timing = clip ? normalizeClipTiming(clip.userData) : null;
  return { art, resolved, clip, timing, timeScale: computeTechniqueTimeScale(S.player, resolved) };
}
/** 테스트·검수용 읽기 전용 접근자: 활성 다단타격 시퀀스 요약 또는 null. */
export function getActiveHitSequence() {
  const seq = hitDispatcher.active;
  if (!seq) return null;
  return {
    artId: seq.artId, clip: seq.clip, timeScale: seq.timeScale,
    elapsed: seq.elapsed, nextIdx: seq.nextIdx, hitCount: seq.hits.length,
    duration: seq.duration, cancelAfter: seq.cancelAfter,
    dodgeCancel: seq.dodgeCancel, superArmor: seq.superArmor,
    canDodgeCancel: hitDispatcher.canDodgeCancel(),
    canActionCancel: hitDispatcher.canActionCancel(),
    hasSuperArmor: hitDispatcher.hasSuperArmor(),
    hits: seq.hits.map((h) => ({ t: h.t, dmgRatio: h.dmgRatio, ratio: h.ratio, dmg: h.dmg, sfx: h.sfx, fx: h.fx })),
    payload: {
      artId: seq.payload?.artId ?? null, artName: seq.payload?.artName ?? null,
      totalDmg: seq.payload?.totalDmg ?? null, splashFactor: seq.payload?.splashFactor ?? null,
      trained: !!seq.payload?.trained, crimeCommitted: !!seq.payload?.crimeCommitted,
      hitLog: (seq.payload?.hitLog || []).map((e) => ({ ...e })),
    },
  };
}
/**
 * 매 프레임 호출: 일시정지·메뉴 중에는 진행하지 않고, 플레이어가 쓰러지면 시퀀스를 강제 취소한다.
 */
export function stepHitDispatch(dt) {
  const p = S.player;
  if (!S.started || S.mapOpen || (S.wilderness && S.wilderness.eventWaiting) || S.menuOpen) return 0;
  if (p.downed) {
    if (hitDispatcher.active) hitDispatcher.cancel({ reason: "downed", force: true });
    return 0;
  }
  return hitDispatcher.step(dt);
}

// ---------- 주무기 2슬롯 + 자동 발도·납도 전환 런타임 (weapon-slots.js) ----------
// 초식이 요구하는 무기가 손에 없거나 다른 무기를 들고 있으면 anims_transition.gltf 의
// draw_hip/stow_hip/draw_back/stow_back 을 1.75배속으로 재생하고, 각 스텝 메타의 swapAt 정점에서
// 정확히 1회 무기를 바꿔 단다. 마지막 스텝이 끝나면 그때 실제 초식을 1회 실행한다.
const weaponTransitionQueue = createTransitionQueue({
  metaForClip: (clipName) => {
    const clip = getClip(clipName);
    const u = clip?.userData;
    if (!u) return null;
    return { swapAt: u.swapAt, duration: Number.isFinite(u.duration) ? u.duration : clip.duration, slot: u.slot };
  },
});
let pendingTechnique = null; // { plan, dirX, dirZ } — 전환 큐가 끝나면 실행할 초식 (전환 중에는 내공·쿨다운 미소모)

/** 전환 스텝 클립들이 레지스트리에 이미 로드돼 있는가 */
function transitionClipsReady(steps) {
  return steps.every((s) => !!s.clip && !!getClip(s.clip));
}
/**
 * 스왑 1회 반영: stow → 수납(drawn=false), draw → 무기 종류 교체 + 발도(drawn=true).
 * armed 와 weaponDrawn 을 항상 같은 값으로 유지한다(거점 무장 단속은 armed 를 본다).
 */
export function applyWeaponSwap(swap) {
  const p = S.player;
  const hero = playerMesh?.playerHero;
  if (!swap || !swap.kind) return false;
  if (swap.kind === "stow") {
    setArmed(false, true);
    p.weaponDrawn = false;
    hero?.setWeaponDrawn?.(false);
    return true;
  }
  if (swap.kind === "draw") {
    if (swap.weapon) {
      p.weapon = swap.weapon;
      hero?.setWeapon?.(swap.weapon);
    }
    setArmed(true, true);
    p.weaponDrawn = true;
    hero?.setWeaponDrawn?.(true);
    return true;
  }
  return false;
}
/** 한 스텝의 전환 클립을 1.75배속으로 재생한다 */
function playTransitionStep(step) {
  const hero = playerMesh?.playerHero;
  if (!hero || !step?.clip) return;
  hero.playClip(step.clip, {
    pack: "anims_transition", fade: 0.08, loop: false,
    timeScale: TRANSITION_TIME_SCALE, clampWhenFinished: true, interruptible: false,
  });
}
/** 전환 큐 시작. 클립이 아직 없으면 false — 호출자는 스왑을 즉시 반영하고 초식을 바로 실행한다. */
function beginWeaponTransition(steps, pending) {
  const hero = playerMesh?.playerHero;
  ensureTransitionPack(); // 첫 호출이면 팩을 백그라운드로 받아 둔다
  if (!hero || !transitionClipsReady(steps)) return false;
  pendingTechnique = pending;
  weaponTransitionQueue.start({ steps, payload: { ...pending } });
  const cur = weaponTransitionQueue.current;
  if (cur) playTransitionStep(cur);
  return weaponTransitionQueue.active;
}
/** 전환 완료 후 실제 초식 1회 실행 — 내공·쿨다운·수련(내공 소모는 executeTechnique 안에서 1회) */
function runPendingTechnique() {
  const pending = pendingTechnique;
  pendingTechnique = null;
  if (!pending) return false;
  const { plan, dirX, dirZ } = pending;
  const p = S.player;
  if (p.downed) return false;
  if (p.qi < plan.cost) {
    toast(`🌀 내공이 부족하다. ${plan.artName} 초식에는 내공 ${plan.cost}이 필요하다 (지금 ${Math.floor(p.qi)}) — 운기조식으로 내공을 채우자`, 3200);
    return false;
  }
  const offensive = ["duel", "area", "hidden"].includes(plan.direction);
  if (offensive && !techniqueTarget(plan)) {
    toast(`${plan.artName} 초식이 닿을 상대가 없다. 내공은 쓰지 않았다`, 2400);
    return false;
  }
  return executeTechnique(plan, dirX, dirZ, { autoSwapped: true });
}
/** 진행 중인 전환(발도·납도)을 취소한다 — 경공 캐스, 쓰러짐 등. 내공·쿨다운은 아직 쓰지 않았으므로 날아가지 않는다. */
export function cancelWeaponTransition() {
  const was = weaponTransitionQueue.cancel();
  pendingTechnique = null;
  if (was) playerMesh?.playerHero?.cancelActionClip?.(); // 전환 클립을 접고 idle 로 복귀
  return was;
}
/** 테스트·검수용 읽기 전용 접근자: 진행 중인 무기 전환 스텝 요약 또는 null */
export function getActiveWeaponTransition() {
  const cur = weaponTransitionQueue.current;
  if (!cur || !weaponTransitionQueue.active) return null;
  return { ...cur, remainingSteps: weaponTransitionQueue.remainingSteps, timeScaleConstant: TRANSITION_TIME_SCALE };
}
/**
 * 매 프레임 호출(main.js). stepHitDispatch 와 같은 일시정지 규칙을 따르고,
 * swapAt 정점에서 스왑 반영, done 에서 대기 중인 초식을 실행한다.
 */
export function stepWeaponTransition(dt) {
  const p = S.player;
  if (!S.started || S.mapOpen || (S.wilderness && S.wilderness.eventWaiting) || S.menuOpen) return 0;
  if (p.downed) { cancelWeaponTransition(); return 0; }
  if (!weaponTransitionQueue.active) return 0;
  const events = weaponTransitionQueue.step(dt);
  let swaps = 0;
  for (const ev of events) {
    if (ev.enter) playTransitionStep(ev.enter);
    else if (ev.swap) { applyWeaponSwap(ev.swap); swaps++; }
    else if (ev.done) runPendingTechnique();
  }
  return swaps;
}

// ---------- 인물 프로필 레이어 (소림 등) 도우미 ----------
// 메뉴 머리말·대사: 실명(직함) · 별호. npcLine 이 특수 반응(문파 경계·악명 등)을
// 돌려주면 그대로 두고, 평소 대사일 때만 성격·배경·시간대·날씨를 섞는다.
function npcCallName(n) {
  return n.profile ? profileTitleLine(n.profile) : n.name;
}
function npcProfileGreeting(n) {
  const base = npcLine(n);
  if (!n.profile || base !== n.line) return base;
  const hour = ((S.gameMin % 1440) + 1440) % 1440 / 60;
  const wx = currentWeather();
  return buildProfileGreeting(n.profile, {
    baseLine: base, hour, weatherKind: wx?.kind || "clear",
    variant: Math.floor(S.gameMin / 7),
  });
}
// ---------- 행동 ----------
export function toggleMeditation() {
  const p = S.player;
  if (p.downed) return;
  if (S.horse.mounted) { toast("말 위에서는 운기조식을 할 수 없다. 말에서 내려 쉬자 (상호작용)"); return; }
  if (!p.meditating) {
    // 장소 제한 (25번): 객잔 방·문파 숙소·사부 거주 공간 등에서만
    const decision = meditationHere();
    if (!decision.allowed) { toast(`🧘 ${decision.guidance}`, 4600); return; }
    p.meditating = true;
    p.guardT = 0; p.guardFactor = 1; // 운기 중에는 방어 초식 가드가 유지되지 않는다
    toast(`🧘 ${decision.place}에서 가부좌를 틀고 운기조식을 시작했다. 체력과 내공이 빠르게 찬다 (운기 중 무방비!)`, 2600);
    return;
  }
  p.meditating = false;
  toast("운기조식을 마쳤다", 2600);
}
// ---------- 숙면 (로드맵 24절) — 객잔 객실 · 사문 숙소에서 푹 자고 피로 풀기 ----------
/**
 * 침상 밖(객잔 주인·점소이 메뉴 / 사문 숙소 메뉴)에서도 같은 숙면을 하게 하는 런타임 헬퍼.
 *  · 길가 객잔 숙박과 같은 규칙(lodgingPlan): 오후 4시~오전 6시 접수, 아침 7시 기상
 *  · 잔여 복수 도래는 기상 후로 미룬다 (습격 없는 밤)
 *  · sleepRestorePlayer(vitality-rules.js): 피로 0 → 상한 100% 복구 · 체력·내공·기력 가득 · 숙면 버프 6게임시간
 */
export function restPlayer(kind = "innRoom") {
  const p = S.player;
  if (!p || p.downed) return false;
  if (S.duel) { toast("비무 중에는 쉴 수 없다."); return false; }
  const hostile = S.npcs.some((n) => n.active && !n.dead && !n.downed &&
    (n.hostileT || 0) > 0 && Math.hypot(n.pos.x - p.pos.x, n.pos.z - p.pos.z) < 20);
  if (hostile) { toast("밖이 소란하다. 싸움이 가라앉은 뒤에 자자.", 3600); return false; }
  const plan = lodgingPlan(S.gameMin);
  if (!plan.ok) { toast(`🛏 ${plan.reason}`, 4200); return false; }
  const where = kind === "sectDorm" ? "사문 숙소" : "객잔 객실";
  p.meditating = false;
  S.horse.mounted = false;
  advanceGameTime(plan.durationMin);
  let deferred = false;
  if (S.revenge && S.revenge.state === "coming") {
    const due = deferredRevengeDue(S.revenge.dueGameMin, plan.wakeGameMin);
    if (due !== null) {
      S.revenge.dueGameMin = due;
      S.revenge.warnGameMin = Math.min(S.revenge.warnGameMin, due - 60);
      deferred = true;
    }
  }
  sleepRestorePlayer(p, S.gameMin);
  toast(`🛏 ${where}에서 푹 잤다. ${fmtClock(S.gameMin)} 기상 — 피로가 풀리고 체력·내공이 가득 찼다` +
    (deferred ? " (복수자는 들어오지 못하고 물러났다…)" : "") +
    ` · 숙면 버프 ${SLEEP_BUFF.minutes / 60}시간 (피로 누적 절반·내공 회복↑)`, 5200);
  checkTitleChange();
  return true;
}
export function hurtPlayer(amount) { // 피격 중앙 처리: 운기 중이면 내상+중단+피해 증폭 (코어 damagePlayer 미러)
  const p = S.player;
  if (p.downed) return; // 쓰러진 몸을 계속 때리지 않는다 (down-recovery.js)
  const guardFactor = p.guardT > 0 ? (p.guardFactor || 1) : 1;
  let dmg = Math.max(1, Math.round(amount * (p.defenseFactor || 1) *
    guardFactor)); // 방어 방향 무공 + 방어 초식 가드
  if (p.meditating) {
    dmg = Math.round(amount * 1.5);
    p.meditating = false;
    p.injuryT = Math.max(p.injuryT, 20);
    toast("💥 운기 중에 습격당했다! 내상을 입었다", 3200);
  }
  // superArmor(긴 초식·절기): HP 감소와 피격음은 그대로, 경직(hurtT)과 모션/시퀀스 중단만 건너뛴다.
  const superArmor = hitDispatcher.hasSuperArmor();
  p.hp -= dmg;
  if (!superArmor) p.hurtT = 0.3;
  addPlayerFatigue(p, FATIGUE.hitTaken, S.gameMin); // 피격도 피로를 쌓는다 (피로 상한 감소)
  playSfx("hurt", Math.min(1.2, 0.5 + dmg / 20));
  if (p.hp <= 0) {
    // 쓰러지면 superArmor 상태여도 다단타격 시퀀스를 즉시 중단한다.
    if (hitDispatcher.active) hitDispatcher.cancel({ reason: "downed", force: true });
    downPlayer();
  }
}
// 경공 = 전방 대시/질주 (점프가 아니다). 방향은 이동 입력이 있으면 그쪽, 없으면 바라보는 쪽.
// 급경사는 대시로 오르고, 물 위는 대시 속도를 유지하는 동안 수면을 밟는다 (sim.js).
// 2026-12-31 (#5068): 누르는 순간 즉시 돌진. 누르고 있으면 기력이 닿는 만큼 최대 지속(DASH_DURATION)까지
// 이어지고, 짧게 떼면 최소 스텝 뒤 끝나며 쓴 만큼만 기력이 든다 (sim.js가 매 틱 비례 소모).
export function tryDash(dirX, dirZ) {
  const p = S.player;
  p.meditating = false;
  if (p.downed || S.horse.mounted) return false;
  if (p.dashT > 0 || p.dashCooldownT > 0) return false;
  const dashCost = Math.max(1, Math.round(DASH_COST * (p.dashCostFactor || 1))); // 경공 무공이 소모를 줄인다
  const minCost = Math.max(1, dashMinCost(dashCost)); // 톡 스텝 한 번의 최소 기력
  if (p.energy < minCost) { toast("경공 에너지가 부족하다"); return false; }
  let dx = dirX, dz = dirZ;
  if (!dx && !dz) { dx = Math.sin(p.yaw); dz = Math.cos(p.yaw); }
  const len = Math.hypot(dx, dz) || 1;
  // 경공/회피 캔슬: 진행 중 다단타격 시퀀스는 dodgeCancel === true 일 때만 취소한다.
  // dodgeCancel === false 인 초식에서는 시퀀스(와 모션)를 보존한 채 대시만 시작한다.
  const activeSeq = hitDispatcher.active;
  const cancelSeqForDodge = !!activeSeq && hitDispatcher.canDodgeCancel();
  if (cancelSeqForDodge) hitDispatcher.cancel({ reason: "dodge" });
  cancelWeaponTransition(); // 진행 중인 무기 전환(발도·납도)도 즉시 취소하고 idle 로 복귀 (내공·쿨다운 미소모)
  p.dashT = DASH_DURATION; // 최대 한계 = 기존 고정 대시 그대로 (더 길어지지 않는다)
  p.dashHold = true;       // 누르는 동안 이어지는 홀드 대시 (기력은 sim에서 틱 비례 소모)
  p.dashSpeedFactor = 1;
  p.dashDirX = dx / len; p.dashDirZ = dz / len;
  p.dashCooldownT = 0;     // 쿨다운은 대시가 끝날 때 DASH_COOLDOWN으로 건다
  p.yaw = Math.atan2(p.dashDirX, p.dashDirZ);
  if (!activeSeq || cancelSeqForDodge) playerMesh?.playerHero?.cancelActionClip?.(); // 경공/회피 캔슬 우선순위 최상위
  trainByAction("dash"); // 경공 수련 (습득한 경공 숙련 상승)
  playSfx("dash");
  return true;
}
// 도약은 경공과 별도 동작. 대시 중 도약하면 더 높이·멀리 뛰고,
// 공중에서 벽 가까이 도약하면 벽을 차고 오른다 (벽차기, 에너지 소모).
// 2026-12-31 (#5068): chargeHoldSec(누른 시간)에 비례하는 모으기 도약 —
// 톡(≤0.12s)은 가법게 낮은 도약(0.50), 0.55s 이상은 1.00 캡 (기존 최대 높이 그대로 → 매화장 61.58m 보존).
export function tryLeap(chargeHoldSec = 0) {
  const p = S.player;
  p.meditating = false;
  p.leapCharging = false; p.leapChargeT = 0;
  if (p.downed || S.horse.mounted) return false;
  const ground = groundHeight(p.pos.x, p.pos.z, p.pos.y);
  if (p.pos.y <= ground + 0.05) { // 지면 도약
    // 경공 경지 배율(realm.js lightnessJumpProfile) — 범인 0..12 는 정확히 1.000 이라 기존 도약 그대로
    const jumpScale = currentLightnessProfile().jumpVelScale;
    const chargeFactor = jumpChargeFactor(chargeHoldSec);
    p.vy = (p.dashT > 0 ? DASH_LEAP_VEL : LEAP_VEL) * jumpScale * chargeFactor;
    if (p.airPeakY == null) p.airPeakY = p.pos.y;
    playSfx("leap");
    return true;
  }
  // 벽차기: 바라보는 쪽 0.9m 안에 발보다 높은 벽이 있으면 차고 오른다
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const px = p.pos.x + fx * 0.9, pz = p.pos.z + fz * 0.9;
  const wall = colliders.some((c) => px >= c.minX && px <= c.maxX &&
    pz >= c.minZ && pz <= c.maxZ && c.top > p.pos.y + 0.55);
  if (!wall) return false;
  if (p.energy < WALL_KICK_COST) { toast("경공 에너지가 부족하다"); return false; }
  p.energy -= WALL_KICK_COST;
  p.qi = spendQi(p.qi, LIGHTNESS_QI.wallKick); // 벽차기도 내공 소량 소모 (내공 0이어도 막지 않는다)
  p.vy = WALL_KICK_VEL;
  // 벽 반대쪽으로 살짝 튕기며 대시 방향을 유지해 벽을 타고 오른다
  if (p.dashT <= 0) {
    p.dashT = 0.22; p.dashSpeedFactor = 1; p.dashHold = false;
    p.dashDirX = fx; p.dashDirZ = fz;
  }
  toast("🧱 벽을 차고 올랐다!", 1200);
  playSfx("leap", 0.9);
  return true;
}
/** 진행 중 수배 의뢰 목표 슬롯은 재배치 교체 대상에서 보호한다. */
function protectedWantedSlotIds() {
  const ids = [];
  for (const q of Object.values(S.cityQuests || {})) {
    if (q?.state !== "active" || !q.def) continue;
    for (const stage of q.def.stages || [])
      if (stage.targetId) ids.push(stage.targetId);
  }
  return ids;
}
/**
 * 현상수배범 은퇴 처리: 그 캐릭터는 다시 일어나지 않고, 이름이 바뀐
 * 새 수배범이 시간이 지난 뒤 다른 거점에 재배치된다 (npc-life.js).
 */
export function retireWantedNpc(n) {
  if (!n || n.job !== "wanted" || n.wantedResolved) return null;
  n.wantedResolved = true;
  const result = retireWanted(npcLifeState(S), n.id, S.gameMin,
    { protectedSlotIds: protectedWantedSlotIds() });
  if (result) {
    const w = hubWorldPos(result.target.hubId) || { x: 0, z: 0 };
    publishWorldNews(
      `${result.from.hubName}의 ${result.retired.display}은(는) 자취를 감췄다. ` +
      `며칠 뒤 ${result.target.hubName} 쪽에 ${result.pending.identity.display}의 수배 전단이 붙는다는 소문이다.`,
      w.x, w.z, 2);
  }
  return result;
}
/** 악당 토벌 평판은 같은 캐릭터에게 생애 한 번만 오른다 (파밍 방지). */
export function awardVillainDown(n) {
  if (!claimDownReward(npcLifeState(S), n, S.gameMin)) {
    toast(`⚔ ${n.name}${topicJosa(n.name)} 이미 토벌한 상대다. 평판은 더 오르지 않는다.`, 3000);
    return false;
  }
  S.player.standing = clampStanding(S.player.standing + VILLAIN_DOWN_BONUS);
  toast(`⚔ 악당 ${n.name} 토벌! 평판 +${VILLAIN_DOWN_BONUS}`, 3200);
  checkTitleChange();
  return true;
}
export function downNpc(n, opts = {}) { // 행동불능: 일반 NPC는 회복, 수배범은 은퇴
  if (!n || n.dead || n.downed) return false;
  n.downed = true; n.downT = 20; n.fleeT = 0; n.hostileT = 0; n.surrendered = false;
  n.poisonT = 0; n.poisonDps = 0; n.poisonSourceArtId = null;
  frontCombatResolved(n, false); // 접경 전투는 전선을 민다 (frontline.js)
  dropLootFromNpc(n); // 생애 한 번만 재화·물건을 떨어뜨린다 (loot.js)
  if (n.mesh?.group) {
    n.mesh.group.rotation.z = Math.PI / 2; n.mesh.group.position.y = n.pos.y + 0.3;
  }
  const retired = n.job === "wanted" ? retireWantedNpc(n) : null;
  toast(n.job === "wanted"
    ? `📜 ${n.name}${objectJosa(n.name)} 붙잡았다. 이 수배범은 다시 나타나지 않고, 며칠 뒤 다른 거점에 새 이름의 수배범이 뜬다.`
    : isVillain(n)
    ? `${n.name}${objectJosa(n.name)} 제압했다! 악당 토벌이라 평판이 오른다. (상호작용: 확인 사살 — 대가 대폭 완화)`
    : `${n.name}${subjectJosa(n.name)} 행동불능 상태로 쓰러졌다. (상호작용: 확인 사살 — 최대 악명 대가)`, 3600);
  if (!opts.noWitness)
    reactWitnessesToDown(n, {
      killer: opts.killer ?? "player",
      legitimate: opts.legitimate ?? isVillain(n),
      officialDuel: !!opts.officialDuel,
      severity: opts.severity ?? 0.85,
    });
  // 17절 살아 있는 강호 반응: 실전 사망 → murder_flee 도주 / 사파 제압 누적 → 잔당 도주·보복 타이머
  onWorldReactionDown(n, opts);
  return true;
}
const basicAttackCombo = createBasicAttackCombo();
let weaponBasicIdx = 0; // 무기 발도 기본공격 단타(sword/dao/staff_basic_*) 순환 인덱스
let hiddenAttackIdx = 0; // 암기 투척 단타(hidden_basic_*) 순환 인덱스
/**
 * 무기 발도 기본공격·암기 투척의 단타 클립을 재생한다(anims_weapon_basic — 0.46~0.54s).
 * 팩이 아직 없으면 맨손 단타로 폴백하면서 백그라운드로 팩을 받아 둔다(다음 타부터 무기 클립).
 */
function playWeaponBasicAnim(weapon, comboIdx, p) {
  const hero = playerMesh?.playerHero;
  if (!hero) return;
  registerMartialAnimPacks();
  const resolved = resolveWeaponBasicClip(weapon, comboIdx);
  if (resolved.source === "fallback" && weapon && WEAPON_BASIC_CLIPS[weapon]) {
    ensureWeaponBasicPack();
  }
  hero.playClip(resolved.clip, {
    pack: resolved.pack, fade: 0.08, loop: false, timeScale: p.attackSpeedFactor || 1,
  });
}
/** 기본 공격 콤보 시계(초) — performance.now() 기준 실시간(테스트·비브라우저에선 Date.now 폴백) */
const attackClockSec = () => (typeof performance !== "undefined" && typeof performance.now === "function"
  ? performance.now() / 1000 : Date.now() / 1000);
/**
 * 한 번의 타격 처리 — 즉시 1방(기본 공격·폴백 초식)과 다단타격의 각 hit 가 모두 이 경로를 탄다.
 * targetsInArc[0] 이 주 대상(가장 가까운 유효 대상), 나머지는 splashFactor 만큼 광역 피해를 입는다.
 * mark 는 다단타격 시퀀스 전체에서 1회만 처리할 항목(범죄 기록)을 공유하는 플래그 객체.
 * @returns {{ struck: boolean, ended: boolean }}
 */
function applyStrikeHit({
  technique = null, targetsInArc, dmg, ratio = 1, splashFactor = 0,
  fx = 0, fz = 1, sfx = null, train = true, mark = null,
}) {
  const p = S.player;
  const n = targetsInArc[0];
  if (!n) return { struck: false, ended: false };
  p.recoverGraceT = 0; // 회복 유예 중 먼저 치면 유예는 끝난다 (재도발)
  ensureNpcMartialGrowth(n);
  n.hp -= dmg; n.hitT = 0.3;
  addPlayerFatigue(p, FATIGUE.strike, S.gameMin); // 타격 1회도 피로를 조금씩 쌓는다
  // 통행료 요구 중 산적을 치면 무리 전원이 즉시 덤빈다 (road-events).
  const banditProvoked = onRoadBanditStruck(n, dmg);
  playSfx(pickHitSfx(sfx), Math.min(1.2, 0.6 + dmg / 50));
  // 광역 스플래시: 주변 적도 함께 맞는다 (제압은 주 대상만, 나머지는 1 이상 남음)
  if (splashFactor > 0) for (const m of targetsInArc) {
    if (m === n) continue;
    ensureNpcMartialGrowth(m);
    m.hp = Math.max(1, m.hp - Math.round(dmg * splashFactor));
    m.hitT = 0.3; m.provokedByPlayer = true;
    onRoadBanditStruck(m, Math.round(dmg * splashFactor));
    gainNpcCombatGrowth(m, 0.15);
    if (["martial", "sapa", "bandit", "hero"].includes(m.role))
      m.hostileT = Math.max(m.hostileT || 0, 8);
  }
  if (train) {
    if (technique) trainTechnique(technique);
    else trainByAction("combat"); // 실전 수련 (검법·장법·마공 숙련 상승)
  }
  if (n.hp > 0) {
    gainNpcCombatGrowth(n, 0.35); // 살아남은 NPC도 실전으로 조금 자란다
    if (technique?.poisonDps > 0) {
      n.poisonT = Math.max(n.poisonT || 0, technique.poisonDuration);
      n.poisonDps = Math.max(n.poisonDps || 0, technique.poisonDps);
      n.poisonSourceArtId = technique.artId;
    }
  }
  // 밀치기: 다단타격은 hit 비율만큼 분산(피니시 40%에서 더 강하게), 즉시 1방은 전체
  const push = technique ? (technique.push || 0) * ratio : 0.7;
  if (technique) {
    const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    n.pos.x += dx / d * push; n.pos.z += dz / d * push;
  } else {
    n.pos.x += fx * push; n.pos.z += fz * push;
  }
  const commitAssaultOnce = () => { // 다단타격 여러 hit 에서 범죄 기록이 중복 적립되지 않게 1회만
    if (isVillain(n)) return;
    if (mark && mark.crimeCommitted) return;
    if (mark) mark.crimeCommitted = true;
    commitCrime("ASSAULT", { martial: true, victim: n });
  };
  if (S.duel && S.duel.opponent === n) { // 비무: 패배 선언, 죽음 없음
    const ended = n.hp <= 0;
    if (ended) endDuel(true);
    return { struck: true, ended };
  }
  if (n === M.bandit && S.banditEvent.state === "active") {
    resolveBanditEvent(true);
    if (S.quests.bandit_hunt) completeQuest("bandit_hunt");
    return { struck: true, ended: true };
  }
  // 17절 살아 있는 강호 반응: 비무가 아닌 실전 타격 — 정파 경고→참전(누적 피해) / 사파 패거리 몰림
  onWorldReactionStrike(n, dmg, { victimDown: n.hp <= 0 });
  n.provokedByPlayer = true; // 내가 먼저 때렸음을 기록 (상대 반격을 정당방위로 오인 방지)
  if (n.hp <= 0) {
    downNpc(n);
    questEvent("defeat", n.id); // 도시 의뢰(현상금 등) 제압 단계
    if (n === M.hero) { S.hero.state = "down"; S.hero.timer = 20; }
    if (S.revenge && n === M.brother) settleRevenge();
    if (n === M.bandit && S.quests.bandit_hunt) completeQuest("bandit_hunt"); // 의뢰 보상 +8 (중복 보너스 없음)
    else if (n.isTabooPursuit && !n.pursuitResolved) {
      // 토벌에 맞선 대가는 일반 폭행·현상금이 아니라 토벌 해결
      // (격퇴 시 정파 원한 상승)로 돌아온다.
      toast(`⚔ 정파 토벌대 ${n.name}${objectJosa(n.name)} 쓰러뜨렸다. 남은 대원이 물러나면 더 강한 소집이 준비될 것이다`, 4200);
    } else if (isVillain(n)) awardVillainDown(n);
    else commitAssaultOnce();
  } else {
    // 산적 무리는 이미 전원 적대로 전환됐다. 개별 판단이 도망으로 덮지 않게 한다.
    if (banditProvoked) { commitAssaultOnce(); return { struck: true, ended: false }; }
    // 피격 반응은 역할 하드코딩이 아니라 상황+성격으로 정한다 (behavior.js):
    // 전력·체력·동료·의무·성격에 따라 반격/도망/항복/협상/도움 요청이 갈린다.
    const escortDuty = n.roadEventId && (n.job === "escort" || n.job === "porter");
    if (n.isTabooPursuit && !n.pursuitResolved) {
      n.hostileT = Math.max(n.hostileT || 0, 20);
      for (const a of S.npcs)
        if (a !== n && a.isTabooPursuit && !a.pursuitResolved && a.active &&
            !a.dead && !a.downed) a.hostileT = Math.max(a.hostileT || 0, 20);
      return { struck: true, ended: false };
    }
    const decision = decideForNpc(n, escortDuty ? "escort_threat" : "attacked", {
      homeGround: !!(S.sectAlert && S.sectAlert.stage > 0),
      crimeSeverity: 0.55, witnessed: true,
      negotiationValue: Math.min(1, p.gold / 60),
    });
    if (n === M.hero && S.locationId === "inn_village" &&
        (S.hero.state === "patrol" || S.hero.state === "warn") &&
        (decision.action === "attack" || decision.action === "warn" || decision.action === "call_help"))
      S.hero.state = "fight";
    else {
      applyNpcDecision(n, decision, { hostileSeconds: 10, fleeSeconds: 4 });
      if (decision.action === "surrender")
        toast(`${n.name}: “살려주시오! 항복하겠소!” (상호작용: 항복 받기)`, 3600);
      else if (decision.action === "negotiate")
        toast(`${n.name}: “잠깐! 말로 합시다. 서로 피 볼 것 없지 않소.”`, 3600);
      else if (decision.action === "call_help") {
        let joined = 0;
        for (const a of S.npcs)
          if (a !== n && a.active && !a.dead && !a.downed &&
              (isVillain(n) ? a.role === "bandit"
                : a.role === "martial" || a.role === "sapa" || a.role === "hero") &&
              a.pos.distanceTo(n.pos) < 28) { a.hostileT = Math.max(a.hostileT || 0, 10); joined++; }
        toast(joined ? `${n.name}: “여기요! 도와주시오!” 동료 ${joined}명이 달려온다!`
          : `${n.name}: “도와주시오!” 하지만 달려오는 이는 없다…`, 3600);
      } else if (decision.action === "prepare_revenge")
        toast(`${n.name}: “오늘의 원한은 잊지 않겠다…” 물러나며 이를 간다.`, 3600);
    }
    commitAssaultOnce();
  }
  return { struck: true, ended: false };
}

/**
 * 다단타격 시퀀스 시작: 클립 메타의 hits 를 디스패처에 등록하고,
 * 각 hit 시점에 현재 플레이어 pos/yaw 로 대상을 재판정해 applyStrikeHit 를 실행한다.
 * - 피해: computeHitDamages 로 분할된 hit.dmg (합 == totalDmg)
 * - 밀치기: technique.push * hit.ratio
 * - trainTechnique: 시전당 1회(첫 적중 hit, trained 플래그)
 * - poison: Math.max 유지, commitCrime·downNpc·endDuel·resolveBanditEvent·questEvent 는 해당 hit 1회
 */
function startHitSequence({ technique, clip, timing, timeScale, totalDmg, splashFactor, range, arcDot }) {
  const p = S.player;
  const clipName = typeof clip === "string" ? clip : (clip?.name || null);
  const payload = {
    artId: technique.artId, artName: technique.artName, clip: clipName,
    technique, totalDmg, splashFactor, range, arcDot,
    trained: false, crimeCommitted: false, hitLog: [],
  };
  const duration = Number.isFinite(clip?.userData?.duration) ? clip.userData.duration : null;
  return hitDispatcher.start({
    artId: technique.artId, clip: clipName, timeScale,
    hits: timing.hits,
    duration,
    cancelAfter: timing.cancelAfter,
    dodgeCancel: timing.dodgeCancel,
    superArmor: timing.superArmor,
    totalDmg, payload,
    onHit: (hit, ctx) => {
      const pl = ctx.payload;
      const yaw = S.player.yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const targetsInArc = duelStrikeTargets(S.npcs, {
        px: p.pos.x, py: p.pos.y, pz: p.pos.z, yaw, range, arcDot,
        duelOpponent: S.duel ? S.duel.opponent : null,
        mustSee: technique.direction === "hidden"
          ? (n) => navLineClear(p.pos.x, p.pos.z, n.pos.x, n.pos.z, p.pos.y) : null,
      });
      const res = applyStrikeHit({
        technique, targetsInArc, dmg: hit.dmg, ratio: hit.ratio,
        splashFactor, fx, fz, sfx: hit.sfx, train: false, mark: pl,
      });
      if (res.struck && !pl.trained) { pl.trained = true; trainTechnique(technique); } // 시전당 1회만 적립
      pl.hitLog.push({ index: ctx.index, t: hit.t, dmg: hit.dmg, ratio: hit.ratio, struck: res.struck });
      if (res.ended) hitDispatcher.cancel({ reason: "ended", force: true }); // 비무 종료·도적 사건 해결 시 남은 타격 중단
    },
  });
}

export function tryAttack(opts = {}) {
  const p = S.player;
  if (tryFishingAttack()) return false; // 낚시 중에는 무기 공격 대신 챔질(bite) · 감기(reeling)
  const technique = opts.technique || null;
  if (p.attackCd > 0 || p.downed) return false;
  if (!isArmed() && (!technique || technique.requiresWeapon)) {
    // 자동 납도(weapon-slots.js)로 무기를 거둔 뒤 펼치는 맨손 초식은 예외 — 무장 여부는 시전 시작 때 확인했다
    if (!(technique && opts.allowUnarmedTechnique)) {
      // 비무장이면 일반 공격과 무기 초식을 쓸 수 없다 (armed.js)
      toast(technique
        ? `🕊 ${technique.artName} 초식은 무장해야 쓸 수 있다.`
        : "🕊 비무장 상태다. 오른쪽 아래 무장 버튼을 눌러 무장해야 공격할 수 있다.", 2800);
      p.attackCd = 0.3;
      return false;
    }
  }
  p.meditating = false;
  p.attackCd = (technique ? 0.65 : p.injuryT > 0 ? 0.7 : 0.45) /
    (p.attackSpeedFactor || 1);
  p.swingT = technique ? 0.38 : 0.28;
  const hero = playerMesh?.playerHero;
  if (hero) {
    if (technique) {
      // 초식/무공은 재생 중인 기본 공격 클립(punch_*·kick_*·*_basic_*)을 즉시 캔슬하고
      // 절차 스윙 연출(검 궤적 포함)이 억제되지 않게 한다.
      hero.cancelActionClip?.();
    } else if (typeof hero.weaponInHand === "function" && hero.weaponInHand()) {
      // 무기 발도 기본 공격: 무기별 단타(sword/dao/staff_basic_*)를 1타 1클립(콤보 스텝핑)으로 재생한다.
      // 클립이 재생되는 동안은 절차 스윙이 억제되고, 내공·피로·피해 판정 로직은 그대로다.
      playWeaponBasicAnim(p.weapon, weaponBasicIdx++, p);
    } else if (typeof hero.weaponInHand === "function" && !hero.weaponInHand()) {
      // 맨손 기본 공격 경로: 1타 1클립(펀치·킥 콤보 스텝핑)을 재생한다.
      const pick = nextBasicAttack(basicAttackCombo, attackClockSec(), p.attackSpeedFactor || 1);
      hero.playClip(pick.clip, { fade: 0.08, loop: false, timeScale: pick.timeScale });
    } else if (isBareHandClip(hero.currentClip)) {
      // 무기 상태를 판별할 수 없을 때: 남아 있는 맨손 클립을 즉시 접고 절차 스윙으로 되돌린다
      hero.cancelActionClip?.();
    }
  }
  playSfx("swing");
  const actionTraining = S.dummyTraining;
  if (actionTraining?.active && actionTraining.kind === "action" && actionTraining.hubId === S.locationId) {
    actionTraining.hits = Math.min(actionTraining.needed, actionTraining.hits + 1);
    toast(`🥋 ${actionTraining.label} ${actionTraining.hits}/${actionTraining.needed}타`, 1600);
  }
  if (isDrunk() && Math.random() < 0.3) {
    toast("🍶 취해서 헛쳤다!", 1400);
    return false; // 초식 내공·쿨다운은 헛친 경우 소모하지 않는다
  }
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const arcDot = technique ? technique.arcDot : 0.35;
  const inArc = (x, z, range) => {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    return d <= range && (d < 0.6 || (dx * fx + dz * fz) / d > arcDot);
  };
  // 공식 대결(비무·서열전) 중에는 상대만 맞는다. 구경꾼이 호 안에 있어도
  // 스플래시·오타로 범죄/세력 적대가 되지 않는다 (2026-12-27 서열전 버그).
  const duelOpponent = S.duel ? S.duel.opponent : null;
  const range = technique ? technique.range : 2.3;
  // 방향성 상성: 대인은 1명, 광역은 무리전에서 강하고 주변에 스플래시.
  // 주 대상은 배열 순서가 아니라 가장 가까운 유효 대상이다 (독·암기 포함).
  // 비무 중에는 duelStrikeTargets가 상대 외의 NPC를 전부 걸러낸다 (스플래시 포함 구경꾼 무피해).
  const targetsInArc = duelStrikeTargets(S.npcs, {
    px: p.pos.x, py: p.pos.y, pz: p.pos.z, yaw: p.yaw, range, arcDot,
    duelOpponent,
    mustSee: technique && technique.direction === "hidden"
      ? (n) => navLineClear(p.pos.x, p.pos.z, n.pos.x, n.pos.z, p.pos.y) : null,
  });
  const dir = directionFactors(martialState().learned, martialArtDefs(),
    targetsInArc.length, martialState().active || []); // 운용 중인 무공만
  // 기본 피해 + 무공 영구 보너스 + 임시 버프(벼리기/숫돌). 내상 중 기본 피해 저하.
  const dmg = Math.round(((p.injuryT > 0 ? 15 : 30) + attackBonus() +
    (S.gameMin < (p.weaponBuffUntil || 0) ? 10 : 0)) * dir.damageFactor *
    (technique ? technique.damageFactor : 1));
  const splashFactor = technique ? technique.splashFactor : dir.splashFactor;
  // 다단타격 초식: 클립 메타(hits)가 있고 클립이 이미 로드돼 있으면 시퀀스를 스케줄링한다.
  // 0초에 100% 피해를 주지 않고 hit 시점마다 applyStrikeHit 를 실행한다.
  // 팩 미로드 폴백(fist_horse_twin)이면 timing 이 null → 아래 즉시 1방 경로(모션·피해 1:1 유지).
  const anim = technique ? resolveTechniqueAnim(technique) : null;
  if (technique && anim?.timing && targetsInArc.length > 0) {
    startHitSequence({
      technique, clip: anim.clip, timing: anim.timing, timeScale: anim.timeScale,
      totalDmg: dmg, splashFactor, range, arcDot,
    });
    return true;
  }
  // 즉시 1방 (기본 공격·메타 없는/폴백 초식): 다단타격과 같은 단일 applyStrikeHit 경로
  if (targetsInArc.length > 0) {
    const res = applyStrikeHit({
      technique, targetsInArc, dmg, ratio: 1, splashFactor, fx, fz,
      sfx: "hit", train: true, mark: {},
    });
    return res.struck;
  }
  // 목각인형 타격: 목인은 나무·짚이라 범죄가 아니다 — 실제 내공 등급대로 휘몰아친다
  if (tryPlayerStrikeDummy(p, fx, fz, range, arcDot)) return true;
  if (technique) return false; // 초식은 대상이 없으면 기물파손으로 번지지 않는다
  if (duelOpponent) return false; // 대결 중 헛스윙은 기물파손으로도 번지지 않는다
  // 야외 산짐승 사냥 (wildlife.js): NPC가 없으면 짐승을 벤다. 범죄 아님.
  if (tryHitAnimal(fx, fz, inArc, dmg)) return true;
  // 기물파손: 이름 붙은 건물 간판·문짝 (crime.js)
  if (tryVandalizeBuilding(fx, fz, inArc)) return true;
  // 탁자 파손
  for (const t of S.tables) {
    if (!t.broken && isNearLocalGround(p.pos.y, S.hubBaseY, 1.6) && inArc(t.x, t.z, 2.2)) {
      t.broken = true; t.respawnT = 25;
      playSfx("tableBreak");
      t.group.rotation.z = 0.5; t.group.position.y -= 0.25;
      commitCrime("TABLE_BROKEN");
      return true;
    }
  }
  return false;
}
/** 공격형 초식이 닿을 가장 가까운 대상 (없으면 내공을 쓰지 않는다). */
export function techniqueTarget(plan) {
  if (!plan || plan.range <= 0) return null;
  const p = S.player;
  // 비무(S.duel) 중에는 비무 상대만 후보 — 구경꾼은 호 안에 있어도 제외 (duel-rules.js)
  return duelStrikeTargets(S.npcs || [], {
    px: p.pos.x, py: p.pos.y, pz: p.pos.z, yaw: p.yaw,
    range: plan.range, arcDot: plan.arcDot,
    duelOpponent: S.duel ? S.duel.opponent : null,
    mustSee: plan.direction === "hidden"
      ? (n) => navLineClear(p.pos.x, p.pos.z, n.pos.x, n.pos.z, p.pos.y) : null,
  })[0] || null;
}
/**
 * 초식: 운용 무공 하나를 골라 내공(경공 에너지)을 소모한다.
 * 대인·광역·독암기는 기존 공격 후처리를 그대로 타고, 방어·경공은
 * 가드/대시로 갈린다. 대상이 없는 공격형 초식은 소모하지 않는다.
 * 주무기 2슬롯(weapon-slots.js): 요구 무기가 손에 없거나 다른 무기를 들고 있으면
 * anims_transition 전환(자동 발도/납도)을 거쳐 실제 초식은 마지막 스텝이 끝날 때 1회만 실행한다.
 */
export function tryTechnique(dirX = 0, dirZ = 0) {
  const p = S.player;
  if (p.downed) return false;
  if (S.horse.mounted) {
    toast("말 위에서는 초식을 쓸 수 없다. 말에서 내려 펼치자", 2600);
    return false;
  }
  if (weaponTransitionQueue.active) {
    toast("무기를 바꾸는 중이다… 잠시 후 다시 펼치자", 1400);
    return false;
  }
  // 장착 무기가 있으면 비무장이어도 무기 초식을 골라 자동 발도로 펼칠 수 있다 (weapon-slots.js).
  const slots = S.weaponSlots || DEFAULT_WEAPON_SLOTS;
  const canArmFromSlots = !!(slots.hip || slots.back);
  let plan = currentTechniquePlan(isArmed() || canArmFromSlots);
  if (!plan) {
    toast("운용 중인 무공이 없다. ☰ 무공에서 무공을 운용으로 골라야 초식을 쓸 수 있다", 3600);
    return false;
  }
  let art = (martialArtDefs() || []).find((a) => a.id === plan.artId) || null;
  let requiredWeapon = requiredWeaponForArt(art);
  // 예전 비무장 선택 규칙 보존: 비무장이면 맨손으로 쓰는 공격 초식(암기·권장 등)을 앞세우지 않는다
  if (!isArmed() && plan.requiresWeapon && requiredWeapon === "unarmed") {
    const fallback = currentTechniquePlan(false);
    const fbArt = fallback ? ((martialArtDefs() || []).find((a) => a.id === fallback.artId) || null) : null;
    const fbWeapon = fbArt ? requiredWeaponForArt(fbArt) : "unarmed";
    if (fallback && !(fallback.requiresWeapon && fbWeapon === "unarmed")) {
      plan = fallback; art = fbArt; requiredWeapon = fbWeapon;
    }
  }
  if ((p.techniqueCd || 0) > 0) {
    toast(`초식 기운이 아직 돌아오지 않았다 (${p.techniqueCd.toFixed(1)}초)`, 1800);
    return false;
  }
  // 무장 게이트: 맨손 초식에 requiresArmed(대인·광역·암기)면 예전처럼 무장 상태여야 한다.
  // 무기 초식은 슬롯에 장착돼 있으면 자동 발도로 충족하고, 미장착은 아래 planWeaponTransition 이 차단한다.
  if (plan.requiresWeapon && !isArmed() && requiredWeapon === "unarmed") {
    toast(`🕊 ${plan.artName} 초식은 무장해야 쓸 수 있다. 방어·경공 무공을 운용하면 비무장에서도 펼칠 수 있다`, 3600);
    return false;
  }
  const transition = planWeaponTransition({
    slots, currentWeapon: p.weapon || null, drawn: isArmed(), requiredWeapon,
  });
  if (!transition.allowed) {
    // 가방 속 미장착 무기 소환 금지 — 내공·쿨다운 시작 전에 차단
    toast(weaponSlotBlockedMessage(transition), 3200);
    return false;
  }
  if (p.qi < plan.cost) {
    toast(`🌀 내공이 부족하다. ${plan.artName} 초식에는 내공 ${plan.cost}이 필요하다 (지금 ${Math.floor(p.qi)}) — 운기조식으로 내공을 채우자`, 3200);
    return false;
  }
  const offensive = ["duel", "area", "hidden"].includes(plan.direction);
  if (offensive && !techniqueTarget(plan)) {
    toast(`${plan.artName} 초식이 닿을 상대가 없다. 내공은 쓰지 않았다`, 2400);
    return false;
  }
  if (transition.steps.length === 0) return executeTechnique(plan, dirX, dirZ); // 이미 손에 들었거나 맨손 — 0ms 즉시 발동
  if (!beginWeaponTransition(transition.steps, { plan, dirX, dirZ })) {
    // anims_transition 팩이 아직 미로드된 첫 호출: 먹통 없이 스왑 즉시 반영 + 초식 발동 (팩은 백그라운드로 받아 둔다)
    for (const step of transition.steps) applyWeaponSwap(step);
    return executeTechnique(plan, dirX, dirZ, { autoSwapped: true });
  }
  return true; // 전환 큐 진행 — 마지막 스텝 완료 시 runPendingTechnique 이 초식을 1회 실행한다
}
/**
 * 가드·검증을 통과한 초식 1회 실행 (내공·쿨다운·수련은 여기서 정확히 1회).
 * opts.autoSwapped: 자동 납도로 무기를 거둔 뒤 펼치는 맨손 초식이면 tryAttack 의 비무장 게이트를 예외한다.
 */
function executeTechnique(plan, dirX = 0, dirZ = 0, opts = {}) {
  const p = S.player;
  addPlayerFatigue(p, FATIGUE.technique, S.gameMin); // 초식·절기 시전도 피로를 쌓는다
  if (plan.direction === "defense") {
    p.meditating = false;
    p.qi -= plan.cost; // 초식·절기의 내공 소모는 기력이 아닌 내공(p.qi)이다
    p.techniqueCd = plan.cooldown;
    p.attackCd = Math.max(p.attackCd || 0, 0.35);
    p.swingT = 0.38;
    playerMesh?.playerHero?.cancelActionClip?.(); // 방어 초식도 기본 공격 클립을 즉시 캔슬
    p.guardT = plan.guardDuration;
    p.guardFactor = plan.guardFactor;
    // 비무 중에는 방어 초식도 비무 상대만 밀어낸다 — 적대 표시(hostileT>0)가 남은
    // 구경꾼도 밀리거나 자극되지 않는다 (duel-rules.js defensePushTargets).
    const pushTargets = defensePushTargets(S.npcs || [], {
      px: p.pos.x, py: p.pos.y, pz: p.pos.z, yaw: p.yaw,
      range: plan.range, arcDot: plan.arcDot, push: plan.push,
      duelOpponent: S.duel ? S.duel.opponent : null,
      bandit: M.bandit, banditActive: S.banditEvent?.state === "active",
    });
    for (const t of pushTargets) {
      t.n.pos.x += t.dx; t.n.pos.z += t.dz; t.n.hitT = 0.3;
    }
    const pushed = pushTargets.length;
    trainTechnique(plan);
    playSfx("swing");
    toast(`🛡 ${plan.artName} 초식! ${plan.guardDuration.toFixed(1)}초간 받는 피해가 줄고` +
      `${pushed ? ` 다가온 적 ${pushed}명을 밀어냈다` : " 기운을 둘렀다"}`, 3000);
    announceMartialAwe((martialArtDefs() || []).find((a) => a.id === plan.artId) || null); // 17절: 무공 목격 경악
    return true;
  }
  if (plan.direction === "lightness") {
    let dx = dirX, dz = dirZ;
    if (!dx && !dz) { dx = Math.sin(p.yaw); dz = Math.cos(p.yaw); }
    const len = Math.hypot(dx, dz) || 1;
    p.meditating = false;
    p.qi -= plan.cost; // 경공 초식도 무공 초식 — 내공(p.qi)을 쓴다
    p.techniqueCd = plan.cooldown;
    p.dashHold = false; // 경공 초식 대시는 홀드와 무관하게 제 지속을 끝까지 간다
    p.dashT = Math.max(p.dashT || 0, plan.dashDuration);
    p.dashDirX = dx / len; p.dashDirZ = dz / len;
    p.dashSpeedFactor = plan.dashSpeedFactor;
    p.dashCooldownT = Math.max(p.dashCooldownT || 0,
      plan.dashDuration + DASH_COOLDOWN);
    p.yaw = Math.atan2(p.dashDirX, p.dashDirZ);
    playerMesh?.playerHero?.cancelActionClip?.(); // 경공 초식도 기본 공격 클립을 즉시 캔슬
    trainTechnique(plan);
    playSfx("dash");
    toast(`💨 ${plan.artName} 초식! 몸이 바람처럼 가벼워졌다`, 2400);
    announceMartialAwe((martialArtDefs() || []).find((a) => a.id === plan.artId) || null); // 17절: 무공 목격 경악
    return true;
  }
  const hit = tryAttack({ technique: plan, allowUnarmedTechnique: !!opts.autoSwapped });
  if (!hit) return false;
  if (playerMesh?.playerHero) {
    const hero = playerMesh.playerHero;
    const anim = resolveTechniqueAnim(plan);
    if (anim) {
      const r = anim.resolved;
      // 클립 재생과 다단타격 시계는 같은 timeScale(곱셈)로 동기화한다.
      hero.playClip(r.clip, {
        pack: r.pack, fade: 0.08, loop: false,
        timeScale: anim.timeScale,
      });
      if (r.source === "fallback" && anim.art?.anim?.pack) {
        // 첫 시전: 팩을 백그라운드로만 받아 둔다. 이번 시전은 즉시 1방(fist_horse_twin)으로 유지해
        // 모션·피해를 1:1로 맞추고, 다음 시전부터 palm_strike 모션 + 다단타격 피해가 정확히 맞는다.
        ensureArtPack(anim.art).catch(() => {});
      }
    }
  }
  p.qi -= plan.cost; // 공격 초식·절기·장풍 — 내공(p.qi) 소모
  p.techniqueCd = plan.cooldown;
  announceMartialAwe((martialArtDefs() || []).find((a) => a.id === plan.artId) || null); // 17절: 무공 목격 경악
  // 적중 후처리의 범죄·제압 안내를 덮지 않는다. 쿨다운은 초식 버튼에 보인다.
  return true;
}
// ---------- 비무 ----------
export function startDuel(n) {
  // 비무대 전용 규칙 [#1605]·[#1629]: 플레이어와 NPC 둘 다 같은 비무대(연무대) 안일 때만.
  // 공식 대결(연무대 심판의 친선 비무 arena_spar · 마교 서열전 magyo_rank)은 각자 규칙을 그대로 쓴다.
  const plan = startDuelPlan({ duel: S.duel, playerPos: S.player.pos, npcPos: n.pos, zones: S.arenaZones || [] });
  if (!plan.ok) { toast(plan.message, plan.errorSeconds); return false; }
  setArmed(true, true); // 비무 신청은 곧 무장이다
  S.duel = { opponent: n };
  n.hp = n.maxHp;
  if (n === M.hero && S.hero) S.hero.state = "duel";
  toast(`⚔ ${n.name}에게 비무를 신청했다. 죽이지 않는 대결이다. 이기면 평판 +8, 지면 -4`, 3800);
  return true;
}
export function endDuel(won) {
  if (S.duel?.kind === "arena_spar") { resolveArenaSpar(won); return; } // 친선 비무는 arena-pilot.js
  if (S.duel?.kind === "arena_challenge") { resolveArenaChallenge(won); return; } // NPC 선제 친선 비무 (duel-rules.js)
  if (S.duel?.kind === "magyo_rank") { resolveRankDuel(won); return; } // 서열전 결과는 magyo.js
  const n = S.duel.opponent, p = S.player;
  S.duel = null;
  n.hp = n.maxHp; // 비무 패배는 행동불능이 아닌 패배 선언
  if (n === M.hero && S.hero) S.hero.state = "patrol";
  p.standing = clampStanding(p.standing + (won ? 8 : -4));
  if (won) addLedger(n.id, "player", "grudge", 5, "비무 패배의 굴욕");
  else addLedger("player", n.id, "grudge", 5, "비무 패배의 굴욕");
  toast(won ? `⚔ 비무 승리! ${n.name}: “졌소. 훌륭한 솜씨요.” 평판 +8`
            : `⚔ 비무 패배… ${n.name}: “아직 멀었소.” 평판 -4`, 3800);
  checkTitleChange();
}
export function settleRevenge() {
  const e = S.ledger.find((x) => x.subject === S.revenge.forId && x.kind === "grudge" && !x.settled);
  if (e) e.settled = true;
  S.revenge.state = "done";
  toast("복수자가 쓰러졌다. 은원의 연쇄가 잠시 끊겼다…", 3600);
}
// ---------- 행동불능 (플레이어) ----------
export function downPlayer(cause = "combat") {
  const p = S.player;
  if (S.duel) { p.hp = 1; endDuel(false); return; } // 비무 패배는 행동불능 아님
  if (p.downed) return; // 이미 쓰러져 있으면 기록·대가를 중복으로 세지 않는다
  onPlayerDownedMounted(); // 타고 있던 소유 말도 다친다 (horse.js)
  p.hp = 0; p.downed = true; p.downT = 6; p.recoverGraceT = 0;
  p.downCause = recoveryConsequence(cause).cause; // 추락 등 비전투는 패배 평판 없음
  p.guardT = 0; p.guardFactor = 1; p.dashT = 0; p.dashSpeedFactor = 1;
  p.dashHold = false; p.leapCharging = false; p.leapChargeT = 0;
  playerMesh.group.rotation.z = Math.PI / 2;
  if (S.hero && (S.hero.state === "fight" || S.hero.state === "warn"))
    S.hero.state = "patrol";
  // 쓰러진 순간 늑대든 적대 NPC든 표적을 풀고 흩어진다 (down-recovery.js).
  // 시체를 향해 달려들지 않으므로 일어나자마자 다시 죽는 반복이 끊긴다.
  const dispersed = disperseHostiles(S.npcs, p.pos,
    { duelOpponent: S.duel ? S.duel.opponent : null });
  const animals = disperseAnimals();
  if (S.revenge && S.revenge.state === "fighting") {
    // 복수자는 쓰러진 상대를 두고 물러난다. 은원의 연쇄는 여기서 끊긴다.
    S.revenge.state = "done";
    if (M.brother) M.brother.fleeT = Math.max(M.brother.fleeT || 0, 8);
  }
  // 반복 쓰러짐 기록 (세이브 유지): 짧은 시간에 자주 쓰러지면
  // 회복할 때 적 무리에서 떨어진 안전한 거점 역참에서 일어난다.
  const rec = recordDown(S.downRecovery || emptyDownRecovery(), S.gameMin);
  S.downRecovery = rec.state;
  p.downRelocate = rec.relocate;
  if (rec.relocate) {
    // 6초 뒤 회복 때 안전 거점으로 옮겨진다 — 그 거점 프로필 JSON 을 미리 받아 둔다(도착 타이밍 0).
    const pw = playerWorldPos();
    const candidates = WORLD_LOCATIONS.map((loc) => {
      const hw = hubWorldPos(loc.id);
      return { id: loc.id, name: loc.name, faction: loc.faction, kind: loc.kind,
        dist: hw ? Math.hypot(hw.x - pw.x, hw.z - pw.z) : Infinity };
    });
    const safe = chooseSafeHub(candidates, { playerFaction: S.faction, currentHubId: S.wilderness ? null : S.locationId });
    if (safe) preloadNpcProfiles(safe.id);
  }
  toast(rec.relocate
    ? "💥 행동불능! 짧은 시간에 너무 자주 쓰러졌다… 정신을 차리면 안전한 곳으로 옮겨져 있을 것이다"
    : p.downCause === "fall"
      ? "💥 행동불능! 떨어져 중상을 입었다…"
      : `💥 행동불능! 중상으로 쓰러졌다…${dispersed || animals ? " 적들이 흩어져 물러난다" : ""}`, 4200);
}
export function recoverPlayer() {
  const p = S.player;
  const lost = Math.floor(p.gold * 0.3);
  p.gold -= lost; p.hp = 35; p.downed = false; p.injuryT = 30;
  // 회복 직후 유예: 옆에 남은 적이 즉시 다시 덮치지 않는다.
  // 먼저 공격하면 유예는 그 자리에서 끝난다 (down-recovery.js).
  p.recoverGraceT = RECOVER_GRACE_SEC;
  const consequence = recoveryConsequence(p.downCause);
  p.standing = clampStanding(p.standing + consequence.standingDelta);
  p.downCause = null;
  playerMesh.group.rotation.z = 0;
  p.vy = 0; p.airPeakY = null; p.meditating = false; S.horse.mounted = false;
  // 짧은 시간에 반복해 쓰러졌으면 같은 자리가 아니라, 적 무리에서 떨어진
  // 안전한 거점 역참에서 일어난다. 항해 중(갑판)에는 배를 버리지 않는다:
  // 수적은 이미 흩어졌고 항해가 재개된다 (river.js).
  const aboard = S.boatVoyage && S.boatVoyage.state !== "anchored";
  if (p.downRelocate && !aboard) {
    const pw = playerWorldPos();
    const candidates = WORLD_LOCATIONS.map((loc) => {
      const hw = hubWorldPos(loc.id);
      return { id: loc.id, name: loc.name, faction: loc.faction,
        kind: loc.kind,
        dist: hw ? Math.hypot(hw.x - pw.x, hw.z - pw.z) : Infinity };
    });
    const safe = chooseSafeHub(candidates, {
      playerFaction: S.faction,
      currentHubId: S.wilderness ? null : S.locationId,
    });
    p.downRelocate = false;
    if (safe && relocateToSafeHub(safe.id)) {
      S.downRecovery = emptyDownRecovery(); // 옮겨진 뒤에는 기록을 새로 센다
      disperseHostiles(S.npcs, p.pos); // 새 거점에서도 적대가 붙어 있지 않게
      toast(`짧은 시간에 너무 자주 쓰러져, 지나가던 이에게 실려 ${safe.name} 역참까지 옮겨졌다. ` +
        `내상 30초, 금화 ${lost}냥 손실, ${consequence.label}`, 5600);
      checkTitleChange();
      return;
    }
  }
  p.downRelocate = false;
  // 쓰러진 자리(계곡 바닥·절벽 아래 등)에서 그대로 일어나면 지형에 끼어
  // 땅속에서 시작하는 문제가 있었다. 누군가 길목까지 옮겨준 것으로 하고
  // 안전한 지면(거점 역참·길목, 야외면 그 자리 지면)에서 일어난다.
  if (S.wilderness) {
    p.pos.y = groundHeight(p.pos.x, p.pos.z, 99);
    resolveColliders(p.pos, 0.42, p.pos.y);
    toast(`길가에서 기어 일어났다. 적들은 흩어졌으니 ${RECOVER_GRACE_SEC}초 안에 물러나자. ` +
      `내상 30초, 금화 ${lost}냥 손실, ${consequence.label}`, 4600);
  } else {
    const loc = locationById(S.locationId);
    const tp = loc ? loc.travelPoint : { x: 0, z: 22 };
    const spot = safeSpawnNear(tp.x, tp.z);
    p.pos.set(spot.x, spot.y, spot.z);
    toast(`누군가 길목까지 옮겨주었다. 기어 일어났다. 내상 30초, 금화 ${lost}냥 손실, ${consequence.label}`, 4000);
  }
  checkTitleChange();
}
export function buyInfo() { // 객잔 정보 거래: 점소이에게 10냥
  const p = S.player;
  if (p.gold < 10) { toast("점소이: “정보값 10냥은 주셔야죠, 객관님.” (금화 부족)"); return; }
  p.gold -= 10;
  const pending = S.traces.filter((t) => !t.resolved);
  let info;
  if (S.accusation) info = `지목된 ${CRIME_NAME[S.accusation.crime]} 건은 객잔 주인이나 협객에게 소명하면 평판 일부를 회복할 수 있답니다.`;
  else if (bountyTier(bountyState().amount) > 0) info = `게시문이 붙었어요: ${bountyPosterLine(bountyState())}. 추격자가 오기 전에 관아에서 변제하거나 자수하는 게 나을지도 몰라요. 개방 거지도 뒷거래로 내려준대요.`;
  else if (pending.length) {
    const tr = pending[0];
    const stage = investigationStage(tr);
    const days = Math.floor((S.gameMin - tr.createdGameMin) / GAME_MIN_PER_DAY);
    info = stage === "용의자 좁혀짐"
      ? `${CRIME_NAME[tr.crime]} 사건 조사 ${days}일째… 용의자가 좁혀졌대요. 곧 지목이 있을지도 몰라요.`
      : `${CRIME_NAME[tr.crime]} 사건을 조사 중이래요. 아직은 수소문 단계, 흔적이 사라지면 흐지부지될 수도 있답니다.`;
  }
  else if (S.revenge && S.revenge.state === "coming") info = S.revenge.warned
    ? "원한 맺힌 집안의 형제가 내일쯤 닿는다는 소문이에요. 조심하세요."
    : "원한 맺힌 집안에서 복수를 준비 중이라는 소문이 있어요. 며칠 뒤 찾아올지도 몰라요.";
  else if (frontInfoLine()) info = `접경 소식이에요. ${frontInfoLine()}`;
  else if (latestWorldNewsLine(false)) info = latestWorldNewsLine(true);
  else if (S.npcs.some((n) => n.memories.length)) info = `소문은 이미 ${S.npcs.filter((n) => n.memories.length).length}명에게 퍼졌어요. 개방 거지가 알면 더 빨라져요.`;
  else info = `협객은 지금 ${S.hero.state === "patrol" ? "객잔 주변을 순찰 중" : "뭔가 눈치챈 듯"}이에요. 비무를 신청하면 평판을 겨룰 수 있죠.`;
  toast(`🗞 점소이의 정보 (10냥): ${info}`, 4600);
}

// ---------- 선택 메뉴 (객잔 거래/의뢰) ----------
// 모든 메뉴는 스크롤 목록 밖 고정 취소 버튼(#menuCloseBtn)으로 나갈 수 있다.
// 예전에는 취소가 목록 맨 아래라 상점·배편처럼 긴 메뉴에서는 화면 밖에 있어
// 메뉴 오작동 방지 (2026-12-27 피드백): 상호작용 버튼을 누른 같은 탭이
// 메뉴가 열린 뒤 그 자리의 항목(비무 신청 등)까지 눌러버리는 일이 있었다.
// 시간 창(300ms)만으로는 오래 누르다 떼는 탭을 못 막는다. 그래서 메뉴
// 항목은 "메뉴가 열린 뒤 그 버튼에서 새로 시작된 눌림(pointerdown)"이
// 있을 때만 실행한다. 같은 탭의 고스트 click은 버튼에서 눌림이 시작된
// 적이 없으므로 무시된다. 키보드(Enter/Space, detail=0)는 열린 뒤
// 350ms가 지나면 허용한다.
let menuOpenedAt = 0;
let menuOnCancel = null;
const freshPress = (btn) => {
  let downAt = 0, downY = 0;
  btn.addEventListener("pointerdown", (e) => {
    downAt = performance.now(); downY = e.clientY;
  });
  // 목록을 스크롤하려고 버튼을 잡고 움직인 경우 선택으로 치지 않는다
  btn.addEventListener("pointercancel", () => { downAt = 0; });
  btn.addEventListener("pointerup", (e) => {
    if (Math.abs(e.clientY - downY) > 12) downAt = 0;
  });
  return (e) => {
    if (downAt > menuOpenedAt) return true;
    return (!e || !e.detail) && performance.now() - menuOpenedAt > 350;
  };
};
export function showMenu(title, options, onCancel = null) {
  menuOpenedAt = performance.now();
  const box = $("menuBtns"); box.innerHTML = "";
  box.scrollTop = 0;
  const titleEl = $("menuTitle");
  titleEl.textContent = title;
  titleEl.classList.toggle("info", String(title || "").includes("\n")); // 인물 카드 등 여러 줄 제목
  for (const opt of options) {
    if (opt.header) {
      // 스크롤 목록 그룹 제목 (선택 불가 행)
      const h = document.createElement("div");
      h.className = "menuHeader"; h.textContent = opt.label;
      box.appendChild(h);
      continue;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menuBtn"; b.textContent = opt.label;
    const isFresh = freshPress(b);
    b.addEventListener("click", (e) => {
      if (!isFresh(e)) return; // 상호작용 탭의 고스트 클릭
      hideMenu(); opt.fn();
    });
    box.appendChild(b);
  }
  menuOnCancel = onCancel;
  const close = $("menuCloseBtn");
  close.textContent = onCancel?.label || "✕ 취소하고 나가기";
  let closeDownAt = 0;
  close.onpointerdown = () => { closeDownAt = performance.now(); };
  close.onclick = (e) => {
    if (closeDownAt > menuOpenedAt ||
        (!e?.detail && performance.now() - menuOpenedAt > 350)) cancelMenu();
  };
  const overlay = $("menuOverlay");
  let overlayDownAt = 0;
  overlay.onpointerdown = (e) => {
    if (e.target === overlay) overlayDownAt = performance.now();
  };
  overlay.onclick = (e) => {
    if (e.target === overlay && overlayDownAt > menuOpenedAt) cancelMenu();
  };
  overlay.style.display = "flex";
  S.menuOpen = true;
}
export function hideMenu() {
  $("menuOverlay").style.display = "none";
  S.menuOpen = false;
  menuOnCancel = null;
  if (document.activeElement && document.activeElement.blur)
    document.activeElement.blur(); // Space(경공)가 숨은 메뉴 버튼을 재실행하지 않게
}
/** 취소/나가기: 강제 선택 메뉴면 기본 해법을 실행하고, 아니면 그냥 닫는다. */
export function cancelMenu() {
  if (!S.menuOpen) return false;
  const onCancel = menuOnCancel;
  hideMenu();
  if (onCancel?.fn) onCancel.fn();
  return true;
}

// ---------- 식사/술 (코어 buyMeal 미러) ----------
export function buyMeal(kind) {
  const p = S.player;
  // 사문 식사: 본거지에서는 정식제자(rank 1+)부터 식사가 무료다 (sects.js)
  const freeMeal = kind === "meal" && !!perksHere()?.freeMeal;
  const cost = freeMeal ? 0 : kind === "meal" ? 15 : 12;
  if (p.gold < cost) { toast(`금화가 부족하다 (${cost}냥 필요)`); return; }
  p.gold -= cost; p.meditating = false;
  if (cost > 0) playSfx("coin");
  if (kind === "meal") {
    p.satietyUntil = S.gameMin + 6 * 60; // 포만감 6시간(게임 시간)
    p.hp = Math.min(effMaxHp(), p.hp + 40);
    toast(freeMeal ? "🍚 사문 식사다. 체력 +40, 포만감(최대 체력 +20) 6시간" : "🍚 뜨끈한 우육면 한 그릇. 체력 +40, 포만감(최대 체력 +20) 6시간", 3400);
  } else {
    p.drunkUntil = S.gameMin + 3 * 60; // 취기 3시간(게임 시간)
    p.energy = Math.min(p.maxEnergy || 100, p.energy + 30);
    p.hp = Math.min(effMaxHp(), p.hp + 15);
    toast("🍶 술 한 잔에 내공이 돈다. 경공 에너지 +30, 취기 3시간(이동 흔들림·헛침)", 3400);
  }
}

// ---------- 상점 매매 / 소모품 사용 (economy.js, docs/economy.md) ----------
/** 상점 메뉴: 사기/팔기 목록. 거래 후 메뉴를 다시 열어 여러 개 사고팔 수 있다. */
export function showShopMenu(n) {
  const ctx = shopContextForNpc(n);
  if (!ctx) { toast(`${n.name}: “물건은 안 파오.”`); return; }
  if (!ctx.open) {
    toast(`${n.name}: “지금은 문을 닫았소. ${SHOP_NAME[ctx.shop]} 영업은 ${ctx.hoursLabel}이오.”`, 3400);
    return;
  }
  const opts = [];
  // 흥정: 하루 2회, 성공하면 오늘 값이 깎이고 실패하면 오른다 (economy.js)
  const haggleLeft = 2 - ctx.haggleAttempts;
  const haggleState = ctx.haggle > 0
    ? ` · 지금 ${Math.round(ctx.haggle * 100)}% 깎인 값`
    : ctx.haggle < 0 ? " · 지금 값이 오른 상태" : "";
  opts.push({ label: haggleLeft <= 0
      ? "🤝 흥정: 오늘은 더 안 된다 (내일 다시)"
      : S.gameMin < ctx.haggleCooldownUntil
        ? `🤝 흥정: 한참 뒤에 다시 (오늘 ${haggleLeft}번 남음${haggleState})`
        : `🤝 흥정해 보기 (오늘 ${haggleLeft}번 남음${haggleState})`,
    fn: () => { haggleWithShop(n); showShopMenu(n); } });
  for (const item of shopStock(itemDefs(), ctx.shop)) {
    const price = buyPrice(item, ctx);
    const have = itemCount(S.inventory || {}, item.id);
    const stock = stockCount(ctx.record, ctx.shopKey, ctx.shop, item);
    opts.push({ label: stock <= 0
        ? `🛒 품절: ${item.icon} ${item.name} — 다 팔렸다 (내일 보충)${have ? ` (소지 ${have})` : ""}`
        : `🛒 사기: ${item.icon} ${item.name} — ${price}냥 · 재고 ${stock}개 · ${marketLabel(item, ctx)}${have ? ` (소지 ${have})` : ""}`,
      fn: () => { buyFromShop(n, item.id); showShopMenu(n); } });
  }
  for (const item of itemDefs()) {
    const have = itemCount(S.inventory || {}, item.id);
    if (!have || !shopBuys(item, ctx.shop)) continue;
    opts.push({ label: `💰 팔기: ${item.icon} ${item.name} — ${sellPrice(item, ctx)}냥에 판다 · ${marketLabel(item, ctx)} (소지 ${have})`,
      fn: () => { sellToShop(n, item.id); showShopMenu(n); } });
  }
  showMenu(`${n.name}의 ${SHOP_NAME[ctx.shop]} — 금화 ${S.player.gold}냥. 무엇을 하겠소?`, opts);
}
/**
 * 소지품 사용. 음식·약·연막은 economy.useConsumable, 암기는 여기서
 * 앞쪽 가장 가까운 상대(적대자 우선)를 맞춰 폭행/토벌 규칙을 따른다.
 */
export function useInventoryItem(itemId) {
  const item = itemDefById(itemId), p = S.player;
  if (!item || !item.effect) {
    if (item) toast(`${item.icon} ${item.name}: ${item.desc}`, 3200);
    return false;
  }
  if (item.effect.manual) return learnFromManual(itemId); // 비급 읽기 (무공 습득/숙련)
  if (!item.effect.throwDamage) return useConsumable(itemId);
  if (p.downed) { toast("행동불능 상태에서는 쓸 수 없다"); return false; }
  if (!isArmed()) { toast("🕊 비무장 상태에서는 암기를 던질 수 없다. 오른쪽 무장 버튼을 눌러 무장하라"); return false; }
  if (!itemCount(S.inventory || {}, itemId)) {
    toast(`${item.name}이(가) 소지품에 없다`); return false;
  }
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const targets = S.npcs.filter((n) => {
    if (!n.active || n.dead || n.downed) return false;
    if (S.duel && n !== S.duel.opponent) return false; // 대결 중 구경꾼 무타격
    const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 14 || Math.abs(n.pos.y - p.pos.y) > 2.5) return false;
    return (n.hostileT || 0) > 0 || d < 1.2 || (dx * fx + dz * fz) / (d || 1) > 0.2;
  }).sort((a, b) =>
    ((b.hostileT || 0) > 0) - ((a.hostileT || 0) > 0) ||
    a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos));
  const n = targets[0];
  if (!n) { // 사람이 없으면 야외 짐승에게 던진다 (사냥, wildlife.js)
    const throwDmg0 = Math.round((item.effect.throwDamage + Math.round(attackBonus() / 2)) * (p.hiddenFactor || 1));
    if (tryThrowAtAnimal(fx, fz, throwDmg0)) {
      S.inventory = removeItem(S.inventory, itemId);
      p.meditating = false; p.swingT = 0.28;
      playWeaponBasicAnim("hidden", hiddenAttackIdx++, p);
      return true;
    }
    toast(`${item.icon} 던질 상대가 앞에 없다 (${shortDistanceText(14)} 안, 바라보는 쪽)`); return false;
  }
  S.inventory = removeItem(S.inventory, itemId);
  p.meditating = false; p.swingT = 0.28; p.recoverGraceT = 0; // 먼저 던지면 유예 종료
  playWeaponBasicAnim("hidden", hiddenAttackIdx++, p);
  const throwDmg = Math.round((item.effect.throwDamage + Math.round(attackBonus() / 2)) * (p.hiddenFactor || 1)); // 독·암기 방향
  ensureNpcMartialGrowth(n);
  n.hp -= throwDmg; n.hitT = 0.3;
  if (n.hp > 0) gainNpcCombatGrowth(n, 0.3);
  playSfx("throwHit");
  trainByAction("combat"); // 암기도 실전 수련
  toast(`${item.icon} ${item.name}${subjectJosa(item.name)} ${n.name}에게 꽂혔다! 피해 ${throwDmg}`, 3200);
  if (S.duel && S.duel.opponent === n) {
    if (n.hp <= 0) endDuel(true);
    return true;
  }
  n.provokedByPlayer = true;
  if (n.hp <= 0) {
    downNpc(n);
    questEvent("defeat", n.id);
    if (n === M.hero) { S.hero.state = "down"; S.hero.timer = 20; }
    if (S.revenge && n === M.brother) settleRevenge();
    if (n === M.bandit && S.quests.bandit_hunt) completeQuest("bandit_hunt");
    else if (isVillain(n)) awardVillainDown(n);
    else commitCrime("ASSAULT", { martial: true, victim: n });
  } else {
    if (["martial", "sapa", "bandit", "hero"].includes(n.role)) n.hostileT = Math.max(n.hostileT || 0, 10);
    else n.fleeT = Math.max(n.fleeT || 0, 4);
    if (n === M.hero && S.locationId === "inn_village" && S.hero.state === "patrol")
      S.hero.state = "fight";
    if (!isVillain(n)) commitCrime("ASSAULT", { martial: true, victim: n });
  }
  return true;
}

// ---------- 객잔 의뢰 (코어 quests 미러) ----------
export function acceptQuest(kind) {
  if (S.quests[kind]) { toast("이미 진행 중인 의뢰다"); return; }
  S.quests[kind] = { state: "active", opened: false };
  if (kind === "bandit_hunt") {
    ensureQuestBandit();
    toast("📜 도적 토벌 의뢰를 받았다 (보상 40냥)", 2600);
  } else {
    toast("📦 보따리 배달 의뢰를 받았다 (보상 40냥)", 2600);
  }
}
export function ensureQuestBandit() {
  // 행패 이벤트가 끝났거나 도적이 쓰러졌으면, 토벌 대상 도적을 서쪽 외곽에 배치
  if (S.banditEvent.state === "active" || S.banditEvent.state === "waiting") return;
  M.bandit.dead = false; M.bandit.downed = false; M.bandit.active = true;
  M.bandit.hp = M.bandit.maxHp; M.bandit.fleeT = 0;
  M.bandit.pos.set(-19.6, S.hubBaseY, 22.4); // 거점 1.4배 확대 좌표, y는 거점 기준고도
  M.bandit.mesh.group.visible = true;
  M.bandit.mesh.group.rotation.z = 0; M.bandit.mesh.group.position.copy(M.bandit.pos);
}
export function completeQuest(kind) {
  const q = S.quests[kind], p = S.player;
  if (!q) return;
  S.quests[kind] = null;
  playSfx("questComplete");
  if (kind === "bandit_hunt") {
    p.gold += 40;
    p.standing = clampStanding(p.standing + 8);
    addLedger("waiter", "player", "gratitude", 15, "도적 토벌 의뢰 해결");
    grantItem("wound_powder", 1);
    toast("📜 도적 토벌 완료! 보상 40냥, 평판 +8, 🌿 금창약 1개", 4000);
  } else if (q.opened) {
    p.gold += 10;
    addLedger("sapa1", "player", "grudge", 10, "보따리가 열려 있었다");
    toast("📦 보따리를 전달했지만, 열린 흔적을 들켰다. 보상 10냥뿐…", 4000);
  } else {
    p.gold += 40;
    p.credit = Math.min(100, p.credit + 5);
    addLedger("sapa1", "player", "gratitude", 10, "물건을 무사히 전달받음");
    grantItem("dried_ration", 2);
    toast("📦 배달 완료! 보상 40냥, 신용 +5, 🍙 건량 2개", 4000);
  }
  checkTitleChange();
}
export function abandonQuest(kind) {
  if (!S.quests[kind]) return;
  S.quests[kind] = null;
  S.player.credit = Math.max(0, S.player.credit - 5);
  addLedger(kind === "bandit_hunt" ? "waiter" : "merchant", "player", "grudge", 5, "의뢰를 저버림");
  toast("의뢰를 포기했다. 신용 -5", 3200);
}
export function openParcel() {
  const q = S.quests.delivery;
  if (!q || q.opened) return;
  q.opened = true;
  S.player.gold += 30;
  S.player.credit = Math.max(0, S.player.credit - 8);
  toast("📦 보따리를 열어 내용물을 챙겼다. 금화 +30냥, 신용 -8. 전달 보상은 줄 것이다", 4000);
}
export let questPanelKey = "";
let questPanelOpen = false;
/** 퀘스트 트래커(questLine) 탭: 포기/보따리 버튼 열만 열고 닫는다.
 *  퀘스트 내용 표시는 트래커 한 곳뿐이라 패널에 정보 줄을 두지 않는다. */
export function toggleQuestPanel() {
  questPanelOpen = !questPanelOpen;
  $("questPanel").classList.toggle("open", questPanelOpen);
}
export function updateQuestPanel() {
  const city = activeCityQuests()
    .map(({ def, prog }) => `${def.id}:${prog.stage}:${prog.opened ? 1 : 0}`).join(",");
  const magyoErrand = S.magyo?.errand;
  const story = storyState();
  const key = `${S.quests.bandit_hunt ? 1 : 0}${S.quests.delivery ? (S.quests.delivery.opened ? 2 : 1) : 0}|${city}|${magyoErrand ? `${magyoErrand.kind}:${magyoErrand.done.length}:${magyoErrand.ready ? 1 : 0}` : ""}|story${story.stage}:${story.branch || ""}:${story.disposition || ""}`;
  if (key === questPanelKey) return;
  questPanelKey = key;
  const panel = $("questPanel"); panel.innerHTML = "";
  const add = (label, fn) => {
    const b = document.createElement("button");
    b.className = "questBtn"; b.textContent = label;
    b.addEventListener("click", fn);
    panel.appendChild(b);
  };
  if (S.quests.delivery && !S.quests.delivery.opened) add("📦 보따리 열기", openParcel);
  if (S.quests.bandit_hunt) add("📜 도적 토벌 포기", () => abandonQuest("bandit_hunt"));
  if (S.quests.delivery) add("📦 보따리 배달 포기", () => abandonQuest("delivery"));
  for (const { def, prog } of activeCityQuests()) {
    if (def.openable && !prog.opened)
      add(`📦 ${def.title} 보따리 열기`, () => openCityQuestParcel(def.id));
    add(`${def.title} 포기`, () => abandonCityQuest(def.id));
  }
  if (magyoErrand)
    add(`📜 교내 의뢰 ${MAGYO_ERRANDS[magyoErrand.kind].title}${magyoErrand.ready ? " (보고 가능)" : ""} 포기`,
      () => abandonMagyoErrand());
  if (!panel.children.length) questPanelOpen = false;
  panel.classList.toggle("open", questPanelOpen && panel.children.length > 0);
}

export function tryInteract() {
  const p = S.player, c = S.chest;
  if (p.downed) return;
  if (tryFishingInteract()) return; // 항주 낚시: 진행 중이면 챔질/감기, 물가·잔교·소용돌이면 던지기
  if (tryPickupLoot()) return; // 전리품 줍기 (확인 사살보다 먼저)
  if (tryHarvestCarcass()) return; // 사냥한 짐승 사체 채집 (wildlife.js)
  // 행동불능 NPC 확인 사살 (별도 상호작용, 최대 대가)
  for (const n of S.npcs) {
    if (n.active && n.downed && !n.dead && n.pos.distanceTo(p.pos) < 2.4) {
      p.recoverGraceT = 0; // 확인 사살은 명백한 재도발이라 유예가 끝난다
      n.dead = true; n.downed = false; n.mesh.group.visible = false;
      recordNpcDeath(npcLifeState(S), n, S.gameMin);
      if (n.job === "wanted") retireWantedNpc(n); // 죽은 수배범은 부활 없이 재배치
      frontCombatResolved(n, true); // 접경 확인 사살은 전력 손실이 크다
      questEvent("defeat", n.id);
      // 확인 사살 목격 판정: 본 사람이 있으면 문파/세력 전체가 반응한다.
      // 아무도 못 봤으면 흔적·조사로만 이어진다 (증거 시스템 유지).
      const killRange = WITNESS_RANGE * (p.disguised ? DISGUISE_FACTOR : 1);
      const killWitnesses = S.npcs.filter((w) => w !== n && w.active && !w.dead && !w.downed &&
        w.pos.distanceTo(p.pos) <= killRange && w.role !== "bandit");
      // 악당(주이야기 살수 등) 토벌은 목격돼도 살인 소문·세력 적대로 번지지 않는다.
      if (!isVillain(n))
        for (const w of killWitnesses) { w.memories.push(`evt_kill_${++S.eventSeq}`); w.disposition = Math.max(-100, w.disposition - 30); }
      if (isVillain(n)) {
        // 악당 확인 사살: 대폭 완화. 다만 연줄의 원한은 남는다.
        p.standing = clampStanding(p.standing - VILLAIN_EXECUTE_LOSS);
        p.heat += 5;
        addLedger(n.id, "player", "grudge", 30, "토벌 중 살해");
        if (S.quests.bandit_hunt && n === M.bandit) completeQuest("bandit_hunt");
        toast(`☠ 악당 ${n.name}${objectJosa(n.name)} 처치했다. 토벌이라 평판 -${VILLAIN_EXECUTE_LOSS}뿐이지만, 연줄의 원한은 남는다`, 4400);
      } else {
        p.standing = clampStanding(p.standing - CRIME_STANDING.KILLING);
        p.credit = Math.max(0, p.credit - 5);
        p.heat += CRIME_HEAT.KILLING;
        addLedger(n.id, "player", "grudge", 60, "살해");
        const tr = leaveTrace("KILLING", n.pos.x, n.pos.z, true);
        tr.clarity = 0.95; // 결정적 무공 흔적
        if (n === M.hero) S.hero.state = "dead";
        toast(`☠ ${n.name}${objectJosa(n.name)} 확인 사살했다. 영구 사망, 평판 -${CRIME_STANDING.KILLING}. 은원은 반드시 돌아온다`, 4400);
      }
      // 목격자는 성격·진영대로 덤비거나 달아난다. 정당 토벌은 비동료가
      // 가해자를 공격하지 않는다 (witness-reaction.js).
      reactWitnessesToDown(n, { killer: "player",
        legitimate: isVillain(n), severity: 1 });
      if (killWitnesses.length && !isVillain(n)) {
        onCrimeWitnessed("KILLING", n);
        recordWitnessedCrime("KILLING"); // 목격 살인은 현상금이 크게 붙는다
      }
      else if (!isVillain(n)) toast("아무도 보지 못했다… 하지만 흔적이 남았다", 3000);
      checkTitleChange();
      return;
    }
  }
  if (c && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 2.0 &&
      isNearLocalGround(p.pos.y, S.hubBaseY, 1.6)) {
    if (c.looted) { toast("상자가 비어 있다"); return; }
    c.looted = true; c.refillT = 35; c.lid.rotation.x = -0.9; c.lid.position.z = -0.3;
    p.gold += 50;
    toast("금화 50냥을 챙겼다!");
    commitCrime("THEFT");
    return;
  }

  if (tryRoadEventObjectInteract()) return; // 기연 동굴·영약초 지점
  if (tryBoatObjectInteract()) return; // 수채 장물 상자
  // 퀘스트 수집물 (약초 등): 해당 의뢰 단계가 있을 때만 캔다.
  // 근처에 의뢰와 무관한 수집물이 섞여 있어도 필요한 것을 먼저 찾는다.
  let unneededCollectible = null;
  for (const c of S.collectibles || []) {
    if (c.taken || Math.hypot(c.x - p.pos.x, c.z - p.pos.z) >= 2.2 ||
        Math.abs(p.pos.y - (c.y ?? c.group?.position.y ?? 0)) > 1.6) continue;
    const needed = activeCityQuests().some(({ def, prog }) => {
      const st = currentStageOf(def, prog);
      return st && st.type === "collect" && st.target === c.tag;
    });
    if (!needed) { unneededCollectible = c; continue; }
    c.taken = true; c.group.visible = false;
    questEvent("collect", c.tag);
    return;
  }
  if (unneededCollectible) {
    toast(`${unneededCollectible.label}이(가) 자라고 있다. (관련 의뢰를 받으면 캘 수 있다)`);
    return;
  }
  // 역참·길목 표지 상호작용: 말 대여/반납 + 구매·소유 운용 (horse.js)
  if (!S.wilderness && nearTravelPoint()) {
    const nearNpc = S.npcs.some((n) => n.active && !n.dead && !n.downed && n.pos.distanceTo(p.pos) < 2.4);
    if (!nearNpc) {
      const opts = [];
      const own = ownedHorse();
      // 소유 말이 곁에 있으면 대여할 필요가 없다. 마구간/도난 중이면 대여가 임시 수단.
      if (!S.horse.rented && !horsePresent(own))
        opts.push({ label: `🐎 말 빌리기 (${HORSE_RENT_COST}냥, 이동 속도 2.6배)`, fn: () => {
          if (p.gold < HORSE_RENT_COST) { toast(`역참지기: “말값 ${HORSE_RENT_COST}냥이 없으면 빌려줄 수 없소.” (금화 부족)`); return; }
          p.gold -= HORSE_RENT_COST; S.horse.rented = true; S.horse.mounted = true; p.meditating = false;
          toast("🐎 말을 빌려 탔다. 거점 경계를 걸어 나가면 야외 길이 이어진다. 내리려면 상호작용(E)", 4200);
        }});
      if ((S.horse.rented || horsePresent(own)) && !S.horse.mounted)
        opts.push({ label: own && horsePresent(own)
            ? `🐎 ${own.name}에 타기` : "🐎 말에 다시 타기",
          fn: () => mountHorse() });
      if (S.horse.mounted) opts.push({ label: "말에서 내리기", fn: () => {
        S.horse.mounted = false; toast("말에서 내렸다. 말은 곁에 있다 (상호작용으로 다시 타기)"); } });
      if (S.horse.rented) opts.push({ label: "역참에 대여 말 반납하기", fn: () => {
        S.horse.rented = false; S.horse.mounted = false; toast("역참에 대여 말을 반납했다"); } });
      opts.push(...stationHorseOptions(showMenu)); // 구매·이름·마구간·여물·치료·되팔기·도난 회수
      opts.push(...stationCarriageOptions(showMenu,
        () => enterWilderness(0, 1))); // 역참 마차 (road-events.js)
      opts.push({ label: "🧭 길 안내 듣기 (가까운 거점 방향)", fn: () => {
        const pw = playerWorldPos();
        // 실제 중국 위경도(하버사인) 기반 리(里)와 여정 시간 — "동쪽으로 약 ○○리, 걸어서 ~ / 말로 ~".
        const near = nearestHubs(pw.x, pw.z, 3).filter((h) => h.id !== S.locationId).map((h) => {
          const g = hubGeo(h.id), hw = hubWorldPos(h.id);
          const km = g ? worldHubKm(pw.x, pw.z, g, GEOGRAPHY) : h.dist * GAME_KM_PER_METER;
          const li = kmToLi(km);
          const dir = hw ? bearingName(hw.x - pw.x, hw.z - pw.z) : "";
          return `${h.name}은 ${dir}으로 ${formatLi(km)} — 걸어서 ${travelTimePhrase(li)}, 말로 ${travelTimePhrase(li, "horse")}`;
        });
        toast("역참지기: “" + near.join(". ") +
          ". 경계를 그 방향으로 걸어 나가면 닿소. 지도(M)와 나침반을 보시오.”", 5200);
      }});
      showMenu("역참·길목 — 빌리거나, 사서 내 말로 키우거나", opts);
      return;
    }
  }
  // 사파 조직 금고·장물 창고 건물 자체 (org-vault.js). 핵심 구역에
  // 실제로 들어가야 닿고, 외인은 장부 대신 금고를 여는 행동만 가능하다.
  if (tryOrgVaultInteract(showMenu)) return;
  // 장서각·비급각 서가: 건물 안에 들어가야 열리고, 장서각지기가 바로
  // 곁에 있으면 아래 NPC 메뉴(정식 열람·전수 안내)가 먼저다 (martial.js).
  if (tryLibraryInteract(showMenu)) return;
  // 실내 탁자/침상 자리: 가까이 서면 앉아 식사·취침 메뉴 (indoor.js)
  if (tryIndoorInteract(showMenu)) return;
  // 연무대 상호작용 지점: 목인항(수련)·의뢰 게시판 (arena-pilot.js). NPC 대화보다 먼저다.
  if (tryArenaStationInteract(showMenu)) return;
  // 소림 약초밭 솟음·채집(herbGame 파일럿): 2.6m 안에 뽑을 약초가 있으면 지점 메뉴보다 먼저 뽑는다
  if (tryHerbGameInteract()) return;
  // 거점 생활키트 지점: 약초밭·연단로·다탁·바둑판·만두·골동품 좌판 (courtyard-pilot.js)
  if (tryCourtyardStationInteract(showMenu)) return;
  for (const n of S.npcs) {
    if (!n.active || n.dead || n.downed || n.pos.distanceTo(p.pos) >= 2.4) continue;
    const grat = S.ledger.find((e) => e.subject === n.id && e.kind === "gratitude" && !e.settled);
    // 문파원/외인 생활 액션 분기 (23번): 사문 안쪽 NPC의 시설·의뢰·전수·
    // 대련은 소속·허락 범위로 갈리고, 막히면 이유가 메뉴 대사로 드러난다.
    const sectLifeCtx = currentSectLife(locationById(S.locationId));
    const sectLife = sectLifeCtx?.life || null;
    const sectInner = !!sectLife && isSectInnerNpc(n);
    const sectBlocked = (label, action) => opts.push({
      label: `${label} — ${sectLife.relation === "member" ? "지금은 불가" : "외인은 불가"}`,
      fn: () => toast(`${n.name}: “${sectLife.reasons[action]}.”`, 4600),
    });
    const opts = [...storyMenuOptions(n, showMenu), // ★ 주이야기 인물 메뉴 (맨 앞)
      ...roadEventMenuOptions(n), ...roadsideMenuOptions(n, showMenu)]; // 표행 호위·통행료·기연, 길가 객잔·민가 용무
    opts.push(...boatMenuOptions(n)); // 선원·승객·수적·정박 중 뱃사공 (river.js)
    opts.push(...tabooPursuitMenuOptions(n)); // 토벌대 속죄/뇌물 거부 (taboo-aftermath.js)
    // 연무대 파일럿: 심판의 친선 비무 / 소문꾼의 소문·기연 단서 (arena-pilot.js)
    if (n.arenaRole === "spar_master" && sectInner && sectLife && !sectLife.actions.duel)
      sectBlocked("⚔ 친선 비무 신청", "duel");
    else
      opts.push(...arenaNpcMenuOptions(n, showMenu));
    // 거점 생활키트 NPC 메뉴: 약초승·차 장인·바둑 노인·좌판 주인·소문 (courtyard-pilot.js)
    opts.push(...courtyardNpcMenuOptions(n, showMenu));
    // 항주 어부(hz_fisher): 낚시 이야기·영물 소문 · 낚싯대 던지기 (fishing.js)
    opts.push(...fishingNpcMenuOptions(n));
    // 역참지기·마방 주인에게만 말·마차 메뉴 (npc-menus 게이트).
    // 예전에는 중괄호 누락으로 마차 메뉴가 모든 NPC에게 붙었다.
    if (menuAllowed("station_horse", n))
      opts.push(...stationHorseOptions(showMenu));
    if (menuAllowed("station_carriage", n))
      opts.push(...stationCarriageOptions(showMenu,
        () => enterWilderness(0, 1)));
    if (n.surrendered && n.pirateIdx === undefined)
      opts.push({ label: "🙏 항복을 받아준다 (무장 해제·풀어주기)", fn: () => {
        n.surrendered = false; n.fleeT = 6; n.disposition = Math.min(100, n.disposition + 10);
        const loot = isVillain(n) ? 15 : 0;
        if (loot) p.gold += loot;
        p.standing = clampStanding(p.standing + 3);
        toast(`${n.name}의 항복을 받았다.${loot ? ` 빼앗은 장물 ${loot}냥 회수.` : ""} 평판 +3`, 3800);
        checkTitleChange();
      } });
    if (S.accusation && (n.id === "innkeeper" || n === M.hero || n.role === "martial" || n.job === "officer"))
      opts.push({ label: "📜 지목 소명하기", fn: () => vindicate() });
    // 데이터 기반 도시 의뢰: 수주 / talk 단계 진행
    const offeredQuests = questsOfferedBy(n.id);
    if (sectInner && !sectLife.actions.sectQuest &&
        offeredQuests.some((def) => !def.ledger))
      sectBlocked("📜 문파 의뢰", "sectQuest");
    for (const def of sectInner && !sectLife.actions.sectQuest
        ? offeredQuests.filter((d) => d.ledger) : offeredQuests)
      opts.push({ label: `📜 의뢰 받기: ${def.title}`, fn: () =>
        showMenu(`${n.name}: “${def.desc}”`, [
          { label: `수락한다 (보상 ${def.reward.gold || 0}냥${def.orgHubId ? "·조직 금고" : ""}${def.reward.standing ? `·평판 ${def.reward.standing > 0 ? "+" : ""}${def.reward.standing}` : ""}${def.reward.credit ? `·신용 +${def.reward.credit}` : ""}${(def.reward.items || []).map((ri) => { const d = itemDefById(ri.item); return d ? `·${d.icon}${d.name} ${ri.count}개` : ""; }).join("")}${def.ledger ? `·${def.ledger.entryKind === "gratitude" ? "은혜" : "원한"} 정산 ${def.ledger.settleAmount}` : ""})`,
            fn: () => acceptCityQuest(def.id) },
        ]) });
    for (const { def, prog } of activeCityQuests()) {
      const st = currentStageOf(def, prog);
      if (st && st.type === "talk" && st.target === n.id)
        opts.push({ label: `📜 ${def.title}: ${st.text}`, fn: () => questEvent("talk", n.id) });
    }
    // 시설 용무 (job 기준 — 열린 건물 안 NPC). 근무 시간이 아니면 닫힌다.
    const onDuty = npcOnDuty(n);
    const closedService = (label) => opts.push({
      label: `${label} (지금은 영업 종료)`,
      fn: () => toast(`${n.name}: “${npcScheduleDialogue(n) || "지금은 영업이 끝났소."}”`, 3400),
    });
    if (menuAllowed("treat", n) && onDuty && !(sectInner && !sectLife.actions.sectMeal)) {
      const freeTreat = !!perksHere()?.freeTreatment; // 핵심제자(rank 2+) 본거지 치료 무료
      opts.push({ label: freeTreat
          ? "🌿 치료받기 (사문 혜택 무료, 체력+60·내상 해소)"
          : "🌿 치료받기 (20냥, 체력+60·내상 해소)", fn: () => {
        if (!freeTreat && p.gold < 20) { toast("약방 주인: “약값 20냥이 없으면 곤란하오.” (금화 부족)"); return; }
        if (!freeTreat) p.gold -= 20;
        p.hp = Math.min(effMaxHp(), p.hp + 60); p.injuryT = 0;
        toast(freeTreat ? "🌿 사문 약방에서 치료받았다. 체력 +60, 내상 해소"
          : "🌿 약을 달여 마셨다. 체력 +60, 내상이 나았다", 3200);
      } });
    }
    if (menuAllowed("sharpen", n) && onDuty && !(sectInner && !sectLife.actions.sectMeal))
      opts.push({ label: "⚒ 검 벼리기 (25냥, 공격력+10 · 12시간)", fn: () => {
        if (p.gold < 25) { toast("대장장이: “벼리는 값 25냥은 받아야 하오.” (금화 부족)"); return; }
        p.gold -= 25; p.weaponBuffUntil = S.gameMin + 12 * 60;
        toast("⚒ 검날이 서슬 퍼렇게 섰다. 공격력 +10 (게임 시간 12시간)", 3200);
      } });
    if (menuAllowed("gamble", n) && onDuty && !(sectInner && !sectLife.actions.sectMeal))
      opts.push({ label: "🎲 노름 한 판 (10냥 걸기)", fn: () => {
        if (p.gold < 10) { toast("노름꾼: “판돈 10냥도 없으면 구경이나 하시오.” (금화 부족)"); return; }
        p.gold -= 10;
        if (Math.random() < 0.45) { p.gold += 25; toast("🎲 이겼다! 25냥을 땄다", 3000); }
        else toast("🎲 졌다… 10냥이 날아갔다. 노름은 원래 이런 법", 3000);
      } });
    // 개방 정보망: 거지·개방 제자와 정보상에게 주제별 강호 소식을 묻는다.
    // 소속/지위·신용으로 가격·도달 거리·조기 열람이 갈린다 (info-network.js).
    // 점소이 정보 거래(아래 waiter)는 객잔 소문으로 그대로 남는다.
    if (menuAllowed("gaebang_info", n) && infoProviderKind(n) &&
        !(sectInner && !sectLife.actions.sectMeal)) {
      const informantOnly = n.job === "informant" && n.role !== "beggar";
      if (informantOnly ? onDuty : npcAvailable(n))
        opts.push(...infoMenuOptions(n, showMenu));
    }
    if (menuAllowed("boat_fare", n) && onDuty && !(sectInner && !sectLife.actions.sectMeal))
      opts.push(...portBoatmanMenuOptions(n)); // 나루터 배편: 목적지·운임·승선 (river.js)
    if (!onDuty && n.job === "pharmacist") closedService("🌿 치료받기");
    if (!onDuty && n.job === "smith") closedService("⚒ 검 벼리기");
    if (!onDuty && n.job === "gambling_host") closedService("🎲 노름 한 판");
    if (!onDuty && n.job === "informant" && n.role !== "beggar")
      closedService("🗞 강호 소식 묻기");
    if (!onDuty && n.job === "boatman") closedService("⛵ 배편 타기");
    if (sectInner && !sectLife.actions.sectMeal &&
        ["pharmacist", "smith", "gambling_host", "informant", "boatman"].includes(n.job))
      sectBlocked("🏯 사문 시설 이용하기", "sectMeal");
    if (sectInner && !sectLife.actions.sectMeal &&
        infoProviderKind(n) === "gaebang" && n.job !== "informant")
      sectBlocked("🗞 개방 정보망 소식", "sectMeal");
    const shopCtx = shopContextForNpc(n);
    if (shopCtx && sectInner && !sectLife.actions.sectMeal)
      sectBlocked(`🛒 물건 사고팔기 (${SHOP_NAME[shopCtx.shop]})`, "sectMeal");
    else if (shopCtx)
      opts.push({ label: shopCtx.open
          ? `🛒 물건 사고팔기 (${SHOP_NAME[shopCtx.shop]} · ${shopCtx.hoursLabel})`
          : `🛒 물건 사고팔기 (${SHOP_NAME[shopCtx.shop]} · 영업 종료 ${shopCtx.hoursLabel})`,
        fn: () => showShopMenu(n) });
    // 스승 전수: 무림맹 지부장·표국주·문파 무인·사파 고수 등 (기연 고수는 전용 메뉴)
    if (!n.roadEventId && npcAvailable(n) && teacherArtsHere(n).length) {
      if (sectLife && sectInner && !sectLife.actions.teaching)
        sectBlocked("🙏 무공 전수 청하기", "teaching");
      else
        opts.push({ label: "🙏 무공 전수 청하기", fn: () =>
          showMenu(`${n.name}: “${sectLife?.relation === "member"
            ? "사문 무공은 공헌으로 여는 법이네." : "무공은 거저 얻는 것이 아니네."}”`,
            teacherMenuOptions(n)) });
    }
    // 문파 입문·지위·이탈 (본거지 접선 창구 NPC, sects.js)
    if (!n.roadEventId && npcAvailable(n))
      opts.push(...sectMenuOptions(n, showMenu));
    // 자기 문파 창설 신고·제자 모집 (player-sect.js)
    if (!n.roadEventId && npcAvailable(n))
      opts.push(...playerSectFoundingOptions(n, showMenu),
        ...playerSectRecruitOptions(n));
    // 산문 출입 허락 (산문지기 NPC, sect-access.js): 목적별 시간 제한 허락
    if (!n.roadEventId && npcAvailable(n))
      opts.push(...gateMenuOptions(n, locationById(S.locationId)));
    // 사파 거점 징수 (징수꾼 본인, levy.js): 통행료·자릿세·강세 패
    if (!n.roadEventId && npcAvailable(n) && menuAllowed("levy", n))
      opts.push(...levyMenuOptions(n));
    // 마교 서열전·하극상·교내 의뢰 (본산 감독/서열 상대, magyo.js)
    if (!n.roadEventId && npcAvailable(n))
      opts.push(...magyoMenuOptions(n, showMenu));
    // 현상금 확인/변제/자수 (crime.js). 범죄 메뉴 동사는 없다 — 실제 행동으로만 발생
    if (!n.roadEventId)
      opts.push(...crimeMenuOptions(n));
    // 17절 현상금 소문 추리: 객잔 점소이·주인·길손에게 수배범 이름·거점·특징·현상금을 묻는다 (world-reactions.js)
    if (!n.roadEventId)
      opts.push(...worldRumorMenuOptions(n, showMenu));
    // 금기 흔적 정화·속죄 (taboo-aftermath.js): 약방/무림맹·관아 창구만.
    // 사문 안쪽 시설이면 소속·허락 규칙을 그대로 따른다.
    if (!n.roadEventId && npcAvailable(n) && menuAllowed("taboo_purify", n)) {
      if (sectInner && !sectLife.actions.sectMeal)
        sectBlocked("🌿 금기 흔적 정화", "sectMeal");
      else if (n.job !== "pharmacist" || onDuty)
        opts.push(...tabooPurificationMenuOptions(n));
      else closedService("🌿 금기 흔적 정화");
    }
    if (!n.roadEventId && npcAvailable(n) && menuAllowed("taboo_atonement", n))
      opts.push(...tabooAtonementMenuOptions(n));
    // 사파 조직 장물 장부·금고 (org-vault.js): 지정 창구 NPC에게만.
    if (!n.roadEventId && npcAvailable(n) && menuAllowed("org_vault", n))
      opts.push(...orgVaultMenuOptions(n, showMenu));
    if (n.id === "innkeeper" && S.debt > 0)
      opts.push({ label: `💰 배상하기 (${Math.min(20, S.debt)}냥, 빚 ${S.debt}냥)`, fn: () => {
        const pay = Math.min(20, S.debt);
        if (p.gold < pay) { toast(`객잔 주인: “배상금 ${pay}냥이 없으면 얘기가 안 되오.” (금화 부족)`); return; }
        p.gold -= pay; S.debt -= pay;
        p.standing = clampStanding(p.standing + 8);
        p.credit = Math.min(100, p.credit + 2);
        p.heat = Math.max(0, p.heat - 10);
        M.innkeeper.disposition = Math.min(100, M.innkeeper.disposition + 15);
        addLedger("innkeeper", "player", "gratitude", 10, "배상받음");
        toast(`💰 ${pay}냥 배상했다. 평판 +8, 신용 +2${S.debt > 0 ? ` (남은 빚 ${S.debt}냥)` : " — 빚 청산!"}`);
        checkTitleChange();
      }});
    if (n.id === "waiter") {
      if (onDuty) opts.push({ label: "🗞 정보 거래 (10냥)", fn: () => buyInfo() });
      if (!S.quests.bandit_hunt && npcAvailable(n))
        opts.push({ label: "📜 도적 토벌 의뢰 받기 (보상 40냥)", fn: () => acceptQuest("bandit_hunt") });
    }
    if (n.id === "merchant" && !S.quests.delivery && npcAvailable(n))
      opts.push({ label: "📦 보따리 배달 의뢰 받기 (보상 40냥)", fn: () => acceptQuest("delivery") });
    if (n.id === "sapa1" && S.quests.delivery)
      opts.push({ label: "📦 보따리 전달하기", fn: () => completeQuest("delivery") });
    if (menuAllowed("meal", n)) {
      if (sectInner && !sectLife.actions.sectMeal) sectBlocked("🍚 사문 식사", "sectMeal");
      else if (onDuty) {
        opts.push({ label: perksHere()?.freeMeal ? "🍚 식사 (사문 혜택 무료, 체력+40·포만감)" : "🍚 식사 (15냥, 체력+40·포만감)", fn: () => buyMeal("meal") });
        opts.push({ label: "🍶 술 (12냥, 내공+·취기)", fn: () => buyMeal("wine") });
        if (["innkeeper", "waiter"].includes(n.job) || n.id === "innkeeper" || `${n.name || ""} ${n.roleTitle || ""}`.includes("점소이")) {
          const roomActive = innRoomActive(S.innRoom, S.locationId, S.gameMin);
          opts.push({ label: roomActive
              ? `🛏 객실 이용 중 (운기조식 가능 · ${Math.max(1, Math.round((S.innRoom.untilGameMin - S.gameMin) / 60))}시간 남음)`
              : `🛏 객실 빌리기 (${INN_ROOM_COST}냥 · 12시간, 방에서 운기조식 가능)`,
            fn: () => {
              if (roomActive) { toast(`${n.name}: “방은 이미 잡아 두셨소. 편히 운기하시오.”`, 3400); return; }
              if (p.gold < INN_ROOM_COST) { toast(`${n.name}: “객실은 ${INN_ROOM_COST}냥이오.” (금화 부족)`, 3400); return; }
              p.gold -= INN_ROOM_COST;
              S.innRoom = { hubId: S.locationId,
                untilGameMin: S.gameMin + INN_ROOM_DURATION_MIN };
              toast(`🛏 객실을 빌렸다. 12시간 동안 이 객잔 방에서 운기조식할 수 있다`, 4200);
            } });
          // 로드맵 24절: 객실을 빌린 동안에는 침상 밖에서도 무료 숙면 — 피로 0·숙면 버프
          if (roomActive)
            opts.push({ label: "😴 푹 자고 피로 풀기 (객실 · 무료 · 아침 7시 기상 · 숙면 버프)", fn: () => restPlayer("innRoom") });
        }
      } else closedService("🍚 식사·술");
    }
    if (grat && n.id === "merchant")
      opts.push({ label: "은혜 갚음을 받는다", fn: () => {
        grat.settled = true; p.gold += 25;
        toast(`행상인: “그때 은혜를 잊지 않았소, ${titleFor(p.standing)}. 이거 받으시오.” 금화 +25냥`, 4000);
      }});
    if (grat && n.id === "innkeeper" && p.hp < effMaxHp())
      opts.push({ label: "은혜의 우육면을 받는다 (체력 +40)", fn: () => {
        grat.settled = true; p.hp = Math.min(effMaxHp(), p.hp + 40);
        toast("객잔 주인: “배상해 준 정이 있으니, 뜨끈한 우육면 한 그릇 하시오.” 체력 +40", 4000);
      }});
    if ((n === M.hero || menuAllowed("duel", n)) &&
        !(S.locationId === "magyo_hq" && (n.magyoRung || n.magyoLeader || n.id === "magyo_hq_npc2"))) {
      // 비무대 전용 규칙: 둘 다 같은 비무대(연무대) 안일 때만 항목을 띄운다.
      // 밖이면 "안내" 줄도 붙이지 않는다 — 평범한 문파원 메뉴를 어지럽힙니다.
      const gate = arenaDuelGate(p.pos, n.pos, S.arenaZones || []);
      if (gate.ok) {
        if (sectInner && !sectLife.actions.duel) sectBlocked("⚔ 비무 신청", "duel");
        else opts.push({ label: "⚔ 비무 신청", fn: () => startDuel(n) });
      }
    }
    // 사문 일상 액션 (23번): 소속원은 연무장 수련·장서각·숙소 운기가
    // 열리고, 외인은 숙소·장서각이 왜 막히는지 대사로 듣는다.
    if (sectLife && sectInner) {
      const focusId = martialState().focus;
      if (sectLife.actions.arenaTraining && /연무장|지객|수제자|장로/.test(`${n.name || ""} ${n.roleTitle || ""}`))
        opts.push({ label: "🏯 연무장 실제 수련 시작 (공격 6타 · 지정 무공 숙련+, 6시간에 1회)", fn: () => {
          if (!focusId) { toast("수련할 무공을 먼저 익히고 지정하자 (☰ 상세 패널)"); return; }
          if (S.dummyTraining?.active) { toast(`🥋 ${S.dummyTraining.label || "수련"} 진행 중 — 먼저 마쳐라`, 3200); return; }
          const key = `sect_arena_${S.locationId}`;
          if (S.gameMin < (martialState().teacherCd[key] || 0)) {
            toast(`${n.name}: “오늘 연무장 수련은 여기까지네. 몸이 식은 뒤 다시 오게.”`, 3600); return;
          }
          S.dummyTraining = { active: true, kind: "action", label: "연무장 수련", hubId: S.locationId,
            hits: 0, needed: 6, artId: focusId, points: [{ x: p.pos.x, z: p.pos.z }],
            onComplete: () => {
              martialState().teacherCd[key] = S.gameMin + 360;
              const res = applyMartialGain(focusId, 12, "teacher", "sect_training");
              if (res && !res.stageUp) toast(`🏯 연무장에서 사형제와 겨루며 수련했다. 숙련 +${Math.round(res.gained)}`, 3600);
            } };
          toast("🏯 연무장 수련 시작! 공격으로 6번 직접 휘둘러라 — 다 해야 숙련이 오른다", 4200);
        } });
      if (/장서각|장경각|비급각/.test(`${n.name || ""} ${n.roleTitle || ""}`)) {
        if (sectLife.actions.library)
          opts.push({ label: "📚 서가 열람 (지정 무공 숙련+, 하루 1회)", fn: () => {
            if (!focusId) { toast("읽을 무공을 먼저 익히고 지정하자 (☰ 상세 패널)"); return; }
            const key = `sect_library_${S.locationId}`;
            if (S.gameMin < (martialState().teacherCd[key] || 0)) {
              toast(`${n.name}: “오늘 열람은 여기까지요. 내일 다시 오시오.”`, 3600); return;
            }
            martialState().teacherCd[key] = S.gameMin + 1440;
            const res = applyMartialGain(focusId, 15, "manual", "sect_library");
            if (res && !res.stageUp) toast(`📚 장서각에서 비급 주석을 읽었다. 숙련 +${Math.round(res.gained)}`, 3600);
          } });
        else sectBlocked("📚 장서각 열람", "library");
      }
      if (/지객|반당지기|수제자|장로/.test(`${n.name || ""} ${n.roleTitle || ""}`)) {
        if (sectLife.actions.sectLodging) {
          opts.push({ label: "🛏 사문 숙소에서 운기조식", fn: () => {
            if (sectLifeCtx.tier === "public") {
              toast(`${n.name}: “숙소는 산문 안쪽이네. 외문제자 숙소나 제자 숙소로 가서 운기하게.”`, 4200); return;
            }
            toggleMeditation();
          } });
          // 로드맵 24절: 사문 숙소 숙면 — 피로 0·숙면 버프 (산문 안쪽 소속원만)
          opts.push({ label: "😴 사문 숙소에서 푹 자고 피로 풀기 (아침 7시 기상 · 숙면 버프)", fn: () => {
            if (sectLifeCtx.tier === "public") {
              toast(`${n.name}: “숙소는 산문 안쪽이네. 외문제자 숙소나 제자 숙소로 가서 자게.”`, 4200); return;
            }
            restPlayer("sectDorm");
          } });
        }
        else sectBlocked("🛏 사문 숙소 이용하기", "sectLodging");
      }
    }
    // 길 묻기: 거점 내에서는 상시 방향 표시 대신 NPC에게 물어본다.
    // 퀘스트 대상이 이 거점 안에 있으면 맨 먼저 물어볼 수 있다.
    if (!S.wilderness) {
      const cost = directionCostForPlayer(npcDirectionInfo(n));
      opts.push({ label: `🧭 길 묻기${cost ? ` (길값 ${cost}냥)` : ""}`, fn: () => {
        // 스크롤 목록: 퀘스트 대상 → 명소·전각 → 주요 시설 → 그 밖 →
        // 성문 → 가까운 거점. 예전 9곳 제한으로 황학루가 잘렸다.
        const questPlace = questTargetPlace();
        const askOpts = [];
        if (questPlace && questPlace.name.split(" (")[0] !== n.name) {
          askOpts.push({ header: true, label: "📜 진행 중" });
          askOpts.push({ label: `${questPlace.name} 어디요?`,
            fn: () => askDirections(n, questPlace) });
        }
        for (const group of groupAskablePlaces(askablePlacesHere(), S.player.pos)) {
          askOpts.push({ header: true, label: group.title });
          for (const pl of group.places)
            askOpts.push({ label: `${pl.name} 어디요?`,
              fn: () => askDirections(n, pl) });
        }
        const hubs = nearbyHubPlacesHere(6);
        if (hubs.length) {
          askOpts.push({ header: true, label: "🧭 가까운 거점" });
          for (const hub of hubs)
            askOpts.push({ label: `${hub.name} 가는 길은요?`,
              fn: () => askHubDirections(n, hub) });
        }
        showMenu(`${n.name}에게 길 묻기 — 어디를 찾소? (목록을 스크롤하시오)`, askOpts);
      } });
    }
    const greeting = npcProfileGreeting(n);
    if (n.profile) {
      opts.push({ label: "👤 인물 살펴보기 (성격·출신·배경·인연)", fn: () => {
        const byId = new Map(S.npcs.filter((x) => x.profile).map((x) => [x.id, x.profile]));
        // 2026-12-31: 인사말은 이미 메뉴 머리말에 보인다. 닫힌 뒤 토스트로 같은 문구를 또 띄우지 않고
        // 메뉴 안 대화 카드로만 보여 준다.
        showMenu(profileInfoText(n.profile, byId), [
          { label: `💬 ${n.profile.name}에게 말을 건다`, fn: () =>
            showInfoCard(showMenu, `💬 ${npcCallName(n)}`, `“${greeting}”`) },
        ]);
      } });
    }
    // (2026-12-31) 메뉴 머리말에 인사말이 이미 보이므로 같은 인사말을 닫힌 뒤 토스트로 중복 노출하던
    // "말을 건다" 옵션은 제거. 더 할 말이 없는 NPC만 메뉴 안 대화 카드로 인사말을 보여 준다.
    if (opts.length === 0) {
      showMenu(`${npcCallName(n)}: “${greeting}”`, [{ label: "✓ 알겠다", fn: () => {} }]);
      return;
    }
    const growth = ensureNpcMartialGrowth(n);
    const growthLabel = growth?.label ? ` · ${growth.label}` : "";
    showMenu(`${npcCallName(n)}${growthLabel}: “${greeting}”`, opts);
    return;
  }
  { // 길가 객잔 탁자 자리: 앉아서 식사 주문/소문 듣기
    const seat = nearestRoadsideSeat();
    if (seat) {
      showMenu(`${seat.site.name} 탁자 자리 — 앉아서 쉬어 가겠소?`,
        roadsideSeatOptions(seat));
      return;
    }
  }
  if (tryPlayerSectInteract(showMenu)) return; // 자기 문파 거처: 식사/치료/수련/보관함/자금 (player-sect.js)
  if (tryHorseInteract(showMenu)) return; // 말 명령: 타기/내리기/부르기/기다리기/여물 (horse.js)
  toast("상호작용할 대상이 없다 (역참 표지 근처에서는 말 대여·구매)");
}
export function toggleDisguise() {
  const p = S.player;
  p.disguised = !p.disguised;
  updateSatgat();
  toast(p.disguised ? "삿갓을 눌러썼다. 알아보기 어려워진다" : "삿갓을 벗었다");
}
export function resolveBanditEvent(intervened) {
  const ev = S.banditEvent, p = S.player;
  if (ev.state !== "active") return;
  ev.state = "done";
  // 도적의 다음 행동도 상황으로 정한다: 개입한 상대가 강하면 달아나거나 항복하고,
  // 약해 보이면 오히려 덤빈다. 방관당한 경우(행상인만 털린 경우)는 물러난다.
  if (intervened && !M.bandit.downed && !M.bandit.dead) {
    const decision = decideForNpc(M.bandit, "combat", {
      escapeChance: 0.85, crimeSeverity: 0.5, negotiationValue: Math.min(1, p.gold / 60),
    });
    applyNpcDecision(M.bandit, decision, { hostileSeconds: 12, fleeSeconds: 8 });
    if (decision.action === "surrender")
      toast("도적: “살려주시오! 항복하겠소!” (상호작용: 항복 받기)", 3600);
    else if (decision.action === "attack")
      toast("도적: “감히 끼어들어? 너부터 베겠다!”", 3200);
  } else M.bandit.fleeT = 8;
  if (intervened) {
    p.standing = clampStanding(p.standing + 15);
    M.merchant.disposition = Math.min(100, M.merchant.disposition + 30);
    addLedger("merchant", "player", "gratitude", 30, "도적에게서 구해줌");
    toast(`⚔ 도적을 물리쳤다! 행상인: “고맙소, ${titleFor(p.standing)}!” 평판 +15 (행상인에게 말 걸면 은혜를 갚는다)`, 4000);
  } else if (S.faction === "jeongpa") {
    p.standing = clampStanding(p.standing - 10);
    toast("…행상인의 비명을 뒤로하고 지나쳤다. 정파의 이름이 부끄럽다. 평판 -10", 3600);
  } else {
    toast("행상인이 도적에게 털렸다. 강호는 원래 그런 곳이다", 3000);
  }
  checkTitleChange();
}
