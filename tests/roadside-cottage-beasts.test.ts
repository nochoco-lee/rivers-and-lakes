// tests/roadside-cottage-beasts.test.ts — 로드맵 22절: 야외 피난처 생태계
// (시골 민가 4성향 · 폐사찰 희귀화 · 맹수 추격 중단 차별화, 2027-01-02 사용자 확정)
// 1) 야외 건물 비율: 민가 3.8% > 객잔 1.7% > 폐사찰 0.5% (합 6.0%) — roll 균등 표본 + 실제 타일 10,000+ 표본
// 2) 민가 성향 분포: 인심 65% > 문전박대 22% > 위장 도적 11% > 은둔 고수 2% (결정적)
// 3) 맹수 추격 중단: 민가·객잔은 외곽 안전 반경만으로, 폐사찰은 지붕 아래 실내에만
// 4) 코어 ↔ 게임 미러 패리티 + 배선(민가 건축·상호작용·맹수 회피)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as Core from "../src/core/roadside-inn.ts";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");

// ---------- 게임 미러(roadside-inn.js 코어 미러 구역)를 샌드박스에서 평가 ----------
// roadside-inn.js 는 THREE·DOM 모듈을 끌어오므로, 순수 규칙 미러 구역(코어 미러 ~ 부지 등록 앞)만
// 잘라 new Function 으로 평가해 코어와 값을 맞춘다.
function loadGameMirror(): any {
  const src = read("src/game/roadside-inn.js");
  const a = src.indexOf("// ---------- 코어 미러");
  const b = src.indexOf("// ---------- 부지 등록");
  assert.ok(a > 0 && b > a, "게임 미러 구역 경계");
  const body = src.slice(a, b).replace(/^export /gm, "");
  const names = [
    "ROADSIDE_INN_SIZE", "ROADSIDE_SHRINE_SIZE", "ROADSIDE_COTTAGE_SIZE",
    "ROADSIDE_INN_SAFE_RADIUS", "ROADSIDE_SITE_RATES", "ROADSIDE_SITE_TOTAL_RATE",
    "ROADSIDE_SITE_CUTS", "ROADSIDE_INN_PRICES", "MEDITATION_ROOM_MIN",
    "MEDITATION_ROOM_XP", "SEATED_MEAL_MIN", "roadsideSiteKind", "roadsideSiteId",
    "roadsideInnId", "roadsideSiteSize", "COTTAGE_DISPOSITION_RATES",
    "cottageDisposition", "COTTAGE_GREETINGS", "COTTAGE_SPOTS", "cottageSiteName",
    "cottageResidents", "COTTAGE_KIND_MEAL", "COTTAGE_KIND_REST", "COTTAGE_WARY_PAY",
    "COTTAGE_WARY_STANDING", "COTTAGE_HERMIT_XP", "COTTAGE_HERMIT_PILL",
    "cottageBanditStash", "COTTAGE_BANDIT_DRAIN", "COTTAGE_SENSE",
    "cottageSensesBandit", "BEAST_SHELTER_MARGIN", "BEAST_REFUGE_CALM_SEC",
    "BEAST_REFUGE_TOAST_CD", "roadsideFootprintInside", "beastShelterOuterRadius",
    "beastShelteredAt", "beastRefugeRepels", "subjectJosa", "beastRepelLine",
  ];
  return new Function(`${body}\nreturn { ${names.join(", ")} };`)();
}
const Game = loadGameMirror();

