import { test } from "node:test";
import assert from "node:assert/strict";

import { selectionIds, toggleSelection } from "../src/events/list-selection.js";

test("選ばれている id は、選択中を先頭にし、重ならない", () => {
  assert.deepEqual(selectionIds("a", ["b", "a", "c"]), ["a", "b", "c"]);
  assert.deepEqual(selectionIds("", ["b"]), ["b"]);
  assert.deepEqual(selectionIds("", []), []);
});

test("何も選んでいないときに足すと、それが選択中になる", () => {
  assert.deepEqual(toggleSelection({ selectedId: "", batch: [], id: "a", checked: true }), { selectedId: "a", batch: [] });
});

test("選んでいるときに足すと、選択中はそのままで、足したものが増える", () => {
  assert.deepEqual(toggleSelection({ selectedId: "a", batch: ["b"], id: "c", checked: true }), { selectedId: "a", batch: ["b", "c"] });
  assert.deepEqual(toggleSelection({ selectedId: "a", batch: ["b"], id: "b", checked: true }), { selectedId: "a", batch: ["b"] }, "2回足しても増えない");
});

test("外す：足したものはそのまま外れ、選択中を外すと次のものが選択中になる", () => {
  assert.deepEqual(toggleSelection({ selectedId: "a", batch: ["b", "c"], id: "b", checked: false }), { selectedId: "a", batch: ["c"] });
  assert.deepEqual(toggleSelection({ selectedId: "a", batch: ["b", "c"], id: "a", checked: false }), { selectedId: "b", batch: ["c"] });
  assert.deepEqual(toggleSelection({ selectedId: "a", batch: [], id: "a", checked: false }), { selectedId: "", batch: [] });
});
