import { test } from "node:test";
import assert from "node:assert/strict";

import { isEditableElement, isTypingInField, isPlainKey, isLetterKey, verticalArrowDirection } from "../scripts/shared/key-utils.js";

/** closest で、与えた要素の中にいるかを返す、要素の代わり */
function fakeElement({ insideEditable = false, isContentEditable = false } = {}) {
  return { isContentEditable, closest: () => (insideEditable ? {} : null) };
}

test("キー：文字を入力する所か", () => {
  assert.equal(isEditableElement(fakeElement({ insideEditable: true })), true);
  assert.equal(isEditableElement(fakeElement({ isContentEditable: true })), true);
  assert.equal(isEditableElement(fakeElement()), false);
  assert.equal(isEditableElement(null), false);
  assert.equal(isTypingInField({ activeElement: fakeElement({ insideEditable: true }) }), true);
  assert.equal(isTypingInField({ activeElement: null }), false);
});

test("キー：修飾キー・文字・上下の矢印", () => {
  assert.equal(isPlainKey({ key: "n" }), true);
  assert.equal(isPlainKey({ key: "N", shiftKey: true }), false);
  assert.equal(isLetterKey({ key: "N" }, "n"), true);
  assert.equal(isLetterKey({ key: "m" }, "n"), false);
  assert.equal(verticalArrowDirection({ key: "ArrowDown" }), 1);
  assert.equal(verticalArrowDirection({ key: "Up" }), -1);
  assert.equal(verticalArrowDirection({ key: "Enter" }), 0);
});