// ---------- 1. 야외 건물 생성 비율 ----------
test("야외 건물 비율: 민가 3.8% > 객잔 1.7% > 폐사찰 0.5% (합 6.0%) — roll 경계·균등 표본", () => {
  assert.deepEqual(Core.ROADSIDE_SITE_RATES, { cottage: 0.038, inn: 0.017, shrine: 0.005 });
  assert.equal(Core.ROADSIDE_SITE_TOTAL_RATE, 0.06);
  assert.ok(Core.ROADSIDE_SITE_RATES.cottage > Core.ROADSIDE_SITE_RATES.inn);
  assert.ok(Core.ROADSIDE_SITE_RATES.inn > Core.ROADSIDE_SITE_RATES.shrine);
  const sum = Core.ROADSIDE_SITE_RATES.cottage + Core.ROADSIDE_SITE_RATES.inn +
    Core.ROADSIDE_SITE_RATES.shrine;
  assert.ok(Math.abs(sum - 0.06) < 1e-12, `합 6.0% (${sum}) 유지 — 야외 건물 밀도 불변`);
  // 경계값: 0.038 민가 → 0.055 객잔 → 0.060 폐사찰 → 그 이상 없음
  assert.equal(Core.roadsideSiteKind(0, "plain", false), "cottage");
  assert.equal(Core.roadsideSiteKind(0.0379, "plain", false), "cottage");
  assert.equal(Core.roadsideSiteKind(0.038, "plain", false), "inn");
  assert.equal(Core.roadsideSiteKind(0.0549, "plain", false), "inn");
  assert.equal(Core.roadsideSiteKind(0.055, "plain", false), "shrine");
  assert.equal(Core.roadsideSiteKind(0.0599, "plain", false), "shrine");
  assert.equal(Core.roadsideSiteKind(0.06, "plain", false), null);
  assert.equal(Core.roadsideSiteKind(0.02, "plain", true), null, "거점 근처 없음");
  assert.equal(Core.roadsideSiteKind(0.02, "desert", false), null, "사막 없음");
  assert.equal(Core.roadsideSiteKind(0.02, "snow", false), null, "설원 없음");
  // 롤 [0,1) 균등 100,000 표본 실측 — 정확히 3.8 / 1.7 / 0.5 %
  const n = 100000, c: any = { cottage: 0, inn: 0, shrine: 0, none: 0 };
  for (let i = 0; i < n; i++) {
    const k = Core.roadsideSiteKind((i + 0.5) / n, "plain", false);
    c[k === null ? "none" : k]++;
  }
  assert.ok(Math.abs(c.cottage / n - 0.038) < 0.0005, `민가 ${(c.cottage / n * 100).toFixed(3)}%`);
  assert.ok(Math.abs(c.inn / n - 0.017) < 0.0005, `객잔 ${(c.inn / n * 100).toFixed(3)}%`);
  assert.ok(Math.abs(c.shrine / n - 0.005) < 0.0005, `폐사찰 ${(c.shrine / n * 100).toFixed(3)}%`);
  assert.ok(Math.abs(c.none / n - 0.94) < 0.001, `빈 터 ${(c.none / n * 100).toFixed(3)}%`);
});

// ---------- 2. 민가 성향 4종 분포 ----------
test("민가 성향: 인심 65% > 문전박대 22% > 위장 도적 11% > 은둔 고수 2% — 결정적 해시 실측", () => {
  assert.deepEqual(Core.COTTAGE_DISPOSITION_RATES.map((d: any) => [d.id, d.pct]),
    [["kind", 65], ["wary", 22], ["bandit", 11], ["hermit", 2]]);
  assert.equal(Core.COTTAGE_DISPOSITION_RATES.reduce((a: number, d: any) => a + d.pct, 0), 100);
  // 같은 민가는 언제나 같은 성향
  const id = Core.roadsideSiteId("cottage", 12, -7);
  assert.equal(Core.cottageDisposition(id), Core.cottageDisposition(id));
  // 부지 id 100,000 표본 실측 (결정적 해시 균등성)
  const n = 100000, c: any = { kind: 0, wary: 0, bandit: 0, hermit: 0 };
  let k = 0;
  outer: for (let cx = -250; cx < 250; cx++) for (let cz = -250; cz < 250; cz++) {
    c[Core.cottageDisposition(Core.roadsideSiteId("cottage", cx, cz))]++;
    if (++k >= n) break outer;
  }
  const pct = (v: number) => v / n * 100;
  assert.ok(Math.abs(pct(c.kind) - 65) < 0.8, `인심 ${pct(c.kind).toFixed(2)}%`);
  assert.ok(Math.abs(pct(c.wary) - 22) < 0.6, `문전박대 ${pct(c.wary).toFixed(2)}%`);
  assert.ok(Math.abs(pct(c.bandit) - 11) < 0.5, `위장 도적 ${pct(c.bandit).toFixed(2)}%`);
  assert.ok(Math.abs(pct(c.hermit) - 2) < 0.35, `은둔 고수 ${pct(c.hermit).toFixed(2)}%`);
  assert.ok(c.kind > c.wary && c.wary > c.bandit && c.bandit > c.hermit, "인심 > 문전박대 > 위장 도적 > 은둔 고수");
  // 첫 인사말은 사용자 확정 원문
  assert.equal(Core.COTTAGE_GREETINGS.kind, "어서 오시오, 고단해 보이시네.");
  assert.equal(Core.COTTAGE_GREETINGS.wary, "밤늦게 웬 낯선 이요! 비키시오!");
  assert.ok(Core.COTTAGE_GREETINGS.bandit.includes("국 한 그릇"));
  assert.ok(Core.COTTAGE_GREETINGS.hermit.includes("차"));
});

