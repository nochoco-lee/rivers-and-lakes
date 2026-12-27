// 거점 레이아웃 스케일 변환 (2026-12-28 건물·거점 확대).
// 사용자 지시: 나중에 객잔에 앉아 밥 먹고 침실에서 자고 주루에서 술 마시는
// 사람이 있을 것이므로 건물을 미리 크게 만들고 거점·지도도 비례해 키운다.
//
// 규칙: 수평 좌표·건물 footprint·길·구역·bounds는 factor배, 건물/성벽/테라스
// 높이는 heightFactor배(전부 같은 비율로 키우면 탑처럼 된다). 탁자·상자·
// 소품 같은 가구 크기는 그대로 두고 자리만 옮긴다. 노점은 1.2배만.
// 담장 높이는 경공으로 뛰어넘는 기준이라 그대로 둔다.
//
// 사용: node tools/scale-hub-layouts.mjs [factor] [heightFactor]
// data/hub-layouts.json의 hubScale에 누적 배율을 기록한다. gen-*.mjs 생성기는
// 옛 스케일 좌표를 쓰므로, 재생성한 거점은 이 도구로 다시 키워야 한다
// (생성기 헤더 경고 참조). 적용 후 node tools/embed-hub-layouts.mjs 필수.
import { readFileSync, writeFileSync } from "node:fs";

const r2 = (v) => Math.round(v * 100) / 100;

export function scaleLayout(layout, F, H) {
  const fx = (v) => r2(v * F), fh = (v) => r2(v * H);
  const b = layout.bounds;
  layout.bounds = { minX: fx(b.minX), maxX: fx(b.maxX), minZ: fx(b.minZ), maxZ: fx(b.maxZ) };
  const g = layout.ground;
  g.w = fx(g.w); g.d = fx(g.d);
  if (g.x) g.x = fx(g.x);
  if (g.z) g.z = fx(g.z);
  for (const z of layout.zones || []) {
    z.minX = fx(z.minX); z.maxX = fx(z.maxX); z.minZ = fx(z.minZ); z.maxZ = fx(z.maxZ);
  }
  for (const road of layout.roads || []) {
    road.x = fx(road.x); road.z = fx(road.z);
    road.w = fx(road.w); road.d = fx(road.d);
    if (road.y) road.y = fh(road.y);
  }
  for (const el of layout.elements || []) {
    el.x = fx(el.x); el.z = fx(el.z);
    if (el.baseY) el.baseY = fh(el.baseY);
    switch (el.kind) {
      case "hall": case "inn_building": case "den_building":
        el.w = fx(el.w); el.d = fx(el.d); if (el.h) el.h = fh(el.h); break;
      case "stall":
        el.w = r2(el.w * 1.2); el.d = r2(el.d * 1.2); break; // 노점은 조금만
      case "wall":
        el.w = fx(el.w); el.d = fx(el.d); if (el.h) el.h = fh(el.h); break;
      case "fence": // 길이는 키우고 높이는 경공 기준이라 유지
        el.w = fx(el.w); el.d = fx(el.d); break;
      case "terrace":
        el.w = fx(el.w); el.d = fx(el.d); if (el.h) el.h = fh(el.h); break;
      case "ramp":
        el.w = fx(el.w); el.d = fx(el.d);
        if (el.h0) el.h0 = fh(el.h0);
        if (el.h1) el.h1 = fh(el.h1);
        break;
      case "arena": case "canal":
        el.w = fx(el.w); el.d = fx(el.d);
        if (el.bridges) el.bridges = el.bridges.map(fx);
        break;
      case "peak":
        if (el.scale) el.scale = r2(el.scale * 1.2); break;
      default: break; // gate/table/chest/signpost: 자리만 이동, 크기 유지
    }
  }
  for (const p of layout.props || []) {
    p.x = fx(p.x); p.z = fx(p.z);
    if (p.baseY) p.baseY = fh(p.baseY);
  }
  for (const n of layout.npcs || []) {
    n.x = fx(n.x); n.z = fx(n.z);
    if (n.y) n.y = fh(n.y);
    if (n.wanderRadius) n.wanderRadius = fx(n.wanderRadius);
    if (n.route) n.route = n.route.map(([x, z]) => [fx(x), fx(z)]);
  }
  if (layout.travelPoint) {
    layout.travelPoint.x = fx(layout.travelPoint.x);
    layout.travelPoint.z = fx(layout.travelPoint.z);
  }
  for (const e of layout.exits || []) { e.x = fx(e.x); e.z = fx(e.z); }
  for (const s of Object.values(layout.spawnPoints || {})) { s.x = fx(s.x); s.z = fx(s.z); }
  if (layout.patrolWaypoints)
    layout.patrolWaypoints = layout.patrolWaypoints.map(([x, z]) => [fx(x), fx(z)]);
  return layout;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const F = Number(process.argv[2] || 1.4);
  const H = Number(process.argv[3] || 1.15);
  const path = new URL("../data/hub-layouts.json", import.meta.url);
  const data = JSON.parse(readFileSync(path, "utf8"));
  for (const layout of data.layouts) scaleLayout(layout, F, H);
  data.hubScale = r2((data.hubScale || 1) * F);
  writeFileSync(path, JSON.stringify(data, null, 1) + "\n");
  console.log(`scaled ${data.layouts.length} layouts x${F} (height x${H}), hubScale=${data.hubScale}`);
}
