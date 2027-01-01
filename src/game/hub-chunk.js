// hub-chunk.js — 거점 청크 로드/언로드 + 카메라 가림
// index.html에서 분리 (2026-12-27 구조화). 규칙 수치는 src/core/ 미러를 유지한다.
import { hubLayoutOf } from "./data.js";
import { M, S } from "./state.js";
import { alleyLight, camera, lanternLight, pruneLanterns, scene } from "./scene.js";
import { colliders, groundHeight, platforms, ramps, safeSpawnNear, clearTerrain, shiftElevation, spawnSurfaceHeight } from "./physics.js";
import { makeNpc } from "./characters.js";
import { buildLocationScene } from "./hub-layout.js";
import { locationById } from "./map.js";
import { buildHubSurroundings, disposeSurroundings, hubPreviews } from "./wilderness.js";
import { hubBaseElevation } from "./wild-terrain.js";
import { updateHud } from "./ui.js";
import { makeTraceMarker } from "./systems.js";
import { spawnQuestEntities } from "./quests.js";
import { resetSectAlert } from "./hostility.js";
import { spawnMagyoNpcs } from "./magyo.js";
import { ensureAllNpcMartialGrowth, npcPersistRecord, spawnDesignatedTeacherNpcs } from "./martial.js";
import { spawnPortBoatman } from "./river.js";
import { spawnStoryNpcs } from "./story.js";
import { spawnLootDrops } from "./loot.js";
import { announceFrontOnEnter, spawnFrontPatrols } from "./frontline.js";
import { ghostableOccluderMeshes, isOccluderCandidate, isOccluderVisible, multifloorGhostState, occluderKind } from "./occluder.js";
import { buildFishingScene } from "./fishing.js";
import { isNearLocalGround, shiftHubElevationRegistries } from "./height-rules.js";
import { surroundPropsVisible } from "./surround-lod.js";
import { disposeNpcV2Hub } from "./npc-v2.js";

