// 지붕 처마 빠짐 회귀 테스트 (2027-01-02 사용자 제보)
// "벽 안쪽영역으로 추정되는 영역은 지붕에서도 안떨어지는데, 지붕위에서
//  벽 바깥쪽으로 추정되는영역은 지붕 위에서 아래로 빠지듯이 떨어지네"
//
// 원인: 시각 지붕은 벽보다 사방 0.7m 처마가 나오는데 밟기 플랫폼 스트립
// 길이가 w+0.7이라 좌우 처마 띠(벽 바깥 0.35m)에 플랫폼이 없었다.
// 정자·패방 지붕은 플랫폼 자체가 없었다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOF_EAVE_OVER, roofEaveHalf, roofPlatformStrips } from "../src/game/roof-platforms.js";
import { groundHeightFrom, spawnSurfaceHeightFrom, shiftElevationFrom } from "../src/game/collision-core.js";
import { courtyardSpec, courtyardCollision } from "../src/game/courtyard-kits-spec.js";

const toPlatforms = (strips: any[]) => strips.map((p) => ({
  minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2,
  top: p.top, roofRect: p.roofRect || null, step: false,
}));

test("지붕 플랫폼 스트립이 처마 끝까지 덮는다 (크기·회전 전수)", () => {
  for (const [w, d] of [[5, 4], [8, 6], [14, 10], [22.4, 12.6], [40, 40], [6, 14]] as const) {
    for (const rot90 of [false, true]) {
      const strips = roofPlatformStrips(100, 200, w, d, 1.3, 3.4, rot90);
      const { halfW, halfD } = roofEaveHalf(w, d);
      const [extX, extZ] = rot90 ? [halfD, halfW] : [halfW, halfD];
      const minX = Math.min(...strips.map((p) => p.x - p.w / 2));
      const maxX = Math.max(...strips.map((p) => p.x + p.w / 2));
      const minZ = Math.min(...strips.map((p) => p.z - p.d / 2));
      const maxZ = Math.max(...strips.map((p) => p.z + p.d / 2));
      assert.ok(minX <= 100 - extX + 1e-9 && maxX >= 100 + extX - 1e-9,
        `${w}x${d} rot90=${rot90} x 범위 ${minX}..${maxX} 처마 ±${extX}`);
      assert.ok(minZ <= 200 - extZ + 1e-9 && maxZ >= 200 + extZ - 1e-9,
        `${w}x${d} rot90=${rot90} z 범위 ${minZ}..${maxZ} 처마 ±${extZ}`);
      // 벽 바깥 처마 띠 한가운데에도 플랫폼이 있다
      const plats = toPlatforms(strips);
      const eaveX = rot90 ? 100 + halfD - ROOF_EAVE_OVER / 2 : 100 + halfW - ROOF_EAVE_OVER / 2;
      const eaveZ = rot90 ? 200 + halfW - ROOF_EAVE_OVER / 2 : 200;
      assert.ok(groundHeightFrom(plats, [], eaveX, eaveZ, 99, 1.3) > 1.3 + 3.4,
        `${w}x${d} rot90=${rot90} 처마 띠 지면 높이`);
    }
  }
});

test("지붕 위를 처마 끝까지 걸어도 빠지지 않는다 (실걸음 시뮬레이션)", () => {
  const w = 14, d = 10, baseY = 1.3, h = 3.4;
  const plats = toPlatforms(roofPlatformStrips(0, 0, w, d, baseY, h));
  const { halfW, halfD } = roofEaveHalf(w, d);
  // 용마루에서 사방 처마 끝까지 0.1m씩 걸으며 발 높이를 따라간다
  for (const [dx, dz, dist] of [[1, 0, halfW], [-1, 0, halfW], [0, 1, halfD], [0, -1, halfD]] as const) {
    let feetY = groundHeightFrom(plats, [], 0, 0, 99, baseY);
    for (let s = 0.1; s <= dist - 0.01; s += 0.1) {
      const g = groundHeightFrom(plats, [], dx * s, dz * s, feetY, baseY);
      assert.ok(g > baseY + h, `방향 ${dx},${dz} 거리 ${s.toFixed(1)}에서 지붕 아래로 빠짐 (g=${g})`);
      feetY = g;
    }
  }
  // 처마 끝을 지나면 떨어지는 게 맞다
  assert.equal(groundHeightFrom(plats, [], halfW + 0.3, 0, baseY + h + 0.34, baseY), baseY);
});

