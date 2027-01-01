// martial-anim.js — 무공 91종 애니메이션 팩 등록 · 우선순위 레졸버 · 지연 로드 재생기
//
// 재생 우선순위 (무공 애니메이션 규격):
//   1) dedicated clip (data/martial-arts.json anim.dedicated === true 이고 레지스트리에 로드된 경우)
//   2) family clip    (16개 공통 모션 패밀리 중 매핑된 클립)
//   3) core fallback  ("fist_horse_twin" — 미로드·네트워크 실패 시 안전 폴백, 구 baeboshin)
import { getClip, hasClipPack, loadClipPack, registerClipPack } from "./rig.js";

export const FALLBACK_ART_CLIP = "fist_horse_twin";

export const ANIM_PACK_FILES = Object.freeze({
  anims_palm: "anims_palm.gltf",
  anims_sword: "anims_sword.gltf",
  anims_staff: "anims_staff.gltf",
  anims_hidden: "anims_hidden.gltf",
  anims_qigong: "anims_qigong.gltf",
  anims_lightness: "anims_lightness.gltf",
  anims_transition: "anims_transition.gltf",
});

export function animPackUrl(packName) {
  const file = ANIM_PACK_FILES[packName];
  if (!file) return null;
  return new URL(`../../assets/models/${file}`, import.meta.url).href;
}

/** 6개 무공 클립 팩을 rig.js 레지스트리에 선언만 한다(실제 다운로드는 필요 시 1회 지연 로드). */
export function registerMartialAnimPacks() {
  for (const [pack, file] of Object.entries(ANIM_PACK_FILES)) {
    if (!hasClipPack(pack)) {
      registerClipPack(pack, new URL(`../../assets/models/${file}`, import.meta.url).href);
    }
  }
}

/**
 * 무공 항목의 애니메이션 클립을 우선순위에 따라 고른다.
 * @param {{ id?: string, anim?: { pack?: string, family?: string, dedicated?: boolean, shareDedicatedFrom?: string, timeScale?: number, weapon?: string, vfxColor?: string } }} art
 * @param {{ hasClip?: (name: string) => boolean }} [opts]
 * @returns {{ clip: string, source: "dedicated" | "family" | "fallback", pack: string | null, timeScale: number, weapon: string | null }}
 */
export function resolveArtAnim(art, opts = {}) {
  const hasClip = opts.hasClip || ((name) => !!getClip(name));
  const anim = art?.anim || null;
  const timeScale = Number.isFinite(anim?.timeScale) && anim.timeScale > 0 ? anim.timeScale : 1;
  const weapon = anim?.weapon || null;
  const pack = anim?.pack || null;

  if (anim?.dedicated) {
    const dedicatedClip = anim.shareDedicatedFrom || art?.id || null;
    if (dedicatedClip && hasClip(dedicatedClip)) {
      return { clip: dedicatedClip, source: "dedicated", pack, timeScale, weapon };
    }
  }
  if (anim?.family && hasClip(anim.family)) {
    return { clip: anim.family, source: "family", pack, timeScale, weapon };
  }
  return { clip: FALLBACK_ART_CLIP, source: "fallback", pack, timeScale, weapon };
}

/** 무공의 소속 클립 팩을 1회만 지연 로드한다(실패 시 예외 없이 null). */
export async function ensureArtPack(art) {
  const pack = art?.anim?.pack;
  if (!pack || !ANIM_PACK_FILES[pack]) return null;
  registerMartialAnimPacks();
  try {
    return await loadClipPack(pack);
  } catch (err) {
    console.warn(`martial-anim.js: 팩 '${pack}' 로드 실패 — 폴백(${FALLBACK_ART_CLIP}) 사용:`, err?.message || err);
    return null;
  }
}

/** 발도/납도 전환 클립 팩(anims_transition)을 지연 로드한다(실패 시 예외 없이 null). */
export function ensureTransitionPack() {
  registerMartialAnimPacks();
  try {
    return loadClipPack("anims_transition").catch((err) => {
      console.warn("martial-anim.js: 팩 'anims_transition' 로드 실패 — 전환 없이 스왑 즉시 반영:", err?.message || err);
      return null;
    });
  } catch (err) {
    console.warn("martial-anim.js: 팩 'anims_transition' 로드 실패:", err?.message || err);
    return Promise.resolve(null);
  }
}

/** 무공 클립을 지연 로드 후 재생한다. 로드 전이면 폴백(fist_horse_twin)으로 즉시 끊김 없이 처리한다.
 * @param {object} rig createRig() 결과
 * @param {object} art data/martial-arts.json 항목
 * @param {object} [opts] rig.playClip 옵션 (fade, loop, timeScale, onFinished...)
 */
export function playArtAnim(rig, art, opts = {}) {
  if (!rig) return null;
  const resolved = resolveArtAnim(art);
  if (resolved.source === "fallback" && art?.anim?.pack && ANIM_PACK_FILES[art.anim.pack]) {
    ensureArtPack(art);
  }
  return rig.playClip(resolved.clip, {
    fade: opts.fade ?? 0.1,
    loop: opts.loop ?? false,
    timeScale: opts.timeScale ?? resolved.timeScale,
    ...opts,
  });
}
