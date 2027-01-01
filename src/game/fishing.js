// fishing.js — 항주 운하 서쪽 어부 나루터: 답수무흔(踏水無痕)·만년화리(萬年花鯉) 낚시 미니게임 (브라우저 레이어)
// 2026-12-31 항주(hangzhou) 파일럿 전용. 순수 규칙은 fishing-rules.js, sim.js 가 답수무흔 물리를 맡는다.
//
//  · 잔교(나무 낚시터): 서쪽 기슭 돌길 끝(243.7)에서 경사판으로 0.5m 올라 물 위로 5.3m (상판 top 0.5m).
//    addPlatform + addRamp 로 실제 보행 가능 · 등불 2 · 말뚝 · 낚시 궤짝 · 어망.
//  · 금빛 영물 소용돌이 (운하 중심 257.6, -100.8): 회전 동심원 링 + 은은한 빛줄기 기둥 + 가끔 수면 위로
//    아치형 도약하는 붉은·금빛 만년화리. 누구나 기슭에서 눈으로 보는 로망 랜드마크.
//  · 잔교 앞 일반 수면(251.6, -100.8)에 잔물결 포인트(작은 링 펄스).
//  · 낚싯대(대나무 원뿔) · 곡선 낚싯줄(장력 높으면 붉게 팽팽) · 빨강/흰 찌(입질 시 꿀렁) · 답수무흔 발밑 연꽃 파문 링.
//  · HUD #fishPill: 상태 문구 + 장력/진행 바 + [챔질!] [감기] [놓기] 버튼(탭·홀드) — 기존 E(상호작용)·F(공격)도 함께.
//  · 검수 훅(?test=1): ?fishSpot=1 · ?fishWaterWalk=1 · ?fishDemo=cast|bite|reel|caught · window.__testFishing().

import { M, S } from "./state.js";
import { box, cyl, glowMat } from "./scene.js";
import { addCollider, addCircleCollider, addPlatform, addRamp, waterAt } from "./physics.js";
import { $ } from "./dom.js";
import { toast } from "./ui.js";
import { playSfx } from "./audio.js";
import { grantItem, itemCount, itemDefById } from "./economy.js";
import { spawnHit } from "./combat-fx.js";
import { tagOccluder } from "./occluder.js";
import { computePlayerFiveAxes } from "./realm.js";
import { martialArtDefs } from "./data.js";
import {
  HZ_FISHING, FISH_SPECIES, FISHING_SPOTS, WATER_WALK, FISHING_TUNING,
  isFishingHub, fishById, fishDisplayName, fishingCondition, pickSpecies, spiritShare,
  canWaterWalk, waterWalkDrainPerSec, waterWalkBlockMessage, anglerRankFromAxes,
  createFishingState, startFishing, stepFishing, fishingHook, fishingReelTap, fishingCancel,
  fishingSurge, rankFactors, castBobber, castSpotFor, fishWeight, fishingHudModel, fishingOutcomeLine,
} from "./fishing-rules.js";

const HZ = HZ_FISHING;
const FISH_SEED = 20261231;

// ---------- 상태 ----------
export function ensureFishingState() {
  if (!S.fishing || typeof S.fishing !== "object") S.fishing = createFishingState({ seed: FISH_SEED });
  return S.fishing;
}

function inFishingHub() {
  return !S.wilderness && isFishingHub(S.locationId);
}

/** 낚시 권역 안인가: 잔교 위 / 서쪽 기슭 물가 / 답수무흔으로 선 소용돌이 반경 물 위. */
export function inFishingArea(px, pz, py = 0) {
  if (!inFishingHub()) return false;
  const st = HZ.station;
  if (Math.hypot(px - st.x, pz - st.z) <= st.r) return true;
  const bz = HZ.bankZone;
  if (px >= bz.xMin && px <= bz.xMax && pz >= bz.zMin && pz <= bz.zMax) return true;
  const w = waterAt(px, pz);
  if (w && py <= w.surfaceY + 0.35 && Math.hypot(px - HZ.vortex.x, pz - HZ.vortex.z) <= HZ.enterRadius) return true;
  return false;
}

function playerAxes() {
  const ov = M.realmPreview && M.realmPreview.axesOverride ? M.realmPreview.axesOverride : null;
  return computePlayerFiveAxes(S, martialArtDefs(), ov ? { axesOverride: ov } : {});
}
function playerAngler() {
  return anglerRankFromAxes(playerAxes());
}
function playerLightnessScore() {
  return playerAxes().lightness;
}
function weatherKind() {
  return (S.weather && S.weather.kind) || "clear";
}

/** 실제로 낚시를 시작할 수 있는 자리·상태인가. */
export function canStartFishingHere() {
  const p = S.player;
  if (!inFishingHub() || p.downed || S.horse.mounted || S.menuOpen) return false;
  return inFishingArea(p.pos.x, p.pos.z, p.pos.y);
}

function fishingCtx() {
  const st = ensureFishingState();
  const wx = weatherKind();
  if (wx === "rain" || wx === "storm") st.lastRainGameMin = S.gameMin; // 비 온 뒤 45분 젖은 물때 기억
  return { gameMin: S.gameMin, weatherKind: wx, lastRainGameMin: st.lastRainGameMin ?? null };
}

