# 개발 규약 (Conventions)

Three.js 프로토타입에서 Godot으로 전환할 때 데이터·자산·로직을 살리기 위한 고정 규약.
이 문서를 어기는 코드는 리뷰에서 반려한다.

## 1. 계층 분리
- `src/core/` — Simulation Core. 순수 TypeScript. **렌더링 라이브러리(three 등) import 금지.**
  브라우저 API(DOM, localStorage, requestAnimationFrame)도 금지. Node에서 테스트 가능해야 한다.
- `src/renderer/` — Renderer Adapter (Three.js 전용, Phase 1부터). Core 스냅샷을 읽어 그리기만 한다.
- `src/ui/` — UI Layer. Core 상태를 읽기 전용으로 구독하고 Command만 발행한다.
- 입력은 항상 추상 Command 객체로 Core에 전달한다. 렌더러가 Core 상태를 직접 수정하지 않는다.

## 2. 시뮬레이션 루프
- 고정 틱: `FIXED_DT = 1/30`초. `step(state, commands, dt)`는 순수 상태 전이 함수다.
  같은 입력이면 항상 같은 결과 (난수는 시드 기반 RNG를 state에 포함해 결정성 유지).
- 렌더러는 가변 프레임레이트로 그리되, 시뮬레이션은 누적 시간(accumulator)으로 고정 틱을 소비한다.
- 좌표·판정·수치는 전부 Core가 소유한다. 렌더러의 물리 엔진 결과를 진실로 삼지 않는다.

## 3. 좌표계·단위
- 오른손 좌표계, **Y-up**, **1 unit = 1 meter**, 전방 **-Z** (Three.js·Godot 공통 규약).
- 각도는 라디안, Y축 회전(yaw) 기준. 속도 m/s, 시간 초.

## 4. 에셋
- 3D 모델·애니메이션: glTF 2.0 (`.glb`) 통일. `assets/models/`, 오디오는 `assets/audio/`.
- 피벗: 캐릭터·건물·소품 모두 **바닥 중앙이 원점 (0,0,0)**.
- 파일명은 영문 소문자 snake_case (예: `inn_table.glb`).

## 5. 데이터·세이브
- 모든 JSON 데이터와 세이브 파일 최상단에 `"schemaVersion": 1` 필수.
- 게임 콘텐츠(진영/무공/퀘스트/배치)는 코드가 아닌 `data/*.json`에 둔다.
- 세이브는 Core 상태의 JSON 직렬화. 역직렬화 시 schemaVersion을 검증하고,
  모르는 버전은 명시적으로 실패시킨다 (조용히 깨진 상태로 시작하지 않는다).

## 6. Command / Snapshot
- Command: `{ type: "MOVE", dirX, dirZ }` 같은 판별 유니온. 타입 목록은 `src/core/types.ts`.
- Snapshot: 렌더러/UI가 읽는 읽기 전용 상태 뷰. Core 내부 구조를 그대로 노출하지 않는다.

## 7. 테스트
- Core 로직은 렌더러 없이 단위 테스트(`tests/`, `npm test`)로 검증한다.
- 새 시스템(수배/소문/전투 등)은 테스트와 함께 추가한다.

## 멀티플레이어 확장 원칙 (2026-12-26)
- 개발은 싱글플레이어 위주로 진행하고 멀티는 나중에 고민한다.
- 단, 설계상 선택지가 있을 때는 추후 멀티를 지원할 수 있는 방안을 선택한다.
  예: 코어/렌더러 분리 유지, 상태는 직렬화 가능하게, 명령(Command) 기반 입력,
  문파/은원/평판 데이터는 플레이어·NPC 공통 구조로, 시간은 고정 틱 기준.
- 멀티를 위해 싱글의 재미나 개발 속도를 희생하지는 않는다. 비용이 거의 없는
  구조적 선택에서만 멀티 친화 쪽을 고른다.

## 에셋 로딩 폴백 (2026-12-26)
질문: 그래픽이 단순한데 에셋을 index.html에 다 넣을 수도 없다. 에셋이 로컬 파일로
있으면 그걸 쓰고 아니면 지금처럼 단순하게 표시하는 것도 가능한가?
- 가능하다. 에셋 매니페스트(assets/manifest.json)에 모델/텍스처 경로를 정의하고,
  로더가 파일 존재를 확인해 있으면 glTF(.glb) 모델을, 없으면 현재의 절차 생성
  단순 도형(박스/원뿔 등)을 폴백으로 표시한다.
