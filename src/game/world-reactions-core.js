// world-reactions-core.js — 로드맵 17절 「살아 있는 강호 반응 AI · 현상금 소문 추리」 순수 규칙
// THREE·DOM·S 의존 없음 → node --test 로 결정적 검증한다 (tests/world-reactions.test.ts).
//
// data/world-reactions.json (10카테고리 324줄)을 그대로 쓴다:
//   bounty_rumor · fight_crowd · spar_watch · murder_flee · martial_awe(common/jeongpa/magyo/sapa) ·
//   jeongpa_warn · jeongpa_intervene · sapa_swarm · sapa_flee · sapa_boss_return
// 런타임 연동은 world-reactions.js (S·ui·characters), 조사 선택은 josa.js.
import { WORLD_REACTIONS_EMBEDDED } from "./world-reactions-data.js";
import { withJosa, polishAfterWords } from "./josa.js";

// ---------- 수치 (실게임 체감 기준) ----------
export const CROWD = {
  noticeRadius: 24,   // 시야 반경 (18~26m) 안의 비전투 일반 NPC가 모인다
  leaveRadius: 26,    // 중심에서 이보다 멀어지면 구경꾼 자격 해제 (걸어오는 도중 잘리지 않게)
  minDist: 6,         // 적정 안전 거리 6~9m 원형
  maxDist: 9,
  maxSize: 8,         // 한 번에 모이는 구경꾼 상한
  speed: 2.7,         // 다가오는 걸음 (m/s)
  settleDist: 0.55,   // 슬롯에 닿았다고 보는 거리
  lineCooldownSec: 9, // 구경꾼 대사 쿨다운
  endIdleSec: 2.2,    // 전투가 끝난 뒤 구경꾼을 풀어 주기까지
};
export const AWE = {
  radius: 24,            // 경악 대사를 들을 수 있는 관전자 반경
  cooldownSec: 10,       // 무공별 쿨다운 8~12초
  globalCooldownSec: 8,  // 전체 쿨다운
};
export const JEONGPA = {
  warnRadius: 22,           // 경고할 정파인이 달려오는 반경
  joinRadius: 24,           // 2단계 참전 때 합류하는 반경
  maxWarners: 2,            // 1단계에서 다가와 경고하는 인원
  maxInterveners: 3,        // 2단계에서 합류하는 인원 상한
  keepDist: 3.6,            // 경고 중 유지 거리
  approachSpeed: 3.2,
  resetSec: 20,             // 타격이 이 시간 끊기면 누적 피해 초기화
  warnDamage: 1,            // 1단계 경고: 실전 피해가 1 이상
  interveneDamage: 30,      // 2단계 참전: 누적 피해 ≥ 30
  interveneHits: 3,         // 또는 연속 타격 3회
  interveneHostileSec: 25,  // 참전 적대 유지 시간
  commitSec: 25,            // 참전 뒤 재판단으로 물러나지 않고 싸우는 시간
};
export const SAPA = {
  swarmRadius: 22,          // 사파를 건드리면 몰려드는 반경
  swarmMax: 6,              // 한 번에 몰려드는 사파 상한
  fleeDefeatedMin: 2,       // 제압 2명 이상 또는
  fleeRatio: 0.5,           // 무리의 50% 이상 제압 시 잔당 도주
  bossDelayMinSec: 12,      // 잔당 도주 뒤 우두머리 보복 증원 (12~18초)
  bossDelayMaxSec: 18,
  bossMinions: 2,           // 부하 수
  bossHp: 180, bossDmg: 11, bossSpeed: 5.0,
  minionHp: 70, minionDmg: 6, minionSpeed: 4.4,
  hostileSec: 40,           // 보복 대원 적대 유지
  commitSec: 40,
  expireSec: 45,            // 사건이 이 시간 조용하면 정리
  spawnRadius: 13,          // 플레이어 주변 13m (거점 안)
};
export const MURDER_FLEE = { radius: 24, fleeSec: 8, cooldownSec: 6 };
export const BOUNTY_RUMOR = { maxNotes: 8 };