/** 물가·잔교·소용돌이에서 상호작용(E) → 낚싯대를 던진다. 실패하면 이유를 토스트로 알린다. */
export function startFishingCast(opts = {}) {
  const p = S.player;
  const st = ensureFishingState();
  if (!canStartFishingHere()) {
    if (inFishingHub()) toast("🎣 운하 물가(잔교·기슭)나 답수무흔으로 선 물 위에서 낚시할 수 있다", 2400);
    return false;
  }
  if (st.active) return true;
  const dirX = Math.sin(p.yaw), dirZ = Math.cos(p.yaw);
  const bob = castBobber(p.pos.x, p.pos.z, dirX, dirZ, HZ.castDist);
  if (!waterAt(bob.x, bob.z)) {
    toast("🌊 운하 물 쪽을 바라보고 서서 던져야 한다 — 물이 보이는 쪽으로 낚싯대를 향하라", 2600);
    return false;
  }
  const onWater = !!waterAt(p.pos.x, p.pos.z) && canWaterWalk(playerLightnessScore());
  const pd = Math.hypot(p.pos.x - HZ.vortex.x, p.pos.z - HZ.vortex.z);
  const spotInfo = castSpotFor(bob, { onWater, playerDistToVortex: pd });
  const angler = playerAngler();
  const ctx = fishingCtx();
  S.fishing = startFishing(st, {
    spot: spotInfo.spot, gameMin: ctx.gameMin, weatherKind: ctx.weatherKind, lastRainGameMin: ctx.lastRainGameMin,
    anglerRank: angler.rank, anglerTitle: angler.title,
    bobberX: bob.x, bobberZ: bob.z, originX: p.pos.x, originZ: p.pos.z,
    forceSpecies: opts.forceSpecies || null,
  });
  p.meditating = false;
  playSfx("swing", 0.55);
  const fish = FISHING_SPOTS[spotInfo.spot];
  toast(spotInfo.spot === "vortex"
    ? "✨ 금빛 영물 소용돌이에 바늘을 던졌다 — 입질이 오면 챔질(E · 챔질!)"
    : `🎣 ${fish.label}에 찌를 던졌다 — 찌가 꿀렁이면 챔질(E · 챔질!)`, S.testMode ? 900000 : 2400);
  return true;
}

/** 챔질 (bite → reeling, waiting 이면 조기 챔질 패널티). */
export function hookFishing() {
  ensureFishingState();
  const r = fishingHook(S.fishing);
  S.fishing = r.state;
  if (r.event) handleFishingEvent(r.event, r.state);
  return !!r.event;
}

/** 감기 탭 (숏탭). */
export function reelTapFishing() {
  ensureFishingState();
  S.fishing = fishingReelTap(S.fishing);
}

export function cancelFishing(silent = false) {
  ensureFishingState();
  const r = fishingCancel(S.fishing);
  if (!r.event) return false;
  S.fishing = r.state;
  if (!silent) toast("🎣 낚싯대를 거뒀다", 1600);
  return true;
}

/** actions.tryInteract() 맨 앞에서 호출: 낚시 중이면 챔질/감기, 자리에 서 있으면 던지기. */
export function tryFishingInteract() {
  const st = S.fishing;
  if (st && st.active) {
    if (!inFishingHub()) { cancelFishing(true); return false; }
    if (st.phase === "bite" || st.phase === "waiting") { hookFishing(); return true; }
    if (st.phase === "reeling") { reelTapFishing(); return true; }
    return true; // casting / 결과 표시 중에는 다른 상호작용을 가로채지 않는다
  }
  if (!canStartFishingHere()) return false;
  // 바로 곁에 말을 걸 NPC(어부 등)가 있으면 E 는 NPC 대화가 먼저다 — 낚시는 NPC 메뉴의 [낚싯대 던지기]나 빈 물가에서
  const nearNpc = (S.npcs || []).some((n) => n.active && !n.dead && !n.downed && n.pos.distanceTo(S.player.pos) < 2.4);
  if (nearNpc) return false;
  return startFishingCast();
}

/** actions.tryAttack() 맨 앞에서 호출: 낚시 중이면 무기 공격 대신 챔질/감기. */
export function tryFishingAttack() {
  const st = S.fishing;
  if (!st || !st.active) return false;
  if (st.phase === "bite") hookFishing();
  else if (st.phase === "reeling") { reelTapFishing(); S.fishing.reelTapT = Math.max(S.fishing.reelTapT || 0, FISHING_TUNING.reelTapSec); }
  return true;
}

// ---------- 감기 홀드 (HUD [감기] 버튼 pointerdown/up, 키보드 F 는 sim 이 keys.KeyF 로 넘긴다) ----------
let reelBtnHeld = false;
export function isFishingReelHeld() { return reelBtnHeld; }
export function setFishingReelHeld(v) { reelBtnHeld = !!v; }

