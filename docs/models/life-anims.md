# 일상생활 애니메이션 & 소품 정리 (`anims_life.gltf`, 총 12종)

낚시(9종)와 약초채집(3종) 상태 머신·UI 연동을 위한 애니메이션 클립 및 테스트 소품(3종) 명세입니다.

- **팩 파일**: `assets/models/anims_life.gltf`
- **생성 스크립트**: `tools/models/build-life.mjs`
- **공통 규격**: 공용 24본(`mixamorig:*`), 정면 **`+Z`**, 발 접지 **`Y=0`**, `scale` 트랙 `0`개 (기존 `anims_*.gltf` · `shared_anims.gltf` 미수정)
- **미리보기**: `/anim-test.html` (팩 자동 로드 + 클립 선택 시 `prop` 자동 장착·`loop` 자동 동기화·타임라인 이벤트 마커 표시)

---

## 1. 낚시 애니메이션 (9종)

| # | 클립 ID | 이름 | 길이 | 재생 | 기본 소품 | 핵심 타이밍 메타 | 동작 설명 |
| ---: | --- | --- | ---: | --- | --- | --- | --- |
| 1 | `fish_cast` | 낚시 찌 던지기 | 1.4s | 단타 | `fishing_rod` | `castAt: 0.72s`, `cancelAfter: 1.25s` | 오른 어깨 위로 낚싯대를 뒤로 감았다가 전방으로 채찍질하듯 투척 후 대기 자세 진입 |
| 2 | `fish_idle` | 낚싯대 들고 대기 | 2.8s | **루프** | `fishing_rod` | — | 두 손으로 낚싯대를 전방 경사지게 잡고 안정된 호흡·미세한 상체 흔들림 유지 |
| 3 | `fish_bite` | 입질 반응·챔질 | 0.6s | 단타 | `fishing_rod` | `biteAt: 0.14s`, `cancelAfter: 0.48s` | 찌가 가라앉는 순간 무릎을 굳히고 상체를 뒤로 젖히며 짧고 강하게 위로 챔질 |
| 4 | `fish_reel` | 낚싯줄 감기며 당기기 | 1.2s | **루프** | `fishing_rod` | — | 상체를 뒤로 버티며 왼손으로 릴을 2회전 크랭킹(원운동)하고 오른손은 장력을 견딤 |
| 5 | `fish_slack` | 낚싯줄 조금 풀기 | 1.2s | **루프** | `fishing_rod` | — | 상체와 무릎의 긴장을 풀어 앞으로 숙이며 낚싯대 끝을 살짝 낮춰 줄 장력을 완화 |
| 6 | `fish_catch` | 낚시 낚아올리기 | 1.6s | 단타 | `fishing_rod` | `swapAt: 1.05s`, `cancelAfter: 1.45s` | 힘껏 들어 올려 물고기를 수면에서 끌어내고 `swapAt` 시점에 소품을 `caught_fish`로 교체 준비 |
| 7 | `fish_hold` | 낚은 물고기 들고 있기 | 2.2s | **루프** | `caught_fish` | — | 양손으로 가슴~얼굴 앞쪽에 물고기를 들어 보이며 뿌듯한 호흡·가벼운 좌우 흔들림 |
| 8 | `fish_fail_snap` | 낚시 줄 끊김 실패 | 1.5s | 단타 | `fishing_rod` | `failAt: 0.32s`, `cancelAfter: 1.32s` | 장력이 갑자기 풀리며 뒤로 크게 젖혀지는 반동 → 허탈하게 어깨를 떨구며 낚싯대 끝 확인 |
| 9 | `fish_fail_miss` | 낚시 놓침 실패 | 1.6s | 단타 | `fishing_rod` | `failAt: 0.62s`, `cancelAfter: 1.42s` | 눈앞까지 끌어올린 뒤 왼손으로 허공을 낚아채려 돌진 → 실패 후 한숨·고개 가로젓기 |

