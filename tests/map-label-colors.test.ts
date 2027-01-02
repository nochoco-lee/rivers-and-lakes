// tests/map-label-colors.test.ts — 강호지도 라벨 색 구분 (2027-01-02)
// 내 위치 도시(금색)와 클릭해 선택한 도시(금색)가 같은 색이라 헷갈리던 문제의 CSS 계약.
// index.html 의 실제 규칙을 선택자·명시도(specificity)·상속까지 계산해 검증한다.
//   · 내 위치(▼ #mapPlayer)와 현재 도시(.mapNode.current .mapLabel) = 금색 #ffd75e 하나로 통일
//   · 선택 도시(.mapNode.selected .mapLabel) = 흰색 #fff + 흰 테두리 (금색과 다름)
//   · 현재 도시를 직접 선택(.mapNode.current.selected) = 금색 글자 + 흰 테두리 (둘 다 표시)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/);
assert.ok(styleMatch, "index.html 에 <style> 블록이 있어야 한다");
const css = styleMatch[1];
const GOLD = "#ffd75e";

type Spec = [number, number, number];
type Rule = { selector: string; decls: Map<string, string>; order: number; spec: Spec };
type Chain = string[][]; // 조상 → 대상 순서. 각 칸은 그 요소의 토큰(클래스명·id명) 목록.

