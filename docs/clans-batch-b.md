# 칠대·팔대세가 · 오악검파 Batch B (신규 독립 거점 7곳)

로드맵 21절 ②(2027-01-02 사용자 확정) **"템플릿 선배치 · 점진 업그레이드"** 원칙의 두 번째 배치다.
Batch A(5대세가·사파 본진 7거점, 29 → 36거점) 위에 **칠대·팔대세가 3곳**(산동악가·진주언가·서문세가)과
**오악검파 4곳**(태산파·형산파·항산파·숭산검파)을 독립 거점으로 더해 강호지도를 **36 → 43거점**으로 넓혔다.
(오악 중 서악 화산파는 기존 29거점의 `huashan`으로 이미 있으므로, 나머지 동·남·북·중악 4곳과 세가 3곳 = 7곳이다.)
전용 레이아웃·NPC 프로필·성씨/인구 전면 재설계(18절)는 Batch C 이후에 일괄 진행하고,
이번 배치에서도 Batch A와 같은 스키마를 그대로 지키며 **기존 타입 템플릿(`mountain_sect`) 폴백**으로 먼저 세운다.

## 1. 거점 표

| id | 이름 | 진영 | kind / template | 위경도 (lon, lat) | mapX, mapY | 지역 | 관도(양방향) |
|---|---|---|---|---|---|---|---|
| `yue` | 산동악가 | jeongpa | sect / `mountain_sect` | 116.35, 35.75 | 67, 45 | 산동 운주 | `jinan`(12h), `huangbo`(24h), `taishan`(12h) |
| `yan` | 진주언가 | jeongpa | sect / `mountain_sect` | 104.9, 37.6 | 51, 40 | 감숙 황하 북안 | `kunlun`(96h), `border_market`(120h) |
| `ximen` | 서문세가 | jeongpa | sect / `mountain_sect` | 110.8, 33.95 | 60, 49 | 중원 서북 진령 | `xian`(24h), `luoyang`(24h) |
| `taishan` | 태산파 | jeongpa | sect / `mountain_sect` | 117.55, 35.45 | 69, 45 | 산동 태산 | `jinan`(12h), `yue`(12h) |
| `hengshan_s` | 형산파 | jeongpa | sect / `mountain_sect` | 112.62, 27.2 | 62, 65 | 호남 형산 | `wuhan`(24h), `chongqing`(60h) |
| `hengshan_n` | 항산파 | jeongpa | sect / `mountain_sect` | 112.9, 38.9 | 62, 37 | 산서 항산 | `nokrim`(24h), `peng`(36h) |
| `songshan_sword` | 숭산검파 | jeongpa | sect / `mountain_sect` | 113.0, 33.75 | 63, 50 | 하남 숭산 남록 | `shaolin`(12h), `luoyang`(18h) |

- **좌표 선정 근거**: 실제 중국 통설 위치를 근사했다.
  - **산동악가**: 악비 후예를 자처하는 충신 무가 자리로 산동 서남부(운주, 옛 水滸 땅)에 두었다. 제남(`jinan`)과 황보세가(`huangbo`) 사이 산동 내륙이며, 황하 남안에서 약 590m(강둑 여유 564m) 떨어진 마른 땅이다.
  - **진주언가**: 감숙 황하 북안(景泰·中衛 부근)의 서북 변경. 황하 중심선에서 265m(강둑 여유 237m)로 강변에 붙어 있으나 물 위는 아니다.
  - **서문세가**: 서안(`xian`)과 낙양(`luoyang`) 사이 진령산맥 북록(陝西 商洛·藍田 부근). 지형 판정이 `mountain`(진령산맥, 고도 약 2,631m)으로 나온다.
  - **태산파**: 제남 남쪽 태산 자락(제남에서 1.27도 남쪽). 제남·악가와 함께 산동 남부 권역을 이룬다.
  - **형산파**: 호남 형산(무한에서 남쪽 3.8km). 장강 남쪽, 주강 북쪽의 호남 내륙이다.
  - **항산파**: 산서 항산 방향(북위 38.9도). 태행산맥 능선 위로 지형 판정이 `mountain`(태행산맥, 고도 약 2,118m)이며 녹림 산채(`nokrim`) 북쪽 1.5km다.
  - **숭산검파**: 하남 숭산 **남록**(113.0, 33.75). 기존 숭산 소림사(113.25, 34.42)와는 중심 거리 **721m**(640m 기준 초과), `mapX,mapY`도 소림사 (63,47)에 대해 숭산검파 (63,50)으로 3칸 떨어뜨려 지도에서 **명확히 구분**된다. 같은 숭산 경도선 위에 서되 다른 산문임을 나타내는 배치다.
