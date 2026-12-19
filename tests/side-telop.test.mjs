import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SIDE_TELOP_ITEMS,
  normalizeSideTelopItems,
  clampSideTelopIndex,
  clampSideTelopSelection
} from "../src/lib/side-telop.js";

test("文言の一覧：空の文言は除き、1件も無ければ初めの文言", () => {
  assert.deepEqual(normalizeSideTelopItems([" a ", "", null, "b"]), ["a", "b"]);
  assert.deepEqual(normalizeSideTelopItems(undefined), [...DEFAULT_SIDE_TELOP_ITEMS]);
  assert.deepEqual(normalizeSideTelopItems(["", " "]), [...DEFAULT_SIDE_TELOP_ITEMS]);
});

test("表示中の番号は一覧の中に収める（整数でなければ 0）", () => {
  assert.equal(clampSideTelopIndex(5, ["a", "b"]), 1);
  assert.equal(clampSideTelopIndex(-1, ["a", "b"]), 0);
  assert.equal(clampSideTelopIndex("1", ["a", "b"]), 0);
  assert.equal(clampSideTelopIndex(1, []), 0);
});

test("選んでいる番号：無ければ表示中のもの、一覧が空なら null", () => {
  assert.equal(clampSideTelopSelection(3, ["a", "b"], 0), 1);
  assert.equal(clampSideTelopSelection(null, ["a", "b"], 1), 1);
  assert.equal(clampSideTelopSelection(null, ["a", "b"]), null);
  assert.equal(clampSideTelopSelection(0, [], 0), null);
});
