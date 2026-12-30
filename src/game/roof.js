// roof.js — 곡선 기와 우진각 지붕 (순수 지오메트리).
// 오목한 지붕면 + 들린 처마 귀 + 수키와 골 + 내림마루·용마루·치미.
// 에셋(객잔·전각·패방)과 런타임(열린 건물 지붕)이 함께 쓴다.
import { add, mix, mul, norm, sub, cross } from "./geom.js?v=202612301800";

// tile: 지붕 색을 입힐 파트(정점색은 명암만), wood: 처마 밑·서까래 파트(실색)
export function curvedRoof(tile, wood, o) {
  const {
    W, D, eaveY, ridgeY, over = 0.9, lift = 0.45, ribGap = 0.5, ribSteps = 6,
    cols = 14, rows = 7, ridgeHalf = Math.max(0.3, W / 2 - D * 0.34), ribR = 0.085, rafters = true, beasts = true,
  } = o;
  const ex = W / 2 + over, ez = D / 2 + over, rx = Math.min(ridgeHalf, ex - 0.2), H = ridgeY - eaveY;
  const height = (u, v) => ridgeY - H * (1 - Math.pow(1 - v, 1.75)) +
    lift * Math.pow(Math.abs(2 * u - 1), 3.2) * Math.pow(v, 3);
  const flare = (u, v) => 1 + 0.035 * Math.pow(Math.abs(2 * u - 1), 4) * v * v * v;
  const half = (v) => mix(rx, ex, v);
  // 앞뒤 면 (s=±1), 좌우 면 (s=±1)
  const FB = (s) => (u, v) => {
    const k = flare(u, v);
    return [mix(-half(v), half(v), u) * k, height(u, v), s * ez * v * k];
  };
  const LR = (s) => (u, v) => {
    const k = flare(u, v);
    return [s * half(v) * k, height(u, v), mix(-ez * v, ez * v, u) * k];
  };
  const faces = [FB(1), FB(-1), LR(1), LR(-1)];
  const inside = [0, eaveY - 3, 0];
  for (const f of faces) {
    const top = [], bot = [];
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      top.push(Array.from({ length: cols + 1 }, (_, i) => f(i / cols, v)));
      bot.push(top[j].map((p) => [p[0] * 0.995, p[1] - 0.13, p[2] * 0.995]));
    }
    tile.grid(top, (j) => (j % 2 ? 0x9a9a9a : 0xaaaaaa), { ref: inside });
    wood.grid(bot, 0x6a4430, { ref: [0, ridgeY + 6, 0] });
    wood.grid([top[rows], bot[rows]], 0x4a3020, { ref: inside, smooth: false }); // 처마 끝 널
  }
  // 수키와 골: 지붕면을 타고 내려오는 반원통 + 끝의 와당
  const rib = (pts, lateral) => {
    const ringAt = pts.map((p) => {
      const L = mul(lateral, ribR);
      return [sub(p, L), add(add(p, mul(L, -0.55)), [0, ribR * 0.95, 0]),
        add(add(p, mul(L, 0.55)), [0, ribR * 0.95, 0]), add(p, L)];
    });
    tile.grid(ringAt, 0xf4f4f4, { ref: [pts[0][0] * 0.5, pts[0][1] - 4, pts[0][2] * 0.5] });
    // 와당 (끝막이 원판)
    const e = pts[pts.length - 1], d = norm(sub(e, pts[pts.length - 2]));
    const c = add(e, [d[0] * 0.02, ribR * 0.25, d[2] * 0.02]);
    const u = norm(lateral), v = norm(cross(d, u));
    tile.poly(Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      return add(c, add(mul(u, Math.cos(a) * ribR * 1.08), mul(v, Math.sin(a) * ribR * 1.08)));
    }), 0xffffff);
  };
  for (const s of [1, -1]) {
    const nx = Math.max(2, Math.floor((2 * ex - ribGap) / ribGap));
    for (let i = 0; i <= nx; i++) {
      const x = -ex + ribGap / 2 + (i * (2 * ex - ribGap)) / nx;
      const v0 = Math.max(0, (Math.abs(x) - rx) / (ex - rx));
      if (v0 > 0.9) continue;
      rib(Array.from({ length: ribSteps + 1 }, (_, k) => {
        const v = mix(v0, 1, k / ribSteps);
        const u = Math.max(0, Math.min(1, (x / half(v) + 1) / 2));
        return FB(s)(u, v);
      }), [1, 0, 0]);
    }
    const nz = Math.max(2, Math.floor((2 * ez - ribGap) / ribGap));
    for (let i = 0; i <= nz; i++) {
      const z = -ez + ribGap / 2 + (i * (2 * ez - ribGap)) / nz;
      const v0 = Math.max(0.02, Math.abs(z) / ez);
      if (v0 > 0.9) continue;
      rib(Array.from({ length: ribSteps + 1 }, (_, k) => {
        const v = mix(v0, 1, k / ribSteps);
        return LR(s)(Math.max(0, Math.min(1, (z / (ez * v) + 1) / 2)), v);
      }), [0, 0, 1]);
    }
  }
  // 내림마루 (네 귀로 뻗고 끝이 하늘로 들린다)
  const thick = Math.min(1, D / 6 + 0.35);
  for (const s of [1, -1])
    for (const u of [0, 1]) {
      const path = Array.from({ length: 9 }, (_, k) => add(FB(s)(u, k / 8), [0, 0.1 * thick, 0]));
      const end = path[path.length - 1], out = norm([end[0] - path[7][0], 0, end[2] - path[7][2]]);
      path.push(add(end, [out[0] * 0.22 * thick, 0.16 * thick, out[2] * 0.22 * thick]));
      path.push(add(end, [out[0] * 0.34 * thick, 0.42 * thick, out[2] * 0.34 * thick]));
      tile.tube(path, [...Array(9).fill(0.12 * thick), 0.09 * thick, 0.025], 0x8c8c8c, { seg: 6 });
      for (const v of beasts ? [0.72, 0.82, 0.92] : []) { // 잡상
        const p = add(FB(s)(u, v), [0, 0.26 * thick, 0]);
        tile.blob(p, 0.065 * thick, 0.11 * thick, 0.065 * thick, 0x707070, 6, 4);
      }
    }
  // 용마루 + 치미
  const t = thick;
  tile.rbox(rx * 2 + 0.1, 0.34 * t, 0.34 * t, 0.07, 0x808080, 0, ridgeY + 0.12 * t, 0);
  tile.rbox(rx * 2 + 0.1, 0.09 * t, 0.44 * t, 0.03, 0xd0d0d0, 0, ridgeY + 0.33 * t, 0);
  for (const s of [1, -1]) {
    const base = [s * rx, ridgeY + 0.1 * t, 0];
    const horn = [[0, 0, 0], [0.22, 0.28, 0], [0.18, 0.66, 0], [-0.06, 0.88, 0], [-0.26, 0.8, 0]]
      .map(([x, y]) => add(base, [s * x * t, y * t, 0]));
    tile.tube(horn, [[0.2 * t, 0.2 * t], [0.18 * t, 0.17 * t], [0.12 * t, 0.12 * t],
      [0.08 * t, 0.07 * t], [0.02, 0.02]], 0x787878, { seg: 7, side: [0, 0, 1] });
  }
  if (!rafters) return;
  // 서까래: 처마 밑에 고르게 내민 둥근 나무와 마구리
  const rafter = (f, u) => {
    const a = add(f(u, 0.74), [0, -0.17, 0]), b = add(f(u, 0.975), [0, -0.17, 0]);
    wood.tube([a, b], 0.065, 0x8e3a2a, { seg: 5, caps: false });
    wood.blob(b, 0.072, 0.072, 0.072, 0xd8b86a, 5, 3);
  };
  for (const s of [1, -1]) {
    const nu = Math.round((2 * ex) / 0.62);
    for (let i = 1; i < nu; i++) rafter(FB(s), i / nu);
    const nv = Math.round((2 * ez) / 0.62);
    for (let i = 1; i < nv; i++) rafter(LR(s), i / nv);
  }
}
