# 5대세가 · 사파 본진 Batch A (신규 독립 거점 7곳)

로드맵 21절 ①(2027-01-02 사용자 확정) **"템플릿 선배치 · 점진 업그레이드"** 원칙의 첫 배치다.
기존 29거점 지도 위에 5대세가(남궁·하북팽가·제갈·모용·황보)와 사파 본진 2곳(만독문·사마세가)을
**독립 거점 7곳**으로 추가해 강호지도를 **29 → 36거점**으로 넓혔다.
전용 레이아웃·NPC 프로필·성씨/인구 전면 재설계(18절)는 Batch B·C 이후에 일괄 진행하고,
이번 배치에서는 데이터 스키마를 그대로 지키며 **기존 타입 템플릿(`mountain_sect`) 폴백**으로 먼저 세운다.

## 1. 거점 표

| id | 이름 | 진영 | kind / template | 위경도 (lon, lat) | mapX, mapY | 지역 | 관도(양방향) |
|---|---|---|---|---|---|---|---|
| `namgung` | 남궁세가 | jeongpa | sect / `mountain_sect` | 116.9, 31.7 | 67, 52 | 안휘 합비 | `wuhan`(24h), `luoyang`(30h) |
| `peng` | 하북팽가 | jeongpa | sect / `mountain_sect` | 115.55, 36.75 | 66, 43 | 하북 | `nokrim`(24h), `bukhae`(96h) |
| `zhuge` | 제갈세가 | jeongpa | sect / `mountain_sect` | 112.3, 32.25 | 62, 51 | 호북 양양 | `wudang`(18h), `luoyang`(24h) |
| `murong` | 모용세가 연자오 | jeongpa | sect / `mountain_sect` | 121.2, 30.85 | 74, 56 | 소주 연자오 | `suzhou`(12h), `hangzhou`(12h) |
| `huangbo` | 황보세가 | jeongpa | sect / `mountain_sect` | 118.55, 36.35 | 70, 42 | 산동 제남 | `jinan`(12h), `kaifeng`(24h) |
| `mandok` | 만독문 | sapa | sect / `mountain_sect` | 101.3, 24.4 | 49, 62 | 남만 접경 | `diancang`(24h), `nanman`(24h) |
| `sima` | 사마세가 | sapa | sect / `mountain_sect` | 113.7, 33.35 | 64, 50 | 중원 사도 | `kaifeng`(24h), `luoyang`(24h) |

- **좌표 선정 근거**: 실제 중국 통설 위치를 근사했다. 남궁은 장강 이북 안휘(남경–무한 사이), 팽가는 황하 이북 하북,
  제갈은 양양(한수 북쪽), 모용은 소주 외곽 연자오(강남 수로, 항주·소주 사이), 황보는 제남 인근 산동,
  만독문은 남만·점창 접경의 횡단산맥 기슭, 사마세가는 개봉·낙양·양양 사이 중원 사도 축이다.
- **기존 규칙 준수**: 36거점 중심 간격 640m 이상·도착 반경 간격 150m 이상, 7거점 모두 강 위가 아닌 마른 지면
  (`nearestRiver` 기준 강둑 여유 30m 이상), `mapX,mapY` 36개 모두 겹치지 않는다. `tests/clans-batch-a.test.ts`가 검증한다.
- **관도**: 기존 52노선은 그대로 두고 14노선을 더해 총 66노선. 신규 7거점은 모두 양방향 2개 이상 노선으로 연결되고
  객잔 마을에서 전 거점 도달이 가능하다. 새 강 건넘을 만들지 않아 **야외 다리 20곳·추가 다리 15곳 수는 변하지 않았다**
  (물 회피 곡선·성문 접근은 기존 `imperial-road.js` 로직을 그대로 탄다).

## 2. 세력 · 무공 (총 21종 추가: 91 → 112종)

기존 41클립·17패밀리만 재사용하고 **새 클립은 만들지 않았다**(전용 절기 `dedicated` 없음 → family 재생, 폴백 0).
세력마다 입문(intro)·중급(mid)·상승(advanced) 3단계이고, 대표 무공(`representativeArtId`)은 중급 단계다.
정파 5세력은 `requiredContribution`(0/30/90), 사파 2세력은 `requiredCredit`(10/25/40) 게이트를 쓴다.
각 무공의 비급 아이템(`manual_*`)을 `data/items.json`에 추가했고(비급은 서점에 팔지 않는다), 지정 스승은
템플릿 거점 NPC id(`{hub}_npc1~3`: 수장·장로·수제자/접선책)와 이름이 정확히 맞는다.