- 구조: 렌더러 어댑터가 "객잔 건물", "소나무", "캐릭터" 같은 논리 ID로 에셋을 요청하고,
  매니페스트에 파일이 있으면 로드, 없으면 폴백 빌더가 단순 도형을 만든다.
  게임 로직/코어는 에셋 유무를 모른다.
- 배포 형태별:
  - 에셋 fetch 실패: 전부 폴백 도형. (단일 HTML 미리보기는 2026-12-27 구조화 이후 미지원, Pages 주소 사용)
  - 로컬 폴더 실행: assets/ 폴더에 .glb를 넣으면 자동으로 교체.
  - 웹 배포: 에셋을 CDN/정적 호스팅에서 청크 단위로 스트리밍 로드.
- 규약 유지: glTF 2.0, Y-up, 1u=1m, 바닥 중앙 피벗. 에셋이 규약을 지키면
  폴백 도형과 같은 자리·크기에 들어간다.
- 단계: Phase 3 후반에 매니페스트+로더+폴백 구조 먼저 만들고,
  에셋은 객잔·캐릭터·나무부터 하나씩 교체.

## 에셋 GitHub Pages 배포 (2026-12-26 검토)
질문: 에셋을 GitHub에 올리고 Pages에서 받아오게도 가능한가?
- 가능하다. 저장소에 assets/ 폴더와 index.html을 두고 GitHub Pages로 배포하면
  게임이 같은 도메인에서 에셋을 fetch해 로드한다. CORS 문제 없음(동일 출처).
- 청크 스트리밍과 결합: 거점/청크 진입 시 필요한 에셋만 그때 받아오고 캐시한다.
  브라우저 캐시 + Cache API로 재방문 시 빠르게.
- 주의점:
  - GitHub Pages 용량 제한(저장소 1GB 권장, 파일 100MB 제한, 월 대역폭 100GB 소프트 제한).
    에셋이 커지면 Git LFS는 Pages에서 직접 서빙이 안 되므로, 대용량은
    별도 CDN/스토리지로 분리하고 매니페스트 URL만 바꾸는 구조로 대비.
  - 에셋 라이선스: 공개 저장소에 올리는 에셋은 재배포 가능한 것만.
  - 버전 관리: 매니페스트에 에셋 버전/해시를 넣어 캐시 무효화.
- 폴백 구조와 결합하면: Pages 배포본은 에셋 로드, fetch 실패 시 도형 폴백,
  로컬 정적 서버는 로컬 에셋. 같은 코드로 동작.

## 거점 레이아웃 데이터 (2026-12-27)
사용자 지시: 각 거점을 큰 영역으로 키울 계획이라 거점 내 건물 구조·배치 정보도
에셋(데이터)으로 관리한다.
- 거점 내부 배치(건물 종류·위치·회전·크기, 길, 소품, NPC 배치, 출구·역참 위치,
  bounds, 스폰 지점, 순찰 경로)는 `data/hub-layouts.json`(schemaVersion 1)에 둔다.
  형식과 검증은 `src/core/hub-layout.ts`(`validateHubLayouts`)가 기준이다.
- 프로토타입은 이 데이터를 fetch해 거점을 구성하고, fetch 실패 시
  src/game/data.js의 내장 복사본을 쓴다. 내장 복사본은
  `node tools/embed-hub-layouts.mjs`로 JSON에서 동기화한다 (수작업 편집 금지).
- 레이아웃이 없는 거점은 타입 템플릿 빌더가 폴백으로 구성한다.
  거점을 키울 때는 코드가 아니라 레이아웃 데이터에 건물/구역을 추가한다.
- 새 element/prop kind를 추가하면 코어 타입·검증·프로토타입 빌더·테스트를 함께 갱신한다.

## 프로토타입 모듈 구조 (2026-12-27 구조화)
사용자 지시: index.html 안의 JS가 중구난방이라 파일별로 구조화해 관리한다.
- `index.html`은 HTML/CSS와 진입점만 남긴다. Three.js(r149 UMD)는
  `src/game/vendor/three.min.js`를 classic script로 먼저 로드해 전역 `THREE`를 만들고,
  게임 코드는 ES module `src/game/main.js`가 진입점이다. 빌드 단계 없음
  (GitHub Pages 정적 파일 그대로, 자율 개선 cron도 빌드 없이 작업 가능).
