// tools/models/verify-npc-female.mjs — 여성 NPC 원형 모델(npc_female_skinned.gltf) 검증
//   ① 머리캡 레이캐스트: hair_bun · hair_loose 각각 정수리·뒤통수·옆머리 전 표본에서 피부(두상)가 머리카락을 뚫고 나오는 표본 0개,
//      두상 표면 대비 최소 여유 ≥ 1.0mm. 정수리 폐합(r=0) 여부 확인.
//   ② glTF 구조: 토글 노드(hair_bun / hair_loose / hair_nun 빈 노드) · 9재질 슬롯 이름·순서 · boot 무광 슬롯 · tris 예산.
// 사용: node tools/models/verify-npc-female.mjs   (실패 시 exit 1)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SkinBuilder } from "../../src/game/hero-mesh.js";

const recMap = new WeakMap();
const origGrid = SkinBuilder.prototype.grid;
SkinBuilder.prototype.grid = function (mat, rows, opts) {
  const part = this.part(mat);
  const start = part.idx.length;
  const r = origGrid.call(this, mat, rows, opts);
  let rec = recMap.get(this); if (!rec) recMap.set(this, (rec = []));
  rec.push({ mat, R: rows.length, C: rows[0].length, start, end: part.idx.length, part, rows });
  return r;
};
const { buildAll, FEMALE_CHECK } = await import("./npc-female.mjs");
const builders = buildAll();
const fails = [];
const fail = (m) => { fails.push(m); console.log("  FAIL:", m); };

function trisOf(rec) {
  const p = rec.part.pos, idx = rec.part.idx, out = [];
  for (let t = rec.start; t < rec.end; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    out.push([[p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], [p[c * 3], p[c * 3 + 1], p[c * 3 + 2]]]);
  }
  return out;
}
function rayTri(o, d, v0, v1, v2) {
  const e1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
  const e2 = [v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]];
  const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2];
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  const tv = [o[0] - v0[0], o[1] - v0[1], o[2] - v0[2]];
  const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return null;
  const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
  const v = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return null;
  return (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) * inv;
}

console.log("== 머리캡 레이캐스트 (중심 → 캡 표본 광선, 두상 삼각형 최후 교점)");
const bodyRecs = recMap.get(builders.body);
const headRec = bodyRecs.find((r) => r.mat === "skin" && r.R === FEMALE_CHECK.headGrid.rows && r.C === FEMALE_CHECK.headGrid.cols);
if (!headRec) throw new Error("head grid not found");
const headTris = trisOf(headRec);
const topSpread = Math.max(...headRec.rows[headRec.rows.length - 1].map((p) => Math.hypot(p[0], p[1] - headRec.rows[headRec.rows.length - 1][0][1], p[2])));
if (topSpread > 1e-9) fail(`head crown row not collapsed (spread ${topSpread})`);
else console.log(`  head crown cap closed (r=0), head tris=${headTris.length}`);

const C = FEMALE_CHECK.hairCenter;
const report = {};
for (const [name, b] of Object.entries(builders)) {
  if (name === "body") continue;
  const rec = recMap.get(b).find((r) => r.mat === "hair");
  const tris = trisOf(rec);
  // 정수리 폐합: 마지막 행(정수리 한 점)의 모든 열이 같은 좌표인지
  const last = rec.rows[rec.rows.length - 1];
  const spread = Math.max(...last.map((p) => Math.hypot(p[0] - last[0][0], p[1] - last[0][1], p[2] - last[0][2])));
  if (spread > 1e-9) fail(`${name}: crown row not collapsed (spread ${spread})`);
  let minAll = 1e9, worst = null, poke = 0, samples = 0, pokeCrown = 0, pokeBack = 0, crownSamples = 0, backSamples = 0;
  for (const [a, bb, c] of tris) {
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6 - i; j++) {
      const u = i / 6, v = j / 6, w = 1 - u - v;
      const P = [0, 1, 2].map((k) => a[k] * u + bb[k] * v + c[k] * w);
      const dx = P[0] - C[0], dy = P[1] - C[1], dz = P[2] - C[2];
      const L = Math.hypot(dx, dy, dz), dir = [dx / L, dy / L, dz / L];
      let tmax = -1;
      for (const [v0, v1, v2] of headTris) { const t = rayTri(C, dir, v0, v1, v2); if (t !== null && t > tmax) tmax = t; }
      samples++;
      const crown = P[1] > C[1] + 0.02, back = P[2] < C[2] - 0.02;
      if (crown) crownSamples++; if (back) backSamples++;
      const margin = tmax > 0 ? L - tmax : L;
      const isPoke = tmax > 0 && L < tmax + 0.0003;
      if (isPoke) { poke++; if (crown) pokeCrown++; if (back) pokeBack++; }
      if (margin < minAll) { minAll = margin; worst = { P: P.map((x) => +x.toFixed(4)), L: +L.toFixed(4), tmax: +tmax.toFixed(4) }; }
    }
  }
  report[name] = { capTris: tris.length, samples, poke, pokeCrown, pokeBack, crownSamples, backSamples, minClearanceMm: +(minAll * 1000).toFixed(2), crownClosed: spread <= 1e-9 };
  console.log(`  ${name}: capTris=${tris.length} samples=${samples} (crown ${crownSamples} / back ${backSamples}) poke=${poke} (crown ${pokeCrown} / back ${pokeBack}) minClearance=${(minAll * 1000).toFixed(2)}mm crownClosed=${spread <= 1e-9}`);
  if (poke > 0) fail(`${name}: scalp poke samples = ${poke}`);
  if (minAll < 0.001) fail(`${name}: min clearance ${(minAll * 1000).toFixed(2)}mm < 1.0mm (worst ${JSON.stringify(worst)})`);
}

