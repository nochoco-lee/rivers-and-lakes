# Rivers and Lakes (江湖行)

오픈월드 무협 샌드박스 RPG 프로토타입. "내가 저지른 짓에 세계가 기억하고 반응한다."

- 플레이: GitHub Pages 배포 주소에서 실행 (`index.html` + `src/game/` ES 모듈, 빌드 없음)
- 테스트 진입: `test.html` 또는 `index.html?test=1` — 시작 화면 없이 바로 3D 장면 (스크린캡처용, `docs/test-entry.md`)
- 게임 코드: `src/game/` 기능별 모듈 (구조 규칙은 `docs/conventions.md`)
- 설계 문서: `docs/`, 진행 기록: `PROJECT_PLAN.md`
- 코어: `src/core/` (엔진 독립 TypeScript, `npm test`)
- 에셋: `assets/` 폴더에 glTF(.gltf, base64 버퍼 내장)를 넣으면 로더가 사용하고, 없으면 단순 도형 폴백
