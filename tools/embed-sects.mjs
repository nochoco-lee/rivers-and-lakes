// data/sects.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/sects.json을 fetch해 쓰고,
// fetch 실패 시 이 내장 복사본으로 문파·출신 목록을 구성한다.
// 사용: node tools/embed-sects.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/sects.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("sects schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// SECTS_EMBEDDED_START (tools/embed-sects.mjs가 data/sects.json에서 동기화)\nexport const SECTS_EMBEDDED = ${JSON.stringify(parsed)};\n// SECTS_EMBEDDED_END`;
if (!/\/\/ SECTS_EMBEDDED_START[\s\S]*?\/\/ SECTS_EMBEDDED_END/.test(html))
  throw new Error("SECTS_EMBEDDED markers not found in src/game/data.js");
html = html.replace(/\/\/ SECTS_EMBEDDED_START[\s\S]*?\/\/ SECTS_EMBEDDED_END/, block);
writeFileSync(indexPath, html);
console.log(`[embed-sects] ${parsed.sects.length} sects, ${parsed.origins.length} origins embedded`);
