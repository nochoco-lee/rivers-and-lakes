// tests/hud-gauge-contrast.test.ts — 체력·내공 게이지 가시성 (2027-01-02 피드백: 어두워서 안 보인다)
// 게이지 채움 그라데이션 양끝 색이 어두운 HUD 패널(#2b2318) 대비 충분한 명도 대비를
// 유지하는지 검사한다. 예전 아래쪽 색(#7d1f1b·#214a6e)은 대비 1.5~1.7로 사실상 안 보였다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/game/ui.js", import.meta.url), "utf8");

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function cssVar(name: string): string {
  const m = html.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(m, `${name} 선언이 있어야 한다`);
  return m[1];
}

const PANEL = "#2b2318"; // .barRow 그라데이션 아래쪽(가장 어두운 HUD 배경)

test("체력·내공 게이지 채움 색이 패널 대비 충분히 밝다", () => {
  // 2027-01-02 재피드백: 대비 4.1~4.5인 아래쪽 색도 실기기에서 어둡게 보였다.
  for (const name of ["--hp-hi", "--mp-hi"]) {
    const c = contrast(cssVar(name), PANEL);
    assert.ok(c >= 10, `${name}=${cssVar(name)} 대비 ${c.toFixed(2)} < 10 — 하이라이트가 어둡다`);
  }
  for (const name of ["--hp-mid", "--hp-lo", "--mp-mid", "--mp-lo"]) {
    const c = contrast(cssVar(name), PANEL);
    assert.ok(c >= 4.5, `${name}=${cssVar(name)} 대비 ${c.toFixed(2)} < 4.5 — 어두워서 안 보인다`);
  }
});

test("체력은 붉은 계열, 내공은 푸른 계열 정체성을 유지한다", () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (const name of ["--hp-hi", "--hp-mid", "--hp-lo"]) {
    const [r, g, b] = rgb(cssVar(name));
    assert.ok(r > g && r > b, `${name} 은 붉은 계열이어야 한다`);
  }
  for (const name of ["--mp-hi", "--mp-mid", "--mp-lo"]) {
    const [r, g, b] = rgb(cssVar(name));
    assert.ok(b > r && b >= g, `${name} 은 푸른 계열이어야 한다`);
  }
});

test("내공 바가 너무 얇지 않고 빈 트랙 경계가 보인다", () => {
  assert.match(html, /\.barRow\.enRow \.bar \{ height:(1\d|[2-9]\d+)px; \}/, "내공 바 높이 10px 이상");
  assert.match(html, /\.bar \{[^}]*border:1px solid rgba\(255,240,210/, "빈 트랙 경계선");
});

test("경지 바 그라데이션 시작색이 반투명으로 어둡지 않다", () => {
  assert.match(ui, /\$\{ov\.hex\}(cc|dd|ee|ff)/, "경지 바 시작 알파 cc 이상");
  assert.doesNotMatch(html, /linear-gradient\(90deg, #8a6a2a/, "예전 어두운 경지 바 시작색 제거");
});
