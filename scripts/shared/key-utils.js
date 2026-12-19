// key-utils.js: キー操作の判定で、どの画面でも同じ決め方をするものです（Firebase を使わない）。

const EDITABLE_SELECTOR = "input, textarea, select, [role='textbox'], [contenteditable=''], [contenteditable='true']";

/**
 * 文字を入力する所（入力欄・選択欄・編集できる要素）か、その中か。
 * そこにいる間は、1文字のキーの操作（N・L・A など）は文字の入力として扱い、反応しない。
 * @param {unknown} element
 */
export function isEditableElement(element) {
  if (!element || typeof element !== "object" || typeof element.closest !== "function") return false;
  return Boolean(element.isContentEditable || element.closest(EDITABLE_SELECTOR));
}

/** いまフォーカスが、文字を入力する所にあるか */
export function isTypingInField(doc = globalThis.document) {
  return isEditableElement(doc?.activeElement);
}

/** Ctrl・⌘・Alt・Shift のどれも押していないか */
export function isPlainKey(event) {
  return !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

/** 大文字・小文字を区別しない1文字のキーか（例 isLetterKey(event, "n")） */
export function isLetterKey(event, letter) {
  return typeof event.key === "string" && event.key.toLowerCase() === letter;
}

/** 上下の矢印なら 1（下）か -1（上）、それ以外は 0 */
export function verticalArrowDirection(event) {
  if (event.key === "ArrowDown" || event.key === "Down") return 1;
  if (event.key === "ArrowUp" || event.key === "Up") return -1;
  return 0;
}
