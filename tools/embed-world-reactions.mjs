// tools/embed-world-reactions.mjs — data/world-reactions.json → src/game/world-reactions-data.js 내장 사본 동기화
// 사용: node tools/embed-world-reactions.mjs
// (data.js 는 정확한 바이트 수 테스트가 있어 건드리지 않는다 — 별도 모듈로 둔다.)
import { readFileSync, writeFileSync } from "node:fs";

const parsed = JSON.parse(readFileSync("data/world-reactions.json", "utf8"));
if (!parsed || parsed.schemaVersion !== 1 || !parsed.categories)
  throw new Error("world-reactions.json 형식이 다르다 (schemaVersion 1 · categories)");
const file = `// world-reactions-data.js — data/world-reactions.json 내장 사본 (tools/embed-world-reactions.mjs가 동기화)
// 강호 반응 대사 풀 10카테고리: bounty_rumor·fight_crowd·spar_watch·murder_flee·martial_awe(4진영)·
// jeongpa_warn·jeongpa_intervene·sapa_swarm·sapa_flee·sapa_boss_return.
// 런타임은 fetch(data/world-reactions.json) 성공 시 그 파일을, 실패 시 이 사본을 쓴다.
export const WORLD_REACTIONS_EMBEDDED = ${JSON.stringify(parsed, null, 1)};
`;
writeFileSync("src/game/world-reactions-data.js", file);
const cats = parsed.categories;
const count = Object.values(cats).reduce((n, v) => n + (Array.isArray(v) ? v.length : Object.values(v).reduce((m, a) => m + a.length, 0)), 0);
console.log(`embedded world reactions (${Object.keys(cats).length} categories, ${count} lines) into src/game/world-reactions-data.js`);
