// sim.js — 시뮬레이션 스텝 (고정 틱)
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { DASH_COOLDOWN, DASH_COST, DASH_DURATION, DASH_SPEED, GAME_MIN_PER_DAY, GRAVITY, HERO_SPEED, LIGHTNESS_REGEN, MOVE_SPEED, WATER_RUN_MIN_SPEED, currentLightnessProfile, currentPlayerAxes, isVillain } from "./rules.js";
import { HORSE_SPEED } from "./data.js";
import { M, S, effMaxHp, effMaxQi, isDrunk, isRestBuffed, isSatiated } from "./state.js";
import { LIGHTNESS_QI, addFatigue, canHoldWaterWalk, clampPlayerVitals, dashQiTickCost, dashSpeedFactorForQi, fatiguePerSec, hpRegenPerSec, isNightHour, qiRegenPerSec, spendQi } from "./vitality-rules.js";
import { adjustMoveForSlope, fallOutcome, groundHeight, resolveColliders, resolveCollidersSwept, slideVelocityAt, slopeSpeedFactor, terrainAt, waterAt } from "./physics.js";
import { spawnBrother } from "./hub-chunk.js";
import { enterWilderness, updateWilderness } from "./wilderness.js";
import { toast } from "./ui.js";
import { spreadRumors, updateTraces } from "./systems.js";
import { camYaw, input, joy, keys } from "./input.js";
import { downNpc, downPlayer, hurtPlayer, recoverPlayer, resolveBanditEvent, showMenu, toggleDisguise, toggleMeditation, tryAttack, tryDash, tryInteract, tryLeap, tryTechnique } from "./actions.js";
import { moveNpcToward, navLineClear } from "./pathfinding.js";
import { clampToBuildingInterior, npcCollideRadius, openBuildingAt } from "./wall-clearance.js";
import { updateQuestReach } from "./quests.js";
import { updateSectAlert } from "./hostility.js";
import { alightRide, updateRoadEvents } from "./road-events.js";
import { clampPlayerToDeck, keepNpcOnDeck, resolveBoatHullCollisions, updateBoatVoyage } from "./river.js";
import { applyNpcDecision, decideForNpc, revengeDueDecision } from "./behavior.js";
import { saveGame } from "./save.js";
import { heightText } from "./distance.js";
import { ensureAllNpcMartialGrowth, ensureNpcMartialGrowth, gainNpcCombatGrowth, martialMeditationTick, npcCombatStats } from "./martial.js";
import { npcScheduleState, scheduleWanderRadius } from "./schedule.js";
import { insideRoadsideInn, roadsideResidentLabelVisible, shelteredAtRoadside, updateRoadsideInns } from "./roadside-inn.js";
import { objectJosa, subjectJosa, topicJosa } from "./josa.js";
import { playSfx, updateFootsteps } from "./audio.js";
import { canExitHubAtHeight, isAboveLocalGround, isNearLocalGround } from "./height-rules.js";
import { npcInWater, pickNpcWanderSpot } from "./npc-grounding.js";
import { WEATHER_ANNOUNCE, climateInputHere, currentWeatherEffects, shelterActivity, updateWeather, weatherExposureDrain } from "./weather.js";
import { updateMagyo } from "./magyo.js";
import { updateCrime } from "./crime.js";
import { currentMountSpeed, updateHorse } from "./horse.js";
import { updateStory } from "./story.js";
import { updateArmed } from "./armed.js";
import { updatePlayerSect } from "./player-sect.js";
import { updateFrontline } from "./frontline.js";
import { updateWildlife } from "./wildlife.js";
import { updateTabooAftermath } from "./taboo-aftermath.js";
import { updateSectDiscipline } from "./sects.js";
import { updateArenaChallenge, updateDummyTraining } from "./arena-pilot.js";
import { updatePlumClimb, plumClimbLandingSafe, updateHerbGame, updateArcheryGame } from "./courtyard-pilot.js";
import { updateMasteryRuntime } from "./mastery-runtime.js";
import { disperseHostiles, recoverGraceActive } from "./down-recovery.js";
import { reactWitnessesToDown } from "./witness-reaction.js";
import { updateFishing } from "./fishing.js";
import { canWaterWalk, waterWalkDrainPerSec, isFishingHub, WATER_WALK } from "./fishing-rules.js";
import { JUMP_CHARGE_MAX_SEC, dashEnergyTickCost, dashShouldContinue, uiInputFocused } from "./movement.js";
import { waterStateAt } from "./water-state.js";
import { isOnImperialRoad, nearestImperialRoad, roadSpeedFactor } from "./imperial-road.js";
import { updateWorldReactions } from "./world-reactions.js";
import { safeElapsedGameMin } from "./time-scale.js";

// 날씨 노출 런타임 상태 (세이브 제외): 직전 틱 야외 노출 여부(전환 토스트 1회용), 한기 경고 쿨다운
let weatherExposedPrev = false;
let weatherColdWarnT = 0;
const EXPOSURE_HP_FLOOR = 1; // 코어 weather.ts EXPOSURE_HP_FLOOR 미러