- 단일 HTML 미리보기는 더 이상 지원하지 않는다. 미리보기는 Pages 주소로 대체한다.
  단, 에셋/레이아웃 fetch 실패 시 폴백(단순 도형, 내장 레이아웃 복사본)은 유지한다.
- 모듈 목록 (`src/game/`):
  - `rules.js` 규칙 상수·시간·호칭 (코어 미러) / `data.js` 월드맵·지리·레이아웃 데이터
  - `state.js` 전역 상태 `S`와 재할당 참조 `M` / `dom.js` DOM 헬퍼 `$`
  - `geom.js`·`roof.js` 순수 지오메트리(THREE 없음). 에셋 빌더 `tools/models/`와 런타임이 공용
  - `scene.js` 렌더러·씬·카메라·조명·도형 헬퍼 / `assets.js` 매니페스트·glTF 로더·폴백
  - `water.js` 물 재질·파동 노멀맵·수면 UV·거품·수면 갱신 / `landforms.js` 절차 산·설선·산록 지형
  - `wind.js` 공용 바람 유니폼·정점 스웨이 재질 / `textures.js` 절차 텍스처·젖은 표면·절차 노멀맵
  - `scene.js` 등롱 글로우는 단일 `Points` 배치(`lanternGlow`)와 렌더 통계(`updateRenderStats`)를 쓴다.
    작은 원거리 소품 그림자 LOD는 `hub-chunk.js`의 `LOD_SHADOW_DIST`가 담당한다.
  - `scene.js` 하늘 셰이더는 `skyUniforms`의 `moonDir`·`moonPhase`로 달 궤도·위상을
    그리고, `main.js`의 `updateSky`가 게임 시간으로 갱신한다.
  - `scene.js`의 `fireflies`는 품질별 야간 반딧불 `Points`다. `updateEffects`가
    지면 높이·물 회피·날씨/지형 활동 억제를 반영하고 저품질에서는 0개로 끈다.
  - `post.js`는 high 품질 전용 저해상도 블룸·비네트/컬러 그레이드 포스트프로세스
    (`tryPostRender`)를 담당하고, medium/low는 직접 렌더 경로를 유지한다.
  - `contact-shadow.js`는 캐릭터·소품 아래 저비용 접지 블롭 섀도 인스턴싱을
    담당한다. `glowMat` 공유 재질은 `updateGlowMaterials`로 밤/낮 발광을 조절한다.
  - `scene.js`의 `lanternLightPools`는 등롱 아래 지면 빛웅덩이를 단일
    `InstancedMesh`(야간·품질별 상한)로 그린다. 점광원 풀과 별개이며 낮에는 꺼진다.
  - `building-ao.js`는 건물 기저·처마·바닥 AO 밴드를 레이어당 단일
    `InstancedMesh`로 깐다. 거점 빌더가 등록하고 `buildLocationScene` 끝에서
    갱신하며, 재로딩·야외 전환 시 `clearBuildingAO()`로 비운다.
  - `static-batch.js`는 `staticBatch` 표시 그룹의 직계 정적 메시를 재질·속성별로
    병합한다. 에셋 대체 메시·바람 재질·지붕/등롱 참조·중첩 그룹은 제외하고
    `buildLocationScene` 끝에서 한 번 실행해 드로우콜을 줄인다.
  - `physics.js` 충돌·지면 / `characters.js` 캐릭터·말 메시
  - `hub.js` 객잔 마을 / `hub-templates.js` 거점 템플릿 / `hub-layout.js` 레이아웃 빌더
  - `hub-chunk.js` 청크 로드·카메라 가림 / `wilderness.js` 야외 스트리밍·서라운드·프리뷰
  - `map.js` 지도 UI / `ui.js` 토스트·HUD·나침반 / `input.js` 키보드·터치
  - `systems.js` 평판·소문·은원·조사 / `actions.js` 행동·비무·메뉴·객잔 의뢰
  - `quests.js` 퀘스트 풀 엔진 (코어 `src/core/quests.ts` 미러, 풀은 `data/quests.json`)
  - `pathfinding.js` A* 길찾기 / `sim.js` 고정 틱 스텝 / `main.js` 루프·시작·지도 조작 배선
  - `save.js` 세이브/이어하기 (검증은 코어 `src/core/save.ts` 미러, localStorage 자동 저장)
  - `economy.js` 인벤토리·상점 매매 (규칙은 코어 `src/core/economy.ts` 미러,
    아이템 정의는 `data/items.json`, 설계 `docs/economy.md`)
  - `martial.js` 무공 성장 (규칙은 코어 `src/core/martial.ts` 미러,
    무공 정의는 `data/martial-arts.json`, 설계 `docs/martial-growth.md`)
  - `behavior.js` NPC 유틸리티 AI (규칙은 코어 `src/core/behavior.ts` 미러,
    설계 `docs/npc-behavior.md`)
  - `schedule.js` NPC 시간대 일과·상점 영업 시간 (규칙은 코어
    `src/core/schedule.ts` 미러, 설계 `docs/npc-schedule.md`)
  - `sects.js` 문파 입문·공헌·승급·이탈 + 시작 출신 선택 (규칙은 코어
    `src/core/sects.ts` 미러, 정의는 `data/sects.json`,
    설계 `docs/sects-and-affiliation.md`)
  - `audio.js` 절차 생성 소리 (환경음 믹스·효과음 스펙은 코어
    `src/core/audio.ts` 미러, WebAudio 합성은 게임 레이어 전용,
    설계 `docs/audio.md`. 컨텍스트는 첫 사용자 입력 뒤에만 만든다)
  - `weather.js` 날씨 상태·기후·영향 (규칙은 코어 `src/core/weather.ts`
    미러, 설계 `docs/weather.md`) / `weather-fx.js` 비·눈·황사 파티클 / `combat-fx.js` 검 궤적·타격 섬광 / `person-merge.js` NPC 메시 병합
    (scene.js를 건드리지 않고 scene 익스포트에 얹는다)
  - `hero-player.js` 주인공 히어로 모델 (몸은 `tools/models/hero-player.mjs` →
    `hero_player_skinned.gltf`, 공용 24본. 흔들림·동작 옮기기·무기 교체) /
    `hero-materials.js` 재질·색 / `hero-face.js` 두상·얼굴 텍스처 /
    `hero-mesh.js` 메시 빌더 / `hero-weapons.js` 검·도·봉 (`S.player.weapon`,
    `null`이면 맨몸. 아직 고르는 UI는 없다)
  - 문파 주요 인물 전용 모델: `hero-roster.js` 목록·색·자세·흔들림(키 = NPC id) /
    `hero-npc.js` 로더 / `hero-core.js` 주인공과 공용인 장착·동작·흔들림.
    인물 추가 = `tools/models/hero-<이름>.mjs`(공용 부품 `hero-kit.mjs`) + 명단 한 항목
    (현재: 무당파 `hero-wudang.mjs`, 화산파 `hero-huashan.mjs`, 아미파 `hero-emei.mjs`, 곤륜파 `hero-kunlun.mjs`, 공동파 `hero-kongtong.mjs`, 청성파 `hero-qingcheng.mjs`, 점창파 `hero-diancang.mjs`, 개방 `hero-gaebang.mjs`, 사천당가 `hero-dangga.mjs`, 녹림 `hero-nokrim.mjs`, 흑도 `hero-heukdo.mjs`, 수로채 `hero-surochae.mjs`)
  - `magyo.js` 마교 서열전·하극상·교내 의뢰·파벌 정치·교주전 (규칙은 코어
    `src/core/magyo.ts` 미러, 설계 `docs/magyo.md`)
  - `crime.js` 범죄(실제 행동만: 기물파손·무단침입·전리품 절도)+
    현상금 게시/추격자/변제/자수 (규칙은 코어 `src/core/crime.ts` 미러,
    설계 `docs/crime-and-bounty.md`. 범죄 수치 단일 출처는 코어
    `CRIME_DEFS`이며 게임 `rules.js` 표는 파생 미러다)
  - `loot.js` 전리품 드롭/줍기 (규칙은 코어 `src/core/crime.ts`
    `lootDropFor` 미러, 설계 `docs/crime-and-bounty.md`)
  - `armed.js` 무장/비무장·구역별 단속 (규칙은 코어
    `src/core/armed.ts` 미러)
  - `story.js` 주이야기 1막 「청운패」 (규칙은 코어
    `src/core/story.ts` 미러, 설계 `docs/story-act1.md`)
  - `river.js` 강 확장·배 운항·수적 (규칙은 코어 `src/core/river.ts`
    미러, 설계 `docs/river-travel.md`. 강 폭·나루터 데이터는
    `data/geography.json` 원본, 야외 강/다리/부두 렌더링은
    `wilderness.js`, 회전 물 구역·플랫폼은 `physics.js`)
  - `player-sect.js` 자기 문파 창설·거처/재산 (규칙은 코어
    `src/core/player-sect.ts` 미러, 설계 `docs/player-sect.md`.
    거점 데이터는 건드리지 않고 거처를 건물 참조/월드 좌표로 기록한다)
  - `horse.js` 말 소유·육성 (규칙은 코어 `src/core/horse.ts` 미러,
    설계 `docs/horse-ownership.md`. 말 메시 위치 판정만 하고 모델은
    characters.js 기존 것을 main.js가 재사용한다)
  - `wildlife.js` 야외 산짐승 사냥 (규칙은 코어 `src/core/wildlife.ts`
    미러, 설계 `docs/wildlife-hunting.md`. 짐승 메시는 scene 헬퍼
    단순 도형으로 세우고 그래픽 파일은 건드리지 않는다)
  - `npc-menus.js` NPC 상호작용 메뉴 게이트 표 (규칙은 코어
    `src/core/npc-menus.ts` 미러, 설계 `docs/npc-menus.md`)
  - `display.js` 표시 설정 보관 (인근 거점 안내 온오프, 규칙은 코어
    `src/core/display.ts` 미러, 설계 `docs/directions.md`)
  - `indoor.js` 거점 실내 활동 (탁자 앉아 식사·침상 취침·주루 손님
    자리, 규칙은 코어 `src/core/indoor.ts` 미러, 설계 `docs/indoor.md`.
    자리는 열린 건물 가구 배치에서 파생한다)
  - `roof-platforms.js` 지붕 밟기 플랫폼 (시각 지붕 처마 끝까지 덮는다.
    처마 over 상수는 시각 지붕과 공유하고, 정자·패방 지붕도 플랫폼을
    등록한다 — 벽 바깥 처마에서 지붕을 뚫고 떨어지지 않게. 회전한
    닫힌 건물은 충돌체·플랫폼도 함께 돌리고, 처마 귀 flare 끝까지 덮는다)
