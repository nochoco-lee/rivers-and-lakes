// data/npc-menus.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/npc-menus.json을 fetch해 쓰고,
// fetch 실패 시 이 내장 복사본으로 메뉴 게이트를 구성한다.
// 사용: node tools/embed-npc-menus.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/npc-menus.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("npc-menus schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// NPC_MENUS_EMBEDDED_START (tools/embed-npc-menus.mjs가 data/npc-menus.json에서 동기화)\nexport const NPC_MENUS_EMBEDDED = ${JSON.stringify(parsed)};\n// NPC_MENUS_EMBEDDED_END`;
if (!/\/\/ NPC_MENUS_EMBEDDED_START[\s\S]*?\/\/ NPC_MENUS_EMBEDDED_END/.test(html))
  throw new Error("NPC_MENUS_EMBEDDED block not found in src/game/data.js");
html = html.replace(/\/\/ NPC_MENUS_EMBEDDED_START[\s\S]*?\/\/ NPC_MENUS_EMBEDDED_END/, block);
writeFileSync(indexPath, html);
console.log(`embedded ${parsed.gates.length} menu gates into src/game/data.js`);
