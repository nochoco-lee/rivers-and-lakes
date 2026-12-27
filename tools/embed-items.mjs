// data/items.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/items.json을 fetch해 쓰고,
// fetch 실패 시 이 내장 복사본으로 상점/인벤토리를 구성한다.
// 사용: node tools/embed-items.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/items.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("items schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// ITEMS_EMBEDDED_START (tools/embed-items.mjs가 data/items.json에서 동기화)\nexport const ITEMS_EMBEDDED = ${JSON.stringify(parsed)};\n// ITEMS_EMBEDDED_END`;
if (!/\/\/ ITEMS_EMBEDDED_START[\s\S]*?\/\/ ITEMS_EMBEDDED_END/.test(html))
  throw new Error("ITEMS_EMBEDDED block not found in src/game/data.js");
html = html.replace(/\/\/ ITEMS_EMBEDDED_START[\s\S]*?\/\/ ITEMS_EMBEDDED_END/, block);
writeFileSync(indexPath, html);
console.log(`embedded ${parsed.items.length} items into src/game/data.js`);