test("민가 거주자: 1~2명·결정적·이름표에 성향 스포일러 없음 · 위장 도적은 무리(2명)", () => {
  const spoiler = /인심|문전박대|도적|고수|은둔|위장|기연|배신|친절|경계/;
  let sawOne = false, sawTwo = false;
  for (let i = 0; i < 400; i++) {
    const id = Core.roadsideSiteId("cottage", i * 7 - 120, i * 3 - 40);
    const res = Core.cottageResidents(id);
    assert.ok(res.length >= 1 && res.length <= 2, `거주자 ${res.length}명`);
    if (res.length === 1) sawOne = true; else sawTwo = true;
    assert.deepEqual(Core.cottageResidents(id), res, "결정적");
    if (Core.cottageDisposition(id) === "bandit")
      assert.equal(res.length, 2, "위장 도적은 무리 — 항상 2명");
    for (const r of res) {
      assert.ok(!spoiler.test(r.name), `이름표 스포일러 없음: ${r.name}`);
      assert.ok(r.name.startsWith("초가 "), `중립 이름 ${r.name}`);
      assert.equal(r.job, "farmer", "상점·시설 게이트가 열리지 않는 직업");
      // 실내 발자국 안, 가구(낮은 탁자 w/4,0.2 · 침상 ±(w/2-1))와 겹치지 않는다
      const W = Core.ROADSIDE_COTTAGE_SIZE.w, D = Core.ROADSIDE_COTTAGE_SIZE.d;
      for (const sp of [r.spot, r.rest]) {
        assert.ok(Math.abs(sp.x) < W / 2 - 0.7 && Math.abs(sp.z) < D / 2 - 0.6, `실내 자리 ${sp.x},${sp.z}`);
        const tableClear = Math.max(Math.abs(sp.x - W / 4) - 0.65 - 0.45, Math.abs(sp.z - 0.2) - 0.425 - 0.45);
        assert.ok(tableClear > 0, `탁자와 여유 ${sp.x},${sp.z}`);
        for (const bz of [-D / 2 + 1.6, D / 2 - 1.55])
          assert.ok(Math.abs(sp.x - (W / 2 - 1.0)) - 0.525 - 0.45 > 0 || Math.abs(sp.z - bz) - 1.05 - 0.45 > 0,
            `침상과 여유 ${sp.x},${sp.z}`);
      }
    }
  }
  assert.ok(sawOne && sawTwo, "1명·2명 민가 모두 존재");
  // 부지 이름도 성향을 알리지 않는다
  const nm = Core.cottageSiteName(Core.roadsideSiteId("cottage", 3, 4));
  assert.ok(!spoiler.test(nm) && nm.endsWith("씨네 초가"), nm);
});

// ---------- 3. 실제 타일 10,000+ 표본 (wild-terrain siteAtWorldChunk) ----------
test("타일 10,000+ 표본 실측: 민가 최다 > 객잔 중간 > 폐사찰 희귀 · 실제 민가 성향 분포", async () => {
  const originalDocument = (globalThis as any).document;
  const originalFetch = globalThis.fetch;
  (globalThis as any).document = { baseURI: "http://localhost/" };
  globalThis.fetch = (async () => ({ ok: false })) as any;
  const terrain = await import("../src/game/wild-terrain.js");
  if (originalDocument === undefined) delete (globalThis as any).document;
  else (globalThis as any).document = originalDocument;
  globalThis.fetch = originalFetch;

  const counts: any = { cottage: 0, inn: 0, shrine: 0 };
  const cottageIds: string[] = [];
  let sampled = 0;
  const sizeMismatch: string[] = [];
  for (let cx = -200; cx <= 200; cx++) for (let cz = -120; cz <= 120; cz++) {
    if (((cx % 3) + 3) % 3 !== 0 || ((cz % 3) + 3) % 3 !== 0) continue;
    sampled++;
    const s: any = terrain.siteAtWorldChunk(cx, cz);
    if (!s) continue;
    counts[s.kind]++;
    // 타일 판정 치수 = 코어 치수 (반폭·반깊이 미러)
    const sz = Core.roadsideSiteSize(s.kind);
    if (Math.abs(s.hw - sz.w / 2) > 1e-9 || Math.abs(s.hd - sz.d / 2) > 1e-9)
      sizeMismatch.push(`${s.kind}@${cx},${cz} ${s.hw}x${s.hd}`);
    if (s.kind === "cottage") cottageIds.push(Core.roadsideSiteId("cottage", cx, cz));
  }
  assert.ok(sampled >= 10000, `표본 타일 ${sampled}개 (>= 10,000)`);
  assert.deepEqual(sizeMismatch, [], "부지 치수 코어 미러");
  const pct = (v: number) => v / sampled * 100;
  // 순서: 민가 최다 > 객잔 > 폐사찰 희귀
  assert.ok(counts.cottage > counts.inn && counts.inn > counts.shrine,
    `민가 ${counts.cottage} > 객잔 ${counts.inn} > 폐사찰 ${counts.shrine}`);
  assert.ok(counts.cottage >= 200, `민가 ${counts.cottage}곳`);
  assert.ok(counts.inn >= 90, `객잔 ${counts.inn}곳`);
  assert.ok(counts.shrine >= 20, `폐사찰 ${counts.shrine}곳`);
  // 비율: 명목 3.8 : 1.7 : 0.5 (민가/객잔 ≈ 2.2, 객잔/폐사찰 ≈ 3.4) — 제외 조건 뒤에도 순서·배율 유지
  const cOverI = counts.cottage / counts.inn, iOverS = counts.inn / counts.shrine;
  assert.ok(cOverI > 1.7 && cOverI < 2.9, `민가/객잔 ${cOverI.toFixed(2)} (명목 2.24)`);
  assert.ok(iOverS > 2.3 && iOverS < 5.0, `객잔/폐사찰 ${iOverS.toFixed(2)} (명목 3.4)`);
  // 실제 타일 점유율: 제외(거점 근처·물가·경사·관도) 뒤에도 민가가 객잔을 앞선다
  assert.ok(pct(counts.cottage) > 2.0 && pct(counts.cottage) < 3.8, `민가 ${pct(counts.cottage).toFixed(3)}%`);
  assert.ok(pct(counts.inn) > 0.9 && pct(counts.inn) < 1.7, `객잔 ${pct(counts.inn).toFixed(3)}%`);
  assert.ok(pct(counts.shrine) < 0.5, `폐사찰 ${pct(counts.shrine).toFixed(3)}%`);
  console.log(`  [실측] 타일 ${sampled}개 → 민가 ${counts.cottage}(${pct(counts.cottage).toFixed(3)}%) · ` +
    `객잔 ${counts.inn}(${pct(counts.inn).toFixed(3)}%) · 폐사찰 ${counts.shrine}(${pct(counts.shrine).toFixed(3)}%)`);
  // 실제로 태어난 민가들의 성향 분포 (명목 65/22/11/2)
  const disp: any = { kind: 0, wary: 0, bandit: 0, hermit: 0 };
  for (const id of cottageIds) disp[Core.cottageDisposition(id)]++;
  const dp = (k: string) => disp[k] / cottageIds.length * 100;
  assert.ok(disp.kind > disp.wary && disp.wary > disp.bandit && disp.bandit > disp.hermit,
    `성향 분포 ${JSON.stringify(disp)}`);
  assert.ok(dp("kind") > 55 && dp("kind") < 75, `인심 ${dp("kind").toFixed(1)}%`);
  assert.ok(dp("hermit") < 6, `은둔 고수 ${dp("hermit").toFixed(1)}%`);
  console.log(`  [실측] 민가 ${cottageIds.length}곳 성향 → 인심 ${dp("kind").toFixed(1)}% · 문전박대 ${dp("wary").toFixed(1)}% · ` +
    `위장 도적 ${dp("bandit").toFixed(1)}% · 은둔 고수 ${dp("hermit").toFixed(1)}%`);
});

