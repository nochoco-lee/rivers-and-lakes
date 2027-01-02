// tests/cottage-polish-3.test.ts — 민가 다듬기 3종 (2027-01-02)
// 1) 외관에서 `민가` 간판과 내부 거주 NPC 이름표 겹침 해소 — 야외 건물(민가·객잔) 거주 NPC
//    이름표는 실내에 들어왔거나 문 앞 문턱까지 바짝 다가갔을 때만 보인다.
// 2) 민가 주인 대화창 부제 — 가까운 거점명("낙양") 대신 "길가 민가" / "길가 객잔".
// 3) 야생동물·전투 토스트 한국어 조사 자동 선택 — "늑대가 덤벼든다!" (이(가)·을(를) 제거).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Core from "../src/core/roadside-inn.ts";
import { matchNpcDialogueTitle, roadsidePlaceLabel } from "../src/game/ui-dialogue.js";
import { comitativeJosa, directionJosa, hasBatchim, objectJosa, subjectJosa, topicJosa } from "../src/game/josa.js";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

// ---------- 게임 미러(roadside-inn.js 코어 미러 구역)를 샌드박스에서 평가 ----------
function loadGameMirror(): any {
  const src = read("src/game/roadside-inn.js");
  const a = src.indexOf("// ---------- 코어 미러");
  const b = src.indexOf("// ---------- 부지 등록");
  assert.ok(a > 0 && b > a, "게임 미러 구역 경계");
  const body = src.slice(a, b).replace(/^export /gm, "");
  const names = [
    "ROADSIDE_INN_SIZE", "ROADSIDE_SHRINE_SIZE", "ROADSIDE_COTTAGE_SIZE",
    "roadsideSiteSize", "roadsideFootprintInside", "ROADSIDE_DOOR_LABEL_RANGE",
    "roadsideResidentLabelVisible", "subjectJosa", "beastRepelLine",
  ];
  return new Function(`${body}\nreturn { ${names.join(", ")} };`)();
}
const Game = loadGameMirror();

// ---------- 1. 야외 거주 NPC 이름표 가시성 규칙 ----------
test("민가 이름표 가시성: 밖(간판 앞·마당·뒤·옆)에서는 숨기고, 실내·문 앞 문턱에서만 보인다", () => {
  const CS = Core.ROADSIDE_COTTAGE_SIZE;
  const R = Core.ROADSIDE_DOOR_LABEL_RANGE;
  assert.ok(R >= 1.2 && R <= 2.4, `문 앞 반경 ${R}m — 문턱에 바짝 다가갔을 때만`);
  // 실내(발자국 안) — 언제나 보인다
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, 0), true);
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0.5, -1.4), true, "민가 주인 자리");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", -1.5, 0.4), true, "민가 아낙 자리");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, CS.d / 2 - 0.4), true, "문턱 안쪽");
  // 문 앞 문턱에 바짝 다가가면 보인다 (문 중심 = (0, d/2))
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, CS.d / 2 + 0.6), true, "문 앞 계단");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, CS.d / 2 + R - 0.01), true, "문 앞 반경 경계 안");
  // 밖 — 간판·현판 앞(마당·울타리 밖)에서는 숨긴다 (간판 위로 이름표가 비치던 자리)
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, CS.d / 2 + R + 0.01), false, "문 앞 반경 경계 밖");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 2.4, 7.7), false, "정면 11.6m 자리(부지 중심 기준)");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, 11.6), false, "정면 11.6m");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", 0, -CS.d / 2 - 0.5), false, "뒤쪽");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", CS.w / 2 + 0.6, 0), false, "옆벽 바깥");
  assert.equal(Core.roadsideResidentLabelVisible("cottage", CS.w / 2 + 0.6, CS.d / 2 + 0.2), false, "문 옆 모서리 바깥");
  // 객잔도 같은 규칙 (주인·점소이·길손 모두 실내)
  const IS = Core.ROADSIDE_INN_SIZE;
  assert.equal(Core.roadsideResidentLabelVisible("inn", -2.4, -3.35), true, "객잔 주인 자리(실내)");
  assert.equal(Core.roadsideResidentLabelVisible("inn", 0, IS.d / 2 + 0.5), true, "객잔 문 앞");
  assert.equal(Core.roadsideResidentLabelVisible("inn", 0, 9), false, "객잔 정면 9m");
  assert.equal(Core.roadsideResidentLabelVisible("inn", 0, -IS.d / 2 - 1), false, "객잔 뒤쪽");
  // 부지가 없으면(일반 거점 NPC 등) 항상 보인다
  assert.equal(Core.roadsideResidentLabelVisible(null, 0, 50), true);
  // 폐사찰은 상주 NPC가 없지만 규칙은 같은 발자국·문 기준으로 동작한다
  assert.equal(Core.roadsideResidentLabelVisible("shrine", 0, 0), true);
  assert.equal(Core.roadsideResidentLabelVisible("shrine", 0, 8), false);
});

