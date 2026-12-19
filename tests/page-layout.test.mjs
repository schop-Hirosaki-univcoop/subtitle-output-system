import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { copyrightYears } from "../tools/build/copyright-years.mjs";

const PAGES = ["index.html", "404.html", "login.html", "gl-form.html", "question-form.html", "operator.html"];

test("copyrightYears は、始めた年と今年が違えば「2025 - 今年」にする", () => {
  assert.equal(copyrightYears(2025), "2025");
  assert.equal(copyrightYears(2026), "2025 - 2026");
  assert.equal(copyrightYears(2027), "2025 - 2027");
});

test("どのページも、ヘッダーとフッターを HTML に書いている（JS で組み立てない）", () => {
  for (const page of PAGES) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    assert.match(html, /<header class="op-header">/, `${page} のヘッダー`);
    assert.match(html, /<footer class="site-footer">[\s\S]*%COPYRIGHT_YEARS%[\s\S]*<\/footer>/, `${page} のフッター`);
    assert.doesNotMatch(html, /telop-(header|footer)|layout\.js/, `${page} に古い部品が残っている`);
  }
});