// ---------- 데이터 접근 (fetch 성공 시 data/world-reactions.json, 실패 시 내장 사본) ----------
let fileData = null;
export const worldReactionData = () => fileData || WORLD_REACTIONS_EMBEDDED;
export function setWorldReactionData(data) {
  fileData = data && data.categories ? data : null;
}
if (typeof fetch === "function" && typeof document !== "undefined") {
  fetch(new URL("data/world-reactions.json", document.baseURI))
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.schemaVersion === 1 && data.categories) fileData = data;
    })
    .catch(() => { /* 내장 사본 사용 */ });
}

export function reactionPool(key, subkey = null) {
  const cats = worldReactionData().categories || {};
  const entry = cats[key];
  if (subkey != null) return (entry && entry[subkey]) || [];
  return Array.isArray(entry) ? entry : [];
}

/** 결정적 해시 0..1 (FNV-1a) — 같은 시드면 같은 대사·같은 슬롯. */
export function hash01(key, salt = 0) {
  const s = `${key}|${salt}`;
  let h = 2166136261 ^ Math.imul(salt + 1, 16777619);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** 카테고리(또는 martial_awe 하위 진영)에서 시드에 맞는 대사 한 줄을 고른다. */
export function pickReaction(key, seed = "", opts = {}) {
  const pool = reactionPool(key, opts.subkey ?? null);
  if (!pool.length) return "";
  const i = Math.min(pool.length - 1,
    Math.floor(hash01(`${key}|${opts.subkey ?? ""}|${seed}`, 11) * pool.length));
  return pool[i];
}

/** {key} 자리표시자 치환 (없는 키는 그대로 둔다 — 테스트가 누락을 잡는다). */
export function fillTemplate(tpl, vars = {}) {
  return String(tpl ?? "").replace(/\{(\w+)\}/g, (m, k) =>
    (vars[k] != null ? String(vars[k]) : m));
}

// ---------- 2. 무공 목격 경악 (martial_awe) ----------
export const AWE_CAMPS = ["common", "jeongpa", "magyo", "sapa"];
const CAMP_FALLBACK_SECT = { common: "강호", jeongpa: "정파", magyo: "마교", sapa: "사파" };

/**
 * 무공 정의(martial-arts.json 1건)와 문파 목록(sects.json)으로 경악 대사 치환값을 만든다.
 * 기초 무공(tier basic · id basic_* · 이름에 "기초")은 제외한다.
 * 반환: { ok, camp, sect, art, artId } — camp 는 martial_awe 하위 키.
 */
export function martialAweInfo(art, sects = []) {
  if (!art || !art.id) return { ok: false, reason: "no_art" };
  if (art.tier === "basic" || /^basic_/.test(art.id) || /기초/.test(art.name || ""))
    return { ok: false, reason: "basic" };
  const sect = (sects || []).find((s) => s && (s.id === art.sect || s.id === art.faction)) || null;
  let camp;
  if (art.faction === "neutral") camp = "common";
  else if (["jeongpa", "magyo", "sapa"].includes(art.faction)) {
    // 문파 무공인데 문파 진영이 따로 있으면(예: 흑도 거두 문하—sapa) 그 진영을 쓴다
    camp = art.sect && sect && ["jeongpa", "magyo", "sapa"].includes(sect.faction)
      ? sect.faction : art.faction;
  } else if (sect && ["jeongpa", "magyo", "sapa"].includes(sect.faction)) camp = sect.faction;
  else camp = "common";
  const sectName = (sect && sect.name) || art.sectName || CAMP_FALLBACK_SECT[camp];
  return { ok: true, camp, sect: sectName, art: aweArtName(art, sectName, camp), artId: art.id,
    artRawName: art.name || art.id, faction: art.faction || "neutral" };
}

/** "소림 나한권"→"나한권" 처럼 문파 이름이 겹쳐 붙은 무공명 접두어를 떼어 "소림사의 나한권"으로 자연스럽게. */
function aweArtName(art, sectName, camp) {
  const raw = String(art.name || art.id || "");
  const tok = raw.split(/\s+/)[0];
  if (tok && tok !== raw) {
    const strip = (sectName && (sectName.startsWith(tok) || sectName.endsWith(tok))) ||
      (tok === "마교" && camp === "magyo");
    if (strip) {
      const rest = raw.slice(tok.length).trim();
      if (rest) return rest;
    }
  }
  return raw;
}

/** 무공 시전 → 경악 대사 한 줄 (sect·art 치환 + 조사 보정). */
export function martialAweLine(art, sects = [], seed = "") {
  const info = martialAweInfo(art, sects);
  if (!info.ok) return { ok: false, reason: info.reason };
  const tpl = pickReaction("martial_awe", seed, { subkey: info.camp });
  if (!tpl) return { ok: false, reason: "no_template" };
  let line = fillTemplate(tpl, { sect: info.sect, art: info.art });
  line = polishAfterWords(line, [info.art, info.sect]);
  return { ok: true, line, camp: info.camp, sect: info.sect, art: info.art };
}

// ---------- 1. 구경꾼 원형 집결 (fight_crowd / spar_watch) ----------
/**
 * 전투 중심 둘레 6~9m 원형 슬롯 count 개.
 * 각도는 시드 기준 부채꼴로 고르게 분산하고, 반지름은 6.2~8.8m 사이를 번갈아 쓴다.
 */
export function crowdSlots(center, { count = 4, seed = "" } = {}) {
  const n = Math.max(1, Math.floor(count || 1));
  const start = hash01(`crowd|${seed}`, 21) * Math.PI * 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const angle = start + (i * Math.PI * 2) / n +
      (hash01(`ang|${seed}|${i}`, 22) - 0.5) * 0.24;
    const ring = i % 3;
    const base = ring === 0 ? 6.2 : ring === 1 ? 7.3 : 8.3;
    const radius = Math.min(CROWD.maxDist, Math.max(CROWD.minDist,
      base + hash01(`r${ring}|${seed}|${i}`, 23 + ring) * 0.5));
    out.push({
      angle, radius,
      x: center.x + Math.cos(angle) * radius,
      z: center.z + Math.sin(angle) * radius,
    });
  }
  return out;
}

