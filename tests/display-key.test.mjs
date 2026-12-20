import { test } from "node:test";
import assert from "node:assert/strict";

import { generateDisplayKey, isDisplayKey, buildDisplayUrl, DISPLAY_PAGES } from "../src/lib/display-key.js";

test("合言葉: URL にそのまま入る32文字を作り、毎回違う", () => {
  const first = generateDisplayKey();
  const second = generateDisplayKey();
  assert.equal(first.length, 32);
  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(isDisplayKey(first), true);
  assert.notEqual(first, second);
});

test("合言葉: 形を確かめる（ルールと同じ 32〜128 文字の英数字と - _）", () => {
  assert.equal(isDisplayKey("a".repeat(31)), false);
  assert.equal(isDisplayKey("a".repeat(129)), false);
  assert.equal(isDisplayKey("a".repeat(31) + " "), false);
  assert.equal(isDisplayKey(null), false);
  assert.equal(isDisplayKey("a".repeat(128)), true);
});

test("ディスプレイの URL: イベントと合言葉を入れる", () => {
  const url = buildDisplayUrl("https://example.com/app/display.html", "evt 1", "k".repeat(32));
  assert.equal(url, `https://example.com/app/display.html?evt=evt+1&key=${"k".repeat(32)}`);
});

test("ディスプレイのページは display.html と質問拡大版の display2.html の2つ。どちらも同じ evt と key で開く", () => {
  assert.deepEqual(DISPLAY_PAGES.map((page) => page.page), ["display.html", "display2.html"]);
  assert.deepEqual(DISPLAY_PAGES.map((page) => page.label), ["表示URLをコピー", "質問拡大版のURLをコピー"]);
  const key = "k".repeat(32);
  const urls = DISPLAY_PAGES.map((page) => buildDisplayUrl(new URL(page.page, "https://example.com/app/operator.html").toString(), "ev", key));
  assert.deepEqual(urls, [`https://example.com/app/display.html?evt=ev&key=${key}`, `https://example.com/app/display2.html?evt=ev&key=${key}`]);
});
