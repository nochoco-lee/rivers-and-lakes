// hero-npc.js — 문파 주요 인물의 전용 모델 런타임. 목록과 생김새는 hero-roster.js.
// 몸은 일반 인물(makePerson)로 먼저 서 있다가, 모델을 받으면 바꿔 끼운다. 실패하면 일반 인물로 남는다.
import { attachHero } from "./hero-core.js";
import { makeMaterials } from "./hero-materials.js";
import { HERO_NPCS } from "./hero-roster.js";

export { HERO_NPCS };
const materialCache = new Map(); // 거점을 드나들어도 텍스처는 한 번만 만든다

const PARTS = ["armL", "armR", "foreL", "foreR"];

export async function loadHeroNpc(person, id, { renderer }) {
  const def = HERO_NPCS[id];
  let mats = materialCache.get(id);
  if (!mats) materialCache.set(id, (mats = makeMaterials(renderer, def)));
  const url = new URL(`../../assets/models/${def.model}.gltf`, import.meta.url).href;
  const hero = await attachHero(person, { name: "hero_" + id, url, ...mats, sway: def.sway });
  if (def.scale) hero.model.group.scale.setScalar(def.scale); // 발바닥이 원점이라 땅에 붙은 채 키만 달라진다
  // 손목 자세: 공용 동작은 손 본을 돌리지 않으므로 서 있을 때만 여기서 잡는다
  const wrists = Object.entries(def.hands || {}).map(([bone, q]) => [hero.B[bone], new THREE.Quaternion().fromArray(q)]);
  const rest = new THREE.Quaternion();
  let time = Math.random() * 20, calm = 1;
  person.npcHero = {
    bones: hero.B, proxies: hero.proxies, meshes: hero.model.meshes,
    /** animatePerson 뒤에 부른다. opts = { downed, swinging, light } */
    update(dt, o = {}) {
      time += dt;
      const still = !o.downed && !o.swinging && (person.anim?.speed ?? 0) < 0.25;
      calm += ((still ? 1 : 0) - calm) * Math.min(1, dt * 5);
      // hold: 손에 물건을 쥔 인물은 걸을 때도 팔 자세를 그만큼 유지한다 (공격 동작에는 적용하지 않음)
      const keep = o.swinging ? calm : Math.max(calm, def.hold ?? 0);
      if (!o.downed) {
        const stride = def.stride ?? 1; // 긴 도포를 입은 인물은 보폭을 줄인다
        for (const part of ["legL", "legR", "shinL", "shinR"]) hero.proxies[part].rotation.x *= stride;
        for (const part of PARTS) { // 가만히 있을 때는 그 인물의 자세를 잡는다
          const goal = def.stance?.[part], r = hero.proxies[part].rotation;
          if (goal) r.set(r.x + (goal[0] - r.x) * keep, r.y + (goal[1] - r.y) * keep, r.z + (goal[2] - r.z) * keep);
        }
        const head = hero.proxies.headPivot.rotation; // 천천히 둘러본다
        head.y += Math.sin(time * 0.29) * Math.sin(time * 0.11) * 0.22 * calm;
        head.x += (0.02 + Math.sin(time * 0.47) * 0.025) * calm;
      }
      for (const [bone, q] of wrists) bone.quaternion.copy(rest).slerp(q, o.downed ? 0 : keep);
      hero.tick(dt, o);
    },
  };
  person.npcHero.update(0);
  return person;
}
