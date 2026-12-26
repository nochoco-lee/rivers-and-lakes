// data/quests.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/quests.json을 fetch해 최신 풀을 쓰고,
// fetch 실패 시 이 내장 복사본으로 퀘스트를 생성한다.
// 사용: node tools/embed-quests.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/quests.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("quests schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// QUESTS_EMBEDDED_START (tools/embed-quests.mjs가 data/quests.json에서 동기화)\nexport const QUESTS_EMBEDDED = ${JSON.stringify(parsed)};\n// QUESTS_EMBEDDED_END`;
if (!/\/\/ QUESTS_EMBEDDED_START[\s\S]*?\/\/ QUESTS_EMBEDDED_END/.test(html))
  throw new Error("QUESTS_EMBEDDED block not found in src/game/data.js");
html = html.replace(/\/\/ QUESTS_EMBEDDED_START[\s\S]*?\/\/ QUESTS_EMBEDDED_END/, block);
writeFileSync(indexPath, html);
console.log(`embedded ${parsed.templates.length} quest templates into src/game/data.js`);
