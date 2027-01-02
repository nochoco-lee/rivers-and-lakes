// spear-geometry.js — 창(槍) 18종 순수 절차 메시 빌더 (THREE·DOM 없음).
// SwordParts·swordSlotMaterial을 재사용해 검·도·봉과 동일한 인터페이스를 유지한다.
// 좌표 규격: 원점(0,0,0) = 손 그립 중심, 창 축 = Z(z0 < 0 < z1, +Z가 창날 방향), back: true.
import { mix, mixV, rgb } from "./geom.js";
import { SwordParts, swordSlotMaterial } from "./weapon-parts.js";

const PI = Math.PI, TAU = PI * 2;
const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

function addCollar(b, spec, zBase) {
  const r = spec.shaftRadius;
  switch (spec.collarStyle) {
    case "none":
      break;
    case "gold_collar":
      b.tube("guard", [[0, 0, zBase - 0.085], [0, 0, zBase + 0.01]], (t) => r * (1.28 + Math.sin(t * PI) * 0.22), { seg: 16 });
      b.tube("accent", [[0, 0, zBase - 0.095], [0, 0, zBase - 0.072]], () => r * 1.48, { seg: 16 });
      break;
    case "plum":
      b.tube("guard", [[0, 0, zBase - 0.06], [0, 0, zBase + 0.012]], () => r * 1.24, { seg: 14 });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * TAU;
        b.ellipsoid("guard", [Math.cos(ang) * (r + 0.016), Math.sin(ang) * (r + 0.016), zBase + 0.004], [0.011, 0.014, 0.009], { seg: 8, rings: 5 });
      }
      b.ellipsoid("accent", [0, 0, zBase - 0.018], [r * 1.4, r * 1.4, 0.012], { seg: 12, rings: 6 });
      break;
    case "dragon_scale":
      b.tube("guard", [[0, 0, zBase - 0.095], [0, 0, zBase + 0.012]], (t) => r * (1.28 + Math.sin(t * PI) * 0.18),
        { seg: 16, wave: (ang, k) => 1 + 0.12 * Math.sin(ang * 6 + k * 14) });
      b.tube("accent", [[0, 0, zBase - 0.06], [0, 0, zBase - 0.035]], () => r * 1.48, { seg: 12 });
      break;
    case "snowflake":
      b.tube("guard", [[0, 0, zBase - 0.06], [0, 0, zBase + 0.01]], () => r * 1.26, { seg: 6 });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        b.tube("accent", [
          [dx * r * 0.9, dy * r * 0.9, zBase + 0.004],
          [dx * 0.048, dy * 0.048, zBase + 0.004],
        ], (t) => 0.0055 * (1 - t * 0.5), { seg: 6 });
      }
      break;
    case "cloud":
      b.tube("guard", [[0, 0, zBase - 0.08], [0, 0, zBase + 0.015]], () => r * 1.32, { seg: 16 });
      for (const dir of [-1, 1]) {
        b.tube("guard", [
          [0, dir * r * 1.1, zBase],
          [0, dir * 0.056, zBase + 0.016],
          [0, dir * 0.064, zBase + 0.038],
        ], (t) => [0.011 * (1 - t * 0.25), 0.011 * (1 - t * 0.35)], { seg: 8 });
        b.ellipsoid("accent", [0, dir * 0.058, zBase + 0.028], [0.009, 0.011, 0.011], { seg: 8, rings: 5 });
      }
      break;
    default: // ring
      b.tube("guard", [[0, 0, zBase - 0.06], [0, 0, zBase + 0.01]], (t) => r * (1.2 + Math.sin(t * PI) * 0.14), { seg: 14 });
  }
}

