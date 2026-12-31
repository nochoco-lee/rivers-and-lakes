// npc-face-pool.js — 일반 NPC 얼굴 텍스처 256×256 · 최대 24슬롯 LRU 풀 (GPU 상한 ~8.2MB 고정)
//
//   · hero-face.js 의 paintFace(비파괴 DNA 옵션 확장)를 256×256 캔버스에 그린다. 장문인 1024px 출력은 그대로.
//   · 슬롯 하나 = 256² RGBA 캔버스 + CanvasTexture + skin MeshStandardMaterial. 최대 24개(≈0.35MB×24 ≈ 8.2MB mip 포함).
//   · 거리 히스테리시스: ≤14m 장착 / >18m 반환 (faceLodAction) — 프레임당 최대 2장만 굽는다(pump).
//   · 2026-12-31 텍스처 복구 연동: 모바일 백그라운드 복귀로 2D 캔버스가 비워지면(evicted) 새 <canvas>에
//     다시 그린다(recover / texture.userData.repaintCanvas). 비워진 검은 캔버스를 GPU에 덮어쓰지 않는다.
import { paintFace } from "./hero-face.js?v=202612311300";
import { isCanvasBlank } from "./textures.js?v=202612311300";
import { facePaintOptions } from "./npc-dna.js?v=202612311300";

export const NPC_FACE_SIZE = 256;
export const NPC_FACE_POOL_MAX = 24;
export const NPC_FACE_NEAR = 14;           // ≤14m → 장착
export const NPC_FACE_FAR = 18;            // >18m → 반환
export const NPC_FACE_BAKE_PER_FRAME = 2;  // 프레임당 최대 굽기 수 (스터터 방지)
export const NPC_FACE_BYTES = Math.round(NPC_FACE_SIZE * NPC_FACE_SIZE * 4 * 4 / 3); // RGBA + 밉 체인 ≈ 0.35MB
export const NPC_FACE_POOL_BYTES = NPC_FACE_BYTES * NPC_FACE_POOL_MAX;               // ≈ 8.2MB 상한

/** 장착 여부와 거리로 다음 동작을 정한다: "attach" | "release" | "keep" (경계 떨림 방지 히스테리시스) */
export function faceLodAction(dist, equipped) {
  if (!Number.isFinite(dist)) return "keep";
  if (equipped) return dist > NPC_FACE_FAR ? "release" : "keep";
  return dist <= NPC_FACE_NEAR ? "attach" : "keep";
}

function makeDefaultFaceMaterial(texture) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: texture, roughness: 0.6, metalness: 0, vertexColors: true, side: THREE.DoubleSide,
    emissive: new THREE.Color(1, 1, 1), emissiveMap: texture, emissiveIntensity: 0.09,
  });
  m.name = "npc_face_skin";
  m.userData.sharedMat = true;
  return m;
}

/**
 * @param {{ max?: number, size?: number, paint?: (ctx, dna) => void, makeMaterial?: (texture) => THREE.Material }} opts
 */