/** 실전(fight)과 친선 비무(spar)에 맞는 구경꾼 대사 카테고리. */
export const crowdCategoryKey = (kind) => (kind === "spar" ? "spar_watch" : "fight_crowd");

// ---------- 3. 정파·일반인 실전 에스컬레이션 (jeongpa_warn → jeongpa_intervene) ----------
/** 공격 대상이 보호 대상(정파인·일반인)인가 — 사파·악당·현상범·선공자는 제외. */
export function isProtectedVictim(npc) {
  if (!npc) return false;
  if (npc.role === "sapa" || npc.role === "bandit" || npc.role === "revenge") return false;
  if (npc.faction === "sapa" || npc.faction === "magyo") return false;
  if (["wanted", "sapa", "bandit", "bandit_chief", "bounty_hunter", "story_foe"].includes(npc.job))
    return false;
  if (npc.aggressor === true) return false;
  return ["commoner", "martial", "hero", "beggar"].includes(npc.role);
}

/** 사파 패거리 구성원인가 (현상범·사냥꾼·이야기 적은 제외). */
export function isSapaMember(npc) {
  if (!npc || npc.dead || npc.downed) return false;
  if (npc.job === "wanted" || npc.job === "bounty_hunter" || npc.job === "story_foe") return false;
  return npc.role === "sapa" || npc.faction === "sapa";
}

/** 누적 실전 피해·타격 수·행동불능으로 경고(1)/참전(2) 단계를 정한다. */
export function escalationStage({ damage = 0, hits = 0, victimDown = false } = {}) {
  if (victimDown) return 2;
  if (damage >= JEONGPA.interveneDamage || hits >= JEONGPA.interveneHits) return 2;
  if (damage >= JEONGPA.warnDamage || hits >= 1) return 1;
  return 0;
}

// ---------- 4. 사파 몰림·도주·우두머리 보복 증원 ----------
/** 제압 2명 이상 또는 무리의 50% 이상이 쓰러지면 잔당이 도주한다. */
export function sapaFleeTriggered({ defeated = 0, total = 0 } = {}) {
  if (defeated >= SAPA.fleeDefeatedMin) return true;
  return total > 0 && defeated / total >= SAPA.fleeRatio;
}

