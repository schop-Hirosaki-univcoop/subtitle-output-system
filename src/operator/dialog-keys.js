// dialog-keys.js: パネルの中に重ねるダイアログ（modal--inline）を、キーで閉じます。
// Esc はいつでも閉じる。allowN なら N でも閉じる（Esc はフルスクリーンの解除にも使うので）。ただし入力欄にいるときの N は文字の入力。

import { isTypingInField } from "../../scripts/shared/key-utils.js";

/**
 * @param {KeyboardEvent} event
 * @param {() => void} close
 * @param {boolean} allowN
 */
export function closeOnDialogKey(event, close, allowN) {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (!allowN) return;
  if (isTypingInField()) return;
  if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    close();
  }
}
