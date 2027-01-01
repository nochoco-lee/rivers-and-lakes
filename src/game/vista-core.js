// vista-core.js — 천하 주유·절경 조망(Vista) 순수 로직 (THREE·DOM 없음)
// 전망대 정의는 배열 데이터다. 화산 관일대·무당산 금정·항주 뇌봉탑은
// 같은 모양의 항목을 한 줄씩 추가해 확장한다. 이번 PoC는 무한 황학루 1곳.
// 좌표는 하드코딩하지 않고 multifloor-core.js의 황학루 정의에서 계산한다.
import { YELLOW_CRANE, YELLOW_CRANE_FLOORS, localToWorld, worldToLocal } from "./multifloor-core.js";

const topFloor = YELLOW_CRANE_FLOORS[4];
const balconyLocal = { x: 0, y: topFloor.y, z: topFloor.balconyD / 2 - 0.75 };
const balconyWorld = localToWorld(balconyLocal.x, balconyLocal.z);
// 로컬 +z(정문·조망 방향)를 월드 방향 벡터로 바꾼다.
const viewOrigin = localToWorld(0, 0);
const viewTip = localToWorld(0, 1);
const viewDir = { x: viewTip.x - viewOrigin.x, z: viewTip.z - viewOrigin.z };

export const VISTAS = Object.freeze([
  Object.freeze({
    id: "wuhan_yellow_crane",
    hubId: YELLOW_CRANE.hubId,
    title: "황학루 · 장강 조망",
    verse: "황학이 한 번 떠난 뒤 돌아오지 않으니, 천 년 흰 구름만 유유히 흐르네.",
    subtitles: Object.freeze({
      dawn: "운해 위로 아침 해가 오른다",
      noon: "장강이 은빛으로 반짝인다",
      dusk: "낙조가 강물에 붉게 번진다",
      night: "강 건너 등불이 별처럼 뜬다",
    }),
    // 서쪽 발코니 구간만 (로컬 좌표). 동·남·북 발코니에서는 발동하지 않는다.
    zoneLocal: Object.freeze({
      minX: -14, maxX: 14, minZ: 10.5, maxZ: topFloor.balconyD / 2, floorY: topFloor.y, yTol: 1.6,
    }),
    anchor: Object.freeze({
      x: balconyWorld.x, y: YELLOW_CRANE.baseY + balconyLocal.y, z: balconyWorld.z,
    }),
    viewDir: Object.freeze(viewDir),
  }),
]);

export const VISTA_FOG_IN_SEC = 2.5;
export const VISTA_FOG_OUT_SEC = 1.8;
export const VISTA_STILL_SEC = 1.5;
export const VISTA_GAZE_MAX_DEG = 60;
export const VISTA_CAM_ZOOM = 1.35;
export const VISTA_CAM_SEC = 2;
export const VISTA_CAPTION_SEC = 6;
export const VISTA_HEAL_EVERY_SEC = 5;
export const VISTA_HEAL_PCT = 2;
export const VISTA_HEAL_VISIT_CAP_PCT = 10;
export const VISTA_HEAL_COOLDOWN_SEC = 600;
export const VISTA_CLOUD_BANDS = Object.freeze([
  Object.freeze({ y: 14, opacity: 0.16 }),
  Object.freeze({ y: 17, opacity: 0.10 }),
]);

/** 날씨별 조망 안개 배율 (진입 직전 밀도 기준). 짙은 안개는 70%까지만 연다. */
export function vistaFogFactor(weatherKind) {
  if (weatherKind === "fog" || weatherKind === "dust") return 0.70;
  if (weatherKind === "rain" || weatherKind === "storm" || weatherKind === "snow") return 0.55;
  return 0.35; // clear·cloudy·기타
}

/** 현재 안개 밀도에 적용할 배율. blend 0=원래 날씨, 1=조망 목표. */
export function vistaFogScale(blend, weatherKind) {
  const b = Math.max(0, Math.min(1, blend || 0));
  return 1 + (vistaFogFactor(weatherKind) - 1) * b;
}

export function vistaSubtitle(def, hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return def.subtitles.dawn;
  if (h >= 8 && h < 17) return def.subtitles.noon;
  if (h >= 17 && h < 20) return def.subtitles.dusk;
  return def.subtitles.night;
}

export function vistaCaption(def, hour) {
  return {
    title: def.title,
    verse: def.verse,
    subtitle: vistaSubtitle(def, hour),
    line: `${def.title} — "${def.verse}"`,
  };
}

/** 플레이어 월드 좌표가 전망 영역 안인가. hubId가 다르면 무조건 밖이다. */
export function vistaContains(def, hubId, pos) {
  if (!def || hubId !== def.hubId || !pos) return false;
  const l = worldToLocal(pos.x, pos.z);
  const localY = pos.y - YELLOW_CRANE.baseY;
  const z = def.zoneLocal;
  return l.x >= z.minX && l.x <= z.maxX && l.z >= z.minZ && l.z <= z.maxZ
    && Math.abs(localY - z.floorY) <= z.yTol;
}