test("정자 지붕 플랫폼이 시각 처마 끝까지 덮고 스폰 높이를 오염시키지 않는다", () => {
  // 다관 정자: 시각 지붕 W=5.6+0.5, over 0.72 → 반폭 (6.1/2+0.72)=3.77
  const tea = courtyardSpec({ kind: "courtyard", kit: "tea_pavilion", x: 0, z: 0, baseY: 0 });
  const teaRoof = tea.platforms.filter((p: any) => p.kind === "roof");
  assert.equal(teaRoof.length, 5);
  assert.ok(Math.max(...teaRoof.map((p: any) => p.x + p.w / 2)) >= 3.77 - 0.01);
  assert.ok(Math.max(...teaRoof.map((p: any) => p.z + p.d / 2)) >= tea.pavilion.z + 3.77 - 0.01);
  // 기원 정자: 시각 지붕 W=4.6+0.5, over 0.6 → 반폭 3.15, D=3.4+0.5 → 반깊이 2.55
  const shrine = courtyardSpec({ kind: "courtyard", kit: "stele_shrine", x: 0, z: 0, baseY: 0 });
  const shrineRoof = shrine.platforms.filter((p: any) => p.kind === "roof");
  assert.equal(shrineRoof.length, 5);
  assert.ok(Math.max(...shrineRoof.map((p: any) => p.x + p.w / 2)) >= 3.15 - 0.01);
  assert.ok(Math.max(...shrineRoof.map((p: any) => p.z + p.d / 2)) >= shrine.pavilion.z + 2.55 - 0.01);
  // 정자 아래 스폰 높이는 지붕이 아니라 마루/지면이다
  const col = courtyardCollision(tea);
  const spawnY = spawnSurfaceHeightFrom(col.platforms, col.colliders, [], tea.pavilion.x, tea.pavilion.z, 0);
  assert.ok(spawnY < 1, `정자 아래 스폰 높이 ${spawnY} — 지붕 플랫폼이 오염시켰다`);
});

test("객잔 마을·도박장·패방 지붕 플랫폼이 시각 지붕 범위와 맞는다 (소스 감사)", () => {
  const hub = readFileSync(new URL("../src/game/hub.js", import.meta.url), "utf8");
  assert.match(hub, /addPlatform\(0, -8, 15\.6, 11\.5, 3\.6\)/); // 객잔 시각 지붕 폭 15.6·처마 ±5.74
  assert.match(hub, /addPlatform\(18, 7, 7\.2, 7\.2, 3\.3\)/);    // 도박장 시각 지붕 7.2×7.2
  const templates = readFileSync(new URL("../src/game/hub-templates.js", import.meta.url), "utf8");
  assert.match(templates, /addRotatedPlatform\(x, z, 4\.75, 1\.27, rotationY, baseY \+ 5\.35\)/); // 패방 지붕
  assert.match(templates, /over: ROOF_EAVE_OVER/); // 시각 처마와 플랫폼 상수 공유
});

test("90도 회전한 직사각형 건물 짧은쪽 처마 끝까지 걸어도 빠지지 않는다", () => {
  // 닫힌 건물 w=8,d=6을 90도 돌리면 시각 지붕은 월드 x ±3.7, z ±4.7.
  // 플랫폼을 안 돌리면 z ±3.7까지만 덮여 짧은쪽 벽(z=±3) 바깥
  // 처마 띠 1.0m가 비었다 (2027-01-02 재제보).
  const baseY = 1.3, h = 3.4;
  const plats = toPlatforms(roofPlatformStrips(0, 0, 8, 6, baseY, h, true));
  for (const [dx, dz, dist] of [[0, 1, 4.69], [0, -1, 4.69], [1, 0, 3.69], [-1, 0, 3.69]] as const) {
    let feetY = groundHeightFrom(plats, [], 0, 0, 99, baseY);
    for (let s = 0.1; s <= dist; s += 0.1) {
      const g = groundHeightFrom(plats, [], dx * s, dz * s, feetY, baseY);
      assert.ok(g > baseY + h, `회전 방향 ${dx},${dz} 거리 ${s.toFixed(1)}에서 빠짐 (g=${g})`);
      feetY = g;
    }
  }
  // 처마 귀 flare 끝점(×1.035)에서도 빠지지 않는다
  const { halfW, halfD } = roofEaveHalf(14, 10);
  const corner = toPlatforms(roofPlatformStrips(0, 0, 14, 10, baseY, h));
  assert.ok(groundHeightFrom(corner, [], halfW * 1.03, halfD * 1.03, 99, baseY) > baseY + h,
    "처마 귀 flare 끝점에서 빠짐");
});

