import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import { checkCss, collectTokens, extractStyleBlocks } from "../tools/css-rules/rules.mjs";
import { snapPow2, evaluatePx } from "../tools/css-rules/convert.mjs";

// display.html はあとで直す（TODO の CSS の軸）
const EXCLUDED = new Set(["display.html"]);
const root = new URL("../", import.meta.url);
const cssFiles = readdirSync(root).filter((name) => name.endsWith(".css"));
const htmlFiles = readdirSync(root).filter((name) => name.endsWith(".html") && !EXCLUDED.has(name));
// src/components の下の .vue（フォルダの中も）
const vueFiles = readdirSync(new URL("src/components/", root), { recursive: true })
  .filter((name) => String(name).endsWith(".vue"))
  .map((name) => `src/components/${name}`);

// デザインの基準は style.css の :root にある（ほかのファイルでも使う）
const tokens = collectTokens(readFileSync(new URL("style.css", root), "utf8"));

for (const file of [...cssFiles, ...htmlFiles, ...vueFiles]) {
  test(`CSS のルール: ${file}`, () => {
    const text = readFileSync(new URL(file, root), "utf8");
    const css = file.endsWith(".css") ? text : extractStyleBlocks(text.replace(/<style[^>]*>/g, "<style>"));
    const violations = checkCss(css, { tokens });
    assert.deepEqual(
      violations.map((v) => `${file}:${v.line} ${v.prop}: ${v.value} → ${v.problem}`),
      []
    );
  });
}

// ⑦ 余白（padding・margin・gap）は役割の変数で書く。今は直している途中なので、ファイルごとの残りの数を記録し、
// 増えたら失敗にする（直したら、この数を減らす。0 になったファイルは消す。最後は全部 0 にする）
const SPACING_REMAINING = {
  "style.css": 450
};

test("CSS のルール ⑦: 余白を役割の変数で書く（残りの数が増えていない）", () => {
  const counts = {};
  for (const file of [...cssFiles, ...htmlFiles, ...vueFiles]) {
    const text = readFileSync(new URL(file, root), "utf8");
    const css = file.endsWith(".css") ? text : extractStyleBlocks(text.replace(/<style[^>]*>/g, "<style>"));
    const count = checkCss(css, { tokens, spacing: true }).filter((v) => v.problem.startsWith("余白")).length;
    if (count) counts[file] = count;
  }
  assert.deepEqual(counts, SPACING_REMAINING, "直したら SPACING_REMAINING の数を減らす。新しく書く所は役割の変数で書く");
});

test("CSS のルール: HTML と Vue に style 属性を書かない（CSS のファイルに書く）", () => {
  for (const file of [...htmlFiles, ...vueFiles]) {
    const text = readFileSync(new URL(file, root), "utf8");
    assert.equal(/\sstyle="/.test(text), false, file);
  }
});

test("checkCss: ルールに合わないものを見つける", () => {
  const problems = (css) => checkCss(css).map((v) => v.problem);
  assert.match(problems("a{margin:4px}")[0], /絶対単位/);
  assert.match(problems("a{margin:0.75rem}")[0], /2のべき乗/);
  assert.match(problems("a{gap:2vw}")[0], /画面の大きさ/);
  assert.deepEqual(problems("a{width:50vw; max-width:64rem}"), []);
  assert.match(problems("a{padding:1rem}")[0], /2つの値/);
  assert.match(problems("a{padding:1rem 1rem}")[0], /2倍/);
  assert.match(problems("a{padding-left:1rem}")[0], /1つの書き方/);
  assert.deepEqual(problems("a{padding:0.5rem 1rem}"), []);
  assert.match(problems("a{font-size:13px}").join(), /字の大きさ/);
  assert.deepEqual(problems("a{font-size:0.875rem}"), []);
  assert.deepEqual(problems("html{font-size:100%}"), []);
  assert.match(problems("a{font-size:100%}")[0], /字の大きさ/);
  assert.match(problems("@media (max-width: 720px){a{color:red}}")[0], /絶対単位/);
  // デザインの基準（変数）を通しても確かめる
  assert.deepEqual(problems(":root{--pad:0.5rem 1rem; --font-size-body:0.875rem} a{padding:var(--pad); font-size:var(--font-size-body)}"), []);
  assert.match(problems(":root{--pad:0.5rem 0.5rem} a{padding:var(--pad)}")[0], /2倍/);
  assert.match(problems(":root{--font-size-x:0.8rem}")[0], /字の大きさ/);
  // ⑦ 余白は役割の変数か 0・auto
  const spacing = (css) => checkCss(css, { spacing: true }).map((v) => v.problem).filter((p) => p.startsWith("余白"));
  assert.deepEqual(spacing("a{gap:var(--space-item); margin:0 auto; padding:var(--padding-control)}"), []);
  assert.deepEqual(spacing("a{margin-inline:calc(var(--page-pad-inline) * -1)}"), []);
  assert.deepEqual(spacing("a{margin-top:calc(var(--space-item) * -1)}"), []);
  assert.match(spacing("a{gap:1rem}")[0], /役割の変数/);
  assert.match(spacing("a{margin:0 0 1rem}")[0], /役割の変数/);
  assert.match(spacing("a{padding:0.5rem 1rem}")[0], /役割の変数/);
  // 角丸は padding の小さい方の 1/2。丸い形と、padding の分からない要素はそのまま
  assert.deepEqual(problems("a{padding:0.5rem 1rem; border-radius:0.25rem}"), []);
  assert.match(problems("a{padding:0.5rem 1rem; border-radius:0.5rem}")[0], /角丸/);
  assert.match(problems("a{padding:0.5rem 1rem} a{border-radius:1rem}")[0], /角丸/);
  assert.deepEqual(problems("a{padding:0.5rem 1rem; border-radius:64rem}"), []);
  assert.deepEqual(problems("a{padding:0.5rem 1rem; border-radius:50%}"), []);
  assert.deepEqual(problems("a{padding:0; border-radius:0}"), []);
  assert.match(problems("a{padding:0; border-radius:0.5rem}")[0], /角丸/);
  assert.deepEqual(problems("a{border-radius:1rem}"), []);
  // @media の中で padding と角丸を両方変えたときは、その中の padding と比べる
  assert.deepEqual(problems("a{padding:2rem 4rem; border-radius:1rem} @media (max-width: 32em){ a{padding:1rem 2rem; border-radius:0.5rem} }"), []);
  assert.deepEqual(problems("a{padding:0.5rem 1rem; border-radius:0.25rem 0.25rem 0.25rem 0.0625rem}"), []);
  assert.deepEqual(
    problems(":root{--padding-chip:0.25rem 0.5rem; --radius-chip:0.125rem} a{padding:var(--padding-chip); border-radius:var(--radius-chip)}"),
    []
  );
});

test("convert: 2のべき乗にそろえる・画面の大きさで変わる値を評価する", () => {
  assert.equal(snapPow2(0.75), 1);
  assert.equal(snapPow2(0.7), 0.5);
  assert.equal(snapPow2(3), 4);
  assert.equal(snapPow2(-0.0625), -0.0625);
  assert.equal(evaluatePx("clamp(1rem, 2vw, 2rem)"), 28.8);
  assert.equal(evaluatePx("calc(1rem + 4px)"), 20);
  assert.equal(evaluatePx("var(--x)", { vars: new Map([["--x", "2rem"]]) }), 32);
});