- 새 기능 추가 규칙:
  - 기능이 속한 모듈에 넣고, 새 모듈이 필요하면 위 목록과 이 문서에 함께 추가한다.
  - 모듈 간 공유는 명시적 import/export로만 한다. 전역 변수 새로 만들지 않는다.
  - 재할당이 필요한 전역 참조(chunkGroup, 거점 NPC 참조 등)는 `state.js`의 `M` 객체
    속성으로 둔다. ESM import 바인딩은 읽기 전용이라 직접 재할당할 수 없다.
  - 순환 참조 자체는 허용하되, 모듈 평가 시점(최상위 코드)에서 다른 모듈의
    const를 읽지 않는다. 최상위 부수효과는 리스너 등록·초기 로드처럼 main/input처럼
    진입 쪽 모듈에 모은다. `$`처럼 여러 모듈이 최상위에서 쓰는 헬퍼는 `dom.js`처럼
    의존성 없는 모듈에 둔다.
  - 규칙 수치·판정은 코어(`src/core/`)와 미러를 유지한다. 한쪽만 바꾸지 않는다.
  - 검증: `npm test` + 각 모듈 `node --check` + 스텁 하네스(실제 THREE+DOM 스텁으로
    main 모듈 import 후 거점 로딩·이동·추격·지도 시나리오).
    상설 하네스: `node tools/harness-city.mjs` (+ `HARNESS_NO_FETCH=1` 폴백 변형).
