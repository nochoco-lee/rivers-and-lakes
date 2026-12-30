// hero-roster.js — 전용 모델을 가진 문파 주요 인물 목록. 키 = NPC id.
//   모델 빌더(tools/models/hero-*.mjs)와 런타임(hero-npc.js)이 함께 읽는다.
//   colors: 주인공 팔레트에서 바꿀 재질색(sRGB), face: 얼굴 텍스처 옵션,
//   stance: 서 있을 때의 자세 [x, y, z] (characters.js 관례: armL = 히어로 왼팔)
import { chain, smooth } from "./hero-mesh.js?v=202612310100";

const sashChain = (k) => chain("Hips", (y) => smooth(1.04, 0.95, y), [`sash${k}0`, `sash${k}1`], [(y) => smooth(0.88, 0.76, y)]);

/** 불진(拂塵) 총채가 매달리는 자리(바인드 좌표) — 빌더와 흔들림 본이 함께 쓴다 */
export const WHISK_TIP = [0.28, 0.842, 0.232];
/** 등에 멘 검의 자루 끝(바인드 좌표) — 검술 */
export const POMMEL = [-0.262, 1.752, -0.15];

export const HERO_NPCS = {
  wudang_sect_master: {
    model: "hero_wudang_master_skinned",
    colors: {
      hand: 0xb8866a, hair: 0xe4e1da, lash: 0x8a827a, robe: 0xcdc8b8, robeDark: 0x2b405f, inner: 0xe9e5da,
      sash: 0xb28a46, trousers: 0xd5d0c2, leatherDark: 0x1e1b20,
    },
    face: { skin: "#bb896d", brow: "172,164,154", age: 1 },
    eyeOpen: 0.7,
    stride: 0.6,
    lightHair: true,
    emblem: "taiji",
    sway: {
      bones: [
        ["hair0", "Head", [0, 1.76, -0.11]], ["hair1", "hair0", [0, 1.55, -0.17]],
        ["beard0", "Head", [0, 1.6, 0.09]], ["beard1", "beard0", [0, 1.49, 0.13]],
        ["rib0", "Head", [0, 1.885, -0.11]], ["rib1", "rib0", [0, 1.75, -0.2]],
        ["sashL0", "Hips", [0.045, 1.03, 0.14]], ["sashL1", "sashL0", [0.055, 0.82, 0.185]],
        ["sashR0", "Hips", [-0.045, 1.03, 0.14]], ["sashR1", "sashR0", [-0.055, 0.82, 0.185]],
        ["whisk0", "LeftHand", WHISK_TIP], ["whisk1", "whisk0", [WHISK_TIP[0], WHISK_TIP[1] - 0.2, WHISK_TIP[2]]],
        ["tassel", "Spine2", POMMEL],
      ],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.8, 1.68, y), ["hair0", "hair1"], [(y) => smooth(1.6, 1.48, y)]),
        sway_beard: chain("Head", (y) => smooth(1.61, 1.55, y), ["beard0", "beard1"], [(y) => smooth(1.51, 1.44, y)]),
        sway_ribbon: chain("Head", (y) => smooth(1.87, 1.82, y), ["rib0", "rib1"], [(y) => smooth(1.77, 1.68, y)]),
        sway_sash_l: sashChain("L"), sway_sash_r: sashChain("R"),
        sway_whisk: chain("LeftHand", (y) => smooth(0.852, 0.815, y), ["whisk0", "whisk1"], [(y) => smooth(0.69, 0.58, y)]),
        sway_tassel: chain("Spine2", (y) => smooth(1.752, 1.72, y), ["tassel"]),
      },
      // [본, 달릴 때 날림, 최대각, 바람, 옆 흔들림, 밀어내는 다리, 늘어뜨림]
      springs: [
        ["hair0", 0.025, 0.18, 0.008, 0.012], ["hair1", 0.04, 0.3, 0.02, 0.03],
        ["beard0", -0.004, 0.05, 0.008, 0.012], ["beard1", -0.008, 0.08, 0.018, 0.025],
        ["rib0", 0.07, 0.5, 0.07, 0.1], ["rib1", 0.035, 0.25, 0.11, 0.14],
        ["sashL0", -0.05, 0.3, 0.018, 0.025, "legL"], ["sashL1", -0.02, 0.2, 0.03, 0.035],
        ["sashR0", -0.045, 0.3, 0.02, 0.025, "legR"], ["sashR1", -0.025, 0.2, 0.033, 0.035],
        ["whisk0", 0.06, 0.45, 0.03, 0.04, null, true], ["whisk1", 0.04, 0.3, 0.05, 0.06],
        ["tassel", 0.05, 0.4, 0.05, 0.08, null, true],
      ],
    },
    stance: { armL: [-0.12, 0, -0.1], foreL: [-1.05, 0, 0], armR: [0.03, 0, 0.1], foreR: [-0.12, 0, 0] },
  },
};