export function step(dt) {
  const p = S.player;
  const cancelCharge = () => { p.leapCharging = false; p.leapChargeT = 0; };
  if (!S.started || S.mapOpen || (S.wilderness && S.wilderness.eventWaiting)) { cancelCharge(); return; } // 소속 선택 전/지도/사건 선택 중 정지
  if (S.menuOpen) { // 대화 메뉴 중에는 세계가 멈추고, 쌓인 입력은 버린다 (메뉴 너머 공격/상호작용 방지)
    input.attack = input.technique = input.interact = input.dash = input.leap = false;
    input.disguise = input.meditate = false;
    cancelCharge();
    return;
  }
  S.tick++;
  if (S.tick % 900 === 0) saveGame(); // 자동 저장: 30초마다 (지속성, docs/spec-review.md)
  // 쓰러짐·회복 유예 중에는 어떤 경로로도 적대가 다시 붙지 않는다
  // (문파 경계·추격·토벌·무장 단속이 hostileT를 다시 켜도 여기서 푼다).
  if (recoverGraceActive(p))
    disperseHostiles(S.npcs, p.pos,
      { duelOpponent: S.duel ? S.duel.opponent : null });
  updateQuestReach(); // 야외 조사 지점 도달 판정
  updateSectAlert(dt); // 문파/세력 경계·경고·적대 단계
  const rideMove = updateRoadEvents(dt); // 표행·녹림·기연 + 동승 이동
  if (updateBoatVoyage(dt) === "arrived") return; // 배 항해·수적 (river.js). 도착하면 거점 로드로 스텝 종료
  updateRoadsideInns(); // 길가 객잔 상주 NPC 스폰/정리 + 간단 의뢰 완료 판정
  updateMagyo(dt); // 마교 서열전 링아웃·항복·교내 의뢰·하극상 도전장 (본산 소속원만)
  updateCrime(dt); // 현상금 식음·추격자 예고/도래·무단침입 감지 (crime.js)
  updateTabooAftermath(dt); // 정파 토벌대 예고/도래·해결 (taboo-aftermath.js)
  updateSectDiscipline(); // 악행 누적 규율 경고→최후통첩→강제 파문 (sects.js, 1시간 스로틀)
  updateStory(); // 주이야기 1막 회수 전투 제압 판정 (story.js)
  updateArmed(dt); // 무장 단속: 경고→유예→치안 담당 공격 (armed.js)
  updateWildlife(dt, hurtPlayer); // 야외 산짐승 스폰·행동·반격 (wildlife.js)
  // 게임 시간 전진: 실제 dt초 × 배속 / 60 = 게임 분 (코어 time.ts 미러)
  const elapsedGameMin = safeElapsedGameMin(dt, S.timeScale);
  S.gameMin += elapsedGameMin;
  updateFrontline(); // 접경 전선 일일 진행: 사건·함락/탈환·예고 소문 (frontline.js)
  updatePlayerSect(); // 자기 문파 일일 정산: 유지비·제자 수입/이탈 (player-sect.js)
  // 날씨 전진 (docs/weather.md): 만료/기후 구역 변경 시 다시 굴리고 알린다
  const weatherChanged = updateWeather();
  if (weatherChanged) toast(WEATHER_ANNOUNCE[weatherChanged], 4200);
  const wx = currentWeatherEffects();

  // 행동불능/내상 타이머
  if (p.downed) { p.downT -= dt; if (p.downT <= 0) recoverPlayer(); }
  if (p.injuryT > 0) p.injuryT -= dt;
  if (p.recoverGraceT > 0) p.recoverGraceT = Math.max(0, p.recoverGraceT - dt);
  // 이동 입력: 키보드(WASD) + 조이스틱, 카메라 기준 (행동불능 중 불가, 내상 중 저하)
  let ix = p.downed ? 0 : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
  let iz = p.downed ? 0 : (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + joy.y;
  if (isDrunk() && (ix || iz)) { // 취기: 이동 방향이 흔들린다
    const sway = Math.sin(S.tick * 0.06) * 0.35;
    const rx = ix * Math.cos(sway) - iz * Math.sin(sway);
    iz = ix * Math.sin(sway) + iz * Math.cos(sway); ix = rx;
  }
  const len = Math.hypot(ix, iz);
  if (len > 0.12) p.meditating = false; // 움직이면 운기 중단
  if (len > 0.12 && S.ride) alightRide("스스로 내렸다"); // 움직이면 동승 종료
  // 이동 방향 (카메라 기준). 경공 대시 방향 결정에도 쓴다.
  let moveWx = 0, moveWz = 0;
  if (len > 0.12) {
    const s = Math.min(1, len);
    ix = ix / len * s; iz = iz / len * s;
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    moveWx = ix * cos + iz * sin; moveWz = -ix * sin + iz * cos;
  }
  // 행동 명령: 경공 대시(Space)와 도약(Shift)은 별도 동작이다.
  // ── 모으기 도약 (#5068): 누르는 동안 웅크려 기를 모으고, 떼면 톡=낮게 / 만충=경지 최대 높이로 발사 ──
  const chargeWater = waterAt(p.pos.x, p.pos.z);
  const swimmingNow = waterStateAt(chargeWater, { feetY: p.pos.y,
    groundY: groundHeight(p.pos.x, p.pos.z, p.pos.y) }).mode === "swim";
  const aboardNow = !!(S.boatVoyage && S.boatVoyage.state !== "anchored");
  const uiFocusedNow = uiInputFocused();
  const groundedForCharge = p.pos.y <= groundHeight(p.pos.x, p.pos.z, p.pos.y) + 0.05;
  const canChargeHere = !p.downed && !S.horse.mounted && !swimmingNow && !aboardNow &&
    !uiFocusedNow && p.vy <= 0 && groundedForCharge;
  if (input.leap) { // 누른 순간(엣지)
    input.leap = false;
    if (canChargeHere) { p.leapCharging = true; p.leapChargeT = 0; }
    else if (!p.leapCharging && !groundedForCharge && !uiFocusedNow) tryLeap(0); // 공중 벽차기 등 기존 즉시 동작
  }
  if (p.leapCharging) {
    if (!input.leapHeld) { // 떼면 발사
      const holdSec = p.leapChargeT;
      p.leapCharging = false; p.leapChargeT = 0;
      if (canChargeHere) tryLeap(holdSec);
    } else if (!canChargeHere && p.leapChargeT > 0) { // 조건 이탈(공중·말·쓰러짐·물·배·UI) → 취소
      p.leapCharging = false; p.leapChargeT = 0;
    } else {
      p.leapChargeT = Math.min(JUMP_CHARGE_MAX_SEC, p.leapChargeT + dt);
    }
  }
  if (input.dash) { tryDash(moveWx, moveWz); input.dash = false; }
  if (input.attack) { tryAttack(); input.attack = false; }
  if (input.technique) { tryTechnique(moveWx, moveWz); input.technique = false; }
  if (input.interact) { tryInteract(); input.interact = false; }
  if (input.disguise) { toggleDisguise(); input.disguise = false; }
  if (input.meditate) { toggleMeditation(); input.meditate = false; }

  const groundedBefore = p.pos.y <= groundHeight(p.pos.x, p.pos.z, p.pos.y) + 0.05 && p.vy <= 0;
  const dashing = p.dashT > 0 && !p.downed;
  // 경공 경지 배율: 지상 이동 속도(범인 0..12 는 정확히 1.0 → 기존 이동 그대로)
  const lightnessProfile = currentLightnessProfile();
  const moveSpeedScale = lightnessProfile.moveSpeedScale;
  // 답수무흔(踏水無痕): 항주 운하 파일럿 — 경공 절정 초입(점수 64) 이상 + 기력이 있으면 수면(y=surfaceY)을 밟고 선다.
  // 낮은 경지(범인~일류)는 물 충돌에 막히고, 대시로 스쳐 들어가도 멈추면 가라앉아 기슭으로 밀려난다 (투명 잠금 없음).
  const fishHub = !S.wilderness && isFishingHub(S.locationId);
  const canWalkWater = fishHub && canWaterWalk(lightnessProfile.lightness);
  // 답수무흔은 기력과 함께 내공도 있어야 유지된다 (내공 0이면 풀려 헤엄쳐 건넌다 — 이동이 막히지는 않는다)
  const onWaterWalk = canWalkWater && p.energy > WATER_WALK.minEnergy && canHoldWaterWalk(p.qi) && !p.downed && !S.horse.mounted;
  const moveFromX = p.pos.x, moveFromZ = p.pos.z;
  let totalDx = 0, totalDz = 0;
  const applyMove = (dx, dz, lightness) => {
    // 경사 판정: 급경사(35° 초과)는 걸어 오를 수 없고 등고선으로 미끄러진다.
    // 경공 대시/공중에서는 급경사도 오른다.
    const adj = adjustMoveForSlope(p.pos, dx, dz, lightness);
    p.pos.x += adj.dx; p.pos.z += adj.dz;
    totalDx += adj.dx; totalDz += adj.dz;
    return adj;
  };
  if (dashing) {
    // 경공 대시: 고정 방향으로 빠르게 미끄러진다. 오르막에서는 조금 느려지지만
    // 급경사도 오르고, 거친 노면 영향도 받지 않는다.
    const t = terrainAt(p.pos.x, p.pos.z, p.pos.y);
    const uphill = t.gx * p.dashDirX + t.gz * p.dashDirZ;
    // 내공 0 안전망: 경공 자체는 기력이 있으면 계속되지만 88% 속도로 약해진다 (dashSpeedFactorForQi)
    const spd = DASH_SPEED * (p.dashSpeedFactor || 1) * dashSpeedFactorForQi(p.qi) * wx.dashFactor *
      (uphill > 0 ? 1 / (1 + uphill * 0.55) : 1);
    applyMove(p.dashDirX * spd * dt, p.dashDirZ * spd * dt, true);
    p.yaw = Math.atan2(p.dashDirX, p.dashDirZ);
    p.dashT = Math.max(0, p.dashT - dt);
    if (p.dashT <= 0) p.dashSpeedFactor = 1;
  } else if (len > 0.12) {
    // 도보/승마: 경사·거친 노면(길 밖 바위·수풀)이 속도를 깎는다.
    const t = terrainAt(p.pos.x, p.pos.z, p.pos.y);
    const mlen = Math.hypot(moveWx, moveWz) || 1;
    const uphill = (t.gx * moveWx + t.gz * moveWz) / mlen;
    const wading = S.horse.mounted ? 1
      : waterStateAt(waterAt(p.pos.x, p.pos.z), { feetY: p.pos.y,
          groundY: groundHeight(p.pos.x, p.pos.z, p.pos.y), waterWalk: onWaterWalk }).speedFactor; // 물속에서는 느리다 (답수무흔은 수면 위를 걷는다)
    // 관도 발걸음 보너스: 잘 닦인 관도(quality > 0.3) 위를 걸으면 최대 +10%.
    // 길 밖 야생은 그대로(벌점 없음) — 곧은 지름길은 여전히 빠를 수 있다.
    let roadFactor = 1;
    if (S.wilderness && !S.horse.mounted) {
      const w = S.wilderness;
      const road = nearestImperialRoad(w.worldX0 + p.pos.x, w.worldZ0 + p.pos.z, 9);
      if (isOnImperialRoad(road)) roadFactor = roadSpeedFactor(road.quality);
    }
    const spd = (S.horse.mounted ? (currentMountSpeed() ?? HORSE_SPEED) : MOVE_SPEED * moveSpeedScale) * wx.moveFactor *
      (p.injuryT > 0 ? 0.6 : 1) * slopeSpeedFactor(uphill, t.rough && !S.horse.mounted) * wading * roadFactor;
    applyMove(moveWx * spd * dt, moveWz * spd * dt, !groundedBefore);
    p.yaw = Math.atan2(moveWx, moveWz);
  }
  if (p.dashCooldownT > 0) p.dashCooldownT = Math.max(0, p.dashCooldownT - dt);
  // ── 누르는 동안 이어지는 경공 (#5068): 매 틱 쓴 만큼만 기력을 소모하고, 떼면 최소 스텝 뒤 종료 ──
  // 최대 지속은 DASH_DURATION 그대로(더 길어지지 않는다) · 풀홀드 총 소모 = DASH_COST.
  if (p.dashHold) {
    const holdDashCost = DASH_COST * (p.dashCostFactor || 1);
    if (dashing) {
      p.energy = Math.max(0, p.energy - dashEnergyTickCost(holdDashCost, dt));
      // 경공은 기력 주 소모 + 내공 소량 소모 (사용자 [#9085]) — 풀 대시 1.8, 쓴 만큼만
      p.qi = spendQi(p.qi, dashQiTickCost(dt, DASH_DURATION));
    }
    const usedSec = DASH_DURATION - p.dashT;
    const keepGoing = dashing && dashShouldContinue({
      held: !!input.dashHeld, usedSec, energy: p.energy,
      downed: p.downed, mounted: S.horse.mounted,
    });
    if (!keepGoing) {
      p.dashT = 0; p.dashSpeedFactor = 1;
      p.dashHold = false;
      p.dashCooldownT = Math.max(p.dashCooldownT, DASH_COOLDOWN); // 종료하면 기존 쿨다운
    }
  }
  // 급비탈 미끄러짐: 서 있을 수 없는 경사에서는 아래로 미끄러진다 (대시 중 제외).
  if (groundedBefore && !dashing && !S.horse.mounted && !p.downed) {
    const sv = slideVelocityAt(p.pos.x, p.pos.z, p.pos.y);
    if (sv.vx || sv.vz) {
      applyMove(sv.vx * dt, sv.vz * dt, true);
      p.pos.y = groundHeight(p.pos.x, p.pos.z, p.pos.y + 0.55);
      if ((p.slideToastT || 0) <= 0) {
        toast("⛰ 급비탈이라 미끄러진다! 산길로 가거나 경공으로 오르자", 2200);
        p.slideToastT = 4;
      }
    }
  }
  if (p.slideToastT > 0) p.slideToastT -= dt;
  if (S.wilderness && rideMove?.ride) updateWilderness(rideMove.dx, rideMove.dz);
  else if (S.wilderness && (totalDx || totalDz)) updateWilderness(totalDx, totalDz);
  if (!S.wilderness) {
    // 거점 경계를 걸어 나가면 야외로 전환 (산 정상 등 높은 곳에서는 불가: 산을 내려와야 한다)
    // 주의: 이탈 임계값을 두면 안 된다. 도보 한 틱 이동량(5.5/30≈0.183m)이
    // 임계값 0.2m보다 작아 클램프에 갇혀 영원히 못 나가는 보이지 않는 벽이 됐다
    // (2026-12-26 버그). 경계를 조금이라도 넘으면 바로 전환한다.
    const b = S.bounds;
    if ((p.pos.x < b.minX || p.pos.x > b.maxX || p.pos.z < b.minZ || p.pos.z > b.maxZ) && canExitHubAtHeight(p.pos.y, S.hubBaseY)) {
      const dirX = p.pos.x < b.minX ? -1 : p.pos.x > b.maxX ? 1 : 0;
      const dirZ = p.pos.z < b.minZ ? -1 : p.pos.z > b.maxZ ? 1 : 0;
      enterWilderness(dirX || Math.sin(p.yaw), dirZ || Math.cos(p.yaw));
    } else {
      p.pos.x = Math.max(b.minX, Math.min(b.maxX, p.pos.x));
      p.pos.z = Math.max(b.minZ, Math.min(b.maxZ, p.pos.z));
    }
  }
  resolveCollidersSwept(p.pos, 0.42, p.pos.y, moveFromX, moveFromZ,
    { skipWater: dashing || onWaterWalk || !!waterAt(p.pos.x, p.pos.z) });

  // 중력/지면 (지붕·담장·탁자 윗면 포함) + 낙하 피해.
  // 절벽 아래 평지에 떨어지면 큰 피해, 비탈에 착지하면 미끄러지며 충격이 줄어든다.
  // 물 위 달리기: 경공 대시 속도를 유지하는 동안 수면을 밟고 달린다.
  const prevY = p.pos.y;
  const water = waterAt(p.pos.x, p.pos.z);
  const onWater = water && ((dashing && DASH_SPEED >= WATER_RUN_MIN_SPEED) || onWaterWalk) &&
    p.pos.y <= water.surfaceY + 0.6;
  let ground = groundHeight(p.pos.x, p.pos.z, prevY);
  if (onWater) ground = Math.max(ground, water.surfaceY);
  // 수영: 깊은 물에서는 수면 아래 SWIM_SUBMERGE까지 가라앉아 하반신이 잠긴다.
  // 진입(가라앉음)·탈출(기슭으로 올라섬) 모두 튀지 않게 완만히 높이를 맞춘다.
  const ws = waterStateAt(water, { feetY: prevY, groundY: ground,
    waterWalk: onWaterWalk, dashing, mounted: S.horse.mounted,
    aboard: !!(S.boatVoyage && S.boatVoyage.state !== "anchored"), downed: p.downed });
  p.waterMode = ws.mode;
  p.swimming = ws.mode === "swim";
  if (p.swimming) p.swimExit = true; // 기슭에 완전히 올라설 때까지 유지
  if (ws.mode === "swim" && p.vy <= 0) {
    const dy = ws.feetY - p.pos.y;
    p.pos.y += Math.max(-3 * dt, Math.min(3 * dt, dy));
    p.vy = 0; p.airPeakY = null;
  } else if (p.swimExit && p.vy <= 0 && p.pos.y < ground) {
    p.pos.y = Math.min(ground, p.pos.y + 3 * dt); // 기슭으로 걸어 나오며 서서히 올라선다
    if (p.pos.y >= ground) p.swimExit = false;
    p.vy = 0; p.airPeakY = null;
  } else if (p.pos.y > ground || p.vy > 0) {
    if (p.airPeakY == null) p.airPeakY = p.pos.y;
    p.airPeakY = Math.max(p.airPeakY, p.pos.y);
    p.vy -= GRAVITY * dt;
    p.pos.y += p.vy * dt;
    // 착지 판정은 이동 전 발 높이 기준 지면으로 한다. 이동 후 높이로 재면
    // 빠른 낙하에서 한 틱에 플랫폼 윗면 아래 0.55m 넘게 파고들어
    // groundHeight가 그 플랫폼을 제외해 테라스를 뚫고 땅속까지 떨어진다.
    let g2 = groundHeight(p.pos.x, p.pos.z, prevY);
    if (onWater) g2 = Math.max(g2, water.surfaceY);
    if (p.vy <= 0 && prevY >= g2 - 0.55 && p.pos.y <= g2) {
      const drop = (p.airPeakY ?? p.pos.y) - g2;
      const landing = terrainAt(p.pos.x, p.pos.z, g2 + 0.55);
      let out = fallOutcome(drop, onWater ? 0 : landing.grade);
      // 소림 매화장 경공 등반 코스 안 바닥 낙하는 체력 피해·쓰러짐 없음 (실패하면 즉시 재도전)
      if ((out.damage > 0 || out.downed) && !onWater && plumClimbLandingSafe(p.pos.x, p.pos.z))
        out = { damage: 0, downed: false, slid: out.slid, effectiveDrop: out.effectiveDrop };
      p.pos.y = g2; p.vy = 0; p.airPeakY = null;
      if (drop > 1.1 && !onWater) playSfx("land", Math.min(1.25, 0.45 + drop / 7));
      if (out.downed && !p.downed) {
        p.hp = 0; toast(`💥 ${heightText(drop)} 아래로 떨어졌다! 중상으로 행동불능…`, 4000);
        downPlayer("fall");
      } else if (out.damage > 0 && !p.downed) {
        p.hp -= out.damage; p.hurtT = 0.3;
        toast(out.slid
          ? `⛰ 비탈을 미끄러져 내려왔다. 체력 -${out.damage}`
          : `💥 ${heightText(drop)} 낙하! 체력 -${out.damage}`, 3200);
        if (p.hp <= 0) downPlayer("fall");
      } else if (out.slid && drop > 3 && !p.downed) {
        toast("⛰ 비탈을 미끄러져 무사히 내려왔다", 1800);
      }
    } else if (!S.wilderness && p.pos.y < S.hubBaseY && !p.swimming) { p.pos.y = S.hubBaseY; p.vy = 0; p.airPeakY = null; } // 땅속 방지 안전망 (수영 중 잠김은 예외)
  } else { p.pos.y = ground; p.airPeakY = null; }
  resolveColliders(p.pos, 0.42, p.pos.y, { skipWater: dashing || onWaterWalk || !!waterAt(p.pos.x, p.pos.z) }); // 낙하 후에도 벽 안에 남지 않게
  if (!S.wilderness && p.pos.y < S.hubBaseY && !p.swimming) p.pos.y = S.hubBaseY;
  // ── 답수무흔(踏水無痕) 수면 밟기 · 기력 소모 (못 밟는 자는 수영) ──
  let waterWalking = false;
  if (fishHub) {
    const wz = waterAt(p.pos.x, p.pos.z);
    const standingOnSurface = !!(wz && onWaterWalk && p.pos.y <= wz.surfaceY + WATER_WALK.surfaceEps &&
      p.pos.y >= wz.surfaceY - WATER_WALK.surfaceEps);
    if (standingOnSurface) {
      waterWalking = true;
      p.sinkT = 0;
      p.energy = Math.max(0, p.energy - waterWalkDrainPerSec(lightnessProfile.lightness) * dt);
      p.qi = spendQi(p.qi, LIGHTNESS_QI.waterWalkPerSec * dt); // 답수무흔도 내공을 초당 1 소모한다
      if (!S.waterWalk) S.waterWalk = { on: true, x: p.pos.x, z: p.pos.z, energy: p.energy };
      else { S.waterWalk.on = true; S.waterWalk.x = p.pos.x; S.waterWalk.z = p.pos.z; S.waterWalk.energy = p.energy; }
      if (p.energy <= 0) toast("⚡ 기력이 바닥나 답수무흔이 풀렸다 — 가라앉는다!", S.testMode ? 900000 : 2600);
      else if (p.qi <= 0) toast("🌊 내공이 바닥나 답수무흔이 풀렸다 — 헤엄쳐 건너자 (운기조식으로 내공을 채우자)", S.testMode ? 900000 : 3200);
    } else if (S.waterWalk && S.waterWalk.on) S.waterWalk.on = false;

    // 물 위를 밟지 못하는 경지는 헤엄쳐 건넌다 (2026-12-31 수영 도입으로
    // 예전의 기슭 밀려나기·진입 차단은 없앴다). 답수무흔은 수면 위를 걷는 상위 이동이다.
    p.sinkT = 0;
  } else {
    if (S.waterWalk) S.waterWalk.on = false;
    p.sinkT = 0;
  }
  resolveBoatHullCollisions(); // 정박 객선·수적 배 선체는 수영 중에도 고체다 (river.js)
  clampPlayerToDeck(); // 승선 중에는 갑판 난간 밖으로 나가지 않는다 (river.js)
  updatePlumClimb(dt); // 전 거점 매화장 실제 코스: 착지 판정·타이머·낙하 초기화·완주
  updateArcheryGame(dt); // 궁도 실제 사격: 사선 조준 흔들림·이탈 취소
  updateDummyTraining(dt); // 목인항 실제 타격 수련: 타격 수 도달 시 완료
  updateHerbGame(dt); // 소림 약초밭 솟음·채집 미니게임: 약초 성장·라운드 타이머·종료
  updateFishing(dt, !!keys.KeyF); // 항주 답수무흔·만년화리 낚시: 던지기·입질·힘겨루기 (holding F = 감기)
  updateMasteryRuntime(dt); // 실연: 매화장 사범 등반·목각인형 강도 차등 타격 (플레이어 등반 런 불변)
  // 발걸음/말발굽: 실제 이동 거리 누적 (경공 대시·공중에서는 없음)
  {
    const moved = Math.hypot(totalDx, totalDz);
    const groundedNow = p.vy === 0 &&
      p.pos.y <= groundHeight(p.pos.x, p.pos.z, p.pos.y) + 0.06;
    updateFootsteps(moved, moved / dt, S.horse.mounted,
      groundedNow && !dashing && !p.downed);
    updateHorse(dt, S.horse.mounted && groundedNow ? moved : 0); // 숙련·지구력·도난·말 위치 (horse.js)
  }

  // ── 날씨 야외 노출 (비·폭우·눈): 체력·기력 손실 + 지붕/객잔 피난 회복 ──
  // 규칙은 코어 src/core/weather.ts weatherExposureDrain 미러(테스트 대조).
  // 실내 = 열린 건물 발자국 안(openBuildingAt), 야외 = 길가 객잔·민가 안전 반경 또는 폐사찰 지붕 아래(shelteredAtRoadside).
  // 노출 중에는 평시 체력 자연회복(+0.8/s, 운기조식 +3.5/s)·기력 회복을 멈춘다.
  const shelteredNow = S.wilderness ? shelteredAtRoadside()
    : !!openBuildingAt(S.openBuildings, p.pos.x, p.pos.z, p.pos.y);
  const climateNow = climateInputHere();
  const exposure = weatherExposureDrain(wx, {
    sheltered: shelteredNow,
    neigongRankOrScore: currentPlayerAxes().innerQi,
    terrain: climateNow.terrain, lat: climateNow.lat, elev: climateNow.elevation,
    intensity: wx.intensity, downed: p.downed, frozen: S.timeScale === 0,
  });
  const wetStorm = wx.kind === "rain" || wx.kind === "storm" || wx.kind === "snow";
  const exposedHp = exposure.hpPerSec > 0;
  const sheltering = shelteredNow && wetStorm && !p.downed;
  // 전환 토스트는 한 번씩만: 야외로 나가 젖기 시작할 때(노출 문구) → 지붕 아래로 들어올 때(피난 문구)
  if (wetStorm && exposedHp) {
    if (!weatherExposedPrev && exposure.label)
      toast(exposure.label, S.testMode ? 900000 : 4200);
    weatherExposedPrev = true;
  } else if (sheltering && weatherExposedPrev) {
    weatherExposedPrev = false;
    toast("🏠 처마 아래로 들어왔다. 비바람이 그치고 몸이 녹는다", S.testMode ? 900000 : 4200);
  } else if (!wetStorm && !p.downed && !(S.timeScale === 0)) {
    weatherExposedPrev = false;
  }
  // ── 체력·내공 회복 (로드맵 24절, 수치는 src/game/vitality-rules.js) ──
  // HP 자연 회복은 아주 느리게(배부름 0.05/초 · 피난처 0.08/초), 운기조식만 3.0/초.
  // 내공은 평상시 0.45/초로 더디게, 운기조식 중에는 11/초로 빠르게 찬다.
  const restBuffedNow = isRestBuffed();
  if (p.meditating && !p.downed) martialMeditationTick(dt); // 운기조식: 지정 무공 수련 (체력·내공 회복은 아래)
  const qiRegen = qiRegenPerSec({
    meditating: p.meditating, exposed: exposedHp, downed: p.downed, sheltered: shelteredNow,
    waterWalking, frozen: S.timeScale === 0, restBuffed: restBuffedNow,
    qiRegenBonus: p.qiRegenBonus || p.energyRegenBonus || 0,
  });
  if (qiRegen > 0 && p.qi < effMaxQi()) p.qi = Math.min(effMaxQi(), (p.qi || 0) + qiRegen * dt);
  const hpRegen = hpRegenPerSec({
    meditating: p.meditating, satiated: isSatiated(), sheltering,
    exposed: exposedHp, downed: p.downed,
  });
  if (hpRegen > 0) p.hp = Math.min(effMaxHp(), p.hp + hpRegen * dt);
  if (exposedHp) {
    // 자연 날씨 피해는 체력 1 아래로 내리지 않는다(즉사 방지). 저체력이면 한기 경고.
    p.hp = Math.max(EXPOSURE_HP_FLOOR, p.hp - exposure.hpPerSec * dt);
    if (p.hp <= 15 && weatherColdWarnT <= 0) {
      weatherColdWarnT = 12;
      toast("🥶 한기와 피로로 몸이 떨린다 — 지붕 아래로 피하십시오", S.testMode ? 900000 : 4200);
    }
  }
  if (weatherColdWarnT > 0) weatherColdWarnT = Math.max(0, weatherColdWarnT - dt);
  // 피난처 온기: 비·폭우·눈을 피해 지붕 아래 있으면 기력 회복 (HP 온기는 위 hpRegen 의 shelter 항목)
  if (sheltering) p.energy = Math.min(p.maxEnergy || 100, p.energy + 0.8 * dt);
  if (exposure.energyPerSec > 0) // 노출 중에는 기력 회복을 멈추고 손실만 적용 (황사 포함)
    p.energy = Math.max(0, p.energy - exposure.energyPerSec * dt);
  else if (!waterWalking) // 답수무흔으로 수면을 밟는 동안은 기력이 회복되지 않고 줄기만 한다
    p.energy = Math.min(p.maxEnergy || 100,
      p.energy + (LIGHTNESS_REGEN + (p.energyRegenBonus || 0)) * dt);
  // ── 피로도 누적 (로드맵 24절): 도보 이동·경공·야간 활동이 초당 쌓인다 (피격·타격·초식은 actions.js) ──
  const movedNow = Math.hypot(totalDx, totalDz) > 0.0005;
  const fatigueRate = fatiguePerSec({
    moving: movedNow, mounted: S.horse.mounted, dashing, night: isNightHour(S.gameMin),
  });
  if (fatigueRate > 0) p.fatigue = addFatigue(p.fatigue, fatigueRate * dt, { restBuffed: restBuffedNow });
  clampPlayerVitals(p, S.gameMin); // 피로 상한이 줄면 현재 hp·qi도 유효 상한 안으로
  if (p.qiEmptyToastT > 0) p.qiEmptyToastT = Math.max(0, p.qiEmptyToastT - dt);
  if (dashing && !(p.qi > 0) && (p.qiEmptyToastT || 0) <= 0) { // 스팸 없는 1회 안내 (25초 쿨다운)
    p.qiEmptyToastT = 25;
    toast("🌀 내공이 바닥났다 — 경공은 기력만으로 이어 가고 수면 밟기(답수무흔)는 풀린다. 운기조식으로 내공을 채우자", S.testMode ? 900000 : 3600);
  }
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.techniqueCd = Math.max(0, (p.techniqueCd || 0) - dt);
  if (p.guardT > 0) {
    p.guardT = Math.max(0, p.guardT - dt);
    if (p.guardT <= 0) p.guardFactor = 1;
  }
  if (p.dashT <= 0) p.dashSpeedFactor = 1;
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  // NPC 무공 성장: 새로 스폰된 인물도 1초 안에 성장 상태가 붙는다.
  if (S.tick % 30 === 0) ensureAllNpcMartialGrowth();
  updateWorldReactions(dt); // 17절 살아 있는 강호 반응: 구경꾼 집결·정파 경고/참전·사파 보복 타이머

  // NPC 행동 (역할별). 큰 거점에서는 먼 NPC를 간소화한다 (성능):
  // 55m 밖은 6틱, 110m 밖은 18틱에 한 번 몰아서 움직이고(동선은 계속 진행),
  // 이름표는 38m, 몸 메시는 85m 안에서만 보인다.
  // 야외 길가 민가·객잔 거주 NPC 이름표는 실내 또는 문 앞 문턱에서만 (2027-01-02):
  // 밖에서 보면 벽·현판을 뚫고 건물 간판 위로 이름표가 비쳐 보이던 문제 — 부지별로 한 번만 찾는다.
  const roadsideSitesById = S.roadsideSites && S.roadsideSites.length
    ? new Map(S.roadsideSites.map((s) => [s.id, s])) : null;
  for (let npcIdx = 0; npcIdx < S.npcs.length; npcIdx++) {
    const n = S.npcs[npcIdx];
    const distP = n.pos.distanceTo(p.pos);
    // 날씨 시야: 안개·폭우에서는 이름표와 몸이 더 가까이서야 보인다
    if (n.mesh.label) {
      let labelOn = distP < (n.job === "story" ? 85 : 38) * Math.max(0.4, wx.visibility);
      const site = labelOn && n.roadsideInnId && roadsideSitesById
        ? roadsideSitesById.get(n.roadsideInnId) : null;
      if (site) labelOn = roadsideResidentLabelVisible(site.kind || "inn",
        p.pos.x - site.x, p.pos.z - site.z);
      n.mesh.label.visible = labelOn;
    }
    if (n.active && !n.dead) n.mesh.group.visible = distP < 85 * Math.max(0.55, wx.visibility);
    let npcDt = dt;
    if (distP > 55 && n.fleeT <= 0 && !(n.hostileT > 0)) {
      const stride = distP > 110 ? 18 : 6;
      if ((S.tick + npcIdx) % stride !== 0) continue;
      npcDt = dt * stride;
    }
    n.swingT = Math.max(0, n.swingT - npcDt);
    n.hitT = Math.max(0, (n.hitT || 0) - npcDt);
    n.attackCd = Math.max(0, n.attackCd - npcDt);
    n.witnessCooldownT = Math.max(0, (n.witnessCooldownT || 0) - npcDt);
    n.witnessReactionT = Math.max(0, (n.witnessReactionT || 0) - npcDt);
    n.callHelpT = Math.max(0, (n.callHelpT || 0) - npcDt);
    n.wrCommitT = Math.max(0, (n.wrCommitT || 0) - npcDt); // 17절: 참전·보복 대원이 재판단으로 물러나지 않는 시간
    n.alertT = Math.max(0, (n.alertT || 0) - npcDt);
    if (!n.active || n.dead) continue;
    if (n.downed) { // 행동불능 후 정신 차리고 회복 (죽은 게 아니다)
      n.downT -= npcDt;
      if (n.downT <= 0) {
        if (n.job === "wanted" || n.wantedResolved) {
          // 붙잡힌 수배범은 일어나지 않는다. 명부에서 은퇴했고
          // 새 수배범은 며칠 뒤 다른 거점에 재배치된다 (npc-life.js).
          n.downed = false; n.dead = true; n.active = false; n.hp = 0;
          if (n.mesh?.group) n.mesh.group.visible = false;
          toast(`📜 ${n.name}${topicJosa(n.name)} 관아로 압송됐다. 이 수배범은 다시 나타나지 않는다.`, 3600);
        } else {
          n.downed = false; n.hp = n.maxHp; n.mesh.group.rotation.z = 0; n.mesh.group.position.y = n.pos.y;
          if (n === M.hero) S.hero.state = "patrol";
          toast(`${n.name}${subjectJosa(n.name)} 정신을 차렸다`);
        }
      }
      continue;
    }
    if (n.witnessAttackT > 0 && n.witnessTargetId) {
      // 사망 목격자가 NPC 가해자를 제한 시간만 쫓아 제압한다.
      n.witnessAttackT = Math.max(0, n.witnessAttackT - npcDt);
      const target = S.npcs.find((x) => x.id === n.witnessTargetId &&
        x.active && !x.dead && !x.downed);
      if (!target || n.witnessAttackT <= 0) {
        n.witnessTargetId = null; n.witnessAttackT = 0;
      } else {
        const d = target.pos.clone().sub(n.pos); d.y = 0;
        if (d.length() > 1.6) {
          moveNpcToward(n, target.pos.x, target.pos.z, 3.8, npcDt);
        } else if (n.attackCd <= 0) {
          n.attackCd = 1.1; n.swingT = 0.3;
          target.hp -= npcCombatStats(n, HERO_SPEED, 7).damage;
          target.hitT = 0.3;
          if (target.hp <= 0) {
            downNpc(target, { killer: n, legitimate: isVillain(target),
              severity: 0.8 });
            n.witnessTargetId = null; n.witnessAttackT = 0;
          }
        }
        n.mesh.group.position.copy(n.pos);
        continue;
      }
    }
    if (n.demoLock) { // 실연(매화장 경공 등반·목인 강도 차등 타격): 위치·방향은 mastery-runtime 이 정한다
      n.mesh.group.position.copy(n.pos);
      if (n.demoYaw != null) n.mesh.group.rotation.y = n.demoYaw;
      n.mesh.armR.rotation.x = n.swingT > 0 ? -2.2 * Math.sin(n.swingT / 0.3 * Math.PI) : 0;
      continue;
    }
    if (n.poisonT > 0) { // 독·암기 초식: 약화만, 체력 1 아래로는 내리지 않는다
      n.poisonT = Math.max(0, n.poisonT - npcDt);
      n.hp = Math.max(1, n.hp - (n.poisonDps || 0) * npcDt);
      if (n.poisonT <= 0) {
        n.poisonDps = 0; n.poisonSourceArtId = null;
      }
    }
    if (n.surrendered) { // 항복한 NPC는 무기를 버리고 그 자리에 머문다
      n.mesh.group.position.copy(n.pos);
      continue;
    }
    if (n === M.hero || n === M.bandit || n === M.brother) continue; // 아래 전용 AI
    if (S.duel && S.duel.opponent === n) continue; // 비무 AI는 아래에서
    if (n.hostileT > 0) continue; // 반격 AI는 아래 전투 블록에서
    if (n.roadEventId) continue; // 길 위 사건 NPC는 road-events가 대열로 움직인다
    if (n.onBoat) { n.mesh.group.position.copy(n.pos); continue; } // 선원·승객은 갑판에 머문다 (river.js가 실어 나른다)
    if (n.guardDuty && S.sectAlert && (S.sectAlert.stage === 1 || S.sectAlert.stage === 2)) continue; // 문지기 감시 중
    let speed = n.speed || 0.9, dest = null;
    if (n.fleeT > 0) { // 맞으면 플레이어 반대쪽으로 도망
      if (n.wrApproach) delete n.wrApproach; // 경고 중이던 정파인도 겁먹으면 이 도주가 우선한다
      n.fleeT -= npcDt;
      speed = 3.4 * (ensureNpcMartialGrowth(n)?.speedFactor || 1);
      const fleeFrom = n.witnessReactionT > 0 && n.witnessFleeFrom
        ? { x: n.witnessFleeFrom.x, z: n.witnessFleeFrom.z } : p.pos;
      dest = n.pos.clone().add(n.pos.clone().sub(
        new THREE.Vector3(fleeFrom.x, n.pos.y, fleeFrom.z)).setY(0)
        .normalize().multiplyScalar(6));
    } else if (n.wrApproach) { // 17절: 정파인 경고→참전 접근 (world-reactions.js)
      const dx = p.pos.x - n.pos.x, dz = p.pos.z - n.pos.z, dd = Math.hypot(dx, dz) || 1;
      const keep = Number.isFinite(n.wrApproach.keep) ? n.wrApproach.keep : 3.6;
      if (dd > keep + 0.5) {
        dest = { x: p.pos.x - (dx / dd) * keep, z: p.pos.z - (dz / dd) * keep };
        speed = n.wrApproach.speed || 3.2;
      } else {
        n.mesh.group.rotation.y = Math.atan2(dx, dz); // 다가와 멈춰 서서 노려본다
      }
    } else if (n.wrGather) { // 17절: 구경꾼 원형 집결 (6~9m 슬롯으로 다가가 전투 중심을 바라본다)
      const g = n.wrGather;
      const gd = Math.hypot(g.x - n.pos.x, g.z - n.pos.z);
      if (gd > 0.55) { dest = { x: g.x, z: g.z }; speed = g.speed || 2.7; }
      else n.mesh.group.rotation.y = Math.atan2(g.cx - n.pos.x, g.cz - n.pos.z);
    } else if (n.memories.length && p.standing <= -35 && n.role === "commoner" &&
               n.pos.distanceTo(p.pos) < 4 &&
               decideForNpc(n, "encounter", { crimeSeverity: 0.6, witnessed: true }).action === "flee") {
      // 마두를 보면 대개 피하지만, 겁·악명·거리에 따라 얼어붙어 지켜보기도 한다
      speed = 2.2;
      dest = n.pos.clone().add(n.pos.clone().sub(p.pos).setY(0).normalize().multiplyScalar(5));
    } else {
      // 시간대 일과 (schedule.js): 활동이 바뀌면 앵커(집/시전/홍등가/일터)를
      // 향해 실제로 걸어간다. 근무·순찰 시간에는 기존 route 동선을 탄다.
      const sched = n.schedule ? npcScheduleState(n) : null;
      // 비·폭우·눈·황사: 여가/밤나들이 NPC는 처마·집으로 모인다 (동선 영향)
      const activity = shelterActivity(sched ? sched.activity : "work",
        sched ? sched.profile : null, wx);
      n.weatherShelter = activity !== (sched ? sched.activity : "work");
      if (n.scheduleActivity !== activity) {
        n.scheduleActivity = activity;
        n.path = null; n.routePauseT = 0; n.wanderT = 0; n._routeKey = null;
      }
      const useRoute = n.route && n.route.length &&
        (activity === "patrol" || activity === "work");
      n._routeWp = null;
      if (useRoute) {
        n.scheduleCommute = false;
        // 순찰은 밤에도 돈다. 밤에는 동선을 거꾸로 돌아 낮과 다른 얼굴을 보인다.
        const nightPatrol = activity === "patrol" &&
          (sched.phase === "밤" || sched.phase === "새벽");
        const route = nightPatrol ? [...n.route].reverse() : n.route;
        const routeKey = nightPatrol ? "night" : "day";
        if (n._routeKey !== routeKey) {
          n._routeKey = routeKey;
          let best = 0, bestD = Infinity;
          route.forEach(([rx, rz], i) => {
            const d = (rx - n.pos.x) ** 2 + (rz - n.pos.z) ** 2;
            if (d < bestD) { bestD = d; best = i; }
          });
          n.routeIdx = best;
        }
        if (n.routePauseT > 0) { n.routePauseT -= npcDt; dest = null; }
        else {
          const [rx, rz] = route[n.routeIdx % route.length];
          if (Math.hypot(rx - n.pos.x, rz - n.pos.z) < 0.85) {
            n.routeIdx = (n.routeIdx + 1) % route.length;
            n.routePauseT = nightPatrol ? 0.5 + Math.random() * 1.5
              : 2 + Math.random() * 4;
            dest = null;
          } else { dest = { x: rx, z: rz }; n._routeWp = [rx, rz]; }
        }
        speed = Math.min(n.speed || 1.05, 1.2); // 순찰·근무 동선은 걷는 속도
      } else {
        const anchor = n.schedule ? n.schedule.anchors[activity] : null;
        const center = anchor || n.home;
        const wr = (n.schedule ? scheduleWanderRadius(n, activity)
          : (n.wanderRadius ?? 2)) * (wx.shelter ? 0.45 : 1); // 궂은 날엔 처마 밑에 모여 배회 반경 축소
        const distAnchor = Math.hypot(center.x - n.pos.x, center.z - n.pos.z);
        if (distAnchor > Math.max(1.4, wr * 0.6)) {
          // 통근: 앵커까지 이동 (원거리 추상은 아래 이동 처리에서)
          dest = { x: center.x, z: center.z };
          n.scheduleCommute = true;
          speed = Math.min(Math.max(n.speed || 0, 1.15), 1.3); // 통근도 걷는 속도 (뛰지 않는다)
        } else {
          n.scheduleCommute = false;
          n.wanderT -= npcDt;
          if (n.wanderT <= 0) {
            // 늘 움직이기만 하면 전원이 바쁘게 뛰어다니는 것처럼 보인다:
            // 절반쯤은 제자리에서 쉬며 대기 동작을 한다.
            if (Math.random() < 0.45) {
              n.wanderT = 4 + Math.random() * 7;
              n.target = null;
            } else {
              n.wanderT = 4 + Math.random() * 5;
              // 배회 목표는 설 수 있는 자리만 고른다: 물(운하·연못)·0.6m 넘는 단차·충돌체 속 제외.
              // (기존에는 사각형 안 아무 점이나 골라 항주 어부·운하변 주민이 물로 걸어 들어갔다)
              const spot = pickNpcWanderSpot(center, wr, n.pos.y);
              n.target = spot
                ? new THREE.Vector3(spot.x, center.y ?? n.home.y, spot.z)
                : null;
            }
          }
          dest = wr === 0 ? null : n.target;
          // 실내 배회(중앙 = 앵커/집)면 배회 목표를 벽 안쪽 1m 상자로 제한한다 (벽 뚫림 방지 [#732])
          if (n.target) {
            const hb = openBuildingAt(S.openBuildings, center.x, center.z, n.pos.y);
            if (hb) {
              const cl = clampToBuildingInterior(hb, n.target.x, n.target.z);
              n.target.x = cl.x; n.target.z = cl.z;
            }
          }
          speed = Math.min(n.speed || 0.8, 1.0); // 배회는 천천히
        }
      }
    }
    if (dest) {
      speed *= wx.npcMoveFactor; // 궂은 날에는 NPC 발걸음도 느려진다
      if (n.fleeT > 0) { // 도망은 직선으로 (길 찾으며 도망치면 어색하다)
        const d = dest.clone().sub(n.pos); d.y = 0;
        if (d.length() > 0.2) {
          d.normalize();
          const adj = adjustMoveForSlope(n.pos, d.x * speed * npcDt, d.z * speed * npcDt);
          n.pos.x += adj.dx; n.pos.z += adj.dz;
          resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), n.pos.y);
          n.mesh.group.rotation.y = Math.atan2(d.x, d.z);
        }
        n.pos.y = groundHeight(n.pos.x, n.pos.z, n.pos.y + 0.55);
      } else if (n.scheduleCommute && distP > 85) {
        // 원거리 추상 처리: 메시가 보이지 않는 거리에서는 직선으로 진행해
        // 인구 구성이 실제로 바뀌게 한다 (사라졌다 나타나는 게 아니다).
        const d = new THREE.Vector3(dest.x - n.pos.x, 0, dest.z - n.pos.z);
        const len = d.length();
        if (len > 0.05) {
          const prevX = n.pos.x, prevZ = n.pos.z;
          const stepLen = Math.min(len, speed * npcDt);
          n.pos.x += d.x / len * stepLen;
          n.pos.z += d.z / len * stepLen;
          n.mesh.group.rotation.y = Math.atan2(d.x, d.z);
          // 멀리서 직선으로 오는 동안 열린 건물 벽을 지나칠 수 있다 → 매번 충돌을 풀어 카메라 앞에 벽 속에서 나타나지 않게 한다 ([#732]).
          // 예전에는 distP <= 105 일 때만 풀어서, 그보다 먼 NPC 가 책상·탁자·향로·성문 누각 속을 그냥 지나갔다
          // (2027-01-02 전 29거점 관통 전수조사). 원거리 통근 NPC 는 소수라 매 틱 1회 충돌 해소는 싸다.
          resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), n.pos.y);
          n.pos.y = groundHeight(n.pos.x, n.pos.z, n.pos.y + 0.55);
          // 통근 직선 이동도 물에 들어가지 않는다 (먼 직선 이동은 충돌 해소를 건너뛰므로).
          if (npcInWater(n.pos.x, n.pos.z, n.pos.y)) {
            n.pos.x = prevX; n.pos.z = prevZ;
            n.pos.y = groundHeight(n.pos.x, n.pos.z, n.pos.y + 0.55);
          }
        }
        n.path = null;
      } else {
        // 통근은 보이는 거리(85m)까지 A*로 벽·문을 돌아간다
        const remain = moveNpcToward(n, dest.x, dest.z, speed, npcDt,
          n.scheduleCommute ? { abstractBeyond: 85 } : undefined);
        // 배회 목표 영역에 닿으면 목표를 비워 제자리에서 쉰다.
        // 닿은 뒤에도 같은 점을 계속 노리면 앞뒤 진동이 된다.
        if (!n.scheduleCommute && n.target && remain <= 0.65) n.target = null;
        // 물·벽·단차에 막혀 닿을 수 없는 route 웨이포인트(예: 운하 위 좌표)는 잠시 뒤
        // 다음 웨이포인트로 넘겨 동선이 영원히 멈추지 않게 한다.
        if (n._routeWp && n._blockedTarget &&
            Math.hypot(n._blockedTarget.x - n._routeWp[0], n._blockedTarget.z - n._routeWp[1]) < 0.5) {
          n.routeIdx = (n.routeIdx + 1) % n.route.length;
          n.routePauseT = 1 + Math.random();
          n._blockedTarget = null; n._routeWp = null;
        }
      }
    }
    n.mesh.group.position.copy(n.pos);
    n.mesh.armR.rotation.x = n.swingT > 0 ? -2.2 * Math.sin(n.swingT / 0.3 * Math.PI) : 0;
  }

  // 순찰 협객 AI: 객잔 거점에서만 (순찰 → 경고 → 제압 전투)
  if (!S.wilderness && S.locationId === "inn_village" && M.hero && !M.hero.dead && !M.hero.downed) {
    const h = S.hero, n = M.hero;
    const distP = n.pos.distanceTo(p.pos);
    const moveToward = (tx, tz, speed, opts) =>
      moveNpcToward(n, tx, tz, speed, dt, opts); // A* 추격
    if (h.state === "patrol") {
      const [wx, wz] = h.waypoints[h.wp];
      moveToward(wx, wz, 1.2); // 협객 순찰도 걷는 속도
      if (Math.hypot(wx - n.pos.x, wz - n.pos.z) < 0.85) h.wp = (h.wp + 1) % h.waypoints.length;
    } else if (h.state === "warn") {
      moveToward(p.pos.x, p.pos.z, 2.6, { combat: true });
      h.timer -= dt;
      if (distP > 20 || isAboveLocalGround(p.pos.y, S.hubBaseY, 2.4)) { h.state = "patrol"; toast("협객이 혀를 차며 순찰로 돌아갔다"); }
      else if (h.timer <= 0) {
        // 경고 후에도 협객이 판단한다: 한 번 더 기회를 줄 수도, 바로 제압할 수도 있다.
        h.warnCount = (h.warnCount || 0) + 1;
        const decision = decideForNpc(n, "witnessed_crime", {
          crimeSeverity: 0.45 + h.warnCount * 0.25, duty: 0.75, witnessed: true,
        });
        if (decision.action === "warn" && h.warnCount < 2) {
          h.timer = 2.5;
          toast("⚔ 협객: “마지막 경고요. 물러나시오!”", 2600);
        } else if (decision.action === "watch" || decision.action === "ignore") {
          h.state = "patrol";
          toast("협객이 혀를 차며 순찰로 돌아갔다");
        } else {
          h.state = "fight";
          toast("⚔ 협객: “말로 해선 안 되겠군. 제압하겠소!”", 2800);
        }
      }
    } else if (h.state === "duel") {
      const stats = npcCombatStats(n, HERO_SPEED, 6);
      if (distP > 1.6) moveToward(p.pos.x, p.pos.z, stats.speed, { combat: true });
      else if (n.attackCd <= 0 && !p.downed) {
        n.attackCd = 1.1 * stats.cooldownFactor; n.swingT = 0.3;
        hurtPlayer(stats.damage); // 비무 패배는 downPlayer에서 선언 처리
        gainNpcCombatGrowth(n, 0.25);
      }
    } else if (h.state === "fight" && recoverGraceActive(p)) {
      h.state = "patrol"; h.loseT = 0; // 쓰러진 상대는 제압을 마치고 순찰로 돌아간다
    } else if (h.state === "fight") {
      const lost = distP > 20 || isAboveLocalGround(p.pos.y, S.hubBaseY, 2.4); // 도주/지붕으로 목격 끊기
      h.loseT = lost ? h.loseT + dt : 0;
      if (h.loseT > 4) {
        h.state = "patrol"; h.loseT = 0;
        toast("협객을 따돌렸다. 하지만 소문과 악명은 남는다", 3200);
      } else if (distP > 1.6) {
        moveToward(p.pos.x, p.pos.z, npcCombatStats(n, HERO_SPEED, 7).speed, { combat: true });
      } else if (isNearLocalGround(p.pos.y, S.hubBaseY, 2.0) && n.attackCd <= 0) {
        const stats = npcCombatStats(n, HERO_SPEED, 7);
        n.attackCd = 1.0 * stats.cooldownFactor; n.swingT = 0.3;
        toast("협객의 검에 베였다!", 1200);
        hurtPlayer(stats.damage);
        gainNpcCombatGrowth(n, 0.25);
      }
    } // down/dead는 공통 행동불능 처리에서 복귀/영구 사망
    if (!n.downed && !n.dead) n.mesh.group.position.copy(n.pos);
    n.mesh.armR.rotation.x = n.swingT > 0 ? -2.2 * Math.sin(n.swingT / 0.3 * Math.PI) : 0;
  }

  // 도적 행패 이벤트: 객잔 거점에서만
  if (!S.wilderness && S.locationId === "inn_village" && M.bandit && (M.bandit.dead || M.bandit.downed) && S.banditEvent.state !== "done")
    S.banditEvent.state = "done"; // 의뢰 등으로 먼저 쓰러진 경우
  if (!S.wilderness && S.locationId === "inn_village" && M.bandit && !M.bandit.dead && !M.bandit.downed) {
    const ev = S.banditEvent, n = M.bandit;
    if (ev.state === "waiting") {
      ev.timer -= dt;
      if (ev.timer <= 0) {
        ev.state = "active"; ev.timer = 25;
        toast("❗ 도적이 행상인을 위협하고 있다! (공격으로 개입할 수 있다)", 3800);
      }
    } else if (ev.state === "active") {
      const d = M.merchant.pos.clone().sub(n.pos); d.y = 0;
      if (d.length() > 1.4) {
        moveNpcToward(n, M.merchant.pos.x, M.merchant.pos.z, 2.4, dt);
      } else {
        ev.shoveT -= dt;
        if (ev.shoveT <= 0) { ev.shoveT = 2.5; n.swingT = 0.3; toast("도적: “돈 내놔!” 행상인: “살려주시오!”", 1800); }
      }
      if (n.pos.distanceTo(p.pos) < 11) ev.witnessed = true;
      ev.timer -= dt;
      if ((ev.witnessed && n.pos.distanceTo(p.pos) > 17) || ev.timer <= 0)
        resolveBanditEvent(false); // 방관
    } else if (n.fleeT > 0) {
      n.fleeT -= dt;
      const d = n.pos.clone().sub(p.pos); d.y = 0; d.normalize();
      const fleeSpeed = 3.6 * (ensureNpcMartialGrowth(n)?.speedFactor || 1);
      const adj = adjustMoveForSlope(n.pos, d.x * fleeSpeed * dt,
        d.z * fleeSpeed * dt);
      n.pos.x += adj.dx; n.pos.z += adj.dz;
      resolveColliders(n.pos, npcCollideRadius(S.doorZones, n.pos.x, n.pos.z), 0);
      n.mesh.group.rotation.y = Math.atan2(d.x, d.z);
    }
    n.mesh.group.position.copy(n.pos);
    n.mesh.armR.rotation.x = n.swingT > 0 ? -2.2 * Math.sin(n.swingT / 0.3 * Math.PI) : 0;
  }

  // 비무 상대(사파) AI / 복수자 AI
  {
    const combatMove = (n, speed, dmg) => {
      // 쓰러짐·회복 유예 중에는 공식 대결 상대를 빼고 아무도 쫓아오지 않는다
      if (recoverGraceActive(p) && !(S.duel && S.duel.opponent === n)) {
        if (n.fleeT > 0) { // 흩어지는 중이면 반대쪽으로 물러난다 (복수자 등)
          n.fleeT -= dt;
          const fd = n.pos.clone().sub(p.pos); fd.y = 0;
          if (fd.length() > 0.01) {
            fd.normalize();
            n.pos.x += fd.x * 3.6 * dt; n.pos.z += fd.z * 3.6 * dt;
            n.mesh.group.rotation.y = Math.atan2(fd.x, fd.z);
          }
        }
        n.mesh.group.position.copy(n.pos);
        return;
      }
      const stats = npcCombatStats(n, speed, dmg); // NPC 무공 성장 반영
      const d = p.pos.clone().sub(n.pos); d.y = 0;
      // 벽 뒤 플레이어는 A*로 돌아서 쫓아온다. 가까워도 벽이 막으면 공격하지 않는다.
      if (d.length() > 1.6 || !navLineClear(n.pos.x, n.pos.z, p.pos.x, p.pos.z, n.pos.y)) {
        moveNpcToward(n, p.pos.x, p.pos.z, stats.speed, dt, { combat: true });
      } else if (n.attackCd <= 0 && !p.downed) {
        n.attackCd = 1.1 * stats.cooldownFactor; n.swingT = 0.3;
        playSfx("swing", 0.7);
        if (!n.provokedByPlayer && !(S.duel && S.duel.opponent === n)) n.aggressor = true; // 먼저 공격한 자
        hurtPlayer(stats.damage);
        gainNpcCombatGrowth(n, 0.25);
      }
      n.mesh.group.position.copy(n.pos);
      n.mesh.armR.rotation.x = n.swingT > 0 ? -2.2 * Math.sin(n.swingT / 0.3 * Math.PI) : 0;
    };
    if (S.duel && S.duel.opponent !== M.hero && !S.duel.opponent.downed && !S.duel.opponent.dead)
      combatMove(S.duel.opponent, S.duel.opponent.combatSpeed || 4.4,
        S.duel.opponent.dmg || 6); // 서열전 상대는 서열만큼 강하다 (magyo.js)
    if (S.quests.bandit_hunt && S.banditEvent.state === "done" &&
        !M.bandit.downed && !M.bandit.dead && M.bandit.pos.distanceTo(p.pos) < 9)
      combatMove(M.bandit, 4.2, 6); // 토벌 대상 도적은 가까이 가면 덤빈다
    // 반격 중인 무림인/산적 AI. 전투 중에도 주기적으로 재판단한다:
    // 밀리면 도망/항복/협상/도움 요청으로 갈리고, 의리·협기가 높으면 끝까지 싸운다.
    // (길 위 무리는 road-events가 무리 단위로, 문파 적대는 hostility가 재판단한다)
    for (const n of S.npcs)
      if (n.hostileT > 0 && n.active && !n.downed && !n.dead && n !== M.brother) {
        n.hostileT -= dt;
        n.decideT = (n.decideT || 0) - dt;
        if (n.decideT <= 0 && !n.roadEventId && n.pirateIdx === undefined && !(S.duel && S.duel.opponent === n) && !(n.wrCommitT > 0)) { // 수적은 무리 단위로 river.js가 재판단
          n.decideT = 1.6;
          const decision = decideForNpc(n, "combat", {
            homeGround: !!(S.sectAlert && S.sectAlert.stage >= 3),
            crimeSeverity: 0.6, witnessed: true,
            negotiationValue: Math.min(1, p.gold / 60),
          });
          if (decision.action !== "attack") {
            applyNpcDecision(n, decision, { fleeSeconds: 5 });
            if (decision.action === "surrender")
              toast(`${n.name}: “살려주시오! 항복하겠소!” (상호작용: 항복 받기)`, 3600);
            else if (decision.action === "negotiate")
              toast(`${n.name}: “잠깐, 말로 합시다!” 검을 거둔다.`, 3400);
            else if (decision.action === "call_help") {
              let joined = 0;
              for (const a of S.npcs)
                if (a !== n && a.active && !a.dead && !a.downed && !a.surrendered &&
                    // 살수·도적의 도움 요청에 도시 무인·협객이 합류하면 안 된다 (공범만)
                    (isVillain(n) ? a.role === "bandit"
                      : a.role === "martial" || a.role === "sapa" || a.role === "hero") &&
                    a.pos.distanceTo(n.pos) < 30) { a.hostileT = Math.max(a.hostileT || 0, 12); joined++; }
              toast(joined ? `${n.name}: “도와주시오!” 동료 ${joined}명이 달려온다!`
                : `${n.name}: “도와주시오!” 하지만 달려오는 이는 없다…`, 3600);
              n.hostileT = Math.max(n.hostileT, 4); // 도움 부른 본인은 버틴다
            } else if (decision.action === "prepare_revenge")
              toast(`${n.name}: “오늘의 원한은 잊지 않겠다…”`, 3400);
            continue;
          }
        }
        if (n.hostileT > 0) { combatMove(n, n.combatSpeed || 4.4, n.dmg || 6); keepNpcOnDeck(n); }
      }
    // 동문(같은 문파) 지원 AI: 플레이어가 적에게 공격당하면 근처 같은 문파원이 달려와 도와준다
    const playerSectId = S.sect && S.sect.id ? S.sect.id : null;
    if (playerSectId) {
      const threat = S.npcs.find((n) => n.hostileT > 0 && n.active && !n.downed && !n.dead &&
        n !== M.brother && n.pos.distanceTo(p.pos) < 42);
      if (threat) {
        for (const a of S.npcs) {
          if (!a.active || a.dead || a.downed || a.surrendered || a === threat || a.hostileT > 0) continue;
          const isSameSect = a.sectId === playerSectId ||
            (typeof a.id === "string" && a.id.startsWith(playerSectId + "_"));
          if (!isSameSect) continue;
          if (a.pos.distanceTo(p.pos) > 58) continue;
          if (!a._helpingSectT || a._helpingSectT <= 0) {
            toast(`${a.name}: "동문! 물러나 있으시오, 내가 돕겠소!"`, 3200);
          }
          a._helpingSectT = 3.5;
          const dx = threat.pos.x - a.pos.x, dz = threat.pos.z - a.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 2.2) {
            const stepM = Math.min(d - 1.8, (a.speed || 2.8) * 1.65 * dt);
            a.pos.x += (dx / d) * stepM;
            a.pos.z += (dz / d) * stepM;
            resolveColliders(a.pos, npcCollideRadius(S.doorZones, a.pos.x, a.pos.z), a.pos.y); // 벽 뚫고 들어가지 않게
            if (a.mesh) { a.mesh.position.x = a.pos.x; a.mesh.position.z = a.pos.z; }
          } else {
            a._helpAtkCd = (a._helpAtkCd || 0) - dt;
            if (a._helpAtkCd <= 0) {
              a._helpAtkCd = 1.1;
              const dmg = a.role === "martial" ? 11 : 6;
              threat.hp = Math.max(0, (threat.hp ?? 40) - dmg);
              if (threat.hp <= 0) {
                downNpc(threat, { killer: a, legitimate: isVillain(threat),
                  severity: 0.8 });
                toast(`${a.name}${subjectJosa(a.name)} ${threat.name}${objectJosa(threat.name)} 제압했다!`, 3200);
              }
            }
          }
        }
      }
      for (const a of S.npcs) if (a._helpingSectT > 0) a._helpingSectT -= dt;
    }
    if (S.revenge && S.revenge.state === "coming") {
      if (!S.revenge.warned && S.gameMin >= S.revenge.warnGameMin) {
        S.revenge.warned = true;
        toast("🗞 소문: 원한 맺힌 집안의 형제가 내일쯤 닿는다고 한다…", 4200);
      }
      if (S.gameMin >= S.revenge.dueGameMin && insideRoadsideInn()) {
        // 객잔 안에서는 습격이 없다: 복수자는 밖에서 기다리다 물러난다
        S.revenge.dueGameMin = S.gameMin + 120;
        toast("🏮 복수자가 객잔 안으로는 들어오지 못하고 밖에서 기다리다 물러났다…", 4200);
      } else if (S.gameMin >= S.revenge.dueGameMin) {
        const decision = revengeDueDecision();
        if (decision.action === "prepare_revenge" && (S.revenge.prepared || 0) < 2) {
          // 상대가 너무 강하면 지금 덤비지 않고 더 준비해 온다 (동료까지 데려온다)
          S.revenge.prepared = (S.revenge.prepared || 0) + 1;
          S.revenge.dueGameMin = S.gameMin + 2 * GAME_MIN_PER_DAY;
          S.revenge.warnGameMin = S.revenge.dueGameMin - GAME_MIN_PER_DAY;
          S.revenge.warned = false;
          toast("🗞 소문: 복수자가 칼을 갈며 동료를 모으고 있다고 한다…", 4200);
        } else {
          S.revenge.state = "fighting";
          spawnBrother();
          if (S.revenge.prepared) {
            M.brother.maxHp += S.revenge.prepared * 30;
            M.brother.hp = M.brother.maxHp;
            M.brother.dmg = 7 + S.revenge.prepared * 2;
          }
          toast("⚔ 복수자가 찾아왔다! “내 형제의 원한을 갚겠다!”", 4000);
        }
      }
    } else if (S.revenge && S.revenge.state === "fighting" && !M.brother.downed && !M.brother.dead) {
      combatMove(M.brother, 4.7, 7);
    }
  }


  // 증거 조사 판정 (게임 시간 기준)
  updateTraces();

  // 소문 전파 (0.5초마다 근접 검사)
  S.rumorTimer -= dt;
  if (S.rumorTimer <= 0) { S.rumorTimer = 0.5; spreadRumors(); }

  // 연무대 선제 비무 도전: 플레이어·NPC 둘 다 같은 비무대 안일 때만, 가끔 승낙/사양 메뉴로 묻는다
  // (duel-rules.js arenaChallengeEligible · arena-pilot.js updateArenaChallenge)
  updateArenaChallenge(showMenu);

  // 탁자/상자 복구
  for (const t of S.tables) if (t.broken) {
    t.respawnT -= dt;
    if (t.respawnT <= 0) { t.broken = false; t.group.rotation.z = 0; t.group.position.y += 0.25; }
  }
  if (S.chest && S.chest.looted) {
    S.chest.refillT -= dt;
    if (S.chest.refillT <= 0) {
      S.chest.looted = false; S.chest.lid.rotation.x = 0; S.chest.lid.position.z = 0;
    }
  }

  // 관아 주목도는 게임 시간으로 식고(하루 20), 평판은 주 단위로 0에 수렴 (코어 미러)
  p.heat = Math.max(0, p.heat - 20 * elapsedGameMin / GAME_MIN_PER_DAY);
  const weeks = elapsedGameMin / (GAME_MIN_PER_DAY * 7);
  if (p.standing < 0) p.standing = Math.min(0, p.standing + 3 * (p.disguised ? 2 : 1) * weeks);
  else if (p.standing > 0) p.standing = Math.max(0, p.standing - 1 * weeks);

}

