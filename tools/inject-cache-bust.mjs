#!/usr/bin/env node
// inject-cache-bust.mjs — 배포 산출물(_site)에만 캐시 버스터 ?v=<version> 을 주입한다.
//
// 소스(저장소 워킹트리)에는 ?v= 토큰을 두지 않는다. 그래야 병렬 브랜치가 같은 파일을
// 고칠 때마다 ?v= 날짜 토큰이 서로 충돌하는 일이 사라진다. GitHub Pages 워크플로우가
// 스테이징 디렉터리에서 이 스크립트를 실행해 커밋 SHA 앞자리(예: 12자)를 주입한다.
//
// 주입 대상 (멱등 — 이미 ?v= 가 있으면 값만 바꿔 쓴다; 외부 http(s)://·//·data: 은 건드리지 않는다):
//   1) HTML: 로컬 파일을 가리키는 <script src> · <link href> 등 src/href 속성
//      (스테이징 디렉터리 안에 실제로 있는 파일만)
//   2) HTML 인라인 모듈: 상대 경로 import/export-from/import()
//   3) src/game/**/*.js: 상대 경로 import/export-from/import() 모듈 지정자(.js/.mjs)
//   4) src/game/**/*.js · HTML: .gltf/.glb 자산 문자열 리터럴(템플릿 리터럴 포함)
//   5) src/game/npc-profiles.js: NPC_PROFILE_VERSION 상수 값 → <version>
//      (소스 기본값은 "dev" — 로컬 개발에서도 ?v=dev 로 정상 동작한다)
//
// 사용법:
//   node tools/inject-cache-bust.mjs <siteDir> <version>
//   node tools/inject-cache-bust.mjs <siteDir> <version> --check   # 쓰지 않고, 빠진 참조가 있으면 exit 1
//
// <version> 은 [A-Za-z0-9._-] 만 허용(커밋 SHA·짧은 SHA·run 번호 등).

import { readdirSync, readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname, sep } from "node:path";

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith("--")));
const args = argv.filter((a) => !a.startsWith("--"));
const [dirArg, verArg] = args;

if (!dirArg || !verArg) {
  console.error("usage: node tools/inject-cache-bust.mjs <siteDir> <version> [--check]");
  process.exit(2);
}
if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(verArg)) {
  console.error(`[inject-cache-bust] invalid version: ${JSON.stringify(verArg)} (allowed: [A-Za-z0-9._-])`);
  process.exit(2);
}
const root = resolve(dirArg);
if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`[inject-cache-bust] not a directory: ${root}`);
  process.exit(2);
}
const checkOnly = flags.has("--check");
const VERSION = verArg;

const stats = { filesChanged: 0, htmlAttrs: 0, jsSpecifiers: 0, assetLiterals: 0, profileVersion: 0 };
const violations = [];

/** 값(URL)의 기존 ?v= 값을 바꾸거나 새로 붙인다. #해시는 뒤에 보존. */
function withVersion(value) {
  const hi = value.indexOf("#");
  const tail = hi >= 0 ? value.slice(hi) : "";
  const head = hi >= 0 ? value.slice(0, hi) : value;
  if (/[?&]v=[^&]*/.test(head)) return head.replace(/([?&])v=[^&]*/, `$1v=${VERSION}`) + tail;
  return head + (head.includes("?") ? "&" : "?") + `v=${VERSION}` + tail;
}

function isExternalRef(value) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value) || value.startsWith("#") || value.startsWith("/");
}

