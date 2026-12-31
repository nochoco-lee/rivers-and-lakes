// tests/cache-bust-inject.test.ts — 캐시 버스터 ?v= 자동 주입 계약
//
//  1) 저장소 소스(index.html · src/game/*.js · tools/*.html)에 하드코딩 ?v= 토큰 0건
//     — 병렬 브랜치가 ?v= 날짜 토큰으로 충돌하던 문제의 재발 방지.
//  2) NPC_PROFILE_VERSION 소스 기본값은 "dev" (로컬 개발용). 배포(_site)에서만 커밋 SHA 로 치환.
//  3) tools/inject-cache-bust.mjs 가 임시 스테이징에 ?v=<ver> 를 정확히 주입하고
//     멱등(두 번 돌려도 changed-files=0) · --check 통과 · 버전 교체 시 값만 바뀐다.
//  4) 외부 URL(https:// · // · data:) · 없는 파일 · #앵커는 건드리지 않는다.
//  5) 주입 후 src/game/*.js 전 파일이 `node --check` 문법 오류 0.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync, readdirSync, statSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const SCRIPT = join(ROOT, "tools/inject-cache-bust.mjs");
const VER = "a1b2c3d4e5f6"; // 커밋 SHA 앞 12자리와 같은 형식
const VER2 = "f0e1d2c3b4a5";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    if (name === ".git" || name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const relOf = (p: string) => relative(ROOT, p).split(sep).join("/");
const inject = (dir: string, ver: string, ...flags: string[]) =>
  execFileSync(process.execPath, [SCRIPT, dir, ver, ...flags], { encoding: "utf8" });

// ---------- 1. 소스에 하드코딩 ?v= 0 ----------
test("소스에 하드코딩 ?v= 토큰 0건 (index.html · src/game/*.js · tools HTML) — NPC_PROFILE_VERSION 템플릿만 예외", () => {
  const htmlFiles = ["index.html", "tools/preview-rig.html", "tools/_npc_female_studio.html", "tools/_npc_shoulders_studio.html"];
  const jsFiles = walk(join(ROOT, "src/game")).filter((f) => /\.m?js$/.test(f) && !f.includes(`${sep}vendor${sep}`)).map(relOf);
  assert.ok(jsFiles.length > 80, `src/game 모듈 ${jsFiles.length}개`);
  for (const rel of [...htmlFiles, ...jsFiles]) {
    const text = read(rel);
    assert.ok(!/\?v=20\d{10}/.test(text), `${rel}: 하드코딩 날짜 ?v= 토큰`);
    if (rel === "src/game/npc-profiles.js") {
      // 로더 템플릿 ?v=${NPC_PROFILE_VERSION} 만 남고 날짜 리터럴은 없다
      assert.ok(text.includes("data/npc-profiles/${hubId}.json?v=${NPC_PROFILE_VERSION}"));
      assert.ok(!/\?v=(?!\$\{NPC_PROFILE_VERSION\})/.test(text), `${rel}: ?v= 리터럴`);
    } else {
      assert.ok(!/\?v=/.test(text), `${rel}: ?v= 리터럴/주석`);
    }
  }
  const html = read("index.html");
  assert.ok(html.includes('<script src="src/game/vendor/three.min.js"></script>'), "index.html three 쿼리 없음");
  assert.ok(html.includes('<script type="module" src="src/game/main.js"></script>'), "index.html main 쿼리 없음");
  // 로컬 개발 하네스도 쿼리 없이 import
  const harness = read("tools/harness-city.mjs");
  assert.ok(!/\?v=20\d{10}/.test(harness), "harness-city 하드코딩 ?v= 0");
});

test("NPC_PROFILE_VERSION 소스 기본값은 dev (배포 시 커밋 SHA 로 치환)", () => {
  const np = read("src/game/npc-profiles.js");
  assert.match(np, /export const NPC_PROFILE_VERSION = "dev";/);
  assert.ok(np.includes("data/npc-profiles/${hubId}.json?v=${NPC_PROFILE_VERSION}"));
});

// ---------- 2. 주입 · 멱등 · --check · 문법 ----------
test("inject-cache-bust: 임시 스테이징에 ?v=<ver> 주입 · 멱등 · --check · 버전 교체 · node --check 0오류", () => {
  const stage = mkdtempSync(join(tmpdir(), "cb-site-"));
  try {
    for (const name of ["index.html", "package.json"]) cpSync(join(ROOT, name), join(stage, name));
    cpSync(join(ROOT, "src"), join(stage, "src"), { recursive: true });
    cpSync(join(ROOT, "tools"), join(stage, "tools"), { recursive: true });

    const out1 = inject(stage, VER);
    assert.match(out1, new RegExp(`version=${VER}`));
    assert.match(out1, /profile-version=1/);

    // index.html: 로컬 script 두 곳에 ?v=VER
    const html = readFileSync(join(stage, "index.html"), "utf8");
    assert.ok(html.includes(`<script src="src/game/vendor/three.min.js?v=${VER}"></script>`), "three.min.js 주입");
    assert.ok(html.includes(`<script type="module" src="src/game/main.js?v=${VER}"></script>`), "main.js 주입");
    assert.ok(!/\?v=[^"'`]*\?v=/.test(html), "이중 쿼리 없음");

    // src/game 전 모듈: 상대 모듈 지정자 전부 ?v=VER, 버전 없는 상대 지정자 0
    let specCount = 0;
    const moduleRe = /(?:\bfrom|\bimport)\s*\(?\s*(["'])(\.\.?\/[^"'\n]+)\1/g;
    for (const file of walk(join(stage, "src/game"))) {
      if (!/\.m?js$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = moduleRe.exec(text))) {
        const spec = m[2];
        if (!/\.m?js(\?|$)/.test(spec)) continue;
        assert.ok(spec.endsWith(`?v=${VER}`), `${relOf(file)}: ${spec} 에 ?v=${VER}`);
        specCount++;
      }
      assert.ok(!/\bfrom\s*["']\.\.?\/[^"']*\.m?js["']/.test(text), `${relOf(file)}: 버전 없는 from`);
      assert.ok(!/\bimport\s*["']\.\.?\/[^"']*\.m?js["']/.test(text), `${relOf(file)}: 버전 없는 import`);
      assert.ok(!/\bimport\s*\(\s*["']\.\.?\/[^"']*\.m?js["']/.test(text), `${relOf(file)}: 버전 없는 import()`);
    }
    assert.ok(specCount > 700, `주입된 상대 모듈 지정자 ${specCount}건`);

    // gltf 자산 URL
    assert.ok(readFileSync(join(stage, "src/game/npc-v2.js"), "utf8").includes(`npc_base_skinned.gltf?v=${VER}`));
    assert.ok(readFileSync(join(stage, "src/game/npc-v2.js"), "utf8").includes(`npc_female_skinned.gltf?v=${VER}`));
    assert.ok(readFileSync(join(stage, "src/game/rig.js"), "utf8").includes(`shared_anims.gltf?v=${VER}`));
    assert.ok(readFileSync(join(stage, "src/game/rig.js"), "utf8").includes(`hero_abbot_skinned.gltf?v=${VER}`));
    assert.ok(readFileSync(join(stage, "src/game/hero-player.js"), "utf8").includes(`hero_player_skinned.gltf?v=${VER}`));
    assert.ok(readFileSync(join(stage, "src/game/hero-npc.js"), "utf8").includes("}.gltf?v=" + VER + "`"));

    // NPC_PROFILE_VERSION 치환
    const np = readFileSync(join(stage, "src/game/npc-profiles.js"), "utf8");
    assert.ok(np.includes(`export const NPC_PROFILE_VERSION = "${VER}";`));
    assert.ok(np.includes("data/npc-profiles/${hubId}.json?v=${NPC_PROFILE_VERSION}"));

    // tools HTML: 인라인 모듈 import · gltf 리터럴 · script src
    const prev = readFileSync(join(stage, "tools/preview-rig.html"), "utf8");
    assert.ok(prev.includes(`../src/game/rig.js?v=${VER}`), "preview-rig 인라인 import");
    assert.ok(prev.includes(`shared_anims.gltf?v=${VER}`), "preview-rig gltf");
    assert.ok(prev.includes(`../src/game/vendor/three.min.js?v=${VER}`), "preview-rig three");
    const female = readFileSync(join(stage, "tools/_npc_female_studio.html"), "utf8");
    assert.ok(female.includes(`../src/game/rig.js?v=${VER}`), "studio 인라인 import");
    assert.ok(female.includes(`npc_female_skinned.gltf?v=${VER}`), "studio gltf");

    // 멱등: 같은 버전으로 다시 돌리면 변경 0
    const out2 = inject(stage, VER);
    assert.match(out2, /changed-files=0 html-attrs=0 js-specifiers=0 asset-literals=0/, "재실행 변경 0");

    // --check: 이미 주입된 디렉터리 통과
    const chk = inject(stage, VER, "--check");
    assert.match(chk, /unversioned-files=0/);

    // 버전 교체: 값만 바뀌고 중복 쿼리 없음
    const out3 = inject(stage, VER2);
    assert.doesNotMatch(out3, /changed-files=0 /, "새 버전은 변경이 있어야 한다");
    const html3 = readFileSync(join(stage, "index.html"), "utf8");
    assert.ok(!html3.includes(VER) && html3.includes(`main.js?v=${VER2}`), "버전 값 교체");
    assert.ok(!/\?v=[^"'`]*\?v=/.test(html3), "이중 쿼리 없음");

    // 주입 후 ESM 문법 검사 (node --check, package.json type=module)
    let checked = 0;
    for (const file of walk(join(stage, "src/game"))) {
      if (!/\.m?js$/.test(file)) continue;
      execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
      checked++;
    }
    assert.ok(checked > 80, `node --check ${checked}파일`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

// ---------- 3. 건드리면 안 되는 것들 ----------
test("inject-cache-bust: 외부 URL · data: · #앵커 · 없는 파일은 그대로, --check 는 미주입 디렉터리를 거부", () => {
  const stage = mkdtempSync(join(tmpdir(), "cb-fixture-"));
  try {
    mkdirSync(join(stage, "src/game"), { recursive: true });
    writeFileSync(join(stage, "index.html"), [
      `<a href="#top">top</a>`,
      `<script src="https://cdn.example.com/x.js"></script>`,
      `<script src="//cdn.example.com/y.js"></script>`,
      `<link href="https://fonts.example.com/a.css">`,
      `<img src="data:image/png;base64,AAAA">`,
      `<script src="src/game/missing.js"></script>`,
      `<script src="src/game/main.js"></script>`,
      `<a href="docs/readme.md">doc</a>`,
    ].join("\n"));
    writeFileSync(join(stage, "src/game/local.js"), `export default 1;\n`);
    writeFileSync(join(stage, "src/game/npc-profiles.js"), `export const NPC_PROFILE_VERSION = "dev";\n`);
    writeFileSync(join(stage, "src/game/main.js"), [
      `import "./local.js";`,
      `import x from "./local.js";`,
      `const ext = await import("https://cdn.example.com/z.js");`,
      `const u = "https://cdn.example.com/model.gltf";`,
      `const m = new URL("../../assets/models/m.gltf", import.meta.url);`,
      `const cdn = "//cdn.example.com/other.glb";`,
    ].join("\n"));

    // 미주입 디렉터리는 --check 가 exit 1
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, stage, VER, "--check"], { stdio: "pipe" }), /Command failed|status 1/i);
    const dry = readFileSync(join(stage, "index.html"), "utf8");
    assert.ok(!dry.includes("?v="), "--check 는 파일을 쓰지 않는다");

    inject(stage, VER);
    const html = readFileSync(join(stage, "index.html"), "utf8");
    assert.ok(html.includes(`<script src="src/game/main.js?v=${VER}"></script>`), "로컬 main.js 만 주입");
    for (const untouched of ["https://cdn.example.com/x.js", "//cdn.example.com/y.js", "https://fonts.example.com/a.css",
      "data:image/png;base64,AAAA", "src/game/missing.js\"", "docs/readme.md", "#top"]) {
      assert.ok(html.includes(untouched), `그대로: ${untouched}`);
    }
    assert.ok(!/missing\.js\?v=/.test(html), "없는 파일은 건드리지 않는다");

    const main = readFileSync(join(stage, "src/game/main.js"), "utf8");
    assert.ok(main.includes(`import "./local.js?v=${VER}";`), "side-effect import");
    assert.ok(main.includes(`import x from "./local.js?v=${VER}";`), "from import");
    assert.ok(main.includes(`"https://cdn.example.com/z.js"`), "외부 dynamic import 불변");
    assert.ok(main.includes(`"https://cdn.example.com/model.gltf"`), "외부 gltf 불변");
    assert.ok(main.includes(`"../../assets/models/m.gltf?v=${VER}"`), "상대 gltf 주입");
    assert.ok(main.includes(`"//cdn.example.com/other.glb"`), "프로토콜 상대 glb 불변");
    assert.equal(readFileSync(join(stage, "src/game/local.js"), "utf8"), `export default 1;\n`, "일반 모듈 불변");

    // 잘못된 버전 인자는 거부
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, stage, "bad version!"], { stdio: "pipe" }), /Command failed|status 2/i);
    assert.ok(existsSync(join(stage, "src/game/main.js")));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});
