// basic-attack.js — 맨손 기본 공격 클립(punch_1~4 · kick_1~3)의 콤보 스텝핑 순수 로직
//
// PR #33 의 2.0s 통짜 punch(4연타) · kick(3연타) 클립을 1타씩 분리한 0.5s 단타 클립으로 나눈 뒤,
// 버튼 1회 = 1타 = 1클립 재생이 피해 판정 1회와 1:1 로 맞도록 콤보 단계를 고른다.
//   · 콤보 유예 창(1.1s) 안에 다시 공격하면 다음 타(펀치 1→2→3→4 · 킥 1→2→3)로 이어지고,
//     유예 창이 지나면 1타부터 다시 시작한다. 7타를 모두 쓰면 다시 1타로 순환한다.
//   · 클립 이름·순서는 tools/models/animations.mjs 의 PUNCH_COMBO/KICK_COMBO 와 같다
//     (tests/basic-attack-clips.test.ts 가 두 목록의 일치를 고정한다).
//   · 이 모듈은 THREE·DOM 없이 Node 에서 바로 import 해 단위 테스트할 수 있다.

export const BASIC_ATTACK_COMBO_WINDOW = 1.1; // 초 — 이 시간 안의 재입력만 콤보로 이어진다
export const BASIC_ATTACK_RECOVERY_TAIL = 0.12; // 초 — 클립 끝 회수 구간(이 구간에선 보행으로 자연스럽게 빠져나간다)

export const PUNCH_COMBO = ["punch_1", "punch_2", "punch_3", "punch_4"];
export const KICK_COMBO = ["kick_1", "kick_2", "kick_3"];
/** PR #33 처럼 주먹·발길질을 번갈아 가며, 각 계열은 1타씩 차례로 올라간다 (7타 주기 순환). */
export const BASIC_ATTACK_SEQUENCE = [
  "punch_1", "kick_1", "punch_2", "kick_2", "punch_3", "kick_3", "punch_4",
];

export const isBareHandClip = (name) =>
  PUNCH_COMBO.includes(name) || KICK_COMBO.includes(name);

/** 콤보 상태 초기값. step = -1 은 "아직 한 번도 안 쳤다". */
export function createBasicAttackCombo() {
  return { step: -1, lastAt: -Infinity };
}

export function resetBasicAttackCombo(state = createBasicAttackCombo()) {
  state.step = -1;
  state.lastAt = -Infinity;
  return state;
}

/**
 * 다음에 재생할 단타 클립을 고른다 (상태를 갱신한다).
 * @param {{ step:number, lastAt:number }} state createBasicAttackCombo() 결과
 * @param {number} now 현재 시각(초) — 같은 시계(performance.now()/1000 등)로 넣는다
 * @param {number} [attackSpeedFactor] 플레이어 공격 속도 배율 (p.attackSpeedFactor || 1)
 * @returns {{ clip:string, step:number, punchStep:number|null, kickStep:number|null, timeScale:number }}
 */
export function nextBasicAttack(state, now, attackSpeedFactor = 1) {
  const within = Number.isFinite(state.lastAt) && (now - state.lastAt) <= BASIC_ATTACK_COMBO_WINDOW;
  // 시간이 뒤로 가는 비정상 입력(시계 역행)도 새 콤보로 본다
  const chained = within && now >= state.lastAt;
  const step = chained ? (state.step + 1) % BASIC_ATTACK_SEQUENCE.length : 0;
  state.step = step;
  state.lastAt = now;
  const clip = BASIC_ATTACK_SEQUENCE[step];
  const p = PUNCH_COMBO.indexOf(clip), k = KICK_COMBO.indexOf(clip);
  const factor = Number.isFinite(attackSpeedFactor) && attackSpeedFactor > 0 ? attackSpeedFactor : 1;
  return {
    clip, step,
    punchStep: p >= 0 ? p + 1 : null,
    kickStep: k >= 0 ? k + 1 : null,
    timeScale: factor,
  };
}
