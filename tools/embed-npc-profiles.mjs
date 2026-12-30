// data/npc-profiles.json을 src/game/data.js 내장 폴백 복사본에 동기화한다.
// Pages/로컬에서는 게임이 data/npc-profiles.json을 fetch해 쓰고,
// fetch 실패 시 이 내장 복사본으로 소림 NPC 인물 레이어를 구성한다.
// 사용: node tools/embed-npc-profiles.mjs
import { readFileSync, writeFileSync } from "node:fs";
const data = readFileSync(new URL("../data/npc-profiles.json", import.meta.url), "utf8");
const parsed = JSON.parse(data);
if (parsed.schemaVersion !== 1) throw new Error("npc-profiles schemaVersion must be 1");
const indexPath = new URL("../src/game/data.js", import.meta.url);
let src = readFileSync(indexPath, "utf8");
const block = `// NPC_PROFILES_EMBEDDED_START (tools/embed-npc-profiles.mjs가 data/npc-profiles.json에서 동기화)\nexport const NPC_PROFILES_EMBEDDED = ${JSON.stringify(parsed)};\n// NPC_PROFILES_EMBEDDED_END`;
if (!/\/\/ NPC_PROFILES_EMBEDDED_START[\s\S]*?\/\/ NPC_PROFILES_EMBEDDED_END/.test(src))
  throw new Error("NPC_PROFILES_EMBEDDED block not found in src/game/data.js");
src = src.replace(/\/\/ NPC_PROFILES_EMBEDDED_START[\s\S]*?\/\/ NPC_PROFILES_EMBEDDED_END/, block);
writeFileSync(indexPath, src);
console.log(`embedded ${parsed.profiles.length} npc profiles into src/game/data.js`);