- **기존 규칙 준수**: 43거점 중심 간격 최소 **716m**(`inn_village`↔`gaebang`, 기존 값 그대로)·도착 반경 간격 150m 이상, 7거점 모두 강 위가 아닌 마른 지면, `mapX,mapY` 43개 모두 겹치지 않는다. `tests/clans-batch-b.test.ts`가 검증한다.
- **관도**: 기존 66노선은 그대로 두고 14노선을 더해 총 **80노선**(66 → 80). 신규 7거점은 모두 양방향 2개 이상 노선으로 연결되며(산동악가는 `jinan`·`huangbo`·`taishan` 3개), 객잔 마을에서 43거점 전부 도달 가능하다. **새 강 건넘 0** — 직선 관도 다리 20곳·굽은 관도 추가 다리 15곳 수가 그대로다.
  - **진주언가 노선 메모**: 언가는 황하 북안이라 남안의 `xian`(서안)과 직선으로 이으면 황하·위수를 새로 건너는 다리(직선 1 + 추가 1)가 생긴다. 새 강 건넘 0 원칙을 지키기 위해 서북 관도 축인 `border_market`(황사진 접경 시장)과 `kunlun`(곤륜)으로 잇는다. 강 남쪽으로 가는 길은 기존 `xian`·`kongtong` 관도를 거친다.
  - **형산파 노선 메모**: 호남에서 북쪽 `wuhan`(24h)과 서쪽 `chongqing`(60h)으로 이어 남악이 사천·호북 관도와 만난다.
  - **항산파 노선 메모**: 태행산맥을 따라 남쪽 `nokrim`(24h), 동쪽 `peng`(36h)으로 잇는다. 낙양 방향 직결은 황하를 새로 건너게 되어 넣지 않았다.

## 2. 세력 · 무공 (총 21종 추가: 112 → 133종)

기존 41클립·17패밀리만 재사용하고 **새 클립은 만들지 않았다**(전용 절기 `dedicated` 없음 → family 재생, 폴백 0).
7세력 모두 `jeongpa`이고 세력마다 입문(intro)·중급(mid)·상승(advanced) 3단계이며, 대표 무공(`representativeArtId`)은 중급 단계다.
정파 7세력은 `requiredContribution`(0/30/90) 게이트를 쓰고, 지정 스승은 템플릿 거점 NPC id(`{hub}_npc1~3`: 수장·장로·수제자)와 이름이 정확히 맞는다
(입문 = npc3 수제자 · 중급 = npc2 장로 · 상승 = npc1 가주/장문인). 각 무공의 비급 아이템(`manual_*`)을 `data/items.json`에 추가했고 비급은 서점에 팔지 않는다.