### 권장 낚시 상태 머신
```text
fish_cast (castAt: 찌 투척 VFX)
   └─▶ fish_idle (루프)
         ├─[입질]─▶ fish_bite (biteAt: 물보라·경고음)
         │            └─▶ fish_reel ◀──▶ fish_slack (장력 게이지 밀당)
         │                   ├─[성공]─▶ fish_catch (swapAt: rod → caught_fish) ─▶ fish_hold (루프)
         │                   ├─[장력 초과]─▶ fish_fail_snap (failAt: 줄 끊김 SFX)
         │                   └─[막판 이탈]─▶ fish_fail_miss (failAt: 첨벙 SFX)
         └─[취소]─▶ 기본 idle
```

---

## 2. 약초채집 애니메이션 (3종)

| # | 클립 ID | 이름 | 길이 | 재생 | 기본 소품 | 핵심 타이밍 메타 | 동작 설명 |
| ---: | --- | --- | ---: | --- | --- | --- | --- |
| 10 | `herb_search` | 약초 허리숙여 뒤지기 | 1.8s | **루프** | 없음 | — | 낮은 스쿼트+허리 숙임으로 접지를 유지한 채 양손으로 풀숲을 좌우로 헤치며 탐색 |
| 11 | `herb_pull` | 약초 뽑으며 일어서기 | 1.6s | 단타 | `herb_bundle` | `swapAt: 0.52s`, `cancelAfter: 1.45s` | 뿌리를 잡고 힘껏 뽑아 올리며 기립(`swapAt`에 약초 표시) → 잠시 확인 후 허리춤에 보관 |
| 12 | `herb_fail` | 약초 채집 실패 | 1.3s | 단타 | 없음 | `failAt: 0.45s`, `cancelAfter: 1.15s` | 당기다 헛손질/부러짐 반동 후 일어나며 양손의 흙을 털고 고개를 가로젓는 마감 |

### 권장 약초채집 상태 머신
```text
herb_search (루프 — 채집 난이도/경지별 소요 시간만큼 유지)
   ├─[성공]─▶ herb_pull (swapAt: 약초 다발 표시 → 끝에서 품/허리춤 수납) ─▶ 기본 idle
   └─[실패]─▶ herb_fail (failAt: 부러짐 SFX) ─▶ 기본 idle
```

---

## 3. 일상생활 소품 모델 (3종)

- **소스 모듈**: `src/game/life-props.js` (`LIFE_PROP_CATALOG`, `buildLifePropGeometry`, `buildLifePropMesh`)
- **추출 스크립트**: `tools/models/build-life-props.mjs`
- **glTF 매니페스트**: `assets/models/props/manifest.json`
- **공통 좌표 규격**: 원점 `(0, 0, 0)` = 손 그립/중심, 앞쪽/끝 방향 = **`+Z`**

| 소품 ID | 이름 | 용도 | 길이(m) | glTF 경로 | 특징 |
| --- | --- | --- | ---: | --- | --- |
| `fishing_rod` | 대나무 낚싯대 | 낚시 | 1.95 | `assets/models/props/fishing_rod.gltf` | 붉은 손잡이끈 + 황동 릴 + 마디 황죽 장대 + 짧은 낚싯줄 기준선 |
| `caught_fish` | 강호 잉어 | 낚시 성공 | 0.46 | `assets/models/props/caught_fish.gltf` | 청은색 등 + 밝은 배 + 붉은 등·가슴·꼬리 지느러미 |
| `herb_bundle` | 영초 약초 다발 | 약초채집 | 0.36 | `assets/models/props/herb_bundle.gltf` | 흙 묻은 뿌리 + 짙은 줄기 + 청록 잎 5매 + 금빛 꽃봉오리 |

---

## 4. 런타임 연동 메모

```js
import { registerClipPack, loadClipPack } from "./src/game/rig.js";
import { buildLifePropMesh } from "./src/game/life-props.js";

registerClipPack("anims_life", "/assets/models/anims_life.gltf");
const lifeBundle = await loadClipPack("anims_life");

// 예: 낚시 대기 루프 재생 + 메타 타이밍 읽기
const meta = lifeBundle.meta["fish_cast"]; // { castAt: 0.72, prop: "fishing_rod", loop: false, ... }
const rod = buildLifePropMesh("fishing_rod");
rightHandBone.add(rod);
rig.playClip("fish_cast", { loop: false, fade: 0.12 });
```

## 재생성 명령
```bash
node tools/models/build-life.mjs
node tools/models/build-life-props.mjs
```