// ---------- 이벤트 처리 (토스트·소리·보상·물보라) ----------
function handleFishingEvent(ev, st) {
  const bob = { x: st.bobberX, y: HZ.surfaceY, z: st.bobberZ };
  if (ev.type === "bite") {
    playSfx("coin", 0.45);
    spawnHit({ x: bob.x, y: bob.y - 1.08, z: bob.z }, 0xfff3b0);
  } else if (ev.type === "hooked") {
    playSfx("swing", 0.85);
    spawnHit({ x: bob.x, y: bob.y - 1.05, z: bob.z }, 0xbfe8ff);
    const f = fishById(ev.species);
    toast(`🎣 챔질 성공! ${fishDisplayName(ev.species)}${f && f.tier === "spirit" ? " — 영물이다! 장력이 치솟는다!" : " — 감기(F·공격 홀드 / [감기])로 끌어올려라"}`,
      S.testMode ? 900000 : 2200);
  } else if (ev.type === "early") {
    toast("🎣 아직 입질이 아니다 — 찌를 건드려 물고기가 놀랐다 (조금 더 기다려라)", 1700);
  } else if (ev.type === "caught") {
    const f = fishById(ev.species);
    const name = fishDisplayName(ev.species);
    grantItem(ev.species, 1);
    const have = itemCount(S.inventory || {}, ev.species);
    const def = itemDefById(ev.species);
    playSfx("questComplete", 0.75);
    if (f && f.tier === "spirit") playSfx("rankUp", 0.6);
    spawnHit({ x: bob.x, y: bob.y - 0.9, z: bob.z }, f && f.tier === "spirit" ? 0xffd75e : 0xfff3b0);
    if (f && f.tier === "spirit") spawnHit({ x: bob.x, y: bob.y - 0.4, z: bob.z }, 0xff9a4a);
    const w = Number.isFinite(ev.weight) ? `${ev.weight}근` : "";
    const value = f && f.price ? `은화 ${f.price}냥 값 · ` : "";
    toast(`🏆 월척! ${name}${w ? ` ${w}` : ""} — ${f ? f.icon : ""}${def ? def.name : "생선"} +1 (소지 ${have} · ${value}${fishingOutcomeLine(ev.species, "caught")})`,
      S.testMode ? 900000 : 5200);
  } else if (ev.type === "snapped") {
    playSfx("hit", 0.7);
    spawnHit({ x: bob.x, y: bob.y - 0.9, z: bob.z }, 0xff7a5a);
    const name = fishDisplayName(ev.species);
    const exhausted = ev.cause === "exhausted";
    toast(`💥 낚싯줄이 끊어졌다! ${name} — ${exhausted ? "오래 버티다 줄이 버티지 못했다 — " : ""}${fishingOutcomeLine(ev.species, "snapped")}`,
      S.testMode ? 900000 : 4600);
  } else if (ev.type === "escaped") {
    playSfx("uiClick", 0.5);
    toast(`💧 놓쳤다 — ${fishingOutcomeLine(ev.species, ev.reason)}`, S.testMode ? 900000 : 3000);
  }
}

/** sim.step(dt)가 매 틱 호출. attackHeld = 키보드 F(공격) 홀드. */
export function updateFishing(dt, attackHeld = false) {
  ensureFishingState();
  const st = S.fishing;
  if (!inFishingHub()) {
    if (st.active || st.phase !== "idle") S.fishing = fishingCancel(st).state;
    reelBtnHeld = false;
    return;
  }
  const wx = weatherKind();
  if (wx === "rain" || wx === "storm") st.lastRainGameMin = S.gameMin;
  if (!st.active || st.debugHold) return;
  const p = S.player;
  if (!inFishingArea(p.pos.x, p.pos.z, p.pos.y)) {
    const r = fishingCancel(st);
    S.fishing = r.state;
    reelBtnHeld = false;
    toast("🎣 자리를 벗어나 낚싯대를 거뒀다", 1800);
    return;
  }
  const reelHeld = !!attackHeld || reelBtnHeld;
  const r = stepFishing(st, dt, { reelHeld, gameMin: S.gameMin });
  S.fishing = r.state;
  for (const ev of r.events) handleFishingEvent(ev, r.state);
}

/** NPC(항주 어부 hz_fisher) 메뉴에 붙는 낚시 팁·소문 한마디. */
export function fishingNpcMenuOptions(n) {
  if (!n || !inFishingHub()) return [];
  if (n.id === "hz_fisher") {
    const st = S.fishing || {};
    const angler = playerAngler();
    const light = playerLightnessScore();
    const tip = () => {
      const can = canWaterWalk(light);
      toast(`어부: “운하 고기는 새벽에 잡아야 맛있소. 잔교 앞에선 붕어·비단잉어가 그만이고, 물 한가운데 금빛 소용돌이엔 만년화리(萬年花鯉)가 산다오. `
        + `${can ? "그대 경공이라면 답수무흔으로 물 위를 걸어가 던질 수 있겠군." : "다만 물 위를 걸으려면 경공이 절정(絶頂)은 되어야 하오 — 답수무흔(踏水無痕)."} `
        + `지금 그대 어렵 경지는 ${angler.title}이오.”`, S.testMode ? 900000 : 5600);
    };
    return [
      { label: "🎣 낚시 이야기 듣기 (낚시터·영물 소문)", fn: tip },
      ...(inFishingArea(S.player.pos.x, S.player.pos.z, S.player.pos.y)
        ? [{ label: "🎣 낚싯대 던지기", fn: () => startFishingCast() }] : []),
    ];
  }
  return [];
}

