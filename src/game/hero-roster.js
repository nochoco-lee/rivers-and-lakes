// hero-roster.js — 전용 모델을 가진 문파 주요 인물 목록. 키 = NPC id.
//   모델 빌더(tools/models/hero-*.mjs)와 런타임(hero-npc.js)이 함께 읽는다.
//   colors: 주인공 팔레트에서 바꿀 재질색(sRGB), face: 얼굴 텍스처 옵션,
//   stance: 서 있을 때의 자세 [x, y, z] (characters.js 관례: armL = 히어로 왼팔)
import { chain, smooth } from "./hero-mesh.js";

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
  emei_sect_master: {
    model: "hero_emei_master_skinned",
    colors: {
      hand: 0xd5a68a, hair: 0x231b1f, lash: 0x120b0c, robe: 0xe4e0d6, robeDark: 0x2c6461, inner: 0xf1ede4,
      sash: 0xc4872c, trousers: 0xdcd7ca, leatherDark: 0x3a2a24, blossom: 0xe48aa4,
    },
    face: { skin: "#d2a184", brow: "38,24,24", age: 0.12, browArch: 0.6, browThick: 0.85, mouthCurve: 0.0012, lipTone: "170,44,58", lipTone2: "196,66,78", makeup: true },
    eyeOpen: 0.98,
    scale: 0.955,
    stride: 0.5,
    emblem: "lotus",
    brocade: { ground: "#17403f", line: "#e6c678" },
    sway: {
      bones: [
        ["hair0", "Head", [0, 1.74, -0.125]], ["hair1", "hair0", [0, 1.5, -0.17]], ["hair2", "hair1", [0, 1.3, -0.19]],
        ["side0", "Head", [0, 1.6, 0.06]], ["side1", "side0", [0, 1.47, 0.11]],
        ["boyoL", "Head", [0.096, 1.862, -0.02]], ["boyoR", "Head", [-0.096, 1.862, -0.02]],
        ["sashL0", "Hips", [0.032, 1.11, 0.135]], ["sashL1", "sashL0", [0.045, 0.84, 0.19]],
        ["sashR0", "Hips", [-0.032, 1.11, 0.135]], ["sashR1", "sashR0", [-0.045, 0.84, 0.19]],
        ["beads", "RightHand", [-0.262, 0.848, 0.012]],
      ],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.76, 1.64, y), ["hair0", "hair1", "hair2"],
          [(y) => smooth(1.55, 1.43, y), (y) => smooth(1.34, 1.24, y)]),
        sway_side: chain("Head", (y) => smooth(1.63, 1.55, y), ["side0", "side1"], [(y) => smooth(1.5, 1.42, y)]),
        sway_boyo_l: chain("Head", (y) => smooth(1.86, 1.84, y), ["boyoL"]),
        sway_boyo_r: chain("Head", (y) => smooth(1.86, 1.84, y), ["boyoR"]),
        sway_sash_l: chain("Hips", (y) => smooth(1.11, 1.02, y), ["sashL0", "sashL1"], [(y) => smooth(0.9, 0.78, y)]),
        sway_sash_r: chain("Hips", (y) => smooth(1.11, 1.02, y), ["sashR0", "sashR1"], [(y) => smooth(0.9, 0.78, y)]),
        sway_beads: chain("RightHand", (y) => smooth(0.852, 0.83, y), ["beads"]),
      },
      springs: [
        ["hair0", 0.02, 0.14, 0.008, 0.012], ["hair1", 0.035, 0.26, 0.018, 0.026], ["hair2", 0.04, 0.3, 0.03, 0.04],
        ["side0", -0.006, 0.07, 0.01, 0.016], ["side1", -0.012, 0.12, 0.024, 0.034],
        ["boyoL", 0.05, 0.4, 0.07, 0.1, null, true], ["boyoR", 0.05, 0.4, 0.07, 0.1, null, true],
        ["sashL0", -0.05, 0.3, 0.018, 0.025, "legL"], ["sashL1", -0.02, 0.2, 0.03, 0.035],
        ["sashR0", -0.045, 0.3, 0.02, 0.025, "legR"], ["sashR1", -0.025, 0.2, 0.033, 0.035],
        ["beads", 0.04, 0.4, 0.04, 0.06, null, true],
      ],
    },
    // 오른손은 가슴 앞에 세워 한 손 합장, 왼손은 허리의 검자루 위에
    stance: { armL: [0.34, 0.6, 0.11], foreL: [-0.78, 0.92, -1.07], armR: [-0.21, -0.59, -0.18], foreR: [-2.05, -0.46, -0.28] },
    hands: { RightHand: [0.3273, -0.1156, 0.3324, -0.8769] },
  },
  kunlun_sect_master: {
    model: "hero_kunlun_master_skinned",
    colors: {
      hand: 0xa97557, hair: 0xb6bbc2, lash: 0x55555a, robe: 0x2c4866, robeDark: 0x1a2a41, inner: 0xbfd0dc,
      sash: 0x6f8fab, trousers: 0x232830, leatherDark: 0x2e231c, fur: 0xe6e4df, ice: 0x8fd4f2,
    },
    face: { skin: "#b07757", lipTone: "142,88,74", lipTone2: "160,106,92", brow: "186,188,192", age: 0.95, stubble: 0.35 },
    eyeOpen: 0.7,
    scale: 1.04,
    stride: 0.6,
    lightHair: true,
    emblem: "snow",
    brocade: { ground: "#15263c", line: "#c9dbea" },
    sway: {
      bones: [
        ["hair0", "Head", [0, 1.74, -0.115]], ["hair1", "hair0", [0, 1.55, -0.16]],
        ["cape0", "Spine2", [0, 1.28, -0.17]], ["cape1", "cape0", [0, 0.95, -0.22]], ["cape2", "cape1", [0, 0.62, -0.27]],
      ],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.76, 1.66, y), ["hair0", "hair1"], [(y) => smooth(1.6, 1.5, y)]),
        sway_cape: chain("Spine2", (y) => smooth(1.36, 1.2, y), ["cape0", "cape1", "cape2"],
          [(y) => smooth(1.02, 0.88, y), (y) => smooth(0.7, 0.54, y)]),
      },
      springs: [
        ["hair0", 0.025, 0.18, 0.01, 0.014], ["hair1", 0.04, 0.3, 0.022, 0.03],
        ["cape0", 0.02, 0.14, 0.008, 0.008], ["cape1", 0.045, 0.3, 0.02, 0.018], ["cape2", 0.06, 0.4, 0.04, 0.03],
      ],
    },
    // 검을 앞에 짚고 두 손을 손잡이에 모은다
    stance: { armL: [-0.07, 1.08, -0.32], foreL: [-1.51, 1.13, 0.05], armR: [-0.13, -1.32, 0.49], foreR: [-0.85, 0.47, -0.47] },
    hands: { RightHand: [-0.0353, 0.0166, -0.0096, 0.9992], LeftHand: [0.0397, 0.0354, 0.0776, -0.9956] },
  },
  kongtong_sect_master: {
    model: "hero_kongtong_master_skinned",
    colors: {
      hand: 0xa66f4f, hair: 0x8f8b86, lash: 0x4a4744, robe: 0x566d7c, robeDark: 0x283843, inner: 0xd0d6d0,
      sash: 0x8a6a3f, trousers: 0x2b3036, leatherDark: 0x1c1c1c, gourd: 0xb9772f,
    },
    face: { skin: "#ad7350", lipTone: "138,82,68", lipTone2: "156,100,86", brow: "164,160,154", age: 0.9, stubble: 0.3, mouthCurve: 0.0028, browArch: 1.1 },
    eyeOpen: 0.62,
    scale: 0.99,
    stride: 0.55,
    lightHair: true,
    emblem: "ridge",
    brocade: { ground: "#1d2b36", line: "#cdbb86" },
    sway: {
      bones: [["beard0", "Head", [0, 1.6, 0.115]], ["gourd0", "Hips", [-0.235, 1.0, 0.08]]],
      weights: {
        sway_beard: chain("Head", (y) => smooth(1.6, 1.54, y), ["beard0"], []),
        sway_gourd: () => [["gourd0", 1]],
      },
      springs: [["beard0", 0.012, 0.07, 0.006, 0.008], ["gourd0", 0.035, 0.3, 0.006, 0.03]],
    },
    // 가슴 앞에서 오른 주먹을 왼손바닥으로 감싸는 포권
    stance: { armL: [-0.55, 0.72, -0.24], foreL: [-1.15, -0.56, 0.78], armR: [0.35, -1.25, 0.79], foreR: [-1.87, 0.27, 0.15] },
    hands: { RightHand: [0.0318, -0.0372, 0.0225, 0.9985], LeftHand: [-0.0374, -0.0189, 0.0285, -0.9987] },
  },
  qingcheng_sect_master: {
    model: "hero_qingcheng_master_skinned",
    colors: {
      hand: 0xaa7452, hair: 0x7f7c79, lash: 0x46423f, robe: 0x1d4c47, robeDark: 0x11302d, inner: 0xbcd3c6,
      sash: 0x22323f, trousers: 0x2a302e, leatherDark: 0x1e1a17,
    },
    face: { skin: "#b07a58", lipTone: "138,84,70", lipTone2: "156,102,88", brow: "122,118,114", age: 0.9, stubble: 0.15, mouthCurve: 0.0026, browArch: 0.9 },
    eyeOpen: 0.66,
    scale: 1.01,
    stride: 0.52,
    lightHair: true,
    emblem: "bamboo",
    brocade: { ground: "#0c2925", line: "#a6d2b8" },
    sway: {
      bones: [["beard0", "Head", [0, 1.6, 0.115]], ["beard1", "beard0", [0, 1.48, 0.155]],
        ["hair0", "Head", [0, 1.72, -0.115]], ["hair1", "hair0", [0, 1.6, -0.155]],
        ["rib0", "Head", [0, 1.815, -0.11]], ["rib1", "rib0", [0, 1.7, -0.17]], ["jade0", "Hips", [0.105, 1.05, 0.14]]],
      weights: {
        sway_beard: chain("Head", (y) => smooth(1.6, 1.54, y), ["beard0", "beard1"], [(y) => smooth(1.51, 1.45, y)]),
        sway_hair: chain("Head", (y) => smooth(1.73, 1.67, y), ["hair0", "hair1"], [(y) => smooth(1.63, 1.56, y)]),
        sway_ribbon: chain("Head", (y) => smooth(1.81, 1.76, y), ["rib0", "rib1"], [(y) => smooth(1.72, 1.66, y)]),
        sway_jade: () => [["jade0", 1]],
      },
      springs: [["beard0", 0.01, 0.06, 0.005, 0.008], ["beard1", 0.018, 0.1, 0.01, 0.012], ["hair0", 0.015, 0.1, 0.008, 0.012],
        ["hair1", 0.026, 0.18, 0.015, 0.02], ["rib0", 0.03, 0.24, 0.018, 0.02], ["rib1", 0.045, 0.35, 0.03, 0.03], ["jade0", 0.03, 0.28, 0.006, 0.03]],
    },
    // 오른손은 수염을 쓸고, 왼손은 목검을 늘어뜨린다
    stance: { armL: [-0.06, -0.6, -0.13], foreL: [-0.48, 0.69, 0.38], armR: [-0.97, -1.34, -0.48], foreR: [-2.25, -0.05, 0.22] },
    hands: { RightHand: [-0.017, -0.1004, -0.0436, 0.9938] },
  },
  diancang_sect_master: {
    model: "hero_diancang_master_skinned",
    colors: {
      hand: 0xab7552, hair: 0x8f8b86, lash: 0x4a4642, robe: 0x8fa9bb, robeDark: 0x243a66, inner: 0xe9e4d6,
      sash: 0x96302a, trousers: 0x333a46, leather: 0x4c3526, leatherDark: 0x221a16, ice: 0x2f86b8,
    },
    glow: 0x4fb4e8,
    face: { skin: "#b27c59", lipTone: "142,88,72", lipTone2: "160,106,90", brow: "112,108,104", age: 0.72, stubble: 0.3, mouthCurve: 0.0022, browArch: 0.7 },
    eyeOpen: 0.7,
    scale: 1.02,
    stride: 0.48,
    lightHair: true,
    emblem: "flysword",
    brocade: { ground: "#14213f", line: "#cfdcea" },
    sway: {
      bones: [["hair0", "Head", [0, 1.9, -0.1]], ["hair1", "hair0", [0, 1.7, -0.17]],
        ["rib0", "Head", [0, 1.77, -0.14]], ["rib1", "rib0", [0, 1.66, -0.187]], ["fly0", "Spine2", [0, 1.42, -0.1]]],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.88, 1.8, y), ["hair0", "hair1"], [(y) => smooth(1.73, 1.64, y)]),
        sway_ribbon: chain("Head", (y) => smooth(1.765, 1.72, y), ["rib0", "rib1"], [(y) => smooth(1.69, 1.63, y)]),
        sway_fly: () => [["fly0", 1]],
      },
      // fly0 은 검에서 떨어진 축이라 좌우 흔들림이 곧 둥실거림이 되고, hang 이라 몸이 숙어도 곧게 선다
      springs: [["hair0", 0.012, 0.08, 0.006, 0.01], ["hair1", 0.026, 0.2, 0.016, 0.022],
        ["rib0", 0.03, 0.22, 0.016, 0.02], ["rib1", 0.045, 0.34, 0.03, 0.03], ["fly0", 0.008, 0.06, 0.004, 0.15, null, true]],
    },
    // 오른손은 검결(劍指)을 맺고, 왼손은 뒷짐을 진다
    stance: { armL: [0.44, 0.31, -0.05], foreL: [-0.8, 0.45, 1.04], armR: [-0.48, 0.06, -0.08], foreR: [-1.89, -0.17, -0.78] },
    hands: { RightHand: [0.2705, -0.1809, 0.3413, -0.8818], LeftHand: [0.1262, 0.4043, -0.166, -0.8905] },
  },
  // 개방의 우두머리(직함은 방주 — 낙양 분타주는 따로 있다)
  gaebang_npc1: {
    model: "hero_gaebang_chief_skinned",
    colors: {
      hand: 0xa66f4c, hair: 0x2e251f, lash: 0x160f0b, robe: 0x75613f, robeDark: 0x453a2e, inner: 0xa9987a,
      sash: 0xa42a20, trousers: 0x57513f, leather: 0x6a4428, jade: 0x1c6e3c, gourd: 0xa8662a,
    },
    face: { skin: "#a9724f", lipTone: "132,76,60", lipTone2: "150,94,74", brow: "38,30,24", age: 0.55, stubble: 0.85, mouthCurve: 0.0016, browArch: 0.4 },
    eyeOpen: 0.72,
    scale: 1.05,
    stride: 0.8,
    emblem: "bowl",
    brocade: { ground: "#3a3024", line: "#b8a47c" },
    sway: {
      bones: [["hair0", "Head", [0, 1.72, -0.115]], ["hair1", "hair0", [0, 1.6, -0.16]],
        ["rib0", "Head", [0, 1.74, -0.15]], ["rib1", "rib0", [0, 1.67, -0.185]], ["tas0", "RightHand", [-0.288, 0.822, 0.517]]],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.73, 1.66, y), ["hair0", "hair1"], [(y) => smooth(1.63, 1.55, y)]),
        sway_ribbon: chain("Head", (y) => smooth(1.755, 1.72, y), ["rib0", "rib1"], [(y) => smooth(1.69, 1.63, y)]),
        sway_tassel: () => [["tas0", 1]],
      },
      springs: [["hair0", 0.014, 0.1, 0.008, 0.012], ["hair1", 0.026, 0.18, 0.016, 0.022], ["rib0", 0.032, 0.24, 0.02, 0.022],
        ["rib1", 0.046, 0.34, 0.03, 0.03], ["tas0", 0.04, 0.3, 0.035, 0.05, null, true]],
    },
    // 오른손은 타구봉을 세워 짚고, 왼손은 허리에 얹는다
    stance: { armL: [0.29, 0.02, -0.53], foreL: [-1.46, -0.04, 1.07], armR: [0.41, -0.01, 0.18], foreR: [-1.53, 0.02, 0.14] },
    hands: { RightHand: [-0.2268, -0.1122, 0.0542, 0.9659], LeftHand: [-0.0457, 0.1712, 0.1791, 0.9677] },
  },
  // 사천당가 가주 당천영(만천독영) — id 는 승격 전의 이름을 그대로 쓴다
  cd_dangga_youth: {
    model: "hero_dangga_master_skinned",
    colors: {
      hand: 0xbb8563, hair: 0x1c1720, lash: 0x100c12, robe: 0x1f5a41, robeDark: 0x0f2f22, inner: 0xa6d4b6,
      sash: 0x2e8a62, trousers: 0x1c2a23, leather: 0x4a342a, leatherDark: 0x161a17, jade: 0x4cc79a,
    },
    face: { skin: "#c08d6c", lipTone: "150,88,86", lipTone2: "168,106,102", brow: "34,26,34", age: 0.14, stubble: 0.08, mouthCurve: 0.003, browArch: 1.1 },
    eyeOpen: 0.66,
    scale: 1.02,
    stride: 0.78,
    emblem: "darts",
    brocade: { ground: "#0f3324", line: "#c2ddcd" },
    sway: {
      bones: [["hair0", "Head", [0, 1.72, -0.115]], ["hair1", "hair0", [0, 1.55, -0.165]], ["pin0", "Head", [0.073, 1.884, -0.045]]],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.73, 1.65, y), ["hair0", "hair1"], [(y) => smooth(1.58, 1.48, y)]),
        sway_pin: () => [["pin0", 1]],
      },
      springs: [["hair0", 0.014, 0.1, 0.008, 0.012], ["hair1", 0.028, 0.22, 0.018, 0.024], ["pin0", 0.04, 0.3, 0.03, 0.06, null, true]],
    },
    // 오른손은 비도를 부채꼴로 쥐어 어깨 높이로, 왼손은 녹피 주머니에 얹는다
    stance: { armL: [0.31, -0.02, -0.26], foreL: [-1.12, -0.04, 0.69], armR: [-0.45, 0.25, 0.39], foreR: [-2.24, -0.35, -0.3] },
    hands: { RightHand: [0.0527, -0.3321, 0.3138, -0.888], LeftHand: [0.2393, 0.1616, 0.2351, 0.9281] },
  },
  // 녹림 채주 한협직(통행료호객)
  nokrim_npc1: {
    model: "hero_nokrim_chief_skinned",
    colors: {
      hand: 0xa56c47, hair: 0x1f1a17, lash: 0x120d0a, robe: 0x4a5630, robeDark: 0x2a311c, inner: 0xbcae88,
      sash: 0x96301d, trousers: 0x322c21, leather: 0x66422a, leatherDark: 0x2a1b10, jade: 0x2f8f66, fur: 0xe2953a,
    },
    face: { skin: "#a96d49", lipTone: "130,74,60", lipTone2: "148,92,74", brow: "30,24,20", age: 0.5, stubble: 0.75, mouthCurve: -0.0022, browArch: 0.15 },
    eyeOpen: 0.58,
    scale: 1.08,
    stride: 0.72,
    emblem: "stockade",
    brocade: { ground: "#333a20", line: "#b59a5c" },
    sway: {
      bones: [["hair0", "Head", [0, 1.75, -0.13]], ["hair1", "hair0", [0, 1.62, -0.17]], ["tas0", "RightHand", [-0.302, 0.822, 0.447]]],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.76, 1.68, y), ["hair0", "hair1"], [(y) => smooth(1.65, 1.57, y)]),
        sway_tassel: () => [["tas0", 1]],
      },
      springs: [["hair0", 0.014, 0.1, 0.008, 0.012], ["hair1", 0.026, 0.18, 0.016, 0.022], ["tas0", 0.04, 0.3, 0.035, 0.05, null, true]],
    },
    // 오른손은 개산대도를 세워 짚고, 왼손은 통행료 은자를 받아 내민다
    stance: { armL: [-0.03, -0.06, -0.12], foreL: [-1.27, -0.62, 0.35], armR: [0.33, -0.01, 0.43], foreR: [-1.48, 0.03, 0.01] },
    hands: { RightHand: [-0.2102, -0.191, 0.0173, 0.9587], LeftHand: [-0.0005, 0.4837, -0.0653, 0.8728] },
  },
  // 흑도 두목 강기우(혈수도객)
  heukdo_chief: {
    model: "hero_heukdo_chief_skinned",
    colors: {
      hand: 0xac7c5a, hair: 0x8a858d, lash: 0x3a3538, robe: 0x3a3844, robeDark: 0x201c27, inner: 0x86261f,
      sash: 0x9c2c22, trousers: 0x201e24, leather: 0x563c2a, leatherDark: 0x1d161a, jade: 0x3f9a72, gourd: 0x6a3620,
    },
    face: { skin: "#ab7857", lipTone: "130,80,68", lipTone2: "148,98,84", brow: "96,90,94", age: 0.72, stubble: 0.22, mouthCurve: 0.0006, browArch: 0.55 },
    eyeOpen: 0.56,
    scale: 1.03,
    stride: 0.55,
    hold: 0.85, // 걸을 때도 곰방대와 환도 자루를 쥔 팔을 거의 흔들지 않는다
    emblem: "bloodhand",
    brocade: { ground: "#221218", line: "#c8a04c" },
    sway: {
      bones: [["cape0", "Spine2", [0, 1.24, -0.19]], ["cape1", "cape0", [0, 0.9, -0.23]], ["cape2", "cape1", [0, 0.6, -0.27]],
        ["tas0", "RightHand", [-0.276, 0.814, -0.128]]],
      weights: {
        sway_cape: chain("Spine2", (y) => smooth(1.32, 1.16, y), ["cape0", "cape1", "cape2"],
          [(y) => smooth(0.98, 0.84, y), (y) => smooth(0.68, 0.52, y)]),
        sway_tassel: () => [["tas0", 1]],
      },
      springs: [["cape0", 0.018, 0.12, 0.007, 0.007], ["cape1", 0.04, 0.27, 0.018, 0.016], ["cape2", 0.055, 0.36, 0.034, 0.026],
        ["tas0", 0.04, 0.3, 0.035, 0.05, null, true]],
    },
    // 오른손은 곰방대를 들고, 왼손은 허리의 환도 자루를 짚는다
    stance: { armL: [0.25, -0.01, -0.23], foreL: [-1.32, -0.02, 0.48], armR: [-0.26, 0.09, 0.07], foreR: [-1.98, -0.23, -0.76] },
    hands: { RightHand: [0.0938, 0.1386, -0.4391, 0.8827], LeftHand: [0.0276, 0.1157, 0.1996, 0.9726] },
  },
  surochae_npc1: {
    model: "hero_surochae_chief_skinned",
    colors: {
      hand: 0x9c6a46, hair: 0x3a302a, lash: 0x17110d, robe: 0x2c4a5c, robeDark: 0x1c2c38, inner: 0xc2b394,
      sash: 0x2f6a72, trousers: 0x3c454c, leather: 0x6e4c2e, leatherDark: 0x2a1e16, jade: 0x3a8f80,
    },
    face: { skin: "#9c6a48", lipTone: "122,72,56", lipTone2: "142,90,72", brow: "44,34,28", age: 0.6, stubble: 0.8, mouthCurve: 0.0008, browArch: 0.45 },
    eyeOpen: 0.66,
    scale: 1.04,
    stride: 0.85,
    hold: 0.9, // 걸을 때도 대도를 어깨에 걸치고 왼손은 허리에 둔다
    emblem: "riverwave",
    brocade: { ground: "#1c2c38", line: "#b8a47c" },
    sway: {
      bones: [["hair0", "Head", [0, 1.66, -0.13]], ["hair1", "hair0", [0, 1.54, -0.18]],
        ["sash0", "Hips", [-0.07, 0.99, 0.17]], ["sash1", "sash0", [-0.07, 0.86, 0.22]], ["tas0", "RightHand", [-0.284, 0.834, -0.17]]],
      weights: {
        sway_hair: chain("Head", (y) => smooth(1.66, 1.6, y), ["hair0", "hair1"], [(y) => smooth(1.57, 1.5, y)]),
        sway_sash: chain("Hips", (y) => smooth(1.0, 0.93, y), ["sash0", "sash1"], [(y) => smooth(0.89, 0.81, y)]),
        sway_tassel: () => [["tas0", 1]],
      },
      springs: [["hair0", 0.016, 0.12, 0.008, 0.012], ["hair1", 0.03, 0.22, 0.018, 0.022], ["sash0", 0.02, 0.2, 0.012, 0.014, "legR"],
        ["sash1", 0.035, 0.3, 0.024, 0.022, "legR"], ["tas0", 0.04, 0.3, 0.035, 0.05, null, true]],
    },
    // 오른손은 대도를 어깨에 걸쳐 메고, 왼손은 허리에 얹는다
    stance: { armL: [0.29, 0.02, -0.53], foreL: [-1.46, -0.04, 1.07], armR: [-0.22, -0.01, 0.24], foreR: [-2.32, 0.03, -0.39] },
    hands: { RightHand: [-0.0638, -0.125, -0.2177, 0.9659], LeftHand: [-0.0457, 0.1712, 0.1791, 0.9677] },
  },
};
