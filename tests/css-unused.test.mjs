import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import { extractStyleBlocks } from "../tools/css-rules/rules.mjs";

// CSS のセレクタに書いたクラス・id が、どこかの画面・部品・スクリプトで使われているかを確かめます（使われていない規則を残さない）。
// ディスプレイ（display.html・display2.html と、その CSS）は放送の画面なので、別の決まり（tests/display-rules.test.mjs）に従う
const DISPLAY_FILES = new Set(["display.html", "display2.html", "display.css", "display2.css"]);
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const listFiles = (dir, exts) =>
  readdirSync(new URL(dir, root), { recursive: true })
    .map(String)
    .filter((name) => exts.some((ext) => name.endsWith(ext)))
    .map((name) => `${dir}${name}`);

const vueFiles = listFiles("src/", [".vue"]);
const sources = [...vueFiles, ...listFiles("src/", [".js"]), ...listFiles("scripts/", [".js"])]
  .concat(readdirSync(root).filter((name) => name.endsWith(".html") && !DISPLAY_FILES.has(name)))
  .map((path) => ({ path, text: read(path) }));
// テンプレートの文字列で作るクラス（`toastify-${type}` など）の前の部分
const dynamicPrefixes = sources.flatMap(({ text }) =>
  text
    .split("\n")
    .filter((line) => /class/i.test(line))
    .flatMap((line) => [...line.matchAll(/([A-Za-z][A-Za-z0-9_-]*-)\$\{/g)].map((m) => m[1]))
);

/** CSS（コメント・文字列・url() を除いたもの）のセレクタに出てくるクラス・id */
function selectorTokens(css) {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"[^"]*"|'[^']*'|url\([^)]*\)/g, "");
  const tokens = new Set();
  for (const match of cleaned.matchAll(/([^{}]+)\{/g)) {
    const selector = match[1].trim();
    if (selector.startsWith("@") || /^(from|to|\d+%)/.test(selector)) continue;
    for (const token of selector.matchAll(/[.#](-?[A-Za-z_][A-Za-z0-9_-]*)/g)) tokens.add(token[1]);
  }
  return tokens;
}

const used = (name) => {
  const re = new RegExp(`(^|[^A-Za-z0-9_-])${name.replace(/-/g, "\\-")}(?![A-Za-z0-9_-])`);
  return sources.some(({ text }) => re.test(text)) || dynamicPrefixes.some((prefix) => name.startsWith(prefix) && name.length > prefix.length);
};

const cssSources = [
  ...readdirSync(root)
    .filter((name) => name.endsWith(".css") && !DISPLAY_FILES.has(name))
    .map((path) => ({ path, css: read(path) })),
  ...vueFiles.map((path) => ({ path, css: extractStyleBlocks(read(path).replace(/<style[^>]*>/g, "<style>")) }))
];

for (const { path, css } of cssSources) {
  if (!css.trim()) continue;
  test(`使われていない CSS のクラス・id が無い: ${path}`, () => {
    // 色の #fff などを除くため、16進数の色だけのものは除く
    const unused = [...selectorTokens(css)].filter((name) => !/^[0-9a-f]{3,8}$/i.test(name) && !used(name));
    assert.deepEqual(unused, []);
  });
}