// ---------- 3D 씬: 잔교 + 영물 소용돌이 + 동적 낚시 연출 ----------
export function buildFishingScene(hubId) {
  M.fishingFx = null;
  if (hubId !== HZ.hubId || !M.chunkGroup) return null;
  const P = HZ, p = P.pier, z = p.z, hw = p.width / 2;
  const g = new THREE.Group();
  g.userData.staticBatch = true;
  M.chunkGroup.add(g);

  // 경사판 (돌길 끝 y=0 → 상판 0.5m)
  const rampRun = p.rampX1 - p.rampX0, rampLen = Math.hypot(rampRun, p.rampH);
  const ramp = box(rampLen, 0.14, p.width, 0x9a7a52, (p.rampX0 + p.rampX1) / 2, p.rampH / 2 - 0.03, z, g);
  ramp.rotation.z = Math.atan2(p.rampH, rampRun);
  // 상판 (윗면 0.5m)
  box(p.deckX1 - p.deckX0, 0.16, p.width, 0x9a7a52, (p.deckX0 + p.deckX1) / 2, p.deckTop - 0.08, z, g);
  for (const off of [-0.66, 0, 0.66])
    box(p.deckX1 - p.deckX0 - 0.16, 0.012, 0.035, 0x5a4030, (p.deckX0 + p.deckX1) / 2, p.deckTop + 0.007, z + off, g);
  // 물속 기둥 4개
  for (const sx of [p.deckX0 + 1.2, p.deckX1 - 0.4]) for (const sz of [-1, 1]) {
    cyl(0.11, 0.13, 0.62, 0x5f4630, sx, 0.24, z + sz * (hw - 0.22), g, 8);
    addCircleCollider(sx, z + sz * (hw - 0.22), 0.13, 0.55);
  }
  // 모서리 말뚝 4개
  for (const sx of [p.deckX0 + 0.16, p.deckX1 - 0.16]) for (const sz of [-1, 1])
    cyl(0.065, 0.08, 0.44, 0x6a4a30, sx, p.deckTop + 0.22, z + sz * (hw - 0.14), g, 6);
  // 호박빛 등불 2개 (등불 기둥 + 발광 등롱 + 작은 충돌)
  for (const sz of [-1, 1]) {
    const lx = p.lanternX, lz = z + sz * (hw - 0.28);
    cyl(0.055, 0.078, 1.5, 0x5f4630, lx, p.deckTop + 0.75, lz, g, 8);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.26), glowMat(0xffb347, 1.15));
    lamp.position.set(lx, p.deckTop + 1.64, lz); lamp.userData.occluderNever = true; g.add(lamp);
    box(0.38, 0.08, 0.38, 0x3a2a1a, lx, p.deckTop + 1.84, lz, g);
    addCircleCollider(lx, lz, 0.12, p.deckTop + 1.95);
  }
  // 낚시 궤짝 (상판 남서쪽 모서리) + 양동이
  box(0.62, 0.42, 0.42, 0x8a6a44, p.deckX0 + 0.72, p.deckTop + 0.21, z - hw + 0.42, g);
  box(0.66, 0.055, 0.46, 0x6a4a30, p.deckX0 + 0.72, p.deckTop + 0.44, z - hw + 0.42, g);
  addCollider(p.deckX0 + 0.72, z - hw + 0.42, 0.66, 0.46, p.deckTop + 0.48);
  cyl(0.15, 0.12, 0.28, 0x7d5c3a, p.deckX0 + 0.5, p.deckTop + 0.14, z + 0.32, g, 10);
  // 어망 걸이 (북쪽 가장자리 난간 + 그물)
  const nx0 = p.deckX0 + 1.5, nx1 = p.deckX1 - 0.55, nz = z + hw - 0.1;
  for (const sx of [nx0, nx1]) cyl(0.05, 0.06, 0.74, 0x5f4630, sx, p.deckTop + 0.37, nz, g, 6);
  box(nx1 - nx0, 0.06, 0.06, 0x5f4630, (nx0 + nx1) / 2, p.deckTop + 0.72, nz, g);
  box(nx1 - nx0 - 0.1, 0.46, 0.03, 0xcfd8c8, (nx0 + nx1) / 2, p.deckTop + 0.46, nz, g);
  tagOccluder(g, "never");

  // 물리: 경사판(걸어 오르는 path) + 상판 플랫폼 — 물 충돌체(top 0.55)보다 위(0.5m ≥ 0.55-0.12)
  addRamp(p.rampX0, p.rampX1, z - hw, z + hw, "x", 0, p.rampH, "path");
  addPlatform((p.deckX0 + p.deckX1) / 2, z, p.deckX1 - p.deckX0, p.width, p.deckTop);
  // 잔교 상판 측면도 고체다. step이라 경사판으로 걸어 오르는 동선은 막지
  // 않지만, 수영 중 상판을 뚫고 지나가지는 못한다.
  addCollider((p.deckX0 + p.deckX1) / 2, z, p.deckX1 - p.deckX0, p.width,
    p.deckTop, { step: true });

  // ── 동적 연출 루트 (staticBatch 아님 → 병합 제외, 청크와 함께 dispose) ──
  const root = new THREE.Group();
  root.userData.occluderNever = true;
  M.chunkGroup.add(root);
  const v = P.vortex, sy = P.surfaceY;
  const mkRing = (rIn, rOut, color, opacity, y) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 44),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(v.x, y, v.z); root.add(m); return m;
  };
  const ringA = mkRing(1.9, 2.65, 0xffd75e, 0.5, sy + 0.03);
  const ringB = mkRing(0.95, 1.45, 0xffe9a0, 0.58, sy + 0.045);
  const ringC = mkRing(0.28, 0.6, 0xfff6d0, 0.72, sy + 0.06);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.11, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 5.4, 22, 1, true), beamMat);
  beam.position.set(v.x, sy + 2.7, v.z); root.add(beam);
  const beamMat2 = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.24, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 6.4, 12, 1, true), beamMat2);
  beam2.position.set(v.x, sy + 3.2, v.z); root.add(beam2);
  // 반짝이는 금빛 물보라 8알
  const sparkGeo = new THREE.SphereGeometry(0.06, 6, 4);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.9, depthWrite: false });
  const sparks = [];
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Mesh(sparkGeo, sparkMat);
    sp.userData = { a: (i / 8) * Math.PI * 2, r: 1.5 + (i % 3) * 0.45, h: 0.5 + (i % 4) * 0.7, w: 0.7 + (i % 3) * 0.25 };
    root.add(sp); sparks.push(sp);
  }
  // 만년화리 도약 메쉬 (붉은 몸 + 금빛 꼬리·지느러미)
  const leap = new THREE.Group();
  const fishBodyMat = new THREE.MeshPhongMaterial({ color: 0xff5a36, emissive: 0xff7a3a, emissiveIntensity: 0.5, flatShading: true, shininess: 30 });
  const fishGoldMat = new THREE.MeshPhongMaterial({ color: 0xffd75e, emissive: 0xffb347, emissiveIntensity: 0.55, flatShading: true, shininess: 30 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), fishBodyMat); body.scale.set(0.62, 0.72, 1.65); leap.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 6), fishGoldMat); tail.rotation.x = -Math.PI / 2; tail.position.z = 0.68; tail.scale.set(1, 0.42, 1); leap.add(tail);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 5), fishGoldMat); fin.position.set(0, 0.3, -0.02); fin.scale.set(0.35, 1, 1.2); leap.add(fin);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), fishGoldMat); belly.scale.set(0.72, 0.5, 1.42); belly.position.set(0, -0.12, 0.05); leap.add(belly);
  leap.rotation.order = "YXZ";
  leap.visible = false; root.add(leap);
  const leapStart = { x: v.x - 2.3, z: v.z + 1.5 };
  const leapEnd = { x: v.x + 1.9, z: v.z - 1.3 };
  // 잔교 앞 일반 물결 포인트 (작은 펄스 링)
  const bankMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const bankRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.02, 32), bankMat);
  bankRing.rotation.x = -Math.PI / 2; bankRing.position.set(P.bankSpot.x, sy + 0.028, P.bankSpot.z); root.add(bankRing);
  // 연꽃 파문 링 풀 (답수무흔 발밑)
  const ripples = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc0d8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.5, 26), mat);
    m.rotation.x = -Math.PI / 2; m.visible = false; root.add(m);
    ripples.push({ mesh: m, mat, age: 0, life: 1.2, active: false, hold: false });
  }
  // 대나무 낚싯대 (원점 = 손잡이 → +Y 로 뻗음) · 낚싯줄 · 찌
  const rodGeo = new THREE.CylinderGeometry(0.018, 0.036, 3.3, 6);
  rodGeo.translate(0, 1.65, 0);
  const rod = new THREE.Mesh(rodGeo, new THREE.MeshPhongMaterial({ color: 0xb8a35a, flatShading: true, shininess: 24 }));
  rod.visible = false; root.add(rod);
  const rodWrapMat = new THREE.MeshPhongMaterial({ color: 0x6a4a30, flatShading: true });
  const rodWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.18, 6), rodWrapMat);
  rodWrap.position.y = 0.25; rod.add(rodWrap);
  const linePos = new Float32Array(6 * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf5f0dd, transparent: true, opacity: 0.92 });
  const line = new THREE.Line(lineGeo, lineMat);
  line.frustumCulled = false; line.visible = false; root.add(line);
  const bobber = new THREE.Group();
  const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshPhongMaterial({ color: 0xe0432e, emissive: 0x7a1a10, emissiveIntensity: 0.4, flatShading: true }));
  bobTop.position.y = 0.055;
  const bobBot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), new THREE.MeshPhongMaterial({ color: 0xf5f0e0, flatShading: true }));
  bobBot.position.y = -0.025;
  const bobStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), new THREE.MeshPhongMaterial({ color: 0xe0432e, flatShading: true }));
  bobStick.position.y = 0.14;
  bobber.add(bobTop, bobBot, bobStick);
  bobber.visible = false; root.add(bobber);
  tagOccluder(root, "never"); // 소용돌이·찌·줄·파문은 카메라 가림 반투명 대상이 아니다

  M.fishingFx = {
    hubId, root, ringA, ringB, ringC, beam, beam2, beamMat, beamMat2, sparks, leap, leapStart, leapEnd,
    bankRing, bankMat, ripples, rippleIdx: 0, rod, line, lineGeo, linePos, lineMat, bobber,
    wasWalking: false, lastWakeX: null, lastWakeZ: null, leapFreezeK: null,
  };
  return M.fishingFx;
}

