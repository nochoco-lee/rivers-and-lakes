import type { WorldState, Command } from "./types.ts";
import { commitCrime, decayWanted, driftStanding, investigateTraces, executeNpc, vindicate,
  setMeditation, damagePlayer, buyMeal, acceptQuest, abandonQuest, openParcel,
  checkQuestCompletion, effectiveMaxHp, isSatiated,
  MEDITATION_HP_PER_SEC, MEDITATION_QI_PER_SEC, LIGHTNESS_REGEN_PER_SEC,
  SATIETY_HP_REGEN_PER_SEC } from "./systems.ts";
import { gameMinutesPerTick } from "./time.ts";
import { beginTravel } from "./worldmap.ts";
import { rentHorse, returnHorse, setMounted, moveSpeed, advanceWilderness } from "./geography.ts";
import { nextRandom } from "./state.ts";
import { decayBounty } from "./crime.ts";
import { DASH_SPEED, startDash, leapVelocity } from "./lightness.ts";
import { buyHorse, horsePresent, horseSpeed, recordRiding, restHorse, sellHorse } from "./horse.ts";

export const FIXED_DT = 1 / 30;

// 경공 = 대시/질주, 도약은 별도 (lightness.ts). 에너지 회복은 더디다.

/**
 * 고정 틱 상태 전이. 같은 (state, commands)면 항상 같은 결과.
 * state를 직접 수정해 반환한다 (스냅샷 복사는 렌더러 쪽 책임).
 */
