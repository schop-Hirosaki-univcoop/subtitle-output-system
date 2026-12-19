import { test } from "node:test";
import assert from "node:assert/strict";

import { generateDisplayKey, isDisplayKey, buildDisplayUrl } from "../scripts/shared/display-key.js";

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