- 거점 확장 패턴: 항주 레퍼런스 도시(docs/hub-reference-city.md)를 따른다.
  이름 붙은 건물은 문이 열려 들어갈 수 있고 이름 없는 건물은 닫혀 있다.
  구역(zones)·시설(facility)·NPC 역할/동선(job/route)은 레이아웃 JSON에
  선언한다. 구역 성격(정파/사파 등)은 화면에 써 붙이지 않는다 — HUD는
  장소명만, 경계는 등롱 색·깃발·팔레트·NPC 구성으로 분위기로 읽히게 한다.
- 퀘스트 종류는 거점 레이아웃이 아니라 `data/quests.json` 풀 템플릿에 둔다.
  가용 의뢰는 시점 구간·조건·확률·쿨다운으로 생성하고(docs/quests.md),
  풀을 고치면 `node tools/embed-quests.mjs`로 내장 폴백을 동기화한다.
- 아이템 정의는 `data/items.json`에 둔다. 고치면
  `node tools/embed-items.mjs`로 내장 폴백을 동기화한다. 가격·거래 규칙은
  코어 `src/core/economy.ts`와 게임 미러를 함께 고친다.
- 무공 정의는 `data/martial-arts.json`에 둔다. 고치면
  `node tools/embed-martial.mjs`로 내장 폴백을 동기화한다. 경지·수련·
  스승 규칙은 코어 `src/core/martial.ts`와 게임 미러를 함께 고친다.
  비급 아이템(`manual_*`)은 items.json에 있고 무공의 `manualItem`과
  서로를 가리킨다. 문파 대표 무공의 `sect`는 문파 id다 (당가처럼
  본거지 거점 id와 다를 수 있다).
  문파 무공은 전 진영 `teacherNpcId/teacherName` 지정 스승 한 명만
  전수하고, 해금 축은 진영별로 둔다(정파 `requiredContribution`,
  사파 `requiredCredit`+상승 `teachItemId` 대가, 마교 공헌+
  `requiredMagyoRank`). 사파 고수 본인 NPC는 코어
  `SAPA_MASTER_TEACHERS` 표로 게임이 스폰한다.