function spawnRipple(fx, x, z, life = 1.2, hold = false) {
  const r = fx.ripples[fx.rippleIdx % fx.ripples.length];
  fx.rippleIdx += 1;
  r.mesh.position.set(x, HZ.surfaceY + 0.03, z);
  r.mesh.visible = true; r.active = true; r.age = 0; r.life = life; r.hold = hold;
  r.mat.opacity = 0.72; r.mesh.scale.setScalar(hold ? 1.05 : 0.55);
}

function setLinePoints(fx, x0, y0, z0, x1, y1, z1, sag) {
  const arr = fx.linePos;
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const sagT = Math.sin(Math.PI * t) * sag;
    arr[i * 3] = x0 + (x1 - x0) * t;
    arr[i * 3 + 1] = y0 + (y1 - y0) * t - sagT;
    arr[i * 3 + 2] = z0 + (z1 - z0) * t;
  }
  fx.lineGeo.attributes.position.needsUpdate = true;
}

const _up = new THREE.Vector3(0, 1, 0);
const _rodBase = new THREE.Vector3(), _rodDir = new THREE.Vector3(), _rodTip = new THREE.Vector3();

/** main.syncMeshes 매 프레임 호출: 소용돌이·도약 물고기·낚싯대·줄·찌·연꽃 파문 링. */
export function updateFishingVisuals(dt = 1 / 60, nowMs = 0) {
  const fx = M.fishingFx;
  if (!fx || S.wilderness || S.locationId !== fx.hubId) return; // 다른 거점·야외에서는 옛 청크 연출을 건드리지 않는다
  const t = nowMs / 1000;
  const P = HZ, v = P.vortex, sy = P.surfaceY;
  // 소용돌이: 동심원 회전 + 빛줄기 숨쉬기
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
  fx.ringA.rotation.z = t * 0.5; fx.ringB.rotation.z = -t * 0.9; fx.ringC.rotation.z = t * 1.5;
  fx.ringA.material.opacity = 0.38 + 0.22 * pulse;
  fx.ringB.material.opacity = 0.42 + 0.24 * (1 - pulse);
  fx.ringC.scale.setScalar(0.85 + 0.35 * pulse);
  fx.beamMat.opacity = 0.085 + 0.055 * pulse;
  fx.beamMat2.opacity = 0.18 + 0.12 * (1 - pulse);
  fx.beam.rotation.y = t * 0.25; fx.beam2.rotation.y = -t * 0.4;
  for (const sp of fx.sparks) {
    const u = sp.userData, a = u.a + t * u.w;
    sp.position.set(v.x + Math.cos(a) * u.r, sy + 0.35 + u.h + Math.sin(t * 1.7 + u.a) * 0.25, v.z + Math.sin(a) * u.r);
  }
  // 만년화리 도약 (4.8초 주기, 1.25초 아치)
  const cyc = 4.8;
  const lt = fx.leapFreezeK != null ? fx.leapFreezeK * 1.25 : (t + 0.7) % cyc;
  if (lt < 1.25) {
    fx.leap.visible = true;
    const k = Math.min(1, Math.max(0, lt / 1.25));
    const s = fx.leapStart, e = fx.leapEnd;
    const x = s.x + (e.x - s.x) * k, z = s.z + (e.z - s.z) * k;
    const y = sy + 0.12 + Math.sin(Math.PI * k) * 2.15;
    fx.leap.position.set(x, y, z);
    const heading = Math.atan2(e.x - s.x, e.z - s.z);
    const horiz = Math.hypot(e.x - s.x, e.z - s.z);
    const vy = Math.cos(Math.PI * k) * Math.PI * 2.15;
    const pitch = Math.atan2(vy, horiz * 1.25);
    fx.leap.rotation.set(-pitch, heading, Math.sin(t * 9) * 0.08);
    fx.leap.scale.setScalar(0.9 + 0.22 * Math.sin(Math.PI * k));
  } else fx.leap.visible = false;
  // 잔교 앞 물결 포인트 펄스
  const bp = 0.5 + 0.5 * Math.sin(t * 2.6);
  fx.bankMat.opacity = 0.22 + 0.3 * bp;
  fx.bankRing.scale.setScalar(0.88 + 0.22 * bp);

  // ── 답수무흔 발밑 연꽃 파문 링 ──
  const ww = S.waterWalk;
  const p = S.player;
  if (ww && ww.on && p) {
    if (!fx.wasWalking) { spawnRipple(fx, p.pos.x, p.pos.z, S.testMode ? 5 : 1.25); fx.lastWakeX = p.pos.x; fx.lastWakeZ = p.pos.z; }
    fx.wasWalking = true;
    const d = Math.hypot(p.pos.x - (fx.lastWakeX ?? p.pos.x), p.pos.z - (fx.lastWakeZ ?? p.pos.z));
    if (fx.lastWakeX == null) { fx.lastWakeX = p.pos.x; fx.lastWakeZ = p.pos.z; }
    else if (d >= WATER_WALK.ringStepDist) {
      spawnRipple(fx, p.pos.x, p.pos.z, S.testMode ? 5 : 1.25);
      fx.lastWakeX = p.pos.x; fx.lastWakeZ = p.pos.z;
    }
  } else { fx.wasWalking = false; fx.lastWakeX = null; fx.lastWakeZ = null; }
  for (const r of fx.ripples) {
    if (!r.active) continue;
    if (!r.hold) {
      r.age += Math.max(0, dt);
      const k = r.age / r.life;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      r.mesh.scale.setScalar(0.55 + k * 2.3);
      r.mat.opacity = Math.max(0, 0.72 * Math.pow(1 - k, 1.2));
    }
  }

  // ── 낚싯대 · 줄 · 찌 ──
  const st = S.fishing;
  const on = !!(st && st.active && S.locationId === P.hubId && !S.wilderness);
  const tackle = on && (st.phase === "casting" || st.phase === "waiting" || st.phase === "bite" || st.phase === "reeling");
  if (!tackle) {
    fx.rod.visible = false; fx.line.visible = false; fx.bobber.visible = false;
    return;
  }
  const yaw = p.yaw;
  const fxw = Math.sin(yaw), fzw = Math.cos(yaw);
  // 오른손 부근 (오른쪽 벡터 = (cos, 0, -sin))
  _rodBase.set(p.pos.x + fxw * 0.28 + fzw * 0.34, p.pos.y + 1.18, p.pos.z + fzw * 0.28 - fxw * 0.34);
  // 찌 위치: 입질 중엔 꿀렁(아래로 잠기고 좌우로 흔들림)
  let bx = st.bobberX, bz = st.bobberZ;
  let by = sy + 0.045 + Math.sin(t * 2.4) * 0.02;
  if (st.phase === "bite") {
    by -= 0.075 + Math.sin(t * 22) * 0.03;
    bx += Math.sin(t * 18) * 0.05; bz += Math.cos(t * 15) * 0.04;
  } else if (st.phase === "reeling") {
    by -= 0.02 + (st.tension || 0) / 100 * 0.04 + Math.sin(t * 9) * 0.015;
  }
  fx.bobber.visible = true;
  fx.bobber.position.set(bx, by, bz);
  fx.bobber.rotation.z = st.phase === "bite" ? Math.sin(t * 20) * 0.5 : Math.sin(t * 3) * 0.08;
  // 낚싯대: 손잡이 → 찌 방향으로 살짝 들어 올린 자세
  _rodDir.set(bx - _rodBase.x, by + 0.35 - _rodBase.y, bz - _rodBase.z).normalize();
  fx.rod.visible = true;
  fx.rod.position.copy(_rodBase);
  fx.rod.quaternion.setFromUnitVectors(_up, _rodDir);
  _rodTip.copy(_rodBase).addScaledVector(_rodDir, 3.3);
  // 줄: 장력이 높으면 팽팽·붉게, 낮으면 처지게
  const tension = st.phase === "reeling" ? Math.max(0, Math.min(100, st.tension || 0)) : 0;
  const sag = st.phase === "reeling" ? Math.max(0.04, 0.36 - tension / 100 * 0.33) : 0.32;
  setLinePoints(fx, _rodTip.x, _rodTip.y, _rodTip.z, bx, by + 0.14, bz, sag);
  fx.line.visible = true;
  fx.lineMat.color.setHex(tension >= 70 ? 0xff5a3c : 0xf5f0dd);
  fx.lineMat.opacity = tension >= 70 ? 1 : 0.9;
}