/** 잔당 도주 뒤 우두머리 보복 증원까지의 실초 (12~18초, 시드에 대해 결정적). */
export function sapaBossDelaySec(seed = "") {
  const span = SAPA.bossDelayMaxSec - SAPA.bossDelayMinSec;
  return Math.round((SAPA.bossDelayMinSec + hash01(`boss|${seed}`, 31) * span) * 10) / 10;
}

// ---------- 5. 현상금 소문 추리 (bounty_rumor) ----------
// 인상착의·습관 단서 — 명사구로 끝낸다.
// 템플릿의 "{trait}라 / {trait}라는 / {trait}인 자"가 받침에 따라 조사 보정(polishAfterWords)과 함께 자연스럽게 붙는다.
export const WANTED_TRAITS = [
  "손에 굳은살이 박인 손",
  "검은 옷섶에 단도를 감춘 몰골",
  "밤마다 골목 그림자를 등지는 버릇",
  "고개를 숙이고 발걸음을 서두는 버릇",
  "귀에 낡은 귀걸이",
  "왼손에 감은 붕대",
  "매서운 눈매",
  "낡은 갈색 두루마기",
  "목에 두른 붉은 실",
  "한쪽 입꼬리가 올라가는 버릇",
];
export function wantedTrait(targetName = "") {
  const i = Math.floor(hash01(`trait|${targetName}`, 41) * WANTED_TRAITS.length);
  return WANTED_TRAITS[Math.min(WANTED_TRAITS.length - 1, i)];
}
/** 현상금 액수 — 이름에 대해 결정적, 100~160냥(10냥 단위). */
export function wantedBountyReward(targetName = "") {
  return 100 + Math.floor(hash01(`reward|${targetName}`, 42) * 7) * 10;
}

/**
 * bounty_rumor 템플릿 1줄을 {target,hub,zone,trait} 로 채우고 조사를 다듬는다.
 * 템플릿에 {reward} 자리표시자는 없다 → 현상금 액수는 reward 로 따로 돌려줘 UI 가 덧붙인다.
 */
export function bountyRumorLine({ targetName, hubName, zoneName, trait = null, seed = "" }) {
  const tpl = pickReaction("bounty_rumor", seed);
  const tr = trait || wantedTrait(targetName);
  const vars = { target: targetName, hub: hubName, zone: zoneName, trait: tr };
  let line = fillTemplate(tpl, vars);
  line = polishAfterWords(line, [targetName, hubName, zoneName, tr]);
  return { line, reward: wantedBountyReward(targetName), trait: tr,
    target: targetName, hub: hubName, zone: zoneName };
}

/** 소문을 들려줄 다음 수배 대상을 고른다: 현재 거점 대상 우선 → 나머지는 커서 순환. */
export function chooseRumorTarget(targets = [], { hubId = null, cursor = 0 } = {}) {
  if (!targets.length) return null;
  const ci = targets.findIndex((t) => t && t.hubId === hubId);
  const order = ci >= 0
    ? [targets[ci], ...targets.filter((_, i) => i !== ci)]
    : targets.slice();
  const idx = ((Math.floor(cursor) % order.length) + order.length) % order.length;
  return order[idx];
}

// ---------- 쿨다운 게이트 (중복 방지) ----------
export function createCooldownGate() { return { until: new Map(), globalUntil: 0 }; }
export function gateReady(gate, key, nowSec) {
  if (!gate) return true;
  return nowSec >= (gate.globalUntil || 0) && nowSec >= (gate.until.get(key) || 0);
}
export function gateUse(gate, key, nowSec, cooldownSec, globalCooldownSec = 0) {
  if (!gate) return;
  gate.until.set(key, nowSec + Math.max(0, cooldownSec));
  if (globalCooldownSec > 0)
    gate.globalUntil = Math.max(gate.globalUntil || 0, nowSec + globalCooldownSec);
  if (gate.until.size > 64)
    for (const [k, v] of gate.until) if (v <= nowSec) gate.until.delete(k);
}

/** 조사 유틸 재노출 (런타임·테스트 공용). */
export { withJosa };