| 세력 | 진영 | 입문 | 중급 (대표) | 상승 | 지정 스승 (NPC) |
|---|---|---|---|---|---|
| 산동악가 | jeongpa | 악가기초창 (창·staff_sweep) | **악가창법** (창·staff_thrust) | 정충보국창 (창·staff_sweep) | npc3 수제자 악운 · npc2 장로 악현 · npc1 가주 악승앙 |
| 진주언가 | jeongpa | 변관도법 (도·dao_cleave) | **진주참도** (도·dao_cleave) | 한야비도 (암기·hidden_throw) | npc3 언풍 · npc2 언백 · npc1 언철 |
| 서문세가 | jeongpa | 한광검 (검·sword_quick) | **서문쾌검** (검·sword_quick) | 빙심검결 (검·sword_spin) | npc3 서문청 · npc2 서문한 · npc1 서문결 |
| 태산파 | jeongpa | 동악십팔검 (검·sword_quick) | **태산검법** (검·sword_heavy) | 천주봉검 (검·sword_heavy) | npc3 운송 · npc2 옥석 · npc1 장문인 청허 |
| 형산파 | jeongpa | 운무검 (검·sword_spin) | **회풍낙안검** (검·sword_quick) | 연운무상검 (검·sword_spin) | npc3 유운 · npc2 신목 · npc1 장문인 유정풍 |
| 항산파 | jeongpa | 정심검 (검·sword_quick) | **항산검진** (검·sword_quick · defense) | 항산정심공 (내공·qigong_channel) | npc3 정운 · npc2 혜안 · npc1 장문인 정현 |
| 숭산검파 | jeongpa | 중악검 (검·sword_heavy) | **숭산검법** (검·sword_heavy) | 숭산개비장 (장·palm_strike) | npc3 좌명 · npc2 탕호 · npc1 장문인 좌송 |

- **산동악가는 악가창법 계열** — 3종 모두 `kind: "staff"`, `anims_staff` 팩의 `staff_sweep`/`staff_thrust` 클립만 재사용한다. 기존 창법은 개방 죽봉법·타구봉법 2종뿐이라, 같은 창 클립을 쓰는 새 문파 축이 생긴다.
- **진주언가는 도법 → 암기** 흐름이다. 입·중급은 `anims_sword` `dao_cleave`(도), 상승 한야비도는 `anims_hidden` `hidden_throw`로 야간 암기다.
- **숭산검파 상승 숭산개비장**은 `anims_palm` `palm_strike`를 재사용한다 — `palm_strike` 참조가 8 → 9종으로 늘어 기존 `tests/basic-attack-clips.test.ts` 기대값을 갱신했다. `fist_horse_twin` 3종은 그대로다.

## 3. 문파 데이터 (`data/sects.json`)

기존 26문파 → **33문파**(+7, 모두 정파), 기존 `origins` 24종은 한 글자도 바꾸지 않아 기존 세이브·출신 선택이 그대로 호환된다(출신 스타트는 18절 후속 작업).
신규 7문파는 `contactNameIncludes`로 자기 거점의 가주/장문인·장로·수제자 3명을 입문·이탈·공헌 창구로 연다.
`tests/npc-menu-audit.test.ts`의 43거점·33문파 전수 감사 대상에 포함된다(문파 접선 창구 상한 78 → 99명).

## 4. 오악검파 · 기존 화산파 · 소림사 관계

| 구분 | 거점 | 지위 |
|---|---|---|
| 서악 화산파 | `huashan` (기존 29거점) | 기존 정파 검파. `sects.json`에 이미 `huashan` 문파·본거지가 있다. |
| 동악 태산파 | `taishan` (신규) | 오악검파 동쪽 기둥. 웅대한 태산검법(`sword_heavy`/`sword_quick`). |
| 남악 형산파 | `hengshan_s` (신규) | 오악검파 남쪽. 운무 쾌검·회풍낙안검(`sword_spin`/`sword_quick`). |
| 북악 항산파 | `hengshan_n` (신규) | 오악검파 북쪽. 여승 검진으로 이름난 수비 검법(`sword_quick`/`qigong_*`). |
| 중악 숭산검파 | `songshan_sword` (신규) | 오악검파 중앙. 중후한 숭산검법(`sword_heavy`/`palm_*`). |
| 숭산 소림사 | `shaolin` (기존 29거점) | 같은 숭산의 불문(소림사). 숭산검파와 위경도 721m·`mapX,mapY` 3칸 분리 — "같은 산, 다른 문"으로 NPC 대사에도 반영. |

- 오악검파는 이번에 거점·문파·무공 데이터만 선배치했고, **지역 검파 연맹 정치·금분세수** 같은 연합 콘텐츠는 후속(살아 있는 강호 반응 AI·출신 스타트 절)에서 다룬다.
- `sects.json`의 `branchHubIds`로 오악검파가 서로를 분타로 두는 관계는 아직 넣지 않았다(각자 본거지만). 위계·연맹 관계는 문서화된 후속 설계다.