function addSpearHead(b, spec, zBase) {
  const len = spec.headLen;
  const half = spec.headHalf;
  const th = spec.headThick;
  const rustFn = spec.rust ? (p) => {
    const t = Math.max(0, Math.min(1, (p[2] - zBase) / len));
    const patch = Math.max(0, Math.sin(t * 26 + p[1] * 140) * Math.cos(t * 11));
    const base = rgb(spec.bladeMat.color);
    const rust = rgb(0x7c3422);
    const ratio = rust.map((v, i) => Math.min(1.4, v / Math.max(0.05, base[i])));
    return mixV([1, 1, 1], ratio, Math.min(0.65, patch * 0.8));
  } : null;

  if (spec.headStyle === "charred_wood") {
    b.tube("blade", range(12, (t) => [0, 0, zBase - 0.04 + t * (len + 0.04)]),
      (t) => Math.max(0.001, spec.shaftRadius * (1 - Math.pow(t, 1.35))), { seg: 12 });
    return;
  }

  const n = spec.headStyle === "serpent" ? 34 : 20;
  const rows = range(n, (t) => {
    const z = zBase + t * len;
    const wave = spec.headStyle === "serpent" ? Math.sin(t * PI * 4.5) * 0.016 * (1 - t * 0.45) : 0;
    let w;
    if (spec.headStyle === "broad") {
      w = half * (t < 0.25 ? mix(0.55, 1.05, t / 0.25) : Math.pow(Math.max(0, 1 - (t - 0.25) / 0.75), 0.72));
    } else if (spec.headStyle === "slender") {
      w = half * (t < 0.16 ? mix(0.45, 1.0, t / 0.16) : Math.pow(Math.max(0, 1 - (t - 0.16) / 0.84), 0.92));
    } else if (spec.headStyle === "serpent") {
      w = half * (t < 0.12 ? mix(0.5, 1.0, t / 0.12) : Math.pow(Math.max(0, 1 - (t - 0.12) / 0.88), 0.78));
    } else {
      w = half * (t < 0.22 ? mix(0.45, 1.0, t / 0.22) : Math.pow(Math.max(0, 1 - (t - 0.22) / 0.78), 0.82));
    }
    w = Math.max(0.0005, w);
    const curT = Math.max(0.0004, th * (1 - t * 0.82));
    return [
      [0, wave + w, z],
      [curT * 0.55, wave + w * 0.45, z],
      [curT, wave, z],
      [curT * 0.55, wave - w * 0.45, z],
      [0, wave - w, z],
      [-curT * 0.55, wave - w * 0.45, z],
      [-curT, wave, z],
      [-curT * 0.55, wave + w * 0.45, z],
      [0, wave + w, z],
    ];
  });
  b.grid("blade", rows, { color: rustFn, ref: (m) => [0, 0, m[2]] });

  // 발광 라인 (용담창 · 파천극)
  if (spec.glowLine) {
    for (const side of [-1, 1]) {
      b.tube("glow", range(12, (t) => {
        const u = t * 0.78;
        const z = zBase + 0.015 + u * len;
        const x = side * (th * (1 - u * 0.82) + 0.0006);
        return [x, 0, z];
      }), () => [0.0014, 0.0032], { seg: 6 });
    }
  }

  // 점강창: 창날 양옆 작은 날개(가지)
  if (spec.headStyle === "winged") {
    for (const dir of [-1, 1]) {
      b.tube("blade", [
        [0, dir * 0.015, zBase + 0.025],
        [0, dir * 0.056, zBase + 0.06],
        [0, dir * 0.072, zBase + 0.095],
      ], (t) => [0.0045 * (1 - t * 0.7), 0.009 * (1 - t * 0.7)], { seg: 6 });
    }
  }

  // 이릉창(쌍지창): 양옆으로 뻗은 미늘(가지날) 2개
  if (spec.headStyle === "trident") {
    for (const dir of [-1, 1]) {
      b.tube("blade", [
        [0, dir * 0.014, zBase + 0.01],
        [0, dir * 0.078, zBase + 0.06],
        [0, dir * 0.092, zBase + 0.165],
      ], (t) => [0.0055 * (1 - t * 0.6), 0.012 * (1 - t * 0.65)], { seg: 6 });
      b.ellipsoid("guard", [0, dir * 0.062, zBase + 0.042], [0.008, 0.01, 0.01], { seg: 8, rings: 5 });
    }
  }

  // 파천극: 양쪽에 결합된 반월형 도끼날(월아)
  if (spec.headStyle === "halberd") {
    for (const dir of [-1, 1]) {
      b.tube("guard", [
        [0, dir * 0.016, zBase + 0.055],
        [0, dir * 0.062, zBase + 0.055],
      ], () => [0.009, 0.013], { seg: 8 });
      const arcRows = range(14, (t) => {
        const ang = (t - 0.5) * PI * 1.1;
        const cz = zBase + 0.055 + Math.sin(ang) * 0.135;
        const cy = dir * (0.048 + Math.cos(ang) * 0.068);
        const w = 0.026 * Math.pow(Math.max(0.05, Math.cos(ang)), 0.65);
        return [
          [0, cy + dir * w, cz],
          [0.0045, cy, cz],
          [0, cy - dir * w * 0.8, cz],
          [-0.0045, cy, cz],
          [0, cy + dir * w, cz],
        ];
      });
      b.grid("blade", arcRows, { ref: (m) => [0, dir * 0.05, zBase + 0.055] });
    }
  }
}

