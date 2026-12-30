// hero-roster.js — 전용 모델을 가진 문파 주요 인물 목록. 키 = NPC id.
//   모델 빌더(tools/models/hero-*.mjs)와 런타임(hero-npc.js)이 함께 읽는다.
//   colors: 주인공 팔레트에서 바꿀 재질색(sRGB), face: 얼굴 텍스처 옵션,
//   stance: 서 있을 때의 자세 [x, y, z] (characters.js 관례: armL = 히어로 왼팔)
import { chain, smooth } from "./hero-mesh.js?v=202612310830";

const sashChain = (k) => chain("Hips", (y) => smooth(1.04, 0.95, y), [`sash${k}0`, `sash${k}1`], [(y) => smooth(0.88, 0.76, y)]);

/** 불진(拂塵) 총채가 매달리는 자리(바인드 좌표) — 빌더와 흔들림 본이 함께 쓴다 */
export const WHISK_TIP = [0.28, 0.842, 0.232];
/** 등에 멘 검의 자루 끝(바인드 좌표) — 검술 */
export const POMMEL = [-0.262, 1.752, -0.15];

/** 손에 검집째 든 검: 쥐는 자리, 검집이 뻗는 방향, 자루 끝(바인드 좌표) — 화산파 */
export const GRIP = [0.27, 0.82, 0.012];
export const SWORD_DIR = [0, -0.45, -0.893];
export const HILT_END = [0.27, 0.93, 0.231];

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
  huashan_sect_master: {
    model: "hero_huashan_master_skinned",
    colors: {
      hand: 0xb07f62, hair: 0x2a221f, hairGrey: 0xaaa49c, lash: 0x140e0b, robe: 0xd3d0c8, robeDark: 0x5e2147, inner: 0xeeeae0,
      sash: 0x96242f, trousers: 0x2a2630, leatherDark: 0x1c1719, blossom: 0xd4577a,
    },
    face: { skin: "#b78263", brow: "34,24,20", age: 0.45, stubble: 0.85 },
    eyeOpen: 0.8,
    stride: 0.52,
    emblem: "plum",
    brocade: { ground: "#3a1530", line: "#e2bd6c" },
    sway: {
      bones: [
        ["hair0", "Head", [0, 1.76, -0.11]], ["hair1", "hair0", [0, 1.55, -0.17]],
        ["rib0", "Head", [0, 1.88, -0.11]], ["rib1", "rib0", [0, 1.75, -0.2]],
        ["sashL0", "Hips", [0.03, 1.02, 0.14]], ["sashL1", "sashL0", [0.04, 0.85, 0.185]],
        ["sashR0", "Hips", [-0.03, 1.02, 0.14]], ["sashR1", "sashR0", [-0.04, 0.85, 0.185]],
        ["cord0", "Hips", [-0.1, 1.04, 0.125]], ["cord1", "cord0", [-0.118, 0.86, 0.178]],
        ["tassel", "LeftHand", HILT_END],
      ],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.8, 1.68, y), ["hair0", "hair1"], [(y) => smooth(1.6, 1.48, y)]),
        sway_ribbon: chain("Head", (y) => smooth(1.87, 1.82, y), ["rib0", "rib1"], [(y) => smooth(1.77, 1.68, y)]),
        sway_sash_l: sashChain("L"), sway_sash_r: sashChain("R"),
        sway_cord: chain("Hips", (y) => smooth(1.04, 0.98, y), ["cord0", "cord1"], [(y) => smooth(0.89, 0.83, y)]),
        sway_tassel: chain("LeftHand", (y) => smooth(HILT_END[1] - 0.004, HILT_END[1] - 0.03, y), ["tassel"]),
      },
      springs: [
        ["hair0", 0.025, 0.18, 0.008, 0.012], ["hair1", 0.04, 0.3, 0.02, 0.03],
        ["rib0", 0.07, 0.5, 0.07, 0.1], ["rib1", 0.035, 0.25, 0.11, 0.14],
        ["sashL0", -0.05, 0.3, 0.018, 0.025, "legL"], ["sashL1", -0.02, 0.2, 0.03, 0.035],
        ["sashR0", -0.045, 0.3, 0.02, 0.025, "legR"], ["sashR1", -0.025, 0.2, 0.033, 0.035],
        ["cord0", -0.045, 0.3, 0.015, 0.025, "legR"], ["cord1", -0.03, 0.25, 0.035, 0.045],
        ["tassel", 0.05, 0.45, 0.05, 0.08, null, true],
      ],
    },
    // 왼손은 검을 앞으로 비껴 들고, 오른손은 뒷짐
    stance: { armL: [-0.14, 0, -0.1], foreL: [-0.34, 0, 0], armR: [0.67, -0.34, -0.04], foreR: [-0.72, 0, -0.63] },
  },
};