function specificity(selector: string): Spec {
  let id = 0, cls = 0, el = 0;
  for (const part of selector.trim().split(/\s+/))
    for (const tok of part.match(/[#.]?[A-Za-z0-9_-]+/g) || []) {
      if (tok.startsWith("#")) id++;
      else if (tok.startsWith(".")) cls++;
      else el++;
    }
  return [id, cls, el];
}

const COLOR_RE = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/;

function parseRules(source: string): Rule[] {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null, order = 0;
  while ((m = re.exec(clean))) {
    const decls = new Map<string, string>();
    for (const raw of m[2].split(";")) {
      const i = raw.indexOf(":");
      if (i < 0) continue;
      const key = raw.slice(0, i).trim().toLowerCase();
      const value = raw.slice(i + 1).replace(/\s+/g, "").replace(/!important$/i, "");
      if (!key || !value) continue;
      decls.set(key, value);
      // border shorthand 는 border-color 의 기본값 역할도 한다 (뒤에 border-color 가 오면 그쪽이 덮는다).
      if (key === "border") {
        const c = value.match(COLOR_RE);
        if (c) decls.set("border-color", c[1]);
      }
    }
    for (const sel of m[1].split(",")) {
      const selector = sel.trim().replace(/\s+/g, " ");
      if (!selector) continue;
      rules.push({ selector, decls, order: order++, spec: specificity(selector) });
    }
  }
  return rules;
}

const RULES = parseRules(css);

function compoundMatches(compound: string, tokens: string[]): boolean {
  const toks = compound.match(/[#.]?[A-Za-z0-9_-]+/g) || [];
  if (!toks.length) return false;
  return toks.every((t) => tokens.includes(t.replace(/^[#.]/, "")));
}

function selectorMatches(selector: string, chain: Chain): boolean {
  // 자손 결합자(공백)만 다루는 간단한 매칭 — 이 파일이 검사하는 규칙들은 모두 그 형태다.
  const parts = selector.split(" ");
  if (!compoundMatches(parts[parts.length - 1], chain[chain.length - 1])) return false;
  let ci = chain.length - 2;
  for (let pi = parts.length - 2; pi >= 0; pi--) {
    let found = false;
    while (ci >= 0) {
      if (compoundMatches(parts[pi], chain[ci])) { found = true; ci--; break; }
      ci--;
    }
    if (!found) return false;
  }
  return true;
}

const specCmp = (a: Spec, b: Spec) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);

function computed(chain: Chain): Record<string, string> {
  const win = new Map<string, { v: string; spec: Spec; order: number }>();
  for (const r of RULES) {
    if (!selectorMatches(r.selector, chain)) continue;
    for (const [k, v] of r.decls) {
      const cur = win.get(k);
      if (!cur || specCmp(r.spec, cur.spec) > 0 || (specCmp(r.spec, cur.spec) === 0 && r.order >= cur.order))
        win.set(k, { v, spec: r.spec, order: r.order });
    }
  }
  return Object.fromEntries([...win].map(([k, w]) => [k, w.v]));
}

function normHex(color: string | undefined): string {
  assert.ok(color, "색 값이 있어야 한다");
  const c = color.toLowerCase();
  const m = c.match(/^#([0-9a-f]{3})$/);
  return m ? `#${m[1].split("").map((x) => x + x).join("")}` : c;
}

function labelStyle(nodeTokens: string[]) {
  const own = computed([nodeTokens, ["mapLabel"]]);
  const inherited = own.color ? undefined : computed([nodeTokens]).color;
  return {
    color: normHex(own.color ?? inherited),
    borderColor: own["border-color"] ?? "",
    own,
  };
}

// 지도 위 표식의 세 가지 상태 — 같은 요소에 붙는 클래스 조합이다.
const NODE = ["mapNode"];
const CURRENT = ["mapNode", "current"];
const SELECTED = ["mapNode", "selected"];
const BOTH = ["mapNode", "current", "selected"];

const playerStyle = computed([["mapBox"], ["mapPlayer"]]);
const mapPlayerColor = normHex(playerStyle.color);

test("내 위치 표식(#mapPlayer ▼)은 금색 #ffd75e 이다", () => {
  assert.equal(mapPlayerColor, GOLD);
});

test("내 위치 도시(.current): ▼ 와 같은 금색 글자 + 은은한 금테 + 금빛 점 링", () => {
  const cur = labelStyle(CURRENT);
  assert.equal(cur.color, mapPlayerColor, "현재 도시 라벨은 #mapPlayer 와 같은 금색이어야 한다");
  assert.match(cur.borderColor, /^rgba\(255,215,94,/, "현재 도시 라벨에 은은한 금테(border-color rgba(255,215,94,.7))");
  const dot = computed([CURRENT, ["dot"]]);
  assert.match(dot["box-shadow"] ?? "", /rgba\(255,215,94,/, "현재 도시 점은 금빛 링·발광");
});

test("선택 도시(.selected, 내 위치가 아닌 도시): 흰 글자 + 흰 테두리 — 내 위치 금색과 한눈에 구분", () => {
  const sel = labelStyle(SELECTED);
  assert.equal(sel.color, "#ffffff", "선택 도시 라벨은 흰색 #fff");
  assert.notEqual(sel.color, mapPlayerColor, "선택 도시 라벨 색이 내 위치(금색)와 달라야 한다");
  assert.match(sel.borderColor, /^rgba\(255,255,255,/, "선택 도시 라벨 테두리는 흰색(rgba(255,255,255,.85))");
  assert.equal(normHex(computed([SELECTED]).color), "#ffffff", ".mapNode.selected 자체 색도 금색이 아니라 흰색");
  const dot = computed([SELECTED, ["dot"]]);
  assert.match(dot["box-shadow"] ?? "", /rgba\(255,255,255,/, "선택 도시 점은 흰 링");
  assert.doesNotMatch(dot["box-shadow"] ?? "", /rgba\(255,215,94,/, "선택 도시 점에 금색이 남으면 내 위치와 헷갈린다");
});

test("내 도시를 직접 선택(.current.selected): 금색 글자 유지 + 흰 테두리로 둘 다 표시", () => {
  const both = labelStyle(BOTH);
  const curOnly = labelStyle(CURRENT);
  const selOnly = labelStyle(SELECTED);
  assert.equal(both.color, mapPlayerColor, "겹칠 때도 글자는 내 위치 금색 유지");
  assert.equal(both.color, curOnly.color);
  assert.notEqual(both.color, selOnly.color, "선택 도시(흰 글자)와는 여전히 다르다");
  assert.match(both.borderColor, /^rgba\(255,255,255,/, "겹칠 때 테두리는 선택 도시의 흰색");
  assert.notEqual(both.borderColor, curOnly.borderColor, "현재 도시 단독(금테)과 겹침 상태(흰테)가 구분된다");
  const dot = computed([BOTH, ["dot"]]);
  assert.match(dot["box-shadow"] ?? "", /rgba\(255,215,94,/, "겹친 점에도 내 위치 금빛 링·발광 유지");
  assert.match(dot["box-shadow"] ?? "", /rgba\(255,255,255,/, "겹친 점에 선택 도시 흰 링도 표시");
});

test("기본 라벨(내 위치도 선택도 아님)은 금색이 아닌 한지색이다 — 해석기가 상속까지 읽는다", () => {
  const base = labelStyle(NODE);
  assert.equal(base.color, "#f5ead2");
  assert.notEqual(base.color, mapPlayerColor);
  assert.doesNotMatch(base.borderColor, /^rgba\(255,(215,94|255,255),/);
});