console.log("== glTF 구조");
const root = dirname(fileURLToPath(import.meta.url));
const gltfPath = join(root, "..", "..", "assets", "models", "npc_female_skinned.gltf");
const g = JSON.parse(readFileSync(gltfPath, "utf8"));
const names = g.nodes.map((n) => n.name);
const meshNodes = g.nodes.filter((n) => n.mesh != null);
const bySlot = Object.fromEntries(meshNodes.map((n) => [n.name, g.meshes[n.mesh].primitives.reduce((s, p) => s + g.accessors[p.indices].count / 3, 0)]));
const totalTris = Object.values(bySlot).reduce((s, v) => s + v, 0);
const outputs = ["hair_bun", "hair_loose", "hair_nun"].filter((n) => names.includes(n));
const nun = g.nodes.find((n) => n.name === "hair_nun");
for (const n of ["hair_bun", "hair_loose", "hair_nun"]) if (!names.includes(n)) fail(`missing toggle node ${n}`);
if (nun && nun.mesh != null) fail("hair_nun must be an empty (no-mesh) node");
const MATS = ["robe", "inner", "robeDark", "trousers", "sash", "skin", "boot", "eye", "hair"];
const matNames = g.materials.map((m) => m.name);
if (JSON.stringify(matNames) !== JSON.stringify(MATS)) fail(`materials ${matNames} != ${MATS}`);
const boot = g.materials.find((m) => m.name === "boot");
if (!boot) fail("missing boot material");
else {
  const p = boot.pbrMetallicRoughness;
  if (JSON.stringify(p.baseColorFactor) !== JSON.stringify([1, 1, 1, 1]) || p.roughnessFactor !== 0.92 || p.metallicFactor !== 0) fail(`boot slot mismatch ${JSON.stringify(p)}`);
}
if (totalTris < 4200 || totalTris > 5800) fail(`total tris ${totalTris} outside 4,200–5,800`);
const visibleMax = Math.max(...["hair_bun", "hair_loose"].map((h) => (bySlot.body || 0) + (bySlot[h] || 0)));
if (visibleMax < 3800 || visibleMax > 4800) fail(`visible tris ${visibleMax} outside 3,800–4,800`);
const kb = +(readFileSync(gltfPath).length / 1024).toFixed(1);
if (kb < 250 || kb > 380) fail(`file size ${kb} KB outside 250–380 KB`);
console.log(`  nodes=${g.nodes.length} meshes=${g.meshes.length} bySlot=${JSON.stringify(bySlot)} total=${totalTris} visibleMax=${visibleMax} size=${kb}KB`);
console.log(`  materials=${matNames.join(", ")} boot=${JSON.stringify(boot.pbrMetallicRoughness)} toggleNodes=${outputs.join(", ")} (hair_nun mesh=${nun && nun.mesh})`);
console.log(JSON.stringify({ report, totalTris, visibleMax, kb, failures: fails.length }));
if (fails.length) { console.log(`VERIFY FAILED (${fails.length})`); process.exit(1); }
console.log("VERIFY PASSED — 머리캡 뚫림 0 · 최소 여유 ≥1.0mm · 구조/예산 통과");