// ---------- 청크 로드/언로드 ----------
export function disposeChunk(group) {
  if (group === M.chunkGroup) disposeNpcV2Hub(); // 거점 언로드: NPC v2 얼굴 LRU 풀·텍스처 안전 dispose
  group.traverse((o) => {
    if (o.userData.sharedAsset) return; // 에셋 캐시 공유분은 dispose 금지
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData && m.userData.sharedMat) continue; // 공유 재질/텍스처 보호
        if (m.map && !(m.userData && m.userData.sharedMap)) m.map.dispose();
        m.dispose();
      }
    }
  });
  if (group.parent) group.parent.remove(group); else scene.remove(group);
  pruneLanterns();
}
export function saveChunkState() {
  for (const n of S.npcs) S.npcPersist[n.id] = npcPersistRecord(n);
  if (S.locationId === "inn_village")
    S.innPersist = {
      tablesBroken: S.tables.map((t) => t.broken),
      chestLooted: !!(S.chest && S.chest.looted),
      banditEvent: S.banditEvent ? { ...S.banditEvent } : null,
      heroState: S.hero ? S.hero.state : "patrol",
    };
  for (const tr of S.traces) { tr.marker = null; tr.lb = null; } // 마커는 청크와 함께 폐기
}
// ---------- 카메라 가림 제거 ----------
// 카메라→플레이어 광선에 걸리는 건물 외피(벽·지붕·문·창문)만 반투명하게
// 만든다. 실내 가구·NPC·소품은 occluder.js 분류로 후보에서 제외한다.
// visible=false로 완전히 숨기면 충돌체만 남아 "보이지 않는 벽"이 되므로
// (2026-12-26 버그), 옅게라도 보이게 해 막힌 이유를 알 수 있게 한다.
export let occluderCandidates = [];
export const hiddenOccluders = new Set();
export const _raycaster = new THREE.Raycaster();
export function ghostOccluder(m) {
  if (hiddenOccluders.has(m)) return;
  if ((m.userData.sharedAsset || (m.material.userData && m.material.userData.sharedMat))
      && !m.userData.ownedMaterial) {
    m.material = m.material.clone(); // 공유 재질을 건드리지 않는다
    m.material.userData.sharedMat = false;
    m.userData.ownedMaterial = true;
  }
  m.userData._occ = { opacity: m.material.opacity, transparent: m.material.transparent,
    depthWrite: m.material.depthWrite, castShadow: m.castShadow, visible: m.visible };
  m.material.transparent = true; m.material.opacity = 0.14; m.material.needsUpdate = true;
  m.material.depthWrite = false; m.castShadow = false;
  hiddenOccluders.add(m);
}
export function restoreOccluders() {
  for (const m of hiddenOccluders) {
    const o = m.userData._occ;
    if (o) { m.material.opacity = o.opacity; m.material.transparent = o.transparent;
      m.material.depthWrite = o.depthWrite; m.castShadow = o.castShadow;
      m.material.needsUpdate = true; m.visible = o.visible !== false; }
  }
  hiddenOccluders.clear();
  // 실내 진입으로 숨긴 외부 간판·등롱도 함께 되돌린다. 1인칭에서는
  // updateOccluders를 부르지 않으므로, 여기서 복원하지 않으면 3인칭에서
  // 걸린 반투명·간판 숨김이 1인칭까지 그대로 남는다.
  for (const s of M.buildingSigns || []) if (s.group) s.group.visible = true;
}
export function collectOccluders() {
  occluderCandidates = [];
  restoreOccluders(); // 반투명 상태로 남는 메시가 없게 먼저 복원
  if (!M.chunkGroup) return;
  M.chunkGroup.updateMatrixWorld(true);
  M.chunkGroup.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry && o.geometry.type === "PlaneGeometry") return; // 땅/운하 평면 제외
    if (!isOccluderCandidate(o)) return; // 실내 가구·NPC·소품은 가림 후보가 아니다
    // 큰 거점에서는 후보가 수천 개가 된다. 정적 메시의 월드 좌표를 캐시해
    // 매 프레임 플레이어 근처 것만 광선 검사한다 (성능).
    o.userData._worldPos = o.getWorldPosition(new THREE.Vector3());
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const bs = o.geometry.boundingSphere;
    o.userData._boundR = bs ? bs.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) : 0;
    occluderCandidates.push(o);
  });
}
export function ghostOccluderGroup(mesh) {
  const kind = occluderKind(mesh);
  if (kind === "interior" || kind === "never" || !isOccluderCandidate(mesh))
    return;
  // 건물 한 부분만 반투명해지면 나머지 벽·지붕이 여전히 캐릭터를 가린다.
  // occluderGroup 단위로 묶되, 그룹 안에서는 외피 표시 메시만 반투명하게
  // 한다. 실내 가구·소품·간판·등롱은 불투명을 유지한다.
  let n = mesh, group = null;
  while (n) { if (n.userData && n.userData.occluderGroup) { group = n; break; } n = n.parent; }
  if (!group) { // 청크 직속 그룹(노점·나무 등) 단위로 묶는다
    n = mesh;
    while (n.parent && n.parent !== M.chunkGroup &&
        !n.parent.userData?.occluderBoundary) n = n.parent;
    if (n !== mesh && n.isGroup) group = n;
  }
  if (!group) { ghostOccluder(mesh); return; }
  // 다층 건물(황학루) 안에서는 주인공 층과 그 아래 외피를 반투명하게 하지
  // 않는다. 서 있는 바닥까지 사라져 허공에 선 것처럼 보이는 것을 막고,
  // 위층 외피와 지붕만 옅게 해 카메라 시야를 연다. 건물 밖에서는 기존처럼
  // 외피 전체가 가림 후보라 뒤에 선 주인공이 드러난다.
  let ghostFloors = null;
  const spec = group.userData?.multifloorOccluder;
  if (spec && S.player) {
    group.updateWorldMatrix(true, false);
    const local = group.worldToLocal(S.player.pos.clone());
    const state = multifloorGhostState(local, spec, group.userData._occFloor);
    group.userData._occFloor = state.playerFloor;
    ghostFloors = state.ghostFloors;
  }
  for (const o of ghostableOccluderMeshes(group, ghostFloors)) ghostOccluder(o);
}
export function updateOccluders(target) {
  restoreOccluders();
  const p = S.player;
  // 실내에서는 광선이 닿지 않아도 지붕 자체를 반투명하게 한다
  // (객잔 마을은 2.8배 확대 레이아웃 좌표 + 구 1배 폴백 좌표 둘 다 인정한다)
  const inBox = (x0, x1, z0, z1) =>
    p.pos.x > x0 && p.pos.x < x1 && p.pos.z > z0 && p.pos.z < z1;
  const inInn = S.locationId === "inn_village" && isNearLocalGround(p.pos.y, S.hubBaseY, 2.4) &&
    (inBox(-19.6, 19.6, -36.4, -8.4) || inBox(-7.5, 7.5, -13.5, -2.5));
  const inDen = S.locationId === "inn_village" && isNearLocalGround(p.pos.y, S.hubBaseY, 2.4) &&
    (inBox(42, 58.8, 11.2, 28) || inBox(14.5, 21.5, 3.5, 10.5));
  if (inInn) for (const m of M.innRoof) ghostOccluder(m);
  if (inDen) for (const m of M.denRoof) ghostOccluder(m);
  // 열린 건물 실내: 지붕을 반투명하게 (이름 붙은 건물 공통, 객잔과 같은 방식)
  for (const b of S.openBuildings || []) {
    if (p.pos.x > b.minX && p.pos.x < b.maxX && p.pos.z > b.minZ && p.pos.z < b.maxZ &&
        p.pos.y < b.baseY + 2.6)
      for (const m of b.roofMeshes) ghostOccluder(m);
  }
  // 실내에 들어가면 그 건물의 외부 간판·이름표·문 앞 등롱을 숨긴다.
  // (밖으로 나오면 다시 보인다 — NPC 이름표는 그룹 밖이라 영향 없다)
  for (const s of M.buildingSigns || []) {
    if (!s.group) continue;
    const inside = p.pos.x > s.minX && p.pos.x < s.maxX &&
      p.pos.z > s.minZ && p.pos.z < s.maxZ && p.pos.y < s.topY;
    if (s.group.visible === inside) s.group.visible = !inside;
  }
  // 카메라와 플레이어 사이를 막는 벽·지붕·나무 등은 반투명하게 (모든 거점 공통)
  // 한 줄 광선만으로는 처마·벽 모서리가 몸을 가려도 놓친다. 머리/가슴/발과
  // 좌우로 벌린 지점까지 여러 광선을 쏘고, 걸린 건물은 전체를 반투명하게 한다.
  if (!occluderCandidates.length) return;
  const base = S.player.pos;
  const right = new THREE.Vector3().subVectors(target, camera.position).setY(0).normalize();
  const side = new THREE.Vector3(-right.z, 0, right.x);
  const points = [];
  for (const dy of [0.25, 0.9, 1.55])
    for (const off of [0, -0.55, 0.55])
      points.push(new THREE.Vector3(
        base.x + side.x * off, base.y + dy, base.z + side.z * off));
  const hitMeshes = new Set();
  // 카메라-플레이어 사이를 막을 수 있는 건 플레이어 근처(카메라 거리+여유)뿐이다
  const near = occluderCandidates.filter((o) => {
    if (!isOccluderVisible(o)) return false; // 에셋 교체로 숨긴 폴백·LOD 그룹 제외
    const wp = o.userData._worldPos;
    if (!wp) return true;
    const dx = wp.x - base.x, dz = wp.z - base.z;
    const rr = 17 + Math.min(o.userData._boundR || 0, 40);
    return dx * dx + dz * dz < rr * rr;
  });
  for (const pt of points) {
    const dir = pt.clone().sub(camera.position);
    const dist = dir.length();
    if (dist < 0.5) continue;
    _raycaster.set(camera.position, dir.normalize());
    _raycaster.far = dist - 0.35;
    for (const hit of _raycaster.intersectObjects(near, false))
      hitMeshes.add(hit.object);
  }
  for (const m of hitMeshes) ghostOccluderGroup(m);
}
// ---------- 거리 LOD (2026-12-27 항주 10배 확장) ----------
// 큰 도시는 건물 수백 채·소품 수백 개가 한 청크에 들어간다. 안개(fog far 266, 거점 1.4배)
// 너머 그룹은 그리지 않고, 간판 이름표는 가까이서만 보인다. 충돌·시뮬은 그대로다.
export const LOD_HIDE_DIST = 249, LOD_SHOW_DIST = 230, LOD_LABEL_DIST = 81; // 거점 1.4배 확대 비례
// 그림자 LOD도 패치 기준값(96/88m, 반경 4.5m)을 거점 1.4배 확대에 맞춰 환산한다.
export const LOD_SHADOW_DIST = 134, LOD_SHADOW_ON_DIST = 123, LOD_SHADOW_RADIUS = 6.3;
function smallShadowCasters(group, known = []) {
  const out = [], knownSet = new Set(known), sc = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || (!o.castShadow && !knownSet.has(o))) return;
    const geo = o.geometry;
    if (!geo) return;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const bs = geo.boundingSphere;
    if (!bs) return;
    o.getWorldScale(sc);
    const r = bs.radius * Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z));
    if (r <= LOD_SHADOW_RADIUS) out.push(o); // 큰 건물은 계속 그림자를 드리운다
  });
  return out;
}
export function collectLodGroups() {
  S.lodGroups = [];
  if (!M.chunkGroup) return;
  for (const child of M.chunkGroup.children) {
    if (!child.isGroup) continue; // 땅/길/성벽 메시 등 큰 평면은 항상 그린다
    let n = child, isPerson = false;
    if (child.userData && child.userData.person) isPerson = true;
    if (isPerson) continue; // NPC 메시는 sim.js가 거리로 켜고 끈다
    if (child.userData && child.userData.buildingSign) continue; // 간판 그룹은 실내 판정이 껐다 켠다
    const labels = [];
    child.traverse((o) => { if (o.isSprite) labels.push(o); });
    // 그룹 원점이 실제 위치와 다른 경우(월드 좌표로 지은 본체 등)가 있어
    // 바운딩 박스 중심을 쓴다. 너무 큰 그룹(서라운드 등)은 항상 그린다.
    const bb = new THREE.Box3().setFromObject(child);
    if (bb.isEmpty()) continue;
    const size = bb.getSize(new THREE.Vector3());
    if (size.x > 98 || size.z > 98) continue;
    const center = bb.getCenter(new THREE.Vector3());
    S.lodGroups.push({ group: child, x: center.x, z: center.z, labels });
  }
}
let lodLastTick = -1e9;
export function updateHubLod(force = false) {
  if (S.wilderness) return;
  if (!force && S.tick - lodLastTick < 12) return; // 0.4초마다
  lodLastTick = S.tick;
  const p = S.player.pos;
  for (const e of S.lodGroups) {
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (e.group.visible && d > LOD_HIDE_DIST) e.group.visible = false;
    else if (!e.group.visible && d < LOD_SHOW_DIST) e.group.visible = true;
    // 서라운드 소품 티어: 지면·풀은 남기고 먼 청크의 나무·관목만 숨긴다
    // (황학루 입구 밖 방향 약 670콜 → 소품 대부분 제거, surround-lod.js).
    if (e.props && e.props.length) {
      const show = surroundPropsVisible(d, e.propsVisible !== false);
      if (show !== (e.propsVisible !== false)) {
        e.propsVisible = show;
        for (const o of e.props) o.visible = show;
      }
    }
    if (e.group.visible && e.labels.length) {
      const show = d < LOD_LABEL_DIST;
      for (const lb of e.labels) lb.visible = show;
    }
    // 원거리에서는 작은 소품의 그림자 패스 드로우콜을 끈다 (히스테리시스).
    // 비동기 에셋 교체로 뒤늦게 붙은 메시도 전환 시점에 다시 모아 합친다.
    const shadowOff = e.shadowOff === true;
    if ((!shadowOff && d > LOD_SHADOW_DIST) || (shadowOff && d < LOD_SHADOW_ON_DIST)) {
      e.shadowMeshes = smallShadowCasters(e.group, e.shadowMeshes || []);
      if (e.shadowMeshes.length) {
        const off = !shadowOff;
        for (const m of e.shadowMeshes) m.castShadow = !off;
        e.shadowOff = off;
      }
    }
  }
}
export function loadLocation(id, mode = "travel", approachOffset = null) { // approachOffset: 거점 중심 기준 접근 위치 (도착 연속성)
  const loc = locationById(id);
  if (!loc) return false;
  S.menuOpen = false;
  const overlay = document.getElementById("menuOverlay");
  if (overlay) overlay.style.display = "none";
  if (M.chunkGroup) { saveChunkState(); disposeChunk(M.chunkGroup); }
  disposeSurroundings();
  clearTerrain();
  S.npcs = []; S.tables = []; S.chest = null; M.innRoof = []; M.denRoof = [];
  S.duel = null; S.fogTint = null; scene.fog.near = 77; scene.fog.far = 266; // 외곽 서라운드가 안개 속에서 드러나게
  M.chunkGroup = new THREE.Group(); scene.add(M.chunkGroup);
  S.wilderness = null; // 거점 씬 로드 = 야외 종료 (도착 경유 외 직접 로드도 안전하게)
  // 빌드는 로컬 높이(지면=0)로 한다. 이전 거점 기준고도가 남아 있으면
  // groundHeight의 기본 지면이 그 값이 돼 NPC가 그 높이에서 스폰된다.
  S.hubBaseY = 0;
  S.locationId = id;
  if (!S.visited.includes(id)) S.visited.push(id);
  buildLocationScene(loc);
  buildFishingScene(id); // 항주 파일럿: 운하 서쪽 어부 나루터 잔교·금빛 영물 소용돌이 (다른 거점은 no-op, fishing.js)
  const baseY = hubBaseElevation(id);
  S.hubBaseY = baseY;
  shiftElevation(baseY);
  for (const child of M.chunkGroup.children) child.position.y += baseY;
  // 건물 baseY·간판 topY·수집물/지점 y 같은 로컬 높이 레지스트리도 절대 고도로 맞춘다.
  shiftHubElevationRegistries(S, M, baseY);
  spawnMagyoNpcs(); // 천마신교 본산이면 서열 사다리 NPC를 세운다 (magyo.js)
  spawnDesignatedTeacherNpcs(); // 사파 고수 문하 스승 본인을 세운다 (martial.js)
  spawnFrontPatrols(id); // 접경 거점이면 전선 장악·긴장대로 순찰을 세운다 (frontline.js)
  spawnStoryNpcs(); // 주이야기 인물이 이 거점에 있어야 하면 세운다 (story.js)
  spawnLootDrops(); // 이 거점에 떨어진 전리품 복원 (loot.js)
  spawnPortBoatman(id); // 나루터 거점이면 뱃사공을 세운다 (river.js)
  collectLodGroups();
  if (scene.fog.far < 196) scene.fog.far = 196; // 밀림/빙궁 안개에서도 외곽이 갑자기 나타나지 않게
  // 도착 프레임 멈춤 방지: 서라운드 생성과 가림 후보 수집은 다음 프레임들로
  // 나눈다. 거점 본체는 이미 서 있고, 수집 전에는 가림 반투명만 잠시 없다.
  const chunkGroupAtLoad = M.chunkGroup;
  const deferLoadWork = () => {
    if (M.chunkGroup !== chunkGroupAtLoad || S.locationId !== id) return;
    collectOccluders();
    buildHubSurroundings(loc, { defer: true }); // 경계 밖 풍경 (프레임 분할 생성)
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(deferLoadWork);
  else deferLoadWork();
  // 이 거점에 남은 흔적 마커 복원
  for (const tr of S.traces)
    if (!tr.resolved && tr.locationId === id) makeTraceMarker(tr);
  const p = S.player;
  if (mode === "travel" && approachOffset) {
    // 야외에서 걸어온 방향·위치 그대로 거점 안에 선다 (역참으로 순간이동하지 않는다).
    // 프리뷰로 보던 건물 배치와 이어지도록 접근 오프셋을 1:1로 매핑하고,
    // 건물 안/지붕 위면 safeSpawnNear가 근처 안전한 지면으로 비킨다.
    // 큰 거점은 도착 반경(항주 207m)이 bounds 남쪽 경계(196m)보다 커서
    // 오프셋이 경계 밖에 찍힐 수 있다. 그대로 두면 다음 틱에 경계 이탈로
    // 야외로 되돌아가므로 bounds 안쪽으로 클램프한다.
    const b = S.bounds;
    const ox = Math.max(b.minX + 0.5, Math.min(b.maxX - 0.5, approachOffset.x));
    const oz = Math.max(b.minZ + 0.5, Math.min(b.maxZ - 0.5, approachOffset.z));
    const spot = safeSpawnNear(ox, oz);
    p.pos.set(spot.x, spot.y, spot.z);
  } else {
    const layout = hubLayoutOf(id);
    const spawn = (mode === "start" && layout && layout.spawnPoints && layout.spawnPoints.start)
      ? layout.spawnPoints.start
      : (mode === "start" && loc.startSpawn) ? loc.startSpawn
      : (layout && layout.travelPoint) ? layout.travelPoint : loc.travelPoint;
    p.pos.set(spawn.x, 0, spawn.z);
    p.pos.y = groundHeight(spawn.x, spawn.z, 99);
    if (p.pos.y > baseY + 20) p.pos.y = baseY; // 지붕 플랫폼 오인 방지 (스폰 지점은 지면/테라스)
  }
  hubPreviews.clear(); // 프리뷰는 야외 청크와 함께 dispose됐다
  p.vy = 0; p.airPeakY = null; p.meditating = false;
  p.dashHold = false; p.leapCharging = false; p.leapChargeT = 0; // 누르는 경공·모으기 도약 초기화 (#5068)
  M.compassLastAt = -1e9; // 거점 전환 직후 나침반이 옛 거점 기준으로 남지 않게
  lanternLight.position.set(p.pos.x, p.pos.y + 3, p.pos.z - 2);
  alleyLight.position.set(id === "inn_village" ? 15 : p.pos.x, baseY + 3, id === "inn_village" ? 7 : p.pos.z);
  if (S.revenge && S.revenge.state === "fighting") spawnBrother();
  resetSectAlert(loc); // 거점 경계 단계 초기화 (소속·원한으로 다음 틱에 판정)
  announceFrontOnEnter(id); // 접경 전선이 평소와 다르면 입장 분위기 안내
  spawnQuestEntities(true); // 진행 중 퀘스트 대상을 이 거점 씬에 재배치
  ensureAllNpcMartialGrowth(); // NPC 무공 성장 최대 체력을 첫 화면부터 반영
  updateHubLod(true);
  updateHud();
  return true;
}
export function spawnBrother() { // 복수자는 현재 거점(여정 중이면 길 위)으로 찾아온다
  const loc = locationById(S.locationId);
  const tp = S.wilderness ? { x: S.player.pos.x + 3, z: S.player.pos.z - 8 }
    : loc ? loc.travelPoint : { x: 0, z: 22 };
  if (!M.brother || !S.npcs.includes(M.brother)) {
    M.brother = makeNpc("brother", "복수자", tp.x, tp.z, 0x6a2a2a,
      "내 형제의 원한을 갚겠다!", "revenge", spawnSurfaceHeight(tp.x, tp.z));
    M.brother.maxHp = 80; if (!S.npcPersist.brother) M.brother.hp = 80;
  } else {
    M.brother.pos.set(tp.x, spawnSurfaceHeight(tp.x, tp.z), tp.z);
  }
  M.brother.active = true; M.brother.downed = false;
  M.brother.mesh.group.visible = true;
  M.brother.mesh.group.rotation.z = 0;
  M.brother.mesh.group.position.copy(M.brother.pos);
}

