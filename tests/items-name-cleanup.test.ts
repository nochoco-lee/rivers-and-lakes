// tests/items-name-cleanup.test.ts — data/items.json 이름 끝 단위어 제거 검증
// 아이템 이름 끝에 붙던 "… 한 개 / 한 병 / 한 필" 같은 단위어를 떼고,
// 이름이 서로 겹치지 않으며 id 는 그대로인지 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const itemsFile = JSON.parse(
  readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));

test("items.json 이름 끝 단위어 잔존 0 · 중복 이름 0 · id 유지", () => {
  const items = itemsFile.items as { id: string; name: string }[];
  assert.ok(items.length >= 281, `아이템 ${items.length}종`);
  // " 한 <단위어>" 형태의 이름 끝 단위어가 하나도 남지 않는다
  const withUnit = items.filter((it) => /\s한\s+\S+$/.test(it.name));
  assert.deepEqual(withUnit.map((it) => `${it.id}:${it.name}`), [], "단위어 잔존 0");
  // 이름은 비어 있지 않고 앞뒤 공백이 없으며 서로 겹치지 않는다
  for (const it of items) {
    assert.ok(it.name.length > 0 && it.name === it.name.trim(), `${it.id} 이름 정리`);
  }
  const names = items.map((it) => it.name);
  const dupNames = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  assert.deepEqual(dupNames, [], "중복 이름 0");
  // id 는 고유하고 그대로 유지된다
  const ids = items.map((it) => it.id);
  assert.equal(new Set(ids).size, ids.length, "id 중복 0");
  assert.ok(ids.includes("dongpo_pork") && ids.includes("gongcheong_stone_milk"), "대표 id 유지");
});
