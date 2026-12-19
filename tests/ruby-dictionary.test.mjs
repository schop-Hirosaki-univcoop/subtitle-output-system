import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizeDictionaryEntries,
  selectRubyEntries,
  splitRubySegments,
  renderRubyHtml
} from "../scripts/shared/ruby-dictionary.js";
import { renderRubyHtml as renderOperatorRubyHtml } from "../src/lib/operator-format.js";

test("normalizeDictionaryEntries: 同じ語は1件にし、有効なもの・後のものを優先する", () => {
  const entries = normalizeDictionaryEntries({
    a: { uid: "a", term: "東京", ruby: "とうきょう", enabled: true },
    b: { uid: "b", term: "東京", ruby: "トウキョウ", enabled: true },
    c: { uid: "c", term: "大阪", ruby: "おおさか", enabled: true },
    d: { uid: "d", term: "大阪", ruby: "オオサカ", enabled: false },
    e: { uid: "e", term: "", ruby: "x" }
  });
  assert.deepEqual(
    entries.map((entry) => [entry.term, entry.ruby, entry.enabled]),
    [
      ["東京", "トウキョウ", true],
      ["大阪", "おおさか", true]
    ]
  );
});

test("normalizeDictionaryEntries: enabled は文字列の false と 0 を無効として扱う", () => {
  const entries = normalizeDictionaryEntries([
    { term: "a", ruby: "A", enabled: "FALSE" },
    { term: "b", ruby: "B", enabled: 0 },
    { term: "c", ruby: "C" }
  ]);
  assert.deepEqual(entries.map((entry) => entry.enabled), [false, false, true]);
});

test("selectRubyEntries: 有効な語だけを、長い語から順に返す", () => {
  assert.deepEqual(
    selectRubyEntries({
      a: { term: "東", ruby: "ひがし" },
      b: { term: "東京都", ruby: "とうきょうと" },
      c: { term: "西", ruby: "にし", enabled: false }
    }),
    [
      { term: "東京都", ruby: "とうきょうと" },
      { term: "東", ruby: "ひがし" }
    ]
  );
});

test("splitRubySegments: 長い語を優先して当てはめる", () => {
  const entries = selectRubyEntries([
    { term: "東", ruby: "ひがし" },
    { term: "東京", ruby: "とうきょう" }
  ]);
  assert.deepEqual(splitRubySegments("東京と東", entries), [
    { text: "東京", ruby: "とうきょう" },
    { text: "と" },
    { text: "東", ruby: "ひがし" }
  ]);
  assert.deepEqual(splitRubySegments("なし", entries), [{ text: "なし" }]);
  assert.deepEqual(splitRubySegments("", entries), []);
});

test("renderRubyHtml: テキストとルビをエスケープする（正規表現の記号を含む語も扱える）", () => {
  const entries = selectRubyEntries([{ term: "C++", ruby: "<シー>" }]);
  assert.equal(renderRubyHtml("<b>C++</b> & co", entries), "&lt;b&gt;<ruby>C++<rt>&lt;シー&gt;</rt></ruby>&lt;/b&gt; &amp; co");
});

test("オペレーターのプレビューとディスプレイで、同じ辞書から同じルビになる", () => {
  const raw = {
    a: { uid: "a", term: "東京", ruby: "とうきょう", enabled: true },
    b: { uid: "b", term: "東京", ruby: "トウキョウ", enabled: true }
  };
  // オペレーター画面: src/operator/dictionary.js が normalizeDictionaryEntries → 有効なもの（enabledDictionaryEntries）
  const operatorEntries = normalizeDictionaryEntries(raw).filter((entry) => entry.enabled);
  // ディスプレイ: selectRubyEntries
  const displayEntries = selectRubyEntries(raw);
  assert.equal(renderOperatorRubyHtml("東京へ", operatorEntries), renderRubyHtml("東京へ", displayEntries));
  assert.equal(renderRubyHtml("東京へ", displayEntries), "<ruby>東京<rt>トウキョウ</rt></ruby>へ");
});

test("sortDictionaryEntries: 長い語から、同じ長さならルビの長いものから、それも同じなら五十音順", async () => {
  const { sortDictionaryEntries } = await import("../scripts/shared/ruby-dictionary.js");
  const sorted = sortDictionaryEntries([
    { term: "い", ruby: "a" },
    { term: "あ", ruby: "a" },
    { term: "うう", ruby: "a" },
    { term: "え", ruby: "aa" }
  ]);
  assert.deepEqual(sorted.map((entry) => entry.term), ["うう", "え", "あ", "い"]);
});
