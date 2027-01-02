# 삼파전 혈교(血敎) 총단 — Batch E (53 → 54거점 · 문파 36 · 무공 142 · 아이템 311)

로드맵 27절 Batch E다(사용자 확정 2027-01-02: "마교 컨텐츠가 좀 부족한것 같긴한데 혈교도 하나 거점으로 두고
혈교와 대립 및 전투 하는건 어떨까? 마교 혈교 정파 는 모두 서로 다 적인거고" → "로드맵 27절에 저장하고,
Batch D(해남파·보타문) 끝나면 바로 혈교 거점(54거점)·무공 3종·삼파전 적대 관계를 PR로 착수해 줘!").
Batch A~D의 **"템플릿 선배치 · 점진 업그레이드"** 원칙을 그대로 이어, 서역 변방에 **혈교 총단**을 세우고
정파·사파·마교·혈교의 **삼파전 적대 관계**를 처음으로 데이터·규칙에 넣었다.

## 1. 거점 표 (1곳 · 관도 2노선 · 53 → 54거점)

| id | 이름 | 진영 / kind / template | 위경도 (lon, lat) | mapX, mapY | 지역 | 관도(양방향 2개) | 가장 가까운 거점 | 지형(중심 → 도착) |
|---|---|---|---|---|---|---|---|---|
| `blood_cult` | 혈교 총단 | **`blood`** / `sect` / `magyo_fortress` | 82.0, 36.2 | 30, 41 | 서역 혈해 | `magyo_outpost`(48h, 5.5km) · `border_market`(60h, 8.1km) | `magyo_hq` 3.1km | mountain(곤륜산맥 자락) → mountain |

- **신규 4번째 진영 `faction: "blood"`**: 지금까지 진영은 `jeongpa`·`sapa`·`magyo`·`seoe`·`neutral` 뿐이었다.
  `blood`는 이번에 추가된 혈교 진영이다. `kind`는 기존 enum 그대로 **`sect`**(문파)이고, 지도 정보창에는
  `혈교 문파 · 서역 혈해`로 읽힌다. `LocationKind` enum은 늘리지 않았다.
- **템플릿 `magyo_fortress` 폴백**: 전용 레이아웃(`data/hub-layouts.json`)·프로필 없이 `buildLocationScene`의
  `magyo_fortress` 폴백(어두운 자줏빛 전각 3채·호법당·마공각·붉은 산문·연무장 링)으로 선다. 새 텍스처 0장.
  도착은 `travelPoint {x:0, z:25}`(산문 앞)이고, NPC 3명은 월드맵 `npcs`가 `spawnLocNpcs`로 배치된다.
- **좌표 선정 근거**: 곤륜산맥 서쪽 사막(타림분지) 가장자리, 황하 서쪽(경도 96 미만)이라 **강 건넘 위험이 0**이다.
  천마신교 본산(84.0, 38.5)에서 남서쪽 3.1km(중심 간격 640m 기준을 크게 넘음), 최근접 거점도 `magyo_hq`다.
  중심·도착 모두 마른 지면(최근접 하천 14km 여유)이고 지형은 `mountain`·권역명 `곤륜산맥`이다.
- **노선**: 기존 100노선은 한 글자도 바꾸지 않고 2노선을 더해 **102노선**. `blood_cult`는 양방향 2개 노선을 갖는다.
  - **`blood_cult` ↔ `magyo_outpost`(혈운관 접경 전초, 48h)**: 마교 전선 쪽 접근로. 천마신교·혈운관과 정면으로 맞붙는 구도.
  - **`blood_cult` ↔ `border_market`(황사진 접경 시장, 60h)**: 정파(곤륜 순찰)·사파 상인·마교 연락책이 섞이는 접경 시장을
    거치는 두 번째 갈래. 객잔 마을에서 오는 길(`inn_village → xian → kunlun → border_market → blood_cult`)이 이 노선을 탄다.
  - **새 강 건넘 0**: 직선 관도 다리 20곳·굽은 관도 추가 다리 15곳 수 그대로. 신규 2노선 굽은 관도 표본에 물·호수에 닿는 지점 0.

## 2. 세력 · 무공 (총 3종 추가: 139 → 142종 · 비급 3종: 308 → 311)

기존 41클립·17패밀리만 재사용하고 **새 클립·전용 절기는 만들지 않았다**(`dedicated` 없음 → family 재생, 폴백 0).
혈교는 `blood` 진영이고 입문(intro)·중급(mid)·상승(advanced) 3단계며, 대표 무공(`representativeArtId`)은 중급 **혈제신법**이다.
공헌 문턱은 정파·마교와 같이 입문 0 · 중급 30 · 상승 90(지위 0/1/2)이고, 사파 신용 문턱(`requiredCredit`)은 없다.
지정 스승은 템플릿 거점 NPC id(`blood_cult_npc1~3`: 교주·대호법·수제자)와 이름이 정확히 맞는다
(입문 = npc3 수제자 백혈아 · 중급 = npc2 대호법 강혈수 · 상승 = npc1 교주 위천혈).
각 무공의 비급 아이템(`manual_blood_*`) 3종을 `data/items.json`에 추가했고 비급은 서점에 팔지 않는다.

| 세력 | 진영 | 입문 | 중급 (대표) | 상승 | 지정 스승 (NPC) |
|---|---|---|---|---|---|
| 혈교 | blood | **혈교 흡혈장** (장·`palm_claw`) | **혈제신법** (경공·`lightness_dash`) | **혈해광폭공** (마공·`demon_burst`) | npc3 수제자 백혈아 · npc2 대호법 강혈수 · npc1 교주 위천혈 |

- **혈교 = 흡혈·혈제·광기 축**: 입문 **혈교 흡혈장**은 `anims_palm` `palm_claw`(할퀴듯 빨아들이는 장), 중급 **혈제신법**은
  `anims_lightness` `lightness_dash`(제단을 밟는 붉은 잔상 보법), 상승 **혈해광폭공**은 `anims_qigong` `demon_burst`
  (핏빛 바다가 끓어오르는 광역 폭발)다. 비급 3종은 각각 105냥(pawn·blackmarket)·220냥(pawn·blackmarket)·315냥(blackmarket).
- **NPC 3명**: `혈교 교주 위천혈` · `혈교 대호법 강혈수` · `혈교 수제자 백혈아`. 3명 모두 월드맵 54거점·레이아웃 29거점·
  프로필 1,946명 어느 이름과도 겹치지 않는 전역 고유 이름이다(개인명 위천혈·강혈수·백혈아도 기존 이름의 부분 문자열이 아니다).
- **문파 접선**: `data/sects.json` 35 → **36문파**. `contactNameIncludes = ["혈교 교주","혈교 대호법","혈교 수제자"]`로
  지도부 3명이 입문·이탈·공헌 창구를 연다. 기존 `origins` 24종은 한 글자도 바꾸지 않았다(출신 스타트는 18절 후속).

## 3. 삼파전 적대 관계 (`src/core/faction-relations.ts`)

사용자 확정: **정파·마교·혈교는 서로 다 적이고, 사파도 혈교와 적대**다. 기존 규칙(정파↔사파·마교↔사파는
"막고 경계"하는 긴장 관계, 정파↔마교만 원수)은 그대로 두고 혈교를 더했다.

| | 정파 `jeongpa` | 사파 `sapa` | 마교 `magyo` | 혈교 `blood` |
|---|---|---|---|---|
| **정파** | — | 긴장(기존) | **원수** | **원수** |
| **사파** | 긴장(기존) | — | 긴장(기존) | **원수** |
| **마교** | **원수** | 긴장(기존) | — | **원수** |
| **혈교** | **원수** | **원수** | **원수** | — |

- **순수 헬퍼** `src/core/faction-relations.ts`: `HOSTILE_FACTION_PAIRS`(원수 쌍) · `TENSE_FACTION_PAIRS`(긴장 쌍) ·
  `isHostileFaction(a,b)` · `isTenseFaction(a,b)` · `factionRelation(a,b)`(`same|hostile|tense|neutral`). 대칭 판정.
- **코어 반영**: `hostility.ts`의 `isBloodEnemy = isHostileFaction`, `baseAlertStage`는 혈교 본거지(`hf==="blood"`)에서
  원수 진영(정파·사파·마교)을 발견 즉시 적대(3)·위장 시 경계(1)로 두고, 원수가 아닌 낭인은 경계(1)·악명 -55 이하면 경고(2)로 본다.
  `sect-access.ts`(혈교 문파 `blood_enemy`), `martial.ts` `opposingFactions`(원수 진영 스승 전수 거부), `sects.ts`(혈교 입문 거부),
  `behavior.ts`(혈교 NPC 성향 = 광기·높은 원한심).
- **게임 미러**(브라우저는 `.js` 미러를 쓴다): `hostility.js`(원수 쌍·`isBloodEnemy`·`baseAlertStage` 혈교 분기·
  혈교 총단 적대 토스트·접경 순찰 "혈교 순찰 교도"·장로 "혈호법"), `sect-access.js`(`isBloodEnemyPair`),
  `martial.js`(`opposingFactions`·공헌 게이트), `sects.js`(혈교 등급명 "혈도·혈수·혈사·혈호법"·입문 거부),
  `behavior.js`(혈교 진영 성향·`npcFaction`), `world-reactions.js`(혈교는 정파 참전 후보가 아니다),
  `systems.js`(혈교 문파 앞 원수 대사). `src/core`와 같은 쌍 목록이라 한쪽만 고치면 테스트가 잡는다.
- **런타임**: 혈교 총단은 `kind: "sect"` + `faction: "blood"`라 입장 시 `baseAlertStage`가 정파·사파·마교 플레이어에게
  **적대(3)**를 주고, `updateSectAlert`가 교도 전원을 공격 태세로 돌린다(정파·마교 플레이어는 150~280m 접근 시
  `updateBorderEncounter`의 혈교 순찰과도 마주친다). 낭인은 경계(1)부터 시작한다.
- **지도 표시**: `index.html`은 보호 파일이라 손대지 않고, `src/game/map.js`에서 `FACTION_NAME.blood = "혈교"` ·
  `HUB_COLOR.blood = "#d01c3c"` · `HUB_ICON` 대신 `血` 아이콘과 진홍색 점(인라인 스타일)을 입혀 노드가 깨지지 않게 했다.

## 4. `magyo` vs `blood_cult` 차별화 · 기존 혈 계열 명칭 정리

기존 데이터에 이미 '혈(血)' 이름이 여럿 있어 혼동이 생길 수 있다. 이번 배치에서는 **기존 ID·이름·세이브를 하나도
바꾸지 않고**(기존 테스트·세이브 호환), 새 `blood_cult`와의 차이를 아래처럼 정리한다. 기존 `magyo`는 그대로
**강자지존·서열·천마신공(칠흑+암금)** 축이고, 신규 **`혈교`는 혈제사·흡혈·광기·혈해(선혈 진홍+백골)** 축이다.

| 구분 | 기존 (유지) | 신규 Batch E (`blood_cult`) | 차이 메모 |
|---|---|---|---|
| 거점 | `magyo_hq` 천마신교 본산 · `magyo_outpost` 혈운관 접경 전초 | `blood_cult` 혈교 총단 | '혈운관'은 천마신교의 접경 전초 이름일 뿐 혈교와 무관한 **마교 소속** 분타다(개명하지 않음). 혈교 총단은 곤륜산맥 서쪽 사막 가장자리 |
| 진영 | `magyo` (강자지존·서열전·천마신공) | **`blood`** (혈제·흡혈·광기) | 혈교는 마교와도 원수 — 같은 '교'라도 완전히 다른 적대 세력 |
| 무공 | `magyo_blood_step` 마교 혈영보 · `hyeolma_art` 혈마공 · `magyo_blood_sea` 혈해마공 · `cheonma_qigong` 천마신공(전용 절기, `taboo: demon`) | `blood_siphon_palm` 혈교 흡혈장 · `blood_sacrifice_step` 혈제신법 · `blood_sea_frenzy` 혈해광폭공 | 기존 `sapa_blood_step` 혈영신법(사파 공통)·`heukdo_blood_palm` 흑도 혈수장도 유지. 새 혈교 3종에는 아직 `taboo`를 붙이지 않았다(금기 무공 18종 수·시나리오는 후속에서 조정) |
| 비급 | `manual_blood`(혈마공) · `manual_magyo_blood_sea` · `manual_magyo_blood_step` | `manual_blood_siphon_palm` · `manual_blood_sacrifice_step` · `manual_blood_sea_frenzy` | 기존 ID와 충돌 없음 |
| 색·아이콘 | 마교 = `#e05a44`(주황빛 홍) · `魔` | 혈교 = `#d01c3c`(진홍) · `血` | 지도에서 한눈에 구분 |

- **명칭 정리 원칙**: '혈해마공'(마교 공통) vs '혈해광폭공'(혈교 상승)처럼 이름이 비슷한 것은 **소속 문파 id가 다르므로**
  데이터상 충돌이 없고, UI도 `sectName`으로 구분한다. 후속 정리 후보로 `sapa_blood_step`(사파 공통 '혈영신법')과
  `magyo_blood_step`('마교 혈영보')의 유사 이름을 문서상 표시해 둔다(개명은 세이브·참조가 있어 이번에는 하지 않음).

## 5. 템플릿 상태와 추후 업그레이드 포인트

이번 배치는 `data/hub-layouts.json`·`data/npc-profiles/*.json`을 건드리지 않는다(레이아웃 29거점·프로필 29파일 유지).
혈교 총단은 공용 `magyo_fortress` 템플릿으로 서고, 플레이어의 **혈교 입문·혈교 진영 플레이**는 아직 열지 않았다
(세이브 `Faction` enum·시작 선택·진영별 분기 확장이 필요한 후속 절).

| 항목 | 현재(Batch E) | 추후 업그레이드 |
|---|---|---|
| 외관 | 공용 `magyo_fortress` 템플릿(어두운 전각 3채·연무장) | **전용 혈교 총단 레이아웃**: 혈제단·백골탑·핏빛 연못·우물, 선혈 진홍+백골 팔레트(`hub-layouts.json` + 생성기) |
| NPC·인구 | 월드맵 3명(교주 위천혈·대호법 강혈수·수제자 백혈아) | `data/npc-profiles/blood_cult.json` 분리 프로필 + 24본 v2 DNA, 혈도·혈수·혈사·제물 인구 충원 |
| 플레이어 입문 | `joinEligibility`가 전 진영 거부("혈교는 외부인을 받지 않는다 — 혈제 의식을 통과한 자만이 혈도가 된다") | **혈교 입문·진영 플레이**: `Faction`에 `blood` 추가, 세이브 마이그레이션, 혈제 의식 시련, 혈도~혈호법 지위 |
| 무공 VFX·금기 | 기존 family 클립 재생(전용 절기 없음, `taboo` 없음) | **혈공 VFX**: 흡혈 붉은 기운·혈제진 붉은 잔상·혈해 파동(26절 VFX 엔진), 3종 `taboo: "blood"` 금기 흡혈 대가 |
| 삼파전 콘텐츠 | 적대 판정·입장 적대·접경 순찰까지 실동작 | **혈제 사건**: 마을 처녀 납치·혈제 의식 조사 의뢰, 정파·마교·사파가 각자 혈교를 치는 **정마 임시 연합 토벌전**(전선 `frontline.ts` 확장), **혈마 보스**(교주 위천혈 레이드) |
| 거점 전선 | `blood_cult`는 정적 `blood` 진영(전선 장악 대상 아님) | 혈교 총단 함락·탈환 전선(마교 전선과 별도 축), 혈운관↔혈교 총단 국지 전투 |
| 지역·지형 | 곤륜산맥 자락 `mountain`(템플릿 평면) | 혈해(血海) 사막 호수·붉은 소금호·혈사 협곡 지형 |
| 문파 관계 | 정·사·마·혈 전원 적대(혈교는 공적) | 정파·마교가 일시 휴전하는 혈교 토벌 이벤트, 사파의 혈교 밀거래(암시장 비급 유통) |
| 출신 스타트 | 없음(origins 24 유지) | 18절 출신 스타트에 혈교(혈도)·혈교 탈출자(개과천선 낭인) 추가 |
| 교역·특산 | 없음 | 혈해 소금·혈옥·보혈단 재료, 암시장 혈교 비급 시세 |
| 지도 표시 | 진홍 점 `血` + `혈교` 라벨(확대 시) | 혈해 전용 지도 표식·해역/혈해 라벨 |

## 6. 검증

- `npm test`: 기존 1,104건 + `tests/clans-batch-e.test.ts` 8건 = **1,112/1,112 통과**.
  기존 테스트는 **개수·용량 단언만** 스펙 주석과 함께 갱신했다: 거점 53→54, 관도 100→102, 문파 35→36,
  무공 139→142(`requiredWeaponForArt` 142종), `npc-menu-audit` 접선 상한 105→108(실제 98명)과 지도부 직함
  정규식에 `교주|대호법` 추가, `src/game/data.js` 용량 1,445,871 → **1,450,810B**(+4,939B).
- `python3 tools/fix-npc-wall-clearance.py --check` → **`합계: 0`**
- `python3 tools/models/validate-rig.py` → **0 failures**
- `?v=` 하드코딩 0건
- Playwright 실게임(Chromium + SwiftShader): 콘솔 오류 0, 지도 54노드·혈교 진홍 노드·정보창 확인,
  혈교 총단 진입 시 정파 플레이어 적대(3) 판정(NPC 대사·토스트) 확인.
  스크린샷 `/workspace/screenshots/rivers-and-lakes-2027-01-02/clans-batch-e/`:
  `01-worldmap-54-hubs-blood-cult.png`, `02-blood-cult-entry-and-hostility.png`
- 정직 메모: 외관은 `magyo_fortress` 템플릿 폴백이라 마교 본산과 비슷한 어두운 전각이다(현판만 "혈교 총단").
  플레이어는 아직 혈교에 입문할 수 없고(비급 열람으로만 훔쳐 배움·전수 허락은 평판 -10 이하 낭인 한정),
  혈교 무공에 `taboo` 금기 대가는 아직 없다. 전용 레이아웃·프로필·VFX·혈제 사건·토벌전은 위 표의 후속이다.