test("민가 이름표 가시성: 코어 ↔ 게임 미러 100% 일치 + sim.js 배선", () => {
  assert.equal(Game.ROADSIDE_DOOR_LABEL_RANGE, Core.ROADSIDE_DOOR_LABEL_RANGE);
  for (const kind of ["cottage", "inn", "shrine", null]) {
    for (let dx = -7; dx <= 7; dx += 0.5) for (let dz = -6; dz <= 12; dz += 0.5) {
      assert.equal(Game.roadsideResidentLabelVisible(kind, dx, dz),
        Core.roadsideResidentLabelVisible(kind as any, dx, dz), `${kind} ${dx},${dz}`);
    }
  }
  // sim.js: 이름표 표시 판정이 야외 거주 NPC에 대해 규칙을 거친다
  const sim = read("src/game/sim.js");
  assert.match(sim, /import \{[^}]*roadsideResidentLabelVisible[^}]*\} from "\.\/roadside-inn\.js";/);
  assert.match(sim, /if \(site\) labelOn = roadsideResidentLabelVisible\(site\.kind \|\| "inn",\s*\n\s*p\.pos\.x - site\.x, p\.pos\.z - site\.z\);/);
  assert.match(sim, /n\.mesh\.label\.visible = labelOn;/);
  assert.ok(!/if \(n\.mesh\.label\) n\.mesh\.label\.visible =\s*\n\s*distP < \(n\.job === "story" \? 85 : 38\)/.test(sim),
    "예전 무조건 이름표 표시하던 식 제거");
});

// ---------- 2. 대화창 부제 ----------
test("대화창 부제: 야외 민가·객잔 거주 NPC는 '길가 민가'/'길가 객잔' — 일반 거점 NPC는 도시명 유지", () => {
  const cottage = { id: "roadside_cottage_195_-41_owner", name: "초가 주인 조씨", active: true,
    cottageSiteId: "roadside_cottage_195_-41", roadsideInnId: "roadside_cottage_195_-41", disposition: 20 };
  const second = { id: "roadside_cottage_195_-41_second", name: "초가 아낙 장씨", active: true,
    cottageSiteId: "roadside_cottage_195_-41", roadsideInnId: "roadside_cottage_195_-41" };
  const innOwner = { id: "roadside_inn_12_7_owner", name: "객잔 주인 노대", active: true,
    roadsideInnId: "roadside_inn_12_7", roadsideRole: "owner" };
  const waiter = { id: "roadside_inn_12_7_waiter", name: "점소이 소칠", active: true,
    roadsideInnId: "roadside_inn_12_7", roadsideRole: "waiter" };
  const hubNpc = { id: "luoyang_merchant", name: "조만복", active: true };
  const npcs = [cottage, second, innOwner, waiter, hubNpc];
  // 민가 — 실제 대화창 제목 형식(`${이름}: “${대사}”`)과 지금 거점 이름 "낙양"
  const a = matchNpcDialogueTitle("초가 주인 조씨: “어서 오시오, 고단해 보이시네.”", npcs, { locationName: "낙양" });
  assert.ok(a);
  assert.equal(a!.sub, "길가 민가", "가까운 거점명 대신 부지 라벨");
  assert.ok(!a!.sub.includes("낙양"));
  assert.equal(a!.name, "초가 주인 조씨");
  assert.equal(a!.quote, "“어서 오시오, 고단해 보이시네.”");
  assert.equal(matchNpcDialogueTitle("초가 아낙 장씨: “밤늦게 웬 낯선 이요!”", npcs, { locationName: "낙양" })!.sub, "길가 민가");
  // 성장표가 붙어도 부지 라벨 + 성장표가 함께 남는다
  const g = matchNpcDialogueTitle("초가 주인 조씨 · 범인 초입: “…”", npcs, { locationName: "낙양" });
  assert.equal(g!.sub, "길가 민가 · 범인 초입");
  // 객잔 — 길가 객잔
  assert.equal(matchNpcDialogueTitle("객잔 주인 노대: “어서 오시오.”", npcs, { locationName: "낙양" })!.sub, "길가 객잔");
  assert.equal(matchNpcDialogueTitle("점소이 소칠: “무엇을 드시겠습니까?”", npcs, { locationName: "개봉" })!.sub, "길가 객잔");
  // 일반 거점 NPC — 도시명 부제 100% 유지
  assert.equal(matchNpcDialogueTitle("조만복: “어이쿠, 소협!”", npcs, { locationName: "낙양" })!.sub, "낙양");
  assert.equal(matchNpcDialogueTitle("조만복: “어이쿠, 소협!”", npcs, {})!.sub, "");
  // 부지 라벨 헬퍼 직접 확인
  assert.equal(roadsidePlaceLabel(cottage), "길가 민가");
  assert.equal(roadsidePlaceLabel(innOwner), "길가 객잔");
  assert.equal(roadsidePlaceLabel(hubNpc), "");
  assert.equal(roadsidePlaceLabel(null), "");
  // ui.js(PR #102 보호 파일)는 건드리지 않고 ui-dialogue.js 안에서 끝난다
  const ui = read("src/game/ui.js");
  assert.match(ui, /matchNpcDialogueTitle\(raw, S\.npcs \|\| \[\], \{ locationName: loc \? loc\.name : "" \}\)/);
  const dlg = read("src/game/ui-dialogue.js");
  assert.match(dlg, /const place = roadsidePlaceLabel\(n\) \|\| info\.locationName \|\| "";/);
});