// ---------- 4. 맹수 추격 중단 차별화 ----------
test("맹수 추격 중단: 민가·객잔은 외곽 안전 반경(반지름+11m), 폐사찰은 지붕 아래 실내에만", () => {
  const R_COTTAGE = Core.beastShelterOuterRadius("cottage");
  const R_INN = Core.beastShelterOuterRadius("inn");
  assert.equal(Core.beastShelterOuterRadius("shrine"), 0, "폐사찰은 외곽 안전 반경 없음");
  const CS = Core.ROADSIDE_COTTAGE_SIZE;
  assert.ok(Math.abs(R_COTTAGE - (Math.hypot(CS.w / 2, CS.d / 2) + 11)) < 0.01, `민가 외곽 ${R_COTTAGE}m`);
  assert.ok(Math.abs(R_INN - (Math.hypot(11 / 2, 8 / 2) + 11)) < 0.01, `객잔 외곽 ${R_INN}m`);
  assert.ok(R_COTTAGE >= 14 && R_COTTAGE <= 17 && R_INN >= 16 && R_INN <= 19);
  // 민가: 외곽 안전 반경 안이면 문 밖(울타리·마당)이어도 맹수가 물러난다
  assert.equal(Core.beastShelteredAt("cottage", 8, false), true);
  assert.equal(Core.beastShelteredAt("cottage", R_COTTAGE - 0.01, false), true);
  assert.equal(Core.beastShelteredAt("cottage", R_COTTAGE + 0.01, false), false);
  // 객잔: 같은 규칙
  assert.equal(Core.beastShelteredAt("inn", 12, false), true);
  assert.equal(Core.beastShelteredAt("inn", R_INN + 0.01, false), false);
  // 폐사찰: 근처(외곽)만 가서는 절대 물러나지 않는다 — 문 앞·마당(발자국 밖)은 계속 추격
  for (const d of [4.6, 6, 10, 14, 25]) assert.equal(Core.beastShelteredAt("shrine", d, false), false,
    `폐사찰 외곽 ${d}m — 계속 추격`);
  // 폐사찰 실내(지붕 아래)에 들어가야 비로소 포기
  assert.equal(Core.beastShelteredAt("shrine", 4.6, true), true);
  assert.equal(Core.beastShelteredAt("shrine", 2, true), true);
  // 발자국 안 판정: 벽 두께 0.35m 안쪽
  assert.equal(Core.roadsideFootprintInside("shrine", 0, 0), true);
  assert.equal(Core.roadsideFootprintInside("shrine", 8.5 / 2 - 0.36, 0), true);
  assert.equal(Core.roadsideFootprintInside("shrine", 8.5 / 2 - 0.3, 0), false, "문턱·벽 밖");
  assert.equal(Core.roadsideFootprintInside("cottage", 0, CS.d / 2 - 0.3), false);
  // 도망 짐승은 애초에 추격하지 않으므로 피난처 회피 대상이 아니다
  assert.equal(Core.beastRefugeRepels("cottage", 5, false, "flee"), false);
  assert.equal(Core.beastRefugeRepels("cottage", 5, false, "pack"), true);
  assert.equal(Core.beastRefugeRepels("shrine", 5, false, "counter"), false);
  assert.equal(Core.beastRefugeRepels("shrine", 5, true, "counter"), true);
  // 토스트 문구 (사용자 예시 그대로) + 한국어 조사
  assert.equal(Core.beastRepelLine("cottage", "승냥이"), "🏠 민가 불빛에 승냥이가 물러났습니다.");
  assert.equal(Core.beastRepelLine("inn", "늑대"), "🏮 객잔 불빛에 늑대가 물러났습니다.");
  assert.equal(Core.beastRepelLine("inn", "곰"), "🏮 객잔 불빛에 곰이 물러났습니다.");
  assert.ok(Core.beastRepelLine("shrine", "호랑이")!.includes("폐사찰") &&
    Core.beastRepelLine("shrine", "호랑이")!.includes("문 밖에서 물러났습니다"));
  assert.equal(Core.beastRepelLine(null, "승냥이"), null);
  assert.equal(Core.subjectJosa("호랑이"), "가");
  assert.equal(Core.subjectJosa("백곰"), "이");
  // 쿨다운·물러남 시간 상수
  assert.ok(Core.BEAST_REFUGE_CALM_SEC >= 3 && Core.BEAST_REFUGE_TOAST_CD >= 8);
});

