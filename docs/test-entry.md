# 테스트 진입 (스크린캡처·자동 테스트용)

그래픽 개선 테스트에서 시작 화면(진영/출신 선택) 때문에 스크린캡처가
계속 실패하던 문제를 없애기 위한 진입 경로다. 첫 페이지 없이 바로
3D 게임 장면에 기본 캐릭터로 들어간다.

## 사용법

둘 중 아무거나 열면 된다. `test.html`은 `index.html?test=1`로 넘기기만
하는 얇은 페이지라 게임 코드가 복제되지 않는다.

```text
test.html
index.html?test=1
```

기본값은 항주 낭인(`origin_nangin_hangzhou`)으로 항주에 서고, 시간은
1일차 09:00, 날씨는 거점 기후로 자동 결정된다.

## 파라미터

| 파라미터 | 예 | 뜻 |
|---|---|---|
| `origin` | `origin=origin_magyo` | 출신 id (`data/sects.json`의 origins). 소속·평판·시작 무공·시작 거점이 출신대로 정해진다 |
| `hub` | `hub=magyo_hq` | 출신 거점 대신 이 거점에 선다 (소속은 출신대로 유지) |
| `x`, `z` | `x=0&z=67` | 거점 안 좌표. 높이는 지형에 맞춰 자동 |
| `yaw` | `yaw=90` | 바라보는 방향(도) |
| `time` | `time=18:30` 또는 `time=7.5` | 게임 시각 (1일차) |
| `weather` | `weather=rain` | `clear`/`cloudy`/`rain`/`storm`/`fog`/`snow`/`dust` 중 하나를 고정 |
| `freeze` | `freeze=1` | 게임 시간 정지 (조명이 고정돼 캡처 비교가 쉽다) |
| `y` | `y=5.44` | 좌표의 바닥 높이를 강제(기본은 `groundHeight(x,z,99)` — 지붕이 있으면 지붕에 선다). 실내 촬영에 쓴다 |
| `camdist` | `camdist=4.5` | 3인칭 카메라 거리(기본 9.5) — 히어로 클로즈업 촬영용 |
| `campitch` | `campitch=12` | 카메라 높낮이(도, 기본 약 24°) — 낮게 잡으면 눈높이 시점 |
| `camyaw` | `camyaw=-25` | 카메라 좌우 궤도(도) — 플레이어 뒤가 아니라 옆·앞에서 찍는다 |
| `legacyabbot` | `legacyabbot=1` | 방장 스님도 예전 일반 승려 모델로 그린다 (히어로 모델 전/후 비교 캡처용) |

예시:

```text
test.html?hub=magyo_hq&time=18:30&weather=clear&freeze=1
test.html?origin=origin_magyo
test.html?hub=huashan&x=0&z=66&time=07:00&weather=fog
index.html?test=1&hub=hangzhou&x=0&z=18&time=21:00&weather=rain&freeze=1
```

모르는 `origin`/`hub`/`weather` 값은 경고만 찍고 기본값으로 들어간다.
캡처가 파라미터 오타로 실패하지 않게 하기 위해서다.

## 캡처 에이전트용 신호

- 진입이 끝나면 `document.body.dataset.testMode === "ready"`가 된다.
  스크린캡처 전에 이 값을 기다리면 된다.
- `window.__ganghohaengTest`에 `{started, origin, hub, x, z, gameMin}`이
  들어간다.
- 콘솔에 `[test] entered origin=... hub=... pos=...` 한 줄이 찍힌다.

## 세이브 보호

테스트 모드에서는 세이브를 **절대 쓰지 않는다**. 시작 즉시 저장, 30초
자동 저장, 페이지 숨김/종료 저장, 수동 저장이 전부 막힌다
(`src/game/save.js`의 `saveGame` 가드). 기존 플레이 세이브가 있는
브라우저에서 캡처를 돌려도 진행이 덮이지 않는다.

## 구현

- `test.html` — 쿼리를 보존하며 `index.html?test=1`로 리다이렉트.
- `src/game/main.js` — `parseTestParams(search)`(순수 파싱, 하네스 검증)와
  `startTestEntry(params)`. `test=1`이면 시작 화면 배경 로딩 대신 바로
  `startNewGame`으로 들어간다.
- 검증: `tools/harness-city.mjs`의 "테스트 진입" 체크(파싱·기본값·실제
  진입·시작 화면 닫힘·세이브 미기록).