/** 시선 수평 방향이 조망 방향에서 ±60도 안인가. */
export function vistaGazeOk(def, facing) {
  if (!def || !facing) return false;
  const fl = Math.hypot(facing.x, facing.z);
  if (!(fl > 0)) return false;
  const dot = (facing.x * def.viewDir.x + facing.z * def.viewDir.z) / fl;
  return dot >= Math.cos(VISTA_GAZE_MAX_DEG * Math.PI / 180) - 1e-9;
}

export function createVistaState() {
  return {
    inZone: false, fogBlend: 0, stillT: 0, contemplating: false, camBlend: 0,
    captionT: 0, captionShown: false, healT: 0, visitHealPct: 0,
    cooldownUntil: -Infinity, discoveredNow: false,
  };
}

/**
 * 조망 상태 전이 한 틱.
 * input: { inZone, moving, blocked, gazeOk, nowSec }
 * 반환 이벤트: { entered, left, contemplationStarted, contemplationEnded,
 *               showCaption, healPct } — healPct는 이번 틱 회복량(최대치 %).
 */
export function stepVista(st, input, dt) {
  const ev = { entered: false, left: false, contemplationStarted: false,
    contemplationEnded: false, showCaption: false, healPct: 0 };
  const step = Math.max(0, dt || 0);
  const now = input.nowSec ?? 0;
  const active = !!input.inZone && !input.blocked;

  if (active && !st.inZone) { st.inZone = true; ev.entered = true; }
  if (!input.inZone && st.inZone) {
    st.inZone = false; ev.left = true;
    if (st.visitHealPct > 0) st.cooldownUntil = now + VISTA_HEAL_COOLDOWN_SEC;
    st.visitHealPct = 0; st.captionShown = false; st.healT = 0;
  }

  // 안개 분리: 영역 안(차단 아님)이면 2.5초에 걸쳐 열고, 아니면 1.8초 원복.
  st.fogBlend = active
    ? Math.min(1, st.fogBlend + step / VISTA_FOG_IN_SEC)
    : Math.max(0, st.fogBlend - step / VISTA_FOG_OUT_SEC);

  const canContemplate = active && !input.moving && !!input.gazeOk;
  if (st.contemplating && !canContemplate) {
    st.contemplating = false; ev.contemplationEnded = true; st.healT = 0;
  }
  if (!st.contemplating) {
    st.stillT = canContemplate ? st.stillT + step : 0;
    if (canContemplate && st.stillT >= VISTA_STILL_SEC) {
      st.contemplating = true; ev.contemplationStarted = true; st.healT = 0;
      if (!st.captionShown) {
        st.captionShown = true; st.captionT = VISTA_CAPTION_SEC; ev.showCaption = true;
      }
    }
  } else {
    st.healT += step;
    if (st.healT >= VISTA_HEAL_EVERY_SEC && now >= st.cooldownUntil
        && st.visitHealPct < VISTA_HEAL_VISIT_CAP_PCT) {
      st.healT -= VISTA_HEAL_EVERY_SEC;
      ev.healPct = Math.min(VISTA_HEAL_PCT, VISTA_HEAL_VISIT_CAP_PCT - st.visitHealPct);
      st.visitHealPct += ev.healPct;
    } else if (st.healT >= VISTA_HEAL_EVERY_SEC) {
      st.healT = 0; // 상한·쿨다운 중에는 쌓아 두지 않는다
    }
  }
  if (st.captionT > 0) st.captionT = Math.max(0, st.captionT - step);
  st.camBlend = st.contemplating
    ? Math.min(1, st.camBlend + step / VISTA_CAM_SEC)
    : Math.max(0, st.camBlend - step / VISTA_CAM_SEC);
  return ev;
}

/** 카메라 거리 배율 (감상 중 1.35배까지 부드럽게). */
export function vistaCamScale(st) {
  const b = Math.max(0, Math.min(1, st?.camBlend || 0));
  const eased = b * b * (3 - 2 * b);
  return 1 + (VISTA_CAM_ZOOM - 1) * eased;
}

// ---------- 강호 명승 화첩 (세이브) ----------
export function emptyVistaBook() { return { discovered: {} }; }

export function sanitizeVistaBook(raw) {
  const book = emptyVistaBook();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return book;
  const disc = raw.discovered;
  if (!disc || typeof disc !== "object" || Array.isArray(disc)) return book;
  for (const [id, rec] of Object.entries(disc)) {
    if (!/^[a-z0-9_]+$/.test(id)) continue;
    const firstAt = rec && typeof rec === "object" && typeof rec.firstAt === "string"
      ? rec.firstAt.slice(0, 40) : "";
    book.discovered[id] = { firstAt };
  }
  return book;
}

/** 최초 발견만 기록한다. 반환 { book, recorded } — 중복이면 recorded=false. */
export function recordVistaDiscovery(rawBook, id, firstAt) {
  const book = sanitizeVistaBook(rawBook);
  if (book.discovered[id]) return { book, recorded: false };
  book.discovered[id] = { firstAt: String(firstAt ?? "") };
  return { book, recorded: true };
}
