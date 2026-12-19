import { test } from "node:test";
import assert from "node:assert/strict";

import {
  summarizeText,
  dictionaryItems,
  dictionaryCountText,
  dictionarySelectionSummary,
  pickupItems,
  pickupSelectedLabel
} from "../src/operator/tool-lists-state.js";

const entries = [
  { uid: "d1", term: "学食", ruby: "がくしょく", enabled: true },
  { uid: "d2", term: "弘大", ruby: "ひろだい", enabled: false }
];

test("dictionaryItems は語句を行にし、無効の語句に印を付ける", () => {
  assert.deepEqual(dictionaryItems(entries), [
    { id: "d1", name: "学食", meta: "がくしょく", badge: "", badgeVariant: "muted", muted: false },
    { id: "d2", name: "弘大", meta: "ひろだい", badge: "無効", badgeVariant: "muted", muted: true }
  ]);
});

test("dictionaryCountText は全体と有効の語数を出す", () => {
  assert.equal(dictionaryCountText([]), "登録なし");
  assert.equal(dictionaryCountText(entries), "全2語（有効1語）");
});

test("dictionarySelectionSummary は1件のときだけ名前を出し、有効・無効にできるかを決める", () => {
  assert.deepEqual(dictionarySelectionSummary(entries, []), {
    selectedLabel: "",
    canEnable: false,
    canDisable: false,
    allSelected: false,
    someSelected: false
  });
  const one = dictionarySelectionSummary(entries, ["d2"]);
  assert.equal(one.selectedLabel, "弘大（無効）");
  assert.equal(one.canEnable, true);
  assert.equal(one.canDisable, false);
  assert.equal(one.someSelected, true);

  const both = dictionarySelectionSummary(entries, ["d1", "d2"]);
  assert.equal(both.selectedLabel, "");
  assert.equal(both.canEnable, true);
  assert.equal(both.canDisable, true);
  assert.equal(both.allSelected, true);
  assert.equal(both.someSelected, false);
});

test("dictionarySelectionSummary は、もう無い語句の ID を数えない", () => {
  const summary = dictionarySelectionSummary(entries, ["gone"]);
  assert.equal(summary.someSelected, false);
  assert.equal(summary.canEnable, false);
});

test("pickupItems はジャンルと最終更新を補足にする", () => {
  const items = pickupItems(
    [
      { uid: "p1", question: "一人暮らしで\n大変なことは？", genre: "暮らし", updatedAt: 100 },
      { uid: "p2", question: "おすすめは？", genre: "", updatedAt: 0 }
    ],
    () => "5分前"
  );
  assert.deepEqual(items, [
    { id: "p1", name: "一人暮らしで\n大変なことは？", meta: "暮らし・最終更新 5分前" },
    { id: "p2", name: "おすすめは？", meta: "その他" }
  ]);
});

test("pickupSelectedLabel は長い質問を切り、絞り込みで隠れていればそう書く", () => {
  const entry = { question: "あ".repeat(50) };
  assert.equal(pickupSelectedLabel(null, true), "");
  assert.equal(pickupSelectedLabel(entry, true), `${"あ".repeat(42)}…`);
  assert.match(pickupSelectedLabel(entry, false), /（絞り込みで非表示）$/);
  assert.equal(summarizeText(" a \n b "), "a b");
});