## 5. 템플릿 거점 상태와 추후 업그레이드 포인트

이번 배치는 `data/hub-layouts.json`·`data/npc-profiles/*.json`을 건드리지 않는다(레이아웃 29거점·프로필 29파일 유지).
신규 7거점은 `buildLocationScene`의 `loc.template === "mountain_sect"` 폴백으로 서고, `worldmap.locations[].npcs`의 3명(가주/장문인·장로·수제자)이 `spawnLocNpcs`로 배치된다. 도착은 `travelPoint {x:0, z:25}`(산문 앞) 기준이다.

| 항목 | 현재(Batch B) | 추후 업그레이드 |
|---|---|---|
| 거점 레이아웃 | 공용 `mountain_sect` 템플릿 (전각 3채·산길·연무장, 3명) | 문파별 전용 레이아웃: 악가 충의당·태산 천주봉 검대·형산 운무대·항산 검진대·숭산 검당 등, `data/hub-layouts.json` + 생성기 |
| 세가 저택 | 없음 | 로드맵 21절 ④ **ㄱ자 에어락 대저택** — 서문세가 청석당, 악가·언가 대저택, 성도 당가 본택 확장과 같은 규격 |
| NPC | 월드맵 3명 명목 NPC | `data/npc-profiles/{hub}.json` 분리 프로필 + 24본 v2 모델 DNA, 문인·호위·집사·제자·승려 등 인구 충원 |
| 성씨·인구 | 세가 성씨(`악`·`언`·`서문`)가 3명 이름에만 반영 | 18절 **성씨·이름 분포 & 거점별 인구 분포 전면 재설계**와 함께 일괄 반영(악·언·서문 등 희귀 성씨 분포 포함) |
| 구역·출입 | 구역(zones) 없음(템플릿) | `sect_village/path/outer/core` 구역 + 산문지기(guard) + `sect-access` 허락 절차 |
| 오악검파 연맹 | 각자 독립 문파(본거지 1곳) | 오악 연맹 정치·금분세수·연합 의뢰, `branchHubIds` 관계 |
| 전용 절기 | 없음(family 재생) | AI Studio 애니메이션 팩에 전용 절기(악가창법·회풍낙안검 등) 클립이 오면 `anim.dedicated`로 연결 |
| 출신 스타트 | 없음(origins 24 유지) | 18절 출신 스타트(칠대·팔대세가 자제, 오악검파 입문 등) 추가 시 `origins`와 `tests/core.test.ts` 출신 수 갱신 |
| 특산품·교역 | 없음 | 악가 군장·창, 언가 변경마·비도, 서문세가 검, 태산 석재·약초 등 특산 교역 연계 |
| 지형 | `ximen`·`hengshan_n`은 `mountain`, 나머지는 평원·평야 판정 | 산악 실루엣·산길은 전용 레이아웃 단계에서 보강 |

## 6. 검증

- `npm test`: 기존 1,016건 + `tests/clans-batch-b.test.ts` 6건 = **1,022/1,022 통과**.
  기존 테스트 중 **개수·용량 단언만** 스펙 주석과 함께 갱신했다:
  거점 36→43(지리·프리뷰·성문 접근 끝 66→75), 문파 26→33(접선 창구 상한 78→99), 무공 112→133(anim 매핑·요구 무기·`palm_strike` 8→9),
  `src/game/data.js` 용량 1,486,593 → **1,518,869B**(+32,276B: 월드맵 7거점·문파 7·무공 21·비급 21 내장 동기화), `batch 1` data.js 상한 1,500,000→1,550,000B.
- `python3 tools/fix-npc-wall-clearance.py --check` → **`합계: 0`**
- `python3 tools/models/validate-rig.py` → **0 failures / VALIDATION PASSED**
- Playwright 실게임 로드: 신규 7거점 전부 로드 확인, 콘솔/페이지 오류 0, 도착 지점 마른 지면(`player.y == hubBaseY`).
  스크린샷 `/workspace/screenshots/rivers-and-lakes-2027-01-02/clans-batch-b/`:
  `01-worldmap-43-hubs.png`, `02-yue-and-taishan-entry.png`
