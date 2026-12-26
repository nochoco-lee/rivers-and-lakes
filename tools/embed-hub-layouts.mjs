// data/hub-layouts.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/hub-layouts.json을 fetch해 최신 데이터를 쓰고,
// 단일 HTML 미리보기(fetch 실패)에서는 이 내장 복사본으로 거점을 구성한다.
// 사용: node tools/embed-hub-layouts.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/hub-layouts.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("hub-layouts schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let html = readFileSync(indexPath, "utf8");
const block = `// HUB_LAYOUTS_EMBEDDED_START (tools/embed-hub-layouts.mjs가 data/hub-layouts.json에서 동기화)\nexport const HUB_LAYOUTS_EMBEDDED = ${JSON.stringify(parsed)};\n// HUB_LAYOUTS_EMBEDDED_END`;
if (/\/\/ HUB_LAYOUTS_EMBEDDED_START[\s\S]*?\/\/ HUB_LAYOUTS_EMBEDDED_END/.test(html)) {
  html = html.replace(/\/\/ HUB_LAYOUTS_EMBEDDED_START[\s\S]*?\/\/ HUB_LAYOUTS_EMBEDDED_END/, block);
} else {
  const anchor = "// ---------- 실제 지도 기반 지리 골격";
  if (!html.includes(anchor)) throw new Error("anchor not found in src/game/data.js");
  html = html.replace(anchor, block + "\n\n" + anchor);
}
writeFileSync(indexPath, html);
console.log(`embedded ${parsed.layouts.length} hub layouts into src/game/data.js`);
