// data/unique-npc-profiles.json을 게임 내장 미러(src/game/npc-profiles.js)와
// 코어 미러(src/core/unique-npc-profiles.ts)에 동기화한다. 원본은 데이터 파일이다.
// 사용: node tools/embed-unique-npc-profiles.mjs
import { readFileSync, writeFileSync } from "node:fs";
const parsed = JSON.parse(readFileSync(new URL("../data/unique-npc-profiles.json", import.meta.url), "utf8"));
if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.profiles)) throw new Error("unique profiles schema");
const gamePath = new URL("../src/game/npc-profiles.js", import.meta.url);
let game = readFileSync(gamePath, "utf8");
const block = `// UNIQUE_NPC_PROFILES_EMBEDDED_START (tools/embed-unique-npc-profiles.mjs가 data/unique-npc-profiles.json에서 동기화)\nexport const UNIQUE_NPC_PROFILES_EMBEDDED = ${JSON.stringify(parsed)};\n// UNIQUE_NPC_PROFILES_EMBEDDED_END`;
if (!/\/\/ UNIQUE_NPC_PROFILES_EMBEDDED_START[\s\S]*?\/\/ UNIQUE_NPC_PROFILES_EMBEDDED_END/.test(game))
  throw new Error("UNIQUE_NPC_PROFILES_EMBEDDED block not found");
game = game.replace(/\/\/ UNIQUE_NPC_PROFILES_EMBEDDED_START[\s\S]*?\/\/ UNIQUE_NPC_PROFILES_EMBEDDED_END/, block);
writeFileSync(gamePath, game);
const core = `// unique-npc-profiles.ts — 고유 인물 9명 프로필 코어 미러 (원본: data/unique-npc-profiles.json)\n// tools/embed-unique-npc-profiles.mjs가 생성한다. 직접 고치지 말고 데이터 파일을 고쳐 다시 생성하라.\nexport interface UniqueNpcProfile {\n  id: string; name: string; epithet?: string; title: string;\n  gender: "m" | "f"; age: number; origin: string;\n  stats: { martial: number; innerQi: number; lightness: number; medicine: number; grit: number };\n  personality: string; background: string;\n  relations: Array<{ targetId: string; type: string; note: string }>;\n}\nexport const UNIQUE_NPC_PROFILES: UniqueNpcProfile[] = ${JSON.stringify(parsed.profiles, null, 2)};\nexport const uniqueNpcProfile = (id: string): UniqueNpcProfile | null =>\n  UNIQUE_NPC_PROFILES.find((p) => p.id === id) ?? null;\nexport const uniqueDisplayName = (id: string): string => {\n  const p = uniqueNpcProfile(id);\n  if (!p) return id;\n  const epi = p.epithet ? p.epithet.replace(/\\(.+\\)$/, "") : "";\n  return epi && !p.name.includes(epi) ? epi + " " + p.name : p.name;\n};\n`;
writeFileSync(new URL("../src/core/unique-npc-profiles.ts", import.meta.url), core);
console.log(`embedded ${parsed.profiles.length} unique profiles`);