export function step(state: WorldState, commands: Command[], dt: number = FIXED_DT): WorldState {
  const p = state.player;
  for (const cmd of commands) {
    switch (cmd.type) {
      case "MOVE": {
        if (p.downed) break; // 행동불능 중에는 못 움직인다
        if (cmd.dirX !== 0 || cmd.dirZ !== 0) p.meditating = false; // 움직이면 운기 중단
        const len = Math.hypot(cmd.dirX, cmd.dirZ);
        // 말 타고 있으면 빠르다 (대여 고정, 소유 말은 품종·숙련·지구력별). 내상 중 저하.
        const mountSpd = p.mounted && horsePresent(p.ownedHorse) && !p.horseRented
          ? horseSpeed(p.ownedHorse!) : undefined;
        const speed = moveSpeed(p.mounted, p.internalInjuryTicks > 0, mountSpd);
        if (len > 0) {
          const dx = (cmd.dirX / len) * speed * dt;
          const dz = (cmd.dirZ / len) * speed * dt;
          p.position.x += dx;
          p.position.z += dz;
          // 소유 말을 타고 달린 거리만큼 숙련·지구력이 움직인다 (horse.ts)
          if (p.mounted && horsePresent(p.ownedHorse) && !p.horseRented)
            recordRiding(p.ownedHorse!, Math.hypot(dx, dz));
          // 야외에서는 월드 좌표도 함께 움직이고 거리만큼 게임 시간이 흐른다.
          // 거점에 닿으면 advanceWilderness가 도착 처리한다.
          if (state.inWilderness) advanceWilderness(state, dx, dz);
        }
        break;
      }
      case "TURN":
        p.yaw = cmd.yaw;
        break;
      case "DASH_LIGHTNESS": {
        p.meditating = false;
        const dash = { dashT: p.dashT, dashDirX: p.dashDirX, dashDirZ: p.dashDirZ,
          dashCooldownT: p.dashCooldownT };
        const r = startDash(dash, p.lightnessEnergy, cmd.dirX, cmd.dirZ, p.downed, p.mounted);
        if (r.ok) {
          p.lightnessEnergy = r.energy;
          p.dashT = dash.dashT; p.dashDirX = dash.dashDirX; p.dashDirZ = dash.dashDirZ;
          p.dashCooldownT = dash.dashCooldownT;
        }
        break;
      }
      case "JUMP":
        p.meditating = false;
        // 도약은 경공과 별도. 코어 흉내 물리: 대시 중이면 더 높이 뜬다.
        if (!p.downed) p.position.y += leapVelocity(p.dashT > 0) * 0.22;
        break;
      case "ATTACK":
        p.meditating = false;
        break; // Phase 1: 전투 판정
      case "INTERACT":
        break; // Phase 1: 대화/상호작용
      case "COMMIT_CRIME":
        commitCrime(state, cmd.crime);
        break;
      case "SET_DISGUISE":
        p.wanted.disguised = cmd.disguised;
        break;
      case "EXECUTE":
        executeNpc(state, cmd.targetId);
        break;
      case "VINDICATE":
        vindicate(state);
        break;
      case "SET_MEDITATION":
        setMeditation(state, cmd.active);
        break;
      case "SET_TIME_SCALE":
        if (cmd.scale > 0) state.timeScale = cmd.scale;
        break;
      case "BUY_MEAL":
        buyMeal(state, cmd.kind);
        break;
      case "ACCEPT_QUEST":
        acceptQuest(state, cmd.kind);
        break;
      case "ABANDON_QUEST":
        abandonQuest(state, cmd.kind);
        break;
      case "OPEN_PARCEL":
        openParcel(state);
        break;
      case "TRAVEL":
        beginTravel(state, cmd.toLocationId, nextRandom(state)); // (구) 지도 선택 이동. 방향 이동으로 대체됨
        break;
      case "RENT_HORSE":
        rentHorse(state); // 역참 상호작용
        break;
      case "RETURN_HORSE":
        returnHorse(state);
        break;
      case "BUY_HORSE":
        buyHorse(p, cmd.breedId, cmd.name, state.gameMinutes);
        break;
      case "SELL_HORSE":
        sellHorse(p);
        break;
      case "SET_MOUNTED":
        setMounted(state, cmd.mounted);
        break;
      case "DAMAGE":
        damagePlayer(state, cmd.amount); // 운기 중이면 내상, 부활 아님 행동불능
        break;
    }
  }
  // 경공 대시 이동: 고정 방향으로 빠르게 미끄러진다 (급경사 오르기는 게임 물리 몫).
  if (p.dashT > 0 && !p.downed) {
    const dx = p.dashDirX * DASH_SPEED * dt, dz = p.dashDirZ * DASH_SPEED * dt;
    p.position.x += dx; p.position.z += dz;
    if (state.inWilderness) advanceWilderness(state, dx, dz);
    p.dashT = Math.max(0, p.dashT - dt);
  }
  if (p.dashCooldownT > 0) p.dashCooldownT = Math.max(0, p.dashCooldownT - dt);
  // 중력 흉내: 지면(y=0)으로 복귀. Phase 1에서 충돌/지형 높이로 교체.
  if (p.position.y > 0) p.position.y = Math.max(0, p.position.y - 9.8 * dt);
  // 운기조식: 체력 아주 빠르게, 내공(경공 에너지)은 더디게. 시간 점프 없음.
  if (p.meditating && !p.downed) {
    p.hp = Math.min(effectiveMaxHp(state), p.hp + MEDITATION_HP_PER_SEC * dt);
    p.qi = Math.min(100, p.qi + MEDITATION_QI_PER_SEC * dt);
  } else if (isSatiated(state) && !p.downed) {
    p.hp = Math.min(effectiveMaxHp(state), p.hp + SATIETY_HP_REGEN_PER_SEC * dt);
  }
  p.lightnessEnergy = Math.min(100, p.lightnessEnergy + LIGHTNESS_REGEN_PER_SEC * dt);
  if (p.internalInjuryTicks > 0) p.internalInjuryTicks--;
  // 게임 시간 전진 (변환은 time.ts 한 곳). 장기 시스템은 전부 게임 분 기준.
  const elapsedGameMin = gameMinutesPerTick(dt, state.timeScale);
  state.gameMinutes += elapsedGameMin;
  investigateTraces(state); // 흔적 조사 판정 (게임 시간 3일~2주)
  checkQuestCompletion(state);
  decayWanted(state, elapsedGameMin);
  driftStanding(state, elapsedGameMin);
  if (p.ownedHorse) restHorse(p.ownedHorse, elapsedGameMin,
    state.gameMinutes, p.mounted); // 내린 말은 지구력·컨디션 회복 (horse.ts)
  decayBounty(state.bounty, elapsedGameMin,
    { gameMin: state.gameMinutes, disguised: p.wanted.disguised });
  state.tick++;
  return state;
}

/** 렌더러/UI용 읽기 전용 스냅샷 (깊은 복사). */
export function snapshot(state: WorldState): WorldState {
  return JSON.parse(JSON.stringify(state)) as WorldState;
}