// ---------- 3. 한국어 조사 자동 선택 + 야생동물·전투 토스트 ----------
test("josa.js: 받침 유무로 이/가·을/를·은/는·과/와·으로/로", () => {
  assert.equal(hasBatchim("늑대"), false);
  assert.equal(hasBatchim("곰"), true);
  assert.equal(hasBatchim("승냥이"), false);
  assert.equal(hasBatchim("호랑이"), false);
  assert.equal(hasBatchim("멧돼지"), false);
  assert.equal(hasBatchim("백곰"), true);
  assert.equal(hasBatchim("가죽"), true);
  assert.equal(hasBatchim(""), null);
  assert.equal(hasBatchim("2"), null, "숫자는 판정 불가");
  assert.equal(hasBatchim("wolf"), null, "영문은 판정 불가");
  // 야생동물 12종 — 사용자 예시 그대로 100% 자연스러운 조사
  const expected: Array<[string, string, string]> = [
    ["토끼", "토끼가", "토끼를"], ["사슴", "사슴이", "사슴을"], ["산양", "산양이", "산양을"],
    ["원숭이", "원숭이가", "원숭이를"], ["사막여우", "사막여우가", "사막여우를"], ["순록", "순록이", "순록을"],
    ["멧돼지", "멧돼지가", "멧돼지를"], ["늑대", "늑대가", "늑대를"], ["승냥이", "승냥이가", "승냥이를"],
    ["곰", "곰이", "곰을"], ["호랑이", "호랑이가", "호랑이를"], ["백곰", "백곰이", "백곰을"],
  ];
  for (const [name, subj, obj] of expected) {
    assert.equal(name + subjectJosa(name), subj);
    assert.equal(name + objectJosa(name), obj);
  }
  assert.equal("늑대" + subjectJosa("늑대") + " 덤벼든다!", "늑대가 덤벼든다!");
  assert.equal("호랑이" + subjectJosa("호랑이") + " 덤벼든다!", "호랑이가 덤벼든다!");
  assert.equal("승냥이" + subjectJosa("승냥이") + " 덤벼든다!", "승냥이가 덤벼든다!");
  assert.equal("곰" + subjectJosa("곰") + " 덤벼든다!", "곰이 덤벼든다!");
  assert.equal("멧돼지" + subjectJosa("멧돼지") + " 덤벼든다!", "멧돼지가 덤벼든다!");
  assert.equal("늑대" + objectJosa("늑대") + " 사냥했다!", "늑대를 사냥했다!");
  assert.equal("곰" + objectJosa("곰") + " 사냥했다!", "곰을 사냥했다!");
  assert.equal("호랑이" + objectJosa("호랑이") + " 사냥했다!", "호랑이를 사냥했다!");
  // 나머지 조사
  assert.equal("늑대" + topicJosa("늑대"), "늑대는");
  assert.equal("곰" + topicJosa("곰"), "곰은");
  assert.equal("늑대" + comitativeJosa("늑대"), "늑대와");
  assert.equal("곰" + comitativeJosa("곰"), "곰과");
  assert.equal("서울" + directionJosa("서울"), "서울로", "ㄹ 받침은 '로'");
  assert.equal("집" + directionJosa("집"), "집으로");
  assert.equal("늑대" + directionJosa("늑대"), "늑대로");
});

