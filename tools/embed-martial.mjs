// data/martial-arts.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/martial-arts.json을 fetch해 쓰고,
// fetch 실패 시 이 내장 복사본으로 무공 목록을 구성한다.
// 사용: node tools/embed-martial.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/martial-arts.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("martial-arts schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// MARTIAL_EMBEDDED_START (tools/embed-martial.mjs가 data/martial-arts.json에서 동기화)\nexport const MARTIAL_EMBEDDED = ${JSON.stringify(parsed)};\n// MARTIAL_EMBEDDED_END`;
if (!/\/\/ MARTIAL_EMBEDDED_START[\s\S]*?\/\/ MARTIAL_EMBEDDED_END/.test(html))
  throw new Error("MARTIAL_EMBEDDED block not found in src/game/data.js");
html = html.replace(/\/\/ MARTIAL_EMBEDDED_START[\s\S]*?\/\/ MARTIAL_EMBEDDED_END/, block);
writeFileSync(indexPath, html);
console.log(`embedded ${parsed.arts.length} arts into src/game/data.js`);