| 세력 | 진영 | 입문 | 중급 (대표) | 상승 | 지정 스승 (NPC) |
|---|---|---|---|---|---|
| 남궁세가 | jeongpa | 철검십이식 (검·sword_quick) | **창궁무애검법** (검·sword_spin) | 제왕검형 (검·sword_heavy) | npc3 수제자 · npc2 장로 · npc1 가주 |
| 하북팽가 | jeongpa | 오호단문도 (도·dao_cleave) | **혼원벽력신공** (내공·qigong_channel) | 호왕패도 (도·dao_cleave) | npc3 · npc2 · npc1 |
| 제갈세가 | jeongpa | 기문진식 (검·sword_spin) | **천기보법** (경공·lightness_dash) | 팔진도갑술 (내공·qigong_channel) | npc3 · npc2 · npc1 |
| 모용세가 | jeongpa | 이피지도 (장·palm_twin) | **두전성이** (장·palm_strike) | 연자오참검 (검·sword_heavy) | npc3 · npc2 · npc1 |
| 황보세가 | jeongpa | 벽력신장 (장·palm_strike) | **천왕권** (권·core/fist_horse_twin) | 금나파옥권 (권·core/fist_horse_twin) | npc3 · npc2 · npc1 |
| 만독문 | sapa | 만독수 (장·palm_claw · 금기 poison) | **천독귀종** (암기·hidden_fan · 금기 poison) | 만독진경 (암기·hidden_throw · 금기 poison) | npc3 접선책 · npc2 장로 · npc1 문주 |
| 사마세가 | sapa | 사마기문진 (검·sword_spin) | **암영필법** (검·sword_quick) | 사마음양공 (내공·qigong_channel) | npc3 · npc2 · npc1 |

- 황보세가 천왕권·금나파옥권은 공용 `core`(shared_anims.gltf) **`fist_horse_twin`** 패밀리를 재사용한다
  (기초 권법과 같은 2연타 클립 — 기존 `tests/basic-attack-clips.test.ts` 기대값을 3종으로 갱신).
- 만독문 3종은 독공 금기(`taboo: "poison"`) — 금기 무공은 15 → 18종(독공 9 → 12종).

## 3. 문파 데이터 (`data/sects.json`)

기존 19문파 → **26문파**(+7), 기존 `origins` 24종은 한 글자도 바꾸지 않아 기존 세이브·출신 선택이 그대로 호환된다
(출신 스타트는 18절 후속 작업). 신규 7세력은 `contactNameIncludes`로 자기 거점의 수장·장로·수제자/접선책 3명을
입문·이탈·공헌 창구로 연다. `tests/npc-menu-audit.test.ts`의 36거점·26문파 전수 감사 대상에 포함된다.

## 4. 템플릿 거점 상태와 추후 업그레이드 포인트

이번 배치는 `data/hub-layouts.json`·`data/npc-profiles/*.json`을 건드리지 않는다(레이아웃 29거점·프로필 29파일 유지).
신규 7거점은 `buildLocationScene`의 `loc.template === "mountain_sect"` 폴백으로 서고, `worldmap.locations[].npcs`의
3명(수장·장로·수제자/접선책)이 `spawnLocNpcs`로 배치된다. 도착은 `travelPoint {x:0, z:25}`(산문 앞) 기준이다.

| 항목 | 현재(Batch A) | 추후 업그레이드 |
|---|---|---|
| 거점 레이아웃 | 공용 `mountain_sect` 템플릿 (전각 3채·산길·연무장, 3명) | 세가별 전용 레이아웃: 대전·내당·검각·약방·기관정·독장 등, `data/hub-layouts.json` + 생성기(`tools/gen-*-clans.mjs`) |
| 세가 저택 | 없음 | 로드맵 21절 ④ **ㄱ자 에어락 대저택**(양방향 컬링) — 남궁·제갈·모용·사마 등 세가 본택, 성도 당가 본택 확장과 같은 규격 |
| NPC | 월드맵 3명 명목 NPC | `data/npc-profiles/{hub}.json` 분리 프로필 + 24본 v2 모델 DNA, 문인·호위·집사·하인 등 인구 충원 |
| 성씨·인구 | 6세가 성씨가 3명 이름에만 반영 | 18절 **성씨·이름 분포 & 거점별 인구 분포 전면 재설계**와 함께 일괄 반영(당·팽·모용·제갈·황보·사마·남궁 등) |
| 구역·출입 | 구역(zones) 없음(템플릿) | `sect_village/path/outer/core` 구역 + 산문지기(guard) + `sect-access` 허락 절차 |
| 전용 절기 | 없음(family 재생) | AI Studio 애니메이션 팩에 전용 절기 클립이 오면 `anim.dedicated`로 연결 |
| 출신 스타트 | 없음(origins 24 유지) | 18절 출신 스타트(세가 자제 등) 추가 시 `origins`와 `tests/core.test.ts` 출신 수 갱신 |
| 특산품·교역 | 없음 | 세가 특산(철검·호피·기관·비단·금나 등)과 시세차 교역 연계 |

## 5. 검증

- `npm test`: 기존 1,010건 + `tests/clans-batch-a.test.ts` 6건 전체 통과.
  기존 테스트 중 **개수·용량 단언만** 스펙 주석과 함께 갱신했다: 거점 29→36(지리·프리뷰·성문 접근 끝 57→66),
  무공 91→112(anim 매핑·비급·요구 무기·palm_strike 6→8·fist_horse_twin 3종), 금기 15→18,
  `src/game/data.js` 용량 1,448,274 → 1,486,593B(+38,319B: 월드맵 7거점·문파 7·무공 21·비급 21 내장 동기화),
  `tests/npc-menu-audit.test.ts` 36거점·26문파 감사 확장.
- `python3 tools/fix-npc-wall-clearance.py --check` → `합계: 0`
- `python3 tools/models/validate-rig.py` → `0 failures`
- Playwright 실게임 로드: 신규 7거점 전부 로드 확인, 콘솔/페이지 오류 0, 도착 지점 마른 지면.
  스크린샷 `screenshots/rivers-and-lakes-2027-01-02/clans-batch-a/`:
  `01-worldmap-36-hubs.png`, `02-namgung-and-sima-entry.png`