test("야생동물 토스트: wildlife.js 에 이(가)·을(를) 자동 조사가 붙고 플레이스홀더 0", () => {
  const wl = read("src/game/wildlife.js");
  assert.match(wl, /import \{ objectJosa, subjectJosa \} from "\.\/josa\.js";/);
  assert.match(wl, /toast\(`\$\{a\.def\.icon\} \$\{a\.def\.name\}\$\{objectJosa\(a\.def\.name\)\} 사냥했다! 사체 곁에서 상호작용\(E\)으로 고기·가죽을 얻자`, 3800\);/);
  assert.match(wl, /toast\(`\$\{a\.def\.icon\} \$\{a\.def\.name\}\$\{subjectJosa\(a\.def\.name\)\} 덤벼든다!`, 1800\);/);
  assert.match(wl, /parts\.push\(`\$\{def \? def\.icon \+ def\.name : e\.itemId\} \$\{e\.count\}개`\);/);
  assert.match(wl, /toast\(`🥩 \$\{a\.def\.name\} 사체에서 \$\{parts\.join\(" · "\)\}를 얻었다\. ` \+/);
  assert.ok(!/(이|을|은|과|으로|와)\((가|를|는|와|로)\)/.test(wl), "wildlife.js 조사 플레이스홀더 0");
  // 사체 채집 문구는 '개'로 끝나 목적격 '를'이 항상 맞다
  for (const n of [1, 2, 3]) {
    const parts = [`🥩생고기 ${n}개`, `🦌짐승 가죽 1개`];
    assert.ok((parts.join(" · ") + "를 얻었다").endsWith("1개를 얻었다"));
  }
  // 사냥·덤벼듦 토스트를 실제 종 이름으로 조립해 본다 — "늑대이(가)" 0
  const species = ["토끼", "사슴", "산양", "원숭이", "사막여우", "순록", "멧돼지", "늑대", "승냥이", "곰", "호랑이", "백곰"];
  for (const name of species) {
    for (const line of [`${name}${subjectJosa(name)} 덤벼든다!`, `${name}${objectJosa(name)} 사냥했다!`]) {
      assert.ok(!/\(|\)/.test(line), line);
      assert.ok(!/(이이|가가|을을|를를)/.test(line), `이중 조사 없음: ${line}`);
      assert.ok(!line.includes("이(가)") && !line.includes("을(를)"), line);
    }
  }
});

test("전투 토스트: 처치·제압·압송·정신차림·추격자·전리품·서열전에도 자동 조사 (플레이스홀더 0)", () => {
  const checks: Array<[string, RegExp[]]> = [
    ["src/game/actions.js", [
      /\$\{n\.name\}\$\{topicJosa\(n\.name\)\} 이미 토벌한 상대다/,
      /\$\{n\.name\}\$\{objectJosa\(n\.name\)\} 붙잡았다/,
      /\$\{n\.name\}\$\{objectJosa\(n\.name\)\} 제압했다! 악당 토벌이라/,
      /\$\{n\.name\}\$\{subjectJosa\(n\.name\)\} 행동불능 상태로 쓰러졌다/,
      /정파 토벌대 \$\{n\.name\}\$\{objectJosa\(n\.name\)\} 쓰러뜨렸다/,
      /\$\{item\.name\}\$\{subjectJosa\(item\.name\)\} \$\{n\.name\}에게 꽂혔다/,
      /악당 \$\{n\.name\}\$\{objectJosa\(n\.name\)\} 처치했다/,
      /\$\{n\.name\}\$\{objectJosa\(n\.name\)\} 확인 사살했다/,
    ]],
    ["src/game/sim.js", [
      /\$\{n\.name\}\$\{topicJosa\(n\.name\)\} 관아로 압송됐다/,
      /\$\{n\.name\}\$\{subjectJosa\(n\.name\)\} 정신을 차렸다/,
      /\$\{a\.name\}\$\{subjectJosa\(a\.name\)\} \$\{threat\.name\}\$\{objectJosa\(threat\.name\)\} 제압했다!/,
    ]],
    ["src/game/hostility.js", [/\$\{elder\.name\}\$\{subjectJosa\(elder\.name\)\} 나타났다!/]],
    ["src/game/witness-reaction.js", [/\$\{victim\.name\}\$\{subjectJosa\(victim\.name\)\} 쓰러지자/]],
    ["src/game/loot.js", [/\$\{n\.name\}\$\{subjectJosa\(n\.name\)\} \$\{dropped\}\$\{objectJosa\(dropped\)\} 떨어뜨렸다/]],
    ["src/game/crime.js", [
      /\$\{profile\.title\}\$\{subjectJosa\(profile\.title\)\} 나타났다!/,
      /\$\{profile\.title\}\$\{subjectJosa\(profile\.title\)\} 멀리서 지켜보다 물러났다/,
    ]],
    ["src/game/magyo.js", [
      /\$\{npc\?\.name \?\? ""\}\$\{subjectJosa\(npc\?\.name \?\? ""\)\} 자리를 차지한다/,
      /\$\{npc\?\.name \?\? ""\}\$\{subjectJosa\(npc\?\.name \?\? ""\)\} 검을 거둔다/,
      /\$\{npc\.name\}\$\{subjectJosa\(npc\.name\)\} 내 서열/,
      /\$\{rung\.name\}\$\{subjectJosa\(rung\.name\)\} `/,
    ]],
    ["src/game/river.js", [/\$\{target\.name\}\$\{subjectJosa\(target\.name\)\} 선원의 노에 맞아 쓰러졌다!/]],
  ];
  for (const [file, regs] of checks) {
    const src = read(file);
    assert.match(src, /from "\.\/josa\.js";/, `${file}: josa 헬퍼 import`);
    for (const re of regs) assert.match(src, re, `${file}: ${re}`);
    // 전투 토스트 문구에 조사 플레이스홀더 0 — 전투와 무관한 기존 문구(수배 전단·소지품·절도·말)만 남는다
    const nonCombat: Record<string, RegExp[]> = {
      "actions.js": [/자취를 감췄다/, /소지품에 없다/, /자라고 있다/],
      "loot.js": [/주웠지만/, /슬쩍 주웠다/],
      "river.js": [/나루터 마구간에 맡겼다/],
    };
    const base = file.split("/").pop()!;
    for (const line of src.split("\n")) {
      if (!/(이|을|은|과|으로|와)\((가|를|는|와|로)\)/.test(line)) continue;
      assert.ok((nonCombat[base] || []).some((re) => re.test(line)), `${file}: 전투 아닌 잔여만 — ${line.trim().slice(0, 90)}`);
    }
    if (!nonCombat[base]) assert.ok(!/(이|을|은|과|으로|와)\((가|를|는|와|로)\)/.test(src), `${file}: 플레이스홀더 0`);
  }
  // 처치 문구 실제 조립 예시 — "늑대이(가)"·"악당 김을(를)" 0
  const names: Array<[string, string, string]> = [
    ["산적 두목", "산적 두목이", "산적 두목을"], ["혈수도", "혈수도가", "혈수도를"],
    ["적안귀", "적안귀가", "적안귀를"], ["곰탱이", "곰탱이가", "곰탱이를"],
    ["초가 주인 조씨", "초가 주인 조씨가", "초가 주인 조씨를"],
  ];
  for (const [name, subj, obj] of names) {
    assert.equal(name + subjectJosa(name), subj);
    assert.equal(name + objectJosa(name), obj);
    const line = `☠ 악당 ${name}${objectJosa(name)} 처치했다`;
    assert.ok(!/\(|\)/.test(line), line);
  }
});