// ---------- HUD (#fishPill) ----------
let fishHudBound = false;
export function updateFishingHud() {
  const pill = $("fishPill");
  if (!pill) return;
  const st = S.fishing;
  const on = !!(inFishingHub() && st && st.active);
  if (typeof document !== "undefined" && document.body)
    document.body.classList.toggle("fish-active", on);
  if (!on) {
    if (pill.style.display !== "none") pill.style.display = "none";
    return;
  }
  if (!fishHudBound) {
    fishHudBound = true;
    const hookBtn = $("fishHookBtn");
    if (hookBtn) hookBtn.addEventListener("pointerdown", (e) => { if (e && e.preventDefault) e.preventDefault(); hookFishing(); });
    const reelBtn = $("fishReelBtn");
    if (reelBtn) {
      const down = (e) => { if (e && e.preventDefault) e.preventDefault(); reelBtnHeld = true; reelTapFishing(); };
      const up = () => { reelBtnHeld = false; };
      reelBtn.addEventListener("pointerdown", down);
      reelBtn.addEventListener("pointerup", up);
      reelBtn.addEventListener("pointercancel", up);
      reelBtn.addEventListener("pointerleave", up);
    }
    const cancelBtn = $("fishCancelBtn");
    if (cancelBtn) cancelBtn.addEventListener("pointerdown", (e) => { if (e && e.preventDefault) e.preventDefault(); cancelFishing(); });
  }
  const m = fishingHudModel(st);
  if (!m) return;
  const elTxt = $("fishPillText");
  if (elTxt && elTxt.textContent !== m.text) elTxt.textContent = m.text;
  const elHint = $("fishPillHint");
  if (elHint) {
    if (m.hint) { if (elHint.textContent !== m.hint) elHint.textContent = m.hint; elHint.style.display = "inline"; }
    else elHint.style.display = "none";
  }
  const bars = $("fishBars");
  if (bars) bars.style.display = m.bars ? "inline-flex" : "none";
  const tf = $("fishTensionFill"), pf = $("fishProgressFill");
  if (tf) {
    tf.style.width = `${m.tensionPct}%`;
    tf.style.background = m.danger ? "linear-gradient(90deg,#ffb347,#ff5a3c)" : "linear-gradient(90deg,#ffe07a,#ffb347)";
  }
  if (pf) pf.style.width = `${m.progressPct}%`;
  const hb = $("fishHookBtn"), rb = $("fishReelBtn");
  if (hb) hb.style.display = m.hook ? "inline-block" : "none";
  if (rb) rb.style.display = m.reel ? "inline-block" : "none";
  if (pill.style.display !== "flex") pill.style.display = "flex";
  pill.dataset.phase = m.phase;
  pill.classList.toggle("danger", !!m.danger);
}