function stripQueryHash(value) {
  return value.replace(/[?#].*$/, "");
}

// ---------- 1) HTML src/href 속성 ----------
const CACHEABLE_EXT = /\.(?:m?js|css|json|gltf|glb|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp3|ogg|wav)$/i;

function injectHtmlAttrs(text, fileDir) {
  return text.replace(/(\b(?:src|href)\s*=\s*)(["'])([^"']*)\2/g, (m, pre, q, raw) => {
    const val = raw.trim();
    if (!val || isExternalRef(val)) return m;
    const pathPart = stripQueryHash(val);
    if (!CACHEABLE_EXT.test(pathPart)) return m;
    let decoded = pathPart;
    try { decoded = decodeURIComponent(pathPart); } catch { /* keep raw */ }
    const target = resolve(fileDir, decoded);
    if (target !== root && !target.startsWith(root + sep)) return m;   // 디렉터리 밖은 무시
    if (!existsSync(target) || !statSync(target).isFile()) return m;    // 실제 파일만
    const next = withVersion(val);
    if (next !== val) stats.htmlAttrs++;
    return pre + q + next + q;
  });
}

// ---------- 2·3) 상대 경로 모듈 지정자 ----------
const SPEC_RE = /(\bimport\s*\(\s*|(?:\bfrom|\bimport)\s*)(["'])(\.\.?\/[^"'\n]+?)\2/g;

function injectSpecifiers(text, fileDir, checkTarget) {
  return text.replace(SPEC_RE, (m, pre, q, spec) => {
    const bare = stripQueryHash(spec);
    if (!/\.m?js$/i.test(bare)) return m;
    if (checkTarget === true) {
      let decoded = bare;
      try { decoded = decodeURIComponent(bare); } catch { /* keep raw */ }
      const target = resolve(fileDir, decoded);
      if (!existsSync(target)) return m;
    }
    const next = withVersion(spec);
    if (next !== spec) stats.jsSpecifiers++;
    return pre + q + next + q;
  });
}

// ---------- 4) .gltf / .glb 자산 문자열 리터럴 ----------
const ASSET_RE = /(["'`])([^"'`\n]*?\.(?:gltf|glb))(?:\?v=[^"'`\n]*)?\1/g;

function injectAssetLiterals(text) {
  return text.replace(ASSET_RE, (m, q, body) => {
    if (isExternalRef(body)) return m;
    const rebuilt = q + withVersion(body) + q;
    if (rebuilt !== m) stats.assetLiterals++;
    return rebuilt;
  });
}

// ---------- 5) NPC_PROFILE_VERSION 상수 ----------
const PROFILE_RE = /(export\s+const\s+NPC_PROFILE_VERSION\s*=\s*")[^"]*(")/;

function injectProfileVersion(text, relPosix) {
  if (relPosix !== "src/game/npc-profiles.js") return text;
  if (!PROFILE_RE.test(text)) {
    throw new Error(`NPC_PROFILE_VERSION 상수를 찾지 못했습니다: ${relPosix}`);
  }
  stats.profileVersion++;
  return text.replace(PROFILE_RE, `$1${VERSION}$2`);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (name === ".git" || name === "node_modules") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(root);
for (const file of files) {
  const rel = relative(root, file).split(sep).join("/");
  const isHtml = /\.html?$/i.test(file);
  const isGameJs = rel.startsWith("src/game/") && /\.m?js$/i.test(file) && !rel.startsWith("src/game/vendor/");
  if (!isHtml && !isGameJs) continue;

  const original = readFileSync(file, "utf8");
  let text = original;
  const fileDir = dirname(file);

  if (isHtml) {
    text = injectHtmlAttrs(text, fileDir);
    text = injectSpecifiers(text, fileDir, true);   // 인라인 <script type="module"> 의 상대 import
    text = injectAssetLiterals(text);               // 인라인 모듈의 *.gltf URL
  } else {
    text = injectSpecifiers(text, fileDir, false);
    text = injectAssetLiterals(text);
    text = injectProfileVersion(text, rel);
  }

  if (text !== original) {
    if (checkOnly) violations.push(rel);
    else {
      writeFileSync(file, text, "utf8");
      stats.filesChanged++;
    }
  }
}

if (checkOnly) {
  console.log(`[inject-cache-bust] check version=${VERSION} dir=${root} unversioned-files=${violations.length}`);
  if (violations.length) {
    console.error("[inject-cache-bust] 주입이 빠진 파일:\n  " + violations.slice(0, 40).join("\n  "));
    process.exit(1);
  }
  process.exit(0);
}

console.log(
  `[inject-cache-bust] version=${VERSION} dir=${root} changed-files=${stats.filesChanged} ` +
  `html-attrs=${stats.htmlAttrs} js-specifiers=${stats.jsSpecifiers} asset-literals=${stats.assetLiterals} ` +
  `profile-version=${stats.profileVersion}`
);