test("닫힌 건물 회전·객잔 지붕 플랫폼 배선 (소스 감사)", () => {
  const templates = readFileSync(new URL("../src/game/hub-templates.js", import.meta.url), "utf8");
  assert.match(templates, /addRoofPlatforms\(x, z, w, d, baseY, h, rot90\)/);
  assert.match(templates, /addCollider\(x, z, rot90 \? d : w, rot90 \? w : d, baseY \+ h\)/);
  const layout = readFileSync(new URL("../src/game/hub-layout.js", import.meta.url), "utf8");
  assert.match(layout, /addRoofPlatforms\(el\.x, el\.z, w \+ 0\.2, d \* 1\.1416 - 1\.34/);
});

test("무한 황학서점 지붕 실걸음 — 기준고도 이동 뒤에도 벽 안쪽에서 빠지지 않는다", () => {
  // 황학서점 실치수 (data/hub-layouts.json wuhan): x=-65.2, z=47.3,
  // w=25, d=19.6, h=5, rotationY=-90도, 간판 있는 열린 건물.
  // 무한 기준고도 1.3m. 지붕 스트립 5장이 roofRect 하나를 공유하는데,
  // shiftElevation이 스트립마다 wallTopY를 올려 5→11.5m가 되면
  // 지붕 윗면(6.64~7.32m)보다 wallTopY가 높아 벽 안쪽 영역에서
  // 지붕 플랫폼이 전부 제외돼 실내로 떨어졌다 (2027-01-02 제보).
  const x = -65.2, z = 47.3, w = 25, d = 19.6, h = 5, baseY = 1.3;
  const roofRect = { minX: x - d / 2, maxX: x + d / 2, minZ: z - w / 2, maxZ: z + w / 2, wallTopY: h };
  const plats = toPlatforms(roofPlatformStrips(x, z, w, d, 0, h, true, roofRect));
  shiftElevationFrom([], plats, [], [], baseY);
  assert.equal(roofRect.wallTopY, baseY + h, "공유 roofRect는 한 번만 들어 올려야 한다");
  assert.deepEqual(plats.map((p) => +p.top.toFixed(2)), [6.64, 7.02, 7.32, 7.02, 6.64]);
  // 용마루(중심)에서 사방 처마 끝까지 실걸음: 긴쪽 z ±13.2, 짧은쪽 x ±10.5
  for (const [dx, dz, dist] of [[1, 0, 10.49], [-1, 0, 10.49], [0, 1, 13.19], [0, -1, 13.19],
    [1, 1, 16.8], [1, -1, 16.8], [-1, 1, 16.8], [-1, -1, 16.8]] as const) {
    const len = Math.hypot(dx, dz);
    let feetY = groundHeightFrom(plats, [], x, z, 99, baseY);
    assert.ok(feetY > baseY + h, "중심 용마루 지면 높이");
    for (let s = 0.1; s <= dist; s += 0.1) {
      const px = x + dx / len * s, pz = z + dz / len * s;
      if (Math.abs(px - x) > 10.5 || Math.abs(pz - z) > 13.2) break; // 처마 밖은 떨어지는 게 맞다
      const g = groundHeightFrom(plats, [], px, pz, feetY, baseY);
      assert.ok(g > baseY + h, `방향 ${dx},${dz} 거리 ${s.toFixed(1)} (${px.toFixed(1)},${pz.toFixed(1)})에서 빠짐 (g=${g})`);
      feetY = g;
    }
  }
  // 실내(벽 윗면 아래)에서는 여전히 지붕을 천장으로 밟지 않는다
  assert.equal(groundHeightFrom(plats, [], x, z, baseY + 0.24, baseY), baseY);
  // 배선 감사: physics.shiftElevation은 순수 함수에 위임한다
  const phys = readFileSync(new URL("../src/game/physics.js", import.meta.url), "utf8");
  assert.match(phys, /shiftElevationFrom\(colliders, platforms, ramps, waterZones, dy\)/);
  assert.doesNotMatch(phys, /roofRect\.wallTopY \+=/);
});