// ---------- 검수·캡처 훅 (?test=1 전용, 일반 플레이 무영향) ----------
export function debugFishing(mode, opts = {}) {
  if (!S.testMode) return null;
  ensureFishingState();
  const p = S.player;
  const st = S.fishing;
  if (mode === "leap") {
    if (M.fishingFx) M.fishingFx.leapFreezeK = opts.k != null ? Number(opts.k) : 0.5;
    return { leapFreezeK: M.fishingFx ? M.fishingFx.leapFreezeK : null };
  }
  if (mode === "ripple") {
    if (!M.fishingFx) return null;
    const x = opts.x != null ? Number(opts.x) : p.pos.x, z = opts.z != null ? Number(opts.z) : p.pos.z;
    spawnRipple(M.fishingFx, x, z, 900000, true);
    return { ring: M.fishingFx.rippleIdx - 1, x, z };
  }
  if (mode === "cast" || mode === "bite" || mode === "reel" || mode === "caught") {
    const species = opts.species && FISH_SPECIES[opts.species] ? opts.species
      : mode === "reel" || mode === "caught" ? "fish_spirit_carp" : "fish_carp";
    const spot = FISH_SPECIES[species].spot[0];
    const angler = playerAngler();
    const bx = spot === "vortex" ? HZ.vortex.x + 0.4 : HZ.bankSpot.x;
    let next = startFishing(st, {
      spot, gameMin: S.gameMin, weatherKind: weatherKind(), lastRainGameMin: st.lastRainGameMin ?? null,
      anglerRank: Math.max(angler.rank, mode === "reel" || mode === "caught" ? 22 : angler.rank),
      anglerTitle: angler.title, bobberX: bx, bobberZ: HZ.bankSpot.z,
      originX: p.pos.x, originZ: p.pos.z, forceSpecies: species,
    });
    next.debugHold = true;
    if (mode === "cast") { next.phase = "waiting"; next.phaseT = 0.4; }
    if (mode === "bite") { next.phase = "bite"; next.phaseT = 0.2; next.biteWindow = 1.6; }
    if (mode === "reel") {
      next.phase = "reeling"; next.phaseT = 1;
      next.tension = opts.tension != null ? Number(opts.tension) : 63;
      next.progress = opts.progress != null ? Number(opts.progress) : 47;
      next.reelT = 0.35;
    }
    if (mode === "caught") {
      const f = fishById(species);
      const weight = opts.weight != null ? Number(opts.weight) : (f ? fishWeight(f, 0.62) : 3.2);
      next.phase = "caught"; next.phaseT = 0.2; next.caught = (next.caught || 0) + 1;
      next.lastCatch = { species, seq: next.seq, at: S.gameMin, weight };
      next.lastOutcome = { species, reason: "caught", tension: 58, progress: 100, sec: 9.2 };
      S.fishing = next;
      handleFishingEvent({ type: "caught", species, weight }, next);
      return { mode, species, weight, hud: fishingHudModel(next) };
    }
    S.fishing = next;
    return { mode, species, spot, hud: fishingHudModel(next) };
  }
  if (mode === "hold") { // 검수 중 진행 고정/해제
    S.fishing.debugHold = opts.on !== false;
    return { debugHold: S.fishing.debugHold };
  }
  if (mode === "cancel") { cancelFishing(true); return { active: S.fishing.active }; }
  if (mode === "state") return fishingDebugState();
  return null;
}