function buildSpearPole(b, spec, z0, z1) {
  const zHeadBase = z1 - spec.headLen;
  // 자루(hilt 슬롯)
  b.tube("hilt", [[0, 0, z0], [0, 0, (z0 + zHeadBase) / 2], [0, 0, zHeadBase + 0.01]], () => spec.shaftRadius, { seg: 16 });

  // 녹림철창: 낡은 가죽 띠 감음
  if (spec.wrapMat && spec.id === "nokrim_iron_spear") {
    for (let i = 0; i < 8; i++) {
      const z = -0.14 + i * 0.04;
      b.tube("wrap", range(12, (t) => [Math.cos(t * TAU) * (spec.shaftRadius + 0.002), Math.sin(t * TAU) * (spec.shaftRadius + 0.002), z]),
        () => 0.0036, { seg: 5, caps: false, up: [0, 0, 1] });
    }
  }

  // 오금창: 자루 전체 금테 마디
  if (spec.ringCount > 0) {
    for (let i = 0; i < spec.ringCount; i++) {
      const u = 0.14 + (i / (spec.ringCount - 1)) * 0.72;
      const z = mix(z0, zHeadBase, u);
      b.tube("guard", [[0, 0, z - 0.018], [0, 0, z + 0.018]], () => spec.shaftRadius * 1.24, { seg: 16 });
    }
  }

  // 하단 쇠물미(Butt spike)
  if (spec.buttSpike) {
    b.tube("guard", [[0, 0, z0 - 0.006], [0, 0, z0 + 0.075]], () => spec.shaftRadius * 1.15, { seg: 14 });
    b.tube("accent", [[0, 0, z0 - 0.048], [0, 0, z0 - 0.004]], (t) => mix(0.003, spec.shaftRadius * 1.12, t), { seg: 12 });
  }

  // 창날 밑동 칼라 + 창날
  addCollar(b, spec, zHeadBase);
  addSpearHead(b, spec, zHeadBase);

  // 술(홍영) — 창날 밑동 아래로 풍성하게 드리운 장식 (호미창은 흑금 호피 줄무늬)
  if (spec.tassel) {
    const tLen = spec.tassel.length || 0.16;
    const zT = zHeadBase - 0.04;
    const hasStripe = !!spec.tassel.stripeColor;
    const stripeLin = hasStripe ? rgb(spec.tassel.stripeColor) : null;
    const baseLin = rgb(spec.tassel.color);
    const colFn = hasStripe ? (p) => {
      const u = Math.max(0, Math.min(1, (zT - p[2]) / tLen));
      return Math.floor(u * 6) % 2 === 1 ? stripeLin.map((v, i) => Math.min(1.2, v / Math.max(0.05, baseLin[i]))) : 1;
    } : null;
    b.tube("tassel", [
      [0, 0, zT + 0.018],
      [0, 0, zT - tLen * 0.45],
      [0, 0, zT - tLen],
    ], (t) => spec.shaftRadius * 1.12 + t * 0.022, {
      seg: 16,
      wave: (ang) => 1 + 0.2 * Math.sin(ang * 9),
      color: colFn,
    });
  }
}

export function buildSpearGeometry(spec) {
  const hand = new SwordParts();
  buildSpearPole(hand, spec, spec.z0, spec.z1);

  const stowed = new SwordParts();
  buildSpearPole(stowed, spec, spec.z0 - 0.1, spec.z1 - 0.1);

  const sheathed = new SwordParts(); // 창은 등에 수납하므로 빈 그룹

  return { hand, stowed, sheathed, totalLength: spec.totalLength };
}

export { swordSlotMaterial as spearSlotMaterial };
