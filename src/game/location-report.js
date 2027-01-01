// location-report.js — 위치 표시(디버그 오버레이) 순수 헬퍼
// 좌표 변환·방위·가장 가까운 거점·복사 문구만 담당한다 (의존성 없음, 노드 테스트 대상).
// 월드 좌표계: x = 동쪽 +, z = 남쪽 + (data.js worldFromLonLat와 같은 규칙).

export const LOCATION_OVERLAY_KEY = "ganghohaeng.locationOverlay.v1";

export function worldFromLonLat(lon, lat, origin, scale) {
  return { x: (lon - origin.lon) * scale, z: -(lat - origin.lat) * scale };
}
export function lonLatFromWorld(x, z, origin, scale) {
  return { lon: origin.lon + x / scale, lat: origin.lat - z / scale };
}

const DIRS = [
  { ko: "북쪽", code: "N" }, { ko: "북동쪽", code: "NE" },
  { ko: "동쪽", code: "E" }, { ko: "남동쪽", code: "SE" },
  { ko: "남쪽", code: "S" }, { ko: "남서쪽", code: "SW" },
  { ko: "서쪽", code: "W" }, { ko: "북서쪽", code: "NW" },
];
/** 동쪽 dx, 남쪽 dz 벡터의 8방위. 길이가 0이면 null. */
export function directionOf(dx, dz) {
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || (dx === 0 && dz === 0)) return null;
  const deg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360; // 북=0, 동=90
  return DIRS[Math.round(deg / 45) % 8];
}
/** 주인공 yaw(전방 = sin/cos)의 방위와 나침반 각도(북=0, 동=90). */
export function headingOf(yaw) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw); // fz는 남쪽 성분
  const deg = (Math.atan2(fx, -fz) * 180 / Math.PI + 360) % 360;
  return { dir: DIRS[Math.round(deg / 45) % 8], deg };
}

/** hubs: [{id, name, x, z}] 월드 좌표 목록에서 가장 가까운 거점. */
export function nearestHubAt(x, z, hubs) {
  let best = null;
  for (const h of hubs || []) {
    const dx = x - h.x, dz = z - h.z;
    const dist = Math.hypot(dx, dz);
    if (!best || dist < best.dist)
      best = { id: h.id, name: h.name, dist, dir: directionOf(dx, dz) };
  }
  return best;
}

/** 지역명에 지형명이 이미 들어 있으면(중원 평야) 중복 표기하지 않는다. */
export function terrainLabel(info) {
  const r = info.regionName || "", t = info.terrainName || "";
  if (r && t && r.includes(t)) return r;
  return [r, t].filter(Boolean).join(" ");
}
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const f4 = (v) => (Math.round(v * 10000) / 10000).toFixed(4);

/**
 * 복사·표시용 한 줄 위치 보고.
 * info: {x, z, lon, lat, hub:{name,dist,dir}|null, height, grade, terrainName,
 *        regionName, heading:{dir,deg}, version, blocker}
 */
export function formatLocationReport(info) {
  const parts = [];
  if (info.hub) {
    const where = info.hub.dir
      ? `${info.hub.name} ${info.hub.dir.ko} ${Math.round(info.hub.dist)}m`
      : `${info.hub.name} 중심 ${Math.round(info.hub.dist)}m`;
    parts.push(where);
  }
  parts.push(`x=${f1(info.x)}`, `z=${f1(info.z)}`);
  parts.push(`위도=${f4(info.lat)}`, `경도=${f4(info.lon)}`);
  parts.push(`높이 ${f1(info.height)}m`);
  parts.push(`경사 ${Math.round((info.grade || 0) * 100)}%`);
  if (info.regionName || info.terrainName) parts.push(terrainLabel(info));
  if (info.heading)
    parts.push(`방향 ${info.heading.dir.code}(${Math.round(info.heading.deg)}°)`);
  parts.push(`차단 ${info.blocker || "없음"}`);
  parts.push(`버전 ${info.version || "dev"}`);
  return parts.join(", ");
}

/** localStorage 저장값 해석: "1"만 켜짐 (기본 꺼짐). */
export const locationOverlayStoredOn = (raw) => raw === "1";

/** 충돌체 설명 문구 (디버그 표시 전용이라 미터 단위를 그대로 쓴다). */
export function describeBlocker(c) {
  if (c.circle) return `원형 충돌체 r=${c.r.toFixed(1)}m top=${c.top.toFixed(1)}m`;
  return `상자 충돌체 ${(c.maxX - c.minX).toFixed(1)}×${(c.maxZ - c.minZ).toFixed(1)}m top=${c.top.toFixed(1)}m`;
}

/** 오버레이 본문(여러 줄). 복사 문구는 formatLocationReport 한 줄을 쓴다. */
export function formatLocationOverlayLines(info) {
  const hubLine = info.hub
    ? `${info.hub.name} ${info.hub.dir ? info.hub.dir.ko : "중심"} ${Math.round(info.hub.dist)}m`
    : "가까운 거점 없음";
  return [
    hubLine,
    `x=${info.x.toFixed(1)} z=${info.z.toFixed(1)}`,
    `위도 ${info.lat.toFixed(4)} 경도 ${info.lon.toFixed(4)}`,
    `높이 ${info.height.toFixed(1)}m · 경사 ${Math.round(info.grade * 100)}%`,
    `${terrainLabel(info)} · 방향 ${info.heading.dir.code}(${Math.round(info.heading.deg)}°)`,
    `차단 ${info.blocker || "없음"} · 버전 ${info.version}`,
  ].join("\n");
}