export function fishingDebugState() {
  const st = S.fishing || {};
  const pill = $("fishPill"), txt = $("fishPillText"), hint = $("fishPillHint");
  const p = S.player;
  return {
    hub: S.locationId, species: st.species || null, phase: st.phase || "idle", active: !!st.active,
    tension: Math.round(st.tension || 0), progress: Math.round(st.progress || 0),
    anglerRank: st.anglerRank || null, anglerTitle: st.anglerTitle || null,
    spot: st.spot || null, caught: st.caught || 0, snapCount: st.snapCount || 0, escapeCount: st.escapeCount || 0,
    lastOutcome: st.lastOutcome || null, lastCatch: st.lastCatch || null,
    condition: st.condition || null,
    hud: { text: txt ? txt.textContent : null, hint: hint && hint.style.display !== "none" ? hint.textContent : null,
      visible: !!(pill && pill.style.display !== "none"), phase: pill ? pill.dataset.phase || null : null },
    waterWalk: S.waterWalk || null,
    pos: [Math.round(p.pos.x * 100) / 100, Math.round(p.pos.y * 100) / 100, Math.round(p.pos.z * 100) / 100],
    energy: Math.round(p.energy * 10) / 10,
    lightness: playerLightnessScore(),
    canWaterWalk: canWaterWalk(playerLightnessScore()),
    drainPerSec: waterWalkDrainPerSec(playerLightnessScore()),
    fishCounts: Object.fromEntries(Object.keys(FISH_SPECIES).map((id) => [id, itemCount(S.inventory || {}, id)])),
    gold: p.gold,
    errs: (typeof window !== "undefined" && window.__errs) || [],
    fx: !!M.fishingFx, rings: M.fishingFx ? M.fishingFx.ripples.filter((r) => r.active).length : 0,
    leapVisible: !!(M.fishingFx && M.fishingFx.leap.visible),
    lerp: { playerToVortex: Math.round(Math.hypot(p.pos.x - HZ.vortex.x, p.pos.z - HZ.vortex.z) * 100) / 100 },
  };
}