export function createNpcFacePool(opts = {}) {
  const max = opts.max ?? NPC_FACE_POOL_MAX;
  const size = opts.size ?? NPC_FACE_SIZE;
  const paint = opts.paint || ((ctx, dna) => paintFace(ctx, size, size, facePaintOptions(dna)));
  const makeMaterial = opts.makeMaterial || makeDefaultFaceMaterial;
  const slots = [];
  const byKey = new Map();
  let pendingQueue = [];
  let clock = 0, hits = 0, misses = 0, paints = 0, evictions = 0;

  function createSlot() {
    const cv = document.createElement("canvas"); cv.width = size; cv.height = size;
    const texture = new THREE.CanvasTexture(cv);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 4;
    const material = makeMaterial(texture);
    const slot = { key: null, dna: null, canvas: cv, texture, material, lastUsed: 0, paints: 0, ready: false, pending: false };
    texture.userData.repaintCanvas = () => { paintSlot(slot); }; // refreshRenderState(force) 재그리기 훅
    slots.push(slot);
    return slot;
  }
  function paintSlot(slot) {
    if (!slot || !slot.dna) return false;
    // evicted(비워진) 캔버스를 재사용하지 않고 항상 새 <canvas> 에 그린 뒤 갈아 끼운다.
    const cv = document.createElement("canvas"); cv.width = size; cv.height = size;
    paint(cv.getContext("2d"), slot.dna);
    slot.canvas = cv; slot.texture.image = cv; slot.texture.needsUpdate = true;
    slot.paints++; paints++; slot.ready = true; slot.pending = false;
    return true;
  }
  function pickVictim() {
    for (const s of slots) if (!s.key) return { slot: s, evicted: null };
    let victim = slots[0];
    for (const s of slots) if (s.lastUsed < victim.lastUsed) victim = s;
    return { slot: victim, evicted: victim.key };
  }

  const pool = {
    max, size, slots,
    has: (key) => byKey.has(key),
    get: (key) => byKey.get(key) || null,
    /** key(NPC id)의 슬롯을 얻는다. 이미 있으면 hit(touch), 없으면 빈 슬롯 또는 LRU 슬롯을 재사용(굽기는 pump). */
    acquire(key, dna) {
      const cur = byKey.get(key);
      if (cur) { hits++; cur.lastUsed = ++clock; return cur; }
      misses++;
      if (slots.length === 0 || (slots.length < max && slots.every((s) => s.key))) createSlot();
      const { slot, evicted } = pickVictim();
      if (evicted != null) {
        evictions++;
        byKey.delete(evicted);
        slot.key = null; slot.dna = null; slot.ready = false; slot.pending = false;
      }
      slot.key = key; slot.dna = dna; slot.lastUsed = ++clock; slot.ready = false; slot.pending = true;
      byKey.set(key, slot); pendingQueue.push(slot);
      return slot;
    },
    touch(key) { const s = byKey.get(key); if (!s) return null; hits++; s.lastUsed = ++clock; return s; },
    /** 대기 중인 슬롯을 프레임당 최대 maxBake 장 굽는다. 구운 슬롯 배열을 돌려준다. */
    pump(maxBake = NPC_FACE_BAKE_PER_FRAME) {
      const baked = []; let n = 0;
      while (pendingQueue.length && n < maxBake) {
        const slot = pendingQueue.shift();
        if (!slot.pending || slot.key == null) continue;
        paintSlot(slot); baked.push(slot); n++;
      }
      return baked;
    },
    release(key) {
      const s = byKey.get(key); if (!s) return false;
      byKey.delete(key);
      s.key = null; s.dna = null; s.ready = false; s.pending = false;
      return true;
    },
    /** 모바일 eviction 복구: 활성 슬롯 중 캔버스가 비었거나 아직 안 구운 것만 새 <canvas> 로 다시 그린다. */
    recover() {
      const out = { checked: 0, evicted: [], repainted: [], texturesUpdated: 0 };
      for (const s of slots) {
        if (!s.key || !s.dna) continue;
        out.checked++;
        const blank = isCanvasBlank(s.canvas);
        if (!blank && s.ready) continue; // 건강한 캔버스는 건드리지 않는다
        if (blank) out.evicted.push(s.key);
        paintSlot(s); out.repainted.push(s.key); out.texturesUpdated++;
      }
      return out;
    },
    /** 검수 훅: 백그라운드 eviction 재현 — 활성 슬롯의 2D 백킹 스토어를 비운다. */
    evictCanvases() {
      const evicted = [];
      for (const s of slots) {
        if (!s.key || !s.canvas) continue;
        const ctx = s.canvas.getContext && s.canvas.getContext("2d");
        if (ctx && typeof ctx.clearRect === "function") ctx.clearRect(0, 0, size, size);
        if (typeof s.canvas._setBlank === "function") s.canvas._setBlank(true); // 테스트 가짜 캔버스 훅
        s.ready = false; evicted.push(s.key);
      }
      return evicted;
    },
    stats() {
      const active = slots.filter((s) => s.key);
      return {
        active: byKey.size, max, hits, misses, paints, evictions,
        pending: slots.filter((s) => s.pending).length, slots: slots.length,
        bytes: slots.length * NPC_FACE_BYTES, maxBytes: max * NPC_FACE_BYTES,
        lru: active.sort((a, b) => a.lastUsed - b.lastUsed).map((s) => ({ key: s.key, lastUsed: s.lastUsed, ready: s.ready, paints: s.paints })),
      };
    },
    /** 거점 언로드: 슬롯 텍스처·재질을 안전하게 dispose 하고 풀을 비운다. */
    dispose() {
      let n = 0;
      for (const s of slots) {
        byKey.delete(s.key);
        if (s.texture && s.texture.dispose) s.texture.dispose();
        if (s.material && s.material.dispose) s.material.dispose();
        n++;
      }
      slots.length = 0; byKey.clear(); pendingQueue = [];
      clock = 0; hits = 0; misses = 0; paints = 0; evictions = 0;
      return n;
    },
  };
  return pool;
}