// ---------- 5. 코어 ↔ 게임 미러 패리티 ----------
test("코어 ↔ 게임 미러 패리티: 비율·성향·거주자·맹수 판정·문구가 모든 표본에서 같다", () => {
  for (const k of ["ROADSIDE_INN_SIZE", "ROADSIDE_SHRINE_SIZE", "ROADSIDE_COTTAGE_SIZE",
    "ROADSIDE_SITE_RATES", "ROADSIDE_SITE_TOTAL_RATE", "ROADSIDE_SITE_CUTS",
    "COTTAGE_DISPOSITION_RATES", "COTTAGE_GREETINGS", "COTTAGE_SPOTS",
    "COTTAGE_KIND_MEAL", "COTTAGE_KIND_REST", "COTTAGE_WARY_PAY", "COTTAGE_WARY_STANDING",
    "COTTAGE_HERMIT_XP", "COTTAGE_HERMIT_PILL", "COTTAGE_BANDIT_DRAIN", "COTTAGE_SENSE",
    "BEAST_SHELTER_MARGIN", "BEAST_REFUGE_CALM_SEC", "BEAST_REFUGE_TOAST_CD"]) {
    assert.deepEqual((Game as any)[k], (Core as any)[k], `상수 ${k}`);
  }
  for (let i = 0; i <= 1000; i++) {
    const roll = i / 1000 * 0.1;
    for (const [terrain, nearHub] of [["plain", false], ["mountain", false], ["desert", false], ["snow", false], ["plain", true]]) {
      assert.equal(Game.roadsideSiteKind(roll, terrain, nearHub), Core.roadsideSiteKind(roll, terrain, nearHub),
        `siteKind(${roll},${terrain},${nearHub})`);
    }
  }
  for (let i = 0; i < 600; i++) {
    const cx = i * 13 - 500, cz = i * 29 - 700;
    for (const kind of ["cottage", "inn", "shrine"] as const) {
      const id = Core.roadsideSiteId(kind, cx, cz);
      assert.equal(Game.roadsideSiteId(kind, cx, cz), id);
      assert.equal(Game.cottageDisposition(id), Core.cottageDisposition(id), `disposition ${id}`);
      assert.equal(Game.cottageSiteName(id), Core.cottageSiteName(id));
      assert.deepEqual(Game.cottageResidents(id), Core.cottageResidents(id), `residents ${id}`);
      assert.equal(Game.cottageBanditStash(id), Core.cottageBanditStash(id));
      assert.equal(Game.beastShelterOuterRadius(kind), Core.beastShelterOuterRadius(kind));
      assert.equal(Game.beastRepelLine(kind, "승냥이"), Core.beastRepelLine(kind, "승냥이"));
    }
    assert.equal(Game.roadsideSiteSize("cottage").w, Core.ROADSIDE_COTTAGE_SIZE.w);
  }
  for (const kind of [null, "cottage", "inn", "shrine"]) {
    for (let dist = 0; dist <= 30; dist += 0.25) for (const inside of [false, true]) {
      for (const behavior of ["flee", "counter", "pack"]) {
        assert.equal(Game.beastShelteredAt(kind, dist, inside), Core.beastShelteredAt(kind, dist, inside),
          `sheltered ${kind} ${dist} ${inside}`);
        assert.equal(Game.beastRefugeRepels(kind, dist, inside, behavior),
          Core.beastRefugeRepels(kind, dist, inside, behavior), `repels ${kind} ${dist} ${inside} ${behavior}`);
      }
    }
    for (const dx of [-6, -3, 0, 2.9, 3.3, 5.4, 8]) for (const dz of [-4, -2.4, 0, 2.6, 3.4]) {
      assert.equal(Game.roadsideFootprintInside(kind, dx, dz), Core.roadsideFootprintInside(kind, dx, dz),
        `inside ${kind} ${dx},${dz}`);
    }
  }
  for (const name of ["승냥이", "늑대", "호랑이", "곰", "백곰", "멧돼지"]) {
    assert.equal(Game.subjectJosa(name), Core.subjectJosa(name));
    for (const kind of ["cottage", "inn", "shrine", null]) {
      assert.equal(Game.beastRepelLine(kind, name), Core.beastRepelLine(kind, name));
    }
  }
  for (const s of [
    { energyFrac: 0.9, innerQi: 0, standing: 0 }, { energyFrac: 0.2, innerQi: 25, standing: 0 },
    { energyFrac: 0.2, innerQi: 5, standing: 50 }, { energyFrac: 0.2, innerQi: 5, standing: 10 },
    { energyFrac: 0.95, innerQi: 12, standing: 5 }, { energyFrac: 0.6, innerQi: 14, standing: 5 },
  ]) assert.equal(Game.cottageSensesBandit(s), Core.cottageSensesBandit(s), JSON.stringify(s));
  // 발품 막 걸음한 길손(내공·평판 낮음)은 속는다 — 기본은 돌변, 눈썰미 높을 때만 간파
  assert.equal(Core.cottageSensesBandit({ energyFrac: 1, innerQi: 0, standing: 10 }), false);
  assert.equal(Core.cottageSensesBandit({ energyFrac: 0.4, innerQi: 30, standing: 10 }), true);
});