- 문파·출신 정의는 `data/sects.json`에 둔다. 고치면
  `node tools/embed-sects.mjs`로 내장 폴백을 동기화한다. 입문 자격·
  공헌·지위·이탈 규칙은 코어 `src/core/sects.ts`와 게임 미러를 함께
  고친다.

## 실제 행동 수련
- 메뉴 선택은 도전·수련 **시작**일 뿐이다. 완주 시간·사격 점수·숙련처럼
  몸으로 한 결과를 주장하는 보상은 플레이어의 실제 행동이 끝나야 생긴다.
  해시·난수로 만든 가짜 완주 시간이나 사격 결과를 쓰지 않는다.
- 매화장은 10개 거점 전부 실제 코스다. 소림은 24기둥 하늘 나선, 나머지
  9개 거점은 낮은 8기둥을 1번부터 차례로 밟아야 하며 마지막 기둥으로
  건너뛰어도 완주가 아니다. 기록은 실제로 잰 시간만 쓴다.
- 궁도는 사선에서 과녁을 바라보고 조준 표시가 가운데에 올 때 상호작용으로
  화살 3대를 한 대씩 쏜다. 링은 발사 타이밍의 조준 흔들림과 바라보는
  방향 오차로 정한다.
- 목인항·문파 연무장·자기 문파 연무장 수련은 공격으로 6타를 직접 해야
  숙련·쿨다운·시설 사용 기록이 생긴다. 시작만 하고 멀어지거나 쓰러지면
  취소되며 보상은 없다.
- 차·기도·석비 읽기·조제·식사·바둑·약초·스승 지도·장서 열람·운기처럼
  시간 비용으로 추상화한 생활/학습 세션은 측정 결과를 주장하지 않으므로
  이 규칙의 대상이 아니다. 다만 그런 세션도 가짜 완주 시간·점수를 만들지 않는다.

## 캐시 무효화
- Pages 배포 후 브라우저 캐시로 옛 모듈이 남는 문제가 있었다(2026-12-27). 예전에는 배포마다 `?v=YYYYMMDDHHMM` 토큰을 79개 파일(700곳+)에서 손으로 치환했는데, 병렬 브랜치가 같은 파일을 고칠 때마다 이 토큰이 충돌했다.
- **소스·테스트에 `?v=` 토큰을 하드코딩하지 마세요 — GitHub Pages 배포 시 자동으로 커밋 SHA가 주입됩니다.**
  - `index.html` 의 `<script src>` · `<link href>`, `src/game/*.js` 의 상대 import, `.gltf` 자산 URL, `NPC_PROFILE_VERSION` 은 소스에 쿼리 없이 둔다(`NPC_PROFILE_VERSION` 기본값은 `"dev"`).
  - 배포 워크플로우(`.github/workflows/pages.yml`)가 추적 파일을 `_site` 로 스테이징하고 `node tools/inject-cache-bust.mjs _site "${GITHUB_SHA::12}"` 로 배포 산출물에만 `?v=<커밋 SHA 앞 12자리>` 를 주입한다.
  - 로컬 개발(`python3 -m http.server` 등)은 소스 그대로 동작한다. `tools/harness-city.mjs` 도 쿼리 없이 import한다.
  - 주입기: `node tools/inject-cache-bust.mjs <siteDir> <version>` (멱등, 외부 URL은 건드리지 않음), `--check` 는 빠진 참조가 있으면 exit 1. 계약 테스트는 `tests/cache-bust-inject.test.ts`.
