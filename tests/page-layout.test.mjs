import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { copyrightYears } from "../tools/build/copyright-years.mjs";

const PAGES = ["index.html", "404.html", "login.html", "gl-form.html", "question-form.html"];
/** 全体を Vue で描くページ（docs/standards/vue-architecture.md）。ヘッダーとフッターは部品にある */
const VUE_PAGES = [
  {
    page: "operator.html",
    header: "src/components/events/layout/AppHeader.vue",
    footer: "src/components/events/layout/AppFooter.vue"
  }
];

test("copyrightYears は、始めた年と今年が違えば「2025 - 今年」にする", () => {
  assert.equal(copyrightYears(2025), "2025");
  assert.equal(copyrightYears(2026), "2025 - 2026");
  assert.equal(copyrightYears(2027), "2025 - 2027");
});

test("ヘッダーとフッターは、HTML か Vue の部品に書いている（JS で組み立てない）", () => {
  for (const page of PAGES) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
    assert.match(html, /<header class="op-header">/, `${page} のヘッダー`);
    assert.match(html, /<footer class="site-footer">[\s\S]*%COPYRIGHT_YEARS%[\s\S]*<\/footer>/, `${page} のフッター`);
    assert.doesNotMatch(html, /telop-(header|footer)|layout\.js/, `${page} に古い部品が残っている`);
  }
  for (const { page, header, footer } of VUE_PAGES) {
    const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(read(header), /<header class="op-header">/, `${page} のヘッダー`);
    assert.match(read(footer), /<footer class="site-footer">[\s\S]*COPYRIGHT_YEARS[\s\S]*<\/footer>/, `${page} のフッター`);
    assert.doesNotMatch(read(page), /telop-(header|footer)|layout\.js/, `${page} に古い部品が残っている`);
  }
});

test("events の画面：モバイルの幅は、JS（layout-state.js）と CSS（style.css・EventsWorkspace.vue）で同じ", () => {
  const query = readFileSync("src/events/layout-state.js", "utf8").match(/MOBILE_QUERY = "([^"]+)"/)?.[1];
  assert.ok(query, "layout-state.js に MOBILE_QUERY がある");
  // サイドバーとチャットを重ねたパネルにする CSS と、開け閉めのボタンを出す CSS が、同じ幅で切り替わる
  const style = readFileSync("style.css", "utf8");
  const sidebarBlock = style.match(/@media ([^{]+)\{\s*\.events-layout\{\s*grid-template-columns:minmax\(0,1fr\);/)?.[1].trim();
  assert.equal(sidebarBlock, query);
  const workspace = readFileSync("src/components/events/layout/EventsWorkspace.vue", "utf8");
  const controlsBlock = workspace.match(/@media ([^{]+)\{\s*\.events-mobile-controls\{/)?.[1].trim();
  assert.equal(controlsBlock, query);
});