// ---------- 6. 배선: 민가 건축·상주 NPC·상호작용·맹수 회피 ----------
test("민가 건축 배선: 초가/기와 민가 + 문가 등불 1개 + 울타리·장독·나무더미·굴뚝 연기 (새 텍스처 0장)", () => {
  const wild = read("src/game/wilderness.js");
  // 분기: inn / shrine(등록 추가) / cottage
  assert.match(wild, /else if \(siteKind === "cottage"\) \{/);
  assert.match(wild, /const thatch = \(\(cx \* 31 \+ cz \* 17\) & 3\) !== 0;/);
  assert.match(wild, /building\(siteX, siteZ, ROADSIDE_COTTAGE_SIZE\.w, ROADSIDE_COTTAGE_SIZE\.d,\s*ROADSIDE_COTTAGE_SIZE\.h, siteGround, wallC, roofC, "민가", \{ ao: false, singleDoorLamp: true \}\);/);
  assert.match(wild, /buildCottageYard\(siteX, siteZ, siteGround, ROADSIDE_COTTAGE_SIZE\.w, ROADSIDE_COTTAGE_SIZE\.d,/);
  // 마당: 울타리(앞문 출입구)·장독·나무 더미·벤치·굴뚝·연기(반투명 구체)
  assert.match(wild, /export function buildCottageYard\(/);
  for (const marker of ["fence(-hw, -hd, hw, -hd)", "fence(-hw, hd, -gate, hd)", "// 장독대",
    "// 나무 더미", "// 벤치", "// 굴뚝 + 고정 연기", "smokeMat(o)"]) {
    assert.ok(wild.includes(marker), `민가 마당 요소: ${marker}`);
  }
  assert.match(wild, /new THREE\.MeshBasicMaterial\(\{ color: 0xecebe6, transparent: true,/);
  // 마당 소품은 카메라 반투명 대상이 아니다
  assert.match(wild, /tagOccluder\(g, "never"\); \/\/ 마당 소품·울타리는 카메라 반투명 대상이 아니다/);
  // 민가는 8등롱 유도선을 세우지 않는다 (beaconPlan 은 inn 만)
  assert.match(wild, /const beaconPlan = siteKind === "inn" \? roadsideInnBeaconPlan\(siteX, siteZ\) : \[\];/);
  // 등불 1개 옵션: openBuilding lampSides — 기본 [-1,1], singleDoorLamp 면 [-1] 하나뿐
  const tpl = read("src/game/hub-templates.js");
  assert.match(tpl, /const lampSides = lit \? \(opts\.singleDoorLamp \? \[-1\] : \[-1, 1\]\) : \[\];/);
  assert.match(tpl, /for \(const side of lampSides\) \{/);
  // 새 텍스처 0장: 민가 배선은 기존 재질(mat/glowMat/기본 Material)만 쓴다 — textures.js 무수정
  const diffTextures = read("src/game/textures.js");
  assert.ok(diffTextures.length > 0);
  assert.ok(!/CanvasTexture|DataTexture/.test(wild.slice(wild.indexOf("export function buildCottageYard"), wild.indexOf("// ---------- 거점 외곽 서라운드"))),
    "민가 마당은 텍스처를 새로 만들지 않는다");
});

test("민가 상호작용 배선: 성향 4종 메뉴·위장 도적 돌변·은둔 고수 기연·은자/평판 설득", () => {
  const inn = read("src/game/roadside-inn.js");
  // 상주 NPC: 민가 거주자(1~2명), 이름표는 중립 이름 — 성향은 첫 대사로만
  assert.match(inn, /function spawnCottageStaff\(site\) \{/);
  assert.match(inn, /const disp = \(site\.disposition \|\|= cottageDisposition\(site\.id\)\);/);
  assert.match(inn, /const npc = makeNpc\(id, def\.name, site\.x \+ def\.spot\.x, site\.z \+ def\.spot\.z,/);
  assert.match(inn, /npc\.cottageSiteId = site\.id;/);
  assert.ok(!/npc\.name = .*COTTAGE_GREETINGS/.test(inn), "성향을 이름에 쓰지 않는다");
  // 메뉴 진입
  assert.match(inn, /export function roadsideMenuOptions\(npc, showMenu = null\) \{/);
  assert.match(inn, /if \(npc\.cottageSiteId\) \{/);
  assert.match(inn, /return cs \? cottageMenuOptions\(cs, npc, showMenu\) : \[\];/);
  // 첫 대사(성향 인사말)가 일과·평판 인사에 묻히지 않는다
  const systems = read("src/game/systems.js");
  assert.match(systems, /if \(n\.cottageSiteId\) return n\.line;/);
  const actions = read("src/game/actions.js");
  assert.match(actions, /\.\.\.roadEventMenuOptions\(n\), \.\.\.roadsideMenuOptions\(n, showMenu\)\]/);
  // 인심: 따뜻한 밥·차(포만/체력/기력) + 무료 휴식 + 길가 소문
  assert.match(inn, /function cottageKindMeal\(site\) \{/);
  assert.match(inn, /p\.satietyUntil = Math\.max\(p\.satietyUntil, S\.gameMin \+ COTTAGE_KIND_MEAL\.satietyMin\);/);
  assert.match(inn, /p\.hp = Math\.min\(effMaxHp\(\), p\.hp \+ COTTAGE_KIND_MEAL\.hp\);/);
  assert.match(inn, /p\.energy = Math\.min\(p\.maxEnergy \|\| 100, p\.energy \+ COTTAGE_KIND_MEAL\.energy\);/);
  assert.match(inn, /function cottageKindRest\(site\) \{/);
  assert.match(inn, /fn: \(\) => hearRoadRumor\(site\) \}\);\s*\n\s*opts\.push\(\{ label: "🧭 가까운 거점 길 묻기", fn: \(\) => askRoadsideDirections\(site, "guest"\) \}\);/);
  // 경계심: 은자 지불 또는 정파 평판 설득
  assert.match(inn, /const byStanding = p\.standing >= COTTAGE_WARY_STANDING;/);
  assert.match(inn, /if \(p\.gold < COTTAGE_WARY_PAY\) \{/);
  assert.match(inn, /p\.gold -= COTTAGE_WARY_PAY;/);
  assert.match(inn, /밤늦게 웬 낯선 이요! 비키시오!/);
  // 위장 도적: 밥·휴식 선택 → 수면약/기습 돌변, 적대 산적 전환, 기력 저하
  assert.match(inn, /function cottageBanditAmbush\(site, via = "meal"\) \{/);
  assert.match(inn, /p\.energy = Math\.floor\(\(p\.maxEnergy \|\| 100\) \* COTTAGE_BANDIT_DRAIN\);/);
  assert.match(inn, /어라, 몸이 왜 이리/);
  assert.match(inn, /n\.role = "bandit"; n\.job = "bandit"; n\.hostileT = 30;/);
  assert.match(inn, /n\.decideT = 8; \/\/ 첫 8초는 즉시 항복·도주 재판단을 미룬다/);
  assert.match(inn, /n\.memories\.includes\(COTTAGE_AMBUSH_EVENT\)/);
  // 경고 단서·눈썰미: 미리 빠져나오기 / 선제공격
  assert.match(inn, /function cottageBanditClue\(site, npc, showMenu\) \{/);
  assert.match(inn, /label: "⚔ 선제공격한다 \(정체를 간파·기습\)"/);
  assert.match(inn, /label: "🚪 조용히 빠져나간다"/);
  assert.match(inn, /if \(site\.clueFound \|\| playerSensesBandit\(\)\) \{/);
  assert.match(inn, /function cottageBanditStrikeFirst\(site\) \{/);
  // 물리치면 은자/전리품: all downed → stash + 영구 제압
  assert.match(inn, /function checkCottageRaids\(\) \{/);
  assert.match(inn, /const stash = cottageBanditStash\(site\.id\);/);
  assert.match(inn, /p\.gold \+= stash;/);
  assert.match(inn, /S\.npcPersist\[n\.id\] = npcPersistRecord\(n\); \/\/ 추격자·야외 재진입에도 영구 제압 유지/);
  // 은둔 고수: 가르침(무공 숙련 영구) 또는 영약(qi_pill) — 평생 1번
  assert.match(inn, /function cottageHermitTalk\(site, npc\) \{/);
  assert.match(inn, /applyMartialGain\(focus, COTTAGE_HERMIT_XP, "teacher", "cottage_hermit"\)/);
  assert.match(inn, /grantItem\(COTTAGE_HERMIT_PILL, 1\);/);
  assert.match(inn, /npc\.memories\.push\(COTTAGE_HERMIT_GIFT_EVENT\)/);
  // 성향별 메뉴가 모두 분기된다
  for (const d of ["kind", "wary", "hermit", "bandit"]) assert.ok(inn.includes(`disp === "${d}"`), `메뉴 분기 ${d}`);
});

test("맹수 회피 배선: wildlife 가 피난처 판정을 추격 판정에 덮어쓰고 토스트 1줄(쿨다운)", () => {
  const wl = read("src/game/wildlife.js");
  assert.match(wl, /BEAST_REFUGE_CALM_SEC, BEAST_REFUGE_TOAST_CD, beastRefugeRepels, beastRepelLine,\s*\n\s*nearestBeastRefuge,/);
  assert.match(wl, /const refuge = nearestBeastRefuge\(p\.pos\.x, p\.pos\.z\);/);
  assert.match(wl, /beastRefugeRepels\(refuge\.kind, refuge\.dist, refuge\.inside, a\.def\.behavior\)/);
  assert.match(wl, /const line = beastRepelLine\(refuge\.kind, a\.def\.name\);/);
  assert.match(wl, /toast\(line, S\.testMode \? 900000 : 3400\); refugeToastT = BEAST_REFUGE_TOAST_CD;/);
  assert.match(wl, /if \(refugeToastT > 0\) refugeToastT -= dt;/);
  assert.match(wl, /a\.provoked = false;\s*\n\s*a\.refugeCalmT = BEAST_REFUGE_CALM_SEC;/);
  assert.match(wl, /if \(\(a\.refugeCalmT \|\| 0\) > 0 && !grace && !\(\(a\.disperseT \|\| 0\) > 0\)\) \{\s*\n\s*a\.provoked = false;\s*\n\s*mode = dist < a\.def\.detect \* 1\.8 \? "flee" : "wander";/);
  // roadside-inn.js: 피난처 판정 (민가·객잔 = 외곽, 폐사찰 = 실내만)
  const inn = read("src/game/roadside-inn.js");
  assert.match(inn, /export function nearestBeastRefuge\(x = S\.player\.pos\.x, z = S\.player\.pos\.z\) \{/);
  assert.match(inn, /const inside = roadsideFootprintInside\(kind, dx, dz\);/);
  assert.match(inn, /if \(!beastShelteredAt\(kind, dist, inside\)\) continue;/);
  // 폐사찰도 부지 등록(맹수 판정·날씨 대피용) — 상주 NPC 는 없다
  const wild = read("src/game/wilderness.js");
  assert.match(wild, /registerRoadsideInn\(cx, cz, siteX, siteZ,\s*siteX \+ originX, siteZ \+ originZ, siteGround, "shrine"\)/);
  assert.match(inn, /if \(kind === "shrine"\) \{ site\.staffSpawned = true; return; \}/);
  // 날씨: 야외 피난처 = 객잔·민가 안전 반경 또는 폐사찰 지붕 아래
  assert.match(inn, /export const shelteredAtRoadside = \(\) =>\s*\n\s*insideRoadsideInn\(\) \|\| !!insideRoadsideShrine\(\);/);
  const sim = read("src/game/sim.js");
  assert.match(sim, /shelteredNow = S\.wilderness \? shelteredAtRoadside\(\)/);
  // 콘솔·캐시 하드코딩 없음
  for (const f of ["roadside-inn.js", "wilderness.js", "wildlife.js", "sim.js", "wild-terrain.js", "hub-templates.js", "actions.js"]) {
    assert.equal(/\?v=/.test(read(`src/game/${f}`)), false, `${f}: ?v= 0`);
  }
});
